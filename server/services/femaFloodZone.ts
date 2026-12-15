/**
 * FEMA flood zone lookup from the National Flood Hazard Layer (NFHL).
 *
 * Service: https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer
 *   Layer 28 = Flood Hazard Zones (FLD_ZONE, ZONE_SUBTY, SFHA_TF, STATIC_BFE, DFIRM_ID)
 *   Layer 3  = FIRM Panels (FIRM_PAN, EFF_DATE)
 * Free and keyless. The service is occasionally slow, so every call has a timeout and one
 * retry, and results are cached for 30 days (FIRM panels change rarely).
 *
 * Why it matters: SBA rules (13 CFR 120.170) require flood insurance when a building,
 * machinery or equipment bought or improved with SBA loan proceeds sits in a Special
 * Flood Hazard Area. A laundromat's washers and dryers are that equipment.
 */

import type { FloodRiskLevel, FloodZoneData } from '../../shared/types/floodZone.ts';

const NFHL_BASE = 'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer';
const FLOOD_ZONE_LAYER = 28;
const FIRM_PANEL_LAYER = 3;
const NFHL_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CACHE_MAX = 5_000;

export class FloodZoneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FloodZoneError';
  }
}

const cache = new Map<string, { value: FloodZoneData; expiresAt: number }>();

export function clearFloodZoneCache(): void {
  cache.clear();
}

function cacheKey(lat: number, lng: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

type NfhlAttributes = Record<string, unknown>;

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** FEMA uses -9999 as "no value" for numeric fields. */
function cleanElevation(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= -9000) return null;
  return Number(n.toFixed(1));
}

function epochToIsoDate(value: unknown): string | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n).toISOString().slice(0, 10);
}

/**
 * Classifies a FEMA zone into a risk level. SFHA_TF from FEMA wins when present.
 * Exported for tests.
 */
export function classifyFloodZone(
  zone: string | null,
  subtype: string | null,
  sfhaFlag: string | null
): FloodRiskLevel {
  const z = (zone ?? '').toUpperCase();
  const sub = (subtype ?? '').toUpperCase();
  const sfha = (sfhaFlag ?? '').toUpperCase();

  if (!z) return 'unmapped';
  if (z.startsWith('V')) return 'coastal_high';
  if (sfha === 'T' || /^A/.test(z)) return 'high';
  if (z === 'D' || z.includes('NOT INCLUDED') || z.includes('OPEN WATER')) return 'undetermined';
  if (z === 'B' || sub.includes('0.2 PCT') || sub.includes('REDUCED FLOOD RISK DUE TO LEVEE')) return 'moderate';
  if (z === 'X' || z === 'C') return 'minimal';
  return 'undetermined';
}

const RISK_LABELS: Record<FloodRiskLevel, string> = {
  coastal_high: 'High risk, coastal (Special Flood Hazard Area with wave action)',
  high: 'High risk (Special Flood Hazard Area, 1% annual chance flood)',
  moderate: 'Moderate risk (0.2% annual chance, the "500-year" floodplain)',
  minimal: 'Minimal risk (outside the 500-year floodplain)',
  undetermined: 'Not determined by FEMA (Zone D or unstudied area)',
  unmapped: 'No digital FEMA flood map covers this point',
};

/** Exported for tests. */
export function lenderNoteForRisk(risk: FloodRiskLevel): string {
  switch (risk) {
    case 'coastal_high':
    case 'high':
      return 'Inside a Special Flood Hazard Area. SBA rules (13 CFR 120.170) require flood insurance on buildings, machinery and equipment bought or improved with SBA loan proceeds here, so price an NFIP or private flood policy for the building and the machines before you set the offer.';
    case 'moderate':
      return 'Outside the Special Flood Hazard Area, so flood insurance is not federally required, but this is the 500-year floodplain. Get a flood quote anyway; it is usually optional and worth knowing.';
    case 'minimal':
      return 'Outside the Special Flood Hazard Area. Flood insurance is not federally required. The lender will still order a Standard Flood Hazard Determination (FEMA Form 086-0-32) at closing to confirm.';
    case 'undetermined':
      return 'FEMA has not determined flood risk here. Lenders treat this case by case; ask the lender how their flood determination vendor will rate it.';
    case 'unmapped':
    default:
      return 'No digital FEMA flood map covers this point. Check the paper FIRM at the FEMA Map Service Center, and let the lender\'s flood determination settle it.';
  }
}

