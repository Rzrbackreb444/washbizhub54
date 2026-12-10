import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Circle,
  Info,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ConfidenceScoreBreakdown } from '../../shared/schemas/underwritingIntel';
import { DATA_CONFIDENCE_MAX_PCT } from '../../shared/utils/confidenceMeter';

export interface DataConfidencePillProps {
  breakdown: ConfidenceScoreBreakdown;
  onJumpToTarget?: (targetTab: string) => void;
  compact?: boolean;
  sampleBadge?: boolean;
  verifiedLabel?: string;
  className?: string;
}

function getTierTone(totalPct: number): {
  dot: string;
  badge: string;
  bar: string;
} {
  if (totalPct >= 88) {
    return {
      dot: 'bg-emerald-400',
      badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
      bar: 'bg-emerald-500',
    };
  }
  if (totalPct >= 62) {
    return {
      dot: 'bg-[#C8A661]',
      badge: 'border-[#C8A661]/50 bg-[#C8A661]/15 text-[#E5C989]',
      bar: 'bg-[#C8A661]',
    };
  }
  return {
    dot: 'bg-amber-400',
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
    bar: 'bg-amber-500',
  };
}

export default function DataConfidencePill({
  breakdown,
  onJumpToTarget,
  compact = false,
  sampleBadge = false,
  verifiedLabel,
  className = '',
}: DataConfidencePillProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const tone = getTierTone(breakdown.totalPct);
  const remainingBoost = Math.max(0, DATA_CONFIDENCE_MAX_PCT - breakdown.totalPct);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Click to see how verified Maps, Census, EIA, water bills & P&Ls drive underwriting confidence up to 96%"
        data-testid="data-confidence-pill"
        className={`inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 rounded-md bg-[#0F172A] hover:bg-[#16233B] border border-[#C8A661]/55 text-white transition-colors shadow-xs cursor-pointer whitespace-nowrap ${className}`}
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`} aria-hidden="true" />
        <span className="text-xs font-semibold text-slate-200 leading-none">
          <strong className="font-mono tabular-nums text-[#E5C989] font-extrabold">
            {breakdown.totalPct}%
          </strong>
          {verifiedLabel ? (
            <span className="ml-1.5 text-[11px] font-medium text-emerald-300">
              {verifiedLabel}
            </span>
          ) : (
            <span className="ml-1 text-slate-300 font-medium">Confidence</span>
          )}
        </span>
        {!compact && !sampleBadge && !verifiedLabel && (
          <span
            className={`hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${tone.badge}`}
          >
            {breakdown.tier}
          </span>
        )}
        {sampleBadge ? (
          <Info className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="data-confidence-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-xl bg-[#0A1628]/95 border border-slate-700/90 text-white shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <h2
                    id="data-confidence-modal-title"
                    className="text-sm sm:text-base font-bold text-white"
                  >
                    Underwriting Data Confidence Meter
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Stack verified deal inputs to elevate this underwriting from a 45% Listing Estimate to a 96% Lender-Ready package.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Data Confidence modal"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Score & Progress Meter */}
            <div className="px-5 py-4 bg-[#0F172A] border-b border-slate-800 space-y-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-3xl font-extrabold font-mono tabular-nums text-white">
                    {breakdown.totalPct}%
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-bold uppercase tracking-wider ${tone.badge}`}
                  >
                    {breakdown.tier}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {remainingBoost > 0
                    ? `+${remainingBoost}% unlockable`
                    : 'Max 96% digital confidence'}
                </span>
              </div>

              <div
                className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden"
                role="progressbar"
                aria-valuenow={breakdown.totalPct}
                aria-valuemin={45}
                aria-valuemax={DATA_CONFIDENCE_MAX_PCT}
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
                  style={{ width: `${Math.min(100, (breakdown.totalPct / 100) * 100)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
                <span>45% Listing</span>
                <span>62% Pre-UW</span>
                <span>74% Asset</span>
                <span>88% Water</span>
                <span className="text-[#C8A661] font-bold">96% Max</span>
              </div>
            </div>

            {/* 5 Verification Layers */}
            <ul className="divide-y divide-slate-800/90 max-h-[55vh] overflow-y-auto">
              {breakdown.items.map((item, idx) => {
                const isBase = idx === 0;
                return (
                  <li
                    key={item.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-900/50 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {item.verified ? (
                        <CheckCircle2
                          className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="w-4 h-4 text-slate-500 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-white leading-snug">
                          {item.label}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                          {isBase ? `Base ${item.points}%` : `+${item.points}% Accuracy Boost`}
                          {item.verified ? ' · Verified' : ' · Pending'}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 pl-7 sm:pl-0">
                      {item.verified ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 text-[11px] font-bold font-mono tabular-nums">
                          {isBase ? '45% Base' : `+${item.points}% Active`}
                        </span>
                      ) : onJumpToTarget ? (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onJumpToTarget(item.targetTab);
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b59452] text-[#0A1628] text-xs font-extrabold whitespace-nowrap transition-colors"
                        >
                          <span>{item.actionLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 text-[11px] font-mono tabular-nums">
                          +{item.points}%
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* 96% Cap Disclaimer Footer */}
            <div className="px-5 py-3.5 bg-[#081120] border-t border-slate-800 flex items-center justify-between gap-3">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {breakdown.disclaimer}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
