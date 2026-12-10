/**
 * Dynamic Platform Telemetry & Dataset Aggregator.
 *
 * Replaces static hardcoded counters ("35,000+ Mapped Stores · 75 Audits Run") with:
 *  1. Deterministic aggregation computed directly from our 50-state `STATE_DATA`,
 *     25-metro `METRO_MARKET_GUIDES`, and `DETAILED_ERROR_CODES` datasets.
 *  2. Live Firestore `public_metrics/cleanbi_reports` hydration via client listener
 *     and server-cached `GET /api/analytics/public-telemetry` endpoint, with clean
 *     offline fallback formatting.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  formatAuditsLabel,
  getDatasetTelemetry,
  type DatasetTelemetry,
} from './dataset-telemetry.ts';

export { formatAuditsLabel, getDatasetTelemetry, type DatasetTelemetry };

export interface PlatformTelemetrySnapshot extends DatasetTelemetry {
  auditsRunCount: number | null;
  auditsRunFormatted: string;
  telemetrySource: 'firestore_live' | 'api_cached' | 'dataset_baseline';
}

/**
 * React hook hydrating live Firestore audit counts + server telemetry cache alongside
 * exact computed dataset counts (mapped stores, states, metros, error codes).
 */
export function usePlatformTelemetry(
  liveFirestoreAuditCount?: number | null
): PlatformTelemetrySnapshot {
  const dataset = useMemo(() => getDatasetTelemetry(), []);
  const [apiAuditsCount, setApiAuditsCount] = useState<number | null>(null);
  const [apiSource, setApiSource] = useState<'api_cached' | 'dataset_baseline'>('dataset_baseline');

  useEffect(() => {
    // Skip redundant fetch if live Firestore client listener already delivered a positive count
    if (typeof liveFirestoreAuditCount === 'number' && liveFirestoreAuditCount > 0) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    fetch('/api/analytics/public-telemetry', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { ok?: boolean; auditsRunCount?: number | null; source?: string } | null) => {
        if (cancelled || !payload?.ok) return;
        if (
          typeof payload.auditsRunCount === 'number' &&
          Number.isFinite(payload.auditsRunCount) &&
          payload.auditsRunCount > 0
        ) {
          setApiAuditsCount(Math.round(payload.auditsRunCount));
          setApiSource('api_cached');
        }
      })
      .catch(() => {
        // Offline or unreachable — cleanly retain dataset baseline formatting
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [liveFirestoreAuditCount]);

  return useMemo(() => {
    const hasLiveFirestore =
      typeof liveFirestoreAuditCount === 'number' &&
      Number.isFinite(liveFirestoreAuditCount) &&
      liveFirestoreAuditCount > 0;

    const resolvedAudits = hasLiveFirestore ? Math.round(liveFirestoreAuditCount) : apiAuditsCount;
    const telemetrySource: PlatformTelemetrySnapshot['telemetrySource'] = hasLiveFirestore
      ? 'firestore_live'
      : resolvedAudits !== null
        ? apiSource
        : 'dataset_baseline';

    return {
      ...dataset,
      auditsRunCount: resolvedAudits,
      auditsRunFormatted: formatAuditsLabel(resolvedAudits, dataset.statesCoveredCount),
      telemetrySource,
    };
  }, [dataset, liveFirestoreAuditCount, apiAuditsCount, apiSource]);
}
