import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import {
  BrowserRouter,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { LocationProvider } from './contexts/LocationContext';
import { CartProvider } from './contexts/CartContext';
import { WishlistProvider } from './contexts/WishlistContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { CustomerHeader } from './components/CustomerHeader';
import { Footer } from './components/Footer';
import { LocationModal } from './components/LocationModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PwaBanner } from './components/PwaBanner';
import { ProtectedRoute } from './components/ProtectedRoute';

import { HomePage } from './pages/customer/HomePage';
import { ProductsPage } from './pages/customer/ProductsPage';
import { ProductDetailPage } from './pages/customer/ProductDetailPage';
import { ShopProfilePage } from './pages/customer/ShopProfilePage';
import { CartPage } from './pages/customer/CartPage';
import { CheckoutPage } from './pages/customer/CheckoutPage';
import { AccountPage } from './pages/customer/AccountPage';
import { OrdersPage } from './pages/customer/OrdersPage';
import { WishlistPage } from './pages/customer/WishlistPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { AuthCallbackPage } from './pages/auth/AuthCallbackPage';

const JewellerAuthPage = lazy(() =>
  import('./pages/jeweller/JewellerAuthPage').then((m) => ({ default: m.JewellerAuthPage }))
);
const JewellerDashboardPage = lazy(() =>
  import('./pages/jeweller/JewellerDashboardPage').then((m) => ({ default: m.JewellerDashboardPage }))
);
const JewellerProductsPage = lazy(() =>
  import('./pages/jeweller/JewellerProductsPage').then((m) => ({ default: m.JewellerProductsPage }))
);
const JewellerAddProductPage = lazy(() =>
  import('./pages/jeweller/JewellerAddProductPage').then((m) => ({ default: m.JewellerAddProductPage }))
);
const JewellerInventoryPage = lazy(() =>
  import('./pages/jeweller/JewellerInventoryPage').then((m) => ({ default: m.JewellerInventoryPage }))
);
const JewellerProfilePage = lazy(() =>
  import('./pages/jeweller/JewellerProfilePage').then((m) => ({ default: m.JewellerProfilePage }))
);

const AdminLoginPage = lazy(() =>
  import('./pages/admin/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminJewellersPage = lazy(() =>
  import('./pages/admin/AdminJewellersPage').then((m) => ({ default: m.AdminJewellersPage }))
);
const AdminProductsPage = lazy(() =>
  import('./pages/admin/AdminProductsPage').then((m) => ({ default: m.AdminProductsPage }))
);
const AdminCategoriesPage = lazy(() =>
  import('./pages/admin/AdminCategoriesPage').then((m) => ({ default: m.AdminCategoriesPage }))
);
const AdminOrdersPage = lazy(() =>
  import('./pages/admin/AdminOrdersPage').then((m) => ({ default: m.AdminOrdersPage }))
);
const AdminActivityPage = lazy(() =>
  import('./pages/admin/AdminActivityPage').then((m) => ({ default: m.AdminActivityPage }))
);

const SCROLL_STORE_KEY = 'aurivon_scroll_positions_v1';

function readScrollStore(): Record<string, number> {
  try {
    const raw = sessionStorage.getItem(SCROLL_STORE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeScrollPos(key: string, y: number) {
  try {
    const store = readScrollStore();
    store[key] = y;
    const keys = Object.keys(store);
    if (keys.length > 40) {
      delete store[keys[0]];
    }
    sessionStorage.setItem(SCROLL_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors
  }
}

function CustomerLayout() {
  const location = useLocation();
  const navType = useNavigationType();
  const prevPathRef = useRef(location.pathname);
  const contentRef = useRef<HTMLDivElement>(null);

  // Track scroll position for the active history entry
  useEffect(() => {
    const key = location.key || 'default';
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        writeScrollPos(key, window.scrollY);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      writeScrollPos(key, window.scrollY);
      window.removeEventListener('scroll', onScroll);
    };
  }, [location.key]);

  useLayoutEffect(() => {
    const prevPath = prevPathRef.current;
    prevPathRef.current = location.pathname;
    const pathChanged = prevPath !== location.pathname;

    if (navType === 'POP') {
      const savedY = readScrollStore()[location.key || 'default'];
      if (typeof savedY === 'number' && savedY > 0) {
        window.scrollTo({ top: savedY, left: 0, behavior: 'auto' });
        // Re-apply briefly in case async catalogue data expands document height
        const t1 = window.setTimeout(() => {
          if (Math.abs(window.scrollY - savedY) > 24) {
            window.scrollTo({ top: savedY, left: 0, behavior: 'auto' });
          }
        }, 120);
        const t2 = window.setTimeout(() => {
          if (Math.abs(window.scrollY - savedY) > 24) {
            window.scrollTo({ top: savedY, left: 0, behavior: 'auto' });
          }
        }, 350);
        return () => {
          window.clearTimeout(t1);
          window.clearTimeout(t2);
        };
      }
      return;
    }

    // For PUSH or REPLACE to a new pathname (e.g. /products/:slug, /checkout), reset to top before paint
    if (pathChanged) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      const mainEl = contentRef.current?.querySelector('main');
      if (mainEl instanceof HTMLElement) {
        if (!mainEl.hasAttribute('tabindex')) {
          mainEl.setAttribute('tabindex', '-1');
        }
        mainEl.classList.add('outline-none');
        mainEl.focus({ preventScroll: true });
      }
    }
  }, [location.pathname, location.key, navType]);

  return (
    <div className="pb-mobile-nav flex min-h-screen flex-col bg-[#FAF8F5] md:pb-0">
      <CustomerHeader />
      <div ref={contentRef} className="flex-1">
        <Outlet />
      </div>
      <Footer />
      <MobileBottomNav />
      <LocationModal />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LocationProvider>
          <CartProvider>
            <WishlistProvider>
              <NotificationProvider>
                <Suspense
                fallback={
                  <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] text-sm text-neutral-500">
                    Loading...
                  </div>
                }
              >
                <Routes>
              {/* OAuth PKCE Callback */}
              <Route path="/auth/callback" element={<AuthCallbackPage />} />

              {/* 1. Customer Website */}
              <Route element={<CustomerLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/categories/:slug" element={<ProductsPage />} />
                <Route path="/products/:slug" element={<ProductDetailPage />} />
                <Route path="/shops/:slug" element={<ShopProfilePage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/wishlist" element={<WishlistPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/orders" element={<OrdersPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              {/* 2. Jeweller Portal */}
              <Route path="/jeweller/login" element={<JewellerAuthPage key="login" mode="login" />} />
              <Route path="/jeweller/register" element={<JewellerAuthPage key="register" mode="register" />} />
              <Route
                path="/jeweller/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['JEWELLER']} redirectTo="/jeweller/login">
                    <JewellerDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/jeweller/products"
                element={
                  <ProtectedRoute allowedRoles={['JEWELLER']} redirectTo="/jeweller/login">
                    <JewellerProductsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/jeweller/products/add"
                element={
                  <ProtectedRoute allowedRoles={['JEWELLER']} redirectTo="/jeweller/login">
                    <JewellerAddProductPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/jeweller/products/:id/edit"
                element={
                  <ProtectedRoute allowedRoles={['JEWELLER']} redirectTo="/jeweller/login">
                    <JewellerAddProductPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/jeweller/inventory"
                element={
                  <ProtectedRoute allowedRoles={['JEWELLER']} redirectTo="/jeweller/login">
                    <JewellerInventoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/jeweller/profile"
                element={
                  <ProtectedRoute allowedRoles={['JEWELLER']} redirectTo="/jeweller/login">
                    <JewellerProfilePage />
                  </ProtectedRoute>
                }
              />

              {/* 3. AURIVON Admin Panel */}
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route
                path="/admin/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/admin/login">
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/jewellers"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/admin/login">
                    <AdminJewellersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/products"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/admin/login">
                    <AdminProductsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/categories"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/admin/login">
                    <AdminCategoriesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/orders"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/admin/login">
                    <AdminOrdersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/activity"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'SUPER_ADMIN']} redirectTo="/admin/login">
                    <AdminActivityPage />
                  </ProtectedRoute>
                }
              />

              {/* 404 fallback */}
              <Route path="*" element={<NotFoundPage />} />
                </Routes>
                <PwaBanner />
              </Suspense>
              </NotificationProvider>
            </WishlistProvider>
          </CartProvider>
        </LocationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
