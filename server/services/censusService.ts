import {
  censusDemographicsResultSchema,
  demographicsQuerySchema,
  type CensusDemographicsResult,
} from '../../shared/schemas/underwritingIntel.ts';
import { resolveLatestAcs5Year } from './tradeAreaDemographics.ts';

const CENSUS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const CENSUS_TIMEOUT_MS = 10_000;

interface TractCacheEntry {
  data: CensusDemographicsResult;
  expiresAt: number;
}

const tractCache = new Map<string, TractCacheEntry>();

export class CensusServiceError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'CensusServiceError';
    this.statusCode = statusCode;
  }
}

export function clearCensusDemographicsCache(): void {
  tractCache.clear();
}

interface CensusGeocoderTract {
  STATE?: string;
  COUNTY?: string;
  TRACT?: string;
  GEOID?: string;
}

interface CensusGeocoderResponse {
  result?: {
    geographies?: {
      'Census Tracts'?: CensusGeocoderTract[];
    };
  };
}

async function fetchWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  label: string
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CENSUS_TIMEOUT_MS);
  try {
    return await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new CensusServiceError(`${label} request timed out after 10 seconds.`, 504);
    }
    throw new CensusServiceError(
      `Failed to contact ${label}: ${err instanceof Error ? err.message : 'Network error'}`,
      502
    );
  } finally {
    clearTimeout(timeout);
  }
}

function parseCensusMetric(raw: string | undefined): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const parsed = Number(raw);
  // U.S. Census ACS uses negative sentinel codes (e.g. -666666666) for suppressed cells
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

export interface FetchCensusDemographicsOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}

/**
 * Resolves (lat, lng) to State/County/Tract FIPS via the U.S. Census Geocoder API,
 * then queries U.S. Census ACS 5-Year data (B25003_001E, B25003_003E, B19013_001E, B25010_001E)
 * with 7-day in-memory caching per tract. Fails loud on missing key or upstream error.
 */
