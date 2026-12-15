/**
 * Traffic volumes (AADT) near a site from FHWA HPMS, served keyless by USDOT:
 *   https://geo.dot.gov/server/rest/services/Hosted/HPMS_FULL_{STATE}_{YEAR}/FeatureServer/0
 *
 * Each state's newest submission is found from the service catalog (cached 24h), then
 * counted road segments within a quarter mile are pulled with their geometry so the
 * distance from the site to each road is measured, not assumed. Results cached 30 days.
 */

import type { TrafficCountData, TrafficRoadSegment } from '../../shared/types/trafficCounts.ts';

const HPMS_HOST = 'https://geo.dot.gov/server/rest/services/Hosted';
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
const RESULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RESULT_CACHE_MAX = 5_000;
const TIMEOUT_MS = 9_000;
const QUARTER_MILE_FT = 1_320;
const NEAR_FT = 500;
const FEET_PER_DEGREE_LAT = 364_000;

export class TrafficCountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TrafficCountError';
  }
}

const FUNCTIONAL_CLASS_LABELS: Record<number, string> = {
  1: 'Interstate',
  2: 'Freeway or expressway',
  3: 'Principal arterial',
  4: 'Minor arterial',
  5: 'Major collector',
  6: 'Minor collector',
  7: 'Local road',
};

export function functionalClassLabel(code: number | null): string {
  return code !== null && FUNCTIONAL_CLASS_LABELS[code] ? FUNCTIONAL_CLASS_LABELS[code] : 'Road';
}

let catalogCache: { byState: Map<string, { service: string; year: number }>; expiresAt: number } | null = null;
const resultCache = new Map<string, { value: TrafficCountData; expiresAt: number }>();

export function clearTrafficCountCaches(): void {
  catalogCache = null;
  resultCache.clear();
}

/**
 * Newest HPMS_FULL service per state from the catalog JSON. Exported for tests.
 * Service names vary in case (HPMS_FULL_TX_2025, HPMS_Full_CA_2019).
 */
export function parseHpmsCatalog(json: unknown): Map<string, { service: string; year: number }> {
  const out = new Map<string, { service: string; year: number }>();
  const services = (json as { services?: Array<{ name?: string; type?: string }> })?.services ?? [];
  for (const svc of services) {
    const name = String(svc?.name ?? '');
    const m = /^Hosted\/(HPMS_FULL_([A-Z]{2})_(\d{4}))$/i.exec(name);
    if (!m || (svc.type && svc.type !== 'FeatureServer')) continue;
    const state = m[2].toUpperCase();
    const year = Number(m[3]);
    const prev = out.get(state);
    if (!prev || year > prev.year) out.set(state, { service: m[1], year });
  }
  return out;
}

/** Shortest distance in feet from a point to a polyline given as [lng, lat] paths. Exported for tests. */
export function distanceToPolylineFeet(lat: number, lng: number, paths: number[][][]): number {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const toXY = (p: number[]): [number, number] => [
    (p[0] - lng) * FEET_PER_DEGREE_LAT * cosLat,
    (p[1] - lat) * FEET_PER_DEGREE_LAT,
  ];
  let best = Number.POSITIVE_INFINITY;
  for (const path of paths) {
    if (!Array.isArray(path) || path.length === 0) continue;
    if (path.length === 1) {
      const [x, y] = toXY(path[0]);
      best = Math.min(best, Math.hypot(x, y));
      continue;
    }
    for (let i = 0; i < path.length - 1; i += 1) {
      const [x1, y1] = toXY(path[i]);
      const [x2, y2] = toXY(path[i + 1]);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / len2)) : 0;
      best = Math.min(best, Math.hypot(x1 + t * dx, y1 + t * dy));
    }
  }
  return best;
}

interface HpmsFeature {
  attributes?: Record<string, unknown>;
  geometry?: { paths?: number[][][] };
}

