/**
 * Single Source of Truth for "The Laundromat Doctrine — Revised and Expanded Edition"
 * (Stroke Lyfe Publishing, 2026) by Nicholas Kremers with Lawrence "Laundromat Larry" Larsen.
 *
 * Asset policy:
 * - DOCTRINE_BOOK_COVER_URL and CLEANBI_SCORECARD_FREE_PDF_URL are explicitly public.
 * - Full book interior and print-wrap PDFs are protected by server/routes/templates.ts
 *   and must never be exposed here.
 */

export const DOCTRINE_BOOK_COVER_URL =
  '/assets/aistudio/Laundromat_Doctrine_Kindle_Cover_1600x2400_cffcbfd4.jpg';

export const CLEANBI_SCORECARD_FREE_PDF_URL =
  '/assets/aistudio/CLEANBI_Location_Scorecard_Free_c62fe7da.pdf';

export const CLEANBI_SCORECARD_DOWNLOAD_FILENAME =
  'CLEANBI-Location-Scorecard-WashBizHub.pdf';

export interface DoctrineChapter {
  readonly number: number;
  readonly title: string;
}

export interface DoctrinePart {
  readonly numeral: 'I' | 'II' | 'III' | 'IV' | 'V';
  readonly title: string;
  readonly summary: string;
  readonly chapters: readonly DoctrineChapter[];
}

export type DoctrineCleanbiLetter = 'C' | 'L' | 'E' | 'A' | 'N' | 'B' | 'I';

export interface DoctrineCleanbiFactor {
  readonly letter: DoctrineCleanbiLetter;
  readonly label: string;
  readonly weight: number;
  readonly fieldStandard: string;
  readonly verifyHow: string;
}

export interface DoctrineCommandment {
  readonly number: number;
  readonly title: string;
  readonly rule: string;
}

export interface DoctrineLaunchPhase {
  readonly days: string;
  readonly title: string;
  readonly deliverables: readonly string[];
}

export interface DoctrineAppendix {
  readonly code: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';
  readonly title: string;
  readonly focus: string;
}

export interface DoctrineMarketStat {
  readonly metric: string;
  readonly label: string;
  readonly source: string;
}

export const DOCTRINE_EDITION = {
  title: 'The Laundromat Doctrine',
  subtitle: 'How to Buy, Build, Run and Sell a Profitable Laundromat Business',
  edition: 'Revised and Expanded Edition',
  tagline: 'WASH. DRY. SCALE.',
  heritage: 'Three Generations · 50+ Years · 135 Laundromats Built',
  authors: 'Nicholas Kremers with Lawrence "Laundromat Larry" Larsen',
  publisher: 'Stroke Lyfe Publishing · 2026',
  pageCount: 312,
  chapterCount: 25,
  partCount: 5,
  appendixCount: 8,
  chartsLabel: '60+ charts & diagrams',
  workbooksLabel: '40+ write-in workbooks',
  formatsLabel: 'Paperback · Hardcover · Kindle',
  firstLawQuote:
    "You can fix equipment. You can renegotiate rent. You can't fix a bad location.",
  backCoverBullets: [
    'Score any location with the 100-point CLEANBI™ system and a night audit.',
    'Value a store honestly: recast the numbers and count the money yourself.',
    "Run due diligence the Larry way, with his fifty lease red flags.",
    'Fund the deal with current SBA rules and a lender-ready business plan.',
    "Size equipment and hot water with Larry's calculator.",
    'Build a store that runs without you, then grow it or sell it well.',
  ] as const,
} as const;

export const DOCTRINE_2026_BENCHMARKS: readonly DoctrineMarketStat[] = [
  {
    metric: '$7.3B',
    label: 'U.S. laundromat revenue',
    source: 'IBISWorld 2026',
  },
  {
    metric: '93%',
    label: 'Stores operating profitably',
    source: 'CLA Industry Survey',
  },
  {
    metric: '24%',
    label: 'Average operating net margin',
    source: 'Up from 22.9%',
  },
  {
    metric: '$160/sf',
    label: 'Top-quartile median revenue',
    source: 'vs. $100/sf bottom tier',
  },
] as const;

