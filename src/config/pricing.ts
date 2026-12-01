/**
 * Single Source of Truth for WashBizHub pricing tiers across
 * the public homepage, dedicated /pricing page, checkout flows,
 * Stripe server pricing, and automated email receipts.
 */

export type PricingTierId =
  | 'free_grade'
  | 'full_cleanbi'
  | 'acquisition_memo'
  | 'buyer_bundle'
  | 'pro_monthly'
  | 'broker_elite'
  | 'template_business_plan'
  | 'template_startup_budget'
  | 'template_equipment_planner'
  | 'template_operator_vault';

export type TemplatePricingTierId =
  | 'template_business_plan'
  | 'template_startup_budget'
  | 'template_equipment_planner'
  | 'template_operator_vault';

export interface PricingTier {
  id: PricingTierId;
  name: string;
  priceDollars: number;
  billingLabel: string;
  priceDisplay: string;
  highlightLabel?: string;
  category: 'one_time' | 'subscription' | 'free' | 'template';
  summary: string;
  features: readonly string[];
  ctaLabel: string;
  isRecurring: boolean;
}

export const PRICING_TIERS: Record<PricingTierId, PricingTier> = {
  free_grade: {
    id: 'free_grade',
    name: 'Free Grade',
    priceDollars: 0,
    billingLabel: '1 free anon · +2 with free email',
    priceDisplay: '$0',
    category: 'free',
    summary: 'Instant A–C CLEANBI™ grade on any U.S. address in about 30 seconds.',
    features: [
      '1 anonymous CLEANBI™ A–C grade (no signup)',
      '+2 additional free grades with free email unlock',
      'Renter density, median income & 1.5-mi competitor count',
      'Basic Homepage Deal Simulator (up to $750k ask)',
    ],
    ctaLabel: 'Get My Free Grade',
    isRecurring: false,
  },
  full_cleanbi: {
    id: 'full_cleanbi',
    name: 'Full CLEANBI Report',
    priceDollars: 49,
    billingLabel: 'One-time per address',
    priceDisplay: '$49',
    category: 'one_time',
    summary: 'Deep-dive 100-point location audit, competitor radius map, and lease ceiling.',
    features: [
      'Full 100-point CLEANBI™ factor breakdown',
      'Interactive 1-mile, 3-mile & 5-mile competitor map',
      'Target rent-to-revenue ceiling & vend pricing range',
      '30-day money-back guarantee',
    ],
    ctaLabel: 'Get Full Report — $49',
    isRecurring: false,
  },
  acquisition_memo: {
    id: 'acquisition_memo',
    name: 'Acquisition Memo',
    priceDollars: 129,
    billingLabel: 'One-time per deal',
    priceDisplay: '$129',
    highlightLabel: 'Most Popular',
    category: 'one_time',
    summary: 'Complete buyer-side underwriting memo built before you submit an LOI.',
    features: [
      'Everything in the Full CLEANBI™ Report',
      'SDE multiple range & water-bill revenue audit worksheet',
      'Lease red-flag review & 45-point due-diligence checklist',
      '30-day money-back guarantee',
    ],
    ctaLabel: 'Order Acquisition Memo — $129',
    isRecurring: false,
  },
  buyer_bundle: {
    id: 'buyer_bundle',
    name: 'Buyer Bundle',
    priceDollars: 249,
    billingLabel: 'One-time · Memo + SBA Pack + Template Vault',
    priceDisplay: '$249',
    highlightLabel: 'Save $158',
    category: 'one_time',
    summary: 'Acquisition Memo paired with an SBA lender pack plus all 3 Operator Templates ($99 value).',
    features: [
      'Full Acquisition Memo & 100-pt CLEANBI™ dossier',
      'SBA 7(a) / 504 DSCR lender-ready projection pack',
      'Includes Complete Operator Template Vault (All 3 PDFs, $99 value)',
      '30-day money-back guarantee',
    ],
    ctaLabel: 'Get Buyer Bundle — $249',
    isRecurring: false,
  },
  pro_monthly: {
    id: 'pro_monthly',
    name: 'Pro',
    priceDollars: 149,
    billingLabel: 'per month · cancel anytime',
    priceDisplay: '$149/mo',
    highlightLabel: 'Active Buyers',
    category: 'subscription',
    summary: 'Unlimited CLEANBI™ grades, Deal Simulator Pro up to $3.5M, 5 Memos/mo, and all 3 Operator Templates.',
    features: [
      'Unlimited CLEANBI™ grades & 1/3/5-mile competitor maps',
      'Full Deal Simulator Pro (EBITDA, $3.5M ceiling, 25-yr RE SBA)',
      '5 Acquisition Memos/mo + Water-Bill & 1-Click PDFs',
      'Includes Complete Operator Template Vault ($99 value)',
    ],
    ctaLabel: 'Start Pro — $149/mo',
    isRecurring: true,
  },
  broker_elite: {
    id: 'broker_elite',
    name: 'Broker / Elite',
    priceDollars: 399,
    billingLabel: 'per month · cancel anytime',
    priceDisplay: '$399/mo',
    highlightLabel: 'Brokers & Multi-Store',
    category: 'subscription',
    summary: 'Unlimited Memos, white-label PDFs, Broker Desk workflows, and full Operator Template Vault.',
    features: [
      'Unlimited Acquisition Memos & CLEANBI™ dossiers',
      'White-label BOV & underwriting PDFs for clients',
      'Everything in Pro + Complete Operator Template Vault ($99 value)',
      'Priority partner underwriting & funding desk access',
    ],
    ctaLabel: 'Start Broker / Elite — $399/mo',
    isRecurring: true,
  },
  template_business_plan: {
    id: 'template_business_plan',
    name: 'Business Plan & Loan Proposal Master',
    priceDollars: 49,
    billingLabel: 'One-time · 17 pp Fillable PDF',
    priceDisplay: '$49',
    highlightLabel: 'Lender Favorite',
    category: 'template',
    summary: 'Interactive fillable SBA 7(a) / 504 laundromat business plan, 30-point location scorecard, 3-year projections, and DSCR loan proposal.',
    features: [
      '17 pages · 4 Parts · 12 lender-ready sections',
      'Interactive fillable PDF fields + print-ready formatting',
      '30-point Location Scorecard & 2-mile competition mapping',
      '3-year P&L projections & 1.25x DSCR loan proposal sheet',
    ],
    ctaLabel: 'Buy Business Plan — $49',
    isRecurring: false,
  },
  template_startup_budget: {
    id: 'template_startup_budget',
    name: 'Startup Budget & Financing Calculator',
    priceDollars: 39,
    billingLabel: 'One-time · 19 pp PDF Workbook',
    priceDisplay: '$39',
    category: 'template',
    summary: 'Line-item laundromat buildout & retool budget covering equipment, plumbing/electrical/gas, permits, 6-month reserves, and lender DSCR benchmarks.',
    features: [
      '19 pages · 3 Parts · 13 line-item CapEx sections',
      'Equipment, buildout, mechanical, security & permit tables',
      '55/20/10/10/5 cost allocation benchmark & 4 financing options',
      'Worked 1.38x DSCR example + cost-reduction checklist',
    ],
    ctaLabel: 'Buy Budget Workbook — $39',
    isRecurring: false,
  },
  template_equipment_planner: {
    id: 'template_equipment_planner',
    name: 'Equipment Planning & Selection Worksheet',
    priceDollars: 39,
    billingLabel: 'One-time · 17 pp PDF Workbook',
    priceDisplay: '$39',
    category: 'template',
    summary: 'Operator-grade floor space allocation, washer-to-dryer mix ratios, payment tech, daily vend projections, and 11-week install schedule.',
    features: [
      '17 pages · 3 Parts · 12 fleet & layout sections',
      'Space allocation rules (~80–100 sq ft/washer, 1:2–2.5 dryers)',
      'Washer/dryer decision grids, WDF multiplier & payment telemetry',
      '11-week install timeline + 3 turnkey budget scenarios',
    ],
    ctaLabel: 'Buy Equipment Planner — $39',
    isRecurring: false,
  },
  template_operator_vault: {
    id: 'template_operator_vault',
    name: 'Complete Operator Template Vault',
    priceDollars: 99,
    billingLabel: 'One-time · All 3 PDFs (53 pp · Save $28)',
    priceDisplay: '$99',
    highlightLabel: 'Best Value · Save $28',
    category: 'template',
    summary: 'All three WashBizHub Professional Series workbooks in one instant download: Business Plan Master, Startup Budget Calculator, and Equipment Planner.',
    features: [
      'All 3 complete PDF workbooks (53 pages · 37 sections)',
      'Instant Stripe-verified download + email delivery backup',
      'Save $28 vs. buying each workbook individually ($127 value)',
      '30-day money-back guarantee · Lifetime edition updates',
    ],
    ctaLabel: 'Get Complete Vault — $99',
    isRecurring: false,
  },
};

