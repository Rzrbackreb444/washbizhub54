import { z } from 'zod';

export const SITE_ORIGIN = 'https://washbizhub.com';
export const DEFAULT_OG_IMAGE_URL = `${SITE_ORIGIN}/og-default.jpg`;

/**
 * Per-route Open Graph images (1200x630) generated from the WashBizHub brand assets.
 * Route metadata may only point at the default image or one of these approved files.
 */
export const APPROVED_ROUTE_OG_IMAGES: Readonly<Record<string, string>> = {
  calculator: `${SITE_ORIGIN}/og-calculator.png`,
  funding: `${SITE_ORIGIN}/og-funding.png`,
  templates: `${SITE_ORIGIN}/og-templates.png`,
  pricing: `${SITE_ORIGIN}/og-pricing.png`,
  sellers: `${SITE_ORIGIN}/og-sell-your-laundromat.png`,
  buy: `${SITE_ORIGIN}/og-buy.png`,
  buyers: `${SITE_ORIGIN}/og-marketplace.png`,
  doctrine: `${SITE_ORIGIN}/og-doctrine.png`,
};
export const SITE_NAME = 'WashBizHub';

export const SEO_TITLE_MAX_LENGTH = 60;
export const SEO_DESCRIPTION_MAX_LENGTH = 160;
export const DIRECT_ANSWER_MIN_WORDS = 40;
export const DIRECT_ANSWER_MAX_WORDS = 60;
export const BLOG_SLUG_MIN_WORDS = 3;
export const BLOG_SLUG_MAX_WORDS = 6;
export const BLOG_FAQ_MIN_COUNT = 4;

export const CANONICAL_PATH_REGEX = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/;
export const BLOG_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const SEO_STOP_WORDS = new Set<string>([
  'a',
  'an',
  'the',
  'of',
  'in',
  'on',
  'for',
  'to',
  'with',
  'and',
  'or',
  'by',
  'at',
  'from',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'how',
  'what',
  'when',
  'where',
  'why',
  'that',
  'this',
  'it',
  'as',
  'into',
  'about',
  'your',
  'you',
  'our',
]);

export type SeoRouteKey =
  | 'home'
  | 'calculator'
  | 'dealAnalyzer'
  | 'dueDiligence'
  | 'storeCommand'
  | 'utilityBillScanner'
  | 'buildout'
  | 'buy'
  | 'buyers'
  | 'sellers'
  | 'businessValuation'
  | 'funding'
  | 'advertise'
  | 'templates'
  | 'superstore'
  | 'doctrine'
  | 'equipment'
  | 'about'
  | 'pricing'
  | 'blog'
  | 'insights'
  | 'errorCodes'
  | 'markets'
  | 'machineScanner'
  | 'equipmentCompare'
  | 'privacy'
  | 'tos'
  | 'refundPolicy'
  | 'contact'
  | 'broker'
  | 'unsubscribe'
  | 'notFound';

export interface RouteSeoMetadata {
  key: SeoRouteKey;
  canonicalPath: string;
  title: string;
  description: string;
  ogType: 'website' | 'article';
  ogImage: string;
  noIndex?: boolean;
  directAnswer?: string;
  directAnswerHeading?: string;
}

