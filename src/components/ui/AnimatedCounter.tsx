import { useEffect, useRef, useState } from 'react';
import {
  computeAdaptiveCounterDurationMs,
  interpolateCounterValue,
  type CounterEasingName,
} from '../../engines/counter-easing';

export type { CounterEasingName };
export type FinancialCounterNotation = 'full' | 'compact';

export interface FinancialCurrencyFormatOptions {
  /** 'full' renders "$1,245,000"; 'compact' renders "$1.25M" / "$425.0k" */
  notation?: FinancialCounterNotation;
  /** Prefix positive values with '+' and negative values with '−' (or accounting parens) */
  signed?: boolean;
  /** Render negative numbers in accounting parentheses e.g. "($12,500)" */
  accountingNegative?: boolean;
}

/**
 * Institutional financial statement currency formatter supporting full accounting
 * figures ("$1,245,000" / "($42,500)") and compact executive notation ("$1.25M").
 */
export function formatFinancialCurrency(
  value: number,
  options: FinancialCurrencyFormatOptions = {}
): string {
  const {
    notation = 'full',
    signed = false,
    accountingNegative = false,
  } = options;
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const isNeg = safe < -0.5;
  const isPos = safe > 0.5;

  let magnitudeStr: string;
  if (notation === 'compact') {
    if (abs >= 1_000_000) {
      magnitudeStr = `$${(abs / 1_000_000).toFixed(2)}M`;
    } else if (abs >= 10_000) {
      magnitudeStr = `$${(abs / 1_000).toFixed(1)}k`;
    } else {
      magnitudeStr = `$${Math.round(abs).toLocaleString('en-US')}`;
    }
  } else {
    magnitudeStr = `$${Math.round(abs).toLocaleString('en-US')}`;
  }

  if (isNeg) {
    if (accountingNegative && !signed) {
      return `(${magnitudeStr})`;
    }
    return `−${magnitudeStr}`;
  }

  if (signed && isPos) {
    return `+${magnitudeStr}`;
  }

  return magnitudeStr;
}

export function formatFinancialPercent(
  value: number,
  options: { signed?: boolean; decimals?: number } = {}
): string {
  const { signed = false, decimals = 1 } = options;
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Number(safe.toFixed(decimals));
  const absStr = Math.abs(rounded).toFixed(decimals);
  if (rounded < 0) return `−${absStr}%`;
  if (signed && rounded > 0) return `+${absStr}%`;
  return `${absStr}%`;
}

