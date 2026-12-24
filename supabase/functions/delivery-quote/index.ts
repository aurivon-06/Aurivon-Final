import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient } from '../_shared/supabaseAdmin.ts';
import { getDeliveryProvider } from '../_shared/deliveryProvider.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const { sellerGroups, dropPincode, dropLat, dropLng } = await req.json();
    if (!Array.isArray(sellerGroups) || !dropPincode) {
      return errorResponse('sellerGroups and dropPincode are required');
    }

    const admin = getServiceClient();
    const provider = getDeliveryProvider();
    const sellerIds = sellerGroups.map((g: { sellerId: string }) => g.sellerId);

    const { data: sellers } = await admin
      .from('jeweller_profiles')
      .select('id, shop_name, pincode, latitude, longitude, delivery_enabled, collection_enabled')
      .in('id', sellerIds);

    const sellerMap = new Map((sellers ?? []).map((s: any) => [s.id, s]));
    const quotes = [];

    for (const g of sellerGroups) {
      const seller: any = sellerMap.get(g.sellerId);
      if (!seller) continue;

      if (g.fulfilmentType === 'collection') {
        quotes.push({
          sellerId: seller.id,
          fulfilmentType: 'collection',
          serviceable: seller.collection_enabled,
          deliveryFee: 0,
          estimatedMinutes: null,
          providerName: 'shop_collection',
        });
        continue;
      }

      if (!seller.delivery_enabled) {
        quotes.push({
          sellerId: seller.id,
          fulfilmentType: 'delivery',
          serviceable: false,
          deliveryFee: null,
          estimatedMinutes: null,
          providerName: provider.name,
        });
        continue;
      }

      const quote = await provider.getQuote({
        pickupPincode: seller.pincode,
        pickupLat: seller.latitude,
        pickupLng: seller.longitude,
        dropPincode,
        dropLat,
        dropLng,
        orderValue: Number(g.subtotal ?? 0),
      });

      quotes.push({
        sellerId: seller.id,
        fulfilmentType: 'delivery',
        ...quote,
      });
    }

    return jsonResponse({ quotes });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Quote error';
    const isUnconfigured = msg.startsWith('DELIVERY_PROVIDER_NOT_CONFIGURED');
    return errorResponse(msg, isUnconfigured ? 503 : 500, isUnconfigured ? 'DELIVERY_PROVIDER_NOT_CONFIGURED' : 'QUOTE_ERROR');
  }
});
