import { useId, useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import {
  buildSparklineGeometry,
  type StorePerformanceTrend,
} from '../engines/portfolio-analytics';

export interface PerformanceScoreSparklineProps {
  trend: StorePerformanceTrend;
  storeId: string;
  storeName: string;
}

const SPARKLINE_WIDTH = 56;
const SPARKLINE_HEIGHT = 20;

export default function PerformanceScoreSparkline({
  trend,
  storeId,
  storeName,
}: PerformanceScoreSparklineProps) {
  const gradientId = useId();

  const geometry = useMemo(
    () =>
      buildSparklineGeometry(
        trend.points.map((pt) => pt.score),
        SPARKLINE_WIDTH,
        SPARKLINE_HEIGHT,
        2.5
      ),
    [trend.points]
  );

  const isImproving = trend.direction === 'improving';
  const isDeclining = trend.direction === 'declining';

  const strokeColor = isImproving ? '#059669' : isDeclining ? '#DC2626' : '#64748B';
  const deltaTextClass = isImproving
    ? 'text-emerald-700'
    : isDeclining
      ? 'text-red-700'
      : 'text-slate-500';

  const signedDeltaLabel =
    trend.deltaPoints > 0
      ? `+${trend.deltaPoints}`
      : trend.deltaPoints < 0
        ? `${trend.deltaPoints}`
        : '0';

  const directionWord = isImproving ? 'Improving' : isDeclining ? 'Declining' : 'Steady';
  const summaryTitle = `${storeName}: ${directionWord} (${signedDeltaLabel} pts vs ${trend.previousPeriodLabel}: ${trend.previousPeriodScore} → ${trend.currentScore})`;
  const lastPoint = geometry.points[geometry.points.length - 1];

  return (
    <div
      data-testid={`location-performance-trend-${storeId}`}
      data-trend-direction={trend.direction}
      data-trend-delta={trend.deltaPoints}
      title={summaryTitle}
      aria-label={summaryTitle}
      className="inline-flex flex-col items-end justify-center w-[74px] shrink-0 select-none"
    >
      <svg
        width={SPARKLINE_WIDTH}
        height={SPARKLINE_HEIGHT}
        viewBox={`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`}
        role="img"
        aria-hidden="true"
        className="overflow-visible block"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={0.22} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={0.0} />
          </linearGradient>
        </defs>
        {geometry.areaPath && (
          <path d={geometry.areaPath} fill={`url(#${gradientId})`} />
        )}
        {geometry.linePath && (
          <path
            d={geometry.linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {lastPoint && (
          <circle
            cx={lastPoint.x}
            cy={lastPoint.y}
            r={2.25}
            fill={strokeColor}
            stroke="#FFFFFF"
            strokeWidth={0.85}
          />
        )}
      </svg>

      <div
        className={`inline-flex items-center gap-0.5 text-[10.5px] font-mono tabular-nums font-semibold leading-none mt-0.5 ${deltaTextClass}`}
      >
        {isImproving ? (
          <ArrowUpRight className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : isDeclining ? (
          <ArrowDownRight className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : (
          <Minus className="w-3 h-3 shrink-0" aria-hidden="true" />
        )}
        <span>{signedDeltaLabel} pts</span>
      </div>
    </div>
  );
}
