import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Package,
  ScanLine,
  Settings,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  AADVANTAGE_DISTRIBUTOR_URL,
  getPartOrderLinks,
  resolveOemPartsResource,
} from '../../config/oem-parts-links';
import type { EquipmentBrandId, EquipmentConditionId } from '../../engines/equipmentValuation';
import type { FixOrReplaceMachineType } from '../../engines/fixOrReplace';
import type { SerialDecodeResult } from '../../../shared/utils/oemSerialDecoder';
import { auth, signInWithGoogle } from '../../lib/firebase';
import { useCredits } from '../../context/CreditsContext';
import SafetyLockoutAlert, { type SafetyHazardType } from './SafetyLockoutAlert';
import DiagnosticTechWorkflowsPanel from './DiagnosticTechWorkflowsPanel';

export interface ClientPhotoDiagnosisResult {
  extractedText: string;
  detectedBrand: string | null;
  detectedBrandId: EquipmentBrandId | null;
  detectedModel: string | null;
  detectedSerialNumber?: string | null;
  manufactureDateStamp?: string | null;
  serialDecode?: SerialDecodeResult | null;
  estimatedAgeYears: number | null;
  machineType: 'washer' | 'dryer' | 'payment' | 'stack' | 'unknown';
  errorCodes: Array<{
    code: string;
    description: string;
    confidence: number;
    matchedSlug: string | null;
  }>;
  visibleParts: Array<{
    name: string;
    condition: 'good' | 'worn' | 'damaged' | 'unknown';
    notes: string;
  }>;
  wearPatterns: Array<{
    area: string;
    severity: 'minor' | 'moderate' | 'severe';
    description: string;
  }>;
  damageAssessment: Array<{
    type: string;
    location: string;
    severity: 'minor' | 'moderate' | 'severe';
    repairRecommendation: string;
  }>;
  overallCondition: 'excellent' | 'good' | 'fair' | 'poor' | 'critical';
  estimatedUrgency: 'immediate' | 'soon' | 'routine' | 'monitor';
  estimatedRepairCostLowUsd: number | null;
  estimatedRepairCostHighUsd: number | null;
  safetyHazards: SafetyHazardType[];
  recommendations: string[];
  confidence: number;
  matchedCatalogCodes: Array<{
    slug: string;
    manufacturer: string;
    code: string;
    title: string;
    machineType: string;
  }>;
  matchedEquipment: {
    id: string;
    name: string;
    brand: string;
    brandId: EquipmentBrandId;
    model: string;
    type: 'washer' | 'dryer' | 'stack';
    capacity: string;
    replacementCostUsd: number;
  } | null;
  analyzedAt: string;
  modelUsed: string;
}

export interface ScannerAutoFillPayload {
  brandId: EquipmentBrandId;
  modelLabel: string;
  replacementCostUsd?: number;
  ageYears?: number;
  condition?: EquipmentConditionId;
  serialNumber?: string;
  manufactureLabel?: string;
  serialVerified?: boolean;
  machineType?: 'washer' | 'dryer' | 'stack' | 'ancillary';
  capacityLabel?: string;
}

export interface FixOrReplacePrefillPayload {
  brand?: EquipmentBrandId;
  machineType?: FixOrReplaceMachineType;
  machineAgeYears?: number;
  healthScore?: number;
  repairCostUsd?: number;
  replacementCostUsd?: number;
}

