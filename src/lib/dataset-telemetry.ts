/**
 * Pure server-safe Dataset Telemetry Aggregator (zero React/DOM dependencies).
 *
 * Deterministically aggregates our verified U.S. laundromat dataset across all 50 states,
 * 25 metro benchmarks, and live equipment diagnostic error code catalog.
 */

import { STATE_DATA } from '../data/state-laundromat-data.ts';
import { METRO_MARKET_GUIDES } from '../config/metro-markets.ts';
import { DETAILED_ERROR_CODES } from '../data/error-codes.ts';

export interface DatasetTelemetry {
  mappedStoresCount: number;
  mappedStoresFormatted: string;
  statesCoveredCount: number;
  metrosBenchmarkedCount: number;
  diagnosticCodesCount: number;
  diagnosticCodesFormatted: string;
}

function parseNumericCounter(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

let cachedDatasetTelemetry: DatasetTelemetry | null = null;

export function getDatasetTelemetry(): DatasetTelemetry {
  if (cachedDatasetTelemetry) return cachedDatasetTelemetry;

  const states = Object.values(STATE_DATA);
  const mappedStoresCount = states.reduce(
    (sum, state) => sum + parseNumericCounter(state.laundromatCount),
    0
  );
  const statesCoveredCount = states.length;
  const metrosBenchmarkedCount = METRO_MARKET_GUIDES.length;
  const diagnosticCodesCount = DETAILED_ERROR_CODES.length;

  cachedDatasetTelemetry = {
    mappedStoresCount,
    mappedStoresFormatted: `${mappedStoresCount.toLocaleString()}+`,
    statesCoveredCount,
    metrosBenchmarkedCount,
    diagnosticCodesCount,
    diagnosticCodesFormatted: `${diagnosticCodesCount.toLocaleString()} Verified`,
  };
  return cachedDatasetTelemetry;
}

export function formatAuditsLabel(
  auditsRunCount: number | null,
  statesCoveredCount: number
): string {
  if (typeof auditsRunCount === 'number' && Number.isFinite(auditsRunCount) && auditsRunCount > 0) {
    return `${Math.round(auditsRunCount).toLocaleString()} Audits Run`;
  }
  return `${statesCoveredCount} U.S. States Indexed`;
}