export const SEO_METADATA: Record<SeoRouteKey, RouteSeoMetadata> = {
  home: {
    key: 'home',
    canonicalPath: '/',
    title: 'Laundromat Valuation, Site Selection & CLEANBI™ | WashBizHub',
    description:
      'Grade any U.S. laundromat location & demographics with CLEANBI™ (0-100), calculate SBA 7(a) DSCR, cap rate & profit, and underwrite deals before an LOI.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  calculator: {
    key: 'calculator',
    canonicalPath: '/laundromat-valuation-calculator',
    title: 'Free Laundromat Valuation Calculator | WashBizHub',
    description:
      'Free laundromat valuation & profit calculator: model SDE multiples, cap rate, 1.25x SBA 7(a) DSCR, 11-brand equipment depreciation, and Asset Floor value.',
    ogType: 'website',
    ogImage: APPROVED_ROUTE_OG_IMAGES.calculator,
    directAnswerHeading: 'Direct Answer: How to Value a Laundromat for SBA 7(a) Financing',
    directAnswer:
      "Use WashBizHub's Laundromat Valuation Calculator to compute your maximum SBA 7(a) bankable offer at a 1.25x DSCR threshold, verify 11-brand equipment residual value, and screen all four SBA underwriting guardrails—rent-to-revenue under 20%, utility ratios, 10-year lease control, and Asset Floor valuation—before signing a letter of intent.",
  },
  dealAnalyzer: {
    key: 'dealAnalyzer',
    canonicalPath: '/deal-analyzer',
    title: 'Laundromat Deal Analyzer & SBA 7(a) Simulator | WashBizHub',
    description:
      'Run institutional laundromat deal inputs, 4 live SBA underwriting guardrails, 5-tier equipment depreciation & Asset Floor valuation, and 1.25x DSCR math.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    directAnswerHeading: 'Direct Answer: Institutional Laundromat Deal Analysis & SBA 7(a) Modeling',
    directAnswer:
      "Use WashBizHub's Deal Simulator Pro at /deal-analyzer to underwrite laundromat acquisitions with full institutional inputs, four live SBA 7(a) underwriting guardrails, 5-tier 11-brand equipment depreciation and Asset Floor valuation, and 1.25x DSCR coverage before submitting a binding Letter of Intent.",
  },
  dueDiligence: {
    key: 'dueDiligence',
    canonicalPath: '/due-diligence',
    title: 'Laundromat Due Diligence & Lease Trap Auditor | WashBizHub',
    description:
      'Audit lease traps, building mechanicals, equipment serial age, silent local competition, and water-bill vs. P&L variance. Calculate CapEx deductions live.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    directAnswerHeading: 'Direct Answer: What to Audit Before Buying a Laundromat',
    directAnswer:
      'Before signing a laundromat purchase agreement or waiving contingencies, audit five risk categories: commercial lease traps (10-year term, demolition/relocation, NNN caps), building mechanicals, serial-plate equipment age, 1-mile competitor and permit threats, and metered water/sewer bills against 3-year tax returns to calculate exact CapEx deductions.',
  },
  storeCommand: {
    key: 'storeCommand',
    canonicalPath: '/store-command',
    title: 'Laundromat Operations & Profit Dashboard | WashBizHub',
    description:
      'Run your laundromat with AI Utility & Water-Bill verification, CLA $160/sq ft TPD tracking, 10-variable What-If sensitivity, and PUD route optimization.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  utilityBillScanner: {
    key: 'utilityBillScanner',
    canonicalPath: '/utility-bill-scanner',
    title: 'Laundromat Water & Utility Bill Checker | WashBizHub',
    description:
      'Scan laundromat water, electric, and gas bills with AI OCR to calculate cost per load, UPG ratios, leak alerts, and water-implied gross revenue.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  buildout: {
    key: 'buildout',
    canonicalPath: '/laundromat-buildout-calculator',
    title: 'Laundromat Buildout & Water Heater Calculator | WashBizHub',
    description:
      'Size commercial tankless water heaters, dryer exhaust manifolds, make-up air, gas pipes, 200G concrete slabs, and ADA specs for your laundromat buildout.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    directAnswerHeading: 'Direct Answer: How to Size Laundromat Water Heaters, Exhaust & Concrete Slabs',
    directAnswer:
      'Size a commercial laundromat mechanical buildout from peak simultaneous demand: calculate 35% hot-water share at 1.5 cycles per hour for 199,000 BTU tankless heaters, provide full dryer make-up air with rigid 24-gauge exhaust manifolds, and verify 6-inch 3,500 PSI concrete slabs with Grade 5 anchors before ordering 200G washers.',
  },
  buy: {
    key: 'buy',
    canonicalPath: '/buy',
    title: 'Buy a Laundromat: Share Your Buying Criteria | WashBizHub',
    description:
      'Submit your laundromat acquisition criteria directly to Nick Kremers at Grand Stage Exits for off-market store auto-matching, blind teasers, and NDA access.',
    ogType: 'website',
    ogImage: APPROVED_ROUTE_OG_IMAGES.buy,
  },
  buyers: {
    key: 'buyers',
    canonicalPath: '/marketplace',
    title: 'Laundromats for Sale & Off-Market Deals (2026) | WashBizHub',
    description:
      'Browse laundromats for sale, coin laundries & confidential off-market NDA deals nationwide. Register your city & budget, and run 1.25x SBA DSCR live.',
    ogType: 'website',
    ogImage: APPROVED_ROUTE_OG_IMAGES.buyers,
    directAnswerHeading: 'Key Takeaway: Off-Market Alerts & Live Laundromat Underwriting',
    directAnswer:
      'Most laundromats we handle trade privately under Mutual NDA before reaching a public board. Register your target state, asking-price range, store type, and SBA 7(a) or cash financing criteria for direct off-market alerts, or inspect active public listings and run live 1.25x DSCR and SDE-to-EBITDA underwriting in Deal Simulator Pro.',
  },
  sellers: {
    key: 'sellers',
    canonicalPath: '/sell-your-laundromat',
    title: 'Sell Your Laundromat Confidentially | WashBizHub',
    description:
      'Get a free confidential laundromat BOV, line-item SDE or EBITDA recast with Nick Kremers, and Mutual NDA plus proof-of-funds buyer screening.',
    ogType: 'website',
    ogImage: APPROVED_ROUTE_OG_IMAGES.sellers,
    directAnswerHeading: 'Key Takeaway: Defending Your Laundromat Asking Price',
    directAnswer:
      'Defending your laundromat sale price starts with checkable math: tax-verified SDE (switching to EBITDA above $1M), <=20% rent-to-revenue, 18%-25% utility verification, 10-year transferable lease control, and SBA 7(a) 1.25x DSCR coverage. Submit confidentially for a free BOV call with Nick Kremers and Mutual NDA plus proof-of-funds buyer screening.',
  },
  businessValuation: {
    key: 'businessValuation',
    canonicalPath: '/business-valuation',
    title: "What's Your Business Worth? | Free Valuation Tool",
    description:
      'Free any-business valuation: SDE multiples from closed-sale bands for 25+ industries, an honest Kremers Score, value range and an SBA coverage read.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    directAnswerHeading: "Direct Answer: How a Small Business Is Valued",
    directAnswer:
      "Most small owner-operated businesses sell for a multiple of SDE (seller's discretionary earnings) set by their industry's closed-sale band — roughly 1.3x to 4.5x — then adjusted for owner involvement, lease runway, revenue trend and earnings size, with real estate priced separately and SBA buyers needing 1.25x debt coverage.",
  },
  funding: {
    key: 'funding',
    canonicalPath: '/funding',
    title: 'SBA Loans for Laundromats & Equipment Financing | WashBizHub',
    description:
      'Compare SBA 7(a) laundromat loans, commercial laundry equipment financing (24–84 mo), and working capital partners built for store acquisitions & retools.',
    ogType: 'website',
    ogImage: APPROVED_ROUTE_OG_IMAGES.funding,
    directAnswerHeading: 'Direct Answer: Financing a Laundromat Acquisition or Retool',
    directAnswer:
      'Finance a laundromat acquisition or store retool with SBA 7(a) 10-year business loans, 25-year real-estate-included financing, working capital lines, or dedicated 24–84 month commercial equipment loans. Confirm 1.25x DSCR debt coverage, verify 10-year transferable lease control, and size your mechanical buildout before submitting lender underwriting packages.',
  },
  advertise: {
    key: 'advertise',
    canonicalPath: '/advertise',
    title: 'Advertise in Laundromat Facebook Groups | WashBizHub',
    description:
      'Sponsor WashBizHub’s 117,000+ member laundromat Facebook groups: cover image takeovers, pinned & sponsored posts, recommended pricing & live quote.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  templates: {
    key: 'templates',
    canonicalPath: '/templates',
    title: 'Laundromat Business Plan & Budget Templates | WashBizHub',
    description:
      'Download lender-ready laundromat business plan, startup budget calculator, and equipment planning PDF workbooks ($39–$99 bundle) built for SBA approval.',
    ogType: 'website',
    ogImage: APPROVED_ROUTE_OG_IMAGES.templates,
    directAnswerHeading: 'Direct Answer: Lender-Ready Laundromat Business Plan & Buildout Workbooks',
    directAnswer:
      "Prepare an SBA-ready laundromat acquisition or startup package with WashBizHub's three fillable PDF workbooks—Business Plan and Loan Proposal Master ($49), Startup Budget Calculator ($39), and Equipment Planning Worksheet ($39)—or save $28 with the Complete Operator Template Vault ($99) backed by instant secure download and our 30-day guarantee.",
  },
  superstore: {
    key: 'superstore',
    canonicalPath: '/superstore',
    title: 'Laundromat Parts, Tools & Supplies | WashBizHub',
    description:
      'Shop live commercial laundry repair parts, tech tools, vending soap, WDF supplies, coin counters, and turnkey operator kits priced live on WashBizHub.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    directAnswerHeading: 'Direct Answer: WashBizHub Commercial Laundromat Operator Superstore',
    directAnswer:
      'Source commercial laundromat wear parts, Speed Queen and Dexter dryer belts, field diagnostic tools, single-load vending detergents, rolling laundry carts, coin counters, and one-click operator kits with live Amazon catalog pricing—plus direct distributor quotes for commercial equipment retools, SBA financing, and lender-ready workbooks.',
  },
  doctrine: {
    key: 'doctrine',
    canonicalPath: '/doctrine',
    title: 'The Laundromat Doctrine: 25-Chapter Manual | WashBizHub',
    description:
      'Explore the 25-chapter Laundromat Doctrine field manual: interactive CLEANBI™ rubric, lease red-flag checker, 12 Commandments, and 100-day launch plan.',
    ogType: 'website',
    ogImage: APPROVED_ROUTE_OG_IMAGES.doctrine,
  },
  equipment: {
    key: 'equipment',
    canonicalPath: '/equipment',
    title: 'Commercial Laundry Equipment: Prices & Retool | WashBizHub',
    description:
      'Compare commercial laundry equipment costs & ROI across Dexter, Speed Queen, Continental Girbau, Huebsch & Maytag. Model CapEx, Section 179 & financing.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  about: {
    key: 'about',
    canonicalPath: '/about',
    title: 'About WashBizHub: Three Generations & Grand Stage Exits',
    description:
      'Meet Nicholas Kremers and the three-generation laundromat operator family behind WashBizHub and Grand Stage Exits brokerage, endorsed by Larry Larsen.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  pricing: {
    key: 'pricing',
    canonicalPath: '/pricing',
    title: 'Pricing: CLEANBI™ Reports & Pro Plans | WashBizHub',
    description:
      'Start with a free CLEANBI™ laundromat grade. Upgrade to $49 Full Reports, $129 Acquisition Memos, $149/mo Pro, or $399/mo Broker/Elite underwriting.',
    ogType: 'website',
    ogImage: APPROVED_ROUTE_OG_IMAGES.pricing,
  },
  blog: {
    key: 'blog',
    canonicalPath: '/blog',
    title: 'Laundromat Buying & Valuation Guides | WashBizHub',
    description:
      'Institutional guides on laundromat SDE multiples, SBA 7(a) 1.25x DSCR rules, Dexter vs. Speed Queen depreciation, and water-bill P&L verification.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  insights: {
    key: 'insights',
    canonicalPath: '/insights',
    title: 'Selling a Laundromat: Exit & Pricing Insights | WashBizHub',
    description:
      'Seller guides from a third-generation laundromat family: what your store is worth in 2026, how to sell confidentially, the 10-year lease rule and exit planning.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  errorCodes: {
    key: 'errorCodes',
    canonicalPath: '/error-codes',
    title: 'Speed Queen & Dexter Error Codes: Fixes & Parts | WashBizHub',
    description:
      'Free commercial laundry error code lookup for Speed Queen, Dexter, Huebsch, Electrolux, Wascomat, Maytag, LG, ADC & Nayax washers & dryers with OEM parts.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    directAnswerHeading: 'Direct Answer: Commercial Laundry Fault Code Diagnostics',
    directAnswer:
      'Use WashBizHub’s free public commercial laundry error code directory to diagnose Speed Queen, Dexter, Huebsch, Continental Girbau, Electrolux, Wascomat, Maytag, LG, ADC, Nayax, and PayRange equipment faults with technician-verified troubleshooting steps, OEM replacement part numbers, estimated repair times, and service test-mode entry procedures.',
  },
  markets: {
    key: 'markets',
    canonicalPath: '/markets',
    title: 'U.S. Laundromat Market Guides by City | WashBizHub',
    description:
      'Compare renter density, commercial NNN rent, electricity/gas tariffs, SDE multiples, and SBA 7(a) 1.25x DSCR deal math across top U.S. laundromat metros.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    directAnswerHeading: 'Direct Answer: Benchmarking Local U.S. Laundromat Markets',
    directAnswer:
      'Underwrite local U.S. laundromat markets by comparing metro renter share, commercial NNN rent per square foot, electric and natural gas tariffs, winter inlet groundwater temperature for tankless water heater sizing, and real SBA 7(a) 1.25x DSCR deal benchmarks before submitting an LOI.',
  },
  privacy: {
    key: 'privacy',
    canonicalPath: '/privacy',
    title: 'Privacy Policy: How WashBizHub Handles Your Data',
    description:
      'Learn how WashBizHub collects, uses, and protects your account, CLEANBI™ address lookups, brokerage intake forms, and Stripe billing information.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  tos: {
    key: 'tos',
    canonicalPath: '/tos',
    title: 'Terms of Service for WashBizHub Tools and Reports',
    description:
      'Review WashBizHub terms of use, informational underwriting disclaimers, Stripe subscription billing policies, and commercial brokerage disclosures.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  refundPolicy: {
    key: 'refundPolicy',
    canonicalPath: '/refund-policy',
    title: '30-Day Money-Back Guarantee & Refunds | WashBizHub',
    description:
      "Read WashBizHub's 30-day money-back guarantee on reports and subscriptions, 3-day refund processing, and self-serve Stripe Billing Portal cancellation.",
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  contact: {
    key: 'contact',
    canonicalPath: '/contact',
    title: 'Contact WashBizHub: Valuations, Support & Lenders',
    description:
      'Contact WashBizHub for confidential laundromat brokerage inquiries, CLEANBI™ support, billing help, or SBA and commercial equipment lender introductions.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  broker: {
    key: 'broker',
    canonicalPath: '/broker',
    title: 'Broker Desk | WashBizHub',
    description:
      'Private WashBizHub Broker Desk for deal underwriting, brokerage lead management, and editorial publishing.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    noIndex: true,
  },
  unsubscribe: {
    key: 'unsubscribe',
    canonicalPath: '/unsubscribe',
    title: 'Email Preferences | WashBizHub',
    description: 'Manage your WashBizHub underwriting report and drip email preferences.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    noIndex: true,
  },
  machineScanner: {
    key: 'machineScanner',
    canonicalPath: '/machine-scanner',
    title: 'Commercial Laundry Machine Scanner & FMV Lookup | WashBizHub',
    description:
      'Scan commercial washer and dryer models to calculate 2026 fair-market residual value, G-force specs, 5-year retool CapEx reserves, and OEM fault codes.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  equipmentCompare: {
    key: 'equipmentCompare',
    canonicalPath: '/equipment/compare/speed-queen-vs-maytag-commercial',
    title: 'Speed Queen vs. Maytag Commercial Washers (2026 Guide)',
    description:
      'Compare Speed Queen vs. Maytag Commercial washers on 5- and 10-year resale value, Texas municipal water/sewer costs, bearing life, and SBA exit multiples.',
    ogType: 'article',
    ogImage: DEFAULT_OG_IMAGE_URL,
  },
  notFound: {
    key: 'notFound',
    // No canonical for 404 payloads: SeoHead and the server injector special-case an
    // empty canonicalPath and emit no <link rel="canonical"> for not-found pages.
    canonicalPath: '',
    title: 'Page Not Found (404) | WashBizHub',
    description:
      'The requested WashBizHub page could not be found. Return to the CLEANBI™ laundromat grader or SBA valuation calculator.',
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE_URL,
    noIndex: true,
  },
};

/**
 * Every indexable static route, mirroring STATIC_SITEMAP_ROUTES in
 * server/services/seoService.ts (the sitemap's static route set). A test asserts
 * set equality between this list's canonical paths and the sitemap static routes,
 * so keep the two in sync when a route is added or retired.
 */
/**
 * The public seller-advisory landing rendered at /broker with no tab/subpath
 * (Grand Stage Exits). Shared by the client (App.tsx) and the server SEO
 * resolver so both declare identical title/description; its canonical is the
 * sellers route (/sell-your-laundromat). /broker?tab=* and /broker/* are the
 * private Broker Desk workspace and use SEO_METADATA.broker (noindex) instead.
 */
export const BROKER_LANDING_SEO = {
  title: 'Grand Stage Exits · Commercial Laundry Advisory | Nick Kremers',
  description:
    'Confidential laundromat valuation, pre-listing exit positioning, and discreet execution to funded SBA and cash buyers with Nick Kremers at Grand Stage Exits.',
} as const;

export const PUBLIC_INDEXABLE_SEO_ROUTES: readonly RouteSeoMetadata[] = [
  SEO_METADATA.home,
  SEO_METADATA.calculator,
  SEO_METADATA.dealAnalyzer,
  SEO_METADATA.dueDiligence,
  SEO_METADATA.storeCommand,
  SEO_METADATA.utilityBillScanner,
  SEO_METADATA.buildout,
  SEO_METADATA.buy,
  SEO_METADATA.buyers,
  SEO_METADATA.sellers,
  SEO_METADATA.businessValuation,
  SEO_METADATA.funding,
  SEO_METADATA.advertise,
  SEO_METADATA.templates,
  SEO_METADATA.superstore,
  SEO_METADATA.doctrine,
  SEO_METADATA.equipment,
  SEO_METADATA.about,
  SEO_METADATA.pricing,
  SEO_METADATA.blog,
  SEO_METADATA.insights,
  SEO_METADATA.errorCodes,
  SEO_METADATA.markets,
  SEO_METADATA.machineScanner,
  SEO_METADATA.equipmentCompare,
  SEO_METADATA.privacy,
  SEO_METADATA.tos,
  SEO_METADATA.refundPolicy,
  SEO_METADATA.contact,
];

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function getSlugWords(slug: string): string[] {
  return slug
    .trim()
    .toLowerCase()
    .split('-')
    .filter(Boolean);
}

export function findSlugStopWords(slug: string): string[] {
  return getSlugWords(slug).filter((word) => SEO_STOP_WORDS.has(word));
}

/**
 * Produces a clean lowercase hyphenated blog slug containing 3-6 meaningful words
 * with English stop words stripped.
 */
export function sanitizeOptimalBlogSlug(raw: string): string {
  const tokens = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s-]+/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);

  const meaningful: string[] = [];
  for (const token of tokens) {
    if (SEO_STOP_WORDS.has(token)) continue;
    if (meaningful[meaningful.length - 1] === token) continue;
    meaningful.push(token);
    if (meaningful.length >= BLOG_SLUG_MAX_WORDS) break;
  }

  // Fallback padding if input had fewer than 3 non-stop words
  const fallbackWords = ['laundromat', 'valuation', 'guide'];
  for (const word of fallbackWords) {
    if (meaningful.length >= BLOG_SLUG_MIN_WORDS) break;
    if (!meaningful.includes(word)) {
      meaningful.push(word);
    }
  }

  return meaningful.slice(0, BLOG_SLUG_MAX_WORDS).join('-');
}

