import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient, hmacSha256Hex } from '../_shared/supabaseAdmin.ts';
import { emitConfirmedOrderNotifications, emitReconciliationNotifications } from '../_shared/notifications.ts';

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
      .select('id, customer_id, order_status, total_amount')
      .eq('id', orderId)
      .single();

    if (!order || order.customer_id !== auth.user.id) {
      return errorResponse('Order not found', 404);
    }

    const { data: payment } = await admin
      .from('payments')
      .select('id, razorpay_order_id, amount_paise, amount, currency, status')
      .eq('order_id', orderId)
      .single();

    if (!payment || !payment.razorpay_order_id) {
      return errorResponse('Payment record not found', 404);
    }

    // Always bind signature verification to the stored Razorpay order ID
    const storedRzpOrderId = payment.razorpay_order_id;
    if (razorpay_order_id !== storedRzpOrderId) {
      return errorResponse('Mismatched Razorpay order ID', 400, 'ORDER_MISMATCH');
    }

    const expectedSig = await hmacSha256Hex(rzpKeySecret, `${storedRzpOrderId}|${razorpay_payment_id}`);
    if (expectedSig !== razorpay_signature) {
      if (payment.status === 'pending' || payment.status === 'authorized') {
        await admin
          .from('payments')
          .update({ status: 'failed', failure_reason: 'Invalid Razorpay signature' })
          .eq('id', payment.id);
      }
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

    const expectedAmountPaise = payment.amount_paise ?? Math.round(Number(payment.amount ?? order.total_amount) * 100);
    if (
      rzpPayment.order_id !== storedRzpOrderId ||
      rzpPayment.currency !== (payment.currency ?? 'INR') ||
      Number(rzpPayment.amount) !== expectedAmountPaise
    ) {
      return errorResponse('Payment amount, currency, or order mismatch', 400, 'PAYMENT_MISMATCH');
    }

    if (rzpPayment.status === 'authorized') {
      if (payment.status === 'pending') {
        await admin
          .from('payments')
          .update({
            razorpay_payment_id,
            razorpay_signature,
            status: 'authorized',
          })
          .eq('id', payment.id);
      }
      return jsonResponse({
        verified: false,
        status: 'authorized',
        orderStatus: order.order_status,
      });
    }

    if (rzpPayment.status !== 'captured') {
      if (payment.status === 'pending' || payment.status === 'authorized') {
        await admin
          .from('payments')
          .update({
            razorpay_payment_id,
            razorpay_signature,
            status: 'failed',
            failure_reason: rzpPayment.error_description ?? 'Payment was not captured',
          })
          .eq('id', payment.id);
      }
      return errorResponse('Payment was not captured', 400);
    }

    const { data: result, error: rpcErr } = await admin.rpc('finalize_captured_payment', {
      p_order_id: orderId,
      p_razorpay_order_id: storedRzpOrderId,
      p_razorpay_payment_id: razorpay_payment_id,
      p_razorpay_signature: razorpay_signature,
      p_event_id: `callback:${razorpay_payment_id}`,
      p_actor_id: auth.user.id,
    });

    if (rpcErr || !result) {
      return errorResponse(rpcErr?.message ?? 'Failed to finalize captured payment', 500);
    }

    if (result.reconciliation_required) {
      await emitReconciliationNotifications(admin, orderId);
      return errorResponse(
        'Item sold out after payment capture. Your payment is recorded for immediate refund review.',
        409,
        'RECONCILIATION_REQUIRED'
      );
    }

    await emitConfirmedOrderNotifications(admin, orderId);

    return jsonResponse({
      verified: true,
      status: 'captured',
      orderStatus: result.order_status ?? 'confirmed',
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Verification error', 500);
  }
});
