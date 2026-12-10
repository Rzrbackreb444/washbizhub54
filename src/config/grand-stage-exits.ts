export const MUSE_WALKTHROUGH_URL =
  'https://muse.ai/s/laundromat-buyer-tool-nick-kremers-bxd6sufxixvxugh/uAS7GPZuJ8qp-NuZHy0nGNuDs7mnPK3vhzXjgrStxAg';

export const MUSE_WALKTHROUGH_PREVIEW_IMAGE =
  'https://muse.ai/s/laundromat-buyer-tool-nick-kremers-bxd6sufxixvxugh/preview-image?share_key=uAS7GPZuJ8qp-NuZHy0nGNuDs7mnPK3vhzXjgrStxAg';

export const GSE_CRM_INTAKE_URL =
  'https://grandstageexitscrm.com/intake.html?b=Nick%20Kremers';

export const GSE_VALUE_FLYER_IMAGE =
  '/assets/aistudio/Nick-Kremers-Laundromat-Value-Flyer_192e5bfc.png';

export const GSE_CONTACT = {
  brokerName: 'Nick Kremers',
  brokerRoleLine: 'Commercial Business Broker, Laundromat Specialty — Grand Stage Exits',
  deskPhoneDisplay: '(833) 473-9487',
  deskPhoneHref: 'tel:+18334739487',
  directPhoneDisplay: '479-276-9325',
  directPhoneHref: 'tel:+14792769325',
  directSmsHref: 'sms:+14792769325',
  email: 'nick@washbizhub.com',
  tagline: 'Confidential, No Obligation',
} as const;

export interface BizBuySellBenchmarkRow {
  label: string;
  value: string;
  note: string;
  emphasis?: 'gold' | 'emerald' | 'neutral';
}

export const BIZBUYSELL_2026_BENCHMARKS: readonly BizBuySellBenchmarkRow[] = [
  {
    label: 'National Median Sale Price (2025 Closed Sales)',
    value: '$287,000',
    note: 'Verified closed U.S. laundromat transactions',
    emphasis: 'neutral',
  },
  {
    label: 'Average Multiple Paid',
    value: '4.12x Cash Flow (SDE)',
    note: 'Highest Main Street cash-flow multiples',
    emphasis: 'gold',
  },
  {
    label: 'Sellers Received on Average',
    value: '91% of Asking Price',
    note: 'When priced with clean books & SBA readiness',
    emphasis: 'emerald',
  },
  {
    label: '2026 Asking Medians (Top Growth Markets)',
    value: 'TX $560k · FL $500k · NY up to $650k',
    note: 'Texas $560,000 · Florida $500,000 · New York up to $650,000',
    emphasis: 'neutral',
  },
] as const;

export const EXIT_STRATEGY_GUIDE_SLUGS = [
  'what-is-my-laundromat-worth-2026',
  'how-to-sell-a-laundromat-confidentially',
  '10-year-sba-lease-rule-laundromat-exit',
  'laundromat-exit-strategy-playbook',
] as const;

export type ExitStrategyGuideSlug = (typeof EXIT_STRATEGY_GUIDE_SLUGS)[number];

export function isExitStrategyGuideSlug(slug: string): boolean {
  return (EXIT_STRATEGY_GUIDE_SLUGS as readonly string[]).includes(slug.toLowerCase());
}

export function getArticleCanonicalPath(slug: string): string {
  return isExitStrategyGuideSlug(slug) ? `/insights/${slug}` : `/blog/${slug}`;
}