export function clampSeoTitle(rawTitle: string, maxLen = SEO_TITLE_MAX_LENGTH): string {
  const clean = rawTitle.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen).trim();
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > Math.floor(maxLen * 0.65) ? sliced.slice(0, lastSpace) : sliced).replace(
    /[:|—–,-]+$/,
    ''
  ).trim();
}

export function clampMetaDescription(
  rawDesc: string,
  maxLen = SEO_DESCRIPTION_MAX_LENGTH,
  fallback = SEO_METADATA.home.description
): string {
  const clean = (rawDesc || '').replace(/\s+/g, ' ').trim() || fallback;
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1).trim();
  const lastSpace = sliced.lastIndexOf(' ');
  const base = (lastSpace > Math.floor(maxLen * 0.7) ? sliced.slice(0, lastSpace) : sliced).replace(
    /[,;:\-–—]+$/,
    ''
  ).trim();
  return `${base}.`;
}

export const blogFaqItemSchema = z.object({
  question: z.string().trim().min(8, 'FAQ question must be at least 8 characters.'),
  answer: z.string().trim().min(20, 'FAQ answer must be at least 20 characters.'),
});

export const blogSeoGuardrailsSchema = z.object({
  seoTitle: z
    .string()
    .trim()
    .min(10, 'SEO title must be at least 10 characters.')
    .max(
      SEO_TITLE_MAX_LENGTH,
      `SEO title must be ${SEO_TITLE_MAX_LENGTH} characters or fewer.`
    ),
  metaDescription: z
    .string()
    .trim()
    .min(50, 'Meta description must be at least 50 characters.')
    .max(
      SEO_DESCRIPTION_MAX_LENGTH,
      `Meta description must be ${SEO_DESCRIPTION_MAX_LENGTH} characters or fewer.`
    ),
  slug: z
    .string()
    .trim()
    .regex(BLOG_SLUG_REGEX, 'Slug must be lowercase letters, numbers, and hyphens only.')
    .refine(
      (val) => {
        const words = getSlugWords(val);
        return words.length >= BLOG_SLUG_MIN_WORDS && words.length <= BLOG_SLUG_MAX_WORDS;
      },
      {
        message: `Slug must contain between ${BLOG_SLUG_MIN_WORDS} and ${BLOG_SLUG_MAX_WORDS} words.`,
      }
    )
    .refine((val) => findSlugStopWords(val).length === 0, {
      message: 'Slug cannot contain stop words (e.g., a, the, of, in, for, to, with, and, how).',
    }),
  directAnswer: z
    .string()
    .trim()
    .refine(
      (val) => {
        const words = countWords(val);
        return words >= DIRECT_ANSWER_MIN_WORDS && words <= DIRECT_ANSWER_MAX_WORDS;
      },
      {
        message: `Direct Answer summary must be ${DIRECT_ANSWER_MIN_WORDS}-${DIRECT_ANSWER_MAX_WORDS} words for AEO snippets.`,
      }
    ),
  faqs: z
    .array(blogFaqItemSchema)
    .min(
      BLOG_FAQ_MIN_COUNT,
      `Include at least ${BLOG_FAQ_MIN_COUNT} FAQ Q&A pairs for FAQPage JSON-LD.`
    ),
});

