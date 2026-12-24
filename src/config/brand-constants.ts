/**
 * Single Source of Truth for WashBizHub brand copy, verified metrics,
 * legal/trademark disclosures, founder story, endorsement, and FAQs.
 */

import { getDatasetTelemetry } from '../lib/dataset-telemetry.ts';

export const BRAND_NAME = 'WashBizHub';
export const SCORE_NAME = 'CLEANBI';
export const OPERATOR_NAME = 'Nicholas Kremers';
export const SITE_DOMAIN = 'washbizhub.com';
export const POLICY_EFFECTIVE_DATE = 'November 2026';
export const ADMIN_ALERT_EMAIL = 'thelaundromatfb@gmail.com';
export const SUPPORT_EMAIL = 'nick@washbizhub.com';

const LIVE_DATASET_TELEMETRY = getDatasetTelemetry();

export const VERIFIED_METRICS = {
  facebookCommunityMembers: '84,000+',
  laundromatsMapped: LIVE_DATASET_TELEMETRY.mappedStoresFormatted,
  diagnosticCodes: LIVE_DATASET_TELEMETRY.diagnosticCodesFormatted,
  generations: '3 Generations',
  bookTitle: 'The Laundromat Doctrine',
  coAuthor: 'Laundromat Larry Larsen',
} as const;

export interface DistributionGroup {
  name: string;
  sizeLabel: string | null;
  href: string;
}

export const DISTRIBUTION_GROUPS: readonly DistributionGroup[] = [
  {
    name: 'Laundromats For Sale | WashBizHub',
    sizeLabel: '84,000+ members',
    href: 'https://www.facebook.com/groups/thelaundromat/',
  },
  {
    name: 'Marketplace USA',
    sizeLabel: '33,000+ members',
    href: 'https://www.facebook.com/groups/laundromatforsale/',
  },
  {
    name: 'Growth Strategies',
    sizeLabel: null,
    href: 'https://www.facebook.com/groups/laundromatbuysell/',
  },
] as const;

export const AUTHORITY_WALL_METRICS = [
  { value: LIVE_DATASET_TELEMETRY.mappedStoresFormatted, label: 'Locations Mapped', accent: 'teal' as const },
  { value: '84,000+', label: 'Industry Members', accent: 'gold' as const },
  { value: LIVE_DATASET_TELEMETRY.diagnosticCodesFormatted, label: 'Diagnostic Codes', accent: 'teal' as const },
  { value: '3 Generations', label: 'of Operators', accent: 'gold' as const },
  { value: 'Co-Authored', label: 'with Laundromat Larry Larsen', accent: 'white' as const },
] as const;

export interface IntentRouterItem {
  id: string;
  label: string;
  path: string;
  helper: string;
}

export const INTENT_ROUTER_ITEMS: readonly IntentRouterItem[] = [
  {
    id: 'buy',
    label: 'Buy a Laundromat',
    path: '/due-diligence',
    helper: '19-Point Field & Lease Auditor',
  },
  {
    id: 'build',
    label: 'Build a Laundromat',
    path: '/buildout-calculator',
    helper: 'Mechanical, Water & CapEx Sizing',
  },
  {
    id: 'finance',
    label: 'Finance a Deal',
    path: '/funding',
    helper: 'SBA 7(a) & Equipment Lenders',
  },
  {
    id: 'improve',
    label: 'Improve My Store',
    path: '/store-command',
    helper: 'Utility OCR, TPD & Profit Suite',
  },
  {
    id: 'sell',
    label: 'Sell My Store',
    path: '/sell',
    helper: 'Confidential Broker Valuation',
  },
] as const;

export interface ProvenCaseStudy {
  id: string;
  /**
   * Provenance: these are ILLUSTRATIVE examples built from anonymized deal
   * patterns — they are not verified closed deals and carry no source record.
   * The homepage must label the section and every card as EXAMPLE.
   */
  basis: 'illustrative_example';
  verdictBadge: string;
  tone: 'danger' | 'amber' | 'emerald';
  marketTitle: string;
  address: string;
  askingPrice: number;
  askingPriceLabel: string;
  cleanbiScore: number;
  cleanbiGrade: 'A' | 'B' | 'C';
  keyMetrics: readonly string[];
  plainEnglishVerdict: string;
  simPrefill: {
    askingPrice: number;
    monthlyGrossRevenue: number;
    monthlyRent: number;
    downPaymentPercent: number;
    sbaRatePercent: number;
    capexDeduction: number;
  };
}

