import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Heart, MapPin, ShieldCheck, ShoppingBag, Store, Truck } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { buildBreadcrumbJsonLd, buildProductJsonLd } from '../../lib/seo';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { MarketplaceProduct } from '../../types';
import { availabilityBadge, formatINR } from '../../lib/format';
import {
  calculateRentalQuote,
  MAX_RENTAL_DAYS,
  MIN_RENTAL_DAYS,
  RENTAL_DEPRECIATION_RATE,
  RENTAL_PROFIT_RATE,
  RENTAL_RISK_RATE,
  RENTAL_X_FACTOR,
} from '../../lib/rental';
import { useCart } from '../../contexts/CartContext';
import { useWishlist } from '../../contexts/WishlistContext';
import { getDemoProducts } from '../../lib/demoData';
import {
  FALLBACK_JEWELLERY_SVG,
  FALLBACK_SHOP_SVG,
  onJewelleryImageError,
  onShopImageError,
} from '../../lib/imageFallbacks';

interface ProductImageRow {
  id: string;
  image_url: string;
  is_primary: boolean;
}

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  return <ProductDetailContent key={slug ?? ''} slug={slug} />;
}

function ProductDetailContent({ slug }: { slug?: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { items, addItem, setBuyNowIntent } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();

  const [liveProduct, setLiveProduct] = useState<MarketplaceProduct | null>(null);
  const [liveImages, setLiveImages] = useState<ProductImageRow[]>([]);
  const [selectedImage, setSelectedImage] = useState('');
  const [qty, setQty] = useState(1);
  const [purchaseMode, setPurchaseMode] = useState<'buy' | 'rent'>('buy');
  const [rentalDays, setRentalDays] = useState(1);
  const [added, setAdded] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(Boolean(isSupabaseConfigured && slug));
  const [loadError, setLoadError] = useState('');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !slug) return;

    let cancelled = false;
    (async () => {
      // Select ONLY public-safe shop columns — never phone, email, WhatsApp, or street address
      const { data, error } = await supabase
        .from('products')
        .select(`
          id, seller_id, name, slug, description, category_id, subcategory, price, quantity,
          primary_image, availability_status, is_trending, created_at,
          categories ( name, slug ),
          jeweller_profiles!inner (
            shop_name, slug, profile_image, locality, city, pincode, delivery_enabled, collection_enabled
          )
        `)
        .eq('slug', slug)
        .maybeSingle();

      if (cancelled) return;
      if (error) {
        setLoadError('Unable to load this piece right now. Please try again.');
        setLoading(false);
        return;
      }
      if (data) {
        const row: any = data;
        const mapped: MarketplaceProduct = {
          id: row.id,
          seller_id: row.seller_id,
          name: row.name,
          slug: row.slug,
          description: row.description,
          category_id: row.category_id,
          category_name: row.categories?.name,
          category_slug: row.categories?.slug,
          subcategory: row.subcategory,
          price: row.price,
          quantity: row.quantity,
          primary_image: row.primary_image,
          availability_status: row.availability_status,
          is_trending: row.is_trending,
          created_at: row.created_at,
          shop_name: row.jeweller_profiles.shop_name,
          shop_slug: row.jeweller_profiles.slug,
          shop_profile_image: row.jeweller_profiles.profile_image,
          shop_locality: row.jeweller_profiles.locality,
          shop_city: row.jeweller_profiles.city,
          shop_pincode: row.jeweller_profiles.pincode,
          delivery_enabled: row.jeweller_profiles.delivery_enabled,
          collection_enabled: row.jeweller_profiles.collection_enabled,
          distance_km: null,
          estimated_delivery_minutes: null,
        };
        setLiveProduct(mapped);
        setSelectedImage(mapped.primary_image);

        const [{ data: imgs }, rentalCheck] = await Promise.all([
          supabase
            .from('product_images')
            .select('id, image_url, is_primary')
            .eq('product_id', row.id)
            .order('is_primary', { ascending: false })
            .order('sort_order', { ascending: true }),
          supabase
            .from('products')
            .select('rental_enabled')
            .eq('id', row.id)
            .maybeSingle(),
        ]);

        if (!cancelled) {
          setLiveImages((imgs as ProductImageRow[]) ?? []);
          if (!rentalCheck.error && rentalCheck.data && 'rental_enabled' in rentalCheck.data) {
            setLiveProduct((prev) =>
              prev ? { ...prev, rental_enabled: Boolean((rentalCheck.data as any).rental_enabled) } : prev
            );
          }
        }
      }
      if (!cancelled) setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const demoProduct = useMemo(
    () => (!isSupabaseConfigured && slug ? getDemoProducts().find((p) => p.slug === slug) ?? null : null),
    [slug]
  );
  const product = isSupabaseConfigured ? liveProduct : demoProduct;
  const images = useMemo(
    () =>
      isSupabaseConfigured
        ? liveImages
        : demoProduct
        ? [{ id: 'demo-img', image_url: demoProduct.primary_image, is_primary: true }]
        : [],
    [liveImages, demoProduct]
  );
  const activeImage = selectedImage || product?.primary_image || '';

  const fromCatalogue = (location.state as { fromCatalogue?: string } | null)?.fromCatalogue;
  const backHref =
    typeof fromCatalogue === 'string' && fromCatalogue.startsWith('/') && !fromCatalogue.startsWith('//')
      ? fromCatalogue
      : '/products';
  const backLabel = backHref !== '/products' ? 'Back to results' : 'All Jewellery';

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-20 text-center text-sm text-neutral-500">
        Loading product...
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#252525]">Unable to Load Product</h1>
        <p className="mt-2 text-sm text-neutral-600">{loadError}</p>
        <Link
          to={backHref}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#722631] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          {backLabel}
        </Link>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold">Product Not Found</h1>
        <Link to="/products" className="mt-4 inline-block text-sm font-medium text-[#722631] hover:underline">
          Browse Jewellery
        </Link>
      </main>
    );
  }

  const badge = availabilityBadge(product.availability_status, product.quantity);
  const canBuy =
    (product.availability_status === 'available' || product.availability_status === 'low_stock') &&
    product.quantity > 0;

  const gallery =
    images.length > 0 ? images : [{ id: 'primary', image_url: product.primary_image, is_primary: true }];

  const existingCartQty = items.find((i) => i.productId === product.id)?.quantity ?? 0;

  const showFeedback = (msg: string, isAdded: boolean) => {
    setAdded(isAdded);
    setFeedback(msg);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setAdded(false);
      setFeedback('');
    }, 2200);
  };

  const canRent = Boolean(product.rental_enabled);
  const activeMode: 'buy' | 'rent' = canRent && purchaseMode === 'rent' ? 'rent' : 'buy';
  const rentalQuote = calculateRentalQuote(Number(product.price), rentalDays);
  const activeUnitPrice = activeMode === 'rent' ? rentalQuote.total : Number(product.price);

  const handleAdd = () => {
    const remaining = Math.max(0, product.quantity - existingCartQty);
    if (remaining <= 0) {
      showFeedback(`Stock limit reached (${product.quantity} max in bag).`, false);
      return;
    }
    const addedCount = Math.min(qty, remaining);
    addItem(product, addedCount, {
      purchaseMode: activeMode,
      rentalDays: activeMode === 'rent' ? rentalDays : undefined,
    });
    if (addedCount < qty) {
      showFeedback(`Added ${addedCount}. Stock limit (${product.quantity}) reached.`, true);
    } else {
      showFeedback(
        activeMode === 'rent'
          ? `Added ${addedCount} rental (${rentalDays}d) to bag.`
          : `Added ${addedCount} to bag.`,
        true
      );
    }
  };

  const handleBuyNow = () => {
    setBuyNowIntent(product.id, qty, {
      purchaseMode: activeMode,
      rentalDays: activeMode === 'rent' ? rentalDays : undefined,
    });
    navigate('/checkout?mode=buy_now');
  };

  const wishlisted = isWishlisted(product.id);

  const productDescription =
    product.description?.trim() ||
    `Buy ${product.name} from ${product.shop_name} in ${product.shop_locality}, ${product.shop_city} on AURIVON.`;
  const productImages = gallery.map((g) => g.image_url).filter(Boolean);

  return (
    <main className={`mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 ${canBuy ? 'pb-36 md:pb-8' : 'pb-10'}`}>
      <SeoHead
        title={`${product.name} | ${product.shop_name} | AURIVON`}
        description={productDescription.slice(0, 160)}
        canonicalPath={`/products/${product.slug}`}
        ogType="product"
        ogImage={activeImage || product.primary_image}
        jsonLd={[
          buildProductJsonLd(product, productImages),
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/' },
            ...(product.category_name && product.category_slug
              ? [{ name: product.category_name, path: `/categories/${product.category_slug}` }]
              : [{ name: 'Jewellery', path: '/products' }]),
            { name: product.name, path: `/products/${product.slug}` },
          ]),
        ]}
      />
      <div className="mb-4">
        <Link
          to={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#722631] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#722631] focus-visible:ring-offset-2 rounded"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Image Gallery */}
        <div className="lg:col-span-7">
          <div className="relative aspect-[4/5] overflow-hidden rounded-3xl border border-neutral-200 bg-white">
            <img
              src={activeImage || product.primary_image || FALLBACK_JEWELLERY_SVG}
              alt={product.name}
              onError={onJewelleryImageError}
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={() => toggleWishlist(product)}
              aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
              className="absolute top-3.5 right-3.5 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200/80 bg-white/95 text-[#722631] shadow-sm backdrop-blur transition active:scale-90 hover:bg-white"
            >
              <Heart className={`h-5 w-5 ${wishlisted ? 'fill-[#722631] text-[#722631]' : 'text-[#252525]'}`} />
            </button>
          </div>
          {gallery.length > 1 && (
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {gallery.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  aria-label={`View photo ${idx + 1} of ${product.name}`}
                  aria-pressed={activeImage === img.image_url}
                  onClick={() => setSelectedImage(img.image_url)}
                  className={`h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#722631] focus-visible:ring-offset-2 ${
                    activeImage === img.image_url ? 'border-[#722631]' : 'border-transparent'
                  }`}
                >
                  <img
                    src={img.image_url || FALLBACK_JEWELLERY_SVG}
                    alt={`${product.name} photo ${idx + 1}`}
                    loading="lazy"
                    onError={onJewelleryImageError}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details */}
        <div className="lg:col-span-5">
          {product.category_name && (
            <Link
              to={product.category_slug ? `/categories/${product.category_slug}` : '/products'}
              className="text-xs font-medium tracking-wider text-[#B38738] uppercase hover:underline"
            >
              {product.category_name}
            </Link>
          )}
          <h1 className="font-display mt-1 text-2xl font-semibold text-[#252525] sm:text-4xl">
            {product.name}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-2xl font-bold text-[#722631]">{formatINR(Number(product.price))}</span>
            <span className={`rounded-full border px-3 py-0.5 text-xs font-medium ${badge.cls}`}>
              {badge.label} {canBuy ? `(${product.quantity} left)` : ''}
            </span>
          </div>

          {/* Shop Identity Card (Strictly Public Info Only) */}
          <Link
            to={`/shops/${product.shop_slug}`}
            className="mt-5 flex items-center gap-3.5 rounded-2xl border border-[#B38738]/30 bg-white p-3.5 transition hover:border-[#B38738] sm:mt-6 sm:p-4"
          >
            <img
              src={product.shop_profile_image || FALLBACK_SHOP_SVG}
              alt={product.shop_name}
              onError={onShopImageError}
              className="h-12 w-12 shrink-0 rounded-full border border-[#B38738]/40 object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-[#252525]">{product.shop_name}</p>
              <p className="flex items-center gap-1 text-xs text-neutral-500">
                <MapPin className="h-3.5 w-3.5 text-[#722631]" />
                {product.shop_locality}, {product.shop_city}
              </p>
            </div>
            <span className="text-xs font-medium text-[#722631]">View Shop →</span>
          </Link>

          {/* Fulfilment Options */}
          <div className="mt-5 space-y-2 rounded-2xl border border-neutral-200/80 bg-white p-4 text-sm text-neutral-700">
            {product.collection_enabled && (
              <div className="flex items-center gap-2.5">
                <Store className="h-4 w-4 text-[#722631]" />
                <span>Shop collection option available at checkout</span>
              </div>
            )}
            {product.delivery_enabled && (
              <div className="flex items-center gap-2.5">
                <Truck className="h-4 w-4 text-[#B38738]" />
                <span>Local delivery option checked at checkout</span>
              </div>
            )}
            <div className="flex items-center gap-2.5 text-xs text-neutral-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Secure checkout via AURIVON • 3-hour change-of-mind return window</span>
            </div>
          </div>

          {/* Single Responsive Purchase Bar: fixed above mobile tabs <768px, normal flow >=768px */}
          {canBuy ? (
            <div
              className="bottom-above-mobile-nav fixed inset-x-0 z-40 border-t border-[#B38738]/20 bg-white/95 px-3 py-2.5 backdrop-blur md:static md:inset-auto md:z-auto md:mt-6 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none"
              aria-label="Purchase options"
            >
              <div className="mx-auto max-w-6xl space-y-2.5">
                {canRent && (
                  <div className="space-y-1.5">
                    <div className="inline-flex rounded-full border border-[#B38738]/30 bg-[#FAF8F5] p-0.5 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => setPurchaseMode('buy')}
                        className={`rounded-full px-3 py-1 transition ${
                          activeMode === 'buy'
                            ? 'bg-[#722631] text-white'
                            : 'text-[#252525] hover:text-[#722631]'
                        }`}
                      >
                        Buy ({formatINR(Number(product.price))})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPurchaseMode('rent')}
                        className={`rounded-full px-3 py-1 transition ${
                          activeMode === 'rent'
                            ? 'bg-[#722631] text-white'
                            : 'text-[#252525] hover:text-[#722631]'
                        }`}
                      >
                        Rent ({formatINR(rentalQuote.dailyRate)}/day)
                      </button>
                    </div>
                    {activeMode === 'rent' && (
                      <p className="text-[11px] text-neutral-500">
                        Rental rate: {rentalDays}d × {(RENTAL_X_FACTOR * 100).toFixed(0)}% ×{' '}
                        {formatINR(Number(product.price))} (margin {(RENTAL_PROFIT_RATE * 100).toFixed(0)}% +
                        depreciation {(RENTAL_DEPRECIATION_RATE * 100).toFixed(0)}% + risk{' '}
                        {(RENTAL_RISK_RATE * 100).toFixed(0)}%)
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-neutral-600 sm:text-sm">Qty</span>
                      <div className="inline-flex items-center rounded-full border border-neutral-200 bg-white">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          disabled={qty <= 1}
                          onClick={() => setQty((q) => Math.max(1, q - 1))}
                          className="rounded-l-full px-3 py-1 text-sm font-medium text-[#252525] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#722631]"
                        >
                          −
                        </button>
                        <span className="min-w-7 px-2 text-center text-sm font-medium" aria-live="polite">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          disabled={qty >= product.quantity}
                          onClick={() => setQty((q) => Math.min(product.quantity, q + 1))}
                          className="rounded-r-full px-3 py-1 text-sm font-medium text-[#252525] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#722631]"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {activeMode === 'rent' && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-neutral-600 sm:text-sm">Days</span>
                        <div className="inline-flex items-center rounded-full border border-neutral-200 bg-white">
                          <button
                            type="button"
                            aria-label="Decrease rental days"
                            disabled={rentalDays <= MIN_RENTAL_DAYS}
                            onClick={() => setRentalDays((d) => Math.max(MIN_RENTAL_DAYS, d - 1))}
                            className="rounded-l-full px-3 py-1 text-sm font-medium text-[#252525] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#722631]"
                          >
                            −
                          </button>
                          <span className="min-w-7 px-2 text-center text-sm font-medium" aria-live="polite">
                            {rentalDays}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase rental days"
                            disabled={rentalDays >= MAX_RENTAL_DAYS}
                            onClick={() => setRentalDays((d) => Math.min(MAX_RENTAL_DAYS, d + 1))}
                            className="rounded-r-full px-3 py-1 text-sm font-medium text-[#252525] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#722631]"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-neutral-500">
                      {activeMode === 'rent' ? `Rent (${rentalDays}d) ` : 'Total '}
                    </span>
                    <span className="text-base font-bold text-[#722631]">
                      {formatINR(activeUnitPrice * qty)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleAdd}
                    className="inline-flex flex-1 min-w-0 items-center justify-center gap-1.5 rounded-full border border-[#722631] bg-white py-2.5 text-xs font-medium text-[#722631] transition active:scale-95 hover:bg-[#722631]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#722631] focus-visible:ring-offset-2 sm:py-3 sm:text-sm"
                  >
                    <ShoppingBag className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      {added ? 'Added!' : activeMode === 'rent' ? 'Add Rental' : 'Add to Cart'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBuyNow}
                    className="flex-1 min-w-0 rounded-full bg-[#722631] py-2.5 text-xs font-medium text-white transition active:scale-95 hover:bg-[#581C25] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#722631] focus-visible:ring-offset-2 sm:py-3 sm:text-sm"
                  >
                    {activeMode === 'rent' ? 'Rent Now' : 'Buy Now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWishlist(product)}
                    aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-white text-[#722631] transition active:scale-95 hover:border-[#B38738] sm:h-11 sm:w-11"
                  >
                    <Heart className={`h-5 w-5 ${wishlisted ? 'fill-[#722631]' : ''}`} />
                  </button>
                </div>

                <p className="min-h-4 text-xs text-[#722631]" role="status" aria-live="polite">
                  {feedback}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-neutral-200 bg-white p-4 text-sm text-neutral-600">
              <p className="font-medium text-[#252525]">This piece is currently unavailable for purchase.</p>
              <Link to="/products" className="mt-2 inline-block text-xs font-medium text-[#722631] hover:underline">
                Explore available jewellery →
              </Link>
            </div>
          )}

          {product.description && (
            <div className="mt-8 border-t border-neutral-200 pt-5">
              <h2 className="text-sm font-semibold tracking-wider text-[#252525] uppercase">
                About this piece
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-neutral-600">
                {product.description}
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
