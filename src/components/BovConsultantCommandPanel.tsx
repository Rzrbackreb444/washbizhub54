import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Briefcase,
  Check,
  CheckSquare,
  ClipboardCheck,
  ClipboardCopy,
  Download,
  FileText,
  FileWarning,
  Landmark,
  Pin,
  Scale,
  Square,
  TrendingUp,
} from 'lucide-react';
import {
  DEFAULT_BOV_VALUATION_INPUT,
  evaluateBovValuation,
  type BovValuationInput,
  type BovValuationResult,
} from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { ListingForensicAudit } from '../engines/listing-forensic-parser';
import {
  buildDealPopulatedLoiText,
  buildSbaBankPackageBriefText,
  buildSellerFinanceProposalText,
  evaluateConsultantDossier,
  type ConsultantDossierResult,
  type DdChecklistPillar,
} from '../engines/consultant-dossier-engine';
import {
  DownsideStressMatrixSection,
  LeaseRedlineScannerSection,
  RetoolSection179Section,
  ShowdownAndBacktestSection,
} from './BovConsultantAdvancedModules';
import {
  MAX_SHOWDOWN_DEALS,
  readPinnedShowdownDeals,
  savePinnedShowdownDeals,
  type PinnedShowdownDeal,
} from '../lib/dealShowdownStorage';
import { copyTextToClipboard } from '../lib/gseCrmHandoff';

export interface BovConsultantCommandPanelProps {
  input: BovValuationInput;
  result: BovValuationResult;
  dossier: ConsultantDossierResult;
  enrichment?: BovEnrichmentResponse | null;
  forensicAudit: ListingForensicAudit | null;
  askingPriceUsd: number | null;
  onAskingPriceChange: (price: number | null) => void;
}

type ConsultantSubView =
  | 'offer_ladder'
  | 'ten_year'
  | 'lease_redline'
  | 'closing_desk'
  | 'dd_checklist'
  | 'showdown';
type ClosingDocTab = 'loi' | 'seller_finance' | 'sba_brief';

const DD_PILLARS: readonly DdChecklistPillar[] = [
  'Financial & Tax/Card Audit',
  'Water-Meter & Utility Physics',
  'Lease & Landlord Trap Audit',
  'Equipment & Infrastructure',
  'Market, Permits & Closing',
];

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function fmtCompactUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return `${sign}$${Math.round(abs)}`;
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildPinnedDealRecord(
  label: string,
  input: BovValuationInput,
  result: BovValuationResult,
  dossier: ConsultantDossierResult,
  askingPriceUsd: number | null,
  brokerCredibilityScore: number | null
): PinnedShowdownDeal {
  const rec = dossier.structures.find((s) => s.recommended) ?? dossier.structures[0];
  return {
    id: `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.round(result.asIsTarget)}`,
    pinnedAtIso: new Date().toISOString(),
    label,
    locationLabel: result.locationLabel,
    dealStructure: input.dealStructure,
    askingPriceUsd,
    defensibleBovUsd: result.asIsTarget,
    targetOfferUsd: dossier.offerLadder.target.priceUsd,
    recastSdeUsd: result.sdeBreakdown.normalizedSde,
    impliedMultiple: result.impliedMultiple,
    dscrAtTarget: dossier.offerLadder.target.dscrAtPrice,
    trueCashToCloseUsd: rec.totalCashToCloseUsd,
    year1FreeCashFlowUsd: rec.year1FreeCashFlowUsd,
    tenYearIrrPct: dossier.proFormaBase.estimatedIrrPct,
    sbaBankabilityScore: result.sbaBankabilityScore,
    sbaBankabilityStatus: result.sbaBankabilityStatus,
    brokerCredibilityScore,
    recommendedStructureLabel: rec.label,
  };
}

