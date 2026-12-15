import type { FreeGradeResult } from '../engines/cleanbi-free-grade';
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
  cleanbiScore: number;
  cleanbiGrade: string;
  renterDensityPercent: number;
  medianHouseholdIncome: number;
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
  /** Implied valuation band ($) */
  valuationLow: number;
  valuationMid: number;
  valuationHigh: number;
  gradeResultSnapshot?: FreeGradeResult | null;
  liveLookupSnapshot?: CleanbiLiveLookupResponse | null;
}

export interface ComparedStoreUpsertInput {
  address: string;
  storeName?: string | null;
  isPrimarySubject?: boolean;
  coordinates?: LatLngPoint | null;
  cleanbiScore: number;
  cleanbiGrade: string;
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  competitorsWithin1_5Miles: number | null;
  googleRating?: number | null;
  googleReviewCount?: number | null;
  electricRateCentsKwh?: number | null;
  gasRateDollarsMcf?: number | null;
  utilityStateCode?: string | null;
  monthlyUtilityBenchmark?: number | null;
  valuationLow: number;
  valuationMid: number;
  valuationHigh: number;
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
  | 'valuationMid';

export interface ComparisonMetricWinner {
  winnerIds: string[];
  bestValue: number | null;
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
    cleanbiScore: Math.max(0, Math.min(100, Math.round(safeFinite(incoming.cleanbiScore, 0)))),
    cleanbiGrade: (incoming.cleanbiGrade || existing?.cleanbiGrade || 'B').trim(),
    renterDensityPercent: Math.max(
      0,
      Math.min(100, Math.round(safeFinite(incoming.renterDensityPercent, 0)))
    ),
    medianHouseholdIncome: Math.max(0, Math.round(safeFinite(incoming.medianHouseholdIncome, 0))),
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
            cleanbiScore: incoming.cleanbiScore,
            electricRateCentsKwh: incoming.electricRateCentsKwh ?? existing?.electricRateCentsKwh,
            gasRateDollarsMcf: incoming.gasRateDollarsMcf ?? existing?.gasRateDollarsMcf,
          }),
    valuationLow: Math.max(0, Math.round(safeFinite(incoming.valuationLow, 0))),
    valuationMid: Math.max(0, Math.round(safeFinite(incoming.valuationMid, 0))),
    valuationHigh: Math.max(0, Math.round(safeFinite(incoming.valuationHigh, 0))),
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
        typeof patch.valuationLow === 'number' && Number.isFinite(patch.valuationLow)
          ? Math.max(0, Math.round(patch.valuationLow))
          : store.valuationLow,
      valuationMid:
        typeof patch.valuationMid === 'number' && Number.isFinite(patch.valuationMid)
          ? Math.max(0, Math.round(patch.valuationMid))
          : store.valuationMid,
      valuationHigh:
        typeof patch.valuationHigh === 'number' && Number.isFinite(patch.valuationHigh)
          ? Math.max(0, Math.round(patch.valuationHigh))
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
