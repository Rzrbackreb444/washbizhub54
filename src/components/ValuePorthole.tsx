import { useEffect, useId, useState } from 'react';

/**
 * ValuePorthole: WashBizHub's signature valuation instrument.
 *
 * Drawn like the door of a front-load washer: a brushed-steel bezel around a dark glass face.
 * A 270° dial runs from a distressed offer to the exit-optimized value. The brass arc is the
 * defensible as-is range, the rinse-teal arc is the upside after fixes, a white notch marks the
 * most an SBA lender will finance, and the brass indicator sits on the as-is value.
 *
 * The indicator sweeps in on first render and glides to each new value as inputs change
 * (disabled under prefers-reduced-motion). Everything is SVG, so it scales cleanly.
 */

export interface ValuePortholeProps {
  asIsLow: number;
  asIsTarget: number;
  asIsHigh: number;
  exitTarget: number;
  /** Most an SBA 7(a) lender would finance at a 1.25x DSCR. Optional notch on the dial. */
  sbaCeiling?: number | null;
  /** Rendered width in px; the dial is square. Defaults to filling its container. */
  size?: number;
  className?: string;
}

const VIEW = 320;
const C = VIEW / 2;
const R = 116;
const START = -135;
const SWEEP = 270;

function fmtUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function fmtCompact(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(value / 1_000).toLocaleString('en-US')}k`;
}

function polar(angleDeg: number, radius: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: C + radius * Math.sin(rad), y: C - radius * Math.cos(rad) };
}

function arcPath(fromDeg: number, toDeg: number, radius: number): string {
  if (toDeg - fromDeg < 0.5) return '';
  const a = polar(fromDeg, radius);
  const b = polar(toDeg, radius);
  const large = toDeg - fromDeg > 180 ? 1 : 0;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

export function buildPortholeScale(props: Pick<ValuePortholeProps, 'asIsLow' | 'asIsTarget' | 'asIsHigh' | 'exitTarget' | 'sbaCeiling'>) {
  const values = [props.asIsLow, props.asIsTarget, props.asIsHigh, props.exitTarget, props.sbaCeiling ?? 0].filter(
    (v) => Number.isFinite(v) && v > 0
  );
  const top = values.length ? Math.max(...values) : 1;
  const min = Math.max(0, Math.min(props.asIsLow || top, props.asIsTarget || top) * 0.78);
  const max = Math.max(top * 1.06, min + 1);
  const angleOf = (v: number) => START + SWEEP * Math.min(1, Math.max(0, (v - min) / (max - min)));
  return { min, max, angleOf };
}

export default function ValuePorthole({
  asIsLow,
  asIsTarget,
  asIsHigh,
  exitTarget,
  sbaCeiling,
  size,
  className = '',
}: ValuePortholeProps) {
  const uid = useId().replace(/:/g, '');
  const { angleOf } = buildPortholeScale({ asIsLow, asIsTarget, asIsHigh, exitTarget, sbaCeiling });

  const targetAngle = angleOf(asIsTarget);
  // Sweep in from the start of the dial once, then follow the value.
  const [indicatorAngle, setIndicatorAngle] = useState(START);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setIndicatorAngle(targetAngle));
    return () => window.cancelAnimationFrame(frame);
  }, [targetAngle]);

  const rangeFrom = angleOf(asIsLow);
  const rangeTo = angleOf(asIsHigh);
  const upsideTo = angleOf(exitTarget);
  const upside = Math.max(0, exitTarget - asIsTarget);
  const sbaAngle = sbaCeiling && sbaCeiling > 0 ? angleOf(sbaCeiling) : null;

  const ticks = Array.from({ length: 31 }, (_, i) => START + (SWEEP / 30) * i);

  const label = `As-is value ${fmtUsd(asIsTarget)}, defensible range ${fmtUsd(asIsLow)} to ${fmtUsd(
    asIsHigh
  )}, ${upside > 0 ? `${fmtUsd(exitTarget)} after fixes` : 'no added upside identified'}${
    sbaCeiling ? `, SBA lenders finance up to ${fmtUsd(sbaCeiling)}` : ''
  }.`;

  return (
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      width={size}
      height={size}
      role="img"
      aria-label={label}
      data-testid="value-porthole"
      className={`block select-none ${size ? '' : 'w-full h-auto'} ${className}`}
    >
      <defs>
        <linearGradient id={`bezel-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F4F7FA" />
          <stop offset="38%" stopColor="#AEB9C4" />
          <stop offset="62%" stopColor="#6E7D8C" />
          <stop offset="100%" stopColor="#D9E0E6" />
        </linearGradient>
        <radialGradient id={`glass-${uid}`} cx="42%" cy="34%" r="75%">
          <stop offset="0%" stopColor="#1D3352" />
          <stop offset="60%" stopColor="#0F1E36" />
          <stop offset="100%" stopColor="#070F1D" />
        </radialGradient>
        <linearGradient id={`sheen-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.10" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Stainless bezel and gasket */}
      <circle cx={C} cy={C} r={154} fill={`url(#bezel-${uid})`} />
      <circle cx={C} cy={C} r={142} fill="#0A1628" />
      <circle cx={C} cy={C} r={139} fill={`url(#glass-${uid})`} />

      {/* Dial ticks */}
      {ticks.map((deg, i) => {
        const major = i % 5 === 0;
        const outer = polar(deg, 134);
        const inner = polar(deg, major ? 126 : 130);
        return (
          <line
            key={deg}
            x1={outer.x}
            y1={outer.y}
            x2={inner.x}
            y2={inner.y}
            stroke="#C3CCD5"
            strokeOpacity={major ? 0.55 : 0.25}
            strokeWidth={major ? 1.6 : 1}
            strokeLinecap="round"
          />
        );
      })}

      {/* Track, defensible range, upside */}
      <path d={arcPath(START, START + SWEEP, R)} fill="none" stroke="#C3CCD5" strokeOpacity={0.14} strokeWidth={11} strokeLinecap="round" />
      <path d={arcPath(rangeFrom, rangeTo, R)} fill="none" stroke="#C8A661" strokeWidth={11} strokeLinecap="round" />
      {upsideTo > rangeTo + 0.5 && (
        <path d={arcPath(rangeTo, upsideTo, R)} fill="none" stroke="#2BB5B2" strokeOpacity={0.9} strokeWidth={11} strokeLinecap="round" />
      )}

      {/* SBA financing ceiling notch */}
      {sbaAngle !== null && (
        <line
          x1={polar(sbaAngle, R - 10).x}
          y1={polar(sbaAngle, R - 10).y}
          x2={polar(sbaAngle, R + 10).x}
          y2={polar(sbaAngle, R + 10).y}
          stroke="#FFFFFF"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      )}

      {/* As-is indicator: glides along the dial */}
      <g
        style={{ transform: `rotate(${indicatorAngle}deg)`, transformOrigin: `${C}px ${C}px` }}
        className="transition-transform duration-[1100ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      >
        <line x1={C} y1={C - R + 16} x2={C} y2={C - R - 13} stroke="#E5C989" strokeWidth={3} strokeLinecap="round" />
        <circle cx={C} cy={C - R} r={8.5} fill="#0A1628" stroke="#E5C989" strokeWidth={3} />
      </g>

      {/* Readout */}
      <text x={C} y={C - 28} textAnchor="middle" fill="#9AA6B2" fontSize={13} fontWeight={500} letterSpacing="0.01em">
        As-is value
      </text>
      <text
        x={C}
        y={C + 12}
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize={asIsTarget >= 10_000_000 ? 30 : 38}
        fontWeight={700}
        letterSpacing="-0.02em"
       
      >
        {fmtUsd(asIsTarget)}
      </text>
      <text x={C} y={C + 36} textAnchor="middle" fill="#9AA6B2" fontSize={12.5}>
        {fmtCompact(asIsLow)} to {fmtCompact(asIsHigh)}
      </text>
      {upside > 0 && (
        <text x={C} y={C + 62} textAnchor="middle" fill="#2BB5B2" fontSize={13} fontWeight={600}>
          +{fmtCompact(upside)} after fixes
        </text>
      )}

      {/* Glass sheen */}
      <circle cx={C} cy={C} r={139} fill={`url(#sheen-${uid})`} pointerEvents="none" />
    </svg>
  );
}

