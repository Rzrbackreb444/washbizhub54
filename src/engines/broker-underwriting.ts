/**
 * WashBizHub Broker Underwriting, BOV, Water-Bill Verification,
 * Exit Strategy Lift, Auto-Tagging, and Two-Way Buyer <-> Seller Matching Engine.
 * Pure deterministic logic decoupled from UI for unit testing.
 */

export type StoreArchetype = 'zombie_mat' | 'modernized_high_spin' | 'real_estate_included';

export type DealStage =
  | 'fb_lead'
  | 'bov_issued'
  | 'pre_sale_prep'
  | 'under_loi'
  | 'due_diligence'
  | 'closing';

export type BuyerQualification = 'unverified' | 'pof_verified' | 'sba_prequal';

export type BuyerPipelineStatus = 'new' | 'contacted' | 'pof_verified' | 'matched';

export type CrmSyncStatus = 'washbizhub_only' | 'pushed_to_gse';

export type BuyerTimeline =
  | 'immediate_30d'
  | '1_3_months'
  | '3_6_months'
  | '6_12_months'
  | 'exploring'
  | 'flexible';

export type SellerTimeline =
  | 'immediate_30d'
  | '3_6_months'
  | '6_18_months'
  | 'exploring';

export type ServiceInterest = 'financing' | 'consulting' | 'exit_strategy';

export type SellerInterest =
  | 'confidential_listing'
  | 'exit_strategy_6_18m'
  | 'equipment_retool';

export type BuyerSource = 'broker_desk' | 'public_intake';

export type EmailDeliveryStatus = 'sent' | 'failed' | 'pending';

export const CRM_SYNC_LABELS: Record<CrmSyncStatus, string> = {
  washbizhub_only: 'WashBizHub Only',
  pushed_to_gse: 'Pushed to GSE CRM',
};

export const BUYER_PIPELINE_LABELS: Record<BuyerPipelineStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  pof_verified: 'POF Verified',
  matched: 'Matched',
};

export const TIMELINE_LABELS: Record<BuyerTimeline, string> = {
  immediate_30d: 'Immediate (0–30 days)',
  '1_3_months': '1–3 months',
  '3_6_months': '3–6 months',
  '6_12_months': '6–12 months',
  exploring: 'Just Exploring',
  flexible: 'Flexible',
};

export const SELLER_TIMELINE_LABELS: Record<SellerTimeline, string> = {
  immediate_30d: 'Ready Now (0–30d)',
  '3_6_months': '3–6 Months',
  '6_18_months': '6–18 Month Exit Prep',
  exploring: 'Just Exploring',
};

export const SERVICE_INTEREST_LABELS: Record<ServiceInterest, string> = {
  financing: 'Financing / SBA',
  consulting: 'Consulting',
  exit_strategy: 'Exit Strategy',
};

export const SELLER_INTEREST_LABELS: Record<SellerInterest, string> = {
  confidential_listing: 'Confidential Listing',
  exit_strategy_6_18m: '6–18 Mo Exit Strategy',
  equipment_retool: 'Equipment Retool / Value-Add',
};

export interface BuyerBudgetTierOption {
  id: string;
  label: string;
  minBudget: number;
  maxBudget: number;
}

export const BUYER_BUDGET_TIERS: readonly BuyerBudgetTierOption[] = [
  { id: 'under_250k', label: 'Under $250k', minBudget: 50_000, maxBudget: 250_000 },
  { id: '250k_500k', label: '$250k–$500k', minBudget: 250_000, maxBudget: 500_000 },
  { id: '500k_1m', label: '$500k–$1M', minBudget: 500_000, maxBudget: 1_000_000 },
  { id: '1m_2_5m', label: '$1M–$2.5M', minBudget: 1_000_000, maxBudget: 2_500_000 },
  { id: '2_5m_plus', label: '$2.5M+', minBudget: 2_500_000, maxBudget: 5_000_000 },
] as const;

export interface BuyerLiquidCashTierOption {
  id: string;
  label: string;
  liquidCapital: number;
}

export const BUYER_LIQUID_CASH_TIERS: readonly BuyerLiquidCashTierOption[] = [
  { id: 'under_50k', label: 'Under $50k', liquidCapital: 35_000 },
  { id: '50k_100k', label: '$50k–$100k', liquidCapital: 75_000 },
  { id: '100k_250k', label: '$100k–$250k', liquidCapital: 150_000 },
  { id: '250k_500k', label: '$250k–$500k', liquidCapital: 350_000 },
  { id: '500k_plus', label: '$500k+', liquidCapital: 600_000 },
] as const;

export const BUYER_TIMELINE_PILLS: readonly { value: BuyerTimeline; label: string }[] = [
  { value: 'immediate_30d', label: 'Ready Now (0–30d)' },
  { value: '1_3_months', label: '1–3 Months' },
  { value: '3_6_months', label: '3–6 Months' },
  { value: 'exploring', label: 'Just Exploring' },
] as const;

export const BUYER_HELP_CHIPS: readonly { value: ServiceInterest; label: string }[] = [
  { value: 'financing', label: 'Financing / SBA' },
  { value: 'consulting', label: 'Consulting / Store Evaluation' },
  { value: 'exit_strategy', label: 'Exit Strategy / Selling a Store' },
] as const;

export const SELLER_TIMELINE_PILLS: readonly { value: SellerTimeline; label: string }[] = [
  { value: 'immediate_30d', label: 'Ready Now (0–30d)' },
  { value: '3_6_months', label: '3–6 Months' },
  { value: '6_18_months', label: '6–18 Month Exit Prep' },
  { value: 'exploring', label: 'Just Exploring' },
] as const;

