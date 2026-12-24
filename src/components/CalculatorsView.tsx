import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Coins,
  Columns3,
  Droplets,
  FileDown,
  FileText,
  Lock,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import {
  calculateDSCR,
  calculateLoan,
  calculateROI,
  calculateTPD,
  calculateUtilities,
  MAX_ASKING_PRICE,
  MAX_MONTHLY_GROSS_REVENUE,
  REAL_ESTATE_SBA_TERM_YEARS,
  runInstitutionalMonteCarloSimulation,
  type CalculatorResult,
  type DealSimulatorProInput,
  type ScenarioMetrics,
} from '../engines/calculators';
import {
  evaluateProAccess,
  FREE_SIMULATOR_PRO_PRICE_CAP,
} from '../engines/pro-access-gate';
import { useActiveDeal } from '../context/ActiveDealContext';
import { useCredits } from '../context/CreditsContext';
import {
  DscrGaugeDial,
  FiveYearEquityAreaChart,
} from './DealVisualCharts';
import PrecisionSlider, { type PrecisionSliderTone } from './PrecisionSlider';
import LivePricingBandBar from './LivePricingBandBar';
import DealLeversPanel from './DealLeversPanel';
import SbaGuardrailsPanel from './SbaGuardrailsPanel';
import EquipmentValuationPanel from './EquipmentValuationPanel';
import UnderwritingSheetPdfModal from './UnderwritingSheetPdfModal';
import ProPaywallModal, { type VerifiedSubscriptionPayload } from './ProPaywallModal';
import { ClickableMetric, MetricInspectorProvider } from './MetricInspector';
import {
  DealAnalyticsChartsRow,
  SbaGuardrailCompactStrip,
  TopHeroKpiStrip,
  type DashboardControlTab,
} from './DealDashboardLayers';
import DataConfidencePill from './DataConfidencePill';
import LiveIntelBadgesStrip from './LiveIntelBadgesStrip';
import WaterBillAuditCard from './WaterBillAuditCard';
import DealAdvisorPanel from './DealAdvisorPanel';
import {
  GatedActionPlanCard,
  PlainEnglishMetricGrid,
  PlainEnglishVerdictBox,
} from './PlainEnglishCallout';
import { useJourneyEntitlements } from '../hooks/useJourneyEntitlements';
import BillingNoticeBanner from './BillingNoticeBanner';
import { translateDealMetrics } from '../engines/plain-english-translator';
import GrandStageIntakeLink from './GrandStageIntakeLink';
import { shouldShowDealAnalyzerIntake } from '../lib/buildGrandStageIntakeUrl';
import FacilityEngineeringSuite from './FacilityEngineeringSuite';
import GoogleWorkspaceSuite from './GoogleWorkspaceSuite';
import StoreComparisonDrawer from './StoreComparisonDrawer';
import ContextualDealActionBar from './ContextualDealActionBar';
import PdfPacketUnlockModal from './PdfPacketUnlockModal';
import {
  buildUnderwritingPdfPayload,
  downloadUnderwritingPacketPdf,
  hasUnderwritingPdfAccess,
} from '../lib/pdfExport';
import type { ComparedStoreRecord } from '../utils/comparedStores';
import {
  buildFunnelHandoffUrl,
  parseFunnelHandoffParams,
  readFunnelHandoffSession,
} from '../lib/funnel-handoff';
import BovValuationCalculatorView from './BovValuationCalculatorView';
import BovExplainableConfidenceCard from './BovExplainableConfidenceCard';
import { formatBovUnderwritingModeLabel, pctOfBase } from '../engines/bov-valuation-engine';
import DealPacketDropzone from './DealPacketDropzone';
import { readDealPacketSession, saveDealPacketSession } from '../lib/dealPacketSession';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';

type CalcTab =
  | 'valuation'
  | 'deal_pro'
  | 'workspace'
  | 'engineering'
  | 'roi'
  | 'tpd'
  | 'loan_dscr'
  | 'montecarlo'
  | 'utilities';

const CALC_TABS: { id: CalcTab; label: string }[] = [
  { id: 'valuation', label: 'Valuation & BOV' },
  { id: 'deal_pro', label: 'Deal Simulator Pro' },
  { id: 'workspace', label: 'Google Workspace' },
  { id: 'engineering', label: 'Buildout & Mechanical' },
  { id: 'roi', label: 'ROI & Payback' },
  { id: 'tpd', label: 'Turns / Day' },
  { id: 'loan_dscr', label: 'Loan & DSCR' },
  { id: 'montecarlo', label: 'Monte Carlo' },
  { id: 'utilities', label: 'Utilities' },
];

function fmtUSD(val: number, decimals = 0): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

interface CalculatorsViewProps {
  defaultTab?: CalcTab;
  onOpenBrokerDossier?: () => void;
  onNavigate?: (path: string) => void;
  isBrokerAdmin?: boolean;
  userEmail?: string | null;
  emailVerified?: boolean;
  userRole?: string | null;
}

