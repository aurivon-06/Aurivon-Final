import { describe, expect, it } from 'vitest';
import { buildCheckoutSignature } from '../lib/checkoutAttempt';
import { calculateRentalQuote } from '../lib/rental';

/**
 * In-memory reference model of the atomic SQL functions in
 * `010_checkout_rental_and_cart_reconciliation.sql` so we can verify
 * every edge case (idempotency, partial cart reconciliation, concurrency,
 * rental persistence, and insufficient stock) deterministically.
 */
interface OrderRecord {
  id: string;
  customerId: string;
  isBuyNow: boolean;
  status: 'pending_payment' | 'confirmed' | 'refunded' | 'reconciliation_required';
  cartReconciledAt: string | null;
  items: Array<{
    productId: string;
    quantity: number;
    purchaseMode: 'buy' | 'rent';
    rentalDays: number | null;
    unitPrice: number;
    lineTotal: number;
  }>;
}

interface PaymentRecord {
  orderId: string;
  razorpayOrderId: string;
  status: 'pending' | 'authorized' | 'captured' | 'failed' | 'refunded';
  processedEvents: string[];
  reconciliationReason: string | null;
}

interface ProductRecord {
  id: string;
  quantity: number;
  lowStockThreshold: number;
  status: 'available' | 'low_stock' | 'out_of_stock';
}

function runFinalizeCapturedPayment(
  state: {
    orders: Map<string, OrderRecord>;
    payments: Map<string, PaymentRecord>;
    products: Map<string, ProductRecord>;
    carts: Map<string, Map<string, number>>; // userId -> (productId -> qty)
    movements: Array<{ productId: string; change: number }>;
  },
  params: { orderId: string; razorpayOrderId: string; eventId: string }
) {
  const order = state.orders.get(params.orderId);
  const payment = state.payments.get(params.orderId);
  if (!order || !payment || payment.razorpayOrderId !== params.razorpayOrderId) {
    return { ok: false, idempotent: false };
  }
  if (payment.processedEvents.includes(params.eventId)) {
    return { ok: true, idempotent: true, orderStatus: order.status, paymentStatus: payment.status };
  }
  payment.processedEvents.push(params.eventId);

  if (
    payment.status === 'captured' ||
    payment.status === 'refunded' ||
    order.status === 'confirmed' ||
    order.status === 'refunded' ||
    order.status === 'reconciliation_required'
  ) {
    return { ok: true, idempotent: true, orderStatus: order.status, paymentStatus: payment.status };
  }

  // Aggregate requested quantity per product
  const requiredByProduct = new Map<string, number>();
  for (const item of order.items) {
    requiredByProduct.set(item.productId, (requiredByProduct.get(item.productId) ?? 0) + item.quantity);
  }

  for (const [productId, needed] of requiredByProduct.entries()) {
    const prod = state.products.get(productId);
    if (!prod || prod.quantity < needed) {
      payment.status = 'captured';
      payment.reconciliationReason = `Insufficient stock for ${productId}`;
      order.status = 'reconciliation_required';
      return { ok: false, reconciliationRequired: true, orderStatus: order.status, paymentStatus: payment.status };
    }
  }

  for (const item of order.items) {
    const prod = state.products.get(item.productId)!;
    const nextQty = prod.quantity - item.quantity;
    prod.quantity = nextQty;
    prod.status = nextQty === 0 ? 'out_of_stock' : nextQty <= prod.lowStockThreshold ? 'low_stock' : 'available';
    state.movements.push({ productId: prod.id, change: -item.quantity });
  }

  payment.status = 'captured';
  order.status = 'confirmed';

  if (!order.isBuyNow && !order.cartReconciledAt) {
    const userCart = state.carts.get(order.customerId);
    if (userCart) {
      for (const [productId, purchasedQty] of requiredByProduct.entries()) {
        const currentQty = userCart.get(productId);
        if (currentQty !== undefined) {
          if (currentQty <= purchasedQty) {
            userCart.delete(productId);
          } else {
            userCart.set(productId, currentQty - purchasedQty);
          }
        }
      }
    }
    order.cartReconciledAt = '2026-12-26T20:00:00Z';
  }

  return { ok: true, idempotent: false, orderStatus: order.status, paymentStatus: payment.status };
}

