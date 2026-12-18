import { useId } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import {
  buildSparklineGeometry,
  type KpiMonthlyGrowthSparklineData,
} from '../../engines/portfolio-analytics';

export interface KpiMonthlyGrowthSparklineProps {
  data: KpiMonthlyGrowthSparklineData;
  /** Optional key to trigger crisp entry animation when filters or date range change */
  transitionKey?: string;
  /** Optional custom value formatter for accessible title tooltip */
  formatValue?: (value: number) => string;
  /** Optional compact width override in px (default 72) */
  width?: number;
  /** Optional compact height override in px (default 26) */
  height?: number;
}

function defaultFormatValue(value: number): string {
  return Number.isFinite(value) ? value.toLocaleString('en-US') : '0';
}

function formatSignedGrowthPercent(deltaPercent: number, direction: KpiMonthlyGrowthSparklineData['direction']): string {
  if (direction === 'flat' || Math.abs(deltaPercent) < 0.05) {
    return '0.0%';
  }
  const sign = deltaPercent > 0 ? '+' : '−';
  return `${sign}${Math.abs(deltaPercent).toFixed(1)}%`;
}

/**
 * Compact inline monthly KPI growth comparison sparkline rendered next to
 * each summary card counter in the My Stores KPI strip.
 */
export default function KpiMonthlyGrowthSparkline({
  data,
  transitionKey,
  formatValue = defaultFormatValue,
  width = 72,
  height = 26,
}: KpiMonthlyGrowthSparklineProps) {
  const gradientId = useId().replace(/:/g, '');
  const values = data.points.map((pt) => pt.value);

  const minVal = values.length > 0 ? Math.min(...values) : 0;
  const maxVal = values.length > 0 ? Math.max(...values) : 0;
  const spread = maxVal - minVal;
  const adaptiveMinSpan = Math.max(1, spread * 0.25);

  const geometry = buildSparklineGeometry(values, width, height, 3, adaptiveMinSpan);
  const firstPoint = geometry.points[0] ?? null;
  const lastPoint = geometry.points[geometry.points.length - 1] ?? null;

  // Polarity-aware institutional color semantics:
  // - Locations & Tracked Machines: growth is positive (Rinse Teal / Emerald), decline is crimson.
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

  return (
    <div
      key={transitionKey ? `${data.id}-${transitionKey}` : data.id}
      data-testid={`kpi-sparkline-${data.id}`}
      data-direction={data.direction}
      title={comparisonSummary}
      aria-label={comparisonSummary}
      className="wbh-enter flex flex-col items-end justify-end shrink-0 select-none"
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
            <stop offset="0%" stopColor={fillColor} stopOpacity="0.24" />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Subtle start-month reference baseline for instant visual growth comparison */}
        {firstPoint && geometry.points.length >= 2 && (
          <line
            x1={3}
            y1={firstPoint.y}
            x2={width - 3}
            y2={firstPoint.y}
            stroke="#CBD5E1"
            strokeWidth={1}
            strokeDasharray="2 2"
          />
        )}

        {geometry.areaPath && (
          <path d={geometry.areaPath} fill={`url(#kpi-spark-fill-${gradientId})`} />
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
            r={2.4}
            fill="#FFFFFF"
            stroke={strokeColor}
            strokeWidth={1.75}
          />
        )}
      </svg>

      <div
        className={`mt-1 inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold tabular-nums leading-none ${textToneClass}`}
      >
        {data.direction === 'up' ? (
          <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : data.direction === 'down' ? (
          <ArrowDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : (
          <Minus className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
        )}
        <span>{formattedPct}</span>
        <span className="text-[9px] font-normal text-slate-400 ml-0.5">
          {data.points.length}m
        </span>
      </div>
    </div>
  );
}
