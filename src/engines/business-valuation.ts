/**
 * Any-Business Valuation Engine — "What's Your Business Worth?"
 *
 * Generalizes the laundromat BOV engine's patterns (SDE recast, position-in-band
 * factor scoring, explainable confidence, SBA coverage screen) to any small
 * owner-operated business. The laundromat engine (bov-valuation-engine.ts) is
 * NOT used or modified here — it is deeply laundromat-specific, and keeping this
 * engine separate means the verified laundromat anchors cannot regress.
 *
 * Every multiple/cap-rate band below comes from the cited research in
 * ~/workspace/your_files/any-business-valuation/RESEARCH-AND-SPEC.md
 * (BizBuySell closed sales 2021–2025 as republished, DealStats, IBBA Market
 * Pulse, Newmark/Marcus & Millichap/HVS surveys). Bands are labeled by sourcing
 * quality: 'closed' (closed-sale dataset), 'mixed' (closed sales + broker
 * tables, or a labeled working band where sources spread), 'thin' (advisor
 * sources / proxies only). Thin sourcing caps the Kremers Score and is
 * disclosed in the result. No band is invented.
 *
 * The Kremers Score is this tool's confidence/quality grade (0–100) — the
 * any-business parallel to CLEANBI™, which remains the laundromat-only grade.
 */

export type BusinessBasis = 'sde' | 'ebitda' | 'cap_rate';
export type IndustrySourcing = 'closed' | 'mixed' | 'thin';
export type OwnerInvolvement = 'absentee' | 'semi_absentee' | 'owner_operator';
export type RevenueTrend = 'growing' | 'flat' | 'declining';
export type FinancialVerification = 'tax_returns' | 'p_and_l' | 'owner_stated';

export interface IndustryProfile {
  id: string;
  label: string;
  basis: BusinessBasis;
  /** Multiple basis: SDE/EBITDA multiples. Cap-rate basis: cap rates in % (low = premium). */
  bandLow: number;
  bandMid: number;
  bandHigh: number;
  sourcing: IndustrySourcing;
  /** SBA special-purpose property — lenders typically want ~15% down instead of 10%. */
  specialPurposeSba: boolean;
  /** What the earnings input means for this industry (UI label + output copy). */
  earningsLabel: 'SDE' | 'EBITDA' | 'NOI';
  /** One-line honesty note shown with the result (spread, basis switch, dataset caveat). */
  note: string;
}

