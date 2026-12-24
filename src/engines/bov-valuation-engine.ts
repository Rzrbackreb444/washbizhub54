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
import { DATA_CONFIDENCE_MAX_PCT } from '../../shared/utils/confidenceMeter';
import {
  evaluateAssetWeightedFleetDepreciation,
  type AssetWeightedFleetDepreciationResult,
} from './equipmentValuation';
import {
  calculateBlendedSba7aAmortization,
  calculateMaxSbaLoanPrincipalByMonths,
  resolveBlendedSbaAmortizationMonths,
  SBA_7A_DEFAULT_RATE_PCT,
  SBA_7A_MAX_STATUTORY_LOAN_USD,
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
export type BovSdeDebtBasis = 'before_loan' | 'after_loan';

export const DEFAULT_ASSUMED_LEASE_OPTION_YEARS = 5;

export interface ResolvedLeaseOptionDetails {
  hasOptions: boolean;
  optionCount: number | null;
  yearsPerOption: number | null;
  yearsPerOptionAssumed: boolean;
  totalOptionYears: number;
  summaryText: string | null;
}

/**
 * Resolves renewal option details deterministically.
 * When a user provides option count (e.g., 2 options) without entering years per option,
 * defaults to 5 years/option (standard commercial laundromat option block) and flags
 * `yearsPerOptionAssumed: true` so every UI surface discloses the ASSUMED default.
 */
export function resolveLeaseOptionDetails(
  opt?: Pick<BovOptionalAuditInputs, 'leaseOptionCount' | 'leaseOptionYearsEach' | 'leaseOptionsSummary'> | null
): ResolvedLeaseOptionDetails {
  const count =
    typeof opt?.leaseOptionCount === 'number' && opt.leaseOptionCount > 0
      ? Math.round(opt.leaseOptionCount)
      : null;
  const explicitYears =
    typeof opt?.leaseOptionYearsEach === 'number' && opt.leaseOptionYearsEach > 0
      ? Math.round(opt.leaseOptionYearsEach)
      : null;
  const summary = opt?.leaseOptionsSummary?.trim() || null;

  if (count !== null) {
    const yearsPerOption = explicitYears ?? DEFAULT_ASSUMED_LEASE_OPTION_YEARS;
    const yearsPerOptionAssumed = explicitYears === null;
    return {
      hasOptions: true,
      optionCount: count,
      yearsPerOption,
      yearsPerOptionAssumed,
      totalOptionYears: count * yearsPerOption,
      summaryText: yearsPerOptionAssumed
        ? `${count}×${yearsPerOption}yr options (ASSUMED ${DEFAULT_ASSUMED_LEASE_OPTION_YEARS} yrs/option)`
        : `${count}×${yearsPerOption}yr options`,
    };
  }

  if (summary) {
    return {
      hasOptions: true,
      optionCount: null,
      yearsPerOption: explicitYears,
      yearsPerOptionAssumed: false,
      totalOptionYears: 0,
      summaryText: summary,
    };
  }

  return {
    hasOptions: false,
    optionCount: null,
    yearsPerOption: null,
    yearsPerOptionAssumed: false,
    totalOptionYears: 0,
    summaryText: null,
  };
}

export interface BovOptionalAuditInputs {
  waterSewerBillMonthly?: number | null;
  waterGallonsMonthly?: number | null;
  pnlProvided?: boolean;
  attendedWeeklyHours?: number | null;
  machineAuditProvided?: boolean;
  machineSerialsProvided?: boolean;
  /** Mixed-fleet breakdown (real stores often have newer washers + older dryers) */
  newMachinesCount?: number | null;
  newMachinesAgeYears?: number | null;
  olderMachinesCount?: number | null;
  olderMachinesAgeYears?: number | null;
  olderDryersCount?: number | null;
  olderWashersCount?: number | null;
  equipmentBrandsSummary?: string;
  /** Recent remodel / leasehold buildout CapEx */
  recentRemodelCostUsd?: number | null;
  recentRemodelYear?: number | null;
  /** Operational fix-gating inputs (fixes NEVER assume down machines, top-loaders, or missing WDF) */
  downMachinesCount?: number | null;
  topLoadersCount?: number | null;
  offersWdf?: boolean | null;
  wdfLbsPerShift?: number | null;
  /** Missing cost stack red optional inputs (#19) */
  annualInsuranceUsd?: number | null;
  annualMaintenanceUsd?: number | null;
  annualCardFeesUsd?: number | null;
  /** Lender-grade lease underwriting inputs (#18) */
  exactLeaseYearsRemaining?: number | null;
  leaseOptionCount?: number | null;
  leaseOptionYearsEach?: number | null;
  leaseEscalationPct?: number | null;
  leaseType?: 'nnn' | 'gross' | 'modified_gross' | 'unknown';
  leaseAssignable?: 'yes' | 'no' | 'landlord_consent' | 'unknown';
  leaseDemolitionClause?: 'none' | 'present' | 'unknown';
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
  /** Explicit user-confirmation flags so defaults are NEVER labeled "User / Seller Entered" */
  equipmentAgeConfirmed?: boolean;
  highSpeedMixConfirmed?: boolean;
  ownerInvolvementConfirmed?: boolean;
  revenueVerificationConfirmed?: boolean;
  repairsInPnlConfirmed?: boolean;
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
   * Clarifies whether `sellerReportedSde` is BEFORE existing machine/business loan payments ('before_loan', standard SDE)
   * or AFTER loan payments ('after_loan' — loan payments are added back because buyers do not assume seller debt).
   */
  sdeDebtBasis?: BovSdeDebtBasis;
  /** Optional existing annual machine/business loan payments (added back when sdeDebtBasis === 'after_loan') */
  existingAnnualLoanPayments?: number;
  /** Optional remaining machine/business loan balance paid off at closing (drives Seller Walk-Away Math) */
  existingLoanBalanceUsd?: number | null;
  /** Optional seller brokerage fee % for walk-away proceeds (defaults to 10% ASSUMED when balance entered) */
  brokerFeePct?: number | null;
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
  /** True ONLY when third-party documents (water bills, tax return, card statements, lease) were uploaded/parsed */
  uploadedDocsVerified?: boolean;
  /** True when the user explicitly entered/changed the building cap rate (otherwise 7.5% is tagged ASSUMED) */
  capRateUserConfirmed?: boolean;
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
  /** Set when fix is conditional on an unentered optional input (UI attaches inline input) */
  conditionalOnInput?: 'down_machines' | 'wdf' | 'top_loaders' | null;
  isConditional?: boolean;
}

export interface BovNormalizedSdeBreakdown {
  sellerReportedSde: number;
  sdeRentBasis: BovSdeRentBasis;
  sdeDebtBasis: BovSdeDebtBasis;
  loanPaymentAddBackAnnual: number;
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
  /** Value-capped 90% LTV SBA headline loans (NEVER above appraised value) */
  asIsValueCappedMaxLoanUsd: number;
  exitOptimizedValueCappedMaxLoanUsd: number;
  asIsMaxSbaPurchasePrice: number;
  exitOptimizedMaxSbaPurchasePrice: number;
  sbaTermYears: number;
  sbaRatePct: number;
  buyerPoolGainPct: number;
  primaryUnlockNote: string;
}

export interface BovFixReconciliationLedger {
  confirmedItems: Array<{ id: string; title: string; unscaledLiftUsd: number }>;
  unscaledConfirmedSumUsd: number;
  adjustmentUsd: number;
  adjustmentLabel: string;
  confirmedHeadlineUpliftUsd: number;
  totalEstimatedCostUsd: number;
  netUpliftAfterCostUsd: number;
  conditionalItems: Array<{
    id: string;
    title: string;
    potentialLiftUsd: number;
    conditionPrompt: string;
    conditionalOnInput: 'down_machines' | 'wdf' | 'top_loaders';
  }>;
  conditionalPotentialTotalUsd: number;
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
  sourceTag?: 'ENTERED' | 'LIVE' | 'BENCHMARK' | 'ASSUMED' | 'EXAMPLE';
}

export interface BovConfidenceStrengthenItem {
  id:
    | 'water_bills'
    | 'pnl_tax'
    | 'lease_building_docs'
    | 'machine_audit'
    | 'card_app_revenue'
    | 'utilities_payroll_hours'
    | 'vend_wdf_debt_photos'
    | 'margin_proof_restore'
    | 'rent_cushion_audit';
  label: string;
  impactPct: number;
  plainEnglishWhy: string;
  provided: boolean;
}

export interface BovConfidenceBoxCredit {
  earnedPts: number;
  maxPts: number;
  statusLabel: string;
  tier: 'verified' | 'self_typed' | 'partial' | 'missing';
}

export interface BovExplainableConfidence {
  scorePct: number;
  maxReachablePct: number;
  tierLabel: 'Low' | 'Medium' | 'High';
  plainEnglishSummary: string;
  whatWeUsed: BovConfidenceUsedItem[];
  whatWouldMakeThisStronger: BovConfidenceStrengthenItem[];
  boxCredits?: Record<string, BovConfidenceBoxCredit>;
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
    | 'business_plus_building_recast'
    | 'market_rent_ignored_after_rent'
    | 'market_rent_noi_mismatch'
    | 'sde_after_loan_missing_payment'
    | 'margin_unrealistic_for_market'
    | 'negative_input_rejected'
    | 'sde_exceeds_gross'
    | 'rent_exceeds_gross'
    | 'machine_subcounts_mismatch'
    | 'outlier_huge_input'
    | 'sba_7a_5m_cap_exceeded';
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
  /** True ONLY when this store's CLEANBI grade has settled (full financials + Deep lease/fleet inputs + live enrichment, or EXAMPLE store) */
  cleanbiGradeReady: boolean;
  /** Human-readable display label (e.g. "CLEANBI™ C (56/100)", "Grade pending financials", or "Grade pending full inputs") */
  cleanbiGradeLabel: string;
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  competitorsWithin1_5Miles: number | null;
  competitorsWithin1Mile: number | null;
  competitorsWithin3Miles: number | null;
  competitorsWithin5Miles: number | null;
  nearestTopRivalDriveMinutes: number | null;
  rivalsRadiusStory: string;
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
  /** Sourced location benchmark summary shown strictly as BENCHMARK/LIVE context when financials are not yet entered */
  locationBenchmarkNote?: string | null;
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
  /** Null in business_only mode (never invent a building bucket when no building inputs exist) */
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
  } | null;
}

export interface BovWalkAwayMath {
  salePriceLow: number;
  salePriceTarget: number;
  salePriceHigh: number;
  loanPayoffUsd: number;
  brokerFeePct: number;
  brokerFeeIsAssumed: boolean;
  estimatedBrokerFeeLow: number;
  estimatedBrokerFeeAtTarget: number;
  estimatedBrokerFeeHigh: number;
  estimatedClosingCostsLow: number;
  estimatedClosingCostsAtTarget: number;
  estimatedClosingCostsHigh: number;
  netWalkAwayLow: number;
  netWalkAwayTarget: number;
  netWalkAwayHigh: number;
  isUnderwaterAtTarget: boolean;
  /** Buyer monthly SBA payment & 10% down at the exact same Low / Mid / High prices (#24) */
  buyerDownPaymentLow: number;
  buyerDownPaymentTarget: number;
  buyerDownPaymentHigh: number;
  buyerMonthlyPaymentLow: number;
  buyerMonthlyPaymentTarget: number;
  buyerMonthlyPaymentHigh: number;
  buyerRatePct: number;
  buyerTermYears: number;
  closingFeeEstimateNote: string;
  plainEnglishNote: string;
}

export interface BovDscrMathAudit {
  loanAmountUsd: number;
  downPaymentUsd: number;
  downPaymentPct: number;
  ratePct: number;
  termYears: number;
  amortizationMode?: 'business_120m' | 'real_estate_300m' | 'blended_120_300m';
  monthlyPaymentUsd: number;
  annualDebtServiceUsd: number;
  sdeUsedUsd: number;
  sdeLabel: string;
  dscr: number;
  /** Value-capped SBA loan ceiling (max 90% LTV of appraised value, capped at SBA 7(a) $5M statutory limit) */
  maxLoanAtAppraisedValueUsd: number;
  dscrSupportablePurchasePriceUsd: number;
  sbaLimitCappedByValue: boolean;
  sbaStatutoryCapApplied?: boolean;
  sbaLimitDisplayNote: string;
}

export interface BovCalibrationProvenanceItem {
  metric: string;
  valueLabel: string;
  source: string;
  geography: string;
  vintage: string;
  sourceTag: 'LIVE' | 'BENCHMARK' | 'PENDING';
}

export interface BovAuditTrailEntry {
  field: string;
  value: string;
  sourceType: 'ENTERED' | 'LIVE' | 'BENCHMARK' | 'ASSUMED' | 'EXAMPLE';
  sourceDetail: string;
  timestampIso: string;
}

export interface BovAuditTrail {
  toolVersion: string;
  generatedAtIso: string;
  entries: BovAuditTrailEntry[];
}

export interface BovArithmeticIntegrityAudit {
  passed: boolean;
  roundingRule: string;
  checks: Array<{ id: string; label: string; passed: boolean; detail: string }>;
}

export interface BovValuationResult {
  locationLabel: string;
  cleanbiGrade: FreeLetterGrade;
  cleanbiScore: number;
  /** Single source of truth: true ONLY when this store's CLEANBI grade is settled and safe to display on any surface */
  cleanbiGradeReady: boolean;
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
  /** Actual blended total spread % around asIsTarget (in Building mode this is narrower than business confidenceSpreadPct) */
  totalRangeSpreadPct: number;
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
  /** Seller net walk-away proceeds + buyer monthly payment at Low/Mid/High (#12, #24) */
  walkAwayMath: BovWalkAwayMath | null;
  /** Reconciled cap math explanation when individual fix dollars were capped to match headline uplift (#5, #22) */
  roadmapCapMathNote: string | null;
  /** Complete fix reconciliation ledger: unscaled items + cap/synergy = confirmed headline, conditional items kept separate */
  fixReconciliationLedger: BovFixReconciliationLedger;
  /** Plain-English explanation of what widened or narrowed the valuation range */
  rangeDriversNote: string;
  /** Full DSCR & value-capped SBA limit math — zero naked ratios (#13, #14) */
  dscrMathAudit: BovDscrMathAudit;
  /** Revenue proof hierarchy tag: PROVEN (water/tax/card) vs PARTIALLY_PROVEN vs CLAIMED (#20) */
  revenueProofStatus: 'PROVEN' | 'PARTIALLY_PROVEN' | 'CLAIMED';
  revenueProofLabel: string;
  /** Market calibration rate provenance (source + geography + date + LIVE vs BENCHMARK) (#23) */
  calibrationProvenance: BovCalibrationProvenanceItem[];
  /** Arithmetic self-audit verifying subtotals match headlines (#22) */
  arithmeticIntegrity: BovArithmeticIntegrityAudit;
  /** Hard validation errors that block all exports/sharing until resolved (negatives, SDE > gross, rent >= gross, machine mismatch) */
  blockingExportErrors: string[];
  /** Exportable end-to-end audit trail of every input, live/benchmark/assumed source & timestamp (#25) */
  auditTrail: BovAuditTrail;
}

export const EXAMPLE_BOV_ADDRESSES = [
  '2100 ross ave, dallas, tx 75201',
  '1920 s congress ave, austin, tx 78704',
  '4210 s congress ave, austin, tx 78745',
  'austin, tx 78745',
  '3100 n o st, fort smith, ar 72904',
  '3113 phoenix ave, fort smith, ar 72903',
  '233 s wacker dr, chicago, il 60606',
  '6400 w sunset blvd, los angeles, ca 90028',
] as const;

/**
 * Structural completeness check for a persisted / rehydrated BovValuationResult.
 * Session storage can hold a result written by an OLDER build whose shape lacks
 * nested objects newer surfaces read unguarded (sdeBreakdown, dscrMathAudit,
 * explainableConfidence, inputSanityChecks, ...). Reading a property of one of
 * those missing objects is what produced the intermittent cold-load crash
 * ("Cannot read properties of undefined (reading 'checks')") that a reload fixed.
 * Any result failing this check must be discarded and recomputed — never trusted.
 */
export function isCompleteBovResultShape(value: unknown): value is BovValuationResult {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const isObj = (x: unknown): x is Record<string, unknown> =>
    Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  if (!isObj(v.sdeBreakdown)) return false;
  if (!isObj(v.dscrMathAudit)) return false;
  if (!isObj(v.canonicalMarket)) return false;
  if (!isObj(v.explainableConfidence)) return false;
  if (!isObj(v.readiness)) return false;
  if (!isObj(v.sbaAmortizationAudit)) return false;
  if (!isObj(v.fleetDepreciationAudit)) return false;
  if (!isObj(v.arithmeticIntegrity) || !Array.isArray(v.arithmeticIntegrity.checks)) return false;
  if (!Array.isArray(v.inputSanityChecks)) return false;
  if (!Array.isArray(v.alerts)) return false;
  if (!Array.isArray(v.modifiers)) return false;
  if (!Array.isArray(v.exitRoadmap)) return false;
  if (typeof v.asIsTarget !== 'number' || !Number.isFinite(v.asIsTarget)) return false;
  if (typeof v.valuationReady !== 'boolean') return false;
  return true;
}

