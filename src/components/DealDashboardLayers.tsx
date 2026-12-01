import type { ReactNode } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  PieChart as PieChartIcon,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DealViewPerspective } from '../engines/active-deal-pricing';
import {
  buildExpenseMarginDonutData,
  buildMonthlyWaterfallChartData,
  fmtSignedUsd,
  fmtUsd,
  type ExpenseDonutDatum,
  type MetricStatusTone,
  type WaterfallStepDatum,
} from '../config/metricDefinitions';
import { ClickableMetric, useMetricInspector } from './MetricInspector';

export type DashboardControlTab = 'deal_financing' | 'equipment_retool' | 'sba_guardrails';

const PERSPECTIVE_TABS: { id: DealViewPerspective; label: string }[] = [
  { id: 'seller', label: 'Seller Mode' },
  { id: 'buyer', label: 'Buyer Mode' },
  { id: 'broker_split', label: 'Broker Split' },
];

function toneBadgeClasses(tone: MetricStatusTone): string {
  switch (tone) {
    case 'green':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    case 'yellow':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    case 'red':
      return 'bg-red-500/15 text-red-300 border-red-500/35';
    default:
      return 'bg-slate-800 text-slate-300 border-slate-700';
  }
}

function toneTextClasses(tone: MetricStatusTone): string {
  switch (tone) {
    case 'green':
      return 'text-emerald-400';
    case 'yellow':
      return 'text-amber-400';
    case 'red':
      return 'text-red-400';
    default:
      return 'text-white';
  }
}

function ToneIcon({ tone }: { tone: MetricStatusTone }) {
  if (tone === 'green') {
    return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />;
  }
  if (tone === 'yellow') {
    return <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />;
  }
  if (tone === 'red') {
    return <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" aria-hidden="true" />;
  }
  return <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
}

/* ============================================================================
 * LAYER 1 — TOP KPI STRIP (4 HERO CARDS MAX)
 * ============================================================================ */

interface TopHeroKpiStripProps {
  isAdmin: boolean;
  viewPerspective: DealViewPerspective;
  onChangeViewPerspective?: (next: DealViewPerspective) => void;
  actionSlot?: ReactNode;
}

