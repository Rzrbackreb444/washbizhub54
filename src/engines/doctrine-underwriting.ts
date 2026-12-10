/**
 * WashBizHub Laundromat Doctrine (2026 Revised & Expanded Edition) Underwriting Engine.
 *
 * Pure, deterministic underwriting rules implementing:
 *  1. Critical Red-Flag CLEANBI™ Score Caps:
 *     - Rent > 25% of gross revenue      -> caps CLEANBI score at 84 (Grade B ceiling)
 *     - UPG (Utilities / Gross) > 30%    -> caps CLEANBI score at 69 (Grade C ceiling)
 *     - Guaranteed Lease < 1 year        -> caps CLEANBI score at 70 (unless RE included)
 *     - DSCR < 1.0x                      -> caps CLEANBI score at 60
 *  2. Recast Net & Payback Test:
 *     - Price ÷ Annual Recast Net compared against guaranteed remaining lease years.
 *  3. SBA SOP 50 10 8.1 Compliance (effective October 1, 2026):
 *     - 10% minimum buyer equity injection floor
 *     - 1.25x minimum Debt Service Coverage Ratio (DSCR)
 *     - 10-year lease horizon (or owner-occupied real estate)
 *
 * Grading follows WashBizHub's strict four-tier rubric (A = 85+, B = 70–84, C = 55–69, Needs Work = <55).
 */

import { getGrade, type CLEANBIGrade } from './cleanbi-grades.ts';

export const SBA_SOP_50_10_8_1_EFFECTIVE_DATE = 'October 1, 2026';
export const SBA_SOP_50_10_8_1_MIN_EQUITY_PERCENT = 10;
export const SBA_SOP_50_10_8_1_MIN_DSCR = 1.25;

export const DOCTRINE_CAP_RENT_PERCENT = 25;
export const DOCTRINE_CAP_RENT_MAX_SCORE = 84; // Grade B ceiling

export const DOCTRINE_CAP_UPG_PERCENT = 30;
export const DOCTRINE_CAP_UPG_MAX_SCORE = 69; // Grade C ceiling

export const DOCTRINE_CAP_LEASE_MIN_YEARS = 1;
export const DOCTRINE_CAP_LEASE_MAX_SCORE = 70;

export const DOCTRINE_CAP_DSCR_MIN = 1.0;
export const DOCTRINE_CAP_DSCR_MAX_SCORE = 60;

export type CleanbiRedFlagCapId =
  | 'rent_over_25'
  | 'upg_over_30'
  | 'lease_under_1yr'
  | 'dscr_under_1x';

export interface CleanbiRedFlagCap {
  id: CleanbiRedFlagCapId;
  ruleLabel: string;
  maxScore: number;
  maxGradeLabel: CLEANBIGrade;
  actualValueLabel: string;
  explanation: string;
}

export interface CleanbiRedFlagCapResult {
  rawScore: number;
  cappedScore: number;
  rawGrade: CLEANBIGrade;
  effectiveGrade: CLEANBIGrade;
  wasCapped: boolean;
  capsTriggered: CleanbiRedFlagCap[];
}

export interface RecastPaybackTestResult {
  askingPrice: number;
  annualRecastNet: number;
  paybackYears: number | null;
  guaranteedLeaseYears: number;
  realEstateIncluded: boolean;
  leaseHeadroomYears: number | null;
  status: 'pass' | 'warning' | 'fail';
  tone: 'green' | 'yellow' | 'red';
  badgeLabel: string;
  detail: string;
}

export interface SbaSop501081ComplianceResult {
  ruleVersion: string;
  effectiveDate: string;
  downPaymentPercent: number;
  equityFloorPercent: number;
  meetsEquityFloor: boolean;
  dscr: number;
  minDscr: number;
  meetsDscrFloor: boolean;
  meetsLeaseHorizon: boolean;
  compliant: boolean;
  tone: 'green' | 'yellow' | 'red';
  badgeLabel: string;
  detail: string;
}

/**
 * Applies the 4 Doctrine Critical Red-Flag Caps to a raw CLEANBI™ score (0–100).
 * Always enforces the strictest active cap while listing every triggered red flag.
 */
