import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Landmark,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useActiveDeal } from '../context/ActiveDealContext';
import { generateDealAdvisory } from '../../shared/utils/dealAdvisor';
import type {
  AdvisoryBullet,
  DealAdvisorInput,
  DealAdvisorMode,
} from '../../shared/schemas/dealAdvisor';
import type { LeaseTermBand } from '../engines/active-deal-pricing';
import {
  resolveLeaseOptionDetails,
  type BovLeaseTermBand,
} from '../engines/bov-valuation-engine';
import { GRAND_STAGE_COMPLIANCE_NOTICE } from '../config/brand-constants';

export interface DealAdvisorPanelProps {
  /** Optional partial overrides (e.g. freshly graded CLEANBI location preview) */
  overrides?: Partial<DealAdvisorInput>;
  /** Initial perspective toggle ('buyer' | 'seller') */
  defaultMode?: DealAdvisorMode;
  className?: string;
}

function leaseBandToYears(band: LeaseTermBand): number {
  if (band === '10_plus') return 12;
  if (band === '5_9') return 7;
  return 3;
}

/**
 * Conservative floor of a canonical BOV lease band — used ONLY when the user did
 * not enter exact lease years. Never overstates lease control (the old lever-band
 * mapping claimed "12 yrs" for a deal whose canonical lease was 10 years + options).
 */
function bovLeaseBandFloorYears(band: BovLeaseTermBand): number {
  if (band === '15_plus') return 15;
  if (band === '10_15') return 10;
  if (band === '7_10') return 7;
  return 5;
}

function bovLeaseBandLabel(band: BovLeaseTermBand): string {
  if (band === '15_plus') return '15+ yrs';
  if (band === '10_15') return '10–15 yrs';
  if (band === '7_10') return '7–10 yrs';
  return 'under 7 yrs';
}

function fmtUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

async function copyPlainText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function toneStyles(tone: AdvisoryBullet['tone']): {
  badge: string;
  dot: string;
} {
  if (tone === 'positive') {
    return {
      badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
      dot: 'bg-emerald-400',
    };
  }
  if (tone === 'danger') {
    return {
      badge: 'border-red-500/45 bg-red-500/15 text-red-300',
      dot: 'bg-red-400',
    };
  }
  if (tone === 'warning') {
    return {
      badge: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
      dot: 'bg-amber-400',
    };
  }
  return {
    badge: 'border-slate-700 bg-slate-800/80 text-slate-300',
    dot: 'bg-[#C8A661]',
  };
}

function verdictBannerStyles(tone: 'emerald' | 'amber' | 'red' | 'slate'): {
  container: string;
  pill: string;
} {
  if (tone === 'emerald') {
    return {
      container: 'border-emerald-500/40 bg-emerald-950/35',
      pill: 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200',
    };
  }
  if (tone === 'red') {
    return {
      container: 'border-red-500/45 bg-red-950/35',
      pill: 'border-red-500/55 bg-red-500/20 text-red-200',
    };
  }
  if (tone === 'amber') {
    return {
      container: 'border-amber-500/45 bg-amber-950/30',
      pill: 'border-amber-500/50 bg-amber-500/20 text-amber-200',
    };
  }
  return {
    container: 'border-[#C8A661]/45 bg-[#0F172A]',
    pill: 'border-[#C8A661]/50 bg-[#C8A661]/15 text-[#E5C989]',
  };
}

