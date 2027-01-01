import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MapPin, Store, Truck } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { buildBreadcrumbJsonLd, buildLocalBusinessJsonLd } from '../../lib/seo';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { MarketplaceProduct, PublicShop } from '../../types';
import { ProductCard } from '../../components/ProductCard';
import { DEMO_SHOPS, getDemoProducts } from '../../lib/demoData';
import { FALLBACK_SHOP_SVG, onJewelleryImageError, onShopImageError } from '../../lib/imageFallbacks';

export function ShopProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const [liveShop, setLiveShop] = useState<PublicShop | null>(null);
  const [liveProducts, setLiveProducts] = useState<MarketplaceProduct[]>([]);
  const [loading, setLoading] = useState(Boolean(isSupabaseConfigured && slug));

  useEffect(() => {
    if (!isSupabaseConfigured || !slug) return;

    let cancelled = false;
    (async () => {
      // Public shop fields ONLY — zero phone, WhatsApp, email, or home address
      const { data: shopData } = await supabase
        .from('jeweller_profiles')
        .select(
          'id, shop_name, slug, profile_image, cover_image, description, locality, city, pincode, business_type, delivery_enabled, collection_enabled, reliability_score'
        )
        .eq('slug', slug)
        .eq('verification_status', 'approved')
        .maybeSingle();

      if (cancelled) return;
      if (shopData) {
        setLiveShop(shopData as PublicShop);
        const { data: prodData } = await supabase
          .from('products')
          .select('id, seller_id, name, slug, description, category_id, subcategory, price, quantity, primary_image, availability_status, is_trending, created_at')
          .eq('seller_id', shopData.id)
          .eq('moderation_status', 'approved')
          .neq('availability_status', 'archived')
          .order('created_at', { ascending: false });

        if (!cancelled) {
          const mapped: MarketplaceProduct[] = (prodData ?? []).map((p: any) => ({
            ...p,
            shop_name: shopData.shop_name,
            shop_slug: shopData.slug,
            shop_profile_image: shopData.profile_image,
            shop_locality: shopData.locality,
            shop_city: shopData.city,
            shop_pincode: shopData.pincode,
            delivery_enabled: shopData.delivery_enabled,
            collection_enabled: shopData.collection_enabled,
            distance_km: null,
            estimated_delivery_minutes: null,
          }));
          setLiveProducts(mapped);
        }
      }
      if (!cancelled) setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const demoShop = useMemo(
    () => (!isSupabaseConfigured && slug ? DEMO_SHOPS.find((s) => s.slug === slug) ?? null : null),
    [slug]
  );
  const shop = isSupabaseConfigured ? liveShop : demoShop;
  const products = useMemo(
    () =>
      isSupabaseConfigured
        ? liveProducts
        : demoShop
        ? getDemoProducts().filter((p) => p.seller_id === demoShop.id)
        : [],
    [liveProducts, demoShop]
  );

  if (loading) {
    return <div className="py-20 text-center text-sm text-neutral-500">Loading shop...</div>;
  }

  if (!shop) {
    return <div className="py-20 text-center text-sm text-neutral-600">Shop not found.</div>;
  }

  const shopDescription =
    shop.description?.trim() ||
    `Explore artificial, oxidised, and fashion jewellery from ${shop.shop_name} in ${shop.locality}, ${shop.city} on AURIVON.`;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <SeoHead
        title={`${shop.shop_name} — Jewellery Shop in ${shop.locality}, ${shop.city} | AURIVON`}
        description={shopDescription.slice(0, 160)}
        canonicalPath={`/shops/${shop.slug}`}
        ogImage={shop.cover_image || shop.profile_image}
        jsonLd={[
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: shop.shop_name, path: `/shops/${shop.slug}` },
          ]),
          buildLocalBusinessJsonLd(shop),
        ]}
      />
      <div className="overflow-hidden rounded-3xl border border-[#B38738]/25 bg-white">
        {shop.cover_image ? (
          <img
            src={shop.cover_image}
            alt={shop.shop_name}
            onError={onJewelleryImageError}
            className="h-40 w-full object-cover sm:h-64"
          />
        ) : (
          <div className="h-28 w-full bg-gradient-to-r from-[#722631] to-[#B38738]/80 sm:h-40" />
        )}

        <div className="px-4 pb-5 sm:px-6 sm:pb-6">
          <div className="-mt-10 flex flex-wrap items-end gap-3 sm:-mt-12 sm:gap-4">
            <img
              src={shop.profile_image || FALLBACK_SHOP_SVG}
              alt={shop.shop_name}
              onError={onShopImageError}
              className="h-20 w-20 rounded-full border-4 border-white bg-white object-cover shadow sm:h-24 sm:w-24"
            />
            <div className="min-w-0 flex-1 pt-2">
              <h1 className="font-display truncate text-2xl font-semibold text-[#252525] sm:text-3xl">{shop.shop_name}</h1>
              <p className="flex items-center gap-1.5 text-xs text-neutral-600 sm:text-sm">
                <MapPin className="h-4 w-4 shrink-0 text-[#722631]" />
                {shop.locality}, {shop.city}
              </p>
            </div>
            <div className="flex w-full flex-wrap gap-2 pt-1 text-xs sm:ml-auto sm:w-auto sm:pt-2">
              {shop.delivery_enabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF8F5] px-3 py-1 font-medium text-[#252525] border border-neutral-200">
                  <Truck className="h-3.5 w-3.5 text-[#B38738]" /> Delivery
                </span>
              )}
              {shop.collection_enabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF8F5] px-3 py-1 font-medium text-[#252525] border border-neutral-200">
                  <Store className="h-3.5 w-3.5 text-[#722631]" /> Shop Collection
                </span>
              )}
            </div>
          </div>

          {shop.description && (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-neutral-600">{shop.description}</p>
          )}
        </div>
      </div>

      <section className="mt-8">
        <h2 className="font-display text-2xl font-semibold text-[#252525]">
          Jewellery from {shop.shop_name} ({products.length})
        </h2>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>
    </main>
  );
}
