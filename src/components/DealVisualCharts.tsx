/**
 * WashBizHub Ultra-Modern Institutional Data Graphics Suite.
 * Includes:
 * - DscrGaugeDial: Precision semicircular lender DSCR dial (Red <1.15x, Amber 1.15-1.24x, Emerald 1.25x+)
 * - FiveYearEquityAreaChart: Recharts AreaChart comparing As-Is vs. Value-Add / Retool 5-year growth
 * - ExpenseWaterfallBar: Interactive Monthly Revenue-to-SDE & Debt Service breakdown bar + ledger
 * - CleanbiRadialDial: Clean radial score dial for CLEANBI™ reports
 */

import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ExpenseWaterfallSegment,
  FiveYearGrowthPoint,
} from '../engines/deal-simulator-pro';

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
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return `${sign}$${Math.round(abs)}`;
}

// ============================================================================
// 1. LIVE LENDER DSCR GAUGE / DIAL
// ============================================================================

interface DscrGaugeDialProps {
  dscr: number;
  compact?: boolean;
  subtitle?: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 180) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArcFlag = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function DscrGaugeDial({ dscr, compact = false, subtitle }: DscrGaugeDialProps) {
  // Map DSCR range [0.50x .. 2.00x] -> angle [0° .. 180°]
  const minVal = 0.5;
  const maxVal = 2.0;
  const clamped = Math.min(maxVal, Math.max(minVal, Number.isFinite(dscr) ? dscr : 0.5));
  const valueToDeg = (v: number) => ((v - minVal) / (maxVal - minVal)) * 180;

  const angle = valueToDeg(clamped);
  const redEnd = valueToDeg(1.15); // 78°
  const amberEnd = valueToDeg(1.25); // 90°

  const cx = 120;
  const cy = 108;
  const r = 84;
  const needleLen = 68;
  const needleTip = polarToCartesian(cx, cy, needleLen, angle);

  const tier =
    dscr >= 1.25 ? 'bankable' : dscr >= 1.15 ? 'borderline' : 'high_risk';

  const statusMeta =
    tier === 'bankable'
      ? {
          label: 'SBA Bankable (1.25x+)',
          textClass: 'text-emerald-700',
          bgClass: 'bg-emerald-50 border-emerald-200',
          accentHex: '#059669',
        }
      : tier === 'borderline'
        ? {
            label: 'Borderline (1.15x–1.24x)',
            textClass: 'text-amber-700',
            bgClass: 'bg-amber-50 border-amber-200',
            accentHex: '#D97706',
          }
        : {
            label: 'Below Lender Floor (<1.15x)',
            textClass: 'text-red-700',
            bgClass: 'bg-red-50 border-red-200',
            accentHex: '#DC2626',
          };

  return (
    <div
      className={`flex flex-col items-center justify-center ${compact ? 'py-1' : 'py-2'}`}
      aria-label={`Lender DSCR ${dscr.toFixed(2)}x — ${statusMeta.label}`}
    >
      <svg
        viewBox="0 0 240 132"
        className={compact ? 'w-full max-w-[205px] h-auto' : 'w-full max-w-[240px] h-auto'}
        role="img"
        aria-hidden="true"
      >
        {/* Track Background */}
        <path
          d={describeArc(cx, cy, r, 0, 180)}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth={14}
          strokeLinecap="butt"
        />

        {/* Red Zone (< 1.15x) */}
        <path
          d={describeArc(cx, cy, r, 0, redEnd - 1.5)}
          fill="none"
          stroke="#DC2626"
          strokeWidth={14}
          strokeLinecap="butt"
          opacity={tier === 'high_risk' ? 1 : 0.35}
        />

        {/* Amber Zone (1.15x - 1.24x) */}
        <path
          d={describeArc(cx, cy, r, redEnd + 0.5, amberEnd - 1)}
          fill="none"
          stroke="#D97706"
          strokeWidth={14}
          strokeLinecap="butt"
          opacity={tier === 'borderline' ? 1 : 0.4}
        />

        {/* Emerald Zone (1.25x+) */}
        <path
          d={describeArc(cx, cy, r, amberEnd + 1, 180)}
          fill="none"
          stroke="#059669"
          strokeWidth={14}
          strokeLinecap="butt"
          opacity={tier === 'bankable' ? 1 : 0.35}
        />

        {/* Threshold Tick Labels */}
        <text x="20" y="124" fontSize="9" fill="#64748B" fontFamily="IBM Plex Mono, monospace">
          0.50x
        </text>
        <text
          x="120"
          y="14"
          textAnchor="middle"
          fontSize="9"
          fontWeight="600"
          fill="#1B365D"
          fontFamily="IBM Plex Mono, monospace"
        >
          1.25x SBA
        </text>
        <text
          x="220"
          y="124"
          textAnchor="end"
          fontSize="9"
          fill="#64748B"
          fontFamily="IBM Plex Mono, monospace"
        >
          2.00x+
        </text>

        {/* Precision Needle */}
        <line
          x1={cx}
          y1={cy}
          x2={needleTip.x}
          y2={needleTip.y}
          stroke="#1B365D"
          strokeWidth={3}
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r={6} fill="#1B365D" />
        <circle cx={cx} cy={cy} r={2.5} fill="#FFFFFF" />
      </svg>

      <div className="-mt-3 text-center space-y-1">
        <div
          className={`font-mono font-extrabold tabular-nums tracking-tight ${
            compact ? 'text-2xl' : 'text-3xl'
          } text-[#1B365D]`}
        >
          {dscr >= 9.9 ? 'No Debt' : `${dscr.toFixed(2)}x`}
        </div>
        <div
          className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded border ${statusMeta.bgClass} ${statusMeta.textClass}`}
        >
          {statusMeta.label}
        </div>
        {subtitle && (
          <div className="text-[11px] text-slate-500 pt-0.5">{subtitle}</div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 2. 5-YEAR CUMULATIVE CASH FLOW & EQUITY GROWTH AREA CHART
// ============================================================================

interface FiveYearEquityAreaChartProps {
  data: FiveYearGrowthPoint[];
}

export function FiveYearEquityAreaChart({ data }: FiveYearEquityAreaChartProps) {
  const [metricMode, setMetricMode] = useState<'equity' | 'cashflow'>('equity');

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#1B365D]">
            5-Year Cumulative Cash Flow &amp; Equity Growth
          </h3>
          <p className="text-xs text-slate-500">
            Compares <span className="font-semibold text-[#2BB3A3]">Value-Add / Retool</span> vs.{' '}
            <span className="font-semibold text-[#1B365D]">As-Is Acquisition</span> (principal paydown + cash flow + exit multiple)
          </p>
        </div>

        <div
          className="inline-flex items-center p-0.5 bg-[#F4F7FA] border border-slate-200 rounded-md"
          role="tablist"
          aria-label="5-year chart metric"
        >
          <button
            type="button"
            role="tab"
            aria-selected={metricMode === 'equity'}
            onClick={() => setMetricMode('equity')}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
              metricMode === 'equity'
                ? 'bg-[#1B365D] text-white'
                : 'text-slate-600 hover:text-[#1B365D]'
            }`}
          >
            Total Equity
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={metricMode === 'cashflow'}
            onClick={() => setMetricMode('cashflow')}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
              metricMode === 'cashflow'
                ? 'bg-[#1B365D] text-white'
                : 'text-slate-600 hover:text-[#1B365D]'
            }`}
          >
            Cum. Cash Flow
          </button>
        </div>
      </div>

      <div className="h-[260px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
          >
            <defs>
              <linearGradient id="wbhValueAddFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2BB3A3" stopOpacity={0.34} />
                <stop offset="95%" stopColor="#2BB3A3" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="wbhAsIsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#1B365D" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#1B365D" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#64748B' }}
              axisLine={{ stroke: '#CBD5E1' }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v) => fmtShortUsd(Number(v))}
              tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
              axisLine={false}
              tickLine={false}
              width={62}
            />
            <Tooltip
              formatter={(value: unknown, name: unknown) => [
                fmtUsd(Number(value ?? 0)),
                String(name ?? ''),
              ]}
              contentStyle={{
                backgroundColor: '#FFFFFF',
                borderColor: '#CBD5E1',
                borderRadius: '8px',
                fontSize: '12px',
                boxShadow: '0 8px 20px -4px rgba(15, 23, 42, 0.12)',
              }}
              labelStyle={{ fontWeight: 700, color: '#1B365D', marginBottom: 4 }}
            />
            <Area
              type="monotone"
              dataKey={
                metricMode === 'equity'
                  ? 'valueAddTotalEquity'
                  : 'valueAddCumulativeCashFlow'
              }
              name="Value-Add / Retool"
              stroke="#2BB3A3"
              strokeWidth={2.5}
              fillOpacity={1}
              fill="url(#wbhValueAddFill)"
              activeDot={{ r: 5, fill: '#2BB3A3', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
            <Area
              type="monotone"
              dataKey={
                metricMode === 'equity'
                  ? 'asIsTotalEquity'
                  : 'asIsCumulativeCashFlow'
              }
              name="As-Is Acquisition"
              stroke="#1B365D"
              strokeWidth={2}
              strokeDasharray="5 3"
              fillOpacity={1}
              fill="url(#wbhAsIsFill)"
              activeDot={{ r: 4, fill: '#1B365D', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
            <span className="w-3 h-0.5 bg-[#2BB3A3] inline-block" aria-hidden="true" />
            Value-Add / Retool
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
            <span className="w-3 h-0.5 bg-[#1B365D] inline-block" aria-hidden="true" />
            As-Is Baseline
          </span>
        </div>
        {data.length >= 6 && (
          <div className="font-mono tabular-nums text-slate-600">
            Yr-5 Spread:{' '}
            <strong className="text-[#2BB3A3]">
              +{fmtUsd(
                (metricMode === 'equity'
                  ? data[5].valueAddTotalEquity - data[5].asIsTotalEquity
                  : data[5].valueAddCumulativeCashFlow - data[5].asIsCumulativeCashFlow)
              )}
            </strong>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. MONTHLY REVENUE-TO-SDE WATERFALL / EXPENSE BREAKDOWN BAR
// ============================================================================

interface ExpenseWaterfallBarProps {
  monthlyGross: number;
  monthlySde: number;
  segments: ExpenseWaterfallSegment[];
  compact?: boolean;
}

export function ExpenseWaterfallBar({
  monthlyGross,
  monthlySde,
  segments,
  compact = false,
}: ExpenseWaterfallBarProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const positiveSegments = segments.filter((s) => s.monthlyAmount > 0);
  const totalDisplayed = positiveSegments.reduce((sum, s) => sum + s.monthlyAmount, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#1B365D]">
            Monthly Revenue-to-SDE &amp; Cash Flow Waterfall
          </div>
          {!compact && (
            <div className="text-[11px] text-slate-500">
              How every dollar of {fmtUsd(monthlyGross)}/mo gross splits across OpEx, Debt Service &amp; Owner Take-Home
            </div>
          )}
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600">
          Monthly SDE:{' '}
          <strong className="text-[#1B365D]">{fmtUsd(monthlySde)}/mo</strong>
        </div>
      </div>

      {/* Stacked Horizontal Proportion Bar */}
      <div
        className="w-full h-5 rounded-md overflow-hidden bg-slate-100 flex border border-slate-200"
        role="img"
        aria-label="Monthly expense and cash flow allocation bar"
      >
        {totalDisplayed > 0 ? (
          positiveSegments.map((seg) => {
            const widthPct = (seg.monthlyAmount / totalDisplayed) * 100;
            const isDimmed = hoveredId !== null && hoveredId !== seg.id;
            return (
              <div
                key={seg.id}
                onMouseEnter={() => setHoveredId(seg.id)}
                onMouseLeave={() => setHoveredId(null)}
                style={{
                  width: `${Math.max(1.5, widthPct)}%`,
                  backgroundColor: seg.color,
                  opacity: isDimmed ? 0.45 : 1,
                }}
                title={`${seg.label}: ${fmtUsd(seg.monthlyAmount)}/mo (${seg.percentOfGross}%)`}
                className="h-full transition-opacity duration-150 cursor-default"
              />
            );
          })
        ) : (
          <div className="w-full h-full bg-slate-200" />
        )}
      </div>

      {/* Interactive Tabular Ledger */}
      <div className={`grid ${compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'} gap-2`}>
        {segments.map((seg) => {
          const isHighlighted = hoveredId === seg.id;
          return (
            <div
              key={seg.id}
              onMouseEnter={() => setHoveredId(seg.id)}
              onMouseLeave={() => setHoveredId(null)}
              className={`rounded-md px-2.5 py-2 border transition-colors ${
                isHighlighted
                  ? 'border-[#1B365D] bg-[#F4F7FA]'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: seg.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{seg.label}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {seg.percentOfGross}%
                </span>
              </div>
              <div
                className={`mt-0.5 text-xs font-bold font-mono tabular-nums ${
                  seg.id === 'net_cash_flow' && seg.monthlyAmount < 0
                    ? 'text-red-700'
                    : seg.id === 'net_cash_flow'
                      ? 'text-emerald-700'
                      : 'text-[#1B365D]'
                }`}
              >
                {fmtUsd(seg.monthlyAmount)}
                <span className="text-[10px] font-normal text-slate-400">/mo</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 4. CLEANBI™ RADIAL SCORE DIAL
// ============================================================================

interface CleanbiRadialDialProps {
  score: number;
  grade: string;
  label: string;
  color: string;
}

export function CleanbiRadialDial({
  score,
  grade,
  label,
  color,
}: CleanbiRadialDialProps) {
  const clamped = Math.min(100, Math.max(0, score));
  const r = 42;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-24 h-24 shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="9"
          />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-extrabold font-mono tabular-nums text-white leading-none">
            {grade}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-white/75 mt-0.5">
            {clamped}/100
          </span>
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-xs text-white/70">CLEANBI™ Composite Index</div>
        <div className="text-lg font-bold text-white leading-tight mt-0.5">{label}</div>
      </div>
    </div>
  );
}
