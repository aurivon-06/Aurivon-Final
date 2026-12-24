import { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Activity, FolderTree, LayoutDashboard, LogOut, Package, ShoppingCart, Store } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

const SIDEBAR_ITEMS = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/jewellers', label: 'Jewellers', icon: Store },
  { to: '/admin/products', label: 'Products', icon: Package },
  { to: '/admin/categories', label: 'Categories', icon: FolderTree },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingCart },
  { to: '/admin/activity', label: 'Activity Log', icon: Activity },
];

export function AdminLayout({ children }: { children: ReactNode }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate('/admin/login');
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] lg:flex">
      <aside className="border-b border-[#B38738]/20 bg-white lg:w-60 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-5 py-4 lg:block">
          <Link to="/admin/dashboard" className="block">
            <span className="font-display text-2xl font-bold tracking-wider text-[#722631]">AURIVON</span>
            <span className="block text-[11px] font-medium text-[#B38738]">Admin Panel</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full border border-neutral-200 px-3 py-1 text-xs text-neutral-600 lg:hidden"
          >
            Sign Out
          </button>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:px-3 lg:py-2">
          {SIDEBAR_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  isActive ? 'bg-[#722631] text-white' : 'text-[#252525]/80 hover:bg-[#FAF8F5]'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden px-4 py-4 lg:block">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-xl border border-neutral-200 px-3.5 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 sm:p-8">{children}</main>
    </div>
  );
}
