import { useEffect } from 'react';
import { buildCanonicalUrl, DEFAULT_OG_IMAGE } from '../lib/seo';

interface SeoHeadProps {
  title: string;
  description: string;
  canonicalPath?: string;
  noindex?: boolean;
  ogType?: 'website' | 'product';
  ogImage?: string;
  jsonLd?: Array<Record<string, unknown> | null | undefined>;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function SeoHead({
  title,
  description,
  canonicalPath = '/',
  noindex = false,
  ogType = 'website',
  ogImage,
  jsonLd,
}: SeoHeadProps) {
  const canonicalUrl = buildCanonicalUrl(canonicalPath);
  const resolvedImage = ogImage || DEFAULT_OG_IMAGE;
  const robotsValue = noindex ? 'noindex, nofollow' : 'index, follow';
  const serializedLd = JSON.stringify((jsonLd ?? []).filter(Boolean));

  useEffect(() => {
    document.title = title;
    upsertCanonical(canonicalUrl);

    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', robotsValue);

    upsertMeta('property', 'og:type', ogType);
    upsertMeta('property', 'og:site_name', 'AURIVON');
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', resolvedImage);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', resolvedImage);

    document.head
      .querySelectorAll('script[data-aurivon-seo="true"]')
      .forEach((node) => node.remove());

    const items = JSON.parse(serializedLd) as Array<Record<string, unknown>>;
    for (const item of items) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-aurivon-seo', 'true');
      script.textContent = JSON.stringify(item);
      document.head.appendChild(script);
    }

    return () => {
      document.head
        .querySelectorAll('script[data-aurivon-seo="true"]')
        .forEach((node) => node.remove());
    };
  }, [title, description, canonicalUrl, robotsValue, ogType, resolvedImage, serializedLd]);

  return null;
}
