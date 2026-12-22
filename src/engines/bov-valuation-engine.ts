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
export type BovUnderwritingMode =
  | 'business_only'
  | 'business_and_building_clean_exit'
  | 'buyer_underwriting';
export type BovLeaseTermBand = 'under_7' | '7_10' | '10_15' | '15_plus';
export type BovEquipmentAgeBand = '0_4' | '5_9' | '10_14' | '15_plus';
export type BovOwnerInvolvement = 'true_absentee' | 'semi_absentee' | 'owner_operator';
export type BovRevenueVerification =
  | 'utility_card_verified'
  | 'hybrid_partial'
  | 'unverified_cash';

export type BovSdeRentBasis = 'after_rent' | 'before_rent';

export interface BovOptionalAuditInputs {
  waterSewerBillMonthly?: number | null;
  waterGallonsMonthly?: number | null;
  pnlProvided?: boolean;
  attendedWeeklyHours?: number | null;
  machineAuditProvided?: boolean;
  machineSerialsProvided?: boolean;
  vendTurnsPerDay?: number | null;
  wdfAnnualRevenue?: number | null;
  leaseOptionsSummary?: string;
  nnnAnnual?: number | null;
  buildingAgeYears?: number | null;
  roofHvacNotes?: string;
  lotParkingNotes?: string;
  debtPayoffUsd?: number | null;
  sellerFinancingNotes?: string;
  photosCount?: number | null;
}

export interface BovValuationInput {
  locationQuery: string;
  dealStructure: BovDealStructure;
  /** Explicit 3-mode underwriting selector stamped on every screen, PDF, Excel, CSV, and LOI */
  underwritingMode?: BovUnderwritingMode;
  realEstateNoiAnnual: number;
  realEstateCapRatePct: number;
  /** Optional direct building appraisal/value override in Clean Exit mode (prevents estimating building value) */
  buildingAppraisedValue?: number | null;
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
  /**
   * Explicitly marks whether the current inputs are a pre-loaded example store.
   * Changing the address away from an example MUST clear financials and set this to false.
   */
  isExample?: boolean;
  /** Human-readable label for example stores (e.g. "Dallas Metro Example") */
  exampleLabel?: string;
  /**
   * False immediately after entering a new real address until the operator enters/confirms
   * required store numbers for that address.
   */
  financialsConfirmed?: boolean;
  /** Tracks whether the user explicitly entered/confirmed lease years/options (OPTIONAL for basic analysis) */
  leaseTermConfirmed?: boolean;
  /**
   * Clarifies whether `sellerReportedSde` is already net of rent ('after_rent') or pre-rent
   * ('before_rent', common when owner owns the building). Prevents double-counting Business + Building.
   */
  sdeRentBasis?: BovSdeRentBasis;
  /**
   * Explicit fair market annual rent / NNN NOI used to recast Business-Only SDE separately
   * from building value in Business + Building mode.
   */
  marketRentAnnual?: number;
  /** Required ONLY in Buyer Underwriting mode (never invented or defaulted) */
  buyerAskingPrice?: number | null;
  /** Optional seller minimum / floor price in Clean Exit mode (e.g., $1,000,000) */
  sellerMinimumPrice?: number | null;
  /** Optional Clean Exit flag indicating seller requires all-cash/bank close with zero seller carry */
  noSellerFinancing?: boolean;
  /** Optional diligence inputs shown as empty red/amber optional boxes — missing = "Not provided" */
  optionalAuditInputs?: BovOptionalAuditInputs;
}

export function resolveBovUnderwritingMode(
  input: Pick<BovValuationInput, 'underwritingMode' | 'dealStructure'>
): BovUnderwritingMode {
  if (input.underwritingMode) return input.underwritingMode;
  return input.dealStructure === 'business_and_real_estate'
    ? 'business_and_building_clean_exit'
    : 'business_only';
}