export function evaluateCleanbiRedFlagCaps(params: {
  rawScore: number;
  rentToGrossPercent: number;
  upgPercent: number;
  dscr: number;
  remainingLeaseYears: number;
  realEstateIncluded: boolean;
}): CleanbiRedFlagCapResult {
  const safeRawScore = Math.max(
    0,
    Math.min(100, Math.round(Number.isFinite(params.rawScore) ? params.rawScore : 75))
  );
  const capsTriggered: CleanbiRedFlagCap[] = [];

  if (!params.realEstateIncluded && params.rentToGrossPercent > DOCTRINE_CAP_RENT_PERCENT) {
    capsTriggered.push({
      id: 'rent_over_25',
      ruleLabel: 'Rent > 25% of Gross -> B Cap (84 max)',
      maxScore: DOCTRINE_CAP_RENT_MAX_SCORE,
      maxGradeLabel: 'B',
      actualValueLabel: `${params.rentToGrossPercent.toFixed(1)}% rent-to-gross`,
      explanation:
        'Occupancy above 25% compresses store resilience and blocks an A-grade underwriting rating.',
    });
  }

  if (params.upgPercent > DOCTRINE_CAP_UPG_PERCENT) {
    capsTriggered.push({
      id: 'upg_over_30',
      ruleLabel: 'UPG > 30% -> C Cap (69 max)',
      maxScore: DOCTRINE_CAP_UPG_MAX_SCORE,
      maxGradeLabel: 'C',
      actualValueLabel: `${params.upgPercent.toFixed(1)}% utilities-to-gross`,
      explanation:
        'Utilities exceeding 30% of gross signal leaking dump valves, inefficient boilers, or unreported cash.',
    });
  }

  if (
    !params.realEstateIncluded &&
    Number.isFinite(params.remainingLeaseYears) &&
    params.remainingLeaseYears < DOCTRINE_CAP_LEASE_MIN_YEARS
  ) {
    capsTriggered.push({
      id: 'lease_under_1yr',
      ruleLabel: 'Lease < 1 Yr -> 70 Score Cap',
      maxScore: DOCTRINE_CAP_LEASE_MAX_SCORE,
      maxGradeLabel: 'B',
      actualValueLabel: `${params.remainingLeaseYears.toFixed(1)} yrs guaranteed`,
      explanation:
        'Under 12 months of guaranteed lease exposes the buyer to eviction or rent reset before payback.',
    });
  }

  if (Number.isFinite(params.dscr) && params.dscr < DOCTRINE_CAP_DSCR_MIN) {
    capsTriggered.push({
      id: 'dscr_under_1x',
      ruleLabel: 'DSCR < 1.0x -> 60 Score Cap',
      maxScore: DOCTRINE_CAP_DSCR_MAX_SCORE,
      maxGradeLabel: 'C',
      actualValueLabel: `${params.dscr.toFixed(2)}x DSCR`,
      explanation:
        'Cash flow fails to cover debt service (<1.0x DSCR); deal is cash-flow negative as priced.',
    });
  }

  const strictestCeiling =
    capsTriggered.length > 0
      ? Math.min(...capsTriggered.map((c) => c.maxScore))
      : safeRawScore;

  const cappedScore = Math.min(safeRawScore, strictestCeiling);
  const rawGrade = getGrade(safeRawScore);
  const effectiveGrade = getGrade(cappedScore);

  return {
    rawScore: safeRawScore,
    cappedScore,
    rawGrade,
    effectiveGrade,
    wasCapped: cappedScore < safeRawScore || capsTriggered.length > 0,
    capsTriggered,
  };
}

/**
 * Evaluates the Laundromat Doctrine Recast Net & Payback Test:
 * Asking Price ÷ Annual Recast Net compared against guaranteed lease years.
 */
export function evaluateRecastPaybackTest(params: {
  askingPrice: number;
  annualRecastNet: number;
  guaranteedLeaseYears: number;
  realEstateIncluded: boolean;
}): RecastPaybackTestResult {
  const askingPrice = Math.max(0, Math.round(params.askingPrice || 0));
  const annualRecastNet = Math.round(params.annualRecastNet || 0);
  const guaranteedLeaseYears = Math.max(0, Number(params.guaranteedLeaseYears || 0));

  if (annualRecastNet <= 0) {
    return {
      askingPrice,
      annualRecastNet,
      paybackYears: null,
      guaranteedLeaseYears,
      realEstateIncluded: params.realEstateIncluded,
      leaseHeadroomYears: null,
      status: 'fail',
      tone: 'red',
      badgeLabel: 'Negative Recast Net',
      detail:
        'Annual Recast Net is zero or negative. Purchase price cannot pay back from operations without a turnkey reprice.',
    };
  }

  const paybackYears = Number((askingPrice / annualRecastNet).toFixed(2));
  const effectiveHorizon = params.realEstateIncluded ? 25 : guaranteedLeaseYears;
  const leaseHeadroomYears = Number((effectiveHorizon - paybackYears).toFixed(2));

  if (!params.realEstateIncluded && paybackYears >= guaranteedLeaseYears) {
    return {
      askingPrice,
      annualRecastNet,
      paybackYears,
      guaranteedLeaseYears,
      realEstateIncluded: false,
      leaseHeadroomYears,
      status: 'fail',
      tone: 'red',
      badgeLabel: 'Payback Exceeds Lease',
      detail: `At ${paybackYears.toFixed(1)} yrs payback (Price ÷ Recast Net), you will not recover capital before the ${guaranteedLeaseYears}-yr guaranteed lease expires.`,
    };
  }

  if (paybackYears > 5.5) {
    return {
      askingPrice,
      annualRecastNet,
      paybackYears,
      guaranteedLeaseYears,
      realEstateIncluded: params.realEstateIncluded,
      leaseHeadroomYears,
      status: 'fail',
      tone: 'red',
      badgeLabel: 'Overpriced (>5.5x Payback)',
      detail: `Payback of ${paybackYears.toFixed(1)} yrs exceeds the Laundromat Doctrine ceiling for business-only cash flow. Negotiate price down or verify hidden add-backs.`,
    };
  }

  if (paybackYears > 4.25 || (!params.realEstateIncluded && leaseHeadroomYears < 2.5)) {
    return {
      askingPrice,
      annualRecastNet,
      paybackYears,
      guaranteedLeaseYears,
      realEstateIncluded: params.realEstateIncluded,
      leaseHeadroomYears,
      status: 'warning',
      tone: 'yellow',
      badgeLabel: 'Tight Payback Margin',
      detail: `Payback is ${paybackYears.toFixed(1)} yrs against ${
        params.realEstateIncluded ? 'owned real estate' : `${guaranteedLeaseYears} guaranteed lease yrs`
      }. Verify equipment age and lock in renewal options.`,
    };
  }

  return {
    askingPrice,
    annualRecastNet,
    paybackYears,
    guaranteedLeaseYears,
    realEstateIncluded: params.realEstateIncluded,
    leaseHeadroomYears,
    status: 'pass',
    tone: 'green',
    badgeLabel: 'Healthy Payback',
    detail: `Asking price pays back in ${paybackYears.toFixed(1)} yrs of Recast Net${
      params.realEstateIncluded
        ? ' with real estate equity ownership.'
        : `, leaving ${leaseHeadroomYears.toFixed(1)} yrs of protected lease runway.`
    }`,
  };
}