export default function DealAdvisorPanel({
  overrides,
  defaultMode,
  className = '',
}: DealAdvisorPanelProps) {
  const {
    syncedLocation,
    simProInput,
    levers,
    viewPerspective,
    equipmentInput,
    pricing,
    utilityRates,
    waterAudit,
    leaseAndTaxConfirmed,
    confidenceBreakdown,
    financialsConfirmed,
    canonicalMarket,
    canonicalBovInput,
    canonicalBovResult,
  } = useActiveDeal();

  const [mode, setMode] = useState<DealAdvisorMode>(
    defaultMode ?? (viewPerspective === 'seller' ? 'seller' : 'buyer')
  );
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'fallback'>('idle');

  const activeAddressNorm = (
    overrides?.propertyLabel ||
    syncedLocation?.address ||
    simProInput.propertyLabel ||
    ''
  )
    .trim()
    .toLowerCase();
  const canonicalAddressNorm = (canonicalMarket?.address || '').trim().toLowerCase();
  // Canonical binding also holds when the sim input carries the canonical SDE override
  // stamped by a canonical sync for THIS deal (cleared on edit/clear) — address-string
  // equality alone used to fail on geocoded-vs-label formatting and silently dropped
  // the canonical scenario, letting the advisor re-derive its own numbers.
  const simBoundToCanonical =
    typeof simProInput.canonicalAnnualSdeOverride === 'number' &&
    Number.isFinite(simProInput.canonicalAnnualSdeOverride) &&
    simProInput.canonicalAnnualSdeOverride >= 0;
  const canonicalMatchesActive =
    Boolean(canonicalBovResult) &&
    (simBoundToCanonical ||
      (Boolean(activeAddressNorm) &&
        Boolean(canonicalAddressNorm) &&
        activeAddressNorm === canonicalAddressNorm));
  const canonicalActive = canonicalMatchesActive && Boolean(canonicalBovResult?.valuationReady);

  const hasConfirmedUnderwritingNumbers =
    (canonicalMatchesActive && canonicalBovResult
      ? canonicalBovResult.valuationReady
      : financialsConfirmed) || pricing.verifiedAnnualSde > 0;

  const advisorInput = useMemo<DealAdvisorInput>(() => {
    const realEstateIncluded = levers.valueAddChips.includes('real_estate_included');
    const monthlyUtilities =
      Math.max(0, simProInput.monthlyWaterSewerBill) +
      Math.max(0, simProInput.monthlyGasElectricBill);

    const reconciledScore =
      canonicalMatchesActive && canonicalMarket
        ? canonicalMarket.cleanbiScore
        : syncedLocation?.score ?? null;
    const reconciledGrade =
      canonicalMatchesActive && canonicalMarket
        ? canonicalMarket.cleanbiGrade
        : syncedLocation?.grade ?? levers.cleanbiBand;
    const reconciledAskingPrice =
      simProInput.askingPrice > 0
        ? simProInput.askingPrice
        : pricing.recommendedAskingPrice > 0
          ? pricing.recommendedAskingPrice
          : 0;

    // Canonical scenario anchors — when the BOV engine has a ready result for this
    // deal, the advisor displays ITS confidence, ITS lease structure, and pins its
    // price band to ITS value / SBA support. Nothing is recomputed in this panel:
    // the old code mapped the coarse lease lever band to "12 yrs" and used the
    // data-completeness confidence (62%) instead of the canonical 60%.
    const canonicalOpt = canonicalBovInput?.optionalAuditInputs ?? null;
    const canonicalExactLeaseYears =
      canonicalActive &&
      typeof canonicalOpt?.exactLeaseYearsRemaining === 'number' &&
      canonicalOpt.exactLeaseYearsRemaining > 0
        ? Math.round(canonicalOpt.exactLeaseYearsRemaining)
        : null;
    const canonicalLeaseYears = canonicalActive
      ? (canonicalExactLeaseYears ??
        (canonicalBovInput
          ? bovLeaseBandFloorYears(canonicalBovInput.leaseTermBand)
          : leaseBandToYears(levers.leaseTerm)))
      : leaseBandToYears(levers.leaseTerm);
    const canonicalLeaseLabel =
      canonicalActive && canonicalBovInput
        ? (() => {
            const yearsPart = canonicalExactLeaseYears
              ? `${canonicalExactLeaseYears} yrs`
              : bovLeaseBandLabel(canonicalBovInput.leaseTermBand);
            const optionSummary = resolveLeaseOptionDetails(canonicalOpt).summaryText;
            return optionSummary ? `${yearsPart} + ${optionSummary}` : yearsPart;
          })()
        : undefined;
    const canonicalValue =
      canonicalActive && canonicalBovResult
        ? Math.round(canonicalBovResult.asIsTarget)
        : undefined;
    const canonicalSbaSupport =
      canonicalActive &&
      canonicalBovResult &&
      typeof canonicalBovResult.dscrMathAudit.dscrSupportablePurchasePriceUsd ===
        'number' &&
      canonicalBovResult.dscrMathAudit.dscrSupportablePurchasePriceUsd > 0
        ? Math.round(
            canonicalBovResult.dscrMathAudit.dscrSupportablePurchasePriceUsd
          )
        : undefined;
    const canonicalConfidencePct =
      canonicalActive && canonicalBovResult
        ? Math.min(96, Math.max(0, Math.round(canonicalBovResult.explainableConfidence.scorePct)))
        : undefined;

    return {
      propertyLabel:
        syncedLocation?.address ||
        simProInput.propertyLabel?.trim() ||
        'Subject Laundromat',
      askingPrice: reconciledAskingPrice,
      annualSde: pricing.verifiedAnnualSde,
      monthlyGrossRevenue: simProInput.monthlyGrossRevenue,
      monthlyRent: realEstateIncluded ? 0 : simProInput.monthlyRent,
      monthlyUtilities,
      leaseRemainingYears: canonicalLeaseYears,
      realEstateIncluded,
      realEstateValue: realEstateIncluded ? pricing.realEstateAddonDollars : 0,
      assetFloorValue: pricing.equipmentValuation.assetFloorValue,
      fiveYearRetoolCapex: pricing.equipmentValuation.fiveYearRetoolCapexLiability,
      equipmentAgeYears: equipmentInput.averageAgeYears,
      equipmentBrand: pricing.equipmentValuation.brand.label,
      washerCount: Math.max(1, simProInput.washerCount || pricing.equipmentValuation.totalWashers || 28),
      baseAvgVendPrice: simProInput.baseAvgVendPrice,
      baseTpd: simProInput.baseTpd,
      adjustedMultiple: pricing.adjustedMultiple,
      maxSbaBankableOffer: pricing.maxSbaBankableOffer,
      sbaThresholdIfLeaseExtended: pricing.sbaThresholdIfLeaseExtended,
      effectiveDscr: pricing.effectiveDscr,
      cleanbiScore: reconciledScore,
      cleanbiGrade: reconciledGrade,
      booksVerified:
        levers.booksVerification === 'card_verified' || leaseAndTaxConfirmed,
      waterAuditVariancePct: waterAudit?.variancePct ?? null,
      waterAuditStatus: waterAudit?.status ?? null,
      waterImpliedMonthlyRevenue: waterAudit?.impliedMonthlyRevenue ?? null,
      eiaElectricCentsPerKwh: utilityRates?.electricCentsPerKwh ?? null,
      eiaGasDollarsPerMcf: utilityRates?.gasDollarsPerMcf ?? null,
      eiaState: utilityRates?.state ?? null,
      dataConfidencePct: canonicalConfidencePct ?? confidenceBreakdown.totalPct,
      canonicalValue,
      canonicalSbaSupport,
      leaseStructureLabel: canonicalLeaseLabel,
      ...overrides,
    };
  }, [
    syncedLocation,
    simProInput,
    levers,
    equipmentInput,
    pricing,
    utilityRates,
    waterAudit,
    leaseAndTaxConfirmed,
    confidenceBreakdown.totalPct,
    canonicalMatchesActive,
    canonicalActive,
    canonicalMarket,
    canonicalBovInput,
    canonicalBovResult,
    overrides,
  ]);

  const advisory = useMemo(() => generateDealAdvisory(advisorInput), [advisorInput]);

  // Compute live visual spectrum coordinates for Low / Mid / High + Asking Price pin
  const spectrum = useMemo(() => {
    const low = advisory.band.low;
    const mid = advisory.band.mid;
    const high = advisory.band.high;
    const ask = advisorInput.askingPrice;

    const minVal = Math.max(0, Math.min(low, ask > 0 ? ask : low) * 0.9);
    const maxVal = Math.max(high, ask, low + 10_000) * 1.08;
    const span = Math.max(1, maxVal - minVal);
    const pct = (v: number) => Math.min(97, Math.max(3, ((v - minVal) / span) * 100));

    return {
      lowPct: pct(low),
      midPct: pct(mid),
      highPct: pct(high),
      askPct: ask > 0 ? pct(ask) : null,
    };
  }, [advisory.band, advisorInput.askingPrice]);

  async function handleCopyBrief() {
    const text = mode === 'buyer' ? advisory.briefText.buyer : advisory.briefText.seller;
    const ok = await copyPlainText(text);
    if (ok) {
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus((prev) => (prev === 'copied' ? 'idle' : prev)), 2500);
    } else {
      setCopyStatus('fallback');
    }
  }

  const isBuyer = mode === 'buyer';
  const verdictTone = verdictBannerStyles(isBuyer ? advisory.askingVerdict.tone : 'slate');
  const activeHeadline = isBuyer
    ? advisory.buyer.headlineVerdict
    : advisory.seller.headlineVerdict;
  const activeStructure = isBuyer
    ? advisory.buyer.recommendedStructure
    : advisory.seller.recommendedStructure;
  const activeStructureRationale = isBuyer
    ? advisory.buyer.structureRationale
    : advisory.seller.structureRationale;

  const tierCards = isBuyer
    ? [
        {
          id: 'low',
          eyebrow: 'Low · Opening Offer',
          price: advisory.buyer.openingOffer,
          rationale: advisory.band.lowRationale,
          featured: false,
        },
        {
          id: 'mid',
          eyebrow: 'Mid · Recommended Target',
          price: advisory.buyer.targetClose,
          rationale: advisory.band.midRationale,
          featured: true,
        },
        {
          id: 'high',
          eyebrow: 'High · Hard Walk-Away',
          price: advisory.buyer.hardWalkAway,
          rationale: advisory.band.highRationale,
          featured: false,
        },
      ]
    : [
        {
          id: 'low',
          eyebrow: 'Low · Walk-Away Floor',
          price: advisory.seller.walkAwayFloor,
          rationale: advisory.band.lowRationale,
          featured: false,
        },
        {
          id: 'mid',
          eyebrow: 'Mid · Expected Close',
          price: advisory.seller.expectedClosePrice,
          rationale: advisory.band.midRationale,
          featured: true,
        },
        {
          id: 'high',
          eyebrow: 'High · Recommended List',
          price: advisory.seller.recommendedListPrice,
          rationale: advisory.band.highRationale,
          featured: false,
        },
      ];

  // Honest coincidence labeling: when two tier anchors are the same figure
  // (e.g. Low and Mid both $704,000 because no lower canonical anchor exists),
  // each duplicate card says so — the same number is never dressed up as two
  // separate anchors.
  const tierCardsWithCoincidence = tierCards.map((card) => {
    const dup = tierCards.find((c) => c.id !== card.id && c.price === card.price);
    return {
      ...card,
      coincideNote: dup
        ? `Coincides with the ${dup.id} anchor — the same figure, not a separate anchor.`
        : null,
    };
  });

  return (
    <section
      aria-label="Executive Deal Advisor"
      data-testid="deal-advisor-panel"
      className={`rounded-xl bg-[#0A1628] border border-slate-800 text-white shadow-lg overflow-hidden ${className}`}
    >
      {/* Top Header: Title + Buyer/Seller Toggle + 1-Click Copy Brief */}
      <div className="px-4 sm:px-5 py-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#C8A661]">
            <Briefcase className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="font-bold">Executive Deal Advisor</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-400 normal-case font-sans">
              Plain-English Valuation Bands &amp; Action Plan
            </span>
          </div>
          <div className="text-sm font-semibold text-white truncate mt-0.5">
            {advisorInput.propertyLabel}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Buyer / Seller Mode Segmented Toggle */}
          <div
            role="tablist"
            aria-label="Executive Advisor Role Mode"
            className="inline-flex rounded-lg bg-[#0F172A] p-1 border border-slate-700/90"
          >
            <button
              type="button"
              role="tab"
              aria-selected={isBuyer}
              data-testid="advisor-mode-buyer"
              onClick={() => setMode('buyer')}
              className={`min-h-[40px] lg:min-h-[34px] px-3.5 py-1.5 rounded-md text-xs font-extrabold whitespace-nowrap transition-colors ${
                isBuyer
                  ? 'bg-[#C8A661] text-[#0A1628]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              I&apos;m Buying
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isBuyer}
              data-testid="advisor-mode-seller"
              onClick={() => setMode('seller')}
              className={`min-h-[40px] lg:min-h-[34px] px-3.5 py-1.5 rounded-md text-xs font-extrabold whitespace-nowrap transition-colors ${
                !isBuyer
                  ? 'bg-[#C8A661] text-[#0A1628]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              I&apos;m Selling
            </button>
          </div>

          {/* 1-Click Copy Brief */}
          <button
            type="button"
            onClick={handleCopyBrief}
            data-testid="advisor-copy-brief"
            className="min-h-[40px] md:min-h-[36px] px-3.5 py-1.5 rounded-lg border border-slate-700 hover:border-[#C8A661] bg-[#0F172A] hover:bg-[#16233B] text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {copyStatus === 'copied' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-300">Brief Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Copy {isBuyer ? 'Buyer' : 'Seller'} Brief</span>
              </>
            )}
          </button>
        </div>
      </div>

      {copyStatus === 'fallback' && (
        <div
          data-testid="advisor-brief-fallback"
          className="px-4 sm:px-5 py-3 bg-[#0F172A] border-b border-slate-800 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-amber-300 font-semibold">
              Browser clipboard restricted — press Ctrl/Cmd+C to copy your {isBuyer ? 'Buyer' : 'Seller'} Brief:
            </span>
            <button
              type="button"
              onClick={() => setCopyStatus('idle')}
              className="text-slate-400 hover:text-white text-[11px] font-mono uppercase"
            >
              Close
            </button>
          </div>
          <textarea
            readOnly
            rows={5}
            value={isBuyer ? advisory.briefText.buyer : advisory.briefText.seller}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-md bg-[#0A1628] border border-slate-700 p-2.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-[#C8A661]"
          />
        </div>
      )}

      {!hasConfirmedUnderwritingNumbers ? (
        <div className="p-5 sm:p-6 space-y-3" data-testid="advisor-awaiting-financials">
          <div className="rounded-lg border border-[#C8A661]/35 bg-[#0F172A] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#E5C989]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Awaiting Store Financials — Zero-Invention Underwriting</span>
              </span>
              {advisorInput.cleanbiScore !== null && (
                <span className="font-mono text-xs tabular-nums text-slate-300">
                  Synced CLEANBI™ {advisorInput.cleanbiGrade} ({advisorInput.cleanbiScore}/100)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Location intelligence for <strong className="text-white">{advisorInput.propertyLabel}</strong> is locked in. Enter this store&apos;s monthly gross revenue, annual SDE, and monthly rent in the valuation workbench to calculate defensible Low / Mid / High pricing bands, SDE multiple, and SBA 7(a) DSCR — WashBizHub never fabricates store financials.
            </p>
          </div>
          <p className="rounded-lg border border-slate-800 bg-[#0F172A] px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-400">
            {GRAND_STAGE_COMPLIANCE_NOTICE}
          </p>
        </div>
      ) : (
      <div className="p-4 sm:p-5 space-y-5">
        {/* Headline Verdict Banner */}
        <div
          data-testid="advisor-headline-banner"
          className={`rounded-lg border p-4 space-y-2 ${verdictTone.container}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              data-testid="advisor-verdict-badge"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-bold uppercase tracking-wider ${verdictTone.pill}`}
            >
              {isBuyer && advisory.askingVerdict.tone === 'red' ? (
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : isBuyer && advisory.askingVerdict.tone === 'emerald' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isBuyer ? advisory.askingVerdict.label : 'Seller Pricing & Exit Strategy'}
              </span>
            </span>

            {advisorInput.askingPrice > 0 && (
              <span className="text-xs font-mono tabular-nums text-slate-300">
                Active Ask: <strong className="text-white">{fmtUsd(advisorInput.askingPrice)}</strong>
                {' · '}
                SBA Ceiling:{' '}
                <strong className="text-[#E5C989]">
                  {canonicalActive
                    ? advisorInput.canonicalSbaSupport
                      ? fmtUsd(advisorInput.canonicalSbaSupport)
                      : '—'
                    : fmtUsd(advisorInput.maxSbaBankableOffer ?? 0)}
                </strong>
              </span>
            )}
          </div>

          <h3
            data-testid="advisor-headline-text"
            className="text-base sm:text-lg font-extrabold text-white tracking-tight leading-snug"
          >
            {activeHeadline}
          </h3>

          <p className="text-xs text-slate-300 leading-relaxed">
            {isBuyer
              ? advisory.askingVerdict.summary
              : `Position listing at ${fmtUsd(advisory.seller.recommendedListPrice)} to leave negotiation headroom while targeting a clean close near ${fmtUsd(advisory.seller.expectedClosePrice)} (verified ${fmtUsd(advisorInput.annualSde)}/yr SDE).`}
          </p>
        </div>

        {/* 3-Tier Price Strip (Low / Mid / High) + Live Asking Price Spectrum Bar */}
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {tierCardsWithCoincidence.map((card) => (
              <div
                key={card.id}
                data-testid={`advisor-band-${card.id}`}
                className={`rounded-lg p-4 border flex flex-col justify-between gap-2 ${
                  card.featured
                    ? 'bg-[#0F172A] border-[#C8A661]/65 ring-1 ring-[#C8A661]/25'
                    : 'bg-[#0F172A] border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      card.featured ? 'text-[#C8A661]' : 'text-slate-400'
                    }`}
                  >
                    {card.eyebrow}
                  </span>
                  {card.featured && (
                    <span className="px-1.5 py-0.5 rounded bg-[#C8A661]/20 border border-[#C8A661]/45 text-[10px] font-mono font-bold text-[#E5C989]">
                      TARGET
                    </span>
                  )}
                </div>

                <div className="text-2xl font-extrabold font-mono tabular-nums text-white tracking-tight">
                  {fmtUsd(card.price)}
                </div>

                {card.coincideNote && (
                  <p
                    data-testid={`advisor-band-${card.id}-coincide-note`}
                    className="text-[11px] font-semibold text-[#E5C989] leading-relaxed"
                  >
                    {card.coincideNote}
                  </p>
                )}

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {card.rationale}
                </p>
              </div>
            ))}
          </div>

          {/* Visual Range Spectrum with Live Asking Price Pin */}
          <div className="rounded-lg bg-[#0F172A] border border-slate-800 px-4 py-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-300">
                Valuation Spectrum &amp; Asking Price Position
              </span>
              {advisorInput.askingPrice > 0 ? (
                <span className="font-mono tabular-nums text-slate-300">
                  Asking Pin:{' '}
                  <strong className="text-white">{fmtUsd(advisorInput.askingPrice)}</strong> (
                  {advisory.askingVerdict.variancePct >= 0 ? '+' : ''}
                  {advisory.askingVerdict.variancePct.toFixed(1)}% vs Mid)
                </span>
              ) : (
                <span className="font-mono text-slate-500">No asking price entered</span>
              )}
            </div>

            <div className="relative pt-5 pb-3">
              {/* Base Track */}
              <div className="h-2.5 w-full rounded-full bg-slate-800 relative overflow-hidden">
                {/* Highlighted Low-to-High Fair Market Corridor */}
                <div
                  className="absolute top-0 bottom-0 bg-gradient-to-r from-emerald-500/70 via-[#C8A661] to-amber-500/70 rounded-full"
                  style={{
                    left: `${spectrum.lowPct}%`,
                    width: `${Math.max(4, spectrum.highPct - spectrum.lowPct)}%`,
                  }}
                />
              </div>

              {/* Low / Mid / High Tick Dots */}
              <div
                className="absolute top-[18px] -translate-x-1/2 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0F172A]"
                style={{ left: `${spectrum.lowPct}%` }}
                title={
                  advisory.band.low === advisory.band.mid
                    ? `Low/Mid coincide at ${fmtUsd(advisory.band.low)}`
                    : `Low: ${fmtUsd(advisory.band.low)}`
                }
              />
              <div
                className="absolute top-[16px] -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#C8A661] border-2 border-[#0F172A]"
                style={{ left: `${spectrum.midPct}%` }}
                title={
                  advisory.band.low === advisory.band.mid
                    ? `Low/Mid coincide at ${fmtUsd(advisory.band.mid)}`
                    : advisory.band.mid === advisory.band.high
                      ? `Mid/High coincide at ${fmtUsd(advisory.band.mid)}`
                      : `Mid: ${fmtUsd(advisory.band.mid)}`
                }
              />
              <div
                className="absolute top-[18px] -translate-x-1/2 w-3 h-3 rounded-full bg-amber-400 border-2 border-[#0F172A]"
                style={{ left: `${spectrum.highPct}%` }}
                title={
                  advisory.band.mid === advisory.band.high
                    ? `Mid/High coincide at ${fmtUsd(advisory.band.high)}`
                    : `High: ${fmtUsd(advisory.band.high)}`
                }
              />

              {/* Live Asking Price Pin */}
              {spectrum.askPct !== null && (
                <div
                  data-testid="advisor-asking-pin"
                  className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                  style={{ left: `${spectrum.askPct}%` }}
                >
                  <span className="px-1.5 py-0.5 rounded bg-white text-[#0A1628] text-[10px] font-mono font-extrabold tabular-nums shadow whitespace-nowrap">
                    Ask {fmtUsd(advisorInput.askingPrice)}
                  </span>
                  <span className="w-0.5 h-3.5 bg-white" aria-hidden="true" />
                </div>
              )}
            </div>

            {advisory.band.low === advisory.band.mid &&
            advisory.band.mid === advisory.band.high ? (
              <div
                data-testid="advisor-spectrum-legend"
                className="flex items-center justify-center text-[10px] font-mono tabular-nums text-[#E5C989] font-bold"
              >
                <span>
                  Low / Mid / High all coincide at {fmtUsd(advisory.band.low)} — a single
                  anchor, not three separate ones
                </span>
              </div>
            ) : advisory.band.low === advisory.band.mid ? (
              <div
                data-testid="advisor-spectrum-legend"
                className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400"
              >
                <span className="text-[#E5C989] font-bold">
                  Low/Mid coincide at {fmtUsd(advisory.band.low)}
                </span>
                <span>High {fmtUsd(advisory.band.high)}</span>
              </div>
            ) : advisory.band.mid === advisory.band.high ? (
              <div
                data-testid="advisor-spectrum-legend"
                className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400"
              >
                <span>Low {fmtUsd(advisory.band.low)}</span>
                <span className="text-[#E5C989] font-bold">
                  Mid/High coincide at {fmtUsd(advisory.band.mid)}
                </span>
              </div>
            ) : (
              <div
                data-testid="advisor-spectrum-legend"
                className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400"
              >
                <span>Low {fmtUsd(advisory.band.low)}</span>
                <span className="text-[#E5C989] font-bold">
                  Mid {fmtUsd(advisory.band.mid)}
                </span>
                <span>High {fmtUsd(advisory.band.high)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Plain-English Intelligence Cards (2-col desktop, stacked mobile) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left 6 cols: What the Numbers Are Telling You */}
          <div className="lg:col-span-6 rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#C8A661]">
                What the Numbers Are Telling You
              </h4>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {advisory.whatNumbersTellYou.length} Live Signals
              </span>
            </div>

            <ul className="space-y-3">
              {advisory.whatNumbersTellYou.map((bullet) => {
                const st = toneStyles(bullet.tone);
                return (
                  <li key={bullet.id} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-bold text-white">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} aria-hidden="true" />
                        <span>{bullet.title}</span>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold tabular-nums whitespace-nowrap ${st.badge}`}
                      >
                        {bullet.metricTag}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed pl-3.5">
                      {bullet.detail}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right 6 cols: Recommended Structure + Top 3 Action Moves */}
          <div className="lg:col-span-6 space-y-4">
            {/* Recommended Financing / Deal Structure */}
            <div className="rounded-lg bg-[#0F172A] border border-[#C8A661]/45 p-4 space-y-2">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
                <Landmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Recommended Financing / Deal Structure</span>
              </div>
              <div className="text-sm font-bold text-white leading-snug">
                {activeStructure}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {activeStructureRationale}
              </p>
            </div>

            {/* Top 3 Action Moves (Buyer Leverage + Next Steps OR Seller Value Boosters + Objections) */}
            {isBuyer ? (
              <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#C8A661] inline-flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Top Negotiation Leverage &amp; Pre-LOI Moves</span>
                  </h4>
                  <span className="text-[10px] font-mono uppercase text-slate-400">
                    Buyer Playbook
                  </span>
                </div>

                <ul className="space-y-2.5">
                  {advisory.buyer.leveragePoints.slice(0, 3).map((point) => {
                    const st = toneStyles(point.tone);
                    return (
                      <li
                        key={point.id}
                        className="rounded-md bg-[#0A1628] border border-slate-800 p-3 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {point.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold tabular-nums ${st.badge}`}
                          >
                            {point.metricTag}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {point.detail}
                        </p>
                      </li>
                    );
                  })}
                </ul>

                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    3 Concrete Pre-LOI Actions
                  </div>
                  <ol className="space-y-1.5 text-xs text-slate-200">
                    {advisory.buyer.nextSteps.map((step, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="font-mono font-bold text-[#C8A661] shrink-0">
                          0{i + 1}.
                        </span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#C8A661] inline-flex items-center gap-1.5">
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Top 3 Pre-Sale Value Boosters</span>
                  </h4>
                  <span className="text-[10px] font-mono uppercase text-slate-400">
                    Seller Playbook
                  </span>
                </div>

                <ul className="space-y-2.5">
                  {advisory.seller.valueBoosters.map((booster) => {
                    const st = toneStyles(booster.tone);
                    return (
                      <li
                        key={booster.id}
                        className="rounded-md bg-[#0A1628] border border-slate-800 p-3 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            {booster.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold tabular-nums ${st.badge}`}
                          >
                            {booster.metricTag}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {booster.detail}
                        </p>
                      </li>
                    );
                  })}
                </ul>

                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Buyer &amp; SBA Objections to Address Before Listing</span>
                  </div>
                  <ul className="space-y-2">
                    {advisory.seller.buyerObjections.map((obj) => (
                      <li key={obj.id} className="text-xs text-slate-300 leading-relaxed">
                        <strong className="text-white">{obj.title}:</strong> {obj.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>

        <p className="rounded-lg border border-slate-800 bg-[#0F172A] px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-400">
          {GRAND_STAGE_COMPLIANCE_NOTICE}
        </p>
      </div>
      )}
    </section>
  );
}
