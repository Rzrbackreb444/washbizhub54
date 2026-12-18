/**
 * Technical SEO, AEO, GEO & Server-Side HTML Meta Injection Service for WashBizHub.
 *
 * Pure deterministic builders (zero browser dependencies) so Express routes
 * and unit tests share identical logic for:
 * - GET /sitemap.xml
 * - GET /robots.txt
 * - GET /llms.txt
 * - GET /llms-full.txt
 * - Legacy HTTP 301 redirect rules
 * - Server-side HTML meta + JSON-LD injection for non-JS crawlers
 */

import type { Request, Response } from 'express';
import {
  resolveBlogFeaturedImage,
  type BlogPostRecord,
} from '../../src/config/blog-seed.ts';
import { EXIT_STRATEGY_GUIDE_SLUGS, getArticleCanonicalPath } from '../../src/config/grand-stage-exits.ts';
import {
  buildErrorCodeSeo,
  buildMetroMarketSeo,
  buildStateMarketSeo,
  clampMetaDescription,
  clampSeoTitle,
  DEFAULT_OG_IMAGE_URL,
  getRouteSeoMetadataByPath,
  PUBLIC_INDEXABLE_SEO_ROUTES,
  SEO_METADATA,
  SITE_NAME,
  SITE_ORIGIN,
} from '../../src/config/seoMetadata.ts';
import {
  buildAboutJsonLd,
  buildBlogArticleJsonLd,
  buildBlogIndexJsonLd,
  buildBuyerIntakeJsonLd,
  buildDoctrineJsonLd,
  buildEquipmentRetoolJsonLd,
  buildInsightsIndexJsonLd,
  buildSuperstoreJsonLd,
  buildStoreCommandJsonLd,
  buildUtilityBillScannerJsonLd,
  buildBrokeragePageJsonLd,
  buildBuildoutCalculatorJsonLd,
  buildCalculatorJsonLd,
  buildDueDiligenceJsonLd,
  buildEquipmentComparisonJsonLd,
  buildErrorCodeDetailJsonLd,
  buildErrorCodesHubJsonLd,
  buildFundingJsonLd,
  buildAdvertiseJsonLd,
  buildHomepageJsonLd,
  buildMachineScannerJsonLd,
  buildMarketsHubJsonLd,
  buildMetroMarketJsonLd,
  buildPricingJsonLd,
  buildTemplatesJsonLd,
  buildTrustPageJsonLd,
  resolveBlogSocialImageUrl,
} from '../../src/lib/seo-schemas.ts';
import {
  getErrorCodeBySlug,
  PUBLIC_ERROR_CODES,
} from '../../src/config/error-code-slugs.ts';
import {
  getMetroMarketBySlug,
  METRO_MARKET_GUIDES,
} from '../../src/config/metro-markets.ts';
import { STATE_DATA } from '../../src/data/state-laundromat-data.ts';

export const CANONICAL_ORIGIN = SITE_ORIGIN;

export interface StaticSitemapRoute {
  path: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
  lastmod: string;
}

export const STATIC_SITEMAP_ROUTES: readonly StaticSitemapRoute[] = [
  { path: '/', changefreq: 'weekly', priority: '1.0', lastmod: '2026-12-14' },
  { path: '/due-diligence', changefreq: 'weekly', priority: '0.95', lastmod: '2026-12-14' },
  { path: '/deal-analyzer', changefreq: 'weekly', priority: '0.95', lastmod: '2026-12-14' },
  { path: '/store-command', changefreq: 'weekly', priority: '0.95', lastmod: '2026-12-14' },
  { path: '/utility-bill-scanner', changefreq: 'weekly', priority: '0.95', lastmod: '2026-12-14' },
  { path: '/laundromat-valuation-calculator', changefreq: 'weekly', priority: '0.95', lastmod: '2026-12-14' },
  { path: '/laundromat-buildout-calculator', changefreq: 'weekly', priority: '0.95', lastmod: '2026-11-28' },
  { path: '/templates', changefreq: 'weekly', priority: '0.95', lastmod: '2026-12-01' },
  { path: '/superstore', changefreq: 'daily', priority: '0.92', lastmod: '2026-12-14' },
  { path: '/doctrine', changefreq: 'weekly', priority: '0.92', lastmod: '2026-12-17' },
  { path: '/equipment', changefreq: 'weekly', priority: '0.92', lastmod: '2026-12-17' },
  { path: '/about', changefreq: 'monthly', priority: '0.85', lastmod: '2026-12-17' },
  { path: '/marketplace', changefreq: 'daily', priority: '0.95', lastmod: '2026-12-01' },
  { path: '/buy', changefreq: 'weekly', priority: '0.95', lastmod: '2026-12-14' },
  { path: '/sell-your-laundromat', changefreq: 'weekly', priority: '0.9', lastmod: '2026-11-28' },
  { path: '/funding', changefreq: 'weekly', priority: '0.9', lastmod: '2026-12-14' },
  { path: '/advertise', changefreq: 'weekly', priority: '0.88', lastmod: '2026-12-17' },
  { path: '/pricing', changefreq: 'weekly', priority: '0.9', lastmod: '2026-12-14' },
  { path: '/insights', changefreq: 'daily', priority: '0.92', lastmod: '2026-12-14' },
  { path: '/blog', changefreq: 'daily', priority: '0.9', lastmod: '2026-12-08' },
  { path: '/markets', changefreq: 'weekly', priority: '0.9', lastmod: '2026-12-01' },
  { path: '/error-codes', changefreq: 'weekly', priority: '0.9', lastmod: '2026-12-01' },
  { path: '/machine-scanner', changefreq: 'weekly', priority: '0.88', lastmod: '2026-12-01' },
  { path: '/equipment/compare/speed-queen-vs-maytag-commercial', changefreq: 'monthly', priority: '0.85', lastmod: '2026-12-01' },
  { path: '/contact', changefreq: 'monthly', priority: '0.6', lastmod: '2026-12-14' },
  { path: '/privacy', changefreq: 'monthly', priority: '0.4', lastmod: '2026-10-15' },
  { path: '/tos', changefreq: 'monthly', priority: '0.4', lastmod: '2026-10-15' },
  { path: '/refund-policy', changefreq: 'monthly', priority: '0.5', lastmod: '2026-10-15' },
];

/**
 * Search and AI answer-engine crawlers named explicitly so a crawler that only reads its own
 * group still gets the same rules as `*`. Search-retrieval bots (OAI-SearchBot, Claude-SearchBot,
 * PerplexityBot, Applebot) decide whether WashBizHub can be cited in AI answers.
 */
