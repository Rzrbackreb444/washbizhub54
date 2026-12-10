import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
  evaluateDealSimulatorPro,
  MAX_ASKING_PRICE,
  MAX_MANAGER_SALARY,
  MAX_MONTHLY_GROSS_REVENUE,
  REAL_ESTATE_SBA_TERM_YEARS,
  type DealSimulatorProInput,
  type DealSimulatorProOutput,
} from '../engines/deal-simulator-pro';
import {
  DEFAULT_DEAL_LEVERS,
  deriveRegionalBenchmarks,
  evaluateActiveDealPricing,
  gradeToCleanbiBand,
  type BuyerSellerPricingResult,
  type DealLeversState,
  type DealViewPerspective,
  type SyncedCleanbiLocation,
  type ValuationBasisMode,
  type ValueAddChipId,
} from '../engines/active-deal-pricing';
import {
  ageYearsToEquipmentBand,
  DEFAULT_EQUIPMENT_TIERS,
  DEFAULT_EQUIPMENT_VALUATION_INPUT,
  equipmentBandToDefaultAge,
  type EquipmentCapacityTierId,
  type EquipmentCapacityTierRow,
  type EquipmentValuationInput,
} from '../engines/equipmentValuation';
import {
  DEFAULT_WORKING_CAPITAL_DOLLARS,
  MAX_WORKING_CAPITAL_DOLLARS,
  MIN_WORKING_CAPITAL_DOLLARS,
} from '../engines/sba-guardrails';
import type { FreeGradeResult } from '../engines/cleanbi-free-grade';
import type { CleanbiLiveLookupResponse } from '../types/cleanbi-live';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import {
  extractUsStateCode,
  runWaterBillRevenueAudit,
  utilityRatesSourceSchema,
  type CensusDemographicsResult,
  type ConfidenceScoreBreakdown,
  type UtilityRatesResult,
  type WaterBillAuditResult,
} from '../../shared/schemas/underwritingIntel';
import { calculateDataConfidence } from '../../shared/utils/confidenceMeter';
import {
  estimateMonthlyUtilityBenchmark,
  MAX_COMPARED_STORES,
  updateComparedStoreMetrics,
  upsertComparedStore,
  type ComparedStoreRecord,
  type ComparedStoreUpsertInput,
} from '../utils/comparedStores';

const STORAGE_KEY = 'wbh_active_deal_v1';
const COMPARED_STORES_SESSION_KEY = 'wbh_compared_stores_v1';

function loadSessionComparedStores(): ComparedStoreRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(COMPARED_STORES_SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ComparedStoreRecord => Boolean(item && typeof item.address === 'string'))
      .slice(0, MAX_COMPARED_STORES);
  } catch {
    return [];
  }
}

export interface LiveIntelFetchStatus {
  utilityLoading: boolean;
  utilityAutoRetrying: boolean;
  utilityError: string | null;
  censusLoading: boolean;
  censusError: string | null;
  lastRequestedState: string | null;
  lastRequestedCoords: { lat: number; lng: number } | null;
}

interface PersistedActiveDealState {
  syncedLocation: SyncedCleanbiLocation | null;
  simProInput: DealSimulatorProInput;
  levers: DealLeversState;
  viewPerspective: DealViewPerspective;
  equipmentInput: EquipmentValuationInput;
  workingCapitalReserve: number;
  utilityRates: UtilityRatesResult | null;
  censusDemographics: CensusDemographicsResult | null;
  waterAudit: WaterBillAuditResult | null;
  financialsVerified: boolean;
  machineMixVerified: boolean;
  leaseAndTaxConfirmed: boolean;
}

function cloneDefaultEquipmentInput(): EquipmentValuationInput {
  return {
    ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
    tiers: DEFAULT_EQUIPMENT_TIERS.map((t) => ({ ...t })),
  };
}

const FORT_SMITH_DEFAULT_ADDRESS = '3113 Phoenix Ave, Fort Smith, AR 72903';

function createFortSmithDefaultState(): PersistedActiveDealState {
  const baseSim: DealSimulatorProInput = {
    ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    propertyLabel: FORT_SMITH_DEFAULT_ADDRESS,
    askingPrice: 540_000,
    monthlyGrossRevenue: 29_500,
    monthlyRent: 4_800,
    monthlyWaterSewerBill: 2_650,
    monthlyGasElectricBill: 3_100,
    monthlyPayroll: 2_400,
    baseAvgVendPrice: 4.5,
    gallonsPerWashCycle: 24,
  };

  const verifiedWaterAudit = runWaterBillRevenueAudit({
    monthlyWaterSpend: baseSim.monthlyWaterSewerBill,
    monthlyUsage: 156_000,
    unit: 'gallons',
    avgVendPrice: baseSim.baseAvgVendPrice,
    avgGallonsPerTurn: baseSim.gallonsPerWashCycle,
    statedMonthlyRevenue: baseSim.monthlyGrossRevenue,
  });

  const syncedLocation: SyncedCleanbiLocation = {
    address: FORT_SMITH_DEFAULT_ADDRESS,
    grade: 'A-',
    score: 86,
    renterDensityPercent: 61,
    medianHouseholdIncome: 51_400,
    competitorsWithin1_5Miles: 2,
    estimatedPopulation1Mile: 14_800,
    marketSignal: 'Strong Renter Core · Low Rival Pressure',
    regionalBenchmarkMonthlyGross: 29_500,
    regionalBenchmarkMonthlyRent: 4_800,
    regionalWaterCostPerKGal: 10.5,
    coordinates: { lat: 35.3519, lng: -94.3985 },
    syncedAt: '2026-01-15T12:00:00.000Z',
  };

  const utilityRates: UtilityRatesResult = {
    state: 'AR',
    electricCentsPerKwh: 10.12,
    gasDollarsPerMcf: 10.85,
    period: '2025-12',
    source: 'eia_published_baseline',
    fetchedAt: '2026-01-15T12:00:00.000Z',
  };

  const censusDemographics: CensusDemographicsResult = {
    tractFips: '05131001102',
    renterOccupiedPct: 61.2,
    medianHouseholdIncome: 51_400,
    avgHouseholdSize: 2.52,
    totalHousingUnits: 2_180,
    vintage: 'ACS 5-Year 2023',
    source: 'census_acs_live',
  };

  return {
    syncedLocation,
    simProInput: baseSim,
    levers: {
      ...DEFAULT_DEAL_LEVERS,
      cleanbiBand: 'A',
      leaseTerm: '10_plus',
      equipmentAge: '6_10',
      booksVerification: 'hybrid',
      valueAddChips: [...DEFAULT_DEAL_LEVERS.valueAddChips],
    },
    viewPerspective: 'buyer',
    equipmentInput: cloneDefaultEquipmentInput(),
    workingCapitalReserve: DEFAULT_WORKING_CAPITAL_DOLLARS,
    utilityRates,
    censusDemographics,
    waterAudit: verifiedWaterAudit,
    financialsVerified: true,
    machineMixVerified: true,
    leaseAndTaxConfirmed: true,
  };
}

