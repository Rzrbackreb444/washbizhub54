/**
 * Server-side Google Maps Platform geocoding and Places API (New) competitor
 * enrichment for CLEANBI™ location grades.
 *
 * Uses REST Geocoding API and Places API (New) Text Search (`places:searchText`)
 * with explicit X-Goog-FieldMask headers and non-laundromat contractor filtering.
 * Docs:
 * - https://developers.google.com/maps/documentation/geocoding/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio
 * - https://developers.google.com/maps/documentation/places/web-service/text-search?utm_campaign=gmp_mcp_codeassist_v1_aistudio
 */

import {
  evaluateAddressFreeGrade,
  scoreToFreeGrade,
  type FreeGradeResult,
} from '../src/engines/cleanbi-free-grade.ts';
import type { CensusDemographicsResult } from '../shared/schemas/underwritingIntel.ts';
import {
  fetchTractDemographics,
  geocodeAddressWithCensus,
} from './services/censusService.ts';
import {
  fetchTradeAreaDemographics,
  ringFor,
  type TradeAreaDemographics,
} from './services/tradeAreaDemographics.ts';
import { lookupCensusGeography, type CensusPointGeography } from './services/censusGeography.ts';
import { getStateMarketCalibration } from '../shared/data/usMarketCalibration.ts';

export interface GeoCoordinates {
  lat: number;
  lng: number;
}

export interface NearbyCompetitor {
  placeId: string;
  name: string;
  formattedAddress: string;
  distanceMiles: number;
  rating: number | null;
  userRatingCount: number | null;
  businessStatus: string;
  lat: number;
  lng: number;
}

export interface CompetitorRadiusCounts {
  within1Mile: number;
  within3Miles: number;
  within5Miles: number;
}

export type CleanbiEnrichmentMode =
  | 'live_google_maps'
  | 'fallback_no_key'
  | 'fallback_api_error';

export interface CleanbiLiveDataSources {
  googleMaps: boolean;
  censusAcs: boolean;
}

/**
 * How precisely the address resolved. `area` means Google only matched a ZIP,
 * city or region centroid, so radius counts and ring demographics describe the
 * area around that centroid rather than a storefront.
 */
export type LocationPrecision = 'rooftop' | 'street' | 'place' | 'area' | 'census_street';

export interface CompetitorScanMeta {
  pagesFetched: number;
  /** true when Google still had more results after the page limit (counts are a floor) */
  capped: boolean;
  serviceAreaOnlyExcluded: number;
}

export interface CleanbiLiveLookupResponse {
  enrichmentMode: CleanbiEnrichmentMode;
  statusMessage: string;
  formattedAddress: string;
  coordinates: GeoCoordinates | null;
  radiusCounts: CompetitorRadiusCounts | null;
  competitors: NearbyCompetitor[];
  gradeResult: FreeGradeResult;
  censusDemographics?: CensusDemographicsResult | null;
  /** 1-mile and 3-mile ACS block-group trade-area demographics */
  tradeArea?: TradeAreaDemographics | null;
  /** Census geographies for the point (county, town, tract, block group) */
  censusGeography?: CensusPointGeography | null;
  locationPrecision?: LocationPrecision | null;
  competitorScan?: CompetitorScanMeta | null;
  liveSources?: CleanbiLiveDataSources;
}

export interface LiveCleanbiLookupOptions {
  apiKeys?: Array<string | undefined | null>;
  censusApiKey?: string;
  fetchImpl?: typeof fetch;
}

interface RawNearbyPlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
  types?: string[];
  pureServiceAreaBusiness?: boolean;
}

const EARTH_RADIUS_MILES = 3958.7613;

const NON_LAUNDROMAT_SERVICE_RE =
  /(\bcarpet\b|\bgutter\b|\binsulation\b|\bduct\b|\bpressure\s*wash|\broof\b|\bwindow\s*clean|\bjanitorial\b|\bmaid\b|\bhouse\s*clean|\bhome\s*clean|\boffice\s*clean|\bcommercial\s*clean|\bauto\s*detail|\bcar\s*wash|\bpest\b|\bplumb|\bhvac\b|\brestoration\b|\bchimney\b|\bpool\s*clean|\bjunk\b|\bhandyman\b|\bcontractor\b|\brug\s*clean|\bupholstery\b|\bcleaning\s*service|\buniform\s*rental|\blinen\s*supply|\bshoe\s*repair|\btailor|\balteration)/i;

