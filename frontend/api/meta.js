// Lightweight Vercel Serverless metadata renderer for social crawlers & bots
// Serves accurate Open Graph, Twitter Card, canonical, and JSON-LD tags for
// /products/:slug and /shops/:slug (or HTTP 404 when not found) using ONLY public data.

const SITE_URL = 'https://aurivon.in';
const DEFAULT_IMAGE =
  'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1200&q=85';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHtml({ status = 200, title, description, canonical, image, ogType = 'website', noindex = false, jsonLd = null }) {
  const robots = noindex ? 'noindex, nofollow' : 'index, follow';
  const ldTag = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <meta name="robots" content="${robots}" />
    <link rel="canonical" href="${esc(canonical)}" />
    <meta property="og:type" content="${esc(ogType)}" />
    <meta property="og:site_name" content="AURIVON" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${esc(canonical)}" />
    <meta property="og:image" content="${esc(image || DEFAULT_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(image || DEFAULT_IMAGE)}" />
    ${ldTag}
  </head>
  <body>
    <main>
      <h1>${esc(title)}</h1>
      <p>${esc(description)}</p>
      <a href="${esc(canonical)}">View on AURIVON</a>
    </main>
  </body>
</html>`;
}

export default async function handler(req, res) {
  const type = req.query?.type;
  const slug = typeof req.query?.slug === 'string' ? req.query.slug.trim() : '';
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

  if (!slug || !supabaseUrl || !anonKey) {
    res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(
      renderHtml({
        status: 404,
        title: 'Page Not Found | AURIVON',
        description: 'The requested jewellery item or shop could not be found.',
        canonical: `${SITE_URL}/404`,
        noindex: true,
      })
    );
  }

  try {
    if (type === 'product') {
      const url = `${supabaseUrl}/rest/v1/products?select=name,slug,description,price,quantity,primary_image,availability_status,jeweller_profiles!inner(shop_name,locality,city,verification_status)&slug=eq.${encodeURIComponent(slug)}&moderation_status=eq.approved&availability_status=neq.archived&jeweller_profiles.verification_status=eq.approved&limit=1`;
      const r = await fetch(url, { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } });
      const rows = r.ok ? await r.json() : [];
      const p = Array.isArray(rows) ? rows[0] : null;
      if (!p) {
        res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(
          renderHtml({
            status: 404,
            title: 'Product Not Found | AURIVON',
            description: 'This jewellery piece is no longer available on AURIVON.',
            canonical: `${SITE_URL}/products/${encodeURIComponent(slug)}`,
            noindex: true,
          })
        );
      }

      const inStock = p.quantity > 0 && p.availability_status !== 'out_of_stock' && p.availability_status !== 'temporarily_unavailable';
      const title = `${p.name} | ${p.jeweller_profiles.shop_name} | AURIVON`;
      const description = (p.description || `Buy ${p.name} from ${p.jeweller_profiles.shop_name} in ${p.jeweller_profiles.locality}, ${p.jeweller_profiles.city} on AURIVON.`).slice(0, 160);
      const canonical = `${SITE_URL}/products/${encodeURIComponent(p.slug)}`;

      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(
        renderHtml({
          title,
          description,
          canonical,
          image: p.primary_image,
          ogType: 'product',
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: p.name,
            description,
            image: [p.primary_image],
            url: canonical,
            offers: {
              '@type': 'Offer',
              priceCurrency: 'INR',
              price: Number(p.price).toFixed(2),
              availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              url: canonical,
              seller: { '@type': 'Organization', name: p.jeweller_profiles.shop_name },
            },
          },
        })
      );
    }

    if (type === 'shop') {
      const url = `${supabaseUrl}/rest/v1/jeweller_profiles?select=shop_name,slug,description,profile_image,cover_image,locality,city,pincode,business_type&slug=eq.${encodeURIComponent(slug)}&verification_status=eq.approved&limit=1`;
      const r = await fetch(url, { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } });
      const rows = r.ok ? await r.json() : [];
      const s = Array.isArray(rows) ? rows[0] : null;
      if (!s) {
        res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(
          renderHtml({
            status: 404,
            title: 'Shop Not Found | AURIVON',
            description: 'This jewellery shop could not be found on AURIVON.',
            canonical: `${SITE_URL}/shops/${encodeURIComponent(slug)}`,
            noindex: true,
          })
        );
      }

      const title = `${s.shop_name} — Jewellery Shop in ${s.locality}, ${s.city} | AURIVON`;
      const description = (s.description || `Explore artificial, oxidised, and fashion jewellery from ${s.shop_name} in ${s.locality}, ${s.city} on AURIVON.`).slice(0, 160);
      const canonical = `${SITE_URL}/shops/${encodeURIComponent(s.slug)}`;
      const localBiz =
        s.business_type === 'physical_shop'
          ? {
              '@context': 'https://schema.org',
              '@type': 'LocalBusiness',
              name: s.shop_name,
              url: canonical,
              image: s.profile_image,
              address: {
                '@type': 'PostalAddress',
                addressLocality: s.locality,
                addressRegion: s.city,
                postalCode: s.pincode,
                addressCountry: 'IN',
              },
            }
          : null;

      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(
        renderHtml({
          title,
          description,
          canonical,
          image: s.cover_image || s.profile_image,
          jsonLd: localBiz,
        })
      );
    }

    res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(
      renderHtml({
        status: 404,
        title: 'Page Not Found | AURIVON',
        description: 'Page not found.',
        canonical: `${SITE_URL}/404`,
        noindex: true,
      })
    );
  } catch {
    res.status(500).setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(
      renderHtml({
        status: 500,
        title: 'AURIVON',
        description: 'Local Jewellery. Delivered Today.',
        canonical: SITE_URL,
      })
    );
  }
}