export const INDUSTRY_PROFILES: readonly IndustryProfile[] = [
  {
    id: 'laundromat',
    label: 'Laundromat',
    basis: 'sde',
    bandLow: 3.5,
    bandMid: 4.12,
    bandHigh: 4.5,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell 2025 laundromat sales averaged 4.12x SDE. For the full underwriting — CLEANBI™ grade, equipment value, water-bill audit — use the dedicated Laundromat Valuation Calculator.',
  },
  {
    id: 'restaurant',
    label: 'Restaurant / Food Service',
    basis: 'sde',
    bandLow: 1.34,
    bandMid: 1.85,
    bandHigh: 2.53,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales, 8,692 restaurants (2021–2025): middle half 1.34x–2.53x SDE, median 1.85x.',
  },
  {
    id: 'bar-tavern',
    label: 'Bar / Pub / Tavern',
    basis: 'sde',
    bandLow: 1.65,
    bandMid: 2.35,
    bandHigh: 3.2,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales, 1,074 bars (2021–2025): middle half 1.65x–3.20x SDE, median 2.35x. Liquor-license scarcity moves this band more than almost anything else.',
  },
  {
    id: 'car-wash',
    label: 'Car Wash',
    basis: 'sde',
    bandLow: 2.4,
    bandMid: 3.0,
    bandHigh: 4.2,
    sourcing: 'mixed',
    specialPurposeSba: true,
    earningsLabel: 'SDE',
    note: 'Sources spread wider here than in any other industry: BizBuySell-derived averages run to ~5x SDE (likely pulled up by express and real-estate deals) while broker sources for owner-operated washes run 2.0x–3.5x. This band is the conservative owner-operated read. Express tunnels with strong membership price on EBITDA (5x–8x) — a different basis.',
  },
  {
    id: 'convenience-store',
    label: 'Convenience Store',
    basis: 'sde',
    bandLow: 1.8,
    bandMid: 2.4,
    bandHigh: 2.8,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: average ≈2.4x SDE, median 1.82x, upper quartile 2.77x. Inventory is counted at closing and paid on top of the business price — it is not in this multiple.',
  },
  {
    id: 'liquor-store',
    label: 'Liquor Store',
    basis: 'sde',
    bandLow: 2.2,
    bandMid: 2.85,
    bandHigh: 4.0,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales, 1,076 liquor stores: median 2.85x SDE, upper quartile 4.00x — the highest band in retail, driven by license scarcity. Inventory is paid at cost on top at closing, not in this multiple.',
  },
  {
    id: 'retail',
    label: 'Retail Store (General)',
    basis: 'sde',
    bandLow: 1.62,
    bandMid: 2.26,
    bandHigh: 3.08,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales, all retail (2021–2025): middle half 1.62x–3.08x SDE, median 2.26x.',
  },
  {
    id: 'gas-station',
    label: 'Gas Station',
    basis: 'sde',
    bandLow: 2.5,
    bandMid: 3.0,
    bandHigh: 4.5,
    sourcing: 'mixed',
    specialPurposeSba: true,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales (796 stations, business only): median 3.00x SDE — inside sales strength moves a station across this whole band. Business value only: land and tanks are priced separately, and a Phase I environmental report gates SBA financing.',
  },
  {
    id: 'ecommerce',
    label: 'E-commerce / Online Business',
    basis: 'sde',
    bandLow: 2.63,
    bandMid: 3.28,
    bandHigh: 3.99,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales, 1,661 online businesses (2021–2025): middle half 2.63x–3.99x SDE, median 3.28x. Ad spend is an operating cost, never an add-back; sellable inventory is paid on top at landed cost.',
  },
  {
    id: 'accounting',
    label: 'Accounting / Tax Practice',
    basis: 'sde',
    bandLow: 1.61,
    bandMid: 2.04,
    bandHigh: 2.66,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: median 2.04x SDE (quartiles 1.61x–2.66x), roughly 1.0x gross revenue. Recurring bookkeeping/advisory revenue earns the top of the band; seasonal tax-only practices the bottom.',
  },
  {
    id: 'insurance-agency',
    label: 'Insurance Agency',
    basis: 'sde',
    bandLow: 1.88,
    bandMid: 2.7,
    bandHigh: 3.44,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: middle half 1.88x–3.44x SDE, median 2.70x. Larger agencies trade on EBITDA at much higher multiples — a different market that does not apply to a main-street agency.',
  },
  {
    id: 'law-practice',
    label: 'Law Practice',
    basis: 'sde',
    bandLow: 1.5,
    bandMid: 1.78,
    bandHigh: 2.26,
    sourcing: 'mixed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'Contested industry: BizBuySell closed sales (solo to 5 lawyers) put the middle half at 1.50x–2.26x SDE, median 1.78x, while advisor ranges run higher. This tool anchors on closed deals. The buyer generally must be a licensed attorney, which thins the buyer pool.',
  },
  {
    id: 'marketing-consulting',
    label: 'Marketing Agency / Consulting',
    basis: 'sde',
    bandLow: 1.8,
    bandMid: 2.4,
    bandHigh: 3.1,
    sourcing: 'thin',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'Thin sourcing: no agency-only closed-sale benchmark is published. Band is the BizBuySell all-services closed range (1.8x–3.1x SDE, median 2.4x) with design-firm and consulting proxies — treat this read as rougher than the closed-sale industries.',
  },
  {
    id: 'hvac',
    label: 'HVAC Contractor',
    basis: 'sde',
    bandLow: 1.99,
    bandMid: 2.58,
    bandHigh: 3.33,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: quartiles 1.99x–3.33x SDE, median 2.58x; DealStats median 2.89x. Maintenance-agreement revenue and a licensed tech bench earn the top.',
  },
  {
    id: 'plumbing',
    label: 'Plumbing Contractor',
    basis: 'sde',
    bandLow: 1.66,
    bandMid: 2.24,
    bandHigh: 3.15,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: quartiles 1.66x–3.15x SDE, median 2.24x; DealStats median 2.23x — two datasets in close agreement.',
  },
  {
    id: 'electrical',
    label: 'Electrical Contractor',
    basis: 'sde',
    bandLow: 1.96,
    bandMid: 2.56,
    bandHigh: 3.15,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: quartiles 1.96x–3.15x SDE, median 2.56x; DealStats median 2.44x.',
  },
  {
    id: 'landscaping',
    label: 'Landscaping / Lawn Care',
    basis: 'sde',
    bandLow: 1.7,
    bandMid: 2.3,
    bandHigh: 3.01,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales, 945 businesses: middle half 1.70x–3.01x SDE, median 2.30x. Broker estimate tables run higher than closed deals — this band stays on closed deals. Recurring maintenance contracts carry the value.',
  },
  {
    id: 'cleaning',
    label: 'Cleaning / Janitorial Service',
    basis: 'sde',
    bandLow: 1.57,
    bandMid: 2.07,
    bandHigh: 2.66,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales, 797 businesses: middle half 1.57x–2.66x SDE, median 2.07x. Higher broker bands (to 4.5x) describe contracted commercial books with management in place, not the median sale.',
  },
  {
    id: 'gym-fitness',
    label: 'Gym / Fitness Studio',
    basis: 'sde',
    bandLow: 1.72,
    bandMid: 2.55,
    bandHigh: 3.0,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: middle half 1.72x–3.00x SDE, average 2.55x. Member churn and EFT draft share move this band hard; the lease must outrun any loan term.',
  },
  {
    id: 'salon-spa',
    label: 'Salon / Spa',
    basis: 'sde',
    bandLow: 1.4,
    bandMid: 2.08,
    bandHigh: 2.78,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales (blended day/beauty spa): quartiles 1.40x–2.78x SDE, median 2.08x. If the owner is the star stylist, buyers carve that personal production out of earnings.',
  },
  {
    id: 'med-spa',
    label: 'Med Spa',
    basis: 'ebitda',
    bandLow: 3.0,
    bandMid: 4.0,
    bandHigh: 6.0,
    sourcing: 'mixed',
    specialPurposeSba: false,
    earningsLabel: 'EBITDA',
    note: 'Med spas price on EBITDA, not SDE: AmSpa/Xite and Scope Research put single sites under $4M revenue at 3x–6x EBITDA. Owner pay must be reset to a market medical-director/manager cost before this multiple applies.',
  },
  {
    id: 'auto-repair',
    label: 'Auto Repair / Tire Shop',
    basis: 'sde',
    bandLow: 1.7,
    bandMid: 2.31,
    bandHigh: 3.26,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales, 1,286 shops: middle half 1.70x–3.26x SDE, median 2.31x. Shops where the owner is the lead tech price at the bottom; shops that run without the owner at the top.',
  },
  {
    id: 'manufacturing',
    label: 'Manufacturing / Machine Shop',
    basis: 'sde',
    bandLow: 2.32,
    bandMid: 3.08,
    bandHigh: 4.23,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell machining & tooling sales: middle half 2.32x–4.23x SDE, median 3.08x. General manufacturing runs lower (mid ≈2.8x). The multiple assumes the machines producing the earnings transfer with the business.',
  },
  {
    id: 'trucking',
    label: 'Trucking / Logistics (Carrier)',
    basis: 'sde',
    bandLow: 2.29,
    bandMid: 2.96,
    bandHigh: 3.56,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: middle half 2.29x–3.56x SDE, median 2.96x. Buyers discount the depreciation add-back (trucks wear out) and deduct replacement trucks — contracted freight and a clean safety record earn the top.',
  },
  {
    id: 'dental',
    label: 'Dental Practice',
    basis: 'sde',
    bandLow: 2.5,
    bandMid: 3.28,
    bandHigh: 4.0,
    sourcing: 'mixed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'Buyer type moves this band more than operations: BizBuySell FY2025 closed sales averaged 3.28x SDE, doctor-to-doctor sources run 1.5x–2.5x, and DSO buyers pay 4x–7x+ on adjusted EBITDA. This band is the main-street read; hygiene share and provider count decide where a practice lands.',
  },
  {
    id: 'medical',
    label: 'Medical Practice',
    basis: 'sde',
    bandLow: 1.46,
    bandMid: 2.05,
    bandHigh: 2.94,
    sourcing: 'closed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'BizBuySell closed sales: middle half 1.46x–2.94x SDE, median ≈2.05x. If the buyer will not personally do the clinical work, lenders deduct market replacement provider pay from earnings — the single biggest swing in this industry.',
  },
  {
    id: 'self-storage',
    label: 'Self-Storage Facility',
    basis: 'cap_rate',
    bandLow: 5.0,
    bandMid: 6.0,
    bandHigh: 7.0,
    sourcing: 'mixed',
    specialPurposeSba: true,
    earningsLabel: 'NOI',
    note: 'Self-storage with real estate is priced as real estate: value = NOI ÷ cap rate, never an SDE multiple. Survey cap rates run Class A ≈5.05%, B ≈5.95%, C ≈6.75% (Newmark), with 2026 closed trades averaging 6.59% (Marcus & Millichap). Small/rural facilities price wider (8%+). Enter NOI after a market management fee (5–7% of revenue) for an honest read.',
  },
  {
    id: 'hotel-motel',
    label: 'Hotel / Motel (Limited-Service)',
    basis: 'cap_rate',
    bandLow: 7.5,
    bandMid: 8.7,
    bandHigh: 10.0,
    sourcing: 'mixed',
    specialPurposeSba: true,
    earningsLabel: 'NOI',
    note: 'Hotels are going concerns on real estate, underwritten on NOI ÷ cap rate — no credible SDE series exists. US Realty Consultants Mid-Year 2026 survey: limited-service average cap rate 8.7%; independents run 8%–10%+. NOI should carry a market management fee (2–4% of revenue) and an FF&E reserve.',
  },
  {
    id: 'other',
    label: 'Other Small Business',
    basis: 'sde',
    bandLow: 2.0,
    bandMid: 2.5,
    bandHigh: 3.0,
    sourcing: 'mixed',
    specialPurposeSba: false,
    earningsLabel: 'SDE',
    note: 'Generic band anchored on the IBBA/M&A Source Market Pulse size ladder: most sub-$1M deals across all industries close between 2.0x and 3.1x SDE. No industry-specific closed band — treat this as the roughest read in the tool.',
  },
] as const;

