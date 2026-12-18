import { DISTRIBUTION_GROUPS } from './brand-constants.ts';
import type { SchemaFaqPair } from '../lib/seo-schemas.ts';

export type SponsorshipNetworkScope = 'flagship_84k' | 'full_network_117k';
export type SponsorshipTermMonths = 1 | 3 | 6 | 12;

export interface SponsorshipPlacementSpec {
  id:
    | 'cover-takeover'
    | 'single-post'
    | 'pinned-post'
    | 'monthly-4pack'
    | 'video-spotlight'
    | 'full-takeover-bundle'
    | 'category-exclusivity';
  name: string;
  shortLabel: string;
  cadence: string;
  flagshipPriceUsd: number;
  fullNetworkPriceUsd: number;
  recommendedFlag?: boolean;
  inventoryLimit: string;
  bestFor: string;
  summary: string;
  deliverables: readonly string[];
  creativeSpec: string;
}

export interface SponsorshipGroupProfile {
  name: string;
  memberCountLabel: string;
  memberCountNumeric: number;
  url: string;
  audienceFocus: string;
  idealAdvertisers: string;
}

export const SPONSORSHIP_NETWORK_GROUPS: readonly SponsorshipGroupProfile[] = [
  {
    name: DISTRIBUTION_GROUPS[0].name,
    memberCountLabel: '84,000+ members',
    memberCountNumeric: 84000,
    url: DISTRIBUTION_GROUPS[0].href,
    audienceFocus:
      'Active laundromat owners, multi-store operators, SBA-qualified buyers, commercial brokers, and service technicians.',
    idealAdvertisers:
      'Equipment distributors, POS & card payment systems, SBA lenders, vending & chemical suppliers, insurance brokers.',
  },
  {
    name: DISTRIBUTION_GROUPS[1].name,
    memberCountLabel: '~33,000 members',
    memberCountNumeric: 33000,
    url: DISTRIBUTION_GROUPS[1].href,
    audienceFocus:
      'Deal-stage buyers and sellers trading laundromats, used commercial washers/dryers, parts, and route businesses nationwide.',
    idealAdvertisers:
      'Brokerages, retooling & rigging crews, used equipment dealers, financing partners, due-diligence services.',
  },
  {
    name: DISTRIBUTION_GROUPS[2].name,
    memberCountLabel: 'Operator Growth Cohort',
    memberCountNumeric: 4000,
    url: DISTRIBUTION_GROUPS[2].href,
    audienceFocus:
      'Growth-focused operators scaling Wash-Dry-Fold (WDF), pickup & delivery (PUD), commercial accounts, and store modernization.',
    idealAdvertisers:
      'WDF & delivery software, marketing agencies, chemical/supply brands, commercial account consultants.',
  },
] as const;

export const SPONSORSHIP_TOTAL_MEMBERS_LABEL = '117,000+';

export const SPONSORSHIP_TERM_DISCOUNTS: Record<
  SponsorshipTermMonths,
  { label: string; discountPct: number; note: string }
> = {
  1: { label: '1 Month', discountPct: 0, note: 'Standard single-campaign rate' },
  3: { label: '3 Months (Quarterly)', discountPct: 10, note: 'Save 10% · Priority calendar hold' },
  6: { label: '6 Months', discountPct: 15, note: 'Save 15% · Bi-monthly creative swap' },
  12: { label: '12 Months (Annual)', discountPct: 20, note: 'Save 20% · First right of renewal' },
};