export const DOCTRINE_PARTS: readonly DoctrinePart[] = [
  {
    numeral: 'I',
    title: 'Foundations',
    summary:
      'Three-generation operator fundamentals, market selection, the 100-point CLEANBI™ system, and unit economics.',
    chapters: [
      { number: 1, title: 'The Three-Generation Blueprint' },
      { number: 2, title: 'Is This Business Really for You?' },
      { number: 3, title: 'Market Analysis' },
      { number: 4, title: 'Location Selection (100-Pt CLEANBI™)' },
      { number: 5, title: 'The Business Model' },
    ],
  },
  {
    numeral: 'II',
    title: 'Buying or Building',
    summary:
      'Sourcing deals, recasting SDE, the 10-step Larry due diligence method, lease armor, and 2026 SBA 7(a) funding.',
    chapters: [
      { number: 6, title: 'Finding the Right Store' },
      { number: 7, title: 'Valuation and the Real Numbers' },
      { number: 8, title: 'Due Diligence & The Day Count' },
      { number: 9, title: 'Lease Mastery & 50 Red Flags' },
      { number: 10, title: 'Funding the Deal (SBA SOP 50 10 8.1)' },
    ],
  },
  {
    numeral: 'III',
    title: 'Building the Machine',
    summary:
      'Softmount vs. hardmount mix, Larry’s water heater sizing formula, and high-throughput 30×60 floor layouts.',
    chapters: [
      { number: 11, title: 'Equipment Intelligence' },
      { number: 12, title: 'Utilities, Hot Water and Energy' },
      { number: 13, title: 'Design, Layout and Customer Flow' },
    ],
  },
  {
    numeral: 'IV',
    title: 'Operations and Protection',
    summary:
      '95%+ machine uptime, coin & card controls, System Custodians & The Binder, C.A.L.M. recovery, and insurance.',
    chapters: [
      { number: 14, title: 'Clean Operations and Maintenance' },
      { number: 15, title: 'Money, Collections and Books' },
      { number: 16, title: 'Staffing and Human Systems' },
      { number: 17, title: 'Customers for Life (C.A.L.M.)' },
      { number: 18, title: 'Insurance and Liability ($2M/$4M GL)' },
      { number: 19, title: 'Operational Resilience' },
    ],
  },
  {
    numeral: 'V',
    title: 'Growth and Exit',
    summary:
      'Local visibility, scaling multi-store portfolios, hybrid wash-dry-fold margins, and maximizing exit multiples.',
    chapters: [
      { number: 20, title: 'Marketing That Works' },
      { number: 21, title: 'Scaling Smart' },
      { number: 22, title: 'Technology and the Future' },
      { number: 23, title: 'Sustainability and Green Operations' },
      { number: 24, title: 'Wash-Dry-Fold and Hybrid Models' },
      { number: 25, title: 'Selling or Passing the Torch' },
    ],
  },
] as const;

export const DOCTRINE_CLEANBI_RUBRIC: readonly DoctrineCleanbiFactor[] = [
  {
    letter: 'C',
    label: 'Community',
    weight: 20,
    fieldStandard: '1,500+ renter households within 1 mile (3,000+ ideal)',
    verifyHow: 'U.S. Census renter density, household income fit, and neighborhood foot traffic',
  },
  {
    letter: 'B',
    label: 'Building & Visibility',
    weight: 18,
    fieldStandard: 'Unobstructed street sightline + city-approved signage',
    verifyHow: 'Storefront lighting, condition, drive-by visibility at 35 mph, and curb appeal',
  },
  {
    letter: 'E',
    label: 'Equipment',
    weight: 15,
    fieldStandard: 'Softmount default for new builds · 1.5–2 lb dryer per 1 lb washer',
    verifyHow: 'Machine age, giant-washer capacity mix, uptime rate (target 95%+), and retool CapEx',
  },
  {
    letter: 'N',
    label: 'Numbers',
    weight: 15,
    fieldStandard: 'Rent ratio <15% target (<20% ceiling) · 1.25x SBA DSCR',
    verifyHow: 'Water-bill turn audit, recast SDE, tax transcripts, and 7-to-14 day physical collection count',
  },
  {
    letter: 'L',
    label: 'Lease',
    weight: 12,
    fieldStandard: '10+ yrs transferable control (30 yrs total for new build)',
    verifyHow: 'Assignment rights, exclusive-use clause, NNN cap, and Larry’s 50 lease red flags',
  },
  {
    letter: 'A',
    label: 'Access',
    weight: 12,
    fieldStandard: '1 parking space / 400 sq ft minimum (1 / 300 sq ft ideal)',
    verifyHow: 'Front-door basket carry distance, easy left/right egress, and ADA 36"+ clear aisles',
  },
  {
    letter: 'I',
    label: 'Improving Area',
    weight: 8,
    fieldStandard: 'Positive demographic trajectory, safety, and infill housing',
    verifyHow: 'Weeknight 6–10 p.m. and Saturday morning audit of lighting, transit, and new apartments',
  },
] as const;

