import { Link, useLocation } from 'react-router-dom';
import { Heart, MapPin } from 'lucide-react';
import { MarketplaceProduct } from '../types';
import { availabilityBadge, formatDistance, formatINR } from '../lib/format';
import { FALLBACK_JEWELLERY_SVG, FALLBACK_SHOP_SVG, onJewelleryImageError, onShopImageError } from '../lib/imageFallbacks';
import { useWishlist } from '../contexts/WishlistContext';

interface ProductCardProps {
  product: MarketplaceProduct;
}

export function ProductCard({ product }: ProductCardProps) {
  const badge = availabilityBadge(product.availability_status, product.quantity);
  const dist = formatDistance(product.distance_km);
  const location = useLocation();
  const catalogueOrigin = `${location.pathname}${location.search}`;
  const { isWishlisted, toggleWishlist } = useWishlist();
  const saved = isWishlisted(product.id);

  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-neutral-200/80 bg-white transition hover:border-[#B38738]/60 hover:shadow-sm">
      <Link
        to={`/products/${product.slug}`}
        state={{ fromCatalogue: catalogueOrigin }}
        className="relative aspect-[4/5] w-full overflow-hidden bg-[#FAF8F5]"
      >
        <img
          src={product.primary_image || FALLBACK_JEWELLERY_SVG}
          alt={product.name}
          loading="lazy"
          onError={onJewelleryImageError}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
        <span
          className={`absolute top-2 left-2 rounded-full border px-2 py-0.5 text-[10px] font-medium sm:top-2.5 sm:left-2.5 sm:px-2.5 sm:text-[11px] ${badge.cls}`}
        >
          {badge.label}
        </span>
        {product.rental_enabled && (
          <span className="absolute bottom-2 left-2 rounded-full border border-[#B38738]/40 bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#722631] sm:bottom-2.5 sm:left-2.5">
            Rent Available
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWishlist(product);
          }}
          aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}
          className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200/80 bg-white/90 text-[#722631] shadow-sm backdrop-blur transition active:scale-90 hover:bg-white sm:top-2.5 sm:right-2.5"
        >
          <Heart className={`h-4 w-4 ${saved ? 'fill-[#722631] text-[#722631]' : 'text-[#252525]'}`} />
        </button>
      </Link>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3.5">
        <Link
          to={`/products/${product.slug}`}
          state={{ fromCatalogue: catalogueOrigin }}
          className="line-clamp-2 text-sm font-medium text-[#252525] group-hover:text-[#722631]"
        >
          {product.name}
        </Link>

        <p className="mt-1.5 text-base font-semibold text-[#722631]">
          {formatINR(Number(product.price))}
        </p>

        <div className="mt-auto pt-3">
          <Link
            to={`/shops/${product.shop_slug}`}
            className="flex items-center gap-2 rounded-xl bg-[#FAF8F5] p-2 transition hover:bg-[#FAF8F5]/80"
          >
            <img
              src={product.shop_profile_image || FALLBACK_SHOP_SVG}
              alt={product.shop_name}
              onError={onShopImageError}
              className="h-7 w-7 shrink-0 rounded-full border border-[#B38738]/30 object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[#252525]">{product.shop_name}</p>
              <p className="flex items-center gap-1 truncate text-[11px] text-neutral-500">
                <MapPin className="h-3 w-3 shrink-0 text-[#B38738]" />
                <span>{product.shop_locality}</span>
                {dist && <span className="text-[#722631]">• {dist}</span>}
              </p>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