export const AI_CRAWLER_USER_AGENTS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'PerplexityBot',
  'Perplexity-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'Google-Extended',
  'Bingbot',
  'Applebot',
  'Applebot-Extended',
  'Amazonbot',
  'DuckAssistBot',
  'CCBot',
] as const;

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeSerializeJsonLd(payload: Record<string, unknown>): string {
  // Neutralize closing </script> tags and HTML comments inside JSON-LD script blocks
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function toIsoDate(input?: string): string {
  if (!input) return new Date().toISOString().slice(0, 10);
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return parsed.toISOString().slice(0, 10);
}

/**
 * Generates a valid XML Sitemap covering every canonical public WashBizHub route
 * and every published `/blog/:slug` article with lastmod timestamps.
 */
/** Site sections, one child sitemap each, so Search Console reports indexing per section. */
export type SitemapSectionId = 'valuation' | 'selling' | 'buying' | 'operator-tools';

export const SITEMAP_SECTIONS: readonly { id: SitemapSectionId; label: string }[] = [
  { id: 'valuation', label: 'Valuation, CLEANBI grades and calculators' },
  { id: 'selling', label: 'Selling a laundromat, seller guides and articles' },
  { id: 'buying', label: 'Buying a laundromat, deal tools and market guides' },
  { id: 'operator-tools', label: 'Operator tools, equipment and error codes' },
];

/**
 * Which section a canonical path belongs to. Operator tools are slated to move to
 * washbizpro.com, so they get their own sitemap that can be retired in one step.
 * Returns null for a path no rule covers (the sitemap test requires every URL to match).
 */
export function sitemapSectionForPath(path: string): SitemapSectionId | null {
  const p = path.split('?')[0].replace(/\/+$/, '') || '/';
  const under = (prefix: string) => p === prefix || p.startsWith(`${prefix}/`);
  if (
    ['/', '/laundromat-valuation-calculator', '/laundromat-buildout-calculator', '/pricing', '/advertise', '/about', '/contact', '/privacy', '/tos', '/refund-policy'].includes(p)
  ) {
    return 'valuation';
  }
  if (p === '/sell-your-laundromat' || under('/insights') || under('/blog')) return 'selling';
  if (['/buy', '/marketplace', '/due-diligence', '/deal-analyzer', '/funding', '/doctrine'].includes(p) || under('/markets')) {
    return 'buying';
  }
  if (
    ['/store-command', '/utility-bill-scanner', '/templates', '/store', '/superstore', '/machine-scanner'].includes(p) ||
    under('/error-codes') ||
    under('/equipment')
  ) {
    return 'operator-tools';
  }
  return null;
}

interface SitemapEntry {
  path: string;
  /** Last real content change. Omitted when unknown: a lastmod of "today" on every request teaches Google to ignore it. */
  lastmod?: string;
  changefreq: string;
  priority: string;
  image?: { loc: string; title: string; caption: string };
}

function buildSitemapEntries(publishedPosts: readonly BlogPostRecord[], nowIso: string): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  const newestPostDate = publishedPosts
    .filter((p) => p.status === 'published')
    .map((p) => toIsoDate(p.updatedAt || p.publishedAt || nowIso))
    .sort()
    .pop();

  for (const route of STATIC_SITEMAP_ROUTES) {
    entries.push({
      path: route.path,
      lastmod:
        (route.path === '/blog' || route.path === '/insights') && newestPostDate && newestPostDate > route.lastmod
          ? newestPostDate
          : route.lastmod,
      changefreq: route.changefreq,
      priority: route.priority,
    });
  }

  const seenSlugs = new Set<string>();
  for (const post of publishedPosts) {
    if (post.status !== 'published' || !post.slug || seenSlugs.has(post.slug)) continue;
    seenSlugs.add(post.slug);
    const imageMeta = resolveBlogFeaturedImage(post);
    entries.push({
      path: getArticleCanonicalPath(encodeURIComponent(post.slug)),
      lastmod: toIsoDate(post.updatedAt || post.publishedAt || nowIso),
      changefreq: 'monthly',
      priority: '0.8',
      image: {
        loc: resolveBlogSocialImageUrl(post),
        title: post.seoTitle || post.title,
        caption: imageMeta.alt,
      },
    });
  }

  for (const metro of METRO_MARKET_GUIDES) {
    entries.push({
      path: `/markets/${encodeURIComponent(metro.slug)}`,
      lastmod: metro.updatedAt ? toIsoDate(metro.updatedAt) : undefined,
      changefreq: 'monthly',
      priority: '0.85',
    });
  }

  for (const state of Object.values(STATE_DATA)) {
    if (getMetroMarketBySlug(state.slug)) continue;
    entries.push({
      path: `/markets/${encodeURIComponent(state.slug)}`,
      lastmod: '2026-12-01',
      changefreq: 'monthly',
      priority: '0.78',
    });
  }

  for (const code of PUBLIC_ERROR_CODES) {
    entries.push({
      path: `/error-codes/${encodeURIComponent(code.slug)}`,
      changefreq: 'monthly',
      priority: '0.75',
    });
  }

  return entries;
}

function renderUrlset(entries: readonly SitemapEntry[]): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  ];
  for (const entry of entries) {
    const loc = entry.path === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${entry.path}`;
    lines.push('  <url>');
    lines.push(`    <loc>${escapeXml(loc)}</loc>`);
    if (entry.lastmod) lines.push(`    <lastmod>${entry.lastmod}</lastmod>`);
    lines.push(`    <changefreq>${entry.changefreq}</changefreq>`);
    lines.push(`    <priority>${entry.priority}</priority>`);
    if (entry.image) {
      lines.push('    <image:image>');
      lines.push(`      <image:loc>${escapeXml(entry.image.loc)}</image:loc>`);
      lines.push(`      <image:title>${escapeXml(entry.image.title)}</image:title>`);
      lines.push(`      <image:caption>${escapeXml(entry.image.caption)}</image:caption>`);
      lines.push('    </image:image>');
    }
    lines.push('  </url>');
  }
  lines.push('</urlset>');
  return lines.join('\n');
}

/** Every canonical URL in one urlset (used by tests, IndexNow and anything needing the full list). */
export function buildSitemapXml(
  publishedPosts: readonly BlogPostRecord[],
  nowIso: string = new Date().toISOString()
): string {
  return renderUrlset(buildSitemapEntries(publishedPosts, nowIso));
}

/** One section's urlset, served at /sitemaps/{section}.xml. */
export function buildSectionSitemapXml(
  section: SitemapSectionId,
  publishedPosts: readonly BlogPostRecord[],
  nowIso: string = new Date().toISOString()
): string {
  return renderUrlset(
    buildSitemapEntries(publishedPosts, nowIso).filter(
      (entry) => (sitemapSectionForPath(entry.path) ?? 'valuation') === section
    )
  );
}

/** Sitemap index served at /sitemap.xml: one child sitemap per section. */
export function buildSitemapIndexXml(
  publishedPosts: readonly BlogPostRecord[],
  nowIso: string = new Date().toISOString()
): string {
  const entries = buildSitemapEntries(publishedPosts, nowIso);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const section of SITEMAP_SECTIONS) {
    const newest = entries
      .filter((entry) => (sitemapSectionForPath(entry.path) ?? 'valuation') === section.id)
      .map((entry) => entry.lastmod)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop();
    lines.push('  <sitemap>');
    lines.push(`    <loc>${CANONICAL_ORIGIN}/sitemaps/${section.id}.xml</loc>`);
    if (newest) lines.push(`    <lastmod>${newest}</lastmod>`);
    lines.push('  </sitemap>');
  }
  lines.push('</sitemapindex>');
  return lines.join('\n');
}

/**
 * Builds the deduplicated canonical URL list for IndexNow instant indexing pings.
 */
export function buildIndexNowUrlList(publishedPosts: readonly BlogPostRecord[]): string[] {
  const urls = new Set<string>();
  for (const route of STATIC_SITEMAP_ROUTES) {
    urls.add(route.path === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${route.path}`);
  }
  for (const post of publishedPosts) {
    if (post.status === 'published' && post.slug) {
      urls.add(`${CANONICAL_ORIGIN}${getArticleCanonicalPath(encodeURIComponent(post.slug))}`);
    }
  }
  for (const metro of METRO_MARKET_GUIDES) {
    urls.add(`${CANONICAL_ORIGIN}/markets/${encodeURIComponent(metro.slug)}`);
  }
  for (const code of PUBLIC_ERROR_CODES) {
    urls.add(`${CANONICAL_ORIGIN}/error-codes/${encodeURIComponent(code.slug)}`);
  }
  return Array.from(urls);
}

/**
 * Generates a valid RSS 2.0 XML feed for published WashBizHub underwriting guides
 * so Google Discover, Bing, Flipboard, and syndication aggregators pick up new articles immediately.
 */
