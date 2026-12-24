import type { TemplatePricingTierId } from './pricing.ts';

export type OperatorWorkbookId =
  | 'business-plan-master'
  | 'startup-budget-calculator'
  | 'equipment-planning-worksheet'
  | 'specialty-partner-menu';

export type PublicOperatorWorkbookId = Exclude<OperatorWorkbookId, 'specialty-partner-menu'>;

export interface WorkbookTocPart {
  part: string;
  title: string;
  sections: readonly string[];
}

export interface WorkbookSampleInsight {
  label: string;
  value: string;
  note: string;
}

export interface OperatorWorkbook {
  id: OperatorWorkbookId;
  pricingTierId?: TemplatePricingTierId;
  title: string;
  shortTitle: string;
  edition: string;
  category: 'SBA & Financing' | 'Startup & CapEx' | 'Equipment & Buildout' | 'Broker Partner';
  pageCount: number;
  sectionCount: number;
  priceDollars: number;
  priceDisplay: string;
  formatLabel: string;
  bestFor: string;
  pdfPath: string;
  privateAssetFilename?: string;
  downloadFilename: string;
  audience: 'public' | 'admin-broker';
  summary: string;
  highlights: readonly string[];
  tableOfContents: readonly WorkbookTocPart[];
  sampleInsights: readonly WorkbookSampleInsight[];
  doctrineQuote?: string;
}

