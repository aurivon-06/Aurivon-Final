import { Link } from 'react-router-dom';
import { Heart, ShoppingBag } from 'lucide-react';
import { useWishlist } from '../../contexts/WishlistContext';
import { useCart } from '../../contexts/CartContext';
import { ProductCard } from '../../components/ProductCard';
import { SeoHead } from '../../components/SeoHead';

export function WishlistPage() {
  const { items, clearWishlist, removeFromWishlist } = useWishlist();
  const { addItem } = useCart();

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center sm:py-20">
        <SeoHead title="My Wishlist | AURIVON" description="Saved jewellery on AURIVON." canonicalPath="/wishlist" noindex />
        <Heart className="mx-auto h-12 w-12 text-[#B38738]" />
        <h1 className="font-display mt-4 text-3xl font-semibold text-[#252525]">Your Wishlist is Empty</h1>
        <p className="mt-2 text-sm text-neutral-500">
          Tap the heart icon on any piece to save it here for later.
        </p>
        <Link
          to="/products"
          className="mt-6 inline-block rounded-full bg-[#722631] px-6 py-3 text-sm font-medium text-white transition active:scale-95 hover:bg-[#581C25]"
        >
          Browse Jewellery
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <SeoHead title="My Wishlist | AURIVON" description="Saved jewellery on AURIVON." canonicalPath="/wishlist" noindex />
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-neutral-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#252525] sm:text-3xl">
            My Wishlist ({items.length})
          </h1>
          <p className="mt-1 text-xs text-neutral-500 sm:text-sm">
            Saved artificial, oxidised &amp; festive designs from local shops
          </p>
        </div>
        <button
          type="button"
          onClick={clearWishlist}
          className="text-xs font-medium text-neutral-500 underline hover:text-[#722631]"
        >
          Clear Wishlist
        </button>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {items.map((product) => (
          <div key={product.id} className="flex flex-col gap-2">
            <ProductCard product={product} />
            {product.availability_status !== 'out_of_stock' &&
              product.availability_status !== 'temporarily_unavailable' &&
              product.quantity > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    addItem(product, 1);
                    removeFromWishlist(product.id);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#722631] bg-white px-3 py-2 text-xs font-medium text-[#722631] transition active:scale-95 hover:bg-[#722631] hover:text-white"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  Move to Bag
                </button>
              )}
          </div>
        ))}
      </div>
    </main>
  );
}
