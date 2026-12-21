import { useId, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  Bar,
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
  buildPortfolioThreeYearForecast,
  formatPortfolioTooltipCurrency,
  formatSignedPortfolioCurrency,
  type PortfolioForecastGranularity,
  type PortfolioForecastScenario,
  type PortfolioThreeYearForecastPoint,
  type PortfolioThreeYearForecastYearSummary,
} from '../engines/portfolio-analytics';
import { buildPortfolioChartSignature } from '../engines/portfolio-dashboard-metrics';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import { createAnimatedChartDot } from './ui/AnimatedChartDot';
import AnimatedCounter from './ui/AnimatedCounter';

export interface PortfolioRevenueForecastChartProps {
  locations?: LocationRecord[];
  equipment?: EquipmentRecord[];
  totalLocationsCount?: number;
  isFiltered?: boolean;
  onResetFilters?: () => void;
}

type ScenarioFocus = 'all' | PortfolioForecastScenario;

const GRANULARITY_OPTIONS: ReadonlyArray<{
  value: PortfolioForecastGranularity;
  label: string;
}> = [
  { value: 'annual', label: 'Annual (3Y)' },
  { value: 'quarterly', label: 'Quarterly (12Q)' },
  { value: 'monthly', label: 'Monthly (36M)' },
];

const SCENARIO_OPTIONS: ReadonlyArray<{
  value: ScenarioFocus;
  label: string;
}> = [
  { value: 'all', label: 'All' },
  { value: 'conservative', label: 'Conservative' },
  { value: 'base', label: 'Base' },
  { value: 'upside', label: 'Upside' },
];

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
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

interface ForecastChartDatum {
  period: string;
  fullPeriodLabel: string;
  yearNumber: 1 | 2 | 3;
  conservativeRevenue: number;
  baseRevenue: number;
  upsideRevenue: number;
  projectedRent: number;
  baseNetAfterRent: number;
  rentToRevenueBasePercent: number;
  cumulativeBaseRevenue?: number;
  cumulativeUpsideRevenue?: number;
  yoyBaseGrowthPercent?: number;
  impliedPortfolioValueBase?: number;
}

interface ForecastTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ForecastChartDatum }>;
  granularity: PortfolioForecastGranularity;
  showLeaseOverlay: boolean;
}

