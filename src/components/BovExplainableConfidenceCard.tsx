import { AlertTriangle, CheckCircle2, Droplets, ShieldCheck } from 'lucide-react';
import type {
  BovExplainableConfidence,
  BovValuationResult,
} from '../engines/bov-valuation-engine';

export interface BovExplainableConfidenceCardProps {
  confidence: BovExplainableConfidence;
  underwritingModeLabel: string;
  waterAuditStatusLabel: string;
  waterPhysicsAudit: BovValuationResult['waterPhysicsAudit'];
  sourceDisagreementNote?: string | null;
}

export default function BovExplainableConfidenceCard({
  confidence,
  underwritingModeLabel,
  waterAuditStatusLabel,
  waterPhysicsAudit,
  sourceDisagreementNote,
}: BovExplainableConfidenceCardProps) {
  const tierColors =
    confidence.scorePct >= 80
      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
      : confidence.scorePct >= 50
        ? 'bg-amber-100 text-amber-950 border-amber-300'
        : 'bg-red-100 text-red-900 border-red-300';

  const barColor =
    confidence.scorePct >= 80
      ? 'bg-emerald-600'
      : confidence.scorePct >= 50
        ? 'bg-amber-500'
        : 'bg-red-500';

  return (
    <div
      data-testid="bov-explainable-confidence-card"
      className="px-5 sm:px-6 pt-5 space-y-4"
    >
      {/* Layman Confidence Header + Plain-English Explanation */}
      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1D3461]" aria-hidden="true" />
            <h2 className="text-sm font-extrabold text-[#0A1628]">
              Confidence {confidence.scorePct}% ({confidence.tierLabel})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${tierColors}`}>
              {confidence.scorePct}% · {confidence.tierLabel}
            </span>
            <span className="rounded-md bg-[#0A1628] px-2 py-0.5 text-[10px] font-bold text-[#E5C989]">
              Mode: {underwritingModeLabel}
            </span>
          </div>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${Math.max(4, Math.min(100, confidence.scorePct))}%` }}
          />
        </div>

        <p
          data-testid="bov-confidence-layman-summary"
          className="text-xs text-slate-700 leading-relaxed"
        >
          {confidence.plainEnglishSummary}
        </p>

        {/* Strict Water-Bill Audit Banner */}
        <div
          data-testid="bov-water-audit-status-banner"
          className={`rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
            waterPhysicsAudit
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-bold">
            <Droplets className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              Water Audit:{' '}
              {waterPhysicsAudit
                ? `${waterPhysicsAudit.verifiedTurnsPerDay} TPD · Implied $${Math.round(
                    waterPhysicsAudit.impliedAnnualGrossUsd
                  ).toLocaleString('en-US')}/yr (${waterPhysicsAudit.variancePct >= 0 ? '+' : ''}${
                    waterPhysicsAudit.variancePct
                  }%)`
                : waterAuditStatusLabel}
            </span>
          </span>
          {!waterPhysicsAudit && (
            <span className="text-[11px] font-medium text-amber-800">
              No implied turns or revenue calculated without actual metered bills
            </span>
          )}
        </div>

        {sourceDisagreementNote && (
          <div
            data-testid="bov-source-spread-flag"
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 flex items-start gap-2"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>Source Spread Flag:</strong> {sourceDisagreementNote}
            </span>
          </div>
        )}
      </div>

      {/* Mandatory Two Lists: 1. What We Used & 2. What Would Make This Stronger */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div
          data-testid="bov-what-we-used-list"
          className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
            <span className="font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>1. What we used</span>
            </span>
            <span className="text-[10px] font-mono text-slate-500">
              {confidence.whatWeUsed.length} item(s)
            </span>
          </div>
          <ul className="space-y-1.5">
            {confidence.whatWeUsed.map((item, idx) => (
              <li
                key={`${item.label}-${idx}`}
                className="flex flex-col border-b border-slate-100 last:border-0 pb-1.5 last:pb-0"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-[#0A1628]">{item.label}</span>
                  <span className="font-mono text-[11px] font-semibold text-[#1B7A78] text-right">
                    {item.value}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500">
                  {item.source} · {item.date}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div
          data-testid="bov-what-makes-stronger-list"
          className="rounded-xl border border-amber-300 bg-amber-50/50 p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 pb-1.5">
            <span className="font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
              <span>2. What would make this stronger</span>
            </span>
            <span className="text-[10px] font-mono font-bold text-amber-900">
              Ranked by impact
            </span>
          </div>
          {confidence.whatWouldMakeThisStronger.length === 0 ? (
            <p className="text-xs font-semibold text-emerald-800 py-2">
              All optional verification boxes are provided (100% confidence).
            </p>
          ) : (
            <ul className="space-y-1.5">
              {confidence.whatWouldMakeThisStronger.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col border-b border-amber-200/60 last:border-0 pb-1.5 last:pb-0"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-bold text-[#0A1628]">{item.label}</span>
                    <span className="rounded bg-red-100 border border-red-200 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-red-800 shrink-0">
                      +{item.impactPct}%
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-700 leading-snug">
                    {item.plainEnglishWhy}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