export const SPONSORSHIP_PLACEMENTS: readonly SponsorshipPlacementSpec[] = [
  {
    id: 'cover-takeover',
    name: 'Group Cover Image Banner Takeover',
    shortLabel: 'Cover Image Takeover',
    cadence: '30 Days',
    flagshipPriceUsd: 2500,
    fullNetworkPriceUsd: 3500,
    inventoryLimit: '1 sponsor / month',
    bestFor: 'Maximum brand authority, trade-show promos, nationwide product launches',
    summary:
      'Own the primary top-of-group billboard every member sees on desktop and mobile visits for 30 straight days, paired with a clickable UTM offer link in the banner caption.',
    deliverables: [
      '30-day exclusive Group Cover Image placement (1640 × 856 px)',
      'Clickable offer copy & UTM-tracked link in the cover photo description',
      'Pinned welcome/about-section partner credit during your 30-day flight',
      'Optional mid-month creative refresh for multi-month partners',
    ],
    creativeSpec: '1640 × 856 px PNG/JPG (<5 MB) · Keep logos & CTA inside 1280 × 620 px center safe zone',
  },
  {
    id: 'single-post',
    name: 'Single Sponsored Feed Post',
    shortLabel: 'Sponsored Post',
    cadence: 'Per Post',
    flagshipPriceUsd: 495,
    fullNetworkPriceUsd: 695,
    inventoryLimit: 'Max 3 / week',
    bestFor: 'Testing an offer, promoting a webinar, announcing regional distributor inventory',
    summary:
      'Admin-approved native sponsored post published during peak operator hours with rich media, direct landing page CTA, and clean comment moderation.',
    deliverables: [
      '1 native sponsored post published at peak Tuesday–Thursday operator hours',
      'Up to 4 high-res photos, carousel graphic, or native video clip (up to 3 min)',
      'Direct clickable CTA URL + UTM parameters for lead attribution',
      'Clearly labeled Sponsored Partner disclosure per FTC & Meta guidelines',
    ],
    creativeSpec: '1080 × 1080 px square or 1200 × 628 px landscape + 120–220 word direct-response copy',
  },
  {
    id: 'pinned-post',
    name: 'Pinned / Featured Sponsored Post',
    shortLabel: '7-Day Pinned Featured Post',
    cadence: '7 Days',
    flagshipPriceUsd: 950,
    fullNetworkPriceUsd: 1250,
    inventoryLimit: 'Max 2 / week',
    bestFor: 'Lead magnets, financing promos, limited-time equipment rebates, event registration',
    summary:
      'Locked into the Facebook Group Featured slot at the top of the feed for 7 full days so returning owners and new buyers see your offer before scrolling.',
    deliverables: [
      '1 native sponsored post locked in the top Featured carousel for 7 full days',
      'Priority comment visibility so your sales team can answer operator questions live',
      'Custom headline hook reviewed by WashBizHub for laundromat-operator resonance',
      '7-day engagement & link-click check-in summary',
    ],
    creativeSpec: '1080 × 1080 px or 16:9 image/video + single clear offer CTA',
  },
  {
    id: 'monthly-4pack',
    name: 'Monthly 4-Pack Sponsored Posts',
    shortLabel: '4-Pack Monthly Posts',
    cadence: '4 Posts / Mo',
    flagshipPriceUsd: 1650,
    fullNetworkPriceUsd: 2250,
    inventoryLimit: '4 brands / month',
    bestFor: 'Consistent weekly lead flow, multi-angle product education, seasonal campaigns',
    summary:
      'Four scheduled sponsored posts per month (1 per week) at a 17–19% savings over single-post rates, allowing creative rotation and retargeting consistency.',
    deliverables: [
      '4 native sponsored posts per month (1/week cadence across 4 consecutive weeks)',
      'Rotate up to 4 different angles (case study, product demo, promo, buyer FAQ)',
      'Saves $330/mo (Flagship) or $530/mo (Full Network) vs. single-post booking',
      'Reserved weekly slots locked on the WashBizHub editorial calendar',
    ],
    creativeSpec: 'Up to 4 unique image/video sets submitted 48 hours before each weekly slot',
  },
  {
    id: 'video-spotlight',
    name: 'Founder Video Demo / Live AMA Spotlight',
    shortLabel: 'Founder Video / AMA Spotlight',
    cadence: 'Per Session',
    flagshipPriceUsd: 1800,
    fullNetworkPriceUsd: 2200,
    inventoryLimit: '2 sessions / month',
    bestFor: 'High-ticket hardware, SaaS demos, SBA lenders, new equipment lines',
    summary:
      '15–30 minute co-hosted product walkthrough or live Q&A interview with Nicholas Kremers, published natively to the community and pinned to Featured for 7 days.',
    deliverables: [
      '15–30 minute pre-recorded demo or Live AMA co-hosted with Nicholas Kremers',
      'Native video upload + 7-day Featured pin for maximum watch time',
      'Pre-event reminder post 48 hours before broadcast',
      'Full permission to repurpose clips on your own website, LinkedIn, and YouTube',
    ],
    creativeSpec: '1080p webcam/screen-share prep call + 3–5 operator-focused talking points',
  },
  {
    id: 'full-takeover-bundle',
    name: 'Full-Network Takeover Bundle',
    shortLabel: 'Full-Network Takeover Bundle',
    cadence: 'Monthly Package',
    flagshipPriceUsd: 4500,
    fullNetworkPriceUsd: 4500,
    recommendedFlag: true,
    inventoryLimit: '1 flagship partner / month',
    bestFor: 'Category leaders wanting total 117,000+ member visibility across every touchpoint',
    summary:
      'Our highest-converting sponsorship tier: 30-day Cover Image Takeover across all 3 Facebook groups, 4 Sponsored Posts (2 pinned to Featured for 7 days each), and a WashBizHub.com partner callout.',
    deliverables: [
      '30-day Cover Image Banner Takeover across ALL 3 Facebook groups (117,000+ reach)',
      '4 Sponsored Posts across the full network (including 2 Pinned Featured 7-Day slots)',
      'WashBizHub.com partner spotlight mention & tracked referral URL',
      'Saves $1,750+ vs. booking placements separately · Eligible for 10%–20% multi-month discounts',
    ],
    creativeSpec: '1 Cover Banner (1640 × 856 px) + 4 post assets + target UTM landing URL',
  },
  {
    id: 'category-exclusivity',
    name: 'Category Exclusivity Lock (Add-On)',
    shortLabel: 'Category Exclusivity Lock',
    cadence: 'Monthly Add-On',
    flagshipPriceUsd: 1500,
    fullNetworkPriceUsd: 1500,
    inventoryLimit: '1 brand / category',
    bestFor: 'POS/card systems, OEM washer brands, SBA lenders, soap/vending, insurance',
    summary:
      'Lock direct competitors in your exact commercial laundry vertical out of paid Facebook group placements for the duration of your active sponsorship.',
    deliverables: [
      '100% paid-placement exclusivity in your defined vendor vertical',
      'Zero competing sponsor posts or cover banners during your contracted months',
      'First right of refusal to renew exclusivity 15 days before term end',
    ],
    creativeSpec: 'Defined at booking (e.g., Card/POS, Equipment OEM, SBA Lending, Chemicals, Insurance)',
  },
] as const;

