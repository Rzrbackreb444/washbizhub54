import { useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  ExternalLink,
  Eye,
  Map as MapIcon,
  Satellite,
  Star,
} from 'lucide-react';
import GoogleMapsProvider, { useMapsAvailability } from './GoogleMapsProvider';
import LaundromatCompetitorMap from './LaundromatCompetitorMap';
import { MAPS_ATTRIBUTION_ID, MAPS_MAP_ID } from '../lib/google-maps';
import type {
  DossierReconResponse,
  DossierSourceStatus,
} from '../types/deal-dossier';

type VisualTab = 'street_view' | 'aerial' | 'competitors';

interface DossierReconVisualStripProps {
  recon: DossierReconResponse;
}

export function SourceStatusBadge({
  status,
  envKey,
  optional = false,
}: {
  status: DossierSourceStatus;
  envKey?: string;
  optional?: boolean;
}) {
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
        <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
        Live
      </span>
    );
  }
  if (status === 'not_configured') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800"
        title={envKey ? `Configure ${envKey} on server` : undefined}
      >
        <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
        {optional ? 'Optional Key Not Set' : 'Key Not Configured'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
      <span className="w-2 h-2 rounded-full bg-slate-400" aria-hidden="true" />
      Unavailable
    </span>
  );
}

function DossierReconVisualStripGate({
  recon,
}: DossierReconVisualStripProps) {
  const [activeTab, setActiveTab] = useState<VisualTab>('street_view');
  const { isConfigured: mapsJsConfigured } = useMapsAvailability();

  const coords = recon.coordinates;
  const radiusCounts = recon.cleanbi.radiusCounts;
  const competitors = recon.cleanbi.competitors;

  return (
    <section
      aria-label="Property visual reconnaissance"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      {/* 3-Tab Visual Strip Header */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Visual reconnaissance views"
          className="inline-flex items-center p-1 bg-slate-200/70 rounded-md gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'street_view'}
            onClick={() => setActiveTab('street_view')}
            className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'street_view'
                ? 'bg-[#0A1628] text-white'
                : 'text-slate-700 hover:text-[#0A1628]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>1. Street View</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'aerial'}
            onClick={() => setActiveTab('aerial')}
            className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'aerial'
                ? 'bg-[#0A1628] text-white'
                : 'text-slate-700 hover:text-[#0A1628]'
            }`}
          >
            <Satellite className="w-3.5 h-3.5" aria-hidden="true" />
            <span>2. Aerial / Satellite</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'competitors'}
            onClick={() => setActiveTab('competitors')}
            className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'competitors'
                ? 'bg-[#0A1628] text-white'
                : 'text-slate-700 hover:text-[#0A1628]'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>3. 1/3/5-Mi Competitors</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {activeTab === 'street_view' && (
            <SourceStatusBadge
              status={recon.streetView.status}
              envKey={recon.streetView.envKey}
            />
          )}
          {activeTab === 'aerial' && (
            <SourceStatusBadge
              status={recon.aerialView.status}
              envKey={recon.aerialView.envKey}
            />
          )}
          {activeTab === 'competitors' && (
            <SourceStatusBadge
              status={
                recon.cleanbi.enrichmentMode === 'live_google_maps'
                  ? 'live'
                  : recon.cleanbi.enrichmentMode === 'fallback_no_key'
                    ? 'not_configured'
                    : 'unavailable'
              }
              envKey="GOOGLE_MAPS_API_KEY"
            />
          )}
        </div>
      </div>

      {/* Tab 1: Street View */}
      {activeTab === 'street_view' && (
        <div className="p-4 space-y-3">
          {recon.streetView.data?.imageDataUrl ? (
            <div className="space-y-2.5">
              <div className="relative rounded-md overflow-hidden border border-slate-200 bg-slate-100 aspect-[16/9]">
                <img
                  src={recon.streetView.data.imageDataUrl}
                  alt={`Street View exterior of ${recon.formattedAddress}`}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  {recon.streetView.message} Inspect storefront signage, parking count, and corridor visibility.
                </span>
                <a
                  href={recon.streetView.data.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#1D3461] hover:text-[#0A1628]"
                >
                  <span>Open 360° Street View</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-2">
              <Building2 className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#0A1628]">
                Street View Static Imagery {recon.streetView.status === 'not_configured' ? 'Key Not Configured' : 'Unavailable'}
              </p>
              <p className="text-xs text-slate-600 max-w-lg mx-auto">
                {recon.streetView.message}
              </p>
              {recon.streetView.data?.googleMapsUrl && (
                <div className="pt-1">
                  <a
                    href={recon.streetView.data.googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D3461] underline underline-offset-4"
                  >
                    <span>Inspect Street View on Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Aerial / Satellite View */}
      {activeTab === 'aerial' && (
        <div className="p-4 space-y-4">
          {recon.aerialView.data?.aerialVideoUrl && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                Google 3D Aerial View Flyover
              </div>
              <video
                src={recon.aerialView.data.aerialVideoUrl}
                controls
                muted
                playsInline
                className="w-full rounded-md border border-slate-200 max-h-[320px] bg-black"
              />
            </div>
          )}

          {coords && mapsJsConfigured ? (
            <div className="space-y-2">
              <div className="h-[340px] w-full rounded-md overflow-hidden border border-slate-200 bg-slate-100">
                <GoogleMap
                  key={`${coords.lat},${coords.lng}`}
                  mapId={MAPS_MAP_ID}
                  internalUsageAttributionIds={[MAPS_ATTRIBUTION_ID]}
                  defaultCenter={coords}
                  defaultZoom={18}
                  mapTypeId="hybrid"
                  gestureHandling="cooperative"
                  className="w-full h-full"
                >
                  <AdvancedMarker
                    position={coords}
                    title={`Subject Site: ${recon.formattedAddress}`}
                  >
                    <Pin
                      background="#0A1628"
                      borderColor="#C8A661"
                      glyphColor="#C8A661"
                      scale={1.15}
                    />
                  </AdvancedMarker>
                </GoogleMap>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Interactive Satellite Hybrid View — inspect strip-center ingress/egress, anchor tenants, and dedicated parking stalls.
                </span>
                {recon.aerialView.data?.googleMapsSatelliteUrl && (
                  <a
                    href={recon.aerialView.data.googleMapsSatelliteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#1D3461] hover:text-[#0A1628]"
                  >
                    <span>Open Satellite in Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          ) : recon.aerialView.data?.satelliteImageDataUrl ? (
            <div className="space-y-2">
              <img
                src={recon.aerialView.data.satelliteImageDataUrl}
                alt={`Satellite aerial view of ${recon.formattedAddress}`}
                className="w-full rounded-md border border-slate-200 object-cover max-h-[360px]"
              />
              <p className="text-xs text-slate-600">{recon.aerialView.message}</p>
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-2">
              <Satellite className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#0A1628]">
                Aerial / Satellite View {recon.aerialView.status === 'not_configured' ? 'Key Not Configured' : 'Unavailable'}
              </p>
              <p className="text-xs text-slate-600 max-w-lg mx-auto">
                {recon.aerialView.message}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: 1/3/5-Mile Competitor Map */}
      {activeTab === 'competitors' && (
        <div className="p-4 space-y-4">
          {radiusCounts && (
            <div className="grid grid-cols-3 border border-slate-200 rounded-md divide-x divide-slate-200 bg-slate-50/70">
              <div className="p-3 text-center">
                <div className="text-[11px] font-medium text-slate-500">Within 1 Mile</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-[#0A1628]">
                  {radiusCounts.within1Mile}
                </div>
              </div>
              <div className="p-3 text-center">
                <div className="text-[11px] font-medium text-slate-500">Within 3 Miles</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-[#0A1628]">
                  {radiusCounts.within3Miles}
                </div>
              </div>
              <div className="p-3 text-center">
                <div className="text-[11px] font-medium text-slate-500">Within 5 Miles</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-[#0A1628]">
                  {radiusCounts.within5Miles}
                </div>
              </div>
            </div>
          )}

          <LaundromatCompetitorMap
            address={recon.formattedAddress}
            resolvedLocation={coords}
            radiusMiles={3}
            title="Live 3-Mile Laundromat Competitor Map"
          />

          {competitors.length > 0 && (
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold">
                    <th className="py-2.5 px-3">Verified Competitor</th>
                    <th className="py-2.5 px-3 text-right">Distance</th>
                    <th className="py-2.5 px-3 text-right">Google Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {competitors.slice(0, 8).map((c) => (
                    <tr key={c.placeId} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[#0A1628]">{c.name}</div>
                        <div className="text-[11px] text-slate-500">{c.formattedAddress}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-[#1D3461]">
                        {c.distanceMiles.toFixed(2)} mi
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {c.rating !== null ? (
                          <span className="inline-flex items-center justify-end gap-1">
                            <Star
                              className="w-3 h-3 text-[#C8A661] fill-[#C8A661]"
                              aria-hidden="true"
                            />
                            {c.rating.toFixed(1)} ({c.userRatingCount ?? 0})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function DossierReconVisualStrip(props: DossierReconVisualStripProps) {
  // Maps provider is scoped to this map-bearing component (not app-wide):
  // pages without a recon map must not load the Maps JS API or fire the
  // /api/maps-config fetch. (The embedded LaundromatCompetitorMap mounts
  // its own scoped provider as well; the Maps loader is a singleton.)
  return (
    <GoogleMapsProvider>
      <DossierReconVisualStripGate {...props} />
    </GoogleMapsProvider>
  );
}
