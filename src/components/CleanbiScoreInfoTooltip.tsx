import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Info } from 'lucide-react';
import CleanbiMethodologyModal from './CleanbiMethodologyModal';
import {
  computeCleanbiScoreBreakdown,
  describePortfolioStoreCleanbi,
  scoreToDetailedGradeLabel,
  type CleanbiBreakdownInput,
  type CleanbiScoreBreakdownResult,
} from '../engines/cleanbi-scoring-breakdown';
import type { LocationStatus } from '../types/washbiz';

interface TooltipCoords {
  top: number;
  left: number;
  placement: 'bottom' | 'top';
}

const TOOLTIP_WIDTH = 360;
const VIEWPORT_MARGIN = 12;

export interface CleanbiScoreInfoTooltipProps {
  /** Context determines which specific metrics are summarized inside the popover */
  variant: 'portfolio_average' | 'store_row' | 'site_score';
  score: number | null;
  /** Optional explicit breakdown (for live site scores or synced stores) */
  siteBreakdown?: CleanbiScoreBreakdownResult | null;
  /** Optional input to compute site breakdown when siteBreakdown isn't precomputed */
  siteBreakdownInput?: CleanbiBreakdownInput;
  /** Store-specific details for BrokerWorkspaceApp store rows */
  storeContext?: {
    storeName: string;
    address: string;
    status: LocationStatus;
    explicitSavedScore?: number | null;
    isSyncedAddress?: boolean;
    machineCount: number;
    operationalCount: number;
    monthlyRent: number;
    monthlyRevenue: number;
    rentToRevenuePercent: number;
  };
  /** Portfolio aggregate details for Average CLEANBI™ Score summary card */
  portfolioContext?: {
    locationCount: number;
    activeLocationCount: number;
    syncedAddress?: string | null;
  };
  /** Visual styling variant for dark Navy headers vs light cards */
  surfaceTone?: 'light' | 'dark';
  /** Optional handler to jump to CLEANBI Prospector tab inside BrokerWorkspaceApp */
  onOpenCleanbiProspector?: () => void;
  /** Optional handler to open a parent-managed modal instead of the internal one */
  onOpenMethodologyModal?: () => void;
  testId?: string;
}

