import { z } from 'zod';
import { getStateMarketCalibration, resolveUsStateCode } from '../data/usMarketCalibration.ts';

export const TRAVEL_RADIUS_OPTIONS = [
  'Within 15 miles',
  'Within 30 miles',
  'Within 50 miles',
  'Statewide',
  'Open to relocating',
] as const;

export type TravelRadiusOption = (typeof TRAVEL_RADIUS_OPTIONS)[number];

export const STORE_TYPE_OPTIONS = [
  'Attended',
  'Unattended',
  'Either — show me both',
] as const;

export type StoreTypeOption = (typeof STORE_TYPE_OPTIONS)[number];

export const BUYER_EXPERIENCE_OPTIONS = [
  'First laundromat',
  'I own one laundromat now',
  'I own multiple laundromats',
  'Investor — looking for a store to add to a portfolio',
] as const;

export type BuyerExperienceOption = (typeof BUYER_EXPERIENCE_OPTIONS)[number];

export const PURCHASE_BUDGET_OPTIONS = [
  'Under $150k',
  '$150k–$300k',
  '$300k–$500k',
  '$500k–$750k',
  '$750k–$1,000,000',
  'Over $1,000,000',
  'Not sure yet',
] as const;

export type PurchaseBudgetOption = (typeof PURCHASE_BUDGET_OPTIONS)[number];

export const CASH_AVAILABLE_OPTIONS = [
  'Under $50k',
  '$50k–$100k',
  '$100k–$200k',
  '$200k–$400k',
  'Over $400k',
  'Paying cash in full',
  'Not sure yet',
] as const;

export type CashAvailableOption = (typeof CASH_AVAILABLE_OPTIONS)[number];

export const FINANCING_PLAN_OPTIONS = [
  'Cash purchase',
  'SBA loan',
  'Conventional / bank loan',
  'Seller financing preferred',
  'Already pre-approved',
  'Not sure — need guidance',
] as const;

export type FinancingPlanOption = (typeof FINANCING_PLAN_OPTIONS)[number];

export const BUYER_TIMELINE_OPTIONS = [
  'Ready now',
  'Within 1–3 months',
  'Within 3–6 months',
  '6+ months out',
  'Just researching for now',
] as const;

export type BuyerTimelineOption = (typeof BUYER_TIMELINE_OPTIONS)[number];

export const BEST_CONTACT_OPTIONS = [
  'Phone call',
  'Text',
  'Email',
] as const;

export type BestContactOption = (typeof BEST_CONTACT_OPTIONS)[number];

export const BUYER_MANDATE_STATUS_OPTIONS = [
  'new',
  'contacted',
  'nda_sent',
  'active_buyer',
  'closed',
  'archived',
] as const;

export type BuyerMandateStatus = (typeof BUYER_MANDATE_STATUS_OPTIONS)[number];

export const buyerIntakeRequestSchema = z.object({
  fullName: z.string().trim().min(2, 'Full Name is required').max(120),
  phone: z
    .string()
    .trim()
    .max(40)
    .refine(
      (v) => v === '' || v.replace(/\D/g, '').length >= 7,
      'Enter a valid phone number, or choose Email as your best contact method.'
    )
    .optional()
    .default(''),
  email: z.string().trim().toLowerCase().email('A valid email address is required').max(160),
  cityArea: z.string().trim().max(180).optional().default(''),
  travelRadius: z.enum(TRAVEL_RADIUS_OPTIONS).optional().default('Within 30 miles'),
  storeType: z.enum(STORE_TYPE_OPTIONS).optional().default('Either — show me both'),
  experience: z.enum(BUYER_EXPERIENCE_OPTIONS).optional().default('First laundromat'),
  purchaseBudget: z.enum(PURCHASE_BUDGET_OPTIONS).optional().default('$300k–$500k'),
  cashAvailable: z.enum(CASH_AVAILABLE_OPTIONS).optional().default('$100k–$200k'),
  financingPlan: z.enum(FINANCING_PLAN_OPTIONS).optional().default('SBA loan'),
  timeline: z.enum(BUYER_TIMELINE_OPTIONS).optional().default('Within 1–3 months'),
  bestContact: z.enum(BEST_CONTACT_OPTIONS).optional().default('Phone call'),
  mustHavesNotes: z.string().trim().max(2000).optional().default(''),
  /** Optional honey-pot trap; rejected silently if filled by bots */
  companyWebsite: z.string().trim().max(200).optional().default(''),
}).superRefine((value, ctx) => {
  // A buyer who asks for a call/text but leaves no phone cannot be reached.
  if (value.bestContact !== 'Email' && value.phone.replace(/\D/g, '').length < 7) {
    ctx.addIssue({
      code: 'custom',
      path: ['phone'],
      message:
        'Please add a phone number for call/text contact, or choose Email as your best contact method.',
    });
  }
});

