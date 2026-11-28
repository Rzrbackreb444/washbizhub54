import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Star } from 'lucide-react';
import { useMapsAvailability } from './GoogleMapsProvider';
import {
  DEFAULT_COMPETITOR_RADIUS_MILES,
  DEFAULT_US_CENTER,
  formatDistanceMiles,
  haversineMiles,
  MAPS_ATTRIBUTION_ID,
  MAPS_MAP_ID,
  milesToMeters,
  sortCompetitorsByDistance,
  type LatLngPoint,
  type NearbyLaundromat,
} from '../lib/google-maps';

interface LaundromatCompetitorMapProps {
  address: string;
  resolvedLocation?: LatLngPoint | null;
  radiusMiles?: number;
  title?: string;
  onCompetitorsLoaded?: (competitors: NearbyLaundromat[], center: LatLngPoint) => void;
}

function MapCameraSync({
  center,
  competitors,
  selectedLocation,
}: {
  center: LatLngPoint | null;
  competitors: NearbyLaundromat[];
  selectedLocation: LatLngPoint | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !center) return;

    if (selectedLocation) {
      map.panTo(selectedLocation);
      return;
    }

    if (competitors.length > 0 && typeof google !== 'undefined' && google.maps?.LatLngBounds) {
      const bounds = new google.maps.LatLngBounds();
      bounds.extend(center);
      competitors.forEach((item) => bounds.extend(item.location));
      map.fitBounds(bounds, 48);
      const currentZoom = map.getZoom();
      if (typeof currentZoom === 'number' && currentZoom > 15) {
        map.setZoom(15);
      }
      return;
    }

    map.panTo(center);
    map.setZoom(13);
  }, [map, center, competitors, selectedLocation]);

  return null;
}

