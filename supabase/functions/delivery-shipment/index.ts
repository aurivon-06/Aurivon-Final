import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabaseAdmin.ts';
import { getDeliveryProvider } from '../_shared/deliveryProvider.ts';
import { emitNotification } from '../_shared/notifications.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !('user' in auth) || !auth.user) return errorResponse('Authentication required', 401, 'UNAUTHORISED');

    const { action, shipmentId } = await req.json();
    if (!action || !shipmentId) {
      return errorResponse('action and shipmentId are required');
    }

    const admin = getServiceClient();
    const { data: shipment } = await admin
      .from('shipments')
      .select(`
        *,
        orders!inner ( id, order_number, order_status, customer_id, shipping_address, customer_locality, customer_city, customer_pincode, customer_latitude, customer_longitude )
      `)
      .eq('id', shipmentId)
      .single();

    if (!shipment) return errorResponse('Shipment not found', 404);

    const isAdmin = auth.profile?.role === 'ADMIN' || auth.profile?.role === 'SUPER_ADMIN';
    const { data: sellerProfile } = await admin
      .from('jeweller_profiles')
      .select('id, shop_name, locality, city, pincode, latitude, longitude')
      .eq('id', shipment.seller_id)
      .single();

    const isSellerOwner = await admin
      .from('jeweller_profiles')
      .select('id')
      .eq('id', shipment.seller_id)
      .eq('user_id', auth.user.id)
      .maybeSingle();

    const isCustomerOwner = shipment.orders.customer_id === auth.user.id;

    if (!isAdmin && !isSellerOwner.data && !isCustomerOwner) {
      return errorResponse('Forbidden', 403);
    }

    const provider = getDeliveryProvider();

    if (action === 'track') {
      if (!shipment.provider_shipment_id) {
        return jsonResponse({ shipment });
      }
      const tracking = await provider.trackShipment(shipment.provider_shipment_id);
      const { data: updated } = await admin
        .from('shipments')
        .update({
          status: tracking.status,
          delivered_at: tracking.deliveredAt ?? shipment.delivered_at,
          tracking_url: tracking.trackingUrl ?? shipment.tracking_url,
          raw_response: tracking.raw ?? shipment.raw_response,
        })
        .eq('id', shipmentId)
        .select()
        .single();
      if (updated && tracking.status === 'delivered') {
        await emitNotification(admin, {
          eventId: `order_delivered:${shipment.id}`,
          eventType: 'order_delivered',
          recipientUserId: shipment.orders.customer_id,
          title: `Order ${shipment.orders.order_number} Delivered`,
          message: 'Your jewellery order has been delivered. Enjoy your new piece!',
          category: 'order_updates',
          url: '/orders',
          data: { orderId: shipment.order_id, shipmentId: shipment.id },
        });
      }
      return jsonResponse({ shipment: updated });
    }

    if (!isAdmin && !isSellerOwner.data) {
      return errorResponse('Only the seller or admin can manage shipment dispatch', 403);
    }

    if (action === 'create') {
      const allowedOrderStatuses = new Set(['confirmed', 'processing', 'partially_shipped']);
      if (!allowedOrderStatuses.has(shipment.orders.order_status)) {
        return errorResponse('Cannot create shipment before order payment is confirmed', 409, 'ORDER_NOT_CONFIRMED');
      }
      const { data: capturedPayment } = await admin
        .from('payments')
        .select('id, status')
        .eq('order_id', shipment.order_id)
        .eq('status', 'captured')
        .maybeSingle();

      if (!capturedPayment) {
        return errorResponse('Cannot create shipment without a captured payment', 409, 'PAYMENT_NOT_CAPTURED');
      }

      const { data: privateContact } = await admin
        .from('jeweller_private_contacts')
        .select('phone, full_address')
        .eq('seller_id', shipment.seller_id)
        .single();

      const { data: items } = await admin
        .from('order_items')
        .select('product_name, quantity, unit_price')
        .eq('order_id', shipment.order_id)
        .eq('seller_id', shipment.seller_id);

      const created = await provider.createShipment({
        orderId: shipment.order_id,
        orderNumber: shipment.orders.order_number,
        sellerId: shipment.seller_id,
        pickup: {
          name: sellerProfile?.shop_name ?? 'Seller',
          phone: privateContact?.phone ?? '',
          address: privateContact?.full_address ?? `${sellerProfile?.locality}, ${sellerProfile?.city}`,
          city: sellerProfile?.city ?? '',
          pincode: sellerProfile?.pincode ?? '',
          lat: sellerProfile?.latitude,
          lng: sellerProfile?.longitude,
        },
        drop: {
          name: shipment.orders.shipping_address?.recipient_name ?? 'Customer',
          phone: shipment.orders.shipping_address?.phone ?? '',
          address: shipment.orders.shipping_address?.line1 ?? '',
          locality: shipment.orders.customer_locality,
          city: shipment.orders.customer_city,
          pincode: shipment.orders.customer_pincode,
          lat: shipment.orders.customer_latitude,
          lng: shipment.orders.customer_longitude,
        },
        items: (items ?? []).map((i: any) => ({
          name: i.product_name,
          quantity: i.quantity,
          price: Number(i.unit_price),
        })),
        declaredValue: (items ?? []).reduce((s: number, i: any) => s + Number(i.unit_price) * i.quantity, 0),
      });

      const { data: updated } = await admin
        .from('shipments')
        .update({
          provider_name: created.providerName,
          provider_shipment_id: created.providerShipmentId,
          tracking_id: created.trackingId,
          tracking_url: created.trackingUrl,
          status: 'pickup_scheduled',
          raw_response: created.raw ?? null,
        })
        .eq('id', shipmentId)
        .select()
        .single();

      await emitNotification(admin, {
        eventId: `order_dispatched:${shipment.id}`,
        eventType: 'order_dispatched',
        recipientUserId: shipment.orders.customer_id,
        title: `Order ${shipment.orders.order_number} Dispatched`,
        message: 'Your jewellery shipment has been scheduled for pickup and dispatch.',
        category: 'order_updates',
        url: '/orders',
        data: { orderId: shipment.order_id, shipmentId: shipment.id },
      });

      return jsonResponse({ shipment: updated });
    }

    if (action === 'cancel') {
      if (shipment.provider_shipment_id) {
        await provider.cancelShipment(shipment.provider_shipment_id);
      }
      const { data: updated } = await admin
        .from('shipments')
        .update({ status: 'cancelled' })
        .eq('id', shipmentId)
        .select()
        .single();
      if (updated && tracking.status === 'delivered') {
        await emitNotification(admin, {
          eventId: `order_delivered:${shipment.id}`,
          eventType: 'order_delivered',
          recipientUserId: shipment.orders.customer_id,
          title: `Order ${shipment.orders.order_number} Delivered`,
          message: 'Your jewellery order has been delivered. Enjoy your new piece!',
          category: 'order_updates',
          url: '/orders',
          data: { orderId: shipment.order_id, shipmentId: shipment.id },
        });
      }
      return jsonResponse({ shipment: updated });
    }

    return errorResponse('Unsupported shipment action');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Shipment error';
    const isUnconfigured = msg.startsWith('DELIVERY_PROVIDER_NOT_CONFIGURED');
    return errorResponse(msg, isUnconfigured ? 503 : 500, isUnconfigured ? 'DELIVERY_PROVIDER_NOT_CONFIGURED' : 'SHIPMENT_ERROR');
  }
});
