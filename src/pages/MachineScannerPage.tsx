import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  Layers,
  Mail,
  Minus,
  Plus,
  QrCode,
  ScanBarcode,
  Search,
  ShieldCheck,
  Trash2,
  TrendingDown,
  Wrench,
} from 'lucide-react';
import Header from '../components/Header';
import DirectAnswerBox from '../components/DirectAnswerBox';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import SeoHead from '../components/SeoHead';
import PhotoDiagnosisPanel, {
  type ScannerAutoFillPayload,
} from '../components/diagnostics/PhotoDiagnosisPanel';
import { saveBovHandoffSession } from '../components/BovValuationCalculatorView';
import MachineQrCodeModal from '../components/MachineQrCodeModal';
import LiveQrScannerPanel from '../components/diagnostics/LiveQrScannerPanel';
import {
  inferEquipmentBrandIdFromLabel,
  type MachineQrDescriptor,
  type ScannedQrDecodeResult,
} from '../utils/machineQrHelper';
import { EQUIPMENT_DATABASE_2025, type EquipmentItem2025 } from '../data/equipment-database-2025';
import {
  buildFleetManifestCsv,
  calculateDepreciatedUnitValue,
  calculatePiecewiseResidualRatio,
  EQUIPMENT_BRAND_ORDER,
  EQUIPMENT_BRAND_PROFILES,
  EQUIPMENT_CONDITION_META,
  evaluateMixedFleetManifest,
  sanitizeFleetBankEntries,
  SAMPLE_MIXED_FLEET_MANIFEST,
  type EquipmentBrandId,
  type EquipmentConditionId,
  type FleetBankEntry,
  type FleetMachineCategory,
} from '../engines/equipmentValuation';
import {
  decodeOemSerialNumber,
  type SerialDecoderBrandId,
} from '../../shared/utils/oemSerialDecoder';
import { AADVANTAGE_DISTRIBUTOR_URL } from '../config/oem-parts-links';
import { getErrorCodeBrands, PUBLIC_ERROR_CODES } from '../config/error-code-slugs';
import {
  buildMachineScannerJsonLd,
  MACHINE_SCANNER_FAQS,
} from '../lib/seo-schemas';

export const MACHINE_SCANNER_SEO = {
  title: 'Commercial Laundry Machine Scanner, Serial Decoder & FMV Appraiser | WashBizHub',
  description:
    'Decode Speed Queen, Huebsch, UniMac, Maytag, Electrolux, Wascomat, and LG serial numbers, verify Dexter build dates, appraise mixed-brand laundromat fleets, catch seller age discrepancies, and export Schedule A CSVs.',
  canonicalPath: '/machine-scanner',
  directAnswerHeading:
    'How do buyers verify commercial laundromat equipment age and fair market value during due diligence?',
  directAnswer:
    'Verify true machine age off the OEM serial plate first (Alliance YYMM serials, Maytag/Whirlpool week codes, or Dexter factory build verification), then appraise each mixed-brand bank on piecewise residual curves rather than straight-line tax depreciation. Tier-1 Speed Queen and Dexter machines retain 65%–70% of estimated replacement cost at year 5 and 40%–45% at year 10, while fleets older than 10 years require an explicit 35%–65% 5-year retool CapEx reserve in SBA 7(a) underwriting.',
} as const;

interface MachineScannerPageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

const MANIFEST_STORAGE_KEY = 'wbh_floor_manifest_v1';
const MANIFEST_META_STORAGE_KEY = 'wbh_floor_manifest_meta_v1';
const MANIFEST_CORRUPT_BACKUP_KEY = 'wbh_floor_manifest_corrupt_backup_v1';

const SERIAL_BRAND_OPTIONS: Array<{ id: SerialDecoderBrandId; label: string }> = [
  { id: 'auto', label: 'Auto-Detect OEM' },
  { id: 'speed_queen', label: 'Speed Queen (Alliance)' },
  { id: 'dexter', label: 'Dexter Laundry' },
  { id: 'huebsch', label: 'Huebsch (Alliance)' },
  { id: 'unimac', label: 'UniMac (Alliance)' },
  { id: 'alliance', label: 'Alliance / IPSO / Primus' },
  { id: 'continental_girbau', label: 'Continental Girbau' },
  { id: 'wascomat', label: 'Wascomat' },
  { id: 'electrolux', label: 'Electrolux Professional' },
  { id: 'maytag', label: 'Maytag Commercial / Whirlpool' },
  { id: 'lg', label: 'LG Commercial' },
  { id: 'adc', label: 'ADC (American Dryer)' },
];

const SERIAL_SAMPLE_PRESETS: Array<{
  label: string;
  brandId: SerialDecoderBrandId;
  serial: string;
  modelHint: string;
}> = [
  {
    label: 'Speed Queen 2110003250',
    brandId: 'speed_queen',
    serial: '2110003250',
    modelHint: 'SC40',
  },
  {
    label: 'Dexter W1.482910',
    brandId: 'dexter',
    serial: 'W1.482910',
    modelHint: 'T-600 Express',
  },
  {
    label: 'Maytag C31410294',
    brandId: 'maytag',
    serial: 'C31410294',
    modelHint: 'MHN33',
  },
  {
    label: 'Electrolux 5172204810',
    brandId: 'electrolux',
    serial: '5172204810',
    modelHint: 'W5180H',
  },
  {
    label: 'Plate MFG DATE: 04/2019',
    brandId: 'continental_girbau',
    serial: 'MFG DATE: 04/2019 S/N 882104',
    modelHint: 'EH060',
  },
];

const COMMERCIAL_MACHINE_CATALOG: readonly EquipmentItem2025[] = EQUIPMENT_DATABASE_2025.filter(
  (item) =>
    item.category === 'equipment' &&
    (item.type === 'washer' || item.type === 'dryer' || item.type === 'stack' || item.type === 'combo')
);

function mapCatalogBrandToProfileId(brandName: string): EquipmentBrandId {
  const lower = brandName.toLowerCase();
  if (lower.includes('speed queen')) return 'speed_queen';
  if (lower.includes('dexter')) return 'dexter';
  if (lower.includes('girbau') || lower.includes('continental')) return 'continental_girbau';
  if (lower.includes('huebsch')) return 'huebsch';
  if (lower.includes('unimac')) return 'unimac';
  if (lower.includes('wascomat')) return 'wascomat';
  if (lower.includes('electrolux')) return 'electrolux';
  if (lower.includes('maytag')) return 'maytag';
  if (lower.includes('lg')) return 'lg';
  if (lower.includes('alliance') || lower.includes('ipso')) return 'alliance';
  return 'other';
}

function mapCatalogTypeToCategory(type: EquipmentItem2025['type']): FleetMachineCategory {
  if (type === 'stack' || type === 'combo') return 'stack';
  if (type === 'dryer') return 'dryer';
  return 'washer';
}

