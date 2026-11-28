/**
 * Server-side Live Deal Dossier Multi-Source Reconnaissance Aggregator.
 *
 * Strictly calls fixed upstream API hostnames using server-side env secrets.
 * Never exposes secret API keys to the browser and never fabricates data when
 * an integration key is missing or unavailable.
 */

import { runLiveCleanbiLookup } from './cleanbi-maps.ts';
import type {
  AerialViewReconData,
  AttomParcelData,
  CensusDemographicsData,
  DossierReconResponse,
  DossierSourceEnvelope,
  HudSafmrData,
  PerplexityResearchData,
  SolarBuildingData,
  StreetViewReconData,
  UtilityRatesData,
  WalkScoreData,
} from '../src/types/deal-dossier.ts';

export interface DossierEnvKeys {
  googleMapsApiKey?: string;
  streetViewStaticApiKey?: string;
  mapsStaticApiKey?: string;
  aerialViewApiKey?: string;
  solarApiKey?: string;
  censusApiKey?: string;
  hudApiKey?: string;
  walkScoreApiKey?: string;
  utilityRateApiKey?: string;
  attomApiKey?: string;
  perplexityApiKey?: string;
}

export interface ParsedUsAddress {
  streetLine: string;
  city: string;
  state: string;
  zipCode: string;
}

const SQ_METERS_TO_SQ_FT = 10.7639104;
const DEFAULT_TIMEOUT_MS = 7500;

export function parseUsAddressParts(formattedAddress: string): ParsedUsAddress {
  const cleaned = formattedAddress.trim();
  const zipMatch = cleaned.match(/\b(\d{5})(?:-\d{4})?\b/);
  const zipCode = zipMatch ? zipMatch[1] : '';

  const stateMatch = cleaned.match(/,\s*([A-Z]{2})\b(?:\s+\d{5})?/);
  const state = stateMatch ? stateMatch[1] : '';

  const segments = cleaned
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const streetLine = segments[0] ?? cleaned;
  let city = '';
  if (segments.length >= 3) {
    city = segments[segments.length - 3] ?? '';
    if (segments[segments.length - 1]?.toUpperCase() !== 'USA' && segments.length >= 2) {
      city = segments[segments.length - 2] ?? city;
    }
  } else if (segments.length === 2) {
    city = segments[0] ?? '';
  }

  return { streetLine, city, state, zipCode };
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init?: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchImageAsDataUrl(
  fetchImpl: typeof fetch,
  url: string,
  expectedMimePrefix = 'image/'
): Promise<string | null> {
  try {
    const resp = await fetchWithTimeout(fetchImpl, url);
    if (!resp.ok) return null;
    const contentType = resp.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith(expectedMimePrefix)) return null;
    const arr = await resp.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > 2_000_000) return null;
    const mime = contentType.split(';')[0].trim();
    const base64 = Buffer.from(arr).toString('base64');
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  }
}

function notConfigured<T>(
  envKey: string,
  label: string,
  purpose: string
): DossierSourceEnvelope<T> {
  return {
    status: 'not_configured',
    envKey,
    label,
    message: `${envKey} not configured — add to server secrets to enable ${purpose}.`,
    data: null,
  };
}

function unavailable<T>(
  envKey: string,
  label: string,
  message: string
): DossierSourceEnvelope<T> {
  return {
    status: 'unavailable',
    envKey,
    label,
    message,
    data: null,
  };
}

