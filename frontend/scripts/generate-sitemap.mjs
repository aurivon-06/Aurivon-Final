import fs from 'node:fs';
import path from 'node:path';

const SITE_URL = 'https://aurivon.in';
const PUBLIC_DIR = path.resolve(import.meta.dirname, '../public');

export const STATIC_CATEGORIES = [
  'earrings',
  'necklaces',
  'bangles',
  'bracelets',
  'rings',
  'anklets',
  'mangalsutras',
  'oxidised-jewellery',
  'bridal-jewellery',
  'festive-jewellery',
  'other-fashion-jewellery',
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function loadDotEnv() {
  const envPath = path.resolve(import.meta.dirname, '../.env');
  const vars = { ...process.env };
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !vars[m[1]]) {
        vars[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
  return vars;
}

export async function fetchPublicRows(supabaseUrl, anonKey, tableQuery, fetchImpl = fetch) {
  const res = await fetchImpl(`${supabaseUrl}/rest/v1/${tableQuery}`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Supabase sitemap query failed (${res.status}) for ${tableQuery}`);
  }
  const data = await res.json();
  if (!Array.isArray(data)) {
    throw new Error(`Unexpected non-array sitemap response for ${tableQuery}`);
  }
  return data;
}

export async function fetchAllPublicRows(supabaseUrl, anonKey, baseQuery, fetchImpl = fetch, pageSize = 1000) {
  const all = [];
  let offset = 0;
  while (true) {
    const sep = baseQuery.includes('?') ? '&' : '?';
    const pagedQuery = `${baseQuery}${sep}limit=${pageSize}&offset=${offset}`;
    const rows = await fetchPublicRows(supabaseUrl, anonKey, pagedQuery, fetchImpl);
    all.push(...rows);
    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

export async function buildSitemapXml(options = {}) {
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const env = options.env ?? loadDotEnv();
  const fetchImpl = options.fetchImpl ?? fetch;
  const strict = options.strict ?? Boolean(env.VERCEL || env.CI || env.STRICT_SITEMAP === '1');

  const urls = new Map();
  const addUrl = (loc, changefreq, priority, lastmod = today) => {
    urls.set(loc, { loc, changefreq, priority, lastmod });
  };

  addUrl(`${SITE_URL}/`, 'daily', '1.0');
  addUrl(`${SITE_URL}/products`, 'daily', '0.9');
  for (const slug of STATIC_CATEGORIES) {
    addUrl(`${SITE_URL}/categories/${slug}`, 'daily', '0.8');
  }

  const supabaseUrl = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;

  if (supabaseUrl && anonKey && !supabaseUrl.includes('YOUR_PROJECT')) {
    try {
      const [categories, products, shops] = await Promise.all([
        fetchAllPublicRows(supabaseUrl, anonKey, 'categories?select=slug&is_active=eq.true', fetchImpl),
        fetchAllPublicRows(
          supabaseUrl,
          anonKey,
          'products?select=slug,updated_at,jeweller_profiles!inner(verification_status)&moderation_status=eq.approved&availability_status=neq.archived&jeweller_profiles.verification_status=eq.approved',
          fetchImpl
        ),
        fetchAllPublicRows(
          supabaseUrl,
          anonKey,
          'jeweller_profiles?select=slug,updated_at&verification_status=eq.approved',
          fetchImpl
        ),
      ]);

      for (const c of categories) {
        if (c.slug) addUrl(`${SITE_URL}/categories/${encodeURIComponent(c.slug)}`, 'daily', '0.8');
      }
      for (const p of products) {
        if (p.slug) {
          const mod = p.updated_at ? String(p.updated_at).slice(0, 10) : today;
          addUrl(`${SITE_URL}/products/${encodeURIComponent(p.slug)}`, 'weekly', '0.8', mod);
        }
      }
      for (const s of shops) {
        if (s.slug) {
          const mod = s.updated_at ? String(s.updated_at).slice(0, 10) : today;
          addUrl(`${SITE_URL}/shops/${encodeURIComponent(s.slug)}`, 'weekly', '0.7', mod);
        }
      }
    } catch (err) {
      if (strict) {
        throw err;
      }
      console.warn(
        `[sitemap] Warning: Could not fetch live Supabase records (${err instanceof Error ? err.message : 'error'}). Writing static routes only.`
      );
    }
  } else if (strict) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in strict sitemap build');
  }

  const xmlLines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...Array.from(urls.values()).map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    ),
    '</urlset>',
    '',
  ];

  return { xml: xmlLines.join('\n'), count: urls.size };
}

async function main() {
  const { xml, count } = await buildSitemapXml();
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), xml, 'utf-8');
  console.log(`Generated sitemap.xml with ${count} URLs`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().catch((err) => {
    console.error('[sitemap] Fatal error:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
