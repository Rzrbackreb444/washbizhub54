import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  EyeOff,
  FileText,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type {
  BovValuationInput,
  BovValuationResult,
} from '../engines/bov-valuation-engine';

export interface BovBlindTeaserModalProps {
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

function roundTo5k(n: number): number {
  return Math.round(n / 5000) * 5000;
}

function extractAnonymizedMetro(rawAddress: string, fallbackLocationLabel: string): string {
  const cleaned = rawAddress.trim() || fallbackLocationLabel.trim();
  if (!cleaned) return 'Confidential U.S. Metro';
  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    // Drop leading street segment (e.g. "1306 Ocean Ave") and keep City, State only
    const cityState = parts.slice(1).join(', ').replace(/\b\d{5}(?:-\d{4})?\b/g, '').trim();
    if (cityState) return `${cityState} Metro`;
  }
  return `${fallbackLocationLabel.replace(/^\d+\s+[^,]+,\s*/i, '').trim() || 'Confidential Metro'}`;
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

export default function BovBlindTeaserModal({
  input,
  result,
}: BovBlindTeaserModalProps) {
  const [requireNda, setRequireNda] = useState(true);
  const [requirePof, setRequirePof] = useState(true);
  const [useRoundedBands, setUseRoundedBands] = useState(true);
  const [copied, setCopied] = useState(false);

  const metroLabel = useMemo(
    () => extractAnonymizedMetro(input.locationQuery, result.locationLabel),
    [input.locationQuery, result.locationLabel]
  );

  const opt = input.optionalAuditInputs ?? {};
  const isBusinessAndBuilding = input.dealStructure === 'business_and_real_estate';

  const grossDisplay = useRoundedBands
    ? `~${fmtUsd(roundTo5k(input.annualGrossRevenue))}/yr`
    : `${fmtUsd(input.annualGrossRevenue)}/yr`;
  const sdeDisplay = useRoundedBands
    ? `~${fmtUsd(roundTo5k(result.sdeBreakdown.normalizedSde))}/yr`
    : `${fmtUsd(result.sdeBreakdown.normalizedSde)}/yr`;
  const priceBandDisplay = `${fmtUsd(result.asIsLow)} – ${fmtUsd(result.asIsHigh)}`;

  // Strictly trace fleet & remodel bullets to entered fields — zero invented ages/specs
  const hasMachineMismatch = Boolean(
    result.blockingExportErrors?.some((e) => /machine breakdown/i.test(e))
  );
  const fleetBullets = useMemo(() => {
    const bullets: string[] = [];
    if (hasMachineMismatch) {
      bullets.push(
        `Equipment Fleet: Breakdown invalid (entered sub-counts exceed total machines) — fleet credit frozen until reconciled.`
      );
    } else if (input.totalMachines && input.totalMachines > 0) {
      const mixedParts = [
        opt.newMachinesCount ? `${opt.newMachinesCount} new machines` : null,
        opt.olderDryersCount ? `${opt.olderDryersCount} older dryers` : null,
        opt.olderWashersCount ? `${opt.olderWashersCount} older washers` : null,
        !opt.olderDryersCount && !opt.olderWashersCount && opt.olderMachinesCount
          ? `${opt.olderMachinesCount} older units`
          : null,
      ].filter(Boolean);
      bullets.push(
        mixedParts.length > 0
          ? `Equipment Fleet: ${input.totalMachines} total units (${mixedParts.join(', ')}) — exact serials & ages released post-NDA.`
          : `Equipment Fleet: ${input.totalMachines} total machines — detailed schedule released post-NDA.`
      );
    }
    if (typeof opt.recentRemodelCostUsd === 'number' && opt.recentRemodelCostUsd > 0) {
      bullets.push(
        `Recent Capital Investment: ${fmtUsd(opt.recentRemodelCostUsd)} store remodel/buildout${opt.recentRemodelYear ? ` (${opt.recentRemodelYear})` : ''}.`
      );
    }
    if (!isBusinessAndBuilding) {
      if (input.annualRent > 0) {
        bullets.push(
          `Occupancy: ${fmtUsd(input.annualRent / 12)}/mo rent (${result.rentToRevenuePct.toFixed(1)}% of gross).`
        );
      }
      if (opt.exactLeaseYearsRemaining && opt.exactLeaseYearsRemaining > 0) {
        const optionText =
          opt.leaseOptionCount && opt.leaseOptionCount > 0
            ? opt.leaseOptionYearsEach && opt.leaseOptionYearsEach > 0
              ? ` + ${opt.leaseOptionCount}×${opt.leaseOptionYearsEach}yr options`
              : ` + ${opt.leaseOptionCount}×5yr options (ASSUMED 5 yrs/option)`
            : opt.leaseOptionsSummary?.trim()
              ? ` (${opt.leaseOptionsSummary.trim()})`
              : ' (options & assignability subject to lease review)';
        bullets.push(`Lease Runway: ${opt.exactLeaseYearsRemaining} years remaining${optionText}.`);
      } else {
        bullets.push('Lease Terms: Full lease abstract & assignment terms released post-NDA.');
      }
    } else if (result.realEstateValue > 0) {
      bullets.push(
        `Deal Structure: Turnkey Business + Real Estate (building component ${fmtUsd(result.realEstateValue)}).`
      );
    }
    const teaserLtvPct = Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct));
    bullets.push(
      `SBA 7(a) Financing Snapshot: Up to ${fmtUsd(result.dscrMathAudit.loanAmountUsd)} loan (${teaserLtvPct}% LTV · ${result.dscrMathAudit.downPaymentPct}% down ${fmtUsd(result.dscrMathAudit.downPaymentUsd)} · ${result.dscrMathAudit.dscr.toFixed(2)}x DSCR at ${result.dscrMathAudit.ratePct}% / ${result.dscrMathAudit.termYears} yrs${result.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M SBA 7(a) cap' : ''}).`
    );
    return bullets;
  }, [input, opt, isBusinessAndBuilding, result]);

  const teaserPlainText = useMemo(() => {
    const gateLine = requireNda
      ? `CONFIDENTIALITY GATE: Signed NDA${requirePof ? ' + Proof of Funds (minimum 15% liquid equity)' : ''} required prior to releasing street address, water bills, lease abstract, and tax/P&L records.`
      : 'OPEN INQUIRY: Street address and verification packet available upon buyer inquiry.';
    return [
      `CONFIDENTIAL BLIND BUYER TEASER — ${metroLabel.toUpperCase()}`,
      `================================================================`,
      `Opportunity Type : ${isBusinessAndBuilding ? 'Laundromat Business + Real Estate' : 'Leased Laundromat Business (Asset Sale)'}`,
      `Location         : ${metroLabel} (Exact Street Address Redacted)`,
      `CLEANBI Grade    : ${result.cleanbiGradeReady && result.cleanbiScore > 0 ? `${result.cleanbiGrade} (${result.cleanbiScore}/100)` : result.canonicalMarket.cleanbiGradeLabel || 'Grade pending financials'}`,
      `Valuation Band   : ${priceBandDisplay} (Midpoint ${fmtUsd(result.asIsTarget)} · ${result.impliedMultiple.toFixed(2)}x SDE)`,
      `Annual Gross     : ${grossDisplay} (${result.revenueProofLabel})`,
      `Recast SDE       : ${sdeDisplay} (${result.sdeBreakdown.normalizedSdeMarginPct.toFixed(1)}% margin)`,
      `Confidence Score : ${result.explainableConfidence.scorePct}% (${result.explainableConfidence.tierLabel})`,
      ``,
      `KEY INVESTMENT HIGHLIGHTS (TRACED TO SELLER INPUTS ONLY):`,
      ...fleetBullets.map((b) => `  • ${b}`),
      ``,
      gateLine,
      `Generated by WashBizHub Valuation Engine · ${new Date().toISOString().slice(0, 10)}`,
    ].join('\n');
  }, [
    metroLabel,
    isBusinessAndBuilding,
    result,
    priceBandDisplay,
    grossDisplay,
    sdeDisplay,
    fleetBullets,
    requireNda,
    requirePof,
  ]);

  function handleCopy() {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(teaserPlainText).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      });
    }
  }

  function handleDownloadHtml() {
    const safeMetro = escapeHtml(metroLabel);
    const safeGrade =
      result.cleanbiGradeReady && result.cleanbiScore > 0
        ? `CLEANBI Market Grade ${escapeHtml(result.cleanbiGrade)} (${result.cleanbiScore}/100)`
        : escapeHtml(result.canonicalMarket.cleanbiGradeLabel || 'Grade pending financials');
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Blind Buyer Teaser — ${safeMetro}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f8fafc; color: #0a1628; margin: 0; padding: 32px; }
  .card { max-width: 780px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; overflow: hidden; }
  .hero { background: #0a1628; color: #fff; padding: 24px 28px; }
  .kicker { color: #c8a661; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
  h1 { margin: 6px 0 4px; font-size: 22px; }
  .sub { color: #cbd5e1; font-size: 13px; margin: 0; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; padding: 20px 28px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
  .stat { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
  .stat .l { font-size: 11px; color: #64748b; }
  .stat .v { font-size: 16px; font-weight: 800; color: #0a1628; margin-top: 2px; }
  .body { padding: 24px 28px; }
  ul { padding-left: 18px; line-height: 1.65; font-size: 14px; }
  .gate { margin-top: 20px; padding: 14px 16px; background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; font-size: 13px; color: #78350f; }
  .foot { padding: 14px 28px; background: #f1f5f9; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="card">
    <div class="hero">
      <div class="kicker">Confidential Blind Buyer Teaser · Address Redacted</div>
      <h1>${safeMetro} — ${isBusinessAndBuilding ? 'Laundromat + Real Estate' : 'Leased Laundromat Opportunity'}</h1>
      <p class="sub">${safeGrade} · Valuation Confidence ${result.explainableConfidence.scorePct}%</p>
    </div>
    <div class="grid">
      <div class="stat"><div class="l">Target Band</div><div class="v">${escapeHtml(priceBandDisplay)}</div></div>
      <div class="stat"><div class="l">Annual Gross</div><div class="v">${escapeHtml(grossDisplay)}</div></div>
      <div class="stat"><div class="l">Recast SDE</div><div class="v">${escapeHtml(sdeDisplay)}</div></div>
      <div class="stat"><div class="l">SBA ${ltvPct}% LTV Loan</div><div class="v">${fmtUsd(result.dscrMathAudit.loanAmountUsd)}</div></div>
    </div>
    <div class="body">
      <h2 style="font-size:14px;margin-top:0;">Verified Opportunity Highlights</h2>
      <ul>${fleetBullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
      <div class="gate"><strong>${requireNda ? 'NDA Gate Active:' : 'Inquiry Terms:'}</strong> ${
        requireNda
          ? `Signed NDA${requirePof ? ' and Proof of Funds' : ''} required before disclosing exact street address, utility bills, lease abstract, and tax/P&L records.`
          : 'Exact street address and verification records available upon request.'
      }</div>
    </div>
    <div class="foot">
      <span>Prepared via WashBizHub Valuation Engine</span>
      <span>${new Date().toISOString().slice(0, 10)}</span>
    </div>
  </div>
</body>
</html>`;
    triggerDownload(
      `blind-buyer-teaser-${metroLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`,
      html,
      'text/html;charset=utf-8'
    );
  }

  const exportBlocked = Boolean(result.blockingExportErrors && result.blockingExportErrors.length > 0);
  const ltvPct = Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct));

  return (
    <section
      data-testid="blind-buyer-teaser-card"
      className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 bg-[#0A1628] text-white flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold text-[#C8A661] uppercase tracking-wider flex items-center gap-1.5">
            <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Blind Buyer Teaser Generator</span>
          </div>
          <h3 className="text-sm sm:text-base font-extrabold text-white mt-0.5">
            Anonymized Listing Teaser · Street Address Redacted
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={exportBlocked}
            onClick={() => {
              if (!exportBlocked) handleCopy();
            }}
            className="min-h-[34px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Teaser'}</span>
          </button>
          <button
            type="button"
            disabled={exportBlocked}
            onClick={() => {
              if (exportBlocked) return;
              triggerDownload(
                `blind-buyer-teaser-${metroLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
                teaserPlainText,
                'text/plain;charset=utf-8'
              );
            }}
            className="min-h-[34px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>.TXT</span>
          </button>
          <button
            type="button"
            disabled={exportBlocked}
            onClick={() => {
              if (!exportBlocked) handleDownloadHtml();
            }}
            className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-40 disabled:cursor-not-allowed text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Teaser</span>
          </button>
        </div>
      </div>
      {exportBlocked && (
        <div
          role="alert"
          className="px-4 sm:px-5 py-2.5 bg-red-50 border-b border-red-200 text-xs font-semibold text-red-900"
        >
          Teaser export blocked — fix input error(s) first: {result.blockingExportErrors.join(' · ')}
        </div>
      )}

      {/* Controls */}
      <div className="px-4 sm:px-5 py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center gap-4 text-xs">
        <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={requireNda}
            onChange={(e) => setRequireNda(e.target.checked)}
            className="rounded border-slate-300 text-[#0A1628]"
          />
          <Lock className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
          <span>Require NDA before releasing street address &amp; docs</span>
        </label>
        <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={requirePof}
            disabled={!requireNda}
            onChange={(e) => setRequirePof(e.target.checked)}
            className="rounded border-slate-300 text-[#0A1628] disabled:opacity-40"
          />
          <span>Require Proof of Funds</span>
        </label>
        <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={useRoundedBands}
            onChange={(e) => setUseRoundedBands(e.target.checked)}
            className="rounded border-slate-300 text-[#0A1628]"
          />
          <span>Round gross/SDE to nearest $5k</span>
        </label>
      </div>

      {/* Live Preview */}
      <div className="p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
            <div className="text-[10px] font-semibold text-slate-500">Anonymized Market</div>
            <div className="text-xs font-extrabold text-[#0A1628] mt-0.5 truncate">{metroLabel}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
            <div className="text-[10px] font-semibold text-slate-500">Target Valuation Band</div>
            <div className="text-xs font-mono font-extrabold text-[#0A1628] mt-0.5">{priceBandDisplay}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
            <div className="text-[10px] font-semibold text-slate-500">Gross / Recast SDE</div>
            <div className="text-xs font-mono font-extrabold text-emerald-700 mt-0.5">
              {grossDisplay} / {sdeDisplay}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
            <div className="text-[10px] font-semibold text-slate-500">
              Max SBA Loan ({ltvPct}% LTV{result.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M Cap' : ''})
            </div>
            <div className="text-xs font-mono font-extrabold text-[#0A1628] mt-0.5">
              {fmtUsd(result.dscrMathAudit.loanAmountUsd)} ({result.dscrMathAudit.dscr.toFixed(2)}x)
            </div>
          </div>
        </div>

        <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
          {fleetBullets.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1B7A78] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950 font-medium">
          {requireNda ? (
            <>
              <strong>NDA Gate Active:</strong> Street address is redacted. Buyers must execute an NDA
              {requirePof ? ' and provide Proof of Funds' : ''} before unlocking water bills, lease paper, or P&amp;L/tax filings.
            </>
          ) : (
            <>
              <strong>Open Inquiry Mode:</strong> Street address remains redacted in the teaser text, with no NDA requirement noted.
            </>
          )}
        </div>
      </div>
    </section>
  );
}
