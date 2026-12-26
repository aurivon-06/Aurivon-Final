import { CartItem } from '../types';

export interface CheckoutSignatureInput {
  isBuyNow: boolean;
  items: Array<Pick<CartItem, 'productId' | 'quantity' | 'price' | 'purchaseMode' | 'rentalDays'>>;
  fulfilmentMap: Record<string, 'delivery' | 'collection'>;
  shippingAddress: {
    recipientName: string;
    phone: string;
    line1: string;
    locality: string;
    city: string;
    pincode: string;
    latitude: number | null;
    longitude: number | null;
  };
}

/**
 * Produces a deterministic signature for a specific checkout basket,
 * fulfilment configuration, and shipping/contact details.
 */
export function buildCheckoutSignature(input: CheckoutSignatureInput): string {
  const sortedItems = [...input.items]
    .map((i) => ({
      id: i.productId,
      q: i.quantity,
      p: Number(i.price),
      m: i.purchaseMode ?? 'buy',
      d: i.purchaseMode === 'rent' ? (i.rentalDays ?? 1) : null,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const sortedFulfilment = Object.keys(input.fulfilmentMap)
    .sort()
    .map((sellerId) => [sellerId, input.fulfilmentMap[sellerId]]);

  return JSON.stringify({
    isBuyNow: input.isBuyNow,
    items: sortedItems,
    fulfilment: sortedFulfilment,
    address: {
      recipientName: input.shippingAddress.recipientName.trim(),
      phone: input.shippingAddress.phone.trim(),
      line1: input.shippingAddress.line1.trim(),
      locality: input.shippingAddress.locality.trim(),
      city: input.shippingAddress.city.trim(),
      pincode: input.shippingAddress.pincode.trim(),
      latitude: input.shippingAddress.latitude,
      longitude: input.shippingAddress.longitude,
    },
  });
}
