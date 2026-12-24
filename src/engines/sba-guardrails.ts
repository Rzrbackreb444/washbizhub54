/**
 * WashBizHub Four Bank-Grade SBA Underwriting Guardrails Engine.
 * Pure deterministic calculations decoupled from React UI for repeatable underwriting & unit testing.
 *
 * Guardrails:
 * 1. Rent-to-Revenue Ratio Badge:
 *    - Green: <= 20% ('Healthy')
 *    - Yellow: 20.1%–25% ('Tight Margin')
 *    - Red: > 25% ('Lease Renegotiation Required')
 * 2. Utility / Water-Bill Reality Check (21% default benchmark):
 *    - Flags 'Implied Revenue Variance' whenever total monthly utilities < 15% or > 28% of gross.
 * 3. True Cash to Close Breakdown:
 *    - Down Payment + SBA Guarantee Fee (3.0% of guaranteed loan portion)
 *      + Est. Closing Costs (2.0% of loan, min $8,000) + Initial Working Capital ($10k–$25k).
 * 4. SBA 10-Year Lease-Horizon Hard Stop:
 *    - Whenever Real Estate is NOT included and remaining lease term (incl. options) < 10 years,
 *      triggers high-contrast 'Lease Extension Required for SBA 7(a)' warning.
 */

import {
  evaluateCleanbiRedFlagCaps,
  evaluateRecastPaybackTest,
  evaluateSbaSop501081Compliance,
  type CleanbiRedFlagCapResult,
  type RecastPaybackTestResult,
  type SbaSop501081ComplianceResult,
} from './doctrine-underwriting.ts';
import { pctOfBase } from './bov-valuation-engine';

export type RentGuardrailStatus =
  | 'owner_occupied'
  | 'healthy'
  | 'tight_margin'
  | 'renegotiation_required';

export interface RentToRevenueGuardrail {
  ratioPercent: number;
  status: RentGuardrailStatus;
  tone: 'green' | 'yellow' | 'red';
  badgeLabel: string;
  detail: string;
}

export type UtilityRealityStatus =
  | 'insufficient_data'
  | 'aligned'
  | 'low_utility_overstated_risk'
  | 'high_utility_leak_or_cash_risk';

export interface UtilityRealityGuardrail {
  monthlyUtilitiesTotal: number;
  reportedMonthlyGross: number;
  utilityToRevenuePercent: number;
  benchmarkPercent: number;
  impliedMonthlyGross: number;
  impliedRevenueVarianceDollars: number;
  impliedRevenueVariancePercent: number;
  varianceFlagged: boolean;
  status: UtilityRealityStatus;
  tone: 'green' | 'yellow' | 'red';
  badgeLabel: string;
  detail: string;
}

export interface TrueCashToCloseBreakdown {
  downPayment: number;
  sbaLoanPrincipal: number;
  sbaGuaranteedSharePercent: number;
  sbaGuaranteedPortion: number;
  sbaGuaranteeFee: number;
  estimatedClosingCosts: number;
  initialWorkingCapital: number;
  totalTrueCashToClose: number;
}

export interface SbaLeaseHardStopGuardrail {
  triggered: boolean;
  realEstateIncluded: boolean;
  remainingLeaseYears: number;
  tone: 'green' | 'red';
  badgeLabel: string;
  detail: string;
}

export interface SbaUnderwritingGuardrails {
  rentToRevenue: RentToRevenueGuardrail;
  utilityReality: UtilityRealityGuardrail;
  trueCashToClose: TrueCashToCloseBreakdown;
  leaseHardStop: SbaLeaseHardStopGuardrail;
  sbaSop501081: SbaSop501081ComplianceResult;
  recastPayback: RecastPaybackTestResult;
  cleanbiCaps: CleanbiRedFlagCapResult;
}

export const UTILITY_BENCHMARK_PERCENT = 21;
export const UTILITY_LOW_FLAG_PERCENT = 15;
export const UTILITY_HIGH_FLAG_PERCENT = 28;
export const SBA_GUARANTEE_FEE_RATE = 0.03;
export const CLOSING_COSTS_LOAN_RATE = 0.02;
export const MIN_CLOSING_COSTS_DOLLARS = 8_000;
export const MIN_WORKING_CAPITAL_DOLLARS = 10_000;
export const MAX_WORKING_CAPITAL_DOLLARS = 25_000;
export const DEFAULT_WORKING_CAPITAL_DOLLARS = 15_000;

