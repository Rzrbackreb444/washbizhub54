/**
 * WashBizHub × Grand Stage Exits
 * Institutional Laundromat Broker Opinion of Value (BOV) & Pre-Listing Exit Strategy Engine.
 *
 * Exact CLEANBI™-Calibrated BOV Equation:
 *   Defensible BOV = (Recast SDE × M_CLEANBI) − CapEx_Haircuts + V_RealEstate
 *
 * Grounded in The Laundromat Doctrine (312-page field manual) and SBA SOP 50 10 8.1 rules:
 * - Recast SDE = Reported Seller Net + Verified Add-Backs
 *                − Uncompensated Owner Labor Replacement (imputed at local market wage when >15 hrs/wk)
 *                − 6% Maintenance Reserve ONLY when seller's P&L excludes repairs/parts (repairsAlreadyInPnl === false).
 * - Dynamic CLEANBI™ Multiple (M_CLEANBI): Base 3.50x, Clamped 2.40x–5.25x, Hard-Capped at 3.10x
 *   when Rent/Gross > 25% (The Laundromat Doctrine B-grade cap).
 * - Utility Audit Rule (NREL + EIA + Solar): <12% (low-tariff) / <14% (std/high-tariff) on unverified books =
 *   Unverified Cash Confidence Haircut (-0.25x); >28% = Leak / Underpricing Alert (-0.40x).
 * - HUD-Powered Vend-Price, WDF (115 lbs/shift break-even), & 10+ Yr Lease Upside Simulator.
 * - Buyer-Pool & SBA 7(a) Financing Reach Meter comparing As-Is vs. Exit-Optimized terms.
 */

import { evaluateAddressFreeGrade, type FreeLetterGrade } from './cleanbi-free-grade';
import { cleanbiCompositeScore, cleanbiLetterGrade } from '../../shared/utils/cleanbiComposite';
import {
  evaluateAssetWeightedFleetDepreciation,
  type AssetWeightedFleetDepreciationResult,
} from './equipmentValuation';
import {
  calculateBlendedSba7aAmortization,
  calculateMaxSbaLoanPrincipalByMonths,
  resolveBlendedSbaAmortizationMonths,
  SBA_7A_DEFAULT_RATE_PCT,
  type BlendedSba7aResult,
} from './sba-amortization';
import {
  deriveTariffTierFromRates,
  deriveUtilityAuditThresholds,
  getEffectiveWaterSewerRatePerCcf,
  getStateMarketCalibration,
  getStateUtilityProfile,
} from '../../shared/data/usMarketCalibration.ts';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';

export type BovDealStructure = 'business_only' | 'business_and_real_estate';
export type BovLeaseTermBand = 'under_7' | '7_10' | '10_15' | '15_plus';
export type BovEquipmentAgeBand = '0_4' | '5_9' | '10_14' | '15_plus';
export type BovOwnerInvolvement = 'true_absentee' | 'semi_absentee' | 'owner_operator';
export type BovRevenueVerification =
  | 'utility_card_verified'
  | 'hybrid_partial'
  | 'unverified_cash';

export interface BovValuationInput {
  locationQuery: string;
  dealStructure: BovDealStructure;
  realEstateNoiAnnual: number;
  realEstateCapRatePct: number;
  annualGrossRevenue: number;
  sellerReportedSde: number;
  verifiedAddBacksAnnual?: number;
  annualRent: number;
  annualUtilities: number;
  attendantPayrollAnnual: number;
  ownerWeeklyHours: number;
  leaseTermBand: BovLeaseTermBand;
  equipmentAgeBand: BovEquipmentAgeBand;
  highSpeed200GMixPct: number;
  ownerInvolvement: BovOwnerInvolvement;
  revenueVerification: BovRevenueVerification;
  totalMachines?: number;
  /**
   * True (default) when sellerReportedSde comes from a P&L or tax return that already expenses
   * recurring parts & repairs (prevents double-deducting a 6% maintenance reserve).
   * Set false only for raw revenue-minus-rent/utilities estimates that exclude maintenance.
   */
  repairsAlreadyInPnl?: boolean;
  /** Optional municipal water usage (CCF/month; 1 CCF = 748.052 gal) for direct TPD physics audit */
  monthlyWaterCcf?: number | null;
  /** Optional blended average washer vend price ($/cycle) used by the water-meter physics audit */
  averageWashVendUsd?: number | null;
  /** Optional IRS Schedule C / 1120-S / 1065 annual gross receipts for SBA bankability tie-out */
  taxReturnGrossAnnual?: number | null;
  /** Optional 12-month card processor settlements (Nayax/CCI/SpyderWash/Laundroworks) */
  cardProcessorAnnualDeposits?: number | null;
  /**
   * Lender confirmed the store is in an SBA rural area: FY2027 waives the upfront guaranty fee
   * on 7(a) loans of $700,000 or less. Off by default (standard fee, the conservative case).
   */
  sbaRuralFeeWaiver?: boolean;
}

export interface BovWaterPhysicsAudit {
  monthlyWaterCcf: number;
  monthlyGallons: number;
  gallonsPerWashCycle: number;
  estimatedWasherCount: number;
  averageWashVendUsd: number;
  verifiedTurnsPerDay: number;
  impliedAnnualGrossUsd: number;
  variancePct: number;
  metroWaterTariffPerCcfUsd: number;
  estimatedAnnualWaterBillUsd: number;
  status: 'verified_match' | 'potential_leak_or_underpriced' | 'overstated_revenue_risk';
  summary: string;
}

export interface BovTaxCardTieOut {
  taxReturnGrossAnnual: number | null;
  cardProcessorAnnualDeposits: number | null;
  taxVariancePct: number | null;
  cardShareOfGrossPct: number | null;
  status: 'lender_verified' | 'partial_reconciliation' | 'discrepancy_flagged';
  summary: string;
}

export interface BovMultipleModifier {
  id: string;
  label: string;
  category:
    | 'location'
    | 'competition'
    | 'lease'
    | 'occupancy'
    | 'utilities'
    | 'equipment'
    | 'operations'
    | 'verification';
  deltaMultiple: number;
  dollarImpact: number;
  tone: 'positive' | 'neutral' | 'negative';
  detail: string;
}

export interface BovAlertItem {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  title: string;
  detail: string;
}

export interface BovExitActionStep {
  id: string;
  priority: 1 | 2 | 3;
  timeframe: string;
  title: string;
  weakSpotDetected: string;
  actionPlan: string;
  estimatedCost: number;
  estimatedEquityLift: number;
  netEquityGain: number;
}

export interface BovNormalizedSdeBreakdown {
  sellerReportedSde: number;
  verifiedAddBacksAnnual: number;
  ownerLaborHourlyWage: number;
  ownerLaborBillableHoursPerWeek: number;
  ownerLaborReplacementDeduction: number;
  maintenanceCapexReserve6Pct: number;
  repairsAlreadyInPnl: boolean;
  normalizedSde: number;
  normalizedSdeMarginPct: number;
}

export interface BovEquationAudit {
  recastSde: number;
  baseMultiple: number;
  rawUncappedMultiple: number;
  finalMultiple: number;
  rentCap310Applied: boolean;
  grossEnterpriseValue: number;
  capExHaircut: number;
  fleetRemainingLifePct: number;
  realEstateValue: number;
  realEstateNoiUsed: number;
  realEstateCapRateUsed: number;
  defensibleBov: number;
}

export interface BovHudUpsideLever {
  id: 'vend_optimization' | 'wdf_scale' | 'lease_extension';
  label: string;
  subtitle: string;
  annualSdeLiftUsd: number;
  exitPriceLiftUsd: number;
  estimatedCostUsd: number;
  appliedByDefault: boolean;
  applicable: boolean;
  metricsNote: string;
}

export interface BovUpsideSimulator {
  hudTwoBrFmrUsed: number;
  hudOneBrFmrUsed: number | null;
  hudDataLive: boolean;
  recommendedVendLiftPerTurn: number; // $0.50 to $1.00
  estimatedWasherCount: number;
  wdfBreakEvenLbsPerShift: number; // 115 lbs/shift
  wdfRecommendedPricePerLb: number;
  wdfTargetLbsPerShift: number;
  levers: BovHudUpsideLever[];
  totalAnnualSdeLiftUsd: number;
  totalExitPriceLiftUsd: number;
}

export interface BovBuyerPoolReach {
  asIsBuyerPoolPct: number; // e.g., 18% all-cash when lease <10 yrs
  exitOptimizedBuyerPoolPct: number; // e.g., 82% SBA-eligible when 10+ yr lease secured
  asIsPoolLabel: string;
  exitOptimizedPoolLabel: string;
  asIsMaxSbaLoan: number;
  exitOptimizedMaxSbaLoan: number;
  asIsMaxSbaPurchasePrice: number;
  exitOptimizedMaxSbaPurchasePrice: number;
  sbaTermYears: number;
  sbaRatePct: number;
  buyerPoolGainPct: number;
  primaryUnlockNote: string;
}

export interface BovValuationResult {
  locationLabel: string;
  cleanbiGrade: FreeLetterGrade;
  cleanbiScore: number;
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  utilityBenchmarkTier: 'Low Tariff' | 'Moderate Tariff' | 'High Tariff';
  dealStructure: BovDealStructure;
  sdeBreakdown: BovNormalizedSdeBreakdown;
  equationAudit: BovEquationAudit;
  rentToRevenuePct: number;
  utilityToRevenuePct: number;
  payrollToRevenuePct: number;
  estimatedMachineCount: number;
  baseMultiple: number;
  impliedMultiple: number;
  rentCap310Applied: boolean;
  modifiers: BovMultipleModifier[];
  retoolCapexDeduction: number;
  fleetRemainingLifePct: number;
  businessValueLow: number;
  businessValueTarget: number;
  businessValueHigh: number;
  realEstateValue: number;
  asIsLow: number;
  asIsTarget: number;
  asIsHigh: number;
  confidenceSpreadPct: number;
  sbaTermYears: number;
  sbaRatePct: number;
  maxSbaSupportableLoan: number;
  maxSbaSupportablePurchasePrice: number;
  estimatedMonthlyDebtAtTarget: number;
  dscrAtTargetPrice: number;
  sbaBankabilityScore: number;
  sbaBankabilityStatus: 'SBA 7(a) Bankable' | 'Conditional (Fixes Needed)' | 'Non-Bankable As-Is';
  sbaBankabilityHeadline: string;
  buyerPoolReach: BovBuyerPoolReach;
  upsideSimulator: BovUpsideSimulator;
  alerts: BovAlertItem[];
  exitOptimizedMultiple: number;
  exitOptimizedLow: number;
  exitOptimizedTarget: number;
  exitOptimizedHigh: number;
  totalEquityUplift: number;
  exitRoadmap: BovExitActionStep[];
  /** Institutional 4-class asset-weighted fleet depreciation & 24-month CapEx reserve audit */
  fleetDepreciationAudit: AssetWeightedFleetDepreciationResult;
  /** Institutional blended SBA 7(a) amortization (Prime + SBA max spread, guaranty fee, 120m/300m term) */
  sbaAmortizationAudit: BlendedSba7aResult;
  /** Matched intra-state metro/CBSA overlay label when resolved (e.g., "Seattle–Tacoma–Bellevue") */
  metroCalibrationLabel: string | null;
  /** Local municipal combined water + sewer rate ($/CCF) */
  metroWaterTariffPerCcfUsd: number;
  /** Direct water-meter CCF physics audit when monthlyWaterCcf is provided */
  waterPhysicsAudit: BovWaterPhysicsAudit | null;
  /** Schedule C / 1120-S / 1065 tax return & card-processor payout reconciliation */
  taxCardTieOut: BovTaxCardTieOut | null;
}