export type BuyerIntakeRequest = z.infer<typeof buyerIntakeRequestSchema>;

export const buyerDemandQuerySchema = z.object({
  location: z.string().trim().max(200).optional().default(''),
  city: z.string().trim().max(120).optional().default(''),
  state: z.string().trim().max(40).optional().default(''),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  price: z.coerce.number().min(0).max(100_000_000).optional(),
  storeType: z.enum(STORE_TYPE_OPTIONS).optional(),
});

export type BuyerDemandQuery = z.infer<typeof buyerDemandQuerySchema>;

export const sendBlindTeaserSchema = z.object({
  dealId: z.string().trim().max(128).optional().default(''),
  dealHeadline: z.string().trim().min(3, 'Deal headline is required').max(180),
  marketRegion: z.string().trim().min(2, 'Market region is required').max(140),
  askingPriceUsd: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  annualGrossUsd: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  annualSdeUsd: z.coerce.number().min(0).max(100_000_000).optional().default(0),
  storeTypeSummary: z.string().trim().max(120).optional().default('Commercial Laundromat'),
  highlights: z.string().trim().max(1500).optional().default(''),
  ndaUrl: z.string().trim().max(500).optional().default(''),
});

export type SendBlindTeaserRequest = z.infer<typeof sendBlindTeaserSchema>;

export const updateBuyerMandateStatusSchema = z.object({
  status: z.enum(BUYER_MANDATE_STATUS_OPTIONS).optional(),
  customNotes: z.string().trim().max(2000).optional(),
});

export interface BudgetBounds {
  minPrice: number;
  maxPrice: number;
}

export function mapPurchaseBudgetToBounds(budget: PurchaseBudgetOption): BudgetBounds {
  switch (budget) {
    case 'Under $150k':
      return { minPrice: 0, maxPrice: 150_000 };
    case '$150k–$300k':
      return { minPrice: 150_000, maxPrice: 300_000 };
    case '$300k–$500k':
      return { minPrice: 300_000, maxPrice: 500_000 };
    case '$500k–$750k':
      return { minPrice: 500_000, maxPrice: 750_000 };
    case '$750k–$1,000,000':
      return { minPrice: 750_000, maxPrice: 1_000_000 };
    case 'Over $1,000,000':
      return { minPrice: 1_000_000, maxPrice: 5_000_000 };
    case 'Not sure yet':
    default:
      return { minPrice: 100_000, maxPrice: 1_500_000 };
  }
}

export function mapCashAvailableToUsd(cash: CashAvailableOption): number {
  switch (cash) {
    case 'Under $50k':
      return 35_000;
    case '$50k–$100k':
      return 75_000;
    case '$100k–$200k':
      return 150_000;
    case '$200k–$400k':
      return 300_000;
    case 'Over $400k':
      return 500_000;
    case 'Paying cash in full':
      return 750_000;
    case 'Not sure yet':
    default:
      return 75_000;
  }
}

export function mapTravelRadiusToMiles(radius: TravelRadiusOption): number {
  switch (radius) {
    case 'Within 15 miles':
      return 15;
    case 'Within 30 miles':
      return 30;
    case 'Within 50 miles':
      return 50;
    case 'Statewide':
      return 250;
    case 'Open to relocating':
      return 3000;
  }
}

