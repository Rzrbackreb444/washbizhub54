export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface ResolvedPlaceSelection {
  formattedAddress: string;
  displayName?: string;
  location: LatLngPoint;
  placeId?: string;
}

export interface NearbyLaundromat {
  id: string;
  name: string;
  address: string;
  location: LatLngPoint;
  distanceMiles: number;
  rating: number | null;
  userRatingCount: number | null;
  businessStatus: string | null;
  googleMapsURI: string | null;
}

// Mandatory Google Maps Platform usage attribution ID for this environment
// Docs: https://developers.google.com/maps/documentation/javascript/reference/map?utm_campaign=gmp_mcp_codeassist_v1_aistudio
export const MAPS_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

// Required mapId for AdvancedMarkerElement support
// Docs: https://developers.google.com/maps/documentation/javascript/advanced-markers/start?utm_campaign=gmp_mcp_codeassist_v1_aistudio
export const MAPS_MAP_ID = 'DEMO_MAP_ID';

// Neutral U.S. fallback center (Dallas, TX metro) before a specific address is resolved
export const DEFAULT_US_CENTER: LatLngPoint = {
  lat: 32.7767,
  lng: -96.797,
};

export const DEFAULT_COMPETITOR_RADIUS_MILES = 1.5;

const EARTH_RADIUS_MILES = 3958.7613;

export function getGoogleMapsApiKey(): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return (metaEnv?.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
}

export function milesToMeters(miles: number): number {
  if (!Number.isFinite(miles) || miles <= 0) return 0;
  return Math.round(miles * 1609.344);
}

/**
 * Great-circle Haversine distance in statute miles between two WGS84 points.
 */
export function haversineMiles(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Number((EARTH_RADIUS_MILES * c).toFixed(2));
}

export function formatDistanceMiles(miles: number): string {
  if (!Number.isFinite(miles) || miles < 0) return '0.0 mi';
  if (miles < 0.1) return '<0.1 mi';
  return `${miles.toFixed(1)} mi`;
}

export function sortCompetitorsByDistance(
  competitors: NearbyLaundromat[],
  maxRadiusMiles?: number
): NearbyLaundromat[] {
  const filtered =
    typeof maxRadiusMiles === 'number' && maxRadiusMiles > 0
      ? competitors.filter((c) => c.distanceMiles <= maxRadiusMiles + 0.05)
      : competitors;
  return [...filtered].sort((a, b) => a.distanceMiles - b.distanceMiles);
}