export default function CalculatorsView({
  defaultTab = 'deal_pro',
  onOpenBrokerDossier,
  onNavigate,
  isBrokerAdmin = false,
  userEmail = null,
  emailVerified = false,
  userRole = null,
}: CalculatorsViewProps = {}) {
  const [tab, setTab] = useState<CalcTab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const qTab = params.get('tab');
      if (qTab && CALC_TABS.some((t) => t.id === qTab)) {
        return qTab as CalcTab;
      }
      if (params.get('focusSection') || params.get('price') || params.get('gross')) {
        return 'deal_pro';
      }
    }
    return defaultTab;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('focusSection') || params.get('tab')) return;
    }
    setTab(defaultTab);
  }, [defaultTab]);

  const [controlTab, setControlTab] = useState<DashboardControlTab>('deal_financing');
  const [calcMenuOpen, setCalcMenuOpen] = useState(false);
  const calcMenuRef = useRef<HTMLDivElement | null>(null);
  const [pdfOpen, setPdfOpen] = useState(false);

  useEffect(() => {
    if (!calcMenuOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (calcMenuRef.current && !calcMenuRef.current.contains(event.target as Node)) {
        setCalcMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCalcMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [calcMenuOpen]);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallFeature, setPaywallFeature] = useState('Deal Simulator Pro Institutional Suite');
  const [paywallTier, setPaywallTier] = useState<'pro_monthly' | 'broker_elite'>('pro_monthly');
  const [verifiedSub, setVerifiedSub] = useState<VerifiedSubscriptionPayload | null>(null);
  const [isAdjustingDeal, setIsAdjustingDeal] = useState(false);
  const {
    credits: cleanbiCredits,
    unlimited: hasUnlimitedCredits,
    openCreditPackModal,
  } = useCredits();
  const {
    hasDealDeliverables: hasJourneyDealDeliverables,
    hasOperatorPro: hasJourneyOperatorPro,
    isAdmin: isJourneyAdmin,
    billingNotice,
  } = useJourneyEntitlements();

  const proAccess = useMemo(
    () =>
      evaluateProAccess({
        email: userEmail,
        emailVerified,
        isAuthorizedAdmin: isBrokerAdmin,
        role: userRole,
        subscriptionTierId: verifiedSub?.tierId ?? null,
        subscriptionStatus: verifiedSub?.status ?? null,
      }),
    [userEmail, emailVerified, isBrokerAdmin, userRole, verifiedSub]
  );

  // If a non-admin signed-in Firebase user opens Deal Simulator Pro, check Stripe subscription status automatically
  useEffect(() => {
    if (isBrokerAdmin || !userEmail || verifiedSub) return;
    let cancelled = false;
    fetch('/api/stripe/check-entitlement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: userEmail }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            hasActivePro?: boolean;
            tierId?: 'pro_monthly' | 'broker_elite' | null;
            status?: string | null;
          } | null
        ) => {
          if (!cancelled && data?.hasActivePro && data.tierId) {
            setVerifiedSub({
              email: userEmail,
              tierId: data.tierId,
              status: data.status || 'active',
            });
          }
        }
      )
      .catch(() => {
        // Silent fail-closed: remain in public preview until verified
      });
    return () => {
      cancelled = true;
    };
  }, [isBrokerAdmin, userEmail, verifiedSub]);

  const [pdfUnlockOpen, setPdfUnlockOpen] = useState(false);
  const [pdfDownloadNotice, setPdfDownloadNotice] = useState<string | null>(null);

  const canDownloadPacketPdf = hasUnderwritingPdfAccess({
    isAdmin: proAccess.isAdmin || hasUnlimitedCredits,
    isProOrBroker: proAccess.unlocked || hasUnlimitedCredits,
    cleanbiCredits,
  });

  const [dueDiligenceBanner, setDueDiligenceBanner] = useState<{
    riskScore: number;
    flags: number;
    deduction: number;
    origAsk: number;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const handoff = parseFunnelHandoffParams(window.location.search);
    if (!handoff.ddAdjusted && !(handoff.capexDeduction && handoff.capexDeduction > 0)) {
      return null;
    }
    return {
      riskScore: handoff.riskScore ?? 0,
      flags: handoff.flaggedCount ?? (handoff.previewFlags?.length ?? 0),
      deduction: handoff.capexDeduction ?? 0,
      origAsk: handoff.originalAskingPrice ?? handoff.askingPrice ?? 0,
    };
  });

  function navigateToPath(path: string) {
    if (onNavigate) {
      onNavigate(path);
      return;
    }
    if (typeof window === 'undefined') return;
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openUpgradeModal(
    featureLabel: string,
    preferredTier: 'pro_monthly' | 'broker_elite' = 'pro_monthly'
  ) {
    setPaywallFeature(featureLabel);
    setPaywallTier(preferredTier);
    setPaywallOpen(true);
  }

  function handleDownloadThreePagePdf() {
    if (!canDownloadPacketPdf) {
      setPdfUnlockOpen(true);
      return;
    }
    const payload = buildUnderwritingPdfPayload({
      propertyAddress: syncedLocation?.address || proInput.propertyLabel,
      syncedLocation,
      simProInput: proInput,
      simProOutput: proOutput,
      pricing,
      utilityRates,
      censusDemographics,
      waterAudit,
      waterAuditAddressKey,
      confidenceBreakdown,
      workingCapitalReserve,
      canonicalMarket,
      canonicalBovInput,
      canonicalBovResult,
      underwritingMode,
      isExample,
      exampleLabel,
      financialsConfirmed,
      sellerMinimumPrice,
      noSellerFinancing,
    });
    if (!payload.packetReady) {
      setPdfDownloadNotice(
        `Enter this store's required numbers before generating the packet (Missing: ${payload.missingRequiredInputs.join(', ')}).`
      );
      window.setTimeout(() => setPdfDownloadNotice(null), 7000);
      return;
    }
    const filename = downloadUnderwritingPacketPdf(payload);
    setPdfDownloadNotice(`Downloaded 3-page lender packet: ${filename}`);
    window.setTimeout(() => setPdfDownloadNotice(null), 5000);
  }

  function handleOpenPdf() {
    handleDownloadThreePagePdf();
  }

  const {
    syncedLocation,
    simProInput: proInput,
    levers,
    viewPerspective,
    equipmentInput,
    workingCapitalReserve,
    pricing,
    simProOutput: proOutput,
    updateSimProInput,
    updateLevers,
    setViewPerspective,
    updateEquipmentInput,
    updateEquipmentTier,
    setWorkingCapitalReserve,
    setValuationMode,
    utilityRates,
    censusDemographics,
    waterAudit,
    waterAuditAddressKey,
    leaseAndTaxConfirmed,
    intelStatus,
    confidenceBreakdown,
    comparedStores,
    primarySubjectStore,
    comparisonDrawerOpen,
    setComparisonDrawerOpen,
    recordComparedStore,
    removeComparedStore,
    clearComparedStores,
    syncCleanbiResult,
    fetchLiveLocationIntel,
    setCustomUtilityRates,
    resetUtilityRatesToLive,
    setWaterAudit,
    setLeaseAndTaxConfirmed,
    toggleValueAddChip,
    applyRecommendedPrice,
    hydrateFromUrlSearch,
    resetActiveDeal,
    canonicalMarket,
    canonicalBovInput,
    canonicalBovResult,
    underwritingMode,
    isExample,
    exampleLabel,
    financialsConfirmed,
    sellerMinimumPrice,
    noSellerFinancing,
    clearCanonicalBovDeal,
  } = useActiveDeal();

  const [dealPacket, setDealPacket] = useState<ParsedDealPacket | null>(() =>
    readDealPacketSession()
  );

  const isRealEstateIncluded = levers.valueAddChips.includes('real_estate_included');
  const effectiveMonthlyRent = isRealEstateIncluded ? 0 : proInput.monthlyRent;

  function handleDealPacketParsed(packet: ParsedDealPacket) {
    setDealPacket(packet);
    saveDealPacketSession(packet);
    const patch = packet.bovInputPatch;
    const isRe = patch.dealStructure === 'business_and_real_estate';
    const nextSimPatch: Partial<DealSimulatorProInput> = {};
    if (patch.locationQuery && patch.locationQuery.trim().length > 0) {
      nextSimPatch.propertyLabel = patch.locationQuery.trim();
    }
    if (typeof patch.annualGrossRevenue === 'number' && patch.annualGrossRevenue > 0) {
      nextSimPatch.monthlyGrossRevenue = Math.min(
        MAX_MONTHLY_GROSS_REVENUE,
        Math.max(1_000, Math.round(patch.annualGrossRevenue / 12))
      );
    }
    if (isRe) {
      nextSimPatch.monthlyRent = 0;
    } else if (typeof patch.annualRent === 'number' && patch.annualRent >= 0) {
      nextSimPatch.monthlyRent = Math.round(patch.annualRent / 12);
    }
    if (typeof patch.annualUtilities === 'number' && patch.annualUtilities > 0) {
      const monthlyUtil = Math.round(patch.annualUtilities / 12);
      nextSimPatch.monthlyWaterSewerBill = Math.round(monthlyUtil * 0.55);
      nextSimPatch.monthlyGasElectricBill = Math.round(monthlyUtil * 0.45);
    }
    if (typeof patch.attendantPayrollAnnual === 'number' && patch.attendantPayrollAnnual >= 0) {
      nextSimPatch.monthlyPayroll = Math.round(patch.attendantPayrollAnnual / 12);
    }
    if (Object.keys(nextSimPatch).length > 0) {
      updateSimProInput(nextSimPatch);
    }
    const nextChips = isRe
      ? Array.from(new Set([...levers.valueAddChips, 'real_estate_included' as const]))
      : levers.valueAddChips.filter((chip) => chip !== 'real_estate_included');
    updateLevers({
      ...levers,
      leaseTerm:
        patch.leaseTermBand === '10_15' || patch.leaseTermBand === '15_plus'
          ? '10_plus'
          : patch.leaseTermBand === '7_10'
            ? '5_9'
            : patch.leaseTermBand === 'under_7'
              ? 'under_5'
              : levers.leaseTerm,
      booksVerification:
        patch.revenueVerification === 'utility_card_verified'
          ? 'card_verified'
          : patch.revenueVerification === 'unverified_cash'
            ? 'coin_unverified'
            : levers.booksVerification,
      valueAddChips: nextChips,
    });
  }

  function handleClearDealPacket() {
    setDealPacket(null);
    saveDealPacketSession(null);
  }

  function handlePinCurrentDealToCompare() {
    const label =
      (syncedLocation?.address || proInput.propertyLabel || '').trim() ||
      `Deal Scenario #${comparedStores.length + 1}`;
    const rentToRev = pctOfBase(effectiveMonthlyRent, proInput.monthlyGrossRevenue);

    // NO INVENTED FIGURES: the pinned low/high come ONLY from a bound canonical
    // BOV result (asIsLow / asIsHigh). The old mid*0.9 / mid*1.1 spread fabricated
    // a band; with no canonical result bound, low/high stay null and render "—".
    const canonicalPin =
      canonicalBovResult?.valuationReady &&
      canonicalBovResult.asIsLow > 0 &&
      canonicalBovResult.asIsHigh > 0
        ? canonicalBovResult
        : null;
    const valuationMid = canonicalPin
      ? Math.max(0, Math.round(canonicalPin.asIsTarget))
      : Math.max(0, Math.round(pricing.recommendedAskingPrice || proInput.askingPrice));
    const valuationLow = canonicalPin ? Math.round(canonicalPin.asIsLow) : null;
    const valuationHigh = canonicalPin ? Math.round(canonicalPin.asIsHigh) : null;

    recordComparedStore({
      address: label,
      storeName: proInput.propertyLabel && proInput.propertyLabel.trim() !== label
        ? proInput.propertyLabel.trim()
        : null,
      isPrimarySubject: comparedStores.length === 0,
      coordinates: syncedLocation?.coordinates ?? null,
      cleanbiScore: syncedLocation?.score ?? null,
      cleanbiGrade: syncedLocation?.grade ?? null,
      renterDensityPercent:
        censusDemographics?.renterOccupiedPct ?? syncedLocation?.renterDensityPercent ?? null,
      medianHouseholdIncome:
        censusDemographics?.medianHouseholdIncome ?? syncedLocation?.medianHouseholdIncome ?? null,
      competitorsWithin1_5Miles:
        typeof syncedLocation?.competitorsWithin1_5Miles === 'number'
          ? syncedLocation.competitorsWithin1_5Miles
          : null,
      electricRateCentsKwh: utilityRates?.electricCentsPerKwh ?? null,
      gasRateDollarsMcf: utilityRates?.gasDollarsPerMcf ?? null,
      utilityStateCode: utilityRates?.state ?? null,
      monthlyUtilityBenchmark:
        proInput.monthlyWaterSewerBill + proInput.monthlyGasElectricBill > 0
          ? proInput.monthlyWaterSewerBill + proInput.monthlyGasElectricBill
          : null,
      valuationLow,
      valuationMid,
      valuationHigh,
      askingPrice: proInput.askingPrice,
      monthlyGrossRevenue: proInput.monthlyGrossRevenue,
      annualSde: pricing.verifiedAnnualSde || proOutput.annualSde,
      sbaDscr: pricing.effectiveDscr || proOutput.activeDscr,
      cashOnCashRoi: proOutput.activeCashOnCashPercent,
      rentToRevenuePercent: rentToRev,
      simProSnapshot: { ...proInput },
    });
    setComparisonDrawerOpen(true);
  }

  function handleSelectComparedStore(store: ComparedStoreRecord) {
    if (store.gradeResultSnapshot) {
      syncCleanbiResult(store.gradeResultSnapshot, store.liveLookupSnapshot ?? null, store.coordinates, {
        isCompetitor: !store.isPrimarySubject,
        storeName: store.storeName,
        googleRating: store.googleRating,
        googleReviewCount: store.googleReviewCount,
      });
    } else {
      updateSimProInput({
        ...(store.simProSnapshot ?? {}),
        propertyLabel: store.address,
      });
      void fetchLiveLocationIntel({
        address: store.address,
        coordinates: store.coordinates,
      });
    }
  }

  function handleConfidenceJump(targetTab: string) {
    setTab('deal_pro');
    if (targetTab === 'equipment_retool') {
      setControlTab('equipment_retool');
      window.setTimeout(() => {
        document
          .getElementById('equipment-mix-section')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }
    if (targetTab === 'water_audit') {
      window.setTimeout(() => {
        document
          .getElementById('water-audit-card')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }
    if (targetTab === 'lease_tax_confirm') {
      window.setTimeout(() => {
        document
          .getElementById('lease-tax-confirm')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }
    setControlTab('deal_financing');
    window.setTimeout(() => {
      const el =
        targetTab === 'location_intel'
          ? document.getElementById('pro-deal-label')
          : document.getElementById('deal-baseline-section');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (targetTab === 'location_intel' && el instanceof HTMLInputElement) {
        el.focus();
      }
    }, 60);
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.search.length > 1) {
      hydrateFromUrlSearch(window.location.search);
      const params = new URLSearchParams(window.location.search);
      const focusSection = params.get('focusSection');
      if (focusSection) {
        handleConfidenceJump(focusSection);
      }
      return;
    }
    // Fallback: hydrate from sessionStorage funnel handoff ONLY when no real store is already active
    const hasActiveRealStore =
      !isExample &&
      (financialsConfirmed ||
        Boolean(syncedLocation?.address) ||
        Boolean(proInput.propertyLabel?.trim()) ||
        proInput.monthlyGrossRevenue > 0);
    if (hasActiveRealStore) return;

    const session = readFunnelHandoffSession();
    const fallbackPatch: Partial<DealSimulatorProInput> = {};
    if (session.address && !syncedLocation?.address) {
      fallbackPatch.propertyLabel = session.address;
    }
    if (session.askingPrice) fallbackPatch.askingPrice = session.askingPrice;
    if (session.annualGrossRevenue) {
      fallbackPatch.monthlyGrossRevenue = Number((session.annualGrossRevenue / 12).toFixed(4));
    }
    if (session.monthlyRent) fallbackPatch.monthlyRent = session.monthlyRent;
    if (session.downPaymentPercent) fallbackPatch.downPaymentPercent = session.downPaymentPercent;
    if (session.sbaRatePercent) fallbackPatch.sbaRatePercent = session.sbaRatePercent;
    if (Object.keys(fallbackPatch).length > 0) {
      updateSimProInput(fallbackPatch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrateFromUrlSearch]);

  function updatePro<K extends keyof DealSimulatorProInput>(
    key: K,
    value: DealSimulatorProInput[K]
  ) {
    if (!proAccess.unlocked) {
      if (
        key === 'askingPrice' &&
        typeof value === 'number' &&
        value > FREE_SIMULATOR_PRO_PRICE_CAP
      ) {
        updateSimProInput({ askingPrice: FREE_SIMULATOR_PRO_PRICE_CAP });
        openUpgradeModal('$750k+ & $1M–$3.5M Institutional Deal Tier', 'pro_monthly');
        return;
      }
      if (key === 'sbaTermYears' && typeof value === 'number' && value > 10) {
        openUpgradeModal('25-Year SBA Real Estate Amortization', 'pro_monthly');
        return;
      }
      if (key === 'managerSalaryAnnual') {
        openUpgradeModal('EBITDA & Manager Salary Modeling', 'pro_monthly');
        return;
      }
    }
    updateSimProInput({ [key]: value });
  }

  // Secondary Utility Calculators State
  const [roiPrice, setRoiPrice] = useState(375000);
  const [roiRev, setRoiRev] = useState(280000);
  const [roiExp, setRoiExp] = useState(175000);
  const [roiFinCost, setRoiFinCost] = useState(24000);
  const [roiYears, setRoiYears] = useState(5);

  const [tpdCap, setTpdCap] = useState(30);
  const [tpdMachines, setTpdMachines] = useState(28);
  const [tpdHours, setTpdHours] = useState(16);
  const [tpdCycle, setTpdCycle] = useState(32);
  const [tpdUtil, setTpdUtil] = useState(0.55);

  const [loanAmount, setLoanAmount] = useState(350000);
  const [loanDown, setLoanDown] = useState(70000);
  const [loanRatePct, setLoanRatePct] = useState(8.5);
  const [loanYears, setLoanYears] = useState(10);
  const [annualNoi, setAnnualNoi] = useState(95000);

  const [mcDailyRev, setMcDailyRev] = useState(960);
  const [mcTpdShockPct, setMcTpdShockPct] = useState(15);
  const [mcUtilShockPct, setMcUtilShockPct] = useState(20);
  const [mcRepairCapEx, setMcRepairCapEx] = useState(14_000);
  const [mcSeed, setMcSeed] = useState(20261208);

  const [waterGal, setWaterGal] = useState(95000);
  const [waterRate, setWaterRate] = useState(0.012);
  const [gasTherms, setGasTherms] = useState(1100);
  const [gasRate, setGasRate] = useState(1.25);
  const [elecKwh, setElecKwh] = useState(4200);
  const [elecRate, setElecRate] = useState(0.16);

  const output = useMemo<{
    primaryLabel: string;
    primaryDisplay: string;
    result: CalculatorResult | null;
    secondary?: { label: string; value: string; result: CalculatorResult } | null;
    error: string | null;
  }>(() => {
    if (
      tab === 'deal_pro' ||
      tab === 'valuation' ||
      tab === 'engineering' ||
      tab === 'workspace'
    ) {
      return { primaryLabel: '', primaryDisplay: '', result: null, error: null };
    }
    try {
      if (tab === 'roi') {
        const res = calculateROI({
          purchasePrice: Math.max(1, roiPrice),
          annualRevenue: roiRev,
          annualExpenses: roiExp,
          financingCost: roiFinCost,
          years: Math.max(1, roiYears),
        });
        return {
          primaryLabel: `${roiYears}-Year Cumulative ROI`,
          primaryDisplay: `${res.value.toFixed(1)}%`,
          result: res,
          error: null,
        };
      }
      if (tab === 'tpd') {
        const res = calculateTPD({
          machineCapacity: Math.max(1, tpdCap),
          numberOfMachines: Math.max(1, tpdMachines),
          hoursOpen: Math.min(24, Math.max(1, tpdHours)),
          cycleTime: Math.max(1, tpdCycle),
          utilizationRate: Math.min(1, Math.max(0, tpdUtil)),
        });
        // res.value is total turns across all machines; TPD is per machine
        const perMachine = Number(res.breakdown?.turnsPerMachine ?? 0);
        return {
          primaryLabel: 'Turns Per Machine Per Day',
          primaryDisplay: `${perMachine.toFixed(2)} TPD`,
          result: res,
          secondary: {
            label: 'Total Turns Per Day (all machines)',
            value: `${res.value.toFixed(0)} turns`,
            result: res,
          },
          error: null,
        };
      }
      if (tab === 'loan_dscr') {
        const loanRes = calculateLoan({
          loanAmount: Math.max(1, loanAmount),
          downPayment: Math.max(0, Math.min(loanDown, loanAmount - 1)),
          interestRate: Math.max(0, Math.min(0.5, loanRatePct / 100)),
          loanTermYears: Math.max(1, Math.min(40, loanYears)),
        });
        const annualDebt = Math.max(1, loanRes.value * 12);
        const dscrRes = calculateDSCR({
          netOperatingIncome: Math.max(0, annualNoi),
          annualDebtService: annualDebt,
        });
        return {
          primaryLabel: 'Monthly Debt Service',
          primaryDisplay: fmtUSD(loanRes.value, 2),
          result: loanRes,
          secondary: {
            label: 'Debt Service Coverage Ratio (DSCR)',
            value: `${dscrRes.value.toFixed(2)}x`,
            result: dscrRes,
          },
          error: null,
        };
      }
      if (tab === 'montecarlo') {
        const baseAnnualGross = Math.max(10_000, Math.round(mcDailyRev * 365));
        const baseAnnualRent = Math.round(proInput.monthlyRent * 12);
        const baseAnnualUtilities = Math.round(
          (proInput.monthlyWaterSewerBill + proInput.monthlyGasElectricBill) * 12
        );
        const baseAnnualPayroll = Math.round(proInput.monthlyPayroll * 12);
        const annualDebt = proOutput.capitalStack.totalStabilizedAnnualDebtService;
        const sim = runInstitutionalMonteCarloSimulation({
          purchasePrice: proInput.askingPrice,
          initialEquityInjection: Math.max(25_000, proOutput.capitalStack.totalCashToClose),
          baseAnnualGrossRevenue: baseAnnualGross,
          baseAnnualRent,
          baseAnnualUtilities,
          baseAnnualPayrollAndOtherOpEx: baseAnnualPayroll,
          annualDebtService: annualDebt,
          year5RemainingDebt: proOutput.scenarios.asIs.year5RemainingDebt,
          exitMultiple: proInput.exitMultipleLow || 3.8,
          baseAnnualRepairCapEx: Math.max(2_000, mcRepairCapEx),
          tpdShockPct: Math.max(0.05, Math.min(0.4, mcTpdShockPct / 100)),
          utilityShockPct: Math.max(0.05, Math.min(0.45, mcUtilShockPct / 100)),
          iterations: 1000,
          seed: mcSeed,
        });
        const mcResult: CalculatorResult = {
          value: sim.p50IrrPct,
          breakdown: {
            p10DownsideIrrPercent: sim.p10IrrPct,
            p50BaseIrrPercent: sim.p50IrrPct,
            p90UpsideIrrPercent: sim.p90IrrPct,
            dscrSurvivalRate100Percent: sim.dscrSurvival100Pct,
            dscrBankableRate125Percent: sim.dscrBankable125Pct,
            medianDscr: sim.medianDscr,
            p10FiveYrCashFlow: sim.p10FiveYrCashFlowUsd,
            p50FiveYrCashFlow: sim.p50FiveYrCashFlowUsd,
            p90FiveYrCashFlow: sim.p90FiveYrCashFlowUsd,
          },
          insights: sim.insights,
          warnings: sim.warnings,
        };
        return {
          primaryLabel: `P50 Base 5-Yr IRR (1,000 Paths · P10 ${sim.p10IrrPct.toFixed(1)}% / P90 ${sim.p90IrrPct.toFixed(1)}%)`,
          primaryDisplay: `${sim.p50IrrPct.toFixed(1)}% IRR`,
          result: mcResult,
          secondary: {
            label: 'DSCR Survival Probability (≥ 1.00× / ≥ 1.25× SBA)',
            value: `${sim.dscrSurvival100Pct.toFixed(1)}% / ${sim.dscrBankable125Pct.toFixed(1)}%`,
            result: {
              value: sim.dscrSurvival100Pct,
              insights: [
                `P10 Downside DSCR: ${sim.p10Dscr.toFixed(2)}× · Median DSCR: ${sim.medianDscr.toFixed(2)}× · P90 Upside DSCR: ${sim.p90Dscr.toFixed(2)}×`,
              ],
            },
          },
          error: null,
        };
      }
      const res = calculateUtilities({
        waterCostPerGallon: Math.max(0, waterRate),
        gasCostPerTherm: Math.max(0, gasRate),
        electricCostPerKwh: Math.max(0, elecRate),
        monthlyWaterGallons: Math.max(0, waterGal),
        monthlyGasTherms: Math.max(0, gasTherms),
        monthlyElectricKwh: Math.max(0, elecKwh),
      });
      return {
        primaryLabel: 'Total Monthly Utilities',
        primaryDisplay: fmtUSD(res.value, 2),
        result: res,
        error: null,
      };
    } catch (err) {
      return {
        primaryLabel: 'Validation Error',
        primaryDisplay: '—',
        result: null,
        error: err instanceof Error ? err.message : 'Invalid calculator inputs',
      };
    }
  }, [
    tab,
    roiPrice,
    roiRev,
    roiExp,
    roiFinCost,
    roiYears,
    tpdCap,
    tpdMachines,
    tpdHours,
    tpdCycle,
    tpdUtil,
    loanAmount,
    loanDown,
    loanRatePct,
    loanYears,
    annualNoi,
    mcDailyRev,
    mcTpdShockPct,
    mcUtilShockPct,
    mcRepairCapEx,
    mcSeed,
    proInput,
    proOutput,
    waterGal,
    waterRate,
    gasTherms,
    gasRate,
    elecKwh,
    elecRate,
  ]);

  const scenariosList: ScenarioMetrics[] = [
    proOutput.scenarios.asIs,
    proOutput.scenarios.valueAdd,
    proOutput.scenarios.sellerFinanced,
  ];

  const waterTone =
    proOutput.waterReality.verdict === 'not_provided'
      ? {
          card: 'border-amber-200 bg-amber-50/70',
          badge: 'bg-amber-100 text-amber-900 border-amber-300',
          iconColor: 'text-amber-600',
        }
      : proOutput.waterReality.verdict === 'verified_conservative'
        ? {
            card: 'border-emerald-200 bg-emerald-50/60',
            badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
            iconColor: 'text-emerald-600',
          }
        : proOutput.waterReality.verdict === 'matches_water_usage'
          ? {
              card: 'border-teal-200 bg-[#F4F7FA]',
              badge: 'bg-teal-50 text-[#1B365D] border-teal-200',
              iconColor: 'text-[#2BB3A3]',
            }
          : {
              card: 'border-red-200 bg-red-50/70',
              badge: 'bg-red-100 text-red-800 border-red-200',
              iconColor: 'text-red-600',
            };

  const activeCalcLabel = CALC_TABS.find((t) => t.id === tab)?.label ?? 'Valuation & BOV';

  return (
    <div className="w-full min-w-0 space-y-5">
      <BillingNoticeBanner notice={billingNotice} />
      {/* Responsive Page Header — Title Row + Dedicated Toolbar Row (prevents horizontal squeeze on all viewports) */}
      <div className="space-y-4 border-b border-slate-200 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-[#9E7C38]">
              <span>
                {tab === 'valuation' ? 'Free, no signup' : 'Deal underwriting'}
              </span>
              {proAccess.unlocked && (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-1 text-[#1B365D] normal-case tracking-normal font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
                    <span>{proAccess.badgeLabel}</span>
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-[#0A1628] leading-tight break-normal">
              {tab === 'valuation'
                ? "What's Your Laundromat Worth?"
                : tab === 'deal_pro'
                  ? 'Deal Simulator Pro & Financial Calculators'
                  : activeCalcLabel}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600 max-w-3xl leading-relaxed">
              {tab === 'valuation'
                ? 'Enter four numbers, or drop in your P&L and listing. You get the value a bank will back today, what it could be worth after a few fixes, and exactly which fixes pay the most.'
                : 'Model real SBA 7(a)/504 + seller standby capital stacks up to $3.5M, SDE & EBITDA multiples, 25-year Real Estate amortization, water-bill verification, and 5-year wealth projections.'}
            </p>
          </div>

          {/* Compact "More Calculators ▾" Selector */}
          <div ref={calcMenuRef} className="relative shrink-0 self-start">
            <button
              type="button"
              data-testid="more-calculators-dropdown-btn"
              aria-haspopup="menu"
              aria-expanded={calcMenuOpen}
              onClick={() => setCalcMenuOpen((prev) => !prev)}
              className="min-h-[40px] md:min-h-[38px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 hover:border-[#0A1628] text-xs font-bold text-[#0A1628] inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
              <span>{tab === 'valuation' ? 'More Calculators' : activeCalcLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 transition-transform ${calcMenuOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {calcMenuOpen && (
              <div
                role="menu"
                aria-label="Switch financial calculator"
                data-testid="more-calculators-menu"
                className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 z-40"
              >
                <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Underwriting &amp; Calculators
                </div>
                {CALC_TABS.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        setTab(item.id);
                        setCalcMenuOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#F4F7FA] text-[#0A1628] font-bold'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-[#0A1628]'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      {active && (
                        <Check className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Dedicated Full-Width Action Toolbar for Deal Simulator Pro */}
        {tab === 'deal_pro' && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              data-testid="analyzer-credits-pill"
              onClick={() => openCreditPackModal()}
              className="min-h-[40px] md:min-h-[38px] px-3 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] border border-[#C8A661]/55 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Coins className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                Credits: <strong className="text-[#E5C989]">{hasUnlimitedCredits || proAccess.unlocked ? '∞' : cleanbiCredits}</strong>
              </span>
              {!hasUnlimitedCredits && !proAccess.unlocked && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded bg-[#C8A661] text-[#0A1628] text-[10px] font-extrabold leading-none">
                  + Buy Pack
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => resetActiveDeal(true)}
              className="min-h-[40px] md:min-h-[38px] px-3.5 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
            {onOpenBrokerDossier && (
              <button
                type="button"
                onClick={onOpenBrokerDossier}
                className="min-h-[40px] md:min-h-[38px] px-3.5 py-2 rounded-md border border-[#1B365D]/25 bg-[#F4F7FA] hover:bg-slate-100 text-[#1B365D] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Open in /broker Dossier</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              data-testid="calc-compare-stores-btn"
              onClick={() =>
                comparedStores.length >= 2
                  ? setComparisonDrawerOpen(true)
                  : handlePinCurrentDealToCompare()
              }
              className="min-h-[40px] md:min-h-[38px] px-3.5 py-2 rounded-md bg-[#2BB5B2] hover:bg-[#239c99] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {comparedStores.length >= 2
                  ? `Compare Deals (${comparedStores.length})`
                  : comparedStores.length === 1
                    ? 'Pin & Compare (1/4)'
                    : 'Compare Deals'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('workspace')}
              className="min-h-[40px] md:min-h-[38px] px-3.5 py-2 rounded-md border border-[#C8A661]/55 bg-[#0A1628] hover:bg-[#132542] text-[#E5C989] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
              <span>Export to Workspace</span>
            </button>
            <button
              type="button"
              data-testid="calc-underwriting-pdf-btn"
              onClick={handleOpenPdf}
              className="min-h-[40px] md:min-h-[38px] px-4 py-2 rounded-md bg-[#1B365D] hover:bg-[#132948] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {!canDownloadPacketPdf ? (
                <Lock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              ) : (
                <FileDown className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
              )}
              <span>1-Click Underwriting PDF</span>
            </button>
          </div>
        )}
      </div>

      {pdfDownloadNotice && (
        <div
          role="status"
          data-testid="calc-pdf-download-notice"
          className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2"
        >
          <span>{pdfDownloadNotice}</span>
          <button
            type="button"
            onClick={() => setPdfOpen(true)}
            className="text-xs font-bold text-[#1B365D] underline underline-offset-2 shrink-0"
          >
            Print Preview
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 1: DEAL SIMULATOR PRO                                            */}
      {/* ==================================================================== */}
      {tab === 'deal_pro' && (
        <MetricInspectorProvider
          isAdmin={proAccess.isAdmin}
          viewPerspective={viewPerspective}
        >
          <div className="space-y-5">
            {dueDiligenceBanner && (
              <div
                role="status"
                data-testid="deal-analyzer-dd-banner"
                className="rounded-xl border border-[#C8A661]/60 bg-[#FDFBF5] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 text-xs text-[#0A1628]">
                  <ClipboardCheck className="w-4 h-4 text-[#A86B2D] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="font-extrabold">
                      Due-Diligence Adjustments Applied ({dueDiligenceBanner.flags} Red Flags · Risk Score {dueDiligenceBanner.riskScore}/100)
                    </div>
                    <p className="mt-0.5 text-slate-600">
                      Recommended CapEx deduction of{' '}
                      <span className="font-mono font-bold text-rose-700">
                        -{fmtUSD(dueDiligenceBanner.deduction)}
                      </span>{' '}
                      applied from {fmtUSD(dueDiligenceBanner.origAsk)} original ask. Review 4 SBA guardrails and 5-tier equipment asset floor below.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      navigateToPath(
                        buildFunnelHandoffUrl('/due-diligence', {
                          address: syncedLocation?.address || proInput.propertyLabel,
                          askingPrice: dueDiligenceBanner.origAsk || proInput.askingPrice,
                          annualGrossRevenue: proInput.monthlyGrossRevenue * 12,
                          monthlyRent: effectiveMonthlyRent,
                          downPaymentPercent: proInput.downPaymentPercent,
                          sbaRatePercent: proInput.sbaRatePercent,
                        })
                      )
                    }
                    className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0A1628] whitespace-nowrap cursor-pointer"
                  >
                    Edit Audit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDueDiligenceBanner(null)}
                    className="px-2 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* Clean Public Paywall Conversion Banner (Hidden for Active Pro/Elite Subscribers & Broker Admins) */}
            {!proAccess.unlocked && (
              <div
                role="region"
                aria-label="Deal Simulator Pro Upgrade Banner"
                className="rounded-lg bg-[#0A1628] text-white border border-[#C8A661]/40 px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="flex-1 space-y-0.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C8A661]">
                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Deal Simulator Pro — Public Preview Mode</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    Upgrade to <strong className="text-white">Pro ($149/mo)</strong> or{' '}
                    <strong className="text-white">Broker / Elite ($399/mo)</strong> to unlock EBITDA mode, $1M–$3.5M institutional deals, 25-year Real Estate SBA amortization, Water-Bill Reality Check, Value-Add Chips, and 1-Click Branded Underwriting PDFs.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openUpgradeModal('Deal Simulator Pro Institutional Suite')}
                    className="min-h-[42px] lg:min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold whitespace-nowrap transition-colors"
                  >
                    Unlock Pro — $149/mo
                  </button>
                  <button
                    type="button"
                    onClick={() => openUpgradeModal('Subscriber / Broker Sign-In')}
                    className="min-h-[42px] lg:min-h-[36px] px-3.5 py-1.5 rounded-md border border-white/25 hover:bg-white/10 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    Verify Sub / Broker Sign-In
                  </button>
                </div>
              </div>
            )}

            {/* Active Mode + Example Store Banner */}
            {isExample && (
              <div
                role="status"
                data-testid="deal-analyzer-example-banner"
                className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-950"
              >
                <div>
                  <span className="font-extrabold uppercase tracking-wider">EXAMPLE STORE:</span>{' '}
                  You are viewing sample figures ({exampleLabel || 'Fort Smith Showcase Example'}). Clear to enter your own store or open Deal Analyzer from your valued store in the Valuation Calculator.
                </div>
                <button
                  type="button"
                  data-testid="deal-analyzer-clear-example-btn"
                  onClick={() => clearCanonicalBovDeal()}
                  className="px-3 py-1.5 rounded-md border border-amber-400 bg-white hover:bg-amber-100 text-amber-950 font-bold whitespace-nowrap cursor-pointer"
                >
                  Clear example &amp; start blank
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="simpro-active-mode-badge"
                  className="rounded bg-[#0A1628] text-[#E5C989] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider"
                >
                  MODE: {formatBovUnderwritingModeLabel(underwritingMode)}
                </span>
                {isExample && (
                  <span
                    data-testid="simpro-example-badge"
                    className="rounded bg-amber-100 border border-amber-300 text-amber-900 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider"
                  >
                    EXAMPLE STORE · {exampleLabel || 'Sample Laundromat'}
                  </span>
                )}
              </div>
              {canonicalBovResult && (
                <span className="font-mono text-[11px] font-bold text-slate-600 tabular-nums">
                  {canonicalBovResult.cleanbiGradeReady &&
                  canonicalBovResult.canonicalMarket.cleanbiScore > 0
                    ? `CLEANBI™ ${canonicalBovResult.canonicalMarket.cleanbiGrade} (${canonicalBovResult.canonicalMarket.cleanbiScore})`
                    : canonicalBovResult.canonicalMarket.cleanbiGradeLabel}{' '}
                  · Confidence {canonicalBovResult.explainableConfidence.scorePct}% (
                  {canonicalBovResult.explainableConfidence.tierLabel})
                </span>
              )}
            </div>

            {!isExample && !financialsConfirmed && (
              <div
                data-testid="simpro-financials-gated"
                className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-center space-y-1.5"
              >
                <div className="text-sm font-extrabold text-[#0A1628]">
                  Enter this store&apos;s numbers to value it
                </div>
                <p className="text-xs text-slate-700 max-w-2xl mx-auto">
                  Example numbers were cleared when you switched addresses. Enter this store&apos;s actual gross revenue, SDE/expenses, and rent/building inputs before relying on DSCR, valuation, or PDF packet outputs.
                </p>
              </div>
            )}

            {/* LAYER 1: Top KPI Strip (4 Hero Cards Max) */}
            <TopHeroKpiStrip
              isAdmin={proAccess.isAdmin}
              viewPerspective={viewPerspective}
              onChangeViewPerspective={setViewPerspective}
              actionSlot={
                <div className="flex flex-wrap items-center gap-2">
                  <DataConfidencePill
                    breakdown={confidenceBreakdown}
                    onJumpToTarget={handleConfidenceJump}
                  />
                  <button
                    type="button"
                    onClick={handleOpenPdf}
                    className="min-h-[40px] lg:min-h-[32px] px-3 py-1.5 lg:py-1 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {!canDownloadPacketPdf ? (
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Export PDF</span>
                  </button>
                </div>
              }
            />

            {/* Live Federal EIA Commercial Utility Rates & U.S. Census ACS Tract Demographics */}
            <LiveIntelBadgesStrip
              utilityRates={utilityRates}
              censusDemographics={censusDemographics}
              status={intelStatus}
              onRetry={() => {
                void fetchLiveLocationIntel({
                  address: syncedLocation?.address || proInput.propertyLabel,
                  coordinates: syncedLocation?.coordinates ?? null,
                  forceRefresh: true,
                  utilityOnly: Boolean(censusDemographics && !intelStatus.censusError),
                });
              }}
              onApplyBillRates={({ electricCentsPerKwh, gasDollarsPerMcf }) => {
                setCustomUtilityRates({
                  electricCentsPerKwh,
                  gasDollarsPerMcf,
                  state: syncedLocation?.address || proInput.propertyLabel,
                });
              }}
              onResetToEia={resetUtilityRatesToLive}
            />

            {/* Pinned 4 SBA Guardrail Badges + 3 Clean Progressive Disclosure Control Tabs */}
            <SbaGuardrailCompactStrip
              activeTab={controlTab}
              onSelectTab={setControlTab}
            />

            {/* TAB 1: DEAL & FINANCING — Unified Sticky 2-Column Workspace */}
            {controlTab === 'deal_financing' && (
              <div className="space-y-6" role="tabpanel" aria-label="Deal and Financing controls">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* LEFT COLUMN (5 cols): AI Deal Packet Dropzone -> Core Inputs -> Deal & Value-Add Levers -> Capital Stack */}
                  <div className="order-2 lg:order-1 lg:col-span-5 space-y-5 min-w-0">
                    {/* AI Deal Packet Dropzone */}
                    <DealPacketDropzone
                      packet={dealPacket}
                      onPacketParsed={handleDealPacketParsed}
                      onClearPacket={handleClearDealPacket}
                      variant="light"
                    />

                    {/* 1. Deal Baseline & Core Inputs (Single Unified Sliders — Zero Duplicate Asking/Gross Inputs) */}
                    <section
                      id="deal-baseline-section"
                      className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                          <h2 className="text-sm font-bold text-[#1B365D]">
                            1. Core Store Inputs
                          </h2>
                        </div>
                        <ClickableMetric
                          metricKey="sde_ebitda"
                          surface="light"
                          className="text-[11px] font-mono font-bold tabular-nums text-[#1B365D]"
                          value={`SDE ${fmtUSD(pricing.verifiedAnnualSde)}/yr`}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pro-deal-label"
                          className="block text-xs font-medium text-slate-600 mb-1"
                        >
                          Deal / Property Address (appears on PDF sheet)
                        </label>
                        <input
                          id="pro-deal-label"
                          type="text"
                          value={proInput.propertyLabel ?? ''}
                          onChange={(e) => updatePro('propertyLabel', e.target.value)}
                          placeholder="Enter store street address, city, and state"
                          maxLength={120}
                          className="w-full min-h-[36px] px-3 py-1.5 text-xs text-[#1B365D] border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                        />
                      </div>

                      {(() => {
                        const proAskingCap = proAccess.unlocked
                          ? MAX_ASKING_PRICE
                          : FREE_SIMULATOR_PRO_PRICE_CAP;
                        const dscrTone: PrecisionSliderTone =
                          pricing.effectiveDscr >= 1.25
                            ? 'emerald'
                            : pricing.effectiveDscr >= 1.15
                              ? 'amber'
                              : 'red';
                        const rentToRevPct = isRealEstateIncluded
                          ? 0
                          : pctOfBase(effectiveMonthlyRent, proInput.monthlyGrossRevenue);
                        const rentTone: PrecisionSliderTone = isRealEstateIncluded
                          ? 'teal'
                          : rentToRevPct <= 20
                            ? 'emerald'
                            : rentToRevPct <= 25
                              ? 'amber'
                              : 'red';
                        const idealRentCap = Math.min(
                          35_000,
                          Math.max(1500, Math.round((proInput.monthlyGrossRevenue * 0.2) / 100) * 100)
                        );
                        const sbaOfferMarker = Math.round(pricing.maxSbaBankableOffer / 5_000) * 5_000;
                        const showSbaMarker =
                          sbaOfferMarker >= 50_000 && sbaOfferMarker <= proAskingCap;

                        return (
                          <div className="space-y-4 pb-3 border-b border-slate-100">
                            <PrecisionSlider
                              id="pro-ask-slider"
                              label={
                                proAccess.unlocked
                                  ? 'Asking / Offer Price (up to $3.5M)'
                                  : 'Asking / Offer Price ($750k Free Cap · $3.5M Pro)'
                              }
                              value={Math.min(proAskingCap, Math.max(0, Math.round(proInput.askingPrice)))}
                              min={0}
                              max={proAskingCap}
                              step={proAccess.unlocked ? 10_000 : 5_000}
                              accentTone={dscrTone}
                              formatValue={(v) => fmtUSD(v)}
                              formatTooltip={(v) =>
                                `${fmtUSD(v)} · ${pricing.effectiveDscr.toFixed(2)}x DSCR`
                              }
                              onDragStateChange={setIsAdjustingDeal}
                              onChange={(v) => updatePro('askingPrice', v)}
                              markers={
                                showSbaMarker
                                  ? [
                                      {
                                        value: sbaOfferMarker,
                                        label: `1.25x SBA Max (${fmtUSD(pricing.maxSbaBankableOffer)})`,
                                        tone: 'emerald',
                                        onClick: () => applyRecommendedPrice('max_sba'),
                                      },
                                    ]
                                  : undefined
                              }
                              helperLeft="$0"
                              helperCenter={proAccess.unlocked ? '$1.0M (Auto-EBITDA)' : undefined}
                              helperRight={proAccess.unlocked ? '$3.5M' : '$750k Cap'}
                            />

                            <PrecisionSlider
                              id="pro-gross-slider"
                              label="Annual Gross Revenue (up to $2.5M)"
                              value={Math.min(
                                MAX_MONTHLY_GROSS_REVENUE * 12,
                                Math.max(0, Math.round(proInput.monthlyGrossRevenue * 12))
                              )}
                              min={0}
                              max={MAX_MONTHLY_GROSS_REVENUE * 12}
                              step={5_000}
                              accentTone="navy"
                              formatValue={(v) => fmtUSD(v)}
                              formatTooltip={(v) =>
                                `${fmtUSD(v)}/yr (${fmtUSD(Math.round(v / 12))}/mo)`
                              }
                              onDragStateChange={setIsAdjustingDeal}
                              onChange={(v) =>
                                updatePro('monthlyGrossRevenue', Number((v / 12).toFixed(4)))
                              }
                              helperLeft="$0/yr"
                              helperCenter="$1.25M/yr"
                              helperRight="$2.5M/yr"
                            />

                            <PrecisionSlider
                              id="pro-rent-slider"
                              label="Monthly Base + NNN Rent"
                              value={isRealEstateIncluded ? 0 : Math.min(35_000, Math.max(0, effectiveMonthlyRent))}
                              min={0}
                              max={35_000}
                              step={100}
                              disabled={isRealEstateIncluded}
                              accentTone={rentTone}
                              formatValue={(v) =>
                                isRealEstateIncluded
                                  ? '$0/mo (Owned RE · 0.0%)'
                                  : `${fmtUSD(v)}/mo`
                              }
                              formatTooltip={(v) =>
                                isRealEstateIncluded
                                  ? '$0/mo · 0.0% Owned RE'
                                  : `${fmtUSD(v)}/mo · ${rentToRevPct.toFixed(1)}% of rev`
                              }
                              statusHint={
                                <span
                                  className={`text-[10px] font-mono tabular-nums font-semibold ${
                                    isRealEstateIncluded
                                      ? 'text-teal-700'
                                      : rentToRevPct <= 20
                                        ? 'text-emerald-700'
                                        : rentToRevPct <= 25
                                          ? 'text-amber-700'
                                          : 'text-red-700'
                                  }`}
                                >
                                  {isRealEstateIncluded
                                    ? '0.0% Owned RE'
                                    : `${rentToRevPct.toFixed(1)}% rev`}
                                </span>
                              }
                              onDragStateChange={setIsAdjustingDeal}
                              onChange={(v) => updatePro('monthlyRent', v)}
                              markers={
                                !isRealEstateIncluded
                                  ? [
                                      {
                                        value: idealRentCap,
                                        label: `20% Ideal Rent Cap (${fmtUSD(idealRentCap)}/mo)`,
                                        tone: 'emerald',
                                        onClick: () => updatePro('monthlyRent', idealRentCap),
                                      },
                                    ]
                                  : undefined
                              }
                              helperLeft="$0/mo"
                              helperRight="$35k/mo"
                            />
                          </div>
                        );
                      })()}

                      {/* Monthly Operating P&L Inputs (No duplicate Asking/Gross/Rent boxes) */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <ProNumberField
                          id="pro-wdf-mo"
                          label="WDF / Comm. ($/mo)"
                          value={proInput.wdfMonthlyRevenue}
                          onChange={(v) => updatePro('wdfMonthlyRevenue', v)}
                          step={250}
                        />
                        <ProNumberField
                          id="pro-water-mo"
                          label="Water + Sewer ($/mo)"
                          value={proInput.monthlyWaterSewerBill}
                          onChange={(v) => updatePro('monthlyWaterSewerBill', v)}
                          step={50}
                        />
                        <ProNumberField
                          id="pro-gas-mo"
                          label="Gas + Electric ($/mo)"
                          value={proInput.monthlyGasElectricBill}
                          onChange={(v) => updatePro('monthlyGasElectricBill', v)}
                          step={50}
                        />
                        <ProNumberField
                          id="pro-payroll-mo"
                          label="Payroll ($/mo)"
                          value={proInput.monthlyPayroll}
                          onChange={(v) => updatePro('monthlyPayroll', v)}
                          step={100}
                        />
                        <ProNumberField
                          id="pro-maint-pct"
                          label="Maint. & Supplies (%)"
                          value={proInput.maintenancePercentOfGross}
                          onChange={(v) => updatePro('maintenancePercentOfGross', v)}
                          step={0.5}
                          min={0}
                          max={25}
                        />
                      </div>
                    </section>

                    {/* 2. Interactive Real-World Deal & Value-Add Levers */}
                    <DealLeversPanel
                      levers={levers}
                      syncedLocation={syncedLocation}
                      managerSalaryAnnual={proInput.managerSalaryAnnual}
                      onChangeManagerSalary={(nextSalary) => updatePro('managerSalaryAnnual', nextSalary)}
                      onUpdateLevers={updateLevers}
                      onToggleChip={toggleValueAddChip}
                      isProLocked={!proAccess.unlocked}
                      onRequestUpgrade={openUpgradeModal}
                    />

                    {/* 3. Real Capital Stack */}
                    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <Sliders className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                          <h2 className="text-sm font-bold text-[#1B365D]">3. Real Capital Stack</h2>
                        </div>
                        <ClickableMetric
                          metricKey="true_cash_to_close"
                          surface="light"
                          className="text-[11px] font-mono font-bold tabular-nums text-[#1B365D]"
                          value={`True Cash ${fmtUSD(pricing.effectiveTrueCashToClose)}`}
                        />
                      </div>

                      {/* Capital Stack Proportion Strip */}
                      <div className="space-y-1.5">
                        <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 border border-slate-200">
                          <div
                            style={{ width: `${proOutput.capitalStack.buyerDownPercent}%` }}
                            className="bg-[#2BB3A3] h-full"
                            title={`Buyer Down: ${proOutput.capitalStack.buyerDownPercent}%`}
                          />
                          <div
                            style={{ width: `${proOutput.capitalStack.sellerNotePercent}%` }}
                            className="bg-[#C8A661] h-full"
                            title={`Seller Note: ${proOutput.capitalStack.sellerNotePercent}%`}
                          />
                          <div
                            style={{ width: `${proOutput.capitalStack.sbaLoanPercent}%` }}
                            className="bg-[#1B365D] h-full"
                            title={`SBA 7(a): ${proOutput.capitalStack.sbaLoanPercent}%`}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                          <span>Down {proOutput.capitalStack.buyerDownPercent}% ({fmtUSD(proOutput.capitalStack.buyerDownPayment)})</span>
                          <span>Seller {proOutput.capitalStack.sellerNotePercent}% ({fmtUSD(proOutput.capitalStack.sellerNotePrincipal)})</span>
                          <span className="font-semibold text-[#1B365D]">
                            SBA {proOutput.capitalStack.sbaLoanPercent}% ({fmtUSD(proOutput.capitalStack.sbaLoanPrincipal)})
                          </span>
                        </div>
                      </div>

                      {/* Buyer Down Payment Slider */}
                      {(() => {
                        const downTone: PrecisionSliderTone =
                          pricing.effectiveDscr >= 1.25
                            ? 'emerald'
                            : pricing.effectiveDscr >= 1.15
                              ? 'amber'
                              : 'red';
                        return (
                          <PrecisionSlider
                            id="pro-down-pct"
                            label="Buyer Down Payment"
                            value={proInput.downPaymentPercent}
                            min={10}
                            max={50}
                            step={1}
                            accentTone={downTone}
                            formatValue={(v) =>
                              `${v}% (${fmtUSD(proOutput.capitalStack.buyerDownPayment)})`
                            }
                            formatTooltip={(v) =>
                              `${v}% Down · ${pricing.effectiveDscr.toFixed(2)}x DSCR`
                            }
                            onDragStateChange={setIsAdjustingDeal}
                            onChange={(v) => updatePro('downPaymentPercent', v)}
                            markers={[
                              {
                                value: 10,
                                label: '10% SBA Min',
                                tone: 'gold',
                                onClick: () => updatePro('downPaymentPercent', 10),
                              },
                              {
                                value: 20,
                                label: '20% Standard',
                                tone: 'navy',
                                onClick: () => updatePro('downPaymentPercent', 20),
                              },
                              {
                                value: 30,
                                label: '30% Conservative',
                                tone: 'emerald',
                                onClick: () => updatePro('downPaymentPercent', 30),
                              },
                            ]}
                            helperLeft="10%"
                            helperRight="50%"
                          />
                        );
                      })()}

                      {/* Seller Standby Note */}
                      <div className="p-3.5 rounded-md bg-[#F4F7FA] border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#1B365D]">Seller Standby Note</span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {fmtUSD(proOutput.capitalStack.sellerNotePrincipal)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <ProNumberField
                            id="pro-seller-pct"
                            label="% Price"
                            value={proInput.sellerNotePercent}
                            onChange={(v) => updatePro('sellerNotePercent', Math.min(85, Math.max(0, v)))}
                            step={5}
                            min={0}
                            max={85}
                          />
                          <ProNumberField
                            id="pro-seller-rate"
                            label="Rate %"
                            value={proInput.sellerNoteRatePercent}
                            onChange={(v) => updatePro('sellerNoteRatePercent', v)}
                            step={0.5}
                            min={0}
                            max={14}
                          />
                          <ProNumberField
                            id="pro-seller-term"
                            label="Term (yr)"
                            value={proInput.sellerNoteTermYears}
                            onChange={(v) => updatePro('sellerNoteTermYears', Math.max(1, v))}
                            step={1}
                            min={1}
                            max={15}
                          />
                          <div>
                            <label
                              htmlFor="pro-standby"
                              className="block text-[11px] font-semibold text-slate-600 mb-1"
                            >
                              Standby
                            </label>
                            <select
                              id="pro-standby"
                              value={proInput.sellerStandbyMonths}
                              onChange={(e) => updatePro('sellerStandbyMonths', Number(e.target.value))}
                              className="w-full min-h-[42px] lg:min-h-[36px] px-2 py-1 text-xs font-mono border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                            >
                              <option value={0}>0 mo</option>
                              <option value={12}>12 mo</option>
                              <option value={24}>24 mo</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Auto-Calculated SBA 7(a) / 504 Senior Loan */}
                      <div className="p-3.5 rounded-md bg-white border border-slate-200 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#1B365D]">
                            {pricing.realEstateAmortizationActive && proAccess.unlocked
                              ? 'SBA 7(a) / 504 Blended Loan (25-Yr RE)'
                              : 'SBA 7(a) Loan (Auto-Remainder)'}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-[#1B365D]">
                            {fmtUSD(proOutput.capitalStack.sbaLoanPrincipal)} · {fmtUSD(proOutput.capitalStack.sbaMonthlyPayment)}/mo
                          </span>
                        </div>
                        {pricing.realEstateAmortizationActive && proAccess.unlocked && (
                          <div className="text-[11px] font-medium text-[#2BB3A3] bg-[#F4F7FA] border border-[#2BB3A3]/25 rounded px-2.5 py-1.5">
                            Real Estate Included active: SBA amortization automatically expanded to{' '}
                            <strong>{REAL_ESTATE_SBA_TERM_YEARS} years</strong> and occupancy set to{' '}
                            <strong>0.0% Rent</strong>.
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-3">
                          <ProNumberField
                            id="pro-sba-rate"
                            label="SBA Rate (%)"
                            value={proInput.sbaRatePercent}
                            onChange={(v) => updatePro('sbaRatePercent', v)}
                            step={0.25}
                            min={4}
                            max={16}
                          />
                          <ProNumberField
                            id="pro-sba-term"
                            label={
                              pricing.realEstateAmortizationActive && proAccess.unlocked
                                ? 'Active SBA Term (25-Yr RE)'
                                : 'SBA Term (Years)'
                            }
                            value={
                              pricing.realEstateAmortizationActive && proAccess.unlocked
                                ? pricing.effectiveSbaTermYears
                                : proInput.sbaTermYears
                            }
                            onChange={(v) => updatePro('sbaTermYears', Math.max(1, v))}
                            step={1}
                            min={5}
                            max={25}
                          />
                        </div>
                      </div>
                    </section>
                  </div>

                  {/* RIGHT COLUMN (7 cols, Sticky): Live DSCR Gauge, Pricing Band, Plain-English Verdict, Advisor & Interactive Charts */}
                  <div className="order-1 lg:order-2 lg:col-span-7 lg:sticky lg:top-20 space-y-5 min-w-0">
                    {/* Mobile Compact Sticky DSCR Dock */}
                    <div className="lg:hidden sticky top-[56px] z-20 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm">
                      <DscrGaugeDial
                        dscr={pricing.effectiveDscr}
                        layout="horizontal-compact"
                        isLiveAdjusting={isAdjustingDeal}
                        sbaTargetPrice={pricing.maxSbaBankableOffer}
                        currentAskingPrice={proInput.askingPrice}
                        onSnapToSba={() => applyRecommendedPrice('max_sba')}
                        subtitle={`Yr-1 CF ${fmtUSD(pricing.effectiveYear1NetCashFlow)} · Debt ${fmtUSD(pricing.effectiveMonthlyDebtService)}/mo`}
                      />
                    </div>

                    {/* Live Pricing Band Summary (Hoisted Admin Toggle & Single Asking Slider in Left Column) */}
                    <LivePricingBandBar
                      askingPrice={proInput.askingPrice}
                      onChangeAskingPrice={(nextPrice) => updatePro('askingPrice', nextPrice)}
                      onSnapPrice={applyRecommendedPrice}
                      onChangeValuationMode={setValuationMode}
                      pricing={pricing}
                      syncedLocation={syncedLocation}
                      propertyLabel={proInput.propertyLabel}
                      compact
                      hideAdminHeader
                      hideAskingSlider
                      isInstitutionalLocked={!proAccess.unlocked}
                      isAdmin={proAccess.isAdmin}
                      viewPerspective={viewPerspective}
                      onChangeViewPerspective={setViewPerspective}
                      onRequestUpgrade={openUpgradeModal}
                    />

                    {/* Desktop Precision DSCR Gauge + 4 Telemetry Readouts */}
                    <div className="hidden lg:grid lg:grid-cols-12 gap-4 bg-white border border-slate-200 rounded-lg p-5 shadow-sm items-center">
                      <div className="lg:col-span-6 space-y-2">
                        <div className="text-xs font-bold text-[#1B365D] flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                          <span>Live Lender DSCR Gauge</span>
                          <ClickableMetric
                            metricKey="dscr"
                            surface="light"
                            className="font-mono text-[11px] font-bold text-[#1B365D]"
                            value={`Debt ${fmtUSD(pricing.effectiveAnnualDebtService)}/yr`}
                          />
                        </div>
                        <DscrGaugeDial
                          dscr={pricing.effectiveDscr}
                          isLiveAdjusting={isAdjustingDeal}
                          sbaTargetPrice={pricing.maxSbaBankableOffer}
                          currentAskingPrice={proInput.askingPrice}
                          onSnapToSba={() => applyRecommendedPrice('max_sba')}
                          subtitle={`Yr-1 Net CF: ${fmtUSD(pricing.effectiveYear1NetCashFlow)} · CoC ${pricing.effectiveCashOnCashPercent.toFixed(1)}%`}
                        />
                      </div>

                      <div className="lg:col-span-6 grid grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded-md bg-[#F4F7FA] border border-slate-200">
                          <div className="text-[10px] font-medium text-slate-500">
                            Asking / Multiple
                          </div>
                          <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#1B365D]">
                            {fmtUSD(proInput.askingPrice)}
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-slate-500">
                            {pricing.askingSdeMultiple.toFixed(2)}x SDE
                            {pricing.askingEbitdaMultiple > 0
                              ? ` · ${pricing.askingEbitdaMultiple.toFixed(2)}x EBITDA`
                              : ''}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-md bg-[#F4F7FA] border border-slate-200">
                          <div className="text-[10px] font-medium text-slate-500">
                            Max 1.25x SBA Offer
                          </div>
                          <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-emerald-700">
                            {fmtUSD(pricing.maxSbaBankableOffer)}
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-slate-500">
                            Debt {fmtUSD(pricing.effectiveMonthlyDebtService)}/mo
                          </div>
                        </div>
                        <div className="p-2.5 rounded-md bg-[#F4F7FA] border border-slate-200">
                          <div className="text-[10px] font-medium text-slate-500">
                            Est. Annual SDE
                          </div>
                          <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#1B365D]">
                            {fmtUSD(pricing.verifiedAnnualSde)}
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-slate-500">
                            EBITDA {fmtUSD(pricing.verifiedAnnualEbitda)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-md bg-[#F4F7FA] border border-slate-200">
                          <div className="text-[10px] font-medium text-slate-500">
                            Year-1 Net Cash Flow
                          </div>
                          <div
                            className={`mt-0.5 text-sm font-bold font-mono tabular-nums ${
                              pricing.effectiveYear1NetCashFlow >= 0
                                ? 'text-emerald-700'
                                : 'text-red-700'
                            }`}
                          >
                            {fmtUSD(pricing.effectiveYear1NetCashFlow)}
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-slate-500">
                            CoC {pricing.effectiveCashOnCashPercent.toFixed(1)}% · Cash{' '}
                            {fmtUSD(pricing.effectiveTrueCashToClose)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Executive Deal Advisor */}
                    <DealAdvisorPanel />

                    {/* Plain-English Translation Layer for DSCR, Rent %, UPG %, Recast Net/Payback & CapEx */}
                    {(() => {
                      const monthlyUtilities =
                        Math.max(0, proInput.monthlyWaterSewerBill) +
                        Math.max(0, proInput.monthlyGasElectricBill);
                      const utilityToRevPct =
                        proInput.monthlyGrossRevenue > 0
                          ? pctOfBase(monthlyUtilities, proInput.monthlyGrossRevenue)
                          : 19.5;
                      const leaseYrs =
                        levers.leaseTerm === '10_plus' ? 12 : levers.leaseTerm === '5_9' ? 7 : 3;
                      const dealPlain = translateDealMetrics({
                        propertyLabel:
                          syncedLocation?.address || proInput.propertyLabel || 'Active Deal Model',
                        askingPrice: proInput.askingPrice,
                        annualGrossRevenue: proInput.monthlyGrossRevenue * 12,
                        monthlyRent: effectiveMonthlyRent,
                        realEstateIncluded: isRealEstateIncluded,
                        annualSde: pricing.verifiedAnnualSde,
                        dscr: pricing.effectiveDscr,
                        adjustedMultiple: pricing.adjustedMultiple,
                        year1NetCashFlow: pricing.effectiveYear1NetCashFlow,
                        maxSbaBankableOffer: pricing.maxSbaBankableOffer,
                        utilityToRevenuePercent: utilityToRevPct,
                        leaseRemainingYears: leaseYrs,
                        capexDeduction: pricing.equipmentValuation.fiveYearRetoolCapexLiability,
                      });

                      const activeCleanbiToken =
                        syncedLocation?.score ?? syncedLocation?.grade ?? levers.cleanbiBand;
                      const showOffMarketInventoryLink = shouldShowDealAnalyzerIntake({
                        dscr: pricing.effectiveDscr,
                        cleanbi: activeCleanbiToken,
                      });

                      return (
                        <div className="space-y-4">
                          <PlainEnglishVerdictBox
                            eyebrow="What This Deal Means in Plain English + Exact Next Move"
                            verdictLabel={dealPlain.verdictLabel}
                            tone={dealPlain.tone}
                            verdictText={dealPlain.plainEnglishVerdict}
                            exactNextMove={dealPlain.exactNextMove}
                            testId="deal-analyzer-plain-english-verdict"
                          />

                          {showOffMarketInventoryLink && (
                            <GrandStageIntakeLink
                              source="deal_analyzer"
                              tone="light"
                              address={
                                syncedLocation?.address || proInput.propertyLabel || undefined
                              }
                              rev={proInput.monthlyGrossRevenue * 12}
                              sde={pricing.verifiedAnnualSde}
                              cleanbi={activeCleanbiToken}
                              lease={isRealEstateIncluded ? 'owned_re' : leaseYrs}
                              dscr={pricing.effectiveDscr}
                              showCaption
                              className="px-1"
                              testId="deal-analyzer-grand-stage-intake"
                            />
                          )}

                          <PlainEnglishMetricGrid
                            title="Plain-English Metric Decoder (DSCR, Rent %, UPG %, Recast SDE & Payback)"
                            subtitle="Every underwriting ratio—including Recast SDE (Seller's Discretionary Earnings)—explained in plain operator terms with the exact next move."
                            metrics={dealPlain.metrics}
                            testId="deal-analyzer-plain-english-grid"
                          />

                          <GatedActionPlanCard
                            unlocked={Boolean(
                              proAccess.unlocked ||
                                canDownloadPacketPdf ||
                                hasJourneyDealDeliverables ||
                                hasJourneyOperatorPro ||
                                isJourneyAdmin
                            )}
                            summary={dealPlain}
                            propertyLabel={
                              syncedLocation?.address || proInput.propertyLabel || 'Active Deal Model'
                            }
                            onUnlockMemo={() => navigateToPath('/pricing#acquisition-memo')}
                            onUnlockBundle={() => navigateToPath('/pricing#buyer-bundle')}
                            onUnlockPro={() =>
                              openUpgradeModal(
                                'Full Plain-English Action Plan, Counter-Offer Script & Operator Pro',
                                'pro_monthly'
                              )
                            }
                            testId="deal-analyzer-gated-action-plan"
                          />
                        </div>
                      );
                    })()}

                    {/* Two High-Impact Recharts Analytics (Waterfall + Expense/Margin Donut) */}
                    <DealAnalyticsChartsRow />

                    {/* 5-Year Cumulative Cash Flow & Equity Growth Area Chart */}
                    <FiveYearEquityAreaChart data={proOutput.fiveYearCurve} />
                  </div>
                </div>

                {/* FULL-WIDTH BELOW 2-COLUMN WORKSPACE: 3-Scenario Comparison */}
                <div className="space-y-5 min-w-0">

                  {/* Side-by-Side 3-Column Scenario Comparison */}
                  <section
                    aria-label="Side-by-side scenario comparison"
                    className="bg-white border border-slate-200 rounded-lg overflow-hidden"
                  >
                      <div className="px-5 py-3.5 bg-[#F4F7FA] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-sm font-bold text-[#1B365D]">
                            Side-by-Side 3-Scenario Comparison
                          </h2>
                          <p className="text-xs text-slate-500">
                            Instant underwriting across As-Is, Value-Add / Retool, and Seller-Financed structures.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleOpenPdf}
                          className="min-h-[40px] lg:min-h-0 text-xs font-bold text-[#1B365D] hover:text-[#2BB3A3] underline underline-offset-4 whitespace-nowrap inline-flex items-center gap-1"
                        >
                          {!proAccess.unlocked && <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />}
                          <span>Print Underwriting Sheet →</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                        {scenariosList.map((sc) => {
                          const isFeatured = sc.id === 'value_add';
                          const dscrColor =
                            sc.dscrTier === 'bankable'
                              ? 'text-emerald-700'
                              : sc.dscrTier === 'borderline'
                                ? 'text-amber-700'
                                : 'text-red-700';

                          return (
                            <div
                              key={sc.id}
                              className={`p-4 space-y-3 ${
                                isFeatured ? 'bg-[#F4F7FA]/75 border-t-2 border-t-[#2BB3A3] md:border-t-2' : 'bg-white'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1">
                                  <h3 className="text-sm font-bold text-[#1B365D]">{sc.name}</h3>
                                  {isFeatured && (
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#2BB3A3]">
                                      Highest Equity
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                  {sc.subtitle}
                                </p>
                              </div>

                              <dl className="space-y-2 text-xs">
                                <div className="flex items-center justify-between">
                                  <dt className="text-slate-500">Cash to Close</dt>
                                  <dd>
                                    <ClickableMetric
                                      metricKey="true_cash_to_close"
                                      surface="light"
                                      className="font-mono font-semibold tabular-nums text-[#1B365D]"
                                      value={fmtUSD(sc.cashToClose)}
                                    />
                                  </dd>
                                </div>
                                <div className="flex items-center justify-between">
                                  <dt className="text-slate-500">Yr-1 Net Cash Flow</dt>
                                  <dd>
                                    <ClickableMetric
                                      metricKey="year_1_cash_flow"
                                      surface="light"
                                      className={`font-mono font-semibold tabular-nums ${
                                        sc.year1NetCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                                      }`}
                                      value={fmtUSD(sc.year1NetCashFlow)}
                                    />
                                  </dd>
                                </div>
                                <div className="flex items-center justify-between">
                                  <dt className="text-slate-500">Lender DSCR</dt>
                                  <dd>
                                    <ClickableMetric
                                      metricKey="dscr"
                                      surface="light"
                                      className={`font-mono font-extrabold tabular-nums ${dscrColor}`}
                                      value={`${sc.dscr.toFixed(2)}x`}
                                    />
                                  </dd>
                                </div>
                                <div className="flex items-center justify-between">
                                  <dt className="text-slate-500">Cash-on-Cash %</dt>
                                  <dd className="font-mono font-semibold tabular-nums text-[#1B365D]">
                                    {sc.cashOnCashPercent.toFixed(1)}%
                                  </dd>
                                </div>
                                <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                                  <dt className="font-semibold text-[#1B365D]">5-Yr Total Equity</dt>
                                  <dd className="font-mono text-sm font-extrabold tabular-nums text-[#1B365D]">
                                    {fmtUSD(sc.fiveYearTotalEquity)}
                                  </dd>
                                </div>
                              </dl>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                </div>
              </div>
            )}

            {/* TAB 2: EQUIPMENT & RETOOL */}
            {controlTab === 'equipment_retool' && (
              <div
                id="equipment-mix-section"
                className="space-y-5"
                role="tabpanel"
                aria-label="Equipment and Retool controls"
              >
                {/* Brand-Specific Equipment Depreciation & Asset-Floor Engine */}
                <EquipmentValuationPanel
                  equipmentInput={equipmentInput}
                  equipmentValuation={pricing.equipmentValuation}
                  assetFloorTriggered={pricing.assetFloorTriggered}
                  assetFloorBanner={pricing.assetFloorBanner}
                  cashFlowBusinessValuation={pricing.cashFlowBusinessValuation}
                  equipmentAgeBand={levers.equipmentAge}
                  onUpdateEquipmentInput={updateEquipmentInput}
                  onUpdateEquipmentTier={updateEquipmentTier}
                  onSelectEquipmentAgeBand={(band) => updateLevers({ equipmentAge: band })}
                  isProLocked={!proAccess.unlocked}
                  onRequestUpgrade={openUpgradeModal}
                />

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Left: Retool Note + Vend-Price & TPD Sliders */}
                  <div className="lg:col-span-6 space-y-5 min-w-0">
                    {/* Optional Equipment Retool Note */}
                    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="inline-flex items-center gap-2 text-sm font-bold text-[#1B365D]">
                          <input
                            type="checkbox"
                            checked={proInput.retoolEnabled}
                            onChange={(e) => updatePro('retoolEnabled', e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 accent-[#1B365D]"
                          />
                          <span>Include Equipment Retool Note Financing</span>
                        </span>
                        <span className="font-mono text-xs font-bold tabular-nums text-[#1B365D]">
                          {proInput.retoolEnabled
                            ? `${fmtUSD(proOutput.capitalStack.retoolMonthlyPayment)}/mo`
                            : 'Disabled'}
                        </span>
                      </label>
                      {proInput.retoolEnabled && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                          <ProNumberField
                            id="pro-retool-amt"
                            label="CapEx ($)"
                            value={proInput.retoolAmount}
                            onChange={(v) => updatePro('retoolAmount', v)}
                            step={5000}
                            min={0}
                          />
                          <ProNumberField
                            id="pro-retool-down"
                            label="Down %"
                            value={proInput.retoolDownPercent}
                            onChange={(v) => updatePro('retoolDownPercent', Math.min(100, Math.max(0, v)))}
                            step={5}
                            min={0}
                            max={100}
                          />
                          <ProNumberField
                            id="pro-retool-rate"
                            label="Rate %"
                            value={proInput.retoolRatePercent}
                            onChange={(v) => updatePro('retoolRatePercent', v)}
                            step={0.25}
                            min={0}
                            max={18}
                          />
                          <ProNumberField
                            id="pro-retool-term"
                            label="Term (yr)"
                            value={proInput.retoolTermYears}
                            onChange={(v) => updatePro('retoolTermYears', Math.max(1, v))}
                            step={1}
                            min={3}
                            max={10}
                          />
                        </div>
                      )}
                      <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600">
                          Need exact Dexter, Continental Girbau, LG, or B&amp;C fleet pricing?
                        </span>
                        <button
                          type="button"
                          data-testid="sim-pro-open-retool-builder"
                          onClick={() => navigateToPath('/equipment')}
                          className="font-bold text-[#1B365D] hover:text-[#1B7A78] inline-flex items-center gap-1 underline underline-offset-4 cursor-pointer"
                        >
                          <span>Launch Equipment Retool Builder (AAdvantage)</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                        </button>
                      </div>
                    </section>

                    {/* Vend-Price & TPD Equity Lever Sliders */}
                    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <TrendingUp className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                          <h2 className="text-sm font-bold text-[#1B365D]">
                            Vend-Price &amp; TPD Equity Lever
                          </h2>
                        </div>
                        <span className="text-[11px] font-mono font-bold tabular-nums text-emerald-700">
                          +{fmtUSD(proOutput.vendTpdLever.totalAnnualSdeLift)}/yr SDE
                        </span>
                      </div>

                      <SliderRow
                        id="pro-washers"
                        label="Washer Count"
                        value={proInput.washerCount}
                        min={10}
                        max={80}
                        step={1}
                        display={`${proInput.washerCount} washers`}
                        onChange={(v) => updatePro('washerCount', v)}
                      />

                      <SliderRow
                        id="pro-base-vend"
                        label="Current Avg Wash Vend Price"
                        value={proInput.baseAvgVendPrice}
                        min={2.5}
                        max={9.0}
                        step={0.25}
                        display={`$${proInput.baseAvgVendPrice.toFixed(2)}`}
                        onChange={(v) => updatePro('baseAvgVendPrice', v)}
                      />

                      <SliderRow
                        id="pro-vend-lift"
                        label="Target Vend Lift (+$/wash)"
                        value={proInput.vendLiftDollars}
                        min={0}
                        max={2.5}
                        step={0.25}
                        display={`+$${proInput.vendLiftDollars.toFixed(2)} → $${proOutput.vendTpdLever.newAvgVendPrice.toFixed(2)}`}
                        onChange={(v) => updatePro('vendLiftDollars', v)}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <SliderRow
                          id="pro-base-tpd"
                          label="Base Turns / Day"
                          value={proInput.baseTpd}
                          min={1.5}
                          max={7.5}
                          step={0.25}
                          display={`${proInput.baseTpd.toFixed(2)} TPD`}
                          onChange={(v) => updatePro('baseTpd', v)}
                        />
                        <SliderRow
                          id="pro-target-tpd"
                          label="Post-Retool Target TPD"
                          value={proInput.targetTpd}
                          min={1.5}
                          max={9.0}
                          step={0.25}
                          display={`${proInput.targetTpd.toFixed(2)} TPD`}
                          onChange={(v) => updatePro('targetTpd', v)}
                        />
                      </div>
                    </section>
                  </div>

                  {/* Right: Dollar-for-Dollar Vend & TPD Equity Impact Banner */}
                  <div className="lg:col-span-6 min-w-0">
                    <div className="bg-[#0A1628] text-white rounded-xl p-5 border border-slate-800 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
                            Dollar-for-Dollar Equity Lever ({proInput.washerCount} Washers)
                          </div>
                          <div className="text-sm font-semibold text-white mt-0.5">
                            +${proInput.vendLiftDollars.toFixed(2)}/wash (${proInput.baseAvgVendPrice.toFixed(2)} → ${proOutput.vendTpdLever.newAvgVendPrice.toFixed(2)}) &amp;{' '}
                            {proInput.baseTpd.toFixed(2)} → {proInput.targetTpd.toFixed(2)} TPD
                          </div>
                        </div>
                        <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
                          <div className="text-xs text-slate-300">
                            Exit Value Lift ({proInput.exitMultipleLow.toFixed(1)}x–{proInput.exitMultipleHigh.toFixed(1)}x)
                          </div>
                          <div className="text-xl font-extrabold text-[#C8A661]">
                            +{fmtUSD(proOutput.vendTpdLever.exitValueLiftLow)} – +{fmtUSD(proOutput.vendTpdLever.exitValueLiftHigh)}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800 text-xs">
                        <div>
                          <div className="text-slate-400 text-[11px]">Vend-Price SDE Lift</div>
                          <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                            +{fmtUSD(proOutput.vendTpdLever.vendPriceAnnualSdeLift)}/yr
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[11px]">TPD Volume SDE Lift</div>
                          <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                            +{fmtUSD(proOutput.vendTpdLever.tpdVolumeAnnualSdeLift)}/yr
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[11px]">Total Annual SDE Lift</div>
                          <div className="font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                            +{fmtUSD(proOutput.vendTpdLever.totalAnnualSdeLift)}/yr
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: SBA GUARDRAILS */}
            {controlTab === 'sba_guardrails' && (
              <div className="space-y-5" role="tabpanel" aria-label="SBA Guardrails controls">
                {/* Four Bank-Grade SBA Underwriting Guardrails */}
                <SbaGuardrailsPanel
                  guardrails={pricing.guardrails}
                  workingCapitalReserve={workingCapitalReserve}
                  onChangeWorkingCapitalReserve={setWorkingCapitalReserve}
                  monthlyWaterSewerBill={proInput.monthlyWaterSewerBill}
                  monthlyGasElectricBill={proInput.monthlyGasElectricBill}
                  onChangeUtilityBills={(patch) => updateSimProInput(patch)}
                  isProLocked={!proAccess.unlocked}
                  onRequestUpgrade={openUpgradeModal}
                />

                {/* Water-Bill Reality Check Calibration & Verdict */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3 relative overflow-hidden">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2">
                        <Droplets className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                        <h2 className="text-sm font-bold text-[#1B365D]">
                          Water-Bill Reality Check Calibration
                        </h2>
                      </div>
                      {!proAccess.unlocked && (
                        <button
                          type="button"
                          onClick={() => openUpgradeModal('Water-Bill Reality Check Audit')}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B365D] hover:text-[#2BB3A3]"
                        >
                          <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                          <span>Pro</span>
                        </button>
                      )}
                    </div>
                    {!proAccess.unlocked ? (
                      <div className="rounded-md bg-[#F4F7FA] border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-slate-600">
                          Cross-verify seller claimed revenue against municipal water &amp; sewer bills with Pro ($149/mo).
                        </p>
                        <button
                          type="button"
                          onClick={() => openUpgradeModal('Water-Bill Reality Check Audit')}
                          className="min-h-[42px] md:min-h-[36px] px-3.5 py-1.5 rounded bg-[#1B365D] hover:bg-[#132948] text-white text-xs font-bold whitespace-nowrap shrink-0"
                        >
                          Unlock Audit
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <ProNumberField
                          id="pro-water-cal-bill"
                          label="Water+Sewer/mo"
                          value={proInput.monthlyWaterSewerBill}
                          onChange={(v) => updatePro('monthlyWaterSewerBill', v)}
                          step={50}
                        />
                        <ProNumberField
                          id="pro-water-kgal"
                          label="$/1,000 Gal"
                          value={proInput.waterSewerCostPerKGal}
                          onChange={(v) => updatePro('waterSewerCostPerKGal', Math.max(2, v))}
                          step={0.5}
                          min={2}
                          max={50}
                        />
                        <ProNumberField
                          id="pro-gal-cycle"
                          label="Gal / Wash"
                          value={proInput.gallonsPerWashCycle}
                          onChange={(v) => updatePro('gallonsPerWashCycle', Math.max(12, v))}
                          step={1}
                          min={12}
                          max={45}
                        />
                      </div>
                    )}
                  </section>

                  <div className="lg:col-span-7 min-w-0">
                    {!proAccess.unlocked ? (
                      <div className="border border-[#1B365D]/20 bg-[#F4F7FA] rounded-lg p-5 flex flex-col justify-between space-y-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                              <Lock className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                              <span>Water-Bill Reality Check (Pro Feature)</span>
                            </div>
                            <span className="text-[11px] font-mono font-bold text-[#1B365D]">
                              $149/mo Pro
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            Automatically converts municipal water &amp; sewer consumption into implied monthly wash cycles and flags overstated seller claims before you submit an LOI.
                          </p>
                          <div className="grid grid-cols-2 gap-3 pt-1 select-none opacity-60">
                            <div className="bg-white border border-slate-200 rounded-md p-3">
                              <div className="text-[11px] text-slate-500">Implied Monthly Gross</div>
                              <div className="mt-0.5 text-lg font-extrabold font-mono text-slate-400">
                                $••,•••/mo
                              </div>
                            </div>
                            <div className="bg-white border border-slate-200 rounded-md p-3">
                              <div className="text-[11px] text-slate-500">Seller Claim Variance</div>
                              <div className="mt-0.5 text-lg font-extrabold font-mono text-slate-400">
                                ±••.%
                              </div>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openUpgradeModal('Water-Bill Reality Check Audit')}
                          className="w-full min-h-[38px] px-4 py-2 rounded-md bg-[#1B365D] hover:bg-[#132948] text-white text-xs font-bold transition-colors"
                        >
                          Unlock Water-Bill Reality Check with Pro
                        </button>
                      </div>
                    ) : (
                      <div
                        className={`border rounded-lg p-5 flex flex-col justify-between space-y-3 ${waterTone.card}`}
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                              {proOutput.waterReality.verdict === 'inflated_verify' ||
                              proOutput.waterReality.verdict === 'not_provided' ? (
                                <AlertTriangle className={`w-4 h-4 ${waterTone.iconColor}`} aria-hidden="true" />
                              ) : (
                                <CheckCircle2 className={`w-4 h-4 ${waterTone.iconColor}`} aria-hidden="true" />
                              )}
                              <span>Water-Bill Reality Check</span>
                            </div>
                            <span
                              data-testid="simpro-water-verdict-badge"
                              className={`text-[11px] font-bold px-2 py-0.5 rounded border ${waterTone.badge}`}
                            >
                              {proOutput.waterReality.verdictLabel}
                            </span>
                          </div>

                          {proOutput.waterReality.verdict === 'not_provided' ? (
                            <div className="rounded-md bg-white border border-amber-200 p-3 text-xs text-amber-950">
                              <strong>Not provided — verification owed.</strong> No municipal water/sewer bill or metered gallon reading has been entered for this store. Implied turns, implied revenue, and variance are intentionally withheld until actual bills are entered.
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-3 pt-1">
                              <div className="bg-white border border-slate-200/80 rounded-md p-3">
                                <div className="text-[11px] text-slate-500">Implied Monthly Gross</div>
                                <div className="mt-0.5">
                                  <ClickableMetric
                                    metricKey="utility_variance"
                                    surface="light"
                                    className="text-lg font-extrabold font-mono tabular-nums text-[#1B365D]"
                                    value={fmtUSD(proOutput.waterReality.impliedMonthlyGrossRevenue)}
                                  />
                                </div>
                                <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                                  {proOutput.waterReality.impliedMonthlyWashCycles.toLocaleString()} washes/mo
                                </div>
                              </div>
                              <div className="bg-white border border-slate-200/80 rounded-md p-3">
                                <div className="text-[11px] text-slate-500">Seller Claimed vs. Water</div>
                                <div className="mt-0.5">
                                  <ClickableMetric
                                    metricKey="utility_variance"
                                    surface="light"
                                    className="text-lg font-extrabold font-mono tabular-nums text-[#1B365D]"
                                    value={`${proOutput.waterReality.variancePercent >= 0 ? '+' : ''}${proOutput.waterReality.variancePercent}%`}
                                  />
                                </div>
                                <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                                  Claimed {fmtUSD(proOutput.waterReality.sellerClaimedMonthlyGross)}/mo
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        <p className="text-xs text-slate-700 leading-relaxed">
                          {proOutput.waterReality.guidance}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Canonical Explainable Confidence + Two Mandatory Lists (Synced from BOV Engine) */}
            {canonicalBovResult && (
              <BovExplainableConfidenceCard
                confidence={canonicalBovResult.explainableConfidence}
                underwritingModeLabel={canonicalBovResult.underwritingModeLabel}
                waterAuditStatusLabel={canonicalBovResult.waterAuditStatusLabel}
                waterPhysicsAudit={canonicalBovResult.waterPhysicsAudit}
                sourceDisagreementNote={canonicalBovResult.canonicalMarket.sourceDisagreementNote}
              />
            )}

            {/* Unit 5: Water-Bill Reverse-Engineer Revenue Audit (+14%) & Lease/Tax Verification (+8% -> 96% Cap) */}
            <WaterBillAuditCard
              statedMonthlyRevenue={proInput.monthlyGrossRevenue}
              defaultMonthlyWaterSpend={proInput.monthlyWaterSewerBill}
              defaultAvgVendPrice={proInput.baseAvgVendPrice}
              savedAudit={waterAudit}
              leaseAndTaxConfirmed={leaseAndTaxConfirmed}
              onAuditComplete={setWaterAudit}
              onToggleLeaseAndTaxConfirmed={setLeaseAndTaxConfirmed}
              propertyAddress={syncedLocation?.address || proInput.propertyLabel || undefined}
              askingPrice={proInput.askingPrice}
              onNavigate={navigateToPath}
            />

            {/* Unit 10: Contextual 3-Card Next Move Action Bar */}
            <ContextualDealActionBar
              address={syncedLocation?.address || proInput.propertyLabel || 'Active Laundromat Deal'}
              cleanbiGrade={syncedLocation?.grade ?? null}
              cleanbiScore={syncedLocation?.score ?? null}
              askingPrice={proInput.askingPrice}
              estimatedRetoolCapex={
                pricing.equipmentValuation.fiveYearRetoolCapexLiability || null
              }
              userEmail={userEmail}
              onNavigate={navigateToPath}
            />

            {/* Connected Underwriting & Due-Diligence Cross-Links */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
                  Connected Acquisition Workflow
                </p>
                <span className="text-xs text-slate-500">
                  Syncs live with your active store inputs
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => navigateToPath('/')}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-white cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                    <span>CLEANBI™ Grade</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => navigateToPath('/laundromat-valuation-calculator')}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-white cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <ClipboardCheck className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                    <span>BOV &amp; Exit Engine</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigateToPath(
                      buildFunnelHandoffUrl('/due-diligence', {
                        address: syncedLocation?.address || proInput.propertyLabel,
                        askingPrice: proInput.askingPrice,
                        annualGrossRevenue: proInput.monthlyGrossRevenue * 12,
                        monthlyRent: effectiveMonthlyRent,
                        downPaymentPercent: proInput.downPaymentPercent,
                        sbaRatePercent: proInput.sbaRatePercent,
                      })
                    )
                  }
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-white cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-[#1B365D] shrink-0" aria-hidden="true" />
                    <span>Full 19-Point Audit &amp; BOV Dossier</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="sim-pro-workflow-equipment-btn"
                  onClick={() => navigateToPath('/equipment')}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs font-bold text-[#0A1628] transition hover:border-[#0A1628] hover:bg-white cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Wrench className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                    <span>Equipment Retool Builder</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-end gap-x-5 gap-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => navigateToPath('/doctrine')}
                  className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-[#0A1628] underline underline-offset-4 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span>Read The Laundromat Doctrine (/doctrine)</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigateToPath('/templates')}
                  className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-[#0A1628] underline underline-offset-4 cursor-pointer"
                >
                  <span>Lender-Ready Workbooks (/templates)</span>
                </button>
              </div>
            </div>

            <StoreComparisonDrawer
              open={comparisonDrawerOpen}
              onClose={() => setComparisonDrawerOpen(false)}
              stores={comparedStores}
              activeAddress={syncedLocation?.address || proInput.propertyLabel}
              onSelectStore={handleSelectComparedStore}
              onReturnToOriginalSubject={
                primarySubjectStore
                  ? () => handleSelectComparedStore(primarySubjectStore)
                  : undefined
              }
              onRemoveStore={removeComparedStore}
              onClearAll={clearComparedStores}
              onPinCurrentDeal={handlePinCurrentDealToCompare}
              onNavigate={navigateToPath}
              onUnlockMemo={() => navigateToPath('/pricing#acquisition-memo')}
            />

            <PdfPacketUnlockModal
              open={pdfUnlockOpen}
              onClose={() => setPdfUnlockOpen(false)}
              propertyAddress={syncedLocation?.address || proInput.propertyLabel}
              onChooseCreditPack={() =>
                openCreditPackModal(
                  'Unlock a 5-Grade Credit Pack ($49) to download the 3-page lender-ready underwriting PDF.'
                )
              }
              onChooseAcquisitionMemo={() => navigateToPath('/pricing#acquisition-memo')}
              onChooseProPlan={() =>
                openUpgradeModal('1-Click Branded Underwriting Sheet PDF Export', 'pro_monthly')
              }
            />

            <UnderwritingSheetPdfModal
              open={pdfOpen}
              onClose={() => setPdfOpen(false)}
              input={proInput}
              output={proOutput}
              syncedLocation={syncedLocation}
              levers={levers}
              pricing={pricing}
            />

            <ProPaywallModal
              open={paywallOpen}
              onClose={() => setPaywallOpen(false)}
              featureLabel={paywallFeature}
              initialTier={paywallTier}
              syncedAddress={syncedLocation?.address || proInput.propertyLabel}
              onVerifiedSubscription={(sub) => setVerifiedSub(sub)}
            />
          </div>
        </MetricInspectorProvider>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: GOOGLE WORKSPACE DEAL ROOM                                    */}
      {/* ==================================================================== */}
      {tab === 'workspace' && <GoogleWorkspaceSuite />}

      {/* ==================================================================== */}
      {/* TAB 3: BUILDOUT & MECHANICAL ENGINEERING SIZING SUITE                */}
      {/* ==================================================================== */}
      {tab === 'engineering' && (
        <FacilityEngineeringSuite
          compactHeader
          isAdmin={isBrokerAdmin}
          userEmail={userEmail}
          emailVerified={emailVerified}
          userRole={userRole}
          onNavigate={(path) => {
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', path);
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          }}
        />
      )}

      {/* ==================================================================== */}
      {/* INSTITUTIONAL BROKER OPINION OF VALUE (BOV) & EXIT STRATEGY ENGINE   */}
      {/* ==================================================================== */}
      {tab === 'valuation' && (
        <BovValuationCalculatorView
          onLoadIntoDealSimulator={() => {
            setTab('deal_pro');
            if (onNavigate) {
              onNavigate('/deal-analyzer');
            }
          }}
          onNavigate={onNavigate}
        />
      )}

      {/* ==================================================================== */}
      {/* SECONDARY UTILITY CALCULATORS (ROI, TPD, LOAN, MC, UTILITIES)        */}
      {/* ==================================================================== */}
      {tab !== 'deal_pro' &&
        tab !== 'valuation' &&
        tab !== 'engineering' &&
        tab !== 'workspace' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 border border-slate-200 rounded-lg bg-white p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#1B365D]">Inputs</h2>

            {tab === 'roi' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Purchase Price ($)" value={roiPrice} onChange={setRoiPrice} step={10000} min={1} />
                <NumberField label="Annual Revenue ($)" value={roiRev} onChange={setRoiRev} step={5000} />
                <NumberField label="Annual Expenses ($)" value={roiExp} onChange={setRoiExp} step={5000} />
                <NumberField label="Annual Financing Cost ($)" value={roiFinCost} onChange={setRoiFinCost} step={1000} />
                <NumberField label="Holding Period (Years)" value={roiYears} onChange={setRoiYears} step={1} min={1} max={30} />
              </div>
            )}

            {tab === 'tpd' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Washer Count" value={tpdMachines} onChange={setTpdMachines} step={1} min={1} />
                <NumberField label="Avg Capacity (lb)" value={tpdCap} onChange={setTpdCap} step={5} min={1} />
                <NumberField label="Operating Hours / Day" value={tpdHours} onChange={setTpdHours} step={1} min={1} max={24} />
                <NumberField label="Cycle Time (min)" value={tpdCycle} onChange={setTpdCycle} step={1} min={10} />
                <NumberField label="Utilization Rate (0-1)" value={tpdUtil} onChange={setTpdUtil} step={0.05} min={0.05} max={1} />
              </div>
            )}

            {tab === 'loan_dscr' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Total Purchase / Loan ($)" value={loanAmount} onChange={setLoanAmount} step={10000} min={1} />
                <NumberField label="Down Payment ($)" value={loanDown} onChange={setLoanDown} step={5000} min={0} />
                <NumberField label="Interest Rate (%)" value={loanRatePct} onChange={setLoanRatePct} step={0.25} min={0} max={25} />
                <NumberField label="Loan Term (Years)" value={loanYears} onChange={setLoanYears} step={1} min={1} max={30} />
                <div className="sm:col-span-2">
                  <NumberField label="Projected Annual NOI ($)" value={annualNoi} onChange={setAnnualNoi} step={5000} min={0} />
                </div>
              </div>
            )}

            {tab === 'montecarlo' && (
              <div className="space-y-4">
                <div className="rounded-lg bg-[#F4F7FA] border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700">
                  <strong>1,000-Iteration Institutional Risk Engine:</strong> Varies Turns Per Day (±{mcTpdShockPct}%), utility tariffs (±{mcUtilShockPct}%), and stochastic repair CapEx against your active deal debt stack ({fmtUSD(proOutput.capitalStack.totalStabilizedAnnualDebtService)}/yr debt).
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <NumberField label="Base Daily Gross Revenue ($)" value={mcDailyRev} onChange={setMcDailyRev} step={50} min={100} />
                  <NumberField label="TPD Demand Shock (±%)" value={mcTpdShockPct} onChange={setMcTpdShockPct} step={1} min={5} max={40} />
                  <NumberField label="Utility Tariff Shock (±%)" value={mcUtilShockPct} onChange={setMcUtilShockPct} step={1} min={5} max={45} />
                  <NumberField label="Base Annual Repair CapEx ($)" value={mcRepairCapEx} onChange={setMcRepairCapEx} step={1000} min={2000} />
                </div>
                <button
                  type="button"
                  onClick={() => setMcSeed((prev) => prev + 1)}
                  className="px-3.5 py-2 rounded-lg bg-[#1B365D] hover:bg-[#132847] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Re-Run 1,000 Stochastic Paths
                </button>
              </div>
            )}

            {tab === 'utilities' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Monthly Water (Gallons)" value={waterGal} onChange={setWaterGal} step={5000} />
                <NumberField label="Water Rate ($/gal)" value={waterRate} onChange={setWaterRate} step={0.001} />
                <NumberField label="Monthly Gas (Therms)" value={gasTherms} onChange={setGasTherms} step={50} />
                <NumberField label="Gas Rate ($/therm)" value={gasRate} onChange={setGasRate} step={0.05} />
                <NumberField label="Monthly Electric (kWh)" value={elecKwh} onChange={setElecKwh} step={100} />
                <NumberField label="Electric Rate ($/kWh)" value={elecRate} onChange={setElecRate} step={0.01} />
              </div>
            )}
          </section>

          <section className="lg:col-span-6 space-y-5">
            {output.error ? (
              <div role="alert" className="border border-red-200 bg-red-50 text-red-700 rounded-lg p-5 text-sm">
                {output.error}
              </div>
            ) : (
              <>
                <div className="border border-slate-200 rounded-lg bg-[#1B365D] text-white p-6">
                  <div className="text-xs text-white/70">{output.primaryLabel}</div>
                  <div className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#C8A661]">
                    {output.primaryDisplay}
                  </div>

                  {output.secondary && (
                    <div className="mt-4 pt-4 border-t border-white/15 flex items-baseline justify-between">
                      <span className="text-xs text-white/70">{output.secondary.label}</span>
                      <span className="text-lg font-semibold font-mono tabular-nums text-white">
                        {output.secondary.value}
                      </span>
                    </div>
                  )}
                </div>

                {output.result?.breakdown && (
                  <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                    <div className="px-5 py-3 bg-[#F4F7FA] border-b border-slate-200 text-xs font-semibold text-[#1B365D]">
                      Calculation Breakdown
                    </div>
                    <dl className="divide-y divide-slate-200 text-sm">
                      {Object.entries(output.result.breakdown).map(([key, val]) => (
                        <div key={key} className="px-5 py-3 flex items-center justify-between">
                          <dt className="text-slate-600 capitalize">
                            {key.replace(/([A-Z])/g, ' $1').trim()}
                          </dt>
                          <dd className="font-mono font-medium tabular-nums text-[#1B365D]">
                            {typeof val === 'number'
                              ? !Number.isFinite(val)
                                ? 'N/A'
                                : key.toLowerCase().includes('rate') || key.toLowerCase().includes('percent')
                                  ? `${val.toFixed(1)}%`
                                  : key.toLowerCase().includes('capacity')
                                    ? `${Math.round(val).toLocaleString('en-US')} lbs`
                                    : key.toLowerCase().includes('turn')
                                      ? val.toFixed(2)
                                      : key.toLowerCase().includes('year') ||
                                          key.toLowerCase().includes('mult') ||
                                          key.toLowerCase().includes('tpd') ||
                                          key.toLowerCase().includes('dscr')
                                        ? val.toFixed(2)
                                        : fmtUSD(val, 2)
                              : String(val)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                {((output.result?.insights && output.result.insights.length > 0) ||
                  (output.result?.warnings && output.result.warnings.length > 0) ||
                  (output.secondary?.result.warnings && output.secondary.result.warnings.length > 0)) && (
                  <div className="border border-slate-200 rounded-lg bg-white p-5 space-y-3">
                    <h3 className="text-xs font-semibold text-[#1B365D]">Analysis Notes</h3>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {output.result?.insights?.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                      {output.secondary?.result.insights?.map((note, idx) => (
                        <li key={`sec-${idx}`}>{note}</li>
                      ))}
                    </ul>
                    {[...(output.result?.warnings ?? []), ...(output.secondary?.result.warnings ?? [])].map(
                      (warn, idx) => (
                        <div
                          key={`warn-${idx}`}
                          className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2"
                        >
                          {warn}
                        </div>
                      )
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function ProNumberField({
  id,
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] font-semibold text-slate-600 mb-1">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(Number.isFinite(parsed) && parsed >= min ? parsed : min);
        }}
        className="w-full min-h-[42px] lg:min-h-[36px] px-2.5 py-1 text-xs font-mono tabular-nums text-[#1B365D] border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
      />
    </div>
  );
}

function SliderRow({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
        <label htmlFor={id}>{label}</label>
        <span className="font-mono font-bold tabular-nums text-[#1B365D]">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#1B365D]"
      />
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
}

function NumberField({ label, value, onChange, step = 1, min = 0, max }: NumberFieldProps) {
  const id = `calc-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-700 mb-1.5">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
      />
    </div>
  );
}
