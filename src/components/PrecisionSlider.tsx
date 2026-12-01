import { type CSSProperties, type ReactNode, useState } from 'react';

export type PrecisionSliderTone = 'navy' | 'emerald' | 'amber' | 'red' | 'teal' | 'gold';

export interface PrecisionSliderMarker {
  value: number;
  label: string;
  tone?: PrecisionSliderTone;
  onClick?: () => void;
}

interface PrecisionSliderProps {
  id: string;
  label?: ReactNode;
  ariaLabel?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (nextValue: number) => void;
  formatValue?: (value: number) => string;
  formatTooltip?: (value: number) => string;
  accentTone?: PrecisionSliderTone;
  disabled?: boolean;
  darkSurface?: boolean;
  markers?: PrecisionSliderMarker[];
  helperLeft?: ReactNode;
  helperCenter?: ReactNode;
  helperRight?: ReactNode;
  statusHint?: ReactNode;
  customTrackBackground?: ReactNode;
  onDragStateChange?: (isDragging: boolean) => void;
}

const TONE_PALETTE: Record<
  PrecisionSliderTone,
  {
    fill: string;
    ring: string;
    halo: string;
    valueTextLight: string;
    valueTextDark: string;
    markerDot: string;
  }
> = {
  navy: {
    fill: 'linear-gradient(90deg, #1B365D 0%, #0A1628 100%)',
    ring: '#0A1628',
    halo: 'rgba(27, 54, 93, 0.22)',
    valueTextLight: 'text-[#0A1628]',
    valueTextDark: 'text-white',
    markerDot: 'bg-[#1B365D]',
  },
  emerald: {
    fill: 'linear-gradient(90deg, #10B981 0%, #059669 100%)',
    ring: '#059669',
    halo: 'rgba(5, 150, 105, 0.24)',
    valueTextLight: 'text-emerald-700',
    valueTextDark: 'text-emerald-300',
    markerDot: 'bg-emerald-600',
  },
  amber: {
    fill: 'linear-gradient(90deg, #F59E0B 0%, #D97706 100%)',
    ring: '#D97706',
    halo: 'rgba(217, 119, 6, 0.24)',
    valueTextLight: 'text-amber-700',
    valueTextDark: 'text-amber-300',
    markerDot: 'bg-amber-500',
  },
  red: {
    fill: 'linear-gradient(90deg, #EF4444 0%, #DC2626 100%)',
    ring: '#DC2626',
    halo: 'rgba(220, 38, 38, 0.24)',
    valueTextLight: 'text-red-700',
    valueTextDark: 'text-red-300',
    markerDot: 'bg-red-600',
  },
  teal: {
    fill: 'linear-gradient(90deg, #2BB5B2 0%, #0F766E 100%)',
    ring: '#0F766E',
    halo: 'rgba(43, 181, 178, 0.26)',
    valueTextLight: 'text-teal-700',
    valueTextDark: 'text-[#2BB5B2]',
    markerDot: 'bg-[#2BB5B2]',
  },
  gold: {
    fill: 'linear-gradient(90deg, #D4B46A 0%, #B89347 100%)',
    ring: '#C8A661',
    halo: 'rgba(200, 166, 97, 0.3)',
    valueTextLight: 'text-[#9A7A3A]',
    valueTextDark: 'text-[#C8A661]',
    markerDot: 'bg-[#C8A661]',
  },
};