const DRY_CLEAN_ONLY_RE = /\bdry\s*clean/i;
const SELF_SERVE_LAUNDRY_RE = /(\blaundromat\b|\blaundry\b|\bwash\b|\bcoin\b|\bsuds\b|\bspin\b|\bwashateria\b|\blavanderia\b)/i;

/**
 * Resolves deduplicated Google Maps API key candidates, prioritizing
 * VITE_GOOGLE_MAPS_API_KEY (provisioned via AI Studio Maps setup) before
 * falling back to GOOGLE_MAPS_API_KEY.
 */
export function resolveMapsApiKeyCandidates(
  env: Record<string, string | undefined> = process.env
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [env.VITE_GOOGLE_MAPS_API_KEY, env.GOOGLE_MAPS_API_KEY]) {
    const trimmed = (raw ?? '').trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * Excludes home/building cleaning contractors, uniform/linen depots, and dry-cleaner-only
 * storefronts that occasionally carry a generic `laundry` type in Places.
 */
export function isLikelyLaundromat(name: string): boolean {
  const normalized = name.trim();
  if (!normalized) return false;
  if (NON_LAUNDROMAT_SERVICE_RE.test(normalized)) return false;
  if (DRY_CLEAN_ONLY_RE.test(normalized) && !SELF_SERVE_LAUNDRY_RE.test(normalized)) {
    return false;
  }
  return true;
}

/**
 * Great-circle distance in statute miles between two WGS84 coordinates.
 */
export function haversineMiles(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_MILES * c).toFixed(2));
}