export async function fetchTractDemographics(
  rawLat: unknown,
  rawLng: unknown,
  options: FetchCensusDemographicsOptions = {}
): Promise<{ data: CensusDemographicsResult; cached: boolean }> {
  const parsedCoords = demographicsQuerySchema.safeParse({
    lat: rawLat,
    lng: rawLng,
  });
  if (!parsedCoords.success) {
    throw new CensusServiceError(
      parsedCoords.error.issues[0]?.message || 'Valid lat and lng query parameters are required.',
      400
    );
  }
  const { lat, lng } = parsedCoords.data;

  const apiKey = (options.apiKey ?? process.env.CENSUS_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new CensusServiceError(
      'CENSUS_API_KEY is not configured on the server. Live U.S. Census ACS tract demographics cannot be retrieved.',
      503
    );
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.nowMs ?? Date.now();

  // Step 1: Resolve coordinates -> State/County/Tract FIPS via U.S. Census Geocoder
  const geocoderParams = new URLSearchParams({
    x: String(lng),
    y: String(lat),
    benchmark: 'Public_AR_Current',
    vintage: 'Current_Current',
    format: 'json',
  });
  const geocoderUrl = `https://geocoding.geo.census.gov/geocoder/geographies/coordinates?${geocoderParams.toString()}`;
  const geoResp = await fetchWithTimeout(geocoderUrl, fetchImpl, 'U.S. Census Geocoder API');
  if (!geoResp.ok) {
    throw new CensusServiceError(
      `U.S. Census Geocoder API responded with HTTP ${geoResp.status}.`,
      502
    );
  }

  let geoJson: CensusGeocoderResponse;
  try {
    geoJson = (await geoResp.json()) as CensusGeocoderResponse;
  } catch {
    throw new CensusServiceError('U.S. Census Geocoder API returned malformed JSON.', 502);
  }

  const tractRow = geoJson?.result?.geographies?.['Census Tracts']?.[0];
  const stateFips = tractRow?.STATE?.trim();
  const countyFips = tractRow?.COUNTY?.trim();
  const tractCode = tractRow?.TRACT?.trim();

  if (!stateFips || !countyFips || !tractCode) {
    throw new CensusServiceError(
      'No U.S. Census Tract found for the provided coordinates. Ensure the address is inside the United States.',
      404
    );
  }

  const tractFips = tractRow?.GEOID?.trim() || `${stateFips}${countyFips}${tractCode}`;

  // Step 2: Check 7-day cache keyed by tract FIPS
  const cachedEntry = tractCache.get(tractFips);
  if (cachedEntry && cachedEntry.expiresAt > now) {
    return { data: cachedEntry.data, cached: true };
  }

  // Step 3: Query the newest published U.S. Census ACS 5-Year release (falls back one year)
  const latestYear = await resolveLatestAcs5Year(fetchImpl, now);
  const acsVintages = [String(latestYear), String(latestYear - 1)];
  let acsRows: string[][] | null = null;
  let resolvedVintage = `ACS 5-Year ${latestYear}`;
  let lastStatus = 502;

  for (const year of acsVintages) {
    const acsParams = new URLSearchParams({
      get: 'B25003_001E,B25003_003E,B19013_001E,B25010_001E',
      for: `tract:${tractCode}`,
      in: `state:${stateFips} county:${countyFips}`,
      key: apiKey,
    });
    const acsUrl = `https://api.census.gov/data/${year}/acs/acs5?${acsParams.toString()}`;
    const acsResp = await fetchWithTimeout(acsUrl, fetchImpl, 'U.S. Census ACS API');
    lastStatus = acsResp.status;

    if (acsResp.status === 404 || acsResp.status === 204) {
      continue;
    }
    if (!acsResp.ok) {
      throw new CensusServiceError(
        `U.S. Census ACS API responded with HTTP ${acsResp.status}.`,
        502
      );
    }

    try {
      const parsed = (await acsResp.json()) as string[][];
      if (Array.isArray(parsed) && parsed.length >= 2) {
        acsRows = parsed;
        resolvedVintage = `ACS 5-Year ${year}`;
        break;
      }
    } catch {
      throw new CensusServiceError('U.S. Census ACS API returned malformed JSON.', 502);
    }
  }

  if (!acsRows || acsRows.length < 2) {
    throw new CensusServiceError(
      `U.S. Census ACS 5-Year data was unavailable for tract ${tractFips} (HTTP ${lastStatus}).`,
      502
    );
  }

  const headers = acsRows[0];
  const values = acsRows[1];
  const getCol = (colName: string): string | undefined => {
    const idx = headers.indexOf(colName);
    return idx >= 0 ? values[idx] : undefined;
  };

  const totalHousingUnits = parseCensusMetric(getCol('B25003_001E'));
  const renterUnits = parseCensusMetric(getCol('B25003_003E'));
  const medianHouseholdIncome = parseCensusMetric(getCol('B19013_001E'));
  const avgHouseholdSize = parseCensusMetric(getCol('B25010_001E'));

  if (
    totalHousingUnits === null ||
    renterUnits === null ||
    medianHouseholdIncome === null
  ) {
    throw new CensusServiceError(
      `U.S. Census ACS suppressed demographic metrics for tract ${tractFips} (low residential sample).`,
      422
    );
  }

  const renterOccupiedPct =
    totalHousingUnits > 0
      ? Math.min(100, Math.max(0, Math.round((renterUnits / totalHousingUnits) * 1000) / 10))
      : 0;

  const result = censusDemographicsResultSchema.parse({
    tractFips,
    renterOccupiedPct,
    medianHouseholdIncome: Math.round(medianHouseholdIncome),
    avgHouseholdSize:
      avgHouseholdSize !== null ? Math.round(avgHouseholdSize * 100) / 100 : 0,
    totalHousingUnits: Math.round(totalHousingUnits),
    vintage: resolvedVintage,
    source: 'census_acs_live',
  });

  tractCache.set(tractFips, {
    data: result,
    expiresAt: now + CENSUS_CACHE_TTL_MS,
  });

  return { data: result, cached: false };
}

export interface CensusAddressMatch {
  lat: number;
  lng: number;
  formattedAddress: string;
}

interface CensusAddressGeocoderJson {
  result?: {
    addressMatches?: Array<{
      matchedAddress?: string;
      coordinates?: { x?: number; y?: number };
    }>;
  };
}

/**
 * Fallback free U.S. Census Geocoder lookup for street addresses when Google Geocoding
 * is unavailable or restricted. Returns null gracefully on no match or network error.
 */
export async function geocodeAddressWithCensus(
  rawAddress: string,
  options: { fetchImpl?: typeof fetch } = {}
): Promise<CensusAddressMatch | null> {
  const cleaned = rawAddress.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;

  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const params = new URLSearchParams({
      address: cleaned,
      benchmark: 'Public_AR_Current',
      format: 'json',
    });
    const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${params.toString()}`;
    const resp = await fetchWithTimeout(url, fetchImpl, 'U.S. Census Address Geocoder');
    if (!resp.ok) return null;
    const json = (await resp.json()) as CensusAddressGeocoderJson;
    const first = json?.result?.addressMatches?.[0];
    const lat = first?.coordinates?.y;
    const lng = first?.coordinates?.x;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }
    return {
      lat,
      lng,
      formattedAddress: first?.matchedAddress?.trim() || cleaned,
    };
  } catch {
    return null;
  }
}
