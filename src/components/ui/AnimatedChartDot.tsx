import type { ReactElement } from 'react';

export interface AnimatedChartDotConfig {
  /** Key that changes on date-range or series switches to re-trigger dot entry animations */
  animationKey: string;
  r: number;
  fill: string;
  stroke: string;
  strokeWidth?: number;
  /** Initial delay before first dot animates in (ms) */
  baseDelayMs?: number;
  /** Stagger step between consecutive points (ms) */
  staggerMs?: number;
  /** Maximum cumulative stagger delay so long ranges finish briskly (ms) */
  maxStaggerMs?: number;
}

interface RechartsDotRenderProps {
  cx?: number;
  cy?: number;
  index?: number;
  value?: number | string | null;
}

/**
 * Returns a Recharts `dot` renderer that smoothly fades in and scales each
 * SVG data point with a subtle left-to-right stagger whenever `animationKey`
 * changes (e.g. when switching between 6M, YTD, 12M, and All Time filters).
 */
export function createAnimatedChartDot({
  animationKey,
  r,
  fill,
  stroke,
  strokeWidth = 2,
  baseDelayMs = 70,
  staggerMs = 24,
  maxStaggerMs = 340,
}: AnimatedChartDotConfig) {
  return function AnimatedChartDotRenderer(
    props: RechartsDotRenderProps
  ): ReactElement | null {
    const { cx, cy, index = 0, value } = props;
    if (
      typeof cx !== 'number' ||
      typeof cy !== 'number' ||
      !Number.isFinite(cx) ||
      !Number.isFinite(cy) ||
      value === null ||
      value === undefined
    ) {
      return null;
    }

    const delayMs = baseDelayMs + Math.min(index * staggerMs, maxStaggerMs);

    return (
      <circle
        key={`${animationKey}-dot-${index}`}
        cx={cx}
        cy={cy}
        r={r}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        className="wbh-chart-dot-enter"
        style={{ animationDelay: `${delayMs}ms` }}
      />
    );
  };
}