function loadPersistedState(): PersistedActiveDealState {
  const fallback = createFortSmithDefaultState();
  if (typeof window === 'undefined') return fallback;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedActiveDealState>;

    // Upgrade untouched legacy empty default state to the verified 94% Fort Smith showcase
    const isUntouchedLegacyDefault =
      !parsed.syncedLocation &&
      !parsed.financialsVerified &&
      !parsed.machineMixVerified &&
      !parsed.waterAudit &&
      !parsed.leaseAndTaxConfirmed &&
      (!parsed.simProInput?.propertyLabel ||
        parsed.simProInput.propertyLabel === DEFAULT_DEAL_SIMULATOR_PRO_INPUT.propertyLabel);
    if (isUntouchedLegacyDefault) {
      return fallback;
    }

    const mergedSim: DealSimulatorProInput = {
      ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
      ...(parsed.simProInput && typeof parsed.simProInput === 'object' ? parsed.simProInput : {}),
    };

    const parsedLevers =
      parsed.levers && typeof parsed.levers === 'object' ? parsed.levers : DEFAULT_DEAL_LEVERS;
    const mergedLevers: DealLeversState = {
      ...DEFAULT_DEAL_LEVERS,
      ...parsedLevers,
      valueAddChips: Array.isArray(parsedLevers.valueAddChips)
        ? (parsedLevers.valueAddChips as ValueAddChipId[])
        : [...DEFAULT_DEAL_LEVERS.valueAddChips],
    };

    const syncedLocation =
      parsed.syncedLocation &&
      typeof parsed.syncedLocation === 'object' &&
      typeof parsed.syncedLocation.address === 'string' &&
      parsed.syncedLocation.address.trim().length > 0
        ? parsed.syncedLocation
        : null;

    const validPerspectives: DealViewPerspective[] = ['buyer', 'seller', 'broker_split'];
    const viewPerspective: DealViewPerspective =
      typeof parsed.viewPerspective === 'string' &&
      validPerspectives.includes(parsed.viewPerspective as DealViewPerspective)
        ? (parsed.viewPerspective as DealViewPerspective)
        : 'buyer';

    const parsedEquip =
      parsed.equipmentInput && typeof parsed.equipmentInput === 'object'
        ? parsed.equipmentInput
        : null;
    const mergedEquip: EquipmentValuationInput = parsedEquip
      ? {
          ...cloneDefaultEquipmentInput(),
          ...parsedEquip,
          tiers:
            Array.isArray(parsedEquip.tiers) && parsedEquip.tiers.length > 0
              ? parsedEquip.tiers.map((tier, idx) => ({
                  ...(DEFAULT_EQUIPMENT_TIERS[idx] ?? DEFAULT_EQUIPMENT_TIERS[0]),
                  ...tier,
                }))
              : DEFAULT_EQUIPMENT_TIERS.map((t) => ({ ...t })),
        }
      : {
          ...cloneDefaultEquipmentInput(),
          averageAgeYears: equipmentBandToDefaultAge(mergedLevers.equipmentAge),
        };

    const rawWc =
      typeof parsed.workingCapitalReserve === 'number' &&
      Number.isFinite(parsed.workingCapitalReserve)
        ? parsed.workingCapitalReserve
        : DEFAULT_WORKING_CAPITAL_DOLLARS;
    const workingCapitalReserve = Math.min(
      MAX_WORKING_CAPITAL_DOLLARS,
      Math.max(MIN_WORKING_CAPITAL_DOLLARS, Math.round(rawWc))
    );

    const utilityRates =
      parsed.utilityRates &&
      typeof parsed.utilityRates === 'object' &&
      utilityRatesSourceSchema.safeParse(parsed.utilityRates.source).success
        ? parsed.utilityRates
        : null;

    const censusDemographics =
      parsed.censusDemographics &&
      typeof parsed.censusDemographics === 'object' &&
      parsed.censusDemographics.source === 'census_acs_live'
        ? parsed.censusDemographics
        : null;

    const waterAudit =
      parsed.waterAudit &&
      typeof parsed.waterAudit === 'object' &&
      typeof parsed.waterAudit.impliedMonthlyRevenue === 'number'
        ? parsed.waterAudit
        : null;

    return {
      syncedLocation,
      simProInput: mergedSim,
      levers: mergedLevers,
      viewPerspective,
      equipmentInput: mergedEquip,
      workingCapitalReserve,
      utilityRates,
      censusDemographics,
      waterAudit,
      financialsVerified: Boolean(parsed.financialsVerified),
      machineMixVerified: Boolean(parsed.machineMixVerified),
      leaseAndTaxConfirmed: Boolean(parsed.leaseAndTaxConfirmed),
    };
  } catch {
    return fallback;
  }
}

