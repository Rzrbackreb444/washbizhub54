import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Info,
  Lock,
  Mic,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useActiveDeal } from '../context/ActiveDealContext';
import type { DealViewPerspective } from '../engines/active-deal-pricing';
import { normalizeBovAddressKey, pctOfBase } from '../engines/bov-valuation-engine';
import {
  buildMetricSnapshot,
  canShowBrokerTalkTrack,
  resolveMetricInspection,
  type MetricInspectionResult,
  type MetricInspectorSnapshot,
  type MetricKey,
  type MetricStatusTone,
} from '../config/metricDefinitions';

interface MetricInspectorContextValue {
  activeMetricKey: MetricKey | null;
  openMetric: (key: MetricKey) => void;
  closeMetric: () => void;
  snapshot: MetricInspectorSnapshot;
  isAdmin: boolean;
  viewPerspective: DealViewPerspective;
}

const MetricInspectorContext = createContext<MetricInspectorContextValue | null>(null);

export function useMetricInspector(): MetricInspectorContextValue | null {
  return useContext(MetricInspectorContext);
}

interface MetricInspectorProviderProps {
  isAdmin: boolean;
  viewPerspective: DealViewPerspective;
  children: ReactNode;
}

export function MetricInspectorProvider({
  isAdmin,
  viewPerspective,
  children,
}: MetricInspectorProviderProps) {
  const {
    syncedLocation,
    simProInput,
    pricing,
    levers,
    workingCapitalReserve,
    canonicalBovResult,
    canonicalBovInput,
  } = useActiveDeal();

  const [activeMetricKey, setActiveMetricKey] = useState<MetricKey | null>(null);

  const snapshot = useMemo(() => {
    const baseSnapshot = buildMetricSnapshot({
      syncedLocation,
      simProInput,
      pricing,
      levers,
      workingCapitalReserve,
    });

    if (!canonicalBovResult) {
      return baseSnapshot;
    }

    const activeAddrKey = normalizeBovAddressKey(
      syncedLocation?.address || simProInput.propertyLabel || ''
    );
    const canonicalAddrKey = normalizeBovAddressKey(
      canonicalBovResult.canonicalMarket.address || canonicalBovResult.locationLabel || ''
    );
    if (activeAddrKey && canonicalAddrKey && activeAddrKey !== canonicalAddrKey) {
      return baseSnapshot;
    }

    // When a real address is gated (financials not yet entered/confirmed), zero out valuation/debt metrics
    if (!canonicalBovResult.valuationReady) {
      return {
        ...baseSnapshot,
        propertyLabel:
          canonicalBovResult.locationLabel ||
          canonicalBovResult.canonicalMarket.address ||
          baseSnapshot.propertyLabel,
        cleanbiGrade: canonicalBovResult.canonicalMarket.cleanbiGrade,
        cleanbiScore: canonicalBovResult.canonicalMarket.cleanbiScore,
        cleanbiSynced: true,
        adjustedMultiple: canonicalBovResult.impliedMultiple,
        maxSbaBankableOffer: 0,
        recommendedAskingPrice: 0,
        targetNegotiationPrice: 0,
        valuationSpread: 0,
        verifiedAnnualSde: 0,
        verifiedAnnualEbitda: 0,
        activeEarningsBasis: 0,
        effectiveDscr: 0,
        effectiveDscrTier: 'high_risk' as const,
        effectiveAnnualDebtService: 0,
        effectiveMonthlyDebtService: 0,
        effectiveYear1NetCashFlow: 0,
        effectiveMonthlyNetCashFlow: 0,
        effectiveCashOnCashPercent: 0,
        downPaymentDollars: 0,
        estimatedSbaClosingCosts: 0,
        trueCashToClose: 0,
        cashFlowBusinessValuation: 0,
      };
    }

    // Sync Command Deck 1:1 with canonicalBovResult so Deal Simulator Pro matches Valuation Calculator & PDFs identically
    const canonicalSde = Math.round(canonicalBovResult.sdeBreakdown.normalizedSde);
    const canonicalEbitda = Math.max(0, canonicalSde - baseSnapshot.managerSalaryAnnual);
    const activeEarningsBasis =
      baseSnapshot.activeValuationMode === 'ebitda' ? canonicalEbitda : canonicalSde;
    const canonicalTargetAsk = Math.round(canonicalBovResult.asIsTarget);
    const canonicalTargetLow = Math.round(canonicalBovResult.asIsLow);
    const canonicalMaxSba = Math.round(canonicalBovResult.maxSbaSupportablePurchasePrice);
    const canonicalMultiple = canonicalBovResult.impliedMultiple;

    const annualGrossTotal =
      canonicalBovInput && canonicalBovInput.annualGrossRevenue > 0
        ? Math.round(canonicalBovInput.annualGrossRevenue)
        : baseSnapshot.annualGrossTotal;
    const monthlyGrossTotal = Math.round(annualGrossTotal / 12);
    const annualRent =
      canonicalBovInput && canonicalBovInput.annualRent >= 0
        ? Math.round(canonicalBovInput.annualRent)
        : baseSnapshot.monthlyRent * 12;
    const monthlyRent = Math.round(annualRent / 12);
    const rentToRevenuePercent =
      annualGrossTotal > 0
        ? Number(pctOfBase(annualRent, annualGrossTotal).toFixed(1))
        : baseSnapshot.rentToRevenuePercent;
    const rentTone: 'green' | 'yellow' | 'red' =
      rentToRevenuePercent > 25 ? 'red' : rentToRevenuePercent > 20 ? 'yellow' : 'green';

    // Reconcile monthly OpEx so the Layer 2 Waterfall chart matches canonical SDE cleanly
    const monthlyEarnings = Math.round(activeEarningsBasis / 12);
    const impliedTotalOpEx = Math.max(0, monthlyGrossTotal - monthlyEarnings);
    const monthlyOperatingOther = Math.max(
      0,
      impliedTotalOpEx - monthlyRent - baseSnapshot.monthlyUtilitiesTotal
    );

    const hasExplicitAsk = simProInput.askingPrice > 0;
    const effectiveMonthlyDebtService = hasExplicitAsk
      ? baseSnapshot.effectiveMonthlyDebtService
      : Math.round(canonicalBovResult.estimatedMonthlyDebtAtTarget);
    const effectiveAnnualDebtService = hasExplicitAsk
      ? baseSnapshot.effectiveAnnualDebtService
      : effectiveMonthlyDebtService * 12;
    const effectiveDscr = hasExplicitAsk
      ? effectiveAnnualDebtService > 0
        ? Number((activeEarningsBasis / effectiveAnnualDebtService).toFixed(2))
        : 0
      : Number(canonicalBovResult.dscrAtTargetPrice.toFixed(2));
    const effectiveDscrTier: 'bankable' | 'borderline' | 'high_risk' =
      effectiveDscr >= 1.25 ? 'bankable' : effectiveDscr >= 1.1 ? 'borderline' : 'high_risk';
    const effectiveYear1NetCashFlow = Math.round(activeEarningsBasis - effectiveAnnualDebtService);
    const effectiveMonthlyNetCashFlow = Math.round(effectiveYear1NetCashFlow / 12);

    const downPaymentPercent =
      simProInput.downPaymentPercent > 0 ? simProInput.downPaymentPercent : 15;
    const downPaymentDollars = hasExplicitAsk
      ? baseSnapshot.downPaymentDollars
      : Math.round(canonicalTargetAsk * (downPaymentPercent / 100));
    const estimatedSbaClosingCosts = hasExplicitAsk
      ? baseSnapshot.estimatedSbaClosingCosts
      : Math.round(canonicalTargetAsk * 0.03);
    const trueCashToClose = hasExplicitAsk
      ? baseSnapshot.trueCashToClose
      : downPaymentDollars + estimatedSbaClosingCosts + Math.round(workingCapitalReserve);
    const effectiveCashOnCashPercent =
      trueCashToClose > 0
        ? Number(((effectiveYear1NetCashFlow / trueCashToClose) * 100).toFixed(1))
        : 0;

    return {
      ...baseSnapshot,
      propertyLabel:
        canonicalBovResult.locationLabel ||
        canonicalBovResult.canonicalMarket.address ||
        baseSnapshot.propertyLabel,
      cleanbiGrade: canonicalBovResult.canonicalMarket.cleanbiGrade,
      cleanbiScore: canonicalBovResult.canonicalMarket.cleanbiScore,
      cleanbiSynced: true,
      annualGrossTotal,
      monthlyGrossTotal,
      monthlyRent,
      monthlyOperatingOther,
      rentToRevenuePercent,
      rentTone,
      maxSbaBankableOffer: canonicalMaxSba,
      recommendedAskingPrice: canonicalTargetAsk,
      targetNegotiationPrice: canonicalTargetLow,
      valuationSpread: canonicalTargetAsk - canonicalMaxSba,
      verifiedAnnualSde: canonicalSde,
      verifiedAnnualEbitda: canonicalEbitda,
      activeEarningsBasis,
      adjustedMultiple: canonicalMultiple,
      effectiveDscr,
      effectiveDscrTier,
      effectiveAnnualDebtService,
      effectiveMonthlyDebtService,
      effectiveYear1NetCashFlow,
      effectiveMonthlyNetCashFlow,
      effectiveCashOnCashPercent,
      downPaymentDollars,
      downPaymentPercent,
      estimatedSbaClosingCosts,
      trueCashToClose,
      cashFlowBusinessValuation: canonicalTargetAsk,
    };
  }, [
    syncedLocation,
    simProInput,
    pricing,
    levers,
    workingCapitalReserve,
    canonicalBovResult,
    canonicalBovInput,
  ]);

  const openMetric = useCallback((key: MetricKey) => {
    setActiveMetricKey(key);
  }, []);

  const closeMetric = useCallback(() => {
    setActiveMetricKey(null);
  }, []);

  const inspection: MetricInspectionResult | null = useMemo(() => {
    if (!activeMetricKey) return null;
    return resolveMetricInspection(activeMetricKey, snapshot, {
      isAdmin,
      viewPerspective,
    });
  }, [activeMetricKey, snapshot, isAdmin, viewPerspective]);

  const contextValue = useMemo<MetricInspectorContextValue>(
    () => ({
      activeMetricKey,
      openMetric,
      closeMetric,
      snapshot,
      isAdmin,
      viewPerspective,
    }),
    [activeMetricKey, openMetric, closeMetric, snapshot, isAdmin, viewPerspective]
  );

  return (
    <MetricInspectorContext.Provider value={contextValue}>
      {children}
      {inspection && (
        <MetricInspectorDrawer
          inspection={inspection}
          isAdmin={isAdmin}
          viewPerspective={viewPerspective}
          onClose={closeMetric}
          onSelectMetric={openMetric}
        />
      )}
    </MetricInspectorContext.Provider>
  );
}

