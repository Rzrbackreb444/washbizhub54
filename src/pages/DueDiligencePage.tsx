import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Compass,
  Download,
  Droplets,
  ExternalLink,
  FileCheck2,
  FileText,
  Lock,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { GRAND_STAGE_COMPLIANCE_NOTICE } from '../config/brand-constants';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import GrandStageExitsModal from '../components/GrandStageExitsModal';
import BlurredPaywallGate from '../components/BlurredPaywallGate';
import ProPaywallModal, { type UnlockModalTierId } from '../components/ProPaywallModal';
import {
  PlainEnglishMetricGrid,
  PlainEnglishVerdictBox,
} from '../components/PlainEnglishCallout';
import { translateDueDiligenceSummary } from '../engines/plain-english-translator';
import { useActiveDeal } from '../context/ActiveDealContext';
import { useJourneyEntitlements } from '../hooks/useJourneyEntitlements';
import BillingNoticeBanner from '../components/BillingNoticeBanner';
import {
  AUDIT_CATEGORIES,
  AUDIT_CHECKLIST_ITEMS,
  DUE_DILIGENCE_STORAGE_KEY,
  buildDueDiligenceRedlinePack,
  calculateWaterRealityCheck,
  createDefaultAuditState,
  evaluateDueDiligenceAudit,
  getEffectiveItemDeduction,
  type AuditCategoryId,
  type AuditItemStatus,
  type AuditStateMap,
} from '../engines/due-diligence-auditor';
import LeaseRedFlagScorerCard from '../components/LeaseRedFlagScorerCard';
import {
  DEFAULT_LEASE_RED_FLAG_INPUT,
  evaluateLeaseRedFlags,
  type AssignmentClauseRisk,
  type CamPassThroughRisk,
  type DemolitionClauseRisk,
  type HvacRoofLiabilityRisk,
  type PersonalGuaranteeRisk,
} from '../engines/lease-scorer';
import { runWaterBillRevenueAudit } from '../../shared/schemas/underwritingIntel';
import {
  applyPreviewFlagsToAuditState,
  buildFunnelHandoffUrl,
  parseFunnelHandoffParams,
  readFunnelHandoffSession,
  saveFunnelHandoffSession,
} from '../lib/funnel-handoff';

export interface DueDiligencePageProps {
  onNavigate: (path: string) => void;
  userEmail?: string | null;
  isAdmin?: boolean;
}

const CATEGORY_ICONS: Record<AuditCategoryId, typeof FileCheck2> = {
  lease_traps: FileCheck2,
  building_mechanicals: Building2,
  equipment_fleet: Wrench,
  neighborhood_competition: Compass,
  water_pnl_audit: Droplets,
};

const INITIAL_EXPANDED_CATEGORIES: Record<AuditCategoryId, boolean> = {
  lease_traps: true,
  building_mechanicals: true,
  equipment_fleet: true,
  neighborhood_competition: true,
  water_pnl_audit: true,
};

