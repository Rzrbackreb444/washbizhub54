import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  Droplets,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  FileText,
  Link2,
  Loader2,
  Mail,
  PhoneCall,
  Receipt,
  RotateCcw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Table2,
  TrendingUp,
} from 'lucide-react';
import {
  createBlankBovInputForAddress,
  DEFAULT_BOV_VALUATION_INPUT,
  deriveOwnerInvolvementFromHours,
  equipmentAgeBandToYears,
  evaluateBovValuation,
  pctOfBase,
  formatMissingCoreInputsPrompt,
  isKnownExampleAddress,
  normalizeBovAddressKey,
  resolveBovUnderwritingMode,
  sanitizeBovValuationInput,
  type BovDealStructure,
  type BovEquipmentAgeBand,
  type BovHudUpsideLever,
  type BovOptionalAuditInputs,
  type BovRevenueVerification,
  type BovSdeDebtBasis,
  type BovSdeRentBasis,
  type BovUnderwritingMode,
  type BovValuationInput,
} from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';
import { getStateMarketCalibration } from '../../shared/data/usMarketCalibration';
import { downloadBovDossierPdf } from '../lib/bovPdfExport';
import { downloadBovCsvLazy, downloadBovExcelWorkbookLazy } from '../lib/bovExportsLazy';
import {
  clearBovEnrichmentSession,
  saveBovEnrichmentSession,
} from '../lib/bovBrokerSnapshot';
import { readDealPacketSession, saveDealPacketSession } from '../lib/dealPacketSession';
import { isBovEnrichmentPending } from '../lib/bovEnrichmentGate';
import WasherLoader from './WasherLoader';
import { clearFunnelHandoffSession } from '../lib/funnel-handoff';
import {
  buildGseCrmIntakeUrl,
  buildGseCrmParamsFromBov,
  buildGseCrmSummaryText,
  copyTextToClipboard,
} from '../lib/gseCrmHandoff';
import { createSharedBovSnapshot } from '../lib/sharedBovSnapshot';
import {
  trackValuationRunOnServer,
  unlockValuationRunsWithEmail,
  type ValuationAccessStatus,
} from '../lib/valuationAccessClient';
import { useActiveDeal } from '../context/ActiveDealContext';
import { trackAnalyticsEvent } from '../lib/firebase';
import PlacesAddressInput from './PlacesAddressInput';
import ConfidentialBovModal from './ConfidentialBovModal';
import SendBovEmailModal from './SendBovEmailModal';
import DealPacketDropzone from './DealPacketDropzone';
import BovPlainEnglishVerdict from './BovPlainEnglishVerdict';
import BovVisualCharts from './BovVisualCharts';
import ValuePorthole, { ValuePortholeLegend } from './ValuePorthole';
import BizBuySellBenchmarksCard from './BizBuySellBenchmarksCard';
import BovClosedCompsCard from './BovClosedCompsCard';
import ListingForensicPasteBar from './ListingForensicPasteBar';
import BovConsultantCommandPanel from './BovConsultantCommandPanel';
import BovOptionalAuditPanel from './BovOptionalAuditPanel';
import BovExplainableConfidenceCard from './BovExplainableConfidenceCard';
import BovBlindTeaserModal from './BovBlindTeaserModal';
import BovLenderDossierPanel from './BovLenderDossierPanel';
import BovSavedScenariosBar, {
  type CalculatorPerspectiveView,
} from './BovSavedScenariosBar';
import { EditableNumericInput } from './EditableNumericInput';
import { evaluateConsultantDossier } from '../engines/consultant-dossier-engine';
import type { ListingForensicAudit } from '../engines/listing-forensic-parser';

export const BOV_HANDOFF_STORAGE_KEY = 'wbh_bov_handoff_v1';

export function saveBovHandoffSession(patch: Partial<BovValuationInput>): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(BOV_HANDOFF_STORAGE_KEY, JSON.stringify(patch));
  } catch {
    // Non-blocking session storage write
  }
}

export function readBovHandoffSession(): Partial<BovValuationInput> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(BOV_HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      window.sessionStorage.removeItem(BOV_HANDOFF_STORAGE_KEY);
      return null;
    }
    return sanitizeBovValuationInput(parsed);
  } catch {
    try {
      window.sessionStorage.removeItem(BOV_HANDOFF_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup error
    }
    return null;
  }
}

interface BovScenarioPreset {
  id: string;
  label: string;
  sub: string;
  patch: Partial<BovValuationInput>;
}

const FORT_SMITH_SHOWCASE_INPUT: BovValuationInput = {
  ...DEFAULT_BOV_VALUATION_INPUT,
  isExample: true,
  exampleLabel: 'Example: Mid-South Stabilized (Fort Smith, AR)',
  financialsConfirmed: true,
  leaseTermConfirmed: true,
  sdeRentBasis: 'after_rent',
  locationQuery: '3113 Phoenix Ave, Fort Smith, AR 72903',
  dealStructure: 'business_only',
  annualGrossRevenue: 354_000,
  sellerReportedSde: 136_000,
  annualRent: 57_600,
  marketRentAnnual: 57_600,
  annualUtilities: 69_000,
  attendantPayrollAnnual: 28_800,
  ownerWeeklyHours: 8,
  leaseTermBand: '10_15',
  equipmentAgeBand: '5_9',
  highSpeed200GMixPct: 55,
  ownerInvolvement: 'semi_absentee',
  revenueVerification: 'utility_card_verified',
  totalMachines: 52,
};

const BOV_PRESETS: readonly BovScenarioPreset[] = [
  {
    id: 'fort_smith_showcase',
    label: 'Example: Mid-South (AR)',
    sub: '$354k gross · Verified',
    patch: FORT_SMITH_SHOWCASE_INPUT,
  },
  {
    id: 'modern_card',
    label: 'Example: Dallas Card Store',
    sub: '$460k gross · 12-yr lease',
    patch: {
      isExample: true,
      exampleLabel: 'Example: Dallas Modernized Card Store',
      financialsConfirmed: true,
      leaseTermConfirmed: true,
      sdeRentBasis: 'after_rent',
      locationQuery: '2100 Ross Ave, Dallas, TX 75201',
      dealStructure: 'business_only',
      annualGrossRevenue: 460_000,
      sellerReportedSde: 172_000,
      annualRent: 78_000,
      marketRentAnnual: 78_000,
      annualUtilities: 84_000,
      attendantPayrollAnnual: 46_000,
      ownerWeeklyHours: 4,
      leaseTermBand: '10_15',
      equipmentAgeBand: '0_4',
      highSpeed200GMixPct: 70,
      ownerInvolvement: 'true_absentee',
      revenueVerification: 'utility_card_verified',
      totalMachines: 58,
    },
  },
  {
    id: 'lease_trap_turnaround',
    label: 'Example: Short-Lease Cash',
    sub: '$310k gross · 6-yr lease',
    patch: {
      isExample: true,
      exampleLabel: 'Example: Short-Lease Cash Store (Chicago)',
      financialsConfirmed: true,
      leaseTermConfirmed: true,
      sdeRentBasis: 'after_rent',
      locationQuery: '233 S Wacker Dr, Chicago, IL 60606',
      dealStructure: 'business_only',
      annualGrossRevenue: 310_000,
      sellerReportedSde: 112_000,
      annualRent: 84_000,
      marketRentAnnual: 84_000,
      annualUtilities: 96_000,
      attendantPayrollAnnual: 18_000,
      ownerWeeklyHours: 28,
      leaseTermBand: 'under_7',
      equipmentAgeBand: '15_plus',
      highSpeed200GMixPct: 12,
      ownerInvolvement: 'owner_operator',
      revenueVerification: 'unverified_cash',
      totalMachines: 44,
    },
  },
  {
    id: 'store_plus_re',
    label: 'Example: Store + Building',
    sub: '$520k gross · Owned Bldg',
    patch: {
      isExample: true,
      exampleLabel: 'Example: Store + Owned Building (Austin)',
      financialsConfirmed: true,
      leaseTermConfirmed: true,
      sdeRentBasis: 'before_rent',
      locationQuery: '4210 S Congress Ave, Austin, TX 78745',
      dealStructure: 'business_and_real_estate',
      realEstateNoiAnnual: 86_000,
      marketRentAnnual: 86_000,
      realEstateCapRatePct: 7.25,
      annualGrossRevenue: 520_000,
      sellerReportedSde: 215_000,
      annualRent: 0,
      annualUtilities: 98_000,
      attendantPayrollAnnual: 58_000,
      ownerWeeklyHours: 8,
      leaseTermBand: '15_plus',
      equipmentAgeBand: '5_9',
      highSpeed200GMixPct: 55,
      ownerInvolvement: 'semi_absentee',
      revenueVerification: 'utility_card_verified',
      totalMachines: 64,
    },
  },
];

const EQUIPMENT_AGE_OPTIONS: readonly { value: BovEquipmentAgeBand; label: string }[] = [
  { value: '0_4', label: '0–4 yrs' },
  { value: '5_9', label: '5–9 yrs' },
  { value: '10_14', label: '10–14 yrs' },
  { value: '15_plus', label: '15+ yrs' },
];

