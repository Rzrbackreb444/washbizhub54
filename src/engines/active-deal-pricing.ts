/**
 * WashBizHub Unified Active Deal Pricing & Multiple Engine.
 * Pure deterministic calculations decoupled from React UI for repeatable underwriting and unit tests.
 *
 * Computes:
 * - Live Adjusted SDE Multiple driven by CLEANBI™ grade, equipment age, remaining lease term,
 *   books/payment verification, and active value-add levers.
 * - Recommended Asking Price (Seller / BOV): Verified SDE x live adjusted multiple (+ Real Estate if included).
 * - Max SBA-Bankable Offer (Buyer): Highest purchase price clearing 1.25x DSCR on the active capital stack.
 * - Target Negotiation / Value-Add Price: Net of immediate equipment CapEx reserve and lease-term risk.
 */

import {
  calculateMonthlyPayment,
  calculateRemainingBalanceAfterMonths,
  classifyDscrTier,
  DEFAULT_MANAGER_SALARY,
  EBITDA_AUTO_THRESHOLD,
  evaluateCapitalStack,
  evaluateVendTpdLever,
  MAX_MANAGER_SALARY,
  MAX_REAL_ESTATE_VALUE,
  MIN_REAL_ESTATE_VALUE,
  REAL_ESTATE_SBA_TERM_YEARS,
  type DealSimulatorProInput,
} from './deal-simulator-pro';
import type { FreeGradeResult, FreeLetterGrade } from './cleanbi-free-grade';
import {
  DEFAULT_EQUIPMENT_VALUATION_INPUT,
  equipmentBandToDefaultAge,
  evaluateEquipmentFleetValuation,
  type EquipmentValuationInput,
  type EquipmentValuationResult,
} from './equipmentValuation';
import {
  DEFAULT_WORKING_CAPITAL_DOLLARS,
  evaluateAllSbaGuardrails,
  type SbaUnderwritingGuardrails,
} from './sba-guardrails';
import {
  calculateMonthlyPaymentByMonths,
  calculateSba7aGuarantyFee,
} from './sba-amortization';

export type ValuationBasisMode = 'sde' | 'ebitda';
export type DealViewPerspective = 'buyer' | 'seller' | 'broker_split';

export type CleanbiGradeBand = 'A' | 'B' | 'C';
export type EquipmentAgeBand = '0_5' | '6_10' | '11_15' | '15_plus';
export type LeaseTermBand = '10_plus' | '5_9' | 'under_5';
export type BooksVerificationMode = 'card_verified' | 'hybrid' | 'coin_unverified';
export type ValueAddChipId =
  | 'real_estate_included'
  | 'wdf'
  | 'pickup_delivery'
  | 'vend_price_lift'
  | 'dexter_retool';

export interface DealLeversState {
  cleanbiBand: CleanbiGradeBand;
  cleanbiOverridden: boolean;
  equipmentAge: EquipmentAgeBand;
  leaseTerm: LeaseTermBand;
  booksVerification: BooksVerificationMode;
  valueAddChips: ValueAddChipId[];
  realEstateValueEstimate: number;
  valuationMode: ValuationBasisMode;
  valuationModeManualOverride: boolean;
}

export interface SyncedCleanbiLocation {
  address: string;
  grade: FreeLetterGrade;
  score: number;
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  /** null until a live Google Places scan has run */
  competitorsWithin1_5Miles: number | null;
  /** null until live ACS 1-mile ring data has run */
  estimatedPopulation1Mile: number | null;
  marketSignal: string;
  regionalBenchmarkMonthlyGross: number;
  regionalBenchmarkMonthlyRent: number;
  regionalWaterCostPerKGal: number;
  coordinates: { lat: number; lng: number } | null;
  syncedAt: string;
}

export interface MultipleDriverItem {
  id: string;
  label: string;
  deltaMultiple: number;
  tone: 'positive' | 'neutral' | 'negative';
  detail: string;
}

