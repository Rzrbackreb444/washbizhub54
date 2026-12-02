import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import {
  CLEANBI_GRADE_BANDS,
  CLEANBI_SCORE_MAX_LIVE,
  CLEANBI_SCORE_MIN_LIVE,
  CLEANBI_TOTAL_VARIABLE_POINTS,
  type CleanbiFactorBreakdown,
  type CleanbiScoreBreakdownResult,
} from '../engines/cleanbi-scoring-breakdown';

interface CleanbiCalculationBreakdownProps {
  breakdown: CleanbiScoreBreakdownResult;
  addressLabel?: string | null;
  onResetToComputedScore?: () => void;
  /** Compact layout when embedded inside a modal */
  compact?: boolean;
}

function formatSignedPoints(points: number): string {
  return `${points >= 0 ? '+' : ''}${points} pts`;
}

function factorBarColor(factorId: CleanbiFactorBreakdown['id'], points: number): string {
  if (points < 0) return '#DC2626';
  switch (factorId) {
    case 'renter_density':
      return '#1D8F8C';
    case 'median_income':
      return '#C8A661';
    case 'competition':
      return '#1B365D';
    case 'population_density':
      return '#475569';
  }
}

export function CleanbiCalculationBreakdown({
  breakdown,
  addressLabel,
  onResetToComputedScore,
  compact = false,
}: CleanbiCalculationBreakdownProps) {
  const [expandedFactorId, setExpandedFactorId] = useState<string | null>(null);

  const positiveEarned = breakdown.factors.reduce(
    (sum, f) => sum + Math.max(0, f.pointsEarned),
    0
  );
  const penaltyPoints = breakdown.factors.reduce(
    (sum, f) => sum + Math.min(0, f.pointsEarned),
    0
  );

  return (
    <div
      data-testid="cleanbi-calculation-breakdown"
      className={compact ? 'space-y-5' : 'space-y-6'}
    >
      {/* Equation & Stacked Score Composition */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {addressLabel ? `Active Site · ${addressLabel}` : 'CLEANBI™ 0–100 Composite Equation'}
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 font-mono tabular-nums text-sm text-[#0A1628]">
              <span className="font-semibold">Base {breakdown.baseScore}</span>
              {breakdown.factors.map((f) => (
                <span key={f.id} className="inline-flex items-baseline gap-1">
                  <span className="text-slate-400">{f.pointsEarned >= 0 ? '+' : '−'}</span>
                  <span
                    className={
                      f.pointsEarned < 0
                        ? 'font-semibold text-red-700'
                        : 'font-semibold text-[#0A1628]'
                    }
                  >
                    {Math.abs(f.pointsEarned)}
                  </span>
                  <span className="text-[11px] font-sans text-slate-500">{f.shortLabel}</span>
                </span>
              ))}
              <span className="text-slate-400">=</span>
              <span className="font-bold text-[#0A1628]">
                {breakdown.computedScore} / 100 ({breakdown.computedGrade})
              </span>
              {breakdown.wasClamped && (
                <span className="text-[11px] font-sans text-slate-500">
                  (raw {breakdown.rawTotal}, clamped {CLEANBI_SCORE_MIN_LIVE}–{CLEANBI_SCORE_MAX_LIVE})
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 text-left sm:text-right font-mono tabular-nums">
            <span className="text-xs text-slate-500">Displayed: </span>
            <span className="text-sm font-bold text-[#0A1628]">
              {breakdown.displayedScore}/100 · {breakdown.displayedGrade}
            </span>
          </div>
        </div>

        {/* Manual Slider Override Notice */}
        {breakdown.isManualOverride && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-950">
            <span>
              Slider simulation active: testing{' '}
              <strong className="font-mono tabular-nums">{breakdown.displayedScore}/100</strong> vs.
              site-calculated{' '}
              <strong className="font-mono tabular-nums">{breakdown.computedScore}/100</strong>.
            </span>
            {onResetToComputedScore && (
              <button
                type="button"
                onClick={onResetToComputedScore}
                className="inline-flex items-center gap-1 font-semibold text-[#0A1628] underline underline-offset-4 hover:text-[#1D8F8C] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset to {breakdown.computedScore}</span>
              </button>
            )}
          </div>
        )}

        {/* Stacked Horizontal Composition Bar (0 to 100 scale) */}
        <div className="space-y-1.5">
          <div
            className="h-3 w-full rounded bg-slate-100 overflow-hidden flex"
            role="img"
            aria-label={`CLEANBI score composition: Base ${breakdown.baseScore} plus ${positiveEarned} positive factor points${penaltyPoints < 0 ? ` minus ${Math.abs(penaltyPoints)} saturation penalty` : ''}, totaling ${breakdown.computedScore} out of 100`}
          >
            <div
              style={{ width: `${breakdown.baseScore}%`, backgroundColor: '#CBD5E1' }}
              className="h-full border-r border-white/80"
              title={`Base Baseline: ${breakdown.baseScore} pts`}
            />
            {breakdown.factors.map((f) => {
              if (f.pointsEarned <= 0) return null;
              return (
                <div
                  key={f.id}
                  style={{
                    width: `${f.pointsEarned}%`,
                    backgroundColor: factorBarColor(f.id, f.pointsEarned),
                  }}
                  className="h-full border-r border-white/80"
                  title={`${f.label}: ${formatSignedPoints(f.pointsEarned)}`}
                />
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-slate-600">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" aria-hidden="true" />
                <span>Base ({breakdown.baseScore})</span>
              </span>
              {breakdown.factors.map((f) => (
                <span key={f.id} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-xs inline-block"
                    style={{ backgroundColor: factorBarColor(f.id, f.pointsEarned) }}
                    aria-hidden="true"
                  />
                  <span>
                    {f.shortLabel} ({f.variableWeightPct}% wt)
                  </span>
                </span>
              ))}
            </div>
            <span className="font-mono tabular-nums text-slate-500">
              Max variable swing: +{CLEANBI_TOTAL_VARIABLE_POINTS} / −5 pts
            </span>
          </div>
        </div>
      </div>

      {/* Factor Weight Table */}
      <div className="border-t border-slate-200 pt-4">
        <div className="flex items-baseline justify-between gap-3 mb-3">
          <h4 className="text-xs font-semibold text-[#0A1628]">
            Weighted Data Inputs &amp; Point Rubrics
          </h4>
          <span className="text-[11px] text-slate-500">
            Click any factor to inspect exact scoring tiers
          </span>
        </div>

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white overflow-hidden">
          {breakdown.factors.map((factor) => {
            const isExpanded = expandedFactorId === factor.id;
            const fillPct =
              factor.maxPoints > 0
                ? Math.max(0, Math.min(100, Math.round((Math.max(0, factor.pointsEarned) / factor.maxPoints) * 100)))
                : 0;

            return (
              <div key={factor.id} data-testid={`cleanbi-factor-row-${factor.id}`}>
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedFactorId((prev) => (prev === factor.id ? null : factor.id))
                  }
                  className="w-full text-left px-4 py-3 hover:bg-slate-50/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C8A661]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
                    <div className="sm:col-span-5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#0A1628] truncate">
                          {factor.label}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span className={factor.isLiveSource ? 'text-[#1D8F8C] font-medium' : ''}>
                          {factor.dataSourceLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {factor.variableWeightPct}% weight
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-4 min-w-0">
                      <div className="text-xs font-mono tabular-nums text-[#0A1628] truncate">
                        {factor.currentReading}
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${factor.pointsEarned < 0 ? 100 : fillPct}%`,
                            backgroundColor: factorBarColor(factor.id, factor.pointsEarned),
                          }}
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-3 flex items-center justify-between sm:justify-end gap-2">
                      <div className="text-left sm:text-right font-mono tabular-nums">
                        <div
                          className={`text-sm font-bold ${
                            factor.pointsEarned < 0
                              ? 'text-red-700'
                              : factor.pointsEarned >= factor.maxPoints * 0.75
                                ? 'text-emerald-700'
                                : 'text-[#0A1628]'
                          }`}
                        >
                          {formatSignedPoints(factor.pointsEarned)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          range {factor.minPoints >= 0 ? `+${factor.minPoints}` : factor.minPoints} to +{factor.maxPoints}
                        </div>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 pb-3.5 pt-1 bg-[#F8FAFC] border-t border-slate-100 space-y-2.5">
                    <p className="text-xs text-slate-600 leading-relaxed">{factor.description}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                      {factor.tiers.map((tier) => (
                        <div
                          key={tier.condition}
                          className={`flex items-baseline justify-between gap-3 px-2.5 py-1.5 rounded border ${
                            tier.isActive
                              ? 'border-[#1D8F8C]/50 bg-white text-[#0A1628] font-semibold'
                              : 'border-slate-200/70 bg-white/60 text-slate-600'
                          }`}
                        >
                          <span className="truncate">{tier.condition}</span>
                          <span
                            className={`font-mono tabular-nums whitespace-nowrap shrink-0 ${
                              tier.points < 0 ? 'text-red-700' : 'text-[#0A1628]'
                            }`}
                          >
                            {formatSignedPoints(tier.points)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Grade Scale Calibration (0-100) */}
      <div className="border-t border-slate-200 pt-4 space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-xs font-semibold text-[#0A1628]">
            0–100 Letter Grade Scale (Positive A–C Standard)
          </h4>
          <span className="text-[11px] text-slate-500">
            Live address scans clamp between 55 and 96 · No D or F grades
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {CLEANBI_GRADE_BANDS.map((band) => {
            const isCurrent =
              breakdown.displayedScore >= band.minScore &&
              breakdown.displayedScore <= band.maxScore;
            return (
              <div
                key={band.grade}
                className={`px-3 py-2 rounded border transition-colors ${
                  isCurrent
                    ? 'border-[#0A1628] bg-[#F8FAFC]'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`font-bold font-mono tabular-nums ${band.toneTextClass}`}>
                    {band.grade}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {band.rangeLabel}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600 truncate">
                  {band.ratingLabel}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Contextual Secondary Signals Note */}
      <div className="border-t border-slate-200 pt-3 text-[11px] text-slate-500 leading-relaxed space-y-1">
        <p>
          <strong className="text-slate-700">Additional live underwriting signals:</strong>{' '}
          Average Household Size
          {breakdown.avgHouseholdSize !== null
            ? ` (${breakdown.avgHouseholdSize.toFixed(2)} persons/unit via Census B25010)`
            : ' (Census B25010)'}
          , competitor Google ratings, and state EIA commercial electric/gas tariffs are surfaced
          alongside CLEANBI™ inside the Deal Advisor and financial simulator without distorting the
          location score.
        </p>
        <p>
          <strong className="text-slate-700">Portfolio store baseline:</strong> Saved My Stores
          locations without a synced address lookup derive an operational baseline from 74 base +
          store status (+8 / −6 / −10), fleet uptime, and rent-to-revenue ratio until graded in
          CLEANBI Prospector.
        </p>
      </div>
    </div>
  );
}

interface CleanbiMethodologyModalProps {
  open: boolean;
  onClose: () => void;
  breakdown: CleanbiScoreBreakdownResult;
  addressLabel?: string | null;
  onResetToComputedScore?: () => void;
  onNavigateToCleanbi?: () => void;
}

export default function CleanbiMethodologyModal({
  open,
  onClose,
  breakdown,
  addressLabel,
  onResetToComputedScore,
  onNavigateToCleanbi,
}: CleanbiMethodologyModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#0A1628]/65 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="cleanbi-methodology-modal"
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-lg border border-slate-200 bg-white shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 bg-[#0A1628] text-white flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 id={titleId} className="text-base font-bold tracking-tight text-white">
              CLEANBI™ Scoring Methodology &amp; Factor Weights
            </h2>
            <p className="mt-0.5 text-xs text-slate-300">
              Exact 0–100 calculation breakdown across Census demographics, Google Places competitor
              saturation, and trade-area density.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CLEANBI methodology modal"
            data-testid="cleanbi-methodology-modal-close"
            className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          <CleanbiCalculationBreakdown
            breakdown={breakdown}
            addressLabel={addressLabel}
            onResetToComputedScore={onResetToComputedScore}
            compact
          />
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500">
            Every figure above reflects live server-side CLEANBI™ scoring rules.
          </span>
          <div className="flex items-center gap-2.5">
            {onNavigateToCleanbi && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToCleanbi();
                }}
                className="min-h-[38px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] whitespace-nowrap transition-colors"
              >
                Open CLEANBI Prospector
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-xs font-semibold text-white whitespace-nowrap transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