const VERIFICATION_OPTIONS: readonly {
  value: BovRevenueVerification;
  label: string;
  hint: string;
}[] = [
  { value: 'utility_card_verified', label: 'Utility + Card Verified', hint: 'Tightest spread' },
  { value: 'hybrid_partial', label: 'Partial / Hybrid', hint: 'Standard audit' },
  { value: 'unverified_cash', label: 'Unverified Cash', hint: '±20% haircut' },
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
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${Math.round(abs / 1_000)}k`;
  }
  return fmtUsd(value);
}

export interface BovValuationCalculatorViewProps {
  onLoadIntoDealSimulator: () => void;
  onNavigate?: (path: string) => void;
}

export default function BovValuationCalculatorView({
  onLoadIntoDealSimulator,
  onNavigate,
}: BovValuationCalculatorViewProps) {
  const {
    updateSimProInput,
    updateLevers,
    updateEquipmentInput,
    levers,
    syncCanonicalBovMarket,
    syncCanonicalBovDeal,
    clearCanonicalBovDeal,
  } = useActiveDeal();

  const [input, setInput] = useState<BovValuationInput>(() => {
    const handoff = readBovHandoffSession();
    if (!handoff) {
      return { ...FORT_SMITH_SHOWCASE_INPUT };
    }
    return sanitizeBovValuationInput(handoff, FORT_SMITH_SHOWCASE_INPUT);
  });

  const [enrichment, setEnrichment] = useState<BovEnrichmentResponse | null>(null);
  const [enrichmentLoading, setEnrichmentLoading] = useState(false);
  // Normalized address key of the last COMPLETED enrichment attempt (success
  // or failure). Drives the settle gate: until an attempt for the current
  // address completes, benchmark-only figures are provisional and stay hidden.
  const [enrichmentSettledKey, setEnrichmentSettledKey] = useState('');
  const [dealPacket, setDealPacket] = useState<ParsedDealPacket | null>(() =>
    readDealPacketSession()
  );
  const [workspaceMode, setWorkspaceMode] = useState<'simple' | 'deep'>(() =>
    readDealPacketSession() ? 'deep' : 'simple'
  );
  const [examplesOpen, setExamplesOpen] = useState(false);
  const examplesMenuRef = useRef<HTMLDivElement | null>(null);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const moreActionsMenuRef = useRef<HTMLDivElement | null>(null);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [advancedLeversOpen, setAdvancedLeversOpen] = useState(false);
  const [activeAnalysisTab, setActiveAnalysisTab] = useState<
    'consultant' | 'brief' | 'charts' | 'math'
  >('brief');
  const [activePerspective, setActivePerspective] =
    useState<CalculatorPerspectiveView>('seller');
  const [askingPriceUsd, setAskingPriceUsd] = useState<number | null>(null);
  const [listingForensicAudit, setListingForensicAudit] = useState<ListingForensicAudit | null>(
    null
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(() => {
    const handoff = readBovHandoffSession();
    if (handoff && handoff.isExample === false) return null;
    return 'fort_smith_showcase';
  });

  useEffect(() => {
    if (!examplesOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (examplesMenuRef.current && !examplesMenuRef.current.contains(event.target as Node)) {
        setExamplesOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setExamplesOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [examplesOpen]);

  useEffect(() => {
    if (!moreActionsOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (
        moreActionsMenuRef.current &&
        !moreActionsMenuRef.current.contains(event.target as Node)
      ) {
        setMoreActionsOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMoreActionsOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreActionsOpen]);

  function openDeepDueDiligence(tab?: 'consultant' | 'brief' | 'charts' | 'math') {
    setWorkspaceMode('deep');
    if (tab) setActiveAnalysisTab(tab);
  }
  const [bovModalOpen, setBovModalOpen] = useState(false);
  const [sendBovModalOpen, setSendBovModalOpen] = useState(false);
  const [pdfDownloadedName, setPdfDownloadedName] = useState<string | null>(null);
  const [lastExportMessage, setLastExportMessage] = useState<string | null>(null);
  const [accessStatus, setAccessStatus] = useState<ValuationAccessStatus | null>(null);
  const [unlockEmailInput, setUnlockEmailInput] = useState('');
  const [unlockSubmitting, setUnlockSubmitting] = useState(false);
  const [unlockFeedback, setUnlockFeedback] = useState<string | null>(null);
  const lastTrackedRunSigRef = useRef<string>('');
  const [sharingLink, setSharingLink] = useState(false);
  const [sharedLinkInfo, setSharedLinkInfo] = useState<{
    relativePath: string;
    absoluteUrl: string;
  } | null>(null);
  const [shareErrorMessage, setShareErrorMessage] = useState<string | null>(null);
  const [copiedCrmSummary, setCopiedCrmSummary] = useState(false);
  const [auditTrailOpen, setAuditTrailOpen] = useState(false);
  const [copiedAuditJson, setCopiedAuditJson] = useState(false);
  // Upside levers start UNCHECKED by default so assumed lifts never inflate real store runs
  const [selectedUpsideIds, setSelectedUpsideIds] = useState<BovHudUpsideLever['id'][]>([]);

  const lastEnrichedAddressRef = useRef<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const latestInputRef = useRef<BovValuationInput>(input);
  latestInputRef.current = input;
  // Track whether the user explicitly edited the cap rate so state lookup never overwrites custom entries.
  const [capRateManuallyEdited, setCapRateManuallyEdited] = useState(false);

  // Silent server-side 10-API triangulation pipeline (Maps Places/Distance, Aerial 3D/Street,
  // Census ACS, HUD SAFMR, Walk Score, NREL/EIA Utility, Google Solar Footprint, Perplexity, Gemini)
  const runSilentEnrichment = useCallback(async (rawAddress: string) => {
    const trimmed = rawAddress.trim();
    if (trimmed.length < 4) return;
    if (trimmed.toLowerCase() === lastEnrichedAddressRef.current.toLowerCase()) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const current = latestInputRef.current;
    setEnrichmentLoading(true);
    try {
      const bodyPayload: Record<string, unknown> = { address: trimmed };
      if (current.annualGrossRevenue > 0 && current.sellerReportedSde > 0) {
        bodyPayload.sellerContext = {
          annualGrossRevenue: current.annualGrossRevenue,
          sellerReportedSde: current.sellerReportedSde,
          annualRent: current.annualRent,
          annualUtilities: current.annualUtilities,
          leaseTermBand: current.leaseTermBand,
          dealStructure: current.dealStructure,
        };
      }
      const res = await fetch('/api/bov/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as BovEnrichmentResponse;
      if (controller.signal.aborted) return;
      lastEnrichedAddressRef.current = trimmed;
      setEnrichment(data);
      saveBovEnrichmentSession(data);
    } catch {
      // Graceful silent fallback: deterministic BOV model remains 100% live
    } finally {
      if (!controller.signal.aborted) {
        setEnrichmentLoading(false);
        // The attempt for this address is complete either way: on success the
        // matched enrichment takes over; on failure the result settles on the
        // labelled benchmark fallback instead of gating forever.
        setEnrichmentSettledKey(normalizeBovAddressKey(trimmed));
      }
    }
  }, []);

  // Debounced auto-enrichment whenever the store address changes
  useEffect(() => {
    const addr = input.locationQuery.trim();
    if (addr.length < 4) {
      abortRef.current?.abort();
      setEnrichmentLoading(false);
      setEnrichment(null);
      setEnrichmentSettledKey('');
      clearBovEnrichmentSession();
      lastEnrichedAddressRef.current = '';
      return;
    }
    const timer = window.setTimeout(() => {
      void runSilentEnrichment(addr);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [input.locationQuery, runSilentEnrichment]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const matchedEnrichment = useMemo(() => {
    // V9 Fix 4: Never pass stale or in-flight enrichment into evaluation while lookup is loading
    if (enrichmentLoading || !enrichment) return null;
    const inputKey = normalizeBovAddressKey(input.locationQuery);
    if (!inputKey) return null;
    const enrichFormattedKey = normalizeBovAddressKey(enrichment.formattedAddress || '');
    const enrichInputKey = normalizeBovAddressKey(enrichment.inputAddress || '');
    // Never attach Fort Smith / Dallas example enrichment onto a different real store
    if (
      !input.isExample &&
      (isKnownExampleAddress(enrichFormattedKey) || isKnownExampleAddress(enrichInputKey)) &&
      !isKnownExampleAddress(inputKey)
    ) {
      return null;
    }
    // Never attach enrichment from a previous address onto a newly typed/different address
    const matchesInput = enrichInputKey && (enrichInputKey === inputKey || enrichInputKey.startsWith(inputKey) || inputKey.startsWith(enrichInputKey));
    const matchesFormatted =
      enrichFormattedKey &&
      (enrichFormattedKey === inputKey || enrichFormattedKey.startsWith(inputKey) || inputKey.startsWith(enrichFormattedKey));
    if (!matchesInput && !matchesFormatted) {
      return null;
    }
    return enrichment;
  }, [enrichment, enrichmentLoading, input.locationQuery, input.isExample]);

  const result = useMemo(
    () => evaluateBovValuation(input, matchedEnrichment),
    [input, matchedEnrichment]
  );

  // SETTLE GATE (interim-figure flicker fix): while the live enrichment lookup
  // for the current address is still in flight, `result` is computed from
  // benchmark-only data and its valuation figures are PROVISIONAL (Test B reads
  // $217,000 / 4.35x pre-settle vs the canonical $220,000 / 4.40x settled).
  // Provisional figures are never rendered as results, never synced to the
  // canonical deal context, and never logged as a settled valuation run.
  const enrichmentPending = isBovEnrichmentPending({
    locationQuery: input.locationQuery,
    hasMatchedEnrichment: matchedEnrichment !== null,
    settledAddressKey: enrichmentSettledKey,
  });
  const figuresSettled = !enrichmentPending;

  // Confidence penalties currently docking the canonical score (margin proof /
  // rent cushion). Surfaced next to the headline badge so a reduced confidence
  // is always attributed in plain English, never an unexplained contradiction.
  const confidenceCutItems = result.explainableConfidence.whatWouldMakeThisStronger.filter(
    (item) => item.id === 'margin_proof_restore' || item.id === 'rent_cushion_audit'
  );

  // Publish canonical deal & market snapshot to ActiveDealContext so Homepage, CLEANBI, Deal Simulator, and PDFs never diverge.
  // When the address is wiped (editing any field of a seeded example zeroes the form to a
  // blank store), the canonical deal must be CLEARED — otherwise every context-fed surface
  // (analyzer, MetricInspector, homepage workbench, dossier) keeps displaying the previous
  // example's metrics ($384,000/yr Dallas) next to the user's zeroed inputs.
  useEffect(() => {
    if (!input.locationQuery.trim()) {
      clearCanonicalBovDeal();
      return;
    }
    // Never publish provisional (pre-settle) figures to the canonical context:
    // every context-fed surface (analyzer, funding, homepage) would flash the
    // interim numbers and then contradict them once enrichment lands.
    if (enrichmentPending) return;
    syncCanonicalBovMarket(matchedEnrichment, result.canonicalMarket);
    syncCanonicalBovDeal(input, result, matchedEnrichment);
  }, [
    input,
    result,
    matchedEnrichment,
    syncCanonicalBovMarket,
    syncCanonicalBovDeal,
    clearCanonicalBovDeal,
    enrichmentPending,
  ]);

  // Pillar 7: Debounced server IP quota, automatic grace run & lead signal logging (real runs only, never examples)
  useEffect(() => {
    // Settle gate: a pre-settle run carries provisional figures ($217,000
    // interim vs $220,000 settled) and would burn quota / log a wrong lead
    // signal — only settled valuations are tracked.
    if (
      enrichmentPending ||
      !result.valuationReady ||
      result.isExample ||
      input.locationQuery.trim().length < 3 ||
      result.asIsTarget <= 0
    ) {
      return;
    }
    const sig = `${input.locationQuery.trim().toLowerCase()}|${input.annualGrossRevenue}|${input.sellerReportedSde}|${input.annualRent}|${result.asIsTarget}`;
    if (lastTrackedRunSigRef.current === sig) return;
    const timer = window.setTimeout(() => {
      lastTrackedRunSigRef.current = sig;
      void trackValuationRunOnServer({
        address: input.locationQuery.trim(),
        source: 'calculator',
        dealStructure: input.dealStructure,
        annualGrossRevenue: input.annualGrossRevenue,
        sellerReportedSde: input.sellerReportedSde,
        annualRent: input.annualRent,
        asIsTarget: result.asIsTarget,
        impliedMultiple: result.impliedMultiple,
        cleanbiGrade: result.cleanbiGrade,
        confidencePct: result.explainableConfidence.scorePct,
      }).then((status) => {
        if (status) setAccessStatus(status);
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    result.valuationReady,
    result.isExample,
    result.asIsTarget,
    result.impliedMultiple,
    result.cleanbiGrade,
    result.explainableConfidence.scorePct,
    input.locationQuery,
    input.dealStructure,
    input.annualGrossRevenue,
    input.sellerReportedSde,
    input.annualRent,
    enrichmentPending,
  ]);

  function computeFinancialsConfirmed(next: BovValuationInput): boolean {
    const mode = resolveBovUnderwritingMode(next);
    const hasCore = next.annualGrossRevenue > 0 && next.sellerReportedSde > 0;
    if (!hasCore) return false;
    if (mode === 'business_and_building_clean_exit') {
      return (
        next.realEstateNoiAnnual > 0 ||
        (next.marketRentAnnual ?? 0) > 0 ||
        (next.buildingAppraisedValue ?? 0) > 0 ||
        next.annualRent > 0
      );
    }
    if (mode === 'buyer_underwriting') {
      return next.annualRent > 0 && (next.buyerAskingPrice ?? 0) > 0;
    }
    return next.annualRent > 0;
  }

  function handleSelectUnderwritingMode(mode: BovUnderwritingMode) {
    setActivePresetId(null);
    setInput((prev) => {
      const nextStructure: BovDealStructure =
        mode === 'business_and_building_clean_exit' ? 'business_and_real_estate' : 'business_only';
      const leavingExample = Boolean(prev.isExample || isKnownExampleAddress(prev.locationQuery));
      const base = leavingExample ? createBlankBovInputForAddress('') : prev;
      if (leavingExample) {
        setSelectedUpsideIds([]);
        setEnrichment(null);
        setEnrichmentSettledKey('');
        lastEnrichedAddressRef.current = '';
      }
      const next: BovValuationInput = {
        ...base,
        underwritingMode: mode,
        dealStructure: nextStructure,
      };
      if (
        mode === 'business_and_building_clean_exit' &&
        (next.marketRentAnnual ?? 0) <= 0 &&
        base.annualRent > 0
      ) {
        // Carry the user's own entered rent as market rent basis so business SDE isn't double-counted,
        // without ever inventing an NOI or building appraisal.
        next.marketRentAnnual = base.annualRent;
      }
      if (mode === 'buyer_underwriting' && !next.buyerAskingPrice && askingPriceUsd && askingPriceUsd > 0) {
        next.buyerAskingPrice = askingPriceUsd;
      }
      next.financialsConfirmed = computeFinancialsConfirmed(next);
      saveBovHandoffSession(next);
      return next;
    });
  }

  function patchOptionalAudit(patch: Partial<BovOptionalAuditInputs>) {
    setActivePresetId(null);
    setInput((prev) => {
      const leavingExample = Boolean(prev.isExample || isKnownExampleAddress(prev.locationQuery));
      const base = leavingExample ? createBlankBovInputForAddress('') : prev;
      if (leavingExample) {
        setSelectedUpsideIds([]);
        setEnrichment(null);
        setEnrichmentSettledKey('');
        lastEnrichedAddressRef.current = '';
      }
      const next: BovValuationInput = {
        ...base,
        optionalAuditInputs: {
          ...(base.optionalAuditInputs ?? {}),
          ...patch,
        },
      };
      saveBovHandoffSession(next);
      return next;
    });
  }

  function patchInput<K extends keyof BovValuationInput>(key: K, value: BovValuationInput[K]) {
    setActivePresetId(null);
    if (key === 'realEstateCapRatePct') setCapRateManuallyEdited(true);
    if (key === 'buyerAskingPrice') {
      setAskingPriceUsd(typeof value === 'number' && value > 0 ? value : null);
    }

    // Changing address away from an example store MUST immediately wipe all example financials
    if (key === 'locationQuery' && typeof value === 'string') {
      const nextAddr = value;
      const switchingAwayFromExample =
        Boolean(input.isExample || isKnownExampleAddress(input.locationQuery)) &&
        !isKnownExampleAddress(nextAddr);
      if (switchingAwayFromExample) {
        const blank = createBlankBovInputForAddress(nextAddr);
        const stateCal = getStateMarketCalibration(nextAddr);
        if (stateCal) {
          blank.realEstateCapRatePct = stateCal.typicalReCapRatePct;
        }
        setCapRateManuallyEdited(false);
        setSelectedUpsideIds([]);
        setEnrichment(null);
        setEnrichmentSettledKey('');
        lastEnrichedAddressRef.current = '';
        setDealPacket(null);
        saveDealPacketSession(null);
        setListingForensicAudit(null);
        setAskingPriceUsd(null);
        setSharedLinkInfo(null);
        setInput(blank);
        saveBovHandoffSession(blank);
        return;
      }
      // Also clear stale enrichment when editing a real address
      if (nextAddr.trim().toLowerCase() !== lastEnrichedAddressRef.current.toLowerCase()) {
        setEnrichment(null);
        setEnrichmentSettledKey('');
        lastEnrichedAddressRef.current = '';
      }
    }

    setInput((prev) => {
      // ZERO-LEAK RULE: Editing ANY field while viewing an example store IMMEDIATELY wipes all
      // example numbers (200G 55%, utilities $69k, payroll $28.8k, owner hrs 8, P&L verified, etc.)
      // so example data can NEVER be relabeled as ENTERED on a new store.
      const prevWasExample = Boolean(prev.isExample || isKnownExampleAddress(prev.locationQuery));
      const editingAwayFromExample =
        prevWasExample &&
        !(key === 'locationQuery' && typeof value === 'string' && isKnownExampleAddress(value));
      const base = editingAwayFromExample
        ? createBlankBovInputForAddress(key === 'locationQuery' && typeof value === 'string' ? value : '')
        : prev;
      if (editingAwayFromExample) {
        abortRef.current?.abort();
        setEnrichmentLoading(false);
        setSelectedUpsideIds([]);
        setEnrichment(null);
        setEnrichmentSettledKey('');
        clearBovEnrichmentSession();
        lastEnrichedAddressRef.current = '';
      }

      if (key === 'locationQuery' && typeof value === 'string') {
        const prevKey = normalizeBovAddressKey(base.locationQuery);
        const nextKey = normalizeBovAddressKey(value);
        if (nextKey !== prevKey) {
          abortRef.current?.abort();
          setEnrichmentLoading(false);
          setEnrichment(null);
          setEnrichmentSettledKey('');
          clearBovEnrichmentSession();
          lastEnrichedAddressRef.current = '';
        }
      }

      const next: BovValuationInput = { ...base, [key]: value };
      const addrForCal =
        key === 'locationQuery' && typeof value === 'string' ? value : base.locationQuery;
      const stateCal = getStateMarketCalibration(addrForCal);

      if (key === 'leaseTermBand') {
        next.leaseTermConfirmed = true;
      }
      if (key === 'equipmentAgeBand') {
        next.equipmentAgeConfirmed = true;
      }
      if (key === 'highSpeed200GMixPct') {
        next.highSpeedMixConfirmed = true;
      }
      if (key === 'revenueVerification') {
        next.revenueVerificationConfirmed = true;
      }
      if (key === 'repairsAlreadyInPnl') {
        next.repairsInPnlConfirmed = true;
      }
      if (key === 'realEstateCapRatePct') {
        next.capRateUserConfirmed = true;
      }
      // ZERO-INVENTION RULE: Never auto-fill annualUtilities or totalMachines when gross or address changes.
      // Only update state default cap rate if user has not manually edited it.
      if (key === 'locationQuery' && typeof value === 'string') {
        if (!capRateManuallyEdited && stateCal) {
          next.realEstateCapRatePct = stateCal.typicalReCapRatePct;
        }
      }
      if (key === 'ownerWeeklyHours' && typeof value === 'number') {
        next.ownerInvolvement = deriveOwnerInvolvementFromHours(value);
        next.ownerInvolvementConfirmed = true;
      }
      if (key === 'ownerInvolvement') {
        next.ownerInvolvementConfirmed = true;
      }
      if (key === 'dealStructure') {
        const structure = value as BovDealStructure;
        next.underwritingMode =
          structure === 'business_and_real_estate'
            ? 'business_and_building_clean_exit'
            : next.underwritingMode === 'buyer_underwriting'
              ? 'buyer_underwriting'
              : 'business_only';
        if (structure === 'business_and_real_estate') {
          if ((next.marketRentAnnual ?? 0) <= 0 && prev.annualRent > 0) {
            next.marketRentAnnual = prev.annualRent;
          }
          if (!capRateManuallyEdited && stateCal) {
            next.realEstateCapRatePct = stateCal.typicalReCapRatePct;
          }
        }
      }
      if (
        key === 'annualGrossRevenue' ||
        key === 'sellerReportedSde' ||
        key === 'annualRent' ||
        key === 'realEstateNoiAnnual' ||
        key === 'marketRentAnnual' ||
        key === 'buildingAppraisedValue' ||
        key === 'buyerAskingPrice' ||
        key === 'dealStructure' ||
        key === 'underwritingMode'
      ) {
        next.financialsConfirmed = computeFinancialsConfirmed(next);
      }
      saveBovHandoffSession(next);
      return next;
    });
  }

  function handleClearForNewStore() {
    abortRef.current?.abort();
    setEnrichmentLoading(false);
    const blank = createBlankBovInputForAddress('');
    setActivePresetId(null);
    setCapRateManuallyEdited(false);
    setSelectedUpsideIds([]);
    setEnrichment(null);
    setEnrichmentSettledKey('');
    clearBovEnrichmentSession();
    clearFunnelHandoffSession();
    clearCanonicalBovDeal();
    lastEnrichedAddressRef.current = '';
    setDealPacket(null);
    saveDealPacketSession(null);
    setListingForensicAudit(null);
    setAskingPriceUsd(null);
    setSharedLinkInfo(null);
    setInput(blank);
    saveBovHandoffSession(blank);
  }

  function handleApplyPreset(preset: BovScenarioPreset) {
    abortRef.current?.abort();
    setEnrichmentLoading(false);
    const next: BovValuationInput = {
      ...DEFAULT_BOV_VALUATION_INPUT,
      ...preset.patch,
      isExample: true,
      financialsConfirmed: true,
      leaseTermConfirmed: true,
      equipmentAgeConfirmed: true,
      highSpeedMixConfirmed: true,
      ownerInvolvementConfirmed: true,
      revenueVerificationConfirmed: true,
      repairsInPnlConfirmed: true,
    };
    setActivePresetId(preset.id);
    setCapRateManuallyEdited(false);
    setSelectedUpsideIds([]);
    setEnrichment(null);
    setEnrichmentSettledKey('');
    clearBovEnrichmentSession();
    setInput(next);
    saveBovHandoffSession(next);
    if (next.locationQuery) {
      lastEnrichedAddressRef.current = '';
      void runSilentEnrichment(next.locationQuery);
    }
    trackAnalyticsEvent('bov_preset_selected', { preset: preset.id });
  }

  function handleReset() {
    abortRef.current?.abort();
    setEnrichmentLoading(false);
    setActivePresetId('fort_smith_showcase');
    setCapRateManuallyEdited(false);
    setEnrichment(null);
    setEnrichmentSettledKey('');
    clearBovEnrichmentSession();
    setInput({ ...FORT_SMITH_SHOWCASE_INPUT });
    saveBovHandoffSession(FORT_SMITH_SHOWCASE_INPUT);
    setDealPacket(null);
    saveDealPacketSession(null);
    setListingForensicAudit(null);
    setAskingPriceUsd(null);
    lastEnrichedAddressRef.current = '';
    void runSilentEnrichment(FORT_SMITH_SHOWCASE_INPUT.locationQuery);
  }

  function handleApplyListingAudit(audit: ListingForensicAudit) {
    setListingForensicAudit(audit);
    setActivePresetId(null);
    if (audit.fields.askingPrice) {
      setAskingPriceUsd(audit.fields.askingPrice);
    }
    const next: BovValuationInput = {
      ...input,
      ...audit.bovInputPatch,
    };
    setInput(next);
    saveBovHandoffSession(next);
    setActiveAnalysisTab('consultant');
    if (next.locationQuery && next.locationQuery.trim().length >= 4) {
      lastEnrichedAddressRef.current = '';
      void runSilentEnrichment(next.locationQuery);
    }
    trackAnalyticsEvent('bov_listing_forensic_parsed', {
      extractedCount: audit.extractedCount,
      criticalFlagCount: audit.criticalFlagCount,
      credibilityScore: audit.brokerCredibilityScore,
    });
  }

  function handleClearListingAudit() {
    setListingForensicAudit(null);
    setAskingPriceUsd(null);
  }

  function handlePacketParsed(packet: ParsedDealPacket) {
    setDealPacket(packet);
    saveDealPacketSession(packet);
    setActivePresetId(null);
    setAdvancedLeversOpen(true);
    if (packet.storeProfile.cimAskingPrice && packet.storeProfile.cimAskingPrice > 0) {
      setAskingPriceUsd(packet.storeProfile.cimAskingPrice);
    }
    const next: BovValuationInput = {
      ...input,
      ...packet.bovInputPatch,
      uploadedDocsVerified: packet.filesProcessed.length > 0,
    };
    setInput(next);
    saveBovHandoffSession(next);
    if (next.locationQuery && next.locationQuery.trim().length >= 4) {
      lastEnrichedAddressRef.current = '';
      void runSilentEnrichment(next.locationQuery);
    }
    trackAnalyticsEvent('bov_deal_packet_parsed', {
      filesCount: packet.filesProcessed.length,
      discrepanciesCount: packet.discrepancies.length,
      isPartialYear: packet.monthlyPnl.isPartialYear,
    });
  }

  function handleClearPacket() {
    setDealPacket(null);
    saveDealPacketSession(null);
    setInput((prev) => {
      const next = { ...prev, uploadedDocsVerified: false };
      saveBovHandoffSession(next);
      return next;
    });
  }

  async function handleUnlockExtraRuns() {
    const trimmed = unlockEmailInput.trim();
    if (!trimmed) return;
    setUnlockSubmitting(true);
    setUnlockFeedback(null);
    const res = await unlockValuationRunsWithEmail({
      email: trimmed,
      address: input.locationQuery,
      asIsTarget: result.asIsTarget,
    });
    setUnlockSubmitting(false);
    if (res.ok && res.status) {
      setAccessStatus(res.status);
      setUnlockFeedback(res.message || 'Unlocked additional store valuations today.');
      setUnlockEmailInput('');
    } else {
      setUnlockFeedback(res.error || 'Please enter a valid email address.');
    }
  }

  function handleDownloadPdf() {
    if (result.blockingExportErrors && result.blockingExportErrors.length > 0) {
      setLastExportMessage(`Export blocked: ${result.blockingExportErrors[0]}`);
      return;
    }
    const filename = downloadBovDossierPdf(input, result, matchedEnrichment, consultantDossier);
    setPdfDownloadedName(filename);
    setLastExportMessage(`Downloaded Seller Valuation Packet (PDF): ${filename}`);
    trackAnalyticsEvent('bov_pdf_downloaded', {
      asIsTarget: result.asIsTarget,
      exitOptimizedTarget: result.exitOptimizedTarget,
      dealStructure: input.dealStructure,
    });
  }

  async function handleDownloadExcel() {
    if (result.blockingExportErrors && result.blockingExportErrors.length > 0) {
      setLastExportMessage(`Export blocked: ${result.blockingExportErrors[0]}`);
      return;
    }
    setLastExportMessage('Preparing Excel workbook...');
    const filename = await downloadBovExcelWorkbookLazy(
      input,
      result,
      matchedEnrichment,
      dealPacket,
      consultantDossier
    );
    setLastExportMessage(`Downloaded 5-tab institutional Excel workbook: ${filename}`);
    trackAnalyticsEvent('bov_excel_downloaded', {
      asIsTarget: result.asIsTarget,
      hasDealPacket: Boolean(dealPacket),
    });
  }

  async function handleDownloadCsv() {
    if (result.blockingExportErrors && result.blockingExportErrors.length > 0) {
      setLastExportMessage(`Export blocked: ${result.blockingExportErrors[0]}`);
      return;
    }
    const filename = await downloadBovCsvLazy(input, result, matchedEnrichment, dealPacket);
    setLastExportMessage(`Downloaded CSV summary: ${filename}`);
    trackAnalyticsEvent('bov_csv_downloaded', {
      asIsTarget: result.asIsTarget,
      hasDealPacket: Boolean(dealPacket),
    });
  }

  function toggleUpsideLever(id: BovHudUpsideLever['id']) {
    setSelectedUpsideIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleLoadIntoDealSimulator() {
    syncCanonicalBovDeal(input, result, matchedEnrichment);

    const monthlyGross =
      input.annualGrossRevenue > 0
        ? Number((input.annualGrossRevenue / 12).toFixed(4))
        : 0;
    const monthlyRent =
      input.dealStructure === 'business_and_real_estate'
        ? 0
        : Math.max(0, Math.round(input.annualRent / 12));
    const enteredWaterBill = input.optionalAuditInputs?.waterSewerBillMonthly ?? 0;
    const monthlyUtilities = Math.max(0, Math.round(input.annualUtilities / 12));
    const monthlyWaterSewerBill =
      enteredWaterBill > 0 ? Math.round(enteredWaterBill) : 0;
    const monthlyGasElectricBill =
      monthlyUtilities > 0 ? Math.max(0, monthlyUtilities - monthlyWaterSewerBill) : 0;
    const monthlyPayroll = Math.max(0, Math.round(input.attendantPayrollAnnual / 12));
    const askingToUse =
      result.underwritingMode === 'buyer_underwriting' && (input.buyerAskingPrice ?? 0) > 0
        ? input.buyerAskingPrice ?? 0
        : result.underwritingMode === 'business_and_building_clean_exit' && (input.sellerMinimumPrice ?? 0) > 0
          ? input.sellerMinimumPrice ?? 0
          : result.valuationReady
            ? result.asIsTarget
            : 0;

    updateSimProInput({
      propertyLabel: matchedEnrichment?.formattedAddress || result.locationLabel,
      askingPrice: askingToUse,
      downPaymentPercent: 20,
      sbaRatePercent: result.sbaRatePct,
      sbaTermYears: result.sbaTermYears,
      monthlyGrossRevenue: monthlyGross,
      monthlyRent,
      monthlyWaterSewerBill,
      monthlyGasElectricBill,
      monthlyPayroll,
      canonicalAnnualSdeOverride:
        result.valuationReady && result.sdeBreakdown.normalizedSde > 0
          ? Math.round(result.sdeBreakdown.normalizedSde)
          : undefined,
    });

    const mappedLeaseTerm =
      input.leaseTermBand === '10_15' || input.leaseTermBand === '15_plus'
        ? '10_plus'
        : input.leaseTermBand === '7_10'
          ? '5_9'
          : 'under_5';

    const mappedBooks =
      input.revenueVerification === 'utility_card_verified'
        ? 'card_verified'
        : input.revenueVerification === 'unverified_cash'
          ? 'coin_unverified'
          : 'hybrid';

    const nextChips =
      input.dealStructure === 'business_and_real_estate'
        ? Array.from(new Set([...levers.valueAddChips, 'real_estate_included' as const]))
        : levers.valueAddChips.filter((chip) => chip !== 'real_estate_included');

    updateLevers({
      ...levers,
      leaseTerm: mappedLeaseTerm,
      booksVerification: mappedBooks,
      valueAddChips: nextChips,
    });

    updateEquipmentInput({
      averageAgeYears: equipmentAgeBandToYears(input.equipmentAgeBand),
    });

    trackAnalyticsEvent('bov_loaded_into_deal_simulator', {
      asIsTarget: result.asIsTarget,
      impliedMultiple: result.impliedMultiple,
    });
    onLoadIntoDealSimulator();
  }

  // Red-to-Green Price Gauge Geometry

  const consultantDossier = useMemo(
    () => evaluateConsultantDossier(input, result, askingPriceUsd, listingForensicAudit),
    [input, result, askingPriceUsd, listingForensicAudit]
  );

  const monthlyRentDisplay = Math.round(input.annualRent / 12);
  const liveRentToGrossPct = pctOfBase(input.annualRent, input.annualGrossRevenue);
  const exportBlocked = Boolean(
    result.blockingExportErrors && result.blockingExportErrors.length > 0
  );
  const effectiveLtvPct = Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct));
  const localDataTimestampLabel = useMemo(() => {
    const iso = result.canonicalMarket.dataTimestampIso;
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return iso.replace('T', ' ').slice(0, 16);
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
      }).format(d);
    } catch {
      return d.toLocaleString();
    }
  }, [result.canonicalMarket.dataTimestampIso]);
  // Percent-of-gross labels MUST go through pctOfBase (zero-safe, capped at
  // 999.9): raw (sde / gross) * 100 printed "13600000% reported margin" when
  // gross was $1 against a $136,000 SDE (Dec 24 external-audit repro).
  const sdeMarginPct = Math.round(
    pctOfBase(input.sellerReportedSde, input.annualGrossRevenue)
  );
  const utilitiesPctDisplay = pctOfBase(
    input.annualUtilities,
    input.annualGrossRevenue
  ).toFixed(1);

  const topMoves = result.exitRoadmap.slice(0, 3);
  const sbaBadgeClass =
    result.sbaBankabilityStatus === 'SBA 7(a) Bankable'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
      : result.sbaBankabilityStatus === 'Conditional (Fixes Needed)'
        ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
        : 'bg-red-500/15 text-red-200 border-red-400/35';

  const ownerInvolvementLabel =
    input.ownerWeeklyHours <= 4 || input.ownerInvolvement === 'true_absentee'
      ? 'Absentee'
      : input.ownerInvolvement === 'semi_absentee'
        ? 'Semi-Absentee'
        : 'Owner-Operator';

  const activeUpsideTotals = useMemo(() => {
    if (!result.valuationReady) {
      return { count: 0, annualSdeLiftUsd: 0, exitPriceLiftUsd: 0 };
    }
    const active = result.upsideSimulator.levers.filter(
      (lever) => lever.applicable && selectedUpsideIds.includes(lever.id)
    );
    const rawLift = active.reduce((sum, lever) => sum + lever.exitPriceLiftUsd, 0);
    const cappedLift =
      result.fixImpactCapMaxUsd > 0 ? Math.min(rawLift, result.fixImpactCapMaxUsd) : rawLift;
    return {
      count: active.length,
      annualSdeLiftUsd: active.reduce((sum, lever) => sum + lever.annualSdeLiftUsd, 0),
      exitPriceLiftUsd: cappedLift,
    };
  }, [result.valuationReady, result.upsideSimulator.levers, result.fixImpactCapMaxUsd, selectedUpsideIds]);

  const fleetAgeConfirmed = Boolean(input.equipmentAgeConfirmed) || result.isExample;
  const highSpeedConfirmed = Boolean(input.highSpeedMixConfirmed) || result.isExample;
  const ownerHoursConfirmed = Boolean(input.ownerInvolvementConfirmed) || result.isExample;
  const verificationConfirmed = Boolean(input.revenueVerificationConfirmed) || result.isExample;
  const repairsConfirmed = Boolean(input.repairsInPnlConfirmed) || result.isExample;

  const fleetAgeLabel = fleetAgeConfirmed
    ? `${EQUIPMENT_AGE_OPTIONS.find((opt) => opt.value === input.equipmentAgeBand)?.label ?? '5–9 yrs'} fleet`
    : 'Fleet age: Not provided';
  const verificationShortLabel = !verificationConfirmed
    ? 'Books: Assumed (Hybrid)'
    : input.revenueVerification === 'utility_card_verified'
      ? 'Verified Books'
      : input.revenueVerification === 'hybrid_partial'
        ? 'Hybrid Audit'
        : 'Unverified Cash';
  const leversSummaryText = `${
    input.dealStructure === 'business_and_real_estate' ? 'Owned Real Estate' : 'Leased'
  } · ${fleetAgeLabel} · ${
    ownerHoursConfirmed ? `${input.ownerWeeklyHours} hrs/wk` : 'Hours: Assumed'
  } · ${verificationShortLabel}`;

  const crmParams = useMemo(
    () =>
      buildGseCrmParamsFromBov(input, result, {
        sharedBovUrl: sharedLinkInfo?.absoluteUrl,
        source: 'valuation_calculator',
      }),
    [input, result, sharedLinkInfo?.absoluteUrl]
  );

  const crmIntakeUrl = useMemo(() => buildGseCrmIntakeUrl(crmParams), [crmParams]);

  async function handleCopyShareableBovLink() {
    if (sharingLink) return;
    if (exportBlocked) {
      setShareErrorMessage(`Resolve validation errors before sharing: ${result.blockingExportErrors[0]}`);
      return;
    }
    setSharingLink(true);
    setShareErrorMessage(null);
    try {
      const created = await createSharedBovSnapshot(input, result, dealPacket);
      setSharedLinkInfo({
        relativePath: created.relativePath,
        absoluteUrl: created.absoluteUrl,
      });
      const copied = await copyTextToClipboard(created.absoluteUrl);
      setLastExportMessage(
        copied
          ? `Private BOV link copied (${created.relativePath})`
          : `Private BOV link ready (${created.relativePath})`
      );
      trackAnalyticsEvent('bov_shared_link_created', {
        asIsTarget: result.asIsTarget,
        exitOptimizedTarget: result.exitOptimizedTarget,
      });
    } catch {
      setShareErrorMessage('Could not create shareable BOV snapshot right now. Please retry.');
    } finally {
      setSharingLink(false);
    }
  }

  async function handleCopyCrmSummary() {
    if (exportBlocked) {
      setLastExportMessage(`Export blocked: ${result.blockingExportErrors[0]}`);
      return;
    }
    const ok = await copyTextToClipboard(buildGseCrmSummaryText(crmParams));
    if (ok) {
      setCopiedCrmSummary(true);
      setLastExportMessage('BOV summary copied for Grand Stage Exits CRM');
      window.setTimeout(() => setCopiedCrmSummary(false), 2600);
    }
  }

  return (
    <div className="space-y-5" data-testid="bov-valuation-calculator">
      {/* Round 4: Saved Scenarios & Seller / Buyer / Lender View Switcher */}
      <BovSavedScenariosBar
        currentInput={input}
        currentResult={result}
        currentEnrichment={matchedEnrichment}
        enrichmentLoading={enrichmentPending}
        activePerspective={activePerspective}
        onChangePerspective={(view) => {
          setActivePerspective(view);
          if (view === 'buyer' && input.underwritingMode !== 'buyer_underwriting') {
            setWorkspaceMode('deep');
            setActiveAnalysisTab('consultant');
          } else if (view === 'lender') {
            setWorkspaceMode('deep');
          }
        }}
        onLoadScenario={(loadedInput, loadedEnrichment) => {
          const cleanInput = sanitizeBovValuationInput({ ...loadedInput, isExample: false });
          setActivePresetId(null);
          setSelectedUpsideIds([]);
          setInput(cleanInput);
          saveBovHandoffSession(cleanInput);
          if (loadedEnrichment) {
            abortRef.current?.abort();
            setEnrichmentLoading(false);
            setEnrichment(loadedEnrichment);
            saveBovEnrichmentSession(loadedEnrichment);
            lastEnrichedAddressRef.current = cleanInput.locationQuery.trim();
          } else {
            setEnrichment(null);
            setEnrichmentSettledKey('');
            lastEnrichedAddressRef.current = '';
            if (cleanInput.locationQuery.trim()) {
              void runSilentEnrichment(cleanInput.locationQuery);
            }
          }
        }}
      />

      {/* Executive Workspace Control Bar: Simple View vs. Deep Due Diligence + Examples Dropdown */}
      <div className="bg-white rounded-2xl border border-slate-200/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Calculator detail level"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'simple'}
            data-testid="bov-mode-simple"
            onClick={() => setWorkspaceMode('simple')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              workspaceMode === 'simple'
                ? 'bg-[#0A1628] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0A1628]'
            }`}
          >
            Simple View
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'deep'}
            data-testid="bov-mode-deep"
            onClick={() => setWorkspaceMode('deep')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
              workspaceMode === 'deep'
                ? 'bg-[#0A1628] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0A1628]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
            <span>Deep Due Diligence</span>
          </button>
        </div>

        {/* Right Utility Controls: Examples Dropdown + New Store + Reset */}
        <div className="flex items-center gap-2">
          <div className="relative" ref={examplesMenuRef}>
            <button
              type="button"
              data-testid="bov-examples-dropdown-btn"
              aria-expanded={examplesOpen}
              aria-haspopup="menu"
              onClick={() => setExamplesOpen((prev) => !prev)}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-[#F8FAFC] hover:border-[#C8A661] text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <span>{activePresetId ? 'Switch Example' : 'Try an Example'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
                  examplesOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {examplesOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white shadow-xl p-1.5 z-50"
              >
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 border-b border-slate-100">
                  Load a benchmark store (labeled EXAMPLE)
                </div>
                <div className="py-1 space-y-0.5">
                  {BOV_PRESETS.map((preset) => {
                    const isActive = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          handleApplyPreset(preset);
                          setExamplesOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#0A1628] text-white'
                            : 'hover:bg-slate-50 text-[#0A1628]'
                        }`}
                      >
                        <div className="text-xs font-bold leading-snug">{preset.label}</div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            isActive ? 'text-[#E5C989]' : 'text-slate-500'
                          }`}
                        >
                          {preset.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset calculator defaults"
            title="Reset to default showcase"
            className="h-9 w-9 rounded-lg border border-slate-200 hover:border-slate-400 text-slate-500 hover:text-[#0A1628] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Unified Sticky 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (5 cols): Core Store Inputs (+ Deep Due Diligence Uploads, Audit Boxes & Levers when active) */}
        <div className="lg:col-span-5 space-y-4 min-w-0">
          {workspaceMode === 'deep' && (
            <>
              {/* Block A: Compact Auto-Expanding Deal Packet Upload Bar */}
              <DealPacketDropzone
                slimBar
                packet={dealPacket}
                onPacketParsed={handlePacketParsed}
                onClearPacket={handleClearPacket}
                variant="light"
              />

              {/* Block A2: Instant Deterministic Paste-Any-Listing Forensic Parser */}
              <ListingForensicPasteBar
                audit={listingForensicAudit}
                onApplyAudit={handleApplyListingAudit}
                onClearAudit={handleClearListingAudit}
              />
            </>
          )}

          {/* Block B: 4 Core Store Inputs Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold tracking-tight text-[#0A1628]">
                    Your store&apos;s numbers
                  </h2>
                  {result.isExample && (
                    <span
                      data-testid="bov-inputs-example-badge"
                      className="rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-900"
                    >
                      EXAMPLE
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-500">
                  {result.isExample
                    ? 'Viewing an example store. Entering a real address clears these numbers.'
                    : 'Enter required core numbers below. Optional audit boxes stay blank unless you enter them — nothing is ever invented.'}
                </p>
              </div>
              <button
                type="button"
                data-testid="bov-clear-new-store-btn"
                onClick={handleClearForNewStore}
                className="text-xs font-bold text-[#1D3461] hover:text-[#0A1628] underline underline-offset-4 cursor-pointer shrink-0"
              >
                New / Blank Store
              </button>
            </div>

            {/* UNDERWRITING MODE TOGGLE (3 Separate Modes — Displayed on Every Page & Export) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#0A1628]">
                <span>Underwriting Mode</span>
                <span className="text-[11px] font-normal text-slate-500">
                  Separate buckets · no double-counting
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Underwriting Mode">
                {(
                  [
                    {
                      value: 'business_only' as const,
                      testId: 'bov-structure-business_only',
                      label: 'Business-Only',
                      sub: 'SDE after market rent',
                    },
                    {
                      value: 'business_and_building_clean_exit' as const,
                      testId: 'bov-structure-business_and_real_estate',
                      label: 'Business + Building',
                      sub: 'Clean exit · separate buckets',
                    },
                    {
                      value: 'buyer_underwriting' as const,
                      testId: 'bov-structure-buyer_underwriting',
                      label: 'Buyer Underwriting',
                      sub: 'Asking price required',
                    },
                  ] as const
                ).map((mode) => {
                  const active = result.underwritingMode === mode.value;
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={mode.testId}
                      onClick={() => handleSelectUnderwritingMode(mode.value)}
                      className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0A1628] text-white border-[#0A1628]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#C8A661]'
                      }`}
                    >
                      <div className="text-xs font-bold leading-tight">{mode.label}</div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          active ? 'text-[#E5C989]' : 'text-slate-500'
                        }`}
                      >
                        {mode.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* INPUT 1: Street Address + Silent Multi-API Verified Market Signals Badge */}
            <div className="space-y-2">
              <label
                htmlFor="bov-street-address"
                className="flex items-center justify-between text-xs font-bold text-[#0A1628]"
              >
                <span>1. Store Street Address or ZIP</span>
                <span className="text-[11px] font-normal text-slate-500">
                  Changing address clears example data
                </span>
              </label>

              <PlacesAddressInput
                id="bov-street-address"
                value={input.locationQuery}
                selectAllOnFocus={result.isExample}
                onClear={result.isExample ? handleClearForNewStore : undefined}
                onChange={(val) => patchInput('locationQuery', val)}
                onSelectPlace={(place) => {
                  patchInput('locationQuery', place.formattedAddress);
                  lastEnrichedAddressRef.current = '';
                  void runSilentEnrichment(place.formattedAddress);
                }}
                placeholder="Enter real street address (e.g., 123 Main St, Columbus, OH)"
                className="w-full h-11 pl-9 pr-3 rounded-lg border border-slate-300 focus:border-[#0A1628] focus:ring-2 focus:ring-[#C8A661]/40 text-sm text-[#0A1628] bg-white"
              />

              {/* Single Clean "Verified Market Signals" Summary Badge + Expandable Telemetry */}
              <div
                data-testid="bov-verified-market-signals"
                className="rounded-lg bg-[#F8FAFC] border border-slate-200 px-3.5 py-2.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {enrichmentLoading ? (
                      <Loader2
                        className="w-4 h-4 text-[#1B7A78] animate-spin shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <ShieldCheck
                        className="w-4 h-4 text-[#1B7A78] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1B7A78] flex flex-wrap items-center gap-1.5">
                        <span>
                          {enrichmentLoading
                            ? 'Loading live location data...'
                            : matchedEnrichment && matchedEnrichment.liveProvidersCount > 0
                              ? `Local market data (${matchedEnrichment.liveProvidersCount} of ${matchedEnrichment.totalProvidersChecked} sources live)`
                              : 'State/metro benchmark estimates'}
                        </span>
                        {!enrichmentLoading && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-extrabold uppercase tracking-wider ${
                              matchedEnrichment && matchedEnrichment.liveProvidersCount > 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {matchedEnrichment && matchedEnrichment.liveProvidersCount > 0 ? 'LIVE + BENCHMARK' : 'BENCHMARK'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-[#0A1628] leading-snug mt-0.5">
                        {enrichmentLoading
                          ? 'Fetching live Census renters, nearby competitors, and utility tariffs...'
                          : !input.locationQuery.trim()
                            ? 'Enter a store address to load local benchmarks and competitors.'
                            : matchedEnrichment
                              ? `${matchedEnrichment.summaryBadgeText} · ${result.canonicalMarket.rivalsRadiusStory}`
                              : !result.cleanbiGradeReady || result.canonicalMarket.cleanbiScore === 0
                                ? `${result.renterDensityPercent}% Renters (benchmark) · ${result.utilityBenchmarkTier} · ${result.canonicalMarket.cleanbiGradeLabel}`
                                : `${result.renterDensityPercent}% Renters (benchmark) · ${result.utilityBenchmarkTier} · CLEANBI ${result.canonicalMarket.cleanbiGrade} (${result.canonicalMarket.cleanbiScore})`}
                      </div>
                      {!enrichmentLoading && (
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                          Calibrated: <strong className="text-[#0A1628]">{result.metroCalibrationLabel}</strong> · Water ${result.metroWaterTariffPerCcfUsd.toFixed(2)}/CCF (benchmark) · Range ±{result.confidenceSpreadPct}%
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setTelemetryOpen((prev) => !prev)}
                    aria-expanded={telemetryOpen}
                    data-testid="bov-toggle-telemetry"
                    className="text-[11px] font-bold text-[#1D3461] hover:text-[#0A1628] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer pt-0.5"
                  >
                    <span>{telemetryOpen ? 'Hide' : 'View'} Telemetry</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${telemetryOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {telemetryOpen && (
                  <div className="pt-2.5 border-t border-slate-200 space-y-3">
                    {matchedEnrichment ? (
                      <>
                        {/* 4 Distilled Institutional Underwriting Indices */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-md bg-white border border-slate-200 p-2">
                            <div className="text-[10px] font-semibold text-slate-500">
                              Demand &amp; Pricing Power
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                              <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A1628]">
                                {matchedEnrichment.signals.catchment.indexScore}/100
                              </span>
                              <span className="text-[11px] text-slate-600 tabular-nums truncate">
                                {matchedEnrichment.signals.catchment.hudTwoBrFmr
                                  ? `2BR $${matchedEnrichment.signals.catchment.hudTwoBrFmr.toLocaleString()}`
                                  : `${matchedEnrichment.signals.catchment.renterPct}% rent`}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-md bg-white border border-slate-200 p-2">
                            <div className="text-[10px] font-semibold text-slate-500">
                              Competitive Moat
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                              <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A1628]">
                                {matchedEnrichment.signals.rivalPressure.indexScore}/100
                              </span>
                              <span className="text-[11px] text-slate-600 truncate tabular-nums">
                                {matchedEnrichment.signals.rivalPressure.competitorsWithin1Mile === null
                                  ? 'Not scanned'
                                  : `${matchedEnrichment.signals.rivalPressure.competitorsWithin1Mile}/${matchedEnrichment.signals.rivalPressure.competitorsWithin3Miles}/${matchedEnrichment.signals.rivalPressure.competitorsWithin5Miles}${matchedEnrichment.signals.rivalPressure.competitorCountsCapped ? '+' : ''} (1/3/5m)`}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-md bg-white border border-slate-200 p-2">
                            <div className="text-[10px] font-semibold text-slate-500">
                              Utility &amp; Solar Audit
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                              <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A1628]">
                                {matchedEnrichment.signals.utilitySolar.indexScore}/100
                              </span>
                              <span className="text-[11px] text-slate-600 tabular-nums">
                                {matchedEnrichment.signals.utilitySolar.electricCentsPerKwh.toFixed(1)}¢/kWh
                              </span>
                            </div>
                          </div>

                          <div className="rounded-md bg-white border border-slate-200 p-2">
                            <div className="text-[10px] font-semibold text-slate-500">
                              Real Estate &amp; Comps
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                              <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A1628]">
                                {matchedEnrichment.signals.buildingLease.indexScore}/100
                              </span>
                              <span className="text-[11px] text-slate-600 tabular-nums">
                                ${matchedEnrichment.signals.buildingLease.benchmarkRentPerSqFtAnnual}/sf
                              </span>
                            </div>
                          </div>
                        </div>

                        {matchedEnrichment.signals.catchment.trafficLive && matchedEnrichment.signals.catchment.trafficSummary && (
                          <div className="rounded-md border border-slate-200 bg-white p-2 text-[11px] leading-relaxed text-slate-700">
                            <div className="font-semibold text-[#0A1628]">Road traffic (FHWA)</div>
                            <p className="mt-0.5">{matchedEnrichment.signals.catchment.trafficSummary}</p>
                          </div>
                        )}

                        {matchedEnrichment.signals.buildingLease.floodLive && (
                          <div
                            className={`rounded-md border p-2 text-[11px] leading-relaxed ${
                              matchedEnrichment.signals.buildingLease.inSpecialFloodHazardArea
                                ? 'border-red-200 bg-red-50 text-red-900'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <div className="font-semibold text-[#0A1628]">
                              FEMA flood zone {matchedEnrichment.signals.buildingLease.floodZone ?? 'not mapped'}
                              {matchedEnrichment.signals.buildingLease.floodRiskLabel
                                ? `: ${matchedEnrichment.signals.buildingLease.floodRiskLabel}`
                                : ''}
                            </div>
                            {matchedEnrichment.signals.buildingLease.floodLenderNote && (
                              <p className="mt-0.5">{matchedEnrichment.signals.buildingLease.floodLenderNote}</p>
                            )}
                            {matchedEnrichment.signals.buildingLease.femaFloodMapUrl && (
                              <a
                                href={matchedEnrichment.signals.buildingLease.femaFloodMapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-block font-semibold text-[#1D3461] underline underline-offset-2"
                              >
                                Open the official FEMA flood map
                              </a>
                            )}
                          </div>
                        )}

                        {/* Compact 3D Aerial / Street View Visual Recon (Only Inside Expandable Accordion) */}
                        {(matchedEnrichment.signals.rivalPressure.satelliteImageDataUrl ||
                          matchedEnrichment.signals.rivalPressure.streetViewImageDataUrl ||
                          matchedEnrichment.signals.rivalPressure.aerialVideoUrl) && (
                          <div className="grid grid-cols-2 gap-2">
                            {matchedEnrichment.signals.rivalPressure.satelliteImageDataUrl && (
                              <div className="rounded-md overflow-hidden border border-slate-200 bg-slate-900">
                                <img
                                  src={matchedEnrichment.signals.rivalPressure.satelliteImageDataUrl}
                                  alt="Satellite roofline and parking ingress view"
                                  className="w-full h-24 object-cover"
                                />
                                <div className="px-2 py-1 text-[10px] font-semibold text-slate-200 bg-[#0A1628] flex items-center justify-between">
                                  <span>Aerial / Roof Recon</span>
                                  {matchedEnrichment.signals.rivalPressure.aerialVideoUrl && (
                                    <a
                                      href={matchedEnrichment.signals.rivalPressure.aerialVideoUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[#E5C989] underline"
                                    >
                                      3D Video
                                    </a>
                                  )}
                                </div>
                              </div>
                            )}
                            {matchedEnrichment.signals.rivalPressure.streetViewImageDataUrl && (
                              <div className="rounded-md overflow-hidden border border-slate-200 bg-slate-900">
                                <img
                                  src={matchedEnrichment.signals.rivalPressure.streetViewImageDataUrl}
                                  alt="Storefront Street View visibility and parking check"
                                  className="w-full h-24 object-cover"
                                />
                                <div className="px-2 py-1 text-[10px] font-semibold text-slate-200 bg-[#0A1628] flex items-center justify-between">
                                  <span>Street View Ingress</span>
                                  {matchedEnrichment.signals.rivalPressure.googleMapsStreetUrl && (
                                    <a
                                      href={matchedEnrichment.signals.rivalPressure.googleMapsStreetUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[#E5C989] underline"
                                    >
                                      Open Map
                                    </a>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Underlying 10-Provider Telemetry Rows */}
                        <div className="divide-y divide-slate-200/80 rounded-md border border-slate-200 bg-white overflow-hidden">
                          {matchedEnrichment.telemetryRows.map((row, idx) => (
                            <div
                              key={`${row.provider}-${idx}`}
                              className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-[#0A1628]">{row.provider}</span>
                                <span className="text-slate-500"> · {row.signal}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono font-semibold text-[#0A1628] tabular-nums">
                                  {row.value}
                                </span>
                                <span
                                  className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded ${
                                    row.status === 'live'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {row.status === 'live' ? 'LIVE' : 'BENCHMARK'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Market Calibration Provenance (Source + Geography + Vintage) */}
                        <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Market Calibration Provenance
                          </div>
                          {result.calibrationProvenance.map((p) => (
                            <div
                              key={p.metric}
                              className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-600"
                            >
                              <span>
                                <strong className="text-[#0A1628]">{p.metric}:</strong> {p.valueLabel} ·{' '}
                                {p.source} ({p.geography}, {p.vintage})
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono font-bold text-[9px] ${
                                  p.sourceTag === 'LIVE'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : p.sourceTag === 'BENCHMARK'
                                      ? 'bg-slate-100 text-slate-700'
                                      : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {p.sourceTag}
                              </span>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-600 space-y-1.5">
                        <p>
                          {!result.cleanbiGradeReady || result.canonicalMarket.cleanbiScore === 0
                            ? `${result.canonicalMarket.cleanbiGradeLabel}. Location context: ${result.renterDensityPercent}% renter density (state benchmark) and ${result.utilityBenchmarkTier} regional tariff.`
                            : `Location benchmarked via CLEANBI™ Grade ${result.canonicalMarket.cleanbiGrade} (${result.canonicalMarket.cleanbiScore}/100), ${result.renterDensityPercent}% renter density (state benchmark), and ${result.utilityBenchmarkTier} regional tariff.`}
                        </p>
                        {result.calibrationProvenance.map((p) => (
                          <div key={p.metric} className="text-[10px] text-slate-500">
                            <strong className="text-[#0A1628]">{p.metric}:</strong> {p.valueLabel} [{p.sourceTag}] · {p.source} ({p.geography}, {p.vintage})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* INPUT 2: Annual Gross Revenue */}
            <div className="space-y-1.5">
              <label
                htmlFor="bov-annual-gross"
                className="flex items-center justify-between text-xs font-bold text-[#0A1628]"
              >
                <span>2. Annual Gross Revenue</span>
                <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                  {input.annualGrossRevenue > 0
                    ? `${fmtUsd(Math.round(input.annualGrossRevenue / 12))}/mo`
                    : 'Enter store gross'}
                </span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                  $
                </span>
                <EditableNumericInput
                  id="bov-annual-gross"
                  formatCommas
                  rejectNegativeInline
                  selectAllOnFocus={result.isExample}
                  placeholder="Enter annual gross (e.g. 250,000)"
                  value={input.annualGrossRevenue !== 0 ? input.annualGrossRevenue : null}
                  onValueChange={(v) => patchInput('annualGrossRevenue', v ?? 0)}
                  className={`w-full h-11 pl-7 pr-3 rounded-lg border focus:ring-2 font-mono text-sm font-bold text-[#0A1628] placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal tabular-nums ${
                    input.annualGrossRevenue < 0
                      ? 'border-red-500 bg-red-50/60 focus:border-red-600 focus:ring-red-200'
                      : 'border-slate-300 focus:border-[#0A1628] focus:ring-[#C8A661]/40'
                  }`}
                />
              </div>
              {input.annualGrossRevenue < 0 && (
                <p className="text-[11px] font-semibold text-red-700" role="alert">
                  Annual gross revenue cannot be negative. Enter a positive annual figure.
                </p>
              )}
            </div>

            {/* INPUT 3: Annual Seller Cash Flow / SDE + Before/After Rent & Loan Basis Selectors */}
            <div className="space-y-2">
              <label
                htmlFor="bov-annual-sde"
                className="flex items-center justify-between text-xs font-bold text-[#0A1628]"
              >
                <span>3. Annual Cash Flow / Seller Net (SDE)</span>
                <span className="font-mono text-[11px] font-semibold text-[#1B7A78] tabular-nums">
                  {input.annualGrossRevenue > 0 && input.sellerReportedSde > 0
                    ? `${sdeMarginPct}% reported margin`
                    : 'Enter store SDE'}
                </span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                  $
                </span>
                <EditableNumericInput
                  id="bov-annual-sde"
                  formatCommas
                  rejectNegativeInline
                  selectAllOnFocus={result.isExample}
                  placeholder="Enter annual SDE (e.g. 85,000)"
                  value={input.sellerReportedSde !== 0 ? input.sellerReportedSde : null}
                  onValueChange={(v) => patchInput('sellerReportedSde', v ?? 0)}
                  className={`w-full h-11 pl-7 pr-3 rounded-lg border focus:ring-2 font-mono text-sm font-bold text-[#0A1628] placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal tabular-nums ${
                    input.sellerReportedSde < 0 ||
                    (input.annualGrossRevenue > 0 && input.sellerReportedSde > input.annualGrossRevenue)
                      ? 'border-red-500 bg-red-50/60 focus:border-red-600 focus:ring-red-200'
                      : 'border-slate-300 focus:border-[#0A1628] focus:ring-[#C8A661]/40'
                  }`}
                />
              </div>
              {input.sellerReportedSde < 0 && (
                <p className="text-[11px] font-semibold text-red-700" role="alert">
                  Seller SDE cannot be negative. Enter positive annual net cash flow.
                </p>
              )}
              {input.annualGrossRevenue > 0 && input.sellerReportedSde > input.annualGrossRevenue && (
                <p className="text-[11px] font-semibold text-red-700" role="alert">
                  SDE ({fmtUsd(input.sellerReportedSde)}) cannot exceed Gross Revenue ({fmtUsd(input.annualGrossRevenue)}). Check annual totals.
                </p>
              )}

              {/* Explicit SDE Before-Rent vs. After-Rent Selector */}
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="SDE Rent Basis">
                {(
                  [
                    {
                      value: 'after_rent' as BovSdeRentBasis,
                      label: 'SDE is AFTER Rent',
                      hint: 'Rent already deducted',
                    },
                    {
                      value: 'before_rent' as BovSdeRentBasis,
                      label: 'SDE is BEFORE Rent',
                      hint: 'Deduct rent / market NOI',
                    },
                  ] as const
                ).map((opt) => {
                  const selected = (input.sdeRentBasis ?? 'after_rent') === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`bov-sde-basis-${opt.value}`}
                      onClick={() => patchInput('sdeRentBasis', opt.value)}
                      className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#1D3461] text-white border-[#1D3461]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#C8A661]'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                      <div
                        className={`text-[10px] leading-tight mt-0.5 ${
                          selected ? 'text-[#E5C989]' : 'text-slate-500'
                        }`}
                      >
                        {opt.hint}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Explicit SDE Before vs. After Machine / Business Loan Payment Selector */}
              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#0A1628]">
                  <span>Is this SDE before or after your machine / business loan payment?</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="SDE Loan Payment Basis">
                  {(
                    [
                      {
                        value: 'before_loan' as BovSdeDebtBasis,
                        label: 'Before Loan Payment',
                        hint: 'Standard SDE (debt excluded)',
                      },
                      {
                        value: 'after_loan' as BovSdeDebtBasis,
                        label: 'After Loan Payment',
                        hint: 'Add back loan for buyer SDE',
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = (input.sdeDebtBasis ?? 'before_loan') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`bov-sde-debt-basis-${opt.value}`}
                        onClick={() => patchInput('sdeDebtBasis', opt.value)}
                        className={`px-2.5 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#0A1628] text-white border-[#0A1628]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#C8A661]'
                        }`}
                      >
                        <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                        <div
                          className={`text-[10px] leading-tight mt-0.5 ${
                            selected ? 'text-[#E5C989]' : 'text-slate-500'
                          }`}
                        >
                          {opt.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(input.sdeDebtBasis ?? 'before_loan') === 'after_loan' && (
                    <label className="space-y-0.5">
                      <span className="block text-[10px] font-semibold text-slate-600">
                        Monthly Loan Payment ($/mo · added back)
                      </span>
                      <EditableNumericInput
                        id="bov-existing-loan-payment"
                        data-testid="bov-existing-loan-payment"
                        formatCommas
                        placeholder="e.g. 2,167"
                        value={
                          (input.existingAnnualLoanPayments ?? 0) > 0
                            ? Math.round((input.existingAnnualLoanPayments ?? 0) / 12)
                            : null
                        }
                        onValueChange={(v) =>
                          patchInput('existingAnnualLoanPayments', v && v > 0 ? v * 12 : undefined)
                        }
                        className="w-full h-8 px-2 rounded border border-red-300 bg-white font-mono text-xs font-bold text-[#0A1628]"
                      />
                    </label>
                  )}
                  <label className="space-y-0.5">
                    <span className="block text-[10px] font-semibold text-slate-600">
                      Loan Balance to Pay Off at Close ($ · optional)
                    </span>
                    <EditableNumericInput
                      id="bov-existing-loan-balance"
                      data-testid="bov-existing-loan-balance"
                      formatCommas
                      placeholder="Shows your walk-away cash"
                      value={input.existingLoanBalanceUsd ?? null}
                      onValueChange={(v) =>
                        patchInput('existingLoanBalanceUsd', v && v > 0 ? v : undefined)
                      }
                      className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628]"
                    />
                  </label>
                </div>
              </div>

              {result.valuationReady && (
                <p className="text-[11px] text-slate-500">
                  Recast bankable SDE (after-rent business cash flow
                  {result.sdeBreakdown.loanPaymentAddBackAnnual > 0
                    ? `, +${fmtUsd(result.sdeBreakdown.loanPaymentAddBackAnnual)} loan payment add-back`
                    : ''}
                  {result.sdeBreakdown.imputedMarketRentDeduction > 0
                    ? `, −${fmtUsd(result.sdeBreakdown.imputedMarketRentDeduction)} rent recast`
                    : ''}
                  ):{' '}
                  <strong className="font-mono text-[#0A1628] tabular-nums">
                    {fmtUsd(result.sdeBreakdown.normalizedSde)}/yr
                  </strong>
                </p>
              )}
            </div>

            {/* INPUT 4: Monthly Rent (Leased / Buyer Mode) OR Building Bucket & Clean-Exit Terms (Business+Building) */}
            <div className="space-y-3 pt-1 border-t border-slate-100">
              {result.underwritingMode !== 'business_and_building_clean_exit' ? (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="bov-monthly-rent"
                      className="flex items-center justify-between text-xs font-bold text-[#0A1628]"
                    >
                      <span>4. Monthly Base Rent + NNN</span>
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          liveRentToGrossPct > 25
                            ? 'text-red-700 font-bold'
                            : liveRentToGrossPct > 20
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {input.annualGrossRevenue > 0 && input.annualRent > 0
                          ? `${liveRentToGrossPct.toFixed(1)}% of gross`
                          : 'Enter monthly rent'}
                      </span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                        $
                      </span>
                      <EditableNumericInput
                        id="bov-monthly-rent"
                        formatCommas
                        rejectNegativeInline
                        selectAllOnFocus={result.isExample}
                        placeholder="Enter monthly rent (e.g. 3,200)"
                        value={monthlyRentDisplay !== 0 ? monthlyRentDisplay : null}
                        onValueChange={(v) => patchInput('annualRent', v !== null ? v * 12 : 0)}
                        className={`w-full h-11 pl-7 pr-14 rounded-lg border focus:ring-2 font-mono text-sm font-bold text-[#0A1628] placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal tabular-nums ${
                          input.annualRent < 0 ||
                          (input.annualGrossRevenue > 0 && input.annualRent >= input.annualGrossRevenue)
                            ? 'border-red-500 bg-red-50/60 focus:border-red-600 focus:ring-red-200'
                            : 'border-slate-300 focus:border-[#0A1628] focus:ring-[#C8A661]/40'
                        }`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono">
                        / mo
                      </span>
                    </div>
                    {input.annualRent < 0 && (
                      <p className="text-[11px] font-semibold text-red-700" role="alert">
                        Monthly rent cannot be negative. Enter a positive rent figure.
                      </p>
                    )}
                    {input.annualGrossRevenue > 0 && input.annualRent >= input.annualGrossRevenue && (
                      <p className="text-[11px] font-semibold text-red-700" role="alert">
                        Annual rent ({fmtUsd(input.annualRent)}/yr) meets or exceeds gross revenue ({fmtUsd(input.annualGrossRevenue)}/yr).
                      </p>
                    )}
                  </div>

                  {result.underwritingMode === 'buyer_underwriting' && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100">
                      <label
                        htmlFor="bov-buyer-asking-price"
                        className="flex items-center justify-between text-xs font-bold text-[#0A1628]"
                      >
                        <span>5. Asking Price (Required for Buyer Mode)</span>
                        <span className="text-[11px] font-normal text-slate-500">
                          Never estimated
                        </span>
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                          $
                        </span>
                        <EditableNumericInput
                          id="bov-buyer-asking-price"
                          data-testid="bov-buyer-asking-input"
                          formatCommas
                          placeholder="Enter listing asking price"
                          value={input.buyerAskingPrice ?? null}
                          onValueChange={(v) =>
                            patchInput('buyerAskingPrice', v && v > 0 ? v : undefined)
                          }
                          className="w-full h-11 pl-7 pr-3 rounded-lg border border-slate-300 focus:border-[#0A1628] focus:ring-2 focus:ring-[#C8A661]/40 font-mono text-sm font-bold text-[#0A1628] placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal tabular-nums"
                        />
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3 p-3.5 rounded-lg bg-amber-50/70 border border-[#C8A661]/50">
                  <div className="text-[11px] font-extrabold text-[#0A1628]">
                    4. Business + Building Clean Exit (Separate Buckets · Zero Rent Double-Count)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="bov-core-market-rent"
                        className="block text-[11px] font-bold text-[#0A1628]"
                      >
                        Market Rent Basis ($/mo)
                      </label>
                      <EditableNumericInput
                        id="bov-core-market-rent"
                        data-testid="bov-core-market-rent"
                        formatCommas
                        rejectNegativeInline
                        placeholder="e.g. 5,000"
                        value={
                          (input.marketRentAnnual ?? 0) !== 0
                            ? Math.round((input.marketRentAnnual ?? 0) / 12)
                            : null
                        }
                        onValueChange={(v) => patchInput('marketRentAnnual', v !== null ? v * 12 : 0)}
                        className={`w-full h-10 px-3 rounded-md border bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums ${
                          (input.marketRentAnnual ?? 0) < 0 ? 'border-red-500 bg-red-50/60' : 'border-slate-300'
                        }`}
                      />
                      {(input.marketRentAnnual ?? 0) < 0 && (
                        <p className="text-[10px] font-semibold text-red-700" role="alert">
                          Market rent cannot be negative.
                        </p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="bov-core-bldg-appraisal"
                        className="block text-[11px] font-bold text-[#0A1628]"
                      >
                        Building Appraisal ($ · optional)
                      </label>
                      <EditableNumericInput
                        id="bov-core-bldg-appraisal"
                        data-testid="bov-core-bldg-appraisal"
                        formatCommas
                        rejectNegativeInline
                        placeholder="Not provided (MAI appraisal)"
                        value={input.buildingAppraisedValue ?? null}
                        onValueChange={(v) =>
                          patchInput('buildingAppraisedValue', v !== null && v !== 0 ? v : undefined)
                        }
                        className={`w-full h-10 px-3 rounded-md border bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums ${
                          (input.buildingAppraisedValue ?? 0) < 0 ? 'border-red-500 bg-red-50/60' : 'border-slate-300'
                        }`}
                      />
                      {(input.buildingAppraisedValue ?? 0) < 0 && (
                        <p className="text-[10px] font-semibold text-red-700" role="alert">
                          Building appraisal cannot be negative.
                        </p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="bov-core-re-noi"
                        className="block text-[11px] font-bold text-[#0A1628]"
                      >
                        OR Building Market NNN NOI ($/yr)
                      </label>
                      <EditableNumericInput
                        id="bov-core-re-noi"
                        formatCommas
                        rejectNegativeInline
                        placeholder="Not provided"
                        value={input.realEstateNoiAnnual !== 0 ? input.realEstateNoiAnnual : null}
                        onValueChange={(v) => patchInput('realEstateNoiAnnual', v ?? 0)}
                        className={`w-full h-10 px-3 rounded-md border bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums ${
                          input.realEstateNoiAnnual < 0 ? 'border-red-500 bg-red-50/60' : 'border-slate-300'
                        }`}
                      />
                      {input.realEstateNoiAnnual < 0 && (
                        <p className="text-[10px] font-semibold text-red-700" role="alert">
                          Building NOI cannot be negative.
                        </p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="bov-core-re-cap"
                        className="flex items-center justify-between text-[11px] font-bold text-[#0A1628]"
                      >
                        <span>Local Cap Rate (%)</span>
                        <span className="font-mono text-[#9E7C38] tabular-nums">
                          {result.realEstateValue > 0
                            ? `Bldg ${fmtCompactUsd(result.realEstateValue)}`
                            : 'Not provided'}
                        </span>
                      </label>
                      <EditableNumericInput
                        id="bov-core-re-cap"
                        allowDecimal
                        minVal={3}
                        maxVal={15}
                        emptyWhenZero={false}
                        placeholder="7.5"
                        value={input.realEstateCapRatePct}
                        onValueChange={(v) => {
                          if (v !== null && v > 0) patchInput('realEstateCapRatePct', v);
                        }}
                        className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#C8A661]/30">
                    <div className="space-y-1">
                      <label
                        htmlFor="bov-core-seller-min"
                        className="block text-[11px] font-bold text-[#0A1628]"
                      >
                        Seller Minimum Price ($ · optional)
                      </label>
                      <EditableNumericInput
                        id="bov-core-seller-min"
                        data-testid="bov-core-seller-min"
                        formatCommas
                        placeholder="e.g. 1,000,000"
                        value={input.sellerMinimumPrice ?? null}
                        onValueChange={(v) =>
                          patchInput('sellerMinimumPrice', v && v > 0 ? v : undefined)
                        }
                        className="w-full h-10 px-3 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-5 text-xs font-bold text-[#0A1628] cursor-pointer">
                      <input
                        id="bov-core-no-seller-financing"
                        data-testid="bov-core-no-seller-financing"
                        type="checkbox"
                        checked={input.noSellerFinancing === true}
                        onChange={(e) => patchInput('noSellerFinancing', e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 accent-[#0A1628] shrink-0"
                      />
                      <span>Clean Exit — No Seller Financing</span>
                    </label>
                  </div>
                </div>
              )}

              {/* INPUT SANITY CHECKS PANEL (Rent %, SDE Margin, Rent+SDE>Gross, Pre-Rent Recast) */}
              {result.inputSanityChecks.length > 0 && (
                <div
                  data-testid="bov-input-sanity-checks"
                  className="space-y-2 pt-2 border-t border-slate-100"
                >
                  {result.inputSanityChecks.map((check) => (
                    <div
                      key={check.id}
                      className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                        check.severity === 'danger'
                          ? 'bg-red-50 border-red-200 text-red-950'
                          : check.severity === 'warning'
                            ? 'bg-amber-50 border-amber-200 text-amber-950'
                            : 'bg-sky-50 border-sky-200 text-sky-950'
                      }`}
                    >
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          check.severity === 'danger'
                            ? 'text-red-600'
                            : check.severity === 'warning'
                              ? 'text-amber-600'
                              : 'text-sky-600'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold">{check.title}:</span>{' '}
                        <span className="leading-snug">{check.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {workspaceMode === 'simple' ? (
            <div
              data-testid="bov-simple-deep-invite"
              className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#0A1628]">
                    Want to raise confidence or upload proof?
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Current confidence is{' '}
                    <strong className="text-[#0A1628]">
                      {result.explainableConfidence.scorePct}% ({result.explainableConfidence.tierLabel})
                    </strong>
                    {result.explainableConfidence.whatWouldMakeThisStronger.length > 0
                      ? ` with ${result.explainableConfidence.whatWouldMakeThisStronger.length} optional verification boxes open.`
                      : '.'}{' '}
                    Switch to Deep Due Diligence to upload P&amp;Ls, paste a listing, enter water bills,
                    fine-tune machines, or run the 10-year SBA model.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openDeepDueDiligence()}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#0A1628]/20 bg-white hover:border-[#0A1628] text-xs font-bold text-[#0A1628] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Open Deep Due Diligence</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              {/* Block C: Optional Verification & Audit Boxes (Red/Amber when blank, analysis runs without them) */}
              <BovOptionalAuditPanel
                input={input}
                underwritingMode={result.underwritingMode}
                boxCredits={result.explainableConfidence.boxCredits}
                onPatchInput={patchInput}
                onPatchOptional={patchOptionalAudit}
              />

              {/* COLLAPSIBLE ACCORDION: Fine-Tune Store Details & Pre-Listing Levers (Collapsed by default) */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <button
                  type="button"
                  data-testid="bov-toggle-advanced-levers"
                  aria-expanded={advancedLeversOpen}
                  onClick={() => setAdvancedLeversOpen((prev) => !prev)}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <SlidersHorizontal
                  className="w-4 h-4 text-[#1B7A78] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-[#0A1628]">
                    Fine-Tune Store Details &amp; Pre-Listing Levers
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {leversSummaryText}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1D3461] whitespace-nowrap shrink-0">
                <span>{advancedLeversOpen ? 'Hide' : 'Customize'}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${advancedLeversOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </span>
            </button>

            {advancedLeversOpen && (
              <div className="px-5 pb-5 pt-4 border-t border-slate-100 space-y-4">
                {/* Owned Real Estate Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0A1628]">
                    Property Ownership Structure
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={input.dealStructure === 'business_and_real_estate'}
                    data-testid="bov-real-estate-toggle"
                    onClick={() =>
                      patchInput(
                        'dealStructure',
                        input.dealStructure === 'business_and_real_estate'
                          ? 'business_only'
                          : 'business_and_real_estate'
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                      input.dealStructure === 'business_and_real_estate'
                        ? 'bg-[#0A1628] text-[#E5C989] border-[#0A1628]'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-[#0A1628]'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Real Estate Included</span>
                    <span
                      className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                        input.dealStructure === 'business_and_real_estate'
                          ? 'bg-[#C8A661] text-[#0A1628]'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {input.dealStructure === 'business_and_real_estate' ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>

                {/* Real Estate NOI + Cap Rate Inline Drawer (Only When Toggled ON) */}
                {input.dealStructure === 'business_and_real_estate' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-amber-50/70 border border-[#C8A661]/50">
                    <div className="space-y-1">
                      <label
                        htmlFor="bov-re-noi"
                        className="block text-[11px] font-bold text-[#0A1628]"
                      >
                        Property Market NOI ($/yr)
                      </label>
                      <EditableNumericInput
                        id="bov-re-noi"
                        formatCommas
                        placeholder="Not provided"
                        value={input.realEstateNoiAnnual > 0 ? input.realEstateNoiAnnual : null}
                        onValueChange={(v) => patchInput('realEstateNoiAnnual', v && v > 0 ? v : 0)}
                        className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="bov-re-cap"
                        className="flex items-center justify-between text-[11px] font-bold text-[#0A1628]"
                      >
                        <span>Local Cap Rate (%)</span>
                        <span className="font-mono text-[#9E7C38] tabular-nums">
                          RE Value: {fmtUsd(result.realEstateValue)}
                        </span>
                      </label>
                      <EditableNumericInput
                        id="bov-re-cap"
                        allowDecimal
                        minVal={3}
                        maxVal={15}
                        emptyWhenZero={false}
                        placeholder="7.5"
                        value={input.realEstateCapRatePct}
                        onValueChange={(v) => {
                          if (v !== null && v > 0) patchInput('realEstateCapRatePct', v);
                        }}
                        className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </div>
                  </div>
                )}

                {/* Control 1: Equipment Fleet Age, Machine Count & 200G+ Mix */}
                <div
                  className={`rounded-lg border p-3.5 space-y-2.5 ${
                    fleetAgeConfirmed ? 'bg-[#F8FAFC] border-slate-200' : 'bg-red-50/40 border-red-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#0A1628]">
                    <span className="inline-flex items-center gap-1.5">
                      <span>Equipment Fleet Age</span>
                      {!fleetAgeConfirmed && (
                        <span className="px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-[9px] font-mono font-bold text-red-800 uppercase">
                          Not provided
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <label htmlFor="bov-total-machines" className="text-slate-500 font-medium">
                        Machines:
                      </label>
                      <EditableNumericInput
                        id="bov-total-machines"
                        maxVal={300}
                        placeholder="—"
                        value={input.totalMachines && input.totalMachines > 0 ? input.totalMachines : null}
                        onValueChange={(v) =>
                          patchInput('totalMachines', v && v > 0 ? Math.min(300, Math.round(v)) : undefined)
                        }
                        className="w-16 h-7 px-2 rounded border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                      <span className="font-mono text-[#1B7A78] tabular-nums">
                        200G+: {highSpeedConfirmed ? `${input.highSpeed200GMixPct}%` : 'Not provided'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {EQUIPMENT_AGE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => patchInput('equipmentAgeBand', opt.value)}
                        className={`py-1.5 px-2 rounded text-[11px] font-bold border transition-colors cursor-pointer min-w-0 ${
                          fleetAgeConfirmed && input.equipmentAgeBand === opt.value
                            ? 'bg-[#0A1628] text-white border-[#0A1628]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#C8A661]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="pt-1 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={highSpeedConfirmed ? 'text-slate-600 font-semibold' : 'text-red-700 font-semibold'}>
                        {highSpeedConfirmed
                          ? `200G+ high-speed washers: ${input.highSpeed200GMixPct}%`
                          : '200G+ high-speed mix: Not provided (drag slider to enter)'}
                      </span>
                      {highSpeedConfirmed && (
                        <button
                          type="button"
                          onClick={() =>
                            setInput((prev) => ({
                              ...prev,
                              highSpeed200GMixPct: 0,
                              highSpeedMixConfirmed: false,
                            }))
                          }
                          className="text-[10px] font-bold text-slate-500 hover:text-red-700 underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      aria-label="High-speed 200G+ washer mix percentage"
                      value={highSpeedConfirmed ? input.highSpeed200GMixPct : 0}
                      onChange={(e) => patchInput('highSpeed200GMixPct', Number(e.target.value))}
                      className={`w-full accent-[#1B7A78] cursor-pointer ${highSpeedConfirmed ? '' : 'opacity-45'}`}
                    />
                  </div>
                </div>

                {/* Control 2: Weekly Owner Hours */}
                <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#0A1628]">
                    <span className="inline-flex items-center gap-1.5">
                      <span>Weekly Owner Hours</span>
                      {!ownerHoursConfirmed && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[9px] font-mono font-bold text-amber-950 uppercase">
                          ASSUMED
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-xs text-[#0A1628] tabular-nums">
                      {input.ownerWeeklyHours} hrs/wk ·{' '}
                      <span className="text-[#1B7A78]">{ownerInvolvementLabel}</span>
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    aria-label="Weekly owner hours worked"
                    value={input.ownerWeeklyHours}
                    onChange={(e) => patchInput('ownerWeeklyHours', Number(e.target.value))}
                    className="w-full accent-[#0A1628] cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>0h Absentee</span>
                    <span>12h Semi</span>
                    <span>30h+ Operator</span>
                  </div>
                </div>

                {/* Control 3: Revenue & Utility Verification */}
                <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0A1628] inline-flex items-center gap-1.5">
                      <span>Utility &amp; Revenue Verification</span>
                      {!verificationConfirmed && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[9px] font-mono font-bold text-amber-950 uppercase">
                          ASSUMED
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <label htmlFor="bov-annual-utilities" className="text-slate-500 font-medium">
                        Utilities/yr:
                      </label>
                      <EditableNumericInput
                        id="bov-annual-utilities"
                        formatCommas
                        placeholder="Not provided"
                        value={input.annualUtilities > 0 ? input.annualUtilities : null}
                        onValueChange={(v) => patchInput('annualUtilities', v && v > 0 ? v : 0)}
                        className="w-24 h-7 px-2 rounded border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                      <span className="font-mono text-slate-500 tabular-nums">
                        {input.annualUtilities > 0 ? `(${utilitiesPctDisplay}%)` : '(Not provided)'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {VERIFICATION_OPTIONS.map((opt) => {
                      const active = input.revenueVerification === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => patchInput('revenueVerification', opt.value)}
                          className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0A1628] text-white border-[#0A1628]'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-[#C8A661]'
                          }`}
                        >
                          <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                          <div
                            className={`text-[10px] mt-0.5 ${
                              active ? 'text-[#E5C989]' : 'text-slate-500'
                            }`}
                          >
                            {opt.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-[11px] text-slate-700">
                    <div className="min-w-0">
                      <strong className="text-[#0A1628]">
                        Does reported SDE already deduct repairs &amp; parts?
                      </strong>
                      {!repairsConfirmed && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[9px] font-mono font-bold text-amber-950 uppercase">
                          ASSUMED: YES — CONFIRM
                        </span>
                      )}
                      <span className="block text-[10px] text-slate-500">
                        Select &ldquo;No&rdquo; if maintenance is excluded (applies 6% parts &amp; repairs reserve).
                      </span>
                    </div>
                    <div className="inline-flex rounded-md border border-slate-300 overflow-hidden shrink-0" role="radiogroup" aria-label="Repairs already included in SDE">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={repairsConfirmed && input.repairsAlreadyInPnl !== false}
                        onClick={() => patchInput('repairsAlreadyInPnl', true)}
                        className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                          repairsConfirmed && input.repairsAlreadyInPnl !== false
                            ? 'bg-[#0A1628] text-white'
                            : 'bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={repairsConfirmed && input.repairsAlreadyInPnl === false}
                        onClick={() => patchInput('repairsAlreadyInPnl', false)}
                        className={`px-2.5 py-1 text-[11px] font-bold border-l border-slate-300 cursor-pointer transition-colors ${
                          repairsConfirmed && input.repairsAlreadyInPnl === false
                            ? 'bg-[#0A1628] text-white'
                            : 'bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        No (−6%)
                      </button>
                    </div>
                  </div>
                  <label className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-[11px] text-slate-700 cursor-pointer">
                    <span>
                      <strong className="text-[#0A1628]">Lender confirmed an SBA rural location</strong>
                      <span className="block text-[10px] text-slate-500">
                        SBA waives the upfront guaranty fee on 7(a) loans of $700,000 or less in rural areas
                        (FY2027). SBA decides rural status from the address, so turn this on only after the
                        lender confirms.
                      </span>
                      {matchedEnrichment?.signals.catchment.outsideCensusUrbanArea === true && (
                        <span className="block text-[10px] font-semibold text-[#1B7A78] mt-0.5">
                          This address is outside every 2020 Census urban area, so it may qualify. Ask the lender.
                        </span>
                      )}
                      {matchedEnrichment?.signals.catchment.outsideCensusUrbanArea === false &&
                        matchedEnrichment.signals.catchment.censusUrbanAreaName && (
                          <span className="block text-[10px] text-slate-500 mt-0.5">
                            Census places this address in the {matchedEnrichment.signals.catchment.censusUrbanAreaName}, so
                            the waiver is unlikely.
                          </span>
                        )}
                    </span>
                    <input
                      type="checkbox"
                      checked={input.sbaRuralFeeWaiver === true}
                      onChange={(e) => patchInput('sbaRuralFeeWaiver', e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-[#0A1628] shrink-0"
                    />
                  </label>
                </div>

                {/* Control 3B: Lender Proof — Municipal Water CCF Physics & IRS Tax / Card Tie-Out */}
                <div
                  data-testid="bov-lender-proof-audit"
                  className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0A1628] inline-flex items-center gap-1.5">
                      <Droplets className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                      <span>Lender Proof: Water Meter CCF, IRS Tax Return &amp; Card Tie-Out</span>
                    </span>
                    <span className="text-[10px] font-mono font-bold text-[#1B7A78] tabular-nums">
                      Spread: ±{result.confidenceSpreadPct}%
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-slate-600">
                        Monthly Water Usage (CCF · 1 CCF = 748 gal)
                      </span>
                      <EditableNumericInput
                        id="bov-monthly-water-ccf"
                        allowDecimal
                        maxVal={20000}
                        placeholder="e.g. 210"
                        value={input.monthlyWaterCcf && input.monthlyWaterCcf > 0 ? input.monthlyWaterCcf : null}
                        onValueChange={(v) => patchInput('monthlyWaterCcf', v && v > 0 ? v : undefined)}
                        className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-slate-600">
                        Avg Wash Vend ($/load · optional)
                      </span>
                      <EditableNumericInput
                        id="bov-avg-wash-vend"
                        allowDecimal
                        maxVal={25}
                        placeholder="e.g. 4.75"
                        value={input.averageWashVendUsd && input.averageWashVendUsd > 0 ? input.averageWashVendUsd : null}
                        onValueChange={(v) => patchInput('averageWashVendUsd', v && v > 0 ? v : undefined)}
                        className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-slate-600">
                        IRS Tax Return Gross (Sched C / 1120-S / yr)
                      </span>
                      <EditableNumericInput
                        id="bov-tax-return-gross"
                        formatCommas
                        placeholder="e.g. 350,000"
                        value={input.taxReturnGrossAnnual ?? null}
                        onValueChange={(v) => patchInput('taxReturnGrossAnnual', v && v > 0 ? v : undefined)}
                        className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-slate-600">
                        Card Processor Deposits (Nayax / CCI / yr)
                      </span>
                      <EditableNumericInput
                        id="bov-card-processor-deposits"
                        formatCommas
                        placeholder="e.g. 265,000"
                        value={input.cardProcessorAnnualDeposits ?? null}
                        onValueChange={(v) =>
                          patchInput('cardProcessorAnnualDeposits', v && v > 0 ? v : undefined)
                        }
                        className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </label>
                  </div>

                  {result.waterPhysicsAudit && (
                    <div
                      data-testid="bov-water-physics-readout"
                      className={`rounded-md border px-3 py-2 text-[11px] space-y-1 ${
                        result.waterPhysicsAudit.status === 'verified_match'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                          : result.waterPhysicsAudit.status === 'overstated_revenue_risk'
                            ? 'bg-red-50 border-red-200 text-red-950'
                            : 'bg-amber-50 border-amber-200 text-amber-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                        <span>
                          Water-Meter Physics: {result.waterPhysicsAudit.verifiedTurnsPerDay} TPD · Implied{' '}
                          {fmtUsd(result.waterPhysicsAudit.impliedAnnualGrossUsd)}/yr
                        </span>
                        <span className="font-mono tabular-nums">
                          {result.waterPhysicsAudit.variancePct >= 0 ? '+' : ''}
                          {result.waterPhysicsAudit.variancePct}% vs Claimed
                        </span>
                      </div>
                      <p className="leading-snug opacity-90">{result.waterPhysicsAudit.summary}</p>
                    </div>
                  )}

                  {result.taxCardTieOut && (
                    <div
                      data-testid="bov-tax-card-readout"
                      className={`rounded-md border px-3 py-2 text-[11px] space-y-1 ${
                        result.taxCardTieOut.status === 'lender_verified'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                          : result.taxCardTieOut.status === 'discrepancy_flagged'
                            ? 'bg-red-50 border-red-200 text-red-950'
                            : 'bg-amber-50 border-amber-200 text-amber-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                        <span className="inline-flex items-center gap-1">
                          <Receipt className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>IRS Tax &amp; Card-Processor Audit</span>
                        </span>
                        {result.taxCardTieOut.cardShareOfGrossPct !== null && (
                          <span className="font-mono tabular-nums">
                            {result.taxCardTieOut.cardShareOfGrossPct}% Card-Verified
                          </span>
                        )}
                      </div>
                      <p className="leading-snug opacity-90">{result.taxCardTieOut.summary}</p>
                    </div>
                  )}
                </div>

                {/* Control 4: Pre-Listing Vend, WDF & Lease Levers */}
                <div
                  data-testid="bov-hud-upside-simulator"
                  className="rounded-lg border border-slate-200 overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-[#0F1E36] text-white flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-bold text-[#C8A661]">
                        HUD SAFMR + Census Pricing Power
                      </div>
                      <h3 className="text-xs font-extrabold text-white">
                        Pre-Listing Vend, WDF &amp; Lease Levers
                      </h3>
                    </div>
                    <div className="text-[11px] font-mono text-slate-300 tabular-nums text-right">
                      2BR FMR:{' '}
                      <strong className="text-[#E5C989]">
                        ${result.upsideSimulator.hudTwoBrFmrUsed.toLocaleString()}/mo
                      </strong>
                    </div>
                  </div>

                  <div className="p-3 space-y-2 bg-[#F8FAFC]">
                    <div className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[10px] text-amber-950 leading-snug">
                      <strong>ASSUMPTION (unchecked by default):</strong> Check any lever below to run a what-if model. Do not stack simulator levers on top of the Pre-Listing Fixes ledger on the right.
                    </div>
                    {result.upsideSimulator.levers.map((lever) => {
                      const checked = lever.applicable && selectedUpsideIds.includes(lever.id);
                      return (
                        <label
                          key={lever.id}
                          className={`flex items-start justify-between gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                            !lever.applicable
                              ? 'bg-slate-50 border-slate-200 opacity-70 cursor-not-allowed'
                              : checked
                                ? 'bg-white border-emerald-500/70 cursor-pointer'
                                : 'bg-white border-slate-200 hover:border-[#C8A661] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <input
                              type="checkbox"
                              disabled={!lever.applicable}
                              checked={checked}
                              onChange={() => toggleUpsideLever(lever.id)}
                              className="mt-1 h-4 w-4 rounded border-slate-300 accent-[#0A1628] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-[#0A1628]">
                                {lever.label}
                              </div>
                              <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                                {lever.subtitle}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0 font-mono tabular-nums">
                            <div className="text-[11px] font-bold text-[#1B7A78] whitespace-nowrap">
                              {lever.annualSdeLiftUsd > 0
                                ? `+${fmtCompactUsd(lever.annualSdeLiftUsd)}/yr`
                                : 'Multiple'}
                            </div>
                            <div className="text-xs font-extrabold text-emerald-700 whitespace-nowrap">
                              {lever.applicable
                                ? `+${fmtCompactUsd(lever.exitPriceLiftUsd)}`
                                : 'Secured'}
                            </div>
                          </div>
                        </label>
                      );
                    })}

                    <div className="rounded-lg bg-[#0A1628] text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-300">
                        Selected Uplift ({activeUpsideTotals.count})
                      </span>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <strong className="text-[#E5C989]">
                          +{fmtCompactUsd(activeUpsideTotals.annualSdeLiftUsd)}/yr
                        </strong>
                        <strong className="text-emerald-300">
                          +{fmtUsd(activeUpsideTotals.exitPriceLiftUsd)} Exit
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
            </>
          )}
        </div>

        {/* RIGHT COLUMN (7 cols, Sticky): Decisive BOV Gauge Card */}
        <div className="lg:col-span-7 lg:sticky lg:top-20 space-y-5 min-w-0">
          {/* 1. DECISIVE BOV GAUGE CARD */}
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-sm overflow-hidden">
            {/* Dark Institutional Valuation Header */}
            <div className="bg-gradient-to-b from-[#13253F] to-[#0A1628] text-white p-6 sm:p-7 space-y-5">
              {result.isExample && (
                <div
                  data-testid="bov-example-banner"
                  className="rounded-lg bg-amber-500/15 border border-amber-400/50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
                >
                  <span>
                    <strong className="uppercase tracking-wider text-amber-300">EXAMPLE STORE:</strong>{' '}
                    {(result.exampleLabel || 'Sample Laundromat').replace(/^EXAMPLE\s*[:—-]\s*/i, '')} — every figure below is sample data, not your store.
                  </span>
                  <button
                    type="button"
                    data-testid="bov-banner-clear-example-btn"
                    onClick={handleClearForNewStore}
                    className="px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-[#0A1628] text-[11px] font-extrabold cursor-pointer shrink-0"
                  >
                    Clear example &amp; enter my store
                  </button>
                </div>
              )}

              {accessStatus &&
                (accessStatus.status === 'grace' || accessStatus.status === 'quota_reached') && (
                  <div
                    data-testid="bov-quota-grace-banner"
                    className="rounded-lg bg-sky-500/15 border border-sky-400/45 px-3.5 py-2.5 space-y-2 text-xs text-sky-100"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong className="uppercase tracking-wider text-sky-200">
                          {accessStatus.status === 'grace'
                            ? 'GRACE RUN ACTIVE:'
                            : 'DAILY FREE LIMIT REACHED:'}
                        </strong>{' '}
                        {accessStatus.notice}
                      </span>
                      <a
                        href={accessStatus.nickContact.mailtoHref}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-[11px] font-extrabold shrink-0"
                      >
                        <Mail className="w-3 h-3" aria-hidden="true" />
                        <span>Email Nick ({accessStatus.nickContact.email})</span>
                      </a>
                    </div>
                    {accessStatus.emailCaptureAvailable && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="email"
                          value={unlockEmailInput}
                          onChange={(e) => setUnlockEmailInput(e.target.value)}
                          placeholder="Enter email for 5 more free store runs today..."
                          aria-label="Email address to unlock additional daily runs"
                          className="flex-1 min-w-[200px] h-8 px-2.5 rounded bg-[#0A1628]/80 border border-sky-300/40 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#C8A661]"
                        />
                        <button
                          type="button"
                          disabled={unlockSubmitting || !unlockEmailInput.trim()}
                          title={
                            !unlockEmailInput.trim()
                              ? 'Enter your email address to unlock 5 extra daily runs'
                              : 'Unlock 5 more store runs today'
                          }
                          onClick={() => void handleUnlockExtraRuns()}
                          className="h-8 px-3 rounded bg-white text-[#0A1628] hover:bg-slate-100 disabled:opacity-50 text-[11px] font-extrabold cursor-pointer disabled:cursor-not-allowed"
                        >
                          {unlockSubmitting ? 'Unlocking...' : 'Unlock 5 More Runs'}
                        </button>
                      </div>
                    )}
                    {unlockFeedback && (
                      <div className="text-[11px] text-emerald-200 font-semibold">{unlockFeedback}</div>
                    )}
                  </div>
                )}

              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <div className="text-sm font-semibold text-white inline-flex items-center gap-1.5">
                      <span>{result.isExample ? 'Example valuation' : 'Your valuation'}</span>
                      {result.isExample && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#0A1628] text-[10px] font-mono font-extrabold uppercase">
                          EXAMPLE
                        </span>
                      )}
                      {!result.isExample &&
                        figuresSettled &&
                        input.locationQuery.trim().length >= 3 &&
                        result.canonicalMarket.liveProvidersCount === 0 && (
                          <span
                            data-testid="bov-benchmark-estimate-badge"
                            className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-mono font-bold uppercase"
                          >
                            BENCHMARK ESTIMATE (0 live sources)
                          </span>
                        )}
                    </div>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span
                      data-testid="bov-active-mode-badge"
                      className="text-xs font-semibold text-[#E5C989]"
                    >
                      {result.underwritingModeLabel}
                    </span>
                    {result.valuationReady && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span
                          data-testid="bov-revenue-proof-badge"
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold uppercase ${
                            result.revenueProofStatus === 'PROVEN'
                              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                              : result.revenueProofStatus === 'PARTIALLY_PROVEN'
                                ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                                : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                          }`}
                        >
                          {result.revenueProofLabel}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    {!input.locationQuery.trim()
                      ? 'No address entered'
                      : matchedEnrichment?.formattedAddress || result.locationLabel}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs shrink-0">
                  <span
                    data-testid="bov-cleanbi-grade"
                    className="font-bold text-[#E5C989] tabular-nums whitespace-nowrap"
                  >
                    {enrichmentPending
                      ? 'CLEANBI™ Loading...'
                      : !result.cleanbiGradeReady || result.canonicalMarket.cleanbiScore === 0
                        ? result.canonicalMarket.cleanbiGradeLabel
                        : `CLEANBI™ ${result.canonicalMarket.cleanbiGrade} (${result.canonicalMarket.cleanbiScore})`}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span
                    data-testid="bov-confidence-badge"
                    className="font-semibold text-slate-200 tabular-nums whitespace-nowrap"
                  >
                    Confidence {result.explainableConfidence.scorePct}% ({result.explainableConfidence.tierLabel})
                  </span>
                  {figuresSettled && result.valuationReady && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${sbaBadgeClass}`}
                      >
                        {result.sbaBankabilityStatus} ({result.sbaBankabilityScore}/100)
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Canonical Market Telemetry Strip (single source of truth across all surfaces) */}
              <div
                data-testid="bov-canonical-market-strip"
                className="rounded-lg bg-black/25 ring-1 ring-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Rivals:{' '}
                    <strong className="font-mono text-white tabular-nums">
                      {enrichmentPending
                        ? 'Scanning nearby competitors...'
                        : result.canonicalMarket.rivalsRadiusStory}
                    </strong>
                  </span>
                  <span>
                    Multiple Band:{' '}
                    <strong className="font-mono text-[#E5C989] tabular-nums">
                      {!result.valuationReady
                        ? `— (enter ${formatMissingCoreInputsPrompt(result.readiness.missingFields)})`
                        : enrichmentPending
                          ? 'Settling...'
                          : result.canonicalMarket.multipleBandLabel === '—'
                            ? `— (enter ${formatMissingCoreInputsPrompt(result.readiness.missingFields)})`
                            : result.canonicalMarket.multipleBandLabel}
                    </strong>
                  </span>
                </div>
                <div className="font-mono tabular-nums text-slate-400">
                  {enrichmentPending
                    ? 'Loading live data...'
                    : `${result.canonicalMarket.liveProvidersCount}/${result.canonicalMarket.totalProvidersChecked} sources live · ${localDataTimestampLabel}`}
                </div>
              </div>

              {/* Confidence attribution: any active confidence cut is named in
                  plain English right under the headline badge, so a reduced
                  score is never an unexplained contradiction. */}
              {result.valuationReady && confidenceCutItems.length > 0 && (
                <div
                  data-testid="bov-confidence-attribution"
                  className="text-[11px] text-amber-200/90 leading-relaxed"
                >
                  {confidenceCutItems.map((item) => (
                    <div key={item.id}>
                      Confidence cut −{item.impactPct}%: {item.plainEnglishWhy}
                    </div>
                  ))}
                </div>
              )}

              {!result.valuationReady && result.canonicalMarket.locationBenchmarkNote && (
                <div
                  data-testid="bov-location-benchmark-note"
                  className="text-[11px] text-amber-200/90 leading-relaxed"
                >
                  {result.canonicalMarket.locationBenchmarkNote}
                </div>
              )}

              {figuresSettled &&
                (result.canonicalMarket.sourceCoverageNote ||
                  result.canonicalMarket.sourceDisagreementNote) && (
                <div className="text-[11px] text-slate-300/90 leading-relaxed">
                  {result.canonicalMarket.sourceCoverageNote}
                  {result.canonicalMarket.sourceDisagreementNote &&
                  !result.canonicalMarket.sourceDisagreementNote.includes('remaining factors use state benchmarks')
                    ? ` ${result.canonicalMarket.sourceDisagreementNote}`
                    : ''}
                </div>
              )}

              {!result.valuationReady ? (
                <div
                  data-testid="bov-valuation-gated"
                  className="rounded-xl bg-black/30 border border-amber-500/40 p-6 text-center space-y-3"
                >
                  <div className="text-xl font-extrabold text-white">
                    Enter this store&apos;s numbers to value it
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-lg mx-auto leading-relaxed">
                    We cleared all example financials so you never quote the wrong store&apos;s
                    value. Valuation, SBA financing limit, DSCR, fixes dollar impact, LOI language,
                    and exports stay locked until you enter this store&apos;s required numbers on the
                    left. Optional audit boxes stay blank until you add them.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {result.readiness.missingFields.map((item) => {
                      const label =
                        item === 'annualGrossRevenue'
                          ? 'Annual Gross Revenue'
                          : item === 'sellerReportedSde'
                            ? 'Annual Net / SDE'
                            : item === 'annualRent'
                              ? 'Monthly / Annual Rent'
                              : item === 'buyerAskingPrice'
                                ? 'Asking Price (Buyer Mode)'
                                : item === 'realEstateNoiAnnual'
                                  ? 'Market Rent / Building NOI / Appraisal'
                                  : 'Store Address';
                      return (
                        <span
                          key={item}
                          className="rounded-md bg-amber-500/15 border border-amber-400/40 px-2.5 py-1 text-xs font-semibold text-amber-200"
                        >
                          Missing: {label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : enrichmentPending ? (
                <div
                  data-testid="bov-valuation-settling"
                  className="rounded-xl bg-black/30 border border-white/15 p-8 flex flex-col items-center text-center space-y-3"
                >
                  <WasherLoader size="medium" announce={false} className="wbh2-on-dark" />
                  <div className="text-base font-extrabold text-white">
                    Pulling live market data for this store…
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-md leading-relaxed">
                    Census, HUD, competitor and utility sources are still streaming in. Your
                    valuation appears the moment they settle — we never show a half-loaded
                    number as if it were final.
                  </p>
                </div>
              ) : (
                <>
                  {/* Clean Exit Separate Buckets Strip (Zero Rent Double-Count) */}
                  {result.underwritingMode === 'business_and_building_clean_exit' && (
                    <div
                      data-testid="bov-clean-exit-buckets"
                      className="rounded-xl bg-black/30 border border-[#C8A661]/45 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Bucket 1 — Business Only
                        </div>
                        <div className="text-lg font-extrabold font-mono text-white tabular-nums">
                          {fmtUsd(result.businessValueTarget)}
                        </div>
                        <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                          {fmtUsd(result.businessValueLow)}–{fmtUsd(result.businessValueHigh)} · {result.canonicalMarket.multipleBandLabel}
                        </div>
                      </div>
                      <div className="space-y-0.5 border-t sm:border-t-0 sm:border-l border-white/10 pt-2 sm:pt-0 sm:pl-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#E5C989]">
                          Bucket 2 — Building / Real Estate
                        </div>
                        <div className="text-lg font-extrabold font-mono text-[#E5C989] tabular-nums">
                          {result.realEstateValue > 0 ? fmtUsd(result.realEstateValue) : 'Not provided'}
                        </div>
                        <div className="text-[11px] text-slate-300">
                          {result.realEstateValue > 0
                            ? 'Separate from business SDE (no double-count)'
                            : 'Enter MAI appraisal or NNN NOI to value building'}
                        </div>
                      </div>
                      <div className="space-y-0.5 border-t sm:border-t-0 sm:border-l border-white/10 pt-2 sm:pt-0 sm:pl-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Seller Exit Terms
                        </div>
                        <div className="text-sm font-extrabold font-mono text-white tabular-nums">
                          {input.sellerMinimumPrice && input.sellerMinimumPrice > 0
                            ? `Min ${fmtUsd(input.sellerMinimumPrice)}`
                            : 'No minimum entered'}
                        </div>
                        <div className="text-[11px] text-slate-300">
                          {input.noSellerFinancing
                            ? 'Clean exit — no seller financing'
                            : 'Financing terms: Not specified'}
                        </div>
                      </div>
                    </div>
                  )}

                  <div
                    className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-6 sm:gap-8 items-center"
                    data-testid="bov-price-gauge"
                  >
                    <div className="space-y-4" data-testid="bov-asis-target" data-value={result.asIsTarget}>
                      <ValuePorthole
                        asIsLow={result.asIsLow}
                        asIsTarget={result.asIsTarget}
                        asIsHigh={result.asIsHigh}
                        exitTarget={result.exitOptimizedTarget}
                        sbaCeiling={result.dscrMathAudit.loanAmountUsd}
                        className="mx-auto max-w-[280px]"
                      />
                      <ValuePortholeLegend
                        sbaCeiling={result.dscrMathAudit.loanAmountUsd}
                        sbaDownPayment={result.dscrMathAudit.downPaymentUsd}
                        sbaDownPaymentPct={result.dscrMathAudit.downPaymentPct}
                        sbaStatutoryCapApplied={Boolean(result.dscrMathAudit.sbaStatutoryCapApplied)}
                        cashFlowSupportNote={
                          result.dscrMathAudit.sbaLimitCappedByValue
                            ? `Cash flow alone could support up to ${fmtUsd(result.dscrMathAudit.dscrSupportablePurchasePriceUsd)} — lender caps at appraised value.`
                            : null
                        }
                      />
                    </div>

                    <dl className="divide-y divide-white/10">
                      <div className="pb-4">
                        <dt className="text-sm text-slate-400">
                          {input.dealStructure === 'business_and_real_estate'
                            ? 'Business component priced at'
                            : 'Priced at'}
                        </dt>
                        <dd className="mt-1 text-3xl sm:text-4xl font-bold tracking-tight text-white">
                          {result.impliedMultiple.toFixed(2)}x
                          <span className="ml-1.5 text-base font-medium text-slate-400">SDE</span>
                        </dd>
                        <dd className="mt-1 text-sm text-slate-400">
                          Times after-rent Recast SDE ({fmtUsd(result.sdeBreakdown.normalizedSde)}/yr) ·{' '}
                          {input.dealStructure === 'business_and_real_estate' && result.realEstateValue > 0
                            ? `Business ±${result.confidenceSpreadPct}% · Total ±${result.totalRangeSpreadPct}% (building held at entered NOI/cap)`
                            : `Range ±${result.confidenceSpreadPct}%`}
                        </dd>
                        {result.rangeDriversNote && (
                          <dd
                            data-testid="bov-range-drivers-note"
                            className="mt-1 text-[11px] text-amber-200/90 leading-snug"
                          >
                            {result.rangeDriversNote}
                          </dd>
                        )}
                        <dd className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-mono tabular-nums">
                          <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-200">
                            Base {result.baseMultiple.toFixed(2)}x
                          </span>
                          {result.modifiers
                            .filter((m) => m.deltaMultiple !== 0)
                            .map((m) => (
                              <span
                                key={m.id}
                                title={m.detail}
                                className={`px-1.5 py-0.5 rounded ${
                                  m.deltaMultiple > 0
                                    ? 'bg-emerald-500/20 text-emerald-200'
                                    : 'bg-red-500/20 text-red-200'
                                }`}
                              >
                                {m.deltaMultiple > 0 ? '+' : ''}
                                {m.deltaMultiple.toFixed(2)}x {m.label.split(' ')[0]}
                              </span>
                            ))}
                        </dd>
                      </div>
                      <div className="py-4">
                        <dt className="text-sm text-slate-400">After the fixes below</dt>
                        <dd
                          data-testid="bov-exit-target"
                          className="mt-1 text-2xl font-bold tracking-tight text-[#2BB5B2]"
                        >
                          {fmtUsd(result.exitOptimizedTarget)}
                        </dd>
                        <dd className="mt-0.5 text-sm text-slate-400">
                          {result.totalEquityUplift > 0
                            ? `+${fmtUsd(result.totalEquityUplift)} vs today${result.fixImpactCapApplied ? ' (capped)' : ''}`
                            : 'Already near the top of its range'}
                        </dd>
                      </div>
                      <div className="pt-4">
                        <dt className="text-sm text-slate-400">
                          SBA 7(a) Financing Limit ({result.dscrMathAudit.sbaStatutoryCapApplied ? '$5M Statutory Cap' : 'Value-Capped'} · {effectiveLtvPct}% LTV)
                        </dt>
                        <dd data-testid="bov-sba-ceiling" className="mt-1 text-2xl font-bold tracking-tight text-white">
                          {fmtUsd(result.dscrMathAudit.loanAmountUsd)} loan
                          <span className="ml-2 text-sm font-medium text-slate-300">
                            + {fmtUsd(result.dscrMathAudit.downPaymentUsd)} down ({result.dscrMathAudit.downPaymentPct}%)
                          </span>
                        </dd>
                        <dd data-testid="bov-dscr-math-detail" className="mt-1 text-xs text-slate-300 leading-snug font-mono tabular-nums">
                          {result.dscrMathAudit.dscr.toFixed(2)}x DSCR · {result.dscrMathAudit.ratePct}% / {result.dscrMathAudit.termYears}yr ={' '}
                          {fmtUsd(result.dscrMathAudit.monthlyPaymentUsd)}/mo ({fmtUsd(result.dscrMathAudit.annualDebtServiceUsd)}/yr) vs {fmtUsd(result.dscrMathAudit.sdeUsedUsd)}/yr SDE
                        </dd>
                        {(result.dscrMathAudit.sbaLimitCappedByValue || result.dscrMathAudit.sbaStatutoryCapApplied) && result.dscrMathAudit.sbaLimitDisplayNote && (
                          <dd className="mt-1 text-[11px] text-amber-200 leading-snug">
                            {result.dscrMathAudit.sbaLimitDisplayNote}
                          </dd>
                        )}
                      </div>
                    </dl>
                  </div>

                  {/* Consultant Offer Ladder Quick Strip (Shown Instantly When Asking Price Is Active) */}
                  {consultantDossier.askingAudit && (
                    <div
                      data-testid="bov-header-asking-strip"
                      className="rounded-lg bg-[#0F1E36] border border-[#C8A661]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-extrabold text-[#E5C989]">
                          Consultant Verdict: {consultantDossier.askingAudit.verdictLabel}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-200">
                          Ask {fmtCompactUsd(consultantDossier.askingAudit.askingPrice)} (
                          {consultantDossier.askingAudit.spreadPct >= 0 ? '+' : ''}
                          {consultantDossier.askingAudit.spreadPct.toFixed(1)}% vs BOV) · Open{' '}
                          <strong className="text-white">
                            {fmtCompactUsd(consultantDossier.offerLadder.openAt.priceUsd)}
                          </strong>{' '}
                          · Target{' '}
                          <strong className="text-emerald-300">
                            {fmtCompactUsd(consultantDossier.offerLadder.target.priceUsd)}
                          </strong>{' '}
                          · Walk{' '}
                          <strong className="text-amber-300">
                            {fmtCompactUsd(consultantDossier.offerLadder.walkAway.priceUsd)}
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openDeepDueDiligence('consultant')}
                        className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Open War Room →
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-300 border-t border-white/10 pt-4">
                    <span>{result.sbaBankabilityHeadline}</span>
                    {result.realEstateValue > 0 && (
                      <span className="text-[#E5C989]">
                        Includes real estate: {fmtCompactUsd(result.realEstateValue)}
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* CRITICAL ALERTS (Rendered Only When Red Flags Are Triggered & Valuation Ready) */}
            {figuresSettled && result.valuationReady && result.alerts.length > 0 && (
              <div className="px-5 sm:px-6 pt-4 space-y-2">
                {result.alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`rounded-lg border px-3.5 py-2.5 flex items-start gap-2.5 text-xs ${
                      alert.severity === 'danger'
                        ? 'bg-red-50 border-red-200 text-red-900'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        alert.severity === 'danger' ? 'text-red-600' : 'text-amber-600'
                      }`}
                      aria-hidden="true"
                    />
                    <div>
                      <span className="font-bold">{alert.title}:</span>{' '}
                      <span>{alert.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* EXPLAINABLE CONFIDENCE + TWO MANDATORY LISTS (What We Used + What Would Make This Stronger) */}
            <div className="px-5 sm:px-6 pt-4">
              <BovExplainableConfidenceCard
                confidence={result.explainableConfidence}
                underwritingModeLabel={result.underwritingModeLabel}
                waterAuditStatusLabel={result.waterAuditStatusLabel}
                waterPhysicsAudit={result.waterPhysicsAudit}
                sourceDisagreementNote={result.canonicalMarket.sourceDisagreementNote}
                enrichmentLoading={enrichmentLoading}
              />
            </div>

            {/* SELLER WALK-AWAY + BUYER MONTHLY SBA PAYMENT ON ONE SCREEN (Low / Mid / High) */}
            {figuresSettled && result.valuationReady && result.walkAwayMath && (
              <div
                data-testid="bov-walkaway-buyer-table"
                className="px-5 sm:px-6 pt-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Scale className="w-4 h-4 text-[#1D3461]" aria-hidden="true" />
                    <h2 className="text-sm font-extrabold text-[#0A1628]">
                      Seller Walk-Away &amp; Buyer Monthly Payment (Low / Mid / High)
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    Payoff {fmtUsd(result.walkAwayMath.loanPayoffUsd)} · {result.walkAwayMath.brokerFeePct}% broker · est. closing
                  </span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#0A1628] text-white font-mono text-[10px] uppercase">
                      <tr>
                        <th className="px-3 py-2">Scenario</th>
                        <th className="px-3 py-2 text-right">Sale Price</th>
                        <th className="px-3 py-2 text-right">Loan Payoff</th>
                        <th className="px-3 py-2 text-right">Broker + Close</th>
                        <th className="px-3 py-2 text-right text-[#E5C989]">Seller Walk-Away</th>
                        <th className="px-3 py-2 text-right">Buyer {result.dscrMathAudit.downPaymentPct}% Down</th>
                        <th className="px-3 py-2 text-right text-emerald-300">Buyer Payment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                      {[
                        {
                          label: 'Low',
                          salePriceUsd: result.walkAwayMath.salePriceLow,
                          loanPayoffUsd: result.walkAwayMath.loanPayoffUsd,
                          brokerFeeUsd: result.walkAwayMath.estimatedBrokerFeeLow,
                          closingCostsUsd: result.walkAwayMath.estimatedClosingCostsLow,
                          netWalkAwayUsd: result.walkAwayMath.netWalkAwayLow,
                          buyerDownPaymentUsd: result.walkAwayMath.buyerDownPaymentLow,
                          buyerMonthlyPaymentUsd: result.walkAwayMath.buyerMonthlyPaymentLow,
                        },
                        {
                          label: 'Mid',
                          salePriceUsd: result.walkAwayMath.salePriceTarget,
                          loanPayoffUsd: result.walkAwayMath.loanPayoffUsd,
                          brokerFeeUsd: result.walkAwayMath.estimatedBrokerFeeAtTarget,
                          closingCostsUsd: result.walkAwayMath.estimatedClosingCostsAtTarget,
                          netWalkAwayUsd: result.walkAwayMath.netWalkAwayTarget,
                          buyerDownPaymentUsd: result.walkAwayMath.buyerDownPaymentTarget,
                          buyerMonthlyPaymentUsd: result.walkAwayMath.buyerMonthlyPaymentTarget,
                        },
                        {
                          label: 'High',
                          salePriceUsd: result.walkAwayMath.salePriceHigh,
                          loanPayoffUsd: result.walkAwayMath.loanPayoffUsd,
                          brokerFeeUsd: result.walkAwayMath.estimatedBrokerFeeHigh,
                          closingCostsUsd: result.walkAwayMath.estimatedClosingCostsHigh,
                          netWalkAwayUsd: result.walkAwayMath.netWalkAwayHigh,
                          buyerDownPaymentUsd: result.walkAwayMath.buyerDownPaymentHigh,
                          buyerMonthlyPaymentUsd: result.walkAwayMath.buyerMonthlyPaymentHigh,
                        },
                      ].map((row) => (
                        <tr
                          key={row.label}
                          className={row.label === 'Mid' ? 'bg-amber-50/60 font-bold' : 'bg-white'}
                        >
                          <td className="px-3 py-2 font-sans font-bold text-[#0A1628]">{row.label}</td>
                          <td className="px-3 py-2 text-right text-[#0A1628]">{fmtUsd(row.salePriceUsd)}</td>
                          <td className="px-3 py-2 text-right text-slate-600">
                            −{fmtUsd(row.loanPayoffUsd)}
                          </td>
                          <td className="px-3 py-2 text-right text-slate-600">
                            −{fmtUsd(row.brokerFeeUsd + row.closingCostsUsd)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-extrabold ${
                              row.netWalkAwayUsd < 0 ? 'text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {row.netWalkAwayUsd < 0
                              ? `−${fmtUsd(Math.abs(row.netWalkAwayUsd))}`
                              : fmtUsd(row.netWalkAwayUsd)}
                          </td>
                          <td className="px-3 py-2 text-right text-slate-700">
                            {fmtUsd(row.buyerDownPaymentUsd)}
                          </td>
                          <td className="px-3 py-2 text-right text-[#0A1628]">
                            {fmtUsd(row.buyerMonthlyPaymentUsd)}/mo
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {result.walkAwayMath.plainEnglishNote} {result.walkAwayMath.closingFeeEstimateNote}
                </p>
              </div>
            )}

            {/* SIDE-BY-SIDE BUSINESS-ONLY vs. BUSINESS+BUILDING STRUCTURE COMPARISON (ONLY when Business+Building is active & building inputs exist) */}
            {workspaceMode === 'deep' &&
              figuresSettled &&
              result.valuationReady &&
              result.sideBySideComparison &&
              result.sideBySideComparison.businessAndBuilding !== null && (
              <div
                data-testid="bov-side-by-side-comparison"
                className="px-5 sm:px-6 pt-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#1D3461]" aria-hidden="true" />
                    <h2 className="text-sm font-extrabold text-[#0A1628]">
                      Business-Only vs. Business + Building (Side-by-Side)
                    </h2>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Active: Business + Building
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {/* Business-Only Column */}
                  <div className="rounded-lg border p-3.5 space-y-2 border-slate-200 bg-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#0A1628]">Business Only (Leased)</span>
                      <span className="font-mono text-[11px] font-bold text-[#1B7A78] tabular-nums">
                        {result.sideBySideComparison.businessOnly.impliedMultiple.toFixed(2)}x SDE
                      </span>
                    </div>
                    <div className="text-xl font-extrabold font-mono text-[#0A1628] tabular-nums">
                      {fmtUsd(result.sideBySideComparison.businessOnly.businessValueTarget)}
                    </div>
                    <div className="space-y-1 text-[11px] text-slate-600 font-mono tabular-nums">
                      <div className="flex justify-between">
                        <span>After-Rent Recast SDE</span>
                        <strong className="text-[#0A1628]">
                          {fmtUsd(result.sideBySideComparison.businessOnly.recastSdeAfterRent)}/yr
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Annual Rent ({result.sideBySideComparison.businessOnly.rentPctOfGross.toFixed(1)}%)</span>
                        <strong className="text-[#0A1628]">
                          {fmtUsd(result.sideBySideComparison.businessOnly.annualRentUsed)}/yr
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Lease · SBA 10-Yr DSCR</span>
                        <strong className="text-[#0A1628]">
                          {result.sideBySideComparison.businessOnly.leaseAssumptionLabel} ·{' '}
                          {result.sideBySideComparison.businessOnly.dscrAtTarget.toFixed(2)}x
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Business + Building Column */}
                  <div className="rounded-lg border p-3.5 space-y-2 border-[#0A1628] bg-amber-50/40">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#0A1628]">Business + Building (Owned)</span>
                      <span className="font-mono text-[11px] font-bold text-[#9E7C38] tabular-nums">
                        {result.sideBySideComparison.businessAndBuilding.capRatePct.toFixed(2)}% Cap
                      </span>
                    </div>
                    <div className="text-xl font-extrabold font-mono text-[#0A1628] tabular-nums">
                      {fmtUsd(result.sideBySideComparison.businessAndBuilding.combinedTargetValue)}
                    </div>
                    <div className="space-y-1 text-[11px] text-slate-600 font-mono tabular-nums">
                      <div className="flex justify-between">
                        <span>Business (After-Rent SDE)</span>
                        <strong className="text-[#0A1628]">
                          {fmtUsd(result.sideBySideComparison.businessAndBuilding.businessComponentValue)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Building (NOI {fmtCompactUsd(result.sideBySideComparison.businessAndBuilding.marketRentNoiAnnual)}/yr)</span>
                        <strong className="text-[#0A1628]">
                          {fmtUsd(result.sideBySideComparison.businessAndBuilding.realEstateComponentValue)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>SBA 25-Yr DSCR</span>
                        <strong className="text-[#0A1628]">
                          {result.sideBySideComparison.businessAndBuilding.dscrAtTarget.toFixed(2)}x
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 space-y-1 leading-relaxed">
                  <div>
                    <strong className="text-[#0A1628]">No double-counting:</strong>{' '}
                    {result.sideBySideComparison.businessAndBuilding.doubleCountPreventedNote}
                  </div>
                  <div>
                    <strong className="text-[#0A1628]">Appraisal caveat:</strong>{' '}
                    {result.sideBySideComparison.businessAndBuilding.appraisalCaveat}
                  </div>
                </div>
              </div>
            )}

            {/* TOP 3 PLAIN-ENGLISH MOVES & ACTIONS (Gated when !valuationReady or pre-settle) */}
            {figuresSettled && result.valuationReady && (
            <div className="p-5 sm:p-6 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
                  <h2 className="text-sm font-extrabold text-[#0A1628]">
                    The fixes that add the most
                  </h2>
                </div>
                {result.totalEquityUplift > 0 && (
                  <span className="text-xs font-mono font-extrabold text-emerald-700 tabular-nums">
                    +{fmtUsd(result.totalEquityUplift)} Exit Impact
                    {result.fixImpactCapApplied ? ' (Capped)' : ''}
                  </span>
                )}
              </div>

              {topMoves.length > 0 ? (
                <div className="space-y-2.5">
                  {topMoves.map((move) => (
                    <div
                      key={move.id}
                      className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="w-5 h-5 rounded-full bg-[#0A1628] text-[#E5C989] text-[11px] font-mono font-bold inline-flex items-center justify-center shrink-0">
                            {move.priority}
                          </span>
                          <span className="text-xs sm:text-sm font-extrabold text-[#0A1628] leading-snug">
                            {move.title}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            · {move.timeframe}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed pl-7">
                          {move.actionPlan}
                        </p>
                      </div>

                      <div className="sm:text-right pl-7 sm:pl-0 shrink-0">
                        <div className="text-xs sm:text-sm font-extrabold font-mono text-emerald-700 tabular-nums">
                          +{fmtUsd(move.estimatedEquityLift)}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Cost ~{fmtUsd(move.estimatedCost)}
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Round 4 #3: Exact Fix Reconciliation Ledger (Unscaled + Adjustment = Confirmed Headline) */}
                  {result.fixReconciliationLedger &&
                    result.fixReconciliationLedger.confirmedItems.length > 0 && (
                      <div
                        data-testid="bov-fix-reconciliation-ledger"
                        className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[11px] font-mono space-y-1 tabular-nums"
                      >
                        <div className="font-sans text-[11px] font-extrabold text-[#0A1628]">
                          Fix Math Reconciliation Ledger
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Unscaled standalone confirmed moves ({result.fixReconciliationLedger.confirmedItems.length})</span>
                          <span>+{fmtUsd(result.fixReconciliationLedger.unscaledConfirmedSumUsd)}</span>
                        </div>
                        {result.fixReconciliationLedger.adjustmentUsd !== 0 && (
                          <div className="flex items-center justify-between text-amber-800">
                            <span>{result.fixReconciliationLedger.adjustmentLabel}</span>
                            <span>
                              {result.fixReconciliationLedger.adjustmentUsd >= 0 ? '+' : '−'}
                              {fmtUsd(Math.abs(result.fixReconciliationLedger.adjustmentUsd))}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-1 border-t border-slate-200 font-extrabold text-[#0A1628]">
                          <span>Confirmed After-Fixes Headline Lift</span>
                          <span className="text-emerald-700">
                            +{fmtUsd(result.fixReconciliationLedger.confirmedHeadlineUpliftUsd)}
                          </span>
                        </div>
                      </div>
                    )}

                  {result.fixImpactAssumptions && (
                    <p className="text-[11px] text-slate-500 leading-relaxed pt-0.5">
                      {result.fixImpactAssumptions}
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-start gap-2.5 text-xs text-emerald-950">
                  <Sparkles className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <strong>No Unverified Fixes Assumed:</strong> We never invent broken machines, top-loaders, or missing WDF you didn&apos;t report. Add optional store details to uncover additional pre-listing lifts.
                  </div>
                </div>
              )}

              {/* Round 4 #3: Conditional Unconfirmed Upside (kept OUT of headline until confirmed) */}
              {result.fixReconciliationLedger &&
                result.fixReconciliationLedger.conditionalItems.length > 0 && (
                  <div
                    data-testid="bov-conditional-fixes-panel"
                    className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-amber-950">
                        Conditional Upside (Not in Headline Until Confirmed)
                      </span>
                      <span className="font-mono text-[11px] font-bold text-amber-900">
                        Up to +{fmtUsd(result.fixReconciliationLedger.conditionalPotentialTotalUsd)} if confirmed
                      </span>
                    </div>
                    {result.fixReconciliationLedger.conditionalItems.map((item) => (
                      <div key={item.id} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#0A1628]">{item.title}</span>
                          <span className="font-mono font-bold text-amber-900">
                            Up to +{fmtUsd(item.potentialLiftUsd)} if confirmed
                          </span>
                        </div>
                        <p className="text-[11px] text-amber-950/90 leading-snug">
                          {item.conditionPrompt}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <button
                            type="button"
                            data-testid="confirm-no-wdf-btn"
                            onClick={() => patchOptionalAudit({ offersWdf: false })}
                            className="px-2.5 py-1 rounded border border-emerald-400 bg-emerald-50 hover:bg-emerald-100 font-bold text-emerald-950 cursor-pointer"
                          >
                            No WDF yet — include in headline
                          </button>
                          <button
                            type="button"
                            data-testid="confirm-has-wdf-btn"
                            onClick={() => patchOptionalAudit({ offersWdf: true })}
                            className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:border-[#0A1628] font-bold text-[#0A1628] cursor-pointer"
                          >
                            Already offer WDF — dismiss
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

              {/* Actions: one report, one person, then quiet tools */}
              <div className="pt-5 border-t border-slate-200 space-y-4">
                {exportBlocked && (
                  <div
                    data-testid="bov-export-blocked-banner"
                    role="alert"
                    className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <span className="font-extrabold">Exports &amp; Sharing Locked Until Validation Errors Are Fixed:</span>{' '}
                      <span>{result.blockingExportErrors.join(' · ')}</span>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <button
                    type="button"
                    data-testid="bov-download-pdf"
                    disabled={exportBlocked}
                    onClick={handleDownloadPdf}
                    className="sm:col-span-7 min-h-[48px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Download Seller Valuation Packet (PDF)</span>
                  </button>
                  <button
                    type="button"
                    data-testid="bov-primary-cta-nick"
                    onClick={() => {
                      setBovModalOpen(true);
                      trackAnalyticsEvent('bov_confidential_modal_opened', {
                        asIsTarget: result.asIsTarget,
                        exitOptimizedTarget: result.exitOptimizedTarget,
                      });
                    }}
                    className="sm:col-span-5 min-h-[48px] px-4 py-2.5 rounded-lg border border-[#0A1628] bg-white hover:bg-slate-50 text-[#0A1628] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Review it with Nick</span>
                  </button>
                </div>

                {/* Monetization clarity: the results surface keeps ONE primary
                    CTA (Review it with Nick) plus the dominant primary export
                    (PDF packet) visible. Every other action lives in this
                    More-actions menu — same handlers, same testids. */}
                <div className="relative" ref={moreActionsMenuRef}>
                  <button
                    type="button"
                    data-testid="bov-more-actions-btn"
                    aria-expanded={moreActionsOpen}
                    aria-haspopup="menu"
                    onClick={() => setMoreActionsOpen((prev) => !prev)}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:border-[#0A1628] text-sm font-semibold text-[#0A1628] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>More actions</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 transition-transform ${
                        moreActionsOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {moreActionsOpen && (
                    <div
                      role="menu"
                      aria-label="More ways to use this valuation"
                      className="absolute left-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl p-1.5 z-50 space-y-0.5"
                    >
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="bov-export-xlsx-btn"
                    disabled={exportBlocked}
                    onClick={() => {
                      setMoreActionsOpen(false);
                      handleDownloadExcel();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 inline-flex items-center gap-2 text-sm font-medium text-[#0A1628] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="bov-export-csv-btn"
                    disabled={exportBlocked}
                    onClick={() => {
                      setMoreActionsOpen(false);
                      handleDownloadCsv();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 inline-flex items-center gap-2 text-sm font-medium text-[#0A1628] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Table2 className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="bov-send-any-recipient-cta"
                    disabled={exportBlocked}
                    onClick={() => {
                      setMoreActionsOpen(false);
                      setSendBovModalOpen(true);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 inline-flex items-center gap-2 text-sm font-medium text-[#0A1628] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Mail className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span>Email it</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="bov-copy-shareable-link-btn"
                    disabled={sharingLink || exportBlocked}
                    onClick={handleCopyShareableBovLink}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 inline-flex items-center gap-2 text-sm font-medium text-[#0A1628] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {sharingLink ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-slate-400" aria-hidden="true" />
                        <span>Saving link</span>
                      </>
                    ) : sharedLinkInfo ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                        <span>Link copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4 text-slate-400" aria-hidden="true" />
                        <span>Copy share link</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="bov-copy-crm-summary-btn"
                    disabled={exportBlocked}
                    onClick={handleCopyCrmSummary}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 inline-flex items-center gap-2 text-sm font-medium text-[#0A1628] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {copiedCrmSummary ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                        <span>Summary copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4 text-slate-400" aria-hidden="true" />
                        <span>Copy summary</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="bov-load-deal-simulator"
                    onClick={() => {
                      setMoreActionsOpen(false);
                      handleLoadIntoDealSimulator();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 inline-flex items-center gap-2 text-sm font-medium text-[#0A1628] cursor-pointer"
                  >
                    <ArrowRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span>Open in Deal Simulator</span>
                  </button>
                  <a
                    role="menuitem"
                    href={crmIntakeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="bov-gse-crm-intake-cta"
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2 text-sm font-medium text-[#0A1628]"
                  >
                    <span>
                      Ready to list? <span className="font-semibold underline decoration-[#C8A661] underline-offset-4">Start the Grand Stage Exits seller intake</span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>
                    </div>
                  )}
                </div>

                {/* Live Shareable Link Preview / Error Notice */}
                {sharedLinkInfo && (
                  <div
                    data-testid="bov-shared-link-banner"
                    className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span className="font-semibold truncate">
                        Private read-only link ready for CPAs, partners &amp; SBA lenders:
                      </span>
                      <code className="font-mono text-[11px] text-emerald-800 truncate">
                        {sharedLinkInfo.relativePath}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (onNavigate) {
                          onNavigate(sharedLinkInfo.relativePath);
                        } else {
                          window.location.assign(sharedLinkInfo.relativePath);
                        }
                      }}
                      className="inline-flex items-center gap-1 font-extrabold text-emerald-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Open Shared Dossier</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {shareErrorMessage && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 font-medium">
                    {shareErrorMessage}
                  </div>
                )}

                {/* Export confirmation (the GSE seller-intake link moved into
                    the More-actions menu above — same href, same testid). */}
                {(lastExportMessage || pdfDownloadedName) && (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 pt-1">
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-xs">
                        {lastExportMessage || `Downloaded ${pdfDownloadedName}`}
                      </span>
                    </span>
                  </div>
                )}

                {/* Exportable Audit Trail (Inputs, Sources, Timestamp, Tool Version & Arithmetic Self-Check) */}
                <div className="pt-3 border-t border-slate-200/80">
                  <button
                    type="button"
                    data-testid="bov-toggle-audit-trail"
                    onClick={() => setAuditTrailOpen((prev) => !prev)}
                    className="w-full flex items-center justify-between text-xs font-bold text-slate-600 hover:text-[#0A1628] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                      <span>
                        Audit Trail ({result.auditTrail.toolVersion}) ·{' '}
                        {result.arithmeticIntegrity.passed
                          ? 'Math Verified'
                          : 'Check Notes'}
                      </span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${auditTrailOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {auditTrailOpen && (
                    <div
                      data-testid="bov-audit-trail-panel"
                      className="mt-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 space-y-2.5 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-slate-500">
                          Generated {result.auditTrail.generatedAtIso.replace('T', ' ').slice(0, 19)} UTC · {result.arithmeticIntegrity.roundingRule}
                        </span>
                        <button
                          type="button"
                          data-testid="bov-copy-audit-json-btn"
                          onClick={async () => {
                            const ok = await copyTextToClipboard(
                              JSON.stringify(result.auditTrail, null, 2)
                            );
                            if (ok) {
                              setCopiedAuditJson(true);
                              window.setTimeout(() => setCopiedAuditJson(false), 2400);
                            }
                          }}
                          className="px-2 py-1 rounded border border-slate-300 bg-white hover:border-[#0A1628] font-bold text-[#0A1628] text-[10px] cursor-pointer"
                        >
                          {copiedAuditJson ? 'Audit JSON Copied' : 'Copy Audit JSON'}
                        </button>
                      </div>
                      <div className="divide-y divide-slate-200/80 rounded border border-slate-200 bg-white max-h-56 overflow-y-auto">
                        {result.auditTrail.entries.map((entry, idx) => (
                          <div
                            key={`${entry.field}-${idx}`}
                            className="px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="font-semibold text-[#0A1628]">{entry.field}</span>
                            <div className="flex items-center gap-1.5 font-mono text-[10px]">
                              <span className="text-slate-700">{entry.value}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-bold ${
                                  entry.sourceType === 'ENTERED'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : entry.sourceType === 'LIVE'
                                      ? 'bg-sky-100 text-sky-800'
                                      : entry.sourceType === 'ASSUMED'
                                        ? 'bg-amber-100 text-amber-950'
                                        : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {entry.sourceType}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            )}
          </div>

        </div>
      </div>

      {/* Deeper analysis gets the full width, under the inputs and the headline result.
          Pre-settle it renders nothing at all: every figure in it derives from
          the same provisional result the settle gate keeps off the headline. */}
      {enrichmentPending && result.valuationReady ? null : result.valuationReady ? (
        workspaceMode === 'simple' ? (
          <div data-testid="bov-deeper-analysis" className="mt-8 space-y-5">
            <BovPlainEnglishVerdict
              input={input}
              result={result}
              packet={dealPacket}
              onRequestBrokerReview={() => setBovModalOpen(true)}
              variant="light"
            />
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div className="space-y-1">
                <div className="text-sm font-bold text-[#0A1628]">
                  Need the full underwriting suite?
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Switch to Deep Due Diligence for the Offer Ladder, 10-Year Pro Forma, LOI Builder,
                  Cash-Flow Charts, Line-by-Line Math, Water &amp; Tax Audits, and Closed Comps.
                </p>
              </div>
              <button
                type="button"
                data-testid="bov-switch-to-deep-cta"
                onClick={() => openDeepDueDiligence('consultant')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <span>Open Deep Due Diligence</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
      <div data-testid="bov-deeper-analysis" className="mt-8 space-y-6">
          {/* 2. 4-TAB PROGRESSIVE DISCLOSURE RESULTS SECTION */}
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="BOV analysis views"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-white border border-slate-200 shadow-xs"
            >
              <button
                type="button"
                role="tab"
                data-testid="bov-tab-consultant"
                aria-selected={activeAnalysisTab === 'consultant'}
                onClick={() => setActiveAnalysisTab('consultant')}
                className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight ${
                  activeAnalysisTab === 'consultant'
                    ? 'bg-[#0A1628] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-50'
                }`}
              >
                <Scale className="w-3.5 h-3.5 shrink-0 text-[#C8A661]" aria-hidden="true" />
                <span>Offer, 10-Yr &amp; LOI</span>
              </button>

              <button
                type="button"
                role="tab"
                data-testid="bov-tab-brief"
                aria-selected={activeAnalysisTab === 'brief'}
                onClick={() => setActiveAnalysisTab('brief')}
                className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight ${
                  activeAnalysisTab === 'brief'
                    ? 'bg-[#0A1628] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-50'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Plain-English Brief</span>
              </button>

              <button
                type="button"
                role="tab"
                data-testid="bov-tab-charts"
                aria-selected={activeAnalysisTab === 'charts'}
                onClick={() => setActiveAnalysisTab('charts')}
                className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight ${
                  activeAnalysisTab === 'charts'
                    ? 'bg-[#0A1628] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-50'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Charts &amp; Cash Flow</span>
              </button>

              <button
                type="button"
                role="tab"
                data-testid="bov-tab-math"
                aria-selected={activeAnalysisTab === 'math'}
                onClick={() => setActiveAnalysisTab('math')}
                className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight ${
                  activeAnalysisTab === 'math'
                    ? 'bg-[#0A1628] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-50'
                }`}
              >
                <Calculator className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Line-by-Line Math</span>
              </button>
            </div>

            {/* TAB 0: Master Consultant Command Suite (Offer Ladder, 10-Yr Pro Forma, LOI/Bank Desk, 35-Pt DD) */}
            {activeAnalysisTab === 'consultant' && (
              <div role="tabpanel" aria-label="Master Consultant Command Suite">
                <BovConsultantCommandPanel
                  input={input}
                  result={result}
                  dossier={consultantDossier}
                  enrichment={enrichment}
                  forensicAudit={listingForensicAudit}
                  askingPriceUsd={askingPriceUsd}
                  onAskingPriceChange={setAskingPriceUsd}
                />
              </div>
            )}

            {/* TAB 1: Plain-English Brief */}
            {activeAnalysisTab === 'brief' && (
              <div role="tabpanel" aria-label="Plain-English Brief">
                <BovPlainEnglishVerdict
                  input={input}
                  result={result}
                  packet={dealPacket}
                  onRequestBrokerReview={() => setBovModalOpen(true)}
                  variant="light"
                />
              </div>
            )}

            {/* TAB 2: Charts & Cash Flow */}
            {activeAnalysisTab === 'charts' && (
              <div role="tabpanel" aria-label="Charts and Cash Flow">
                <BovVisualCharts
                  input={input}
                  result={result}
                  packet={dealPacket}
                  onDownloadExcel={handleDownloadExcel}
                  onDownloadCsv={handleDownloadCsv}
                  onDownloadPdf={handleDownloadPdf}
                  onEmailBovToAnyone={() => setSendBovModalOpen(true)}
                  onShareWithNick={() => setBovModalOpen(true)}
                  lastExportMessage={lastExportMessage}
                  hideActionBar
                />
              </div>
            )}

            {/* TAB 3: Line-by-Line BOV Math */}
            {activeAnalysisTab === 'math' && (
              <div
                role="tabpanel"
                aria-label="Line-by-Line BOV Math"
                data-testid="bov-line-by-line-math"
                className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4"
              >
                {/* Exact Equation Banner */}
                <div className="rounded-lg bg-[#0A1628] text-white p-4 space-y-1.5">
                  <div className="text-[10px] font-bold text-[#C8A661]">
                    Exact CLEANBI™-Calibrated BOV Equation
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums break-words">
                    Defensible BOV = ({fmtUsd(result.equationAudit.recastSde)} ×{' '}
                    {result.equationAudit.finalMultiple.toFixed(2)}x) −{' '}
                    {fmtUsd(result.equationAudit.capExHaircut)} +{' '}
                    {fmtUsd(result.equationAudit.realEstateValue)} ={' '}
                    <span className="text-[#E5C989]">{fmtUsd(result.equationAudit.defensibleBov)}</span>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Base multiple {result.equationAudit.baseMultiple.toFixed(2)}x · Clamped 2.40x–5.25x
                    {result.equationAudit.rentCap310Applied
                      ? ' · Hard-capped at 3.10x (Rent > 27% of gross)'
                      : ''}
                  </div>
                </div>

                {/* 1. Recast SDE Audit Table (with Verified Add-Backs input) */}
                <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                    <span className="font-bold text-[#0A1628]">1. Recast SDE Audit</span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <label htmlFor="bov-verified-addbacks" className="text-slate-600 font-semibold">
                        Verified Add-Backs ($/yr):
                      </label>
                      <EditableNumericInput
                        id="bov-verified-addbacks"
                        formatCommas
                        placeholder="0"
                        value={(input.verifiedAddBacksAnnual ?? 0) > 0 ? (input.verifiedAddBacksAnnual ?? 0) : null}
                        onValueChange={(v) => patchInput('verifiedAddBacksAnnual', v && v > 0 ? v : 0)}
                        className="w-24 h-7 px-2 rounded border border-slate-300 font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Reported Seller Net / SDE</span>
                    <span className="font-mono font-semibold text-[#0A1628] tabular-nums">
                      {fmtUsd(result.sdeBreakdown.sellerReportedSde)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Verified Add-Backs (documented personal/one-time items)</span>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                      +{fmtUsd(result.sdeBreakdown.verifiedAddBacksAnnual)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Excess Owner Labor (&gt;15 hrs/wk:{' '}
                      {result.sdeBreakdown.ownerLaborBillableHoursPerWeek} billable hrs/wk @ $
                      {result.sdeBreakdown.ownerLaborHourlyWage}/hr)
                    </span>
                    <span className="font-mono font-semibold text-red-700 tabular-nums">
                      -{fmtUsd(result.sdeBreakdown.ownerLaborReplacementDeduction)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {result.sdeBreakdown.repairsAlreadyInPnl
                        ? 'Maintenance Reserve (Repairs already expensed in P&L)'
                        : '6% Maintenance Reserve (P&L excludes repairs)'}
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        result.sdeBreakdown.maintenanceCapexReserve6Pct > 0
                          ? 'text-red-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {result.sdeBreakdown.maintenanceCapexReserve6Pct > 0
                        ? `-${fmtUsd(result.sdeBreakdown.maintenanceCapexReserve6Pct)}`
                        : '$0'}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 font-extrabold text-[#0A1628]">
                    <span>Recast SDE (Bankable Cash Flow)</span>
                    <span className="font-mono tabular-nums">
                      {fmtUsd(result.sdeBreakdown.normalizedSde)} (
                      {result.sdeBreakdown.normalizedSdeMarginPct.toFixed(1)}%)
                    </span>
                  </div>
                </div>

                {/* 2. Dynamic CLEANBI Multiple Modifier Table */}
                <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
                  <div className="px-4 py-2.5 bg-[#F8FAFC] flex items-center justify-between font-bold text-[#0A1628]">
                    <span>2. Dynamic CLEANBI™ Multiple Adjustments (M_CLEANBI)</span>
                    <span className="font-mono tabular-nums">
                      Base {result.baseMultiple.toFixed(2)}x → {result.impliedMultiple.toFixed(2)}x
                    </span>
                  </div>
                  {result.modifiers.map((mod) => (
                    <div key={mod.id} className="px-4 py-2.5 flex items-start justify-between gap-3">
                      <div>
                        <div className="font-bold text-[#0A1628]">{mod.label}</div>
                        <div className="text-[11px] text-slate-500">{mod.detail}</div>
                      </div>
                      <div className="text-right font-mono shrink-0 tabular-nums">
                        <div
                          className={`font-bold ${
                            mod.deltaMultiple > 0
                              ? 'text-emerald-700'
                              : mod.deltaMultiple < 0
                                ? 'text-red-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {mod.deltaMultiple > 0 ? '+' : ''}
                          {mod.deltaMultiple.toFixed(2)}x
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {mod.dollarImpact >= 0 ? '+' : ''}
                          {fmtCompactUsd(mod.dollarImpact)}
                        </div>
                      </div>
                    </div>
                  ))}

                  {result.rentCap310Applied && (
                    <div className="px-4 py-2.5 flex items-start justify-between gap-3 bg-amber-50/70">
                      <div>
                        <div className="font-bold text-amber-950">
                          Rent &gt; 25% Doctrine Hard Cap Applied (3.10x Ceiling)
                        </div>
                        <div className="text-[11px] text-amber-900">
                          Raw multiple ({result.equationAudit.rawUncappedMultiple.toFixed(2)}x) hard-capped at 3.10x while occupancy exceeds 25% of gross revenue.
                        </div>
                      </div>
                      <div className="font-mono font-bold text-amber-900 shrink-0 tabular-nums">
                        Cap 3.10x
                      </div>
                    </div>
                  )}

                  {/* 3. Equipment CapEx Haircut (Round 4 #2: NEVER invent remaining fleet life or high-spin claims) */}
                  <div className="px-4 py-2.5 flex items-start justify-between gap-3 bg-slate-50/70">
                    <div>
                      <div className="font-bold text-[#0A1628]">
                        3. 24-Month Equipment CapEx Haircut{' '}
                        {result.fleetRemainingLifePct > 0
                          ? `(${result.fleetRemainingLifePct}% Est. Remaining Fleet Life)`
                          : '(Fleet age not provided)'}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {result.retoolCapexDeduction > 0
                          ? 'Near-term washer/dryer replacement & inverter CapEx deducted directly off enterprise value.'
                          : highSpeedConfirmed && input.highSpeed200GMixPct >= 50
                            ? 'Confirmed high-speed fleet — $0 mandatory 24-month replacement CapEx haircut.'
                            : 'No mandatory 24-month replacement CapEx haircut applied — add fleet ages & 200G+ extract share to verify.'}
                      </div>
                    </div>
                    <div
                      className={`font-mono font-bold shrink-0 tabular-nums ${
                        result.retoolCapexDeduction > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {result.retoolCapexDeduction > 0
                        ? `-${fmtUsd(result.retoolCapexDeduction)}`
                        : '$0'}
                    </div>
                  </div>

                  {/* 4. Real Estate Valuation */}
                  {result.realEstateValue > 0 && (
                    <div className="px-4 py-2.5 flex items-start justify-between gap-3 bg-emerald-50/50">
                      <div>
                        <div className="font-bold text-emerald-950">
                          4. Real Estate Valuation (V_RealEstate)
                        </div>
                        <div className="text-[11px] text-emerald-900">
                          Market NNN NOI ({fmtUsd(result.equationAudit.realEstateNoiUsed)}/yr) ÷{' '}
                          {result.equationAudit.realEstateCapRateUsed.toFixed(2)}% local cap rate.
                        </div>
                      </div>
                      <div className="font-mono font-bold text-emerald-800 shrink-0 tabular-nums">
                        +{fmtUsd(result.realEstateValue)}
                      </div>
                    </div>
                  )}
                </div>

                {/* SBA 7(a) Financing & Buyer Pool Breakdown */}
                <div
                  data-testid="bov-buyer-pool-meter"
                  className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-[#0A1628]">
                      SBA 7(a) Financing &amp; Buyer Pool Detail
                    </span>
                    <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                      1.25x DSCR · {result.buyerPoolReach.sbaTermYears}-yr{' '}
                      {input.dealStructure === 'business_and_real_estate' ? 'RE + Biz' : 'Business'} @{' '}
                      {result.buyerPoolReach.sbaRatePct.toFixed(2)}%
                      {input.sbaRuralFeeWaiver === true && ' · rural: no upfront fee on loans up to $700k'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11px] tabular-nums">
                    <div className="rounded-md bg-white border border-slate-200 p-2.5 space-y-1">
                      <div className="text-slate-500">As-Is Buyer Pool ({result.buyerPoolReach.asIsPoolLabel})</div>
                      <div className="text-sm font-extrabold text-[#0A1628]">
                        ~{result.buyerPoolReach.asIsBuyerPoolPct}% of Buyers · Max Loan ({effectiveLtvPct}% LTV{result.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M Cap' : ''}){' '}
                        {result.buyerPoolReach.asIsValueCappedMaxLoanUsd > 0
                          ? fmtUsd(result.buyerPoolReach.asIsValueCappedMaxLoanUsd)
                          : '$0'}
                      </div>
                      {result.dscrMathAudit.dscrSupportablePurchasePriceUsd > 0 && (
                        <div
                          data-testid="bov-math-sba-cashflow-support"
                          className="font-sans text-[10px] text-slate-600"
                        >
                          {result.dscrMathAudit.sbaLimitCappedByValue
                            ? `SBA cash-flow support (1.25x DSCR): up to ${fmtUsd(result.dscrMathAudit.dscrSupportablePurchasePriceUsd)} purchase price — lender caps at appraised value (${fmtUsd(result.asIsTarget)}).`
                            : `SBA cash-flow support (1.25x DSCR): ${fmtUsd(result.dscrMathAudit.dscrSupportablePurchasePriceUsd)} purchase price.`}
                        </div>
                      )}
                    </div>
                    <div className="rounded-md bg-white border border-emerald-200 p-2.5 space-y-1">
                      <div className="text-emerald-700">
                        Exit-Optimized Pool ({result.buyerPoolReach.exitOptimizedPoolLabel})
                      </div>
                      <div className="text-sm font-extrabold text-emerald-800">
                        ~{result.buyerPoolReach.exitOptimizedBuyerPoolPct}% of Buyers · Max Loan ({effectiveLtvPct}% LTV{result.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M Cap' : ''}){' '}
                        {fmtUsd(result.buyerPoolReach.exitOptimizedValueCappedMaxLoanUsd)}
                      </div>
                      {result.buyerPoolReach.exitOptimizedMaxSbaPurchasePrice > result.exitOptimizedTarget &&
                        result.buyerPoolReach.exitOptimizedValueCappedMaxLoanUsd > 0 && (
                          <div className="font-sans text-[10px] text-slate-600">
                            SBA cash-flow support (1.25x DSCR): up to {fmtUsd(result.buyerPoolReach.exitOptimizedMaxSbaPurchasePrice)} purchase price — lender caps at appraised value.
                          </div>
                        )}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {result.buyerPoolReach.primaryUnlockNote}
                  </p>
                  <div className="pt-2.5 mt-1 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#0A1628]">
                      Preparing an SBA loan or seller package?
                    </span>
                    <a
                      href="/templates"
                      data-testid="bov-results-templates-link"
                      className="text-[11px] font-bold text-[#1B365D] hover:text-[#1B7A78] underline underline-offset-4"
                    >
                      Download Lender-Ready Workbooks ($39–$99 Vault) →
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Round 4 #8: Blind Buyer Teaser Generator & SBA Lender Dossier Export */}
          {activePerspective === 'lender' ? (
            <>
              <BovLenderDossierPanel input={input} result={result} />
              <BovBlindTeaserModal input={input} result={result} />
            </>
          ) : (
            <>
              <BovBlindTeaserModal input={input} result={result} />
              <BovLenderDossierPanel input={input} result={result} />
            </>
          )}

          {/* Comparable Closed Laundromat Sales (Firestore + Verified Benchmark Comps + Interactive Comp Map) */}
          <BovClosedCompsCard
            locationQuery={input.locationQuery}
            dealStructure={input.dealStructure}
            annualGrossRevenue={input.annualGrossRevenue}
            recastSde={result.sdeBreakdown.normalizedSde}
            impliedMultiple={result.impliedMultiple}
            totalMachines={input.totalMachines}
            leaseYearsRemaining={
              input.leaseTermBand === '15_plus'
                ? 17
                : input.leaseTermBand === '10_15'
                  ? 12
                  : input.leaseTermBand === '7_10'
                    ? 8
                    : 5
            }
          />
      </div>
        )
      ) : (
        <div
          data-testid="bov-deeper-analysis-gated"
          className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-6 text-center space-y-2"
        >
          <div className="text-sm font-extrabold text-[#0A1628]">
            Enter this store&apos;s numbers to unlock the Plain-English Brief, LOI Language, Charts &amp; Comps
          </div>
          <p className="text-xs text-slate-600 max-w-xl mx-auto">
            Briefing, LOI copy, 10-year pro forma, PDF/Excel/CSV exports, and share links stay locked
            until you enter gross revenue, SDE, rent/NOI, and lease term for{' '}
            <strong>{result.locationLabel}</strong>.
          </p>
        </div>
      )}

      {/* Verified 2025/2026 BizBuySell Market Benchmarks & Official Grand Stage Exits Intake (Deep Due Diligence) */}
      {workspaceMode === 'deep' && (
        <BizBuySellBenchmarksCard
          compact
          variant="light"
          showFlyerPreview
          crmIntakeUrl={crmIntakeUrl}
        />
      )}

      {/* Confidential BOV & Private Broker Review Modal (writes to Firestore broker_inquiries + seller_deals + dual Resend dispatch) */}
      <ConfidentialBovModal
        open={bovModalOpen}
        onClose={() => setBovModalOpen(false)}
        bovInput={input}
        bovResult={result}
        enrichment={enrichment}
        dealPacket={dealPacket}
        sourceTag="bov_valuation_calculator"
      />

      {/* Send Branded BOV to Any External Recipient (Master & Verified OTP Accounts) */}
      <SendBovEmailModal
        open={sendBovModalOpen}
        onClose={() => setSendBovModalOpen(false)}
        bovInput={input}
        bovResult={result}
        enrichment={enrichment}
      />
    </div>
  );
}