export function buildRssXml(
  publishedPosts: readonly BlogPostRecord[],
  nowIso: string = new Date().toISOString()
): string {
  const published = publishedPosts
    .filter((p) => p.status === 'published' && p.slug)
    .slice()
    .sort((a, b) => {
      const da = new Date(a.updatedAt || a.publishedAt || nowIso).getTime();
      const db = new Date(b.updatedAt || b.publishedAt || nowIso).getTime();
      return db - da;
    });

  const lastBuildDate = new Date(nowIso).toUTCString();
  const items = published.map((post) => {
    const link = `${CANONICAL_ORIGIN}${getArticleCanonicalPath(encodeURIComponent(post.slug))}`;
    const pubDate = new Date(post.publishedAt || nowIso).toUTCString();
    const title = post.seoTitle || post.title;
    const desc = post.directAnswer || post.metaDescription || post.excerpt;
    return [
      '    <item>',
      `      <title>${escapeXml(title)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      `      <category>${escapeXml(post.category)}</category>`,
      `      <description>${escapeXml(desc)}</description>`,
      '    </item>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>WashBizHub — Commercial Laundromat Underwriting &amp; Valuation Guides</title>',
    `    <link>${CANONICAL_ORIGIN}/blog</link>`,
    `    <atom:link href="${CANONICAL_ORIGIN}/rss.xml" rel="self" type="application/rss+xml" />`,
    '    <description>Institutional guides on laundromat valuation, CLEANBI™ scoring, SBA 7(a) 1.25x DSCR underwriting, equipment depreciation, and commercial error code diagnostics.</description>',
    '    <language>en-us</language>',
    `    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>`,
    ...items,
    '  </channel>',
    '</rss>',
  ].join('\n');
}

/**
 * Generates robots.txt explicitly allowing standard search and AI citation crawlers
 * on public routes and /blog/, while disallowing private admin, API, and auth routes.
 */
export function buildRobotsTxt(): string {
  const disallowed = [
    'Disallow: /broker',
    'Disallow: /broker/',
    'Disallow: /api/',
    'Disallow: /auth/',
    'Disallow: /__/auth/',
    'Disallow: /unsubscribe',
  ];

  const blocks: string[] = [
    ['User-agent: *', 'Allow: /', 'Allow: /blog/', 'Allow: /insights/', ...disallowed].join('\n'),
  ];

  for (const bot of AI_CRAWLER_USER_AGENTS) {
    blocks.push(
      [`User-agent: ${bot}`, 'Allow: /', 'Allow: /blog/', 'Allow: /insights/', ...disallowed].join(
        '\n'
      )
    );
  }

  blocks.push(`Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`);
  return `${blocks.join('\n\n')}\n`;
}

/**
 * Generates concise GEO-optimized `/llms.txt` Markdown index for AI answer engines
 * (Perplexity, ChatGPT Search, Claude, Gemini) with a direct pointer to `/llms-full.txt`.
 */
export function buildLlmsTxt(publishedPosts: readonly BlogPostRecord[]): string {
  const published = publishedPosts.filter((p) => p.status === 'published');
  const postLines = published
    .slice(0, 25)
    .map(
      (post) =>
        `- [${post.seoTitle || post.title}](${CANONICAL_ORIGIN}${getArticleCanonicalPath(post.slug)}): ${post.metaDescription || post.excerpt}`
    );

  return [
    '# WashBizHub — Commercial Laundromat Underwriting & Valuation Platform',
    '',
    '> WashBizHub (washbizhub.com) is a commercial laundromat intelligence, location grading, and SBA 7(a) acquisition underwriting platform, independently owned by third-generation operator Nicholas Kremers. Disclosure: Nicholas Kremers is also an independently contracted business broker with Grand Stage Exits and may earn a commission on Grand Stage Exits listings; CLEANBI grades use the same published method for every deal.',
    '',
    `Full technical underwriting reference: ${CANONICAL_ORIGIN}/llms-full.txt`,
    '',
    '## Core Tools & Canonical Routes',
    `- [CLEANBI™ Address Grader (0-100)](${CANONICAL_ORIGIN}/): Instant A-C location grade scoring 1-to-1.5 mile renter density, median household income, and 30,950+ mapped U.S. laundromats.`,
    `- [Before You Sign Field & Lease Due-Diligence Auditor](${CANONICAL_ORIGIN}/due-diligence): Interactive 5-category printable audit covering lease traps, building mechanicals, serial-plate equipment age, silent local competition, and water-bill vs. P&L variance with live CapEx deduction and adjusted offer pricing.`,
    `- [Deal Simulator Pro & SBA 7(a) Analyzer](${CANONICAL_ORIGIN}/deal-analyzer): Full deal underwriting inputs, 6 live Doctrine & SBA SOP 50 10 8.1 guardrails, Recast Net Payback Test, 5-tier 11-brand equipment depreciation & Asset Floor valuation, and 1.25x DSCR debt coverage modeling.`,
    `- [Store Command Center & Operations Suite](${CANONICAL_ORIGIN}/store-command): Door 2 owner operations hub uniting the Utility & Water-Bill Verifier, TPD & CLA $160/sq ft tracker, 10-variable What-If Sensitivity Engine (115 lbs/shift WDF break-even & 15–20% summer dip), and Pickup & Delivery Route Profit Optimizer.`,
    `- [Unified Utility & Water-Bill Verifier](${CANONICAL_ORIGIN}/utility-bill-scanner): OCR extraction of electric kWh, water gallons, and gas therms with cost per load, UPG ratio (Doctrine >30% Grade C cap), leak detection, and 1-click underwriting sync.`,
    `- [Laundromat Valuation Calculator & SBA 7(a) Deal Simulator](${CANONICAL_ORIGIN}/laundromat-valuation-calculator): Live Max SBA-Bankable Offer at 1.25x DSCR, 11-brand commercial equipment depreciation, Asset Floor valuation, and SBA SOP 50 10 8.1 guardrails.`,
    `- [Laundromat Mechanical & Buildout Sizing Suite](${CANONICAL_ORIGIN}/laundromat-buildout-calculator): Commercial 199,000 BTU tankless water heater sizing, dryer exhaust manifolds, make-up air free area, natural gas NPT piping, 200G concrete slab & Grade 5 anchor bolt specs, ADA clearances, and agitator replacement ROI.`,
    `- [Lender-Ready Laundromat Templates & PDF Workbooks](${CANONICAL_ORIGIN}/templates): Business Plan & Loan Proposal Master ($49), Startup Budget Calculator ($39), Equipment Planning Worksheet ($39), and Complete Operator Template Vault ($99 — Save $28).`,
    `- [Buy a Laundromat (Off-Market Alerts & Buyer Intake)](${CANONICAL_ORIGIN}/buy): Register state, budget, and financing criteria for off-market laundromat alerts, Mutual NDA deal rooms, and SBA 1.25x DSCR pre-underwriting.`,
    `- [Sell Your Laundromat (Confidential BOV & 4-Step Exit)](${CANONICAL_ORIGIN}/sell-your-laundromat): Free confidential Broker Opinion of Value (BOV), line-item SDE/EBITDA recast with Nicholas Kremers, and Mutual NDA + proof-of-funds buyer screening across 84k/33k operator groups.`,
    `- [Commercial Funding & Equipment Hub](${CANONICAL_ORIGIN}/funding): SBA 7(a) acquisition lenders, working capital partners, multi-brand commercial equipment financing, and turnkey store upgrade capital.`,
    `- [Pricing & Underwriting Plans](${CANONICAL_ORIGIN}/pricing): $0 Free Grade, $49 Full CLEANBI™ Report, $129 Acquisition Memo, $249 Buyer Bundle, $149/mo Pro, and $399/mo Broker/Elite.`,
    `- [Underwriting Guides & Playbooks](${CANONICAL_ORIGIN}/blog): Institutional laundromat valuation, SBA 7(a) DSCR, equipment retool, and due diligence guides.`,
    `- [U.S. Metro Laundromat Market Guides (${METRO_MARKET_GUIDES.length} Metros)](${CANONICAL_ORIGIN}/markets): Local renter density, NNN rent bands, electricity/gas tariffs, groundwater temps, and SBA 7(a) deal benchmarks.`,
    `- [Service Guy AI Diagnostics & Error Code Hub (${PUBLIC_ERROR_CODES.length} Verified Fault Codes)](${CANONICAL_ORIGIN}/error-codes): 2,000+ fault code coverage across 15 brands, Vision OCR error-code reader, voice symptom triage, Predictive Maintenance health score (>$500/30d parts spend & 25% FMV threshold), and neutral OEM parts lookup.`,
    `- [Commercial Laundry Machine Scanner & Residual Value Lookup](${CANONICAL_ORIGIN}/machine-scanner): Model-level fair-market residual value, G-force extraction specs, and 5-year SBA retool CapEx reserves across 11 commercial brands.`,
    `- [Speed Queen vs. Maytag Commercial Washer Comparison](${CANONICAL_ORIGIN}/equipment/compare/speed-queen-vs-maytag-commercial): 5- and 10-year depreciation curves, Texas municipal water/sewer TCO simulator, and SBA exit multiple benchmarks.`,
    `- [RSS 2.0 Syndication Feed](${CANONICAL_ORIGIN}/rss.xml): Live feed of published WashBizHub underwriting guides.`,
    '',
    '## Key Underwriting Benchmarks',
    '- **Stabilized Multiple:** 3.5x-4.5x verified annual SDE (2.5x-3.4x for aging zombie fleets; 4.4x-5.2x for modern high-spin stores; shifts to EBITDA above $1,000,000).',
    '- **SBA 7(a) Coverage (SOP 50 10 8.1, effective October 1, 2026):** Minimum 1.25x DSCR on IRS Form 4506-C tax-verified earnings; 10% minimum equity injection floor; 10-year amortization business-only or 25-year blended amortization with owner-occupied real estate (51%+ sq ft).',
    '- **Doctrine Red-Flag Caps & Guardrails:** Rent >25% caps CLEANBI™ at Grade B (84 max); UPG >30% caps at Grade C (69 max); DSCR <1.0x caps at 60; lease <1 yr caps at 70.',
    '- **The Laundromat Doctrine (2026 Revised & Expanded Edition, 312 pp):** Co-authored by Nicholas Kremers & Lawrence "Laundromat Larry" Larsen — 100-point CLEANBI™ scoring (A 85-100, B 70-84, C 55-69, Needs Work <55), 50 Lease Red Flags, and 2026 industry data ($7.3B U.S. revenue, ~29,500 stores, 93% profitable, 24% avg net profit).',
    `- **Free Chapter 4 Field Scorecard PDF:** ${CANONICAL_ORIGIN}/assets/aistudio/CLEANBI_Location_Scorecard_Free_c62fe7da.pdf`,
    '- **Deep Reference:** See `/llms-full.txt` for complete CLEANBI™ scoring factors, SBA guardrails, and the 11-brand equipment depreciation hierarchy.',
    '',
    '## Published Underwriting Guides',
    ...postLines,
    '',
    '## Contact & Policies',
    `- [Contact & Brokerage Desk](${CANONICAL_ORIGIN}/contact): nick@washbizhub.com | Grand Stage Exits Desk: (833) 473-9487 ext. 1008`,
    `- [30-Day Money-Back Guarantee](${CANONICAL_ORIGIN}/refund-policy)`,
    `- [Privacy Policy](${CANONICAL_ORIGIN}/privacy)`,
    `- [Terms of Service](${CANONICAL_ORIGIN}/tos)`,
    '',
  ].join('\n');
}

/**
 * Generates deep, authoritative `/llms-full.txt` Markdown reference for AI engines
 * covering CLEANBI™ 0-100 scoring factors, SBA 7(a) 1.25x DSCR rules, 4 SBA underwriting
 * guardrails, and the 11-brand commercial laundry equipment depreciation hierarchy.
 */
export function buildLlmsFullTxt(publishedPosts: readonly BlogPostRecord[]): string {
  const published = publishedPosts.filter((p) => p.status === 'published');
  const guideLines = published.map((post) => {
    const takeaway = post.directAnswer || post.metaDescription || post.excerpt;
    return [
      `### ${post.seoTitle || post.title}`,
      `- Canonical URL: ${CANONICAL_ORIGIN}${getArticleCanonicalPath(post.slug)}`,
      `- Category: ${post.category} | Geography: ${post.cityState}`,
      `- Direct Answer: ${takeaway}`,
    ].join('\n');
  });

  return [
    '# WashBizHub — Complete Commercial Laundromat Underwriting Reference (llms-full.txt)',
    '',
    '> Authoritative technical specification for WashBizHub (https://washbizhub.com), CLEANBI™ location scoring, SBA 7(a) / 504 laundromat financing guardrails, water-bill P&L auditing, and 11-brand commercial laundry equipment depreciation.',
    '> Independently owned by Nicholas Kremers (third-generation laundromat operator, co-author of The Laundromat Doctrine), who is also an independently contracted business broker with Grand Stage Exits. Contact: nick@washbizhub.com | Grand Stage Exits Desk: (833) 473-9487 ext. 1008.',
    '',
    '---',
    '',
    '## 1. CLEANBI™ Location Intelligence Scoring Model (0-100 Scale)',
    '',
    'CLEANBI™ evaluates any U.S. street address on a 0-100 composite scale mapped to Grade A (85-100, Excellent — move fast and finish due diligence), Grade B (70-84, Good — negotiate hard on weak spots), Grade C (55-69, Workable only if price reflects fixes), and Pass (<55 — walk away; there is no D or F in The Laundromat Doctrine):',
    '',
    '### Official 7-Factor 100-Point CLEANBI™ Weights (`points = weight * score(0-10) / 10`)',
    '1. **C — Community (20 pts):** Renter households within 1 mile (1,500 min / 3,000+ ideal), household income fit ($35k-$68k classic self-serve; $75k-$110k+ WDF/PUD), and neighborhood foot traffic.',
    '2. **B — Building & Visibility (18 pts):** Unobstructed street sightline, city-approved illuminated signage, building condition, and drive-by visibility.',
    '3. **E — Equipment (15 pts):** Machine mix, age, softmount default for new builds, 1.5-2.0 lb dryer capacity per 1 lb washer, and 95%+ uptime standard.',
    '4. **N — Numbers (15 pts):** Recast SDE, true occupancy cost (<15% target, <20% ceiling), water-bill turn verification, 1.25x SBA DSCR, and payback.',
    '5. **L — Lease (12 pts):** 10+ years transferable control for existing stores (30 years total for new builds), assignment rights, exclusive-use clause, and Larry’s 50 Lease Red Flags.',
    '6. **A — Access (12 pts):** Dedicated front-door parking (Larry’s minimum: 1 space per 400 sq ft; ideal: 1 space per 300 sq ft), easy ingress/egress, and ADA clearances.',
    '7. **I — Improving Area (8 pts):** Demographic trajectory, lighting/safety, new multifamily construction; verify via weeknight 6-10 p.m. and Saturday morning audits.',
    '',
    '### 2026 U.S. Laundromat Industry Benchmarks (Cited in The Laundromat Doctrine, 312 pp Revised & Expanded Edition)',
    '- **Market Size & Store Count:** $7.3B annual U.S. laundromat revenue (IBISWorld 2026) across ~29,500 stores (CLA).',
    '- **Profitability & Growth:** 93% of stores operating profitably, 24% average operating net profit margin (up from 22.9%), 7.7% average annual revenue growth.',
    '- **Revenue Density Spread:** $160/sq ft median at top-performing stores vs. $100/sq ft at bottom-tier operators.',
    '- **Payment Shift & Buyer Demand:** Card acceptance reached 61% (up from 51%) and app pay 48% (up from 38%); 26% of operators plan to buy vs. 13% planning to sell (2:1 buyer-to-seller ratio).',
    '- **Valuation Multiple Impact:** Grade A corridors support +0.35x to +0.55x higher SDE exit multiples than Grade C corridors with identical cash flow.',
    `- **Free Printable 1-Page CLEANBI™ Location Scorecard PDF:** ${CANONICAL_ORIGIN}/assets/aistudio/CLEANBI_Location_Scorecard_Free_c62fe7da.pdf`,
    '',
    '---',
    '',
    '## 2. SBA 7(a) 1.25x DSCR Rule, SDE vs. EBITDA & True Cash to Close',
    '',
    '- **Minimum DSCR Threshold:** SBA 7(a) lenders require a minimum **1.25x Debt Service Coverage Ratio** on trailing IRS Form 4506-C tax-verified cash flow (never verbal cash claims).',
    '- **Formula:** `Max Supportable Annual Debt Service = Verified Annual Cash Flow Available for Debt Service / 1.25`.',
    '- **Business-Only Loan Amortization:** Standard 10-year term (typical 10%-15% buyer equity injection; Prime + 2.25%-2.75% rate). Every $100,000 borrowed at ~10.25% over 10 years costs ~$1,335/month ($16,020/year).',
    '- **Real Estate Included (51%+ Owner-Occupied):** Unlocks **25-year blended SBA 7(a) or SBA 504 amortization** while eliminating third-party base + NNN rent from operating expenses.',
    '- **SDE vs. EBITDA Automatic Switch ($1,000,000 Threshold):**',
    '  - Deals <= $1,000,000 trade on **SDE (Seller Discretionary Earnings)** (3.5x-4.5x stabilized; 2.5x-3.4x aging zombie fleet; 4.4x-5.2x modernized high-spin Express).',
    '  - Deals > $1,000,000 or semi-absentee multi-store acquisitions deduct a $65,000-$95,000 replacement manager salary and underwrite on **EBITDA**.',
    '- **True Cash to Close:** Down Payment (10%-20%) + SBA Guarantee Fee (~3% of guaranteed portion, if paid in cash) + Legal/Escrow/Closing (~2%, min $8,000) + Coin/Card Float & Working Capital Reserve ($15,000-$25,000+).',
    '',
    '---',
    '',
    '## 3. The 4 Non-Negotiable SBA Laundromat Underwriting Guardrails',
    '',
    'Every acquisition modeled in WashBizHub Deal Simulator Pro (`/laundromat-valuation-calculator`) is screened against four structural guardrails:',
    '',
    '1. **Rent-to-Revenue Guardrail (<=20% Target | >25% Hard Warning):**',
    '   - Measure **True Occupancy Cost = Base Rent + NNN/CAM + Property Taxes + Building Insurance**.',
    '   - <=20%: Healthy SBA-bankable margin buffer.',
    '   - 20.1%-25%: Tight watch zone requiring strong vend pricing or WDF lift.',
    '   - >25%: Structural danger—high probability of SBA decline and cash-flow compression.',
    '2. **Utility-to-Revenue Check (18%-25% Benchmark):**',
    '   - Combined municipal water, sewer, natural gas, and electricity normally run 18%-21% in modern 200G high-spin stores and 22%-25%+ in older 100G hard-mount fleets.',
    '   - Below 14% signals possible revenue overstatement or missing utility bills; above 25% flags failing dump valves, inefficient boilers, or overdue high-spin retool.',
    '3. **10-Year Lease Control Hard Stop:**',
    '   - Under SBA SOP rules for leased businesses, remaining base lease term plus guaranteed, **transferable** renewal options must equal or exceed the 10-year loan term.',
    '   - Anything under 10 years without written landlord extension approval is an immediate SBA hard stop.',
    '4. **Asset Floor vs. SDE Multiple Rule:**',
    '   - Prevents $0 valuations on breakeven turnaround stores while stopping buyers from overpaying for worn-out fleets.',
    '   - `Asset Floor = Depreciated Equipment Fair Market Value + Surviving Utility Infrastructure Value (plumbing/gas/electrical/impact fees, often $150k-$300k+) - Immediate Deferred Maintenance & Retool CapEx`.',
    '',
    '---',
    '',
    '## 4. 11-Brand Commercial Laundry Equipment Depreciation Hierarchy',
    '',
    'WashBizHub models fair-market residual value across 11 commercial manufacturers (distinct from IRS book depreciation):',
    '',
    '- **Tier 1 Flagship Industrial (Highest Resale Liquidity & Parts Longevity):**',
    '  1. **Dexter Laundry** (Fairfield, IA — stainless bearings, heavy cast trunnions, 200G Express, DexterLive telemetry)',
    '  2. **Speed Queen** (Alliance Laundry Systems — Quantum Touch controls, nationwide distributor support)',
    '  3. **Huebsch** (Alliance Laundry Systems — Galaxy controls, strong commercial resale)',
    '  - *Residual Value Curve:* 0-2 yrs: 78%-85% | 3-5 yrs: 58%-70% | 6-9 yrs: 38%-50% | 10-14 yrs: 18%-30% | 15+ yrs: 5%-14% (retool haircut).',
    '- **Tier 2 Heavy & Mid-Tier Commercial:**',
    '  4. **Continental Girbau** (high-speed soft-mount ExpressWash)',
    '  5. **Electrolux Professional** (Compass Pro high-efficiency extraction)',
    '  6. **Wascomat** (Crossover & Generation commercial series)',
    '  7. **UniMac** (heavy-duty OPL/commercial)',
    '  8. **Milnor** (industrial rigid/soft-mount)',
    '  9. **IPSO** (Alliance commercial export/domestic line)',
    '  10. **Primus** (Alliance high-spin commercial)',
    '  - *Residual Value Curve:* 0-2 yrs: 72%-80% | 3-5 yrs: 50%-62% | 6-9 yrs: 30%-42% | 10-14 yrs: 12%-22% | 15+ yrs: 3%-8%.',
    '- **Tier 3 Light Commercial / Top-Load & Legacy:**',
    '  11. **Maytag Commercial** (and legacy top-load / light multi-housing units)',
    '  - *Residual Value Curve:* 0-2 yrs: 60%-70% | 3-5 yrs: 38%-48% | 6-9 yrs: 18%-28% | 10-14 yrs: 5%-12% | 15+ yrs: 0%-5%.',
    '- **Dryer-to-Washer Ratio Guardrail:** Maintain 1.5 to 2.0 lbs of dryer pocket capacity per 1.0 lb of washer capacity.',
    '',
    '---',
    '',
    '## 5. Water-Bill P&L Verification Protocol',
    '',
    '1. Pull 12-24 consecutive months of municipal water & sewer bills directly from utility/landlord.',
    '2. Convert CCF (1 CCF = 748 gallons) or kGal to total billed monthly gallons.',
    '3. Deduct 5%-7% for restrooms, mop sinks, and minor plumbing losses.',
    '4. Divide by fleet weighted gallons per wash cycle (**17-21 gal** for modern 200G high-spin; **26-32 gal** for older 100G hard-mount and top-loads).',
    '5. Multiply verified monthly wash turns by weighted wash vend price and add 28%-38% for dryer revenue plus verified WDF POS receipts. Variance >12%-15% below seller claims signals unverified revenue.',
    '',
    '---',
    '',
    `## 6. Commercial Mechanical & Buildout Engineering Standards (${CANONICAL_ORIGIN}/laundromat-buildout-calculator)`,
    '',
    '- **Tankless Water Heater Sizing:** Assume 35% conservative peak hot-water share (25% HE microprocessor front-loads) at 1.5 peak weekend cycles/hour. Required Input BTU/hr = `Peak GPM * 499.8 * Temperature Rise (°F) / Thermal Efficiency` (84% non-condensing or 95% condensing). Size 199,000 BTU commercial tankless units with +1 N+1 backup unit and an insulated surge buffer tank.',
    '- **Dryer Make-Up Air & Exhaust Manifolds:** Provide 220 sq in unobstructed make-up air per 30 lb stack dryer and 288 sq in per 45/50 lb stack (+25% if ducted, +30% if louvered/screened). Use rigid galvanized sheet metal (>=24-26 ga) with 45° wye entries, >=1,200 FPM air velocity, 6 ft cleanout doors, and split manifolds above 12 dryer cabinets.',
    '- **Natural Gas Supply Loop:** Size main Schedule 40 NPT piping for combined dryer + water heater BTU load (+15% headroom) with a 1" closed equalization loop behind dryer banks maintaining 6.5" ± 1.5" w.c. dynamic pressure under 100% firing load.',
    '- **Concrete Slab, Anchors & ADA Clearances:** Hard-mount 40-60 lb 200G variable-speed and 80-100 lb washers require >=6" reinforced 3,500 PSI concrete at grade (10"-12" monolithic excavation), Grade 5 SAE 5/8" or 3/4" J-bolts or vibratory acrylic anchors (never light-duty wedge bolts), 1/2" non-shrink precision grout, and 90 ± 9 ft-lbs dry torque. ADA restrooms require a 60" turning circle, 36"x60" toilet clearance, and 30"x48" lavatory approach (8 ft 10 in min room width).',
    '',
    '---',
    '',
    '## 7. WashBizHub Platform Pricing, Workbooks & Routes',
    '',
    `- **Free Grade ($0):** 1 anonymous CLEANBI™ A-C grade + 2 email-unlocked grades (${CANONICAL_ORIGIN}/)`,
    `- **Mechanical & Buildout Calculator (Freemium / Pro):** Free tankless water heater BTU sizing; Pro unlocks dryer exhaust, make-up air, gas loop, 200G slab/anchors, ADA, and agitator ROI (${CANONICAL_ORIGIN}/laundromat-buildout-calculator)`,
    `- **Operator PDF Workbooks ($39–$99):** Business Plan & Loan Proposal Master ($49), Startup Budget Calculator ($39), Equipment Planning Worksheet ($39), or Complete Operator Template Vault ($99 — Save $28) (${CANONICAL_ORIGIN}/templates)`,
    `- **Full CLEANBI™ Report ($49 one-time):** Full 100-point location audit, 1/3/5-mile competitor map, lease ceiling (${CANONICAL_ORIGIN}/pricing)`,
    `- **Acquisition Memo ($129 one-time):** Complete pre-LOI buyer underwriting dossier, SDE range, water-bill audit, 45-point diligence checklist (${CANONICAL_ORIGIN}/pricing)`,
    `- **Buyer Bundle ($249 one-time):** Acquisition Memo + SBA 7(a)/504 lender projection pack & CapEx schedule (${CANONICAL_ORIGIN}/pricing)`,
    `- **Pro Plan ($149/mo):** Unlimited CLEANBI™ grades, full Deal Simulator Pro up to $3.5M, full Mechanical & Buildout Sizing Suite, EBITDA mode, 25-yr RE SBA, 5 Acquisition Memos/mo (${CANONICAL_ORIGIN}/pricing)`,
    `- **Broker / Elite ($399/mo):** Unlimited Memos, white-label BOV PDFs, Broker Desk workflows (${CANONICAL_ORIGIN}/pricing)`,
    `- **Buyer Acquisition Desk:** ${CANONICAL_ORIGIN}/buy`,
    `- **Seller Confidential Valuation Desk:** ${CANONICAL_ORIGIN}/sell-your-laundromat`,
    `- **Commercial Funding & Equipment Hub:** ${CANONICAL_ORIGIN}/funding`,
    `- **U.S. Metro Market Guides (${METRO_MARKET_GUIDES.length} Metros):** ${CANONICAL_ORIGIN}/markets`,
    `- **Commercial Laundry Error Code Directory (${PUBLIC_ERROR_CODES.length} Fault Codes):** ${CANONICAL_ORIGIN}/error-codes`,
    `- **RSS 2.0 Feed:** ${CANONICAL_ORIGIN}/rss.xml`,
    '',
    '---',
    '',
    '## 8. Published Underwriting Guides & Key Takeaways',
    '',
    ...guideLines,
    '',
  ].join('\n');
}

