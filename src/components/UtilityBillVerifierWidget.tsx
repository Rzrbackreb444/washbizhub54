import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  FileText,
  FileUp,
  Flame,
  Loader2,
  Lock,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useActiveDeal } from '../context/ActiveDealContext';
import { useJourneyEntitlements } from '../hooks/useJourneyEntitlements';
import BlurredPaywallGate from './BlurredPaywallGate';
import ProPaywallModal from './ProPaywallModal';
import { PlainEnglishMetricGrid } from './PlainEnglishCallout';
import GrandStageIntakeLink from './GrandStageIntakeLink';
import { translateStoreCommandModule } from '../engines/plain-english-translator';
import {
  canRunUtilityOcrScan,
  recordFreeUtilityOcrScanUsed,
} from '../lib/journey-paywall';
import {
  ccfToGallons,
  computeFleetGallonsPerLoad,
  DEFAULT_UTILITY_VERIFIER_INPUT,
  evaluateUtilityBillAudit,
  GALLONS_PER_CCF,
  gallonsToCcf,
  THERMS_PER_DRYER_CYCLE,
  type UtilityBillVerifierInput,
} from '../engines/utility-verifier';
import {
  extractUsStateCode,
  runWaterBillRevenueAudit,
  US_STATE_CODES,
  type UsStateCode,
} from '../../shared/schemas/underwritingIntel';
import { buildFunnelHandoffUrl, saveFunnelHandoffSession } from '../lib/funnel-handoff';
import { buildDealBookingUrl } from '../engines/store-comparison-engine';

interface UtilityBillOcrResponse {
  providerName: string | null;
  serviceAddress: string | null;
  billingPeriodDays: number | null;
  electricKwh: number | null;
  electricCostUsd: number | null;
  waterGallons: number | null;
  waterSewerCostUsd: number | null;
  gasTherms: number | null;
  gasCostUsd: number | null;
  summaryNotes: string;
  confidence: number;
}

export interface UtilityBillVerifierWidgetProps {
  onNavigate?: (path: string) => void;
  compact?: boolean;
}

function fmtUsd(val: number): string {
  return `$${Math.round(val).toLocaleString('en-US')}`;
}

