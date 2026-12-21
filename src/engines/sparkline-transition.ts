import type { SparklineCoordinate } from './portfolio-analytics';

export const SPARKLINE_RESAMPLE_COUNT = 24;

export interface ResampledSparklineGeometry {
  points: SparklineCoordinate[];
  linePath: string;
  areaPath: string;
  firstY: number;
  lastPoint: SparklineCoordinate | null;
  min: number;
  max: number;
}

export interface InterpolatedSparklineFrame {
  points: SparklineCoordinate[];
  linePath: string;
  areaPath: string;
  firstY: number;
  lastPoint: SparklineCoordinate | null;
}

/**
 * Smooth ease-out quartic settling curve aligned with WashBizHub's
 * financial statement counter transitions.
 */
export function easeOutQuart(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 4);
}

/**
 * Computes consistent entrance & date-range cascade stagger delays (ms)
 * for summary card strips.
 */
export function buildKpiCardStaggerDelayMs(cardIndex: number, stepMs = 70): number {
  const safeIndex = Number.isFinite(cardIndex) ? Math.max(0, Math.floor(cardIndex)) : 0;
  const safeStep = Number.isFinite(stepMs) ? Math.max(0, stepMs) : 70;
  return safeIndex * safeStep;
}

/**
 * Linearly resamples a numeric series of any length (e.g., 6m, YTD, 12m, All)
 * onto a fixed vertex grid so SVG sparklines can morph smoothly between
 * different date ranges without vertex count jumps or pops.
 */
export function resampleSparklineValues(
  values: readonly number[],
  sampleCount: number = SPARKLINE_RESAMPLE_COUNT
): number[] {
  const targetCount = Math.max(2, Math.floor(sampleCount));
  const clean = values.map((v) => (Number.isFinite(v) ? v : 0));

  if (clean.length === 0) {
    return Array.from({ length: targetCount }, () => 0);
  }
  if (clean.length === 1) {
    return Array.from({ length: targetCount }, () => clean[0]);
  }
  if (clean.length === targetCount) {
    return [...clean];
  }

  const lastIndex = clean.length - 1;
  const resampled: number[] = [];
  for (let i = 0; i < targetCount; i += 1) {
    const position = (i / (targetCount - 1)) * lastIndex;
    const low = Math.floor(position);
    const high = Math.min(lastIndex, Math.ceil(position));
    const frac = position - low;
    const interpolated = clean[low] + (clean[high] - clean[low]) * frac;
    resampled.push(interpolated);
  }
  return resampled;
}

/**
 * Builds SVG line & area paths from a sequence of sparkline coordinates.
 */
export function buildSparklinePathsFromPoints(
  points: readonly SparklineCoordinate[],
  height: number
): { linePath: string; areaPath: string } {
  if (points.length === 0) {
    return { linePath: '', areaPath: '' };
  }

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
    .join(' ');
  const baselineY = Math.round((height - 1) * 100) / 100;
  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const areaPath =
    points.length >= 2
      ? `${linePath} L ${lastPt.x} ${baselineY} L ${firstPt.x} ${baselineY} Z`
      : '';

  return { linePath, areaPath };
}

/**
 * Projects raw values onto a fixed-size coordinate grid for smooth real-time
 * SVG path morphing across date-range and filter changes.
 */
export function buildResampledSparklineGeometry(
  values: readonly number[],
  width: number = 72,
  height: number = 26,
  padding: number = 3,
  minSpan?: number,
  sampleCount: number = SPARKLINE_RESAMPLE_COUNT
): ResampledSparklineGeometry {
  const clean = values.map((v) => (Number.isFinite(v) ? v : 0));
  if (clean.length === 0) {
    return {
      points: [],
      linePath: '',
      areaPath: '',
      firstY: Math.round((height / 2) * 100) / 100,
      lastPoint: null,
      min: 0,
      max: 0,
    };
  }

  const rawMin = Math.min(...clean);
  const rawMax = Math.max(...clean);
  const spread = rawMax - rawMin;
  const adaptiveMinSpan =
    typeof minSpan === 'number' && Number.isFinite(minSpan) && minSpan > 0
      ? minSpan
      : Math.max(1, spread * 0.25);

  const effectiveSpan = Math.max(spread, adaptiveMinSpan);
  const mid = (rawMin + rawMax) / 2;
  const domainMin = mid - effectiveSpan / 2;
  const domainMax = mid + effectiveSpan / 2;

  const innerWidth = Math.max(1, width - padding * 2);
  const innerHeight = Math.max(1, height - padding * 2);
  const resampled = resampleSparklineValues(clean, sampleCount);

  const points: SparklineCoordinate[] = resampled.map((value, idx) => {
    const x = padding + (idx / (resampled.length - 1)) * innerWidth;
    const norm = spread === 0 ? 0.5 : (value - domainMin) / (domainMax - domainMin);
    const y = padding + (1 - Math.min(1, Math.max(0, norm))) * innerHeight;
    return {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      value,
    };
  });

  const { linePath, areaPath } = buildSparklinePathsFromPoints(points, height);

  return {
    points,
    linePath,
    areaPath,
    firstY: points[0]?.y ?? Math.round((height / 2) * 100) / 100,
    lastPoint: points[points.length - 1] ?? null,
    min: rawMin,
    max: rawMax,
  };
}

/**
 * Interpolates vertex-by-vertex between two equal-length sparkline coordinate
 * grids using an ease-out quartic curve for real-time 60fps date-range morphs.
 */
export function interpolateSparklineGeometry(
  fromPoints: readonly SparklineCoordinate[],
  toPoints: readonly SparklineCoordinate[],
  rawProgress: number,
  height: number = 26
): InterpolatedSparklineFrame {
  if (toPoints.length === 0) {
    return {
      points: [],
      linePath: '',
      areaPath: '',
      firstY: Math.round((height / 2) * 100) / 100,
      lastPoint: null,
    };
  }

  const eased = easeOutQuart(rawProgress);

  if (fromPoints.length !== toPoints.length || eased >= 1) {
    const { linePath, areaPath } = buildSparklinePathsFromPoints(toPoints, height);
    return {
      points: [...toPoints],
      linePath,
      areaPath,
      firstY: toPoints[0]?.y ?? Math.round((height / 2) * 100) / 100,
      lastPoint: toPoints[toPoints.length - 1] ?? null,
    };
  }

  const points: SparklineCoordinate[] = toPoints.map((targetPt, idx) => {
    const startPt = fromPoints[idx];
    const x = startPt.x + (targetPt.x - startPt.x) * eased;
    const y = startPt.y + (targetPt.y - startPt.y) * eased;
    const value = startPt.value + (targetPt.value - startPt.value) * eased;
    return {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      value,
    };
  });

  const { linePath, areaPath } = buildSparklinePathsFromPoints(points, height);

  return {
    points,
    linePath,
    areaPath,
    firstY: points[0]?.y ?? Math.round((height / 2) * 100) / 100,
    lastPoint: points[points.length - 1] ?? null,
  };
}