/**
 * Evaluates SBA SOP 50 10 8.1 compliance (effective October 1, 2026):
 * - Minimum 10% buyer equity injection floor
 * - Minimum 1.25x Debt Service Coverage Ratio (DSCR)
 * - Minimum 10-year lease horizon (or real estate included)
 */
export function evaluateSbaSop501081Compliance(params: {
  downPaymentPercent: number;
  dscr: number;
  remainingLeaseYears: number;
  realEstateIncluded: boolean;
}): SbaSop501081ComplianceResult {
  const downPaymentPercent = Math.max(0, Number(params.downPaymentPercent || 0));
  const dscr = Number.isFinite(params.dscr) ? Number(params.dscr.toFixed(2)) : 0;
  const meetsEquityFloor = downPaymentPercent >= SBA_SOP_50_10_8_1_MIN_EQUITY_PERCENT;
  const meetsDscrFloor = dscr >= SBA_SOP_50_10_8_1_MIN_DSCR;
  const meetsLeaseHorizon = params.realEstateIncluded || params.remainingLeaseYears >= 10;

  const compliant = meetsEquityFloor && meetsDscrFloor && meetsLeaseHorizon;

  if (compliant) {
    return {
      ruleVersion: 'SBA SOP 50 10 8.1',
      effectiveDate: SBA_SOP_50_10_8_1_EFFECTIVE_DATE,
      downPaymentPercent,
      equityFloorPercent: SBA_SOP_50_10_8_1_MIN_EQUITY_PERCENT,
      meetsEquityFloor,
      dscr,
      minDscr: SBA_SOP_50_10_8_1_MIN_DSCR,
      meetsDscrFloor,
      meetsLeaseHorizon,
      compliant: true,
      tone: 'green',
      badgeLabel: 'SOP 50 10 8.1 Compliant',
      detail: `Clears the October 1, 2026 SBA SOP 50 10 8.1 rules: ${downPaymentPercent.toFixed(0)}% equity injection (>=10% floor), ${dscr.toFixed(2)}x DSCR (>=1.25x), and compliant lease/RE term.`,
    };
  }

  const failures: string[] = [];
  if (!meetsEquityFloor) {
    failures.push(`equity injection (${downPaymentPercent.toFixed(0)}%) is below the 10% floor`);
  }
  if (!meetsDscrFloor) {
    failures.push(`DSCR (${dscr.toFixed(2)}x) is below the 1.25x lender minimum`);
  }
  if (!meetsLeaseHorizon) {
    failures.push(`lease horizon (${params.remainingLeaseYears} yrs) is under 10 years`);
  }

  return {
    ruleVersion: 'SBA SOP 50 10 8.1',
    effectiveDate: SBA_SOP_50_10_8_1_EFFECTIVE_DATE,
    downPaymentPercent,
    equityFloorPercent: SBA_SOP_50_10_8_1_MIN_EQUITY_PERCENT,
    meetsEquityFloor,
    dscr,
    minDscr: SBA_SOP_50_10_8_1_MIN_DSCR,
    meetsDscrFloor,
    meetsLeaseHorizon,
    compliant: false,
    tone: !meetsDscrFloor || !meetsEquityFloor ? 'red' : 'yellow',
    badgeLabel: !meetsEquityFloor
      ? 'Below 10% Equity Floor'
      : !meetsDscrFloor
        ? 'Below 1.25x DSCR Floor'
        : 'Lease Extension Needed',
    detail: `Fails SBA SOP 50 10 8.1 (eff. Oct 1, 2026): ${failures.join('; ')}.`,
  };
}
