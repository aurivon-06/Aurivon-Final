import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ShieldCheck, Store, Truck } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { supabase } from '../../lib/supabaseClient';
import { formatINR } from '../../lib/format';

declare global {
  interface Window {
    Razorpay: any;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CheckoutPage() {
  const { items, subtotal, clearCart } = useCart();
  const { user, profile } = useAuth();
  const { location } = useLocationContext();
  const navigate = useNavigate();

  const [recipientName, setRecipientName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [line1, setLine1] = useState('');
  const [locality, setLocality] = useState(location.locality);
  const [city, setCity] = useState(location.city);
  const [pincode, setPincode] = useState(location.pincode);

  const sellerGroups = useMemo(() => {
    return Object.values(
      items.reduce<
        Record<
          string,
          {
            sellerId: string;
            shopName: string;
            deliveryEnabled: boolean;
            collectionEnabled: boolean;
            subtotal: number;
          }
        >
      >((acc, item) => {
        if (!acc[item.sellerId]) {
          acc[item.sellerId] = {
            sellerId: item.sellerId,
            shopName: item.shopName,
            deliveryEnabled: item.deliveryEnabled,
            collectionEnabled: item.collectionEnabled,
            subtotal: 0,
          };
        }
        acc[item.sellerId].subtotal += item.price * item.quantity;
        return acc;
      }, {})
    );
  }, [items]);

  const [fulfilmentOverrides, setFulfilmentOverrides] = useState<Record<string, 'delivery' | 'collection'>>({});
  const fulfilmentMap = useMemo(() => {
    const map: Record<string, 'delivery' | 'collection'> = {};
    for (const g of sellerGroups) {
      map[g.sellerId] = fulfilmentOverrides[g.sellerId] ?? (g.deliveryEnabled ? 'delivery' : 'collection');
    }
    return map;
  }, [sellerGroups, fulfilmentOverrides]);

  const [quotes, setQuotes] = useState<Record<string, { deliveryFee: number | null; serviceable: boolean; estimatedMinutes: number | null }>>({});
  const [quoteError, setQuoteError] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (pincode.trim().length < 6 || sellerGroups.length === 0) return;

    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setQuoteLoading(true);
      setQuoteError('');
      try {
        const payloadGroups = sellerGroups.map((g) => ({
          sellerId: g.sellerId,
          fulfilmentType: fulfilmentMap[g.sellerId] ?? 'delivery',
          subtotal: g.subtotal,
        }));

        const { data, error: fnErr } = await supabase.functions.invoke('delivery-quote', {
          body: {
            sellerGroups: payloadGroups,
            dropPincode: pincode.trim(),
            dropLat: location.latitude,
            dropLng: location.longitude,
          },
        });

        if (cancelled) return;
        if (fnErr || data?.error) {
          setQuoteError(data?.error ?? fnErr?.message ?? 'Unable to fetch delivery quote.');
          setQuotes({});
        } else {
          const nextQuotes: Record<string, { deliveryFee: number | null; serviceable: boolean; estimatedMinutes: number | null }> = {};
          for (const q of data.quotes ?? []) {
            nextQuotes[q.sellerId] = {
              deliveryFee: q.deliveryFee,
              serviceable: q.serviceable,
              estimatedMinutes: q.estimatedMinutes,
            };
          }
          setQuotes(nextQuotes);
        }
      } catch (err) {
        if (!cancelled) {
          setQuoteError(err instanceof Error ? err.message : 'Unable to fetch delivery quote.');
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pincode, fulfilmentMap, sellerGroups, location.latitude, location.longitude]);

  if (!user) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-semibold text-[#252525]">Sign In to Checkout</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Please sign in with your customer account to complete your order securely through AURIVON.
        </p>
        <Link
          to="/account?redirect=/checkout"
          className="mt-6 inline-block rounded-full bg-[#722631] px-6 py-3 text-sm font-medium text-white"
        >
          Sign In / Create Account
        </Link>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold">Nothing in Cart</h1>
        <Link to="/products" className="mt-4 inline-block text-sm text-[#722631] underline">
          Continue Shopping
        </Link>
      </main>
    );
  }

  const deliveryTotal = sellerGroups.reduce((sum, g) => {
    const mode = fulfilmentMap[g.sellerId] ?? 'delivery';
    if (mode === 'collection') return sum;
    return sum + (quotes[g.sellerId]?.deliveryFee ?? 0);
  }, 0);

  const allCollection = sellerGroups.every((g) => (fulfilmentMap[g.sellerId] ?? 'delivery') === 'collection');
  const missingDeliveryQuote = !allCollection && Object.keys(quotes).length === 0;
  const grandTotal = subtotal + deliveryTotal;

  const handlePay = async () => {
    setError('');
    if (!recipientName.trim() || !phone.trim() || !line1.trim() || !locality.trim() || !city.trim() || !pincode.trim()) {
      setError('Please fill in your complete delivery address and contact phone.');
      return;
    }

    setPaying(true);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        throw new Error('Could not load Razorpay Checkout.');
      }

      const { data: orderRes, error: orderErr } = await supabase.functions.invoke('razorpay-create-order', {
        body: {
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          shippingAddress: {
            recipient_name: recipientName.trim(),
            phone: phone.trim(),
            line1: line1.trim(),
            locality: locality.trim(),
            city: city.trim(),
            pincode: pincode.trim(),
            latitude: location.latitude,
            longitude: location.longitude,
          },
          fulfilmentChoices: sellerGroups.map((g) => ({
            sellerId: g.sellerId,
            fulfilmentType: fulfilmentMap[g.sellerId] ?? 'delivery',
          })),
        },
      });

      if (orderErr || orderRes?.error) {
        throw new Error(orderRes?.error ?? orderErr?.message ?? 'Failed to initialize payment.');
      }

      const options = {
        key: orderRes.keyId,
        amount: orderRes.amountPaise,
        currency: orderRes.currency,
        name: 'AURIVON',
        description: `Order ${orderRes.orderNumber}`,
        order_id: orderRes.razorpayOrderId,
        prefill: {
          name: recipientName.trim(),
          contact: phone.trim(),
          email: user.email,
        },
        theme: { color: '#722631' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const { data: verifyRes, error: verifyErr } = await supabase.functions.invoke(
            'razorpay-verify-payment',
            {
              body: {
                orderId: orderRes.orderId,
                ...response,
              },
            }
          );

          if (verifyErr || verifyRes?.error) {
            setError(verifyRes?.error ?? verifyErr?.message ?? 'Payment verification failed.');
            setPaying(false);
            return;
          }

          clearCart();
          navigate('/orders');
        },
        modal: {
          ondismiss: () => setPaying(false),
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp: any) => {
        setError(resp?.error?.description ?? 'Payment failed. Please try again.');
        setPaying(false);
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout error.');
      setPaying(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Checkout</h1>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Address */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <h2 className="font-display text-xl font-semibold text-[#252525]">Delivery Details</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Recipient Name"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              <input
                type="tel"
                placeholder="Mobile Number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              <input
                type="text"
                placeholder="House / Flat / Street Address"
                value={line1}
                onChange={(e) => setLine1(e.target.value)}
                className="sm:col-span-2 rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Locality"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              <input
                type="text"
                placeholder="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              <input
                type="text"
                maxLength={6}
                placeholder="PIN Code"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
            </div>
          </section>

          {/* Per-shop fulfilment */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <h2 className="font-display text-xl font-semibold text-[#252525]">
              Fulfilment by Shop
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              Delivery fees are quoted separately per shop from our delivery partner.
            </p>

            <div className="mt-4 space-y-3">
              {sellerGroups.map((g) => {
                const mode = fulfilmentMap[g.sellerId] ?? 'delivery';
                const q = quotes[g.sellerId];
                return (
                  <div key={g.sellerId} className="rounded-xl border border-neutral-200 bg-[#FAF8F5] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm text-[#252525]">{g.shopName}</span>
                      <span className="text-sm font-semibold text-[#722631]">{formatINR(g.subtotal)}</span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {g.deliveryEnabled && (
                        <button
                          type="button"
                          onClick={() => setFulfilmentOverrides((m) => ({ ...m, [g.sellerId]: 'delivery' }))}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border ${
                            mode === 'delivery'
                              ? 'border-[#722631] bg-[#722631] text-white'
                              : 'border-neutral-300 bg-white text-[#252525]'
                          }`}
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Delivery {q?.deliveryFee != null ? `(${formatINR(q.deliveryFee)})` : ''}
                        </button>
                      )}
                      {g.collectionEnabled && (
                        <button
                          type="button"
                          onClick={() => setFulfilmentOverrides((m) => ({ ...m, [g.sellerId]: 'collection' }))}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border ${
                            mode === 'collection'
                              ? 'border-[#722631] bg-[#722631] text-white'
                              : 'border-neutral-300 bg-white text-[#252525]'
                          }`}
                        >
                          <Store className="h-3.5 w-3.5" />
                          Shop Collection (Free)
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {quoteLoading && <p className="mt-3 text-xs text-[#B38738]">Fetching live delivery quote...</p>}
            {quoteError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{quoteError}</span>
              </div>
            )}
          </section>
        </div>

        {/* Summary */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-[#B38738]/30 bg-white p-5">
            <h2 className="font-display text-xl font-semibold text-[#252525]">Payment Summary</h2>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-neutral-600">Jewellery Subtotal</span>
                <span>{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-600">Delivery Total</span>
                <span>{allCollection ? '₹0 (Collection)' : missingDeliveryQuote ? 'Pending quote' : formatINR(deliveryTotal)}</span>
              </div>
              <div className="flex justify-between border-t border-neutral-200 pt-3 text-base font-bold text-[#722631]">
                <span>Total Payable</span>
                <span>{formatINR(grandTotal)}</span>
              </div>
            </div>

            {error && (
              <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>
            )}

            <button
              type="button"
              disabled={paying || (!allCollection && missingDeliveryQuote)}
              onClick={handlePay}
              className="mt-6 w-full rounded-full bg-[#722631] py-3 text-sm font-medium text-white transition hover:bg-[#581C25] disabled:opacity-50"
            >
              {paying ? 'Processing...' : `Pay ${formatINR(grandTotal)} with Razorpay`}
            </button>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-neutral-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Server-verified Razorpay Standard Checkout
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