export const TEMPLATE_PRICING_ORDER: readonly TemplatePricingTierId[] = [
  'template_business_plan',
  'template_startup_budget',
  'template_equipment_planner',
  'template_operator_vault',
];

const TEMPLATE_TIER_SET = new Set<string>(TEMPLATE_PRICING_ORDER);

export function isTemplateTierId(tierId: string): tierId is TemplatePricingTierId {
  return TEMPLATE_TIER_SET.has(tierId);
}

export const PRICE_LADDER_ORDER: readonly PricingTierId[] = [
  'free_grade',
  'full_cleanbi',
  'acquisition_memo',
  'buyer_bundle',
];

export const ALL_PRICING_TIERS_ORDER: readonly CorePricingTierId[] = [
  'free_grade',
  'full_cleanbi',
  'acquisition_memo',
  'buyer_bundle',
  'pro_monthly',
  'broker_elite',
];

export type CorePricingTierId =
  | 'free_grade'
  | 'full_cleanbi'
  | 'acquisition_memo'
  | 'buyer_bundle'
  | 'pro_monthly'
  | 'broker_elite';

export interface PricingComparisonRow {
  feature: string;
  category: 'CLEANBI™ Location Intel' | 'Deal Simulator & Financial Modeling' | 'Deliverables & Support';
  values: Record<CorePricingTierId, string | boolean>;
}

