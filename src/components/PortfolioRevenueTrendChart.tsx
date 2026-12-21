import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  TrendingUp,
} from 'lucide-react';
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
import { useActiveDeal } from '../context/ActiveDealContext';
import {
  buildPortfolioHistoricalTrend,
  formatPortfolioTooltipCurrency,
  formatSignedPortfolioCurrency,
  type PortfolioDateRange,
  type PortfolioMonthlyTrendPoint,
  type PortfolioProjectedTrendPoint,
} from '../engines/portfolio-analytics';
import { buildPortfolioChartSignature } from '../engines/portfolio-dashboard-metrics';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import PortfolioDateRangePicker from './PortfolioDateRangePicker';
import { createAnimatedChartDot } from './ui/AnimatedChartDot';
import AnimatedCounter from './ui/AnimatedCounter';

type TrendMetricView = 'revenue' | 'rent';
type TrendSeriesMode = 'historical' | 'projected';

export interface PortfolioRevenueTrendChartProps {
  locations?: LocationRecord[];
  equipment?: EquipmentRecord[];
  totalLocationsCount?: number;
  isFiltered?: boolean;
  onResetFilters?: () => void;
  dateRange?: PortfolioDateRange;
  onDateRangeChange?: (range: PortfolioDateRange) => void;
}

function formatUsd(value: number): string {
  return formatPortfolioTooltipCurrency(value);
}

function formatAxisUsd(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    const k = value / 1_000;
    return `$${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `$${Math.round(value)}`;
}

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

function MomGrowthIndicator({
  percent,
  invertPolarity = false,
}: {
  percent: number | null;
  invertPolarity?: boolean;
}) {
  if (percent === null) {
    return (
      <span className="inline-flex items-center gap-1 text-slate-500 font-mono tabular-nums">
        <Minus className="w-3 h-3" aria-hidden="true" />
        <span>Baseline</span>
      </span>
    );
  }

  const isPositive = percent > 0;
  const isNegative = percent < 0;
  const toneClass =
    percent === 0
      ? 'text-slate-600'
      : invertPolarity
        ? isPositive
          ? 'text-amber-700'
          : 'text-emerald-700'
        : isPositive
          ? 'text-emerald-700'
          : 'text-red-700';

  return (
    <span className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-semibold ${toneClass}`}>
      {isPositive ? (
        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
      ) : isNegative ? (
        <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
      ) : (
        <Minus className="w-3 h-3" aria-hidden="true" />
      )}
      <span>{formatSignedPercent(percent)} MoM</span>
    </span>
  );
}

interface HistoricalTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PortfolioMonthlyTrendPoint; value?: number | string; name?: string }>;
  metricView: TrendMetricView;
  currencyFormatter?: (value: number | string | ReadonlyArray<number | string> | null | undefined) => string;
}

