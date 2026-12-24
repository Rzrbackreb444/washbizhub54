import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { BrokerInquiryBovSnapshot } from '../../shared/schemas/brokerInquiry';
import {
  createBlankBovInputForAddress,
  isExampleBovInput,
  sanitizeBovValuationInput,
  type BovValuationInput,
  type BovValuationResult,
} from '../engines/bov-valuation-engine';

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
export const PARTIAL_BOV_SNAPSHOT_DISCLOSURE =
  'ASSUMED: This snapshot was built from partial seller inputs. Any figure not entered or confirmed by the seller uses ASSUMED / unconfirmed defaults and must be verified before it is quoted.';

/** True only when the seller actually entered a financial figure (gross and/or SDE). */
export function hasSellerEnteredBovFinancials(
  input: Pick<BovValuationInput, 'annualGrossRevenue' | 'sellerReportedSde'> | null | undefined
): boolean {
  if (!input) return false;
  return (
    (Number.isFinite(input.annualGrossRevenue) && input.annualGrossRevenue > 0) ||
    (Number.isFinite(input.sellerReportedSde) && input.sellerReportedSde > 0)
  );
}

/**
 * Builds the sell-page BOV input from a BLANK base — never from
 * DEFAULT_BOV_VALUATION_INPUT (the Dallas example: 2100 Ross Ave, $384k/$138k,
 * 52 machines, every *Confirmed flag true). A genuinely synced, non-example BOV
 * session is layered over the blank base; an example session is ignored so its
 * invented figures and confirmed flags can never attach to a real seller.
 * The result is run through sanitizeBovValuationInput, which also strips any
 * leaked Dallas/Fort Smith example fields riding along on a real address.
 */
export function buildSellPageBovInput(args: {
  syncedBov?: Partial<BovValuationInput> | null;
  storeLocation: string;
  annualGross: number;
  annualCashFlow: number;
  propertyType: 'leased_store' | 'store_plus_real_estate';
}): BovValuationInput {
  // A synced session carrying the Dallas/Fort Smith example signature on a real
  // address (utilities + payroll + owner hours + 200G mix all matching the sample
  // store) is leaked example data: drop it entirely rather than let its rent,
  // NOI, or machine count survive sanitization onto this seller.
  const looksLikeLeakedExample = (v: Partial<BovValuationInput> | null | undefined): boolean =>
    Boolean(v) &&
    ((v?.annualUtilities === 76_800 &&
      v?.attendantPayrollAnnual === 42_000 &&
      v?.ownerWeeklyHours === 10 &&
      v?.highSpeed200GMixPct === 45) ||
      (v?.annualUtilities === 69_000 &&
        v?.attendantPayrollAnnual === 28_800 &&
        v?.ownerWeeklyHours === 8 &&
        v?.highSpeed200GMixPct === 55));
  const synced =
    args.syncedBov && !isExampleBovInput(args.syncedBov) && !looksLikeLeakedExample(args.syncedBov)
      ? args.syncedBov
      : null;
  const location =
    args.storeLocation.trim() || (typeof synced?.locationQuery === 'string' ? synced.locationQuery : '');
  const dealStructure =
    args.propertyType === 'store_plus_real_estate' ? 'business_and_real_estate' : 'business_only';
  const blank = createBlankBovInputForAddress(location, { dealStructure });
  const merged: BovValuationInput = {
    ...blank,
    ...(synced ?? {}),
    isExample: false,
    exampleLabel: undefined,
    locationQuery: location,
    annualGrossRevenue: args.annualGross,
    sellerReportedSde: args.annualCashFlow,
    dealStructure,
  };
  return sanitizeBovValuationInput(merged);
}

/**
 * Square footage for a seller_deals record: ONLY the enrichment building value
 * when a real one exists. Never fabricate sq ft from machine count
 * (the old totalMachines * 55 floored at 1,200 persisted an invented number as fact).
 */
export function resolveEnrichmentSqFt(
  enrichment: BovEnrichmentResponse | null | undefined
): number | null {
  const raw = enrichment?.signals?.buildingLease?.buildingSqFt;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null;
  return Math.min(200_000, Math.round(raw));
}

export function buildBrokerInquiryBovSnapshot(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  options?: { partialInputs?: boolean }
): NonNullable<BrokerInquiryBovSnapshot> {
  const redFlags = result.alerts
    .slice(0, 8)
    .map((a) => `${a.title}`.slice(0, 180));

  const topMoves = result.exitRoadmap
    .slice(0, 3)
    .map((m) => `#${m.priority} ${m.title} (+${fmtCompactUsd(m.estimatedEquityLift)})`.slice(0, 180));

  const snapshot: NonNullable<BrokerInquiryBovSnapshot> = {
    ...(options?.partialInputs ? { assumptionsDisclosure: PARTIAL_BOV_SNAPSHOT_DISCLOSURE } : {}),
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
