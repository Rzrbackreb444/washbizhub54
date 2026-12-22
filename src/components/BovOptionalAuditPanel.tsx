import { CheckCircle2, AlertCircle, Droplets, FileText, Building2, Wrench, CreditCard, Clock, Camera } from 'lucide-react';
import type {
  BovEquipmentAgeBand,
  BovLeaseTermBand,
  BovOptionalAuditInputs,
  BovUnderwritingMode,
  BovValuationInput,
} from '../engines/bov-valuation-engine';

export interface BovOptionalAuditPanelProps {
  input: BovValuationInput;
  underwritingMode: BovUnderwritingMode;
  onPatchInput: <K extends keyof BovValuationInput>(key: K, value: BovValuationInput[K]) => void;
  onPatchOptional: (patch: Partial<BovOptionalAuditInputs>) => void;
}

const LEASE_OPTIONS: readonly { value: BovLeaseTermBand; label: string }[] = [
  { value: 'under_7', label: '< 7 yrs' },
  { value: '7_10', label: '7–10 yrs' },
  { value: '10_15', label: '10–15 yrs' },
  { value: '15_plus', label: '15+ yrs' },
];

const EQUIP_AGE_OPTIONS: readonly { value: BovEquipmentAgeBand; label: string }[] = [
  { value: '0_4', label: '0–4 yrs' },
  { value: '5_9', label: '5–9 yrs' },
  { value: '10_14', label: '10–14 yrs' },
  { value: '15_plus', label: '15+ yrs' },
];

