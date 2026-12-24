import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { BrokerInquiryBovSnapshot } from '../../shared/schemas/brokerInquiry';
import type { BovValuationInput, BovValuationResult } from '../engines/bov-valuation-engine';

export const BOV_ENRICHMENT_STORAGE_KEY = 'wbh_bov_enrichment_v1';

/**
 * Saves compact 10-API BOV enrichment telemetry to sessionStorage for /sell & /broker handoff.
 * Strips large base64 imagery blobs so storage stays tiny and fast.
 */
export function saveBovEnrichmentSession(enrichment: BovEnrichmentResponse): void {
  if (typeof window === 'undefined') return;
  try {
    const compact: BovEnrichmentResponse = {
      ...enrichment,
      signals: {
        ...enrichment.signals,
        rivalPressure: {
          ...enrichment.signals.rivalPressure,
          satelliteImageDataUrl: null,
          streetViewImageDataUrl: null,
        },
      },
    };
    window.sessionStorage.setItem(BOV_ENRICHMENT_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Non-blocking sessionStorage write
  }
}

export function readBovEnrichmentSession(): BovEnrichmentResponse | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(BOV_ENRICHMENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BovEnrichmentResponse;
    return parsed && typeof parsed === 'object' && parsed.signals ? parsed : null;
  } catch {
    return null;
  }
}

export function clearBovEnrichmentSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(BOV_ENRICHMENT_STORAGE_KEY);
  } catch {
    // Non-blocking sessionStorage cleanup
  }
}

function fmtCompactUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return `${sign}$${Math.round(abs)}`;
}

/**
 * Builds a strictly Firestore-safe, zero-undefined `bovSnapshot` payload carrying
 * BOV gauge numbers, SBA bankability, red flags, top pre-listing moves, and compact 10-API indices.
 */
export function buildBrokerInquiryBovSnapshot(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null
): NonNullable<BrokerInquiryBovSnapshot> {
  const redFlags = result.alerts
    .slice(0, 8)
    .map((a) => `${a.title}`.slice(0, 180));

  const topMoves = result.exitRoadmap
    .slice(0, 3)
    .map((m) => `#${m.priority} ${m.title} (+${fmtCompactUsd(m.estimatedEquityLift)})`.slice(0, 180));

  const snapshot: NonNullable<BrokerInquiryBovSnapshot> = {
    asIsLow: Math.max(0, Math.round(result.asIsLow)),
    asIsTarget: Math.max(0, Math.round(result.asIsTarget)),
    asIsHigh: Math.max(0, Math.round(result.asIsHigh)),
    exitOptimizedTarget: Math.max(0, Math.round(result.exitOptimizedTarget)),
    impliedMultiple: Number(result.impliedMultiple.toFixed(2)),
    sbaBankabilityScore: Math.round(result.sbaBankabilityScore),
    sbaBankabilityStatus: result.sbaBankabilityStatus.slice(0, 80),
    cleanbiGrade: result.cleanbiGrade.slice(0, 10),
    cleanbiScore: Math.round(result.cleanbiScore),
    leaseTermBand: input.leaseTermBand.slice(0, 32),
    redFlags,
    topMoves,
  };

  if (enrichment) {
    snapshot.verifiedSignalsSummary = enrichment.summaryBadgeText.slice(0, 260);
    snapshot.liveProvidersCount = Math.max(0, Math.min(20, enrichment.liveProvidersCount));
    snapshot.totalProvidersChecked = Math.max(0, Math.min(20, enrichment.totalProvidersChecked));
    snapshot.demandIndex = Math.round(enrichment.signals.catchment.indexScore);
    snapshot.rivalIndex = Math.round(enrichment.signals.rivalPressure.indexScore);
    snapshot.utilitySolarIndex = Math.round(enrichment.signals.utilitySolar.indexScore);
    snapshot.buildingLeaseIndex = Math.round(enrichment.signals.buildingLease.indexScore);
    snapshot.hudTwoBrFmr = enrichment.signals.catchment.hudTwoBrFmr;
    snapshot.walkScore = enrichment.signals.catchment.walkScore;
    snapshot.electricCentsKwh = enrichment.signals.utilitySolar.electricCentsPerKwh;
    snapshot.solarOffsetAnnualUsd = enrichment.signals.utilitySolar.solarOffsetAnnualUsd;
    snapshot.buildingSqFt = enrichment.signals.buildingLease.buildingSqFt;
    snapshot.benchmarkRentPerSqFt = enrichment.signals.buildingLease.benchmarkRentPerSqFtAnnual;
    snapshot.perplexityRentRange = enrichment.signals.buildingLease.perplexityRentRange
      ? enrichment.signals.buildingLease.perplexityRentRange.slice(0, 140)
      : null;
  }

  return snapshot;
}