export function mapTimelineToLegacyCode(
  timeline: BuyerTimelineOption
): 'immediate_30d' | '1_3_months' | '3_6_months' | '6_12_months' {
  switch (timeline) {
    case 'Ready now':
      return 'immediate_30d';
    case 'Within 1–3 months':
      return '1_3_months';
    case 'Within 3–6 months':
      return '3_6_months';
    case '6+ months out':
    case 'Just researching for now':
    default:
      return '6_12_months';
  }
}

export function mapFinancingPlanToLegacyCodes(plan: FinancingPlanOption): string[] {
  switch (plan) {
    case 'Cash purchase':
      return ['all_cash'];
    case 'SBA loan':
      return ['sba_7a'];
    case 'Conventional / bank loan':
      return ['conventional'];
    case 'Seller financing preferred':
      return ['seller_finance'];
    case 'Already pre-approved':
      return ['sba_7a', 'conventional'];
    case 'Not sure — need guidance':
    default:
      return ['sba_7a', 'seller_finance'];
  }
}

export function mapExperienceToPrimaryGoal(
  experience: BuyerExperienceOption
):
  | 'semi_absentee_cashflow'
  | 'owner_operator_income'
  | 'value_add_retool_refi'
  | 'portfolio_rollup'
  | 'real_estate_tax_depreciation' {
  switch (experience) {
    case 'I own multiple laundromats':
    case 'Investor — looking for a store to add to a portfolio':
      return 'portfolio_rollup';
    case 'I own one laundromat now':
      return 'value_add_retool_refi';
    case 'First laundromat':
    default:
      return 'semi_absentee_cashflow';
  }
}

export function mapStoreTypeToArchetypes(storeType: StoreTypeOption): string[] {
  switch (storeType) {
    case 'Attended':
      return ['wdf_hybrid', 'high_volume_anchor'];
    case 'Unattended':
      return ['zombie_turnaround', 'semi_absentee_self_serve'];
    case 'Either — show me both':
    default:
      return ['semi_absentee_self_serve', 'wdf_hybrid'];
  }
}

export function haversineDistanceMiles(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.7613;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface BuyerDemandSignal {
  id: string;
  stateCode: string;
  cityArea: string;
  lat: number | null;
  lng: number | null;
  travelRadius: TravelRadiusOption;
  travelRadiusMiles: number;
  minPrice: number;
  maxPrice: number;
  purchaseBudgetTier: PurchaseBudgetOption;
  cashDownTier: CashAvailableOption;
  storeType: StoreTypeOption;
  financingPlan: FinancingPlanOption;
  timeline: BuyerTimelineOption;
  experience: BuyerExperienceOption;
  createdAtIso: string;
}

export interface AdminBuyerMandateRecord extends BuyerDemandSignal {
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  bestContactMethod: BestContactOption;
  mustHavesNotes: string;
  targetStates: string[];
  geocodedDisplayName: string;
  liquidCapital: number;
  preApproved: boolean;
  source: string;
  status: BuyerMandateStatus;
  teaserCount: number;
  lastTeaserSentAt: string;
  lastTeaserDealSummary: string;
}

export interface MarketMatchTarget {
  city?: string;
  state?: string;
  location?: string;
  lat?: number | null;
  lng?: number | null;
  askingPrice?: number | null;
  storeType?: StoreTypeOption | null;
}

export interface BuyerMarketMatchResult {
  matched: boolean;
  score: number;
  distanceMiles: number | null;
  locationFit: 'exact_radius' | 'statewide' | 'relocating' | 'none';
  budgetFit: 'exact' | 'stretch' | 'flexible' | 'outside';
  matchReasons: string[];
}

function normalizeStateToken(input?: string | null): string {
  if (!input) return '';
  const resolved = resolveUsStateCode(input);
  if (resolved) return resolved;
  const trimmed = input.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(trimmed)) return trimmed;
  return '';
}

