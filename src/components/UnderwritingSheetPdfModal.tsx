import { Download, Printer, X } from 'lucide-react';
import {
  BRAND_NAME,
  LEGAL_COPY,
  LOGO_ASSETS,
} from '../config/brand-constants';
import type {
  DealSimulatorProInput,
  DealSimulatorProOutput,
} from '../engines/deal-simulator-pro';

interface UnderwritingSheetPdfModalProps {
  open: boolean;
  onClose: () => void;
  input: DealSimulatorProInput;
  output: DealSimulatorProOutput;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildUnderwritingSheetHtml(
  input: DealSimulatorProInput,
  output: DealSimulatorProOutput
): string {
  const title = input.propertyLabel?.trim() || 'Subject Laundromat Acquisition';
  const dscrLabel =
    output.activeDscrTier === 'bankable'
      ? 'SBA 7(a) Bankable (1.25x+)'
      : output.activeDscrTier === 'borderline'
        ? 'Borderline Coverage (1.15x–1.24x)'
        : 'Below Lender Floor (<1.15x)';

  const scenarios = [
    output.scenarios.asIs,
    output.scenarios.valueAdd,
    output.scenarios.sellerFinanced,
  ];

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(BRAND_NAME)} Underwriting Sheet — ${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0A1628; margin: 0; padding: 28px; background: #fff; }
    .sheet { max-width: 820px; margin: 0 auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 7px 10px; text-align: left; }
    th { background: #f4f7fa; color: #1b365d; font-weight: 700; }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 14px; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
  </style>
</head>
<body>
  <div class="sheet">
    <header style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1B365D;padding-bottom:12px;">
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:0.04em;color:#1B365D;">WASHBIZHUB</div>
        <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;color:#2BB3A3;">DEAL SIMULATOR PRO · OPERATOR UNDERWRITING SHEET</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div style="font-weight:700;color:#1B365D;">${escapeHtml(title)}</div>
        <div>Generated ${escapeHtml(new Date().toLocaleDateString())}</div>
      </div>
    </header>

    <div class="grid3">
      <div class="box">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Lender DSCR Verdict</div>
        <div style="font-size:20px;font-weight:800;color:#1B365D;margin-top:2px;">${output.activeDscr.toFixed(2)}x</div>
        <div style="font-size:11px;font-weight:600;color:#2BB3A3;">${escapeHtml(dscrLabel)}</div>
      </div>
      <div class="box">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Year-1 Net Cash Flow / CoC</div>
        <div style="font-size:20px;font-weight:800;color:#1B365D;margin-top:2px;">${fmtUsd(output.activeYear1NetCashFlow)}</div>
        <div style="font-size:11px;color:#475569;">${output.activeCashOnCashPercent.toFixed(1)}% Cash-on-Cash</div>
      </div>
      <div class="box">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Water-Bill Reality Check</div>
        <div style="font-size:14px;font-weight:800;color:#1B365D;margin-top:4px;">${escapeHtml(output.waterReality.verdictLabel)}</div>
        <div style="font-size:11px;color:#475569;">Implied ${fmtUsd(output.waterReality.impliedMonthlyGrossRevenue)}/mo vs. ${fmtUsd(output.waterReality.sellerClaimedMonthlyGross)}/mo</div>
      </div>
    </div>

    <section style="margin-top:18px;">
      <h2 style="font-size:13px;color:#1B365D;margin:0 0 8px;">Capital Stack &amp; Debt Service</h2>
      <table>
        <thead><tr><th>Tranche</th><th>Terms</th><th class="num">Principal / Cash</th><th class="num">Annual Debt Service</th></tr></thead>
        <tbody>
          <tr><td>Buyer Down Payment</td><td>${output.capitalStack.buyerDownPercent}% equity injection</td><td class="num">${fmtUsd(output.capitalStack.buyerDownPayment)}</td><td class="num">$0</td></tr>
          <tr><td>Seller Standby Note</td><td>${output.capitalStack.sellerNotePercent}% · ${input.sellerNoteRatePercent}% · ${input.sellerNoteTermYears} yrs · ${input.sellerStandbyMonths}-mo standby</td><td class="num">${fmtUsd(output.capitalStack.sellerNotePrincipal)}</td><td class="num">${fmtUsd(output.capitalStack.sellerNoteYear1DebtService)} (Yr 1)</td></tr>
          <tr><td>SBA 7(a) Senior Loan</td><td>${output.capitalStack.sbaLoanPercent}% · ${input.sbaRatePercent}% · ${input.sbaTermYears} yrs</td><td class="num">${fmtUsd(output.capitalStack.sbaLoanPrincipal)}</td><td class="num">${fmtUsd(output.capitalStack.sbaAnnualDebtService)}</td></tr>
          ${
            input.retoolEnabled
              ? `<tr><td>Equipment Retool Note</td><td>${fmtUsd(input.retoolAmount)} CapEx (${input.retoolDownPercent}% down) · ${input.retoolRatePercent}% · ${input.retoolTermYears} yrs</td><td class="num">${fmtUsd(output.capitalStack.retoolLoanPrincipal)}</td><td class="num">${fmtUsd(output.capitalStack.retoolAnnualDebtService)}</td></tr>`
              : ''
          }
          <tr><td><strong>Total Cash to Close / Year-1 Debt</strong></td><td>Asking Price ${fmtUsd(input.askingPrice)}</td><td class="num"><strong>${fmtUsd(output.capitalStack.totalCashToClose)}</strong></td><td class="num"><strong>${fmtUsd(output.capitalStack.totalYear1AnnualDebtService)}</strong></td></tr>
        </tbody>
      </table>
    </section>

    <section style="margin-top:18px;">
      <h2 style="font-size:13px;color:#1B365D;margin:0 0 8px;">Side-by-Side Scenario Comparison</h2>
      <table>
        <thead><tr><th>Scenario</th><th class="num">Cash to Close</th><th class="num">Yr-1 Cash Flow</th><th class="num">DSCR</th><th class="num">Cash-on-Cash</th><th class="num">5-Yr Total Equity</th></tr></thead>
        <tbody>
          ${scenarios
            .map(
              (sc) => `<tr>
            <td><strong>${escapeHtml(sc.name)}</strong><br /><span style="font-size:10px;color:#64748b;">${escapeHtml(sc.subtitle)}</span></td>
            <td class="num">${fmtUsd(sc.cashToClose)}</td>
            <td class="num">${fmtUsd(sc.year1NetCashFlow)}</td>
            <td class="num"><strong>${sc.dscr.toFixed(2)}x</strong></td>
            <td class="num">${sc.cashOnCashPercent.toFixed(1)}%</td>
            <td class="num"><strong>${fmtUsd(sc.fiveYearTotalEquity)}</strong></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </section>

    <section style="margin-top:16px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#f4f7fa;font-size:12px;">
      <strong>Vend-Price &amp; TPD Equity Lever:</strong>
      ${input.washerCount} washers · $${input.baseAvgVendPrice.toFixed(2)} &rarr; $${output.vendTpdLever.newAvgVendPrice.toFixed(2)}/wash · ${input.baseTpd.toFixed(1)} &rarr; ${input.targetTpd.toFixed(2)} TPD
      = <strong>+${fmtUsd(output.vendTpdLever.totalAnnualSdeLift)}/yr SDE Lift</strong>
      &rarr; <strong>+${fmtUsd(output.vendTpdLever.exitValueLiftLow)} to +${fmtUsd(output.vendTpdLever.exitValueLiftHigh)} Exit Value Lift</strong> (${input.exitMultipleLow.toFixed(1)}x–${input.exitMultipleHigh.toFixed(1)}x).
    </section>

    <footer style="margin-top:22px;border-top:1px solid #cbd5e1;padding-top:10px;font-size:10px;color:#64748b;">
      <div>${escapeHtml(LEGAL_COPY.trademarkFooter)}</div>
      <div style="margin-top:3px;">${escapeHtml(LEGAL_COPY.notFinancialAdvice)}</div>
    </footer>
  </div>
</body>
</html>`;
}

export default function UnderwritingSheetPdfModal({
  open,
  onClose,
  input,
  output,
}: UnderwritingSheetPdfModalProps) {
  if (!open) return null;

  const title = input.propertyLabel?.trim() || 'Subject Laundromat Acquisition';
  const scenarios = [
    output.scenarios.asIs,
    output.scenarios.valueAdd,
    output.scenarios.sellerFinanced,
  ];

  function handleDownloadHtml() {
    const html = buildUnderwritingSheetHtml(input, output);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 40);
    a.href = url;
    a.download = `washbizhub-underwriting-${slug || 'deal'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="underwriting-pdf-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center dossier-print-overlay"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full shadow-2xl overflow-hidden my-auto dossier-print-sheet">
        <div className="px-5 py-3.5 bg-[#1B365D] text-white flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 id="underwriting-pdf-title" className="text-sm font-bold">
              Branded Underwriting Sheet PDF
            </h2>
            <p className="text-[11px] text-slate-200">
              Lender-ready 1-page capital stack, scenario table, and DSCR verdict.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="min-h-[34px] px-3 py-1.5 rounded-md border border-white/25 hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download HTML</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#2BB3A3] hover:bg-[#239a8c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close underwriting PDF preview"
              className="p-1.5 rounded hover:bg-white/10 text-white/80 hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6 bg-white text-[#0A1628]">
          {/* Letterhead */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#1B365D] pb-4">
            <div className="h-11 w-48 overflow-hidden flex items-center">
              <img
                src={LOGO_ASSETS.horizontal}
                alt="WashBizHub — Strategy, Funding, Growth"
                className="w-full h-full object-contain object-left scale-125 origin-left"
              />
            </div>
            <div className="text-right text-xs text-slate-600">
              <div className="font-bold uppercase tracking-wider text-[#1B365D]">
                Operator Underwriting Sheet
              </div>
              <div className="mt-0.5 font-mono">
                {title} · {new Date().toLocaleDateString()}
              </div>
            </div>
          </div>

          {/* Executive Verdict Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Lender DSCR Verdict</div>
              <div
                className={`mt-1 text-2xl font-extrabold font-mono tabular-nums ${
                  output.activeDscrTier === 'bankable'
                    ? 'text-emerald-700'
                    : output.activeDscrTier === 'borderline'
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                {output.activeDscr.toFixed(2)}x
              </div>
              <div className="text-xs font-semibold text-[#1B365D] mt-0.5">
                {output.activeDscrTier === 'bankable'
                  ? 'SBA 7(a) Bankable (1.25x+)'
                  : output.activeDscrTier === 'borderline'
                    ? 'Borderline Coverage'
                    : 'Below Lender Floor'}
              </div>
            </div>

            <div className="p-4 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Year-1 Net Cash Flow</div>
              <div className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#1B365D]">
                {fmtUsd(output.activeYear1NetCashFlow)}
              </div>
              <div className="text-xs text-slate-600 font-mono tabular-nums mt-0.5">
                {output.activeCashOnCashPercent.toFixed(1)}% Cash-on-Cash · {fmtUsd(output.capitalStack.totalCashToClose)} Down
              </div>
            </div>

            <div className="p-4 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Water-Bill Reality Check</div>
              <div className="mt-1 text-sm font-bold text-[#1B365D]">
                {output.waterReality.verdictLabel}
              </div>
              <div className="text-xs text-slate-600 font-mono tabular-nums mt-1">
                Implied {fmtUsd(output.waterReality.impliedMonthlyGrossRevenue)}/mo vs. Claimed{' '}
                {fmtUsd(output.waterReality.sellerClaimedMonthlyGross)}/mo
              </div>
            </div>
          </div>

          {/* Capital Stack Table */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Capital Stack &amp; Debt Structure
            </h3>
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F7FA] border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Tranche</th>
                    <th className="py-2.5 px-3">Structure</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3 text-right">Annual Debt Service</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2 px-3 font-medium">Buyer Equity Injection</td>
                    <td className="py-2 px-3 text-slate-600">{output.capitalStack.buyerDownPercent}% down payment</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtUsd(output.capitalStack.buyerDownPayment)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">$0</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">Seller Standby Note</td>
                    <td className="py-2 px-3 text-slate-600">
                      {output.capitalStack.sellerNotePercent}% · {input.sellerNoteRatePercent}% · {input.sellerNoteTermYears} yrs · {input.sellerStandbyMonths}-mo standby
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtUsd(output.capitalStack.sellerNotePrincipal)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {fmtUsd(output.capitalStack.sellerNoteYear1DebtService)}/yr (Yr 1)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">SBA 7(a) Senior Debt</td>
                    <td className="py-2 px-3 text-slate-600">
                      {output.capitalStack.sbaLoanPercent}% auto-remainder · {input.sbaRatePercent}% · {input.sbaTermYears} yrs
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtUsd(output.capitalStack.sbaLoanPrincipal)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {fmtUsd(output.capitalStack.sbaAnnualDebtService)}/yr
                    </td>
                  </tr>
                  {input.retoolEnabled && (
                    <tr>
                      <td className="py-2 px-3 font-medium">Equipment Retool Note</td>
                      <td className="py-2 px-3 text-slate-600">
                        {fmtUsd(input.retoolAmount)} CapEx ({input.retoolDownPercent}% down) · {input.retoolRatePercent}% · {input.retoolTermYears} yrs
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {fmtUsd(output.capitalStack.retoolLoanPrincipal)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {fmtUsd(output.capitalStack.retoolAnnualDebtService)}/yr
                      </td>
                    </tr>
                  )}
                  <tr className="bg-slate-50 font-bold">
                    <td className="py-2.5 px-3 text-[#1B365D]">Total Cash to Close / Yr-1 Debt</td>
                    <td className="py-2.5 px-3 text-slate-600">Asking Price {fmtUsd(input.askingPrice)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1B365D]">
                      {fmtUsd(output.capitalStack.totalCashToClose)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#1B365D]">
                      {fmtUsd(output.capitalStack.totalYear1AnnualDebtService)}/yr
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* 3-Scenario Comparison Table */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Side-by-Side Scenario Comparison
            </h3>
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F7FA] border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Scenario</th>
                    <th className="py-2.5 px-3 text-right">Cash to Close</th>
                    <th className="py-2.5 px-3 text-right">Yr-1 Net CF</th>
                    <th className="py-2.5 px-3 text-right">DSCR</th>
                    <th className="py-2.5 px-3 text-right">CoC %</th>
                    <th className="py-2.5 px-3 text-right">5-Yr Total Equity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {scenarios.map((sc) => (
                    <tr key={sc.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#1B365D]">{sc.name}</div>
                        <div className="text-[11px] text-slate-500">{sc.subtitle}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{fmtUsd(sc.cashToClose)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{fmtUsd(sc.year1NetCashFlow)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">{sc.dscr.toFixed(2)}x</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{sc.cashOnCashPercent.toFixed(1)}%</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-[#1B365D]">
                        {fmtUsd(sc.fiveYearTotalEquity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vend & TPD Lever Callout */}
          <div className="rounded-md border border-slate-200 bg-[#F4F7FA] p-4 text-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#1B365D]">Vend-Price &amp; TPD Equity Lever</div>
              <div className="text-slate-600 mt-0.5">
                {input.washerCount} washers · ${input.baseAvgVendPrice.toFixed(2)} → ${output.vendTpdLever.newAvgVendPrice.toFixed(2)}/wash ·{' '}
                {input.baseTpd.toFixed(1)} → {input.targetTpd.toFixed(2)} TPD
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="font-bold text-emerald-700">
                +{fmtUsd(output.vendTpdLever.totalAnnualSdeLift)}/yr Annual SDE Lift
              </div>
              <div className="text-slate-600">
                +{fmtUsd(output.vendTpdLever.exitValueLiftLow)} – +{fmtUsd(output.vendTpdLever.exitValueLiftHigh)} Exit Value Lift
              </div>
            </div>
          </div>

          <footer className="border-t border-slate-200 pt-3 text-[11px] text-slate-500 space-y-1">
            <p>{LEGAL_COPY.trademarkFooter}</p>
            <p>{LEGAL_COPY.notFinancialAdvice}</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
