import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { buildBreadcrumbJsonLd, CATEGORY_SEO_META } from '../../lib/seo';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { useLocationContext } from '../../contexts/LocationContext';
import { Category, MarketplaceProduct } from '../../types';
import { ProductCard } from '../../components/ProductCard';
import { DEMO_CATEGORIES, getDemoProducts } from '../../lib/demoData';

export function ProductsPage() {
  const { slug: categoryParam } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { location } = useLocationContext();

  const [liveCategories, setLiveCategories] = useState<Category[]>([]);
  const [liveProducts, setLiveProducts] = useState<MarketplaceProduct[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [loadError, setLoadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const selectedCategory = categoryParam ?? '';
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const nearbyOnly = searchParams.get('nearby') === '1';
  const queryText = searchParams.get('q') ?? '';
  const sortMode = searchParams.get('sort') ?? '';

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabase
      .from('categories')
      .select('id, name, slug, image_url, description, sort_order, is_active')
      .eq('is_active', true)
      .order('sort_order')
      .then(({ data }) => setLiveCategories((data as Category[]) ?? []));
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setLoading(true);
      setLoadError('');
      const { data, error } = await supabase.rpc('get_nearby_products', {
        p_customer_lat: location.latitude,
        p_customer_lng: location.longitude,
        p_customer_city: location.city || null,
        p_category_slug: selectedCategory || null,
        p_search: queryText || null,
        p_min_price: minPrice ? Number(minPrice) : null,
        p_max_price: maxPrice ? Number(maxPrice) : null,
        p_only_available: onlyAvailable,
        p_max_distance_km: nearbyOnly ? 15 : null,
        p_limit: 48,
      });
      if (!cancelled) {
        if (error) {
          setLoadError(error.message || 'Unable to load products right now.');
          setLiveProducts([]);
        } else {
          setLiveProducts((data as MarketplaceProduct[]) ?? []);
        }
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location, selectedCategory, queryText, minPrice, maxPrice, onlyAvailable, nearbyOnly, reloadTick]);

  const categories = isSupabaseConfigured ? liveCategories : DEMO_CATEGORIES;
  const products = useMemo(() => {
    const base = isSupabaseConfigured
      ? liveProducts
      : getDemoProducts({
          lat: location.latitude,
          lng: location.longitude,
          categorySlug: selectedCategory || null,
          search: queryText || null,
          minPrice: minPrice ? Number(minPrice) : null,
          maxPrice: maxPrice ? Number(maxPrice) : null,
          onlyAvailable,
          maxDistanceKm: nearbyOnly ? 15 : null,
        });
    if (sortMode === 'newest') {
      return [...base].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    }
    return base;
  }, [liveProducts, location.latitude, location.longitude, selectedCategory, queryText, minPrice, maxPrice, onlyAvailable, nearbyOnly, sortMode]);

  const activeCategory = categories.find((c) => c.slug === selectedCategory);
  const categorySeo = selectedCategory ? CATEGORY_SEO_META[selectedCategory] : undefined;
  const hasFilterOrSearch = Boolean(queryText || minPrice || maxPrice || onlyAvailable || nearbyOnly || sortMode);
  const pageTitle = categorySeo
    ? categorySeo.title
    : activeCategory
    ? `${activeCategory.name} Online in Nagpur | AURIVON`
    : 'Shop Artificial & Fashion Jewellery Online in Nagpur | AURIVON';
  const pageDescription =
    categorySeo?.description ||
    activeCategory?.description ||
    'Browse artificial, imitation, oxidised, gold-plated, festive, and bridal jewellery from verified local shops in Nagpur on AURIVON.';

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <SeoHead
        title={pageTitle}
        description={pageDescription}
        canonicalPath={selectedCategory ? `/categories/${selectedCategory}` : '/products'}
        noindex={hasFilterOrSearch}
        jsonLd={[
          buildBreadcrumbJsonLd(
            selectedCategory
              ? [
                  { name: 'Home', path: '/' },
                  { name: 'Jewellery', path: '/products' },
                  { name: categorySeo?.heading || activeCategory?.name || selectedCategory, path: `/categories/${selectedCategory}` },
                ]
              : [
                  { name: 'Home', path: '/' },
                  { name: 'All Jewellery', path: '/products' },
                ]
          ),
        ]}
      />
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-200 pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#252525]">
            {activeCategory ? activeCategory.name : queryText ? `Results for "${queryText}"` : 'All Jewellery'}
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Showing results prioritised near {location.label}
          </p>
        </div>
        {queryText && (
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="text-xs font-medium text-[#722631] hover:underline"
          >
            Clear search
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="mt-5 grid grid-cols-2 gap-2.5 rounded-2xl border border-neutral-200/80 bg-white p-3.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3 sm:p-4">
        <div className="col-span-2 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-neutral-500 uppercase sm:col-span-1">
          <SlidersHorizontal className="h-4 w-4 text-[#B38738]" />
          Filters
        </div>

        <select
          aria-label="Filter by category"
          value={selectedCategory}
          onChange={(e) => {
            const nextSlug = e.target.value;
            const search = searchParams.toString();
            const qs = search ? `?${search}` : '';
            navigate(nextSlug ? `/categories/${nextSlug}${qs}` : `/products${qs}`);
          }}
          className="col-span-2 w-full rounded-xl border border-neutral-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-[#B38738] focus:outline-none sm:w-auto sm:py-1.5"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>{c.name}</option>
          ))}
        </select>

        <input
          type="number"
          min={0}
          placeholder="Min ₹"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value)}
          className="w-full rounded-xl border border-neutral-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-[#B38738] focus:outline-none sm:w-24 sm:py-1.5"
        />
        <input
          type="number"
          min={0}
          placeholder="Max ₹"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className="w-full rounded-xl border border-neutral-200 bg-[#FAF8F5] px-3 py-2 text-sm focus:border-[#B38738] focus:outline-none sm:w-24 sm:py-1.5"
        />

        <label className="flex cursor-pointer items-center gap-2 text-sm text-[#252525]">
          <input
            type="checkbox"
            checked={onlyAvailable}
            onChange={(e) => setOnlyAvailable(e.target.checked)}
            className="accent-[#722631]"
          />
          In Stock Only
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-[#252525]">
          <input
            type="checkbox"
            checked={nearbyOnly}
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.checked) {
                next.set('nearby', '1');
              } else {
                next.delete('nearby');
              }
              setSearchParams(next, { replace: true });
            }}
            className="accent-[#722631]"
          />
          Nearby Shops (≤ 15 km)
        </label>
      </div>

      {loading ? (
        <p className="mt-10 text-center text-sm text-neutral-500">Loading jewellery...</p>
      ) : loadError ? (
        <div className="mt-10 rounded-2xl border border-red-200 bg-white p-8 text-center">
          <p className="text-sm text-red-700">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="mt-4 rounded-full bg-[#722631] px-5 py-2 text-xs font-medium text-white"
          >
            Retry
          </button>
        </div>
      ) : products.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center text-sm text-neutral-600">
          No matching jewellery found. Try adjusting your filters or location.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </main>
  );
}
