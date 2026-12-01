/**
 * WashBizHub Gross Revenue Trend Engine.
 * Pure deterministic modeling decoupled from React UI for fast unit testing.
 *
 * Generates two toggleable series plus a historical Projected Growth overlay
 * directly from ActiveDealContext simulation state:
 * 1. Historical Performance (Trailing 12 Months): seasonal commercial laundromat
 *    monthly gross trajectory anchored strictly to the active annual gross baseline,
 *    split into Self-Serve + WDF/Commercial alongside the Water-Implied monthly benchmark
 *    and an optional Projected Growth overlay line + monthly EBITDA uplift curve.
 * 2. Projected Growth (Current -> Year 5): 5-year annual gross revenue & EBITDA forecast
 *    comparing Value-Add / Projected growth (Vend-Price + TPD lift, WDF, Pickup & Delivery,
 *    Retool, and CLEANBI™ market demand) against an As-Is organic inflation baseline.
 */

import type {
  DealLeversState,
  SyncedCleanbiLocation,
} from './active-deal-pricing';
import type {
  DealSimulatorProInput,
  DealSimulatorProOutput,
} from './deal-simulator-pro';

export type RevenueTrendMode = 'historical' | 'projected';

export interface HistoricalRevenuePoint {
  period: string;
  monthIndex: number;
  grossRevenue: number;
  selfServeRevenue: number;
  wdfRevenue: number;
  waterImpliedBenchmark: number;
  projectedOverlayGross: number;
  historicalMonthlyEbitda: number;
  projectedOverlayEbitda: number;
  monthlyEbitdaUplift: number;
  /** Month-over-month % change vs prior trailing month (null for first month) */
  momGrowthPercent: number | null;
  /** Percentage variance vs trailing 12-month monthly average */
  vsMonthlyAvgPercent: number;
  /** Percentage gross revenue uplift of projectedOverlayGross vs grossRevenue */
  projectedOverlayGrowthPercent: number;
  /** Percentage EBITDA uplift of projectedOverlayEbitda vs historicalMonthlyEbitda */
  ebitdaUpliftPercent: number;
}

export interface ProjectedRevenuePoint {
  period: string;
  year: number;
  projectedGross: number;
  asIsGross: number;
  annualUpsideDelta: number;
  projectedAnnualEbitda: number;
  asIsAnnualEbitda: number;
  annualEbitdaUplift: number;
  /** Year-over-year % revenue growth vs prior projected year (null for Year 0 / Current) */
  yoyGrowthPercent: number | null;
  /** Cumulative % revenue growth from Current baseline */
  cumulativeGrowthPercent: number;
  /** Percentage revenue uplift vs As-Is baseline for the same year */
  upsideVsAsIsPercent: number;
  /** Percentage EBITDA uplift vs Current baseline EBITDA */
  ebitdaUpliftPercent: number;
}

export interface GrossRevenueTrendInput {
  simProInput: DealSimulatorProInput;
  simProOutput: DealSimulatorProOutput;
  levers: DealLeversState;
  syncedLocation?: SyncedCleanbiLocation | null;
  /** Optional live call dossier overrides so on-call edits update the chart immediately */
  liveMonthlyGrossOverride?: number;
  liveWdfMonthlyOverride?: number;
  liveWaterImpliedAnnualOverride?: number;
  liveAnnualSdeOverride?: number;
  liveEbitdaMultiple?: number;
  /** Optional reference month (0 = Jan .. 11 = Dec) for deterministic TTM labels */
  referenceMonthIndex?: number;
}

export interface EbitdaUpliftSummary {
  baselineAnnualEbitda: number;
  projectedYear1AnnualEbitda: number;
  projectedStabilizedAnnualEbitda: number;
  annualEbitdaUpliftDollars: number;
  annualEbitdaUpliftPercent: number;
  monthlyAvgEbitdaUplift: number;
  impliedExitValueLift: number;
  ebitdaMultipleUsed: number;
}

