export type UserRole = 'CUSTOMER' | 'JEWELLER' | 'ADMIN' | 'SUPER_ADMIN';

export type AvailabilityStatus =
  | 'available'
  | 'low_stock'
  | 'out_of_stock'
  | 'temporarily_unavailable'
  | 'archived';

export type VerificationStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'more_info_required'
  | 'suspended';

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  image_url: string;
  description: string;
  sort_order: number;
  is_active: boolean;
}

// Public-safe shop interface — never includes private phone, WhatsApp, email, or home address
export interface PublicShop {
  id: string;
  shop_name: string;
  slug: string;
  profile_image: string;
  cover_image: string | null;
  description: string;
  locality: string;
  city: string;
  pincode: string;
  business_type: 'physical_shop' | 'online_only' | 'home_based';
  delivery_enabled: boolean;
  collection_enabled: boolean;
  reliability_score: number;
  distance_km?: number | null;
  product_count?: number;
}

export interface MarketplaceProduct {
  id: string;
  seller_id: string;
  name: string;
  slug: string;
  description: string;
  category_id: string;
  category_name?: string;
  category_slug?: string;
  subcategory: string | null;
  price: number;
  quantity: number;
  sku?: string | null;
  primary_image: string;
  availability_status: AvailabilityStatus;
  is_trending: boolean;
  rental_enabled?: boolean;
  created_at: string;
  shop_name: string;
  shop_slug: string;
  shop_profile_image: string;
  shop_locality: string;
  shop_city: string;
  shop_pincode: string;
  delivery_enabled: boolean;
  collection_enabled: boolean;
  distance_km: number | null;
  estimated_delivery_minutes: number | null;
  rank_score?: number;
}

export interface CustomerLocation {
  label: string;
  locality: string;
  city: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  source: 'gps' | 'manual' | 'pincode' | 'saved';
}

export interface CartItem {
  productId: string;
  sellerId: string;
  name: string;
  slug: string;
  price: number;
  quantity: number;
  maxQuantity: number;
  primaryImage: string;
  shopName: string;
  shopSlug: string;
  shopLocality: string;
  shopProfileImage: string;
  deliveryEnabled: boolean;
  collectionEnabled: boolean;
  purchaseMode?: 'buy' | 'rent';
  rentalDays?: number;
}