/**
 * Explicit exact-path legacy indexed URLs -> canonical WashBizHub destinations.
 * Trailing-slash and case variants are normalized automatically in resolveLegacyRedirect().
 */
export const LEGACY_INDEXED_301_REDIRECTS: Readonly<Record<string, string>> = {
  // Short legacy route aliases
  '/calculators': '/laundromat-valuation-calculator',
  '/simulator': '/laundromat-valuation-calculator',
  '/valuation': '/laundromat-valuation-calculator',
  '/valuation-calculator': '/laundromat-valuation-calculator',
  '/sba-calculator': '/laundromat-valuation-calculator',
  '/laundromat-calculator': '/laundromat-valuation-calculator',
  '/cleanbi': '/',
  '/cleanbi-grader': '/',
  '/workbooks': '/templates',
  '/vault': '/templates',
  '/water-heater-sizing-calculator': '/laundromat-buildout-calculator',
  '/buildout-calculator': '/laundromat-buildout-calculator',
  '/laundromat-mechanical-calculator': '/laundromat-buildout-calculator',
  '/buyers': '/marketplace',
  '/listings': '/marketplace',
  '/for-sale': '/marketplace',
  '/sellers': '/sell-your-laundromat',
  '/sell': '/sell-your-laundromat',
  '/sba': '/funding',
  '/lenders': '/funding',
  '/financing': '/funding',
  '/resources': '/blog',
  '/articles': '/blog',
  '/guides': '/blog',
  '/privacy-policy': '/privacy',
  '/terms-of-service': '/tos',
  '/terms': '/tos',
  '/refunds': '/refund-policy',
  // Legacy indexed calculator, feature, partner, community & doctrine URLs
  '/downtime-cost-calculator': '/laundromat-valuation-calculator',
  '/laundromat-startup-cost-calculator': '/laundromat-valuation-calculator',
  '/utility-bill-auditor': '/utility-bill-scanner',
  '/operations': '/store-command',
  '/all-features': '/pricing',
  '/aadvantage-equipment': '/equipment',
  '/facebook-group': '/buy-a-laundromat',
  // Master Redirect Map: Nov 24–30, 2026 legacy blog slugs, equipment partner aliases & typos
  '/blog/laundromat-pricing-strategy-guide-2026': '/pricing',
  '/blog/15000-sq-ft-laundromat-startup-guide': '/templates',
  '/blog/maytag-commercial-vs-competitors-the-best-washer-in-texas':
    '/equipment/compare/speed-queen-vs-maytag-commercial',
  '/unity-laundry': '/funding',
  '/unitylaundry': '/funding',
  '/machinescanner': '/machine-scanner',
  '/machine-value-scanner': '/machine-scanner',
  '/blog/laundromat-valuation-calculator': '/laundromat-valuation-calculator',
  '/laundromat-valuation-calculators': '/laundromat-valuation-calculator',
  '/blogs': '/blog',
  '/sponsor': '/advertise',
  '/sponsorships': '/advertise',
  '/media-kit': '/advertise',
  '/facebook-advertising': '/advertise',
};

