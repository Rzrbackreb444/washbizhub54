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

export interface CleanbiLiveLookupResponse {
  enrichmentMode: CleanbiEnrichmentMode;
  statusMessage: string;
  formattedAddress: string;
  coordinates: GeoCoordinates | null;
  radiusCounts: CompetitorRadiusCounts | null;
  competitors: NearbyCompetitor[];
  gradeResult: FreeGradeResult;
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
  /(\bcarpet\b|\bgutter\b|\binsulation\b|\bduct\b|\bpressure\s*wash|\broof\b|\bwindow\s*clean|\bjanitorial\b|\bmaid\b|\bhouse\s*clean|\bhome\s*clean|\boffice\s*clean|\bcommercial\s*clean|\bauto\s*detail|\bcar\s*wash|\bpest\b|\bplumb|\bhvac\b|\brestoration\b|\bchimney\b|\bpool\s*clean|\bjunk\b|\bhandyman\b|\bcontractor\b|\brug\s*clean|\bupholstery\b|\bcleaning\s*service)/i;

/**
 * Excludes home/building cleaning contractors (carpet, gutter, insulation, maid,
 * janitorial, etc.) that occasionally carry a generic `laundry` type in Places.
 */
export function isLikelyLaundromat(name: string): boolean {
  const normalized = name.trim();
  if (!normalized) return false;
  return !NON_LAUNDROMAT_SERVICE_RE.test(normalized);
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

export function bucketCompetitorsByRadius(
  origin: GeoCoordinates,
  rawPlaces: RawNearbyPlace[]
): { competitors: NearbyCompetitor[]; radiusCounts: CompetitorRadiusCounts } {
  const competitors: NearbyCompetitor[] = [];
  const seenIds = new Set<string>();

  for (const place of rawPlaces) {
    if (place.businessStatus === 'CLOSED_PERMANENTLY') continue;
    const lat = place.location?.latitude;
    const lng = place.location?.longitude;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;

    const name = String(place.displayName?.text ?? 'Nearby Laundromat').trim();
    if (!isLikelyLaundromat(name)) continue;

    const distanceMiles = haversineMiles(origin.lat, origin.lng, lat, lng);
    if (distanceMiles > 5.0) continue;

    const placeId = String(place.id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`);
    if (seenIds.has(placeId)) continue;
    seenIds.add(placeId);

    competitors.push({
      placeId,
      name,
      formattedAddress: String(place.formattedAddress ?? '').trim(),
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
 * Integrates verified Google Places competitor saturation into the CLEANBI™ grade.
 */
export function computeEnrichedCleanbiGrade(
  formattedAddress: string,
  baseGrade: FreeGradeResult,
  radiusCounts: CompetitorRadiusCounts,
  competitors: NearbyCompetitor[]
): FreeGradeResult {
  const competitorsWithin1_5Miles = competitors.filter(
    (c) => c.distanceMiles <= 1.5
  ).length;

  let score = 56;
  if (baseGrade.renterDensityPercent >= 60) score += 20;
  else if (baseGrade.renterDensityPercent >= 48) score += 14;
  else score += 7;

  if (
    baseGrade.medianHouseholdIncome >= 42000 &&
    baseGrade.medianHouseholdIncome <= 72000
  ) {
    score += 12;
  } else if (baseGrade.medianHouseholdIncome < 42000) {
    score += 8;
  } else {
    score += 5;
  }

  // Verified live competition adjustment across 1-mile & 3-mile trade zones
  if (radiusCounts.within1Mile <= 1 && radiusCounts.within3Miles <= 4) score += 11;
  else if (radiusCounts.within1Mile <= 2 && radiusCounts.within3Miles <= 7) score += 6;
  else if (radiusCounts.within1Mile <= 4) score += 1;
  else score -= 4;

  if (baseGrade.estimatedPopulation1Mile >= 24000) score += 4;
  else if (baseGrade.estimatedPopulation1Mile >= 18000) score += 2;

  const clampedScore = Math.max(58, Math.min(96, score));
  const grade = scoreToFreeGrade(clampedScore);

  const closest = competitors[0];
  const marketSignal =
    radiusCounts.within1Mile <= 1
      ? `Low immediate saturation (${radiusCounts.within1Mile} competitor within 1 mi; ${radiusCounts.within3Miles} within 3 mi).`
      : radiusCounts.within1Mile <= 3
        ? `Balanced local competition (${radiusCounts.within1Mile} within 1 mi, ${radiusCounts.within3Miles} within 3 mi); lease terms and machine mix will decide the multiple.`
        : `Dense competitor cluster (${radiusCounts.within1Mile} stores within 1 mi, ${radiusCounts.within5Miles} within 5 mi); audit vend prices and parking before offering.`;

  const verifyNext: string[] = [
    'Request 24 months of municipal water & sewer bills to cross-check seller-claimed turns per day.',
    closest
      ? `Mystery-shop ${closest.name} (${closest.distanceMiles.toFixed(1)} mi away) and the ${radiusCounts.within3Miles} stores within 3 miles for vend pricing, parking, and card-readiness.`
      : 'Confirm remaining lease term (target 10+ years with options) and keep total rent under 20% of gross.',
    'Inspect boiler age, drain capacity, and washer extract G-force before locking an offer price.',
  ];

  return {
    ...baseGrade,
    normalizedAddress: formattedAddress,
    grade,
    score: clampedScore,
    competitorsWithin1_5Miles,
    marketSignal,
    verifyNext,
  };
}

export async function runLiveCleanbiLookup(
  rawAddress: string,
  apiKey?: string,
  fetchImpl: typeof fetch = fetch
): Promise<CleanbiLiveLookupResponse> {
  const cleaned = rawAddress.trim().replace(/\s+/g, ' ');
  const baseGrade = evaluateAddressFreeGrade(cleaned);
  const key = apiKey?.trim() || '';

  if (!key) {
    return {
      enrichmentMode: 'fallback_no_key',
      statusMessage:
        'GOOGLE_MAPS_API_KEY is not configured on the server. Showing baseline CLEANBI™ address estimate; configure GOOGLE_MAPS_API_KEY to enable live geocoding and 1/3/5-mile competitor verification.',
      formattedAddress: baseGrade.normalizedAddress,
      coordinates: null,
      radiusCounts: null,
      competitors: [],
      gradeResult: baseGrade,
    };
  }

  try {
    // 1. Geocode the U.S. address via Google Geocoding API
    const geocodeParams = new URLSearchParams({
      address: cleaned,
      components: 'country:US',
      key,
    });
    const geocodeResp = await fetchImpl(
      `https://maps.googleapis.com/maps/api/geocode/json?${geocodeParams.toString()}`
    );

    if (!geocodeResp.ok) {
      return {
        enrichmentMode: 'fallback_api_error',
        statusMessage: `Google Geocoding API returned HTTP ${geocodeResp.status}. Showing baseline CLEANBI™ estimate.`,
        formattedAddress: baseGrade.normalizedAddress,
        coordinates: null,
        radiusCounts: null,
        competitors: [],
        gradeResult: baseGrade,
      };
    }

    const geocodeJson = (await geocodeResp.json()) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        formatted_address?: string;
        geometry?: { location?: { lat?: number; lng?: number } };
      }>;
    };

    const topGeo = geocodeJson.results?.[0];
    let lat = topGeo?.geometry?.location?.lat;
    let lng = topGeo?.geometry?.location?.lng;
    let formattedAddress =
      topGeo?.formatted_address?.trim() || baseGrade.normalizedAddress;

    // Fallback to Places API (New) text search if Geocoding API isn't enabled on this key
    if (
      geocodeJson.status !== 'OK' ||
      typeof lat !== 'number' ||
      typeof lng !== 'number'
    ) {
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
            textQuery: cleaned,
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
          formattedAddress =
            first.formattedAddress?.trim() || baseGrade.normalizedAddress;
        }
      }
    }

    if (typeof lat !== 'number' || typeof lng !== 'number') {
      return {
        enrichmentMode: 'fallback_api_error',
        statusMessage: `Google Geocoding status "${geocodeJson.status || 'UNKNOWN'}"${
          geocodeJson.error_message ? `: ${geocodeJson.error_message}` : ''
        }. Showing baseline CLEANBI™ estimate.`,
        formattedAddress: baseGrade.normalizedAddress,
        coordinates: null,
        radiusCounts: null,
        competitors: [],
        gradeResult: baseGrade,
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
        enrichmentMode: 'fallback_api_error',
        statusMessage: `Address geocoded, but Google Places API (New) returned HTTP ${placesResp.status}${
          errSnippet ? `: ${errSnippet}` : ''
        }. Showing baseline CLEANBI™ estimate with verified coordinates.`,
        formattedAddress,
        coordinates,
        radiusCounts: null,
        competitors: [],
        gradeResult: {
          ...baseGrade,
          normalizedAddress: formattedAddress,
        },
      };
    }

    const placesJson = (await placesResp.json()) as {
      places?: RawNearbyPlace[];
    };

    const { competitors, radiusCounts } = bucketCompetitorsByRadius(
      coordinates,
      placesJson.places ?? []
    );

    const enrichedGrade = computeEnrichedCleanbiGrade(
      formattedAddress,
      baseGrade,
      radiusCounts,
      competitors
    );

    return {
      enrichmentMode: 'live_google_maps',
      statusMessage: `Verified via Google Maps Geocoding & Places API (New): ${radiusCounts.within1Mile} within 1 mi · ${radiusCounts.within3Miles} within 3 mi · ${radiusCounts.within5Miles} within 5 mi.`,
      formattedAddress,
      coordinates,
      radiusCounts,
      competitors,
      gradeResult: enrichedGrade,
    };
  } catch (err) {
    return {
      enrichmentMode: 'fallback_api_error',
      statusMessage: `Google Maps lookup failed (${
        err instanceof Error ? err.message : 'network error'
      }). Showing baseline CLEANBI™ estimate.`,
      formattedAddress: baseGrade.normalizedAddress,
      coordinates: null,
      radiusCounts: null,
      competitors: [],
      gradeResult: baseGrade,
    };
  }
}