export interface ClickableMetricProps {
  metricKey: MetricKey;
  value: ReactNode;
  className?: string;
  iconClassName?: string;
  showIconAlways?: boolean;
  ariaLabel?: string;
  /** Optional dark or light theme hint for underline/hover contrast */
  surface?: 'dark' | 'light';
}

/**
 * Reusable Click-Any-Number wrapper.
 * Renders a dotted bronze underline + subtle info icon on hover, full tap target on mobile,
 * and opens the MetricInspectorDrawer with live ActiveDealContext math when clicked.
 */
export function ClickableMetric({
  metricKey,
  value,
  className = '',
  iconClassName = '',
  showIconAlways = false,
  ariaLabel,
  surface = 'dark',
}: ClickableMetricProps) {
  const ctx = useMetricInspector();

  if (!ctx) {
    return <span className={className}>{value}</span>;
  }

  const underlineClass =
    surface === 'dark'
      ? 'decoration-[#C8A661]/65 hover:decoration-[#C8A661]'
      : 'decoration-[#C8A661]/80 hover:decoration-[#0A1628]';

  const focusClass =
    surface === 'dark'
      ? 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] focus-visible:ring-offset-1 focus-visible:ring-offset-[#0A1628]'
      : 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] focus-visible:ring-offset-1';

  return (
    <button
      type="button"
      data-metric-key={metricKey}
      onClick={(e) => {
        e.stopPropagation();
        ctx.openMetric(metricKey);
      }}
      aria-label={ariaLabel || `Inspect ${metricKey.replace(/_/g, ' ')} formula and benchmarks`}
      className={`group inline-flex items-center lg:items-baseline gap-1 min-h-[40px] lg:min-h-0 py-1.5 lg:py-0 text-left rounded-xs underline decoration-dotted underline-offset-4 cursor-pointer transition-colors ${underlineClass} ${focusClass} ${className}`}
    >
      <span>{value}</span>
      <Info
        aria-hidden="true"
        className={`w-3.5 h-3.5 shrink-0 self-center transition-opacity ${
          showIconAlways
            ? 'opacity-70 group-hover:opacity-100'
            : 'opacity-45 sm:opacity-35 group-hover:opacity-100 group-focus-visible:opacity-100'
        } ${
          surface === 'dark' ? 'text-[#C8A661]' : 'text-slate-500 group-hover:text-[#0A1628]'
        } ${iconClassName}`}
      />
    </button>
  );
}

