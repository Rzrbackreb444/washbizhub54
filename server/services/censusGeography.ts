/**
 * Point-in-polygon geography lookup through the free U.S. Census Geocoder
 * (no API key). Returns the FIPS codes the rest of the data layer keys on:
 * state, county, county subdivision (New England towns use these for HUD
 * Fair Market Rents), tract and block group.
 *
 * Docs: https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html
 */

const GEOCODER_TIMEOUT_MS = 9_000;
const GEOGRAPHY_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const GEOGRAPHY_CACHE_MAX = 5_000;

export interface CensusPointGeography {
  stateFips: string;
  countyFips: string;
  countyName: string | null;
  countySubdivisionFips: string | null;
  countySubdivisionName: string | null;
  tractGeoid: string | null;
  blockGroupGeoid: string | null;
  placeName: string | null;
  /** 2020 Census Urban Area containing the point, e.g. "Dallas--Fort Worth--Arlington, TX Urban Area" */
  urbanAreaName: string | null;
  /**
   * True inside a 2020 Census Urban Area, false outside every one (Census "rural"), null when
   * the response did not cover the Urban Areas layer. A hint for SBA's rural fee waiver only:
   * SBA decides rurality in E-Tran from the project address.
   */
  inCensusUrbanArea: boolean | null;
}

/** Layers requested from the Census geocoder; Urban Areas is required for the rural check. */
export const CENSUS_GEOGRAPHY_LAYERS = [
  'Counties',
  'County Subdivisions',
  'Census Tracts',
  'Census Block Groups',
  '2020 Census Blocks',
  'Incorporated Places',
  'Census Designated Places',
  'Urban Areas',
].join(',');

interface GeocoderRow {
  GEOID?: string;
  STATE?: string;
  COUNTY?: string;
  COUSUB?: string;
  TRACT?: string;
  NAME?: string;
}

interface GeocoderResponse {
  result?: {
    geographies?: Record<string, GeocoderRow[] | undefined>;
  };
}

const geographyCache = new Map<string, { value: CensusPointGeography; expiresAt: number }>();

export function clearCensusGeographyCache(): void {
  geographyCache.clear();
}

function cacheKey(lat: number, lng: number): string {
  // ~1 m precision: two lookups for the same storefront share one entry
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

function firstRow(
  geographies: Record<string, GeocoderRow[] | undefined>,
  matcher: (layerName: string) => boolean
): GeocoderRow | null {
  for (const [layerName, rows] of Object.entries(geographies)) {
    if (matcher(layerName) && Array.isArray(rows) && rows.length > 0) return rows[0];
  }
  return null;
}

/**
 * Parses a Census Geocoder `geographies/coordinates` response. Exported for tests.
 */
export function parseCensusGeographyResponse(
  json: GeocoderResponse,
  options: { urbanAreasRequested?: boolean } = {}
): CensusPointGeography | null {
  const geographies = json?.result?.geographies;
  if (!geographies) return null;

  const county = firstRow(geographies, (n) => n === 'Counties');
  const tract = firstRow(geographies, (n) => n === 'Census Tracts');
  const cousub = firstRow(geographies, (n) => n === 'County Subdivisions');
  const block = firstRow(geographies, (n) => /Census Blocks$/.test(n));
  const blockGroup = firstRow(geographies, (n) => n === 'Census Block Groups');
  const place = firstRow(geographies, (n) => n === 'Incorporated Places' || n === 'Census Designated Places');
  const urban = firstRow(geographies, (n) => n === 'Urban Areas');

  const stateFips = (county?.STATE || tract?.STATE || '').trim();
  const countyFips = (county?.COUNTY || tract?.COUNTY || '').trim();
  if (!/^\d{2}$/.test(stateFips) || !/^\d{3}$/.test(countyFips)) return null;

  const tractGeoid =
    (tract?.GEOID || '').trim() ||
    (tract?.TRACT ? `${stateFips}${countyFips}${tract.TRACT.trim()}` : '') ||
    null;

  // Block group = first 12 digits of a 15-digit block GEOID when no block group layer is returned
  const blockGeoid = (block?.GEOID || '').trim();
  const blockGroupGeoid =
    (blockGroup?.GEOID || '').trim() || (/^\d{15}$/.test(blockGeoid) ? blockGeoid.slice(0, 12) : '') || null;

  const cousubCode = (cousub?.COUSUB || '').trim();

  return {
    stateFips,
    countyFips,
    countyName: county?.NAME?.trim() || null,
    countySubdivisionFips: /^\d{5}$/.test(cousubCode) ? cousubCode : null,
    countySubdivisionName: cousub?.NAME?.trim() || null,
    tractGeoid,
    blockGroupGeoid,
    placeName: place?.NAME?.trim() || null,
    urbanAreaName: urban?.NAME?.trim() || null,
    // The geocoder omits the Urban Areas key for a point outside every urban area. Only read
    // that as "outside" when the response carries the layers this module asks for.
    inCensusUrbanArea: urban ? true : options.urbanAreasRequested ? false : null,
  };
}

/**
 * Resolves a WGS84 point to Census geographies. Returns null on no match or
 * network failure; callers treat that as "geography unavailable", never guess.
 */
export async function lookupCensusGeography(
  lat: number,
  lng: number,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {}
): Promise<CensusPointGeography | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const now = options.nowMs ?? Date.now();
  const key = cacheKey(lat, lng);
  const hit = geographyCache.get(key);
  if (hit && hit.expiresAt > now) return hit.value;

  const params = new URLSearchParams({
    x: String(lng),
    y: String(lat),
    benchmark: 'Public_AR_Current',
    vintage: 'Current_Current',
    layers: CENSUS_GEOGRAPHY_LAYERS,
    format: 'json',
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEOCODER_TIMEOUT_MS);
  try {
    const resp = await (options.fetchImpl ?? fetch)(
      `https://geocoding.geo.census.gov/geocoder/geographies/coordinates?${params.toString()}`,
      { headers: { Accept: 'application/json' }, signal: controller.signal }
    );
    if (!resp.ok) return null;
    const parsed = parseCensusGeographyResponse((await resp.json()) as GeocoderResponse, {
      urbanAreasRequested: true,
    });
    if (parsed) {
      if (geographyCache.size >= GEOGRAPHY_CACHE_MAX) {
        const oldest = geographyCache.keys().next().value;
        if (oldest) geographyCache.delete(oldest);
      }
      geographyCache.set(key, { value: parsed, expiresAt: now + GEOGRAPHY_CACHE_TTL_MS });
    }
    return parsed;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