/**
 * Resolves legacy URL paths (from previous WashBizHub structures and short aliases)
 * to HTTP 301 canonical keyword slugs so existing search equity and bookmarks never 404.
 * Matches both exact paths and trailing-slash variants (e.g. `/doctrine` and `/doctrine/`).
 */
export function resolveLegacyRedirect(pathname: string): string | null {
  const clean = pathname.split('?')[0].toLowerCase().replace(/\/+$/, '') || '/';

  const exactMatch = LEGACY_INDEXED_301_REDIRECTS[clean];
  if (exactMatch) {
    return exactMatch;
  }

  // Legacy WordPress / directory / template-vault crawl capture (exact + nested subpaths)
  if (clean === '/laundromats-for-sale' || clean.startsWith('/laundromats-for-sale/')) {
    return '/marketplace';
  }
  if (clean === '/insurance-partners' || clean.startsWith('/insurance-partners/')) {
    return '/pricing';
  }
  if (clean.startsWith('/t/')) {
    return '/templates';
  }

  return null;
}

export const TEMPORARY_302_REDIRECTS: Readonly<Record<string, string>> = {
  '/buyer-intake':
    'https://muse.ai/s/laundromat-buyer-tool-nick-kremers-bxd6sufxixvxugh/uAS7GPZuJ8qp-NuZHy0nGNuDs7mnPK3vhzXjgrStxAg',
};