export const PRICING_COMPARISON_MATRIX: readonly PricingComparisonRow[] = [
  {
    feature: 'CLEANBI™ A–C Location Grades',
    category: 'CLEANBI™ Location Intel',
    values: {
      free_grade: '1 anon + 2 email',
      full_cleanbi: '1 full address',
      acquisition_memo: '1 full address',
      buyer_bundle: '1 full address',
      pro_monthly: 'Unlimited',
      broker_elite: 'Unlimited',
    },
  },
  {
    feature: '100-Point CLEANBI™ Factor Breakdown',
    category: 'CLEANBI™ Location Intel',
    values: {
      free_grade: false,
      full_cleanbi: true,
      acquisition_memo: true,
      buyer_bundle: true,
      pro_monthly: true,
      broker_elite: true,
    },
  },
  {
    feature: '1 / 3 / 5-Mile Competitor Saturation Map',
    category: 'CLEANBI™ Location Intel',
    values: {
      free_grade: '1.5-mi count only',
      full_cleanbi: true,
      acquisition_memo: true,
      buyer_bundle: true,
      pro_monthly: true,
      broker_elite: true,
    },
  },
  {
    feature: 'Deal Simulator Asking Price Ceiling',
    category: 'Deal Simulator & Financial Modeling',
    values: {
      free_grade: '$750,000 cap',
      full_cleanbi: '$750,000 cap',
      acquisition_memo: '$750,000 cap',
      buyer_bundle: '$750,000 cap',
      pro_monthly: '$3,500,000',
      broker_elite: '$3,500,000',
    },
  },
  {
    feature: 'Live Buyer/Seller Pricing Bar & Multiple Levers',
    category: 'Deal Simulator & Financial Modeling',
    values: {
      free_grade: false,
      full_cleanbi: false,
      acquisition_memo: 'Included in memo',
      buyer_bundle: 'Included in pack',
      pro_monthly: true,
      broker_elite: true,
    },
  },
  {
    feature: 'EBITDA Mode + Manager Salary + 25-Yr RE SBA',
    category: 'Deal Simulator & Financial Modeling',
    values: {
      free_grade: false,
      full_cleanbi: false,
      acquisition_memo: false,
      buyer_bundle: 'Lender pack',
      pro_monthly: true,
      broker_elite: true,
    },
  },
  {
    feature: 'Water-Bill Reality Check & Value-Add Chips',
    category: 'Deal Simulator & Financial Modeling',
    values: {
      free_grade: false,
      full_cleanbi: false,
      acquisition_memo: 'Audit worksheet',
      buyer_bundle: 'Audit + CapEx',
      pro_monthly: true,
      broker_elite: true,
    },
  },
  {
    feature: 'Acquisition Memos Included',
    category: 'Deliverables & Support',
    values: {
      free_grade: '—',
      full_cleanbi: '—',
      acquisition_memo: '1 Memo',
      buyer_bundle: '1 Memo + SBA Pack',
      pro_monthly: '5 / month',
      broker_elite: 'Unlimited',
    },
  },
  {
    feature: 'Complete Operator Template Vault (3 PDFs, 53 pp)',
    category: 'Deliverables & Support',
    values: {
      free_grade: '$39–$99 a la carte',
      full_cleanbi: '$39–$99 a la carte',
      acquisition_memo: '$39–$99 a la carte',
      buyer_bundle: 'Included ($99 val)',
      pro_monthly: 'Included ($99 val)',
      broker_elite: 'Included ($99 val)',
    },
  },
  {
    feature: '1-Click Branded / White-Label PDF Exports',
    category: 'Deliverables & Support',
    values: {
      free_grade: false,
      full_cleanbi: 'Report PDF',
      acquisition_memo: 'Memo PDF',
      buyer_bundle: 'Memo + SBA PDF',
      pro_monthly: 'Branded PDF',
      broker_elite: 'White-Label PDF',
    },
  },
  {
    feature: '30-Day Money-Back Guarantee',
    category: 'Deliverables & Support',
    values: {
      free_grade: true,
      full_cleanbi: true,
      acquisition_memo: true,
      buyer_bundle: true,
      pro_monthly: true,
      broker_elite: true,
    },
  },
];

