/**
 * WashBizHub Ultra-Modern Institutional Data Graphics Suite.
 * Includes:
 * - DscrGaugeDial: Precision semicircular lender DSCR dial (Red <1.15x, Amber 1.15-1.24x, Emerald 1.25x+)
 * - FiveYearEquityAreaChart: Recharts AreaChart comparing As-Is vs. Value-Add / Retool 5-year growth
 * - ExpenseWaterfallBar: Interactive Monthly Revenue-to-SDE & Debt Service breakdown bar + ledger
 * - CleanbiRadialDial: Clean radial score dial for CLEANBI™ reports
 */

import { useId, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSpringValue } from '../hooks/useSpringValue';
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
  /** 'horizontal-compact' places the dial side-by-side with the live readout for mobile sticky docks */
  layout?: 'vertical' | 'horizontal-compact';
  subtitle?: string;
  /** True while a connected slider is actively being dragged for snappier tracking & hub feedback */
  isLiveAdjusting?: boolean;
  /** Optional SBA 1.25x max offer price to enable 1-click smooth snap into the green zone */
  sbaTargetPrice?: number;
  /** Optional current asking price to display price delta when over SBA floor */
  currentAskingPrice?: number;
  /** Callback to smoothly snap asking price / offer right to the 1.25x SBA bankable threshold */
  onSnapToSba?: () => void;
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
  const safeEnd = Math.max(startDeg + 0.01, endDeg);
  const start = polarToCartesian(cx, cy, r, safeEnd);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArcFlag = safeEnd - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const DSCR_MAJOR_TICKS = [
  { val: 0.5, label: '0.50x' },
  { val: 0.75, label: '' },
  { val: 1.0, label: '1.00x' },
  { val: 1.25, label: '1.25x SBA' },
  { val: 1.5, label: '1.50x' },
  { val: 1.75, label: '' },
  { val: 2.0, label: '2.00x+' },
];

