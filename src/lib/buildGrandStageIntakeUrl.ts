import { GSE_CRM_INTAKE_URL } from '../config/grand-stage-exits';

export type GrandStageIntakeSource =
  | 'valuation'
  | 'valuation_fixes'
  | 'valuation_flags'
  | 'utility_audit'
  | 'service_guy'
  | 'deal_analyzer'
  | 'comp_card'
  | 'business_valuation';

export type GrandStageLeaseBucket = '<7' | '7-10' | '10-15' | '15+' | 'owned_re';

export interface GrandStageIntakeParams {
  source: GrandStageIntakeSource;
  address?: string | null;
  rev?: number | string | null;
  sde?: number | string | null;
  cleanbi?: number | string | null;
  lease?: string | number | null;
  dscr?: number | string | null;
  /** Optional override primarily for testing malformed or alternate intake bases. */
  baseUrl?: string;
}

export interface GrandStageIntakeSnapshot {
  source: GrandStageIntakeSource;
  address?: string;
  rev?: number;
  sde?: number;
  cleanbi?: string;
  lease?: GrandStageLeaseBucket;
  dscr?: number;
  savedAt: string;
}

/**
 * Strictly PII-scrubbed analytics payload:
 * Excludes address and raw rev/sde/dscr figures; emits only source, cleanbi, and lease bucket.
 */
export interface GrandStageAnalyticsPayload {
  source: GrandStageIntakeSource;
  cleanbi?: string;
  lease?: GrandStageLeaseBucket;
}

export const GRAND_STAGE_INTAKE_BASE_URL: string = GSE_CRM_INTAKE_URL;
export const GRAND_STAGE_INTAKE_STORAGE_KEY = 'wbh_gse_intake_context_v1';

const VALID_SOURCES = new Set<GrandStageIntakeSource>([
  'valuation',
  'valuation_fixes',
  'valuation_flags',
  'utility_audit',
  'service_guy',
  'deal_analyzer',
  'comp_card',
  'business_valuation',
]);

const MAX_ADDRESS_LEN = 160;
const CLEANBI_GRADE_REGEX = /^[ABCDF][+-]?$/i;

function parseFiniteNumber(value: number | string | null | undefined): number | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const cleaned = trimmed.replace(/[$,x%\s,]/gi, '');
  if (!cleaned) return undefined;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function sanitizePositiveInt(value: number | string | null | undefined): number | undefined {
  const num = parseFiniteNumber(value);
  if (num === undefined || num <= 0) return undefined;
  return Math.round(num);
}

function sanitizeDscr(value: number | string | null | undefined): number | undefined {
  const num = parseFiniteNumber(value);
  if (num === undefined || num <= 0 || num > 25) return undefined;
  return Number(num.toFixed(2));
}

function sanitizeAddress(value: string | null | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const collapsed = value.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!collapsed) return undefined;
  return collapsed.slice(0, MAX_ADDRESS_LEN);
}

/**
 * Normalizes a CLEANBI score (0–100) or grade ('A'–'F') into a clean query/analytics token.
 */
export function normalizeCleanbiValue(value: number | string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (CLEANBI_GRADE_REGEX.test(trimmed)) {
      return trimmed.toUpperCase();
    }
  }
  const numeric = parseFiniteNumber(value);
  if (numeric === undefined || numeric < 0 || numeric > 100) return undefined;
  return String(Math.round(numeric));
}

/**
 * Normalizes lease bands (e.g. 'under_7', '5_9', '10_plus', '<7', numeric years, 'owned_re')
 * into canonical buckets ('<7' | '7-10' | '10-15' | '15+' | 'owned_re').
 */
export function normalizeLeaseBucket(
  value: string | number | null | undefined
): GrandStageLeaseBucket | undefined {
  if (value === null || value === undefined) return undefined;

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return undefined;
    if (value < 7) return '<7';
    if (value <= 10) return '7-10';
    if (value < 15) return '10-15';
    return '15+';
  }

  const raw = value.trim().toLowerCase();
  if (!raw) return undefined;

  if (raw === 'owned_re' || raw === 'owned' || raw.includes('real estate') || raw.includes('re included')) {
    return 'owned_re';
  }
  if (
    raw === '<7' ||
    raw === 'under_7' ||
    raw === 'under_5' ||
    raw === '<5' ||
    raw.startsWith('<7') ||
    raw.includes('under 7')
  ) {
    return '<7';
  }
  if (raw === '7-10' || raw === '7_10' || raw === '5_9' || raw === '5-9') {
    return '7-10';
  }
  if (raw === '10-15' || raw === '10_15' || raw === '10_plus' || raw === '10+') {
    return '10-15';
  }
  if (raw === '15+' || raw === '15_plus' || raw === '15-plus' || raw.includes('15+')) {
    return '15+';
  }

  const numericMatch = raw.match(/^(\d+(?:\.\d+)?)/);
  if (numericMatch) {
    const yrs = Number(numericMatch[1]);
    if (Number.isFinite(yrs) && yrs >= 0) {
      if (yrs < 7) return '<7';
      if (yrs <= 10) return '7-10';
      if (yrs < 15) return '10-15';
      return '15+';
    }
  }

  return undefined;
}

