import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, RotateCcw, ShieldCheck, TrendingUp } from 'lucide-react';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import {
  buildPortfolioRevenueRentCoverageTrend,
  SBA_RENT_COVERAGE_TARGET,
  type PortfolioDateRange,
  type PortfolioRentCoverageStatus,
  type PortfolioRevenueRentCoveragePoint,
} from '../engines/portfolio-analytics';
import PortfolioDateRangePicker from './PortfolioDateRangePicker';
import AnimatedCounter, {
  formatFinancialCurrency,
  formatFinancialMultiple,
  formatFinancialPercent,
} from './ui/AnimatedCounter';
import { createAnimatedChartDot } from './ui/AnimatedChartDot';

export interface PortfolioRevenueRentCoverageChartProps {
  locations: LocationRecord[];
  equipment: EquipmentRecord[];
  totalLocationsCount: number;
  isFiltered: boolean;
  onResetFilters?: () => void;
  dateRange?: PortfolioDateRange;
  onDateRangeChange?: (range: PortfolioDateRange) => void;
}

function formatAxisCurrency(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) {
    const k = value / 1_000;
    return k >= 100 ? `$${Math.round(k)}k` : `$${k.toFixed(1)}k`;
  }
  return `$${Math.round(value)}`;
}

function formatAxisMultiple(value: number): string {
  if (!Number.isFinite(value)) return '0x';
  return `${value.toFixed(1)}x`;
}

function formatSignedMultiple(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(2)}x`;
}

function formatSignedPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(1)}%`;
}

function coverageStatusMeta(status: PortfolioRentCoverageStatus): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'sba_bankable':
      return { label: 'SBA Bankable (≥ 5.0x)', toneClass: 'text-emerald-700' };
    case 'debt_free':
      return { label: 'Real Estate Owned ($0 Rent)', toneClass: 'text-emerald-700' };
    case 'watch':
      return { label: 'Watch Margin (4.0x–4.9x)', toneClass: 'text-amber-700' };
    case 'tight':
      return { label: 'Tight Coverage (< 4.0x)', toneClass: 'text-red-700' };
    default:
      return { label: 'Awaiting Store Data', toneClass: 'text-slate-500' };
  }
}

interface CustomTooltipPayloadItem {
  payload?: PortfolioRevenueRentCoveragePoint;
}

interface CustomCoverageTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  showProjected: boolean;
}