export interface ActiveDealContextValue {
  syncedLocation: SyncedCleanbiLocation | null;
  simProInput: DealSimulatorProInput;
  levers: DealLeversState;
  viewPerspective: DealViewPerspective;
  equipmentInput: EquipmentValuationInput;
  workingCapitalReserve: number;
  utilityRates: UtilityRatesResult | null;
  censusDemographics: CensusDemographicsResult | null;
  waterAudit: WaterBillAuditResult | null;
  financialsVerified: boolean;
  machineMixVerified: boolean;
  leaseAndTaxConfirmed: boolean;
  intelStatus: LiveIntelFetchStatus;
  confidenceBreakdown: ConfidenceScoreBreakdown;
  pricing: BuyerSellerPricingResult;
  simProOutput: DealSimulatorProOutput;
  portfolioLocations: LocationRecord[];
  portfolioEquipment: EquipmentRecord[];
  syncPortfolio: (locations: LocationRecord[], equipment: EquipmentRecord[]) => void;
  syncCleanbiResult: (
    gradeResult: FreeGradeResult,
    liveLookup?: CleanbiLiveLookupResponse | null,
    coordinates?: { lat: number; lng: number } | null,
    compareMeta?: {
      isCompetitor?: boolean;
      storeName?: string | null;
      googleRating?: number | null;
      googleReviewCount?: number | null;
    }
  ) => void;
  fetchLiveLocationIntel: (params: {
    address?: string | null;
    state?: string | null;
    coordinates?: { lat: number; lng: number } | null;
    skipCensus?: boolean;
    forceRefresh?: boolean;
    utilityOnly?: boolean;
  }) => Promise<void>;
  setCustomUtilityRates: (params: {
    electricCentsPerKwh: number;
    gasDollarsPerMcf: number;
    state?: string | null;
  }) => void;
  resetUtilityRatesToLive: () => void;
  setWaterAudit: (audit: WaterBillAuditResult | null) => void;
  setLeaseAndTaxConfirmed: (confirmed: boolean) => void;
  setFinancialsVerified: (verified: boolean) => void;
  setMachineMixVerified: (verified: boolean) => void;
  clearSyncedLocation: () => void;
  updateSimProInput: (patch: Partial<DealSimulatorProInput>) => void;
  updateLevers: (patch: Partial<DealLeversState>) => void;
  setViewPerspective: (mode: DealViewPerspective) => void;
  updateEquipmentInput: (patch: Partial<EquipmentValuationInput>) => void;
  updateEquipmentTier: (
    tierId: EquipmentCapacityTierId,
    patch: Partial<EquipmentCapacityTierRow>
  ) => void;
  setWorkingCapitalReserve: (amount: number) => void;
  setValuationMode: (mode: ValuationBasisMode) => void;
  clearValuationModeOverride: () => void;
  toggleValueAddChip: (chipId: ValueAddChipId) => void;
  applyRecommendedPrice: (target: 'recommended_ask' | 'max_sba' | 'target_negotiation') => void;
  hydrateFromUrlSearch: (search: string) => void;
  resetActiveDeal: (keepSyncedLocation?: boolean) => void;
  // Unit 10: Side-by-Side Subject vs. Competitor Comparison (up to 4 stores per session)
  comparedStores: ComparedStoreRecord[];
  primarySubjectStore: ComparedStoreRecord | null;
  comparisonDrawerOpen: boolean;
  setComparisonDrawerOpen: (open: boolean) => void;
  recordComparedStore: (entry: ComparedStoreUpsertInput) => void;
  removeComparedStore: (storeId: string) => void;
  clearComparedStores: () => void;
}

const ActiveDealContext = createContext<ActiveDealContextValue | null>(null);

