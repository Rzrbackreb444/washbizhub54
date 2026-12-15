/**
 * Driving time and distance between two points.
 *
 * Tries Google Routes API (computeRoutes, the current API) first, then the
 * legacy Distance Matrix API, so it works whichever one the key has enabled.
 * Returns live:false instead of guessing when neither answers.
 */

export interface DriveTimeResult {
  driveMinutes: number | null;
  driveMiles: number | null;
  live: boolean;
  provider: 'routes_api' | 'distance_matrix' | null;
}

const NONE: DriveTimeResult = { driveMinutes: null, driveMiles: null, live: false, provider: null };
const METERS_PER_MILE = 1609.344;

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDriveTime(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number },
  apiKeys: string[],
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 4_500
): Promise<DriveTimeResult> {
  const keys = apiKeys.map((k) => k.trim()).filter(Boolean);
  if (keys.length === 0) return NONE;

  for (const key of keys) {
    // 1. Routes API (computeRoutes)
    try {
      const routes = await withTimeout(timeoutMs, async (signal) => {
        const resp = await fetchImpl('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': key,
            'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
          },
          body: JSON.stringify({
            origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
            destination: { location: { latLng: { latitude: dest.lat, longitude: dest.lng } } },
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_UNAWARE',
          }),
        });
        if (!resp.ok) return null;
        return (await resp.json()) as { routes?: Array<{ duration?: string; distanceMeters?: number }> };
      });
      const route = routes?.routes?.[0];
      const seconds = route?.duration ? Number(String(route.duration).replace(/s$/, '')) : NaN;
      if (Number.isFinite(seconds) && seconds >= 0) {
        return {
          driveMinutes: Math.max(1, Math.round(seconds / 60)),
          driveMiles:
            typeof route?.distanceMeters === 'number'
              ? Number((route.distanceMeters / METERS_PER_MILE).toFixed(1))
              : null,
          live: true,
          provider: 'routes_api',
        };
      }
    } catch {
      // fall through to Distance Matrix
    }

    // 2. Legacy Distance Matrix API
    try {
      const params = new URLSearchParams({
        origins: `${origin.lat},${origin.lng}`,
        destinations: `${dest.lat},${dest.lng}`,
        mode: 'driving',
        units: 'imperial',
        key,
      });
      const json = await withTimeout(timeoutMs, async (signal) => {
        const resp = await fetchImpl(
          `https://maps.googleapis.com/maps/api/distancematrix/json?${params.toString()}`,
          { signal }
        );
        if (!resp.ok) return null;
        return (await resp.json()) as {
          status?: string;
          rows?: Array<{ elements?: Array<{ status?: string; duration?: { value?: number }; distance?: { value?: number } }> }>;
        };
      });
      const elem = json?.rows?.[0]?.elements?.[0];
      if (json?.status === 'OK' && elem?.status === 'OK' && typeof elem.duration?.value === 'number') {
        return {
          driveMinutes: Math.max(1, Math.round(elem.duration.value / 60)),
          driveMiles:
            typeof elem.distance?.value === 'number'
              ? Number((elem.distance.value / METERS_PER_MILE).toFixed(1))
              : null,
          live: true,
          provider: 'distance_matrix',
        };
      }
    } catch {
      // try the next key
    }
  }
  return NONE;
}