export function matchBuyerSignalToMarket(
  signal: Pick<
    BuyerDemandSignal,
    | 'stateCode'
    | 'cityArea'
    | 'lat'
    | 'lng'
    | 'travelRadius'
    | 'travelRadiusMiles'
    | 'minPrice'
    | 'maxPrice'
    | 'purchaseBudgetTier'
    | 'storeType'
    | 'financingPlan'
    | 'timeline'
  >,
  target: MarketMatchTarget
): BuyerMarketMatchResult {
  const targetState =
    normalizeStateToken(target.state) ||
    normalizeStateToken(target.location) ||
    normalizeStateToken(target.city);
  const buyerState = normalizeStateToken(signal.stateCode) || normalizeStateToken(signal.cityArea);

  let distanceMiles: number | null = null;
  if (
    typeof signal.lat === 'number' &&
    typeof signal.lng === 'number' &&
    typeof target.lat === 'number' &&
    typeof target.lng === 'number' &&
    Number.isFinite(signal.lat) &&
    Number.isFinite(signal.lng) &&
    Number.isFinite(target.lat) &&
    Number.isFinite(target.lng)
  ) {
    distanceMiles = haversineDistanceMiles(signal.lat, signal.lng, target.lat, target.lng);
  }

  let locationFit: BuyerMarketMatchResult['locationFit'] = 'none';
  const matchReasons: string[] = [];
  let score = 0;

  if (signal.travelRadius === 'Open to relocating') {
    locationFit = 'relocating';
    score += 32;
    matchReasons.push('Open to relocating nationwide');
  } else if (
    distanceMiles !== null &&
    signal.travelRadius !== 'Statewide' &&
    distanceMiles <= signal.travelRadiusMiles
  ) {
    locationFit = 'exact_radius';
    score += 55;
    matchReasons.push(`Within ${Math.max(1, Math.round(distanceMiles))} mi (max ${signal.travelRadiusMiles} mi)`);
  } else if (
    distanceMiles !== null &&
    signal.travelRadius === 'Statewide' &&
    ((targetState && buyerState && targetState === buyerState) || distanceMiles <= 250)
  ) {
    locationFit = 'statewide';
    score += 44;
    matchReasons.push(`Statewide search in ${buyerState || targetState}`);
  } else if (targetState && buyerState && targetState === buyerState) {
    // Same-state match when target coordinates aren't available or buyer is in same state metro
    const targetCityLower = (target.city || target.location || '').toLowerCase();
    const buyerCityLower = (signal.cityArea || '').toLowerCase();
    const sameCityHint =
      buyerCityLower.length >= 3 &&
      targetCityLower.length >= 3 &&
      (targetCityLower.includes(buyerCityLower.split(',')[0].trim()) ||
        buyerCityLower.includes(targetCityLower.split(',')[0].trim()));

    if (sameCityHint) {
      locationFit = 'exact_radius';
      score += 50;
      matchReasons.push(`Target metro match (${signal.cityArea})`);
    } else if (signal.travelRadius === 'Statewide' || distanceMiles === null) {
      locationFit = 'statewide';
      score += 40;
      matchReasons.push(`Same-state buyer (${buyerState})`);
    }
  } else if (!targetState && target.lat == null && target.lng == null) {
    // Broad market view without geographic filter yet
    locationFit = 'relocating';
    score += 20;
  }

  // Budget matching
  let budgetFit: BuyerMarketMatchResult['budgetFit'] = 'flexible';
  const price = typeof target.askingPrice === 'number' && target.askingPrice > 0 ? target.askingPrice : null;

  if (price === null || signal.purchaseBudgetTier === 'Not sure yet') {
    budgetFit = 'flexible';
    score += 18;
    if (signal.purchaseBudgetTier !== 'Not sure yet') {
      matchReasons.push(`Budget ${signal.purchaseBudgetTier}`);
    }
  } else {
    const lowTolerance = Math.max(0, signal.minPrice * 0.8);
    const highTolerance = signal.maxPrice * 1.15;
    if (price >= signal.minPrice && price <= signal.maxPrice) {
      budgetFit = 'exact';
      score += 32;
      matchReasons.push(`Budget match (${signal.purchaseBudgetTier})`);
    } else if (price >= lowTolerance && price <= highTolerance) {
      budgetFit = 'stretch';
      score += 20;
      matchReasons.push(`Near budget (${signal.purchaseBudgetTier})`);
    } else {
      budgetFit = 'outside';
    }
  }

  // Store type preference bonus
  if (
    target.storeType &&
    (signal.storeType === 'Either — show me both' || signal.storeType === target.storeType)
  ) {
    score += 6;
  }

  // Readiness & financing bonus
  if (signal.timeline === 'Ready now' || signal.timeline === 'Within 1–3 months') {
    score += 5;
    matchReasons.push(signal.timeline);
  }
  if (signal.financingPlan === 'Already pre-approved' || signal.financingPlan === 'Cash purchase') {
    score += 4;
    matchReasons.push(signal.financingPlan);
  }

  const matched = locationFit !== 'none' && budgetFit !== 'outside';

  return {
    matched,
    score: Math.min(100, score),
    distanceMiles,
    locationFit,
    budgetFit,
    matchReasons,
  };
}

