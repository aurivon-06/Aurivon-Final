import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient, hmacSha256Hex } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !('user' in auth) || !auth.user) return errorResponse('Authentication required', 401, 'UNAUTHORISED');

    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
    if (!orderId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return errorResponse('Missing payment verification fields');
    }

    const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
    const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!rzpKeyId || !rzpKeySecret) {
      return errorResponse('Razorpay credentials missing on server', 503, 'RAZORPAY_NOT_CONFIGURED');
    }

    const admin = getServiceClient();

    const { data: order } = await admin
      .from('orders')
      .select('id, customer_id, order_status')
      .eq('id', orderId)
      .single();

    if (!order || order.customer_id !== auth.user.id) {
      return errorResponse('Order not found', 404);
    }

    const expectedSig = await hmacSha256Hex(rzpKeySecret, `${razorpay_order_id}|${razorpay_payment_id}`);
    if (expectedSig !== razorpay_signature) {
      await admin
        .from('payments')
        .update({ status: 'failed', failure_reason: 'Invalid Razorpay signature' })
        .eq('order_id', orderId);
      return errorResponse('Payment signature verification failed', 400, 'INVALID_SIGNATURE');
    }

    const basicAuth = btoa(`${rzpKeyId}:${rzpKeySecret}`);
    const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${razorpay_payment_id}`, {
      headers: { Authorization: `Basic ${basicAuth}` },
    });
    const rzpPayment = await rzpRes.json();
    if (!rzpRes.ok) {
      return errorResponse('Unable to verify payment with Razorpay', 502);
    }

    if (rzpPayment.order_id !== razorpay_order_id) {
      return errorResponse('Mismatched Razorpay order ID', 400);
    }

    const status = rzpPayment.status === 'captured' ? 'captured' : rzpPayment.status === 'authorized' ? 'authorized' : 'failed';
    if (status === 'failed') {
      await admin
        .from('payments')
        .update({
          razorpay_payment_id,
          razorpay_signature,
          status: 'failed',
          failure_reason: rzpPayment.error_description ?? 'Payment failed',
        })
        .eq('order_id', orderId);
      return errorResponse('Payment was not authorized or captured', 400);
    }

    if (order.order_status !== 'pending_payment') {
      return jsonResponse({ verified: true, status, orderStatus: order.order_status });
    }

    const { data: orderItems } = await admin
      .from('order_items')
      .select('product_id, seller_id, quantity')
      .eq('order_id', orderId);

    for (const item of orderItems ?? []) {
      const { data: prod } = await admin
        .from('products')
        .select('id, quantity, low_stock_threshold, availability_status')
        .eq('id', item.product_id)
        .single();

      if (!prod || prod.quantity < item.quantity) {
        return errorResponse('Item sold out during checkout. Payment will be reviewed for refund.', 409, 'OUT_OF_STOCK');
      }

      const newQty = prod.quantity - item.quantity;
      const newStatus =
        newQty === 0
          ? 'out_of_stock'
          : newQty <= prod.low_stock_threshold
          ? 'low_stock'
          : prod.availability_status;

      await admin
        .from('products')
        .update({ quantity: newQty, availability_status: newStatus })
        .eq('id', prod.id)
        .gte('quantity', item.quantity);

      await admin.from('inventory_movements').insert({
        product_id: prod.id,
        seller_id: item.seller_id,
        change_amount: -item.quantity,
        previous_quantity: prod.quantity,
        new_quantity: newQty,
        movement_type: 'sale',
        note: `Order ${orderId}`,
        created_by: auth.user.id,
      });
    }

    await admin
      .from('payments')
      .update({
        razorpay_payment_id,
        razorpay_signature,
        status,
      })
      .eq('order_id', orderId);

    await admin
      .from('orders')
      .update({ order_status: 'confirmed' })
      .eq('id', orderId);

    const { data: cart } = await admin.from('carts').select('id').eq('user_id', auth.user.id).maybeSingle();
    if (cart) {
      await admin.from('cart_items').delete().eq('cart_id', cart.id);
    }

    return jsonResponse({ verified: true, status, orderStatus: 'confirmed' });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Verification error', 500);
  }
});