function parseCurrency(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function parseOptionalInt(raw: string): number | undefined {
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (!cleaned) return undefined;
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseOptionalFloat(raw: string): number | undefined {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return undefined;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export default function BovOptionalAuditPanel({
  input,
  underwritingMode,
  onPatchInput,
  onPatchOptional,
}: BovOptionalAuditPanelProps) {
  const opt = input.optionalAuditInputs ?? {};
  const isCleanExit = underwritingMode === 'business_and_building_clean_exit';

  const hasWater =
    (input.monthlyWaterCcf ?? 0) > 0 ||
    (opt.waterGallonsMonthly ?? 0) > 0 ||
    (opt.waterSewerBillMonthly ?? 0) > 0;
  const hasPnlTax = (input.taxReturnGrossAnnual ?? 0) > 0 || Boolean(opt.pnlProvided);
  const hasLeaseOrBldg = isCleanExit
    ? (opt.buildingAgeYears ?? 0) > 0 ||
      Boolean(opt.roofHvacNotes?.trim()) ||
      Boolean(opt.lotParkingNotes?.trim()) ||
      (input.buildingAppraisedValue ?? 0) > 0
    : Boolean(input.leaseTermConfirmed) ||
      Boolean(opt.leaseOptionsSummary?.trim()) ||
      (opt.nnnAnnual ?? 0) > 0;
  const hasMachines =
    (input.totalMachines ?? 0) > 0 ||
    Boolean(opt.machineAuditProvided) ||
    Boolean(opt.machineSerialsProvided);
  const hasCard = (input.cardProcessorAnnualDeposits ?? 0) > 0;
  const hasOps =
    input.annualUtilities > 0 ||
    input.attendantPayrollAnnual > 0 ||
    input.ownerWeeklyHours > 0 ||
    (opt.attendedWeeklyHours ?? 0) > 0;
  const hasExtras =
    (input.averageWashVendUsd ?? 0) > 0 ||
    (opt.vendTurnsPerDay ?? 0) > 0 ||
    (opt.wdfAnnualRevenue ?? 0) > 0 ||
    (opt.debtPayoffUsd ?? 0) > 0 ||
    Boolean(opt.sellerFinancingNotes?.trim()) ||
    (opt.photosCount ?? 0) > 0;

  const boxClass = (filled: boolean, highImpact = false) =>
    filled
      ? 'rounded-lg border border-emerald-300 bg-emerald-50/50 p-3 space-y-2 transition-colors'
      : highImpact
        ? 'rounded-lg border border-red-300/90 bg-red-50/60 p-3 space-y-2 transition-colors'
        : 'rounded-lg border border-amber-300/90 bg-amber-50/60 p-3 space-y-2 transition-colors';

  const statusBadge = (filled: boolean, pts: number, highImpact = false) =>
    filled ? (
      <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        Provided (+{pts}%)
      </span>
    ) : (
      <span
        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold border ${
          highImpact
            ? 'bg-red-100 text-red-800 border-red-300'
            : 'bg-amber-100 text-amber-900 border-amber-300'
        }`}
      >
        <AlertCircle className="w-3 h-3" aria-hidden="true" />
        Not provided · +{pts}%
      </span>
    );

  return (
    <div
      data-testid="bov-optional-audit-boxes"
      className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <h3 className="text-sm font-extrabold text-[#0A1628]">
            Optional Verification Boxes (Never Required)
          </h3>
          <p className="text-[11px] text-slate-500">
            Blank boxes stay &ldquo;Not provided&rdquo; — never invented. Add what you have to raise confidence.
          </p>
        </div>
      </div>

      {/* 1. Water / Sewer Bills + Gallons (+12%) */}
      <div className={boxClass(hasWater, true)} data-testid="opt-box-water">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Droplets className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
            <span>Water / Sewer Bills &amp; Metered Usage</span>
          </span>
          {statusBadge(hasWater, 12, true)}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Water/Sewer $/mo</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Not provided"
              value={opt.waterSewerBillMonthly ? opt.waterSewerBillMonthly.toLocaleString('en-US') : ''}
              onChange={(e) => {
                const v = parseCurrency(e.target.value);
                onPatchOptional({ waterSewerBillMonthly: v > 0 ? v : undefined });
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Metered Gal/mo</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Not provided"
              value={opt.waterGallonsMonthly ? opt.waterGallonsMonthly.toLocaleString('en-US') : ''}
              onChange={(e) => {
                const v = parseCurrency(e.target.value);
                onPatchOptional({ waterGallonsMonthly: v > 0 ? Math.round(v) : undefined });
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Or CCF/mo (748 gal)</span>
            <input
              type="number"
              min={0}
              placeholder="Not provided"
              value={input.monthlyWaterCcf && input.monthlyWaterCcf > 0 ? input.monthlyWaterCcf : ''}
              onChange={(e) => onPatchInput('monthlyWaterCcf', parseOptionalFloat(e.target.value))}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
        </div>
      </div>

      {/* 2. P&L / Tax Returns (+10%) */}
      <div className={boxClass(hasPnlTax, true)} data-testid="opt-box-pnl-tax">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <FileText className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
            <span>P&amp;L Statements / IRS Tax Returns</span>
          </span>
          {statusBadge(hasPnlTax, 10, true)}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">IRS Tax Return Gross ($/yr)</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Not provided"
              value={input.taxReturnGrossAnnual ? input.taxReturnGrossAnnual.toLocaleString('en-US') : ''}
              onChange={(e) => {
                const v = parseCurrency(e.target.value);
                onPatchInput('taxReturnGrossAnnual', v > 0 ? v : undefined);
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="flex items-center gap-2 pt-3 text-[11px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(opt.pnlProvided)}
              onChange={(e) => onPatchOptional({ pnlProvided: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 accent-[#0A1628]"
            />
            <span>CPA P&amp;L / Tax returns reviewed</span>
          </label>
        </div>
      </div>

      {/* 3. Lease Proof OR Building Proof (+8%) */}
      <div className={boxClass(hasLeaseOrBldg)} data-testid="opt-box-lease-building">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Building2 className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>
              {isCleanExit
                ? 'Building Age, Roof / HVAC, Lot & Parking'
                : 'Lease Years, Renewal Options & NNN'}
            </span>
          </span>
          {statusBadge(hasLeaseOrBldg, 8)}
        </div>

        {isCleanExit ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">Building Age (yrs)</span>
              <input
                type="number"
                min={0}
                placeholder="Not provided"
                value={opt.buildingAgeYears ?? ''}
                onChange={(e) => onPatchOptional({ buildingAgeYears: parseOptionalInt(e.target.value) })}
                className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">Roof / HVAC Condition</span>
              <input
                type="text"
                placeholder="Not provided"
                value={opt.roofHvacNotes ?? ''}
                onChange={(e) => onPatchOptional({ roofHvacNotes: e.target.value || undefined })}
                className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628] placeholder:text-slate-400"
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">Lot / Parking Spaces</span>
              <input
                type="text"
                placeholder="Not provided"
                value={opt.lotParkingNotes ?? ''}
                onChange={(e) => onPatchOptional({ lotParkingNotes: e.target.value || undefined })}
                className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628] placeholder:text-slate-400"
              />
            </label>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-1.5">
              {LEASE_OPTIONS.map((lo) => {
                const active = Boolean(input.leaseTermConfirmed) && input.leaseTermBand === lo.value;
                return (
                  <button
                    key={lo.value}
                    type="button"
                    data-testid={`opt-lease-${lo.value}`}
                    onClick={() => onPatchInput('leaseTermBand', lo.value)}
                    className={`py-1.5 px-1.5 rounded text-[11px] font-bold border cursor-pointer ${
                      active
                        ? 'bg-[#0A1628] text-white border-[#0A1628]'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-[#C8A661]'
                    }`}
                  >
                    {lo.label}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Renewal Options</span>
                <input
                  type="text"
                  placeholder="Not provided (e.g. 2x5 yr)"
                  value={opt.leaseOptionsSummary ?? ''}
                  onChange={(e) => onPatchOptional({ leaseOptionsSummary: e.target.value || undefined })}
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628] placeholder:text-slate-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Annual NNN / CAM ($/yr)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Not provided"
                  value={opt.nnnAnnual ? opt.nnnAnnual.toLocaleString('en-US') : ''}
                  onChange={(e) => {
                    const v = parseCurrency(e.target.value);
                    onPatchOptional({ nnnAnnual: v > 0 ? v : undefined });
                  }}
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 4. Machine Count, Age & Serials (+6%) */}
      <div className={boxClass(hasMachines)} data-testid="opt-box-machines">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Wrench className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Machine Count, Fleet Age &amp; Serials</span>
          </span>
          {statusBadge(hasMachines, 6)}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Machine Count</span>
            <input
              type="number"
              min={0}
              max={300}
              placeholder="Not provided"
              value={input.totalMachines && input.totalMachines > 0 ? input.totalMachines : ''}
              onChange={(e) => {
                const n = parseOptionalInt(e.target.value);
                onPatchInput('totalMachines', n);
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <div className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Fleet Age</span>
            <select
              value={hasMachines ? input.equipmentAgeBand : ''}
              onChange={(e) => {
                if (e.target.value) {
                  onPatchInput('equipmentAgeBand', e.target.value as BovEquipmentAgeBand);
                }
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628]"
            >
              <option value="">Not provided</option>
              {EQUIP_AGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 pt-3 text-[11px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(opt.machineSerialsProvided)}
              onChange={(e) => onPatchOptional({ machineSerialsProvided: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 accent-[#0A1628]"
            />
            <span>Serial plates logged</span>
          </label>
        </div>
      </div>

      {/* 5. Card / App Revenue (+5%) */}
      <div className={boxClass(hasCard)} data-testid="opt-box-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <CreditCard className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Card / App Processor Revenue (Nayax / CCI)</span>
          </span>
          {statusBadge(hasCard, 5)}
        </div>
        <input
          type="text"
          inputMode="numeric"
          placeholder="Not provided — enter annual card/app deposits ($/yr)"
          value={input.cardProcessorAnnualDeposits ? input.cardProcessorAnnualDeposits.toLocaleString('en-US') : ''}
          onChange={(e) => {
            const v = parseCurrency(e.target.value);
            onPatchInput('cardProcessorAnnualDeposits', v > 0 ? v : undefined);
          }}
          className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
        />
      </div>

      {/* 6. Utilities, Payroll, Owner Hours & Attended Hours (+5%) */}
      <div className={boxClass(hasOps)} data-testid="opt-box-ops">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Clock className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Utilities, Payroll, Owner &amp; Attended Hours</span>
          </span>
          {statusBadge(hasOps, 5)}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Utilities ($/yr)</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Not provided"
              value={input.annualUtilities > 0 ? input.annualUtilities.toLocaleString('en-US') : ''}
              onChange={(e) => onPatchInput('annualUtilities', parseCurrency(e.target.value))}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Payroll ($/yr)</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Not provided"
              value={input.attendantPayrollAnnual > 0 ? input.attendantPayrollAnnual.toLocaleString('en-US') : ''}
              onChange={(e) => onPatchInput('attendantPayrollAnnual', parseCurrency(e.target.value))}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Owner hrs/wk</span>
            <input
              type="number"
              min={0}
              max={80}
              placeholder="Not provided"
              value={input.ownerWeeklyHours > 0 ? input.ownerWeeklyHours : ''}
              onChange={(e) => {
                const n = parseOptionalInt(e.target.value) ?? 0;
                onPatchInput('ownerWeeklyHours', n);
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Attended hrs/wk</span>
            <input
              type="number"
              min={0}
              max={168}
              placeholder="Not provided"
              value={opt.attendedWeeklyHours ?? ''}
              onChange={(e) => onPatchOptional({ attendedWeeklyHours: parseOptionalInt(e.target.value) })}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
        </div>
      </div>

      {/* 7. Vend Prices, Turns, WDF, Debt Payoff, Seller Financing & Photos (+4%) */}
      <div className={boxClass(hasExtras)} data-testid="opt-box-extras">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Camera className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Vend Prices, Turns, WDF, Debt Payoff &amp; Photos</span>
          </span>
          {statusBadge(hasExtras, 4)}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Avg Wash Vend ($)</span>
            <input
              type="number"
              step="0.25"
              min={0}
              placeholder="Not provided"
              value={input.averageWashVendUsd && input.averageWashVendUsd > 0 ? input.averageWashVendUsd : ''}
              onChange={(e) => onPatchInput('averageWashVendUsd', parseOptionalFloat(e.target.value))}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Turns/Day (TPD)</span>
            <input
              type="number"
              step="0.1"
              min={0}
              placeholder="Not provided"
              value={opt.vendTurnsPerDay ?? ''}
              onChange={(e) => onPatchOptional({ vendTurnsPerDay: parseOptionalFloat(e.target.value) })}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">WDF Revenue ($/yr)</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Not provided"
              value={opt.wdfAnnualRevenue ? opt.wdfAnnualRevenue.toLocaleString('en-US') : ''}
              onChange={(e) => {
                const v = parseCurrency(e.target.value);
                onPatchOptional({ wdfAnnualRevenue: v > 0 ? v : undefined });
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Debt Payoff ($)</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Not provided"
              value={opt.debtPayoffUsd ? opt.debtPayoffUsd.toLocaleString('en-US') : ''}
              onChange={(e) => {
                const v = parseCurrency(e.target.value);
                onPatchOptional({ debtPayoffUsd: v > 0 ? v : undefined });
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Seller Financing</span>
            <input
              type="text"
              placeholder="Not provided"
              value={opt.sellerFinancingNotes ?? ''}
              onChange={(e) => onPatchOptional({ sellerFinancingNotes: e.target.value || undefined })}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628] placeholder:text-slate-400"
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Store Photos (#)</span>
            <input
              type="number"
              min={0}
              placeholder="Not provided"
              value={opt.photosCount ?? ''}
              onChange={(e) => onPatchOptional({ photosCount: parseOptionalInt(e.target.value) })}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
