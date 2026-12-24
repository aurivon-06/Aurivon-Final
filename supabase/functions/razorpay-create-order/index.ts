import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabaseAdmin.ts';
import { getDeliveryProvider } from '../_shared/deliveryProvider.ts';

interface CheckoutItemInput {
  productId: string;
  quantity: number;
}

interface FulfilmentChoice {
  sellerId: string;
  fulfilmentType: 'delivery' | 'collection';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !('user' in auth) || !auth.user) return errorResponse('Authentication required', 401, 'UNAUTHORISED');

    const body = await req.json();
    const items: CheckoutItemInput[] = body.items ?? [];
    const shippingAddress = body.shippingAddress;
    const fulfilmentChoices: FulfilmentChoice[] = body.fulfilmentChoices ?? [];

    if (!Array.isArray(items) || items.length === 0) {
      return errorResponse('Cart is empty');
    }
    if (!shippingAddress?.locality || !shippingAddress?.city || !shippingAddress?.pincode) {
      return errorResponse('Complete delivery address (locality, city, pincode) is required');
    }

    const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
    const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!rzpKeyId || !rzpKeySecret) {
      return errorResponse(
        'RAZORPAY_NOT_CONFIGURED: Razorpay test/live API credentials are not configured on the server.',
        503,
        'RAZORPAY_NOT_CONFIGURED'
      );
    }

    const admin = getServiceClient();
    const productIds = items.map((i) => i.productId);

    const { data: products, error: prodErr } = await admin
      .from('products')
      .select(`
        id, seller_id, name, price, quantity, primary_image, availability_status, moderation_status,
        jeweller_profiles!inner ( id, shop_name, pincode, latitude, longitude, delivery_enabled, collection_enabled, verification_status )
      `)
      .in('id', productIds);

    if (prodErr || !products) {
      return errorResponse('Failed to load products', 500);
    }

    const productMap = new Map(products.map((p: any) => [p.id, p]));
    const sellerGroups = new Map<string, { seller: any; items: any[]; subtotal: number; fulfilmentType: 'delivery' | 'collection' }>();

    let subtotal = 0;
    for (const input of items) {
      const qty = Number(input.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        return errorResponse('Invalid item quantity');
      }
      const product: any = productMap.get(input.productId);
      if (!product) return errorResponse(`Product not found: ${input.productId}`, 404);
      if (product.moderation_status !== 'approved' || product.jeweller_profiles.verification_status !== 'approved') {
        return errorResponse(`${product.name} is currently unavailable`);
      }
      if (product.availability_status === 'out_of_stock' || product.availability_status === 'temporarily_unavailable' || product.availability_status === 'archived') {
        return errorResponse(`${product.name} is currently out of stock or unavailable`);
      }
      if (product.quantity < qty) {
        return errorResponse(`Only ${product.quantity} left for ${product.name}`);
      }

      const lineTotal = Number(product.price) * qty;
      subtotal += lineTotal;

      const choice = fulfilmentChoices.find((c) => c.sellerId === product.seller_id);
      const fulfilmentType: 'delivery' | 'collection' = choice?.fulfilmentType === 'collection' ? 'collection' : 'delivery';

      if (fulfilmentType === 'collection' && !product.jeweller_profiles.collection_enabled) {
        return errorResponse(`${product.jeweller_profiles.shop_name} does not offer shop collection`);
      }
      if (fulfilmentType === 'delivery' && !product.jeweller_profiles.delivery_enabled) {
        return errorResponse(`${product.jeweller_profiles.shop_name} only supports shop collection`);
      }

      const group = sellerGroups.get(product.seller_id) ?? {
        seller: product.jeweller_profiles,
        items: [],
        subtotal: 0,
        fulfilmentType,
      };
      group.items.push({ product, qty, lineTotal });
      group.subtotal += lineTotal;
      sellerGroups.set(product.seller_id, group);
    }

    // Calculate delivery fee per seller group using configured DeliveryProvider
    const provider = getDeliveryProvider();
    let deliveryTotal = 0;
    const shipmentDrafts: Array<{
      seller_id: string;
      fulfilment_type: 'delivery' | 'collection';
      provider_name: string | null;
      delivery_fee: number;
      estimated_minutes: number | null;
      status: string;
      raw_response: unknown;
    }> = [];

    for (const [sellerId, group] of sellerGroups.entries()) {
      if (group.fulfilmentType === 'collection') {
        shipmentDrafts.push({
          seller_id: sellerId,
          fulfilment_type: 'collection',
          provider_name: 'shop_collection',
          delivery_fee: 0,
          estimated_minutes: null,
          status: 'pending',
          raw_response: null,
        });
      } else {
        const quote = await provider.getQuote({
          pickupPincode: group.seller.pincode,
          pickupLat: group.seller.latitude,
          pickupLng: group.seller.longitude,
          dropPincode: shippingAddress.pincode,
          dropLat: shippingAddress.latitude ?? null,
          dropLng: shippingAddress.longitude ?? null,
          orderValue: group.subtotal,
        });
        if (!quote.serviceable) {
          return errorResponse(
            `Delivery is not serviceable from ${group.seller.shop_name} to PIN ${shippingAddress.pincode}`,
            422,
            'NOT_SERVICEABLE'
          );
        }
        deliveryTotal += quote.deliveryFee;
        shipmentDrafts.push({
          seller_id: sellerId,
          fulfilment_type: 'delivery',
          provider_name: quote.providerName,
          delivery_fee: quote.deliveryFee,
          estimated_minutes: quote.estimatedMinutes,
          status: 'quoted',
          raw_response: quote.raw ?? null,
        });
      }
    }

    const totalAmount = Number((subtotal + deliveryTotal).toFixed(2));
    const amountPaise = Math.round(totalAmount * 100);
    const orderNumber = `AUR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    // Create Razorpay order server-side
    const basicAuth = btoa(`${rzpKeyId}:${rzpKeySecret}`);
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: orderNumber,
        notes: { customer_id: auth.user.id },
      }),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      return errorResponse(rzpData?.error?.description ?? 'Razorpay order creation failed', 502, 'RAZORPAY_ERROR');
    }

    // Persist order, order_items, shipments, and payment record
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        order_number: orderNumber,
        customer_id: auth.user.id,
        shipping_address: shippingAddress,
        customer_locality: shippingAddress.locality,
        customer_city: shippingAddress.city,
        customer_pincode: shippingAddress.pincode,
        customer_latitude: shippingAddress.latitude ?? null,
        customer_longitude: shippingAddress.longitude ?? null,
        subtotal: Number(subtotal.toFixed(2)),
        delivery_total: Number(deliveryTotal.toFixed(2)),
        total_amount: totalAmount,
        order_status: 'pending_payment',
      })
      .select()
      .single();

    if (orderErr || !order) {
      return errorResponse('Failed to save order', 500);
    }

    const orderItemsPayload = Array.from(sellerGroups.values()).flatMap((group) =>
      group.items.map(({ product, qty, lineTotal }) => ({
        order_id: order.id,
        seller_id: product.seller_id,
        product_id: product.id,
        product_name: product.name,
        product_image: product.primary_image,
        unit_price: product.price,
        quantity: qty,
        line_total: Number(lineTotal.toFixed(2)),
        fulfilment_type: group.fulfilmentType,
      }))
    );

    await admin.from('order_items').insert(orderItemsPayload);
    await admin.from('shipments').insert(shipmentDrafts.map((s) => ({ ...s, order_id: order.id })));
    await admin.from('payments').insert({
      order_id: order.id,
      razorpay_order_id: rzpData.id,
      amount: totalAmount,
      currency: 'INR',
      status: 'pending',
    });

    return jsonResponse({
      orderId: order.id,
      orderNumber,
      razorpayOrderId: rzpData.id,
      amountPaise,
      currency: 'INR',
      keyId: rzpKeyId,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    const code = msg.startsWith('DELIVERY_PROVIDER_NOT_CONFIGURED') ? 'DELIVERY_PROVIDER_NOT_CONFIGURED' : 'SERVER_ERROR';
    return errorResponse(msg, code === 'DELIVERY_PROVIDER_NOT_CONFIGURED' ? 503 : 500, code);
  }
});