export const PROVEN_CASE_STUDIES: readonly ProvenCaseStudy[] = [
  {
    id: 'houston-metro-pass',
    basis: 'illustrative_example',
    verdictBadge: 'Walk away',
    tone: 'danger',
    marketTitle: 'Houston Metro Store',
    address: 'Houston Metro Laundromat (Anonymized Deal #104), Houston, TX 77036',
    askingPrice: 650_000,
    askingPriceLabel: 'Asking $650,000',
    cleanbiScore: 61,
    cleanbiGrade: 'C',
    keyMetrics: ['CLEANBI™ 61 (C)', 'DSCR 1.08x', 'Rent 28% of Gross'],
    plainEnglishVerdict:
      'Pass or Renegotiate -$140k. Rent above 25% capped the grade at B and failed SBA 1.25x DSCR.',
    simPrefill: {
      askingPrice: 650_000,
      monthlyGrossRevenue: 25_000,
      monthlyRent: 7_000,
      downPaymentPercent: 20,
      sbaRatePercent: 10.25,
      capexDeduction: 45_000,
    },
  },
  {
    id: 'phoenix-suburb-retool',
    basis: 'illustrative_example',
    verdictBadge: 'Retool for equity',
    tone: 'amber',
    marketTitle: 'Phoenix Suburb Store',
    address: 'Phoenix Suburb Laundromat (Anonymized Deal #219), Mesa, AZ 85201',
    askingPrice: 420_000,
    askingPriceLabel: 'Asking $420,000',
    cleanbiScore: 76,
    cleanbiGrade: 'B',
    keyMetrics: ['CLEANBI™ 76 (B)', '3.4★ Rivals w/ Broken Dryers'],
    plainEnglishVerdict:
      'Buy at $365k + 200G Retool. Capturing rival dryer complaints adds +$110k in exit equity.',
    simPrefill: {
      askingPrice: 420_000,
      monthlyGrossRevenue: 22_000,
      monthlyRent: 4_100,
      downPaymentPercent: 20,
      sbaRatePercent: 10.25,
      capexDeduction: 55_000,
    },
  },
  {
    id: 'dfw-sba-winner',
    basis: 'illustrative_example',
    verdictBadge: 'Bank-ready',
    tone: 'emerald',
    marketTitle: 'Dallas-Fort Worth Store',
    address: 'Dallas-Fort Worth Laundromat (Anonymized Deal #312), Dallas, TX 75201',
    askingPrice: 790_000,
    askingPriceLabel: 'Asking $790,000',
    cleanbiScore: 91,
    cleanbiGrade: 'A',
    keyMetrics: ['CLEANBI™ 91 (A)', 'DSCR 1.48x', '15-Yr Lease'],
    plainEnglishVerdict:
      'Move Fast (SBA 7(a) Ready). High renter density (67%) and clean water-bill verification support 4.5+ TPD.',
    simPrefill: {
      askingPrice: 790_000,
      monthlyGrossRevenue: 37_000,
      monthlyRent: 5_900,
      downPaymentPercent: 20,
      sbaRatePercent: 10.25,
      capexDeduction: 0,
    },
  },
] as const;

export const GRAND_STAGE_COMPLIANCE_NOTICE =
  'Brokerage Compliance Notice: WashBizHub valuations, offer ladders, and negotiation scripts are analytical decision-support tools only. Formal listing agreements, Letters of Intent (LOIs), and final offers routed through Grand Stage Exits require managing principal review and signature.';