function RevenueRentCoverageTooltip({
  active,
  payload,
  showProjected,
}: CustomCoverageTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const statusMeta = coverageStatusMeta(point.coverageStatus);

  return (
    <div
      className="min-w-[248px] rounded-lg border border-slate-200 bg-white/98 p-3.5 text-xs shadow-lg"
      data-testid="revenue-rent-coverage-tooltip"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2">
        <span className="font-semibold text-[#0A1628]">{point.fullPeriodLabel}</span>
        <span className="font-mono text-[11px] tabular-nums text-slate-500">
          {point.activeStoreCount} store{point.activeStoreCount === 1 ? '' : 's'}
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-[#1B7A78]" aria-hidden="true" />
            Monthly Revenue
          </span>
          <span className="font-mono font-semibold tabular-nums text-[#0A1628]">
            {formatFinancialCurrency(point.monthlyRevenue)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-[#C8A661]" aria-hidden="true" />
            Rent Coverage
          </span>
          <span className="font-mono font-semibold tabular-nums text-[#0A1628]">
            {point.rentCoverageRatio !== null
              ? formatFinancialMultiple(point.rentCoverageRatio, 2)
              : point.monthlyRevenue > 0
                ? 'Owned ($0 Rent)'
                : '—'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500">
          <span>Monthly Rent</span>
          <span className="font-mono tabular-nums text-slate-700">
            {formatFinancialCurrency(point.monthlyRent)} ({point.rentToRevenuePercent.toFixed(1)}%)
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500">
          <span>Net After Rent</span>
          <span className="font-mono tabular-nums text-slate-700">
            {formatFinancialCurrency(point.netAfterRent)}
          </span>
        </div>

        {point.coverageSpreadVsTarget !== null && (
          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5 text-[11px]">
            <span className="text-slate-500">vs. 5.0x SBA Target</span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                point.coverageSpreadVsTarget >= 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {formatSignedMultiple(point.coverageSpreadVsTarget)}
            </span>
          </div>
        )}

        {showProjected && point.projectedRentCoverageRatio !== null && (
          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5 text-[11px]">
            <span className="text-slate-500">Projected Coverage</span>
            <span className="font-mono font-semibold tabular-nums text-[#1B7A78]">
              {formatFinancialMultiple(point.projectedRentCoverageRatio, 2)} (
              {formatFinancialCurrency(point.projectedRevenue)})
            </span>
          </div>
        )}
      </div>

      <div className={`mt-2 border-t border-slate-100 pt-1.5 text-[11px] font-semibold ${statusMeta.toneClass}`}>
        {statusMeta.label}
      </div>
    </div>
  );
}

export default function PortfolioRevenueRentCoverageChart({
  locations,
  equipment,
  totalLocationsCount,
  isFiltered,
  onResetFilters,
  dateRange: controlledDateRange,
  onDateRangeChange,
}: PortfolioRevenueRentCoverageChartProps) {
  const [internalDateRange, setInternalDateRange] = useState<PortfolioDateRange>('12m');
  const [showRevenueLine, setShowRevenueLine] = useState(true);
  const [showCoverageLine, setShowCoverageLine] = useState(true);
  const [showProjectedOverlay, setShowProjectedOverlay] = useState(false);

  const activeDateRange = controlledDateRange ?? internalDateRange;
  const handleDateRangeChange = (next: PortfolioDateRange) => {
    if (onDateRangeChange) {
      onDateRangeChange(next);
    } else {
      setInternalDateRange(next);
    }
  };

  const trend = useMemo(
    () =>
      buildPortfolioRevenueRentCoverageTrend(locations, equipment, {
        dateRange: activeDateRange,
      }),
    [locations, equipment, activeDateRange]
  );

  const coverageDomain = useMemo<[number, number]>(() => {
    const values: number[] = [SBA_RENT_COVERAGE_TARGET];
    for (const pt of trend.series) {
      if (pt.rentCoverageRatio !== null) values.push(pt.rentCoverageRatio);
      if (showProjectedOverlay && pt.projectedRentCoverageRatio !== null) {
        values.push(pt.projectedRentCoverageRatio);
      }
    }
    const maxVal = Math.max(...values, 6);
    const minVal = Math.min(...values, 2);
    const lower = Math.max(0, Math.floor(minVal - 0.8));
    const upper = Math.ceil(maxVal + 0.8);
    return [lower, upper];
  }, [trend.series, showProjectedOverlay]);

  const revenueDomain = useMemo<[number, number]>(() => {
    let maxRev = 0;
    for (const pt of trend.series) {
      if (pt.monthlyRevenue > maxRev) maxRev = pt.monthlyRevenue;
      if (showProjectedOverlay && pt.projectedRevenue > maxRev) {
        maxRev = pt.projectedRevenue;
      }
    }
    if (maxRev <= 0) return [0, 10_000];
    return [0, Math.ceil((maxRev * 1.16) / 1_000) * 1_000];
  }, [trend.series, showProjectedOverlay]);

  const latestStatus = coverageStatusMeta(trend.latestCoverageStatus);
  const transitionSignature = `${activeDateRange}:${locations.length}:${equipment.length}:${trend.averageMonthlyRevenue}:${trend.averageRentCoverageRatio ?? 'na'}`;

  const handleToggleRevenue = () => {
    if (showRevenueLine && !showCoverageLine) return;
    setShowRevenueLine((prev) => !prev);
  };

  const handleToggleCoverage = () => {
    if (showCoverageLine && !showRevenueLine) return;
    setShowCoverageLine((prev) => !prev);
  };

  return (
    <section
      aria-label="Monthly revenue and rent coverage trend"
      data-testid="portfolio-revenue-rent-coverage-chart"
      className="rounded-lg border border-slate-200 bg-white overflow-hidden"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="h-4 w-4 text-[#1B7A78] shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#0A1628]">
              Monthly Revenue &amp; Rent Coverage Trend
            </h3>
            <span className="text-xs text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-500">
              {trend.rangeLabel}
              {isFiltered
                ? ` · ${locations.length} of ${totalLocationsCount} store${totalLocationsCount === 1 ? '' : 's'}`
                : ` · ${locations.length} store${locations.length === 1 ? '' : 's'}`}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Dual-axis monthly gross revenue ($) paired with lease rent coverage multiple (Revenue ÷ Rent) against the 5.0x SBA underwriting floor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PortfolioDateRangePicker
            value={activeDateRange}
            onChange={handleDateRangeChange}
            ariaLabel="Revenue and rent coverage date range"
          />
        </div>
      </div>

      {/* Empty / Zero-Match Filter State */}
      {locations.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <ShieldCheck className="h-7 w-7 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-[#0A1628]">
            {isFiltered
              ? 'No stores match your active portfolio filters'
              : 'Add a store to unlock Monthly Revenue & Rent Coverage tracking'}
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            {isFiltered
              ? 'Reset filters to restore dual-axis monthly revenue and lease rent coverage trends across your portfolio.'
              : 'Once at least one store with monthly lease and equipment data is saved, WashBizHub plots revenue against SBA 5.0x rent coverage automatically.'}
          </p>
          {isFiltered && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#0A1628] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* KPI Summary Strip inside Analytics Card */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50">
            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Latest Rent Coverage</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                {trend.latestRentCoverageRatio !== null ? (
                  <AnimatedCounter
                    value={trend.latestRentCoverageRatio}
                    formatter={(v) => formatFinancialMultiple(v, 2)}
                    easing="easeOutExpo"
                    durationMs={480}
                    staggerDelayMs={0}
                    transitionKey={transitionSignature}
                    morphDigits={true}
                    highlightDelta={true}
                  />
                ) : trend.hasRevenueData ? (
                  'Owned'
                ) : (
                  '—'
                )}
              </div>
              <div className={`mt-0.5 text-[11px] font-medium ${latestStatus.toneClass}`}>
                {latestStatus.label}
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Period Avg Coverage</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#C8A661]">
                {trend.averageRentCoverageRatio !== null ? (
                  <AnimatedCounter
                    value={trend.averageRentCoverageRatio}
                    formatter={(v) => formatFinancialMultiple(v, 2)}
                    easing="easeOutExpo"
                    durationMs={480}
                    staggerDelayMs={45}
                    transitionKey={transitionSignature}
                    morphDigits={true}
                    highlightDelta={true}
                  />
                ) : trend.hasRevenueData ? (
                  'Owned'
                ) : (
                  '—'
                )}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                {trend.monthsMeetingSbaTarget} of {trend.monthCount} mo ≥ 5.0x
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Avg Monthly Revenue</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#1B7A78]">
                <AnimatedCounter
                  value={trend.averageMonthlyRevenue}
                  formatter={(v) => formatFinancialCurrency(v)}
                  easing="easeOutExpo"
                  durationMs={480}
                  staggerDelayMs={90}
                  transitionKey={transitionSignature}
                  morphDigits={true}
                  highlightDelta={true}
                />
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                Period Δ{' '}
                <AnimatedCounter
                  value={trend.revenueGrowthPercent}
                  formatter={formatSignedPercent}
                  easing="easeOutExpo"
                  durationMs={420}
                  staggerDelayMs={105}
                  transitionKey={transitionSignature}
                />
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Avg Rent-to-Revenue</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                <AnimatedCounter
                  value={trend.averageRentToRevenuePercent}
                  formatter={(v) => formatFinancialPercent(v, { decimals: 1 })}
                  easing="easeOutExpo"
                  durationMs={480}
                  staggerDelayMs={135}
                  transitionKey={transitionSignature}
                  morphDigits={true}
                  highlightDelta={true}
                />
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                SBA ceiling ≤ 20.0% · Avg rent{' '}
                <AnimatedCounter
                  value={trend.averageMonthlyRent}
                  formatter={(v) => formatFinancialCurrency(v)}
                  easing="easeOutExpo"
                  durationMs={420}
                  staggerDelayMs={145}
                  transitionKey={transitionSignature}
                />
              </div>
            </div>
          </div>

          {/* Series Controls & Legend Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleRevenue}
                aria-pressed={showRevenueLine}
                data-testid="toggle-series-revenue"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  showRevenueLine
                    ? 'border-[#1B7A78]/40 bg-[#1B7A78]/8 text-[#0A1628]'
                    : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${showRevenueLine ? 'bg-[#1B7A78]' : 'bg-slate-300'}`}
                  aria-hidden="true"
                />
                Monthly Revenue ($)
              </button>

              <button
                type="button"
                onClick={handleToggleCoverage}
                aria-pressed={showCoverageLine}
                data-testid="toggle-series-coverage"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  showCoverageLine
                    ? 'border-[#C8A661]/50 bg-[#C8A661]/10 text-[#0A1628]'
                    : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${showCoverageLine ? 'bg-[#C8A661]' : 'bg-slate-300'}`}
                  aria-hidden="true"
                />
                Rent Coverage (x)
              </button>

              <button
                type="button"
                onClick={() => setShowProjectedOverlay((prev) => !prev)}
                aria-pressed={showProjectedOverlay}
                data-testid="toggle-series-projected-coverage"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  showProjectedOverlay
                    ? 'border-slate-800 bg-[#0A1628] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                Projected Overlay
              </button>
            </div>

            {trend.peakCoverageRatio !== null && trend.troughCoverageRatio !== null && (
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                Range: {formatFinancialMultiple(trend.troughCoverageRatio, 2)} ({trend.troughCoveragePeriod}) –{' '}
                {formatFinancialMultiple(trend.peakCoverageRatio, 2)} ({trend.peakCoveragePeriod})
              </div>
            )}
          </div>

          {/* Dual-Axis Recharts Line Chart */}
          <div className="px-3 pb-4 pt-1 sm:px-5">
            <div className="h-[300px] w-full" data-testid="revenue-rent-coverage-recharts-container">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  key={`revenue-rent-coverage-${activeDateRange}-${locations.length}-${equipment.length}`}
                  data={trend.series}
                  margin={{ top: 14, right: 16, left: 4, bottom: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#CBD5E1' }}
                    minTickGap={16}
                  />
                  <YAxis
                    yAxisId="revenue"
                    orientation="left"
                    domain={revenueDomain}
                    tickFormatter={formatAxisCurrency}
                    tick={{ fill: '#1B7A78', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={58}
                    hide={!showRevenueLine}
                  />
                  <YAxis
                    yAxisId="coverage"
                    orientation="right"
                    domain={coverageDomain}
                    tickFormatter={formatAxisMultiple}
                    tick={{ fill: '#9E7C38', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={46}
                    hide={!showCoverageLine}
                  />
                  <Tooltip
                    content={<RevenueRentCoverageTooltip showProjected={showProjectedOverlay} />}
                    cursor={{ stroke: '#94A3B8', strokeDasharray: '4 4', strokeWidth: 1 }}
                  />
                  {showCoverageLine && trend.hasRentData && (
                    <ReferenceLine
                      yAxisId="coverage"
                      y={SBA_RENT_COVERAGE_TARGET}
                      stroke="#059669"
                      strokeDasharray="5 4"
                      strokeWidth={1.25}
                      label={{
                        value: '5.0x SBA Target',
                        position: 'insideTopRight',
                        fill: '#047857',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    />
                  )}
                  {showRevenueLine && (
                    <Line
                      yAxisId="revenue"
                      type="monotone"
                      dataKey="monthlyRevenue"
                      name="Monthly Revenue"
                      stroke="#1B7A78"
                      strokeWidth={2.5}
                      dot={createAnimatedChartDot({
                        animationKey: `coverage-rev-${activeDateRange}`,
                        r: activeDateRange === 'all' ? 2.5 : 3.25,
                        fill: '#1B7A78',
                        stroke: '#FFFFFF',
                        strokeWidth: 1.5,
                        baseDelayMs: 65,
                      })}
                      activeDot={{ r: 5, fill: '#1B7A78', stroke: '#FFFFFF', strokeWidth: 2 }}
                      animationDuration={420}
                    />
                  )}
                  {showCoverageLine && trend.hasRentData && (
                    <Line
                      yAxisId="coverage"
                      type="monotone"
                      dataKey="rentCoverageRatio"
                      name="Rent Coverage (x)"
                      stroke="#C8A661"
                      strokeWidth={2.5}
                      connectNulls={false}
                      dot={createAnimatedChartDot({
                        animationKey: `coverage-ratio-${activeDateRange}`,
                        r: activeDateRange === 'all' ? 2.5 : 3.25,
                        fill: '#C8A661',
                        stroke: '#FFFFFF',
                        strokeWidth: 1.5,
                        baseDelayMs: 115,
                      })}
                      activeDot={{ r: 5, fill: '#C8A661', stroke: '#0A1628', strokeWidth: 1.5 }}
                      animationDuration={460}
                    />
                  )}
                  {showProjectedOverlay && showRevenueLine && (
                    <Line
                      yAxisId="revenue"
                      type="monotone"
                      dataKey="projectedRevenue"
                      name="Projected Revenue"
                      stroke="#2BB5B2"
                      strokeWidth={1.75}
                      strokeDasharray="5 4"
                      dot={false}
                      activeDot={{ r: 4, fill: '#2BB5B2', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      animationDuration={380}
                    />
                  )}
                  {showProjectedOverlay && showCoverageLine && trend.hasRentData && (
                    <Line
                      yAxisId="coverage"
                      type="monotone"
                      dataKey="projectedRentCoverageRatio"
                      name="Projected Coverage (x)"
                      stroke="#9E7C38"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      connectNulls={false}
                      dot={false}
                      activeDot={{ r: 4, fill: '#9E7C38', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      animationDuration={380}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {!trend.hasRentData && trend.hasRevenueData && (
              <p className="mt-2 text-center text-xs text-emerald-700">
                No monthly lease expense recorded across active stores — portfolio operates as Real Estate Owned (infinite rent coverage).
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
