/**
 * HUD Fair Market Rents for the exact county (or New England town) a store is
 * in, with the ZIP-level Small Area FMR when HUD publishes one for that area.
 *
 * API: https://www.huduser.gov/hudapi/public/fmr/data/{entityid}
 *  - Counties: entityid = state FIPS (2) + county FIPS (3) + "99999"
 *  - New England towns (CT, ME, MA, NH, RI, VT): state + county + county subdivision (5)
 *  - Areas on Small Area FMRs return `basicdata` as an array of ZIP rows plus an
 *    "MSA level" row; everywhere else `basicdata` is a single object.
 */

const HUD_TIMEOUT_MS = 8_000;
const HUD_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const NEW_ENGLAND_STATE_FIPS = new Set(['09', '23', '25', '33', '44', '50']);

export type HudFmrAreaType = 'small_area_zip' | 'metro' | 'county' | 'town';

export interface HudFmrResult {
  entityId: string;
  areaType: HudFmrAreaType;
  areaName: string;
  zipCode: string | null;
  fiscalYear: string | null;
  efficiency: number | null;
  oneBr: number | null;
  twoBr: number | null;
  threeBr: number | null;
  fourBr: number | null;
  /** Metro or county FMR for comparison when the headline figure is a ZIP-level Small Area FMR */
  areaTwoBr: number | null;
}

export class HudFmrError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'HudFmrError';
    this.statusCode = statusCode;
  }
}

export function buildHudFmrEntityId(
  stateFips: string,
  countyFips: string,
  countySubdivisionFips?: string | null
): string | null {
  if (!/^\d{2}$/.test(stateFips) || !/^\d{3}$/.test(countyFips)) return null;
  if (NEW_ENGLAND_STATE_FIPS.has(stateFips) && countySubdivisionFips && /^\d{5}$/.test(countySubdivisionFips)) {
    return `${stateFips}${countyFips}${countySubdivisionFips}`;
  }
  return `${stateFips}${countyFips}99999`;
}

function toRent(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

type BedroomRow = Record<string, unknown>;

function rentsFrom(row: BedroomRow | undefined) {
  return {
    efficiency: toRent(row?.['Efficiency']),
    oneBr: toRent(row?.['One-Bedroom']),
    twoBr: toRent(row?.['Two-Bedroom']),
    threeBr: toRent(row?.['Three-Bedroom']),
    fourBr: toRent(row?.['Four-Bedroom']),
  };
}

/**
 * Parses a `fmr/data/{entityid}` response. Exported for tests.
 */
export function parseHudFmrResponse(
  json: unknown,
  entityId: string,
  zipCode: string | null
): HudFmrResult | null {
  const data = (json as { data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== 'object') return null;

  const metroName = String(data.metro_name ?? '').trim();
  const countyName = String(data.county_name ?? '').trim();
  const townName = String(data.town_name ?? '').trim();
  const areaNameField = String(data.area_name ?? '').trim();
  const basic = data.basicdata;
  const yearField = data.year ?? (basic && !Array.isArray(basic) ? (basic as BedroomRow).year : undefined);
  const fiscalYear = yearField !== undefined && yearField !== null && String(yearField).trim() ? String(yearField).trim() : null;
  const isMetro = String(data.metro_status ?? '') === '1' && Boolean(metroName);

  if (Array.isArray(basic)) {
    const rows = basic as BedroomRow[];
    const areaRow = rows.find((r) => String(r.zip_code ?? '').toLowerCase().includes('msa level'));
    const zipRow = zipCode ? rows.find((r) => String(r.zip_code ?? '').trim() === zipCode) : undefined;
    const headline = zipRow ?? areaRow;
    if (!headline) return null;
    const rents = rentsFrom(headline);
    if (!rents.twoBr && !rents.oneBr) return null;
    const baseName = metroName || areaNameField || countyName || 'HUD FMR area';
    return {
      entityId,
      areaType: zipRow ? 'small_area_zip' : 'metro',
      areaName: zipRow ? `ZIP ${zipCode} (${baseName})` : baseName,
      zipCode: zipRow ? zipCode : null,
      fiscalYear,
      ...rents,
      areaTwoBr: zipRow ? toRent(areaRow?.['Two-Bedroom']) : null,
    };
  }

  if (basic && typeof basic === 'object') {
    const rents = rentsFrom(basic as BedroomRow);
    if (!rents.twoBr && !rents.oneBr) return null;
    const areaType: HudFmrAreaType = townName ? 'town' : isMetro ? 'metro' : 'county';
    const areaName =
      areaType === 'town'
        ? `${townName}${countyName ? `, ${countyName}` : ''}`
        : areaType === 'metro'
          ? metroName
          : countyName || areaNameField || 'HUD FMR area';
    return { entityId, areaType, areaName, zipCode: null, fiscalYear, ...rents, areaTwoBr: null };
  }
  return null;
}

const hudCache = new Map<string, { json: unknown; expiresAt: number }>();

export function clearHudFmrCache(): void {
  hudCache.clear();
}

export async function fetchHudFairMarketRents(input: {
  stateFips: string;
  countyFips: string;
  countySubdivisionFips?: string | null;
  zipCode?: string | null;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}): Promise<HudFmrResult> {
  const apiKey = (input.apiKey ?? process.env.HUD_API_KEY ?? '').trim();
  if (!apiKey) throw new HudFmrError('HUD_API_KEY is not configured on the server.', 503);
  const entityId = buildHudFmrEntityId(input.stateFips, input.countyFips, input.countySubdivisionFips);
  if (!entityId) throw new HudFmrError('A valid state and county are required for HUD Fair Market Rents.', 400);
  const zip = input.zipCode && /^\d{5}$/.test(input.zipCode) ? input.zipCode : null;
  const now = input.nowMs ?? Date.now();

  let json: unknown;
  const hit = hudCache.get(entityId);
  if (hit && hit.expiresAt > now) {
    json = hit.json;
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HUD_TIMEOUT_MS);
    try {
      const resp = await (input.fetchImpl ?? fetch)(
        `https://www.huduser.gov/hudapi/public/fmr/data/${entityId}`,
        { headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` }, signal: controller.signal }
      );
      if (!resp.ok) {
        throw new HudFmrError(`HUD FMR API returned HTTP ${resp.status} for area ${entityId}.`, 502);
      }
      json = await resp.json();
      hudCache.set(entityId, { json, expiresAt: now + HUD_CACHE_TTL_MS });
    } catch (err) {
      if (err instanceof HudFmrError) throw err;
      throw new HudFmrError(
        err instanceof Error && err.name === 'AbortError' ? 'HUD FMR API timed out.' : 'HUD FMR API request failed.',
        502
      );
    } finally {
      clearTimeout(timer);
    }
  }

  const parsed = parseHudFmrResponse(json, entityId, zip);
  if (!parsed) throw new HudFmrError(`HUD returned no usable rents for area ${entityId}.`, 502);
  return parsed;
}
