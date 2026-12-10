import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  FileText,
  Lightbulb,
  ShieldCheck,
} from 'lucide-react';
import BlurredPaywallGate from './BlurredPaywallGate';
import { GRAND_STAGE_COMPLIANCE_NOTICE } from '../config/brand-constants';
import type {
  MetricSignalTone,
  PlainEnglishMetricCard,
  PlainEnglishSummaryBlock,
} from '../engines/plain-english-translator';

function toneMetaClasses(tone: MetricSignalTone, surface: 'light' | 'dark'): string {
  if (surface === 'dark') {
    if (tone === 'strong') return 'text-emerald-300';
    if (tone === 'caution') return 'text-amber-300';
    return 'text-rose-300';
  }
  if (tone === 'strong') return 'text-emerald-700';
  if (tone === 'caution') return 'text-amber-700';
  return 'text-rose-700';
}

export interface PlainEnglishVerdictBoxProps {
  eyebrow?: string;
  verdictLabel?: string;
  tone?: MetricSignalTone;
  verdictText: string;
  exactNextMove: string;
  surface?: 'light' | 'dark';
  compact?: boolean;
  teaserAction?: {
    label: string;
    onClick: () => void;
  };
  testId?: string;
}

/**
 * Compact plain-English "What This Means + Exact Next Move" callout box.
 * Uses subtle hairline borders and clean unboxed metadata (no thick left borders or pill clutter).
 */