export default function UtilityBillVerifierWidget({
  onNavigate,
  compact = false,
}: UtilityBillVerifierWidgetProps) {
  const { simProInput, syncedLocation, updateSimProInput, setWaterAudit } = useActiveDeal();

  const [tariffState, setTariffState] = useState<UsStateCode>(
    () => extractUsStateCode(syncedLocation?.address || simProInput.propertyLabel) || 'TX'
  );
  const [tariffMeta, setTariffMeta] = useState<{
    source: string;
    period: string;
    loading: boolean;
  }>({ source: '', period: '', loading: false });

  const [inputs, setInputs] = useState<UtilityBillVerifierInput>(() => ({
    ...DEFAULT_UTILITY_VERIFIER_INPUT,
    waterSewerCostUsd: simProInput.monthlyWaterSewerBill || DEFAULT_UTILITY_VERIFIER_INPUT.waterSewerCostUsd,
    claimedMonthlyGrossUsd:
      simProInput.monthlyGrossRevenue || DEFAULT_UTILITY_VERIFIER_INPUT.claimedMonthlyGrossUsd,
    gallonsPerWashCycle: undefined,
  }));

  const [billCategory, setBillCategory] = useState<'combined' | 'water' | 'electric' | 'gas'>('combined');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrSummary, setOcrSummary] = useState<{
    providerName: string | null;
    summaryNotes: string;
    confidence: number;
  } | null>(null);
  const { hasOperatorPro, refresh: refreshEntitlements } = useJourneyEntitlements();
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallLabel, setPaywallLabel] = useState('Unlimited Monthly Utility Bill OCR & Automated Leak Alerts');
  const [ocrQuotaTick, setOcrQuotaTick] = useState(0);

  void ocrQuotaTick;
  const ocrQuota = canRunUtilityOcrScan(hasOperatorPro);

  const [syncedMessage, setSyncedMessage] = useState<string | null>(null);
  const [hasCompletedAudit, setHasCompletedAudit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-fetch live NREL/EIA commercial electric & gas tariffs whenever state changes
  useEffect(() => {
    let active = true;
    setTariffMeta((prev) => ({ ...prev, loading: true }));
    fetch(`/api/intel/utility-rates?state=${encodeURIComponent(tariffState)}`)
      .then((resp) => resp.json())
      .then((payload: {
        ok?: boolean;
        data?: {
          electricCentsPerKwh?: number;
          gasDollarsPerMcf?: number;
          source?: string;
          period?: string;
        };
      }) => {
        if (!active || !payload?.ok || !payload.data) return;
        const elec =
          typeof payload.data.electricCentsPerKwh === 'number'
            ? payload.data.electricCentsPerKwh
            : null;
        // 1 Mcf = 10.38 therms
        const gasPerTherm =
          typeof payload.data.gasDollarsPerMcf === 'number'
            ? Number((payload.data.gasDollarsPerMcf / 10.38).toFixed(2))
            : null;
        setInputs((prev) => ({
          ...prev,
          localElectricCentsPerKwh: elec,
          localGasDollarsPerTherm: gasPerTherm,
        }));
        setTariffMeta({
          source: payload.data.source || 'eia_live',
          period: payload.data.period || '',
          loading: false,
        });
      })
      .catch(() => {
        if (active) setTariffMeta((prev) => ({ ...prev, loading: false }));
      });
    return () => {
      active = false;
    };
  }, [tariffState]);

  const audit = useMemo(() => evaluateUtilityBillAudit(inputs), [inputs]);

  function updateField<K extends keyof UtilityBillVerifierInput>(
    key: K,
    value: UtilityBillVerifierInput[K]
  ) {
    setInputs((prev) => ({ ...prev, [key]: value }));
    setSyncedMessage(null);
    setHasCompletedAudit(true);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setOcrError('Please upload a JPG, PNG, WebP image, or PDF utility statement.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setOcrError('File exceeds 5MB. Please compress the bill photo or upload a single-page PDF.');
      return;
    }

    setOcrLoading(true);
    setOcrError(null);
    setOcrSummary(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/intel/utility-bill-ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageData: base64,
          mimeType: file.type,
          billCategory,
        }),
      });

      const payload = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        data?: UtilityBillOcrResponse;
        error?: string;
      } | null;

      if (!resp.ok || !payload?.ok || !payload.data) {
        throw new Error(payload?.error || `Utility bill OCR failed (HTTP ${resp.status}).`);
      }

      const ext = payload.data;
      const detectedState = extractUsStateCode(ext.serviceAddress);
      if (detectedState) {
        setTariffState(detectedState);
      }
      setInputs((prev) => {
        const nextGallons =
          ext.waterGallons !== null ? Math.round(ext.waterGallons) : prev.waterGallons;
        return {
          ...prev,
          billingPeriodDays: ext.billingPeriodDays ?? prev.billingPeriodDays,
          electricKwh: ext.electricKwh !== null ? Math.round(ext.electricKwh) : prev.electricKwh,
          electricCostUsd:
            ext.electricCostUsd !== null ? Math.round(ext.electricCostUsd) : prev.electricCostUsd,
          waterGallons: nextGallons,
          waterCcf: gallonsToCcf(nextGallons),
          waterInputUnit: 'gallons',
          waterSewerCostUsd:
            ext.waterSewerCostUsd !== null
              ? Math.round(ext.waterSewerCostUsd)
              : prev.waterSewerCostUsd,
          gasTherms: ext.gasTherms !== null ? Math.round(ext.gasTherms) : prev.gasTherms,
          gasCostUsd: ext.gasCostUsd !== null ? Math.round(ext.gasCostUsd) : prev.gasCostUsd,
        };
      });

      setOcrSummary({
        providerName: ext.providerName,
        summaryNotes: ext.summaryNotes,
        confidence: ext.confidence,
      });
      setHasCompletedAudit(true);
      if (!hasOperatorPro) {
        recordFreeUtilityOcrScanUsed();
        setOcrQuotaTick((n) => n + 1);
      }
    } catch (err) {
      setOcrError(
        err instanceof Error
          ? err.message
          : 'Could not extract utility bill figures. Enter the bill totals manually below.'
      );
    } finally {
      setOcrLoading(false);
    }
  }

  function syncToActiveDealContext(useWaterImpliedGross: boolean) {
    const targetMonthlyGross =
      useWaterImpliedGross && audit.waterImpliedMonthlyGrossUsd > 0
        ? audit.waterImpliedMonthlyGrossUsd
        : inputs.claimedMonthlyGrossUsd;

    updateSimProInput({
      monthlyWaterSewerBill: audit.monthlyWaterSewerCostUsd,
      monthlyGasElectricBill: audit.monthlyElectricCostUsd + audit.monthlyGasCostUsd,
      monthlyGrossRevenue: Math.max(2_000, Math.round(targetMonthlyGross)),
    });

    const waterAuditPayload = runWaterBillRevenueAudit({
      monthlyWaterSpend: Math.max(1, audit.monthlyWaterSewerCostUsd),
      monthlyUsage: Math.max(1, audit.monthlyWaterGallons),
      unit: 'gallons',
      avgVendPrice: inputs.averageVendPriceUsd,
      avgGallonsPerTurn: inputs.gallonsPerWashCycle ?? 22,
      statedMonthlyRevenue: inputs.claimedMonthlyGrossUsd,
    });
    setWaterAudit(waterAuditPayload);

    saveFunnelHandoffSession({
      address: syncedLocation?.address || simProInput.propertyLabel,
      askingPrice: simProInput.askingPrice,
      annualGrossRevenue: Math.round(targetMonthlyGross * 12),
      monthlyRent: simProInput.monthlyRent,
      downPaymentPercent: simProInput.downPaymentPercent,
      sbaRatePercent: simProInput.sbaRatePercent,
    });

    setSyncedMessage(
      `Synced ${fmtUsd(audit.totalMonthlyUtilitiesUsd)}/mo utilities and ${fmtUsd(
        targetMonthlyGross
      )}/mo gross into your active underwriting deal.`
    );
    setHasCompletedAudit(true);
  }

  function handlePushToRoute(target: '/due-diligence' | '/deal-analyzer') {
    syncToActiveDealContext(true);
    const targetMonthlyGross =
      audit.waterImpliedMonthlyGrossUsd > 0
        ? audit.waterImpliedMonthlyGrossUsd
        : inputs.claimedMonthlyGrossUsd;

    const url = buildFunnelHandoffUrl(target, {
      address: syncedLocation?.address || simProInput.propertyLabel,
      askingPrice: simProInput.askingPrice,
      annualGrossRevenue: Math.round(targetMonthlyGross * 12),
      monthlyRent: simProInput.monthlyRent,
      downPaymentPercent: simProInput.downPaymentPercent,
      sbaRatePercent: simProInput.sbaRatePercent,
    });
    onNavigate?.(url);
  }

  const upgBadgeClass =
    audit.upgStatus === 'healthy'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : audit.upgStatus === 'high_leak_warning'
        ? 'bg-amber-50 text-amber-900 border-amber-300'
        : 'bg-red-50 text-red-900 border-red-300';

  return (
    <div className={`space-y-6 ${compact ? '' : ''}`}>
      {/* OCR Bill Upload Strip */}
      <section className="rounded-lg bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#1B7A78] font-bold">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>AI Utility Bill OCR + Deterministic Verifier</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[#0A1628]">
              Upload a Water, Electric, or Gas Statement — or Enter Meter Readings Below
            </h2>
            <p className="text-xs text-slate-600">
              Extracts electric kWh, water gallons (auto-converting CCF/HCF to gallons), and gas therms to verify true store volume, cost per load, and Doctrine UPG caps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="utility-bill-category" className="sr-only">
              Utility bill category
            </label>
            <select
              id="utility-bill-category"
              value={billCategory}
              onChange={(e) =>
                setBillCategory(e.target.value as 'combined' | 'water' | 'electric' | 'gas')
              }
              className="min-h-[42px] px-3 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-[#0A1628]"
            >
              <option value="combined">Combined Utility Statement</option>
              <option value="water">Water &amp; Sewer Bill</option>
              <option value="electric">Electric Bill (kWh)</option>
              <option value="gas">Natural Gas Bill (Therms)</option>
            </select>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={ocrLoading}
              onClick={() => {
                if (!ocrQuota.allowed) {
                  setPaywallLabel('Unlimited Monthly Utility Bill OCR Scans');
                  setPaywallOpen(true);
                  return;
                }
                fileInputRef.current?.click();
              }}
              className={`min-h-[42px] px-4 py-2 rounded-md disabled:opacity-60 text-xs font-bold inline-flex items-center gap-2 transition-colors ${
                ocrQuota.allowed
                  ? 'bg-[#0A1628] hover:bg-[#142746] text-white'
                  : 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
              }`}
            >
              {ocrLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#C8A661]" aria-hidden="true" />
                  <span>Extracting Bill OCR...</span>
                </>
              ) : ocrQuota.allowed ? (
                <>
                  <FileUp className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>
                    {hasOperatorPro
                      ? 'Scan Utility Bill (Unlimited OCR)'
                      : 'Scan Utility Bill (1 Free Scan Included)'}
                  </span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>Unlock Unlimited Utility OCR (Operator Pro)</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            {hasOperatorPro
              ? 'Operator Pro Active: Unlimited monthly utility OCR scans + automated leak alerts unlocked.'
              : ocrQuota.freeRemaining > 0
                ? 'Free Scout Hook: Your first AI Utility Bill OCR scan is 100% free. Manual meter verification is always free.'
                : 'You used your 1 free Utility Bill OCR scan. Manual entry stays free — upgrade to Operator Pro ($149/mo) for unlimited monthly OCR scans & leak tracking.'}
          </span>
        </div>

        {ocrError && (
          <div
            role="alert"
            className="rounded-md bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-900 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{ocrError}</span>
          </div>
        )}

        {ocrSummary && (
          <div className="rounded-md bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-950 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong>
                OCR Extracted
                {ocrSummary.providerName ? ` (${ocrSummary.providerName})` : ''} ·{' '}
                {Math.round(ocrSummary.confidence * 100)}% confidence:
              </strong>{' '}
              {ocrSummary.summaryNotes}
            </div>
          </div>
        )}
      </section>

      {/* Main Split: Inputs (Left) + Live Verification Outputs (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Meter Inputs */}
        <section className="lg:col-span-6 rounded-lg bg-white border border-slate-200 p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-[#0A1628]">
              1. Utility Statement &amp; Store Inputs
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              Auto-normalizes to 30-day month
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Water with CCF / Gallons Toggle */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#0A1628]">
                  <Droplets className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                  <span>
                    Water Metered ({inputs.waterInputUnit === 'ccf' ? 'CCF' : 'Gallons'})
                  </span>
                </label>
                <div className="inline-flex rounded border border-slate-300 overflow-hidden text-[10px] font-mono">
                  <button
                    type="button"
                    onClick={() =>
                      setInputs((prev) => ({
                        ...prev,
                        waterInputUnit: 'gallons',
                        waterGallons:
                          prev.waterInputUnit === 'ccf'
                            ? ccfToGallons(prev.waterCcf ?? 0)
                            : prev.waterGallons,
                      }))
                    }
                    className={`px-2 py-0.5 font-bold ${
                      inputs.waterInputUnit !== 'ccf'
                        ? 'bg-[#0A1628] text-white'
                        : 'bg-white text-slate-600'
                    }`}
                  >
                    GAL
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInputs((prev) => ({
                        ...prev,
                        waterInputUnit: 'ccf',
                        waterCcf:
                          prev.waterInputUnit !== 'ccf'
                            ? gallonsToCcf(prev.waterGallons)
                            : prev.waterCcf ?? gallonsToCcf(prev.waterGallons),
                      }))
                    }
                    className={`px-2 py-0.5 font-bold ${
                      inputs.waterInputUnit === 'ccf'
                        ? 'bg-[#0A1628] text-white'
                        : 'bg-white text-slate-600'
                    }`}
                  >
                    CCF
                  </button>
                </div>
              </div>
              {inputs.waterInputUnit === 'ccf' ? (
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={inputs.waterCcf ?? gallonsToCcf(inputs.waterGallons)}
                  onChange={(e) => {
                    const ccf = Math.max(0, Number(e.target.value) || 0);
                    setInputs((prev) => ({
                      ...prev,
                      waterCcf: ccf,
                      waterGallons: ccfToGallons(ccf),
                    }));
                    setSyncedMessage(null);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
                />
              ) : (
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={inputs.waterGallons}
                  onChange={(e) => {
                    const gal = Math.max(0, Number(e.target.value) || 0);
                    setInputs((prev) => ({
                      ...prev,
                      waterGallons: gal,
                      waterCcf: gallonsToCcf(gal),
                    }));
                    setSyncedMessage(null);
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
                />
              )}
              <div className="text-[10px] font-mono text-slate-500">
                1 CCF = {GALLONS_PER_CCF} gal · Normalized: {audit.monthlyWaterCcf} CCF ({audit.monthlyWaterGallons.toLocaleString('en-US')} gal/mo)
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Water &amp; Sewer Bill ($)
              </label>
              <input
                type="number"
                min={0}
                step={50}
                value={inputs.waterSewerCostUsd}
                onChange={(e) =>
                  updateField('waterSewerCostUsd', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
            </div>

            {/* Electric */}
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#0A1628]">
                <Zap className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                <span>Electric Usage (kWh)</span>
              </label>
              <input
                type="number"
                min={0}
                step={100}
                value={inputs.electricKwh}
                onChange={(e) => updateField('electricKwh', Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Electric Bill ($)
              </label>
              <input
                type="number"
                min={0}
                step={50}
                value={inputs.electricCostUsd}
                onChange={(e) =>
                  updateField('electricCostUsd', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
            </div>

            {/* Gas */}
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#0A1628]">
                <Flame className="w-3.5 h-3.5 text-orange-600" aria-hidden="true" />
                <span>Natural Gas Usage (Therms)</span>
              </label>
              <input
                type="number"
                min={0}
                step={50}
                value={inputs.gasTherms}
                onChange={(e) => updateField('gasTherms', Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
              <div className="text-[10px] font-mono text-slate-500">
                Dryer physics: {THERMS_PER_DRYER_CYCLE.toFixed(2)} therms/cycle → {audit.gasImpliedMonthlyDryerCycles.toLocaleString('en-US')} cycles/mo
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Natural Gas Bill ($)
              </label>
              <input
                type="number"
                min={0}
                step={50}
                value={inputs.gasCostUsd}
                onChange={(e) => updateField('gasCostUsd', Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Seller Claimed Monthly Gross ($)
              </label>
              <input
                type="number"
                min={0}
                step={500}
                value={inputs.claimedMonthlyGrossUsd}
                onChange={(e) =>
                  updateField('claimedMonthlyGrossUsd', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Avg. Washer Vend Price ($)
              </label>
              <input
                type="number"
                min={1.5}
                max={20}
                step={0.25}
                value={inputs.averageVendPriceUsd}
                onChange={(e) =>
                  updateField('averageVendPriceUsd', Math.max(1.5, Number(e.target.value) || 4.25))
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Total Commercial Washers (for TPD)
              </label>
              <input
                type="number"
                min={4}
                max={200}
                step={1}
                value={inputs.washerCount ?? 28}
                onChange={(e) =>
                  updateField('washerCount', Math.max(1, Number(e.target.value) || 28))
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[#0A1628]">
                <span>200G+ Front-Load Share</span>
                <span className="font-mono text-[#1B7A78]">
                  {inputs.frontLoad200GSharePct ?? 85}% ({computeFleetGallonsPerLoad(inputs.frontLoad200GSharePct ?? 85)} gal/load)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={inputs.frontLoad200GSharePct ?? 85}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  setInputs((prev) => ({
                    ...prev,
                    frontLoad200GSharePct: pct,
                    gallonsPerWashCycle: undefined,
                  }));
                  setSyncedMessage(null);
                }}
                className="w-full accent-[#0A1628] cursor-pointer mt-2"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>0% (34 gal Top-Load)</span>
                <span>100% (20 gal 200G+)</span>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Store State (Live NREL/EIA Tariff)
              </label>
              <select
                value={tariffState}
                onChange={(e) => setTariffState(e.target.value as UsStateCode)}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 bg-white font-mono text-sm text-[#0A1628]"
              >
                {US_STATE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Billing Cycle Days
              </label>
              <select
                value={inputs.billingPeriodDays}
                onChange={(e) => updateField('billingPeriodDays', Number(e.target.value))}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 bg-white font-mono text-sm text-[#0A1628]"
              >
                <option value={30}>30 Days (Monthly)</option>
                <option value={60}>60 Days (Bi-Monthly)</option>
                <option value={90}>90 Days (Quarterly)</option>
              </select>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="block text-xs font-semibold text-[#0A1628]">
                Prior Month Water (Gal, MoM Leak Spike Check)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={inputs.priorMonthWaterGallons ?? ''}
                placeholder="Optional baseline"
                onChange={(e) => {
                  const val = e.target.value.trim();
                  updateField('priorMonthWaterGallons', val === '' ? null : Math.max(0, Number(val) || 0));
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-300 font-mono text-sm tabular-nums text-[#0A1628]"
              />
            </div>
          </div>
        </section>

        {/* Right: Verification Outputs */}
        <section className="lg:col-span-6 rounded-lg bg-white border border-slate-200 p-5 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-[#0A1628]">
                2. Water &amp; Gas Physics TPD + UPG Diagnostics
              </h3>
              <span className={`text-[11px] font-bold px-2.5 py-1 rounded border ${upgBadgeClass}`}>
                {audit.upgBadgeLabel}
              </span>
            </div>

            {/* Primary KPI Grid */}
            <div className="grid grid-cols-2 gap-3.5">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[11px] font-medium text-slate-500">
                  UPG Ratio (Utilities / Gross)
                </div>
                <div
                  className={`mt-1 text-2xl font-extrabold font-mono tabular-nums ${
                    audit.triggersDoctrineGradeCCap
                      ? 'text-red-700'
                      : audit.upgStatus === 'healthy'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                  }`}
                >
                  {audit.upgPercent.toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                  {fmtUsd(audit.totalMonthlyUtilitiesUsd)}/mo · Cap &gt;30% = Grade C
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Water vs. Gas Implied TPD
                </div>
                <div className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#0A1628]">
                  {audit.waterImpliedTpd !== null ? `${audit.waterImpliedTpd.toFixed(2)}x` : '—'}
                  <span className="text-sm font-semibold text-slate-500 ml-1.5">
                    / {audit.gasImpliedTpd !== null ? `${audit.gasImpliedTpd.toFixed(2)}x` : '—'} gas
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                  ${audit.costPerLoadUsd.toFixed(2)}/load · {audit.effectiveGallonsPerWashCycle} gal/wash
                </div>
              </div>

              <div className="rounded-md border border-[#1B7A78]/30 bg-[#F0FAF9] p-3.5">
                <div className="text-[11px] font-medium text-[#1B7A78]">
                  Reconciled Physics Monthly Gross
                </div>
                <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-[#0A1628]">
                  {fmtUsd(audit.reconciledPhysicsMonthlyGrossUsd)}/mo
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5 font-mono tabular-nums">
                  Water {fmtUsd(audit.waterImpliedMonthlyGrossUsd)} · Gas {fmtUsd(audit.gasImpliedMonthlyGrossUsd)}
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Variance vs. Seller Claim
                </div>
                <div
                  className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
                    audit.revenueVariancePercent <= -20
                      ? 'text-red-700'
                      : audit.revenueVariancePercent >= 15
                        ? 'text-emerald-700'
                        : 'text-[#0A1628]'
                  }`}
                >
                  {audit.revenueVarianceDollars >= 0 ? '+' : ''}
                  {fmtUsd(audit.revenueVarianceDollars)}/mo
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                  {audit.revenueVariancePercent >= 0 ? '+' : ''}
                  {audit.revenueVariancePercent.toFixed(1)}% vs. {fmtUsd(inputs.claimedMonthlyGrossUsd)}
                </div>
              </div>
            </div>

            {/* Effective Unit Rates + Live NREL/EIA Tariff Calibration */}
            <div className="space-y-2 border-y border-slate-100 py-3">
              <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono tabular-nums">
                <div>
                  <div className="text-[10px] font-sans uppercase text-slate-500">Electric Rate</div>
                  <div className="font-bold text-[#0A1628] mt-0.5">
                    {audit.effectiveElectricCentsPerKwh !== null
                      ? `${audit.effectiveElectricCentsPerKwh.toFixed(1)}¢/kWh`
                      : '—'}
                  </div>
                  {audit.tariffCalibration.electricBenchmarkCentsPerKwh !== null && (
                    <div className="text-[10px] text-slate-500">
                      {tariffState} EIA: {audit.tariffCalibration.electricBenchmarkCentsPerKwh}¢
                    </div>
                  )}
                </div>
                <div className="border-x border-slate-100">
                  <div className="text-[10px] font-sans uppercase text-slate-500">Water &amp; Sewer</div>
                  <div className="font-bold text-[#0A1628] mt-0.5">
                    {audit.effectiveWaterDollarsPerKGal !== null
                      ? `$${audit.effectiveWaterDollarsPerKGal.toFixed(2)}/kGal`
                      : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {audit.monthlyWaterCcf} CCF/mo
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans uppercase text-slate-500">Gas Rate</div>
                  <div className="font-bold text-[#0A1628] mt-0.5">
                    {audit.effectiveGasDollarsPerTherm !== null
                      ? `$${audit.effectiveGasDollarsPerTherm.toFixed(2)}/therm`
                      : '—'}
                  </div>
                  {audit.tariffCalibration.gasBenchmarkDollarsPerTherm !== null && (
                    <div className="text-[10px] text-slate-500">
                      {tariffState} EIA: ${audit.tariffCalibration.gasBenchmarkDollarsPerTherm}
                    </div>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-500 text-center">
                {tariffMeta.loading
                  ? `Loading live NREL/EIA commercial tariffs for ${tariffState}...`
                  : `${audit.tariffCalibration.summary}${tariffMeta.period ? ` (${tariffMeta.period})` : ''}`}
              </div>
            </div>

            {/* Alerts / Leak Diagnostics */}
            {audit.alerts.length === 0 ? (
              <div className="rounded-md bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-950 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Metered utilities sit cleanly inside The Laundromat Doctrine 15%–28% UPG band with no spike or revenue inflation anomalies detected.
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                {audit.alerts.map((al) => (
                  <div
                    key={al.id}
                    className={`rounded-md border p-3 text-xs flex items-start gap-2 ${
                      al.severity === 'critical'
                        ? 'bg-red-50 border-red-200 text-red-950'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        al.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <div className="font-bold">{al.title}</div>
                      <p className="text-[11px] leading-relaxed opacity-90">{al.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {/* Plain-English UPG % & Cost/Load Translation */}
            <PlainEnglishMetricGrid
              title="What Your Utility Ratio Means in Plain English + Exact Next Move"
              subtitle="Live translation of your UPG % and utility cost per wash cycle."
              columns={1}
              metrics={[
                translateStoreCommandModule({
                  module: 'utility',
                  upgPercent: audit.upgPercent,
                  costPerLoadUsd: audit.costPerLoadUsd,
                  waterLeakAlert:
                    audit.upgStatus === 'critical_grade_c_cap' || audit.leakDetected,
                }),
              ]}
              testId="utility-verifier-plain-english"
            />

            {hasCompletedAudit && (
              <GrandStageIntakeLink
                source="utility_audit"
                tone="light"
                address={syncedLocation?.address || simProInput.propertyLabel || undefined}
                rev={
                  (audit.waterImpliedMonthlyGrossUsd > 0
                    ? audit.waterImpliedMonthlyGrossUsd
                    : inputs.claimedMonthlyGrossUsd) * 12
                }
                cleanbi={syncedLocation?.score ?? syncedLocation?.grade ?? undefined}
                showCaption
                className="pt-1"
                testId="utility-audit-grand-stage-intake"
              />
            )}

            {/* Automated Monthly Leak Tracking & 12-Month Trend Guard (Operator Pro Deliverable) */}
            <div className="pt-2">
              <BlurredPaywallGate
                unlocked={hasOperatorPro}
                eyebrow="Door 2 Operator Pro · Monthly Utility Monitoring"
                title="Unlock Unlimited Monthly OCR Scans & Automated Leak Alerts"
                description="Track 12-month water/gas/electric baselines, catch silent dump-valve leaks before they add $800+/mo, and export lender-ready utility audit sheets."
                minHeightClass="min-h-[165px]"
                actions={[
                  {
                    label: 'Unlock Operator Pro — $149/mo',
                    onClick: () => {
                      setPaywallLabel('Unlimited Utility Bill OCR & Automated Leak Alerts');
                      setPaywallOpen(true);
                    },
                    variant: 'gold',
                  },
                ]}
              >
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-bold text-[#0A1628]">
                    <span>Automated Utility Baseline &amp; Leak Sentinel</span>
                    <span className="font-mono text-emerald-700">Active Monitoring</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                    <div className="bg-white border border-slate-200 rounded p-2">
                      <div className="text-slate-500 font-sans text-[10px]">Water Spike Rule</div>
                      <div className="font-bold text-[#0A1628]">&gt; +12% MoM</div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded p-2">
                      <div className="text-slate-500 font-sans text-[10px]">UPG Cap Alert</div>
                      <div className="font-bold text-[#0A1628]">&gt; 28.0% Gross</div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded p-2">
                      <div className="text-slate-500 font-sans text-[10px]">Est. Leak Savings</div>
                      <div className="font-bold text-emerald-700">$420–$980/mo</div>
                    </div>
                  </div>
                </div>
              </BlurredPaywallGate>
            </div>
          </div>

          {/* 1-Click Funnel Handoff Actions */}
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            {syncedMessage && (
              <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
                {syncedMessage}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => handlePushToRoute('/deal-analyzer')}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#142746] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Calculator className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>Push to Deal Simulator Pro</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handlePushToRoute('/due-diligence')}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <ClipboardCheck className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
                <span>Push to Due Diligence</span>
              </button>
            </div>

            {(() => {
              const scannerBookingHref = buildDealBookingUrl({
                source: 'utility_bill_scanner',
                address: syncedLocation?.address || simProInput.propertyLabel || null,
                askingPrice: simProInput.askingPrice > 0 ? simProInput.askingPrice : null,
                statedMonthlyRevenue: inputs.claimedMonthlyGrossUsd,
                waterImpliedMonthlyRevenue: audit.waterImpliedMonthlyGrossUsd,
                waterVariancePercent: audit.revenueVariancePercent,
                waterStatus: audit.upgBadgeLabel,
              });
              return (
                <div
                  data-testid="utility-scanner-conversion-strip"
                  className="rounded-lg bg-[#0A1628] text-white border border-slate-800 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white">
                      Turn this utility audit into a lender-ready deal file
                    </span>
                    <span className="font-mono text-[11px] text-[#C8A661] tabular-nums">
                      UPG {audit.upgPercent.toFixed(1)}% · Variance {audit.revenueVariancePercent >= 0 ? '+' : ''}
                      {audit.revenueVariancePercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <a
                      href="/pricing?tier=acquisition_memo"
                      data-testid="utility-scanner-upgrade-memo-btn"
                      onClick={(e) => {
                        if (!onNavigate) return;
                        e.preventDefault();
                        onNavigate('/pricing?tier=acquisition_memo');
                      }}
                      className="flex-1 min-h-[42px] px-3.5 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Unlock $129 Acquisition Memo</span>
                    </a>
                    <a
                      href={scannerBookingHref}
                      data-testid="utility-scanner-booking-link"
                      onClick={(e) => {
                        if (!onNavigate) return;
                        e.preventDefault();
                        onNavigate(scannerBookingHref);
                      }}
                      className="flex-1 min-h-[42px] px-3.5 py-2 rounded-md border border-[#2BB5B2]/55 bg-[#1B7A78]/20 hover:bg-[#1B7A78]/35 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Calendar className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                      <span>Book Pre-Filled Utility Review</span>
                    </a>
                  </div>
                </div>
              );
            })()}
          </div>
        </section>
      </div>

      <ProPaywallModal
        open={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        featureLabel={paywallLabel}
        preset="operator"
        initialTier="pro_monthly"
        onVerifiedSubscription={() => refreshEntitlements()}
      />
    </div>
  );
}