export function normalizeBovAddressKey(address: string | null | undefined): string {
  return String(address ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function isKnownExampleAddress(address: string | null | undefined): boolean {
  const key = normalizeBovAddressKey(address);
  if (!key) return false;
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

/**
 * Safely migrates and sanitizes persisted BOV inputs from sessionStorage / localStorage
 * for returning users so legacy/malformed saved state never crashes or leaks example values
 * (like Fort Smith 200G 55%, utilities $69k, payroll $28.8k, owner hrs 8, or P&L verified)
 * onto a real store.
 */
export function sanitizeBovValuationInput(
  raw: unknown,
  fallbackExample?: BovValuationInput
): BovValuationInput {
  if (!raw || typeof raw !== 'object') {
    return fallbackExample ? { ...fallbackExample } : createBlankBovInputForAddress('');
  }
  const src = raw as Partial<BovValuationInput>;
  const safeNum = (val: unknown, def = 0): number =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : def;
  const safeOptNum = (val: unknown): number | null =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;

  const addr = typeof src.locationQuery === 'string' ? src.locationQuery.trim() : '';
  const addrIsExample = isKnownExampleAddress(addr);
  const treatAsExample =
    src.isExample === true && (addrIsExample || Boolean(src.exampleLabel && addr.length > 0));

  if (treatAsExample) {
    const base = fallbackExample ?? DEFAULT_BOV_VALUATION_INPUT;
    return {
      ...base,
      ...src,
      locationQuery: addr || base.locationQuery,
      isExample: true,
      annualGrossRevenue: safeNum(src.annualGrossRevenue, base.annualGrossRevenue),
      sellerReportedSde: safeNum(src.sellerReportedSde, base.sellerReportedSde),
      annualRent: safeNum(src.annualRent, base.annualRent),
      annualUtilities: safeNum(src.annualUtilities, base.annualUtilities),
      attendantPayrollAnnual: safeNum(src.attendantPayrollAnnual, base.attendantPayrollAnnual),
      ownerWeeklyHours: safeNum(src.ownerWeeklyHours, base.ownerWeeklyHours),
    };
  }

  // Non-example / real store: start from strictly blank template and copy only verified safe fields
  const blank = createBlankBovInputForAddress(addr, {
    dealStructure:
      src.dealStructure === 'business_and_real_estate' ? 'business_and_real_estate' : 'business_only',
    underwritingMode:
      src.underwritingMode === 'business_and_building_clean_exit' ||
      src.underwritingMode === 'buyer_underwriting'
        ? src.underwritingMode
        : src.dealStructure === 'business_and_real_estate'
          ? 'business_and_building_clean_exit'
          : 'business_only',
  });

  // Detect poisoned legacy saves where Fort Smith/Dallas example fields rode along on a real address
  const looksLikeLeakedFortSmithDefaults =
    !addrIsExample &&
    src.annualUtilities === 69_000 &&
    src.attendantPayrollAnnual === 28_800 &&
    src.ownerWeeklyHours === 8 &&
    src.highSpeed200GMixPct === 55;
  const looksLikeLeakedDallasDefaults =
    !addrIsExample &&
    src.annualUtilities === 76_800 &&
    src.attendantPayrollAnnual === 42_000 &&
    src.ownerWeeklyHours === 10 &&
    src.highSpeed200GMixPct === 45;
  const leakedExampleFields = looksLikeLeakedFortSmithDefaults || looksLikeLeakedDallasDefaults;

  const validLeaseBands: readonly BovLeaseTermBand[] = ['under_7', '7_10', '10_15', '15_plus'];
  const validEquipBands: readonly BovEquipmentAgeBand[] = ['0_4', '5_9', '10_14', '15_plus'];
  const validInvolvement: readonly BovOwnerInvolvement[] = [
    'true_absentee',
    'semi_absentee',
    'owner_operator',
  ];
  const validVerifications: readonly BovRevenueVerification[] = [
    'utility_card_verified',
    'hybrid_partial',
    'unverified_cash',
  ];

  const leaseTermBand =
    typeof src.leaseTermBand === 'string' &&
    validLeaseBands.includes(src.leaseTermBand as BovLeaseTermBand)
      ? (src.leaseTermBand as BovLeaseTermBand)
      : blank.leaseTermBand;
  const equipmentAgeBand =
    typeof src.equipmentAgeBand === 'string' &&
    validEquipBands.includes(src.equipmentAgeBand as BovEquipmentAgeBand)
      ? (src.equipmentAgeBand as BovEquipmentAgeBand)
      : blank.equipmentAgeBand;
  const ownerInvolvement =
    typeof src.ownerInvolvement === 'string' &&
    validInvolvement.includes(src.ownerInvolvement as BovOwnerInvolvement)
      ? (src.ownerInvolvement as BovOwnerInvolvement)
      : blank.ownerInvolvement;
  const revenueVerification =
    !leakedExampleFields &&
    typeof src.revenueVerification === 'string' &&
    validVerifications.includes(src.revenueVerification as BovRevenueVerification)
      ? (src.revenueVerification as BovRevenueVerification)
      : blank.revenueVerification;

  const cleanedOpt =
    src.optionalAuditInputs && typeof src.optionalAuditInputs === 'object'
      ? { ...src.optionalAuditInputs }
      : {};
  if (leakedExampleFields) {
    delete cleanedOpt.machineAuditProvided;
  }

  return {
    ...blank,
    locationQuery: addr,
    isExample: false,
    exampleLabel: undefined,
    annualGrossRevenue: safeNum(src.annualGrossRevenue, 0),
    sellerReportedSde: safeNum(src.sellerReportedSde, 0),
    verifiedAddBacksAnnual: safeNum(src.verifiedAddBacksAnnual, 0),
    annualRent: safeNum(src.annualRent, 0),
    realEstateNoiAnnual: safeNum(src.realEstateNoiAnnual, 0),
    realEstateCapRatePct:
      typeof src.realEstateCapRatePct === 'number' &&
      Number.isFinite(src.realEstateCapRatePct) &&
      src.realEstateCapRatePct > 0
        ? src.realEstateCapRatePct
        : blank.realEstateCapRatePct,
    buildingAppraisedValue: safeOptNum(src.buildingAppraisedValue),
    marketRentAnnual: safeOptNum(src.marketRentAnnual) ?? undefined,
    buyerAskingPrice: safeOptNum(src.buyerAskingPrice),
    sellerMinimumPrice: safeOptNum(src.sellerMinimumPrice),
    noSellerFinancing: Boolean(src.noSellerFinancing),
    uploadedDocsVerified: Boolean(src.uploadedDocsVerified),
    capRateUserConfirmed: Boolean(src.capRateUserConfirmed),
    annualUtilities: leakedExampleFields ? 0 : safeNum(src.annualUtilities, 0),
    attendantPayrollAnnual: leakedExampleFields ? 0 : safeNum(src.attendantPayrollAnnual, 0),
    ownerWeeklyHours: leakedExampleFields ? 0 : safeNum(src.ownerWeeklyHours, 0),
    totalMachines:
      !leakedExampleFields &&
      typeof src.totalMachines === 'number' &&
      Number.isFinite(src.totalMachines) &&
      src.totalMachines > 0
        ? Math.round(src.totalMachines)
        : undefined,
    leaseTermBand,
    leaseTermConfirmed: Boolean(src.leaseTermConfirmed),
    equipmentAgeBand,
    equipmentAgeConfirmed: leakedExampleFields ? false : Boolean(src.equipmentAgeConfirmed),
    highSpeed200GMixPct: leakedExampleFields
      ? 0
      : Math.min(100, safeNum(src.highSpeed200GMixPct, 0)),
    highSpeedMixConfirmed: leakedExampleFields ? false : Boolean(src.highSpeedMixConfirmed),
    ownerInvolvement,
    ownerInvolvementConfirmed: leakedExampleFields ? false : Boolean(src.ownerInvolvementConfirmed),
    revenueVerification,
    revenueVerificationConfirmed: leakedExampleFields
      ? false
      : Boolean(src.revenueVerificationConfirmed),
    repairsAlreadyInPnl:
      !leakedExampleFields && typeof src.repairsAlreadyInPnl === 'boolean'
        ? src.repairsAlreadyInPnl
        : undefined,
    repairsInPnlConfirmed: leakedExampleFields ? false : Boolean(src.repairsInPnlConfirmed),
    sdeRentBasis: src.sdeRentBasis === 'before_rent' ? 'before_rent' : 'after_rent',
    sdeDebtBasis: src.sdeDebtBasis === 'after_loan' ? 'after_loan' : 'before_loan',
    existingAnnualLoanPayments: safeNum(src.existingAnnualLoanPayments, 0),
    existingLoanBalanceUsd: safeOptNum(src.existingLoanBalanceUsd),
    brokerFeePct: safeOptNum(src.brokerFeePct),
    monthlyWaterCcf: safeOptNum(src.monthlyWaterCcf),
    taxReturnGrossAnnual: safeOptNum(src.taxReturnGrossAnnual),
    cardProcessorAnnualDeposits: safeOptNum(src.cardProcessorAnnualDeposits),
    averageWashVendUsd: safeOptNum(src.averageWashVendUsd),
    sbaRuralFeeWaiver: Boolean(src.sbaRuralFeeWaiver),
    financialsConfirmed:
      safeNum(src.annualGrossRevenue, 0) > 0 &&
      safeNum(src.sellerReportedSde, 0) > 0 &&
      (safeNum(src.annualRent, 0) > 0 ||
        safeNum(src.realEstateNoiAnnual, 0) > 0 ||
        safeNum(src.marketRentAnnual, 0) > 0 ||
        safeNum(src.buildingAppraisedValue, 0) > 0),
    optionalAuditInputs: cleanedOpt,
  };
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
  equipmentAgeConfirmed: true,
  highSpeedMixConfirmed: true,
  ownerInvolvementConfirmed: true,
  revenueVerificationConfirmed: true,
  repairsInPnlConfirmed: true,
  repairsAlreadyInPnl: true,
  isExample: true,
  exampleLabel: 'EXAMPLE — Dallas Metro Sample Store',
  financialsConfirmed: true,
  leaseTermConfirmed: true,
  sdeRentBasis: 'after_rent',
  sdeDebtBasis: 'before_loan',
  existingAnnualLoanPayments: 0,
  existingLoanBalanceUsd: null,
  brokerFeePct: null,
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
    equipmentAgeConfirmed: false,
    highSpeedMixConfirmed: false,
    ownerInvolvementConfirmed: false,
    revenueVerificationConfirmed: false,
    repairsInPnlConfirmed: false,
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
    sdeDebtBasis: 'before_loan',
    existingAnnualLoanPayments: 0,
    existingLoanBalanceUsd: null,
    brokerFeePct: null,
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

  const hasNegativeCoreInput =
    (Number.isFinite(input.annualGrossRevenue) && input.annualGrossRevenue < 0) ||
    (Number.isFinite(input.sellerReportedSde) && input.sellerReportedSde < 0) ||
    (Number.isFinite(input.annualRent) && input.annualRent < 0) ||
    (Number.isFinite(input.realEstateNoiAnnual) && input.realEstateNoiAnnual < 0) ||
    (typeof input.marketRentAnnual === 'number' && Number.isFinite(input.marketRentAnnual) && input.marketRentAnnual < 0) ||
    (typeof input.buildingAppraisedValue === 'number' && Number.isFinite(input.buildingAppraisedValue) && input.buildingAppraisedValue < 0);

  if (hasNegativeCoreInput) {
    return {
      ready: false,
      isExample: false,
      exampleLabel: null,
      missingFields,
      headline: 'Negative financial inputs are not valid — fix highlighted fields',
      detail:
        'Gross revenue, SDE, rent, and building NOI/appraisal cannot be negative. Enter positive annual figures to run valuation.',
    };
  }

  const sdeExceedsGross =
    Number.isFinite(input.annualGrossRevenue) &&
    input.annualGrossRevenue > 0 &&
    Number.isFinite(input.sellerReportedSde) &&
    input.sellerReportedSde > input.annualGrossRevenue;

  if (sdeExceedsGross) {
    return {
      ready: false,
      isExample: false,
      exampleLabel: null,
      missingFields,
      headline: 'SDE cannot exceed gross revenue — check your annual figures',
      detail:
        'Annual net cash flow (SDE) is larger than annual gross revenue. Check whether gross was entered monthly or whether Gross and SDE were swapped.',
    };
  }

  const rentExceedsOrEqualsGross =
    !isBuildingMode &&
    Number.isFinite(input.annualGrossRevenue) &&
    input.annualGrossRevenue > 0 &&
    Number.isFinite(input.annualRent) &&
    input.annualRent >= input.annualGrossRevenue;

  if (rentExceedsOrEqualsGross) {
    return {
      ready: false,
      isExample: false,
      exampleLabel: null,
      missingFields,
      headline: 'Annual rent meets or exceeds gross revenue — check your inputs',
      detail:
        'Annual rent cannot be 100% or more of annual gross revenue. Verify whether gross was entered monthly or whether rent was multiplied twice.',
    };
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

  // 0a. Reject/flag raw negative inputs BEFORE any clamping (Pillar 4)
  const negativeFieldNames: string[] = [];
  if (Number.isFinite(input.annualGrossRevenue) && input.annualGrossRevenue < 0) negativeFieldNames.push('Annual Gross Revenue');
  if (Number.isFinite(input.sellerReportedSde) && input.sellerReportedSde < 0) negativeFieldNames.push('Seller SDE');
  if (Number.isFinite(input.annualRent) && input.annualRent < 0) negativeFieldNames.push('Annual Rent');
  if (Number.isFinite(input.realEstateNoiAnnual) && input.realEstateNoiAnnual < 0) negativeFieldNames.push('Building NOI');
  if (typeof input.marketRentAnnual === 'number' && Number.isFinite(input.marketRentAnnual) && input.marketRentAnnual < 0) negativeFieldNames.push('Market Rent');
  if (typeof input.buildingAppraisedValue === 'number' && Number.isFinite(input.buildingAppraisedValue) && input.buildingAppraisedValue < 0) negativeFieldNames.push('Building Appraisal');
  if (Number.isFinite(input.annualUtilities) && input.annualUtilities < 0) negativeFieldNames.push('Utilities');
  if (Number.isFinite(input.attendantPayrollAnnual) && input.attendantPayrollAnnual < 0) negativeFieldNames.push('Payroll');
  if (Number.isFinite(input.ownerWeeklyHours) && input.ownerWeeklyHours < 0) negativeFieldNames.push('Owner Hours');
  if (typeof input.totalMachines === 'number' && Number.isFinite(input.totalMachines) && input.totalMachines < 0) negativeFieldNames.push('Total Machines');
  if (Number.isFinite(input.realEstateCapRatePct) && input.realEstateCapRatePct <= 0) negativeFieldNames.push('Building Cap Rate');
  if (negativeFieldNames.length > 0) {
    checks.push({
      id: 'negative_input_rejected',
      severity: 'danger',
      title: `Invalid Negative / Non-Positive Input (${negativeFieldNames.join(', ')})`,
      metricLabel: `${negativeFieldNames.length} Invalid Field${negativeFieldNames.length > 1 ? 's' : ''}`,
      detail: `Negative or non-positive values were detected in: ${negativeFieldNames.join(', ')}. Valuation inputs must be positive figures — correct these fields before relying on any output.`,
      actionHint: 'Replace negative figures with positive annual dollar amounts or counts.',
    });
  }

  // 0b. Flag huge outlier inputs BEFORE internal clamping (Pillar 4)
  const outlierBits: string[] = [];
  if (Number.isFinite(input.annualGrossRevenue) && input.annualGrossRevenue > 10_000_000) {
    outlierBits.push(`Gross $${Math.round(input.annualGrossRevenue).toLocaleString()} (> $10M single-store ceiling)`);
  }
  if (Number.isFinite(input.sellerReportedSde) && input.sellerReportedSde > 5_000_000) {
    outlierBits.push(`SDE $${Math.round(input.sellerReportedSde).toLocaleString()} (> $5M single-store ceiling)`);
  }
  if (typeof input.totalMachines === 'number' && Number.isFinite(input.totalMachines) && input.totalMachines > 400) {
    outlierBits.push(`${Math.round(input.totalMachines)} machines (> 400 single-store ceiling)`);
  }
  if (typeof input.buildingAppraisedValue === 'number' && Number.isFinite(input.buildingAppraisedValue) && input.buildingAppraisedValue > 25_000_000) {
    outlierBits.push(`Building appraisal $${Math.round(input.buildingAppraisedValue).toLocaleString()}`);
  }
  if (outlierBits.length > 0) {
    checks.push({
      id: 'outlier_huge_input',
      severity: 'warning',
      title: 'Outlier Single-Store Figure Detected (Verify Zeroes / Portfolio Scope)',
      metricLabel: 'Outlier Input Flagged',
      detail: `Entered values exceed typical single-store laundromat bounds: ${outlierBits.join('; ')}. Confirm there are no extra zeroes; single-store model bounds ($10M gross / $5M SBA 7(a) loan cap) apply.`,
      actionHint: 'Double-check whether you entered monthly vs. annual or multi-store portfolio totals.',
    });
  }

  // 0c. Machine subcounts vs totalMachines reconciliation check (Pillar 4)
  const optCheck = input.optionalAuditInputs;
  const subNew = typeof optCheck?.newMachinesCount === 'number' && optCheck.newMachinesCount > 0 ? Math.round(optCheck.newMachinesCount) : 0;
  const subOlderDry = typeof optCheck?.olderDryersCount === 'number' && optCheck.olderDryersCount > 0 ? Math.round(optCheck.olderDryersCount) : 0;
  const subOlderWash = typeof optCheck?.olderWashersCount === 'number' && optCheck.olderWashersCount > 0 ? Math.round(optCheck.olderWashersCount) : 0;
  const subOlderTotal =
    typeof optCheck?.olderMachinesCount === 'number' && optCheck.olderMachinesCount > 0
      ? Math.round(optCheck.olderMachinesCount)
      : subOlderDry + subOlderWash;
  const subSum = subNew + subOlderTotal;
  if (
    typeof input.totalMachines === 'number' &&
    Number.isFinite(input.totalMachines) &&
    input.totalMachines > 0 &&
    subSum > 0 &&
    subSum !== Math.round(input.totalMachines)
  ) {
    checks.push({
      id: 'machine_subcounts_mismatch',
      severity: 'warning',
      title: `Machine Breakdown (${subSum}) Does Not Equal Total Machines (${Math.round(input.totalMachines)})`,
      metricLabel: `${subSum} vs ${Math.round(input.totalMachines)} Machines`,
      detail: `Entered machine subcounts (${subNew} new + ${subOlderTotal} older = ${subSum}) do not match Total Machines (${Math.round(input.totalMachines)}). Update either Total Machines or the new/older breakdown so fleet math is exact.`,
      actionHint: 'Reconcile Total Machines with New + Older Washer/Dryer counts.',
    });
  }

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

  // 0d. SDE > Gross and Rent > Gross hard sanity flags (Pillar 4)
  if (rawSde > gross) {
    checks.push({
      id: 'sde_exceeds_gross',
      severity: 'danger',
      title: `SDE ($${Math.round(rawSde).toLocaleString()}) Exceeds Gross Revenue ($${Math.round(gross).toLocaleString()})`,
      metricLabel: `${pctOfBase(rawSde, gross).toFixed(0)}% SDE / Gross`,
      detail: `Net cash flow (SDE) cannot exceed total gross revenue ($${Math.round(gross).toLocaleString()}/yr). Check whether gross was entered monthly instead of annually, or whether Gross and SDE were swapped.`,
      actionHint: 'Verify both Gross Revenue and SDE are annual figures with Gross > SDE.',
    });
  }
  if (input.dealStructure === 'business_only' && rent >= gross) {
    checks.push({
      id: 'rent_exceeds_gross',
      severity: 'danger',
      title: `Annual Rent ($${Math.round(rent).toLocaleString()}) Meets or Exceeds Gross Revenue ($${Math.round(gross).toLocaleString()})`,
      metricLabel: `${pctOfBase(rent, gross).toFixed(0)}% Rent / Gross`,
      detail: `Annual rent is 100% or more of total store revenue. Confirm whether Gross was entered monthly or whether Rent was multiplied twice.`,
      actionHint: 'Verify monthly vs. annual rent and gross revenue inputs.',
    });
  }

  const rentBasis: BovSdeRentBasis = input.sdeRentBasis ?? 'after_rent';
  const rentPct = pctOfBase(rent, gross);
  const effectiveAfterRentSde =
    rentBasis === 'before_rent' ? Math.max(0, rawSde - rent) : rawSde;
  const rawSdeMarginPct = pctOfBase(rawSde, gross);
  const afterRentSdeMarginPct = pctOfBase(effectiveAfterRentSde, gross);
  const monthlyRent = Math.round(rent / 12);

  // 1. Rent % of Gross warning / danger flag
  if (input.dealStructure === 'business_only' && rent > 0) {
    if (rentPct >= 25) {
      const rent25Verb = rentPct > 25.05 ? 'exceeds' : 'is at/above';
      checks.push({
        id: 'rent_burden_high',
        severity: 'danger',
        title: `High Rent Burden (${rentPct.toFixed(1)}% of Gross)`,
        metricLabel: `${rentPct.toFixed(1)}% Rent / Gross`,
        detail:
          rentPct > 27
            ? `$${Math.round(rent).toLocaleString()}/yr ($${monthlyRent.toLocaleString()}/mo) on $${Math.round(gross).toLocaleString()} gross exceeds the 20% Doctrine target and 27% severe rent-trap threshold, enforcing the hard ${BOV_RENT_TRAP_MULTIPLE_CAP.toFixed(2)}x leased cap.`
            : `$${Math.round(rent).toLocaleString()}/yr ($${monthlyRent.toLocaleString()}/mo) on $${Math.round(gross).toLocaleString()} gross exceeds the 20% Doctrine target and ${rent25Verb} the 25% buyer/SBA alert threshold. High occupancy compresses multiple & DSCR unless rent is renegotiated or gross rises.`,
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
      metricLabel: `${pctOfBase(rawSde + rent, gross).toFixed(0)}% Combined`,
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

  // 4. Rent-to-SDE burden check (e.g., $60k rent vs $76.6k SDE = 78.3%, or $28.8k vs $24k = 120%)
  if (input.dealStructure === 'business_only' && rent > 0 && effectiveAfterRentSde > 0) {
    const rentToSdePct = pctOfBase(rent, effectiveAfterRentSde);
    if (rentToSdePct >= 70) {
      checks.push({
        id: 'rent_to_sde_high',
        severity: rentToSdePct >= 100 ? 'danger' : 'warning',
        title: `Heavy Rent-to-SDE Burden (Rent = ${rentToSdePct.toFixed(0)}% of SDE)`,
        metricLabel: `Rent = ${rentToSdePct.toFixed(0)}% of SDE`,
        detail: `Annual rent ($${Math.round(rent).toLocaleString()}) equals ${rentToSdePct.toFixed(1)}% of after-rent SDE ($${Math.round(effectiveAfterRentSde).toLocaleString()}). Any 10% revenue dip hits operator cash flow sharply.`,
      });
    }
  }

  // 4b. Market-Calibrated Margin Sanity Check (#15): cross-check implied non-rent operating costs against market floor
  if (input.dealStructure === 'business_only' && gross > 0 && effectiveAfterRentSde > 0) {
    const impliedOtherCosts = gross - rent - effectiveAfterRentSde;
    const impliedOtherCostsPct = pctOfBase(impliedOtherCosts, gross);
    const tariffTier = deriveUtilityBenchmarkTier(input.locationQuery);
    const minOperatingFloorPct =
      tariffTier === 'High Tariff' ? 34 : tariffTier === 'Moderate Tariff' ? 29 : 26;
    const hasVerifiedPnlOrUtilities =
      input.optionalAuditInputs?.pnlProvided === true ||
      (typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0) ||
      (input.annualUtilities > 0 && input.attendantPayrollAnnual > 0);
    if (
      !isExampleBovInput(input) &&
      !hasVerifiedPnlOrUtilities &&
      impliedOtherCostsPct >= 0 &&
      impliedOtherCostsPct < minOperatingFloorPct &&
      afterRentSdeMarginPct >= 38
    ) {
      checks.push({
        id: 'margin_unrealistic_for_market',
        severity: 'warning',
        title: `SDE Looks High for This Rent & Market (${afterRentSdeMarginPct.toFixed(0)}% Margin)`,
        metricLabel: `Only ${impliedOtherCostsPct.toFixed(0)}% Left for All Other Costs`,
        detail: `After ${rentPct.toFixed(0)}% rent and ${afterRentSdeMarginPct.toFixed(0)}% SDE, only ${impliedOtherCostsPct.toFixed(1)}% ($${Math.round(impliedOtherCosts).toLocaleString()}/yr) remains for utilities, insurance, repairs, supplies, and payroll (market floor ~${minOperatingFloorPct}% in a ${tariffTier.toLowerCase()} market). Verify with a P&L or tax return — valuation range widened accordingly.`,
        actionHint: 'Upload a 12-month P&L or enter actual utilities, payroll, insurance, and repairs.',
      });
    }
  }

  // 4c. SDE After Loan Payment without loan payment entered (#12)
  if (
    input.sdeDebtBasis === 'after_loan' &&
    (!input.existingAnnualLoanPayments || input.existingAnnualLoanPayments <= 0)
  ) {
    checks.push({
      id: 'sde_after_loan_missing_payment',
      severity: 'warning',
      title: 'SDE Marked "After Loan Payment" — Enter Your Loan Payment to Add It Back',
      metricLabel: 'Loan Payment Missing',
      detail:
        'Buyers do not assume your existing equipment or business loan (you pay it off at closing). Enter your monthly or annual loan payment so it is added back to SDE — omitting it can cut your valuation in half.',
      actionHint: 'Enter your current monthly machine/business loan payment under Step 3.',
    });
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

    const enteredMarketRent =
      typeof input.marketRentAnnual === 'number' && Number.isFinite(input.marketRentAnnual) && input.marketRentAnnual > 0
        ? input.marketRentAnnual
        : 0;
    const enteredReNoi =
      Number.isFinite(input.realEstateNoiAnnual) && input.realEstateNoiAnnual > 0
        ? input.realEstateNoiAnnual
        : 0;

    if (enteredMarketRent > 0 && enteredReNoi > 0) {
      if (rentBasis === 'after_rent') {
        checks.push({
          id: 'market_rent_ignored_after_rent',
          severity: 'warning',
          title: `Entered Market Rent ($${Math.round(enteredMarketRent).toLocaleString()}/yr) Is Not Deducted While "SDE Is AFTER Rent" Is Selected`,
          metricLabel: 'Market Rent Idle',
          detail: `Because you entered Building NNN NOI ($${Math.round(enteredReNoi).toLocaleString()}/yr) and marked SDE as AFTER rent, the engine capitalized Building NOI directly and did not subtract Market Rent ($${Math.round(enteredMarketRent).toLocaleString()}/yr) from SDE. If your SDE is before paying yourself market rent, switch to "SDE is BEFORE rent" so Market Rent is recast cleanly.`,
          actionHint: 'Switch to "SDE is BEFORE rent" if SDE includes imputed owner rent, or clear Market Rent if NOI already governs.',
        });
      } else if (Math.abs(enteredMarketRent - enteredReNoi) / Math.max(1, enteredReNoi) > 0.15) {
        checks.push({
          id: 'market_rent_noi_mismatch',
          severity: 'warning',
          title: `Market Rent ($${Math.round(enteredMarketRent).toLocaleString()}/yr) Differs From Building NNN NOI ($${Math.round(enteredReNoi).toLocaleString()}/yr)`,
          metricLabel: `${Math.round(pctOfBase(Math.abs(enteredMarketRent - enteredReNoi), enteredReNoi))}% Gap`,
          detail: `Building value capitalizes entered NNN NOI ($${Math.round(enteredReNoi).toLocaleString()}/yr), while before-rent SDE deducts Market Rent ($${Math.round(enteredMarketRent).toLocaleString()}/yr). Confirm whether non-laundromat tenant income or landlord expenses explain the gap.`,
          actionHint: 'Align Market Rent and Building NNN NOI unless the building has additional retail/apartment tenants.',
        });
      }
    }
  }

  return { checks, requiresRentBasisChoice };
}

export const BOV_ENGINE_VERSION = 'v6.5';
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

/**
 * Display ceiling for "percent of a base" readouts (percent of gross, percent
 * of SDE, percent of NOI, …). A real laundromat ratio never legitimately
 * exceeds a few hundred percent; anything larger is a near-zero denominator
 * artifact (e.g. SDE $138,000 against $1 of gross printed "13800000.0%").
 * Every threshold comparison in this engine tops out at 100%, so capping the
 * stored ratio at 999.9 preserves all decision logic while guaranteeing no
 * surface — UI, PDF, or email — can ever render a five-figure percent.
 */
export const PCT_OF_BASE_DISPLAY_CAP = 999.9;

/**
 * Safe percent-of-base: returns 0 when the base is zero/negative/non-finite
 * (never NaN/Infinity), and caps the result at PCT_OF_BASE_DISPLAY_CAP.
 */
export function pctOfBase(numerator: number, base: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(base) || base <= 0) return 0;
  const pct = (numerator / base) * 100;
  if (!Number.isFinite(pct)) return 0;
  return Math.min(pct, PCT_OF_BASE_DISPLAY_CAP);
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
  rangeDriversNote: string;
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
  const reCapRate = clamp(input.realEstateCapRatePct, 4.0, 12.0);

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
  const newMachinesCount =
    typeof opt?.newMachinesCount === 'number' && Number.isFinite(opt.newMachinesCount) && opt.newMachinesCount > 0
      ? Math.round(clamp(opt.newMachinesCount, 0, 300))
      : 0;
  const olderDryersCount =
    typeof opt?.olderDryersCount === 'number' && Number.isFinite(opt.olderDryersCount) && opt.olderDryersCount > 0
      ? Math.round(clamp(opt.olderDryersCount, 0, 300))
      : 0;
  const olderWashersCount =
    typeof opt?.olderWashersCount === 'number' && Number.isFinite(opt.olderWashersCount) && opt.olderWashersCount > 0
      ? Math.round(clamp(opt.olderWashersCount, 0, 300))
      : 0;
  const olderMachinesCount =
    typeof opt?.olderMachinesCount === 'number' && Number.isFinite(opt.olderMachinesCount) && opt.olderMachinesCount > 0
      ? Math.round(clamp(opt.olderMachinesCount, 0, 300))
      : olderDryersCount + olderWashersCount;
  const hasMixedFleet = newMachinesCount > 0 || olderMachinesCount > 0;
  const mixedFleetSum = newMachinesCount + olderMachinesCount;

  const hasExplicitMachineCount =
    (typeof input.totalMachines === 'number' && Number.isFinite(input.totalMachines) && input.totalMachines >= 10) ||
    mixedFleetSum >= 10;
  const equipmentAgeConfirmed = Boolean(
    isExampleStore || input.equipmentAgeConfirmed === true || hasMixedFleet
  );
  const highSpeedMixConfirmed = Boolean(
    isExampleStore || input.highSpeedMixConfirmed === true || highSpeedPct > 0
  );
  const hasMachineAudit =
    isExampleStore ||
    hasExplicitMachineCount ||
    hasMixedFleet ||
    equipmentAgeConfirmed ||
    highSpeedMixConfirmed ||
    opt?.machineAuditProvided === true ||
    opt?.machineSerialsProvided === true;

  const estimatedMachineCount = hasExplicitMachineCount
    ? Math.round(clamp(input.totalMachines && input.totalMachines >= 10 ? input.totalMachines : mixedFleetSum, 10, 300))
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
  //    + Existing Loan Payment Add-Back (if SDE entered AFTER loan payments)
  //    + Verified Add-Backs − Excess Owner Labor (>15 hrs/wk)
  //    − 6% Maintenance Reserve ONLY if P&L excludes repairs/parts (avoids double-deduction)
  // ------------------------------------------------------------------
  const sdeDebtBasis: BovSdeDebtBasis = input.sdeDebtBasis ?? 'before_loan';
  const loanPaymentAddBackAnnual =
    sdeDebtBasis === 'after_loan' &&
    typeof input.existingAnnualLoanPayments === 'number' &&
    Number.isFinite(input.existingAnnualLoanPayments) &&
    input.existingAnnualLoanPayments > 0
      ? Math.round(clamp(input.existingAnnualLoanPayments, 0, Math.max(gross, 5_000_000)))
      : 0;
  const imputedMarketRentDeduction =
    sdeRentBasis === 'before_rent'
      ? Math.round(
          input.dealStructure === 'business_and_real_estate'
            ? resolvedMarketRentForRe
            : rawEnteredRent
        )
      : 0;
  const sellerSde = Math.max(0, rawSellerSde + loanPaymentAddBackAnnual - imputedMarketRentDeduction);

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
  const normalizedSdeMarginPct = pctOfBase(normalizedSde, gross);

  const rentToRevenuePct = pctOfBase(annualRent, gross);
  const utilityToRevenuePct = pctOfBase(annualUtilities, gross);
  const payrollToRevenuePct = pctOfBase(attendantPayroll, gross);

  // ------------------------------------------------------------------
  // 2. DYNAMIC CLEANBI™ MULTIPLE (M_CLEANBI — Base 3.50x, Clamped 2.40x–5.25x)
  // ------------------------------------------------------------------
  const modifiers: BovMultipleModifier[] = [];

  // 2a. Demand & Pricing Power (Census ACS + HUD SAFMR + Walk Score — DEMAND ONLY, never double-counts rivals!)
  // When no live demand source has answered yet, multiple stays strictly 0.00x (no invented demand penalty or bonus).
  const catchmentSignal = enrichment?.signals.catchment ?? null;
  const catchmentScore = catchmentSignal?.indexScore ?? null;
  const highRenterAndWalk =
    catchmentSignal !== null &&
    effectiveRenterPct > 60 &&
    effectiveWalkScore !== null &&
    effectiveWalkScore > 75;
  const hudPremium = catchmentSignal?.vendPriceCeilingIndex === 'Premium';
  const vendCeiling = catchmentSignal?.vendPriceCeilingIndex ?? 'Standard';
  const isSuburbanDriveUp = effectiveWalkScore !== null && effectiveWalkScore < 65;
  const stateRenterBase = stateCal?.baselineRenterPct ?? 42;
  const strongRelativeRenterCorridor = effectiveRenterPct >= Math.min(58, stateRenterBase + 10);
  let demandDelta = 0;
  let demandLabel = 'Demand & Pricing Power (Pending Live Sources — Neutral)';
  let demandDetail =
    'No live Census ACS / HUD FMR / Walk Score data returned yet. Multiple stays neutral (0.00x BENCHMARK) until sources answer.';

  if (catchmentSignal !== null) {
    if (highRenterAndWalk) {
      demandDelta = hudPremium ? 0.45 : 0.35;
    } else if (hudPremium && effectiveWalkScore !== null && effectiveWalkScore >= 75) {
      demandDelta = 0.3;
    } else if (effectiveRenterPct >= 55 || (catchmentScore !== null && catchmentScore >= 85)) {
      demandDelta = hudPremium ? 0.35 : 0.3;
    } else if (
      (catchmentScore !== null && catchmentScore >= 75 && vendCeiling !== 'Standard') ||
      (strongRelativeRenterCorridor && vendCeiling !== 'Standard')
    ) {
      demandDelta = 0.25;
    } else if (
      (catchmentScore !== null && catchmentScore >= 70) ||
      strongRelativeRenterCorridor
    ) {
      demandDelta = 0.1;
    } else if (catchmentScore !== null && catchmentScore >= 55) {
      demandDelta = 0;
    } else {
      demandDelta = -0.2;
    }
    const hudFmrTag = catchmentSignal.hudTwoBrFmr
      ? ` · HUD 2BR FMR $${catchmentSignal.hudTwoBrFmr.toLocaleString()}`
      : '';
    const walkTag =
      effectiveWalkScore !== null
        ? isSuburbanDriveUp
          ? ` · Drive-Up Corridor (Walk ${effectiveWalkScore})`
          : ` · Walk ${effectiveWalkScore}`
        : '';
    const demandSourcesTag =
      catchmentSignal.liveSources?.length > 0
        ? catchmentSignal.liveSources.join(' + ')
        : 'LIVE Catchment';
    demandLabel = `Demand & Pricing Power (${vendCeiling} · Catchment ${catchmentScore ?? effectiveCleanbiScore})`;
    demandDetail = `${effectiveRenterPct}% renters${walkTag}${hudFmrTag} (${vendCeiling} vend ceiling · Source: ${demandSourcesTag}).`;
  }
  modifiers.push({
    id: 'location_cleanbi',
    label: demandLabel,
    category: 'location',
    deltaMultiple: demandDelta,
    dollarImpact: Math.round(normalizedSde * demandDelta),
    tone: demandDelta > 0 ? 'positive' : demandDelta < 0 ? 'negative' : 'neutral',
    detail: demandDetail,
  });

  // 2b. Competitive Moat (Google Places + Distance Matrix — ONLY when live rival count answered!)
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
      ? `${rivalsWithin15} rivals within 1.5 miles; standard neighborhood competitive balance (Source: Google Places).`
      : 'Live competitor scan pending; neutral until address lookup completes.';

  if (rivalsWithin15 === null) {
    moatDelta = 0;
    moatLabel = 'Competition Not Yet Scanned (Neutral Pending Lookup)';
    moatDetail =
      'No live competitor count for this address yet. Multiple stays neutral rather than guessing rival saturation.';
  } else if (rivalsWithin15 >= 8 && (avgRivalRating === null || avgRivalRating >= 3.7)) {
    moatDelta = -0.25;
    moatLabel = `Heavy Competitive Saturation (${rivalsWithin15} Rivals ≤ 1.5 mi)`;
    moatDetail = `8+ modern rivals within 1.5 miles (avg ${avgRivalRating?.toFixed(1) ?? '4.0'}★ · Source: Google Places) compress pricing power.`;
  } else if (
    (nearestDriveMin !== null && nearestDriveMin > 7) ||
    (avgRivalRating !== null && avgRivalRating < 3.5) ||
    rivalsWithin15 <= 1
  ) {
    moatDelta = 0.3;
    moatLabel = 'Protected Competitive Moat (Google Places + Drive Time)';
    moatDetail =
      nearestDriveMin !== null && nearestDriveMin > 7
        ? `Nearest 4★+ rival is ${nearestDriveMin} min drive away (>7 min moat threshold · Source: Google Places/Routes).`
        : avgRivalRating !== null && avgRivalRating < 3.5
          ? `Nearby rivals average ${avgRivalRating.toFixed(1)}★ (<3.5★), creating immediate quality moat (Source: Google Places).`
          : `Only ${rivalsWithin15} rival within 1.5 miles shields store turns per day (Source: Google Places).`;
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

  // 2c. Lease & Occupancy Security — IDENTICAL business multiple logic in BOTH business-only and building modes!
  // V5 Item 6: Owned building value belongs solely in the Building Bucket (NOI ÷ cap rate). ZERO +0.40x fee-simple uplift!
  if (input.dealStructure === 'business_and_real_estate') {
    const hasBuildingFinancialBasis = Boolean(
      (Number.isFinite(input.realEstateNoiAnnual) && input.realEstateNoiAnnual > 0) ||
        (typeof input.buildingAppraisedValue === 'number' &&
          Number.isFinite(input.buildingAppraisedValue) &&
          input.buildingAppraisedValue > 0)
    );
    modifiers.push({
      id: 'real_estate_control',
      label: hasBuildingFinancialBasis
        ? 'Building Valued Separately (0.00x Business Multiple Uplift)'
        : 'Fee-Simple Real Estate (Pending NOI or Appraisal — Neutral)',
      category: 'lease',
      deltaMultiple: 0,
      dollarImpact: 0,
      tone: 'neutral',
      detail: hasBuildingFinancialBasis
        ? 'Owned real estate is valued separately in the Building Bucket (NOI ÷ cap rate or appraisal). Business multiple stays identical to business-only mode (0.00x fee-simple uplift) to prevent double-counting the building.'
        : 'Building NNN NOI or appraised value has not been entered yet — 0.00x added to business multiple.',
    });
  }
  {
    const leaseProvided =
      isExampleStore ||
      input.leaseTermConfirmed !== false ||
      (typeof opt?.exactLeaseYearsRemaining === 'number' && opt.exactLeaseYearsRemaining > 0);
    const leaseAssignVerified =
      isExampleStore || opt?.leaseAssignable === 'yes' || opt?.leaseAssignable === 'landlord_consent';
    const leaseOptionDetails = resolveLeaseOptionDetails(opt);
    const leaseOptionsVerified = isExampleStore || leaseOptionDetails.hasOptions;
    const leaseOptionAssumedSuffix = leaseOptionDetails.yearsPerOptionAssumed
      ? ` · ASSUMED ${DEFAULT_ASSUMED_LEASE_OPTION_YEARS} yrs/option`
      : '';
    const leasePaperCompliant =
      leaseProvided &&
      (input.leaseTermBand === '10_15' || input.leaseTermBand === '15_plus') &&
      leaseAssignVerified &&
      opt?.leaseDemolitionClause !== 'present';

    let leaseDelta = 0;
    let leaseLabel = 'Lease Term / Options (Not Provided — Neutral)';
    let leaseDetail =
      'Lease years, renewal options, assignability, and NNN terms were not provided yet. Add lease paperwork (+8% confidence) to verify SBA 10-year eligibility.';

    if (leaseProvided) {
      if (input.leaseTermBand === '15_plus') {
        leaseDelta = 0.35;
        leaseLabel = leasePaperCompliant
          ? `SBA-Compliant Lease (15+ Yrs${leaseOptionAssumedSuffix} · Assignable)`
          : `Lease Length Looks Lender-Friendly (15+ Yrs${leaseOptionAssumedSuffix} · Options/Assignability Unverified)`;
        leaseDetail = leasePaperCompliant
          ? `15+ years with verified assignability satisfies SBA SOP 50 10 8.1 and maximizes multi-store buyer demand.${leaseOptionDetails.yearsPerOptionAssumed ? ` Option block length was blank and defaulted to ASSUMED ${DEFAULT_ASSUMED_LEASE_OPTION_YEARS} yrs/option — confirm exact term in signed lease.` : ''}`
          : `Entered 15+ year length looks lender-friendly, but options, assignability, and NNN/demolition clauses are unverified until the signed lease is reviewed.${leaseOptionDetails.yearsPerOptionAssumed ? ` Option term defaulted to ASSUMED ${DEFAULT_ASSUMED_LEASE_OPTION_YEARS} yrs/option.` : ''}`;
      } else if (input.leaseTermBand === '10_15') {
        leaseDelta = leaseOptionsVerified ? 0.25 : 0.15;
        leaseLabel = leasePaperCompliant
          ? `SBA-Compliant Lease (10–15 Yrs${leaseOptionsVerified ? ' + Options' : ''}${leaseOptionAssumedSuffix} · Assignable)`
          : `Lease Length Looks Lender-Friendly (10–15 Yrs${leaseOptionsVerified ? ' + Options' : ''}${leaseOptionAssumedSuffix} · Assignability Unverified)`;
        leaseDetail = leasePaperCompliant
          ? `10–15 years with renewal options and confirmed assignability satisfies SBA SOP 50 10 8.1 10-year loan term matching.${leaseOptionDetails.yearsPerOptionAssumed ? ` Years per option was left blank — defaulted to ASSUMED ${DEFAULT_ASSUMED_LEASE_OPTION_YEARS} yrs/option (${leaseOptionDetails.optionCount}×${DEFAULT_ASSUMED_LEASE_OPTION_YEARS} yrs); confirm exact option term in signed lease.` : ''}`
          : `Entered 10–15 year lease${leaseOptionsVerified ? ' with options' : ''} looks lender-friendly (+${leaseDelta.toFixed(2)}x), but ${!leaseOptionsVerified ? 'renewal options, ' : ''}landlord assignability, and NNN/demolition terms are not verified yet — lenders require signed lease review before calling it SBA compliant.${leaseOptionDetails.yearsPerOptionAssumed ? ` Years per option was left blank — defaulted to ASSUMED ${DEFAULT_ASSUMED_LEASE_OPTION_YEARS} yrs/option (${leaseOptionDetails.optionCount}×${DEFAULT_ASSUMED_LEASE_OPTION_YEARS} yrs).` : ''}`;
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
    } else if (rentToRevenuePct >= 25) {
      const rent25Verb = rentToRevenuePct > 25.05 ? 'exceeds' : 'is at/above';
      modifiers.push({
        id: 'rent_ratio',
        label: `Rent Burden Notice (${rentToRevenuePct.toFixed(1)}% ≥ 25% · Already in SDE)`,
        category: 'occupancy',
        deltaMultiple: 0,
        dollarImpact: 0,
        tone: 'neutral',
        detail:
          sellerRentSf && benchmarkRentSf
            ? `Occupancy ${rent25Verb} 25% (~$${sellerRentSf}/sf vs. ~$${benchmarkRentSf}/sf NNN comp). Because SDE is already after rent, 0.00x multiple penalty is applied to avoid double-counting.`
            : `Rent at ${rentToRevenuePct.toFixed(1)}% of gross ${rent25Verb} the 25% SBA watch threshold. Because SDE is already after rent, 0.00x multiple penalty is applied to avoid double-counting.`,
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
  const localTariffNote =
    enrichment && typeof enrichment.signals?.utilitySolar?.electricCentsPerKwh === 'number'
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

  // 2e. Equipment Fleet Age, Mixed Fleet, 200G+ High-Speed Mix & Recent Remodel (#2, #3, #21, Round 4 #2)
  // NEVER invent weighted age, remaining life %, or high-spin claims when ages/extract are not provided!
  const effectiveMixedTotal = Math.max(estimatedMachineCount, mixedFleetSum, 1);
  const newFleetShare = hasMixedFleet ? clamp(newMachinesCount / effectiveMixedTotal, 0, 1) : 0;
  const hasExplicitNewAge =
    typeof opt?.newMachinesAgeYears === 'number' && Number.isFinite(opt.newMachinesAgeYears) && opt.newMachinesAgeYears >= 0;
  const hasExplicitOlderAge =
    typeof opt?.olderMachinesAgeYears === 'number' && Number.isFinite(opt.olderMachinesAgeYears) && opt.olderMachinesAgeYears > 0;
  const hasExplicitMixedAges = hasExplicitNewAge && hasExplicitOlderAge;
  const hasExplicitAnyFleetAge = Boolean(
    isExampleStore || input.equipmentAgeConfirmed === true || hasExplicitMixedAges
  );

  const newAgeYrs = hasExplicitNewAge ? clamp(opt!.newMachinesAgeYears!, 0, 10) : 2;
  const olderAgeYrs = hasExplicitOlderAge ? clamp(opt!.olderMachinesAgeYears!, 5, 25) : 10;
  const effectiveFleetAvgAgeYears = hasMixedFleet
    ? Number(((newMachinesCount * newAgeYrs + Math.max(0, effectiveMixedTotal - newMachinesCount) * olderAgeYrs) / effectiveMixedTotal).toFixed(1))
    : equipmentAgeConfirmed
      ? equipmentAgeBandToYears(input.equipmentAgeBand)
      : 7;

  let ageDelta = 0;
  if (hasMixedFleet) {
    if (newFleetShare >= 0.6) {
      ageDelta = 0.3;
    } else if (newFleetShare >= 0.35) {
      ageDelta = 0.15;
    } else if (hasExplicitMixedAges && effectiveFleetAvgAgeYears >= 12) {
      ageDelta = -0.25;
    } else {
      ageDelta = 0;
    }
  } else if (equipmentAgeConfirmed) {
    ageDelta =
      input.equipmentAgeBand === '0_4'
        ? 0.35
        : input.equipmentAgeBand === '5_9'
          ? 0.15
          : input.equipmentAgeBand === '10_14'
            ? -0.25
            : -0.55;
  }

  // Only score 200G+ extract mix when explicitly confirmed (never penalize blank default)
  const speedDelta = highSpeedMixConfirmed
    ? highSpeedPct >= 50
      ? 0.2
      : highSpeedPct >= 25
        ? 0.05
        : -0.15
    : 0;

  const combinedEquipDelta = Number((ageDelta + speedDelta).toFixed(2));
  const fleetDepreciationAudit = evaluateAssetWeightedFleetDepreciation({
    totalMachines: hasMachineAudit && hasExplicitAnyFleetAge ? Math.max(10, estimatedMachineCount || 36) : 0,
    averageAgeYears: effectiveFleetAvgAgeYears,
    highSpeed200GMixPct: highSpeedMixConfirmed ? highSpeedPct : 0,
  });
  // Round 4 #2: NEVER invent "67% remaining life" when machine ages were not provided!
  const fleetRemainingLifePct =
    hasMachineAudit && hasExplicitAnyFleetAge
      ? Math.max(
          10,
          fleetDepreciationAudit.assetWeightedRemainingLifePct ||
            estimateFleetRemainingLifePct(input.equipmentAgeBand, highSpeedMixConfirmed ? highSpeedPct : 0)
        )
      : 0;

  const equipLabel = hasMixedFleet
    ? `Mixed Fleet (${newMachinesCount} new / ${Math.max(0, effectiveMixedTotal - newMachinesCount)} older · ${Math.round(newFleetShare * 100)}% new)`
    : equipmentAgeConfirmed
      ? `Fleet Age (${input.equipmentAgeBand.replace('_', '–').replace('plus', '+')} yrs · ${fleetRemainingLifePct}% life)${highSpeedMixConfirmed ? ` & ${Math.round(highSpeedPct)}% 200G+` : ''}`
      : hasExplicitMachineCount
        ? `${estimatedMachineCount} Machines Entered (Fleet Age & 200G+ Not Provided — Neutral)`
        : 'Equipment Fleet (Not Provided — Machine Audit Owed)';

  const olderPartsSummary =
    olderDryersCount > 0 || olderWashersCount > 0
      ? `${olderDryersCount} older dryers, ${olderWashersCount} older washers`
      : `${Math.max(0, effectiveMixedTotal - newMachinesCount)} older machines`;

  const equipDetail = hasMixedFleet
    ? `Mixed fleet: ${newMachinesCount} newer machines${hasExplicitNewAge ? ` (${newAgeYrs} yrs entered)` : ''} + ${olderPartsSummary}${hasExplicitOlderAge ? ` (${olderAgeYrs} yrs entered)` : ''}${hasExplicitMixedAges ? ` (${effectiveFleetAvgAgeYears} yr weighted age from entered ages)` : ' (machine ages not provided)'}. Majority-new count (${Math.round(newFleetShare * 100)}% new) earns +${ageDelta.toFixed(2)}x quality credit from entered machine counts.${!highSpeedMixConfirmed ? ' 200G+ extract share not provided (neutral).' : ` ${Math.round(highSpeedPct)}% 200G+ extract entered.`}`
    : !equipmentAgeConfirmed
      ? hasExplicitMachineCount
        ? `Machine count (${estimatedMachineCount}) was entered, but fleet age and 200G+ extract class were left blank. Multiple stays neutral until you add fleet age (+3% confidence).`
        : 'Machine count, age, and serial numbers were not provided; multiple stays neutral and CapEx haircut is not guessed.'
      : input.equipmentAgeBand === '0_4' || input.equipmentAgeBand === '5_9'
        ? `Entered fleet age (${input.equipmentAgeBand.replace('_', '–')} yrs · ~${fleetDepreciationAudit.assetWeightedRemainingLifeYears} yrs est. remaining life) minimizes near-term buyer CapEx.`
        : `Entered fleet age (${fleetRemainingLifePct}% est. remaining life · ${fleetDepreciationAudit.assetWeightedRemainingLifeYears} yrs) drives $${fleetDepreciationAudit.total24MonthCapExReserveUsd.toLocaleString()} in 24-mo CapEx reserves.`;

  modifiers.push({
    id: 'equipment_fleet',
    label: equipLabel,
    category: 'equipment',
    deltaMultiple: combinedEquipDelta,
    dollarImpact: Math.round(normalizedSde * combinedEquipDelta),
    tone: combinedEquipDelta > 0 ? 'positive' : combinedEquipDelta < 0 ? 'negative' : 'neutral',
    detail: equipDetail,
  });

  // 2e-2. Recent Remodel / Leasehold Buildout CapEx Credit (#3, #21 — capped with fleet so zero double-count)
  const remodelCostUsd =
    typeof opt?.recentRemodelCostUsd === 'number' && Number.isFinite(opt.recentRemodelCostUsd) && opt.recentRemodelCostUsd > 0
      ? Math.round(opt.recentRemodelCostUsd)
      : 0;
  const remodelYear =
    typeof opt?.recentRemodelYear === 'number' && Number.isFinite(opt.recentRemodelYear) && opt.recentRemodelYear >= 1990
      ? Math.round(opt.recentRemodelYear)
      : null;
  if (remodelCostUsd > 0) {
    const currentYear = new Date().getFullYear();
    const yearsSinceRemodel = remodelYear !== null ? Math.max(0, currentYear - remodelYear) : null;
    const isRecentRemodel = yearsSinceRemodel === null ? true : yearsSinceRemodel <= 5;
    // Cap combined fleet+remodel multiple credit at +0.50x so major remodel + majority-new fleet carry full weight without uncapped stacking
    const rawRemodelDelta =
      !isRecentRemodel ? 0 : remodelCostUsd >= 50_000 ? 0.2 : remodelCostUsd >= 15_000 ? 0.1 : 0;
    const maxRemainingRemodelHeadroom = Math.max(0, Number((0.5 - Math.max(0, combinedEquipDelta)).toFixed(2)));
    const remodelDelta = Number(Math.min(rawRemodelDelta, maxRemainingRemodelHeadroom).toFixed(2));
    const remodelYearNote =
      remodelYear !== null
        ? ` (${remodelYear})`
        : ' (remodel year not provided — ASSUMED recent until invoice/year added)';
    modifiers.push({
      id: 'recent_remodel',
      label: `Recent Remodel ($${Math.round(remodelCostUsd / 1000)}k${remodelYear ? ` · ${remodelYear}` : ' · Year Not Provided'})`,
      category: 'equipment',
      deltaMultiple: remodelDelta,
      dollarImpact: Math.round(normalizedSde * remodelDelta),
      tone: remodelDelta > 0 ? 'positive' : 'neutral',
      detail:
        remodelDelta > 0
          ? `$${remodelCostUsd.toLocaleString()} remodel${remodelYearNote} earns +${remodelDelta.toFixed(2)}x multiple quality (capped with fleet credit so equipment isn't double-counted). Buyers still price off verified SDE first, so remodel lifts buyer confidence & prevents CapEx retrades rather than adding dollar-for-dollar.`
          : `$${remodelCostUsd.toLocaleString()} remodel${remodelYearNote} noted (0.00x extra multiple added: ${!isRecentRemodel ? 'remodel is >5 years old' : 'fleet credit already at +0.35x cap to avoid double-counting'}). Buyers value proven cash flow first.`,
    });
  }

  // 2f. Operations & Telemetry (Neutral when optional owner hours & verification proof not provided)
  const opsProvided =
    isExampleStore ||
    input.ownerInvolvementConfirmed === true ||
    input.revenueVerificationConfirmed === true ||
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
    : 'Operations & Verification (Not Provided — ASSUMED Neutral)';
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

  // 2g. Bankable Cash-Flow Scale Tier (replaces removed double-counted "Thin Cushion" penalty!)
  // V5 Rule 1: Never double-count thin SDE margin against a value that is already SDE × multiple.
  // Instead, SBA-scale cash flow ($50k+ Recast SDE) earns +0.10x for deeper lender/operator liquidity.
  if (normalizedSde >= 50_000) {
    modifiers.push({
      id: 'sde_scale_tier',
      label: 'Bankable Cash-Flow Scale ($50k+ SDE)',
      category: 'operations',
      deltaMultiple: 0.1,
      dollarImpact: Math.round(normalizedSde * 0.1),
      tone: 'positive',
      detail: `Recast SDE of $${Math.round(normalizedSde).toLocaleString()}/yr clears the $50k operator/SBA liquidity tier (+0.10x vs. micro-stores).`,
    });
  }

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
  // 3. ASSET-WEIGHTED 24-MONTH CAPEX HAIRCUT (Only when fleet age confirmed & aged — NEVER on majority-new fleet)
  // ------------------------------------------------------------------
  const fleetIsAgedForHaircut = hasMixedFleet
    ? newFleetShare < 0.5 && effectiveFleetAvgAgeYears >= 10
    : equipmentAgeConfirmed && (input.equipmentAgeBand === '10_14' || input.equipmentAgeBand === '15_plus');
  const retoolCapexDeduction =
    !hasMachineAudit || !fleetIsAgedForHaircut
      ? 0
      : roundToThousand(fleetDepreciationAudit.total24MonthCapExReserveUsd);

  // ------------------------------------------------------------------
  // 4. REAL ESTATE VALUATION (Explicit Appraisal OR Market NNN NOI ÷ Cap Rate)
  // ------------------------------------------------------------------
  const parcelMarketVal = enrichment?.signals.buildingLease.marketTotalValue ?? null;
  // Pillar 3: Never invent building value from marketRentAnnual when realEstateNoiAnnual is $0 / not provided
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
  // Liquidation floor (55% of in-place depreciated FMV) prevents $0 pricing on zero-SDE stores
  // without overriding cash-flow multiple pricing on profitable leased stores with new machines.
  const liquidationAssetFloor =
    hasMachineAudit && (equipmentAgeConfirmed || hasMixedFleet)
      ? roundToThousand(fleetDepreciationAudit.totalDepreciatedFmvUsd * 0.55)
      : 0;
  const businessValueTarget = Math.max(
    normalizedSde > 0 ? liquidationAssetFloor : 0,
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
        ? Number(pctOfBase(cardDeposits, gross).toFixed(1))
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

  // Round 4 #5: Range widens on implausible margin or thin rent-to-SDE cushion, narrows on water/tax proof!
  const provenByPhysicsOrTax =
    waterPhysicsAudit?.status === 'verified_match' || taxCardTieOut?.status === 'lender_verified';
  const physicsOrTaxDiscrepancy =
    waterPhysicsAudit?.status === 'overstated_revenue_risk' ||
    taxCardTieOut?.status === 'discrepancy_flagged';
  const lowUtilitySpreadPenalty =
    triggersLowUtilityHaircut && !provenByPhysicsOrTax ? 6 : 0;

  // Detect implausible margin (mirrors sanity check #15) and thin rent-to-SDE cushion
  const impliedOtherCostsPctCore =
    gross > 0 && normalizedSde > 0 ? ((gross - annualRent - normalizedSde) / gross) * 100 : 100;
  const minOperatingFloorPctCore =
    effectiveTariffTier === 'High Tariff' ? 34 : effectiveTariffTier === 'Moderate Tariff' ? 29 : 26;
  const hasVerifiedPnlOrUtilCore =
    opt?.pnlProvided === true ||
    (typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0) ||
    (annualUtilities > 0 && attendantPayroll > 0);
  const hasImplausibleMarginCore =
    !isExampleStore &&
    input.dealStructure === 'business_only' &&
    !hasVerifiedPnlOrUtilCore &&
    !provenByPhysicsOrTax &&
    impliedOtherCostsPctCore >= 0 &&
    impliedOtherCostsPctCore < minOperatingFloorPctCore &&
    normalizedSdeMarginPct >= 38;
  const hasThinRentCushionCore =
    !isExampleStore &&
    input.dealStructure === 'business_only' &&
    annualRent > 0 &&
    normalizedSde > 0 &&
    annualRent >= normalizedSde;

  const implausibleMarginSpreadPenalty = hasImplausibleMarginCore ? 4 : 0;
  const thinCushionSpreadPenalty = hasThinRentCushionCore && !provenByPhysicsOrTax ? 2 : 0;

  const baseSpread = provenByPhysicsOrTax
    ? 8
    : input.revenueVerification === 'utility_card_verified'
      ? 8
      : input.revenueVerification === 'hybrid_partial'
        ? 10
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
  const rawConfidenceSpreadPct = Math.min(
    24,
    baseSpread +
      lowUtilitySpreadPenalty +
      (physicsOrTaxDiscrepancy ? 4 : 0) +
      partialLiveDataPenalty +
      implausibleMarginSpreadPenalty +
      thinCushionSpreadPenalty
  );

  // Layman-friendly explanation of what widened or narrowed the valuation range (Round 4 #5)
  const rangeDriverBits: string[] = [];
  if (provenByPhysicsOrTax || input.revenueVerification === 'utility_card_verified') {
    rangeDriverBits.push('narrowed to ±8% by verified water-bill, tax-return, or card deposit proof');
  } else if (input.revenueVerification === 'unverified_cash') {
    rangeDriverBits.push('widened to ±20% because books are unverified cash');
  }
  if (implausibleMarginSpreadPenalty > 0) {
    rangeDriverBits.push(
      `widened +${implausibleMarginSpreadPenalty}% because reported SDE margin (${normalizedSdeMarginPct.toFixed(0)}%) looks high for this market without a P&L or tax return`
    );
  }
  if (thinCushionSpreadPenalty > 0) {
    rangeDriverBits.push(
      `widened +${thinCushionSpreadPenalty}% because annual rent exceeds 100% of SDE (thin cushion for revenue dips)`
    );
  }
  if (lowUtilitySpreadPenalty > 0) {
    rangeDriverBits.push(`widened +${lowUtilitySpreadPenalty}% because utilities sit below tariff floor without water-bill proof`);
  }
  if (physicsOrTaxDiscrepancy) {
    rangeDriverBits.push('widened +4% because water/tax records diverged from claimed P&L');
  }
  if (partialLiveDataPenalty > 0) {
    rangeDriverBits.push(`widened +${partialLiveDataPenalty}% because some live market sources were unavailable`);
  }
  const rangeDriversNote =
    rangeDriverBits.length > 0
      ? `Range (±${rawConfidenceSpreadPct}%) ${rangeDriverBits.join('; ')}.${!provenByPhysicsOrTax ? ' Add 12 months of water bills or a filed tax return to narrow the range to ±8%.' : ''}`
      : `Standard ±${rawConfidenceSpreadPct}% valuation range. Add 12 months of water bills or a filed tax return to narrow the range to ±8%.`;

  // Pillar 2 & 3: Exact symmetric range (value ± confidenceSpreadPct%) so midpoint === (low + high) / 2,
  // and Total Business + Building range = businessValueLow + realEstateValue to businessValueHigh + realEstateValue!
  const confidenceSpreadPct = rawConfidenceSpreadPct;
  const businessSpreadDeltaUsd =
    businessValueTarget > 0
      ? Math.max(1_000, roundToThousand(businessValueTarget * (confidenceSpreadPct / 100)))
      : 0;
  const rawBusinessLow = businessValueTarget - businessSpreadDeltaUsd;
  const businessValueLow = normalizedSde > 0 ? Math.max(0, rawBusinessLow) : 0;
  const businessValueHigh = normalizedSde > 0 ? businessValueTarget + businessSpreadDeltaUsd : 0;
  const isAsymmetricFloored = normalizedSde > 0 && rawBusinessLow < 0;
  const finalRangeDriversNote = isAsymmetricFloored
    ? `${rangeDriversNote} Note: low end is floored at $0 (asymmetric downside).`
    : rangeDriversNote;
  const asIsLow = businessValueLow + realEstateValue;
  const asIsHigh = businessValueHigh + realEstateValue;

  return {
    sdeBreakdown: {
      sellerReportedSde: Math.round(rawSellerSde),
      sdeRentBasis,
      sdeDebtBasis,
      loanPaymentAddBackAnnual,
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
    rangeDriversNote: finalRangeDriversNote,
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
        ? `Scenario assumption calibrated to ${hudLive ? 'live' : 'benchmark'} HUD 2BR FMR ($${hudTwoBrFmrUsed.toLocaleString()}/mo) across ${affectedWashers} mid/large washers — optional, uncheck if wrong`
        : 'Enter machine count & vend prices in Optional Audit Boxes to model vend lift — zero washer turns invented',
      annualSdeLiftUsd: vendAnnualSdeLift,
      exitPriceLiftUsd: finalVendExitLift,
      estimatedCostUsd: hasMachineCount ? 600 : 0,
      appliedByDefault: isExampleStore && hasMachineCount,
      applicable: hasMachineCount && activeSde > 0,
      metricsNote: hasMachineCount
        ? `ASSUMPTION (unchecked by default): ${affectedWashers} washers × 3.4 TPD × +$${recommendedVendLiftPerTurn.toFixed(2)} (88% SDE flow-through${opCapScale < 1 ? '; capped to store scale' : ''})`
        : 'Not provided — enter machine count & vend prices to unlock',
    },
    {
      id: 'wdf_scale',
      label: hasWdfContext
        ? `Scale Wash-Dry-Fold (${wdfTargetLbsPerShift} lbs/shift @ $${wdfRecommendedPricePerLb.toFixed(2)}/lb)`
        : 'Wash-Dry-Fold Expansion (Not Provided)',
      subtitle: hasWdfContext
        ? `Scenario assumption at ${WDF_BREAK_EVEN_LBS_PER_SHIFT} lbs/shift break-even (+${netProfitableLbsPerShift} profitable lbs/shift × 312 days) — optional, do not double-count with Pre-Listing Fixes`
        : 'Enter WDF status/revenue in Optional Audit Boxes to model WDF expansion — zero lift invented',
      annualSdeLiftUsd: wdfAnnualSdeLift,
      exitPriceLiftUsd: finalWdfExitLift,
      estimatedCostUsd: hasWdfContext ? 4_500 : 0,
      appliedByDefault: isExampleStore && hasWdfContext,
      applicable: hasWdfContext && activeSde > 0,
      metricsNote: hasWdfContext
        ? `ASSUMPTION (unchecked by default): ${WDF_BREAK_EVEN_LBS_PER_SHIFT} lbs/shift break-even · $${wdfContributionPerLb.toFixed(2)}/lb net margin`
        : 'Not provided — enter WDF details to unlock',
    },
    {
      id: 'lease_extension',
      label: needsLeaseExtension
        ? 'Extend Lease Options to 10+ Years (Eliminate −0.65x Non-SBA Haircut)'
        : input.dealStructure === 'business_and_real_estate'
          ? 'Owner-Occupied Real Estate (No Lease Extension Needed)'
          : !leaseConfirmed
            ? 'Lease Term Remaining (Not Provided — Lenders Will Ask)'
            : (isExampleStore ||
                ((input.optionalAuditInputs?.leaseAssignable === 'yes' ||
                  input.optionalAuditInputs?.leaseAssignable === 'landlord_consent') &&
                  input.optionalAuditInputs?.leaseDemolitionClause !== 'present'))
              ? 'Lease Verified SBA 10+ Yr Compliant (No Haircut Active)'
              : 'Lease Length Looks Lender-Friendly — Options & Assignability Unverified',
      subtitle: needsLeaseExtension
        ? 'Unlocks SBA 7(a) 10-year buyer pool and removes cash-only multiple compression'
        : input.dealStructure === 'business_and_real_estate'
          ? 'Fee-simple real estate qualifies for 25-year SBA 7(a)/504 financing (subject to MAI appraisal)'
          : !leaseConfirmed
            ? 'Enter remaining lease years, renewal options & assignability in Optional Audit Boxes (+8% confidence)'
            : (isExampleStore ||
                ((input.optionalAuditInputs?.leaseAssignable === 'yes' ||
                  input.optionalAuditInputs?.leaseAssignable === 'landlord_consent') &&
                  input.optionalAuditInputs?.leaseDemolitionClause !== 'present'))
              ? 'Signed lease length + assignability satisfy SBA SOP 50 10 8.1 term matching'
              : 'Length meets the 10-year timeline, but renewal options, landlord assignability, and NNN/demolition clauses still need paperwork verification',
      annualSdeLiftUsd: 0,
      exitPriceLiftUsd: finalLeaseExitLift,
      estimatedCostUsd: needsLeaseExtension ? 2_500 : 0,
      appliedByDefault: isExampleStore && needsLeaseExtension,
      applicable: needsLeaseExtension && activeSde > 0,
      metricsNote: needsLeaseExtension
        ? 'Eliminates -0.65x non-SBA cash-buyer discount at closing'
        : !leaseConfirmed && input.dealStructure === 'business_only'
          ? 'Not provided — verify lease term before assuming SBA 10-yr compliance'
          : (isExampleStore ||
              input.optionalAuditInputs?.leaseAssignable === 'yes' ||
              input.optionalAuditInputs?.leaseAssignable === 'landlord_consent')
            ? 'SBA term & assignability confirmed'
            : 'Lease length entered — verify options & assignability in Optional Audit Boxes',
    },
  ];

  const defaultActive = levers.filter((l) => l.appliedByDefault && l.applicable);
  const fixImpactAssumptions = [
    `Calculated strictly from this store's Recast SDE ($${Math.round(activeSde).toLocaleString()}/yr) and Gross ($${Math.round(activeGross).toLocaleString()}/yr).`,
    `Combined operational SDE uplift capped at ≤35% of Recast SDE / ≤15% of Gross ($${maxOperationalSdeLift.toLocaleString()}/yr max).`,
    `Total combined fix equity uplift capped at ≤${needsLeaseExtension ? '55%' : '40%'} of As-Is business value ($${maxCombinedEquityLiftUsd.toLocaleString()} max)${needsLeaseExtension ? ' (includes SBA 10-yr lease-trap unlock)' : ''}.`,
    `One uplift ledger: optional scenario levers above are unchecked by default and should NEVER be added on top of the Pre-Listing Fixes below.`,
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
  enrichment?: BovEnrichmentResponse | null,
  sanity?: { checks: BovInputSanityCheck[] } | null
): BovExplainableConfidence {
  const mode = resolveBovUnderwritingMode(input);
  const modeLabel = formatBovUnderwritingModeLabel(mode);
  const opt = input.optionalAuditInputs ?? {};
  const formatLocalYmd = (isoOrDate: string | Date): string => {
    try {
      const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
      if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
      return new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    } catch {
      return (typeof isoOrDate === 'string' ? isoOrDate : isoOrDate.toISOString()).slice(0, 10);
    }
  };
  const todayStr = formatLocalYmd(enrichment?.checkedAt ?? new Date());
  const isExampleStore = readiness.isExample;
  const userSource = isExampleStore ? 'EXAMPLE Sample Store' : 'User / Seller Entered';
  const userTag: BovConfidenceUsedItem['sourceTag'] = isExampleStore ? 'EXAMPLE' : 'ENTERED';
  const liveSources = enrichment?.liveProvidersCount ?? 0;
  const totalSources = enrichment?.totalProvidersChecked ?? 13;

  const fmtUsd = (val: number) => `$${Math.round(val).toLocaleString('en-US')}`;

  // 1. Exact "What We Used" list — entered inputs + live/benchmark telemetry + explicitly tagged ASSUMED defaults
  const gradeGate = isStoreCleanbiGradeReady(input, readiness, enrichment);
  const whatWeUsed: BovConfidenceUsedItem[] = [];
  if (input.locationQuery.trim()) {
    whatWeUsed.push({
      label: gradeGate.ready ? 'Store Address & Market Grade' : 'Store Address',
      value: gradeGate.ready
        ? `${core.locationLabel} · CLEANBI ${core.cleanbiGrade} (${core.cleanbiScore}/100)`
        : `${core.locationLabel} · ${gradeGate.pendingLabel}`,
      source: liveSources > 0 ? `LIVE (${liveSources}/${totalSources} sources)` : 'BENCHMARK (State Baseline)',
      sourceTag: liveSources > 0 ? 'LIVE' : 'BENCHMARK',
      date: todayStr,
    });
  }
  whatWeUsed.push({
    label: 'Underwriting Mode',
    value: modeLabel,
    source: userSource,
    sourceTag: userTag,
    date: todayStr,
  });
  if (input.annualGrossRevenue > 0) {
    whatWeUsed.push({
      label: 'Annual Gross Revenue',
      value: `${fmtUsd(input.annualGrossRevenue)}/yr`,
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }
  if (input.sellerReportedSde > 0) {
    const rentBasisText = (input.sdeRentBasis ?? 'after_rent') === 'before_rent' ? 'Before Rent (Recast)' : 'After Rent';
    const debtBasisText =
      input.sdeDebtBasis === 'after_loan'
        ? input.existingAnnualLoanPayments && input.existingAnnualLoanPayments > 0
          ? ` · +${fmtUsd(input.existingAnnualLoanPayments)}/yr loan added back`
          : ' · After loan (payment not entered)'
        : ' · Before loan payment';
    whatWeUsed.push({
      label: 'Seller-Reported SDE',
      value: `${fmtUsd(input.sellerReportedSde)}/yr (${rentBasisText}${debtBasisText})`,
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }
  if (mode !== 'business_and_building_clean_exit' && input.annualRent > 0) {
    whatWeUsed.push({
      label: 'Rent / Occupancy',
      value: `${fmtUsd(input.annualRent)}/yr (${fmtUsd(input.annualRent / 12)}/mo · ${core.rentToRevenuePct.toFixed(1)}% of gross)`,
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }
  if (mode === 'business_and_building_clean_exit') {
    if (typeof input.buildingAppraisedValue === 'number' && input.buildingAppraisedValue > 0) {
      whatWeUsed.push({
        label: 'Building Value / Appraisal',
        value: fmtUsd(input.buildingAppraisedValue),
        source: userSource,
        sourceTag: userTag,
        date: todayStr,
      });
    } else if (core.equationAudit.realEstateNoiUsed > 0) {
      const capRateAssumed = !isExampleStore && input.capRateUserConfirmed !== true && Math.abs(core.equationAudit.realEstateCapRateUsed - 7.5) < 0.01;
      whatWeUsed.push({
        label: 'Building Market Rent / NNN NOI',
        value: `${fmtUsd(core.equationAudit.realEstateNoiUsed)}/yr @ ${core.equationAudit.realEstateCapRateUsed}% cap${capRateAssumed ? ' (ASSUMED benchmark cap rate)' : ''}`,
        source: capRateAssumed ? 'Entered NOI · ASSUMED 7.5% Cap Rate' : userSource,
        sourceTag: userTag,
        date: todayStr,
      });
    }
    if (typeof input.sellerMinimumPrice === 'number' && input.sellerMinimumPrice > 0) {
      whatWeUsed.push({
        label: 'Seller Minimum / Clean-Exit Terms',
        value: `${fmtUsd(input.sellerMinimumPrice)} min${input.noSellerFinancing ? ' · No Seller Financing' : ''}`,
        source: userSource,
        sourceTag: userTag,
        date: todayStr,
      });
    }
  }
  if (mode === 'buyer_underwriting' && typeof input.buyerAskingPrice === 'number' && input.buyerAskingPrice > 0) {
    whatWeUsed.push({
      label: 'Asking Price (Buyer Mode)',
      value: fmtUsd(input.buyerAskingPrice),
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  // Optional verification checks — exact prorated integer scoring summing to 50 pts (Core = 50 pts -> Total = 100 pts)
  // Self-typed inputs NEVER earn full "Verified" credit; uploadedDocsVerified unlocks 100% of water/P&L/card buckets.
  const docsUploaded = Boolean(input.uploadedDocsVerified === true);

  // 1. Water & Sewer Bills (max 12 pts): Uploaded/Verified = +12, Self-typed metered CCF/gal = +8, Self-typed $ only = +4
  const hasMeteredWater =
    core.waterPhysicsAudit !== null ||
    (typeof opt.waterGallonsMonthly === 'number' && opt.waterGallonsMonthly > 0) ||
    (typeof input.monthlyWaterCcf === 'number' && input.monthlyWaterCcf > 0);
  const hasWaterDollarOnly =
    !hasMeteredWater &&
    typeof opt.waterSewerBillMonthly === 'number' &&
    opt.waterSewerBillMonthly > 0;
  const hasWaterBills = hasMeteredWater || hasWaterDollarOnly;
  const waterEarnedPts = isExampleStore
    ? 12
    : !hasWaterBills
      ? 0
      : docsUploaded
        ? 12
        : hasMeteredWater
          ? 8
          : 4;
  const waterRemainingPts = Math.max(0, 12 - waterEarnedPts);
  const waterBoxCredit: BovConfidenceBoxCredit = {
    earnedPts: waterEarnedPts,
    maxPts: 12,
    tier: waterEarnedPts === 12 ? 'verified' : waterEarnedPts > 0 ? 'self_typed' : 'missing',
    statusLabel:
      waterEarnedPts === 12
        ? 'Verified (+12%)'
        : hasMeteredWater
          ? `Self-typed CCF (+${waterEarnedPts}/12%)`
          : hasWaterDollarOnly
            ? `Self-typed $ only (+${waterEarnedPts}/12%)`
            : 'Optional (+12%)',
  };
  if (hasWaterBills) {
    whatWeUsed.push({
      label: 'Water & Sewer Bills',
      value: core.waterPhysicsAudit
        ? `${core.waterPhysicsAudit.monthlyWaterCcf} CCF/mo (${core.waterPhysicsAudit.monthlyGallons.toLocaleString()} gal)${docsUploaded || isExampleStore ? ' · Verified' : ' · Self-typed (upload bill for full +12%)'}`
        : `${fmtUsd(opt.waterSewerBillMonthly ?? 0)}/mo billed${docsUploaded ? ' · Verified' : ' · Self-typed $ only (+4/12% — add CCF & upload bill)'}`,
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  // 2. P&L / IRS Tax Returns (max 10 pts): Uploaded/Verified = +10, Self-typed = +6
  const hasPnlTax =
    opt.pnlProvided === true ||
    (typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0) ||
    input.revenueVerification === 'utility_card_verified';
  const pnlEarnedPts = isExampleStore ? 10 : !hasPnlTax ? 0 : docsUploaded ? 10 : 6;
  const pnlRemainingPts = Math.max(0, 10 - pnlEarnedPts);
  const pnlBoxCredit: BovConfidenceBoxCredit = {
    earnedPts: pnlEarnedPts,
    maxPts: 10,
    tier: pnlEarnedPts === 10 ? 'verified' : pnlEarnedPts > 0 ? 'self_typed' : 'missing',
    statusLabel:
      pnlEarnedPts === 10
        ? 'Verified (+10%)'
        : pnlEarnedPts > 0
          ? `Self-typed (+${pnlEarnedPts}/10%)`
          : 'Optional (+10%)',
  };
  if (hasPnlTax) {
    whatWeUsed.push({
      label: 'P&L / IRS Tax Returns',
      value:
        typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0
          ? `Tax Return Gross ${fmtUsd(input.taxReturnGrossAnnual)}${docsUploaded || isExampleStore ? ' · Verified' : ' · Self-typed (+6/10%)'}`
          : docsUploaded || isExampleStore
            ? 'P&L / Tax Verification Uploaded'
            : 'P&L / Tax Self-Reported (+6/10% — upload return for full credit)',
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  // 3. Lease Paper or Building Docs (max 8 pts): 4-part split (+2 each) for leased stores; 2-tier (+4/+8) for owned building
  const hasLeaseYears = Boolean(
    isExampleStore ||
      input.leaseTermConfirmed === true ||
      (typeof opt.exactLeaseYearsRemaining === 'number' && opt.exactLeaseYearsRemaining > 0)
  );
  const leaseOptResolved = resolveLeaseOptionDetails(opt);
  const hasLeaseOptions = Boolean(isExampleStore || leaseOptResolved.hasOptions);
  const hasLeaseAssignability = Boolean(
    isExampleStore || (opt.leaseAssignable !== undefined && opt.leaseAssignable !== 'unknown')
  );
  const hasLeaseNnnDemolition = Boolean(
    isExampleStore ||
      (typeof opt.nnnAnnual === 'number' && opt.nnnAnnual > 0) ||
      (opt.leaseDemolitionClause !== undefined && opt.leaseDemolitionClause !== 'unknown')
  );
  const leaseSubPts =
    (hasLeaseYears ? 2 : 0) +
    (hasLeaseOptions ? 2 : 0) +
    (hasLeaseAssignability ? 2 : 0) +
    (hasLeaseNnnDemolition ? 2 : 0);

  const buildingDocCount =
    (typeof opt.buildingAgeYears === 'number' && opt.buildingAgeYears > 0 ? 1 : 0) +
    (opt.roofHvacNotes && opt.roofHvacNotes.trim().length > 0 ? 1 : 0) +
    (opt.lotParkingNotes && opt.lotParkingNotes.trim().length > 0 ? 1 : 0) +
    (typeof input.buildingAppraisedValue === 'number' && input.buildingAppraisedValue > 0 ? 1 : 0);
  const hasBuildingDocs = buildingDocCount > 0;

  const leaseBuildingEarnedPts =
    mode === 'business_and_building_clean_exit'
      ? isExampleStore
        ? 8
        : buildingDocCount >= 2 || (hasBuildingDocs && docsUploaded)
          ? 8
          : hasBuildingDocs
            ? 4
            : 0
      : leaseSubPts;
  const leaseRemainingPct = Math.max(0, 8 - leaseBuildingEarnedPts);
  const hasLeaseOrBuildingDocs = leaseBuildingEarnedPts === 8;
  const hasAnyLeaseDocs = mode !== 'business_and_building_clean_exit' && leaseSubPts > 0;
  const leaseBuildingBoxCredit: BovConfidenceBoxCredit = {
    earnedPts: leaseBuildingEarnedPts,
    maxPts: 8,
    tier:
      leaseBuildingEarnedPts === 8
        ? 'verified'
        : leaseBuildingEarnedPts > 0
          ? 'partial'
          : 'missing',
    statusLabel:
      leaseBuildingEarnedPts === 8
        ? 'Provided (+8%)'
        : leaseBuildingEarnedPts > 0
          ? `Partial (+${leaseBuildingEarnedPts}/8%)`
          : 'Optional (+8%)',
  };

  if (mode === 'business_and_building_clean_exit' ? hasBuildingDocs : hasAnyLeaseDocs) {
    const exactYrs = opt.exactLeaseYearsRemaining;
    const optSummary = leaseOptResolved.summaryText;
    const assignTag =
      opt.leaseAssignable && opt.leaseAssignable !== 'unknown'
        ? `Assignable: ${opt.leaseAssignable.replace('_', ' ')}`
        : null;
    const nnnTag =
      typeof opt.nnnAnnual === 'number' && opt.nnnAnnual > 0
        ? `NNN ${fmtUsd(opt.nnnAnnual)}/yr`
        : opt.leaseDemolitionClause && opt.leaseDemolitionClause !== 'unknown'
          ? `Demolition clause: ${opt.leaseDemolitionClause}`
          : null;
    const missingLeaseParts: string[] = [];
    if (!hasLeaseYears) missingLeaseParts.push('years remaining');
    if (!hasLeaseOptions) missingLeaseParts.push('options');
    if (!hasLeaseAssignability) missingLeaseParts.push('assignability');
    if (!hasLeaseNnnDemolition) missingLeaseParts.push('NNN/demolition');

    whatWeUsed.push({
      label: mode === 'business_and_building_clean_exit' ? 'Building Condition / Docs' : `Lease Paper (${leaseSubPts}/8 pts)`,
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
          : [
              hasLeaseYears
                ? exactYrs
                  ? `${exactYrs} yrs remaining`
                  : `${input.leaseTermBand.replace('_', '–').replace('plus', '+')} yrs`
                : null,
              optSummary,
              assignTag,
              nnnTag,
              missingLeaseParts.length > 0 ? `Unverified: ${missingLeaseParts.join(', ')}` : null,
            ]
              .filter(Boolean)
              .join(' · '),
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  // 4. Equipment Fleet Audit (max 6 pts): Full = +6, Count only = +3
  const hasMixedFleet =
    (typeof opt.newMachinesCount === 'number' && opt.newMachinesCount > 0) ||
    (typeof opt.olderMachinesCount === 'number' && opt.olderMachinesCount > 0) ||
    (typeof opt.olderDryersCount === 'number' && opt.olderDryersCount > 0) ||
    (typeof opt.olderWashersCount === 'number' && opt.olderWashersCount > 0);
  const hasMachineCountOnly =
    typeof input.totalMachines === 'number' && input.totalMachines >= 10;
  const hasFleetAgeInfo = Boolean(
    isExampleStore || input.equipmentAgeConfirmed === true || hasMixedFleet
  );
  const has200GInfo = Boolean(
    isExampleStore || input.highSpeedMixConfirmed === true || input.highSpeed200GMixPct > 0
  );
  const hasFullMachineAudit = Boolean(
    isExampleStore ||
      (hasMachineCountOnly && hasFleetAgeInfo) ||
      hasMixedFleet ||
      opt.machineAuditProvided === true ||
      opt.machineSerialsProvided === true
  );
  const hasPartialMachineAudit = !hasFullMachineAudit && hasMachineCountOnly;
  const machineEarnedPts = hasFullMachineAudit ? 6 : hasPartialMachineAudit ? 3 : 0;
  const machineAuditRemainingPct = Math.max(0, 6 - machineEarnedPts);
  const machineBoxCredit: BovConfidenceBoxCredit = {
    earnedPts: machineEarnedPts,
    maxPts: 6,
    tier: machineEarnedPts === 6 ? 'verified' : machineEarnedPts > 0 ? 'partial' : 'missing',
    statusLabel:
      machineEarnedPts === 6
        ? 'Provided (+6%)'
        : machineEarnedPts > 0
          ? `Partial (+${machineEarnedPts}/6%)`
          : 'Optional (+6%)',
  };

  if (hasFullMachineAudit || hasPartialMachineAudit) {
    const fleetParts: string[] = [];
    if (core.estimatedMachineCount || input.totalMachines) {
      fleetParts.push(`${core.estimatedMachineCount || input.totalMachines} machines`);
    }
    if (hasMixedFleet) {
      const mixedBits = [
        opt.newMachinesCount ? `${opt.newMachinesCount} new` : null,
        opt.olderDryersCount ? `${opt.olderDryersCount} older dryers` : null,
        opt.olderWashersCount ? `${opt.olderWashersCount} older washers` : null,
        !opt.olderDryersCount && !opt.olderWashersCount && opt.olderMachinesCount
          ? `${opt.olderMachinesCount} older`
          : null,
      ].filter(Boolean);
      if (mixedBits.length > 0) fleetParts.push(`(${mixedBits.join(', ')})`);
    } else if (hasFleetAgeInfo) {
      fleetParts.push(`${input.equipmentAgeBand.replace('_', '–').replace('plus', '+')} yrs`);
    } else {
      fleetParts.push('Fleet age: not provided — add it to raise confidence');
    }
    if (has200GInfo) {
      fleetParts.push(`${Math.round(input.highSpeed200GMixPct)}% 200G+`);
    } else {
      fleetParts.push('200G+ extract: not provided');
    }
    whatWeUsed.push({
      label: 'Equipment Fleet',
      value: fleetParts.join(' · '),
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  if (typeof opt.recentRemodelCostUsd === 'number' && opt.recentRemodelCostUsd > 0) {
    whatWeUsed.push({
      label: 'Recent Remodel / Buildout',
      value: `${fmtUsd(opt.recentRemodelCostUsd)}${opt.recentRemodelYear ? ` (${opt.recentRemodelYear})` : ''}`,
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  // 5. Card / App Processor Revenue (max 5 pts): Uploaded/Verified = +5, Self-typed = +3
  const hasCardApp =
    (typeof input.cardProcessorAnnualDeposits === 'number' && input.cardProcessorAnnualDeposits > 0) ||
    input.revenueVerification === 'utility_card_verified';
  const cardEarnedPts = isExampleStore ? 5 : !hasCardApp ? 0 : docsUploaded ? 5 : 3;
  const cardRemainingPts = Math.max(0, 5 - cardEarnedPts);
  const cardBoxCredit: BovConfidenceBoxCredit = {
    earnedPts: cardEarnedPts,
    maxPts: 5,
    tier: cardEarnedPts === 5 ? 'verified' : cardEarnedPts > 0 ? 'self_typed' : 'missing',
    statusLabel:
      cardEarnedPts === 5
        ? 'Verified (+5%)'
        : cardEarnedPts > 0
          ? `Self-typed (+${cardEarnedPts}/5%)`
          : 'Optional (+5%)',
  };
  if (hasCardApp) {
    whatWeUsed.push({
      label: 'Card / App Processor Revenue',
      value:
        typeof input.cardProcessorAnnualDeposits === 'number' && input.cardProcessorAnnualDeposits > 0
          ? `${fmtUsd(input.cardProcessorAnnualDeposits)}/yr settled${docsUploaded || isExampleStore ? ' · Verified' : ' · Self-typed (+3/5%)'}`
          : docsUploaded || isExampleStore
            ? 'Card Telemetry Verified'
            : 'Card Telemetry Self-Reported (+3/5%)',
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  // 6. Utilities, Payroll, Insurance, Repairs & Owner Hours (max 5 pts): 3+ fields = +5, 1–2 fields = +2
  const operatingCostFieldCount =
    (input.annualUtilities > 0 ? 1 : 0) +
    (input.attendantPayrollAnnual > 0 ? 1 : 0) +
    (input.ownerWeeklyHours > 0 || input.ownerInvolvementConfirmed === true ? 1 : 0) +
    (typeof opt.attendedWeeklyHours === 'number' && opt.attendedWeeklyHours > 0 ? 1 : 0) +
    (typeof opt.annualInsuranceUsd === 'number' && opt.annualInsuranceUsd > 0 ? 1 : 0) +
    (typeof opt.annualMaintenanceUsd === 'number' && opt.annualMaintenanceUsd > 0 ? 1 : 0);
  const hasUtilitiesPayrollHours = operatingCostFieldCount > 0;
  const costEarnedPts = isExampleStore
    ? 5
    : operatingCostFieldCount >= 3
      ? 5
      : operatingCostFieldCount >= 1
        ? 2
        : 0;
  const costRemainingPts = Math.max(0, 5 - costEarnedPts);
  const costBoxCredit: BovConfidenceBoxCredit = {
    earnedPts: costEarnedPts,
    maxPts: 5,
    tier: costEarnedPts === 5 ? 'verified' : costEarnedPts > 0 ? 'partial' : 'missing',
    statusLabel:
      costEarnedPts === 5
        ? 'Provided (+5%)'
        : costEarnedPts > 0
          ? `Partial (+${costEarnedPts}/5%)`
          : 'Optional (+5%)',
  };
  if (hasUtilitiesPayrollHours) {
    const parts = [
      input.annualUtilities > 0 ? `Utilities ${fmtUsd(input.annualUtilities)}/yr` : null,
      input.attendantPayrollAnnual > 0 ? `Payroll ${fmtUsd(input.attendantPayrollAnnual)}/yr` : null,
      input.ownerWeeklyHours > 0 ? `Owner ${Math.round(input.ownerWeeklyHours)} hrs/wk` : null,
      opt.attendedWeeklyHours ? `Attended ${opt.attendedWeeklyHours} hrs/wk` : null,
      opt.annualInsuranceUsd ? `Insurance ${fmtUsd(opt.annualInsuranceUsd)}/yr` : null,
      opt.annualMaintenanceUsd ? `Repairs ${fmtUsd(opt.annualMaintenanceUsd)}/yr` : null,
    ].filter(Boolean);
    whatWeUsed.push({
      label: 'Utilities, Payroll, Costs & Hours',
      value: parts.join(' · ') || 'Confirmed',
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  // 7. Vend, WDF, Loan Payoff & Photos (max 4 pts): 2+ fields = +4, 1 field = +2
  const resolvedLoanBalance =
    (typeof input.existingLoanBalanceUsd === 'number' && input.existingLoanBalanceUsd > 0
      ? input.existingLoanBalanceUsd
      : null) ??
    (typeof opt.debtPayoffUsd === 'number' && opt.debtPayoffUsd > 0 ? opt.debtPayoffUsd : null);
  const extrasFieldCount =
    (typeof input.averageWashVendUsd === 'number' && input.averageWashVendUsd > 0 ? 1 : 0) +
    (typeof opt.vendTurnsPerDay === 'number' && opt.vendTurnsPerDay > 0 ? 1 : 0) +
    (typeof opt.wdfAnnualRevenue === 'number' && opt.wdfAnnualRevenue > 0 ? 1 : 0) +
    (resolvedLoanBalance !== null ? 1 : 0) +
    (opt.sellerFinancingNotes && opt.sellerFinancingNotes.trim().length > 0 ? 1 : 0) +
    (typeof opt.photosCount === 'number' && opt.photosCount > 0 ? 1 : 0);
  const hasVendWdfDebtPhotos = extrasFieldCount > 0;
  const extrasEarnedPts = isExampleStore
    ? 4
    : extrasFieldCount >= 2
      ? 4
      : extrasFieldCount >= 1
        ? 2
        : 0;
  const extrasRemainingPts = Math.max(0, 4 - extrasEarnedPts);
  const extrasBoxCredit: BovConfidenceBoxCredit = {
    earnedPts: extrasEarnedPts,
    maxPts: 4,
    tier: extrasEarnedPts === 4 ? 'verified' : extrasEarnedPts > 0 ? 'partial' : 'missing',
    statusLabel:
      extrasEarnedPts === 4
        ? 'Provided (+4%)'
        : extrasEarnedPts > 0
          ? `Partial (+${extrasEarnedPts}/4%)`
          : 'Optional (+4%)',
  };
  if (hasVendWdfDebtPhotos) {
    const parts = [
      input.averageWashVendUsd ? `Avg vend $${input.averageWashVendUsd.toFixed(2)}` : null,
      opt.vendTurnsPerDay ? `${opt.vendTurnsPerDay} TPD` : null,
      opt.wdfAnnualRevenue ? `WDF ${fmtUsd(opt.wdfAnnualRevenue)}/yr` : null,
      resolvedLoanBalance ? `Loan payoff ${fmtUsd(resolvedLoanBalance)}` : null,
      opt.photosCount ? `${opt.photosCount} photos` : null,
    ].filter(Boolean);
    whatWeUsed.push({
      label: 'Vend, WDF, Loan Payoff & Photos',
      value: parts.join(' · ') || 'Provided',
      source: userSource,
      sourceTag: userTag,
      date: todayStr,
    });
  }

  // Pillar 4: Default unconfirmed owner hours = UNKNOWN (NOT Absentee!). Only show Absentee when explicitly confirmed.
  if (!isExampleStore && readiness.ready) {
    if (!input.ownerInvolvementConfirmed && input.ownerWeeklyHours === 0) {
      whatWeUsed.push({
        label: 'Owner Hours / Involvement',
        value: 'Not provided (owner hours unknown — $0 labor recast assumed)',
        source: 'ASSUMED (unverified default)',
        sourceTag: 'ASSUMED',
        date: todayStr,
      });
    } else if (input.ownerInvolvementConfirmed && input.ownerWeeklyHours === 0) {
      whatWeUsed.push({
        label: 'Owner Hours / Involvement',
        value: 'Absentee (0 hrs/wk confirmed)',
        source: userSource,
        sourceTag: userTag,
        date: todayStr,
      });
    }
    if (!input.revenueVerificationConfirmed && !hasPnlTax && !hasCardApp && input.revenueVerification === 'hybrid_partial') {
      whatWeUsed.push({
        label: 'Books Verification Tier',
        value: 'Partial / Hybrid books (assumed, not supplied)',
        source: 'ASSUMED (unverified default)',
        sourceTag: 'ASSUMED',
        date: todayStr,
      });
    }
    if (!input.repairsInPnlConfirmed && input.repairsAlreadyInPnl !== false) {
      whatWeUsed.push({
        label: 'Repairs & Maintenance in SDE',
        value: 'Assumed already deducted in SDE — confirm Yes/No',
        source: 'ASSUMED (unverified default)',
        sourceTag: 'ASSUMED',
        date: todayStr,
      });
    }
  }

  const missingLeaseDetailNames = [
    !hasLeaseYears ? 'years left (+2%)' : null,
    !hasLeaseOptions ? 'options count & term (+2%)' : null,
    !hasLeaseAssignability ? 'assignability & landlord consent (+2%)' : null,
    !hasLeaseNnnDemolition ? 'NNN escalations & demolition clause (+2%)' : null,
  ].filter(Boolean);

  const boxCredits: Record<string, BovConfidenceBoxCredit> = {
    water_bills: waterBoxCredit,
    pnl_tax: pnlBoxCredit,
    lease_building_docs: leaseBuildingBoxCredit,
    machine_audit: machineBoxCredit,
    card_app_revenue: cardBoxCredit,
    utilities_payroll_hours: costBoxCredit,
    vend_wdf_debt_photos: extrasBoxCredit,
  };

  // Exact integer scoring: Core = 50% (when ready), 0% when financials are missing (blank OR address-only!).
  // Guarantees: on the raw 100-point scale, earned points + remaining impact points === 100
  // when ready. The DISPLAYED scorePct is additionally capped at the canonical 96% digital
  // ceiling (DATA_CONFIDENCE_MAX_PCT in shared/utils/confidenceMeter.ts — the same ceiling
  // the Deal Advisor schema enforces): 100% is reserved for physical site inspection and a
  // certified bank appraisal, which no digital surface may claim.
  const corePts = readiness.ready ? 50 : 0;
  const earnedOptionalPts =
    waterEarnedPts +
    pnlEarnedPts +
    leaseBuildingEarnedPts +
    machineEarnedPts +
    cardEarnedPts +
    costEarnedPts +
    extrasEarnedPts;
  const hasImplausibleMarginFlag = Boolean(
    sanity?.checks.some((c) => c.id === 'margin_unrealistic_for_market')
  );
  const implausibleMarginConfidenceHit =
    !isExampleStore && readiness.ready && hasImplausibleMarginFlag && pnlEarnedPts < 10 ? 10 : 0;
  const rentExceedsSdeConfidenceHit =
    !isExampleStore &&
    readiness.ready &&
    mode !== 'business_and_building_clean_exit' &&
    input.annualRent > 0 &&
    input.sellerReportedSde > 0 &&
    input.annualRent >= input.sellerReportedSde
      ? 4
      : 0;
  const scorePct = Math.max(
    0,
    Math.min(
      DATA_CONFIDENCE_MAX_PCT,
      corePts +
        earnedOptionalPts -
        implausibleMarginConfidenceHit -
        rentExceedsSdeConfidenceHit
    )
  );
  const tierLabel: BovExplainableConfidence['tierLabel'] =
    scorePct >= 75 ? 'High' : scorePct >= 50 ? 'Medium' : 'Low';

  const strengthenCandidates: BovConfidenceStrengthenItem[] = [
    {
      id: 'water_bills',
      label:
        waterEarnedPts === 4
          ? 'Add metered CCF/gallons & upload water bills (remaining credit)'
          : waterEarnedPts === 8
            ? 'Upload municipal water bills to upgrade self-typed CCF to Verified'
            : 'Last 12 months of water & sewer bills',
      impactPct: waterRemainingPts,
      plainEnglishWhy:
        waterEarnedPts > 0
          ? `Self-typed water numbers earn partial credit (+${waterEarnedPts}/12%). Uploading the actual utility bill verifies revenue for SBA lenders.`
          : 'Water bills prove revenue — buyers pay more when revenue is proven.',
      provided: waterRemainingPts === 0,
    },
    {
      id: 'pnl_tax',
      label:
        pnlEarnedPts > 0 && pnlEarnedPts < 10
          ? 'Upload filed tax returns or CPA P&L (upgrade self-typed to Verified)'
          : 'Tax returns or monthly profit & loss (P&L)',
      impactPct: pnlRemainingPts,
      plainEnglishWhy:
        pnlEarnedPts > 0
          ? `Self-reported tax/P&L numbers earn partial credit (+${pnlEarnedPts}/10%). Uploaded returns unlock full lender proof.`
          : 'Banks compare your P&L to filed tax returns before approving a buyer’s loan.',
      provided: pnlRemainingPts === 0,
    },
    {
      id: 'lease_building_docs',
      label:
        mode === 'business_and_building_clean_exit'
          ? leaseBuildingEarnedPts > 0 && leaseBuildingEarnedPts < 8
            ? 'Add remaining building condition notes (roof/HVAC, lot & appraisal)'
            : 'Building age, roof/HVAC condition & appraisal'
          : leaseSubPts > 0 && leaseSubPts < 8
            ? `Remaining lease paper: ${missingLeaseDetailNames.join(', ')}`
            : 'Your lease (years left, options, assignability & NNN/demolition)',
      impactPct: leaseRemainingPct,
      plainEnglishWhy:
        mode === 'business_and_building_clean_exit'
          ? 'Shows building repair risk upfront and backs up the 25-year SBA real estate appraisal.'
          : 'Lenders verify term + options (10+ yrs), assignment consent, and NNN/demolition clauses — years alone only earn partial credit (+2/8%).',
      provided: hasLeaseOrBuildingDocs,
    },
    {
      id: 'machine_audit',
      label: hasPartialMachineAudit
        ? 'Fleet age, brand mix & high-speed washer share'
        : 'Machine list (count, age & high-speed washers)',
      impactPct: machineAuditRemainingPct,
      plainEnglishWhy: hasPartialMachineAudit
        ? 'Fleet age: not provided — add it to raise confidence and prevent buyer replacement discounts.'
        : 'Shows how much life is left in your machines so buyers do not slash price for surprise replacements.',
      provided: hasFullMachineAudit,
    },
    {
      id: 'card_app_revenue',
      label:
        cardEarnedPts > 0 && cardEarnedPts < 5
          ? 'Upload card/app processor deposit statements (upgrade to Verified)'
          : 'Card or app processor deposit statements',
      impactPct: cardRemainingPts,
      plainEnglishWhy:
        cardEarnedPts > 0
          ? `Self-typed card deposits earn partial credit (+${cardEarnedPts}/5%). Uploading processor statements eliminates cash-audit haircuts.`
          : 'Bank-deposited card sales are 100% verifiable and eliminate buyer cash-audit haircuts.',
      provided: cardRemainingPts === 0,
    },
    {
      id: 'utilities_payroll_hours',
      label:
        costEarnedPts > 0 && costEarnedPts < 5
          ? 'Complete remaining operating cost stack (utilities, payroll, insurance, repairs & hours)'
          : 'Utility bills, payroll, insurance, repairs & your weekly hours',
      impactPct: costRemainingPts,
      plainEnglishWhy: 'Proves your real cost stack and shows whether a buyer has to hire staff to run the store.',
      provided: costRemainingPts === 0,
    },
    {
      id: 'vend_wdf_debt_photos',
      label:
        extrasEarnedPts > 0 && extrasEarnedPts < 4
          ? 'Add remaining store details (vend prices, WDF sales, loan payoff or photos)'
          : 'Wash prices, drop-off sales, loan payoff & store photos',
      impactPct: extrasRemainingPts,
      plainEnglishWhy: 'Sharpens your walk-away cash math and shows buyers the store’s real condition.',
      provided: extrasRemainingPts === 0,
    },
  ];

  if (implausibleMarginConfidenceHit > 0) {
    strengthenCandidates.push({
      id: 'margin_proof_restore',
      label: 'Verify unusually high profit margin with uploaded P&L / tax return',
      impactPct: implausibleMarginConfidenceHit,
      plainEnglishWhy:
        'Claimed SDE margin exceeds local cost benchmarks — proving expenses with uploaded P&L or tax returns restores this −10% confidence cut.',
      provided: false,
    });
  }
  if (rentExceedsSdeConfidenceHit > 0) {
    strengthenCandidates.push({
      id: 'rent_cushion_audit',
      label: 'Verify rent-to-SDE cushion & NNN/CAM inclusions',
      impactPct: rentExceedsSdeConfidenceHit,
      plainEnglishWhy:
        'Annual rent equals or exceeds 100% of SDE — confirming exact NNN/CAM pass-throughs or rent relief restores this −4% confidence trim.',
      provided: false,
    });
  }

  const missingRanked = strengthenCandidates
    .filter((item) => !item.provided && item.impactPct > 0)
    .sort((a, b) => b.impactPct - a.impactPct);

  let plainEnglishSummary: string;
  if (!readiness.ready) {
    plainEnglishSummary = `Confidence is ${scorePct}% (${tierLabel}) out of ${DATA_CONFIDENCE_MAX_PCT}% reachable digitally because we only have the store address so far. Enter annual gross revenue, SDE, and ${mode === 'business_and_building_clean_exit' ? 'building NOI or appraisal' : 'monthly rent'}${mode === 'buyer_underwriting' ? ' + asking price' : ''} to unlock a real valuation.`;
  } else if (missingRanked.length === 0) {
    plainEnglishSummary = `Confidence is ${scorePct}% (${tierLabel}) — the digital maximum — because we have your core financials plus every verified diligence record (water bills, P&L/tax returns, lease/building docs, machine audit, card statements, cost stack, and store details). The last few points to 100% require a physical site inspection and certified bank appraisal.`;
  } else {
    const topThree = missingRanked.slice(0, 3);
    const topBoosts = topThree
      .map((m) => `${m.label.toLowerCase()} (+${m.impactPct}%)`)
      .join(', ');
    const riskNotes: string[] = [];
    if (implausibleMarginConfidenceHit > 0) {
      riskNotes.push(
        `Confidence is cut by ${implausibleMarginConfidenceHit}% because the claimed profit margin looks unusually high for this market — uploading a P&L or tax return restores it.`
      );
    }
    if (rentExceedsSdeConfidenceHit > 0) {
      riskNotes.push(
        `Confidence is trimmed by ${rentExceedsSdeConfidenceHit}% because annual rent equals or exceeds 100% of SDE (thin buyer cushion).`
      );
    }
    plainEnglishSummary = `Confidence is ${scorePct}% (${tierLabel}) out of ${DATA_CONFIDENCE_MAX_PCT}% reachable digitally. Biggest boosts: add ${topBoosts}.${riskNotes.length > 0 ? ` ${riskNotes.join(' ')}` : ''}`;
  }

  return {
    scorePct,
    maxReachablePct: DATA_CONFIDENCE_MAX_PCT,
    tierLabel,
    plainEnglishSummary,
    whatWeUsed,
    whatWouldMakeThisStronger: missingRanked,
    boxCredits,
  };
}

export function formatMissingCoreInputsPrompt(
  missingFields: BovValuationReadiness['missingFields']
): string {
  const labels: Record<BovValuationReadiness['missingFields'][number], string> = {
    address: 'Store Address',
    annualGrossRevenue: 'Annual Gross',
    sellerReportedSde: 'Annual SDE',
    annualRent: 'Monthly Rent',
    leaseTermBand: 'Lease Term',
    buyerAskingPrice: 'Asking Price',
    realEstateNoiAnnual: 'Building NOI or Appraisal',
  };
  const items = Array.from(new Set(missingFields)).map((field) => labels[field] ?? field);
  if (items.length === 0) return 'required store inputs';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} & ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} & ${items[items.length - 1]}`;
}

function buildCanonicalMarketSnapshot(
  input: BovValuationInput,
  core: CoreValuationMath,
  readiness: BovValuationReadiness,
  enrichment?: BovEnrichmentResponse | null
): BovCanonicalMarketSnapshot {
  const hasAddress = input.locationQuery.trim().length >= 3;
  const rivalSignal = hasAddress ? (enrichment?.signals.rivalPressure ?? null) : null;
  const liveProvidersCount = hasAddress ? (enrichment?.liveProvidersCount ?? 0) : 0;
  const totalProvidersChecked = enrichment?.totalProvidersChecked ?? 13;
  const dataTimestampIso = enrichment?.checkedAt ?? new Date().toISOString();

  // V5 Item 7 + V9 Fix 4: Incomplete core inputs MUST NOT emit a store CLEANBI grade or Multiple Band,
  // and missing-input prompts must list ONLY the inputs actually missing right now.
  if (!readiness.ready) {
    const missingPrompt = formatMissingCoreInputsPrompt(readiness.missingFields);
    const missingVerb = readiness.missingFields.length === 1 ? 'is' : 'are';
    const r15Bench = rivalSignal ? rivalSignal.competitorsWithin1_5Miles : null;
    const r3Bench = rivalSignal ? rivalSignal.competitorsWithin3Miles : null;
    const nearestBench = rivalSignal ? rivalSignal.nearestTopRivalDriveMinutes : null;
    const rivalsStoryBench =
      !hasAddress
        ? 'Enter a store address to run local market analysis.'
        : r15Bench !== null
          ? `${r15Bench === 0 ? 'None within 1.5 mi' : `${r15Bench} within 1.5 mi`}${r3Bench !== null ? `, ${r3Bench} within 3 mi` : ''}${nearestBench !== null ? ` — nearest ${nearestBench} min` : ''}`
          : 'Pending live competitor scan';
    const locationBenchmarkNote = hasAddress
      ? liveProvidersCount > 0
        ? `LIVE location context (${core.renterDensityPercent}% renters${enrichment?.signals.catchment.hudTwoBrFmr ? `, HUD 2BR FMR $${enrichment.signals.catchment.hudTwoBrFmr.toLocaleString()}` : ''}${r15Bench !== null ? `, ${r15Bench} rivals within 1.5 mi` : ''}). Store grade, multiple band, and valuation stay hidden until ${missingPrompt} ${missingVerb} entered.`
        : `BENCHMARK location context (${core.renterDensityPercent}% state-avg renters). Store grade, multiple band, and valuation stay hidden until ${missingPrompt} ${missingVerb} entered.`
      : null;
    return {
      address: hasAddress ? core.locationLabel : 'Enter Store Address',
      cleanbiScore: 0,
      cleanbiGrade: '—' as FreeLetterGrade,
      cleanbiGradeReady: false,
      cleanbiGradeLabel: 'Grade pending financials',
      renterDensityPercent: hasAddress ? core.renterDensityPercent : 0,
      medianHouseholdIncome: hasAddress ? core.medianHouseholdIncome : 0,
      competitorsWithin1_5Miles: r15Bench,
      competitorsWithin1Mile: rivalSignal ? rivalSignal.competitorsWithin1Mile : null,
      competitorsWithin3Miles: r3Bench,
      competitorsWithin5Miles: rivalSignal ? rivalSignal.competitorsWithin5Miles : null,
      nearestTopRivalDriveMinutes: nearestBench,
      rivalsRadiusStory: rivalsStoryBench,
      multipleBandLow: 0,
      multipleBandHigh: 0,
      multipleBandLabel: '—',
      impliedMultiple: 0,
      liveProvidersCount,
      totalProvidersChecked,
      dataTimestampIso,
      dataConfidenceLabel:
        liveProvidersCount >= 9
          ? 'High (Live Triangulated)'
          : liveProvidersCount > 0
            ? 'Partial Live Sources'
            : 'State Benchmark Only',
      sourceCoverageNote: hasAddress
        ? liveProvidersCount > 0
          ? `${liveProvidersCount} of ${totalProvidersChecked} live sources returned location context; enter ${missingPrompt} to grade and value this store.`
          : `BENCHMARK ESTIMATE (0 of ${totalProvidersChecked} live sources) — enter ${missingPrompt} to grade and value this store.`
        : 'Enter a store address and financials to begin.',
      sourceDisagreementNote: null,
      locationBenchmarkNote,
    };
  }

  // Lock canonical multiple band to the exact same Low/High spread used in core math (#17)
  const spreadHalf = Number(((core.impliedMultiple * core.confidenceSpreadPct) / 100).toFixed(2));
  const anchorMultiple = core.impliedMultiple;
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
        ? `${liveProvidersCount} of ${totalProvidersChecked} live sources returned data; remaining factors use state benchmarks.`
        : `BENCHMARK ESTIMATE (0 of ${totalProvidersChecked} live sources) — showing state-average baseline until live address lookup completes.`;

  const gradeGate = isStoreCleanbiGradeReady(input, readiness, enrichment);
  const baseEval = evaluateAddressFreeGrade(input.locationQuery.trim() || 'United States');
  const sourceDisagreementNote =
    gradeGate.ready
      ? (enrichment?.sourceDisagreementNote ??
        (enrichment && Math.abs(core.cleanbiScore - baseEval.score) >= 8
          ? `Source spread flagged: Live site telemetry (${core.cleanbiScore}/100) differs from state-average baseline (${baseEval.score}/100); review both before quoting.`
          : null))
      : null;

  // Defect #9: One-line honest rivals radius story (never contradict 1.5 mi vs 3 mi!)
  const r15 = rivalSignal ? rivalSignal.competitorsWithin1_5Miles : null;
  const r3 = rivalSignal ? rivalSignal.competitorsWithin3Miles : null;
  const r5 = rivalSignal ? rivalSignal.competitorsWithin5Miles : null;
  const nearestMin = rivalSignal ? rivalSignal.nearestTopRivalDriveMinutes : null;
  let rivalsRadiusStory = 'Pending live competitor scan';
  if (r15 !== null) {
    const nearText = r15 === 0 ? 'None within 1.5 mi' : `${r15} within 1.5 mi`;
    const midText = r3 !== null ? `, ${r3} within 3 mi` : '';
    const driveText = nearestMin !== null ? ` — nearest ${nearestMin} min` : '';
    rivalsRadiusStory = `${nearText}${midText}${driveText}`;
  }

  return {
    address: core.locationLabel,
    cleanbiScore: gradeGate.ready ? core.cleanbiScore : 0,
    cleanbiGrade: gradeGate.ready ? core.cleanbiGrade : ('—' as FreeLetterGrade),
    cleanbiGradeReady: gradeGate.ready,
    cleanbiGradeLabel: gradeGate.ready
      ? `CLEANBI™ ${core.cleanbiGrade} (${core.cleanbiScore}/100)`
      : gradeGate.pendingLabel,
    renterDensityPercent: core.renterDensityPercent,
    medianHouseholdIncome: core.medianHouseholdIncome,
    competitorsWithin1_5Miles: r15,
    competitorsWithin1Mile: rivalSignal ? rivalSignal.competitorsWithin1Mile : null,
    competitorsWithin3Miles: r3,
    competitorsWithin5Miles: r5,
    nearestTopRivalDriveMinutes: nearestMin,
    rivalsRadiusStory,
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

/**
 * Single source of truth for whether THIS STORE's CLEANBI grade may be displayed on any surface.
 * Prevents heuristic state-benchmark fallbacks (e.g. A 91/100 before live lookup) or partial
 * Simple View entries from displaying a premature location-only grade as the store's grade.
 */
export function isStoreCleanbiGradeReady(
  input: BovValuationInput,
  readiness: BovValuationReadiness,
  enrichment?: BovEnrichmentResponse | null
): { ready: boolean; pendingLabel: 'Grade pending financials' | 'Grade pending full inputs' } {
  if (!readiness.ready) {
    return { ready: false, pendingLabel: 'Grade pending financials' };
  }
  if (readiness.isExample) {
    return { ready: true, pendingLabel: 'Grade pending financials' };
  }
  // Real store MUST have settled live enrichment (never display state-benchmark heuristic A/91 as the store's grade)
  if (!enrichment) {
    return { ready: false, pendingLabel: 'Grade pending full inputs' };
  }
  const opt = input.optionalAuditInputs;
  const includesRealEstate = input.dealStructure === 'business_and_real_estate';
  const leaseEntered =
    includesRealEstate ||
    input.leaseTermConfirmed === true ||
    (typeof opt?.exactLeaseYearsRemaining === 'number' && opt.exactLeaseYearsRemaining > 0);
  const newMachinesCount =
    typeof opt?.newMachinesCount === 'number' && Number.isFinite(opt.newMachinesCount) && opt.newMachinesCount > 0
      ? Math.round(opt.newMachinesCount)
      : 0;
  const olderDryersCount =
    typeof opt?.olderDryersCount === 'number' && Number.isFinite(opt.olderDryersCount) && opt.olderDryersCount > 0
      ? Math.round(opt.olderDryersCount)
      : 0;
  const olderWashersCount =
    typeof opt?.olderWashersCount === 'number' && Number.isFinite(opt.olderWashersCount) && opt.olderWashersCount > 0
      ? Math.round(opt.olderWashersCount)
      : 0;
  const olderMachinesCount =
    typeof opt?.olderMachinesCount === 'number' && Number.isFinite(opt.olderMachinesCount) && opt.olderMachinesCount > 0
      ? Math.round(opt.olderMachinesCount)
      : olderDryersCount + olderWashersCount;
  const mixedFleetSum = newMachinesCount + olderMachinesCount;
  const fleetEntered =
    (typeof input.totalMachines === 'number' && Number.isFinite(input.totalMachines) && input.totalMachines >= 10) ||
    mixedFleetSum >= 10 ||
    newMachinesCount > 0 ||
    olderMachinesCount > 0 ||
    input.equipmentAgeConfirmed === true ||
    input.highSpeedMixConfirmed === true ||
    opt?.machineAuditProvided === true ||
    opt?.machineSerialsProvided === true;

  if (!leaseEntered || !fleetEntered) {
    return { ready: false, pendingLabel: 'Grade pending full inputs' };
  }
  return { ready: true, pendingLabel: 'Grade pending financials' };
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

  const hasConfirmedLease = Boolean(input.leaseTermConfirmed) || isExampleBovInput(input);
  const leaseLabel = !hasConfirmedLease
    ? 'Lease term not provided (lenders will ask)'
    : input.leaseTermBand === 'under_7'
      ? '<7 yrs remaining (Non-SBA)'
      : input.leaseTermBand === '7_10'
        ? '7–10 yrs remaining (Tight for SBA)'
        : input.leaseTermBand === '15_plus'
          ? '15+ yrs w/ options (SBA Ready)'
          : '10–15 yrs w/ options (SBA Ready)';

  // Defect #1: NEVER invent a Building Bucket in Business-Only mode!
  // Only populate businessAndBuilding when user selected Business + Building AND entered building inputs.
  const hasBuildingInputs =
    input.dealStructure === 'business_and_real_estate' &&
    (input.realEstateNoiAnnual > 0 ||
      (typeof input.buildingAppraisedValue === 'number' && input.buildingAppraisedValue > 0) ||
      (typeof input.marketRentAnnual === 'number' && input.marketRentAnnual > 0));

  let businessAndBuilding: BovSideBySideComparison['businessAndBuilding'] = null;
  if (hasBuildingInputs) {
    const bizReCore = core;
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

    businessAndBuilding = {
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
    };
  }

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
    businessAndBuilding,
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
  // Defensive: sanity.checks is read unguarded at multiple assembly points below.
  // evaluateBovInputSanityChecks is total today, but a malformed return must degrade
  // to "no checks" instead of crashing first paint with "reading 'checks'".
  const sanity: { checks: BovInputSanityCheck[]; requiresRentBasisChoice: boolean } =
    evaluateBovInputSanityChecks(
      normalizedInput,
      core.equationAudit.realEstateNoiUsed > 0 ? core.equationAudit.realEstateNoiUsed : undefined
    ) ?? { checks: [], requiresRentBasisChoice: false };
  const explainableConfidence = evaluateExplainableConfidence(
    normalizedInput,
    core,
    readiness,
    enrichment,
    sanity
  );
  const waterAuditStatusLabel = core.waterPhysicsAudit
    ? core.waterPhysicsAudit.summary
    : 'Not provided — verification owed';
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
      cleanbiGradeReady: canonicalMarket.cleanbiGradeReady,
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
      totalRangeSpreadPct: 0,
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
        asIsValueCappedMaxLoanUsd: 0,
        exitOptimizedValueCappedMaxLoanUsd: 0,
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
      walkAwayMath: null,
      roadmapCapMathNote: null,
      fixReconciliationLedger: {
        confirmedItems: [],
        unscaledConfirmedSumUsd: 0,
        adjustmentUsd: 0,
        adjustmentLabel: 'No confirmed fixes yet',
        confirmedHeadlineUpliftUsd: 0,
        totalEstimatedCostUsd: 0,
        netUpliftAfterCostUsd: 0,
        conditionalItems: [],
        conditionalPotentialTotalUsd: 0,
      },
      rangeDriversNote: "Enter this store's core numbers to calculate the defensible valuation range.",
      dscrMathAudit: {
        loanAmountUsd: 0,
        downPaymentUsd: 0,
        downPaymentPct: 10,
        ratePct: SBA_7A_DEFAULT_RATE_PCT,
        termYears: input.dealStructure === 'business_and_real_estate' ? 25 : 10,
        monthlyPaymentUsd: 0,
        annualDebtServiceUsd: 0,
        sdeUsedUsd: 0,
        sdeLabel: 'Pending store SDE',
        dscr: 0,
        maxLoanAtAppraisedValueUsd: 0,
        dscrSupportablePurchasePriceUsd: 0,
        sbaLimitCappedByValue: false,
        sbaLimitDisplayNote: "Enter this store's numbers to check SBA financing limits.",
      },
      revenueProofStatus: 'CLAIMED',
      revenueProofLabel: 'Pending — enter gross revenue & proof',
      calibrationProvenance: [],
      arithmeticIntegrity: {
        passed: true,
        roundingRule: 'Dollar targets rounded to nearest $1,000; multiples to 0.01x.',
        checks: [],
      },
      blockingExportErrors: sanity.checks
        .filter(
          (c) =>
            c.id === 'negative_input_rejected' ||
            c.id === 'sde_exceeds_gross' ||
            c.id === 'rent_exceeds_gross' ||
            c.id === 'machine_subcounts_mismatch'
        )
        .map((c) => c.title),
      auditTrail: {
        toolVersion: `WashBizHub BOV Engine ${BOV_ENGINE_VERSION}`,
        generatedAtIso: canonicalMarket.dataTimestampIso,
        entries: explainableConfidence.whatWeUsed.map((w) => ({
          field: w.label,
          value: w.value,
          sourceType: w.sourceTag ?? 'ENTERED',
          sourceDetail: w.source,
          timestampIso: canonicalMarket.dataTimestampIso,
        })),
      },
    };
  }

  // 4. Exact Blended SBA 7(a) Amortization, Value-Capped Loan Limit & Full DSCR Math (#13, #14)
  const includesRealEstate = normalizedInput.dealStructure === 'business_and_real_estate';
  const isExample = readiness.isExample;
  const opt = normalizedInput.optionalAuditInputs ?? {};
  const leaseConfirmed = Boolean(
    isExample ||
      normalizedInput.leaseTermConfirmed === true ||
      (typeof opt.exactLeaseYearsRemaining === 'number' && opt.exactLeaseYearsRemaining > 0)
  );
  // Compute exact guaranteed lease runway (remaining + options) when provided (#18)
  const resolvedLeaseOpts = resolveLeaseOptionDetails(opt);
  const exactTotalGuaranteedLeaseYears =
    typeof opt.exactLeaseYearsRemaining === 'number' && opt.exactLeaseYearsRemaining > 0
      ? opt.exactLeaseYearsRemaining + resolvedLeaseOpts.totalOptionYears
      : null;
  const leaseFailsSba10Yr =
    !includesRealEstate &&
    leaseConfirmed &&
    ((exactTotalGuaranteedLeaseYears !== null && exactTotalGuaranteedLeaseYears < 10) ||
      (exactTotalGuaranteedLeaseYears === null &&
        (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10')));
  const leaseIsSub7 =
    !includesRealEstate &&
    leaseConfirmed &&
    ((exactTotalGuaranteedLeaseYears !== null && exactTotalGuaranteedLeaseYears < 7) ||
      (exactTotalGuaranteedLeaseYears === null && input.leaseTermBand === 'under_7'));

  const sbaRatePct = SBA_7A_DEFAULT_RATE_PCT;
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
  // Assuming standard SBA 7(a) 10% buyer equity injection (90% LTV), capped at SBA 7(a) $5,000,000 statutory limit
  const maxSbaSupportablePurchasePrice = roundToThousand(maxSbaSupportableLoan / 0.9);
  const sbaStatutoryCapApplied = sbaAmortizationAudit.sbaStatutoryCapApplied;
  const maxLoanAtAppraisedValueUsd = Math.min(
    SBA_7A_MAX_STATUTORY_LOAN_USD,
    Math.round(sbaAmortizationAudit.baseLoanPrincipalUsd)
  );
  const assumedDownPaymentUsd = Math.round(sbaAmortizationAudit.equityInjectionUsd);
  const effectiveDownPaymentPct = sbaAmortizationAudit.equityInjectionPct;
  const sbaLimitCappedByValue = maxSbaSupportablePurchasePrice > core.asIsTarget && core.asIsTarget > 0;
  const amortModeLabel =
    sbaAmortizationAudit.amortizationMode === 'real_estate_300m'
      ? '25-yr real estate amort'
      : sbaAmortizationAudit.amortizationMode === 'blended_120_300m'
        ? `${sbaTermYears}-yr blended amort`
        : '10-yr business amort';
  const sbaLimitDisplayNote = sbaStatutoryCapApplied
    ? `SBA 7(a) statutory cap reached: max loan is $${SBA_7A_MAX_STATUTORY_LOAN_USD.toLocaleString('en-US')} (${effectiveDownPaymentPct}% / $${assumedDownPaymentUsd.toLocaleString('en-US')} buyer equity or SBA 504/conventional balance required on $${core.asIsTarget.toLocaleString('en-US')} value · ${amortModeLabel}).`
    : sbaLimitCappedByValue
      ? `Up to $${maxLoanAtAppraisedValueUsd.toLocaleString('en-US')} SBA loan (90% LTV · 10% down = $${assumedDownPaymentUsd.toLocaleString('en-US')} · ${amortModeLabel}). Cash flow alone could support up to $${maxSbaSupportablePurchasePrice.toLocaleString('en-US')}, but lenders cap financing at appraised value.`
      : `Cash flow supports up to $${maxSbaSupportablePurchasePrice.toLocaleString('en-US')} purchase price ($${Math.min(SBA_7A_MAX_STATUTORY_LOAN_USD, maxSbaSupportableLoan).toLocaleString('en-US')} loan at 90% LTV, 10% down · ${amortModeLabel}).`;

  if (sbaStatutoryCapApplied) {
    sanity.checks.push({
      id: 'sba_7a_5m_cap_exceeded',
      severity: 'warning',
      title: 'SBA 7(a) $5,000,000 Statutory Loan Cap Applied',
      metricLabel: '$5.0M SBA 7(a) Max',
      detail: `90% LTV on $${core.asIsTarget.toLocaleString('en-US')} exceeds the SBA 7(a) statutory maximum loan of $5,000,000. Loan principal is capped at $5,000,000 with $${assumedDownPaymentUsd.toLocaleString('en-US')} (${effectiveDownPaymentPct}%) buyer equity/secondary financing — consider SBA 504 (for real estate) or conventional bank debt.`,
      actionHint: 'For deals above $5.55M, pair SBA 504 real estate financing or conventional commercial debt.',
    });
  }

  const estimatedMonthlyDebtAtTarget = sbaAmortizationAudit.monthlyPaymentUsd;
  const targetAnnualDebt = sbaAmortizationAudit.annualDebtServiceUsd;
  const dscrAtTargetPrice =
    targetAnnualDebt > 0 ? Number((totalDebtCoverageCashFlow / targetAnnualDebt).toFixed(2)) : 0;

  const dscrMathAudit: BovDscrMathAudit = {
    loanAmountUsd: Math.round(sbaAmortizationAudit.baseLoanPrincipalUsd),
    downPaymentUsd: assumedDownPaymentUsd,
    downPaymentPct: effectiveDownPaymentPct,
    ratePct: sbaRatePct,
    termYears: sbaTermYears,
    amortizationMode: sbaAmortizationAudit.amortizationMode,
    monthlyPaymentUsd: estimatedMonthlyDebtAtTarget,
    annualDebtServiceUsd: Math.round(targetAnnualDebt),
    sdeUsedUsd: totalDebtCoverageCashFlow,
    sdeLabel: includesRealEstate
      ? `Recast SDE ($${core.sdeBreakdown.normalizedSde.toLocaleString()}) + RE NOI ($${Math.round(core.equationAudit.realEstateNoiUsed).toLocaleString()}) · ${amortModeLabel}`
      : `Recast SDE after rent ($${core.sdeBreakdown.normalizedSde.toLocaleString()}/yr · ${amortModeLabel})`,
    dscr: dscrAtTargetPrice,
    maxLoanAtAppraisedValueUsd,
    dscrSupportablePurchasePriceUsd: maxSbaSupportablePurchasePrice,
    sbaLimitCappedByValue,
    sbaStatutoryCapApplied,
    sbaLimitDisplayNote,
  };

  // SBA Bankability Score (0–100) & Status — NEVER assert unverified lease compliance or ignore quality flags (Round 4 #4 & #5)!
  const hasImplausibleMarginEval = sanity.checks.some(
    (c) => c.id === 'margin_unrealistic_for_market'
  );
  const hasThinRentSdeCushionEval =
    !includesRealEstate &&
    input.annualRent > 0 &&
    core.sdeBreakdown.normalizedSde > 0 &&
    input.annualRent >= core.sdeBreakdown.normalizedSde;
  const leaseFullySbaCompliantEval =
    includesRealEstate ||
    (leaseConfirmed &&
      !leaseFailsSba10Yr &&
      (isExample || opt.leaseAssignable === 'yes') &&
      opt.leaseDemolitionClause !== 'present');

  let bankabilityScore = 88;
  if (!includesRealEstate && !leaseConfirmed) {
    bankabilityScore -= 12;
  } else if (leaseIsSub7) {
    bankabilityScore -= 42;
  } else if (leaseFailsSba10Yr) {
    bankabilityScore -= 24;
  } else if (!includesRealEstate && !leaseFullySbaCompliantEval) {
    bankabilityScore -= 4;
  }
  if (!includesRealEstate && leaseConfirmed && opt.leaseAssignable === 'no') {
    bankabilityScore -= 18;
  } else if (!includesRealEstate && leaseConfirmed && opt.leaseDemolitionClause === 'present') {
    bankabilityScore -= 14;
  }
  if (!includesRealEstate && core.rentToRevenuePct >= 25) bankabilityScore -= 16;
  if (hasImplausibleMarginEval) bankabilityScore -= 10;
  if (hasThinRentSdeCushionEval) bankabilityScore -= 8;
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
    leaseFullySbaCompliantEval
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

  const dscrFailsFloor = dscrAtTargetPrice > 0 && dscrAtTargetPrice < 1.25;
  const hardNonBankable =
    dscrFailsFloor ||
    leaseIsSub7 ||
    input.revenueVerification === 'unverified_cash' ||
    core.sdeBreakdown.normalizedSde <= 0;

  const hasWarningSanityFlags = sanity.checks.some(
    (c) => c.severity === 'danger' || c.severity === 'warning'
  );

  const sbaBankabilityStatus: BovValuationResult['sbaBankabilityStatus'] = hardNonBankable
    ? 'Non-Bankable As-Is'
    : !includesRealEstate && !leaseConfirmed
      ? 'Conditional (Fixes Needed)'
      : !leaseFullySbaCompliantEval || hasImplausibleMarginEval
        ? 'Conditional (Fixes Needed)'
        : sbaBankabilityScore >= 75 && dscrAtTargetPrice >= 1.25
          ? 'SBA 7(a) Bankable'
          : 'Conditional (Fixes Needed)';

  const effectiveLtvPctHeadline = Math.max(0, Math.round(100 - effectiveDownPaymentPct));
  const sbaBankabilityHeadline =
    sbaBankabilityStatus === 'SBA 7(a) Bankable'
      ? hasWarningSanityFlags
        ? `Financeable at this value (${dscrAtTargetPrice.toFixed(2)}x DSCR on $${Math.round(sbaAmortizationAudit.baseLoanPrincipalUsd).toLocaleString()} loan · ${effectiveLtvPctHeadline}% LTV @ ${sbaRatePct}% / ${sbaTermYears} yrs) — lenders will still review flagged warnings below.`
        : `Financeable at this value (${dscrAtTargetPrice.toFixed(2)}x DSCR · $${estimatedMonthlyDebtAtTarget.toLocaleString()}/mo at ${sbaRatePct}% / ${sbaTermYears} yrs · ${effectiveDownPaymentPct}% down).`
      : sbaBankabilityStatus === 'Conditional (Fixes Needed)'
        ? !includesRealEstate && !leaseConfirmed
          ? `Cash flow covers debt (${dscrAtTargetPrice.toFixed(2)}x DSCR), but lease term is not provided yet — SBA lenders will ask for 10+ years remaining and assignability before approval.`
          : hasImplausibleMarginEval
            ? `Cash flow covers debt (${dscrAtTargetPrice.toFixed(2)}x DSCR), but lenders will require P&L/tax proof for the unusually high profit margin${!leaseFullySbaCompliantEval ? ' and written lease assignability' : ''}.`
            : !leaseFullySbaCompliantEval
              ? `Cash flow covers debt (${dscrAtTargetPrice.toFixed(2)}x DSCR) and lease length looks lender-friendly, but options/assignability are unverified${hasThinRentSdeCushionEval ? ' and rent-to-SDE cushion is thin' : ''}.`
              : `Cash flow covers debt (${dscrAtTargetPrice.toFixed(2)}x DSCR), but SBA lenders will flag rent burden, lease terms, or books verification first.`
        : dscrFailsFloor
          ? `Fails SBA 1.25x DSCR floor (${dscrAtTargetPrice.toFixed(2)}x DSCR on $${Math.round(totalDebtCoverageCashFlow).toLocaleString()}/yr debt-coverage cash flow vs. $${Math.round(targetAnnualDebt).toLocaleString()}/yr debt service) — requires a larger down payment, seller carryback, or lower price to qualify for SBA financing.`
          : leaseIsSub7
            ? 'Sub-7-year lease fails SBA SOP 50 10 8.1 term matching—extend lease to 10+ yrs before listing to unlock financed buyers.'
            : 'Unverified cash revenue blocks SBA 7(a) underwriting—reconcile water bills & card telemetry before going to market.';

  // 5. Institutional Alerts (Defects #6, #7, #18)
  const alerts: BovAlertItem[] = [];
  if (!includesRealEstate && !leaseConfirmed) {
    alerts.push({
      id: 'alert_lease_unconfirmed',
      severity: 'warning',
      title: 'Lease Term Not Provided — Lenders Will Ask',
      detail:
        'No lease length or renewal options were entered yet. SBA 7(a) lenders require 10+ years of guaranteed lease runway (remaining term + exercisable options) and clear assignment rights before closing.',
    });
  } else if (leaseFailsSba10Yr) {
    alerts.push({
      id: 'alert_lease',
      severity: leaseIsSub7 ? 'danger' : 'warning',
      title: leaseIsSub7
        ? 'SBA Lease-Term Deal Killer (<7 Yrs Remaining)'
        : exactTotalGuaranteedLeaseYears !== null
          ? `Lease Runway Below 10-Yr SBA Loan Term (${exactTotalGuaranteedLeaseYears} Yrs Total)`
          : 'Non-SBA Short Lease Penalty (7–10 Yrs · −0.65x)',
      detail:
        'SBA 7(a) lenders require guaranteed lease + options matching the 10-year loan term. Extending to 10+ yrs expands your buyer pool from ~18% all-cash to ~82% SBA-eligible.',
    });
  }
  if (!includesRealEstate && leaseConfirmed && opt.leaseAssignable === 'no') {
    alerts.push({
      id: 'alert_lease_assignability',
      severity: 'danger',
      title: 'Non-Assignable Lease Blocks Business Sale',
      detail: 'Landlord assignment consent is required to transfer the store to a buyer and close an SBA loan.',
    });
  } else if (!includesRealEstate && leaseConfirmed && opt.leaseDemolitionClause === 'present') {
    alerts.push({
      id: 'alert_lease_demolition',
      severity: 'danger',
      title: 'Demolition / Early Termination Clause Flagged',
      detail: 'SBA lenders reject leases with landlord demolition or unilateral early-termination clauses inside the 10-year loan term.',
    });
  }
  if (!includesRealEstate && core.rentToRevenuePct >= 25) {
    const rent25AlertVerb = core.rentToRevenuePct > 25.05 ? 'exceeds' : 'is at/above';
    alerts.push({
      id: 'alert_rent',
      severity: 'danger',
      title:
        core.rentCap310Applied
          ? `Rent-to-Revenue Trap (${core.rentToRevenuePct.toFixed(1)}% > 27% · 3.10x Cap)`
          : `High Rent Burden (${core.rentToRevenuePct.toFixed(1)}% ≥ 25% of Gross)`,
      detail:
        core.rentCap310Applied
          ? 'The Laundromat Doctrine caps multiples at 3.10x when occupancy exceeds 27% of gross. Grow WDF/vend revenue or negotiate NNN relief before listing.'
          : `Occupancy ${rent25AlertVerb} the 25% buyer/SBA comfort ceiling, compressing multiples and DSCR. Verify NNN caps or grow WDF/vend revenue.`,
    });
  }
  if (core.utilityToRevenuePct > leakUtilThreshold) {
    alerts.push({
      id: 'alert_utility',
      severity: 'danger',
      title: `Utility Leak / Underpricing Alert (${core.utilityToRevenuePct.toFixed(1)}% > ${leakUtilThreshold}%)`,
      detail: `Utilities exceeding ${leakUtilThreshold}% of gross in a ${utilityBenchmarkTier.toLowerCase()} market signal stuck dump valves, toilet/pipe leaks, or vend prices lagging local commercial tariffs.`,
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

  // 6. Custom 90-to-180 Day Pre-Listing Exit Strategy Generator (Defect #5: NEVER assume down machines, top-loaders, or missing WDF!)
  interface CandidateAction {
    id: string;
    timeframe: string;
    title: string;
    weakSpotDetected: string;
    actionPlan: string;
    estimatedCost: number;
    patchedInput: Partial<BovValuationInput>;
    conditionalOnInput?: 'down_machines' | 'wdf' | 'top_loaders' | null;
    isConditional?: boolean;
  }

  const candidates: CandidateAction[] = [];
  const hasLeaseConfirmedForRoadmap = leaseConfirmed;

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

  // Defect #5: NEVER assume down machines, top-loaders, or aged fleet when none were supplied!
  const downMachinesEntered =
    typeof opt.downMachinesCount === 'number' && opt.downMachinesCount > 0 ? Math.round(opt.downMachinesCount) : 0;
  const topLoadersEntered =
    typeof opt.topLoadersCount === 'number' && opt.topLoadersCount > 0 ? Math.round(opt.topLoadersCount) : 0;
  const newMachinesForRoadmap =
    typeof opt.newMachinesCount === 'number' && opt.newMachinesCount > 0 ? Math.round(opt.newMachinesCount) : 0;
  const majorityNewFleet =
    newMachinesForRoadmap > 0 && core.estimatedMachineCount > 0 && newMachinesForRoadmap / core.estimatedMachineCount >= 0.5;
  const fleetAgeConfirmedAged =
    !majorityNewFleet &&
    (isExample || input.equipmentAgeConfirmed === true) &&
    (input.equipmentAgeBand === '10_14' || input.equipmentAgeBand === '15_plus');

  if (downMachinesEntered > 0 || topLoadersEntered > 0 || fleetAgeConfirmedAged) {
    const titleBits: string[] = [];
    if (downMachinesEntered > 0) titleBits.push(`Repair ${downMachinesEntered} Down Machine${downMachinesEntered === 1 ? '' : 's'}`);
    if (topLoadersEntered > 0) titleBits.push(`Swap ${topLoadersEntered} Top-Loaders for 200G Fronts`);
    if (titleBits.length === 0) titleBits.push('Stage Targeted Retool on Aging Machines');
    candidates.push({
      id: 'targeted_dryer_retool',
      timeframe: 'Days 45–150',
      title: titleBits.join(' & '),
      weakSpotDetected:
        downMachinesEntered > 0
          ? `${downMachinesEntered} down machine(s) reported — restoring full floor capacity protects trailing-90-day revenue.`
          : topLoadersEntered > 0
            ? `${topLoadersEntered} top-loaders reported — upgrading to high-extract fronts cuts water/gas bills.`
            : `Confirmed aging fleet (${input.equipmentAgeBand.replace('_', '–').replace('plus', '+')} yrs) triggers a $${core.retoolCapexDeduction.toLocaleString()} CapEx haircut.`,
      actionPlan:
        downMachinesEntered > 0
          ? `Bring all ${downMachinesEntered} out-of-order machine(s) back online and log parts receipts so buyers verify 100% uptime.`
          : topLoadersEntered > 0
            ? `Replace ${topLoadersEntered} top-loaders with 200G high-extract washers to lower water/dryer utility cost and lift multiple quality.`
            : 'Service older machines, document preventative maintenance logs, and replace highest-wear units before listing.',
      estimatedCost:
        downMachinesEntered > 0 && !fleetAgeConfirmedAged
          ? Math.max(1_500, downMachinesEntered * 900)
          : input.equipmentAgeBand === '15_plus'
            ? 28_000
            : 12_000,
      patchedInput: {
        equipmentAgeBand: input.equipmentAgeBand === '15_plus' ? '10_14' : '5_9',
        equipmentAgeConfirmed: true,
        highSpeed200GMixPct: Math.max(50, input.highSpeed200GMixPct + 20),
        highSpeedMixConfirmed: true,
      },
    });
  }

  // Defect #5: Gate WDF fix strictly on WDF inputs — if WDF status not supplied, phrase conditionally ("IF you don't run WDF yet...")
  const wdfExplicitlyNotOffered = opt.offersWdf === false;
  const wdfBelowBreakEven =
    typeof opt.wdfLbsPerShift === 'number' && opt.wdfLbsPerShift > 0 && opt.wdfLbsPerShift < WDF_BREAK_EVEN_LBS_PER_SHIFT;
  const wdfStatusUnknown =
    opt.offersWdf == null &&
    opt.wdfLbsPerShift == null &&
    !(typeof opt.wdfAnnualRevenue === 'number' && opt.wdfAnnualRevenue > 0);
  if (
    (!includesRealEstate ? core.rentToRevenuePct > 21 : true) &&
    (isExample || wdfExplicitlyNotOffered || wdfBelowBreakEven || (wdfStatusUnknown && (hasMachineAuditForRoadmap || includesRealEstate)))
  ) {
    const wdfGrossLift = Math.round(input.annualGrossRevenue * 0.12);
    const wdfSdeLift = Math.round(wdfGrossLift * 0.35);
    const isCond = !isExample && wdfStatusUnknown;
    candidates.push({
      id: 'wdf_margin_lift',
      timeframe: 'Days 30–150',
      title: isCond
        ? includesRealEstate
          ? 'IF You Do Not Run Wash-Dry-Fold Yet: Add WDF to Grow Business SDE & DSCR'
          : 'IF You Do Not Run Wash-Dry-Fold Yet: Add WDF to Dilute Rent Ratio'
        : includesRealEstate
          ? 'Scale Wash-Dry-Fold Above 115 lbs/Shift to Expand Business SDE & DSCR'
          : 'Scale Wash-Dry-Fold Above 115 lbs/Shift to Dilute Rent Ratio',
      weakSpotDetected: includesRealEstate
        ? 'Adding high-margin drop-off WDF expands operating SDE on the same owned footprint and improves combined SBA debt coverage.'
        : `Rent at ${core.rentToRevenuePct.toFixed(1)}% of gross compresses buyer DSCR${core.rentCap310Applied ? ' and triggers the 3.10x Doctrine cap' : ''}.`,
      actionPlan: isCond
        ? 'Confirm whether you currently offer drop-off WDF. If not, adding attended WDF ($1.75–$2.15/lb above 115 lbs/shift break-even) can grow gross 10%–15% on the same footprint.'
        : 'Add attended drop-off WDF ($1.75–$2.15/lb, 115 lbs/shift break-even) and commercial accounts to expand gross 10%–15% on the same footprint.',
      estimatedCost: 4_500,
      conditionalOnInput: isCond ? 'wdf' : null,
      isConditional: isCond,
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
      title: 'Assemble Lender-Ready Books, Water Bills & Tax-Return Bridge',
      weakSpotDetected: 'Unverified books let buyers control negotiations and apply diligence retrades.',
      actionPlan:
        'Pair 3 years of Schedule C/1120S tax returns with 12–24 months of water bills, card statements, and an equipment list so SBA lenders underwrite 100% of reported cash flow.',
      estimatedCost: 1_500,
      patchedInput: {
        revenueVerification: 'utility_card_verified',
        revenueVerificationConfirmed: true,
        ownerInvolvement:
          input.ownerInvolvement === 'owner_operator' ? 'semi_absentee' : 'true_absentee',
        ownerInvolvementConfirmed: true,
        ownerWeeklyHours: Math.min(input.ownerWeeklyHours, 4),
      },
    });
  }
  // Defect #20: Vend-pricing optimization ONLY when averageWashVendUsd entered OR example store (never make vend-ceiling claims without vend input!)
  const hasVendInputForRoadmap =
    isExample || (typeof input.averageWashVendUsd === 'number' && input.averageWashVendUsd > 0);
  if (candidates.length < 3 && hasVendInputForRoadmap) {
    const vendLift = Math.round(input.annualGrossRevenue * 0.06);
    candidates.push({
      id: 'vend_pricing_optimization',
      timeframe: 'Days 30–90',
      title: 'Re-Index Large-Capacity Vend Pricing to Local HUD FMR Ceiling',
      weakSpotDetected: `Entered average wash vend ($${(input.averageWashVendUsd ?? 4.5).toFixed(2)}) may leave $0.50–$1.00/turn on large-capacity machines versus local rent capacity.`,
      actionPlan:
        'Benchmark nearby competitor vend cards against ZIP HUD Fair Market Rent and test a measured vend increase on 60lb–80lb washers before going to market.',
      estimatedCost: 500,
      patchedInput: {
        annualGrossRevenue: input.annualGrossRevenue + vendLift,
        sellerReportedSde: input.sellerReportedSde + Math.round(vendLift * 0.85),
      },
    });
  }

  // Evaluate standalone equity lift for each candidate, keeping conditional unconfirmed moves OUT of confirmed headline! (Round 4 #3)
  const scoredCandidates = candidates.map((cand) => {
    const simulated = runCoreValuationMath({ ...input, ...cand.patchedInput }, enrichment);
    const lift = Math.max(0, roundToThousand(simulated.asIsTarget - core.asIsTarget));
    return {
      ...cand,
      estimatedEquityLift: lift,
      netEquityGain: Math.max(0, lift - cand.estimatedCost),
    };
  });

  const confirmedCandidates = scoredCandidates
    .filter((c) => !c.isConditional)
    .sort((a, b) => b.netEquityGain - a.netEquityGain);
  const conditionalCandidates = scoredCandidates
    .filter((c) => Boolean(c.isConditional) && c.estimatedEquityLift > 0)
    .sort((a, b) => b.estimatedEquityLift - a.estimatedEquityLift);

  const top3Confirmed = confirmedCandidates.slice(0, 3);

  // Compute combined Exit-Optimized Value applying ONLY confirmed moves (conditional WDF stays OUT until user confirms!)
  let optimizedInput: BovValuationInput = { ...input };
  for (const step of top3Confirmed) {
    optimizedInput = { ...optimizedInput, ...step.patchedInput };
  }
  const optimizedCore = top3Confirmed.length > 0 ? runCoreValuationMath(optimizedInput, enrichment) : core;
  const hasLeaseUnlock = !includesRealEstate && leaseFailsSba10Yr;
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

  // 7. Buyer-Pool & SBA 7(a) Financing Reach Meter (As-Is vs. Exit-Optimized — value-capped 90% LTV headlines!)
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
  const asIsValueCappedMaxLoanUsd = Math.min(
    SBA_7A_MAX_STATUTORY_LOAN_USD,
    Math.round(sbaAmortizationAudit.baseLoanPrincipalUsd)
  );
  const exitOptimizedValueCappedMaxLoanUsd = Math.min(
    SBA_7A_MAX_STATUTORY_LOAN_USD,
    Math.round(exitOptimizedTarget * 0.9)
  );

  let asIsBuyerPoolPct = 82;
  let asIsPoolLabel = 'Full SBA 7(a) + Cash Buyer Pool (BENCHMARK)';
  if (!includesRealEstate && !leaseConfirmed) {
    asIsBuyerPoolPct = 42;
    asIsPoolLabel = 'Pending Lease Verification (BENCHMARK — SBA Requires 10+ Yrs)';
  } else if (leaseIsSub7) {
    asIsBuyerPoolPct = 18;
    asIsPoolLabel = 'All-Cash Buyers Only (BENCHMARK — Lease <7 Yrs Blocks SBA)';
  } else if (leaseFailsSba10Yr) {
    asIsBuyerPoolPct = 24;
    asIsPoolLabel = 'All-Cash & Heavy-Equity Pool (BENCHMARK — Lease <10 Yrs)';
  } else if (input.revenueVerification === 'unverified_cash') {
    asIsBuyerPoolPct = 22;
    asIsPoolLabel = 'Cash-Heavy Buyers Only (BENCHMARK — Unverified Books)';
  } else if (!includesRealEstate && core.rentToRevenuePct >= 25) {
    asIsBuyerPoolPct = 46;
    asIsPoolLabel = 'Conditional SBA Pool (BENCHMARK — Rent ≥25% Review)';
  } else if (dscrAtTargetPrice < 1.25 || input.revenueVerification === 'hybrid_partial') {
    asIsBuyerPoolPct = 66;
    asIsPoolLabel = 'Selective SBA + Operator Pool (BENCHMARK)';
  } else if (includesRealEstate) {
    asIsBuyerPoolPct = 88;
    asIsPoolLabel = 'SBA 7(a)/504 25-Yr + Institutional Pool (BENCHMARK)';
  }

  const exitOptimizedBuyerPoolPct = includesRealEstate ? 92 : 84;
  const exitOptimizedPoolLabel = includesRealEstate
    ? 'Full 25-Yr SBA 7(a)/504 + Cash Buyer Pool (BENCHMARK)'
    : 'Full 10-Yr SBA 7(a) + Multi-Store Operator Pool (BENCHMARK)';
  const buyerPoolGainPct = Math.max(0, exitOptimizedBuyerPoolPct - asIsBuyerPoolPct);

  const primaryUnlockNote =
    !includesRealEstate && !leaseConfirmed
      ? 'Modeled SBA 7(a) benchmark: confirming 10+ years of remaining lease + options unlocks full financed buyer reach.'
      : leaseFailsSba10Yr
        ? `Modeled SBA 7(a) benchmark: securing 10+ yr lease options expands financed buyer reach from ~${asIsBuyerPoolPct}% (all-cash) to ~${exitOptimizedBuyerPoolPct}% (SBA-eligible).`
        : input.revenueVerification !== 'utility_card_verified'
          ? `Modeled SBA 7(a) benchmark: uploading card telemetry + 24-month water-bill proof expands lender-backed buyer reach from ~${asIsBuyerPoolPct}% to ~${exitOptimizedBuyerPoolPct}%.`
          : `Modeled SBA 7(a) benchmark: store clears core SBA 7(a) underwriting—packaging lender-ready books maximizes competitive multi-bid reach (~${exitOptimizedBuyerPoolPct}%).`;

  const buyerPoolReach: BovBuyerPoolReach = {
    asIsBuyerPoolPct,
    exitOptimizedBuyerPoolPct,
    asIsPoolLabel,
    exitOptimizedPoolLabel,
    asIsMaxSbaLoan: Math.min(SBA_7A_MAX_STATUTORY_LOAN_USD, maxSbaSupportableLoan),
    exitOptimizedMaxSbaLoan: Math.min(SBA_7A_MAX_STATUTORY_LOAN_USD, exitOptimizedMaxSbaLoan),
    asIsValueCappedMaxLoanUsd,
    exitOptimizedValueCappedMaxLoanUsd,
    asIsMaxSbaPurchasePrice: maxSbaSupportablePurchasePrice,
    exitOptimizedMaxSbaPurchasePrice,
    sbaTermYears,
    sbaRatePct,
    buyerPoolGainPct,
    primaryUnlockNote,
  };

  // 8. HUD-Powered Vend-Price, WDF & Lease Upside Simulator (strictly capped, unchecked by default)
  const upsideSimulator = buildHudUpsideSimulator(input, core, enrichment);

  // Round 4 #3: Exact Fix Reconciliation Ledger — unscaled items + cap/synergy = confirmed headline (conditional stays separate!)
  const reconcileRoadmapLifts = (
    steps: BovExitActionStep[],
    targetTotal: number
  ): { reconciled: BovExitActionStep[]; rawSum: number; adjustmentUsd: number; adjustmentLabel: string; capNote: string | null } => {
    const rawSum = steps.reduce((sum, s) => sum + Math.max(0, s.estimatedEquityLift), 0);
    const adjustmentUsd = targetTotal - rawSum;
    const adjustmentLabel =
      adjustmentUsd === 0
        ? 'Exact match (no cap or synergy adjustment)'
        : adjustmentUsd < 0
          ? roadmapCapApplied
            ? `Pre-listing uplift cap (≤${hasLeaseUnlock ? '55%' : '40%'} of As-Is value)`
            : 'Overlap adjustment (combined moves)'
          : 'Compounding synergy (higher SDE × improved multiple)';
    if (steps.length === 0 || targetTotal <= 0) {
      return {
        reconciled: steps.map((s) => ({ ...s, estimatedEquityLift: 0, netEquityGain: 0 })),
        rawSum,
        adjustmentUsd: 0,
        adjustmentLabel: 'No confirmed fixes active',
        capNote: null,
      };
    }
    const scale = rawSum > 0 ? targetTotal / rawSum : 0;
    const scaled = steps.map((s) => ({
      ...s,
      estimatedEquityLift: rawSum > 0 ? roundToThousand(Math.max(0, s.estimatedEquityLift) * scale) : 0,
    }));
    // Distribute any $1,000 rounding residual to the largest step so sum(steps) === targetTotal EXACTLY!
    const currentSum = scaled.reduce((sum, s) => sum + s.estimatedEquityLift, 0);
    const residual = targetTotal - currentSum;
    if (residual !== 0 && scaled.length > 0) {
      let bestIdx = 0;
      for (let i = 1; i < scaled.length; i++) {
        if (scaled[i].estimatedEquityLift > scaled[bestIdx].estimatedEquityLift) {
          bestIdx = i;
        }
      }
      scaled[bestIdx].estimatedEquityLift = Math.max(0, scaled[bestIdx].estimatedEquityLift + residual);
    }
    const reconciled = scaled.map((s) => ({
      ...s,
      netEquityGain: Math.max(0, s.estimatedEquityLift - s.estimatedCost),
    }));
    const capNote =
      adjustmentUsd !== 0
        ? `Ledger: unscaled standalone moves = +$${rawSum.toLocaleString('en-US')}, ${adjustmentLabel.toLowerCase()} = ${adjustmentUsd >= 0 ? '+' : '−'}$${Math.abs(adjustmentUsd).toLocaleString('en-US')} → confirmed headline = +$${targetTotal.toLocaleString('en-US')}.`
        : null;
    return { reconciled, rawSum, adjustmentUsd, adjustmentLabel, capNote };
  };

  const rawDeterministicRoadmap: BovExitActionStep[] = top3Confirmed.map((step, index) => ({
    id: step.id,
    priority: (index + 1) as 1 | 2 | 3,
    timeframe: step.timeframe,
    title: step.title,
    weakSpotDetected: step.weakSpotDetected,
    actionPlan: step.actionPlan,
    estimatedCost: step.estimatedCost,
    estimatedEquityLift: step.estimatedEquityLift,
    netEquityGain: Math.max(0, step.estimatedEquityLift - step.estimatedCost),
    conditionalOnInput: null,
    isConditional: false,
  }));

  const rawAiMoves = enrichment?.aiPreListingMoves?.slice(0, 3) ?? [];
  const baseRoadmap: BovExitActionStep[] =
    rawAiMoves.length > 0
      ? rawAiMoves.map((m, idx) => ({
          id: `gemini_move_${idx + 1}`,
          priority: (idx + 1) as 1 | 2 | 3,
          timeframe: m.timeframe,
          title: m.title,
          weakSpotDetected: m.dataSources.join(' · '),
          actionPlan: m.rationale,
          estimatedCost: m.estimatedCost,
          estimatedEquityLift: Math.max(0, roundToThousand(m.estimatedEquityLift)),
          netEquityGain: Math.max(0, roundToThousand(m.estimatedEquityLift) - m.estimatedCost),
          conditionalOnInput: null,
          isConditional: false,
        }))
      : rawDeterministicRoadmap;

  const {
    reconciled: exitRoadmap,
    rawSum: unscaledConfirmedSumUsd,
    adjustmentUsd: ledgerAdjustmentUsd,
    adjustmentLabel: ledgerAdjustmentLabel,
    capNote: roadmapCapMathNote,
  } = reconcileRoadmapLifts(baseRoadmap, totalEquityUplift);

  const totalFixEstimatedCostUsd = exitRoadmap.reduce((sum, s) => sum + Math.max(0, s.estimatedCost), 0);
  const fixReconciliationLedger: BovFixReconciliationLedger = {
    confirmedItems: baseRoadmap.map((s) => ({
      id: s.id,
      title: s.title,
      unscaledLiftUsd: s.estimatedEquityLift,
    })),
    unscaledConfirmedSumUsd,
    adjustmentUsd: ledgerAdjustmentUsd,
    adjustmentLabel: ledgerAdjustmentLabel,
    confirmedHeadlineUpliftUsd: totalEquityUplift,
    totalEstimatedCostUsd: totalFixEstimatedCostUsd,
    netUpliftAfterCostUsd: Math.max(0, totalEquityUplift - totalFixEstimatedCostUsd),
    conditionalItems: conditionalCandidates.map((c) => ({
      id: c.id,
      title: c.title,
      potentialLiftUsd: c.estimatedEquityLift,
      conditionPrompt: c.actionPlan,
      conditionalOnInput: c.conditionalOnInput ?? 'wdf',
    })),
    conditionalPotentialTotalUsd: conditionalCandidates.reduce((s, c) => s + c.estimatedEquityLift, 0),
  };

  const fixImpactCapApplied =
    upsideSimulator.fixImpactCapApplied || roadmapCapApplied || Boolean(roadmapCapMathNote);

  // 9. Revenue Proof Hierarchy (Pillar 1): Self-typed numbers are NEVER PROVEN — PROVEN strictly requires uploaded/verified docs!
  const hasSelfTypedProofInputs = Boolean(
    core.waterPhysicsAudit !== null ||
      (typeof input.taxReturnGrossAnnual === 'number' && input.taxReturnGrossAnnual > 0) ||
      (typeof input.cardProcessorAnnualDeposits === 'number' && input.cardProcessorAnnualDeposits > 0) ||
      input.revenueVerification === 'utility_card_verified'
  );
  const hasUploadedDocVerification = input.uploadedDocsVerified === true;
  const revenueProofStatus: BovValuationResult['revenueProofStatus'] =
    hasUploadedDocVerification && hasSelfTypedProofInputs
      ? 'PROVEN'
      : hasSelfTypedProofInputs ||
          (input.revenueVerificationConfirmed === true && input.revenueVerification === 'hybrid_partial')
        ? 'PARTIALLY_PROVEN'
        : 'CLAIMED';
  const revenueProofLabel =
    revenueProofStatus === 'PROVEN'
      ? 'PROVEN (verified by uploaded water bills, tax returns, or card statements)'
      : hasSelfTypedProofInputs
        ? 'SELF-REPORTED (UNVERIFIED — upload water bills, tax return, or card statements to mark PROVEN)'
        : revenueProofStatus === 'PARTIALLY_PROVEN'
          ? 'SELF-REPORTED PARTIAL (hybrid records — upload water/tax/card proof)'
          : 'CLAIMED (unproven seller figure — upload water bills, tax return, or card statements)';

  // 10. Seller Walk-Away + Buyer Monthly Payment at Low / Mid / High (#12, #24)
  const resolvedLoanPayoff =
    (typeof normalizedInput.existingLoanBalanceUsd === 'number' && normalizedInput.existingLoanBalanceUsd > 0
      ? Math.round(normalizedInput.existingLoanBalanceUsd)
      : null) ??
    (typeof opt.debtPayoffUsd === 'number' && opt.debtPayoffUsd > 0 ? Math.round(opt.debtPayoffUsd) : null);

  let walkAwayMath: BovWalkAwayMath | null = null;
  if (resolvedLoanPayoff !== null && core.asIsTarget > 0) {
    const brokerFeeIsAssumed =
      normalizedInput.brokerFeePct == null || !Number.isFinite(normalizedInput.brokerFeePct);
    const brokerFeePct = brokerFeeIsAssumed ? 10 : clamp(normalizedInput.brokerFeePct!, 0, 15);
    const calcClosing = (price: number) => Math.max(3_500, Math.round((price * 0.02) / 100) * 100);
    const calcBroker = (price: number) => Math.round((price * (brokerFeePct / 100)) / 100) * 100;

    const feeLow = calcBroker(core.asIsLow);
    const feeTarget = calcBroker(core.asIsTarget);
    const feeHigh = calcBroker(core.asIsHigh);
    const closeLow = calcClosing(core.asIsLow);
    const closeTarget = calcClosing(core.asIsTarget);
    const closeHigh = calcClosing(core.asIsHigh);

    const netLow = core.asIsLow - resolvedLoanPayoff - feeLow - closeLow;
    const netTarget = core.asIsTarget - resolvedLoanPayoff - feeTarget - closeTarget;
    const netHigh = core.asIsHigh - resolvedLoanPayoff - feeHigh - closeHigh;

    const lowAmort = calculateBlendedSba7aAmortization({
      totalProjectCost: core.asIsLow,
      realEstateValue: includesRealEstate ? core.realEstateValue : 0,
      equityInjectionPct: 10,
      annualRatePct: sbaRatePct,
      financeGuarantyFee: true,
      feeWaiverEligible: input.sbaRuralFeeWaiver === true,
    });
    const highAmort = calculateBlendedSba7aAmortization({
      totalProjectCost: core.asIsHigh,
      realEstateValue: includesRealEstate ? core.realEstateValue : 0,
      equityInjectionPct: 10,
      annualRatePct: sbaRatePct,
      financeGuarantyFee: true,
      feeWaiverEligible: input.sbaRuralFeeWaiver === true,
    });

    walkAwayMath = {
      salePriceLow: core.asIsLow,
      salePriceTarget: core.asIsTarget,
      salePriceHigh: core.asIsHigh,
      loanPayoffUsd: resolvedLoanPayoff,
      brokerFeePct,
      brokerFeeIsAssumed,
      estimatedBrokerFeeLow: feeLow,
      estimatedBrokerFeeAtTarget: feeTarget,
      estimatedBrokerFeeHigh: feeHigh,
      estimatedClosingCostsLow: closeLow,
      estimatedClosingCostsAtTarget: closeTarget,
      estimatedClosingCostsHigh: closeHigh,
      netWalkAwayLow: netLow,
      netWalkAwayTarget: netTarget,
      netWalkAwayHigh: netHigh,
      isUnderwaterAtTarget: netTarget < 0,
      buyerDownPaymentLow: Math.round(lowAmort.equityInjectionUsd),
      buyerDownPaymentTarget: Math.round(sbaAmortizationAudit.equityInjectionUsd),
      buyerDownPaymentHigh: Math.round(highAmort.equityInjectionUsd),
      buyerMonthlyPaymentLow: lowAmort.monthlyPaymentUsd,
      buyerMonthlyPaymentTarget: sbaAmortizationAudit.monthlyPaymentUsd,
      buyerMonthlyPaymentHigh: highAmort.monthlyPaymentUsd,
      buyerRatePct: sbaRatePct,
      buyerTermYears: sbaTermYears,
      closingFeeEstimateNote: `Fee & closing costs are estimates (${brokerFeePct}% ${brokerFeeIsAssumed ? 'ASSUMED ' : ''}brokerage + ~2% / $3,500 min escrow/legal). Adjust if selling direct (FSBO).`,
      plainEnglishNote:
        netTarget < 0
          ? `At $${core.asIsTarget.toLocaleString('en-US')}, paying off your $${resolvedLoanPayoff.toLocaleString('en-US')} loan plus estimated selling costs leaves a shortfall of $${Math.abs(netTarget).toLocaleString('en-US')} — confirm whether your SDE already deducted your loan payment (adding it back can double value).`
          : `At $${core.asIsTarget.toLocaleString('en-US')}, after paying off your $${resolvedLoanPayoff.toLocaleString('en-US')} loan and estimated selling costs, you walk away with roughly $${netTarget.toLocaleString('en-US')} (range $${netLow.toLocaleString('en-US')} to $${netHigh.toLocaleString('en-US')}).`,
    };
  }

  // 11. Market Calibration Provenance (#23)
  const stateLabel = enrichment?.state || core.metroCalibrationLabel || 'U.S. Regional';
  const calibrationDate = canonicalMarket.dataTimestampIso.slice(0, 10);
  const calibrationProvenance: BovCalibrationProvenanceItem[] = [
    {
      metric: 'Water & Sewer Rate',
      valueLabel: `$${core.metroWaterTariffPerCcfUsd.toFixed(2)}/CCF`,
      source: 'WashBizHub Municipal Tariff Table (BENCHMARK — not live utility bill)',
      geography: core.metroCalibrationLabel || stateLabel,
      vintage: '2026 Annual Schedule',
      sourceTag: 'BENCHMARK',
    },
    {
      metric: 'Commercial Electric Rate',
      valueLabel: enrichment
        ? `${enrichment.signals.utilitySolar.electricCentsPerKwh.toFixed(1)}¢/kWh`
        : `${utilityBenchmarkTier}`,
      source: enrichment?.signals.utilitySolar.nrelLive
        ? `NREL / EIA Commercial Rate (${enrichment.signals.utilitySolar.utilityProviderName || stateLabel})`
        : `State Commercial Average (${stateLabel})`,
      geography: enrichment?.city ? `${enrichment.city}, ${enrichment.state}` : stateLabel,
      vintage: enrichment?.signals.utilitySolar.nrelLive ? calibrationDate : 'EIA 2025–2026 State Benchmark',
      sourceTag: enrichment?.signals.utilitySolar.nrelLive ? 'LIVE' : 'BENCHMARK',
    },
    {
      metric: 'Market Retail Rent ($/sf)',
      valueLabel: enrichment
        ? `$${enrichment.signals.buildingLease.benchmarkRentPerSqFtAnnual}/sf/yr`
        : 'Not scanned',
      source: enrichment?.signals.buildingLease.perplexityLive
        ? 'Live Retail Lease Comps'
        : 'Metro / State NNN Benchmark',
      geography: core.metroCalibrationLabel || stateLabel,
      vintage: enrichment?.signals.buildingLease.perplexityLive ? calibrationDate : '2026 Benchmark',
      sourceTag: enrichment?.signals.buildingLease.perplexityLive ? 'LIVE' : enrichment ? 'BENCHMARK' : 'PENDING',
    },
    {
      metric: 'Roof Solar Potential',
      valueLabel:
        enrichment?.signals.utilitySolar.solarLive && enrichment.signals.utilitySolar.solarPotentialKw
          ? `${enrichment.signals.utilitySolar.solarPotentialKw} kW`
          : enrichment
            ? enrichment.signals.utilitySolar.solarTier
            : 'Pending',
      source: enrichment?.signals.utilitySolar.solarLive ? 'Google Solar API' : 'Regional Roof Benchmark',
      geography: enrichment?.formattedAddress || stateLabel,
      vintage: enrichment?.signals.utilitySolar.solarLive ? calibrationDate : 'Benchmark',
      sourceTag: enrichment?.signals.utilitySolar.solarLive ? 'LIVE' : enrichment ? 'BENCHMARK' : 'PENDING',
    },
  ];

  // 12. Arithmetic Integrity Self-Audit (#22)
  const modSum = Number(
    (BOV_BASE_SDE_MULTIPLE + core.modifiers.reduce((s, m) => s + m.deltaMultiple, 0)).toFixed(2)
  );
  const roadmapStepSum = exitRoadmap.reduce((s, step) => s + step.estimatedEquityLift, 0);
  const integrityChecks: BovArithmeticIntegrityAudit['checks'] = [
    {
      id: 'multiple_sum',
      label: 'Base multiple + modifiers = raw multiple',
      passed: Math.abs(modSum - core.equationAudit.rawUncappedMultiple) < 0.02,
      detail: `${BOV_BASE_SDE_MULTIPLE.toFixed(2)}x + modifiers = ${modSum.toFixed(2)}x (final ${core.impliedMultiple.toFixed(2)}x)`,
    },
    {
      id: 'buckets_sum',
      label: 'Business value + Building value = Total As-Is',
      passed: core.businessValueTarget + core.realEstateValue === core.asIsTarget,
      detail: `$${core.businessValueTarget.toLocaleString()} + $${core.realEstateValue.toLocaleString()} = $${core.asIsTarget.toLocaleString()}`,
    },
    {
      id: 'fixes_sum',
      label: 'Fix step lifts sum exactly to headline uplift',
      passed: exitRoadmap.length === 0 || roadmapStepSum === totalEquityUplift,
      detail: `Steps sum $${roadmapStepSum.toLocaleString()} vs headline $${totalEquityUplift.toLocaleString()}`,
    },
    {
      id: 'walkaway_sum',
      label: 'Walk-away net = Price − Loan − Fee − Closing',
      passed:
        !walkAwayMath ||
        walkAwayMath.salePriceTarget -
          walkAwayMath.loanPayoffUsd -
          walkAwayMath.estimatedBrokerFeeAtTarget -
          walkAwayMath.estimatedClosingCostsAtTarget ===
          walkAwayMath.netWalkAwayTarget,
      detail: walkAwayMath
        ? `$${walkAwayMath.salePriceTarget.toLocaleString()} − $${walkAwayMath.loanPayoffUsd.toLocaleString()} − $${walkAwayMath.estimatedBrokerFeeAtTarget.toLocaleString()} − $${walkAwayMath.estimatedClosingCostsAtTarget.toLocaleString()} = $${walkAwayMath.netWalkAwayTarget.toLocaleString()}`
        : 'No loan payoff entered',
    },
  ];
  const arithmeticIntegrity: BovArithmeticIntegrityAudit = {
    passed: integrityChecks.every((c) => c.passed),
    roundingRule: 'Dollar targets & step lifts rounded to nearest $1,000; multiples to 0.01x; percentages to 0.1%.',
    checks: integrityChecks,
  };

  // 13. End-to-End Exportable Audit Trail (#25)
  const auditTrail: BovAuditTrail = {
    toolVersion: `WashBizHub BOV Engine ${BOV_ENGINE_VERSION}`,
    generatedAtIso: canonicalMarket.dataTimestampIso,
    entries: [
      ...explainableConfidence.whatWeUsed.map((w) => ({
        field: w.label,
        value: w.value,
        sourceType: w.sourceTag ?? (readiness.isExample ? 'EXAMPLE' : 'ENTERED'),
        sourceDetail: w.source,
        timestampIso: canonicalMarket.dataTimestampIso,
      })),
      ...calibrationProvenance.map((p) => ({
        field: p.metric,
        value: p.valueLabel,
        sourceType: p.sourceTag === 'LIVE' ? ('LIVE' as const) : ('BENCHMARK' as const),
        sourceDetail: `${p.source} (${p.geography} · ${p.vintage})`,
        timestampIso: canonicalMarket.dataTimestampIso,
      })),
      {
        field: 'Revenue Proof Status',
        value: revenueProofLabel,
        sourceType: revenueProofStatus === 'PROVEN' ? 'ENTERED' : 'ASSUMED',
        sourceDetail: 'WashBizHub Revenue Proof Hierarchy',
        timestampIso: canonicalMarket.dataTimestampIso,
      },
      {
        field: 'SBA 7(a) Underwriting Terms',
        value: `${sbaRatePct}% rate · ${sbaTermYears}-yr term · ${effectiveDownPaymentPct}% down (${effectiveLtvPctHeadline}% LTV${sbaStatutoryCapApplied ? ' · $5M SBA 7(a) Cap' : ''})`,
        sourceType: 'BENCHMARK',
        sourceDetail: 'SBA SOP 50 10 8.1 Prime + Max Spread',
        timestampIso: canonicalMarket.dataTimestampIso,
      },
    ],
  };

  const totalRangeSpreadPct =
    core.asIsTarget > 0
      ? Number(
          Math.max(
            0.5,
            ((core.asIsHigh - core.asIsLow) / (2 * core.asIsTarget)) * 100
          ).toFixed(1)
        )
      : core.confidenceSpreadPct;

  const blockingExportErrors = sanity.checks
    .filter(
      (c) =>
        c.id === 'negative_input_rejected' ||
        c.id === 'sde_exceeds_gross' ||
        c.id === 'rent_exceeds_gross' ||
        c.id === 'machine_subcounts_mismatch'
    )
    .map((c) => c.title);

  return {
    locationLabel: core.locationLabel,
    cleanbiGrade: canonicalMarket.cleanbiGrade,
    cleanbiScore: canonicalMarket.cleanbiScore,
    cleanbiGradeReady: canonicalMarket.cleanbiGradeReady,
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
    totalRangeSpreadPct,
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
    walkAwayMath,
    roadmapCapMathNote,
    fixReconciliationLedger,
    rangeDriversNote: core.rangeDriversNote,
    dscrMathAudit,
    revenueProofStatus,
    revenueProofLabel,
    calibrationProvenance,
    arithmeticIntegrity,
    blockingExportErrors,
    auditTrail,
  };
}
