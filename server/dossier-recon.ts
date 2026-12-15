/**
 * Server-side Live Deal Dossier Multi-Source Reconnaissance Aggregator.
 *
 * Strictly calls fixed upstream API hostnames using server-side env secrets.
 * Never exposes secret API keys to the browser and never fabricates data when
 * an integration key is missing or unavailable.
 */

import { runLiveCleanbiLookup, haversineMiles } from './cleanbi-maps.ts';
import { ringFor, type TradeAreaDemographics } from './services/tradeAreaDemographics.ts';
import type { CensusPointGeography } from './services/censusGeography.ts';
import { fetchHudFairMarketRents, HudFmrError } from './services/hudFmrService.ts';
import { fetchCommercialUtilityRates } from './services/eiaUtilityService.ts';
import { getEiaStateBaseline } from '../shared/data/eiaStateBaselines.ts';
import { fetchFemaFloodZone } from './services/femaFloodZone.ts';
import type { FloodZoneData } from '../shared/types/floodZone.ts';
import { fetchTrafficCounts } from './services/trafficCounts.ts';
import type { TrafficCountData, TrafficRoadSegment } from '../shared/types/trafficCounts.ts';
import { usStateCodeSchema } from '../shared/schemas/underwritingIntel.ts';
import type {
  AerialViewReconData,
  AttomParcelData,
  CensusDemographicsData,
  DossierReconResponse,
  DossierSourceEnvelope,
  HudSafmrData,
  PerplexityResearchData,
  SolarBuildingData,
  StateEnergyRates,
  StreetViewReconData,
  UtilityRatesData,
  WalkScoreData,
} from '../src/types/deal-dossier.ts';