export const LEGAL_COPY = {
  trademarkFooter: 'WashBizHub™ and CLEANBI™ are trademarks of WashBizHub.',
  notFinancialAdvice:
    'WashBizHub™ provides analytical underwriting tools and market estimates for informational purposes only and does not provide legal, tax, brokerage, or financial advice.',
  grandStageComplianceNotice: GRAND_STAGE_COMPLIANCE_NOTICE,
  refundGuarantee:
    '30-day money-back guarantee on Pro subscriptions and paid underwriting reports if the analysis is not useful.',
} as const;

export const LOGO_ASSETS = {
  horizontal: '/assets/aistudio/washbizhub_horizontal_trimmed.png',
  stacked: '/assets/aistudio/wbh_logo_cemoressed_940410d5.png',
  transparent: '/assets/aistudio/logo_transparent_5bda2acb.webp',
  icon: '/assets/aistudio/Untitled_design__7__b0a8918b.png',
} as const;

export const FOUNDER_GENERATIONS = [
  {
    generation: 'First Generation',
    name: 'Grandpa Jerry',
    role: 'Original Family Operator',
    summary:
      'Built our family foundation on the laundromat floor—learning firsthand how foot traffic, water meters, lease terms, and machine uptime make or break cash flow.',
  },
  {
    generation: 'Second Generation',
    name: 'Guy Kremers',
    role: 'Multi-Store Operator & Equipment Veteran',
    summary:
      'Spent decades operating, retooling, and evaluating stores across real markets—reconciling listing pro-formas against verified utility-bill and lease reality.',
  },
  {
    generation: 'Third Generation',
    name: 'Nicholas Kremers',
    role: 'Founder of WashBizHub & Co-Author of The Laundromat Doctrine',
    summary:
      'Built and designed laundromats from bare concrete, rebuilt commercial washers and dryers by hand, engineered CLEANBI™, and leads an 84,000+ operator community.',
  },
] as const;

export interface OutcomePillar {
  index: string;
  title: string;
  outcome: string;
  description: string;
  ctaLabel: string;
  targetPath: string;
}

export const SIX_OUTCOME_PILLARS: readonly OutcomePillar[] = [
  {
    index: '01',
    title: 'Analyze',
    outcome: 'Buy confidence & reduced risk',
    description:
      'Grade any U.S. address in 30 seconds with Census renter density, 1/3/5-mile rival vulnerabilities, and plain-English next moves.',
    ctaLabel: 'Run CLEANBI™ Grade',
    targetPath: '#hero-heading',
  },
  {
    index: '02',
    title: 'Finance',
    outcome: 'Unlock bankable SBA & equipment deals',
    description:
      'Stress-test 1.25x SBA 7(a) DSCR floors, 10% equity injection rules, and 25-year real estate amortization before approaching lenders.',
    ctaLabel: 'Open Funding & SBA Math',
    targetPath: '/funding',
  },
  {
    index: '03',
    title: 'Buy',
    outcome: 'Spot hidden lease traps & overstated cash',
    description:
      'Audit 19 field, lease, serial-plate, and municipal water-bill checkpoints to calculate exact CapEx deductions and LOI retrades.',
    ctaLabel: 'Launch Due-Diligence Dossier',
    targetPath: '/due-diligence',
  },
  {
    index: '04',
    title: 'Build',
    outcome: 'Avoid concrete, utility & mix mistakes',
    description:
      'Size hot-water boilers, drain troughs, electrical panels, and machine capacity mix accurately before pouring a yard of concrete.',
    ctaLabel: 'Open Buildout Calculator',
    targetPath: '/buildout-calculator',
  },
  {
    index: '05',
    title: 'Operate',
    outcome: 'Maximize turns per day & uptime',
    description:
      'Track utility-to-gross ratios, catch silent water leaks with bill OCR, and diagnose 2,000+ washer/dryer fault codes with OEM parts links.',
    ctaLabel: 'Open Store Command',
    targetPath: '/store-command',
  },
  {
    index: '06',
    title: 'Scale',
    outcome: 'Command peak exit multiples',
    description:
      'Model what-if NOI and retool equity lifts, benchmark exit multiples, and prepare confidential broker-ready documentation for top-dollar exits.',
    ctaLabel: 'Model Your Exit Value',
    targetPath: '/sell',
  },
] as const;

