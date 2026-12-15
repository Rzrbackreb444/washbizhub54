/**
 * Trade-area demographics: 1-mile and 3-mile rings around a storefront, built
 * from U.S. Census ACS 5-Year block-group estimates.
 *
 * Method (the standard "block-group centroid" ring method used by commercial
 * site-selection tools):
 *  1. TIGERweb returns every block group intersecting the outer ring, with its
 *     official internal point (INTPTLAT/INTPTLON) and land area.
 *  2. A block group belongs to a ring when its internal point is within the
 *     ring radius (great-circle distance).
 *  3. Counts (population, households, renters, housing units...) are summed.
 *     Median household income is re-derived from the summed B19001 income
 *     distribution by linear interpolation inside the median bracket, the way
 *     the Census Bureau derives medians from grouped data. Medians cannot be
 *     added, so median gross rent is reported as a renter-weighted average of
 *     block-group medians and labeled that way.
 *  4. Margins of error for summed counts use the Census-recommended
 *     approximation sqrt(sum of squared MOEs).
 *
 * Every figure carries the ACS release it came from. Nothing is estimated when
 * a source is down: the function throws and callers fall back to "unavailable".
 */

import type { TradeAreaDemographics, TradeAreaRing } from '../../shared/types/tradeArea.ts';

export type { TradeAreaDemographics, TradeAreaRing };

const ACS_CANDIDATE_YEARS = [2026, 2025, 2024, 2023] as const;
const ACS_YEAR_PROBE_TTL_MS = 12 * 60 * 60 * 1000;
const COUNTY_TABLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const COUNTY_TABLE_CACHE_MAX = 60;
const RING_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RING_CACHE_MAX = 2_000;
const TIGERWEB_TIMEOUT_MS = 9_000;
const ACS_TIMEOUT_MS = 15_000;
const EARTH_RADIUS_MILES = 3958.7613;
const SQ_METERS_PER_SQ_MILE = 2_589_988.110336;

export const TRADE_AREA_RING_MILES = [1, 3] as const;

/** Upper bound of each B19001 household income bracket (002..017). The last is open-ended. */
const INCOME_BRACKETS: Array<{ variable: string; lower: number; upper: number | null }> = [
  { variable: 'B19001_002E', lower: 0, upper: 10_000 },
  { variable: 'B19001_003E', lower: 10_000, upper: 15_000 },
  { variable: 'B19001_004E', lower: 15_000, upper: 20_000 },
  { variable: 'B19001_005E', lower: 20_000, upper: 25_000 },
  { variable: 'B19001_006E', lower: 25_000, upper: 30_000 },
  { variable: 'B19001_007E', lower: 30_000, upper: 35_000 },
  { variable: 'B19001_008E', lower: 35_000, upper: 40_000 },
  { variable: 'B19001_009E', lower: 40_000, upper: 45_000 },
  { variable: 'B19001_010E', lower: 45_000, upper: 50_000 },
  { variable: 'B19001_011E', lower: 50_000, upper: 60_000 },
  { variable: 'B19001_012E', lower: 60_000, upper: 75_000 },
  { variable: 'B19001_013E', lower: 75_000, upper: 100_000 },
  { variable: 'B19001_014E', lower: 100_000, upper: 125_000 },
  { variable: 'B19001_015E', lower: 125_000, upper: 150_000 },
  { variable: 'B19001_016E', lower: 150_000, upper: 200_000 },
  { variable: 'B19001_017E', lower: 200_000, upper: null },
];

/** ACS variables pulled for every block group (8 tables, 33 variables). */
export const TRADE_AREA_ACS_VARIABLES = [
  'B01003_001E', // total population
  'B01003_001M',
  'B25003_001E', // occupied housing units (= households)
  'B25003_002E', // owner occupied
  'B25003_003E', // renter occupied
  'B25003_003M',
  'B25008_001E', // population in occupied housing units
  ...INCOME_BRACKETS.map((b) => b.variable),
  'B19001_001E',
  'B19013_001E', // median household income (subject block group only)
  'B25024_001E', // housing units (units in structure total)
  'B25024_006E', // 5 to 9 units
  'B25024_007E', // 10 to 19
  'B25024_008E', // 20 to 49
  'B25024_009E', // 50 or more
  'B25044_009E', // renter households
  'B25044_010E', // renter households with no vehicle available
  'B25064_001E', // median gross rent
] as const;