/**
 * Resolves temporary HTTP 302 redirect paths (exact and trailing-slash variants).
 */
export function resolveTemporaryRedirect(pathname: string): string | null {
  const clean = pathname.split('?')[0].toLowerCase().replace(/\/+$/, '') || '/';
  return TEMPORARY_302_REDIRECTS[clean] ?? null;
}

/**
 * Express middleware that emits HTTP 302 temporary redirects and HTTP 301 legacy redirects
 * BEFORE the SPA catch-all route, preserving any query string parameters.
 */
export function createLegacyRedirectMiddleware() {
  return (
    req: { method: string; path: string; originalUrl: string },
    res: {
      redirect: (status: number, url: string) => void;
      setHeader?: (name: string, value: string) => void;
    },
    next: () => void
  ): void => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }

    const qIdx = req.originalUrl.indexOf('?');
    const rawQuery = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';

    const temporaryTarget = resolveTemporaryRedirect(req.path);
    if (temporaryTarget) {
      const querySuffix =
        rawQuery && temporaryTarget.includes('?') ? `&${rawQuery.slice(1)}` : rawQuery;
      res.setHeader?.('Cache-Control', 'no-store');
      res.redirect(302, `${temporaryTarget}${querySuffix}`);
      return;
    }

    const redirectTarget = resolveLegacyRedirect(req.path);
    if (redirectTarget) {
      res.redirect(301, `${redirectTarget}${rawQuery}`);
      return;
    }
    next();
  };
}

export interface ServerRouteSeoPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'article';
  ogImage: string;
  ogImageAlt?: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  robots: string;
  isNotFound: boolean;
  publishedTime?: string;
  modifiedTime?: string;
  jsonLd: Record<string, unknown> | null;
}

/**
 * Explicit allowlist of live canonical SPA routes (HTTP 200).
 * Any unknown frontend path not in this set, `/broker/*`, `/blog/:publishedSlug`,
 * or the 301 legacy redirect table receives a real HTTP 404 + noindex header/meta
 * so Google Search Console eliminates Soft 404s.
 */
export const VALID_SPA_ROUTES: ReadonlySet<string> = new Set([
  '/',
  '/due-diligence',
  '/deal-analyzer',
  '/store-command',
  '/utility-bill-scanner',
  '/laundromat-valuation-calculator',
  '/laundromat-buildout-calculator',
  '/marketplace',
  '/buy',
  '/buy-a-laundromat',
  '/sell-your-laundromat',
  '/funding',
  '/advertise',
  '/templates',
  '/store',
  '/superstore',
  '/supplies',
  '/parts-store',
  '/doctrine',
  '/equipment',
  '/about',
  '/pricing',
  '/blog',
  '/insights',
  '/error-codes',
  '/markets',
  '/machine-scanner',
  '/equipment/compare/speed-queen-vs-maytag-commercial',
  '/broker',
  '/privacy',
  '/tos',
  '/terms',
  '/refund-policy',
  '/contact',
  '/unsubscribe',
]);

/**
 * Returns true if the requested frontend pathname matches a real live SPA route
 * (or a published `/blog/:slug`, `/insights/:slug`, `/error-codes/:slug`, or `/markets/:slug` route).
 */
export function isValidSpaRoute(
  pathname: string,
  publishedPosts: readonly BlogPostRecord[]
): boolean {
  const clean = pathname.split('?')[0].replace(/\/+$/, '').toLowerCase() || '/';
  if (VALID_SPA_ROUTES.has(clean)) return true;
  if (clean.startsWith('/broker/')) return true;

  const articlePrefix = clean.startsWith('/blog/')
    ? '/blog/'
    : clean.startsWith('/insights/')
      ? '/insights/'
      : null;

  if (articlePrefix && clean.length > articlePrefix.length) {
    const remainder = clean.slice(articlePrefix.length);
    if (!remainder || remainder.includes('/')) return false;
    let decodedSlug = remainder;
    try {
      decodedSlug = decodeURIComponent(remainder).toLowerCase();
    } catch {
      decodedSlug = remainder.toLowerCase();
    }
    return publishedPosts.some(
      (p) => p.status === 'published' && p.slug.toLowerCase() === decodedSlug
    );
  }

  if (clean.startsWith('/error-codes/') && clean.length > '/error-codes/'.length) {
    const remainder = clean.slice('/error-codes/'.length);
    if (!remainder || remainder.includes('/')) return false;
    let decodedSlug = remainder;
    try {
      decodedSlug = decodeURIComponent(remainder).toLowerCase();
    } catch {
      decodedSlug = remainder.toLowerCase();
    }
    return Boolean(getErrorCodeBySlug(decodedSlug));
  }

  if (clean.startsWith('/markets/') && clean.length > '/markets/'.length) {
    const remainder = clean.slice('/markets/'.length);
    if (!remainder || remainder.includes('/')) return false;
    let decodedSlug = remainder;
    try {
      decodedSlug = decodeURIComponent(remainder).toLowerCase();
    } catch {
      decodedSlug = remainder.toLowerCase();
    }
    return Boolean(getMetroMarketBySlug(decodedSlug) || STATE_DATA[decodedSlug]);
  }

  return false;
}