/**
 * 1. Rent-to-Revenue Ratio Guardrail
 */
export function evaluateRentToRevenueGuardrail(params: {
  monthlyRent: number;
  monthlyGrossRevenue: number;
  realEstateIncluded: boolean;
}): RentToRevenueGuardrail {
  if (params.realEstateIncluded) {
    return {
      ratioPercent: 0,
      status: 'owner_occupied',
      tone: 'green',
      badgeLabel: 'Healthy · Owner-Occupied',
      detail: 'Real estate included eliminates third-party rent drag (0% rent-to-revenue).',
    };
  }

  const rent = Math.max(0, params.monthlyRent);
  const gross = Math.max(0, params.monthlyGrossRevenue);
  const ratioPercent = Number(pctOfBase(rent, gross).toFixed(1));

  if (ratioPercent <= 20) {
    return {
      ratioPercent,
      status: 'healthy',
      tone: 'green',
      badgeLabel: 'Healthy',
      detail: `Rent at ${ratioPercent.toFixed(1)}% of gross sits inside the <=20% bankable sweet spot.`,
    };
  }

  if (ratioPercent <= 25) {
    return {
      ratioPercent,
      status: 'tight_margin',
      tone: 'yellow',
      badgeLabel: 'Tight Margin',
      detail: `Rent at ${ratioPercent.toFixed(1)}% of gross (20.1%–25%) compresses net margin; verify NNN caps and escalators.`,
    };
  }

  return {
    ratioPercent,
    status: 'renegotiation_required',
    tone: 'red',
    badgeLabel: 'Lease Renegotiation Required',
    detail: `Rent at ${ratioPercent.toFixed(1)}% of gross exceeds the 25% SBA threshold. Require rent reduction or higher verified revenue before LOI.`,
  };
}

/**
 * 2. Utility / Water-Bill Reality Check (Water + Sewer + Gas + Electric vs 21% benchmark)
 */
export function evaluateUtilityRealityGuardrail(params: {
  monthlyWaterSewerBill: number;
  monthlyGasElectricBill: number;
  reportedMonthlyGross: number;
  benchmarkPercent?: number;
}): UtilityRealityGuardrail {
  const benchmarkPercent = params.benchmarkPercent ?? UTILITY_BENCHMARK_PERCENT;
  const monthlyUtilitiesTotal = Math.max(
    0,
    Math.round((params.monthlyWaterSewerBill || 0) + (params.monthlyGasElectricBill || 0))
  );
  const reportedMonthlyGross = Math.max(0, Math.round(params.reportedMonthlyGross || 0));

  if (monthlyUtilitiesTotal <= 0 || reportedMonthlyGross <= 0) {
    return {
      monthlyUtilitiesTotal,
      reportedMonthlyGross,
      utilityToRevenuePercent: 0,
      benchmarkPercent,
      impliedMonthlyGross: 0,
      impliedRevenueVarianceDollars: 0,
      impliedRevenueVariancePercent: 0,
      varianceFlagged: false,
      status: 'insufficient_data',
      tone: 'yellow',
      badgeLabel: 'Enter Utility Spend',
      detail:
        'Enter monthly water/sewer and gas/electric spend to cross-verify reported gross revenue against the 21% industry benchmark.',
    };
  }

  const utilityToRevenuePercent = Number(
    pctOfBase(monthlyUtilitiesTotal, reportedMonthlyGross).toFixed(1)
  );
  const impliedMonthlyGross = Math.round(monthlyUtilitiesTotal / (benchmarkPercent / 100));
  const impliedRevenueVarianceDollars = impliedMonthlyGross - reportedMonthlyGross;
  const impliedRevenueVariancePercent = Number(
    Math.max(-999.9, pctOfBase(impliedRevenueVarianceDollars, reportedMonthlyGross)).toFixed(1)
  );

  if (utilityToRevenuePercent < UTILITY_LOW_FLAG_PERCENT) {
    return {
      monthlyUtilitiesTotal,
      reportedMonthlyGross,
      utilityToRevenuePercent,
      benchmarkPercent,
      impliedMonthlyGross,
      impliedRevenueVarianceDollars,
      impliedRevenueVariancePercent,
      varianceFlagged: true,
      status: 'low_utility_overstated_risk',
      tone: 'red',
      badgeLabel: 'Implied Revenue Variance',
      detail: `Utilities are ${utilityToRevenuePercent.toFixed(1)}% of gross (<15% threshold). At the ${benchmarkPercent}% benchmark, utility spend implies $${impliedMonthlyGross.toLocaleString()}/mo — verify P&L for overstated revenue.`,
    };
  }

  if (utilityToRevenuePercent > UTILITY_HIGH_FLAG_PERCENT) {
    return {
      monthlyUtilitiesTotal,
      reportedMonthlyGross,
      utilityToRevenuePercent,
      benchmarkPercent,
      impliedMonthlyGross,
      impliedRevenueVarianceDollars,
      impliedRevenueVariancePercent,
      varianceFlagged: true,
      status: 'high_utility_leak_or_cash_risk',
      tone: 'yellow',
      badgeLabel: 'Implied Revenue Variance',
      detail: `Utilities are ${utilityToRevenuePercent.toFixed(1)}% of gross (>28% threshold). At the ${benchmarkPercent}% benchmark, spend implies $${impliedMonthlyGross.toLocaleString()}/mo — check for leaking dump valves, inefficient machines, or unreported cash.`,
    };
  }

  return {
    monthlyUtilitiesTotal,
    reportedMonthlyGross,
    utilityToRevenuePercent,
    benchmarkPercent,
    impliedMonthlyGross,
    impliedRevenueVarianceDollars,
    impliedRevenueVariancePercent,
    varianceFlagged: false,
    status: 'aligned',
    tone: 'green',
    badgeLabel: 'Aligned (15%–28% Band)',
    detail: `Utilities at ${utilityToRevenuePercent.toFixed(1)}% of gross sit squarely inside the 15%–28% commercial laundromat benchmark band (21% norm).`,
  };
}