export default function BovConsultantCommandPanel({
  input,
  result,
  dossier,
  enrichment,
  forensicAudit,
  askingPriceUsd,
  onAskingPriceChange,
}: BovConsultantCommandPanelProps) {
  const [subView, setSubView] = useState<ConsultantSubView>('offer_ladder');
  const [proFormaScenario, setProFormaScenario] = useState<'base_as_is' | 'operator_turnaround'>(
    'base_as_is'
  );
  const [closingDocTab, setClosingDocTab] = useState<ClosingDocTab>('loi');
  const [buyerEntityName, setBuyerEntityName] = useState('');
  const [dueDiligenceDays, setDueDiligenceDays] = useState(21);
  const [closingDays, setClosingDays] = useState(45);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkedDdIds, setCheckedDdIds] = useState<Record<string, boolean>>({});
  const [ddFilterCriticalOnly, setDdFilterCriticalOnly] = useState(false);
  const [pinnedDeals, setPinnedDeals] = useState<PinnedShowdownDeal[]>(() =>
    readPinnedShowdownDeals()
  );
  const [justPinned, setJustPinned] = useState(false);

  const activeProForma =
    proFormaScenario === 'operator_turnaround'
      ? dossier.proFormaTurnaround
      : dossier.proFormaBase;

  const activeClosingDoc = useMemo(() => {
    const opts = {
      buyerEntityName,
      dueDiligenceDays,
      closingDays,
    };
    if (closingDocTab === 'seller_finance') {
      return {
        filename: 'WashBizHub_Seller_Finance_Proposal.txt',
        title: 'Seller-Financing Counter-Offer Proposal',
        content: buildSellerFinanceProposalText(input, result, dossier, opts),
      };
    }
    if (closingDocTab === 'sba_brief') {
      return {
        filename: 'WashBizHub_SBA_7a_Lender_Executive_Brief.txt',
        title: 'SBA 7(a) Bank Lender Underwriting Brief',
        content: buildSbaBankPackageBriefText(input, result, dossier, opts),
      };
    }
    return {
      filename: 'WashBizHub_Letter_Of_Intent_LOI.txt',
      title: 'Non-Binding Letter of Intent (LOI)',
      content: buildDealPopulatedLoiText(input, result, dossier, opts),
    };
  }, [buyerEntityName, closingDays, closingDocTab, dossier, dueDiligenceDays, input, result]);

  async function handleCopy(id: string, text: string) {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2200);
    }
  }

  function toggleDdItem(id: string) {
    setCheckedDdIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleDownloadDdChecklist() {
    const lines: string[] = [
      `WASHBIZHUB 35-POINT FORENSIC DUE-DILIGENCE WORKBOOK`,
      `Subject Property: ${result.locationLabel}`,
      `Defensible Target BOV: ${fmtUsd(result.asIsTarget)} | Recast SDE: ${fmtUsd(result.sdeBreakdown.normalizedSde)}/yr`,
      `Auto-Flagged Critical Items: ${dossier.criticalDdCount}`,
      '',
    ];
    for (const pillar of DD_PILLARS) {
      lines.push(`=== ${pillar.toUpperCase()} ===`);
      for (const item of dossier.ddChecklist.filter((d) => d.pillar === pillar)) {
        const mark = checkedDdIds[item.id] ? '[X]' : '[ ]';
        const tag = item.riskLevel === 'critical' ? ' [CRITICAL]' : '';
        lines.push(`${mark}${tag} ${item.title}`);
        lines.push(`    ${item.detail}`);
        if (item.autoFlagReason) lines.push(`    -> Deal Flag: ${item.autoFlagReason}`);
      }
      lines.push('');
    }
    downloadTextFile('WashBizHub_35_Point_Forensic_DD_Checklist.txt', lines.join('\n'));
  }

  function handlePinCurrentDeal() {
    const label = result.locationLabel || input.locationQuery || 'Current Laundromat';
    const nextRecord = buildPinnedDealRecord(
      label,
      input,
      result,
      dossier,
      askingPriceUsd,
      forensicAudit?.brokerCredibilityScore ?? null
    );
    setPinnedDeals((prev) => {
      const deduped = prev.filter((d) => d.id !== nextRecord.id && d.label !== nextRecord.label);
      const updated = [nextRecord, ...deduped].slice(0, MAX_SHOWDOWN_DEALS);
      savePinnedShowdownDeals(updated);
      return updated;
    });
    setJustPinned(true);
    window.setTimeout(() => setJustPinned(false), 1800);
  }

  function handleRemovePinnedDeal(id: string) {
    setPinnedDeals((prev) => {
      const updated = prev.filter((d) => d.id !== id);
      savePinnedShowdownDeals(updated);
      return updated;
    });
  }

  function handleLoadExampleShowdown() {
    const scenarios: Array<{
      label: string;
      askingPrice: number;
      input: BovValuationInput;
    }> = [
      {
        label: 'EXAMPLE: Fort Smith Stabilized Card Store',
        askingPrice: 545000,
        input: {
          ...DEFAULT_BOV_VALUATION_INPUT,
          locationQuery: 'Fort Smith, AR 72903',
          isExample: true,
          exampleLabel: 'EXAMPLE: Fort Smith Stabilized Card Store',
          financialsConfirmed: true,
          leaseTermConfirmed: true,
          dealStructure: 'business_only',
          annualGrossRevenue: 315000,
          sellerReportedSde: 122000,
          annualRent: 46000,
          annualUtilities: 54000,
          attendantPayrollAnnual: 28000,
          verifiedAddBacksAnnual: 14000,
          ownerWeeklyHours: 8,
          leaseTermBand: '10_15',
          equipmentAgeBand: '0_4',
          highSpeed200GMixPct: 68,
          ownerInvolvement: 'semi_absentee',
          revenueVerification: 'utility_card_verified',
          totalMachines: 54,
        },
      },
      {
        label: 'EXAMPLE: Dallas Overpriced Cash-Only Trap',
        askingPrice: 695000,
        input: {
          ...DEFAULT_BOV_VALUATION_INPUT,
          locationQuery: 'Dallas, TX 75214',
          isExample: true,
          exampleLabel: 'EXAMPLE: Dallas Overpriced Cash-Only Trap',
          financialsConfirmed: true,
          leaseTermConfirmed: true,
          dealStructure: 'business_only',
          annualGrossRevenue: 265000,
          sellerReportedSde: 98000,
          annualRent: 72000,
          annualUtilities: 44000,
          attendantPayrollAnnual: 12000,
          verifiedAddBacksAnnual: 6000,
          ownerWeeklyHours: 36,
          leaseTermBand: 'under_7',
          equipmentAgeBand: '15_plus',
          highSpeed200GMixPct: 10,
          ownerInvolvement: 'owner_operator',
          revenueVerification: 'unverified_cash',
          totalMachines: 46,
        },
      },
      {
        label: 'EXAMPLE: Austin Store + Fee-Simple Real Estate',
        askingPrice: 1380000,
        input: {
          ...DEFAULT_BOV_VALUATION_INPUT,
          locationQuery: 'Austin, TX 78745',
          isExample: true,
          exampleLabel: 'EXAMPLE: Austin Store + Fee-Simple Real Estate',
          financialsConfirmed: true,
          leaseTermConfirmed: true,
          dealStructure: 'business_and_real_estate',
          realEstateNoiAnnual: 78000,
          realEstateCapRatePct: 7.25,
          annualGrossRevenue: 430000,
          sellerReportedSde: 168000,
          annualRent: 0,
          annualUtilities: 69000,
          attendantPayrollAnnual: 44000,
          verifiedAddBacksAnnual: 18000,
          ownerWeeklyHours: 10,
          leaseTermBand: '15_plus',
          equipmentAgeBand: '5_9',
          highSpeed200GMixPct: 55,
          ownerInvolvement: 'semi_absentee',
          revenueVerification: 'hybrid_partial',
          totalMachines: 66,
        },
      },
    ];

    const computed = scenarios.map((sc) => {
      const res = evaluateBovValuation(sc.input);
      const dos = evaluateConsultantDossier(sc.input, res, sc.askingPrice);
      return buildPinnedDealRecord(sc.label, sc.input, res, dos, sc.askingPrice, null);
    });
    setPinnedDeals(computed);
    savePinnedShowdownDeals(computed);
  }

  const completedDdCount = Object.values(checkedDdIds).filter(Boolean).length;
  const ladderTiers = [
    dossier.offerLadder.openAt,
    dossier.offerLadder.target,
    dossier.offerLadder.walkAway,
  ];

  if (!result.valuationReady) {
    return (
      <div
        data-testid="bov-consultant-command-panel-gated"
        className="bg-white rounded-xl border border-slate-200 p-6 text-center space-y-2"
      >
        <h3 className="text-base font-extrabold text-[#0A1628]">
          Enter this store&apos;s numbers to unlock Offer Ladder, LOI &amp; 10-Year Model
        </h3>
        <p className="text-xs text-slate-600 max-w-xl mx-auto">
          Gross revenue, SDE, rent, and lease term must be entered for {result.locationLabel} before generating
          negotiation offers, SBA briefs, or LOI language.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="bov-consultant-command-panel"
      className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
    >
      {/* Clean Institutional Header + Sub-View Segmented Switcher */}
      <div className="bg-[#0A1628] text-white px-5 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold text-[#E5C989] inline-flex flex-wrap items-center gap-1.5">
              <span>Master Consultant Acquisition Suite · Deterministic Underwriting</span>
              {result.isExample && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#0A1628] text-[10px] font-mono font-extrabold uppercase tracking-wider">
                  EXAMPLE
                </span>
              )}
            </div>
            <h3 className="text-base font-extrabold text-white mt-0.5">
              Negotiation Offer Ladder, 10-Year Model &amp; Deal-Closing Desk
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono tabular-nums text-slate-300">
            <div>
              Target:{' '}
              <strong className="text-emerald-300">{fmtUsd(dossier.offerLadder.target.priceUsd)}</strong>
              <span className="mx-1.5 text-slate-500">·</span>
              Walk-Away:{' '}
              <strong className="text-[#E5C989]">{fmtUsd(dossier.offerLadder.walkAway.priceUsd)}</strong>
            </div>
            <button
              type="button"
              data-testid="war-room-pin-showdown-btn"
              onClick={handlePinCurrentDeal}
              className="min-h-[30px] px-2.5 py-1 rounded-md border border-[#C8A661]/60 bg-[#0F1E36] hover:bg-[#1B365D] text-[#E5C989] font-sans text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {justPinned ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Pinned ({pinnedDeals.length}/{MAX_SHOWDOWN_DEALS})</span>
                </>
              ) : (
                <>
                  <Pin className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Pin Deal ({pinnedDeals.length}/{MAX_SHOWDOWN_DEALS})</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Consultant command views"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1 p-1 rounded-lg bg-[#0F1E36] border border-slate-800"
        >
          <button
            type="button"
            role="tab"
            data-testid="consultant-subtab-offer"
            aria-selected={subView === 'offer_ladder'}
            onClick={() => setSubView('offer_ladder')}
            className={`min-h-[38px] px-2 py-1.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'offer_ladder'
                ? 'bg-white text-[#0A1628]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Offer &amp; Stress</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="consultant-subtab-10yr"
            aria-selected={subView === 'ten_year'}
            onClick={() => setSubView('ten_year')}
            className={`min-h-[38px] px-2 py-1.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'ten_year'
                ? 'bg-white text-[#0A1628]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>10-Yr &amp; Retool</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="consultant-subtab-lease"
            aria-selected={subView === 'lease_redline'}
            onClick={() => setSubView('lease_redline')}
            className={`min-h-[38px] px-2 py-1.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'lease_redline'
                ? 'bg-white text-[#0A1628]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <FileWarning className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Lease Redline</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="consultant-subtab-docs"
            aria-selected={subView === 'closing_desk'}
            onClick={() => setSubView('closing_desk')}
            className={`min-h-[38px] px-2 py-1.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'closing_desk'
                ? 'bg-white text-[#0A1628]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>LOI &amp; Bank</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="consultant-subtab-dd"
            aria-selected={subView === 'dd_checklist'}
            onClick={() => setSubView('dd_checklist')}
            className={`min-h-[38px] px-2 py-1.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'dd_checklist'
                ? 'bg-white text-[#0A1628]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>35-Pt DD ({dossier.criticalDdCount})</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="consultant-subtab-showdown"
            aria-selected={subView === 'showdown'}
            onClick={() => setSubView('showdown')}
            className={`min-h-[38px] px-2 py-1.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'showdown'
                ? 'bg-white text-[#0A1628]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Showdown ({pinnedDeals.length})</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUB-VIEW 1: OFFER LADDER, ASKING AUDIT & 3-WAY FINANCING MATRIX       */}
      {/* ===================================================================== */}
      {subView === 'offer_ladder' && (
        <div className="p-5 space-y-5">
          {/* Optional Asking Price Inline Comparator */}
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-[#0A1628]">
                  Broker Asking Price Reality Check
                </div>
                <div className="text-[11px] text-slate-600">
                  Enter any asking price (or paste a listing on the left) to expose exact overpricing and DSCR failure.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                    $
                  </span>
                  <input
                    id="consultant-asking-price"
                    data-testid="consultant-asking-price-input"
                    type="text"
                    inputMode="numeric"
                    placeholder="Asking price..."
                    value={askingPriceUsd ? askingPriceUsd.toLocaleString('en-US') : ''}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^\d]/g, '');
                      const parsed = digits ? Number.parseInt(digits, 10) : 0;
                      onAskingPriceChange(parsed > 0 ? parsed : null);
                    }}
                    className="w-36 h-9 pl-6 pr-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                  />
                </div>
                {askingPriceUsd && (
                  <button
                    type="button"
                    onClick={() => onAskingPriceChange(null)}
                    className="text-[11px] font-bold text-slate-500 hover:text-[#0A1628] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {dossier.askingAudit && (
              <div
                data-testid="consultant-asking-audit-verdict"
                className={`rounded-lg border p-3.5 space-y-2 text-xs ${
                  dossier.askingAudit.verdictCode === 'strong_buy'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : dossier.askingAudit.verdictCode === 'walk_away_trap'
                      ? 'bg-red-50 border-red-200 text-red-950'
                      : dossier.askingAudit.verdictCode === 'heavy_haircut'
                        ? 'bg-amber-50 border-amber-200 text-amber-950'
                        : 'bg-white border-slate-300 text-[#0A1628]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-extrabold">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Verdict: {dossier.askingAudit.verdictLabel}</span>
                  </span>
                  <span className="font-mono tabular-nums">
                    {dossier.askingAudit.spreadUsd >= 0 ? 'Overpriced +' : 'Discounted '}
                    {fmtUsd(Math.abs(dossier.askingAudit.spreadUsd))} (
                    {dossier.askingAudit.spreadPct >= 0 ? '+' : ''}
                    {dossier.askingAudit.spreadPct.toFixed(1)}%)
                  </span>
                </div>
                <p className="leading-relaxed opacity-95">{dossier.askingAudit.consultantThesis}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 border-t border-current/15 font-mono text-[11px] tabular-nums">
                  <span>
                    Ask Multiple: <strong>{dossier.askingAudit.askingMultiple.toFixed(2)}x</strong> vs. CLEANBI{' '}
                    <strong>{dossier.askingAudit.defensibleMultiple.toFixed(2)}x</strong>
                  </span>
                  <span>
                    DSCR at Ask: <strong>{dossier.askingAudit.dscrAtAskingPrice.toFixed(2)}x</strong> → At Target:{' '}
                    <strong>{dossier.askingAudit.dscrAtTargetOffer.toFixed(2)}x</strong>
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 3-Tier Negotiation Offer Ladder */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-[#0A1628]">
                3-Tier Negotiation Offer Ladder (Auditable to the Dollar)
              </h4>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                Recast SDE {fmtUsd(result.sdeBreakdown.normalizedSde)}/yr · SBA Floor 1.25x DSCR
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {ladderTiers.map((tier) => {
                const isTarget = tier.id === 'target_offer';
                const isWalk = tier.id === 'walk_away';
                return (
                  <div
                    key={tier.id}
                    data-testid={`offer-tier-${tier.id}`}
                    className={`rounded-lg border p-3.5 flex flex-col justify-between gap-2.5 ${
                      isTarget
                        ? 'bg-[#0A1628] text-white border-[#0A1628]'
                        : isWalk
                          ? 'bg-red-50/50 text-[#0A1628] border-red-200'
                          : 'bg-[#F8FAFC] text-[#0A1628] border-slate-200'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div
                        className={`text-[11px] font-bold ${
                          isTarget
                            ? 'text-[#E5C989]'
                            : isWalk
                              ? 'text-red-700'
                              : 'text-[#1B7A78]'
                        }`}
                      >
                        {tier.label}
                      </div>
                      <div className="text-xl font-extrabold font-mono tabular-nums">
                        {fmtUsd(tier.priceUsd)}
                      </div>
                      <div
                        className={`text-[11px] font-mono tabular-nums ${
                          isTarget ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {tier.impliedMultiple.toFixed(2)}x SDE · {tier.dscrAtPrice.toFixed(2)}x DSCR
                        {tier.discountFromAskPct !== null
                          ? ` · ${tier.discountFromAskPct >= 0 ? `-${tier.discountFromAskPct}%` : `+${Math.abs(tier.discountFromAskPct)}%`} vs Ask`
                          : ''}
                      </div>
                      <p
                        className={`text-[11px] leading-snug pt-1 ${
                          isTarget ? 'text-slate-200' : 'text-slate-600'
                        }`}
                      >
                        {tier.rationale}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopy(tier.id, tier.brokerScript)}
                      className={`w-full min-h-[34px] px-2.5 py-1.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        isTarget
                          ? 'bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628]'
                          : 'bg-white hover:bg-slate-100 border border-slate-300 text-[#0A1628]'
                      }`}
                    >
                      {copiedId === tier.id ? (
                        <>
                          <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Script Copied</span>
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Copy Broker Script</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3-Way Deal Structure Comparison Table */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                <span>Side-by-Side Acquisition Financing Matrix</span>
              </h4>
              <span className="text-[11px] text-slate-500">
                Itemized: Down Payment + Est. Closing Costs + Working Capital (SBA guaranty fee is financed in loan)
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] text-slate-600">
                    <th className="py-2.5 px-3 font-bold">Structure</th>
                    <th className="py-2.5 px-3 font-bold text-right">Offer Price</th>
                    <th className="py-2.5 px-3 font-bold text-right">True Cash to Close</th>
                    <th className="py-2.5 px-3 font-bold text-right">Monthly Debt</th>
                    <th className="py-2.5 px-3 font-bold text-right">Yr-1 Net Cash</th>
                    <th className="py-2.5 px-3 font-bold text-right">CoC ROI</th>
                    <th className="py-2.5 px-3 font-bold text-right">DSCR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {dossier.structures.map((st) => (
                    <tr
                      key={st.id}
                      className={st.recommended ? 'bg-emerald-50/45' : 'bg-white'}
                    >
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-extrabold text-[#0A1628] flex flex-wrap items-center gap-1.5">
                          <span>{st.label}</span>
                          {st.recommended && (
                            <span className="text-[10px] font-mono font-bold text-emerald-800">
                              · Recommended
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                          {st.consultantNote}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-[#0A1628] whitespace-nowrap">
                        {fmtUsd(st.offerPriceUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700">
                        <div className="font-bold text-[#0A1628] whitespace-nowrap">
                          {fmtUsd(st.totalCashToCloseUsd)}
                        </div>
                        <div className="text-[10px] text-slate-500 font-sans leading-tight mt-0.5 max-w-[200px] ml-auto">
                          Down {fmtUsd(st.downPaymentUsd)} ({st.downPaymentPct}%) + Close {fmtUsd(st.closingCostsOnlyUsd)} + WC {fmtUsd(st.workingCapitalUsd)}
                          {st.sbaGuaranteeFeeFinancedUsd > 0
                            ? ` · SBA fee ${fmtUsd(st.sbaGuaranteeFeeFinancedUsd)} in loan`
                            : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 whitespace-nowrap">
                        {st.monthlyDebtServiceUsd > 0 ? `${fmtUsd(st.monthlyDebtServiceUsd)}/mo` : '$0'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold whitespace-nowrap ${
                          st.year1FreeCashFlowUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {fmtUsd(st.year1FreeCashFlowUsd)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-[#1B7A78] whitespace-nowrap">
                        {st.cashOnCashRoiPct.toFixed(1)}%
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold whitespace-nowrap ${
                          st.dscr >= 1.25 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {st.id === 'all_cash' ? 'Debt-Free' : `${st.dscr.toFixed(2)}x`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* SBA Credit-Committee 2D Downside Stress-Test & Break-Even TPD Matrix */}
          <DownsideStressMatrixSection stressTest={dossier.stressTest} />

          {forensicAudit && forensicAudit.brokerRedFlags.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5 text-xs text-amber-950 space-y-1">
              <div className="font-extrabold">
                Active Listing Forensic Context: {forensicAudit.criticalFlagCount} Critical /{' '}
                {forensicAudit.warningFlagCount} Warning Broker Flags Loaded
              </div>
              <p className="text-[11px] leading-snug">
                All broker listing contradictions have been automatically carried into the 35-Point Due-Diligence Checklist and LOI contingencies.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 2: 10-YEAR OPERATING PRO FORMA & WEALTH MODEL                */}
      {/* ===================================================================== */}
      {subView === 'ten_year' && (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h4 className="text-sm font-extrabold text-[#0A1628]">
                10-Year Operating Pro Forma, Debt Paydown &amp; Equity Schedule
              </h4>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {activeProForma.assumptionsSummary}
              </p>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => setProFormaScenario('base_as_is')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  proFormaScenario === 'base_as_is'
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                Base Case (As-Is)
              </button>
              <button
                type="button"
                onClick={() => setProFormaScenario('operator_turnaround')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  proFormaScenario === 'operator_turnaround'
                    ? 'bg-[#1B7A78] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                Turnaround Upside
              </button>
            </div>
          </div>

          {/* 4 Wealth KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
              <div className="font-sans text-[11px] text-slate-500">10-Yr Cumulative Cash</div>
              <div className="text-lg font-extrabold text-emerald-700 mt-0.5">
                {fmtCompactUsd(activeProForma.total10YrCashFlowUsd)}
              </div>
              <div className="font-sans text-[10px] text-slate-500">
                After debt &amp; CapEx reserves
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
              <div className="font-sans text-[11px] text-slate-500">Year-10 Net Equity</div>
              <div className="text-lg font-extrabold text-[#0A1628] mt-0.5">
                {fmtCompactUsd(activeProForma.year10NetEquityUsd)}
              </div>
              <div className="font-sans text-[10px] text-slate-500">
                Exit value minus loan balance
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
              <div className="font-sans text-[11px] text-slate-500">Equity Multiple (MOIC)</div>
              <div className="text-lg font-extrabold text-[#1B7A78] mt-0.5">
                {activeProForma.equityMultipleMoic.toFixed(2)}x
              </div>
              <div className="font-sans text-[10px] text-slate-500">
                On {fmtCompactUsd(activeProForma.initialCashInvestedUsd)} invested
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
              <div className="font-sans text-[11px] text-slate-500">Estimated 10-Yr IRR</div>
              <div className="text-lg font-extrabold text-[#0A1628] mt-0.5">
                {activeProForma.estimatedIrrPct.toFixed(1)}%
              </div>
              <div className="font-sans text-[10px] text-slate-500">
                Annualized levered return
              </div>
            </div>
          </div>

          {/* 10-Year Tabular Ledger */}
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-right border-collapse text-[11px] font-mono tabular-nums">
              <thead>
                <tr className="bg-[#0A1628] text-slate-200 font-sans">
                  <th className="py-2 px-2.5 text-left font-bold">Year</th>
                  <th className="py-2 px-2.5 font-bold">Gross Rev</th>
                  <th className="py-2 px-2.5 font-bold">OpEx</th>
                  <th className="py-2 px-2.5 font-bold">CapEx Res</th>
                  <th className="py-2 px-2.5 font-bold">EBITDA</th>
                  <th className="py-2 px-2.5 font-bold">Debt Svc</th>
                  <th className="py-2 px-2.5 font-bold">Free Cash</th>
                  <th className="py-2 px-2.5 font-bold">Loan Bal</th>
                  <th className="py-2 px-2.5 font-bold">Net Equity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeProForma.rows.map((row) => {
                  const isCapexCycle = row.year === 5 || row.year === 8;
                  return (
                    <tr
                      key={row.year}
                      className={isCapexCycle ? 'bg-amber-50/50' : 'bg-white hover:bg-slate-50'}
                    >
                      <td className="py-2 px-2.5 text-left font-bold text-[#0A1628] whitespace-nowrap">
                        Yr {row.year}
                        {isCapexCycle && (
                          <span className="font-sans text-[10px] font-semibold text-amber-800 ml-1">
                            (CapEx)
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-slate-800">{fmtCompactUsd(row.grossRevenueUsd)}</td>
                      <td className="py-2 px-2.5 text-slate-600">{fmtCompactUsd(row.operatingExpensesUsd)}</td>
                      <td className="py-2 px-2.5 text-amber-800">-{fmtCompactUsd(row.capExReserveUsd)}</td>
                      <td className="py-2 px-2.5 font-bold text-[#0A1628]">{fmtCompactUsd(row.recastEbitdaUsd)}</td>
                      <td className="py-2 px-2.5 text-slate-600">-{fmtCompactUsd(row.annualDebtServiceUsd)}</td>
                      <td
                        className={`py-2 px-2.5 font-bold ${
                          row.preTaxCashFlowUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {fmtCompactUsd(row.preTaxCashFlowUsd)}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600">{fmtCompactUsd(row.endingLoanBalanceUsd)}</td>
                      <td className="py-2 px-2.5 font-extrabold text-[#0A1628]">
                        {fmtCompactUsd(row.netEquityUsd)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Machine-Mix 200G Retool & Section 179 Tax-Shield Simulator */}
          <RetoolSection179Section input={input} result={result} enrichment={enrichment} />
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 3: COMMERCIAL LEASE REDLINE SCANNER                          */}
      {/* ===================================================================== */}
      {subView === 'lease_redline' && <LeaseRedlineScannerSection />}

      {/* ===================================================================== */}
      {/* SUB-VIEW 3: DEAL-POPULATED CLOSING DESK (LOI / SELLER FINANCE / SBA)  */}
      {/* ===================================================================== */}
      {subView === 'closing_desk' && (
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-600">
                Buyer / Acquisition Entity Name
              </span>
              <input
                type="text"
                placeholder="e.g. Summit Wash Holdings LLC"
                value={buyerEntityName}
                onChange={(e) => setBuyerEntityName(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-600">
                Due Diligence Period (Days)
              </span>
              <input
                type="number"
                min={7}
                max={60}
                value={dueDiligenceDays}
                onChange={(e) => setDueDiligenceDays(Math.max(7, Number(e.target.value) || 21))}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-600">
                Target Closing Timeline (Days)
              </span>
              <input
                type="number"
                min={14}
                max={120}
                value={closingDays}
                onChange={(e) => setClosingDays(Math.max(14, Number(e.target.value) || 45))}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1 border border-slate-200 gap-1">
              <button
                type="button"
                onClick={() => setClosingDocTab('loi')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  closingDocTab === 'loi'
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                Letter of Intent (LOI)
              </button>
              <button
                type="button"
                onClick={() => setClosingDocTab('seller_finance')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  closingDocTab === 'seller_finance'
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                Seller-Finance Proposal
              </button>
              <button
                type="button"
                onClick={() => setClosingDocTab('sba_brief')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  closingDocTab === 'sba_brief'
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                SBA 7(a) Lender Brief
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="closing-doc-copy-btn"
                onClick={() => handleCopy(closingDocTab, activeClosingDoc.content)}
                className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0A1628] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedId === closingDocTab ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                    <span>Copy Text</span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="closing-doc-download-btn"
                onClick={() =>
                  downloadTextFile(activeClosingDoc.filename, activeClosingDoc.content)
                }
                className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>Download .txt</span>
              </button>
            </div>
          </div>

          <pre
            data-testid="closing-doc-preview"
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 text-[11px] font-mono text-slate-800 whitespace-pre-wrap leading-relaxed max-h-[380px] overflow-y-auto"
          >
            {activeClosingDoc.content}
          </pre>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 4: 35-POINT DEAL-AWARE FORENSIC DUE-DILIGENCE CHECKLIST      */}
      {/* ===================================================================== */}
      {subView === 'dd_checklist' && (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 pb-3">
            <div>
              <h4 className="text-sm font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
                <Briefcase className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
                <span>35-Point Forensic Laundromat Due-Diligence Audit</span>
              </h4>
              <div className="text-[11px] text-slate-600 font-mono tabular-nums mt-0.5">
                {completedDdCount} / {dossier.ddChecklist.length} Verified ·{' '}
                <span className="text-red-700 font-bold">
                  {dossier.criticalDdCount} Critical Traps Auto-Flagged for This Deal
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDdFilterCriticalOnly((prev) => !prev)}
                className={`min-h-[34px] px-3 py-1 rounded-md border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  ddFilterCriticalOnly
                    ? 'bg-red-700 text-white border-red-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-red-400'
                }`}
              >
                {ddFilterCriticalOnly
                  ? `Showing Critical Only (${dossier.criticalDdCount})`
                  : `Filter Critical Risks (${dossier.criticalDdCount})`}
              </button>

              <button
                type="button"
                onClick={handleDownloadDdChecklist}
                className="min-h-[34px] px-3 py-1 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>Export Checklist</span>
              </button>
            </div>
          </div>

          <div className="space-y-4 max-h-[520px] overflow-y-auto pr-1">
            {DD_PILLARS.map((pillar) => {
              const pillarItems = dossier.ddChecklist.filter(
                (i) => i.pillar === pillar && (!ddFilterCriticalOnly || i.riskLevel === 'critical')
              );
              if (pillarItems.length === 0) return null;

              return (
                <div key={pillar} className="space-y-2">
                  <div className="text-xs font-extrabold text-[#0A1628] border-b border-slate-200 pb-1">
                    {pillar}
                  </div>
                  <div className="space-y-1.5">
                    {pillarItems.map((item) => {
                      const checked = Boolean(checkedDdIds[item.id]);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleDdItem(item.id)}
                          className={`w-full text-left rounded-lg border px-3 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                            checked
                              ? 'bg-emerald-50/40 border-emerald-200 opacity-75'
                              : item.riskLevel === 'critical'
                                ? 'bg-red-50/45 border-red-200 hover:bg-red-50'
                                : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare
                              className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <Square
                              className="w-4 h-4 text-slate-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`text-xs font-bold ${
                                  checked ? 'line-through text-slate-500' : 'text-[#0A1628]'
                                }`}
                              >
                                {item.title}
                              </span>
                              {item.riskLevel === 'critical' && !checked && (
                                <span className="text-[10px] font-mono font-extrabold text-red-700 uppercase">
                                  Critical Risk
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-600 leading-snug">{item.detail}</p>
                            {item.autoFlagReason && !checked && (
                              <p className="text-[11px] font-semibold text-red-800 leading-snug pt-0.5">
                                Triggered on this store: {item.autoFlagReason}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 6: HEAD-TO-HEAD DEAL SHOWDOWN & LIVE BACKTEST PROOF BENCH    */}
      {/* ===================================================================== */}
      {subView === 'showdown' && (
        <ShowdownAndBacktestSection
          pinnedDeals={pinnedDeals}
          onPinCurrentDeal={handlePinCurrentDeal}
          onRemovePinnedDeal={handleRemovePinnedDeal}
          onLoadExampleShowdown={handleLoadExampleShowdown}
        />
      )}
    </div>
  );
}