async function fetchStreetViewRecon(
  lat: number,
  lng: number,
  key: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<StreetViewReconData>> {
  const envKey = 'STREET_VIEW_STATIC_API_KEY / GOOGLE_MAPS_API_KEY';
  const label = 'Google Street View';
  if (!key) {
    return notConfigured(envKey, label, 'curb-appeal and signage inspection');
  }

  const googleMapsUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;

  try {
    const metaParams = new URLSearchParams({
      location: `${lat},${lng}`,
      source: 'outdoor',
      key,
    });
    const metaResp = await fetchWithTimeout(
      fetchImpl,
      `https://maps.googleapis.com/maps/api/streetview/metadata?${metaParams.toString()}`
    );
    if (!metaResp.ok) {
      return unavailable(
        envKey,
        label,
        `Street View metadata returned HTTP ${metaResp.status}.`
      );
    }
    const metaJson = (await metaResp.json()) as {
      status?: string;
      date?: string;
      pano_id?: string;
    };
    if (metaJson.status !== 'OK') {
      return {
        status: 'unavailable',
        envKey,
        label,
        message: `No outdoor Street View panorama returned for this coordinate (${metaJson.status || 'ZERO_RESULTS'}).`,
        data: {
          imageDataUrl: null,
          available: false,
          captureDate: null,
          panoId: null,
          heading: 0,
          googleMapsUrl,
        },
      };
    }

    const imgParams = new URLSearchParams({
      size: '640x360',
      location: `${lat},${lng}`,
      fov: '85',
      pitch: '4',
      source: 'outdoor',
      return_error_code: 'true',
      key,
    });
    const imageDataUrl = await fetchImageAsDataUrl(
      fetchImpl,
      `https://maps.googleapis.com/maps/api/streetview?${imgParams.toString()}`
    );

    if (!imageDataUrl) {
      return unavailable(
        envKey,
        label,
        'Street View Static image could not be retrieved (check Street View Static API enablement).'
      );
    }

    return {
      status: 'live',
      envKey,
      label,
      message: metaJson.date
        ? `Live outdoor Street View panorama (captured ${metaJson.date}).`
        : 'Live outdoor Street View panorama.',
      data: {
        imageDataUrl,
        available: true,
        captureDate: metaJson.date ?? null,
        panoId: metaJson.pano_id ?? null,
        heading: 0,
        googleMapsUrl,
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      `Street View lookup failed (${err instanceof Error ? err.message : 'timeout'}).`
    );
  }
}

async function fetchAerialAndSatelliteRecon(
  formattedAddress: string,
  lat: number,
  lng: number,
  staticKey: string,
  aerialKey: string,
  fetchImpl: typeof fetch
): Promise<{
  aerialEnvelope: DossierSourceEnvelope<AerialViewReconData>;
  staticMapDataUrl: string | null;
}> {
  const envKey = aerialKey ? 'AERIAL_VIEW_API_KEY' : 'MAPS_STATIC_API_KEY / GOOGLE_MAPS_API_KEY';
  const label = 'Aerial & Satellite Imagery';
  const googleMapsSatelliteUrl = `https://www.google.com/maps/@${lat},${lng},18z/data=!3m1!1e3`;

  if (!staticKey && !aerialKey) {
    return {
      aerialEnvelope: notConfigured(
        'AERIAL_VIEW_API_KEY / MAPS_STATIC_API_KEY',
        label,
        'satellite plaza layout and 3D aerial view'
      ),
      staticMapDataUrl: null,
    };
  }

  let satelliteImageDataUrl: string | null = null;
  let staticMapDataUrl: string | null = null;
  let aerialVideoUrl: string | null = null;
  let aerialVideoState: string | null = null;

  const tasks: Promise<void>[] = [];

  if (staticKey) {
    const satParams = new URLSearchParams({
      center: `${lat},${lng}`,
      zoom: '18',
      size: '640x360',
      scale: '2',
      maptype: 'hybrid',
      markers: `color:0x0A1628|${lat},${lng}`,
      key: staticKey,
    });
    tasks.push(
      fetchImageAsDataUrl(
        fetchImpl,
        `https://maps.googleapis.com/maps/api/staticmap?${satParams.toString()}`
      ).then((img) => {
        satelliteImageDataUrl = img;
      })
    );

    const pdfMapParams = new URLSearchParams({
      center: `${lat},${lng}`,
      zoom: '14',
      size: '640x280',
      scale: '2',
      maptype: 'roadmap',
      markers: `color:0x0A1628|label:S|${lat},${lng}`,
      key: staticKey,
    });
    tasks.push(
      fetchImageAsDataUrl(
        fetchImpl,
        `https://maps.googleapis.com/maps/api/staticmap?${pdfMapParams.toString()}`
      ).then((img) => {
        staticMapDataUrl = img;
      })
    );
  }

  if (aerialKey) {
    const aerialParams = new URLSearchParams({
      address: formattedAddress,
      key: aerialKey,
    });
    tasks.push(
      fetchWithTimeout(
        fetchImpl,
        `https://aerialview.googleapis.com/v1/videos:lookupVideo?${aerialParams.toString()}`
      )
        .then(async (resp) => {
          if (!resp.ok) return;
          const json = (await resp.json()) as {
            state?: string;
            uris?: {
              MP4_MEDIUM?: { landscapeUri?: string };
              MP4_HIGH?: { landscapeUri?: string };
            };
          };
          aerialVideoState = json.state ?? null;
          aerialVideoUrl =
            json.uris?.MP4_MEDIUM?.landscapeUri ||
            json.uris?.MP4_HIGH?.landscapeUri ||
            null;
        })
        .catch(() => {})
    );
  }

  await Promise.all(tasks);

  if (!satelliteImageDataUrl && !aerialVideoUrl) {
    return {
      aerialEnvelope: {
        status: 'unavailable',
        envKey,
        label,
        message:
          'Static satellite imagery unavailable from Maps Static API (interactive Google Satellite map remains available below).',
        data: {
          satelliteImageDataUrl: null,
          aerialVideoUrl: null,
          aerialVideoState,
          googleMapsSatelliteUrl,
        },
      },
      staticMapDataUrl,
    };
  }

  return {
    aerialEnvelope: {
      status: 'live',
      envKey,
      label,
      message: aerialVideoUrl
        ? 'Live 3D Aerial View flyover & high-resolution satellite plaza imagery.'
        : 'Live high-resolution Google Maps hybrid satellite imagery.',
      data: {
        satelliteImageDataUrl,
        aerialVideoUrl,
        aerialVideoState,
        googleMapsSatelliteUrl,
      },
    },
    staticMapDataUrl,
  };
}

async function fetchSolarBuildingRecon(
  lat: number,
  lng: number,
  key: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<SolarBuildingData>> {
  const envKey = 'SOLAR_API_KEY';
  const label = 'Google Solar & Building Footprint';
  if (!key) {
    return notConfigured(envKey, label, 'commercial roof sq ft and solar utility offset');
  }

  try {
    const params = new URLSearchParams({
      'location.latitude': String(lat),
      'location.longitude': String(lng),
      requiredQuality: 'MEDIUM',
      key,
    });
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://solar.googleapis.com/v1/buildingInsights:findClosest?${params.toString()}`
    );
    if (!resp.ok) {
      return unavailable(
        envKey,
        label,
        `Google Solar API returned HTTP ${resp.status} (building imagery may not cover this parcel).`
      );
    }
    const json = (await resp.json()) as {
      imageryQuality?: string;
      imageryDate?: { year?: number; month?: number; day?: number };
      solarPotential?: {
        maxArrayPanelsCount?: number;
        maxArrayAreaMeters2?: number;
        wholeRoofStats?: { areaMeters2?: number };
        solarPanelConfigs?: Array<{ yearlyEnergyDcKwh?: number }>;
      };
    };

    const sp = json.solarPotential;
    const roofM2 = sp?.wholeRoofStats?.areaMeters2 ?? 0;
    const maxArrM2 = sp?.maxArrayAreaMeters2 ?? 0;
    const configs = sp?.solarPanelConfigs ?? [];
    const maxKwh = configs.reduce(
      (max, c) => Math.max(max, Number(c.yearlyEnergyDcKwh ?? 0)),
      0
    );

    if (roofM2 <= 0 && maxKwh <= 0) {
      return unavailable(envKey, label, 'No commercial roof geometry found at these coordinates.');
    }

    const roofAreaSqFt = Math.round(roofM2 * SQ_METERS_TO_SQ_FT);
    const maxArrayAreaSqFt = Math.round(maxArrM2 * SQ_METERS_TO_SQ_FT);
    const yearlyEnergyKwh = Math.round(maxKwh);
    const estimatedAnnualUtilityOffsetUsd = Math.round(yearlyEnergyKwh * 0.14);
    const d = json.imageryDate;
    const imageryDate =
      d?.year && d?.month ? `${d.year}-${String(d.month).padStart(2, '0')}` : null;

    return {
      status: 'live',
      envKey,
      label,
      message: `Live Google Solar API (${json.imageryQuality || 'MEDIUM'} resolution).`,
      data: {
        roofAreaSqFt,
        maxArrayPanelsCount: Math.round(sp?.maxArrayPanelsCount ?? 0),
        maxArrayAreaSqFt,
        yearlyEnergyKwh,
        estimatedAnnualUtilityOffsetUsd,
        imageryQuality: json.imageryQuality || 'MEDIUM',
        imageryDate,
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      `Google Solar lookup failed (${err instanceof Error ? err.message : 'timeout'}).`
    );
  }
}

async function fetchCensusDemographicsRecon(
  zipCode: string,
  key: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<CensusDemographicsData>> {
  const envKey = 'CENSUS_API_KEY';
  const label = 'U.S. Census ACS Demographics';
  if (!key) {
    return notConfigured(envKey, label, 'verified ZIP renter density and household income');
  }
  if (!/^\d{5}$/.test(zipCode)) {
    return unavailable(envKey, label, 'A 5-digit U.S. ZIP code is required for Census ACS lookup.');
  }

  try {
    const url = `https://api.census.gov/data/2023/acs/acs5?get=NAME,B01003_001E,B19013_001E,B25003_001E,B25003_003E,B25064_001E&for=zip%20code%20tabulation%20area:${encodeURIComponent(
      zipCode
    )}&key=${encodeURIComponent(key)}`;
    const resp = await fetchWithTimeout(fetchImpl, url);
    if (!resp.ok) {
      return unavailable(envKey, label, `Census ACS API returned HTTP ${resp.status}.`);
    }
    const rows = (await resp.json()) as string[][];
    const dataRow = rows?.[1];
    if (!dataRow || dataRow.length < 6) {
      return unavailable(envKey, label, `No ACS ZCTA record found for ZIP ${zipCode}.`);
    }

    const totalPopulation = Math.max(0, Number(dataRow[1]) || 0);
    const medianHouseholdIncome = Math.max(0, Number(dataRow[2]) || 0);
    const occupiedTotal = Math.max(0, Number(dataRow[3]) || 0);
    const renterOccupied = Math.max(0, Number(dataRow[4]) || 0);
    const medianGrossRent = Math.max(0, Number(dataRow[5]) || 0);
    const renterOccupiedPercent =
      occupiedTotal > 0 ? Number(((renterOccupied / occupiedTotal) * 100).toFixed(1)) : 0;

    return {
      status: 'live',
      envKey,
      label,
      message: `Live U.S. Census ACS 5-Year (ZCTA ${zipCode}).`,
      data: {
        zipCode,
        totalPopulation,
        renterOccupiedPercent,
        medianHouseholdIncome,
        medianGrossRent,
        datasetYear: '2023 ACS 5-Year',
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      `Census ACS lookup failed (${err instanceof Error ? err.message : 'timeout'}).`
    );
  }
}

async function fetchHudSafmrRecon(
  zipCode: string,
  stateCode: string,
  key: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<HudSafmrData>> {
  const envKey = 'HUD_API_KEY';
  const label = 'HUD Small Area FMR (SAFMR)';
  if (!key) {
    return notConfigured(envKey, label, 'ZIP-level apartment rent pressure benchmarks');
  }
  if (!/^\d{5}$/.test(zipCode)) {
    return unavailable(envKey, label, 'A 5-digit ZIP code is required for HUD SAFMR lookup.');
  }

  try {
    // Query HUD FMR state data or direct entity endpoint with Bearer token
    const entityPath = stateCode
      ? `https://www.huduser.gov/hudapi/public/fmr/statedata/${encodeURIComponent(stateCode)}`
      : `https://www.huduser.gov/hudapi/public/fmr/data/${encodeURIComponent(zipCode)}`;

    const resp = await fetchWithTimeout(fetchImpl, entityPath, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!resp.ok) {
      return unavailable(envKey, label, `HUD API returned HTTP ${resp.status}.`);
    }

    const json = (await resp.json()) as {
      data?: {
        year?: string | number;
        metroareas?: Array<Record<string, unknown>>;
        counties?: Array<Record<string, unknown>>;
        basicdata?: Array<Record<string, unknown>> | Record<string, unknown>;
        area_name?: string;
      };
    };

    const rawBasic = json.data?.basicdata;
    let match: Record<string, unknown> | undefined;

    if (Array.isArray(rawBasic)) {
      match =
        rawBasic.find((r) => String(r.zip_code ?? '') === zipCode) ?? rawBasic[0];
    } else if (rawBasic && typeof rawBasic === 'object') {
      match = rawBasic;
    } else {
      const metros = json.data?.metroareas ?? [];
      const counties = json.data?.counties ?? [];
      match = metros[0] ?? counties[0];
    }

    if (!match) {
      return unavailable(envKey, label, `No HUD FMR schedule returned for ZIP ${zipCode}.`);
    }

    const efficiency = Number(match['Efficiency'] ?? match['efficiency'] ?? 0) || 0;
    const oneBr = Number(match['One-Bedroom'] ?? match['one_br'] ?? 0) || 0;
    const twoBr = Number(match['Two-Bedroom'] ?? match['two_br'] ?? 0) || 0;
    const threeBr = Number(match['Three-Bedroom'] ?? match['three_br'] ?? 0) || 0;
    const fourBr = Number(match['Four-Bedroom'] ?? match['four_br'] ?? 0) || 0;

    if (twoBr <= 0 && oneBr <= 0) {
      return unavailable(envKey, label, `HUD returned incomplete rent figures for ZIP ${zipCode}.`);
    }

    return {
      status: 'live',
      envKey,
      label,
      message: `Live HUD Fair Market Rent benchmark (${stateCode || zipCode}).`,
      data: {
        zipCode,
        areaName: String(
          match.metro_name ?? match.county_name ?? json.data?.area_name ?? `ZIP ${zipCode}`
        ),
        year: String(json.data?.year ?? new Date().getFullYear()),
        efficiency,
        oneBr,
        twoBr,
        threeBr,
        fourBr,
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      `HUD SAFMR lookup failed (${err instanceof Error ? err.message : 'timeout'}).`
    );
  }
}

async function fetchWalkScoreRecon(
  formattedAddress: string,
  lat: number,
  lng: number,
  key: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<WalkScoreData>> {
  const envKey = 'WALK_SCORE_API_KEY';
  const label = 'Walk & Transit Score';
  if (!key) {
    return notConfigured(envKey, label, 'pedestrian and transit-corridor foot traffic scores');
  }

  try {
    const params = new URLSearchParams({
      format: 'json',
      address: formattedAddress,
      lat: String(lat),
      lon: String(lng),
      transit: '1',
      bike: '1',
      wsapikey: key,
    });
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://api.walkscore.com/score?${params.toString()}`
    );
    if (!resp.ok) {
      return unavailable(envKey, label, `Walk Score API returned HTTP ${resp.status}.`);
    }
    const json = (await resp.json()) as {
      status?: number;
      walkscore?: number;
      description?: string;
      ws_link?: string;
      transit?: { score?: number; description?: string };
      bike?: { score?: number; description?: string };
    };
    if (json.status !== 1 && typeof json.walkscore !== 'number') {
      return unavailable(
        envKey,
        label,
        `Walk Score unavailable for this location (code ${json.status ?? 'unknown'}).`
      );
    }

    return {
      status: 'live',
      envKey,
      label,
      message: 'Live Walk Score®, Transit Score®, and Bike Score®.',
      data: {
        walkScore: typeof json.walkscore === 'number' ? json.walkscore : null,
        walkDescription: json.description || '',
        transitScore:
          typeof json.transit?.score === 'number' ? json.transit.score : null,
        transitDescription: json.transit?.description || '',
        bikeScore: typeof json.bike?.score === 'number' ? json.bike.score : null,
        bikeDescription: json.bike?.description || '',
        wsLink: json.ws_link || null,
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      `Walk Score lookup failed (${err instanceof Error ? err.message : 'timeout'}).`
    );
  }
}

async function fetchUtilityRatesRecon(
  lat: number,
  lng: number,
  key: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<UtilityRatesData>> {
  const envKey = 'UTILITY_RATE_API_KEY';
  const label = 'Local Utility Rate Benchmark (NREL)';
  if (!key) {
    return notConfigured(envKey, label, 'local commercial electricity & utility rate benchmarks');
  }

  try {
    const params = new URLSearchParams({
      api_key: key,
      lat: String(lat),
      lon: String(lng),
    });
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://developer.nrel.gov/api/utility_rates/v3.json?${params.toString()}`
    );
    if (!resp.ok) {
      return unavailable(envKey, label, `NREL Utility Rates API returned HTTP ${resp.status}.`);
    }
    const json = (await resp.json()) as {
      outputs?: {
        utility_name?: string;
        commercial?: number | string;
        residential?: number | string;
        industrial?: number | string;
      };
    };

    const out = json.outputs;
    const toCents = (val: number | string | undefined): number | null => {
      const n = Number(val);
      if (!Number.isFinite(n) || n <= 0) return null;
      return Number((n * 100).toFixed(2));
    };

    const commercialElectricCentsKwh = toCents(out?.commercial);
    const residentialElectricCentsKwh = toCents(out?.residential);
    const industrialElectricCentsKwh = toCents(out?.industrial);

    if (commercialElectricCentsKwh === null && residentialElectricCentsKwh === null) {
      return unavailable(envKey, label, 'No electric utility tariff returned for this coordinate.');
    }

    return {
      status: 'live',
      envKey,
      label,
      message: `Live NREL Utility Rate benchmark (${out?.utility_name || 'Local Utility'}).`,
      data: {
        utilityName: out?.utility_name || 'Local Electric Utility',
        commercialElectricCentsKwh,
        residentialElectricCentsKwh,
        industrialElectricCentsKwh,
        sourceNote: 'NREL / OpenEI Utility Rates v3 (commercial tariff benchmark)',
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      `Utility rate lookup failed (${err instanceof Error ? err.message : 'timeout'}).`
    );
  }
}

async function fetchAttomParcelRecon(
  parsed: ParsedUsAddress,
  key: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<AttomParcelData>> {
  const envKey = 'ATTOM_API_KEY';
  const label = 'ATTOM Parcel & Assessment';
  if (!key) {
    return notConfigured(envKey, label, 'commercial parcel sq ft, tax assessment, and deed history (optional)');
  }

  try {
    const address2 = [parsed.city, parsed.state, parsed.zipCode]
      .filter(Boolean)
      .join(' ');
    const params = new URLSearchParams({
      address1: parsed.streetLine,
      address2,
    });
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://api.gateway.attomdata.com/propertyapi/v1.0.0/property/expandedprofile?${params.toString()}`,
      {
        headers: {
          Accept: 'application/json',
          apikey: key,
        },
      }
    );
    if (!resp.ok) {
      return unavailable(
        envKey,
        label,
        `ATTOM Property API returned HTTP ${resp.status} for this address.`
      );
    }
    const json = (await resp.json()) as {
      property?: Array<{
        identifier?: { apn?: string };
        summary?: { proptype?: string; yearbuilt?: number };
        building?: { size?: { bldgsize?: number; universalsize?: number } };
        lot?: { lotsize2?: number };
        assessment?: {
          assessed?: { assdttlvalue?: number };
          market?: { mktttlvalue?: number };
        };
        sale?: {
          amount?: { saleamt?: number };
          saleTransDate?: string;
        };
      }>;
    };

    const prop = json.property?.[0];
    if (!prop) {
      return unavailable(envKey, label, 'No ATTOM commercial parcel record matched this street address.');
    }

    return {
      status: 'live',
      envKey,
      label,
      message: 'Live ATTOM commercial property & tax assessment record.',
      data: {
        apn: prop.identifier?.apn ?? null,
        propertyType: prop.summary?.proptype ?? null,
        buildingSqFt:
          prop.building?.size?.bldgsize ?? prop.building?.size?.universalsize ?? null,
        lotSqFt: prop.lot?.lotsize2 ?? null,
        yearBuilt: prop.summary?.yearbuilt ?? null,
        assessedTotalValue: prop.assessment?.assessed?.assdttlvalue ?? null,
        marketTotalValue: prop.assessment?.market?.mktttlvalue ?? null,
        lastSalePrice: prop.sale?.amount?.saleamt ?? null,
        lastSaleDate: prop.sale?.saleTransDate ?? null,
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      `ATTOM lookup failed (${err instanceof Error ? err.message : 'timeout'}).`
    );
  }
}

async function fetchPerplexityCompResearch(
  formattedAddress: string,
  zipCode: string,
  key: string,
  enabled: boolean,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<PerplexityResearchData>> {
  const envKey = 'PERPLEXITY_API_KEY';
  const label = 'Perplexity Parcel & NNN Rent Comps';
  if (!key) {
    return notConfigured(
      envKey,
      label,
      'on-demand public parcel & retail strip-center NNN rent comp research'
    );
  }
  if (!enabled) {
    return {
      status: 'unavailable',
      envKey,
      label,
      message:
        'Configured & ready — click "Run Retail NNN & Parcel Research" to query public comps on demand.',
      data: null,
    };
  }

  try {
    const resp = await fetchWithTimeout(
      fetchImpl,
      'https://api.perplexity.ai/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: 'sonar',
          messages: [
            {
              role: 'system',
              content:
                'You are a commercial retail real estate researcher for laundromat brokers. Return concise JSON only with keys: summary (string), retailNnnRentRange (string), parcelAndZoningNotes (string), localDemandSignals (string[] max 4). Cite only real public market facts; if parcel data is unavailable publicly, state that clearly.',
            },
            {
              role: 'user',
              content: `Research public commercial retail strip-center NNN asking rents ($/sq ft/yr), local retail corridor activity, and any public parcel/zoning notes near ${formattedAddress} (ZIP ${zipCode || 'unknown'}). Return strict JSON.`,
            },
          ],
        }),
      },
      12000
    );

    if (!resp.ok) {
      return unavailable(envKey, label, `Perplexity API returned HTTP ${resp.status}.`);
    }

    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      citations?: string[];
    };

    const rawText = json.choices?.[0]?.message?.content?.trim() || '';
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    let parsedObj: Partial<PerplexityResearchData> = {};
    try {
      parsedObj = JSON.parse(cleaned) as Partial<PerplexityResearchData>;
    } catch {
      parsedObj = {
        summary: rawText.slice(0, 800),
        retailNnnRentRange: 'See research summary',
        parcelAndZoningNotes: 'Verify directly with county tax assessor.',
        localDemandSignals: [],
      };
    }

    return {
      status: 'live',
      envKey,
      label,
      message: 'Live Perplexity Sonar public retail NNN & parcel research.',
      data: {
        summary: String(parsedObj.summary || rawText || 'No summary returned.').slice(0, 1200),
        retailNnnRentRange: String(
          parsedObj.retailNnnRentRange || 'Confirm with local retail broker'
        ).slice(0, 200),
        parcelAndZoningNotes: String(
          parsedObj.parcelAndZoningNotes || 'Confirm parcel/zoning via county records.'
        ).slice(0, 600),
        localDemandSignals: Array.isArray(parsedObj.localDemandSignals)
          ? parsedObj.localDemandSignals.slice(0, 4).map((s) => String(s))
          : [],
        citations: Array.isArray(json.citations) ? json.citations.slice(0, 6) : [],
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      `Perplexity research failed (${err instanceof Error ? err.message : 'timeout'}).`
    );
  }
}

export async function runLiveDealDossierRecon(
  address: string,
  keys: DossierEnvKeys,
  options: { includePerplexityResearch?: boolean; fetchImpl?: typeof fetch } = {}
): Promise<DossierReconResponse> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const mapsKey = keys.googleMapsApiKey?.trim() || '';
  const streetViewKey = keys.streetViewStaticApiKey?.trim() || mapsKey;
  const staticMapKey = keys.mapsStaticApiKey?.trim() || mapsKey;
  const aerialKey = keys.aerialViewApiKey?.trim() || '';

  // Step 1: Geocode + 1/3/5-mile laundromat competitor scan via Google Maps
  const cleanbi = await runLiveCleanbiLookup(address, mapsKey, fetchImpl);
  const formattedAddress = cleanbi.formattedAddress || address.trim();
  const parsedAddr = parseUsAddressParts(formattedAddress);
  const coords = cleanbi.coordinates;

  if (!coords) {
    return {
      checkedAt: new Date().toISOString(),
      inputAddress: address.trim(),
      formattedAddress,
      city: parsedAddr.city,
      state: parsedAddr.state,
      zipCode: parsedAddr.zipCode,
      coordinates: null,
      cleanbi,
      staticMapDataUrl: null,
      streetView: notConfigured(
        'STREET_VIEW_STATIC_API_KEY / GOOGLE_MAPS_API_KEY',
        'Google Street View',
        'curb-appeal imagery (requires geocoded coordinates)'
      ),
      aerialView: notConfigured(
        'AERIAL_VIEW_API_KEY / MAPS_STATIC_API_KEY',
        'Aerial & Satellite Imagery',
        'satellite plaza layout (requires geocoded coordinates)'
      ),
      solar: notConfigured('SOLAR_API_KEY', 'Google Solar & Building Footprint', 'roof footprint'),
      census: await fetchCensusDemographicsRecon(
        parsedAddr.zipCode,
        keys.censusApiKey?.trim() || '',
        fetchImpl
      ),
      hudSafmr: await fetchHudSafmrRecon(
        parsedAddr.zipCode,
        parsedAddr.state,
        keys.hudApiKey?.trim() || '',
        fetchImpl
      ),
      walkScore: notConfigured('WALK_SCORE_API_KEY', 'Walk & Transit Score', 'walkability scores'),
      utilityRates: notConfigured('UTILITY_RATE_API_KEY', 'Local Utility Rate Benchmark (NREL)', 'utility benchmarks'),
      attomParcel: await fetchAttomParcelRecon(
        parsedAddr,
        keys.attomApiKey?.trim() || '',
        fetchImpl
      ),
      perplexityResearch: await fetchPerplexityCompResearch(
        formattedAddress,
        parsedAddr.zipCode,
        keys.perplexityApiKey?.trim() || '',
        Boolean(options.includePerplexityResearch),
        fetchImpl
      ),
    };
  }

  // Step 2: Parallel multi-source reconnaissance across all live external providers
  const [
    streetView,
    aerialResult,
    solar,
    census,
    hudSafmr,
    walkScore,
    utilityRates,
    attomParcel,
    perplexityResearch,
  ] = await Promise.all([
    fetchStreetViewRecon(coords.lat, coords.lng, streetViewKey, fetchImpl),
    fetchAerialAndSatelliteRecon(
      formattedAddress,
      coords.lat,
      coords.lng,
      staticMapKey,
      aerialKey,
      fetchImpl
    ),
    fetchSolarBuildingRecon(coords.lat, coords.lng, keys.solarApiKey?.trim() || '', fetchImpl),
    fetchCensusDemographicsRecon(parsedAddr.zipCode, keys.censusApiKey?.trim() || '', fetchImpl),
    fetchHudSafmrRecon(
      parsedAddr.zipCode,
      parsedAddr.state,
      keys.hudApiKey?.trim() || '',
      fetchImpl
    ),
    fetchWalkScoreRecon(
      formattedAddress,
      coords.lat,
      coords.lng,
      keys.walkScoreApiKey?.trim() || '',
      fetchImpl
    ),
    fetchUtilityRatesRecon(
      coords.lat,
      coords.lng,
      keys.utilityRateApiKey?.trim() || '',
      fetchImpl
    ),
    fetchAttomParcelRecon(parsedAddr, keys.attomApiKey?.trim() || '', fetchImpl),
    fetchPerplexityCompResearch(
      formattedAddress,
      parsedAddr.zipCode,
      keys.perplexityApiKey?.trim() || '',
      Boolean(options.includePerplexityResearch),
      fetchImpl
    ),
  ]);

  // Recalibrate solar annual dollar offset if live NREL commercial rate returned
  if (
    solar.status === 'live' &&
    solar.data &&
    utilityRates.status === 'live' &&
    utilityRates.data?.commercialElectricCentsKwh
  ) {
    const rateDollars = utilityRates.data.commercialElectricCentsKwh / 100;
    solar.data.estimatedAnnualUtilityOffsetUsd = Math.round(
      solar.data.yearlyEnergyKwh * rateDollars
    );
  }

  return {
    checkedAt: new Date().toISOString(),
    inputAddress: address.trim(),
    formattedAddress,
    city: parsedAddr.city,
    state: parsedAddr.state,
    zipCode: parsedAddr.zipCode,
    coordinates: coords,
    cleanbi,
    staticMapDataUrl: aerialResult.staticMapDataUrl,
    streetView,
    aerialView: aerialResult.aerialEnvelope,
    solar,
    census,
    hudSafmr,
    walkScore,
    utilityRates,
    attomParcel,
    perplexityResearch,
  };
}