export interface BuyerSellerPricingResult {
  baseMultiple: number;
  adjustedMultiple: number;
  adjustedEbitdaMultiple: number;
  askingBusinessPrice: number;
  askingSdeMultiple: number;
  askingEbitdaMultiple: number;
  drivers: MultipleDriverItem[];
  baselineAnnualSde: number;
  valueAddAnnualSdeLift: number;
  verifiedAnnualSde: number;
  managerSalaryAnnual: number;
  verifiedAnnualEbitda: number;
  activeValuationMode: ValuationBasisMode;
  autoEbitdaTriggered: boolean;
  immediateCapexReserve: number;
  leaseRiskDiscountDollars: number;
  realEstateAddonDollars: number;
  realEstateAmortizationActive: boolean;
  effectiveSbaTermYears: number;
  recommendedAskingPrice: number;
  maxSbaBankableOffer: number;
  sbaThresholdIfLeaseExtended: number;
  targetNegotiationPrice: number;
  sbaBankable: boolean;
  sbaWarning: string | null;
  askingPricePositionPercent: number;
  pricingVerdict: 'underpriced_opportunity' | 'fair_market_band' | 'above_sba_ceiling';
  pricingVerdictLabel: string;
  effectiveAnnualDebtService: number;
  effectiveMonthlyDebtService: number;
  effectiveDscr: number;
  effectiveDscrTier: 'bankable' | 'borderline' | 'high_risk';
  effectiveYear1NetCashFlow: number;
  effectiveCashToClose: number;
  effectiveTrueCashToClose: number;
  effectiveCashOnCashPercent: number;
  effectiveFiveYearEquity: number;
  /** Cash-flow valuation (Verified SDE x Adjusted Multiple) strictly BEFORE any Asset Floor override (No Double-Counting) */
  cashFlowBusinessValuation: number;
  /** Brand-specific depreciated equipment FMV, infrastructure floor, and 5-year retool CapEx liability */
  equipmentValuation: EquipmentValuationResult;
  /** True when Cash-Flow Valuation drops below Asset / Infrastructure Floor (Turnaround Deal) */
  assetFloorTriggered: boolean;
  assetFloorBanner: string | null;
  /** Defensible market range (±7%) around Target Asking Price for Seller / BOV calls */
  defensibleMarketRangeLow: number;
  defensibleMarketRangeHigh: number;
  /** Seller Target Asking Price minus Buyer Max SBA-Bankable Offer (for private Broker Split view) */
  valuationSpread: number;
  /** Four bank-grade SBA underwriting guardrails synced live everywhere */
  guardrails: SbaUnderwritingGuardrails;
}

export const BASE_SDE_MULTIPLE = 3.75;
export const SBA_MIN_DSCR = 1.25;

export const DEFAULT_DEAL_LEVERS: DealLeversState = {
  cleanbiBand: 'B',
  cleanbiOverridden: false,
  equipmentAge: '6_10',
  leaseTerm: '10_plus',
  booksVerification: 'hybrid',
  valueAddChips: [],
  realEstateValueEstimate: 350_000,
  valuationMode: 'sde',
  valuationModeManualOverride: false,
};

export const EQUIPMENT_AGE_META: Record<
  EquipmentAgeBand,
  {
    label: string;
    shortLabel: string;
    multipleDelta: number;
    capexPerWasher: number;
    avgYears: number;
    detail: string;
  }
> = {
  '0_5': {
    label: '0–5 yrs (Modern)',
    shortLabel: '0–5 yrs',
    multipleDelta: 0.4,
    capexPerWasher: 0,
    avgYears: 3,
    detail: 'Modern high-spin fleet commands premium multiple with minimal near-term CapEx.',
  },
  '6_10': {
    label: '6–10 yrs (Mid-Life)',
    shortLabel: '6–10 yrs',
    multipleDelta: 0,
    capexPerWasher: 0,
    avgYears: 8,
    detail: 'Mid-life commercial fleet priced at standard market baseline.',
  },
  '11_15': {
    label: '11–15 yrs (Aging)',
    shortLabel: '11–15 yrs',
    multipleDelta: -0.4,
    capexPerWasher: 1_800,
    avgYears: 13,
    detail: 'Aging fleet incurs -0.40x multiple haircut plus near-term CapEx reserve.',
  },
  '15_plus': {
    label: '15+ yrs (Retool Due)',
    shortLabel: '15+ yrs',
    multipleDelta: -0.75,
    capexPerWasher: 4_200,
    avgYears: 17,
    detail: 'End-of-life equipment requires full retool CapEx deduction from target offer.',
  },
};

export const LEASE_TERM_META: Record<
  LeaseTermBand,
  {
    label: string;
    shortLabel: string;
    multipleDelta: number;
    leaseYearsValue: number;
    detail: string;
  }
> = {
  '10_plus': {
    label: '10+ yrs (SBA Bankable)',
    shortLabel: '10+ yrs',
    multipleDelta: 0,
    leaseYearsValue: 12,
    detail: 'Satisfies SBA 7(a) 10-year fully amortizing lease horizon requirement.',
  },
  '5_9': {
    label: '5–9 yrs (Extension Needed)',
    shortLabel: '5–9 yrs',
    multipleDelta: -0.3,
    leaseYearsValue: 7,
    detail: 'Sub-10-year lease compresses buyer pool (-0.30x haircut); require landlord option.',
  },
  under_5: {
    label: '<5 yrs (Cash-Only Risk)',
    shortLabel: '<5 yrs',
    multipleDelta: -0.75,
    leaseYearsValue: 3,
    detail: 'Non-SBA-bankable without landlord extension; cash-only buyer multiple haircut.',
  },
};

export const BOOKS_VERIFICATION_META: Record<
  BooksVerificationMode,
  {
    label: string;
    shortLabel: string;
    multipleDelta: number;
    detail: string;
  }
