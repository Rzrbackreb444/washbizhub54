import { useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useActiveDeal } from '../context/ActiveDealContext';
import {
  buildGrossRevenueTrend,
  type HistoricalRevenuePoint,
  type ProjectedRevenuePoint,
  type RevenueTrendMode,
} from '../engines/revenue-trend';

interface GrossRevenueTrendChartProps {
  /** Optional live dossier monthly gross (self-serve + WDF combined) for real-time call edits */
  liveMonthlyGrossOverride?: number;
  /** Optional live dossier WDF monthly revenue */
  liveWdfMonthlyOverride?: number;
  /** Optional live dossier water-implied annual gross */
  liveWaterImpliedAnnualOverride?: number;
  /** Optional live dossier verified annual SDE to anchor EBITDA uplift */
  liveAnnualSdeOverride?: number;
  /** Optional live adjusted EBITDA multiple for implied exit value uplift */
  liveEbitdaMultiple?: number;
  /** Optional controlled timeframe view mode ('historical' | 'projected') */
  mode?: RevenueTrendMode;
  onModeChange?: (mode: RevenueTrendMode) => void;
  /** Optional controlled state for the Projected Growth overlay line on Historical chart */
  showProjectedOverlay?: boolean;
  onToggleProjectedOverlay?: (next: boolean) => void;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function fmtShortUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return `${sign}$${Math.round(abs)}`;
}

function fmtSignedPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

function pctToneClass(value: number): string {
  if (value > 0) return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (value < 0) return 'text-amber-800 bg-amber-50 border-amber-200';
  return 'text-slate-600 bg-slate-100 border-slate-200';
}

interface CustomTooltipPayloadItem {
  payload?: HistoricalRevenuePoint | ProjectedRevenuePoint;
}