export function formatFinancialMultiple(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(decimals)}x`;
}

export interface AnimatedCounterProps {
  /** Target numeric value to tween toward, or null to render fallback */
  value: number | null;
  /** Formatter converting the interpolated numeric value into display text */
  formatter?: (value: number) => string;
  /** Base tween duration in milliseconds (default 460ms) */
  durationMs?: number;
  /** Mathematical easing curve for smooth counting deceleration (default 'easeOutExpo') */
  easing?: CounterEasingName;
  /** Adapt tween duration modestly to relative value jump size (default true) */
  adaptiveDuration?: boolean;
  /** Optional coordinated stagger delay before counting starts in ms (default 0) */
  staggerDelayMs?: number;
  /** Fallback string when value is null or non-finite */
  nullFallback?: string;
  /**
   * Optional format signature (e.g. 'full' | 'compact'). When changed, plays a
   * crisp compositor-only financial statement formatting settle transition even
   * when the underlying numeric value stays identical.
   */
  formatKey?: string;
  /**
   * Optional filter/context signature (e.g. active store filters + date range).
   * When changed, triggers a subtle statement formatting transition across the
   * KPI strip so filter recalculations feel cohesive and deliberate.
   */
  transitionKey?: string;
  /** Apply financial statement counter styling and crisp settle transitions */
  financialStatement?: boolean;
  /** Briefly tint upward/downward numeric transitions for statement readability */
  highlightDelta?: boolean;
  /** Enable per-digit vertical number morph transitions on value and filter changes */
  morphDigits?: boolean;
  className?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Smoothly tweens numeric KPI & financial statement values using configurable
 * mathematical easing curves (easeOutExpo by default) on requestAnimationFrame
 * with adaptive duration scaling, optional stagger delays, and full
 * prefers-reduced-motion compliance.
 */
export default function AnimatedCounter({
  value,
  formatter = (n) => Math.round(n).toLocaleString('en-US'),
  durationMs = 460,
  easing = 'easeOutExpo',
  adaptiveDuration = true,
  staggerDelayMs = 0,
  nullFallback = '—',
  formatKey,
  transitionKey,
  financialStatement = true,
  highlightDelta = false,
  morphDigits = false,
  className,
}: AnimatedCounterProps) {
  const safeTarget =
    typeof value === 'number' && Number.isFinite(value) ? value : null;
  const safeStaggerMs = Math.max(0, Number.isFinite(staggerDelayMs) ? staggerDelayMs : 0);

  const [displayValue, setDisplayValue] = useState<number | null>(safeTarget);
  const [isTweening, setIsTweening] = useState(false);
  const [isMorphingFormat, setIsMorphingFormat] = useState(false);
  const [deltaDirection, setDeltaDirection] = useState<'up' | 'down' | null>(null);
  const [morphEpoch, setMorphEpoch] = useState(0);
  const [morphDirection, setMorphDirection] = useState<'up' | 'down' | 'settle'>('settle');

  const currentRef = useRef<number | null>(safeTarget);
  const prevTargetRef = useRef<number | null>(safeTarget);
  const prevFormatSignatureRef = useRef<string>(`${formatKey ?? ''}|${transitionKey ?? ''}`);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const nextSignature = `${formatKey ?? ''}|${transitionKey ?? ''}`;
    if (prevFormatSignatureRef.current === nextSignature) return;
    prevFormatSignatureRef.current = nextSignature;
    if (prefersReducedMotion()) return;

    setIsMorphingFormat(true);
    if (morphDigits) {
      setMorphDirection('settle');
      setMorphEpoch((prev) => prev + 1);
    }
    const timer = window.setTimeout(() => setIsMorphingFormat(false), 240);
    return () => window.clearTimeout(timer);
  }, [formatKey, transitionKey, morphDigits]);

  useEffect(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (safeTarget === null) {
      currentRef.current = null;
      prevTargetRef.current = null;
      setDisplayValue(null);
      setIsTweening(false);
      setDeltaDirection(null);
      return;
    }

    const prevTarget = prevTargetRef.current;
    prevTargetRef.current = safeTarget;

    const startValue = currentRef.current;
    const effectiveDurationMs =
      startValue !== null && adaptiveDuration
        ? computeAdaptiveCounterDurationMs(startValue, safeTarget, durationMs)
        : durationMs;

    let directionTimer: number | null = null;
    if (
      prevTarget !== null &&
      prevTarget !== safeTarget &&
      !prefersReducedMotion()
    ) {
      const nextDir = safeTarget > prevTarget ? 'up' : 'down';
      if (morphDigits) {
        setMorphDirection(nextDir);
        setMorphEpoch((prev) => prev + 1);
      }
      if (highlightDelta) {
        setDeltaDirection(nextDir);
        const tintDurationMs = Math.min(760, safeStaggerMs + effectiveDurationMs + 60);
        directionTimer = window.setTimeout(() => setDeltaDirection(null), tintDurationMs);
      }
    }

    if (
      startValue === null ||
      startValue === safeTarget ||
      effectiveDurationMs <= 0 ||
      prefersReducedMotion()
    ) {
      currentRef.current = safeTarget;
      setDisplayValue(safeTarget);
      setIsTweening(false);
      return () => {
        if (directionTimer !== null) window.clearTimeout(directionTimer);
      };
    }

    const startTime = performance.now() + safeStaggerMs;
    setIsTweening(true);

    const tick = (now: number) => {
      if (now < startTime) {
        rafRef.current = window.requestAnimationFrame(tick);
        return;
      }

      const elapsed = now - startTime;
      const progress = Math.min(1, Math.max(0, elapsed / effectiveDurationMs));
      const { raw, display } = interpolateCounterValue(
        startValue,
        safeTarget,
        progress,
        easing
      );

      currentRef.current = raw;
      setDisplayValue(display);

      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = safeTarget;
        setDisplayValue(safeTarget);
        setIsTweening(false);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (directionTimer !== null) {
        window.clearTimeout(directionTimer);
      }
    };
  }, [safeTarget, durationMs, easing, adaptiveDuration, safeStaggerMs, highlightDelta, morphDigits]);

  const text = displayValue === null ? nullFallback : formatter(displayValue);

  const deltaToneClass =
    deltaDirection === 'up'
      ? 'text-emerald-700'
      : deltaDirection === 'down'
        ? 'text-amber-700'
        : '';

  const combinedClassName = [
    financialStatement ? 'wbh-statement-counter tabular-nums' : '',
    isMorphingFormat && !morphDigits ? 'wbh-statement-counter-morph' : '',
    deltaToneClass,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  if (morphDigits && !prefersReducedMotion() && morphEpoch > 0) {
    const morphAnimClass =
      morphDirection === 'up'
        ? 'wbh-digit-morph-up'
        : morphDirection === 'down'
          ? 'wbh-digit-morph-down'
          : 'wbh-digit-morph-settle';

    return (
      <span
        data-tweening={isTweening ? 'true' : undefined}
        data-morphing="true"
        data-easing={easing}
        aria-label={text}
        className={combinedClassName || undefined}
      >
        {Array.from(text).map((char, idx) => {
          const isNumericChar = char >= '0' && char <= '9';
          if (!isNumericChar) {
            return (
              <span key={`sep-${idx}-${char}`} aria-hidden="true">
                {char}
              </span>
            );
          }
          // Anchor key from right-to-left place value so thousands/ones digits morph cohesively
          const placeFromRight = text.length - idx;
          return (
            <span
              key={`d-${placeFromRight}-${morphEpoch}`}
              aria-hidden="true"
              className={`wbh-morph-char ${morphAnimClass}`}
              style={{ animationDelay: `${safeStaggerMs + Math.min(idx * 18, 90)}ms` }}
            >
              {char}
            </span>
          );
        })}
      </span>
    );
  }

  return (
    <span
      data-tweening={isTweening ? 'true' : undefined}
      data-easing={easing}
      className={combinedClassName || undefined}
    >
      {text}
    </span>
  );
}

/**
 * Triggers a brief compositor-only refresh pulse whenever filter state or date
 * range changes (after initial mount), without unmounting mounted AnimatedCounters.
 */
export function useKpiRefreshPulse(signature: string, durationMs = 240): boolean {
  return useKpiRefreshPulseState(signature, durationMs).isPulsing;
}

/**
 * Tracks both the active refresh pulse window and a monotonically increasing epoch
 * so rapid consecutive filter toggles can alternate compositor-only morph keyframes
 * without unmounting mounted AnimatedCounters or replaying initial entrance animations.
 */
export function useKpiRefreshPulseState(
  signature: string,
  durationMs = 240
): { isPulsing: boolean; pulseEpoch: number } {
  const prevRef = useRef<string>(signature);
  const [state, setState] = useState<{ isPulsing: boolean; pulseEpoch: number }>({
    isPulsing: false,
    pulseEpoch: 0,
  });

  useEffect(() => {
    if (prevRef.current === signature) return;
    prevRef.current = signature;
    if (prefersReducedMotion()) return;

    setState((prev) => ({ isPulsing: true, pulseEpoch: prev.pulseEpoch + 1 }));
    const timer = window.setTimeout(() => {
      setState((prev) => ({ ...prev, isPulsing: false }));
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [signature, durationMs]);

  return state;
}
