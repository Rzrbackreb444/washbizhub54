import { useEffect } from 'react';
import {
  DEFAULT_OG_IMAGE_URL,
  SEO_METADATA,
  SITE_NAME,
  SITE_ORIGIN,
} from '../config/seoMetadata';

export interface SeoHeadProps {
  title: string;
  description: string;
  canonicalPath: string;
  ogType?: 'website' | 'article';
  ogImage?: string;
  noIndex?: boolean;
  publishedTime?: string;
  modifiedTime?: string;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

function upsertMetaTag(
  selectorAttr: 'name' | 'property',
  attrValue: string,
  content: string
): void {
  if (typeof document === 'undefined') return;
  const matches = Array.from(
    document.head.querySelectorAll<HTMLMetaElement>(`meta[${selectorAttr}="${attrValue}"]`)
  );
  let el = matches[0] ?? null;
  // Remove any accidental duplicates so crawlers always see one authoritative tag
  for (let i = 1; i < matches.length; i += 1) {
    matches[i].remove();
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(selectorAttr, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMetaTag(selectorAttr: 'name' | 'property', attrValue: string): void {
  if (typeof document === 'undefined') return;
  document.head
    .querySelectorAll<HTMLMetaElement>(`meta[${selectorAttr}="${attrValue}"]`)
    .forEach((node) => node.remove());
}

function removeCanonicalLink(): void {
  if (typeof document === 'undefined') return;
  document.head
    .querySelectorAll<HTMLLinkElement>('link[rel="canonical"]')
    .forEach((node) => node.remove());
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function syncJsonLdScripts(
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null
): void {
  if (typeof document === 'undefined') return;
  document.head
    .querySelectorAll('script[data-wbh-seo-jsonld="true"], script[data-wbh-ssr-jsonld="true"]')
    .forEach((node) => node.remove());

  if (!jsonLd) return;
  const payloads = Array.isArray(jsonLd) ? jsonLd : [jsonLd];
  for (const payload of payloads) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-wbh-seo-jsonld', 'true');
    script.textContent = JSON.stringify(payload);
    document.head.appendChild(script);
  }
}

/**
 * Synchronizes document <title>, meta description, canonical link,
 * Open Graph, Twitter Card tags, robots directives, and JSON-LD structured data.
 */
export default function SeoHead({
  title,
  description,
  canonicalPath,
  ogType = 'website',
  ogImage = DEFAULT_OG_IMAGE_URL,
  noIndex = false,
  publishedTime,
  modifiedTime,
  jsonLd = null,
}: SeoHeadProps) {
  const serializedJsonLd = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const safeTitle = (title || '').trim() || SEO_METADATA.home.title;
    const safeDescription = (description || '').trim() || SEO_METADATA.home.description;
    // An empty canonicalPath means "no canonical" (404 payloads): never emit a
    // <link rel="canonical"> or og:url pointing at another page.
    const hasCanonical = Boolean(canonicalPath && canonicalPath.trim());
    const normalizedPath = hasCanonical
      ? canonicalPath.startsWith('/')
        ? canonicalPath
        : `/${canonicalPath}`
      : '';
    const canonicalUrl = hasCanonical
      ? `${SITE_ORIGIN}${normalizedPath === '/' ? '/' : normalizedPath.replace(/\/+$/, '')}`
      : '';
    const resolvedImage = ogImage.startsWith('http')
      ? ogImage
      : `${SITE_ORIGIN}${ogImage.startsWith('/') ? ogImage : `/${ogImage}`}`;

    document.title = safeTitle;

    upsertMetaTag('name', 'description', safeDescription);
    upsertMetaTag(
      'name',
      'robots',
      noIndex
        ? 'noindex, nofollow'
        : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
    );
    if (hasCanonical) {
      upsertCanonicalLink(canonicalUrl);
    } else {
      removeCanonicalLink();
    }

    // Open Graph
    upsertMetaTag('property', 'og:site_name', SITE_NAME);
    upsertMetaTag('property', 'og:locale', 'en_US');
    upsertMetaTag('property', 'og:type', ogType);
    upsertMetaTag('property', 'og:title', safeTitle);
    upsertMetaTag('property', 'og:description', safeDescription);
    if (hasCanonical) {
      upsertMetaTag('property', 'og:url', canonicalUrl);
    } else {
      removeMetaTag('property', 'og:url');
    }
    upsertMetaTag('property', 'og:image', resolvedImage);
    // Only the default social card is known to be 1200x630 JPEG. Claiming those
    // dimensions for article/hero images makes some scrapers crop or reject them.
    if (resolvedImage === DEFAULT_OG_IMAGE_URL) {
      upsertMetaTag('property', 'og:image:type', 'image/jpeg');
      upsertMetaTag('property', 'og:image:width', '1200');
      upsertMetaTag('property', 'og:image:height', '630');
    } else {
      removeMetaTag('property', 'og:image:type');
      removeMetaTag('property', 'og:image:width');
      removeMetaTag('property', 'og:image:height');
    }
    upsertMetaTag('property', 'og:image:alt', safeTitle);

    if (ogType === 'article' && publishedTime) {
      upsertMetaTag('property', 'article:published_time', publishedTime);
    } else {
      removeMetaTag('property', 'article:published_time');
    }

    if (ogType === 'article' && modifiedTime) {
      upsertMetaTag('property', 'article:modified_time', modifiedTime);
    } else {
      removeMetaTag('property', 'article:modified_time');
    }

    // Twitter Cards
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', safeTitle);
    upsertMetaTag('name', 'twitter:description', safeDescription);
    upsertMetaTag('name', 'twitter:image', resolvedImage);
    upsertMetaTag('name', 'twitter:image:alt', safeTitle);

    // Structured JSON-LD
    syncJsonLdScripts(serializedJsonLd ? (JSON.parse(serializedJsonLd) as Record<string, unknown>) : null);
  }, [
    title,
    description,
    canonicalPath,
    ogType,
    ogImage,
    noIndex,
    publishedTime,
    modifiedTime,
    serializedJsonLd,
  ]);

  return null;
}
