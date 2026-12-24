import { Download, Printer, ShieldCheck, X } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';
import {
  ADMIN_ALERT_EMAIL,
  BRAND_NAME,
  LEGAL_COPY,
  LOGO_ASSETS,
} from '../config/brand-constants';
import {
  SELLER_TIMELINE_LABELS,
  type BrokerDeal,
  type StoreArchetype,
} from '../engines/broker-underwriting';

interface BlindTeaserPdfModalProps {
  deal: BrokerDeal | null;
  onClose: () => void;
}

const ARCHETYPE_DISPLAY: Record<StoreArchetype, string> = {
  zombie_mat: 'Value-Add / Turnaround Opportunity',
  modernized_high_spin: 'Modernized High-Spin Operation',
  real_estate_included: 'Business + Commercial Real Estate Included',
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

function getBlindMarketLabel(deal: BrokerDeal): string {
  const city = deal.city.trim();
  const state = deal.state.trim().toUpperCase();
  if (city && state && state !== 'US') return `${city} Metro, ${state}`;
  if (state && state !== 'US') return `${state} Market`;
  return 'Confidential U.S. Market';
}

function getBlindReferenceCode(deal: BrokerDeal): string {
  if (deal.gseDealId?.trim()) return deal.gseDealId.trim();
  const shortId = deal.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
  return `WBH-${deal.state.trim().toUpperCase() || 'US'}-${shortId || 'NDA'}`;
}

function buildBlindHighlights(deal: BrokerDeal): string[] {
  const items: string[] = [];
  const washers = deal.washerCount ?? Math.round(deal.machineCount * 0.55);
  const dryers = deal.dryerCount ?? Math.max(0, deal.machineCount - washers);

  if (deal.realEstateIncluded || deal.archetype === 'real_estate_included') {
    items.push('Commercial real estate included — supports 25-year SBA 504/7(a) amortization and eliminates lease expiration risk.');
  } else if (deal.leaseYearsRemaining >= 10) {
    items.push(`${deal.leaseYearsRemaining}-year remaining lease horizon aligns with standard SBA 7(a) 10-year financing guidelines.`);
  } else if (deal.leaseYearsRemaining > 0) {
    items.push(`${deal.leaseYearsRemaining} years remaining on lease — landlord extension rider recommended during LOI due diligence.`);
  }

  if (deal.machineCount > 0) {
    items.push(
      `Established equipment floor with ${deal.machineCount} total machines (${washers} washers / ${dryers} dryers)${
        deal.avgEquipmentAgeYears ? ` averaging ${deal.avgEquipmentAgeYears} years old` : ''
      }.`
    );
  }

  if (deal.annualGross > 0 && deal.monthlyRent > 0 && !deal.realEstateIncluded) {
    const rentPct = Number((((deal.monthlyRent * 12) / deal.annualGross) * 100).toFixed(1));
    items.push(`Base + NNN rent at ${fmtUsd(deal.monthlyRent)}/mo (${rentPct}% of reported gross revenue).`);
  }

  if (deal.cleanbiScore > 0) {
    items.push(`CLEANBI™ Location Score: ${deal.cleanbiScore}/100 market fundamentals.`);
  }

  if (deal.sellingTimeline) {
    items.push(`Seller target timeline: ${SELLER_TIMELINE_LABELS[deal.sellingTimeline]}.`);
  }

  if (items.length === 0) {
    items.push('Confidential off-market laundromat acquisition opportunity. Full financial package released upon signed NDA and Proof of Funds.');
  }
  return items;
}

function buildStandaloneBlindTeaserHtml(deal: BrokerDeal): string {
  const marketLabel = getBlindMarketLabel(deal);
  const refCode = getBlindReferenceCode(deal);
  const askingLabel =
    deal.needValuation || deal.askingPrice <= 0
      ? 'Confidential / BOV Pending'
      : fmtUsd(deal.askingPrice);
  const multiple =
    deal.askingPrice > 0 && deal.annualSde > 0
      ? `${(deal.askingPrice / deal.annualSde).toFixed(2)}x SDE`
      : 'Upon NDA';
  const washers = deal.washerCount ?? Math.round(deal.machineCount * 0.55);
  const dryers = deal.dryerCount ?? Math.max(0, deal.machineCount - washers);
  const highlights = buildBlindHighlights(deal);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Confidential Blind Teaser — ${escapeHtml(marketLabel)} (${escapeHtml(refCode)})</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0A1628; margin: 0; padding: 32px; background: #fff; }
    .page { max-width: 780px; margin: 0 auto; }
    .grid4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 18px 0; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; background: #f4f7fa; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f4f7fa; color: #1B365D; font-weight: 700; width: 38%; }
    .num { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; }
  </style>
</head>
<body>
  <div class="page">
    <header style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1B365D;padding-bottom:14px;">
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:0.04em;color:#1B365D;">WASHBIZHUB</div>
        <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;color:#2BB3A3;">CONFIDENTIAL BLIND ACQUISITION TEASER</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div style="font-weight:700;color:#1B365D;">Ref: ${escapeHtml(refCode)}</div>
        <div>NDA &amp; Proof of Funds Required</div>
      </div>
    </header>

    <section style="margin-top:20px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#2BB3A3;">
        ${escapeHtml(ARCHETYPE_DISPLAY[deal.archetype])}
      </div>
      <h1 style="margin:6px 0 4px;font-size:24px;color:#1B365D;">${escapeHtml(marketLabel)} Laundromat Opportunity</h1>
      <p style="margin:0;font-size:12px;color:#475569;">
        Strictly confidential blind profile. Exact street address, store name, and 24-month utility/tax records are released exclusively to NDA-executed, Proof-of-Funds verified buyers.
      </p>
    </section>

    <div class="grid4">
      <div class="kpi">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Asking Price</div>
        <div class="num" style="font-size:16px;color:#1B365D;margin-top:4px;">${escapeHtml(askingLabel)}</div>
        <div style="font-size:10px;color:#64748b;margin-top:2px;">${escapeHtml(multiple)}</div>
      </div>
      <div class="kpi">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Annual Gross</div>
        <div class="num" style="font-size:16px;color:#1B365D;margin-top:4px;">${deal.annualGross > 0 ? fmtUsd(deal.annualGross) : 'Upon NDA'}</div>
        <div style="font-size:10px;color:#64748b;margin-top:2px;">Reported top-line</div>
      </div>
      <div class="kpi">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Est. Annual SDE</div>
        <div class="num" style="font-size:16px;color:#059669;margin-top:4px;">${deal.annualSde > 0 ? fmtUsd(deal.annualSde) : 'Upon NDA'}</div>
        <div style="font-size:10px;color:#64748b;margin-top:2px;">Owner cash flow</div>
      </div>
      <div class="kpi">
        <div style="font-size:10px;color:#64748b;text-transform:uppercase;">Lease / Real Estate</div>
        <div class="num" style="font-size:16px;color:#1B365D;margin-top:4px;">${deal.realEstateIncluded || deal.archetype === 'real_estate_included' ? 'RE Included' : `${deal.leaseYearsRemaining} Yrs Left`}</div>
        <div style="font-size:10px;color:#64748b;margin-top:2px;">${deal.monthlyRent > 0 && !deal.realEstateIncluded ? `${fmtUsd(deal.monthlyRent)}/mo rent` : 'Fee simple'}</div>
      </div>
    </div>

    <section>
      <h2 style="font-size:13px;color:#1B365D;margin:0 0 6px;">Facility &amp; Equipment Profile</h2>
      <table>
        <tbody>
          <tr><th>Confidential Market</th><td>${escapeHtml(marketLabel)} (Exact address withheld until NDA)</td></tr>
          <tr><th>Asset Profile</th><td>${escapeHtml(ARCHETYPE_DISPLAY[deal.archetype])}</td></tr>
          <tr><th>Equipment Mix</th><td>${deal.machineCount > 0 ? `${deal.machineCount} total units (${washers} washers / ${dryers} dryers)` : 'Disclosed in CIM'} ${deal.avgEquipmentAgeYears ? `· Avg Age: ${deal.avgEquipmentAgeYears} yrs` : ''}</td></tr>
          <tr><th>Store Footprint</th><td>${deal.sqFt > 0 ? `${deal.sqFt.toLocaleString()} sq ft` : 'Disclosed in CIM'}</td></tr>
          <tr><th>CLEANBI™ Score</th><td>${deal.cleanbiScore > 0 ? `${deal.cleanbiScore} / 100` : 'Available upon request'}</td></tr>
        </tbody>
      </table>
    </section>

    <section style="margin-top:18px;">
      <h2 style="font-size:13px;color:#1B365D;margin:0 0 8px;">Investment Highlights</h2>
      <ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.65;color:#334155;">
        ${highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
      </ul>
    </section>

    <section style="margin-top:20px;padding:14px 16px;border-radius:6px;background:#1B365D;color:#ffffff;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#2BB3A3;text-transform:uppercase;">Request Confidential Information Memorandum (CIM)</div>
      <div style="font-size:13px;margin-top:4px;">
        Contact <strong>${escapeHtml(BRAND_NAME)} Broker Desk</strong>${deal.coBrokerName ? ` · Co-Broker: ${escapeHtml(deal.coBrokerName)}` : ''} — Reference <strong>${escapeHtml(refCode)}</strong>
      </div>
      <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">
        Email: ${escapeHtml(ADMIN_ALERT_EMAIL)} · Buyer Registration: washbizhub.com/buy-a-laundromat
      </div>
    </section>

    <footer style="margin-top:20px;border-top:1px solid #cbd5e1;padding-top:10px;font-size:10px;color:#64748b;">
      <div>${escapeHtml(LEGAL_COPY.trademarkFooter)}</div>
      <div style="margin-top:3px;">Information provided by seller and deemed reliable but not independently audited. Buyers must verify water bills, tax returns, and lease terms during due diligence.</div>
      <div style="margin-top:4px;font-weight:600;color:#1B365D;">${escapeHtml(LEGAL_COPY.grandStageComplianceNotice)}</div>
    </footer>
  </div>
</body>
</html>`;
}

export default function BlindTeaserPdfModal({
  deal,
  onClose,
}: BlindTeaserPdfModalProps) {
  const dialogRef = useFocusTrap<HTMLDivElement>(Boolean(deal), onClose);

  if (!deal) return null;

  const marketLabel = getBlindMarketLabel(deal);
  const refCode = getBlindReferenceCode(deal);
  const askingLabel =
    deal.needValuation || deal.askingPrice <= 0
      ? 'Confidential / BOV Pending'
      : fmtUsd(deal.askingPrice);
  const multiple =
    deal.askingPrice > 0 && deal.annualSde > 0
      ? `${(deal.askingPrice / deal.annualSde).toFixed(2)}x SDE`
      : 'Upon NDA';
  const washers = deal.washerCount ?? Math.round(deal.machineCount * 0.55);
  const dryers = deal.dryerCount ?? Math.max(0, deal.machineCount - washers);
  const highlights = buildBlindHighlights(deal);

  function handleDownloadHtml() {
    if (!deal) return;
    const html = buildStandaloneBlindTeaserHtml(deal);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = `${deal.city}-${deal.state}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    a.href = url;
    a.download = `washbizhub-blind-teaser-${slug || 'opportunity'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="blind-teaser-pdf-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center dossier-print-overlay"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full shadow-2xl overflow-hidden my-auto dossier-print-sheet">
        {/* Toolbar */}
        <div className="px-5 py-3.5 bg-[#1B365D] text-white flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 id="blind-teaser-pdf-title" className="text-sm font-bold">
              1-Page Confidential Blind Teaser PDF
            </h2>
            <p className="text-[11px] text-slate-200">
              Anonymized for Hot Buyers &amp; GSE co-brokers — street address and store name automatically redacted.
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
              aria-label="Close blind teaser preview"
              className="p-1.5 rounded hover:bg-white/10 text-white/80 hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Printable 1-Page Blind Teaser */}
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
                Confidential Blind Teaser
              </div>
              <div className="mt-0.5 font-mono">
                Ref: {refCode} · NDA &amp; POF Required
              </div>
            </div>
          </div>

          {/* Anonymized Headline */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2BB3A3]">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{ARCHETYPE_DISPLAY[deal.archetype]}</span>
            </div>
            <h3 className="text-2xl font-extrabold tracking-tight text-[#1B365D]">
              {marketLabel} Laundromat Opportunity
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Strictly confidential off-market acquisition profile. Exact street address, store name, and 24-month utility/tax verification records are released solely to NDA-executed, Proof-of-Funds qualified buyers.
            </p>
          </div>

          {/* 4-Column Financial Snapshot */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Asking Price</div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-[#1B365D]">
                {askingLabel}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">{multiple}</div>
            </div>
            <div className="p-3.5 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Annual Gross</div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-[#1B365D]">
                {deal.annualGross > 0 ? fmtUsd(deal.annualGross) : 'Upon NDA'}
              </div>
              <div className="text-[11px] text-slate-500">Reported top-line</div>
            </div>
            <div className="p-3.5 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Est. Annual SDE</div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-emerald-700">
                {deal.annualSde > 0 ? fmtUsd(deal.annualSde) : 'Upon NDA'}
              </div>
              <div className="text-[11px] text-slate-500">Owner cash flow</div>
            </div>
            <div className="p-3.5 rounded-md border border-slate-200 bg-[#F4F7FA]">
              <div className="text-[11px] font-medium text-slate-500">Lease / Real Estate</div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-[#1B365D]">
                {deal.realEstateIncluded || deal.archetype === 'real_estate_included'
                  ? 'RE Included'
                  : `${deal.leaseYearsRemaining} Yrs Left`}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {deal.monthlyRent > 0 && !deal.realEstateIncluded
                  ? `${fmtUsd(deal.monthlyRent)}/mo`
                  : 'Fee simple'}
              </div>
            </div>
          </div>

          {/* Operational Profile Table */}
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <th className="py-2.5 px-3.5 bg-[#F4F7FA] text-slate-600 font-semibold w-44">
                    Confidential Market
                  </th>
                  <td className="py-2.5 px-3.5 font-medium text-[#1B365D]">
                    {marketLabel} (Street address &amp; store identity redacted)
                  </td>
                </tr>
                <tr>
                  <th className="py-2.5 px-3.5 bg-[#F4F7FA] text-slate-600 font-semibold">
                    Machine Mix
                  </th>
                  <td className="py-2.5 px-3.5 font-mono tabular-nums text-slate-800">
                    {deal.machineCount > 0
                      ? `${deal.machineCount} total units (${washers} washers / ${dryers} dryers)`
                      : 'Disclosed in CIM'}
                    {deal.avgEquipmentAgeYears ? ` · Avg Age ${deal.avgEquipmentAgeYears} yrs` : ''}
                  </td>
                </tr>
                <tr>
                  <th className="py-2.5 px-3.5 bg-[#F4F7FA] text-slate-600 font-semibold">
                    Store Footprint
                  </th>
                  <td className="py-2.5 px-3.5 font-mono tabular-nums text-slate-800">
                    {deal.sqFt > 0 ? `${deal.sqFt.toLocaleString()} sq ft` : 'Disclosed in CIM'}
                  </td>
                </tr>
                <tr>
                  <th className="py-2.5 px-3.5 bg-[#F4F7FA] text-slate-600 font-semibold">
                    CLEANBI™ Location Index
                  </th>
                  <td className="py-2.5 px-3.5 font-mono tabular-nums text-slate-800">
                    {deal.cleanbiScore > 0 ? `${deal.cleanbiScore} / 100` : 'Available upon NDA'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Highlights */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Key Investment Highlights
            </h4>
            <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-700 leading-relaxed">
              {highlights.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          {/* Broker Contact Footer Banner */}
          <div className="rounded-lg bg-[#1B365D] text-white p-4 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2BB3A3]">
              Request Full Confidential Information Memorandum (CIM)
            </div>
            <div className="text-sm font-semibold">
              {BRAND_NAME} Broker Desk
              {deal.coBrokerName ? ` · Co-Broker: ${deal.coBrokerName}` : ''} — Reference{' '}
              <span className="font-mono">{refCode}</span>
            </div>
            <div className="text-xs text-slate-200">
              Inquiries &amp; Proof of Funds: <span className="font-mono">{ADMIN_ALERT_EMAIL}</span>
            </div>
          </div>

          <footer className="border-t border-slate-200 pt-3 text-[11px] text-slate-500 space-y-1">
            <p>{LEGAL_COPY.trademarkFooter}</p>
            <p>
              Figures provided by seller and deemed reliable but not independently audited. Buyers must verify water bills, tax returns, and lease terms during due diligence.
            </p>
            <p className="font-semibold text-[#1B365D]">{LEGAL_COPY.grandStageComplianceNotice}</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