export interface EngineRoomTool {
  id: string;
  name: string;
  category: string;
  description: string;
  actionLabel: string;
  path: string;
}

export const ENGINE_ROOM_ARSENAL: readonly EngineRoomTool[] = [
  {
    id: 'cleanbi',
    name: 'CLEANBI™',
    category: 'Location Intelligence',
    description: `17-factor address scoring across ${LIVE_DATASET_TELEMETRY.mappedStoresFormatted} mapped laundromats with live Census demographics, rival weaknesses, and red-flag grade caps.`,
    actionLabel: 'Grade an Address',
    path: '#hero-heading',
  },
  {
    id: 'due-diligence',
    name: 'Due Diligence Auditor',
    category: 'Field & Lease Ledger',
    description:
      '19-point field and lease inspection dossier covering lease traps, mechanicals, serial-plate age, silent competition, and water-bill verification.',
    actionLabel: 'Open Audit Dossier',
    path: '/due-diligence',
  },
  {
    id: 'deal-simulator-pro',
    name: 'Deal Simulator Pro',
    category: 'SBA & Valuation Engine',
    description:
      'Model deals up to $3.5M with 4 live SBA underwriting guardrails, 5-tier equipment depreciation floor, and 25-year real estate mode.',
    actionLabel: 'Launch Simulator Pro',
    path: '/deal-analyzer',
  },
  {
    id: 'grand-stage-exits',
    name: 'Grand Stage Exits & Marketplace',
    category: 'Brokerage & Deal Flow',
    description:
      'Confidential store valuations, NDA and proof-of-funds buyer matching, and principal-reviewed brokerage advisory for clean acquisitions and exits.',
    actionLabel: 'Visit Advisory Desk',
    path: '/broker',
  },
  {
    id: 'sba-funding-desk',
    name: 'SBA Funding Desk',
    category: 'Capital & Equipment',
    description:
      'Direct commercial lender introductions for SBA 7(a) acquisitions, real estate purchases, and commercial equipment retool financing.',
    actionLabel: 'Explore Funding Hub',
    path: '/funding',
  },
  {
    id: 'service-guy-ai',
    name: 'Service Guy AI',
    category: 'Fleet Diagnostics',
    description:
      '2,000+ commercial washer and dryer fault codes with root-cause repair workflows, cost estimators, and direct OEM/distributor parts links.',
    actionLabel: 'Search Error Codes',
    path: '/error-codes',
  },
  {
    id: 'templates',
    name: 'Templates',
    category: 'Lender-Ready Workbooks',
    description:
      'Publication-grade SBA business plan, startup buildout budget, and equipment planning workbooks built for credit committees and landlords.',
    actionLabel: 'Browse Workbooks',
    path: '/templates',
  },
  {
    id: 'laundromat-doctrine',
    name: 'The Laundromat Doctrine',
    category: 'Operator Playbook',
    description:
      'The definitive field manual co-authored by Nicholas Kremers and Laundromat Larry Larsen—codifying underwriting, lease defense, and operations.',
    actionLabel: 'Explore the Book',
    path: '#the-laundromat-doctrine',
  },
  {
    id: 'calculators',
    name: 'Calculators',
    category: 'Operations & Buildout',
    description:
      'Utility-to-gross bill OCR scanner, metered water-bill cross-check, turns-per-day tracker, pickup & delivery profit modeler, and mechanical sizing.',
    actionLabel: 'Open Store Command',
    path: '/store-command',
  },
] as const;