export interface AggregatedMarketBuyerDemand {
  marketLabel: string;
  stateCode: string | null;
  liveMandateCount: number;
  exactRadiusCount: number;
  statewideCount: number;
  relocatingCount: number;
  budgetMatchedCount: number;
  readyNowOr90dCount: number;
  sbaOrPreApprovedCount: number;
  cashBuyerCount: number;
  attendedPreferenceCount: number;
  unattendedPreferenceCount: number;
  eitherStoreTypeCount: number;
  /** Regional SBA buyer pool benchmark from Grand Stage Exits / WashBizHub market calibration */
  regionalNetworkBuyers: number;
  totalVerifiedBuyerPool: number;
  medianMultipleRange: string;
  avgDaysToLoi: number;
  sbaDemandSharePct: number;
  topBudgetTiers: Array<{ tier: string; count: number }>;
  recentMandateHighlights: Array<{
    id: string;
    cityArea: string;
    stateCode: string;
    purchaseBudgetTier: PurchaseBudgetOption;
    financingPlan: FinancingPlanOption;
    timeline: BuyerTimelineOption;
    storeType: StoreTypeOption;
    travelRadius: TravelRadiusOption;
    distanceMiles: number | null;
    matchScore: number;
  }>;
}

export function aggregateBuyerDemandForMarket(
  signals: BuyerDemandSignal[],
  target: MarketMatchTarget
): AggregatedMarketBuyerDemand {
  const cal = getStateMarketCalibration(target.location || target.state || target.city);
  const stateCode =
    normalizeStateToken(target.state) ||
    cal?.stateCode ||
    normalizeStateToken(target.location) ||
    null;

  const marketLabel =
    target.location?.trim() ||
    [target.city?.trim(), stateCode].filter(Boolean).join(', ') ||
    cal?.metroName ||
    cal?.stateName ||
    'United States';

  const matchedItems: Array<{
    signal: BuyerDemandSignal;
    match: BuyerMarketMatchResult;
  }> = [];

  for (const signal of signals) {
    const match = matchBuyerSignalToMarket(signal, {
      ...target,
      state: stateCode ?? target.state,
    });
    if (match.matched) {
      matchedItems.push({ signal, match });
    }
  }

  matchedItems.sort((a, b) => b.match.score - a.match.score);

  let exactRadiusCount = 0;
  let statewideCount = 0;
  let relocatingCount = 0;
  let budgetMatchedCount = 0;
  let readyNowOr90dCount = 0;
  let sbaOrPreApprovedCount = 0;
  let cashBuyerCount = 0;
  let attendedPreferenceCount = 0;
  let unattendedPreferenceCount = 0;
  let eitherStoreTypeCount = 0;
  const budgetCounts = new Map<string, number>();

  for (const { signal, match } of matchedItems) {
    if (match.locationFit === 'exact_radius') exactRadiusCount += 1;
    else if (match.locationFit === 'statewide') statewideCount += 1;
    else if (match.locationFit === 'relocating') relocatingCount += 1;

    if (match.budgetFit === 'exact' || match.budgetFit === 'stretch') {
      budgetMatchedCount += 1;
    }
    if (signal.timeline === 'Ready now' || signal.timeline === 'Within 1–3 months') {
      readyNowOr90dCount += 1;
    }
    if (signal.financingPlan === 'SBA loan' || signal.financingPlan === 'Already pre-approved') {
      sbaOrPreApprovedCount += 1;
    }
    if (signal.financingPlan === 'Cash purchase' || signal.cashDownTier === 'Paying cash in full') {
      cashBuyerCount += 1;
    }
    if (signal.storeType === 'Attended') attendedPreferenceCount += 1;
    else if (signal.storeType === 'Unattended') unattendedPreferenceCount += 1;
    else eitherStoreTypeCount += 1;

    budgetCounts.set(
      signal.purchaseBudgetTier,
      (budgetCounts.get(signal.purchaseBudgetTier) ?? 0) + 1
    );
  }

  const topBudgetTiers = Array.from(budgetCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([tier, count]) => ({ tier, count }));

  // Only real, live buyer intake signals are ever reported. No modeled or hardcoded buyer counts.
  const regionalNetworkBuyers = 0;
  const liveMandateCount = matchedItems.length;

  return {
    marketLabel,
    stateCode,
    liveMandateCount,
    exactRadiusCount,
    statewideCount,
    relocatingCount,
    budgetMatchedCount,
    readyNowOr90dCount,
    sbaOrPreApprovedCount,
    cashBuyerCount,
    attendedPreferenceCount,
    unattendedPreferenceCount,
    eitherStoreTypeCount,
    regionalNetworkBuyers,
    totalVerifiedBuyerPool: liveMandateCount,
    medianMultipleRange: cal?.medianMultipleRange ?? '3.6x–4.7x SDE',
    avgDaysToLoi: cal?.avgDaysToLoi ?? 31,
    sbaDemandSharePct: cal?.sbaDemandSharePct ?? 72,
    topBudgetTiers,
    recentMandateHighlights: matchedItems.slice(0, 6).map(({ signal, match }) => ({
      id: signal.id,
      cityArea: signal.cityArea || signal.stateCode || 'Nationwide',
      stateCode: signal.stateCode,
      purchaseBudgetTier: signal.purchaseBudgetTier,
      financingPlan: signal.financingPlan,
      timeline: signal.timeline,
      storeType: signal.storeType,
      travelRadius: signal.travelRadius,
      distanceMiles: match.distanceMiles,
      matchScore: match.score,
    })),
  };
}

