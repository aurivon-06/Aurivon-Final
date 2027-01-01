import { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Boxes, LayoutDashboard, LogOut, Package, PlusCircle, Store } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { NotificationBell } from '../../components/NotificationBell';
import { SeoHead } from '../../components/SeoHead';

const NAV_ITEMS = [
  { to: '/jeweller/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/jeweller/products/add', label: 'Add Product', icon: PlusCircle },
  { to: '/jeweller/products', label: 'My Products', icon: Package },
  { to: '/jeweller/inventory', label: 'Inventory', icon: Boxes },
  { to: '/jeweller/profile', label: 'Shop Profile', icon: Store },
];

export function JewellerLayout({ children }: { children: ReactNode }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate('/jeweller/login');
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-20 md:pb-8">
      <SeoHead
        title="Jeweller Portal | AURIVON"
        description="Manage your AURIVON jewellery shop, products, and inventory."
        canonicalPath="/jeweller/dashboard"
        noindex
      />
      <header className="sticky top-0 z-30 border-b border-[#B38738]/20 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/jeweller/dashboard" className="flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold tracking-wider text-[#722631]">AURIVON</span>
            <span className="text-xs font-medium text-[#B38738]">Jeweller Portal</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/jeweller/products'}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition ${
                    isActive
                      ? 'bg-[#722631] text-white'
                      : 'text-[#252525]/80 hover:bg-[#FAF8F5]'
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <NotificationBell />
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6">{children}</div>

      {/* Mobile Bottom Nav (5 simple items) */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#B38738]/20 bg-white/95 backdrop-blur md:hidden">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/jeweller/products'}
            className={({ isActive }) =>
              `flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition active:scale-95 ${
                isActive ? 'text-[#722631]' : 'text-neutral-500'
              }`
            }
          >
            <Icon className="h-5 w-5" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