function sanitizeSource(source: GrandStageIntakeSource): GrandStageIntakeSource {
  return VALID_SOURCES.has(source) ? source : 'valuation';
}

function parseSafeBaseUrl(baseUrl?: string): URL {
  if (typeof baseUrl === 'string' && baseUrl.trim()) {
    try {
      const parsed = new URL(baseUrl.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed;
      }
    } catch {
      // Fall back to canonical official Grand Stage Exits intake URL
    }
  }
  return new URL(GRAND_STAGE_INTAKE_BASE_URL);
}

/**
 * Builds the Grand Stage Exits seller intake URL with sanitized, optional context parameters.
 * Preserves existing query parameters on the official base URL (e.g. `b=Nick Kremers`)
 * and strips undefined/null/empty/NaN/invalid values without ever throwing.
 */
export function buildGrandStageIntakeUrl(params: GrandStageIntakeParams): string {
  const url = parseSafeBaseUrl(params?.baseUrl);
  const safeSource = sanitizeSource(params.source);
  url.searchParams.set('source', safeSource);

  const address = sanitizeAddress(params.address);
  if (address) url.searchParams.set('address', address);

  const rev = sanitizePositiveInt(params.rev);
  if (rev !== undefined) url.searchParams.set('rev', String(rev));

  const sde = sanitizePositiveInt(params.sde);
  if (sde !== undefined) url.searchParams.set('sde', String(sde));

  const cleanbi = normalizeCleanbiValue(params.cleanbi);
  if (cleanbi !== undefined) url.searchParams.set('cleanbi', cleanbi);

  const lease = normalizeLeaseBucket(params.lease);
  if (lease !== undefined) url.searchParams.set('lease', lease);

  const dscr = sanitizeDscr(params.dscr);
  if (dscr !== undefined) url.searchParams.set('dscr', dscr.toFixed(2));

  return url.toString();
}

/**
 * Builds a lightweight sanitized context snapshot suitable for sessionStorage hydration
 * if an external redirect strips query parameters.
 */
export function createGrandStageIntakeSnapshot(
  params: GrandStageIntakeParams
): GrandStageIntakeSnapshot {
  const snapshot: GrandStageIntakeSnapshot = {
    source: sanitizeSource(params.source),
    savedAt: new Date().toISOString(),
  };

  const address = sanitizeAddress(params.address);
  if (address) snapshot.address = address;

  const rev = sanitizePositiveInt(params.rev);
  if (rev !== undefined) snapshot.rev = rev;

  const sde = sanitizePositiveInt(params.sde);
  if (sde !== undefined) snapshot.sde = sde;

  const cleanbi = normalizeCleanbiValue(params.cleanbi);
  if (cleanbi !== undefined) snapshot.cleanbi = cleanbi;

  const lease = normalizeLeaseBucket(params.lease);
  if (lease !== undefined) snapshot.lease = lease;

  const dscr = sanitizeDscr(params.dscr);
  if (dscr !== undefined) snapshot.dscr = dscr;

  return snapshot;
}

/**
 * Persists a lightweight, non-blocking context snapshot to sessionStorage on click.
 */