function LaundromatCompetitorMapInner({
  address,
  resolvedLocation,
  radiusMiles = DEFAULT_COMPETITOR_RADIUS_MILES,
  title = 'Live Subject Site & Competitor Map',
  onCompetitorsLoaded,
}: LaundromatCompetitorMapProps) {
  const placesLib = useMapsLibrary('places');
  const onCompetitorsLoadedRef = useRef(onCompetitorsLoaded);
  onCompetitorsLoadedRef.current = onCompetitorsLoaded;

  const [subjectCenter, setSubjectCenter] = useState<LatLngPoint | null>(
    resolvedLocation ?? null
  );
  const [resolvedAddressLabel, setResolvedAddressLabel] = useState<string>(address);
  const [competitors, setCompetitors] = useState<NearbyLaundromat[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    const trimmedAddress = address.trim();
    if (!placesLib || (!trimmedAddress && !resolvedLocation)) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    setStatusError(null);
    setSelectedId(null);

    async function loadLocationAndCompetitors() {
      if (!placesLib) return;

      try {
        let activeCenter: LatLngPoint | null = resolvedLocation ?? null;
        let activeLabel = trimmedAddress;

        // Resolve coordinates with Places API (New) Place.searchByText (zero legacy Geocoder)
        // Docs: https://developers.google.com/maps/documentation/javascript/place-search?utm_campaign=gmp_mcp_codeassist_v1_aistudio
        if (!activeCenter && trimmedAddress) {
          const textResp = await placesLib.Place.searchByText({
            textQuery: trimmedAddress,
            fields: ['id', 'displayName', 'formattedAddress', 'location'],
            maxResultCount: 1,
            region: 'us',
          });
          const first = textResp.places?.[0];
          if (first?.location) {
            activeCenter = {
              lat: first.location.lat(),
              lng: first.location.lng(),
            };
            activeLabel = first.formattedAddress || trimmedAddress;
          }
        }

        if (cancelled) return;

        if (!activeCenter) {
          setSubjectCenter(null);
          setCompetitors([]);
          setStatusError(
            'Could not pinpoint that address on Google Maps. Try including a street number, city, and state.'
          );
          setLoading(false);
          return;
        }

        setSubjectCenter(activeCenter);
        setResolvedAddressLabel(activeLabel);

        const radiusMeters = milesToMeters(radiusMiles);
        const searchFields = [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'rating',
          'userRatingCount',
          'googleMapsURI',
          'businessStatus',
        ];

        let rawPlaces: google.maps.places.Place[] = [];

        try {
          const textSearchResp = await placesLib.Place.searchByText({
            textQuery: 'laundromat',
            fields: searchFields,
            locationBias: {
              center: activeCenter,
              radius: radiusMeters,
            },
            maxResultCount: 20,
            region: 'us',
          });
          rawPlaces = textSearchResp.places ?? [];
        } catch {
          rawPlaces = [];
        }

        if (rawPlaces.length === 0) {
          try {
            const nearbyResp = await placesLib.Place.searchNearby({
              fields: searchFields,
              locationRestriction: {
                center: activeCenter,
                radius: radiusMeters,
              },
              includedPrimaryTypes: ['laundry'],
              maxResultCount: 15,
            });
            rawPlaces = nearbyResp.places ?? [];
          } catch {
            rawPlaces = [];
          }
        }

        if (cancelled) return;

        const nonLaundromatRe =
          /(\bcarpet\b|\bgutter\b|\binsulation\b|\bduct\b|\bpressure\s*wash|\broof\b|\bwindow\s*clean|\bjanitorial\b|\bmaid\b|\bhouse\s*clean|\bhome\s*clean|\boffice\s*clean|\bcommercial\s*clean|\bauto\s*detail|\bcar\s*wash|\bpest\b|\bplumb|\bhvac\b|\brestoration\b|\bchimney\b|\bpool\s*clean|\bjunk\b|\bhandyman\b|\bcontractor\b|\brug\s*clean|\bupholstery\b|\bcleaning\s*service)/i;

        const mapped: NearbyLaundromat[] = rawPlaces
          .filter(
            (p) =>
              Boolean(p.location) &&
              p.businessStatus !== 'CLOSED_PERMANENTLY' &&
              !nonLaundromatRe.test(p.displayName || '')
          )
          .map((p) => {
            const loc: LatLngPoint = {
              lat: p.location!.lat(),
              lng: p.location!.lng(),
            };
            return {
              id: p.id,
              name: p.displayName || 'Laundromat',
              address: p.formattedAddress || 'Address unavailable',
              location: loc,
              distanceMiles: haversineMiles(activeCenter!, loc),
              rating: typeof p.rating === 'number' ? p.rating : null,
              userRatingCount:
                typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
              businessStatus: p.businessStatus ? String(p.businessStatus) : null,
              googleMapsURI: p.googleMapsURI ?? null,
            };
          });

        const sorted = sortCompetitorsByDistance(mapped, radiusMiles);
        setCompetitors(sorted);
        onCompetitorsLoadedRef.current?.(sorted, activeCenter);
      } catch {
        if (!cancelled) {
          setStatusError(
            'Unable to load nearby laundromat data right now. Check your network connection or Maps API configuration.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadLocationAndCompetitors();
    return () => {
      cancelled = true;
    };
  }, [placesLib, address, resolvedLocation, radiusMiles]);

  const selectedCompetitor = useMemo(
    () => competitors.find((c) => c.id === selectedId) ?? null,
    [competitors, selectedId]
  );

  const mapCenter = subjectCenter ?? DEFAULT_US_CENTER;

  return (
    <div
      data-testid="laundromat-competitor-map"
      className="border border-slate-200 rounded-lg bg-white overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
            {title}
          </div>
          <div className="text-sm font-semibold text-[#0A1628] truncate mt-0.5">
            {resolvedAddressLabel || 'Enter a U.S. address to map nearby laundromats'}
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0A1628] border border-[#C8A661]" />
            <span>Subject Site</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2BB5B2]" />
            <span>
              {loading
                ? 'Scanning...'
                : `${competitors.length} ${competitors.length === 1 ? 'competitor' : 'competitors'} (${radiusMiles} mi)`}
            </span>
          </span>
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900"
        >
          {statusError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Explicit CSS height container prevents map 0x0 collapse (CF2) */}
        <div className="lg:col-span-8 h-[360px] sm:h-[400px] w-full bg-slate-100 relative overflow-hidden">
          <GoogleMap
            mapId={MAPS_MAP_ID}
            internalUsageAttributionIds={[MAPS_ATTRIBUTION_ID]}
            defaultCenter={mapCenter}
            defaultZoom={13}
            gestureHandling="cooperative"
            className="w-full h-full"
          >
            <MapCameraSync
              center={subjectCenter}
              competitors={competitors}
              selectedLocation={selectedCompetitor?.location ?? null}
            />

            {subjectCenter && (
              <AdvancedMarker
                position={subjectCenter}
                title={`Subject Property: ${resolvedAddressLabel}`}
                onClick={() => setSelectedId(null)}
              >
                <Pin
                  background="#0A1628"
                  borderColor="#C8A661"
                  glyphColor="#C8A661"
                  scale={1.15}
                />
              </AdvancedMarker>
            )}

            {competitors.map((comp) => {
              const isSelected = comp.id === selectedId;
              return (
                <AdvancedMarker
                  key={comp.id}
                  position={comp.location}
                  title={comp.name}
                  onClick={() => setSelectedId(comp.id)}
                >
                  <Pin
                    background={isSelected ? '#C8A661' : '#2BB5B2'}
                    borderColor="#0A1628"
                    glyphColor={isSelected ? '#0A1628' : '#FFFFFF'}
                    scale={isSelected ? 1.15 : 0.95}
                  />
                </AdvancedMarker>
              );
            })}

            {selectedCompetitor && (
              <InfoWindow
                position={selectedCompetitor.location}
                onCloseClick={() => setSelectedId(null)}
              >
                <div className="max-w-[230px] p-1 space-y-1.5 text-left">
                  <div className="text-sm font-bold text-[#0A1628] leading-snug">
                    {selectedCompetitor.name}
                  </div>
                  <div className="text-xs text-slate-600 leading-snug">
                    {selectedCompetitor.address}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-700 font-mono tabular-nums">
                    <span>{formatDistanceMiles(selectedCompetitor.distanceMiles)}</span>
                    {selectedCompetitor.rating !== null && (
                      <>
                        <span aria-hidden="true">&middot;</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Star
                            className="w-3 h-3 text-[#C8A661] fill-[#C8A661]"
                            aria-hidden="true"
                          />
                          {selectedCompetitor.rating.toFixed(1)}
                          {selectedCompetitor.userRatingCount !== null
                            ? ` (${selectedCompetitor.userRatingCount})`
                            : ''}
                        </span>
                      </>
                    )}
                  </div>
                  {selectedCompetitor.googleMapsURI && (
                    <a
                      href={selectedCompetitor.googleMapsURI}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D3461] hover:underline pt-0.5"
                    >
                      <span>Open in Google Maps</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </div>

        {/* Live Competitor Roster */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col max-h-[400px]">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#0A1628]">
              Nearby Laundromats ({radiusMiles} mi)
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {competitors.length} found
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="p-5 text-xs text-slate-500">
                Querying Google Maps Places for operating laundromats...
              </div>
            ) : competitors.length === 0 ? (
              <div className="p-5 text-xs text-slate-500 leading-relaxed">
                No operating laundromats returned within {radiusMiles} miles of this coordinate.
              </div>
            ) : (
              competitors.map((comp) => {
                const isSelected = comp.id === selectedId;
                return (
                  <div
                    key={comp.id}
                    className={`p-3.5 transition-colors ${
                      isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(comp.id)}
                        className="text-left min-w-0 flex-1 focus-visible:outline-none focus-visible:underline"
                      >
                        <div className="text-xs font-semibold text-[#0A1628] truncate">
                          {comp.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {comp.address}
                        </div>
                      </button>
                      <span className="text-[11px] font-mono font-semibold tabular-nums text-[#1D3461] shrink-0">
                        {formatDistanceMiles(comp.distanceMiles)}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span className="font-mono tabular-nums">
                        {comp.rating !== null
                          ? `${comp.rating.toFixed(1)}★ (${comp.userRatingCount ?? 0})`
                          : 'No Google rating'}
                      </span>
                      {comp.googleMapsURI && (
                        <a
                          href={comp.googleMapsURI}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#1D3461] hover:text-[#0A1628]"
                        >
                          <span>Maps</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LaundromatCompetitorMap(props: LaundromatCompetitorMapProps) {
  const { isConfigured, configResolved } = useMapsAvailability();

  if (!configResolved) {
    return (
      <div
        data-testid="laundromat-competitor-map"
        className="border border-slate-200 rounded-lg bg-[#F8FAFC] p-6 h-[240px] flex items-center justify-center text-xs text-slate-500"
      >
        Initializing Google Maps Platform...
      </div>
    );
  }

  if (!isConfigured) {
    return (
      <div
        data-testid="laundromat-competitor-map"
        className="border border-slate-200 rounded-lg bg-[#F8FAFC] p-6 space-y-2"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0A1628]">
          <MapPin className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
          <span>{props.title ?? 'Live Subject Site & Competitor Map'}</span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Interactive Google Maps competitor mapping is ready once{' '}
          <code className="font-mono text-[#1D3461]">VITE_GOOGLE_MAPS_API_KEY</code> is present in the runtime environment.
        </p>
      </div>
    );
  }

  return <LaundromatCompetitorMapInner {...props} />;
}
