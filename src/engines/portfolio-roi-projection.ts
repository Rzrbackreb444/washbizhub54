/**
 * WashBizHub Multi-Store Portfolio NOI, ROI & Cash-Flow Projection Engine
 *
 * Pure, deterministic commercial laundry underwriting engine that aggregates
 * Net Operating Income (NOI), debt service, DSCR, Cash-on-Cash ROI, IRR, and
 * equity build across all tracked portfolio locations.
 *
 * Reconciles directly to `buildPortfolioSummaryMetrics()` so every revenue,
 * rent, CLEANBI, and valuation figure stays 100% synchronized with My Stores.
 */

import type { EquipmentRecord, LocationRecord, LocationStatus } from '../types/washbiz';
import {
  buildPortfolioSummaryMetrics,
  type PortfolioAnalyticsOptions,
  type PortfolioCleanbiGrade,
  type PortfolioSummaryMetrics,
} from './portfolio-analytics';
import { calculateMonthlyPaymentByMonths } from './sba-amortization';
import { normalizeLocationTags } from './portfolio-tags';

export type PortfolioProjectionHorizonYears = 3 | 5 | 7 | 10;

export interface PortfolioRoiAssumptions {
  projectionYears: PortfolioProjectionHorizonYears;
  /** Annual organic gross revenue growth (%) */
  annualRevenueGrowthPct: number;
  /** Annual commercial lease escalation (%) */
  annualLeaseEscalationPct: number;
  /** Immediate Year-1 vend-price optimization lift (%) — 85% flows straight to NOI */
  vendPriceLiftPct: number;
  /** Portfolio-wide utilities (water, sewer, gas, electric) as % of gross revenue */
  utilityPctOfGross: number;
  /** Attendant & wash-dry-fold payroll as % of gross revenue */
  laborPctOfGross: number;
  /** Parts, preventative maintenance, insurance & supplies as % of gross revenue */
  maintenancePctOfGross: number;
  /** Portfolio debt loan-to-value (% of total enterprise value; 0 = all-cash / debt-free) */
  portfolioDebtLtvPct: number;
  /** Annualized debt interest rate (%) — default 9.75% SBA 7(a) Prime + 2.25% */
  debtInterestRatePct: number;
  /** Debt amortization term in years (e.g., 10-yr SBA business / 25-yr real estate) */
  debtTermYears: number;
  /** Optional explicit total cash/equity invested override ($); null = derived from (1 - LTV) + 4% closing/WC */
  customEquityInvestedUsd: number | null;
  /** Exit valuation multiple applied to terminal Year-N NOI/SDE (null = weighted CLEANBI multiple) */
  exitMultipleOverride: number | null;
  /** Optional simulated monthly portfolio gross revenue target ($); null = tracked store run-rate */
  targetMonthlyGrossRevenueUsd: number | null;
  /** Optional simulated monthly portfolio EBITDA / NOI target ($); null = derived from OpEx ratios */
  targetMonthlyEbitdaUsd: number | null;
  /** Location IDs excluded from the active scenario */
  excludedLocationIds: string[];
}

export const DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS: PortfolioRoiAssumptions = {
  projectionYears: 5,
  annualRevenueGrowthPct: 3.5,
  annualLeaseEscalationPct: 3.0,
  vendPriceLiftPct: 0,
  utilityPctOfGross: 21.0,
  laborPctOfGross: 11.0,
  maintenancePctOfGross: 6.0,
  portfolioDebtLtvPct: 65,
  debtInterestRatePct: 9.75,
  debtTermYears: 10,
  customEquityInvestedUsd: null,
  exitMultipleOverride: null,
  targetMonthlyGrossRevenueUsd: null,
  targetMonthlyEbitdaUsd: null,
  excludedLocationIds: [],
};

export interface PortfolioStoreNoiRow {
  locationId: string;
  storeName: string;
  address: string;
  status: LocationStatus;
  tags: string[];
  cleanbiScore: number;
  cleanbiGrade: PortfolioCleanbiGrade;
  machineCount: number;
  operationalCount: number;
  included: boolean;
  baselineAnnualRevenue: number;
  projectedYear1Revenue: number;
  annualRent: number;
  annualUtilities: number;
  annualLabor: number;
  annualMaintenance: number;
  annualOperatingExpenses: number;
  annualNoi: number;
  monthlyNoi: number;
  noiMarginPct: number;
  rentToRevenuePct: number;
  sbaRentStatus: 'healthy' | 'watch' | 'over_cap';
  estimatedValue: number;
  /** Percentage of included portfolio aggregate NOI (0-100) */
  noiSharePct: number;
}