/** Legend row explaining the dial's colors. */
export function ValuePortholeLegend({
  sbaCeiling,
  sbaDownPayment,
  sbaDownPaymentPct = 10,
  sbaStatutoryCapApplied = false,
  cashFlowSupportNote,
  tone = 'dark',
}: {
  sbaCeiling?: number | null;
  sbaDownPayment?: number | null;
  sbaDownPaymentPct?: number;
  sbaStatutoryCapApplied?: boolean;
  cashFlowSupportNote?: string | null;
  tone?: 'dark' | 'light';
}) {
  const text = tone === 'dark' ? 'text-slate-300' : 'text-slate-600';
  const ltvPct = Math.max(0, Math.round(100 - sbaDownPaymentPct));
  return (
    <div className="space-y-1.5">
      <ul className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs ${text}`}>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-1.5 w-4 rounded-full bg-[#C8A661]" />
          Defensible range
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-1.5 w-4 rounded-full bg-[#2BB5B2]" />
          After confirmed fixes
        </li>
        {sbaCeiling ? (
          <li className="inline-flex items-center gap-1.5" data-testid="porthole-sba-loan-legend">
            <span aria-hidden="true" className={`h-3 w-0.5 rounded-full ${tone === 'dark' ? 'bg-white' : 'bg-[#0A1628]'}`} />
            Max SBA loan ({ltvPct}% LTV{sbaStatutoryCapApplied ? ' · $5M Cap' : ''}) {fmtCompact(sbaCeiling)}
            {sbaDownPayment && sbaDownPayment > 0 ? ` · ${sbaDownPaymentPct}% down ${fmtCompact(sbaDownPayment)}` : ''}
          </li>
        ) : null}
      </ul>
      {cashFlowSupportNote ? (
        <p
          data-testid="porthole-sba-cap-note"
          className={`text-center text-[11px] leading-snug ${tone === 'dark' ? 'text-slate-400' : 'text-slate-500'}`}
        >
          {cashFlowSupportNote}
        </p>
      ) : null}
    </div>
  );
}