/** Builds the summary from HPMS features. Exported for tests. */
export function summarizeTrafficSegments(
  features: HpmsFeature[],
  lat: number,
  lng: number,
  stateCode: string,
  dataYear: number,
  fetchedAt: string
): TrafficCountData {
  // One road is often split into many segments with the same count: keep the closest piece.
  const byRoad = new Map<string, TrafficRoadSegment>();
  for (const f of features) {
    const a = f.attributes ?? {};
    const aadt = Number(a.aadt);
    if (!Number.isFinite(aadt) || aadt <= 0) continue;
    const paths = f.geometry?.paths;
    if (!Array.isArray(paths) || paths.length === 0) continue;
    const distanceFeet = Math.round(distanceToPolylineFeet(lat, lng, paths));
    if (!Number.isFinite(distanceFeet) || distanceFeet > QUARTER_MILE_FT) continue;
    const fClass = a.f_system !== null && Number.isFinite(Number(a.f_system)) ? Number(a.f_system) : null;
    const lanes = a.through_lanes !== null && Number.isFinite(Number(a.through_lanes)) ? Number(a.through_lanes) : null;
    const routeName = typeof a.route_name === 'string' && a.route_name.trim() ? a.route_name.trim() : null;
    const key = `${String(a.route_id ?? a.route_number ?? routeName ?? '')}:${Math.round(aadt)}`;
    const prev = byRoad.get(key);
    if (prev && prev.distanceFeet <= distanceFeet) continue;
    byRoad.set(key, {
      aadt: Math.round(aadt),
      distanceFeet,
      functionalClass: fClass,
      functionalClassLabel: functionalClassLabel(fClass),
      throughLanes: lanes,
      routeName,
    });
  }
  const segments = [...byRoad.values()];

  const byDistance = [...segments].sort((x, y) => x.distanceFeet - y.distanceFeet);
  const busiest = (maxFeet: number) =>
    segments
      .filter((s) => s.distanceFeet <= maxFeet)
      .sort((x, y) => y.aadt - x.aadt || x.distanceFeet - y.distanceFeet)[0] ?? null;

  return {
    nearestCountedRoad: byDistance[0] ?? null,
    busiestWithin500Ft: busiest(NEAR_FT),
    busiestWithinQuarterMile: busiest(QUARTER_MILE_FT),
    countedSegmentsWithinQuarterMile: segments.length,
    dataYear,
    stateCode,
    source: 'fhwa_hpms',
    fetchedAt,
  };
}

async function fetchJson(fetchImpl: typeof fetch, url: string): Promise<unknown> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const resp = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!resp.ok) throw new TrafficCountError(`USDOT HPMS service responded with HTTP ${resp.status}.`);
      const json = (await resp.json()) as { error?: unknown };
      if (json?.error) throw new TrafficCountError('USDOT HPMS service returned an error.');
      return json;
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof TrafficCountError ? lastError : new TrafficCountError('USDOT HPMS service did not respond in time.');
}

async function resolveStateService(
  stateCode: string,
  fetchImpl: typeof fetch,
  nowMs: number
): Promise<{ service: string; year: number } | null> {
  if (!catalogCache || catalogCache.expiresAt <= nowMs) {
    const json = await fetchJson(fetchImpl, `${HPMS_HOST}?f=json`);
    catalogCache = { byState: parseHpmsCatalog(json), expiresAt: nowMs + CATALOG_TTL_MS };
  }
  return catalogCache.byState.get(stateCode.toUpperCase()) ?? null;
}

/**
 * Counted roads within a quarter mile of a point. Throws TrafficCountError when USDOT
 * cannot be reached or has no HPMS service for the state; callers report the source as
 * unavailable and never estimate traffic.
 */
export async function fetchTrafficCounts(
  lat: number,
  lng: number,
  stateCode: string,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {}
): Promise<{ data: TrafficCountData; cached: boolean }> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !/^[A-Za-z]{2}$/.test(stateCode)) {
    throw new TrafficCountError('Valid coordinates and a state are required for traffic counts.');
  }
  const now = options.nowMs ?? Date.now();
  const fetchImpl = options.fetchImpl ?? fetch;
  const key = `${stateCode.toUpperCase()}:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const hit = resultCache.get(key);
  if (hit && hit.expiresAt > now) return { data: hit.value, cached: true };

  const svc = await resolveStateService(stateCode, fetchImpl, now);
  if (!svc) throw new TrafficCountError(`USDOT has no HPMS road inventory published for ${stateCode.toUpperCase()}.`);

  const params = new URLSearchParams({
    where: 'aadt > 0',
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    distance: String(QUARTER_MILE_FT),
    units: 'esriSRUnit_Foot',
    outFields: 'route_id,route_number,route_name,f_system,aadt,through_lanes,data_year',
    returnGeometry: 'true',
    outSR: '4326',
    resultRecordCount: '400',
    f: 'json',
  });
  const json = (await fetchJson(fetchImpl, `${HPMS_HOST}/${svc.service}/FeatureServer/0/query?${params.toString()}`)) as {
    features?: HpmsFeature[];
  };
  const data = summarizeTrafficSegments(
    json.features ?? [],
    lat,
    lng,
    stateCode.toUpperCase(),
    svc.year,
    new Date(now).toISOString()
  );

  if (resultCache.size >= RESULT_CACHE_MAX) {
    const oldest = resultCache.keys().next().value;
    if (oldest) resultCache.delete(oldest);
  }
  resultCache.set(key, { value: data, expiresAt: now + RESULT_TTL_MS });
  return { data, cached: false };
}
