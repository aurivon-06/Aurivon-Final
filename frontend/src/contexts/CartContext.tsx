import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { User } from '@supabase/supabase-js';
import { CartItem, MarketplaceProduct } from '../types';
import { calculateRentalQuote, clampRentalDays } from '../lib/rental';
import { useAuth } from './AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';

export interface BuyNowIntent {
  productId: string;
  quantity: number;
  purchaseMode?: 'buy' | 'rent';
  rentalDays?: number;
  createdAt: number;
}

interface CartContextValue {
  items: CartItem[];
  totalCount: number;
  subtotal: number;
  buyNowIntent: BuyNowIntent | null;
  addItem: (
    product: MarketplaceProduct,
    quantity?: number,
    options?: { purchaseMode?: 'buy' | 'rent'; rentalDays?: number }
  ) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  consumePurchasedItems: (productIds: string[]) => void;
  clearCart: () => void;
  setBuyNowIntent: (
    productId: string,
    quantity: number,
    options?: { purchaseMode?: 'buy' | 'rent'; rentalDays?: number }
  ) => void;
  clearBuyNowIntent: () => void;
}

const GUEST_STORAGE_KEY = 'aurivon_cart_guest_v1';
const BUY_NOW_STORAGE_KEY = 'aurivon_buy_now_intent_v1';
const BUY_NOW_TTL_MS = 30 * 60 * 1000; // 30 minutes

const userStorageKey = (userId: string) => `aurivon_cart_user_${userId}_v1`;

function readCartFromStorage(key: string): CartItem[] {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as CartItem[]) : [];
  } catch {
    return [];
  }
}

