export type PublicRouteId =
  | 'home'
  | 'buyers'
  | 'sellers'
  | 'funding'
  | 'templates'
  | 'simulator'
  | 'buildout'
  | 'pricing'
  | 'blog'
  | 'blog-post'
  | 'error-codes'
  | 'error-code-detail'
  | 'markets'
  | 'market-detail'
  | 'privacy'
  | 'tos'
  | 'refund-policy'
  | 'contact'
  | 'unsubscribe'
  | 'broker'
  | 'not-found';

export function normalizePathname(pathname: string): string {
  const withoutQuery = pathname.split('?')[0].split('#')[0];
  const lower = withoutQuery.toLowerCase();
  if (lower.length > 1 && lower.endsWith('/')) {
    return lower.slice(0, -1);
  }
  return lower || '/';
}

/**
 * Extracts the normalized article slug if the path is `/blog/:slug` (single segment).
 */
export function extractBlogSlug(pathname: string): string | null {
  const clean = normalizePathname(pathname);
  if (!clean.startsWith('/blog/')) return null;
  const remainder = clean.slice('/blog/'.length);
  if (!remainder || remainder.includes('/')) return null;
  try {
    return decodeURIComponent(remainder);
  } catch {
    return remainder;
  }
}

export function extractErrorCodeSlug(pathname: string): string | null {
  const clean = normalizePathname(pathname);
  if (!clean.startsWith('/error-codes/')) return null;
  const remainder = clean.slice('/error-codes/'.length);
  if (!remainder || remainder.includes('/')) return null;
  try {
    return decodeURIComponent(remainder);
  } catch {
    return remainder;
  }
}

export function extractMarketSlug(pathname: string): string | null {
  const clean = normalizePathname(pathname);
  if (!clean.startsWith('/markets/')) return null;
  const remainder = clean.slice('/markets/'.length);
  if (!remainder || remainder.includes('/')) return null;
  try {
    return decodeURIComponent(remainder);
  } catch {
    return remainder;
  }
}

/**
 * Resolves the browser URL pathname into the active public or private view.
 * Canonical keyword slugs and legacy short routes both resolve seamlessly;
 * unknown paths resolve explicitly to `not-found` so Soft 404s never occur.
 */
export function resolvePublicRoute(pathname: string): PublicRouteId {
  const clean = normalizePathname(pathname);
  if (clean === '/') return 'home';
  if (clean === '/buy-a-laundromat' || clean === '/marketplace' || clean === '/buyers') return 'buyers';
  if (clean === '/sell-your-laundromat' || clean === '/sellers') return 'sellers';
  if (clean === '/funding') return 'funding';
  if (clean === '/templates' || clean === '/workbooks') return 'templates';
  if (
    clean === '/laundromat-buildout-calculator' ||
    clean === '/water-heater-sizing-calculator' ||
    clean === '/buildout-calculator' ||
    clean === '/laundromat-mechanical-calculator'
  ) {
    return 'buildout';
  }
  if (
    clean === '/laundromat-valuation-calculator' ||
    clean === '/calculators' ||
    clean === '/simulator'
  ) {
    return 'simulator';
  }
  if (clean === '/pricing') return 'pricing';
  if (clean === '/blog') return 'blog';
  if (extractBlogSlug(clean)) return 'blog-post';
  if (clean === '/error-codes') return 'error-codes';
  if (extractErrorCodeSlug(clean)) return 'error-code-detail';
  if (clean === '/markets') return 'markets';
  if (extractMarketSlug(clean)) return 'market-detail';
  if (clean === '/privacy') return 'privacy';
  if (clean === '/tos' || clean === '/terms') return 'tos';
  if (clean === '/refund-policy') return 'refund-policy';
  if (clean === '/contact') return 'contact';
  if (clean === '/unsubscribe') return 'unsubscribe';
  if (clean === '/broker' || clean.startsWith('/broker/')) return 'broker';
  return 'not-found';
}

/**
 * Canonical client-side redirects for legacy aliases so client SPA navigation
 * stays aligned with server-side 301 canonical slugs.
 */
export function getCanonicalComplianceRedirect(pathname: string): string | null {
  const clean = normalizePathname(pathname);
  if (clean === '/terms') return '/tos';
  if (clean === '/workbooks') return '/templates';
  if (
    clean === '/water-heater-sizing-calculator' ||
    clean === '/buildout-calculator' ||
    clean === '/laundromat-mechanical-calculator'
  ) {
    return '/laundromat-buildout-calculator';
  }
  if (clean === '/calculators' || clean === '/simulator') {
    return '/laundromat-valuation-calculator';
  }
  if (clean === '/buyers') return '/buy-a-laundromat';
  if (clean === '/sellers') return '/sell-your-laundromat';
  return null;
}

export function isUnauthenticatedPublicRoute(route: PublicRouteId): boolean {
  return route !== 'broker';
}
