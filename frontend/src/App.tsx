import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { LocationProvider } from './contexts/LocationContext';
import { CartProvider } from './contexts/CartContext';
import { CustomerHeader } from './components/CustomerHeader';
import { Footer } from './components/Footer';
import { LocationModal } from './components/LocationModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ProtectedRoute } from './components/ProtectedRoute';

import { HomePage } from './pages/customer/HomePage';
import { ProductsPage } from './pages/customer/ProductsPage';
import { ProductDetailPage } from './pages/customer/ProductDetailPage';
import { ShopProfilePage } from './pages/customer/ShopProfilePage';
import { CartPage } from './pages/customer/CartPage';
import { CheckoutPage } from './pages/customer/CheckoutPage';
import { AccountPage } from './pages/customer/AccountPage';
import { OrdersPage } from './pages/customer/OrdersPage';

import { JewellerAuthPage } from './pages/jeweller/JewellerAuthPage';
import { JewellerDashboardPage } from './pages/jeweller/JewellerDashboardPage';
import { JewellerProductsPage } from './pages/jeweller/JewellerProductsPage';
import { JewellerAddProductPage } from './pages/jeweller/JewellerAddProductPage';
import { JewellerInventoryPage } from './pages/jeweller/JewellerInventoryPage';
import { JewellerProfilePage } from './pages/jeweller/JewellerProfilePage';

import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminJewellersPage } from './pages/admin/AdminJewellersPage';
import { AdminProductsPage } from './pages/admin/AdminProductsPage';
import { AdminCategoriesPage } from './pages/admin/AdminCategoriesPage';
import { AdminOrdersPage } from './pages/admin/AdminOrdersPage';
import { AdminActivityPage } from './pages/admin/AdminActivityPage';
import { AuthCallbackPage } from './pages/auth/AuthCallbackPage';

function CustomerLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F5] pb-16 md:pb-0">
      <CustomerHeader />
      <div className="flex-1">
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
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/orders" element={<OrdersPage />} />
              </Route>

              {/* 2. Jeweller Portal */}
              <Route path="/jeweller/login" element={<JewellerAuthPage mode="login" />} />
              <Route path="/jeweller/register" element={<JewellerAuthPage mode="register" />} />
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

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </CartProvider>
        </LocationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