export interface GrossRevenueTrendResult {
  baselineAnnualGross: number;
  baselineMonthlyGross: number;
  historicalSeries: HistoricalRevenuePoint[];
  projectedSeries: ProjectedRevenuePoint[];
  historicalSummary: {
    ttmGrossRevenue: number;
    monthlyAverage: number;
    trailingMomentumPercent: number;
    waterImpliedAnnual: number;
    waterVariancePercent: number;
  };
  projectedSummary: {
    year5ProjectedGross: number;
    fiveYearRevenueLiftDollars: number;
    fiveYearRevenueLiftPercent: number;
    projectedCagrPercent: number;
    year5SpreadVsAsIs: number;
  };
  ebitdaUpliftSummary: EbitdaUpliftSummary;
  activeGrowthDrivers: string[];
}

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

// Authentic U.S. commercial laundromat seasonality index (Jan..Dec, mean = 1.00)
// Heavier winter/early-spring bulky bedding & cold-weather cycles; softer late summer.
const SEASONALITY_BY_CALENDAR_MONTH: readonly number[] = [
  1.05, // Jan
  1.03, // Feb
  1.04, // Mar
  1.01, // Apr
  0.99, // May
  0.96, // Jun
  0.94, // Jul
  0.95, // Aug
  0.99, // Sep
  1.01, // Oct
  1.02, // Nov
  1.01, // Dec
];

// Trailing 12-month linear drift slope tied to fleet health / equipment age
const EQUIPMENT_TRAILING_DRIFT: Record<DealLeversState['equipmentAge'], number> = {
  '0_5': 0.045, // Modern high-spin fleet gaining share
  '6_10': 0.02, // Stable mid-life fleet
  '11_15': -0.015, // Aging machines with mild downtime drag
  '15_plus': -0.04, // End-of-life fleet losing turns
};

// Organic annual demand growth tied to CLEANBI™ location grade
const CLEANBI_ORGANIC_GROWTH: Record<DealLeversState['cleanbiBand'], number> = {
  A: 0.035,
  B: 0.024,
  C: 0.014,
};

const AS_IS_ANNUAL_GROWTH = 0.015; // Conservative inflation-only baseline
const VEND_LIFT_INCREMENTAL_MARGIN = 0.78;
const ORGANIC_AND_RETOOL_INCREMENTAL_MARGIN = 0.62;
const WDF_AND_DELIVERY_INCREMENTAL_MARGIN = 0.42;