> = {
  card_verified: {
    label: 'Card/App + Tax Verified',
    shortLabel: 'Card + Tax',
    multipleDelta: 0.25,
    detail: 'Auditable card/app telemetry matching tax returns earns +0.25x lender premium.',
  },
  hybrid: {
    label: 'Hybrid Coin + Card',
    shortLabel: 'Hybrid',
    multipleDelta: 0,
    detail: 'Standard mixed payment mix; cross-check coin deposits against water bills.',
  },
  coin_unverified: {
    label: 'Coin-Only / Unverified',
    shortLabel: 'Coin / Unverified',
    multipleDelta: -0.45,
    detail: 'Unverified coin collections trigger -0.45x buyer risk haircut.',
  },
};

export const VALUE_ADD_CHIPS_META: Record<
  ValueAddChipId,
  {
    label: string;
    shortLabel: string;
    multipleDelta: number;
    description: string;
  }
> = {
  real_estate_included: {
    label: 'Real Estate Included',
    shortLabel: 'Real Estate',
    multipleDelta: 0.2,
    description: 'Adds property equity, removes rent drag, and switches SBA amortization to 25-year 7(a)/504.',
  },
  wdf: {
    label: 'Wash-Dry-Fold (WDF)',
    shortLabel: 'WDF',
    multipleDelta: 0.15,
    description: 'Adds attended drop-off WDF margin (+$18k–$25k/yr SDE upside).',
  },
  pickup_delivery: {
    label: 'Pickup & Delivery',
    shortLabel: 'Pickup & Delivery',
    multipleDelta: 0.15,
    description: 'Commercial & residential route service (+$15k+/yr recurring SDE).',
  },
  vend_price_lift: {
    label: 'Vend-Price Lift',
    shortLabel: 'Vend Lift',
    multipleDelta: 0.1,
    description: 'Captures incremental +$/wash pricing directly to bottom-line SDE.',
  },
  dexter_retool: {
    label: 'Dexter Retool',
    shortLabel: 'Dexter Retool',
    multipleDelta: 0.3,
    description: 'High-spin retool cuts utility drag, lifts TPD, and expands exit multiple.',
  },
};

export function gradeToCleanbiBand(grade: FreeLetterGrade | string): CleanbiGradeBand {
  const upper = grade.trim().toUpperCase();
  if (upper.startsWith('A')) return 'A';
  if (upper.startsWith('B')) return 'B';
  return 'C';
}

export function cleanbiBandDelta(band: CleanbiGradeBand): number {
  if (band === 'A') return 0.35;
  if (band === 'C') return -0.35;
  return 0;
}

/**
 * Derives realistic regional operating benchmarks from a CLEANBI™ location grade result.
 */
export function deriveRegionalBenchmarks(gradeResult: FreeGradeResult): {
  regionalBenchmarkMonthlyGross: number;
  regionalBenchmarkMonthlyRent: number;
  regionalWaterCostPerKGal: number;
} {
  // Higher renter density and 1-mile population correlate with stronger gross revenue capacity
  const demandFactor =
    0.78 +
    Math.min(0.45, Math.max(0, (gradeResult.renterDensityPercent - 35) / 100)) +
    // Unknown 1-mile population adds no demand lift (never assumed)
    (gradeResult.estimatedPopulation1Mile === null
      ? 0
      : Math.min(0.25, Math.max(0, (gradeResult.estimatedPopulation1Mile - 12_000) / 100_000)));

  // Unknown competitor count applies no competition adjustment
  const competitionDrag =
    gradeResult.competitorsWithin1_5Miles === null
      ? 1
      : Math.max(0.8, 1.06 - gradeResult.competitorsWithin1_5Miles * 0.045);
  const regionalBenchmarkMonthlyGross =
    Math.round((24_500 * demandFactor * competitionDrag) / 500) * 500;

  // Rent tracks household income & density (~15–18% of benchmark gross)
  const incomeRatio = Math.min(1.35, Math.max(0.8, gradeResult.medianHouseholdIncome / 58_000));
  const regionalBenchmarkMonthlyRent =
    Math.round((regionalBenchmarkMonthlyGross * 0.16 * incomeRatio) / 100) * 100;

  // Municipal combined water + sewer rate per 1,000 gal ($11–$19 range)
  const regionalWaterCostPerKGal = Number(
    Math.min(19.5, Math.max(10.5, 11.5 + incomeRatio * 3.2)).toFixed(2)
  );

  return {
    regionalBenchmarkMonthlyGross: Math.max(14_000, regionalBenchmarkMonthlyGross),
    regionalBenchmarkMonthlyRent: Math.max(2_200, regionalBenchmarkMonthlyRent),
    regionalWaterCostPerKGal,
  };
}

/**
 * Solves for the exact maximum purchase price that clears a target Year-1 DSCR (default 1.25x)
 * given the active capital stack percentages, interest rates, terms, standby period, and any
 * fixed equipment retool annual debt service.
 */
