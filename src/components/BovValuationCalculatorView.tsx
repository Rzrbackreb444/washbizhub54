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
  DEFAULT_BOV_VALUATION_INPUT,
  deriveOwnerInvolvementFromHours,
  equipmentAgeBandToYears,
  evaluateBovValuation,
  type BovDealStructure,
  type BovEquipmentAgeBand,
  type BovHudUpsideLever,
  type BovLeaseTermBand,
  type BovRevenueVerification,
  type BovValuationInput,
} from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';
import {
  getStateMarketCalibration,
  getStateUtilityProfile,
} from '../../shared/data/usMarketCalibration';
import { downloadBovDossierPdf } from '../lib/bovPdfExport';
import { downloadBovCsv, downloadBovExcelWorkbook } from '../lib/bovSpreadsheetExport';
import { saveBovEnrichmentSession } from '../lib/bovBrokerSnapshot';
import { readDealPacketSession, saveDealPacketSession } from '../lib/dealPacketSession';
import {
  buildGseCrmIntakeUrl,
  buildGseCrmParamsFromBov,
  buildGseCrmSummaryText,
  copyTextToClipboard,
} from '../lib/gseCrmHandoff';
import { createSharedBovSnapshot } from '../lib/sharedBovSnapshot';
import { useActiveDeal } from '../context/ActiveDealContext';
import { trackAnalyticsEvent } from '../lib/firebase';
import PlacesAddressInput from './PlacesAddressInput';
import ConfidentialBovModal from './ConfidentialBovModal';
import SendBovEmailModal from './SendBovEmailModal';
import DealPacketDropzone from './DealPacketDropzone';
import BovPlainEnglishVerdict from './BovPlainEnglishVerdict';
import BovVisualCharts from './BovVisualCharts';
import NickWalkthroughPlayerCard from './NickWalkthroughPlayerCard';
import BizBuySellBenchmarksCard from './BizBuySellBenchmarksCard';
import BovClosedCompsCard from './BovClosedCompsCard';
import VerifiedBuyerDemandCard from './VerifiedBuyerDemandCard';
import ListingForensicPasteBar from './ListingForensicPasteBar';
import BovConsultantCommandPanel from './BovConsultantCommandPanel';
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
    const parsed = JSON.parse(raw) as Partial<BovValuationInput>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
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
  locationQuery: '3113 Phoenix Ave, Fort Smith, AR 72903',
  dealStructure: 'business_only',
  annualGrossRevenue: 354_000,
  sellerReportedSde: 136_000,
  annualRent: 57_600,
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
    label: 'Mid-South Stabilized (AR)',
    sub: '$354k gross · Verified',
    patch: FORT_SMITH_SHOWCASE_INPUT,
  },
  {
    id: 'modern_card',
    label: 'Modernized Card Store',
    sub: '$460k gross · 12-yr lease',
    patch: {
      locationQuery: '2100 Ross Ave, Dallas, TX 75201',
      dealStructure: 'business_only',
      annualGrossRevenue: 460_000,
      sellerReportedSde: 172_000,
      annualRent: 78_000,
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
    label: 'Short-Lease Cash Store',
    sub: '$310k gross · 6-yr lease',
    patch: {
      locationQuery: '233 S Wacker Dr, Chicago, IL 60606',
      dealStructure: 'business_only',
      annualGrossRevenue: 310_000,
      sellerReportedSde: 112_000,
      annualRent: 84_000,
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
    label: 'Store + Real Estate',
    sub: '$520k gross · Owned Bldg',
    patch: {
      locationQuery: '4210 S Congress Ave, Austin, TX 78745',
      dealStructure: 'business_and_real_estate',
      realEstateNoiAnnual: 86_000,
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

const LEASE_OPTIONS: readonly { value: BovLeaseTermBand; label: string; note: string }[] = [
  { value: 'under_7', label: '< 7 yrs', note: 'SBA risk' },
  { value: '7_10', label: '7–10 yrs', note: 'Tight' },
  { value: '10_15', label: '10–15 yrs', note: 'SBA ready' },
  { value: '15_plus', label: '15+ yrs', note: 'Prime' },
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

function parseCurrencyInput(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export interface BovValuationCalculatorViewProps {
  onLoadIntoDealSimulator: () => void;
  onNavigate?: (path: string) => void;
}

export default function BovValuationCalculatorView({
  onLoadIntoDealSimulator,
  onNavigate,
}: BovValuationCalculatorViewProps) {
  const { updateSimProInput, updateLevers, updateEquipmentInput, levers } = useActiveDeal();

  const [input, setInput] = useState<BovValuationInput>(() => {
    const handoff = readBovHandoffSession();
    return handoff
      ? { ...FORT_SMITH_SHOWCASE_INPUT, ...handoff }
      : { ...FORT_SMITH_SHOWCASE_INPUT };
  });

  const [enrichment, setEnrichment] = useState<BovEnrichmentResponse | null>(null);
  const [enrichmentLoading, setEnrichmentLoading] = useState(false);
  const [dealPacket, setDealPacket] = useState<ParsedDealPacket | null>(() =>
    readDealPacketSession()
  );
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [advancedLeversOpen, setAdvancedLeversOpen] = useState(false);
  const [activeAnalysisTab, setActiveAnalysisTab] = useState<
    'consultant' | 'brief' | 'charts' | 'math'
  >('brief');
  const [askingPriceUsd, setAskingPriceUsd] = useState<number | null>(null);
  const [listingForensicAudit, setListingForensicAudit] = useState<ListingForensicAudit | null>(
    null
  );
  const [activePresetId, setActivePresetId] = useState<string | null>('fort_smith_showcase');
  const [bovModalOpen, setBovModalOpen] = useState(false);
  const [sendBovModalOpen, setSendBovModalOpen] = useState(false);
  const [pdfDownloadedName, setPdfDownloadedName] = useState<string | null>(null);
  const [lastExportMessage, setLastExportMessage] = useState<string | null>(null);
  const [sharingLink, setSharingLink] = useState(false);
  const [sharedLinkInfo, setSharedLinkInfo] = useState<{
    relativePath: string;
    absoluteUrl: string;
  } | null>(null);
  const [shareErrorMessage, setShareErrorMessage] = useState<string | null>(null);
  const [copiedCrmSummary, setCopiedCrmSummary] = useState(false);
  const [selectedUpsideIds, setSelectedUpsideIds] = useState<BovHudUpsideLever['id'][]>([
    'vend_optimization',
    'wdf_scale',
    'lease_extension',
  ]);

  const lastEnrichedAddressRef = useRef<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const latestInputRef = useRef<BovValuationInput>(input);
  latestInputRef.current = input;
  // Track whether the user explicitly entered custom utilities, machine counts, or cap rate;
  // otherwise keep them calibrated proportionally to revenue and local state benchmarks.
  const [utilitiesManuallyEdited, setUtilitiesManuallyEdited] = useState(false);
  const [machinesManuallyEdited, setMachinesManuallyEdited] = useState(false);
  const [capRateManuallyEdited, setCapRateManuallyEdited] = useState(false);

  // Sync handoff updates if navigated in from Homepage Hero
  useEffect(() => {
    const handoff = readBovHandoffSession();
    if (handoff) {
      setInput((prev) => ({ ...prev, ...handoff }));
    }
  }, []);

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
      const res = await fetch('/api/bov/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: trimmed,
          sellerContext: {
            annualGrossRevenue: current.annualGrossRevenue,
            sellerReportedSde: current.sellerReportedSde,
            annualRent: current.annualRent,
            annualUtilities: current.annualUtilities,
            leaseTermBand: current.leaseTermBand,
            dealStructure: current.dealStructure,
          },
        }),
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
      }
    }
  }, []);

  // Debounced auto-enrichment whenever the store address changes
  useEffect(() => {
    const addr = input.locationQuery.trim();
    if (addr.length < 4) return;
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

  const result = useMemo(
    () => evaluateBovValuation(input, enrichment),
    [input, enrichment]
  );

  function patchInput<K extends keyof BovValuationInput>(key: K, value: BovValuationInput[K]) {
    setActivePresetId(null);
    if (key === 'annualUtilities') setUtilitiesManuallyEdited(true);
    if (key === 'totalMachines') setMachinesManuallyEdited(true);
    if (key === 'realEstateCapRatePct') setCapRateManuallyEdited(true);

    setInput((prev) => {
      const next: BovValuationInput = { ...prev, [key]: value };
      const addrForCal =
        key === 'locationQuery' && typeof value === 'string' ? value : prev.locationQuery;
      const stateCal = getStateMarketCalibration(addrForCal);
      const utilProfile = getStateUtilityProfile(addrForCal);
      const defaultUtilRatio =
        utilProfile.tariffTier === 'High Tariff'
          ? 0.22
          : utilProfile.tariffTier === 'Low Tariff'
            ? 0.175
            : 0.195;

      if (key === 'annualGrossRevenue' && typeof value === 'number') {
        if (!utilitiesManuallyEdited) {
          next.annualUtilities = Math.round(value * defaultUtilRatio);
        }
        if (!machinesManuallyEdited) {
          next.totalMachines = Math.max(16, Math.min(160, Math.round(value / 7_200)));
        }
      }
      if (key === 'locationQuery' && typeof value === 'string') {
        if (!utilitiesManuallyEdited && prev.annualGrossRevenue > 0) {
          next.annualUtilities = Math.round(prev.annualGrossRevenue * defaultUtilRatio);
        }
        if (!capRateManuallyEdited && stateCal) {
          next.realEstateCapRatePct = stateCal.typicalReCapRatePct;
        }
      }
      if (key === 'ownerWeeklyHours' && typeof value === 'number') {
        next.ownerInvolvement = deriveOwnerInvolvementFromHours(value);
      }
      if (key === 'dealStructure') {
        const structure = value as BovDealStructure;
        if (structure === 'business_and_real_estate') {
          if (prev.realEstateNoiAnnual <= 0) {
            next.realEstateNoiAnnual = Math.max(48_000, Math.round(prev.annualRent * 0.92) || 72_000);
          }
          if (!capRateManuallyEdited && stateCal) {
            next.realEstateCapRatePct = stateCal.typicalReCapRatePct;
          }
        }
      }
      saveBovHandoffSession(next);
      return next;
    });
  }

  function handleApplyPreset(preset: BovScenarioPreset) {
    const next = { ...DEFAULT_BOV_VALUATION_INPUT, ...preset.patch };
    setActivePresetId(preset.id);
    setUtilitiesManuallyEdited(false);
    setMachinesManuallyEdited(false);
    setCapRateManuallyEdited(false);
    setInput(next);
    saveBovHandoffSession(next);
    if (next.locationQuery) {
      lastEnrichedAddressRef.current = '';
      void runSilentEnrichment(next.locationQuery);
    }
    trackAnalyticsEvent('bov_preset_selected', { preset: preset.id });
  }

  function handleReset() {
    setActivePresetId('fort_smith_showcase');
    setUtilitiesManuallyEdited(false);
    setMachinesManuallyEdited(false);
    setCapRateManuallyEdited(false);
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
    if (typeof audit.bovInputPatch.annualUtilities === 'number' && audit.bovInputPatch.annualUtilities > 0) {
      setUtilitiesManuallyEdited(true);
    }
    if (typeof audit.bovInputPatch.totalMachines === 'number' && audit.bovInputPatch.totalMachines >= 8) {
      setMachinesManuallyEdited(true);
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
    if (typeof packet.bovInputPatch.annualUtilities === 'number' && packet.bovInputPatch.annualUtilities > 0) {
      setUtilitiesManuallyEdited(true);
    }
    if (typeof packet.bovInputPatch.totalMachines === 'number' && packet.bovInputPatch.totalMachines >= 10) {
      setMachinesManuallyEdited(true);
    }
    const next: BovValuationInput = {
      ...input,
      ...packet.bovInputPatch,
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
  }

  function handleDownloadPdf() {
    const filename = downloadBovDossierPdf(input, result, enrichment, consultantDossier);
    setPdfDownloadedName(filename);
    setLastExportMessage(`Downloaded 4-page institutional BOV & Acquisition Memo PDF: ${filename}`);
    trackAnalyticsEvent('bov_pdf_downloaded', {
      asIsTarget: result.asIsTarget,
      exitOptimizedTarget: result.exitOptimizedTarget,
      dealStructure: input.dealStructure,
    });
  }

  function handleDownloadExcel() {
    const filename = downloadBovExcelWorkbook(
      input,
      result,
      enrichment,
      dealPacket,
      consultantDossier
    );
    setLastExportMessage(`Downloaded 5-tab institutional Excel workbook: ${filename}`);
    trackAnalyticsEvent('bov_excel_downloaded', {
      asIsTarget: result.asIsTarget,
      hasDealPacket: Boolean(dealPacket),
    });
  }

  function handleDownloadCsv() {
    const filename = downloadBovCsv(input, result, enrichment, dealPacket);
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
    const monthlyGross = Math.max(1000, Math.round(input.annualGrossRevenue / 12));
    const monthlyRent =
      input.dealStructure === 'business_and_real_estate'
        ? 0
        : Math.max(0, Math.round(input.annualRent / 12));
    const monthlyUtilities = Math.max(0, Math.round(input.annualUtilities / 12));
    const monthlyPayroll = Math.max(0, Math.round(input.attendantPayrollAnnual / 12));

    updateSimProInput({
      propertyLabel: enrichment?.formattedAddress || result.locationLabel,
      askingPrice: result.asIsTarget,
      downPaymentPercent: 20,
      sbaRatePercent: result.sbaRatePct,
      sbaTermYears: result.sbaTermYears,
      monthlyGrossRevenue: monthlyGross,
      monthlyRent,
      monthlyWaterSewerBill: Math.round(monthlyUtilities * 0.55),
      monthlyGasElectricBill: Math.round(monthlyUtilities * 0.45),
      monthlyPayroll,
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
  const gaugeGeometry = useMemo(() => {
    const floorVal = Math.max(
      25_000,
      Math.round(Math.min(result.asIsLow, result.maxSbaSupportablePurchasePrice || result.asIsLow) * 0.85)
    );
    const ceilingVal = Math.max(
      floorVal + 100_000,
      Math.round(Math.max(result.exitOptimizedHigh, result.asIsHigh, result.maxSbaSupportablePurchasePrice) * 1.06)
    );
    const span = Math.max(1, ceilingVal - floorVal);
    const toPct = (v: number) => Math.max(2, Math.min(98, ((v - floorVal) / span) * 100));
    const toSafeMarkerPct = (v: number) => Math.max(14, Math.min(86, ((v - floorVal) / span) * 100));

    return {
      lowPct: toPct(result.asIsLow),
      targetPct: toSafeMarkerPct(result.asIsTarget),
      highPct: toPct(result.asIsHigh),
      sbaPct: toSafeMarkerPct(result.maxSbaSupportablePurchasePrice),
      exitPct: toSafeMarkerPct(result.exitOptimizedTarget),
    };
  }, [result]);

  const consultantDossier = useMemo(
    () => evaluateConsultantDossier(input, result, askingPriceUsd, listingForensicAudit),
    [input, result, askingPriceUsd, listingForensicAudit]
  );

  const monthlyRentDisplay = Math.round(input.annualRent / 12);
  const sdeMarginPct =
    input.annualGrossRevenue > 0
      ? Math.round((input.sellerReportedSde / input.annualGrossRevenue) * 100)
      : 0;
  const utilitiesPctDisplay =
    input.annualGrossRevenue > 0
      ? ((input.annualUtilities / input.annualGrossRevenue) * 100).toFixed(1)
      : '0.0';

  const topMoves = result.exitRoadmap.slice(0, 3);
  const sbaBadgeClass =
    result.sbaBankabilityStatus === 'SBA 7(a) Bankable'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
      : result.sbaBankabilityStatus === 'Conditional (Fixes Needed)'
        ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
        : 'bg-red-500/15 text-red-200 border-red-400/35';

  const ownerInvolvementLabel =
    input.ownerInvolvement === 'true_absentee'
      ? 'True Absentee'
      : input.ownerInvolvement === 'semi_absentee'
        ? 'Semi-Absentee'
        : 'Owner-Operator';

  const activeUpsideTotals = useMemo(() => {
    const active = result.upsideSimulator.levers.filter(
      (lever) => lever.applicable && selectedUpsideIds.includes(lever.id)
    );
    return {
      count: active.length,
      annualSdeLiftUsd: active.reduce((sum, lever) => sum + lever.annualSdeLiftUsd, 0),
      exitPriceLiftUsd: active.reduce((sum, lever) => sum + lever.exitPriceLiftUsd, 0),
    };
  }, [result.upsideSimulator.levers, selectedUpsideIds]);

  const fleetAgeLabel =
    EQUIPMENT_AGE_OPTIONS.find((opt) => opt.value === input.equipmentAgeBand)?.label ?? '5–9 yrs';
  const verificationShortLabel =
    input.revenueVerification === 'utility_card_verified'
      ? 'Verified Books'
      : input.revenueVerification === 'hybrid_partial'
        ? 'Hybrid Audit'
        : 'Unverified Cash';
  const leversSummaryText = `${
    input.dealStructure === 'business_and_real_estate' ? 'Owned Real Estate' : 'Leased'
  } · ${fleetAgeLabel} fleet · ${input.ownerWeeklyHours} hrs/wk · ${verificationShortLabel}`;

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
    const ok = await copyTextToClipboard(buildGseCrmSummaryText(crmParams));
    if (ok) {
      setCopiedCrmSummary(true);
      setLastExportMessage('BOV summary copied for Grand Stage Exits CRM');
      window.setTimeout(() => setCopiedCrmSummary(false), 2600);
    }
  }

  return (
    <div className="space-y-4" data-testid="bov-valuation-calculator">
      {/* Slim Single-Row Quick-Load Preset Bar */}
      <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2.5 shadow-xs">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 whitespace-nowrap shrink-0">
            Quick Load:
          </span>
          {BOV_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0A1628] text-white border-[#0A1628]'
                    : 'bg-[#F8FAFC] text-[#0A1628] border-slate-200 hover:border-[#C8A661] hover:bg-amber-50/50'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset calculator defaults"
          title="Reset to default showcase"
          className="p-2 rounded-lg border border-slate-200 hover:border-slate-400 text-slate-500 hover:text-[#0A1628] transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Collapsible 2-Minute Muse.ai Valuation Walkthrough Drawer (Zero Clutter by Default) */}
      <NickWalkthroughPlayerCard
        collapsibleDrawer
        variant="light"
        crmIntakeUrl={crmIntakeUrl}
      />

      {/* Unified Sticky 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (5 cols): Block A (Compact Upload Bar) -> Block B (4 Core Store Inputs) -> Collapsible Fine-Tune Accordion */}
        <div className="lg:col-span-5 space-y-4 min-w-0">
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

          {/* Block B: 4 Core Store Inputs Card */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-[#0A1628]">
                  4 Core Store Inputs
                </h2>
                <p className="text-xs text-slate-500">
                  Zero 20-field forms. Every number updates your BOV live.
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-[#1B7A78] tabular-nums">
                Step 1 of 1
              </span>
            </div>

            {/* INPUT 1: Street Address + Silent Multi-API Verified Market Signals Badge */}
            <div className="space-y-2">
              <label
                htmlFor="bov-street-address"
                className="flex items-center justify-between text-xs font-bold text-[#0A1628]"
              >
                <span>1. Store Street Address or ZIP</span>
                <span className="text-[11px] font-normal text-slate-500">
                  Auto-enriches local market
                </span>
              </label>

              <PlacesAddressInput
                id="bov-street-address"
                value={input.locationQuery}
                onChange={(val) => patchInput('locationQuery', val)}
                onSelectPlace={(place) => {
                  patchInput('locationQuery', place.formattedAddress);
                  lastEnrichedAddressRef.current = '';
                  void runSilentEnrichment(place.formattedAddress);
                }}
                placeholder="e.g., 2100 Ross Ave, Dallas, TX 75201"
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
                      <div className="text-[11px] font-bold uppercase tracking-wide text-[#1B7A78]">
                        {enrichmentLoading
                          ? 'Verifying Market Signals...'
                          : enrichment
                            ? `Verified Market Signals (${enrichment.liveProvidersCount}/${enrichment.totalProvidersChecked} live feeds)`
                            : 'Verified Market Signals'}
                      </div>
                      <div className="text-xs font-semibold text-[#0A1628] leading-snug mt-0.5">
                        {enrichment
                          ? enrichment.summaryBadgeText
                          : `${result.renterDensityPercent}% Renters · ${result.utilityBenchmarkTier} · CLEANBI ${result.cleanbiGrade} (${result.cleanbiScore})`}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                        Calibrated: <strong className="text-[#0A1628]">{result.metroCalibrationLabel}</strong> · Water ${result.metroWaterTariffPerCcfUsd.toFixed(2)}/CCF · Spread ±{result.confidenceSpreadPct}%
                      </div>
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
                    {enrichment ? (
                      <>
                        {/* 4 Distilled Institutional Underwriting Indices */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-md bg-white border border-slate-200 p-2">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Demand &amp; Pricing Power
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                              <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A1628]">
                                {enrichment.signals.catchment.indexScore}/100
                              </span>
                              <span className="text-[11px] text-slate-600 tabular-nums truncate">
                                {enrichment.signals.catchment.hudTwoBrFmr
                                  ? `2BR $${enrichment.signals.catchment.hudTwoBrFmr.toLocaleString()}`
                                  : `${enrichment.signals.catchment.renterPct}% rent`}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-md bg-white border border-slate-200 p-2">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Competitive Moat
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                              <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A1628]">
                                {enrichment.signals.rivalPressure.indexScore}/100
                              </span>
                              <span className="text-[11px] text-slate-600 truncate tabular-nums">
                                {enrichment.signals.rivalPressure.competitorsWithin1Mile}/
                                {enrichment.signals.rivalPressure.competitorsWithin3Miles}/
                                {enrichment.signals.rivalPressure.competitorsWithin5Miles} (1/3/5m)
                              </span>
                            </div>
                          </div>

                          <div className="rounded-md bg-white border border-slate-200 p-2">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Utility &amp; Solar Audit
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                              <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A1628]">
                                {enrichment.signals.utilitySolar.indexScore}/100
                              </span>
                              <span className="text-[11px] text-slate-600 tabular-nums">
                                {enrichment.signals.utilitySolar.electricCentsPerKwh.toFixed(1)}¢/kWh
                              </span>
                            </div>
                          </div>

                          <div className="rounded-md bg-white border border-slate-200 p-2">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Real Estate &amp; Comps
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                              <span className="text-sm font-extrabold font-mono tabular-nums text-[#0A1628]">
                                {enrichment.signals.buildingLease.indexScore}/100
                              </span>
                              <span className="text-[11px] text-slate-600 tabular-nums">
                                ${enrichment.signals.buildingLease.benchmarkRentPerSqFtAnnual}/sf
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Compact 3D Aerial / Street View Visual Recon (Only Inside Expandable Accordion) */}
                        {(enrichment.signals.rivalPressure.satelliteImageDataUrl ||
                          enrichment.signals.rivalPressure.streetViewImageDataUrl ||
                          enrichment.signals.rivalPressure.aerialVideoUrl) && (
                          <div className="grid grid-cols-2 gap-2">
                            {enrichment.signals.rivalPressure.satelliteImageDataUrl && (
                              <div className="rounded-md overflow-hidden border border-slate-200 bg-slate-900">
                                <img
                                  src={enrichment.signals.rivalPressure.satelliteImageDataUrl}
                                  alt="Satellite roofline and parking ingress view"
                                  className="w-full h-24 object-cover"
                                />
                                <div className="px-2 py-1 text-[10px] font-semibold text-slate-200 bg-[#0A1628] flex items-center justify-between">
                                  <span>Aerial / Roof Recon</span>
                                  {enrichment.signals.rivalPressure.aerialVideoUrl && (
                                    <a
                                      href={enrichment.signals.rivalPressure.aerialVideoUrl}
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
                            {enrichment.signals.rivalPressure.streetViewImageDataUrl && (
                              <div className="rounded-md overflow-hidden border border-slate-200 bg-slate-900">
                                <img
                                  src={enrichment.signals.rivalPressure.streetViewImageDataUrl}
                                  alt="Storefront Street View visibility and parking check"
                                  className="w-full h-24 object-cover"
                                />
                                <div className="px-2 py-1 text-[10px] font-semibold text-slate-200 bg-[#0A1628] flex items-center justify-between">
                                  <span>Street View Ingress</span>
                                  {enrichment.signals.rivalPressure.googleMapsStreetUrl && (
                                    <a
                                      href={enrichment.signals.rivalPressure.googleMapsStreetUrl}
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
                          {enrichment.telemetryRows.map((row, idx) => (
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
                                  {row.status}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-600">
                        Location benchmarked via CLEANBI™ Grade {result.cleanbiGrade} ({result.cleanbiScore}/100), {result.renterDensityPercent}% renter density, and {result.utilityBenchmarkTier} regional tariff.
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
                  {fmtUsd(Math.round(input.annualGrossRevenue / 12))}/mo
                </span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                  $
                </span>
                <input
                  id="bov-annual-gross"
                  type="text"
                  inputMode="numeric"
                  value={input.annualGrossRevenue.toLocaleString('en-US')}
                  onChange={(e) => {
                    const nextGross = parseCurrencyInput(e.target.value);
                    patchInput('annualGrossRevenue', nextGross);
                  }}
                  className="w-full h-11 pl-7 pr-3 rounded-lg border border-slate-300 focus:border-[#0A1628] focus:ring-2 focus:ring-[#C8A661]/40 font-mono text-sm font-bold text-[#0A1628] tabular-nums"
                />
              </div>
            </div>

            {/* INPUT 3: Annual Seller Cash Flow / SDE */}
            <div className="space-y-1.5">
              <label
                htmlFor="bov-annual-sde"
                className="flex items-center justify-between text-xs font-bold text-[#0A1628]"
              >
                <span>3. Annual Cash Flow / Seller Net (SDE)</span>
                <span className="font-mono text-[11px] font-semibold text-[#1B7A78] tabular-nums">
                  {sdeMarginPct}% reported margin
                </span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                  $
                </span>
                <input
                  id="bov-annual-sde"
                  type="text"
                  inputMode="numeric"
                  value={input.sellerReportedSde.toLocaleString('en-US')}
                  onChange={(e) => {
                    patchInput('sellerReportedSde', parseCurrencyInput(e.target.value));
                  }}
                  className="w-full h-11 pl-7 pr-3 rounded-lg border border-slate-300 focus:border-[#0A1628] focus:ring-2 focus:ring-[#C8A661]/40 font-mono text-sm font-bold text-[#0A1628] tabular-nums"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Recast bankable SDE ({result.sdeBreakdown.repairsAlreadyInPnl ? 'repairs in P&L' : '−6% maint. reserve'}):{' '}
                <strong className="font-mono text-[#0A1628] tabular-nums">
                  {fmtUsd(result.sdeBreakdown.normalizedSde)}/yr
                </strong>
              </p>
            </div>

            {/* INPUT 4: Monthly Rent + Remaining Lease Years */}
            <div className="space-y-3 pt-1 border-t border-slate-100">
              <div className="space-y-1.5">
                <label
                  htmlFor="bov-monthly-rent"
                  className="flex items-center justify-between text-xs font-bold text-[#0A1628]"
                >
                  <span>4. Monthly Base Rent + NNN</span>
                  <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                    {input.dealStructure === 'business_and_real_estate'
                      ? 'Owner-Occupied Real Estate'
                      : `${result.rentToRevenuePct.toFixed(1)}% of gross`}
                  </span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                    $
                  </span>
                  <input
                    id="bov-monthly-rent"
                    type="text"
                    inputMode="numeric"
                    disabled={input.dealStructure === 'business_and_real_estate'}
                    value={
                      input.dealStructure === 'business_and_real_estate'
                        ? '0'
                        : monthlyRentDisplay.toLocaleString('en-US')
                    }
                    onChange={(e) => {
                      const monthly = parseCurrencyInput(e.target.value);
                      patchInput('annualRent', monthly * 12);
                    }}
                    className="w-full h-11 pl-7 pr-14 rounded-lg border border-slate-300 disabled:bg-slate-100 disabled:text-slate-400 focus:border-[#0A1628] focus:ring-2 focus:ring-[#C8A661]/40 font-mono text-sm font-bold text-[#0A1628] tabular-nums"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono">
                    / mo
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-[#0A1628]">
                  <span>Guaranteed Lease Term Remaining (incl. options)</span>
                  <span className="text-[11px] font-normal text-slate-500">SBA rule: 10+ yrs</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {LEASE_OPTIONS.map((opt) => {
                    const active = input.leaseTermBand === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => patchInput('leaseTermBand', opt.value)}
                        className={`px-2 py-2 rounded-lg border text-center transition-colors cursor-pointer min-w-0 ${
                          active
                            ? 'bg-[#0A1628] text-white border-[#0A1628]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#C8A661]'
                        }`}
                      >
                        <div className="text-xs font-bold leading-tight">{opt.label}</div>
                        <div
                          className={`text-[10px] leading-tight mt-0.5 ${
                            active ? 'text-[#E5C989]' : 'text-slate-400'
                          }`}
                        >
                          {opt.note}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* COLLAPSIBLE ACCORDION: Fine-Tune Store Details & Pre-Listing Levers (Collapsed by default) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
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
                      <input
                        id="bov-re-noi"
                        type="text"
                        inputMode="numeric"
                        value={input.realEstateNoiAnnual.toLocaleString('en-US')}
                        onChange={(e) =>
                          patchInput('realEstateNoiAnnual', parseCurrencyInput(e.target.value))
                        }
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
                      <input
                        id="bov-re-cap"
                        type="number"
                        step="0.25"
                        min="4"
                        max="12"
                        value={input.realEstateCapRatePct}
                        onChange={(e) => {
                          const val = Number.parseFloat(e.target.value);
                          patchInput('realEstateCapRatePct', Number.isFinite(val) ? val : 7.5);
                        }}
                        className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </div>
                  </div>
                )}

                {/* Control 1: Equipment Fleet Age, Machine Count & 200G+ Mix */}
                <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#0A1628]">
                    <span>Equipment Fleet Age</span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <label htmlFor="bov-total-machines" className="text-slate-500 font-medium">
                        Machines:
                      </label>
                      <input
                        id="bov-total-machines"
                        type="number"
                        min={10}
                        max={300}
                        value={input.totalMachines ?? result.estimatedMachineCount}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          patchInput('totalMachines', Number.isFinite(parsed) ? Math.max(10, Math.min(300, parsed)) : 40);
                        }}
                        className="w-16 h-7 px-2 rounded border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                      <span className="font-mono text-[#1B7A78] tabular-nums">
                        200G+: {input.highSpeed200GMixPct}%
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
                          input.equipmentAgeBand === opt.value
                            ? 'bg-[#0A1628] text-white border-[#0A1628]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#C8A661]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="pt-0.5">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      aria-label="High-speed 200G+ washer mix percentage"
                      value={input.highSpeed200GMixPct}
                      onChange={(e) => patchInput('highSpeed200GMixPct', Number(e.target.value))}
                      className="w-full accent-[#1B7A78] cursor-pointer"
                    />
                  </div>
                </div>

                {/* Control 2: Weekly Owner Hours */}
                <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[#0A1628]">
                    <span>Weekly Owner Hours</span>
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
                    <span className="text-xs font-bold text-[#0A1628]">
                      Utility &amp; Revenue Verification
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <label htmlFor="bov-annual-utilities" className="text-slate-500 font-medium">
                        Utilities/yr:
                      </label>
                      <input
                        id="bov-annual-utilities"
                        type="text"
                        inputMode="numeric"
                        value={input.annualUtilities.toLocaleString('en-US')}
                        onChange={(e) =>
                          patchInput('annualUtilities', parseCurrencyInput(e.target.value))
                        }
                        className="w-24 h-7 px-2 rounded border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                      <span className="font-mono text-slate-500 tabular-nums">
                        ({utilitiesPctDisplay}%{!utilitiesManuallyEdited ? ' auto' : ''})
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
                  <label className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-[11px] text-slate-700 cursor-pointer">
                    <span>
                      <strong className="text-[#0A1628]">Reported SDE already includes repairs &amp; parts</strong>
                      <span className="block text-[10px] text-slate-500">
                        Uncheck only if your cash flow figure excludes maintenance (applies 6% reserve).
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={input.repairsAlreadyInPnl !== false}
                      onChange={(e) => patchInput('repairsAlreadyInPnl', e.target.checked)}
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
                      <input
                        id="bov-monthly-water-ccf"
                        type="number"
                        min={0}
                        max={20000}
                        step="1"
                        placeholder="e.g. 210"
                        value={input.monthlyWaterCcf && input.monthlyWaterCcf > 0 ? input.monthlyWaterCcf : ''}
                        onChange={(e) => {
                          const v = Number.parseFloat(e.target.value);
                          patchInput('monthlyWaterCcf', Number.isFinite(v) && v > 0 ? v : undefined);
                        }}
                        className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-slate-600">
                        Avg Wash Vend ($/load · optional)
                      </span>
                      <input
                        id="bov-avg-wash-vend"
                        type="number"
                        min={1}
                        max={25}
                        step="0.25"
                        placeholder="e.g. 4.75"
                        value={input.averageWashVendUsd && input.averageWashVendUsd > 0 ? input.averageWashVendUsd : ''}
                        onChange={(e) => {
                          const v = Number.parseFloat(e.target.value);
                          patchInput('averageWashVendUsd', Number.isFinite(v) && v > 0 ? v : undefined);
                        }}
                        className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-slate-600">
                        IRS Tax Return Gross (Sched C / 1120-S / yr)
                      </span>
                      <input
                        id="bov-tax-return-gross"
                        type="text"
                        inputMode="numeric"
                        placeholder="e.g. 350,000"
                        value={
                          input.taxReturnGrossAnnual && input.taxReturnGrossAnnual > 0
                            ? input.taxReturnGrossAnnual.toLocaleString('en-US')
                            : ''
                        }
                        onChange={(e) => {
                          const v = parseCurrencyInput(e.target.value);
                          patchInput('taxReturnGrossAnnual', v > 0 ? v : undefined);
                        }}
                        className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-semibold text-slate-600">
                        Card Processor Deposits (Nayax / CCI / yr)
                      </span>
                      <input
                        id="bov-card-processor-deposits"
                        type="text"
                        inputMode="numeric"
                        placeholder="e.g. 265,000"
                        value={
                          input.cardProcessorAnnualDeposits && input.cardProcessorAnnualDeposits > 0
                            ? input.cardProcessorAnnualDeposits.toLocaleString('en-US')
                            : ''
                        }
                        onChange={(e) => {
                          const v = parseCurrencyInput(e.target.value);
                          patchInput('cardProcessorAnnualDeposits', v > 0 ? v : undefined);
                        }}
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
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#C8A661]">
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
        </div>

        {/* RIGHT COLUMN (7 cols, Sticky): Decisive BOV Gauge Card -> 3-Tab Analysis Panel */}
        <div className="lg:col-span-7 lg:sticky lg:top-20 space-y-5 min-w-0">
          {/* 1. DECISIVE BOV GAUGE CARD */}
          <div className="rounded-xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            {/* Dark Institutional Valuation Header */}
            <div className="bg-[#0A1628] text-white p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-300 truncate">
                  Subject Property:{' '}
                  <span className="text-white font-bold">
                    {enrichment?.formattedAddress || result.locationLabel}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-1 rounded border text-[11px] font-bold whitespace-nowrap ${sbaBadgeClass}`}
                >
                  {result.sbaBankabilityStatus} · {result.sbaBankabilityScore}/100
                </span>
              </div>

              {/* 3 Decisive Headline Metrics: As-Is Value, Exit-Optimized Target, SBA 7(a) Buyer Pool % */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Defensible As-Is Value
                  </div>
                  <div
                    data-testid="bov-asis-target"
                    className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums text-white"
                  >
                    {fmtUsd(result.asIsTarget)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-300 tabular-nums">
                    {fmtCompactUsd(result.asIsLow)}–{fmtCompactUsd(result.asIsHigh)} ·{' '}
                    <span className="text-[#E5C989] font-bold">
                      {result.impliedMultiple.toFixed(2)}x SDE
                    </span>
                  </div>
                </div>

                <div className="rounded-lg bg-emerald-950/45 border border-emerald-500/35 p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                    Exit-Optimized Target
                  </div>
                  <div
                    data-testid="bov-exit-target"
                    className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums text-emerald-300"
                  >
                    {fmtUsd(result.exitOptimizedTarget)}
                  </div>
                  <div className="text-[11px] font-mono text-emerald-200 tabular-nums">
                    {result.totalEquityUplift > 0
                      ? `+${fmtUsd(result.totalEquityUplift)} pre-listing lift`
                      : 'Near peak exit multiple'}
                  </div>
                </div>

                <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    <span>SBA 7(a) Buyer Pool</span>
                    <span className="font-mono text-[#E5C989] normal-case tabular-nums">
                      {result.dscrAtTargetPrice.toFixed(2)}x DSCR
                    </span>
                  </div>
                  <div
                    data-testid="bov-sba-ceiling"
                    className="flex items-baseline gap-1.5 font-mono tabular-nums"
                  >
                    <span className="text-2xl sm:text-[26px] font-extrabold text-[#E5C989]">
                      {result.buyerPoolReach.asIsBuyerPoolPct}%
                    </span>
                    {result.buyerPoolReach.buyerPoolGainPct > 0 && (
                      <span className="text-xs font-bold text-emerald-300">
                        → {result.buyerPoolReach.exitOptimizedBuyerPoolPct}%
                      </span>
                    )}
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        result.buyerPoolReach.asIsBuyerPoolPct >= 70
                          ? 'bg-emerald-400'
                          : result.buyerPoolReach.asIsBuyerPoolPct >= 40
                            ? 'bg-amber-400'
                            : 'bg-red-500'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(8, result.buyerPoolReach.asIsBuyerPoolPct))}%`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] font-mono text-slate-300 tabular-nums">
                    SBA Ceiling {fmtCompactUsd(result.maxSbaSupportablePurchasePrice)}
                  </div>
                </div>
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
                    onClick={() => setActiveAnalysisTab('consultant')}
                    className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Open War Room →
                  </button>
                </div>
              )}

              {/* RED-TO-GREEN INSTITUTIONAL PRICE GAUGE */}
              <div className="space-y-2.5 pt-1" data-testid="bov-price-gauge">
                <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-semibold text-slate-300">
                  <span>Distressed / Low Offer</span>
                  <span className="hidden sm:inline">Defensible As-Is Range</span>
                  <span className="text-emerald-300 text-right">Exit-Optimized Ceiling</span>
                </div>

                <div className="relative pt-5 pb-6">
                  <div className="h-3.5 w-full rounded-full bg-gradient-to-r from-red-600 via-amber-500 to-emerald-500 shadow-inner relative">
                    <div
                      className="absolute top-0 bottom-0 rounded-full border border-white/75 bg-white/20"
                      style={{
                        left: `${gaugeGeometry.lowPct}%`,
                        width: `${Math.max(4, gaugeGeometry.highPct - gaugeGeometry.lowPct)}%`,
                      }}
                    />

                    {/* Marker: SBA 7(a) Ceiling */}
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-10"
                      style={{ left: `${gaugeGeometry.sbaPct}%` }}
                    >
                      <div className="w-1 h-5 rounded-full bg-[#E5C989] mx-auto" />
                      <div className="mt-1 px-1.5 py-0.5 rounded bg-[#0F172A] border border-[#C8A661]/60 text-[10px] font-mono font-bold text-[#E5C989] whitespace-nowrap tabular-nums">
                        SBA {fmtCompactUsd(result.maxSbaSupportablePurchasePrice)}
                      </div>
                    </div>

                    {/* Marker: As-Is Target */}
                    <div
                      className="absolute -top-6 -translate-x-1/2 z-20 flex flex-col items-center"
                      style={{ left: `${gaugeGeometry.targetPct}%` }}
                    >
                      <span className="px-2 py-0.5 rounded bg-white text-[#0A1628] text-[10px] font-mono font-extrabold whitespace-nowrap shadow tabular-nums">
                        As-Is {fmtCompactUsd(result.asIsTarget)}
                      </span>
                      <span className="w-2.5 h-2.5 rounded-full bg-white border-2 border-[#0A1628] mt-1 shadow" />
                    </div>

                    {/* Marker: Exit-Optimized Target */}
                    {result.totalEquityUplift >= 10_000 && (
                      <div
                        className="absolute -top-6 -translate-x-1/2 z-20 flex flex-col items-center"
                        style={{ left: `${gaugeGeometry.exitPct}%` }}
                      >
                        <span className="px-2 py-0.5 rounded bg-emerald-400 text-[#0A1628] text-[10px] font-mono font-extrabold whitespace-nowrap shadow tabular-nums">
                          Exit {fmtCompactUsd(result.exitOptimizedTarget)}
                        </span>
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 border-2 border-[#0A1628] mt-1 shadow" />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 border-t border-slate-800 pt-2.5">
                  <span>{result.sbaBankabilityHeadline}</span>
                  {result.realEstateValue > 0 && (
                    <span className="font-mono text-[11px] text-[#E5C989] tabular-nums">
                      Includes Real Estate: {fmtCompactUsd(result.realEstateValue)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* CRITICAL ALERTS (Rendered Only When Red Flags Are Triggered) */}
            {result.alerts.length > 0 && (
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

            {/* TOP 3 PLAIN-ENGLISH MOVES */}
            <div className="p-5 sm:p-6 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
                  <h2 className="text-sm font-extrabold text-[#0A1628]">
                    Top 3 Plain-English Moves Before Listing
                  </h2>
                </div>
                {result.totalEquityUplift > 0 && (
                  <span className="text-xs font-mono font-extrabold text-emerald-700 tabular-nums">
                    +{fmtUsd(result.totalEquityUplift)} Exit Impact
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
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-start gap-2.5 text-xs text-emerald-950">
                  <Sparkles className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <strong>Listing-Ready Fundamentals:</strong> Your lease term, utility verification, and operating profile already align with institutional buyer benchmarks.
                  </div>
                </div>
              )}

              {/* PRIMARY ACTION ROW: Export, Email & 1-Click Shareable Private BOV Link */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    data-testid="bov-export-xlsx-btn"
                    onClick={handleDownloadExcel}
                    className="min-h-[42px] px-3 py-2 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                    <span>Download .xlsx</span>
                  </button>

                  <button
                    type="button"
                    data-testid="bov-download-pdf"
                    onClick={handleDownloadPdf}
                    className="min-h-[42px] px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                    <span>Branded PDF</span>
                  </button>

                  <button
                    type="button"
                    data-testid="bov-send-any-recipient-cta"
                    onClick={() => setSendBovModalOpen(true)}
                    className="min-h-[42px] px-3 py-2 rounded-lg bg-[#1B7A78] hover:bg-[#14615F] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Email BOV</span>
                  </button>

                  <button
                    type="button"
                    data-testid="bov-copy-shareable-link-btn"
                    disabled={sharingLink}
                    onClick={handleCopyShareableBovLink}
                    className="min-h-[42px] px-2.5 py-2 rounded-lg bg-white hover:bg-amber-50/70 border border-[#C8A661] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight disabled:opacity-60"
                  >
                    {sharingLink ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#9A742B] shrink-0" aria-hidden="true" />
                        <span>Saving Link...</span>
                      </>
                    ) : sharedLinkInfo ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5 text-[#9A742B] shrink-0" aria-hidden="true" />
                        <span>Share BOV Link</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Grand Stage Exits Auto-Forwarded CRM Intake & Broker Review Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <a
                    href={crmIntakeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="bov-gse-crm-intake-cta"
                    className="sm:col-span-6 min-h-[42px] px-3.5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors text-center leading-snug"
                  >
                    <span>Start Official Grand Stage Exits Seller Intake →</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    data-testid="bov-copy-crm-summary-btn"
                    onClick={handleCopyCrmSummary}
                    className="sm:col-span-3 min-h-[42px] px-3 py-2 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 border border-slate-300 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight"
                  >
                    {copiedCrmSummary ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>Copied for CRM</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                        <span>Copy BOV Summary</span>
                      </>
                    )}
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
                    className="sm:col-span-3 min-h-[42px] px-3 py-2 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                    <span>Review With Nick</span>
                  </button>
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

                {/* Subtle Secondary Utilities + Export Confirmation */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      data-testid="bov-export-csv-btn"
                      onClick={handleDownloadCsv}
                      className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-[#0A1628] cursor-pointer"
                    >
                      <Table2 className="w-3 h-3 text-[#1B7A78]" aria-hidden="true" />
                      <span>Export CSV</span>
                    </button>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <button
                      type="button"
                      data-testid="bov-load-deal-simulator"
                      onClick={handleLoadIntoDealSimulator}
                      className="inline-flex items-center gap-1 font-semibold text-[#1D3461] hover:text-[#0A1628] cursor-pointer"
                    >
                      <span>Load Into Deal Simulator Pro</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>

                  {(lastExportMessage || pdfDownloadedName) && (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-xs">
                        {lastExportMessage || `Downloaded ${pdfDownloadedName}`}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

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
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#C8A661]">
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
                      ? ' · Hard-capped at 3.10x (Rent > 25% of gross)'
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
                      <input
                        id="bov-verified-addbacks"
                        type="text"
                        inputMode="numeric"
                        value={(input.verifiedAddBacksAnnual ?? 0).toLocaleString('en-US')}
                        onChange={(e) =>
                          patchInput('verifiedAddBacksAnnual', parseCurrencyInput(e.target.value))
                        }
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

                  {/* 3. Equipment CapEx Haircut */}
                  <div className="px-4 py-2.5 flex items-start justify-between gap-3 bg-slate-50/70">
                    <div>
                      <div className="font-bold text-[#0A1628]">
                        3. 24-Month Equipment CapEx Haircut ({result.fleetRemainingLifePct}% Est. Remaining Fleet Life)
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {result.retoolCapexDeduction > 0
                          ? 'Near-term washer/dryer replacement & inverter CapEx deducted directly off enterprise value.'
                          : 'Modernized high-spin fleet — $0 mandatory 24-month replacement CapEx haircut.'}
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
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11px] tabular-nums">
                    <div className="rounded-md bg-white border border-slate-200 p-2.5 space-y-1">
                      <div className="text-slate-500">As-Is Buyer Pool ({result.buyerPoolReach.asIsPoolLabel})</div>
                      <div className="text-sm font-extrabold text-[#0A1628]">
                        ~{result.buyerPoolReach.asIsBuyerPoolPct}% of Buyers · Max Loan{' '}
                        {result.buyerPoolReach.asIsMaxSbaLoan > 0
                          ? fmtUsd(result.buyerPoolReach.asIsMaxSbaLoan)
                          : '$0'}
                      </div>
                    </div>
                    <div className="rounded-md bg-white border border-emerald-200 p-2.5 space-y-1">
                      <div className="text-emerald-700">
                        Exit-Optimized Pool ({result.buyerPoolReach.exitOptimizedPoolLabel})
                      </div>
                      <div className="text-sm font-extrabold text-emerald-800">
                        ~{result.buyerPoolReach.exitOptimizedBuyerPoolPct}% of Buyers · Max Loan{' '}
                        {fmtUsd(result.buyerPoolReach.exitOptimizedMaxSbaLoan)}
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {result.buyerPoolReach.primaryUnlockNote}
                  </p>
                </div>
              </div>
            )}
          </div>
          {/* Live Verified Grand Stage Exits Buyer Demand (Queried from /buy Mandates by Radius & Budget) */}
          <VerifiedBuyerDemandCard
            location={enrichment?.formattedAddress || input.locationQuery}
            lat={enrichment?.coordinates?.lat ?? null}
            lng={enrichment?.coordinates?.lng ?? null}
            askingPrice={result.asIsTarget}
            onNavigate={onNavigate}
          />
          {/* Comparable Closed Laundromat Sales (Firestore + Verified Benchmark Comps) */}
          <BovClosedCompsCard
            locationQuery={input.locationQuery}
            dealStructure={input.dealStructure}
            annualGrossRevenue={input.annualGrossRevenue}
            recastSde={result.sdeBreakdown.normalizedSde}
            impliedMultiple={result.impliedMultiple}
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
      </div>

      {/* Verified 2025/2026 BizBuySell Market Benchmarks & Official Grand Stage Exits Intake */}
      <BizBuySellBenchmarksCard
        compact
        variant="light"
        showFlyerPreview
        crmIntakeUrl={crmIntakeUrl}
      />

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
