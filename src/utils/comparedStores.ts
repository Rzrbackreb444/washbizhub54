import type { FreeGradeResult } from '../engines/cleanbi-free-grade';
import type { DealSimulatorProInput } from '../engines/deal-simulator-pro';
import type { CleanbiLiveLookupResponse } from '../types/cleanbi-live';
import type { LatLngPoint } from '../lib/google-maps';

export const MAX_COMPARED_STORES = 4;

export interface ComparedStoreRecord {
  id: string;
  normalizedKey: string;
  address: string;
  storeName?: string | null;
  isPrimarySubject: boolean;
  analyzedAt: number;
  coordinates: LatLngPoint | null;
  /** null when no live CLEANBI lookup has graded this store — never defaulted */
  cleanbiScore: number | null;
  cleanbiGrade: string | null;
  renterDensityPercent: number | null;
  medianHouseholdIncome: number | null;
  /** null when no live competitor scan has run for this store */
  competitorsWithin1_5Miles: number | null;
  googleRating: number | null;
  googleReviewCount: number | null;
  /** Live EIA commercial electricity rate in cents/kWh (e.g. 12.4 -> $0.124/kWh) */
  electricRateCentsKwh: number | null;
  /** Live EIA commercial natural gas rate in $/Mcf */
  gasRateDollarsMcf: number | null;
  utilityStateCode: string | null;
  /** Estimated monthly water + utility benchmark ($) */
  monthlyUtilityBenchmark: number | null;
  /** Implied valuation band ($) — low/high are null unless a canonical BOV band is bound */
  valuationLow: number | null;
  valuationMid: number;
  valuationHigh: number | null;
  /** Optional Deal Simulator Pro underwriting financials for side-by-side deal comparison */
  askingPrice?: number | null;
  monthlyGrossRevenue?: number | null;
  annualSde?: number | null;
  sbaDscr?: number | null;
  cashOnCashRoi?: number | null;
  rentToRevenuePercent?: number | null;
  simProSnapshot?: Partial<DealSimulatorProInput> | null;
  gradeResultSnapshot?: FreeGradeResult | null;
  liveLookupSnapshot?: CleanbiLiveLookupResponse | null;
}

export interface ComparedStoreUpsertInput {
  address: string;
  storeName?: string | null;
  isPrimarySubject?: boolean;
  coordinates?: LatLngPoint | null;
  cleanbiScore: number | null;
  cleanbiGrade: string | null;
  renterDensityPercent: number | null;
  medianHouseholdIncome: number | null;
  competitorsWithin1_5Miles: number | null;
  googleRating?: number | null;
  googleReviewCount?: number | null;
  electricRateCentsKwh?: number | null;
  gasRateDollarsMcf?: number | null;
  utilityStateCode?: string | null;
  monthlyUtilityBenchmark?: number | null;
  valuationLow: number | null;
  valuationMid: number;
  valuationHigh: number | null;
  askingPrice?: number | null;
  monthlyGrossRevenue?: number | null;
  annualSde?: number | null;
  sbaDscr?: number | null;
  cashOnCashRoi?: number | null;
  rentToRevenuePercent?: number | null;
  simProSnapshot?: Partial<DealSimulatorProInput> | null;
  gradeResultSnapshot?: FreeGradeResult | null;
  liveLookupSnapshot?: CleanbiLiveLookupResponse | null;
  analyzedAt?: number;
}

export type ComparisonMetricKey =
  | 'cleanbiScore'
  | 'renterDensityPercent'
  | 'medianHouseholdIncome'
  | 'competitorsWithin1_5Miles'
  | 'googleRating'
  | 'electricRateCentsKwh'
  | 'gasRateDollarsMcf'
  | 'monthlyUtilityBenchmark'
  | 'valuationMid'
  | 'askingPrice'
  | 'monthlyGrossRevenue'
  | 'annualSde'
  | 'sbaDscr'
  | 'cashOnCashRoi'
  | 'rentToRevenuePercent';

export interface ComparisonMetricWinner {
  winnerIds: string[];
  bestValue: number | null;
}

export interface OverallComparisonWinner {
  winnerStoreId: string | null;
  winCount: number;
  totalScoredMetrics: number;
  isTie: boolean;
}

