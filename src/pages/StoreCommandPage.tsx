import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Compass,
  Droplets,
  Loader2,
  Lock,
  MapPin,
  Sliders,
  Sun,
  Truck,
  Wrench,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import SeoHead from '../components/SeoHead';
import { SEO_METADATA } from '../config/seoMetadata';
import { buildStoreCommandJsonLd } from '../lib/seo-schemas';
import UtilityBillVerifierWidget from '../components/UtilityBillVerifierWidget';
import BlurredPaywallGate from '../components/BlurredPaywallGate';
import ProPaywallModal from '../components/ProPaywallModal';
import CompetitorIntelligencePanel from '../components/CompetitorIntelligencePanel';
import { PlainEnglishMetricGrid } from '../components/PlainEnglishCallout';
import { useActiveDeal } from '../context/ActiveDealContext';
import { useJourneyEntitlements } from '../hooks/useJourneyEntitlements';
import BillingNoticeBanner from '../components/BillingNoticeBanner';
import { translateStoreCommandModule } from '../engines/plain-english-translator';
import {
  CLA_TOP_QUARTILE_REV_PER_SQFT,
  DEFAULT_PUD_ROUTE_INPUT,
  DEFAULT_SENSITIVITY_INPUT,
  DEFAULT_TPD_SQFT_INPUT,
  WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT,
  evaluatePudRouteEconomics,
  evaluateTenVariableSensitivity,
  evaluateTpdAndRevPerSqFt,
  type PudRouteInput,
  type TenVariableSensitivityInput,
  type TpdSqftInput,
} from '../engines/store-operations';

interface StoreCommandPageProps {
  onNavigate: (path: string) => void;
  userEmail?: string | null;
  isAdmin?: boolean;
}

type CommandTabId = 'utility' | 'tpd' | 'sensitivity' | 'pud' | 'competitors';

function fmtUsd(val: number): string {
  return `$${Math.round(val).toLocaleString('en-US')}`;
}

