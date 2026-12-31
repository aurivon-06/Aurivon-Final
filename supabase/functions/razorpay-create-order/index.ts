import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabaseAdmin.ts';
import { getDeliveryProvider } from '../_shared/deliveryProvider.ts';

const RENTAL_X_FACTOR = 0.10; // 4% margin + 3% depreciation + 3% risk

function normalizeStr(val: unknown): string {
  return typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();
}

function normalizeCoord(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function addressesEqual(a: Record<string, unknown> | null | undefined, b: Record<string, unknown> | null | undefined): boolean {
  const left = a ?? {};
  const right = b ?? {};
  return (
    normalizeStr(left.recipient_name) === normalizeStr(right.recipient_name) &&
    normalizeStr(left.phone) === normalizeStr(right.phone) &&
    normalizeStr(left.line1) === normalizeStr(right.line1) &&
    normalizeStr(left.locality) === normalizeStr(right.locality) &&
    normalizeStr(left.city) === normalizeStr(right.city) &&
    normalizeStr(left.pincode) === normalizeStr(right.pincode) &&
    normalizeCoord(left.latitude) === normalizeCoord(right.latitude) &&
    normalizeCoord(left.longitude) === normalizeCoord(right.longitude)
  );
}

interface CheckoutItemInput {
  productId: string;
  quantity: number;
  purchaseMode?: 'buy' | 'rent';
  rentalDays?: number;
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
    const rawItems: CheckoutItemInput[] = body.items ?? [];
    const shippingAddress = body.shippingAddress ?? {};
    const fulfilmentChoices: FulfilmentChoice[] = body.fulfilmentChoices ?? [];
    const attemptKey: string | null = typeof body.attemptKey === 'string' && body.attemptKey.trim()
      ? body.attemptKey.trim()
      : null;
    const expectedTotalPaise: number | null =
      typeof body.expectedTotalPaise === 'number' && Number.isInteger(body.expectedTotalPaise)
        ? body.expectedTotalPaise
        : null;

    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return errorResponse('Cart is empty');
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
    const isBuyNow = Boolean(body.isBuyNow);

    // Normalize basket by aggregating quantities per unique productId
    const aggregatedMap = new Map<string, number>();
    const modeMap = new Map<string, { purchaseMode: 'buy' | 'rent'; rentalDays: number | null }>();
    for (const input of rawItems) {
      const pid = typeof input.productId === 'string' ? input.productId.trim() : '';
      const qty = Number(input.quantity);
      if (!pid || !Number.isInteger(qty) || qty <= 0) {
        return errorResponse('Invalid item or quantity');
      }
      const purchaseMode = input.purchaseMode === 'rent' ? 'rent' : 'buy';
      const rentalDays = purchaseMode === 'rent' ? Number(input.rentalDays) : null;
      if (purchaseMode === 'rent' && (!Number.isInteger(rentalDays) || (rentalDays ?? 0) < 1 || (rentalDays ?? 0) > 30)) {
        return errorResponse('Invalid rental days (must be between 1 and 30)');
      }
      aggregatedMap.set(pid, (aggregatedMap.get(pid) ?? 0) + qty);
      modeMap.set(pid, { purchaseMode, rentalDays });
    }

    const productIds = Array.from(aggregatedMap.keys());
    const { data: products, error: prodErr } = await admin
      .from('products')
      .select(`
        id, seller_id, name, price, quantity, primary_image, availability_status, moderation_status, rental_enabled,
        jeweller_profiles!inner ( id, shop_name, pincode, latitude, longitude, delivery_enabled, collection_enabled, verification_status )
      `)
      .in('id', productIds);

    if (prodErr || !products) {
      return errorResponse('Failed to load products', 500);
    }

    const productMap = new Map(products.map((p: any) => [p.id, p]));
    const sellerGroups = new Map<string, { seller: any; items: any[]; subtotalPaise: number; fulfilmentType: 'delivery' | 'collection' }>();

    let subtotalPaise = 0;
    for (const [productId, qty] of aggregatedMap.entries()) {
      const product: any = productMap.get(productId);
      if (!product) return errorResponse(`Product not found: ${productId}`, 404);
      if (product.moderation_status !== 'approved' || product.jeweller_profiles.verification_status !== 'approved') {
        return errorResponse(`${product.name} is currently unavailable`);
      }
      if (
        product.availability_status === 'out_of_stock' ||
        product.availability_status === 'temporarily_unavailable' ||
        product.availability_status === 'archived'
      ) {
        return errorResponse(`${product.name} is currently out of stock or unavailable`);
      }
      if (product.quantity < qty) {
        return errorResponse(`Only ${product.quantity} left for ${product.name}`, 409, 'OUT_OF_STOCK');
      }

      const modeInfo = modeMap.get(productId) ?? { purchaseMode: 'buy' as const, rentalDays: null };
      if (modeInfo.purchaseMode === 'rent' && !product.rental_enabled) {
        return errorResponse(`${product.name} is not available for rental`, 400, 'RENTAL_NOT_ENABLED');
      }
      const unitPaise =
        modeInfo.purchaseMode === 'rent' && modeInfo.rentalDays
          ? Math.round(modeInfo.rentalDays * RENTAL_X_FACTOR * Number(product.price) * 100)
          : Math.round(Number(product.price) * 100);
      const linePaise = unitPaise * qty;
      subtotalPaise += linePaise;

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
        subtotalPaise: 0,
        fulfilmentType,
      };
      group.items.push({
        product,
        qty,
        unitPrice: Number((unitPaise / 100).toFixed(2)),
        lineTotal: Number((linePaise / 100).toFixed(2)),
        purchaseMode: modeInfo.purchaseMode,
        rentalDays: modeInfo.rentalDays,
      });
      group.subtotalPaise += linePaise;
      sellerGroups.set(product.seller_id, group);
    }

    const hasDeliveryGroup = Array.from(sellerGroups.values()).some((g) => g.fulfilmentType === 'delivery');
    if (!shippingAddress.recipient_name || !shippingAddress.phone) {
      return errorResponse('Recipient name and mobile number are required');
    }
    if (hasDeliveryGroup && (!shippingAddress.line1 || !shippingAddress.locality || !shippingAddress.city || !shippingAddress.pincode)) {
      return errorResponse('Complete delivery address (street, locality, city, pincode) is required for delivery');
    }

    // Calculate delivery fee per seller group using configured DeliveryProvider
    let deliveryTotalPaise = 0;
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
        const provider = getDeliveryProvider();
        const quote = await provider.getQuote({
          pickupPincode: group.seller.pincode,
          pickupLat: group.seller.latitude,
          pickupLng: group.seller.longitude,
          dropPincode: shippingAddress.pincode,
          dropLat: shippingAddress.latitude ?? null,
          dropLng: shippingAddress.longitude ?? null,
          orderValue: Number((group.subtotalPaise / 100).toFixed(2)),
        });
        if (!quote.serviceable) {
          return errorResponse(
            `Delivery is not serviceable from ${group.seller.shop_name} to PIN ${shippingAddress.pincode}`,
            422,
            'NOT_SERVICEABLE'
          );
        }
        const feePaise = Math.round(Number(quote.deliveryFee) * 100);
        deliveryTotalPaise += feePaise;
        shipmentDrafts.push({
          seller_id: sellerId,
          fulfilment_type: 'delivery',
          provider_name: quote.providerName,
          delivery_fee: Number((feePaise / 100).toFixed(2)),
          estimated_minutes: quote.estimatedMinutes,
          status: 'quoted',
          raw_response: quote.raw ?? null,
        });
      }
    }

    const amountPaise = subtotalPaise + deliveryTotalPaise;
    if (expectedTotalPaise !== null && expectedTotalPaise !== amountPaise) {
      return errorResponse(
        'Item prices or delivery fees changed. Please review your order total before paying.',
        409,
        'REPRICE_REQUIRED'
      );
    }

    const subtotal = Number((subtotalPaise / 100).toFixed(2));
    const deliveryTotal = Number((deliveryTotalPaise / 100).toFixed(2));
    const totalAmount = Number((amountPaise / 100).toFixed(2));

    const orderItemsPayload = Array.from(sellerGroups.values()).flatMap((group) =>
      group.items.map(({ product, qty, unitPrice, lineTotal, purchaseMode, rentalDays }) => ({
        seller_id: product.seller_id,
        product_id: product.id,
        product_name: product.name,
        product_image: product.primary_image,
        unit_price: unitPrice,
        quantity: qty,
        line_total: lineTotal,
        fulfilment_type: group.fulfilmentType,
        purchase_mode: purchaseMode,
        rental_days: rentalDays,
      }))
    );

    // Idempotent reuse of an existing pending order ONLY when the basket, fulfilment, address, and amount still match
    if (attemptKey) {
      const { data: existingOrder } = await admin
        .from('orders')
        .select(`
          id, order_number, order_status, is_buy_now, shipping_address,
          payments ( razorpay_order_id, amount_paise, amount, currency, status ),
          order_items ( product_id, quantity, purchase_mode, rental_days, fulfilment_type )
        `)
        .eq('customer_id', auth.user.id)
        .eq('attempt_key', attemptKey)
        .maybeSingle();

      const existingPayment = (existingOrder as any)?.payments?.[0];
      if (existingOrder) {
        const existingAmountPaise =
          existingPayment?.amount_paise ?? Math.round(Number(existingPayment?.amount ?? 0) * 100);
        const existingItems = ((existingOrder as any).order_items ?? [])
          .map((i: any) => `${i.product_id}:${i.quantity}:${i.purchase_mode ?? 'buy'}:${i.rental_days ?? ''}:${i.fulfilment_type}`)
          .sort()
          .join('|');
        const currentItems = orderItemsPayload
          .map((i) => `${i.product_id}:${i.quantity}:${i.purchase_mode}:${i.rental_days ?? ''}:${i.fulfilment_type}`)
          .sort()
          .join('|');
        const sameAddress = addressesEqual(
          (existingOrder as any).shipping_address,
          shippingAddress
        );

        if (
          existingOrder.order_status === 'pending_payment' &&
          existingPayment?.razorpay_order_id &&
          existingAmountPaise === amountPaise &&
          Boolean((existingOrder as any).is_buy_now) === isBuyNow &&
          existingItems === currentItems &&
          sameAddress
        ) {
          return jsonResponse({
            orderId: existingOrder.id,
            orderNumber: existingOrder.order_number,
            razorpayOrderId: existingPayment.razorpay_order_id,
            amountPaise: existingAmountPaise,
            currency: existingPayment.currency ?? 'INR',
            keyId: rzpKeyId,
            reused: true,
          });
        }

        return errorResponse(
          'Checkout details changed since this attempt started. Please retry payment.',
          409,
          'ATTEMPT_KEY_CONFLICT'
        );
      }
    }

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
        notes: { customer_id: auth.user.id, attempt_key: attemptKey ?? '' },
      }),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      return errorResponse(rzpData?.error?.description ?? 'Razorpay order creation failed', 502, 'RAZORPAY_ERROR');
    }

    const { data: orderId, error: atomicErr } = await admin.rpc('create_checkout_order_atomic', {
      p_order_number: orderNumber,
      p_customer_id: auth.user.id,
      p_attempt_key: attemptKey,
      p_shipping_address: shippingAddress,
      p_customer_locality: shippingAddress.locality ?? null,
      p_customer_city: shippingAddress.city ?? null,
      p_customer_pincode: shippingAddress.pincode ?? null,
      p_customer_latitude: shippingAddress.latitude ?? null,
      p_customer_longitude: shippingAddress.longitude ?? null,
      p_subtotal: subtotal,
      p_delivery_total: deliveryTotal,
      p_total_amount: totalAmount,
      p_amount_paise: amountPaise,
      p_razorpay_order_id: rzpData.id,
      p_items: orderItemsPayload,
      p_shipments: shipmentDrafts,
      p_is_buy_now: isBuyNow,
    });

    if (atomicErr || !orderId) {
      return errorResponse(atomicErr?.message ?? 'Failed to save order atomically', 500);
    }

    return jsonResponse({
      orderId,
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