export const FOUNDER_SPOTLIGHT = {
  eyebrow: "Built By One of the Industry's Most Experienced Operators",
  name: 'Nicholas Kremers',
  title: 'Third-Generation Operator · Founder of WashBizHub & CLEANBI™ · Grand Stage Exits',
  summary:
    'Nicholas Kremers did not learn laundromats from a spreadsheet. Raised inside a three-generation operating family, he has designed and built laundromats from bare concrete, torn down and rebuilt commercial equipment by hand, operated stores in real markets, built an 84,000+ member operator community, created institutional underwriting systems, and built the marketplace and brokerage infrastructure connecting serious buyers and sellers.',
  credentials: [
    {
      label: 'Built & Designed From Bare Concrete',
      detail:
        'Laid out, engineered, and built commercial laundromats from bare concrete slabs—drains, gas mains, boilers, electrical panels, and machine mix.',
    },
    {
      label: 'Rebuilt Commercial Equipment',
      detail:
        'Hands-on rebuild experience on commercial washers, dryers, bearings, seals, inverters, and water valves across real operating floors.',
    },
    {
      label: 'Multi-Generation Store Operations',
      detail:
        'Operated stores alongside three generations of family veterans—reconciling daily coin/card collections, utility ratios, and turns per day.',
    },
    {
      label: '84,000+ Member Operator Community',
      detail:
        'Built and leads one of the largest active laundromat owner, buyer, broker, and technician communities in the industry.',
    },
    {
      label: 'Created Institutional Underwriting Systems',
      detail:
        'Engineered CLEANBI™, Deal Simulator Pro, the 19-point Due Diligence Auditor, and co-authored The Laundromat Doctrine with Laundromat Larry Larsen.',
    },
    {
      label: 'Marketplace & Brokerage Infrastructure',
      detail:
        'Built WashBizHub deal infrastructure and advises on confidential acquisitions and exits through Grand Stage Exits.',
    },
  ],
} as const;

export const LARRY_LARSEN_ENDORSEMENT = {
  quote:
    "WashBizHub is the most complete platform I've found for laundromat operators. The CLEANBI score and calculator suite alone are worth the subscription price.",
  author: 'Larry Larsen',
  attribution: 'Co-author of The Laundromat Doctrine with Nick Kremers.',
} as const;

export interface FaqItem {
  question: string;
  answer: string;
}

export const HOMEPAGE_FAQS: readonly FaqItem[] = [
  {
    question: 'Is the free grade really free?',
    answer:
      'Yes. Enter any U.S. address and get an instant A–C CLEANBI™ grade covering renter density, local competition, and household income in about 30 seconds—no signup and no credit card required.',
  },
  {
    question: 'Where does the data come from?',
    answer:
      'CLEANBI™ combines U.S. Census demographic profiles (renter share, household income, and population density), our nationwide store competition database, municipal utility rate schedules, and field-tested SBA underwriting benchmarks.',
  },
  {
    question: "How does WashBizHub work alongside a broker's listing package?",
    answer:
      'Brokers supply the marketing offering memorandum (OM) and seller disclosures, while WashBizHub independently benchmarks 1/3/5-mile U.S. Census demographics, competitor saturation, utility ratios, and SBA 1.25x DSCR so buyers and brokers close cleaner, faster deals.',
  },
  {
    question: "What's in the $129 Acquisition Memo?",
    answer:
      'The Acquisition Memo includes the complete CLEANBI™ location dossier, competitive radius audit, SDE and valuation multiple range, lease-risk flags, water-bill revenue verification guide, and a step-by-step due-diligence punch list.',
  },
  {
    question: "What if it's not useful?",
    answer:
      'We stand behind every paid report and Pro membership with a straightforward 30-day money-back guarantee. If the underwriting does not help you evaluate your deal, email us for a full refund.',
  },
  {
    question: 'Are you a broker? Is there a conflict of interest?',
    answer:
      'Straight answer: WashBizHub is independently owned by Nick Kremers, and Nick is also an independently contracted business broker with Grand Stage Exits, so he may earn a commission if you buy or sell a Grand Stage Exits listing. That is exactly why CLEANBI™ and the valuation math are published and applied the same way to every deal, Grand Stage listings included. Run them on any listing from any broker and judge the numbers yourself.',
  },
  {
    question: 'Is this financial advice?',
    answer:
      'No. WashBizHub™ provides data, underwriting models, and operator benchmarks for informational decision support. Always verify financials with municipal utility bills, tax returns, a CPA, and legal counsel before closing.',
  },
] as const;
