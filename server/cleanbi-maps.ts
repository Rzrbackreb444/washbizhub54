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

export interface CleanbiLiveLookupResponse {
  enrichmentMode: CleanbiEnrichmentMode;
  statusMessage: string;
  formattedAddress: string;
  coordinates: GeoCoordinates | null;
  radiusCounts: CompetitorRadiusCounts | null;
  competitors: NearbyCompetitor[];
  gradeResult: FreeGradeResult;
  censusDemographics?: CensusDemographicsResult | null;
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
}

const EARTH_RADIUS_MILES = 3958.7613;
const FIVE_MILES_IN_METERS = 8047.0;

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
): { competitors: NearbyCompetitor[]; radiusCounts: CompetitorRadiusCounts } {
  const competitors: NearbyCompetitor[] = [];
  const seenIds = new Set<string>();
  const subjectRadius = options.excludeSubjectRadiusMiles ?? 0.06;
  const subjectStreetNorm = normalizeStreetPrefix(options.subjectAddress);

  for (const place of rawPlaces) {
    if (place.businessStatus === 'CLOSED_PERMANENTLY') continue;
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

  return { competitors, radiusCounts };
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
  censusDemographics?: CensusDemographicsResult | null
): FreeGradeResult {
  const renterDensityPercent = censusDemographics
    ? Math.round(censusDemographics.renterOccupiedPct)
    : baseGrade.renterDensityPercent;
  const medianHouseholdIncome = censusDemographics
    ? censusDemographics.medianHouseholdIncome
    : baseGrade.medianHouseholdIncome;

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
  } else if (competitorsWithin1_5Miles <= 2) {
    score += 8;
  } else if (competitorsWithin1_5Miles <= 4) {
    score += 4;
  } else {
    score -= 2;
  }

  const popTarget = stateCal?.marketArchetype === 'rural_regional' ? 14_000 : 24_000;
  if (baseGrade.estimatedPopulation1Mile >= popTarget) score += 4;
  else if (baseGrade.estimatedPopulation1Mile >= Math.round(popTarget * 0.75)) score += 2;

  const clampedScore = Math.max(55, Math.min(96, score));
  const grade = scoreToFreeGrade(clampedScore);

  const closest = competitors[0];
  const tractSuffix = censusDemographics
    ? ` Live ${censusDemographics.vintage} Tract ${censusDemographics.tractFips}: ${censusDemographics.renterOccupiedPct.toFixed(1)}% renters, $${censusDemographics.medianHouseholdIncome.toLocaleString('en-US')} median income.`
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
    marketSignal,
    verifyNext,
  };
}

interface SingleKeyMapsAttempt {
  ok: boolean;
  coordinates: GeoCoordinates | null;
  formattedAddress: string;
  competitors: NearbyCompetitor[];
  radiusCounts: CompetitorRadiusCounts | null;
  errorMessage: string;
  retryableAuthError: boolean;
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
  let geocodeStatus = '';
  let geocodeErrorMessage = '';