export function normalizeStoreAddressKey(address: string): string {
  return address
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeFinite(value: number | null | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function safeNullableFinite(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Estimates a baseline monthly water + utility benchmark when a live water-bill audit
 * hasn't been entered yet, scaled realistically by EIA tariff and CLEANBI score.
 */
export function estimateMonthlyUtilityBenchmark(params: {
  cleanbiScore: number;
  electricRateCentsKwh?: number | null;
  gasRateDollarsMcf?: number | null;
  explicitMonthlyUtilities?: number | null;
}): number {
  if (
    typeof params.explicitMonthlyUtilities === 'number' &&
    Number.isFinite(params.explicitMonthlyUtilities) &&
    params.explicitMonthlyUtilities > 0
  ) {
    return Math.round(params.explicitMonthlyUtilities);
  }
  const baseMonthlyRevenue = 18_500 + Math.max(0, Math.min(100, params.cleanbiScore) - 55) * 280;
  const elecFactor =
    typeof params.electricRateCentsKwh === 'number' && params.electricRateCentsKwh > 0
      ? Math.max(0.8, Math.min(1.45, params.electricRateCentsKwh / 12.8))
      : 1;
  const gasFactor =
    typeof params.gasRateDollarsMcf === 'number' && params.gasRateDollarsMcf > 0
      ? Math.max(0.85, Math.min(1.35, params.gasRateDollarsMcf / 10.2))
      : 1;
  // Standard laundromat combined utility-to-revenue benchmark ~20.5%
  const blendedFactor = elecFactor * 0.55 + gasFactor * 0.45;
  return Math.round(baseMonthlyRevenue * 0.205 * blendedFactor);
}

/**
 * Appends or updates an analyzed property in the session comparison list.
 *
 * Invariants:
 * - Deduplicates by normalized address key.
 * - Caps total stored properties at `MAX_COMPARED_STORES` (4).
 * - Always keeps the primary subject store anchored at index 0.
 * - When `incoming.isPrimarySubject` is true on a brand-new subject search,
 *   marks the new record as primary and ensures only one record is primary.
 */
export function upsertComparedStore(
  currentStores: readonly ComparedStoreRecord[],
  incoming: ComparedStoreUpsertInput,
  maxStores: number = MAX_COMPARED_STORES
): ComparedStoreRecord[] {
  const trimmedAddress = incoming.address.trim();
  const normalizedKey = normalizeStoreAddressKey(trimmedAddress);
  if (!normalizedKey) {
    return [...currentStores];
  }

  const now = incoming.analyzedAt ?? Date.now();
  const existingIdx = currentStores.findIndex((s) => s.normalizedKey === normalizedKey);
  const existing = existingIdx >= 0 ? currentStores[existingIdx] : null;

  const isPrimary =
    incoming.isPrimarySubject === true ||
    (currentStores.length === 0 && incoming.isPrimarySubject !== false) ||
    Boolean(existing?.isPrimarySubject && incoming.isPrimarySubject !== false);

  const nextRecord: ComparedStoreRecord = {
    id: existing?.id ?? `cmp-${normalizedKey.slice(0, 32).replace(/\s+/g, '-')}-${now}`,
    normalizedKey,
    address: trimmedAddress,
    storeName: incoming.storeName ?? existing?.storeName ?? null,
    isPrimarySubject: isPrimary,
    analyzedAt: now,
    coordinates: incoming.coordinates ?? existing?.coordinates ?? null,
    cleanbiScore:
      typeof incoming.cleanbiScore === 'number' && Number.isFinite(incoming.cleanbiScore)
        ? Math.max(0, Math.min(100, Math.round(incoming.cleanbiScore)))
        : existing?.cleanbiScore ?? null,
    cleanbiGrade: incoming.cleanbiGrade?.trim()
      ? incoming.cleanbiGrade.trim()
      : existing?.cleanbiGrade ?? null,
    renterDensityPercent:
      typeof incoming.renterDensityPercent === 'number' &&
      Number.isFinite(incoming.renterDensityPercent)
        ? Math.max(0, Math.min(100, Math.round(incoming.renterDensityPercent)))
        : existing?.renterDensityPercent ?? null,
    medianHouseholdIncome:
      typeof incoming.medianHouseholdIncome === 'number' &&
      Number.isFinite(incoming.medianHouseholdIncome)
        ? Math.max(0, Math.round(incoming.medianHouseholdIncome))
        : existing?.medianHouseholdIncome ?? null,
    competitorsWithin1_5Miles:
      typeof incoming.competitorsWithin1_5Miles === 'number' && Number.isFinite(incoming.competitorsWithin1_5Miles)
        ? Math.max(0, Math.round(incoming.competitorsWithin1_5Miles))
        : null,
    googleRating:
      incoming.googleRating !== undefined
        ? safeNullableFinite(incoming.googleRating)
        : existing?.googleRating ?? null,
    googleReviewCount:
      incoming.googleReviewCount !== undefined
        ? safeNullableFinite(incoming.googleReviewCount)
        : existing?.googleReviewCount ?? null,
    electricRateCentsKwh:
      incoming.electricRateCentsKwh !== undefined
        ? safeNullableFinite(incoming.electricRateCentsKwh)
        : existing?.electricRateCentsKwh ?? null,
    gasRateDollarsMcf:
      incoming.gasRateDollarsMcf !== undefined
        ? safeNullableFinite(incoming.gasRateDollarsMcf)
        : existing?.gasRateDollarsMcf ?? null,
    utilityStateCode:
      incoming.utilityStateCode !== undefined
        ? incoming.utilityStateCode
        : existing?.utilityStateCode ?? null,
    monthlyUtilityBenchmark:
      incoming.monthlyUtilityBenchmark !== undefined
        ? safeNullableFinite(incoming.monthlyUtilityBenchmark)
        : existing?.monthlyUtilityBenchmark ??
          estimateMonthlyUtilityBenchmark({
            cleanbiScore: incoming.cleanbiScore ?? 0,
            electricRateCentsKwh: incoming.electricRateCentsKwh ?? existing?.electricRateCentsKwh,
            gasRateDollarsMcf: incoming.gasRateDollarsMcf ?? existing?.gasRateDollarsMcf,
          }),
    valuationLow:
      typeof incoming.valuationLow === 'number' && Number.isFinite(incoming.valuationLow)
        ? Math.max(0, Math.round(incoming.valuationLow))
        : existing?.valuationLow ?? null,
    valuationMid: Math.max(0, Math.round(safeFinite(incoming.valuationMid, 0))),
    valuationHigh:
      typeof incoming.valuationHigh === 'number' && Number.isFinite(incoming.valuationHigh)
        ? Math.max(0, Math.round(incoming.valuationHigh))
        : existing?.valuationHigh ?? null,
    askingPrice:
      incoming.askingPrice !== undefined
        ? safeNullableFinite(incoming.askingPrice)
        : existing?.askingPrice ?? null,
    monthlyGrossRevenue:
      incoming.monthlyGrossRevenue !== undefined
        ? safeNullableFinite(incoming.monthlyGrossRevenue)
        : existing?.monthlyGrossRevenue ?? null,
    annualSde:
      incoming.annualSde !== undefined
        ? safeNullableFinite(incoming.annualSde)
        : existing?.annualSde ?? null,
    sbaDscr:
      incoming.sbaDscr !== undefined
        ? safeNullableFinite(incoming.sbaDscr)
        : existing?.sbaDscr ?? null,
    cashOnCashRoi:
      incoming.cashOnCashRoi !== undefined
        ? safeNullableFinite(incoming.cashOnCashRoi)
        : existing?.cashOnCashRoi ?? null,
    rentToRevenuePercent:
      incoming.rentToRevenuePercent !== undefined
        ? safeNullableFinite(incoming.rentToRevenuePercent)
        : existing?.rentToRevenuePercent ?? null,
    simProSnapshot:
      incoming.simProSnapshot !== undefined
        ? incoming.simProSnapshot
        : existing?.simProSnapshot ?? null,
    gradeResultSnapshot:
      incoming.gradeResultSnapshot !== undefined
        ? incoming.gradeResultSnapshot
        : existing?.gradeResultSnapshot ?? null,
    liveLookupSnapshot:
      incoming.liveLookupSnapshot !== undefined
        ? incoming.liveLookupSnapshot
        : existing?.liveLookupSnapshot ?? null,
  };

  let nextList: ComparedStoreRecord[];
  if (existingIdx >= 0) {
    nextList = currentStores.map((item, idx) => {
      if (idx === existingIdx) return nextRecord;
      return isPrimary ? { ...item, isPrimarySubject: false } : item;
    });
  } else {
    const updatedExisting = isPrimary
      ? currentStores.map((item) => ({ ...item, isPrimarySubject: false }))
      : [...currentStores];
    nextList = isPrimary ? [nextRecord, ...updatedExisting] : [...updatedExisting, nextRecord];
  }

  // Ensure primary subject is always at index 0
  const primary = nextList.find((item) => item.isPrimarySubject) ?? nextList[0];
  const competitors = nextList.filter((item) => item.normalizedKey !== primary.normalizedKey);

  // Cap at maxStores: keep primary at index 0 + most recently analyzed (maxStores - 1) competitors
  const cappedCompetitors =
    competitors.length > maxStores - 1
      ? competitors.slice(competitors.length - (maxStores - 1))
      : competitors;

  return [{ ...primary, isPrimarySubject: true }, ...cappedCompetitors];
}

/**
 * Patches async intelligence (EIA rates, Census tract demographics, valuation bands, or utility benchmark)
 * onto an existing compared store matching `address`.
 */
export function updateComparedStoreMetrics(
  currentStores: readonly ComparedStoreRecord[],
  address: string,
  patch: Partial<
    Pick<
      ComparedStoreRecord,
      | 'renterDensityPercent'
      | 'medianHouseholdIncome'
      | 'electricRateCentsKwh'
      | 'gasRateDollarsMcf'
      | 'utilityStateCode'
      | 'monthlyUtilityBenchmark'
      | 'valuationLow'
      | 'valuationMid'
      | 'valuationHigh'
      | 'googleRating'
      | 'googleReviewCount'
      | 'competitorsWithin1_5Miles'
    >
  >
): ComparedStoreRecord[] {
  const key = normalizeStoreAddressKey(address);
  if (!key) return [...currentStores];
  let changed = false;

  const updated = currentStores.map((store) => {
    if (store.normalizedKey !== key) return store;
    changed = true;
    return {
      ...store,
      renterDensityPercent:
        typeof patch.renterDensityPercent === 'number' && Number.isFinite(patch.renterDensityPercent)
          ? Math.max(0, Math.min(100, Math.round(patch.renterDensityPercent)))
          : store.renterDensityPercent,
      medianHouseholdIncome:
        typeof patch.medianHouseholdIncome === 'number' && Number.isFinite(patch.medianHouseholdIncome)
          ? Math.max(0, Math.round(patch.medianHouseholdIncome))
          : store.medianHouseholdIncome,
      electricRateCentsKwh:
        patch.electricRateCentsKwh !== undefined
          ? safeNullableFinite(patch.electricRateCentsKwh)
          : store.electricRateCentsKwh,
      gasRateDollarsMcf:
        patch.gasRateDollarsMcf !== undefined
          ? safeNullableFinite(patch.gasRateDollarsMcf)
          : store.gasRateDollarsMcf,
      utilityStateCode:
        patch.utilityStateCode !== undefined ? patch.utilityStateCode : store.utilityStateCode,
      monthlyUtilityBenchmark:
        patch.monthlyUtilityBenchmark !== undefined
          ? safeNullableFinite(patch.monthlyUtilityBenchmark)
          : store.monthlyUtilityBenchmark,
      valuationLow:
        patch.valuationLow !== undefined
          ? typeof patch.valuationLow === 'number' && Number.isFinite(patch.valuationLow)
            ? Math.max(0, Math.round(patch.valuationLow))
            : null
          : store.valuationLow,
      valuationMid:
        typeof patch.valuationMid === 'number' && Number.isFinite(patch.valuationMid)
          ? Math.max(0, Math.round(patch.valuationMid))
          : store.valuationMid,
      valuationHigh:
        patch.valuationHigh !== undefined
          ? typeof patch.valuationHigh === 'number' && Number.isFinite(patch.valuationHigh)
            ? Math.max(0, Math.round(patch.valuationHigh))
            : null
          : store.valuationHigh,
      googleRating:
        patch.googleRating !== undefined ? safeNullableFinite(patch.googleRating) : store.googleRating,
      googleReviewCount:
        patch.googleReviewCount !== undefined
          ? safeNullableFinite(patch.googleReviewCount)
          : store.googleReviewCount,
      competitorsWithin1_5Miles:
        typeof patch.competitorsWithin1_5Miles === 'number' &&
        Number.isFinite(patch.competitorsWithin1_5Miles)
          ? Math.max(0, Math.round(patch.competitorsWithin1_5Miles))
          : store.competitorsWithin1_5Miles,
    };
  });

  return changed ? updated : [...currentStores];
}

/**
 * Determines which store(s) win each comparison row.
 * Higher is better for CLEANBI score, renter density, median income, Google rating, and valuation mid.
 * Lower is better for rival count, commercial electric/gas rates, and monthly utility benchmark.
 */
export function computeComparisonWinners(
  stores: readonly ComparedStoreRecord[]
): Record<ComparisonMetricKey, ComparisonMetricWinner> {
  const directions: Record<ComparisonMetricKey, 'max' | 'min'> = {
    cleanbiScore: 'max',
    renterDensityPercent: 'max',
    medianHouseholdIncome: 'max',
    competitorsWithin1_5Miles: 'min',
    googleRating: 'max',
    electricRateCentsKwh: 'min',
    gasRateDollarsMcf: 'min',
    monthlyUtilityBenchmark: 'min',
    valuationMid: 'max',
    askingPrice: 'min',
    monthlyGrossRevenue: 'max',
    annualSde: 'max',
    sbaDscr: 'max',
    cashOnCashRoi: 'max',
    rentToRevenuePercent: 'min',
  };

  const result = {} as Record<ComparisonMetricKey, ComparisonMetricWinner>;

  (Object.keys(directions) as ComparisonMetricKey[]).forEach((metric) => {
    const dir = directions[metric];
    const valid = stores
      .map((store) => ({ id: store.id, value: store[metric] }))
      .filter(
        (entry): entry is { id: string; value: number } =>
          typeof entry.value === 'number' && Number.isFinite(entry.value)
      );

    if (valid.length < 2) {
      result[metric] = {
        winnerIds: valid.length === 1 ? [valid[0].id] : [],
        bestValue: valid.length === 1 ? valid[0].value : null,
      };
      return;
    }

    const bestValue =
      dir === 'max'
        ? Math.max(...valid.map((v) => v.value))
        : Math.min(...valid.map((v) => v.value));

    const winnerIds = valid.filter((v) => v.value === bestValue).map((v) => v.id);
    // Avoid highlighting every column as a winner if all stores are completely tied
    const distinctValues = new Set(valid.map((v) => v.value));
    result[metric] = {
      winnerIds: distinctValues.size > 1 ? winnerIds : [],
      bestValue,
    };
  });

  return result;
}

/**
 * Tallies distinct metric wins across all compared stores to highlight the overall leader
 * when at least 2 stores are stacked side by side.
 */
export function computeOverallComparisonWinner(
  stores: readonly ComparedStoreRecord[],
  winners: Record<ComparisonMetricKey, ComparisonMetricWinner>
): OverallComparisonWinner {
  if (stores.length < 2) {
    return {
      winnerStoreId: null,
      winCount: 0,
      totalScoredMetrics: 0,
      isTie: false,
    };
  }

  const counts = new Map<string, number>();
  stores.forEach((s) => counts.set(s.id, 0));

  let totalScoredMetrics = 0;
  (Object.keys(winners) as ComparisonMetricKey[]).forEach((metric) => {
    const entry = winners[metric];
    if (!entry || entry.winnerIds.length === 0) return;
    // Only count metrics where at least 2 stores had valid values
    const validCount = stores.filter((s) => {
      const val = s[metric];
      return typeof val === 'number' && Number.isFinite(val);
    }).length;
    if (validCount < 2) return;

    totalScoredMetrics += 1;
    entry.winnerIds.forEach((id) => {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    });
  });

  if (totalScoredMetrics === 0) {
    return {
      winnerStoreId: null,
      winCount: 0,
      totalScoredMetrics: 0,
      isTie: false,
    };
  }

  let bestScore = -1;
  let leaders: string[] = [];
  counts.forEach((score, id) => {
    if (score > bestScore) {
      bestScore = score;
      leaders = [id];
    } else if (score === bestScore) {
      leaders.push(id);
    }
  });

  if (bestScore <= 0) {
    return {
      winnerStoreId: null,
      winCount: 0,
      totalScoredMetrics,
      isTie: false,
    };
  }

  return {
    winnerStoreId: leaders.length === 1 ? leaders[0] : null,
    winCount: bestScore,
    totalScoredMetrics,
    isTie: leaders.length > 1,
  };
}