export function getIndustryProfile(id: string | null | undefined): IndustryProfile | null {
  if (!id) return null;
  return INDUSTRY_PROFILES.find((p) => p.id === id) ?? null;
}

export interface BusinessValuationInput {
  industryId?: string | null;
  annualRevenue?: number | null;
  /** Direct earnings entry (SDE, EBITDA, or NOI per the industry's basis). Wins over a recast. */
  earningsDirect?: number | null;
  /** SDE recast path (SDE-basis industries only): net income + add-backs. */
  netIncome?: number | null;
  ownerSalary?: number | null;
  ownerBenefits?: number | null;
  interest?: number | null;
  depreciationAmortization?: number | null;
  oneTimeExpenses?: number | null;
  personalExpenses?: number | null;
  monthlyRent?: number | null;
  /** Lease years remaining including tenant-controlled options. */
  leaseYearsRemaining?: number | null;
  yearsInBusiness?: number | null;
  ownerInvolvement?: OwnerInvolvement | null;
  revenueTrend?: RevenueTrend | null;
  /** null/undefined = not answered yet. */
  realEstateIncluded?: boolean | null;
  /** User-supplied real-estate value (appraisal/comps). Never estimated by the engine. */
  realEstateValue?: number | null;
  financialVerification?: FinancialVerification | null;
}

