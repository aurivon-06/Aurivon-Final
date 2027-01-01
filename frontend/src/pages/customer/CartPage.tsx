import { Link, useNavigate } from 'react-router-dom';
import { Trash2, ShoppingBag, Store } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';
import { formatINR } from '../../lib/format';
import { FALLBACK_JEWELLERY_SVG, onJewelleryImageError } from '../../lib/imageFallbacks';
import { SeoHead } from '../../components/SeoHead';

export function CartPage() {
  const { items, subtotal, updateQuantity, removeItem } = useCart();
  const navigate = useNavigate();

  // Group items by seller
  const sellerGroups = Object.values(
    items.reduce<Record<string, { shopName: string; shopLocality: string; shopSlug: string; items: typeof items }>>(
      (acc, item) => {
        if (!acc[item.sellerId]) {
          acc[item.sellerId] = {
            shopName: item.shopName,
            shopLocality: item.shopLocality,
            shopSlug: item.shopSlug,
            items: [],
          };
        }
        acc[item.sellerId].items.push(item);
        return acc;
      },
      {}
    )
  );

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-20 text-center">
        <SeoHead title="Shopping Bag | AURIVON" description="Your AURIVON shopping bag." canonicalPath="/cart" noindex />
        <ShoppingBag className="mx-auto h-12 w-12 text-[#B38738]" />
        <h1 className="font-display mt-4 text-3xl font-semibold text-[#252525]">Your Bag is Empty</h1>
        <p className="mt-2 text-sm text-neutral-500">Explore artificial, oxidised & festive jewellery from local shops.</p>
        <Link
          to="/products"
          className="mt-6 inline-block rounded-full bg-[#722631] px-6 py-3 text-sm font-medium text-white hover:bg-[#581C25]"
        >
          Browse Jewellery
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <SeoHead title="Shopping Bag | AURIVON" description="Your AURIVON shopping bag." canonicalPath="/cart" noindex />
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Shopping Bag</h1>
      {sellerGroups.length > 1 && (
        <p className="mt-1 text-xs text-[#722631]">
          Your bag includes pieces from {sellerGroups.length} different shops. Each shop fulfils and ships separately.
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {sellerGroups.map((group) => (
            <div key={group.shopSlug} className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5">
              <div className="flex items-center gap-2 border-b border-neutral-100 pb-3 text-sm font-medium text-[#252525]">
                <Store className="h-4 w-4 text-[#B38738]" />
                <Link to={`/shops/${group.shopSlug}`} className="hover:text-[#722631]">
                  {group.shopName}
                </Link>
                <span className="text-xs font-normal text-neutral-500">• {group.shopLocality}</span>
              </div>

              <div className="divide-y divide-neutral-100">
                {group.items.map((item) => (
                  <div key={item.productId} className="flex items-center gap-3 py-3.5 sm:gap-4 sm:py-4">
                    <Link to={`/products/${item.slug}`} className="h-18 w-18 shrink-0 overflow-hidden rounded-xl bg-[#FAF8F5] sm:h-20 sm:w-20">
                      <img
                        src={item.primaryImage || FALLBACK_JEWELLERY_SVG}
                        alt={item.name}
                        onError={onJewelleryImageError}
                        className="h-full w-full object-cover"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link to={`/products/${item.slug}`} className="line-clamp-1 font-medium text-[#252525] hover:text-[#722631]">
                        {item.name}
                      </Link>
                      {item.purchaseMode === 'rent' && item.rentalDays && (
                        <p className="mt-0.5 text-[11px] font-medium text-[#B38738]">
                          Rental • {item.rentalDays} {item.rentalDays === 1 ? 'day' : 'days'}
                        </p>
                      )}
                      <p className="mt-1 text-sm font-semibold text-[#722631]">{formatINR(item.price)}</p>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="inline-flex items-center rounded-full border border-neutral-200">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                            className="px-2.5 py-0.5 text-sm"
                          >
                            −
                          </button>
                          <span className="px-2 text-xs font-medium">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                            className="px-2.5 py-0.5 text-sm"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          className="text-xs text-neutral-400 hover:text-red-600"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-4">
          <div className="rounded-2xl border border-[#B38738]/30 bg-white p-5">
            <h2 className="font-display text-xl font-semibold text-[#252525]">Order Summary</h2>
            <div className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between text-neutral-600">
                <span>Items Subtotal</span>
                <span className="font-medium text-[#252525]">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-neutral-500 text-xs">
                <span>Delivery Charges</span>
                <span>Calculated per shop at checkout</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/checkout')}
              className="mt-6 w-full rounded-full bg-[#722631] py-3 text-sm font-medium text-white transition hover:bg-[#581C25]"
            >
              Proceed to Checkout
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