export default function PrecisionSlider({
  id,
  label,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  onChange,
  formatValue,
  formatTooltip,
  accentTone = 'navy',
  disabled = false,
  darkSurface = false,
  markers,
  helperLeft,
  helperCenter,
  helperRight,
  statusHint,
  customTrackBackground,
  onDragStateChange,
}: PrecisionSliderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const pct = max > min ? Math.max(0, Math.min(100, ((clamped - min) / (max - min)) * 100)) : 0;

  const palette = TONE_PALETTE[accentTone];
  const displayValue = formatValue ? formatValue(clamped) : String(clamped);
  const tooltipText = formatTooltip ? formatTooltip(clamped) : displayValue;
  const showCallout = (isDragging || isFocused) && !disabled;

  // Keep the floating thumb tooltip cleanly inside [8%, 92%] so it never overflows left/right
  const calloutPct = Math.max(9, Math.min(91, pct));

  const setDragging = (next: boolean) => {
    setIsDragging(next);
    onDragStateChange?.(next);
  };

  const rangeStyle = {
    '--wbh-thumb-ring': palette.ring,
    '--wbh-thumb-halo': palette.halo,
  } as CSSProperties;

  const visibleMarkers = (markers ?? []).filter(
    (m) => Number.isFinite(m.value) && m.value >= min && m.value <= max
  );

  return (
    <div className={disabled ? 'opacity-50' : ''}>
      {label !== undefined && (
        <div className="flex items-center justify-between gap-2 text-xs font-medium mb-1">
          <label
            htmlFor={id}
            className={darkSurface ? 'text-slate-200' : 'text-slate-700'}
          >
            {label}
          </label>
          <div className="flex items-center gap-2 shrink-0">
            {statusHint}
            <span
              className={`font-mono font-bold tabular-nums transition-colors duration-150 ${
                darkSurface ? palette.valueTextDark : palette.valueTextLight
              }`}
            >
              {displayValue}
            </span>
          </div>
        </div>
      )}

      {/* Slider Rail Container */}
      <div className="relative flex items-center h-9 select-none">
        {/* Live Floating Callout (compositor opacity + transform only) */}
        <div
          aria-hidden="true"
          style={{ left: `${calloutPct}%` }}
          className={`pointer-events-none absolute -top-7 -translate-x-1/2 z-20 whitespace-nowrap px-2 py-0.5 rounded font-mono text-[11px] font-bold tabular-nums shadow-md transition-all duration-150 ${
            darkSurface
              ? 'bg-white text-[#0A1628]'
              : 'bg-[#0A1628] text-white'
          } ${
            showCallout
              ? 'opacity-100 translate-y-0 scale-100'
              : 'opacity-0 translate-y-1 scale-95'
          }`}
        >
          {tooltipText}
        </div>

        {/* Custom Track Layer (behind transparent native input) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 h-2 rounded-full overflow-hidden ${
            darkSurface ? 'bg-white/15' : 'bg-slate-200'
          }`}
        >
          {customTrackBackground ? (
            customTrackBackground
          ) : (
            <div
              style={{
                width: `${pct}%`,
                background: palette.fill,
              }}
              className="h-full rounded-full transition-[background] duration-200"
            />
          )}
        </div>

        {/* Benchmark Tick Marks on the Rail */}
        {visibleMarkers.map((marker) => {
          const mPct = max > min ? ((marker.value - min) / (max - min)) * 100 : 0;
          const mTone = TONE_PALETTE[marker.tone ?? 'gold'];
          return (
            <div
              key={`${marker.label}-${marker.value}`}
              aria-hidden="true"
              style={{ left: `${mPct}%` }}
              className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 flex flex-col items-center"
            >
              <span
                className={`block w-0.5 h-3.5 rounded-full ${
                  darkSurface ? 'bg-white/90 shadow-sm' : mTone.markerDot
                }`}
              />
            </div>
          );
        })}

        {/* Native Range Input for 100% native accessibility, touch, and keyboard support */}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-valuetext={tooltipText}
          style={rangeStyle}
          onPointerDown={() => setDragging(true)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onMouseUp={() => setDragging(false)}
          onTouchEnd={() => setDragging(false)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            setIsFocused(false);
            setDragging(false);
          }}
          onChange={(e) => onChange(Number(e.target.value))}
          className={`wbh-range relative z-10 w-full ${darkSurface ? 'wbh-range-dark' : ''}`}
        />
      </div>

      {/* Interactive Benchmark Quick-Snap Labels */}
      {visibleMarkers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 -mt-0.5 mb-0.5">
          {visibleMarkers.map((marker) => {
            const isAtMarker = Math.abs(clamped - marker.value) <= Math.max(step, (max - min) * 0.012);
            const mTone = TONE_PALETTE[marker.tone ?? 'gold'];
            const canClick = Boolean(marker.onClick) && !disabled;
            return canClick ? (
              <button
                key={`btn-${marker.label}-${marker.value}`}
                type="button"
                onClick={marker.onClick}
                className={`inline-flex items-center gap-1 text-[10px] font-mono tabular-nums transition-colors ${
                  isAtMarker
                    ? darkSurface
                      ? 'text-emerald-300 font-bold'
                      : 'text-emerald-700 font-bold'
                    : darkSurface
                      ? 'text-slate-300 hover:text-white underline underline-offset-2'
                      : 'text-slate-600 hover:text-[#1B365D] underline underline-offset-2'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${mTone.markerDot}`} aria-hidden="true" />
                <span>{marker.label}</span>
              </button>
            ) : (
              <span
                key={`lbl-${marker.label}-${marker.value}`}
                className={`inline-flex items-center gap-1 text-[10px] font-mono tabular-nums ${
                  darkSurface ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${mTone.markerDot}`} aria-hidden="true" />
                <span>{marker.label}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Scale Endpoints / Helper Footer */}
      {(helperLeft || helperCenter || helperRight) && (
        <div
          className={`flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums mt-0.5 ${
            darkSurface ? 'text-slate-400' : 'text-slate-400'
          }`}
        >
          <span>{helperLeft}</span>
          {helperCenter && <span className="text-center">{helperCenter}</span>}
          <span className="text-right">{helperRight}</span>
        </div>
      )}
    </div>
  );
}