export const OPERATOR_WORKBOOKS: readonly OperatorWorkbook[] = [
  {
    id: 'business-plan-master',
    pricingTierId: 'template_business_plan',
    title: 'Business Plan & Loan Proposal Master',
    shortTitle: 'Business Plan Master (PDF)',
    edition: 'Workbook Edition · The Laundromat Doctrine Applied',
    category: 'SBA & Financing',
    pageCount: 17,
    sectionCount: 12,
    priceDollars: 49,
    priceDisplay: '$49',
    formatLabel: 'Interactive Fillable PDF · 8.5" × 11"',
    bestFor: 'SBA 7(a) / 504 applicants, investor decks, and first-time buyers',
    pdfPath: '/templates?workbook=business-plan-master',
    privateAssetFilename: 'WashBizHub_Business_Plan_Master_8209e540.pdf',
    downloadFilename: 'WashBizHub_Business_Plan_Loan_Proposal_Master.pdf',
    audience: 'public',
    summary:
      'Lender-ready SBA 7(a), 504, and equipment financing business plan workbook with fillable fields, a 30-point location scorecard, 3-year projections, and a DSCR loan proposal.',
    highlights: [
      '30-point Location & Demographics Scorecard + 2-mile competition mapping grid',
      '3-year revenue, utility, rent, labor, and net profit margin projection tables',
      'Capital stack & 1.25x DSCR loan proposal built for bank credit committees',
    ],
    tableOfContents: [
      {
        part: 'Part I',
        title: 'Foundation',
        sections: [
          '01. How to Use This Workbook',
          '02. Executive Summary (3-Year Snapshot)',
          '03. Business Overview & Mission',
          '04. Ownership, Management & Advisors',
        ],
      },
      {
        part: 'Part II',
        title: 'Market & Location',
        sections: [
          '05. Industry & Market Analysis ($5–6B U.S. Market)',
          '06. Location Analysis (30-Point Site Scorecard)',
          '07. Competition Mapping (2-Mile Radius Grid)',
        ],
      },
      {
        part: 'Part III',
        title: 'Operations & Growth',
        sections: [
          '08. Marketing & Customer Acquisition Budget',
          '09. Operations, Staffing & Preventive Maintenance',
          '10. Equipment Plan & Payment System Inventory',
        ],
      },
      {
        part: 'Part IV',
        title: 'Capital & Financing',
        sections: [
          '11. 3-Year Financial Projections (Self-Serve + WDF + Vending)',
          '12. Loan Proposal, Use of Funds & 1.25x DSCR Sheet',
        ],
      },
    ],
    sampleInsights: [
      {
        label: 'Site Scorecard Rubric',
        value: '25+ / 30',
        note: 'Excellent site threshold across traffic, signage, parking, apartments & rent',
      },
      {
        label: 'Lender DSCR Floor',
        value: '1.25x Min',
        note: 'Net Operating Income ÷ Total Debt Service required by SBA underwriters',
      },
      {
        label: 'Margin Benchmark',
        value: '20%–35%',
        note: 'Typical stabilized profit margin across 30,000+ U.S. laundromats',
      },
    ],
    doctrineQuote:
      'Before a single machine is ordered, the plan itself has to hold up — to a lender, to a partner, and to you at 6 a.m. on a slow Tuesday.',
  },
  {
    id: 'startup-budget-calculator',
    pricingTierId: 'template_startup_budget',
    title: 'Startup Budget & Financing Calculator',
    shortTitle: 'Startup Budget Calculator (PDF)',
    edition: 'Professional Template Series · Cost Planning & Capital Stack',
    category: 'Startup & CapEx',
    pageCount: 19,
    sectionCount: 13,
    priceDollars: 39,
    priceDisplay: '$39',
    formatLabel: 'Print-Ready & Digital PDF · 8.5" × 11"',
    bestFor: 'New buildouts, zombie-mat retools, contractor bid comparisons & SBA packages',
    pdfPath: '/templates?workbook=startup-budget-calculator',
    privateAssetFilename: 'WashBizHub_Startup_Budget_Calculator_9710fc56.pdf',
    downloadFilename: 'WashBizHub_Startup_Budget_Financing_Calculator.pdf',
    audience: 'public',
    summary:
      'Line-item buildout and retool budget workbook detailing machines, bulkheads, plumbing/electrical/gas mechanicals, permits, 3–6 month reserves, and lender DSCR benchmarks.',
    highlights: [
      'Complete CapEx roll-up: washers, dryers, payment systems, buildout & mechanicals',
      'Security, signage, ADA, insurance, permits, and 3–6 month working capital reserve',
      '55/20/10/10/5 allocation benchmark, 4 financing structures & worked 1.38x DSCR model',
    ],
    tableOfContents: [
      {
        part: 'Part I',
        title: 'Equipment & Buildout',
        sections: [
          '01. How to Use This Calculator',
          '02. Equipment Costs (Washers, Dryers, Payment & Ancillary)',
          '03. Facility Buildout & Construction (10–15% Contingency)',
          '04. Mechanical Systems (Plumbing, Electrical, HVAC & Gas)',
        ],
      },
      {
        part: 'Part II',
        title: 'Compliance & Opening Costs',
        sections: [
          '05. Security, Cameras, Alarm & ADA Safety Systems',
          '06. Signage, Branding & Store Fixtures',
          '07. Opening Inventory & 30–45 Day Supplies',
          '08. Permits, Legal, Year-1 Insurance & Advisors',
          '09. Grand Opening Marketing & 3–6 Mo Working Capital Reserve',
        ],
      },
      {
        part: 'Part III',
        title: 'Financing & Summary',
        sections: [
          '10. Total Project Cost Summary & Allocation Benchmark',
          '11. Financing Options Matrix (SBA, Equipment & Bank Loans)',
          '12. Key Metrics for Lenders (Worked 1.38x DSCR Model)',
          '13. Cost-Reduction Strategies & Pre-Opening Action Steps',
        ],
      },
    ],
    sampleInsights: [
      {
        label: 'Equipment Cost Share',
        value: '50%–60%',
        note: 'Target share of total buildout project cost (20% buildout, 10% fixtures)',
      },
      {
        label: 'Worked DSCR Model',
        value: '1.38x',
        note: '$420k loan @ 7%/7yr ($76.1k debt service) covered by $105k Year-1 NOI',
      },
      {
        label: 'Working Capital',
        value: '3–6 Months',
        note: 'Protected ramp-up reserve covering rent, utilities, payroll & repairs',
      },
    ],
    doctrineQuote:
      'Lease as Armor: Secure 15+ years of control. If the lease isn’t assignable, you don’t own an asset — you own a debt.',
  },
  {
    id: 'equipment-planning-worksheet',
    pricingTierId: 'template_equipment_planner',
    title: 'Equipment Planning & Selection Worksheet',
    shortTitle: 'Equipment Planning Worksheet (PDF)',
    edition: 'Professional Template Series · Space Planning & Machine Mix',
    category: 'Equipment & Buildout',
    pageCount: 17,
    sectionCount: 12,
    priceDollars: 39,
    priceDisplay: '$39',
    formatLabel: 'Print-Ready & Digital PDF · 8.5" × 11"',
    bestFor: 'Distributor quote vetting, store retools, floor plans & payback modeling',
    pdfPath: '/templates?workbook=equipment-planning-worksheet',
    privateAssetFilename: 'WashBizHub_Equipment_Planning_Worksheet_89e3b295.pdf',
    downloadFilename: 'WashBizHub_Equipment_Planning_Selection_Worksheet.pdf',
    audience: 'public',
    summary:
      'Operator-grade fleet specification workbook covering floor space allocation, washer-to-dryer mix ratios, payment tech, daily vend projections, and an 11-week install schedule.',
    highlights: [
      'Facility space analysis (~80–100 sq ft/washer, 1:2–2.5 dryer ratio) & floor blueprint',
      'Payment telemetry comparison (coin, card, hybrid, loyalty) & 95%+ uptime service plan',
      'Worked $600/day revenue model, 11-week install timeline & 3 turnkey budget scenarios',
    ],
    tableOfContents: [
      {
        part: 'Part I',
        title: 'Space & Machine Mix',
        sections: [
          '01. Facility Space Analysis & Usable Sq Ft Allocation',
          '02. Washer Selection, Demographics & Purchase Decision Grid',
          '03. Dryer Selection (Stack, Single, Double-Pocket) & Ratio Grid',
        ],
      },
      {
        part: 'Part II',
        title: 'Systems & Support Equipment',
        sections: [
          '04. Payment & Technology Systems (Coin vs. Hybrid vs. App)',
          '05. Fixtures, Carts, Tables & Vending Revenue ($500–$1,500/mo)',
          '06. Equipment Maintenance & 95%+ Uptime Service Agreement Plan',
        ],
      },
      {
        part: 'Part III',
        title: 'Revenue, Layout & Decision',
        sections: [
          '07. Daily & Annual Revenue Projections + WDF 30% Multiplier',
          '08. Equipment Layout & Store Floor Plan Checklist',
          '09. 11-Week Procurement & Installation Timeline',
          '10. Cost Summary, 2–3 Yr Payback Test & 3 Budget Scenarios',
        ],
      },
    ],
    sampleInsights: [
      {
        label: 'Floor Allocation Rule',
        value: '1 : 2–2.5',
        note: 'Washer-to-dryer ratio with ~80–100 sq ft per washer & ~40–50 sq ft per dryer',
      },
      {
        label: 'Worked Daily Revenue',
        value: '$600/day',
        note: '14 washers + 12 stack dryers + vending + WDF (~$18,000/mo conservative)',
      },
      {
        label: 'Healthy ROI Payback',
        value: '2–3 Years',
        note: 'Equipment Cost ÷ Year-1 Revenue benchmark before issuing purchase orders',
      },
    ],
    doctrineQuote:
      'Uptime is God: 95%+ uptime is the mandate. A silent machine is a failure of command.',
  },
  {
    id: 'specialty-partner-menu',
    title: 'Laundromat Specialty Partner Menu',
    shortTitle: 'Partner Menu (PDF)',
    edition: 'Grand Stage Exits Partner Brief',
    category: 'Broker Partner',
    pageCount: 2,
    sectionCount: 9,
    priceDollars: 0,
    priceDisplay: 'Broker Partner',
    formatLabel: 'B2B Partner Brief · 2 pp PDF',
    bestFor: 'Commercial brokers, co-brokers & institutional referral partners',
    pdfPath: '/assets/aistudio/WashBizHub___Laundromat_Specialty_Partner_Menu_ecae70a5.pdf',
    downloadFilename: 'WashBizHub_Laundromat_Specialty_Partner_Menu.pdf',
    audience: 'admin-broker',
    summary:
      'Internal B2B brokerage partner one-pager covering WashBizHub advisory, funding, water-bill underwriting, and the 25% internal broker referral program.',
    highlights: [
      '9 Core, Specialty, and Co-Broker support lanes for commercial laundromat deals',
      'Protected brokerage relationship with 25% referral fee on closed engagements',
    ],
    tableOfContents: [
      {
        part: 'Partner Brief',
        title: '9 Commercial Support Lanes',
        sections: [
          'Core Valuation, Water-Bill Audit & SBA Pre-Underwriting',
          '25% Protected Broker Referral Fee Structure',
        ],
      },
    ],
    sampleInsights: [
      {
        label: 'Broker Referral Fee',
        value: '25%',
        note: 'Protected referral payout on closed WashBizHub commercial engagements',
      },
    ],
  },
];

