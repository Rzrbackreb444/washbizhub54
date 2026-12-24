import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  Landmark,
} from 'lucide-react';
import type {
  BovValuationInput,
  BovValuationResult,
} from '../engines/bov-valuation-engine';

export interface BovLenderDossierPanelProps {
  input: BovValuationInput;
  result: BovValuationResult;
}

function fmtUsd(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function BovLenderDossierPanel({
  input,
  result,
}: BovLenderDossierPanelProps) {
  const [copied, setCopied] = useState(false);
  const opt = input.optionalAuditInputs ?? {};
  const isRealEstate = input.dealStructure === 'business_and_real_estate';

  // 4-part lease compliance breakdown (Round 4 #4)
  const leaseChecks = useMemo(() => {
    if (isRealEstate) {
      return [
        {
          label: 'Real Estate Collateral Included',
          verified: result.realEstateValue > 0,
          detail:
            result.realEstateValue > 0
              ? `25-yr SBA 7(a) blended amortization · Building value ${fmtUsd(result.realEstateValue)}`
              : 'Enter building NOI or appraisal to verify 25-yr real estate collateral',
        },
      ];
    }
    const hasYears = Boolean(
      input.leaseTermConfirmed ||
        (typeof opt.exactLeaseYearsRemaining === 'number' && opt.exactLeaseYearsRemaining > 0)
    );
    const hasOptionCount = typeof opt.leaseOptionCount === 'number' && opt.leaseOptionCount > 0;
    const hasOptionYears = typeof opt.leaseOptionYearsEach === 'number' && opt.leaseOptionYearsEach > 0;
    const hasOptions = Boolean(
      hasOptionCount || (opt.leaseOptionsSummary && opt.leaseOptionsSummary.trim().length > 0)
    );
    const hasAssignability = opt.leaseAssignable !== undefined && opt.leaseAssignable !== 'unknown';
    const hasNnnDemolition =
      (typeof opt.nnnAnnual === 'number' && opt.nnnAnnual > 0) ||
      (opt.leaseDemolitionClause !== undefined && opt.leaseDemolitionClause !== 'unknown');

    return [
      {
        label: 'Years Remaining (+2%)',
        verified: hasYears,
        detail: hasYears
          ? opt.exactLeaseYearsRemaining
            ? `${opt.exactLeaseYearsRemaining} years remaining`
            : `${input.leaseTermBand.replace('_', '–').replace('plus', '+')} yrs band`
          : 'Not provided — lender requires lease term verification',
      },
      {
        label: 'Renewal Options Count & Term (+2%)',
        verified: hasOptions,
        detail: hasOptions
          ? hasOptionCount
            ? hasOptionYears
              ? `${opt.leaseOptionCount} × ${opt.leaseOptionYearsEach}-yr options`
              : `${opt.leaseOptionCount} × 5-yr options (ASSUMED 5 yrs/option — confirm in lease)`
            : (opt.leaseOptionsSummary ?? 'Provided')
          : 'Unverified — confirm option count & years each',
      },
      {
        label: 'Assignability & Landlord Consent (+2%)',
        verified: hasAssignability && opt.leaseAssignable === 'yes',
        detail:
          opt.leaseAssignable === 'yes'
            ? 'Confirmed assignable'
            : opt.leaseAssignable === 'landlord_consent'
              ? 'Requires written landlord consent'
              : opt.leaseAssignable === 'no'
                ? 'BLOCKER: Non-assignable lease'
                : 'Unverified — SBA requires confirmed assignment rights',
      },
      {
        label: 'NNN Escalations & Demolition Clause (+2%)',
        verified: hasNnnDemolition && opt.leaseDemolitionClause !== 'present',
        detail:
          opt.leaseDemolitionClause === 'present'
            ? 'BLOCKER: Demolition / early termination clause present'
            : typeof opt.nnnAnnual === 'number' && opt.nnnAnnual > 0
              ? `NNN ${fmtUsd(opt.nnnAnnual)}/yr${opt.leaseDemolitionClause === 'none' ? ' · No demolition clause' : ''}`
              : opt.leaseDemolitionClause === 'none'
                ? 'No demolition clause confirmed'
                : 'Unverified — confirm NNN pass-throughs & demolition language',
      },
    ];
  }, [isRealEstate, result.realEstateValue, input, opt]);

  const haveItems = useMemo(
    () =>
      result.explainableConfidence.whatWeUsed.filter(
        (w) => w.sourceTag === 'ENTERED' || w.sourceTag === 'LIVE'
      ),
    [result.explainableConfidence.whatWeUsed]
  );

  const missingItems = result.explainableConfidence.whatWouldMakeThisStronger;

  const dossierJson = useMemo(
    () =>
      JSON.stringify(
        {
          toolVersion: result.auditTrail.toolVersion,
          generatedAtIso: result.auditTrail.generatedAtIso,
          subjectLocation: result.locationLabel,
          dealStructure: input.dealStructure,
          cleanbiGrade: result.cleanbiGradeReady && result.cleanbiScore > 0 ? result.cleanbiGrade : null,
          cleanbiScore: result.cleanbiGradeReady && result.cleanbiScore > 0 ? result.cleanbiScore : null,
          cleanbiGradeLabel: result.canonicalMarket.cleanbiGradeLabel,
          valuation: {
            asIsLowUsd: result.asIsLow,
            asIsTargetUsd: result.asIsTarget,
            asIsHighUsd: result.asIsHigh,
            impliedMultiple: result.impliedMultiple,
            confidenceScorePct: result.explainableConfidence.scorePct,
            rangeDriversNote: result.rangeDriversNote,
          },
          sbaUnderwritingSingleSource: {
            status: result.sbaBankabilityStatus,
            score: result.sbaBankabilityScore,
            headline: result.sbaBankabilityHeadline,
            ...result.dscrMathAudit,
          },
          multipleDrivers: result.modifiers.map((m) => ({
            label: m.label,
            delta: m.deltaMultiple,
            detail: m.detail,
          })),
          leaseComplianceSummary: leaseChecks,
          proofChecklist: {
            have: haveItems.map((h) => ({ label: h.label, value: h.value, sourceTag: h.sourceTag })),
            missing: missingItems.map((m) => ({
              label: m.label,
              impactPct: m.impactPct,
              why: m.plainEnglishWhy,
            })),
          },
          flaggedWarnings: (result.inputSanityChecks ?? []).map((c) => ({
            severity: c.severity,
            title: c.title,
            detail: c.detail,
          })),
        },
        null,
        2
      ),
    [result, input.dealStructure, leaseChecks, haveItems, missingItems]
  );

  const exportBlocked = Boolean(result.blockingExportErrors && result.blockingExportErrors.length > 0);
  const ltvPct = Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct));
  const capSuffix = result.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M Cap' : '';

  function handleCopySummary() {
    if (exportBlocked) return;
    const summaryText = [
      `WASHBIZHUB SBA LENDER DOSSIER — ${result.locationLabel}`,
      `Generated: ${result.auditTrail.generatedAtIso.slice(0, 10)} · ${result.auditTrail.toolVersion}`,
      `CLEANBI Grade: ${result.cleanbiGradeReady && result.cleanbiScore > 0 ? `${result.cleanbiGrade} (${result.cleanbiScore}/100)` : result.canonicalMarket.cleanbiGradeLabel || 'Grade pending full inputs'} · Valuation: ${fmtUsd(result.asIsTarget)} (${fmtUsd(result.asIsLow)}–${fmtUsd(result.asIsHigh)} · ${result.impliedMultiple.toFixed(2)}x SDE)`,
      `SBA Status: ${result.sbaBankabilityStatus} (${result.sbaBankabilityScore}/100)`,
      `Single-Source Loan Math: ${fmtUsd(result.dscrMathAudit.loanAmountUsd)} loan (${ltvPct}% LTV${capSuffix}) + ${fmtUsd(result.dscrMathAudit.downPaymentUsd)} down (${result.dscrMathAudit.downPaymentPct}%) @ ${result.dscrMathAudit.ratePct}% / ${result.dscrMathAudit.termYears} yrs = ${fmtUsd(result.dscrMathAudit.monthlyPaymentUsd)}/mo (${result.dscrMathAudit.dscr.toFixed(2)}x DSCR).`,
      result.dscrMathAudit.sbaLimitDisplayNote,
      `Lease Compliance: ${leaseChecks.map((l) => `${l.label}: ${l.verified ? 'VERIFIED' : 'UNVERIFIED'} (${l.detail})`).join(' | ')}`,
      `Proof Needed: ${missingItems.length === 0 ? 'All key verification items provided.' : missingItems.map((m) => `${m.label} (+${m.impactPct}%)`).join('; ')}`,
    ].join('\n');

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(summaryText).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      });
    }
  }

  function handleExportHtml() {
    if (exportBlocked) return;
    const safeLoc = escapeHtml(result.locationLabel);
    const safeGrade =
      result.cleanbiGradeReady && result.cleanbiScore > 0
        ? `CLEANBI ${escapeHtml(result.cleanbiGrade)} (${result.cleanbiScore}/100)`
        : escapeHtml(result.canonicalMarket.cleanbiGradeLabel || 'Grade pending financials');
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>SBA Lender Dossier — ${safeLoc}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0a1628; background: #f8fafc; margin: 0; padding: 28px; }
  .sheet { max-width: 860px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; overflow: hidden; }
  .hd { background: #0a1628; color: #fff; padding: 22px 26px; }
  .hd h1 { margin: 4px 0; font-size: 20px; }
  .hd p { margin: 0; font-size: 12px; color: #cbd5e1; }
  .sec { padding: 18px 26px; border-bottom: 1px solid #e2e8f0; }
  h2 { margin: 0 0 10px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #1b7a78; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid #e2e8f0; }
  th { color: #475569; font-weight: 700; background: #f8fafc; }
  .tag-ok { color: #065f46; font-weight: 700; }
  .tag-miss { color: #9a3412; font-weight: 700; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="hd">
      <div style="color:#c8a661;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">SBA 7(a) Lender Underwriting Dossier</div>
      <h1>${safeLoc}</h1>
      <p>${escapeHtml(result.auditTrail.toolVersion)} · Generated ${escapeHtml(result.auditTrail.generatedAtIso.slice(0, 10))} · ${safeGrade} · SBA Score ${result.sbaBankabilityScore}/100 (${escapeHtml(result.sbaBankabilityStatus)})</p>
    </div>
    <div class="sec">
      <h2>1. Single-Source SBA 7(a) DSCR &amp; Loan Cap Math</h2>
      <table>
        <tr><th>Appraised Valuation Target</th><td>${fmtUsd(result.asIsTarget)} (${fmtUsd(result.asIsLow)} – ${fmtUsd(result.asIsHigh)} · ${result.impliedMultiple.toFixed(2)}x SDE)</td></tr>
        <tr><th>Max SBA Loan (${ltvPct}% LTV${capSuffix})</th><td>${fmtUsd(result.dscrMathAudit.loanAmountUsd)} (${result.dscrMathAudit.downPaymentPct}% Buyer Equity Down: ${fmtUsd(result.dscrMathAudit.downPaymentUsd)})</td></tr>
        <tr><th>Terms &amp; Debt Service</th><td>${result.dscrMathAudit.ratePct}% / ${result.dscrMathAudit.termYears} yrs · ${fmtUsd(result.dscrMathAudit.monthlyPaymentUsd)}/mo (${fmtUsd(result.dscrMathAudit.annualDebtServiceUsd)}/yr)</td></tr>
        <tr><th>Coverage Ratio (DSCR)</th><td>${result.dscrMathAudit.dscr.toFixed(2)}x on ${escapeHtml(result.dscrMathAudit.sdeLabel)}</td></tr>
        <tr><th>Lender Cap Note</th><td>${escapeHtml(result.dscrMathAudit.sbaLimitDisplayNote ?? '')}</td></tr>
      </table>
    </div>
    <div class="sec">
      <h2>2. Lease / Collateral Compliance Summary</h2>
      <table>
        <tr><th>Requirement</th><th>Status</th><th>Detail</th></tr>
        ${leaseChecks.map((l) => `<tr><td>${escapeHtml(l.label)}</td><td class="${l.verified ? 'tag-ok' : 'tag-miss'}">${l.verified ? 'VERIFIED' : 'UNVERIFIED'}</td><td>${escapeHtml(l.detail)}</td></tr>`).join('')}
      </table>
    </div>
    <div class="sec">
      <h2>3. Multiple &amp; Grade Drivers</h2>
      <table>
        <tr><th>Driver</th><th>Impact</th><th>Basis</th></tr>
        ${result.modifiers.map((m) => `<tr><td>${escapeHtml(m.label)}</td><td>${m.deltaMultiple >= 0 ? '+' : ''}${m.deltaMultiple.toFixed(2)}x</td><td>${escapeHtml(m.detail)}</td></tr>`).join('')}
      </table>
    </div>
    <div class="sec">
      <h2>4. Underwriting Proof Checklist (Have vs. Missing)</h2>
      <table>
        <tr><th>Have (${haveItems.length})</th><th>Missing for Full Approval (${missingItems.length})</th></tr>
        <tr>
          <td style="vertical-align:top;"><ul>${haveItems.map((h) => `<li><strong>${escapeHtml(h.label)}:</strong> ${escapeHtml(h.value)} [${escapeHtml(h.sourceTag ?? 'ENTERED')}]</li>`).join('')}</ul></td>
          <td style="vertical-align:top;"><ul>${missingItems.map((m) => `<li><strong>${escapeHtml(m.label)} (+${m.impactPct}%):</strong> ${escapeHtml(m.plainEnglishWhy)}</li>`).join('') || '<li>All primary verification records provided.</li>'}</ul></td>
        </tr>
      </table>
    </div>
  </div>
</body>
</html>`;
    triggerDownload(
      `lender-dossier-${result.locationLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`,
      html,
      'text/html;charset=utf-8'
    );
  }

  return (
    <section
      data-testid="lender-dossier-export-card"
      className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 bg-[#0A1628] text-white flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold text-[#C8A661] uppercase tracking-wider flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Lender Dossier Export</span>
          </div>
          <h3 className="text-sm sm:text-base font-extrabold text-white mt-0.5">
            SBA 7(a) Credit Memo · DSCR, Lease Paper &amp; Proof Checklist
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={exportBlocked}
            onClick={handleCopySummary}
            className="min-h-[34px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Credit Summary'}</span>
          </button>
          <button
            type="button"
            disabled={exportBlocked}
            onClick={() => {
              if (exportBlocked) return;
              triggerDownload(
                `lender-dossier-${result.locationLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
                dossierJson,
                'application/json;charset=utf-8'
              );
            }}
            className="min-h-[34px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            disabled={exportBlocked}
            onClick={handleExportHtml}
            className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-40 disabled:cursor-not-allowed text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Lender Dossier</span>
          </button>
        </div>
      </div>
      {exportBlocked && (
        <div
          role="alert"
          className="px-4 sm:px-5 py-2.5 bg-red-50 border-b border-red-200 text-xs font-semibold text-red-900"
        >
          Lender Dossier export blocked — fix input error(s) first: {result.blockingExportErrors.join(' · ')}
        </div>
      )}

      <div className="p-4 sm:p-5 space-y-4">
        {/* Single-source DSCR math strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
            <div className="text-[10px] font-semibold text-slate-500">
              Max SBA Loan ({Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct))}% LTV
              {result.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M Cap' : ''})
            </div>
            <div className="text-sm font-mono font-extrabold text-[#0A1628] mt-0.5 tabular-nums">
              {fmtUsd(result.dscrMathAudit.loanAmountUsd)}
            </div>
            <div className="text-[10px] text-slate-500">
              {result.dscrMathAudit.downPaymentPct}% down: {fmtUsd(result.dscrMathAudit.downPaymentUsd)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
            <div className="text-[10px] font-semibold text-slate-500">Monthly Debt Service</div>
            <div className="text-sm font-mono font-extrabold text-[#0A1628] mt-0.5 tabular-nums">
              {fmtUsd(result.dscrMathAudit.monthlyPaymentUsd)}/mo
            </div>
            <div className="text-[10px] text-slate-500">
              {result.dscrMathAudit.ratePct}% · {result.dscrMathAudit.termYears} yrs (incl. SBA fee)
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
            <div className="text-[10px] font-semibold text-slate-500">Underwritten DSCR</div>
            <div
              className={`text-sm font-mono font-extrabold mt-0.5 tabular-nums ${
                result.dscrMathAudit.dscr >= 1.25 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {result.dscrMathAudit.dscr.toFixed(2)}x
            </div>
            <div className="text-[10px] text-slate-500">SBA floor: 1.25x</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
            <div className="text-[10px] font-semibold text-slate-500">SBA Readiness Score</div>
            <div className="text-sm font-mono font-extrabold text-[#0A1628] mt-0.5 tabular-nums">
              {result.sbaBankabilityScore}/100
            </div>
            <div className="text-[10px] text-slate-600 truncate">{result.sbaBankabilityStatus}</div>
          </div>
        </div>

        {/* Lease compliance 4-part matrix */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold text-[#0A1628]">
            Lease / Collateral Compliance Summary
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {leaseChecks.map((check) => (
              <div
                key={check.label}
                className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                  check.verified
                    ? 'border-emerald-200 bg-emerald-50/50 text-emerald-950'
                    : 'border-amber-200 bg-amber-50/60 text-amber-950'
                }`}
              >
                {check.verified ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-bold">{check.label}</div>
                  <div className="text-[11px] opacity-90">{check.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Proof Checklist: Have vs Missing */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 p-3 space-y-1.5">
            <div className="text-[11px] font-extrabold text-emerald-900 uppercase tracking-wider">
              Proof We Have ({haveItems.length})
            </div>
            <ul className="space-y-1 text-xs text-slate-700">
              {haveItems.slice(0, 7).map((item) => (
                <li key={item.label} className="flex items-start justify-between gap-2">
                  <span className="font-medium">{item.label}</span>
                  <span className="font-mono text-[10px] text-emerald-800 shrink-0">
                    {item.sourceTag ?? 'ENTERED'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-1.5">
            <div className="text-[11px] font-extrabold text-amber-950 uppercase tracking-wider">
              Missing for Lender Approval ({missingItems.length})
            </div>
            {missingItems.length === 0 ? (
              <p className="text-xs text-emerald-800 font-semibold">
                All key proof items supplied for bank underwriting.
              </p>
            ) : (
              <ul className="space-y-1 text-xs text-amber-950">
                {missingItems.slice(0, 6).map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-2">
                    <span>{item.label}</span>
                    <span className="font-mono text-[10px] font-bold shrink-0">+{item.impactPct}%</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
