import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type {
  KpiMonthlyGrowthSparklineData,
  SparklineCoordinate,
} from '../../engines/portfolio-analytics';
import {
  buildResampledSparklineGeometry,
  interpolateSparklineGeometry,
  type InterpolatedSparklineFrame,
} from '../../engines/sparkline-transition';
import AnimatedCounter from './AnimatedCounter';

export interface KpiMonthlyGrowthSparklineProps {
  data: KpiMonthlyGrowthSparklineData;
  /** Optional key to synchronize sparkline morph & percentage tween when filters or date range change */
  transitionKey?: string;
  /** Optional custom value formatter for accessible title tooltip */
  formatValue?: (value: number) => string;
  /** Optional compact width override in px (default 76) */
  width?: number;
  /** Optional compact height override in px (default 28) */
  height?: number;
  /** Optional entrance stagger delay (ms) to synchronize stroke draw-in with parent card entrance */
  entranceDelayMs?: number;
  /** Morph animation duration in ms when switching date ranges (default 420) */
  morphDurationMs?: number;
}

function defaultFormatValue(value: number): string {
  return Number.isFinite(value) ? value.toLocaleString('en-US') : '0';
}

function formatSignedGrowthPercent(
  deltaPercent: number,
  direction: KpiMonthlyGrowthSparklineData['direction']
): string {
  if (direction === 'flat' || Math.abs(deltaPercent) < 0.05) {
    return '0.0%';
  }
  const sign = deltaPercent > 0 ? '+' : '−';
  return `${sign}${Math.abs(deltaPercent).toFixed(1)}%`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Compact inline monthly KPI growth comparison sparkline rendered next to
 * each summary card counter in My Stores. Supports staggered initial stroke
 * reveal and real-time 60fps SVG path morphing when switching date ranges.
 */
export default function KpiMonthlyGrowthSparkline({
  data,
  transitionKey,
  formatValue = defaultFormatValue,
  width = 76,
  height = 28,
  entranceDelayMs = 0,
  morphDurationMs = 420,
}: KpiMonthlyGrowthSparklineProps) {
  const gradientId = useId().replace(/:/g, '');

  const valuesKey = useMemo(
    () => data.points.map((pt) => `${pt.period}:${pt.value}`).join('|'),
    [data.points]
  );

  const targetGeometry = useMemo(() => {
    const values = data.points.map((pt) => pt.value);
    const minVal = values.length > 0 ? Math.min(...values) : 0;
    const maxVal = values.length > 0 ? Math.max(...values) : 0;
    const spread = maxVal - minVal;
    const adaptiveMinSpan = Math.max(1, spread * 0.25);
    return buildResampledSparklineGeometry(values, width, height, 3, adaptiveMinSpan);
  }, [data.points, width, height]);

  const [renderedFrame, setRenderedFrame] = useState<InterpolatedSparklineFrame>(() => ({
    points: targetGeometry.points,
    linePath: targetGeometry.linePath,
    areaPath: targetGeometry.areaPath,
    firstY: targetGeometry.firstY,
    lastPoint: targetGeometry.lastPoint,
  }));
  const [isMorphing, setIsMorphing] = useState(false);

  const currentPointsRef = useRef<SparklineCoordinate[]>(targetGeometry.points);
  const lastSignatureRef = useRef<string>(`${valuesKey}|${transitionKey ?? ''}`);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const nextSignature = `${valuesKey}|${transitionKey ?? ''}`;
    if (lastSignatureRef.current === nextSignature) {
      return;
    }
    lastSignatureRef.current = nextSignature;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const fromPoints = currentPointsRef.current;
    const toPoints = targetGeometry.points;

    if (
      prefersReducedMotion() ||
      morphDurationMs <= 0 ||
      fromPoints.length === 0 ||
      fromPoints.length !== toPoints.length
    ) {
      currentPointsRef.current = toPoints;
      setRenderedFrame({
        points: toPoints,
        linePath: targetGeometry.linePath,
        areaPath: targetGeometry.areaPath,
        firstY: targetGeometry.firstY,
        lastPoint: targetGeometry.lastPoint,
      });
      setIsMorphing(false);
      return;
    }

    const startTime = performance.now();
    setIsMorphing(true);

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, Math.max(0, elapsed / morphDurationMs));
      const frame = interpolateSparklineGeometry(fromPoints, toPoints, progress, height);
      currentPointsRef.current = frame.points;
      setRenderedFrame(frame);

      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        currentPointsRef.current = toPoints;
        setIsMorphing(false);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [valuesKey, transitionKey, targetGeometry, height, morphDurationMs]);

  // Polarity-aware institutional color semantics:
  // - Locations, Machines, Valuation, CLEANBI, Revenue: growth is positive (Emerald), decline is crimson.
  // - Service Attention & Monthly Lease Total: decrease is positive (Emerald), increase is warning/crimson.
  let strokeColor = '#64748B';
  let fillColor = '#94A3B8';
  let textToneClass = 'text-slate-500';

  if (data.direction === 'up') {
    if (data.invertPolarity) {
      strokeColor = data.id === 'service' ? '#DC2626' : '#C8A661';
      fillColor = data.id === 'service' ? '#DC2626' : '#C8A661';
      textToneClass = data.id === 'service' ? 'text-red-700' : 'text-[#9A742B]';
    } else {
      strokeColor = '#059669';
      fillColor = '#059669';
      textToneClass = 'text-emerald-700';
    }
  } else if (data.direction === 'down') {
    if (data.invertPolarity) {
      strokeColor = '#059669';
      fillColor = '#059669';
      textToneClass = 'text-emerald-700';
    } else {
      strokeColor = '#DC2626';
      fillColor = '#DC2626';
      textToneClass = 'text-red-700';
    }
  }

  const formattedPct = formatSignedGrowthPercent(data.deltaPercent, data.direction);
  const comparisonSummary =
    data.points.length >= 2
      ? `${data.label}: ${formatValue(data.startValue)} (${data.startPeriodLabel}) → ${formatValue(data.currentValue)} (${data.endPeriodLabel}), ${formattedPct} over ${data.points.length} mo`
      : `${data.label}: ${formatValue(data.currentValue)}`;

  const lastPoint = renderedFrame.lastPoint;
  const effectiveDelay = Math.max(0, Math.round(entranceDelayMs));

  return (
    <div
      data-testid={`kpi-sparkline-${data.id}`}
      data-direction={data.direction}
      data-morphing={isMorphing ? 'true' : undefined}
      title={comparisonSummary}
      aria-label={comparisonSummary}
      className="flex flex-col items-end justify-end shrink-0 select-none"
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="overflow-visible"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`kpi-spark-fill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor={fillColor}
              stopOpacity="0.24"
              style={{ transition: 'stop-color 280ms ease' }}
            />
            <stop
              offset="100%"
              stopColor={fillColor}
              stopOpacity="0.02"
              style={{ transition: 'stop-color 280ms ease' }}
            />
          </linearGradient>
        </defs>

        {/* Subtle start-month reference baseline smoothly glides with first point */}
        {renderedFrame.points.length >= 2 && (
          <line
            x1={3}
            y1={renderedFrame.firstY}
            x2={width - 3}
            y2={renderedFrame.firstY}
            stroke="#CBD5E1"
            strokeWidth={1}
            strokeDasharray="2 2"
          />
        )}

        {renderedFrame.areaPath && (
          <path
            d={renderedFrame.areaPath}
            fill={`url(#kpi-spark-fill-${gradientId})`}
            className="wbh-sparkline-area-enter"
            style={{ animationDelay: `${effectiveDelay + 80}ms` }}
          />
        )}

        {renderedFrame.linePath && (
          <path
            d={renderedFrame.linePath}
            pathLength={1}
            fill="none"
            stroke={strokeColor}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="wbh-sparkline-line-enter"
            style={{
              animationDelay: `${effectiveDelay}ms`,
              transition: 'stroke 280ms ease',
            }}
          />
        )}

        {lastPoint && (
          <circle
            cx={lastPoint.x}
            cy={lastPoint.y}
            r={isMorphing ? 2.75 : 2.4}
            fill="#FFFFFF"
            stroke={strokeColor}
            strokeWidth={1.75}
            className="wbh-sparkline-dot-enter"
            style={{
              animationDelay: `${effectiveDelay + 180}ms`,
              transition: 'stroke 280ms ease, r 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        )}
      </svg>

      <div
        className={`mt-1 inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold tabular-nums leading-none transition-colors duration-250 ${textToneClass}`}
      >
        {data.direction === 'up' ? (
          <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : data.direction === 'down' ? (
          <ArrowDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : (
          <Minus className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
        )}
        <AnimatedCounter
          value={data.deltaPercent}
          durationMs={340}
          formatter={(n) => formatSignedGrowthPercent(n, data.direction)}
          transitionKey={transitionKey}
          financialStatement={false}
        />
        <span className="text-[9px] font-normal text-slate-400 ml-0.5">
          {data.points.length}m
        </span>
      </div>
    </div>
  );
}
