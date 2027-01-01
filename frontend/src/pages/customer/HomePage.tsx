import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Sparkles, Truck } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { buildOrganizationJsonLd, buildWebsiteJsonLd } from '../../lib/seo';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { useLocationContext } from '../../contexts/LocationContext';
import { Category, MarketplaceProduct, PublicShop } from '../../types';
import { ProductCard } from '../../components/ProductCard';
import { formatDistance } from '../../lib/format';
import { DEMO_CATEGORIES, getDemoProducts, getDemoShops } from '../../lib/demoData';
import { FALLBACK_SHOP_SVG, getCategoryImageUrl, onJewelleryImageError, onShopImageError } from '../../lib/imageFallbacks';

export function HomePage() {
  const { location, openLocationModal } = useLocationContext();
  const [liveCategories, setLiveCategories] = useState<Category[]>([]);
  const [liveProducts, setLiveProducts] = useState<MarketplaceProduct[]>([]);
  const [liveShops, setLiveShops] = useState<PublicShop[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [loadError, setLoadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setLoading(true);
      setLoadError('');
      const [catRes, nearbyRes, shopsRes] = await Promise.all([
        supabase
          .from('categories')
          .select('id, name, slug, image_url, description, sort_order, is_active')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase.rpc('get_nearby_products', {
          p_customer_lat: location.latitude,
          p_customer_lng: location.longitude,
          p_customer_city: location.city || null,
          p_limit: 24,
        }),
        supabase.rpc('get_nearby_shops', {
          p_customer_lat: location.latitude,
          p_customer_lng: location.longitude,
          p_customer_city: location.city || null,
          p_limit: 8,
        }),
      ]);

      if (cancelled) return;
      if (catRes.error || nearbyRes.error || shopsRes.error) {
        setLoadError('Unable to load the latest catalogue right now. Please try again.');
      }
      setLiveCategories((catRes.data as Category[]) ?? []);
      setLiveProducts((nearbyRes.data as MarketplaceProduct[]) ?? []);
      setLiveShops((shopsRes.data as PublicShop[]) ?? []);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [location.latitude, location.longitude, location.city, reloadTick]);

  const categories = isSupabaseConfigured ? liveCategories : DEMO_CATEGORIES;
  const allProducts = useMemo(
    () =>
      isSupabaseConfigured
        ? liveProducts
        : getDemoProducts({ lat: location.latitude, lng: location.longitude }),
    [liveProducts, location.latitude, location.longitude]
  );
  const nearYou = useMemo(() => allProducts.slice(0, 8), [allProducts]);
  const newArrivals = useMemo(
    () =>
      [...allProducts]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 8),
    [allProducts]
  );
  const trending = useMemo(() => allProducts.filter((p) => p.is_trending).slice(0, 8), [allProducts]);
  const shops = useMemo(
    () => (isSupabaseConfigured ? liveShops : getDemoShops(location.latitude, location.longitude)),
    [liveShops, location.latitude, location.longitude]
  );

  const fasterDelivery = nearYou.filter((p) => p.delivery_enabled).slice(0, 4);

  return (
    <main className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 sm:pb-12">
      <SeoHead
        title="Artificial Jewellery Online in Nagpur | AURIVON"
        description="Shop artificial, oxidised, gold-plated, festive and bridal jewellery from verified local shops in Nagpur. Local Jewellery. Delivered Today on AURIVON."
        canonicalPath="/"
        jsonLd={[buildOrganizationJsonLd(), buildWebsiteJsonLd()]}
      />
      {loadError && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-white p-4 text-sm text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="rounded-full bg-[#722631] px-4 py-1.5 text-xs font-medium text-white"
          >
            Retry
          </button>
        </div>
      )}
      {/* Main Hero */}
      <section className="mt-4 overflow-hidden rounded-3xl border border-[#B38738]/25 bg-white sm:mt-6">
        <div className="grid items-center lg:grid-cols-2">
          <div className="p-5 sm:p-12">
            <button
              type="button"
              onClick={openLocationModal}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B38738]/30 bg-[#FAF8F5] px-3 py-1 text-xs font-medium text-[#722631] active:scale-95"
            >
              <MapPin className="h-3.5 w-3.5" />
              Shopping near {location.label} • Change
            </button>
            <h1 className="font-display mt-3 text-3xl leading-tight font-semibold text-[#252525] sm:mt-4 sm:text-5xl">
              Local Jewellery.
              <span className="block text-[#722631]">Delivered Today.</span>
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-neutral-600 sm:mt-4 sm:text-base">
              Discover artificial, oxidised, gold-plated, festive and bridal jewellery from trusted neighbourhood jewellers near you.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5 sm:mt-6 sm:gap-3">
              <Link
                to="/products"
                className="inline-flex items-center gap-2 rounded-full bg-[#722631] px-5 py-2.5 text-sm font-medium text-white transition active:scale-95 hover:bg-[#581C25] sm:px-6 sm:py-3"
              >
                Explore Jewellery
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/jeweller/register"
                className="inline-flex items-center rounded-full border border-[#B38738] px-5 py-2.5 text-sm font-medium text-[#252525] transition active:scale-95 hover:bg-[#FAF8F5] sm:px-6 sm:py-3"
              >
                Sell Your Designs
              </Link>
            </div>
          </div>

          <div className="relative h-48 sm:h-80 lg:h-[420px]">
            <img
              src="https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1200&q=85"
              alt="Curated artificial and festive jewellery collection"
              onError={onJewelleryImageError}
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Shop by Category */}
      <section className="mt-12">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#252525] sm:text-3xl">
              Shop by Category
            </h2>
            <p className="mt-0.5 text-sm text-neutral-500">Curated styles for everyday, festive & bridal wear</p>
          </div>
          <Link to="/products" className="text-sm font-medium text-[#722631] hover:underline">
            View all
          </Link>
        </div>

        <div className="no-scrollbar mt-4 flex snap-x gap-3 overflow-x-auto pb-1 sm:mt-5 sm:grid sm:grid-cols-3 sm:overflow-visible md:grid-cols-4 lg:grid-cols-6">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              to={`/categories/${cat.slug}`}
              className="group w-28 shrink-0 snap-start overflow-hidden rounded-2xl border border-neutral-200/80 bg-white transition active:scale-95 hover:border-[#B38738] sm:w-auto"
            >
              <div className="aspect-square overflow-hidden bg-[#FAF8F5]">
                <img
                  src={getCategoryImageUrl(cat.slug, cat.image_url)}
                  alt={cat.name}
                  loading="lazy"
                  onError={onJewelleryImageError}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
              <p className="line-clamp-1 px-2 py-2 text-center text-xs font-medium text-[#252525] sm:px-2.5 sm:py-2.5 sm:text-sm">
                {cat.name}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Near You */}
      <section className="mt-12">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#252525] sm:text-3xl">
              Near You
            </h2>
            <p className="mt-0.5 text-sm text-neutral-500">
              Ranked by proximity and delivery availability around {location.locality}
            </p>
          </div>
          <Link to="/products?nearby=1" className="text-sm font-medium text-[#722631] hover:underline">
            See more
          </Link>
        </div>

        {loading ? (
          <p className="mt-6 text-sm text-neutral-500">Loading nearby jewellery...</p>
        ) : nearYou.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-[#B38738]/40 bg-white p-8 text-center">
            <p className="text-sm text-neutral-600">
              No approved products found yet near {location.label}.
            </p>
            <Link to="/jeweller/register" className="mt-2 inline-block text-sm font-medium text-[#722631] hover:underline">
              Are you a local jeweller? List your shop
            </Link>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {nearYou.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>

      {/* Available for Faster Delivery */}
      {fasterDelivery.length > 0 && (
        <section className="mt-12">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-[#B38738]" />
            <h2 className="font-display text-2xl font-semibold text-[#252525] sm:text-3xl">
              Available for Faster Delivery
            </h2>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {fasterDelivery.map((p) => (
              <ProductCard key={`fast-${p.id}`} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* New Arrivals */}
      {newArrivals.length > 0 && (
        <section className="mt-12">
          <div className="flex items-end justify-between">
            <h2 className="font-display text-2xl font-semibold text-[#252525] sm:text-3xl">
              New Arrivals
            </h2>
            <Link to="/products?sort=newest" className="text-sm font-medium text-[#722631] hover:underline">
              View all
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {newArrivals.slice(0, 4).map((p) => (
              <ProductCard key={`new-${p.id}`} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Trending Jewellery */}
      {trending.length > 0 && (
        <section className="mt-12">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#B38738]" />
            <h2 className="font-display text-2xl font-semibold text-[#252525] sm:text-3xl">
              Trending Jewellery
            </h2>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {trending.slice(0, 4).map((p) => (
              <ProductCard key={`trend-${p.id}`} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Explore More Shops */}
      <section className="mt-12">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#252525] sm:text-3xl">
              Explore More Shops
            </h2>
            <p className="mt-0.5 text-sm text-neutral-500">
              Verified local and online jewellery boutiques
            </p>
          </div>
        </div>

        {shops.length === 0 ? (
          <p className="mt-4 text-sm text-neutral-500">Verified shops will appear here once approved.</p>
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {shops.map((shop) => {
              const dist = formatDistance(shop.distance_km);
              return (
                <Link
                  key={shop.id}
                  to={`/shops/${shop.slug}`}
                  className="flex items-center gap-3.5 rounded-2xl border border-neutral-200/80 bg-white p-4 transition hover:border-[#B38738]"
                >
                  <img
                    src={shop.profile_image || FALLBACK_SHOP_SVG}
                    alt={shop.shop_name}
                    onError={onShopImageError}
                    className="h-14 w-14 shrink-0 rounded-full border border-[#B38738]/30 object-cover"
                  />
                  <div className="min-w-0">
                    <h3 className="truncate font-medium text-[#252525]">{shop.shop_name}</h3>
                    <p className="truncate text-xs text-neutral-500">
                      {shop.locality}, {shop.city}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-[#722631]">
                      {dist ? `${dist} • ` : ''}
                      {shop.product_count ?? 0} designs
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