type AcsVariable = (typeof TRADE_AREA_ACS_VARIABLES)[number];
export type BlockGroupValues = Partial<Record<AcsVariable, number | null>>;

export interface BlockGroupPoint {
  geoid: string; // 12-digit state+county+tract+block group
  lat: number;
  lng: number;
  landAreaSqMeters: number;
}

export class TradeAreaError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'TradeAreaError';
    this.statusCode = statusCode;
  }
}

export interface TradeAreaOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  nowMs?: number;
  ringsMiles?: readonly number[];
  /** Exact containing block group from the Census Geocoder, when the caller already has it */
  subjectBlockGroupGeoid?: string | null;
}

// ------------------------------------------------------------------
// Pure helpers (exported for tests)
// ------------------------------------------------------------------

export function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Median from grouped household income counts, linear interpolation inside the
 * bracket that holds the 50th percentile. Returns null when there are no households.
 */
export function interpolateMedianIncome(bracketCounts: number[]): { median: number | null; topCoded: boolean } {
  const counts = INCOME_BRACKETS.map((_, i) => Math.max(0, bracketCounts[i] ?? 0));
  const total = counts.reduce((s, c) => s + c, 0);
  if (total <= 0) return { median: null, topCoded: false };
  const half = total / 2;
  let cumulative = 0;
  for (let i = 0; i < INCOME_BRACKETS.length; i += 1) {
    const count = counts[i];
    if (cumulative + count >= half && count > 0) {
      const bracket = INCOME_BRACKETS[i];
      if (bracket.upper === null) {
        return { median: bracket.lower, topCoded: true };
      }
      const fraction = (half - cumulative) / count;
      return {
        median: Math.round(bracket.lower + fraction * (bracket.upper - bracket.lower)),
        topCoded: false,
      };
    }
    cumulative += count;
  }
  return { median: null, topCoded: false };
}

