import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Compass,
  Droplets,
  FileCheck2,
  Loader2,
  Lock,
  PhoneCall,
  ShieldCheck,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import PlacesAddressInput from './PlacesAddressInput';
import ConfidentialBovModal from './ConfidentialBovModal';
import { saveBovHandoffSession } from './BovValuationCalculatorView';
import { saveBovEnrichmentSession } from '../lib/bovBrokerSnapshot';
import heroCommercialWashersImg from '../assets/images/hero_commercial_washers_arch_1796730065001.webp';
import { SCORE_NAME } from '../config/brand-constants';
import { usePlatformTelemetry } from '../lib/platform-telemetry';
import {
  DEFAULT_BOV_VALUATION_INPUT,
  evaluateBovValuation,
  type BovHudUpsideLever,
  type BovLeaseTermBand,
  type BovValuationInput,
} from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { FreeGradeResult } from '../engines/cleanbi-free-grade';
import type { CleanbiLiveLookupResponse } from '../types/cleanbi-live';
import type { LatLngPoint, ResolvedPlaceSelection } from '../lib/google-maps';
import type { PreviewTrapId } from '../lib/funnel-handoff';
import type { ConfidenceScoreBreakdown } from '../../shared/schemas/underwritingIntel';
import type { BuyerSellerPricingResult } from '../engines/active-deal-pricing';
import type { DealSimulatorProInput } from '../engines/deal-simulator-pro';
import { trackAnalyticsEvent } from '../lib/firebase';

export type HeroWorkbenchTab = 'bov' | 'value_add' | 'red_flags';

interface OfferReducerFlag {
  id: PreviewTrapId;
  letter: 'A' | 'B' | 'C' | 'D' | 'E';
  shortLabel: string;
  detail: string;
  deduction: number;
  multipleHaircut: number;
  riskPoints: number;
  icon: typeof FileCheck2;
}

export const HERO_OFFER_REDUCER_FLAGS: readonly OfferReducerFlag[] = [
  {
    id: 'lease',
    letter: 'A',
    shortLabel: 'Lease Trap (<10 yrs)',
    detail: 'Sub-10-yr lease blocks SBA 7(a) buyers and cuts multiples 0.50x–1.00x',
    deduction: 45_000,
    multipleHaircut: 0.45,
    riskPoints: 18,
    icon: FileCheck2,
  },
  {
    id: 'mechanicals',
    letter: 'B',
    shortLabel: 'Boiler / Slab',
    detail: 'Aging boiler, settled slab, or undersized drain trough',
    deduction: 22_000,
    multipleHaircut: 0.15,
    riskPoints: 12,
    icon: Building2,
  },
  {
    id: 'equipment',
    letter: 'C',
    shortLabel: 'Serial Age',
    detail: '12+ yr serial plates, noisy bearings, or leased card readers',
    deduction: 38_000,
    multipleHaircut: 0.3,
    riskPoints: 14,
    icon: Wrench,
  },
  {
    id: 'competition',
    letter: 'D',
    shortLabel: 'Silent Rival',
    detail: 'Nearby store buildout permit or aggressive vend undercutting',
    deduction: 20_000,
    multipleHaircut: 0.15,
    riskPoints: 11,
    icon: Compass,
  },
  {
    id: 'water_pnl',
    letter: 'E',
    shortLabel: 'Water-Bill Gap',
    detail: 'Unverified cash claims unsupported by metered water gallons',
    deduction: 50_000,
    multipleHaircut: 0.4,
    riskPoints: 18,
    icon: Droplets,
  },
] as const;

const LEASE_PILL_OPTIONS: readonly { value: BovLeaseTermBand; label: string }[] = [
  { value: 'under_7', label: '<7 yrs' },
  { value: '7_10', label: '7–10 yrs' },
  { value: '10_15', label: '10–15 yrs' },
  { value: '15_plus', label: '15+ yrs' },
];

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function fmtCompactUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return fmtUsd(value);
}