export function formatBovUnderwritingModeLabel(mode: BovUnderwritingMode): string {
  switch (mode) {
    case 'business_and_building_clean_exit':
      return 'Business + Building Clean Exit';
    case 'buyer_underwriting':
      return 'Buyer Underwriting';
    case 'business_only':
    default:
      return 'Business-Only (Leased)';
  }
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
  sdeRentBasis: BovSdeRentBasis;
  imputedMarketRentDeduction: number;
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
  fixImpactCapApplied: boolean;
  fixImpactCapMaxUsd: number;
  fixImpactAssumptions: string[];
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

export interface BovValuationReadiness {
  ready: boolean;
  isExample: boolean;
  exampleLabel: string | null;
  missingFields: Array<
    | 'address'
    | 'annualGrossRevenue'
    | 'sellerReportedSde'
    | 'annualRent'
    | 'leaseTermBand'
    | 'realEstateNoiAnnual'
    | 'buyerAskingPrice'
  >;
  headline: string;
  detail: string;
}

export interface BovConfidenceUsedItem {
  label: string;
  value: string;
  source: string;
  date: string;
}

export interface BovConfidenceStrengthenItem {
  id:
    | 'water_bills'
    | 'pnl_tax'
    | 'lease_building_docs'
    | 'machine_audit'
    | 'card_app_revenue'
    | 'utilities_payroll_hours'
    | 'vend_wdf_debt_photos';
  label: string;
  impactPct: number;
  plainEnglishWhy: string;
  provided: boolean;
}

export interface BovExplainableConfidence {
  scorePct: number;
  tierLabel: 'Low' | 'Medium' | 'High';
  plainEnglishSummary: string;
  whatWeUsed: BovConfidenceUsedItem[];
  whatWouldMakeThisStronger: BovConfidenceStrengthenItem[];
}

export interface BovInputSanityCheck {
  id:
    | 'rent_burden_high'
    | 'rent_burden_watch'
    | 'sde_margin_high'
    | 'sde_margin_low'
    | 'rent_plus_sde_exceeds_gross'
    | 'rent_to_sde_high'
    | 'before_rent_recast_applied'
    | 'business_plus_building_recast';
  severity: 'danger' | 'warning' | 'info';
  title: string;
  metricLabel: string;
  detail: string;
  actionHint?: string;
}

export interface BovCanonicalMarketSnapshot {
  address: string;
  cleanbiScore: number;
  cleanbiGrade: FreeLetterGrade;
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  competitorsWithin1_5Miles: number | null;
  competitorsWithin1Mile: number | null;
  competitorsWithin3Miles: number | null;
  competitorsWithin5Miles: number | null;
  multipleBandLow: number;
  multipleBandHigh: number;
  multipleBandLabel: string;
  impliedMultiple: number;
  liveProvidersCount: number;
  totalProvidersChecked: number;
  dataTimestampIso: string;
  dataConfidenceLabel: 'High (Live Triangulated)' | 'Partial Live Sources' | 'State Benchmark Only';
  sourceCoverageNote: string;
  sourceDisagreementNote: string | null;
}

export interface BovSideBySideComparison {
  businessOnly: {
    recastSdeAfterRent: number;
    annualRentUsed: number;
    rentPctOfGross: number;
    impliedMultiple: number;
    rentCap310Applied: boolean;
    businessValueLow: number;
    businessValueTarget: number;
    businessValueHigh: number;
    maxSbaPurchasePrice: number;
    dscrAtTarget: number;
    leaseAssumptionLabel: string;
    caveat: string;
  };
  businessAndBuilding: {
    operatingSdeAfterMarketRent: number;
    marketRentNoiAnnual: number;
    capRatePct: number;
    businessMultiple: number;
    businessComponentValue: number;
    realEstateComponentValue: number;
    combinedLowValue: number;
    combinedTargetValue: number;
    combinedHighValue: number;
    combinedDebtCoverageCashFlow: number;
    maxSbaPurchasePrice: number;
    dscrAtTarget: number;
    doubleCountPreventedNote: string;
    appraisalCaveat: string;
  };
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
  /** Explicit example-store flag so example outputs are always clearly labeled EXAMPLE */
  isExample: boolean;
  exampleLabel: string | null;
  /** False when a real address is missing store financials — gates all valuation/SBA/fix/LOI numbers */
  valuationReady: boolean;
  readiness: BovValuationReadiness;
  /** Input sanity warnings (rent % of gross, SDE margin, rent/SDE conflicts, before-rent recasting) */
  inputSanityChecks: BovInputSanityCheck[];
  /** True when user should explicitly confirm whether entered SDE is after rent vs. before rent */
  requiresRentBasisChoice: boolean;
  /** Single canonical market snapshot shared by calculator, briefing, LOI, PDF, Excel, CSV, email, share link, and Deal Simulator */
  canonicalMarket: BovCanonicalMarketSnapshot;
  /** Side-by-side Business-Only vs. Business+Building comparison preventing rent/NOI double-counting */
  sideBySideComparison: BovSideBySideComparison | null;
  /** True when combined pre-listing fix impact was capped to a defensible % of Recast SDE / As-Is business value */
  fixImpactCapApplied: boolean;
  fixImpactCapMaxUsd: number;
  fixImpactAssumptions: string[];
  /** Active 3-mode underwriting mode & display label */
  underwritingMode: BovUnderwritingMode;
  underwritingModeLabel: string;
  /** Exact 100-pt explainable confidence breakdown ("What we used" + "What would make this stronger") */
  explainableConfidence: BovExplainableConfidence;
  /** Explicit water audit status string ("Not provided — verification owed" when no metered water entered) */
  waterAuditStatusLabel: string;
  /** Echoes explicit user-entered buyer asking price, seller minimum, and no-seller-financing flag */
  buyerAskingPrice: number | null;
  sellerMinimumPrice: number | null;
  noSellerFinancing: boolean;
}

export const EXAMPLE_BOV_ADDRESSES = [
  '2100 ross ave, dallas, tx 75201',
  '1920 s congress ave, austin, tx 78704',
  '6400 w sunset blvd, los angeles, ca 90028',
] as const;

export function normalizeBovAddressKey(address: string | null | undefined): string {
  return String(address ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function isKnownExampleAddress(address: string | null | undefined): boolean {
  const key = normalizeBovAddressKey(address);
  return EXAMPLE_BOV_ADDRESSES.some((exampleAddr) => key === exampleAddr || key.startsWith(exampleAddr));
}

export function isExampleBovInput(input: Partial<BovValuationInput> | null | undefined): boolean {
  if (!input) return false;
  if (input.isExample === false) return false;
  if (input.isExample === true) {
    return isKnownExampleAddress(input.locationQuery) || Boolean(input.exampleLabel);
  }
  return false;
}

export const DEFAULT_BOV_VALUATION_INPUT: BovValuationInput = {
  locationQuery: '2100 Ross Ave, Dallas, TX 75201',
  dealStructure: 'business_only',
  underwritingMode: 'business_only',
  realEstateNoiAnnual: 78_000,
  realEstateCapRatePct: 7.5,
  buildingAppraisedValue: null,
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
  isExample: true,
  exampleLabel: 'EXAMPLE — Dallas Metro Sample Store',
  financialsConfirmed: true,
  leaseTermConfirmed: true,
  sdeRentBasis: 'after_rent',
  marketRentAnnual: 68_400,
  buyerAskingPrice: null,
  sellerMinimumPrice: null,
  noSellerFinancing: false,
  optionalAuditInputs: {
    machineAuditProvided: true,
  },
};

/**
 * Creates a strictly clean, blank financial input whenever the operator switches to a real address.
 * Never carries example gross, SDE, rent, lease term, fleet, owner hours, water, or verification into a real store.
 */
export function createBlankBovInputForAddress(
  address: string,
  overrides?: Partial<BovValuationInput>
): BovValuationInput {
  const resolvedMode =
    overrides?.underwritingMode ??
    (overrides?.dealStructure === 'business_and_real_estate'
      ? 'business_and_building_clean_exit'
      : 'business_only');
  const resolvedStructure: BovDealStructure =
    overrides?.dealStructure ??
    (resolvedMode === 'business_and_building_clean_exit'
      ? 'business_and_real_estate'
      : 'business_only');
  return {
    locationQuery: address.trim(),
    dealStructure: resolvedStructure,
    underwritingMode: resolvedMode,
    realEstateNoiAnnual: 0,
    realEstateCapRatePct: 7.5,
    buildingAppraisedValue: null,
    annualGrossRevenue: 0,
    sellerReportedSde: 0,
    verifiedAddBacksAnnual: 0,
    annualRent: 0,
    annualUtilities: 0,
    attendantPayrollAnnual: 0,
    ownerWeeklyHours: 0,
    leaseTermBand: '10_15',
    equipmentAgeBand: '5_9',
    highSpeed200GMixPct: 0,
    ownerInvolvement: 'semi_absentee',
    revenueVerification: 'hybrid_partial',
    totalMachines: undefined,
    repairsAlreadyInPnl: true,
    monthlyWaterCcf: null,
    averageWashVendUsd: null,
    taxReturnGrossAnnual: null,
    cardProcessorAnnualDeposits: null,
    sbaRuralFeeWaiver: false,
    isExample: false,
    exampleLabel: undefined,
    financialsConfirmed: false,
    leaseTermConfirmed: false,
    sdeRentBasis: 'after_rent',
    marketRentAnnual: 0,
    buyerAskingPrice: null,
    sellerMinimumPrice: null,
    noSellerFinancing: false,
    optionalAuditInputs: {},
    ...overrides,
  };
}

export function evaluateBovReadiness(input: BovValuationInput): BovValuationReadiness {
  const exampleActive = Boolean(
    input.isExample === true &&
      (isKnownExampleAddress(input.locationQuery) ||
        (Boolean(input.exampleLabel) && input.locationQuery.trim().length > 0))
  );
  if (exampleActive) {
    const rawLabel = input.exampleLabel || 'Example Store';
    const normalizedExampleLabel = rawLabel.toUpperCase().includes('EXAMPLE')
      ? rawLabel.replace(/example/i, 'EXAMPLE')
      : `EXAMPLE — ${rawLabel}`;
    return {
      ready: true,
      isExample: true,
      exampleLabel: normalizedExampleLabel,
      missingFields: [],
      headline: `EXAMPLE STORE — ${rawLabel}`,
      detail: 'Sample numbers are loaded for illustration only. Enter your own store address to clear example financials and value your store.',
    };
  }

  const mode = resolveBovUnderwritingMode(input);
  const isBuildingMode =
    mode === 'business_and_building_clean_exit' || input.dealStructure === 'business_and_real_estate';

  const missingFields: BovValuationReadiness['missingFields'] = [];
  if (input.locationQuery.trim().length < 3) missingFields.push('address');
  if (!(Number.isFinite(input.annualGrossRevenue) && input.annualGrossRevenue > 0)) {
    missingFields.push('annualGrossRevenue');
  }
  if (!(Number.isFinite(input.sellerReportedSde) && input.sellerReportedSde > 0)) {
    missingFields.push('sellerReportedSde');
  }
  if (!isBuildingMode) {
    if (!(Number.isFinite(input.annualRent) && input.annualRent > 0)) {
      missingFields.push('annualRent');
    }
  } else {
    const hasBuildingInput =
      (Number.isFinite(input.realEstateNoiAnnual) && input.realEstateNoiAnnual > 0) ||
      (Number.isFinite(input.marketRentAnnual ?? 0) && (input.marketRentAnnual ?? 0) > 0) ||
      (Number.isFinite(input.buildingAppraisedValue ?? 0) && (input.buildingAppraisedValue ?? 0) > 0) ||
      (Number.isFinite(input.annualRent) && input.annualRent > 0);
    if (!hasBuildingInput) {
      missingFields.push('realEstateNoiAnnual');
    }
  }

  if (mode === 'buyer_underwriting') {
    if (!(typeof input.buyerAskingPrice === 'number' && Number.isFinite(input.buyerAskingPrice) && input.buyerAskingPrice > 0)) {
      missingFields.push('buyerAskingPrice');
    }
  }

  const ready = missingFields.length === 0 && input.financialsConfirmed !== false;
  if (ready) {
    return {
      ready: true,
      isExample: false,
      exampleLabel: null,
      missingFields: [],
      headline: 'Store Financials Confirmed',
      detail: 'Valuation, SBA financing limit, DSCR, fixes, and LOI math are calculated strictly from this store’s entered numbers. Optional verification boxes raise confidence when added.',
    };
  }

  return {
    ready: false,
    isExample: false,
    exampleLabel: null,
    missingFields,
    headline: "Enter this store's numbers to value it",
    detail:
      mode === 'buyer_underwriting'
        ? 'Local market intelligence (CLEANBI grade & rivals) is loaded. Enter gross revenue, SDE (+ before/after rent), rent, and the seller asking price to unlock buyer underwriting.'
        : isBuildingMode
          ? 'Local market intelligence (CLEANBI grade & rivals) is loaded. Enter gross revenue, SDE (+ before/after rent), and building NNN NOI, market rent, or appraised value to value Business + Building without double-counting.'
          : 'Local market intelligence (CLEANBI grade & rivals) is loaded for this address. Enter annual gross revenue, SDE (+ before/after rent), and monthly/annual rent to run basic valuation. Optional diligence boxes can be added anytime to raise confidence.',
  };
}

export function evaluateBovInputSanityChecks(
  input: BovValuationInput,
  resolvedMarketRentNoi?: number
): { checks: BovInputSanityCheck[]; requiresRentBasisChoice: boolean } {
  const checks: BovInputSanityCheck[] = [];
  let requiresRentBasisChoice = false;

  const gross = Math.max(0, Number.isFinite(input.annualGrossRevenue) ? input.annualGrossRevenue : 0);
  const rawSde = Math.max(0, Number.isFinite(input.sellerReportedSde) ? input.sellerReportedSde : 0);
  const rent =
    input.dealStructure === 'business_and_real_estate'
      ? Math.max(
          0,
          resolvedMarketRentNoi ??
            (input.marketRentAnnual && input.marketRentAnnual > 0
              ? input.marketRentAnnual
              : input.realEstateNoiAnnual > 0
                ? input.realEstateNoiAnnual
                : input.annualRent)
        )
      : Math.max(0, Number.isFinite(input.annualRent) ? input.annualRent : 0);

  if (gross <= 0 || rawSde <= 0) {
    return { checks, requiresRentBasisChoice: false };
  }

  const rentBasis: BovSdeRentBasis = input.sdeRentBasis ?? 'after_rent';
  const rentPct = (rent / gross) * 100;
  const effectiveAfterRentSde =
    rentBasis === 'before_rent' ? Math.max(0, rawSde - rent) : rawSde;
  const rawSdeMarginPct = (rawSde / gross) * 100;
  const afterRentSdeMarginPct = (effectiveAfterRentSde / gross) * 100;
  const monthlyRent = Math.round(rent / 12);

  // 1. Rent % of Gross warning / danger flag
  if (input.dealStructure === 'business_only' && rent > 0) {
    if (rentPct > 25) {
      checks.push({
        id: 'rent_burden_high',
        severity: 'danger',
        title: `High Rent Burden (${rentPct.toFixed(1)}% of Gross)`,
        metricLabel: `${rentPct.toFixed(1)}% Rent / Gross`,
        detail:
          rentPct > 27
            ? `$${Math.round(rent).toLocaleString()}/yr ($${monthlyRent.toLocaleString()}/mo) on $${Math.round(gross).toLocaleString()} gross exceeds the 20% Doctrine target and 27% severe rent-trap threshold, enforcing the hard ${BOV_RENT_TRAP_MULTIPLE_CAP.toFixed(2)}x leased cap.`
            : `$${Math.round(rent).toLocaleString()}/yr ($${monthlyRent.toLocaleString()}/mo) on $${Math.round(gross).toLocaleString()} gross exceeds the 20% Doctrine target and 25% buyer/SBA alert threshold. High occupancy compresses multiple & DSCR unless rent is renegotiated or gross rises.`,
        actionHint: 'Verify whether rent includes NNN/CAM/water, or request landlord rent relief / option extension before pricing.',
      });
    } else if (rentPct > 20) {
      checks.push({
        id: 'rent_burden_watch',
        severity: 'warning',
        title: `Elevated Rent Ratio (${rentPct.toFixed(1)}% of Gross)`,
        metricLabel: `${rentPct.toFixed(1)}% Rent / Gross`,
        detail: `$${Math.round(rent).toLocaleString()}/yr ($${monthlyRent.toLocaleString()}/mo) is above the 20% laundromat benchmark. Confirm annual escalations and NNN caps.`,
      });
    }
  }

  // 2. Rent + SDE > Gross conflict (strong indicator SDE was entered BEFORE rent)
  if (rentBasis === 'after_rent' && rent > 0 && rawSde + rent > gross) {
    requiresRentBasisChoice = true;
    checks.push({
      id: 'rent_plus_sde_exceeds_gross',
      severity: 'danger',
      title: 'Rent + SDE Exceeds Gross Revenue — Confirm Before-Rent vs. After-Rent SDE',
      metricLabel: `${(((rawSde + rent) / gross) * 100).toFixed(0)}% Combined`,
      detail: `Entered SDE ($${Math.round(rawSde).toLocaleString()}) + Rent ($${Math.round(rent).toLocaleString()}) = $${Math.round(rawSde + rent).toLocaleString()}, which exceeds $${Math.round(gross).toLocaleString()} gross revenue. If your SDE is BEFORE rent, switch to "SDE is BEFORE rent" so rent is deducted before applying the business multiple.`,
      actionHint: 'Select "SDE is BEFORE rent" or verify annual gross revenue and P&L expenses.',
    });
  }

  // 3. SDE Margin sanity checks
  if (rentBasis === 'after_rent' && rawSdeMarginPct > 55) {
    requiresRentBasisChoice = true;
    checks.push({
      id: 'sde_margin_high',
      severity: 'warning',
      title: `Unusually High SDE Margin (${rawSdeMarginPct.toFixed(1)}% of Gross)`,
      metricLabel: `${rawSdeMarginPct.toFixed(1)}% SDE Margin`,
      detail: `Most leased laundromats operate at 25%–45% SDE margin after rent and utilities. Confirm whether $${Math.round(rawSde).toLocaleString()} is AFTER rent or BEFORE rent (owner-occupied).`,
      actionHint: 'Choose "After Rent" vs. "Before Rent" below to prevent overstating business value.',
    });
  } else if (afterRentSdeMarginPct > 0 && afterRentSdeMarginPct < 15) {
    checks.push({
      id: 'sde_margin_low',
      severity: 'warning',
      title: `Thin Operating SDE Margin (${afterRentSdeMarginPct.toFixed(1)}% of Gross)`,
      metricLabel: `${afterRentSdeMarginPct.toFixed(1)}% SDE Margin`,
      detail: `After-rent SDE ($${Math.round(effectiveAfterRentSde).toLocaleString()}) is under 15% of gross. Check utility leaks, payroll bloat, or heavy rent burden before quoting an SBA price.`,
    });
  }

  // 4. Rent-to-SDE burden check (e.g., $60k rent vs $76.6k SDE = 78.3%)
  if (input.dealStructure === 'business_only' && rent > 0 && effectiveAfterRentSde > 0) {
    const rentToSdePct = (rent / effectiveAfterRentSde) * 100;
    if (rentToSdePct >= 70) {
      checks.push({
        id: 'rent_to_sde_high',
        severity: rentToSdePct >= 100 ? 'danger' : 'warning',
        title: `Heavy Rent-to-SDE Burden (${rentToSdePct.toFixed(0)}% of SDE)`,
        metricLabel: `Rent = ${rentToSdePct.toFixed(0)}% of SDE`,
        detail: `Annual rent ($${Math.round(rent).toLocaleString()}) equals ${rentToSdePct.toFixed(1)}% of after-rent SDE ($${Math.round(effectiveAfterRentSde).toLocaleString()}). Any 10% revenue dip hits operator cash flow sharply.`,
      });
    }
  }

  // 5. Explicit Before-Rent Recast / Business+Building Anti-Double-Count Notice
  if (rentBasis === 'before_rent' && rent > 0) {
    checks.push({
      id: 'before_rent_recast_applied',
      severity: 'info',
      title: 'Before-Rent SDE Recast Applied (No Double-Counting)',
      metricLabel: `−$${Math.round(rent).toLocaleString()} Market Rent`,
      detail: `Deducted $${Math.round(rent).toLocaleString()}/yr market rent from pre-rent cash flow ($${Math.round(rawSde).toLocaleString()}) → $${Math.round(effectiveAfterRentSde).toLocaleString()}/yr operating SDE before applying the business multiple.`,
    });
  }

  if (input.dealStructure === 'business_and_real_estate') {
    requiresRentBasisChoice = true;
    checks.push({
      id: 'business_plus_building_recast',
      severity: 'info',
      title: 'Business + Building Separation Active (Zero Rent Double-Count)',
      metricLabel:
        rentBasis === 'before_rent'
          ? 'Pre-Rent Split Into Biz + RE'
          : 'After-Rent SDE + Separate RE',
      detail:
        rentBasis === 'before_rent'
          ? `Building value capitalizes $${Math.round(rent).toLocaleString()}/yr NNN NOI separately, while the business multiple applies ONLY to the remaining $${Math.round(effectiveAfterRentSde).toLocaleString()}/yr operating SDE after market rent.`
          : `Business multiple applies to your entered after-rent SDE ($${Math.round(effectiveAfterRentSde).toLocaleString()}/yr), and real estate is valued separately on $${Math.round(rent).toLocaleString()}/yr NNN NOI. If your entered SDE did NOT subtract rent, switch to "SDE is BEFORE rent" immediately.`,
    });
  }

  return { checks, requiresRentBasisChoice };
}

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
  const gross = Math.max(0, clamp(input.annualGrossRevenue, 0, 10_000_000));
  const safeGross = Math.max(1, gross);
  const rawSellerSde = clamp(input.sellerReportedSde, 0, Math.max(gross, 10_000_000));
  const verifiedAddBacksAnnual = clamp(input.verifiedAddBacksAnnual ?? 0, 0, safeGross * 0.35);
  const sdeRentBasis: BovSdeRentBasis = input.sdeRentBasis ?? 'after_rent';
  const rawEnteredRent = clamp(input.annualRent, 0, Math.max(gross, 5_000_000));
  const annualRent = input.dealStructure === 'business_and_real_estate' ? 0 : rawEnteredRent;
  const annualUtilities = clamp(input.annualUtilities, 0, Math.max(gross, 5_000_000));
  const attendantPayroll = clamp(input.attendantPayrollAnnual, 0, Math.max(gross, 5_000_000));
  const ownerHours = clamp(input.ownerWeeklyHours, 0, 80);
  const highSpeedPct = clamp(input.highSpeed200GMixPct, 0, 100);
  const reCapRate = clamp(input.realEstateCapRatePct, 5.75, 9.0);

  const locationTrimmed = input.locationQuery.trim();
  const gradeEval = evaluateAddressFreeGrade(locationTrimmed || 'United States');
  const stateCal = getStateMarketCalibration(
    enrichment?.state || enrichment?.formattedAddress || locationTrimmed
  );

  // Merge live silent-enrichment signals when available (ONLY if enrichment belongs to this address or no address override)
  const effectiveRenterPct = enrichment?.signals.catchment.renterPct ?? gradeEval.renterDensityPercent;
  const effectiveMedianIncome =
    enrichment?.signals.catchment.medianHouseholdIncome ?? gradeEval.medianHouseholdIncome;
  const effectiveLocationLabel =
    enrichment?.formattedAddress ||
    (locationTrimmed ? gradeEval.normalizedAddress : 'Enter Store Address');
  const effectiveWalkScore = enrichment?.signals.catchment.walkScore ?? null;
  const effectiveCleanbiScore = enrichment
    ? (enrichment.canonicalCleanbiScore ??
        cleanbiCompositeScore({
          catchment: enrichment.signals.catchment.indexScore,
          rivalPressure: enrichment.signals.rivalPressure.indexScore,
          utilitySolar: enrichment.signals.utilitySolar.indexScore,
          buildingLease: enrichment.signals.buildingLease.indexScore,
        }))
    : gradeEval.score;
  const effectiveCleanbiGrade: FreeLetterGrade = enrichment
    ? (enrichment.canonicalCleanbiGrade ?? cleanbiLetterGrade(effectiveCleanbiScore))
    : gradeEval.grade;

  const isExampleStore = isExampleBovInput(input);
  const opt = input.optionalAuditInputs;
  const hasExplicitMachineCount =
    typeof input.totalMachines === 'number' && Number.isFinite(input.totalMachines) && input.totalMachines >= 10;
  const hasMachineAudit =
    isExampleStore ||
    hasExplicitMachineCount ||
    highSpeedPct > 0 ||
    opt?.machineAuditProvided === true ||
    opt?.machineSerialsProvided === true;

  const estimatedMachineCount = hasExplicitMachineCount
    ? Math.round(clamp(input.totalMachines!, 10, 300))
    : isExampleStore && gross > 0
      ? Math.max(24, Math.min(180, Math.round(gross / 7_500)))
      : 0;

  // Resolve fair market rent / NNN NOI strictly from entered numbers — NEVER invent 16% of gross or footprint NOI
  const resolvedMarketRentForRe =
    input.marketRentAnnual && input.marketRentAnnual > 0
      ? clamp(input.marketRentAnnual, 0, 5_000_000)
      : input.realEstateNoiAnnual > 0
        ? clamp(input.realEstateNoiAnnual, 0, 5_000_000)
        : rawEnteredRent > 0
          ? rawEnteredRent
          : 0;

  // ------------------------------------------------------------------
  // 1. RECAST SDE = Reported Net (Recast After Market Rent if Before-Rent)
  //    + Verified Add-Backs − Excess Owner Labor (>15 hrs/wk)
  //    − 6% Maintenance Reserve ONLY if P&L excludes repairs/parts (avoids double-deduction)
  // ------------------------------------------------------------------
  const imputedMarketRentDeduction =
    sdeRentBasis === 'before_rent'
      ? Math.round(
          input.dealStructure === 'business_and_real_estate'
            ? resolvedMarketRentForRe
            : rawEnteredRent
        )
      : 0;
  const sellerSde = Math.max(0, rawSellerSde - imputedMarketRentDeduction);

  const repairsAlreadyInPnl = input.repairsAlreadyInPnl !== false;
  const ownerLaborHourlyWage = deriveLocalAttendantWage(effectiveLocationLabel, effectiveMedianIncome);
  const ownerLaborBillableHoursPerWeek = Math.max(0, ownerHours - OWNER_LABOR_EXEMPT_HOURS);
  const ownerLaborReplacementDeduction =
    gross > 0
      ? Math.min(
          MAX_OWNER_LABOR_DEDUCTION,
          roundToHundred(ownerLaborBillableHoursPerWeek * 52 * ownerLaborHourlyWage)
        )
      : 0;
  const maintenanceCapexReserve6Pct =
    repairsAlreadyInPnl || gross <= 0 ? 0 : roundToHundred(gross * MAINTENANCE_RESERVE_RATE);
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
    demandDelta = hudPremium ? 0.35 : 0.3;
  } else if (effectiveCleanbiScore >= 70 || (strongRelativeRenterCorridor && effectiveCleanbiScore >= 64)) {
    demandDelta = 0.3;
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
  // +0.30x when nearest 4.0★+ rival is >7 min drive OR nearby rivals average <3.5★ OR <=1 rival
  // 0.00x when unscanned or balanced metro footprint (2–7 rivals)
  // -0.25x when 8+ high-rated rivals saturate within 1.5 miles
  const rivalSignal = enrichment?.signals.rivalPressure ?? null;
  const rivalsWithin15: number | null =
    rivalSignal?.competitorsWithin1_5Miles ?? gradeEval.competitorsWithin1_5Miles ?? null;
  const nearestDriveMin = rivalSignal?.nearestTopRivalDriveMinutes ?? null;
  const avgRivalRating = rivalSignal?.avgRivalRating ?? null;
  let moatDelta = 0;
  let moatLabel = 'Competitive Moat (Balanced Local Footprint)';
  let moatDetail =
    rivalsWithin15 !== null
      ? `${rivalsWithin15} rivals within 1.5 miles; standard neighborhood competitive balance.`
      : 'Live competitor scan pending; neutral until address lookup completes.';

  if (rivalsWithin15 === null) {
    moatDelta = 0;
    moatLabel = 'Competition Not Yet Scanned (Neutral Pending Lookup)';
    moatDetail =
      'No live competitor count for this address yet. Multiple stays neutral rather than guessing rival saturation.';
  } else if (rivalsWithin15 >= 8 && (avgRivalRating === null || avgRivalRating >= 3.7)) {
    moatDelta = -0.25;
    moatLabel = `Heavy Competitive Saturation (${rivalsWithin15} Rivals ≤ 1.5 mi)`;
    moatDetail = `8+ modern rivals within 1.5 miles compress pricing power and buyer exit multiples.`;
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

  // 2c. Lease & Occupancy Security (Optional Lease Years/Options stays neutral when not provided)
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
    const leaseProvided = isExampleStore || input.leaseTermConfirmed !== false;
    let leaseDelta = 0;
    let leaseLabel = 'Lease Term / Options (Not Provided — Neutral)';
    let leaseDetail =
      'Lease years, options, and NNN terms were not provided yet. Add lease proof (+8% confidence) to price SBA 10-year term eligibility.';

    if (leaseProvided) {
      leaseLabel = 'Guaranteed Lease Term (10–15 Yrs · SBA Ready)';
      leaseDetail = '10–15 years satisfies SBA SOP 50 10 8.1 10-year loan term matching requirement.';
      if (input.leaseTermBand === '15_plus') {
        leaseDelta = 0.35;
        leaseLabel = 'Guaranteed Lease Term (15+ Yrs · Institutional)';
        leaseDetail = '15+ years guaranteed control maximizes SBA bankability and multi-store buyer demand.';
      } else if (input.leaseTermBand === '10_15') {
        leaseDelta = 0.15;
      } else if (input.leaseTermBand === '7_10') {
        leaseDelta = -0.65;
        leaseLabel = 'Non-SBA Cash-Buyer Lease Discount (7–10 Yrs)';
        leaseDetail =
          'Under 10 years triggers a hard -0.65x non-SBA cash-buyer haircut until landlord grants an extension.';
      } else {
        leaseDelta = -0.95;
        leaseLabel = 'Severe Non-SBA Lease Trap (<7 Yrs Remaining)';
        leaseDetail =
          'Includes hard -0.65x non-SBA cash-buyer discount plus acute sub-7-yr expiration haircut; cash buyers only.';
      }
    }

    modifiers.push({
      id: 'lease_term',
      label: leaseLabel,
      category: 'lease',
      deltaMultiple: leaseDelta,
      dollarImpact: Math.round(normalizedSde * leaseDelta),
      tone: leaseDelta > 0 ? 'positive' : leaseDelta < 0 ? 'negative' : 'neutral',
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

    if (rentToRevenuePct > 27) {
      modifiers.push({
        id: 'rent_ratio',
        label: `Severe Rent Trap (${rentToRevenuePct.toFixed(1)}% > 27% · Hard 3.10x Cap)`,
        category: 'occupancy',
        deltaMultiple: -0.45,
        dollarImpact: Math.round(normalizedSde * -0.45),
        tone: 'negative',
        detail:
          sellerRentSf && benchmarkRentSf
            ? `Occupancy over 27% (~$${sellerRentSf}/sf vs. ~$${benchmarkRentSf}/sf NNN comp) enforces The Laundromat Doctrine 3.10x B-grade ceiling.`
            : 'Occupancy over 27% of gross enforces The Laundromat Doctrine hard 3.10x multiple ceiling.',
      });
    } else if (rentToRevenuePct > 25) {
      modifiers.push({
        id: 'rent_ratio',
        label: `High Rent Burden Flag (${rentToRevenuePct.toFixed(1)}% > 25%)`,
        category: 'occupancy',
        deltaMultiple: -0.15,
        dollarImpact: Math.round(normalizedSde * -0.15),
        tone: 'negative',
        detail:
          sellerRentSf && benchmarkRentSf
            ? `Occupancy above 25% (~$${sellerRentSf}/sf vs. ~$${benchmarkRentSf}/sf NNN comp) flags high rent burden and compresses buyer multiple.`
            : `Rent at ${rentToRevenuePct.toFixed(1)}% of gross exceeds the 25% SBA/buyer comfort threshold and compresses multiple.`,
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
    } else if (rentToRevenuePct > 0 && rentToRevenuePct <= 20) {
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
        label:
          annualRent > 0
            ? `Moderate Occupancy (${rentToRevenuePct.toFixed(1)}% of Gross)`
            : 'Occupancy Ratio (Rent Not Provided)',
        category: 'occupancy',
        deltaMultiple: 0,
        dollarImpact: 0,
        tone: 'neutral',
        detail:
          annualRent > 0
            ? 'Within 20%–25% watch zone; buyers will audit NNN caps and annual escalation limits.'
            : 'Enter monthly or annual rent to calculate rent burden.',
      });
    }
  }

  // 2d. Utility Audit Rule (50-State + DC NREL/EIA Tariff-Calibrated Guardrails)
  // Missing annualUtilities stays neutral (0.00x) — never invent or reward missing utility bills!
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

  if (annualUtilities <= 0) {
    modifiers.push({
      id: 'utility_ratio',
      label: 'Utilities (Not Provided — Verification Owed)',
      category: 'utilities',
      deltaMultiple: 0,
      dollarImpact: 0,
      tone: 'neutral',
      detail: `12-month utility bills were not provided; multiple stays neutral (no estimate invented).${localTariffNote}`,
    });
  } else if (utilityToRevenuePct > leakUtilityCeilingPct) {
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

  // 2e. Equipment Fleet Age & 200G+ High-Speed Mix (Neutral when machine audit not provided)
  const ageDelta =
    input.equipmentAgeBand === '0_4'
      ? 0.35
      : input.equipmentAgeBand === '5_9'
        ? 0.15
        : input.equipmentAgeBand === '10_14'
          ? -0.25
          : -0.55;
  const speedDelta = highSpeedPct >= 50 ? 0.2 : highSpeedPct >= 25 ? 0.05 : -0.15;
  const combinedEquipDelta = hasMachineAudit ? Number((ageDelta + speedDelta).toFixed(2)) : 0;
  const fleetDepreciationAudit = evaluateAssetWeightedFleetDepreciation({
    totalMachines: hasMachineAudit ? Math.max(10, estimatedMachineCount || 36) : 0,
    averageAgeYears: equipmentAgeBandToYears(input.equipmentAgeBand),
    highSpeed200GMixPct: highSpeedPct,
  });
  const fleetRemainingLifePct = hasMachineAudit
    ? Math.max(
        10,
        fleetDepreciationAudit.assetWeightedRemainingLifePct ||
          estimateFleetRemainingLifePct(input.equipmentAgeBand, highSpeedPct)
      )
    : 0;
  modifiers.push({
    id: 'equipment_fleet',
    label: hasMachineAudit
      ? `Fleet Age (${input.equipmentAgeBand.replace('_', '–').replace('plus', '+')} yrs · ${fleetRemainingLifePct}% asset-weighted life) & ${Math.round(highSpeedPct)}% 200G+`
      : 'Equipment Fleet (Not Provided — Machine Audit Owed)',
    category: 'equipment',
    deltaMultiple: combinedEquipDelta,
    dollarImpact: Math.round(normalizedSde * combinedEquipDelta),
    tone: combinedEquipDelta > 0 ? 'positive' : combinedEquipDelta < 0 ? 'negative' : 'neutral',
    detail: !hasMachineAudit
      ? 'Machine count, age, and serial numbers were not provided; multiple stays neutral and CapEx haircut is not guessed.'
      : input.equipmentAgeBand === '0_4' || input.equipmentAgeBand === '5_9'
        ? `Asset-weighted remaining life (${fleetDepreciationAudit.assetWeightedRemainingLifeYears} yrs across 200G/top-load/dryer/boiler classes) minimizes near-term buyer CapEx.`
        : `Asset-weighted remaining life (${fleetRemainingLifePct}% · ${fleetDepreciationAudit.assetWeightedRemainingLifeYears} yrs) drives $${fleetDepreciationAudit.total24MonthCapExReserveUsd.toLocaleString()} in 24-mo CapEx reserves.`,
  });

  // 2f. Operations & Telemetry (Neutral when optional owner hours & verification proof not provided)
  const opsProvided =
    isExampleStore ||
    ownerHours > 0 ||
    attendantPayroll > 0 ||
    input.revenueVerification !== 'hybrid_partial' ||
    opt?.pnlProvided === true ||
    (typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0) ||
    (typeof input.cardProcessorAnnualDeposits === 'number' && input.cardProcessorAnnualDeposits > 0);

  const isTrueAbsenteeVerified =
    opsProvided &&
    ownerHours < 6 &&
    input.ownerInvolvement === 'true_absentee' &&
    input.revenueVerification === 'utility_card_verified';

  let opsVerifDelta = 0;
  let opsVerifLabel = opsProvided
    ? 'Semi-Absentee / Partial Verification'
    : 'Operations & Verification (Not Provided — Neutral)';
  let opsVerifDetail = opsProvided
    ? 'Manageable owner hours; full card/water reconciliation expands buyer competition.'
    : 'Owner hours, payroll, P&L/tax returns, and card deposits were not provided yet; reflected in lower confidence.';

  if (opsProvided) {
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

  // Apply Clamp [2.40x, 5.25x] AND Hard 3.10x Cap if Rent/Gross > 27% (severe leased rent trap)
  const rawUncappedMultiple = Number(
    (
      BOV_BASE_SDE_MULTIPLE + modifiers.reduce((sum, item) => sum + item.deltaMultiple, 0)
    ).toFixed(2)
  );
  let clampedMultiple = clamp(rawUncappedMultiple, BOV_MIN_MULTIPLE, BOV_MAX_MULTIPLE);
  const rentCap310Applied =
    input.dealStructure === 'business_only' &&
    rentToRevenuePct > 27 &&
    clampedMultiple > BOV_RENT_TRAP_MULTIPLE_CAP;
  if (rentCap310Applied) {
    clampedMultiple = BOV_RENT_TRAP_MULTIPLE_CAP;
  }
  const impliedMultiple = Number(clampedMultiple.toFixed(2));

  // ------------------------------------------------------------------
  // 3. ASSET-WEIGHTED 24-MONTH CAPEX HAIRCUT (Only when machine audit entered & 10+ Yr Fleet)
  // ------------------------------------------------------------------
  const retoolCapexDeduction =
    !hasMachineAudit || input.equipmentAgeBand === '0_4' || input.equipmentAgeBand === '5_9'
      ? 0
      : roundToThousand(fleetDepreciationAudit.total24MonthCapExReserveUsd);

  // ------------------------------------------------------------------
  // 4. REAL ESTATE VALUATION (Explicit Appraisal OR Market NNN NOI ÷ Cap Rate)
  // ------------------------------------------------------------------
  const parcelMarketVal = enrichment?.signals.buildingLease.marketTotalValue ?? null;
  const effectiveReNoi =
    input.realEstateNoiAnnual > 0
      ? clamp(input.realEstateNoiAnnual, 0, 5_000_000)
      : 0;

  const hasExplicitAppraisal =
    typeof input.buildingAppraisedValue === 'number' &&
    Number.isFinite(input.buildingAppraisedValue) &&
    input.buildingAppraisedValue > 0;
  const incomeRealEstateValue =
    input.dealStructure === 'business_and_real_estate' && effectiveReNoi > 0
      ? roundToThousand(effectiveReNoi / (reCapRate / 100))
      : 0;
  const realEstateValue =
    input.dealStructure === 'business_and_real_estate'
      ? hasExplicitAppraisal
        ? roundToThousand(input.buildingAppraisedValue!)
        : parcelMarketVal && parcelMarketVal >= 100_000 && incomeRealEstateValue > 0
          ? roundToThousand(incomeRealEstateValue * 0.75 + parcelMarketVal * 0.25)
          : incomeRealEstateValue
      : 0;

  // ------------------------------------------------------------------
  // 5. EXACT DETERMINISTIC BOV ROLL-UP: (Recast SDE × M_CLEANBI) − CapEx_Haircuts + V_RealEstate
  // ------------------------------------------------------------------
  const grossEnterpriseValue = roundToThousand(normalizedSde * impliedMultiple);
  const assetFloor = hasMachineAudit ? roundToThousand(fleetDepreciationAudit.totalDepreciatedFmvUsd) : 0;
  const businessValueTarget = Math.max(
    normalizedSde > 0 ? assetFloor : 0,
    roundToThousand(grossEnterpriseValue - retoolCapexDeduction)
  );
  const asIsTarget = businessValueTarget + realEstateValue;

  // Direct Water-Meter CCF / Gallons Physics Audit — ONLY when actual metered water entered!
  const effectiveLocationRef =
    enrichment?.formattedAddress || input.locationQuery || enrichment?.state || '';
  const metroCal = getStateMarketCalibration(effectiveLocationRef);
  const waterTariff = getEffectiveWaterSewerRatePerCcf(effectiveLocationRef);
  const washerCountEst = Math.max(10, Math.round((estimatedMachineCount || 30) * 0.52));

  const resolvedMonthlyWaterCcf =
    typeof input.monthlyWaterCcf === 'number' && Number.isFinite(input.monthlyWaterCcf) && input.monthlyWaterCcf > 0
      ? input.monthlyWaterCcf
      : typeof opt?.waterGallonsMonthly === 'number' &&
          Number.isFinite(opt.waterGallonsMonthly) &&
          opt.waterGallonsMonthly > 0
        ? opt.waterGallonsMonthly / 748.052
        : null;

  let waterPhysicsAudit: BovWaterPhysicsAudit | null = null;
  if (resolvedMonthlyWaterCcf !== null && resolvedMonthlyWaterCcf > 0) {
    const monthlyWaterCcf = Number(clamp(resolvedMonthlyWaterCcf, 1, 50_000).toFixed(1));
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
  // Partial live data coverage widens spread slightly when unverified so we never imply false precision
  const partialLiveDataPenalty =
    enrichment &&
    !provenByPhysicsOrTax &&
    input.revenueVerification !== 'utility_card_verified' &&
    enrichment.totalProvidersChecked > 0 &&
    enrichment.liveProvidersCount < Math.ceil(enrichment.totalProvidersChecked * 0.65)
      ? 2
      : 0;
  const confidenceSpreadPct = Math.min(
    24,
    baseSpread + lowUtilitySpreadPenalty + (physicsOrTaxDiscrepancy ? 4 : 0) + partialLiveDataPenalty
  );

  // Lock multiple band and business dollar range together so multipleBand × SDE always matches businessValueLow–High
  const bandSpreadHalf =
    confidenceSpreadPct <= 14
      ? 0.35
      : Math.max(0.35, Number(((impliedMultiple * confidenceSpreadPct) / 100).toFixed(2)));
  const bandLowMult = Number(clamp(impliedMultiple - bandSpreadHalf, BOV_MIN_MULTIPLE, BOV_MAX_MULTIPLE).toFixed(1));
  const bandHighMult = Number(clamp(impliedMultiple + bandSpreadHalf, BOV_MIN_MULTIPLE, BOV_MAX_MULTIPLE).toFixed(1));

  const businessValueLow =
    normalizedSde > 0
      ? Math.max(0, Math.min(businessValueTarget, roundToThousand(normalizedSde * bandLowMult - retoolCapexDeduction)))
      : 0;
  const businessValueHigh =
    normalizedSde > 0
      ? Math.max(businessValueTarget, roundToThousand(normalizedSde * bandHighMult - retoolCapexDeduction))
      : 0;
  const realEstateSpread = Math.round(realEstateValue * 0.05 / 1000) * 1000;
  const asIsLow = Math.max(0, businessValueLow + Math.max(0, realEstateValue - realEstateSpread));
  const asIsHigh = businessValueHigh + realEstateValue + realEstateSpread;

  return {
    sdeBreakdown: {
      sellerReportedSde: Math.round(rawSellerSde),
      sdeRentBasis,
      imputedMarketRentDeduction,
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

  const isExampleStore = isExampleBovInput(input);
  const hasMachineCount = core.estimatedMachineCount > 0;
  const leaseConfirmed = Boolean(input.leaseTermConfirmed) || isExampleStore;
  const hasWdfContext =
    isExampleStore ||
    hasMachineCount ||
    (typeof input.optionalAuditInputs?.wdfAnnualRevenue === 'number' &&
      input.optionalAuditInputs.wdfAnnualRevenue > 0);

  // 1. Base Washer Vend-Price Optimization — ONLY modeled when fleet size is known (never invent washers/TPD!)
  const recommendedVendLiftPerTurn =
    hudTwoBrFmrUsed >= 1_950 || core.medianHouseholdIncome >= 78_000
      ? 1.0
      : hudTwoBrFmrUsed >= 1_400 || core.medianHouseholdIncome >= 56_000
        ? 0.75
        : 0.5;
  const estimatedWasherCount = hasMachineCount
    ? Math.max(8, Math.round(core.estimatedMachineCount * 0.52))
    : 0;
  const affectedWashers = hasMachineCount ? Math.max(6, Math.round(estimatedWasherCount * 0.65)) : 0;
  const annualTurns = hasMachineCount ? affectedWashers * 3.4 * 365 : 0;
  const rawVendAnnualSdeLift = hasMachineCount
    ? roundToHundred(annualTurns * recommendedVendLiftPerTurn * 0.88)
    : 0;

  // 2. Adding / Scaling Wash-Dry-Fold — ONLY modeled when fleet/WDF context is provided (never invent footprint!)
  const wdfRecommendedPricePerLb =
    hudTwoBrFmrUsed >= 1_950 ? 2.15 : hudTwoBrFmrUsed >= 1_450 ? 1.9 : 1.75;
  const wdfDemandTier =
    enrichment?.signals.catchment.wdfDemandTier ??
    (core.medianHouseholdIncome >= 60_000 ? 'High' : 'Moderate');
  const storeFootprintScale = hasWdfContext
    ? clamp(Math.max(20, core.estimatedMachineCount || 32) / 48, 0.45, 1.15)
    : 0;
  const rawWdfTarget =
    wdfDemandTier === 'High' ? 195 : wdfDemandTier === 'Moderate' ? 170 : 150;
  const wdfTargetLbsPerShift = hasWdfContext
    ? Math.max(
        WDF_BREAK_EVEN_LBS_PER_SHIFT + 20,
        Math.round(
          WDF_BREAK_EVEN_LBS_PER_SHIFT + (rawWdfTarget - WDF_BREAK_EVEN_LBS_PER_SHIFT) * storeFootprintScale
        )
      )
    : 0;
  const netProfitableLbsPerShift = hasWdfContext
    ? Math.max(20, wdfTargetLbsPerShift - WDF_BREAK_EVEN_LBS_PER_SHIFT)
    : 0;
  const wdfContributionPerLb = Number((wdfRecommendedPricePerLb * 0.52).toFixed(2));
  const rawWdfAnnualSdeLift = hasWdfContext
    ? roundToHundred(netProfitableLbsPerShift * wdfContributionPerLb * 312)
    : 0;

  // Defensible operational cap: combined vend + WDF annual SDE lift cannot exceed 35% of Recast SDE or 15% of Gross
  const activeSde = core.sdeBreakdown.normalizedSde;
  const activeGross = Math.max(0, input.annualGrossRevenue);
  const maxOperationalSdeLift =
    activeSde > 0 && activeGross > 0
      ? Math.max(8_000, roundToHundred(Math.min(activeSde * 0.35, activeGross * 0.15)))
      : 0;
  const rawCombinedOpSde = rawVendAnnualSdeLift + rawWdfAnnualSdeLift;
  const opCapScale =
    rawCombinedOpSde > maxOperationalSdeLift && rawCombinedOpSde > 0
      ? maxOperationalSdeLift / rawCombinedOpSde
      : 1;
  const vendAnnualSdeLift = roundToHundred(rawVendAnnualSdeLift * opCapScale);
  const wdfAnnualSdeLift = roundToHundred(rawWdfAnnualSdeLift * opCapScale);
  const vendExitPriceLift = roundToThousand(vendAnnualSdeLift * core.impliedMultiple);
  const wdfExitPriceLift = roundToThousand(wdfAnnualSdeLift * core.impliedMultiple);

  // 3. Extending Remaining Lease Options to 10+ Years (ONLY when lease term is confirmed < 10 yrs)
  const needsLeaseExtension =
    input.dealStructure === 'business_only' &&
    leaseConfirmed &&
    (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10');
  let leaseExitPriceLift = 0;
  if (needsLeaseExtension && activeSde > 0) {
    const extendedSim = runCoreValuationMath(
      { ...input, leaseTermBand: '10_15', leaseTermConfirmed: true },
      enrichment
    );
    leaseExitPriceLift = Math.max(
      roundToThousand(activeSde * 0.65),
      roundToThousand(extendedSim.asIsTarget - core.asIsTarget)
    );
  }

  // Cap total combined simulator equity lift to a defensible ceiling relative to As-Is business value
  const maxCombinedEquityLiftUsd =
    core.businessValueTarget > 0
      ? roundToThousand(core.businessValueTarget * (needsLeaseExtension ? 0.55 : 0.4))
      : 0;
  const rawTotalExitLift = vendExitPriceLift + wdfExitPriceLift + leaseExitPriceLift;
  const equityCapApplied = opCapScale < 1 || (maxCombinedEquityLiftUsd > 0 && rawTotalExitLift > maxCombinedEquityLiftUsd);
  const equityScale =
    maxCombinedEquityLiftUsd > 0 && rawTotalExitLift > maxCombinedEquityLiftUsd
      ? maxCombinedEquityLiftUsd / rawTotalExitLift
      : 1;

  const finalVendExitLift = roundToThousand(vendExitPriceLift * equityScale);
  const finalWdfExitLift = roundToThousand(wdfExitPriceLift * equityScale);
  const finalLeaseExitLift = roundToThousand(leaseExitPriceLift * equityScale);

  const levers: BovHudUpsideLever[] = [
    {
      id: 'vend_optimization',
      label: hasMachineCount
        ? `Washer Vend Optimization (+$${recommendedVendLiftPerTurn.toFixed(2)}/turn)`
        : 'Washer Vend Optimization (Machine Audit Not Provided)',
      subtitle: hasMachineCount
        ? `Calibrated to ${hudLive ? 'live' : 'metro'} HUD 2BR FMR ($${hudTwoBrFmrUsed.toLocaleString()}/mo) across ${affectedWashers} mid/large washers`
        : 'Enter machine count & vend prices in Optional Audit Boxes to model vend lift — zero washer turns invented',
      annualSdeLiftUsd: vendAnnualSdeLift,
      exitPriceLiftUsd: finalVendExitLift,
      estimatedCostUsd: hasMachineCount ? 600 : 0,
      appliedByDefault: hasMachineCount,
      applicable: hasMachineCount && activeSde > 0,
      metricsNote: hasMachineCount
        ? `${affectedWashers} washers × 3.4 TPD × +$${recommendedVendLiftPerTurn.toFixed(2)} (88% SDE flow-through${opCapScale < 1 ? '; capped to store scale' : ''})`
        : 'Not provided — enter machine count (+6% confidence) to unlock',
    },
    {
      id: 'wdf_scale',
      label: hasWdfContext
        ? `Scale Wash-Dry-Fold (${wdfTargetLbsPerShift} lbs/shift @ $${wdfRecommendedPricePerLb.toFixed(2)}/lb)`
        : 'Wash-Dry-Fold Expansion (Not Provided)',
      subtitle: hasWdfContext
        ? `Modeled at ${WDF_BREAK_EVEN_LBS_PER_SHIFT} lbs/shift break-even (+${netProfitableLbsPerShift} profitable lbs/shift × 312 days)`
        : 'Enter WDF revenue or store machine count in Optional Audit Boxes to model WDF expansion — zero lift invented',
      annualSdeLiftUsd: wdfAnnualSdeLift,
      exitPriceLiftUsd: finalWdfExitLift,
      estimatedCostUsd: hasWdfContext ? 4_500 : 0,
      appliedByDefault: hasWdfContext,
      applicable: hasWdfContext && activeSde > 0,
      metricsNote: hasWdfContext
        ? `${WDF_BREAK_EVEN_LBS_PER_SHIFT} lbs/shift break-even · $${wdfContributionPerLb.toFixed(2)}/lb net margin above threshold`
        : 'Not provided — enter WDF / fleet details to unlock',
    },
    {
      id: 'lease_extension',
      label: needsLeaseExtension
        ? 'Extend Lease Options to 10+ Years (Eliminate −0.65x Non-SBA Haircut)'
        : input.dealStructure === 'business_and_real_estate'
          ? 'Owner-Occupied Real Estate (No Lease Extension Needed)'
          : !leaseConfirmed
            ? 'Lease Term Remaining (Not Provided — Verification Owed)'
            : 'Lease Already SBA 10+ Yr Compliant (No Haircut Active)',
      subtitle: needsLeaseExtension
        ? 'Unlocks SBA 7(a) 10-year buyer pool and removes cash-only multiple compression'
        : input.dealStructure === 'business_and_real_estate'
          ? 'Fee-simple real estate qualifies for 25-year SBA 7(a)/504 financing (subject to MAI appraisal)'
          : !leaseConfirmed
            ? 'Enter remaining lease years & renewal options in Optional Audit Boxes (+8% confidence) to verify SBA 10-yr eligibility'
            : 'Current 10+ year lease already satisfies SBA SOP 50 10 8.1 term matching',
      annualSdeLiftUsd: 0,
      exitPriceLiftUsd: finalLeaseExitLift,
      estimatedCostUsd: needsLeaseExtension ? 2_500 : 0,
      appliedByDefault: needsLeaseExtension,
      applicable: needsLeaseExtension && activeSde > 0,
      metricsNote: needsLeaseExtension
        ? 'Eliminates -0.65x non-SBA cash-buyer discount at closing'
        : !leaseConfirmed && input.dealStructure === 'business_only'
          ? 'Not provided — verify lease term before assuming SBA 10-yr compliance'
          : 'SBA term requirement already satisfied',
    },
  ];

  const defaultActive = levers.filter((l) => l.appliedByDefault && l.applicable);
  const fixImpactAssumptions = [
    `Calculated strictly from this store's Recast SDE ($${Math.round(activeSde).toLocaleString()}/yr) and Gross ($${Math.round(activeGross).toLocaleString()}/yr).`,
    `Combined operational SDE uplift capped at ≤35% of Recast SDE / ≤15% of Gross ($${maxOperationalSdeLift.toLocaleString()}/yr max).`,
    `Total combined fix equity uplift capped at ≤${needsLeaseExtension ? '55%' : '40%'} of As-Is business value ($${maxCombinedEquityLiftUsd.toLocaleString()} max)${needsLeaseExtension ? ' (includes SBA 10-yr lease-trap unlock)' : ''}.`,
  ];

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
    fixImpactCapApplied: equityCapApplied,
    fixImpactCapMaxUsd: maxCombinedEquityLiftUsd,
    fixImpactAssumptions,
  };
}

export function evaluateExplainableConfidence(
  input: BovValuationInput,
  core: Pick<
    CoreValuationMath,
    | 'locationLabel'
    | 'cleanbiGrade'
    | 'cleanbiScore'
    | 'rentToRevenuePct'
    | 'waterPhysicsAudit'
    | 'taxCardTieOut'
    | 'estimatedMachineCount'
    | 'equationAudit'
  >,
  readiness: BovValuationReadiness,
  enrichment?: BovEnrichmentResponse | null
): BovExplainableConfidence {
  const mode = resolveBovUnderwritingMode(input);
  const modeLabel = formatBovUnderwritingModeLabel(mode);
  const opt = input.optionalAuditInputs ?? {};
  const todayStr = (enrichment?.checkedAt ?? new Date().toISOString()).slice(0, 10);
  const isExampleStore = readiness.isExample;
  const userSource = isExampleStore ? 'EXAMPLE Sample Store' : 'User / Seller Entered';
  const liveSources = enrichment?.liveProvidersCount ?? 0;
  const totalSources = enrichment?.totalProvidersChecked ?? 13;

  const fmtUsd = (val: number) => `$${Math.round(val).toLocaleString('en-US')}`;

  // 1. Exact "What We Used" list — ONLY entered inputs + live telemetry, never invented estimates
  const whatWeUsed: BovConfidenceUsedItem[] = [];
  if (input.locationQuery.trim()) {
    whatWeUsed.push({
      label: 'Store Address & Market Grade',
      value: `${core.locationLabel} · CLEANBI ${core.cleanbiGrade} (${core.cleanbiScore}/100)`,
      source: liveSources > 0 ? `Address + ${liveSources}/${totalSources} Live Sources` : 'Address + State Baseline',
      date: todayStr,
    });
  }
  whatWeUsed.push({
    label: 'Underwriting Mode',
    value: modeLabel,
    source: userSource,
    date: todayStr,
  });
  if (input.annualGrossRevenue > 0) {
    whatWeUsed.push({
      label: 'Annual Gross Revenue',
      value: `${fmtUsd(input.annualGrossRevenue)}/yr`,
      source: userSource,
      date: todayStr,
    });
  }
  if (input.sellerReportedSde > 0) {
    const basisText = (input.sdeRentBasis ?? 'after_rent') === 'before_rent' ? 'Before Rent (Recast)' : 'After Rent';
    whatWeUsed.push({
      label: 'Seller-Reported SDE',
      value: `${fmtUsd(input.sellerReportedSde)}/yr (${basisText})`,
      source: userSource,
      date: todayStr,
    });
  }
  if (mode !== 'business_and_building_clean_exit' && input.annualRent > 0) {
    whatWeUsed.push({
      label: 'Rent / Occupancy',
      value: `${fmtUsd(input.annualRent)}/yr (${fmtUsd(input.annualRent / 12)}/mo · ${core.rentToRevenuePct.toFixed(1)}% of gross)`,
      source: userSource,
      date: todayStr,
    });
  }
  if (mode === 'business_and_building_clean_exit') {
    if (typeof input.buildingAppraisedValue === 'number' && input.buildingAppraisedValue > 0) {
      whatWeUsed.push({
        label: 'Building Value / Appraisal',
        value: fmtUsd(input.buildingAppraisedValue),
        source: userSource,
        date: todayStr,
      });
    } else if (core.equationAudit.realEstateNoiUsed > 0) {
      whatWeUsed.push({
        label: 'Building Market Rent / NNN NOI',
        value: `${fmtUsd(core.equationAudit.realEstateNoiUsed)}/yr @ ${core.equationAudit.realEstateCapRateUsed}% cap`,
        source: userSource,
        date: todayStr,
      });
    }
    if (typeof input.sellerMinimumPrice === 'number' && input.sellerMinimumPrice > 0) {
      whatWeUsed.push({
        label: 'Seller Minimum / Clean-Exit Terms',
        value: `${fmtUsd(input.sellerMinimumPrice)} min${input.noSellerFinancing ? ' · No Seller Financing' : ''}`,
        source: userSource,
        date: todayStr,
      });
    }
  }
  if (mode === 'buyer_underwriting' && typeof input.buyerAskingPrice === 'number' && input.buyerAskingPrice > 0) {
    whatWeUsed.push({
      label: 'Asking Price (Buyer Mode)',
      value: fmtUsd(input.buyerAskingPrice),
      source: userSource,
      date: todayStr,
    });
  }

  // Optional verification checks — exact integer scoring summing to 50 pts (Core = 50 pts -> Total = 100 pts)
  const hasWaterBills =
    core.waterPhysicsAudit !== null ||
    (typeof opt.waterSewerBillMonthly === 'number' && opt.waterSewerBillMonthly > 0) ||
    (typeof opt.waterGallonsMonthly === 'number' && opt.waterGallonsMonthly > 0) ||
    (typeof input.monthlyWaterCcf === 'number' && input.monthlyWaterCcf > 0);
  if (hasWaterBills) {
    whatWeUsed.push({
      label: 'Metered Water / Sewer Bills',
      value: core.waterPhysicsAudit
        ? `${core.waterPhysicsAudit.monthlyWaterCcf} CCF/mo (${core.waterPhysicsAudit.monthlyGallons.toLocaleString()} gal)`
        : `${fmtUsd(opt.waterSewerBillMonthly ?? 0)}/mo billed`,
      source: userSource,
      date: todayStr,
    });
  }

  const hasPnlTax =
    opt.pnlProvided === true ||
    (typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0) ||
    input.revenueVerification === 'utility_card_verified';
  if (hasPnlTax) {
    whatWeUsed.push({
      label: 'P&L / IRS Tax Returns',
      value:
        typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0
          ? `Tax Return Gross ${fmtUsd(input.taxReturnGrossAnnual)}`
          : 'P&L / Tax Verification Confirmed',
      source: userSource,
      date: todayStr,
    });
  }

  const hasLeaseOrBuildingDocs =
    mode === 'business_and_building_clean_exit'
      ? Boolean(
          (typeof opt.buildingAgeYears === 'number' && opt.buildingAgeYears > 0) ||
            (opt.roofHvacNotes && opt.roofHvacNotes.trim().length > 0) ||
            (opt.lotParkingNotes && opt.lotParkingNotes.trim().length > 0) ||
            (typeof input.buildingAppraisedValue === 'number' && input.buildingAppraisedValue > 0)
        )
      : Boolean(
          isExampleStore ||
            input.leaseTermConfirmed === true ||
            (opt.leaseOptionsSummary && opt.leaseOptionsSummary.trim().length > 0) ||
            (typeof opt.nnnAnnual === 'number' && opt.nnnAnnual > 0)
        );
  if (hasLeaseOrBuildingDocs) {
    whatWeUsed.push({
      label: mode === 'business_and_building_clean_exit' ? 'Building Condition / Docs' : 'Lease Years / Options / NNN',
      value:
        mode === 'business_and_building_clean_exit'
          ? [
              opt.buildingAgeYears ? `${opt.buildingAgeYears} yrs old` : null,
              opt.roofHvacNotes?.trim() || null,
              opt.lotParkingNotes?.trim() || null,
              input.buildingAppraisedValue ? `Appraisal ${fmtUsd(input.buildingAppraisedValue)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')
          : `${input.leaseTermBand.replace('_', '–').replace('plus', '+')} yrs${opt.leaseOptionsSummary ? ` · ${opt.leaseOptionsSummary.trim()}` : ''}`,
      source: userSource,
      date: todayStr,
    });
  }

  const hasMachineAudit = Boolean(
    isExampleStore ||
      (typeof input.totalMachines === 'number' && input.totalMachines >= 10) ||
      input.highSpeed200GMixPct > 0 ||
      opt.machineAuditProvided === true ||
      opt.machineSerialsProvided === true
  );
  if (hasMachineAudit) {
    whatWeUsed.push({
      label: 'Equipment Fleet / Machine Audit',
      value: `${core.estimatedMachineCount || input.totalMachines || 'Provided'} machines · ${input.equipmentAgeBand.replace('_', '–').replace('plus', '+')} yrs · ${Math.round(input.highSpeed200GMixPct)}% 200G+`,
      source: userSource,
      date: todayStr,
    });
  }

  const hasCardApp =
    (typeof input.cardProcessorAnnualDeposits === 'number' && input.cardProcessorAnnualDeposits > 0) ||
    input.revenueVerification === 'utility_card_verified';
  if (hasCardApp) {
    whatWeUsed.push({
      label: 'Card / App Processor Revenue',
      value:
        typeof input.cardProcessorAnnualDeposits === 'number' && input.cardProcessorAnnualDeposits > 0
          ? `${fmtUsd(input.cardProcessorAnnualDeposits)}/yr settled`
          : 'Card Telemetry Verified',
      source: userSource,
      date: todayStr,
    });
  }

  const hasUtilitiesPayrollHours =
    input.annualUtilities > 0 ||
    input.attendantPayrollAnnual > 0 ||
    input.ownerWeeklyHours > 0 ||
    (typeof opt.attendedWeeklyHours === 'number' && opt.attendedWeeklyHours > 0);
  if (hasUtilitiesPayrollHours) {
    const parts = [
      input.annualUtilities > 0 ? `Utilities ${fmtUsd(input.annualUtilities)}/yr` : null,
      input.attendantPayrollAnnual > 0 ? `Payroll ${fmtUsd(input.attendantPayrollAnnual)}/yr` : null,
      input.ownerWeeklyHours > 0 ? `Owner ${Math.round(input.ownerWeeklyHours)} hrs/wk` : null,
      opt.attendedWeeklyHours ? `Attended ${opt.attendedWeeklyHours} hrs/wk` : null,
    ].filter(Boolean);
    whatWeUsed.push({
      label: 'Utilities, Payroll & Hours',
      value: parts.join(' · '),
      source: userSource,
      date: todayStr,
    });
  }

  const hasVendWdfDebtPhotos = Boolean(
    (typeof input.averageWashVendUsd === 'number' && input.averageWashVendUsd > 0) ||
      (typeof opt.vendTurnsPerDay === 'number' && opt.vendTurnsPerDay > 0) ||
      (typeof opt.wdfAnnualRevenue === 'number' && opt.wdfAnnualRevenue > 0) ||
      (typeof opt.debtPayoffUsd === 'number' && opt.debtPayoffUsd > 0) ||
      (opt.sellerFinancingNotes && opt.sellerFinancingNotes.trim().length > 0) ||
      (typeof opt.photosCount === 'number' && opt.photosCount > 0)
  );
  if (hasVendWdfDebtPhotos) {
    const parts = [
      input.averageWashVendUsd ? `Avg vend $${input.averageWashVendUsd.toFixed(2)}` : null,
      opt.vendTurnsPerDay ? `${opt.vendTurnsPerDay} TPD` : null,
      opt.wdfAnnualRevenue ? `WDF ${fmtUsd(opt.wdfAnnualRevenue)}/yr` : null,
      opt.debtPayoffUsd ? `Debt payoff ${fmtUsd(opt.debtPayoffUsd)}` : null,
      opt.photosCount ? `${opt.photosCount} photos` : null,
    ].filter(Boolean);
    whatWeUsed.push({
      label: 'Vend, WDF, Debt & Photos',
      value: parts.join(' · ') || 'Provided',
      source: userSource,
      date: todayStr,
    });
  }

  const allOptionalItems: BovConfidenceStrengthenItem[] = [
    {
      id: 'water_bills',
      label: 'Metered water/sewer bills & gallons',
      impactPct: 12,
      plainEnglishWhy: 'Proves real wash turns so buyers and SBA lenders trust reported coin/cash revenue.',
      provided: hasWaterBills,
    },
    {
      id: 'pnl_tax',
      label: 'P&L statements & IRS tax returns',
      impactPct: 10,
      plainEnglishWhy: 'Confirms bottom-line SDE and add-backs directly against filed tax returns.',
      provided: hasPnlTax,
    },
    {
      id: 'lease_building_docs',
      label:
        mode === 'business_and_building_clean_exit'
          ? 'Building age, roof/HVAC, lot/parking & appraisal docs'
          : 'Lease years remaining, renewal options & NNN terms',
      impactPct: 8,
      plainEnglishWhy:
        mode === 'business_and_building_clean_exit'
          ? 'Pins down real-estate CapEx risk and supports an independent MAI appraisal for 25-yr SBA financing.'
          : 'Confirms 10+ year SBA lease eligibility and flags NNN escalations before a buyer retrades.',
      provided: hasLeaseOrBuildingDocs,
    },
    {
      id: 'machine_audit',
      label: 'Machine count, age, high-speed mix & serials',
      impactPct: 6,
      plainEnglishWhy: 'Calculates true remaining fleet life and avoids surprise replacement CapEx deductions.',
      provided: hasMachineAudit,
    },
    {
      id: 'card_app_revenue',
      label: 'Card / app processor deposit statements',
      impactPct: 5,
      plainEnglishWhy: 'Bank-deposited card/app settlements eliminate cash-audit haircuts.',
      provided: hasCardApp,
    },
    {
      id: 'utilities_payroll_hours',
      label: 'Utility bills, payroll, owner & attended hours',
      impactPct: 5,
      plainEnglishWhy: 'Checks for utility leaks and verifies whether replacement labor must be deducted from SDE.',
      provided: hasUtilitiesPayrollHours,
    },
    {
      id: 'vend_wdf_debt_photos',
      label: 'Vend prices/TPD, WDF revenue, debt payoff, terms & photos',
      impactPct: 4,
      plainEnglishWhy: 'Sharpens upside pricing, net-proceeds math, and lender presentation quality.',
      provided: hasVendWdfDebtPhotos,
    },
  ];

  // Exact integer scoring: Core required inputs = 50% (when ready), otherwise proportional (0–15%)
  const corePts = readiness.ready ? 50 : input.locationQuery.trim().length >= 3 ? 15 : 0;
  const optionalPts = allOptionalItems
    .filter((item) => item.provided)
    .reduce((sum, item) => sum + item.impactPct, 0);
  const scorePct = Math.min(100, corePts + optionalPts);
  const tierLabel: BovExplainableConfidence['tierLabel'] =
    scorePct >= 75 ? 'High' : scorePct >= 50 ? 'Medium' : 'Low';

  const missingRanked = allOptionalItems
    .filter((item) => !item.provided)
    .sort((a, b) => b.impactPct - a.impactPct);

  let plainEnglishSummary: string;
  if (!readiness.ready) {
    plainEnglishSummary = `Confidence is ${scorePct}% (${tierLabel}) because we only have the store address so far. Enter annual gross revenue, SDE (+ before/after rent), and ${mode === 'business_and_building_clean_exit' ? 'building NNN NOI or appraisal' : 'rent'}${mode === 'buyer_underwriting' ? ' + asking price' : ''} to unlock a real valuation.`;
  } else if (missingRanked.length === 0) {
    plainEnglishSummary = `Confidence is ${scorePct}% (${tierLabel}) because we have the store address, required financials, and all optional verification records (water bills, P&L/tax returns, lease/building docs, machine audit, card statements, utilities/hours, and store details).`;
  } else {
    const missingNames = missingRanked
      .slice(0, 4)
      .map((m) => m.label.toLowerCase())
      .join(', ');
    const topBoosts = missingRanked
      .slice(0, 4)
      .map((m) => `${m.label.split(',')[0].toLowerCase()} +${m.impactPct}%`)
      .join(', ');
    const coreHaveDesc =
      mode === 'business_and_building_clean_exit'
        ? 'address + seller gross, SDE, and building NOI/value'
        : mode === 'buyer_underwriting'
          ? 'address + gross, SDE, rent, and asking price'
          : 'address + seller gross, SDE, and rent';
    plainEnglishSummary = `Confidence is ${scorePct}% (${tierLabel}) because we have ${coreHaveDesc}, but no ${missingNames}. Add ${topBoosts} to raise confidence.`;
  }

  return {
    scorePct,
    tierLabel,
    plainEnglishSummary,
    whatWeUsed,
    whatWouldMakeThisStronger: missingRanked,
  };
}

function buildCanonicalMarketSnapshot(
  input: BovValuationInput,
  core: CoreValuationMath,
  readiness: BovValuationReadiness,
  enrichment?: BovEnrichmentResponse | null
): BovCanonicalMarketSnapshot {
  const rivalSignal = enrichment?.signals.rivalPressure ?? null;
  const liveProvidersCount = enrichment?.liveProvidersCount ?? 0;
  const totalProvidersChecked = enrichment?.totalProvidersChecked ?? 13;
  const dataTimestampIso = enrichment?.checkedAt ?? new Date().toISOString();

  // Compute one canonical multiple band locked identically to businessValueLow/High across Calculator, Briefing, LOI, PDF, Excel, CSV, Email, Share Link
  const spreadHalf = readiness.ready
    ? core.confidenceSpreadPct <= 14
      ? 0.35
      : Math.max(0.35, Number(((core.impliedMultiple * core.confidenceSpreadPct) / 100).toFixed(2)))
    : 0.35;
  const anchorMultiple = readiness.ready
    ? core.impliedMultiple
    : core.cleanbiScore >= 85
      ? 4.2
      : core.cleanbiScore >= 70
        ? 3.65
        : 2.9;
  const multipleBandLow = Number(clamp(anchorMultiple - spreadHalf, BOV_MIN_MULTIPLE, BOV_MAX_MULTIPLE).toFixed(1));
  const multipleBandHigh = Number(clamp(anchorMultiple + spreadHalf, BOV_MIN_MULTIPLE, BOV_MAX_MULTIPLE).toFixed(1));
  const multipleBandLabel = `${multipleBandLow.toFixed(1)}x–${multipleBandHigh.toFixed(1)}x`;

  const dataConfidenceLabel: BovCanonicalMarketSnapshot['dataConfidenceLabel'] =
    liveProvidersCount >= 9
      ? 'High (Live Triangulated)'
      : liveProvidersCount > 0
        ? 'Partial Live Sources'
        : 'State Benchmark Only';

  const sourceCoverageNote =
    liveProvidersCount >= totalProvidersChecked
      ? `All ${liveProvidersCount} of ${totalProvidersChecked} live market data sources verified.`
      : liveProvidersCount > 0
        ? `${liveProvidersCount} of ${totalProvidersChecked} live sources returned data; remaining factors use state benchmarks (range reflects partial live coverage).`
        : `0 of ${totalProvidersChecked} live sources loaded yet — showing state-average benchmark only until address enrichment completes.`;

  const baseEval = evaluateAddressFreeGrade(input.locationQuery.trim() || 'United States');
  const sourceDisagreementNote =
    enrichment?.sourceDisagreementNote ??
    (enrichment && Math.abs(core.cleanbiScore - baseEval.score) >= 8
      ? `Source spread flagged: Live site telemetry (${core.cleanbiScore}/100) differs from state-average baseline (${baseEval.score}/100); review both before quoting.`
      : null);

  return {
    address: core.locationLabel,
    cleanbiScore: core.cleanbiScore,
    cleanbiGrade: core.cleanbiGrade,
    renterDensityPercent: core.renterDensityPercent,
    medianHouseholdIncome: core.medianHouseholdIncome,
    competitorsWithin1_5Miles: rivalSignal ? rivalSignal.competitorsWithin1_5Miles : null,
    competitorsWithin1Mile: rivalSignal ? rivalSignal.competitorsWithin1Mile : null,
    competitorsWithin3Miles: rivalSignal ? rivalSignal.competitorsWithin3Miles : null,
    competitorsWithin5Miles: rivalSignal ? rivalSignal.competitorsWithin5Miles : null,
    multipleBandLow,
    multipleBandHigh,
    multipleBandLabel,
    impliedMultiple: core.impliedMultiple,
    liveProvidersCount,
    totalProvidersChecked,
    dataTimestampIso,
    dataConfidenceLabel,
    sourceCoverageNote,
    sourceDisagreementNote,
  };
}

function buildSideBySideComparison(
  input: BovValuationInput,
  core: CoreValuationMath,
  enrichment?: BovEnrichmentResponse | null
): BovSideBySideComparison {
  const sbaRatePct = SBA_7A_DEFAULT_RATE_PCT;
  const fallbackMarketRent =
    input.marketRentAnnual && input.marketRentAnnual > 0
      ? input.marketRentAnnual
      : input.realEstateNoiAnnual > 0
        ? input.realEstateNoiAnnual
        : input.annualRent > 0
          ? input.annualRent
          : core.equationAudit.realEstateNoiUsed > 0
            ? core.equationAudit.realEstateNoiUsed
            : 0;

  const bizOnlyInput: BovValuationInput = {
    ...input,
    dealStructure: 'business_only',
    annualRent: input.annualRent > 0 ? input.annualRent : fallbackMarketRent,
    sdeRentBasis: input.sdeRentBasis ?? 'after_rent',
  };
  const bizOnlyCore =
    input.dealStructure === 'business_only' ? core : runCoreValuationMath(bizOnlyInput, enrichment);

  const bizOnlyAmort = calculateBlendedSba7aAmortization({
    totalProjectCost: bizOnlyCore.asIsTarget,
    realEstateValue: 0,
    equityInjectionPct: 10,
    annualRatePct: sbaRatePct,
    financeGuarantyFee: true,
    feeWaiverEligible: input.sbaRuralFeeWaiver === true,
  });
  const bizOnlyMaxLoan = roundToThousand(
    calculateMaxSbaLoanPrincipalByMonths(
      bizOnlyCore.sdeBreakdown.normalizedSde / 1.25,
      sbaRatePct,
      bizOnlyAmort.amortizationMonths,
      true,
      input.sbaRuralFeeWaiver === true
    )
  );
  const bizOnlyDscr =
    bizOnlyAmort.annualDebtServiceUsd > 0
      ? Number((bizOnlyCore.sdeBreakdown.normalizedSde / bizOnlyAmort.annualDebtServiceUsd).toFixed(2))
      : 0;

  // NEVER invent a building value from rent when no building NOI or MAI appraisal was entered!
  const bizReInput: BovValuationInput = {
    ...input,
    dealStructure: 'business_and_real_estate',
    realEstateNoiAnnual: input.realEstateNoiAnnual > 0 ? input.realEstateNoiAnnual : 0,
    marketRentAnnual: input.marketRentAnnual ?? (input.annualRent > 0 ? input.annualRent : 0),
    realEstateCapRatePct: input.realEstateCapRatePct > 0 ? input.realEstateCapRatePct : 7.5,
    sdeRentBasis: input.sdeRentBasis ?? 'after_rent',
  };
  const bizReCore =
    input.dealStructure === 'business_and_real_estate'
      ? core
      : runCoreValuationMath(bizReInput, enrichment);

  const combinedCashFlow =
    bizReCore.sdeBreakdown.normalizedSde + Math.max(0, bizReCore.equationAudit.realEstateNoiUsed);
  const bizReAmort = calculateBlendedSba7aAmortization({
    totalProjectCost: bizReCore.asIsTarget,
    realEstateValue: bizReCore.realEstateValue,
    equityInjectionPct: 10,
    annualRatePct: sbaRatePct,
    financeGuarantyFee: true,
    feeWaiverEligible: input.sbaRuralFeeWaiver === true,
  });
  const bizReMaxLoan = roundToThousand(
    calculateMaxSbaLoanPrincipalByMonths(
      combinedCashFlow / 1.25,
      sbaRatePct,
      bizReAmort.amortizationMonths,
      true,
      input.sbaRuralFeeWaiver === true
    )
  );
  const bizReDscr =
    bizReAmort.annualDebtServiceUsd > 0
      ? Number((combinedCashFlow / bizReAmort.annualDebtServiceUsd).toFixed(2))
      : 0;

  const hasConfirmedLease = Boolean(input.leaseTermConfirmed) || isExampleBovInput(input);
  const leaseLabel = !hasConfirmedLease
    ? 'Lease term Not provided (verify 10+ yr SBA runway)'
    : input.leaseTermBand === 'under_7'
      ? '<7 yrs remaining (Non-SBA)'
      : input.leaseTermBand === '7_10'
        ? '7–10 yrs remaining (Tight for SBA)'
        : input.leaseTermBand === '15_plus'
          ? '15+ yrs w/ options (SBA Ready)'
          : '10–15 yrs w/ options (SBA Ready)';

  return {
    businessOnly: {
      recastSdeAfterRent: bizOnlyCore.sdeBreakdown.normalizedSde,
      annualRentUsed: Math.round(bizOnlyInput.annualRent),
      rentPctOfGross: bizOnlyCore.rentToRevenuePct,
      impliedMultiple: bizOnlyCore.impliedMultiple,
      rentCap310Applied: bizOnlyCore.rentCap310Applied,
      businessValueLow: bizOnlyCore.asIsLow,
      businessValueTarget: bizOnlyCore.asIsTarget,
      businessValueHigh: bizOnlyCore.asIsHigh,
      maxSbaPurchasePrice: roundToThousand(bizOnlyMaxLoan / 0.9),
      dscrAtTarget: bizOnlyDscr,
      leaseAssumptionLabel: leaseLabel,
      caveat:
        'Values the operating business ONLY on SDE after market rent. Requires assignable lease matching the 10-yr SBA 7(a) term.',
    },
    businessAndBuilding: {
      operatingSdeAfterMarketRent: bizReCore.sdeBreakdown.normalizedSde,
      marketRentNoiAnnual: bizReCore.equationAudit.realEstateNoiUsed,
      capRatePct: bizReCore.equationAudit.realEstateCapRateUsed,
      businessMultiple: bizReCore.impliedMultiple,
      businessComponentValue: bizReCore.businessValueTarget,
      realEstateComponentValue: bizReCore.realEstateValue,
      combinedLowValue: bizReCore.asIsLow,
      combinedTargetValue: bizReCore.asIsTarget,
      combinedHighValue: bizReCore.asIsHigh,
      combinedDebtCoverageCashFlow: combinedCashFlow,
      maxSbaPurchasePrice: roundToThousand(bizReMaxLoan / 0.9),
      dscrAtTarget: bizReDscr,
      doubleCountPreventedNote:
        bizReCore.realEstateValue <= 0
          ? `Business Bucket valued strictly on Operating SDE ($${bizReCore.sdeBreakdown.normalizedSde.toLocaleString()}). Building Bucket is Not provided — enter building NNN NOI or MAI appraisal to price real estate separately without double-counting rent.`
          : (input.sdeRentBasis ?? 'after_rent') === 'before_rent'
            ? `Pre-rent cash flow was split into Operating SDE after market rent ($${bizReCore.sdeBreakdown.normalizedSde.toLocaleString()}) + Real Estate NNN NOI ($${bizReCore.equationAudit.realEstateNoiUsed.toLocaleString()}) so rent is NEVER counted twice.`
            : `Business multiple applies strictly to After-Rent Operating SDE ($${bizReCore.sdeBreakdown.normalizedSde.toLocaleString()}); building is capitalized separately on NNN NOI ($${bizReCore.equationAudit.realEstateNoiUsed.toLocaleString()} ÷ ${bizReCore.equationAudit.realEstateCapRateUsed}%).`,
      appraisalCaveat:
        'Subject to independent MAI commercial real estate appraisal, Phase I Environmental Site Assessment (ESA), and market-rent NNN verification for 25-yr SBA 7(a)/504 underwriting.',
    },
  };
}

export function evaluateBovValuation(
  input: BovValuationInput,
  enrichment?: BovEnrichmentResponse | null
): BovValuationResult {
  const underwritingMode = resolveBovUnderwritingMode(input);
  const underwritingModeLabel = formatBovUnderwritingModeLabel(underwritingMode);
  const normalizedInput: BovValuationInput = {
    ...input,
    underwritingMode,
    dealStructure:
      underwritingMode === 'business_and_building_clean_exit'
        ? 'business_and_real_estate'
        : input.dealStructure,
  };
  const readiness = evaluateBovReadiness(normalizedInput);
  const core = runCoreValuationMath(normalizedInput, enrichment);
  const utilityBenchmarkTier =
    enrichment?.signals.utilitySolar.tariffTier ?? deriveUtilityBenchmarkTier(normalizedInput.locationQuery);
  const canonicalMarket = buildCanonicalMarketSnapshot(normalizedInput, core, readiness, enrichment);
  const explainableConfidence = evaluateExplainableConfidence(normalizedInput, core, readiness, enrichment);
  const waterAuditStatusLabel = core.waterPhysicsAudit
    ? core.waterPhysicsAudit.summary
    : 'Not provided — verification owed';
  const sanity = evaluateBovInputSanityChecks(
    normalizedInput,
    core.equationAudit.realEstateNoiUsed > 0 ? core.equationAudit.realEstateNoiUsed : undefined
  );
  const sideBySideComparison = buildSideBySideComparison(normalizedInput, core, enrichment);

  // HARD VALUATION GATE: never show valuation, SBA limit, DSCR, fixes, or LOI math until real store numbers are entered/confirmed
  if (!readiness.ready) {
    const gatedSbaAudit = calculateBlendedSba7aAmortization({
      totalProjectCost: 0,
      realEstateValue: 0,
      equityInjectionPct: 10,
      annualRatePct: SBA_7A_DEFAULT_RATE_PCT,
      financeGuarantyFee: true,
      feeWaiverEligible: input.sbaRuralFeeWaiver === true,
    });
    const gatedSim = buildHudUpsideSimulator(
      { ...input, annualGrossRevenue: 0, sellerReportedSde: 0 },
      { ...core, asIsTarget: 0, businessValueTarget: 0, sdeBreakdown: { ...core.sdeBreakdown, normalizedSde: 0 } },
      enrichment
    );
    return {
      locationLabel: core.locationLabel,
      cleanbiGrade: canonicalMarket.cleanbiGrade,
      cleanbiScore: canonicalMarket.cleanbiScore,
      renterDensityPercent: core.renterDensityPercent,
      medianHouseholdIncome: core.medianHouseholdIncome,
      utilityBenchmarkTier,
      dealStructure: input.dealStructure,
      sdeBreakdown: {
        ...core.sdeBreakdown,
        normalizedSde: 0,
        normalizedSdeMarginPct: 0,
        ownerLaborReplacementDeduction: 0,
        maintenanceCapexReserve6Pct: 0,
      },
      equationAudit: {
        ...core.equationAudit,
        recastSde: 0,
        grossEnterpriseValue: 0,
        capExHaircut: 0,
        realEstateValue: 0,
        defensibleBov: 0,
      },
      rentToRevenuePct: 0,
      utilityToRevenuePct: 0,
      payrollToRevenuePct: 0,
      estimatedMachineCount: 0,
      baseMultiple: BOV_BASE_SDE_MULTIPLE,
      impliedMultiple: canonicalMarket.impliedMultiple,
      rentCap310Applied: false,
      modifiers: [],
      retoolCapexDeduction: 0,
      fleetRemainingLifePct: core.fleetRemainingLifePct,
      businessValueLow: 0,
      businessValueTarget: 0,
      businessValueHigh: 0,
      realEstateValue: 0,
      asIsLow: 0,
      asIsTarget: 0,
      asIsHigh: 0,
      confidenceSpreadPct: core.confidenceSpreadPct,
      sbaTermYears: input.dealStructure === 'business_and_real_estate' ? 25 : 10,
      sbaRatePct: SBA_7A_DEFAULT_RATE_PCT,
      maxSbaSupportableLoan: 0,
      maxSbaSupportablePurchasePrice: 0,
      estimatedMonthlyDebtAtTarget: 0,
      dscrAtTargetPrice: 0,
      sbaBankabilityScore: 0,
      sbaBankabilityStatus: 'Conditional (Fixes Needed)',
      sbaBankabilityHeadline: "Enter this store's numbers to value it.",
      buyerPoolReach: {
        asIsBuyerPoolPct: 0,
        exitOptimizedBuyerPoolPct: 0,
        asIsPoolLabel: "Enter this store's numbers to check SBA buyer pool",
        exitOptimizedPoolLabel: 'Pending store financials',
        asIsMaxSbaLoan: 0,
        exitOptimizedMaxSbaLoan: 0,
        asIsMaxSbaPurchasePrice: 0,
        exitOptimizedMaxSbaPurchasePrice: 0,
        sbaTermYears: input.dealStructure === 'business_and_real_estate' ? 25 : 10,
        sbaRatePct: SBA_7A_DEFAULT_RATE_PCT,
        buyerPoolGainPct: 0,
        primaryUnlockNote: "Enter this store's numbers to value it.",
      },
      upsideSimulator: {
        ...gatedSim,
        totalAnnualSdeLiftUsd: 0,
        totalExitPriceLiftUsd: 0,
        levers: gatedSim.levers.map((l) => ({
          ...l,
          applicable: false,
          annualSdeLiftUsd: 0,
          exitPriceLiftUsd: 0,
        })),
      },
      alerts: [],
      exitOptimizedMultiple: canonicalMarket.impliedMultiple,
      exitOptimizedLow: 0,
      exitOptimizedTarget: 0,
      exitOptimizedHigh: 0,
      totalEquityUplift: 0,
      exitRoadmap: [],
      fleetDepreciationAudit: core.fleetDepreciationAudit,
      sbaAmortizationAudit: gatedSbaAudit,
      metroCalibrationLabel: core.metroCalibrationLabel,
      metroWaterTariffPerCcfUsd: core.metroWaterTariffPerCcfUsd,
      waterPhysicsAudit: null,
      taxCardTieOut: null,
      isExample: false,
      exampleLabel: null,
      valuationReady: false,
      readiness,
      inputSanityChecks: sanity.checks,
      requiresRentBasisChoice: sanity.requiresRentBasisChoice,
      canonicalMarket,
      sideBySideComparison: null,
      fixImpactCapApplied: false,
      fixImpactCapMaxUsd: 0,
      fixImpactAssumptions: ["Enter this store's numbers to calculate pre-listing fix impacts."],
      underwritingMode,
      underwritingModeLabel,
      explainableConfidence,
      waterAuditStatusLabel: 'Not provided — verification owed',
      buyerAskingPrice:
        typeof normalizedInput.buyerAskingPrice === 'number' && normalizedInput.buyerAskingPrice > 0
          ? Math.round(normalizedInput.buyerAskingPrice)
          : null,
      sellerMinimumPrice:
        typeof normalizedInput.sellerMinimumPrice === 'number' && normalizedInput.sellerMinimumPrice > 0
          ? Math.round(normalizedInput.sellerMinimumPrice)
          : null,
      noSellerFinancing: Boolean(normalizedInput.noSellerFinancing),
    };
  }

  // 4. Exact Blended SBA 7(a) Amortization & Max Supportable Loan at 1.25x DSCR
  const includesRealEstate = normalizedInput.dealStructure === 'business_and_real_estate';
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
      title:
        core.rentCap310Applied
          ? `Rent-to-Revenue Trap (${core.rentToRevenuePct.toFixed(1)}% > 27% · 3.10x Cap)`
          : `High Rent Burden (${core.rentToRevenuePct.toFixed(1)}% > 25% of Gross)`,
      detail:
        core.rentCap310Applied
          ? 'The Laundromat Doctrine caps multiples at 3.10x when occupancy exceeds 27% of gross. Grow WDF/vend revenue or negotiate NNN relief before listing.'
          : 'Occupancy exceeds the 25% buyer/SBA comfort ceiling, compressing multiples and DSCR. Verify NNN caps or grow WDF/vend revenue.',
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
  const isExample = readiness.isExample;
  const hasLeaseConfirmedForRoadmap =
    isExample || input.leaseTermConfirmed === true;

  if (
    !includesRealEstate &&
    hasLeaseConfirmedForRoadmap &&
    (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10')
  ) {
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

  const hasMachineAuditForRoadmap =
    isExample ||
    (typeof input.totalMachines === 'number' && input.totalMachines >= 10) ||
    input.highSpeed200GMixPct > 0 ||
    input.optionalAuditInputs?.machineAuditProvided === true ||
    input.optionalAuditInputs?.machineSerialsProvided === true;
  const hasVerificationInputForRoadmap =
    isExample ||
    input.revenueVerification === 'unverified_cash' ||
    input.revenueVerification === 'utility_card_verified' ||
    input.optionalAuditInputs?.pnlProvided === true ||
    (typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0) ||
    (typeof input.cardProcessorAnnualDeposits === 'number' && input.cardProcessorAnnualDeposits > 0);
  const hasWdfInputForRoadmap =
    isExample ||
    (typeof input.optionalAuditInputs?.wdfAnnualRevenue === 'number' &&
      input.optionalAuditInputs.wdfAnnualRevenue > 0);

  if (hasVerificationInputForRoadmap && input.revenueVerification !== 'utility_card_verified') {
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

  if (input.annualUtilities > 0 && core.utilityToRevenuePct > 24) {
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

  if (
    input.ownerWeeklyHours > 20 ||
    (isExample && input.ownerInvolvement === 'owner_operator')
  ) {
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

  if (
    hasMachineAuditForRoadmap &&
    (input.equipmentAgeBand === '10_14' ||
      input.equipmentAgeBand === '15_plus' ||
      input.highSpeed200GMixPct < 35)
  ) {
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

  if (!includesRealEstate && core.rentToRevenuePct > 21 && (hasWdfInputForRoadmap || hasMachineAuditForRoadmap)) {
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
  if (input.annualUtilities > 0 && solarOffsetUsd && solarOffsetUsd >= 5_000) {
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

  // Only add generic preparation actions when we have verified operational inputs (example or machine/verification data).
  // Never invent dollar equity lifts from blank optional inputs!
  if (candidates.length < 3 && (isExample || hasMachineAuditForRoadmap || hasVerificationInputForRoadmap)) {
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
  if (candidates.length < 3 && (isExample || hasMachineAuditForRoadmap)) {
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
    const lift = Math.max(0, roundToThousand(simulated.asIsTarget - core.asIsTarget));
    return {
      ...cand,
      estimatedEquityLift: lift,
      netEquityGain: Math.max(0, lift - cand.estimatedCost),
    };
  });

  scoredCandidates.sort((a, b) => b.netEquityGain - a.netEquityGain);
  const top3 = scoredCandidates.slice(0, 3);

  // Compute combined Exit-Optimized Value applying Top 3 fixes, strictly capped to defensible ceiling
  let optimizedInput: BovValuationInput = { ...input };
  for (const step of top3) {
    optimizedInput = { ...optimizedInput, ...step.patchedInput };
  }
  const optimizedCore = top3.length > 0 ? runCoreValuationMath(optimizedInput, enrichment) : core;
  const hasLeaseUnlock =
    !includesRealEstate &&
    hasLeaseConfirmedForRoadmap &&
    (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10');
  const maxAllowedCombinedUplift =
    core.businessValueTarget > 0
      ? roundToThousand(core.businessValueTarget * (hasLeaseUnlock ? 0.55 : 0.4))
      : 0;
  const rawTotalEquityUplift = Math.max(0, optimizedCore.asIsTarget - core.asIsTarget);
  const roadmapCapApplied =
    maxAllowedCombinedUplift > 0 && rawTotalEquityUplift > maxAllowedCombinedUplift;
  const totalEquityUplift = roadmapCapApplied ? maxAllowedCombinedUplift : rawTotalEquityUplift;
  const exitOptimizedTarget = core.asIsTarget + totalEquityUplift;
  const spreadFrac = core.confidenceSpreadPct / 100;
  const exitOptimizedLow = Math.max(core.asIsLow, roundToThousand(exitOptimizedTarget * (1 - spreadFrac)));
  const exitOptimizedHigh = Math.max(core.asIsHigh, roundToThousand(exitOptimizedTarget * (1 + spreadFrac)));

  // 7. Buyer-Pool & SBA 7(a) Financing Reach Meter (As-Is vs. Exit-Optimized)
  const optimizedDebtCoverageCashFlow =
    optimizedCore.sdeBreakdown.normalizedSde +
    (includesRealEstate ? Math.max(0, optimizedCore.equationAudit.realEstateNoiUsed) : 0);
  const optimizedAmort = resolveBlendedSbaAmortizationMonths(
    exitOptimizedTarget,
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

  // 8. HUD-Powered Vend-Price, WDF & Lease Upside Simulator (strictly capped)
  const upsideSimulator = buildHudUpsideSimulator(input, core, enrichment);

  const rawStepSum = top3.reduce((sum, s) => sum + s.estimatedEquityLift, 0);
  const stepCapScale =
    maxAllowedCombinedUplift > 0 && rawStepSum > maxAllowedCombinedUplift
      ? maxAllowedCombinedUplift / rawStepSum
      : 1;

  const deterministicRoadmap: BovExitActionStep[] = top3.map((step, index) => {
    const cappedLift = roundToThousand(step.estimatedEquityLift * stepCapScale);
    return {
      id: step.id,
      priority: (index + 1) as 1 | 2 | 3,
      timeframe: step.timeframe,
      title: step.title,
      weakSpotDetected: step.weakSpotDetected,
      actionPlan: step.actionPlan,
      estimatedCost: step.estimatedCost,
      estimatedEquityLift: cappedLift,
      netEquityGain: Math.max(0, cappedLift - step.estimatedCost),
    };
  });

  // Prefer live Gemini moves ONLY when present AND capped against this store's defensible equity-lift ceiling
  const rawAiMoves = enrichment?.aiPreListingMoves?.slice(0, 3) ?? [];
  const aiMoveSum = rawAiMoves.reduce((sum, m) => sum + Math.max(0, m.estimatedEquityLift), 0);
  const aiCapScale =
    maxAllowedCombinedUplift > 0 && aiMoveSum > maxAllowedCombinedUplift
      ? maxAllowedCombinedUplift / aiMoveSum
      : 1;

  const exitRoadmap: BovExitActionStep[] =
    rawAiMoves.length > 0
      ? rawAiMoves.map((m, idx) => {
          const cappedLift = roundToThousand(Math.max(0, m.estimatedEquityLift) * aiCapScale);
          return {
            id: `gemini_move_${idx + 1}`,
            priority: (idx + 1) as 1 | 2 | 3,
            timeframe: m.timeframe,
            title: m.title,
            weakSpotDetected: m.dataSources.join(' · '),
            actionPlan: m.rationale,
            estimatedCost: m.estimatedCost,
            estimatedEquityLift: cappedLift,
            netEquityGain: Math.max(0, cappedLift - m.estimatedCost),
          };
        })
      : deterministicRoadmap;

  const fixImpactCapApplied =
    upsideSimulator.fixImpactCapApplied || roadmapCapApplied || stepCapScale < 1 || aiCapScale < 1;

  return {
    locationLabel: core.locationLabel,
    cleanbiGrade: canonicalMarket.cleanbiGrade,
    cleanbiScore: canonicalMarket.cleanbiScore,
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
    isExample: readiness.isExample,
    exampleLabel: readiness.exampleLabel,
    valuationReady: true,
    readiness,
    inputSanityChecks: sanity.checks,
    requiresRentBasisChoice: sanity.requiresRentBasisChoice,
    canonicalMarket,
    sideBySideComparison,
    fixImpactCapApplied,
    fixImpactCapMaxUsd: maxAllowedCombinedUplift,
    fixImpactAssumptions: upsideSimulator.fixImpactAssumptions,
    underwritingMode,
    underwritingModeLabel,
    explainableConfidence,
    waterAuditStatusLabel,
    buyerAskingPrice:
      typeof normalizedInput.buyerAskingPrice === 'number' && normalizedInput.buyerAskingPrice > 0
        ? Math.round(normalizedInput.buyerAskingPrice)
        : null,
    sellerMinimumPrice:
      typeof normalizedInput.sellerMinimumPrice === 'number' && normalizedInput.sellerMinimumPrice > 0
        ? Math.round(normalizedInput.sellerMinimumPrice)
        : null,
    noSellerFinancing: Boolean(normalizedInput.noSellerFinancing),
  };
}
