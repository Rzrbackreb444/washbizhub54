import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Compass,
  Droplets,
  ExternalLink,
  FileDown,
  FileText,
  Flame,
  Footprints,
  Landmark,
  Loader2,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import CleanbiScoreInfoTooltip from './CleanbiScoreInfoTooltip';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
  WORKSPACE_SCOPE,
} from '../lib/firebase';
import {
  CRM_SYNC_LABELS,
  type BrokerDeal,
  type CrmSyncStatus,
} from '../engines/broker-underwriting';
import {
  DEFAULT_LIVE_CALL_INPUTS,
  evaluateLiveDealUnderwriting,
} from '../engines/dossier-underwriting';
import { SCORE_NAME } from '../config/brand-constants';
import PlacesAddressInput from './PlacesAddressInput';
import DossierReconVisualStrip, {
  SourceStatusBadge,
} from './DossierReconVisualStrip';
import DossierPdfPreviewModal from './DossierPdfPreviewModal';
import UnderwritingProgressDeck from './UnderwritingProgressDeck';
import {
  InstitutionalEmptyState,
  StrategistDraftingSkeleton,
} from './InstitutionalStates';
import SystemHealthCard from './SystemHealthCard';
import LeaseRedFlagScorerCard from './LeaseRedFlagScorerCard';
import { DscrGaugeDial, ExpenseWaterfallBar } from './DealVisualCharts';
import GrossRevenueTrendChart from './GrossRevenueTrendChart';
import LivePricingBandBar from './LivePricingBandBar';
import SbaGuardrailsPanel from './SbaGuardrailsPanel';
import EquipmentValuationPanel from './EquipmentValuationPanel';
import { ClickableMetric, MetricInspectorProvider } from './MetricInspector';
import {
  DealAnalyticsChartsRow,
  SbaGuardrailCompactStrip,
  TopHeroKpiStrip,
  type DashboardControlTab,
} from './DealDashboardLayers';
import type { RevenueTrendMode } from '../engines/revenue-trend';
import {
  evaluateLeaseRedFlags,
  type AssignmentClauseRisk,
  type DemolitionClauseRisk,
} from '../engines/lease-scorer';
import type { ExpenseWaterfallSegment } from '../engines/deal-simulator-pro';
import { useActiveDeal } from '../context/ActiveDealContext';
import {
  EQUIPMENT_AGE_META,
  LEASE_TERM_META,
} from '../engines/active-deal-pricing';
import { buildMaintenanceHealthReport } from '../engines/portfolio-analytics';
import {
  DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS,
  evaluatePortfolioRoiProjection,
} from '../engines/portfolio-roi-projection';
import {
  buildLiveDealDossierSnapshotFromDossier,
  downloadPortfolioExecutivePdf,
} from '../lib/portfolioExecutivePdfExport';
import type {
  CapexRetoolRisk,
  DossierReconResponse,
  LiveCallBusinessInputs,
  SavedBrokerDossier,
  StrategistMode,
  StrategistOutput,
} from '../types/deal-dossier';

const OEM_RETOOL_HUB_URL = '/funding';