/**
 * 3. True Cash to Close Breakdown
 * Down Payment + SBA Guarantee Fee (3.0% of guaranteed loan portion)
 * + Est. Closing Costs (2.0% of loan, min $8,000) + Initial Working Capital ($10k–$25k)
 */
export function evaluateTrueCashToClose(params: {
  downPayment: number;
  sbaLoanPrincipal: number;
  workingCapitalReserve?: number;
}): TrueCashToCloseBreakdown {
  const downPayment = Math.max(0, Math.round(params.downPayment || 0));
  const sbaLoanPrincipal = Math.max(0, Math.round(params.sbaLoanPrincipal || 0));

  // Standard SBA 7(a) guarantee share: 85% up to $150k loan, 75% above $150k
  const sbaGuaranteedSharePercent =
    sbaLoanPrincipal <= 0 ? 0 : sbaLoanPrincipal <= 150_000 ? 85 : 75;
  const sbaGuaranteedPortion = Math.round(
    sbaLoanPrincipal * (sbaGuaranteedSharePercent / 100)
  );
  const sbaGuaranteeFee =
    sbaLoanPrincipal > 0
      ? Math.round(sbaGuaranteedPortion * SBA_GUARANTEE_FEE_RATE)
      : 0;

  const estimatedClosingCosts =
    sbaLoanPrincipal > 0
      ? Math.max(
          MIN_CLOSING_COSTS_DOLLARS,
          Math.round(sbaLoanPrincipal * CLOSING_COSTS_LOAN_RATE)
        )
      : MIN_CLOSING_COSTS_DOLLARS;

  const rawWorkingCapital =
    typeof params.workingCapitalReserve === 'number' &&
    Number.isFinite(params.workingCapitalReserve)
      ? params.workingCapitalReserve
      : DEFAULT_WORKING_CAPITAL_DOLLARS;
  const initialWorkingCapital = Math.min(
    MAX_WORKING_CAPITAL_DOLLARS,
    Math.max(MIN_WORKING_CAPITAL_DOLLARS, Math.round(rawWorkingCapital))
  );

  const totalTrueCashToClose =
    downPayment + sbaGuaranteeFee + estimatedClosingCosts + initialWorkingCapital;

  return {
    downPayment,
    sbaLoanPrincipal,
    sbaGuaranteedSharePercent,
    sbaGuaranteedPortion,
    sbaGuaranteeFee,
    estimatedClosingCosts,
    initialWorkingCapital,
    totalTrueCashToClose,
  };
}

/**
 * 4. SBA 10-Year Lease-Horizon Hard Stop
 */
