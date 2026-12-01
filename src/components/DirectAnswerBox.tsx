import { BookOpenCheck } from 'lucide-react';

export interface DirectAnswerBoxProps {
  heading?: string;
  summary: string;
  tone?: 'light' | 'dark';
}

/**
 * Concise 40-60 word AEO (Answer Engine Optimization) Direct Answer / Key Takeaway box
 * rendered at the top of high-intent tool, brokerage, and article pages.
 */
export default function DirectAnswerBox({
  heading = 'Direct Answer · Key Takeaway',
  summary,
  tone = 'light',
}: DirectAnswerBoxProps) {
  if (!summary.trim()) return null;

  const isDark = tone === 'dark';

  return (
    <aside
      aria-label="Key takeaway"
      data-testid="direct-answer-box"
      className={`rounded-lg border px-4 py-3.5 sm:px-5 sm:py-4 ${
        isDark
          ? 'bg-[#0F1E33] border-[#263C5A] text-slate-200'
          : 'bg-white border-slate-200 text-[#0A1628]'
      }`}
    >
      <div className="flex items-start gap-3">
        <BookOpenCheck
          className={`w-4 h-4 mt-0.5 shrink-0 ${
            isDark ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
          }`}
          aria-hidden="true"
        />
        <div className="space-y-1 min-w-0">
          <div
            className={`text-xs font-semibold uppercase tracking-wide ${
              isDark ? 'text-[#C8A661]' : 'text-[#1D3461]'
            }`}
          >
            {heading}
          </div>
          <p
            className={`text-sm leading-relaxed ${
              isDark ? 'text-slate-300' : 'text-slate-700'
            }`}
          >
            {summary}
          </p>
        </div>
      </div>
    </aside>
  );
}
