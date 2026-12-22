import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  RotateCcw,
  TrendingDown,
  Wrench,
} from 'lucide-react';
import {
  EQUIPMENT_DATABASE_2025,
  type EquipmentItem2025,
} from '../../data/equipment-database-2025';
import {
  AADVANTAGE_DISTRIBUTOR_URL,
  resolveOemPartsResource,
} from '../../config/oem-parts-links';
import {
  EQUIPMENT_BRAND_ORDER,
  EQUIPMENT_BRAND_PROFILES,
  type EquipmentBrandId,
} from '../../engines/equipmentValuation';
import {
  evaluateFixOrReplace,
  MACHINE_TYPE_DEFAULTS,
  type FixOrReplaceMachineType,
} from '../../engines/fixOrReplace';
import type { FixOrReplacePrefillPayload } from './PhotoDiagnosisPanel';
import { useActiveDeal } from '../../context/ActiveDealContext';
import GrandStageIntakeLink from '../GrandStageIntakeLink';
import { shouldShowServiceGuyIntake } from '../../lib/buildGrandStageIntakeUrl';

interface FixOrReplacePanelProps {
  onNavigate: (path: string) => void;
  prefill?: FixOrReplacePrefillPayload | null;
  compact?: boolean;
  /** Optional count of aging units flagged across the operator's fleet. */
  agingUnitCount?: number;
}

const CATALOG_PRESETS: readonly EquipmentItem2025[] = EQUIPMENT_DATABASE_2025.filter(
  (item) =>
    item.category === 'equipment' &&
    (item.type === 'washer' || item.type === 'dryer' || item.type === 'stack' || item.type === 'combo')
);