export const DEFAULT_BOV_VALUATION_INPUT: BovValuationInput = {
  locationQuery: '2100 Ross Ave, Dallas, TX 75201',
  dealStructure: 'business_only',
  realEstateNoiAnnual: 78_000,
  realEstateCapRatePct: 7.5,
  annualGrossRevenue: 384_000,
  sellerReportedSde: 138_000,
  verifiedAddBacksAnnual: 0,
  annualRent: 68_400,
  annualUtilities: 76_800,
  attendantPayrollAnnual: 42_000,
  ownerWeeklyHours: 10,
  leaseTermBand: '10_15',
  equipmentAgeBand: '5_9',
  highSpeed200GMixPct: 45,
  ownerInvolvement: 'semi_absentee',
  revenueVerification: 'hybrid_partial',
  totalMachines: 52,
  repairsAlreadyInPnl: true,
};

export const BOV_BASE_SDE_MULTIPLE = 3.5;
export const BOV_MIN_MULTIPLE = 2.4;
export const BOV_MAX_MULTIPLE = 5.25;
export const BOV_RENT_TRAP_MULTIPLE_CAP = 3.1;
export const WDF_BREAK_EVEN_LBS_PER_SHIFT = 115;

// Standard SDE includes up to 15 hrs/wk of semi-absentee owner oversight without replacement labor recast
const OWNER_LABOR_EXEMPT_HOURS = 15;
const MAX_OWNER_LABOR_DEDUCTION = 52_000;
const MAINTENANCE_RESERVE_RATE = 0.06;

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function roundToHundred(val: number): number {
  return Math.round(val / 100) * 100;
}

function roundToThousand(val: number): number {
  return Math.round(val / 1000) * 1000;
}

function deriveUtilityBenchmarkTier(locationQuery: string): 'Low Tariff' | 'Moderate Tariff' | 'High Tariff' {
  return getStateUtilityProfile(locationQuery).tariffTier;
}

function deriveLocalAttendantWage(locationQuery: string, medianIncome: number): number {
  const stateCal = getStateMarketCalibration(locationQuery);
  if (stateCal) {
    // Refine state statutory/BLS attendant wage slightly for high-income metro submarkets
    const metroBump =
      medianIncome >= stateCal.baselineMedianIncome * 1.25
        ? 2
        : medianIncome >= stateCal.baselineMedianIncome * 1.1
          ? 1
          : 0;
    return Math.min(25, stateCal.attendantWageUsd + metroBump);
  }
  if (medianIncome >= 90_000) return 21;
  if (medianIncome >= 70_000) return 18;
  return 16;
}

export function deriveOwnerInvolvementFromHours(weeklyHours: number): BovOwnerInvolvement {
  if (weeklyHours < 6) return 'true_absentee';
  if (weeklyHours <= 20) return 'semi_absentee';
  return 'owner_operator';
}

export function leaseYearsToBand(years: number): BovLeaseTermBand {
  if (years >= 15) return '15_plus';
  if (years >= 10) return '10_15';
  if (years >= 7) return '7_10';
  return 'under_7';
}

export function leaseBandToYears(band: BovLeaseTermBand): number {
  switch (band) {
    case '15_plus':
      return 16;
    case '10_15':
      return 12;
    case '7_10':
      return 8;
    case 'under_7':
      return 5;
  }
}

export function equipmentAgeBandToYears(band: BovEquipmentAgeBand): number {
  switch (band) {
    case '0_4':
      return 3;
    case '5_9':
      return 7;
    case '10_14':
      return 12;
    case '15_plus':
      return 16;
  }
}

function estimateFleetRemainingLifePct(band: BovEquipmentAgeBand, highSpeedMixPct: number): number {
  const speedBonus = highSpeedMixPct >= 60 ? 5 : highSpeedMixPct <= 20 ? -5 : 0;
  switch (band) {
    case '0_4':
      return clamp(85 + speedBonus, 75, 92);
    case '5_9':
      return clamp(65 + speedBonus, 55, 75);
    case '10_14':
      return clamp(48 + speedBonus, 40, 55);
    case '15_plus':
      return clamp(35 + speedBonus, 30, 42);
  }
}

interface CoreValuationMath {
  sdeBreakdown: BovNormalizedSdeBreakdown;
  equationAudit: BovEquationAudit;
  rentToRevenuePct: number;
  utilityToRevenuePct: number;
  payrollToRevenuePct: number;
  estimatedMachineCount: number;
  impliedMultiple: number;
  rentCap310Applied: boolean;
  modifiers: BovMultipleModifier[];
  retoolCapexDeduction: number;
  fleetRemainingLifePct: number;
  businessValueTarget: number;
  realEstateValue: number;
  asIsTarget: number;
  asIsLow: number;
  asIsHigh: number;
  businessValueLow: number;
  businessValueHigh: number;
  confidenceSpreadPct: number;
  cleanbiGrade: FreeLetterGrade;
  cleanbiScore: number;
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  locationLabel: string;
  fleetDepreciationAudit: AssetWeightedFleetDepreciationResult;
  metroCalibrationLabel: string | null;
  metroWaterTariffPerCcfUsd: number;
  waterPhysicsAudit: BovWaterPhysicsAudit | null;
  taxCardTieOut: BovTaxCardTieOut | null;
}

