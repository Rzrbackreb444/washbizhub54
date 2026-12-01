import { useEffect, useRef, useState } from 'react';

interface UseSpringValueOptions {
  /** Spring stiffness (higher = snappier tracking). Default: 240 */
  stiffness?: number;
  /** Spring damping (higher = less overshoot). Default: 26 */
  damping?: number;
  /** Minimum delta & velocity before settling to exact target. Default: 0.0008 */
  precision?: number;
  /** Skip animation and snap immediately (e.g. reduced motion). */
  immediate?: boolean;
}

/**
 * Lightweight 60fps damped spring physics interpolator using requestAnimationFrame.
 * Produces liquid-smooth gauge needle & arc motion while dragging sliders or
 * snapping to benchmark thresholds, with zero external dependencies and 0% idle CPU.
 */
export function useSpringValue(
  target: number,
  options: UseSpringValueOptions = {}
): number {
  const {
    stiffness = 240,
    damping = 26,
    precision = 0.0008,
    immediate = false,
  } = options;

  const safeTarget = Number.isFinite(target) ? target : 0;
  const [displayValue, setDisplayValue] = useState<number>(safeTarget);

  const currentRef = useRef<number>(safeTarget);
  const velocityRef = useRef<number>(0);
  const targetRef = useRef<number>(safeTarget);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);
  const paramsRef = useRef({ stiffness, damping, precision });

  paramsRef.current = { stiffness, damping, precision };
  targetRef.current = safeTarget;

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (immediate || prefersReducedMotion) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      currentRef.current = safeTarget;
      velocityRef.current = 0;
      lastTimeRef.current = null;
      setDisplayValue(safeTarget);
      return;
    }

    if (
      Math.abs(targetRef.current - currentRef.current) <= paramsRef.current.precision &&
      Math.abs(velocityRef.current) <= paramsRef.current.precision
    ) {
      currentRef.current = targetRef.current;
      velocityRef.current = 0;
      setDisplayValue(targetRef.current);
      return;
    }

    if (rafRef.current !== null) {
      // Animation loop is already running and will pick up the updated targetRef smoothly.
      return;
    }

    lastTimeRef.current = null;

    const step = (now: number) => {
      if (lastTimeRef.current === null) {
        lastTimeRef.current = now;
      }
      // Clamp dt to 32ms max to prevent instability after tab backgrounding
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;

      const { stiffness: k, damping: c, precision: eps } = paramsRef.current;
      const displacement = currentRef.current - targetRef.current;
      const springForce = -k * displacement;
      const dampingForce = -c * velocityRef.current;
      const acceleration = springForce + dampingForce;

      velocityRef.current += acceleration * dt;
      currentRef.current += velocityRef.current * dt;

      if (
        Math.abs(currentRef.current - targetRef.current) <= eps &&
        Math.abs(velocityRef.current) <= eps * 10
      ) {
        currentRef.current = targetRef.current;
        velocityRef.current = 0;
        lastTimeRef.current = null;
        rafRef.current = null;
        setDisplayValue(targetRef.current);
        return;
      }

      setDisplayValue(currentRef.current);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [safeTarget, immediate]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  return displayValue;
}