function mapCatalogBrand(brandName: string): EquipmentBrandId {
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

function fmtUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export default function FixOrReplacePanel({
  onNavigate,
  prefill,
  compact = false,
  agingUnitCount = 0,
}: FixOrReplacePanelProps) {
  const { simProInput, syncedLocation } = useActiveDeal();
  const [brand, setBrand] = useState<EquipmentBrandId>(prefill?.brand ?? 'speed_queen');
  const [machineType, setMachineType] = useState<FixOrReplaceMachineType>(
    prefill?.machineType ?? 'washer'
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [machineAgeYears, setMachineAgeYears] = useState<number>(prefill?.machineAgeYears ?? 9);
  const [healthScore, setHealthScore] = useState<number>(prefill?.healthScore ?? 62);
  const [dailyRevenueUsd, setDailyRevenueUsd] = useState<number>(
    MACHINE_TYPE_DEFAULTS[prefill?.machineType ?? 'washer'].defaultDailyRevenueUsd
  );
  const [repairCostUsd, setRepairCostUsd] = useState<number>(prefill?.repairCostUsd ?? 650);
  const [replacementCostUsd, setReplacementCostUsd] = useState<number>(
    prefill?.replacementCostUsd ?? 9_500
  );
  const [expectedRepairExtensionMonths, setExpectedRepairExtensionMonths] = useState<number>(24);
  const [partsSpendLast30DaysUsd, setPartsSpendLast30DaysUsd] = useState<number>(180);

  useEffect(() => {
    if (!prefill) return;
    if (prefill.brand) setBrand(prefill.brand);
    if (prefill.machineType) {
      setMachineType(prefill.machineType);
      setDailyRevenueUsd(MACHINE_TYPE_DEFAULTS[prefill.machineType].defaultDailyRevenueUsd);
    }
    if (typeof prefill.machineAgeYears === 'number') setMachineAgeYears(prefill.machineAgeYears);
    if (typeof prefill.healthScore === 'number') setHealthScore(prefill.healthScore);
    if (typeof prefill.repairCostUsd === 'number') setRepairCostUsd(prefill.repairCostUsd);
    if (typeof prefill.replacementCostUsd === 'number') {
      setReplacementCostUsd(prefill.replacementCostUsd);
    }
  }, [prefill]);

  const result = useMemo(
    () =>
      evaluateFixOrReplace({
        brand,
        machineType,
        machineAgeYears,
        healthScore,
        dailyRevenueUsd,
        repairCostUsd,
        replacementCostUsd,
        expectedRepairExtensionMonths,
        partsSpendLast30DaysUsd,
      }),
    [
      brand,
      machineType,
      machineAgeYears,
      healthScore,
      dailyRevenueUsd,
      repairCostUsd,
      replacementCostUsd,
      expectedRepairExtensionMonths,
      partsSpendLast30DaysUsd,
    ]
  );

  const oemResource = useMemo(() => resolveOemPartsResource(brand), [brand]);

  function handlePresetSelect(presetId: string) {
    setSelectedPresetId(presetId);
    const matched = CATALOG_PRESETS.find((item) => item.id === presetId);
    if (!matched) return;
    const mappedType: FixOrReplaceMachineType =
      matched.type === 'washer'
        ? 'washer'
        : matched.type === 'stack' || matched.type === 'combo'
          ? 'stack'
          : 'dryer';
    setBrand(mapCatalogBrand(matched.brand));
    setMachineType(mappedType);
    setReplacementCostUsd(matched.pricing.new);
    setDailyRevenueUsd(MACHINE_TYPE_DEFAULTS[mappedType].defaultDailyRevenueUsd);
  }

  function handleReset() {
    setBrand('speed_queen');
    setMachineType('washer');
    setSelectedPresetId('');
    setMachineAgeYears(9);
    setHealthScore(62);
    setDailyRevenueUsd(MACHINE_TYPE_DEFAULTS.washer.defaultDailyRevenueUsd);
    setRepairCostUsd(650);
    setReplacementCostUsd(9_500);
    setExpectedRepairExtensionMonths(24);
  }

  const verdictStyle =
    result.verdict === 'replace'
      ? 'bg-amber-500/12 border-amber-500/45 text-amber-200'
      : result.verdict === 'monitor_and_budget'
        ? 'bg-sky-500/12 border-sky-500/45 text-sky-200'
        : 'bg-emerald-500/12 border-emerald-500/45 text-emerald-200';

  const fmvBarPct = Math.min(100, Math.max(2, result.repairToFmvPercent));

  return (
    <section
      aria-labelledby="fix-or-replace-heading"
      className={`rounded-2xl bg-[#0A1628] border border-slate-800 ${compact ? 'p-5' : 'p-6 sm:p-8'} space-y-6`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
            <Calculator className="w-4 h-4" aria-hidden="true" />
            <span>Institutional CapEx Decision Engine · 50% FMV Rule + Annualized TCO</span>
          </div>
          <h2 id="fix-or-replace-heading" className="text-xl sm:text-2xl font-extrabold text-white">
            Fix or Replace? Compare Real Annualized Ownership Math
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-3xl">
            Evaluates repair quotes against brand-specific depreciated FMV, realistic net-margin downtime loss, recurring maintenance escalation, and high-spin utility savings.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5 self-start shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Reset Defaults</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Inputs */}
        <div className="lg:col-span-6 space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">
              Load 2026 Commercial Model Preset (Optional)
            </span>
            <select
              value={selectedPresetId}
              onChange={(e) => handlePresetSelect(e.target.value)}
              className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
            >
              <option value="">Custom Machine Configuration</option>
              {CATALOG_PRESETS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.capacity}) — New {fmtUsd(item.pricing.new)}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">Manufacturer Curve</span>
              <select
                value={brand}
                onChange={(e) => setBrand(e.target.value as EquipmentBrandId)}
                className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
              >
                {EQUIPMENT_BRAND_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {EQUIPMENT_BRAND_PROFILES[id].label} ({EQUIPMENT_BRAND_PROFILES[id].usefulLife}-yr life)
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">Machine Type</span>
              <select
                value={machineType}
                onChange={(e) => {
                  const next = e.target.value as FixOrReplaceMachineType;
                  setMachineType(next);
                  setDailyRevenueUsd(MACHINE_TYPE_DEFAULTS[next].defaultDailyRevenueUsd);
                }}
                className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#C8A661]"
              >
                <option value="washer">Commercial Washer</option>
                <option value="dryer">Commercial Dryer</option>
                <option value="stack">Stack / Combo Unit</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">Repair Quote (Parts + Labor $)</span>
              <input
                type="number"
                min={0}
                max={25000}
                step={25}
                value={repairCostUsd}
                onChange={(e) => setRepairCostUsd(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#C8A661]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">New Replacement + Install ($)</span>
              <input
                type="number"
                min={500}
                max={65000}
                step={100}
                value={replacementCostUsd}
                onChange={(e) => setReplacementCostUsd(Math.max(500, Number(e.target.value) || 500))}
                className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#C8A661]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">Machine Age (Years)</span>
              <input
                type="number"
                min={0}
                max={28}
                value={machineAgeYears}
                onChange={(e) =>
                  setMachineAgeYears(Math.max(0, Math.min(28, Number(e.target.value) || 0)))
                }
                className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#C8A661]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">
                Daily Revenue / Machine ($/day)
              </span>
              <input
                type="number"
                min={0}
                max={250}
                step={2}
                value={dailyRevenueUsd}
                onChange={(e) => setDailyRevenueUsd(Math.max(0, Number(e.target.value) || 0))}
                className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#C8A661]"
              />
              <span className="text-[11px] text-slate-500">
                Typical U.S. range: $14–$20 dryer, $20–$42 washer
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="wbh-health-slider" className="font-medium text-slate-300">
                  Mechanical Health Score
                </label>
                <span className="font-mono font-bold text-[#E5C989]">{healthScore}/100</span>
              </div>
              <input
                id="wbh-health-slider"
                type="range"
                min={10}
                max={100}
                step={2}
                value={healthScore}
                onChange={(e) => setHealthScore(Number(e.target.value))}
                className="w-full accent-[#C8A661]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="wbh-ext-slider" className="font-medium text-slate-300">
                  Expected Life Extension
                </label>
                <span className="font-mono font-bold text-[#2BB5B2]">
                  {expectedRepairExtensionMonths} months
                </span>
              </div>
              <input
                id="wbh-ext-slider"
                type="range"
                min={6}
                max={60}
                step={3}
                value={expectedRepairExtensionMonths}
                onChange={(e) => setExpectedRepairExtensionMonths(Number(e.target.value))}
                className="w-full accent-[#2BB5B2]"
              />
            </div>
          </div>

          <div className="pt-1">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Last 30-Day Parts Spend on This Machine ($)
                </span>
                <span
                  className={`font-mono font-bold ${
                    partsSpendLast30DaysUsd > 500 ? 'text-red-400' : 'text-slate-400'
                  }`}
                >
                  {partsSpendLast30DaysUsd > 500 ? '>$500 Predictive Alert' : 'Alert >$500/30d'}
                </span>
              </div>
              <input
                type="number"
                min={0}
                max={15000}
                step={25}
                value={partsSpendLast30DaysUsd}
                onChange={(e) =>
                  setPartsSpendLast30DaysUsd(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full min-h-[42px] rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#C8A661]"
              />
            </label>
          </div>
        </div>

        {/* Decision Readout */}
        <div className="lg:col-span-6 space-y-4">
          <div className={`rounded-xl border p-4 space-y-2 ${verdictStyle}`}>
            <div className="flex items-start gap-2.5">
              {result.verdict === 'repair' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-1">
                <div className="text-base font-extrabold text-white">{result.headline}</div>
                <p className="text-xs text-slate-200 leading-relaxed">{result.rationale}</p>
              </div>
            </div>
          </div>

          {/* Predictive Maintenance Health Score & 25% / 50% FMV Threshold Gauge */}
          <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80 text-xs">
              <span className="text-slate-300 font-semibold">
                Predictive Maintenance Health Score
              </span>
              <span
                className={`font-mono font-extrabold ${
                  result.predictiveMaintenanceHealthScore < 45 || result.exceeds500PartsSpend30d
                    ? 'text-red-400'
                    : result.predictiveMaintenanceHealthScore < 68 || result.exceeds25PercentFmvThreshold
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }`}
              >
                {result.predictiveMaintenanceHealthScore}/100
                {result.exceeds500PartsSpend30d ? ' · >$500/30d Parts Alert' : ''}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-semibold">
                Repair vs. Depreciated Unit FMV ({fmtUsd(result.estimatedUnitFmvUsd)})
              </span>
              <span
                className={`font-mono font-extrabold ${
                  result.repairToFmvPercent >= 50
                    ? 'text-red-400'
                    : result.exceeds25PercentFmvThreshold
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }`}
              >
                {result.repairToFmvPercent}% of FMV (25% cap: {fmtUsd(result.twentyFivePercentFmvCapUsd)})
              </span>
            </div>
            <div className="relative h-2.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  result.repairToFmvPercent >= 50
                    ? 'bg-red-500'
                    : result.exceeds25PercentFmvThreshold
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${fmvBarPct}%` }}
              />
              <div
                title="25% FMV Fix-vs-Replace Review Threshold"
                className="absolute top-0 bottom-0 left-1/4 w-0.5 bg-amber-300/90"
              />
              <div
                title="50% Hard Replace Threshold"
                className="absolute top-0 bottom-0 left-1/2 w-0.5 bg-white/80"
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-slate-500">
              <span>0%</span>
              <span className="text-amber-300/90">25% FMV Flag</span>
              <span>50% Hard Cap</span>
              <span>100%+</span>
            </div>
          </div>

          {/* Apples-to-Apples Annualized Cost Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Wrench className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                <span>Annualized Repair TCO</span>
              </div>
              <div className="text-2xl font-extrabold font-mono tabular-nums text-white">
                {fmtUsd(result.annualizedRepairCostUsd)}
                <span className="text-xs text-slate-400 font-normal">/yr</span>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Upfront: {fmtUsd(result.totalRepairOutlayUsd)} (incl. {fmtUsd(result.repairDowntimeLossUsd)} net downtime)
              </div>
            </div>

            <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <DollarSign className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Annualized Replace TCO</span>
              </div>
              <div className="text-2xl font-extrabold font-mono tabular-nums text-[#E5C989]">
                {fmtUsd(result.annualizedReplaceCostUsd)}
                <span className="text-xs text-slate-400 font-normal">/yr</span>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Net CapEx: {fmtUsd(result.totalReplaceOutlayUsd)} (after {fmtUsd(result.salvageCreditUsd)} salvage)
              </div>
            </div>
          </div>

          {/* Compact Secondary Metrics */}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-lg bg-[#07101F] border border-slate-800 p-3 space-y-0.5">
              <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
                <Clock className="w-3 h-3" aria-hidden="true" />
                <span>Eff. Life Left</span>
              </div>
              <div className="text-sm font-mono font-extrabold text-white">
                {result.effectiveRemainingYears.toFixed(1)} yrs
              </div>
            </div>
            <div className="rounded-lg bg-[#07101F] border border-slate-800 p-3 space-y-0.5">
              <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
                <TrendingDown className="w-3 h-3" aria-hidden="true" />
                <span>Utility Gain</span>
              </div>
              <div className="text-sm font-mono font-extrabold text-emerald-300">
                {fmtUsd(result.annualUtilitySavingsUsd)}/yr
              </div>
            </div>
            <div className="rounded-lg bg-[#07101F] border border-slate-800 p-3 space-y-0.5">
              <div className="text-[11px] text-slate-400">Replace Payback</div>
              <div className="text-sm font-mono font-extrabold text-[#E5C989]">
                {result.replacementPaybackMonths !== null
                  ? `${result.replacementPaybackMonths} mo`
                  : 'Repair Favored'}
              </div>
            </div>
          </div>

          {/* Action Routing */}
          <div className="rounded-xl bg-[#0F1B33] border border-[#C8A661]/35 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-200 font-semibold">
              {result.verdict === 'replace'
                ? 'Price replacement equipment or 100% commercial retool financing:'
                : 'Order OEM replacement parts or benchmark fleet replacement:'}
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={AADVANTAGE_DISTRIBUTOR_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <span>
                  {result.verdict === 'replace'
                    ? 'Get Replacement Quote (AAdvantage)'
                    : 'Order OEM Parts (AAdvantage)'}
                </span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <a
                href={
                  result.verdict === 'replace'
                    ? oemResource.distributorLocatorUrl
                    : oemResource.partsPortalUrl
                }
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-[#0A1628] hover:border-[#2BB5B2] border border-slate-700 text-xs font-bold text-slate-200 hover:text-white inline-flex items-center gap-1.5"
              >
                <span>
                  {result.verdict === 'replace'
                    ? `${oemResource.brandLabel} Locator`
                    : `${oemResource.brandLabel} Catalog`}
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => onNavigate('/funding')}
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-[#0A1628] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-white inline-flex items-center gap-1"
              >
                <span>Retool Financing</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {shouldShowServiceGuyIntake({
            repairCostUsd,
            repairToFmvPercent: result.repairToFmvPercent,
            verdict: result.verdict,
            agingUnitCount,
          }) && (
            <GrandStageIntakeLink
              source="service_guy"
              tone="dark"
              address={syncedLocation?.address || simProInput.propertyLabel || undefined}
              rev={
                simProInput.monthlyGrossRevenue > 0
                  ? simProInput.monthlyGrossRevenue * 12
                  : undefined
              }
              cleanbi={syncedLocation?.score ?? syncedLocation?.grade ?? undefined}
              showCaption
              className="px-1 pt-0.5"
              testId="service-guy-grand-stage-intake"
            />
          )}
        </div>
      </div>
    </section>
  );
}