function runCoreValuationMath(
  input: BovValuationInput,
  enrichment?: BovEnrichmentResponse | null
): CoreValuationMath {
  const gross = Math.max(1, clamp(input.annualGrossRevenue, 0, 10_000_000));
  const sellerSde = clamp(input.sellerReportedSde, 0, gross);
  const verifiedAddBacksAnnual = clamp(input.verifiedAddBacksAnnual ?? 0, 0, gross * 0.35);
  const annualRent =
    input.dealStructure === 'business_and_real_estate' ? 0 : clamp(input.annualRent, 0, gross);
  const annualUtilities = clamp(input.annualUtilities, 0, gross);
  const attendantPayroll = clamp(input.attendantPayrollAnnual, 0, gross);
  const ownerHours = clamp(input.ownerWeeklyHours, 0, 80);
  const highSpeedPct = clamp(input.highSpeed200GMixPct, 0, 100);
  const reCapRate = clamp(input.realEstateCapRatePct, 5.75, 9.0);

  const locationTrimmed = input.locationQuery.trim() || '2100 Ross Ave, Dallas, TX 75201';
  const gradeEval = evaluateAddressFreeGrade(locationTrimmed);
  const stateCal = getStateMarketCalibration(enrichment?.state || enrichment?.formattedAddress || locationTrimmed);

  // Merge live silent-enrichment signals when available
  const effectiveRenterPct = enrichment?.signals.catchment.renterPct ?? gradeEval.renterDensityPercent;
  const effectiveMedianIncome =
    enrichment?.signals.catchment.medianHouseholdIncome ?? gradeEval.medianHouseholdIncome;
  const effectiveLocationLabel = enrichment?.formattedAddress || gradeEval.normalizedAddress;
  const effectiveWalkScore = enrichment?.signals.catchment.walkScore ?? null;
  const effectiveCleanbiScore = enrichment
    ? cleanbiCompositeScore({
        catchment: enrichment.signals.catchment.indexScore,
        rivalPressure: enrichment.signals.rivalPressure.indexScore,
        utilitySolar: enrichment.signals.utilitySolar.indexScore,
        buildingLease: enrichment.signals.buildingLease.indexScore,
      })
    : gradeEval.score;
  const effectiveCleanbiGrade: FreeLetterGrade = enrichment
    ? cleanbiLetterGrade(effectiveCleanbiScore)
    : gradeEval.grade;

  const estimatedMachineCount =
    typeof input.totalMachines === 'number' && input.totalMachines >= 10
      ? Math.round(clamp(input.totalMachines, 10, 300))
      : Math.max(24, Math.min(180, Math.round(gross / 7_500)));

  // ------------------------------------------------------------------
  // 1. RECAST SDE = Reported Net + Verified Add-Backs − Excess Owner Labor (>15 hrs/wk)
  //    − 6% Maintenance Reserve ONLY if P&L excludes repairs/parts (avoids double-deduction)
  // ------------------------------------------------------------------
  const repairsAlreadyInPnl = input.repairsAlreadyInPnl !== false;
  const ownerLaborHourlyWage = deriveLocalAttendantWage(effectiveLocationLabel, effectiveMedianIncome);
  const ownerLaborBillableHoursPerWeek = Math.max(0, ownerHours - OWNER_LABOR_EXEMPT_HOURS);
  const ownerLaborReplacementDeduction = Math.min(
    MAX_OWNER_LABOR_DEDUCTION,
    roundToHundred(ownerLaborBillableHoursPerWeek * 52 * ownerLaborHourlyWage)
  );
  const maintenanceCapexReserve6Pct = repairsAlreadyInPnl
    ? 0
    : roundToHundred(gross * MAINTENANCE_RESERVE_RATE);
  const normalizedSde = Math.max(
    0,
    Math.round(
      sellerSde +
        verifiedAddBacksAnnual -
        ownerLaborReplacementDeduction -
        maintenanceCapexReserve6Pct
    )
  );
  const normalizedSdeMarginPct = gross > 0 ? (normalizedSde / gross) * 100 : 0;

  const rentToRevenuePct = gross > 0 ? (annualRent / gross) * 100 : 0;
  const utilityToRevenuePct = gross > 0 ? (annualUtilities / gross) * 100 : 0;
  const payrollToRevenuePct = gross > 0 ? (attendantPayroll / gross) * 100 : 0;

  // ------------------------------------------------------------------
  // 2. DYNAMIC CLEANBI™ MULTIPLE (M_CLEANBI — Base 3.50x, Clamped 2.40x–5.25x)
  // ------------------------------------------------------------------
  const modifiers: BovMultipleModifier[] = [];

  // 2a. Demand & Pricing Power (Census ACS + HUD SAFMR + Urban Walk / Suburban Drive-Up Calibration)
  // Calibrated to both national tiers AND each state's baseline renter share so top-quartile corridors
  // across all 50 states + DC (rural/suburban drive-up AND dense urban) score fairly.
  const highRenterAndWalk = effectiveRenterPct > 60 && effectiveWalkScore !== null && effectiveWalkScore > 75;
  const hudPremium = enrichment?.signals.catchment.vendPriceCeilingIndex === 'Premium';
  const isSuburbanDriveUp = effectiveWalkScore !== null && effectiveWalkScore < 65;
  const stateRenterBase = stateCal?.baselineRenterPct ?? 42;
  const strongRelativeRenterCorridor = effectiveRenterPct >= Math.min(58, stateRenterBase + 10);
  let demandDelta = 0;
  if (highRenterAndWalk) {
    demandDelta = hudPremium ? 0.45 : 0.35;
  } else if (effectiveRenterPct >= 55 || effectiveCleanbiScore >= 85) {
    demandDelta = hudPremium ? 0.35 : 0.25;
  } else if (effectiveCleanbiScore >= 72 || (strongRelativeRenterCorridor && effectiveCleanbiScore >= 66)) {
    demandDelta = 0.15;
  } else if (effectiveCleanbiScore >= 60) {
    demandDelta = 0;
  } else {
    demandDelta = -0.2;
  }
  const hudFmrTag = enrichment?.signals.catchment.hudTwoBrFmr
    ? ` · HUD 2BR FMR $${enrichment.signals.catchment.hudTwoBrFmr.toLocaleString()}`
    : '';
  const walkTag =
    effectiveWalkScore !== null
      ? isSuburbanDriveUp
        ? ` · Drive-Up Corridor (Walk ${effectiveWalkScore})`
        : ` · Walk ${effectiveWalkScore}`
      : '';
  modifiers.push({
    id: 'location_cleanbi',
    label: `Demand & Pricing Power (${effectiveCleanbiGrade} · ${effectiveCleanbiScore})`,
    category: 'location',
    deltaMultiple: demandDelta,
    dollarImpact: Math.round(normalizedSde * demandDelta),
    tone: demandDelta > 0 ? 'positive' : demandDelta < 0 ? 'negative' : 'neutral',
    detail: `${effectiveRenterPct}% renters${walkTag}${hudFmrTag} (${enrichment?.signals.catchment.vendPriceCeilingIndex ?? 'Strong'} vend ceiling).`,
  });

  // 2b. Competitive Moat (Google Places + Distance Matrix)
  // +0.30x when nearest 4.0★+ rival is >7 min drive OR nearby rivals average <3.5★
  // −0.35x when 3+ modern rivals sit within 1.5 miles
  const rivalSignal = enrichment?.signals.rivalPressure ?? null;
  // Only a live Google Places count drives this modifier; with no scan it stays neutral
  const rivalsWithin15: number | null =
    rivalSignal?.competitorsWithin1_5Miles ?? gradeEval.competitorsWithin1_5Miles ?? null;
  const nearestDriveMin = rivalSignal?.nearestTopRivalDriveMinutes ?? null;
  const avgRivalRating = rivalSignal?.avgRivalRating ?? null;
  let moatDelta = 0;
  let moatLabel = 'Competitive Moat (Balanced Local Footprint)';
  let moatDetail = `${rivalsWithin15} rivals within 1.5 miles; standard neighborhood competitive balance.`;

  if (rivalsWithin15 === null) {
    // No live scan: value conservatively, as if the store faces 3+ nearby rivals, until Google Places
    // confirms otherwise. A buyer's lender will not credit a moat nobody has verified.
    moatDelta = -0.35;
    moatLabel = 'Competition Not Yet Scanned (Conservative Saturation Assumption)';
    moatDetail =
      'No live competitor scan for this address yet, so the multiple assumes 3+ rivals within 1.5 miles. Run the address lookup to replace this assumption with the real Google Places count.';
  } else if (rivalsWithin15 >= 3 && (avgRivalRating === null || avgRivalRating >= 3.7)) {
    moatDelta = -0.35;
    moatLabel = `Competitive Saturation (${rivalsWithin15} Rivals ≤ 1.5 mi)`;
    moatDetail = `3+ modern rivals within 1.5 miles compress pricing power and buyer exit multiples.`;
  } else if (
    (nearestDriveMin !== null && nearestDriveMin > 7) ||
    (avgRivalRating !== null && avgRivalRating < 3.5) ||
    rivalsWithin15 <= 1
  ) {
    moatDelta = 0.3;
    moatLabel = 'Protected Competitive Moat (Google Places + Drive Time)';
    moatDetail =
      nearestDriveMin !== null && nearestDriveMin > 7
        ? `Nearest 4★+ rival is ${nearestDriveMin} min drive away (>7 min moat threshold).`
        : avgRivalRating !== null && avgRivalRating < 3.5
          ? `Nearby rivals average ${avgRivalRating.toFixed(1)}★ (<3.5★), creating immediate quality moat.`
          : `Only ${rivalsWithin15} rival within 1.5 miles shields store turns per day.`;
  }

  modifiers.push({
    id: 'competitive_moat',
    label: moatLabel,
    category: 'competition',
    deltaMultiple: moatDelta,
    dollarImpact: Math.round(normalizedSde * moatDelta),
    tone: moatDelta > 0 ? 'positive' : moatDelta < 0 ? 'negative' : 'neutral',
    detail: moatDetail,
  });

  // 2c. Lease & Occupancy Security (Google Solar Footprint + Perplexity Comps)
  if (input.dealStructure === 'business_and_real_estate') {
    modifiers.push({
      id: 'real_estate_control',
      label: 'Fee-Simple Real Estate Control (Zero Landlord Risk)',
      category: 'lease',
      deltaMultiple: 0.4,
      dollarImpact: Math.round(normalizedSde * 0.4),
      tone: 'positive',
      detail: 'Owned real estate eliminates lease-expiration risk and unlocks 25-year SBA 7(a)/504 financing.',
    });
  } else {
    let leaseDelta = 0;
    let leaseLabel = 'Guaranteed Lease Term (10–15 Yrs · SBA Ready)';
    let leaseDetail = '10–15 years satisfies SBA SOP 50 10 8.1 10-year loan term matching requirement.';
    if (input.leaseTermBand === '15_plus') {
      leaseDelta = 0.35;
      leaseLabel = 'Guaranteed Lease Term (15+ Yrs · Institutional)';
      leaseDetail = '15+ years guaranteed control maximizes SBA bankability and multi-store buyer demand.';
    } else if (input.leaseTermBand === '10_15') {
      leaseDelta = 0.15;
    } else if (input.leaseTermBand === '7_10') {
      // Exact hard -0.65x non-SBA cash-buyer discount if Guaranteed Lease + Options < 10 yrs
      leaseDelta = -0.65;
      leaseLabel = 'Non-SBA Cash-Buyer Lease Discount (7–10 Yrs)';
      leaseDetail =
        'Under 10 years triggers a hard -0.65x non-SBA cash-buyer haircut until landlord grants an extension.';
    } else {
      // -0.65x non-SBA cash-buyer discount + acute sub-7yr rollover risk
      leaseDelta = -0.95;
      leaseLabel = 'Severe Non-SBA Lease Trap (<7 Yrs Remaining)';
      leaseDetail =
        'Includes hard -0.65x non-SBA cash-buyer discount plus acute sub-7-yr expiration haircut; cash buyers only.';
    }

    modifiers.push({
      id: 'lease_term',
      label: leaseLabel,
      category: 'lease',
      deltaMultiple: leaseDelta,
      dollarImpact: Math.round(normalizedSde * leaseDelta),
      tone: leaseDelta > 0 ? 'positive' : 'negative',
      detail: leaseDetail,
    });

    // Rent-to-Revenue + Google Solar Footprint / Perplexity $/sq ft NNN Benchmark
    const buildingSqFt = enrichment?.signals.buildingLease.buildingSqFt ?? null;
    const benchmarkRentSf = enrichment?.signals.buildingLease.benchmarkRentPerSqFtAnnual ?? null;
    const sellerRentSf =
      buildingSqFt && buildingSqFt > 400 && annualRent > 0
        ? Number((annualRent / buildingSqFt).toFixed(1))
        : null;
    const isBelowMarketLease =
      sellerRentSf !== null &&
      benchmarkRentSf !== null &&
      sellerRentSf <= benchmarkRentSf * 0.9 &&
      rentToRevenuePct <= 22;

    if (rentToRevenuePct > 25) {
      modifiers.push({
        id: 'rent_ratio',
        label: `Rent Trap Penalty (${rentToRevenuePct.toFixed(1)}% > 25% · Hard 3.10x Cap)`,
        category: 'occupancy',
        deltaMultiple: -0.45,
        dollarImpact: Math.round(normalizedSde * -0.45),
        tone: 'negative',
        detail:
          sellerRentSf && benchmarkRentSf
            ? `Occupancy over 25% (~$${sellerRentSf}/sf vs. ~$${benchmarkRentSf}/sf NNN comp) enforces The Laundromat Doctrine 3.10x B-grade ceiling.`
            : 'Occupancy over 25% of gross enforces The Laundromat Doctrine hard 3.10x multiple ceiling.',
      });
    } else if (isBelowMarketLease) {
      modifiers.push({
        id: 'rent_ratio',
        label: `Below-Market Lease Advantage ($${sellerRentSf}/sf vs. $${benchmarkRentSf}/sf Comp)`,
        category: 'occupancy',
        deltaMultiple: 0.25,
        dollarImpact: Math.round(normalizedSde * 0.25),
        tone: 'positive',
        detail: `Verified below-market NNN rent (${rentToRevenuePct.toFixed(1)}% of gross on ${buildingSqFt?.toLocaleString()} sq ft) protects long-term margin.`,
      });
    } else if (rentToRevenuePct <= 20) {
      modifiers.push({
        id: 'rent_ratio',
        label: `Healthy Occupancy (${rentToRevenuePct.toFixed(1)}% of Gross ≤ 20%)`,
        category: 'occupancy',
        deltaMultiple: 0.15,
        dollarImpact: Math.round(normalizedSde * 0.15),
        tone: 'positive',
        detail:
          sellerRentSf && benchmarkRentSf
            ? `Sub-20% rent ratio (~$${sellerRentSf}/sf vs. ~$${benchmarkRentSf}/sf local NNN comp) clears SBA occupancy standards.`
            : 'Sub-20% rent ratio clears The Laundromat Doctrine and SBA lender occupancy benchmarks.',
      });
    } else {
      modifiers.push({
        id: 'rent_ratio',
        label: `Moderate Occupancy (${rentToRevenuePct.toFixed(1)}% of Gross)`,
        category: 'occupancy',
        deltaMultiple: 0,
        dollarImpact: 0,
        tone: 'neutral',
        detail: 'Within 20%–25% watch zone; buyers will audit NNN caps and annual escalation limits.',
      });
    }
  }

  // 2d. Utility Audit Rule (50-State + DC NREL/EIA Tariff-Calibrated Guardrails):
  // - Low Tariff (KY, TX, AR, WA, ID, OH, etc.): 12%–22% efficient, >27% leak alert
  // - Moderate Tariff (FL, GA, NC, AZ, CO, PA, IL, etc.): 14%–23% efficient, >28% leak alert
  // - High Tariff (CA, NY, MA, CT, HI, AK, etc.): 15%–26% efficient, >31% leak alert
  // Never penalize card/water-verified books for lean low-tariff utilities.
  const effectiveTariffTier =
    enrichment?.signals.utilitySolar.tariffTier ??
    (enrichment?.signals.utilitySolar.electricCentsPerKwh
      ? deriveTariffTierFromRates(
          enrichment.signals.utilitySolar.electricCentsPerKwh,
          enrichment.signals.utilitySolar.gasDollarsPerMcf
        )
      : deriveUtilityBenchmarkTier(effectiveLocationLabel));
  const utilityThresholds = deriveUtilityAuditThresholds(effectiveTariffTier);
  const lowUtilityFloorPct = utilityThresholds.lowFloorPct;
  const efficientUtilityCeilingPct = utilityThresholds.efficientCeilingPct;
  const leakUtilityCeilingPct = utilityThresholds.leakCeilingPct;
  const localTariffNote = enrichment
    ? ` NREL/EIA rate: ${enrichment.signals.utilitySolar.electricCentsPerKwh.toFixed(1)}¢/kWh.`
    : '';
  const triggersLowUtilityHaircut =
    annualUtilities > 0 &&
    utilityToRevenuePct < lowUtilityFloorPct &&
    input.revenueVerification !== 'utility_card_verified';

  if (utilityToRevenuePct > leakUtilityCeilingPct) {
    modifiers.push({
      id: 'utility_ratio',
      label: `Utility Leak / Underpricing Alert (${utilityToRevenuePct.toFixed(1)}% > ${leakUtilityCeilingPct}%)`,
      category: 'utilities',
      deltaMultiple: -0.4,
      dollarImpact: Math.round(normalizedSde * -0.4),
      tone: 'negative',
      detail: `Utilities over ${leakUtilityCeilingPct}% of gross for a ${effectiveTariffTier.toLowerCase()} market flag dump-valve leaks, aging washers, or underpriced vends.${localTariffNote}`,
    });
  } else if (triggersLowUtilityHaircut) {
    modifiers.push({
      id: 'utility_ratio',
      label: `Unverified Cash Confidence Haircut (${utilityToRevenuePct.toFixed(1)}% < ${lowUtilityFloorPct}%)`,
      category: 'utilities',
      deltaMultiple: -0.25,
      dollarImpact: Math.round(normalizedSde * -0.25),
      tone: 'negative',
      detail: `Utilities below ${lowUtilityFloorPct}% of gross on unverified books trigger a -0.25x confidence haircut until verified against metered water bills.${localTariffNote}`,
    });
  } else if (utilityToRevenuePct <= efficientUtilityCeilingPct) {
    modifiers.push({
      id: 'utility_ratio',
      label: `Efficient Utility Ratio (${utilityToRevenuePct.toFixed(1)}% of Gross)`,
      category: 'utilities',
      deltaMultiple: 0.1,
      dollarImpact: Math.round(normalizedSde * 0.1),
      tone: 'positive',
      detail: `Lean utility ratio (≤${efficientUtilityCeilingPct}% ${effectiveTariffTier.toLowerCase()} benchmark) confirms strong vend pricing and efficient extraction.${localTariffNote}`,
    });
  } else {
    modifiers.push({
      id: 'utility_ratio',
      label: `Standard Utility Ratio (${utilityToRevenuePct.toFixed(1)}% of Gross)`,
      category: 'utilities',
      deltaMultiple: 0,
      dollarImpact: 0,
      tone: 'neutral',
      detail: `Within normal ${efficientUtilityCeilingPct}%–${leakUtilityCeilingPct}% ${effectiveTariffTier.toLowerCase()} commercial laundry utility band.${localTariffNote}`,
    });
  }

  // 2e. Equipment Fleet Age & 200G+ High-Speed Mix (Asset-Weighted 18/11/16/10-yr Useful Lives)
  const ageDelta =
    input.equipmentAgeBand === '0_4'
      ? 0.35
      : input.equipmentAgeBand === '5_9'
        ? 0.15
        : input.equipmentAgeBand === '10_14'
          ? -0.25
          : -0.55;
  const speedDelta = highSpeedPct >= 50 ? 0.2 : highSpeedPct >= 25 ? 0.05 : -0.15;
  const combinedEquipDelta = Number((ageDelta + speedDelta).toFixed(2));
  const fleetDepreciationAudit = evaluateAssetWeightedFleetDepreciation({
    totalMachines: estimatedMachineCount,
    averageAgeYears: equipmentAgeBandToYears(input.equipmentAgeBand),
    highSpeed200GMixPct: highSpeedPct,
  });
  const fleetRemainingLifePct = Math.max(
    10,
    fleetDepreciationAudit.assetWeightedRemainingLifePct ||
      estimateFleetRemainingLifePct(input.equipmentAgeBand, highSpeedPct)
  );
  modifiers.push({
    id: 'equipment_fleet',
    label: `Fleet Age (${input.equipmentAgeBand.replace('_', '–').replace('plus', '+')} yrs · ${fleetRemainingLifePct}% asset-weighted life) & ${Math.round(highSpeedPct)}% 200G+`,
    category: 'equipment',
    deltaMultiple: combinedEquipDelta,
    dollarImpact: Math.round(normalizedSde * combinedEquipDelta),
    tone: combinedEquipDelta > 0 ? 'positive' : combinedEquipDelta < 0 ? 'negative' : 'neutral',
    detail:
      input.equipmentAgeBand === '0_4' || input.equipmentAgeBand === '5_9'
        ? `Asset-weighted remaining life (${fleetDepreciationAudit.assetWeightedRemainingLifeYears} yrs across 200G/top-load/dryer/boiler classes) minimizes near-term buyer CapEx.`
        : `Asset-weighted remaining life (${fleetRemainingLifePct}% · ${fleetDepreciationAudit.assetWeightedRemainingLifeYears} yrs) drives $${fleetDepreciationAudit.total24MonthCapExReserveUsd.toLocaleString()} in 24-mo CapEx reserves.`,
  });

  // 2f. Operations & Telemetry (+0.35x for true absentee <6 hrs/wk with verified card/hybrid telemetry)
  const isTrueAbsenteeVerified =
    ownerHours < 6 &&
    input.ownerInvolvement === 'true_absentee' &&
    input.revenueVerification === 'utility_card_verified';

  let opsVerifDelta = 0;
  let opsVerifLabel = 'Semi-Absentee / Partial Verification';
  let opsVerifDetail = 'Manageable owner hours; full card/water reconciliation expands buyer competition.';

  if (isTrueAbsenteeVerified) {
    opsVerifDelta = 0.35;
    opsVerifLabel = 'True Absentee (<6 hrs/wk) + Verified Card Telemetry';
    opsVerifDetail =
      'Auditable cloud card telemetry + <6 hrs/wk absentee systems command the institutional +0.35x premium.';
  } else {
    // Avoid double-penalizing owner-operators when excess replacement wages are already deducted from Recast SDE
    const ownerComponent =
      input.ownerInvolvement === 'true_absentee'
        ? 0.2
        : input.ownerInvolvement === 'semi_absentee'
          ? 0.05
          : ownerLaborReplacementDeduction > 0
            ? -0.1
            : -0.2;
    const verifComponent =
      input.revenueVerification === 'utility_card_verified'
        ? 0.2
        : input.revenueVerification === 'hybrid_partial'
          ? 0
          : -0.5;
    opsVerifDelta = Number((ownerComponent + verifComponent).toFixed(2));
    if (input.revenueVerification === 'unverified_cash') {
      opsVerifLabel = 'Unverified Cash & Operations Discount';
      opsVerifDetail =
        'SBA lenders cannot underwrite unverified cash; buyers apply steep haircuts and widen bid spreads.';
    } else if (input.ownerInvolvement === 'owner_operator') {
      opsVerifLabel = `Owner-Operator Transition Adjustment (${Math.round(ownerHours)} hrs/wk)`;
      opsVerifDetail =
        ownerLaborReplacementDeduction > 0
          ? 'Excess floor hours are already recasted in SDE; light -0.10x transition adjustment applied for SOP handoff.'
          : 'Heavy owner floor hours require documented SOPs and attendant coverage before listing.';
    } else if (input.revenueVerification === 'utility_card_verified') {
      opsVerifLabel = 'Card Telemetry + Water-Bill Verified Books';
      opsVerifDetail = 'Auditable card & utility records protect against buyer diligence retrades.';
    }
  }

  modifiers.push({
    id: 'operations_telemetry',
    label: opsVerifLabel,
    category: 'operations',
    deltaMultiple: opsVerifDelta,
    dollarImpact: Math.round(normalizedSde * opsVerifDelta),
    tone: opsVerifDelta > 0 ? 'positive' : opsVerifDelta < 0 ? 'negative' : 'neutral',
    detail: opsVerifDetail,
  });

  // Apply Clamp [2.40x, 5.25x] AND Hard 3.10x Cap if Rent/Gross > 25% (leased deals)
  const rawUncappedMultiple = Number(
    (
      BOV_BASE_SDE_MULTIPLE + modifiers.reduce((sum, item) => sum + item.deltaMultiple, 0)
    ).toFixed(2)
  );
  let clampedMultiple = clamp(rawUncappedMultiple, BOV_MIN_MULTIPLE, BOV_MAX_MULTIPLE);
  const rentCap310Applied =
    input.dealStructure === 'business_only' &&
    rentToRevenuePct > 25 &&
    clampedMultiple > BOV_RENT_TRAP_MULTIPLE_CAP;
  if (rentCap310Applied) {
    clampedMultiple = BOV_RENT_TRAP_MULTIPLE_CAP;
  }
  const impliedMultiple = Number(clampedMultiple.toFixed(2));

  // ------------------------------------------------------------------
  // 3. ASSET-WEIGHTED 24-MONTH CAPEX HAIRCUT (Only on Aging 10+ Yr Fleets)
  //    Healthy 0–9 yr fleets trade on cash-flow multiples with $0 lump-sum retool deduction.
  // ------------------------------------------------------------------
  const retoolCapexDeduction =
    input.equipmentAgeBand === '0_4' || input.equipmentAgeBand === '5_9'
      ? 0
      : roundToThousand(fleetDepreciationAudit.total24MonthCapExReserveUsd);

  // ------------------------------------------------------------------
  // 4. REAL ESTATE VALUATION (V_RealEstate = Market NNN NOI ÷ Cap Rate 6.5%–8.5%)
  // ------------------------------------------------------------------
  const footprintSqFt = enrichment?.signals.buildingLease.buildingSqFt ?? null;
  const benchRentSf = enrichment?.signals.buildingLease.benchmarkRentPerSqFtAnnual ?? null;
  const parcelMarketVal = enrichment?.signals.buildingLease.marketTotalValue ?? null;
  const footprintDerivedNoi =
    footprintSqFt && benchRentSf && footprintSqFt >= 1_000
      ? roundToHundred(footprintSqFt * benchRentSf * 0.92)
      : 0;
  const effectiveReNoi =
    input.realEstateNoiAnnual > 0
      ? clamp(input.realEstateNoiAnnual, 0, 5_000_000)
      : footprintDerivedNoi;

  const incomeRealEstateValue =
    input.dealStructure === 'business_and_real_estate'
      ? roundToThousand(effectiveReNoi / (reCapRate / 100))
      : 0;
  const realEstateValue =
    input.dealStructure === 'business_and_real_estate'
      ? parcelMarketVal && parcelMarketVal >= 100_000
        ? roundToThousand(incomeRealEstateValue * 0.75 + parcelMarketVal * 0.25)
        : incomeRealEstateValue
      : 0;

  // ------------------------------------------------------------------
  // 5. EXACT DETERMINISTIC BOV ROLL-UP: (Recast SDE × M_CLEANBI) − CapEx_Haircuts + V_RealEstate
  // ------------------------------------------------------------------
  const grossEnterpriseValue = roundToThousand(normalizedSde * impliedMultiple);
  const assetFloor = roundToThousand(fleetDepreciationAudit.totalDepreciatedFmvUsd);
  const businessValueTarget = Math.max(
    normalizedSde > 0 ? assetFloor : 0,
    roundToThousand(grossEnterpriseValue - retoolCapexDeduction)
  );
  const asIsTarget = businessValueTarget + realEstateValue;

  // Direct Water-Meter CCF Physics Audit (1 CCF = 748.052 gal; 20 gal/load 200G vs 34 gal/load top-load)
  const effectiveLocationRef =
    enrichment?.formattedAddress || input.locationQuery || enrichment?.state || '';
  const metroCal = getStateMarketCalibration(effectiveLocationRef);
  const waterTariff = getEffectiveWaterSewerRatePerCcf(effectiveLocationRef);
  const washerCountEst = Math.max(10, Math.round(estimatedMachineCount * 0.52));

  let waterPhysicsAudit: BovWaterPhysicsAudit | null = null;
  if (typeof input.monthlyWaterCcf === 'number' && Number.isFinite(input.monthlyWaterCcf) && input.monthlyWaterCcf > 0) {
    const monthlyWaterCcf = Number(clamp(input.monthlyWaterCcf, 1, 50_000).toFixed(1));
    const monthlyGallons = Math.round(monthlyWaterCcf * 748.052);
    const highSpeedShare = clamp(input.highSpeed200GMixPct, 0, 100) / 100;
    const gallonsPerWashCycle = Number((20 * highSpeedShare + 34 * (1 - highSpeedShare)).toFixed(1));
    const washableGallons = monthlyGallons * 0.9; // 10% restrooms / utility sink / WDF rinse
    const impliedMonthlyWashCycles = washableGallons / gallonsPerWashCycle;
    const verifiedTurnsPerDay = Number((impliedMonthlyWashCycles / (washerCountEst * 30.4)).toFixed(2));

    const defaultVendByFmr =
      (metroCal?.hud2BrFmrBaseline ?? 1_450) >= 2_200
        ? 5.5
        : (metroCal?.hud2BrFmrBaseline ?? 1_450) >= 1_550
          ? 4.75
          : 4.25;
    const averageWashVendUsd =
      typeof input.averageWashVendUsd === 'number' &&
      Number.isFinite(input.averageWashVendUsd) &&
      input.averageWashVendUsd >= 1.5
        ? Number(clamp(input.averageWashVendUsd, 1.5, 18).toFixed(2))
        : defaultVendByFmr;

    // Total implied revenue = Wash turns × avg vend × 1.42 (includes ~38% dryer spend + ~4% soap/vending)
    const impliedAnnualGrossUsd = roundToHundred(
      impliedMonthlyWashCycles * averageWashVendUsd * 1.42 * 12
    );
    const variancePct =
      impliedAnnualGrossUsd > 0
        ? Number((((gross - impliedAnnualGrossUsd) / impliedAnnualGrossUsd) * 100).toFixed(1))
        : 0;
    const estimatedAnnualWaterBillUsd = roundToHundred(
      monthlyWaterCcf * 12 * waterTariff.ratePerCcfUsd
    );

    const status: BovWaterPhysicsAudit['status'] =
      Math.abs(variancePct) <= 15
        ? 'verified_match'
        : variancePct < -15
          ? 'potential_leak_or_underpriced'
          : 'overstated_revenue_risk';

    const summary =
      status === 'verified_match'
        ? `Water meter (${monthlyWaterCcf} CCF/mo → ${verifiedTurnsPerDay.toFixed(1)} TPD across ~${washerCountEst} washers) reconciles within ${Math.abs(variancePct).toFixed(1)}% of claimed gross—tightening BOV band to ±8%.`
        : status === 'potential_leak_or_underpriced'
          ? `Water meter implies ${impliedAnnualGrossUsd.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}/yr (${Math.abs(variancePct).toFixed(1)}% above reported gross)—check dump valves/toilets for leaks or vend underpricing.`
          : `Claimed gross runs ${variancePct.toFixed(1)}% above water-meter physics (${impliedAnnualGrossUsd.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}/yr implied)—verify WDF/non-wash revenue or audit cash claims.`;

    waterPhysicsAudit = {
      monthlyWaterCcf,
      monthlyGallons,
      gallonsPerWashCycle,
      estimatedWasherCount: washerCountEst,
      averageWashVendUsd,
      verifiedTurnsPerDay,
      impliedAnnualGrossUsd,
      variancePct,
      metroWaterTariffPerCcfUsd: waterTariff.ratePerCcfUsd,
      estimatedAnnualWaterBillUsd,
      status,
      summary,
    };
  }

  // Schedule C / 1120-S / 1065 Tax Return & Card-Processor Payout Tie-Out
  const hasTax =
    typeof input.taxReturnGrossAnnual === 'number' &&
    Number.isFinite(input.taxReturnGrossAnnual) &&
    input.taxReturnGrossAnnual > 0;
  const hasCard =
    typeof input.cardProcessorAnnualDeposits === 'number' &&
    Number.isFinite(input.cardProcessorAnnualDeposits) &&
    input.cardProcessorAnnualDeposits > 0;

  let taxCardTieOut: BovTaxCardTieOut | null = null;
  if (hasTax || hasCard) {
    const taxGross = hasTax ? Math.round(input.taxReturnGrossAnnual!) : null;
    const cardDeposits = hasCard ? Math.round(input.cardProcessorAnnualDeposits!) : null;
    const taxVariancePct =
      taxGross !== null && taxGross > 0
        ? Number((((gross - taxGross) / taxGross) * 100).toFixed(1))
        : null;
    const cardShareOfGrossPct =
      cardDeposits !== null && gross > 0
        ? Number(((cardDeposits / gross) * 100).toFixed(1))
        : null;

    const taxMatches = taxVariancePct !== null && Math.abs(taxVariancePct) <= 8;
    const taxDiscrepancy = taxVariancePct !== null && Math.abs(taxVariancePct) > 15;
    const cardStrong = cardShareOfGrossPct !== null && cardShareOfGrossPct >= 65 && cardShareOfGrossPct <= 105;
    const cardOverClaim = cardShareOfGrossPct !== null && cardShareOfGrossPct > 110;

    const status: BovTaxCardTieOut['status'] =
      taxDiscrepancy || cardOverClaim
        ? 'discrepancy_flagged'
        : taxMatches || cardStrong
          ? 'lender_verified'
          : 'partial_reconciliation';

    const parts: string[] = [];
    if (taxGross !== null && taxVariancePct !== null) {
      parts.push(
        `Tax Return Gross (${taxGross.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}) is ${Math.abs(taxVariancePct).toFixed(1)}% ${taxVariancePct >= 0 ? 'below' : 'above'} claimed P&L`
      );
    }
    if (cardDeposits !== null && cardShareOfGrossPct !== null) {
      parts.push(
        `Card/App settlements (${cardDeposits.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}) prove ${cardShareOfGrossPct.toFixed(0)}% of gross revenue directly via bank deposits`
      );
    }

    taxCardTieOut = {
      taxReturnGrossAnnual: taxGross,
      cardProcessorAnnualDeposits: cardDeposits,
      taxVariancePct,
      cardShareOfGrossPct,
      status,
      summary: `${parts.join(' · ')}.`,
    };
  }

  // Confidence band widens if revenue is unverified or unverified utility ratio is below tariff floor;
  // automatically tightens to ±8% when direct water-meter CCF physics OR tax/card tie-out proves the books.
  const provenByPhysicsOrTax =
    waterPhysicsAudit?.status === 'verified_match' || taxCardTieOut?.status === 'lender_verified';
  const physicsOrTaxDiscrepancy =
    waterPhysicsAudit?.status === 'overstated_revenue_risk' ||
    taxCardTieOut?.status === 'discrepancy_flagged';
  const lowUtilitySpreadPenalty =
    triggersLowUtilityHaircut && !provenByPhysicsOrTax ? 4 : 0;
  const baseSpread = provenByPhysicsOrTax
    ? 8
    : input.revenueVerification === 'utility_card_verified'
      ? 8
      : input.revenueVerification === 'hybrid_partial'
        ? 12
        : 20;
  const confidenceSpreadPct = Math.min(
    24,
    baseSpread + lowUtilitySpreadPenalty + (physicsOrTaxDiscrepancy ? 4 : 0)
  );

  const spreadFraction = confidenceSpreadPct / 100;
  const businessValueLow = Math.max(0, roundToThousand(businessValueTarget * (1 - spreadFraction)));
  const businessValueHigh = roundToThousand(businessValueTarget * (1 + spreadFraction));
  const asIsLow = Math.max(0, roundToThousand(asIsTarget * (1 - spreadFraction)));
  const asIsHigh = roundToThousand(asIsTarget * (1 + spreadFraction));

  return {
    sdeBreakdown: {
      sellerReportedSde: Math.round(sellerSde),
      verifiedAddBacksAnnual: Math.round(verifiedAddBacksAnnual),
      ownerLaborHourlyWage,
      ownerLaborBillableHoursPerWeek,
      ownerLaborReplacementDeduction,
      maintenanceCapexReserve6Pct,
      repairsAlreadyInPnl,
      normalizedSde,
      normalizedSdeMarginPct: Number(normalizedSdeMarginPct.toFixed(1)),
    },
    equationAudit: {
      recastSde: normalizedSde,
      baseMultiple: BOV_BASE_SDE_MULTIPLE,
      rawUncappedMultiple,
      finalMultiple: impliedMultiple,
      rentCap310Applied,
      grossEnterpriseValue,
      capExHaircut: retoolCapexDeduction,
      fleetRemainingLifePct,
      realEstateValue,
      realEstateNoiUsed: Math.round(effectiveReNoi),
      realEstateCapRateUsed: Number(reCapRate.toFixed(2)),
      defensibleBov: asIsTarget,
    },
    rentToRevenuePct: Number(rentToRevenuePct.toFixed(1)),
    utilityToRevenuePct: Number(utilityToRevenuePct.toFixed(1)),
    payrollToRevenuePct: Number(payrollToRevenuePct.toFixed(1)),
    estimatedMachineCount,
    impliedMultiple,
    rentCap310Applied,
    modifiers,
    retoolCapexDeduction,
    fleetRemainingLifePct,
    businessValueTarget,
    realEstateValue,
    asIsTarget,
    asIsLow,
    asIsHigh,
    businessValueLow,
    businessValueHigh,
    confidenceSpreadPct,
    cleanbiGrade: effectiveCleanbiGrade,
    cleanbiScore: effectiveCleanbiScore,
    renterDensityPercent: effectiveRenterPct,
    medianHouseholdIncome: effectiveMedianIncome,
    locationLabel: effectiveLocationLabel,
    fleetDepreciationAudit,
    metroCalibrationLabel: metroCal?.metroName ?? (metroCal ? `${metroCal.stateName} Statewide` : null),
    metroWaterTariffPerCcfUsd: waterTariff.ratePerCcfUsd,
    waterPhysicsAudit,
    taxCardTieOut,
  };
}