export const SELLER_HELP_CHIPS: readonly { value: SellerInterest; label: string }[] = [
  { value: 'confidential_listing', label: 'Confidential Listing' },
  { value: 'exit_strategy_6_18m', label: '6–18 Mo Exit Strategy' },
  { value: 'equipment_retool', label: 'Equipment Retool / Value-Add' },
] as const;

export interface BrokerDeal {
  id: string;
  codeName: string;
  city: string;
  state: string;
  address?: string;
  archetype: StoreArchetype;
  stage: DealStage;
  crmSyncStatus: CrmSyncStatus;
  gseDealId: string;
  askingPrice: number;
  needValuation?: boolean;
  annualGross: number;
  annualSde: number;
  monthlyRent: number;
  leaseYearsRemaining: number;
  machineCount: number;
  washerCount?: number;
  dryerCount?: number;
  avgEquipmentAgeYears?: number;
  realEstateIncluded?: boolean;
  sqFt: number;
  cleanbiScore: number;
  coBrokerName?: string;
  sellerName?: string;
  sellerEmail?: string;
  sellerPhone?: string;
  sellingTimeline?: SellerTimeline;
  sellerInterests?: SellerInterest[];
  motivatedSeller?: boolean;
  source?: BuyerSource;
  emailDeliveryStatus?: EmailDeliveryStatus;
  emailDeliveryError?: string;
  notes: string;
  createdAt: string;
}

export interface VerifiedBuyer {
  id: string;
  name: string;
  contact: string;
  email?: string;
  phone?: string;
  targetLocation?: string;
  targetStates: string[]; // 2-letter abbreviations or "ANY"
  minBudget: number;
  maxBudget: number;
  budgetTier?: string;
  liquidCapital: number;
  liquidCashTier?: string;
  qualification: BuyerQualification;
  pipelineStatus?: BuyerPipelineStatus;
  timeline: BuyerTimeline;
  hotBuyer?: boolean;
  serviceInterests: ServiceInterest[];
  preferredArchetypes: StoreArchetype[];
  crmSyncStatus: CrmSyncStatus;
  gseDealId: string;
  source: BuyerSource;
  emailDeliveryStatus?: EmailDeliveryStatus;
  emailDeliveryError?: string;
  notes: string;
  createdAt: string;
}

// ============================================================================
// 0. AUTO-TAGGING & LOCATION EXTRACTION HELPERS
// ============================================================================

export function isHotBuyer(input: {
  liquidCapital: number;
  timeline: BuyerTimeline;
}): boolean {
  return (
    input.liquidCapital >= 100_000 &&
    (input.timeline === 'immediate_30d' || input.timeline === '1_3_months')
  );
}

export function isMotivatedSeller(timeline?: SellerTimeline): boolean {
  return timeline === 'immediate_30d' || timeline === '3_6_months';
}

export function resolveBuyerPipelineStatus(
  buyer: Pick<VerifiedBuyer, 'pipelineStatus' | 'qualification'>
): BuyerPipelineStatus {
  if (buyer.pipelineStatus) return buyer.pipelineStatus;
  if (buyer.qualification === 'pof_verified' || buyer.qualification === 'sba_prequal') {
    return 'pof_verified';
  }
  return 'new';
}

const US_STATE_MAP: Record<string, string> = {
  alabama: 'AL',
  alaska: 'AK',
  arizona: 'AZ',
  arkansas: 'AR',
  california: 'CA',
  colorado: 'CO',
  connecticut: 'CT',
  delaware: 'DE',
  florida: 'FL',
  georgia: 'GA',
  hawaii: 'HI',
  idaho: 'ID',
  illinois: 'IL',
  indiana: 'IN',
  iowa: 'IA',
  kansas: 'KS',
  kentucky: 'KY',
  louisiana: 'LA',
  maine: 'ME',
  maryland: 'MD',
  massachusetts: 'MA',
  michigan: 'MI',
  minnesota: 'MN',
  mississippi: 'MS',
  missouri: 'MO',
  montana: 'MT',
  nebraska: 'NE',
  nevada: 'NV',
  'new hampshire': 'NH',
  'new jersey': 'NJ',
  'new mexico': 'NM',
  'new york': 'NY',
  'north carolina': 'NC',
  'north dakota': 'ND',
  ohio: 'OH',
  oklahoma: 'OK',
  oregon: 'OR',
  pennsylvania: 'PA',
  'rhode island': 'RI',
  'south carolina': 'SC',
  'south dakota': 'SD',
  tennessee: 'TN',
  texas: 'TX',
  utah: 'UT',
  vermont: 'VT',
  virginia: 'VA',
  washington: 'WA',
  'west virginia': 'WV',
  wisconsin: 'WI',
  wyoming: 'WY',
  'district of columbia': 'DC',
};

const VALID_STATE_CODES = new Set<string>(Object.values(US_STATE_MAP));

const MAJOR_METRO_STATE_HINTS: Record<string, string> = {
  dallas: 'TX',
  dfw: 'TX',
  houston: 'TX',
  austin: 'TX',
  'san antonio': 'TX',
  miami: 'FL',
  orlando: 'FL',
  tampa: 'FL',
  jacksonville: 'FL',
  phoenix: 'AZ',
  scottsdale: 'AZ',
  tucson: 'AZ',
  atlanta: 'GA',
  chicago: 'IL',
  denver: 'CO',
  seattle: 'WA',
  boston: 'MA',
  nashville: 'TN',
  charlotte: 'NC',
  raleigh: 'NC',
  'las vegas': 'NV',
  'los angeles': 'CA',
  'san diego': 'CA',
  'san francisco': 'CA',
  sacramento: 'CA',
  philadelphia: 'PA',
  pittsburgh: 'PA',
  detroit: 'MI',
  minneapolis: 'MN',
  columbus: 'OH',
  cleveland: 'OH',
  cincinnati: 'OH',
  indianapolis: 'IN',
  portland: 'OR',
  'kansas city': 'MO',
  'st louis': 'MO',
  'salt lake': 'UT',
};

