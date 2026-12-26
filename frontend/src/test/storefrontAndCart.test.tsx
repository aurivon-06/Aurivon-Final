import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProductDetailPage } from '../pages/customer/ProductDetailPage';
import { CartProvider, useCart } from '../contexts/CartContext';
import { WishlistProvider } from '../contexts/WishlistContext';
import { getDemoProducts } from '../lib/demoData';
import { calculateRentalQuote, RENTAL_X_FACTOR } from '../lib/rental';
import { buildQualityReport } from '../lib/imageEnhancer';
import { ImageUploader } from '../components/ImageUploader';

const mockUseAuth = vi.fn();

vi.mock('../lib/supabaseClient', () => ({
  isSupabaseConfigured: false,
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  },
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

function CartProbe() {
  const { items, buyNowIntent, addItem, setBuyNowIntent, clearBuyNowIntent } = useCart();
  const demo = getDemoProducts();
  return (
    <div>
      <div data-testid="cart-count">{items.reduce((s, i) => s + i.quantity, 0)}</div>
      <div data-testid="cart-ids">{items.map((i) => `${i.productId}:${i.quantity}`).join(',')}</div>
      <div data-testid="buy-now">{buyNowIntent ? `${buyNowIntent.productId}:${buyNowIntent.quantity}` : 'none'}</div>
      <button type="button" onClick={() => addItem(demo[0], 1)}>
        AddFirst
      </button>
      <button type="button" onClick={() => setBuyNowIntent(demo[1].id, 2)}>
        SetBuyNow
      </button>
      <button type="button" onClick={() => clearBuyNowIntent()}>
        ClearBuyNow
      </button>
    </div>
  );
}

describe('Storefront Purchase Bar & Cart Isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockUseAuth.mockReturnValue({
      user: null,
      profile: null,
      profileStatus: 'idle',
      profileError: null,
      loading: false,
      refreshProfile: vi.fn(),
      signOut: vi.fn(),
    });
  });

  it('renders exactly one Add to Cart and one Buy Now button and respects stock cap', () => {
    const demo = getDemoProducts();
    const first = demo[0];

    render(
      <CartProvider>
        <WishlistProvider>
          <MemoryRouter initialEntries={[`/products/${first.slug}`]}>
            <Routes>
              <Route path="/products/:slug" element={<ProductDetailPage />} />
            </Routes>
          </MemoryRouter>
        </WishlistProvider>
      </CartProvider>
    );

    const addButtons = screen.getAllByRole('button', { name: /add to cart/i });
    const buyButtons = screen.getAllByRole('button', { name: /buy now/i });
    expect(addButtons).toHaveLength(1);
    expect(buyButtons).toHaveLength(1);

    const incBtn = screen.getByRole('button', { name: /increase quantity/i });
    for (let i = 0; i < first.quantity + 2; i++) {
      fireEvent.click(incBtn);
    }
    expect(incBtn).toBeDisabled();

    // Add full stock to cart, then tap Add to Cart again: must explain stock limit, not show Added!
    fireEvent.click(addButtons[0]);
    expect(screen.getByRole('status')).toHaveTextContent(/added/i);

    fireEvent.click(addButtons[0]);
    expect(screen.getByRole('status')).toHaveTextContent(/stock limit reached/i);
  });

  it('isolates cart per user and keeps Buy Now intent separate from bag', () => {
    const { rerender } = render(
      <CartProvider>
        <CartProbe />
      </CartProvider>
    );

    // Guest adds item and sets Buy Now intent
    fireEvent.click(screen.getByText('AddFirst'));
    fireEvent.click(screen.getByText('SetBuyNow'));
    expect(screen.getByTestId('cart-count')).toHaveTextContent('1');
    expect(screen.getByTestId('buy-now')).not.toHaveTextContent('none');

    // User A signs in: merges guest bag once
    mockUseAuth.mockReturnValue({
      user: { id: 'user-a', email: 'a@aurivon.in' },
      profile: { id: 'user-a', role: 'CUSTOMER', full_name: 'A' },
      profileStatus: 'ready',
      profileError: null,
      loading: false,
      refreshProfile: vi.fn(),
      signOut: vi.fn(),
    });
    rerender(
      <CartProvider>
        <CartProbe />
      </CartProvider>
    );
    expect(screen.getByTestId('cart-count')).toHaveTextContent('1');

    // User B signs in: must NOT see User A's bag
    mockUseAuth.mockReturnValue({
      user: { id: 'user-b', email: 'b@aurivon.in' },
      profile: { id: 'user-b', role: 'CUSTOMER', full_name: 'B' },
      profileStatus: 'ready',
      profileError: null,
      loading: false,
      refreshProfile: vi.fn(),
      signOut: vi.fn(),
    });
    rerender(
      <CartProvider>
        <CartProbe />
      </CartProvider>
    );
    expect(screen.getByTestId('cart-count')).toHaveTextContent('0');

    // Clearing Buy Now intent leaves bag untouched
    fireEvent.click(screen.getByText('ClearBuyNow'));
    expect(screen.getByTestId('buy-now')).toHaveTextContent('none');
  });

  it('calculates rental price as days * X_Factor * cost and toggles Buy/Rent on rental-enabled items', () => {
    const quote = calculateRentalQuote(1000, 3);
    expect(RENTAL_X_FACTOR).toBe(0.1);
    expect(quote.dailyRate).toBe(100);
    expect(quote.total).toBe(300);

    const rentalProduct = getDemoProducts().find((p) => p.rental_enabled)!;
    render(
      <CartProvider>
        <WishlistProvider>
          <MemoryRouter initialEntries={[`/products/${rentalProduct.slug}`]}>
            <Routes>
              <Route path="/products/:slug" element={<ProductDetailPage />} />
            </Routes>
          </MemoryRouter>
        </WishlistProvider>
      </CartProvider>
    );

    const rentToggle = screen.getByRole('button', { name: /rent \(/i });
    fireEvent.click(rentToggle);
    expect(screen.getByRole('button', { name: /rent now/i })).toBeInTheDocument();

    const incDays = screen.getByRole('button', { name: /increase rental days/i });
    fireEvent.click(incDays); // 2 days
    expect(screen.getByText(/rent \(2d\)/i)).toBeInTheDocument();
  });

  it('flags blurry, dark, and low-res product photos in buildQualityReport', () => {
    const good = buildQualityReport(1000, 1200, 220, 130);
    expect(good.qualityLabel).toBe('Good');
    expect(good.warnings).toHaveLength(0);

    const poor = buildQualityReport(400, 400, 30, 35);
    expect(poor.qualityLabel).toBe('Needs Attention');
    expect(poor.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('enables product photo enhancer only for product-images bucket, not shop-media profile photos', () => {
    const { rerender } = render(
      <ImageUploader
        bucket="shop-media"
        userId="u1"
        images={[]}
        onChange={vi.fn()}
        label="Shop Profile Photo"
      />
    );
    expect(screen.queryByText(/automatically checked for blur/i)).not.toBeInTheDocument();

    rerender(
      <ImageUploader
        bucket="product-images"
        userId="u1"
        images={[]}
        onChange={vi.fn()}
        label="Product Photographs"
      />
    );
    expect(screen.getByText(/automatically checked for blur/i)).toBeInTheDocument();
  });
});
