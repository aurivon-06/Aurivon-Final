import { NavLink } from 'react-router-dom';
import { Home, Package, Search, ShoppingBag, User } from 'lucide-react';
import { useCart } from '../contexts/CartContext';

const TABS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/products', label: 'Explore', icon: Search, end: false },
  { to: '/cart', label: 'Bag', icon: ShoppingBag, end: true, badge: true },
  { to: '/orders', label: 'Orders', icon: Package, end: true },
  { to: '/account', label: 'Account', icon: User, end: true },
];

export function MobileBottomNav() {
  const { totalCount } = useCart();

  return (
    <nav
      aria-label="Mobile navigation"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[#B38738]/20 bg-white/95 backdrop-blur md:hidden"
    >
      <div className="grid grid-cols-5">
        {TABS.map(({ to, label, icon: Icon, end, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition active:scale-95 ${
                isActive ? 'text-[#722631]' : 'text-neutral-500'
              }`
            }
          >
            <span className="relative">
              <Icon className="h-5 w-5" />
              {badge && totalCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#722631] px-1 text-[10px] font-semibold text-white">
                  {totalCount}
                </span>
              )}
            </span>
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