const RELATED_METRICS: Record<MetricKey, MetricKey[]> = {
  cleanbi_score: ['valuation_multiple', 'target_asking_price', 'max_sba_offer'],
  dscr: ['max_sba_offer', 'year_1_cash_flow', 'sde_ebitda'],
  max_sba_offer: ['dscr', 'target_asking_price', 'true_cash_to_close'],
  target_asking_price: ['valuation_multiple', 'max_sba_offer', 'asset_floor'],
  sde_ebitda: ['valuation_multiple', 'dscr', 'year_1_cash_flow'],
  valuation_multiple: ['sde_ebitda', 'target_asking_price', 'cleanbi_score'],
  true_cash_to_close: ['year_1_cash_flow', 'max_sba_offer', 'dscr'],
  rent_to_revenue: ['utility_variance', 'sde_ebitda', 'lease_horizon'],
  utility_variance: ['rent_to_revenue', 'sde_ebitda', 'dscr'],
  depreciated_fmv: ['asset_floor', 'retool_capex', 'valuation_multiple'],
  asset_floor: ['depreciated_fmv', 'target_asking_price', 'retool_capex'],
  retool_capex: ['depreciated_fmv', 'asset_floor', 'year_1_cash_flow'],
  lease_horizon: ['rent_to_revenue', 'dscr', 'valuation_multiple'],
  year_1_cash_flow: ['dscr', 'true_cash_to_close', 'sde_ebitda'],
};