export interface PortfolioYearlyCashFlowRow {
  year: number;
  label: string;
  grossRevenue: number;
  annualRent: number;
  annualUtilities: number;
  annualLabor: number;
  annualMaintenance: number;
  totalOperatingExpenses: number;
  aggregateNoi: number;
  noiMarginPct: number;
  annualDebtService: number;
  netCashFlow: number;
  cumulativeCashFlow: number;
  endingLoanBalance: number;
  projectedPortfolioValue: number;
  netEquity: number;
  dscr: number | null;
  cashOnCashRoiPct: number;
}

export interface PortfolioRoiProjectionResult {
  assumptions: PortfolioRoiAssumptions;
  summary: PortfolioSummaryMetrics;
  totalTrackedLocations: number;
  includedLocationCount: number;
  excludedLocationCount: number;
  includedMachineCount: number;
  includedOperationalCount: number;
  fleetHealthPct: number;
  /** Year-1 aggregated portfolio metrics */
  totalEnterpriseValue: number;
  totalPortfolioDebt: number;
  totalEquityInvested: number;
  year1GrossRevenue: number;
  year1AnnualRent: number;
  year1OperatingExpenses: number;
  year1AggregateNoi: number;
  year1MonthlyNoi: number;
  year1NoiMarginPct: number;
  year1RentToRevenuePct: number;
  year1AnnualDebtService: number;
  year1MonthlyDebtService: number;
  year1NetCashFlow: number;
  year1MonthlyNetCashFlow: number;
  year1Dscr: number | null;
  sbaDscrVerdict: 'debt_free' | 'bankable' | 'borderline' | 'cash_call';
  year1CashOnCashRoiPct: number;
  portfolioCapRatePct: number;
  effectiveExitMultiple: number;
  /** Horizon rollup (Year 1..N) */
  cumulativeNoi: number;
  cumulativeNetCashFlow: number;
  terminalYearNoi: number;
  terminalPortfolioValue: number;
  terminalLoanBalance: number;
  terminalNetEquity: number;
  totalWealthCreated: number;
  equityMultipleMoic: number;
  estimatedIrrPct: number;
  paybackYears: number | null;
  /** Baseline vs. target scenario diagnostics for interactive sliders */
  baselineMonthlyGrossRevenue: number;
  year1MonthlyGrossRevenue: number;
  baselineMonthlyEbitda: number;
  targetScenarioActive: boolean;
  targetRevenueLiftPct: number | null;
  targetEbitdaLiftPct: number | null;
  maxAchievableMonthlyEbitda: number;
  storeRows: PortfolioStoreNoiRow[];
  yearlySchedule: PortfolioYearlyCashFlowRow[];
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function sanitizeAssumptions(
  raw?: Partial<PortfolioRoiAssumptions>
): PortfolioRoiAssumptions {
  const merged: PortfolioRoiAssumptions = {
    ...DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS,
    ...(raw ?? {}),
  };
  const validHorizons: PortfolioProjectionHorizonYears[] = [3, 5, 7, 10];
  const projectionYears: PortfolioProjectionHorizonYears = validHorizons.includes(
    merged.projectionYears
  )
    ? merged.projectionYears
    : 5;

  return {
    projectionYears,
    annualRevenueGrowthPct: clamp(merged.annualRevenueGrowthPct, -10, 20),
    annualLeaseEscalationPct: clamp(merged.annualLeaseEscalationPct, 0, 10),
    vendPriceLiftPct: clamp(merged.vendPriceLiftPct, 0, 25),
    utilityPctOfGross: clamp(merged.utilityPctOfGross, 8, 38),
    laborPctOfGross: clamp(merged.laborPctOfGross, 0, 35),
    maintenancePctOfGross: clamp(merged.maintenancePctOfGross, 2, 18),
    portfolioDebtLtvPct: clamp(merged.portfolioDebtLtvPct, 0, 90),
    debtInterestRatePct: clamp(merged.debtInterestRatePct, 0, 18),
    debtTermYears: Math.round(clamp(merged.debtTermYears, 3, 25)),
    customEquityInvestedUsd:
      typeof merged.customEquityInvestedUsd === 'number' &&
      Number.isFinite(merged.customEquityInvestedUsd) &&
      merged.customEquityInvestedUsd > 0
        ? Math.round(merged.customEquityInvestedUsd)
        : null,
    exitMultipleOverride:
      typeof merged.exitMultipleOverride === 'number' &&
      Number.isFinite(merged.exitMultipleOverride) &&
      merged.exitMultipleOverride >= 2.0
        ? Math.round(clamp(merged.exitMultipleOverride, 2.0, 6.5) * 100) / 100
        : null,
    targetMonthlyGrossRevenueUsd:
      typeof merged.targetMonthlyGrossRevenueUsd === 'number' &&
      Number.isFinite(merged.targetMonthlyGrossRevenueUsd) &&
      merged.targetMonthlyGrossRevenueUsd > 0
        ? Math.round(clamp(merged.targetMonthlyGrossRevenueUsd, 1_000, 5_000_000))
        : null,
    targetMonthlyEbitdaUsd:
      typeof merged.targetMonthlyEbitdaUsd === 'number' &&
      Number.isFinite(merged.targetMonthlyEbitdaUsd) &&
      merged.targetMonthlyEbitdaUsd >= 0
        ? Math.round(clamp(merged.targetMonthlyEbitdaUsd, 0, 4_000_000))
        : null,
    excludedLocationIds: Array.isArray(merged.excludedLocationIds)
      ? Array.from(new Set(merged.excludedLocationIds.filter((id) => typeof id === 'string')))
      : [],
  };
}

function remainingLoanBalanceAfterMonths(
  principal: number,
  annualRatePct: number,
  totalMonths: number,
  monthsElapsed: number
): number {
  if (principal <= 0 || totalMonths <= 0) return 0;
  if (monthsElapsed >= totalMonths) return 0;
  if (monthsElapsed <= 0) return principal;
  const r = annualRatePct / 100 / 12;
  if (r <= 0) {
    return Math.max(0, principal * (1 - monthsElapsed / totalMonths));
  }
  const powTotal = Math.pow(1 + r, totalMonths);
  const powElapsed = Math.pow(1 + r, monthsElapsed);
  const bal = (principal * (powTotal - powElapsed)) / (powTotal - 1);
  return Math.max(0, bal);
}

/**
 * Computes annualized IRR (%) via robust bisection on NPV = 0.
 * `cashFlows[0]` is initial equity outflow (negative), `cashFlows[1..n]` are annual inflows
 * with terminal net equity added to the final year.
 */
export function solvePortfolioIrrPct(cashFlows: readonly number[]): number {
  if (cashFlows.length < 2 || cashFlows[0] >= 0) return 0;
  const hasPositive = cashFlows.slice(1).some((cf) => cf > 0);
  if (!hasPositive) return -100;

  const npv = (rate: number): number =>
    cashFlows.reduce((sum, cf, t) => sum + cf / Math.pow(1 + rate, t), 0);

  let low = -0.85;
  let high = 3.0; // up to +300% IRR
  const npvLow = npv(low);
  const npvHigh = npv(high);
  if (npvLow < 0) return -85;
  if (npvHigh > 0) return 300;

  for (let i = 0; i < 64; i += 1) {
    const mid = (low + high) / 2;
    const val = npv(mid);
    if (Math.abs(val) < 1e-4) {
      return Math.round(mid * 1000) / 10;
    }
    if (val > 0) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return Math.round(((low + high) / 2) * 1000) / 10;
}

function defaultExitMultipleForCleanbi(avgScore: number | null): number {
  if (avgScore === null) return 3.85;
  if (avgScore >= 85) return 4.35;
  if (avgScore >= 75) return 4.0;
  if (avgScore >= 65) return 3.65;
  return 3.2;
}

/**
 * Aggregates Net Operating Income, debt service, DSCR, Cash-on-Cash ROI, IRR, and
 * multi-year equity build across all tracked (and included) portfolio locations.
 */
export function evaluatePortfolioRoiProjection(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  rawAssumptions?: Partial<PortfolioRoiAssumptions>,
  analyticsOptions?: PortfolioAnalyticsOptions
): PortfolioRoiProjectionResult {
  const assumptions = sanitizeAssumptions(rawAssumptions);
  const excludedSet = new Set(assumptions.excludedLocationIds);
  const summary = buildPortfolioSummaryMetrics(locations, equipment, analyticsOptions);

  const vendLiftFactor = 1 + assumptions.vendPriceLiftPct / 100;
  const utilRate = assumptions.utilityPctOfGross / 100;
  const laborRate = assumptions.laborPctOfGross / 100;
  const maintRate = assumptions.maintenancePctOfGross / 100;

  const tagsByLocationId = new Map<string, string[]>(
    locations.map((loc) => [loc.id, normalizeLocationTags(loc.tags)])
  );

  // Build per-store NOI rows for ALL tracked stores (marking included vs excluded)
  const rawStoreRows: PortfolioStoreNoiRow[] = summary.stores.map((store) => {
    const included = !excludedSet.has(store.locationId);
    const baselineAnnualRevenue = Math.max(0, store.annualRevenue);
    const vendLiftDollars = Math.round(baselineAnnualRevenue * (vendLiftFactor - 1));
    const projectedYear1Revenue = baselineAnnualRevenue + vendLiftDollars;
    const annualRent = Math.max(0, store.monthlyRent * 12);

    // Utilities scale on baseline gross plus 15% marginal load on vend price lift (85% drop-through)
    const annualUtilities = Math.round(baselineAnnualRevenue * utilRate + vendLiftDollars * 0.08);
    const annualLabor = Math.round(baselineAnnualRevenue * laborRate + vendLiftDollars * 0.04);
    const annualMaintenance = Math.round(
      baselineAnnualRevenue * maintRate + vendLiftDollars * 0.03
    );
    const annualOperatingExpenses =
      annualRent + annualUtilities + annualLabor + annualMaintenance;
    const annualNoi = projectedYear1Revenue - annualOperatingExpenses;
    const monthlyNoi = Math.round(annualNoi / 12);
    const noiMarginPct =
      projectedYear1Revenue > 0
        ? Math.round((annualNoi / projectedYear1Revenue) * 1000) / 10
        : 0;
    const rentToRevenuePct =
      projectedYear1Revenue > 0
        ? Math.round((annualRent / projectedYear1Revenue) * 1000) / 10
        : 0;

    const sbaRentStatus: PortfolioStoreNoiRow['sbaRentStatus'] =
      rentToRevenuePct <= 20 ? 'healthy' : rentToRevenuePct <= 25 ? 'watch' : 'over_cap';

    return {
      locationId: store.locationId,
      storeName: store.storeName,
      address: store.address,
      status: store.status,
      tags: tagsByLocationId.get(store.locationId) ?? [],
      cleanbiScore: store.cleanbiScore,
      cleanbiGrade: store.cleanbiGrade,
      machineCount: store.machineCount,
      operationalCount: store.operationalCount,
      included,
      baselineAnnualRevenue,
      projectedYear1Revenue,
      annualRent,
      annualUtilities,
      annualLabor,
      annualMaintenance,
      annualOperatingExpenses,
      annualNoi,
      monthlyNoi,
      noiMarginPct,
      rentToRevenuePct,
      sbaRentStatus,
      estimatedValue: store.estimatedValue,
      noiSharePct: 0,
    };
  });

  const adjustedStoreRows: PortfolioStoreNoiRow[] = rawStoreRows.map((row) => ({ ...row }));
  const baselineIncludedRows = adjustedStoreRows.filter((row) => row.included);
  const baselineIncludedAnnualGross = baselineIncludedRows.reduce(
    (s, r) => s + r.projectedYear1Revenue,
    0
  );
  const baselineIncludedAnnualNoi = baselineIncludedRows.reduce((s, r) => s + r.annualNoi, 0);
  const baselineMonthlyGrossRevenue = Math.round(baselineIncludedAnnualGross / 12);
  const baselineMonthlyEbitda = Math.round(baselineIncludedAnnualNoi / 12);

  // Locate primary included store for exact-dollar rounding reconciliation
  let anchorIdx = -1;
  for (let i = 0; i < adjustedStoreRows.length; i += 1) {
    if (!adjustedStoreRows[i].included) continue;
    if (
      anchorIdx === -1 ||
      adjustedStoreRows[i].projectedYear1Revenue >
        adjustedStoreRows[anchorIdx].projectedYear1Revenue
    ) {
      anchorIdx = i;
    }
  }

  // Step A: Apply Monthly Gross Revenue target scenario override (with operating leverage on upside)
  if (assumptions.targetMonthlyGrossRevenueUsd !== null && baselineIncludedRows.length > 0) {
    const targetAnnualGross = Math.round(assumptions.targetMonthlyGrossRevenueUsd * 12);
    const revScale =
      baselineIncludedAnnualGross > 0 ? targetAnnualGross / baselineIncludedAnnualGross : 0;

    let assignedGross = 0;
    for (const row of adjustedStoreRows) {
      if (!row.included) continue;
      const prevRev = row.projectedYear1Revenue;
      const nextRev =
        baselineIncludedAnnualGross > 0
          ? Math.round(prevRev * revScale)
          : Math.round(targetAnnualGross / baselineIncludedRows.length);
      assignedGross += nextRev;
      const deltaRev = nextRev - prevRev;

      if (baselineIncludedAnnualGross > 0 && prevRev > 0) {
        if (deltaRev >= 0) {
          // Operating leverage on aggressive growth: incremental revenue carries lower marginal OpEx
          row.annualUtilities = Math.max(
            0,
            Math.round(row.annualUtilities + deltaRev * utilRate * 0.55)
          );
          row.annualLabor = Math.max(
            0,
            Math.round(row.annualLabor + deltaRev * laborRate * 0.45)
          );
          row.annualMaintenance = Math.max(
            0,
            Math.round(row.annualMaintenance + deltaRev * maintRate * 0.6)
          );
        } else {
          const downScale = nextRev / prevRev;
          row.annualUtilities = Math.max(0, Math.round(row.annualUtilities * downScale));
          row.annualLabor = Math.max(0, Math.round(row.annualLabor * downScale));
          row.annualMaintenance = Math.max(0, Math.round(row.annualMaintenance * downScale));
        }
      } else {
        row.annualUtilities = Math.round(nextRev * utilRate);
        row.annualLabor = Math.round(nextRev * laborRate);
        row.annualMaintenance = Math.round(nextRev * maintRate);
      }

      row.projectedYear1Revenue = nextRev;
    }

    if (anchorIdx !== -1 && assignedGross !== targetAnnualGross) {
      adjustedStoreRows[anchorIdx].projectedYear1Revenue += targetAnnualGross - assignedGross;
    }

    for (const row of adjustedStoreRows) {
      if (!row.included) continue;
      row.annualOperatingExpenses =
        row.annualRent + row.annualUtilities + row.annualLabor + row.annualMaintenance;
      row.annualNoi = row.projectedYear1Revenue - row.annualOperatingExpenses;
      row.monthlyNoi = Math.round(row.annualNoi / 12);
      row.noiMarginPct =
        row.projectedYear1Revenue > 0
          ? Math.round((row.annualNoi / row.projectedYear1Revenue) * 1000) / 10
          : 0;
      row.rentToRevenuePct =
        row.projectedYear1Revenue > 0
          ? Math.round((row.annualRent / row.projectedYear1Revenue) * 1000) / 10
          : 0;
      row.sbaRentStatus =
        row.rentToRevenuePct <= 20 ? 'healthy' : row.rentToRevenuePct <= 25 ? 'watch' : 'over_cap';
    }
  }

  const postRevIncludedRows = adjustedStoreRows.filter((row) => row.included);
  const postRevAnnualGross = postRevIncludedRows.reduce((s, r) => s + r.projectedYear1Revenue, 0);
  const postRevAnnualRent = postRevIncludedRows.reduce((s, r) => s + r.annualRent, 0);
  const maxAchievableAnnualEbitda = Math.max(0, postRevAnnualGross - postRevAnnualRent);
  const maxAchievableMonthlyEbitda = Math.floor(maxAchievableAnnualEbitda / 12);

  // Step B: Apply Monthly EBITDA / NOI target scenario override (calibrates variable OpEx efficiency)
  if (assumptions.targetMonthlyEbitdaUsd !== null && postRevIncludedRows.length > 0) {
    const desiredAnnualEbitda = Math.round(assumptions.targetMonthlyEbitdaUsd * 12);
    const effectiveAnnualEbitda = Math.min(desiredAnnualEbitda, maxAchievableAnnualEbitda);
    const requiredVariableOpEx = Math.max(
      0,
      postRevAnnualGross - postRevAnnualRent - effectiveAnnualEbitda
    );
    const currentVariableOpEx = postRevIncludedRows.reduce(
      (s, r) => s + r.annualUtilities + r.annualLabor + r.annualMaintenance,
      0
    );
    const totalRateSum = Math.max(0.01, utilRate + laborRate + maintRate);

    let assignedVariableOpEx = 0;
    for (const row of adjustedStoreRows) {
      if (!row.included) continue;
      if (currentVariableOpEx > 0) {
        const factor = requiredVariableOpEx / currentVariableOpEx;
        row.annualUtilities = Math.max(0, Math.round(row.annualUtilities * factor));
        row.annualLabor = Math.max(0, Math.round(row.annualLabor * factor));
        row.annualMaintenance = Math.max(0, Math.round(row.annualMaintenance * factor));
      } else if (requiredVariableOpEx > 0) {
        const share =
          postRevAnnualGross > 0
            ? row.projectedYear1Revenue / postRevAnnualGross
            : 1 / postRevIncludedRows.length;
        const rowVar = requiredVariableOpEx * share;
        row.annualUtilities = Math.round(rowVar * (utilRate / totalRateSum));
        row.annualLabor = Math.round(rowVar * (laborRate / totalRateSum));
        row.annualMaintenance = Math.round(rowVar * (maintRate / totalRateSum));
      } else {
        row.annualUtilities = 0;
        row.annualLabor = 0;
        row.annualMaintenance = 0;
      }
      assignedVariableOpEx += row.annualUtilities + row.annualLabor + row.annualMaintenance;
    }

    if (anchorIdx !== -1 && assignedVariableOpEx !== requiredVariableOpEx) {
      const diff = requiredVariableOpEx - assignedVariableOpEx;
      const anchor = adjustedStoreRows[anchorIdx];
      if (anchor.annualUtilities + diff >= 0) {
        anchor.annualUtilities += diff;
      } else if (anchor.annualLabor + diff >= 0) {
        anchor.annualLabor += diff;
      } else if (anchor.annualMaintenance + diff >= 0) {
        anchor.annualMaintenance += diff;
      }
    }

    for (const row of adjustedStoreRows) {
      if (!row.included) continue;
      row.annualOperatingExpenses =
        row.annualRent + row.annualUtilities + row.annualLabor + row.annualMaintenance;
      row.annualNoi = row.projectedYear1Revenue - row.annualOperatingExpenses;
      row.monthlyNoi = Math.round(row.annualNoi / 12);
      row.noiMarginPct =
        row.projectedYear1Revenue > 0
          ? Math.round((row.annualNoi / row.projectedYear1Revenue) * 1000) / 10
          : 0;
    }
  }

  const includedRows = adjustedStoreRows.filter((row) => row.included);
  const positiveIncludedNoiSum = includedRows.reduce(
    (sum, row) => sum + Math.max(0, row.annualNoi),
    0
  );

  const storeRows: PortfolioStoreNoiRow[] = adjustedStoreRows
    .map((row) => ({
      ...row,
      noiSharePct:
        row.included && positiveIncludedNoiSum > 0 && row.annualNoi > 0
          ? Math.round((row.annualNoi / positiveIncludedNoiSum) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.annualNoi - a.annualNoi);

  const includedLocationCount = includedRows.length;
  const excludedLocationCount = rawStoreRows.length - includedLocationCount;
  const includedMachineCount = includedRows.reduce((s, r) => s + r.machineCount, 0);
  const includedOperationalCount = includedRows.reduce((s, r) => s + r.operationalCount, 0);
  const fleetHealthPct =
    includedMachineCount > 0
      ? Math.round((includedOperationalCount / includedMachineCount) * 100)
      : 100;

  const includedAvgCleanbi =
    includedLocationCount > 0
      ? includedRows.reduce((s, r) => s + r.cleanbiScore, 0) / includedLocationCount
      : null;

  const effectiveExitMultiple =
    assumptions.exitMultipleOverride ?? defaultExitMultipleForCleanbi(includedAvgCleanbi);

  const totalEnterpriseValue = includedRows.reduce((s, r) => s + r.estimatedValue, 0);
  const totalPortfolioDebt = Math.round(
    totalEnterpriseValue * (assumptions.portfolioDebtLtvPct / 100)
  );
  // Standard acquisition/recap equity basis: down payment + 3% closing/SBA guarantee reserve when leveraged
  const derivedEquity =
    totalEnterpriseValue > 0
      ? Math.round(
          totalEnterpriseValue -
            totalPortfolioDebt +
            (totalPortfolioDebt > 0 ? totalPortfolioDebt * 0.03 : 0)
        )
      : 0;
  const totalEquityInvested =
    assumptions.customEquityInvestedUsd !== null
      ? assumptions.customEquityInvestedUsd
      : derivedEquity;

  const totalLoanMonths = assumptions.debtTermYears * 12;
  const monthlyDebtService =
    totalPortfolioDebt > 0
      ? Math.round(
          calculateMonthlyPaymentByMonths(
            totalPortfolioDebt,
            assumptions.debtInterestRatePct,
            totalLoanMonths
          )
        )
      : 0;
  const annualDebtServiceBase = monthlyDebtService * 12;

  const year1GrossRevenue = includedRows.reduce((s, r) => s + r.projectedYear1Revenue, 0);
  const year1AnnualRent = includedRows.reduce((s, r) => s + r.annualRent, 0);
  const year1Utilities = includedRows.reduce((s, r) => s + r.annualUtilities, 0);
  const year1Labor = includedRows.reduce((s, r) => s + r.annualLabor, 0);
  const year1Maintenance = includedRows.reduce((s, r) => s + r.annualMaintenance, 0);
  const year1OperatingExpenses =
    year1AnnualRent + year1Utilities + year1Labor + year1Maintenance;
  const year1AggregateNoi = year1GrossRevenue - year1OperatingExpenses;
  const year1MonthlyNoi = Math.round(year1AggregateNoi / 12);
  const year1NoiMarginPct =
    year1GrossRevenue > 0
      ? Math.round((year1AggregateNoi / year1GrossRevenue) * 1000) / 10
      : 0;
  const year1RentToRevenuePct =
    year1GrossRevenue > 0
      ? Math.round((year1AnnualRent / year1GrossRevenue) * 1000) / 10
      : 0;

  const year1NetCashFlow = year1AggregateNoi - annualDebtServiceBase;
  const year1MonthlyNetCashFlow = Math.round(year1NetCashFlow / 12);
  const year1Dscr =
    annualDebtServiceBase > 0
      ? Math.round((year1AggregateNoi / annualDebtServiceBase) * 100) / 100
      : null;

  let sbaDscrVerdict: PortfolioRoiProjectionResult['sbaDscrVerdict'] = 'debt_free';
  if (year1Dscr !== null) {
    if (year1Dscr >= 1.25) sbaDscrVerdict = 'bankable';
    else if (year1Dscr >= 1.05) sbaDscrVerdict = 'borderline';
    else sbaDscrVerdict = 'cash_call';
  }

  const year1CashOnCashRoiPct =
    totalEquityInvested > 0
      ? Math.round((year1NetCashFlow / totalEquityInvested) * 1000) / 10
      : 0;
  const portfolioCapRatePct =
    totalEnterpriseValue > 0
      ? Math.round((year1AggregateNoi / totalEnterpriseValue) * 1000) / 10
      : 0;

  // Build Year 1..N Cash-Flow & Equity Schedule
  const equipmentAssetFloor = includedMachineCount * 6_500;
  const revGrowth = assumptions.annualRevenueGrowthPct / 100;
  const leaseEsc = assumptions.annualLeaseEscalationPct / 100;

  const yearlySchedule: PortfolioYearlyCashFlowRow[] = [];
  let cumulativeCashFlow = 0;
  let cumulativeNoi = 0;

  for (let yr = 1; yr <= assumptions.projectionYears; yr += 1) {
    const revScale = Math.pow(1 + revGrowth, yr - 1);
    const rentScale = Math.pow(1 + leaseEsc, yr - 1);
    const opexInflation = Math.pow(1.022, yr - 1); // modest 2.2% CPI on non-rent costs when rev flat

    const grossRevenue = Math.round(year1GrossRevenue * revScale);
    const annualRent = Math.round(year1AnnualRent * rentScale);
    const annualUtilities = Math.round(year1Utilities * Math.max(revScale, opexInflation));
    const annualLabor = Math.round(year1Labor * Math.max(revScale * 0.85 + 0.15, opexInflation));
    const annualMaintenance = Math.round(year1Maintenance * Math.max(revScale, opexInflation));
    const totalOperatingExpenses =
      annualRent + annualUtilities + annualLabor + annualMaintenance;
    const aggregateNoi = grossRevenue - totalOperatingExpenses;
    const noiMarginPct =
      grossRevenue > 0 ? Math.round((aggregateNoi / grossRevenue) * 1000) / 10 : 0;

    const monthsPaid = yr * 12;
    const annualDebtService =
      totalPortfolioDebt > 0 && yr <= assumptions.debtTermYears ? annualDebtServiceBase : 0;
    const netCashFlow = aggregateNoi - annualDebtService;
    cumulativeCashFlow += netCashFlow;
    cumulativeNoi += aggregateNoi;

    const endingLoanBalance = Math.round(
      remainingLoanBalanceAfterMonths(
        totalPortfolioDebt,
        assumptions.debtInterestRatePct,
        totalLoanMonths,
        monthsPaid
      )
    );
    const projectedPortfolioValue =
      includedLocationCount > 0
        ? Math.max(
            equipmentAssetFloor,
            Math.round(Math.max(0, aggregateNoi) * effectiveExitMultiple)
          )
        : 0;
    const netEquity = projectedPortfolioValue - endingLoanBalance;
    const dscr =
      annualDebtService > 0
        ? Math.round((aggregateNoi / annualDebtService) * 100) / 100
        : null;
    const cashOnCashRoiPct =
      totalEquityInvested > 0
        ? Math.round((netCashFlow / totalEquityInvested) * 1000) / 10
        : 0;

    yearlySchedule.push({
      year: yr,
      label: `Year ${yr}`,
      grossRevenue,
      annualRent,
      annualUtilities,
      annualLabor,
      annualMaintenance,
      totalOperatingExpenses,
      aggregateNoi,
      noiMarginPct,
      annualDebtService,
      netCashFlow,
      cumulativeCashFlow,
      endingLoanBalance,
      projectedPortfolioValue,
      netEquity,
      dscr,
      cashOnCashRoiPct,
    });
  }

  const terminalRow = yearlySchedule[yearlySchedule.length - 1];
  const terminalYearNoi = terminalRow?.aggregateNoi ?? 0;
  const terminalPortfolioValue = terminalRow?.projectedPortfolioValue ?? 0;
  const terminalLoanBalance = terminalRow?.endingLoanBalance ?? 0;
  const terminalNetEquity = terminalRow?.netEquity ?? 0;
  const totalWealthCreated = cumulativeCashFlow + terminalNetEquity;
  const equityMultipleMoic =
    totalEquityInvested > 0
      ? Math.round((totalWealthCreated / totalEquityInvested) * 100) / 100
      : 0;

  // Payback period in fractional years (when cumulative free cash flow recovers initial equity)
  let paybackYears: number | null = null;
  if (totalEquityInvested > 0) {
    let prevCum = 0;
    for (const row of yearlySchedule) {
      if (row.cumulativeCashFlow >= totalEquityInvested && row.netCashFlow > 0) {
        const needed = totalEquityInvested - prevCum;
        const frac = Math.max(0, Math.min(1, needed / row.netCashFlow));
        paybackYears = Math.round((row.year - 1 + frac) * 10) / 10;
        break;
      }
      prevCum = row.cumulativeCashFlow;
    }
    if (paybackYears === null && year1NetCashFlow > 0) {
      paybackYears = Math.round((totalEquityInvested / year1NetCashFlow) * 10) / 10;
    }
  }

  const irrFlows: number[] = [-totalEquityInvested];
  yearlySchedule.forEach((row, idx) => {
    const isLast = idx === yearlySchedule.length - 1;
    irrFlows.push(row.netCashFlow + (isLast ? row.netEquity : 0));
  });
  const estimatedIrrPct =
    totalEquityInvested > 0 ? solvePortfolioIrrPct(irrFlows) : 0;

  const year1MonthlyGrossRevenue = Math.round(year1GrossRevenue / 12);
  const targetScenarioActive =
    assumptions.targetMonthlyGrossRevenueUsd !== null ||
    assumptions.targetMonthlyEbitdaUsd !== null;
  const targetRevenueLiftPct =
    baselineIncludedAnnualGross > 0 && year1GrossRevenue !== baselineIncludedAnnualGross
      ? Math.round(
          ((year1GrossRevenue - baselineIncludedAnnualGross) / baselineIncludedAnnualGross) * 1000
        ) / 10
      : null;
  const targetEbitdaLiftPct =
    baselineIncludedAnnualNoi > 0 && year1AggregateNoi !== baselineIncludedAnnualNoi
      ? Math.round(
          ((year1AggregateNoi - baselineIncludedAnnualNoi) / baselineIncludedAnnualNoi) * 1000
        ) / 10
      : null;

  return {
    assumptions,
    summary,
    totalTrackedLocations: summary.locationCount,
    includedLocationCount,
    excludedLocationCount,
    includedMachineCount,
    includedOperationalCount,
    fleetHealthPct,
    totalEnterpriseValue,
    totalPortfolioDebt,
    totalEquityInvested,
    year1GrossRevenue,
    year1AnnualRent,
    year1OperatingExpenses,
    year1AggregateNoi,
    year1MonthlyNoi,
    year1NoiMarginPct,
    year1RentToRevenuePct,
    year1AnnualDebtService: annualDebtServiceBase,
    year1MonthlyDebtService: monthlyDebtService,
    year1NetCashFlow,
    year1MonthlyNetCashFlow,
    year1Dscr,
    sbaDscrVerdict,
    year1CashOnCashRoiPct,
    portfolioCapRatePct,
    effectiveExitMultiple,
    cumulativeNoi,
    cumulativeNetCashFlow: cumulativeCashFlow,
    terminalYearNoi,
    terminalPortfolioValue,
    terminalLoanBalance,
    terminalNetEquity,
    totalWealthCreated,
    equityMultipleMoic,
    estimatedIrrPct,
    paybackYears,
    baselineMonthlyGrossRevenue,
    year1MonthlyGrossRevenue,
    baselineMonthlyEbitda,
    targetScenarioActive,
    targetRevenueLiftPct,
    targetEbitdaLiftPct,
    maxAchievableMonthlyEbitda,
    storeRows,
    yearlySchedule,
  };
}
