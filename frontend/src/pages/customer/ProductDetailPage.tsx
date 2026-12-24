import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MapPin, ShieldCheck, ShoppingBag, Store, Truck } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { MarketplaceProduct } from '../../types';
import { availabilityBadge, formatINR } from '../../lib/format';
import { useCart } from '../../contexts/CartContext';
import { getDemoProducts } from '../../lib/demoData';
import { FALLBACK_JEWELLERY_SVG, onJewelleryImageError } from '../../lib/imageFallbacks';

interface ProductImageRow {
  id: string;
  image_url: string;
  is_primary: boolean;
}

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { addItem } = useCart();

  const [liveProduct, setLiveProduct] = useState<MarketplaceProduct | null>(null);
  const [liveImages, setLiveImages] = useState<ProductImageRow[]>([]);
  const [selectedImage, setSelectedImage] = useState('');
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [loading, setLoading] = useState(Boolean(isSupabaseConfigured && slug));

  useEffect(() => {
    if (!isSupabaseConfigured || !slug) return;

    let cancelled = false;
    (async () => {
      // Select ONLY public-safe shop columns — never phone, email, WhatsApp, or street address
      const { data } = await supabase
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

        const { data: imgs } = await supabase
          .from('product_images')
          .select('id, image_url, is_primary')
          .eq('product_id', row.id)
          .order('is_primary', { ascending: false })
          .order('sort_order', { ascending: true });

        if (!cancelled) {
          setLiveImages((imgs as ProductImageRow[]) ?? []);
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

  if (loading) {
    return <div className="py-20 text-center text-sm text-neutral-500">Loading product...</div>;
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold">Product Not Found</h1>
        <Link to="/products" className="mt-4 inline-block text-sm font-medium text-[#722631] hover:underline">
          Browse Jewellery
        </Link>
      </div>
    );
  }

  const badge = availabilityBadge(product.availability_status, product.quantity);
  const canBuy =
    (product.availability_status === 'available' || product.availability_status === 'low_stock') &&
    product.quantity > 0;

  const gallery =
    images.length > 0 ? images : [{ id: 'primary', image_url: product.primary_image, is_primary: true }];

  const handleAdd = () => {
    addItem(product, qty);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1800);
  };

  const handleBuyNow = () => {
    addItem(product, qty);
    navigate('/checkout');
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Image Gallery */}
        <div className="lg:col-span-7">
          <div className="aspect-[4/5] overflow-hidden rounded-3xl border border-neutral-200 bg-white">
            <img
              src={activeImage || product.primary_image || FALLBACK_JEWELLERY_SVG}
              alt={product.name}
              onError={onJewelleryImageError}
              className="h-full w-full object-cover"
            />
          </div>
          {gallery.length > 1 && (
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {gallery.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedImage(img.image_url)}
                  className={`h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 ${
                    activeImage === img.image_url ? 'border-[#722631]' : 'border-transparent'
                  }`}
                >
                  <img src={img.image_url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details */}
        <div className="lg:col-span-5">
          {product.category_name && (
            <Link
              to={`/categories/${product.category_slug}`}
              className="text-xs font-medium tracking-wider text-[#B38738] uppercase hover:underline"
            >
              {product.category_name}
            </Link>
          )}
          <h1 className="font-display mt-1 text-3xl font-semibold text-[#252525] sm:text-4xl">
            {product.name}
          </h1>

          <div className="mt-3 flex items-center gap-3">
            <span className="text-2xl font-bold text-[#722631]">{formatINR(Number(product.price))}</span>
            <span className={`rounded-full border px-3 py-0.5 text-xs font-medium ${badge.cls}`}>
              {badge.label} {canBuy ? `(${product.quantity} left)` : ''}
            </span>
          </div>

          {/* Shop Identity Card (Strictly Public Info Only) */}
          <Link
            to={`/shops/${product.shop_slug}`}
            className="mt-6 flex items-center gap-3.5 rounded-2xl border border-[#B38738]/30 bg-white p-4 transition hover:border-[#B38738]"
          >
            <img
              src={product.shop_profile_image}
              alt={product.shop_name}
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
          <div className="mt-5 space-y-2 rounded-2xl bg-white p-4 text-sm text-neutral-700 border border-neutral-200/80">
            {product.delivery_enabled && (
              <div className="flex items-center gap-2.5">
                <Truck className="h-4 w-4 text-[#B38738]" />
                <span>Local courier delivery available (live quote shown at checkout)</span>
              </div>
            )}
            {product.collection_enabled && (
              <div className="flex items-center gap-2.5">
                <Store className="h-4 w-4 text-[#722631]" />
                <span>Shop collection option available at checkout</span>
              </div>
            )}
            <div className="flex items-center gap-2.5 text-xs text-neutral-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Secure checkout via AURIVON • 3-hour change-of-mind return window</span>
            </div>
          </div>

          {/* Quantity & Actions */}
          {canBuy && (
            <div className="mt-6 space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-neutral-600">Quantity</span>
                <div className="inline-flex items-center rounded-full border border-neutral-200 bg-white">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="px-3.5 py-1.5 text-sm font-medium"
                  >
                    −
                  </button>
                  <span className="px-3 text-sm font-medium">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(product.quantity, q + 1))}
                    className="px-3.5 py-1.5 text-sm font-medium"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleAdd}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-[#722631] bg-white py-3 text-sm font-medium text-[#722631] transition active:scale-95 hover:bg-[#722631]/5"
                >
                  <ShoppingBag className="h-4 w-4" />
                  {added ? 'Added!' : 'Add to Cart'}
                </button>
                <button
                  type="button"
                  onClick={handleBuyNow}
                  className="rounded-full bg-[#722631] py-3 text-sm font-medium text-white transition active:scale-95 hover:bg-[#581C25]"
                >
                  Buy Now
                </button>
              </div>
            </div>
          )}

          {product.description && (
            <div className="mt-8 border-t border-neutral-200 pt-5 pb-16 md:pb-0">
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

      {/* Sticky Mobile App Action Bar */}
      {canBuy && (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-50 border-t border-[#B38738]/20 bg-white/95 px-4 py-2.5 backdrop-blur md:hidden">
          <div className="flex items-center gap-2.5">
            <div className="min-w-0 pr-1">
              <p className="text-[11px] text-neutral-500">Price</p>
              <p className="text-base font-bold text-[#722631]">{formatINR(Number(product.price) * qty)}</p>
            </div>
            <button
              type="button"
              onClick={handleAdd}
              className="flex-1 rounded-full border border-[#722631] bg-white py-2.5 text-sm font-medium text-[#722631] active:scale-95"
            >
              {added ? 'Added!' : 'Add to Cart'}
            </button>
            <button
              type="button"
              onClick={handleBuyNow}
              className="flex-1 rounded-full bg-[#722631] py-2.5 text-sm font-medium text-white active:scale-95"
            >
              Buy Now
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