export type BlogSeoGuardrailsInput = z.infer<typeof blogSeoGuardrailsSchema>;

export interface BlogSeoValidationSummary {
  valid: boolean;
  errors: string[];
  seoTitleLength: number;
  metaDescriptionLength: number;
  slugWordCount: number;
  slugStopWords: string[];
  directAnswerWordCount: number;
  faqCount: number;
}

export function validateBlogSeoGuardrails(
  input: BlogSeoGuardrailsInput
): BlogSeoValidationSummary {
  const parsed = blogSeoGuardrailsSchema.safeParse(input);
  const errors = parsed.success
    ? []
    : parsed.error.issues.map((issue) => issue.message);

  return {
    valid: parsed.success,
    errors,
    seoTitleLength: input.seoTitle.trim().length,
    metaDescriptionLength: input.metaDescription.trim().length,
    slugWordCount: getSlugWords(input.slug).length,
    slugStopWords: findSlugStopWords(input.slug),
    directAnswerWordCount: countWords(input.directAnswer),
    faqCount: input.faqs.filter((f) => f.question.trim() && f.answer.trim()).length,
  };
}

export function getRouteSeoMetadataByPath(pathname: string): RouteSeoMetadata {
  const clean = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  switch (clean) {
    case '/':
      return SEO_METADATA.home;
    case '/deal-analyzer':
      return SEO_METADATA.dealAnalyzer;
    case '/due-diligence':
      return SEO_METADATA.dueDiligence;
    case '/store-command':
    case '/operations':
      return SEO_METADATA.storeCommand;
    case '/utility-bill-scanner':
    case '/utility-bill-auditor':
      return SEO_METADATA.utilityBillScanner;
    case '/laundromat-valuation-calculator':
    case '/calculators':
    case '/simulator':
      return SEO_METADATA.calculator;
    case '/laundromat-buildout-calculator':
    case '/water-heater-sizing-calculator':
    case '/buildout-calculator':
    case '/laundromat-mechanical-calculator':
      return SEO_METADATA.buildout;
    case '/buy':
    case '/buyer-intake':
      return SEO_METADATA.buy;
    case '/marketplace':
    case '/buy-a-laundromat':
    case '/buyers':
      return SEO_METADATA.buyers;
    case '/sell-your-laundromat':
    case '/sellers':
      return SEO_METADATA.sellers;
    case '/business-valuation':
    case '/business-valuation-calculator':
      return SEO_METADATA.businessValuation;
    case '/funding':
      return SEO_METADATA.funding;
    case '/advertise':
    case '/sponsor':
    case '/sponsorships':
    case '/media-kit':
    case '/facebook-advertising':
      return SEO_METADATA.advertise;
    case '/templates':
    case '/workbooks':
      return SEO_METADATA.templates;
    case '/store':
    case '/superstore':
    case '/supplies':
    case '/parts-store':
      return SEO_METADATA.superstore;
    case '/doctrine':
      return SEO_METADATA.doctrine;
    case '/equipment':
      return SEO_METADATA.equipment;
    case '/about':
      return SEO_METADATA.about;
    case '/pricing':
      return SEO_METADATA.pricing;
    case '/blog':
      return SEO_METADATA.blog;
    case '/insights':
      return SEO_METADATA.insights;
    case '/error-codes':
      return SEO_METADATA.errorCodes;
    case '/markets':
      return SEO_METADATA.markets;
    case '/machine-scanner':
    case '/machinescanner':
      return SEO_METADATA.machineScanner;
    case '/equipment/compare/speed-queen-vs-maytag-commercial':
      return SEO_METADATA.equipmentCompare;
    case '/privacy':
      return SEO_METADATA.privacy;
    case '/tos':
    case '/terms':
      return SEO_METADATA.tos;
    case '/refund-policy':
      return SEO_METADATA.refundPolicy;
    case '/contact':
      return SEO_METADATA.contact;
    case '/broker':
      return SEO_METADATA.broker;
    case '/unsubscribe':
      return SEO_METADATA.unsubscribe;
    default:
      if (clean.startsWith('/broker/')) return SEO_METADATA.broker;
      return SEO_METADATA.notFound;
  }
}