export interface BusinessValueFactor {
  label: string;
  direction: 'up' | 'down' | 'neutral';
  detail: string;
  /** Position-in-band points contributed (−1..+1 scale before clamping). */
  points: number;
}

export interface KremersScore {
  score: number;
  label: 'Strong' | 'Solid' | 'Early read' | 'Rough estimate';
  used: string[];
  strengthen: string[];
  explanation: string;
}

export interface BusinessSbaRead {
  downPaymentPct: number;
  /** Price the loan math runs on (business mid value + valued real estate, when provided). */
  priceBasis: number;
  loanAmount: number;
  annualDebtService: number;
  dscr: number | null;
  verdict: 'bankable' | 'tight' | 'below_coverage' | 'not_scored';
  maxSupportablePrice: number | null;
  assumedRatePct: number;
  note: string;
}

export interface BusinessValuationResult {
  status: 'valued' | 'insufficient';
  industry: IndustryProfile | null;
  basis: BusinessBasis | null;
  earnings: number | null;
  earningsBasisUsed: 'direct' | 'recast' | null;
  band: { low: number; mid: number; high: number } | null;
  appliedMultiple: number | null;
  appliedCapRatePct: number | null;
  valueLow: number | null;
  valueMid: number | null;
  valueHigh: number | null;
  realEstateValue: number | null;
  totalWithRealEstate: number | null;
  factors: BusinessValueFactor[];
  kremersScore: KremersScore | null;
  sba: BusinessSbaRead | null;
  missingInputs: string[];
  sourceNote: string | null;
}

export const BUSINESS_VALUATION_ENGINE_VERSION = 'v1.0';
/** Illustrative SBA rate used for the coverage screen. An assumption, never a quote. */
export const SBA_ILLUSTRATIVE_RATE_PCT = 10.5;
export const SBA_COVERAGE_TARGET = 1.25;