export const PUBLIC_WORKBOOK_IDS: readonly PublicOperatorWorkbookId[] = [
  'business-plan-master',
  'startup-budget-calculator',
  'equipment-planning-worksheet',
];

export const OPERATOR_VAULT_BUNDLE = {
  id: 'operator-template-vault',
  pricingTierId: 'template_operator_vault' as TemplatePricingTierId,
  title: 'Complete Operator Template Vault',
  subtitle: 'All 3 WashBizHub Professional Series PDF Workbooks',
  priceDollars: 99,
  priceDisplay: '$99',
  individualTotalDollars: 127,
  savingsDollars: 28,
  totalPages: 53,
  totalSections: 37,
  includedWorkbookIds: PUBLIC_WORKBOOK_IDS,
  highlights: [
    'Business Plan & Loan Proposal Master (17 pp, Fillable PDF · $49 value)',
    'Startup Budget & Financing Calculator (19 pp PDF · $39 value)',
    'Equipment Planning & Selection Worksheet (17 pp PDF · $39 value)',
    'Instant Stripe-verified downloads + lifetime edition updates',
  ],
} as const;

export function getPublicOperatorWorkbooks(): OperatorWorkbook[] {
  return OPERATOR_WORKBOOKS.filter((item) => item.audience === 'public');
}