export function formatBuyerIntakeCopySummary(input: Partial<BuyerIntakeRequest>): string {
  const lines = [
    'GRAND STAGE EXITS — LAUNDROMAT BUYER INTAKE',
    'Broker: Nick Kremers · Business Broker — Laundromat Specialist',
    'Grand Stage Exits Desk: n.kremers@grandstageexits.com · (833) 473-9487 ext. 1008',
    '--------------------------------------------------',
    'ABOUT YOU',
    `Full Name: ${input.fullName?.trim() || '—'}`,
    `Phone: ${input.phone?.trim() || '—'}`,
    `Email: ${input.email?.trim() || '—'}`,
    '',
    "WHAT YOU'RE LOOKING FOR",
    `City / Area to Buy In: ${input.cityArea?.trim() || '—'}`,
    `Travel Radius: ${input.travelRadius || '—'}`,
    `Store Type: ${input.storeType || '—'}`,
    `Experience: ${input.experience || '—'}`,
    '',
    'BUDGET & TIMING',
    `Purchase Budget: ${input.purchaseBudget || '—'}`,
    `Cash Available to Put Down: ${input.cashAvailable || '—'}`,
    `Financing Plan: ${input.financingPlan || '—'}`,
    `Timeline: ${input.timeline || '—'}`,
    `Best Way to Reach You: ${input.bestContact || '—'}`,
    `Must-Haves / Notes: ${input.mustHavesNotes?.trim() || 'None specified'}`,
  ];
  return lines.join('\n');
}
