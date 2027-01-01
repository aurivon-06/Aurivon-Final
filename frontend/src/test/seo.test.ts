import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  buildLocalBusinessJsonLd,
  buildOrganizationJsonLd,
  buildProductJsonLd,
  buildWebsiteJsonLd,
  CATEGORY_SEO_META,
} from '../lib/seo';
// @ts-expect-error JS build script without .d.ts
import { buildSitemapXml } from '../../scripts/generate-sitemap.mjs';
// @ts-expect-error JS serverless function without .d.ts
import metaHandler from '../../api/meta.js';
import { MarketplaceProduct, PublicShop } from '../types';

describe('AURIVON Technical SEO & Structured Data', () => {
  it('builds clean canonical URLs under https://aurivon.in', () => {
    expect(buildCanonicalUrl('/')).toBe('https://aurivon.in/');
    expect(buildCanonicalUrl('/products/')).toBe('https://aurivon.in/products');
    expect(buildCanonicalUrl('categories/earrings')).toBe('https://aurivon.in/categories/earrings');
  });

  it('provides unique title and description for all required jewellery categories', () => {
    const requiredSlugs = [
      'earrings',
      'necklaces',
      'bangles',
      'bracelets',
      'rings',
      'anklets',
      'oxidised-jewellery',
      'bridal-jewellery',
      'other-fashion-jewellery',
    ];
    const titles = new Set<string>();
    for (const slug of requiredSlugs) {
      const meta = CATEGORY_SEO_META[slug];
      expect(meta).toBeDefined();
      expect(meta.title.length).toBeGreaterThan(15);
      expect(meta.description.length).toBeGreaterThan(40);
      titles.add(meta.title);
    }
    expect(titles.size).toBe(requiredSlugs.length);
  });

  it('builds valid Organization, WebSite, and BreadcrumbList JSON-LD without marking AURIVON as a physical shop', () => {
    const org = buildOrganizationJsonLd();
    expect(org['@type']).toBe('Organization');
    expect(org.url).toBe('https://aurivon.in');

    const site = buildWebsiteJsonLd();
    expect(site['@type']).toBe('WebSite');
    expect(site.potentialAction.target).toContain('https://aurivon.in/products?q=');

    const crumbs = buildBreadcrumbJsonLd([
      { name: 'Home', path: '/' },
      { name: 'Earrings', path: '/categories/earrings' },
    ]);
    expect(crumbs['@type']).toBe('BreadcrumbList');
    expect(crumbs.itemListElement).toHaveLength(2);
    expect(crumbs.itemListElement[1].item).toBe('https://aurivon.in/categories/earrings');
  });

  it('builds accurate Product + Offer JSON-LD reflecting real stock without invented ratings', () => {
    const product: MarketplaceProduct = {
      id: 'p1',
      seller_id: 's1',
      name: 'Oxidised Silver Jhumkas',
      slug: 'oxidised-silver-jhumkas',
      description: 'Handcrafted oxidised jhumkas.',
      category_id: 'c1',
      category_name: 'Earrings',
      category_slug: 'earrings',
      subcategory: null,
      price: 499,
      quantity: 5,
      primary_image: 'https://example.com/jhumka.jpg',
      availability_status: 'available',
      is_trending: true,
      created_at: '2026-12-01T00:00:00Z',
      shop_name: 'Kala Kendra',
      shop_slug: 'kala-kendra',
      shop_profile_image: 'https://example.com/shop.jpg',
      shop_locality: 'Dighori',
      shop_city: 'Nagpur',
      shop_pincode: '440034',
      delivery_enabled: true,
      collection_enabled: true,
      distance_km: null,
      estimated_delivery_minutes: null,
    };

    const ld = buildProductJsonLd(product, [product.primary_image]);
    expect(ld).not.toBeNull();
    expect(ld?.['@type']).toBe('Product');
    expect((ld as Record<string, unknown>).aggregateRating).toBeUndefined();
    expect(ld?.offers.priceCurrency).toBe('INR');
    expect(ld?.offers.price).toBe('499.00');
    expect(ld?.offers.availability).toBe('https://schema.org/InStock');

    const oosLd = buildProductJsonLd({ ...product, quantity: 0, availability_status: 'out_of_stock' }, []);
    expect(oosLd?.offers.availability).toBe('https://schema.org/OutOfStock');

    // Invalid/archived/zero-price products must not emit Product JSON-LD
    expect(buildProductJsonLd({ ...product, price: 0 }, [])).toBeNull();
    expect(buildProductJsonLd({ ...product, availability_status: 'archived' }, [])).toBeNull();
    const withDataImg = buildProductJsonLd(product, ['data:image/svg+xml;utf8,<svg/>']);
    expect(withDataImg?.image).toEqual([product.primary_image]);
  });

  it('emits LocalBusiness JSON-LD ONLY for physical_shop, never for home_based or online_only', () => {
    const baseShop: PublicShop = {
      id: 's1',
      shop_name: 'Kala Kendra',
      slug: 'kala-kendra',
      profile_image: 'https://example.com/shop.jpg',
      cover_image: null,
      description: 'Local artificial jewellery boutique.',
      locality: 'Dighori',
      city: 'Nagpur',
      pincode: '440034',
      business_type: 'physical_shop',
      delivery_enabled: true,
      collection_enabled: true,
      reliability_score: 5,
    };

    expect(buildLocalBusinessJsonLd(baseShop)?.['@type']).toBe('LocalBusiness');
    expect(buildLocalBusinessJsonLd({ ...baseShop, business_type: 'home_based' })).toBeNull();
    expect(buildLocalBusinessJsonLd({ ...baseShop, business_type: 'online_only' })).toBeNull();
  });

  it('keeps robots.txt free of noindex conflicts and disallows only /auth/', () => {
    const robots = fs.readFileSync(path.resolve(__dirname, '../../public/robots.txt'), 'utf-8');
    expect(robots).toContain('Sitemap: https://aurivon.in/sitemap.xml');
    expect(robots).toContain('Disallow: /auth/');
    for (const p of ['/cart', '/checkout', '/account', '/orders', '/jeweller/', '/admin/']) {
      expect(robots).not.toContain(`Disallow: ${p}`);
    }
  });

  it('fails loudly in strict sitemap mode on Supabase errors and includes approved products/shops', async () => {
    await expect(
      buildSitemapXml({
        strict: true,
        env: { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_ANON_KEY: 'anon' },
        fetchImpl: async () => new Response('Server error', { status: 500 }),
      })
    ).rejects.toThrow(/500/);

    const okResult = await buildSitemapXml({
      strict: true,
      today: '2027-01-01',
      env: { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_ANON_KEY: 'anon' },
      fetchImpl: async (url: string) => {
        if (url.includes('categories?')) return new Response(JSON.stringify([{ slug: 'earrings' }]), { status: 200 });
        if (url.includes('products?'))
          return new Response(JSON.stringify([{ slug: 'gold-jhumka', updated_at: '2027-01-01T10:00:00Z' }]), {
            status: 200,
          });
        return new Response(JSON.stringify([{ slug: 'kala-kendra', updated_at: '2027-01-01T09:00:00Z' }]), {
          status: 200,
        });
      },
    });
    expect(okResult.xml).toContain('https://aurivon.in/products/gold-jhumka');
    expect(okResult.xml).toContain('https://aurivon.in/shops/kala-kendra');
  });

  it('does not rewrite unknown routes to /index.html in vercel.json so Vercel serves HTTP 404', () => {
    const vercel = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf-8'));
    const spaCatchAll = vercel.rewrites.find((r: { source: string }) => r.source === '/(.*)');
    expect(spaCatchAll).toBeUndefined();
    const botProductRewrite = vercel.rewrites.find((r: { destination: string }) =>
      r.destination.includes('/api/meta?type=product')
    );
    expect(botProductRewrite).toBeDefined();
  });

  it('serves accurate social metadata and HTTP 404 from /api/meta without private seller fields', async () => {
    process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
    process.env.VITE_SUPABASE_ANON_KEY = 'anon';
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify([
          {
            name: 'Kundan Choker',
            slug: 'kundan-choker',
            description: 'Festive kundan choker set.',
            price: 899,
            quantity: 3,
            primary_image: 'https://example.com/choker.jpg',
            availability_status: 'available',
            jeweller_profiles: { shop_name: 'Kala Kendra', locality: 'Dighori', city: 'Nagpur', verification_status: 'approved' },
          },
        ]),
        { status: 200 }
      )) as typeof fetch;

    try {
      let statusCode = 0;
      let body = '';
      const mockRes = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        setHeader() {
          return this;
        },
        send(html: string) {
          body = html;
          return html;
        },
      };

      await metaHandler({ query: { type: 'product', slug: 'kundan-choker' } }, mockRes);
      expect(statusCode).toBe(200);
      expect(body).toContain('Kundan Choker | Kala Kendra | AURIVON');
      expect(body).toContain('https://example.com/choker.jpg');
      expect(body).not.toContain('98765');

      globalThis.fetch = (async () => new Response(JSON.stringify([]), { status: 200 })) as typeof fetch;
      await metaHandler({ query: { type: 'product', slug: 'missing-item' } }, mockRes);
      expect(statusCode).toBe(404);
      expect(body).toContain('noindex, nofollow');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