export interface DossierEnvKeys {
  googleMapsApiKey?: string;
  /** All configured Maps keys, tried in order (one key can be restricted while another works) */
  googleMapsApiKeys?: string[];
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
/** Google's Solar API cost examples convert panel DC output to delivered AC with an 85% derate */
const SOLAR_DC_TO_AC_DERATE = 0.85;
/** If Google's matched building is farther than this from the geocoded point, flag it */
const SOLAR_BUILDING_MATCH_WARN_FEET = 150;
/** NREL Utility Rates v3 is built on 2012 EIA/Ventyx figures (per NREL's API documentation) */
const NREL_RATE_DATA_YEAR = 2012;

/**
 * Initial compass bearing (0 = north, clockwise) from point 1 to point 2.
 */
export function bearingDegrees(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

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
    message: `${envKey} not configured. Add it to server secrets to enable ${purpose}.`,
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
      location?: { lat?: number; lng?: number };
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

    // Point the camera from the panorama (on the street) toward the storefront
    const panoLat = metaJson.location?.lat;
    const panoLng = metaJson.location?.lng;
    const heading =
      typeof panoLat === 'number' && typeof panoLng === 'number'
        ? Math.round(bearingDegrees(panoLat, panoLng, lat, lng))
        : null;

    const imgParams = new URLSearchParams({
      size: '640x360',
      fov: '80',
      pitch: '4',
      return_error_code: 'true',
      key,
    });
    if (metaJson.pano_id) imgParams.set('pano', metaJson.pano_id);
    else {
      imgParams.set('location', `${lat},${lng}`);
      imgParams.set('source', 'outdoor');
    }
    if (heading !== null) imgParams.set('heading', String(heading));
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
        heading: heading ?? 0,
        googleMapsUrl:
          metaJson.pano_id && heading !== null
            ? `https://www.google.com/maps/@?api=1&map_action=pano&pano=${encodeURIComponent(metaJson.pano_id)}&heading=${heading}`
            : googleMapsUrl,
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
  fetchImpl: typeof fetch,
  electricDollarsPerKwh = 0.14
): Promise<DossierSourceEnvelope<SolarBuildingData>> {
  const envKey = 'SOLAR_API_KEY';
  const label = 'Google Solar & Building Footprint';
  if (!key) {
    return notConfigured(envKey, label, 'commercial roof sq ft and solar utility offset');
  }

  type SolarJson = {
    center?: { latitude?: number; longitude?: number };
    imageryQuality?: string;
    imageryDate?: { year?: number; month?: number; day?: number };
    solarPotential?: {
      maxArrayPanelsCount?: number;
      maxArrayAreaMeters2?: number;
      wholeRoofStats?: { areaMeters2?: number };
      solarPanelConfigs?: Array<{ yearlyEnergyDcKwh?: number }>;
    };
  };

  try {
    // HIGH/MEDIUM imagery first; fall back to LOW so less-covered areas still get a roof outline
    let json: SolarJson | null = null;
    let lastStatus = 0;
    for (const quality of ['MEDIUM', 'LOW'] as const) {
      const params = new URLSearchParams({
        'location.latitude': String(lat),
        'location.longitude': String(lng),
        requiredQuality: quality,
        key,
      });
      const resp = await fetchWithTimeout(
        fetchImpl,
        `https://solar.googleapis.com/v1/buildingInsights:findClosest?${params.toString()}`
      );
      lastStatus = resp.status;
      if (resp.ok) {
        json = (await resp.json()) as SolarJson;
        break;
      }
      if (resp.status !== 404) break;
    }
    if (!json) {
      return unavailable(
        envKey,
        label,
        `Google Solar API returned HTTP ${lastStatus} (building imagery may not cover this parcel).`
      );
    }

    const sp = json.solarPotential;
    const roofM2 = sp?.wholeRoofStats?.areaMeters2 ?? 0;
    const maxArrM2 = sp?.maxArrayAreaMeters2 ?? 0;
    const configs = sp?.solarPanelConfigs ?? [];
    const maxDcKwh = configs.reduce(
      (max, c) => Math.max(max, Number(c.yearlyEnergyDcKwh ?? 0)),
      0
    );

    if (roofM2 <= 0 && maxDcKwh <= 0) {
      return unavailable(envKey, label, 'No commercial roof geometry found at these coordinates.');
    }

    const bLat = json.center?.latitude;
    const bLng = json.center?.longitude;
    const buildingDistanceFeet =
      typeof bLat === 'number' && typeof bLng === 'number'
        ? Math.round(haversineMiles(lat, lng, bLat, bLng) * 5280)
        : null;

    const roofAreaSqFt = Math.round(roofM2 * SQ_METERS_TO_SQ_FT);
    const maxArrayAreaSqFt = Math.round(maxArrM2 * SQ_METERS_TO_SQ_FT);
    const yearlyEnergyKwh = Math.round(maxDcKwh * SOLAR_DC_TO_AC_DERATE);
    const estimatedAnnualUtilityOffsetUsd = Math.round(yearlyEnergyKwh * electricDollarsPerKwh);
    const d = json.imageryDate;
    const imageryDate =
      d?.year && d?.month ? `${d.year}-${String(d.month).padStart(2, '0')}` : null;
    const farMatch =
      buildingDistanceFeet !== null && buildingDistanceFeet > SOLAR_BUILDING_MATCH_WARN_FEET;

    return {
      status: 'live',
      envKey,
      label,
      message: `Live Google Solar API (${json.imageryQuality || 'MEDIUM'} imagery${imageryDate ? `, ${imageryDate}` : ''}).${
        farMatch
          ? ` Matched building is ~${buildingDistanceFeet} ft from the address; confirm it is the subject before relying on roof size.`
          : ''
      }`,
      data: {
        roofAreaSqFt,
        maxArrayPanelsCount: Math.round(sp?.maxArrayPanelsCount ?? 0),
        maxArrayAreaSqFt,
        yearlyEnergyKwh,
        estimatedAnnualUtilityOffsetUsd,
        imageryQuality: json.imageryQuality || 'MEDIUM',
        imageryDate,
        buildingDistanceFeet,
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

/**
 * Builds the Census envelope from the 1-mile / 3-mile ACS block-group rings
 * already computed during the CLEANBI lookup (no second round of Census calls).
 */
export function buildCensusEnvelopeFromTradeArea(
  tradeArea: TradeAreaDemographics | null | undefined,
  zipCode: string,
  keyConfigured: boolean
): DossierSourceEnvelope<CensusDemographicsData> {
  const envKey = 'CENSUS_API_KEY';
  const label = 'U.S. Census ACS Trade Area (1 & 3 mi)';
  if (!keyConfigured) {
    return notConfigured(envKey, label, 'verified 1-mile and 3-mile renter density, population and income');
  }
  const r1 = ringFor(tradeArea, 1);
  const r3 = ringFor(tradeArea, 3);
  if (!tradeArea || !r1 || r1.population <= 0) {
    return unavailable(envKey, label, 'Census ACS block-group data was unavailable for this location.');
  }
  return {
    status: 'live',
    envKey,
    label,
    message: `Live ${tradeArea.vintageLabel}: ${r1.blockGroupCount} block groups within 1 mi, ${r3?.blockGroupCount ?? 0} within 3 mi.`,
    data: {
      zipCode,
      geography: '1_mile_ring',
      totalPopulation: r1.population,
      // null = ACS could not compute the figure for these block groups (never shown as 0)
      renterOccupiedPercent: r1.renterOccupiedPct,
      medianHouseholdIncome: r1.medianHouseholdIncome,
      medianGrossRent: r1.renterWeightedMedianGrossRent,
      datasetYear: tradeArea.vintageLabel,
      population3Mile: r3?.population ?? null,
      renterOccupiedPercent3Mile: r3?.renterOccupiedPct ?? null,
      medianHouseholdIncome3Mile: r3?.medianHouseholdIncome ?? null,
      multifamily5PlusPct: r1.multifamily5PlusPct,
      renterNoVehiclePct: r1.renterNoVehiclePct,
      avgHouseholdSize: r1.avgHouseholdSize,
      populationPerSqMi: r1.populationPerSqMi,
      rings: tradeArea.rings,
    },
  };
}

/**
 * Current state commercial energy rates. Each metric keeps its own source: a value pulled
 * from the EIA API (live now, or the last verified pull) is used as is, and only a metric
 * the API did not supply falls back to EIA's published state baseline. Null only for
 * unknown states.
 */
export function buildStateEnergyRates(
  state: string,
  live: {
    electricCentsPerKwh: number;
    gasDollarsPerMcf: number;
    period: string;
    electricPeriod?: string;
    source: string;
    electricSource?: string;
    gasSource?: string;
  } | null
): StateEnergyRates | null {
  const parsed = usStateCodeSchema.safeParse(state);
  if (!parsed.success) return null;
  const baseline = getEiaStateBaseline(parsed.data);
  const fromApi = (metricSource: string | undefined) =>
    metricSource === 'eia_live' || metricSource === 'eia_cached_stale';
  const metricSource = (explicit: string | undefined) =>
    explicit ?? (live && (live.source === 'eia_live' || live.source === 'eia_cached_stale') ? live.source : undefined);

  const electricLive = Boolean(live && live.electricCentsPerKwh > 0 && fromApi(metricSource(live.electricSource)));
  const gasLive = Boolean(live && live.gasDollarsPerMcf > 0 && fromApi(metricSource(live.gasSource)));

  return {
    state: parsed.data,
    electricCentsPerKwh: electricLive && live ? live.electricCentsPerKwh : baseline.electricCentsPerKwh,
    gasDollarsPerMcf: gasLive && live ? live.gasDollarsPerMcf : baseline.gasDollarsPerMcf,
    period: electricLive && live ? live.electricPeriod || live.period : baseline.period,
    source: electricLive && gasLive ? 'eia_live' : electricLive || gasLive ? 'eia_partial_live' : 'eia_published_baseline',
    electricSource: electricLive ? 'eia_api' : 'eia_published_baseline',
    gasSource: gasLive ? 'eia_api' : 'eia_published_baseline',
  };
}

const TRAFFIC_ENV_KEY = 'NONE (FHWA HPMS is keyless)';
const TRAFFIC_LABEL = 'Traffic Counts (FHWA HPMS)';

export function describeRoadSegment(seg: TrafficRoadSegment): string {
  const name = seg.routeName ? `${seg.routeName}, ` : '';
  const lanes = seg.throughLanes ? `, ${seg.throughLanes} lanes` : '';
  return `${seg.aadt.toLocaleString('en-US')} vehicles/day on ${name}a ${seg.functionalClassLabel.toLowerCase()}${lanes}, ${seg.distanceFeet.toLocaleString('en-US')} ft away`;
}

async function fetchTrafficCountsRecon(
  lat: number,
  lng: number,
  state: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<TrafficCountData>> {
  if (!/^[A-Z]{2}$/.test(state)) {
    return unavailable(TRAFFIC_ENV_KEY, TRAFFIC_LABEL, 'Traffic counts need a U.S. state from the geocoded address.');
  }
  try {
    const { data } = await fetchTrafficCounts(lat, lng, state, { fetchImpl });
    const near = data.busiestWithin500Ft;
    const message = near
      ? `Busiest counted road within 500 ft: ${describeRoadSegment(near)} (HPMS ${data.dataYear}).`
      : data.nearestCountedRoad
        ? `No road with a published count within 500 ft. Nearest counted road: ${describeRoadSegment(data.nearestCountedRoad)} (HPMS ${data.dataYear}).`
        : `No road with a published count within a quarter mile (HPMS ${data.dataYear}). Count cars on the site visit.`;
    return { status: 'live', envKey: TRAFFIC_ENV_KEY, label: TRAFFIC_LABEL, message, data };
  } catch {
    return unavailable(
      TRAFFIC_ENV_KEY,
      TRAFFIC_LABEL,
      'USDOT road traffic service did not respond. Check the state DOT traffic count map.'
    );
  }
}

const FLOOD_ENV_KEY = 'NONE (FEMA NFHL is keyless)';
const FLOOD_LABEL = 'FEMA Flood Zone (NFHL)';

async function fetchFloodZoneRecon(
  lat: number,
  lng: number,
  address: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<FloodZoneData>> {
  try {
    const { data } = await fetchFemaFloodZone(lat, lng, { address, fetchImpl });
    const zoneText = data.floodZone
      ? `Zone ${data.floodZone}${data.firmPanel ? ` on FIRM panel ${data.firmPanel}` : ''}`
      : 'No digital flood map at this point';
    return {
      status: 'live',
      envKey: FLOOD_ENV_KEY,
      label: FLOOD_LABEL,
      message: `${zoneText}. ${data.riskLabel}.`,
      data,
    };
  } catch {
    return unavailable(
      FLOOD_ENV_KEY,
      FLOOD_LABEL,
      'FEMA flood map service did not respond. Check the FEMA Map Service Center before you set the offer.'
    );
  }
}

async function fetchHudSafmrRecon(
  zipCode: string,
  geography: CensusPointGeography | null | undefined,
  key: string,
  fetchImpl: typeof fetch
): Promise<DossierSourceEnvelope<HudSafmrData>> {
  const envKey = 'HUD_API_KEY';
  const label = 'HUD Fair Market Rent (county / ZIP SAFMR)';
  if (!key) {
    return notConfigured(envKey, label, 'county and ZIP-level apartment rent benchmarks');
  }
  if (!geography) {
    return unavailable(envKey, label, 'County could not be resolved for this address, so HUD rents were not looked up.');
  }

  try {
    const fmr = await fetchHudFairMarketRents({
      stateFips: geography.stateFips,
      countyFips: geography.countyFips,
      countySubdivisionFips: geography.countySubdivisionFips,
      zipCode,
      apiKey: key,
      fetchImpl,
    });
    return {
      status: 'live',
      envKey,
      label,
      message:
        fmr.areaType === 'small_area_zip'
          ? `Live HUD FY${fmr.fiscalYear ?? ''} Small Area FMR for ZIP ${fmr.zipCode}.`
          : `Live HUD FY${fmr.fiscalYear ?? ''} Fair Market Rent for ${fmr.areaName}.`,
      data: {
        zipCode,
        areaName: fmr.areaName,
        areaType: fmr.areaType,
        year: fmr.fiscalYear ?? '',
        efficiency: fmr.efficiency ?? 0,
        oneBr: fmr.oneBr ?? 0,
        twoBr: fmr.twoBr ?? 0,
        threeBr: fmr.threeBr ?? 0,
        fourBr: fmr.fourBr ?? 0,
      },
    };
  } catch (err) {
    return unavailable(
      envKey,
      label,
      err instanceof HudFmrError ? err.message : `HUD FMR lookup failed (${err instanceof Error ? err.message : 'timeout'}).`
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
  const label = 'Serving Electric Utility (NREL)';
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
      message: `Serving utility identified: ${out?.utility_name || 'local utility'}. Rate figures are NREL's ${NREL_RATE_DATA_YEAR} averages; use the current EIA state rate or the store's bills for underwriting.`,
      data: {
        utilityName: out?.utility_name || 'Local Electric Utility',
        commercialElectricCentsKwh,
        residentialElectricCentsKwh,
        industrialElectricCentsKwh,
        rateDataYear: NREL_RATE_DATA_YEAR,
        sourceNote: `NREL Utility Rates v3 (utility identification; ${NREL_RATE_DATA_YEAR} average rates)`,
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
        'Configured and ready. Click "Run Retail NNN & Parcel Research" to query public comps on demand.',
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
  const mapsKeys = Array.from(
    new Set(
      [...(keys.googleMapsApiKeys ?? []), keys.googleMapsApiKey ?? '']
        .map((k) => (k ?? '').trim())
        .filter(Boolean)
    )
  );
  const mapsKey = mapsKeys[0] ?? '';
  const streetViewKey = keys.streetViewStaticApiKey?.trim() || mapsKey;
  const staticMapKey = keys.mapsStaticApiKey?.trim() || mapsKey;
  const aerialKey = keys.aerialViewApiKey?.trim() || '';
  const censusKey = keys.censusApiKey?.trim() || '';

  // Step 1: Geocode, 1/3/5-mile competitor scan, Census geography and ACS trade-area rings
  const cleanbi = await runLiveCleanbiLookup(address, {
    apiKeys: mapsKeys,
    censusApiKey: censusKey,
    fetchImpl,
  });
  const formattedAddress = cleanbi.formattedAddress || address.trim();
  const parsedAddr = parseUsAddressParts(formattedAddress);
  const coords = cleanbi.coordinates;
  const census = buildCensusEnvelopeFromTradeArea(cleanbi.tradeArea, parsedAddr.zipCode, Boolean(censusKey));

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
      census,
      hudSafmr: await fetchHudSafmrRecon(
        parsedAddr.zipCode,
        cleanbi.censusGeography,
        keys.hudApiKey?.trim() || '',
        fetchImpl
      ),
      walkScore: notConfigured('WALK_SCORE_API_KEY', 'Walk & Transit Score', 'walkability scores'),
      utilityRates: notConfigured('UTILITY_RATE_API_KEY', 'Serving Electric Utility (NREL)', 'utility identification'),
      attomParcel: await fetchAttomParcelRecon(
        parsedAddr,
        keys.attomApiKey?.trim() || '',
        fetchImpl
      ),
      floodZone: unavailable(
        FLOOD_ENV_KEY,
        FLOOD_LABEL,
        'Flood zone needs a geocoded address. Check the FEMA Map Service Center by hand.'
      ),
      trafficCounts: unavailable(
        TRAFFIC_ENV_KEY,
        TRAFFIC_LABEL,
        'Traffic counts need a geocoded address.'
      ),
      stateEnergyRates: buildStateEnergyRates(parsedAddr.state, null),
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
    hudSafmr,
    walkScore,
    utilityRates,
    attomParcel,
    perplexityResearch,
    eiaRates,
    floodZone,
    trafficCounts,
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
    fetchHudSafmrRecon(
      parsedAddr.zipCode,
      cleanbi.censusGeography,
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
    /^[A-Z]{2}$/.test(parsedAddr.state)
      ? fetchCommercialUtilityRates(parsedAddr.state, { fetchImpl }).catch(() => null)
      : Promise.resolve(null),
    fetchFloodZoneRecon(coords.lat, coords.lng, formattedAddress, fetchImpl),
    fetchTrafficCountsRecon(coords.lat, coords.lng, parsedAddr.state, fetchImpl),
  ]);

  // Price the roof's solar output at the current EIA commercial rate for the state
  // (published EIA state baseline when the live EIA feed is unavailable)
  const stateEnergyRates = buildStateEnergyRates(parsedAddr.state, eiaRates?.data ?? null);
  const eiaCents = stateEnergyRates?.electricCentsPerKwh;
  if (solar.status === 'live' && solar.data && typeof eiaCents === 'number' && eiaCents > 0) {
    solar.data.estimatedAnnualUtilityOffsetUsd = Math.round(solar.data.yearlyEnergyKwh * (eiaCents / 100));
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
    floodZone,
    trafficCounts,
    stateEnergyRates,
    perplexityResearch,
  };
}