export default function CleanbiScoreInfoTooltip({
  variant,
  score,
  siteBreakdown,
  siteBreakdownInput,
  storeContext,
  portfolioContext,
  surfaceTone = 'light',
  onOpenCleanbiProspector,
  onOpenMethodologyModal,
  testId = 'cleanbi-score-info-trigger',
}: CleanbiScoreInfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const [internalModalOpen, setInternalModalOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const suppressFocusOpenRef = useRef(false);
  const tooltipId = useId();

  const resolvedScore = typeof score === 'number' && Number.isFinite(score) ? score : 78;

  const computedBreakdown = useMemo<CleanbiScoreBreakdownResult>(() => {
    if (siteBreakdown) return siteBreakdown;
    if (siteBreakdownInput) return computeCleanbiScoreBreakdown(siteBreakdownInput);
    return computeCleanbiScoreBreakdown({ displayedScore: resolvedScore });
  }, [siteBreakdown, siteBreakdownInput, resolvedScore]);

  const storeProvenance = useMemo(() => {
    if (variant !== 'store_row' || !storeContext) return null;
    return describePortfolioStoreCleanbi({
      cleanbiScore: resolvedScore,
      explicitSavedScore: storeContext.explicitSavedScore,
      isSyncedAddress: storeContext.isSyncedAddress,
      syncedSiteBreakdown: storeContext.isSyncedAddress ? computedBreakdown : null,
      status: storeContext.status,
      machineCount: storeContext.machineCount,
      operationalCount: storeContext.operationalCount,
      monthlyRent: storeContext.monthlyRent,
      monthlyRevenue: storeContext.monthlyRevenue,
      rentToRevenuePercent: storeContext.rentToRevenuePercent,
    });
  }, [variant, storeContext, resolvedScore, computedBreakdown]);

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
    const estimatedHeight = panelRef.current?.offsetHeight ?? 310;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportW - TOOLTIP_WIDTH - VIEWPORT_MARGIN);
    const preferredLeft =
      rect.left + TOOLTIP_WIDTH <= viewportW - VIEWPORT_MARGIN
        ? rect.left - 12
        : rect.right - TOOLTIP_WIDTH;
    const left = Math.min(maxLeft, Math.max(VIEWPORT_MARGIN, preferredLeft));

    const spaceBelow = viewportH - rect.bottom - VIEWPORT_MARGIN;
    const placeAbove =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight + VIEWPORT_MARGIN;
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
    }, 150);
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

  const gradeLabel =
    score !== null && Number.isFinite(score) ? scoreToDetailedGradeLabel(score) : null;

  const triggerToneClass =
    surfaceTone === 'dark'
      ? 'text-white/70 hover:text-white hover:bg-white/10'
      : 'text-slate-400 hover:text-[#0A1628] hover:bg-slate-200/70';

  const ariaLabel =
    variant === 'store_row' && storeContext
      ? `How CLEANBI score ${Math.round(resolvedScore)} for ${storeContext.storeName} is calculated`
      : variant === 'portfolio_average'
        ? 'How Average CLEANBI Score is calculated'
        : `How CLEANBI grade ${gradeLabel ?? ''} (${Math.round(resolvedScore)}/100) is calculated`;

  const handleOpenBreakdown = (event: React.MouseEvent) => {
    event.stopPropagation();
    clearCloseTimer();
    setOpen(false);
    if (onOpenMethodologyModal) {
      onOpenMethodologyModal();
    } else {
      setInternalModalOpen(true);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid={testId}
        aria-label={ariaLabel}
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
        className={`inline-flex items-center justify-center w-5 h-5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] shrink-0 ${triggerToneClass}`}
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
            data-testid={`${testId}-popover`}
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
            {/* Header */}
            <div className="flex items-baseline justify-between gap-3 pb-2.5 mb-2.5 border-b border-slate-100">
              <div className="min-w-0">
                <span className="text-[13px] font-bold tracking-tight text-[#0A1628] block truncate">
                  {variant === 'store_row' && storeContext
                    ? `${storeContext.storeName} · CLEANBI™`
                    : variant === 'portfolio_average'
                      ? 'CLEANBI™ Location Score Drivers'
                      : 'CLEANBI™ Site Grade Inputs'}
                </span>
                {storeProvenance && (
                  <span className="text-[11px] text-slate-500 block mt-0.5">
                    {storeProvenance.sourceLabel}
                  </span>
                )}
              </div>
              {score !== null && Number.isFinite(score) && gradeLabel && (
                <span className="font-mono tabular-nums text-xs font-bold text-[#1D8F8C] whitespace-nowrap shrink-0">
                  {gradeLabel} · {Number.isInteger(score) ? score : score.toFixed(1)}/100
                </span>
              )}
            </div>

            {/* Store-specific provenance rows */}
            {variant === 'store_row' && storeProvenance && (
              <div className="space-y-2.5">
                <div className="space-y-1.5 bg-slate-50 border border-slate-200/80 rounded px-2.5 py-2">
                  {storeProvenance.rows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-baseline justify-between gap-2 text-[11px]"
                    >
                      <span className="text-slate-600">{row.label}</span>
                      <span className="font-mono tabular-nums text-[#0A1628] text-right">
                        {row.value}
                        {row.deltaLabel && (
                          <span
                            className={`ml-1.5 font-semibold ${
                              row.deltaLabel.startsWith('-')
                                ? 'text-red-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            ({row.deltaLabel})
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-slate-600">{storeProvenance.summaryNote}</p>
              </div>
            )}

            {/* Portfolio Average breakdown */}
            {variant === 'portfolio_average' && (
              <div className="space-y-2.5">
                {portfolioContext && portfolioContext.locationCount > 0 && (
                  <p className="text-[11px] text-slate-600">
                    Mean across{' '}
                    <strong className="font-mono tabular-nums text-[#0A1628]">
                      {portfolioContext.locationCount}
                    </strong>{' '}
                    saved location{portfolioContext.locationCount === 1 ? '' : 's'} (
                    {portfolioContext.activeLocationCount} active). Each store uses its synced
                    CLEANBI™ address audit or operational underwriting baseline.
                  </p>
                )}
                <div className="space-y-1.5 bg-slate-50 border border-slate-200/80 rounded px-2.5 py-2">
                  {computedBreakdown.factors.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-baseline justify-between gap-3 text-[11px]"
                    >
                      <span className="font-medium text-[#0A1628]">{f.shortLabel}</span>
                      <span className="font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {f.variableWeightPct}% wt ·{' '}
                        {f.minPoints >= 0 ? `+${f.minPoints}` : f.minPoints} to +{f.maxPoints} pts
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  Base 54 + Census ACS renter share &amp; household income + Google Places 1–3 mi
                  rival density + 1-mi catchment (clamped 55–96).
                </p>
              </div>
            )}

            {/* Live Site Score breakdown */}
            {variant === 'site_score' && (
              <div className="space-y-2.5">
                <div className="space-y-1.5 bg-slate-50 border border-slate-200/80 rounded px-2.5 py-2">
                  <div className="flex items-baseline justify-between gap-2 text-[11px] pb-1 border-b border-slate-200/70">
                    <span className="text-slate-600">Model Baseline</span>
                    <span className="font-mono tabular-nums font-semibold text-[#0A1628]">
                      {computedBreakdown.baseScore} pts
                    </span>
                  </div>
                  {computedBreakdown.factors.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-baseline justify-between gap-2 text-[11px]"
                    >
                      <span className="text-slate-600 truncate">
                        {f.shortLabel}{' '}
                        <span className="text-slate-400">({f.variableWeightPct}%)</span>
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold whitespace-nowrap ${
                          f.pointsEarned < 0 ? 'text-red-700' : 'text-[#0A1628]'
                        }`}
                      >
                        {f.pointsEarned >= 0 ? '+' : ''}
                        {f.pointsEarned} pts
                      </span>
                    </div>
                  ))}
                </div>
                {computedBreakdown.isManualOverride && (
                  <p className="text-[11px] text-amber-800">
                    Slider override active: testing {computedBreakdown.displayedScore}/100 vs.
                    computed {computedBreakdown.computedScore}/100.
                  </p>
                )}
              </div>
            )}

            {/* Grade Scale Footer */}
            <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums">
              <span className="font-semibold text-emerald-700">A 85+</span>
              <span className="font-semibold text-[#1D8F8C]">B 70–84</span>
              <span className="font-semibold text-amber-700">C 55–69</span>
              <span className="font-semibold text-red-700">&lt;55 Work</span>
            </div>

            {/* Footer Action Row */}
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid={`${testId}-open-breakdown`}
                onClick={handleOpenBreakdown}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0A1628] hover:text-[#1D8F8C] underline underline-offset-4 decoration-[#C8A661] transition-colors whitespace-nowrap shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
              >
                <span>Full Score Breakdown</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>

              {onOpenCleanbiProspector && (
                <button
                  type="button"
                  data-testid={`${testId}-open-prospector`}
                  onClick={(event) => {
                    event.stopPropagation();
                    clearCloseTimer();
                    setOpen(false);
                    onOpenCleanbiProspector();
                  }}
                  className="text-[11px] font-medium text-slate-600 hover:text-[#0A1628] whitespace-nowrap shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                >
                  Open Prospector
                </button>
              )}
            </div>
          </div>,
          document.body
        )}

      {!onOpenMethodologyModal && (
        <CleanbiMethodologyModal
          open={internalModalOpen}
          onClose={() => {
            setInternalModalOpen(false);
            suppressFocusOpenRef.current = true;
            triggerRef.current?.focus();
          }}
          breakdown={computedBreakdown}
          addressLabel={storeContext?.address ?? portfolioContext?.syncedAddress ?? null}
          onNavigateToCleanbi={onOpenCleanbiProspector}
        />
      )}
    </>
  );
}
