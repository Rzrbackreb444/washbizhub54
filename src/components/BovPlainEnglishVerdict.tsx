import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  PhoneCall,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { BovValuationInput, BovValuationResult } from '../engines/bov-valuation-engine';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';

export interface BovPlainEnglishVerdictProps {
  input: BovValuationInput;
  result: BovValuationResult;
  packet?: ParsedDealPacket | null;
  onRequestBrokerReview: () => void;
  variant?: 'light' | 'dark';
}

function fmtUsd(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(val));
}

export default function BovPlainEnglishVerdict({
  input,
  result,
  packet = null,
  onRequestBrokerReview,
  variant = 'light',
}: BovPlainEnglishVerdictProps) {
  const isDark = variant === 'dark';

  const replacementCost = packet?.equipmentSchedule.totalReplacementCost ?? 0;
  const replacementDiscountPct =
    replacementCost > 0
      ? Math.max(0, Math.round(((replacementCost - result.asIsTarget) / replacementCost) * 100))
      : null;

  // Build plain-English "Why Buyers or Banks Will Push Back" items combining parsed discrepancies + BOV alerts
  const pushbackItems: Array<{
    id: string;
    severity: 'critical' | 'warning' | 'info';
    title: string;
    explanation: string;
    source: string;
  }> = [];

  if (packet?.discrepancies.length) {
    for (const d of packet.discrepancies) {
      pushbackItems.push({
        id: d.id,
        severity: d.severity,
        title: d.title,
        explanation: d.plainEnglishExplanation,
        source: d.sourcesCompared,
      });
    }
  } else if (packet?.plainEnglishVerdict.buyerBankPushback.length) {
    packet.plainEnglishVerdict.buyerBankPushback.forEach((line, idx) => {
      pushbackItems.push({
        id: `pb_${idx}`,
        severity: 'warning',
        title: `Buyer / Bank Friction Point #${idx + 1}`,
        explanation: line,
        source: 'Deal Packet Audit',
      });
    });
  }

  for (const alert of result.alerts) {
    const alreadyCovered = pushbackItems.some((item) => {
      if (alert.id === 'alert_lease' && /lease/i.test(item.title)) return true;
      if (alert.id === 'alert_rent' && /rent/i.test(item.title)) return true;
      if (alert.id.startsWith('alert_utility') && /utilit|water/i.test(item.title)) return true;
      return false;
    });
    if (!alreadyCovered) {
      pushbackItems.push({
        id: alert.id,
        severity: alert.severity === 'danger' ? 'critical' : alert.severity === 'warning' ? 'warning' : 'info',
        title: alert.title,
        explanation: alert.detail,
        source: 'SBA 7(a) & Doctrine Audit',
      });
    }
  }

  // Warnings from inputSanityChecks ARE flags — verdict must never say "0 items flagged" when warnings fired
  for (const check of result.inputSanityChecks) {
    if (check.severity !== 'danger' && check.severity !== 'warning') continue;
    const alreadyCovered = pushbackItems.some((item) => {
      if (item.id === check.id) return true;
      if (check.id === 'rent_to_sde_high' && /rent eats|rent exceeds|rent-to-sde/i.test(item.title)) return true;
      if (check.id === 'rent_burden_high' && /rent burden|rent-to-revenue/i.test(item.title)) return true;
      return false;
    });
    if (!alreadyCovered) {
      pushbackItems.push({
        id: check.id,
        severity: check.severity === 'danger' ? 'critical' : 'warning',
        title: check.title,
        explanation: check.detail,
        source: 'Financial Reality Check',
      });
    }
  }

  // Build Top 3 Plain-English Moves
  const topMoves: Array<{
    title: string;
    action: string;
    gainUsd: number;
    timeframe?: string;
  }> =
    result.exitRoadmap.length > 0
      ? result.exitRoadmap.slice(0, 3).map((step) => ({
          title: step.title,
          action: step.actionPlan,
          gainUsd: step.estimatedEquityLift,
          timeframe: step.timeframe,
        }))
      : (packet?.plainEnglishVerdict.topThreeMoves ?? []).map((m) => ({
          title: m.title,
          action: m.plainEnglishAction,
          gainUsd: m.estimatedGainUsd,
        }));

  const recastSde = Math.max(0, Math.round(result.sdeBreakdown.normalizedSde));
  const activeSdeMultiple =
    result.exitOptimizedMultiple > 0
      ? result.exitOptimizedMultiple
      : result.impliedMultiple > 0
        ? result.impliedMultiple
        : 4.0;

  if (!result.valuationReady) {
    return (
      <section
        data-testid="bov-plain-english-verdict-gated"
        aria-labelledby="layman-verdict-heading"
        className={`rounded-xl border p-6 text-center space-y-2 ${
          isDark
            ? 'bg-[#0F1E36] border-slate-700 text-white'
            : 'bg-white border-slate-200 text-[#0A1628]'
        }`}
      >
        <h3 id="layman-verdict-heading" className="text-base font-extrabold">
          Enter this store&apos;s numbers to value it
        </h3>
        <p className={`text-xs max-w-xl mx-auto leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
          Add this store&apos;s required gross revenue, SDE, and rent/building inputs to unlock the plain-English valuation brief,
          buyer pushback flags, and prioritized pre-listing moves.
        </p>
      </section>
    );
  }

  const cm = result.canonicalMarket;
  const rivalsSummary =
    cm.rivalsRadiusStory ||
    (cm.competitorsWithin1_5Miles !== null
      ? `${cm.competitorsWithin1_5Miles} rival${cm.competitorsWithin1_5Miles === 1 ? '' : 's'} (1.5 mi)`
      : 'Rivals pending scan');
  const liveSourcesLabel =
    cm.totalProvidersChecked > 0
      ? `${cm.liveProvidersCount}/${cm.totalProvidersChecked} sources live`
      : 'Baseline model';
  const canonicalTimestamp = new Date(cm.dataTimestampIso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const leaseConfirmed = Boolean(input.leaseTermConfirmed) || result.isExample;
  const topFlagTitle = pushbackItems[0]?.title ?? null;

  const cleanbiSummaryText =
    result.cleanbiGradeReady && cm.cleanbiScore > 0
      ? `CLEANBI™ ${cm.cleanbiGrade} ${cm.cleanbiScore}/100`
      : cm.cleanbiGradeLabel || 'Grade pending full inputs';

  const worthRightNowCopy =
    packet?.plainEnglishVerdict.worthRightNowSummary ||
    `${result.isExample ? 'EXAMPLE STORE: ' : ''}If you put this store on the market as-is today, a realistic buyer or SBA bank will value it around ${fmtUsd(result.asIsTarget)} (range ${fmtUsd(result.asIsLow)}–${fmtUsd(result.asIsHigh)}) based on ${fmtUsd(recastSde)}/yr in Recast SDE at ${result.impliedMultiple.toFixed(2)}x SDE (${cleanbiSummaryText} · ${rivalsSummary} · band ${cm.multipleBandLabel}).${
      input.dealStructure === 'business_and_real_estate'
        ? ' Real estate value is estimated separately via NOI/cap rate and requires an MAI appraisal and Phase I environmental review.'
        : ''
    }`;

  const afterFixesCopy =
    packet?.plainEnglishVerdict.afterFixesSummary ||
    (result.totalEquityUplift > 0
      ? `Before talking to buyers, fixing the friction items below can raise your sale price to roughly ${fmtUsd(result.exitOptimizedTarget)} (+${fmtUsd(result.totalEquityUplift)} capped pre-listing lift) and open your store up to ${result.buyerPoolReach.exitOptimizedBuyerPoolPct}% of active SBA-financed buyers.`
      : `Your store fundamentals are already clean and SBA-friendly. Packaging your 24-month utility bills and lease under NDA lets you command top-of-range offers around ${fmtUsd(result.asIsHigh)}.`);

  const cimAsk = packet?.storeProfile.cimAskingPrice ?? null;
  const cimGap = cimAsk && cimAsk > 0 ? cimAsk - result.asIsTarget : null;

  return (
    <section
      data-testid="bov-plain-english-verdict"
      aria-labelledby="layman-verdict-heading"
      className={`rounded-xl border overflow-hidden ${
        isDark
          ? 'bg-[#0F1E36] border-[#C59B5F]/50 text-white shadow-xl'
          : 'bg-white border-slate-200 text-[#0A1628] shadow-sm'
      }`}
    >
      {/* Header */}
      <div
        className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${
          isDark
            ? 'bg-[#081121] border-slate-800'
            : 'bg-[#0A1628] text-white border-slate-800'
        }`}
      >
        <div className="space-y-0.5 min-w-0">
          <div className="text-[11px] font-bold text-[#C8A661] inline-flex flex-wrap items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Layman&apos;s Translator · Zero-Jargon Deal Brief</span>
            {result.isExample && (
              <span
                data-testid="verdict-example-badge"
                className="px-1.5 py-0.5 rounded bg-amber-400 text-[#0A1628] text-[10px] font-mono font-extrabold uppercase tracking-wider"
              >
                EXAMPLE
              </span>
            )}
          </div>
          <h3 id="layman-verdict-heading" className="text-base sm:text-lg font-extrabold text-white">
            Plain-English Deal Verdict &amp; What You Need to Do
          </h3>
          <div className="text-[11px] font-mono tabular-nums text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[#E5C989] font-bold">MODE: {result.underwritingModeLabel}</span>
            <span className="text-slate-500">·</span>
            <span>
              {result.cleanbiGradeReady && cm.cleanbiScore > 0
                ? `CLEANBI™ ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`
                : cm.cleanbiGradeLabel || 'Grade pending full inputs'}
            </span>
            <span className="text-slate-500">·</span>
            <span>{rivalsSummary}</span>
            <span className="text-slate-500">·</span>
            <span>Band {cm.multipleBandLabel}</span>
            <span className="text-slate-500">·</span>
            <span>Confidence {result.explainableConfidence.scorePct}% ({result.explainableConfidence.tierLabel})</span>
            <span className="text-slate-500">·</span>
            <span>{liveSourcesLabel}</span>
            <span className="text-slate-500">·</span>
            <span>{canonicalTimestamp}</span>
          </div>
        </div>
        <span className="text-[11px] font-mono font-bold text-slate-300 tabular-nums shrink-0">
          {packet ? `${packet.filesProcessed.length} Docs Cross-Checked` : 'Canonical BOV Brief'}
        </span>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {cm.sourceCoverageNote && (
          <div className="rounded-lg border border-amber-300 bg-amber-50/90 text-amber-950 px-3.5 py-2 text-[11px] leading-relaxed">
            <strong>Data Coverage Notice:</strong> {cm.sourceCoverageNote}
            {cm.sourceDisagreementNote ? ` ${cm.sourceDisagreementNote}` : ''}
          </div>
        )}
        {/* 1. As-Is vs. After Simple Fixes + Replacement Cost Cushion */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            className={`rounded-lg border p-4 space-y-2 ${
              isDark ? 'bg-[#081121] border-slate-700/80' : 'bg-[#F8FAFC] border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                What It&apos;s Worth Right Now (As-Is)
              </span>
              <span className={`font-mono text-base font-extrabold tabular-nums ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                {fmtUsd(result.asIsTarget)}
              </span>
            </div>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
              {worthRightNowCopy}
            </p>
            <div
              data-testid="bov-plain-english-sde-strip"
              className={`pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                isDark ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-600'
              }`}
            >
              <span>
                Recast SDE (Seller&apos;s Discretionary Earnings):{' '}
                <strong className={`font-mono tabular-nums ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                  {fmtUsd(recastSde)}/yr
                </strong>
              </span>
              <span className="font-mono font-bold tabular-nums text-[#C8A661]">
                {result.impliedMultiple.toFixed(2)}x SDE
              </span>
            </div>
            {result.dscrMathAudit.loanAmountUsd > 0 && (
              <div
                data-testid="verdict-dscr-math-line"
                className={`text-[11px] leading-snug rounded-md border px-2.5 py-1.5 ${
                  isDark
                    ? 'bg-[#0F1E36] border-slate-700 text-slate-300'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                <span className="font-bold text-[#0A1628] dark:text-white">
                  SBA Math ({result.dscrMathAudit.dscr.toFixed(2)}x DSCR):
                </span>{' '}
                {fmtUsd(result.dscrMathAudit.loanAmountUsd)} loan (
                {Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct))}% LTV
                {result.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M Cap' : ''}) +{' '}
                {fmtUsd(result.dscrMathAudit.downPaymentUsd)} down ({result.dscrMathAudit.downPaymentPct}%) ·{' '}
                {result.dscrMathAudit.ratePct}% / {result.dscrMathAudit.termYears}yr ={' '}
                {fmtUsd(result.dscrMathAudit.monthlyPaymentUsd)}/mo against{' '}
                {fmtUsd(result.dscrMathAudit.sdeUsedUsd)}/yr SDE.
                {result.dscrMathAudit.sbaLimitCappedByValue && result.dscrMathAudit.sbaLimitDisplayNote && (
                  <span className="block text-[10px] text-amber-800 mt-0.5">
                    {result.dscrMathAudit.sbaLimitDisplayNote}
                  </span>
                )}
              </div>
            )}
            {cimAsk && cimGap !== null && Math.abs(cimGap) >= 15_000 && (
              <div
                className={`text-[11px] font-semibold px-2.5 py-1.5 rounded border ${
                  cimGap > 0
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                {cimGap > 0
                  ? `Reality check: Asking price (${fmtUsd(cimAsk)}) sits ${fmtUsd(cimGap)} above bankable As-Is value.`
                  : `Value alert: Asking price (${fmtUsd(cimAsk)}) is ${fmtUsd(Math.abs(cimGap))} below As-Is value.`}
              </div>
            )}
          </div>

          <div
            className={`rounded-lg border p-4 space-y-2 ${
              isDark
                ? 'bg-emerald-950/35 border-emerald-500/40'
                : 'bg-emerald-50/60 border-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                After Simple Fixes (Exit-Optimized)
              </span>
              <span className={`font-mono text-base font-extrabold tabular-nums ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                {fmtUsd(result.exitOptimizedTarget)}
              </span>
            </div>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-emerald-100' : 'text-emerald-950'}`}>
              {afterFixesCopy}
            </p>
            {replacementCost > 0 && replacementDiscountPct !== null && (
              <div
                className={`text-[11px] font-semibold px-2.5 py-1.5 rounded border ${
                  isDark
                    ? 'bg-[#081121] border-[#C59B5F]/50 text-[#E5C989]'
                    : 'bg-white border-emerald-200 text-[#0A1628]'
                }`}
              >
                New-build cushion: Building this store new costs{' '}
                <strong className="font-mono tabular-nums">{fmtUsd(replacementCost)}</strong> — buying As-Is saves{' '}
                <strong className="font-mono tabular-nums">{replacementDiscountPct}%</strong> vs. bare concrete.
              </div>
            )}
          </div>
        </div>

        {/* 2. Why Buyers or Banks Will Push Back */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className={`text-xs font-extrabold flex items-center gap-1.5 ${isDark ? 'text-[#E5C989]' : 'text-[#0A1628]'}`}>
              <ShieldAlert className="w-4 h-4 text-amber-500" aria-hidden="true" />
              <span>
                Why Buyers or Banks Will Push Back
                {topFlagTitle ? ` — Top Flag: ${topFlagTitle}` : ''}
              </span>
            </h4>
            <span className={`text-[11px] font-semibold ${pushbackItems.length > 0 ? 'text-amber-700' : isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {pushbackItems.length} item{pushbackItems.length === 1 ? '' : 's'} flagged
            </span>
          </div>

          {pushbackItems.length > 0 ? (
            <div className="space-y-2">
              {pushbackItems.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border px-3.5 py-3 flex items-start gap-2.5 text-xs ${
                    item.severity === 'critical'
                      ? isDark
                        ? 'bg-red-950/35 border-red-500/40 text-red-100'
                        : 'bg-red-50 border-red-200 text-red-950'
                      : item.severity === 'warning'
                        ? isDark
                          ? 'bg-amber-950/30 border-amber-500/40 text-amber-100'
                          : 'bg-amber-50/80 border-amber-200 text-amber-950'
                        : isDark
                          ? 'bg-[#081121] border-slate-700 text-slate-200'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      item.severity === 'critical'
                        ? 'text-red-500'
                        : item.severity === 'warning'
                          ? 'text-amber-500'
                          : 'text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-extrabold">{item.title}</span>
                      <span className="text-[10px] font-mono opacity-75">[{item.source}]</span>
                    </div>
                    <p className="leading-relaxed opacity-90">{item.explanation}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className={`rounded-lg border px-3.5 py-3 flex items-center gap-2.5 text-xs ${
                isDark
                  ? 'bg-emerald-950/30 border-emerald-500/35 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>
                {input.dealStructure === 'business_and_real_estate'
                  ? 'Financeable at this value based on entered inputs — owned real estate (0.0% rent-to-revenue) and entered cash flow clear 25-year SBA 7(a)/504 coverage guardrails, subject to MAI appraisal and Phase I environmental review.'
                  : leaseConfirmed
                    ? `Financeable at this value based on entered inputs — your entered lease term (${input.leaseTermBand.replace('_', '–').replace('plus', '+')} yrs) and entered cash-flow margins clear baseline SBA 7(a) coverage guardrails.`
                    : 'Lease term not provided yet — SBA lenders will ask for 10+ years remaining including options before underwriting. Enter your lease term above to verify financing eligibility.'}
              </span>
            </div>
          )}
        </div>

        {/* 3. Top 3 Plain-English Moves to Maximize Sale Price */}
        {topMoves.length > 0 && (
          <div className="space-y-2.5">
            <h4 className={`text-xs font-extrabold flex items-center gap-1.5 ${isDark ? 'text-emerald-300' : 'text-[#0A1628]'}`}>
              <TrendingUp className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              <span>Top {topMoves.length} Plain-English Moves to Maximize Your Sale Price</span>
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {topMoves.map((move, idx) => {
                const estAnnualSdeLift =
                  move.gainUsd > 0 && activeSdeMultiple > 0
                    ? Math.round(move.gainUsd / activeSdeMultiple)
                    : 0;
                return (
                  <div
                    key={`${move.title}-${idx}`}
                    className={`rounded-lg border p-3.5 flex flex-col justify-between gap-2.5 ${
                      isDark
                        ? 'bg-[#081121] border-slate-700/80'
                        : 'bg-[#F8FAFC] border-slate-200'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold uppercase text-[#C8A661]">
                          Move #{idx + 1}
                          {move.timeframe ? ` · ${move.timeframe}` : ''}
                        </span>
                        {move.gainUsd > 0 && (
                          <span className="font-mono text-xs font-extrabold text-emerald-600 tabular-nums">
                            +{fmtUsd(move.gainUsd)}
                          </span>
                        )}
                      </div>
                      <div className={`text-xs font-extrabold leading-snug ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                        {move.title}
                      </div>
                      <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {move.action}
                      </p>
                    </div>
                    {estAnnualSdeLift > 0 && (
                      <div
                        className={`pt-2 border-t flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums ${
                          isDark
                            ? 'border-slate-800 text-emerald-300/90'
                            : 'border-slate-200 text-emerald-800'
                        }`}
                      >
                        <span>Implied Annual SDE Lift</span>
                        <span className="font-bold">~+{fmtUsd(estAnnualSdeLift)}/yr SDE</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Direct 1-Click Routing CTA to Nicholas Kremers (Grand Stage Exits) */}
        <div
          className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isDark
              ? 'bg-[#081121] border-[#C59B5F]/50'
              : 'bg-[#0A1628] text-white border-slate-800'
          }`}
        >
          <div className="space-y-0.5">
            <div className="text-xs font-extrabold text-white">
              Want Nick Kremers to Negotiate These Fixes or Walk Your Deal Under NDA?
            </div>
            <div className="text-[11px] text-slate-300">
              Grand Stage Exits Desk ·{' '}
              <a href="tel:+1-833-473-9487;ext=1008" className="font-mono font-bold text-[#E5C989] underline">
                (833) 473-9487 ext. 1008
              </a>{' '}
              · Your deal packet audit attaches automatically.
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestBrokerReview}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Send Packet to Nick Kremers</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