export default function StoreCommandPage({
  onNavigate,
  userEmail = null,
  isAdmin = false,
}: StoreCommandPageProps) {
  const { syncedLocation, simProInput } = useActiveDeal();
  const {
    hasOperatorPro,
    hasDealDeliverables,
    isAdmin: isJourneyAdmin,
    refresh: refreshEntitlements,
    billingNotice,
  } = useJourneyEntitlements();
  const operatorUnlocked = Boolean(isAdmin || isJourneyAdmin || hasOperatorPro);
  const competitorIntelUnlocked = Boolean(operatorUnlocked || hasDealDeliverables);

  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallFeatureLabel, setPaywallFeatureLabel] = useState('Store Command Center Pro Modules');

  const [activeTab, setActiveTab] = useState<CommandTabId>('utility');
  const [storeAddressInput, setStoreAddressInput] = useState<string>(
    () => syncedLocation?.address || simProInput.propertyLabel || '2100 Ross Ave, Dallas, TX 75201'
  );
  const [tpdInput, setTpdInput] = useState<TpdSqftInput>(DEFAULT_TPD_SQFT_INPUT);
  const [sensInput, setSensInput] = useState<TenVariableSensitivityInput>(
    DEFAULT_SENSITIVITY_INPUT
  );
  const [pudInput, setPudInput] = useState<PudRouteInput>(DEFAULT_PUD_ROUTE_INPUT);
  const [routeStopsText, setRouteStopsText] = useState<string>(
    '2500 McKinney Ave, Dallas, TX 75201\n3100 Oak Lawn Ave, Dallas, TX 75219\n4200 Lemmon Ave, Dallas, TX 75219\n1900 Greenville Ave, Dallas, TX 75206'
  );
  const [routeCalcLoading, setRouteCalcLoading] = useState(false);
  const [routeCalcError, setRouteCalcError] = useState<string | null>(null);
  const [routeCalcSummary, setRouteCalcSummary] = useState<{
    stopCount: number;
    totalRouteMiles: number;
    totalDriverHoursPerRouteDay: number;
    avgMilesPerStop: number;
  } | null>(null);

  async function handleCalculateDistanceMatrix() {
    const stopAddresses = routeStopsText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length >= 3);
    if (!storeAddressInput.trim() || stopAddresses.length === 0) {
      setRouteCalcError('Enter your store address and at least one delivery stop address (one per line).');
      return;
    }
    setRouteCalcLoading(true);
    setRouteCalcError(null);
    try {
      const resp = await fetch('/api/intel/route-distance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originAddress: storeAddressInput.trim(),
          stopAddresses,
        }),
      });
      const payload = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        data?: {
          stopCount: number;
          totalRouteMiles: number;
          totalDriverHoursPerRouteDay: number;
          avgMilesPerStop: number;
        };
      } | null;
      if (!resp.ok || !payload?.ok || !payload.data) {
        throw new Error(payload?.error || `Distance Matrix request failed (HTTP ${resp.status}).`);
      }
      const d = payload.data;
      setRouteCalcSummary(d);
      setPudInput((prev) => {
        const routeDays = Math.max(1, prev.routeDaysPerWeek);
        const scaledWeeklyMiles = Math.max(
          1,
          Math.round(d.avgMilesPerStop * Math.max(1, prev.weeklyStops))
        );
        const scaledWeeklyDriverHours = Math.max(
          1,
          Number((d.totalDriverHoursPerRouteDay * routeDays).toFixed(1))
        );
        return {
          ...prev,
          weeklyRouteMiles: scaledWeeklyMiles,
          driverHoursPerWeek: scaledWeeklyDriverHours,
        };
      });
    } catch (err) {
      setRouteCalcError(
        err instanceof Error ? err.message : 'Unable to fetch driving miles from Google Distance Matrix.'
      );
    } finally {
      setRouteCalcLoading(false);
    }
  }

  const tpdResult = useMemo(() => evaluateTpdAndRevPerSqFt(tpdInput), [tpdInput]);
  const baseSensResult = useMemo(
    () => evaluateTenVariableSensitivity(DEFAULT_SENSITIVITY_INPUT),
    []
  );
  const sensResult = useMemo(() => evaluateTenVariableSensitivity(sensInput), [sensInput]);
  const pudResult = useMemo(() => evaluatePudRouteEconomics(pudInput), [pudInput]);

  const valuationLiftVsBaseline =
    sensResult.impliedExitValuationUsd - baseSensResult.impliedExitValuationUsd;

  return (
    <div className="min-h-screen bg-[#F6F8FA] text-[#0A1628] flex flex-col">
      <SeoHead
        title={SEO_METADATA.storeCommand.title}
        description={SEO_METADATA.storeCommand.description}
        canonicalPath={SEO_METADATA.storeCommand.canonicalPath}
        jsonLd={buildStoreCommandJsonLd(SEO_METADATA.storeCommand.description)}
      />
      <Header
        activePath="/store-command"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />
      <BillingNoticeBanner notice={billingNotice} />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        {/* Header Band */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#1B7A78] font-bold">
              <Activity className="w-4 h-4" aria-hidden="true" />
              <span>Door 2 · Run &amp; Optimize a Store</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0A1628]">
              Store Command Center &amp; Operations Suite
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Four operator-grade workflows in one workspace: audit utility bills and leaks, benchmark Turns Per Day against the CLA $160/sq ft top-quartile standard, stress-test 10 profit levers (including 115 lbs/shift WDF break-even and 15–20% summer dips), and optimize Pickup &amp; Delivery route density.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/deal-analyzer')}
              className="min-h-[42px] px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0A1628] inline-flex items-center gap-1.5"
            >
              <span>Door 1: Deal Analyzer</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/error-codes')}
              className="min-h-[42px] px-3.5 py-2 rounded-md bg-[#0A1628] hover:bg-[#142746] text-xs font-bold text-white inline-flex items-center gap-1.5"
            >
              <Wrench className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Door 3: Fix a Machine</span>
            </button>
          </div>
        </header>

        {/* 5-Workflow Tab Switcher */}
        <div
          role="tablist"
          aria-label="Store Command Center modules"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
        >
          {(
            [
              {
                id: 'utility' as const,
                title: 'Utility & Water Verifier',
                sub: 'OCR bills, cost/load & UPG cap',
                Icon: Droplets,
              },
              {
                id: 'tpd' as const,
                title: 'TPD & Rev / Sq Ft',
                sub: 'CLA $160/sq ft benchmark',
                Icon: BarChart3,
              },
              {
                id: 'sensitivity' as const,
                title: '10-Variable What-If',
                sub: '115 lb/shift & summer dip',
                Icon: Sliders,
              },
              {
                id: 'pud' as const,
                title: 'Pickup & Delivery ROI',
                sub: 'Route profit & stop break-even',
                Icon: Truck,
              },
              {
                id: 'competitors' as const,
                title: 'Competitor Intel',
                sub: 'Reviews & how to beat rivals',
                Icon: Compass,
              },
            ] as const
          ).map(({ id, title, sub, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`min-h-[60px] p-3.5 rounded-lg border text-left transition-colors flex items-center gap-3 ${
                  active
                    ? 'bg-[#0A1628] border-[#0A1628] text-white'
                    : 'bg-white border-slate-200 hover:border-slate-400 text-[#0A1628]'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${active ? 'text-[#C8A661]' : 'text-[#1B7A78]'}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold leading-tight truncate">{title}</span>
                    {!operatorUnlocked && (id === 'sensitivity' || id === 'pud') && (
                      <Lock
                        className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#C8A661]' : 'text-slate-400'}`}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div
                    className={`text-[11px] truncate mt-0.5 ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* TAB 1: Unified Utility & Water-Bill Verifier */}
        {activeTab === 'utility' && <UtilityBillVerifierWidget onNavigate={onNavigate} />}

        {/* TAB 2: TPD & Revenue / Sq Ft Tracker */}
        {activeTab === 'tpd' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 rounded-lg bg-white border border-slate-200 p-5 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-[#0A1628]">Store Footprint &amp; Fleet</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Benchmark turns per day (TPD) and annual revenue per square foot against the CLA ${CLA_TOP_QUARTILE_REV_PER_SQFT}/sq ft top-quartile threshold.
                </p>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0A1628] mb-1">
                    Total Commercial Washers
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={250}
                    value={tpdInput.washerCount}
                    onChange={(e) =>
                      setTpdInput((p) => ({
                        ...p,
                        washerCount: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A1628] mb-1">
                    Store Square Footage (Sq Ft)
                  </label>
                  <input
                    type="number"
                    min={400}
                    max={25_000}
                    step={100}
                    value={tpdInput.storeSqFt}
                    onChange={(e) =>
                      setTpdInput((p) => ({
                        ...p,
                        storeSqFt: Math.max(200, Number(e.target.value) || 200),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A1628] mb-1">
                    Weighted Avg. Washer Vend Price ($)
                  </label>
                  <input
                    type="number"
                    min={1.5}
                    max={20}
                    step={0.25}
                    value={tpdInput.avgWasherVendUsd}
                    onChange={(e) =>
                      setTpdInput((p) => ({
                        ...p,
                        avgWasherVendUsd: Math.max(1.5, Number(e.target.value) || 4.5),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A1628] mb-1">
                    Monthly Self-Serve Revenue (Wash + Dry $)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={tpdInput.monthlySelfServeGrossUsd}
                    onChange={(e) =>
                      setTpdInput((p) => ({
                        ...p,
                        monthlySelfServeGrossUsd: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A1628] mb-1">
                    Monthly WDF / PUD / Vending Revenue ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={250}
                    value={tpdInput.monthlyWdfAndAncillaryGrossUsd}
                    onChange={(e) =>
                      setTpdInput((p) => ({
                        ...p,
                        monthlyWdfAndAncillaryGrossUsd: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
            </section>

            <section className="lg:col-span-7 rounded-lg bg-white border border-slate-200 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-[#0A1628]">
                  CLA Performance &amp; Turn Velocity Scorecard
                </h2>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded border ${
                    tpdResult.claTier === 'elite' || tpdResult.claTier === 'top_quartile'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : tpdResult.claTier === 'median_band'
                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                        : 'bg-red-50 text-red-900 border-red-200'
                  }`}
                >
                  {tpdResult.claTierLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[11px] font-medium text-slate-500">Annual Rev / Sq Ft</div>
                  <div className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#0A1628]">
                    ${tpdResult.annualRevenuePerSqFt.toFixed(1)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    CLA Top-Quartile: ${CLA_TOP_QUARTILE_REV_PER_SQFT}/sf
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[11px] font-medium text-slate-500">
                    Turns Per Day (TPD)
                  </div>
                  <div className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#1B7A78]">
                    {tpdResult.estimatedTurnsPerDay.toFixed(2)}x
                  </div>
                  <div className="text-[11px] font-medium text-slate-600 mt-1">
                    {tpdResult.tpdRatingLabel}
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[11px] font-medium text-slate-500">
                    Monthly / Washer
                  </div>
                  <div className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#0A1628]">
                    {fmtUsd(tpdResult.monthlyGrossPerWasherUsd)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    {fmtUsd(tpdResult.totalAnnualGrossUsd)}/yr total
                  </div>
                </div>
              </div>

              {/* CLA Benchmark Bar */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                  <span>CLA Revenue Density Meter ($0 → $240/sq ft)</span>
                  <span className="font-mono font-bold text-[#0A1628]">
                    {tpdResult.claTopQuartileGapPerSqFt >= 0
                      ? `+$${tpdResult.claTopQuartileGapPerSqFt.toFixed(1)}/sf above Top Quartile`
                      : `-$${Math.abs(tpdResult.claTopQuartileGapPerSqFt).toFixed(1)}/sf to Top Quartile`}
                  </span>
                </div>
                <div className="relative h-3 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      tpdResult.annualRevenuePerSqFt >= CLA_TOP_QUARTILE_REV_PER_SQFT
                        ? 'bg-emerald-600'
                        : tpdResult.annualRevenuePerSqFt >= 100
                          ? 'bg-amber-500'
                          : 'bg-red-600'
                    }`}
                    style={{
                      width: `${Math.min(100, (tpdResult.annualRevenuePerSqFt / 240) * 100)}%`,
                    }}
                  />
                  {/* $160/sf marker at 66.7% */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#0A1628]"
                    style={{ left: `${(CLA_TOP_QUARTILE_REV_PER_SQFT / 240) * 100}%` }}
                    title="CLA $160/sq ft Top Quartile Standard"
                  />
                </div>
                <div className="flex justify-between text-[11px] font-mono text-slate-500">
                  <span>$0</span>
                  <span>$100 Median</span>
                  <span className="font-bold text-[#0A1628]">$160 Top Quartile</span>
                  <span>$240 Elite</span>
                </div>
              </div>

              {tpdResult.claTopQuartileAnnualUpsideUsd > 0 ? (
                <div className="rounded-md bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 space-y-1">
                  <div className="font-bold">
                    Annual Revenue Upside to CLA Top Quartile:{' '}
                    <span className="font-mono">{fmtUsd(tpdResult.claTopQuartileAnnualUpsideUsd)}/yr</span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Closing the gap to $160/sq ft typically combines a $0.25–$0.50 large-washer vend adjustment, Google Business Profile review velocity, and adding attended Wash-Dry-Fold above 115 lbs/shift.
                  </p>
                </div>
              ) : (
                <div className="rounded-md bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-950 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Store outperforms the CLA $160/sq ft top-quartile benchmark. Focus next on protecting margins via the 10-Variable Sensitivity Engine and utility leak monitoring.
                  </span>
                </div>
              )}

              <PlainEnglishMetricGrid
                title="What Your TPD & CLA $/Sq Ft Mean in Plain English"
                subtitle="Exact next operational move to lift turns and store equity."
                columns={1}
                metrics={[
                  translateStoreCommandModule({
                    module: 'tpd',
                    tpd: tpdResult.estimatedTurnsPerDay,
                    revPerSqFt: tpdResult.annualRevenuePerSqFt,
                    claUpsideUsd: tpdResult.claTopQuartileAnnualUpsideUsd,
                  }),
                ]}
                testId="store-command-tpd-plain-english"
              />
            </section>
          </div>
        )}

        {/* TAB 3: 10-Variable What-If Sensitivity Engine */}
        {activeTab === 'sensitivity' && (
          <BlurredPaywallGate
            unlocked={operatorUnlocked}
            eyebrow="Door 2 Operator Pro · Sensitivity Engine"
            title="Unlock the 10-Variable What-If Sensitivity Engine"
            description="Stress-test vend pricing, WDF labor break-even (115 lbs/shift), 15–20% summer dip reserves, and implied exit valuation lift in real time."
            minHeightClass="min-h-[420px]"
            actions={[
              {
                label: 'Unlock Operator Pro — $149/mo',
                onClick: () => {
                  setPaywallFeatureLabel('10-Variable What-If Sensitivity Engine');
                  setPaywallOpen(true);
                },
                variant: 'gold',
              },
            ]}
          >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 rounded-lg bg-white border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-[#0A1628]">
                    10 Operational Sensitivity Levers
                  </h2>
                  <p className="text-xs text-slate-500">
                    Stress-test pricing, WDF labor break-even (115 lbs/shift), and 15–20% summer dip resilience.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSensInput(DEFAULT_SENSITIVITY_INPUT)}
                  className="text-xs font-semibold text-[#1B7A78] hover:underline"
                >
                  Reset Baseline
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {(
                  [
                    {
                      key: 'washerVendPriceUsd' as const,
                      label: '1. Avg Washer Vend ($)',
                      min: 2.0,
                      max: 12.0,
                      step: 0.25,
                      fmt: (v: number) => `$${v.toFixed(2)}`,
                    },
                    {
                      key: 'dryerVendPerWashUsd' as const,
                      label: '2. Dryer Spend / Wash ($)',
                      min: 0.5,
                      max: 5.0,
                      step: 0.15,
                      fmt: (v: number) => `$${v.toFixed(2)}`,
                    },
                    {
                      key: 'turnsPerDay' as const,
                      label: '3. Turns Per Day (TPD)',
                      min: 1.5,
                      max: 8.0,
                      step: 0.1,
                      fmt: (v: number) => `${v.toFixed(1)} TPD`,
                    },
                    {
                      key: 'wdfLbsPerShift' as const,
                      label: '4. WDF lbs / 8-Hr Shift (BE: 115)',
                      min: 0,
                      max: 320,
                      step: 5,
                      fmt: (v: number) => `${v} lbs`,
                    },
                    {
                      key: 'wdfPricePerLbUsd' as const,
                      label: '5. WDF Retail Price ($/lb)',
                      min: 1.0,
                      max: 3.5,
                      step: 0.05,
                      fmt: (v: number) => `$${v.toFixed(2)}/lb`,
                    },
                    {
                      key: 'attendantWagePerHourUsd' as const,
                      label: '6. Attendant Burdened Wage ($/hr)',
                      min: 12,
                      max: 32,
                      step: 0.5,
                      fmt: (v: number) => `$${v.toFixed(2)}/hr`,
                    },
                    {
                      key: 'summerDipPercent' as const,
                      label: '7. Summer Dip % (15–20% norm)',
                      min: 0,
                      max: 35,
                      step: 1,
                      fmt: (v: number) => `-${v}%`,
                    },
                    {
                      key: 'utilityRatioPercent' as const,
                      label: '8. Utility Ratio (UPG %)',
                      min: 12,
                      max: 34,
                      step: 0.5,
                      fmt: (v: number) => `${v.toFixed(1)}%`,
                    },
                    {
                      key: 'monthlyRentNnnUsd' as const,
                      label: '9. Monthly Rent + NNN ($)',
                      min: 1_500,
                      max: 16_000,
                      step: 250,
                      fmt: (v: number) => fmtUsd(v),
                    },
                    {
                      key: 'vendingAncillaryMonthlyUsd' as const,
                      label: '10. Vending / Soap / ATM ($/mo)',
                      min: 0,
                      max: 4_000,
                      step: 100,
                      fmt: (v: number) => fmtUsd(v),
                    },
                  ] as const
                ).map((item) => (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-semibold text-[#0A1628]">{item.label}</label>
                      <span className="font-mono font-bold tabular-nums text-[#1B7A78]">
                        {item.fmt(sensInput[item.key])}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={item.min}
                      max={item.max}
                      step={item.step}
                      value={sensInput[item.key]}
                      onChange={(e) =>
                        setSensInput((p) => ({ ...p, [item.key]: Number(e.target.value) }))
                      }
                      className="w-full accent-[#0A1628] cursor-pointer"
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="lg:col-span-5 rounded-lg bg-white border border-slate-200 p-5 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-[#0A1628]">Live Profit &amp; Equity Impact</h2>
                <p className="text-xs text-slate-500">
                  Season-adjusted across 9 normal months + 3 summer dip months.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md bg-slate-50 border border-slate-200 p-3.5">
                  <div className="text-[11px] text-slate-500">Annual Season-Adj. SDE</div>
                  <div
                    className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
                      sensResult.annualSeasonAdjustedSdeUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {fmtUsd(sensResult.annualSeasonAdjustedSdeUsd)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {fmtUsd(sensResult.monthlyNetSdeUsd)}/mo normal
                  </div>
                </div>

                <div className="rounded-md bg-[#0A1628] text-white p-3.5">
                  <div className="text-[11px] text-slate-300">Implied Exit Value (4.0x)</div>
                  <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[#E5C989]">
                    {fmtUsd(sensResult.impliedExitValuationUsd)}
                  </div>
                  <div
                    className={`text-[11px] font-mono mt-0.5 ${
                      valuationLiftVsBaseline >= 0 ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {valuationLiftVsBaseline >= 0 ? '+' : ''}
                    {fmtUsd(valuationLiftVsBaseline)} vs. base
                  </div>
                </div>
              </div>

              {/* WDF 115 lbs/shift Break-Even Card */}
              <div
                className={`rounded-md border p-3.5 space-y-1.5 text-xs ${
                  sensResult.wdfClears115LbBenchmark
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50 border-red-200 text-red-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>WDF Labor Break-Even ({WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT} lbs/shift)</span>
                  <span className="font-mono">
                    {sensResult.wdfShiftNetUsd >= 0 ? '+' : ''}
                    {fmtUsd(sensResult.wdfShiftNetUsd)}/shift
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  At {sensInput.wdfLbsPerShift} lbs/shift and ${sensInput.attendantWagePerHourUsd.toFixed(2)}/hr, exact shift break-even is{' '}
                  <strong className="font-mono">{sensResult.wdfDynamicBreakevenLbsPerShift} lbs/shift</strong>.{' '}
                  {sensResult.wdfClears115LbBenchmark
                    ? 'Clears the 115 lbs/shift Doctrine threshold cleanly.'
                    : 'Below the 115 lbs/shift labor break-even benchmark — attendant shift is subsidizing self-serve.'}
                </p>
              </div>

              {/* Summer Dip Modeling Card */}
              <div className="rounded-md bg-amber-50 border border-amber-200 p-3.5 space-y-1.5 text-xs text-amber-950">
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span className="inline-flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                    <span>Summer Dip Stress Test (-{sensInput.summerDipPercent}%)</span>
                  </span>
                  <span className="font-mono">{fmtUsd(sensResult.summerTroughMonthlySdeUsd)}/mo</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  During Jun–Aug, gross dips to{' '}
                  <strong className="font-mono">{fmtUsd(sensResult.summerTroughMonthlyGrossUsd)}/mo</strong>. Maintain a{' '}
                  <strong className="font-mono">{fmtUsd(sensResult.summerCashReserveNeededUsd)}</strong> seasonal cash reserve so fixed rent and attendant payroll never squeeze debt service.
                </p>
              </div>

              <PlainEnglishMetricGrid
                title="What Your Sensitivity Scenario Means in Plain English"
                subtitle="Translates WDF labor break-even, summer dip reserve, and exit value lift into one action."
                columns={1}
                metrics={[
                  translateStoreCommandModule({
                    module: 'sensitivity',
                    wdfLbsPerShift: sensInput.wdfLbsPerShift,
                    wdfBreakevenLbs: sensResult.wdfDynamicBreakevenLbsPerShift,
                    summerReserveUsd: sensResult.summerCashReserveNeededUsd,
                    valuationLiftUsd: valuationLiftVsBaseline,
                  }),
                ]}
                testId="store-command-sensitivity-plain-english"
              />
            </section>
          </div>
          </BlurredPaywallGate>
        )}

        {/* TAB 4: Pickup & Delivery Route Profit Optimizer */}
        {activeTab === 'pud' && (
          <BlurredPaywallGate
            unlocked={operatorUnlocked}
            eyebrow="Door 2 Operator Pro · Route Optimizer"
            title="Unlock the Pickup & Delivery Route Profit Optimizer"
            description="Calculate break-even stops/day, net profit per stop and per pound, van/fuel burn, and driver labor margins before expanding delivery routes."
            minHeightClass="min-h-[420px]"
            actions={[
              {
                label: 'Unlock Operator Pro — $149/mo',
                onClick: () => {
                  setPaywallFeatureLabel('Pickup & Delivery Route Profit Optimizer');
                  setPaywallOpen(true);
                },
                variant: 'gold',
              },
            ]}
          >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 rounded-lg bg-white border border-slate-200 p-5 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-[#0A1628]">
                  Pickup &amp; Delivery Route Inputs
                </h2>
                <p className="text-xs text-slate-500">
                  Model route density, van/fuel burn, driver labor, and plant processing margin per pound.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                {(
                  [
                    { key: 'weeklyStops' as const, label: 'Weekly Stops', step: 5 },
                    { key: 'routeDaysPerWeek' as const, label: 'Route Days / Week', step: 1 },
                    { key: 'avgLbsPerStop' as const, label: 'Avg. Lbs / Stop', step: 2 },
                    { key: 'pricePerLbUsd' as const, label: 'PUD Price ($/lb)', step: 0.1 },
                    { key: 'weeklyRouteMiles' as const, label: 'Weekly Route Miles', step: 10 },
                    { key: 'driverHoursPerWeek' as const, label: 'Driver Hours / Week', step: 2 },
                    { key: 'driverWagePerHourUsd' as const, label: 'Driver Wage ($/hr)', step: 1 },
                    {
                      key: 'vanAndFuelCostPerMileUsd' as const,
                      label: 'Van + Fuel ($/mile)',
                      step: 0.05,
                    },
                    {
                      key: 'processingCostPerLbUsd' as const,
                      label: 'Wash/Fold Cost ($/lb)',
                      step: 0.05,
                    },
                    {
                      key: 'monthlySoftwareAndAdsUsd' as const,
                      label: 'Software & Ads ($/mo)',
                      step: 50,
                    },
                  ] as const
                ).map((field) => (
                  <div key={field.key} className="space-y-1">
                    <label className="block font-semibold text-[#0A1628]">{field.label}</label>
                    <input
                      type="number"
                      step={field.step}
                      min={0}
                      value={pudInput[field.key]}
                      onChange={(e) =>
                        setPudInput((p) => ({
                          ...p,
                          [field.key]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
                    />
                  </div>
                ))}
              </div>

              {/* Google Distance Matrix Live Route Miles Panel */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                    <MapPin className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                    <span>Live Google Distance Matrix Route Miles</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">Origin → Stops → Origin</span>
                </div>
                <input
                  type="text"
                  value={storeAddressInput}
                  onChange={(e) => setStoreAddressInput(e.target.value)}
                  placeholder="Store origin address"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs text-[#0A1628]"
                />
                <textarea
                  rows={3}
                  value={routeStopsText}
                  onChange={(e) => setRouteStopsText(e.target.value)}
                  placeholder="Paste sample customer stop addresses (one per line, up to 15)"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs text-[#0A1628] font-mono"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={routeCalcLoading}
                    onClick={handleCalculateDistanceMatrix}
                    className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#142746] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    {routeCalcLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C8A661]" aria-hidden="true" />
                        <span>Computing Real Loop Miles...</span>
                      </>
                    ) : (
                      <>
                        <Truck className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                        <span>Compute Real Driving Miles &amp; Sync</span>
                      </>
                    )}
                  </button>
                  {routeCalcSummary && (
                    <span className="text-[11px] font-mono font-bold text-emerald-700">
                      {routeCalcSummary.totalRouteMiles} mi loop ({routeCalcSummary.avgMilesPerStop} mi/stop · {routeCalcSummary.totalDriverHoursPerRouteDay} hr/day)
                    </span>
                  )}
                </div>
                {routeCalcError && (
                  <p className="text-[11px] text-red-700 font-medium">{routeCalcError}</p>
                )}
              </div>
            </section>

            <section className="lg:col-span-6 rounded-lg bg-white border border-slate-200 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-[#0A1628]">Route Stop-Density &amp; Unit Economics</h2>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded border ${
                    pudResult.routeGrade === 'high_margin'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : pudResult.routeGrade === 'viable'
                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                        : 'bg-red-50 text-red-900 border-red-200'
                  }`}
                >
                  {pudResult.routeGradeLabel}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[11px] text-slate-500">Monthly Net Route Profit</div>
                  <div
                    className={`mt-1 text-2xl font-extrabold font-mono tabular-nums ${
                      pudResult.monthlyNetProfitUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {fmtUsd(pudResult.monthlyNetProfitUsd)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {fmtUsd(pudResult.annualNetProfitUsd)}/yr · {pudResult.netMarginPercent.toFixed(1)}% net
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[11px] text-slate-500">Break-Even Stops / Day</div>
                  <div className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#0A1628]">
                    {pudResult.breakEvenStopsPerDay.toFixed(1)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Current: {pudResult.stopsPerDay.toFixed(1)} stops/day ({pudResult.stopsPerHour.toFixed(2)}/hr)
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[11px] text-slate-500">Net Profit / Stop &amp; Per Lb</div>
                  <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[#1B7A78]">
                    ${pudResult.profitPerStopUsd.toFixed(2)}/stop
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Gross ${pudResult.grossRevenuePerLbUsd.toFixed(2)}/lb · Net ${pudResult.netProfitPerLbUsd.toFixed(2)}/lb
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[11px] text-slate-500">Stop Density &amp; Overhead</div>
                  <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[#0A1628]">
                    {pudResult.milesPerStop.toFixed(1)} mi/stop
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Driver ${pudResult.driverCostPerStopUsd.toFixed(2)} + Van ${pudResult.vehicleCostPerStopUsd.toFixed(2)}/stop
                  </div>
                </div>
              </div>

              {/* 115 lbs/Shift WDF Labor Break-Even Check */}
              <div
                className={`rounded-md border p-3.5 text-xs space-y-1 ${
                  pudResult.clears115LbShiftBreakEven
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>WDF Labor Break-Even ({pudResult.wdfShiftBreakEvenLbs} lbs/shift Floor)</span>
                  <span className="font-mono">
                    {pudResult.dailyRouteWdfLbs} lbs/day ({pudResult.lbsGapTo115BreakEven >= 0 ? '+' : ''}
                    {pudResult.lbsGapTo115BreakEven} lbs)
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  {pudResult.clears115LbShiftBreakEven
                    ? `Route volume (${pudResult.dailyRouteWdfLbs} lbs/route-day) clears the 115 lbs/shift Doctrine break-even floor so plant WDF labor is self-sustaining.`
                    : `Route delivers ${pudResult.dailyRouteWdfLbs} lbs/day — ${Math.abs(pudResult.lbsGapTo115BreakEven)} lbs below the 115 lbs/shift labor break-even threshold. Pair with walk-in WDF or add ${Math.ceil(Math.abs(pudResult.lbsGapTo115BreakEven) / Math.max(1, pudInput.avgLbsPerStop))} stops/day.`}
                </p>
              </div>

              <dl className="space-y-2 text-xs border-t border-slate-100 pt-4">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Weekly Driver Labor (${pudInput.driverWagePerHourUsd}/hr)</dt>
                  <dd className="font-mono font-bold text-[#0A1628]">
                    {fmtUsd(pudResult.weeklyDriverCostUsd)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Weekly Van &amp; Fuel Burn (${pudInput.vanAndFuelCostPerMileUsd.toFixed(2)}/mi)</dt>
                  <dd className="font-mono font-bold text-[#0A1628]">
                    {fmtUsd(pudResult.weeklyVehicleCostUsd)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Weekly Plant Processing ({pudResult.weeklyLbs.toLocaleString('en-US')} lbs)</dt>
                  <dd className="font-mono font-bold text-[#0A1628]">
                    {fmtUsd(pudResult.weeklyProcessingCostUsd)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Weekly Software &amp; Route Marketing</dt>
                  <dd className="font-mono font-bold text-[#0A1628]">
                    {fmtUsd(pudResult.weeklySoftwareAllocatedUsd)}
                  </dd>
                </div>
              </dl>

              {pudResult.routeGrade === 'underwater' && (
                <div className="rounded-md bg-red-50 border border-red-200 p-3 text-xs text-red-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Route stops are too sparse for current driver and van overhead. Enforce a 20-lb order minimum or tighten zip-code clustering before expanding delivery days.
                  </span>
                </div>
              )}

              <PlainEnglishMetricGrid
                title="What Your Route Economics Mean in Plain English"
                subtitle="Clear verdict on stop density, driver burn, and your next growth move."
                columns={1}
                metrics={[
                  translateStoreCommandModule({
                    module: 'pud',
                    pudMonthlyNetUsd: pudResult.monthlyNetProfitUsd,
                    pudProfitPerStopUsd: pudResult.profitPerStopUsd,
                    pudBreakEvenStops: pudResult.breakEvenStopsPerDay,
                    pudCurrentStopsPerDay: pudResult.stopsPerDay,
                  }),
                ]}
                testId="store-command-pud-plain-english"
              />
            </section>
          </div>
          </BlurredPaywallGate>
        )}

        {/* TAB 5: Integrated Competitor Intelligence & Review Vulnerability Matrix */}
        {activeTab === 'competitors' && (
          <div className="space-y-5">
            <section className="rounded-lg bg-white border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex-1 space-y-1.5">
                <label
                  htmlFor="store-command-address-input"
                  className="block text-xs font-bold text-[#0A1628]"
                >
                  Your Store Street Address (Competitor &amp; Review Vulnerability Audit)
                </label>
                <input
                  id="store-command-address-input"
                  type="text"
                  value={storeAddressInput}
                  onChange={(e) => setStoreAddressInput(e.target.value)}
                  placeholder="Enter your laundromat address (e.g., 2100 Ross Ave, Dallas, TX 75201)"
                  className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 text-sm text-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
              </div>
              <button
                type="button"
                onClick={() => onNavigate(`/?address=${encodeURIComponent(storeAddressInput.trim())}`)}
                className="min-h-[42px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <span>Run Live CLEANBI™ Map Scan</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              </button>
            </section>

            <CompetitorIntelligencePanel
              input={{
                address: storeAddressInput,
                competitorsWithin1_5Miles: syncedLocation?.competitorsWithin1_5Miles ?? null,
                renterDensityPercent: syncedLocation?.renterDensityPercent ?? null,
                medianHouseholdIncome: syncedLocation?.medianHouseholdIncome ?? null,
              }}
              unlocked={competitorIntelUnlocked}
              onUnlockSingleReport={() => onNavigate('/pricing#single-deal')}
              onUnlockMemo={() => onNavigate('/pricing#acquisition-memo')}
              onUnlockPro={() => {
                setPaywallFeatureLabel('1/3/5-Mile Competitor Threat & Vulnerability Matrix');
                setPaywallOpen(true);
              }}
              testId="store-command-competitor-intelligence"
            />
          </div>
        )}
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />

      <ProPaywallModal
        open={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        featureLabel={paywallFeatureLabel}
        preset="operator"
        initialTier="pro_monthly"
        onVerifiedSubscription={() => refreshEntitlements()}
      />
    </div>
  );
}