function loadSavedAuditState(): AuditStateMap {
  const defaults = createDefaultAuditState();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(DUE_DILIGENCE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, Partial<AuditStateMap[string]>>;
    const merged: AuditStateMap = { ...defaults };
    for (const item of AUDIT_CHECKLIST_ITEMS) {
      const saved = parsed?.[item.id];
      if (saved && typeof saved === 'object') {
        const status: AuditItemStatus =
          saved.status === 'pass' || saved.status === 'flagged' ? saved.status : 'unverified';
        const customDeductionDollars =
          typeof saved.customDeductionDollars === 'number' &&
          Number.isFinite(saved.customDeductionDollars) &&
          saved.customDeductionDollars >= 0
            ? Math.round(saved.customDeductionDollars)
            : null;
        merged[item.id] = {
          status,
          customDeductionDollars,
          fieldNote: typeof saved.fieldNote === 'string' ? saved.fieldNote.slice(0, 400) : '',
        };
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

function formatMoney(val: number): string {
  return `$${Math.round(val).toLocaleString()}`;
}

export default function DueDiligencePage({
  onNavigate,
  userEmail = null,
  isAdmin = false,
}: DueDiligencePageProps) {
  const {
    syncedLocation,
    simProInput,
    canonicalBovResult,
    levers,
    updateSimProInput,
    setWorkingCapitalReserve,
    setLeaseAndTaxConfirmed,
    setWaterAudit,
  } = useActiveDeal();

  const realEstateIncluded = levers.valueAddChips.includes('real_estate_included');
  const activeLeaseYearsRemaining =
    levers.leaseTerm === '10_plus' ? 12 : levers.leaseTerm === '5_9' ? 7 : 3;

  const initialHandoff = useMemo(() => {
    const session = readFunnelHandoffSession();
    const urlParams =
      typeof window !== 'undefined' ? parseFunnelHandoffParams(window.location.search) : {};
    return {
      ...session,
      ...urlParams,
    };
  }, []);

  const [auditState, setAuditState] = useState<AuditStateMap>(() => {
    const saved = loadSavedAuditState();
    if (initialHandoff.previewFlags && initialHandoff.previewFlags.length > 0) {
      return applyPreviewFlagsToAuditState(saved, initialHandoff.previewFlags);
    }
    return saved;
  });

  const [propertyLabel, setPropertyLabel] = useState<string>(
    () =>
      initialHandoff.address ||
      (canonicalBovResult?.valuationReady ? canonicalBovResult.locationLabel : '') ||
      syncedLocation?.address ||
      simProInput.propertyLabel ||
      ''
  );
  const [askingPrice, setAskingPrice] = useState<number>(
    () =>
      initialHandoff.askingPrice ||
      simProInput.askingPrice ||
      (canonicalBovResult?.valuationReady ? Math.round(canonicalBovResult.asIsTarget) : 0)
  );

  const {
    hasDealDeliverables,
    isAdmin: isJourneyAdmin,
    refresh: refreshEntitlements,
    billingNotice,
  } = useJourneyEntitlements();
  const dealDeliverablesUnlocked = Boolean(isAdmin || isJourneyAdmin || hasDealDeliverables);

  const [activeCategory, setActiveCategory] = useState<AuditCategoryId | 'all'>('all');
  const [expandedCategories, setExpandedCategories] = useState<Record<AuditCategoryId, boolean>>(
    INITIAL_EXPANDED_CATEGORIES
  );
  const [showGrandStageModal, setShowGrandStageModal] = useState(false);
  const [paywallModal, setPaywallModal] = useState<{
    open: boolean;
    featureLabel: string;
    initialTier: UnlockModalTierId;
  }>({
    open: false,
    featureLabel: 'Acquisition Memo & Field Deliverables',
    initialTier: 'acquisition_memo',
  });

  function openDealUnlockModal(
    featureLabel: string,
    initialTier: UnlockModalTierId = 'acquisition_memo'
  ) {
    setPaywallModal({ open: true, featureLabel, initialTier });
  }

  // Category E live metered water-bill reality check
  const [monthlyWaterGallons, setMonthlyWaterGallons] = useState<number>(68_000);
  const [averageVendPrice, setAverageVendPrice] = useState<number>(4.25);
  const [claimedMonthlyGross, setClaimedMonthlyGross] = useState<number>(() =>
    initialHandoff.annualGrossRevenue
      ? Math.round(initialHandoff.annualGrossRevenue / 12)
      : simProInput.monthlyGrossRevenue || 24_000
  );

  // Discipline A live institutional Lease Red-Flag & Dollar Haircut Scorer
  const [leaseAnnualEscalator, setLeaseAnnualEscalator] = useState<number>(
    DEFAULT_LEASE_RED_FLAG_INPUT.annualEscalatorPercent
  );
  const [leaseAssignmentClause, setLeaseAssignmentClause] = useState<AssignmentClauseRisk>(
    DEFAULT_LEASE_RED_FLAG_INPUT.assignmentClause
  );
  const [leaseDemolitionClause, setLeaseDemolitionClause] = useState<DemolitionClauseRisk>(
    DEFAULT_LEASE_RED_FLAG_INPUT.demolitionClause
  );
  const [leaseCamRisk, setLeaseCamRisk] = useState<CamPassThroughRisk>(
    DEFAULT_LEASE_RED_FLAG_INPUT.camPassThroughRisk ?? 'gross_or_capped_5pct'
  );
  const [leaseHvacRisk, setLeaseHvacRisk] = useState<HvacRoofLiabilityRisk>(
    DEFAULT_LEASE_RED_FLAG_INPUT.hvacRoofLiability ?? 'landlord_structural'
  );
  const [leasePgRisk, setLeasePgRisk] = useState<PersonalGuaranteeRisk>(
    DEFAULT_LEASE_RED_FLAG_INPUT.personalGuaranteeRisk ?? 'burn_off_24mo'
  );

  const leaseRedFlagResult = useMemo(
    () =>
      evaluateLeaseRedFlags({
        realEstateIncluded,
        leaseYearsRemaining: activeLeaseYearsRemaining,
        leaseOptionYears: 0,
        rentToRevenuePercent:
          claimedMonthlyGross > 0
            ? Number(((simProInput.monthlyRent / claimedMonthlyGross) * 100).toFixed(1))
            : DEFAULT_LEASE_RED_FLAG_INPUT.rentToRevenuePercent,
        annualEscalatorPercent: leaseAnnualEscalator,
        assignmentClause: leaseAssignmentClause,
        demolitionClause: leaseDemolitionClause,
        camPassThroughRisk: leaseCamRisk,
        hvacRoofLiability: leaseHvacRisk,
        personalGuaranteeRisk: leasePgRisk,
        annualGrossRevenueUsd: claimedMonthlyGross * 12,
        askingPriceUsd: askingPrice,
      }),
    [
      realEstateIncluded,
      activeLeaseYearsRemaining,
      simProInput.monthlyRent,
      claimedMonthlyGross,
      leaseAnnualEscalator,
      leaseAssignmentClause,
      leaseDemolitionClause,
      leaseCamRisk,
      leaseHvacRisk,
      leasePgRisk,
      askingPrice,
    ]
  );

  // Hydrate ActiveDealContext once on mount if URL carried fresh funnel parameters
  useEffect(() => {
    const patch: Partial<typeof simProInput> = {};
    if (initialHandoff.address) patch.propertyLabel = initialHandoff.address;
    if (initialHandoff.askingPrice) patch.askingPrice = initialHandoff.askingPrice;
    if (initialHandoff.annualGrossRevenue) {
      patch.monthlyGrossRevenue = Math.round(initialHandoff.annualGrossRevenue / 12);
    }
    if (initialHandoff.monthlyRent) patch.monthlyRent = initialHandoff.monthlyRent;
    if (initialHandoff.downPaymentPercent) patch.downPaymentPercent = initialHandoff.downPaymentPercent;
    if (initialHandoff.sbaRatePercent) patch.sbaRatePercent = initialHandoff.sbaRatePercent;
    if (Object.keys(patch).length > 0) {
      updateSimProInput(patch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist audit state locally so users don't lose field notes on refresh
  useEffect(() => {
    try {
      window.localStorage.setItem(DUE_DILIGENCE_STORAGE_KEY, JSON.stringify(auditState));
    } catch {
      // Ignore private-mode storage restrictions
    }
  }, [auditState]);

  const summary = useMemo(
    () => evaluateDueDiligenceAudit(auditState, askingPrice),
    [auditState, askingPrice]
  );

  // Sync property address, asking price, and live CapEx deduction to sessionStorage for seamless tab switching
  useEffect(() => {
    saveFunnelHandoffSession({
      address: propertyLabel.trim() || syncedLocation?.address || simProInput.propertyLabel,
      askingPrice,
      annualGrossRevenue: claimedMonthlyGross * 12,
      monthlyRent: simProInput.monthlyRent,
      downPaymentPercent: simProInput.downPaymentPercent,
      sbaRatePercent: simProInput.sbaRatePercent,
      capexDeduction: summary.recommendedCapexDeduction,
      riskScore: summary.riskScore,
      flaggedCount: summary.flaggedCount,
    });
  }, [
    propertyLabel,
    askingPrice,
    claimedMonthlyGross,
    syncedLocation?.address,
    simProInput.propertyLabel,
    simProInput.monthlyRent,
    simProInput.downPaymentPercent,
    simProInput.sbaRatePercent,
    summary.recommendedCapexDeduction,
    summary.riskScore,
    summary.flaggedCount,
  ]);

  const waterCheck = useMemo(
    () =>
      calculateWaterRealityCheck({
        monthlyWaterGallons,
        averageVendPrice,
        claimedMonthlyGross,
      }),
    [monthlyWaterGallons, averageVendPrice, claimedMonthlyGross]
  );

  function setItemStatus(itemId: string, status: AuditItemStatus) {
    setAuditState((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] ?? { status: 'unverified', customDeductionDollars: null, fieldNote: '' }),
        status,
      },
    }));
  }

  function setItemDeduction(itemId: string, rawValue: string) {
    const cleaned = rawValue.replace(/[^0-9]/g, '');
    const parsed = cleaned === '' ? null : Math.min(2_000_000, Math.max(0, Number(cleaned)));
    setAuditState((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] ?? { status: 'flagged', customDeductionDollars: null, fieldNote: '' }),
        customDeductionDollars: parsed,
      },
    }));
  }

  function resetItemDeduction(itemId: string) {
    setAuditState((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] ?? { status: 'flagged', customDeductionDollars: null, fieldNote: '' }),
        customDeductionDollars: null,
      },
    }));
  }

  function setItemNote(itemId: string, note: string) {
    setAuditState((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] ?? { status: 'unverified', customDeductionDollars: null, fieldNote: '' }),
        fieldNote: note.slice(0, 400),
      },
    }));
  }

  function toggleCategoryExpanded(catId: AuditCategoryId) {
    setExpandedCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
  }

  function handleSelectCategoryFilter(next: AuditCategoryId | 'all') {
    setActiveCategory(next);
    if (next !== 'all') {
      setExpandedCategories((prev) => ({ ...prev, [next]: true }));
    }
  }

  const allVisibleExpanded = useMemo(() => {
    const cats =
      activeCategory === 'all'
        ? AUDIT_CATEGORIES
        : AUDIT_CATEGORIES.filter((c) => c.id === activeCategory);
    return cats.every((c) => expandedCategories[c.id]);
  }, [activeCategory, expandedCategories]);

  function handleToggleExpandAll() {
    const nextValue = !allVisibleExpanded;
    setExpandedCategories({
      lease_traps: nextValue,
      building_mechanicals: nextValue,
      equipment_fleet: nextValue,
      neighborhood_competition: nextValue,
      water_pnl_audit: nextValue,
    });
  }

  function handleApplyWaterCheckToAudit() {
    const varianceDollarImpact = Math.max(
      15_000,
      Math.round(Math.max(0, claimedMonthlyGross - waterCheck.impliedMonthlyGross) * 12 * 0.35 * 3.5)
    );
    setAuditState((prev) => ({
      ...prev,
      fin_water_variance: {
        status: waterCheck.exceedsWarningThreshold ? 'flagged' : 'pass',
        customDeductionDollars: waterCheck.exceedsWarningThreshold ? varianceDollarImpact : null,
        fieldNote: waterCheck.exceedsWarningThreshold
          ? `Water meter implies ${formatMoney(waterCheck.impliedMonthlyGross)}/mo vs ${formatMoney(
              claimedMonthlyGross
            )}/mo claimed (${waterCheck.variancePercent}% overstated).`
          : `Water meter supports ~${formatMoney(waterCheck.impliedMonthlyGross)}/mo (${waterCheck.estimatedMonthlyLoads.toLocaleString()} loads/mo).`,
      },
    }));
    if (monthlyWaterGallons > 0 && averageVendPrice > 0) {
      const syncedWaterAudit = runWaterBillRevenueAudit({
        monthlyWaterSpend: Math.round((monthlyWaterGallons / 1_000) * 12),
        monthlyUsage: monthlyWaterGallons,
        unit: 'gallons',
        avgVendPrice: averageVendPrice,
        avgGallonsPerTurn: 24,
        statedMonthlyRevenue: claimedMonthlyGross > 0 ? claimedMonthlyGross : undefined,
      });
      setWaterAudit(syncedWaterAudit);
    }
  }

  function handleApplyToDealAnalyzer() {
    const adjusted = Math.max(25_000, summary.adjustedOfferPrice);
    updateSimProInput({
      askingPrice: adjusted,
      propertyLabel: propertyLabel.trim() || simProInput.propertyLabel,
      monthlyGrossRevenue: claimedMonthlyGross > 0 ? claimedMonthlyGross : simProInput.monthlyGrossRevenue,
    });
    if (summary.recommendedCapexDeduction > 0) {
      setWorkingCapitalReserve(
        Math.min(100_000, Math.max(15_000, Math.round(summary.recommendedCapexDeduction * 0.45)))
      );
    }
    if (
      auditState.lease_term_sub_10?.status === 'pass' &&
      auditState.fin_tax_returns?.status === 'pass'
    ) {
      setLeaseAndTaxConfirmed(true);
    }

    const targetUrl = buildFunnelHandoffUrl('/deal-analyzer', {
      address: propertyLabel.trim() || syncedLocation?.address || simProInput.propertyLabel,
      askingPrice: adjusted,
      annualGrossRevenue:
        claimedMonthlyGross > 0 ? claimedMonthlyGross * 12 : simProInput.monthlyGrossRevenue * 12,
      monthlyRent: simProInput.monthlyRent,
      downPaymentPercent: simProInput.downPaymentPercent,
      sbaRatePercent: simProInput.sbaRatePercent,
      capexDeduction: summary.recommendedCapexDeduction,
      originalAskingPrice: askingPrice,
      riskScore: summary.riskScore,
      flaggedCount: summary.flaggedCount,
      ddAdjusted: true,
    });
    onNavigate(targetUrl);
  }

  function handleResetChecklist() {
    setAuditState(createDefaultAuditState());
  }

  function handlePrintClipboard() {
    if (!dealDeliverablesUnlocked) {
      openDealUnlockModal('Printable 19-Point Field & Lease Dossier PDF', 'acquisition_memo');
      return;
    }
    window.print();
  }

  const visibleCategories =
    activeCategory === 'all'
      ? AUDIT_CATEGORIES
      : AUDIT_CATEGORIES.filter((cat) => cat.id === activeCategory);

  const riskBarTone =
    summary.verdict === 'WALK_AWAY'
      ? 'bg-rose-600'
      : summary.verdict === 'RETRADE_HEAVILY'
        ? 'bg-amber-500'
        : summary.verdict === 'NEGOTIATE_CREDITS'
          ? 'bg-[#C8A661]'
          : 'bg-emerald-500';

  const verdictCardTone =
    summary.verdict === 'WALK_AWAY'
      ? 'border-rose-300 bg-rose-50 text-rose-950'
      : summary.verdict === 'RETRADE_HEAVILY'
        ? 'border-amber-300 bg-amber-50 text-amber-950'
        : summary.verdict === 'NEGOTIATE_CREDITS'
          ? 'border-[#C8A661]/50 bg-[#FDFBF5] text-[#0A1628]'
          : 'border-emerald-200 bg-emerald-50/70 text-emerald-950';

  const ddPlain = useMemo(
    () =>
      translateDueDiligenceSummary({
        propertyLabel: propertyLabel || syncedLocation?.address || 'Subject Laundromat',
        askingPrice: summary.askingPrice,
        adjustedOfferPrice: summary.adjustedOfferPrice,
        recommendedCapexDeduction: summary.recommendedCapexDeduction,
        riskScore: summary.riskScore,
        flaggedCount: summary.flaggedCount,
        dealBreakerCount: summary.dealBreakerCount,
        waterVariancePercent: waterCheck.variancePercent,
        waterExceedsWarning: waterCheck.exceedsWarningThreshold,
      }),
    [propertyLabel, syncedLocation?.address, summary, waterCheck]
  );

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#0A1628] flex flex-col">
      <div className="no-print">
        <Header
          activePath="/due-diligence"
          onNavigate={onNavigate}
          userEmail={userEmail}
          isAdmin={isAdmin}
        />
      </div>
      <div className="no-print">
        <BillingNoticeBanner notice={billingNotice} />
      </div>

      {/* Main printable root */}
      <main className="due-diligence-print-root flex-1 pb-24 lg:pb-0">
        {/* COHESIVE EXECUTIVE SUMMARY DOSSIER HEADER */}
        <section
          aria-labelledby="due-diligence-heading"
          className="bg-[#0A1628] text-white border-b border-slate-800"
        >
          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-3xl space-y-2">
                <p className="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-[#C8A661]">
                  Institutional Underwriting Dossier &middot; 19-Point Field &amp; Lease Ledger
                </p>
                <h1
                  id="due-diligence-heading"
                  className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white text-balance"
                >
                  Laundromat Due-Diligence &amp; Retrade Dossier
                </h1>
                <p className="text-sm leading-relaxed text-slate-300 max-w-2xl">
                  Audit all five acquisition disciplines before waiving contingencies. Every flagged defect calculates recommended CapEx deductions, negotiation scripts, and an SBA-ready retrade target in real time.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 no-print shrink-0">
                <button
                  type="button"
                  onClick={handlePrintClipboard}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#11223D] px-4 py-2 text-xs sm:text-sm font-bold text-white transition hover:border-slate-500 hover:bg-[#182E50] whitespace-nowrap cursor-pointer"
                >
                  {dealDeliverablesUnlocked ? (
                    <Printer className="h-4 w-4 text-[#C8A661]" />
                  ) : (
                    <Lock className="h-4 w-4 text-[#C8A661]" />
                  )}
                  <span>
                    {dealDeliverablesUnlocked
                      ? 'Print Dossier PDF'
                      : 'Unlock Printable PDF ($129)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyToDealAnalyzer}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-[#C8A661] px-4 py-2 text-xs sm:text-sm font-extrabold text-[#0A1628] transition hover:bg-[#d8b873] whitespace-nowrap cursor-pointer"
                >
                  <Calculator className="h-4 w-4" />
                  <span>Send Adjusted Offer to Deal Analyzer</span>
                </button>
              </div>
            </div>

            {/* Unified Subject Asset Bar + 4-Metric Executive KPI Strip */}
            <div className="rounded-xl border border-slate-800 bg-[#0F1D33] overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 border-b border-slate-800">
                <div className="lg:col-span-5">
                  <label
                    htmlFor="dd-property-label"
                    className="block text-[11px] font-mono font-semibold text-slate-400"
                  >
                    Subject Property Address or Deal Label
                  </label>
                  <input
                    id="dd-property-label"
                    type="text"
                    value={propertyLabel}
                    onChange={(e) => setPropertyLabel(e.target.value)}
                    placeholder="e.g., 1420 Main St, Columbus, OH 43215"
                    className="mt-1.5 w-full min-h-[40px] rounded-lg border border-slate-700 bg-[#0A1628] px-3 py-2 text-sm font-semibold text-white placeholder:text-slate-500 outline-none focus:border-[#C8A661]"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label
                    htmlFor="dd-asking-price"
                    className="block text-[11px] font-mono font-semibold text-slate-400"
                  >
                    Seller Asking Price ($)
                  </label>
                  <input
                    id="dd-asking-price"
                    type="number"
                    min={0}
                    step={5000}
                    value={askingPrice}
                    onChange={(e) => setAskingPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1.5 w-full min-h-[40px] rounded-lg border border-slate-700 bg-[#0A1628] px-3 py-2 font-mono text-sm font-bold text-white outline-none focus:border-[#C8A661] tabular-nums"
                  />
                </div>
                <div className="lg:col-span-4 flex flex-col justify-between rounded-lg border border-slate-800 bg-[#0A1628]/90 px-3.5 py-2.5">
                  <span className="text-[11px] font-mono font-semibold text-slate-400">
                    CLEANBI™ Location Baseline
                  </span>
                  {syncedLocation ? (
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-mono font-bold text-white tabular-nums">
                        {syncedLocation.score > 0
                          ? `Grade ${syncedLocation.grade} (${syncedLocation.score}/100)`
                          : 'Grade pending full inputs'}{' '}
                        &middot;{' '}
                        {syncedLocation.competitorsWithin1_5Miles === null
                          ? 'rivals not scanned'
                          : `${syncedLocation.competitorsWithin1_5Miles} nearby rivals`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('/')}
                        className="shrink-0 font-bold text-[#C8A661] hover:underline no-print cursor-pointer"
                      >
                        Re-Grade
                      </button>
                    </div>
                  ) : (
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-300">No address graded yet</span>
                      <button
                        type="button"
                        onClick={() => onNavigate('/')}
                        className="shrink-0 font-bold text-[#C8A661] hover:underline no-print cursor-pointer"
                      >
                        Run Free CLEANBI™ →
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 4-Metric Executive Dossier KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800 bg-[#0A1628]/60">
                <div className="px-4 py-3">
                  <div className="text-[11px] font-medium text-slate-400">Inspection Coverage</div>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="font-mono text-lg font-extrabold text-white tabular-nums">
                      {summary.verifiedCount}/{summary.totalItems}
                    </span>
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      ({summary.completionPercent}%)
                    </span>
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] font-medium text-slate-400">Underwriting Risk Index</div>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span
                      className={`font-mono text-lg font-extrabold tabular-nums ${
                        summary.verdict === 'WALK_AWAY'
                          ? 'text-rose-400'
                          : summary.verdict === 'RETRADE_HEAVILY'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {summary.riskScore}/100
                    </span>
                    <span className="text-xs text-slate-400">
                      {summary.flaggedCount} flagged
                      {summary.dealBreakerCount > 0 ? ` · ${summary.dealBreakerCount} critical` : ''}
                    </span>
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] font-medium text-slate-400">Flagged CapEx Deduction</div>
                  <div className="mt-0.5 font-mono text-lg font-extrabold text-rose-400 tabular-nums">
                    -{formatMoney(summary.recommendedCapexDeduction)}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] font-medium text-slate-400">Adjusted Target Offer</div>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="font-mono text-lg font-extrabold text-[#C8A661] tabular-nums">
                      {formatMoney(summary.adjustedOfferPrice)}
                    </span>
                    {summary.priceReductionPercent > 0 && (
                      <span className="text-xs font-mono text-slate-400 tabular-nums">
                        (-{summary.priceReductionPercent}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Print-only Clipboard Header */}
        <div className="hidden print:block border-b-2 border-slate-900 pb-3 mb-4 px-2 pt-2">
          <div className="flex items-baseline justify-between">
            <div>
              <h2 className="text-xl font-black text-black">
                WashBizHub &middot; Institutional Field &amp; Lease Due-Diligence Dossier
              </h2>
              <p className="text-xs text-slate-700 mt-0.5">
                Property: {propertyLabel || '________________________________________'} &middot;
                Asking Price: {formatMoney(askingPrice)} &middot; Adjusted Offer:{' '}
                {formatMoney(summary.adjustedOfferPrice)} &middot; Risk Index: {summary.riskScore}/100
              </p>
            </div>
            <p className="text-[11px] font-mono text-slate-600">washbizhub.com/due-diligence</p>
          </div>
        </div>

        {/* MAIN WORKSPACE */}
        <section className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
          {/* Sleek Segmented Filter & Ledger Controls Bar */}
          <div className="mb-6 flex flex-col xl:flex-row xl:items-center justify-between gap-3 no-print">
            <div
              role="tablist"
              aria-label="Filter inspection disciplines"
              className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white border border-slate-200"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeCategory === 'all'}
                onClick={() => handleSelectCategoryFilter('all')}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  activeCategory === 'all'
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-50'
                }`}
              >
                All 5 Disciplines ({AUDIT_CHECKLIST_ITEMS.length})
              </button>
              {AUDIT_CATEGORIES.map((cat) => {
                const catStat = summary.categorySummaries.find((s) => s.categoryId === cat.id);
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectCategoryFilter(cat.id)}
                    className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#0A1628] text-white'
                        : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-50'
                    }`}
                  >
                    <span>
                      {cat.letter}. {cat.shortTitle}
                    </span>
                    {catStat && catStat.flaggedCount > 0 && (
                      <span
                        className={`ml-1.5 font-mono tabular-nums ${
                          active ? 'text-[#C8A661]' : 'text-rose-600'
                        }`}
                      >
                        {catStat.flaggedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:text-[#0A1628] whitespace-nowrap cursor-pointer"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    allVisibleExpanded ? 'rotate-180' : ''
                  }`}
                />
                <span>{allVisibleExpanded ? 'Collapse Panels' : 'Expand All Panels'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetChecklist}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:text-[#0A1628] whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Ledger</span>
              </button>
            </div>
          </div>

          {/* Plain-English Underwriting Brief */}
          <div className="mb-6 space-y-4 no-print">
            <PlainEnglishVerdictBox
              eyebrow="What Your Field Audit Means in Plain English"
              verdictLabel={ddPlain.verdictLabel}
              tone={ddPlain.tone}
              verdictText={ddPlain.plainEnglishVerdict}
              exactNextMove={ddPlain.exactNextMove}
              testId="due-diligence-plain-english-verdict"
            />
            <PlainEnglishMetricGrid
              title="Plain-English Breakdown of Your Risk Score, CapEx Deductions & Water Check"
              subtitle="Updates live as you mark checkpoints Verified Clean, Flagged Risk, or Deal-Breaker."
              metrics={ddPlain.metrics}
              testId="due-diligence-plain-english-grid"
            />
          </div>

          {/* TWO-COLUMN INSTITUTIONAL WORKSPACE: 8-COL AUDIT LEDGER + 4-COL STICKY DOSSIER */}
          <div className="grid grid-cols-1 gap-7 lg:grid-cols-12 items-start">
            {/* Left 8 Columns: 5 Expandable Inspection Panels */}
            <div className="space-y-4 lg:col-span-8">
              {visibleCategories.map((category) => {
                const CategoryIcon = CATEGORY_ICONS[category.id];
                const items = AUDIT_CHECKLIST_ITEMS.filter((i) => i.categoryId === category.id);
                const catStat = summary.categorySummaries.find((s) => s.categoryId === category.id)!;
                const isExpanded = expandedCategories[category.id];
                const completionPct =
                  catStat.totalItems > 0
                    ? Math.round((catStat.verifiedCount / catStat.totalItems) * 100)
                    : 0;

                return (
                  <section
                    key={category.id}
                    data-testid={`dd-panel-${category.id}`}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden print:break-inside-avoid-page print:rounded-none print:border-slate-400"
                  >
                    {/* High-Contrast Expandable Inspection Panel Header */}
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleCategoryExpanded(category.id)}
                      className="w-full text-left px-5 py-4 bg-[#0F1D33] hover:bg-[#142542] text-white transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer print:bg-white print:text-black print:border-b print:border-slate-300"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#1B365D] border border-white/10 text-[#C8A661] font-mono text-xs font-extrabold">
                          {category.letter}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <CategoryIcon className="h-4 w-4 text-[#2BB5B2] shrink-0 no-print" />
                            <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-white print:text-black truncate">
                              {category.title}
                            </h2>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-300 print:text-slate-600 line-clamp-1">
                            {category.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="text-left sm:text-right font-mono text-xs tabular-nums">
                          <div className="flex items-center gap-2 text-slate-200 print:text-black">
                            <span className="font-bold">
                              {catStat.verifiedCount}/{catStat.totalItems} audited
                            </span>
                            {catStat.flaggedCount > 0 && (
                              <>
                                <span aria-hidden="true" className="text-slate-500">
                                  &middot;
                                </span>
                                <span className="font-bold text-rose-400 print:text-rose-700">
                                  {catStat.flaggedCount} flagged
                                </span>
                              </>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <div className="w-20 h-1.5 rounded-full bg-slate-700 overflow-hidden no-print">
                              <div
                                className={`h-full transition-all ${
                                  catStat.dealBreakerCount > 0
                                    ? 'bg-rose-500'
                                    : catStat.flaggedCount > 0
                                      ? 'bg-amber-400'
                                      : 'bg-emerald-400'
                                }`}
                                style={{ width: `${completionPct}%` }}
                              />
                            </div>
                            {catStat.deductionDollars > 0 ? (
                              <span className="text-[11px] font-bold text-rose-300 print:text-rose-700">
                                -{formatMoney(catStat.deductionDollars)}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">{completionPct}%</span>
                            )}
                          </div>
                        </div>
                        <ChevronDown
                          className={`h-4 w-4 text-slate-400 shrink-0 transition-transform no-print ${
                            isExpanded ? 'rotate-180 text-[#C8A661]' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {/* Expandable Panel Body (always visible in print) */}
                    <div className={isExpanded ? 'block' : 'hidden print:block'}>
                      {/* Category A Institutional 7-Clause Lease Red-Flag & Dollar Haircut Scorer */}
                      {category.id === 'lease_traps' && (
                        <div className="border-b border-slate-200 bg-[#F8FAFC] p-4 no-print">
                          <LeaseRedFlagScorerCard
                            realEstateIncluded={realEstateIncluded}
                            annualEscalatorPercent={leaseAnnualEscalator}
                            onAnnualEscalatorChange={setLeaseAnnualEscalator}
                            assignmentClause={leaseAssignmentClause}
                            onAssignmentClauseChange={setLeaseAssignmentClause}
                            demolitionClause={leaseDemolitionClause}
                            onDemolitionClauseChange={setLeaseDemolitionClause}
                            camPassThroughRisk={leaseCamRisk}
                            onCamPassThroughChange={setLeaseCamRisk}
                            hvacRoofLiability={leaseHvacRisk}
                            onHvacRoofLiabilityChange={setLeaseHvacRisk}
                            personalGuaranteeRisk={leasePgRisk}
                            onPersonalGuaranteeChange={setLeasePgRisk}
                            propertyAddress={propertyLabel || 'Subject Commercial Laundromat'}
                            result={leaseRedFlagResult}
                          />
                        </div>
                      )}

                      {/* Category E Integrated Water-Meter Cross-Check Workbench */}
                      {category.id === 'water_pnl_audit' && (
                        <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-4 no-print space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#1B365D]">
                                Metered Water-Bill Cross-Check Workbench
                              </p>
                              <p className="text-xs text-slate-600">
                                Cross-verify seller-claimed gross against 12-month municipal water/sewer gallons.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={handleApplyWaterCheckToAudit}
                              className="min-h-[36px] rounded-lg bg-[#0A1628] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#1B365D] whitespace-nowrap cursor-pointer"
                            >
                              Apply Result to E2
                            </button>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Avg Monthly Water (Gallons)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step={1000}
                                value={monthlyWaterGallons}
                                onChange={(e) =>
                                  setMonthlyWaterGallons(Math.max(0, Number(e.target.value) || 0))
                                }
                                className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm font-bold text-[#0A1628] tabular-nums outline-none focus:border-[#0A1628]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Avg Washer Vend Price ($)
                              </label>
                              <input
                                type="number"
                                min={1}
                                step={0.25}
                                value={averageVendPrice}
                                onChange={(e) =>
                                  setAverageVendPrice(Math.max(1, Number(e.target.value) || 1))
                                }
                                className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm font-bold text-[#0A1628] tabular-nums outline-none focus:border-[#0A1628]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Seller Claimed Gross ($/mo)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step={500}
                                value={claimedMonthlyGross}
                                onChange={(e) =>
                                  setClaimedMonthlyGross(Math.max(0, Number(e.target.value) || 0))
                                }
                                className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm font-bold text-[#0A1628] tabular-nums outline-none focus:border-[#0A1628]"
                              />
                            </div>
                          </div>

                          <BlurredPaywallGate
                            unlocked={dealDeliverablesUnlocked}
                            eyebrow="Door 1 Deliverable · Water-Bill Variance Audit"
                            title="Unlock Metered Water-Bill Revenue Variance Breakdown"
                            description="Reveal exact implied monthly revenue, overstated-gross variance %, and CapEx price deduction math tied to this store's water bill."
                            upgradeCreditNote="100% Upgrade Credit: Apply your full $129 Acquisition Memo toward Operator Pro within 30 days."
                            minHeightClass="min-h-[140px]"
                            actions={[
                              {
                                label: 'Unlock Memo — $129',
                                onClick: () =>
                                  openDealUnlockModal(
                                    'Water-Bill Revenue Variance Breakdown & Acquisition Memo',
                                    'acquisition_memo'
                                  ),
                                variant: 'gold',
                              },
                              {
                                label: 'Operator Pro — $149/mo',
                                onClick: () =>
                                  openDealUnlockModal(
                                    'Unlimited Water-Bill Audits & Operator Pro',
                                    'pro_monthly'
                                  ),
                                variant: 'outline',
                              },
                            ]}
                          >
                            <div
                              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                                waterCheck.exceedsWarningThreshold
                                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              }`}
                            >
                              <div className="font-medium">
                                Implied Gross:{' '}
                                <span className="font-mono font-extrabold tabular-nums">
                                  {formatMoney(waterCheck.impliedMonthlyGross)}/mo
                                </span>{' '}
                                ({waterCheck.estimatedMonthlyLoads.toLocaleString()} est. wash cycles)
                              </div>
                              <div className="font-mono font-extrabold tabular-nums">
                                {waterCheck.exceedsWarningThreshold
                                  ? `WARNING: ${waterCheck.variancePercent}% Overstated`
                                  : waterCheck.variancePercent > 0
                                    ? `${waterCheck.variancePercent}% Variance (Within Tolerance)`
                                    : 'Water Supports Claimed Gross'}
                              </div>
                            </div>
                          </BlurredPaywallGate>
                        </div>
                      )}

                      {/* Institutional Audit Ledger Rows */}
                      <div className="divide-y divide-slate-200">
                        {items.map((item) => {
                          const state = auditState[item.id] ?? {
                            status: 'unverified' as AuditItemStatus,
                            customDeductionDollars: null,
                            fieldNote: '',
                          };
                          const isFlagged = state.status === 'flagged';
                          const isPassed = state.status === 'pass';
                          const isDealBreaker = item.severity === 'deal_breaker';
                          const effectiveDeduction = getEffectiveItemDeduction(item, state);
                          const hasCustomDeduction = state.customDeductionDollars !== null;

                          const statusPillLabel = isPassed
                            ? 'Verified Clean'
                            : isFlagged
                              ? isDealBreaker
                                ? 'Deal-Breaker'
                                : 'Flagged Risk'
                              : 'Pending Review';

                          const statusPillClasses = isPassed
                            ? 'text-emerald-700'
                            : isFlagged
                              ? isDealBreaker
                                ? 'text-rose-700'
                                : 'text-amber-700'
                              : 'text-slate-400';

                          return (
                            <div
                              key={item.id}
                              data-testid={`dd-ledger-row-${item.code.toLowerCase()}`}
                              className={`transition-colors print:py-2 ${
                                isFlagged
                                  ? isDealBreaker
                                    ? 'bg-rose-50/35 print:bg-white'
                                    : 'bg-amber-50/30 print:bg-white'
                                  : isPassed
                                    ? 'bg-emerald-50/20 print:bg-white'
                                    : 'bg-white hover:bg-slate-50/50'
                              }`}
                            >
                              {/* Compact Primary Ledger Row */}
                              <div className="px-5 py-4 flex flex-col gap-3.5 md:flex-row md:items-start md:justify-between">
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                    <span className="hidden print:inline-block h-3.5 w-3.5 border border-black mr-1 align-middle" />
                                    <span className="font-mono font-extrabold text-[#0A1628] tabular-nums">
                                      {item.code}
                                    </span>
                                    <span aria-hidden="true" className="text-slate-300">
                                      &middot;
                                    </span>
                                    <span
                                      className={`font-semibold ${
                                        isDealBreaker
                                          ? 'text-rose-700'
                                          : item.severity === 'major'
                                            ? 'text-amber-700'
                                            : 'text-slate-500'
                                      }`}
                                    >
                                      {isDealBreaker
                                        ? 'Deal-Breaker Tier'
                                        : item.severity === 'major'
                                          ? 'Major Risk'
                                          : 'Moderate Risk'}
                                    </span>
                                    <span aria-hidden="true" className="text-slate-300">
                                      &middot;
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                      Std CapEx {formatMoney(item.defaultDeductionDollars)}
                                    </span>
                                    <span aria-hidden="true" className="text-slate-300 no-print">
                                      &middot;
                                    </span>
                                    <span
                                      className={`text-[11px] font-bold no-print ${statusPillClasses}`}
                                    >
                                      {statusPillLabel}
                                      {isFlagged && (
                                        <span className="font-mono tabular-nums ml-1">
                                          (-{formatMoney(effectiveDeduction)})
                                        </span>
                                      )}
                                    </span>
                                  </div>

                                  <h3 className="text-sm font-extrabold text-[#0A1628] leading-snug">
                                    {item.title}
                                  </h3>

                                  <p className="text-xs leading-relaxed text-slate-600">
                                    <span className="font-semibold text-slate-800">Verify:</span>{' '}
                                    {item.fieldCheckPrompt}
                                  </p>
                                  <p className="text-xs leading-relaxed text-slate-500">
                                    <span className="font-semibold text-rose-700">Threshold:</span>{' '}
                                    {item.redFlagCriteria}
                                  </p>

                                  {/* Print-only status & blank field note line */}
                                  <div className="hidden print:block pt-1.5 text-[11px] text-slate-800">
                                    Status: {isPassed ? '[X] VERIFIED CLEAN' : '[ ] VERIFIED CLEAN'}{' '}
                                    &nbsp;&nbsp;
                                    {isFlagged
                                      ? `[X] ${isDealBreaker ? 'DEAL-BREAKER' : 'FLAGGED RISK'} (-${formatMoney(
                                          effectiveDeduction
                                        )})`
                                      : '[ ] FLAGGED ($________)'}
                                    <div className="mt-1 border-b border-dotted border-slate-500 pb-0.5">
                                      Evidence / Notes: {state.fieldNote || ''}
                                    </div>
                                  </div>
                                </div>

                                {/* Sleek Interactive Status Segmented Control (Verified Clean | Flagged Risk / Deal-Breaker) */}
                                <div
                                  role="group"
                                  aria-label={`Inspection status for ${item.code} ${item.title}`}
                                  className="grid w-full grid-cols-2 sm:w-auto sm:inline-flex shrink-0 items-center gap-1.5 sm:gap-1 rounded-lg bg-slate-100 p-1.5 sm:p-1 self-start no-print"
                                >
                                  <button
                                    type="button"
                                    aria-pressed={isPassed}
                                    onClick={() =>
                                      setItemStatus(item.id, isPassed ? 'unverified' : 'pass')
                                    }
                                    className={`min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 sm:py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                                      isPassed
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : 'text-slate-700 hover:bg-white hover:text-emerald-700'
                                    }`}
                                  >
                                    <CheckCircle2 className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                                    <span>Verified Clean</span>
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={isFlagged}
                                    onClick={() =>
                                      setItemStatus(item.id, isFlagged ? 'unverified' : 'flagged')
                                    }
                                    className={`min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 sm:py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                                      isFlagged
                                        ? isDealBreaker
                                          ? 'bg-rose-600 text-white shadow-xs'
                                          : 'bg-amber-600 text-white shadow-xs'
                                        : isDealBreaker
                                          ? 'text-slate-700 hover:bg-white hover:text-rose-700'
                                          : 'text-slate-700 hover:bg-white hover:text-amber-700'
                                    }`}
                                  >
                                    <AlertTriangle className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                                    <span>{isDealBreaker ? 'Deal-Breaker' : 'Flagged Risk'}</span>
                                  </button>
                                </div>
                              </div>

                              {/* Compact Inline CapEx & Evidence Drawer (opens smoothly ONLY when flagged) */}
                              {isFlagged && (
                                <div
                                  data-testid={`dd-evidence-drawer-${item.code.toLowerCase()}`}
                                  className="border-t border-rose-200/80 bg-[#F8FAFC] px-5 py-3.5 no-print space-y-3"
                                >
                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                    <div className="sm:col-span-4">
                                      <div className="flex items-center justify-between gap-2">
                                        <label
                                          htmlFor={`deduction-${item.id}`}
                                          className="block text-[11px] font-bold text-rose-800"
                                        >
                                          CapEx / Retrade Deduction ($)
                                        </label>
                                        {hasCustomDeduction && (
                                          <button
                                            type="button"
                                            onClick={() => resetItemDeduction(item.id)}
                                            className="text-[10px] font-semibold text-slate-500 hover:text-[#0A1628] underline cursor-pointer"
                                          >
                                            Reset std
                                          </button>
                                        )}
                                      </div>
                                      <input
                                        id={`deduction-${item.id}`}
                                        type="number"
                                        min={0}
                                        step={500}
                                        value={
                                          state.customDeductionDollars !== null
                                            ? state.customDeductionDollars
                                            : item.defaultDeductionDollars
                                        }
                                        onChange={(e) => setItemDeduction(item.id, e.target.value)}
                                        className="mt-1 w-full min-h-[36px] rounded-lg border border-rose-200 bg-white px-3 py-1.5 font-mono text-sm font-extrabold text-rose-900 tabular-nums outline-none focus:border-rose-500"
                                      />
                                    </div>
                                    <div className="sm:col-span-8">
                                      <label
                                        htmlFor={`evidence-${item.id}`}
                                        className="block text-[11px] font-bold text-slate-700"
                                      >
                                        Field Evidence (Clause Section, Serial #, Contractor Quote)
                                      </label>
                                      <input
                                        id={`evidence-${item.id}`}
                                        type="text"
                                        value={state.fieldNote}
                                        onChange={(e) => setItemNote(item.id, e.target.value)}
                                        placeholder="e.g., Lease Sec 14.2 60-day demolition right; boiler heat exchanger leaking..."
                                        className="mt-1 w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#0A1628] placeholder:text-slate-400 outline-none focus:border-[#0A1628]"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex items-start justify-between gap-3 pt-2 border-t border-slate-200 text-xs text-slate-700">
                                    <p className="leading-relaxed">
                                      <span className="font-bold text-[#0A1628]">
                                        Recommended Remedy:
                                      </span>{' '}
                                      {item.remedySummary}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                );
              })}

              {/* Operator Second Opinion Callout */}
              <div className="rounded-xl border border-slate-800 bg-[#0A1628] p-6 text-white no-print">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="max-w-xl space-y-1.5">
                    <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[#C8A661]">
                      Operator Second Opinion &middot; Field Inspection &amp; Virtual Deal Review
                    </p>
                    <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                      Want a 3-Generation Operator to Audit Your Lease, Utility Bills &amp; Equipment Mix Before You Wire Earnest Money?
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-300">
                      Unlock an institutional $129 CLEANBI™ Acquisition Memo for lender-ready underwriting, or request a Virtual Deal Review to decode serial plates, spot hidden lease traps, and structure your retrade.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        openDealUnlockModal(
                          'Acquisition Memo & Field Inspection Pack',
                          'acquisition_memo'
                        )
                      }
                      className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#C8A661] px-4 py-2 text-xs font-extrabold text-[#0A1628] transition hover:bg-[#d8b873] whitespace-nowrap cursor-pointer"
                    >
                      <FileText className="h-4 w-4" />
                      <span>Order $129 Acquisition Memo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/contact')}
                      className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#11223D] px-4 py-2 text-xs font-bold text-white transition hover:border-slate-500 whitespace-nowrap cursor-pointer"
                    >
                      <span>Request Virtual Deal Review</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Walking Away From a Bad Deal? Grand Stage Exits Banner */}
              <div
                className={`rounded-xl border p-6 no-print ${
                  summary.shouldTriggerWalkAwayBanner
                    ? 'border-rose-300 bg-rose-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="max-w-xl space-y-1">
                    <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[#1B365D]">
                      Grand Stage Exits &middot; Off-Market Buyer Match
                    </p>
                    <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#0A1628]">
                      Walking Away From a Bad Deal?
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Never force a lease or P&amp;L to pencil when the numbers fail SBA standards. Share your target state, budget, and timeline with Nick at Grand Stage Exits to receive vetted laundromats backed by lender-ready deal documentation.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGrandStageModal(true)}
                    className="min-h-[44px] inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0A1628] px-5 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#1B365D] whitespace-nowrap cursor-pointer"
                  >
                    <span>Match With Off-Market Stores</span>
                    <ArrowRight className="h-4 w-4 text-[#C8A661]" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right 4 Columns: Sticky Deal Risk & Retrade Dossier Rail */}
            <aside className="space-y-5 lg:col-span-4 lg:sticky lg:top-20">
              {/* STICKY DEAL RISK & RETRADE DOSSIER CARD */}
              <div
                data-testid="sticky-deal-risk-dossier"
                className="rounded-xl border border-slate-200 bg-white overflow-hidden print:border-slate-400"
              >
                <div className="bg-[#0A1628] px-5 py-3.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[#C8A661]">
                    Deal Risk &amp; Retrade Dossier
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-300 tabular-nums">
                    {summary.verifiedCount}/{summary.totalItems} verified
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  {/* Live Risk Index Readout */}
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-4xl font-black text-[#0A1628] tabular-nums">
                          {summary.riskScore}
                        </span>
                        <span className="font-mono text-sm font-semibold text-slate-400">
                          / 100
                        </span>
                      </div>
                      <span className="text-xs font-bold text-slate-600 tabular-nums">
                        {summary.flaggedCount} Red {summary.flaggedCount === 1 ? 'Flag' : 'Flags'}
                        {summary.dealBreakerCount > 0 && (
                          <span className="text-rose-600">
                            {' '}
                            &middot; {summary.dealBreakerCount} Deal-Breaker
                          </span>
                        )}
                      </span>
                    </div>

                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full transition-all duration-300 ${riskBarTone}`}
                        style={{ width: `${Math.max(4, summary.riskScore)}%` }}
                      />
                    </div>
                  </div>

                  {/* Institutional Verdict Callout */}
                  <div className={`rounded-lg border p-3.5 ${verdictCardTone}`}>
                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      {summary.verdict === 'WALK_AWAY' || summary.verdict === 'RETRADE_HEAVILY' ? (
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                      ) : (
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                      )}
                      <span>{summary.verdictLabel}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed opacity-90">
                      {summary.verdictExplanation}
                    </p>
                  </div>

                  {/* 5-Discipline Mini Ledger */}
                  <div className="border-t border-slate-200 pt-3.5 space-y-2">
                    <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500">
                      5-Discipline Exposure Ledger
                    </div>
                    <div className="space-y-1.5">
                      {summary.categorySummaries.map((cs) => (
                        <button
                          key={cs.categoryId}
                          type="button"
                          onClick={() => handleSelectCategoryFilter(cs.categoryId)}
                          className="w-full flex items-center justify-between gap-2 text-xs py-1 px-2 -mx-2 rounded-md hover:bg-slate-50 transition-colors text-left cursor-pointer"
                        >
                          <span className="truncate font-semibold text-slate-700">
                            <span className="font-mono font-bold text-[#1B365D] mr-1.5">
                              {cs.letter}.
                            </span>
                            {cs.title}
                          </span>
                          <span className="shrink-0 font-mono tabular-nums text-[11px]">
                            {cs.deductionDollars > 0 ? (
                              <span className="font-extrabold text-rose-600">
                                -{formatMoney(cs.deductionDollars)}
                              </span>
                            ) : cs.passedCount === cs.totalItems && cs.totalItems > 0 ? (
                              <span className="font-bold text-emerald-700">Clean</span>
                            ) : (
                              <span className="text-slate-400">
                                {cs.verifiedCount}/{cs.totalItems}
                              </span>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Retrade Offer Waterfall */}
                  <div className="space-y-2 border-t border-slate-200 pt-3.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Seller Asking Price</span>
                      <span className="font-mono font-bold text-[#0A1628] tabular-nums">
                        {formatMoney(summary.askingPrice)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">Flagged CapEx Deduction</span>
                      <span className="font-mono font-extrabold text-rose-600 tabular-nums">
                        -{formatMoney(summary.recommendedCapexDeduction)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-200 pt-2.5">
                      <div>
                        <span className="block font-extrabold text-[#0A1628]">
                          Adjusted Target Offer
                        </span>
                        {summary.priceReductionPercent > 0 && (
                          <span className="text-[11px] font-mono font-semibold text-slate-500 tabular-nums">
                            -{summary.priceReductionPercent}% off asking
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-2xl font-black text-[#0A1628] tabular-nums">
                        {formatMoney(summary.adjustedOfferPrice)}
                      </span>
                    </div>
                  </div>

                  {/* Primary Handoff CTAs */}
                  <div className="space-y-2.5 pt-1 no-print">
                    <button
                      type="button"
                      onClick={handleApplyToDealAnalyzer}
                      className="min-h-[44px] flex w-full items-center justify-center gap-2 rounded-lg bg-[#0A1628] px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#1B365D] cursor-pointer"
                    >
                      <Calculator className="h-4 w-4 text-[#C8A661]" />
                      <span>Pass Adjustments to Deal Analyzer</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    {summary.shouldTriggerWalkAwayBanner && (
                      <button
                        type="button"
                        onClick={() => setShowGrandStageModal(true)}
                        className="min-h-[40px] flex w-full items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-extrabold text-rose-900 transition hover:bg-rose-100 cursor-pointer"
                      >
                        Walk Away? Match With Off-Market Stores →
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Auto-Generated Negotiation Talking Points */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 print:border-slate-400">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#0A1628]">
                    <ClipboardCheck className="h-4 w-4 text-[#C8A661]" />
                    <span>Negotiation Talking Points</span>
                  </h2>
                  <span className="font-mono text-xs font-bold text-slate-500 tabular-nums">
                    {summary.talkingPoints.length}
                  </span>
                </div>

                {summary.talkingPoints.length === 0 ? (
                  <p className="mt-3 text-xs leading-relaxed text-slate-500">
                    Flag any lease trap, mechanical defect, serial-age mismatch, or water variance in the ledger to auto-generate seller negotiation scripts and CapEx credit talking points.
                  </p>
                ) : (
                  <div className="mt-3">
                    <BlurredPaywallGate
                      unlocked={dealDeliverablesUnlocked}
                      eyebrow="Door 1 Deliverable · Seller Scripts"
                      title={`Unlock ${summary.talkingPoints.length} Custom Seller Negotiation ${
                        summary.talkingPoints.length === 1 ? 'Script' : 'Scripts'
                      }`}
                      description="Get word-for-word LOI retrade language, exact CapEx credit requests, and printable field evidence formatted for brokers and sellers."
                      upgradeCreditNote="100% Upgrade Credit toward Operator Pro within 30 days."
                      minHeightClass="min-h-[210px]"
                      actions={[
                        {
                          label: 'Unlock Memo — $129',
                          onClick: () =>
                            openDealUnlockModal(
                              'Seller Negotiation Scripts & Acquisition Memo',
                              'acquisition_memo'
                            ),
                          variant: 'gold',
                        },
                        {
                          label: 'SBA Bundle — $249',
                          onClick: () =>
                            openDealUnlockModal(
                              'SBA Closing Bundle & Negotiation Scripts',
                              'buyer_bundle'
                            ),
                          variant: 'outline',
                        },
                      ]}
                    >
                      <ul className="space-y-2.5">
                        {summary.talkingPoints.map((tp) => (
                          <li
                            key={tp.itemId}
                            className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#0A1628]">
                                {tp.code} &middot; {tp.title}
                              </span>
                              <span className="shrink-0 font-mono font-extrabold text-rose-600 tabular-nums">
                                -{formatMoney(tp.deductionDollars)}
                              </span>
                            </div>
                            <p className="mt-1.5 leading-relaxed text-slate-700">“{tp.script}”</p>
                            <p className="mt-1.5 rounded bg-white border border-slate-200 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700">
                              <span className="font-bold text-[#0A1628]">Redline: </span>
                              <span className="italic">“{tp.redlineLanguage}”</span>
                            </p>
                            {tp.fieldNote && (
                              <p className="mt-1.5 font-medium text-[#1B365D]">
                                Evidence: {tp.fieldNote}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 no-print">
                        <button
                          type="button"
                          onClick={() => {
                            const content = buildDueDiligenceRedlinePack(
                              summary,
                              propertyLabel || 'Subject Laundromat',
                              syncedLocation?.grade,
                              GRAND_STAGE_COMPLIANCE_NOTICE
                            );
                            const blob = new Blob([content], {
                              type: 'text/plain;charset=utf-8',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `washbizhub-19pt-redline-pack-${new Date()
                              .toISOString()
                              .slice(0, 10)}.txt`;
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            window.setTimeout(() => URL.revokeObjectURL(url), 4000);
                          }}
                          className="min-h-[38px] flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5 text-[#C8A661]" />
                          <span>Download 19-Point Redline &amp; Retrade Pack (.txt)</span>
                        </button>
                      </div>
                    </BlurredPaywallGate>
                  </div>
                )}

                <p className="mt-3.5 border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500">
                  {GRAND_STAGE_COMPLIANCE_NOTICE}
                </p>
              </div>

              {/* Connected Acquisition Workflow */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 no-print">
                <p className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-slate-500">
                  Connected Acquisition Workflow
                </p>
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="min-h-[40px] flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-left text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-[#C8A661]" />
                      1. Grade Any Address (CLEANBI™)
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/deal-analyzer')}
                    className="min-h-[40px] flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-left text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Calculator className="h-3.5 w-3.5 text-[#2BB5B2]" />
                      2. Stress-Test DSCR in Deal Simulator Pro
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openDealUnlockModal(
                        '100-pt CLEANBI™ Dossier & Acquisition Memo',
                        'acquisition_memo'
                      )
                    }
                    className="min-h-[40px] flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-left text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 text-[#1B365D]" />
                      3. Unlock $129 Acquisition Memo
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                  <a
                    href="https://southendcapital.com/?rp=RP020811"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] flex w-full items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-left text-xs font-bold text-emerald-950 transition hover:bg-emerald-100/70"
                  >
                    <span className="flex items-center gap-2">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                      4. SBA &amp; Equipment Financing Pre-Qual (Free)
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 text-emerald-700" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onNavigate('/doctrine')}
                    className="min-h-[40px] flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-left text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <BookOpen className="h-3.5 w-3.5 text-[#C8A661]" />
                      5. Read The Laundromat Doctrine
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                </div>
              </div>
            </aside>
          </div>
        </section>
      </main>

      {/* Sticky Mobile On-Site Field Walk Verdict & 1-Tap Action Bar */}
      <div
        data-testid="dd-mobile-field-bar"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-700 bg-[#0A1628]/98 backdrop-blur-md text-white px-3.5 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] shadow-2xl no-print"
      >
        <div className="mx-auto max-w-2xl flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-300">
              <span>Risk {summary.riskScore}/100</span>
              <span aria-hidden="true">&middot;</span>
              <span className={summary.flaggedCount > 0 ? 'text-amber-300 font-bold' : 'text-emerald-300'}>
                {summary.flaggedCount} Flag{summary.flaggedCount === 1 ? '' : 's'}
              </span>
            </div>
            <div className="text-xs font-extrabold font-mono tabular-nums text-white truncate">
              {summary.recommendedCapexDeduction > 0
                ? `Retrade −${formatMoney(summary.recommendedCapexDeduction)}`
                : `${summary.verifiedCount}/${summary.totalItems} Checked (${summary.completionPercent}%)`}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="dd-mobile-broker-btn"
              onClick={() => setShowGrandStageModal(true)}
              className="min-h-[44px] px-3 py-2 rounded-md border border-slate-600 bg-[#132542] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Broker Eyes
            </button>
            <button
              type="button"
              data-testid="dd-mobile-memo-btn"
              onClick={() =>
                openDealUnlockModal(
                  '100-pt CLEANBI™ Dossier & Acquisition Memo',
                  'acquisition_memo'
                )
              }
              className="min-h-[44px] px-3.5 py-2 rounded-md bg-[#C8A661] text-[#0A1628] text-xs font-extrabold whitespace-nowrap cursor-pointer"
            >
              Unlock Memo
            </button>
          </div>
        </div>
      </div>

      <div className="no-print">
        <GlobalPublicFooter onNavigate={onNavigate} />
      </div>

      <GrandStageExitsModal
        open={showGrandStageModal}
        onClose={() => setShowGrandStageModal(false)}
        defaultLocation={propertyLabel}
        cleanbiGrade={syncedLocation?.grade || ''}
        failedDealContext={{
          propertyLabel: propertyLabel || undefined,
          askingPrice,
          riskScore: summary.riskScore,
          flaggedCount: summary.flaggedCount,
          recommendedCapexDeduction: summary.recommendedCapexDeduction,
          topRedFlags: summary.talkingPoints.map((tp) => `${tp.code} ${tp.title}`),
        }}
      />

      <ProPaywallModal
        open={paywallModal.open}
        onClose={() => setPaywallModal((prev) => ({ ...prev, open: false }))}
        featureLabel={paywallModal.featureLabel}
        preset="deal"
        initialTier={paywallModal.initialTier}
        syncedAddress={propertyLabel || syncedLocation?.address || ''}
        onVerifiedSubscription={() => refreshEntitlements()}
      />
    </div>
  );
}
