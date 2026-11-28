import { Download, Printer, X } from 'lucide-react';
import {
  BRAND_NAME,
  LEGAL_COPY,
  LOGO_ASSETS,
  SCORE_NAME,
} from '../config/brand-constants';
import {
  CRM_SYNC_LABELS,
  type CrmSyncStatus,
} from '../engines/broker-underwriting';
import type {
  DossierReconResponse,
  LiveCallBusinessInputs,
  LiveDossierUnderwriting,
  StrategistMode,
  StrategistOutput,
} from '../types/deal-dossier';
import type { LeaseRedFlagResult } from '../engines/lease-scorer';

interface DossierPdfPreviewModalProps {
  open: boolean;
  onClose: () => void;
  recon: DossierReconResponse;
  inputs: LiveCallBusinessInputs;
  underwriting: LiveDossierUnderwriting;
  leaseScore?: LeaseRedFlagResult;
  strategy: StrategistOutput | null;
  activeMode: StrategistMode;
  crmSyncStatus: CrmSyncStatus;
  gseDealId: string;
  notes: string;
}

const MODE_TITLES: Record<StrategistMode, string> = {
  buyer: 'Buyer Acquisition Strategy',
  seller: 'Seller / Listing BOV Positioning',
  exit_strategy: '6–18 Month Pre-Sale Exit Roadmap',
  consulting: 'Operator Consulting & Retool Playbook',
};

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