export function saveGrandStageIntakeSnapshot(params: GrandStageIntakeParams): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const snapshot = createGrandStageIntakeSnapshot(params);
    window.sessionStorage.setItem(GRAND_STAGE_INTAKE_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads a previously persisted Grand Stage Exits intake context snapshot from sessionStorage.
 */
export function readGrandStageIntakeSnapshot(): GrandStageIntakeSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(GRAND_STAGE_INTAKE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GrandStageIntakeSnapshot> | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.source !== 'string') {
      return null;
    }
    if (!VALID_SOURCES.has(parsed.source as GrandStageIntakeSource)) {
      return null;
    }
    return {
      source: parsed.source as GrandStageIntakeSource,
      ...(typeof parsed.address === 'string' && parsed.address.trim()
        ? { address: parsed.address.trim() }
        : {}),
      ...(typeof parsed.rev === 'number' && Number.isFinite(parsed.rev) && parsed.rev > 0
        ? { rev: Math.round(parsed.rev) }
        : {}),
      ...(typeof parsed.sde === 'number' && Number.isFinite(parsed.sde) && parsed.sde > 0
        ? { sde: Math.round(parsed.sde) }
        : {}),
      ...(typeof parsed.cleanbi === 'string' && parsed.cleanbi.trim()
        ? { cleanbi: parsed.cleanbi.trim() }
        : {}),
      ...(parsed.lease ? { lease: normalizeLeaseBucket(parsed.lease) } : {}),
      ...(typeof parsed.dscr === 'number' && Number.isFinite(parsed.dscr) && parsed.dscr > 0
        ? { dscr: Number(parsed.dscr.toFixed(2)) }
        : {}),
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Builds a strictly PII-scrubbed client-side analytics payload.
 * Excludes `address` and raw `rev`/`sde`/`dscr` values — sends ONLY `source`, `cleanbi`, and `lease` bucket.
 */
export function buildGrandStageAnalyticsPayload(
  params: GrandStageIntakeParams
): GrandStageAnalyticsPayload {
  const payload: GrandStageAnalyticsPayload = {
    source: sanitizeSource(params.source),
  };

  const cleanbi = normalizeCleanbiValue(params.cleanbi);
  if (cleanbi !== undefined) {
    payload.cleanbi = cleanbi;
  }

  const lease = normalizeLeaseBucket(params.lease);
  if (lease !== undefined) {
    payload.lease = lease;
  }

  return payload;
}

/**
 * Resolves exact context-aware secondary link copy by source and deal state.
 * Uses confidential/review framing exclusively (never salesy brokerage copy).
 */
export function resolveGrandStageIntakeCopy(params: GrandStageIntakeParams): string {
  const source = sanitizeSource(params.source);
  const leaseBucket = normalizeLeaseBucket(params.lease);
  const dscr = sanitizeDscr(params.dscr);

  switch (source) {
    case 'valuation': {
      const hasRiskFlag = leaseBucket === '<7' || (dscr !== undefined && dscr < 1.25);
      if (hasRiskFlag) {
        return 'Lease/DSCR may shrink buyer pool — review exit options confidentially →';
      }
      return 'Want a confidential market check with Grand Stage Exits? →';
    }
    case 'valuation_fixes':
      return 'Sell as-is or fix first? Get a confidential take from Grand Stage Exits →';
    case 'valuation_flags':
      return 'Not sure how buyers will discount these flags? Review confidentially →';
    case 'utility_audit':
      return 'Thinking about an exit in the next 6–18 months? Quiet market check →';
    case 'service_guy':
      return 'Time to retool or exit? Quietly check store value →';
    case 'deal_analyzer':
      return 'Looking for SBA-ready deals instead? Check off-market inventory →';
    case 'comp_card':
      return 'Own a store like this? Confidential valuation check →';
    case 'business_valuation':
      return 'Want a confidential broker valuation of your business with Grand Stage Exits? →';
    default:
      return 'Want a confidential market check with Grand Stage Exits? →';
  }
}

/**
 * Determines whether the Deal Analyzer should show the quiet off-market inventory handoff
 * (only on failed SBA DSCR < 1.25 or CLEANBI grade C / below / score < 70).
 */
export function shouldShowDealAnalyzerIntake(input: {
  dscr?: number | null;
  cleanbi?: number | string | null;
}): boolean {
  const dscr = sanitizeDscr(input.dscr);
  if (dscr !== undefined && dscr < 1.25) {
    return true;
  }
  const cleanbi = normalizeCleanbiValue(input.cleanbi);
  if (!cleanbi) return false;
  if (/^[CDF]/i.test(cleanbi)) return true;
  const numericScore = Number(cleanbi);
  return Number.isFinite(numericScore) && numericScore < 70;
}

/**
 * Determines whether Service Guy AI should show the quiet retool-or-exit check
 * (only when multiple aging units are flagged or repair cost crosses a high threshold).
 */
export function shouldShowServiceGuyIntake(input: {
  repairCostUsd?: number | null;
  repairToFmvPercent?: number | null;
  verdict?: 'repair' | 'borderline' | 'replace' | string | null;
  agingUnitCount?: number | null;
}): boolean {
  const agingUnits =
    typeof input.agingUnitCount === 'number' && Number.isFinite(input.agingUnitCount)
      ? input.agingUnitCount
      : 0;
  if (agingUnits >= 2) return true;

  const repairCost =
    typeof input.repairCostUsd === 'number' && Number.isFinite(input.repairCostUsd)
      ? input.repairCostUsd
      : 0;
  if (repairCost >= 2_500) return true;

  const fmvPct =
    typeof input.repairToFmvPercent === 'number' && Number.isFinite(input.repairToFmvPercent)
      ? input.repairToFmvPercent
      : 0;
  if (fmvPct >= 50) return true;

  return input.verdict === 'replace' && repairCost >= 1_500;
}