export function getOperatorWorkbookById(id: OperatorWorkbookId): OperatorWorkbook {
  const found = OPERATOR_WORKBOOKS.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Unknown operator workbook id: ${id}`);
  }
  return found;
}

export function isPublicOperatorWorkbookId(id: string): id is PublicOperatorWorkbookId {
  return (PUBLIC_WORKBOOK_IDS as readonly string[]).includes(id);
}

/**
 * Single source of truth mapping any Stripe PricingTierId to the public
 * OperatorWorkbook IDs unlocked by that purchase or subscription.
 */
export function resolveUnlockedWorkbookIdsForTier(tierId: string): PublicOperatorWorkbookId[] {
  switch (tierId) {
    case 'template_business_plan':
      return ['business-plan-master'];
    case 'template_startup_budget':
      return ['startup-budget-calculator'];
    case 'template_equipment_planner':
      return ['equipment-planning-worksheet'];
    case 'template_operator_vault':
    case 'buyer_bundle':
    case 'pro_monthly':
    case 'pro_annual':
    case 'broker_elite':
    case 'broker_elite_annual':
      return [...PUBLIC_WORKBOOK_IDS];
    default:
      return [];
  }
}

export const PARTNER_MENU_WORKBOOK: OperatorWorkbook =
  getOperatorWorkbookById('specialty-partner-menu');
