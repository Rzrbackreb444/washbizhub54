import { useId, type CSSProperties } from 'react';
import './WasherLoader.css';

/**
 * WashBizHub branded washer loader (brand v2 — the logo, alive).
 *
 * Navy line-art front-load washer (#1d3f63) with the teal location pin
 * (#17b3a6) standing upright in the drum while a ~6s wash cycle runs:
 * FILLING -> WASHING -> SPINNING -> settle (pin drop-in bounce + dial glow).
 * Pure inline SVG + CSS animations; no JS loop, no external assets.
 *
 * Sizes: `full` (~180px, page/section brand moment), `medium` (~96px),
 * `small` (~40px, simplified drum + water + pin, for inline waits).
 * Honors prefers-reduced-motion: static washer + a single LOADING caption.
 *
 * Styles live in WasherLoader.css (shared with the pre-boot splash inlined
 * in index.html, which renders this same markup before the bundle loads).
 */
export type WasherLoaderSize = 'full' | 'medium' | 'small';

const SIZE_PX: Record<WasherLoaderSize, number> = {
  full: 180,
  medium: 96,
  small: 40,
};

export interface WasherLoaderProps {
  size?: WasherLoaderSize;
  /** Phase caption under the machine. Defaults to true except at `small`. */
  showLabel?: boolean;
  /** Set false when an ancestor already provides a live region. */
  announce?: boolean;
  ariaLabel?: string;
  className?: string;
}

export default function WasherLoader({
  size = 'full',
  showLabel,
  announce = true,
  ariaLabel = 'Loading, please wait',
  className,
}: WasherLoaderProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const clipId = `wbh2Clip-${uid}`;
  const simple = size === 'small';
  const labelVisible = showLabel ?? !simple;

  const rootProps = announce
    ? { role: 'status', 'aria-label': ariaLabel }
    : { role: 'presentation' as const, 'aria-hidden': true };

  return (
    <div
      {...rootProps}
      className={`wbh2${simple ? ' wbh2-simple' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--wbh2-size': `${SIZE_PX[size]}px` } as CSSProperties}
    >
      <svg
        viewBox={simple ? '37 55 126 126' : '0 0 200 216'}
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {!simple && (
          <ellipse
            className="wbh2-shadow"
            cx="100"
            cy="204"
            rx="62"
            ry="6"
            fill="var(--wbh2-navy)"
            opacity=".12"
          />
        )}
        <g className="wbh2-body">
          {!simple && (
            <>
              <rect
                className="wbh2-frame"
                x="32"
                y="14"
                width="136"
                height="182"
                rx="10"
                fill="var(--wbh2-paper)"
                stroke="var(--wbh2-navy)"
                strokeWidth="6"
              />
              <g className="wbh2-panel">
                <line x1="32" y1="52" x2="168" y2="52" stroke="var(--wbh2-navy)" strokeWidth="6" />
                <line x1="86" y1="14" x2="86" y2="52" stroke="var(--wbh2-navy)" strokeWidth="6" />
                <rect x="46" y="29" width="26" height="7" rx="3.5" fill="var(--wbh2-navy)" />
                <circle cx="106" cy="33" r="9" fill="none" stroke="var(--wbh2-navy)" strokeWidth="5" />
                <rect x="128" y="26" width="30" height="14" rx="2" fill="var(--wbh2-navy)" />
                <circle
                  className="wbh2-glow"
                  cx="106"
                  cy="33"
                  r="13"
                  fill="none"
                  stroke="var(--wbh2-teal)"
                  strokeWidth="3"
                />
              </g>
            </>
          )}
          <circle cx="100" cy="118" r="57" fill="none" stroke="var(--wbh2-navy)" strokeWidth="6" />
          <clipPath id={clipId}>
            <circle cx="100" cy="118" r="50" />
          </clipPath>
          <g clipPath={`url(#${clipId})`}>
            <circle cx="100" cy="118" r="50" fill="#f4f8fa" />
            <g className="wbh2-water">
              <g className="wbh2-wave">
                <path
                  d="M30 74 Q 55 64 80 74 T 130 74 T 180 74 V 180 H 30 Z"
                  fill="var(--wbh2-teal)"
                  opacity=".85"
                />
                <path
                  d="M30 80 Q 55 72 80 80 T 130 80 T 180 80 V 180 H 30 Z"
                  fill="var(--wbh2-teal-dark)"
                  opacity=".55"
                />
              </g>
            </g>
            <g className="wbh2-load">
              <circle
                cx="100"
                cy="118"
                r="41"
                fill="none"
                stroke="var(--wbh2-navy)"
                strokeWidth="3"
                strokeDasharray="4 8"
                opacity=".65"
              />
              <path d="M70 132 q9 -15 24 -8 q13 6 4 17 q-15 7 -28 -9" fill="#f59e0b" opacity=".9" />
              <path
                d="M104 96 q15 -6 21 7 q4 11 -9 15 q-13 2 -15 -9 q-1 -9 3 -13"
                fill="#7dd3fc"
                opacity=".9"
              />
              <path
                d="M80 100 q-11 2 -11 11 q0 8 9 9 q9 0 10 -8 q0 -10 -8 -12"
                fill="#ffffff"
                opacity=".95"
              />
            </g>
            <g className="wbh2-bubbles" fill="#ffffff">
              <circle cx="80" cy="142" r="3.4" />
              <circle cx="98" cy="148" r="2.5" />
              <circle cx="116" cy="140" r="3" />
              <circle cx="90" cy="152" r="2.2" />
            </g>
            <path
              d="M64 88 A 48 48 0 0 1 94 70"
              fill="none"
              stroke="#ffffff"
              strokeOpacity=".5"
              strokeWidth="6"
              strokeLinecap="round"
            />
          </g>
          {/* The brand pin: upright, centered, above the wash. */}
          <g className="wbh2-pin">
            <path
              d="M100 84 C 84 84 74 95 74 108 C 74 126 100 148 100 148 C 100 148 126 126 126 108 C 126 95 116 84 100 84 Z"
              fill="var(--wbh2-teal)"
              stroke="#ffffff"
              strokeWidth="3"
            />
            <circle cx="100" cy="107" r="10" fill="#ffffff" />
          </g>
          {!simple && (
            <path
              className="wbh2-handle"
              d="M168 96 a 22 26 0 0 1 0 44"
              fill="none"
              stroke="var(--wbh2-navy)"
              strokeWidth="6"
            />
          )}
        </g>
      </svg>
      {labelVisible && (
        <div className="wbh2-label" aria-hidden="true">
          <span className="wbh2-pf">FILLING</span>
          <span className="wbh2-pw">WASHING</span>
          <span className="wbh2-ps">SPINNING</span>
          <span className="wbh2-pl">LOADING</span>
        </div>
      )}
    </div>
  );
}
