import { useId, useMemo, useState, type CSSProperties } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Calculator,
  Check,
  FileDown,
  Info,
  RotateCcw,
  Tag,
  Target,
} from 'lucide-react';
import {
  DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS,
  type PortfolioProjectionHorizonYears,
  type PortfolioRoiAssumptions,
  type PortfolioRoiProjectionResult,
  type PortfolioStoreNoiRow,
  type PortfolioYearlyCashFlowRow,
} from '../engines/portfolio-roi-projection';
import { parseLocationTag } from '../engines/portfolio-tags';
import PrecisionSlider from './PrecisionSlider';
import AnimatedCounter, { formatFinancialPercent } from './ui/AnimatedCounter';
import { createAnimatedChartDot } from './ui/AnimatedChartDot';

export interface PortfolioRoiCalculatorCardProps {
  projection: PortfolioRoiProjectionResult;
  assumptions: PortfolioRoiAssumptions;
  onChangeAssumptions: (next: PortfolioRoiAssumptions) => void;
  onExportExecutivePdf: () => void;
  exportingPdf?: boolean;
  isSubsetFiltered?: boolean;
  totalPortfolioLocationCount?: number;
  onAddLocation?: () => void;
}

type ScheduleTab = 'yearly' | 'stores';

const HORIZON_OPTIONS: readonly PortfolioProjectionHorizonYears[] = [3, 5, 7, 10];

function fmtUsd(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(safe);
}

function fmtCompactUsd(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}$${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

function staggerStyle(delayMs: number): CSSProperties {
  return { '--wbh-stagger': `${delayMs}ms` } as CSSProperties;
}

interface RoiHoverTooltipProps {
  label: string;
  body: string;
  metricLine?: string;
  align?: 'left' | 'center' | 'right';
}

/**
 * Lightweight, zero-latency hover & keyboard-focus tooltip using compositor-only transitions.
 */
function RoiHoverTooltip({
  label,
  body,
  metricLine,
  align = 'center',
}: RoiHoverTooltipProps) {
  const tooltipId = useId();
  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span className="relative inline-flex items-center group">
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-describedby={tooltipId}
        className="wbh-tooltip-trigger inline-flex items-center justify-center w-5 h-5 rounded text-slate-400 hover:text-[#0A1628] focus-visible:text-[#0A1628] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] transition-colors duration-150 cursor-help"
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        className={`wbh-tooltip-surface absolute bottom-full mb-2 ${alignClass} z-40 w-64 rounded-md border border-slate-200 bg-[#0A1628] px-3 py-2.5 text-left text-[11px] leading-relaxed text-slate-100 shadow-lg`}
      >
        <span className="block font-semibold text-white">{label}</span>
        <span className="mt-1 block font-normal text-slate-300">{body}</span>
        {metricLine && (
          <span className="mt-1.5 pt-1.5 border-t border-white/10 block font-mono tabular-nums text-[10px] text-[#E5C989]">
            {metricLine}
          </span>
        )}
      </span>
    </span>
  );
}

interface CashFlowTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PortfolioYearlyCashFlowRow }>;
}

