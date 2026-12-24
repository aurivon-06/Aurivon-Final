// Modular Delivery Partner Interface
// Strictly never invents provider endpoints or fakes delivery quotes/shipments.
// Once a delivery partner (e.g., Shiprocket, Delhivery, Shadowfax, Porter, Borzo) is selected
// and credentials + API docs are provided, implement its adapter below.

export interface DeliveryQuoteRequest {
  pickupPincode: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  dropPincode: string;
  dropLat?: number | null;
  dropLng?: number | null;
  orderValue: number;
  weightGrams?: number;
}

export interface DeliveryQuoteResponse {
  serviceable: boolean;
  providerName: string;
  deliveryFee: number;
  estimatedMinutes: number | null;
  currency: 'INR';
  raw?: unknown;
}

export interface CreateShipmentRequest {
  orderId: string;
  orderNumber: string;
  sellerId: string;
  pickup: {
    name: string;
    phone: string;
    address: string;
    city: string;
    pincode: string;
    lat?: number | null;
    lng?: number | null;
  };
  drop: {
    name: string;
    phone: string;
    address: string;
    locality: string;
    city: string;
    pincode: string;
    lat?: number | null;
    lng?: number | null;
  };
  items: Array<{ name: string; quantity: number; price: number }>;
  declaredValue: number;
}

export interface CreateShipmentResponse {
  providerName: string;
  providerShipmentId: string;
  trackingId: string;
  trackingUrl: string | null;
  deliveryFee: number;
  estimatedMinutes: number | null;
  raw?: unknown;
}

export interface TrackShipmentResponse {
  providerName: string;
  status: 'pickup_scheduled' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'failed';
  deliveredAt?: string | null;
  trackingUrl?: string | null;
  raw?: unknown;
}

export interface DeliveryProvider {
  readonly name: string;
  getQuote(req: DeliveryQuoteRequest): Promise<DeliveryQuoteResponse>;
  createShipment(req: CreateShipmentRequest): Promise<CreateShipmentResponse>;
  trackShipment(providerShipmentId: string): Promise<TrackShipmentResponse>;
  cancelShipment(providerShipmentId: string): Promise<{ cancelled: boolean; raw?: unknown }>;
}

export class UnconfiguredDeliveryProvider implements DeliveryProvider {
  readonly name = 'unconfigured';

  private throwNotConfigured(): never {
    throw new Error(
      'DELIVERY_PROVIDER_NOT_CONFIGURED: No live delivery partner API is configured yet. Please select a delivery partner and supply its API credentials.'
    );
  }

  async getQuote(_req: DeliveryQuoteRequest): Promise<DeliveryQuoteResponse> {
    this.throwNotConfigured();
  }

  async createShipment(_req: CreateShipmentRequest): Promise<CreateShipmentResponse> {
    this.throwNotConfigured();
  }

  async trackShipment(_providerShipmentId: string): Promise<TrackShipmentResponse> {
    this.throwNotConfigured();
  }

  async cancelShipment(_providerShipmentId: string): Promise<{ cancelled: boolean; raw?: unknown }> {
    this.throwNotConfigured();
  }
}

export function getDeliveryProvider(): DeliveryProvider {
  const provider = (Deno.env.get('DELIVERY_PROVIDER') ?? '').toLowerCase().trim();
  const apiKey = Deno.env.get('DELIVERY_API_KEY');

  if (!provider || provider === 'none' || !apiKey) {
    return new UnconfiguredDeliveryProvider();
  }

  // Future provider adapters plug in here cleanly without touching checkout logic.
  return new UnconfiguredDeliveryProvider();
}
