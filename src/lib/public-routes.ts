export type PublicRouteId =
  | 'home'
  | 'buy'
  | 'buyers'
  | 'sellers'
  | 'business-valuation'
  | 'funding'
  | 'advertise'
  | 'templates'
  | 'superstore'
  | 'doctrine'
  | 'equipment'
  | 'about'
  | 'simulator'
  | 'due-diligence'
  | 'store-command'
  | 'utility-bill-scanner'
  | 'buildout'
  | 'pricing'
  | 'blog'
  | 'blog-post'
  | 'error-codes'
  | 'error-code-detail'
  | 'markets'
  | 'market-detail'
  | 'machine-scanner'
  | 'equipment-compare'
  | 'privacy'
  | 'tos'
  | 'refund-policy'
  | 'contact'
  | 'unsubscribe'
  | 'shared-bov'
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
 * Extracts the normalized article slug if the path is `/blog/:slug` or `/insights/:slug` (single segment).
 */
export function extractBlogSlug(pathname: string): string | null {
  const clean = normalizePathname(pathname);
  let remainder: string | null = null;
  if (clean.startsWith('/blog/')) {
    remainder = clean.slice('/blog/'.length);
  } else if (clean.startsWith('/insights/')) {
    remainder = clean.slice('/insights/'.length);
  }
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

export function extractSharedBovToken(pathname: string): string | null {
  const withoutQuery = pathname.split('?')[0].split('#')[0].replace(/\/+$/, '');
  const prefix = '/bov/shared/';
  if (!withoutQuery.toLowerCase().startsWith(prefix)) return null;
  const remainder = withoutQuery.slice(prefix.length);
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
  if (clean === '/buy' || clean === '/buyer-intake') return 'buy';
  if (clean === '/buy-a-laundromat' || clean === '/marketplace' || clean === '/buyers') return 'buyers';
  if (clean === '/sell-your-laundromat' || clean === '/sellers' || clean === '/sell') return 'sellers';
  if (clean === '/business-valuation' || clean === '/business-valuation-calculator') return 'business-valuation';
  if (clean === '/funding') return 'funding';
  if (
    clean === '/advertise' ||
    clean === '/sponsor' ||
    clean === '/sponsorships' ||
    clean === '/media-kit' ||
    clean === '/facebook-advertising'
  ) {
    return 'advertise';
  }
  if (clean === '/templates' || clean === '/workbooks') return 'templates';
  if (
    clean === '/store' ||
    clean === '/superstore' ||
    clean === '/supplies' ||
    clean === '/parts-store'
  ) {
    return 'superstore';
  }
  if (clean === '/doctrine') return 'doctrine';
  if (clean === '/equipment') return 'equipment';
  if (clean === '/about') return 'about';
  if (clean === '/due-diligence') return 'due-diligence';
  if (clean === '/store-command' || clean === '/operations') return 'store-command';
  if (clean === '/utility-bill-scanner' || clean === '/utility-bill-auditor') {
    return 'utility-bill-scanner';
  }
  if (
    clean === '/laundromat-buildout-calculator' ||
    clean === '/water-heater-sizing-calculator' ||
    clean === '/buildout-calculator' ||
    clean === '/laundromat-mechanical-calculator'
  ) {
    return 'buildout';
  }
  if (
    clean === '/deal-analyzer' ||
    clean === '/laundromat-valuation-calculator' ||
    clean === '/valuation' ||
    clean === '/valuation-calculator' ||
    clean === '/calculators' ||
    clean === '/simulator'
  ) {
    return 'simulator';
  }
  if (clean === '/pricing') return 'pricing';
  if (clean === '/blog' || clean === '/insights') return 'blog';
  if (extractBlogSlug(clean)) return 'blog-post';
  if (clean === '/error-codes') return 'error-codes';
  if (extractErrorCodeSlug(clean)) return 'error-code-detail';
  if (clean === '/markets') return 'markets';
  if (extractMarketSlug(clean)) return 'market-detail';
  if (clean === '/machine-scanner' || clean === '/machinescanner') return 'machine-scanner';
  if (clean === '/equipment/compare/speed-queen-vs-maytag-commercial') return 'equipment-compare';
  if (clean === '/privacy') return 'privacy';
  if (clean === '/tos' || clean === '/terms') return 'tos';
  if (clean === '/refund-policy') return 'refund-policy';
  if (clean === '/contact') return 'contact';
  if (clean === '/unsubscribe') return 'unsubscribe';
  if (extractSharedBovToken(pathname)) return 'shared-bov';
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
  if (
    clean === '/calculators' ||
    clean === '/simulator' ||
    clean === '/valuation' ||
    clean === '/valuation-calculator' ||
    clean === '/blog/laundromat-valuation-calculator' ||
    clean === '/laundromat-valuation-calculators'
  ) {
    return '/laundromat-valuation-calculator';
  }
  // Canonical marketplace URL is /marketplace (seoMetadata + sitemap); both the
  // /buyers alias and the legacy /buy-a-laundromat slug land there directly.
  if (clean === '/buyers' || clean === '/buy-a-laundromat') return '/marketplace';
  if (clean === '/sellers' || clean === '/sell') return '/sell-your-laundromat';
  if (clean === '/store') return '/superstore';
  if (clean === '/machinescanner' || clean === '/machine-value-scanner') return '/machine-scanner';
  if (clean === '/blog/laundromat-pricing-strategy-guide-2026') return '/pricing';
  if (clean === '/blog/15000-sq-ft-laundromat-startup-guide') return '/templates';
  if (clean === '/blog/maytag-commercial-vs-competitors-the-best-washer-in-texas') {
    return '/equipment/compare/speed-queen-vs-maytag-commercial';
  }
  if (clean === '/unity-laundry' || clean === '/unitylaundry') {
    return '/funding';
  }
  if (clean === '/utility-bill-auditor') return '/utility-bill-scanner';
  if (clean === '/operations') return '/store-command';
  if (clean === '/blogs') return '/blog';
  if (
    clean === '/sponsor' ||
    clean === '/sponsorships' ||
    clean === '/media-kit' ||
    clean === '/facebook-advertising'
  ) {
    return '/advertise';
  }
  return null;
}

export function isUnauthenticatedPublicRoute(route: PublicRouteId): boolean {
  return route !== 'broker';
}