export function evaluateSbaLeaseHardStop(params: {
  realEstateIncluded: boolean;
  remainingLeaseYears: number;
}): SbaLeaseHardStopGuardrail {
  const remainingLeaseYears = Math.max(0, Number(params.remainingLeaseYears || 0));

  if (params.realEstateIncluded) {
    return {
      triggered: false,
      realEstateIncluded: true,
      remainingLeaseYears,
      tone: 'green',
      badgeLabel: 'Owner-Occupied RE (25-Yr SBA)',
      detail:
        'Real estate is included in the acquisition, satisfying SBA collateral and 25-year amortization requirements with zero lease-term risk.',
    };
  }

  if (remainingLeaseYears < 10) {
    return {
      triggered: true,
      realEstateIncluded: false,
      remainingLeaseYears,
      tone: 'red',
      badgeLabel: 'Lease Extension Required for SBA 7(a)',
      detail: `Remaining lease (${remainingLeaseYears} yrs) is under 10 years. SBA 7(a) lenders require lease term (including renewal options) >= the 10-year loan amortization.`,
    };
  }

  return {
    triggered: false,
    realEstateIncluded: false,
    remainingLeaseYears,
    tone: 'green',
    badgeLabel: 'SBA 10-Yr Lease Compliant',
    detail: `Remaining lease horizon (${remainingLeaseYears}+ yrs) satisfies SBA 7(a) 10-year loan term requirements.`,
  };
}

export function evaluateAllSbaGuardrails(params: {
  monthlyRent: number;
  monthlyGrossRevenue: number;
  monthlyWaterSewerBill: number;
  monthlyGasElectricBill: number;
  downPayment: number;
  sbaLoanPrincipal: number;
  workingCapitalReserve?: number;
  realEstateIncluded: boolean;
  remainingLeaseYears: number;
  askingPrice?: number;
  annualRecastNet?: number;
  downPaymentPercent?: number;
  dscr?: number;
  rawCleanbiScore?: number;
}): SbaUnderwritingGuardrails {
  const rentToRevenue = evaluateRentToRevenueGuardrail({
    monthlyRent: params.monthlyRent,
    monthlyGrossRevenue: params.monthlyGrossRevenue,
    realEstateIncluded: params.realEstateIncluded,
  });

  const utilityReality = evaluateUtilityRealityGuardrail({
    monthlyWaterSewerBill: params.monthlyWaterSewerBill,
    monthlyGasElectricBill: params.monthlyGasElectricBill,
    reportedMonthlyGross: params.monthlyGrossRevenue,
  });

  const trueCashToClose = evaluateTrueCashToClose({
    downPayment: params.downPayment,
    sbaLoanPrincipal: params.sbaLoanPrincipal,
    workingCapitalReserve: params.workingCapitalReserve,
  });

  const leaseHardStop = evaluateSbaLeaseHardStop({
    realEstateIncluded: params.realEstateIncluded,
    remainingLeaseYears: params.remainingLeaseYears,
  });

  const inferredAskingPrice =
    params.askingPrice ?? Math.max(0, Math.round(params.downPayment + params.sbaLoanPrincipal));
  const inferredDownPct =
    params.downPaymentPercent ??
    (inferredAskingPrice > 0
      ? Number(((params.downPayment / inferredAskingPrice) * 100).toFixed(1))
      : 10);
  const inferredRecastNet =
    params.annualRecastNet ?? Math.max(0, Math.round(params.monthlyGrossRevenue * 12 * 0.34));
  const inferredDscr = params.dscr ?? 1.35;

  const sbaSop501081 = evaluateSbaSop501081Compliance({
    downPaymentPercent: inferredDownPct,
    dscr: inferredDscr,
    remainingLeaseYears: params.remainingLeaseYears,
    realEstateIncluded: params.realEstateIncluded,
  });

  const recastPayback = evaluateRecastPaybackTest({
    askingPrice: inferredAskingPrice,
    annualRecastNet: inferredRecastNet,
    guaranteedLeaseYears: params.remainingLeaseYears,
    realEstateIncluded: params.realEstateIncluded,
  });

  const cleanbiCaps = evaluateCleanbiRedFlagCaps({
    rawScore: params.rawCleanbiScore ?? 82,
    rentToGrossPercent: rentToRevenue.ratioPercent,
    upgPercent: utilityReality.utilityToRevenuePercent,
    dscr: inferredDscr,
    remainingLeaseYears: params.remainingLeaseYears,
    realEstateIncluded: params.realEstateIncluded,
  });

  return {
    rentToRevenue,
    utilityReality,
    trueCashToClose,
    leaseHardStop,
    sbaSop501081,
    recastPayback,
    cleanbiCaps,
  };
}