const QUICK_LABELS: Record<MetricKey, string> = {
  cleanbi_score: 'CLEANBI™ Score',
  dscr: 'SBA DSCR',
  max_sba_offer: 'Max SBA Offer',
  target_asking_price: 'Target Ask',
  sde_ebitda: 'SDE / EBITDA',
  valuation_multiple: 'Multiple',
  true_cash_to_close: 'Cash to Close',
  rent_to_revenue: 'Rent-to-Rev',
  utility_variance: 'Utility Check',
  depreciated_fmv: 'Depreciated FMV',
  asset_floor: 'Asset Floor',
  retool_capex: 'Retool CapEx',
  lease_horizon: '10-Yr Lease',
  year_1_cash_flow: 'Yr-1 Cash Flow',
};

function statusBadgeStyle(tone: MetricStatusTone): string {
  switch (tone) {
    case 'green':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    case 'yellow':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    case 'red':
      return 'bg-red-500/15 text-red-300 border-red-500/35';
    default:
      return 'bg-slate-700/60 text-slate-200 border-slate-600';
  }
}

interface MetricInspectorDrawerProps {
  inspection: MetricInspectionResult;
  isAdmin: boolean;
  viewPerspective: DealViewPerspective;
  onClose: () => void;
  onSelectMetric: (key: MetricKey) => void;
}

