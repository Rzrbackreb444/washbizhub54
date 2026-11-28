/**
 * Single Source of Truth for WashBizHub pricing tiers across
 * the public homepage, checkout flows, and automated email receipts.
 */

export type PricingTierId =
  | 'free_grade'
  | 'full_cleanbi'
  | 'acquisition_memo'
  | 'buyer_bundle'
  | 'pro_monthly'
  | 'broker_elite';

export interface PricingTier {
  id: PricingTierId;
  name: string;
  priceDollars: number;
  billingLabel: string;
  priceDisplay: string;
  highlightLabel?: string;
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
    billingLabel: 'No signup required',
    priceDisplay: '$0',
    summary: 'Instant A–C CLEANBI™ grade on any U.S. address in about 30 seconds.',
    features: [
      'A–C CLEANBI™ location grade',
      'Renter density & household income snapshot',
      'Nearby competitor count & key next-step checks',
    ],
    ctaLabel: 'Get my free grade',
    isRecurring: false,
  },
  full_cleanbi: {
    id: 'full_cleanbi',
    name: 'Full CLEANBI Report',
    priceDollars: 49,
    billingLabel: 'One-time per address',
    priceDisplay: '$49',
    summary: 'Deep-dive demographic, competitor radius, and lease-ceiling breakdown.',
    features: [
      'Full 100-point CLEANBI™ factor breakdown',
      '1-mile, 3-mile & 5-mile competitor saturation map',
      'Target rent-to-revenue ceiling & vend pricing range',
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
    summary: 'Complete buyer-side underwriting memo built before you submit an LOI.',
    features: [
      'Everything in the Full CLEANBI™ Report',
      'SDE multiple range & water-bill audit worksheet',
      'Lease red-flag review & 45-point due-diligence checklist',
    ],
    ctaLabel: 'Order Acquisition Memo — $129',
    isRecurring: false,
  },
  buyer_bundle: {
    id: 'buyer_bundle',
    name: 'Buyer Bundle',
    priceDollars: 249,
    billingLabel: 'Memo + SBA Lender Pack',
    priceDisplay: '$249',
    highlightLabel: 'Save $59',
    summary: 'Acquisition Memo paired with an SBA-ready lender underwriting package.',
    features: [
      'Full Acquisition Memo & CLEANBI™ dossier',
      'SBA 7(a) / 504 DSCR lender-ready projection pack',
      'Equipment replacement & retool CapEx schedule',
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
    summary: '5 Acquisition Memos included every month plus 30-day money-back guarantee.',
    features: [
      '5 Acquisition Memos included monthly',
      'Unlimited CLEANBI™ grades & deal simulator runs',
      '30-day money-back guarantee',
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
    summary: 'For multi-store operators, advisors, and commercial laundromat brokers.',
    features: [
      'Unlimited CLEANBI™ reports & BOV packages',
      'Broker Desk CRM sync & buyer-matching workflows',
      'Priority partner underwriting & funding desk access',
    ],
    ctaLabel: 'Start Broker / Elite — $399/mo',
    isRecurring: true,
  },
};

export const PRICE_LADDER_ORDER: readonly PricingTierId[] = [
  'free_grade',
  'full_cleanbi',
  'acquisition_memo',
  'buyer_bundle',
];

export const PRO_COMPARISON_LINE =
  'Comparing several deals? Pro is $149/mo with 5 Memos included and a 30-day money-back guarantee.';