export function TopHeroKpiStrip({
  isAdmin,
  viewPerspective,
  onChangeViewPerspective,
  actionSlot,
}: TopHeroKpiStripProps) {
  const inspector = useMetricInspector();
  if (!inspector) return null;

  const { snapshot } = inspector;
  const effectivePerspective: DealViewPerspective = isAdmin ? viewPerspective : 'buyer';

  const cleanbiTone: MetricStatusTone =
    snapshot.cleanbiScore !== null
      ? snapshot.cleanbiScore >= 80
        ? 'green'
        : snapshot.cleanbiScore >= 65
          ? 'yellow'
          : 'red'
      : snapshot.cleanbiGrade.startsWith('A')
        ? 'green'
        : snapshot.cleanbiGrade.startsWith('B')
          ? 'yellow'
          : 'red';

  const dscrTone: MetricStatusTone =
    snapshot.effectiveDscrTier === 'bankable'
      ? 'green'
      : snapshot.effectiveDscrTier === 'borderline'
        ? 'yellow'
        : 'red';

  const dscrLabel =
    dscrTone === 'green'
      ? 'SBA Bankable'
      : dscrTone === 'yellow'
        ? 'Borderline'
        : 'Below 1.25x';

  const cashFlowTone: MetricStatusTone =
    snapshot.effectiveYear1NetCashFlow > 0 && snapshot.effectiveCashOnCashPercent >= 20
      ? 'green'
      : snapshot.effectiveYear1NetCashFlow >= 0
        ? 'yellow'
        : 'red';

  const activeMultiple =
    snapshot.activeValuationMode === 'ebitda'
      ? snapshot.adjustedEbitdaMultiple
      : snapshot.adjustedMultiple;

  return (
    <section
      aria-label="Layer 1 Top Underwriting KPIs"
      data-testid="layer-1-kpi-strip"
      className="rounded-xl bg-[#0A1628] border border-slate-800 p-4 sm:p-5 text-white space-y-4"
    >
      {/* Top Bar: Active Property + Admin Perspective Switcher + Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-800/90">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#C8A661]">
            <span className="font-bold">Underwriting Command Deck</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-400 normal-case font-sans">
              Click any metric to inspect live formula &amp; SBA benchmarks
            </span>
          </div>
          <div className="text-sm font-semibold text-white truncate mt-0.5">
            {snapshot.propertyLabel}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && onChangeViewPerspective && (
            <div
              role="tablist"
              aria-label="Deal Perspective Mode"
              className="inline-flex rounded-lg bg-[#0F172A] p-0.5 border border-slate-700/80"
            >
              {PERSPECTIVE_TABS.map((opt) => {
                const active = effectivePerspective === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeViewPerspective(opt.id)}
                    className={`min-h-[40px] lg:min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors ${
                      active
                        ? opt.id === 'broker_split'
                          ? 'bg-[#C8A661] text-[#0A1628]'
                          : 'bg-white text-[#0A1628]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
          {actionSlot}
        </div>
      </div>

      {/* 4 Hero KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Hero Card 1: CLEANBI™ Score */}
        <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              CLEANBI™ Score
            </span>
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${toneBadgeClasses(
                cleanbiTone
              )}`}
            >
              {snapshot.cleanbiSynced ? 'GPS Synced' : 'Scenario Band'}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <ClickableMetric
              metricKey="cleanbi_score"
              surface="dark"
              className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums text-white tracking-tight"
              value={
                snapshot.cleanbiScore !== null ? (
                  <>
                    <span>{snapshot.cleanbiGrade}</span>
                    <span className="text-base font-semibold text-[#C8A661] ml-1.5">
                      {snapshot.cleanbiScore}/100
                    </span>
                  </>
                ) : (
                  <span>Grade {snapshot.cleanbiGrade}</span>
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 pt-1 border-t border-slate-800/80">
            <span>Adj. Multiple</span>
            <ClickableMetric
              metricKey="valuation_multiple"
              surface="dark"
              className="font-mono font-bold tabular-nums text-[#C8A661]"
              value={`${activeMultiple.toFixed(2)}x ${snapshot.activeValuationMode.toUpperCase()}`}
            />
          </div>
        </div>

        {/* Hero Card 2: Primary Valuation (Buyer / Seller / Broker Split) */}
        <div className="rounded-lg bg-[#0F172A] border border-[#C8A661]/40 p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#C8A661]">
              {effectivePerspective === 'seller'
                ? 'Target Asking Price'
                : effectivePerspective === 'broker_split'
                  ? 'Target Ask vs. Max SBA'
                  : 'Max SBA-Bankable Offer'}
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 whitespace-nowrap">
              {effectivePerspective === 'seller'
                ? 'Seller BOV'
                : effectivePerspective === 'broker_split'
                  ? 'Broker Split'
                  : 'Buyer Ceiling'}
            </span>
          </div>

          {effectivePerspective === 'broker_split' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Target Ask
                </div>
                <ClickableMetric
                  metricKey="target_asking_price"
                  surface="dark"
                  className="text-lg font-extrabold font-mono tabular-nums text-white"
                  value={fmtUsd(snapshot.recommendedAskingPrice)}
                />
              </div>
              <div className="min-w-0 border-l border-slate-800 pl-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Max SBA
                </div>
                <ClickableMetric
                  metricKey="max_sba_offer"
                  surface="dark"
                  className="text-lg font-extrabold font-mono tabular-nums text-[#C8A661]"
                  value={fmtUsd(snapshot.maxSbaBankableOffer)}
                />
              </div>
            </div>
          ) : effectivePerspective === 'seller' ? (
            <div>
              <ClickableMetric
                metricKey="target_asking_price"
                surface="dark"
                className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums text-white tracking-tight"
                value={fmtUsd(snapshot.recommendedAskingPrice)}
              />
            </div>
          ) : (
            <div>
              <ClickableMetric
                metricKey="max_sba_offer"
                surface="dark"
                className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums text-white tracking-tight"
                value={fmtUsd(snapshot.maxSbaBankableOffer)}
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 pt-1 border-t border-slate-800/80">
            <span>
              {effectivePerspective === 'broker_split'
                ? 'Valuation Spread'
                : effectivePerspective === 'seller'
                  ? 'Verified Earnings'
                  : 'Current Ask'}
            </span>
            {effectivePerspective === 'broker_split' ? (
              <span className="font-mono font-bold tabular-nums text-slate-200">
                {fmtSignedUsd(snapshot.valuationSpread)}
              </span>
            ) : effectivePerspective === 'seller' ? (
              <ClickableMetric
                metricKey="sde_ebitda"
                surface="dark"
                className="font-mono font-bold tabular-nums text-slate-200"
                value={`${fmtUsd(snapshot.activeEarningsBasis)}/yr`}
              />
            ) : (
              <span className="font-mono font-bold tabular-nums text-slate-200">
                {fmtUsd(snapshot.askingPrice)}
              </span>
            )}
          </div>
        </div>

        {/* Hero Card 3: SBA DSCR */}
        <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              SBA DSCR
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${toneBadgeClasses(
                dscrTone
              )}`}
            >
              <ToneIcon tone={dscrTone} />
              <span>{dscrLabel}</span>
            </span>
          </div>

          <div>
            <ClickableMetric
              metricKey="dscr"
              surface="dark"
              className={`text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums tracking-tight ${toneTextClasses(
                dscrTone
              )}`}
              value={`${snapshot.effectiveDscr.toFixed(2)}x`}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 pt-1 border-t border-slate-800/80">
            <span>{snapshot.activeValuationMode === 'ebitda' ? 'Annual EBITDA' : 'Annual SDE'}</span>
            <ClickableMetric
              metricKey="sde_ebitda"
              surface="dark"
              className="font-mono font-bold tabular-nums text-slate-200"
              value={`${fmtUsd(snapshot.activeEarningsBasis)}/yr`}
            />
          </div>
        </div>

        {/* Hero Card 4: Year-1 Net Cash Flow + True Cash to Close */}
        <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Year-1 Net Cash Flow
            </span>
            <span
              className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold tabular-nums whitespace-nowrap ${toneBadgeClasses(
                cashFlowTone
              )}`}
            >
              {snapshot.effectiveCashOnCashPercent.toFixed(1)}% CoC
            </span>
          </div>

          <div>
            <ClickableMetric
              metricKey="year_1_cash_flow"
              surface="dark"
              className={`text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums tracking-tight ${
                snapshot.effectiveYear1NetCashFlow >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
              value={`${fmtSignedUsd(snapshot.effectiveYear1NetCashFlow)}/yr`}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 pt-1 border-t border-slate-800/80">
            <span>True Cash to Close</span>
            <ClickableMetric
              metricKey="true_cash_to_close"
              surface="dark"
              className="font-mono font-bold tabular-nums text-[#C8A661]"
              value={fmtUsd(snapshot.trueCashToClose)}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * LAYER 2 — TWO HIGH-IMPACT CHARTS (WATERFALL + EXPENSE & MARGIN DONUT)
 * ============================================================================ */

function waterfallBarColor(kind: WaterfallStepDatum['kind']): string {
  switch (kind) {
    case 'revenue':
      return '#C8A661';
    case 'expense':
      return '#64748B';
    case 'debt':
      return '#F59E0B';
    case 'net_positive':
      return '#10B981';
    case 'net_negative':
      return '#EF4444';
  }
}

interface WaterfallTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: WaterfallStepDatum }>;
}