export function PlainEnglishVerdictBox({
  eyebrow = 'What This Means in Plain English',
  verdictLabel,
  tone = 'strong',
  verdictText,
  exactNextMove,
  surface = 'light',
  compact = false,
  teaserAction,
  testId,
}: PlainEnglishVerdictBoxProps) {
  const isDark = surface === 'dark';

  return (
    <div
      data-testid={testId}
      className={`rounded-lg border ${
        isDark
          ? 'bg-[#0F172A] border-slate-700/80 text-slate-100'
          : 'bg-[#F8FAFC] border-slate-200 text-[#0A1628]'
      } ${compact ? 'p-3.5 space-y-2' : 'p-4 sm:p-5 space-y-3'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className={`inline-flex items-center gap-1.5 font-bold ${
            isDark ? 'text-[#C8A661]' : 'text-[#1B365D]'
          }`}
        >
          <Lightbulb className="w-3.5 h-3.5 shrink-0 text-[#C8A661]" aria-hidden="true" />
          <span>{eyebrow}</span>
        </span>
        {verdictLabel && (
          <span className={`font-semibold ${toneMetaClasses(tone, surface)}`}>
            {verdictLabel}
          </span>
        )}
      </div>

      <p
        className={`${compact ? 'text-xs' : 'text-xs sm:text-sm'} leading-relaxed ${
          isDark ? 'text-slate-200' : 'text-slate-700'
        }`}
      >
        {verdictText}
      </p>

      <div
        className={`pt-2 border-t ${
          isDark ? 'border-slate-800' : 'border-slate-200/80'
        } text-xs leading-relaxed`}
      >
        <span className={`font-bold ${isDark ? 'text-[#2BB5B2]' : 'text-[#0A1628]'}`}>
          Exact Next Move:{' '}
        </span>
        <span className={isDark ? 'text-slate-200' : 'text-slate-700'}>{exactNextMove}</span>
      </div>

      {teaserAction && (
        <div
          className={`pt-2 border-t ${
            isDark ? 'border-slate-800' : 'border-slate-200/80'
          }`}
        >
          <button
            type="button"
            onClick={teaserAction.onClick}
            className={`text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              isDark
                ? 'text-[#E5C989] hover:text-white'
                : 'text-[#1B365D] hover:text-[#2BB5B2]'
            }`}
          >
            <span>{teaserAction.label}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export interface PlainEnglishMetricGridProps {
  title?: string;
  subtitle?: string;
  metrics: readonly PlainEnglishMetricCard[];
  surface?: 'light' | 'dark';
  columns?: 1 | 2;
  testId?: string;
}

/**
 * Translates raw financial, operational, or diagnostic metrics into plain English:
 * Why it matters · Risk or Upside · Exact Next Move.
 */
export function PlainEnglishMetricGrid({
  title = 'What Every Number Means in Plain English + Exact Next Move',
  subtitle = 'Operator-grade translation of why each metric matters and what to do next.',
  metrics,
  surface = 'light',
  columns = 2,
  testId,
}: PlainEnglishMetricGridProps) {
  const isDark = surface === 'dark';

  return (
    <section
      data-testid={testId}
      className={`rounded-lg border ${
        isDark
          ? 'bg-[#0F172A] border-slate-800 text-slate-100'
          : 'bg-white border-slate-200 text-[#0A1628]'
      } p-4 sm:p-5 space-y-4`}
    >
      <div
        className={`pb-3 border-b ${
          isDark ? 'border-slate-800' : 'border-slate-100'
        } space-y-1`}
      >
        <div className="flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-bold">{title}</h3>
        </div>
        {subtitle && (
          <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {subtitle}
          </p>
        )}
      </div>

      <div
        className={`grid grid-cols-1 ${
          columns === 2 ? 'md:grid-cols-2' : ''
        } gap-4`}
      >
        {metrics.map((m) => (
          <div
            key={m.id}
            className={`rounded-lg border p-4 space-y-2.5 ${
              isDark
                ? 'bg-[#0A1628] border-slate-800'
                : 'bg-[#F8FAFC] border-slate-200/90'
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-bold">{m.metricLabel}</span>
              <span className="font-mono text-sm font-extrabold tabular-nums text-[#C8A661]">
                {m.metricValue}
              </span>
            </div>

            <div className={`text-xs font-semibold ${toneMetaClasses(m.tone, surface)}`}>
              {m.statusLabel}
            </div>

            <dl className="space-y-1.5 text-xs leading-relaxed">
              <div>
                <dt className={`inline font-semibold ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                  Why it matters:{' '}
                </dt>
                <dd className={`inline ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {m.whyItMatters}
                </dd>
              </div>
              <div>
                <dt className={`inline font-semibold ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                  Risk / Upside:{' '}
                </dt>
                <dd className={`inline ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {m.riskOrUpside}
                </dd>
              </div>
              <div
                className={`pt-1.5 border-t ${
                  isDark ? 'border-slate-800' : 'border-slate-200/80'
                }`}
              >
                <dt className={`inline font-bold ${isDark ? 'text-[#2BB5B2]' : 'text-[#1B365D]'}`}>
                  Next move:{' '}
                </dt>
                <dd className={`inline ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                  {m.exactNextMove}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </section>
  );
}

export interface GatedActionPlanCardProps {
  unlocked: boolean;
  summary: PlainEnglishSummaryBlock;
  propertyLabel: string;
  onUnlockMemo: () => void;
  onUnlockBundle: () => void;
  onUnlockPro: () => void;
  surface?: 'light' | 'dark';
  testId?: string;
}

/**
 * Blurred paywall gate for the Full 5-Point Prioritized Action Plan,
 * Negotiation Counter-Offer Script, and Downloadable Plain-English Executive Briefing.
 * Unlocked for $129 Acquisition Memo, $249 SBA Bundle, $149/mo Operator Pro, or Admin.
 */
export function GatedActionPlanCard({
  unlocked,
  summary,
  propertyLabel,
  onUnlockMemo,
  onUnlockBundle,
  onUnlockPro,
  surface = 'light',
  testId,
}: GatedActionPlanCardProps) {
  const [copiedScript, setCopiedScript] = useState(false);
  const isDark = surface === 'dark';

  async function handleCopyScript() {
    try {
      await navigator.clipboard.writeText(
        `${summary.counterOfferScript}\n\n${GRAND_STAGE_COMPLIANCE_NOTICE}`
      );
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      // Ignore restricted clipboard contexts
    }
  }

  function handleDownloadBriefing() {
    const slug = (propertyLabel || 'washbizhub-deal')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const blob = new Blob([summary.executiveBriefText], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `washbizhub-plain-english-briefing-${slug || 'deal'}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return (
    <div data-testid={testId}>
      <BlurredPaywallGate
        unlocked={unlocked}
        eyebrow="Plain-English Action Plan & Negotiation Scripts"
        title="Unlock Full 5-Point Action Plan, Counter-Offer Script & Downloadable Briefing"
        description="Get step-by-step operator priorities, word-for-word seller counter-offer language, and a printable plain-English executive briefing ready for partners and lenders."
        upgradeCreditNote="100% Upgrade Credit: Apply your $129 Memo or $249 Bundle toward Operator Pro within 30 days."
        minHeightClass="min-h-[290px]"
        actions={[
          {
            label: '$129 Acquisition Memo',
            onClick: onUnlockMemo,
            variant: 'gold',
          },
          {
            label: '$249 SBA Bundle',
            onClick: onUnlockBundle,
            variant: 'navy',
          },
          {
            label: '$149/mo Operator Pro',
            onClick: onUnlockPro,
            variant: 'outline',
          },
        ]}
      >
        <section
          className={`rounded-lg border p-5 space-y-4 ${
            isDark
              ? 'bg-[#0F172A] border-slate-800 text-slate-100'
              : 'bg-white border-slate-200 text-[#0A1628]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B7A78]">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Prioritized 5-Point Plain-English Action Plan</span>
              </div>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {propertyLabel || 'Active Subject Store'} · Ready for broker, seller &amp; lender review
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyScript()}
                className={`min-h-[38px] px-3 py-1.5 rounded-md border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  isDark
                    ? 'border-slate-700 bg-[#0A1628] text-white hover:border-[#C8A661]'
                    : 'border-slate-300 bg-white text-[#0A1628] hover:border-[#0A1628]'
                }`}
              >
                {copiedScript ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Script Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                    <span>Copy Counter-Offer Script</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadBriefing}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Download Briefing (.txt)</span>
              </button>
            </div>
          </div>

          <ol className="space-y-2 text-xs sm:text-sm leading-relaxed">
            {summary.prioritizedActionPlan.map((step) => (
              <li
                key={step}
                className={isDark ? 'text-slate-200' : 'text-slate-700'}
              >
                {step}
              </li>
            ))}
          </ol>

          <div
            className={`rounded-lg border p-4 space-y-1.5 ${
              isDark
                ? 'bg-[#0A1628] border-slate-800'
                : 'bg-[#F8FAFC] border-slate-200'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#C8A661]">
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Word-for-Word Counter-Offer / Positioning Script</span>
            </div>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
              “{summary.counterOfferScript}”
            </p>
          </div>

          <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {GRAND_STAGE_COMPLIANCE_NOTICE}
          </p>
        </section>
      </BlurredPaywallGate>
    </div>
  );
}
