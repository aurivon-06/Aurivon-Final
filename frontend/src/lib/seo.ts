import { MarketplaceProduct, PublicShop } from '../types';

export const SITE_URL = 'https://aurivon.in';
export const DEFAULT_OG_IMAGE =
  'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1200&q=85';

export interface CategorySeoMeta {
  title: string;
  description: string;
  heading: string;
}

export const CATEGORY_SEO_META: Record<string, CategorySeoMeta> = {
  earrings: {
    heading: 'Earrings',
    title: 'Artificial & Fashion Earrings Online in Nagpur | AURIVON',
    description:
      'Shop jhumkas, chandbalis, studs, and festive drops from trusted local jewellery shops in Nagpur. Same-day local delivery on AURIVON.',
  },
  necklaces: {
    heading: 'Necklaces',
    title: 'Imitation & Fashion Necklaces Online in Nagpur | AURIVON',
    description:
      'Discover chokers, layered necklaces, Kundan sets, and pendant necklaces from verified neighbourhood jewellers in Nagpur.',
  },
  bangles: {
    heading: 'Bangles',
    title: 'Artificial & Festive Bangles Online in Nagpur | AURIVON',
    description:
      'Browse meenakari bangles, kadas, and imitation bridal bangle sets from local Nagpur jewellery shops with same-day delivery.',
  },
  bracelets: {
    heading: 'Bracelets',
    title: 'Fashion & Imitation Bracelets Online in Nagpur | AURIVON',
    description:
      'Explore cuff bracelets, charm bracelets, and everyday fashion wristwear from nearby local jewellers on AURIVON.',
  },
  rings: {
    heading: 'Rings',
    title: 'Artificial & Cocktail Rings Online in Nagpur | AURIVON',
    description:
      'Shop adjustable cocktail rings, oxidised rings, and fashion bands from trusted local jewellery boutiques in Nagpur.',
  },
  anklets: {
    heading: 'Anklets',
    title: 'Payals & Fashion Anklets Online in Nagpur | AURIVON',
    description:
      'Find ghungroo payals, silver-look anklets, and boho imitation anklets from local shops near you in Nagpur.',
  },
  mangalsutras: {
    heading: 'Mangalsutras',
    title: 'Imitation & Modern Mangalsutras Online in Nagpur | AURIVON',
    description:
      'Shop lightweight modern and traditional imitation mangalsutras from verified local jewellers in Nagpur.',
  },
  'oxidised-jewellery': {
    heading: 'Oxidised Jewellery',
    title: 'Oxidised Jewellery Online in Nagpur | AURIVON',
    description:
      'Explore silver-look oxidised jhumkas, tribal chokers, and boho sets from local Nagpur jewellers on AURIVON.',
  },
  'bridal-jewellery': {
    heading: 'Bridal Jewellery',
    title: 'Bridal Artificial Jewellery Sets in Nagpur | AURIVON',
    description:
      'Browse Kundan, polki-finish, and festive bridal imitation jewellery sets from trusted local shops in Nagpur.',
  },
  'festive-jewellery': {
    heading: 'Festive Jewellery',
    title: 'Festive & Temple Fashion Jewellery in Nagpur | AURIVON',
    description:
      'Shop temple-inspired and celebration artificial jewellery sets from nearby local boutiques in Nagpur.',
  },
  'other-fashion-jewellery': {
    heading: 'Fashion Jewellery',
    title: 'Fashion Jewellery & Hair Accessories in Nagpur | AURIVON',
    description:
      'Discover maang tikkas, nose pins, hair accessories, and trending artificial jewellery from local shops in Nagpur.',
  },
};

export function buildCanonicalUrl(pathname: string): string {
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (cleanPath === '/') return `${SITE_URL}/`;
  return `${SITE_URL}${cleanPath.replace(/\/+$/, '')}`;
}

export function buildOrganizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'AURIVON',
    url: SITE_URL,
    description:
      'Multi-vendor online marketplace for artificial, imitation, oxidised, festive, and bridal jewellery from local shops in Nagpur, India.',
    email: 'connectaurivon@gmail.com',
    sameAs: ['https://www.instagram.com/aurivon.in'],
  };
}

export function buildWebsiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'AURIVON',
    url: SITE_URL,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SITE_URL}/products?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildProductJsonLd(product: MarketplaceProduct, images: string[]) {
  const numericPrice = Number(product.price);
  if (!product.name?.trim() || !product.slug?.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
    return null;
  }
  if (product.availability_status === 'archived') {
    return null;
  }

  const inStock =
    product.quantity > 0 &&
    product.availability_status !== 'out_of_stock' &&
    product.availability_status !== 'temporarily_unavailable';

  const validImages = images
    .concat(product.primary_image ? [product.primary_image] : [])
    .filter((u, idx, arr) => Boolean(u) && !u.startsWith('data:') && arr.indexOf(u) === idx);

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description:
      product.description?.trim() ||
      `${product.name} available from ${product.shop_name} in ${product.shop_locality}, ${product.shop_city} on AURIVON.`,
    ...(validImages.length > 0 ? { image: validImages } : {}),
    url: buildCanonicalUrl(`/products/${product.slug}`),
    ...(product.category_name ? { category: product.category_name } : {}),
    offers: {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: numericPrice.toFixed(2),
      availability: inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      url: buildCanonicalUrl(`/products/${product.slug}`),
      seller: {
        '@type': 'Organization',
        name: product.shop_name,
      },
    },
  };
}

export function buildLocalBusinessJsonLd(shop: PublicShop) {
  // Strictly only emit LocalBusiness for verified physical shops; never expose private/home addresses
  if (shop.business_type !== 'physical_shop') return null;

  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: shop.shop_name,
    url: buildCanonicalUrl(`/shops/${shop.slug}`),
    image: shop.profile_image,
    ...(shop.description ? { description: shop.description } : {}),
    address: {
      '@type': 'PostalAddress',
      addressLocality: shop.locality,
      addressRegion: shop.city,
      postalCode: shop.pincode,
      addressCountry: 'IN',
    },
  };
}
