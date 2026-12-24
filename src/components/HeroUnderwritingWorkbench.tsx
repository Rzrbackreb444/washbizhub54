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
  Wrench,
} from 'lucide-react';
import PlacesAddressInput from './PlacesAddressInput';
import GrandStageIntakeLink from './GrandStageIntakeLink';
import { saveBovHandoffSession } from './BovValuationCalculatorView';
import { saveBovEnrichmentSession } from '../lib/bovBrokerSnapshot';
import ValuePorthole, { ValuePortholeLegend } from './ValuePorthole';
import {
  DISTRIBUTION_GROUPS,
  SCORE_NAME,
} from '../config/brand-constants';
import { usePlatformTelemetry } from '../lib/platform-telemetry';
import {
  createBlankBovInputForAddress,
  DEFAULT_BOV_VALUATION_INPUT,
  evaluateBovValuation,
  formatMissingCoreInputsPrompt,
  isKnownExampleAddress,
  normalizeBovAddressKey,
  type BovHudUpsideLever,
  type BovLeaseTermBand,
  type BovValuationInput,
} from '../engines/bov-valuation-engine';
import { useActiveDeal } from '../context/ActiveDealContext';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { FreeGradeResult } from '../engines/cleanbi-free-grade';
import type { CleanbiLiveLookupResponse } from '../types/cleanbi-live';
import type { LatLngPoint, ResolvedPlaceSelection } from '../lib/google-maps';
import type { PreviewTrapId } from '../lib/funnel-handoff';
import type { ConfidenceScoreBreakdown } from '../../shared/schemas/underwritingIntel';
import type { BuyerSellerPricingResult } from '../engines/active-deal-pricing';
import type { DealSimulatorProInput } from '../engines/deal-simulator-pro';
import { trackAnalyticsEvent } from '../lib/firebase';
import { trackValuationRunOnServer } from '../lib/valuationAccessClient';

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
}: HeroUnderwritingWorkbenchProps) {
  const telemetry = usePlatformTelemetry(reportsRunCount);
  const { syncCanonicalBovMarket, syncCanonicalBovDeal } = useActiveDeal();
  const [activeTab, setActiveTab] = useState<HeroWorkbenchTab>('bov');

  // Start in explicit Dallas EXAMPLE mode until the user enters a real address.
  const [isExampleMode, setIsExampleMode] = useState<boolean>(
    () => !heroAddress.trim() || isKnownExampleAddress(heroAddress)
  );
  const [annualGross, setAnnualGross] = useState<number>(() =>
    !heroAddress.trim() || isKnownExampleAddress(heroAddress)
      ? DEFAULT_BOV_VALUATION_INPUT.annualGrossRevenue
      : 0
  );
  const [sellerSde, setSellerSde] = useState<number>(() =>
    !heroAddress.trim() || isKnownExampleAddress(heroAddress)
      ? DEFAULT_BOV_VALUATION_INPUT.sellerReportedSde
      : 0
  );
  const [monthlyRent, setMonthlyRent] = useState<number>(() =>
    !heroAddress.trim() || isKnownExampleAddress(heroAddress)
      ? Math.round(DEFAULT_BOV_VALUATION_INPUT.annualRent / 12)
      : 0
  );
  const [leaseBand, setLeaseBand] = useState<BovLeaseTermBand>(
    DEFAULT_BOV_VALUATION_INPUT.leaseTermBand
  );
  const [leaseTermConfirmed, setLeaseTermConfirmed] = useState<boolean>(
    () => !heroAddress.trim() || isKnownExampleAddress(heroAddress)
  );
  // Upside levers start UNCHECKED by default so assumed lifts never inflate a real store
  const [selectedValueAdds, setSelectedValueAdds] = useState<BovHudUpsideLever['id'][]>([]);
  const [enrichment, setEnrichment] = useState<BovEnrichmentResponse | null>(null);
  const [enrichLoading, setEnrichLoading] = useState(false);
  const [equationOpen, setEquationOpen] = useState(false);

  const lastEnrichedRef = useRef<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const prevAddressKeyRef = useRef<string>(normalizeBovAddressKey(heroAddress));

  const effectiveAddress = isExampleMode
    ? DEFAULT_BOV_VALUATION_INPUT.locationQuery
    : heroAddress.trim() ||
      (gradeResult?.normalizedAddress && !isKnownExampleAddress(gradeResult.normalizedAddress)
        ? gradeResult.normalizedAddress
        : '');

  const financialsEnteredForStore =
    isExampleMode || (annualGross > 0 && sellerSde > 0 && monthlyRent > 0);

  const latestHeroContextRef = useRef({
    annualGrossRevenue: annualGross,
    sellerReportedSde: sellerSde,
    annualRent: monthlyRent * 12,
    leaseTermBand: leaseBand,
    financialsReady: financialsEnteredForStore,
  });
  latestHeroContextRef.current = {
    annualGrossRevenue: annualGross,
    sellerReportedSde: sellerSde,
    annualRent: monthlyRent * 12,
    leaseTermBand: leaseBand,
    financialsReady: financialsEnteredForStore,
  };

  // Immediately clear example financials whenever the user enters a non-example address
  const handleHeroAddressChange = useCallback(
    (nextVal: string) => {
      onAddressChange(nextVal);
      const nextKey = normalizeBovAddressKey(nextVal);
      if (nextKey !== prevAddressKeyRef.current) {
        prevAddressKeyRef.current = nextKey;
        if (!nextVal.trim()) {
          // Empty input stays cleared until user types or explicitly loads example
          setIsExampleMode(false);
          setAnnualGross(0);
          setSellerSde(0);
          setMonthlyRent(0);
          setLeaseTermConfirmed(false);
          setEnrichment(null);
          lastEnrichedRef.current = '';
        } else if (isKnownExampleAddress(nextVal)) {
          setIsExampleMode(true);
          setAnnualGross(DEFAULT_BOV_VALUATION_INPUT.annualGrossRevenue);
          setSellerSde(DEFAULT_BOV_VALUATION_INPUT.sellerReportedSde);
          setMonthlyRent(Math.round(DEFAULT_BOV_VALUATION_INPUT.annualRent / 12));
          setLeaseBand(DEFAULT_BOV_VALUATION_INPUT.leaseTermBand);
          setLeaseTermConfirmed(true);
          setEnrichment(null);
          lastEnrichedRef.current = '';
        } else {
          // Real store address: NEVER carry Dallas example numbers forward
          setIsExampleMode(false);
          setAnnualGross(0);
          setSellerSde(0);
          setMonthlyRent(0);
          setLeaseTermConfirmed(false);
          setEnrichment(null);
          lastEnrichedRef.current = '';
        }
      }
    },
    [onAddressChange]
  );

  const handleLoadDallasExample = useCallback(() => {
    onAddressChange(DEFAULT_BOV_VALUATION_INPUT.locationQuery);
    prevAddressKeyRef.current = normalizeBovAddressKey(DEFAULT_BOV_VALUATION_INPUT.locationQuery);
    setIsExampleMode(true);
    setAnnualGross(DEFAULT_BOV_VALUATION_INPUT.annualGrossRevenue);
    setSellerSde(DEFAULT_BOV_VALUATION_INPUT.sellerReportedSde);
    setMonthlyRent(Math.round(DEFAULT_BOV_VALUATION_INPUT.annualRent / 12));
    setLeaseBand(DEFAULT_BOV_VALUATION_INPUT.leaseTermBand);
    setLeaseTermConfirmed(true);
    setSelectedValueAdds([]);
    setEnrichment(null);
    lastEnrichedRef.current = '';
  }, [onAddressChange]);

  // ZERO-LEAK RULE: Editing ANY financial number while in Dallas example mode immediately
  // exits example mode, clears Dallas address/grade/rivals & other example numbers, and keeps
  // ONLY the value the user just entered.
  const exitExampleForUserEdit = useCallback(
    (edited: 'gross' | 'sde' | 'rent' | 'lease', value: number | BovLeaseTermBand) => {
      if (isExampleMode) {
        setIsExampleMode(false);
        setSelectedValueAdds([]);
        setEnrichment(null);
        lastEnrichedRef.current = '';
        if (!heroAddress.trim() || isKnownExampleAddress(heroAddress)) {
          onAddressChange('');
          prevAddressKeyRef.current = '';
        }
        setAnnualGross(edited === 'gross' ? Number(value) : 0);
        setSellerSde(edited === 'sde' ? Number(value) : 0);
        setMonthlyRent(edited === 'rent' ? Number(value) : 0);
        if (edited === 'lease') {
          setLeaseBand(value as BovLeaseTermBand);
          setLeaseTermConfirmed(true);
        } else {
          setLeaseTermConfirmed(false);
        }
        return;
      }
      if (edited === 'gross') setAnnualGross(Number(value));
      else if (edited === 'sde') setSellerSde(Number(value));
      else if (edited === 'rent') setMonthlyRent(Number(value));
      else {
        setLeaseBand(value as BovLeaseTermBand);
        setLeaseTermConfirmed(true);
      }
    },
    [isExampleMode, heroAddress, onAddressChange]
  );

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
      const bodyPayload: Record<string, unknown> = { address: trimmed };
      if (ctx.financialsReady && ctx.annualGrossRevenue > 0 && ctx.sellerReportedSde > 0) {
        bodyPayload.sellerContext = {
          annualGrossRevenue: ctx.annualGrossRevenue,
          sellerReportedSde: ctx.sellerReportedSde,
          annualRent: ctx.annualRent,
          annualUtilities: 0,
          leaseTermBand: ctx.leaseTermBand,
          dealStructure: 'business_only',
        };
      }
      const res = await fetch('/api/bov/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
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
    if (!effectiveAddress || effectiveAddress.trim().length < 4) return;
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

  const bovInput: BovValuationInput = useMemo(() => {
    if (isExampleMode) {
      return {
        ...DEFAULT_BOV_VALUATION_INPUT,
        isExample: true,
        exampleLabel: 'Dallas Metro Example',
        locationQuery: DEFAULT_BOV_VALUATION_INPUT.locationQuery,
        annualGrossRevenue: annualGross,
        sellerReportedSde: sellerSde,
        annualRent: monthlyRent * 12,
        annualUtilities: Math.round(annualGross * 0.195),
        totalMachines: Math.max(16, Math.min(160, Math.round(annualGross / 7_200))),
        leaseTermBand: leaseBand,
        financialsConfirmed: annualGross > 0 && sellerSde > 0 && monthlyRent > 0,
        leaseTermConfirmed,
        sdeRentBasis: 'after_rent',
      };
    }
    const blankBase = createBlankBovInputForAddress(effectiveAddress);
    return {
      ...blankBase,
      annualGrossRevenue: annualGross,
      sellerReportedSde: sellerSde,
      annualRent: monthlyRent * 12,
      annualUtilities: 0,
      totalMachines: 0,
      leaseTermBand: leaseBand,
      financialsConfirmed: annualGross > 0 && sellerSde > 0 && monthlyRent > 0,
      leaseTermConfirmed,
      sdeRentBasis: 'after_rent',
    };
  }, [isExampleMode, effectiveAddress, annualGross, sellerSde, monthlyRent, leaseBand, leaseTermConfirmed]);

  const matchedEnrichment = useMemo(() => {
    if (!enrichment) return null;
    const addrKey = normalizeBovAddressKey(effectiveAddress);
    if (!addrKey) return null;
    const enrichKey = normalizeBovAddressKey(enrichment.formattedAddress || '');
    if (!isExampleMode && isKnownExampleAddress(enrichKey) && !isKnownExampleAddress(addrKey)) {
      return null;
    }
    return enrichment;
  }, [enrichment, effectiveAddress, isExampleMode]);

  const bovResult = useMemo(
    () => evaluateBovValuation(bovInput, matchedEnrichment),
    [bovInput, matchedEnrichment]
  );

  // Sync canonical market & deal snapshot to ActiveDealContext so Homepage Briefing, CLEANBI, Deal Simulator, and PDFs match 100%
  useEffect(() => {
    if (!effectiveAddress.trim()) return;
    syncCanonicalBovMarket(matchedEnrichment, bovResult.canonicalMarket);
    syncCanonicalBovDeal(bovInput, bovResult, matchedEnrichment);
  }, [effectiveAddress, matchedEnrichment, bovInput, bovResult, syncCanonicalBovMarket, syncCanonicalBovDeal]);

  const annualRent = monthlyRent * 12;
  const dealStructure = bovInput.dealStructure;

  const lastHeroTrackedSigRef = useRef<string>('');
  useEffect(() => {
    if (!bovResult.valuationReady || bovResult.isExample || effectiveAddress.trim().length < 3 || bovResult.asIsTarget <= 0) {
      return;
    }
    const sig = `${effectiveAddress.trim().toLowerCase()}|${annualGross}|${sellerSde}|${annualRent}|${bovResult.asIsTarget}`;
    if (lastHeroTrackedSigRef.current === sig) return;
    const timer = window.setTimeout(() => {
      lastHeroTrackedSigRef.current = sig;
      void trackValuationRunOnServer({
        address: effectiveAddress.trim(),
        source: 'home_form',
        dealStructure,
        annualGrossRevenue: annualGross,
        sellerReportedSde: sellerSde,
        annualRent,
        asIsTarget: bovResult.asIsTarget,
        impliedMultiple: bovResult.impliedMultiple,
        cleanbiGrade: bovResult.cleanbiGrade,
        confidencePct: bovResult.explainableConfidence.scorePct,
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    bovResult.valuationReady,
    bovResult.isExample,
    bovResult.asIsTarget,
    bovResult.impliedMultiple,
    bovResult.cleanbiGrade,
    bovResult.explainableConfidence.scorePct,
    effectiveAddress,
    dealStructure,
    annualGross,
    sellerSde,
    annualRent,
  ]);

  // HUD-Powered Vend-Price, WDF (115 lbs/shift), & Lease Upside Simulator calculation
  const valueAddSummary = useMemo(() => {
    if (!bovResult.valuationReady) {
      return { annualSdeLiftUsd: 0, exitPriceLiftUsd: 0 };
    }
    const active = bovResult.upsideSimulator.levers.filter(
      (lever) => lever.applicable && selectedValueAdds.includes(lever.id)
    );
    const rawLift = active.reduce((sum, lever) => sum + lever.exitPriceLiftUsd, 0);
    const cappedLift =
      bovResult.fixImpactCapMaxUsd > 0 ? Math.min(rawLift, bovResult.fixImpactCapMaxUsd) : rawLift;
    return {
      annualSdeLiftUsd: active.reduce((sum, lever) => sum + lever.annualSdeLiftUsd, 0),
      exitPriceLiftUsd: cappedLift,
    };
  }, [bovResult.valuationReady, bovResult.upsideSimulator.levers, bovResult.fixImpactCapMaxUsd, selectedValueAdds]);

  // Pillar 6: Buyer Red-Flag Audit deduction calculation — proportional to store SDE, capped at ≤35% of As-Is value,
  // and strictly respects entered 10+ yr lease (never applies <10 yr lease trap when 10+ yrs entered!)
  const leaseMeets10Yr =
    dealStructure === 'business_and_real_estate' ||
    (leaseTermConfirmed && (leaseBand === '10_15' || leaseBand === '15_plus'));

  const computeProportionalFlagDeduction = (flag: OfferReducerFlag): number => {
    const sdeBasis = Math.max(0, bovResult.equationAudit.recastSde || sellerSde);
    if (sdeBasis <= 0 || bovResult.asIsTarget <= 0) return 0;
    const scaled = Math.round((sdeBasis * flag.multipleHaircut) / 1_000) * 1_000;
    return Math.max(1_000, Math.min(flag.deduction, scaled));
  };

  const redFlagSummary = useMemo(() => {
    if (!bovResult.valuationReady || bovResult.asIsTarget <= 0) {
      return { count: 0, totalDeduction: 0, rawDeduction: 0, cappedAt35Pct: false, totalMultipleHaircut: 0 };
    }
    const active = HERO_OFFER_REDUCER_FLAGS.filter(
      (f) => flaggedIds.includes(f.id) && !(f.id === 'lease' && leaseMeets10Yr)
    );
    const rawDeduction = active.reduce((s, f) => s + computeProportionalFlagDeduction(f), 0);
    const maxHaircutUsd = Math.round((bovResult.asIsTarget * 0.35) / 1_000) * 1_000;
    const totalDeduction = Math.min(rawDeduction, maxHaircutUsd);
    return {
      count: active.length,
      totalDeduction,
      rawDeduction,
      cappedAt35Pct: rawDeduction > maxHaircutUsd && maxHaircutUsd > 0,
      totalMultipleHaircut: active.reduce((s, f) => s + f.multipleHaircut, 0),
    };
  }, [bovResult.valuationReady, bovResult.asIsTarget, bovResult.equationAudit.recastSde, sellerSde, flaggedIds, leaseMeets10Yr]);

  const displayedExitTarget = !bovResult.valuationReady
    ? 0
    : activeTab === 'value_add' && selectedValueAdds.length > 0
      ? Math.min(
          bovResult.asIsTarget + bovResult.fixImpactCapMaxUsd,
          Math.max(bovResult.exitOptimizedTarget, bovResult.asIsTarget + valueAddSummary.exitPriceLiftUsd)
        )
      : bovResult.exitOptimizedTarget;

  const displayedRedFlagAdjustedPrice = !bovResult.valuationReady
    ? 0
    : Math.max(0, bovResult.asIsTarget - redFlagSummary.totalDeduction);

  function toggleValueAdd(id: BovHudUpsideLever['id']) {
    setSelectedValueAdds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleBuildFullBov() {
    saveBovHandoffSession(bovInput);
    trackAnalyticsEvent('hero_build_full_bov_clicked', {
      asIsTarget: bovResult.valuationReady ? bovResult.asIsTarget : 0,
      exitOptimizedTarget: bovResult.valuationReady ? displayedExitTarget : 0,
      tab: activeTab,
      isExample: bovResult.isExample,
      valuationReady: bovResult.valuationReady,
    });
    if (onOpenBovCalculator) {
      onOpenBovCalculator();
    } else {
      onOpenDealAnalyzer();
    }
  }

  const sbaToneClass =
    bovResult.sbaBankabilityStatus === 'SBA 7(a) Bankable'
      ? 'text-emerald-300'
      : bovResult.sbaBankabilityStatus === 'Conditional (Fixes Needed)'
        ? 'text-amber-300'
        : 'text-red-300';

  const canonical = bovResult.canonicalMarket;

  return (
    <section
      id="hero-underwriting"
      aria-labelledby="hero-bov-heading"
      className="relative bg-gradient-to-b from-[#0A1628] via-[#0F1E36] to-[#0A1628] text-white border-b border-[#C59B5F]/30 overflow-x-clip"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-stretch">
          {/* LEFT SIDE (7 cols): Seller Authority Headline + 3-Tab Interactive BOV Workbench */}
          <div className="lg:col-span-7 min-w-0 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <p className="text-xs sm:text-sm font-medium text-[#E5C989]">
                Laundromat Valuation &amp; SBA 7(a) Deal Underwriting
              </p>

              <h1
                id="hero-bov-heading"
                className="text-3xl sm:text-4xl xl:text-[40px] font-extrabold tracking-tight leading-[1.08] text-white text-balance"
              >
                Know What Your Laundromat Is Really Worth Before You Talk to a Buyer.
              </h1>

              <p className="text-sm sm:text-[15px] text-slate-300 leading-relaxed max-w-2xl">
                A bank-ready value range in about a minute, built on published SBA 7(a) coverage
                rules and real laundromat comps. Free to start, no signup.
              </p>
              <p className="text-xs text-slate-400 leading-relaxed max-w-2xl">
                Distribution sellers can&rsquo;t buy: Laundromats For Sale | WashBizHub (84,000 members)
                · Laundromat For Sale Marketplace USA (33,000 members) · Laundromat Growth Strategies —
                the largest laundromat owner communities on Facebook, run by Nicholas Kremers, backed by
                30,950+ mapped U.S. laundromats.
              </p>
              <p
                aria-label="Why owners trust this valuation"
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400"
              >
                <span>Free, no signup</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>Same published method on every deal</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>30-day money-back on paid reports</span>
              </p>
            </div>

            {/* 3-TAB SELLER & DEAL INTERACTIVE WORKBENCH */}
            <div className="rounded-2xl bg-[#0B172B] ring-1 ring-white/10 shadow-[0_20px_48px_-24px_rgba(0,0,0,0.75)] overflow-hidden">
              {/* Tab Header */}
              <div
                role="tablist"
                aria-label="Broker Opinion of Value Workbench"
                className="grid grid-cols-3 border-b border-white/10 bg-[#081121]"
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
                      className={`flex items-center justify-center w-full min-w-0 px-1.5 sm:px-3 py-2.5 sm:py-3 text-[11px] sm:text-xs font-bold leading-snug text-center text-balance sm:whitespace-nowrap transition-colors border-b-2 cursor-pointer ${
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
                      className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-300"
                    >
                      <span className="inline-flex items-center gap-2">
                        <span>Store Address or ZIP ({SCORE_NAME}™ + Census + EIA)</span>
                        {bovResult.isExample && (
                          <span
                            data-testid="hero-example-badge"
                            className="inline-flex items-center rounded bg-amber-500/20 border border-amber-400/50 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200"
                          >
                            EXAMPLE
                          </span>
                        )}
                      </span>
                      {enrichLoading ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#C59B5F]">
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          <span>Verifying market...</span>
                        </span>
                      ) : !bovResult.isExample ? (
                        <button
                          type="button"
                          onClick={handleLoadDallasExample}
                          className="text-[11px] font-semibold text-slate-400 hover:text-[#E5C989] underline underline-offset-2 cursor-pointer"
                        >
                          Load Dallas Example
                        </button>
                      ) : null}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="flex-1 min-w-0">
                        <PlacesAddressInput
                          id="hero-address-input"
                          inputRef={heroInputRef}
                          value={heroAddress}
                          onChange={handleHeroAddressChange}
                          onSelectPlace={(place) => {
                            handleHeroAddressChange(place.formattedAddress);
                            onSelectPlace(place);
                            lastEnrichedRef.current = '';
                            void runSilentEnrich(place.formattedAddress);
                          }}
                          placeholder="Enter your store address (clears example numbers)"
                          className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C59B5F] focus:ring-2 focus:ring-[#C59B5F]/30 text-sm text-white placeholder:text-slate-400"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={gradeLoading || !effectiveAddress.trim()}
                        onClick={() => {
                          const target = effectiveAddress.trim();
                          if (!target) return;
                          onRunGrade(target, null);
                          lastEnrichedRef.current = '';
                          void runSilentEnrich(target);
                        }}
                        className="h-11 px-4 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] disabled:opacity-50 text-[#0A1628] text-xs font-extrabold whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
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
                    {!bovResult.isExample && !bovResult.valuationReady && effectiveAddress && (
                      <p
                        data-testid="hero-cleared-notice"
                        className="text-[11px] text-amber-200/90 bg-amber-950/35 border border-amber-500/30 rounded-md px-2.5 py-1.5"
                      >
                        Example financials cleared for <strong>{effectiveAddress}</strong>. Enter
                        this store&apos;s actual gross, SDE, monthly rent, and lease term below to
                        value it.
                      </p>
                    )}
                  </div>

                  {/* Annual Gross + Seller Cash Flow + Monthly Rent */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                          placeholder="e.g. 250,000"
                          value={annualGross > 0 ? annualGross.toLocaleString('en-US') : ''}
                          onChange={(e) => exitExampleForUserEdit('gross', parseCurrency(e.target.value))}
                          className="w-full h-10 pl-7 pr-3 rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C59B5F] font-mono text-sm font-bold text-white placeholder:text-slate-500 placeholder:font-sans placeholder:font-normal tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="hero-seller-sde"
                        className="block text-[11px] font-semibold text-slate-300"
                      >
                        Annual SDE (After Rent)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-mono">
                          $
                        </span>
                        <input
                          id="hero-seller-sde"
                          type="text"
                          inputMode="numeric"
                          placeholder="e.g. 85,000"
                          value={sellerSde > 0 ? sellerSde.toLocaleString('en-US') : ''}
                          onChange={(e) => exitExampleForUserEdit('sde', parseCurrency(e.target.value))}
                          className="w-full h-10 pl-7 pr-3 rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C59B5F] font-mono text-sm font-bold text-white placeholder:text-slate-500 placeholder:font-sans placeholder:font-normal tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="hero-monthly-rent"
                        className="block text-[11px] font-semibold text-slate-300"
                      >
                        Monthly Rent + NNN
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-mono">
                          $
                        </span>
                        <input
                          id="hero-monthly-rent"
                          type="text"
                          inputMode="numeric"
                          placeholder="e.g. 3,200"
                          value={monthlyRent > 0 ? monthlyRent.toLocaleString('en-US') : ''}
                          onChange={(e) => exitExampleForUserEdit('rent', parseCurrency(e.target.value))}
                          className="w-full h-10 pl-7 pr-3 rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C59B5F] font-mono text-sm font-bold text-white placeholder:text-slate-500 placeholder:font-sans placeholder:font-normal tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Lease Years Remaining Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                      <span>
                        Guaranteed Lease Remaining (optional · +2% of +8% lease credit)
                        {!leaseTermConfirmed && (
                          <span className="ml-1.5 text-amber-300 font-bold">· Not provided</span>
                        )}
                      </span>
                      <span className="text-[#C59B5F]">SBA 7(a) requires 10+ yrs</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {LEASE_PILL_OPTIONS.map((opt) => {
                        const selected = leaseTermConfirmed && leaseBand === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => exitExampleForUserEdit('lease', opt.value)}
                            className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer min-w-0 ${
                              selected
                                ? 'bg-[#C59B5F] text-[#0A1628] border-[#C59B5F]'
                                : 'bg-[#081121] text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: HUD-POWERED PRE-LISTING VALUE-ADD SIMULATOR */}
              {activeTab === 'value_add' && (
                <div className="p-4 sm:p-5 space-y-3" data-testid="hero-hud-upside-tab">
                  {!bovResult.valuationReady ? (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-950/25 p-4 text-center space-y-2">
                      <p className="text-sm font-bold text-white">
                        Enter this store&apos;s numbers to value it
                      </p>
                      <p className="text-xs text-slate-300">
                        Pre-listing fix impacts are calculated strictly from this store&apos;s real
                        revenue, SDE, rent, and lease term—never example numbers.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('bov')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#C59B5F] text-[#0A1628] text-xs font-bold cursor-pointer"
                      >
                        Enter Store Numbers
                      </button>
                    </div>
                  ) : (
                    <>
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
                      <GrandStageIntakeLink
                        source="valuation_fixes"
                        address={effectiveAddress}
                        rev={annualGross}
                        sde={bovResult.equationAudit.recastSde || sellerSde}
                        cleanbi={canonical.cleanbiScore}
                        lease={leaseBand}
                        dscr={bovResult.dscrAtTargetPrice}
                        className="pt-0.5"
                      />
                    </>
                  )}
                </div>
              )}

              {/* TAB 3: BUYER RED-FLAG AUDIT (5 DEDUCTIONS) */}
              {activeTab === 'red_flags' && (
                <div className="p-4 sm:p-5 space-y-3.5">
                  {!bovResult.valuationReady ? (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-950/25 p-4 text-center space-y-2">
                      <p className="text-sm font-bold text-white">
                        Enter this store&apos;s numbers to value it
                      </p>
                      <p className="text-xs text-slate-300">
                        Buyer red-flag offer haircuts unlock once this store&apos;s actual gross,
                        SDE, rent, and lease term are entered.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('bov')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#C59B5F] text-[#0A1628] text-xs font-bold cursor-pointer"
                      >
                        Enter Store Numbers
                      </button>
                    </div>
                  ) : (
                    <>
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
                          const isLeaseProtected = flag.id === 'lease' && leaseMeets10Yr;
                          const active = !isLeaseProtected && flaggedIds.includes(flag.id);
                          const scaledDeduction = isLeaseProtected ? 0 : computeProportionalFlagDeduction(flag);
                          const Icon = flag.icon;
                          return (
                            <button
                              key={flag.id}
                              type="button"
                              disabled={isLeaseProtected}
                              title={
                                isLeaseProtected
                                  ? 'Not applicable because you entered 10+ years of lease runway or owned real estate.'
                                  : `Toggle ${flag.shortLabel} proportional buyer haircut`
                              }
                              onClick={() => {
                                if (!isLeaseProtected) onToggleOfferFlag(flag.id);
                              }}
                              aria-pressed={active}
                              className={`p-2.5 rounded-lg border text-left transition-colors flex items-start justify-between gap-2 ${
                                isLeaseProtected
                                  ? 'bg-[#081121]/50 border-slate-800 text-slate-500 cursor-not-allowed'
                                  : active
                                    ? 'bg-red-950/45 border-red-400/60 text-white cursor-pointer'
                                    : 'bg-[#081121] border-slate-700/80 text-slate-300 hover:border-slate-500 cursor-pointer'
                              }`}
                            >
                              <div className="flex items-start gap-2 min-w-0">
                                <Icon
                                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                    isLeaseProtected
                                      ? 'text-emerald-500/70'
                                      : active
                                        ? 'text-red-300'
                                        : 'text-slate-400'
                                  }`}
                                  aria-hidden="true"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold truncate">{flag.shortLabel}</div>
                                  <div className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                                    {isLeaseProtected
                                      ? 'Disabled: 10+ yr lease or owned real estate entered.'
                                      : flag.detail}
                                  </div>
                                </div>
                              </div>
                              <span
                                className={`font-mono text-[11px] font-bold shrink-0 tabular-nums ${
                                  isLeaseProtected ? 'text-emerald-400/80' : 'text-red-300'
                                }`}
                              >
                                {isLeaseProtected ? 'Secured' : `-${fmtCompactUsd(scaledDeduction)}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs">
                        <span className="text-slate-300">
                          Buyer-Adjusted Offer:{' '}
                          <strong className="font-mono text-amber-300 tabular-nums">
                            {fmtUsd(displayedRedFlagAdjustedPrice)}
                          </strong>
                          {redFlagSummary.cappedAt35Pct && (
                            <span className="ml-1.5 text-[10px] text-slate-400">(haircut capped at 35%)</span>
                          )}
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
                      <GrandStageIntakeLink
                        source="valuation_flags"
                        address={effectiveAddress}
                        rev={annualGross}
                        sde={bovResult.equationAudit.recastSde || sellerSde}
                        cleanbi={canonical.cleanbiScore}
                        lease={leaseBand}
                        dscr={bovResult.dscrAtTargetPrice}
                        className="pt-0.5"
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT SIDE (5 cols): live valuation instrument */}
          <div className="lg:col-span-5 flex flex-col">
            <div
              data-testid="hero-bov-preview-card"
              className="flex-1 flex flex-col rounded-2xl bg-gradient-to-b from-[#13253F] to-[#0A1628] ring-1 ring-white/10 shadow-[0_24px_48px_-24px_rgba(0,0,0,0.8)] overflow-hidden"
            >
              <div className="flex items-start justify-between gap-4 px-5 pt-5">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-white">
                      {bovResult.isExample
                        ? 'Example valuation'
                        : bovResult.valuationReady
                          ? 'Preliminary estimate'
                          : 'Valuation preview'}
                    </span>
                    {bovResult.isExample && (
                      <span className="text-[10px] font-bold tracking-wider uppercase text-amber-300">
                        · EXAMPLE
                      </span>
                    )}
                    {!bovResult.isExample && effectiveAddress.trim().length >= 3 && canonical.liveProvidersCount === 0 && (
                      <span className="inline-flex items-center rounded bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                        BENCHMARK ESTIMATE (0 live sources)
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    {!bovResult.isExample && !effectiveAddress.trim()
                      ? 'Enter your store address above'
                      : matchedEnrichment?.formattedAddress || bovResult.locationLabel}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  {!bovResult.cleanbiGradeReady || canonical.cleanbiScore === 0 ? (
                    <>
                      <div
                        data-testid="hero-canonical-grade"
                        className="text-xs font-bold text-slate-400 whitespace-nowrap"
                      >
                        {!bovResult.isExample && !effectiveAddress.trim()
                          ? `${SCORE_NAME}™ pending`
                          : canonical.cleanbiGradeLabel || 'Grade pending financials'}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {!bovResult.isExample && !effectiveAddress.trim()
                          ? 'Address not provided'
                          : bovResult.valuationReady
                            ? 'Add lease & fleet in full calculator'
                            : 'Enter Gross & SDE to score'}
                      </div>
                    </>
                  ) : (
                    <>
                      <div
                        data-testid="hero-canonical-grade"
                        title={
                          bovResult.isExample
                            ? 'Example market CLEANBI™ grade for the Dallas benchmark store. Enter any U.S. address to score your target location.'
                            : 'Canonical CLEANBI™ location & trade-area grade synced with the full valuation calculator.'
                        }
                        className="text-xs font-bold text-[#E5C989] tabular-nums whitespace-nowrap"
                      >
                        {SCORE_NAME}™ {canonical.cleanbiGrade}{' '}
                        <span className="text-slate-400 font-medium">({canonical.cleanbiScore}/100)</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {bovResult.isExample
                          ? 'Dallas example market'
                          : 'Settled store grade'}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Canonical market metadata bar (consistent across Hero, Briefing, Calculator) */}
              <div className="mx-5 mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  {!bovResult.isExample && !effectiveAddress.trim()
                    ? 'No address entered — enter address to scan local rivals'
                    : !bovResult.valuationReady || canonical.multipleBandLabel === '—'
                      ? canonical.competitorsWithin1_5Miles !== null
                        ? `${canonical.competitorsWithin1_5Miles} rivals (1.5 mi) · Band — (enter ${formatMissingCoreInputsPrompt(bovResult.readiness.missingFields)})`
                        : `Band — (enter ${formatMissingCoreInputsPrompt(bovResult.readiness.missingFields)})`
                      : canonical.competitorsWithin1_5Miles !== null
                        ? `${canonical.competitorsWithin1_5Miles} rivals (1.5 mi) · Band ${canonical.multipleBandLabel}`
                        : `Band ${canonical.multipleBandLabel} (BENCHMARK)`}
                </span>
                <span className="font-mono tabular-nums text-slate-300">
                  {!bovResult.isExample && !effectiveAddress.trim()
                    ? '0 sources live'
                    : `${canonical.liveProvidersCount}/${canonical.totalProvidersChecked} sources live`}
                </span>
              </div>

              {!bovResult.valuationReady ? (
                <div
                  data-testid="hero-valuation-gated"
                  className="p-5 flex-1 flex flex-col justify-between gap-4"
                >
                  <div className="my-auto rounded-xl bg-black/30 border border-amber-500/35 p-5 text-center space-y-3">
                    <div className="text-base font-extrabold text-white">
                      {bovResult.readiness.headline}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {effectiveAddress.trim().length < 3
                        ? 'Enter your store address plus annual gross revenue, SDE, and rent to run a real valuation. No grade, multiple, or dollar value is invented while fields are blank.'
                        : canonical.locationBenchmarkNote ||
                          'Location loaded. Valuation, store grade, multiple band, SBA financing limit, DSCR, and fix impact stay hidden until you enter this store\'s financials.'}
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                      {bovResult.readiness.missingFields.map((item) => {
                        const fieldLabel =
                          item === 'annualGrossRevenue'
                            ? 'Annual Gross Revenue'
                            : item === 'sellerReportedSde'
                              ? 'Annual Net / SDE'
                              : item === 'annualRent'
                                ? 'Monthly / Annual Rent'
                                : item === 'leaseTermBand'
                                  ? 'Lease Term'
                                  : item === 'realEstateNoiAnnual'
                                    ? 'Market Rent / Building NOI'
                                    : 'Store Address';
                        return (
                          <span
                            key={item}
                            className="rounded bg-amber-500/15 border border-amber-400/35 px-2 py-0.5 text-[11px] font-semibold text-amber-200"
                          >
                            Needed: {fieldLabel}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      data-testid="hero-build-full-bov-cta"
                      onClick={handleBuildFullBov}
                      className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#C8A661] hover:bg-[#D6B573] active:bg-[#BF9C55] text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C989] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A1628]"
                    >
                      <span>Enter numbers in full valuation calculator</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="px-10 sm:px-14 lg:px-8 xl:px-10 pt-3">
                    <ValuePorthole
                      asIsLow={bovResult.asIsLow}
                      asIsTarget={bovResult.asIsTarget}
                      asIsHigh={bovResult.asIsHigh}
                      exitTarget={displayedExitTarget}
                      sbaCeiling={bovResult.dscrMathAudit.loanAmountUsd}
                      className="mx-auto max-w-[260px]"
                    />
                  </div>
                  <div className="px-5 pt-3">
                    <ValuePortholeLegend
                      sbaCeiling={bovResult.dscrMathAudit.loanAmountUsd}
                      sbaDownPayment={bovResult.dscrMathAudit.downPaymentUsd}
                      cashFlowSupportNote={
                        bovResult.dscrMathAudit.sbaLimitCappedByValue
                          ? `Cash flow alone could support up to ${fmtUsd(bovResult.dscrMathAudit.dscrSupportablePurchasePriceUsd)} — lender caps at appraised value.`
                          : null
                      }
                    />
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-end gap-3.5">
                    <dl className="grid grid-cols-3 divide-x divide-white/10 rounded-xl bg-black/25 ring-1 ring-white/10 text-center">
                      <div className="px-2 py-3">
                        <dt className="text-[11px] text-slate-400">Multiple</dt>
                        <dd className="mt-0.5 text-sm font-semibold text-white tabular-nums">
                          {bovResult.impliedMultiple.toFixed(2)}x SDE
                        </dd>
                      </div>
                      <div className="px-2 py-3">
                        <dt className="text-[11px] text-slate-400">Bank coverage</dt>
                        <dd className={`mt-0.5 text-sm font-semibold tabular-nums ${sbaToneClass}`}>
                          {bovResult.dscrMathAudit.dscr.toFixed(2)}x DSCR
                        </dd>
                      </div>
                      <div className="px-2 py-3">
                        <dt className="text-[11px] text-slate-400">Confidence</dt>
                        <dd
                          data-testid="hero-confidence-score"
                          className="mt-0.5 text-sm font-semibold text-[#E5C989] tabular-nums"
                        >
                          {bovResult.explainableConfidence.scorePct}% · ±{bovResult.confidenceSpreadPct}%
                        </dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-300">
                      <span className="font-mono tabular-nums">
                        SBA Score:{' '}
                        <strong className={sbaToneClass}>
                          {bovResult.sbaBankabilityScore}/100
                        </strong>{' '}
                        ({bovResult.sbaBankabilityStatus})
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        Est. {fmtUsd(bovResult.dscrMathAudit.monthlyPaymentUsd)}/mo
                      </span>
                    </div>

                    {!bovResult.isExample && (
                      <p
                        data-testid="hero-preliminary-estimate-note"
                        className="rounded-lg bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-[11px] text-amber-100 leading-snug"
                      >
                        <strong>Preliminary estimate</strong> — add fleet mix, remodel cost, and
                        utility/P&amp;L proof in the full calculator for the complete value.
                      </p>
                    )}

                    {bovResult.rangeDriversNote && (
                      <p
                        data-testid="hero-range-drivers-note"
                        className="text-[11px] text-amber-200/90 leading-snug px-1"
                      >
                        {bovResult.rangeDriversNote}
                      </p>
                    )}

                    {/* Sleek 1-Click Expandable BOV Equation Audit Toggle */}
                    <div className="rounded-lg bg-black/20 ring-1 ring-white/10 px-3.5 py-2">
                      <button
                        type="button"
                        onClick={() => setEquationOpen((prev) => !prev)}
                        aria-expanded={equationOpen}
                        data-testid="hero-toggle-bov-equation"
                        className="w-full flex items-center justify-between text-[11px] font-semibold text-[#E5C989] hover:text-white cursor-pointer"
                      >
                        <span>Show the math</span>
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
                              Rent &gt; 27% hard cap applied (capped at 3.10x).
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {((bovResult.inputSanityChecks ?? [])[0] || bovResult.alerts[0]) && (
                      <div className="rounded-md bg-amber-950/35 border border-amber-500/35 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-200">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="line-clamp-2">
                          <strong>
                            {((bovResult.inputSanityChecks ?? [])[0] ?? bovResult.alerts[0]).title}:
                          </strong>{' '}
                          {((bovResult.inputSanityChecks ?? [])[0] ?? bovResult.alerts[0]).detail}
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        data-testid="hero-build-full-bov-cta"
                        onClick={handleBuildFullBov}
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#C8A661] hover:bg-[#D6B573] active:bg-[#BF9C55] text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C989] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A1628]"
                      >
                        <span>
                          {bovResult.isExample
                            ? 'Open full valuation calculator'
                            : 'Get the full valuation report'}
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </button>
                      <GrandStageIntakeLink
                        source="valuation"
                        address={effectiveAddress}
                        rev={annualGross}
                        sde={bovResult.equationAudit.recastSde || sellerSde}
                        cleanbi={canonical.cleanbiScore}
                        lease={leaseBand}
                        dscr={bovResult.dscrAtTargetPrice}
                        showCaption
                        align="center"
                        className="pt-1.5"
                        testId="hero-grand-stage-intake-link"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* One-line named distribution proof strip under the hero */}
        <div
          aria-label="WashBizHub operator distribution network"
          className="mt-5 pt-3.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs text-slate-300"
        >
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <span className="font-semibold text-[#E5C989] text-xs">
              Operator community:
            </span>
            {DISTRIBUTION_GROUPS.map((group, idx) => (
              <span key={group.name} className="inline-flex items-center gap-x-2">
                {idx > 0 && (
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                )}
                <span className="inline-flex items-baseline gap-1.5">
                  <a
                    href={group.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-white hover:text-[#E5C989] underline decoration-slate-600 hover:decoration-[#E5C989] underline-offset-4 transition-colors"
                  >
                    {group.name}
                  </a>
                  {group.sizeLabel ? (
                    <span className="text-slate-400 font-normal tabular-nums text-[11px]">
                      ({group.sizeLabel})
                    </span>
                  ) : null}
                </span>
              </span>
            ))}
          </div>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {telemetry.mappedStoresFormatted} mapped U.S. laundromats
          </span>
        </div>
      </div>
    </section>
  );
}