function PortfolioCashFlowTooltip({ active, payload }: CashFlowTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3.5 py-3 text-xs text-[#0A1628] min-w-[230px]">
      <div className="flex items-center justify-between gap-4 pb-2 mb-2 border-b border-slate-100">
        <span className="font-semibold text-[#0A1628]">{row.label}</span>
        <span className="font-mono tabular-nums text-slate-500">
          {row.noiMarginPct.toFixed(1)}% NOI margin
        </span>
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Gross Revenue</span>
          <span className="font-medium text-[#0A1628]">{fmtUsd(row.grossRevenue)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Aggregate NOI</span>
          <span className="font-semibold text-[#1B7A78]">{fmtUsd(row.aggregateNoi)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Debt Service</span>
          <span className="text-slate-600">-{fmtUsd(row.annualDebtService)}</span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
          <span className="font-sans font-semibold text-[#0A1628]">Net Cash Flow</span>
          <span
            className={`font-bold ${
              row.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {fmtUsd(row.netCashFlow)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Cumulative Cash</span>
          <span className="font-semibold text-[#9A742B]">{fmtUsd(row.cumulativeCashFlow)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Projected Net Equity</span>
          <span className="font-semibold text-[#0A1628]">{fmtUsd(row.netEquity)}</span>
        </div>
      </div>
    </div>
  );
}

interface StoreToggleButtonProps {
  store: PortfolioStoreNoiRow;
  onToggle: (locationId: string) => void;
}

function StoreToggleWithTooltip({ store, onToggle }: StoreToggleButtonProps) {
  const tooltipId = useId();
  const sbaLabel =
    store.sbaRentStatus === 'healthy'
      ? 'Healthy (<=20%)'
      : store.sbaRentStatus === 'watch'
        ? 'Watch (20-25%)'
        : 'Over SBA Cap (>25%)';

  return (
    <span className="relative inline-flex group">
      <button
        type="button"
        data-testid={`roi-toggle-store-${store.locationId}`}
        aria-pressed={store.included}
        aria-describedby={tooltipId}
        onClick={() => onToggle(store.locationId)}
        className={`wbh-tooltip-trigger min-h-[34px] px-3 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
          store.included
            ? 'bg-[#0A1628] text-white border-[#0A1628] hover:bg-[#132542]'
            : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-700 line-through'
        }`}
      >
        {store.included && <Check className="w-3 h-3 text-[#C8A661] shrink-0" aria-hidden="true" />}
        <span className="max-w-[180px] truncate">{store.storeName}</span>
        <span
          className={`font-mono tabular-nums text-[11px] ${
            store.included ? 'text-emerald-300' : 'text-slate-400'
          }`}
        >
          {fmtCompactUsd(store.annualNoi)}/yr
        </span>
      </button>

      <span
        id={tooltipId}
        role="tooltip"
        className="wbh-tooltip-surface absolute bottom-full left-0 mb-2 z-40 w-64 rounded-md border border-slate-200 bg-[#0A1628] px-3 py-2.5 text-left text-[11px] text-slate-100 shadow-lg"
      >
        <span className="flex items-center justify-between gap-2 font-semibold text-white">
          <span className="truncate">{store.storeName}</span>
          <span className="font-mono tabular-nums text-[#E5C989] shrink-0">
            CLEANBI {store.cleanbiScore} ({store.cleanbiGrade})
          </span>
        </span>
        <span className="mt-1.5 space-y-1 block font-mono tabular-nums text-[11px]">
          <span className="flex items-center justify-between gap-3">
            <span className="font-sans text-slate-400">Year-1 Gross</span>
            <span>{fmtUsd(store.projectedYear1Revenue)}</span>
          </span>
          <span className="flex items-center justify-between gap-3">
            <span className="font-sans text-slate-400">Annual NOI</span>
            <span className={store.annualNoi >= 0 ? 'text-emerald-300 font-semibold' : 'text-red-300 font-semibold'}>
              {fmtUsd(store.annualNoi)} ({store.noiMarginPct.toFixed(1)}%)
            </span>
          </span>
          <span className="flex items-center justify-between gap-3">
            <span className="font-sans text-slate-400">Rent Ratio</span>
            <span>
              {store.rentToRevenuePct.toFixed(1)}% · {sbaLabel}
            </span>
          </span>
        </span>
        {store.tags.length > 0 && (
          <span className="mt-1.5 pt-1.5 border-t border-white/10 block font-sans text-[10px] text-slate-300 truncate">
            {store.tags.join(' · ')}
          </span>
        )}
        <span className="mt-1 block font-sans text-[10px] text-slate-400">
          Click to {store.included ? 'exclude from' : 'include in'} NOI aggregation
        </span>
      </span>
    </span>
  );
}

export default function PortfolioRoiCalculatorCard({
  projection,
  assumptions,
  onChangeAssumptions,
  onExportExecutivePdf,
  exportingPdf = false,
  isSubsetFiltered = false,
  totalPortfolioLocationCount,
  onAddLocation,
}: PortfolioRoiCalculatorCardProps) {
  const [scheduleTab, setScheduleTab] = useState<ScheduleTab>('yearly');

  const updateField = <K extends keyof PortfolioRoiAssumptions>(
    key: K,
    value: PortfolioRoiAssumptions[K]
  ) => {
    onChangeAssumptions({
      ...assumptions,
      [key]: value,
    });
  };

  const toggleLocationIncluded = (locationId: string) => {
    const exists = assumptions.excludedLocationIds.includes(locationId);
    const nextExcluded = exists
      ? assumptions.excludedLocationIds.filter((id) => id !== locationId)
      : [...assumptions.excludedLocationIds, locationId];
    updateField('excludedLocationIds', nextExcluded);
  };

  const resetDefaults = () => {
    onChangeAssumptions({ ...DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS });
  };

  // Dynamic slider bounds calibrated to the included portfolio's tracked monthly run-rate
  const targetSliderConfig = useMemo(() => {
    const baseRev = Math.max(0, projection.baselineMonthlyGrossRevenue);
    const activeRev = Math.max(0, projection.year1MonthlyGrossRevenue);
    const baseEbitda = Math.max(0, projection.baselineMonthlyEbitda);
    const activeEbitda = Math.max(0, projection.year1MonthlyNoi);

    const revStep = baseRev >= 150_000 ? 2_500 : baseRev >= 40_000 ? 1_000 : 500;
    const revAnchor = baseRev > 0 ? baseRev : 25_000;
    const revMin = Math.max(1_000, Math.floor((revAnchor * 0.7) / revStep) * revStep);
    const revMax = Math.max(
      revMin + revStep * 10,
      Math.ceil((Math.max(revAnchor * 2.5, activeRev * 1.15)) / revStep) * revStep
    );

    const ebitdaStep = baseEbitda >= 80_000 ? 1_000 : baseEbitda >= 20_000 ? 500 : 250;
    const ebitdaCeiling = Math.max(
      ebitdaStep * 8,
      Math.floor(projection.maxAchievableMonthlyEbitda / ebitdaStep) * ebitdaStep,
      Math.ceil((Math.max(baseEbitda, activeEbitda) * 1.15) / ebitdaStep) * ebitdaStep
    );
    const ebitdaMin = Math.max(
      0,
      Math.min(
        ebitdaCeiling - ebitdaStep * 4,
        Math.floor((Math.max(baseEbitda, 2_000) * 0.5) / ebitdaStep) * ebitdaStep
      )
    );

    return {
      baseRev,
      activeRev,
      baseEbitda,
      activeEbitda,
      revStep,
      revMin,
      revMax,
      ebitdaStep,
      ebitdaMin,
      ebitdaMax: Math.max(ebitdaMin + ebitdaStep * 4, ebitdaCeiling),
    };
  }, [
    projection.baselineMonthlyGrossRevenue,
    projection.year1MonthlyGrossRevenue,
    projection.baselineMonthlyEbitda,
    projection.year1MonthlyNoi,
    projection.maxAchievableMonthlyEbitda,
  ]);

  const applyGrowthTargetPreset = (revMultiplier: number | null, ebitdaMultiplier: number | null) => {
    if (revMultiplier === null && ebitdaMultiplier === null) {
      onChangeAssumptions({
        ...assumptions,
        targetMonthlyGrossRevenueUsd: null,
        targetMonthlyEbitdaUsd: null,
      });
      return;
    }

    const baseRev = targetSliderConfig.baseRev > 0 ? targetSliderConfig.baseRev : 25_000;
    const baseEbitda =
      targetSliderConfig.baseEbitda > 0
        ? targetSliderConfig.baseEbitda
        : Math.round(baseRev * 0.38);
    const nextRev =
      revMultiplier !== null
        ? Math.round((baseRev * revMultiplier) / targetSliderConfig.revStep) *
          targetSliderConfig.revStep
        : null;
    const nextEbitda =
      ebitdaMultiplier !== null
        ? Math.round((baseEbitda * ebitdaMultiplier) / targetSliderConfig.ebitdaStep) *
          targetSliderConfig.ebitdaStep
        : null;

    onChangeAssumptions({
      ...assumptions,
      targetMonthlyGrossRevenueUsd: nextRev,
      targetMonthlyEbitdaUsd: nextEbitda,
    });
  };

  const activePresetId = useMemo(() => {
    if (
      assumptions.targetMonthlyGrossRevenueUsd === null &&
      assumptions.targetMonthlyEbitdaUsd === null
    ) {
      return 'baseline';
    }
    if (targetSliderConfig.baseRev <= 0) return 'custom';
    const ratio =
      (assumptions.targetMonthlyGrossRevenueUsd ?? targetSliderConfig.baseRev) /
      targetSliderConfig.baseRev;
    if (Math.abs(ratio - 1.2) < 0.04) return 'growth20';
    if (Math.abs(ratio - 1.45) < 0.05) return 'aggressive45';
    if (Math.abs(ratio - 2.0) < 0.06) return 'scale2x';
    return 'custom';
  }, [
    assumptions.targetMonthlyGrossRevenueUsd,
    assumptions.targetMonthlyEbitdaUsd,
    targetSliderConfig.baseRev,
  ]);

  // Distinct tag groups present on stores in this ROI model so operators can scope NOI by Region/Franchise/Tier
  const storeTagGroups = useMemo(() => {
    const map = new Map<string, { tag: string; label: string; locationIds: string[] }>();
    for (const row of projection.storeRows) {
      for (const rawTag of row.tags) {
        const key = rawTag.toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.locationIds.push(row.locationId);
        } else {
          const parsed = parseLocationTag(rawTag);
          map.set(key, {
            tag: parsed.full,
            label: parsed.full,
            locationIds: [row.locationId],
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (b.locationIds.length !== a.locationIds.length) {
        return b.locationIds.length - a.locationIds.length;
      }
      return a.label.localeCompare(b.label);
    });
  }, [projection.storeRows]);

  const activeIsolatedTag = useMemo(() => {
    if (assumptions.excludedLocationIds.length === 0) return null;
    const includedIds = new Set(
      projection.storeRows.filter((r) => r.included).map((r) => r.locationId)
    );
    if (includedIds.size === 0) return null;
    const match = storeTagGroups.find(
      (grp) =>
        grp.locationIds.length === includedIds.size &&
        grp.locationIds.every((id) => includedIds.has(id))
    );
    return match?.tag ?? null;
  }, [assumptions.excludedLocationIds.length, projection.storeRows, storeTagGroups]);

  const isolateTagGroup = (tagLocationIds: string[]) => {
    const keepSet = new Set(tagLocationIds);
    const nextExcluded = projection.storeRows
      .filter((row) => !keepSet.has(row.locationId))
      .map((row) => row.locationId);
    updateField('excludedLocationIds', nextExcluded);
  };

  const dscrStatusLabel =
    projection.sbaDscrVerdict === 'debt_free'
      ? 'Debt-free (0% LTV)'
      : projection.sbaDscrVerdict === 'bankable'
        ? 'SBA Bankable (>=1.25x)'
        : projection.sbaDscrVerdict === 'borderline'
          ? 'Tight coverage (<1.25x)'
          : 'Cash call risk (<1.05x)';

  const dscrToneClass =
    projection.sbaDscrVerdict === 'bankable' || projection.sbaDscrVerdict === 'debt_free'
      ? 'text-emerald-700'
      : projection.sbaDscrVerdict === 'borderline'
        ? 'text-amber-700'
        : 'text-red-700';

  return (
    <section
      data-testid="portfolio-roi-calculator"
      aria-label="Multi-Store ROI and Cash Flow Projection Calculator"
      className="wbh-roi-enter border border-slate-200 rounded-lg bg-white"
    >
      {/* Header Toolbar */}
      <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] rounded-t-lg flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1B7A78]">
            <Calculator className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Multi-Store Capital &amp; NOI Underwriting</span>
          </div>
          <h3 className="text-base font-semibold text-[#0A1628] mt-0.5">
            Multi-Store ROI &amp; Cash Flow Projection Calculator
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Aggregates Net Operating Income across{' '}
            <span className="font-mono tabular-nums font-medium text-[#0A1628]">
              {projection.includedLocationCount}
            </span>{' '}
            included location{projection.includedLocationCount === 1 ? '' : 's'}
            {isSubsetFiltered && typeof totalPortfolioLocationCount === 'number'
              ? ` (filtered from ${totalPortfolioLocationCount} total)`
              : ''}
            {' · '}
            Reconciled live with My Stores &amp; Executive PDF Export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Projection horizon years"
            className="inline-flex items-center p-1 bg-slate-100 rounded-md"
          >
            {HORIZON_OPTIONS.map((yr) => (
              <button
                key={yr}
                type="button"
                data-testid={`roi-horizon-${yr}yr`}
                onClick={() => updateField('projectionYears', yr)}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                  assumptions.projectionYears === yr
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                {yr} Yr
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="roi-reset-defaults-btn"
            onClick={resetDefaults}
            className="min-h-[40px] px-3 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            data-testid="roi-export-executive-pdf-btn"
            disabled={exportingPdf}
            onClick={onExportExecutivePdf}
            className="min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            <FileDown className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            <span>{exportingPdf ? 'Building PDF...' : 'Export Executive PDF'}</span>
          </button>
        </div>
      </div>

      {projection.totalTrackedLocations === 0 ? (
        <div className="p-8 text-center space-y-3">
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Add or import tracked store locations in My Stores to aggregate multi-store Net Operating Income, portfolio DSCR, and 3-to-10 year ROI projections.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {onAddLocation && (
              <button
                type="button"
                onClick={onAddLocation}
                className="min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                Add First Location
              </button>
            )}
            <button
              type="button"
              onClick={onExportExecutivePdf}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Export Dossier PDF</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {/* 4-Column Executive KPI Strip with Staggered Entrance & Hover Tooltips */}
          <div
            data-testid="roi-calculator-kpi-strip"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white"
          >
            <div
              style={staggerStyle(40)}
              className="wbh-roi-enter p-5 transition-colors duration-150 hover:bg-slate-50/60"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>Aggregate Annual NOI</span>
                <RoiHoverTooltip
                  label="Aggregate Annual NOI"
                  align="left"
                  body="Combined Year-1 Net Operating Income across all included locations: Gross Revenue minus Base/NNN Rent, Utilities, Labor, and Maintenance."
                  metricLine={`Gross ${fmtUsd(projection.year1GrossRevenue)} · OpEx ${fmtUsd(projection.year1OperatingExpenses)}`}
                />
              </div>
              <div
                data-testid="roi-aggregate-noi"
                className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                  projection.year1AggregateNoi >= 0 ? 'text-[#0A1628]' : 'text-red-700'
                }`}
              >
                <AnimatedCounter
                  value={projection.year1AggregateNoi}
                  formatter={fmtUsd}
                  durationMs={260}
                />
              </div>
              <div className="mt-1.5 text-xs text-slate-600 font-mono tabular-nums">
                {fmtUsd(projection.year1MonthlyNoi)}/mo · {projection.year1NoiMarginPct.toFixed(1)}% margin
              </div>
            </div>

            <div
              style={staggerStyle(85)}
              className="wbh-roi-enter p-5 transition-colors duration-150 hover:bg-slate-50/60"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>Year-1 Net Cash Flow</span>
                <RoiHoverTooltip
                  label="Year-1 Net Cash Flow & DSCR"
                  body="Free cash flow remaining after portfolio debt service. SBA 7(a) and 504 lenders require a minimum 1.25x Debt Service Coverage Ratio (NOI / Annual Debt Service)."
                  metricLine={`Debt Service ${fmtUsd(projection.year1AnnualDebtService)}/yr · LTV ${assumptions.portfolioDebtLtvPct}%`}
                />
              </div>
              <div
                data-testid="roi-year1-net-cash-flow"
                className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                  projection.year1NetCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                <AnimatedCounter
                  value={projection.year1NetCashFlow}
                  formatter={fmtUsd}
                  durationMs={260}
                />
              </div>
              <div className="mt-1.5 text-xs font-mono tabular-nums">
                <span className={`font-semibold ${dscrToneClass}`}>
                  {projection.year1Dscr !== null ? `${projection.year1Dscr.toFixed(2)}x DSCR` : 'Debt-Free'}
                </span>
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                <span className="font-sans text-slate-600">{dscrStatusLabel}</span>
              </div>
            </div>

            <div
              style={staggerStyle(130)}
              className="wbh-roi-enter p-5 transition-colors duration-150 hover:bg-slate-50/60"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>Cash-on-Cash &amp; {assumptions.projectionYears}-Yr IRR</span>
                <RoiHoverTooltip
                  label="Cash-on-Cash ROI, IRR & Cap Rate"
                  body="Year-1 Net Cash Flow divided by Total Equity Invested. IRR solves annualized return across all yearly net cash flows plus Year-N terminal net equity."
                  metricLine={`Equity Basis ${fmtUsd(projection.totalEquityInvested)} · Cap ${projection.portfolioCapRatePct.toFixed(1)}%`}
                />
              </div>
              <div
                data-testid="roi-cash-on-cash"
                className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#1B7A78]"
              >
                <AnimatedCounter
                  value={projection.year1CashOnCashRoiPct}
                  formatter={(v) => formatFinancialPercent(v, { decimals: 1 })}
                  durationMs={260}
                />
              </div>
              <div className="mt-1.5 text-xs text-slate-600 font-mono tabular-nums">
                {projection.estimatedIrrPct.toFixed(1)}% IRR · Cap {projection.portfolioCapRatePct.toFixed(1)}%
              </div>
            </div>

            <div
              style={staggerStyle(175)}
              className="wbh-roi-enter p-5 transition-colors duration-150 hover:bg-slate-50/60"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>Year-{assumptions.projectionYears} Net Equity</span>
                <RoiHoverTooltip
                  label={`Year-${assumptions.projectionYears} Terminal Net Equity`}
                  align="right"
                  body="Projected exit enterprise value (Terminal NOI x Exit Multiple) minus remaining amortized debt balance. MOIC measures total cumulative cash plus terminal equity over initial equity."
                  metricLine={`Exit ${projection.effectiveExitMultiple.toFixed(2)}x NOI · Wealth ${fmtUsd(projection.totalWealthCreated)}`}
                />
              </div>
              <div
                data-testid="roi-terminal-equity"
                className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]"
              >
                <AnimatedCounter
                  value={projection.terminalNetEquity}
                  formatter={fmtUsd}
                  durationMs={260}
                />
              </div>
              <div className="mt-1.5 text-xs text-slate-600 font-mono tabular-nums">
                {projection.equityMultipleMoic.toFixed(2)}x MOIC
                {projection.paybackYears !== null ? ` · ${projection.paybackYears.toFixed(1)} yr payback` : ''}
              </div>
            </div>
          </div>

          {/* Interactive Assumptions & Store Scope Bar */}
          <div
            style={staggerStyle(190)}
            className="wbh-roi-enter p-5 space-y-4 bg-[#F8FAFC]/60"
          >
            {/* Store Inclusion Toggle Strip + Tag Group Quick-Isolate */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#0A1628]">
                    Portfolio Locations in NOI Model ({projection.includedLocationCount} of {projection.totalTrackedLocations} active)
                  </span>
                  <RoiHoverTooltip
                    label="Interactive Store Scope"
                    align="left"
                    body="Hover any store to inspect its standalone NOI, rent ratio, and tags. Click a store or tag group to toggle it in or out of the multi-store cash-flow model."
                  />
                </div>
                {assumptions.excludedLocationIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateField('excludedLocationIds', [])}
                    className="text-xs font-medium text-[#1B7A78] hover:underline cursor-pointer"
                  >
                    Include all locations
                  </button>
                )}
              </div>

              {storeTagGroups.length > 0 && (
                <div
                  role="group"
                  aria-label="Isolate ROI model by location tag group"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 mr-1">
                    <Tag className="w-3 h-3 text-[#1B7A78]" aria-hidden="true" />
                    <span>Quick group:</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => updateField('excludedLocationIds', [])}
                    className={`min-h-[30px] px-2.5 py-1 rounded text-[11px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      assumptions.excludedLocationIds.length === 0
                        ? 'bg-[#1B7A78] text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300 hover:text-[#0A1628]'
                    }`}
                  >
                    All ({projection.totalTrackedLocations})
                  </button>
                  {storeTagGroups.slice(0, 8).map((group) => {
                    const isIsolated = activeIsolatedTag === group.tag;
                    return (
                      <button
                        key={group.tag}
                        type="button"
                        data-testid={`roi-isolate-tag-${group.tag}`}
                        onClick={() =>
                          isIsolated
                            ? updateField('excludedLocationIds', [])
                            : isolateTagGroup(group.locationIds)
                        }
                        className={`min-h-[30px] px-2.5 py-1 rounded text-[11px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                          isIsolated
                            ? 'bg-[#1B7A78] text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300 hover:text-[#0A1628]'
                        }`}
                      >
                        {group.label} ({group.locationIds.length})
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {projection.storeRows.map((store) => (
                  <StoreToggleWithTooltip
                    key={store.locationId}
                    store={store}
                    onToggle={toggleLocationIncluded}
                  />
                ))}
              </div>
            </div>

            {/* Interactive Monthly Revenue & EBITDA Target Simulator for Aggressive Growth Scenarios */}
            <div
              data-testid="roi-growth-target-simulator"
              className="rounded-lg border border-slate-200 bg-white p-4 space-y-3.5 shadow-2xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0A1628]">
                    <Target className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                    <span>Monthly Revenue &amp; EBITDA Target Simulator</span>
                    <RoiHoverTooltip
                      label="Aggressive Growth Target Sliders"
                      align="left"
                      body="Simulate aggressive top-line revenue expansion (WDF, commercial accounts, retool volume) and target monthly EBITDA efficiency. All multi-year cash flows, DSCR, IRR, and terminal exit equity recalculate live."
                      metricLine={`Baseline ${fmtUsd(targetSliderConfig.baseRev)}/mo Rev · ${fmtUsd(targetSliderConfig.baseEbitda)}/mo EBITDA`}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Drag either target to stress-test aggressive growth, WDF expansion, or margin optimization against current lease &amp; debt obligations.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Aggressive growth scenario presets"
                  className="flex flex-wrap items-center gap-1.5 shrink-0"
                >
                  {(
                    [
                      { id: 'baseline', label: 'Baseline', rev: null, ebitda: null },
                      { id: 'growth20', label: '+20% Growth', rev: 1.2, ebitda: 1.3 },
                      { id: 'aggressive45', label: '+45% Aggressive', rev: 1.45, ebitda: 1.65 },
                      { id: 'scale2x', label: '2x Scale', rev: 2.0, ebitda: 2.25 },
                    ] as const
                  ).map((preset) => {
                    const isActive = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`roi-preset-${preset.id}`}
                        onClick={() => applyGrowthTargetPreset(preset.rev, preset.ebitda)}
                        className={`min-h-[30px] px-2.5 py-1 rounded text-[11px] font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                          isActive
                            ? 'bg-[#0A1628] text-white'
                            : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-[#C8A661] hover:text-[#0A1628]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {/* Monthly Revenue Target Slider */}
                <div className="rounded-md border border-slate-200/90 bg-[#F8FAFC]/80 px-3.5 py-3">
                  <PrecisionSlider
                    id="roi-slider-target-monthly-revenue"
                    ariaLabel="Target Monthly Portfolio Gross Revenue"
                    label={
                      <span className="inline-flex items-center gap-1.5">
                        <span>Target Monthly Revenue</span>
                        {assumptions.targetMonthlyGrossRevenueUsd !== null && (
                          <button
                            type="button"
                            data-testid="roi-clear-target-revenue"
                            onClick={() => updateField('targetMonthlyGrossRevenueUsd', null)}
                            className="text-[10px] font-semibold text-[#1B7A78] hover:underline cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </span>
                    }
                    value={
                      assumptions.targetMonthlyGrossRevenueUsd ?? targetSliderConfig.activeRev
                    }
                    min={targetSliderConfig.revMin}
                    max={targetSliderConfig.revMax}
                    step={targetSliderConfig.revStep}
                    accentTone="teal"
                    formatValue={(v) => `${fmtUsd(v)}/mo`}
                    formatTooltip={(v) => `${fmtUsd(v)}/mo (${fmtCompactUsd(v * 12)}/yr)`}
                    statusHint={
                      projection.targetRevenueLiftPct !== null ? (
                        <span
                          data-testid="roi-target-revenue-delta"
                          className={`text-[10px] font-mono tabular-nums font-semibold ${
                            projection.targetRevenueLiftPct >= 0
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {projection.targetRevenueLiftPct >= 0 ? '+' : ''}
                          {projection.targetRevenueLiftPct.toFixed(1)}% vs base
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono tabular-nums text-slate-400">
                          Tracked run-rate
                        </span>
                      )
                    }
                    markers={
                      targetSliderConfig.baseRev > 0
                        ? [
                            {
                              value: targetSliderConfig.baseRev,
                              label: `Base ${fmtCompactUsd(targetSliderConfig.baseRev)}`,
                              tone: 'navy',
                              onClick: () => updateField('targetMonthlyGrossRevenueUsd', null),
                            },
                            {
                              value: Math.min(
                                targetSliderConfig.revMax,
                                Math.round(
                                  (targetSliderConfig.baseRev * 1.45) / targetSliderConfig.revStep
                                ) * targetSliderConfig.revStep
                              ),
                              label: '+45%',
                              tone: 'teal',
                              onClick: () =>
                                updateField(
                                  'targetMonthlyGrossRevenueUsd',
                                  Math.round(
                                    (targetSliderConfig.baseRev * 1.45) /
                                      targetSliderConfig.revStep
                                  ) * targetSliderConfig.revStep
                                ),
                            },
                            {
                              value: Math.min(
                                targetSliderConfig.revMax,
                                Math.round(
                                  (targetSliderConfig.baseRev * 2) / targetSliderConfig.revStep
                                ) * targetSliderConfig.revStep
                              ),
                              label: '2x',
                              tone: 'emerald',
                              onClick: () =>
                                updateField(
                                  'targetMonthlyGrossRevenueUsd',
                                  Math.round(
                                    (targetSliderConfig.baseRev * 2) / targetSliderConfig.revStep
                                  ) * targetSliderConfig.revStep
                                ),
                            },
                          ]
                        : undefined
                    }
                    helperLeft={fmtCompactUsd(targetSliderConfig.revMin)}
                    helperCenter={`Annualized ${fmtCompactUsd(projection.year1GrossRevenue)}/yr`}
                    helperRight={fmtCompactUsd(targetSliderConfig.revMax)}
                    onChange={(nextRev) => {
                      // Keep EBITDA target within the new revenue ceiling when user adjusts revenue downward
                      const annualRent = projection.year1AnnualRent;
                      const nextMaxEbitda = Math.max(0, Math.floor((nextRev * 12 - annualRent) / 12));
                      const clampedEbitda =
                        assumptions.targetMonthlyEbitdaUsd !== null
                          ? Math.min(assumptions.targetMonthlyEbitdaUsd, nextMaxEbitda)
                          : null;
                      onChangeAssumptions({
                        ...assumptions,
                        targetMonthlyGrossRevenueUsd: nextRev,
                        targetMonthlyEbitdaUsd: clampedEbitda,
                      });
                    }}
                  />
                </div>

                {/* Monthly EBITDA / NOI Target Slider */}
                <div className="rounded-md border border-slate-200/90 bg-[#F8FAFC]/80 px-3.5 py-3">
                  <PrecisionSlider
                    id="roi-slider-target-monthly-ebitda"
                    ariaLabel="Target Monthly Portfolio EBITDA"
                    label={
                      <span className="inline-flex items-center gap-1.5">
                        <span>Target Monthly EBITDA</span>
                        {assumptions.targetMonthlyEbitdaUsd !== null && (
                          <button
                            type="button"
                            data-testid="roi-clear-target-ebitda"
                            onClick={() => updateField('targetMonthlyEbitdaUsd', null)}
                            className="text-[10px] font-semibold text-[#9A742B] hover:underline cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </span>
                    }
                    value={
                      assumptions.targetMonthlyEbitdaUsd ?? targetSliderConfig.activeEbitda
                    }
                    min={targetSliderConfig.ebitdaMin}
                    max={targetSliderConfig.ebitdaMax}
                    step={targetSliderConfig.ebitdaStep}
                    accentTone="gold"
                    formatValue={(v) => `${fmtUsd(v)}/mo`}
                    formatTooltip={(v) => `${fmtUsd(v)}/mo (${fmtCompactUsd(v * 12)}/yr NOI)`}
                    statusHint={
                      projection.targetEbitdaLiftPct !== null ? (
                        <span
                          data-testid="roi-target-ebitda-delta"
                          className={`text-[10px] font-mono tabular-nums font-semibold ${
                            projection.targetEbitdaLiftPct >= 0
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {projection.targetEbitdaLiftPct >= 0 ? '+' : ''}
                          {projection.targetEbitdaLiftPct.toFixed(1)}% · {projection.year1NoiMarginPct.toFixed(1)}% margin
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono tabular-nums text-slate-400">
                          {projection.year1NoiMarginPct.toFixed(1)}% NOI margin
                        </span>
                      )
                    }
                    markers={
                      targetSliderConfig.baseEbitda > 0
                        ? [
                            {
                              value: targetSliderConfig.baseEbitda,
                              label: `Base ${fmtCompactUsd(targetSliderConfig.baseEbitda)}`,
                              tone: 'navy',
                              onClick: () => updateField('targetMonthlyEbitdaUsd', null),
                            },
                            {
                              value: Math.min(
                                targetSliderConfig.ebitdaMax,
                                Math.round(
                                  (targetSliderConfig.baseEbitda * 1.4) /
                                    targetSliderConfig.ebitdaStep
                                ) * targetSliderConfig.ebitdaStep
                              ),
                              label: '+40%',
                              tone: 'gold',
                              onClick: () =>
                                updateField(
                                  'targetMonthlyEbitdaUsd',
                                  Math.min(
                                    targetSliderConfig.ebitdaMax,
                                    Math.round(
                                      (targetSliderConfig.baseEbitda * 1.4) /
                                        targetSliderConfig.ebitdaStep
                                    ) * targetSliderConfig.ebitdaStep
                                  )
                                ),
                            },
                          ]
                        : undefined
                    }
                    helperLeft={fmtCompactUsd(targetSliderConfig.ebitdaMin)}
                    helperCenter={`Annual NOI ${fmtCompactUsd(projection.year1AggregateNoi)}/yr`}
                    helperRight={`Max ${fmtCompactUsd(targetSliderConfig.ebitdaMax)}`}
                    onChange={(nextEbitda) =>
                      updateField('targetMonthlyEbitdaUsd', nextEbitda)
                    }
                  />
                </div>
              </div>
            </div>

            {/* 8 Compact Underwriting Levers with Hover Tooltips */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200/80">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <label htmlFor="roi-slider-rev-growth">Rev Growth / Yr</label>
                    <RoiHoverTooltip
                      label="Annual Revenue Growth"
                      align="left"
                      body="Compounded yearly gross revenue growth across modeled locations. Mature stabilized mats typically average 2.0%-4.0% annually."
                    />
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#0A1628]">
                    {assumptions.annualRevenueGrowthPct.toFixed(1)}%
                  </span>
                </div>
                <input
                  id="roi-slider-rev-growth"
                  type="range"
                  min={-5}
                  max={12}
                  step={0.5}
                  data-testid="roi-slider-rev-growth"
                  value={assumptions.annualRevenueGrowthPct}
                  onChange={(e) => updateField('annualRevenueGrowthPct', Number(e.target.value))}
                  className="w-full accent-[#0A1628] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <label htmlFor="roi-slider-lease-esc">Lease Escalator / Yr</label>
                    <RoiHoverTooltip
                      label="Annual Lease Escalator"
                      body="Contractual annual base rent increase across store leases. Most commercial NNN laundry leases escalate 2.5%-3.5% per year."
                    />
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#0A1628]">
                    {assumptions.annualLeaseEscalationPct.toFixed(1)}%
                  </span>
                </div>
                <input
                  id="roi-slider-lease-esc"
                  type="range"
                  min={0}
                  max={7}
                  step={0.5}
                  value={assumptions.annualLeaseEscalationPct}
                  onChange={(e) => updateField('annualLeaseEscalationPct', Number(e.target.value))}
                  className="w-full accent-[#0A1628] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <label htmlFor="roi-slider-vend-lift">Vend-Price Lift</label>
                    <RoiHoverTooltip
                      label="Vend-Price Optimization"
                      body="Immediate cycle vend price increase across active fleets. Models ~85% NOI drop-through since fixed rent and base overhead remain unchanged."
                    />
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#1B7A78]">
                    +{assumptions.vendPriceLiftPct.toFixed(0)}%
                  </span>
                </div>
                <input
                  id="roi-slider-vend-lift"
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  data-testid="roi-slider-vend-lift"
                  value={assumptions.vendPriceLiftPct}
                  onChange={(e) => updateField('vendPriceLiftPct', Number(e.target.value))}
                  className="w-full accent-[#1B7A78] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <label htmlFor="roi-slider-ltv">Portfolio Debt LTV</label>
                    <RoiHoverTooltip
                      label="Portfolio Loan-to-Value (LTV)"
                      align="right"
                      body="Debt financing as a share of portfolio enterprise value. Set to 0% for an unlevered all-cash baseline or 65%-80% for SBA 7(a) acquisition modeling."
                    />
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#0A1628]">
                    {assumptions.portfolioDebtLtvPct}%
                  </span>
                </div>
                <input
                  id="roi-slider-ltv"
                  type="range"
                  min={0}
                  max={85}
                  step={5}
                  data-testid="roi-slider-ltv"
                  value={assumptions.portfolioDebtLtvPct}
                  onChange={(e) => updateField('portfolioDebtLtvPct', Number(e.target.value))}
                  className="w-full accent-[#0A1628] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  <label htmlFor="roi-input-utilities">Utilities (% Gross)</label>
                  <RoiHoverTooltip
                    label="Utilities Operating Ratio"
                    align="left"
                    body="Combined water, sewer, natural gas, and electric share of gross revenue. Industry benchmark is 18%-23%; values over 28% signal older top-loaders or leaks."
                  />
                </div>
                <input
                  id="roi-input-utilities"
                  type="number"
                  min={8}
                  max={38}
                  step={0.5}
                  value={assumptions.utilityPctOfGross}
                  onChange={(e) => updateField('utilityPctOfGross', Number(e.target.value) || 21)}
                  className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-semibold text-[#0A1628] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  <label htmlFor="roi-input-labor">Labor (% Gross)</label>
                  <RoiHoverTooltip
                    label="Attendant & WDF Payroll"
                    body="Store payroll as a percentage of gross revenue. Typically 0%-5% for unattended card stores and 10%-18% for attended wash-dry-fold operations."
                  />
                </div>
                <input
                  id="roi-input-labor"
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={assumptions.laborPctOfGross}
                  onChange={(e) => updateField('laborPctOfGross', Number(e.target.value) || 0)}
                  className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-semibold text-[#0A1628] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  <span>Debt Rate (%) · Term</span>
                  <RoiHoverTooltip
                    label="Debt Rate & Amortization Term"
                    body="Weighted annual interest rate and loan amortization. SBA 7(a) business-only notes amortize over 10 years; real-estate-backed deals extend to 25 years."
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={16}
                    step={0.25}
                    aria-label="Debt Interest Rate Percent"
                    value={assumptions.debtInterestRatePct}
                    onChange={(e) => updateField('debtInterestRatePct', Number(e.target.value) || 0)}
                    className="w-full h-9 px-2 rounded-md border border-slate-300 bg-white font-mono text-xs font-semibold text-[#0A1628] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                  <select
                    aria-label="Debt Amortization Term Years"
                    value={assumptions.debtTermYears}
                    onChange={(e) => updateField('debtTermYears', Number(e.target.value))}
                    className="w-full h-9 px-1.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-semibold text-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  >
                    <option value={7}>7 yr</option>
                    <option value={10}>10 yr</option>
                    <option value={15}>15 yr</option>
                    <option value={25}>25 yr</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  <label htmlFor="roi-input-exit-mult">Exit Multiple (x NOI)</label>
                  <RoiHoverTooltip
                    label="Terminal Valuation Multiple"
                    align="right"
                    body="Cash-flow valuation multiple applied to terminal Year-N Aggregate NOI (never double-counting depreciated equipment FMV). Auto-calibrated by portfolio CLEANBI score."
                  />
                </div>
                <input
                  id="roi-input-exit-mult"
                  type="number"
                  min={2.5}
                  max={6.0}
                  step={0.1}
                  value={assumptions.exitMultipleOverride ?? projection.effectiveExitMultiple}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    updateField(
                      'exitMultipleOverride',
                      Number.isFinite(parsed) && parsed >= 2.0 ? parsed : null
                    );
                  }}
                  className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-semibold text-[#0A1628] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>
            </div>
          </div>

          {/* Interactive Recharts Multi-Year NOI & Cash-Flow Chart */}
          <div style={staggerStyle(220)} className="wbh-roi-enter p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                  <span className="w-3 h-3 rounded-xs bg-[#0A1628] inline-block" />
                  <span>Aggregate NOI</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#1B7A78]">
                  <span className="w-3 h-3 rounded-xs bg-[#1B7A78] inline-block" />
                  <span>Net Cash Flow (After Debt)</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#9A742B]">
                  <span className="w-4 h-0.5 bg-[#C8A661] inline-block" />
                  <span>Cumulative Free Cash</span>
                </span>
              </div>
              <span className="font-mono tabular-nums text-slate-500">
                Equity Basis: {fmtUsd(projection.totalEquityInvested)} · Debt: {fmtUsd(projection.totalPortfolioDebt)}
              </span>
            </div>

            <div className="h-[240px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ComposedChart
                  data={projection.yearlySchedule}
                  margin={{ top: 10, right: 16, left: 6, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => fmtCompactUsd(Number(v))}
                    tick={{
                      fontSize: 11,
                      fill: '#0A1628',
                      fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                    }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                  />
                  <Tooltip content={<PortfolioCashFlowTooltip />} />
                  <Bar
                    dataKey="aggregateNoi"
                    name="Aggregate NOI"
                    fill="#0A1628"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                    animationDuration={360}
                  />
                  <Bar
                    dataKey="netCashFlow"
                    name="Net Cash Flow"
                    fill="#1B7A78"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                    animationDuration={420}
                  />
                  <Line
                    type="monotone"
                    dataKey="cumulativeCashFlow"
                    name="Cumulative Cash Flow"
                    stroke="#C8A661"
                    strokeWidth={2.5}
                    dot={createAnimatedChartDot({
                      animationKey: `roi-cum-${assumptions.projectionYears}-${projection.includedLocationCount}`,
                      r: 3.5,
                      fill: '#FFFFFF',
                      stroke: '#C8A661',
                      strokeWidth: 2,
                      baseDelayMs: 90,
                    })}
                    animationDuration={480}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Schedule Switcher & High-Density Financial Ledger */}
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="ROI projection ledger views"
                className="inline-flex items-center p-1 bg-slate-100 rounded-md"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={scheduleTab === 'yearly'}
                  onClick={() => setScheduleTab('yearly')}
                  className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    scheduleTab === 'yearly'
                      ? 'bg-white text-[#0A1628] shadow-xs'
                      : 'text-slate-600 hover:text-[#0A1628]'
                  }`}
                >
                  {assumptions.projectionYears}-Year Cash Flow Schedule
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={scheduleTab === 'stores'}
                  onClick={() => setScheduleTab('stores')}
                  className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    scheduleTab === 'stores'
                      ? 'bg-white text-[#0A1628] shadow-xs'
                      : 'text-slate-600 hover:text-[#0A1628]'
                  }`}
                >
                  Per-Store NOI Breakdown ({projection.storeRows.length})
                </button>
              </div>

              <div className="text-xs font-mono tabular-nums text-slate-600">
                {assumptions.projectionYears}-Yr Cumulative Cash:{' '}
                <strong className="text-emerald-700">
                  {fmtUsd(projection.cumulativeNetCashFlow)}
                </strong>
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                Total Wealth:{' '}
                <strong className="text-[#0A1628]">{fmtUsd(projection.totalWealthCreated)}</strong>
              </div>
            </div>

            {scheduleTab === 'yearly' ? (
              <div
                key="yearly-ledger"
                className="wbh-tab-enter overflow-x-auto rounded-md border border-slate-200"
              >
                <table className="w-full text-right border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="bg-[#0A1628] text-slate-200 font-sans text-[11px]">
                      <th className="py-2.5 px-3 text-left font-semibold">Year</th>
                      <th className="py-2.5 px-3 font-semibold" title="Total projected gross revenue across all included portfolio stores">
                        Gross Rev
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Annual base + NNN rent escalated each year">
                        Lease Rent
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Combined lease rent, utilities, labor, and maintenance expenses">
                        Total OpEx
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Gross Revenue minus Total Operating Expenses before debt service">
                        Aggregate NOI
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Annual principal + interest payment on portfolio debt">
                        Debt Svc
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Aggregate NOI minus Annual Debt Service">
                        Net Cash Flow
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Annual Net Cash Flow divided by Initial Equity Invested">
                        CoC ROI
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Projected Portfolio Value minus Ending Loan Principal Balance">
                        Net Equity
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {projection.yearlySchedule.map((row) => (
                      <tr
                        key={row.year}
                        className="bg-white hover:bg-slate-50 transition-colors duration-150"
                      >
                        <td className="py-2.5 px-3 text-left font-sans font-semibold text-[#0A1628] whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">{fmtUsd(row.grossRevenue)}</td>
                        <td className="py-2.5 px-3 text-slate-600">{fmtUsd(row.annualRent)}</td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {fmtUsd(row.totalOperatingExpenses)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#0A1628]">
                          {fmtUsd(row.aggregateNoi)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {row.annualDebtService > 0 ? `-${fmtUsd(row.annualDebtService)}` : '$0'}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-semibold ${
                            row.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {fmtUsd(row.netCashFlow)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#1B7A78]">
                          {row.cashOnCashRoiPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#0A1628]">
                          {fmtUsd(row.netEquity)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div
                key="stores-ledger"
                className="wbh-tab-enter overflow-x-auto rounded-md border border-slate-200"
              >
                <table className="w-full text-right border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="bg-[#0A1628] text-slate-200 font-sans text-[11px]">
                      <th className="py-2.5 px-3 text-left font-semibold">Location</th>
                      <th className="py-2.5 px-3 text-center font-semibold" title="CLEANBI location score and grade">
                        CLEANBI
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Year-1 projected gross revenue including vend-price lift">
                        Annual Gross
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Annualized store lease obligation">
                        Annual Rent
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Rent-to-revenue ratio; SBA target is <=20%, hard watch >25%">
                        Rent %
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Store-level Net Operating Income before debt">
                        Annual NOI
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Annual NOI divided by Annual Gross Revenue">
                        NOI Margin
                      </th>
                      <th className="py-2.5 px-3 font-semibold" title="Percentage share of total included portfolio NOI">
                        NOI Share
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {projection.storeRows.map((store) => (
                      <tr
                        key={store.locationId}
                        className={`transition-colors duration-150 ${
                          store.included ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/70 opacity-60'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-left font-sans">
                          <div className="font-semibold text-[#0A1628] flex items-center gap-2">
                            <span>{store.storeName}</span>
                            {!store.included && (
                              <span className="text-[10px] font-mono text-slate-500">Excluded</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                            {store.address}
                            {store.tags.length > 0 ? ` · ${store.tags.join(' · ')}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-semibold text-[#0A1628]">
                          {store.cleanbiScore} · {store.cleanbiGrade}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">
                          {fmtUsd(store.projectedYear1Revenue)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{fmtUsd(store.annualRent)}</td>
                        <td
                          className={`py-2.5 px-3 font-semibold ${
                            store.sbaRentStatus === 'over_cap'
                              ? 'text-red-700'
                              : store.sbaRentStatus === 'watch'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {store.rentToRevenuePct.toFixed(1)}%
                        </td>
                        <td
                          className={`py-2.5 px-3 font-semibold ${
                            store.annualNoi >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {fmtUsd(store.annualNoi)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {store.noiMarginPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#1B7A78]">
                          {store.included ? `${store.noiSharePct.toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
