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
  LabelList,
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-800/90">
        <div className="flex-1 min-w-0">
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
                {snapshot.askingPrice > 0 ? fmtUsd(snapshot.askingPrice) : 'Not provided'}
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

function fmtCompactBarDollar(value: number, forceSign = false): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : forceSign && value > 0 ? '+' : '';
  if (abs === 0) return '$0';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}$${m >= 10 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const rounded = Math.round(k * 10) / 10;
    return `${sign}$${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

function fmtYAxisDollar(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs === 0) return '$0';
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const rounded = Math.round(k * 10) / 10;
    return `${sign}$${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

function waterfallBarValueColor(kind: WaterfallStepDatum['kind'], isZero: boolean): string {
  if (isZero) return '#94A3B8';
  switch (kind) {
    case 'revenue':
      return '#E5C787';
    case 'expense':
      return '#CBD5E1';
    case 'debt':
      return '#FCD34D';
    case 'net_positive':
      return '#34D399';
    case 'net_negative':
      return '#F87171';
  }
}

function waterfallBarFillId(kind: WaterfallStepDatum['kind']): string {
  switch (kind) {
    case 'revenue':
      return 'url(#wbhWaterfallGross)';
    case 'expense':
      return 'url(#wbhWaterfallOpex)';
    case 'debt':
      return 'url(#wbhWaterfallDebt)';
    case 'net_positive':
      return 'url(#wbhWaterfallNetPos)';
    case 'net_negative':
      return 'url(#wbhWaterfallNetNeg)';
  }
}

function splitWaterfallTickLines(step: string, realEstateIncluded: boolean): [string, string] {
  switch (step) {
    case 'Gross Revenue':
      return ['Gross', 'Revenue'];
    case 'Rent':
      return realEstateIncluded ? ['Rent', '(Owned RE)'] : ['Monthly', 'Rent'];
    case 'Utilities':
      return ['Utilities', '(E/G/W)'];
    case 'Maint/Payroll':
      return ['Maint &', 'Payroll'];
    case 'SBA Debt':
      return ['SBA Debt', 'Service'];
    case 'Net Cash Flow':
      return ['Net Cash', 'Flow'];
    default:
      return [step, ''];
  }
}

interface WaterfallTickProps {
  x?: number;
  y?: number;
  payload?: { value?: string };
  realEstateIncluded: boolean;
}

function WaterfallXAxisTick({ x = 0, y = 0, payload, realEstateIncluded }: WaterfallTickProps) {
  const [line1, line2] = splitWaterfallTickLines(payload?.value ?? '', realEstateIncluded);
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={13}
        textAnchor="middle"
        fill="#E2E8F0"
        fontSize={11}
        fontWeight={600}
      >
        {line1}
      </text>
      {line2 && (
        <text
          x={0}
          y={26}
          textAnchor="middle"
          fill="#94A3B8"
          fontSize={10}
          fontWeight={500}
        >
          {line2}
        </text>
      )}
    </g>
  );
}

interface WaterfallBarShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: WaterfallStepDatum;
}

/**
 * Renders crisp rounded bars with a guaranteed minimum visible pill height and
 * a dashed zero-marker bar whenever a waterfall step (e.g. Owned RE Rent) equals $0,
 * so no column ever disappears into an unexplained blank gap.
 */