// Avoid treating common 2-letter English words as US state codes when uncapitalized
const AMBIGUOUS_LOWERCASE_CODES = new Set(['IN', 'OR', 'ME', 'OK', 'HI', 'OH', 'LA', 'PA', 'DE', 'ID', 'AL']);

export function extractStatesFromLocation(locationText: string): string[] {
  const raw = locationText.trim();
  if (!raw) return ['ANY'];
  const lower = raw.toLowerCase();

  if (/\b(nationwide|anywhere|any state|national|all states|us-wide)\b/i.test(raw)) {
    return ['ANY'];
  }

  const found = new Set<string>();

  // 1. Match full state names
  for (const [name, code] of Object.entries(US_STATE_MAP)) {
    const pattern = new RegExp(`\\b${name.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (pattern.test(lower)) {
      found.add(code);
    }
  }

  // 2. Match explicit 2-letter state codes (uppercase always accepted; lowercase only if unambiguous or preceded by comma)
  const tokenRegex = /(?:,\s*|\b)([A-Za-z]{2})\b/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(raw)) !== null) {
    const token = match[1];
    const upper = token.toUpperCase();
    if (!VALID_STATE_CODES.has(upper)) continue;
    const isUppercase = token === upper;
    const precededByComma = match[0].trimStart().startsWith(',');
    if (isUppercase || precededByComma || !AMBIGUOUS_LOWERCASE_CODES.has(upper)) {
      found.add(upper);
    }
  }

  // 3. Match major metro names if no state code explicitly provided for them
  for (const [metro, code] of Object.entries(MAJOR_METRO_STATE_HINTS)) {
    const pattern = new RegExp(`\\b${metro.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (pattern.test(lower)) {
      found.add(code);
    }
  }

  const list = Array.from(found).slice(0, 12);
  return list.length > 0 ? list : ['ANY'];
}

export function extractCityAndStateFromAddress(address: string): {
  city: string;
  state: string;
} {
  const cleaned = address.trim();
  if (!cleaned) return { city: 'Confidential Market', state: 'US' };

  const states = extractStatesFromLocation(cleaned);
  const state = states[0] && states[0] !== 'ANY' ? states[0] : 'US';

  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 3) {
    // e.g. "2100 Ross Ave, Dallas, TX 75201, USA" -> city is parts[1] (or second-to-last before state)
    const stateIdx = parts.findIndex((p) => new RegExp(`\\b${state}\\b`, 'i').test(p));
    if (stateIdx > 0) {
      return { city: parts[stateIdx - 1].slice(0, 80), state };
    }
    return { city: parts[1].slice(0, 80), state };
  }

  if (parts.length === 2) {
    // e.g. "Dallas, TX" or "Dallas, Texas"
    return { city: parts[0].slice(0, 80), state };
  }

  // Single token like "Dallas TX" or "Phoenix Metro"
  const withoutState = cleaned.replace(new RegExp(`\\b${state}\\b`, 'gi'), '').trim();
  return {
    city: (withoutState || cleaned).slice(0, 80),
    state,
  };
}

export function buildLeadMailtoUrl(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const cleanTo = params.to.trim().replace(/[^\w.+@-]/g, '');
  const safeSubject = encodeURIComponent(params.subject.slice(0, 200));
  const safeBody = encodeURIComponent(params.body.slice(0, 1800));
  return `mailto:${cleanTo}?subject=${safeSubject}&body=${safeBody}`;
}

// ============================================================================
// 1. WATER & UTILITY-BILL REVENUE VERIFICATION
// ============================================================================

export interface WaterAuditInput {
  monthlyWaterGallons: number;
  gallonsPerWashCycle: number; // Industry avg: 18-24 gal high-spin, 26-34 gal older hard-mount
  avgWashVendPrice: number;
  dryerRevenueRatio: number; // Typical 0.35 - 0.45 of washer revenue
  wdfMonthlyRevenue: number;
  monthlyUtilityTotal: number; // Water + sewer + gas + electric
  sellerClaimedAnnualGross: number;
}

export interface WaterAuditResult {
  monthlyWashCycles: number;
  verifiedMonthlyWasherRev: number;
  verifiedMonthlyDryerRev: number;
  verifiedAnnualGross: number;
  varianceDollars: number;
  variancePercent: number;
  utilityToRevenuePercent: number;
  verdict: 'verified' | 'understated_upside' | 'overstated_risk';
  flags: string[];
}

export function verifyRevenueFromWaterBill(input: WaterAuditInput): WaterAuditResult {
  const safeGallonsPerWash = Math.max(1, input.gallonsPerWashCycle);
  const monthlyWashCycles = input.monthlyWaterGallons / safeGallonsPerWash;
  const verifiedMonthlyWasherRev = monthlyWashCycles * Math.max(0, input.avgWashVendPrice);
  const verifiedMonthlyDryerRev = verifiedMonthlyWasherRev * Math.max(0, input.dryerRevenueRatio);
  const verifiedMonthlyTotal =
    verifiedMonthlyWasherRev + verifiedMonthlyDryerRev + Math.max(0, input.wdfMonthlyRevenue);
  const verifiedAnnualGross = Math.round(verifiedMonthlyTotal * 12);

  const varianceDollars = verifiedAnnualGross - input.sellerClaimedAnnualGross;
  const variancePercent =
    input.sellerClaimedAnnualGross > 0
      ? Number(((varianceDollars / input.sellerClaimedAnnualGross) * 100).toFixed(1))
      : 0;

  const utilityToRevenuePercent =
    verifiedAnnualGross > 0
      ? Number((((input.monthlyUtilityTotal * 12) / verifiedAnnualGross) * 100).toFixed(1))
      : 0;

  const flags: string[] = [];
  let verdict: WaterAuditResult['verdict'] = 'verified';

  if (input.sellerClaimedAnnualGross > 0) {
    if (variancePercent <= -12) {
      verdict = 'overstated_risk';
      flags.push(
        `Seller claimed gross exceeds water-verified revenue by ${Math.abs(variancePercent)}%. Request 24 months of municipal water/sewer bills and tax returns before LOI.`
      );
    } else if (variancePercent >= 12) {
      verdict = 'understated_upside';
      flags.push(
        `Water usage supports ${variancePercent}% more revenue than reported — check for unreported cash, leaking dump valves, or unbilled WDF.`
      );
    } else {
      flags.push('Water-meter consumption aligns within ±12% of seller-reported gross revenue.');
    }
  }

  if (utilityToRevenuePercent > 24) {
    flags.push(
      `Utility ratio (${utilityToRevenuePercent}%) exceeds the 15–22% healthy benchmark — audit water heaters, dump valves, and vend pricing.`
    );
  } else if (utilityToRevenuePercent > 0 && utilityToRevenuePercent <= 22) {
    flags.push(`Utility ratio (${utilityToRevenuePercent}%) is inside the 15–22% industry target.`);
  }

  return {
    monthlyWashCycles: Math.round(monthlyWashCycles),
    verifiedMonthlyWasherRev: Math.round(verifiedMonthlyWasherRev),
    verifiedMonthlyDryerRev: Math.round(verifiedMonthlyDryerRev),
    verifiedAnnualGross,
    varianceDollars,
    variancePercent,
    utilityToRevenuePercent,
    verdict,
    flags,
  };
}

// ============================================================================
// 2. BROKER OPINION OF VALUE (BOV) & EXIT STRATEGY MULTIPLE LIFT
// ============================================================================

export interface BOVInput {
  archetype: StoreArchetype;
  annualGross: number;
  annualSde: number;
  monthlyRent: number;
  leaseYearsRemaining: number;
  realEstateValue: number; // Used when archetype === 'real_estate_included'
  capexDeduction: number; // Deferred maintenance / inspection punch-list deduction
}

export interface BOVResult {
  multipleRange: { low: number; mid: number; high: number };
  businessValue: { low: number; mid: number; high: number };
  totalSuggestedPrice: { low: number; mid: number; high: number };
  rentToRevenuePercent: number;
  leaseHealth: 'bankable' | 'extension_needed' | 'deal_killer';
  notes: string[];
}

const ARCHETYPE_MULTIPLES: Record<StoreArchetype, { low: number; mid: number; high: number }> = {
  zombie_mat: { low: 2.0, mid: 2.5, high: 3.0 },
  modernized_high_spin: { low: 3.5, mid: 4.0, high: 4.75 },
  real_estate_included: { low: 3.25, mid: 3.75, high: 4.5 },
};

export function calculateBOV(input: BOVInput): BOVResult {
  const base = ARCHETYPE_MULTIPLES[input.archetype];
  let leaseAdj = 0;
  let leaseHealth: BOVResult['leaseHealth'] = 'bankable';
  const notes: string[] = [];

  if (input.archetype === 'real_estate_included') {
    leaseHealth = 'bankable';
    notes.push('Real estate ownership eliminates lease-expiration risk and supports 25-year SBA 504/7(a) amortization.');
  } else if (input.leaseYearsRemaining < 5) {
    leaseAdj = -0.75;
    leaseHealth = 'deal_killer';
    notes.push('Under 5 years remaining on lease — most SBA lenders require 10+ years including options before funding.');
  } else if (input.leaseYearsRemaining < 10) {
    leaseAdj = -0.35;
    leaseHealth = 'extension_needed';
    notes.push('Lease under 10 years trims buyer multiple. Negotiate an extension/option rider with landlord prior to listing.');
  } else {
    leaseHealth = 'bankable';
    notes.push('10+ year lease horizon meets SBA lending guidelines and supports full market multiples.');
  }

  const rentToRevenuePercent =
    input.annualGross > 0
      ? Number((((input.monthlyRent * 12) / input.annualGross) * 100).toFixed(1))
      : 0;

  if (input.archetype !== 'real_estate_included' && rentToRevenuePercent > 22) {
    leaseAdj -= 0.25;
    notes.push(`Rent-to-revenue (${rentToRevenuePercent}%) exceeds the 20% ceiling — compresses SDE and buyer financing.`);
  }

  const multipleRange = {
    low: Number(Math.max(1.25, base.low + leaseAdj).toFixed(2)),
    mid: Number(Math.max(1.5, base.mid + leaseAdj).toFixed(2)),
    high: Number(Math.max(1.75, base.high + leaseAdj).toFixed(2)),
  };

  const sde = Math.max(0, input.annualSde);
  const capex = Math.max(0, input.capexDeduction);
  const reVal = input.archetype === 'real_estate_included' ? Math.max(0, input.realEstateValue) : 0;

  const businessValue = {
    low: Math.max(0, Math.round(sde * multipleRange.low - capex)),
    mid: Math.max(0, Math.round(sde * multipleRange.mid - capex)),
    high: Math.max(0, Math.round(sde * multipleRange.high - capex)),
  };

  const totalSuggestedPrice = {
    low: businessValue.low + reVal,
    mid: businessValue.mid + reVal,
    high: businessValue.high + reVal,
  };

  if (capex > 0) {
    notes.push(`Applied $${capex.toLocaleString()} deferred CapEx / inspection punch-list adjustment.`);
  }

  return {
    multipleRange,
    businessValue,
    totalSuggestedPrice,
    rentToRevenuePercent,
    leaseHealth,
    notes,
  };
}

export const BOV_MULTIPLIER_SLIDER_BOUNDS = {
  min: 2.5,
  max: 4.5,
  step: 0.05,
} as const;

export interface BovBenchmarkMultiplePreset {
  value: number;
  label: string;
  tier: string;
}

export const BOV_BENCHMARK_MULTIPLE_PRESETS: readonly BovBenchmarkMultiplePreset[] = [
  { value: 3.0, label: '3.0x', tier: 'Value-Add' },
  { value: 3.5, label: '3.5x', tier: 'Market Avg' },
  { value: 4.0, label: '4.0x', tier: 'Prime Store' },
] as const;

export interface SimulatedBOVResult {
  simulatedMultiple: number;
  modelMidMultiple: number;
  multipleDeltaVsModel: number;
  simulatedBusinessValue: number;
  simulatedExitPrice: number;
  realEstateContribution: number;
  varianceVsModelDollars: number;
  varianceVsModelPercent: number;
  impliedGrossMultiple: number;
  impliedSdeYieldPercent: number;
  isWithinModelBand: boolean;
  pricingPosition: 'below_band' | 'within_band' | 'above_band';
}

export function clampBovSliderMultiple(value: number): number {
  const safe = Number.isFinite(value) ? value : BOV_MULTIPLIER_SLIDER_BOUNDS.min;
  const clamped = Math.min(
    BOV_MULTIPLIER_SLIDER_BOUNDS.max,
    Math.max(BOV_MULTIPLIER_SLIDER_BOUNDS.min, safe)
  );
  return Number((Math.round(clamped / BOV_MULTIPLIER_SLIDER_BOUNDS.step) * BOV_MULTIPLIER_SLIDER_BOUNDS.step).toFixed(2));
}

export function simulateBovAtMultiple(
  input: BOVInput,
  simulatedMultiple: number,
  baseBov?: BOVResult
): SimulatedBOVResult {
  const bov = baseBov ?? calculateBOV(input);
  const multiple = Number(
    Math.min(6.0, Math.max(1.0, Number.isFinite(simulatedMultiple) ? simulatedMultiple : bov.multipleRange.mid)).toFixed(2)
  );
  const sde = Math.max(0, input.annualSde);
  const capex = Math.max(0, input.capexDeduction);
  const realEstateContribution =
    input.archetype === 'real_estate_included' ? Math.max(0, input.realEstateValue) : 0;

  const simulatedBusinessValue = Math.max(0, Math.round(sde * multiple - capex));
  const simulatedExitPrice = simulatedBusinessValue + realEstateContribution;

  const modelMidPrice = bov.totalSuggestedPrice.mid;
  const varianceVsModelDollars = simulatedExitPrice - modelMidPrice;
  const varianceVsModelPercent =
    modelMidPrice > 0
      ? Number(((varianceVsModelDollars / modelMidPrice) * 100).toFixed(1))
      : 0;
  const multipleDeltaVsModel = Number((multiple - bov.multipleRange.mid).toFixed(2));

  const impliedGrossMultiple =
    input.annualGross > 0
      ? Number((simulatedBusinessValue / input.annualGross).toFixed(2))
      : 0;
  const impliedSdeYieldPercent =
    simulatedExitPrice > 0
      ? Number(((sde / simulatedExitPrice) * 100).toFixed(1))
      : 0;

  let pricingPosition: SimulatedBOVResult['pricingPosition'] = 'within_band';
  if (multiple < bov.multipleRange.low - 0.001) {
    pricingPosition = 'below_band';
  } else if (multiple > bov.multipleRange.high + 0.001) {
    pricingPosition = 'above_band';
  }

  return {
    simulatedMultiple: multiple,
    modelMidMultiple: bov.multipleRange.mid,
    multipleDeltaVsModel,
    simulatedBusinessValue,
    simulatedExitPrice,
    realEstateContribution,
    varianceVsModelDollars,
    varianceVsModelPercent,
    impliedGrossMultiple,
    impliedSdeYieldPercent,
    isWithinModelBand: pricingPosition === 'within_band',
    pricingPosition,
  };
}

export interface ExitPrepInput {
  currentAnnualGross: number;
  currentAnnualSde: number;
  currentMultiple: number;
  vendPriceLiftPercent: number; // e.g. 10 = +10% vend lift (mostly pure margin)
  utilityTrimPercentOfGross: number; // e.g. 3 = save 3% of gross on utilities
  addedMonthlyWdfNet: number; // Net monthly profit from WDF / commercial accounts
  leaseExtensionMultipleLift: number; // e.g. 0.5x - 1.0x from extending lease to 10+ yrs
}

export interface ExitPrepResult {
  currentValue: number;
  projectedAnnualSde: number;
  projectedMultiple: number;
  projectedExitValue: number;
  equityGain: number;
  equityGainPercent: number;
}

export function calculateExitPrepLift(input: ExitPrepInput): ExitPrepResult {
  const currentValue = Math.round(Math.max(0, input.currentAnnualSde) * Math.max(0, input.currentMultiple));
  // Vend price increases drop ~85% directly to SDE after minor volume elasticity
  const vendSdeGain = input.currentAnnualGross * (Math.max(0, input.vendPriceLiftPercent) / 100) * 0.85;
  const utilitySdeGain = input.currentAnnualGross * (Math.max(0, input.utilityTrimPercentOfGross) / 100);
  const wdfAnnualSdeGain = Math.max(0, input.addedMonthlyWdfNet) * 12;

  const projectedAnnualSde = Math.round(
    Math.max(0, input.currentAnnualSde) + vendSdeGain + utilitySdeGain + wdfAnnualSdeGain
  );
  const projectedMultiple = Number(
    (Math.max(0, input.currentMultiple) + Math.max(0, input.leaseExtensionMultipleLift)).toFixed(2)
  );
  const projectedExitValue = Math.round(projectedAnnualSde * projectedMultiple);
  const equityGain = projectedExitValue - currentValue;
  const equityGainPercent =
    currentValue > 0 ? Number(((equityGain / currentValue) * 100).toFixed(1)) : 0;

  return {
    currentValue,
    projectedAnnualSde,
    projectedMultiple,
    projectedExitValue,
    equityGain,
    equityGainPercent,
  };
}

// ============================================================================
// 3. TWO-WAY BUYER <-> SELLER AUTO-MATCHING ENGINE & 25% CO-BROKER MATH
// ============================================================================

export interface BuyerDealMatch {
  buyer: VerifiedBuyer;
  score: number; // 0-100
  reasons: string[];
  isHotBuyer: boolean;
}

export interface DealBuyerMatch {
  deal: BrokerDeal;
  score: number; // 0-100
  reasons: string[];
  isMotivatedSeller: boolean;
}

function scoreBuyerAndDealPair(
  deal: BrokerDeal,
  buyer: VerifiedBuyer
): { score: number; reasons: string[]; hot: boolean; motivated: boolean } {
  const dealState = deal.state.trim().toUpperCase();
  const dealCity = deal.city.trim().toLowerCase();
  const buyerLocationLower = (buyer.targetLocation ?? '').trim().toLowerCase();

  let score = 0;
  const reasons: string[] = [];

  // 1. Location / State / Metro match (35 pts)
  const normalizedTargets = buyer.targetStates.map((s) => s.trim().toUpperCase());
  const cityMatched =
    dealCity.length >= 3 && buyerLocationLower.includes(dealCity);

  if (cityMatched) {
    score += 35;
    reasons.push(`Metro match (${deal.city}, ${dealState})`);
  } else if (dealState && dealState !== 'US' && normalizedTargets.includes(dealState)) {
    score += 35;
    reasons.push(`Target state match (${dealState})`);
  } else if (normalizedTargets.includes('ANY') || normalizedTargets.includes('ALL')) {
    score += 22;
    reasons.push('Nationwide buyer mandate');
  }

  // 2. Budget range match (30 pts) — handle Need Valuation / BOV (askingPrice === 0) gracefully
  const effectiveAsking =
    deal.askingPrice > 0
      ? deal.askingPrice
      : deal.annualSde > 0
        ? Math.round(deal.annualSde * 3.5)
        : deal.annualGross > 0
          ? Math.round(deal.annualGross * 1.1)
          : 0;

  if (effectiveAsking > 0) {
    if (effectiveAsking >= buyer.minBudget && effectiveAsking <= buyer.maxBudget) {
      score += 30;
      reasons.push(
        deal.askingPrice > 0
          ? 'Asking price inside target budget'
          : 'Estimated value inside target budget'
      );
    } else if (
      effectiveAsking <= buyer.maxBudget * 1.15 &&
      effectiveAsking >= buyer.minBudget * 0.85
    ) {
      score += 15;
      reasons.push('Within 15% of buyer budget range');
    }
  } else if (deal.needValuation) {
    score += 18;
    reasons.push('Valuation / BOV pending — open budget fit');
  }

  // 3. Down payment / liquidity check (15 pts — 20% equity cushion)
  if (effectiveAsking > 0) {
    const neededDownPayment = effectiveAsking * 0.2;
    if (buyer.liquidCapital >= neededDownPayment) {
      score += 15;
      reasons.push('Liquid capital covers 20%+ down payment');
    }
  } else if (buyer.liquidCapital >= 100_000) {
    score += 12;
    reasons.push('$100k+ liquid cash ready');
  }

  // 4. Store archetype preference (10 pts)
  if (buyer.preferredArchetypes.includes(deal.archetype)) {
    score += 10;
    reasons.push('Matches preferred store archetype');
  }

  // 5. Financing verification (10 pts)
  if (buyer.qualification === 'sba_prequal') {
    score += 10;
    reasons.push('SBA Pre-Qualified');
  } else if (buyer.qualification === 'pof_verified') {
    score += 8;
    reasons.push('Proof of Funds verified');
  }

  const hot =
    buyer.hotBuyer === true ||
    isHotBuyer({ liquidCapital: buyer.liquidCapital, timeline: buyer.timeline });

  if (hot) {
    reasons.push('Hot Buyer ($100k+ liquid · 0–3 mo)');
  }

  const motivated =
    deal.motivatedSeller === true || isMotivatedSeller(deal.sellingTimeline);

  if (motivated) {
    reasons.push('Motivated Seller');
  }

  return {
    score: Math.min(100, score),
    reasons,
    hot,
    motivated,
  };
}

export function matchBuyersToDeal(deal: BrokerDeal, buyers: VerifiedBuyer[]): BuyerDealMatch[] {
  return buyers
    .map((buyer) => {
      const { score, reasons, hot } = scoreBuyerAndDealPair(deal, buyer);
      return { buyer, score, reasons, isHotBuyer: hot };
    })
    .filter((m) => m.score >= 30)
    .sort((a, b) => {
      // Prioritize Hot Buyer leads first, then highest match score
      if (a.isHotBuyer !== b.isHotBuyer) return a.isHotBuyer ? -1 : 1;
      return b.score - a.score;
    });
}

export function matchDealsToBuyer(buyer: VerifiedBuyer, deals: BrokerDeal[]): DealBuyerMatch[] {
  return deals
    .map((deal) => {
      const { score, reasons, motivated } = scoreBuyerAndDealPair(deal, buyer);
      return { deal, score, reasons, isMotivatedSeller: motivated };
    })
    .filter((m) => m.score >= 30)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.isMotivatedSeller !== b.isMotivatedSeller) return a.isMotivatedSeller ? -1 : 1;
      return 0;
    });
}