export const SPONSOR_CATEGORIES = [
  'Commercial Laundry Equipment / Distributor',
  'Payment Systems / POS / Card Readers',
  'SBA & Commercial Lending / Financing',
  'WDF / Pickup & Delivery Software',
  'Chemicals, Vending & Store Supplies',
  'Brokerage / Real Estate / Advisory',
  'Insurance, Security & Store Services',
  'Other Laundromat Vendor',
] as const;

export type SponsorCategory = (typeof SPONSOR_CATEGORIES)[number];

export interface SponsorshipQuoteInput {
  mode: 'bundle' | 'custom';
  networkScope: SponsorshipNetworkScope;
  includeCoverTakeover: boolean;
  sponsoredPostsPerMonth: number;
  pinnedPostsPerMonth: number;
  includeVideoSpotlight: boolean;
  includeCategoryExclusivity: boolean;
  termMonths: SponsorshipTermMonths;
}

export interface SponsorshipLineItem {
  label: string;
  detail: string;
  monthlyUsd: number;
}

export interface SponsorshipQuoteResult {
  mode: 'bundle' | 'custom';
  networkScope: SponsorshipNetworkScope;
  networkLabel: string;
  audienceReachNumeric: number;
  termMonths: SponsorshipTermMonths;
  discountPct: number;
  lineItems: SponsorshipLineItem[];
  monthlySubtotalUsd: number;
  monthlyDiscountUsd: number;
  monthlyNetUsd: number;
  contractTotalUsd: number;
  totalSavingsUsd: number;
  estimatedMonthlyImpressionsLow: number;
  estimatedMonthlyImpressionsHigh: number;
  estimatedCpmUsd: number;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Pure deterministic pricing engine for WashBizHub Facebook Group sponsorships.
 * Supports either the all-inclusive Full-Network Takeover Bundle or an a-la-carte
 * custom mix across Flagship (84k) vs. Full 3-Group Network (117k+), automatically
 * applying the 4-pack post rate and multi-month term discounts.
 */
export function calculateSponsorshipQuote(input: SponsorshipQuoteInput): SponsorshipQuoteResult {
  const effectiveScope: SponsorshipNetworkScope =
    input.mode === 'bundle' ? 'full_network_117k' : input.networkScope;
  const isFullNetwork = effectiveScope === 'full_network_117k';
  const audienceReachNumeric = isFullNetwork ? 117000 : 84000;
  const networkLabel = isFullNetwork
    ? 'Full 3-Group Network (117,000+ Members)'
    : 'Flagship Group Only (84,000+ Members)';

  const termMonths: SponsorshipTermMonths =
    input.termMonths === 3 || input.termMonths === 6 || input.termMonths === 12
      ? input.termMonths
      : 1;
  const discountPct = SPONSORSHIP_TERM_DISCOUNTS[termMonths].discountPct;

  const lineItems: SponsorshipLineItem[] = [];
  let impressionsLow = 0;
  let impressionsHigh = 0;

  if (input.mode === 'bundle') {
    lineItems.push({
      label: 'Full-Network Takeover Bundle',
      detail: '30-Day Cover Image (3 groups) + 4 Sponsored Posts (2 Pinned 7 Days) + Site Spotlight',
      monthlyUsd: 4500,
    });
    impressionsLow += 65000;
    impressionsHigh += 125000;

    if (input.includeVideoSpotlight) {
      lineItems.push({
        label: 'Founder Video Demo / Live AMA Spotlight',
        detail: 'Co-hosted walkthrough with Nicholas Kremers, pinned 7 days across all 3 groups',
        monthlyUsd: 2200,
      });
      impressionsLow += 18000;
      impressionsHigh += 34000;
    }

    if (input.includeCategoryExclusivity) {
      lineItems.push({
        label: 'Category Exclusivity Lock',
        detail: 'Blocks direct vertical competitors from paid placements during your flight',
        monthlyUsd: 1500,
      });
    }
  } else {
    const postsCount = clampInt(input.sponsoredPostsPerMonth, 0, 8);
    const pinnedCount = clampInt(input.pinnedPostsPerMonth, 0, 4);

    if (input.includeCoverTakeover) {
      const price = isFullNetwork ? 3500 : 2500;
      lineItems.push({
        label: 'Group Cover Image Banner Takeover (30 Days)',
        detail: isFullNetwork
          ? '1640 × 856 px banner across all 3 Facebook groups + clickable caption CTA'
          : '1640 × 856 px banner in Flagship 84k group + clickable caption CTA',
        monthlyUsd: price,
      });
      impressionsLow += isFullNetwork ? 38000 : 28000;
      impressionsHigh += isFullNetwork ? 72000 : 52000;
    }

    if (postsCount > 0) {
      const singleUnit = isFullNetwork ? 695 : 495;
      const fourPackPrice = isFullNetwork ? 2250 : 1650;
      const packs = Math.floor(postsCount / 4);
      const remainder = postsCount % 4;
      const postsMonthly = packs * fourPackPrice + remainder * singleUnit;
      const detail =
        packs > 0
          ? `${postsCount} posts/mo (${packs}× 4-Pack bundle rate applied${remainder > 0 ? ` + ${remainder} extra` : ''})`
          : `${postsCount} native feed ${postsCount === 1 ? 'post' : 'posts'}/mo at $${singleUnit.toLocaleString()}/post`;
      lineItems.push({
        label: 'Sponsored Feed Posts',
        detail,
        monthlyUsd: postsMonthly,
      });
      impressionsLow += postsCount * (isFullNetwork ? 5200 : 3800);
      impressionsHigh += postsCount * (isFullNetwork ? 9800 : 7200);
    }

    if (pinnedCount > 0) {
      const pinnedUnit = isFullNetwork ? 1250 : 950;
      lineItems.push({
        label: 'Pinned / Featured Posts (7 Days Each)',
        detail: `${pinnedCount} top-of-group Featured ${pinnedCount === 1 ? 'slot' : 'slots'}/mo at $${pinnedUnit.toLocaleString()}/wk`,
        monthlyUsd: pinnedCount * pinnedUnit,
      });
      impressionsLow += pinnedCount * (isFullNetwork ? 9500 : 7200);
      impressionsHigh += pinnedCount * (isFullNetwork ? 17500 : 13200);
    }

    if (input.includeVideoSpotlight) {
      const videoUnit = isFullNetwork ? 2200 : 1800;
      lineItems.push({
        label: 'Founder Video Demo / Live AMA Spotlight',
        detail: '15–30 min co-hosted demo with Nicholas Kremers + 7-day Featured pin',
        monthlyUsd: videoUnit,
      });
      impressionsLow += isFullNetwork ? 18000 : 13500;
      impressionsHigh += isFullNetwork ? 34000 : 25000;
    }

    if (input.includeCategoryExclusivity) {
      lineItems.push({
        label: 'Category Exclusivity Lock',
        detail: 'Blocks competing brands in your vertical during active campaign months',
        monthlyUsd: 1500,
      });
    }
  }

  const monthlySubtotalUsd = lineItems.reduce((sum, item) => sum + item.monthlyUsd, 0);
  const monthlyDiscountUsd = Math.round((monthlySubtotalUsd * discountPct) / 100);
  const monthlyNetUsd = Math.max(0, monthlySubtotalUsd - monthlyDiscountUsd);
  const contractTotalUsd = monthlyNetUsd * termMonths;
  const totalSavingsUsd = monthlyDiscountUsd * termMonths;

  const midImpressions = (impressionsLow + impressionsHigh) / 2;
  const estimatedCpmUsd =
    midImpressions > 0 && monthlyNetUsd > 0
      ? Math.round((monthlyNetUsd / (midImpressions / 1000)) * 10) / 10
      : 0;

  return {
    mode: input.mode,
    networkScope: effectiveScope,
    networkLabel,
    audienceReachNumeric,
    termMonths,
    discountPct,
    lineItems,
    monthlySubtotalUsd,
    monthlyDiscountUsd,
    monthlyNetUsd,
    contractTotalUsd,
    totalSavingsUsd,
    estimatedMonthlyImpressionsLow: impressionsLow,
    estimatedMonthlyImpressionsHigh: impressionsHigh,
    estimatedCpmUsd,
  };
}

export function formatSponsorshipProposalText(quote: SponsorshipQuoteResult): string {
  const fmt = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
  const lines: string[] = [
    'WashBizHub Facebook Group Sponsorship Quote',
    `Network: ${quote.networkLabel}`,
    `Term: ${SPONSORSHIP_TERM_DISCOUNTS[quote.termMonths].label}${quote.discountPct > 0 ? ` (${quote.discountPct}% partner discount)` : ''}`,
    '',
    'Selected Placements:',
    ...(quote.lineItems.length > 0
      ? quote.lineItems.map((item) => `- ${item.label}: ${fmt(item.monthlyUsd)}/mo (${item.detail})`)
      : ['- No placements selected yet']),
    '',
    `Monthly Subtotal: ${fmt(quote.monthlySubtotalUsd)}/mo`,
  ];

  if (quote.monthlyDiscountUsd > 0) {
    lines.push(`Term Discount (${quote.discountPct}%): -${fmt(quote.monthlyDiscountUsd)}/mo`);
  }
  lines.push(`Net Monthly Rate: ${fmt(quote.monthlyNetUsd)}/mo`);
  lines.push(`Total ${quote.termMonths}-Month Investment: ${fmt(quote.contractTotalUsd)}`);

  if (quote.estimatedMonthlyImpressionsHigh > 0) {
    lines.push(
      `Estimated Monthly Visibility: ${quote.estimatedMonthlyImpressionsLow.toLocaleString('en-US')}–${quote.estimatedMonthlyImpressionsHigh.toLocaleString('en-US')} targeted impressions`
    );
  }
  lines.push('', 'Book or request calendar availability: https://washbizhub.com/advertise');
  return lines.join('\n');
}

export const SPONSORSHIP_CREATIVE_SPECS = [
  {
    format: 'Facebook Group Cover Image',
    dimensions: '1640 × 856 px (1.91:1)',
    safeZone: 'Keep logo, headline & CTA inside center 1280 × 620 px so mobile crops cleanly.',
    notes: 'PNG or high-quality JPG (<5 MB). Include clickable UTM offer URL for the banner description.',
  },
  {
    format: 'Sponsored Feed Post Image',
    dimensions: '1080 × 1080 px or 1200 × 628 px',
    safeZone: 'Clean high-contrast visuals perform best; avoid dense walls of tiny text.',
    notes: 'Up to 4 images per post. Pair with 120–220 words of operator-focused copy and 1 clear CTA link.',
  },
  {
    format: 'Native Sponsored Video / Demo',
    dimensions: '1080p MP4 / MOV (16:9 or 1:1)',
    safeZone: 'Burned-in captions strongly recommended for silent mobile autoplay.',
    notes: 'Keep feed demos 45–180 seconds; Founder Live AMAs run 15–30 minutes with Q&A.',
  },
] as const;

export const SPONSORSHIP_GUIDELINES: readonly string[] = [
  'Strictly capped inventory: Only 1 Cover Image sponsor per month and max 2 Featured posts per week so member attention stays high.',
  'Full transparency: Every paid placement includes a clear "Sponsored Partner" label in compliance with FTC and Meta group guidelines.',
  '24-hour creative turnaround: Submit assets at least 48 hours before launch; WashBizHub reviews copy to maximize laundromat-operator engagement.',
  'Vetted commercial partners only: We decline crypto/MLM promos, unverified business opportunities, or off-topic spam.',
  'Invoice & payment terms: Campaigns are locked upon invoice settlement (Stripe card, ACH, or wire for quarterly/annual partners).',
] as const;

export const ADVERTISE_AEO_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'How much does it cost to advertise in the WashBizHub Facebook groups?',
    answer:
      'Recommended WashBizHub Facebook Group rates start at $495 for a single sponsored post in the 84,000+ member flagship group ($695 across all 3 groups reaching 117,000+ members), $950–$1,250 for a 7-day Pinned Featured post, $2,500–$3,500 per month for a 30-day Group Cover Image Takeover, and $4,500 per month for the Full-Network Takeover Bundle (with 10%–20% multi-month discounts).',
  },
  {
    question: 'Who is in the WashBizHub Facebook community?',
    answer:
      'WashBizHub operates three specialized laundromat Facebook groups totaling 117,000+ members, anchored by the 84,000+ member Laundromats For Sale | WashBizHub flagship community alongside Marketplace USA (~33,000 members) and Growth Strategies. Members include multi-store owners, first-time SBA buyers, brokers, equipment distributors, and repair technicians.',
  },
  {
    question: 'What image size is required for a Facebook Group cover photo takeover?',
    answer:
      'Submit a 1640 × 856 pixel PNG or JPG under 5 MB. Keep all logos, offer headlines, and phone numbers or URLs inside the central 1280 × 620 pixel safe zone so desktop and mobile Facebook apps display your banner without cropping.',
  },
  {
    question: 'Can my brand lock out competing vendors in our category?',
    answer:
      'Yes. Add the Category Exclusivity Lock (+$1,500/month) to any monthly sponsorship or Full-Network Takeover Bundle to prevent direct competitors in your vertical—such as POS/card systems, commercial washers, SBA lending, or chemicals—from booking paid group placements during your campaign.',
  },
  {
    question: 'How are sponsored posts labeled and scheduled?',
    answer:
      'Every sponsored post is scheduled during peak Tuesday–Thursday operator engagement windows, clearly labeled as a Sponsored Partner per FTC and Meta guidelines, and capped to protect feed quality. Creative assets are reviewed within 1 business day.',
  },
];