function WaterfallBarShape({ x = 0, y = 0, width = 0, height = 0, payload }: WaterfallBarShapeProps) {
  if (!payload || width <= 0) return null;
  const isZero = Math.abs(payload.delta) < 0.5;
  const barWidth = Math.max(12, Math.min(width, 54));
  const barX = x + (width - barWidth) / 2;

  if (isZero) {
    return (
      <g>
        <line
          x1={barX}
          y1={y}
          x2={barX + barWidth}
          y2={y}
          stroke="#64748B"
          strokeWidth={2}
          strokeDasharray="4 3"
          strokeLinecap="round"
        />
        <circle cx={barX + barWidth / 2} cy={y} r={3} fill="#94A3B8" />
      </g>
    );
  }

  const rawTop = height >= 0 ? y : y + height;
  const absH = Math.abs(height);
  const clampedH = Math.max(absH, 6);
  const drawY = absH < 6 ? rawTop - (6 - absH) / 2 : rawTop;
  const fill = waterfallBarFillId(payload.kind);
  const stroke =
    payload.kind === 'revenue'
      ? '#E5C787'
      : payload.kind === 'debt'
        ? '#FBBF24'
        : payload.kind === 'net_positive'
          ? '#34D399'
          : payload.kind === 'net_negative'
            ? '#F87171'
            : '#94A3B8';

  return (
    <rect
      x={barX}
      y={drawY}
      width={barWidth}
      height={clampedH}
      rx={4}
      ry={4}
      fill={fill}
      stroke={stroke}
      strokeOpacity={0.35}
      strokeWidth={1}
    />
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

  // Compute generous Y-axis bounds (+20% top headroom) so bar value labels never clip at top
  const allPoints = waterfallData.flatMap((d) => d.range);
  const rawMax = Math.max(1_000, ...allPoints);
  const rawMin = Math.min(0, ...allPoints);
  const paddedMax = Math.ceil((rawMax * 1.2) / 1_000) * 1_000;
  const paddedMin = rawMin < 0 ? Math.floor((rawMin * 1.2) / 1_000) * 1_000 : 0;

  return (
    <section
      aria-label="Layer 2 Financial Analytics Charts"
      data-testid="layer-2-charts"
      className="grid grid-cols-1 xl:grid-cols-2 gap-4"
    >
      {/* Chart 1: Monthly Cash-Flow Waterfall */}
      <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-4 sm:p-5 text-white flex flex-col justify-between gap-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <BarChart3 className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
              <h3>Monthly Cash-Flow Waterfall</h3>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              Gross Revenue → Rent → Utilities → Maint &amp; Payroll → SBA Debt → Net Cash Flow
            </p>
          </div>
          <ClickableMetric
            metricKey="year_1_cash_flow"
            surface="dark"
            className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
              snapshot.effectiveMonthlyNetCashFlow >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
            value={`${fmtSignedUsd(snapshot.effectiveMonthlyNetCashFlow)}/mo Net`}
          />
        </div>

        <div className="w-full overflow-x-auto pb-1">
          <div className="h-[290px] min-w-[480px] sm:min-w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={waterfallData}
                margin={{ top: 28, right: 16, left: 4, bottom: 10 }}
                barCategoryGap="18%"
              >
                <defs>
                  <linearGradient id="wbhWaterfallGross" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#DFC07A" />
                    <stop offset="100%" stopColor="#B89246" />
                  </linearGradient>
                  <linearGradient id="wbhWaterfallOpex" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#94A3B8" />
                    <stop offset="100%" stopColor="#64748B" />
                  </linearGradient>
                  <linearGradient id="wbhWaterfallDebt" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FBBF24" />
                    <stop offset="100%" stopColor="#D97706" />
                  </linearGradient>
                  <linearGradient id="wbhWaterfallNetPos" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#34D399" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                  <linearGradient id="wbhWaterfallNetNeg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F87171" />
                    <stop offset="100%" stopColor="#DC2626" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="step"
                  interval={0}
                  height={42}
                  axisLine={{ stroke: '#334155' }}
                  tickLine={false}
                  tick={(props) => (
                    <WaterfallXAxisTick
                      x={Number(props.x)}
                      y={Number(props.y)}
                      payload={props.payload as { value?: string }}
                      realEstateIncluded={snapshot.realEstateIncluded}
                    />
                  )}
                />
                <YAxis
                  domain={[paddedMin, paddedMax]}
                  tick={{
                    fill: '#94A3B8',
                    fontSize: 11,
                    fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                  }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={fmtYAxisDollar}
                />
              <ReferenceLine y={0} stroke="#475569" strokeWidth={1.25} />
              <Tooltip
                content={<WaterfallChartTooltip />}
                cursor={{ fill: 'rgba(200, 166, 97, 0.08)' }}
              />
              <Bar
                dataKey="range"
                isAnimationActive={false}
                shape={<WaterfallBarShape />}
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
                <LabelList
                  dataKey="delta"
                  position="top"
                  content={(labelProps) => {
                    const idx = typeof labelProps.index === 'number' ? labelProps.index : -1;
                    const item = waterfallData[idx];
                    if (!item) return null;
                    const xNum = Number(labelProps.x ?? 0);
                    const wNum = Number(labelProps.width ?? 0);
                    const yNum = Number(labelProps.y ?? 0);
                    const hNum = Number(labelProps.height ?? 0);
                    const topY = Math.min(yNum, yNum + hNum);
                    const isZero = Math.abs(item.delta) < 0.5;
                    const text =
                      isZero && item.step === 'Rent' && snapshot.realEstateIncluded
                        ? '$0 Owned'
                        : item.kind === 'revenue'
                          ? fmtCompactBarDollar(item.delta, false)
                          : item.kind === 'net_positive' || item.kind === 'net_negative'
                            ? fmtCompactBarDollar(item.delta, true)
                            : fmtCompactBarDollar(item.delta, false);
                    return (
                      <text
                        x={xNum + wNum / 2}
                        y={Math.max(13, topY - 9)}
                        textAnchor="middle"
                        fill={waterfallBarValueColor(item.kind, isZero)}
                        fontSize={11}
                        fontWeight={700}
                        fontFamily="Schibsted Grotesk Variable, system-ui, sans-serif"
                      >
                        {text}
                      </text>
                    );
                  }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#C8A661]" aria-hidden="true" />
              Gross
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-400" aria-hidden="true" />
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
          <span className="font-mono tabular-nums text-slate-200 font-medium">
            Gross {fmtUsd(snapshot.monthlyGrossTotal)}/mo
          </span>
        </div>
      </div>

      {/* Chart 2: Expense & Margin Donut */}
      <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-4 sm:p-5 text-white flex flex-col justify-between gap-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <PieChartIcon className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
              <h3>Expense &amp; Margin Donut</h3>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              Benchmarked against the 20% Rent &amp; 21% Utility SBA guardrails
            </p>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-300 shrink-0">
            100% of Gross
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
          {/* Donut Ring */}
          <div className="sm:col-span-5 relative h-[225px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <Pie
                  data={donutRenderData}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={84}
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

          {/* Interactive Guardrail Breakdown Rows (zero truncation) */}
          <div className="sm:col-span-7 space-y-2 min-w-0">
            {donutData.map((slice) => (
              <div
                key={slice.id}
                className="rounded-lg bg-[#0F172A] border border-slate-800 px-3 py-2 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex items-start gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0 mt-1"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white leading-snug">
                      {slice.label}
                    </div>
                    <div className="text-[11px] text-slate-400 leading-snug">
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
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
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
