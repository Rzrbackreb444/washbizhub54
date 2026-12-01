import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Info, PlayCircle } from 'lucide-react';
import CleanbiVideoModal from './CleanbiVideoModal';

interface TooltipCoords {
  top: number;
  left: number;
  placement: 'bottom' | 'top';
}

const TOOLTIP_WIDTH = 368;
const VIEWPORT_MARGIN = 12;

export default function PerformanceScoreInfoTooltip() {
  const [open, setOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const suppressFocusOpenRef = useRef(false);
  const tooltipId = useId();

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = panelRef.current?.offsetHeight ?? 320;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportW - TOOLTIP_WIDTH - VIEWPORT_MARGIN);
    const preferredLeft = rect.right - TOOLTIP_WIDTH;
    const left = Math.min(maxLeft, Math.max(VIEWPORT_MARGIN, preferredLeft));

    const spaceBelow = viewportH - rect.bottom - VIEWPORT_MARGIN;
    const placeAbove = spaceBelow < estimatedHeight && rect.top > estimatedHeight + VIEWPORT_MARGIN;
    const top = placeAbove
      ? Math.max(VIEWPORT_MARGIN, rect.top - estimatedHeight - 8)
      : Math.min(viewportH - estimatedHeight - VIEWPORT_MARGIN, rect.bottom + 8);

    setCoords({
      top: Math.max(VIEWPORT_MARGIN, top),
      left,
      placement: placeAbove ? 'top' : 'bottom',
    });
  }, []);

  const openTooltip = useCallback(() => {
    clearCloseTimer();
    setOpen(true);
  }, [clearCloseTimer]);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 140);
  }, [clearCloseTimer]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);

    const handleScrollOrResize = () => updatePosition();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clearCloseTimer();
        suppressFocusOpenRef.current = true;
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      clearCloseTimer();
      setOpen(false);
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open, updatePosition, clearCloseTimer]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="performance-score-info-trigger"
        aria-label="How Performance Score is calculated"
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={openTooltip}
        onMouseLeave={scheduleClose}
        onFocus={() => {
          if (suppressFocusOpenRef.current) {
            suppressFocusOpenRef.current = false;
            return;
          }
          openTooltip();
        }}
        onBlur={scheduleClose}
        onClick={(event) => {
          event.stopPropagation();
          clearCloseTimer();
          setOpen((prev) => !prev);
        }}
        className="inline-flex items-center justify-center w-5 h-5 rounded text-slate-400 hover:text-[#0A1628] hover:bg-slate-200/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            id={tooltipId}
            role="tooltip"
            data-testid="performance-score-info-tooltip"
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `min(${TOOLTIP_WIDTH}px, calc(100vw - ${VIEWPORT_MARGIN * 2}px))`,
              zIndex: 70,
            }}
            className="rounded-lg border border-slate-200 bg-white shadow-xl text-left text-xs text-slate-700 p-4 leading-relaxed"
          >
            <div className="flex items-baseline justify-between gap-3 pb-2.5 mb-2.5 border-b border-slate-100">
              <span className="text-[13px] font-bold tracking-tight text-[#0A1628]">
                Performance Score Formula
              </span>
              <span className="font-mono tabular-nums text-[11px] font-semibold text-[#9A742B]">
                0 – 100 pts
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-[#0A1628]">1. CLEANBI™ Location Weight</span>
                  <span className="font-mono tabular-nums font-semibold text-[#1D8F8C]">
                    50% · 0–50 pts
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Calculated as{' '}
                  <span className="font-mono text-[#0A1628]">round(CLEANBI × 0.50)</span>. Reflects
                  trade-area demographics, competition radius, site grade, and fleet readiness.
                </p>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-[#0A1628]">2. Monthly Revenue Velocity</span>
                  <span className="font-mono tabular-nums font-semibold text-[#9A742B]">
                    35% · 0–35 pts
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Piecewise commercial laundromat benchmark:
                </p>
                <div className="mt-1 space-y-1 text-[11px] font-mono tabular-nums text-slate-600 bg-slate-50 border border-slate-200/80 rounded px-2.5 py-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="whitespace-nowrap">$0 – $15k/mo</span>
                    <span className="text-[#0A1628] whitespace-nowrap">(Rev / $15k) × 22 pts</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="whitespace-nowrap">$15k – $30k/mo</span>
                    <span className="text-[#0A1628] whitespace-nowrap">22 + (Rev−$15k)/$15k × 13</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="whitespace-nowrap">$30k+/mo flagship</span>
                    <span className="text-emerald-700 font-semibold whitespace-nowrap">35 pts max</span>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-[#0A1628]">3. Rent-to-Revenue Health</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-700">
                    15% · 0–15 pts
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600 font-mono tabular-nums">
                  ≤18%: 15 · ≤22%: 11 · ≤26%: 6 · &gt;26%: 2 pts
                </p>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
              <span className="font-semibold text-emerald-700">82+ Top</span>
              <span className="font-semibold text-[#1D8F8C]">68–81 Strong</span>
              <span className="font-semibold text-amber-700">52–67 Watch</span>
              <span className="font-semibold text-red-700">&lt;52 At Risk</span>
            </div>

            <p className="mt-2 text-[10.5px] text-slate-500">
              Sparkline compares the store&apos;s current score against the prior period across the
              active date range.
            </p>

            <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                <PlayCircle className="w-3.5 h-3.5 text-[#1D8F8C] shrink-0" aria-hidden="true" />
                <span>15s CLEANBI™ Grading Walkthrough</span>
              </span>
              <button
                type="button"
                data-testid="performance-score-learn-more"
                onClick={(event) => {
                  event.stopPropagation();
                  clearCloseTimer();
                  setOpen(false);
                  setVideoModalOpen(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0A1628] hover:text-[#1D8F8C] underline underline-offset-4 decoration-[#C8A661] transition-colors whitespace-nowrap shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
              >
                <span>Learn More</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>,
          document.body
        )}

      <CleanbiVideoModal
        open={videoModalOpen}
        onClose={() => {
          setVideoModalOpen(false);
          suppressFocusOpenRef.current = true;
          triggerRef.current?.focus();
        }}
      />
    </>
  );
}