export const DOCTRINE_GRADE_BANDS = [
  {
    grade: 'A',
    range: '85–100',
    verdict: 'Excellent — move fast and finish due diligence',
    accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  {
    grade: 'B',
    range: '70–84',
    verdict: 'Good — negotiate hard on specific weak spots',
    accent: 'text-[#1D3461] bg-sky-50 border-sky-200',
  },
  {
    grade: 'C',
    range: '55–69',
    verdict: 'Workable only if purchase price reflects fixes',
    accent: 'text-amber-800 bg-amber-50 border-amber-200',
  },
  {
    grade: 'Pass',
    range: 'Under 55',
    verdict: 'Walk away — there is no D or F in the Doctrine',
    accent: 'text-red-700 bg-red-50 border-red-200',
  },
] as const;

export const DOCTRINE_COMMANDMENTS: readonly DoctrineCommandment[] = [
  {
    number: 1,
    title: 'Audit the Night, Not the Noon',
    rule: 'Inspect candidate stores weeknights 6–10 p.m. and Saturday mornings when real customer friction shows.',
  },
  {
    number: 2,
    title: 'The Lease Is Armor',
    rule: 'Never buy a store with short remaining term, weak assignment language, or missing exclusive-use protection.',
  },
  {
    number: 3,
    title: 'Uptime Is the Pulse',
    rule: 'Maintain 95%+ machine availability; every out-of-order sign bleeds repeat weekly households.',
  },
  {
    number: 4,
    title: 'Clean Is Marketing',
    rule: 'Bright lighting, spotless lint traps, and immaculate restrooms convert first-timers into 10-year regulars.',
  },
  {
    number: 5,
    title: 'Predict, Don’t React',
    rule: 'Run preventive belt, drain-valve, and water-heater checks on schedule before peak weekend breakdowns.',
  },
  {
    number: 6,
    title: 'Audit the Utilities',
    rule: 'Cross-check municipal water bills and gas therms against claimed revenue—the meter never lies.',
  },
  {
    number: 7,
    title: 'If It Isn’t Written, It Doesn’t Exist',
    rule: 'Document opening checklists, collection logs, and repair SOPs inside The Binder so the store runs without you.',
  },
  {
    number: 8,
    title: 'Hire Character, Train Skill',
    rule: 'Recruit trustworthy System Custodians with pride in the floor; mechanical routines can always be taught.',
  },
  {
    number: 9,
    title: 'Extra Services Must Earn Their Keep',
    rule: 'Price wash-dry-fold, vending, and pickup routes on true labor-burdened unit margin—never guesswork.',
  },
  {
    number: 10,
    title: 'Data Is the Truth',
    rule: 'Track turns per day, revenue per square foot, and card/app penetration monthly—backed by transparent, lender-ready deal documentation.',
  },
  {
    number: 11,
    title: 'Obscurity Is the Enemy',
    rule: 'Win Google Business Profile reviews, street signage, and neighborhood visibility before spending on ads.',
  },
  {
    number: 12,
    title: 'Audit the Audit',
    rule: 'Re-verify collections, vendor invoices, and lease escalations every quarter to protect exit valuation.',
  },
] as const;

export const DOCTRINE_LAUNCH_PHASES: readonly DoctrineLaunchPhase[] = [
  {
    days: 'Days 1–30',
    title: 'Market Recon & CLEANBI™ Screening',
    deliverables: [
      'Score 10+ target corridors using the 100-point CLEANBI™ rubric',
      'Run weeknight 6–10 p.m. and Saturday morning competitor audits',
      'Confirm SBA 7(a) 10% equity readiness and 1.25x DSCR constraints',
    ],
  },
  {
    days: 'Days 31–60',
    title: 'Valuation, Recasting & The Day Count',
    deliverables: [
      'Reconcile 12 months of municipal water bills to metered turns',
      'Execute 7-to-14 day physical collection verification and machine audit',
      'Screen every lease paragraph against Larry’s 50 Lease Red Flags',
    ],
  },
  {
    days: 'Days 61–85',
    title: 'Lender Packet, Lease Armor & Buildout Specs',
    deliverables: [
      'Submit the 10-section lender-ready Business Plan & Loan Proposal',
      'Lock 10+ year assignable lease control (or 30-yr new-build options)',
      'Finalize softmount mix, 1.5–2x dryer ratio, and hot-water BTU sizing',
    ],
  },
  {
    days: 'Days 86–100',
    title: 'Takeover, The Binder & Cash-Flow Systems',
    deliverables: [
      'Deploy System Custodian checklists, 95%+ uptime log, and C.A.L.M. recovery',
      'Activate card/app payment telemetry (61% card / 48% app industry shift)',
      'Establish weekly collection reconciliation and Google review engine',
    ],
  },
] as const;

export const DOCTRINE_APPENDICES: readonly DoctrineAppendix[] = [
  { code: 'A', title: 'Due Diligence Master Checklist', focus: '10-step Larry verification sequence' },
  { code: 'B', title: 'The Water Bill Check', focus: 'Gallons-per-turn revenue triangulation' },
  { code: 'C', title: 'Lease Red Flags: The Fifty', focus: '5 risk tiers from deal-killers to fees' },
  { code: 'D', title: 'Funding & Lender Guide', focus: 'SBA SOP 50 10 8.1 & distributor debt' },
  { code: 'E', title: 'Emergency Page & Incident Log', focus: 'Floor safety & bailee claim protection' },
  { code: 'F', title: 'The Owner’s Calendar', focus: 'Daily, weekly, monthly & annual cadence' },
  { code: 'G', title: 'The 25 Doctrine Rules', focus: 'Quick-reference underwriting guardrails' },
  { code: 'H', title: 'Business Plan & Loan Proposal', focus: '10-section credit-committee template' },
] as const;

export type DoctrineCleanbiGrade = 'A' | 'B' | 'C' | 'Pass';

export interface DoctrineScoreResult {
  totalPoints: number;
  grade: DoctrineCleanbiGrade;
  verdict: string;
}

/**
 * Computes the exact Chapter 4 CLEANBI™ 100-point scorecard total using the book formula:
 * points = weight * rating(0..10) / 10
 */
export function calculateDoctrineCleanbiScore(
  ratings: Record<DoctrineCleanbiLetter, number>
): DoctrineScoreResult {
  let rawSum = 0;
  for (const factor of DOCTRINE_CLEANBI_RUBRIC) {
    const rawVal = ratings[factor.letter];
    const clamped = Number.isFinite(rawVal) ? Math.max(0, Math.min(10, rawVal)) : 0;
    rawSum += (factor.weight * clamped) / 10;
  }
  const totalPoints = Math.round(rawSum * 10) / 10;
  if (totalPoints >= 85) {
    return {
      totalPoints,
      grade: 'A',
      verdict: DOCTRINE_GRADE_BANDS[0].verdict,
    };
  }
  if (totalPoints >= 70) {
    return {
      totalPoints,
      grade: 'B',
      verdict: DOCTRINE_GRADE_BANDS[1].verdict,
    };
  }
  if (totalPoints >= 55) {
    return {
      totalPoints,
      grade: 'C',
      verdict: DOCTRINE_GRADE_BANDS[2].verdict,
    };
  }
  return {
    totalPoints,
    grade: 'Pass',
    verdict: DOCTRINE_GRADE_BANDS[3].verdict,
  };
}

export const DEFAULT_DOCTRINE_RATINGS: Record<DoctrineCleanbiLetter, number> = {
  C: 8.5,
  B: 8.0,
  E: 7.5,
  N: 8.0,
  L: 7.5,
  A: 8.0,
  I: 7.5,
};

export interface DoctrineScorecardPreset {
  readonly id: 'prime' | 'negotiate' | 'turnaround';
  readonly label: string;
  readonly ratings: Record<DoctrineCleanbiLetter, number>;
}

export const DOCTRINE_SCORECARD_PRESETS: readonly DoctrineScorecardPreset[] = [
  {
    id: 'prime',
    label: 'Prime Site (A)',
    ratings: { C: 9.5, B: 9.0, E: 8.5, N: 9.0, L: 9.0, A: 8.5, I: 8.5 },
  },
  {
    id: 'negotiate',
    label: 'Negotiate Lease (B)',
    ratings: { C: 8.5, B: 8.0, E: 7.5, N: 7.5, L: 5.5, A: 7.5, I: 7.5 },
  },
  {
    id: 'turnaround',
    label: 'Turnaround Mat (C)',
    ratings: { C: 8.0, B: 6.5, E: 4.5, N: 6.0, L: 6.5, A: 7.0, I: 7.0 },
  },
] as const;

export interface WeakestCleanbiDiagnostic {
  factor: DoctrineCleanbiFactor;
  rating: number;
  earnedPoints: number;
  lostPoints: number;
}

/**
 * Identifies the single highest-impact weak spot on the Chapter 4 scorecard
 * (prioritizing lowest rating, breaking ties by highest lost weighted points).
 */
export function findWeakestCleanbiFactor(
  ratings: Record<DoctrineCleanbiLetter, number>
): WeakestCleanbiDiagnostic {
  let weakest: WeakestCleanbiDiagnostic | null = null;
  for (const factor of DOCTRINE_CLEANBI_RUBRIC) {
    const raw = ratings[factor.letter];
    const rating = Number.isFinite(raw) ? Math.max(0, Math.min(10, raw)) : 0;
    const earnedPoints = Math.round(((factor.weight * rating) / 10) * 10) / 10;
    const lostPoints = Math.round((factor.weight - earnedPoints) * 10) / 10;

    if (
      !weakest ||
      rating < weakest.rating ||
      (rating === weakest.rating && lostPoints > weakest.lostPoints)
    ) {
      weakest = { factor, rating, earnedPoints, lostPoints };
    }
  }
  return weakest!;
}

export type LeaseRedFlagTierNumber = 1 | 2 | 3 | 4 | 5;

export interface DoctrineLeaseRedFlagItem {
  readonly id: string;
  readonly tier: LeaseRedFlagTierNumber;
  readonly clause: string;
  readonly whyItHurts: string;
  readonly counterClause: string;
}

export interface DoctrineLeaseRedFlagTier {
  readonly tier: LeaseRedFlagTierNumber;
  readonly label: string;
  readonly severity: 'Deal-Killer' | 'High Margin Risk' | 'CapEx Trap' | 'Financing / Exit' | 'Ops Friction';
  readonly items: readonly DoctrineLeaseRedFlagItem[];
}

/**
 * High-impact screening checklist distilled from Appendix C ("Lease Red Flags: The Fifty")
 * organized into Larry Larsen's five negotiation risk tiers.
 */
export const DOCTRINE_LEASE_RED_FLAG_TIERS: readonly DoctrineLeaseRedFlagTier[] = [
  {
    tier: 1,
    label: 'Tier 1 · Immediate Deal-Killers',
    severity: 'Deal-Killer',
    items: [
      {
        id: 'short_term',
        tier: 1,
        clause: 'Less than 10 years total term + options (or <20–30 yrs on a new build)',
        whyItHurts: 'Fails SBA 7(a) 10-year loan-matching rule and destroys resale value at exit.',
        counterClause: 'Require a written lease extension or transferable 5-year options totaling 10+ years (20–30 yrs new build) before waiving contingencies.',
      },
      {
        id: 'demolition_relocation',
        tier: 1,
        clause: 'Demolition, redevelopment, or unilateral landlord relocation clause',
        whyItHurts: 'A laundromat has $150k–$400k in buried plumbing and utilities that cannot be moved.',
        counterClause: 'Strike relocation/demo rights entirely, or require full unamortized buildout + equipment buyout plus 18 months notice.',
      },
      {
        id: 'no_exclusive_use',
        tier: 1,
        clause: 'Missing exclusive-use covenant protecting against another laundromat',
        whyItHurts: 'Allows a rival self-serve or WDF operator to open inside the same shopping center.',
        counterClause: 'Insert an exclusive-use clause prohibiting coin/card laundry, drop-off laundry, or dry-cleaning intake within the center.',
      },
    ],
  },
  {
    tier: 2,
    label: 'Tier 2 · Cash-Flow Bleeders',
    severity: 'High Margin Risk',
    items: [
      {
        id: 'high_rent_ratio',
        tier: 2,
        clause: 'True occupancy cost (Base + NNN + CAM) exceeds 20% of verified gross',
        whyItHurts: 'Compresses net margin below the 24% industry average and triggers SBA DSCR decline.',
        counterClause: 'Target <=15% (max 20%) true occupancy cost; either renegotiate base rent or reprice the business purchase downward.',
      },
      {
        id: 'uncapped_nnn',
        tier: 2,
        clause: 'Uncapped NNN / CAM pass-throughs or >3% annual rent escalators',
        whyItHurts: 'Unchecked roof, parking lot, and admin fees silently erode cash flow every year.',
        counterClause: 'Cap controllable CAM increases at 3%–5% annually with full audit rights and fixed 2%–3% annual base bumps.',
      },
      {
        id: 'unlimited_personal_guarantee',
        tier: 2,
        clause: 'Full-term personal guarantee with no burn-off or release upon sale',
        whyItHurts: 'Leaves you personally liable for years even after selling the laundromat to a qualified buyer.',
        counterClause: 'Negotiate a 24–36 month rolling good-guy burn-off and automatic release upon assignment to a creditworthy buyer.',
      },
    ],
  },
  {
    tier: 3,
    label: 'Tier 3 · Buildout & Mechanical Traps',
    severity: 'CapEx Trap',
    items: [
      {
        id: 'roof_hvac_shift',
        tier: 3,
        clause: 'Tenant forced to pay for roof, structural slab, or full HVAC replacement',
        whyItHurts: 'Shifts $25,000–$80,000 landlord capital repairs onto the store operator.',
        counterClause: 'Limit tenant duty to routine HVAC preventive maintenance and cap annual repair exposure; keep roof and structure on landlord.',
      },
      {
        id: 'utility_impact_fees',
        tier: 3,
        clause: 'Ambiguous sewer, lint-trap, or municipal water-meter impact fee liability',
        whyItHurts: 'Unexpected tap or impact fees can add $30,000–$120,000 before opening day.',
        counterClause: 'Verify existing water-meter size in writing and assign pre-existing municipal code or tap deficiencies to landlord.',
      },
      {
        id: 'equipment_lien_waiver',
        tier: 3,
        clause: 'Landlord retains statutory lien over washers/dryers or refuses lender waiver',
        whyItHurts: 'Blocks SBA 7(a) and equipment distributor financing at the closing table.',
        counterClause: 'Attach a pre-approved Landlord Lien Waiver / Subordination Exhibit as a condition of lease execution.',
      },
    ],
  },
  {
    tier: 4,
    label: 'Tier 4 · Financing & Exit Killers',
    severity: 'Financing / Exit',
    items: [
      {
        id: 'recapture_on_sale',
        tier: 4,
        clause: 'Landlord assignment recapture right or share of business sale proceeds',
        whyItHurts: 'Lets the landlord terminate your lease or skim your equity when you try to exit.',
        counterClause: 'Delete recapture and profit-sharing language; require consent "not to be unreasonably withheld, conditioned, or delayed."',
      },
      {
        id: 'non_transferable_options',
        tier: 4,
        clause: 'Renewal options written as "personal to original tenant" (non-transferable)',
        whyItHurts: 'Evaporates your 5- and 10-year options the moment you sell the store.',
        counterClause: 'Make every renewal option explicitly transferable to any approved assignee.',
      },
      {
        id: 'fmv_reset_trap',
        tier: 4,
        clause: 'Option period rent resets to undefined "Fair Market Value" without a ceiling',
        whyItHurts: 'Gives landlord leverage to spike rent 30%–50% when you cannot afford to relocate.',
        counterClause: 'Replace open-ended FMV resets with fixed 3% annual or 10% five-year option escalations.',
      },
    ],
  },
  {
    tier: 5,
    label: 'Tier 5 · Hidden Operational Friction',
    severity: 'Ops Friction',
    items: [
      {
        id: 'parking_not_guaranteed',
        tier: 5,
        clause: 'Front-door parking spaces not protected (below 1 space / 400 sq ft minimum)',
        whyItHurts: 'Customers carrying 40-lb baskets will not walk across a crowded strip lot.',
        counterClause: 'Designate dedicated front-door customer parking stalls and prohibit neighboring tenants from employee overflow parking.',
      },
      {
        id: 'signage_blocked',
        tier: 5,
        clause: 'Restricted illuminated fascia signage, pylon panel, or window visibility',
        whyItHurts: 'Kills drive-by visibility—worth 18 points on the CLEANBI™ scorecard.',
        counterClause: 'Pre-approve illuminated storefront sign, pylon panel slot, and 24-hour interior visibility in the lease exhibits.',
      },
      {
        id: 'hours_restriction',
        tier: 5,
        clause: 'Center operating-hour caps that prevent early-morning or late-night turns',
        whyItHurts: 'Cuts off shift workers and evening families—often 25%+ of weekly volume.',
        counterClause: 'Lock written permission for 6:00 a.m.–11:00 p.m. (or 24-hour) unattended/attended operation with exterior lighting.',
      },
    ],
  },
] as const;

export const ALL_DOCTRINE_LEASE_RED_FLAGS: readonly DoctrineLeaseRedFlagItem[] =
  DOCTRINE_LEASE_RED_FLAG_TIERS.flatMap((group) => group.items);

export type DoctrineLeaseChecklistStatus =
  | 'Clean Lease Armor'
  | 'Negotiate Before Signing LOI'
  | 'Deal-Killer Detected — Walk or Rewrite';

export interface DoctrineLeaseChecklistResult {
  flaggedCount: number;
  dealKillerCount: number;
  status: DoctrineLeaseChecklistStatus;
  summary: string;
  flaggedItems: DoctrineLeaseRedFlagItem[];
}

/**
 * Evaluates checked Appendix C lease red flags and returns the exact Doctrine
 * negotiation verdict plus prioritized counter-clauses (Tier 1 first).
 */
export function evaluateDoctrineLeaseChecklist(
  flaggedIds: readonly string[]
): DoctrineLeaseChecklistResult {
  const idSet = new Set(flaggedIds);
  const flaggedItems = ALL_DOCTRINE_LEASE_RED_FLAGS.filter((item) => idSet.has(item.id)).sort(
    (a, b) => a.tier - b.tier
  );
  const dealKillerCount = flaggedItems.filter((item) => item.tier === 1).length;
  const flaggedCount = flaggedItems.length;

  if (dealKillerCount > 0) {
    return {
      flaggedCount,
      dealKillerCount,
      status: 'Deal-Killer Detected — Walk or Rewrite',
      summary: `${dealKillerCount} Tier-1 deal-${dealKillerCount === 1 ? 'killer' : 'killers'} flagged. Do not sign an LOI or release escrow until rewritten in writing.`,
      flaggedItems,
    };
  }
  if (flaggedCount > 0) {
    return {
      flaggedCount,
      dealKillerCount: 0,
      status: 'Negotiate Before Signing LOI',
      summary: `${flaggedCount} margin, CapEx, or exit ${flaggedCount === 1 ? 'clause' : 'clauses'} flagged. Send the counter-clauses below to the landlord before closing.`,
      flaggedItems,
    };
  }
  return {
    flaggedCount: 0,
    dealKillerCount: 0,
    status: 'Clean Lease Armor',
    summary: 'Check any clause you spot in the landlord’s lease draft to generate instant Appendix C counter-clauses.',
    flaggedItems: [],
  };
}