export function calculateReferralFee(engagementFee: number, ratePercent = 25): {
  grossFee: number;
  partnerPayout: number;
  netRetained: number;
} {
  const grossFee = Math.max(0, engagementFee);
  const rate = Math.max(0, Math.min(100, ratePercent)) / 100;
  const partnerPayout = Math.round(grossFee * rate * 100) / 100;
  const netRetained = Math.round((grossFee - partnerPayout) * 100) / 100;
  return { grossFee, partnerPayout, netRetained };
}

export function generateFacebookGroupTeaser(deal: BrokerDeal): string {
  const archetypeLabels: Record<StoreArchetype, string> = {
    zombie_mat: 'Value-Add / Turnaround Laundromat',
    modernized_high_spin: 'Modernized High-Spin Laundromat',
    real_estate_included: 'Laundromat + Commercial Real Estate Included',
  };
  const rentRatio =
    deal.annualGross > 0 ? (((deal.monthlyRent * 12) / deal.annualGross) * 100).toFixed(1) : 'N/A';
  const multiple = deal.annualSde > 0 ? (deal.askingPrice / deal.annualSde).toFixed(2) : 'N/A';
  const askingDisplay =
    deal.needValuation || deal.askingPrice <= 0
      ? 'Valuation / BOV Requested'
      : `$${deal.askingPrice.toLocaleString()} (${multiple}x SDE)`;

  return [
    `NEW CONFIDENTIAL LISTING — ${deal.city}, ${deal.state.toUpperCase()} (${archetypeLabels[deal.archetype]})`,
    ``,
    `• Asking Price: ${askingDisplay}`,
    `• Annual Gross Revenue: $${deal.annualGross.toLocaleString()}`,
    `• Annual SDE / Cash Flow: $${deal.annualSde.toLocaleString()}`,
    `• Footprint & Mix: ${deal.sqFt.toLocaleString()} sq ft · ${deal.machineCount} machines`,
    deal.archetype === 'real_estate_included'
      ? `• Property: Real Estate Included (SBA 504 / 7(a) eligible)`
      : `• Lease: ${deal.leaseYearsRemaining} yrs remaining · $${deal.monthlyRent.toLocaleString()}/mo (${rentRatio}% rent ratio)`,
    `• CLEANBI Score: ${deal.cleanbiScore}/100`,
    ``,
    `SBA 7(a)/504, equipment financing, and water-bill underwriting available through WashBizHub.`,
    `Comment "NDA" or DM with Proof of Funds / target state for the full CIM & water-bill verification package.`,
  ].join('\n');
}