function pct(numerator: number, denominator: number): number | null {
  if (!(denominator > 0)) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

/**
 * Aggregates block-group values into one ring. Exported for tests.
 */
export function aggregateRing(
  radiusMiles: number,
  members: Array<{ point: BlockGroupPoint; values: BlockGroupValues }>
): TradeAreaRing {
  const sum = (v: AcsVariable) =>
    members.reduce((s, m) => s + Math.max(0, Number(m.values[v] ?? 0) || 0), 0);
  const moe = (v: AcsVariable): number | null => {
    const squares = members.map((m) => m.values[v]).filter((x): x is number => typeof x === 'number' && x >= 0);
    if (squares.length === 0) return null;
    return Math.round(Math.sqrt(squares.reduce((s, x) => s + x * x, 0)));
  };

  const population = sum('B01003_001E');
  const households = sum('B25003_001E');
  const renterHouseholds = sum('B25003_003E');
  const ownerHouseholds = sum('B25003_002E');
  const popInHouseholds = sum('B25008_001E');
  const housingUnits = sum('B25024_001E');
  const multifamily = sum('B25024_006E') + sum('B25024_007E') + sum('B25024_008E') + sum('B25024_009E');
  const renterVehicleBase = sum('B25044_009E');
  const renterNoVehicle = sum('B25044_010E');
  const { median, topCoded } = interpolateMedianIncome(
    INCOME_BRACKETS.map((b) => sum(b.variable as AcsVariable))
  );

  let rentNumerator = 0;
  let rentDenominator = 0;
  for (const m of members) {
    const rent = m.values.B25064_001E;
    const renters = Math.max(0, Number(m.values.B25003_003E ?? 0) || 0);
    if (typeof rent === 'number' && rent > 0 && renters > 0) {
      rentNumerator += rent * renters;
      rentDenominator += renters;
    }
  }

  const landAreaSqMi =
    Math.round((members.reduce((s, m) => s + Math.max(0, m.point.landAreaSqMeters), 0) / SQ_METERS_PER_SQ_MILE) * 100) /
    100;

  return {
    radiusMiles,
    blockGroupCount: members.length,
    population,
    populationMoe: moe('B01003_001M'),
    households,
    renterHouseholds,
    renterHouseholdsMoe: moe('B25003_003M'),
    ownerHouseholds,
    renterOccupiedPct: pct(renterHouseholds, households),
    medianHouseholdIncome: median,
    medianHouseholdIncomeIsTopCoded: topCoded,
    avgHouseholdSize: households > 0 ? Math.round((popInHouseholds / households) * 100) / 100 : null,
    housingUnits,
    multifamily5PlusPct: pct(multifamily, housingUnits),
    renterNoVehiclePct: pct(renterNoVehicle, renterVehicleBase),
    renterWeightedMedianGrossRent: rentDenominator > 0 ? Math.round(rentNumerator / rentDenominator) : null,
    landAreaSqMi,
    populationPerSqMi: landAreaSqMi > 0 ? Math.round(population / landAreaSqMi) : null,
  };
}

/**
 * Parses one ACS API value. Negative values are ACS annotation sentinels
 * (e.g. -666666666 = not computable) and become null.
 */
export function parseAcsNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Parses an ACS block-group response (header row + data rows) into values keyed by 12-digit GEOID.
 */
export function parseAcsBlockGroupTable(rows: unknown): Map<string, BlockGroupValues> {
  const out = new Map<string, BlockGroupValues>();
  if (!Array.isArray(rows) || rows.length < 2 || !Array.isArray(rows[0])) return out;
  const header = (rows[0] as unknown[]).map(String);
  const idx = (name: string) => header.indexOf(name);
  const iState = idx('state');
  const iCounty = idx('county');
  const iTract = idx('tract');
  const iBg = idx('block group');
  if (iState < 0 || iCounty < 0 || iTract < 0 || iBg < 0) return out;
  for (const raw of rows.slice(1)) {
    if (!Array.isArray(raw)) continue;
    const geoid = `${raw[iState]}${raw[iCounty]}${raw[iTract]}${raw[iBg]}`;
    if (!/^\d{12}$/.test(geoid)) continue;
    const values: BlockGroupValues = {};
    for (const v of TRADE_AREA_ACS_VARIABLES) {
      const i = idx(v);
      if (i >= 0) values[v] = parseAcsNumber(raw[i]);
    }
    out.set(geoid, values);
  }
  return out;
}

// ------------------------------------------------------------------
// Network layer
// ------------------------------------------------------------------

async function fetchJsonWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  timeoutMs: number,
  label: string
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!resp.ok) throw new TradeAreaError(`${label} responded with HTTP ${resp.status}.`, 502);
    return await resp.json();
  } catch (err) {
    if (err instanceof TradeAreaError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new TradeAreaError(`${label} timed out.`, 504);
    }
    throw new TradeAreaError(`${label} request failed.`, 502);
  } finally {
    clearTimeout(timer);
  }
}

let latestAcsYear: { year: number; checkedAt: number } | null = null;

export function resetTradeAreaCaches(): void {
  latestAcsYear = null;
  countyTables.clear();
  ringCache.clear();
}

/**
 * Finds the newest published ACS 5-Year release by probing the keyless
 * variable-metadata endpoint (404 until the Census Bureau publishes a year).
 */
export async function resolveLatestAcs5Year(fetchImpl: typeof fetch = fetch, nowMs = Date.now()): Promise<number> {
  if (latestAcsYear && nowMs - latestAcsYear.checkedAt < ACS_YEAR_PROBE_TTL_MS) {
    return latestAcsYear.year;
  }
  for (const year of ACS_CANDIDATE_YEARS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6_000);
    try {
      const resp = await fetchImpl(
        `https://api.census.gov/data/${year}/acs/acs5/variables/B01003_001E.json`,
        { headers: { Accept: 'application/json' }, signal: controller.signal }
      );
      if (resp.ok) {
        latestAcsYear = { year, checkedAt: nowMs };
        return year;
      }
    } catch {
      // try the next year
    } finally {
      clearTimeout(timer);
    }
  }
  // Probe failed entirely (network): use the newest release known to exist when this was written
  return 2024;
}