function writeCartToStorage(key: string, items: CartItem[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

function readBuyNowIntent(): BuyNowIntent | null {
  try {
    const raw = localStorage.getItem(BUY_NOW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BuyNowIntent;
    if (
      !parsed ||
      typeof parsed.productId !== 'string' ||
      !Number.isInteger(parsed.quantity) ||
      parsed.quantity <= 0 ||
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > BUY_NOW_TTL_MS
    ) {
      localStorage.removeItem(BUY_NOW_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function mergeCartItems(base: CartItem[], incoming: CartItem[]): CartItem[] {
  const map = new Map<string, CartItem>();
  for (const item of base) {
    map.set(item.productId, { ...item });
  }
  for (const item of incoming) {
    const existing = map.get(item.productId);
    if (existing) {
      const maxQty = Math.max(existing.maxQuantity, item.maxQuantity);
      map.set(item.productId, {
        ...existing,
        maxQuantity: maxQty,
        quantity: Math.min(maxQty, existing.quantity + item.quantity),
      });
    } else {
      map.set(item.productId, { ...item });
    }
  }
  return Array.from(map.values());
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

function loadInitialCart(userId: string | null): CartItem[] {
  if (!userId) {
    return readCartFromStorage(GUEST_STORAGE_KEY);
  }
  const userSaved = readCartFromStorage(userStorageKey(userId));
  const guestSaved = readCartFromStorage(GUEST_STORAGE_KEY);
  const merged = guestSaved.length > 0 ? mergeCartItems(userSaved, guestSaved) : userSaved;
  if (guestSaved.length > 0) {
    try {
      localStorage.removeItem(GUEST_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    writeCartToStorage(userStorageKey(userId), merged);
  }
  return merged;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return (
    <CartProviderInner key={user?.id ?? 'guest'} user={user}>
      {children}
    </CartProviderInner>
  );
}

function CartProviderInner({ children, user }: { children: ReactNode; user: User | null }) {
  const activeKey = user ? userStorageKey(user.id) : GUEST_STORAGE_KEY;
  const cartIdRef = useRef<string | null>(null);

  const [items, setItems] = useState<CartItem[]>(() => loadInitialCart(user?.id ?? null));
  const [buyNowIntent, setBuyNowIntentState] = useState<BuyNowIntent | null>(() => readBuyNowIntent());

  // Persist active user/guest cart to its scoped storage key
  useEffect(() => {
    writeCartToStorage(activeKey, items);
  }, [activeKey, items]);

  // Ensure Supabase cart exists and sync upserts for current user
  const ensureRemoteCartId = useCallback(async (uid: string): Promise<string | null> => {
    if (!isSupabaseConfigured) return null;
    if (cartIdRef.current) return cartIdRef.current;
    const { data: cart } = await supabase
      .from('carts')
      .upsert({ user_id: uid }, { onConflict: 'user_id' })
      .select('id')
      .single();
    if (cart?.id) {
      cartIdRef.current = cart.id;
      return cart.id;
    }
    return null;
  }, []);

  useEffect(() => {
    if (!user || !isSupabaseConfigured || items.length === 0) return;
    let cancelled = false;
    (async () => {
      const cartId = await ensureRemoteCartId(user.id);
      if (!cartId || cancelled) return;
      for (const item of items) {
        if (cancelled) return;
        await supabase
          .from('cart_items')
          .upsert(
            { cart_id: cartId, product_id: item.productId, quantity: item.quantity },
            { onConflict: 'cart_id,product_id' }
          );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, items, ensureRemoteCartId]);

  const addItem = useCallback(
    (
      product: MarketplaceProduct,
      quantity = 1,
      options?: { purchaseMode?: 'buy' | 'rent'; rentalDays?: number }
    ) => {
      const purchaseMode: 'buy' | 'rent' =
        options?.purchaseMode === 'rent' && product.rental_enabled ? 'rent' : 'buy';
      const rentalDays =
        purchaseMode === 'rent' ? clampRentalDays(options?.rentalDays ?? 1) : undefined;
      const effectivePrice =
        purchaseMode === 'rent' && rentalDays
          ? calculateRentalQuote(Number(product.price), rentalDays).total
          : Number(product.price);

      setItems((prev) => {
        const existing = prev.find((i) => i.productId === product.id);
        if (existing) {
          const nextQty = Math.min(product.quantity, existing.quantity + quantity);
          return prev.map((i) =>
            i.productId === product.id
              ? {
                  ...i,
                  quantity: nextQty,
                  maxQuantity: product.quantity,
                  price: effectivePrice,
                  purchaseMode,
                  rentalDays,
                }
              : i
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            sellerId: product.seller_id,
            name: product.name,
            slug: product.slug,
            price: effectivePrice,
            quantity: Math.min(product.quantity, quantity),
            maxQuantity: product.quantity,
            primaryImage: product.primary_image,
            shopName: product.shop_name,
            shopSlug: product.shop_slug,
            shopLocality: product.shop_locality,
            shopProfileImage: product.shop_profile_image,
            deliveryEnabled: product.delivery_enabled,
            collectionEnabled: product.collection_enabled,
            purchaseMode,
            rentalDays,
          },
        ];
      });
    },
    []
  );

  const removeItem = useCallback(
    (productId: string) => {
      setItems((prev) => prev.filter((i) => i.productId !== productId));
      if (user && isSupabaseConfigured) {
        void (async () => {
          const cartId = await ensureRemoteCartId(user.id);
          if (cartId) {
            await supabase
              .from('cart_items')
              .delete()
              .eq('cart_id', cartId)
              .eq('product_id', productId);
          }
        })();
      }
    },
    [user, ensureRemoteCartId]
  );

  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      if (quantity <= 0) {
        removeItem(productId);
        return;
      }
      setItems((prev) =>
        prev.map((i) =>
          i.productId === productId ? { ...i, quantity: Math.min(i.maxQuantity, quantity) } : i
        )
      );
    },
    [removeItem]
  );

  const consumePurchasedItems = useCallback(
    (productIds: string[]) => {
      if (productIds.length === 0) return;
      const purchasedSet = new Set(productIds);
      setItems((prev) => prev.filter((i) => !purchasedSet.has(i.productId)));
      if (user && isSupabaseConfigured) {
        void (async () => {
          const cartId = await ensureRemoteCartId(user.id);
          if (cartId) {
            await supabase
              .from('cart_items')
              .delete()
              .eq('cart_id', cartId)
              .in('product_id', productIds);
          }
        })();
      }
    },
    [user, ensureRemoteCartId]
  );

  const clearCart = useCallback(() => {
    setItems([]);
    if (user && isSupabaseConfigured) {
      void (async () => {
        const cartId = await ensureRemoteCartId(user.id);
        if (cartId) {
          await supabase.from('cart_items').delete().eq('cart_id', cartId);
        }
      })();
    }
  }, [user, ensureRemoteCartId]);

  const setBuyNowIntent = useCallback(
    (
      productId: string,
      quantity: number,
      options?: { purchaseMode?: 'buy' | 'rent'; rentalDays?: number }
    ) => {
      const purchaseMode = options?.purchaseMode === 'rent' ? 'rent' : 'buy';
      const intent: BuyNowIntent = {
        productId,
        quantity: Math.max(1, Math.floor(quantity)),
        purchaseMode,
        rentalDays: purchaseMode === 'rent' ? clampRentalDays(options?.rentalDays ?? 1) : undefined,
        createdAt: Date.now(),
      };
      setBuyNowIntentState(intent);
      try {
        localStorage.setItem(BUY_NOW_STORAGE_KEY, JSON.stringify(intent));
      } catch {
        // Ignore storage errors
      }
    },
    []
  );

  const clearBuyNowIntent = useCallback(() => {
    setBuyNowIntentState(null);
    try {
      localStorage.removeItem(BUY_NOW_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const totalCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        totalCount,
        subtotal,
        buyNowIntent,
        addItem,
        updateQuantity,
        removeItem,
        consumePurchasedItems,
        clearCart,
        setBuyNowIntent,
        clearBuyNowIntent,
      }}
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
