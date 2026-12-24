import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Building2,
  CheckCircle2,
  Database,
  Loader2,
  MapPin,
  Plus,
  Scale,
  X,
} from 'lucide-react';
import {
  matchComparableClosedDeals,
  type ClosedCompDealStructure,
  type ClosedCompVerificationType,
  type ClosedDealComp,
  getClosedCompDisplayMeta,
} from '../../shared/data/closedComps';
import {
  getStateMarketCalibration,
  type UsMarketArchetype,
} from '../../shared/data/usMarketCalibration';
import {
  fetchPublicClosedComps,
  logVerifiedClosedComp,
} from '../lib/closedCompsFirestore';
import {
  auth,
  fetchFirestoreUserRole,
  isAuthorizedAdminUser,
} from '../lib/firebase';

export interface BovClosedCompsCardProps {
  locationQuery: string;
  dealStructure: ClosedCompDealStructure;
  annualGrossRevenue: number;
  recastSde: number;
  impliedMultiple: number;
  leaseYearsRemaining: number;
  totalMachines?: number;
}

function fmtUsd(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(val));
}

function fmtCompactUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${Math.round(val / 1_000)}k`;
  return fmtUsd(val);
}

/** Approximate geographic coordinates [lat, lng] by state code for Comp Map plotting. */
const STATE_COORDS: Record<string, [number, number]> = {
  AL: [32.8, -86.8], AK: [64.0, -152.0], AZ: [33.5, -112.1], AR: [34.8, -92.3],
  CA: [36.8, -119.7], CO: [39.7, -105.0], CT: [41.6, -72.7], DE: [39.1, -75.5],
  FL: [27.9, -81.6], GA: [33.7, -84.4], HI: [21.3, -157.8], ID: [43.6, -116.2],
  IL: [41.8, -87.7], IN: [39.8, -86.2], IA: [41.6, -93.6], KS: [38.9, -95.2],
  KY: [38.2, -85.7], LA: [30.0, -90.1], ME: [44.3, -69.8], MD: [39.3, -76.6],
  MA: [42.3, -71.1], MI: [42.4, -83.1], MN: [44.9, -93.3], MS: [32.3, -90.2],
  MO: [38.6, -90.2], MT: [46.6, -112.0], NE: [41.2, -96.0], NV: [36.2, -115.1],
  NH: [43.2, -71.5], NJ: [40.7, -74.2], NM: [35.1, -106.6], NY: [40.7, -74.0],
  NC: [35.2, -80.8], ND: [46.8, -100.8], OH: [39.9, -83.0], OK: [35.5, -97.5],
  OR: [45.5, -122.7], PA: [40.0, -75.2], RI: [41.8, -71.4], SC: [34.0, -81.0],
  SD: [43.5, -96.7], TN: [36.1, -86.8], TX: [30.3, -97.7], UT: [40.7, -111.9],
  VT: [44.3, -72.6], VA: [37.5, -77.4], WA: [47.6, -122.3], WV: [38.3, -81.6],
  WI: [43.0, -87.9], WY: [41.1, -104.8], DC: [38.9, -77.0], US: [39.5, -98.3],
};

function projectUsCoord(stateCode: string, metroHint?: string): { x: number; y: number } {
  const hint = (metroHint ?? '').toLowerCase();
  let [lat, lng] = STATE_COORDS[stateCode.toUpperCase()] ?? STATE_COORDS.US;
  if (hint.includes('san francisco') || hint.includes('oakland') || hint.includes('bay')) {
    [lat, lng] = [37.77, -122.42];
  } else if (hint.includes('los angeles') || hint.includes('orange') || hint.includes('anaheim')) {
    [lat, lng] = [34.05, -118.24];
  } else if (hint.includes('san diego')) {
    [lat, lng] = [32.72, -117.16];
  } else if (hint.includes('seattle')) {
    [lat, lng] = [47.61, -122.33];
  } else if (hint.includes('austin')) {
    [lat, lng] = [30.27, -97.74];
  } else if (hint.includes('dallas') || hint.includes('fort worth')) {
    [lat, lng] = [32.78, -96.8];
  } else if (hint.includes('houston')) {
    [lat, lng] = [29.76, -95.37];
  } else if (hint.includes('miami') || hint.includes('fort lauderdale')) {
    [lat, lng] = [25.76, -80.19];
  } else if (hint.includes('new york') || hint.includes('brooklyn') || hint.includes('queens') || hint.includes('nyc')) {
    [lat, lng] = [40.71, -74.01];
  } else if (hint.includes('chicago')) {
    [lat, lng] = [41.88, -87.63];
  } else if (hint.includes('atlanta')) {
    [lat, lng] = [33.75, -84.39];
  } else if (hint.includes('phoenix')) {
    [lat, lng] = [33.45, -112.07];
  } else if (hint.includes('denver')) {
    [lat, lng] = [39.74, -104.99];
  }
  // Linear equirectangular projection over contiguous U.S. bounds (lng -125..-66, lat 24..50)
  const clampedLng = Math.max(-125, Math.min(-66, lng));
  const clampedLat = Math.max(24, Math.min(50, lat));
  const x = 36 + ((clampedLng - -125) / (-66 - -125)) * 488;
  const y = 26 + ((50 - clampedLat) / (50 - 24)) * 168;
  return { x, y };
}

export default function BovClosedCompsCard({
  locationQuery,
  dealStructure,
  annualGrossRevenue,
  recastSde,
  impliedMultiple,
  leaseYearsRemaining,
  totalMachines,
}: BovClosedCompsCardProps) {
  const [liveComps, setLiveComps] = useState<ClosedDealComp[]>([]);
  const [loadingComps, setLoadingComps] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);

  const calibration = useMemo(
    () => getStateMarketCalibration(locationQuery),
    [locationQuery]
  );

  const [regionLabel, setRegionLabel] = useState('');
  const [metroName, setMetroName] = useState('');
  const [stateCode, setStateCode] = useState<string>(calibration?.stateCode ?? 'KY');
  const [marketArchetype, setMarketArchetype] = useState<UsMarketArchetype>(
    calibration?.marketArchetype ?? 'rural_regional'
  );
  const [compStructure, setCompStructure] = useState<ClosedCompDealStructure>(dealStructure);
  const [compGross, setCompGross] = useState('350000');
  const [compSde, setCompSde] = useState('135000');
  const [compSalePrice, setCompSalePrice] = useState('540000');
  const [compMultiple, setCompMultiple] = useState('4.00');
  const [compLeaseYears, setCompLeaseYears] = useState('12');
  const [compMachines, setCompMachines] = useState('46');
  const [compAge, setCompAge] = useState('6');
  const [compQuarter, setCompQuarter] = useState('2026 Q1');
  const [compVerification, setCompVerification] =
    useState<ClosedCompVerificationType>('utility_card_verified');
  const [compNotes, setCompNotes] = useState('');

  useEffect(() => {
    let active = true;
    void fetchPublicClosedComps()
      .then((records) => {
        if (active) setLiveComps(records);
      })
      .finally(() => {
        if (active) setLoadingComps(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setIsAdmin(false);
        return;
      }
      if (isAuthorizedAdminUser(user)) {
        setIsAdmin(true);
        return;
      }
      void fetchFirestoreUserRole(user.uid).then((role) => {
        setIsAdmin(isAuthorizedAdminUser(user, role));
      });
    });
    return unsub;
  }, []);

  const summary = useMemo(
    () =>
      matchComparableClosedDeals({
        stateCode: calibration?.stateCode ?? 'US',
        marketArchetype: calibration?.marketArchetype ?? 'midwest_suburban',
        dealStructure,
        annualGross: annualGrossRevenue,
        annualSde: recastSde,
        impliedMultiple,
        leaseYearsRemaining,
        machineCount: totalMachines,
        liveFirestoreComps: liveComps,
      }),
    [
      calibration,
      dealStructure,
      annualGrossRevenue,
      recastSde,
      impliedMultiple,
      leaseYearsRemaining,
      totalMachines,
      liveComps,
    ]
  );

  async function handleSubmitComp(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    setSubmitting(true);
    try {
      const saved = await logVerifiedClosedComp({
        regionLabel: regionLabel.trim() || `${metroName.trim()}, ${stateCode.trim().toUpperCase()}`,
        metroName: metroName.trim() || stateCode.trim().toUpperCase(),
        stateCode: stateCode.trim().toUpperCase(),
        marketArchetype,
        dealStructure: compStructure,
        annualGross: Number(compGross) || 0,
        annualSde: Number(compSde) || 0,
        salePrice: Number(compSalePrice) || 0,
        multiplePaid: Number(compMultiple) || 0,
        leaseYearsAtSale: Number(compLeaseYears) || 10,
        machineCount: Number(compMachines) || 40,
        equipmentAgeYears: Number(compAge) || 6,
        closedQuarter: compQuarter.trim() || '2026 Q1',
        verificationType: compVerification,
        notes: compNotes.trim() || 'Verified closed laundromat transaction.',
      });
      setLiveComps((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      setFormSuccess(`Logged verified closed comp: ${saved.regionLabel} (${saved.multiplePaid.toFixed(2)}x)`);
      setRegionLabel('');
      setMetroName('');
      setCompNotes('');
      setDrawerOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save closed comp to Firestore.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const alignmentTone =
    summary.alignmentLabel === 'Aligned with Closed Comps'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : summary.alignmentLabel === 'No Close Comps'
        ? 'bg-amber-100 text-amber-950 border-amber-300'
        : summary.alignmentLabel === 'Above Closed Comps'
          ? 'bg-amber-50 text-amber-900 border-amber-200'
          : 'bg-sky-50 text-sky-900 border-sky-200';

  return (
    <div
      data-testid="bov-closed-comps-card"
      className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 bg-[#0A1628] text-white flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold text-[#C8A661] flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Market comps</span>
          </div>
          <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug mt-0.5">
            {summary.hasCloseComps
              ? `How ${summary.matches.length} comparable ${summary.matches.length === 1 ? 'store prices' : 'stores price'}`
              : `No close comps — ${summary.matches.length} larger ${summary.matches.length === 1 ? 'store' : 'stores'} shown for context only`}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 border border-white/15 px-2.5 py-1 text-[11px] font-mono text-slate-200 tabular-nums">
            <Database className="w-3 h-3 text-[#C8A661] shrink-0" aria-hidden="true" />
            {loadingComps
              ? 'Syncing...'
              : `${summary.totalPoolCount} benchmarks${summary.liveFirestoreCount > 0 ? ` (${summary.liveFirestoreCount} live closings)` : ''}`}
          </span>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="min-h-[32px] px-2.5 py-1 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              {drawerOpen ? <X className="w-3.5 h-3.5" aria-hidden="true" /> : <Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{drawerOpen ? 'Close' : 'Log Closed Comp'}</span>
            </button>
          )}
        </div>
      </div>

      <p
        data-testid="comps-source-note"
        className="px-4 sm:px-5 py-2 bg-white border-b border-slate-200 text-[11px] text-slate-500 leading-snug"
      >
        Representative market comps built from typical closed-sale ranges for similar stores, not
        specific verified transactions.
        {summary.liveFirestoreCount > 0 ? ' Comps marked Live are logged real closings.' : ''}
      </p>

      {/* Median Comparison Strip */}
      <div className="px-4 sm:px-5 py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-slate-600">
            Median Comp Multiple:{' '}
            <strong className="font-mono text-[#0A1628] tabular-nums">
              {summary.medianCompMultiple !== null
                ? `${summary.medianCompMultiple.toFixed(2)}x`
                : 'Not applied (no close comps)'}
            </strong>
          </span>
          <span className="text-slate-600">
            Your Implied Multiple:{' '}
            <strong className="font-mono text-[#0A1628] tabular-nums">
              {impliedMultiple.toFixed(2)}x
            </strong>
          </span>
          {summary.deltaVsModelMultiple !== null && (
            <span className="text-slate-600">
              Spread:{' '}
              <strong className="font-mono text-[#0A1628] tabular-nums">
                {summary.deltaVsModelMultiple > 0 ? '+' : ''}
                {summary.deltaVsModelMultiple.toFixed(2)}x
              </strong>
            </span>
          )}
        </div>

        <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${alignmentTone}`}>
          {summary.alignmentLabel}
        </span>
      </div>

      {summary.noCloseCompsNote && (
        <div
          data-testid="comps-no-close-match-banner"
          className="px-4 sm:px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 font-semibold leading-relaxed"
        >
          {summary.noCloseCompsNote}
        </div>
      )}

      {/* Interactive Comp Map — Subject Store vs. Source-Tagged Comps */}
      <div
        data-testid="bov-comp-map"
        className="px-4 sm:px-5 py-3.5 bg-[#0A1628]/[0.03] border-b border-slate-200 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0A1628]">
            <MapPin className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
            <span>
              Comp Map — Subject Store + {summary.matches.length} Mapped{' '}
              {summary.matches.length === 1 ? 'Comp' : 'Comps'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
            <span className="inline-flex items-center gap-1 text-[#0A1628]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#C8A661] border border-[#0A1628]" />
              Subject Store
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-800">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
              LIVE Closing
            </span>
            <span className="inline-flex items-center gap-1 text-sky-800">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1B7A78]" />
              BENCHMARK (Comparable)
            </span>
            <span className="inline-flex items-center gap-1 text-amber-800">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              NOT COMPARABLE
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-[#0A1628] p-2.5 overflow-hidden">
          {(() => {
            const subjectPt = projectUsCoord(calibration?.stateCode ?? 'US', locationQuery);
            const plottedComps = summary.matches.map((comp, idx) => {
              const raw = projectUsCoord(comp.stateCode, comp.metroName || comp.regionLabel);
              const jitterX = (idx - 1) * 8;
              const jitterY = idx === 1 ? -6 : 5;
              const meta = getClosedCompDisplayMeta(comp);
              return { comp, meta, x: raw.x + jitterX, y: raw.y + jitterY };
            });
            const activeComp =
              plottedComps.find((p) => p.comp.id === selectedCompId) ?? plottedComps[0] ?? null;

            return (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                <div className="lg:col-span-8">
                  <svg
                    viewBox="0 0 560 220"
                    role="img"
                    aria-label="Interactive U.S. map plotting the subject laundromat and matched comparable stores"
                    className="w-full h-auto block"
                  >
                    {/* Subtle lat/lng graticule */}
                    {[60, 110, 160].map((gy) => (
                      <line key={`h-${gy}`} x1={24} y1={gy} x2={536} y2={gy} stroke="#1E3354" strokeWidth={0.75} strokeDasharray="3 4" />
                    ))}
                    {[120, 220, 320, 420, 500].map((gx) => (
                      <line key={`v-${gx}`} x1={gx} y1={16} x2={gx} y2={204} stroke="#1E3354" strokeWidth={0.75} strokeDasharray="3 4" />
                    ))}
                    {/* Stylized contiguous U.S. silhouette */}
                    <path
                      d="M 48 40 L 145 34 L 245 34 L 348 44 L 448 52 L 516 42 L 528 66 L 494 96 L 478 134 L 456 176 L 434 198 L 414 166 L 368 164 L 328 176 L 284 198 L 254 172 L 194 162 L 122 152 L 62 126 L 40 82 Z"
                      fill="#12233E"
                      stroke="#2B466E"
                      strokeWidth={1.25}
                    />
                    {/* Connecting sightlines from subject store to each comp */}
                    {plottedComps.map(({ comp, x, y }) => (
                      <line
                        key={`line-${comp.id}`}
                        x1={subjectPt.x}
                        y1={subjectPt.y}
                        x2={x}
                        y2={y}
                        stroke={comp.sizeComparable ? '#2BB5B2' : '#F59E0B'}
                        strokeOpacity={0.38}
                        strokeWidth={1.1}
                        strokeDasharray="3 3"
                      />
                    ))}
                    {/* Comp pins */}
                    {plottedComps.map(({ comp, meta, x, y }, idx) => {
                      const isSelected = activeComp?.comp.id === comp.id;
                      const fill = !comp.sizeComparable
                        ? '#F59E0B'
                        : !meta.isModeled
                          ? '#10B981'
                          : '#2BB5B2';
                      return (
                        <g
                          key={comp.id}
                          onClick={() => setSelectedCompId(comp.id)}
                          className="cursor-pointer"
                        >
                          {isSelected && (
                            <circle cx={x} cy={y} r={12} fill={fill} fillOpacity={0.22} />
                          )}
                          <circle
                            cx={x}
                            cy={y}
                            r={isSelected ? 6.5 : 5.2}
                            fill={fill}
                            stroke="#FFFFFF"
                            strokeWidth={isSelected ? 2 : 1.2}
                          />
                          <text
                            x={x}
                            y={y - 9}
                            textAnchor="middle"
                            fill="#E2E8F0"
                            fontSize={9}
                            fontWeight={700}
                          >
                            #{idx + 1} {comp.stateCode} · {comp.multiplePaid.toFixed(1)}x
                          </text>
                        </g>
                      );
                    })}
                    {/* Subject Store pin */}
                    <g>
                      <circle cx={subjectPt.x} cy={subjectPt.y} r={13} fill="#C8A661" fillOpacity={0.25} />
                      <circle
                        cx={subjectPt.x}
                        cy={subjectPt.y}
                        r={6.5}
                        fill="#C8A661"
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      />
                      <text
                        x={subjectPt.x}
                        y={subjectPt.y + 18}
                        textAnchor="middle"
                        fill="#F4E2B5"
                        fontSize={9.5}
                        fontWeight={800}
                      >
                        Subject ({calibration?.stateCode ?? 'US'})
                      </text>
                    </g>
                  </svg>
                </div>

                {/* Selected pin readout */}
                <div className="lg:col-span-4 rounded-md bg-white/[0.06] border border-white/15 p-3 text-white space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#E5C989] font-bold">
                    {activeComp ? 'Selected Map Pin' : 'No Comps Plotted'}
                  </div>
                  {activeComp ? (
                    <>
                      <div className="text-xs font-extrabold leading-snug">
                        {activeComp.comp.regionLabel}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                            !activeComp.comp.sizeComparable
                              ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                              : !activeComp.meta.isModeled
                                ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/40'
                                : 'bg-teal-400/20 text-teal-200 border border-teal-400/40'
                          }`}
                        >
                          {!activeComp.comp.sizeComparable
                            ? 'NOT COMPARABLE'
                            : !activeComp.meta.isModeled
                              ? 'LIVE CLOSING'
                              : 'BENCHMARK'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-mono text-slate-200">
                          {activeComp.comp.multiplePaid.toFixed(2)}x · {fmtCompactUsd(activeComp.comp.salePrice)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-snug">
                        Gross {fmtCompactUsd(activeComp.comp.annualGross)} · SDE {fmtCompactUsd(activeComp.comp.annualSde)} · {activeComp.comp.machineCount} machines · {activeComp.comp.leaseYearsAtSale}yr lease
                      </p>
                      {!summary.hasCloseComps && (
                        <p className="text-[10px] text-amber-200 leading-snug">
                          Shown for national context only — not used to price your store because size differs by &gt;2x.
                        </p>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Admin-Only Log New Closed Comp Drawer */}
      {isAdmin && drawerOpen && (
        <form
          onSubmit={handleSubmitComp}
          className="px-4 sm:px-5 py-4 bg-amber-50/60 border-b border-amber-200 space-y-3"
        >
          <div className="text-xs font-extrabold text-[#0A1628]">
            Log Anonymized Verified Closed Deal to Firestore (`closed_comps`)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Region Label</span>
              <input
                type="text"
                required
                placeholder="e.g. Louisville Metro, KY"
                value={regionLabel}
                onChange={(e) => setRegionLabel(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Metro / City</span>
              <input
                type="text"
                required
                placeholder="Louisville"
                value={metroName}
                onChange={(e) => setMetroName(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">State (2-Letter)</span>
              <input
                type="text"
                required
                maxLength={2}
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs uppercase text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Annual Gross ($)</span>
              <input
                type="number"
                required
                min={10000}
                value={compGross}
                onChange={(e) => setCompGross(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Verified SDE ($)</span>
              <input
                type="number"
                required
                min={5000}
                value={compSde}
                onChange={(e) => setCompSde(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Closed Sale Price ($)</span>
              <input
                type="number"
                required
                min={20000}
                value={compSalePrice}
                onChange={(e) => setCompSalePrice(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Multiple Paid (x)</span>
              <input
                type="number"
                step="0.05"
                required
                min={0.5}
                max={12}
                value={compMultiple}
                onChange={(e) => setCompMultiple(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Deal Structure</span>
              <select
                value={compStructure}
                onChange={(e) => setCompStructure(e.target.value as ClosedCompDealStructure)}
                className="w-full h-9 px-2 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628]"
              >
                <option value="business_only">Business Only</option>
                <option value="business_and_real_estate">Business + Real Estate</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Market Archetype</span>
              <select
                value={marketArchetype}
                onChange={(e) => setMarketArchetype(e.target.value as UsMarketArchetype)}
                className="w-full h-9 px-2 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628]"
              >
                <option value="urban_coastal">Urban Coastal</option>
                <option value="sunbelt_growth">Sunbelt Growth</option>
                <option value="midwest_suburban">Midwest Suburban</option>
                <option value="mountain_west">Mountain West</option>
                <option value="rural_regional">Rural / Regional</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Lease Yrs / Machines / Age</span>
              <div className="grid grid-cols-3 gap-1">
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={compLeaseYears}
                  onChange={(e) => setCompLeaseYears(e.target.value)}
                  aria-label="Lease years at sale"
                  className="h-9 px-2 rounded-md border border-slate-300 bg-white font-mono text-xs text-[#0A1628]"
                />
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={compMachines}
                  onChange={(e) => setCompMachines(e.target.value)}
                  aria-label="Machine count"
                  className="h-9 px-2 rounded-md border border-slate-300 bg-white font-mono text-xs text-[#0A1628]"
                />
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={compAge}
                  onChange={(e) => setCompAge(e.target.value)}
                  aria-label="Equipment age years"
                  className="h-9 px-2 rounded-md border border-slate-300 bg-white font-mono text-xs text-[#0A1628]"
                />
              </div>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Closed Quarter</span>
              <input
                type="text"
                value={compQuarter}
                onChange={(e) => setCompQuarter(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-700">Verification</span>
              <select
                value={compVerification}
                onChange={(e) => setCompVerification(e.target.value as ClosedCompVerificationType)}
                className="w-full h-9 px-2 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628]"
              >
                <option value="utility_card_verified">Utility + Card Verified</option>
                <option value="tax_return_verified">IRS Tax Return Verified</option>
                <option value="hybrid_partial">Hybrid Audit</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="block text-[11px] font-bold text-slate-700">Anonymized Underwriting Notes</span>
            <input
              type="text"
              required
              placeholder="Equipment brand, rent %, SBA structure, verification summary..."
              value={compNotes}
              onChange={(e) => setCompNotes(e.target.value)}
              className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628]"
            />
          </label>
          {formError && (
            <div className="text-xs font-semibold text-red-700">{formError}</div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-3.5 py-1.5 rounded-md bg-[#0A1628] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>Save Verified Comp</span>
            </button>
          </div>
        </form>
      )}

      {formSuccess && (
        <div className="px-4 sm:px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{formSuccess}</span>
        </div>
      )}

      {/* Top 3 Matched Comps Grid */}
      <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
        {summary.matches.map((comp) => {
          const display = getClosedCompDisplayMeta(comp);
          return (
          <div
            key={comp.id}
            className={`rounded-lg border p-3.5 flex flex-col justify-between gap-2.5 min-w-0 ${
              comp.sizeComparable
                ? 'border-slate-200 bg-[#F8FAFC]'
                : 'border-amber-200 bg-amber-50/40'
            }`}
          >
            <div className="space-y-1.5 min-w-0">
              {!comp.sizeComparable && (
                <div className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[9px] font-mono font-extrabold uppercase tracking-wider text-amber-950">
                  NOT COMPARABLE · Larger Store (Not Applied)
                </div>
              )}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#0A1628] leading-snug break-words">
                    {comp.regionLabel}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1.5">
                    <span
                      className={`px-1 rounded text-[9px] font-bold uppercase tracking-wider ${
                        display.isModeled
                          ? 'bg-slate-200 text-slate-600'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {display.badgeLabel}
                    </span>
                    <span>{display.subtitle}</span>
                  </div>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-[#0A1628] text-[#E5C989] font-mono text-[10px] font-extrabold tabular-nums shrink-0">
                  {comp.multiplePaid.toFixed(2)}x
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
                <div className="rounded bg-white border border-slate-200 px-1.5 py-1.5 min-w-0">
                  <div className="text-[10px] text-slate-500">Gross</div>
                  <div className="font-mono text-[11px] font-extrabold text-[#0A1628] tabular-nums truncate">
                    {fmtCompactUsd(comp.annualGross)}
                  </div>
                </div>
                <div className="rounded bg-white border border-slate-200 px-1.5 py-1.5 min-w-0">
                  <div className="text-[10px] text-slate-500">SDE</div>
                  <div className="font-mono text-[11px] font-extrabold text-emerald-700 tabular-nums truncate">
                    {fmtCompactUsd(comp.annualSde)}
                  </div>
                </div>
                <div className="rounded bg-white border border-slate-200 px-1.5 py-1.5 min-w-0">
                  <div className="text-[10px] text-slate-500">{display.priceLabel}</div>
                  <div className="font-mono text-[11px] font-extrabold text-[#0A1628] tabular-nums truncate">
                    {fmtCompactUsd(comp.salePrice)}
                  </div>
                </div>
              </div>

              {comp.sizeMismatchReason && (
                <p className="text-[10px] font-semibold text-amber-900 leading-snug">
                  {comp.sizeMismatchReason}
                </p>
              )}

              {display.showNotes && (
                <p className="text-[11px] text-slate-600 leading-snug">
                  {comp.notes}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-500">
              <span className="inline-flex items-center gap-1 font-mono">
                <Building2 className="w-3 h-3 text-[#1B7A78] shrink-0" aria-hidden="true" />
                {comp.machineCount} mach · {comp.leaseYearsAtSale}yr lease
              </span>
              <span className="font-mono font-bold text-[#1B7A78] tabular-nums">
                {comp.sizeComparable ? `${comp.similarityScore}% match` : 'Scale mismatch'}
              </span>
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}