/**
 * Block groups whose geometry touches a circle of `radiusMiles` around the point.
 */
export async function fetchBlockGroupsNear(
  lat: number,
  lng: number,
  radiusMiles: number,
  fetchImpl: typeof fetch = fetch
): Promise<BlockGroupPoint[]> {
  const params = new URLSearchParams({
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    distance: String(radiusMiles),
    units: 'esriSRUnit_StatuteMile',
    outFields: 'GEOID,INTPTLAT,INTPTLON,AREALAND',
    returnGeometry: 'false',
    f: 'json',
  });
  // Layer 10 = Census Block Groups in the ACS 2024 TIGERweb service (2020-census block groups,
  // the geography every ACS release from 2020 through 2029 is published on).
  const json = (await fetchJsonWithTimeout(
    fetchImpl,
    `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_ACS2024/MapServer/10/query?${params.toString()}`,
    TIGERWEB_TIMEOUT_MS,
    'Census TIGERweb block group service'
  )) as { features?: Array<{ attributes?: Record<string, unknown> }>; error?: unknown };

  if (json?.error) throw new TradeAreaError('Census TIGERweb returned an error.', 502);
  const points: BlockGroupPoint[] = [];
  for (const f of json?.features ?? []) {
    const a = f.attributes ?? {};
    const geoid = String(a.GEOID ?? '').trim();
    const pLat = Number(a.INTPTLAT);
    const pLng = Number(a.INTPTLON);
    if (!/^\d{12}$/.test(geoid) || !Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;
    points.push({ geoid, lat: pLat, lng: pLng, landAreaSqMeters: Math.max(0, Number(a.AREALAND) || 0) });
  }
  return points;
}

const countyTables = new Map<string, { table: Map<string, BlockGroupValues>; expiresAt: number }>();

async function fetchCountyBlockGroupTable(
  year: number,
  stateFips: string,
  countyFips: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  nowMs: number
): Promise<Map<string, BlockGroupValues>> {
  const cacheKey = `${year}:${stateFips}${countyFips}`;
  const hit = countyTables.get(cacheKey);
  if (hit && hit.expiresAt > nowMs) return hit.table;

  const params = new URLSearchParams({ get: TRADE_AREA_ACS_VARIABLES.join(','), for: 'block group:*' });
  params.append('in', `state:${stateFips}`);
  params.append('in', `county:${countyFips}`);
  params.append('in', 'tract:*');
  params.append('key', apiKey);
  const rows = await fetchJsonWithTimeout(
    fetchImpl,
    `https://api.census.gov/data/${year}/acs/acs5?${params.toString()}`,
    ACS_TIMEOUT_MS,
    'U.S. Census ACS API'
  );
  const table = parseAcsBlockGroupTable(rows);
  if (table.size === 0) {
    throw new TradeAreaError(`ACS ${year} returned no block groups for county ${stateFips}${countyFips}.`, 502);
  }
  if (countyTables.size >= COUNTY_TABLE_CACHE_MAX) {
    const oldest = countyTables.keys().next().value;
    if (oldest) countyTables.delete(oldest);
  }
  countyTables.set(cacheKey, { table, expiresAt: nowMs + COUNTY_TABLE_TTL_MS });
  return table;
}

const ringCache = new Map<string, { value: TradeAreaDemographics; expiresAt: number }>();

/**
 * 1-mile and 3-mile trade-area demographics around a point.
 */
export async function fetchTradeAreaDemographics(
  lat: number,
  lng: number,
  options: TradeAreaOptions = {}
): Promise<TradeAreaDemographics> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new TradeAreaError('Valid coordinates are required for trade-area demographics.', 400);
  }
  const apiKey = (options.apiKey ?? process.env.CENSUS_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new TradeAreaError('CENSUS_API_KEY is not configured on the server.', 503);
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const nowMs = options.nowMs ?? Date.now();
  const rings = [...(options.ringsMiles ?? TRADE_AREA_RING_MILES)].sort((a, b) => a - b);
  const outer = rings[rings.length - 1];

  const cacheKey = `${lat.toFixed(5)},${lng.toFixed(5)}:${rings.join('-')}`;
  const cached = ringCache.get(cacheKey);
  if (cached && cached.expiresAt > nowMs) return cached.value;

  const [year, blockGroups] = await Promise.all([
    resolveLatestAcs5Year(fetchImpl, nowMs),
    fetchBlockGroupsNear(lat, lng, outer, fetchImpl),
  ]);
  if (blockGroups.length === 0) {
    throw new TradeAreaError('No Census block groups found near these coordinates (is the address in the U.S.?).', 404);
  }

  const withDistance = blockGroups.map((p) => ({ point: p, miles: haversineMiles(lat, lng, p.lat, p.lng) }));
  const counties = Array.from(new Set(blockGroups.map((p) => p.geoid.slice(0, 5)))).sort();
  const tables = await Promise.all(
    counties.map((c) => fetchCountyBlockGroupTable(year, c.slice(0, 2), c.slice(2, 5), apiKey, fetchImpl, nowMs))
  );
  const valuesByGeoid = new Map<string, BlockGroupValues>();
  for (const table of tables) for (const [g, v] of table) valuesByGeoid.set(g, v);

  const ringResults: TradeAreaRing[] = rings.map((radius) =>
    aggregateRing(
      radius,
      withDistance
        .filter((d) => d.miles <= radius && valuesByGeoid.has(d.point.geoid))
        .map((d) => ({ point: d.point, values: valuesByGeoid.get(d.point.geoid) as BlockGroupValues }))
    )
  );

  // The block group the storefront sits in: exact when the caller passes the Census Geocoder result,
  // otherwise the block group with the nearest internal point (a close proxy).
  const nearest = withDistance.slice().sort((a, b) => a.miles - b.miles)[0];
  const subjectGeoid =
    options.subjectBlockGroupGeoid && valuesByGeoid.has(options.subjectBlockGroupGeoid)
      ? options.subjectBlockGroupGeoid
      : (nearest?.point.geoid ?? null);
  const subjectValues = subjectGeoid ? valuesByGeoid.get(subjectGeoid) : undefined;

  const result: TradeAreaDemographics = {
    source: 'census_acs_block_groups',
    acsYear: year,
    vintageLabel: `ACS ${year - 4}-${year} 5-Year`,
    method:
      'Census block groups whose official internal point falls inside each ring; counts summed, median income interpolated from the summed income distribution (B19001).',
    center: { lat, lng },
    rings: ringResults,
    subjectBlockGroupGeoid: subjectGeoid,
    subjectBlockGroupMedianIncome:
      typeof subjectValues?.B19013_001E === 'number' ? subjectValues.B19013_001E : null,
    countyFips: counties,
    fetchedAt: new Date(nowMs).toISOString(),
  };

  if (ringResults[0] && ringResults[ringResults.length - 1].population <= 0) {
    throw new TradeAreaError('ACS returned no population inside the trade area.', 422);
  }

  if (ringCache.size >= RING_CACHE_MAX) {
    const oldest = ringCache.keys().next().value;
    if (oldest) ringCache.delete(oldest);
  }
  ringCache.set(cacheKey, { value: result, expiresAt: nowMs + RING_CACHE_TTL_MS });
  return result;
}

/** Convenience: the ring for a given radius, or null. */
export function ringFor(tradeArea: TradeAreaDemographics | null | undefined, radiusMiles: number): TradeAreaRing | null {
  return tradeArea?.rings.find((r) => r.radiusMiles === radiusMiles) ?? null;
}