function buildStandaloneHtmlDossier(
  props: Omit<DossierPdfPreviewModalProps, 'open' | 'onClose'>
): string {
  const {
    recon,
    inputs,
    underwriting,
    leaseScore,
    strategy,
    activeMode,
    crmSyncStatus,
    gseDealId,
    notes,
  } = props;

  const mapImg =
    recon.staticMapDataUrl ||
    recon.aerialView.data?.satelliteImageDataUrl ||
    recon.streetView.data?.imageDataUrl ||
    '';

  const safeMapImgTag =
    mapImg && mapImg.startsWith('data:image/')
      ? `<img src="${mapImg}" alt="Location Map" style="width:100%;max-height:240px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1;" />`
      : '';

  const strategyBlock = strategy
    ? `
      <section style="margin-top:24px;border:1px solid #cbd5e1;border-radius:8px;padding:18px;background:#f8fafc;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#2BB5B2;">
          ${escapeHtml(MODE_TITLES[strategy.mode])}
        </div>
        <h2 style="margin:6px 0 8px;font-size:17px;color:#0A1628;">${escapeHtml(strategy.headlineVerdict)}</h2>
        <p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:#334155;">${escapeHtml(strategy.executiveSummary)}</p>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px;">
          ${strategy.keyMetrics
            .map(
              (m) => `
            <div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:10px;">
              <div style="font-size:10px;color:#64748b;text-transform:uppercase;">${escapeHtml(m.label)}</div>
              <div style="font-size:15px;font-weight:700;color:#0A1628;margin-top:2px;">${escapeHtml(m.value)}</div>
              <div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(m.note)}</div>
            </div>
          `
            )
            .join('')}
        </div>
        <h3 style="margin:12px 0 6px;font-size:13px;color:#0A1628;">Action Roadmap</h3>
        <ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.55;color:#334155;">
          ${strategy.actionPlan
            .map(
              (step) =>
                `<li><strong>${escapeHtml(step.title)}</strong> (${escapeHtml(step.impact)} · ${escapeHtml(step.timeline)}) — ${escapeHtml(step.detail)}</li>`
            )
            .join('')}
        </ul>
      </section>
    `
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(BRAND_NAME)} Deal Dossier — ${escapeHtml(recon.formattedAddress)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0A1628; margin: 0; padding: 32px; background: #fff; }
    .container { max-width: 820px; margin: 0 auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f8fafc; color: #475569; font-weight: 600; }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  </style>
</head>
<body>
  <div class="container">
    <header style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0A1628;padding-bottom:14px;">
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:0.04em;color:#0A1628;">WASHBIZHUB</div>
        <div style="font-size:11px;font-weight:600;letter-spacing:0.12em;color:#2BB5B2;">STRATEGY · FUNDING · GROWTH</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div style="font-weight:700;color:#0A1628;">CONFIDENTIAL DEAL DOSSIER</div>
        <div>${escapeHtml(new Date().toLocaleDateString())} · ${escapeHtml(CRM_SYNC_LABELS[crmSyncStatus])}${gseDealId ? ` (${escapeHtml(gseDealId)})` : ''}</div>
      </div>
    </header>

    <section style="margin-top:18px;">
      <h1 style="margin:0;font-size:20px;color:#0A1628;">${escapeHtml(recon.formattedAddress)}</h1>
      <p style="margin:4px 0 12px;font-size:12px;color:#475569;">
        ${escapeHtml(SCORE_NAME)}™ Grade: <strong>${escapeHtml(recon.cleanbi.gradeResult.grade)} (${recon.cleanbi.gradeResult.score}/100)</strong>
        · Active Mode: <strong>${escapeHtml(MODE_TITLES[activeMode])}</strong>
      </p>
      ${safeMapImgTag}
    </section>

    <section style="margin-top:20px;">
      <h2 style="font-size:14px;margin:0 0 8px;color:#0A1628;">Verified Location Metrics</h2>
      <table>
        <thead>
          <tr><th>Data Source</th><th>Metric</th><th class="num">Value</th></tr>
        </thead>
        <tbody>
          <tr><td>Google Places (New)</td><td>Operating Laundromats (1 / 3 / 5 mi)</td><td class="num">${
            recon.cleanbi.radiusCounts
              ? `${recon.cleanbi.radiusCounts.within1Mile} / ${recon.cleanbi.radiusCounts.within3Miles} / ${recon.cleanbi.radiusCounts.within5Miles}`
              : 'Not configured'
          }</td></tr>
          <tr><td>Google Solar API</td><td>Roof Footprint &amp; Annual Solar Offset</td><td class="num">${
            recon.solar.data
              ? `${recon.solar.data.roofAreaSqFt.toLocaleString()} sq ft · ${fmtUsd(recon.solar.data.estimatedAnnualUtilityOffsetUsd)}/yr`
              : escapeHtml(recon.solar.status)
          }</td></tr>
          <tr><td>U.S. Census ACS</td><td>Renter Density &amp; Median HH Income</td><td class="num">${
            recon.census.data
              ? `${recon.census.data.renterOccupiedPercent}% renters · ${fmtUsd(recon.census.data.medianHouseholdIncome)}`
              : escapeHtml(recon.census.status)
          }</td></tr>
          <tr><td>HUD SAFMR</td><td>2-Bedroom Fair Market Rent</td><td class="num">${
            recon.hudSafmr.data ? `${fmtUsd(recon.hudSafmr.data.twoBr)}/mo` : escapeHtml(recon.hudSafmr.status)
          }</td></tr>
          <tr><td>Walk Score &amp; NREL</td><td>Walk Score · Commercial Electric Rate</td><td class="num">${
            recon.walkScore.data?.walkScore ?? 'N/A'
          } · ${
            recon.utilityRates.data?.commercialElectricCentsKwh !== null &&
            recon.utilityRates.data?.commercialElectricCentsKwh !== undefined
              ? `${recon.utilityRates.data.commercialElectricCentsKwh}¢/kWh`
              : 'N/A'
          }</td></tr>
        </tbody>
      </table>
    </section>

    <section style="margin-top:20px;">
      <h2 style="font-size:14px;margin:0 0 8px;color:#0A1628;">Live Call Financial Underwriting</h2>
      <table>
        <thead>
          <tr><th>Underwriting Line Item</th><th>Status / Notes</th><th class="num">Amount / Ratio</th></tr>
        </thead>
        <tbody>
          <tr><td>Asking Price</td><td>${inputs.realEstateIncluded ? 'Real Estate Included' : `Leased (${underwriting.totalLeaseHorizonYears} yrs incl. options)`}</td><td class="num">${fmtUsd(inputs.askingPrice)} (${underwriting.askingMultiple.toFixed(2)}x SDE)</td></tr>
          <tr><td>Seller Claimed Annual Gross</td><td>Includes ${fmtUsd(inputs.wdfMonthlyRevenue)}/mo WDF</td><td class="num">${fmtUsd(underwriting.claimedAnnualGross)}</td></tr>
          <tr><td>Water-Bill Implied Annual Gross</td><td>${escapeHtml(underwriting.waterAuditVerdict.replace('_', ' '))} (${underwriting.revenueDiscrepancyPercent >= 0 ? '+' : ''}${underwriting.revenueDiscrepancyPercent}%)</td><td class="num">${fmtUsd(underwriting.waterImpliedAnnualGross)}</td></tr>
          <tr><td>Rent-to-Revenue Ratio</td><td>${inputs.realEstateIncluded ? 'Owner-Occupied' : `${fmtUsd(inputs.monthlyBaseAndNnnRent)}/mo Base + NNN`}</td><td class="num">${underwriting.rentToRevenuePercent}%</td></tr>
          <tr><td>Annual Utilities</td><td>${underwriting.utilityToRevenuePercent}% of gross</td><td class="num">${fmtUsd(underwriting.annualUtilities)}</td></tr>
          <tr><td>Verified Annual SDE</td><td>${underwriting.sdeMarginPercent}% SDE margin</td><td class="num"><strong>${fmtUsd(underwriting.verifiedAnnualSde)}</strong></td></tr>
          <tr><td>SBA 7(a) DSCR</td><td>${escapeHtml(underwriting.dscrVerdict.toUpperCase())} · Year-1 Net ${fmtUsd(underwriting.year1NetCashFlow)}</td><td class="num"><strong>${underwriting.sba7aDscr.toFixed(2)}x</strong></td></tr>
          <tr><td>CapEx Retool Risk</td><td>${inputs.washerCount}W / ${inputs.dryerCount}D · Avg ${inputs.avgEquipmentAgeYears} yrs</td><td class="num">${escapeHtml(underwriting.capexRetoolRisk.toUpperCase())} (${fmtUsd(underwriting.estimatedRetoolCost)})</td></tr>
        </tbody>
      </table>
    </section>

    ${
      leaseScore
        ? `
      <section style="margin-top:20px;">
        <h2 style="font-size:14px;margin:0 0 8px;color:#0A1628;">Lease Red-Flag Bankability Audit — ${leaseScore.score}/100 (${escapeHtml(leaseScore.verdict)})</h2>
        <table>
          <thead>
            <tr><th>Lease Clause</th><th>Reading</th><th>Negotiation Prompt</th><th class="num">Score</th></tr>
          </thead>
          <tbody>
            ${leaseScore.checks
              .map(
                (chk) => `<tr>
              <td><strong>${escapeHtml(chk.label)}</strong></td>
              <td>${escapeHtml(chk.reading)}</td>
              <td>${escapeHtml(chk.negotiationPrompt)}</td>
              <td class="num">${chk.points}/${chk.maxPoints}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>
    `
        : ''
    }

    ${strategyBlock}

    ${
      notes.trim()
        ? `<section style="margin-top:18px;border-top:1px solid #e2e8f0;padding-top:12px;font-size:12px;color:#334155;"><strong>Broker Call Notes:</strong> ${escapeHtml(notes)}</section>`
        : ''
    }

    <footer style="margin-top:26px;border-top:1px solid #cbd5e1;padding-top:10px;font-size:10px;color:#64748b;">
      <div>${escapeHtml(LEGAL_COPY.trademarkFooter)}</div>
      <div style="margin-top:3px;">${escapeHtml(LEGAL_COPY.notFinancialAdvice)}</div>
    </footer>
  </div>
</body>
</html>`;
}

export default function DossierPdfPreviewModal(props: DossierPdfPreviewModalProps) {
  const {
    open,
    onClose,
    recon,
    inputs,
    underwriting,
    leaseScore,
    strategy,
    activeMode,
    crmSyncStatus,
    gseDealId,
    notes,
  } = props;

  if (!open) return null;

  const mapPreview =
    recon.staticMapDataUrl ||
    recon.aerialView.data?.satelliteImageDataUrl ||
    recon.streetView.data?.imageDataUrl;

  function handleDownloadHtml() {
    const html = buildStandaloneHtmlDossier({
      recon,
      inputs,
      underwriting,
      leaseScore,
      strategy,
      activeMode,
      crmSyncStatus,
      gseDealId,
      notes,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = recon.formattedAddress
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 48);
    a.href = url;
    a.download = `washbizhub-dossier-${slug || 'property'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-dossier-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center dossier-print-overlay"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full shadow-2xl overflow-hidden my-auto dossier-print-sheet">
        {/* Modal Toolbar (Hidden when printing) */}
        <div className="px-5 py-3.5 bg-[#0A1628] text-white flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 id="pdf-dossier-modal-title" className="text-sm font-bold">
              Branded Executive PDF Dossier
            </h2>
            <p className="text-[11px] text-slate-300">
              Print / Save as PDF directly or download a self-contained branded dossier file for client email delivery.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="min-h-[34px] px-3 py-1.5 rounded-md border border-white/25 hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download File</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF preview"
              className="p-1.5 rounded hover:bg-white/10 text-white/80 hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Printable Branded Dossier Body */}
        <div className="p-6 sm:p-8 space-y-6 bg-white text-[#0A1628]">
          {/* Letterhead */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A1628] pb-4">
            <div className="h-12 w-52 overflow-hidden flex items-center">
              <img
                src={LOGO_ASSETS.horizontal}
                alt="WashBizHub — Strategy, Funding, Growth"
                className="w-full h-full object-contain object-left scale-125 origin-left"
              />
            </div>
            <div className="text-right text-xs text-slate-600">
              <div className="font-bold uppercase tracking-wider text-[#0A1628]">
                Confidential Broker Deal Dossier
              </div>
              <div className="mt-0.5 font-mono">
                {new Date().toLocaleDateString()} · {CRM_SYNC_LABELS[crmSyncStatus]}
                {gseDealId ? ` (${gseDealId})` : ''}
              </div>
            </div>
          </div>

          {/* Property Banner & Static Map */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            <div className="md:col-span-7 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#2BB5B2]">
                Subject Laundromat Reconnaissance
              </div>
              <h3 className="text-xl font-bold text-[#0A1628] leading-snug">
                {recon.formattedAddress}
              </h3>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                <span>
                  {SCORE_NAME}™ Grade:{' '}
                  <strong className="font-mono text-[#0A1628]">
                    {recon.cleanbi.gradeResult.grade} ({recon.cleanbi.gradeResult.score}/100)
                  </strong>
                </span>
                {recon.cleanbi.radiusCounts && (
                  <span className="font-mono text-slate-700">
                    Rivals: {recon.cleanbi.radiusCounts.within1Mile} (1mi) ·{' '}
                    {recon.cleanbi.radiusCounts.within3Miles} (3mi) ·{' '}
                    {recon.cleanbi.radiusCounts.within5Miles} (5mi)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                {recon.cleanbi.gradeResult.marketSignal}
              </p>
            </div>
            <div className="md:col-span-5">
              {mapPreview ? (
                <img
                  src={mapPreview}
                  alt={`Static map of ${recon.formattedAddress}`}
                  className="w-full h-40 object-cover rounded-md border border-slate-200"
                />
              ) : (
                <div className="w-full h-40 rounded-md border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-xs text-slate-500 text-center p-4">
                  Static map image unavailable (configure MAPS_STATIC_API_KEY or GOOGLE_MAPS_API_KEY).
                </div>
              )}
            </div>
          </div>

          {/* Verified Location Metrics Grid */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Verified Location &amp; Market Metrics
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Solar Roof Footprint</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.solar.data
                    ? `${recon.solar.data.roofAreaSqFt.toLocaleString()} sq ft`
                    : recon.solar.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.solar.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Est. {fmtUsd(recon.solar.data.estimatedAnnualUtilityOffsetUsd)}/yr solar offset
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Census Renter Share</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.census.data
                    ? `${recon.census.data.renterOccupiedPercent}%`
                    : recon.census.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.census.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Median HH {fmtUsd(recon.census.data.medianHouseholdIncome)}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">HUD SAFMR (2BR)</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.hudSafmr.data
                    ? `${fmtUsd(recon.hudSafmr.data.twoBr)}/mo`
                    : recon.hudSafmr.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.hudSafmr.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                    {recon.hudSafmr.data.areaName}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Walk / Transit Score</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.walkScore.data
                    ? `${recon.walkScore.data.walkScore ?? '—'} / ${recon.walkScore.data.transitScore ?? '—'}`
                    : recon.walkScore.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.walkScore.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {recon.walkScore.data.walkDescription}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Commercial Electric Rate</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.utilityRates.data?.commercialElectricCentsKwh !== null &&
                  recon.utilityRates.data?.commercialElectricCentsKwh !== undefined
                    ? `${recon.utilityRates.data.commercialElectricCentsKwh}¢/kWh`
                    : recon.utilityRates.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.utilityRates.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                    {recon.utilityRates.data.utilityName}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Parcel / NNN Comps</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.attomParcel.data?.buildingSqFt
                    ? `${recon.attomParcel.data.buildingSqFt.toLocaleString()} sq ft`
                    : recon.perplexityResearch.data?.retailNnnRentRange
                      ? recon.perplexityResearch.data.retailNnnRentRange
                      : 'Optional / On-Demand'}
                </div>
                {recon.attomParcel.data?.assessedTotalValue && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Assessed {fmtUsd(recon.attomParcel.data.assessedTotalValue)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Financial Underwriting Table */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Live Financial Underwriting Audit
            </h4>
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 px-3">Metric</th>
                    <th className="py-2.5 px-3">Audit Context</th>
                    <th className="py-2.5 px-3 text-right">Underwritten Figure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2 px-3 font-medium">Asking Price</td>
                    <td className="py-2 px-3 text-slate-600">
                      {inputs.realEstateIncluded
                        ? 'Real Estate Included (25-yr amort.)'
                        : `Leased (${underwriting.totalLeaseHorizonYears} yrs incl. options)`}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                      {fmtUsd(inputs.askingPrice)} ({underwriting.askingMultiple.toFixed(2)}x SDE)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">Claimed vs. Water-Implied Gross</td>
                    <td className="py-2 px-3 text-slate-600">
                      Verdict: {underwriting.waterAuditVerdict.replace('_', ' ')} (
                      {underwriting.revenueDiscrepancyPercent >= 0 ? '+' : ''}
                      {underwriting.revenueDiscrepancyPercent}%)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {fmtUsd(underwriting.claimedAnnualGross)} / {fmtUsd(underwriting.waterImpliedAnnualGross)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">Rent-to-Revenue &amp; Utilities</td>
                    <td className="py-2 px-3 text-slate-600">
                      Utilities: {fmtUsd(underwriting.annualUtilities)}/yr ({underwriting.utilityToRevenuePercent}%)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {underwriting.rentToRevenuePercent}% Rent
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">Verified Annual SDE</td>
                    <td className="py-2 px-3 text-slate-600">
                      {underwriting.sdeMarginPercent}% SDE Margin (conservative basis)
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-[#0A1628] tabular-nums">
                      {fmtUsd(underwriting.verifiedAnnualSde)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">SBA 7(a) DSCR &amp; Year-1 Cash Flow</td>
                    <td className="py-2 px-3 text-slate-600">
                      {underwriting.dscrVerdict.toUpperCase()} · Debt Service {fmtUsd(underwriting.annualDebtService)}/yr
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-[#0A1628] tabular-nums">
                      {underwriting.sba7aDscr.toFixed(2)}x ({fmtUsd(underwriting.year1NetCashFlow)}/yr)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">CapEx Retool Risk</td>
                    <td className="py-2 px-3 text-slate-600">
                      {inputs.washerCount} Washers / {inputs.dryerCount} Dryers · Avg {inputs.avgEquipmentAgeYears} yrs
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold uppercase tabular-nums">
                      {underwriting.capexRetoolRisk} ({fmtUsd(underwriting.estimatedRetoolCost)})
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Lease Red-Flag Bankability Audit */}
          {leaseScore && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Lease Red-Flag Bankability Audit
                </h4>
                <span className="text-xs font-mono font-bold text-[#1B365D]">
                  {leaseScore.score}/100 · {leaseScore.verdict}
                </span>
              </div>
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="py-2 px-3">Clause</th>
                      <th className="py-2 px-3">Reading &amp; Negotiation Prompt</th>
                      <th className="py-2 px-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {leaseScore.checks.map((chk) => (
                      <tr key={chk.id}>
                        <td className="py-2 px-3 font-medium text-[#0A1628] align-top whitespace-nowrap">
                          {chk.label}
                        </td>
                        <td className="py-2 px-3 text-slate-600 align-top">
                          <div className="font-semibold text-slate-800">{chk.reading}</div>
                          <div className="text-[11px] text-slate-600 mt-0.5">{chk.negotiationPrompt}</div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums align-top whitespace-nowrap">
                          {chk.points}/{chk.maxPoints}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Active 4-Mode Strategy Playbook */}
          {strategy && (
            <div className="border border-slate-200 rounded-lg p-5 bg-[#F8FAFC] space-y-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2BB5B2]">
                  {MODE_TITLES[strategy.mode]}
                </div>
                <h4 className="text-base font-bold text-[#0A1628] mt-1">
                  {strategy.headlineVerdict}
                </h4>
                <p className="text-xs text-slate-700 leading-relaxed mt-1.5">
                  {strategy.executiveSummary}
                </p>
              </div>

              {strategy.keyMetrics.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {strategy.keyMetrics.map((m) => (
                    <div
                      key={m.label}
                      className="bg-white border border-slate-200 rounded-md p-3"
                    >
                      <div className="text-[11px] text-slate-500">{m.label}</div>
                      <div className="text-sm font-bold font-mono text-[#0A1628] mt-0.5">
                        {m.value}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{m.note}</div>
                    </div>
                  ))}
                </div>
              )}

              {strategy.actionPlan.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#0A1628]">Execution Playbook</div>
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {strategy.actionPlan.map((step) => (
                      <li key={step.title}>
                        <strong className="text-[#0A1628]">{step.title}</strong> ({step.impact} ·{' '}
                        {step.timeline}): {step.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {strategy.retoolRecommendation && (
                <div className="border-t border-slate-200 pt-3 text-xs">
                  <strong className="text-[#0A1628]">
                    Dexter Equipment Retool Recommendation ({strategy.retoolRecommendation.estimatedBudgetRange}):
                  </strong>{' '}
                  {strategy.retoolRecommendation.dexterMixSummary}
                </div>
              )}
            </div>
          )}

          {notes.trim() && (
            <div className="text-xs text-slate-700 border-t border-slate-200 pt-3">
              <strong className="text-[#0A1628]">Broker Call Notes:</strong> {notes}
            </div>
          )}

          {/* Legal & Trademark Footer */}
          <footer className="border-t border-slate-200 pt-4 text-[11px] text-slate-500 space-y-1">
            <p>{LEGAL_COPY.trademarkFooter}</p>
            <p>{LEGAL_COPY.notFinancialAdvice}</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