function normalizeStreetPrefix(address: string | undefined): string {
  if (!address) return '';
  const firstPart = address.split(',')[0] ?? '';
  return firstPart
    .toLowerCase()
    .replace(/\b(suite|ste|unit|apt|#)\s*[a-z0-9-]+/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export interface BucketCompetitorsOptions {
  /** Radius in miles within which a Places pin is treated as the subject laundromat itself (default 0.06 mi ~315 ft) */
  excludeSubjectRadiusMiles?: number;
  /** Optional formatted address of the subject property to catch same-address pins up to 0.12 mi */
  subjectAddress?: string;
}

export function bucketCompetitorsByRadius(
  origin: GeoCoordinates,
  rawPlaces: RawNearbyPlace[],
  options: BucketCompetitorsOptions = {}
): {
  competitors: NearbyCompetitor[];
  radiusCounts: CompetitorRadiusCounts;
  serviceAreaOnlyExcluded: number;
} {
  const competitors: NearbyCompetitor[] = [];
  const seenIds = new Set<string>();
  const subjectRadius = options.excludeSubjectRadiusMiles ?? 0.06;
  const subjectStreetNorm = normalizeStreetPrefix(options.subjectAddress);
  let serviceAreaOnlyExcluded = 0;

  for (const place of rawPlaces) {
    if (place.businessStatus === 'CLOSED_PERMANENTLY') continue;
    // Pickup-and-delivery-only operators have no storefront customers can walk into
    if (place.pureServiceAreaBusiness === true) {
      serviceAreaOnlyExcluded += 1;
      continue;
    }
    const lat = place.location?.latitude;
    const lng = place.location?.longitude;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;

    const name = String(place.displayName?.text ?? 'Nearby Laundromat').trim();
    if (!isLikelyLaundromat(name)) continue;

    const distanceMiles = haversineMiles(origin.lat, origin.lng, lat, lng);
    if (distanceMiles > 5.0) continue;

    // Never count the subject laundromat itself as a competitor
    if (distanceMiles < subjectRadius) continue;
    const placeAddress = String(place.formattedAddress ?? '').trim();
    if (
      subjectStreetNorm.length >= 6 &&
      distanceMiles <= 0.12 &&
      normalizeStreetPrefix(placeAddress) === subjectStreetNorm
    ) {
      continue;
    }

    const placeId = String(place.id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`);
    if (seenIds.has(placeId)) continue;
    seenIds.add(placeId);

    competitors.push({
      placeId,
      name,
      formattedAddress: placeAddress,
      distanceMiles,
      rating: typeof place.rating === 'number' ? Number(place.rating.toFixed(1)) : null,
      userRatingCount:
        typeof place.userRatingCount === 'number' ? Math.round(place.userRatingCount) : null,
      businessStatus: String(place.businessStatus ?? 'OPERATIONAL'),
      lat,
      lng,
    });
  }

  competitors.sort((a, b) => a.distanceMiles - b.distanceMiles);

  const radiusCounts: CompetitorRadiusCounts = {
    within1Mile: competitors.filter((c) => c.distanceMiles <= 1.0).length,
    within3Miles: competitors.filter((c) => c.distanceMiles <= 3.0).length,
    within5Miles: competitors.length,
  };

  return { competitors, radiusCounts, serviceAreaOnlyExcluded };
}

/**
 * Integrates verified Google Places competitor saturation and live U.S. Census
 * ACS 5-Year tract demographics into the CLEANBI™ grade.
 */
export function computeEnrichedCleanbiGrade(
  formattedAddress: string,
  baseGrade: FreeGradeResult,
  radiusCounts: CompetitorRadiusCounts | null,
  competitors: NearbyCompetitor[],
  censusDemographics?: CensusDemographicsResult | null,
  tradeArea?: TradeAreaDemographics | null
): FreeGradeResult {
  // Demand inputs, best source first: 1-mile ACS block-group ring, then the store's census tract,
  // then the state benchmark baked into the base grade.
  const ring1 = ringFor(tradeArea, 1);
  const ringRenter = ring1?.renterOccupiedPct ?? null;
  const ringIncome = ring1?.medianHouseholdIncome ?? null;
  const renterDensityPercent =
    ringRenter !== null
      ? Math.round(ringRenter)
      : censusDemographics
        ? Math.round(censusDemographics.renterOccupiedPct)
        : baseGrade.renterDensityPercent;
  const medianHouseholdIncome =
    ringIncome !== null
      ? ringIncome
      : censusDemographics
        ? censusDemographics.medianHouseholdIncome
        : baseGrade.medianHouseholdIncome;
  const population1Mile = ring1 && ring1.population > 0 ? ring1.population : null;
  // Each figure is live only if it came from ACS; a ring can exist while ACS suppresses its income.
  const renterIsLive = ringRenter !== null || Boolean(censusDemographics);
  const incomeIsLive =
    ringIncome !== null || Boolean(censusDemographics && censusDemographics.medianHouseholdIncome > 0);
  const demandIsLive = renterIsLive && incomeIsLive;

  const competitorsWithin1_5Miles = radiusCounts
    ? competitors.filter((c) => c.distanceMiles <= 1.5).length
    : baseGrade.competitorsWithin1_5Miles;

  const stateCal = getStateMarketCalibration(formattedAddress);
  const stateRenterBase = stateCal?.baselineRenterPct ?? 44;
  const stateIncomeBase = stateCal?.baselineMedianIncome ?? 72_000;
  const isUrbanCoastal = stateCal?.marketArchetype === 'urban_coastal';

  let score = 54;

  // Renter share weighting calibrated across dense urban coastal AND suburban/regional corridors
  let absRenterPts = 5;
  if (renterDensityPercent >= 65) absRenterPts = 22;
  else if (renterDensityPercent >= 55) absRenterPts = 19;
  else if (renterDensityPercent >= 45) absRenterPts = 15;
  else if (renterDensityPercent >= 35) absRenterPts = 11;
  else if (renterDensityPercent >= 26) absRenterPts = 8;

  let relRenterPts = absRenterPts;
  if (!isUrbanCoastal) {
    const renterDelta = renterDensityPercent - stateRenterBase;
    if (renterDelta >= 14) relRenterPts = 22;
    else if (renterDelta >= 6) relRenterPts = 19;
    else if (renterDelta >= 0) relRenterPts = 16;
    else if (renterDelta >= -7) relRenterPts = 12;
    else if (renterDelta >= -14) relRenterPts = 9;
    else relRenterPts = 6;
  }
  score += Math.max(absRenterPts, relRenterPts);

  // Household income band calibrated against BOTH national floor and state cost-of-living median
  const incomeRatioVsState = medianHouseholdIncome / stateIncomeBase;
  if (
    (medianHouseholdIncome >= 38000 && medianHouseholdIncome <= 75000) ||
    (incomeRatioVsState >= 0.65 && incomeRatioVsState <= 1.15)
  ) {
    score += 14;
  } else if (
    (medianHouseholdIncome > 75000 && medianHouseholdIncome <= 95000) ||
    (incomeRatioVsState > 1.15 && incomeRatioVsState <= 1.38)
  ) {
    score += 10;
  } else if (medianHouseholdIncome < 38000 || incomeRatioVsState < 0.65) {
    score += 9;
  } else {
    score += 5;
  }

  // Verified live competition adjustment across 1-mile & 3-mile trade zones
  if (radiusCounts) {
    if (radiusCounts.within1Mile <= 1 && radiusCounts.within3Miles <= 4) score += 12;
    else if (radiusCounts.within1Mile <= 2 && radiusCounts.within3Miles <= 7) score += 7;
    else if (radiusCounts.within1Mile <= 4) score += 1;
    else score -= 5;
  } else if (competitorsWithin1_5Miles === null) {
    // No live competitor scan: neutral (no points either way)
    score += 4;
  } else if (competitorsWithin1_5Miles <= 2) {
    score += 8;
  } else if (competitorsWithin1_5Miles <= 4) {
    score += 4;
  } else {
    score -= 2;
  }

  // Real 1-mile population from ACS block groups; no points when it is unknown
  const popTarget = stateCal?.marketArchetype === 'rural_regional' ? 14_000 : 24_000;
  if (population1Mile !== null && population1Mile >= popTarget) score += 4;
  else if (population1Mile !== null && population1Mile >= Math.round(popTarget * 0.75)) score += 2;

  const clampedScore = Math.max(55, Math.min(96, score));
  const grade = scoreToFreeGrade(clampedScore);

  const closest = competitors[0];
  const tractSuffix = ring1
    ? ` ${tradeArea?.vintageLabel ?? 'ACS'} 1-mile ring: ${ring1.population.toLocaleString('en-US')} residents, ${ring1.renterOccupiedPct ?? '?'}% renters, ${ring1.medianHouseholdIncome !== null ? `$${ring1.medianHouseholdIncome.toLocaleString('en-US')}${ring1.medianHouseholdIncomeIsTopCoded ? '+' : ''}` : 'n/a'} median income.`
    : censusDemographics
      ? ` ${censusDemographics.vintage} Tract ${censusDemographics.tractFips}: ${censusDemographics.renterOccupiedPct.toFixed(1)}% renters, $${censusDemographics.medianHouseholdIncome.toLocaleString('en-US')} median income.`
      : '';

  const marketSignal = radiusCounts
    ? (radiusCounts.within1Mile <= 1
        ? `Low immediate saturation (${radiusCounts.within1Mile} competitor within 1 mi; ${radiusCounts.within3Miles} within 3 mi).`
        : radiusCounts.within1Mile <= 3
          ? `Balanced local competition (${radiusCounts.within1Mile} within 1 mi, ${radiusCounts.within3Miles} within 3 mi); lease terms and machine mix will decide the multiple.`
          : `Dense competitor cluster (${radiusCounts.within1Mile} stores within 1 mi, ${radiusCounts.within5Miles} within 5 mi); audit vend prices and parking before offering.`) + tractSuffix
    : `${baseGrade.marketSignal}${tractSuffix}`;

  const verifyNext: string[] = [
    'Request 24 months of municipal water & sewer bills to cross-check seller-claimed turns per day.',
    closest && radiusCounts
      ? `Mystery-shop ${closest.name} (${closest.distanceMiles.toFixed(1)} mi away) and the ${radiusCounts.within3Miles} stores within 3 miles for vend pricing, parking, and card-readiness.`
      : 'Confirm remaining lease term (target 10+ years with options) and keep total rent under 20% of gross.',
    'Inspect boiler age, drain capacity, and washer extract G-force before locking an offer price.',
  ];

  return {
    ...baseGrade,
    normalizedAddress: formattedAddress,
    grade,
    score: clampedScore,
    renterDensityPercent,
    medianHouseholdIncome,
    competitorsWithin1_5Miles,
    estimatedPopulation1Mile: population1Mile ?? baseGrade.estimatedPopulation1Mile,
    // 'live' describes the renter % and income figures, so only live Census data earns it;
    // a competitor scan alone does not make state-average demographics address-specific.
    dataBasis: demandIsLive ? 'live' : baseGrade.dataBasis,
    renterIsLive,
    incomeIsLive,
    marketSignal,
    verifyNext,
  };
}

interface SingleKeyMapsAttempt {
  ok: boolean;
  coordinates: GeoCoordinates | null;
  formattedAddress: string;
  precision: LocationPrecision | null;
  competitors: NearbyCompetitor[];
  radiusCounts: CompetitorRadiusCounts | null;
  scan: CompetitorScanMeta | null;
  errorMessage: string;
  retryableAuthError: boolean;
}

const PLACES_FIELD_MASK =
  'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.businessStatus,places.types,places.pureServiceAreaBusiness,nextPageToken';
const MAX_PLACES_PAGES = 3; // Google returns at most 60 results (3 pages of 20)

/**
 * Bounding rectangle that contains a circle of `radiusMiles` (Text Search only
 * accepts rectangles as a hard restriction; distances are filtered exactly afterwards).
 */
export function boundingRectangle(center: GeoCoordinates, radiusMiles: number) {
  const dLat = radiusMiles / 69.0;
  const dLng = radiusMiles / (69.172 * Math.max(0.01, Math.cos((center.lat * Math.PI) / 180)));
  return {
    low: { latitude: center.lat - dLat, longitude: center.lng - dLng },
    high: { latitude: center.lat + dLat, longitude: center.lng + dLng },
  };
}

function precisionFromGoogleGeocode(locationType: string | undefined, types: string[] | undefined): LocationPrecision {
  const t = new Set(types ?? []);
  if (t.has('street_address') || t.has('premise') || t.has('subpremise') || t.has('establishment')) {
    return locationType === 'ROOFTOP' ? 'rooftop' : 'street';
  }
  if (locationType === 'ROOFTOP') return 'rooftop';
  if (locationType === 'RANGE_INTERPOLATED') return 'street';
  return 'area';
}

async function attemptGoogleMapsWithKey(
  cleanedAddress: string,
  baseFormattedAddress: string,
  key: string,
  fetchImpl: typeof fetch
): Promise<SingleKeyMapsAttempt> {
  // 1. Geocode the U.S. address via Google Geocoding API
  const geocodeParams = new URLSearchParams({
    address: cleanedAddress,
    components: 'country:US',
    key,
  });
  const geocodeResp = await fetchImpl(
    `https://maps.googleapis.com/maps/api/geocode/json?${geocodeParams.toString()}`
  );

  let lat: number | undefined;
  let lng: number | undefined;
  let formattedAddress = baseFormattedAddress;
  let precision: LocationPrecision | null = null;
  let geocodeStatus = '';
  let geocodeErrorMessage = '';

  if (geocodeResp.ok) {
    const geocodeJson = (await geocodeResp.json()) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        formatted_address?: string;
        types?: string[];
        geometry?: { location?: { lat?: number; lng?: number }; location_type?: string };
      }>;
    };
    geocodeStatus = geocodeJson.status || '';
    geocodeErrorMessage = geocodeJson.error_message || '';
    const topGeo = geocodeJson.results?.[0];
    if (geocodeStatus === 'OK' && topGeo?.geometry?.location) {
      lat = topGeo.geometry.location.lat;
      lng = topGeo.geometry.location.lng;
      formattedAddress = topGeo.formatted_address?.trim() || baseFormattedAddress;
      precision = precisionFromGoogleGeocode(topGeo.geometry.location_type, topGeo.types);
    }
  } else {
    geocodeStatus = `HTTP_${geocodeResp.status}`;
  }

  // Fallback to Places API (New) text search if Geocoding API isn't enabled or denied on this key
  let placesGeoErr = '';
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    const geoFallbackResp = await fetchImpl(
      'https://places.googleapis.com/v1/places:searchText',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'places.formattedAddress,places.location',
        },
        body: JSON.stringify({
          textQuery: cleanedAddress,
          pageSize: 1,
          regionCode: 'US',
        }),
      }
    );

    if (geoFallbackResp.ok) {
      const fbJson = (await geoFallbackResp.json()) as {
        places?: Array<{
          formattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
        }>;
      };
      const first = fbJson.places?.[0];
      if (
        typeof first?.location?.latitude === 'number' &&
        typeof first?.location?.longitude === 'number'
      ) {
        lat = first.location.latitude;
        lng = first.location.longitude;
        formattedAddress = first.formattedAddress?.trim() || baseFormattedAddress;
        precision = 'place';
      }
    } else {
      placesGeoErr = (await geoFallbackResp.text().catch(() => '')).slice(0, 200);
    }
  }

  if (typeof lat !== 'number' || typeof lng !== 'number') {
    const combinedMsg = `Google Geocoding status "${geocodeStatus || 'UNKNOWN'}"${
      geocodeErrorMessage ? `: ${geocodeErrorMessage}` : ''
    }${placesGeoErr ? ` (Places fallback: ${placesGeoErr})` : ''}`;
    return {
      ok: false,
      coordinates: null,
      formattedAddress: baseFormattedAddress,
      precision: null,
      competitors: [],
      radiusCounts: null,
      scan: null,
      errorMessage: combinedMsg,
      retryableAuthError:
        geocodeStatus === 'REQUEST_DENIED' ||
        geocodeStatus === 'HTTP_403' ||
        /disabled|denied|invalid|permission/i.test(`${geocodeErrorMessage} ${placesGeoErr}`),
    };
  }

  const coordinates: GeoCoordinates = { lat, lng };

  // 2. Places API (New) Text Search for laundromats, restricted to a box around the 5-mile circle,
  //    nearest first, following page tokens so dense metros are not capped at 20 stores.
  const rawPlaces: RawNearbyPlace[] = [];
  let pageToken: string | undefined;
  let pagesFetched = 0;
  let capped = false;
  const restriction = { rectangle: boundingRectangle(coordinates, 5) };

  while (pagesFetched < MAX_PLACES_PAGES) {
    const placesResp = await fetchImpl('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': PLACES_FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: 'laundromat',
        pageSize: 20,
        rankPreference: 'DISTANCE',
        regionCode: 'US',
        locationRestriction: restriction,
        ...(pageToken ? { pageToken } : {}),
      }),
    });

    if (!placesResp.ok) {
      if (pagesFetched > 0) {
        // Keep what we have; mark the count as a floor
        capped = true;
        break;
      }
      const errSnippet = (await placesResp.text().catch(() => '')).slice(0, 200);
      return {
        ok: false,
        coordinates,
        formattedAddress,
        precision,
        competitors: [],
        radiusCounts: null,
        scan: null,
        errorMessage: `Address geocoded, but Google Places API (New) returned HTTP ${placesResp.status}${
          errSnippet ? `: ${errSnippet}` : ''
        }`,
        retryableAuthError: placesResp.status === 403 || /disabled|denied|permission/i.test(errSnippet),
      };
    }

    const placesJson = (await placesResp.json()) as { places?: RawNearbyPlace[]; nextPageToken?: string };
    pagesFetched += 1;
    rawPlaces.push(...(placesJson.places ?? []));
    pageToken = placesJson.nextPageToken || undefined;
    if (!pageToken) break;
    if (pagesFetched >= MAX_PLACES_PAGES) capped = true;
  }

  const { competitors, radiusCounts, serviceAreaOnlyExcluded } = bucketCompetitorsByRadius(
    coordinates,
    rawPlaces,
    { subjectAddress: formattedAddress }
  );

  return {
    ok: true,
    coordinates,
    formattedAddress,
    precision,
    competitors,
    radiusCounts,
    scan: { pagesFetched, capped, serviceAreaOnlyExcluded },
    errorMessage: '',
    retryableAuthError: false,
  };
}

