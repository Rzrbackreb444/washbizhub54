import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MarkerClusterer, type Marker, type Renderer } from '@googlemaps/markerclusterer';
import { ExternalLink, FileDown, LocateFixed, Map as MapIcon, MapPin, Mountain, Satellite } from 'lucide-react';
import GoogleMapsProvider, { useMapsAvailability } from './GoogleMapsProvider';
import { InstitutionalEmptyState, MapPanelSkeleton } from './InstitutionalStates';
import {
  DEFAULT_US_CENTER,
  MAPS_ATTRIBUTION_ID,
  MAPS_MAP_ID,
  type LatLngPoint,
} from '../lib/google-maps';
import {
  DEFAULT_PORTFOLIO_MAP_TYPE,
  PORTFOLIO_MAP_TYPE_OPTIONS,
  type PortfolioMapTypeId,
} from '../engines/portfolio-batch';
import { getClusterVisualSpec } from '../engines/portfolio-map-cluster';
import type { EquipmentRecord, LocationRecord, LocationStatus } from '../types/washbiz';

interface MyStoresPortfolioMapProps {
  locations: LocationRecord[];
  totalLocationsCount: number;
  equipment: EquipmentRecord[];
  selectedStoreId?: string | null;
  onSelectStore?: (locationId: string | null) => void;
  onExportLocationPdf?: (location: LocationRecord) => void;
}

interface GeocodedAddressResult {
  point: LatLngPoint;
  formattedAddress: string;
  placeId?: string;
}

interface MappedStore {
  location: LocationRecord;
  point: LatLngPoint;
  formattedAddress: string;
  placeId?: string;
  machineCount: number;
  serviceAttentionCount: number;
}

const LOCATION_STATUS_LABELS: Record<LocationStatus, string> = {
  active: 'Active',
  setup: 'In Setup',
  maintenance: 'Maintenance',
};

const LOCATION_PIN_THEME: Record<
  LocationStatus,
  { background: string; borderColor: string; glyphColor: string }
> = {
  active: { background: '#047857', borderColor: '#0A1628', glyphColor: '#FFFFFF' },
  setup: { background: '#0A1628', borderColor: '#C8A661', glyphColor: '#C8A661' },
  maintenance: { background: '#B45309', borderColor: '#0A1628', glyphColor: '#FFFFFF' },
};

// Volatile session-only coordinate cache keyed by normalized address string
const sessionAddressCache: Record<string, GeocodedAddressResult | null> = {};

function normalizeAddressKey(address: string): string {
  return address.trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

const MAP_TYPE_ICONS: Record<PortfolioMapTypeId, typeof MapIcon> = {
  roadmap: MapIcon,
  satellite: Satellite,
  terrain: Mountain,
};

function PortfolioMapCameraSync({
  mappedStores,
  selectedStore,
  fitRequestNonce,
  mapTypeId,
}: {
  mappedStores: MappedStore[];
  selectedStore: MappedStore | null;
  fitRequestNonce: number;
  mapTypeId: PortfolioMapTypeId;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(mapTypeId);
  }, [map, mapTypeId]);

  useEffect(() => {
    if (!map) return;

    if (selectedStore) {
      map.panTo(selectedStore.point);
      const zoom = map.getZoom();
      if (typeof zoom === 'number' && zoom < 13) {
        map.setZoom(13);
      }
      return;
    }

    if (mappedStores.length === 1) {
      map.panTo(mappedStores[0].point);
      map.setZoom(12);
      return;
    }

    if (
      mappedStores.length > 1 &&
      typeof google !== 'undefined' &&
      google.maps?.LatLngBounds
    ) {
      const bounds = new google.maps.LatLngBounds();
      mappedStores.forEach((store) => bounds.extend(store.point));
      map.fitBounds(bounds, 56);
      const zoom = map.getZoom();
      if (typeof zoom === 'number' && zoom > 14) {
        map.setZoom(14);
      }
    }
  }, [map, mappedStores, selectedStore, fitRequestNonce]);

  return null;
}

