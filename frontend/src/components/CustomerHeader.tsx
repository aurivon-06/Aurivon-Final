import { useState, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, MapPin, Search, ShoppingBag, User } from 'lucide-react';
import { useLocationContext } from '../contexts/LocationContext';
import { useCart } from '../contexts/CartContext';
import { useWishlist } from '../contexts/WishlistContext';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { NotificationBell } from './NotificationBell';

const NAV_CATEGORIES = [
  { name: 'All Jewellery', slug: '' },
  { name: 'Earrings', slug: 'earrings' },
  { name: 'Necklaces', slug: 'necklaces' },
  { name: 'Bangles', slug: 'bangles' },
  { name: 'Oxidised', slug: 'oxidised-jewellery' },
  { name: 'Bridal', slug: 'bridal-jewellery' },
  { name: 'Festive', slug: 'festive-jewellery' },
];

export function CustomerHeader() {
  const { location, openLocationModal } = useLocationContext();
  const { totalCount } = useCart();
  const { totalCount: wishlistCount } = useWishlist();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/products?q=${encodeURIComponent(q)}` : '/products');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#B38738]/20 bg-white/95 backdrop-blur">
      {!isSupabaseConfigured && (
        <div className="bg-[#722631] px-4 py-1.5 text-center text-xs text-white">
          Preview Mode (Demo Items & Shops loaded for testing). Add Supabase keys in <code>frontend/.env</code> to enable live data & Google Sign-In.
        </div>
      )}

      {/* Top Row: Brand + Location + Desktop Actions */}
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2.5 sm:gap-5 sm:px-6 sm:py-3">
        <Link to="/" className="flex shrink-0 flex-col">
          <span className="font-display text-2xl font-bold tracking-wider text-[#722631] sm:text-3xl">
            AURIVON
          </span>
          <span className="text-[9px] font-medium tracking-widest text-[#B38738] uppercase sm:text-[10px]">
            Local Jewellery. Delivered Today.
          </span>
        </Link>

        <button
          type="button"
          onClick={openLocationModal}
          className="ml-auto flex items-center gap-1.5 rounded-full border border-[#B38738]/35 bg-[#FAF8F5] px-2.5 py-1.5 text-left text-xs transition active:scale-95 hover:border-[#B38738] sm:ml-0 sm:px-3"
          aria-label="Change location"
        >
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#722631]" />
          <span className="max-w-[110px] truncate font-medium text-[#252525] sm:max-w-[160px]">
            {location.label}
          </span>
        </button>

        <div className="flex items-center gap-1.5 md:hidden">
          <NotificationBell />
          <Link
            to="/wishlist"
            aria-label="Wishlist"
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-[#FAF8F5] text-[#252525] active:scale-95"
          >
            <Heart className={`h-4 w-4 ${wishlistCount > 0 ? 'fill-[#722631] text-[#722631]' : 'text-[#722631]'}`} />
            {wishlistCount > 0 && (
              <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#722631] px-1 text-[10px] font-semibold text-white">
                {wishlistCount}
              </span>
            )}
          </Link>
        </div>

        <form onSubmit={handleSearch} className="relative hidden flex-1 md:block">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search jhumkas, oxidised sets, bridal bangles..."
            className="w-full rounded-full border border-neutral-200 bg-[#FAF8F5] py-2 pr-4 pl-10 text-sm text-[#252525] placeholder:text-neutral-400 focus:border-[#B38738] focus:bg-white focus:outline-none"
          />
        </form>

        <div className="hidden items-center gap-2 md:ml-auto md:flex md:gap-2.5">
          <NotificationBell />
          <Link
            to="/wishlist"
            className="relative flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-[#252525] transition hover:bg-[#FAF8F5]"
          >
            <Heart className={`h-4 w-4 ${wishlistCount > 0 ? 'fill-[#722631] text-[#722631]' : 'text-[#722631]'}`} />
            <span>Wishlist</span>
            {wishlistCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B38738] px-1.5 text-xs font-semibold text-white">
                {wishlistCount}
              </span>
            )}
          </Link>

          <Link
            to="/account"
            className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-[#252525] transition hover:bg-[#FAF8F5]"
          >
            <User className="h-4 w-4 text-[#722631]" />
            <span>{user ? 'Account' : 'Sign In'}</span>
          </Link>

          <Link
            to="/cart"
            className="relative flex items-center gap-1.5 rounded-full bg-[#722631] px-3.5 py-2 text-sm font-medium text-white transition hover:bg-[#581C25]"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Cart</span>
            {totalCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B38738] px-1.5 text-xs font-semibold text-white">
                {totalCount}
              </span>
            )}
          </Link>
        </div>
      </div>

      {/* Mobile App Search + Scrollable Category Chips */}
      <div className="border-t border-neutral-100 bg-white px-4 pt-2 pb-2.5 md:hidden">
        <form onSubmit={handleSearch} className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search jhumkas, oxidised, bridal sets..."
            className="w-full rounded-full border border-neutral-200 bg-[#FAF8F5] py-2 pr-4 pl-10 text-sm text-[#252525] placeholder:text-neutral-400 focus:border-[#B38738] focus:bg-white focus:outline-none"
          />
        </form>

        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
          {NAV_CATEGORIES.map((cat) => (
            <Link
              key={cat.name}
              to={cat.slug ? `/categories/${cat.slug}` : '/products'}
              className="shrink-0 rounded-full border border-[#B38738]/25 bg-[#FAF8F5] px-3 py-1 text-xs font-medium text-[#252525] active:bg-[#722631] active:text-white"
            >
              {cat.name}
            </Link>
          ))}
        </div>
      </div>

      {/* Desktop Category Navigation Bar */}
      <nav className="hidden border-t border-neutral-100 bg-white md:block">
        <div className="mx-auto flex max-w-7xl items-center gap-6 overflow-x-auto px-6 py-2.5 text-sm">
          {NAV_CATEGORIES.map((cat) => (
            <Link
              key={cat.name}
              to={cat.slug ? `/categories/${cat.slug}` : '/products'}
              className="shrink-0 font-medium text-[#252525]/80 transition hover:text-[#722631]"
            >
              {cat.name}
            </Link>
          ))}
          <Link
            to="/orders"
            className="ml-auto shrink-0 text-xs font-medium text-[#B38738] hover:underline"
          >
            Track Orders
          </Link>
        </div>
      </nav>
    </header>
  );
}