/**
 * Title and description for a metro market guide. Shared by the server render and the
 * client head so crawlers that run JavaScript see the same tags as those that do not.
 */
export function buildMetroMarketSeo(metro: {
  city: string;
  state: string;
  sdeMultipleBand: string;
  renterSharePct: number;
  avgCommercialRentSqFt: string;
}): { title: string; description: string } {
  const titleCandidates = [
    `${metro.city}, ${metro.state} Laundromats for Sale & Data (2026)`,
    `${metro.city}, ${metro.state} Laundromats for Sale & Market`,
    `${metro.city}, ${metro.state} Laundromat Market Guide`,
  ];
  return {
    title: clampSeoTitle(
      titleCandidates.find((candidate) => candidate.length <= SEO_TITLE_MAX_LENGTH) ?? titleCandidates[2]
    ),
    description: clampMetaDescription(
      `Find laundromats for sale in ${metro.city}, ${metro.state} + 2026 market benchmarks: ${metro.sdeMultipleBand}, ${metro.renterSharePct}% renters, ${metro.avgCommercialRentSqFt} rent & SBA 7(a) math.`
    ),
  };
}

/** Title and description for an error-code page, shared by server and client. */
export function buildErrorCodeSeo(item: {
  manufacturer: string;
  code: string;
  title: string;
  machineType: string;
}): { title: string; description: string } {
  return {
    title: clampSeoTitle(`${item.manufacturer} ${item.code}: ${item.title} Fix | WashBizHub`),
    description: clampMetaDescription(
      `How to fix ${item.manufacturer} ${item.machineType} error code ${item.code} (${item.title}): what it means, step-by-step troubleshooting, OEM part numbers and service test mode.`
    ),
  };
}

/** Title and description for a 50-state market guide, shared by server and client. */
export function buildStateMarketSeo(state: {
  name: string;
  abbr: string;
  laundromatCount: string;
  avgSalePrice: string;
  avgRevenue: string;
  demographics: { renterPercentage: string };
}): { title: string; description: string } {
  const titleCandidates = [
    `${state.name} Laundromat Market & Benchmarks (2026)`,
    `${state.name} Laundromat Benchmarks (2026) | WashBizHub`,
    `${state.name} Laundromat Market Guide | WashBizHub`,
  ];
  return {
    title: clampSeoTitle(
      titleCandidates.find((candidate) => candidate.length <= SEO_TITLE_MAX_LENGTH) ?? titleCandidates[2]
    ),
    description: clampMetaDescription(
      `2026 ${state.name} (${state.abbr}) laundromat market data: ${state.laundromatCount} stores, ${state.avgSalePrice} avg sale price, ${state.avgRevenue} annual revenue, ${state.demographics.renterPercentage} renters, and SBA 7(a) multiples.`
    ),
  };
}
