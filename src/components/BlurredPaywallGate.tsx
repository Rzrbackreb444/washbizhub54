import type { ReactNode } from 'react';
import { ArrowRight, Lock, Sparkles } from 'lucide-react';

export interface PaywallActionButton {
  label: string;
  onClick: () => void;
  variant?: 'gold' | 'navy' | 'outline';
}

interface BlurredPaywallGateProps {
  unlocked: boolean;
  eyebrow: string;
  title: string;
  description: string;
  upgradeCreditNote?: string;
  actions: PaywallActionButton[];
  children: ReactNode;
  /** Optional ungated footer rendered OUTSIDE the blur (e.g., affiliate/referral links). */
  ungatedFooter?: ReactNode;
  minHeightClass?: string;
}

/**
 * Contextual "Gate the Deliverable & Execution, Never the Hook" blurred-preview wrapper.
 * Renders real live preview output softly blurred beneath a crisp glass unlock overlay
 * while keeping unlocked users (Pro/Elite/Admin/Pass holders) 100% unobstructed.
 */
export default function BlurredPaywallGate({
  unlocked,
  eyebrow,
  title,
  description,
  upgradeCreditNote,
  actions,
  children,
  ungatedFooter,
  minHeightClass = 'min-h-[240px]',
}: BlurredPaywallGateProps) {
  if (unlocked) {
    return (
      <>
        {children}
        {ungatedFooter}
      </>
    );
  }

  return (
    <div className="space-y-3">
      <div className={`relative rounded-lg overflow-hidden border border-slate-200 ${minHeightClass}`}>
        <div
          aria-hidden="true"
          className="blur-[5px] opacity-55 select-none pointer-events-none"
        >
          {children}
        </div>

        <div className="absolute inset-0 bg-gradient-to-b from-[#0A1628]/45 via-[#0A1628]/65 to-[#0A1628]/85 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-lg rounded-lg bg-[#0A1628]/95 border border-[#C8A661]/55 p-5 sm:p-6 text-white shadow-2xl space-y-3.5 text-center">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#C8A661]/15 border border-[#C8A661]/40 text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{eyebrow}</span>
            </div>

            <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
              {title}
            </h3>

            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {description}
            </p>

            {upgradeCreditNote && (
              <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#5EEAD4] bg-[#2BB3A3]/15 border border-[#2BB3A3]/35 rounded px-3 py-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>{upgradeCreditNote}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
              {actions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  className={`min-h-[42px] px-4 py-2 rounded-md text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    action.variant === 'navy'
                      ? 'bg-[#1B365D] hover:bg-[#244778] text-white border border-white/20'
                      : action.variant === 'outline'
                        ? 'bg-white/10 hover:bg-white/20 text-white border border-white/25'
                        : 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
                  }`}
                >
                  <span>{action.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {ungatedFooter}
    </div>
  );
}