export function buildGrossRevenueTrend(
  params: GrossRevenueTrendInput
): GrossRevenueTrendResult {
  const {
    simProInput,
    simProOutput,
    levers,
    liveMonthlyGrossOverride,
    liveWdfMonthlyOverride,
    liveWaterImpliedAnnualOverride,
    liveAnnualSdeOverride,
    liveEbitdaMultiple,
    referenceMonthIndex = 10, // Nov default for deterministic TTM labels (Dec -> Nov)
  } = params;

  const baseMonthlyGross = Math.max(
    0,
    Math.round(
      typeof liveMonthlyGrossOverride === 'number' && Number.isFinite(liveMonthlyGrossOverride)
        ? liveMonthlyGrossOverride
        : simProOutput.monthlyGross
    )
  );
  const baselineAnnualGross = baseMonthlyGross * 12;

  const rawWdfMonthly = Math.max(
    0,
    Math.round(
      typeof liveWdfMonthlyOverride === 'number' && Number.isFinite(liveWdfMonthlyOverride)
        ? liveWdfMonthlyOverride
        : simProInput.wdfMonthlyRevenue
    )
  );
  const wdfShare =
    baseMonthlyGross > 0 ? Math.min(0.65, rawWdfMonthly / baseMonthlyGross) : 0;

  const waterImpliedAnnual = Math.max(
    0,
    Math.round(
      typeof liveWaterImpliedAnnualOverride === 'number' &&
        Number.isFinite(liveWaterImpliedAnnualOverride)
        ? liveWaterImpliedAnnualOverride
        : simProOutput.waterReality.impliedMonthlyGrossRevenue * 12
    )
  );
  const waterImpliedMonthly = Math.round(waterImpliedAnnual / 12);

  // Baseline Annual SDE & EBITDA anchored to ActiveDealContext / Live Dossier
  const managerSalaryAnnual = Math.max(0, Math.round(simProInput.managerSalaryAnnual ?? 65_000));
  const baselineAnnualSde =
    baselineAnnualGross <= 0
      ? 0
      : Math.max(
          0,
          Math.round(
            typeof liveAnnualSdeOverride === 'number' && Number.isFinite(liveAnnualSdeOverride)
              ? liveAnnualSdeOverride
              : simProOutput.annualSde
          )
        );
  const baselineAnnualEbitda =
    baselineAnnualGross <= 0 ? 0 : Math.max(0, baselineAnnualSde - managerSalaryAnnual);
  const baselineMonthlyEbitda = Math.round(baselineAnnualEbitda / 12);
  const ebitdaMultipleUsed =
    typeof liveEbitdaMultiple === 'number' && Number.isFinite(liveEbitdaMultiple) && liveEbitdaMultiple > 0
      ? Number(liveEbitdaMultiple.toFixed(2))
      : 4.25;

  // ==================== 1. VALUE-ADD & ORGANIC GROWTH ASSUMPTIONS ====================
  const chips = new Set(levers.valueAddChips);
  const organicRate = CLEANBI_ORGANIC_GROWTH[levers.cleanbiBand] ?? 0.024;

  // Pull direct Vend-Price + TPD revenue lift from DealSimulatorProOutput
  const vendTpdLiftAnnual =
    baselineAnnualGross <= 0 ? 0 : Math.max(0, simProOutput.vendTpdLever.annualRevenueLift);
  const hasVendOrRetool =
    simProInput.retoolEnabled || chips.has('dexter_retool') || chips.has('vend_price_lift');

  const activeVendTpdLift = hasVendOrRetool
    ? vendTpdLiftAnnual
    : Math.round(vendTpdLiftAnnual * 0.35);

  const wdfExpansionAnnual =
    baselineAnnualGross <= 0
      ? 0
      : chips.has('wdf')
        ? Math.round(Math.max(36_000, baselineAnnualGross * 0.09))
        : 0;
  const pickupDeliveryAnnual =
    baselineAnnualGross <= 0
      ? 0
      : chips.has('pickup_delivery')
        ? Math.round(Math.max(42_000, baselineAnnualGross * 0.11))
        : 0;
  const retoolVolumeBonusAnnual =
    baselineAnnualGross <= 0
      ? 0
      : chips.has('dexter_retool') && !simProInput.retoolEnabled
        ? Math.round(baselineAnnualGross * 0.08)
        : 0;

  const totalStabilizedValueAddLift =
    activeVendTpdLift + wdfExpansionAnnual + pickupDeliveryAnnual + retoolVolumeBonusAnnual;

  // Weighted incremental EBITDA flow-through from value-add revenue streams
  const stabilizedValueAddEbitdaLift = Math.round(
    activeVendTpdLift * VEND_LIFT_INCREMENTAL_MARGIN +
      retoolVolumeBonusAnnual * ORGANIC_AND_RETOOL_INCREMENTAL_MARGIN +
      (wdfExpansionAnnual + pickupDeliveryAnnual) * WDF_AND_DELIVERY_INCREMENTAL_MARGIN
  );

  // ==================== 2. HISTORICAL PERFORMANCE + PROJECTED OVERLAY (TTM) ====================
  const safeRefMonth = ((Math.round(referenceMonthIndex) % 12) + 12) % 12;
  const driftSlope = EQUIPMENT_TRAILING_DRIFT[levers.equipmentAge] ?? 0.02;

  const rawWeights: Array<{ period: string; weight: number }> = [];
  for (let i = 0; i < 12; i++) {
    const calMonth = (safeRefMonth - 11 + i + 12) % 12;
    const seasonal = SEASONALITY_BY_CALENDAR_MONTH[calMonth];
    const progress = (i - 5.5) / 11;
    const trendFactor = 1 + driftSlope * progress;
    rawWeights.push({
      period: MONTH_ABBR[calMonth],
      weight: Math.max(0.5, seasonal * trendFactor),
    });
  }

  const weightSum = rawWeights.reduce((sum, item) => sum + item.weight, 0);
  const historicalSeries: HistoricalRevenuePoint[] = [];
  let runningSum = 0;

  // Stabilized Year-1/Year-2 run-rate overlay multiplier applied smoothly across the 12-month view
  const stabilizedOverlayAnnualGross =
    baselineAnnualGross <= 0
      ? 0
      : Math.round(
          baselineAnnualGross * (1 + organicRate) + totalStabilizedValueAddLift
        );
  const stabilizedOverlayAnnualEbitdaLift =
    baselineAnnualGross <= 0
      ? 0
      : Math.round(
          baselineAnnualGross * organicRate * ORGANIC_AND_RETOOL_INCREMENTAL_MARGIN +
            stabilizedValueAddEbitdaLift
        );

  for (let i = 0; i < 12; i++) {
    const isLast = i === 11;
    const grossRevenue =
      baselineAnnualGross === 0
        ? 0
        : isLast
          ? Math.max(0, baselineAnnualGross - runningSum)
          : Math.round((baselineAnnualGross * rawWeights[i].weight) / weightSum);
    runningSum += grossRevenue;

    const wdfRevenue = Math.round(grossRevenue * wdfShare);
    const selfServeRevenue = Math.max(0, grossRevenue - wdfRevenue);

    // Ramp projected overlay smoothly from 45% capture in Month 1 to 100% stabilized run-rate by Month 12
    const executionCapture = 0.45 + (0.55 * i) / 11;
    const annualLiftAtMonth = Math.max(
      0,
      stabilizedOverlayAnnualGross - baselineAnnualGross
    );
    const seasonalRatio = weightSum > 0 ? (rawWeights[i].weight * 12) / weightSum : 1;
    const projectedOverlayGross =
      baselineAnnualGross === 0
        ? 0
        : Math.max(
            grossRevenue,
            Math.round(grossRevenue + (annualLiftAtMonth / 12) * executionCapture * seasonalRatio)
          );

    const historicalMonthlyEbitda =
      baselineAnnualGross === 0
        ? 0
        : Math.max(0, Math.round(baselineMonthlyEbitda * seasonalRatio));
    const monthlyEbitdaUplift =
      baselineAnnualGross === 0
        ? 0
        : Math.max(
            0,
            Math.round(
              (stabilizedOverlayAnnualEbitdaLift / 12) * executionCapture * seasonalRatio
            )
          );
    const projectedOverlayEbitda = historicalMonthlyEbitda + monthlyEbitdaUplift;

    const prevMonthGross = i > 0 ? historicalSeries[i - 1].grossRevenue : null;
    const momGrowthPercent =
      prevMonthGross !== null && prevMonthGross > 0
        ? Number((((grossRevenue - prevMonthGross) / prevMonthGross) * 100).toFixed(1))
        : i === 0
          ? null
          : 0;
    const vsMonthlyAvgPercent =
      baseMonthlyGross > 0
        ? Number((((grossRevenue - baseMonthlyGross) / baseMonthlyGross) * 100).toFixed(1))
        : 0;
    const projectedOverlayGrowthPercent =
      grossRevenue > 0
        ? Number((((projectedOverlayGross - grossRevenue) / grossRevenue) * 100).toFixed(1))
        : 0;
    const ebitdaUpliftPercent =
      historicalMonthlyEbitda > 0
        ? Number(((monthlyEbitdaUplift / historicalMonthlyEbitda) * 100).toFixed(1))
        : 0;

    historicalSeries.push({
      period: rawWeights[i].period,
      monthIndex: i,
      grossRevenue,
      selfServeRevenue,
      wdfRevenue,
      waterImpliedBenchmark: waterImpliedMonthly,
      projectedOverlayGross,
      historicalMonthlyEbitda,
      projectedOverlayEbitda,
      monthlyEbitdaUplift,
      momGrowthPercent,
      vsMonthlyAvgPercent,
      projectedOverlayGrowthPercent,
      ebitdaUpliftPercent,
    });
  }

  const firstHalfGross = historicalSeries
    .slice(0, 6)
    .reduce((sum, p) => sum + p.grossRevenue, 0);
  const secondHalfGross = historicalSeries
    .slice(6, 12)
    .reduce((sum, p) => sum + p.grossRevenue, 0);
  const trailingMomentumPercent =
    firstHalfGross > 0
      ? Number((((secondHalfGross - firstHalfGross) / firstHalfGross) * 100).toFixed(1))
      : 0;

  const waterVariancePercent =
    waterImpliedAnnual > 0
      ? Number((((baselineAnnualGross - waterImpliedAnnual) / waterImpliedAnnual) * 100).toFixed(1))
      : 0;

  // ==================== 3. PROJECTED GROWTH (CURRENT -> YR 5) ====================
  // Ramp schedule: Current (0%), Yr 1 (45%), Yr 2 (80%), Yr 3 (100%), Yr 4 (100%), Yr 5 (100%)
  const rampSchedule = [0, 0.45, 0.8, 1.0, 1.0, 1.0];

  const projectedSeries: ProjectedRevenuePoint[] = [];
  for (let year = 0; year <= 5; year++) {
    const label = year === 0 ? 'Current' : `Year ${year}`;
    const asIsGross =
      year === 0
        ? baselineAnnualGross
        : Math.round(baselineAnnualGross * Math.pow(1 + AS_IS_ANNUAL_GROWTH, year));

    const organicBase =
      year === 0
        ? baselineAnnualGross
        : baselineAnnualGross * Math.pow(1 + organicRate, year);
    const rampedValueAdd =
      totalStabilizedValueAddLift *
      rampSchedule[year] *
      Math.pow(1 + organicRate * 0.5, Math.max(0, year - 1));

    const projectedGross =
      year === 0
        ? baselineAnnualGross
        : Math.max(asIsGross, Math.round(organicBase + rampedValueAdd));

    const asIsIncrementalGross = Math.max(0, asIsGross - baselineAnnualGross);
    const asIsAnnualEbitda =
      baselineAnnualGross <= 0
        ? 0
        : Math.round(
            baselineAnnualEbitda +
              asIsIncrementalGross * (ORGANIC_AND_RETOOL_INCREMENTAL_MARGIN * 0.85)
          );

    const organicIncrementalGross = Math.max(0, Math.round(organicBase - baselineAnnualGross));
    const rampedValueAddEbitda =
      stabilizedValueAddEbitdaLift *
      rampSchedule[year] *
      Math.pow(1 + organicRate * 0.5, Math.max(0, year - 1));

    const projectedAnnualEbitda =
      year === 0 || baselineAnnualGross <= 0
        ? baselineAnnualEbitda
        : Math.max(
            asIsAnnualEbitda,
            Math.round(
              baselineAnnualEbitda +
                organicIncrementalGross * ORGANIC_AND_RETOOL_INCREMENTAL_MARGIN +
                rampedValueAddEbitda
            )
          );

    const prevYearProjected = year > 0 ? projectedSeries[year - 1].projectedGross : null;
    const yoyGrowthPercent =
      prevYearProjected !== null && prevYearProjected > 0
        ? Number((((projectedGross - prevYearProjected) / prevYearProjected) * 100).toFixed(1))
        : year === 0
          ? null
          : 0;
    const cumulativeGrowthPercent =
      baselineAnnualGross > 0
        ? Number((((projectedGross - baselineAnnualGross) / baselineAnnualGross) * 100).toFixed(1))
        : 0;
    const annualUpsideDelta = Math.max(0, projectedGross - asIsGross);
    const upsideVsAsIsPercent =
      asIsGross > 0
        ? Number(((annualUpsideDelta / asIsGross) * 100).toFixed(1))
        : 0;
    const annualEbitdaUplift = Math.max(0, projectedAnnualEbitda - baselineAnnualEbitda);
    const ebitdaUpliftPercent =
      baselineAnnualEbitda > 0
        ? Number(((annualEbitdaUplift / baselineAnnualEbitda) * 100).toFixed(1))
        : 0;

    projectedSeries.push({
      period: label,
      year,
      projectedGross,
      asIsGross,
      annualUpsideDelta,
      projectedAnnualEbitda,
      asIsAnnualEbitda,
      annualEbitdaUplift,
      yoyGrowthPercent,
      cumulativeGrowthPercent,
      upsideVsAsIsPercent,
      ebitdaUpliftPercent,
    });
  }

  const year1Point = projectedSeries[1];
  const year5Point = projectedSeries[5];
  const fiveYearRevenueLiftDollars = Math.max(0, year5Point.projectedGross - baselineAnnualGross);
  const fiveYearRevenueLiftPercent =
    baselineAnnualGross > 0
      ? Number(((fiveYearRevenueLiftDollars / baselineAnnualGross) * 100).toFixed(1))
      : 0;
  const projectedCagrPercent =
    baselineAnnualGross > 0 && year5Point.projectedGross > 0
      ? Number(((Math.pow(year5Point.projectedGross / baselineAnnualGross, 1 / 5) - 1) * 100).toFixed(1))
      : 0;

  const projectedStabilizedAnnualEbitda = baselineAnnualEbitda + stabilizedOverlayAnnualEbitdaLift;
  const annualEbitdaUpliftDollars = Math.max(
    0,
    projectedStabilizedAnnualEbitda - baselineAnnualEbitda
  );
  const annualEbitdaUpliftPercent =
    baselineAnnualEbitda > 0
      ? Number(((annualEbitdaUpliftDollars / baselineAnnualEbitda) * 100).toFixed(1))
      : 0;
  const monthlyAvgEbitdaUplift = Math.round(annualEbitdaUpliftDollars / 12);
  const impliedExitValueLift = Math.round(annualEbitdaUpliftDollars * ebitdaMultipleUsed);

  const activeGrowthDrivers: string[] = [
    `CLEANBI™ ${levers.cleanbiBand}-Grade (+${(organicRate * 100).toFixed(1)}%/yr organic)`,
  ];
  if (hasVendOrRetool && vendTpdLiftAnnual > 0) {
    activeGrowthDrivers.push('Vend & TPD Lift');
  }
  if (chips.has('dexter_retool') || simProInput.retoolEnabled) {
    activeGrowthDrivers.push('Dexter Retool');
  }
  if (chips.has('wdf')) {
    activeGrowthDrivers.push('WDF Expansion');
  }
  if (chips.has('pickup_delivery')) {
    activeGrowthDrivers.push('Pickup & Delivery');
  }

  return {
    baselineAnnualGross,
    baselineMonthlyGross: baseMonthlyGross,
    historicalSeries,
    projectedSeries,
    historicalSummary: {
      ttmGrossRevenue: baselineAnnualGross,
      monthlyAverage: baseMonthlyGross,
      trailingMomentumPercent,
      waterImpliedAnnual,
      waterVariancePercent,
    },
    projectedSummary: {
      year5ProjectedGross: year5Point.projectedGross,
      fiveYearRevenueLiftDollars,
      fiveYearRevenueLiftPercent,
      projectedCagrPercent,
      year5SpreadVsAsIs: year5Point.annualUpsideDelta,
    },
    ebitdaUpliftSummary: {
      baselineAnnualEbitda,
      projectedYear1AnnualEbitda: year1Point.projectedAnnualEbitda,
      projectedStabilizedAnnualEbitda,
      annualEbitdaUpliftDollars,
      annualEbitdaUpliftPercent,
      monthlyAvgEbitdaUplift,
      impliedExitValueLift,
      ebitdaMultipleUsed,
    },
    activeGrowthDrivers,
  };
}