function ForecastTooltip({
  active,
  payload,
  granularity,
  showLeaseOverlay,
}: ForecastTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  const upsideSpread = pt.upsideRevenue - pt.baseRevenue;

  return (
    <div
      data-testid="portfolio-forecast-tooltip"
      className="bg-white border border-slate-200 rounded-lg shadow-md px-3.5 py-3 text-xs text-[#0A1628] min-w-[248px]"
    >
      <div className="flex items-center justify-between gap-4 pb-2 mb-2 border-b border-slate-100">
        <span className="font-semibold text-[#0A1628]">{pt.fullPeriodLabel}</span>
        <span className="text-[11px] font-mono tabular-nums text-slate-500">
          Year {pt.yearNumber}
        </span>
      </div>

      <div className="space-y-1.5 pb-2 mb-2 border-b border-slate-100">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="w-2.5 h-0.5 bg-emerald-600 inline-block" />
            <span>Upside (Value-Add)</span>
          </span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700">
            {formatPortfolioTooltipCurrency(pt.upsideRevenue)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#0A1628] font-medium">
            <span className="w-2.5 h-0.5 bg-[#2BB5B2] inline-block" />
            <span>Base Case</span>
          </span>
          <span className="font-mono tabular-nums font-bold text-[#0A1628]">
            {formatPortfolioTooltipCurrency(pt.baseRevenue)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <span className="w-2.5 h-0 border-t-2 border-dashed border-slate-400 inline-block" />
            <span>Conservative</span>
          </span>
          <span className="font-mono tabular-nums font-medium text-slate-600">
            {formatPortfolioTooltipCurrency(pt.conservativeRevenue)}
          </span>
        </div>

        {upsideSpread > 0 && (
          <div className="flex items-center justify-between gap-4 pt-1 text-[11px]">
            <span className="text-slate-500">Value-Add Spread vs. Base</span>
            <span className="font-mono tabular-nums font-semibold text-emerald-700">
              {formatSignedPortfolioCurrency(upsideSpread)}
            </span>
          </div>
        )}
      </div>

      <div className="space-y-1">
        {(showLeaseOverlay || pt.projectedRent > 0) && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Projected Lease Cost</span>
            <span className="font-mono tabular-nums font-medium text-[#9A742B]">
              {formatPortfolioTooltipCurrency(pt.projectedRent)} ({pt.rentToRevenueBasePercent.toFixed(1)}%)
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Base Net After Rent</span>
          <span
            className={`font-mono tabular-nums font-semibold ${
              pt.baseNetAfterRent >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatPortfolioTooltipCurrency(pt.baseNetAfterRent)}
          </span>
        </div>
        {granularity !== 'annual' && typeof pt.cumulativeBaseRevenue === 'number' && (
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 mt-1">
            <span className="text-slate-500">Cumulative Base (To Date)</span>
            <span className="font-mono tabular-nums font-semibold text-[#0A1628]">
              {formatPortfolioTooltipCurrency(pt.cumulativeBaseRevenue)}
            </span>
          </div>
        )}
        {granularity === 'annual' && typeof pt.impliedPortfolioValueBase === 'number' && (
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 mt-1">
            <span className="text-slate-500">Implied Portfolio Value</span>
            <span className="font-mono tabular-nums font-semibold text-[#9A742B]">
              {formatPortfolioTooltipCurrency(pt.impliedPortfolioValueBase)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PortfolioRevenueForecastChart({
  locations,
  equipment,
  totalLocationsCount,
  isFiltered = false,
  onResetFilters,
}: PortfolioRevenueForecastChartProps) {
  const {
    portfolioLocations,
    portfolioEquipment,
    syncedLocation,
    levers,
    simProInput,
    pricing,
  } = useActiveDeal();

  const gradientId = useId().replace(/:/g, '');
  const [granularity, setGranularity] = useState<PortfolioForecastGranularity>('quarterly');
  const [scenarioFocus, setScenarioFocus] = useState<ScenarioFocus>('all');
  const [showLeaseOverlay, setShowLeaseOverlay] = useState<boolean>(true);
  const [customGrowthRate, setCustomGrowthRate] = useState<number | null>(null);

  const activeLocations = locations ?? portfolioLocations;
  const activeEquipment = equipment ?? portfolioEquipment;
  const isSubsetFiltered =
    isFiltered ||
    (typeof totalLocationsCount === 'number' && totalLocationsCount > activeLocations.length);

  const chartSignature = useMemo(
    () => buildPortfolioChartSignature(activeLocations, activeEquipment),
    [activeLocations, activeEquipment]
  );

  const projectionAssumptions = useMemo(() => {
    const annualGross = simProInput.monthlyGrossRevenue * 12;
    const annualLift = pricing.valueAddAnnualSdeLift;
    const monthlyGrossLiftPercent =
      annualGross > 0 && annualLift > 0
        ? Math.round((annualLift / annualGross) * 1000) / 10
        : 0;
    const realEstateIncluded =
      levers.valueAddChips.includes('real_estate_included') ||
      pricing.realEstateAmortizationActive;
    return {
      cleanbiBand: levers.cleanbiBand,
      valueAddChips: levers.valueAddChips,
      monthlyGrossLiftPercent,
      realEstateIncluded,
    };
  }, [
    levers.cleanbiBand,
    levers.valueAddChips,
    simProInput.monthlyGrossRevenue,
    pricing.valueAddAnnualSdeLift,
    pricing.realEstateAmortizationActive,
  ]);

  const forecast = useMemo(
    () =>
      buildPortfolioThreeYearForecast(activeLocations, activeEquipment, {
        syncedAddress: syncedLocation?.address ?? null,
        syncedCleanbiScore: syncedLocation?.score ?? null,
        projectionAssumptions,
        annualGrowthOverridePercent: customGrowthRate,
      }),
    [activeLocations, activeEquipment, syncedLocation, projectionAssumptions, customGrowthRate]
  );

  const chartData = useMemo<ForecastChartDatum[]>(() => {
    if (granularity === 'annual') {
      return forecast.yearSummaries.map((y: PortfolioThreeYearForecastYearSummary) => ({
        period: `${y.period} (${y.calendarYearLabel})`,
        fullPeriodLabel: y.fullPeriodLabel,
        yearNumber: y.yearNumber,
        conservativeRevenue: y.conservativeRevenue,
        baseRevenue: y.baseRevenue,
        upsideRevenue: y.upsideRevenue,
        projectedRent: y.projectedRent,
        baseNetAfterRent: y.baseNetAfterRent,
        rentToRevenueBasePercent: y.rentToRevenueBasePercent,
        yoyBaseGrowthPercent: y.yoyBaseGrowthPercent,
        impliedPortfolioValueBase: y.impliedPortfolioValueBase,
      }));
    }

    const source: PortfolioThreeYearForecastPoint[] =
      granularity === 'monthly' ? forecast.monthlySeries : forecast.quarterlySeries;

    return source.map((pt) => ({
      period: pt.period,
      fullPeriodLabel: pt.fullPeriodLabel,
      yearNumber: pt.yearNumber,
      conservativeRevenue: pt.conservativeRevenue,
      baseRevenue: pt.baseRevenue,
      upsideRevenue: pt.upsideRevenue,
      projectedRent: pt.projectedRent,
      baseNetAfterRent: pt.baseNetAfterRent,
      rentToRevenueBasePercent: pt.rentToRevenueBasePercent,
      cumulativeBaseRevenue: pt.cumulativeBaseRevenue,
      cumulativeUpsideRevenue: pt.cumulativeUpsideRevenue,
    }));
  }, [forecast, granularity]);

  // Milestone dividers marking the start of Year 2 and Year 3 in quarterly/monthly views
  const year2DividerLabel =
    granularity === 'quarterly'
      ? forecast.quarterlySeries[4]?.period
      : granularity === 'monthly'
        ? forecast.monthlySeries[12]?.period
        : undefined;
  const year3DividerLabel =
    granularity === 'quarterly'
      ? forecast.quarterlySeries[8]?.period
      : granularity === 'monthly'
        ? forecast.monthlySeries[24]?.period
        : undefined;

  const focusedScenario: PortfolioForecastScenario =
    scenarioFocus === 'all' ? 'base' : scenarioFocus;

  const kpiCumulative3Y =
    focusedScenario === 'upside'
      ? forecast.threeYearTotalUpside
      : focusedScenario === 'conservative'
        ? forecast.threeYearTotalConservative
        : forecast.threeYearTotalBase;

  const kpiCumulativeVsFlat = kpiCumulative3Y - forecast.threeYearFlatBaseline;

  const kpiYear3Revenue =
    focusedScenario === 'upside'
      ? forecast.year3AnnualUpside
      : focusedScenario === 'conservative'
        ? forecast.year3AnnualConservative
        : forecast.year3AnnualBase;

  const kpiCagr =
    focusedScenario === 'upside'
      ? forecast.cagrUpsidePercent
      : focusedScenario === 'conservative'
        ? forecast.cagrConservativePercent
        : forecast.cagrBasePercent;

  const kpiYear3ExitValue =
    focusedScenario === 'upside'
      ? forecast.year3ExitValueUpside
      : focusedScenario === 'conservative'
        ? forecast.year3ExitValueConservative
        : forecast.year3ExitValueBase;

  const kpiValueGain = kpiYear3ExitValue - forecast.currentPortfolioValue;

  const scenarioLabel =
    focusedScenario === 'upside'
      ? 'Upside'
      : focusedScenario === 'conservative'
        ? 'Conservative'
        : 'Base Case';

  const sliderDisplayRate = customGrowthRate ?? forecast.baseAnnualRatePercent;

  const showConservative = scenarioFocus === 'all' || scenarioFocus === 'conservative';
  const showBase = scenarioFocus === 'all' || scenarioFocus === 'base';
  const showUpside = scenarioFocus === 'all' || scenarioFocus === 'upside';
  const forecastKpiTransitionKey = `${scenarioFocus}:${granularity}:${customGrowthRate ?? 'auto'}:${chartSignature}`;

  return (
    <section
      data-testid="portfolio-three-year-forecast-chart"
      aria-label="3-Year Portfolio Revenue Forecast Projection"
      className="border border-slate-200 rounded-lg bg-white overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1D8F8C]">
            <TrendingUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>3-Year Revenue Projection</span>
          </div>
          <h3 className="text-base font-semibold text-[#0A1628] mt-0.5">
            3-Year Revenue Forecast Projection
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            36-month compounded revenue trajectory across{' '}
            <span className="font-mono tabular-nums font-medium text-[#0A1628]">
              {forecast.summary.locationCount}
            </span>
            {isSubsetFiltered && typeof totalLocationsCount === 'number'
              ? ` of ${totalLocationsCount} filtered`
              : ''}{' '}
            location{forecast.summary.locationCount === 1 ? '' : 's'}
            <span className="mx-1.5 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>CLEANBI Grade {forecast.cleanbiBand}</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>
              Lease escalation{' '}
              <span className="font-mono tabular-nums text-[#0A1628]">
                {forecast.leaseEscalationPercent.toFixed(1)}%/yr
              </span>
            </span>
          </p>
        </div>

        {/* Interactive Granularity + Scenario Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Forecast time granularity"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
          >
            {GRANULARITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                data-testid={`forecast-granularity-${opt.value}`}
                onClick={() => setGranularity(opt.value)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  granularity === opt.value
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Forecast scenario focus"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
          >
            {SCENARIO_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                data-testid={`forecast-scenario-${opt.value}`}
                onClick={() => setScenarioFocus(opt.value)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  scenarioFocus === opt.value
                    ? 'bg-white text-[#0A1628] shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Empty or Filtered-Out State */}
      {forecast.summary.locationCount === 0 || forecast.currentAnnualRunRate <= 0 ? (
        <div className="p-8 text-center space-y-3">
          <p className="text-sm text-slate-600">
            {isSubsetFiltered && typeof totalLocationsCount === 'number' && totalLocationsCount > 0
              ? 'No revenue-generating locations match your active portfolio filters for a 3-year projection.'
              : 'Add at least one active store location with machines to project 3-year portfolio revenue.'}
          </p>
          {isSubsetFiltered && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A1628] border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset portfolio filters</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div
            data-testid="portfolio-forecast-kpi-strip"
            className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-white"
          >
            <div className="px-5 py-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>3-Year Cumulative Revenue</span>
                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                  {scenarioLabel}
                </span>
              </div>
              <div
                data-testid="forecast-kpi-cumulative-3y"
                className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-[#0A1628]"
              >
                <AnimatedCounter
                  value={kpiCumulative3Y}
                  formatter={(v) => formatPortfolioTooltipCurrency(v)}
                  easing="easeOutExpo"
                  durationMs={480}
                  staggerDelayMs={0}
                  transitionKey={forecastKpiTransitionKey}
                  highlightDelta={true}
                />
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-emerald-700 inline-flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <AnimatedCounter
                    value={kpiCumulativeVsFlat}
                    formatter={(v) => formatSignedPortfolioCurrency(v)}
                    easing="easeOutExpo"
                    durationMs={440}
                    staggerDelayMs={25}
                    transitionKey={forecastKpiTransitionKey}
                  />{' '}
                  vs. flat run-rate
                </span>
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>Year 3 Annual Run-Rate</span>
                <span className="font-mono tabular-nums text-[11px] text-emerald-700 font-semibold">
                  <AnimatedCounter
                    value={kpiCagr}
                    formatter={formatSignedPercent}
                    easing="easeOutExpo"
                    durationMs={440}
                    staggerDelayMs={45}
                    transitionKey={forecastKpiTransitionKey}
                  />{' '}
                  CAGR
                </span>
              </div>
              <div
                data-testid="forecast-kpi-year3-revenue"
                className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-[#0A1628]"
              >
                <AnimatedCounter
                  value={kpiYear3Revenue}
                  formatter={(v) => formatPortfolioTooltipCurrency(v)}
                  easing="easeOutExpo"
                  durationMs={480}
                  staggerDelayMs={55}
                  transitionKey={forecastKpiTransitionKey}
                  highlightDelta={true}
                />
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-slate-600">
                Current baseline{' '}
                <AnimatedCounter
                  value={forecast.currentAnnualRunRate}
                  formatter={(v) => formatPortfolioTooltipCurrency(v)}
                  easing="easeOutExpo"
                  durationMs={420}
                  transitionKey={forecastKpiTransitionKey}
                />
                /yr
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>Projected Year 3 Portfolio Value</span>
                <span className="font-mono tabular-nums text-[11px] text-[#9A742B] font-semibold">
                  <AnimatedCounter
                    value={kpiValueGain}
                    formatter={(v) => formatSignedPortfolioCurrency(v)}
                    easing="easeOutExpo"
                    durationMs={440}
                    staggerDelayMs={95}
                    transitionKey={forecastKpiTransitionKey}
                  />
                </span>
              </div>
              <div
                data-testid="forecast-kpi-year3-value"
                className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-[#9A742B]"
              >
                <AnimatedCounter
                  value={kpiYear3ExitValue}
                  formatter={(v) => formatPortfolioTooltipCurrency(v)}
                  easing="easeOutExpo"
                  durationMs={480}
                  staggerDelayMs={110}
                  transitionKey={forecastKpiTransitionKey}
                  highlightDelta={true}
                />
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-slate-600">
                Yr 3 rent ratio{' '}
                <AnimatedCounter
                  value={forecast.yearSummaries[2].rentToRevenueBasePercent}
                  formatter={(n) => `${n.toFixed(1)}%`}
                  easing="easeOutExpo"
                  durationMs={420}
                  staggerDelayMs={110}
                  transitionKey={forecastKpiTransitionKey}
                />{' '}
                of Base
              </div>
            </div>
          </div>

          {/* Interactive Assumption Calibration Bar */}
          <div className="px-5 py-2.5 border-b border-slate-200 bg-[#F8FAFC]/70 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <label htmlFor={`base-growth-slider-${gradientId}`}>Base Annual Growth</label>
              </span>
              <input
                id={`base-growth-slider-${gradientId}`}
                data-testid="forecast-growth-rate-slider"
                type="range"
                min={0}
                max={18}
                step={0.5}
                value={sliderDisplayRate}
                onChange={(e) => setCustomGrowthRate(Number(e.target.value))}
                className="w-32 accent-[#0A1628] cursor-pointer"
              />
              <span className="font-mono tabular-nums font-semibold text-[#0A1628] min-w-[48px]">
                {sliderDisplayRate.toFixed(1)}%/yr
              </span>
              {customGrowthRate !== null && (
                <button
                  type="button"
                  onClick={() => setCustomGrowthRate(null)}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-[#0A1628] underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-slate-600">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showLeaseOverlay}
                  onChange={(e) => setShowLeaseOverlay(e.target.checked)}
                  className="rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span>Show lease cost</span>
              </label>
              <span className="hidden md:inline text-slate-300" aria-hidden="true">
                |
              </span>
              <span className="hidden md:inline font-mono tabular-nums text-[11px] text-slate-500">
                Upside +{formatPortfolioTooltipCurrency(forecast.threeYearUpsideVsBaseDollars)} over Base (3Y)
              </span>
            </div>
          </div>

          {/* Chart Body */}
          <div className="p-5 space-y-4">
            {/* Inline Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
              <div className="flex flex-wrap items-center gap-4">
                {showUpside && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                    <span className="w-4 h-0.5 bg-emerald-600 inline-block" />
                    <span>Upside ({formatSignedPercent(forecast.cagrUpsidePercent)} CAGR)</span>
                  </span>
                )}
                {showBase && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                    <span className="w-4 h-0.5 bg-[#2BB5B2] inline-block" />
                    <span>Base Case ({formatSignedPercent(forecast.cagrBasePercent)} CAGR)</span>
                  </span>
                )}
                {showConservative && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <span className="w-4 h-0 border-t-2 border-dashed border-slate-400 inline-block" />
                    <span>Conservative ({formatSignedPercent(forecast.cagrConservativePercent)} CAGR)</span>
                  </span>
                )}
                {showLeaseOverlay && forecast.currentAnnualRent > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[#9A742B]">
                    <span className="w-4 h-0 border-t-2 border-dashed border-[#C8A661] inline-block" />
                    <span>Projected Lease Cost</span>
                  </span>
                )}
              </div>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                {forecast.activeDrivers.slice(0, 2).join(' · ')}
              </span>
            </div>

            {/* Recharts Container */}
            <div className="h-[310px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ComposedChart
                  key={`portfolio-3y-forecast-${granularity}-${scenarioFocus}-${sliderDisplayRate}-${chartSignature}`}
                  data={chartData}
                  margin={{ top: 14, right: 20, left: 8, bottom: 8 }}
                >
                  <defs>
                    <linearGradient id={`upsideFill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id={`baseFill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2BB5B2" stopOpacity={0.26} />
                      <stop offset="95%" stopColor="#2BB5B2" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>

                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                    interval={granularity === 'monthly' ? 3 : 0}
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
                    width={64}
                  />
                  <Tooltip
                    isAnimationActive={true}
                    animationDuration={180}
                    content={
                      <ForecastTooltip
                        granularity={granularity}
                        showLeaseOverlay={showLeaseOverlay}
                      />
                    }
                    cursor={{ stroke: '#94A3B8', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />

                  {/* Year milestone markers for Quarterly / Monthly timelines */}
                  {year2DividerLabel && (
                    <ReferenceLine
                      x={year2DividerLabel}
                      stroke="#CBD5E1"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Year 2',
                        position: 'insideTopRight',
                        fill: '#64748B',
                        fontSize: 10,
                      }}
                    />
                  )}
                  {year3DividerLabel && (
                    <ReferenceLine
                      x={year3DividerLabel}
                      stroke="#CBD5E1"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Year 3',
                        position: 'insideTopRight',
                        fill: '#64748B',
                        fontSize: 10,
                      }}
                    />
                  )}

                  {/* Baseline run-rate reference line in Annual view */}
                  {granularity === 'annual' && forecast.currentAnnualRunRate > 0 && (
                    <ReferenceLine
                      y={forecast.currentAnnualRunRate}
                      stroke="#0A1628"
                      strokeDasharray="4 4"
                      label={{
                        value: `Current Run-Rate (${formatAxisUsd(forecast.currentAnnualRunRate)})`,
                        position: 'insideTopLeft',
                        fill: '#0A1628',
                        fontSize: 10,
                      }}
                    />
                  )}

                  {granularity === 'annual' ? (
                    <>
                      {showConservative && (
                        <Bar
                          dataKey="conservativeRevenue"
                          name="Conservative"
                          fill="#94A3B8"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={44}
                        />
                      )}
                      {showBase && (
                        <Bar
                          dataKey="baseRevenue"
                          name="Base Case"
                          fill="#2BB5B2"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={44}
                        />
                      )}
                      {showUpside && (
                        <Bar
                          dataKey="upsideRevenue"
                          name="Upside (Value-Add)"
                          fill="#10B981"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={44}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      {showUpside && (
                        <Area
                          type="monotone"
                          dataKey="upsideRevenue"
                          name="Upside (Value-Add)"
                          stroke="#10B981"
                          strokeWidth={scenarioFocus === 'upside' ? 2.75 : 2}
                          fill={`url(#upsideFill-${gradientId})`}
                          dot={
                            granularity === 'quarterly'
                              ? createAnimatedChartDot({
                                  animationKey: `forecast-upside-${granularity}-${scenarioFocus}`,
                                  r: 3,
                                  fill: '#FFFFFF',
                                  stroke: '#10B981',
                                  strokeWidth: 2,
                                  baseDelayMs: 90,
                                })
                              : false
                          }
                          activeDot={{ r: 5, fill: '#0A1628', stroke: '#10B981', strokeWidth: 2 }}
                          isAnimationActive={true}
                          animationDuration={500}
                        />
                      )}
                      {showBase && (
                        <Area
                          type="monotone"
                          dataKey="baseRevenue"
                          name="Base Case"
                          stroke="#2BB5B2"
                          strokeWidth={scenarioFocus === 'base' || scenarioFocus === 'all' ? 2.75 : 2}
                          fill={`url(#baseFill-${gradientId})`}
                          dot={
                            granularity === 'quarterly'
                              ? createAnimatedChartDot({
                                  animationKey: `forecast-base-${granularity}-${scenarioFocus}`,
                                  r: 3.5,
                                  fill: '#FFFFFF',
                                  stroke: '#2BB5B2',
                                  strokeWidth: 2,
                                  baseDelayMs: 65,
                                })
                              : false
                          }
                          activeDot={{ r: 5.5, fill: '#0A1628', stroke: '#2BB5B2', strokeWidth: 2 }}
                          isAnimationActive={true}
                          animationDuration={500}
                        />
                      )}
                      {showConservative && (
                        <Line
                          type="monotone"
                          dataKey="conservativeRevenue"
                          name="Conservative"
                          stroke="#64748B"
                          strokeWidth={scenarioFocus === 'conservative' ? 2.5 : 1.75}
                          strokeDasharray="5 4"
                          dot={
                            granularity === 'quarterly'
                              ? createAnimatedChartDot({
                                  animationKey: `forecast-cons-${granularity}-${scenarioFocus}`,
                                  r: 2.5,
                                  fill: '#FFFFFF',
                                  stroke: '#64748B',
                                  strokeWidth: 1.5,
                                  baseDelayMs: 115,
                                })
                              : false
                          }
                          activeDot={{ r: 4.5, fill: '#0A1628', stroke: '#64748B', strokeWidth: 2 }}
                          isAnimationActive={true}
                          animationDuration={500}
                        />
                      )}
                    </>
                  )}

                  {showLeaseOverlay && forecast.currentAnnualRent > 0 && (
                    <Line
                      type="monotone"
                      dataKey="projectedRent"
                      name="Projected Lease Cost"
                      stroke="#C8A661"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={
                        granularity === 'annual'
                          ? createAnimatedChartDot({
                              animationKey: `forecast-rent-${granularity}-${scenarioFocus}`,
                              r: 3.5,
                              fill: '#FFFFFF',
                              stroke: '#C8A661',
                              strokeWidth: 2,
                              baseDelayMs: 110,
                            })
                          : false
                      }
                      activeDot={{ r: 4.5, fill: '#0A1628', stroke: '#C8A661', strokeWidth: 2 }}
                      isAnimationActive={true}
                      animationDuration={500}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* Year-by-Year Forecast Ledger Table */}
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table
                data-testid="portfolio-forecast-annual-table"
                className="w-full text-xs border-collapse"
              >
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-slate-200 text-slate-500">
                    <th className="text-left font-medium py-2.5 px-3.5">Horizon</th>
                    <th className="text-right font-medium py-2.5 px-3.5">Conservative</th>
                    <th className="text-right font-medium py-2.5 px-3.5 text-[#0A1628]">Base Case</th>
                    <th className="text-right font-medium py-2.5 px-3.5 text-emerald-700">Upside</th>
                    <th className="text-right font-medium py-2.5 px-3.5">Est. Rent</th>
                    <th className="text-right font-medium py-2.5 px-3.5">Base YoY</th>
                    <th className="text-right font-medium py-2.5 px-3.5">Implied Value (Base)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="bg-slate-50/50 text-slate-600">
                    <td className="py-2.5 px-3.5 font-medium text-[#0A1628]">
                      Current Run-Rate
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">
                      {formatPortfolioTooltipCurrency(forecast.currentAnnualRunRate)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-medium text-[#0A1628]">
                      {formatPortfolioTooltipCurrency(forecast.currentAnnualRunRate)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">
                      {formatPortfolioTooltipCurrency(forecast.currentAnnualRunRate)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">
                      {formatPortfolioTooltipCurrency(forecast.currentAnnualRent)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-400">
                      Baseline
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[#9A742B]">
                      {formatPortfolioTooltipCurrency(forecast.currentPortfolioValue)}
                    </td>
                  </tr>

                  {forecast.yearSummaries.map((yr) => (
                    <tr key={yr.yearNumber} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3.5 font-medium text-[#0A1628] whitespace-nowrap">
                        {yr.period}{' '}
                        <span className="text-slate-400 font-normal font-mono tabular-nums">
                          ({yr.calendarYearLabel})
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-600">
                        {formatPortfolioTooltipCurrency(yr.conservativeRevenue)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-[#0A1628]">
                        {formatPortfolioTooltipCurrency(yr.baseRevenue)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatPortfolioTooltipCurrency(yr.upsideRevenue)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-600">
                        {formatPortfolioTooltipCurrency(yr.projectedRent)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-emerald-700 font-medium">
                        {formatSignedPercent(yr.yoyBaseGrowthPercent)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-[#9A742B]">
                        {formatPortfolioTooltipCurrency(yr.impliedPortfolioValueBase)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F8FAFC] border-t border-slate-200 font-semibold text-[#0A1628]">
                    <td className="py-2.5 px-3.5">3-Year Cumulative</td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-700">
                      {formatPortfolioTooltipCurrency(forecast.threeYearTotalConservative)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[#0A1628]">
                      {formatPortfolioTooltipCurrency(forecast.threeYearTotalBase)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-emerald-700">
                      {formatPortfolioTooltipCurrency(forecast.threeYearTotalUpside)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-700">
                      {formatPortfolioTooltipCurrency(forecast.threeYearTotalRent)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-emerald-700">
                      {formatSignedPercent(forecast.cagrBasePercent)} CAGR
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[#9A742B]">
                      {formatPortfolioTooltipCurrency(forecast.year3ExitValueBase)} Yr 3
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
