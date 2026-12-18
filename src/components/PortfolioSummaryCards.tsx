import { useCallback, useId, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Landmark,
  Minus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useActiveDeal } from '../context/ActiveDealContext';
import {
  buildPortfolioHistoricalTrend,
  formatPortfolioTooltipCurrency,
  type PortfolioCleanbiGrade,
  type PortfolioDateRange,
  type PortfolioMonthlyTrendPoint,
} from '../engines/portfolio-analytics';

import { buildPortfolioChartSignature } from '../engines/portfolio-dashboard-metrics';
import CleanbiScoreInfoTooltip from './CleanbiScoreInfoTooltip';
import AnimatedCounter, {
  formatFinancialCurrency,
  formatFinancialPercent,
  useKpiRefreshPulse,
  type FinancialCounterNotation,
} from './ui/AnimatedCounter';
import { createAnimatedChartDot } from './ui/AnimatedChartDot';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

export interface PortfolioSummaryCardsProps {
  locations?: LocationRecord[];
  equipment?: EquipmentRecord[];
  totalLocationsCount?: number;
  isFiltered?: boolean;
  dateRange?: PortfolioDateRange;
  onOpenCleanbiProspector?: () => void;
}

function formatAxisUsd(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (Math.abs(value) >= 1_000) {
    const k = value / 1_000;
    return `$${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `$${Math.round(value)}`;
}

function formatSignedPercent(value: number): string {
  return formatFinancialPercent(value, { signed: true, decimals: 1 });
}

function cleanbiGradeDescriptor(grade: PortfolioCleanbiGrade | null): {
  label: string;
  toneClass: string;
} {
  if (grade === 'A') {
    return { label: 'Grade A — Prime', toneClass: 'text-emerald-700' };
  }
  if (grade === 'B') {
    return { label: 'Grade B — Strong', toneClass: 'text-[#1D8F8C]' };
  }
  if (grade === 'C') {
    return { label: 'Grade C — Moderate', toneClass: 'text-amber-700' };
  }
  if (grade === 'Needs Work') {
    return { label: 'Needs Work — Turnaround', toneClass: 'text-amber-700' };
  }
  return { label: 'Add a location to score', toneClass: 'text-slate-500' };
}

interface PortfolioValueTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PortfolioMonthlyTrendPoint; value?: number | string }>;
}

function PortfolioValueTooltip({ active, payload }: PortfolioValueTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  const mom = pt.portfolioValueMomPercent;
  const isPositive = mom !== null && mom > 0;
  const isNegative = mom !== null && mom < 0;

  return (
    <div
      data-testid="portfolio-value-tooltip"
      className="bg-white border border-slate-200 rounded-lg shadow-md px-3.5 py-3 text-xs text-[#0A1628] min-w-[232px]"
    >
      <div className="flex items-center justify-between gap-4 pb-2 mb-2 border-b border-slate-100">
        <span className="font-semibold text-[#0A1628]">{pt.fullPeriodLabel}</span>
        <span className="text-slate-500 font-mono tabular-nums">
          {pt.activeStoreCount} active store{pt.activeStoreCount === 1 ? '' : 's'}
        </span>
      </div>

      <div className="pb-2 mb-2 border-b border-slate-100 space-y-1">
        <div className="flex items-baseline justify-between gap-4">
          <span className="font-semibold text-[#0A1628]">Est. Portfolio Value</span>
          <span className="text-sm font-mono tabular-nums font-bold text-[#9A742B]">
            {formatPortfolioTooltipCurrency(pt.estimatedPortfolioValue)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">MoM Valuation Change</span>
          {mom === null ? (
            <span className="inline-flex items-center gap-1 text-slate-500 font-mono tabular-nums">
              <Minus className="w-3 h-3" aria-hidden="true" />
              <span>Baseline</span>
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-semibold ${
                isPositive
                  ? 'text-emerald-700'
                  : isNegative
                    ? 'text-red-700'
                    : 'text-slate-600'
              }`}
            >
              {isPositive ? (
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              ) : isNegative ? (
                <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Minus className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{formatSignedPercent(mom)} MoM</span>
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Monthly Revenue</span>
          <span className="font-mono tabular-nums font-medium text-[#0A1628]">
            {formatPortfolioTooltipCurrency(pt.monthlyRevenue)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Net After Rent</span>
          <span
            className={`font-mono tabular-nums font-medium ${
              pt.netAfterRent >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatPortfolioTooltipCurrency(pt.netAfterRent)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function PortfolioSummaryCards({
  locations,
  equipment,
  totalLocationsCount,
  isFiltered = false,
  dateRange = 'all',
  onOpenCleanbiProspector,
}: PortfolioSummaryCardsProps) {
  const { portfolioLocations, portfolioEquipment, syncedLocation } = useActiveDeal();
  const gradientId = useId().replace(/:/g, '');
  const [statementNotation, setStatementNotation] = useState<FinancialCounterNotation>('full');

  const formatStatementUsd = useCallback(
    (value: number) =>
      formatFinancialCurrency(value, {
        notation: statementNotation,
        accountingNegative: true,
      }),
    [statementNotation]
  );

  const formatSignedStatementUsd = useCallback(
    (value: number) =>
      formatFinancialCurrency(value, {
        notation: statementNotation,
        signed: true,
      }),
    [statementNotation]
  );

  const activeLocations = locations ?? portfolioLocations;
  const activeEquipment = equipment ?? portfolioEquipment;
  const isSubsetFiltered =
    isFiltered ||
    (typeof totalLocationsCount === 'number' && totalLocationsCount > activeLocations.length);

  const chartSignature = useMemo(
    () => buildPortfolioChartSignature(activeLocations, activeEquipment),
    [activeLocations, activeEquipment]
  );

  const kpiFilterSignature = `${dateRange}:${chartSignature}`;
  const kpiRefreshPulse = useKpiRefreshPulse(kpiFilterSignature);

  const trend = useMemo(
    () =>
      buildPortfolioHistoricalTrend(activeLocations, activeEquipment, {
        syncedAddress: syncedLocation?.address ?? null,
        syncedCleanbiScore: syncedLocation?.score ?? null,
        dateRange,
      }),
    [activeLocations, activeEquipment, syncedLocation, dateRange]
  );

  const { summary } = trend;
  const gradeMeta = cleanbiGradeDescriptor(summary.averageCleanbiGrade);

  const periodRentRatio =
    trend.periodRevenue > 0
      ? Math.round((trend.periodRentalCost / trend.periodRevenue) * 1000) / 10
      : 0;

  const revenueCardLabel =
    dateRange === '6m'
      ? '6-Month Portfolio Revenue'
      : dateRange === 'ytd'
        ? 'YTD Portfolio Revenue'
        : 'Total Annual Revenue';

  const revenuePrimaryAmount =
    dateRange === 'all' || dateRange === '12m'
      ? summary.totalAnnualRevenue
      : trend.periodRevenue;

  const valueYAxisDomain = useMemo<[number, number]>(() => {
    const values = trend.series
      .map((pt) => pt.estimatedPortfolioValue)
      .filter((v) => Number.isFinite(v) && v > 0);
    if (values.length === 0) return [0, 100_000];
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = Math.max(maxVal - minVal, maxVal * 0.08, 10_000);
    const padding = span * 0.25;
    const step = maxVal >= 500_000 ? 25_000 : maxVal >= 100_000 ? 10_000 : 5_000;
    const lower = Math.max(0, Math.floor((minVal - padding) / step) * step);
    const upper = Math.ceil((maxVal + padding) / step) * step;
    return [lower, Math.max(upper, lower + step)];
  }, [trend.series]);

  const valueDeltaPositive = trend.periodValueChangeDollars > 0;
  const valueDeltaNegative = trend.periodValueChangeDollars < 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">
          Portfolio Financial Statement Summary
          <span className="mx-1.5 text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-600">{trend.rangeLabel}</span>
        </div>
        <div
          role="group"
          aria-label="Financial statement number format"
          data-testid="statement-notation-toggle"
          className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
        >
          {(
            [
              ['full', 'Exact $'],
              ['compact', 'Compact'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setStatementNotation(mode)}
              aria-pressed={statementNotation === mode}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statementNotation === mode
                  ? 'bg-[#0A1628] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section
        data-testid="portfolio-summary-cards"
        aria-label="Portfolio Valuation, CLEANBI Score, and Revenue Summary"
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        {/* Card 1: Total Portfolio Value */}
        <div
          data-testid="summary-card-portfolio-value"
          className={`wbh-kpi-card wbh-stagger-0 ${kpiRefreshPulse ? 'wbh-kpi-pulse' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
        >
          <div className="text-xs font-medium text-slate-500">Total Portfolio Value</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
            <AnimatedCounter
              value={summary.totalPortfolioValue}
              formatter={formatStatementUsd}
              formatKey={statementNotation}
              transitionKey={kpiFilterSignature}
              highlightDelta={true}
            />
          </div>
          <div className="mt-2 text-xs text-slate-600 font-mono tabular-nums">
            {summary.locationCount > 0 ? (
              <>
                <AnimatedCounter
                  value={summary.locationCount}
                  durationMs={260}
                  transitionKey={kpiFilterSignature}
                />
                {isSubsetFiltered && typeof totalLocationsCount === 'number'
                  ? ` of ${totalLocationsCount}`
                  : ''}{' '}
                location{summary.locationCount === 1 ? '' : 's'}
                <span className="mx-1.5 text-slate-300" aria-hidden="true">
                  ·
                </span>
                Avg{' '}
                <AnimatedCounter
                  value={summary.averageStoreValue}
                  formatter={formatStatementUsd}
                  formatKey={statementNotation}
                  transitionKey={kpiFilterSignature}
                />{' '}
                / store
              </>
            ) : isSubsetFiltered && typeof totalLocationsCount === 'number' && totalLocationsCount > 0 ? (
              `0 of ${totalLocationsCount} locations match active filter`
            ) : (
              'Estimated SDE multiple + equipment floor'
            )}
          </div>
        </div>

        {/* Card 2: Average CLEANBI™ Score */}
        <div
          data-testid="summary-card-average-cleanbi"
          className={`wbh-kpi-card wbh-stagger-1 ${kpiRefreshPulse ? 'wbh-kpi-pulse' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Average CLEANBI™ Score</span>
            <CleanbiScoreInfoTooltip
              variant="portfolio_average"
              score={summary.averageCleanbiScore}
              portfolioContext={{
                locationCount: summary.locationCount,
                activeLocationCount: summary.activeLocationCount,
                syncedAddress: syncedLocation?.address ?? null,
              }}
              onOpenCleanbiProspector={onOpenCleanbiProspector}
              testId="average-cleanbi-info-trigger"
            />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
              <AnimatedCounter
                value={summary.averageCleanbiScore}
                formatter={(n) => n.toFixed(1)}
                nullFallback="—"
                transitionKey={kpiFilterSignature}
                highlightDelta={true}
              />
            </span>
            {summary.averageCleanbiScore !== null && (
              <span className="text-xs font-mono tabular-nums text-slate-400">/ 100</span>
            )}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            <span className={`font-semibold ${gradeMeta.toneClass}`}>{gradeMeta.label}</span>
            {summary.locationCount > 0 && (
              <>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-600 font-mono tabular-nums">
                  <AnimatedCounter
                    value={summary.activeLocationCount}
                    durationMs={260}
                    transitionKey={kpiFilterSignature}
                  />
                  /
                  <AnimatedCounter
                    value={summary.locationCount}
                    durationMs={260}
                    transitionKey={kpiFilterSignature}
                  />{' '}
                  active
                </span>
              </>
            )}
          </div>
        </div>

        {/* Card 3: Revenue (Synced with Portfolio Analytics Date Range Filter) */}
        <div
          data-testid="summary-card-annual-revenue"
          className={`wbh-kpi-card wbh-stagger-2 ${kpiRefreshPulse ? 'wbh-kpi-pulse' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">{revenueCardLabel}</span>
            <span
              key={`rev-range-${dateRange}`}
              className="wbh-enter text-xs text-slate-400 font-mono tabular-nums"
            >
              {trend.rangeLabel}
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
            <AnimatedCounter
              value={revenuePrimaryAmount}
              formatter={formatStatementUsd}
              formatKey={statementNotation}
              transitionKey={kpiFilterSignature}
              highlightDelta={true}
            />
          </div>
          <div className="mt-2 text-xs text-slate-600 font-mono tabular-nums">
            {trend.averageMonthlyRevenue > 0 ? (
              dateRange === 'all' ? (
                <>
                  All Time ({trend.monthCount} mo):{' '}
                  <AnimatedCounter
                    value={trend.periodRevenue}
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                  />
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <AnimatedCounter
                    value={periodRentRatio}
                    formatter={(n) => `${n.toFixed(1)}%`}
                    transitionKey={kpiFilterSignature}
                  />{' '}
                  rent
                </>
              ) : (
                <>
                  <AnimatedCounter
                    value={trend.averageMonthlyRevenue}
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                  />
                  /mo avg
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <AnimatedCounter
                    value={periodRentRatio}
                    formatter={(n) => `${n.toFixed(1)}%`}
                    transitionKey={kpiFilterSignature}
                  />{' '}
                  rent ratio
                </>
              )
            ) : (
              'Annualized across saved portfolio locations'
            )}
          </div>
        </div>
      </section>

      {/* Estimated Portfolio Value Over Selected Date Range (Recharts) */}
      <section
        data-testid="portfolio-value-trend-chart"
        aria-label="Estimated Portfolio Value Over Selected Date Range"
        className="border border-slate-200 rounded-lg bg-white overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#9A742B]">
              <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Portfolio Valuation Trajectory</span>
            </div>
            <h3 className="text-base font-semibold text-[#0A1628] mt-0.5">
              Estimated Portfolio Value
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {trend.rangeLabel} ({trend.monthCount} mo) enterprise value across{' '}
              <span className="font-mono tabular-nums font-medium text-[#0A1628]">
                <AnimatedCounter
                  value={summary.locationCount}
                  durationMs={260}
                  transitionKey={kpiFilterSignature}
                />
              </span>
              {isSubsetFiltered && typeof totalLocationsCount === 'number'
                ? ` of ${totalLocationsCount} filtered`
                : ''}{' '}
              location{summary.locationCount === 1 ? '' : 's'} (SDE multiple + equipment floor).
            </p>
          </div>

          {summary.locationCount > 0 && (
            <div className="flex flex-wrap items-center gap-4 sm:text-right">
              <div>
                <div className="text-[11px] text-slate-500">Current Estimate</div>
                <div
                  data-testid="portfolio-value-current"
                  className="text-base font-semibold font-mono tabular-nums text-[#0A1628]"
                >
                  <AnimatedCounter
                    value={trend.periodEndPortfolioValue}
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                  />
                </div>
              </div>
              <div className="pl-4 border-l border-slate-200">
                <div className="text-[11px] text-slate-500">{trend.rangeLabel} Change</div>
                <div
                  data-testid="portfolio-value-period-delta"
                  className={`inline-flex items-center gap-1 text-sm font-semibold font-mono tabular-nums ${
                    valueDeltaPositive
                      ? 'text-emerald-700'
                      : valueDeltaNegative
                        ? 'text-red-700'
                        : 'text-slate-600'
                  }`}
                >
                  {valueDeltaPositive ? (
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : valueDeltaNegative ? (
                    <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Minus className="w-3 h-3" aria-hidden="true" />
                  )}
                  <AnimatedCounter
                    value={trend.periodValueChangeDollars}
                    formatter={formatSignedStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                  />
                  {trend.periodValueChangePercent !== null && (
                    <span className="text-xs">
                      (
                      <AnimatedCounter
                        value={trend.periodValueChangePercent}
                        formatter={formatSignedPercent}
                        transitionKey={kpiFilterSignature}
                      />
                      )
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {summary.locationCount === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {isSubsetFiltered && typeof totalLocationsCount === 'number' && totalLocationsCount > 0
              ? 'No saved locations match the active filter to plot Estimated Portfolio Value.'
              : 'Add or import store locations to plot Estimated Portfolio Value over time.'}
          </div>
        ) : (
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                  <span className="w-4 h-0.5 bg-[#C8A661] inline-block" />
                  <span>Estimated Portfolio Value</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <span className="w-4 h-0 border-t-2 border-dashed border-slate-400 inline-block" />
                  <span>
                    Period Avg (
                    <AnimatedCounter
                      value={trend.averagePortfolioValue}
                      formatter={formatStatementUsd}
                      formatKey={statementNotation}
                      transitionKey={kpiFilterSignature}
                    />
                    )
                  </span>
                </span>
              </div>
              {trend.peakPortfolioValuePeriod && (
                <span className="font-mono tabular-nums text-slate-500">
                  Peak: {trend.peakPortfolioValuePeriod} (
                  <AnimatedCounter
                    value={trend.peakPortfolioValue}
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                  />
                  )
                </span>
              )}
            </div>

            <div className="h-[240px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart
                  key={`portfolio-value-${dateRange}-${chartSignature}`}
                  data={trend.series}
                  margin={{ top: 12, right: 20, left: 8, bottom: 6 }}
                >
                  <defs>
                    <linearGradient id={`portfolioValueFill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#C8A661" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#C8A661" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                    interval={dateRange === 'all' ? 2 : 0}
                  />
                  <YAxis
                    domain={valueYAxisDomain}
                    tickFormatter={(v) => formatAxisUsd(Number(v))}
                    tick={{
                      fontSize: 11,
                      fill: '#0A1628',
                      fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                    }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    isAnimationActive={true}
                    animationDuration={200}
                    formatter={(value, name) => [
                      formatPortfolioTooltipCurrency(value),
                      String(name ?? ''),
                    ]}
                    content={<PortfolioValueTooltip />}
                    cursor={{ stroke: '#94A3B8', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />
                  {trend.averagePortfolioValue > 0 && (
                    <ReferenceLine
                      y={trend.averagePortfolioValue}
                      stroke="#94A3B8"
                      strokeDasharray="4 4"
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="estimatedPortfolioValue"
                    name="Estimated Portfolio Value"
                    stroke="#B8903D"
                    strokeWidth={2.5}
                    fill={`url(#portfolioValueFill-${gradientId})`}
                    dot={createAnimatedChartDot({
                      animationKey: `portfolio-value-${dateRange}`,
                      r: dateRange === 'all' ? 2.5 : 3.5,
                      fill: '#FFFFFF',
                      stroke: '#B8903D',
                      strokeWidth: 2,
                      baseDelayMs: 75,
                    })}
                    activeDot={{
                      r: 5.5,
                      fill: '#0A1628',
                      stroke: '#C8A661',
                      strokeWidth: 2,
                    }}
                    isAnimationActive={true}
                    animationBegin={0}
                    animationDuration={550}
                    animationEasing="ease-out"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