const STRATEGIST_MODES: {
  id: StrategistMode;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'buyer',
    label: 'Buyer Mode',
    shortLabel: 'Buyer',
    description: 'Target offer range (Low / Fair / Walk-Away), negotiation leverage & SBA structure.',
  },
  {
    id: 'seller',
    label: 'Seller / Listing Mode',
    shortLabel: 'Seller / BOV',
    description: 'Realistic BOV listing range, bankable vs. cash-only verdict & GSE positioning.',
  },
  {
    id: 'exit_strategy',
    label: 'Exit Strategy (6–18 Mo)',
    shortLabel: 'Exit Roadmap',
    description: 'Dollar-for-dollar pre-sale equity roadmap: vend lifts, lease extensions & WDF upside.',
  },
  {
    id: 'consulting',
    label: 'Consulting / Retool',
    shortLabel: 'Consulting',
    description: 'Expand vs. right-size vs. Dexter high-spin retool vs. add WDF vs. walk away.',
  },
];

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function NumericField({
  id,
  label,
  value,
  onChange,
  prefix,
  suffix,
  step = 'any',
  min = 0,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (next: number) => void;
  prefix?: string;
  suffix?: string;
  step?: string;
  min?: number;
}) {
  return (
    <label htmlFor={id} className="block space-y-1">
      <span className="block text-[11px] font-semibold text-slate-600">{label}</span>
      <div className="relative flex items-center">
        {prefix && (
          <span className="absolute left-2.5 text-xs font-mono text-slate-400 pointer-events-none">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type="number"
          min={min}
          step={step}
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            onChange(Number.isFinite(parsed) && parsed >= min ? parsed : 0);
          }}
          className={`w-full min-h-[36px] py-1.5 text-xs font-mono tabular-nums text-[#0A1628] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2] ${
            prefix ? 'pl-6' : 'pl-2.5'
          } ${suffix ? 'pr-11' : 'pr-2.5'}`}
        />
        {suffix && (
          <span className="absolute right-2.5 text-[11px] font-mono text-slate-400 pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
    </label>
  );
}

interface LiveDealDossierViewProps {
  prefilledDeal?: BrokerDeal | null;
}

export default function LiveDealDossierView({
  prefilledDeal,
}: LiveDealDossierViewProps) {
  const {
    syncedLocation,
    simProInput,
    levers,
    viewPerspective,
    equipmentInput,
    workingCapitalReserve,
    pricing,
    confidenceBreakdown,
    waterAudit,
    utilityRates,
    censusDemographics,
    portfolioLocations,
    portfolioEquipment,
    updateSimProInput,
    updateLevers,
    setViewPerspective,
    updateEquipmentInput,
    updateEquipmentTier,
    setWorkingCapitalReserve,
    setValuationMode,
    applyRecommendedPrice,
  } = useActiveDeal();
  const initialActiveSyncRef = useRef(false);

  const [address, setAddress] = useState('');
  const [includePerplexity, setIncludePerplexity] = useState(false);
  const [reconLoading, setReconLoading] = useState(false);
  const [reconCompleting, setReconCompleting] = useState(false);
  const [reconError, setReconError] = useState<string | null>(null);
  const [recon, setRecon] = useState<DossierReconResponse | null>(null);

  const [inputs, setInputs] = useState<LiveCallBusinessInputs>(DEFAULT_LIVE_CALL_INPUTS);
  const [crmSyncStatus, setCrmSyncStatus] = useState<CrmSyncStatus>('washbizhub_only');
  const [gseDealId, setGseDealId] = useState('');
  const [notes, setNotes] = useState('');

  const [activeMode, setActiveMode] = useState<StrategistMode>('buyer');
  const [controlTab, setControlTab] = useState<DashboardControlTab>('deal_financing');

  const applyActiveDealToDossier = useCallback(() => {
    const resolvedAddr =
      syncedLocation?.address?.trim() ||
      (simProInput.propertyLabel &&
      simProInput.propertyLabel !== 'Oakridge Plaza Laundromat (28 Washers)'
        ? simProInput.propertyLabel.trim()
        : '');
    if (resolvedAddr) {
      setAddress(resolvedAddr);
    }
    const realEstateIncluded = levers.valueAddChips.includes('real_estate_included');
    const equipAvgYears = EQUIPMENT_AGE_META[levers.equipmentAge].avgYears;
    const leaseYrs = LEASE_TERM_META[levers.leaseTerm].leaseYearsValue;
    setInputs((prev) => ({
      ...prev,
      askingPrice: simProInput.askingPrice > 0 ? simProInput.askingPrice : prev.askingPrice,
      monthlyGrossRevenue:
        simProInput.monthlyGrossRevenue > 0
          ? simProInput.monthlyGrossRevenue
          : prev.monthlyGrossRevenue,
      monthlyBaseAndNnnRent: realEstateIncluded
        ? 0
        : simProInput.monthlyRent >= 0
          ? simProInput.monthlyRent
          : prev.monthlyBaseAndNnnRent,
      monthlyWaterBill:
        simProInput.monthlyWaterSewerBill > 0
          ? Math.round(simProInput.monthlyWaterSewerBill * 0.58)
          : prev.monthlyWaterBill,
      monthlySewerBill:
        simProInput.monthlyWaterSewerBill > 0
          ? Math.round(simProInput.monthlyWaterSewerBill * 0.42)
          : prev.monthlySewerBill,
      monthlyGasBill:
        simProInput.monthlyGasElectricBill > 0
          ? Math.round(simProInput.monthlyGasElectricBill * 0.45)
          : prev.monthlyGasBill,
      monthlyElectricBill:
        simProInput.monthlyGasElectricBill > 0
          ? Math.round(simProInput.monthlyGasElectricBill * 0.55)
          : prev.monthlyElectricBill,
      monthlyPayroll:
        simProInput.monthlyPayroll >= 0 ? simProInput.monthlyPayroll : prev.monthlyPayroll,
      washerCount:
        simProInput.washerCount > 0 ? simProInput.washerCount : prev.washerCount,
      avgEquipmentAgeYears: equipAvgYears,
      leaseYearsRemaining: leaseYrs,
      realEstateIncluded,
      estimatedRealEstateValue: levers.realEstateValueEstimate,
      avgWashVendPrice: simProInput.baseAvgVendPrice,
      waterRatePerKGal: simProInput.waterSewerCostPerKGal,
      wdfMonthlyRevenue: levers.valueAddChips.includes('wdf')
        ? Math.max(2_800, simProInput.wdfMonthlyRevenue)
        : simProInput.wdfMonthlyRevenue,
    }));
  }, [syncedLocation, simProInput, levers]);

  // Auto-hydrate from global ActiveDealContext on initial mount when no broker pipeline deal overrides
  useEffect(() => {
    if (prefilledDeal || initialActiveSyncRef.current) return;
    initialActiveSyncRef.current = true;
    applyActiveDealToDossier();
  }, [prefilledDeal, applyActiveDealToDossier]);

  useEffect(() => {
    if (!prefilledDeal) return;
    const nextAddress =
      prefilledDeal.address?.trim() ||
      `${prefilledDeal.city}, ${prefilledDeal.state}`;
    setAddress(nextAddress);
    setCrmSyncStatus(prefilledDeal.crmSyncStatus);
    setGseDealId(prefilledDeal.gseDealId || '');
    setNotes(prefilledDeal.notes || '');
    setInputs((prev) => ({
      ...prev,
      askingPrice: prefilledDeal.askingPrice > 0 ? prefilledDeal.askingPrice : prev.askingPrice,
      monthlyGrossRevenue:
        prefilledDeal.annualGross > 0
          ? Math.round(prefilledDeal.annualGross / 12)
          : prev.monthlyGrossRevenue,
      monthlyBaseAndNnnRent:
        prefilledDeal.monthlyRent > 0 ? prefilledDeal.monthlyRent : prev.monthlyBaseAndNnnRent,
      leaseYearsRemaining:
        prefilledDeal.leaseYearsRemaining > 0
          ? prefilledDeal.leaseYearsRemaining
          : prev.leaseYearsRemaining,
      washerCount:
        typeof prefilledDeal.washerCount === 'number' && prefilledDeal.washerCount > 0
          ? prefilledDeal.washerCount
          : prefilledDeal.machineCount > 0
            ? Math.round(prefilledDeal.machineCount * 0.55)
            : prev.washerCount,
      dryerCount:
        typeof prefilledDeal.dryerCount === 'number' && prefilledDeal.dryerCount > 0
          ? prefilledDeal.dryerCount
          : prefilledDeal.machineCount > 0
            ? Math.max(0, prefilledDeal.machineCount - Math.round(prefilledDeal.machineCount * 0.55))
            : prev.dryerCount,
      avgEquipmentAgeYears:
        typeof prefilledDeal.avgEquipmentAgeYears === 'number' && prefilledDeal.avgEquipmentAgeYears > 0
          ? prefilledDeal.avgEquipmentAgeYears
          : prev.avgEquipmentAgeYears,
      realEstateIncluded:
        prefilledDeal.realEstateIncluded === true ||
        prefilledDeal.archetype === 'real_estate_included',
    }));
    setActiveMode('seller');
  }, [prefilledDeal]);
  const [strategiesByMode, setStrategiesByMode] = useState<
    Partial<Record<StrategistMode, StrategistOutput>>
  >({});
  const [strategyLoading, setStrategyLoading] = useState(false);
  const [strategyError, setStrategyError] = useState<string | null>(null);

  const [savingDossier, setSavingDossier] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [showSystemHealth, setShowSystemHealth] = useState(false);

  const [savedDossiers, setSavedDossiers] = useState<SavedBrokerDossier[]>([]);
  const [savedFilter, setSavedFilter] = useState<'all' | CrmSyncStatus>('all');

  const [annualEscalatorPercent, setAnnualEscalatorPercent] = useState(3.0);
  const [assignmentClause, setAssignmentClause] =
    useState<AssignmentClauseRisk>('landlord_consent_required');
  const [demolitionClause, setDemolitionClause] =
    useState<DemolitionClauseRisk>('none');
  const [revenueTrendMode, setRevenueTrendMode] =
    useState<RevenueTrendMode>('historical');
  const [showProjectedOverlay, setShowProjectedOverlay] = useState<boolean>(false);

  const underwriting = useMemo(
    () => evaluateLiveDealUnderwriting(inputs),
    [inputs]
  );

  const leaseScore = useMemo(
    () =>
      evaluateLeaseRedFlags({
        realEstateIncluded: inputs.realEstateIncluded,
        leaseYearsRemaining: inputs.leaseYearsRemaining,
        leaseOptionYears: inputs.leaseOptionYears,
        rentToRevenuePercent: underwriting.rentToRevenuePercent,
        annualEscalatorPercent,
        assignmentClause,
        demolitionClause,
      }),
    [
      inputs.realEstateIncluded,
      inputs.leaseYearsRemaining,
      inputs.leaseOptionYears,
      underwriting.rentToRevenuePercent,
      annualEscalatorPercent,
      assignmentClause,
      demolitionClause,
    ]
  );

  const dossierWaterfall = useMemo<ExpenseWaterfallSegment[]>(() => {
    const monthlyGross = Math.max(0, inputs.monthlyGrossRevenue + inputs.wdfMonthlyRevenue);
    const monthlyRent = inputs.realEstateIncluded ? 0 : Math.max(0, inputs.monthlyBaseAndNnnRent);
    const monthlyUtil = Math.round(underwriting.annualUtilities / 12);
    const monthlyPayroll = Math.max(0, inputs.monthlyPayroll);
    const monthlySde = Math.round(underwriting.verifiedAnnualSde / 12);
    const monthlyMaint = Math.max(0, monthlyGross - monthlyRent - monthlyUtil - monthlyPayroll - monthlySde);
    const monthlyDebt = Math.round(underwriting.annualDebtService / 12);
    const monthlyNet = monthlySde - monthlyDebt;
    const pct = (val: number) =>
      monthlyGross > 0 ? Number(((Math.max(0, val) / monthlyGross) * 100).toFixed(1)) : 0;
    return [
      { id: 'rent', label: 'Base + NNN Rent', monthlyAmount: monthlyRent, percentOfGross: pct(monthlyRent), color: '#1B365D' },
      { id: 'utilities', label: 'Utilities', monthlyAmount: monthlyUtil, percentOfGross: pct(monthlyUtil), color: '#2E5B9A' },
      { id: 'payroll', label: 'Payroll', monthlyAmount: monthlyPayroll, percentOfGross: pct(monthlyPayroll), color: '#64748B' },
      { id: 'maintenance', label: 'Maint. & Other', monthlyAmount: monthlyMaint, percentOfGross: pct(monthlyMaint), color: '#94A3B8' },
      { id: 'debt_service', label: 'Debt Service', monthlyAmount: monthlyDebt, percentOfGross: pct(monthlyDebt), color: '#C8A661' },
      {
        id: 'net_cash_flow',
        label: 'Net Cash Flow',
        monthlyAmount: monthlyNet,
        percentOfGross: monthlyGross > 0 ? Number(((monthlyNet / monthlyGross) * 100).toFixed(1)) : 0,
        color: monthlyNet >= 0 ? '#2BB3A3' : '#DC2626',
      },
    ];
  }, [inputs, underwriting]);

  const activeStrategy = strategiesByMode[activeMode] ?? null;

  useEffect(() => {
    const dossiersQuery = query(
      collection(db, 'broker_dossiers'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );
    const unsub = onSnapshot(
      dossiersQuery,
      (snapshot) => {
        const list: SavedBrokerDossier[] = snapshot.docs
          .map((snap) => {
            const d = snap.data() as Record<string, unknown>;
            return {
              id: snap.id,
              address: String(d.address ?? ''),
              formattedAddress: String(d.formattedAddress ?? d.address ?? ''),
              city: String(d.city ?? ''),
              state: String(d.state ?? ''),
              zipCode: String(d.zipCode ?? ''),
              crmSyncStatus: (
                d.crmSyncStatus === 'pushed_to_gse'
                  ? 'pushed_to_gse'
                  : 'washbizhub_only'
              ) as CrmSyncStatus,
              gseDealId: String(d.gseDealId ?? ''),
              cleanbiGrade: String(d.cleanbiGrade ?? 'B'),
              cleanbiScore: Number(d.cleanbiScore ?? 0),
              askingPrice: Number(d.askingPrice ?? 0),
              claimedAnnualGross: Number(d.claimedAnnualGross ?? 0),
              verifiedAnnualSde: Number(d.verifiedAnnualSde ?? 0),
              sba7aDscr: Number(d.sba7aDscr ?? 0),
              rentToRevenuePercent: Number(d.rentToRevenuePercent ?? 0),
              capexRetoolRisk: (d.capexRetoolRisk as CapexRetoolRisk) ?? 'moderate',
              activeStrategyMode:
                (d.activeStrategyMode as StrategistMode) ?? 'buyer',
              strategyHeadline: String(d.strategyHeadline ?? ''),
              notes: String(d.notes ?? ''),
              createdAt: timestampToIso(d.createdAt),
              updatedAt: timestampToIso(d.updatedAt),
            };
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setSavedDossiers(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'broker_dossiers');
      }
    );
    return () => unsub();
  }, []);

  const filteredSavedDossiers = useMemo(() => {
    if (savedFilter === 'all') return savedDossiers;
    return savedDossiers.filter((d) => d.crmSyncStatus === savedFilter);
  }, [savedDossiers, savedFilter]);

  const liveSourceCount = useMemo(() => {
    if (!recon) return 0;
    const statuses = [
      recon.cleanbi.enrichmentMode === 'live_google_maps' ? 'live' : 'other',
      recon.streetView.status,
      recon.aerialView.status,
      recon.solar.status,
      recon.census.status,
      recon.hudSafmr.status,
      recon.walkScore.status,
      recon.utilityRates.status,
      recon.attomParcel.status,
      recon.floodZone?.status ?? 'unavailable',
      recon.trafficCounts?.status ?? 'unavailable',
      recon.perplexityResearch.status,
    ];
    return statuses.filter((s) => s === 'live').length;
  }, [recon]);

  async function getAdminToken(): Promise<string> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      throw new Error('Broker session expired. Sign in again to run live recon.');
    }
    return token;
  }

  async function runReconLookup(
    targetAddress?: string,
    forcePerplexity?: boolean
  ): Promise<void> {
    const queryAddress = (targetAddress ?? address).trim();
    if (queryAddress.length < 3) {
      setReconError('Enter a U.S. street address, city/state, or ZIP code to run recon.');
      return;
    }

    setReconCompleting(false);
    setReconLoading(true);
    setReconError(null);
    setSaveMessage(null);
    setSaveError(null);
    let succeeded = false;

    try {
      const token = await getAdminToken();
      const response = await fetch('/api/broker/dossier/lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          address: queryAddress,
          includePerplexityResearch: forcePerplexity ?? includePerplexity,
        }),
      });

      const payload = (await response.json()) as DossierReconResponse & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || 'Live Deal Dossier lookup failed.');
      }

      setRecon(payload);
      setAddress(payload.formattedAddress || queryAddress);
      setStrategiesByMode({});
      setStrategyError(null);
      succeeded = true;
    } catch (err) {
      setReconError(
        err instanceof Error ? err.message : 'Unable to reach Live Deal Dossier API.'
      );
    } finally {
      setReconLoading(false);
      if (succeeded) {
        setReconCompleting(true);
        window.setTimeout(() => setReconCompleting(false), 400);
      }
    }
  }

  async function handleGenerateStrategy(modeToRun: StrategistMode): Promise<void> {
    const resolvedAddress = recon?.formattedAddress || address.trim();
    if (resolvedAddress.length < 3) {
      setStrategyError('Run address recon or enter a property address before generating strategy.');
      return;
    }

    setActiveMode(modeToRun);
    setStrategyLoading(true);
    setStrategyError(null);

    try {
      const token = await getAdminToken();
      const attomSummary = recon?.attomParcel.data
        ? `APN ${recon.attomParcel.data.apn ?? 'N/A'}, ${recon.attomParcel.data.buildingSqFt ?? 'N/A'} sq ft, Built ${recon.attomParcel.data.yearBuilt ?? 'N/A'}, Assessed ${recon.attomParcel.data.assessedTotalValue ? fmtUsd(recon.attomParcel.data.assessedTotalValue) : 'N/A'}`
        : null;
      const perplexityNnnSummary = recon?.perplexityResearch.data
        ? `${recon.perplexityResearch.data.retailNnnRentRange}. ${recon.perplexityResearch.data.parcelAndZoningNotes}`
        : null;

      const response = await fetch('/api/broker/dossier/strategize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode: modeToRun,
          formattedAddress: resolvedAddress.slice(0, 220),
          city: (recon?.city ?? '').slice(0, 100),
          state: (recon?.state ?? '').slice(0, 10),
          zipCode: (recon?.zipCode ?? '').slice(0, 12),
          cleanbiGrade: (recon?.cleanbi.gradeResult.grade ?? 'B').slice(0, 8),
          cleanbiScore: clamp(recon?.cleanbi.gradeResult.score ?? 75, 0, 100),
          competitors1Mi: recon?.cleanbi.radiusCounts?.within1Mile ?? null,
          competitors3Mi: recon?.cleanbi.radiusCounts?.within3Miles ?? null,
          competitors5Mi: recon?.cleanbi.radiusCounts?.within5Miles ?? null,
          roofAreaSqFt: recon?.solar.data?.roofAreaSqFt ?? null,
          solarAnnualOffsetUsd:
            recon?.solar.data?.estimatedAnnualUtilityOffsetUsd ?? null,
          censusRenterPercent: recon?.census.data?.renterOccupiedPercent ?? null,
          censusMedianIncome: recon?.census.data?.medianHouseholdIncome ?? null,
          hudTwoBrRent: recon?.hudSafmr.data?.twoBr ?? null,
          walkScore: recon?.walkScore.data?.walkScore ?? null,
          commercialElectricCentsKwh:
            recon?.stateEnergyRates?.electricCentsPerKwh ??
            recon?.utilityRates.data?.commercialElectricCentsKwh ??
            null,
          electricRateSource: recon?.stateEnergyRates
            ? `EIA ${recon.stateEnergyRates.state} ${recon.stateEnergyRates.period}`
            : recon?.utilityRates.data
              ? `NREL ${recon.utilityRates.data.rateDataYear ?? 2012} average`
              : null,
          trafficSummary: recon?.trafficCounts?.status === 'live' ? recon.trafficCounts.message.slice(0, 240) : null,
          floodZoneSummary: recon?.floodZone?.data
            ? `Zone ${recon.floodZone.data.floodZone ?? 'not mapped'}: ${recon.floodZone.data.riskLabel}${
                recon.floodZone.data.inSpecialFloodHazardArea
                  ? '. SBA requires flood insurance on equipment bought with loan proceeds.'
                  : ''
              }`.slice(0, 240)
            : null,
          attomSummary: attomSummary ? attomSummary.slice(0, 500) : null,
          perplexityNnnSummary: perplexityNnnSummary
            ? perplexityNnnSummary.slice(0, 800)
            : null,
          inputs,
        }),
      });

      const payload = (await response.json()) as StrategistOutput & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || 'AI Deal Strategist request failed.');
      }

      setStrategiesByMode((prev) => ({
        ...prev,
        [modeToRun]: payload,
      }));
    } catch (err) {
      setStrategyError(
        err instanceof Error
          ? err.message
          : 'Unable to generate AI Deal Strategy right now.'
      );
    } finally {
      setStrategyLoading(false);
    }
  }

  async function handleSaveDossier(): Promise<void> {
    const resolvedAddress = (recon?.formattedAddress || address).trim();
    if (!resolvedAddress) {
      setSaveError('Enter an address and run recon before saving a dossier.');
      return;
    }

    setSavingDossier(true);
    setSaveError(null);
    setSaveMessage(null);

    const dossierId = `dos-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    try {
      await setDoc(doc(db, 'broker_dossiers', dossierId), {
        id: dossierId,
        workspaceScope: WORKSPACE_SCOPE,
        address: (recon?.inputAddress || resolvedAddress).trim().slice(0, 220),
        formattedAddress: resolvedAddress.slice(0, 220),
        city: (recon?.city ?? '').trim().slice(0, 100),
        state: (recon?.state ?? '').trim().slice(0, 10),
        zipCode: (recon?.zipCode ?? '').trim().slice(0, 12),
        crmSyncStatus,
        gseDealId: gseDealId.trim().slice(0, 64),
        cleanbiGrade: (recon?.cleanbi.gradeResult.grade ?? 'B').trim().slice(0, 8),
        cleanbiScore: clamp(recon?.cleanbi.gradeResult.score ?? 0, 0, 100),
        askingPrice: clamp(inputs.askingPrice, 0, 100_000_000),
        claimedAnnualGross: clamp(underwriting.claimedAnnualGross, 0, 100_000_000),
        verifiedAnnualSde: clamp(underwriting.verifiedAnnualSde, 0, 100_000_000),
        sba7aDscr: clamp(underwriting.sba7aDscr, 0, 100),
        rentToRevenuePercent: clamp(underwriting.rentToRevenuePercent, 0, 500),
        capexRetoolRisk: underwriting.capexRetoolRisk,
        activeStrategyMode: activeMode,
        strategyHeadline: (activeStrategy?.headlineVerdict ?? '').trim().slice(0, 300),
        notes: notes.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSaveMessage('Dossier saved to Firestore and synced across devices.');
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Failed to save dossier to Firestore.'
      );
      handleFirestoreError(err, OperationType.CREATE, `broker_dossiers/${dossierId}`);
    } finally {
      setSavingDossier(false);
    }
  }

  async function handleToggleSavedSync(dossier: SavedBrokerDossier): Promise<void> {
    const nextStatus: CrmSyncStatus =
      dossier.crmSyncStatus === 'pushed_to_gse'
        ? 'washbizhub_only'
        : 'pushed_to_gse';
    try {
      await updateDoc(doc(db, 'broker_dossiers', dossier.id), {
        crmSyncStatus: nextStatus,
        gseDealId: dossier.gseDealId,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `broker_dossiers/${dossier.id}`);
    }
  }

  async function handleDeleteSavedDossier(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'broker_dossiers', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `broker_dossiers/${id}`);
    }
  }

  function updateInput<K extends keyof LiveCallBusinessInputs>(
    key: K,
    value: LiveCallBusinessInputs[K]
  ) {
    setInputs((prev) => ({ ...prev, [key]: value }));
  }

  function handleExportExecutivePortfolioPdf(): void {
    const projection = evaluatePortfolioRoiProjection(
      portfolioLocations,
      portfolioEquipment,
      DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS,
      {
        syncedAddress: syncedLocation?.address ?? null,
        syncedCleanbiScore: syncedLocation?.score ?? null,
        dateRange: 'all',
      }
    );
    const maintenanceReport = buildMaintenanceHealthReport(
      portfolioLocations,
      portfolioEquipment,
      'all'
    );
    const liveDealDossier = buildLiveDealDossierSnapshotFromDossier({
      address,
      recon,
      inputs,
      underwriting,
      pricing,
      syncedLocation,
      confidenceBreakdown,
      waterAudit,
      utilityRates,
      censusDemographics,
    });
    const filename = downloadPortfolioExecutivePdf({
      portfolioTitle: 'My Stores Portfolio & Live Deal Dossier',
      preparedFor: auth.currentUser?.email ?? 'WashBizHub Broker Desk',
      dateRangeLabel: 'All Time',
      isSubsetFiltered: false,
      totalPortfolioLocationCount: portfolioLocations.length,
      projection,
      maintenanceReport,
      liveDealDossier,
      savedDossiers,
    });
    setSaveError(null);
    setSaveMessage(`Downloaded executive portfolio & dossier PDF (${filename}).`);
  }

  return (
    <MetricInspectorProvider isAdmin={true} viewPerspective={viewPerspective}>
      <div className="space-y-6">
      {/* Page Header & One-Address Command Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#2BB5B2]">
              Enterprise Broker &amp; Consulting Command
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0A1628]">
              Live Deal Dossier
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              One-address live reconnaissance, water-bill revenue verification, SBA 7(a) underwriting, and 4-Mode AI Deal Strategy for live buyer, seller, or GSE co-broker calls.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSystemHealth((prev) => !prev)}
              className="min-h-[38px] px-3 py-2 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
              <span>{showSystemHealth ? 'Hide API Health' : 'API Health'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveDossier()}
              disabled={savingDossier || (!recon && address.trim().length < 3)}
              className="min-h-[38px] px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {savingDossier ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-3.5 h-3.5 text-[#1D3461]" aria-hidden="true" />
              )}
              <span>{savingDossier ? 'Saving...' : 'Save Dossier'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportExecutivePortfolioPdf}
              className="min-h-[38px] px-3.5 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Executive PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setPdfModalOpen(true)}
              disabled={!recon}
              className="min-h-[38px] px-3.5 py-2 rounded-md bg-[#C8A661] hover:bg-[#B8964F] disabled:opacity-50 text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Branded PDF Dossier</span>
            </button>
          </div>
        </div>

        {/* 3-LAYER BROKER COMMAND DECK (Synced with ActiveDealContext; Broker Talk Track strictly Broker Split only) */}
        <div className="space-y-4">
          {/* Layer 1: 4 Hero KPI Cards */}
          <TopHeroKpiStrip
            isAdmin={true}
            viewPerspective={viewPerspective}
            onChangeViewPerspective={setViewPerspective}
            actionSlot={
              <button
                type="button"
                onClick={applyActiveDealToDossier}
                className="min-h-[36px] md:min-h-[30px] px-3 py-1 rounded-md border border-slate-700 bg-[#0F172A] hover:border-[#C8A661] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Sync Call Inputs</span>
              </button>
            }
          />

          {/* Layer 2: Two High-Impact Recharts Analytics (Waterfall + Expense/Margin Donut) */}
          <DealAnalyticsChartsRow />

          {/* Layer 3: Pinned 4 SBA Guardrail Badges + 3 Clean Progressive Disclosure Tabs */}
          <SbaGuardrailCompactStrip
            activeTab={controlTab}
            onSelectTab={setControlTab}
          />

          {controlTab === 'deal_financing' && (
            <div role="tabpanel" aria-label="Deal and Financing controls">
              <LivePricingBandBar
                compact
                isAdmin
                viewPerspective={viewPerspective}
                onChangeViewPerspective={setViewPerspective}
                askingPrice={simProInput.askingPrice}
                onChangeAskingPrice={(nextPrice) => {
                  updateSimProInput({ askingPrice: nextPrice });
                  setInputs((prev) => ({ ...prev, askingPrice: nextPrice }));
                }}
                onSnapPrice={(target) => {
                  applyRecommendedPrice(target);
                  const snapped =
                    target === 'recommended_ask'
                      ? pricing.recommendedAskingPrice
                      : target === 'max_sba'
                        ? pricing.maxSbaBankableOffer
                        : pricing.targetNegotiationPrice;
                  if (snapped > 0) {
                    setInputs((prev) => ({
                      ...prev,
                      askingPrice: Math.round(snapped / 1_000) * 1_000,
                    }));
                  }
                }}
                onChangeValuationMode={setValuationMode}
                pricing={pricing}
                syncedLocation={syncedLocation}
                propertyLabel={address || simProInput.propertyLabel}
              />
            </div>
          )}

          {controlTab === 'equipment_retool' && (
            <div role="tabpanel" aria-label="Equipment and Retool controls">
              <EquipmentValuationPanel
                compact
                equipmentInput={equipmentInput}
                equipmentValuation={pricing.equipmentValuation}
                assetFloorTriggered={pricing.assetFloorTriggered}
                assetFloorBanner={pricing.assetFloorBanner}
                cashFlowBusinessValuation={pricing.cashFlowBusinessValuation}
                equipmentAgeBand={levers.equipmentAge}
                onUpdateEquipmentInput={updateEquipmentInput}
                onUpdateEquipmentTier={updateEquipmentTier}
                onSelectEquipmentAgeBand={(band) => updateLevers({ equipmentAge: band })}
              />
            </div>
          )}

          {controlTab === 'sba_guardrails' && (
            <div role="tabpanel" aria-label="SBA Guardrails controls">
              <SbaGuardrailsPanel
                compact
                guardrails={pricing.guardrails}
                workingCapitalReserve={workingCapitalReserve}
                onChangeWorkingCapitalReserve={setWorkingCapitalReserve}
                monthlyWaterSewerBill={simProInput.monthlyWaterSewerBill}
                monthlyGasElectricBill={simProInput.monthlyGasElectricBill}
                onChangeUtilityBills={(patch) => updateSimProInput(patch)}
              />
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runReconLookup();
          }}
          className="space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-2.5">
            <PlacesAddressInput
              id="dossier-address-input"
              value={address}
              onChange={setAddress}
              onSelectPlace={(place) => {
                setAddress(place.formattedAddress);
              }}
              placeholder="Paste any U.S. laundromat street address (e.g., 4210 S Congress Ave, Austin, TX 78745)..."
              showPinIcon
              ariaLabel="Subject laundromat street address"
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-[#0A1628] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
            />
            <button
              type="submit"
              disabled={reconLoading}
              className="min-h-[44px] px-5 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              {reconLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Running Recon...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>Run Live Recon</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includePerplexity}
                onChange={(e) => setIncludePerplexity(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#0A1628] focus:ring-[#2BB5B2]"
              />
              <span>
                Include on-demand <strong>Perplexity</strong> public parcel &amp; retail NNN rent comp research
              </span>
            </label>
            <div className="text-[11px] text-slate-500">
              Every data source shows explicit <strong>Live</strong> vs. <strong>Key Not Configured</strong> status — zero fabricated data.
            </div>
          </div>
        </form>

        {(reconLoading || reconCompleting) && (
          <UnderwritingProgressDeck
            active={reconLoading}
            completing={reconCompleting}
            address={address}
            mode="dossier"
            includePerplexity={includePerplexity}
          />
        )}

        {reconError && (
          <div
            role="alert"
            className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{reconError}</span>
          </div>
        )}

        {saveMessage && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{saveMessage}</span>
          </div>
        )}

        {saveError && (
          <div
            role="alert"
            className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{saveError}</span>
          </div>
        )}
      </section>

      {showSystemHealth && <SystemHealthCard />}

      {/* Main 2-Column Live Call Command Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT 7 COLS: Visual Recon, Multi-Source Cards & 4-Mode AI Strategist */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          {recon ? (
            <>
              {/* Property Recon KPI Header */}
              <section className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Active Subject Property
                    </div>
                    <h2 className="text-base font-bold text-[#0A1628] break-words">
                      {recon.formattedAddress}
                    </h2>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-medium text-slate-500">
                      Verified Live Sources
                    </div>
                    <div className="font-mono text-sm font-bold text-[#2BB5B2] tabular-nums">
                      {liveSourceCount} / 12 Live
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 text-xs">
                  <div>
                    <div className="flex items-center gap-1 text-slate-500">
                      <span>{SCORE_NAME}™ Grade</span>
                      <CleanbiScoreInfoTooltip
                        variant="site_score"
                        score={recon.cleanbi.gradeResult.score}
                        siteBreakdownInput={{
                          displayedScore: recon.cleanbi.gradeResult.score,
                          renterDensityPercent: recon.cleanbi.gradeResult.renterDensityPercent,
                          medianHouseholdIncome: recon.cleanbi.gradeResult.medianHouseholdIncome,
                          radiusCounts: recon.cleanbi.radiusCounts,
                          competitorsWithin1_5Miles:
                            recon.cleanbi.gradeResult.competitorsWithin1_5Miles,
                          estimatedPopulation1Mile:
                            recon.cleanbi.gradeResult.estimatedPopulation1Mile,
                          avgHouseholdSize:
                            recon.cleanbi.censusDemographics?.avgHouseholdSize ?? null,
                          liveSources: recon.cleanbi.liveSources ?? null,
                          hasLiveLookup: true,
                        }}
                        testId="dossier-cleanbi-info-trigger"
                      />
                    </div>
                    <div className="mt-0.5 text-lg font-bold font-mono text-[#0A1628] tabular-nums">
                      {recon.cleanbi.gradeResult.grade}{' '}
                      <span className="text-xs font-medium text-slate-500">
                        ({recon.cleanbi.gradeResult.score}/100)
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">1-Mi Rivals</div>
                    <div className="mt-0.5 text-lg font-bold font-mono text-[#0A1628] tabular-nums">
                      {recon.cleanbi.radiusCounts
                        ? recon.cleanbi.radiusCounts.within1Mile
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">3-Mi Rivals</div>
                    <div className="mt-0.5 text-lg font-bold font-mono text-[#0A1628] tabular-nums">
                      {recon.cleanbi.radiusCounts
                        ? recon.cleanbi.radiusCounts.within3Miles
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">5-Mi Rivals</div>
                    <div className="mt-0.5 text-lg font-bold font-mono text-[#0A1628] tabular-nums">
                      {recon.cleanbi.radiusCounts
                        ? recon.cleanbi.radiusCounts.within5Miles
                        : '—'}
                    </div>
                  </div>
                </div>
              </section>

              {/* 3-Tab Visual Recon Strip */}
              <DossierReconVisualStrip recon={recon} />

              {/* 6-Card Multi-Source Recon Grid */}
              <section aria-label="External property intelligence sources" className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Solar & Building Footprint */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0A1628]">
                      <Sun className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Solar &amp; Building Footprint</span>
                    </div>
                    <SourceStatusBadge
                      status={recon.solar.status}
                      envKey={recon.solar.envKey}
                    />
                  </div>
                  {recon.solar.data ? (
                    <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
                      <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                        <div className="text-[11px] text-slate-500">Est. Roof Sq Ft</div>
                        <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                          {recon.solar.data.roofAreaSqFt.toLocaleString()} sq ft
                        </div>
                      </div>
                      <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                        <div className="text-[11px] text-slate-500">Annual Solar Offset</div>
                        <div className="font-mono font-bold text-emerald-700 tabular-nums mt-0.5">
                          {fmtUsd(recon.solar.data.estimatedAnnualUtilityOffsetUsd)}/yr
                        </div>
                      </div>
                      <div className="col-span-2 text-[11px] text-slate-600">
                        {recon.solar.data.maxArrayPanelsCount} max panels ·{' '}
                        {recon.solar.data.yearlyEnergyKwh.toLocaleString()} kWh/yr potential
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {recon.solar.message}
                    </p>
                  )}
                </div>

                {/* 2. Census Demographics */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0A1628]">
                      <Users className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Census ACS Trade Area</span>
                    </div>
                    <SourceStatusBadge
                      status={recon.census.status}
                      envKey={recon.census.envKey}
                    />
                  </div>
                  {recon.census.data ? (
                    <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
                      <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                        <div className="text-[11px] text-slate-500">Renters (1 mi)</div>
                        <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                          {recon.census.data.renterOccupiedPercent !== null
                            ? `${recon.census.data.renterOccupiedPercent}%`
                            : 'Not published'}
                        </div>
                      </div>
                      <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                        <div className="text-[11px] text-slate-500">Median HH Income (1 mi)</div>
                        <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                          {recon.census.data.medianHouseholdIncome !== null
                            ? fmtUsd(recon.census.data.medianHouseholdIncome)
                            : 'Not published'}
                        </div>
                      </div>
                      <div className="col-span-2 text-[11px] text-slate-600">
                        1 mi: {recon.census.data.totalPopulation.toLocaleString()} residents
                        {recon.census.data.multifamily5PlusPct !== null &&
                          ` · ${recon.census.data.multifamily5PlusPct}% in 5+ unit buildings`}
                        {recon.census.data.renterNoVehiclePct !== null &&
                          ` · ${recon.census.data.renterNoVehiclePct}% of renters have no car`}
                        {recon.census.data.medianGrossRent !== null &&
                          recon.census.data.medianGrossRent > 0 &&
                          ` · ~${fmtUsd(recon.census.data.medianGrossRent)}/mo gross rent`}
                      </div>
                      {recon.census.data.population3Mile !== null && (
                        <div className="col-span-2 text-[11px] text-slate-600">
                          3 mi: {recon.census.data.population3Mile.toLocaleString()} residents
                          {recon.census.data.renterOccupiedPercent3Mile !== null &&
                            ` · ${recon.census.data.renterOccupiedPercent3Mile}% renters`}
                          {recon.census.data.medianHouseholdIncome3Mile !== null &&
                            ` · ${fmtUsd(recon.census.data.medianHouseholdIncome3Mile)} median income`}
                        </div>
                      )}
                      <div className="col-span-2 text-[10px] text-slate-500">
                        {recon.census.data.datasetYear}, Census block groups
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {recon.census.message}
                    </p>
                  )}
                </div>

                {/* 3. HUD SAFMR Rent Pressure */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0A1628]">
                      <Landmark className="w-4 h-4 text-[#1D3461]" aria-hidden="true" />
                      <span>HUD SAFMR Rent Pressure</span>
                    </div>
                    <SourceStatusBadge
                      status={recon.hudSafmr.status}
                      envKey={recon.hudSafmr.envKey}
                    />
                  </div>
                  {recon.hudSafmr.data ? (
                    <div className="space-y-2 pt-1 text-xs">
                      <div className="grid grid-cols-3 gap-2">
                        <div className="bg-slate-50 rounded p-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500">1-BR FMR</div>
                          <div className="font-mono font-bold text-[#0A1628] tabular-nums">
                            {fmtUsd(recon.hudSafmr.data.oneBr)}
                          </div>
                        </div>
                        <div className="bg-slate-50 rounded p-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500">2-BR FMR</div>
                          <div className="font-mono font-bold text-[#0A1628] tabular-nums">
                            {fmtUsd(recon.hudSafmr.data.twoBr)}
                          </div>
                        </div>
                        <div className="bg-slate-50 rounded p-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500">3-BR FMR</div>
                          <div className="font-mono font-bold text-[#0A1628] tabular-nums">
                            {fmtUsd(recon.hudSafmr.data.threeBr)}
                          </div>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {recon.hudSafmr.data.areaName} ({recon.hudSafmr.data.year}) — calibrates self-serve vs. WDF vend power.
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {recon.hudSafmr.message}
                    </p>
                  )}
                </div>

                {/* 4. Walkability & Transit */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0A1628]">
                      <Footprints className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Walk &amp; Transit Score</span>
                    </div>
                    <SourceStatusBadge
                      status={recon.walkScore.status}
                      envKey={recon.walkScore.envKey}
                    />
                  </div>
                  {recon.walkScore.data ? (
                    <div className="space-y-2 pt-1 text-xs">
                      <div className="grid grid-cols-3 gap-2">
                        <div className="bg-slate-50 rounded p-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500">Walk</div>
                          <div className="font-mono font-bold text-[#0A1628] tabular-nums">
                            {recon.walkScore.data.walkScore ?? '—'}
                          </div>
                        </div>
                        <div className="bg-slate-50 rounded p-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500">Transit</div>
                          <div className="font-mono font-bold text-[#0A1628] tabular-nums">
                            {recon.walkScore.data.transitScore ?? '—'}
                          </div>
                        </div>
                        <div className="bg-slate-50 rounded p-2 border border-slate-100">
                          <div className="text-[10px] text-slate-500">Bike</div>
                          <div className="font-mono font-bold text-[#0A1628] tabular-nums">
                            {recon.walkScore.data.bikeScore ?? '—'}
                          </div>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {recon.walkScore.data.walkDescription}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {recon.walkScore.message}
                    </p>
                  )}
                </div>

                {/* 5. Utility Rate Benchmarks */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0A1628]">
                      <Zap className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Local Utility Benchmarks</span>
                    </div>
                    <SourceStatusBadge
                      status={recon.utilityRates.status}
                      envKey={recon.utilityRates.envKey}
                    />
                  </div>
                  {recon.stateEnergyRates && (
                    <div className="bg-slate-50 rounded p-2.5 border border-slate-100 text-xs">
                      <div className="text-[10px] text-slate-500">
                        Current {recon.stateEnergyRates.state} commercial average (EIA{' '}
                        {recon.stateEnergyRates.source === 'eia_live'
                          ? 'live'
                          : recon.stateEnergyRates.source === 'eia_partial_live'
                            ? `live ${recon.stateEnergyRates.electricSource === 'eia_api' ? 'electric' : 'gas'}, published ${
                                recon.stateEnergyRates.electricSource === 'eia_api' ? 'gas' : 'electric'
                              }`
                            : 'published'}
                        ,{' '}
                        {recon.stateEnergyRates.period})
                      </div>
                      <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                        {recon.stateEnergyRates.electricCentsPerKwh}¢/kWh electric · $
                        {recon.stateEnergyRates.gasDollarsPerMcf}/Mcf gas
                      </div>
                    </div>
                  )}
                  {recon.utilityRates.data ? (
                    <div className="space-y-2 pt-1 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                          <div className="text-[10px] text-slate-500">
                            Commercial Electric ({recon.utilityRates.data.rateDataYear ?? 2012} avg)
                          </div>
                          <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                            {recon.utilityRates.data.commercialElectricCentsKwh !== null
                              ? `${recon.utilityRates.data.commercialElectricCentsKwh}¢/kWh`
                              : '—'}
                          </div>
                        </div>
                        <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                          <div className="text-[10px] text-slate-500">
                            Residential Electric ({recon.utilityRates.data.rateDataYear ?? 2012} avg)
                          </div>
                          <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                            {recon.utilityRates.data.residentialElectricCentsKwh !== null
                              ? `${recon.utilityRates.data.residentialElectricCentsKwh}¢/kWh`
                              : '—'}
                          </div>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {recon.utilityRates.data.utilityName}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {recon.utilityRates.message}
                    </p>
                  )}
                </div>

                {/* 6. ATTOM Parcel + On-Demand Perplexity Retail NNN Research */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0A1628]">
                      <Building2 className="w-4 h-4 text-[#1D3461]" aria-hidden="true" />
                      <span>Parcel &amp; NNN Comp Research</span>
                    </div>
                    <SourceStatusBadge
                      status={
                        recon.attomParcel.status === 'live'
                          ? 'live'
                          : recon.perplexityResearch.status
                      }
                      envKey="ATTOM_API_KEY / PERPLEXITY_API_KEY"
                      optional={recon.attomParcel.status === 'not_configured'}
                    />
                  </div>

                  {recon.attomParcel.data && (
                    <div className="text-xs bg-slate-50 rounded p-2.5 border border-slate-100 space-y-1">
                      <div className="font-semibold text-[#0A1628]">
                        ATTOM Parcel ({recon.attomParcel.data.apn ?? 'Verified'})
                      </div>
                      <div className="text-[11px] text-slate-600 font-mono">
                        {recon.attomParcel.data.buildingSqFt?.toLocaleString() ?? '—'} sq ft · Built{' '}
                        {recon.attomParcel.data.yearBuilt ?? '—'} · Assessed{' '}
                        {recon.attomParcel.data.assessedTotalValue
                          ? fmtUsd(recon.attomParcel.data.assessedTotalValue)
                          : '—'}
                      </div>
                    </div>
                  )}

                  {recon.perplexityResearch.data ? (
                    <div className="space-y-1.5 text-xs">
                      <div className="font-semibold text-[#0A1628]">
                        Retail NNN Comps: {recon.perplexityResearch.data.retailNnnRentRange}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {recon.perplexityResearch.data.summary}
                      </p>
                      {recon.perplexityResearch.data.localDemandSignals.length > 0 && (
                        <ul className="list-disc pl-4 text-[11px] text-slate-600 space-y-0.5">
                          {recon.perplexityResearch.data.localDemandSignals
                            .slice(0, 3)
                            .map((sig) => (
                              <li key={sig}>{sig}</li>
                            ))}
                        </ul>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {recon.perplexityResearch.message}
                      </p>
                      <button
                        type="button"
                        disabled={reconLoading}
                        onClick={() => {
                          setIncludePerplexity(true);
                          void runReconLookup(recon.formattedAddress, true);
                        }}
                        className="min-h-[32px] px-3 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#0A1628] inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3 h-3" aria-hidden="true" />
                        <span>Run On-Demand NNN Comp Research</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 8. FHWA traffic counts (keyless) */}
                {recon.trafficCounts && (
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#0A1628]">
                        <TrendingUp className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                        <span>Traffic Counts</span>
                      </div>
                      <SourceStatusBadge status={recon.trafficCounts.status} envKey={recon.trafficCounts.envKey} />
                    </div>
                    {recon.trafficCounts.data ? (
                      <div className="space-y-2 pt-1 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                            <div className="text-[10px] text-slate-500">Busiest road within 500 ft</div>
                            <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                              {recon.trafficCounts.data.busiestWithin500Ft
                                ? `${recon.trafficCounts.data.busiestWithin500Ft.aadt.toLocaleString()}/day`
                                : 'None counted'}
                            </div>
                          </div>
                          <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                            <div className="text-[10px] text-slate-500">Busiest within 1/4 mile</div>
                            <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                              {recon.trafficCounts.data.busiestWithinQuarterMile
                                ? `${recon.trafficCounts.data.busiestWithinQuarterMile.aadt.toLocaleString()}/day`
                                : 'None counted'}
                            </div>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{recon.trafficCounts.message}</p>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600 leading-relaxed">{recon.trafficCounts.message}</p>
                    )}
                  </div>
                )}

                {/* 7. FEMA Flood Zone (keyless) */}
                {recon.floodZone && (
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#0A1628]">
                        <Droplets className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                        <span>FEMA Flood Zone</span>
                      </div>
                      <SourceStatusBadge status={recon.floodZone.status} envKey={recon.floodZone.envKey} />
                    </div>
                    {recon.floodZone.data ? (
                      <div className="space-y-2 pt-1 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                            <div className="text-[10px] text-slate-500">Zone</div>
                            <div
                              className={`font-mono font-bold tabular-nums mt-0.5 ${
                                recon.floodZone.data.inSpecialFloodHazardArea
                                  ? 'text-red-700'
                                  : 'text-[#0A1628]'
                              }`}
                            >
                              {recon.floodZone.data.floodZone ?? 'Not mapped'}
                            </div>
                          </div>
                          <div className="bg-slate-50 rounded p-2.5 border border-slate-100">
                            <div className="text-[10px] text-slate-500">FIRM panel</div>
                            <div className="font-mono font-bold text-[#0A1628] tabular-nums mt-0.5">
                              {recon.floodZone.data.firmPanel ?? 'N/A'}
                            </div>
                            {recon.floodZone.data.firmEffectiveDate && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                Effective {recon.floodZone.data.firmEffectiveDate}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="text-[11px] font-semibold text-[#0A1628]">
                          {recon.floodZone.data.riskLabel}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {recon.floodZone.data.lenderNote}
                        </p>
                        <a
                          href={recon.floodZone.data.femaMapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D3461] underline underline-offset-2"
                        >
                          Open the official FEMA flood map
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600 leading-relaxed">{recon.floodZone.message}</p>
                    )}
                  </div>
                )}
              </section>
            </>
          ) : (
            <section className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-lg bg-[#0A1628] text-[#C8A661] flex items-center justify-center mx-auto">
                <Compass className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h2 className="text-lg font-bold text-[#0A1628]">
                  Ready for Live Call Reconnaissance
                </h2>
                <p className="text-sm text-slate-600">
                  Enter any U.S. laundromat address above to pull Street View, Satellite/Aerial view, 1/3/5-mile competitors, Solar roof footprint, Census demographics, HUD SAFMR rents, Walk Score, and local electric benchmarks in one shot.
                </p>
              </div>
              <p className="text-xs text-slate-500">
                You can also enter deal financials on the right right now to run live water-bill revenue verification and SBA 7(a) DSCR while on the phone.
              </p>
            </section>
          )}

          {/* Gross Revenue Trend Visualization (Historical TTM, Projected Growth Overlay & 5-Yr Forecast) */}
          <GrossRevenueTrendChart
            liveMonthlyGrossOverride={inputs.monthlyGrossRevenue}
            liveWdfMonthlyOverride={inputs.wdfMonthlyRevenue}
            liveWaterImpliedAnnualOverride={underwriting.waterImpliedAnnualGross}
            liveAnnualSdeOverride={underwriting.verifiedAnnualSde}
            liveEbitdaMultiple={pricing.adjustedEbitdaMultiple}
            mode={revenueTrendMode}
            onModeChange={setRevenueTrendMode}
            showProjectedOverlay={showProjectedOverlay}
            onToggleProjectedOverlay={setShowProjectedOverlay}
          />

          {/* 4-Mode AI Deal Strategist */}
          <section
            aria-label="4-Mode AI Deal Strategist"
            className="bg-white border border-slate-200 rounded-lg overflow-hidden"
          >
            <div className="p-4 border-b border-slate-200 bg-[#0A1628] text-white flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#2BB5B2]">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>4-Mode AI Deal Strategist</span>
                </div>
                <h2 className="text-base font-bold mt-0.5">
                  Synthesize Recon + Live Numbers into a Deal Playbook
                </h2>
              </div>
              <button
                type="button"
                disabled={strategyLoading}
                onClick={() => void handleGenerateStrategy(activeMode)}
                className="min-h-[36px] px-4 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#B8964F] disabled:opacity-60 text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {strategyLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Synthesizing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Generate {STRATEGIST_MODES.find((m) => m.id === activeMode)?.shortLabel} Strategy
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="p-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STRATEGIST_MODES.map((m) => {
                const isSelected = activeMode === m.id;
                const hasCached = Boolean(strategiesByMode[m.id]);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActiveMode(m.id)}
                    className={`p-2.5 rounded-md text-left border transition-colors ${
                      isSelected
                        ? 'bg-[#0A1628] text-white border-[#0A1628]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold">{m.shortLabel}</span>
                      {hasCached && (
                        <span
                          className={`w-2 h-2 rounded-full ${
                            isSelected ? 'bg-[#C8A661]' : 'bg-emerald-500'
                          }`}
                          title="Playbook generated"
                        />
                      )}
                    </div>
                    <div
                      className={`text-[10px] mt-1 leading-snug ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {m.description}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-5 space-y-4">
              {strategyError && (
                <div
                  role="alert"
                  className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md p-3.5 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                  <span>{strategyError}</span>
                </div>
              )}

              {strategyLoading ? (
                <StrategistDraftingSkeleton
                  modeLabel={
                    STRATEGIST_MODES.find((m) => m.id === activeMode)?.label ??
                    'Deal Strategy'
                  }
                />
              ) : activeStrategy ? (
                <div className="space-y-4">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#2BB5B2]">
                      {STRATEGIST_MODES.find((m) => m.id === activeStrategy.mode)?.label}
                    </div>
                    <h3 className="text-base font-bold text-[#0A1628] mt-1">
                      {activeStrategy.headlineVerdict}
                    </h3>
                    <p className="text-sm text-slate-700 leading-relaxed mt-1.5">
                      {activeStrategy.executiveSummary}
                    </p>
                  </div>

                  {activeStrategy.keyMetrics.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {activeStrategy.keyMetrics.map((km) => (
                        <div
                          key={km.label}
                          className="p-3 rounded-md border border-slate-200 bg-slate-50/70"
                        >
                          <div className="text-[11px] font-medium text-slate-500">
                            {km.label}
                          </div>
                          <div className="mt-1 text-base font-bold font-mono text-[#0A1628]">
                            {km.value}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-600">{km.note}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeStrategy.actionPlan.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Action Roadmap
                      </h4>
                      <div className="space-y-2">
                        {activeStrategy.actionPlan.map((step, idx) => (
                          <div
                            key={`${step.title}-${idx}`}
                            className="p-3 rounded-md border border-slate-200 bg-white"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#0A1628]">
                                {idx + 1}. {step.title}
                              </span>
                              <span className="text-[11px] font-mono font-semibold text-[#1D3461]">
                                {step.impact} · {step.timeline}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                              {step.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeStrategy.negotiationPoints.length > 0 && (
                      <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50/60 space-y-1.5">
                        <h4 className="text-xs font-bold text-[#0A1628]">
                          Negotiation &amp; Positioning Leverage
                        </h4>
                        <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                          {activeStrategy.negotiationPoints.map((pt) => (
                            <li key={pt}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {activeStrategy.redFlags.length > 0 && (
                      <div className="p-3.5 rounded-md border border-amber-200 bg-amber-50/50 space-y-1.5">
                        <h4 className="text-xs font-bold text-amber-900">
                          Deal Red Flags &amp; Diligence Checks
                        </h4>
                        <ul className="list-disc pl-4 space-y-1 text-xs text-amber-900/90">
                          {activeStrategy.redFlags.map((rf) => (
                            <li key={rf}>{rf}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {activeStrategy.retoolRecommendation && (
                    <div className="p-4 rounded-md border border-[#C8A661]/50 bg-[#0A1628] text-white space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold uppercase tracking-wider text-[#C8A661]">
                          Dexter High-Spin Equipment &amp; Retool Verdict:{' '}
                          {activeStrategy.retoolRecommendation.verdict.replace('_', ' ')}
                        </div>
                        <div className="text-xs font-mono font-semibold text-[#2BB5B2]">
                          {activeStrategy.retoolRecommendation.estimatedBudgetRange}
                        </div>
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">
                        {activeStrategy.retoolRecommendation.dexterMixSummary}
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <a
                          href="https://go.laundry.equipment/laundromat-fb-group-aadvantage-laundry"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628] text-xs font-bold whitespace-nowrap transition-colors"
                        >
                          <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Get Retool Quote — Dexter, Continental &amp; More (AAdvantage)</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                        <a
                          href={`${OEM_RETOOL_HUB_URL}#equipment-retool-builder`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-600 hover:border-[#C8A661] text-slate-200 hover:text-white text-xs font-semibold whitespace-nowrap transition-colors"
                        >
                          <span>Configure Custom Retool Schedule</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <InstitutionalEmptyState
                  schematic="dossier"
                  compact
                  eyebrow="AI Deal Strategist Ready"
                  title={`Generate a ${
                    STRATEGIST_MODES.find((m) => m.id === activeMode)?.shortLabel ?? 'Deal'
                  } underwriting & equity playbook`}
                  description="Turns your live location recon, metered water-bill audit, lease ratio, SDE, SBA DSCR, and fleet age into a clear negotiation and equity-lift blueprint."
                  framework={{
                    what: 'Produces 3 grounded price anchors (Low Anchor, Fair Market Target, Optimized Exit Ceiling) plus exact seller/buyer talk tracks.',
                    why: 'Quantifies whether a listing is overpriced—or if vend increases, lease extensions, or a Dexter retool can add +$25k to +$250k+ in post-close equity.',
                    how: 'Confirm the live call numbers on the right, then click below to draft your broker-ready brief in ~10 seconds.',
                  }}
                  primaryAction={{
                    label: `Generate ${
                      STRATEGIST_MODES.find((m) => m.id === activeMode)?.shortLabel ??
                      'Strategy'
                    } Strategy`,
                    onClick: () => void handleGenerateStrategy(activeMode),
                  }}
                />
              )}
            </div>
          </section>
        </div>

        {/* RIGHT 5 COLS: Real-Time Underwriting Verdict & Live Call Input Drawer */}
        <div className="lg:col-span-5 space-y-6 min-w-0">
          {/* Live Underwriting Verdict Card */}
          <section
            aria-label="Real-time live call underwriting verdict"
            className="bg-white border border-slate-200 rounded-lg overflow-hidden"
          >
            <div className="px-4 py-3 bg-[#0A1628] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <h2 className="text-sm font-bold">Real-Time Call Underwriting</h2>
              </div>
              <span className="text-[11px] font-mono text-[#2BB5B2]">
                {underwriting.askingMultiple.toFixed(2)}x SDE Ask
              </span>
            </div>

            <div className="p-4 space-y-4">
              {/* Live Lender DSCR Gauge */}
              <div className="rounded-md border border-slate-200 bg-[#F4F7FA]/70 px-3 py-2">
                <DscrGaugeDial
                  dscr={underwriting.sba7aDscr}
                  compact
                  subtitle={`Yr-1 Net CF: ${fmtUsd(underwriting.year1NetCashFlow)} · Debt ${fmtUsd(underwriting.annualDebtService)}/yr`}
                />
              </div>

              {/* 4 Primary Underwriting Metrics */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-md border border-slate-200 bg-slate-50/70">
                  <div className="text-[11px] font-medium text-slate-500">
                    Verified Annual SDE
                  </div>
                  <div className="mt-1">
                    <ClickableMetric
                      metricKey="sde_ebitda"
                      surface="light"
                      className="text-lg font-bold font-mono text-[#0A1628] tabular-nums"
                      value={fmtUsd(underwriting.verifiedAnnualSde)}
                    />
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {underwriting.sdeMarginPercent}% margin
                  </div>
                </div>

                <div className="p-3 rounded-md border border-slate-200 bg-slate-50/70">
                  <div className="text-[11px] font-medium text-slate-500">
                    SBA 7(a) DSCR
                  </div>
                  <div className="mt-1">
                    <ClickableMetric
                      metricKey="dscr"
                      surface="light"
                      className={`text-lg font-bold font-mono tabular-nums ${
                        underwriting.dscrVerdict === 'bankable'
                          ? 'text-emerald-700'
                          : underwriting.dscrVerdict === 'borderline'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                      value={`${underwriting.sba7aDscr.toFixed(2)}x`}
                    />
                  </div>
                  <div className="text-[11px] text-slate-600 uppercase font-semibold">
                    {underwriting.dscrVerdict.replace('_', ' ')} · Yr-1{' '}
                    {fmtUsd(underwriting.year1NetCashFlow)}
                  </div>
                </div>

                <div className="p-3 rounded-md border border-slate-200 bg-slate-50/70">
                  <div className="text-[11px] font-medium text-slate-500">
                    Rent-to-Revenue
                  </div>
                  <div className="mt-1">
                    <ClickableMetric
                      metricKey="rent_to_revenue"
                      surface="light"
                      className={`text-lg font-bold font-mono tabular-nums ${
                        underwriting.rentHealth === 'red_flag'
                          ? 'text-red-700'
                          : underwriting.rentHealth === 'watch'
                            ? 'text-amber-700'
                            : 'text-[#0A1628]'
                      }`}
                      value={
                        inputs.realEstateIncluded
                          ? 'Owned RE'
                          : `${underwriting.rentToRevenuePercent}%`
                      }
                    />
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Utilities: {underwriting.utilityToRevenuePercent}% of gross
                  </div>
                </div>

                <div className="p-3 rounded-md border border-slate-200 bg-slate-50/70">
                  <div className="text-[11px] font-medium text-slate-500">
                    CapEx Retool Risk
                  </div>
                  <div className="mt-1">
                    <ClickableMetric
                      metricKey="retool_capex"
                      surface="light"
                      className={`text-lg font-bold font-mono uppercase tabular-nums ${
                        underwriting.capexRetoolRisk === 'critical' ||
                        underwriting.capexRetoolRisk === 'high'
                          ? 'text-red-700'
                          : underwriting.capexRetoolRisk === 'moderate'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                      value={underwriting.capexRetoolRisk}
                    />
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Est. {fmtUsd(underwriting.estimatedRetoolCost)}
                  </div>
                </div>
              </div>

              {/* Water-Bill Implied Revenue Verification Audit */}
              <div
                className={`p-3.5 rounded-md border space-y-2 ${
                  underwriting.waterAuditVerdict === 'overstated_risk'
                    ? 'bg-red-50 border-red-200'
                    : underwriting.waterAuditVerdict === 'understated_upside'
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                    <Droplets className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                    <span>Water-Bill Revenue Verification</span>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#0A1628] tabular-nums">
                    {underwriting.revenueDiscrepancyPercent >= 0 ? '+' : ''}
                    {underwriting.revenueDiscrepancyPercent}%
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Claimed Annual</span>
                    <span className="font-mono font-bold text-[#0A1628] tabular-nums">
                      {fmtUsd(underwriting.claimedAnnualGross)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Water-Implied Annual</span>
                    <span className="font-mono font-bold text-[#0A1628] tabular-nums">
                      {fmtUsd(underwriting.waterImpliedAnnualGross)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-700 leading-relaxed">
                  {underwriting.waterAuditSummary}
                </p>
              </div>

              {/* Monthly Revenue-to-SDE Waterfall */}
              <div className="pt-2 border-t border-slate-100">
                <ExpenseWaterfallBar
                  monthlyGross={inputs.monthlyGrossRevenue + inputs.wdfMonthlyRevenue}
                  monthlySde={Math.round(underwriting.verifiedAnnualSde / 12)}
                  segments={dossierWaterfall}
                  compact
                />
              </div>

              {/* Underwriting Risk Flags */}
              {underwriting.underwritingFlags.length > 0 && (
                <div className="p-3 rounded-md bg-amber-50 border border-amber-200 space-y-1.5">
                  <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                    <span>Active Underwriting Flags ({underwriting.underwritingFlags.length})</span>
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-900">
                    {underwriting.underwritingFlags.map((flag) => (
                      <li key={flag}>{flag}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>

          {/* Lease Red-Flag Scorer (SBA Bankability & Negotiation Prompts) */}
          <LeaseRedFlagScorerCard
            realEstateIncluded={inputs.realEstateIncluded}
            annualEscalatorPercent={annualEscalatorPercent}
            onAnnualEscalatorChange={setAnnualEscalatorPercent}
            assignmentClause={assignmentClause}
            onAssignmentClauseChange={setAssignmentClause}
            demolitionClause={demolitionClause}
            onDemolitionClauseChange={setDemolitionClause}
            result={leaseScore}
          />

          {/* Live Call Business Input Drawer */}
          <section
            aria-label="Live call business inputs"
            className="bg-white border border-slate-200 rounded-lg p-4 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#0A1628]">
                  Live Call Business Inputs
                </h3>
                <p className="text-[11px] text-slate-500">
                  Adjust numbers live while talking to the seller or buyer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInputs(DEFAULT_LIVE_CALL_INPUTS)}
                className="text-[11px] font-semibold text-slate-500 hover:text-[#0A1628]"
              >
                Reset Defaults
              </button>
            </div>

            {/* Pricing & Revenue */}
            <div className="grid grid-cols-2 gap-3">
              <NumericField
                id="inp-asking"
                label="Asking Price"
                prefix="$"
                value={inputs.askingPrice}
                onChange={(v) => updateInput('askingPrice', v)}
              />
              <NumericField
                id="inp-monthly-gross"
                label="Monthly Gross Rev"
                prefix="$"
                value={inputs.monthlyGrossRevenue}
                onChange={(v) => updateInput('monthlyGrossRevenue', v)}
              />
              <NumericField
                id="inp-wdf-rev"
                label="WDF / Commercial / Mo"
                prefix="$"
                value={inputs.wdfMonthlyRevenue}
                onChange={(v) => updateInput('wdfMonthlyRevenue', v)}
              />
              <NumericField
                id="inp-payroll"
                label="Monthly Payroll"
                prefix="$"
                value={inputs.monthlyPayroll}
                onChange={(v) => updateInput('monthlyPayroll', v)}
              />
            </div>

            {/* Monthly Utility Bills & Water Calibration */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Monthly Utility Bills &amp; Water Audit Calibration
              </div>
              <div className="grid grid-cols-2 gap-3">
                <NumericField
                  id="inp-water"
                  label="Water Bill / Mo"
                  prefix="$"
                  value={inputs.monthlyWaterBill}
                  onChange={(v) => updateInput('monthlyWaterBill', v)}
                />
                <NumericField
                  id="inp-sewer"
                  label="Sewer Bill / Mo"
                  prefix="$"
                  value={inputs.monthlySewerBill}
                  onChange={(v) => updateInput('monthlySewerBill', v)}
                />
                <NumericField
                  id="inp-gas"
                  label="Gas Bill / Mo"
                  prefix="$"
                  value={inputs.monthlyGasBill}
                  onChange={(v) => updateInput('monthlyGasBill', v)}
                />
                <NumericField
                  id="inp-electric"
                  label="Electric Bill / Mo"
                  prefix="$"
                  value={inputs.monthlyElectricBill}
                  onChange={(v) => updateInput('monthlyElectricBill', v)}
                />
                <NumericField
                  id="inp-vend"
                  label="Avg Wash Vend"
                  prefix="$"
                  step="0.25"
                  value={inputs.avgWashVendPrice}
                  onChange={(v) => updateInput('avgWashVendPrice', v)}
                />
                <NumericField
                  id="inp-water-rate"
                  label="Water $/1k Gal"
                  prefix="$"
                  step="0.5"
                  value={inputs.waterRatePerKGal}
                  onChange={(v) => updateInput('waterRatePerKGal', v)}
                />
              </div>
            </div>

            {/* Lease & Real Estate */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Lease &amp; Real Estate
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A1628] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inputs.realEstateIncluded}
                    onChange={(e) =>
                      updateInput('realEstateIncluded', e.target.checked)
                    }
                    className="w-4 h-4 rounded border-slate-300 text-[#0A1628]"
                  />
                  <span>Real Estate Included</span>
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <NumericField
                  id="inp-rent"
                  label="Base+NNN / Mo"
                  prefix="$"
                  value={inputs.monthlyBaseAndNnnRent}
                  onChange={(v) => updateInput('monthlyBaseAndNnnRent', v)}
                />
                <NumericField
                  id="inp-lease-yrs"
                  label="Lease Yrs Left"
                  suffix="yrs"
                  value={inputs.leaseYearsRemaining}
                  onChange={(v) => updateInput('leaseYearsRemaining', v)}
                />
                <NumericField
                  id="inp-option-yrs"
                  label="Option Yrs"
                  suffix="yrs"
                  value={inputs.leaseOptionYears}
                  onChange={(v) => updateInput('leaseOptionYears', v)}
                />
              </div>
              {inputs.realEstateIncluded && (
                <NumericField
                  id="inp-re-val"
                  label="Estimated Real Estate Value"
                  prefix="$"
                  value={inputs.estimatedRealEstateValue}
                  onChange={(v) => updateInput('estimatedRealEstateValue', v)}
                />
              )}
            </div>

            {/* Equipment Fleet */}
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Equipment Fleet &amp; Retool Exposure
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <NumericField
                  id="inp-washers"
                  label="Washers"
                  value={inputs.washerCount}
                  onChange={(v) => updateInput('washerCount', v)}
                />
                <NumericField
                  id="inp-dryers"
                  label="Dryers"
                  value={inputs.dryerCount}
                  onChange={(v) => updateInput('dryerCount', v)}
                />
                <NumericField
                  id="inp-age"
                  label="Avg Age"
                  suffix="yrs"
                  value={inputs.avgEquipmentAgeYears}
                  onChange={(v) => updateInput('avgEquipmentAgeYears', v)}
                />
              </div>
            </div>

            {/* GSE CRM Separation & Notes */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                GSE CRM Separation &amp; Call Notes
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-600">
                    CRM Status
                  </span>
                  <select
                    value={crmSyncStatus}
                    onChange={(e) =>
                      setCrmSyncStatus(e.target.value as CrmSyncStatus)
                    }
                    className="w-full min-h-[36px] px-2.5 py-1.5 text-xs text-[#0A1628] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  >
                    <option value="washbizhub_only">WashBizHub Only</option>
                    <option value="pushed_to_gse">Pushed to GSE CRM</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-600">
                    GSE Deal ID (Optional)
                  </span>
                  <input
                    type="text"
                    value={gseDealId}
                    onChange={(e) => setGseDealId(e.target.value)}
                    placeholder="e.g. GSE-2026-104"
                    maxLength={64}
                    className="w-full min-h-[36px] px-2.5 py-1.5 text-xs font-mono text-[#0A1628] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Live Call Notes
                </span>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={2000}
                  placeholder="Seller motivation, landlord contact, parking count, card vs. coin mix..."
                  className="w-full px-2.5 py-2 text-xs text-[#0A1628] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
              </label>
            </div>
          </section>
        </div>
      </div>

      {/* Saved Deal Dossiers (Firestore Live Sync) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0A1628]">
              Saved Deal Dossiers ({filteredSavedDossiers.length})
            </h2>
            <p className="text-xs text-slate-500">
              Synced to Firestore across desktop and mobile with clean GSE CRM separation.
            </p>
          </div>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md text-xs">
            {(
              [
                ['all', 'All'],
                ['washbizhub_only', 'WashBizHub Only'],
                ['pushed_to_gse', 'Pushed to GSE CRM'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSavedFilter(val)}
                className={`px-3 py-1 rounded font-semibold whitespace-nowrap ${
                  savedFilter === val
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredSavedDossiers.length === 0 ? (
          <div className="p-5">
            <InstitutionalEmptyState
              schematic="dossier"
              compact
              eyebrow={savedFilter === 'all' ? 'Saved Deal Dossiers' : 'Filtered Dossiers'}
              title={
                savedFilter === 'all'
                  ? 'Save your first live deal dossier to compare exit upside side-by-side'
                  : 'No saved dossiers match this CRM filter'
              }
              description={
                savedFilter === 'all'
                  ? 'Run live reconnaissance on any U.S. laundromat address above and save it to persist your CLEANBI™ grade, SDE model, and GSE sync status across devices.'
                  : 'Switch back to All dossiers to inspect every saved underwriting record.'
              }
              framework={
                savedFilter === 'all'
                  ? {
                      what: 'Archives every analyzed address with its verified CLEANBI™ grade, metered water audit, DSCR, and asking-price band.',
                      why: 'Comparing multiple deals side-by-side exposes which store delivers the cleanest $25k–$250k+ value-add upside before you risk earnest money.',
                      how: 'Run the live Dallas sample recon below or paste any seller listing address at the top, then click Save Dossier.',
                    }
                  : undefined
              }
              primaryAction={
                savedFilter !== 'all'
                  ? {
                      label: 'Show All Dossiers',
                      onClick: () => setSavedFilter('all'),
                    }
                  : {
                      label: 'Run Sample Deal Recon',
                      onClick: () => {
                        setAddress('2100 Ross Ave, Dallas, TX 75201');
                        void runReconLookup('2100 Ross Ave, Dallas, TX 75201');
                      },
                    }
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold">
                  <th className="py-3 px-4">Property Address</th>
                  <th className="py-3 px-4">{SCORE_NAME}™</th>
                  <th className="py-3 px-4 text-right">Ask / Verified SDE</th>
                  <th className="py-3 px-4 text-right">DSCR / Rent %</th>
                  <th className="py-3 px-4">GSE CRM Sync</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredSavedDossiers.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#0A1628]">
                        {item.formattedAddress}
                      </div>
                      {item.strategyHeadline && (
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">
                          {item.strategyHeadline}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#0A1628]">
                      {item.cleanbiGrade} ({item.cleanbiScore})
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-[#0A1628]">
                        {fmtUsd(item.askingPrice)}
                      </div>
                      <div className="text-[11px] text-emerald-700">
                        SDE {fmtUsd(item.verifiedAnnualSde)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-[#0A1628]">
                        {item.sba7aDscr.toFixed(2)}x
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.rentToRevenuePercent}% rent
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleToggleSavedSync(item)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold border whitespace-nowrap ${
                          item.crmSyncStatus === 'pushed_to_gse'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        {CRM_SYNC_LABELS[item.crmSyncStatus]}
                        {item.gseDealId ? ` · ${item.gseDealId}` : ''}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setAddress(item.formattedAddress);
                          setCrmSyncStatus(item.crmSyncStatus);
                          setGseDealId(item.gseDealId);
                          setNotes(item.notes);
                          void runReconLookup(item.formattedAddress);
                        }}
                        className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 font-semibold text-[#0A1628] mr-1.5"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSavedDossier(item.id)}
                        aria-label={`Delete dossier ${item.formattedAddress}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 1-Click Branded PDF Dossier Modal */}
      {recon && (
        <DossierPdfPreviewModal
          open={pdfModalOpen}
          onClose={() => setPdfModalOpen(false)}
          recon={recon}
          inputs={inputs}
          underwriting={underwriting}
          leaseScore={leaseScore}
          pricing={pricing}
          levers={levers}
          strategy={activeStrategy}
          activeMode={activeMode}
          crmSyncStatus={crmSyncStatus}
          gseDealId={gseDealId}
          notes={notes}
        />
      )}
      </div>
    </MetricInspectorProvider>
  );
}
