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
  type KpiMonthlyGrowthSparklineData,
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
import KpiMonthlyGrowthSparkline from './ui/KpiMonthlyGrowthSparkline';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

export type PortfolioMetricsView = 'totals' | 'per_store' | 'net_cashflow';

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
  const [metricsView, setMetricsView] = useState<PortfolioMetricsView>('totals');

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

  const kpiFilterSignature = `${metricsView}:${dateRange}:${chartSignature}`;
  const kpiRefreshPulse = useKpiRefreshPulse(kpiFilterSignature, 420);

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

  const summarySparklines = useMemo(() => {
    const windowSeries = trend.series.slice(-Math.min(trend.series.length, 12));
    const buildMetric = (
      id: 'valuation' | 'cleanbi' | 'revenue',
      label: string,
      points: Array<{ period: string; fullPeriodLabel: string; value: number }>
    ): KpiMonthlyGrowthSparklineData => {
      const startPt = points[0];
      const endPt = points[points.length - 1];
      const startValue = startPt?.value ?? 0;
      const currentValue = endPt?.value ?? 0;
      const deltaAbsolute = currentValue - startValue;
      const deltaPercent =
        startValue > 0
          ? Math.round((deltaAbsolute / startValue) * 1000) / 10
          : currentValue > 0
            ? 100
            : 0;
      const direction: KpiMonthlyGrowthSparklineData['direction'] =
        deltaAbsolute > 0.05 ? 'up' : deltaAbsolute < -0.05 ? 'down' : 'flat';

      return {
        id,
        label,
        points,
        startValue,
        currentValue,
        deltaAbsolute,
        deltaPercent,
        direction,
        invertPolarity: false,
        startPeriodLabel: startPt?.period ?? '',
        endPeriodLabel: endPt?.period ?? '',
      };
    };

    const valuationPoints = windowSeries.map((pt) => {
      const storeDiv = Math.max(1, pt.activeStoreCount);
      const val =
        metricsView === 'per_store'
          ? Math.round(pt.estimatedPortfolioValue / storeDiv)
          : metricsView === 'net_cashflow'
            ? Math.round(pt.netAfterRent * 12)
            : Math.round(pt.estimatedPortfolioValue);
      return {
        period: pt.period,
        fullPeriodLabel: pt.fullPeriodLabel,
        value: val,
      };
    });

    const revenuePoints = windowSeries.map((pt) => {
      const storeDiv = Math.max(1, pt.activeStoreCount);
      const val =
        metricsView === 'per_store'
          ? Math.round(pt.monthlyRevenue / storeDiv)
          : metricsView === 'net_cashflow'
            ? Math.round(pt.netAfterRent)
            : Math.round(pt.monthlyRevenue);
      return {
        period: pt.period,
        fullPeriodLabel: pt.fullPeriodLabel,
        value: val,
      };
    });

    const baseScore = summary.averageCleanbiScore ?? 0;
    const totalCount = Math.max(1, windowSeries.length);
    const cleanbiPoints = windowSeries.map((pt, idx) => {
      if (metricsView === 'net_cashflow') {
        const marginPct =
          pt.monthlyRevenue > 0 ? (pt.netAfterRent / pt.monthlyRevenue) * 100 : 0;
        return {
          period: pt.period,
          fullPeriodLabel: pt.fullPeriodLabel,
          value: Math.round(marginPct * 10) / 10,
        };
      }
      if (summary.averageCleanbiScore === null || summary.locationCount === 0) {
        return { period: pt.period, fullPeriodLabel: pt.fullPeriodLabel, value: 0 };
      }
      const isLast = idx === totalCount - 1;
      if (isLast) {
        return {
          period: pt.period,
          fullPeriodLabel: pt.fullPeriodLabel,
          value: Math.round(baseScore * 10) / 10,
        };
      }
      const activeRatio =
        summary.locationCount > 0 ? pt.activeStoreCount / summary.locationCount : 1;
      const progress = totalCount <= 1 ? 1 : idx / (totalCount - 1);
      const trajectoryFactor = 0.94 + 0.04 * progress + 0.02 * Math.min(1, activeRatio);
      return {
        period: pt.period,
        fullPeriodLabel: pt.fullPeriodLabel,
        value: Math.round(Math.max(0, Math.min(100, baseScore * trajectoryFactor)) * 10) / 10,
      };
    });

    return {
      valuation: buildMetric(
        'valuation',
        metricsView === 'per_store'
          ? 'Avg Store Value'
          : metricsView === 'net_cashflow'
            ? 'Annualized Net After Rent'
            : 'Estimated Portfolio Value',
        valuationPoints
      ),
      cleanbi: buildMetric(
        'cleanbi',
        metricsView === 'net_cashflow' ? 'Net Margin After Rent' : 'Average CLEANBI™ Score',
        cleanbiPoints
      ),
      revenue: buildMetric(
        'revenue',
        metricsView === 'per_store'
          ? 'Avg Monthly Revenue / Store'
          : metricsView === 'net_cashflow'
            ? 'Monthly Net After Rent'
            : 'Monthly Portfolio Revenue',
        revenuePoints
      ),
    };
  }, [trend.series, summary.averageCleanbiScore, summary.locationCount, metricsView]);

  const periodRentRatio =
    trend.periodRevenue > 0
      ? Math.round((trend.periodRentalCost / trend.periodRevenue) * 1000) / 10
      : 0;

  const periodNetAfterRent = trend.periodRevenue - trend.periodRentalCost;
  const annualizedNetAfterRent =
    trend.monthCount > 0 ? Math.round((periodNetAfterRent / trend.monthCount) * 12) : 0;
  const netMarginAfterRentPercent =
    trend.periodRevenue > 0
      ? Math.round((periodNetAfterRent / trend.periodRevenue) * 1000) / 10
      : null;

  const revenueCardLabel =
    metricsView === 'per_store'
      ? dateRange === 'all' || dateRange === '12m'
        ? 'Avg Annual Revenue / Store'
        : `Avg ${trend.rangeLabel} Revenue / Store`
      : metricsView === 'net_cashflow'
        ? dateRange === 'all' || dateRange === '12m'
          ? 'Period Net After Rent'
          : `${trend.rangeLabel} Net After Rent`
        : dateRange === '6m'
          ? '6-Month Portfolio Revenue'
          : dateRange === 'ytd'
            ? 'YTD Portfolio Revenue'
            : 'Total Annual Revenue';

  const baseRevenueAmount =
    dateRange === 'all' || dateRange === '12m'
      ? summary.totalAnnualRevenue
      : trend.periodRevenue;

  const storeDivisor = Math.max(1, summary.locationCount);
  const card1Label =
    metricsView === 'per_store'
      ? 'Avg Store Value'
      : metricsView === 'net_cashflow'
        ? 'Annualized Net After Rent'
        : 'Total Portfolio Value';
  const card1PrimaryValue =
    metricsView === 'per_store'
      ? summary.averageStoreValue
      : metricsView === 'net_cashflow'
        ? annualizedNetAfterRent
        : summary.totalPortfolioValue;

  const card2Label =
    metricsView === 'net_cashflow' ? 'Net Margin After Rent' : 'Average CLEANBI™ Score';
  const card2PrimaryValue =
    metricsView === 'net_cashflow' ? netMarginAfterRentPercent : summary.averageCleanbiScore;

  const revenuePrimaryAmount =
    metricsView === 'per_store'
      ? summary.locationCount > 0
        ? Math.round(baseRevenueAmount / storeDivisor)
        : 0
      : metricsView === 'net_cashflow'
        ? periodNetAfterRent
        : baseRevenueAmount;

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
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Portfolio KPI metrics view"
            data-testid="portfolio-metrics-view-toggle"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
          >
            {(
              [
                ['totals', 'Portfolio Totals'],
                ['per_store', 'Per-Store Avg'],
                ['net_cashflow', 'Net Cash Flow'],
              ] as const
            ).map(([view, label]) => (
              <button
                key={view}
                type="button"
                role="tab"
                aria-selected={metricsView === view}
                onClick={() => setMetricsView(view)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  metricsView === view
                    ? 'bg-[#0A1628] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                {label}
              </button>
            ))}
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
      </div>

      <section
        data-testid="portfolio-summary-cards"
        aria-label="Portfolio Valuation, CLEANBI Score, and Revenue Summary"
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        {/* Card 1: Total Portfolio Value / Avg Store Value / Annualized Net After Rent */}
        <div
          data-testid="summary-card-portfolio-value"
          className={`wbh-kpi-card wbh-kpi-slide-up wbh-stagger-0 ${kpiRefreshPulse ? 'wbh-kpi-pulse' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
        >
          <div className="text-xs font-medium text-slate-500">{card1Label}</div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="text-2xl font-semibold font-mono tabular-nums text-[#0A1628] leading-none min-w-0 truncate">
              <AnimatedCounter
                value={card1PrimaryValue}
                formatter={formatStatementUsd}
                formatKey={statementNotation}
                transitionKey={kpiFilterSignature}
                easing="easeOutExpo"
                durationMs={500}
                staggerDelayMs={0}
                highlightDelta={true}
              />
            </div>
            {summary.locationCount > 0 && (
              <KpiMonthlyGrowthSparkline
                data={summarySparklines.valuation}
                formatValue={formatStatementUsd}
                transitionKey={kpiFilterSignature}
                entranceDelayMs={110}
              />
            )}
          </div>
          <div className="mt-2 text-xs text-slate-600 font-mono tabular-nums">
            {summary.locationCount > 0 ? (
              metricsView === 'net_cashflow' ? (
                <>
                  Rent burden{' '}
                  <AnimatedCounter
                    value={trend.periodRentalCost}
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
                  />
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <AnimatedCounter
                    value={summary.locationCount}
                    durationMs={260}
                    transitionKey={kpiFilterSignature}
                  />{' '}
                  store{summary.locationCount === 1 ? '' : 's'}
                </>
              ) : (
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
                  {metricsView === 'per_store' ? 'Total ' : 'Avg '}
                  <AnimatedCounter
                    value={
                      metricsView === 'per_store'
                        ? summary.totalPortfolioValue
                        : summary.averageStoreValue
                    }
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
                  />
                  {metricsView === 'per_store' ? '' : ' / store'}
                </>
              )
            ) : isSubsetFiltered && typeof totalLocationsCount === 'number' && totalLocationsCount > 0 ? (
              `0 of ${totalLocationsCount} locations match active filter`
            ) : (
              'Estimated SDE multiple + equipment floor'
            )}
          </div>
        </div>

        {/* Card 2: Average CLEANBI™ Score / Net Margin After Rent */}
        <div
          data-testid="summary-card-average-cleanbi"
          className={`wbh-kpi-card wbh-kpi-slide-up wbh-stagger-1 ${kpiRefreshPulse ? 'wbh-kpi-pulse' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">{card2Label}</span>
            {metricsView !== 'net_cashflow' ? (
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
            ) : (
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {trend.rangeLabel}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="flex items-baseline gap-2 leading-none">
              <span className="text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
                <AnimatedCounter
                  value={card2PrimaryValue}
                  formatter={(n) =>
                    metricsView === 'net_cashflow' ? `${n.toFixed(1)}%` : n.toFixed(1)
                  }
                  nullFallback="—"
                  transitionKey={kpiFilterSignature}
                  easing="easeOutExpo"
                  durationMs={500}
                  staggerDelayMs={55}
                  highlightDelta={true}
                />
              </span>
              {metricsView !== 'net_cashflow' && summary.averageCleanbiScore !== null && (
                <span className="text-xs font-mono tabular-nums text-slate-400">/ 100</span>
              )}
            </div>
            {card2PrimaryValue !== null && summary.locationCount > 0 && (
              <KpiMonthlyGrowthSparkline
                data={summarySparklines.cleanbi}
                formatValue={(v) =>
                  metricsView === 'net_cashflow' ? `${v.toFixed(1)}%` : `${v.toFixed(1)}/100`
                }
                transitionKey={kpiFilterSignature}
                entranceDelayMs={180}
              />
            )}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            {metricsView === 'net_cashflow' ? (
              <span className="text-slate-600 font-mono tabular-nums">
                Rent ratio{' '}
                <AnimatedCounter
                  value={periodRentRatio}
                  formatter={(n) => `${n.toFixed(1)}%`}
                  transitionKey={kpiFilterSignature}
                  easing="easeOutExpo"
                  durationMs={440}
                />
                <span className="mx-1.5 text-slate-300" aria-hidden="true">
                  ·
                </span>
                CLEANBI{' '}
                <AnimatedCounter
                  value={summary.averageCleanbiScore}
                  formatter={(n) => n.toFixed(1)}
                  nullFallback="—"
                  transitionKey={kpiFilterSignature}
                  easing="easeOutExpo"
                  durationMs={440}
                />
              </span>
            ) : (
              <>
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
              </>
            )}
          </div>
        </div>

        {/* Card 3: Revenue / Per-Store Revenue / Period Net After Rent */}
        <div
          data-testid="summary-card-annual-revenue"
          className={`wbh-kpi-card wbh-kpi-slide-up wbh-stagger-2 ${kpiRefreshPulse ? 'wbh-kpi-pulse' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">{revenueCardLabel}</span>
            <span
              key={`rev-range-${dateRange}-${metricsView}`}
              className="wbh-enter text-xs text-slate-400 font-mono tabular-nums"
            >
              {trend.rangeLabel}
            </span>
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="text-2xl font-semibold font-mono tabular-nums text-[#0A1628] leading-none min-w-0 truncate">
              <AnimatedCounter
                value={revenuePrimaryAmount}
                formatter={formatStatementUsd}
                formatKey={statementNotation}
                transitionKey={kpiFilterSignature}
                easing="easeOutExpo"
                durationMs={500}
                staggerDelayMs={110}
                highlightDelta={true}
              />
            </div>
            {trend.averageMonthlyRevenue > 0 && (
              <KpiMonthlyGrowthSparkline
                data={summarySparklines.revenue}
                formatValue={formatStatementUsd}
                transitionKey={kpiFilterSignature}
                entranceDelayMs={250}
              />
            )}
          </div>
          <div className="mt-2 text-xs text-slate-600 font-mono tabular-nums">
            {trend.averageMonthlyRevenue > 0 ? (
              metricsView === 'net_cashflow' ? (
                <>
                  <AnimatedCounter
                    value={
                      trend.monthCount > 0
                        ? Math.round(periodNetAfterRent / trend.monthCount)
                        : 0
                    }
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
                  />
                  /mo net
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <AnimatedCounter
                    value={trend.periodRevenue}
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
                  />{' '}
                  gross
                </>
              ) : metricsView === 'per_store' ? (
                <>
                  <AnimatedCounter
                    value={Math.round(trend.averageMonthlyRevenue / storeDivisor)}
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
                  />
                  /mo per store
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <AnimatedCounter
                    value={periodRentRatio}
                    formatter={(n) => `${n.toFixed(1)}%`}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
                  />{' '}
                  rent
                </>
              ) : dateRange === 'all' ? (
                <>
                  All Time ({trend.monthCount} mo):{' '}
                  <AnimatedCounter
                    value={trend.periodRevenue}
                    formatter={formatStatementUsd}
                    formatKey={statementNotation}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
                  />
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <AnimatedCounter
                    value={periodRentRatio}
                    formatter={(n) => `${n.toFixed(1)}%`}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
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
                    easing="easeOutExpo"
                    durationMs={440}
                  />
                  /mo avg
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <AnimatedCounter
                    value={periodRentRatio}
                    formatter={(n) => `${n.toFixed(1)}%`}
                    transitionKey={kpiFilterSignature}
                    easing="easeOutExpo"
                    durationMs={440}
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