export function solveMaxSbaBankableOffer(params: {
  annualSde: number;
  downPaymentPercent: number;
  sellerNotePercent: number;
  sellerNoteRatePercent: number;
  sellerNoteTermYears: number;
  sellerStandbyMonths: number;
  sbaRatePercent: number;
  sbaTermYears: number;
  fixedExtraAnnualDebtService?: number;
  targetDscr?: number;
}): number {
  const sde = Math.max(0, params.annualSde);
  const targetDscr = Math.max(1.0, params.targetDscr ?? SBA_MIN_DSCR);
  const fixedDebt = Math.max(0, params.fixedExtraAnnualDebtService ?? 0);

  if (sde <= 0) return 0;

  const downPct = Math.min(100, Math.max(0, params.downPaymentPercent));
  const sellerPct = Math.min(Math.max(0, 100 - downPct), Math.max(0, params.sellerNotePercent));
  const sbaPct = Math.max(0, 100 - downPct - sellerPct);
  const sbaAmortMonths = Math.max(12, Math.round(Math.max(1, params.sbaTermYears) * 12));
  const standbyMonths = Math.max(0, Math.min(36, Math.round(params.sellerStandbyMonths)));
  const activeSellerMonthsYear1 = Math.max(0, 12 - standbyMonths);

  const maxAllowedAnnualDebt = sde / targetDscr;
  const availableForPurchaseDebt = maxAllowedAnnualDebt - fixedDebt;

  if (availableForPurchaseDebt <= 0) return 0;

  if (sbaPct <= 0 && (sellerPct <= 0 || activeSellerMonthsYear1 <= 0)) {
    // 100% cash purchase or zero Year-1 purchase debt: cap at sensible 4.5x SDE reference
    return Math.round(sde * 4.5);
  }

  // Exact Year-1 debt service evaluator matching evaluateCapitalStack (including tiered SBA 7(a) guaranty fee)
  const year1PurchaseDebtAtPrice = (price: number): number => {
    const p = Math.max(0, Math.round(price));
    const buyerDown = Math.round(p * (downPct / 100));
    const sellerPrincipal = Math.round(p * (sellerPct / 100));
    const sbaBasePrincipal = Math.max(0, p - buyerDown - sellerPrincipal);

    const guarantyFee = calculateSba7aGuarantyFee(sbaBasePrincipal);
    const sbaMonthly = calculateMonthlyPaymentByMonths(
      guarantyFee.financedTotalLoanUsd,
      params.sbaRatePercent,
      sbaAmortMonths
    );
    const sbaAnnual = Math.round(sbaMonthly * 12);

    const sellerMonthly = calculateMonthlyPayment(
      sellerPrincipal,
      params.sellerNoteRatePercent,
      Math.max(1, params.sellerNoteTermYears)
    );
    const sellerAnnualYr1 = Math.round(sellerMonthly * activeSellerMonthsYear1);

    return sbaAnnual + sellerAnnualYr1;
  };

  // Establish upper bound dynamically, then bisect to exact dollar matching target DSCR
  let low = 0;
  let high = Math.max(50_000, Math.round(sde * 6));
  while (year1PurchaseDebtAtPrice(high) < availableForPurchaseDebt && high < 100_000_000) {
    high *= 2;
  }

  for (let i = 0; i < 40; i++) {
    const mid = Math.floor((low + high) / 2);
    if (mid <= low) break;
    if (year1PurchaseDebtAtPrice(mid) <= availableForPurchaseDebt) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return Math.max(0, Math.round(low));
}

/**
 * Evaluates the Unified Active Deal pricing band, multiple breakdown, CapEx reserve,
 * and live underwriting performance from DealSimulatorProInput + DealLeversState.
 */
export function evaluateActiveDealPricing(
  simInput: DealSimulatorProInput,
  levers: DealLeversState,
  equipmentInput?: EquipmentValuationInput,
  workingCapitalReserve: number = DEFAULT_WORKING_CAPITAL_DOLLARS
): BuyerSellerPricingResult {
  const chips = new Set<ValueAddChipId>(levers.valueAddChips);
  const realEstateIncluded = chips.has('real_estate_included');
  const dexterRetoolOn = chips.has('dexter_retool');

  // Evaluate brand-specific equipment depreciation & asset floor (aligned with fleet age)
  const resolvedEquipmentInput: EquipmentValuationInput = equipmentInput
    ? equipmentInput
    : {
        ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
        averageAgeYears: equipmentBandToDefaultAge(levers.equipmentAge),
      };
  const equipmentValuation = evaluateEquipmentFleetValuation(resolvedEquipmentInput);

  // 1. Baseline Operating SDE (from simulator baseline inputs)
  const monthlyGross = Math.max(0, simInput.monthlyGrossRevenue);
  const monthlyRent = realEstateIncluded ? 0 : Math.max(0, simInput.monthlyRent);
  const monthlyUtilities =
    Math.max(0, simInput.monthlyWaterSewerBill) + Math.max(0, simInput.monthlyGasElectricBill);
  const monthlyPayroll = Math.max(0, simInput.monthlyPayroll);
  const maintenanceRate = Math.min(35, Math.max(0, simInput.maintenancePercentOfGross)) / 100;
  const monthlyMaintenance = Math.round(monthlyGross * maintenanceRate);

  const baselineMonthlyOpEx = monthlyRent + monthlyUtilities + monthlyPayroll + monthlyMaintenance;
  const baselineMonthlySde = Math.max(0, Math.round(monthlyGross - baselineMonthlyOpEx));
  const derivedBaselineAnnualSde = baselineMonthlySde * 12;

  // CANONICAL SINGLE SOURCE OF TRUTH: when the shared BOV valuation engine has produced a
  // canonical result for this exact deal, syncCanonicalBovDeal stamps its normalized SDE onto
  // the simulator input as canonicalAnnualSdeOverride. That user-entered, engine-normalized
  // SDE ALWAYS wins — the monthly line-item derivation below must never substitute for it
  // (that substitution invented $77,568 of SDE on a store whose real SDE was $50,000).
  // The override is cleared automatically when the user edits an operating line
  // (see updateSimProInput in ActiveDealContext), so a deliberate what-if edit still
  // re-derives from the user's own edited inputs — never from stale canonical data.
  const hasCanonicalSdeOverride =
    typeof simInput.canonicalAnnualSdeOverride === 'number' &&
    Number.isFinite(simInput.canonicalAnnualSdeOverride) &&
    simInput.canonicalAnnualSdeOverride >= 0;
  const baselineAnnualSde = hasCanonicalSdeOverride
    ? Math.round(simInput.canonicalAnnualSdeOverride!)
    : derivedBaselineAnnualSde;

  // 2. Value-Add Operating SDE Lifts (live toggle effects)
  const vendLever = evaluateVendTpdLever(simInput);
  let valueAddAnnualSdeLift = 0;

  if (chips.has('wdf')) {
    // Incremental net SDE from WDF margin (~48% margin on WDF revenue, min $16,800/yr if WDF input is 0)
    const wdfBaseMonthly = Math.max(2_800, simInput.wdfMonthlyRevenue);
    valueAddAnnualSdeLift += Math.round(wdfBaseMonthly * 12 * 0.45);
  }
  if (chips.has('pickup_delivery')) {
    // Route pickup & delivery service (~$2,600/mo net SDE contribution at 42% margin)
    valueAddAnnualSdeLift += 13_100;
  }
  if (chips.has('vend_price_lift')) {
    const lift =
      vendLever.vendPriceAnnualSdeLift > 0
        ? vendLever.vendPriceAnnualSdeLift
        : Math.round(simInput.washerCount * simInput.baseTpd * 30.4 * 0.5 * 1.4 * 12 * 0.88);
    valueAddAnnualSdeLift += Math.max(0, lift);
  }
  if (dexterRetoolOn) {
    // High-spin extraction utility savings (~11% water/gas savings) + 55% of TPD volume lift
    const utilitySavings = Math.round(monthlyUtilities * 12 * 0.11);
    const tpdLift = Math.round(Math.max(0, vendLever.tpdVolumeAnnualSdeLift) * 0.55);
    valueAddAnnualSdeLift += utilitySavings + tpdLift;
  }

  const verifiedAnnualSde = Math.max(0, baselineAnnualSde + valueAddAnnualSdeLift);

  // 3. Build Transparent Multiple Drivers
  const drivers: MultipleDriverItem[] = [];
  let runningMultiple = BASE_SDE_MULTIPLE;

  const cleanbiDelta = cleanbiBandDelta(levers.cleanbiBand);
  runningMultiple += cleanbiDelta;
  drivers.push({
    id: 'cleanbi',
    label: `CLEANBI™ ${levers.cleanbiBand}-Grade`,
    deltaMultiple: cleanbiDelta,
    tone: cleanbiDelta > 0 ? 'positive' : cleanbiDelta < 0 ? 'negative' : 'neutral',
    detail:
      levers.cleanbiBand === 'A'
        ? 'Top-tier renter concentration & trade-area demand (+0.35x).'
        : levers.cleanbiBand === 'C'
          ? 'Competitive or lower-renter trade area (-0.35x).'
          : 'Balanced neighborhood demographics (baseline).',
  });

  const equipMeta = EQUIPMENT_AGE_META[levers.equipmentAge];
  // If Dexter Retool is toggled on, it mitigates half of an aging fleet's multiple penalty
  const effectiveEquipDelta =
    dexterRetoolOn && equipMeta.multipleDelta < 0
      ? Number((equipMeta.multipleDelta * 0.5).toFixed(2))
      : equipMeta.multipleDelta;
  runningMultiple += effectiveEquipDelta;
  drivers.push({
    id: 'equipment_age',
    label: `Equipment ${equipMeta.shortLabel}`,
    deltaMultiple: effectiveEquipDelta,
    tone: effectiveEquipDelta > 0 ? 'positive' : effectiveEquipDelta < 0 ? 'negative' : 'neutral',
    detail: equipMeta.detail,
  });

  const leaseMeta = LEASE_TERM_META[levers.leaseTerm];
  // Real estate ownership eliminates landlord lease-term risk
  const effectiveLeaseDelta = realEstateIncluded ? 0 : leaseMeta.multipleDelta;
  runningMultiple += effectiveLeaseDelta;
  drivers.push({
    id: 'lease_term',
    label: realEstateIncluded ? 'Owner-Occupied RE' : `Lease ${leaseMeta.shortLabel}`,
    deltaMultiple: effectiveLeaseDelta,
    tone: effectiveLeaseDelta < 0 ? 'negative' : 'neutral',
    detail: realEstateIncluded
      ? 'Real estate included removes lease expiration risk.'
      : leaseMeta.detail,
  });

  const booksMeta = BOOKS_VERIFICATION_META[levers.booksVerification];
  runningMultiple += booksMeta.multipleDelta;
  drivers.push({
    id: 'books',
    label: booksMeta.shortLabel,
    deltaMultiple: booksMeta.multipleDelta,
    tone: booksMeta.multipleDelta > 0 ? 'positive' : booksMeta.multipleDelta < 0 ? 'negative' : 'neutral',
    detail: booksMeta.detail,
  });

  for (const chipId of levers.valueAddChips) {
    const chipMeta = VALUE_ADD_CHIPS_META[chipId];
    if (!chipMeta) continue;
    runningMultiple += chipMeta.multipleDelta;
    drivers.push({
      id: `chip_${chipId}`,
      label: chipMeta.shortLabel,
      deltaMultiple: chipMeta.multipleDelta,
      tone: 'positive',
      detail: chipMeta.description,
    });
  }

  const adjustedMultiple = Number(Math.min(5.75, Math.max(1.75, runningMultiple)).toFixed(2));

  // 4. CapEx Reserve, Lease Risk Discount, and Real Estate Add-On
  const washerCount = Math.max(10, Math.round(simInput.washerCount || 28));
  const ageCapexReserve = equipMeta.capexPerWasher * washerCount;
  const retoolReserve = dexterRetoolOn ? Math.max(0, simInput.retoolAmount) : 0;
  // Immediate CapEx reserve reflects aging equipment replacement need (or planned retool if larger)
  const immediateCapexReserve =
    levers.equipmentAge === '15_plus'
      ? Math.max(ageCapexReserve, retoolReserve)
      : levers.equipmentAge === '11_15'
        ? ageCapexReserve
        : 0;

  const leaseRiskDiscountDollars =
    !realEstateIncluded && levers.leaseTerm === 'under_5'
      ? Math.round(verifiedAnnualSde * 0.45)
      : !realEstateIncluded && levers.leaseTerm === '5_9'
        ? Math.round(verifiedAnnualSde * 0.15)
        : 0;

  const realEstateAddonDollars = realEstateIncluded
    ? Math.min(
        MAX_REAL_ESTATE_VALUE,
        Math.max(MIN_REAL_ESTATE_VALUE, Math.round(levers.realEstateValueEstimate || 350_000))
      )
    : 0;

  // Dual SDE / EBITDA Valuation Metrics (auto-switches to EBITDA at >= $1,000,000 unless manually overridden)
  const managerSalaryAnnual = Math.min(
    MAX_MANAGER_SALARY,
    Math.max(0, Math.round(simInput.managerSalaryAnnual ?? DEFAULT_MANAGER_SALARY))
  );
  const verifiedAnnualEbitda = Math.max(0, verifiedAnnualSde - managerSalaryAnnual);
  const autoEbitdaTriggered = simInput.askingPrice >= EBITDA_AUTO_THRESHOLD;
  const activeValuationMode: ValuationBasisMode = levers.valuationModeManualOverride
    ? levers.valuationMode
    : autoEbitdaTriggered
      ? 'ebitda'
      : 'sde';

  // 5. Three Anchor Prices (Seller / Buyer / Target Negotiation)
  // STRICT NO DOUBLE-COUNTING RULE:
  // Never add Depreciated Equipment FMV on top of (SDE/EBITDA x Multiple) on profitable stores.
  // Only anchor Target Asking Price to Asset Floor when Cash-Flow Valuation drops below Asset Floor.
  const cashFlowBusinessValuation = Math.round(verifiedAnnualSde * adjustedMultiple);
  const assetFloorTriggered =
    equipmentValuation.assetFloorValue > 0 &&
    cashFlowBusinessValuation < equipmentValuation.assetFloorValue;
  const effectiveBusinessValuation = assetFloorTriggered
    ? equipmentValuation.assetFloorValue
    : cashFlowBusinessValuation;
  const assetFloorBanner = assetFloorTriggered
    ? `Asset-Floor / Turnaround Deal — Priced on Depreciated Equipment + Infrastructure ($${equipmentValuation.assetFloorValue.toLocaleString()})`
    : null;

  const adjustedEbitdaMultiple =
    verifiedAnnualEbitda > 0
      ? Number((cashFlowBusinessValuation / verifiedAnnualEbitda).toFixed(2))
      : 0;
  const askingBusinessPrice = Math.max(0, Math.round(simInput.askingPrice - realEstateAddonDollars));
  const askingSdeMultiple =
    verifiedAnnualSde > 0
      ? Number((askingBusinessPrice / verifiedAnnualSde).toFixed(2))
      : 0;
  const askingEbitdaMultiple =
    verifiedAnnualEbitda > 0
      ? Number((askingBusinessPrice / verifiedAnnualEbitda).toFixed(2))
      : 0;
  const recommendedAskingPrice = Math.max(0, effectiveBusinessValuation + realEstateAddonDollars);
  const defensibleMarketRangeLow = Math.max(
    0,
    Math.round((recommendedAskingPrice * 0.93) / 1_000) * 1_000
  );
  const defensibleMarketRangeHigh = Math.max(
    defensibleMarketRangeLow,
    Math.round((recommendedAskingPrice * 1.07) / 1_000) * 1_000
  );

  // Automatic 25-year SBA 7(a)/504 blended amortization when Real Estate Included is toggled ON
  const effectiveSbaTermYears = realEstateIncluded
    ? Math.max(simInput.sbaTermYears, REAL_ESTATE_SBA_TERM_YEARS)
    : Math.max(1, simInput.sbaTermYears);

  // Active Capital Stack Debt Service for current askingPrice
  const activeStack = evaluateCapitalStack({
    ...simInput,
    retoolEnabled: dexterRetoolOn || simInput.retoolEnabled,
    sbaTermYears: effectiveSbaTermYears,
  });

  const sbaThresholdIfLeaseExtended = solveMaxSbaBankableOffer({
    annualSde: verifiedAnnualSde,
    downPaymentPercent: simInput.downPaymentPercent,
    sellerNotePercent: simInput.sellerNotePercent,
    sellerNoteRatePercent: simInput.sellerNoteRatePercent,
    sellerNoteTermYears: simInput.sellerNoteTermYears,
    sellerStandbyMonths: simInput.sellerStandbyMonths,
    sbaRatePercent: simInput.sbaRatePercent,
    sbaTermYears: effectiveSbaTermYears,
    fixedExtraAnnualDebtService: activeStack.retoolAnnualDebtService,
    targetDscr: SBA_MIN_DSCR,
  });

  const leaseBlocksSba = !realEstateIncluded && levers.leaseTerm === 'under_5';
  const sbaBankable = !leaseBlocksSba && sbaThresholdIfLeaseExtended > 0;

  const sbaWarning = leaseBlocksSba
    ? 'Lease under 5 years is NOT SBA-bankable. Require a 10+ year lease extension/option before LOI, or price as a cash-only deal.'
    : !realEstateIncluded && levers.leaseTerm === '5_9'
      ? 'Remaining lease (5–9 yrs) is shorter than standard 10-year SBA 7(a) amortization. Negotiate a renewal option to keep financing intact.'
      : null;

  // When lease < 5 yrs without real estate, Max Offer falls back to cash-only ceiling (2.60x SDE net of CapEx)
  const maxSbaBankableOffer = leaseBlocksSba
    ? Math.max(0, Math.round(verifiedAnnualSde * 2.6) - Math.round(immediateCapexReserve * 0.5))
    : sbaThresholdIfLeaseExtended;

  // Target Negotiation / Value-Add Price: Seller BOV net of immediate equipment CapEx reserve & lease risk, capped sensibly
  const rawTargetNegotiation = Math.max(
    0,
    recommendedAskingPrice - immediateCapexReserve - leaseRiskDiscountDollars
  );
  const targetNegotiationPrice =
    maxSbaBankableOffer > 0
      ? Math.min(rawTargetNegotiation, Math.round(maxSbaBankableOffer * 0.98))
      : rawTargetNegotiation;

  // 6. Live Performance at Current Asking Price + Four Bank-Grade SBA Guardrails
  const effectiveAnnualDebtService = activeStack.totalYear1AnnualDebtService;
  const effectiveMonthlyDebtService = Math.round(effectiveAnnualDebtService / 12);
  const effectiveDscr =
    effectiveAnnualDebtService > 0
      ? Number((verifiedAnnualSde / effectiveAnnualDebtService).toFixed(2))
      : 9.99;
  const effectiveDscrTier = classifyDscrTier(effectiveDscr);
  const effectiveYear1NetCashFlow = Math.round(verifiedAnnualSde - effectiveAnnualDebtService);
  const effectiveCashToClose = activeStack.totalCashToClose;

  const rawCleanbiScore =
    levers.cleanbiBand === 'A' ? 88 : levers.cleanbiBand === 'B' ? 77 : 62;

  const guardrails = evaluateAllSbaGuardrails({
    monthlyRent: simInput.monthlyRent,
    monthlyGrossRevenue: simInput.monthlyGrossRevenue,
    monthlyWaterSewerBill: simInput.monthlyWaterSewerBill,
    monthlyGasElectricBill: simInput.monthlyGasElectricBill,
    downPayment: activeStack.totalCashToClose,
    sbaLoanPrincipal: activeStack.sbaLoanPrincipal,
    workingCapitalReserve,
    realEstateIncluded,
    remainingLeaseYears: leaseMeta.leaseYearsValue,
    askingPrice: simInput.askingPrice,
    annualRecastNet: verifiedAnnualSde,
    downPaymentPercent: simInput.downPaymentPercent,
    dscr: effectiveDscr,
    rawCleanbiScore,
  });

  const effectiveTrueCashToClose = guardrails.trueCashToClose.totalTrueCashToClose;
  const effectiveCashOnCashPercent =
    effectiveTrueCashToClose > 0
      ? Number(((effectiveYear1NetCashFlow / effectiveTrueCashToClose) * 100).toFixed(1))
      : 0;
  const valuationSpread = recommendedAskingPrice - maxSbaBankableOffer;

  // 5-Year Total Equity Estimate reflecting active levers
  const yr5Sde = Math.round(verifiedAnnualSde * Math.pow(1.025, 5));
  const yr5ExitEv = Math.round(yr5Sde * adjustedMultiple) + realEstateAddonDollars;
  const standbyElapsed = Math.max(0, 60 - simInput.sellerStandbyMonths);
  const yr5RemDebt =
    calculateRemainingBalanceAfterMonths(
      activeStack.sbaLoanPrincipal,
      simInput.sbaRatePercent,
      effectiveSbaTermYears,
      60
    ) +
    calculateRemainingBalanceAfterMonths(
      activeStack.sellerNotePrincipal,
      simInput.sellerNoteRatePercent,
      Math.max(1, simInput.sellerNoteTermYears),
      standbyElapsed
    ) +
    calculateRemainingBalanceAfterMonths(
      activeStack.retoolLoanPrincipal,
      simInput.retoolRatePercent,
      Math.max(1, simInput.retoolTermYears),
      60
    );
  const estFiveYearCumCf = Math.round(effectiveYear1NetCashFlow * 5.25);
  const effectiveFiveYearEquity = Math.round(yr5ExitEv - yr5RemDebt + estFiveYearCumCf);

  // 7. Asking Price Position on the Pricing Spectrum (0–100)
  const lowAnchor = Math.max(
    50_000,
    Math.min(targetNegotiationPrice, maxSbaBankableOffer, recommendedAskingPrice) * 0.85
  );
  const highAnchor = Math.max(
    lowAnchor + 50_000,
    Math.max(targetNegotiationPrice, maxSbaBankableOffer, recommendedAskingPrice) * 1.15
  );
  const askingPricePositionPercent = Math.max(
    0,
    Math.min(
      100,
      Math.round(((simInput.askingPrice - lowAnchor) / (highAnchor - lowAnchor)) * 100)
    )
  );

  let pricingVerdict: BuyerSellerPricingResult['pricingVerdict'] = 'fair_market_band';
  let pricingVerdictLabel = 'Fair Market Valuation Band';
  if (simInput.askingPrice <= targetNegotiationPrice && effectiveDscr >= SBA_MIN_DSCR && sbaBankable) {
    pricingVerdict = 'underpriced_opportunity';
    pricingVerdictLabel = 'Strong Buyer Value (Below Target)';
  } else if (simInput.askingPrice > maxSbaBankableOffer || !sbaBankable || effectiveDscr < SBA_MIN_DSCR) {
    pricingVerdict = 'above_sba_ceiling';
    pricingVerdictLabel = leaseBlocksSba
      ? 'Cash-Only / Lease Extension Required'
      : 'Above SBA 1.25x Ceiling — Reprice';
  }

  return {
    baseMultiple: BASE_SDE_MULTIPLE,
    adjustedMultiple,
    adjustedEbitdaMultiple,
    askingBusinessPrice,
    askingSdeMultiple,
    askingEbitdaMultiple,
    drivers,
    baselineAnnualSde,
    valueAddAnnualSdeLift,
    verifiedAnnualSde,
    managerSalaryAnnual,
    verifiedAnnualEbitda,
    activeValuationMode,
    autoEbitdaTriggered,
    immediateCapexReserve,
    leaseRiskDiscountDollars,
    realEstateAddonDollars,
    realEstateAmortizationActive: realEstateIncluded,
    effectiveSbaTermYears,
    recommendedAskingPrice,
    maxSbaBankableOffer,
    sbaThresholdIfLeaseExtended,
    targetNegotiationPrice,
    sbaBankable,
    sbaWarning,
    askingPricePositionPercent,
    pricingVerdict,
    pricingVerdictLabel,
    effectiveAnnualDebtService,
    effectiveMonthlyDebtService,
    effectiveDscr,
    effectiveDscrTier,
    effectiveYear1NetCashFlow,
    effectiveCashToClose,
    effectiveTrueCashToClose,
    effectiveCashOnCashPercent,
    effectiveFiveYearEquity,
    cashFlowBusinessValuation,
    equipmentValuation,
    assetFloorTriggered,
    assetFloorBanner,
    defensibleMarketRangeLow,
    defensibleMarketRangeHigh,
    valuationSpread,
    guardrails,
  };
}