export function ActiveDealProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PersistedActiveDealState>(loadPersistedState);
  const [comparedStores, setComparedStores] = useState<ComparedStoreRecord[]>(
    loadSessionComparedStores
  );
  const [comparisonDrawerOpen, setComparisonDrawerOpen] = useState<boolean>(false);
  const [portfolioLocations, setPortfolioLocations] = useState<LocationRecord[]>([]);
  const [portfolioEquipment, setPortfolioEquipment] = useState<EquipmentRecord[]>([]);
  const [intelStatus, setIntelStatus] = useState<LiveIntelFetchStatus>({
    utilityLoading: false,
    utilityAutoRetrying: false,
    utilityError: null,
    censusLoading: false,
    censusError: null,
    lastRequestedState: null,
    lastRequestedCoords: null,
  });
  const eiaAutoRetryTimerRef = useRef<number | null>(null);
  const eiaRequestSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (eiaAutoRetryTimerRef.current !== null) {
        window.clearTimeout(eiaAutoRetryTimerRef.current);
      }
    };
  }, []);

  const syncPortfolio = useCallback(
    (locations: LocationRecord[], equipment: EquipmentRecord[]) => {
      setPortfolioLocations(locations);
      setPortfolioEquipment(equipment);
    },
    []
  );

  // Persist to localStorage on every state mutation
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private-mode restriction
    }
  }, [state]);

  // Persist session-scoped compared stores (up to 4) in sessionStorage
  useEffect(() => {
    try {
      window.sessionStorage.setItem(COMPARED_STORES_SESSION_KEY, JSON.stringify(comparedStores));
    } catch {
      // Ignore private-mode storage restriction
    }
  }, [comparedStores]);

  const recordComparedStore = useCallback((entry: ComparedStoreUpsertInput) => {
    setComparedStores((prev) => upsertComparedStore(prev, entry, MAX_COMPARED_STORES));
  }, []);

  const removeComparedStore = useCallback((storeId: string) => {
    setComparedStores((prev) => {
      const remaining = prev.filter((item) => item.id !== storeId);
      if (remaining.length > 0 && !remaining.some((item) => item.isPrimarySubject)) {
        return [{ ...remaining[0], isPrimarySubject: true }, ...remaining.slice(1)];
      }
      return remaining;
    });
  }, []);

  const clearComparedStores = useCallback(() => {
    setComparedStores([]);
    setComparisonDrawerOpen(false);
  }, []);

  const primarySubjectStore = useMemo<ComparedStoreRecord | null>(
    () => comparedStores.find((s) => s.isPrimarySubject) ?? comparedStores[0] ?? null,
    [comparedStores]
  );

  // Keep DealSimulatorProOutput aligned with active value-add chips (Dexter Retool / Real Estate)
  const effectiveSimProInput = useMemo<DealSimulatorProInput>(() => {
    const chips = new Set(state.levers.valueAddChips);
    const realEstate = chips.has('real_estate_included');
    const dexterRetool = chips.has('dexter_retool');
    const wdfOn = chips.has('wdf');
    return {
      ...state.simProInput,
      propertyLabel:
        state.simProInput.propertyLabel?.trim() ||
        state.syncedLocation?.address ||
        DEFAULT_DEAL_SIMULATOR_PRO_INPUT.propertyLabel,
      retoolEnabled: dexterRetool || state.simProInput.retoolEnabled,
      monthlyRent: realEstate ? 0 : state.simProInput.monthlyRent,
      wdfMonthlyRevenue: wdfOn
        ? Math.max(2_800, state.simProInput.wdfMonthlyRevenue)
        : state.simProInput.wdfMonthlyRevenue,
      sbaTermYears: realEstate
        ? Math.max(state.simProInput.sbaTermYears, REAL_ESTATE_SBA_TERM_YEARS)
        : state.simProInput.sbaTermYears,
    };
  }, [state.simProInput, state.levers.valueAddChips, state.syncedLocation]);

  const simProOutput = useMemo(
    () => evaluateDealSimulatorPro(effectiveSimProInput),
    [effectiveSimProInput]
  );

  const pricing = useMemo(
    () =>
      evaluateActiveDealPricing(
        state.simProInput,
        state.levers,
        state.equipmentInput,
        state.workingCapitalReserve
      ),
    [state.simProInput, state.levers, state.equipmentInput, state.workingCapitalReserve]
  );

  // Keep active store inside `comparedStores` updated as async EIA / Census / pricing resolve
  useEffect(() => {
    const activeAddr = state.syncedLocation?.address;
    if (!activeAddr) return;
    const elec = state.utilityRates?.electricCentsPerKwh ?? null;
    const gas = state.utilityRates?.gasDollarsPerMcf ?? null;
    const utilityBenchmark = estimateMonthlyUtilityBenchmark({
      cleanbiScore: state.syncedLocation?.score ?? 75,
      electricRateCentsKwh: elec,
      gasRateDollarsMcf: gas,
      explicitMonthlyUtilities:
        state.waterAudit && state.waterAudit.monthlyWaterSpend > 0
          ? state.waterAudit.monthlyWaterSpend * 2.2
          : null,
    });
    const valuationMid = Math.max(25_000, Math.round(pricing.recommendedAskingPrice || 0));
    const lowCandidates = [
      pricing.defensibleMarketRangeLow,
      pricing.targetNegotiationPrice,
    ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    const valuationLow = Math.max(
      15_000,
      Math.round(
        lowCandidates.length > 0
          ? Math.min(...lowCandidates, valuationMid * 0.93)
          : valuationMid * 0.86
      )
    );
    const valuationHigh = Math.max(
      valuationMid,
      Math.round(pricing.defensibleMarketRangeHigh || valuationMid * 1.14)
    );

    setComparedStores((prev) =>
      updateComparedStoreMetrics(prev, activeAddr, {
        renterDensityPercent:
          state.censusDemographics?.renterOccupiedPct ??
          state.syncedLocation?.renterDensityPercent,
        medianHouseholdIncome:
          state.censusDemographics?.medianHouseholdIncome ??
          state.syncedLocation?.medianHouseholdIncome,
        electricRateCentsKwh: elec,
        gasRateDollarsMcf: gas,
        utilityStateCode: state.utilityRates?.state ?? null,
        monthlyUtilityBenchmark: utilityBenchmark,
        valuationLow,
        valuationMid,
        valuationHigh,
      })
    );
  }, [
    state.syncedLocation?.address,
    state.syncedLocation?.score,
    state.syncedLocation?.renterDensityPercent,
    state.syncedLocation?.medianHouseholdIncome,
    state.utilityRates,
    state.censusDemographics,
    state.waterAudit,
    pricing.recommendedAskingPrice,
    pricing.targetNegotiationPrice,
    pricing.defensibleMarketRangeLow,
    pricing.defensibleMarketRangeHigh,
  ]);

  const confidenceBreakdown = useMemo<ConfidenceScoreBreakdown>(
    () =>
      calculateDataConfidence({
        hasAddressAndCleanbi: Boolean(state.syncedLocation),
        utilityRates: state.utilityRates,
        censusDemographics: state.censusDemographics,
        hasFinancialsAndSbaTerms: state.financialsVerified,
        hasExactMachineMix: state.machineMixVerified,
        waterAudit: state.waterAudit,
        leaseAndTaxConfirmed: state.leaseAndTaxConfirmed,
        booksVerification: state.levers.booksVerification,
      }),
    [
      state.syncedLocation,
      state.utilityRates,
      state.censusDemographics,
      state.financialsVerified,
      state.machineMixVerified,
      state.waterAudit,
      state.leaseAndTaxConfirmed,
      state.levers.booksVerification,
    ]
  );

  const fetchLiveLocationIntel = useCallback(
    async (params: {
      address?: string | null;
      state?: string | null;
      coordinates?: { lat: number; lng: number } | null;
      skipCensus?: boolean;
      forceRefresh?: boolean;
      utilityOnly?: boolean;
    }) => {
      const resolvedState =
        extractUsStateCode(params.state ?? '') ?? extractUsStateCode(params.address ?? '');
      const coords =
        params.coordinates &&
        Number.isFinite(params.coordinates.lat) &&
        Number.isFinite(params.coordinates.lng)
          ? params.coordinates
          : null;
      const shouldFetchCensus = !params.utilityOnly && !params.skipCensus;
      const forceRefresh = Boolean(params.forceRefresh);

      if (eiaAutoRetryTimerRef.current !== null) {
        window.clearTimeout(eiaAutoRetryTimerRef.current);
        eiaAutoRetryTimerRef.current = null;
      }
      const reqSeq = ++eiaRequestSeqRef.current;

      setIntelStatus((prev) => ({
        utilityLoading: Boolean(resolvedState),
        utilityAutoRetrying: false,
        utilityError: resolvedState
          ? null
          : 'Include a 2-letter U.S. state code (e.g., TX, CA) to pull live EIA commercial utility rates.',
        censusLoading: shouldFetchCensus ? Boolean(coords) : prev.censusLoading,
        censusError: !shouldFetchCensus
          ? prev.censusError
          : coords
            ? null
            : 'GPS coordinates unavailable — select a geocoded U.S. address to pull live Census ACS tract demographics.',
        lastRequestedState: resolvedState,
        lastRequestedCoords: shouldFetchCensus ? coords : prev.lastRequestedCoords,
      }));

      const tasks: Promise<void>[] = [];

      if (resolvedState) {
        tasks.push(
          (async () => {
            try {
              const refreshQuery = forceRefresh ? '&refresh=1' : '';
              const resp = await fetch(
                `/api/intel/utility-rates?state=${encodeURIComponent(resolvedState)}${refreshQuery}`
              );
              const payload = (await resp.json().catch(() => null)) as {
                ok?: boolean;
                data?: UtilityRatesResult;
                error?: string;
              } | null;
              if (reqSeq !== eiaRequestSeqRef.current) return;

              if (!resp.ok || !payload?.ok || !payload.data) {
                const errMsg =
                  payload?.error || `EIA utility rate lookup failed (HTTP ${resp.status}).`;
                setState((prev) => ({
                  ...prev,
                  utilityRates:
                    prev.utilityRates?.state === resolvedState ? prev.utilityRates : null,
                }));
                setIntelStatus((prev) => ({
                  ...prev,
                  utilityLoading: false,
                  utilityAutoRetrying: false,
                  utilityError: errMsg,
                }));
                return;
              }

              const nextRates = payload.data;
              setState((prev) => ({ ...prev, utilityRates: nextRates }));
              const shouldAutoRetry =
                !forceRefresh &&
                (nextRates.source === 'eia_published_baseline' ||
                  nextRates.source === 'eia_partial_live');

              setIntelStatus((prev) => ({
                ...prev,
                utilityLoading: false,
                utilityAutoRetrying: shouldAutoRetry,
                utilityError: null,
              }));

              // Self-healing: if live EIA momentarily timed out and returned benchmark/partial,
              // silently retry once in the background without removing the usable numbers.
              if (shouldAutoRetry && typeof window !== 'undefined') {
                eiaAutoRetryTimerRef.current = window.setTimeout(async () => {
                  eiaAutoRetryTimerRef.current = null;
                  if (reqSeq !== eiaRequestSeqRef.current) return;
                  try {
                    const retryResp = await fetch(
                      `/api/intel/utility-rates?state=${encodeURIComponent(resolvedState)}&refresh=1`
                    );
                    const retryPayload = (await retryResp.json().catch(() => null)) as {
                      ok?: boolean;
                      data?: UtilityRatesResult;
                    } | null;
                    if (reqSeq !== eiaRequestSeqRef.current) return;
                    if (retryResp.ok && retryPayload?.ok && retryPayload.data) {
                      const upgraded = retryPayload.data;
                      const rank = (s: UtilityRatesResult['source']) =>
                        s === 'eia_live'
                          ? 4
                          : s === 'eia_partial_live'
                            ? 3
                            : s === 'eia_cached_stale'
                              ? 2
                              : 1;
                      setState((prev) => {
                        if (prev.utilityRates?.source === 'user_bill_override') return prev;
                        if (prev.utilityRates && prev.utilityRates.state !== resolvedState) return prev;
                        if (prev.utilityRates && rank(upgraded.source) < rank(prev.utilityRates.source)) {
                          return prev;
                        }
                        return { ...prev, utilityRates: upgraded };
                      });
                    }
                  } catch {
                    // Keep benchmark rates silently on background retry network failure
                  } finally {
                    if (reqSeq === eiaRequestSeqRef.current) {
                      setIntelStatus((prev) => ({ ...prev, utilityAutoRetrying: false }));
                    }
                  }
                }, 4_500);
              }
            } catch (err) {
              if (reqSeq !== eiaRequestSeqRef.current) return;
              setState((prev) => ({
                ...prev,
                utilityRates:
                  prev.utilityRates?.state === resolvedState ? prev.utilityRates : null,
              }));
              setIntelStatus((prev) => ({
                ...prev,
                utilityLoading: false,
                utilityAutoRetrying: false,
                utilityError:
                  err instanceof Error
                    ? err.message
                    : 'Network error fetching live EIA commercial utility rates.',
              }));
            }
          })()
        );
      } else {
        setState((prev) => ({ ...prev, utilityRates: null }));
      }

      if (shouldFetchCensus && coords) {
        tasks.push(
          (async () => {
            try {
              const resp = await fetch(
                `/api/intel/demographics?lat=${encodeURIComponent(
                  String(coords.lat)
                )}&lng=${encodeURIComponent(String(coords.lng))}`
              );
              const payload = (await resp.json().catch(() => null)) as {
                ok?: boolean;
                data?: CensusDemographicsResult;
                error?: string;
              } | null;
              if (!resp.ok || !payload?.ok || !payload.data) {
                const errMsg =
                  payload?.error || `Census ACS tract lookup failed (HTTP ${resp.status}).`;
                setState((prev) => ({ ...prev, censusDemographics: null }));
                setIntelStatus((prev) => ({
                  ...prev,
                  censusLoading: false,
                  censusError: errMsg,
                }));
                return;
              }
              setState((prev) => ({ ...prev, censusDemographics: payload.data ?? null }));
              setIntelStatus((prev) => ({
                ...prev,
                censusLoading: false,
                censusError: null,
              }));
            } catch (err) {
              setState((prev) => ({ ...prev, censusDemographics: null }));
              setIntelStatus((prev) => ({
                ...prev,
                censusLoading: false,
                censusError:
                  err instanceof Error
                    ? err.message
                    : 'Network error fetching live U.S. Census tract demographics.',
              }));
            }
          })()
        );
      } else if (shouldFetchCensus) {
        setState((prev) => ({ ...prev, censusDemographics: null }));
      }

      await Promise.all(tasks);
    },
    []
  );

  const setCustomUtilityRates = useCallback(
    (params: {
      electricCentsPerKwh: number;
      gasDollarsPerMcf: number;
      state?: string | null;
    }) => {
      if (eiaAutoRetryTimerRef.current !== null) {
        window.clearTimeout(eiaAutoRetryTimerRef.current);
        eiaAutoRetryTimerRef.current = null;
      }
      eiaRequestSeqRef.current += 1;

      const safeElectric = Math.max(0, Math.min(200, Math.round(params.electricCentsPerKwh * 100) / 100));
      const safeGas = Math.max(0, Math.min(200, Math.round(params.gasDollarsPerMcf * 100) / 100));

      setState((prev) => {
        const resolvedState =
          extractUsStateCode(params.state ?? '') ??
          prev.utilityRates?.state ??
          extractUsStateCode(prev.syncedLocation?.address ?? '') ??
          'PA';
        return {
          ...prev,
          utilityRates: {
            state: resolvedState,
            electricCentsPerKwh: safeElectric,
            gasDollarsPerMcf: safeGas,
            period: 'Seller Utility Bill',
            source: 'user_bill_override',
            electricSource: 'user_bill_override',
            gasSource: 'user_bill_override',
            electricPeriod: 'Actual Bill',
            gasPeriod: 'Actual Bill',
            fetchedAt: new Date().toISOString(),
          },
        };
      });

      setIntelStatus((prev) => ({
        ...prev,
        utilityLoading: false,
        utilityAutoRetrying: false,
        utilityError: null,
      }));
    },
    []
  );

  const resetUtilityRatesToLive = useCallback(() => {
    const targetState =
      state.utilityRates?.state ??
      intelStatus.lastRequestedState ??
      extractUsStateCode(state.syncedLocation?.address ?? '');
    if (!targetState) return;
    void fetchLiveLocationIntel({
      state: targetState,
      forceRefresh: true,
      utilityOnly: true,
    });
  }, [
    fetchLiveLocationIntel,
    intelStatus.lastRequestedState,
    state.syncedLocation?.address,
    state.utilityRates?.state,
  ]);

  const setWaterAudit = useCallback((audit: WaterBillAuditResult | null) => {
    setState((prev) => ({
      ...prev,
      waterAudit: audit,
    }));
  }, []);

  const setLeaseAndTaxConfirmed = useCallback((confirmed: boolean) => {
    setState((prev) => ({
      ...prev,
      leaseAndTaxConfirmed: confirmed,
    }));
  }, []);

  const setFinancialsVerified = useCallback((verified: boolean) => {
    setState((prev) => ({
      ...prev,
      financialsVerified: verified,
    }));
  }, []);

  const setMachineMixVerified = useCallback((verified: boolean) => {
    setState((prev) => ({
      ...prev,
      machineMixVerified: verified,
    }));
  }, []);

  const syncCleanbiResult = useCallback(
    (
      gradeResult: FreeGradeResult,
      liveLookup?: CleanbiLiveLookupResponse | null,
      coordinates?: { lat: number; lng: number } | null,
      compareMeta?: {
        isCompetitor?: boolean;
        storeName?: string | null;
        googleRating?: number | null;
        googleReviewCount?: number | null;
      }
    ) => {
      const benchmarks = deriveRegionalBenchmarks(gradeResult);
      const resolvedCoords = liveLookup?.coordinates ?? coordinates ?? null;
      const competitors =
        liveLookup?.enrichmentMode === 'live_google_maps' && liveLookup.gradeResult
          ? liveLookup.gradeResult.competitorsWithin1_5Miles
          : gradeResult.competitorsWithin1_5Miles;

      const syncedLocation: SyncedCleanbiLocation = {
        address: gradeResult.normalizedAddress,
        grade: gradeResult.grade,
        score: gradeResult.score,
        renterDensityPercent: gradeResult.renterDensityPercent,
        medianHouseholdIncome: gradeResult.medianHouseholdIncome,
        competitorsWithin1_5Miles: competitors,
        estimatedPopulation1Mile: gradeResult.estimatedPopulation1Mile,
        marketSignal: gradeResult.marketSignal,
        regionalBenchmarkMonthlyGross: benchmarks.regionalBenchmarkMonthlyGross,
        regionalBenchmarkMonthlyRent: benchmarks.regionalBenchmarkMonthlyRent,
        regionalWaterCostPerKGal: benchmarks.regionalWaterCostPerKGal,
        coordinates: resolvedCoords,
        syncedAt: new Date().toISOString(),
      };

      const nextBand = gradeToCleanbiBand(gradeResult.grade);

      const inlineCensus = liveLookup?.censusDemographics ?? null;

      setState((prev) => ({
        ...prev,
        syncedLocation,
        censusDemographics: inlineCensus ?? prev.censusDemographics,
        simProInput: {
          ...prev.simProInput,
          propertyLabel: gradeResult.normalizedAddress,
          waterSewerCostPerKGal: benchmarks.regionalWaterCostPerKGal,
        },
        levers: {
          ...prev.levers,
          cleanbiBand: nextBand,
          cleanbiOverridden: false,
        },
      }));

      // Estimate initial Low/Mid/High valuation band from regional gross & CLEANBI grade
      const estAnnualGross = benchmarks.regionalBenchmarkMonthlyGross * 12;
      const estAnnualSde = Math.round(estAnnualGross * 0.34);
      const baseMult =
        gradeResult.score >= 85 ? 4.2 : gradeResult.score >= 70 ? 3.8 : gradeResult.score >= 55 ? 3.3 : 2.7;
      const estMid = Math.max(50_000, Math.round(estAnnualSde * baseMult));
      const estLow = Math.max(30_000, Math.round(estMid * 0.86));
      const estHigh = Math.round(estMid * 1.14);

      recordComparedStore({
        address: gradeResult.normalizedAddress,
        storeName: compareMeta?.storeName ?? null,
        isPrimarySubject: compareMeta?.isCompetitor ? false : true,
        coordinates: resolvedCoords,
        cleanbiScore: gradeResult.score,
        cleanbiGrade: gradeResult.grade,
        renterDensityPercent: inlineCensus?.renterOccupiedPct ?? gradeResult.renterDensityPercent,
        medianHouseholdIncome:
          inlineCensus?.medianHouseholdIncome ?? gradeResult.medianHouseholdIncome,
        competitorsWithin1_5Miles: competitors,
        googleRating: compareMeta?.googleRating ?? null,
        googleReviewCount: compareMeta?.googleReviewCount ?? null,
        valuationLow: estLow,
        valuationMid: estMid,
        valuationHigh: estHigh,
        gradeResultSnapshot: gradeResult,
        liveLookupSnapshot: liveLookup ?? null,
      });

      // Auto-pull live EIA commercial utility rates + U.S. Census ACS tract demographics (if not already embedded)
      void fetchLiveLocationIntel({
        address: gradeResult.normalizedAddress,
        coordinates: resolvedCoords,
        skipCensus: Boolean(inlineCensus),
      });
    },
    [fetchLiveLocationIntel, recordComparedStore]
  );

  const clearSyncedLocation = useCallback(() => {
    setState((prev) => ({
      ...prev,
      syncedLocation: null,
      utilityRates: null,
      censusDemographics: null,
      simProInput: {
        ...prev.simProInput,
        propertyLabel: DEFAULT_DEAL_SIMULATOR_PRO_INPUT.propertyLabel,
      },
    }));
    if (eiaAutoRetryTimerRef.current !== null) {
      window.clearTimeout(eiaAutoRetryTimerRef.current);
      eiaAutoRetryTimerRef.current = null;
    }
    eiaRequestSeqRef.current += 1;
    setIntelStatus({
      utilityLoading: false,
      utilityAutoRetrying: false,
      utilityError: null,
      censusLoading: false,
      censusError: null,
      lastRequestedState: null,
      lastRequestedCoords: null,
    });
  }, []);

  const updateSimProInput = useCallback((patch: Partial<DealSimulatorProInput>) => {
    setState((prev) => {
      const nextSim: DealSimulatorProInput = { ...prev.simProInput, ...patch };
      if (typeof nextSim.askingPrice === 'number') {
        nextSim.askingPrice = Math.min(MAX_ASKING_PRICE, Math.max(0, nextSim.askingPrice));
      }
      if (typeof nextSim.monthlyGrossRevenue === 'number') {
        nextSim.monthlyGrossRevenue = Math.min(
          MAX_MONTHLY_GROSS_REVENUE,
          Math.max(0, nextSim.monthlyGrossRevenue)
        );
      }
      if (typeof nextSim.managerSalaryAnnual === 'number') {
        nextSim.managerSalaryAnnual = Math.min(
          MAX_MANAGER_SALARY,
          Math.max(0, Math.round(nextSim.managerSalaryAnnual))
        );
      }
      let nextChips = prev.levers.valueAddChips;
      // Keep Dexter Retool chip synchronized when retoolEnabled checkbox is toggled directly
      if (typeof patch.retoolEnabled === 'boolean') {
        const hasChip = nextChips.includes('dexter_retool');
        if (patch.retoolEnabled && !hasChip) {
          nextChips = [...nextChips, 'dexter_retool'];
        } else if (!patch.retoolEnabled && hasChip) {
          nextChips = nextChips.filter((c) => c !== 'dexter_retool');
        }
      }
      const touchedFinancials =
        'monthlyGrossRevenue' in patch ||
        'monthlyRent' in patch ||
        'askingPrice' in patch ||
        'sbaRatePercent' in patch ||
        'sbaTermYears' in patch ||
        'downPaymentPercent' in patch;

      return {
        ...prev,
        simProInput: nextSim,
        levers: { ...prev.levers, valueAddChips: nextChips },
        financialsVerified: prev.financialsVerified || touchedFinancials,
      };
    });
  }, []);

  const updateLevers = useCallback((patch: Partial<DealLeversState>) => {
    setState((prev) => {
      const nextEquipmentInput =
        patch.equipmentAge && patch.equipmentAge !== prev.levers.equipmentAge
          ? {
              ...prev.equipmentInput,
              averageAgeYears: equipmentBandToDefaultAge(patch.equipmentAge),
            }
          : prev.equipmentInput;
      return {
        ...prev,
        levers: { ...prev.levers, ...patch },
        equipmentInput: nextEquipmentInput,
      };
    });
  }, []);

  const setViewPerspective = useCallback((mode: DealViewPerspective) => {
    setState((prev) => ({
      ...prev,
      viewPerspective: mode,
    }));
  }, []);

  const updateEquipmentInput = useCallback((patch: Partial<EquipmentValuationInput>) => {
    setState((prev) => {
      const nextEquipment: EquipmentValuationInput = {
        ...prev.equipmentInput,
        ...patch,
      };
      if (typeof patch.averageAgeYears === 'number' && Number.isFinite(patch.averageAgeYears)) {
        nextEquipment.averageAgeYears = Math.min(25, Math.max(0, Math.round(patch.averageAgeYears)));
      }
      if (
        typeof patch.infrastructureBuildoutValue === 'number' &&
        Number.isFinite(patch.infrastructureBuildoutValue)
      ) {
        nextEquipment.infrastructureBuildoutValue = Math.min(
          1_000_000,
          Math.max(0, Math.round(patch.infrastructureBuildoutValue))
        );
      }

      const nextAgeBand =
        typeof patch.averageAgeYears === 'number'
          ? ageYearsToEquipmentBand(nextEquipment.averageAgeYears)
          : prev.levers.equipmentAge;

      return {
        ...prev,
        equipmentInput: nextEquipment,
        machineMixVerified: true,
        levers:
          nextAgeBand !== prev.levers.equipmentAge
            ? { ...prev.levers, equipmentAge: nextAgeBand }
            : prev.levers,
      };
    });
  }, []);

  const updateEquipmentTier = useCallback(
    (tierId: EquipmentCapacityTierId, patch: Partial<EquipmentCapacityTierRow>) => {
      setState((prev) => {
        const nextTiers = prev.equipmentInput.tiers.map((tier) => {
          if (tier.id !== tierId) return tier;
          return {
            ...tier,
            ...patch,
            washerCount: Math.min(
              120,
              Math.max(0, Math.round(patch.washerCount ?? tier.washerCount))
            ),
            dryerCount: Math.min(
              150,
              Math.max(0, Math.round(patch.dryerCount ?? tier.dryerCount))
            ),
            washerUnitCost: Math.min(
              75_000,
              Math.max(0, Math.round(patch.washerUnitCost ?? tier.washerUnitCost))
            ),
            dryerUnitCost: Math.min(
              40_000,
              Math.max(0, Math.round(patch.dryerUnitCost ?? tier.dryerUnitCost))
            ),
          };
        });

        const totalWashers = nextTiers.reduce((acc, row) => acc + row.washerCount, 0);
        return {
          ...prev,
          equipmentInput: {
            ...prev.equipmentInput,
            tiers: nextTiers,
          },
          machineMixVerified: true,
          simProInput:
            totalWashers > 0
              ? { ...prev.simProInput, washerCount: totalWashers }
              : prev.simProInput,
        };
      });
    },
    []
  );

  const setWorkingCapitalReserve = useCallback((amount: number) => {
    const safe = Number.isFinite(amount) ? amount : DEFAULT_WORKING_CAPITAL_DOLLARS;
    const clamped = Math.min(
      MAX_WORKING_CAPITAL_DOLLARS,
      Math.max(MIN_WORKING_CAPITAL_DOLLARS, Math.round(safe))
    );
    setState((prev) => ({
      ...prev,
      workingCapitalReserve: clamped,
    }));
  }, []);

  const setValuationMode = useCallback((mode: ValuationBasisMode) => {
    setState((prev) => ({
      ...prev,
      levers: {
        ...prev.levers,
        valuationMode: mode,
        valuationModeManualOverride: true,
      },
    }));
  }, []);

  const clearValuationModeOverride = useCallback(() => {
    setState((prev) => ({
      ...prev,
      levers: {
        ...prev.levers,
        valuationModeManualOverride: false,
      },
    }));
  }, []);

  const toggleValueAddChip = useCallback((chipId: ValueAddChipId) => {
    setState((prev) => {
      const exists = prev.levers.valueAddChips.includes(chipId);
      const nextChips = exists
        ? prev.levers.valueAddChips.filter((c) => c !== chipId)
        : [...prev.levers.valueAddChips, chipId];

      const nextSim = { ...prev.simProInput };
      if (chipId === 'dexter_retool') {
        nextSim.retoolEnabled = !exists;
      }
      if (chipId === 'wdf' && !exists && nextSim.wdfMonthlyRevenue < 2_800) {
        nextSim.wdfMonthlyRevenue = 3_500;
      }
      if (chipId === 'vend_price_lift' && !exists && nextSim.vendLiftDollars <= 0) {
        nextSim.vendLiftDollars = 0.5;
      }

      return {
        ...prev,
        simProInput: nextSim,
        levers: {
          ...prev.levers,
          valueAddChips: nextChips,
        },
      };
    });
  }, []);

  const applyRecommendedPrice = useCallback(
    (target: 'recommended_ask' | 'max_sba' | 'target_negotiation') => {
      const nextPrice =
        target === 'recommended_ask'
          ? pricing.recommendedAskingPrice
          : target === 'max_sba'
            ? pricing.maxSbaBankableOffer
            : pricing.targetNegotiationPrice;
      if (nextPrice > 0) {
        const rounded = Math.min(
          MAX_ASKING_PRICE,
          Math.max(25_000, Math.round(nextPrice / 1_000) * 1_000)
        );
        setState((prev) => ({
          ...prev,
          simProInput: {
            ...prev.simProInput,
            askingPrice: rounded,
          },
        }));
      }
    },
    [pricing.recommendedAskingPrice, pricing.maxSbaBankableOffer, pricing.targetNegotiationPrice]
  );

  const hydrateFromUrlSearch = useCallback((search: string) => {
    if (!search || search.length <= 1) return;
    const params = new URLSearchParams(search);
    const priceRaw = params.get('ask') ?? params.get('price');
    const grossRaw = params.get('rev') ?? params.get('gross');
    const labelRaw = params.get('address') ?? params.get('label');
    const capexRaw = params.get('capex') ?? params.get('ddDeduction');

    const price = priceRaw !== null ? Number(priceRaw) : NaN;
    const annualGross = grossRaw !== null ? Number(grossRaw) : NaN;
    const rent = params.get('rent') !== null ? Number(params.get('rent')) : NaN;
    const down = params.get('down') !== null ? Number(params.get('down')) : NaN;
    const rate = params.get('rate') !== null ? Number(params.get('rate')) : NaN;
    const mgr = params.get('mgr') !== null ? Number(params.get('mgr')) : NaN;
    const capex = capexRaw !== null ? Number(capexRaw) : NaN;
    const mode = params.get('mode');

    const patch: Partial<DealSimulatorProInput> = {};
    if (Number.isFinite(price) && price >= 25_000) {
      patch.askingPrice = Math.min(MAX_ASKING_PRICE, Math.round(price));
    }
    if (Number.isFinite(annualGross) && annualGross >= 24_000) {
      patch.monthlyGrossRevenue = Math.min(
        MAX_MONTHLY_GROSS_REVENUE,
        Math.round(annualGross / 12)
      );
    }
    if (Number.isFinite(rent) && rent >= 500) patch.monthlyRent = Math.round(rent);
    if (Number.isFinite(down) && down >= 5 && down <= 100) patch.downPaymentPercent = down;
    if (Number.isFinite(rate) && rate >= 3 && rate <= 18) patch.sbaRatePercent = rate;
    if (Number.isFinite(mgr) && mgr >= 0 && mgr <= MAX_MANAGER_SALARY) {
      patch.managerSalaryAnnual = Math.round(mgr);
    }
    if (labelRaw && labelRaw.trim()) {
      patch.propertyLabel = labelRaw.replace(/[<>]/g, '').trim().slice(0, 140);
    }

    const nextWorkingCapital =
      Number.isFinite(capex) && capex > 0
        ? Math.min(
            MAX_WORKING_CAPITAL_DOLLARS,
            Math.max(MIN_WORKING_CAPITAL_DOLLARS, Math.round(capex * 0.45))
          )
        : null;

    if (
      Object.keys(patch).length > 0 ||
      mode === 'sde' ||
      mode === 'ebitda' ||
      nextWorkingCapital !== null
    ) {
      setState((prev) => ({
        ...prev,
        simProInput: { ...prev.simProInput, ...patch },
        workingCapitalReserve:
          nextWorkingCapital !== null ? nextWorkingCapital : prev.workingCapitalReserve,
        levers:
          mode === 'sde' || mode === 'ebitda'
            ? {
                ...prev.levers,
                valuationMode: mode,
                valuationModeManualOverride: true,
              }
            : prev.levers,
      }));
    }
  }, []);

  const resetActiveDeal = useCallback((keepSyncedLocation = true) => {
    setState((prev) => {
      const defaults = createFortSmithDefaultState();
      if (!keepSyncedLocation) {
        return defaults;
      }
      const keptLocation = prev.syncedLocation ?? defaults.syncedLocation;
      return {
        ...defaults,
        syncedLocation: keptLocation,
        simProInput: {
          ...defaults.simProInput,
          propertyLabel: keptLocation?.address || defaults.simProInput.propertyLabel,
          waterSewerCostPerKGal:
            keptLocation?.regionalWaterCostPerKGal || defaults.simProInput.waterSewerCostPerKGal,
        },
        levers: {
          ...defaults.levers,
          cleanbiBand: keptLocation ? gradeToCleanbiBand(keptLocation.grade) : defaults.levers.cleanbiBand,
          cleanbiOverridden: false,
          valueAddChips: [...defaults.levers.valueAddChips],
        },
        utilityRates: prev.utilityRates ?? defaults.utilityRates,
        censusDemographics: prev.censusDemographics ?? defaults.censusDemographics,
      };
    });
  }, []);

  const value = useMemo<ActiveDealContextValue>(
    () => ({
      syncedLocation: state.syncedLocation,
      simProInput: state.simProInput,
      levers: state.levers,
      viewPerspective: state.viewPerspective,
      equipmentInput: state.equipmentInput,
      workingCapitalReserve: state.workingCapitalReserve,
      utilityRates: state.utilityRates,
      censusDemographics: state.censusDemographics,
      waterAudit: state.waterAudit,
      financialsVerified: state.financialsVerified,
      machineMixVerified: state.machineMixVerified,
      leaseAndTaxConfirmed: state.leaseAndTaxConfirmed,
      intelStatus,
      confidenceBreakdown,
      pricing,
      simProOutput,
      portfolioLocations,
      portfolioEquipment,
      syncPortfolio,
      syncCleanbiResult,
      fetchLiveLocationIntel,
      setCustomUtilityRates,
      resetUtilityRatesToLive,
      setWaterAudit,
      setLeaseAndTaxConfirmed,
      setFinancialsVerified,
      setMachineMixVerified,
      clearSyncedLocation,
      updateSimProInput,
      updateLevers,
      setViewPerspective,
      updateEquipmentInput,
      updateEquipmentTier,
      setWorkingCapitalReserve,
      setValuationMode,
      clearValuationModeOverride,
      toggleValueAddChip,
      applyRecommendedPrice,
      hydrateFromUrlSearch,
      resetActiveDeal,
      comparedStores,
      primarySubjectStore,
      comparisonDrawerOpen,
      setComparisonDrawerOpen,
      recordComparedStore,
      removeComparedStore,
      clearComparedStores,
    }),
    [
      state.syncedLocation,
      state.simProInput,
      state.levers,
      state.viewPerspective,
      state.equipmentInput,
      state.workingCapitalReserve,
      state.utilityRates,
      state.censusDemographics,
      state.waterAudit,
      state.financialsVerified,
      state.machineMixVerified,
      state.leaseAndTaxConfirmed,
      intelStatus,
      confidenceBreakdown,
      pricing,
      simProOutput,
      portfolioLocations,
      portfolioEquipment,
      syncPortfolio,
      syncCleanbiResult,
      fetchLiveLocationIntel,
      setCustomUtilityRates,
      resetUtilityRatesToLive,
      setWaterAudit,
      setLeaseAndTaxConfirmed,
      setFinancialsVerified,
      setMachineMixVerified,
      clearSyncedLocation,
      updateSimProInput,
      updateLevers,
      setViewPerspective,
      updateEquipmentInput,
      updateEquipmentTier,
      setWorkingCapitalReserve,
      setValuationMode,
      clearValuationModeOverride,
      toggleValueAddChip,
      applyRecommendedPrice,
      hydrateFromUrlSearch,
      resetActiveDeal,
      comparedStores,
      primarySubjectStore,
      comparisonDrawerOpen,
      recordComparedStore,
      removeComparedStore,
      clearComparedStores,
    ]
  );

  return <ActiveDealContext.Provider value={value}>{children}</ActiveDealContext.Provider>;
}

export function useActiveDeal(): ActiveDealContextValue {
  const ctx = useContext(ActiveDealContext);
  if (!ctx) {
    throw new Error('useActiveDeal must be used within an ActiveDealProvider');
  }
  return ctx;
}