interface PhotoDiagnosisPanelProps {
  brands: readonly string[];
  onNavigate: (path: string) => void;
  onApplyToScanner?: (payload: ScannerAutoFillPayload) => void;
  onPrefillFixOrReplace?: (payload: FixOrReplacePrefillPayload) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

const VALID_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_DIMENSION_PX = 1600;

/**
 * Compresses large phone camera photos client-side into a crisp <=1600px JPEG
 * so field uploads over 4G/LTE stay under ~500KB while keeping LED displays
 * and serial/data plates sharp for Gemini Vision OCR.
 */
async function compressImageForVision(
  file: File
): Promise<{ dataUrl: string; base64: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  // Load into an HTMLImageElement to downscale massive 12MP+ camera shots cleanly
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
    image.src = rawDataUrl;
  });

  const largestSide = Math.max(img.width, img.height);
  if (largestSide <= MAX_DIMENSION_PX && file.size <= 1_200_000) {
    const base64 = rawDataUrl.split(',')[1] || '';
    const safeMime =
      file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
    return { dataUrl: rawDataUrl, base64, mimeType: safeMime };
  }

  const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(1, largestSide));
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const base64 = rawDataUrl.split(',')[1] || '';
    return { dataUrl: rawDataUrl, base64, mimeType: 'image/jpeg' };
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.84);
  const base64 = compressedDataUrl.split(',')[1] || '';
  return { dataUrl: compressedDataUrl, base64, mimeType: 'image/jpeg' };
}

function overallConditionStyle(condition: ClientPhotoDiagnosisResult['overallCondition']): string {
  if (condition === 'excellent' || condition === 'good') {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
  }
  if (condition === 'fair') {
    return 'bg-[#C8A661]/20 text-[#E5C989] border-[#C8A661]/45';
  }
  return 'bg-red-500/15 text-red-300 border-red-500/40';
}