export function MetricInspectorDrawer({
  inspection,
  isAdmin,
  viewPerspective,
  onClose,
  onSelectMetric,
}: MetricInspectorDrawerProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const showBrokerBlock =
    canShowBrokerTalkTrack(isAdmin, viewPerspective) && Boolean(inspection.brokerTalkTrack);

  const relatedKeys = RELATED_METRICS[inspection.key] || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="metric-inspector-title"
      data-testid="metric-inspector-drawer"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Responsive Sheet (Right-hand on md+ desktop, Bottom Drawer on mobile) */}
      <aside className="relative z-10 w-full md:max-w-md max-h-[86dvh] md:max-h-none md:h-full bg-[#0A1628] text-white border-t md:border-t-0 md:border-l border-slate-700/80 rounded-t-2xl md:rounded-none shadow-2xl flex flex-col overflow-hidden pb-safe">
        {/* Mobile drag handle */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-slate-600" />
        </div>

        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0 bg-[#0F172A]">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-semibold">
                {inspection.category}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${statusBadgeStyle(
                  inspection.statusTone
                )}`}
              >
                {inspection.statusTone === 'green' ? (
                  <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : inspection.statusTone === 'yellow' ? (
                  <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : inspection.statusTone === 'red' ? (
                  <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : null}
                <span>{inspection.statusLabel}</span>
              </span>
            </div>
            <h2
              id="metric-inspector-title"
              className="text-base font-bold text-white leading-snug"
            >
              {inspection.title}
            </h2>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#C8A661]">
              {inspection.liveValueDisplay}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Metric Inspector"
            className="min-h-[44px] min-w-[44px] lg:min-h-[40px] lg:min-w-[40px] inline-flex items-center justify-center rounded-md border border-slate-700 bg-slate-900/80 text-slate-300 hover:text-white hover:border-slate-500 transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable 4-Block Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Block 1: What It Means */}
          <section className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Info className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>1. What It Means</span>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">{inspection.whatItMeans}</p>
          </section>

          {/* Block 2: Live Deal Math */}
          <section className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Calculator className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>2. Live Deal Math</span>
              </div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#2BB5B2]">
                Live Synced
              </span>
            </div>

            <div className="rounded-md bg-[#0A1628] border border-slate-700/80 px-3 py-2.5 font-mono text-xs text-white leading-relaxed tabular-nums">
              {inspection.liveFormula}
            </div>

            <dl className="divide-y divide-slate-800/80 text-xs">
              {inspection.formulaBreakdown.map((row) => (
                <div
                  key={row.label}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <dt className="text-slate-400">{row.label}</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums text-right">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Block 3: SBA / Industry Benchmark */}
          <section className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>3. SBA / Industry Benchmark</span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="rounded-md bg-emerald-500/10 border border-emerald-500/25 px-3 py-2">
                <span className="font-bold text-emerald-300 uppercase text-[10px] tracking-wider block">
                  Pass (Green)
                </span>
                <p className="text-slate-200 mt-0.5 leading-snug">
                  {inspection.benchmarks.green}
                </p>
              </div>
              <div className="rounded-md bg-amber-500/10 border border-amber-500/25 px-3 py-2">
                <span className="font-bold text-amber-300 uppercase text-[10px] tracking-wider block">
                  Watch (Amber)
                </span>
                <p className="text-slate-200 mt-0.5 leading-snug">
                  {inspection.benchmarks.yellow}
                </p>
              </div>
              <div className="rounded-md bg-red-500/10 border border-red-500/25 px-3 py-2">
                <span className="font-bold text-red-300 uppercase text-[10px] tracking-wider block">
                  Fail / Risk (Red)
                </span>
                <p className="text-slate-200 mt-0.5 leading-snug">
                  {inspection.benchmarks.red}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800 text-xs text-slate-300 leading-relaxed">
              <span className="font-semibold text-white">Why lenders care: </span>
              {inspection.benchmarks.whyLendersCare}
            </div>
          </section>

          {/* Block 4: Broker Talk Track (STRICTLY Admin + Broker Split Mode ONLY) */}
          {showBrokerBlock && inspection.brokerTalkTrack && (
            <section
              data-testid="broker-talk-track"
              className="rounded-lg bg-[#161F30] border border-[#C8A661]/55 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>4. Broker Talk Track</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[#C8A661] bg-[#C8A661]/15 border border-[#C8A661]/30 px-2 py-0.5 rounded">
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Private Desk Only</span>
                </span>
              </div>
              <p className="text-sm font-medium text-white leading-relaxed">
                &ldquo;{inspection.brokerTalkTrack}&rdquo;
              </p>
            </section>
          )}

          {/* Quick Jump to Related Metrics */}
          {relatedKeys.length > 0 && (
            <div className="pt-1 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Inspect Related Metrics
              </div>
              <div className="flex flex-wrap gap-2">
                {relatedKeys.map((rk) => (
                  <button
                    key={rk}
                    type="button"
                    onClick={() => onSelectMetric(rk)}
                    className="min-h-[40px] lg:min-h-[36px] px-3 py-1.5 rounded-md border border-slate-700 bg-[#0F172A] hover:border-[#C8A661]/70 text-xs font-medium text-slate-200 hover:text-white transition-colors"
                  >
                    {QUICK_LABELS[rk]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
