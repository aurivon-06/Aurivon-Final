import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ShieldCheck, Store, Truck } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { getDemoProducts } from '../../lib/demoData';
import { formatINR } from '../../lib/format';
import { calculateRentalQuote, clampRentalDays } from '../../lib/rental';
import { buildCheckoutSignature } from '../../lib/checkoutAttempt';
import { SeoHead } from '../../components/SeoHead';
import { CartItem } from '../../types';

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

function createAttemptKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CheckoutPage() {
  const [searchParams] = useSearchParams();
  const isBuyNow = searchParams.get('mode') === 'buy_now';

  const { items: bagItems, buyNowIntent, consumePurchasedItems, clearBuyNowIntent } = useCart();
  const { user, profile } = useAuth();
  const { location } = useLocationContext();
  const navigate = useNavigate();

  const [buyNowItem, setBuyNowItem] = useState<CartItem | null>(null);
  const [buyNowLoading, setBuyNowLoading] = useState(Boolean(isBuyNow && buyNowIntent));
  const [buyNowError, setBuyNowError] = useState('');

  // Resolve Buy Now intent from authoritative product data (demo or Supabase)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;

      if (!isBuyNow) {
        setBuyNowItem(null);
        setBuyNowLoading(false);
        setBuyNowError('');
        return;
      }
      if (!buyNowIntent) {
        setBuyNowItem(null);
        setBuyNowLoading(false);
        return;
      }

      setBuyNowLoading(true);
      setBuyNowError('');

      if (!isSupabaseConfigured) {
        const demo = getDemoProducts().find((p) => p.id === buyNowIntent.productId);
        if (!demo) {
          setBuyNowItem(null);
          setBuyNowError('Selected piece is no longer available.');
        } else {
          const isRent = buyNowIntent.purchaseMode === 'rent' && Boolean(demo.rental_enabled);
          const days = isRent ? clampRentalDays(buyNowIntent.rentalDays ?? 1) : undefined;
          const unitPrice = isRent && days ? calculateRentalQuote(Number(demo.price), days).total : Number(demo.price);
          setBuyNowItem({
            productId: demo.id,
            sellerId: demo.seller_id,
            name: demo.name,
            slug: demo.slug,
            price: unitPrice,
            quantity: Math.min(demo.quantity, buyNowIntent.quantity),
            maxQuantity: demo.quantity,
            primaryImage: demo.primary_image,
            shopName: demo.shop_name,
            shopSlug: demo.shop_slug,
            shopLocality: demo.shop_locality,
            shopProfileImage: demo.shop_profile_image,
            deliveryEnabled: demo.delivery_enabled,
            collectionEnabled: demo.collection_enabled,
            purchaseMode: isRent ? 'rent' : 'buy',
            rentalDays: days,
          });
        }
        setBuyNowLoading(false);
        return;
      }

      const { data, error: prodErr } = await supabase
        .from('products')
        .select(`
          id, seller_id, name, slug, price, quantity, primary_image, availability_status,
          jeweller_profiles!inner (
            shop_name, slug, profile_image, locality, delivery_enabled, collection_enabled
          )
        `)
        .eq('id', buyNowIntent.productId)
        .maybeSingle();

      if (cancelled) return;
      if (prodErr || !data) {
        setBuyNowItem(null);
        setBuyNowError('Unable to load the selected piece for Buy Now.');
        setBuyNowLoading(false);
        return;
      }

      const row: any = data;
      const available =
        (row.availability_status === 'available' || row.availability_status === 'low_stock') &&
        row.quantity > 0;

      if (!available) {
        setBuyNowItem(null);
        setBuyNowError(`${row.name} is currently out of stock or unavailable.`);
        setBuyNowLoading(false);
        return;
      }

      const isRent = buyNowIntent.purchaseMode === 'rent';
      const days = isRent ? clampRentalDays(buyNowIntent.rentalDays ?? 1) : undefined;
      const unitPrice = isRent && days ? calculateRentalQuote(Number(row.price), days).total : Number(row.price);

      setBuyNowItem({
        productId: row.id,
        sellerId: row.seller_id,
        name: row.name,
        slug: row.slug,
        price: unitPrice,
        quantity: Math.min(row.quantity, buyNowIntent.quantity),
        maxQuantity: row.quantity,
        primaryImage: row.primary_image,
        shopName: row.jeweller_profiles.shop_name,
        shopSlug: row.jeweller_profiles.slug,
        shopLocality: row.jeweller_profiles.locality,
        shopProfileImage: row.jeweller_profiles.profile_image,
        deliveryEnabled: row.jeweller_profiles.delivery_enabled,
        collectionEnabled: row.jeweller_profiles.collection_enabled,
        purchaseMode: isRent ? 'rent' : 'buy',
        rentalDays: days,
      });
      setBuyNowLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [isBuyNow, buyNowIntent]);

  const checkoutItems = useMemo(
    () => (isBuyNow ? (buyNowItem ? [buyNowItem] : []) : bagItems),
    [isBuyNow, buyNowItem, bagItems]
  );

  const subtotal = useMemo(
    () => checkoutItems.reduce((sum, i) => sum + i.price * i.quantity, 0),
    [checkoutItems]
  );

  const [recipientName, setRecipientName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [line1, setLine1] = useState('');
  const [locality, setLocality] = useState(location.locality);
  const [city, setCity] = useState(location.city);
  const [pincode, setPincode] = useState(location.pincode);

  const sellerGroups = useMemo(() => {
    return Object.values(
      checkoutItems.reduce<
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
  }, [checkoutItems]);

  const [fulfilmentOverrides, setFulfilmentOverrides] = useState<Record<string, 'delivery' | 'collection'>>({});
  const fulfilmentMap = useMemo(() => {
    const map: Record<string, 'delivery' | 'collection'> = {};
    for (const g of sellerGroups) {
      // Prefer shop collection by default when supported so collection-only pilot works seamlessly
      const defaultMode: 'delivery' | 'collection' = g.collectionEnabled ? 'collection' : 'delivery';
      map[g.sellerId] = fulfilmentOverrides[g.sellerId] ?? defaultMode;
    }
    return map;
  }, [sellerGroups, fulfilmentOverrides]);

  const deliveryGroups = useMemo(
    () => sellerGroups.filter((g) => fulfilmentMap[g.sellerId] === 'delivery'),
    [sellerGroups, fulfilmentMap]
  );
  const allCollection = deliveryGroups.length === 0;

  const [quotes, setQuotes] = useState<
    Record<string, { deliveryFee: number | null; serviceable: boolean; estimatedMinutes: number | null }>
  >({});
  const [quoteError, setQuoteError] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const quoteReqIdRef = useRef(0);

  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [pendingMessage, setPendingMessage] = useState('');

  // Reset attempt key whenever the basket composition, rental selection, address, or fulfilment choices change
  const basketSignature = useMemo(
    () =>
      buildCheckoutSignature({
        isBuyNow,
        items: checkoutItems,
        fulfilmentMap,
        shippingAddress: {
          recipientName,
          phone,
          line1,
          locality,
          city,
          pincode,
          latitude: location.latitude,
          longitude: location.longitude,
        },
      }),
    [
      isBuyNow,
      checkoutItems,
      fulfilmentMap,
      recipientName,
      phone,
      line1,
      locality,
      city,
      pincode,
      location.latitude,
      location.longitude,
    ]
  );
  const attemptKeyRef = useRef<string>(createAttemptKey());
  useEffect(() => {
    attemptKeyRef.current = createAttemptKey();
  }, [basketSignature]);

  // Fetch quotes only when there are delivery groups, and invalidate immediately on dependency change
  useEffect(() => {
    quoteReqIdRef.current += 1;
    const reqId = quoteReqIdRef.current;
    let cancelled = false;

    (async () => {
      await Promise.resolve();
      if (cancelled || reqId !== quoteReqIdRef.current) return;

      setQuotes({});
      setQuoteError('');

      if (allCollection || pincode.trim().length < 6 || deliveryGroups.length === 0) {
        setQuoteLoading(false);
        return;
      }

      setQuoteLoading(true);
      try {
        const payloadGroups = deliveryGroups.map((g) => ({
          sellerId: g.sellerId,
          fulfilmentType: 'delivery' as const,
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

        if (cancelled || reqId !== quoteReqIdRef.current) return;
        if (fnErr || data?.error) {
          setQuoteError(data?.error ?? fnErr?.message ?? 'Unable to fetch delivery quote.');
          setQuotes({});
        } else {
          const nextQuotes: Record<
            string,
            { deliveryFee: number | null; serviceable: boolean; estimatedMinutes: number | null }
          > = {};
          for (const q of data.quotes ?? []) {
            nextQuotes[q.sellerId] = {
              deliveryFee: q.deliveryFee,
              serviceable: Boolean(q.serviceable),
              estimatedMinutes: q.estimatedMinutes ?? null,
            };
          }
          setQuotes(nextQuotes);
        }
      } catch (err) {
        if (!cancelled && reqId === quoteReqIdRef.current) {
          setQuoteError(err instanceof Error ? err.message : 'Unable to fetch delivery quote.');
        }
      } finally {
        if (!cancelled && reqId === quoteReqIdRef.current) {
          setQuoteLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [allCollection, pincode, deliveryGroups, location.latitude, location.longitude]);

  const navLinks = (
    <div className="mb-4 flex flex-wrap items-center gap-4 text-xs font-medium text-[#722631]">
      <Link to="/cart" className="inline-flex items-center gap-1 hover:underline">
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to bag
      </Link>
      <Link to="/products" className="hover:underline">
        Continue shopping
      </Link>
    </div>
  );

  if (!user) {
    const redirectTarget = isBuyNow ? '/checkout?mode=buy_now' : '/checkout';
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="font-display text-3xl font-semibold text-[#252525]">Sign In to Checkout</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Please sign in with your customer account to complete your order securely through AURIVON.
        </p>
        <Link
          to={`/account?redirect=${encodeURIComponent(redirectTarget)}`}
          className="mt-6 inline-block rounded-full bg-[#722631] px-6 py-3 text-sm font-medium text-white"
        >
          Sign In / Create Account
        </Link>
        <div className="mt-6 flex justify-center gap-4 text-xs font-medium text-[#722631]">
          <Link to="/cart" className="hover:underline">
            Back to bag
          </Link>
          <Link to="/products" className="hover:underline">
            Continue shopping
          </Link>
        </div>
      </main>
    );
  }

  if (buyNowLoading) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center text-sm text-neutral-500">
        Preparing your Buy Now checkout...
      </main>
    );
  }

  if (checkoutItems.length === 0) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#252525]">
          {buyNowError ? 'Piece Unavailable' : isBuyNow ? 'Buy Now Session Expired' : 'Nothing in Bag'}
        </h1>
        {buyNowError && <p className="mt-2 text-sm text-red-600">{buyNowError}</p>}
        <div className="mt-5 flex justify-center gap-4 text-sm font-medium text-[#722631]">
          <Link to="/cart" className="underline">
            Back to bag
          </Link>
          <Link to="/products" className="underline">
            Continue shopping
          </Link>
        </div>
      </main>
    );
  }

  const deliveryTotal = deliveryGroups.reduce((sum, g) => {
    const q = quotes[g.sellerId];
    return sum + (q?.serviceable && q.deliveryFee != null ? q.deliveryFee : 0);
  }, 0);

  const missingDeliveryQuote =
    !allCollection &&
    (quoteLoading ||
      deliveryGroups.some((g) => {
        const q = quotes[g.sellerId];
        return !q || !q.serviceable || q.deliveryFee === null || q.deliveryFee === undefined;
      }));

  const grandTotal = subtotal + deliveryTotal;

  const handlePay = async () => {
    setError('');
    setPendingMessage('');

    if (!recipientName.trim() || !phone.trim()) {
      setError('Please enter your contact name and mobile number.');
      return;
    }
    if (!allCollection && (!line1.trim() || !locality.trim() || !city.trim() || pincode.trim().length < 6)) {
      setError('Please fill in your complete delivery address and 6-digit PIN code.');
      return;
    }
    if (missingDeliveryQuote) {
      setError('A valid, serviceable delivery quote is required for every delivery shop.');
      return;
    }

    setPaying(true);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        throw new Error('Could not load Razorpay Checkout.');
      }

      const expectedTotalPaise = Math.round(grandTotal * 100);

      const { data: orderRes, error: orderErr } = await supabase.functions.invoke('razorpay-create-order', {
        body: {
          attemptKey: attemptKeyRef.current,
          isBuyNow,
          expectedTotalPaise,
          items: checkoutItems.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            purchaseMode: i.purchaseMode ?? 'buy',
            rentalDays: i.rentalDays,
          })),
          shippingAddress: allCollection
            ? {
                recipient_name: recipientName.trim(),
                phone: phone.trim(),
                line1: null,
                locality: locality.trim() || null,
                city: city.trim() || null,
                pincode: pincode.trim() || null,
                latitude: location.latitude,
                longitude: location.longitude,
              }
            : {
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
            fulfilmentType: fulfilmentMap[g.sellerId] ?? 'collection',
          })),
        },
      });

      if (orderErr || orderRes?.error) {
        let errCode = orderRes?.code as string | undefined;
        let errMsg = (orderRes?.error ?? orderErr?.message ?? 'Failed to initialize payment.') as string;
        const errCtx = (orderErr as { context?: Response } | null)?.context;
        if (errCtx && typeof errCtx.clone === 'function') {
          try {
            const payload = (await errCtx.clone().json()) as { code?: string; error?: string };
            if (payload?.code) errCode = payload.code;
            if (payload?.error) errMsg = payload.error;
          } catch {
            // Keep fallback message
          }
          if (errCtx.status === 409 && !errCode) {
            errCode = 'ATTEMPT_KEY_CONFLICT';
          }
        }
        if (errCode === 'ATTEMPT_KEY_CONFLICT') {
          attemptKeyRef.current = createAttemptKey();
        }
        throw new Error(errMsg);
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

          if (verifyRes?.orderStatus === 'confirmed' && verifyRes?.status === 'captured') {
            if (isBuyNow) {
              clearBuyNowIntent();
            } else {
              consumePurchasedItems(checkoutItems.map((i) => i.productId));
            }
            navigate('/orders');
            return;
          }

          // Payment is authorized/pending capture — do not falsely treat as confirmed
          setPendingMessage(
            'Your payment is awaiting final capture confirmation. Check My Orders shortly for the confirmed status.'
          );
          setPaying(false);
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
      <SeoHead title="Checkout | AURIVON" description="Complete your AURIVON order securely." canonicalPath="/checkout" noindex />
      {navLinks}
      <h1 className="font-display text-3xl font-semibold text-[#252525]">
        {isBuyNow ? 'Express Checkout (Buy Now)' : 'Checkout'}
      </h1>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Contact & Address */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <h2 className="font-display text-xl font-semibold text-[#252525]">
              {allCollection ? 'Contact Details for Shop Collection' : 'Delivery & Contact Details'}
            </h2>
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
              {!allCollection && (
                <>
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
                </>
              )}
            </div>
          </section>

          {/* Per-shop fulfilment */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <h2 className="font-display text-xl font-semibold text-[#252525]">Fulfilment by Shop</h2>
            <p className="mt-1 text-xs text-neutral-500">
              Choose shop collection or delivery (when available from a configured partner).
            </p>

            <div className="mt-4 space-y-3">
              {sellerGroups.map((g) => {
                const mode = fulfilmentMap[g.sellerId] ?? 'collection';
                const q = quotes[g.sellerId];
                return (
                  <div key={g.sellerId} className="rounded-xl border border-neutral-200 bg-[#FAF8F5] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-[#252525]">{g.shopName}</span>
                      <span className="text-sm font-semibold text-[#722631]">{formatINR(g.subtotal)}</span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {g.collectionEnabled && (
                        <button
                          type="button"
                          onClick={() => setFulfilmentOverrides((m) => ({ ...m, [g.sellerId]: 'collection' }))}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                            mode === 'collection'
                              ? 'border-[#722631] bg-[#722631] text-white'
                              : 'border-neutral-300 bg-white text-[#252525]'
                          }`}
                        >
                          <Store className="h-3.5 w-3.5" />
                          Shop Collection (Free)
                        </button>
                      )}
                      {g.deliveryEnabled && (
                        <button
                          type="button"
                          onClick={() => setFulfilmentOverrides((m) => ({ ...m, [g.sellerId]: 'delivery' }))}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                            mode === 'delivery'
                              ? 'border-[#722631] bg-[#722631] text-white'
                              : 'border-neutral-300 bg-white text-[#252525]'
                          }`}
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Delivery {q?.serviceable && q.deliveryFee != null ? `(${formatINR(q.deliveryFee)})` : ''}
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
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{quoteError}</span>
              </div>
            )}
          </section>
        </div>

        {/* Summary */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-[#B38738]/30 bg-white p-5">
            <h2 className="font-display text-xl font-semibold text-[#252525]">Order & Payment Summary</h2>

            <div className="mt-4 space-y-2.5 border-b border-neutral-200 pb-4">
              {checkoutItems.map((item) => (
                <div key={item.productId} className="flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#252525]">
                      {item.name}
                      {item.purchaseMode === 'rent' && item.rentalDays ? ` (Rental • ${item.rentalDays}d)` : ''}
                    </p>
                    <p className="text-neutral-500">
                      {item.shopName} • Qty {item.quantity} × {formatINR(item.price)}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-[#252525]">
                    {formatINR(item.price * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-neutral-600">Jewellery Subtotal</span>
                <span>{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-600">Delivery Total</span>
                <span>
                  {allCollection
                    ? '₹0 (Shop Collection)'
                    : missingDeliveryQuote
                    ? 'Quote required'
                    : formatINR(deliveryTotal)}
                </span>
              </div>
              <div className="flex justify-between border-t border-neutral-200 pt-3 text-base font-bold text-[#722631]">
                <span>Total Payable</span>
                <span>{formatINR(grandTotal)}</span>
              </div>
            </div>

            {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
            {pendingMessage && (
              <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{pendingMessage}</p>
            )}

            <button
              type="button"
              disabled={paying || missingDeliveryQuote}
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
