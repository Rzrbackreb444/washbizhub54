export type CounterEasingName =
  | 'easeOutExpo'
  | 'easeOutQuint'
  | 'easeOutQuart'
  | 'easeOutCubic'
  | 'easeInOutCubic';

/**
 * Evaluates a normalized [0, 1] progress value through a smooth,
 * financial-grade deceleration curve so KPI counters launch briskly
 * and settle onto the final figure without harsh snaps or overshoot.
 */
export function applyCounterEasing(
  rawProgress: number,
  easing: CounterEasingName = 'easeOutExpo'
): number {
  const t = Math.min(1, Math.max(0, Number.isFinite(rawProgress) ? rawProgress : 0));
  if (t <= 0) return 0;
  if (t >= 1) return 1;

  switch (easing) {
    case 'easeOutExpo':
      return 1 - Math.pow(2, -10 * t);
    case 'easeOutQuint':
      return 1 - Math.pow(1 - t, 5);
    case 'easeOutQuart':
      return 1 - Math.pow(1 - t, 4);
    case 'easeOutCubic':
      return 1 - Math.pow(1 - t, 3);
    case 'easeInOutCubic':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
}

/**
 * Scales counter tween duration modestly based on the relative jump between
 * previous and next KPI values so small filter adjustments stay snappy while
 * larger metrics-view switches (e.g. Portfolio Totals -> Per-Store Avg or
 * Revenue -> Rental Cost) count smoothly and legibly.
 */
export function computeAdaptiveCounterDurationMs(
  from: number,
  to: number,
  baseDurationMs: number = 460
): number {
  const safeBase = Math.max(80, Number.isFinite(baseDurationMs) ? baseDurationMs : 460);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) {
    return safeBase;
  }

  const magnitude = Math.max(Math.abs(from), Math.abs(to), 1);
  const relativeChange = Math.abs(to - from) / magnitude;

  if (relativeChange < 0.05) {
    return Math.round(safeBase * 0.78);
  }
  if (relativeChange < 0.25) {
    return Math.round(safeBase * 0.92);
  }
  if (relativeChange < 0.75) {
    return Math.round(safeBase * 1.08);
  }
  return Math.min(720, Math.round(safeBase * 1.24));
}

/**
 * Quantizes intermediate tween frames to clean accounting increments so
 * large financial figures roll cleanly without noisy trailing single-digit
 * flicker, while always landing on the exact final target value.
 */
export function quantizeCounterFrame(
  raw: number,
  delta: number,
  target: number
): number {
  const absDelta = Math.abs(delta);
  if (absDelta >= 250_000) {
    return Math.round(raw / 500) * 500;
  }
  if (absDelta >= 50_000) {
    return Math.round(raw / 100) * 100;
  }
  if (absDelta >= 5_000) {
    return Math.round(raw / 10) * 10;
  }
  if (absDelta < 100 && !Number.isInteger(target)) {
    return raw;
  }
  return Math.round(raw);
}

/**
 * Computes the eased, accounting-quantized counter display value for a single
 * animation frame between `from` and `to`.
 */
export function interpolateCounterValue(
  from: number,
  to: number,
  rawProgress: number,
  easing: CounterEasingName = 'easeOutExpo'
): { raw: number; display: number; easedProgress: number } {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(rawProgress) ? rawProgress : 0));
  if (clamped >= 1) {
    return { raw: to, display: to, easedProgress: 1 };
  }
  if (clamped <= 0) {
    return { raw: from, display: from, easedProgress: 0 };
  }
  const easedProgress = applyCounterEasing(clamped, easing);
  const delta = to - from;
  const raw = from + delta * easedProgress;
  const display = quantizeCounterFrame(raw, delta, to);
  return { raw, display, easedProgress };
}