/**
 * Computes HUD-Powered Vend-Price, WDF (115 lbs/shift break-even), and 10+ Yr Lease Extension Upside.
 */
function buildHudUpsideSimulator(
  input: BovValuationInput,
  core: CoreValuationMath,
  enrichment?: BovEnrichmentResponse | null
): BovUpsideSimulator {
  const hudLive = Boolean(enrichment?.signals.catchment.hudLive && enrichment.signals.catchment.hudTwoBrFmr);
  const stateCal = getStateMarketCalibration(enrichment?.state || enrichment?.formattedAddress || input.locationQuery);
  const hudTwoBrFmrUsed =
    enrichment?.signals.catchment.hudTwoBrFmr ??
    stateCal?.hud2BrFmrBaseline ??
    (core.medianHouseholdIncome >= 75_000
      ? 2_050
      : core.medianHouseholdIncome >= 55_000
        ? 1_580
        : 1_240);
  const hudOneBrFmrUsed = enrichment?.signals.catchment.hudOneBrFmr ?? null;

  // 1. Base Washer Vend-Price Optimization (+$0.50 to +$1.00/turn calibrated to local HUD FMR)
  const recommendedVendLiftPerTurn =
    hudTwoBrFmrUsed >= 1_950 || core.medianHouseholdIncome >= 78_000
      ? 1.0
      : hudTwoBrFmrUsed >= 1_400 || core.medianHouseholdIncome >= 56_000
        ? 0.75
        : 0.5;
  const estimatedWasherCount = Math.max(14, Math.round(core.estimatedMachineCount * 0.52));
  // Conservative 3.4 turns/washer/day applied to 65% of mid/large washer fleet (30-80lb)
  const affectedWashers = Math.max(8, Math.round(estimatedWasherCount * 0.65));
  const annualTurns = affectedWashers * 3.4 * 365;
  const vendAnnualSdeLift = roundToHundred(annualTurns * recommendedVendLiftPerTurn * 0.88);
  const vendExitPriceLift = roundToThousand(vendAnnualSdeLift * core.impliedMultiple);

  // 2. Adding / Scaling Wash-Dry-Fold (Modeled at 115 lbs/shift break-even, scaled to store footprint)
  const wdfRecommendedPricePerLb =
    hudTwoBrFmrUsed >= 1_950 ? 2.15 : hudTwoBrFmrUsed >= 1_450 ? 1.9 : 1.75;
  const wdfDemandTier = enrichment?.signals.catchment.wdfDemandTier ?? (core.medianHouseholdIncome >= 60_000 ? 'High' : 'Moderate');
  const storeFootprintScale = clamp(core.estimatedMachineCount / 48, 0.55, 1.15);
  const rawWdfTarget =
    wdfDemandTier === 'High' ? 195 : wdfDemandTier === 'Moderate' ? 170 : 150;
  const wdfTargetLbsPerShift = Math.max(
    WDF_BREAK_EVEN_LBS_PER_SHIFT + 20,
    Math.round(WDF_BREAK_EVEN_LBS_PER_SHIFT + (rawWdfTarget - WDF_BREAK_EVEN_LBS_PER_SHIFT) * storeFootprintScale)
  );
  const netProfitableLbsPerShift = Math.max(20, wdfTargetLbsPerShift - WDF_BREAK_EVEN_LBS_PER_SHIFT);
  // Contribution margin on lbs above 115-lb break-even shift labor (~52% of price/lb across 312 operating days/yr)
  const wdfContributionPerLb = Number((wdfRecommendedPricePerLb * 0.52).toFixed(2));
  const wdfAnnualSdeLift = roundToHundred(netProfitableLbsPerShift * wdfContributionPerLb * 312);
  const wdfExitPriceLift = roundToThousand(wdfAnnualSdeLift * core.impliedMultiple);

  // 3. Extending Remaining Lease Options to 10+ Years (eliminating the -0.65x non-SBA haircut)
  const needsLeaseExtension =
    input.dealStructure === 'business_only' &&
    (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10');
  let leaseExitPriceLift = 0;
  if (needsLeaseExtension) {
    const extendedSim = runCoreValuationMath({ ...input, leaseTermBand: '10_15' }, enrichment);
    leaseExitPriceLift = Math.max(
      roundToThousand(core.sdeBreakdown.normalizedSde * 0.65),
      roundToThousand(extendedSim.asIsTarget - core.asIsTarget)
    );
  }

  const levers: BovHudUpsideLever[] = [
    {
      id: 'vend_optimization',
      label: `Washer Vend Optimization (+$${recommendedVendLiftPerTurn.toFixed(2)}/turn)`,
      subtitle: `Calibrated to ${hudLive ? 'live' : 'metro'} HUD 2BR FMR ($${hudTwoBrFmrUsed.toLocaleString()}/mo) across ${affectedWashers} mid/large washers`,
      annualSdeLiftUsd: vendAnnualSdeLift,
      exitPriceLiftUsd: vendExitPriceLift,
      estimatedCostUsd: 600,
      appliedByDefault: true,
      applicable: true,
      metricsNote: `${affectedWashers} washers × 3.4 TPD × +$${recommendedVendLiftPerTurn.toFixed(2)} (88% SDE flow-through)`,
    },
    {
      id: 'wdf_scale',
      label: `Scale Wash-Dry-Fold (${wdfTargetLbsPerShift} lbs/shift @ $${wdfRecommendedPricePerLb.toFixed(2)}/lb)`,
      subtitle: `Modeled at ${WDF_BREAK_EVEN_LBS_PER_SHIFT} lbs/shift break-even (+${netProfitableLbsPerShift} profitable lbs/shift × 312 days)`,
      annualSdeLiftUsd: wdfAnnualSdeLift,
      exitPriceLiftUsd: wdfExitPriceLift,
      estimatedCostUsd: 4_500,
      appliedByDefault: true,
      applicable: true,
      metricsNote: `${WDF_BREAK_EVEN_LBS_PER_SHIFT} lbs/shift break-even · $${wdfContributionPerLb.toFixed(2)}/lb net margin above threshold`,
    },
    {
      id: 'lease_extension',
      label: needsLeaseExtension
        ? 'Extend Lease Options to 10+ Years (Eliminate −0.65x Non-SBA Haircut)'
        : 'Lease Already SBA 10+ Yr Compliant (No Haircut Active)',
      subtitle: needsLeaseExtension
        ? 'Unlocks SBA 7(a) 10-year buyer pool and removes cash-only multiple compression'
        : input.dealStructure === 'business_and_real_estate'
          ? 'Fee-simple real estate qualifies for 25-year SBA 7(a)/504 financing'
          : 'Current 10+ year lease already satisfies SBA SOP 50 10 8.1 term matching',
      annualSdeLiftUsd: 0,
      exitPriceLiftUsd: leaseExitPriceLift,
      estimatedCostUsd: needsLeaseExtension ? 2_500 : 0,
      appliedByDefault: needsLeaseExtension,
      applicable: needsLeaseExtension,
      metricsNote: needsLeaseExtension
        ? 'Eliminates -0.65x non-SBA cash-buyer discount at closing'
        : 'SBA term requirement already satisfied',
    },
  ];

  const defaultActive = levers.filter((l) => l.appliedByDefault && l.applicable);
  return {
    hudTwoBrFmrUsed,
    hudOneBrFmrUsed,
    hudDataLive: hudLive,
    recommendedVendLiftPerTurn,
    estimatedWasherCount,
    wdfBreakEvenLbsPerShift: WDF_BREAK_EVEN_LBS_PER_SHIFT,
    wdfRecommendedPricePerLb,
    wdfTargetLbsPerShift,
    levers,
    totalAnnualSdeLiftUsd: defaultActive.reduce((s, l) => s + l.annualSdeLiftUsd, 0),
    totalExitPriceLiftUsd: defaultActive.reduce((s, l) => s + l.exitPriceLiftUsd, 0),
  };
}

export function evaluateBovValuation(
  input: BovValuationInput,
  enrichment?: BovEnrichmentResponse | null
): BovValuationResult {
  const core = runCoreValuationMath(input, enrichment);
  const utilityBenchmarkTier =
    enrichment?.signals.utilitySolar.tariffTier ?? deriveUtilityBenchmarkTier(input.locationQuery);

  // 4. Exact Blended SBA 7(a) Amortization & Max Supportable Loan at 1.25x DSCR
  const includesRealEstate = input.dealStructure === 'business_and_real_estate';
  const sbaRatePct = SBA_7A_DEFAULT_RATE_PCT; // WSJ Prime 7.25% + 3.00% SBA max spread (> $350k) = 10.25%
  const sbaAmortizationAudit = calculateBlendedSba7aAmortization({
    totalProjectCost: core.asIsTarget,
    realEstateValue: includesRealEstate ? core.realEstateValue : 0,
    equityInjectionPct: 10,
    annualRatePct: sbaRatePct,
    financeGuarantyFee: true,
    feeWaiverEligible: input.sbaRuralFeeWaiver === true,
  });
  const sbaAmortMonths = sbaAmortizationAudit.amortizationMonths;
  const sbaTermYears = sbaAmortizationAudit.amortizationYears;

  const totalDebtCoverageCashFlow =
    core.sdeBreakdown.normalizedSde +
    (includesRealEstate ? Math.max(0, core.equationAudit.realEstateNoiUsed) : 0);

  const maxAnnualDebtService = totalDebtCoverageCashFlow / 1.25;
  const maxSbaSupportableLoan = roundToThousand(
    calculateMaxSbaLoanPrincipalByMonths(
      maxAnnualDebtService,
      sbaRatePct,
      sbaAmortMonths,
      true,
      input.sbaRuralFeeWaiver === true
    )
  );
  // Assuming standard SBA 7(a) 10% buyer equity injection (90% LTV)
  const maxSbaSupportablePurchasePrice = roundToThousand(maxSbaSupportableLoan / 0.9);

  const estimatedMonthlyDebtAtTarget = sbaAmortizationAudit.monthlyPaymentUsd;
  const targetAnnualDebt = sbaAmortizationAudit.annualDebtServiceUsd;
  const dscrAtTargetPrice =
    targetAnnualDebt > 0 ? Number((totalDebtCoverageCashFlow / targetAnnualDebt).toFixed(2)) : 0;

  // SBA Bankability Score (0–100) & Status
  let bankabilityScore = 88;
  if (!includesRealEstate && input.leaseTermBand === 'under_7') bankabilityScore -= 42;
  else if (!includesRealEstate && input.leaseTermBand === '7_10') bankabilityScore -= 24;
  if (!includesRealEstate && core.rentToRevenuePct > 25) bankabilityScore -= 16;
  if (input.revenueVerification === 'unverified_cash') bankabilityScore -= 24;
  else if (input.revenueVerification === 'hybrid_partial') bankabilityScore -= 6;
  const evalUtilityThresholds = deriveUtilityAuditThresholds(utilityBenchmarkTier);
  const lowUtilThreshold = evalUtilityThresholds.lowFloorPct;
  const leakUtilThreshold = evalUtilityThresholds.leakCeilingPct;
  if (core.utilityToRevenuePct > leakUtilThreshold) {
    bankabilityScore -= 10;
  }
  if (
    input.annualUtilities > 0 &&
    core.utilityToRevenuePct < lowUtilThreshold &&
    input.revenueVerification !== 'utility_card_verified'
  ) {
    bankabilityScore -= 10;
  }
  if (dscrAtTargetPrice < 1.25) bankabilityScore -= 15;
  if (
    input.revenueVerification === 'utility_card_verified' &&
    (includesRealEstate || input.leaseTermBand === '10_15' || input.leaseTermBand === '15_plus')
  ) {
    bankabilityScore += 8;
  }
  if (core.waterPhysicsAudit?.status === 'verified_match') {
    bankabilityScore += 6;
  } else if (core.waterPhysicsAudit?.status === 'overstated_revenue_risk') {
    bankabilityScore -= 10;
  }
  if (core.taxCardTieOut?.status === 'lender_verified') {
    bankabilityScore += 6;
  } else if (core.taxCardTieOut?.status === 'discrepancy_flagged') {
    bankabilityScore -= 12;
  }
  const sbaBankabilityScore = Math.round(clamp(bankabilityScore, 15, 98));

  const hardNonBankable =
    (!includesRealEstate && input.leaseTermBand === 'under_7') ||
    input.revenueVerification === 'unverified_cash' ||
    core.sdeBreakdown.normalizedSde <= 0;

  const sbaBankabilityStatus: BovValuationResult['sbaBankabilityStatus'] = hardNonBankable
    ? 'Non-Bankable As-Is'
    : sbaBankabilityScore >= 75 && dscrAtTargetPrice >= 1.25
      ? 'SBA 7(a) Bankable'
      : 'Conditional (Fixes Needed)';

  const sbaBankabilityHeadline =
    sbaBankabilityStatus === 'SBA 7(a) Bankable'
      ? `Clears 1.25x DSCR (${dscrAtTargetPrice.toFixed(2)}x) with SBA 7(a) ${sbaTermYears}-yr buyer financing up to ${maxSbaSupportablePurchasePrice.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}.`
      : sbaBankabilityStatus === 'Conditional (Fixes Needed)'
        ? `Financing is achievable with targeted pre-listing fixes—SBA lenders will flag lease, occupancy, or books verification first.`
        : !includesRealEstate && input.leaseTermBand === 'under_7'
          ? 'Sub-7-year lease fails SBA SOP 50 10 8.1 term matching—extend lease to 10+ yrs before listing to unlock financed buyers.'
          : 'Unverified cash revenue blocks SBA 7(a) underwriting—reconcile water bills & card telemetry before going to market.';

  // 5. Institutional Alerts
  const alerts: BovAlertItem[] = [];
  if (!includesRealEstate && (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10')) {
    alerts.push({
      id: 'alert_lease',
      severity: input.leaseTermBand === 'under_7' ? 'danger' : 'warning',
      title:
        input.leaseTermBand === 'under_7'
          ? 'SBA Lease-Term Deal Killer (<7 Yrs Remaining)'
          : 'Non-SBA Short Lease Penalty (7–10 Yrs · −0.65x)',
      detail:
        'SBA 7(a) lenders require guaranteed lease + options matching the 10-year loan term. Extending to 10+ yrs expands your buyer pool from ~18% all-cash to ~82% SBA-eligible.',
    });
  }
  if (!includesRealEstate && core.rentToRevenuePct > 25) {
    alerts.push({
      id: 'alert_rent',
      severity: 'danger',
      title: `Rent-to-Revenue Trap (${core.rentToRevenuePct.toFixed(1)}% > 25% · 3.10x Cap)`,
      detail:
        'The Laundromat Doctrine caps multiples at 3.10x when occupancy exceeds 25% of gross. Grow WDF/vend revenue or negotiate NNN relief before listing.',
    });
  }
  if (core.utilityToRevenuePct > leakUtilThreshold) {
    alerts.push({
      id: 'alert_utility',
      severity: 'danger',
      title: `Utility Leak / Underpricing Alert (${core.utilityToRevenuePct.toFixed(1)}% > ${leakUtilThreshold}%)`,
      detail: `Utilities exceeding ${leakUtilThreshold}% of gross in a ${utilityBenchmarkTier.toLowerCase()} market signal stuck dump valves, toilet/pipe leaks, or vend prices lagging local NREL commercial tariffs.`,
    });
  } else if (
    input.annualUtilities > 0 &&
    core.utilityToRevenuePct < lowUtilThreshold &&
    input.revenueVerification !== 'utility_card_verified'
  ) {
    alerts.push({
      id: 'alert_utility_low',
      severity: 'warning',
      title: `Unverified Cash Confidence Haircut (${core.utilityToRevenuePct.toFixed(1)}% < ${lowUtilThreshold}% · −0.25x)`,
      detail: `Utilities under ${lowUtilThreshold}% of gross on unverified books trigger an automatic -0.25x confidence haircut unless water is landlord-paid—attach 24 months of municipal water bills to protect your multiple.`,
    });
  }
  if (input.revenueVerification === 'unverified_cash') {
    alerts.push({
      id: 'alert_unverified',
      severity: 'warning',
      title: `Unverified Cash Widens Confidence Band (±${core.confidenceSpreadPct}%)`,
      detail:
        'Without utility-bill TPD reconciliation or card telemetry, buyers price in a 15%–25% cash haircut during due diligence.',
    });
  }
  if (core.retoolCapexDeduction > 0) {
    alerts.push({
      id: 'alert_retool',
      severity: 'warning',
      title: `24-Mo Equipment CapEx Haircut (−${core.retoolCapexDeduction.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })})`,
      detail: `Estimated ${core.fleetRemainingLifePct}% remaining fleet life triggers buyer replacement CapEx deductions unless staged maintenance logs are documented.`,
    });
  }

  // 6. Custom 90-to-180 Day Pre-Listing Exit Strategy Generator
  interface CandidateAction {
    id: string;
    timeframe: string;
    title: string;
    weakSpotDetected: string;
    actionPlan: string;
    estimatedCost: number;
    patchedInput: Partial<BovValuationInput>;
  }

  const candidates: CandidateAction[] = [];

  if (!includesRealEstate && (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10')) {
    candidates.push({
      id: 'extend_lease',
      timeframe: 'Days 1–45',
      title: 'Secure 10+ Year Lease Option Extension Before Listing',
      weakSpotDetected: `Current lease (${input.leaseTermBand === 'under_7' ? '<7 yrs' : '7–10 yrs'}) triggers the −0.65x non-SBA cash-buyer haircut.`,
      actionPlan:
        'Use the Grand Stage Exits Landlord Assignment & Option Script to add two 5-year exercisable options—lifting buyer reach from ~18% all-cash to ~82% SBA-eligible.',
      estimatedCost: 2_500,
      patchedInput: { leaseTermBand: '10_15' },
    });
  }

  if (input.revenueVerification !== 'utility_card_verified') {
    candidates.push({
      id: 'verify_telemetry_utilities',
      timeframe: 'Days 15–75',
      title: 'Deploy Card/Hybrid Readers & Build 12-Month Water-Bill TPD Dossier',
      weakSpotDetected:
        input.revenueVerification === 'unverified_cash'
          ? 'Unverified cash reporting restricts SBA underwriting and widens buyer bid discounts.'
          : 'Partial verification still leaves room for buyer diligence retrades on coin drops.',
      actionPlan:
        'Install Nayax/PayRange hybrid readers on high-turn 40–80lb washers and compile a 12-month metered water-gallon-to-revenue reconciliation packet so SBA lenders underwrite 100% of cash flow.',
      estimatedCost: input.revenueVerification === 'unverified_cash' ? 14_500 : 6_500,
      patchedInput: { revenueVerification: 'utility_card_verified' },
    });
  }

  if (core.utilityToRevenuePct > 24) {
    const targetUtilities = Math.round(input.annualGrossRevenue * 0.21);
    const annualUtilitySavings = Math.max(4_000, Math.round((input.annualUtilities - targetUtilities) * 0.7));
    candidates.push({
      id: 'utility_vend_audit',
      timeframe: 'Days 1–60',
      title: 'Fix Dump-Valve Leaks & Re-Index Large-Washer Vend Prices',
      weakSpotDetected: `Utilities at ${core.utilityToRevenuePct.toFixed(1)}% of gross erode Recast SDE and signal underpriced vends or leaking valves.`,
      actionPlan:
        'Audit drain valves, hot-water recirculation, and lint ducts, then lift 40lb–80lb washer vends by $0.50–$0.75—flowing directly to bottom-line SDE at a 3.5x–4.5x exit multiple.',
      estimatedCost: 3_200,
      patchedInput: {
        annualUtilities: Math.max(0, input.annualUtilities - Math.round(annualUtilitySavings * 0.5)),
        annualGrossRevenue: Math.round(input.annualGrossRevenue + Math.round(annualUtilitySavings * 0.5)),
        sellerReportedSde: Math.round(input.sellerReportedSde + annualUtilitySavings),
      },
    });
  }

  if (input.ownerInvolvement === 'owner_operator' || input.ownerWeeklyHours > 20) {
    candidates.push({
      id: 'systemize_absentee',
      timeframe: 'Days 30–120',
      title: 'Systemize Attendant SOPs & Cut Owner Floor Time Below 15 Hrs/Wk',
      weakSpotDetected: `Owner working ${Math.round(input.ownerWeeklyHours)} hrs/wk incurs a $${core.sdeBreakdown.ownerLaborReplacementDeduction.toLocaleString()}/yr excess labor recast deduction.`,
      actionPlan:
        'Document opening/closing checklists, remote camera/door locks, and preventative maintenance logs so buyers inherit a semi-absentee asset rather than a full-time job.',
      estimatedCost: 2_800,
      patchedInput: {
        ownerInvolvement: 'semi_absentee',
        ownerWeeklyHours: 8,
      },
    });
  }

  if (input.equipmentAgeBand === '10_14' || input.equipmentAgeBand === '15_plus' || input.highSpeed200GMixPct < 35) {
    candidates.push({
      id: 'targeted_dryer_retool',
      timeframe: 'Days 45–150',
      title: 'Eliminate Down Machines & Upgrade Anchor High-Extract Washers',
      weakSpotDetected: `Aging fleet (${input.equipmentAgeBand.replace('_', '–').replace('plus', '+')} yrs · ~${core.fleetRemainingLifePct}% life) triggers a $${core.retoolCapexDeduction.toLocaleString()} CapEx haircut.`,
      actionPlan:
        'Repair every out-of-order sign, replace worn dryer igniters/belts, and swap 4–6 obsolete top-loaders for 200G high-extract fronts to show rising trailing-90-day TPD.',
      estimatedCost: input.equipmentAgeBand === '15_plus' ? 28_000 : 12_000,
      patchedInput: {
        equipmentAgeBand: input.equipmentAgeBand === '15_plus' ? '10_14' : '5_9',
        highSpeed200GMixPct: Math.max(50, input.highSpeed200GMixPct + 20),
      },
    });
  }

  if (!includesRealEstate && core.rentToRevenuePct > 21) {
    const wdfGrossLift = Math.round(input.annualGrossRevenue * 0.12);
    const wdfSdeLift = Math.round(wdfGrossLift * 0.35);
    candidates.push({
      id: 'wdf_margin_lift',
      timeframe: 'Days 30–150',
      title: 'Scale Wash-Dry-Fold Above 115 lbs/Shift to Dilute Rent Ratio',
      weakSpotDetected: `Rent at ${core.rentToRevenuePct.toFixed(1)}% of gross compresses buyer DSCR${core.rentCap310Applied ? ' and triggers the 3.10x Doctrine cap' : ''}.`,
      actionPlan:
        'Add attended drop-off WDF ($1.75–$2.15/lb, 115 lbs/shift break-even) and commercial accounts to expand gross 10%–15% on the same footprint, pulling occupancy under 20%.',
      estimatedCost: 4_500,
      patchedInput: {
        annualGrossRevenue: input.annualGrossRevenue + wdfGrossLift,
        sellerReportedSde: input.sellerReportedSde + wdfSdeLift,
      },
    });
  }

  const solarOffsetUsd = enrichment?.signals.utilitySolar.solarOffsetAnnualUsd ?? null;
  if (solarOffsetUsd && solarOffsetUsd >= 5_000) {
    const solarKw = enrichment?.signals.utilitySolar.solarPotentialKw ?? 25;
    candidates.push({
      id: 'solar_utility_offset',
      timeframe: 'Days 30–120',
      title: `Package ${solarKw} kW Roof Solar Offset (+$${Math.round(solarOffsetUsd / 1000)}k/yr Utility Margin)`,
      weakSpotDetected: `Google Solar roof telemetry confirms ${solarKw} kW solar potential against ${enrichment?.signals.utilitySolar.electricCentsPerKwh.toFixed(1)}¢/kWh commercial tariffs.`,
      actionPlan:
        'Attach a turnkey commercial solar / ITC quote (30% federal tax credit) or execute installation on owned real estate to drop electric overhead and expand buyer SDE.',
      estimatedCost: includesRealEstate ? 28_000 : 1_500,
      patchedInput: {
        annualUtilities: Math.max(0, input.annualUtilities - Math.round(solarOffsetUsd * 0.65)),
        sellerReportedSde: input.sellerReportedSde + Math.round(solarOffsetUsd * 0.65),
      },
    });
  }

  // Always guarantee at least 3 high-value exit preparation actions even for A-grade stores
  if (candidates.length < 3) {
    candidates.push({
      id: 'cleanbi_lender_package',
      timeframe: 'Days 1–30',
      title: 'Assemble Lender-Ready BOV, CLEANBI™ Dossier & Tax-Return Bridge',
      weakSpotDetected: 'Unpackaged financials let buyers control the negotiation narrative and drag closing.',
      actionPlan:
        'Pair 3 years of Schedule C/1120S tax returns with utility logs, equipment serial list, and a Grand Stage Exits confidential marketing book to create competitive buyer bids.',
      estimatedCost: 1_500,
      patchedInput: {
        revenueVerification: 'utility_card_verified',
        ownerInvolvement:
          input.ownerInvolvement === 'owner_operator' ? 'semi_absentee' : 'true_absentee',
        ownerWeeklyHours: Math.min(input.ownerWeeklyHours, 4),
      },
    });
  }
  if (candidates.length < 3) {
    const vendLift = Math.round(input.annualGrossRevenue * 0.06);
    candidates.push({
      id: 'vend_pricing_optimization',
      timeframe: 'Days 30–90',
      title: 'Re-Index Large-Capacity Vend Pricing to Local HUD FMR Ceiling',
      weakSpotDetected: 'Most established stores underprice 60lb–80lb machines by $0.50–$1.00 versus local rent capacity.',
      actionPlan:
        'Benchmark 1.5-mile competitor vend cards against ZIP HUD Fair Market Rent and lift top-tier machine cycles before going to market—every $1,000/mo in pure vend lift adds $40k–$50k in exit value.',
      estimatedCost: 500,
      patchedInput: {
        annualGrossRevenue: input.annualGrossRevenue + vendLift,
        sellerReportedSde: input.sellerReportedSde + Math.round(vendLift * 0.85),
      },
    });
  }

  // Evaluate standalone equity lift for each candidate, sort descending, pick top 3
  const scoredCandidates = candidates.map((cand) => {
    const simulated = runCoreValuationMath({ ...input, ...cand.patchedInput }, enrichment);
    const lift = Math.max(6_000, roundToThousand(simulated.asIsTarget - core.asIsTarget));
    return {
      ...cand,
      estimatedEquityLift: lift,
      netEquityGain: Math.max(0, lift - cand.estimatedCost),
    };
  });

  scoredCandidates.sort((a, b) => b.netEquityGain - a.netEquityGain);
  const top3 = scoredCandidates.slice(0, 3);

  // Compute combined Exit-Optimized Value applying all Top 3 fixes together
  let optimizedInput: BovValuationInput = { ...input };
  for (const step of top3) {
    optimizedInput = { ...optimizedInput, ...step.patchedInput };
  }
  const optimizedCore = runCoreValuationMath(optimizedInput, enrichment);
  const exitOptimizedTarget = Math.max(core.asIsTarget, optimizedCore.asIsTarget);
  const exitOptimizedLow = Math.max(core.asIsLow, optimizedCore.asIsLow);
  const exitOptimizedHigh = Math.max(core.asIsHigh, optimizedCore.asIsHigh);
  const totalEquityUplift = Math.max(0, exitOptimizedTarget - core.asIsTarget);

  // 7. Buyer-Pool & SBA 7(a) Financing Reach Meter (As-Is vs. Exit-Optimized)
  const optimizedDebtCoverageCashFlow =
    optimizedCore.sdeBreakdown.normalizedSde +
    (includesRealEstate ? Math.max(0, optimizedCore.equationAudit.realEstateNoiUsed) : 0);
  const optimizedAmort = resolveBlendedSbaAmortizationMonths(
    optimizedCore.asIsTarget,
    includesRealEstate ? optimizedCore.realEstateValue : 0
  );
  const exitOptimizedMaxSbaLoan = Math.max(
    maxSbaSupportableLoan,
    roundToThousand(
      calculateMaxSbaLoanPrincipalByMonths(
        optimizedDebtCoverageCashFlow / 1.25,
        sbaRatePct,
        optimizedAmort.months,
        true,
        input.sbaRuralFeeWaiver === true
      )
    )
  );
  const exitOptimizedMaxSbaPurchasePrice = roundToThousand(exitOptimizedMaxSbaLoan / 0.9);

  let asIsBuyerPoolPct = 82;
  let asIsPoolLabel = 'Full SBA 7(a) + Cash Buyer Pool';
  if (!includesRealEstate && input.leaseTermBand === 'under_7') {
    asIsBuyerPoolPct = 18;
    asIsPoolLabel = 'All-Cash Buyers Only (Lease <7 Yrs Blocks SBA)';
  } else if (!includesRealEstate && input.leaseTermBand === '7_10') {
    asIsBuyerPoolPct = 24;
    asIsPoolLabel = 'All-Cash & Heavy-Equity Pool (Lease <10 Yrs)';
  } else if (input.revenueVerification === 'unverified_cash') {
    asIsBuyerPoolPct = 22;
    asIsPoolLabel = 'Cash-Heavy Buyers Only (Unverified Books)';
  } else if (!includesRealEstate && core.rentToRevenuePct > 25) {
    asIsBuyerPoolPct = 46;
    asIsPoolLabel = 'Conditional SBA Pool (Rent >25% Ceiling)';
  } else if (dscrAtTargetPrice < 1.25 || input.revenueVerification === 'hybrid_partial') {
    asIsBuyerPoolPct = 66;
    asIsPoolLabel = 'Selective SBA + Operator Pool';
  } else if (includesRealEstate) {
    asIsBuyerPoolPct = 88;
    asIsPoolLabel = 'SBA 7(a)/504 25-Yr + Institutional Pool';
  }

  const exitOptimizedBuyerPoolPct = includesRealEstate ? 92 : 84;
  const exitOptimizedPoolLabel = includesRealEstate
    ? 'Full 25-Yr SBA 7(a)/504 + Cash Buyer Pool'
    : 'Full 10-Yr SBA 7(a) + Multi-Store Operator Pool';
  const buyerPoolGainPct = Math.max(0, exitOptimizedBuyerPoolPct - asIsBuyerPoolPct);

  const primaryUnlockNote =
    !includesRealEstate && (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10')
      ? `Securing 10+ yr lease options expands active financed buyers from ~${asIsBuyerPoolPct}% (all-cash) to ~${exitOptimizedBuyerPoolPct}% (SBA 7(a) eligible).`
      : input.revenueVerification !== 'utility_card_verified'
        ? `Attaching card telemetry + 24-month water-bill verification expands lender-backed buyer reach from ~${asIsBuyerPoolPct}% to ~${exitOptimizedBuyerPoolPct}%.`
        : `Store clears core SBA 7(a) underwriting—packaging lender-ready books maximizes competitive multi-bid tension (${exitOptimizedBuyerPoolPct}% reach).`;

  const buyerPoolReach: BovBuyerPoolReach = {
    asIsBuyerPoolPct,
    exitOptimizedBuyerPoolPct,
    asIsPoolLabel,
    exitOptimizedPoolLabel,
    asIsMaxSbaLoan: maxSbaSupportableLoan,
    exitOptimizedMaxSbaLoan,
    asIsMaxSbaPurchasePrice: maxSbaSupportablePurchasePrice,
    exitOptimizedMaxSbaPurchasePrice,
    sbaTermYears,
    sbaRatePct,
    buyerPoolGainPct,
    primaryUnlockNote,
  };

  // 8. HUD-Powered Vend-Price, WDF & Lease Upside Simulator
  const upsideSimulator = buildHudUpsideSimulator(input, core, enrichment);

  const deterministicRoadmap: BovExitActionStep[] = top3.map((step, index) => ({
    id: step.id,
    priority: (index + 1) as 1 | 2 | 3,
    timeframe: step.timeframe,
    title: step.title,
    weakSpotDetected: step.weakSpotDetected,
    actionPlan: step.actionPlan,
    estimatedCost: step.estimatedCost,
    estimatedEquityLift: step.estimatedEquityLift,
    netEquityGain: step.netEquityGain,
  }));

  // Prefer live Gemini store-specific Pre-Listing Value-Add Moves when returned by the 10-API pipeline
  const exitRoadmap: BovExitActionStep[] =
    enrichment?.aiPreListingMoves && enrichment.aiPreListingMoves.length > 0
      ? enrichment.aiPreListingMoves.slice(0, 3).map((m, idx) => ({
          id: `gemini_move_${idx + 1}`,
          priority: (idx + 1) as 1 | 2 | 3,
          timeframe: m.timeframe,
          title: m.title,
          weakSpotDetected: m.dataSources.join(' · '),
          actionPlan: m.rationale,
          estimatedCost: m.estimatedCost,
          estimatedEquityLift: m.estimatedEquityLift,
          netEquityGain: Math.max(0, m.estimatedEquityLift - m.estimatedCost),
        }))
      : deterministicRoadmap;

  return {
    locationLabel: core.locationLabel,
    cleanbiGrade: core.cleanbiGrade,
    cleanbiScore: core.cleanbiScore,
    renterDensityPercent: core.renterDensityPercent,
    medianHouseholdIncome: core.medianHouseholdIncome,
    utilityBenchmarkTier,
    dealStructure: input.dealStructure,
    sdeBreakdown: core.sdeBreakdown,
    equationAudit: core.equationAudit,
    rentToRevenuePct: core.rentToRevenuePct,
    utilityToRevenuePct: core.utilityToRevenuePct,
    payrollToRevenuePct: core.payrollToRevenuePct,
    estimatedMachineCount: core.estimatedMachineCount,
    baseMultiple: BOV_BASE_SDE_MULTIPLE,
    impliedMultiple: core.impliedMultiple,
    rentCap310Applied: core.rentCap310Applied,
    modifiers: core.modifiers,
    retoolCapexDeduction: core.retoolCapexDeduction,
    fleetRemainingLifePct: core.fleetRemainingLifePct,
    businessValueLow: core.businessValueLow,
    businessValueTarget: core.businessValueTarget,
    businessValueHigh: core.businessValueHigh,
    realEstateValue: core.realEstateValue,
    asIsLow: core.asIsLow,
    asIsTarget: core.asIsTarget,
    asIsHigh: core.asIsHigh,
    confidenceSpreadPct: core.confidenceSpreadPct,
    sbaTermYears,
    sbaRatePct,
    maxSbaSupportableLoan,
    maxSbaSupportablePurchasePrice,
    estimatedMonthlyDebtAtTarget,
    dscrAtTargetPrice,
    sbaBankabilityScore,
    sbaBankabilityStatus,
    sbaBankabilityHeadline,
    buyerPoolReach,
    upsideSimulator,
    alerts,
    exitOptimizedMultiple: optimizedCore.impliedMultiple,
    exitOptimizedLow,
    exitOptimizedTarget,
    exitOptimizedHigh,
    totalEquityUplift,
    exitRoadmap,
    fleetDepreciationAudit: core.fleetDepreciationAudit,
    sbaAmortizationAudit,
    metroCalibrationLabel: core.metroCalibrationLabel,
    metroWaterTariffPerCcfUsd: core.metroWaterTariffPerCcfUsd,
    waterPhysicsAudit: core.waterPhysicsAudit,
    taxCardTieOut: core.taxCardTieOut,
  };
}
