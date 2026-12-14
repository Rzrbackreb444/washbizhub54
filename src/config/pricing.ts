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
  | 'pro_annual'
  | 'broker_elite'
  | 'broker_elite_annual'
  | 'service_guy_pro'
  | 'service_guy_pro_annual'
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
  monthlyEquivalentDisplay?: string;
  highlightLabel?: string;
  upgradeCreditBadge?: string;
  category: 'one_time' | 'subscription' | 'free' | 'template';
  summary: string;
  features: readonly string[];
  ctaLabel: string;
  isRecurring: boolean;
  billingInterval?: 'month' | 'year';
}

export const PRICING_TIERS: Record<PricingTierId, PricingTier> = {
  free_grade: {
    id: 'free_grade',
    name: 'Free Scout',
    priceDollars: 0,
    billingLabel: 'No credit card required · Start instantly',
    priceDisplay: '$0',
    category: 'free',
    summary: 'Explore CLEANBI™ location grades, Deal Simulator Lite, 1 Utility Bill OCR scan, and Service Guy AI parts lookup free.',
    features: [
      '1 anonymous + 2 email-unlocked CLEANBI™ A–C grades',
      'Homepage Deal Simulator Lite (up to $750k ask)',
      '1 free Utility Bill OCR scan + live TPD/Sq-Ft gauge',
      '2 Service Guy AI fault-code lookups/mo with clickable OEM/distributor parts links',
    ],
    ctaLabel: 'Start Free Scout',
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
    billingLabel: 'One-time per deal · Instant access',
    priceDisplay: '$129',
    highlightLabel: 'Most Popular for Buyers',
    upgradeCreditBadge: '100% Upgrade Credit: Apply your full $129 toward Operator Pro within 30 days.',
    category: 'one_time',
    summary: 'Complete institutional buyer underwriting dossier, water-bill cross-check, printable field clipboard, and seller scripts.',
    features: [
      'Full 100-pt CLEANBI™ dossier & 1/3/5-mile competitor map',
      'Water-Bill Revenue Cross-Check & variance audit breakdown',
      'Printable 19-Point Field & Lease Clipboard PDF',
      'Seller negotiation scripts + 30-day money-back guarantee',
    ],
    ctaLabel: 'Unlock Acquisition Memo — $129',
    isRecurring: false,
  },
  buyer_bundle: {
    id: 'buyer_bundle',
    name: 'SBA Closing Bundle',
    priceDollars: 249,
    billingLabel: 'One-time · Memo + SBA Pack + Template Vault',
    priceDisplay: '$249',
    highlightLabel: 'Best Closing Pack',
    category: 'one_time',
    summary: 'Everything in Acquisition Memo plus SBA SOP 50 10 8.1 Lender Projection Pack and all 3 fillable Operator Templates ($99 value).',
    features: [
      'Everything in Acquisition Memo (100-pt CLEANBI™ + Field PDF + Scripts)',
      'SBA SOP 50 10 8.1 Lender Projection Pack (1.25x DSCR & 10% equity check)',
      'Complete Operator Template Vault (all 3 fillable PDFs, $99 value)',
      '30-day money-back guarantee',
    ],
    ctaLabel: 'Get SBA Closing Bundle — $249',
    isRecurring: false,
  },
  pro_monthly: {
    id: 'pro_monthly',
    name: 'Operator Pro',
    priceDollars: 149,
    billingLabel: 'per month · cancel anytime',
    priceDisplay: '$149/mo',
    highlightLabel: 'Most Popular',
    category: 'subscription',
    summary: 'Every WashBizHub tool unlocked: unlimited CLEANBI™ underwriting, the full Store Command Center, and unlimited Service Guy AI.',
    features: [
      'Unlimited CLEANBI™ grades & 100-pt dossiers + 5 Acquisition Memos/mo',
      'Deal Simulator Pro (up to $3.5M + 25-yr SBA real estate mode)',
      'Full Store Command Center (unlimited Utility OCR + leak alerts, 10-var Sensitivity, P&D Route Optimizer)',
      'Unlimited Service Guy AI (Vision OCR photo reader, voice triage, fleet health, quote/invoice PDFs)',
      'All 3 Operator Templates included ($99 value)',
    ],
    ctaLabel: 'Start Operator Pro — $149/mo',
    isRecurring: true,
    billingInterval: 'month',
  },
  pro_annual: {
    id: 'pro_annual',
    name: 'Operator Pro (Annual)',
    priceDollars: 1428,
    billingLabel: '$1,428 billed annually · Save 20%',
    priceDisplay: '$119/mo',
    monthlyEquivalentDisplay: '$119/mo',
    highlightLabel: 'Most Popular · Save 20%',
    category: 'subscription',
    summary: 'Every WashBizHub tool unlocked year-round: unlimited CLEANBI™, Store Command Center, Service Guy AI, and the Template Vault.',
    features: [
      'Unlimited CLEANBI™ grades & 100-pt dossiers + 5 Acquisition Memos/mo',
      'Deal Simulator Pro (up to $3.5M + 25-yr SBA real estate mode)',
      'Full Store Command Center (unlimited Utility OCR + leak alerts, 10-var Sensitivity, P&D Route Optimizer)',
      'Unlimited Service Guy AI (Vision OCR photo reader, voice triage, fleet health, quote/invoice PDFs)',
      'All 3 Operator Templates included ($99 value) · Save $360/yr',
    ],
    ctaLabel: 'Start Operator Pro — $119/mo',
    isRecurring: true,
    billingInterval: 'year',
  },
  broker_elite: {
    id: 'broker_elite',
    name: 'Broker / Multi-Store Elite',
    priceDollars: 399,
    billingLabel: 'per month · cancel anytime',
    priceDisplay: '$399/mo',
    highlightLabel: 'Brokers & Portfolios',
    category: 'subscription',
    summary: 'Institutional co-branded underwriting, unlimited SBA 7(a)/504 lender packs, multi-store fleet tracking, and Grand Stage Exits deal desk routing.',
    features: [
      'Unlimited Acquisition Memos & SBA 7(a)/504 Lender Packs',
      'Co-branded white-label PDF reports (custom brokerage name, logo & broker contact block)',
      'Multi-store fleet tracking across Store Command & Service Guy AI',
      'Priority Grand Stage Exits deal desk routing + all Operator Pro features',
    ],
    ctaLabel: 'Start Broker Elite — $399/mo',
    isRecurring: true,
    billingInterval: 'month',
  },
  broker_elite_annual: {
    id: 'broker_elite_annual',
    name: 'Broker / Multi-Store Elite (Annual)',
    priceDollars: 3828,
    billingLabel: '$3,828 billed annually · Save 20%',
    priceDisplay: '$319/mo',
    monthlyEquivalentDisplay: '$319/mo',
    highlightLabel: 'Brokers & Portfolios · Save 20%',
    category: 'subscription',
    summary: 'Institutional co-branded underwriting year-round with unlimited SBA lender packs, white-label PDFs, multi-store fleet tracking, and priority deal desk routing.',
    features: [
      'Unlimited Acquisition Memos & SBA 7(a)/504 Lender Packs',
      'Co-branded white-label PDF reports (custom brokerage name, logo & broker contact block)',
      'Multi-store fleet tracking across Store Command & Service Guy AI',
      'Priority Grand Stage Exits deal desk routing · Save $960/yr',
    ],
    ctaLabel: 'Start Broker Elite — $319/mo',
    isRecurring: true,
    billingInterval: 'year',
  },
  service_guy_pro: {
    id: 'service_guy_pro',
    name: 'Service Guy AI Pro',
    priceDollars: 49,
    billingLabel: 'per month · cancel anytime',
    priceDisplay: '$49/mo',
    highlightLabel: 'Standalone Tech Pass',
    upgradeCreditBadge: '100% upgrade credit toward Operator Pro.',
    category: 'subscription',
    summary: 'Standalone machine diagnostics & commercial repair workflow pass with unlimited error codes, Vision OCR, voice triage, fleet health, and quote PDFs.',
    features: [
      'Unlimited fault-code lookups & step-by-step repair procedures across 15 brands',
      'Gemini Vision OCR error-code photo reader & voice symptom triage',
      'Predictive fleet health score & Fix-vs.-Replace ROI engine',
      'Repair cost estimator & branded repair quote/invoice PDFs (100% credit toward Operator Pro)',
    ],
    ctaLabel: 'Unlock Service Guy AI Pro — $49/mo',
    isRecurring: true,
    billingInterval: 'month',
  },
  service_guy_pro_annual: {
    id: 'service_guy_pro_annual',
    name: 'Service Guy AI Pro (Annual)',
    priceDollars: 468,
    billingLabel: '$468 billed annually · Save 20%',
    priceDisplay: '$39/mo',
    monthlyEquivalentDisplay: '$39/mo',
    highlightLabel: 'Standalone Tech Pass · Save 20%',
    upgradeCreditBadge: '100% upgrade credit toward Operator Pro.',
    category: 'subscription',
    summary: 'Annual standalone machine diagnostics & repair workflow pass with unlimited error codes, Vision OCR, voice triage, fleet health, and quote PDFs.',
    features: [
      'Unlimited fault-code lookups & step-by-step repair procedures across 15 brands',
      'Gemini Vision OCR error-code photo reader & voice symptom triage',
      'Predictive fleet health score & Fix-vs.-Replace ROI engine',
      'Repair cost estimator & branded quote/invoice PDFs · Save $120/yr',
    ],
    ctaLabel: 'Unlock Service Guy AI Pro — $39/mo',
    isRecurring: true,
    billingInterval: 'year',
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