function urgencyStyle(urgency: ClientPhotoDiagnosisResult['estimatedUrgency']): string {
  if (urgency === 'immediate') return 'bg-red-500/20 text-red-200 border-red-500/50';
  if (urgency === 'soon') return 'bg-amber-500/20 text-amber-200 border-amber-500/45';
  if (urgency === 'routine') return 'bg-sky-500/15 text-sky-200 border-sky-500/40';
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

function partConditionStyle(condition: 'good' | 'worn' | 'damaged' | 'unknown'): string {
  if (condition === 'good') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  if (condition === 'worn') return 'bg-[#C8A661]/20 text-[#E5C989] border-[#C8A661]/40';
  if (condition === 'damaged') return 'bg-red-500/20 text-red-300 border-red-500/45';
  return 'bg-slate-800 text-slate-400 border-slate-700';
}

function mapOverallToCondition(
  overall: ClientPhotoDiagnosisResult['overallCondition']
): EquipmentConditionId {
  if (overall === 'excellent') return 'excellent';
  if (overall === 'good') return 'good';
  if (overall === 'fair') return 'fair';
  return 'poor';
}

function mapOverallToHealthScore(
  overall: ClientPhotoDiagnosisResult['overallCondition']
): number {
  if (overall === 'excellent') return 90;
  if (overall === 'good') return 75;
  if (overall === 'fair') return 55;
  if (overall === 'poor') return 35;
  return 20;
}

export default function PhotoDiagnosisPanel({
  brands,
  onNavigate,
  onApplyToScanner,
  onPrefillFixOrReplace,
  title = 'AI Vision Photo Diagnosis & Serial Plate Reader',
  subtitle = 'Snap a photo of a flashing fault code, serial/model data plate, leaking valve, bearing rust track, or scorched board for structured field triage.',
  compact = false,
}: PhotoDiagnosisPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [manufacturer, setManufacturer] = useState<string>('');
  const [machineType, setMachineType] = useState<'unknown' | 'washer' | 'dryer' | 'stack' | 'payment'>('unknown');
  const [operatorNotes, setOperatorNotes] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [preparedPayload, setPreparedPayload] = useState<{
    base64: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  } | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ClientPhotoDiagnosisResult | null>(null);
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage(null);
    setResult(null);
    setAppliedBanner(null);

    if (!VALID_MIME_TYPES.has(file.type)) {
      setErrorMessage('Unsupported file format. Please upload a JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMessage('Image exceeds 10MB limit. Please choose a smaller photo.');
      return;
    }

    try {
      setStatusMessage('Preparing image for inspection...');
      const compressed = await compressImageForVision(file);
      setPreviewUrl(compressed.dataUrl);
      setPreparedPayload({ base64: compressed.base64, mimeType: compressed.mimeType });
      setStatusMessage(null);
    } catch (err) {
      setStatusMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to prepare photo.');
    }
  }

  function clearPhoto() {
    setPreviewUrl(null);
    setPreparedPayload(null);
    setResult(null);
    setErrorMessage(null);
    setStatusMessage(null);
    setAppliedBanner(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  const { isSignedIn, unlimited } = useCredits();
  const [signingIn, setSigningIn] = useState(false);
  const [requiresAuthPrompt, setRequiresAuthPrompt] = useState(false);
  const [quotaInfo, setQuotaInfo] = useState<{
    usedToday: number;
    dailyLimit: number | null;
    remainingToday: number | null;
    unlimited: boolean;
  } | null>(null);

  async function handleSignInForAi() {
    setSigningIn(true);
    setErrorMessage(null);
    try {
      await signInWithGoogle();
      setRequiresAuthPrompt(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function runPhotoDiagnosis() {
    if (!preparedPayload || isAnalyzing) return;

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setRequiresAuthPrompt(true);
      setErrorMessage(
        'Sign in with Google (free) to run live AI Photo Diagnostics. Each signed-in account includes daily inspections.'
      );
      return;
    }

    setIsAnalyzing(true);
    setErrorMessage(null);
    setRequiresAuthPrompt(false);
    setAppliedBanner(null);
    setStatusMessage('Inspecting display codes, serial plate, wear patterns, and visible parts...');

    try {
      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/diagnostics/photo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          imageData: preparedPayload.base64,
          mimeType: preparedPayload.mimeType,
          manufacturer: manufacturer || undefined,
          machineType: machineType !== 'unknown' ? machineType : undefined,
          operatorNotes: operatorNotes.trim() || undefined,
        }),
      });

      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        requiresAuth?: boolean;
        diagnosis?: ClientPhotoDiagnosisResult;
        quota?: {
          usedToday: number;
          dailyLimit: number | null;
          remainingToday: number | null;
          unlimited: boolean;
        } | null;
        error?: string;
      } | null;

      if (resp.status === 401 || data?.requiresAuth) {
        setRequiresAuthPrompt(true);
        throw new Error(
          data?.error || 'Sign in with Google (free) to run live AI Photo Diagnostics.'
        );
      }

      if (!resp.ok || !data?.ok || !data.diagnosis) {
        throw new Error(
          data?.error || `Photo analysis request failed (HTTP ${resp.status}). Please try again.`
        );
      }

      if (data.quota) setQuotaInfo(data.quota);
      setResult(data.diagnosis);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not complete photo diagnosis. Please retry.'
      );
    } finally {
      setIsAnalyzing(false);
      setStatusMessage(null);
    }
  }

  function handleApplyScanner() {
    if (!result || !onApplyToScanner) return;
    const brandId: EquipmentBrandId =
      result.matchedEquipment?.brandId ?? result.detectedBrandId ?? 'other';
    const label = result.matchedEquipment
      ? `${result.matchedEquipment.name} (${result.matchedEquipment.capacity})`
      : [result.detectedBrand, result.detectedModel].filter(Boolean).join(' ') || 'Scanned Unit';

    const serialDecode = result.serialDecode ?? null;
    const decodedExact = serialDecode?.status === 'exact';
    const mappedCategory: 'washer' | 'dryer' | 'stack' | 'ancillary' =
      result.matchedEquipment?.type ??
      (result.machineType === 'washer' || result.machineType === 'dryer' || result.machineType === 'stack'
        ? result.machineType
        : 'washer');

    onApplyToScanner({
      brandId,
      modelLabel: label,
      replacementCostUsd: result.matchedEquipment?.replacementCostUsd,
      ageYears:
        decodedExact && serialDecode && serialDecode.ageYearsExact !== null
          ? serialDecode.ageYearsExact
          : result.estimatedAgeYears ?? undefined,
      condition: mapOverallToCondition(result.overallCondition),
      serialNumber: result.detectedSerialNumber ?? undefined,
      manufactureLabel: serialDecode?.manufactureLabel || undefined,
      serialVerified: decodedExact,
      machineType: mappedCategory,
      capacityLabel: result.matchedEquipment?.capacity,
    });
    setAppliedBanner(
      decodedExact && result.serialDecode?.manufactureLabel
        ? `Loaded ${label} (Serial-Verified ${result.serialDecode.manufactureLabel}) into the Machine Bank Appraiser.`
        : `Loaded ${label} into the Live Machine Bank Appraiser.`
    );
  }

  function handleSendToFixOrReplace() {
    if (!result || !onPrefillFixOrReplace) return;
    const midpointRepair =
      result.estimatedRepairCostLowUsd !== null && result.estimatedRepairCostHighUsd !== null
        ? Math.round((result.estimatedRepairCostLowUsd + result.estimatedRepairCostHighUsd) / 2)
        : result.estimatedRepairCostLowUsd ?? undefined;
    const mappedType: FixOrReplaceMachineType | undefined =
      result.matchedEquipment?.type ??
      (result.machineType === 'washer' || result.machineType === 'dryer' || result.machineType === 'stack'
        ? result.machineType
        : undefined);

    onPrefillFixOrReplace({
      brand: result.matchedEquipment?.brandId ?? result.detectedBrandId ?? undefined,
      machineType: mappedType,
      machineAgeYears: result.estimatedAgeYears ?? undefined,
      healthScore: mapOverallToHealthScore(result.overallCondition),
      repairCostUsd: midpointRepair,
      replacementCostUsd: result.matchedEquipment?.replacementCostUsd,
    });
  }

  return (
    <div className="space-y-6">
      <section className={`rounded-2xl bg-[#0A1628] border border-[#C8A661]/35 ${compact ? 'p-5' : 'p-6 sm:p-8'} space-y-5`}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#C8A661]/15 border border-[#C8A661]/40 flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5 text-[#C8A661]" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-white">{title}</h2>
                <span className="px-2 py-0.5 rounded bg-[#C8A661]/20 border border-[#C8A661]/45 text-[11px] font-mono font-bold text-[#E5C989] uppercase">
                  Gemini Vision
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                {subtitle}
              </p>
            </div>
          </div>
        </div>

        {/* Context Hints */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Manufacturer Hint (Optional)</span>
            <select
              value={manufacturer}
              onChange={(e) => setManufacturer(e.target.value)}
              className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
            >
              <option value="">Auto-Detect Brand</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Machine Type</span>
            <select
              value={machineType}
              onChange={(e) =>
                setMachineType(
                  e.target.value as 'unknown' | 'washer' | 'dryer' | 'stack' | 'payment'
                )
              }
              className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
            >
              <option value="unknown">Auto-Detect</option>
              <option value="washer">Commercial Washer</option>
              <option value="dryer">Commercial Dryer</option>
              <option value="stack">Stack / Combo Unit</option>
              <option value="payment">Payment / Card Reader</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Field Note (Optional)</span>
            <input
              type="text"
              value={operatorNotes}
              onChange={(e) => setOperatorNotes(e.target.value)}
              placeholder="e.g., loud rumble during extract, no heat..."
              maxLength={400}
              className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
            />
          </label>
        </div>

        {/* Capture / Preview Area */}
        {!previewUrl ? (
          <div className="rounded-xl border-2 border-dashed border-[#C8A661]/40 bg-[#07101F]/70 p-6 sm:p-8 text-center space-y-4">
            <Camera className="w-12 h-12 mx-auto text-[#C8A661]/70" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="text-sm sm:text-base font-bold text-white">
                Capture LED Display, Data Plate, or Damaged Component
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Large mobile photos are automatically optimized for fast LTE upload while keeping error codes and serial numbers legible.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <label
                htmlFor="wbh-photo-diagnosis-input"
                className="cursor-pointer inline-flex items-center gap-2 min-h-[48px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-sm font-extrabold transition-colors"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Take Photo or Upload</span>
              </label>
              <input
                ref={fileInputRef}
                id="wbh-photo-diagnosis-input"
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp"
                capture="environment"
                onChange={handleFileSelect}
                className="sr-only"
              />
            </div>
            <p className="text-[11px] font-mono text-slate-500">
              Supports JPG, PNG, WebP · Up to 10MB
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative rounded-xl bg-[#07101F] border border-slate-800 p-3 flex items-center justify-center">
              <img
                src={previewUrl}
                alt="Equipment photo queued for AI diagnosis"
                className="max-h-72 rounded-lg object-contain"
              />
              <button
                type="button"
                onClick={clearPhoto}
                aria-label="Remove selected photo"
                className="absolute top-3 right-3 w-9 h-9 rounded-lg bg-red-600/90 hover:bg-red-500 text-white flex items-center justify-center shadow-lg"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {statusMessage && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2.5 text-xs font-mono text-[#E5C989] bg-[#C8A661]/10 border border-[#C8A661]/30 rounded-lg px-3.5 py-2.5"
              >
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
            )}

            {!isSignedIn && (
              <div className="rounded-lg bg-[#07101F] border border-[#C8A661]/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <span className="text-slate-300">
                  Free Google sign-in is required before running AI Photo Diagnostics (protects live AI quota).
                </span>
                <button
                  type="button"
                  onClick={handleSignInForAi}
                  disabled={signingIn}
                  className="shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#07101F] font-extrabold text-xs"
                >
                  {signingIn ? 'Signing in...' : 'Sign In with Google (Free)'}
                </button>
              </div>
            )}

            {isSignedIn && (quotaInfo || unlimited) && (
              <div className="text-[11px] font-mono text-slate-400">
                {quotaInfo?.unlimited || unlimited
                  ? 'AI Diagnostics Tier: Unlimited (Pro / Admin)'
                  : quotaInfo?.dailyLimit != null
                    ? `Daily AI Diagnostics: ${quotaInfo.usedToday}/${quotaInfo.dailyLimit} used (${quotaInfo.remainingToday ?? 0} left today)`
                    : null}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              {requiresAuthPrompt && !isSignedIn ? (
                <button
                  type="button"
                  onClick={handleSignInForAi}
                  disabled={signingIn}
                  className="flex-1 min-h-[48px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#07101F] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{signingIn ? 'Signing In...' : 'Sign In with Google to Analyze Photo'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={runPhotoDiagnosis}
                  disabled={isAnalyzing}
                  className="flex-1 min-h-[48px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#07101F] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Running AI Vision Inspection...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4" aria-hidden="true" />
                      <span>Analyze Equipment Photo</span>
                    </>
                  )}
                </button>
              )}

              <label
                htmlFor="wbh-photo-diagnosis-replace"
                className="cursor-pointer min-h-[48px] px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ImageIcon className="w-4 h-4" aria-hidden="true" />
                <span>Change Photo</span>
                <input
                  id="wbh-photo-diagnosis-replace"
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/webp"
                  capture="environment"
                  onChange={handleFileSelect}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl bg-red-950/40 border border-red-500/45 p-4 flex items-start gap-2.5 text-sm text-red-200"
          >
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </section>

      {/* Structured Vision Result */}
      {result && (
        <section className="rounded-2xl bg-[#0F172A] border border-[#C8A661]/35 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-300 text-sm font-bold">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>Equipment Inspection Complete</span>
              </div>
              <p className="text-xs font-mono text-slate-400">
                Confidence: {Math.round(result.confidence * 100)}% · Inspected{' '}
                {new Date(result.analyzedAt).toLocaleTimeString()}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded border text-xs font-mono font-bold uppercase ${overallConditionStyle(
                  result.overallCondition
                )}`}
              >
                Condition: {result.overallCondition}
              </span>
              <span
                className={`px-2.5 py-1 rounded border text-xs font-mono font-bold uppercase ${urgencyStyle(
                  result.estimatedUrgency
                )}`}
              >
                Urgency: {result.estimatedUrgency}
              </span>
            </div>
          </div>

          {/* Detected Equipment Banner + 1-Click Cross-Tool Handoffs */}
          {(result.detectedBrand || result.detectedModel || result.matchedEquipment) && (
            <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  Detected Equipment &amp; Repair Scope
                </div>
                <div className="text-base font-extrabold text-white flex flex-wrap items-center gap-2">
                  <span>
                    {result.detectedBrand || result.matchedEquipment?.brand || 'Commercial Unit'}
                    {result.detectedModel ? ` — ${result.detectedModel}` : ''}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-xs font-mono text-slate-300 capitalize">
                    {result.machineType}
                  </span>
                  {result.estimatedAgeYears !== null && (
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-xs font-mono text-[#E5C989]">
                      ~{result.estimatedAgeYears} yrs old
                    </span>
                  )}
                </div>
                {result.estimatedRepairCostLowUsd !== null &&
                  result.estimatedRepairCostHighUsd !== null && (
                    <div className="text-xs font-mono text-slate-300">
                      Est. U.S. Field Repair Range:{' '}
                      <span className="text-[#C8A661] font-bold">
                        ${result.estimatedRepairCostLowUsd.toLocaleString('en-US')}–$
                        {result.estimatedRepairCostHighUsd.toLocaleString('en-US')}
                      </span>
                      {result.matchedEquipment && (
                        <>
                          {' '}
                          · New MSRP Benchmark:{' '}
                          <span className="text-white font-bold">
                            ${result.matchedEquipment.replacementCostUsd.toLocaleString('en-US')}
                          </span>
                        </>
                      )}
                    </div>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {onApplyToScanner && (
                  <button
                    type="button"
                    onClick={handleApplyScanner}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Load Into Scanner</span>
                  </button>
                )}
                {onPrefillFixOrReplace && (
                  <button
                    type="button"
                    onClick={handleSendToFixOrReplace}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#2BB5B2]/15 hover:bg-[#2BB5B2]/25 border border-[#2BB5B2]/45 text-[#2BB5B2] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Run Fix vs. Replace</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {result.serialDecode && (
            <div
              className={`rounded-xl border p-4 space-y-2.5 ${
                result.serialDecode.status === 'exact'
                  ? 'bg-emerald-950/25 border-emerald-500/40'
                  : result.serialDecode.status === 'factory_lookup_required'
                    ? 'bg-amber-950/25 border-amber-500/40'
                    : 'bg-[#0A1628] border-slate-700'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono uppercase tracking-wider font-bold text-[#E5C989]">
                  {result.serialDecode.status === 'exact'
                    ? 'OEM Serial / Plate Verified Build Date'
                    : result.serialDecode.status === 'factory_lookup_required'
                      ? 'Factory Lookup Required (Zero-BS Verification)'
                      : 'Serial Plate Read'}
                </div>
                {result.detectedSerialNumber && (
                  <span className="font-mono text-xs text-white bg-slate-900/80 border border-slate-700 px-2.5 py-0.5 rounded">
                    S/N: {result.detectedSerialNumber}
                  </span>
                )}
              </div>
              <div className="text-sm font-bold text-white">
                {result.serialDecode.manufactureLabel
                  ? `${result.serialDecode.manufactureLabel}${
                      result.serialDecode.ageYearsExact !== null
                        ? ` (${result.serialDecode.ageYearsExact.toFixed(1)} yrs old)`
                        : ''
                    }`
                  : result.serialDecode.brandMatched}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {result.serialDecode.decodingRule}
              </p>
              {result.serialDecode.factoryLookupMailto && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={result.serialDecode.factoryLookupMailto}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold"
                  >
                    <span>{result.serialDecode.factoryLookupLabel || 'Email Factory Parts Lookup'}</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
              {result.serialDecode.fieldCheckTips.length > 0 && (
                <ul className="space-y-1 pt-1 text-[11px] text-slate-300 list-disc pl-4">
                  {result.serialDecode.fieldCheckTips.map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {appliedBanner && (
            <div
              role="status"
              className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs font-semibold text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{appliedBanner}</span>
            </div>
          )}

          {/* Safety Lockout Warning */}
          <SafetyLockoutAlert
            hazards={result.safetyHazards}
            machineType={result.machineType}
            compact
          />

          {/* Detected Error Codes */}
          {result.errorCodes.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400" aria-hidden="true" />
                <span>Detected Fault Codes</span>
              </h3>
              <div className="space-y-2">
                {result.errorCodes.map((ec, idx) => (
                  <div
                    key={`${ec.code}-${idx}`}
                    className="rounded-xl bg-red-950/25 border border-red-500/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <span className="px-2.5 py-1 rounded bg-red-500/20 text-red-200 font-mono font-extrabold text-sm shrink-0">
                        {ec.code}
                      </span>
                      <div className="space-y-0.5">
                        <p className="text-sm text-slate-100">{ec.description}</p>
                        <p className="text-[11px] font-mono text-slate-400">
                          Read confidence: {Math.round(ec.confidence * 100)}%
                        </p>
                      </div>
                    </div>
                    {ec.matchedSlug && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/error-codes/${ec.matchedSlug}`)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0A1628] hover:border-[#C8A661] border border-slate-700 text-xs font-bold text-[#E5C989] inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open Full Fix Guide</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Extracted Display / Data Plate OCR */}
          {result.extractedText && (
            <div className="space-y-2">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>Extracted Display / Serial Plate Text</span>
              </h3>
              <pre className="rounded-xl bg-[#07101F] border border-slate-800 p-3.5 text-xs font-mono text-slate-200 whitespace-pre-wrap break-words">
                {result.extractedText}
              </pre>
            </div>
          )}

          {/* Visible Parts & Wear / Damage Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {result.visibleParts.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>Visible Parts Assessment</span>
                </h3>
                <div className="space-y-2">
                  {result.visibleParts.map((part, i) => {
                    const partLinks = getPartOrderLinks({
                      brand: result.detectedBrand || result.matchedEquipment?.brand,
                      partName: part.name,
                      machineType: result.machineType,
                    });
                    return (
                      <div
                        key={`${part.name}-${i}`}
                        className="rounded-lg bg-[#0A1628] border border-slate-800 hover:border-[#C8A661]/50 p-3 space-y-2 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <a
                            href={partLinks.distributorOrderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-white hover:text-[#E5C989] inline-flex items-center gap-1"
                          >
                            <span>{part.name}</span>
                            <ExternalLink className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                          </a>
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-mono font-bold uppercase ${partConditionStyle(
                              part.condition
                            )}`}
                          >
                            {part.condition}
                          </span>
                        </div>
                        {part.notes && <p className="text-xs text-slate-400">{part.notes}</p>}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                          <a
                            href={partLinks.distributorOrderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-[10px] font-extrabold inline-flex items-center gap-1"
                          >
                            <span>Order OEM (AAdvantage)</span>
                            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                          </a>
                          <a
                            href={partLinks.oemCatalogUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded bg-[#0F172A] border border-slate-700 hover:border-[#2BB5B2] text-[10px] font-semibold text-slate-200 inline-flex items-center gap-1"
                          >
                            <span>OEM Catalog</span>
                            <ExternalLink className="w-2.5 h-2.5 text-[#2BB5B2]" aria-hidden="true" />
                          </a>
                          <a
                            href={partLinks.amazonSearchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded bg-amber-500/15 border border-amber-500/35 hover:bg-amber-500/25 text-[10px] font-semibold text-amber-200 inline-flex items-center gap-1"
                          >
                            <span>Amazon Parts/Tools</span>
                            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(result.wearPatterns.length > 0 || result.damageAssessment.length > 0) && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Wear Patterns &amp; Damage</span>
                </h3>
                <div className="space-y-2">
                  {result.damageAssessment.map((d, i) => (
                    <div
                      key={`dmg-${d.type}-${i}`}
                      className="rounded-lg bg-red-950/20 border border-red-500/30 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          {d.type} — {d.location}
                        </span>
                        <span className="text-[11px] font-mono uppercase text-red-300 font-bold">
                          {d.severity}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{d.repairRecommendation}</p>
                    </div>
                  ))}
                  {result.wearPatterns.map((w, i) => (
                    <div
                      key={`wear-${w.area}-${i}`}
                      className="rounded-lg bg-[#0A1628] border border-slate-800 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{w.area}</span>
                        <span className="text-[11px] font-mono uppercase text-[#E5C989] font-bold">
                          {w.severity}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{w.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Recommendations */}
          {result.recommendations.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Recommended Technician Steps</span>
              </h3>
              <ol className="space-y-2">
                {result.recommendations.map((rec, idx) => (
                  <li key={`${idx}-${rec.slice(0, 20)}`} className="flex items-start gap-2.5 text-sm text-slate-200">
                    <span className="w-6 h-6 rounded-full bg-[#C8A661]/20 border border-[#C8A661]/45 text-[#E5C989] text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{rec}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Matched Catalog Links */}
          {result.matchedCatalogCodes.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
                Related Verified WashBizHub Error Code Guides
              </div>
              <div className="flex flex-wrap gap-2">
                {result.matchedCatalogCodes.map((m) => (
                  <button
                    key={m.slug}
                    type="button"
                    onClick={() => onNavigate(`/error-codes/${m.slug}`)}
                    className="px-3 py-1.5 rounded-lg bg-[#0A1628] border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5"
                  >
                    <span className="font-mono text-[#2BB5B2]">{m.code}</span>
                    <span>{m.manufacturer}</span>
                    <ArrowRight className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Interactive Tech Workflows */}
          <DiagnosticTechWorkflowsPanel
            brand={result.detectedBrand || result.matchedEquipment?.brand}
            brandId={result.matchedEquipment?.brandId ?? result.detectedBrandId ?? undefined}
            machineType={
              result.matchedEquipment?.type ??
              (result.machineType === 'washer' ||
              result.machineType === 'dryer' ||
              result.machineType === 'stack'
                ? result.machineType
                : 'washer')
            }
            codeOrSymptomTitle={
              result.errorCodes[0]?.description ||
              result.damageAssessment[0]?.type ||
              `${result.detectedBrand || 'Commercial Unit'} Photo Inspection`
            }
            codeBadge={result.errorCodes[0]?.code}
            estimatedRepairMinutes={60}
            parts={result.visibleParts.map((part, idx) => ({
              id: `vision-part-${idx}`,
              name: part.name,
              estimatedPriceUsd:
                result.estimatedRepairCostLowUsd && result.visibleParts.length > 0
                  ? Math.max(
                      35,
                      Math.round(result.estimatedRepairCostLowUsd / result.visibleParts.length)
                    )
                  : 85,
              notes: `${part.condition.toUpperCase()} — ${part.notes}`,
            }))}
            onNavigate={onNavigate}
            onPrefillFixOrReplace={onPrefillFixOrReplace}
            defaultOpenWorkflow={null}
          />

          {/* Action Footer */}
          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-800">
            <a
              href={AADVANTAGE_DISTRIBUTOR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <span>Order OEM Parts &amp; Equipment (AAdvantage)</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a
              href={resolveOemPartsResource(result.detectedBrandId ?? result.detectedBrand).partsPortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0A1628] hover:border-[#2BB5B2] border border-slate-700 text-xs font-bold text-slate-200 hover:text-white inline-flex items-center gap-1.5"
            >
              <span>
                {resolveOemPartsResource(result.detectedBrandId ?? result.detectedBrand).brandLabel} Catalog
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => onNavigate('/funding')}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-white"
            >
              Get Replacement Financing
            </button>
            <button
              type="button"
              onClick={clearPhoto}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 hover:text-white ml-auto"
            >
              Inspect Another Photo
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