export async function runLiveCleanbiLookup(
  rawAddress: string,
  apiKeyOrOptions?: string | LiveCleanbiLookupOptions,
  fetchImplArg?: typeof fetch
): Promise<CleanbiLiveLookupResponse> {
  const cleaned = rawAddress.trim().replace(/\s+/g, ' ');
  const baseGrade = evaluateAddressFreeGrade(cleaned);

  const opts: LiveCleanbiLookupOptions =
    typeof apiKeyOrOptions === 'string' || apiKeyOrOptions === undefined
      ? { apiKeys: apiKeyOrOptions ? [apiKeyOrOptions] : [], fetchImpl: fetchImplArg }
      : apiKeyOrOptions;

  const fetchImpl = opts.fetchImpl ?? fetchImplArg ?? fetch;
  const censusApiKey = opts.censusApiKey?.trim() || '';

  const candidateKeys: string[] = [];
  const seenKeys = new Set<string>();
  for (const raw of opts.apiKeys ?? []) {
    const trimmed = (raw ?? '').trim();
    if (trimmed && !seenKeys.has(trimmed)) {
      seenKeys.add(trimmed);
      candidateKeys.push(trimmed);
    }
  }

  let mapsSuccess: SingleKeyMapsAttempt | null = null;
  let lastMapsError = '';
  let fallbackCoordinates: GeoCoordinates | null = null;
  let fallbackFormattedAddress = baseGrade.normalizedAddress;
  let fallbackPrecision: LocationPrecision | null = null;

  for (const key of candidateKeys) {
    try {
      const attempt = await attemptGoogleMapsWithKey(
        cleaned,
        baseGrade.normalizedAddress,
        key,
        fetchImpl
      );
      if (attempt.ok) {
        mapsSuccess = attempt;
        break;
      }
      lastMapsError = attempt.errorMessage;
      if (attempt.coordinates) {
        fallbackCoordinates = attempt.coordinates;
        fallbackFormattedAddress = attempt.formattedAddress;
        fallbackPrecision = attempt.precision;
      }
      if (!attempt.retryableAuthError) {
        break;
      }
    } catch (err) {
      lastMapsError = `Google Maps lookup failed (${
        err instanceof Error ? err.message : 'network error'
      })`;
    }
  }

  // Resolve coordinates even if Maps failed/unconfigured via the free U.S. Census Address Geocoder
  let coordinates = mapsSuccess?.coordinates ?? fallbackCoordinates;
  let formattedAddress = mapsSuccess?.formattedAddress ?? fallbackFormattedAddress;
  let locationPrecision: LocationPrecision | null = mapsSuccess?.precision ?? fallbackPrecision;

  if (!coordinates) {
    const censusGeo = await geocodeAddressWithCensus(cleaned, { fetchImpl });
    if (censusGeo) {
      coordinates = { lat: censusGeo.lat, lng: censusGeo.lng };
      formattedAddress = censusGeo.formattedAddress || formattedAddress;
      locationPrecision = 'census_street';
    }
  }

  // Census geography (county/town/tract/block group), trade-area rings and the tract profile, in parallel
  let censusDemographics: CensusDemographicsResult | null = null;
  let tradeArea: TradeAreaDemographics | null = null;
  let censusGeography: CensusPointGeography | null = null;
  if (coordinates) {
    const point = coordinates;
    censusGeography = await lookupCensusGeography(point.lat, point.lng, { fetchImpl });
    if (censusApiKey) {
      const [tractSettled, ringSettled] = await Promise.allSettled([
        fetchTractDemographics(point.lat, point.lng, { apiKey: censusApiKey, fetchImpl }),
        fetchTradeAreaDemographics(point.lat, point.lng, {
          apiKey: censusApiKey,
          fetchImpl,
          subjectBlockGroupGeoid: censusGeography?.blockGroupGeoid ?? null,
        }),
      ]);
      censusDemographics = tractSettled.status === 'fulfilled' ? tractSettled.value.data : null;
      tradeArea = ringSettled.status === 'fulfilled' ? ringSettled.value : null;
    }
  }

  const ring1 = ringFor(tradeArea, 1);
  const demandMsg = ring1
    ? ` + ${tradeArea?.vintageLabel} 1-mile ring (${ring1.population.toLocaleString('en-US')} residents, ${ring1.renterOccupiedPct ?? '?'}% renters, ${ring1.medianHouseholdIncome !== null ? `$${ring1.medianHouseholdIncome.toLocaleString('en-US')}` : 'n/a'} median income)`
    : censusDemographics
      ? ` + ${censusDemographics.vintage} Census tract (${censusDemographics.renterOccupiedPct.toFixed(1)}% renters, $${censusDemographics.medianHouseholdIncome.toLocaleString('en-US')} income)`
      : '';
  const precisionNote =
    locationPrecision === 'area'
      ? ' Address matched only to an area centroid (ZIP/city), so radius figures describe that area, not a storefront.'
      : '';

  if (mapsSuccess) {
    const enrichedGrade = computeEnrichedCleanbiGrade(
      formattedAddress,
      baseGrade,
      mapsSuccess.radiusCounts,
      mapsSuccess.competitors,
      censusDemographics,
      tradeArea
    );
    const capNote = mapsSuccess.scan?.capped ? ' (Google result limit reached; counts are a minimum)' : '';

    return {
      enrichmentMode: 'live_google_maps',
      statusMessage: `Verified via Google Maps Geocoding & Places API (New): ${mapsSuccess.radiusCounts!.within1Mile} within 1 mi · ${mapsSuccess.radiusCounts!.within3Miles} within 3 mi · ${mapsSuccess.radiusCounts!.within5Miles} within 5 mi${capNote}${demandMsg}.${precisionNote}`,
      formattedAddress,
      coordinates,
      radiusCounts: mapsSuccess.radiusCounts,
      competitors: mapsSuccess.competitors,
      gradeResult: enrichedGrade,
      censusDemographics,
      tradeArea,
      censusGeography,
      locationPrecision,
      competitorScan: mapsSuccess.scan,
      liveSources: {
        googleMaps: true,
        censusAcs: Boolean(censusDemographics || tradeArea),
      },
    };
  }

  const enrichedFallbackGrade =
    censusDemographics || tradeArea
      ? computeEnrichedCleanbiGrade(formattedAddress, baseGrade, null, [], censusDemographics, tradeArea)
      : { ...baseGrade, normalizedAddress: formattedAddress };

  if (candidateKeys.length === 0) {
    return {
      enrichmentMode: 'fallback_no_key',
      statusMessage: demandMsg
        ? `GOOGLE_MAPS_API_KEY is not configured on the server; competitor counts are unavailable. Scored with${demandMsg.replace(/^ \+/, '')}.`
        : 'GOOGLE_MAPS_API_KEY is not configured on the server. Showing the state benchmark grade; configure GOOGLE_MAPS_API_KEY to enable live geocoding and 1/3/5-mile competitor verification.',
      formattedAddress,
      coordinates,
      radiusCounts: null,
      competitors: [],
      gradeResult: enrichedFallbackGrade,
      censusDemographics,
      tradeArea,
      censusGeography,
      locationPrecision,
      competitorScan: null,
      liveSources: {
        googleMaps: false,
        censusAcs: Boolean(censusDemographics || tradeArea),
      },
    };
  }

  return {
    enrichmentMode: 'fallback_api_error',
    statusMessage: demandMsg
      ? `${lastMapsError}. Competitor counts are unavailable; scored with${demandMsg.replace(/^ \+/, '')}.`
      : `${lastMapsError}. Showing the state benchmark grade.`,
    formattedAddress,
    coordinates,
    radiusCounts: null,
    competitors: [],
    gradeResult: enrichedFallbackGrade,
    censusDemographics,
    tradeArea,
    censusGeography,
    locationPrecision,
    competitorScan: null,
    liveSources: {
      googleMaps: false,
      censusAcs: Boolean(censusDemographics || tradeArea),
    },
  };
}
