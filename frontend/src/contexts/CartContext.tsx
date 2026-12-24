import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { CartItem, MarketplaceProduct } from '../types';
import { useAuth } from './AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';

interface CartContextValue {
  items: CartItem[];
  totalCount: number;
  subtotal: number;
  addItem: (product: MarketplaceProduct, quantity?: number) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
}

const STORAGE_KEY = 'aurivon_cart_v1';
const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage errors
    }
  }, [items]);

  // Best-effort sync with Supabase carts when signed in
  useEffect(() => {
    if (!user || !isSupabaseConfigured || items.length === 0) return;
    (async () => {
      const { data: cart } = await supabase
        .from('carts')
        .upsert({ user_id: user.id }, { onConflict: 'user_id' })
        .select('id')
        .single();
      if (!cart) return;
      for (const item of items) {
        await supabase
          .from('cart_items')
          .upsert(
            { cart_id: cart.id, product_id: item.productId, quantity: item.quantity },
            { onConflict: 'cart_id,product_id' }
          );
      }
    })();
  }, [user, items]);

  const addItem = (product: MarketplaceProduct, quantity = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        const nextQty = Math.min(product.quantity, existing.quantity + quantity);
        return prev.map((i) => (i.productId === product.id ? { ...i, quantity: nextQty } : i));
      }
      return [
        ...prev,
        {
          productId: product.id,
          sellerId: product.seller_id,
          name: product.name,
          slug: product.slug,
          price: Number(product.price),
          quantity: Math.min(product.quantity, quantity),
          maxQuantity: product.quantity,
          primaryImage: product.primary_image,
          shopName: product.shop_name,
          shopSlug: product.shop_slug,
          shopLocality: product.shop_locality,
          shopProfileImage: product.shop_profile_image,
          deliveryEnabled: product.delivery_enabled,
          collectionEnabled: product.collection_enabled,
        },
      ];
    });
  };

  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(productId);
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId ? { ...i, quantity: Math.min(i.maxQuantity, quantity) } : i
      )
    );
  };

  const removeItem = (productId: string) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
  };

  const clearCart = () => setItems([]);

  const totalCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);

  return (
    <CartContext.Provider
      value={{ items, totalCount, subtotal, addItem, updateQuantity, removeItem, clearCart }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
