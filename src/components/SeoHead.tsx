import { useEffect } from 'react';
import {
  DEFAULT_OG_IMAGE_URL,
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
  let el = document.head.querySelector<HTMLMetaElement>(
    `meta[${selectorAttr}="${attrValue}"]`
  );
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(selectorAttr, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMetaTag(selectorAttr: 'name' | 'property', attrValue: string): void {
  if (typeof document === 'undefined') return;
  const el = document.head.querySelector<HTMLMetaElement>(
    `meta[${selectorAttr}="${attrValue}"]`
  );
  if (el) el.remove();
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

    const normalizedPath = canonicalPath.startsWith('/')
      ? canonicalPath
      : `/${canonicalPath}`;
    const canonicalUrl = `${SITE_ORIGIN}${normalizedPath === '/' ? '/' : normalizedPath.replace(/\/+$/, '')}`;
    const resolvedImage = ogImage.startsWith('http')
      ? ogImage
      : `${SITE_ORIGIN}${ogImage.startsWith('/') ? ogImage : `/${ogImage}`}`;

    document.title = title;

    upsertMetaTag('name', 'description', description);
    upsertMetaTag(
      'name',
      'robots',
      noIndex
        ? 'noindex, nofollow'
        : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
    );
    upsertCanonicalLink(canonicalUrl);

    // Open Graph
    upsertMetaTag('property', 'og:site_name', SITE_NAME);
    upsertMetaTag('property', 'og:locale', 'en_US');
    upsertMetaTag('property', 'og:type', ogType);
    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', description);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:image', resolvedImage);
    upsertMetaTag('property', 'og:image:width', '1200');
    upsertMetaTag('property', 'og:image:height', '630');
    upsertMetaTag('property', 'og:image:alt', title);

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
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', description);
    upsertMetaTag('name', 'twitter:image', resolvedImage);
    upsertMetaTag('name', 'twitter:image:alt', title);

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