export function femaMapServiceCenterUrl(address: string): string {
  return `https://msc.fema.gov/portal/search?AddressQuery=${encodeURIComponent(address.trim())}`;
}

/**
 * Picks the governing polygon when a point sits on several (zone boundaries).
 * The highest-risk zone governs, matching how lenders read a determination.
 */
const RISK_ORDER: FloodRiskLevel[] = ['coastal_high', 'high', 'moderate', 'minimal', 'undetermined', 'unmapped'];

/** Builds the result from NFHL attributes. Exported for tests. */
export function buildFloodZoneData(
  zoneFeatures: NfhlAttributes[],
  panelFeatures: NfhlAttributes[],
  address: string,
  fetchedAt: string
): FloodZoneData {
  const ranked = zoneFeatures
    .map((a) => {
      const zone = cleanString(a.FLD_ZONE);
      const subtype = cleanString(a.ZONE_SUBTY);
      const sfha = cleanString(a.SFHA_TF);
      return { a, zone, subtype, sfha, risk: classifyFloodZone(zone, subtype, sfha) };
    })
    .sort((x, y) => RISK_ORDER.indexOf(x.risk) - RISK_ORDER.indexOf(y.risk));

  const top = ranked[0];
  const panel = panelFeatures[0] ?? {};
  const riskLevel: FloodRiskLevel = top ? top.risk : 'unmapped';

  return {
    floodZone: top?.zone ?? null,
    zoneSubtype: top?.subtype ?? null,
    inSpecialFloodHazardArea: top ? (top.sfha === 'T' ? true : top.sfha === 'F' ? false : null) : null,
    riskLevel,
    riskLabel: RISK_LABELS[riskLevel],
    baseFloodElevationFt: top ? cleanElevation(top.a.STATIC_BFE) : null,
    firmPanel: cleanString(panel.FIRM_PAN),
    firmEffectiveDate: epochToIsoDate(panel.EFF_DATE),
    dfirmId: cleanString(top?.a.DFIRM_ID) ?? cleanString(panel.DFIRM_ID),
    lenderNote: lenderNoteForRisk(riskLevel),
    femaMapUrl: femaMapServiceCenterUrl(address),
    source: 'fema_nfhl',
    fetchedAt,
  };
}

async function queryLayer(
  layer: number,
  lat: number,
  lng: number,
  outFields: string,
  fetchImpl: typeof fetch
): Promise<NfhlAttributes[]> {
  const params = new URLSearchParams({
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields,
    returnGeometry: 'false',
    f: 'json',
  });
  const url = `${NFHL_BASE}/${layer}/query?${params.toString()}`;

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), NFHL_TIMEOUT_MS);
    try {
      const resp = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!resp.ok) throw new FloodZoneError(`FEMA NFHL responded with HTTP ${resp.status}.`);
      const json = (await resp.json()) as { features?: Array<{ attributes?: NfhlAttributes }>; error?: unknown };
      if (json?.error) throw new FloodZoneError('FEMA NFHL returned an error.');
      return (json.features ?? []).map((f) => f.attributes ?? {});
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof FloodZoneError
    ? lastError
    : new FloodZoneError('FEMA NFHL did not respond in time.');
}

/**
 * Flood zone for a point. Throws FloodZoneError when FEMA cannot be reached; callers
 * report the source as unavailable and never guess a zone.
 */
export async function fetchFemaFloodZone(
  lat: number,
  lng: number,
  options: { address?: string; fetchImpl?: typeof fetch; nowMs?: number } = {}
): Promise<{ data: FloodZoneData; cached: boolean }> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new FloodZoneError('Valid coordinates are required for a flood zone lookup.');
  }
  const now = options.nowMs ?? Date.now();
  const key = cacheKey(lat, lng);
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return { data: hit.value, cached: true };

  const fetchImpl = options.fetchImpl ?? fetch;
  const [zones, panels] = await Promise.all([
    queryLayer(FLOOD_ZONE_LAYER, lat, lng, 'FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE,DFIRM_ID', fetchImpl),
    // The panel number is helpful but not essential; a panel failure never blocks the zone.
    queryLayer(FIRM_PANEL_LAYER, lat, lng, 'FIRM_PAN,EFF_DATE,DFIRM_ID', fetchImpl).catch(() => []),
  ]);

  const address = options.address?.trim() || `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  const data = buildFloodZoneData(zones, panels, address, new Date(now).toISOString());

  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { value: data, expiresAt: now + CACHE_TTL_MS });
  return { data, cached: false };
}