function isNum(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function pos(v: number | null | undefined): number | null {
  return isNum(v) && v > 0 ? v : null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundToHundred(val: number): number {
  return Math.round(val / 100) * 100;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/** Monthly-compounded amortization: annual debt service on a loan. */
function annualDebtService(principal: number, annualRatePct: number, years: number): number {
  if (principal <= 0) return 0;
  const i = annualRatePct / 100 / 12;
  const n = years * 12;
  const monthly = (principal * i) / (1 - Math.pow(1 + i, -n));
  return monthly * 12;
}

/** Largest loan a fixed annual debt-service budget supports. */
function maxLoanForAnnualDebt(budget: number, annualRatePct: number, years: number): number {
  if (budget <= 0) return 0;
  const i = annualRatePct / 100 / 12;
  const n = years * 12;
  const monthly = budget / 12;
  return (monthly * (1 - Math.pow(1 + i, -n))) / i;
}

type NumericInputField =
  | 'netIncome'
  | 'ownerSalary'
  | 'ownerBenefits'
  | 'interest'
  | 'depreciationAmortization'
  | 'oneTimeExpenses'
  | 'personalExpenses';

const ADD_BACK_FIELDS: { key: NumericInputField; label: string }[] = [
  { key: 'ownerSalary', label: "owner's salary" },
  { key: 'ownerBenefits', label: "owner's benefits" },
  { key: 'interest', label: 'interest' },
  { key: 'depreciationAmortization', label: 'depreciation & amortization' },
  { key: 'oneTimeExpenses', label: 'one-time expenses' },
  { key: 'personalExpenses', label: 'personal expenses run through the business' },
];

export function evaluateBusinessValuation(
  input: BusinessValuationInput
): BusinessValuationResult {
  const industry = getIndustryProfile(input.industryId ?? null);
  const missingInputs: string[] = [];

  // --- Earnings: direct entry wins; otherwise recast net income + add-backs (SDE basis only).
  let earnings: number | null = null;
  let earningsBasisUsed: 'direct' | 'recast' | null = null;
  const direct = pos(input.earningsDirect);
  if (direct !== null) {
    earnings = direct;
    earningsBasisUsed = 'direct';
  } else if (industry?.basis === 'sde' && isNum(input.netIncome)) {
    let recast = input.netIncome;
    for (const f of ADD_BACK_FIELDS) {
      const v = input[f.key];
      if (isNum(v)) recast += v;
    }
    if (recast > 0) {
      earnings = recast;
      earningsBasisUsed = 'recast';
    }
  }

  if (!industry) missingInputs.push('industry');
  if (earnings === null) {
    missingInputs.push(
      industry?.basis === 'cap_rate'
        ? 'net operating income (NOI)'
        : industry?.basis === 'ebitda'
          ? 'EBITDA'
          : 'earnings (SDE, or net income + add-backs)'
    );
  }
  if (!isNum(input.annualRevenue)) missingInputs.push('annual revenue');
  if (input.realEstateIncluded === false && !isNum(input.monthlyRent)) {
    missingInputs.push('monthly rent');
  }
  if (input.realEstateIncluded === false && !isNum(input.leaseYearsRemaining)) {
    missingInputs.push('lease years remaining (including options)');
  }
  if (!isNum(input.yearsInBusiness)) missingInputs.push('years in business');
  if (!input.ownerInvolvement) missingInputs.push('owner involvement');
  if (!input.revenueTrend) missingInputs.push('revenue trend');
  if (input.realEstateIncluded === null || input.realEstateIncluded === undefined) {
    missingInputs.push('whether real estate is included');
  }
  if (!input.financialVerification) missingInputs.push('how the financials are documented');

  if (!industry || earnings === null) {
    return {
      status: 'insufficient',
      industry,
      basis: industry?.basis ?? null,
      earnings,
      earningsBasisUsed,
      band: industry
        ? { low: industry.bandLow, mid: industry.bandMid, high: industry.bandHigh }
        : null,
      appliedMultiple: null,
      appliedCapRatePct: null,
      valueLow: null,
      valueMid: null,
      valueHigh: null,
      realEstateValue: null,
      totalWithRealEstate: null,
      factors: [],
      kremersScore: null,
      sba: null,
      missingInputs,
      sourceNote: industry?.note ?? null,
    };
  }

  // --- Position-in-band factor score.
  const factors: BusinessValueFactor[] = [];
  let score = 0;
  const addFactor = (
    label: string,
    direction: BusinessValueFactor['direction'],
    detail: string,
    points: number
  ) => {
    factors.push({ label, direction, detail, points });
    score += points;
  };

  if (isNum(input.yearsInBusiness)) {
    const y = input.yearsInBusiness;
    if (y >= 10)
      addFactor('Track record', 'up', `${y} years in business — buyers pay for a business that has already survived cycles.`, 0.3);
    else if (y >= 5)
      addFactor('Track record', 'up', `${y} years in business — past the fragile early years.`, 0.15);
    else if (y >= 3)
      addFactor('Track record', 'neutral', `${y} years in business — established, still proving durability.`, 0);
    else
      addFactor('Track record', 'down', `Under 3 years in business — a short track record is the first thing buyers discount.`, -0.3);
  }

  if (input.ownerInvolvement) {
    if (input.ownerInvolvement === 'absentee')
      addFactor('Owner involvement', 'up', 'Runs without the owner — the buyer is buying a system, not a job. That earns the top of the band.', 0.35);
    else if (input.ownerInvolvement === 'semi_absentee')
      addFactor('Owner involvement', 'up', 'Semi-absentee — staff handle the day-to-day, owner oversees. Buyers pay up for that.', 0.15);
    else
      addFactor('Owner involvement', 'down', 'Owner-operated — the buyer is buying themselves a job, so the price stays off the top of the band.', -0.15);
  }

  if (input.realEstateIncluded === true) {
    addFactor('Real estate', 'neutral', 'Real estate is in the deal and valued separately below — it is never folded into the earnings multiple.', 0);
  } else if (isNum(input.leaseYearsRemaining)) {
    const l = input.leaseYearsRemaining;
    if (l >= 10)
      addFactor('Lease runway', 'up', `${l} years of lease control (incl. options) — site security a lender can underwrite.`, 0.25);
    else if (l >= 5)
      addFactor('Lease runway', 'up', `${l} years of lease control (incl. options) — workable runway for a buyer and a lender.`, 0.1);
    else if (l >= 2)
      addFactor('Lease runway', 'down', `Only ${l} years of lease control — buyers discount a site they may have to leave, and lenders want the lease to outrun the loan.`, -0.15);
    else
      addFactor('Lease runway', 'down', `Under 2 years of lease control — the single biggest discount in most small-business deals. Extending the lease before listing usually pays for itself.`, -0.4);
  }

  if (input.revenueTrend) {
    if (input.revenueTrend === 'growing')
      addFactor('Revenue trend', 'up', 'Growing revenue — buyers pay for the direction, not just the level.', 0.25);
    else if (input.revenueTrend === 'flat')
      addFactor('Revenue trend', 'neutral', 'Flat revenue — steady, neither earning a premium nor taking a discount.', 0);
    else
      addFactor('Revenue trend', 'down', 'Declining revenue — buyers price where the business is heading, not where it has been.', -0.35);
  }

  if (industry.basis !== 'cap_rate') {
    if (earnings >= 500_000)
      addFactor('Earnings size', 'up', 'Earnings above $500K — the IBBA size ladder shows multiples step up with deal size.', 0.2);
    else if (earnings >= 250_000)
      addFactor('Earnings size', 'up', 'Earnings above $250K — past the smallest-deal discount on the IBBA size ladder.', 0.1);
    else if (earnings < 100_000)
      addFactor('Earnings size', 'down', 'Earnings under $100K — the IBBA size ladder prices the smallest deals at the lowest multiples.', -0.2);
  }

  const revenue = pos(input.annualRevenue);
  const rent = pos(input.monthlyRent);
  if (rent !== null && revenue !== null && input.realEstateIncluded !== true) {
    const rentPct = (rent * 12) / revenue;
    if (rentPct > 0.22)
      addFactor('Rent burden', 'down', `Rent is ${(rentPct * 100).toFixed(0)}% of revenue — heavy. Every rent dollar comes straight out of the earnings a buyer is paying for.`, -0.3);
    else if (rentPct > 0.15)
      addFactor('Rent burden', 'down', `Rent is ${(rentPct * 100).toFixed(0)}% of revenue — above the comfortable range for most buyers.`, -0.15);
    else if (rentPct <= 0.08)
      addFactor('Rent burden', 'up', `Rent is only ${(rentPct * 100).toFixed(0)}% of revenue — light occupancy cost supports the price.`, 0.05);
  }

  const position = clamp(0.5 + clamp(score, -1, 1) / 2, 0, 1);

  // Piecewise interpolation through the published median: neutral inputs
  // (position 0.5) land exactly on bandMid, the closed-sale median — not on
  // the arithmetic middle of the quartile band, which would drift off the
  // sourced anchor.
  const throughMedian = (low: number, mid: number, high: number): number =>
    position <= 0.5
      ? low + (position / 0.5) * (mid - low)
      : mid + ((position - 0.5) / 0.5) * (high - mid);

  // --- Value range.
  let appliedMultiple: number | null = null;
  let appliedCapRatePct: number | null = null;
  let valueLow: number;
  let valueMid: number;
  let valueHigh: number;
  if (industry.basis === 'cap_rate') {
    // Cap rates invert: the premium end of the band is the LOW cap rate.
    appliedCapRatePct = round2(
      throughMedian(industry.bandHigh, industry.bandMid, industry.bandLow)
    );
    valueLow = roundToHundred(earnings / (industry.bandHigh / 100));
    valueMid = roundToHundred(earnings / (appliedCapRatePct / 100));
    valueHigh = roundToHundred(earnings / (industry.bandLow / 100));
  } else {
    appliedMultiple = round2(throughMedian(industry.bandLow, industry.bandMid, industry.bandHigh));
    valueLow = roundToHundred(earnings * industry.bandLow);
    valueMid = roundToHundred(earnings * appliedMultiple);
    valueHigh = roundToHundred(earnings * industry.bandHigh);
  }

  const reValue =
    input.realEstateIncluded === true ? pos(input.realEstateValue) : null;
  const totalWithRealEstate = reValue !== null ? valueMid + reValue : null;

  // --- Kremers Score (explainable confidence).
  const used: string[] = [];
  const strengthen: string[] = [];
  let ks = 0;
  if (earningsBasisUsed === 'direct') {
    ks += 24;
    used.push(`${industry.earningsLabel} entered directly`);
  } else {
    const addBacksProvided = ADD_BACK_FIELDS.filter((f) => isNum(input[f.key])).length;
    ks += 18 + Math.min(10, addBacksProvided * 2);
    used.push(`SDE recast from net income + ${addBacksProvided} add-back line${addBacksProvided === 1 ? '' : 's'}`);
    if (addBacksProvided < ADD_BACK_FIELDS.length) {
      strengthen.push('any add-backs you left blank (owner benefits, one-time costs, personal expenses) — each one you document firms up the earnings figure');
    }
  }
  if (revenue !== null) {
    ks += 12;
    used.push('annual revenue (rent burden and earnings margin are checked against it)');
  } else {
    strengthen.push('annual revenue — without it, rent burden and earnings margin cannot be checked');
  }
  if (input.financialVerification === 'tax_returns') {
    ks += 18;
    used.push('financials documented on tax returns — the strongest proof a buyer or lender accepts');
  } else if (input.financialVerification === 'p_and_l') {
    ks += 10;
    used.push('financials from a profit & loss statement');
    strengthen.push('tax returns to back the P&L — lenders underwrite to tax returns, and verified earnings hold their multiple better');
  } else if (input.financialVerification === 'owner_stated') {
    ks += 4;
    used.push('owner-stated financials (unverified)');
    strengthen.push('a P&L or tax returns — owner-stated numbers are the first thing buyers discount');
  } else {
    strengthen.push('how the financials are documented — tax returns earn the most trust, then a P&L, then owner-stated');
  }
  if (rent !== null) {
    ks += 8;
    used.push('monthly rent');
  } else if (input.realEstateIncluded !== true) {
    strengthen.push('monthly rent — occupancy cost comes straight out of what a buyer will pay');
  }
  if (isNum(input.leaseYearsRemaining)) {
    ks += 8;
    used.push('lease years remaining including options');
  } else if (input.realEstateIncluded !== true) {
    strengthen.push('lease years remaining including options — lease runway moves price and decides whether a loan fits');
  }
  if (isNum(input.yearsInBusiness)) {
    ks += 8;
    used.push('years in business');
  } else {
    strengthen.push('years in business — track record is a real pricing factor');
  }
  if (input.ownerInvolvement) {
    ks += 7;
    used.push('owner involvement level');
  } else {
    strengthen.push('how much the owner works in the business — absentee-run businesses earn the top of the band');
  }
  if (input.revenueTrend) {
    ks += 7;
    used.push('revenue trend');
  } else {
    strengthen.push('revenue trend — buyers pay for direction, not just level');
  }
  if (input.realEstateIncluded !== null && input.realEstateIncluded !== undefined) {
    ks += 6;
    used.push(
      input.realEstateIncluded
        ? 'real estate included (valued separately, never inside the multiple)'
        : 'business-only sale (no real estate)'
    );
  } else {
    strengthen.push('whether real estate is in the deal — it is priced separately and changes the loan structure');
  }
  if (input.realEstateIncluded === true && reValue === null) {
    strengthen.push('a real-estate value from an appraisal or comps — until then only the business is valued');
  }

  let ksCap = 95;
  if (industry.sourcing === 'thin') ksCap = 55;
  else if (industry.id === 'other') ksCap = 60;
  else if (industry.sourcing === 'mixed') ksCap = 78;
  const ksCapped = Math.min(ks, ksCap);
  const ksLabel: KremersScore['label'] =
    ksCapped >= 75 ? 'Strong' : ksCapped >= 55 ? 'Solid' : ksCapped >= 35 ? 'Early read' : 'Rough estimate';
  const sourcingSentence =
    industry.sourcing === 'closed'
      ? `The ${industry.label} band comes from closed sales, so the range itself is well-grounded.`
      : industry.sourcing === 'mixed'
        ? `The ${industry.label} band mixes closed sales with broker data, so the score is capped at ${ksCap} — the range is honest, but published data spreads wider here.`
        : `Published data for ${industry.label} is thin, so the score is capped at ${ksCap} no matter how complete the inputs are — treat this as a starting range, not a pricing decision.`;
  const kremersScore: KremersScore = {
    score: ksCapped,
    label: ksLabel,
    used,
    strengthen,
    explanation:
      `Your Kremers Score is ${ksCapped} out of 100 (${ksLabel}). It is not a grade of your business — ` +
      `it measures how much of the picture this estimate actually has. It used: ${used.join('; ')}. ` +
      (strengthen.length
        ? `What would raise it: ${strengthen.join('; ')}. `
        : 'You gave it everything it asks for. ') +
      sourcingSentence,
  };

  // --- SBA coverage screen (illustrative, assumptions labeled).
  const downPct = industry.specialPurposeSba ? 0.15 : 0.1;
  const priceBasis = totalWithRealEstate ?? valueMid;
  const loanAmount = priceBasis * (1 - downPct);
  let debtService: number;
  if (totalWithRealEstate !== null && reValue !== null) {
    debtService =
      annualDebtService(valueMid * (1 - downPct), SBA_ILLUSTRATIVE_RATE_PCT, 10) +
      annualDebtService(reValue * (1 - downPct), SBA_ILLUSTRATIVE_RATE_PCT, 25);
  } else {
    debtService = annualDebtService(loanAmount, SBA_ILLUSTRATIVE_RATE_PCT, 10);
  }
  const dscr = debtService > 0 ? round2(earnings / debtService) : null;
  const maxBudget = earnings / SBA_COVERAGE_TARGET;
  const maxLoan = maxLoanForAnnualDebt(maxBudget, SBA_ILLUSTRATIVE_RATE_PCT, 10);
  const maxSupportablePrice = roundToHundred(maxLoan / (1 - downPct));
  const verdict: BusinessSbaRead['verdict'] =
    dscr === null ? 'not_scored' : dscr >= SBA_COVERAGE_TARGET ? 'bankable' : dscr >= 1.0 ? 'tight' : 'below_coverage';
  const sba: BusinessSbaRead = {
    downPaymentPct: downPct * 100,
    priceBasis,
    loanAmount: roundToHundred(loanAmount),
    annualDebtService: roundToHundred(debtService),
    dscr,
    verdict,
    maxSupportablePrice,
    assumedRatePct: SBA_ILLUSTRATIVE_RATE_PCT,
    note:
      `Screen only, on labeled assumptions: ${downPct * 100}% down` +
      (industry.specialPurposeSba ? ' (special-purpose property)' : '') +
      `, ${SBA_ILLUSTRATIVE_RATE_PCT}% illustrative rate (not a quote), 10-year term on the business` +
      (totalWithRealEstate !== null ? ', 25-year term on the real estate' : '') +
      `. Lenders restate earnings before this test — a market manager salary and market rent come out first — so a deal that clears here can still be tightened by an underwriter.`,
  };

  return {
    status: 'valued',
    industry,
    basis: industry.basis,
    earnings,
    earningsBasisUsed,
    band: { low: industry.bandLow, mid: industry.bandMid, high: industry.bandHigh },
    appliedMultiple,
    appliedCapRatePct,
    valueLow,
    valueMid,
    valueHigh,
    realEstateValue: reValue,
    totalWithRealEstate,
    factors,
    kremersScore,
    sba,
    missingInputs,
    sourceNote: industry.note,
  };
}
