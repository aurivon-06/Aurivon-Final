import { useState, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapPin, Search, ShoppingBag, User, Menu, X } from 'lucide-react';
import { useLocationContext } from '../contexts/LocationContext';
import { useCart } from '../contexts/CartContext';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabaseClient';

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
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/products?q=${encodeURIComponent(q)}` : '/products');
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#B38738]/20 bg-white/95 backdrop-blur">
      {!isSupabaseConfigured && (
        <div className="bg-[#722631] px-4 py-1.5 text-center text-xs text-white">
          Preview Mode (Demo Items & Shops loaded for testing). Add Supabase keys in <code>frontend/.env</code> to enable live data & Google Sign-In.
        </div>
      )}

      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:gap-5 sm:px-6">
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="rounded-lg p-2 text-[#252525] hover:bg-[#FAF8F5] lg:hidden"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        <Link to="/" className="flex shrink-0 flex-col">
          <span className="font-display text-2xl font-bold tracking-wider text-[#722631] sm:text-3xl">
            AURIVON
          </span>
          <span className="hidden text-[10px] font-medium tracking-widest text-[#B38738] uppercase sm:block">
            Local Jewellery. Delivered Today.
          </span>
        </Link>

        <button
          type="button"
          onClick={openLocationModal}
          className="hidden items-center gap-1.5 rounded-full border border-[#B38738]/30 bg-[#FAF8F5] px-3 py-1.5 text-left text-xs transition hover:border-[#B38738] sm:flex"
        >
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#722631]" />
          <span className="max-w-[150px] truncate font-medium text-[#252525]">
            {location.label}
          </span>
        </button>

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

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={openLocationModal}
            className="flex items-center gap-1 rounded-full border border-[#B38738]/30 bg-[#FAF8F5] px-2.5 py-1.5 text-xs sm:hidden"
            aria-label="Change location"
          >
            <MapPin className="h-3.5 w-3.5 text-[#722631]" />
            <span className="max-w-[80px] truncate">{location.locality}</span>
          </button>

          <Link
            to={user ? '/account' : '/account'}
            className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-[#252525] transition hover:bg-[#FAF8F5]"
          >
            <User className="h-4 w-4 text-[#722631]" />
            <span className="hidden sm:inline">{user ? 'Account' : 'Sign In'}</span>
          </Link>

          <Link
            to="/cart"
            className="relative flex items-center gap-1.5 rounded-full bg-[#722631] px-3.5 py-2 text-sm font-medium text-white transition hover:bg-[#581C25]"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden sm:inline">Cart</span>
            {totalCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B38738] px-1.5 text-xs font-semibold text-white">
                {totalCount}
              </span>
            )}
          </Link>
        </div>
      </div>

      {/* Category Navigation Bar */}
      <nav className="hidden border-t border-neutral-100 bg-white lg:block">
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

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-neutral-100 bg-white px-4 py-4 lg:hidden">
          <form onSubmit={handleSearch} className="relative mb-4">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search jewellery or local shops..."
              className="w-full rounded-full border border-neutral-200 bg-[#FAF8F5] py-2 pr-4 pl-10 text-sm focus:border-[#B38738] focus:outline-none"
            />
          </form>
          <div className="grid grid-cols-2 gap-2">
            {NAV_CATEGORIES.map((cat) => (
              <Link
                key={cat.name}
                to={cat.slug ? `/categories/${cat.slug}` : '/products'}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg bg-[#FAF8F5] px-3 py-2 text-sm font-medium text-[#252525]"
              >
                {cat.name}
              </Link>
            ))}
            <Link
              to="/orders"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg bg-[#FAF8F5] px-3 py-2 text-sm font-medium text-[#722631]"
            >
              My Orders
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