function HistoricalTrendTooltip({
  active,
  payload,
  metricView,
  currencyFormatter = formatPortfolioTooltipCurrency,
}: HistoricalTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  const isRevenue = metricView === 'revenue';

  return (
    <div
      data-testid="portfolio-trend-tooltip"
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
          <span className={isRevenue ? 'font-semibold text-[#0A1628]' : 'text-slate-600'}>
            Monthly Revenue
          </span>
          <span className="text-sm font-mono tabular-nums font-bold text-[#0A1628]">
            {currencyFormatter(pt.monthlyRevenue)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">MoM Revenue Growth</span>
          <MomGrowthIndicator percent={pt.revenueMomPercent} />
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className={!isRevenue ? 'font-semibold text-[#9A742B]' : 'text-slate-600'}>
            Rental Cost
          </span>
          <span className="font-mono tabular-nums font-semibold text-[#9A742B]">
            {currencyFormatter(pt.monthlyRent)}
          </span>
        </div>
        {!isRevenue && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">MoM Rent Change</span>
            <MomGrowthIndicator percent={pt.rentMomPercent} invertPolarity />
          </div>
        )}
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
          <span className="text-slate-500">Net After Rent</span>
          <span
            className={`font-mono tabular-nums font-medium ${
              pt.netAfterRent >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {currencyFormatter(pt.netAfterRent)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Rent-to-Revenue</span>
          <span className="font-mono tabular-nums text-slate-700">
            {pt.monthlyRevenue > 0 ? `${pt.rentToRevenuePercent.toFixed(1)}%` : '—'}
          </span>
        </div>
      </div>
    </div>
  );
}

interface ProjectedTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PortfolioProjectedTrendPoint; value?: number | string; name?: string }>;
  metricView: TrendMetricView;
  currencyFormatter?: (value: number | string | ReadonlyArray<number | string> | null | undefined) => string;
}

function ProjectedTrendTooltip({
  active,
  payload,
  metricView,
  currencyFormatter = formatPortfolioTooltipCurrency,
}: ProjectedTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  const isRevenue = metricView === 'revenue';

  return (
    <div
      data-testid="portfolio-projected-tooltip"
      className="bg-white border border-slate-200 rounded-lg shadow-md px-3.5 py-3 text-xs text-[#0A1628] min-w-[248px]"
    >
      <div className="flex items-center justify-between gap-4 pb-2 mb-2 border-b border-slate-100">
        <span className="font-semibold text-[#0A1628]">{pt.fullPeriodLabel}</span>
        <span className="text-emerald-700 font-mono tabular-nums font-semibold">
          {formatSignedPercent(pt.revenueUpsidePercent)} vs base
        </span>
      </div>

      {isRevenue ? (
        <div className="pb-2 mb-2 border-b border-slate-100 space-y-1">
          <div className="flex items-baseline justify-between gap-4">
            <span className="font-semibold text-[#0A1628]">Projected Revenue</span>
            <span className="text-sm font-mono tabular-nums font-bold text-[#0A1628]">
              {currencyFormatter(pt.projectedRevenue)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Baseline Run-Rate</span>
            <span className="font-mono tabular-nums text-slate-600">
              {currencyFormatter(pt.baselineRevenue)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Projected Monthly Upside</span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                pt.revenueUpsideDollars >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatSignedPortfolioCurrency(pt.revenueUpsideDollars)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">MoM Projected Growth</span>
            <MomGrowthIndicator percent={pt.projectedRevenueMomPercent} />
          </div>
        </div>
      ) : (
        <div className="pb-2 mb-2 border-b border-slate-100 space-y-1">
          <div className="flex items-baseline justify-between gap-4">
            <span className="font-semibold text-[#9A742B]">Projected Lease Cost</span>
            <span className="text-sm font-mono tabular-nums font-bold text-[#9A742B]">
              {currencyFormatter(pt.projectedRent)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Current Lease Baseline</span>
            <span className="font-mono tabular-nums text-slate-600">
              {currencyFormatter(pt.baselineRent)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">MoM Rent Change</span>
            <MomGrowthIndicator percent={pt.projectedRentMomPercent} invertPolarity />
          </div>
        </div>
      )}

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Projected Rent-to-Rev</span>
          <span className="font-mono tabular-nums text-slate-700">
            {pt.projectedRevenue > 0 ? `${pt.projectedRentToRevenuePercent.toFixed(1)}%` : '—'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Active Portfolio Stores</span>
          <span className="font-mono tabular-nums text-slate-700">{pt.activeStoreCount}</span>
        </div>
      </div>
    </div>
  );
}

export default function PortfolioRevenueTrendChart({
  locations,
  equipment,
  totalLocationsCount,
  isFiltered = false,
  onResetFilters,
  dateRange,
  onDateRangeChange,
}: PortfolioRevenueTrendChartProps) {
  const {
    portfolioLocations,
    portfolioEquipment,
    syncedLocation,
    levers,
    simProInput,
    pricing,
  } = useActiveDeal();
  const [metricView, setMetricView] = useState<TrendMetricView>('revenue');
  const [seriesMode, setSeriesMode] = useState<TrendSeriesMode>('historical');
  const [internalDateRange, setInternalDateRange] = useState<PortfolioDateRange>('all');

  const activeLocations = locations ?? portfolioLocations;
  const activeEquipment = equipment ?? portfolioEquipment;
  const isSubsetFiltered =
    isFiltered ||
    (typeof totalLocationsCount === 'number' && totalLocationsCount > activeLocations.length);

  const activeDateRange = dateRange ?? internalDateRange;
  const handleDateRangeSelect = (next: PortfolioDateRange) => {
    if (onDateRangeChange) {
      onDateRangeChange(next);
    } else {
      setInternalDateRange(next);
    }
  };

  // Derive deal-level gross revenue lift percent from ActiveDealContext when value-add levers are active
  const dealGrossLiftPercent = useMemo(() => {
    const annualGross = simProInput.monthlyGrossRevenue * 12;
    const annualLift = pricing.valueAddAnnualSdeLift;
    if (annualGross > 0 && annualLift > 0) {
      return Math.round((annualLift / annualGross) * 1000) / 10;
    }
    return 0;
  }, [simProInput.monthlyGrossRevenue, pricing.valueAddAnnualSdeLift]);

  const realEstateIncluded =
    levers.valueAddChips.includes('real_estate_included') ||
    pricing.realEstateAmortizationActive;

  const chartSignature = useMemo(
    () => buildPortfolioChartSignature(activeLocations, activeEquipment),
    [activeLocations, activeEquipment]
  );

  const trend = useMemo(
    () =>
      buildPortfolioHistoricalTrend(activeLocations, activeEquipment, {
        syncedAddress: syncedLocation?.address ?? null,
        syncedCleanbiScore: syncedLocation?.score ?? null,
        dateRange: activeDateRange,
        projectionAssumptions: {
          cleanbiBand: levers.cleanbiBand,
          valueAddChips: levers.valueAddChips,
          monthlyGrossLiftPercent: dealGrossLiftPercent,
          realEstateIncluded,
        },
      }),
    [
      activeLocations,
      activeEquipment,
      syncedLocation,
      activeDateRange,
      levers.cleanbiBand,
      levers.valueAddChips,
      dealGrossLiftPercent,
      realEstateIncluded,
    ]
  );

  const isRevenueView = metricView === 'revenue';
  const isProjectedMode = seriesMode === 'projected';

  const activePeriodRevenue = isProjectedMode ? trend.projectedPeriodRevenue : trend.periodRevenue;
  const activePeriodRent = isProjectedMode
    ? trend.projectedPeriodRentalCost
    : trend.periodRentalCost;
  const activeAvgRevenue = isProjectedMode
    ? trend.projectedAverageMonthlyRevenue
    : trend.averageMonthlyRevenue;
  const activeAvgRent = isProjectedMode
    ? trend.projectedAverageMonthlyRent
    : trend.averageMonthlyRent;

  const periodRentRatio =
    activePeriodRevenue > 0
      ? Math.round((activePeriodRent / activePeriodRevenue) * 1000) / 10
      : 0;

  const rentStatus =
    activePeriodRevenue === 0
      ? { label: 'No revenue logged', tone: 'text-slate-600' }
      : periodRentRatio <= 20
        ? { label: 'Within 20% SBA target', tone: 'text-emerald-700' }
        : periodRentRatio <= 25
          ? { label: 'Watch (>20% ceiling)', tone: 'text-amber-700' }
          : { label: 'Over-leased (>25%)', tone: 'text-red-700' };

  const kpiTransitionKey = `${seriesMode}:${metricView}:${activeDateRange}:${chartSignature}`;

  return (
    <section
      data-testid="portfolio-revenue-trend-chart"
      aria-label="Portfolio Historical and Projected Revenue Trend"
      className="border border-slate-200 rounded-lg bg-white overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#2BB5B2]">
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Portfolio Analytics</span>
          </div>
          <h2 className="text-base font-semibold text-[#0A1628] mt-0.5">
            {isProjectedMode
              ? isRevenueView
                ? 'Projected Portfolio Revenue Growth'
                : 'Projected Portfolio Lease Trajectory'
              : isRevenueView
                ? 'Historical Monthly Revenue Trend'
                : 'Historical Monthly Rental Cost Trend'}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {isProjectedMode ? (
              <>
                Forward {trend.monthCount}-month trajectory driven by{' '}
                <span className="font-medium text-[#0A1628]">
                  {trend.activeProjectionDrivers.slice(0, 2).join(' · ')}
                </span>
                {trend.activeProjectionDrivers.length > 2
                  ? ` (+${trend.activeProjectionDrivers.length - 2} more)`
                  : ''}
              </>
            ) : (
              <>
                {trend.rangeLabel} ({trend.monthCount} mo) aggregated from{' '}
                <span className="font-mono tabular-nums font-medium text-[#0A1628]">
                  {trend.summary.locationCount}
                </span>
                {isSubsetFiltered && typeof totalLocationsCount === 'number'
                  ? ` of ${totalLocationsCount} filtered`
                  : ' saved'}{' '}
                location{trend.summary.locationCount === 1 ? '' : 's'} synced in your active
                portfolio.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Range Picker (syncs both chart and summary cards) */}
          <PortfolioDateRangePicker
            value={activeDateRange}
            onChange={handleDateRangeSelect}
          />

          {/* Historical vs. Projected Growth Toggle */}
          <div
            role="tablist"
            aria-label="Historical or projected growth view"
            data-testid="portfolio-series-mode-toggle"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isProjectedMode}
              data-testid="portfolio-mode-historical"
              onClick={() => setSeriesMode('historical')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                !isProjectedMode
                  ? 'bg-white text-[#0A1628] shadow-xs'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              Historical
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isProjectedMode}
              data-testid="portfolio-mode-projected"
              onClick={() => setSeriesMode('projected')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                isProjectedMode
                  ? 'bg-[#2BB5B2] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              Projected Growth
            </button>
          </div>

          {/* Metric View Toggle */}
          <div
            role="tablist"
            aria-label="Trend metric view"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={isRevenueView}
              data-testid="portfolio-trend-toggle-revenue"
              onClick={() => setMetricView('revenue')}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                isRevenueView
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              Revenue
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isRevenueView}
              data-testid="portfolio-trend-toggle-rent"
              onClick={() => setMetricView('rent')}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                !isRevenueView
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              Rental Cost
            </button>
          </div>
        </div>
      </div>

      {trend.summary.locationCount === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500 space-y-2.5">
          <p>
            {isSubsetFiltered && typeof totalLocationsCount === 'number' && totalLocationsCount > 0
              ? 'No saved locations match your active search or status filter.'
              : 'Add or import store locations to populate the historical and projected portfolio trend chart.'}
          </p>
          {isSubsetFiltered && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="p-5 space-y-5">
          {/* Filtered Period Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/50">
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">
                {isProjectedMode
                  ? `Projected ${trend.monthCount}-Mo ${isRevenueView ? 'Revenue' : 'Rental Cost'}`
                  : `${trend.rangeLabel} ${isRevenueView ? 'Revenue' : 'Rental Cost'}`}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span
                  data-testid="portfolio-period-total"
                  className={`text-lg font-semibold font-mono tabular-nums ${
                    isRevenueView ? 'text-[#0A1628]' : 'text-[#9A742B]'
                  }`}
                >
                  <AnimatedCounter
                    value={isRevenueView ? activePeriodRevenue : activePeriodRent}
                    formatter={formatUsd}
                    easing="easeOutExpo"
                    durationMs={480}
                    staggerDelayMs={0}
                    transitionKey={kpiTransitionKey}
                    highlightDelta={true}
                  />
                </span>
                {isProjectedMode && isRevenueView ? (
                  <span
                    data-testid="portfolio-projected-upside"
                    className="text-xs font-mono tabular-nums font-semibold text-emerald-700"
                  >
                    +
                    <AnimatedCounter
                      value={trend.projectedUpsideDollars}
                      formatter={formatUsd}
                      easing="easeOutExpo"
                      durationMs={440}
                      staggerDelayMs={25}
                      transitionKey={kpiTransitionKey}
                    />{' '}
                    (
                    <AnimatedCounter
                      value={trend.projectedUpsidePercent}
                      formatter={formatSignedPercent}
                      easing="easeOutExpo"
                      durationMs={440}
                      staggerDelayMs={25}
                      transitionKey={kpiTransitionKey}
                    />
                    )
                  </span>
                ) : (
                  isRevenueView &&
                  trend.periodGrowthPercent !== null && (
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        trend.periodGrowthPercent >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      <AnimatedCounter
                        value={trend.periodGrowthPercent}
                        formatter={formatSignedPercent}
                        easing="easeOutExpo"
                        durationMs={440}
                        staggerDelayMs={25}
                        transitionKey={kpiTransitionKey}
                      />{' '}
                      span
                    </span>
                  )
                )}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">
                {isProjectedMode
                  ? isRevenueView
                    ? 'Projected Monthly Average'
                    : 'Projected Monthly Lease Avg'
                  : isRevenueView
                    ? 'Monthly Average Revenue'
                    : 'Monthly Average Lease Cost'}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  <AnimatedCounter
                    value={isRevenueView ? activeAvgRevenue : activeAvgRent}
                    formatter={formatUsd}
                    easing="easeOutExpo"
                    durationMs={480}
                    staggerDelayMs={55}
                    transitionKey={kpiTransitionKey}
                    highlightDelta={true}
                  />
                </span>
                {isProjectedMode && isRevenueView && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    +
                    <AnimatedCounter
                      value={trend.projectedAnnualizedGrowthPercent}
                      formatter={(n) => `${n.toFixed(1)}%`}
                      easing="easeOutExpo"
                      durationMs={440}
                      staggerDelayMs={75}
                      transitionKey={kpiTransitionKey}
                    />
                    /yr target
                  </span>
                )}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">
                {isRevenueView
                  ? isProjectedMode
                    ? 'Peak Projected Month / Rent Ratio'
                    : 'Peak Month / Rent Ratio'
                  : 'Rent-to-Revenue Check'}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
                <span className="font-mono tabular-nums font-semibold text-[#0A1628]">
                  {isRevenueView && isProjectedMode && trend.peakProjectedPeriod ? (
                    <>
                      {trend.peakProjectedPeriod} (
                      <AnimatedCounter
                        value={trend.peakProjectedRevenue}
                        formatter={formatUsd}
                        easing="easeOutExpo"
                        durationMs={480}
                        staggerDelayMs={110}
                        transitionKey={kpiTransitionKey}
                        highlightDelta={true}
                      />
                      )
                    </>
                  ) : isRevenueView && trend.peakRevenuePeriod ? (
                    <>
                      {trend.peakRevenuePeriod} (
                      <AnimatedCounter
                        value={trend.peakMonthlyRevenue}
                        formatter={formatUsd}
                        easing="easeOutExpo"
                        durationMs={480}
                        staggerDelayMs={110}
                        transitionKey={kpiTransitionKey}
                        highlightDelta={true}
                      />
                      )
                    </>
                  ) : (
                    <AnimatedCounter
                      value={periodRentRatio}
                      formatter={(n) => `${n.toFixed(1)}%`}
                      easing="easeOutExpo"
                      durationMs={480}
                      staggerDelayMs={110}
                      transitionKey={kpiTransitionKey}
                      highlightDelta={true}
                    />
                  )}
                </span>
                <span className={`text-xs font-medium ${rentStatus.tone}`}>
                  · {rentStatus.label}
                </span>
              </div>
            </div>
          </div>

          {isProjectedMode && (
            <div
              data-testid="portfolio-projection-legend"
              className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1"
            >
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                  <span
                    className={`w-4 h-0.5 inline-block ${
                      isRevenueView ? 'bg-[#10B981]' : 'bg-[#C8A661]'
                    }`}
                  />
                  <span>
                    {isRevenueView
                      ? 'Projected Growth (Active Deal Assumptions)'
                      : 'Projected Lease Cost'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <span className="w-4 h-0 border-t-2 border-dashed border-slate-400 inline-block" />
                  <span>Baseline Run-Rate</span>
                </span>
              </div>
              <span className="font-mono tabular-nums text-slate-500">
                CLEANBI Band {levers.cleanbiBand} · {levers.valueAddChips.length} active lever
                {levers.valueAddChips.length === 1 ? '' : 's'}
              </span>
            </div>
          )}

          <div className="h-[290px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              {isProjectedMode ? (
                <LineChart
                  key={`projected-${metricView}-${activeDateRange}-${chartSignature}`}
                  data={trend.projectedSeries}
                  margin={{ top: 14, right: 20, left: 6, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                    interval={activeDateRange === 'all' ? 2 : 0}
                  />
                  <YAxis
                    tickFormatter={(v) => formatAxisUsd(Number(v))}
                    tick={{
                      fontSize: 11,
                      fill: '#0A1628',
                      fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                    }}
                    axisLine={false}
                    tickLine={false}
                    width={60}
                  />
                  <Tooltip
                    isAnimationActive={true}
                    animationDuration={200}
                    formatter={(value, name) => [
                      formatPortfolioTooltipCurrency(value),
                      String(name ?? ''),
                    ]}
                    content={
                      <ProjectedTrendTooltip
                        metricView={metricView}
                        currencyFormatter={formatPortfolioTooltipCurrency}
                      />
                    }
                    cursor={{ stroke: '#94A3B8', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />

                  <Line
                    type="monotone"
                    dataKey={isRevenueView ? 'baselineRevenue' : 'baselineRent'}
                    name={isRevenueView ? 'Baseline Revenue' : 'Baseline Rent'}
                    stroke="#94A3B8"
                    strokeWidth={1.75}
                    strokeDasharray="5 4"
                    dot={false}
                    isAnimationActive={true}
                    animationBegin={0}
                    animationDuration={500}
                    animationEasing="ease-out"
                  />
                  <Line
                    type="monotone"
                    dataKey={isRevenueView ? 'projectedRevenue' : 'projectedRent'}
                    name={isRevenueView ? 'Projected Revenue' : 'Projected Rental Cost'}
                    stroke={isRevenueView ? '#10B981' : '#C8A661'}
                    strokeWidth={2.5}
                    dot={createAnimatedChartDot({
                      animationKey: `projected-${metricView}-${activeDateRange}`,
                      r: activeDateRange === 'all' ? 2.5 : 3.5,
                      fill: '#FFFFFF',
                      stroke: isRevenueView ? '#10B981' : '#C8A661',
                      strokeWidth: 2,
                      baseDelayMs: 90,
                    })}
                    activeDot={{
                      r: 5.5,
                      fill: isRevenueView ? '#047857' : '#9A742B',
                      stroke: '#FFFFFF',
                      strokeWidth: 2,
                    }}
                    isAnimationActive={true}
                    animationBegin={60}
                    animationDuration={550}
                    animationEasing="ease-out"
                  />
                </LineChart>
              ) : (
                <LineChart
                  key={`historical-${metricView}-${activeDateRange}-${chartSignature}`}
                  data={trend.series}
                  margin={{ top: 14, right: 20, left: 6, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                    interval={activeDateRange === 'all' ? 2 : 0}
                  />
                  <YAxis
                    tickFormatter={(v) => formatAxisUsd(Number(v))}
                    tick={{
                      fontSize: 11,
                      fill: '#0A1628',
                      fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                    }}
                    axisLine={false}
                    tickLine={false}
                    width={60}
                  />
                  <Tooltip
                    isAnimationActive={true}
                    animationDuration={200}
                    formatter={(value, name) => [
                      formatPortfolioTooltipCurrency(value),
                      String(name ?? ''),
                    ]}
                    content={
                      <HistoricalTrendTooltip
                        metricView={metricView}
                        currencyFormatter={formatPortfolioTooltipCurrency}
                      />
                    }
                    cursor={{ stroke: '#94A3B8', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />

                  {isRevenueView && trend.averageMonthlyRevenue > 0 && (
                    <ReferenceLine
                      y={trend.averageMonthlyRevenue}
                      stroke="#94A3B8"
                      strokeDasharray="4 4"
                      label={{
                        value: `Avg ${formatAxisUsd(trend.averageMonthlyRevenue)}`,
                        position: 'insideTopRight',
                        fill: '#64748B',
                        fontSize: 11,
                      }}
                    />
                  )}

                  {!isRevenueView && trend.sbaRentCeilingMonthly > 0 && (
                    <ReferenceLine
                      y={trend.sbaRentCeilingMonthly}
                      stroke="#16A34A"
                      strokeDasharray="4 4"
                      label={{
                        value: `20% SBA Ceiling (${formatAxisUsd(trend.sbaRentCeilingMonthly)})`,
                        position: 'insideTopRight',
                        fill: '#15803D',
                        fontSize: 11,
                      }}
                    />
                  )}

                  <Line
                    type="monotone"
                    dataKey={isRevenueView ? 'monthlyRevenue' : 'monthlyRent'}
                    name={isRevenueView ? 'Monthly Revenue' : 'Monthly Rental Cost'}
                    stroke={isRevenueView ? '#2BB5B2' : '#C8A661'}
                    strokeWidth={2.5}
                    dot={createAnimatedChartDot({
                      animationKey: `historical-${metricView}-${activeDateRange}`,
                      r: activeDateRange === 'all' ? 2.5 : 3.5,
                      fill: '#FFFFFF',
                      stroke: isRevenueView ? '#2BB5B2' : '#C8A661',
                      strokeWidth: 2,
                      baseDelayMs: 70,
                    })}
                    activeDot={{
                      r: 5.5,
                      fill: isRevenueView ? '#0A1628' : '#9A742B',
                      stroke: '#FFFFFF',
                      strokeWidth: 2,
                    }}
                    isAnimationActive={true}
                    animationBegin={0}
                    animationDuration={550}
                    animationEasing="ease-out"
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
}
