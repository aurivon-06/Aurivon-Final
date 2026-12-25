import { Category, MarketplaceProduct, PublicShop } from '../types';

export const DEMO_CATEGORIES: Category[] = [
  { id: 'cat-1', name: 'Earrings', slug: 'earrings', image_url: 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=600&q=80', description: 'Jhumkas, chandbalis, studs and drops.', sort_order: 1, is_active: true },
  { id: 'cat-2', name: 'Necklaces', slug: 'necklaces', image_url: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=600&q=80', description: 'Chokers, layered sets and pendants.', sort_order: 2, is_active: true },
  { id: 'cat-3', name: 'Bangles', slug: 'bangles', image_url: 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=600&q=80', description: 'Kadas, meenakari and festive bangles.', sort_order: 3, is_active: true },
  { id: 'cat-4', name: 'Bracelets', slug: 'bracelets', image_url: 'https://images.unsplash.com/photo-1573408301185-9146fe634ad0?auto=format&fit=crop&w=600&q=80', description: 'Cuffs, charm bracelets and sleek chains.', sort_order: 4, is_active: true },
  { id: 'cat-5', name: 'Rings', slug: 'rings', image_url: 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=600&q=80', description: 'Cocktail rings and adjustable bands.', sort_order: 5, is_active: true },
  { id: 'cat-6', name: 'Anklets', slug: 'anklets', image_url: 'https://images.unsplash.com/photo-1630019852942-f89202989a59?auto=format&fit=crop&w=600&q=80', description: 'Payals and boho ghungroo anklets.', sort_order: 6, is_active: true },
  { id: 'cat-7', name: 'Mangalsutras', slug: 'mangalsutras', image_url: 'https://images.unsplash.com/photo-1602173574767-37ac01994b2a?auto=format&fit=crop&w=600&q=80', description: 'Modern short & imitation mangalsutras.', sort_order: 7, is_active: true },
  { id: 'cat-8', name: 'Oxidised Jewellery', slug: 'oxidised-jewellery', image_url: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=600&q=80', description: 'Silver-look tribal chokers and jhumkas.', sort_order: 8, is_active: true },
  { id: 'cat-9', name: 'Bridal Jewellery', slug: 'bridal-jewellery', image_url: 'https://images.unsplash.com/photo-1610694955371-d4a3e0ce4b52?auto=format&fit=crop&w=600&q=80', description: 'Kundan & polki-finish bridal sets.', sort_order: 9, is_active: true },
  { id: 'cat-10', name: 'Festive Jewellery', slug: 'festive-jewellery', image_url: 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=600&q=80', description: 'Temple-inspired and celebration sets.', sort_order: 10, is_active: true },
  { id: 'cat-11', name: 'Other Fashion Jewellery', slug: 'other-fashion-jewellery', image_url: 'https://images.unsplash.com/photo-1588444837495-c6cfeb53f32d?auto=format&fit=crop&w=600&q=80', description: 'Maang tikkas, nose pins and hair accessories.', sort_order: 11, is_active: true },
];

export interface DemoShopWithCoords extends PublicShop {
  latitude: number;
  longitude: number;
}

export const DEMO_SHOPS: DemoShopWithCoords[] = [
  {
    id: 'shop-1',
    shop_name: 'Meera Fashion Jewels',
    slug: 'meera-fashion-jewels',
    profile_image: 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=400&q=80',
    cover_image: 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=1200&q=80',
    description: 'Neighbourhood boutique in Dighori offering gold-plated temple sets, daily earrings and festive bangles.',
    locality: 'Dighori',
    city: 'Nagpur',
    pincode: '440034',
    latitude: 21.1145,
    longitude: 79.1332,
    business_type: 'physical_shop',
    delivery_enabled: true,
    collection_enabled: true,
    reliability_score: 4.8,
    product_count: 4,
  },
  {
    id: 'shop-2',
    shop_name: 'KalaBazar Oxidised Studio',
    slug: 'kalabazar-oxidised-studio',
    profile_image: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=400&q=80',
    cover_image: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=1200&q=80',
    description: 'Curated Afghan chokers, silver-look jhumkas and boho anklets crafted for college & festive styling.',
    locality: 'Manewada',
    city: 'Nagpur',
    pincode: '440024',
    latitude: 21.1065,
    longitude: 79.1045,
    business_type: 'home_based',
    delivery_enabled: true,
    collection_enabled: false,
    reliability_score: 4.7,
    product_count: 3,
  },
  {
    id: 'shop-3',
    shop_name: 'Sakkardara Shringar',
    slug: 'sakkardara-shringar',
    profile_image: 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=400&q=80',
    cover_image: 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=1200&q=80',
    description: 'Modern mangalsutras, stone rings and everyday fashion bracelets.',
    locality: 'Sakkardara',
    city: 'Nagpur',
    pincode: '440024',
    latitude: 21.1243,
    longitude: 79.1157,
    business_type: 'physical_shop',
    delivery_enabled: true,
    collection_enabled: true,
    reliability_score: 4.6,
    product_count: 3,
  },
  {
    id: 'shop-4',
    shop_name: 'Noor Bridal Imitations',
    slug: 'noor-bridal-imitations',
    profile_image: 'https://images.unsplash.com/photo-1610694955371-d4a3e0ce4b52?auto=format&fit=crop&w=400&q=80',
    cover_image: 'https://images.unsplash.com/photo-1610694955371-d4a3e0ce4b52?auto=format&fit=crop&w=1200&q=80',
    description: 'Kundan bridal sets, pearl matha pattis and celebration jewellery from Mahal.',
    locality: 'Mahal',
    city: 'Nagpur',
    pincode: '440032',
    latitude: 21.1458,
    longitude: 79.1064,
    business_type: 'physical_shop',
    delivery_enabled: true,
    collection_enabled: true,
    reliability_score: 4.9,
    product_count: 2,
  },
];

interface RawDemoProduct {
  id: string;
  seller_id: string;
  name: string;
  slug: string;
  description: string;
  category_slug: string;
  price: number;
  quantity: number;
  primary_image: string;
  availability_status: MarketplaceProduct['availability_status'];
  is_trending: boolean;
  rental_enabled?: boolean;
  created_at: string;
}

const RAW_DEMO_PRODUCTS: RawDemoProduct[] = [
  {
    id: 'demo-p1',
    seller_id: 'shop-1',
    name: 'Gold-Plated Temple Jhumka Earrings',
    slug: 'gold-plated-temple-jhumka-earrings',
    description: 'Lightweight matte gold-plated bell jhumkas finished with pearl drops. Ideal for festive and family celebrations.',
    category_slug: 'earrings',
    price: 449,
    quantity: 14,
    primary_image: 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: true,
    created_at: '2026-12-23T10:00:00Z',
  },
  {
    id: 'demo-p2',
    seller_id: 'shop-1',
    name: 'Layered Pearl & Kundan Choker',
    slug: 'layered-pearl-kundan-choker',
    description: 'Adjustable dori choker with synthetic pearls and kundan-look centrepiece, paired with matching studs.',
    category_slug: 'necklaces',
    price: 899,
    quantity: 7,
    primary_image: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: true,
    rental_enabled: true,
    created_at: '2026-12-23T09:00:00Z',
  },
  {
    id: 'demo-p3',
    seller_id: 'shop-2',
    name: 'Afghani Oxidised Mirror Choker Set',
    slug: 'afghani-oxidised-mirror-choker-set',
    description: 'Silver-look tribal choker featuring geometric mirror detailing and matching drop earrings.',
    category_slug: 'oxidised-jewellery',
    price: 599,
    quantity: 10,
    primary_image: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: true,
    created_at: '2026-12-23T08:00:00Z',
  },
  {
    id: 'demo-p4',
    seller_id: 'shop-2',
    name: 'Boho Ghungroo Silver-Look Anklets',
    slug: 'boho-ghungroo-silver-look-anklets',
    description: 'Pair of oxidised alloy payals with gentle ghungroo bells and secure S-hook clasp.',
    category_slug: 'anklets',
    price: 349,
    quantity: 11,
    primary_image: 'https://images.unsplash.com/photo-1630019852942-f89202989a59?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: false,
    created_at: '2026-12-22T18:00:00Z',
  },
  {
    id: 'demo-p5',
    seller_id: 'shop-3',
    name: 'Modern Evil-Eye Gold-Plated Mangalsutra',
    slug: 'modern-evil-eye-mangalsutra',
    description: 'Delicate daily-wear short imitation mangalsutra with micro-plated finish and black beads.',
    category_slug: 'mangalsutras',
    price: 549,
    quantity: 9,
    primary_image: 'https://images.unsplash.com/photo-1602173574767-37ac01994b2a?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: true,
    created_at: '2026-12-22T15:00:00Z',
  },
  {
    id: 'demo-p6',
    seller_id: 'shop-3',
    name: 'American Diamond Adjustable Cocktail Ring',
    slug: 'ad-adjustable-cocktail-ring',
    description: 'Sparkling cubic zirconia floral cocktail ring with rhodium polish and comfort adjustable band.',
    category_slug: 'rings',
    price: 399,
    quantity: 16,
    primary_image: 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: false,
    created_at: '2026-12-22T12:00:00Z',
  },
  {
    id: 'demo-p7',
    seller_id: 'shop-1',
    name: 'Minimalist Pearl Charm Bracelet',
    slug: 'minimalist-pearl-charm-bracelet',
    description: 'Sleek gold-toned link bracelet accented with freshwater-look beads for office and casual wear.',
    category_slug: 'bracelets',
    price: 299,
    quantity: 18,
    primary_image: 'https://images.unsplash.com/photo-1573408301185-9146fe634ad0?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: false,
    created_at: '2026-12-21T16:00:00Z',
  },
  {
    id: 'demo-p8',
    seller_id: 'shop-4',
    name: 'Royal Kundan Bridal Necklace Set',
    slug: 'royal-kundan-bridal-necklace-set',
    description: 'Complete artificial bridal set including layered rani haar, choker, jhumkas and maang tikka.',
    category_slug: 'bridal-jewellery',
    price: 2499,
    quantity: 2,
    primary_image: 'https://images.unsplash.com/photo-1610694955371-d4a3e0ce4b52?auto=format&fit=crop&w=800&q=80',
    availability_status: 'low_stock',
    is_trending: true,
    created_at: '2026-12-21T10:00:00Z',
  },
  {
    id: 'demo-p9',
    seller_id: 'shop-3',
    name: 'Meenakari Festive Kada Bangles (Pair)',
    slug: 'meenakari-festive-kada-bangles',
    description: 'Hand-painted enamel fashion kadas with gold-plated borders and velvet gift box.',
    category_slug: 'bangles',
    price: 699,
    quantity: 8,
    primary_image: 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: false,
    created_at: '2026-12-20T14:00:00Z',
  },
  {
    id: 'demo-p10',
    seller_id: 'shop-4',
    name: 'Festive Temple Coin Necklace & Studs',
    slug: 'festive-temple-coin-necklace',
    description: 'Traditional South-style matte gold-plated kasu mala imitation set.',
    category_slug: 'festive-jewellery',
    price: 1199,
    quantity: 5,
    primary_image: 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: true,
    created_at: '2026-12-20T10:00:00Z',
  },
  {
    id: 'demo-p11',
    seller_id: 'shop-2',
    name: 'Oxidised Peacock Chandbali Drops',
    slug: 'oxidised-peacock-chandbali-drops',
    description: 'Handcrafted silver-look crescent earrings with tiny ghungroo fringe.',
    category_slug: 'earrings',
    price: 379,
    quantity: 12,
    primary_image: 'https://images.unsplash.com/photo-1588444837495-c6cfeb53f32d?auto=format&fit=crop&w=800&q=80',
    availability_status: 'available',
    is_trending: false,
    created_at: '2026-12-19T11:00:00Z',
  },
  {
    id: 'demo-p12',
    seller_id: 'shop-1',
    name: 'Kundan & Pearl Hair Passa & Maang Tikka',
    slug: 'kundan-pearl-hair-passa',
    description: 'Statement festive hair accessory crafted with synthetic kundan stones.',
    category_slug: 'other-fashion-jewellery',
    price: 499,
    quantity: 0,
    primary_image: 'https://images.unsplash.com/photo-1588444837495-c6cfeb53f32d?auto=format&fit=crop&w=800&q=80',
    availability_status: 'out_of_stock',
    is_trending: false,
    created_at: '2026-12-18T11:00:00Z',
  },
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

export function getDemoShops(lat: number | null, lng: number | null): PublicShop[] {
  return DEMO_SHOPS.map((shop) => ({
    ...shop,
    distance_km: lat != null && lng != null ? haversineKm(lat, lng, shop.latitude, shop.longitude) : null,
  })).sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));
}

export function getDemoProducts(opts?: {
  lat?: number | null;
  lng?: number | null;
  categorySlug?: string | null;
  search?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  onlyAvailable?: boolean;
  maxDistanceKm?: number | null;
}): MarketplaceProduct[] {
  const shopMap = new Map(DEMO_SHOPS.map((s) => [s.id, s]));
  const catMap = new Map(DEMO_CATEGORIES.map((c) => [c.slug, c]));

  return RAW_DEMO_PRODUCTS.map((p) => {
    const shop = shopMap.get(p.seller_id)!;
    const cat = catMap.get(p.category_slug)!;
    const dist =
      opts?.lat != null && opts?.lng != null
        ? haversineKm(opts.lat, opts.lng, shop.latitude, shop.longitude)
        : null;
    return {
      id: p.id,
      seller_id: p.seller_id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      category_id: cat.id,
      category_name: cat.name,
      category_slug: cat.slug,
      subcategory: null,
      price: p.price,
      quantity: p.quantity,
      primary_image: p.primary_image,
      availability_status: p.availability_status,
      is_trending: p.is_trending,
      rental_enabled: Boolean(p.rental_enabled),
      created_at: p.created_at,
      shop_name: shop.shop_name,
      shop_slug: shop.slug,
      shop_profile_image: shop.profile_image,
      shop_locality: shop.locality,
      shop_city: shop.city,
      shop_pincode: shop.pincode,
      delivery_enabled: shop.delivery_enabled,
      collection_enabled: shop.collection_enabled,
      distance_km: dist,
      estimated_delivery_minutes: dist != null ? Math.max(30, Math.round(30 + dist * 5)) : 45,
    };
  })
    .filter((p) => {
      if (opts?.categorySlug && p.category_slug !== opts.categorySlug) return false;
      if (opts?.minPrice != null && p.price < opts.minPrice) return false;
      if (opts?.maxPrice != null && p.price > opts.maxPrice) return false;
      if (opts?.onlyAvailable && (p.quantity <= 0 || p.availability_status === 'out_of_stock')) return false;
      if (opts?.maxDistanceKm != null && p.distance_km != null && p.distance_km > opts.maxDistanceKm) return false;
      if (opts?.search && opts.search.trim()) {
        const q = opts.search.toLowerCase().trim();
        const hay = `${p.name} ${p.description} ${p.category_name} ${p.shop_name} ${p.shop_locality}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));
}
