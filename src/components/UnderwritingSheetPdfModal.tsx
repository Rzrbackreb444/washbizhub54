import { Download, Printer, X } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';
import {
  BRAND_NAME,
  LEGAL_COPY,
  LOGO_ASSETS,
} from '../config/brand-constants';
import type {
  DealSimulatorProInput,
  DealSimulatorProOutput,
} from '../engines/deal-simulator-pro';
import {
  BOOKS_VERIFICATION_META,
  EQUIPMENT_AGE_META,
  LEASE_TERM_META,
  VALUE_ADD_CHIPS_META,
  type BuyerSellerPricingResult,
  type DealLeversState,
  type SyncedCleanbiLocation,
} from '../engines/active-deal-pricing';

interface UnderwritingSheetPdfModalProps {
  open: boolean;
  onClose: () => void;
  input: DealSimulatorProInput;
  output: DealSimulatorProOutput;
  syncedLocation?: SyncedCleanbiLocation | null;
  levers?: DealLeversState;
  pricing?: BuyerSellerPricingResult;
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
  output: DealSimulatorProOutput,
  syncedLocation?: SyncedCleanbiLocation | null,
  levers?: DealLeversState,
  pricing?: BuyerSellerPricingResult
): string {
  const title =
    syncedLocation?.address || input.propertyLabel?.trim() || 'Subject Laundromat Acquisition';
  const activeDscr = pricing ? pricing.effectiveDscr : output.activeDscr;
  const activeTier = pricing ? pricing.effectiveDscrTier : output.activeDscrTier;
  const activeYr1Cf = pricing ? pricing.effectiveYear1NetCashFlow : output.activeYear1NetCashFlow;
  const activeCoc = pricing ? pricing.effectiveCashOnCashPercent : output.activeCashOnCashPercent;

  const dscrLabel =
    activeTier === 'bankable'
      ? 'SBA 7(a) Bankable (1.25x+)'
      : activeTier === 'borderline'
        ? 'Borderline Coverage (1.15x–1.24x)'
        : 'Below Lender Floor (<1.15x)';

  const scenarios = [
    output.scenarios.asIs,
    output.scenarios.valueAdd,
    output.scenarios.sellerFinanced,
  ];

  const effectiveSbaYears = pricing?.effectiveSbaTermYears ?? output.effectiveSbaTermYears;
  const isRealEstateBlended =
    pricing?.realEstateAmortizationActive || effectiveSbaYears >= 25;
  const annualSde = pricing?.verifiedAnnualSde ?? output.annualSde;
  const managerSalary = pricing?.managerSalaryAnnual ?? output.managerSalaryAnnual;
  const annualEbitda = pricing?.verifiedAnnualEbitda ?? output.annualEbitda;
  const activeModeLabel =
    pricing?.activeValuationMode === 'ebitda'
      ? `EBITDA Mode${pricing.autoEbitdaTriggered ? ' (Auto ≥$1M)' : ''}`
      : 'SDE Mode';

  const pricingBandHtml = pricing
    ? `
    <section style="margin-top:16px;padding:12px 14px;border:1px solid #1B365D;border-radius:6px;background:#0A1628;color:#fff;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,255,255,0.14);padding-bottom:8px;margin-bottom:10px;">
        <div>
          <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;color:#2BB5B2;text-transform:uppercase;">Live Buyer / Seller Dynamic Pricing Band · ${escapeHtml(activeModeLabel)}</div>
          <div style="font-size:12px;color:#e2e8f0;margin-top:2px;">
            ${
              syncedLocation
                ? `CLEANBI™ ${escapeHtml(syncedLocation.grade)} (${syncedLocation.score}/100) · ${syncedLocation.renterDensityPercent}% Renters · ${syncedLocation.competitorsWithin1_5Miles === null ? 'Rivals not scanned' : `${syncedLocation.competitorsWithin1_5Miles} Rivals (1.5 mi)`}`
                : escapeHtml(pricing.pricingVerdictLabel)
            }
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:10px;color:#cbd5e1;">Live Adjusted Multiple</div>
          <div style="font-size:18px;font-weight:800;color:#C8A661;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
            ${
              pricing.activeValuationMode === 'ebitda'
                ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`
                : `${pricing.adjustedMultiple.toFixed(2)}x SDE`
            }
          </div>
          <div style="font-size:10px;color:#cbd5e1;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
            ${
              pricing.activeValuationMode === 'ebitda'
                ? `${pricing.adjustedMultiple.toFixed(2)}x SDE`
                : `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`
            }
          </div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:11px;color:#e2e8f0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-bottom:10px;">
        <span>Est. Annual SDE: <strong>${fmtUsd(annualSde)}</strong></span>
        <span>Manager Salary: <strong>−${fmtUsd(managerSalary)}/yr</strong></span>
        <span>Est. Annual EBITDA: <strong style="color:#C8A661;">${fmtUsd(annualEbitda)}</strong></span>
        ${
          isRealEstateBlended
            ? `<span style="color:#6ee7b7;"><strong>25-Yr SBA 7(a)/504 Blended RE Amort.</strong></span>`
            : ''
        }
      </div>
      <div class="grid3" style="margin-top:0;">
        <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:5px;padding:8px 10px;">
          <div style="font-size:10px;color:#cbd5e1;">Target Negotiation / Value-Add</div>
          <div style="font-size:16px;font-weight:800;color:#2BB5B2;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:2px;">${fmtUsd(pricing.targetNegotiationPrice)}</div>
        </div>
        <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:5px;padding:8px 10px;">
          <div style="font-size:10px;color:#cbd5e1;">${pricing.sbaBankable ? `Max SBA-Bankable Offer (${effectiveSbaYears}yr · 1.25x)` : 'Max Cash-Only Offer'}</div>
          <div style="font-size:16px;font-weight:800;color:#ffffff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:2px;">${fmtUsd(pricing.maxSbaBankableOffer)}</div>
        </div>
        <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:5px;padding:8px 10px;">
          <div style="font-size:10px;color:#cbd5e1;">Recommended Asking (Seller / BOV)</div>
          <div style="font-size:16px;font-weight:800;color:#C8A661;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:2px;">${fmtUsd(pricing.recommendedAskingPrice)}</div>
        </div>
      </div>
      ${
        levers
          ? `<div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.14);font-size:11px;color:#cbd5e1;">
              <strong>Active Deal Levers:</strong>
              CLEANBI™ ${escapeHtml(levers.cleanbiBand)}-Grade ·
              Equipment ${escapeHtml(EQUIPMENT_AGE_META[levers.equipmentAge].shortLabel)} ·
              Lease ${levers.valueAddChips.includes('real_estate_included') ? `Owner-Occupied RE (${fmtUsd(levers.realEstateValueEstimate)})` : escapeHtml(LEASE_TERM_META[levers.leaseTerm].shortLabel)} ·
              Books ${escapeHtml(BOOKS_VERIFICATION_META[levers.booksVerification].shortLabel)}
              ${
                levers.valueAddChips.length > 0
                  ? ` · Value-Add: ${levers.valueAddChips.map((id) => escapeHtml(VALUE_ADD_CHIPS_META[id].shortLabel)).join(', ')}`
                  : ''
              }
            </div>`
          : ''
      }
      ${
        pricing.assetFloorTriggered && pricing.assetFloorBanner
          ? `<div style="margin-top:8px;padding:6px 10px;border-radius:4px;background:rgba(200,166,97,0.22);border:1px solid rgba(200,166,97,0.6);font-size:11px;color:#fef3c7;"><strong>${escapeHtml(pricing.assetFloorBanner)}</strong></div>`
          : ''
      }
      ${
        pricing.guardrails.leaseHardStop.triggered
          ? `<div style="margin-top:8px;padding:6px 10px;border-radius:4px;background:rgba(220,38,38,0.24);border:1px solid rgba(248,113,113,0.6);font-size:11px;color:#fee2e2;"><strong>${escapeHtml(pricing.guardrails.leaseHardStop.badgeLabel)}:</strong> ${escapeHtml(pricing.guardrails.leaseHardStop.detail)}</div>`
          : pricing.sbaWarning
            ? `<div style="margin-top:8px;font-size:11px;color:#fde68a;"><strong>SBA Caution:</strong> ${escapeHtml(pricing.sbaWarning)}</div>`
            : ''
      }
    </section>
  `
    : '';

  const guardrailsAndEquipmentHtml = pricing
    ? `
    <section style="margin-top:18px;">
      <h2 style="font-size:13px;color:#1B365D;margin:0 0 8px;">Bank-Grade SBA Underwriting Guardrails &amp; True Cash to Close</h2>
      <table>
        <thead><tr><th>Guardrail / Requirement</th><th>Status</th><th class="num">Metric / Amount</th></tr></thead>
        <tbody>
          <tr>
            <td><strong>Rent-to-Revenue Ratio</strong></td>
            <td>${escapeHtml(pricing.guardrails.rentToRevenue.badgeLabel)} — ${escapeHtml(pricing.guardrails.rentToRevenue.detail)}</td>
            <td class="num"><strong>${pricing.guardrails.rentToRevenue.ratioPercent.toFixed(1)}%</strong></td>
          </tr>
          <tr>
            <td><strong>Utility / Water-Bill Reality Check (21% Norm)</strong></td>
            <td>${escapeHtml(pricing.guardrails.utilityReality.badgeLabel)} — Implied ${fmtUsd(pricing.guardrails.utilityReality.impliedMonthlyGross)}/mo</td>
            <td class="num"><strong>${pricing.guardrails.utilityReality.utilityToRevenuePercent.toFixed(1)}%</strong> (${fmtUsd(pricing.guardrails.utilityReality.monthlyUtilitiesTotal)}/mo)</td>
          </tr>
          <tr>
            <td><strong>SBA 10-Year Lease-Horizon Hard Stop</strong></td>
            <td>${escapeHtml(pricing.guardrails.leaseHardStop.badgeLabel)}</td>
            <td class="num"><strong>${pricing.guardrails.leaseHardStop.realEstateIncluded ? 'Owner-Occupied (25-Yr)' : `${pricing.guardrails.leaseHardStop.remainingLeaseYears} yrs`}</strong></td>
          </tr>
          <tr>
            <td><strong>True Cash to Close Breakdown</strong></td>
            <td>Down ${fmtUsd(pricing.guardrails.trueCashToClose.downPayment)} + SBA Fee (3.0% of ${pricing.guardrails.trueCashToClose.sbaGuaranteedSharePercent}% guar.) ${fmtUsd(pricing.guardrails.trueCashToClose.sbaGuaranteeFee)} + Closing ${fmtUsd(pricing.guardrails.trueCashToClose.estimatedClosingCosts)} + Working Capital ${fmtUsd(pricing.guardrails.trueCashToClose.initialWorkingCapital)}</td>
            <td class="num"><strong>${fmtUsd(pricing.guardrails.trueCashToClose.totalTrueCashToClose)}</strong></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section style="margin-top:16px;">
      <h2 style="font-size:13px;color:#1B365D;margin:0 0 8px;">Brand-Specific Equipment Depreciation &amp; Asset Floor (${escapeHtml(pricing.equipmentValuation.brand.label)})</h2>
      <table>
        <thead><tr><th>Fleet Summary</th><th>Valuation Basis (No Double-Counting Rule)</th><th class="num">Amount</th></tr></thead>
        <tbody>
          <tr>
            <td>Replacement Cost (${pricing.equipmentValuation.totalWashers}W / ${pricing.equipmentValuation.totalDryers}D)</td>
            <td>Avg Age ${pricing.equipmentValuation.averageAgeYears} yrs · Condition ${escapeHtml(pricing.equipmentValuation.condition)} (${pricing.equipmentValuation.conditionMultiplier.toFixed(2)}x) · Rem. Life ${pricing.equipmentValuation.remainingUsefulLifeYears} yrs</td>
            <td class="num">${fmtUsd(pricing.equipmentValuation.totalReplacementCost)}</td>
          </tr>
          <tr>
            <td>Depreciated Equipment FMV</td>
            <td>Piecewise declining balance (${Math.round(pricing.equipmentValuation.residualRatioBeforeCondition * 100)}% base residual · 12% salvage floor)</td>
            <td class="num"><strong>${fmtUsd(pricing.equipmentValuation.depreciatedEquipmentFmv)}</strong></td>
          </tr>
          <tr>
            <td>Asset / Infrastructure Floor</td>
            <td>${pricing.assetFloorTriggered ? 'ACTIVE TURNAROUND FLOOR (Cash-Flow Val below Asset Floor)' : `FMV + ${fmtUsd(pricing.equipmentValuation.infrastructureBuildoutValue)} buildout (Not stacked on profitable cash-flow multiple)`}</td>
            <td class="num"><strong>${fmtUsd(pricing.equipmentValuation.assetFloorValue)}</strong></td>
          </tr>
          <tr>
            <td>5-Year Retool CapEx Liability</td>
            <td>Est. Annual Maintenance ${fmtUsd(pricing.equipmentValuation.estimatedAnnualMaintenanceDollars)}/yr</td>
            <td class="num">${fmtUsd(pricing.equipmentValuation.fiveYearRetoolCapexLiability)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  `
    : '';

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
        <div style="font-size:20px;font-weight:800;color:#1B365D;margin-top:2px;">${activeDscr.toFixed(2)}x</div>
        <div style="font-size:11px;font-weight:600;color:#2BB3A3;">${escapeHtml(dscrLabel)}</div>
      </div>
      <div class="box">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Year-1 Net Cash Flow / CoC</div>
        <div style="font-size:20px;font-weight:800;color:#1B365D;margin-top:2px;">${fmtUsd(activeYr1Cf)}</div>
        <div style="font-size:11px;color:#475569;">${activeCoc.toFixed(1)}% Cash-on-Cash</div>
      </div>
      <div class="box">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Water-Bill Reality Check</div>
        <div style="font-size:14px;font-weight:800;color:#1B365D;margin-top:4px;">${escapeHtml(output.waterReality.verdictLabel)}</div>
        <div style="font-size:11px;color:#475569;">${
          output.waterReality.verdict === 'not_provided'
            ? 'No metered water bills entered for this store — implied turns &amp; revenue withheld.'
            : `Implied ${fmtUsd(output.waterReality.impliedMonthlyGrossRevenue)}/mo vs. ${fmtUsd(output.waterReality.sellerClaimedMonthlyGross)}/mo`
        }</div>
      </div>
    </div>

    ${pricingBandHtml}

    ${guardrailsAndEquipmentHtml}

    <section style="margin-top:18px;">
      <h2 style="font-size:13px;color:#1B365D;margin:0 0 8px;">Capital Stack &amp; Debt Service</h2>
      <table>
        <thead><tr><th>Tranche</th><th>Terms</th><th class="num">Principal / Cash</th><th class="num">Annual Debt Service</th></tr></thead>
        <tbody>
          <tr><td>Buyer Down Payment</td><td>${output.capitalStack.buyerDownPercent}% equity injection</td><td class="num">${fmtUsd(output.capitalStack.buyerDownPayment)}</td><td class="num">$0</td></tr>
          <tr><td>Seller Standby Note</td><td>${output.capitalStack.sellerNotePercent}% · ${input.sellerNoteRatePercent}% · ${input.sellerNoteTermYears} yrs · ${input.sellerStandbyMonths}-mo standby</td><td class="num">${fmtUsd(output.capitalStack.sellerNotePrincipal)}</td><td class="num">${fmtUsd(output.capitalStack.sellerNoteYear1DebtService)} (Yr 1)</td></tr>
          <tr><td>${isRealEstateBlended ? 'SBA 7(a) / 504 Blended Senior Loan' : 'SBA 7(a) Senior Loan'}</td><td>${output.capitalStack.sbaLoanPercent}% · ${input.sbaRatePercent}% · ${effectiveSbaYears} yrs${isRealEstateBlended ? ' (RE Amort.)' : ''}</td><td class="num">${fmtUsd(output.capitalStack.sbaLoanPrincipal)}</td><td class="num">${fmtUsd(output.capitalStack.sbaAnnualDebtService)}</td></tr>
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
      <div style="margin-top:4px;font-weight:600;color:#1B365D;">${escapeHtml(LEGAL_COPY.grandStageComplianceNotice)}</div>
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
  syncedLocation,
  levers,
  pricing,
}: UnderwritingSheetPdfModalProps) {
  const dialogRef = useFocusTrap<HTMLDivElement>(open, onClose);

  if (!open) return null;

  const title =
    syncedLocation?.address || input.propertyLabel?.trim() || 'Subject Laundromat Acquisition';
  const activeDscr = pricing ? pricing.effectiveDscr : output.activeDscr;
  const activeTier = pricing ? pricing.effectiveDscrTier : output.activeDscrTier;
  const activeYr1Cf = pricing ? pricing.effectiveYear1NetCashFlow : output.activeYear1NetCashFlow;
  const activeCoc = pricing ? pricing.effectiveCashOnCashPercent : output.activeCashOnCashPercent;
  const effectiveSbaYears = pricing?.effectiveSbaTermYears ?? output.effectiveSbaTermYears;
  const isRealEstateBlended =
    pricing?.realEstateAmortizationActive || effectiveSbaYears >= 25;
  const annualSde = pricing?.verifiedAnnualSde ?? output.annualSde;
  const managerSalary = pricing?.managerSalaryAnnual ?? output.managerSalaryAnnual;
  const annualEbitda = pricing?.verifiedAnnualEbitda ?? output.annualEbitda;

  const scenarios = [
    output.scenarios.asIs,
    output.scenarios.valueAdd,
    output.scenarios.sellerFinanced,
  ];

  function handleDownloadHtml() {
    const html = buildUnderwritingSheetHtml(input, output, syncedLocation, levers, pricing);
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
      ref={dialogRef}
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
                  activeTier === 'bankable'
                    ? 'text-emerald-700'
                    : activeTier === 'borderline'
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                {activeDscr.toFixed(2)}x
              </div>
              <div className="text-xs font-semibold text-[#1B365D] mt-0.5">
                {activeTier === 'bankable'
                  ? 'SBA 7(a) Bankable (1.25x+)'
                  : activeTier === 'borderline'
                    ? 'Borderline Coverage'
                    : 'Below Lender Floor'}
              </div>
            </div>

            <div className="p-4 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Year-1 Net Cash Flow</div>
              <div className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#1B365D]">
                {fmtUsd(activeYr1Cf)}
              </div>
              <div className="text-xs text-slate-600 font-mono tabular-nums mt-0.5">
                {activeCoc.toFixed(1)}% Cash-on-Cash · {fmtUsd(output.capitalStack.totalCashToClose)} Down
              </div>
            </div>

            <div className="p-4 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Water-Bill Reality Check</div>
              <div className="mt-1 text-sm font-bold text-[#1B365D]">
                {output.waterReality.verdictLabel}
              </div>
              <div className="text-xs text-slate-600 font-mono tabular-nums mt-1">
                {output.waterReality.verdict === 'not_provided'
                  ? 'No metered water bills entered — verification owed.'
                  : `Implied ${fmtUsd(output.waterReality.impliedMonthlyGrossRevenue)}/mo vs. Claimed ${fmtUsd(output.waterReality.sellerClaimedMonthlyGross)}/mo`}
              </div>
            </div>
          </div>

          {/* Synced Location & Live Buyer/Seller Pricing Band */}
          {pricing && (
            <div className="rounded-md bg-[#0A1628] text-white p-4 sm:p-5 space-y-3 border border-[#1E3354]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2.5">
                <div>
                  <div className="text-[11px] font-semibold text-[#2BB5B2] flex flex-wrap items-center gap-2">
                    <span>Live Buyer / Seller Dynamic Pricing Band</span>
                    <span className="text-white/30" aria-hidden="true">·</span>
                    <span className="text-[#C8A661]">
                      {pricing.activeValuationMode === 'ebitda'
                        ? `EBITDA Mode${pricing.autoEbitdaTriggered ? ' (Auto ≥$1M)' : ''}`
                        : 'SDE Mode'}
                    </span>
                    {isRealEstateBlended && (
                      <span className="text-emerald-300">
                        · 25-Yr SBA 7(a)/504 RE Amort.
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-200 mt-0.5 font-mono tabular-nums">
                    {syncedLocation
                      ? `CLEANBI™ ${syncedLocation.grade} (${syncedLocation.score}/100) · ${syncedLocation.renterDensityPercent}% Renters · ${syncedLocation.competitorsWithin1_5Miles === null ? 'Rivals not scanned' : `${syncedLocation.competitorsWithin1_5Miles} Rivals (1.5 mi)`}`
                      : pricing.pricingVerdictLabel}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-300">Live Adjusted Multiple</div>
                  <div className="font-mono text-xl font-extrabold tabular-nums text-[#C8A661]">
                    {pricing.activeValuationMode === 'ebitda'
                      ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`
                      : `${pricing.adjustedMultiple.toFixed(2)}x SDE`}
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                    {pricing.activeValuationMode === 'ebitda'
                      ? `${pricing.adjustedMultiple.toFixed(2)}x SDE`
                      : `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-200">
                <span>
                  Est. Annual SDE: <strong className="text-white">{fmtUsd(annualSde)}</strong>
                </span>
                <span>
                  Manager Salary: <strong className="text-slate-100">−{fmtUsd(managerSalary)}/yr</strong>
                </span>
                <span>
                  Est. Annual EBITDA:{' '}
                  <strong className="text-[#C8A661]">{fmtUsd(annualEbitda)}</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded bg-white/5 border border-white/10">
                  <div className="text-[11px] text-slate-300">Target Negotiation / Value-Add</div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#2BB5B2]">
                    {fmtUsd(pricing.targetNegotiationPrice)}
                  </div>
                </div>
                <div className="p-3 rounded bg-white/5 border border-white/10">
                  <div className="text-[11px] text-slate-300">
                    {pricing.sbaBankable
                      ? `Max SBA-Bankable Offer (${effectiveSbaYears}yr · 1.25x)`
                      : 'Max Cash-Only Offer'}
                  </div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-white">
                    {fmtUsd(pricing.maxSbaBankableOffer)}
                  </div>
                </div>
                <div className="p-3 rounded bg-white/5 border border-white/10">
                  <div className="text-[11px] text-slate-300">Recommended Asking (Seller / BOV)</div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#C8A661]">
                    {fmtUsd(pricing.recommendedAskingPrice)}
                  </div>
                </div>
              </div>

              {levers && (
                <div className="pt-2 border-t border-white/10 text-[11px] text-slate-300 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-semibold text-white">Active Deal Levers:</span>
                  <span>CLEANBI™ {levers.cleanbiBand}-Grade</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>Equipment {EQUIPMENT_AGE_META[levers.equipmentAge].shortLabel}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>
                    Lease{' '}
                    {levers.valueAddChips.includes('real_estate_included')
                      ? `Owner-Occupied RE (${fmtUsd(levers.realEstateValueEstimate)})`
                      : LEASE_TERM_META[levers.leaseTerm].shortLabel}
                  </span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>Books {BOOKS_VERIFICATION_META[levers.booksVerification].shortLabel}</span>
                  {levers.valueAddChips.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-white/30">·</span>
                      <span className="text-[#C8A661]">
                        Value-Add:{' '}
                        {levers.valueAddChips
                          .map((id) => VALUE_ADD_CHIPS_META[id].shortLabel)
                          .join(', ')}
                      </span>
                    </>
                  )}
                </div>
              )}

              {pricing.assetFloorTriggered && pricing.assetFloorBanner && (
                <div className="text-[11px] font-semibold text-amber-100 bg-[#C8A661]/25 border border-[#C8A661]/60 rounded px-3 py-1.5">
                  {pricing.assetFloorBanner}
                </div>
              )}

              {pricing.guardrails.leaseHardStop.triggered ? (
                <div className="text-[11px] text-red-100 bg-red-600/25 border border-red-400/50 rounded px-3 py-1.5">
                  <strong>{pricing.guardrails.leaseHardStop.badgeLabel}:</strong>{' '}
                  {pricing.guardrails.leaseHardStop.detail}
                </div>
              ) : (
                pricing.sbaWarning && (
                  <div className="text-[11px] text-amber-200 bg-amber-500/15 border border-amber-400/35 rounded px-3 py-1.5">
                    <strong>SBA Caution:</strong> {pricing.sbaWarning}
                  </div>
                )
              )}
            </div>
          )}

          {/* Bank-Grade SBA Underwriting Guardrails & Brand Equipment Asset Floor */}
          {pricing && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3 py-2 bg-[#F4F7FA] border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-[#1B365D]">
                  SBA Guardrails &amp; True Cash to Close
                </div>
                <dl className="divide-y divide-slate-200 text-xs">
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">Rent-to-Revenue</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#0A1628]">
                      {pricing.guardrails.rentToRevenue.ratioPercent.toFixed(1)}% ·{' '}
                      {pricing.guardrails.rentToRevenue.badgeLabel}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">Utility Reality (21% Norm)</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#0A1628]">
                      {pricing.guardrails.utilityReality.utilityToRevenuePercent.toFixed(1)}% ·{' '}
                      {pricing.guardrails.utilityReality.badgeLabel}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">SBA 10-Yr Lease Check</dt>
                    <dd
                      className={`font-semibold ${
                        pricing.guardrails.leaseHardStop.triggered
                          ? 'text-red-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {pricing.guardrails.leaseHardStop.badgeLabel}
                    </dd>
                  </div>
                  <div className="px-3 py-2 space-y-1 bg-slate-50/70">
                    <div className="flex items-center justify-between font-bold text-[#1B365D]">
                      <span>True Cash to Close</span>
                      <span className="font-mono tabular-nums">
                        {fmtUsd(pricing.guardrails.trueCashToClose.totalTrueCashToClose)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                      Down {fmtUsd(pricing.guardrails.trueCashToClose.downPayment)} + SBA Fee{' '}
                      {fmtUsd(pricing.guardrails.trueCashToClose.sbaGuaranteeFee)} + Closing{' '}
                      {fmtUsd(pricing.guardrails.trueCashToClose.estimatedClosingCosts)} + WC{' '}
                      {fmtUsd(pricing.guardrails.trueCashToClose.initialWorkingCapital)}
                    </div>
                  </div>
                </dl>
              </div>

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3 py-2 bg-[#F4F7FA] border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-[#1B365D]">
                  Equipment FMV &amp; Asset Floor ({pricing.equipmentValuation.brand.label})
                </div>
                <dl className="divide-y divide-slate-200 text-xs">
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">
                      Replacement Cost ({pricing.equipmentValuation.totalWashers}W /{' '}
                      {pricing.equipmentValuation.totalDryers}D)
                    </dt>
                    <dd className="font-mono font-semibold tabular-nums text-[#0A1628]">
                      {fmtUsd(pricing.equipmentValuation.totalReplacementCost)}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">
                      Depreciated FMV ({pricing.equipmentValuation.averageAgeYears} yrs ·{' '}
                      {pricing.equipmentValuation.condition})
                    </dt>
                    <dd className="font-mono font-bold tabular-nums text-[#1B365D]">
                      {fmtUsd(pricing.equipmentValuation.depreciatedEquipmentFmv)}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">Asset / Infrastructure Floor</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#1B365D]">
                      {fmtUsd(pricing.equipmentValuation.assetFloorValue)}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2 bg-slate-50/70">
                    <dt className="text-slate-600">5-Yr Retool CapEx Liability</dt>
                    <dd className="font-mono font-bold tabular-nums text-amber-800">
                      {fmtUsd(pricing.equipmentValuation.fiveYearRetoolCapexLiability)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}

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
                    <td className="py-2 px-3 font-medium">
                      {isRealEstateBlended
                        ? 'SBA 7(a) / 504 Blended Senior Debt'
                        : 'SBA 7(a) Senior Debt'}
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      {output.capitalStack.sbaLoanPercent}% auto-remainder · {input.sbaRatePercent}% ·{' '}
                      {effectiveSbaYears} yrs{isRealEstateBlended ? ' (RE Amort.)' : ''}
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
            <p className="font-semibold text-[#1B365D]">{LEGAL_COPY.grandStageComplianceNotice}</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