function PortfolioClusteredMarkers({
  mappedStores,
  selectedId,
  selectedStore,
  onSelectStore,
  onCloseInfoWindow,
}: {
  mappedStores: MappedStore[];
  selectedId: string | null;
  selectedStore: MappedStore | null;
  onSelectStore: (locationId: string) => void;
  onCloseInfoWindow: () => void;
}) {
  const map = useMap();
  const markerLib = useMapsLibrary('marker');
  const [markers, setMarkers] = useState<Record<string, Marker>>({});
  const clustererRef = useRef<MarkerClusterer | null>(null);

  useEffect(() => {
    if (!map || !markerLib) return;

    const renderer: Renderer = {
      render: ({ count, position }) => {
        const spec = getClusterVisualSpec(count);
        const badge = document.createElement('div');
        badge.style.width = `${spec.diameterPx}px`;
        badge.style.height = `${spec.diameterPx}px`;
        badge.style.borderRadius = '9999px';
        badge.style.backgroundColor = spec.background;
        badge.style.border = `2.5px solid ${spec.borderColor}`;
        badge.style.color = spec.textColor;
        badge.style.display = 'flex';
        badge.style.alignItems = 'center';
        badge.style.justifyContent = 'center';
        badge.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
        badge.style.fontSize = spec.tier === 'large' ? '13px' : '12px';
        badge.style.fontWeight = '700';
        badge.style.boxShadow = '0 4px 12px rgba(10, 22, 40, 0.35)';
        badge.style.cursor = 'pointer';
        badge.textContent = spec.label;

        return new markerLib.AdvancedMarkerElement({
          position,
          content: badge,
          title: spec.title,
          zIndex: 1000 + count,
        });
      },
    };

    const clusterer = new MarkerClusterer({
      map,
      renderer,
    });
    clustererRef.current = clusterer;

    return () => {
      clusterer.clearMarkers();
      clusterer.setMap(null);
      clustererRef.current = null;
    };
  }, [map, markerLib]);

  useEffect(() => {
    const clusterer = clustererRef.current;
    if (!clusterer) return;

    const activeMarkers = mappedStores
      .map((store) => markers[store.location.id])
      .filter((marker): marker is Marker => Boolean(marker));

    clusterer.clearMarkers();
    if (activeMarkers.length > 0) {
      clusterer.addMarkers(activeMarkers);
    }
  }, [markers, mappedStores]);

  const setMarkerRef = useCallback((marker: Marker | null, locationId: string) => {
    setMarkers((prev) => {
      if (marker && prev[locationId] === marker) return prev;
      if (!marker && !(locationId in prev)) return prev;

      if (marker) {
        return { ...prev, [locationId]: marker };
      }

      const next = { ...prev };
      delete next[locationId];
      return next;
    });
  }, []);

  const selectedMarker = selectedStore
    ? (markers[selectedStore.location.id] as google.maps.marker.AdvancedMarkerElement | undefined)
    : undefined;

  return (
    <>
      {mappedStores.map((store) => {
        const isSelected = store.location.id === selectedId;
        const theme = LOCATION_PIN_THEME[store.location.status];
        return (
          <AdvancedMarker
            key={store.location.id}
            ref={(marker) => setMarkerRef(marker, store.location.id)}
            position={store.point}
            title={`${store.location.name} — ${formatCurrency(store.location.monthlyRent)}/mo · ${store.machineCount} machines`}
            onClick={() => onSelectStore(store.location.id)}
          >
            <Pin
              background={isSelected ? '#C8A661' : theme.background}
              borderColor={isSelected ? '#0A1628' : theme.borderColor}
              glyphColor={isSelected ? '#0A1628' : theme.glyphColor}
              scale={isSelected ? 1.2 : 1.0}
            />
          </AdvancedMarker>
        );
      })}

      {selectedStore && selectedMarker && (
        <InfoWindow anchor={selectedMarker} maxWidth={270} onCloseClick={onCloseInfoWindow}>
          <div className="p-1 space-y-2 text-left">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-bold text-[#0A1628] leading-snug">
                {selectedStore.location.name}
              </div>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                  selectedStore.location.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700'
                    : selectedStore.location.status === 'maintenance'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {LOCATION_STATUS_LABELS[selectedStore.location.status]}
              </span>
            </div>

            <div className="text-xs text-slate-600 leading-snug">
              {selectedStore.formattedAddress}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
              <div className="bg-slate-50 rounded px-2 py-1.5">
                <div className="text-[10px] text-slate-500">Monthly Rent</div>
                <div className="text-xs font-bold font-mono tabular-nums text-[#0A1628]">
                  {formatCurrency(selectedStore.location.monthlyRent)}/mo
                </div>
              </div>
              <div className="bg-slate-50 rounded px-2 py-1.5">
                <div className="text-[10px] text-slate-500">Current Machines</div>
                <div className="text-xs font-bold font-mono tabular-nums text-[#0A1628]">
                  {selectedStore.machineCount} unit{selectedStore.machineCount === 1 ? '' : 's'}
                </div>
              </div>
            </div>

            {selectedStore.serviceAttentionCount > 0 && (
              <div className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                {selectedStore.serviceAttentionCount} machine
                {selectedStore.serviceAttentionCount === 1 ? '' : 's'} flagged for service
              </div>
            )}

            <a
              href={
                selectedStore.placeId
                  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      selectedStore.formattedAddress
                    )}&query_place_id=${encodeURIComponent(selectedStore.placeId)}`
                  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      selectedStore.formattedAddress
                    )}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D3461] hover:underline"
            >
              <span>Open in Google Maps</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MyStoresPortfolioMapInner({
  locations,
  totalLocationsCount,
  equipment,
  selectedStoreId,
  onSelectStore,
  onExportLocationPdf,
}: MyStoresPortfolioMapProps) {
  const placesLib = useMapsLibrary('places');
  const [geocodedByAddress, setGeocodedByAddress] = useState<
    Record<string, GeocodedAddressResult | null>
  >(() => ({ ...sessionAddressCache }));
  const [resolving, setResolving] = useState<boolean>(false);
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const selectedId =
    selectedStoreId !== undefined ? selectedStoreId : internalSelectedId;
  const setSelectedId = (nextId: string | null) => {
    setInternalSelectedId(nextId);
    onSelectStore?.(nextId);
  };
  const [fitRequestNonce, setFitRequestNonce] = useState<number>(0);
  const [mapTypeId, setMapTypeId] = useState<PortfolioMapTypeId>(DEFAULT_PORTFOLIO_MAP_TYPE);

  const addressSignature = useMemo(
    () =>
      Array.from(new Set(locations.map((loc) => loc.address.trim()).filter(Boolean)))
        .sort()
        .join('|'),
    [locations]
  );

  useEffect(() => {
    if (!placesLib || !addressSignature) {
      setResolving(false);
      return;
    }

    const uniqueAddresses = addressSignature.split('|').filter(Boolean);
    const pendingAddresses = uniqueAddresses.filter(
      (addr) => !(normalizeAddressKey(addr) in sessionAddressCache)
    );

    if (pendingAddresses.length === 0) {
      setGeocodedByAddress({ ...sessionAddressCache });
      setResolving(false);
      return;
    }

    let cancelled = false;
    setResolving(true);

    async function resolveBatch() {
      if (!placesLib) return;
      const activePlacesLib = placesLib;
      const concurrency = 3;
      let cursor = 0;

      async function worker() {
        while (!cancelled && cursor < pendingAddresses.length) {
          const currentAddr = pendingAddresses[cursor];
          cursor += 1;
          const key = normalizeAddressKey(currentAddr);

          if (key in sessionAddressCache) continue;

          try {
            // Places API (New) Place.searchByText (zero legacy Geocoder)
            const response = await activePlacesLib.Place.searchByText({
              textQuery: currentAddr,
              fields: ['id', 'formattedAddress', 'location'],
              maxResultCount: 1,
              region: 'us',
            });
            const match = response.places?.[0];
            if (match?.location) {
              sessionAddressCache[key] = {
                point: {
                  lat: match.location.lat(),
                  lng: match.location.lng(),
                },
                formattedAddress: match.formattedAddress || currentAddr,
                placeId: match.id,
              };
            } else {
              sessionAddressCache[key] = null;
            }
          } catch {
            sessionAddressCache[key] = null;
          }

          if (!cancelled) {
            setGeocodedByAddress({ ...sessionAddressCache });
          }
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(concurrency, pendingAddresses.length) }, () => worker())
      );

      if (!cancelled) {
        setResolving(false);
      }
    }

    void resolveBatch();

    return () => {
      cancelled = true;
    };
  }, [placesLib, addressSignature]);

  const equipmentSummaryByLocation = useMemo(() => {
    const counts: Record<string, { total: number; attention: number }> = {};
    for (const item of equipment) {
      if (!item.locationId) continue;
      if (!counts[item.locationId]) {
        counts[item.locationId] = { total: 0, attention: 0 };
      }
      counts[item.locationId].total += 1;
      if (item.status === 'service_due' || item.status === 'out_of_service') {
        counts[item.locationId].attention += 1;
      }
    }
    return counts;
  }, [equipment]);

  const { mappedStores, unmappedLocations } = useMemo(() => {
    const mapped: MappedStore[] = [];
    const unmapped: LocationRecord[] = [];

    for (const loc of locations) {
      const key = normalizeAddressKey(loc.address);
      const geo = geocodedByAddress[key];
      if (geo) {
        const stats = equipmentSummaryByLocation[loc.id] ?? { total: 0, attention: 0 };
        mapped.push({
          location: loc,
          point: geo.point,
          formattedAddress: geo.formattedAddress,
          placeId: geo.placeId,
          machineCount: stats.total,
          serviceAttentionCount: stats.attention,
        });
      } else {
        unmapped.push(loc);
      }
    }

    return { mappedStores: mapped, unmappedLocations: unmapped };
  }, [locations, geocodedByAddress, equipmentSummaryByLocation]);

  const selectedStore = useMemo(
    () => mappedStores.find((s) => s.location.id === selectedId) ?? null,
    [mappedStores, selectedId]
  );

  useEffect(() => {
    if (selectedId && !mappedStores.some((s) => s.location.id === selectedId)) {
      setSelectedId(null);
    }
  }, [mappedStores, selectedId]);

  const initialCenter = mappedStores[0]?.point ?? DEFAULT_US_CENTER;

  return (
    <section
      data-testid="my-stores-portfolio-map"
      aria-label="Portfolio geographic distribution map"
      className="border border-slate-200 rounded-lg bg-white overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
            Portfolio Footprint Map
          </div>
          <div className="text-sm font-semibold text-[#0A1628] mt-0.5">
            {resolving
              ? `Locating ${locations.length} saved store${locations.length === 1 ? '' : 's'} on Google Maps...`
              : `${mappedStores.length} of ${locations.length} shown location${locations.length === 1 ? '' : 's'} mapped`}
            {locations.length !== totalLocationsCount && (
              <span className="text-xs font-normal text-slate-500 ml-1.5">
                ({totalLocationsCount} total in portfolio)
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <div className="hidden sm:flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#047857]" />
              <span>Active</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0A1628] border border-[#C8A661]" />
              <span>In Setup</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#B45309]" />
              <span>Maintenance</span>
            </span>
          </div>

          <div
            role="group"
            aria-label="Map view mode"
            data-testid="portfolio-map-type-toggle"
            className="inline-flex items-center p-0.5 rounded-md border border-slate-200 bg-white"
          >
            {PORTFOLIO_MAP_TYPE_OPTIONS.map((option) => {
              const Icon = MAP_TYPE_ICONS[option.id];
              const isActive = mapTypeId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  data-testid={`map-type-${option.id}`}
                  aria-pressed={isActive}
                  title={option.description}
                  onClick={() => setMapTypeId(option.id)}
                  className={`min-h-[32px] px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                    isActive
                      ? 'bg-[#0A1628] text-white'
                      : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-50'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-[#C8A661]' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>

          {mappedStores.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setFitRequestNonce((prev) => prev + 1);
              }}
              className="min-h-[34px] px-3 py-1 rounded border border-slate-200 bg-white text-xs font-medium text-[#0A1628] hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LocateFixed className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
              <span>Fit All Stores</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 h-[340px] sm:h-[400px] w-full bg-slate-100 relative overflow-hidden">
          <GoogleMap
            mapId={MAPS_MAP_ID}
            internalUsageAttributionIds={[MAPS_ATTRIBUTION_ID]}
            defaultCenter={initialCenter}
            defaultZoom={mappedStores.length > 0 ? 10 : 4}
            mapTypeId={mapTypeId}
            mapTypeControl={false}
            gestureHandling="cooperative"
            className="w-full h-full"
          >
            <PortfolioMapCameraSync
              mappedStores={mappedStores}
              selectedStore={selectedStore}
              fitRequestNonce={fitRequestNonce}
              mapTypeId={mapTypeId}
            />

            <PortfolioClusteredMarkers
              mappedStores={mappedStores}
              selectedId={selectedId}
              selectedStore={selectedStore}
              onSelectStore={(id) => setSelectedId(id)}
              onCloseInfoWindow={() => setSelectedId(null)}
            />
          </GoogleMap>
        </div>

        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col max-h-[400px]">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#0A1628]">Store Pin Directory</h3>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {mappedStores.length} pinned
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2 bg-slate-50/50">
            {mappedStores.map((store) => {
              const isSelected = store.location.id === selectedId;
              return (
                <div
                  key={store.location.id}
                  className={`wbh-hover-elevate-card rounded-md border p-3 ${
                    isSelected
                      ? 'bg-[#0A1628]/[0.04] border-[#C8A661]/80'
                      : 'bg-white border-slate-200/90'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(store.location.id)}
                    className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] rounded cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0A1628] truncate">
                        {store.location.name}
                      </span>
                      <span
                        className={`text-[10px] font-medium shrink-0 ${
                          store.location.status === 'active'
                            ? 'text-emerald-700'
                            : store.location.status === 'maintenance'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {LOCATION_STATUS_LABELS[store.location.status]}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {store.formattedAddress}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600">
                      <span>{formatCurrency(store.location.monthlyRent)}/mo</span>
                      <span>
                        {store.machineCount} machine{store.machineCount === 1 ? '' : 's'}
                      </span>
                    </div>
                  </button>
                  {onExportLocationPdf && (
                    <div className="mt-2 pt-2 border-t border-slate-100 flex justify-end">
                      <button
                        type="button"
                        data-testid={`map-card-export-pdf-${store.location.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onExportLocationPdf(store.location);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-[#0A1628] bg-[#C8A661]/15 border border-[#C8A661]/50 hover:bg-[#C8A661]/25 transition-colors cursor-pointer"
                      >
                        <FileDown className="w-3 h-3 text-[#0A1628]" aria-hidden="true" />
                        <span>Equipment &amp; PM PDF</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {!resolving &&
              unmappedLocations.map((loc) => (
                <div
                  key={loc.id}
                  className="wbh-hover-elevate-card rounded-md border border-amber-200/80 p-3 bg-amber-50/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0A1628] truncate">
                      {loc.name}
                    </span>
                    <span className="text-[10px] font-medium text-amber-700 shrink-0">
                      Address Pending
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {loc.address}
                  </div>
                  {onExportLocationPdf && (
                    <div className="mt-2 pt-2 border-t border-amber-200/60 flex justify-end">
                      <button
                        type="button"
                        data-testid={`map-card-export-pdf-${loc.id}`}
                        onClick={() => onExportLocationPdf(loc)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-[#0A1628] bg-white border border-[#C8A661]/55 hover:bg-[#C8A661]/15 transition-colors cursor-pointer"
                      >
                        <FileDown className="w-3 h-3 text-[#0A1628]" aria-hidden="true" />
                        <span>Equipment &amp; PM PDF</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function MyStoresPortfolioMapGate(props: MyStoresPortfolioMapProps) {
  const { isConfigured, configResolved } = useMapsAvailability();

  if (props.locations.length === 0) {
    return (
      <section aria-label="Portfolio geographic distribution map">
        <InstitutionalEmptyState
          testId="my-stores-portfolio-map"
          schematic="radar"
          layout="horizontal"
          compact
          eyebrow="Portfolio Footprint Map"
          title="Map every store to spot route density & portfolio exit upside"
          description="Add or CSV-import your locations below to plot every storefront with live pin clustering, status markers, and regional overlap."
          framework={{
            what: 'Plots all owned or target laundromats on one interactive Google Map with active, setup, and maintenance status pins.',
            why: 'Clustered multi-store portfolios share techs, WDF delivery vans, and parts—commanding 0.5x–1.0x higher exit multiples ($150k–$250k+ extra equity).',
            how: 'Log your first store or import a CSV below; coordinates resolve automatically with zero manual pin dropping.',
          }}
        />
      </section>
    );
  }

  if (!configResolved) {
    return (
      <MapPanelSkeleton
        testId="my-stores-portfolio-map"
        title="Portfolio Footprint Map"
        subtitle="Geocoding your store addresses and clustering multi-unit service territories..."
        whyNote="Route clustering lowers technician & pickup/delivery overhead—directly expanding portfolio EBITDA and exit valuation."
        rosterHeading="Store Pin Directory"
      />
    );
  }

  if (!isConfigured) {
    return (
      <section
        data-testid="my-stores-portfolio-map"
        className="border border-slate-200 rounded-lg bg-[#F8FAFC] p-6 space-y-2"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0A1628]">
          <MapPin className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
          <span>Portfolio Footprint Map</span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Interactive Google Maps store visualization is ready once{' '}
          <code className="font-mono text-[#1D3461]">VITE_GOOGLE_MAPS_API_KEY</code> is configured in the runtime environment.
        </p>
      </section>
    );
  }

  return <MyStoresPortfolioMapInner {...props} />;
}

export default function MyStoresPortfolioMap(props: MyStoresPortfolioMapProps) {
  // Maps provider is scoped to this map component (not app-wide): pages
  // without a portfolio map must not load the Maps JS API or fire the
  // /api/maps-config fetch.
  return (
    <GoogleMapsProvider>
      <MyStoresPortfolioMapGate {...props} />
    </GoogleMapsProvider>
  );
}