export const PRO_COMPARISON_LINE =
  'Comparing several deals? Pro is $149/mo with unlimited CLEANBI™ grades, Deal Simulator Pro ($3.5M ceiling), 5 Acquisition Memos/mo, and all 3 Operator Templates included.';

export type CreditPackId = 'pack_5' | 'pack_15';

export interface CreditPackSpec {
  id: CreditPackId;
  name: string;
  shortName: string;
  credits: number;
  priceUsd: number;
  priceCents: number;
  priceDisplay: string;
  perGradeDisplay: string;
  envPriceKey: 'STRIPE_PRICE_PACK_5' | 'STRIPE_PRICE_PACK_15';
  paymentLinkUrl: string;
  qrImageUrl?: string;
  badge?: string;
  tagline: string;
  features: string[];
  ctaLabel: string;
}

export const CREDIT_PACKS: Record<CreditPackId, CreditPackSpec> = {
  pack_5: {
    id: 'pack_5',
    name: '5-Grade CLEANBI™ Credit Pack',
    shortName: '5-Grade Pack',
    credits: 5,
    priceUsd: 49,
    priceCents: 4900,
    priceDisplay: '$49',
    perGradeDisplay: '$9.80 / store',
    envPriceKey: 'STRIPE_PRICE_PACK_5',
    paymentLinkUrl: 'https://buy.stripe.com/6oU4gzgHV6oY8obaxe3sI0u',
    tagline: '5 CLEANBI™ full address + competitor reports — never expire',
    features: [
      '5 full CLEANBI™ address + 1-click competitor grades',
      'Full 1 / 3 / 5-mile interactive competitor map unlocked',
      'Live U.S. Census demographics & EIA commercial utility rates',
      'Credits never expire — use across any U.S. market',
    ],
    ctaLabel: 'Buy 5-Grade Pack — $49',
  },
  pack_15: {
    id: 'pack_15',
    name: '15-Grade CLEANBI™ Credit Pack',
    shortName: '15-Grade Pack',
    credits: 15,
    priceUsd: 119,
    priceCents: 11900,
    priceDisplay: '$119',
    perGradeDisplay: '$7.93 / store',
    envPriceKey: 'STRIPE_PRICE_PACK_15',
    paymentLinkUrl: 'https://buy.stripe.com/4gM6oH9ft28IeMz48Q3sI0v',
    qrImageUrl: '/assets/aistudio/image_d1f86b35.png',
    badge: 'Best for Market Sweeps',
    tagline: '15 CLEANBI™ full address + competitor reports — best for market sweeps',
    features: [
      '15 full CLEANBI™ address + 1-click competitor grades (save 19%)',
      'Compare subject stores side-by-side against every local rival',
      'Full 1 / 3 / 5-mile interactive map + Low/Mid/High underwriting',
      'Credits never expire — ideal for multi-store acquisitions',
    ],
    ctaLabel: 'Buy 15-Grade Pack — $119',
  },
};

export const CREDIT_PACK_ORDER: CreditPackId[] = ['pack_5', 'pack_15'];

/**
 * Builds the official WashBizHub Stripe Payment Link URL for a CLEANBI™ Credit Pack,
 * safely attaching `client_reference_id` (Firebase UID) and `prefilled_email` so Stripe
 * webhooks attribute credits automatically to the buyer's account.
 */
export function buildCreditPackPaymentLinkUrl(
  packId: CreditPackId,
  options: { uid?: string | null; email?: string | null } = {}
): string {
  const base = CREDIT_PACKS[packId].paymentLinkUrl;
  const parsed = new URL(base);
  const safeUid = (options.uid ?? '').trim();
  if (safeUid && /^[a-zA-Z0-9_-]{4,128}$/.test(safeUid)) {
    parsed.searchParams.set('client_reference_id', safeUid);
  }
  const safeEmail = (options.email ?? '').trim().toLowerCase();
  if (safeEmail && safeEmail.includes('@') && safeEmail.length <= 200) {
    parsed.searchParams.set('prefilled_email', safeEmail);
  }
  return parsed.toString();
}