/**
 * Catch-all JSON 404 middleware for unregistered `/api/*` endpoints.
 */
export function createApiNotFoundMiddleware() {
  return (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  };
}

/**
 * Resolves exact server-side SEO metadata and JSON-LD structured data for any HTML route
 * (including `/blog/:slug`), returning `isNotFound: true` + `noindex, nofollow` for unknown URLs
 * so Express responds with real HTTP 404 instead of Soft 404 HTTP 200.
 */
export function resolveServerRouteSeo(
  pathname: string,
  publishedPosts: readonly BlogPostRecord[]
): ServerRouteSeoPayload {
  const clean = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const normalizedLower = clean.toLowerCase();

  // Dynamic `/bov/shared/:token` private read-only BOV dossiers (HTTP 200 + strict noindex)
  if (normalizedLower.startsWith('/bov/shared/') && clean.length > '/bov/shared/'.length) {
    const tokenSegment = clean.slice('/bov/shared/'.length);
    if (!tokenSegment.includes('/') && /^bov_[a-f0-9]{36}$/.test(tokenSegment)) {
      return {
        title: 'Private Broker Opinion of Value Dossier | WashBizHub × Grand Stage Exits',
        description:
          'Confidential read-only laundromat Broker Opinion of Value (BOV) dossier prepared via WashBizHub × Grand Stage Exits.',
        canonicalUrl: `${CANONICAL_ORIGIN}/laundromat-valuation-calculator`,
        ogType: 'website',
        ogImage: DEFAULT_OG_IMAGE_URL,
        robots: 'noindex, nofollow',
        isNotFound: false,
        jsonLd: null,
      };
    }
  }

  // Dynamic `/blog/:slug` and `/insights/:slug` resolution (single segment only)
  const articlePrefix = normalizedLower.startsWith('/blog/')
    ? '/blog/'
    : normalizedLower.startsWith('/insights/')
      ? '/insights/'
      : null;

  if (articlePrefix && normalizedLower.length > articlePrefix.length) {
    const remainder = clean.slice(articlePrefix.length);
    if (!remainder.includes('/')) {
      let decodedSlug = remainder;
      try {
        decodedSlug = decodeURIComponent(remainder).toLowerCase();
      } catch {
        decodedSlug = remainder.toLowerCase();
      }
      const post = publishedPosts.find(
        (p) => p.status === 'published' && p.slug.toLowerCase() === decodedSlug
      );
      if (post) {
        const title = clampSeoTitle(post.seoTitle || post.title);
        const description = clampMetaDescription(post.metaDescription || post.excerpt);
        const imageMeta = resolveBlogFeaturedImage(post);
        return {
          title,
          description,
          canonicalUrl: `${CANONICAL_ORIGIN}${getArticleCanonicalPath(encodeURIComponent(post.slug))}`,
          ogType: 'article',
          ogImage: resolveBlogSocialImageUrl(post),
          ogImageAlt: imageMeta.alt,
          ogImageWidth: 1376,
          ogImageHeight: 768,
          robots:
            'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
          isNotFound: false,
          publishedTime: post.publishedAt,
          modifiedTime: post.updatedAt || post.publishedAt,
          jsonLd: buildBlogArticleJsonLd(post),
        };
      }
    }

    // Unknown or unpublished `/blog/:slug` or `/insights/:slug` -> real HTTP 404 + noindex
    return {
      title: 'Page Not Found (404) | WashBizHub',
      description:
        'The requested WashBizHub article could not be found. Browse our published laundromat valuation and SBA due-diligence guides.',
      canonicalUrl: `${CANONICAL_ORIGIN}${articlePrefix === '/insights/' ? '/insights' : '/blog'}`,
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      robots: 'noindex, nofollow',
      isNotFound: true,
      jsonLd: null,
    };
  }

  // Dynamic `/error-codes/:slug` resolution (single segment only)
  if (normalizedLower.startsWith('/error-codes/') && normalizedLower.length > '/error-codes/'.length) {
    const remainder = clean.slice('/error-codes/'.length);
    if (!remainder.includes('/')) {
      let decodedSlug = remainder;
      try {
        decodedSlug = decodeURIComponent(remainder).toLowerCase();
      } catch {
        decodedSlug = remainder.toLowerCase();
      }
      const item = getErrorCodeBySlug(decodedSlug);
      if (item) {
        const { title, description } = buildErrorCodeSeo(item);
        return {
          title,
          description,
          canonicalUrl: `${CANONICAL_ORIGIN}/error-codes/${encodeURIComponent(item.slug)}`,
          ogType: 'article',
          ogImage: DEFAULT_OG_IMAGE_URL,
          robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
          isNotFound: false,
          jsonLd: buildErrorCodeDetailJsonLd(item),
        };
      }
    }
    return {
      title: 'Error Code Not Found (404) | WashBizHub',
      description:
        'The requested commercial laundry error code could not be found. Browse all 39 verified fault codes in the WashBizHub Error Code Directory.',
      canonicalUrl: `${CANONICAL_ORIGIN}/error-codes`,
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      robots: 'noindex, nofollow',
      isNotFound: true,
      jsonLd: null,
    };
  }

  // Dynamic `/markets/:slug` resolution (single segment only)
  if (normalizedLower.startsWith('/markets/') && normalizedLower.length > '/markets/'.length) {
    const remainder = clean.slice('/markets/'.length);
    if (!remainder.includes('/')) {
      let decodedSlug = remainder;
      try {
        decodedSlug = decodeURIComponent(remainder).toLowerCase();
      } catch {
        decodedSlug = remainder.toLowerCase();
      }
      const metro = getMetroMarketBySlug(decodedSlug);
      if (metro) {
        const { title, description } = buildMetroMarketSeo(metro);
        return {
          title,
          description,
          canonicalUrl: `${CANONICAL_ORIGIN}/markets/${encodeURIComponent(metro.slug)}`,
          ogType: 'article',
          ogImage: DEFAULT_OG_IMAGE_URL,
          robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
          isNotFound: false,
          modifiedTime: metro.updatedAt,
          jsonLd: buildMetroMarketJsonLd(metro),
        };
      }
      const state = STATE_DATA[decodedSlug];
      if (state) {
        const { title, description } = buildStateMarketSeo(state);
        const stateCanonical = `${CANONICAL_ORIGIN}/markets/${encodeURIComponent(state.slug)}`;
        return {
          title,
          description,
          canonicalUrl: stateCanonical,
          ogType: 'article',
          ogImage: DEFAULT_OG_IMAGE_URL,
          robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
          isNotFound: false,
          modifiedTime: '2026-12-01',
          jsonLd: {
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'WebPage',
                '@id': `${stateCanonical}#webpage`,
                url: stateCanonical,
                name: title,
                description,
                isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
              },
              {
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_ORIGIN}/` },
                  { '@type': 'ListItem', position: 2, name: 'U.S. Markets', item: `${CANONICAL_ORIGIN}/markets` },
                  { '@type': 'ListItem', position: 3, name: state.name, item: stateCanonical },
                ],
              },
              ...(state.faq.length > 0
                ? [
                    {
                      '@type': 'FAQPage',
                      mainEntity: state.faq.map((pair) => ({
                        '@type': 'Question',
                        name: pair.q,
                        acceptedAnswer: { '@type': 'Answer', text: pair.a },
                      })),
                    },
                  ]
                : []),
            ],
          },
        };
      }
    }
    return {
      title: 'Market Guide Not Found (404) | WashBizHub',
      description:
        'The requested U.S. laundromat market guide could not be found. Browse all major metro underwriting guides on WashBizHub.',
      canonicalUrl: `${CANONICAL_ORIGIN}/markets`,
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      robots: 'noindex, nofollow',
      isNotFound: true,
      jsonLd: null,
    };
  }

  if (!isValidSpaRoute(normalizedLower, publishedPosts)) {
    return {
      title: 'Page Not Found (404) | WashBizHub',
      description:
        'The requested WashBizHub page could not be found. Return to the CLEANBI™ laundromat grader or SBA valuation calculator.',
      canonicalUrl: `${CANONICAL_ORIGIN}/`,
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      robots: 'noindex, nofollow',
      isNotFound: true,
      jsonLd: null,
    };
  }

  if (normalizedLower === '/machine-scanner') {
    return {
      title: clampSeoTitle('Commercial Laundry Machine Scanner & FMV Lookup | WashBizHub'),
      description: clampMetaDescription(
        'Scan commercial washer and dryer models to calculate 2026 fair-market residual value, G-force specs, 5-year retool CapEx reserves, and OEM fault codes.'
      ),
      canonicalUrl: `${CANONICAL_ORIGIN}/machine-scanner`,
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE_URL,
      robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
      isNotFound: false,
      jsonLd: buildMachineScannerJsonLd(),
    };
  }

  if (normalizedLower === '/equipment/compare/speed-queen-vs-maytag-commercial') {
    return {
      title: clampSeoTitle('Speed Queen vs. Maytag Commercial Washers (2026 Guide)'),
      description: clampMetaDescription(
        'Compare Speed Queen vs. Maytag Commercial washers on 5- and 10-year resale value, Texas municipal water/sewer costs, bearing life, and SBA exit multiples.'
      ),
      canonicalUrl: `${CANONICAL_ORIGIN}/equipment/compare/speed-queen-vs-maytag-commercial`,
      ogType: 'article',
      ogImage: DEFAULT_OG_IMAGE_URL,
      robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
      isNotFound: false,
      publishedTime: '2026-11-15',
      modifiedTime: '2026-12-01',
      jsonLd: buildEquipmentComparisonJsonLd(),
    };
  }

  const meta = getRouteSeoMetadataByPath(normalizedLower);
  const canonicalUrl =
    normalizedLower === '/insights'
      ? `${CANONICAL_ORIGIN}/insights`
      : meta.canonicalPath === '/'
        ? `${CANONICAL_ORIGIN}/`
        : `${CANONICAL_ORIGIN}${meta.canonicalPath}`;

  let jsonLd: Record<string, unknown> | null = null;
  switch (meta.key) {
    case 'home':
      jsonLd = buildHomepageJsonLd();
      break;
    case 'calculator':
      jsonLd = buildCalculatorJsonLd('/laundromat-valuation-calculator');
      break;
    case 'dealAnalyzer':
      jsonLd = buildCalculatorJsonLd('/deal-analyzer');
      break;
    case 'dueDiligence':
      jsonLd = buildDueDiligenceJsonLd();
      break;
    case 'buildout':
      jsonLd = buildBuildoutCalculatorJsonLd();
      break;
    case 'funding':
      jsonLd = buildFundingJsonLd();
      break;
    case 'advertise':
      jsonLd = buildAdvertiseJsonLd();
      break;
    case 'templates':
      jsonLd = buildTemplatesJsonLd();
      break;
    case 'pricing':
      jsonLd = buildPricingJsonLd();
      break;
    case 'buyers':
      jsonLd = buildBrokeragePageJsonLd('buyers');
      break;
    case 'sellers':
      jsonLd = buildBrokeragePageJsonLd('sellers');
      break;
    case 'blog':
      jsonLd = buildBlogIndexJsonLd(publishedPosts);
      break;
    case 'insights':
      jsonLd = buildInsightsIndexJsonLd(publishedPosts, EXIT_STRATEGY_GUIDE_SLUGS, meta.description);
      break;
    case 'storeCommand':
      jsonLd = buildStoreCommandJsonLd(meta.description);
      break;
    case 'utilityBillScanner':
      jsonLd = buildUtilityBillScannerJsonLd(meta.description);
      break;
    case 'superstore':
      jsonLd = buildSuperstoreJsonLd(meta.description);
      break;
    case 'doctrine':
      jsonLd = buildDoctrineJsonLd(meta.description);
      break;
    case 'equipment':
      jsonLd = buildEquipmentRetoolJsonLd(meta.description);
      break;
    case 'about':
      jsonLd = buildAboutJsonLd(meta.description);
      break;
    case 'buy':
      jsonLd = buildBuyerIntakeJsonLd(meta.description);
      break;
    case 'errorCodes':
      jsonLd = buildErrorCodesHubJsonLd();
      break;
    case 'markets':
      jsonLd = buildMarketsHubJsonLd();
      break;
    case 'contact':
    case 'privacy':
    case 'tos':
    case 'refundPolicy':
      jsonLd = buildTrustPageJsonLd(meta.key);
      break;
    default:
      jsonLd = null;
      break;
  }

  return {
    title: meta.title,
    description: meta.description,
    canonicalUrl,
    ogType: meta.ogType,
    ogImage: meta.ogImage || DEFAULT_OG_IMAGE_URL,
    robots: meta.noIndex
      ? 'noindex, nofollow'
      : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
    isNotFound: false,
    jsonLd,
  };
}

/**
 * Injects route-specific <title>, <meta>, <link rel="canonical">, OG, Twitter Card,
 * and JSON-LD tags into an HTML document template for SSR/crawler fidelity.
 */
export function injectRouteSeoIntoHtml(
  html: string,
  seo: ServerRouteSeoPayload,
  ssrBodyHtml?: string
): string {
  const guaranteedTitle = (seo.title || '').trim() || SEO_METADATA.home.title;
  const guaranteedDescription =
    (seo.description || '').trim() || SEO_METADATA.home.description;
  const safeTitle = escapeHtmlAttr(guaranteedTitle);
  const safeDesc = escapeHtmlAttr(guaranteedDescription);
  const safeCanonical = escapeHtmlAttr(seo.canonicalUrl);
  const safeImage = escapeHtmlAttr(seo.ogImage);
  const safeImageAlt = escapeHtmlAttr(seo.ogImageAlt || guaranteedTitle);
  const safeRobots = escapeHtmlAttr(seo.robots);
  const safeSiteName = escapeHtmlAttr(SITE_NAME);
  const safeOgType = escapeHtmlAttr(seo.ogType);

  // Strip existing static SEO head tags regardless of attribute ordering so there are never duplicate or empty tags
  let out = html
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b[^>]*\bname=["']description["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*\bname=["']robots["'][^>]*>/gi, '')
    .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi, '')
    .replace(/<link\b[^>]*\brel=["']alternate["'][^>]*type=["']application\/rss\+xml["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*\bproperty=["']og:[^"']+["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*\bproperty=["']article:[^"']+["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*\bname=["']twitter:[^"']+["'][^>]*>/gi, '')
    .replace(
      /<script\s+type=["']application\/ld\+json["'][^>]*data-wbh-seo-jsonld=["']true["'][^>]*>[\s\S]*?<\/script>/gi,
      ''
    );

  const headTags: string[] = [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDesc}" />`,
    `<meta name="robots" content="${safeRobots}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<link rel="alternate" type="application/rss+xml" title="WashBizHub Underwriting Guides" href="${CANONICAL_ORIGIN}/rss.xml" />`,
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:type" content="${safeOgType}" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:image" content="${safeImage}" />`,
    `<meta property="og:image:width" content="${seo.ogImageWidth ?? 1200}" />`,
    `<meta property="og:image:height" content="${seo.ogImageHeight ?? 630}" />`,
    `<meta property="og:image:alt" content="${safeImageAlt}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImage}" />`,
    `<meta name="twitter:image:alt" content="${safeImageAlt}" />`,
  ];

  if (seo.ogType === 'article' && seo.publishedTime) {
    headTags.push(
      `<meta property="article:published_time" content="${escapeHtmlAttr(seo.publishedTime)}" />`
    );
  }
  if (seo.ogType === 'article' && seo.modifiedTime) {
    headTags.push(
      `<meta property="article:modified_time" content="${escapeHtmlAttr(seo.modifiedTime)}" />`
    );
  }
  if (seo.jsonLd) {
    headTags.push(
      `<script type="application/ld+json" data-wbh-seo-jsonld="true">${safeSerializeJsonLd(seo.jsonLd)}</script>`
    );
  }

  const block = `    ${headTags.join('\n    ')}\n`;
  if (out.includes('</head>')) {
    out = out.replace('</head>', () => `${block}  </head>`);
  } else {
    out = `${block}${out}`;
  }

  if (ssrBodyHtml && ssrBodyHtml.trim().length > 0) {
    out = out.replace(
      /<div\s+id=["']root["']\s*>\s*<\/div>/i,
      () => `<div id="root">${ssrBodyHtml}</div>`
    );
  }

  return out;
}

export { PUBLIC_INDEXABLE_SEO_ROUTES };