function RevenueTrendTooltip({
  active,
  payload,
  label,
  mode,
  showProjectedOverlay,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
  mode: RevenueTrendMode;
  showProjectedOverlay: boolean;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) {
    return null;
  }

  if (mode === 'historical') {
    const pt = payload[0].payload as HistoricalRevenuePoint;
    const revenueSpread = Math.max(0, pt.projectedOverlayGross - pt.grossRevenue);
    return (
      <div
        data-testid="revenue-trend-tooltip-historical"
        className="bg-white border border-slate-300 rounded-md px-3.5 py-2.5 shadow-lg text-xs space-y-1.5 min-w-[260px]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
          <span className="font-bold text-[#0A1628]">{label} · Trailing 12 Mo</span>
          {pt.momGrowthPercent !== null && (
            <span
              className={`font-mono text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded border ${pctToneClass(
                pt.momGrowthPercent
              )}`}
            >
              MoM {fmtSignedPct(pt.momGrowthPercent)}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
          <span className="text-slate-600">Historical Gross</span>
          <div className="flex items-center gap-1.5">
            <strong className="text-[#1B365D]">{fmtUsd(pt.grossRevenue)}</strong>
            <span
              className={`text-[10px] font-semibold ${
                pt.vsMonthlyAvgPercent >= 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              ({fmtSignedPct(pt.vsMonthlyAvgPercent)} avg)
            </span>
          </div>
        </div>

        {showProjectedOverlay && (
          <>
            <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
              <span className="text-[#0F766E] font-medium">Projected Growth</span>
              <div className="flex items-center gap-1.5">
                <strong className="text-[#2BB3A3]">{fmtUsd(pt.projectedOverlayGross)}</strong>
                {pt.projectedOverlayGrowthPercent > 0 && (
                  <span className="text-[10px] font-bold text-emerald-700">
                    ({fmtSignedPct(pt.projectedOverlayGrowthPercent)})
                  </span>
                )}
              </div>
            </div>
            {revenueSpread > 0 && (
              <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px]">
                <span className="text-slate-500">Monthly Rev. Uplift</span>
                <span className="text-emerald-700 font-semibold">
                  +{fmtUsd(revenueSpread)}/mo ({fmtSignedPct(pt.projectedOverlayGrowthPercent)})
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px] pt-1 border-t border-slate-100">
              <span className="text-slate-500">Baseline EBITDA</span>
              <span className="text-slate-700 font-semibold">
                {fmtUsd(pt.historicalMonthlyEbitda)}/mo
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px]">
              <span className="text-[#9A7A3A] font-medium">Projected EBITDA</span>
              <span className="text-[#9A7A3A] font-bold">
                {fmtUsd(pt.projectedOverlayEbitda)}/mo
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px] bg-emerald-50/80 border border-emerald-200/80 rounded px-2 py-1">
              <span className="text-emerald-900 font-medium">Est. EBITDA Uplift</span>
              <span className="text-emerald-800 font-bold">
                +{fmtUsd(pt.monthlyEbitdaUplift)}/mo
                {pt.ebitdaUpliftPercent > 0 && ` (${fmtSignedPct(pt.ebitdaUpliftPercent)})`}
              </span>
            </div>
          </>
        )}

        <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px]">
          <span className="text-slate-500">Self-Serve Vend</span>
          <span className="text-slate-700">{fmtUsd(pt.selfServeRevenue)}</span>
        </div>
        {pt.wdfRevenue > 0 && (
          <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px]">
            <span className="text-slate-500">WDF / Commercial</span>
            <span className="text-[#2BB3A3] font-semibold">{fmtUsd(pt.wdfRevenue)}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px] pt-1 border-t border-slate-100">
          <span className="text-slate-500">Water-Implied Benchmark</span>
          <span className="text-[#9A7A3A] font-semibold">{fmtUsd(pt.waterImpliedBenchmark)}</span>
        </div>
      </div>
    );
  }

  const pt = payload[0].payload as ProjectedRevenuePoint;
  return (
    <div
      data-testid="revenue-trend-tooltip-projected"
      className="bg-white border border-slate-300 rounded-md px-3.5 py-2.5 shadow-lg text-xs space-y-1.5 min-w-[265px]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
        <span className="font-bold text-[#0A1628]">{label} Forecast</span>
        {pt.yoyGrowthPercent !== null ? (
          <span
            className={`font-mono text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded border ${pctToneClass(
              pt.yoyGrowthPercent
            )}`}
          >
            YoY {fmtSignedPct(pt.yoyGrowthPercent)}
          </span>
        ) : (
          <span className="font-mono text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded border text-slate-600 bg-slate-100 border-slate-200">
            Baseline
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="text-slate-600">Value-Add Projected</span>
        <div className="flex items-center gap-1.5">
          <strong className="text-[#2BB3A3]">{fmtUsd(pt.projectedGross)}/yr</strong>
          {pt.cumulativeGrowthPercent !== 0 && (
            <span className="text-[10px] font-bold text-emerald-700">
              ({fmtSignedPct(pt.cumulativeGrowthPercent)})
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px]">
        <span className="text-slate-500">As-Is Baseline</span>
        <span className="text-[#1B365D] font-semibold">{fmtUsd(pt.asIsGross)}/yr</span>
      </div>

      {pt.annualUpsideDelta > 0 && (
        <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px] pt-1 border-t border-slate-100">
          <span className="text-slate-500">Uplift vs. As-Is</span>
          <span className="text-emerald-700 font-bold">
            +{fmtUsd(pt.annualUpsideDelta)}/yr ({fmtSignedPct(pt.upsideVsAsIsPercent)})
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px] pt-1 border-t border-slate-100">
        <span className="text-slate-600">Projected EBITDA</span>
        <span className="text-[#9A7A3A] font-bold">{fmtUsd(pt.projectedAnnualEbitda)}/yr</span>
      </div>

      {pt.annualEbitdaUplift > 0 && (
        <div className="flex items-center justify-between gap-4 font-mono tabular-nums text-[11px] bg-emerald-50/80 border border-emerald-200/80 rounded px-2 py-1">
          <span className="text-emerald-900 font-medium">EBITDA Uplift</span>
          <span className="text-emerald-800 font-bold">
            +{fmtUsd(pt.annualEbitdaUplift)}/yr
            {pt.ebitdaUpliftPercent > 0 && ` (${fmtSignedPct(pt.ebitdaUpliftPercent)})`}
          </span>
        </div>
      )}
    </div>
  );
}

export default function GrossRevenueTrendChart({
  liveMonthlyGrossOverride,
  liveWdfMonthlyOverride,
  liveWaterImpliedAnnualOverride,
  liveAnnualSdeOverride,
  liveEbitdaMultiple,
  mode: controlledMode,
  onModeChange,
  showProjectedOverlay,
  onToggleProjectedOverlay,
}: GrossRevenueTrendChartProps) {
  const { simProInput, simProOutput, levers, pricing, syncedLocation } = useActiveDeal();
  const [internalMode, setInternalMode] = useState<RevenueTrendMode>('historical');
  const [internalOverlay, setInternalOverlay] = useState<boolean>(false);

  const mode = controlledMode ?? internalMode;
  const setMode = (next: RevenueTrendMode) => {
    if (onModeChange) {
      onModeChange(next);
    } else {
      setInternalMode(next);
    }
  };

  const overlayActive =
    typeof showProjectedOverlay === 'boolean' ? showProjectedOverlay : internalOverlay;

  function handleToggleOverlay() {
    const next = !overlayActive;
    if (onToggleProjectedOverlay) {
      onToggleProjectedOverlay(next);
    } else {
      setInternalOverlay(next);
    }
    if (next && mode !== 'historical') {
      setMode('historical');
    }
  }

  const trend = useMemo(
    () =>
      buildGrossRevenueTrend({
        simProInput,
        simProOutput,
        levers,
        syncedLocation,
        liveMonthlyGrossOverride,
        liveWdfMonthlyOverride,
        liveWaterImpliedAnnualOverride,
        liveAnnualSdeOverride,
        liveEbitdaMultiple: liveEbitdaMultiple ?? pricing.adjustedEbitdaMultiple,
      }),
    [
      simProInput,
      simProOutput,
      levers,
      pricing.adjustedEbitdaMultiple,
      syncedLocation,
      liveMonthlyGrossOverride,
      liveWdfMonthlyOverride,
      liveWaterImpliedAnnualOverride,
      liveAnnualSdeOverride,
      liveEbitdaMultiple,
    ]
  );

  const waterMonthlyBenchmark = Math.round(trend.historicalSummary.waterImpliedAnnual / 12);

  return (
    <section
      data-testid="gross-revenue-trend-chart"
      aria-label="Gross Revenue Trend"
      className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
    >
      {/* Header, Projected Growth Overlay Toggle & Historical/Projected Segmented Tabs */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-sm font-bold text-[#0A1628]">Gross Revenue Trend</h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span>
              {mode === 'historical'
                ? overlayActive
                  ? 'Trailing 12-Month Gross Revenue with Projected Growth & EBITDA Uplift Overlay'
                  : 'Trailing 12-Month Gross Revenue vs. Water-Implied Benchmark'
                : '5-Year Projected Value-Add Growth vs. As-Is Baseline'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-600">
              CLEANBI™ {levers.cleanbiBand}-Grade
            </span>
            {syncedLocation && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[220px] text-slate-600">
                  {syncedLocation.address}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Interactive Projected Growth Line Overlay Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={overlayActive}
            onClick={handleToggleOverlay}
            className={`min-h-[36px] px-3 py-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              overlayActive
                ? 'bg-[#0A1628] border-[#0A1628] text-white'
                : 'bg-white border-slate-200 text-[#0A1628] hover:bg-slate-50'
            }`}
          >
            <TrendingUp
              className={`w-3.5 h-3.5 shrink-0 ${
                overlayActive ? 'text-[#2BB3A3]' : 'text-[#2BB3A3]'
              }`}
              aria-hidden="true"
            />
            <span>Overlay Projected Growth</span>
            <span
              aria-hidden="true"
              className={`w-7 h-4 rounded-full p-0.5 inline-flex items-center transition-colors ${
                overlayActive ? 'bg-[#2BB3A3] justify-end' : 'bg-slate-300 justify-start'
              }`}
            >
              <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
            </span>
          </button>

          <div
            role="tablist"
            aria-label="Gross revenue trend timeframe"
            className="inline-flex items-center p-0.5 bg-[#F4F7FA] border border-slate-200 rounded-md shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'historical'}
              onClick={() => setMode('historical')}
              className={`min-h-[32px] px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'historical'
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              Historical Performance
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'projected'}
              onClick={() => setMode('projected')}
              className={`min-h-[32px] px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === 'projected'
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              Projected Growth
            </button>
          </div>
        </div>
      </div>

      {/* Mode-Adaptive Tabular KPI Strip */}
      {mode === 'historical' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">TTM Annual Gross</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[#0A1628] tabular-nums">
              {fmtUsd(trend.historicalSummary.ttmGrossRevenue)}
            </div>
          </div>
          <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Monthly Avg</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[#1B365D] tabular-nums">
              {fmtUsd(trend.historicalSummary.monthlyAverage)}/mo
            </div>
          </div>
          <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">6-Mo Momentum</div>
            <div
              className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                trend.historicalSummary.trailingMomentumPercent >= 0
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {trend.historicalSummary.trailingMomentumPercent >= 0 ? '+' : ''}
              {trend.historicalSummary.trailingMomentumPercent.toFixed(1)}%
            </div>
          </div>
          <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">vs. Water Audit</div>
            <div
              className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                trend.historicalSummary.waterVariancePercent > 15
                  ? 'text-red-700'
                  : trend.historicalSummary.waterVariancePercent < -10
                    ? 'text-emerald-700'
                    : 'text-[#0A1628]'
              }`}
            >
              {trend.historicalSummary.waterVariancePercent >= 0 ? '+' : ''}
              {trend.historicalSummary.waterVariancePercent.toFixed(1)}%
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Yr-5 Projected Gross</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[#0A1628] tabular-nums">
              {fmtUsd(trend.projectedSummary.year5ProjectedGross)}
            </div>
          </div>
          <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">5-Yr Revenue Lift</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700 tabular-nums">
              +{fmtUsd(trend.projectedSummary.fiveYearRevenueLiftDollars)}
              {trend.projectedSummary.fiveYearRevenueLiftPercent > 0 && (
                <span className="text-[11px] font-semibold ml-1">
                  ({fmtSignedPct(trend.projectedSummary.fiveYearRevenueLiftPercent)})
                </span>
              )}
            </div>
          </div>
          <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Projected CAGR</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[#2BB3A3] tabular-nums">
              +{trend.projectedSummary.projectedCagrPercent.toFixed(1)}%/yr
            </div>
          </div>
          <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Est. EBITDA Uplift</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700 tabular-nums">
              +{fmtUsd(trend.ebitdaUpliftSummary.annualEbitdaUpliftDollars)}/yr
            </div>
          </div>
        </div>
      )}

      {/* EBITDA Uplift Callout Band (Visible when Projected Growth Overlay is active on Historical chart) */}
      {mode === 'historical' && overlayActive && trend.baselineAnnualGross > 0 && (
        <div
          data-testid="ebitda-uplift-overlay-summary"
          className="rounded-md border border-[#2BB3A3]/40 bg-[#0A1628] text-white px-4 py-3 grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">
              Baseline EBITDA
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
              {fmtUsd(trend.ebitdaUpliftSummary.baselineAnnualEbitda)}/yr
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#2BB3A3]">
              Projected Stabilized EBITDA
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#2BB3A3]">
              {fmtUsd(trend.ebitdaUpliftSummary.projectedStabilizedAnnualEbitda)}/yr
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-emerald-300">
              Potential EBITDA Uplift
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-300">
              +{fmtUsd(trend.ebitdaUpliftSummary.annualEbitdaUpliftDollars)}/yr
              {trend.ebitdaUpliftSummary.annualEbitdaUpliftPercent > 0 && (
                <span className="text-[11px] font-normal ml-1">
                  (+{trend.ebitdaUpliftSummary.annualEbitdaUpliftPercent.toFixed(1)}%)
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#C8A661]">
              Implied Exit Lift ({trend.ebitdaUpliftSummary.ebitdaMultipleUsed.toFixed(2)}x)
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#C8A661]">
              +{fmtUsd(trend.ebitdaUpliftSummary.impliedExitValueLift)}
            </div>
          </div>
        </div>
      )}

      {/* Recharts Interactive Visualization */}
      <div className="h-[260px] w-full min-w-0">
        {trend.baselineAnnualGross <= 0 ? (
          <div className="h-full rounded-md border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-500 px-4 text-center">
            Enter a monthly gross revenue baseline to plot trailing 12-month performance and 5-year revenue growth.
          </div>
        ) : mode === 'historical' ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={trend.historicalSeries}
              margin={{ top: 12, right: 12, left: 4, bottom: 0 }}
            >
              <defs>
                <linearGradient id="wbhHistGrossFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1B365D" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#1B365D" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="wbhHistWdfFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2BB3A3" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#2BB3A3" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => fmtShortUsd(Number(v))}
                tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif' }}
                axisLine={false}
                tickLine={false}
                width={62}
              />
              <Tooltip
                content={
                  <RevenueTrendTooltip
                    mode="historical"
                    showProjectedOverlay={overlayActive}
                  />
                }
              />
              {waterMonthlyBenchmark > 0 && (
                <ReferenceLine
                  y={waterMonthlyBenchmark}
                  stroke="#C8A661"
                  strokeDasharray="5 4"
                  strokeWidth={1.75}
                />
              )}
              <Area
                type="monotone"
                dataKey="grossRevenue"
                name="Historical Monthly Gross"
                stroke="#1B365D"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#wbhHistGrossFill)"
                activeDot={{ r: 5, fill: '#1B365D', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
              {trend.historicalSeries.some((p) => p.wdfRevenue > 0) && (
                <Area
                  type="monotone"
                  dataKey="wdfRevenue"
                  name="WDF / Commercial"
                  stroke="#64748B"
                  strokeWidth={1.5}
                  fillOpacity={1}
                  fill="url(#wbhHistWdfFill)"
                  activeDot={{ r: 4, fill: '#64748B', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              )}
              {overlayActive && (
                <>
                  <Line
                    type="monotone"
                    dataKey="projectedOverlayGross"
                    name="Projected Growth"
                    stroke="#2BB3A3"
                    strokeWidth={2.75}
                    strokeDasharray="6 3"
                    dot={{ r: 3, fill: '#2BB3A3', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                    activeDot={{ r: 5, fill: '#2BB3A3', stroke: '#0A1628', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="projectedOverlayEbitda"
                    name="Projected EBITDA"
                    stroke="#C8A661"
                    strokeWidth={2.25}
                    dot={{ r: 2.5, fill: '#C8A661', stroke: '#FFFFFF', strokeWidth: 1 }}
                    activeDot={{ r: 4.5, fill: '#C8A661', stroke: '#0A1628', strokeWidth: 1.5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="historicalMonthlyEbitda"
                    name="Baseline EBITDA"
                    stroke="#94A3B8"
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                    dot={false}
                    activeDot={{ r: 3.5, fill: '#64748B', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={trend.projectedSeries}
              margin={{ top: 12, right: 12, left: 4, bottom: 0 }}
            >
              <defs>
                <linearGradient id="wbhProjGrowthFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2BB3A3" stopOpacity={0.34} />
                  <stop offset="95%" stopColor="#2BB3A3" stopOpacity={0.03} />
                </linearGradient>
                <linearGradient id="wbhProjAsIsFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1B365D" stopOpacity={0.18} />
                  <stop offset="95%" stopColor="#1B365D" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => fmtShortUsd(Number(v))}
                tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif' }}
                axisLine={false}
                tickLine={false}
                width={64}
              />
              <Tooltip
                content={
                  <RevenueTrendTooltip mode="projected" showProjectedOverlay={overlayActive} />
                }
              />
              <Area
                type="monotone"
                dataKey="projectedGross"
                name="Value-Add Projected Gross"
                stroke="#2BB3A3"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#wbhProjGrowthFill)"
                activeDot={{ r: 5, fill: '#2BB3A3', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
              <Area
                type="monotone"
                dataKey="asIsGross"
                name="As-Is Baseline Gross"
                stroke="#1B365D"
                strokeWidth={2}
                strokeDasharray="5 3"
                fillOpacity={1}
                fill="url(#wbhProjAsIsFill)"
                activeDot={{ r: 4, fill: '#1B365D', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
              <Line
                type="monotone"
                dataKey="projectedAnnualEbitda"
                name="Projected EBITDA"
                stroke="#C8A661"
                strokeWidth={2.25}
                dot={{ r: 3, fill: '#C8A661', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                activeDot={{ r: 5, fill: '#C8A661', stroke: '#0A1628', strokeWidth: 1.5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Legend & Active Simulation Drivers Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
        {mode === 'historical' ? (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                <span className="w-3 h-0.5 bg-[#1B365D] inline-block" aria-hidden="true" />
                Historical Gross
              </span>
              {overlayActive && (
                <>
                  <span className="inline-flex items-center gap-1.5 text-[#0F766E] font-semibold">
                    <span
                      className="w-3 h-0 border-t-2 border-dashed border-[#2BB3A3] inline-block"
                      aria-hidden="true"
                    />
                    Projected Growth
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#9A7A3A] font-semibold">
                    <span className="w-3 h-0.5 bg-[#C8A661] inline-block" aria-hidden="true" />
                    Projected EBITDA
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                    <span
                      className="w-3 h-0 border-t-2 border-dotted border-slate-400 inline-block"
                      aria-hidden="true"
                    />
                    Baseline EBITDA
                  </span>
                </>
              )}
              {trend.historicalSeries.some((p) => p.wdfRevenue > 0) && (
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <span className="w-3 h-0.5 bg-slate-500 inline-block" aria-hidden="true" />
                  WDF / Commercial
                </span>
              )}
              {waterMonthlyBenchmark > 0 && (
                <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                  <span
                    className="w-3 h-0 border-t-2 border-dashed border-[#C8A661] inline-block"
                    aria-hidden="true"
                  />
                  Water-Implied ({fmtUsd(waterMonthlyBenchmark)}/mo)
                </span>
              )}
            </div>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums truncate max-w-md">
              {overlayActive
                ? `Drivers: ${trend.activeGrowthDrivers.join(' · ')}`
                : `Seasonality + Fleet Age (${levers.equipmentAge.replace('_', '–')} yrs)`}
            </span>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                <span className="w-3 h-0.5 bg-[#2BB3A3] inline-block" aria-hidden="true" />
                Value-Add Projected
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                <span
                  className="w-3 h-0 border-t-2 border-dashed border-[#1B365D] inline-block"
                  aria-hidden="true"
                />
                As-Is Baseline (+1.5%/yr)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#9A7A3A] font-semibold">
                <span className="w-3 h-0.5 bg-[#C8A661] inline-block" aria-hidden="true" />
                Projected EBITDA
              </span>
            </div>
            <span className="text-[11px] text-slate-500 truncate max-w-md">
              Drivers: {trend.activeGrowthDrivers.join(' · ')}
            </span>
          </>
        )}
      </div>
    </section>
  );
}
