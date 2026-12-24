import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { useLocationContext } from '../../contexts/LocationContext';
import { Category, MarketplaceProduct } from '../../types';
import { ProductCard } from '../../components/ProductCard';
import { DEMO_CATEGORIES, getDemoProducts } from '../../lib/demoData';

export function ProductsPage() {
  const { slug: categoryParam } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { location } = useLocationContext();

  const [liveCategories, setLiveCategories] = useState<Category[]>([]);
  const [liveProducts, setLiveProducts] = useState<MarketplaceProduct[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  const [categoryOverride, setCategoryOverride] = useState<string | null>(null);
  const selectedCategory = categoryOverride ?? categoryParam ?? '';
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [nearbyOnly, setNearbyOnly] = useState(searchParams.get('nearby') === '1');
  const queryText = searchParams.get('q') ?? '';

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
      const { data } = await supabase.rpc('get_nearby_products', {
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
        setLiveProducts((data as MarketplaceProduct[]) ?? []);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location, selectedCategory, queryText, minPrice, maxPrice, onlyAvailable, nearbyOnly]);

  const categories = isSupabaseConfigured ? liveCategories : DEMO_CATEGORIES;
  const products = useMemo(() => {
    if (isSupabaseConfigured) return liveProducts;
    return getDemoProducts({
      lat: location.latitude,
      lng: location.longitude,
      categorySlug: selectedCategory || null,
      search: queryText || null,
      minPrice: minPrice ? Number(minPrice) : null,
      maxPrice: maxPrice ? Number(maxPrice) : null,
      onlyAvailable,
      maxDistanceKm: nearbyOnly ? 15 : null,
    });
  }, [liveProducts, location.latitude, location.longitude, selectedCategory, queryText, minPrice, maxPrice, onlyAvailable, nearbyOnly]);

  const activeCategory = categories.find((c) => c.slug === selectedCategory);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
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
      <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-neutral-200/80 bg-white p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-neutral-500 uppercase">
          <SlidersHorizontal className="h-4 w-4 text-[#B38738]" />
          Filters
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setCategoryOverride(e.target.value)}
          className="rounded-xl border border-neutral-200 bg-[#FAF8F5] px-3 py-1.5 text-sm focus:border-[#B38738] focus:outline-none"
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
          className="w-24 rounded-xl border border-neutral-200 bg-[#FAF8F5] px-3 py-1.5 text-sm focus:border-[#B38738] focus:outline-none"
        />
        <input
          type="number"
          min={0}
          placeholder="Max ₹"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className="w-24 rounded-xl border border-neutral-200 bg-[#FAF8F5] px-3 py-1.5 text-sm focus:border-[#B38738] focus:outline-none"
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
            onChange={(e) => setNearbyOnly(e.target.checked)}
            className="accent-[#722631]"
          />
          Nearby Shops (≤ 15 km)
        </label>
      </div>

      {loading ? (
        <p className="mt-10 text-center text-sm text-neutral-500">Loading jewellery...</p>
      ) : products.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center text-sm text-neutral-600">
          No matching jewellery found. Try adjusting your filters or location.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </main>
  );
}