export function DscrGaugeDial({
  dscr,
  compact = false,
  layout = 'vertical',
  subtitle,
  isLiveAdjusting = false,
  sbaTargetPrice,
  currentAskingPrice,
  onSnapToSba,
}: DscrGaugeDialProps) {
  const uid = useId().replace(/:/g, '');

  // Map DSCR range [0.50x .. 2.00x] -> angle [0° .. 180°]
  const minVal = 0.5;
  const maxVal = 2.0;
  const safeDscr = Number.isFinite(dscr) ? Math.max(0, dscr) : 0;
  const clampedTarget = Math.min(maxVal, Math.max(minVal, safeDscr));
  const valueToDeg = (v: number) => ((v - minVal) / (maxVal - minVal)) * 180;

  // 60fps damped spring interpolation for silky needle, active sweep, and live numeric readout
  const animatedClamped = useSpringValue(clampedTarget, {
    stiffness: isLiveAdjusting ? 380 : 210,
    damping: isLiveAdjusting ? 32 : 24,
    precision: 0.0005,
  });

  const animatedReadout = useSpringValue(Math.min(9.99, safeDscr), {
    stiffness: isLiveAdjusting ? 380 : 220,
    damping: isLiveAdjusting ? 32 : 25,
    precision: 0.002,
  });

  const clampedDeg = Math.min(180, Math.max(0, valueToDeg(animatedClamped)));
  const redEnd = valueToDeg(1.15); // 78°
  const amberEnd = valueToDeg(1.25); // 90°

  const cx = 140;
  const cy = 128;
  const r = 92;
  const innerSweepR = 77;
  const needleLen = 78;

  // Use the live interpolated value for zone highlighting during sweeps so color transitions
  // happen right as the needle crosses 1.15x and 1.25x!
  const visualTier =
    safeDscr >= 9.9
      ? 'bankable'
      : animatedClamped >= 1.25
        ? 'bankable'
        : animatedClamped >= 1.15
          ? 'borderline'
          : 'high_risk';

  const statusMeta =
    visualTier === 'bankable'
      ? {
          shortLabel: safeDscr >= 9.9 ? 'All-Cash Coverage' : 'SBA Bankable',
          fullLabel: 'SBA Bankable (1.25x+)',
          textClass: 'text-emerald-700',
          valueClass: 'text-emerald-800',
          accentHex: '#059669',
          brightHex: '#10B981',
          haloHex: 'rgba(16, 185, 129, 0.22)',
          Icon: CheckCircle2,
        }
      : visualTier === 'borderline'
        ? {
            shortLabel: 'Borderline Coverage',
            fullLabel: 'Borderline (1.15x–1.24x)',
            textClass: 'text-amber-700',
            valueClass: 'text-amber-800',
            accentHex: '#D97706',
            brightHex: '#F59E0B',
            haloHex: 'rgba(245, 158, 11, 0.24)',
            Icon: AlertTriangle,
          }
        : {
            shortLabel: 'Below Lender Floor',
            fullLabel: 'Below Lender Floor (<1.15x)',
            textClass: 'text-red-700',
            valueClass: 'text-red-800',
            accentHex: '#DC2626',
            brightHex: '#EF4444',
            haloHex: 'rgba(239, 68, 68, 0.24)',
            Icon: ShieldAlert,
          };

  const StatusIcon = statusMeta.Icon;

  // Exact SBA floor delta for immediate underwriting clarity
  const sbaDelta = safeDscr - 1.25;
  const cushionText =
    safeDscr >= 9.9
      ? 'Zero debt service'
      : sbaDelta >= 0
        ? `+${sbaDelta.toFixed(2)}x above 1.25x floor`
        : `${sbaDelta.toFixed(2)}x below 1.25x floor`;

  const tipDot = polarToCartesian(cx, cy, innerSweepR, clampedDeg);
  const sbaNotchOuter = polarToCartesian(cx, cy, r + 9, amberEnd);
  const sbaNotchInner = polarToCartesian(cx, cy, r - 9, amberEnd);
  const showSnapAction =
    Boolean(onSnapToSba) &&
    safeDscr < 1.25 &&
    typeof sbaTargetPrice === 'number' &&
    sbaTargetPrice > 0;
  const priceCutNeeded =
    typeof currentAskingPrice === 'number' &&
    typeof sbaTargetPrice === 'number' &&
    currentAskingPrice > sbaTargetPrice
      ? currentAskingPrice - sbaTargetPrice
      : 0;

  // Build 30 calibrated minor ticks (every 0.05x across 0.50x..2.00x)
  const minorTicks: number[] = [];
  for (let i = 0; i <= 30; i += 1) {
    minorTicks.push(i * 6);
  }

  const isHorizontal = layout === 'horizontal-compact';

  return (
    <div
      className={
        isHorizontal
          ? 'flex items-center justify-between gap-3 w-full'
          : `flex flex-col items-center justify-center w-full ${compact ? 'py-0.5' : 'py-1.5'}`
      }
      aria-label={`Lender DSCR ${safeDscr.toFixed(2)}x — ${statusMeta.fullLabel}`}
    >
      <svg
        viewBox="0 0 280 154"
        className={
          isHorizontal
            ? 'w-[144px] sm:w-[168px] shrink-0 h-auto overflow-visible select-none'
            : compact
              ? 'w-full max-w-[238px] h-auto overflow-visible select-none'
              : 'w-full max-w-[280px] h-auto overflow-visible select-none'
        }
        role="img"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`dscr-red-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#B91C1C" />
            <stop offset="65%" stopColor="#DC2626" />
            <stop offset="100%" stopColor="#EF4444" />
          </linearGradient>
          <linearGradient id={`dscr-amber-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
          <linearGradient id={`dscr-green-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="55%" stopColor="#059669" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          <filter id={`dscr-needle-shadow-${uid}`} x="-35%" y="-35%" width="170%" height="170%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="1.8" floodColor="#0A1628" floodOpacity="0.28" />
          </filter>
        </defs>

        {/* Subtle Architectural Outer Bezel Hairline */}
        <path
          d={describeArc(cx, cy, r + 14, 0, 180)}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth={1}
        />

        {/* Calibrated Minor & Major Graduation Ticks */}
        {minorTicks.map((deg) => {
          const isMajor = deg % 30 === 0;
          const isRedAmberBoundary = deg === 78;
          const innerR = isMajor ? r + 9 : r + 11;
          const outerR = r + 14;
          const p1 = polarToCartesian(cx, cy, innerR, deg);
          const p2 = polarToCartesian(cx, cy, outerR, deg);
          return (
            <line
              key={deg}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={
                deg === 90
                  ? '#1B365D'
                  : isRedAmberBoundary
                    ? '#D97706'
                    : isMajor
                      ? '#64748B'
                      : '#CBD5E1'
              }
              strokeWidth={deg === 90 ? 2 : isMajor ? 1.4 : 0.9}
              strokeLinecap="round"
            />
          );
        })}

        {/* Recessed Base Track */}
        <path
          d={describeArc(cx, cy, r, 0, 180)}
          fill="none"
          stroke="#F1F5F9"
          strokeWidth={16}
          strokeLinecap="butt"
        />

        {/* Red Zone (< 1.15x) */}
        <path
          d={describeArc(cx, cy, r, 0, redEnd - 1.2)}
          fill="none"
          stroke={`url(#dscr-red-${uid})`}
          strokeWidth={visualTier === 'high_risk' ? 16 : 13.5}
          strokeLinecap="butt"
          opacity={visualTier === 'high_risk' ? 1 : 0.36}
          style={{ transition: 'opacity 180ms ease, stroke-width 180ms ease' }}
        />

        {/* Yellow / Amber Zone (1.15x – 1.24x) */}
        <path
          d={describeArc(cx, cy, r, redEnd + 0.8, amberEnd - 0.8)}
          fill="none"
          stroke={`url(#dscr-amber-${uid})`}
          strokeWidth={visualTier === 'borderline' ? 16 : 13.5}
          strokeLinecap="butt"
          opacity={visualTier === 'borderline' ? 1 : 0.45}
          style={{ transition: 'opacity 180ms ease, stroke-width 180ms ease' }}
        />

        {/* Green / Emerald Zone (1.25x+) */}
        <path
          d={describeArc(cx, cy, r, amberEnd + 1.2, 180)}
          fill="none"
          stroke={`url(#dscr-green-${uid})`}
          strokeWidth={visualTier === 'bankable' ? 16 : 13.5}
          strokeLinecap="butt"
          opacity={visualTier === 'bankable' ? 1 : 0.36}
          style={{ transition: 'opacity 180ms ease, stroke-width 180ms ease' }}
        />

        {/* Inner Calibrated Track Guide */}
        <path
          d={describeArc(cx, cy, innerSweepR, 0, 180)}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth={3.5}
          strokeLinecap="round"
        />

        {/* Live Spring-Interpolated Active Progress Arc */}
        {clampedDeg > 0.6 && (
          <path
            d={describeArc(cx, cy, innerSweepR, 0, clampedDeg)}
            fill="none"
            stroke={statusMeta.brightHex}
            strokeWidth={4}
            strokeLinecap="round"
          />
        )}

        {/* Luminous Active Tip Dot gliding with the sweep */}
        <circle
          cx={tipDot.x}
          cy={tipDot.y}
          r={isLiveAdjusting ? 4.2 : 3.2}
          fill={statusMeta.accentHex}
          stroke="#FFFFFF"
          strokeWidth={1.5}
        />

        {/* Prominent 1.25x SBA Calibration Threshold Notch */}
        <line
          x1={sbaNotchInner.x}
          y1={sbaNotchInner.y}
          x2={sbaNotchOuter.x}
          y2={sbaNotchOuter.y}
          stroke="#0A1628"
          strokeWidth={2.2}
          strokeLinecap="round"
        />

        {/* Calibrated Scale Labels */}
        {DSCR_MAJOR_TICKS.map((tick) => {
          if (!tick.label) return null;
          const deg = valueToDeg(tick.val);
          if (tick.val === 1.25) {
            return (
              <text
                key={tick.label}
                x={cx}
                y={14}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fill="#0A1628"
                fontFamily="Schibsted Grotesk Variable, system-ui, sans-serif"
              >
                1.25x SBA
              </text>
            );
          }
          if (tick.val === 0.5) {
            return (
              <text
                key={tick.label}
                x={cx - r - 12}
                y={cy + 16}
                textAnchor="start"
                fontSize="9"
                fill="#64748B"
                fontFamily="Schibsted Grotesk Variable, system-ui, sans-serif"
              >
                0.50x
              </text>
            );
          }
          if (tick.val === 2.0) {
            return (
              <text
                key={tick.label}
                x={cx + r + 12}
                y={cy + 16}
                textAnchor="end"
                fontSize="9"
                fill="#64748B"
                fontFamily="Schibsted Grotesk Variable, system-ui, sans-serif"
              >
                2.00x+
              </text>
            );
          }
          const pt = polarToCartesian(cx, cy, r + 24, deg);
          return (
            <text
              key={tick.label}
              x={pt.x}
              y={pt.y + 3}
              textAnchor={deg < 90 ? 'end' : 'start'}
              fontSize="8.5"
              fill="#94A3B8"
              fontFamily="Schibsted Grotesk Variable, system-ui, sans-serif"
            >
              {tick.label}
            </text>
          );
        })}

        {/* Tapered Precision Instrument Needle (smooth GPU rotation around exact hub pivot) */}
        <g
          transform={`rotate(${(clampedDeg - 90).toFixed(2)} ${cx} ${cy})`}
          filter={`url(#dscr-needle-shadow-${uid})`}
        >
          {/* Tapered dark navy needle blade with counterweight tail */}
          <polygon
            points={`${cx - 3.6},${cy + 11} ${cx + 3.6},${cy + 11} ${cx + 1.1},${cy - needleLen} ${cx},${cy - needleLen - 4} ${cx - 1.1},${cy - needleLen}`}
            fill="#0A1628"
          />
          {/* Subtle semantic accent spine down upper half of needle */}
          <line
            x1={cx}
            y1={cy - 18}
            x2={cx}
            y2={cy - needleLen + 4}
            stroke={statusMeta.brightHex}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
        </g>

        {/* Active-Drag Hub Halo (visible ONLY while actively dragging a connected slider) */}
        <circle
          cx={cx}
          cy={cy}
          r={isLiveAdjusting ? 15 : 10}
          fill={statusMeta.haloHex}
          opacity={isLiveAdjusting ? 1 : 0}
          style={{ transition: 'r 160ms ease, opacity 160ms ease' }}
        />

        {/* Layered Precision Center Pivot Cap (Navy + Gold Bezel + Crisp Core) */}
        <circle cx={cx} cy={cy} r={8.5} fill="#0A1628" />
        <circle cx={cx} cy={cy} r={6.2} fill="none" stroke="#C8A661" strokeWidth={1.6} />
        <circle cx={cx} cy={cy} r={3} fill="#FFFFFF" />
      </svg>

      {/* Crisp Unboxed Readout, SBA Cushion Delta & Optional 1-Click SBA Snap */}
      <div
        className={
          isHorizontal
            ? 'min-w-0 flex-1 text-left space-y-1'
            : '-mt-1.5 text-center space-y-1 w-full'
        }
      >
        <div
          className={`flex items-baseline gap-2 ${
            isHorizontal ? 'justify-start flex-wrap' : 'justify-center'
          }`}
        >
          <span
            className={`font-mono font-extrabold tabular-nums tracking-tight leading-none transition-colors duration-150 ${
              isHorizontal
                ? 'text-2xl'
                : compact
                  ? 'text-[26px]'
                  : 'text-3xl'
            } ${statusMeta.valueClass}`}
          >
            {safeDscr >= 9.9 ? 'No Debt' : `${animatedReadout.toFixed(2)}x`}
          </span>
          {isHorizontal && (
            <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${statusMeta.textClass}`}>
              <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{statusMeta.shortLabel}</span>
            </span>
          )}
        </div>

        <div
          className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight ${
            isHorizontal ? 'justify-start' : 'justify-center'
          }`}
        >
          {!isHorizontal && (
            <>
              <span className={`inline-flex items-center gap-1 font-bold ${statusMeta.textClass}`}>
                <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{statusMeta.shortLabel}</span>
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
            </>
          )}
          <span className="font-mono tabular-nums text-slate-600 font-medium">
            {cushionText}
          </span>
        </div>

        {showSnapAction && (
          <div className="pt-0.5">
            <button
              type="button"
              onClick={onSnapToSba}
              className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold text-[#1B365D] hover:text-emerald-800 bg-slate-100 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 transition-colors font-mono tabular-nums"
            >
              <span>
                Snap to 1.25x ({fmtUsd(sbaTargetPrice)}
                {priceCutNeeded >= 1000 ? ` · −${fmtShortUsd(priceCutNeeded)}` : ''})
              </span>
              <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
            </button>
          </div>
        )}

        {subtitle && (
          <div className="text-[11px] text-slate-500 font-mono tabular-nums pt-0.5 truncate">
            {subtitle}
          </div>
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
            className={`min-h-[40px] lg:min-h-0 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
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
            className={`min-h-[40px] lg:min-h-0 px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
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
              tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif' }}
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
  /** True while the CLEANBI composite slider is actively being dragged */
  isLiveAdjusting?: boolean;
}

function radialPoint(cx: number, cy: number, r: number, pct: number) {
  // 0% starts at 12 o'clock (-90°), moves clockwise
  const rad = ((pct / 100) * 360 - 90) * (Math.PI / 180);
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeRadialSegment(
  cx: number,
  cy: number,
  r: number,
  startPct: number,
  endPct: number
): string {
  const safeEnd = Math.max(startPct + 0.1, endPct);
  const start = radialPoint(cx, cy, r, startPct);
  const end = radialPoint(cx, cy, r, safeEnd);
  const largeArcFlag = safeEnd - startPct > 50 ? '1' : '0';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function CleanbiRadialDial({
  score,
  grade,
  label,
  color,
  isLiveAdjusting = false,
}: CleanbiRadialDialProps) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(score) ? score : 0));

  const animatedScore = useSpringValue(clamped, {
    stiffness: isLiveAdjusting ? 360 : 210,
    damping: isLiveAdjusting ? 30 : 24,
    precision: 0.05,
  });

  const cx = 56;
  const cy = 56;
  const outerR = 49;
  const mainR = 40;
  const circumference = 2 * Math.PI * mainR;
  const dashOffset = circumference * (1 - animatedScore / 100);
  const tip = radialPoint(cx, cy, mainR, animatedScore);

  const nextTierHint =
    clamped >= 85
      ? 'Top Tier · Institutional A-Grade'
      : clamped >= 70
        ? `+${Math.ceil(85 - clamped)} pts to A-Grade (85+)`
        : clamped >= 55
          ? `+${Math.ceil(70 - clamped)} pts to B-Grade (70+)`
          : `+${Math.ceil(55 - clamped)} pts to C-Grade (55+)`;

  const gradeBoundaries = [55, 70, 85];

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-28 h-28 shrink-0">
        <svg viewBox="0 0 112 112" className="w-full h-full select-none" aria-hidden="true">
          {/* Outer Red / Amber / Teal / Green Grade Zone Calibration Ring */}
          <path
            d={describeRadialSegment(cx, cy, outerR, 0.5, 54)}
            fill="none"
            stroke="#EF4444"
            strokeWidth="2.5"
            opacity={animatedScore < 55 ? 0.95 : 0.35}
          />
          <path
            d={describeRadialSegment(cx, cy, outerR, 55.5, 69)}
            fill="none"
            stroke="#F59E0B"
            strokeWidth="2.5"
            opacity={animatedScore >= 55 && animatedScore < 70 ? 0.95 : 0.38}
          />
          <path
            d={describeRadialSegment(cx, cy, outerR, 70.5, 84)}
            fill="none"
            stroke="#2BB5B2"
            strokeWidth="2.5"
            opacity={animatedScore >= 70 && animatedScore < 85 ? 0.95 : 0.38}
          />
          <path
            d={describeRadialSegment(cx, cy, outerR, 85.5, 99.5)}
            fill="none"
            stroke="#10B981"
            strokeWidth="2.5"
            opacity={animatedScore >= 85 ? 0.95 : 0.38}
          />

          {/* Boundary ticks at 55, 70, 85 */}
          {gradeBoundaries.map((b) => {
            const p1 = radialPoint(cx, cy, outerR - 3, b);
            const p2 = radialPoint(cx, cy, outerR + 2.5, b);
            return (
              <line
                key={b}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            );
          })}

          {/* Inner Recessed Track */}
          <circle
            cx={cx}
            cy={cy}
            r={mainR}
            fill="none"
            stroke="rgba(255,255,255,0.13)"
            strokeWidth="8.5"
          />

          {/* Spring-Interpolated Active Score Sweep */}
          <circle
            cx={cx}
            cy={cy}
            r={mainR}
            fill="none"
            stroke={color}
            strokeWidth="8.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${cx} ${cy})`}
          />

          {/* Live Tracking Tip Beacon */}
          {animatedScore > 2 && (
            <circle
              cx={tip.x}
              cy={tip.y}
              r={isLiveAdjusting ? 4.4 : 3.2}
              fill="#FFFFFF"
              stroke={color}
              strokeWidth="2"
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-extrabold font-mono tabular-nums text-white leading-none">
            {grade}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-white/80 mt-0.5">
            {Math.round(animatedScore)}/100
          </span>
        </div>
      </div>

      <div className="min-w-0">
        <div className="text-xs text-white/70">CLEANBI™ Composite Index</div>
        <div className="text-lg font-bold text-white leading-tight mt-0.5">{label}</div>
        <div className="text-[11px] font-mono tabular-nums text-[#C8A661] mt-1">
          {nextTierHint}
        </div>
      </div>
    </div>
  );
}
