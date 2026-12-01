/**
 * Single Source of Truth for WashBizHub brand copy, verified metrics,
 * legal/trademark disclosures, founder story, endorsement, and FAQs.
 */

export const BRAND_NAME = 'WashBizHub';
export const SCORE_NAME = 'CLEANBI';
export const OPERATOR_NAME = 'Nicholas Kremers';
export const SITE_DOMAIN = 'washbizhub.com';
export const POLICY_EFFECTIVE_DATE = 'November 2026';
export const ADMIN_ALERT_EMAIL = 'thelaundromatfb@gmail.com';
export const SUPPORT_EMAIL = 'nick@washbizhub.com';

export const VERIFIED_METRICS = {
  facebookCommunityMembers: '84,000+',
  laundromatsMapped: '35,000+',
  bookTitle: 'The Laundromat Doctrine',
} as const;

export const LEGAL_COPY = {
  trademarkFooter: 'WashBizHub™ and CLEANBI™ are trademarks of WashBizHub.',
  notFinancialAdvice:
    'WashBizHub™ provides analytical underwriting tools and market estimates for informational purposes only and does not provide legal, tax, brokerage, or financial advice.',
  refundGuarantee:
    '30-day money-back guarantee on Pro subscriptions and paid underwriting reports if the analysis is not useful.',
} as const;

export const LOGO_ASSETS = {
  horizontal: '/assets/aistudio/washbizhub_horizontal_trimmed.png',
  stacked: '/assets/aistudio/wbh_logo_cemoressed_940410d5.png',
  transparent: '/assets/aistudio/logo_transparent_5bda2acb.png',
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
      'Spent decades operating, retooling, and evaluating stores across real markets—separating broker pro-forma projections from verified utility-bill reality.',
  },
  {
    generation: 'Third Generation',
    name: 'Nick Kremers',
    role: 'Founder of WashBizHub & Co-Author of The Laundromat Doctrine',
    summary:
      'Turned three generations of floor-level underwriting discipline into CLEANBI™ and an operator-first platform built with zero broker bias—so buyers verify the location before writing an offer.',
  },
] as const;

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
      'CLEANBI™ combines U.S. Census demographic profiles (renter share, household income, and density), our database of 35,000+ mapped laundromats, and three generations of operator benchmarks.',
  },
  {
    question: 'How is this different from what a broker gives me?',
    answer:
      'Listing packets are written to sell a store at the highest price. WashBizHub is operator-first with no broker bias—giving you independent location grading, water-bill verification checklists, and cash-flow stress testing before you sign an LOI.',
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
    question: 'Is this financial advice?',
    answer:
      'No. WashBizHub™ provides independent data, underwriting models, and operator benchmarks for informational decision support. Always verify financials with municipal utility bills, tax returns, a CPA, and legal counsel before closing.',
  },
] as const;