function WaterfallChartTooltip({ active, payload }: WaterfallTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-lg bg-[#0A1628] border border-slate-700 px-3 py-2 text-xs text-white shadow-xl space-y-1">
      <div className="font-bold text-[#C8A661]">{item.step}</div>
      <div className="font-mono font-bold tabular-nums text-white">{item.detail}</div>
      <div className="text-[11px] font-mono tabular-nums text-slate-400">
        Running Balance: {fmtSignedUsd(item.runningAfter)}/mo
      </div>
    </div>
  );
}

interface DonutTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ExpenseDonutDatum }>;
}

function DonutChartTooltip({ active, payload }: DonutTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-lg bg-[#0A1628] border border-slate-700 px-3 py-2 text-xs text-white shadow-xl space-y-1">
      <div className="font-bold text-white">{item.label}</div>
      <div className="font-mono font-bold tabular-nums text-[#C8A661]">
        {item.actualPercent.toFixed(1)}% ({fmtSignedUsd(item.monthlyDollars)}/mo)
      </div>
      <div className="text-[11px] text-slate-300">{item.guardrailNote}</div>
    </div>
  );
}

export function DealAnalyticsChartsRow() {
  const inspector = useMetricInspector();
  if (!inspector) return null;

  const { snapshot, openMetric } = inspector;
  const waterfallData = buildMonthlyWaterfallChartData(snapshot);
  const donutData = buildExpenseMarginDonutData(snapshot);
  const donutRenderData = donutData.filter((d) => d.value > 0);
  const netMarginSlice = donutData.find((d) => d.id === 'net_margin');

  return (
    <section
      aria-label="Layer 2 Financial Analytics Charts"
      data-testid="layer-2-charts"
      className="grid grid-cols-1 lg:grid-cols-2 gap-4"
    >
      {/* Chart 1: Monthly Cash-Flow Waterfall */}
      <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-4 sm:p-5 text-white flex flex-col justify-between gap-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <BarChart3 className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              <h3>Monthly Cash-Flow Waterfall</h3>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Gross Revenue → Rent → Utilities → Maint/Payroll → SBA Debt → Net Cash Flow
            </p>
          </div>
          <ClickableMetric
            metricKey="year_1_cash_flow"
            surface="dark"
            className={`text-xs font-mono font-bold tabular-nums ${
              snapshot.effectiveMonthlyNetCashFlow >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
            value={`${fmtSignedUsd(snapshot.effectiveMonthlyNetCashFlow)}/mo Net`}
          />
        </div>

        <div className="h-[245px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart
              data={waterfallData}
              margin={{ top: 10, right: 8, left: 0, bottom: 4 }}
              barCategoryGap="22%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
              <XAxis
                dataKey="shortStep"
                tick={{ fill: '#CBD5E1', fontSize: 11 }}
                axisLine={{ stroke: '#334155' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={54}
                tickFormatter={(v: number) => {
                  const abs = Math.abs(v);
                  const sign = v < 0 ? '-' : '';
                  return abs >= 1000 ? `${sign}$${(abs / 1000).toFixed(0)}k` : `${sign}$${abs}`;
                }}
              />
              <ReferenceLine y={0} stroke="#475569" strokeWidth={1} />
              <Tooltip
                content={<WaterfallChartTooltip />}
                cursor={{ fill: 'rgba(200, 166, 97, 0.08)' }}
              />
              <Bar
                dataKey="range"
                radius={[4, 4, 4, 4]}
                isAnimationActive={false}
                onClick={(barData) => {
                  const payload = (barData as { payload?: WaterfallStepDatum })?.payload;
                  if (payload?.metricKey) {
                    openMetric(payload.metricKey);
                  }
                }}
                className="cursor-pointer"
              >
                {waterfallData.map((entry) => (
                  <Cell key={entry.step} fill={waterfallBarColor(entry.kind)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#C8A661]" aria-hidden="true" />
              Gross
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-500" aria-hidden="true" />
              OpEx
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
              SBA Debt
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
              Net CF
            </span>
          </div>
          <span className="font-mono tabular-nums text-slate-300">
            Gross {fmtUsd(snapshot.monthlyGrossTotal)}/mo
          </span>
        </div>
      </div>

      {/* Chart 2: Expense & Margin Donut */}
      <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-4 sm:p-5 text-white flex flex-col justify-between gap-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <PieChartIcon className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              <h3>Expense &amp; Margin Donut</h3>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Benchmarked against the 20% Rent &amp; 21% Utility SBA guardrails
            </p>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-300">
            100% of Gross
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
          {/* Donut Ring */}
          <div className="sm:col-span-5 relative h-[215px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <Pie
                  data={donutRenderData}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={2}
                  stroke="#0A1628"
                  strokeWidth={2}
                  isAnimationActive={false}
                  onClick={(_, index) => {
                    const slice = donutRenderData[index];
                    if (slice?.metricKey) {
                      openMetric(slice.metricKey);
                    }
                  }}
                  className="cursor-pointer"
                >
                  {donutRenderData.map((entry) => (
                    <Cell key={entry.id} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<DonutChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            {/* Center KPI Callout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] uppercase tracking-wider text-slate-400">
                Net Margin
              </span>
              <span
                className={`text-lg font-extrabold font-mono tabular-nums ${
                  (netMarginSlice?.actualPercent ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {(netMarginSlice?.actualPercent ?? 0).toFixed(1)}%
              </span>
            </div>
          </div>

          {/* Interactive Guardrail Breakdown Rows */}
          <div className="sm:col-span-7 space-y-2 min-w-0">
            {donutData.map((slice) => (
              <div
                key={slice.id}
                className="rounded-lg bg-[#0F172A] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {slice.label}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {slice.guardrailNote}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <ClickableMetric
                    metricKey={slice.metricKey}
                    surface="dark"
                    className="text-xs font-mono font-bold tabular-nums text-white"
                    value={`${slice.actualPercent.toFixed(1)}%`}
                  />
                  <div className="text-[10px] font-mono tabular-nums text-slate-400">
                    {fmtSignedUsd(slice.monthlyDollars)}/mo
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * LAYER 3 — PINNED 4 SBA GUARDRAIL BADGES + 3 CLEAN CONTROL TABS
 * ============================================================================ */

interface SbaGuardrailCompactStripProps {
  activeTab: DashboardControlTab;
  onSelectTab: (tab: DashboardControlTab) => void;
}

export function SbaGuardrailCompactStrip({
  activeTab,
  onSelectTab,
}: SbaGuardrailCompactStripProps) {
  const inspector = useMetricInspector();
  if (!inspector) return null;

  const { snapshot } = inspector;

  const guardrailAlertCount =
    (snapshot.rentTone === 'red' ? 1 : 0) +
    (snapshot.utilityTone === 'red' ? 1 : 0) +
    (snapshot.leaseHardStopTriggered ? 1 : 0);

  const equipmentAlertCount =
    (snapshot.assetFloorTriggered ? 1 : 0) +
    (snapshot.fiveYearRetoolCapexLiability > 125_000 ? 1 : 0);

  const badges: Array<{
    key: 'rent_to_revenue' | 'utility_variance' | 'lease_horizon' | 'asset_floor';
    label: string;
    value: string;
    sub: string;
    tone: MetricStatusTone;
  }> = [
    {
      key: 'rent_to_revenue',
      label: 'Rent-to-Rev',
      value: snapshot.realEstateIncluded
        ? 'Owned RE'
        : `${snapshot.rentToRevenuePercent.toFixed(1)}%`,
      sub: snapshot.realEstateIncluded ? '0% Landlord Risk' : 'Target ≤ 20%',
      tone: snapshot.realEstateIncluded ? 'green' : snapshot.rentTone,
    },
    {
      key: 'utility_variance',
      label: 'Utility Check',
      value: `${snapshot.utilityToRevenuePercent.toFixed(1)}%`,
      sub: `21% Avg (${snapshot.utilityVariancePercent >= 0 ? '+' : ''}${snapshot.utilityVariancePercent.toFixed(0)}%)`,
      tone: snapshot.utilityTone,
    },
    {
      key: 'lease_horizon',
      label: '10-Yr Lease',
      value: snapshot.realEstateIncluded
        ? 'Owned RE'
        : `${snapshot.leaseEstimatedYears} yrs`,
      sub: snapshot.leaseHardStopTriggered ? 'SBA Hard Stop' : 'SBA Compliant',
      tone: snapshot.leaseTone,
    },
    {
      key: 'asset_floor',
      label: 'Asset Floor',
      value: fmtUsd(snapshot.assetFloorValue),
      sub: snapshot.assetFloorTriggered ? 'Turnaround Floor' : 'No Double-Count',
      tone: snapshot.assetFloorTriggered ? 'yellow' : 'green',
    },
  ];

  const tabs: Array<{
    id: DashboardControlTab;
    label: string;
    icon: typeof Sliders;
    badgeCount: number;
  }> = [
    { id: 'deal_financing', label: 'Deal & Financing', icon: Sliders, badgeCount: 0 },
    {
      id: 'equipment_retool',
      label: 'Equipment & Retool',
      icon: Wrench,
      badgeCount: equipmentAlertCount,
    },
    {
      id: 'sba_guardrails',
      label: 'SBA Guardrails',
      icon: ShieldAlert,
      badgeCount: guardrailAlertCount,
    },
  ];

  return (
    <div
      data-testid="layer-3-guardrail-and-tabs"
      className="space-y-3"
    >
      {/* Compact Horizontal 4-Badge SBA Guardrail Strip */}
      <section
        aria-label="4 SBA Guardrail Badges"
        className="rounded-xl bg-[#0A1628] border border-slate-800 p-3 text-white"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {badges.map((b) => (
            <div
              key={b.key}
              className={`rounded-lg px-3 py-2.5 border flex items-center justify-between gap-2 min-w-0 ${toneBadgeClasses(
                b.tone
              )}`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
                  <ToneIcon tone={b.tone} />
                  <span className="truncate">{b.label}</span>
                </div>
                <div className="text-[10px] opacity-80 truncate mt-0.5">{b.sub}</div>
              </div>
              <ClickableMetric
                metricKey={b.key}
                surface="dark"
                className="font-mono text-sm font-extrabold tabular-nums text-white shrink-0"
                value={b.value}
              />
            </div>
          ))}
        </div>

        {/* Secondary Fleet & Multiple Quick-Inspect Row */}
        <div className="mt-2.5 pt-2.5 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px] text-slate-300 px-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span className="text-slate-400">Depreciated FMV:</span>
              <ClickableMetric
                metricKey="depreciated_fmv"
                surface="dark"
                className="font-mono font-bold tabular-nums text-white"
                value={fmtUsd(snapshot.depreciatedEquipmentFmv)}
              />
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-slate-400">5-Yr Retool CapEx:</span>
              <ClickableMetric
                metricKey="retool_capex"
                surface="dark"
                className={`font-mono font-bold tabular-nums ${
                  snapshot.fiveYearRetoolCapexLiability > 0 ? 'text-amber-300' : 'text-emerald-300'
                }`}
                value={fmtUsd(snapshot.fiveYearRetoolCapexLiability)}
              />
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Select a control tab below to adjust inputs
          </span>
        </div>
      </section>

      {/* 3 Clean Progressive Disclosure Control Tabs */}
      <div
        role="tablist"
        aria-label="Underwriting Control Categories"
        className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1.5 rounded-xl bg-[#0A1628] border border-slate-800"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-control-tab={t.id}
              onClick={() => onSelectTab(t.id)}
              className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#C8A661] text-[#0A1628]'
                  : 'text-slate-300 hover:text-white hover:bg-[#0F172A]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.label}</span>
              {t.badgeCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-extrabold ${
                    active ? 'bg-[#0A1628] text-[#C8A661]' : 'bg-red-500/20 text-red-300'
                  }`}
                >
                  {t.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