function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${Math.round(safe).toLocaleString('en-US')}`;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

/**
 * Age for a user-confirmed decade candidate. Week-coded OEMs (Electrolux /
 * Wascomat / Maytag) must use the decoded week, not a mid-year guess, or the
 * applied age can be off by half a year.
 */
function computeExactAgeFromYearMonthWeek(
  year: number,
  month: number | null,
  week: number | null
): number {
  const now = new Date();
  const refMonth =
    month && month >= 1 && month <= 12
      ? month
      : week
        ? Math.min(12, Math.max(1, Math.ceil((week / 52) * 12)))
        : 6;
  const raw = now.getFullYear() - year + (now.getMonth() + 1 - refMonth) / 12;
  return Number(Math.max(0, Math.min(30, raw)).toFixed(1));
}

function loadSavedManifest(): FleetBankEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MANIFEST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('manifest is not an array');
    // Full validation: corrupt rows are clamped/dropped, duplicate ids made
    // unique, and a truthy string can never count as serial-verified.
    return sanitizeFleetBankEntries(parsed);
  } catch {
    // Preserve the unreadable payload for recovery instead of letting the
    // persist effect overwrite a field manifest with an empty array.
    try {
      const raw = window.localStorage.getItem(MANIFEST_STORAGE_KEY);
      if (raw && !window.localStorage.getItem(MANIFEST_CORRUPT_BACKUP_KEY)) {
        window.localStorage.setItem(MANIFEST_CORRUPT_BACKUP_KEY, raw);
      }
    } catch {
      // Storage unavailable; nothing recoverable to preserve.
    }
    return [];
  }
}

interface SavedManifestMeta {
  storeLabel: string;
  infrastructureBuildout: number;
  floorSellerClaimedAge: string;
}

function loadSavedManifestMeta(): SavedManifestMeta {
  const fallback: SavedManifestMeta = {
    storeLabel: '',
    infrastructureBuildout: 115_000,
    floorSellerClaimedAge: '',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(MANIFEST_META_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedManifestMeta>;
    return {
      storeLabel: typeof parsed.storeLabel === 'string' ? parsed.storeLabel.slice(0, 200) : '',
      infrastructureBuildout:
        typeof parsed.infrastructureBuildout === 'number' &&
        Number.isFinite(parsed.infrastructureBuildout)
          ? Math.max(0, Math.min(1_500_000, Math.round(parsed.infrastructureBuildout)))
          : fallback.infrastructureBuildout,
      floorSellerClaimedAge:
        typeof parsed.floorSellerClaimedAge === 'string' &&
        /^\d{0,2}(\.\d)?$/.test(parsed.floorSellerClaimedAge)
          ? parsed.floorSellerClaimedAge
          : '',
    };
  } catch {
    return fallback;
  }
}

export default function MachineScannerPage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: MachineScannerPageProps) {
  // Section 01: Instant OEM Serial Decoder + Optional AI Photo Scanner
  const [serialBrand, setSerialBrand] = useState<SerialDecoderBrandId>('auto');
  const [serialInput, setSerialInput] = useState<string>('');
  const [serialModelHint, setSerialModelHint] = useState<string>('');
  const [selectedCandidateYear, setSelectedCandidateYear] = useState<number | null>(null);
  const [showPhotoScanner, setShowPhotoScanner] = useState<boolean>(false);
  const [showQrCameraScanner, setShowQrCameraScanner] = useState<boolean>(false);

  // Section 02: Live Machine Bank Appraiser
  const [selectedBrand, setSelectedBrand] = useState<EquipmentBrandId>('speed_queen');
  const [selectedModelLabel, setSelectedModelLabel] = useState<string>('Speed Queen SC40 (40 lb)');
  const [bankMachineType, setBankMachineType] = useState<FleetMachineCategory>('washer');
  const [bankCapacityLabel, setBankCapacityLabel] = useState<string>('40 lb');
  const [unitReplacementCost, setUnitReplacementCost] = useState<number>(14_800);
  const [quantity, setQuantity] = useState<number>(8);
  const [ageYears, setAgeYears] = useState<number>(6);
  const [condition, setCondition] = useState<EquipmentConditionId>('good');
  const [bankSerialNumber, setBankSerialNumber] = useState<string>('');
  const [bankManufactureLabel, setBankManufactureLabel] = useState<string>('');
  const [bankSerialVerified, setBankSerialVerified] = useState<boolean>(false);
  const [bankSellerClaimedAge, setBankSellerClaimedAge] = useState<string>('');
  const [bankAddedNotice, setBankAddedNotice] = useState<string | null>(null);

  // Section 03: Multi-Bank Store Floor Manifest (persisted in localStorage).
  // Store label / buildout / seller claim persist too — a field reload must
  // not silently reset the asset floor to the $115k default.
  const [savedMeta] = useState<SavedManifestMeta>(() => loadSavedManifestMeta());
  const [storeLabel, setStoreLabel] = useState<string>(savedMeta.storeLabel);
  const [floorBanks, setFloorBanks] = useState<FleetBankEntry[]>(() => loadSavedManifest());
  const [infrastructureBuildout, setInfrastructureBuildout] = useState<number>(
    savedMeta.infrastructureBuildout
  );
  const [floorSellerClaimedAge, setFloorSellerClaimedAge] = useState<string>(
    savedMeta.floorSellerClaimedAge
  );
  const [copiedClause, setCopiedClause] = useState<boolean>(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [manifestSaveError, setManifestSaveError] = useState<boolean>(false);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    banks: FleetBankEntry[];
    label: string;
  } | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [bovPushedNotice, setBovPushedNotice] = useState<boolean>(false);
  const [qrModalMachines, setQrModalMachines] = useState<MachineQrDescriptor[] | null>(null);

  // Section 04: Catalog Search
  const [searchQuery, setSearchQuery] = useState('');
  const [machineTypeFilter, setMachineTypeFilter] = useState<'all' | 'washer' | 'dryer'>('all');

  const diagnosticBrands = useMemo(() => getErrorCodeBrands(), []);

  useEffect(() => {
    try {
      window.localStorage.setItem(MANIFEST_STORAGE_KEY, JSON.stringify(floorBanks));
      window.localStorage.setItem(
        MANIFEST_META_STORAGE_KEY,
        JSON.stringify({ storeLabel, infrastructureBuildout, floorSellerClaimedAge })
      );
      setManifestSaveError(false);
    } catch {
      // Quota / private-mode failure must be visible: the user is relying on
      // this manifest surviving a reload on the store floor.
      setManifestSaveError(true);
    }
  }, [floorBanks, storeLabel, infrastructureBuildout, floorSellerClaimedAge]);

  useEffect(() => {
    const update = () => setIsOnline(window.navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // Live deterministic OEM serial decode
  const serialDecode = useMemo(() => {
    const trimmed = serialInput.trim();
    if (!trimmed) return null;
    return decodeOemSerialNumber({
      serialNumber: trimmed,
      brandId: serialBrand,
      modelHint: serialModelHint.trim() || null,
      rawPlateText: trimmed,
    });
  }, [serialInput, serialBrand, serialModelHint]);

  // Reset decade selection whenever serial changes
  useEffect(() => {
    if (serialDecode?.status === 'decade_candidate' && serialDecode.candidateYears.length > 0) {
      setSelectedCandidateYear(serialDecode.candidateYears[0]);
    } else {
      setSelectedCandidateYear(null);
    }
  }, [serialDecode]);

  const resolvedDecodedAge = useMemo(() => {
    if (!serialDecode) return null;
    if (serialDecode.status === 'exact' && serialDecode.ageYearsExact !== null) {
      return {
        ageYears: serialDecode.ageYearsExact,
        label: serialDecode.manufactureLabel,
      };
    }
    if (serialDecode.status === 'decade_candidate' && selectedCandidateYear !== null) {
      const age = computeExactAgeFromYearMonthWeek(
        selectedCandidateYear,
        serialDecode.manufactureMonth,
        serialDecode.manufactureWeek
      );
      const dateLabel = serialDecode.manufactureWeek
        ? `Week ${serialDecode.manufactureWeek}, ${selectedCandidateYear}`
        : serialDecode.manufactureMonth
          ? `${MONTH_NAMES[serialDecode.manufactureMonth - 1]} ${selectedCandidateYear}`
          : `${selectedCandidateYear}`;
      return {
        ageYears: age,
        label: `${dateLabel} (Confirmed Decade)`,
      };
    }
    return null;
  }, [serialDecode, selectedCandidateYear]);

  const handleApplyDecodedSerialToBank = () => {
    if (!serialDecode || !resolvedDecodedAge) return;
    if (serialDecode.suggestedBrandId && EQUIPMENT_BRAND_PROFILES[serialDecode.suggestedBrandId as EquipmentBrandId]) {
      setSelectedBrand(serialDecode.suggestedBrandId as EquipmentBrandId);
    }
    if (serialModelHint.trim()) {
      setSelectedModelLabel(`${serialDecode.brandMatched} ${serialModelHint.trim()}`);
    }
    setAgeYears(Math.max(0, Math.min(30, resolvedDecodedAge.ageYears)));
    setBankSerialNumber(serialDecode.normalizedSerial || serialInput.trim());
    setBankManufactureLabel(resolvedDecodedAge.label);
    setBankSerialVerified(true);
    setBankAddedNotice(
      `Applied verified build date (${resolvedDecodedAge.label} · ${resolvedDecodedAge.ageYears.toFixed(1)} yrs) to the Bank Appraiser below.`
    );
    document.getElementById('bank-appraiser-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleApplyPhotoToScanner = (payload: ScannerAutoFillPayload) => {
    setSelectedBrand(payload.brandId);
    setSelectedModelLabel(payload.modelLabel);
    if (payload.machineType) setBankMachineType(payload.machineType);
    if (payload.capacityLabel) setBankCapacityLabel(payload.capacityLabel);
    if (typeof payload.replacementCostUsd === 'number' && payload.replacementCostUsd >= 500) {
      setUnitReplacementCost(payload.replacementCostUsd);
    }
    if (typeof payload.ageYears === 'number') {
      setAgeYears(Math.max(0, Math.min(30, Number(payload.ageYears.toFixed(1)))));
    }
    if (payload.condition) {
      setCondition(payload.condition);
    }
    if (payload.serialNumber) {
      setBankSerialNumber(payload.serialNumber);
      setSerialInput(payload.serialNumber);
      setSerialBrand(payload.brandId);
    }
    setBankManufactureLabel(payload.manufactureLabel ?? '');
    setBankSerialVerified(Boolean(payload.serialVerified));
    setBankAddedNotice(`Loaded ${payload.modelLabel} from AI Photo Inspection into the Bank Appraiser.`);
    document.getElementById('bank-appraiser-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleQrCameraScanned = (decoded: ScannedQrDecodeResult) => {
    const brandHint = decoded.context.brand || decoded.context.machineLabel || '';
    const inferredBrand = inferEquipmentBrandIdFromLabel(brandHint);
    if (inferredBrand && inferredBrand !== 'other') {
      setSerialBrand(inferredBrand as SerialDecoderBrandId);
      setSelectedBrand(inferredBrand);
    } else if (/\badc\b|american\s*dryer/i.test(brandHint)) {
      setSerialBrand('adc');
    }
    if (decoded.context.machineLabel) {
      setSerialModelHint(decoded.context.machineLabel);
      setSelectedModelLabel(decoded.context.machineLabel);
    }
    if (decoded.context.serialNumber) {
      setSerialInput(decoded.context.serialNumber);
      setBankSerialNumber(decoded.context.serialNumber);
    }
    if (decoded.context.capacity) {
      setBankCapacityLabel(decoded.context.capacity);
    }
  };

  // Single-bank live appraisal
  const bankAppraisal = useMemo(() => {
    const profile = EQUIPMENT_BRAND_PROFILES[selectedBrand] ?? EQUIPMENT_BRAND_PROFILES.other;
    const safeQty = Math.max(1, Math.min(250, Math.round(quantity || 1)));
    const safeUnitCost = Math.max(500, Math.min(120_000, Math.round(unitReplacementCost || 500)));
    const safeAge = Math.max(0, Math.min(30, Number.isFinite(ageYears) ? ageYears : 0));

    const totalReplacement = safeQty * safeUnitCost;
    const baseRatio = calculatePiecewiseResidualRatio(profile.id, safeAge);
    // Round once at bank level (as the manifest does) so the appraiser total
    // never changes by a few dollars when the bank is added to the floor.
    const fmvBank = calculateDepreciatedUnitValue({
      replacementCost: totalReplacement,
      brand: profile.id,
      ageYears: safeAge,
      condition,
    });
    const fmvUnit = Math.round(fmvBank / safeQty);
    const residualPct = totalReplacement > 0 ? Math.round((fmvBank / totalReplacement) * 100) : 0;
    const remainingUsefulLife = Math.max(0, Number((profile.usefulLife - safeAge).toFixed(1)));
    const annualMaintBank = Math.round(totalReplacement * profile.annualMaintenance);

    let retool5YrReserve = 0;
    if (safeAge > 10) {
      const yearsBeyondIn5 = Math.max(0, safeAge + 5 - profile.usefulLife);
      const urgency = Math.min(1, Math.max(0.35, yearsBeyondIn5 / 5));
      retool5YrReserve = Math.round(totalReplacement * 0.65 * urgency);
    } else if (safeAge > 5 && remainingUsefulLife <= 4) {
      const fraction = Math.min(0.4, (5 - remainingUsefulLife) * 0.08);
      retool5YrReserve = Math.round(totalReplacement * fraction);
    }

    const parsedClaim = bankSellerClaimedAge.trim() === '' ? null : Number(bankSellerClaimedAge);
    let claimedBankFmv: number | null = null;
    let claimedOverstatement = 0;
    let claimedAgeGap = 0;
    if (parsedClaim !== null && Number.isFinite(parsedClaim) && parsedClaim >= 0) {
      claimedBankFmv = calculateDepreciatedUnitValue({
        replacementCost: totalReplacement,
        brand: profile.id,
        ageYears: Math.min(30, parsedClaim),
        condition,
      });
      claimedOverstatement = Math.max(0, claimedBankFmv - fmvBank);
      claimedAgeGap = Number((safeAge - parsedClaim).toFixed(1));
    }

    return {
      profile,
      safeQty,
      safeUnitCost,
      safeAge,
      totalReplacement,
      baseRatio,
      fmvUnit,
      fmvBank,
      residualPct,
      remainingUsefulLife,
      retool5YrReserve,
      annualMaintBank,
      claimedBankFmv,
      claimedOverstatement,
      claimedAgeGap,
    };
  }, [selectedBrand, unitReplacementCost, quantity, ageYears, condition, bankSellerClaimedAge]);

  const handleAddBankToFloor = () => {
    const newBank: FleetBankEntry = {
      id: `bank-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: selectedModelLabel.trim() || `${bankAppraisal.profile.label} Commercial Bank`,
      brand: selectedBrand,
      machineType: bankMachineType,
      capacityLabel: bankCapacityLabel.trim() || undefined,
      quantity: bankAppraisal.safeQty,
      unitReplacementCost: bankAppraisal.safeUnitCost,
      ageYears: bankAppraisal.safeAge,
      condition,
      serialNumber: bankSerialNumber.trim() || undefined,
      manufactureLabel: bankManufactureLabel.trim() || undefined,
      serialVerified: bankSerialVerified,
      isHighSpeed200G:
        bankMachineType === 'washer' &&
        bankAppraisal.safeUnitCost >= 8_000 &&
        !/top\s*load/i.test(selectedModelLabel),
    };
    setFloorBanks((prev) => [...prev, newBank]);
    setBankAddedNotice(`Added ${newBank.quantity}× ${newBank.label} to the Store Floor Manifest.`);
  };

  const handleUpdateBankQty = (id: string, delta: number) => {
    const target = floorBanks.find((bank) => bank.id === id);
    if (target && target.quantity + delta <= 0) {
      // Stepping quantity to zero removes the bank; make it undoable so a
      // one-handed mis-tap on the floor cannot silently lose a bank.
      setUndoSnapshot({ banks: floorBanks, label: `Removed ${target.label}` });
    }
    setFloorBanks((prev) =>
      prev
        .map((bank) =>
          bank.id === id ? { ...bank, quantity: Math.max(0, bank.quantity + delta) } : bank
        )
        .filter((bank) => bank.quantity > 0)
    );
  };

  const handleRemoveBank = (id: string) => {
    const target = floorBanks.find((bank) => bank.id === id);
    if (target) setUndoSnapshot({ banks: floorBanks, label: `Removed ${target.label}` });
    setFloorBanks((prev) => prev.filter((bank) => bank.id !== id));
  };

  const handleClearFloor = () => {
    if (floorBanks.length > 0) {
      setUndoSnapshot({ banks: floorBanks, label: 'Cleared the floor manifest' });
    }
    setFloorBanks([]);
  };

  const handleUndoManifestChange = () => {
    if (!undoSnapshot) return;
    setFloorBanks(undoSnapshot.banks);
    setUndoSnapshot(null);
  };

  const handleLoadSampleFloor = () => {
    if (floorBanks.length > 0) {
      setUndoSnapshot({ banks: floorBanks, label: 'Replaced your floor with the sample' });
    }
    setFloorBanks(SAMPLE_MIXED_FLEET_MANIFEST.map((b) => ({ ...b })));
    setStoreLabel('Sample 42-Machine Mixed-Brand Floor Walk');
    setFloorSellerClaimedAge('5');
    setInfrastructureBuildout(120_000);
  };

  // Multi-bank Store Floor Manifest Evaluation
  const floorManifest = useMemo(() => {
    const parsedFloorClaim =
      floorSellerClaimedAge.trim() === '' ? null : Number(floorSellerClaimedAge);
    return evaluateMixedFleetManifest({
      banks: floorBanks,
      infrastructureBuildoutValue: infrastructureBuildout,
      sellerClaimedAvgAgeYears:
        parsedFloorClaim !== null && Number.isFinite(parsedFloorClaim) ? parsedFloorClaim : null,
    });
  }, [floorBanks, infrastructureBuildout, floorSellerClaimedAge]);

  const handlePushFleetToValuationCalculator = () => {
    if (floorManifest.bankCount === 0) return;
    saveBovHandoffSession({
      equipmentAgeBand: floorManifest.bovEquipmentAgeBand,
      totalMachines: floorManifest.totalMachines,
      highSpeed200GMixPct: floorManifest.estimatedHighSpeed200GMixPct,
      ...(storeLabel.trim() ? { locationQuery: storeLabel.trim() } : {}),
    });
    setBovPushedNotice(true);
    window.setTimeout(() => {
      onNavigate('/laundromat-valuation-calculator');
    }, 250);
  };

  const handleExportManifestCsv = () => {
    if (floorManifest.bankCount === 0) return;
    const csv = buildFleetManifestCsv(
      floorManifest,
      storeLabel.trim() || 'Laundromat Subject Store'
    );
    // BOM so Excel renders the em dashes / × in labels instead of mojibake.
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (storeLabel.trim() || 'washbizhub-schedule-a')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${slug || 'washbizhub-schedule-a'}-equipment-audit.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Revoking synchronously can cancel the download on mobile Safari.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyLoiClause = async () => {
    const clause =
      floorManifest.ageDiscrepancy?.loiClauseSummary ??
      `Schedule A Equipment Verification (${storeLabel.trim() || 'Subject Store'}): Physical floor walk of ${floorManifest.totalMachines} commercial machines (${floorManifest.totalWashers} washers, ${floorManifest.totalDryerPockets} dryer pockets) established a cost-weighted average fleet age of ${floorManifest.costWeightedAvgAgeYears.toFixed(1)} years (${floorManifest.serialVerifiedPct}% serial-verified). Estimated replacement cost: ${formatUsd(floorManifest.totalReplacementCost)}; verified depreciated equipment FMV: ${formatUsd(floorManifest.depreciatedEquipmentFmv)}; total asset floor with leasehold buildout: ${formatUsd(floorManifest.assetFloorValue)}; 5-year retool CapEx exposure: ${formatUsd(floorManifest.fiveYearRetoolCapexLiability)}. All figures are estimated commercial benchmarks subject to formal distributor quotes.`;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(clause);
      setCopiedClause(true);
      window.setTimeout(() => setCopiedClause(false), 2500);
      return;
    } catch {
      // Clipboard API blocked (permissions / insecure context): legacy fallback.
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = clause;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (!copied) throw new Error('copy command rejected');
      setCopiedClause(true);
      window.setTimeout(() => setCopiedClause(false), 2500);
    } catch {
      setCopyError(
        'Copy was blocked by the browser. Export the Schedule A CSV instead, or allow clipboard access and retry.'
      );
    }
  };

  // Filtered commercial model catalog
  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return COMMERCIAL_MACHINE_CATALOG.filter((item) => {
      if (machineTypeFilter === 'washer' && item.type !== 'washer') return false;
      if (machineTypeFilter === 'dryer' && item.type === 'washer') return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.capacity.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q)
      );
    }).slice(0, 24);
  }, [searchQuery, machineTypeFilter]);

  const handleLoadModelIntoScanner = (item: EquipmentItem2025) => {
    setSelectedBrand(mapCatalogBrandToProfileId(item.brand));
    setSelectedModelLabel(`${item.name} (${item.capacity})`);
    setBankMachineType(mapCatalogTypeToCategory(item.type));
    setBankCapacityLabel(item.capacity);
    setUnitReplacementCost(item.pricing.new);
    setBankSerialVerified(false);
    setBankSerialNumber('');
    setBankManufactureLabel('');
    document.getElementById('bank-appraiser-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleQuickAddModelToFloor = (item: EquipmentItem2025) => {
    const brandId = mapCatalogBrandToProfileId(item.brand);
    const category = mapCatalogTypeToCategory(item.type);
    setFloorBanks((prev) => [
      ...prev,
      {
        id: `cat-${item.id}-${Date.now()}`,
        label: `${item.name} (${item.capacity})`,
        brand: brandId,
        machineType: category,
        capacityLabel: item.capacity,
        quantity: category === 'stack' ? 6 : 4,
        unitReplacementCost: item.pricing.new,
        ageYears: bankAppraisal.safeAge,
        condition,
        serialVerified: false,
        isHighSpeed200G: category === 'washer' && (item.gForce ?? 0) >= 200,
      },
    ]);
    document.getElementById('floor-manifest-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const matchedErrorCodes = useMemo(() => {
    const profileLabel = bankAppraisal.profile.label.toLowerCase();
    const matches = PUBLIC_ERROR_CODES.filter((e) => {
      const m = e.manufacturer.toLowerCase();
      return (
        m.includes(profileLabel.split(' ')[0]) ||
        (selectedBrand === 'continental_girbau' && m.includes('girbau')) ||
        (selectedBrand === 'alliance' && m.includes('speed queen'))
      );
    });
    return (matches.length > 0 ? matches : PUBLIC_ERROR_CODES).slice(0, 6);
  }, [bankAppraisal.profile.label, selectedBrand]);

  const jsonLd = useMemo(() => buildMachineScannerJsonLd(), []);

  return (
    <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
      <SeoHead
        title={MACHINE_SCANNER_SEO.title}
        description={MACHINE_SCANNER_SEO.description}
        canonicalPath={MACHINE_SCANNER_SEO.canonicalPath}
        jsonLd={jsonLd}
      />

      <Header
        activePath="/machine-scanner"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
        {/* Hero Masthead */}
        <section className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-800 pb-6">
            <div className="space-y-2.5 max-w-3xl">
              <div className="text-xs font-mono uppercase tracking-[0.18em] text-[#C8A661]">
                WashBizHub Field Audit Instrument · 11 Commercial OEMs
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                Equipment Valuation, Depreciator &amp; Serial Scanner
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Decode OEM serial plates offline in seconds, appraise mixed-brand store floors on
                piecewise residual curves, catch seller age understatements in real dollars, and
                export Schedule A manifests straight into your valuation model or LOI.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowPhotoScanner((prev) => !prev);
                  document
                    .getElementById('serial-decoder-section')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>{showPhotoScanner ? 'Hide Plate Photo AI' : 'Scan Plate Photo (AI)'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/laundromat-valuation-calculator')}
                className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-700 hover:border-[#C8A661] text-slate-100 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <Calculator className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>Valuation Calculator</span>
              </button>
            </div>
          </div>

          <DirectAnswerBox
            heading={MACHINE_SCANNER_SEO.directAnswerHeading}
            summary={MACHINE_SCANNER_SEO.directAnswer}
            tone="dark"
          />
        </section>

        {/* SECTION 01 — INSTANT OEM SERIAL-NUMBER & DATA-PLATE DECODER */}
        <section
          id="serial-decoder-section"
          className="rounded-xl bg-[#0A1628] border border-slate-800 p-5 sm:p-7 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#2BB5B2]">
                <ScanBarcode className="w-4 h-4" aria-hidden="true" />
                <span>Instant Offline Verification · Zero Sign-In Required</span>
              </div>
              <h2 className="text-xl font-bold text-white">
                01. OEM Serial-Number &amp; Rating-Plate Date Decoder
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowQrCameraScanner((prev) => !prev);
                  if (!showQrCameraScanner) setShowPhotoScanner(false);
                }}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  showQrCameraScanner
                    ? 'bg-[#C8A661] border-[#C8A661] text-[#0A1628]'
                    : 'bg-[#07101F] border-[#C8A661]/55 hover:border-[#C8A661] text-[#E5C989]'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {showQrCameraScanner ? 'Close Live QR Scanner' : 'Scan Machine QR (Camera)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPhotoScanner((prev) => !prev);
                  if (!showPhotoScanner) setShowQrCameraScanner(false);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-slate-200 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>{showPhotoScanner ? 'Close AI Photo Scanner' : 'Or Snap Data Plate Photo'}</span>
              </button>
            </div>
          </div>

          {!isOnline && (
            <div
              role="status"
              className="rounded-lg bg-amber-950/35 border border-amber-500/45 px-4 py-3 text-xs font-medium text-amber-200"
            >
              You are offline. Serial decoding, the bank appraiser, and your saved floor
              manifest keep working on this device — only the AI plate photo scan needs a
              connection. Dexter factory-lookup email will send when you are back online.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <label className="md:col-span-3 block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Manufacturer</span>
              <select
                value={serialBrand}
                onChange={(e) => setSerialBrand(e.target.value as SerialDecoderBrandId)}
                className="w-full min-h-[46px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#C8A661]"
              >
                {SERIAL_BRAND_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="md:col-span-6 block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">
                Serial Number or Rating-Plate Date Stamp
              </span>
              <input
                type="text"
                value={serialInput}
                onChange={(e) => setSerialInput(e.target.value)}
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                placeholder="e.g., 2110003250, W1.482910, C31410294, or MFG DATE: 04/2019"
                className="w-full min-h-[46px] rounded-lg bg-[#07101F] border border-slate-700 px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
              />
            </label>

            <label className="md:col-span-3 block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Model Hint (Optional)</span>
              <input
                type="text"
                value={serialModelHint}
                onChange={(e) => setSerialModelHint(e.target.value)}
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                placeholder="e.g., SC40, T-600, MHN33"
                className="w-full min-h-[46px] rounded-lg bg-[#07101F] border border-slate-700 px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
              />
            </label>
          </div>

          {/* 1-click sample format testers */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
            <span className="font-mono uppercase tracking-wider text-[11px] text-slate-500">
              Test real formats:
            </span>
            {SERIAL_SAMPLE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setSerialBrand(preset.brandId);
                  setSerialInput(preset.serial);
                  setSerialModelHint(preset.modelHint);
                }}
                className="min-h-[44px] px-2 inline-flex items-center font-mono text-[#E5C989] hover:text-white underline underline-offset-4 decoration-slate-700 hover:decoration-[#C8A661] transition-colors"
              >
                {preset.label}
              </button>
            ))}
            {serialInput && (
              <button
                type="button"
                onClick={() => {
                  setSerialInput('');
                  setSerialModelHint('');
                }}
                className="min-h-[44px] px-3 inline-flex items-center text-slate-500 hover:text-slate-200 ml-auto"
              >
                Clear
              </button>
            )}
          </div>

          {/* Live Deterministic Decode Output */}
          {serialDecode && (
            <div
              className={`rounded-xl border p-5 space-y-4 ${
                serialDecode.status === 'exact'
                  ? 'bg-emerald-950/20 border-emerald-500/40'
                  : serialDecode.status === 'decade_candidate'
                    ? 'bg-sky-950/20 border-sky-500/40'
                    : serialDecode.status === 'factory_lookup_required'
                      ? 'bg-amber-950/20 border-amber-500/45'
                      : 'bg-[#07101F] border-slate-700'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono uppercase tracking-wider">
                    <span
                      className={
                        serialDecode.status === 'exact'
                          ? 'text-emerald-300 font-bold'
                          : serialDecode.status === 'factory_lookup_required'
                            ? 'text-amber-300 font-bold'
                            : 'text-[#E5C989] font-bold'
                      }
                    >
                      {serialDecode.status === 'exact'
                        ? 'VERIFIED OEM BUILD DATE'
                        : serialDecode.status === 'decade_candidate'
                          ? '1-DIGIT YEAR CODE — CONFIRM DECADE'
                          : serialDecode.status === 'factory_lookup_required'
                            ? 'FACTORY BUILD LOG REQUIRED (ZERO GUESSING)'
                            : 'UNRECOGNIZED SERIAL PATTERN'}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-300">{serialDecode.brandMatched}</span>
                    {serialDecode.normalizedSerial && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="text-white">S/N {serialDecode.normalizedSerial}</span>
                      </>
                    )}
                  </div>

                  <div className="text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                    {resolvedDecodedAge ? (
                      <>
                        Manufactured {resolvedDecodedAge.label}{' '}
                        <span className="text-[#C8A661]">
                          ({resolvedDecodedAge.ageYears.toFixed(1)} yrs old)
                        </span>
                      </>
                    ) : (
                      serialDecode.manufactureLabel
                    )}
                  </div>
                </div>

                {resolvedDecodedAge && (
                  <button
                    type="button"
                    onClick={handleApplyDecodedSerialToBank}
                    className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Load Verified Age Into Bank Appraiser</span>
                  </button>
                )}

                {serialDecode.factoryLookupMailto && (
                  <a
                    href={serialDecode.factoryLookupMailto}
                    className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <Mail className="w-4 h-4" aria-hidden="true" />
                    <span>{serialDecode.factoryLookupLabel || 'Email Factory Parts Lookup'}</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>

              {/* Decade confirmation buttons when OEM uses a repeating 1-digit year code */}
              {serialDecode.status === 'decade_candidate' && serialDecode.candidateYears.length > 0 && (
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <span className="text-xs font-medium text-slate-300">
                    Select machine generation decade:
                  </span>
                  {serialDecode.candidateYears.map((yr) => {
                    const active = selectedCandidateYear === yr;
                    return (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setSelectedCandidateYear(yr)}
                        className={`min-h-[44px] px-3.5 py-1.5 rounded-lg font-mono text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-[#C8A661] text-[#07101F] border-[#C8A661]'
                            : 'bg-[#07101F] text-slate-200 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {yr} ({computeExactAgeFromYearMonthWeek(yr, serialDecode.manufactureMonth, serialDecode.manufactureWeek).toFixed(1)} yrs)
                      </button>
                    );
                  })}
                </div>
              )}

              <p className="text-sm text-slate-300 leading-relaxed">{serialDecode.decodingRule}</p>

              {serialDecode.fieldCheckTips.length > 0 && (
                <div className="rounded-lg bg-[#07101F]/80 border border-slate-800 p-3.5 space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    On-Site Physical Verification Checks
                  </div>
                  <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                    {serialDecode.fieldCheckTips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Collapsible Real-Time Mobile Camera QR Scanner */}
          {showQrCameraScanner && (
            <div className="pt-2">
              <LiveQrScannerPanel
                compact
                onNavigate={onNavigate}
                onScanned={handleQrCameraScanned}
              />
            </div>
          )}

          {/* Collapsible Gemini Vision Plate & Component Photo Scanner */}
          {showPhotoScanner && (
            <div className="pt-2">
              <PhotoDiagnosisPanel
                brands={diagnosticBrands}
                onNavigate={onNavigate}
                onApplyToScanner={handleApplyPhotoToScanner}
                onPrefillFixOrReplace={() => onNavigate('/equipment-diagnostics')}
                title="AI Serial-Plate, Display & Component Photo Scanner"
                subtitle="Snap a rating plate, LED fault display, or bearing/belt wear photo. Gemini Vision extracts model + serial text and automatically runs our deterministic OEM serial decoder to override age guesses."
                compact
              />
            </div>
          )}
        </section>

        {/* SECTION 02 — LIVE MACHINE BANK APPRAISER + SELLER AGE-CLAIM CHECK */}
        <section
          id="bank-appraiser-section"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          <div className="lg:col-span-7 rounded-xl bg-[#0A1628] border border-slate-800 p-5 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-xl font-bold text-white">02. Live Machine Bank Appraiser</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Appraise one bank at a time, then add it to your multi-brand Store Floor Manifest.
                </p>
              </div>
              {bankSerialVerified && (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-300">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Serial Verified{bankManufactureLabel ? ` · ${bankManufactureLabel}` : ''}</span>
                </span>
              )}
            </div>

            {bankAddedNotice && (
              <div
                role="status"
                className="rounded-lg bg-emerald-950/35 border border-emerald-500/40 px-4 py-2.5 text-xs font-medium text-emerald-200 flex items-center justify-between gap-3"
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{bankAddedNotice}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setBankAddedNotice(null)}
                  className="min-h-[44px] px-2 text-emerald-300/80 hover:text-white text-xs shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <label className="sm:col-span-8 block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Bank / Model Label</span>
                <input
                  type="text"
                  value={selectedModelLabel}
                  onChange={(e) => setSelectedModelLabel(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
                />
              </label>

              <label className="sm:col-span-4 block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Equipment Type</span>
                <select
                  value={bankMachineType}
                  onChange={(e) => setBankMachineType(e.target.value as FleetMachineCategory)}
                  className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
                >
                  <option value="washer">Commercial Washer</option>
                  <option value="stack">Stack Dryer (2-Pocket)</option>
                  <option value="dryer">Single-Pocket Dryer</option>
                  <option value="ancillary">Water Heater / Payment / Changer</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">OEM Brand Curve</span>
                <select
                  value={selectedBrand}
                  onChange={(e) => setSelectedBrand(e.target.value as EquipmentBrandId)}
                  className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
                >
                  {EQUIPMENT_BRAND_ORDER.map((id) => {
                    const p = EQUIPMENT_BRAND_PROFILES[id];
                    return (
                      <option key={id} value={id}>
                        {p.label} (5yr {Math.round(p.residualAt5 * 100)}% / 10yr{' '}
                        {Math.round(p.residualAt10 * 100)}%)
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Physical Condition</span>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as EquipmentConditionId)}
                  className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
                >
                  {(Object.keys(EQUIPMENT_CONDITION_META) as EquipmentConditionId[]).map((cid) => (
                    <option key={cid} value={cid}>
                      {EQUIPMENT_CONDITION_META[cid].label} (
                      {Math.round(EQUIPMENT_CONDITION_META[cid].multiplier * 100)}% FMV)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Est. New Unit Cost ($)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={500}
                  max={120000}
                  step={100}
                  value={unitReplacementCost}
                  onChange={(e) => setUnitReplacementCost(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#C8A661]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Machines in Bank</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={250}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#C8A661]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Seller Claimed Age (Opt.)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={30}
                  step={0.5}
                  value={bankSellerClaimedAge}
                  onChange={(e) => setBankSellerClaimedAge(e.target.value)}
                  placeholder="e.g., 4"
                  className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 font-mono tabular-nums text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-[#C8A661]"
                />
              </label>
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Verified / Installed Machine Age
                </span>
                <span className="font-mono tabular-nums text-[#E5C989] font-bold">
                  {bankAppraisal.safeAge.toFixed(1)} yrs · {bankAppraisal.profile.usefulLife}-yr OEM
                  useful life
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={0.1}
                  value={ageYears}
                  onChange={(e) => {
                    setAgeYears(Number(e.target.value));
                    setBankSerialVerified(false);
                  }}
                  aria-label="Installed machine age in years"
                  className="flex-1 min-h-[44px] accent-[#C8A661] cursor-pointer"
                />
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={30}
                  step={0.1}
                  value={ageYears}
                  onChange={(e) => {
                    setAgeYears(Math.max(0, Math.min(30, Number(e.target.value) || 0)));
                    setBankSerialVerified(false);
                  }}
                  aria-label="Installed machine age in years (numeric)"
                  className="w-20 min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-2 py-2 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#C8A661]"
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-500">
                <span>0 yrs (New)</span>
                <span>5 yrs</span>
                <span>10 yrs</span>
                <span>15 yrs</span>
                <span>30 yrs</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <p className="text-[11px] text-slate-400">
                Unit prices are estimated 2025/2026 commercial benchmarks, not binding distributor
                quotes.
              </p>
              <button
                type="button"
                onClick={handleAddBankToFloor}
                className="min-h-[46px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add Bank to Store Floor Manifest</span>
              </button>
            </div>
          </div>

          {/* Right: Single-Bank Live Appraisal Readout */}
          <div className="lg:col-span-5 rounded-xl bg-[#0A1628] border border-slate-800 p-5 sm:p-7 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
                  Depreciated Bank FMV ({bankAppraisal.safeQty} Units)
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[#C8A661] mt-1">
                  {formatUsd(bankAppraisal.fmvBank)}
                </div>
                <div className="text-xs text-slate-400 font-mono tabular-nums mt-1">
                  {formatUsd(bankAppraisal.fmvUnit)} / unit · {bankAppraisal.residualPct}% residual
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
                  Est. Replacement
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white mt-1">
                  {formatUsd(bankAppraisal.totalReplacement)}
                </div>
              </div>
            </div>

            {/* Instant single-bank Seller Age-Claim Discrepancy Callout */}
            {bankAppraisal.claimedBankFmv !== null && bankAppraisal.claimedOverstatement > 0 && (
              <div className="rounded-lg bg-red-950/35 border border-red-500/45 p-3.5 space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-red-200">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
                  <span>
                    Seller Age-Claim Gap (+{bankAppraisal.claimedAgeGap.toFixed(1)} yrs older)
                  </span>
                </div>
                <p className="text-xs text-slate-200 font-mono tabular-nums">
                  Claimed FMV {formatUsd(bankAppraisal.claimedBankFmv)} vs. Verified{' '}
                  {formatUsd(bankAppraisal.fmvBank)} ={' '}
                  <span className="text-red-300 font-bold">
                    {formatUsd(bankAppraisal.claimedOverstatement)} overstated
                  </span>
                  .
                </p>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div className="rounded-lg bg-[#07101F] border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Rem. Life</div>
                <div className="text-base font-bold font-mono tabular-nums text-white mt-0.5">
                  {bankAppraisal.remainingUsefulLife.toFixed(1)} yrs
                </div>
              </div>
              <div className="rounded-lg bg-[#07101F] border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">5-Yr Retool</div>
                <div
                  className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                    bankAppraisal.retool5YrReserve > 0 ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {formatUsd(bankAppraisal.retool5YrReserve)}
                </div>
              </div>
              <div className="rounded-lg bg-[#07101F] border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Est. Maint/Yr</div>
                <div className="text-base font-bold font-mono tabular-nums text-white mt-0.5">
                  {formatUsd(bankAppraisal.annualMaintBank)}
                </div>
              </div>
            </div>

            {/* Piecewise OEM Residual Curve Reference */}
            <div className="rounded-lg bg-[#07101F] border border-slate-800 p-4 space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                {bankAppraisal.profile.label} Piecewise Residual Benchmarks
              </div>
              <div className="grid grid-cols-4 gap-2 text-center font-mono tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-500">Yr 0</div>
                  <div className="text-xs font-bold text-white">100%</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Yr 5</div>
                  <div className="text-xs font-bold text-[#E5C989]">
                    {Math.round(bankAppraisal.profile.residualAt5 * 100)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Yr 10</div>
                  <div className="text-xs font-bold text-[#2BB5B2]">
                    {Math.round(bankAppraisal.profile.residualAt10 * 100)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">
                    Yr {bankAppraisal.profile.usefulLife}+
                  </div>
                  <div className="text-xs font-bold text-slate-400">12% floor</div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                No double-counting: on profitable stores, depreciated FMV sits inside SDE ×
                Multiple. On turnaround deals, FMV + leasehold buildout sets the asset floor.
              </p>
            </div>
          </div>
        </section>

        {/* SECTION 03 — MULTI-BANK STORE FLOOR MANIFEST, SELLER AUDIT & 5-YEAR CLIFF */}
        <section
          id="floor-manifest-section"
          className="rounded-xl bg-[#0A1628] border border-[#C8A661]/35 p-5 sm:p-7 space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661]">
                <Layers className="w-4 h-4" aria-hidden="true" />
                <span>Mixed-Brand Store Floor Walk · Saved Locally in Browser</span>
              </div>
              <h2 className="text-xl font-bold text-white">
                03. Store Floor Manifest, Seller Age-Claim Audit &amp; 5-Year Cliff
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleLoadSampleFloor}
                className="min-h-[44px] px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-[#E5C989] whitespace-nowrap shrink-0"
              >
                Load Sample 42-Machine Mixed Floor
              </button>
              {floorBanks.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearFloor}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 hover:border-red-500/50 text-xs font-medium text-slate-400 hover:text-red-300"
                >
                  Clear Floor
                </button>
              )}
            </div>
          </div>

          {manifestSaveError && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/35 border border-red-500/45 px-4 py-3 text-xs font-medium text-red-200"
            >
              This browser could not save your floor manifest (storage full or private
              browsing). Export the Schedule A CSV before leaving this page or the manifest
              will be lost on reload.
            </div>
          )}

          {undoSnapshot && (
            <div
              role="status"
              className="rounded-lg bg-slate-900 border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 flex items-center justify-between gap-3"
            >
              <span>{undoSnapshot.label}.</span>
              <span className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleUndoManifestChange}
                  className="min-h-[44px] px-3 rounded-lg bg-[#C8A661] text-[#07101F] font-extrabold"
                >
                  Undo
                </button>
                <button
                  type="button"
                  onClick={() => setUndoSnapshot(null)}
                  className="min-h-[44px] px-2 text-slate-400 hover:text-white"
                >
                  Dismiss
                </button>
              </span>
            </div>
          )}

          {copyError && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/35 border border-red-500/45 px-4 py-3 text-xs font-medium text-red-200"
            >
              {copyError}
            </div>
          )}

          {floorManifest.bankCount === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-[#07101F]/70 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-white">
                No machine banks on your floor manifest yet.
              </p>
              <p className="text-xs text-slate-400 max-w-xl mx-auto">
                Decode a serial plate above and click{' '}
                <strong className="text-slate-200">Add Bank to Store Floor Manifest</strong>, or
                load our 42-machine mixed-brand floor walk to see the cost-weighted fleet age,
                seller age-claim audit, and 5-year depreciation cliff in action.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleLoadSampleFloor}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold"
                >
                  Load Sample 42-Machine Mixed Floor
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Deal Reference + Buildout Floor + Seller Advertised Age Controls */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <label className="md:col-span-5 block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Store / Deal Reference (for Schedule A CSV &amp; BOV)
                  </span>
                  <input
                    type="text"
                    value={storeLabel}
                    onChange={(e) => setStoreLabel(e.target.value)}
                    placeholder="e.g., Main St Coin Laundry — Fort Smith, AR"
                    className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
                  />
                </label>

                <label className="md:col-span-4 block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Leasehold Infrastructure Buildout Floor ($)
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1_500_000}
                    step={5000}
                    value={infrastructureBuildout}
                    onChange={(e) =>
                      setInfrastructureBuildout(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#C8A661]"
                  />
                </label>

                <label className="md:col-span-3 block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Seller Claimed Fleet Age (yrs)
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={30}
                    step={0.5}
                    value={floorSellerClaimedAge}
                    onChange={(e) => setFloorSellerClaimedAge(e.target.value)}
                    placeholder="e.g., 5"
                    className="w-full min-h-[44px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 font-mono tabular-nums text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
                  />
                </label>
              </div>

              {/* Combined Floor KPI Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="rounded-lg bg-[#07101F] border border-slate-800 p-4">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Depreciated Fleet FMV
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-[#C8A661] mt-1">
                    {formatUsd(floorManifest.depreciatedEquipmentFmv)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    {floorManifest.blendedResidualPct}% of{' '}
                    {formatUsd(floorManifest.totalReplacementCost)} est.
                  </div>
                </div>

                <div className="rounded-lg bg-[#07101F] border border-slate-800 p-4">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Total Asset Floor
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-white mt-1">
                    {formatUsd(floorManifest.assetFloorValue)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    FMV + {formatUsd(floorManifest.infrastructureBuildoutValue)} buildout
                  </div>
                </div>

                <div className="rounded-lg bg-[#07101F] border border-slate-800 p-4">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Cost-Weighted Age
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-white mt-1">
                    {floorManifest.costWeightedAvgAgeYears.toFixed(1)} yrs
                  </div>
                  <div className="text-[11px] font-mono text-emerald-300 mt-0.5">
                    {floorManifest.serialVerifiedPct}% serial-verified ({floorManifest.totalMachines}{' '}
                    machines)
                  </div>
                </div>

                <div className="rounded-lg bg-[#07101F] border border-slate-800 p-4">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    5-Yr Retool Liability
                  </div>
                  <div
                    className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${
                      floorManifest.fiveYearRetoolCapexLiability > 0
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {formatUsd(floorManifest.fiveYearRetoolCapexLiability)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    Rem. life: {floorManifest.costWeightedRemainingLifeYears.toFixed(1)} yrs
                  </div>
                </div>

                <div className="col-span-2 lg:col-span-1 rounded-lg bg-[#07101F] border border-slate-800 p-4">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Est. Annual Maint
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-white mt-1">
                    {formatUsd(floorManifest.estimatedAnnualMaintenanceDollars)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    {floorManifest.totalWashers}W · {floorManifest.totalDryerPockets} dryer pockets
                  </div>
                </div>
              </div>

              {/* Seller Age-Claim Discrepancy ("Lie Detector") Alert */}
              {floorManifest.ageDiscrepancy && (
                <div
                  className={`rounded-xl border p-5 space-y-3 ${
                    floorManifest.ageDiscrepancy.severity === 'critical'
                      ? 'bg-red-950/30 border-red-500/50'
                      : floorManifest.ageDiscrepancy.severity === 'material'
                        ? 'bg-amber-950/30 border-amber-500/45'
                        : 'bg-emerald-950/20 border-emerald-500/35'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className={`w-5 h-5 shrink-0 mt-0.5 ${
                          floorManifest.ageDiscrepancy.severity === 'critical'
                            ? 'text-red-400'
                            : floorManifest.ageDiscrepancy.severity === 'material'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="text-sm font-extrabold text-white">
                          {floorManifest.ageDiscrepancy.headline}
                        </div>
                        <div className="text-xs text-slate-300 mt-1 font-mono tabular-nums">
                          Claimed {floorManifest.ageDiscrepancy.sellerClaimedAvgAgeYears.toFixed(1)}{' '}
                          yrs ({formatUsd(floorManifest.ageDiscrepancy.claimedFmvUsd)} implied FMV)
                          vs. Verified{' '}
                          {floorManifest.ageDiscrepancy.verifiedWeightedAvgAgeYears.toFixed(1)} yrs (
                          {formatUsd(floorManifest.ageDiscrepancy.verifiedFmvUsd)} FMV)
                          {floorManifest.ageDiscrepancy.addedRetoolCapexUsd > 0 &&
                            ` · +${formatUsd(floorManifest.ageDiscrepancy.addedRetoolCapexUsd)} added 5-yr retool`}
                        </div>
                      </div>
                    </div>

                    {floorManifest.ageDiscrepancy.recommendedPriceAdjustmentUsd > 0 && (
                      <div className="shrink-0 text-left lg:text-right">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                          Recommended LOI Price Credit
                        </div>
                        <div className="text-xl font-extrabold font-mono tabular-nums text-[#E5C989]">
                          −{formatUsd(floorManifest.ageDiscrepancy.recommendedPriceAdjustmentUsd)}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Multi-Bank Floor Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left border-collapse min-w-[760px]">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#07101F] text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-4">Bank / Brand</th>
                      <th className="py-3 px-3">Serial / Build Proof</th>
                      <th className="py-3 px-3 text-center">Qty</th>
                      <th className="py-3 px-3 text-right">Age / Cond.</th>
                      <th className="py-3 px-3 text-right">Est. Repl.</th>
                      <th className="py-3 px-3 text-right">Deprec. FMV</th>
                      <th className="py-3 px-3 text-right">5-Yr Retool</th>
                      <th className="py-3 px-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-sm">
                    {floorManifest.banks.map((b) => (
                      <tr key={b.entry.id} className="hover:bg-slate-800/30">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{b.entry.label}</div>
                          <div className="text-xs text-slate-400">
                            {b.brandProfile.label} · {b.entry.machineType}
                            {b.entry.capacityLabel ? ` · ${b.entry.capacityLabel}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs">
                          {b.entry.serialVerified ? (
                            <div className="text-emerald-300">
                              <div>{b.entry.manufactureLabel || 'Serial Verified'}</div>
                              {b.entry.serialNumber && (
                                <div className="text-[11px] text-slate-400">
                                  S/N {b.entry.serialNumber}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">Manual estimate</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleUpdateBankQty(b.entry.id, -1)}
                              aria-label={`Decrease quantity for ${b.entry.label}`}
                              className="w-11 h-11 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span className="w-7 text-center font-mono tabular-nums font-bold text-white">
                              {b.entry.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateBankQty(b.entry.id, 1)}
                              aria-label={`Increase quantity for ${b.entry.label}`}
                              className="w-11 h-11 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <div className="text-white">{b.entry.ageYears.toFixed(1)} yrs</div>
                          <div className="text-[11px] text-slate-400 capitalize">
                            {b.entry.condition}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                          {formatUsd(b.replacementCost)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <div className="font-bold text-[#C8A661]">
                            {formatUsd(b.depreciatedFmv)}
                          </div>
                          <div className="text-[11px] text-slate-400">{b.residualPct}%</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <span
                            className={
                              b.fiveYearRetoolCapexLiability > 0
                                ? 'text-amber-300 font-semibold'
                                : 'text-slate-500'
                            }
                          >
                            {formatUsd(b.fiveYearRetoolCapexLiability)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setQrModalMachines([
                                  {
                                    id: b.entry.id,
                                    label: b.entry.label,
                                    category:
                                      b.entry.machineType === 'washer'
                                        ? 'Washer'
                                        : b.entry.machineType === 'dryer' ||
                                            b.entry.machineType === 'stack'
                                          ? 'Dryer'
                                          : 'Other',
                                    capacity: b.entry.capacityLabel || '',
                                    locationName: storeLabel.trim() || undefined,
                                    serialNumber: b.entry.serialNumber,
                                  },
                                ])
                              }
                              aria-label={`Generate fault-code QR sticker for ${b.entry.label}`}
                              className="p-2 rounded text-slate-300 hover:text-[#C8A661] hover:bg-slate-800 transition-colors"
                              title="Generate fault-code QR sticker"
                            >
                              <QrCode className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveBank(b.entry.id)}
                              aria-label={`Remove ${b.entry.label}`}
                              className="min-w-[44px] min-h-[44px] p-2 rounded text-slate-500 hover:text-red-400 hover:bg-red-950/30 transition-colors inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* 5-Year Depreciation Cliff Forecast */}
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingDown className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-white">
                      5-Year Fleet Depreciation Cliff &amp; Retool Reserve Forecast
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    Projected FMV decay if zero machines are retooled
                  </span>
                </div>

                <div className="space-y-2.5">
                  {floorManifest.fiveYearForecast.map((pt) => (
                    <div
                      key={pt.yearOffset}
                      className="grid grid-cols-12 items-center gap-3 text-xs font-mono tabular-nums"
                    >
                      <div className="col-span-2 sm:col-span-1 text-slate-300 font-semibold">
                        {pt.label}
                      </div>
                      <div className="col-span-5 sm:col-span-6 h-3 rounded bg-slate-800/90 overflow-hidden">
                        <svg
                          viewBox="0 0 100 12"
                          preserveAspectRatio="none"
                          className="w-full h-full block"
                          role="img"
                          aria-label={`${pt.label} residual value ${pt.residualPctOfReplacement}%`}
                        >
                          <rect
                            x="0"
                            y="0"
                            width={Math.max(4, Math.min(100, pt.residualPctOfReplacement))}
                            height="12"
                            rx="2"
                            className={
                              pt.residualPctOfReplacement <= 25
                                ? 'fill-red-500/80'
                                : pt.residualPctOfReplacement <= 45
                                  ? 'fill-amber-400/85'
                                  : 'fill-[#C8A661]'
                            }
                          />
                        </svg>
                      </div>
                      <div className="col-span-3 sm:col-span-2 text-right font-bold text-white">
                        {formatUsd(pt.depreciatedFmvUsd)}
                      </div>
                      <div className="col-span-2 sm:col-span-1 text-right text-slate-400">
                        {pt.residualPctOfReplacement}%
                      </div>
                      <div className="hidden sm:block sm:col-span-2 text-right text-amber-300/90">
                        Retool: {formatUsd(pt.cumulativeRetoolCapexUsd)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Bar: Push to BOV + Export CSV + Copy LOI Clause */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handlePushFleetToValuationCalculator}
                  className="min-h-[46px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Calculator className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {bovPushedNotice
                      ? 'Opening Valuation Calculator...'
                      : 'Push Verified Fleet to Valuation Calculator'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={handleExportManifestCsv}
                  className="min-h-[46px] px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-[#C8A661] text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>Export Schedule A CSV</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyLoiClause}
                  className="min-h-[46px] px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-[#2BB5B2] text-slate-100 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  {copiedClause ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      <span className="text-emerald-300">Copied LOI Schedule A Clause</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Copy LOI Schedule A Clause</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setQrModalMachines(
                      floorManifest.banks.map((b) => ({
                        id: b.entry.id,
                        label: b.entry.label,
                        category:
                          b.entry.machineType === 'washer'
                            ? 'Washer'
                            : b.entry.machineType === 'dryer' || b.entry.machineType === 'stack'
                              ? 'Dryer'
                              : 'Other',
                        capacity: b.entry.capacityLabel || '',
                        locationName: storeLabel.trim() || undefined,
                        serialNumber: b.entry.serialNumber,
                      }))
                    )
                  }
                  className="min-h-[46px] px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-[#C8A661] text-slate-100 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <QrCode className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>Print Floor QR Labels</span>
                </button>
              </div>
            </div>
          )}

          {/* Formal Retool Quote & Estimated Pricing Disclosure */}
          <div className="rounded-lg bg-[#07101F] border border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 text-xs text-slate-300 leading-relaxed max-w-3xl">
              <div className="font-semibold text-white">
                Need Firm Distributor Retool Pricing? (Estimated Pricing Notice)
              </div>
              <p className="text-slate-400">
                All machine replacement costs above are estimated 2025/2026 commercial benchmarks,
                not guaranteed distributor quotes. For{' '}
                <strong className="text-slate-200">Dexter Laundry</strong> and{' '}
                <strong className="text-slate-200">Continental Girbau</strong> packages, request a
                formal quote via AAdvantage Laundry Systems. For{' '}
                <strong className="text-slate-200">
                  Speed Queen, Huebsch, UniMac, Electrolux, Wascomat, Maytag, or LG
                </strong>
                , email Nick directly for regional distributor routing and retool underwriting.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={AADVANTAGE_DISTRIBUTOR_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Dexter / Continental Quote</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <a
                href={`mailto:nick@washbizhub.com?subject=${encodeURIComponent(
                  `Retool / Equipment Quote Request — ${storeLabel.trim() || 'Subject Laundromat'}`
                )}`}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] text-[#E5C989] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Email Nick (Other Brands)</span>
              </a>
            </div>
          </div>
        </section>

        {/* SECTION 04 — INDEXED COMMERCIAL MODEL CATALOG */}
        <section className="rounded-xl bg-[#0A1628] border border-slate-800 p-5 sm:p-7 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white">
                04. Commercial Washer &amp; Dryer Pricing Reference
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Estimated 2025/2026 commercial benchmarks across {COMMERCIAL_MACHINE_CATALOG.length}{' '}
                indexed models. Load into the appraiser or add straight to your floor manifest.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search model, brand, lb..."
                  className="min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg bg-[#07101F] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
                />
              </div>

              <div className="inline-flex rounded-lg bg-[#07101F] border border-slate-700 p-0.5 text-xs">
                {(['all', 'washer', 'dryer'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMachineTypeFilter(tab)}
                    className={`px-3 py-1.5 rounded-md font-semibold capitalize transition-colors ${
                      machineTypeFilter === tab
                        ? 'bg-[#C8A661] text-[#07101F]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab === 'all' ? 'All' : `${tab}s`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredModels.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No indexed commercial models matched &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left border-collapse min-w-[740px]">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#07101F] text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4 font-medium">Model / Footprint</th>
                    <th className="py-3 px-4 font-medium">Capacity</th>
                    <th className="py-3 px-4 font-medium text-right">Extract / Spec</th>
                    <th className="py-3 px-4 font-medium text-right">Est. New</th>
                    <th className="py-3 px-4 font-medium text-right">Est. Refurb</th>
                    <th className="py-3 px-4 font-medium text-right">Est. Used</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {filteredModels.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{item.name}</div>
                        <div className="text-xs text-slate-400">
                          {item.brand} · {item.width}&quot;W × {item.depth}&quot;D
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-200">
                        {item.capacity}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-300">
                        {item.gForce ? `${item.gForce}G` : item.type === 'washer' ? '100–200G' : 'Airflow'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-white font-semibold">
                        {formatUsd(item.pricing.new)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-300">
                        {formatUsd(item.pricing.refurb)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-400">
                        {formatUsd(item.pricing.used)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadModelIntoScanner(item)}
                            className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-[#C8A661] hover:text-[#07101F] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
                          >
                            Load Bank
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAddModelToFloor(item)}
                            className="px-2.5 py-1.5 rounded-md border border-slate-700 hover:border-[#C8A661] text-xs font-medium text-[#E5C989] transition-colors whitespace-nowrap"
                          >
                            + Floor
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* SECTION 05 — OEM FAULT CODES + BRAND COMPARISON */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl bg-[#0A1628] border border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-white">
                05. Common {bankAppraisal.profile.label} Field Fault Codes
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/error-codes')}
                className="text-xs font-semibold text-[#2BB5B2] hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>All {PUBLIC_ERROR_CODES.length} Fault Codes</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-slate-800">
              {matchedErrorCodes.map((err) => (
                <div
                  key={err.slug}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      <span className="font-mono text-[#E5C989]">{err.code}</span> — {err.title}
                    </div>
                    <div className="text-xs text-slate-400">
                      {err.manufacturer} · {err.machineType} · ~{err.estimatedRepairTime} min repair
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/error-codes/${err.slug}`)}
                    className="px-3 py-1.5 rounded-md border border-slate-700 hover:border-[#2BB5B2] text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>View Fix</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl bg-[#0A1628] border border-slate-800 p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <div className="text-xs text-slate-400">Head-to-Head Retool Benchmark</div>
              <h2 className="text-lg font-bold text-white">
                Speed Queen vs. Maytag Commercial (2026 Operator &amp; Utility Guide)
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Compare 5- and 10-year resale curves, annual bearing &amp; valve maintenance ratios,
                and municipal water/sewer cost per wash turn before ordering a new fleet.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/equipment/compare/speed-queen-vs-maytag-commercial')}
                className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <span>Compare Speed Queen vs. Maytag</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/laundromat-buildout-calculator')}
                className="px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                Mechanical &amp; Slab Sizing
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 06 — FAQS */}
        <section aria-labelledby="scanner-faq-heading" className="space-y-4">
          <h2 id="scanner-faq-heading" className="text-xl font-bold text-white">
            06. Equipment Valuation, Serial Audit &amp; Depreciation FAQs
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {MACHINE_SCANNER_FAQS.map((faq) => (
              <div
                key={faq.question}
                className="rounded-xl bg-[#0A1628] border border-slate-800 p-5 space-y-2"
              >
                <h3 className="text-sm font-bold text-white leading-snug">{faq.question}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />

      {qrModalMachines && qrModalMachines.length > 0 && (
        <MachineQrCodeModal
          machines={qrModalMachines}
          onClose={() => setQrModalMachines(null)}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}