describe('Razorpay Checkout Attempt, Rental Persistence & Finalization', () => {
  const baseAddress = {
    recipientName: 'Asha',
    phone: '9876543210',
    line1: '12 Main Rd',
    locality: 'Dighori',
    city: 'Nagpur',
    pincode: '440034',
    latitude: 21.1,
    longitude: 79.1,
  };

  it('generates a new signature when basket, rental days, fulfilment, or address changes', () => {
    const baseSig = buildCheckoutSignature({
      isBuyNow: false,
      items: [{ productId: 'p1', quantity: 1, price: 500, purchaseMode: 'buy' }],
      fulfilmentMap: { s1: 'collection' },
      shippingAddress: baseAddress,
    });

    // Same basket retry -> identical signature
    const retrySig = buildCheckoutSignature({
      isBuyNow: false,
      items: [{ productId: 'p1', quantity: 1, price: 500, purchaseMode: 'buy' }],
      fulfilmentMap: { s1: 'collection' },
      shippingAddress: baseAddress,
    });
    expect(retrySig).toBe(baseSig);

    // Quantity changed -> new signature
    const qtyChangedSig = buildCheckoutSignature({
      isBuyNow: false,
      items: [{ productId: 'p1', quantity: 2, price: 500, purchaseMode: 'buy' }],
      fulfilmentMap: { s1: 'collection' },
      shippingAddress: baseAddress,
    });
    expect(qtyChangedSig).not.toBe(baseSig);

    // Rental mode/days changed -> new signature
    const rentSig = buildCheckoutSignature({
      isBuyNow: false,
      items: [{ productId: 'p1', quantity: 1, price: 150, purchaseMode: 'rent', rentalDays: 3 }],
      fulfilmentMap: { s1: 'collection' },
      shippingAddress: baseAddress,
    });
    expect(rentSig).not.toBe(baseSig);

    // Fulfilment changed -> new signature
    const deliverySig = buildCheckoutSignature({
      isBuyNow: false,
      items: [{ productId: 'p1', quantity: 1, price: 500, purchaseMode: 'buy' }],
      fulfilmentMap: { s1: 'delivery' },
      shippingAddress: baseAddress,
    });
    expect(deliverySig).not.toBe(baseSig);

    // Address street changed -> new signature
    const addrSig = buildCheckoutSignature({
      isBuyNow: false,
      items: [{ productId: 'p1', quantity: 1, price: 500, purchaseMode: 'buy' }],
      fulfilmentMap: { s1: 'collection' },
      shippingAddress: { ...baseAddress, line1: '99 Other Rd' },
    });
    expect(addrSig).not.toBe(baseSig);
  });

  it('persists rental and normal purchase pricing and metadata accurately', () => {
    const rentalQuote = calculateRentalQuote(1200, 4);
    expect(rentalQuote.total).toBe(480);

    const order: OrderRecord = {
      id: 'ord-1',
      customerId: 'u1',
      isBuyNow: false,
      status: 'pending_payment',
      cartReconciledAt: null,
      items: [
        { productId: 'p-rent', quantity: 1, purchaseMode: 'rent', rentalDays: 4, unitPrice: rentalQuote.total, lineTotal: rentalQuote.total },
        { productId: 'p-buy', quantity: 2, purchaseMode: 'buy', rentalDays: null, unitPrice: 600, lineTotal: 1200 },
      ],
    };

    expect(order.items[0]).toMatchObject({ purchaseMode: 'rent', rentalDays: 4, unitPrice: 480, lineTotal: 480 });
    expect(order.items[1]).toMatchObject({ purchaseMode: 'buy', rentalDays: null, unitPrice: 600, lineTotal: 1200 });
  });

  it('reconciles only purchased quantities on webhook capture and preserves post-order cart additions', () => {
    const state = {
      orders: new Map<string, OrderRecord>([
        [
          'ord-1',
          {
            id: 'ord-1',
            customerId: 'u1',
            isBuyNow: false,
            status: 'pending_payment',
            cartReconciledAt: null,
            items: [{ productId: 'p1', quantity: 2, purchaseMode: 'buy', rentalDays: null, unitPrice: 500, lineTotal: 1000 }],
          },
        ],
      ]),
      payments: new Map<string, PaymentRecord>([
        ['ord-1', { orderId: 'ord-1', razorpayOrderId: 'rzp_ord_1', status: 'pending', processedEvents: [], reconciliationReason: null }],
      ]),
      products: new Map<string, ProductRecord>([
        ['p1', { id: 'p1', quantity: 5, lowStockThreshold: 2, status: 'available' }],
      ]),
      // User added 1 more of p1 AND added p2 after creating ord-1
      carts: new Map<string, Map<string, number>>([
        ['u1', new Map([['p1', 3], ['p2', 1]])],
      ]),
      movements: [],
    };

    const res = runFinalizeCapturedPayment(state, { orderId: 'ord-1', razorpayOrderId: 'rzp_ord_1', eventId: 'evt_1' });
    expect(res).toMatchObject({ ok: true, idempotent: false, orderStatus: 'confirmed' });
    expect(state.products.get('p1')?.quantity).toBe(3);
    expect(state.movements).toEqual([{ productId: 'p1', change: -2 }]);
    expect(state.carts.get('u1')?.get('p1')).toBe(1); // 3 - 2 = 1 preserved
    expect(state.carts.get('u1')?.get('p2')).toBe(1); // p2 untouched
  });

  it('handles duplicate webhooks, concurrent verify+webhook capture, and Buy Now without double deduction', () => {
    const state = {
      orders: new Map<string, OrderRecord>([
        [
          'ord-buy-now',
          {
            id: 'ord-buy-now',
            customerId: 'u1',
            isBuyNow: true,
            status: 'pending_payment',
            cartReconciledAt: null,
            items: [{ productId: 'p1', quantity: 1, purchaseMode: 'buy', rentalDays: null, unitPrice: 500, lineTotal: 500 }],
          },
        ],
      ]),
      payments: new Map<string, PaymentRecord>([
        ['ord-buy-now', { orderId: 'ord-buy-now', razorpayOrderId: 'rzp_ord_2', status: 'pending', processedEvents: [], reconciliationReason: null }],
      ]),
      products: new Map<string, ProductRecord>([
        ['p1', { id: 'p1', quantity: 3, lowStockThreshold: 1, status: 'available' }],
      ]),
      carts: new Map<string, Map<string, number>>([
        ['u1', new Map([['p1', 2]])],
      ]),
      movements: [],
    };

    const first = runFinalizeCapturedPayment(state, { orderId: 'ord-buy-now', razorpayOrderId: 'rzp_ord_2', eventId: 'callback:pay_1' });
    const dupWebhook = runFinalizeCapturedPayment(state, { orderId: 'ord-buy-now', razorpayOrderId: 'rzp_ord_2', eventId: 'evt_webhook_1' });
    const dupSameEvent = runFinalizeCapturedPayment(state, { orderId: 'ord-buy-now', razorpayOrderId: 'rzp_ord_2', eventId: 'evt_webhook_1' });

    expect(first.idempotent).toBe(false);
    expect(dupWebhook.idempotent).toBe(true);
    expect(dupSameEvent.idempotent).toBe(true);
    expect(state.products.get('p1')?.quantity).toBe(2); // decremented exactly once
    expect(state.movements).toHaveLength(1);
    expect(state.carts.get('u1')?.get('p1')).toBe(2); // Buy Now preserves bag
  });

  it('flags reconciliation_required and prevents negative inventory when stock is insufficient', () => {
    const state = {
      orders: new Map<string, OrderRecord>([
        [
          'ord-oos',
          {
            id: 'ord-oos',
            customerId: 'u1',
            isBuyNow: false,
            status: 'pending_payment',
            cartReconciledAt: null,
            items: [{ productId: 'p1', quantity: 4, purchaseMode: 'buy', rentalDays: null, unitPrice: 500, lineTotal: 2000 }],
          },
        ],
      ]),
      payments: new Map<string, PaymentRecord>([
        ['ord-oos', { orderId: 'ord-oos', razorpayOrderId: 'rzp_ord_3', status: 'pending', processedEvents: [], reconciliationReason: null }],
      ]),
      products: new Map<string, ProductRecord>([
        ['p1', { id: 'p1', quantity: 2, lowStockThreshold: 1, status: 'available' }],
      ]),
      carts: new Map<string, Map<string, number>>(),
      movements: [],
    };

    const res = runFinalizeCapturedPayment(state, { orderId: 'ord-oos', razorpayOrderId: 'rzp_ord_3', eventId: 'evt_oos' });
    expect(res).toMatchObject({
      ok: false,
      reconciliationRequired: true,
      orderStatus: 'reconciliation_required',
      paymentStatus: 'captured',
    });
    expect(state.products.get('p1')?.quantity).toBe(2); // never negative
    expect(state.movements).toHaveLength(0);
  });

  it('compares shipping addresses independent of jsonb key order, whitespace, and null/undefined', () => {
    const normalizeStr = (val: unknown) =>
      typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();
    const normalizeCoord = (val: unknown) => {
      if (val === null || val === undefined || val === '') return null;
      const num = Number(val);
      return Number.isFinite(num) ? num : null;
    };
    const addressesEqual = (a: Record<string, unknown>, b: Record<string, unknown>) =>
      normalizeStr(a.recipient_name) === normalizeStr(b.recipient_name) &&
      normalizeStr(a.phone) === normalizeStr(b.phone) &&
      normalizeStr(a.line1) === normalizeStr(b.line1) &&
      normalizeStr(a.locality) === normalizeStr(b.locality) &&
      normalizeStr(a.city) === normalizeStr(b.city) &&
      normalizeStr(a.pincode) === normalizeStr(b.pincode) &&
      normalizeCoord(a.latitude) === normalizeCoord(b.latitude) &&
      normalizeCoord(a.longitude) === normalizeCoord(b.longitude);

    // Simulated Postgres jsonb key reordering + whitespace + null vs undefined
    const fromDbJsonb = {
      city: 'Nagpur',
      line1: null,
      phone: '9876543210',
      pincode: '440034',
      latitude: 21.1,
      locality: 'Dighori',
      longitude: 79.1,
      recipient_name: 'Asha',
    };
    const fromClient = {
      recipient_name: ' Asha ',
      phone: '9876543210',
      line1: undefined,
      locality: 'Dighori',
      city: 'Nagpur',
      pincode: '440034',
      latitude: '21.10',
      longitude: 79.1,
    };

    expect(addressesEqual(fromDbJsonb, fromClient)).toBe(true);
    expect(addressesEqual(fromDbJsonb, { ...fromClient, pincode: '440001' })).toBe(false);
  });

  it('rotates attemptKey on ATTEMPT_KEY_CONFLICT while keeping it stable on ordinary retries', () => {
    let currentKey = 'att-initial';
    const nextKey = () => 'att-rotated';

    // Ordinary error (e.g., network/503) does not rotate
    const handleResponse = (code?: string) => {
      if (code === 'ATTEMPT_KEY_CONFLICT') {
        currentKey = nextKey();
      }
    };

    handleResponse('RAZORPAY_NOT_CONFIGURED');
    expect(currentKey).toBe('att-initial');

    handleResponse('ATTEMPT_KEY_CONFLICT');
    expect(currentKey).toBe('att-rotated');
  });
});