function parseCurrency(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export interface HeroUnderwritingWorkbenchProps {
  heroInputRef: React.RefObject<HTMLInputElement | null>;
  heroAddress: string;
  heroError: string | null;
  gradeLoading: boolean;
  gradeResult: FreeGradeResult | null;
  liveLookup: CleanbiLiveLookupResponse | null;
  reportsRunCount: number | null;
  confidenceBreakdown: ConfidenceScoreBreakdown;
  simProInput: DealSimulatorProInput;
  pricing: BuyerSellerPricingResult;
  homepageAskingMax: number;
  activeDealAddress: string;
  flaggedIds: PreviewTrapId[];
  onAddressChange: (nextVal: string) => void;
  onSelectPlace: (place: ResolvedPlaceSelection) => void;
  onRunGrade: (address: string, explicitLocation?: LatLngPoint | null) => void;
  onAskingPriceChange: (nextVal: number) => void;
  onUpdateSimInput: (patch: Partial<DealSimulatorProInput>) => void;
  onToggleOfferFlag: (flagId: PreviewTrapId) => void;
  onJumpConfidence: (targetTab: string) => void;
  onOpenDueDiligence: () => void;
  onOpenDealAnalyzer: () => void;
  onOpenBovCalculator?: () => void;
  onOpenSellAdvisory?: () => void;
}

export default function HeroUnderwritingWorkbench({
  heroInputRef,
  heroAddress,
  heroError,
  gradeLoading,
  gradeResult,
  reportsRunCount,
  flaggedIds,
  onAddressChange,
  onSelectPlace,
  onRunGrade,
  onToggleOfferFlag,
  onOpenDueDiligence,
  onOpenDealAnalyzer,
  onOpenBovCalculator,
  onOpenSellAdvisory,
}: HeroUnderwritingWorkbenchProps) {
  const telemetry = usePlatformTelemetry(reportsRunCount);
  const [activeTab, setActiveTab] = useState<HeroWorkbenchTab>('bov');
  const [annualGross, setAnnualGross] = useState<number>(DEFAULT_BOV_VALUATION_INPUT.annualGrossRevenue);
  const [sellerSde, setSellerSde] = useState<number>(DEFAULT_BOV_VALUATION_INPUT.sellerReportedSde);
  const [leaseBand, setLeaseBand] = useState<BovLeaseTermBand>(DEFAULT_BOV_VALUATION_INPUT.leaseTermBand);
  const [selectedValueAdds, setSelectedValueAdds] = useState<BovHudUpsideLever['id'][]>([
    'vend_optimization',
    'wdf_scale',
    'lease_extension',
  ]);
  const [enrichment, setEnrichment] = useState<BovEnrichmentResponse | null>(null);
  const [enrichLoading, setEnrichLoading] = useState(false);
  const [bovModalOpen, setBovModalOpen] = useState(false);
  const [equationOpen, setEquationOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const lastEnrichedRef = useRef<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const latestHeroContextRef = useRef({
    annualGrossRevenue: annualGross,
    sellerReportedSde: sellerSde,
    leaseTermBand: leaseBand,
  });
  latestHeroContextRef.current = {
    annualGrossRevenue: annualGross,
    sellerReportedSde: sellerSde,
    leaseTermBand: leaseBand,
  };

  const effectiveAddress =
    heroAddress.trim() || gradeResult?.normalizedAddress || DEFAULT_BOV_VALUATION_INPUT.locationQuery;

  const runSilentEnrich = useCallback(async (rawAddress: string) => {
    const trimmed = rawAddress.trim();
    if (trimmed.length < 4) return;
    if (trimmed.toLowerCase() === lastEnrichedRef.current.toLowerCase()) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setEnrichLoading(true);
    try {
      const ctx = latestHeroContextRef.current;
      const res = await fetch('/api/bov/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: trimmed,
          sellerContext: {
            annualGrossRevenue: ctx.annualGrossRevenue,
            sellerReportedSde: ctx.sellerReportedSde,
            annualRent: Math.round(ctx.annualGrossRevenue * 0.18),
            annualUtilities: Math.round(ctx.annualGrossRevenue * 0.2),
            leaseTermBand: ctx.leaseTermBand,
            dealStructure: 'business_only',
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as BovEnrichmentResponse;
      if (controller.signal.aborted) return;
      lastEnrichedRef.current = trimmed;
      setEnrichment(data);
      saveBovEnrichmentSession(data);
    } catch {
      // Graceful fallback to deterministic BOV model
    } finally {
      if (!controller.signal.aborted) setEnrichLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runSilentEnrich(effectiveAddress);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [effectiveAddress, runSilentEnrich]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const bovInput: BovValuationInput = useMemo(
    () => ({
      ...DEFAULT_BOV_VALUATION_INPUT,
      locationQuery: effectiveAddress,
      annualGrossRevenue: annualGross,
      sellerReportedSde: sellerSde,
      annualRent: Math.round(annualGross * 0.18),
      annualUtilities: Math.round(annualGross * 0.195),
      totalMachines: Math.max(16, Math.min(160, Math.round(annualGross / 7_200))),
      leaseTermBand: leaseBand,
    }),
    [effectiveAddress, annualGross, sellerSde, leaseBand]
  );

  const bovResult = useMemo(
    () => evaluateBovValuation(bovInput, enrichment),
    [bovInput, enrichment]
  );

  // HUD-Powered Vend-Price, WDF (115 lbs/shift), & Lease Upside Simulator calculation
  const valueAddSummary = useMemo(() => {
    const active = bovResult.upsideSimulator.levers.filter(
      (lever) => lever.applicable && selectedValueAdds.includes(lever.id)
    );
    return {
      annualSdeLiftUsd: active.reduce((sum, lever) => sum + lever.annualSdeLiftUsd, 0),
      exitPriceLiftUsd: active.reduce((sum, lever) => sum + lever.exitPriceLiftUsd, 0),
    };
  }, [bovResult.upsideSimulator.levers, selectedValueAdds]);

  // Buyer Red-Flag Audit deduction calculation
  const redFlagSummary = useMemo(() => {
    const active = HERO_OFFER_REDUCER_FLAGS.filter((f) => flaggedIds.includes(f.id));
    return {
      count: active.length,
      totalDeduction: active.reduce((s, f) => s + f.deduction, 0),
      totalMultipleHaircut: active.reduce((s, f) => s + f.multipleHaircut, 0),
    };
  }, [flaggedIds]);

  const displayedExitTarget =
    activeTab === 'value_add'
      ? Math.max(bovResult.exitOptimizedTarget, bovResult.asIsTarget + valueAddSummary.exitPriceLiftUsd)
      : bovResult.exitOptimizedTarget;

  const displayedRedFlagAdjustedPrice = Math.max(
    50_000,
    bovResult.asIsTarget - redFlagSummary.totalDeduction
  );

  function toggleValueAdd(id: BovHudUpsideLever['id']) {
    setSelectedValueAdds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleBuildFullBov() {
    saveBovHandoffSession(bovInput);
    trackAnalyticsEvent('hero_build_full_bov_clicked', {
      asIsTarget: bovResult.asIsTarget,
      exitOptimizedTarget: displayedExitTarget,
      tab: activeTab,
    });
    if (onOpenBovCalculator) {
      onOpenBovCalculator();
    } else {
      onOpenDealAnalyzer();
    }
  }

  function handleOpenAdvisory() {
    saveBovHandoffSession(bovInput);
    if (onOpenSellAdvisory) {
      onOpenSellAdvisory();
    } else {
      setBovModalOpen(true);
    }
  }

  const sbaToneClass =
    bovResult.sbaBankabilityStatus === 'SBA 7(a) Bankable'
      ? 'text-emerald-300'
      : bovResult.sbaBankabilityStatus === 'Conditional (Fixes Needed)'
        ? 'text-amber-300'
        : 'text-red-300';

  return (
    <section
      id="hero-underwriting"
      aria-labelledby="hero-bov-heading"
      className="relative bg-gradient-to-b from-[#0A1628] via-[#0F1E36] to-[#0A1628] text-white border-b border-[#C59B5F]/30 overflow-x-clip"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-stretch">
          {/* LEFT SIDE (7 cols): Seller Authority Headline + 3-Tab Interactive BOV Workbench */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#C59B5F]">
                <span>Built by a third-generation laundromat family</span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-slate-300">
                  {telemetry.mappedStoresFormatted} Mapped Stores · {telemetry.auditsRunFormatted}
                </span>
              </div>

              <h1
                id="hero-bov-heading"
                className="text-3xl sm:text-4xl xl:text-[42px] font-extrabold tracking-tight leading-[1.1] text-white text-balance"
              >
                Know What Your Laundromat Is Really Worth Before You Talk to a Buyer.
              </h1>

              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
                A bank-ready value range in about a minute, built on the same rules our family used to
                buy, build and sell real stores for three generations. Free to start, no signup.
              </p>
              <ul
                aria-label="Why owners trust this valuation"
                className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-300"
              >
                {['Free, no signup', 'Same published method on every deal', '30-day money-back on paid reports'].map(
                  (point) => (
                    <li key={point} className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#C59B5F]" />
                      {point}
                    </li>
                  )
                )}
              </ul>
            </div>

            {/* 3-TAB SELLER & DEAL INTERACTIVE WORKBENCH */}
            <div className="rounded-xl bg-[#0B172B] border border-slate-700/80 shadow-xl overflow-hidden">
              {/* Tab Header */}
              <div
                role="tablist"
                aria-label="Broker Opinion of Value Workbench"
                className="grid grid-cols-3 border-b border-slate-800 bg-[#081121]"
              >
                {[
                  { id: 'bov' as const, label: "What It's Worth" },
                  { id: 'value_add' as const, label: 'Raise the Price' },
                  { id: 'red_flags' as const, label: 'What Buyers Will Flag' },
                ].map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-testid={`hero-tab-${tab.id}`}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-2 sm:px-3.5 py-2.5 sm:py-3 text-[11px] sm:text-xs font-bold leading-tight text-center transition-colors border-b-2 cursor-pointer min-w-0 ${
                        isActive
                          ? 'bg-[#0F1E36] text-[#E5C989] border-[#C59B5F]'
                          : 'text-slate-400 hover:text-white border-transparent'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: INSTANT BOV & EXIT RANGE */}
              {activeTab === 'bov' && (
                <div className="p-4 sm:p-5 space-y-4">
                  {/* Live Store Address Bar */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="hero-address-input"
                      className="flex items-center justify-between text-xs font-semibold text-slate-300"
                    >
                      <span>Store Address or ZIP (Auto-runs {SCORE_NAME}™ + Census + EIA)</span>
                      {enrichLoading && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#C59B5F]">
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          <span>Verifying market...</span>
                        </span>
                      )}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="flex-1 min-w-0">
                        <PlacesAddressInput
                          id="hero-address-input"
                          inputRef={heroInputRef}
                          value={heroAddress}
                          onChange={onAddressChange}
                          onSelectPlace={(place) => {
                            onSelectPlace(place);
                            lastEnrichedRef.current = '';
                            void runSilentEnrich(place.formattedAddress);
                          }}
                          placeholder="Enter store address (e.g., 2100 Ross Ave, Dallas, TX)"
                          className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C59B5F] focus:ring-2 focus:ring-[#C59B5F]/30 text-sm text-white placeholder:text-slate-400"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={gradeLoading}
                        onClick={() => {
                          const target = effectiveAddress;
                          onRunGrade(target, null);
                          lastEnrichedRef.current = '';
                          void runSilentEnrich(target);
                        }}
                        className="h-11 px-4 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628] text-xs font-extrabold whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {gradeLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <span>Verify Address</span>
                        )}
                      </button>
                    </div>
                    {heroError && (
                      <p role="alert" className="text-xs text-red-300">
                        {heroError}
                      </p>
                    )}
                  </div>

                  {/* Annual Gross + Seller Cash Flow + Lease Remaining */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="hero-annual-gross"
                        className="block text-[11px] font-semibold text-slate-300"
                      >
                        Annual Gross Revenue
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-mono">
                          $
                        </span>
                        <input
                          id="hero-annual-gross"
                          type="text"
                          inputMode="numeric"
                          value={annualGross.toLocaleString('en-US')}
                          onChange={(e) => setAnnualGross(parseCurrency(e.target.value))}
                          className="w-full h-10 pl-7 pr-3 rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C59B5F] font-mono text-sm font-bold text-white tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="hero-seller-sde"
                        className="block text-[11px] font-semibold text-slate-300"
                      >
                        Annual Cash Flow / Seller SDE
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-mono">
                          $
                        </span>
                        <input
                          id="hero-seller-sde"
                          type="text"
                          inputMode="numeric"
                          value={sellerSde.toLocaleString('en-US')}
                          onChange={(e) => setSellerSde(parseCurrency(e.target.value))}
                          className="w-full h-10 pl-7 pr-3 rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C59B5F] font-mono text-sm font-bold text-white tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Lease Years Remaining Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                      <span>Guaranteed Lease Remaining (incl. options)</span>
                      <span className="text-[#C59B5F]">SBA 7(a) requires 10+ yrs</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {LEASE_PILL_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setLeaseBand(opt.value)}
                          className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer min-w-0 ${
                            leaseBand === opt.value
                              ? 'bg-[#C59B5F] text-[#0A1628] border-[#C59B5F]'
                              : 'bg-[#081121] text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: HUD-POWERED PRE-LISTING VALUE-ADD SIMULATOR */}
              {activeTab === 'value_add' && (
                <div className="p-4 sm:p-5 space-y-3" data-testid="hero-hud-upside-tab">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-white">
                        HUD SAFMR + WDF (115 lbs/shift) Upside Simulator
                      </span>
                      <span className="ml-2 text-[11px] font-mono text-slate-400 tabular-nums">
                        2BR FMR ${bovResult.upsideSimulator.hudTwoBrFmrUsed.toLocaleString()}/mo
                      </span>
                    </div>
                    <span className="font-mono font-extrabold text-emerald-300 tabular-nums whitespace-nowrap">
                      +{fmtUsd(valueAddSummary.annualSdeLiftUsd)}/yr SDE · +
                      {fmtCompactUsd(valueAddSummary.exitPriceLiftUsd)} Exit
                    </span>
                  </div>

                  <div className="space-y-2">
                    {bovResult.upsideSimulator.levers.map((lever) => {
                      const checked = lever.applicable && selectedValueAdds.includes(lever.id);
                      return (
                        <button
                          key={lever.id}
                          type="button"
                          disabled={!lever.applicable}
                          onClick={() => toggleValueAdd(lever.id)}
                          aria-pressed={checked}
                          className={`w-full p-2.5 rounded-lg border text-left transition-colors flex items-start justify-between gap-3 ${
                            !lever.applicable
                              ? 'bg-[#081121]/60 border-slate-800 text-slate-500 cursor-not-allowed'
                              : checked
                                ? 'bg-emerald-950/45 border-emerald-400/60 text-white cursor-pointer'
                                : 'bg-[#081121] border-slate-700/80 text-slate-300 hover:border-slate-500 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <CheckCircle2
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                checked ? 'text-emerald-400' : 'text-slate-600'
                              }`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{lever.label}</div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {lever.metricsNote}
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono shrink-0 tabular-nums">
                            <div className="text-[11px] font-bold text-[#E5C989]">
                              {lever.annualSdeLiftUsd > 0
                                ? `+${fmtCompactUsd(lever.annualSdeLiftUsd)}/yr`
                                : 'SBA Unlock'}
                            </div>
                            <div className="text-xs font-extrabold text-emerald-300">
                              {lever.applicable
                                ? `+${fmtCompactUsd(lever.exitPriceLiftUsd)}`
                                : 'Secured'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs">
                    <span className="text-slate-300">
                      As-Is:{' '}
                      <strong className="font-mono text-white tabular-nums">
                        {fmtUsd(bovResult.asIsTarget)}
                      </strong>
                    </span>
                    <span className="text-emerald-300 font-bold">
                      Implied Closing Value:{' '}
                      <strong className="font-mono tabular-nums">{fmtUsd(displayedExitTarget)}</strong>
                    </span>
                  </div>
                </div>
              )}

              {/* TAB 3: BUYER RED-FLAG AUDIT (5 DEDUCTIONS) */}
              {activeTab === 'red_flags' && (
                <div className="p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white">
                      Click traps buyers use to discount your asking price:
                    </span>
                    <span className="font-mono font-extrabold text-amber-300 tabular-nums whitespace-nowrap">
                      -{fmtUsd(redFlagSummary.totalDeduction)} haircut
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {HERO_OFFER_REDUCER_FLAGS.map((flag) => {
                      const active = flaggedIds.includes(flag.id);
                      const Icon = flag.icon;
                      return (
                        <button
                          key={flag.id}
                          type="button"
                          onClick={() => onToggleOfferFlag(flag.id)}
                          aria-pressed={active}
                          className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                            active
                              ? 'bg-red-950/45 border-red-400/60 text-white'
                              : 'bg-[#081121] border-slate-700/80 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                active ? 'text-red-300' : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{flag.shortLabel}</div>
                              <div className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                                {flag.detail}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-red-300 shrink-0 tabular-nums">
                            -{fmtCompactUsd(flag.deduction)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                    <span className="text-slate-300">
                      Buyer-Adjusted Offer:{' '}
                      <strong className="font-mono text-amber-300 tabular-nums">
                        {fmtUsd(displayedRedFlagAdjustedPrice)}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={onOpenDueDiligence}
                      className="text-xs font-bold text-[#C59B5F] hover:text-[#E5C989] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>Run 19-Point Audit</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Quiet Authority Strip Below Workbench */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300 pt-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#C59B5F] shrink-0" aria-hidden="true" />
                <span>
                  Powered by <strong className="text-white">The Laundromat Doctrine</strong> · Grand Stage Exits Desk:{' '}
                  <a
                    href="tel:+1-833-473-9487;ext=1008"
                    className="font-mono font-bold text-[#E5C989] hover:underline whitespace-nowrap"
                  >
                    (833) 473-9487 ext. 1008
                  </a>
                </span>
              </div>
              <button
                type="button"
                onClick={handleOpenAdvisory}
                className="text-xs font-bold text-[#C59B5F] hover:text-white inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span>Grand Stage Exits Advisory</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* RIGHT SIDE (5 cols): Architectural Commercial Laundry Showcase + Confidential Grand Stage Exits BOV Preview */}
          <div className="lg:col-span-5 flex flex-col">
            <div
              data-testid="hero-bov-preview-card"
              className="flex-1 flex flex-col rounded-xl bg-[#0F1E36] border border-[#C59B5F]/50 shadow-2xl overflow-hidden"
            >
              {/* LARGER WIDESCREEN ARCHITECTURAL COMMERCIAL LAUNDRY SHOWCASE (240px–256px on desktop) */}
              <div className="relative h-[210px] sm:h-[240px] lg:h-[256px] w-full overflow-hidden bg-[#081121] border-b border-[#C59B5F]/45 shrink-0">
                {!heroImgFailed ? (
                  <img
                    src={heroCommercialWashersImg}
                    alt="Modern architectural commercial laundromat interior featuring stainless-steel high-spin front-load washers"
                    width={1280}
                    height={720}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#0F1E36] via-[#152846] to-[#081121] flex items-center justify-center">
                    <Building2 className="w-12 h-12 text-[#C59B5F]/50" aria-hidden="true" />
                  </div>
                )}

                {/* Measured Dark Navy Contrast Scrim + Brushed Gold Inner Frame */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F1E36] via-[#0F1E36]/45 to-[#0F1E36]/20" />
                <div className="pointer-events-none absolute inset-2.5 rounded-lg border border-[#C59B5F]/35" />

                {/* Top Overlay Telemetry Row */}
                <div className="absolute top-4 left-5 right-5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#E5C989] drop-shadow">
                    <Lock className="w-3 h-3 text-[#C59B5F]" aria-hidden="true" />
                    <span>Confidential BOV Preview</span>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-white bg-[#0F1E36]/85 border border-[#C59B5F]/45 px-2 py-0.5 rounded tabular-nums">
                    {SCORE_NAME}™ {bovResult.cleanbiGrade} · {bovResult.cleanbiScore}
                  </span>
                </div>

                {/* Bottom Overlay Subject Property + Verified Market Signals */}
                <div className="absolute bottom-3.5 left-5 right-5 space-y-1">
                  <div className="text-xs font-bold text-white truncate drop-shadow">
                    {enrichment?.formattedAddress || bovResult.locationLabel}
                  </div>
                  <div className="text-[11px] text-slate-200/95 truncate">
                    {enrichment
                      ? enrichment.summaryBadgeText
                      : `${bovResult.renterDensityPercent}% Renters · ${bovResult.utilityBenchmarkTier} · SBA ${bovResult.dscrAtTargetPrice.toFixed(2)}x DSCR`}
                  </div>
                </div>
              </div>

              {/* LIVE BOV TELEMETRY BODY */}
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-3.5">
                  {/* Defensible As-Is Range vs Exit-Optimized Potential */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-[#081121] border border-slate-700/80 p-3 space-y-0.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        As-Is Market Range
                      </div>
                      <div className="text-lg sm:text-xl font-extrabold font-mono text-white tabular-nums">
                        {fmtUsd(bovResult.asIsTarget)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {fmtCompactUsd(bovResult.asIsLow)} – {fmtCompactUsd(bovResult.asIsHigh)}
                      </div>
                    </div>

                    <div className="rounded-lg bg-emerald-950/40 border border-emerald-500/40 p-3 space-y-0.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                        Exit-Optimized Value
                      </div>
                      <div className="text-lg sm:text-xl font-extrabold font-mono text-emerald-300 tabular-nums">
                        {fmtUsd(displayedExitTarget)}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-200 tabular-nums">
                        +{fmtCompactUsd(Math.max(0, displayedExitTarget - bovResult.asIsTarget))} upside
                      </div>
                    </div>
                  </div>

                  {/* Implied SDE Multiple + SBA 7(a) Bankability Strip */}
                  <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800/90 text-xs">
                    <div>
                      <div className="text-[10px] text-slate-400">Implied Multiple</div>
                      <div className="font-mono font-extrabold text-[#E5C989] tabular-nums mt-0.5">
                        {bovResult.impliedMultiple.toFixed(2)}x SDE
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">SBA 7(a) Ceiling</div>
                      <div className="font-mono font-extrabold text-white tabular-nums mt-0.5">
                        {fmtCompactUsd(bovResult.maxSbaSupportablePurchasePrice)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Bankability</div>
                      <div className={`font-bold text-[11px] mt-0.5 truncate ${sbaToneClass}`}>
                        {bovResult.sbaBankabilityScore}/100 · {bovResult.dscrAtTargetPrice.toFixed(2)}x
                      </div>
                    </div>
                  </div>

                  {/* Compact Buyer-Pool & SBA Reach Meter */}
                  <div className="rounded-md bg-[#081121] border border-slate-700/80 px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-semibold">
                      <span className="text-slate-300">Buyer Pool Reach</span>
                      <span className="font-mono tabular-nums text-emerald-300">
                        As-Is ~{bovResult.buyerPoolReach.asIsBuyerPoolPct}% → Exit ~
                        {bovResult.buyerPoolReach.exitOptimizedBuyerPoolPct}% SBA
                      </span>
                    </div>
                    <div className="relative h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-emerald-500/35"
                        style={{ width: `${bovResult.buyerPoolReach.exitOptimizedBuyerPoolPct}%` }}
                      />
                      <div
                        className={`absolute inset-y-0 left-0 rounded-full ${
                          bovResult.buyerPoolReach.asIsBuyerPoolPct >= 70
                            ? 'bg-emerald-400'
                            : bovResult.buyerPoolReach.asIsBuyerPoolPct >= 40
                              ? 'bg-amber-400'
                              : 'bg-red-500'
                        }`}
                        style={{ width: `${bovResult.buyerPoolReach.asIsBuyerPoolPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Sleek 1-Click Expandable BOV Equation Audit Toggle */}
                  <div className="rounded-md bg-[#081121]/80 border border-slate-800 px-3 py-1.5">
                    <button
                      type="button"
                      onClick={() => setEquationOpen((prev) => !prev)}
                      aria-expanded={equationOpen}
                      data-testid="hero-toggle-bov-equation"
                      className="w-full flex items-center justify-between text-[11px] font-semibold text-[#E5C989] hover:text-white cursor-pointer"
                    >
                      <span>Show Line-by-Line BOV Equation</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${equationOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {equationOpen && (
                      <div className="pt-1.5 mt-1.5 border-t border-slate-800 font-mono text-[11px] text-slate-200 space-y-1 tabular-nums">
                        <div>
                          ({fmtUsd(bovResult.equationAudit.recastSde)} ×{' '}
                          {bovResult.equationAudit.finalMultiple.toFixed(2)}x) −{' '}
                          {fmtUsd(bovResult.equationAudit.capExHaircut)} ={' '}
                          <strong className="text-[#E5C989]">
                            {fmtUsd(bovResult.equationAudit.defensibleBov)}
                          </strong>
                        </div>
                        {bovResult.rentCap310Applied && (
                          <div className="text-amber-300">
                            Rent &gt; 25% hard cap applied (capped at 3.10x).
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {bovResult.alerts[0] && (
                    <div className="rounded-md bg-amber-950/35 border border-amber-500/35 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="line-clamp-2">
                        <strong>{bovResult.alerts[0].title}:</strong> {bovResult.alerts[0].detail}
                      </span>
                    </div>
                  )}
                </div>

                {/* PRIMARY & SECONDARY CTAs */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    data-testid="hero-build-full-bov-cta"
                    onClick={handleBuildFullBov}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <TrendingUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Build Full Confidential BOV &amp; Exit Plan</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    data-testid="hero-private-broker-review-btn"
                    onClick={() => setBovModalOpen(true)}
                    className="w-full py-2 text-xs font-semibold text-slate-300 hover:text-[#E5C989] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-[#C59B5F]" aria-hidden="true" />
                    <span>Request Private Broker Review with Nick Kremers</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confidential BOV Review Modal */}
      <ConfidentialBovModal
        open={bovModalOpen}
        onClose={() => setBovModalOpen(false)}
        bovInput={bovInput}
        bovResult={bovResult}
        enrichment={enrichment}
        sourceTag="homepage_hero_bov"
      />
    </section>
  );
}