  if (geocodeResp.ok) {
    const geocodeJson = (await geocodeResp.json()) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        formatted_address?: string;
        geometry?: { location?: { lat?: number; lng?: number } };
      }>;
    };
    geocodeStatus = geocodeJson.status || '';
    geocodeErrorMessage = geocodeJson.error_message || '';
    const topGeo = geocodeJson.results?.[0];
    if (geocodeStatus === 'OK' && topGeo?.geometry?.location) {
      lat = topGeo.geometry.location.lat;
      lng = topGeo.geometry.location.lng;
      formattedAddress = topGeo.formatted_address?.trim() || baseFormattedAddress;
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
          maxResultCount: 1,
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
      competitors: [],
      radiusCounts: null,
      errorMessage: combinedMsg,
      retryableAuthError:
        geocodeStatus === 'REQUEST_DENIED' ||
        geocodeStatus === 'HTTP_403' ||
        /disabled|denied|invalid|permission/i.test(`${geocodeErrorMessage} ${placesGeoErr}`),
    };
  }

  const coordinates: GeoCoordinates = { lat, lng };

  // 2. Query Places API (New) Text Search for laundromats within 5 miles (8,047 meters)
  const placesResp = await fetchImpl(
    'https://places.googleapis.com/v1/places:searchText',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.businessStatus,places.types',
      },
      body: JSON.stringify({
        textQuery: 'laundromat',
        maxResultCount: 20,
        rankPreference: 'DISTANCE',
        locationBias: {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius: FIVE_MILES_IN_METERS,
          },
        },
      }),
    }
  );

  if (!placesResp.ok) {
    const errSnippet = (await placesResp.text().catch(() => '')).slice(0, 200);
    return {
      ok: false,
      coordinates,
      formattedAddress,
      competitors: [],
      radiusCounts: null,
      errorMessage: `Address geocoded, but Google Places API (New) returned HTTP ${placesResp.status}${
        errSnippet ? `: ${errSnippet}` : ''
      }`,
      retryableAuthError: placesResp.status === 403 || /disabled|denied|permission/i.test(errSnippet),
    };
  }

  const placesJson = (await placesResp.json()) as {
    places?: RawNearbyPlace[];
  };

  const { competitors, radiusCounts } = bucketCompetitorsByRadius(
    coordinates,
    placesJson.places ?? [],
    { subjectAddress: formattedAddress }
  );

  return {
    ok: true,
    coordinates,
    formattedAddress,
    competitors,
    radiusCounts,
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

  // Resolve coordinates even if Maps failed/unconfigured via free U.S. Census Address Geocoder
  let coordinates = mapsSuccess?.coordinates ?? fallbackCoordinates;
  let formattedAddress = mapsSuccess?.formattedAddress ?? fallbackFormattedAddress;

  if (!coordinates && censusApiKey) {
    const censusGeo = await geocodeAddressWithCensus(cleaned, { fetchImpl });
    if (censusGeo) {
      coordinates = { lat: censusGeo.lat, lng: censusGeo.lng };
      formattedAddress = censusGeo.formattedAddress || formattedAddress;
    }
  }

  // Pull live U.S. Census ACS 5-Year tract demographics whenever coordinates + CENSUS_API_KEY exist
  let censusDemographics: CensusDemographicsResult | null = null;
  if (coordinates && censusApiKey) {
    try {
      const res = await fetchTractDemographics(coordinates.lat, coordinates.lng, {
        apiKey: censusApiKey,
        fetchImpl,
      });
      censusDemographics = res.data;
    } catch {
      censusDemographics = null;
    }
  }

  if (mapsSuccess) {
    const enrichedGrade = computeEnrichedCleanbiGrade(
      formattedAddress,
      baseGrade,
      mapsSuccess.radiusCounts,
      mapsSuccess.competitors,
      censusDemographics
    );

    const censusMsg = censusDemographics
      ? ` + Live ${censusDemographics.vintage} Census ACS (${censusDemographics.renterOccupiedPct.toFixed(1)}% renters, $${censusDemographics.medianHouseholdIncome.toLocaleString('en-US')} income)`
      : '';

    return {
      enrichmentMode: 'live_google_maps',
      statusMessage: `Verified via Google Maps Geocoding & Places API (New): ${mapsSuccess.radiusCounts!.within1Mile} within 1 mi · ${mapsSuccess.radiusCounts!.within3Miles} within 3 mi · ${mapsSuccess.radiusCounts!.within5Miles} within 5 mi${censusMsg}.`,
      formattedAddress,
      coordinates,
      radiusCounts: mapsSuccess.radiusCounts,
      competitors: mapsSuccess.competitors,
      gradeResult: enrichedGrade,
      censusDemographics,
      liveSources: {
        googleMaps: true,
        censusAcs: Boolean(censusDemographics),
      },
    };
  }

  const enrichedFallbackGrade = censusDemographics
    ? computeEnrichedCleanbiGrade(
        formattedAddress,
        baseGrade,
        null,
        [],
        censusDemographics
      )
    : { ...baseGrade, normalizedAddress: formattedAddress };

  if (candidateKeys.length === 0) {
    return {
      enrichmentMode: 'fallback_no_key',
      statusMessage: censusDemographics
        ? `GOOGLE_MAPS_API_KEY is not configured on the server; scored with live ${censusDemographics.vintage} U.S. Census ACS tract demographics.`
        : 'GOOGLE_MAPS_API_KEY is not configured on the server. Showing baseline CLEANBI™ address estimate; configure GOOGLE_MAPS_API_KEY to enable live geocoding and 1/3/5-mile competitor verification.',
      formattedAddress,
      coordinates,
      radiusCounts: null,
      competitors: [],
      gradeResult: enrichedFallbackGrade,
      censusDemographics,
      liveSources: {
        googleMaps: false,
        censusAcs: Boolean(censusDemographics),
      },
    };
  }

  return {
    enrichmentMode: 'fallback_api_error',
    statusMessage: censusDemographics
      ? `${lastMapsError}. Scored using live ${censusDemographics.vintage} U.S. Census ACS tract demographics.`
      : `${lastMapsError}. Showing baseline CLEANBI™ estimate.`,
    formattedAddress,
    coordinates,
    radiusCounts: null,
    competitors: [],
    gradeResult: enrichedFallbackGrade,
    censusDemographics,
    liveSources: {
      googleMaps: false,
      censusAcs: Boolean(censusDemographics),
    },
  };
}
