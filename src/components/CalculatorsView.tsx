import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Coins,
  Columns3,
  Droplets,
  FileDown,
  Lock,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import {
  calculateDSCR,
  calculateLoan,
  calculateROI,
  calculateTPD,
  calculateUtilities,
  calculateValuation,
  MAX_ASKING_PRICE,
  MAX_MONTHLY_GROSS_REVENUE,
  monteCarloRevenue,
  REAL_ESTATE_SBA_TERM_YEARS,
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

type CalcTab =
  | 'deal_pro'
  | 'workspace'
  | 'engineering'
  | 'valuation'
  | 'roi'
  | 'tpd'
  | 'loan_dscr'
  | 'montecarlo'
  | 'utilities';

const CALC_TABS: { id: CalcTab; label: string }[] = [
  { id: 'deal_pro', label: 'Deal Simulator Pro' },
  { id: 'workspace', label: 'Google Workspace' },
  { id: 'engineering', label: 'Buildout & Mechanical' },
  { id: 'valuation', label: 'Valuation' },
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
  onOpenBrokerDossier?: () => void;
  isBrokerAdmin?: boolean;
  userEmail?: string | null;
  emailVerified?: boolean;
  userRole?: string | null;
}

export default function CalculatorsView({
  onOpenBrokerDossier,
  isBrokerAdmin = false,
  userEmail = null,
  emailVerified = false,
  userRole = null,
}: CalculatorsViewProps = {}) {
  const [tab, setTab] = useState<CalcTab>('deal_pro');
  const [controlTab, setControlTab] = useState<DashboardControlTab>('deal_financing');
  const [pdfOpen, setPdfOpen] = useState(false);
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

  function navigateToPath(path: string) {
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
      confidenceBreakdown,
      workingCapitalReserve,
    });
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
    leaseAndTaxConfirmed,
    intelStatus,
    confidenceBreakdown,
    comparedStores,
    primarySubjectStore,
    comparisonDrawerOpen,
    setComparisonDrawerOpen,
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
  } = useActiveDeal();

  function handleSelectComparedStore(store: ComparedStoreRecord) {
    if (store.gradeResultSnapshot) {
      syncCleanbiResult(store.gradeResultSnapshot, store.liveLookupSnapshot ?? null, store.coordinates, {
        isCompetitor: !store.isPrimarySubject,
        storeName: store.storeName,
        googleRating: store.googleRating,
        googleReviewCount: store.googleReviewCount,
      });
    } else {
      updateSimProInput({ propertyLabel: store.address });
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
    if (typeof window !== 'undefined' && window.location.search.length > 1) {
      hydrateFromUrlSearch(window.location.search);
      const params = new URLSearchParams(window.location.search);
      const focusSection = params.get('focusSection');
      if (focusSection) {
        handleConfidenceJump(focusSection);
      }
    }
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

  // Legacy Utility Calculators State
  const [valRev, setValRev] = useState(280000);
  const [valExp, setValExp] = useState(175000);
  const [valEquip, setValEquip] = useState(220000);
  const [valMethod, setValMethod] = useState<'income' | 'asset' | 'hybrid'>('income');
  const [valMult, setValMult] = useState(4.0);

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

  const [mcDailyRev, setMcDailyRev] = useState(850);
  const [mcVolatility, setMcVolatility] = useState(0.18);
  const [mcYears, setMcYears] = useState(5);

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
    if (tab === 'deal_pro' || tab === 'engineering' || tab === 'workspace') {
      return { primaryLabel: '', primaryDisplay: '', result: null, error: null };
    }
    try {
      if (tab === 'valuation') {
        const res = calculateValuation({
          annualRevenue: valRev,
          annualExpenses: valExp,
          equipmentValue: valEquip,
          method: valMethod,
          multiplier: valMult,
        });
        return {
          primaryLabel: 'Estimated Store Valuation',
          primaryDisplay: fmtUSD(res.value, 2),
          result: res,
          error: null,
        };
      }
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
        return {
          primaryLabel: 'Turns Per Machine Per Day',
          primaryDisplay: `${res.value.toFixed(2)} TPD`,
          result: res,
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
        const res = monteCarloRevenue({
          avgDailyRevenue: Math.max(1, mcDailyRev),
          volatility: Math.min(1, Math.max(0, mcVolatility)),
          simulations: 500,
          years: Math.max(1, Math.min(30, mcYears)),
        });
        return {
          primaryLabel: `Expected ${mcYears}-Year Revenue`,
          primaryDisplay: fmtUSD(res.value, 2),
          result: res,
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
    valRev,
    valExp,
    valEquip,
    valMethod,
    valMult,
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
    mcVolatility,
    mcYears,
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
    proOutput.waterReality.verdict === 'verified_conservative'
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

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2BB3A3]">
            <span>WashBizHub Institutional Underwriting</span>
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
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1B365D]">
            Deal Simulator Pro &amp; Financial Calculators
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Model real SBA 7(a)/504 + seller standby capital stacks up to $3.5M, SDE &amp; EBITDA multiples, 25-year Real Estate amortization, water-bill verification, and 5-year wealth projections.
          </p>
        </div>

        {tab === 'deal_pro' && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="analyzer-credits-pill"
              onClick={() => openCreditPackModal()}
              className="min-h-[42px] md:min-h-[38px] px-3 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] border border-[#C8A661]/55 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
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
              className="min-h-[42px] md:min-h-[38px] px-3.5 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
            {onOpenBrokerDossier && (
              <button
                type="button"
                onClick={onOpenBrokerDossier}
                className="min-h-[42px] md:min-h-[38px] px-3.5 py-2 rounded-md border border-[#1B365D]/25 bg-[#F4F7FA] hover:bg-slate-100 text-[#1B365D] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Open in /broker Dossier</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
              </button>
            )}
            {comparedStores.length >= 2 && (
              <button
                type="button"
                data-testid="calc-compare-stores-btn"
                onClick={() => setComparisonDrawerOpen(true)}
                className="min-h-[42px] md:min-h-[38px] px-3.5 py-2 rounded-md bg-[#2BB5B2] hover:bg-[#239c99] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Compare Stores ({comparedStores.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('workspace')}
              className="min-h-[42px] md:min-h-[38px] px-3.5 py-2 rounded-md border border-[#C8A661]/55 bg-[#0A1628] hover:bg-[#132542] text-[#E5C989] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
              <span>Export to Workspace</span>
            </button>
            <button
              type="button"
              data-testid="calc-underwriting-pdf-btn"
              onClick={handleOpenPdf}
              className="min-h-[42px] md:min-h-[38px] px-4 py-2 rounded-md bg-[#1B365D] hover:bg-[#132948] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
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

      {/* Calculator Segmented Tabs */}
      <div className="overflow-x-auto no-scrollbar pb-1">
        <div
          className="inline-flex items-center gap-1 p-1 bg-[#F4F7FA] border border-slate-200 rounded-md"
          role="tablist"
          aria-label="Financial calculators"
        >
          {CALC_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-[42px] lg:min-h-[34px] px-3.5 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] ${
                tab === item.id
                  ? 'bg-[#1B365D] text-white'
                  : 'text-slate-600 hover:text-[#1B365D]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: DEAL SIMULATOR PRO                                            */}
      {/* ==================================================================== */}
      {tab === 'deal_pro' && (
        <MetricInspectorProvider
          isAdmin={proAccess.isAdmin}
          viewPerspective={viewPerspective}
        >
          <div className="space-y-5">
            {/* Clean Public Paywall Conversion Banner (Hidden for Active Pro/Elite Subscribers & Broker Admins) */}
            {!proAccess.unlocked && (
              <div
                role="region"
                aria-label="Deal Simulator Pro Upgrade Banner"
                className="rounded-lg bg-[#0A1628] text-white border border-[#C8A661]/40 px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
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

            {/* UNIT 7: Executive Deal Advisor — Plain-English Verdict & Low/Mid/High Bands BEFORE Raw Charts/Tables */}
            <DealAdvisorPanel />

            {/* LAYER 2: Two High-Impact Recharts Analytics (Waterfall + Expense/Margin Donut) */}
            <DealAnalyticsChartsRow />

            {/* LAYER 3: Pinned 4 SBA Guardrail Badges + 3 Clean Progressive Disclosure Control Tabs */}
            <SbaGuardrailCompactStrip
              activeTab={controlTab}
              onSelectTab={setControlTab}
            />

            {/* TAB 1: DEAL & FINANCING */}
            {controlTab === 'deal_financing' && (
              <div className="space-y-5" role="tabpanel" aria-label="Deal and Financing controls">
                {/* Live Pricing Bar (Public locked to Buyer Mode; Admin gets Seller | Buyer | Broker Split) */}
                <LivePricingBandBar
                  askingPrice={proInput.askingPrice}
                  onChangeAskingPrice={(nextPrice) => updatePro('askingPrice', nextPrice)}
                  onSnapPrice={applyRecommendedPrice}
                  onChangeValuationMode={setValuationMode}
                  pricing={pricing}
                  syncedLocation={syncedLocation}
                  propertyLabel={proInput.propertyLabel}
                  isInstitutionalLocked={!proAccess.unlocked}
                  isAdmin={proAccess.isAdmin}
                  viewPerspective={viewPerspective}
                  onChangeViewPerspective={setViewPerspective}
                  onRequestUpgrade={openUpgradeModal}
                />

                {/* Interactive Real-World Deal Levers */}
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

                {/* PAIRED SLIDERS ↔ LIVE DSCR GAUGE COCKPIT (Side-by-side sticky on desktop, pinned top dock on mobile) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* LIVE LENDER DSCR GAUGE COCKPIT: Pinned above sliders on mobile, sticky beside sliders on desktop */}
                  <aside
                    aria-label="Live Lender DSCR Gauge and Underwriting Telemetry"
                    className="order-1 lg:order-2 lg:col-span-5 sticky top-[56px] lg:top-20 z-20 space-y-4 min-w-0"
                  >
                    {/* Mobile Compact Sticky Dock */}
                    <div className="lg:hidden bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm">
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

                    {/* Desktop Full Precision Instrument + Live $3.5M Underwriting Readout */}
                    <div className="hidden lg:block bg-white border border-slate-200 rounded-lg p-5 space-y-4 shadow-sm">
                      <div className="text-xs font-bold text-[#1B365D] flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <span>Live Lender DSCR Gauge</span>
                        <ClickableMetric
                          metricKey="dscr"
                          surface="light"
                          className="font-mono text-[11px] font-bold text-[#1B365D]"
                          value={`Yr-1 Debt ${fmtUSD(pricing.effectiveAnnualDebtService)} (${pricing.effectiveDscr.toFixed(2)}x)`}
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

                      {/* Live Underwriting Telemetry Grid synchronized 1:1 with sliders */}
                      <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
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
                            CoC {pricing.effectiveCashOnCashPercent.toFixed(1)}% · True Cash{' '}
                            {fmtUSD(pricing.effectiveTrueCashToClose)}
                          </div>
                        </div>
                      </div>
                    </div>
                  </aside>

                  {/* LEFT 7 COLS ON DESKTOP (Below sticky gauge on mobile): Interactive Sliders + P&L + Capital Stack */}
                  <div className="order-2 lg:order-1 lg:col-span-7 space-y-5 min-w-0">
                    {/* 1. Store Baseline & Operating Profile */}
                    <section
                      id="deal-baseline-section"
                      className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                          <h2 className="text-sm font-bold text-[#1B365D]">
                            1. Deal Baseline &amp; Live Underwriting Sliders
                          </h2>
                        </div>
                        <ClickableMetric
                          metricKey="sde_ebitda"
                          surface="light"
                          className="text-[11px] font-mono font-bold tabular-nums text-[#1B365D]"
                          value={`SDE ${fmtUSD(pricing.verifiedAnnualSde)}/yr`}
                        />
                      </div>

                      {/* Primary Live Sliders directly adjacent to the sticky DSCR Gauge */}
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
                        const rentToRevPct =
                          proInput.monthlyGrossRevenue > 0
                            ? (proInput.monthlyRent / proInput.monthlyGrossRevenue) * 100
                            : 0;
                        const rentTone: PrecisionSliderTone =
                          levers.valueAddChips.includes('real_estate_included')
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
                              value={Math.min(proAskingCap, Math.max(50_000, proInput.askingPrice))}
                              min={50_000}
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
                              helperLeft="$50k"
                              helperCenter={proAccess.unlocked ? '$1.0M (Auto-EBITDA)' : undefined}
                              helperRight={proAccess.unlocked ? '$3.5M' : '$750k Cap'}
                            />

                            <PrecisionSlider
                              id="pro-gross-slider"
                              label="Annual Gross Revenue (up to $2.5M)"
                              value={Math.min(
                                MAX_MONTHLY_GROSS_REVENUE * 12,
                                Math.max(60_000, proInput.monthlyGrossRevenue * 12)
                              )}
                              min={60_000}
                              max={MAX_MONTHLY_GROSS_REVENUE * 12}
                              step={5_000}
                              accentTone="navy"
                              formatValue={(v) => fmtUSD(v)}
                              formatTooltip={(v) =>
                                `${fmtUSD(v)}/yr (${fmtUSD(Math.round(v / 12))}/mo)`
                              }
                              onDragStateChange={setIsAdjustingDeal}
                              onChange={(v) =>
                                updatePro('monthlyGrossRevenue', Math.round(v / 12))
                              }
                              helperLeft="$60k/yr"
                              helperCenter="$1.25M/yr"
                              helperRight="$2.5M/yr"
                            />

                            <PrecisionSlider
                              id="pro-rent-slider"
                              label="Monthly Base + NNN Rent"
                              value={Math.min(35_000, Math.max(1500, proInput.monthlyRent))}
                              min={1500}
                              max={35_000}
                              step={100}
                              disabled={levers.valueAddChips.includes('real_estate_included')}
                              accentTone={rentTone}
                              formatValue={(v) =>
                                levers.valueAddChips.includes('real_estate_included')
                                  ? '$0/mo (25-Yr SBA RE)'
                                  : `${fmtUSD(v)}/mo`
                              }
                              formatTooltip={(v) =>
                                `${fmtUSD(v)}/mo · ${rentToRevPct.toFixed(1)}% of rev`
                              }
                              statusHint={
                                !levers.valueAddChips.includes('real_estate_included') ? (
                                  <span
                                    className={`text-[10px] font-mono tabular-nums font-semibold ${
                                      rentToRevPct <= 20
                                        ? 'text-emerald-700'
                                        : rentToRevPct <= 25
                                          ? 'text-amber-700'
                                          : 'text-red-700'
                                    }`}
                                  >
                                    {rentToRevPct.toFixed(1)}% rev
                                  </span>
                                ) : undefined
                              }
                              onDragStateChange={setIsAdjustingDeal}
                              onChange={(v) => updatePro('monthlyRent', v)}
                              markers={
                                !levers.valueAddChips.includes('real_estate_included')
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
                              helperLeft="$1.5k/mo"
                              helperRight="$35k/mo"
                            />
                          </div>
                        );
                      })()}

                      <div>
                        <label
                          htmlFor="pro-deal-label"
                          className="block text-xs font-medium text-slate-600 mb-1"
                        >
                          Deal / Property Label (appears on PDF sheet)
                        </label>
                        <input
                          id="pro-deal-label"
                          type="text"
                          value={proInput.propertyLabel ?? ''}
                          onChange={(e) => updatePro('propertyLabel', e.target.value)}
                          placeholder="e.g. Oakridge Plaza 28-Washer Store"
                          maxLength={120}
                          className="w-full min-h-[36px] px-3 py-1.5 text-xs text-[#1B365D] border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                        />
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <ProNumberField
                          id="pro-asking"
                          label="Exact Asking ($)"
                          value={proInput.askingPrice}
                          onChange={(v) => updatePro('askingPrice', v)}
                          step={10000}
                          min={25000}
                          max={MAX_ASKING_PRICE}
                        />
                        <ProNumberField
                          id="pro-gross-mo"
                          label="Claimed Gross ($/mo · $2.5M/yr max)"
                          value={proInput.monthlyGrossRevenue}
                          onChange={(v) => updatePro('monthlyGrossRevenue', v)}
                          step={500}
                          max={MAX_MONTHLY_GROSS_REVENUE}
                        />
                        <ProNumberField
                          id="pro-rent-mo"
                          label="Base + NNN Rent ($/mo)"
                          value={proInput.monthlyRent}
                          onChange={(v) => updatePro('monthlyRent', v)}
                          step={100}
                        />
                        <ProNumberField
                          id="pro-wdf-mo"
                          label="WDF / Commercial ($/mo)"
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
                          label="Attendant Payroll ($/mo)"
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

                    {/* 2. Real Capital Stack */}
                    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <Sliders className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                          <h2 className="text-sm font-bold text-[#1B365D]">2. Real Capital Stack</h2>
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
                            <strong>{REAL_ESTATE_SBA_TERM_YEARS} years</strong>.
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
                </div>

                {/* FULL-WIDTH BELOW COCKPIT: 5-Year Equity Curve + 3-Scenario Comparison */}
                <div className="space-y-5 min-w-0">
                  {/* 5-Year Cumulative Cash Flow & Equity Growth Area Chart */}
                  <FiveYearEquityAreaChart data={proOutput.fiveYearCurve} />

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
                              {proOutput.waterReality.verdict === 'inflated_verify' ? (
                                <AlertTriangle className={`w-4 h-4 ${waterTone.iconColor}`} aria-hidden="true" />
                              ) : (
                                <CheckCircle2 className={`w-4 h-4 ${waterTone.iconColor}`} aria-hidden="true" />
                              )}
                              <span>Water-Bill Reality Check</span>
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded border ${waterTone.badge}`}
                            >
                              {proOutput.waterReality.verdictLabel}
                            </span>
                          </div>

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

            {/* Unit 5: Water-Bill Reverse-Engineer Revenue Audit (+14%) & Lease/Tax Verification (+8% -> 96% Cap) */}
            <WaterBillAuditCard
              statedMonthlyRevenue={proInput.monthlyGrossRevenue}
              defaultMonthlyWaterSpend={proInput.monthlyWaterSewerBill}
              defaultAvgVendPrice={proInput.baseAvgVendPrice}
              savedAudit={waterAudit}
              leaseAndTaxConfirmed={leaseAndTaxConfirmed}
              onAuditComplete={setWaterAudit}
              onToggleLeaseAndTaxConfirmed={setLeaseAndTaxConfirmed}
            />

            {/* Unit 10: Contextual 3-Card Next Move Action Bar */}
            <ContextualDealActionBar
              address={syncedLocation?.address || proInput.propertyLabel || 'Active Laundromat Deal'}
              cleanbiGrade={syncedLocation?.grade ?? null}
              cleanbiScore={syncedLocation?.score ?? null}
              askingPrice={proInput.askingPrice}
              estimatedRetoolCapex={
                pricing.equipmentValuation.fiveYearRetoolCapexLiability || 150_000
              }
              userEmail={userEmail}
              onNavigate={navigateToPath}
            />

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
      {/* SECONDARY UTILITY CALCULATORS (VALUATION, ROI, TPD, LOAN, MC, UTIL)  */}
      {/* ==================================================================== */}
      {tab !== 'deal_pro' && tab !== 'engineering' && tab !== 'workspace' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 border border-slate-200 rounded-lg bg-white p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#1B365D]">Inputs</h2>

            {tab === 'valuation' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Annual Revenue ($)" value={valRev} onChange={setValRev} step={5000} />
                <NumberField label="Annual Expenses ($)" value={valExp} onChange={setValExp} step={5000} />
                <NumberField label="Equipment Value ($)" value={valEquip} onChange={setValEquip} step={5000} />
                <NumberField label="SDE / Income Multiple" value={valMult} onChange={setValMult} step={0.25} min={1} max={10} />
                <div className="sm:col-span-2">
                  <label htmlFor="val-method" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Methodology
                  </label>
                  <select
                    id="val-method"
                    value={valMethod}
                    onChange={(e) => setValMethod(e.target.value as 'income' | 'asset' | 'hybrid')}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  >
                    <option value="income">Income Multiple (SDE x Multiple)</option>
                    <option value="hybrid">Hybrid (60% Income + 40% Asset)</option>
                    <option value="asset">Asset Replacement Basis</option>
                  </select>
                </div>
              </div>
            )}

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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Avg Daily Revenue ($)" value={mcDailyRev} onChange={setMcDailyRev} step={50} min={1} />
                <NumberField label="Volatility (0-1)" value={mcVolatility} onChange={setMcVolatility} step={0.02} min={0} max={1} />
                <NumberField label="Horizon (Years)" value={mcYears} onChange={setMcYears} step={1} min={1} max={20} />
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
                              ? key.toLowerCase().includes('rate') || key.toLowerCase().includes('percent')
                                ? `${val.toFixed(1)}%`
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
