import { normalizeBovAddressKey } from '../engines/bov-valuation-engine';

/**
 * Settle gate for the BOV calculator (Defect: interim-figure flicker).
 *
 * The canonical engine produces DIFFERENT valuation figures with live
 * enrichment attached than with benchmark-only data (e.g. Test B settles at
 * $220,000 / 4.40x with enrichment vs $217,000 / 4.35x without). While the
 * silent enrichment lookup for the current address is still in flight, the
 * benchmark-only result is PROVISIONAL and must never be rendered, synced to
 * the canonical deal context, exported, or logged as a settled run.
 *
 * Enrichment is "pending" when:
 *  - the store address is long enough to trigger the enrichment lookup
 *    (mirrors the debounced auto-enrichment effect's >= 4 char rule), AND
 *  - no enrichment matching this address has arrived yet, AND
 *  - no enrichment attempt for this exact address has completed yet
 *    (a completed-but-failed attempt settles on the labelled benchmark
 *    fallback instead of gating forever).
 */
export function isBovEnrichmentPending(args: {
  locationQuery: string;
  hasMatchedEnrichment: boolean;
  settledAddressKey: string;
}): boolean {
  const query = args.locationQuery.trim();
  if (query.length < 4) return false;
  if (args.hasMatchedEnrichment) return false;
  return args.settledAddressKey !== normalizeBovAddressKey(query);
}
