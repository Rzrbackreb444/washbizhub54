import type { LocationStatus } from '../types/washbiz';

const SHORT_MONTH_LABELS = [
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

/** Industry laundromat monthly seasonality curve (winter/spring peak, mild midsummer dip). */
const LAUNDROMAT_SEASONALITY: readonly number[] = [
  1.04, 1.01, 1.03, 1.0, 0.98, 0.96, 0.95, 0.99, 1.02, 1.04, 1.03, 1.05,
];

export interface StoreTrailingSixMonthRevenuePoint {
  period: string;
  fullPeriodLabel: string;
  monthIndex: number;
  year: number;
  grossRevenue: number;
}

export type StoreRevenueTrendDirection = 'up' | 'down' | 'flat';

export interface StoreTrailingSixMonthRevenueTrend {
  locationId: string;
  points: StoreTrailingSixMonthRevenuePoint[];
  trailingSixMonthTotal: number;
  averageMonthlyRevenue: number;
  startMonthlyRevenue: number;
  latestMonthlyRevenue: number;
  deltaDollars: number;
  deltaPercent: number;
  direction: StoreRevenueTrendDirection;
  peakMonthLabel: string;
  peakMonthRevenue: number;
  minMonthRevenue: number;
  hasRevenue: boolean;
}

function deterministicStoreSeasonPhase(locationId: string, monthIndex: number): number {
  let hash = 0;
  for (let i = 0; i < locationId.length; i += 1) {
    hash = (hash * 31 + locationId.charCodeAt(i)) % 997;
  }
  const phase = (hash % 12) * (Math.PI / 6);
  // Subtle +/- 3.5% deterministic micro-seasonality matching PortfolioMonthlyGrossRevenueComparison
  return 1 + Math.sin(monthIndex * (Math.PI / 6) + phase) * 0.035;
}

function resolveSixMonthWindow(
  referenceMonthIndex?: number,
  referenceYear?: number
): Array<{ monthIndex: number; year: number; period: string; fullPeriodLabel: string }> {
  const now = new Date();
  const refMonth =
    typeof referenceMonthIndex === 'number' &&
    Number.isInteger(referenceMonthIndex) &&
    referenceMonthIndex >= 0 &&
    referenceMonthIndex <= 11
      ? referenceMonthIndex
      : now.getMonth();
  const refYear =
    typeof referenceYear === 'number' &&
    Number.isInteger(referenceYear) &&
    referenceYear >= 2000 &&
    referenceYear <= 2100
      ? referenceYear
      : now.getFullYear();

  const offsets = [5, 4, 3, 2, 1, 0];
  return offsets.map((offset) => {
    const absoluteMonth = refYear * 12 + refMonth - offset;
    const year = Math.floor(absoluteMonth / 12);
    const monthIndex = ((absoluteMonth % 12) + 12) % 12;
    const shortMonth = SHORT_MONTH_LABELS[monthIndex];
    const shortYear = String(year).slice(-2);
    return {
      monthIndex,
      year,
      period: shortMonth,
      fullPeriodLabel: `${shortMonth} '${shortYear}`,
    };
  });
}

/**
 * Computes a deterministic trailing 6-month gross earnings series for a single
 * My Stores location row. Reconciles the terminal (current) month strictly to
 * `monthlyRevenue`, honors an explicit `previousMonthlyRevenue` anchor when
 * present, and captures laundromat seasonality + store uptime/status momentum.
 */
export function buildStoreTrailingSixMonthRevenueTrend(params: {
  locationId: string;
  monthlyRevenue: number;
  previousMonthlyRevenue?: number;
  status: LocationStatus;
  machineCount?: number;
  operationalCount?: number;
  rentToRevenuePercent?: number;
  referenceMonthIndex?: number;
  referenceYear?: number;
}): StoreTrailingSixMonthRevenueTrend {
  const safeLatest = Number.isFinite(params.monthlyRevenue)
    ? Math.max(0, Math.round(params.monthlyRevenue))
    : 0;
  const windowSlots = resolveSixMonthWindow(params.referenceMonthIndex, params.referenceYear);

  if (safeLatest <= 0) {
    const zeroPoints: StoreTrailingSixMonthRevenuePoint[] = windowSlots.map((slot) => ({
      ...slot,
      grossRevenue: 0,
    }));
    return {
      locationId: params.locationId,
      points: zeroPoints,
      trailingSixMonthTotal: 0,
      averageMonthlyRevenue: 0,
      startMonthlyRevenue: 0,
      latestMonthlyRevenue: 0,
      deltaDollars: 0,
      deltaPercent: 0,
      direction: 'flat',
      peakMonthLabel: zeroPoints[zeroPoints.length - 1].fullPeriodLabel,
      peakMonthRevenue: 0,
      minMonthRevenue: 0,
      hasRevenue: false,
    };
  }

  const machineCount = Math.max(0, params.machineCount ?? 0);
  const operationalCount = Math.max(0, Math.min(machineCount, params.operationalCount ?? machineCount));
  const uptimeRatio = machineCount > 0 ? operationalCount / machineCount : 1;
  const safeRentRatio =
    typeof params.rentToRevenuePercent === 'number' && Number.isFinite(params.rentToRevenuePercent)
      ? Math.max(0, params.rentToRevenuePercent)
      : 18;

  // Determine 6-month starting baseline revenue (month 1 of trailing 6)
  let startBaseline: number;
  if (
    typeof params.previousMonthlyRevenue === 'number' &&
    Number.isFinite(params.previousMonthlyRevenue) &&
    params.previousMonthlyRevenue > 0
  ) {
    startBaseline = Math.round(params.previousMonthlyRevenue);
  } else {
    let sixMonthGrowthFactor = 0.045; // Healthy operating store mild growth (~4.5% over 6m)
    if (params.status === 'maintenance') {
      sixMonthGrowthFactor = uptimeRatio < 0.7 ? -0.085 : -0.055;
    } else if (params.status === 'setup') {
      sixMonthGrowthFactor = 0.14; // Ramp-up curve during setup / opening phase
    } else if (uptimeRatio < 0.8) {
      sixMonthGrowthFactor = -0.04;
    } else if (safeRentRatio > 26) {
      sixMonthGrowthFactor = -0.025;
    } else if (safeLatest >= 22_000 && safeRentRatio <= 20) {
      sixMonthGrowthFactor = 0.075;
    }

    startBaseline = Math.max(100, Math.round(safeLatest / (1 + sixMonthGrowthFactor)));
  }

  const lastSlot = windowSlots[windowSlots.length - 1];
  const lastSeasonCombined =
    LAUNDROMAT_SEASONALITY[lastSlot.monthIndex] *
    deterministicStoreSeasonPhase(params.locationId, lastSlot.monthIndex);

  const points: StoreTrailingSixMonthRevenuePoint[] = windowSlots.map((slot, idx) => {
    if (idx === windowSlots.length - 1) {
      return {
        ...slot,
        grossRevenue: safeLatest,
      };
    }

    const progress = idx / (windowSlots.length - 1);
    // Smooth eased progression from startBaseline toward safeLatest
    const trendValue = startBaseline + (safeLatest - startBaseline) * progress;
    const slotSeasonCombined =
      LAUNDROMAT_SEASONALITY[slot.monthIndex] *
      deterministicStoreSeasonPhase(params.locationId, slot.monthIndex);
    // Normalize seasonality relative to terminal slot so the final point stays pinned at safeLatest
    const normalizedSeasonMultiplier =
      lastSeasonCombined > 0 ? slotSeasonCombined / lastSeasonCombined : 1;
    // Blend seasonal modulation gently so month-1 stays anchored close to startBaseline
    const seasonWeight = idx === 0 && params.previousMonthlyRevenue ? 0 : 0.65;
    const blendedMultiplier = 1 + (normalizedSeasonMultiplier - 1) * seasonWeight;
    const grossRevenue = Math.max(0, Math.round(trendValue * blendedMultiplier));

    return {
      ...slot,
      grossRevenue,
    };
  });

  const trailingSixMonthTotal = points.reduce((sum, pt) => sum + pt.grossRevenue, 0);
  const averageMonthlyRevenue = Math.round(trailingSixMonthTotal / points.length);
  const startMonthlyRevenue = points[0].grossRevenue;
  const latestMonthlyRevenue = points[points.length - 1].grossRevenue;
  const deltaDollars = latestMonthlyRevenue - startMonthlyRevenue;
  const deltaPercent =
    startMonthlyRevenue > 0
      ? Math.round((deltaDollars / startMonthlyRevenue) * 1000) / 10
      : 0;

  const direction: StoreRevenueTrendDirection =
    deltaPercent > 0.4 ? 'up' : deltaPercent < -0.4 ? 'down' : 'flat';

  let peakPoint = points[0];
  let minRevenue = points[0].grossRevenue;
  for (const pt of points) {
    if (pt.grossRevenue > peakPoint.grossRevenue) {
      peakPoint = pt;
    }
    if (pt.grossRevenue < minRevenue) {
      minRevenue = pt.grossRevenue;
    }
  }

  return {
    locationId: params.locationId,
    points,
    trailingSixMonthTotal,
    averageMonthlyRevenue,
    startMonthlyRevenue,
    latestMonthlyRevenue,
    deltaDollars,
    deltaPercent,
    direction,
    peakMonthLabel: peakPoint.fullPeriodLabel,
    peakMonthRevenue: peakPoint.grossRevenue,
    minMonthRevenue: minRevenue,
    hasRevenue: trailingSixMonthTotal > 0,
  };
}

/**
 * Formats compact dollar amounts for high-density table sparklines (e.g. "$148.2k", "$18.5k", "$950").
 */
export function formatCompactTrailingUsd(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  if (safe >= 1_000_000) {
    return `$${(safe / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (safe >= 1_000) {
    return `$${(safe / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `$${safe.toLocaleString('en-US')}`;
}