// ============================================================================
// 4. GRAND STAGE EXITS (GSE) CRM HANDOFF SUMMARIES & RFC-4180 CSV EXPORT
// ============================================================================

const DEAL_STAGE_NAMES: Record<DealStage, string> = {
  fb_lead: 'FB Group Lead',
  bov_issued: 'BOV Issued',
  pre_sale_prep: 'Pre-Sale Prep',
  under_loi: 'Under LOI',
  due_diligence: 'Due Diligence',
  closing: 'Closing',
};

const DEAL_ARCHETYPE_NAMES: Record<StoreArchetype, string> = {
  zombie_mat: 'Zombie Mat / Turnaround',
  modernized_high_spin: 'Modernized High-Spin',
  real_estate_included: 'Real Estate Included',
};

const BUYER_QUAL_NAMES: Record<BuyerQualification, string> = {
  unverified: 'Unverified',
  pof_verified: 'POF Verified',
  sba_prequal: 'SBA Pre-Qual',
};

export function generateGseDealSummary(deal: BrokerDeal): string {
  const multiple = deal.annualSde > 0 ? `${(deal.askingPrice / deal.annualSde).toFixed(2)}x` : 'N/A';
  const rentRatio =
    deal.annualGross > 0 ? `${(((deal.monthlyRent * 12) / deal.annualGross) * 100).toFixed(1)}%` : 'N/A';
  const motivated = deal.motivatedSeller === true || isMotivatedSeller(deal.sellingTimeline);
  const askingStr =
    deal.needValuation || deal.askingPrice <= 0
      ? 'Need Valuation / BOV'
      : `$${deal.askingPrice.toLocaleString()} (${multiple} SDE)`;

  return [
    `GSE CRM SELLER DEAL SUMMARY — ${deal.codeName}${motivated ? ' [MOTIVATED SELLER]' : ''}`,
    `CRM Sync: ${CRM_SYNC_LABELS[deal.crmSyncStatus]}${deal.gseDealId ? ` (GSE ID: ${deal.gseDealId})` : ''}`,
    `Market: ${deal.city}, ${deal.state.toUpperCase()}${deal.address ? ` | Address: ${deal.address}` : ''} | Stage: ${DEAL_STAGE_NAMES[deal.stage]}`,
    `Archetype: ${DEAL_ARCHETYPE_NAMES[deal.archetype]} | CLEANBI: ${deal.cleanbiScore}/100`,
    `Financials: Asking ${askingStr} | Gross $${deal.annualGross.toLocaleString()} | SDE $${deal.annualSde.toLocaleString()}`,
    `Lease & Plant: $${deal.monthlyRent.toLocaleString()}/mo (${rentRatio} rent ratio) | ${deal.leaseYearsRemaining} yrs left | ${deal.machineCount} machines | ${deal.sqFt.toLocaleString()} sq ft`,
    deal.sellerName || deal.sellerEmail || deal.sellerPhone
      ? `Seller Contact: ${[deal.sellerName, deal.sellerPhone, deal.sellerEmail].filter(Boolean).join(' | ')}`
      : null,
    deal.sellingTimeline
      ? `Selling Timeline: ${SELLER_TIMELINE_LABELS[deal.sellingTimeline]}`
      : null,
    deal.coBrokerName ? `Co-Broker / Partner: ${deal.coBrokerName}` : null,
    deal.notes ? `Notes: ${deal.notes}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export function generateGseBuyerSummary(buyer: VerifiedBuyer): string {
  const interests =
    buyer.serviceInterests.length > 0
      ? buyer.serviceInterests.map((i) => SERVICE_INTEREST_LABELS[i]).join(', ')
      : 'None';
  const archetypes = buyer.preferredArchetypes.map((a) => DEAL_ARCHETYPE_NAMES[a]).join(', ');
  const hot =
    buyer.hotBuyer === true ||
    isHotBuyer({ liquidCapital: buyer.liquidCapital, timeline: buyer.timeline });
  const pipeline = resolveBuyerPipelineStatus(buyer);

  return [
    `GSE CRM BUYER SUMMARY — ${buyer.name}${hot ? ' [HOT BUYER]' : ''}`,
    `CRM Sync: ${CRM_SYNC_LABELS[buyer.crmSyncStatus]}${buyer.gseDealId ? ` (GSE ID: ${buyer.gseDealId})` : ''} | Pipeline: ${BUYER_PIPELINE_LABELS[pipeline]}`,
    `Contact: ${buyer.contact}${buyer.email ? ` | Email: ${buyer.email}` : ''}${buyer.phone ? ` | Phone: ${buyer.phone}` : ''}`,
    `Target Markets: ${buyer.targetStates.join(', ')}${buyer.targetLocation ? ` (${buyer.targetLocation})` : ''}`,
    `Capital: Budget $${buyer.minBudget.toLocaleString()} – $${buyer.maxBudget.toLocaleString()} | Liquid Cash $${buyer.liquidCapital.toLocaleString()}`,
    `Qualification: ${BUYER_QUAL_NAMES[buyer.qualification]} | Timeline: ${TIMELINE_LABELS[buyer.timeline]}`,
    `Preferred Store Types: ${archetypes}`,
    `Advisory / Support Interests: ${interests}`,
    buyer.notes ? `Notes: ${buyer.notes}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function exportDealsToCsv(deals: BrokerDeal[]): string {
  const headers = [
    'Deal ID',
    'Deal Name',
    'CRM Sync Status',
    'GSE Deal ID',
    'Stage',
    'City',
    'State',
    'Archetype',
    'Asking Price',
    'Annual Gross',
    'Annual SDE',
    'Multiple',
    'Monthly Rent',
    'Lease Years',
    'Machines',
    'Sq Ft',
    'CLEANBI Score',
    'Co-Broker',
    'Notes',
    'Created At',
    'Motivated Seller',
    'Address',
    'Seller Contact',
  ];

  const rows = deals.map((d) => {
    const multiple = d.annualSde > 0 ? (d.askingPrice / d.annualSde).toFixed(2) : '';
    const motivated = d.motivatedSeller === true || isMotivatedSeller(d.sellingTimeline);
    return [
      d.id,
      d.codeName,
      CRM_SYNC_LABELS[d.crmSyncStatus],
      d.gseDealId,
      DEAL_STAGE_NAMES[d.stage],
      d.city,
      d.state,
      DEAL_ARCHETYPE_NAMES[d.archetype],
      d.askingPrice,
      d.annualGross,
      d.annualSde,
      multiple,
      d.monthlyRent,
      d.leaseYearsRemaining,
      d.machineCount,
      d.sqFt,
      d.cleanbiScore,
      d.coBrokerName ?? '',
      d.notes,
      d.createdAt,
      motivated ? 'Yes' : 'No',
      d.address ?? '',
      [d.sellerName, d.sellerPhone, d.sellerEmail].filter(Boolean).join(' / '),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function exportBuyersToCsv(buyers: VerifiedBuyer[]): string {
  const headers = [
    'Buyer ID',
    'Buyer Name',
    'CRM Sync Status',
    'GSE Deal ID',
    'Source',
    'Contact',
    'Email',
    'Phone',
    'Target States',
    'Target Location',
    'Min Budget',
    'Max Budget',
    'Liquid Capital',
    'Qualification',
    'Timeline',
    'Service Interests',
    'Preferred Archetypes',
    'Notes',
    'Created At',
    'Hot Buyer',
    'Pipeline Status',
  ];

  const rows = buyers.map((b) => {
    const hot =
      b.hotBuyer === true ||
      isHotBuyer({ liquidCapital: b.liquidCapital, timeline: b.timeline });
    const pipeline = resolveBuyerPipelineStatus(b);
    return [
      b.id,
      b.name,
      CRM_SYNC_LABELS[b.crmSyncStatus],
      b.gseDealId,
      b.source === 'public_intake' ? 'Public /buyers Intake' : 'Broker Desk',
      b.contact,
      b.email ?? '',
      b.phone ?? '',
      b.targetStates.join('; '),
      b.targetLocation ?? '',
      b.minBudget,
      b.maxBudget,
      b.liquidCapital,
      BUYER_QUAL_NAMES[b.qualification],
      TIMELINE_LABELS[b.timeline],
      b.serviceInterests.map((i) => SERVICE_INTEREST_LABELS[i]).join('; '),
      b.preferredArchetypes.map((a) => DEAL_ARCHETYPE_NAMES[a]).join('; '),
      b.notes,
      b.createdAt,
      hot ? 'Yes' : 'No',
      BUYER_PIPELINE_LABELS[pipeline],
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}
