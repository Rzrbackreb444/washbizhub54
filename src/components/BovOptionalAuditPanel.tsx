import {
  CheckCircle2,
  AlertCircle,
  Droplets,
  FileText,
  Building2,
  Wrench,
  CreditCard,
  Clock,
  Camera,
  Hammer,
} from 'lucide-react';
import type {
  BovConfidenceBoxCredit,
  BovEquipmentAgeBand,
  BovLeaseTermBand,
  BovOptionalAuditInputs,
  BovUnderwritingMode,
  BovValuationInput,
} from '../engines/bov-valuation-engine';
import { EditableNumericInput } from './EditableNumericInput';

export interface BovOptionalAuditPanelProps {
  input: BovValuationInput;
  underwritingMode: BovUnderwritingMode;
  boxCredits?: Record<string, BovConfidenceBoxCredit>;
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

export default function BovOptionalAuditPanel({
  input,
  underwritingMode,
  boxCredits,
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
      (opt.exactLeaseYearsRemaining ?? 0) > 0 ||
      Boolean(opt.leaseOptionsSummary?.trim()) ||
      (opt.nnnAnnual ?? 0) > 0;
  const hasFleetAgeConfirmed =
    Boolean(input.equipmentAgeConfirmed) ||
    (opt.newMachinesCount ?? 0) > 0 ||
    (opt.olderMachinesCount ?? 0) > 0 ||
    (opt.olderDryersCount ?? 0) > 0 ||
    (opt.olderWashersCount ?? 0) > 0;
  const hasMachines =
    (input.totalMachines ?? 0) > 0 &&
    (hasFleetAgeConfirmed ||
      Boolean(opt.machineAuditProvided) ||
      Boolean(opt.machineSerialsProvided));
  const hasRemodel = (opt.recentRemodelCostUsd ?? 0) > 0;
  const hasCard = (input.cardProcessorAnnualDeposits ?? 0) > 0;
  const hasOps =
    input.annualUtilities > 0 ||
    input.attendantPayrollAnnual > 0 ||
    (opt.annualInsuranceUsd ?? 0) > 0 ||
    (opt.annualMaintenanceUsd ?? 0) > 0 ||
    (opt.annualCardFeesUsd ?? 0) > 0 ||
    (Boolean(input.ownerInvolvementConfirmed) && input.ownerWeeklyHours >= 0) ||
    (opt.attendedWeeklyHours ?? 0) > 0;
  const hasExtras =
    (input.averageWashVendUsd ?? 0) > 0 ||
    (opt.vendTurnsPerDay ?? 0) > 0 ||
    (opt.wdfAnnualRevenue ?? 0) > 0 ||
    typeof opt.offersWdf === 'boolean' ||
    typeof opt.downMachinesCount === 'number' ||
    typeof opt.topLoadersCount === 'number' ||
    (opt.debtPayoffUsd ?? 0) > 0 ||
    Boolean(opt.sellerFinancingNotes?.trim()) ||
    (opt.photosCount ?? 0) > 0;

  const boxClass = (filled: boolean, highImpact = false, credit?: BovConfidenceBoxCredit) => {
    if (credit) {
      if (credit.tier === 'verified') {
        return 'rounded-lg border border-emerald-300 bg-emerald-50/50 p-3 space-y-2 transition-colors';
      }
      if (credit.tier === 'self_typed' || credit.tier === 'partial') {
        return 'rounded-lg border border-sky-300 bg-sky-50/50 p-3 space-y-2 transition-colors';
      }
    }
    return filled
      ? 'rounded-lg border border-emerald-300 bg-emerald-50/50 p-3 space-y-2 transition-colors'
      : highImpact
        ? 'rounded-lg border border-red-300/90 bg-red-50/60 p-3 space-y-2 transition-colors'
        : 'rounded-lg border border-amber-300/90 bg-amber-50/60 p-3 space-y-2 transition-colors';
  };

  const statusBadge = (
    filled: boolean,
    pts: number,
    highImpact = false,
    partialNote?: string,
    credit?: BovConfidenceBoxCredit
  ) => {
    if (credit) {
      if (credit.tier === 'verified') {
        return (
          <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
            {credit.statusLabel}
          </span>
        );
      }
      if (credit.tier === 'self_typed' || credit.tier === 'partial') {
        return (
          <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold bg-sky-100 text-sky-900 border border-sky-300">
            <AlertCircle className="w-3 h-3" aria-hidden="true" />
            {credit.statusLabel}
          </span>
        );
      }
      return (
        <span
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold border ${
            highImpact
              ? 'bg-red-100 text-red-800 border-red-300'
              : 'bg-amber-100 text-amber-900 border-amber-300'
          }`}
        >
          <AlertCircle className="w-3 h-3" aria-hidden="true" />
          Not provided · +{credit.maxPts}%
        </span>
      );
    }
    return filled ? (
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
        {partialNote ? `${partialNote} · +${pts}%` : `Not provided · +${pts}%`}
      </span>
    );
  };

  const inputCls =
    'w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:font-sans placeholder:text-slate-400';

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
            Red/amber boxes stay &ldquo;Not provided&rdquo; — nothing is ever auto-filled or invented. Add what you have to raise confidence.
          </p>
        </div>
      </div>

      {/* 1. Water / Sewer Bills + Gallons (+12%) */}
      <div className={boxClass(hasWater, true, boxCredits?.water_bills)} data-testid="opt-box-water">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Droplets className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
            <span>Water / Sewer Bills &amp; Metered Usage</span>
          </span>
          {statusBadge(hasWater, 12, true, undefined, boxCredits?.water_bills)}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Water/Sewer $/mo</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={opt.waterSewerBillMonthly ?? null}
              onValueChange={(v) =>
                onPatchOptional({ waterSewerBillMonthly: v && v > 0 ? v : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Metered Gal/mo</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={opt.waterGallonsMonthly ?? null}
              onValueChange={(v) =>
                onPatchOptional({ waterGallonsMonthly: v && v > 0 ? Math.round(v) : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Or CCF/mo (748 gal)</span>
            <EditableNumericInput
              allowDecimal
              placeholder="Not provided"
              value={input.monthlyWaterCcf && input.monthlyWaterCcf > 0 ? input.monthlyWaterCcf : null}
              onValueChange={(v) => onPatchInput('monthlyWaterCcf', v && v > 0 ? v : undefined)}
              className={inputCls}
            />
          </label>
        </div>
      </div>

      {/* 2. P&L / Tax Returns (+10%) */}
      <div className={boxClass(hasPnlTax, true, boxCredits?.pnl_tax)} data-testid="opt-box-pnl-tax">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <FileText className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
            <span>P&amp;L Statements / IRS Tax Returns</span>
          </span>
          {statusBadge(hasPnlTax, 10, true, undefined, boxCredits?.pnl_tax)}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">IRS Tax Return Gross ($/yr)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={input.taxReturnGrossAnnual ?? null}
              onValueChange={(v) => onPatchInput('taxReturnGrossAnnual', v && v > 0 ? v : undefined)}
              className={inputCls}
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

      {/* 3. Lease Proof (Lender-Grade) OR Building Proof (+8%) */}
      <div className={boxClass(hasLeaseOrBldg, !isCleanExit, boxCredits?.lease_building_docs)} data-testid="opt-box-lease-building">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Building2 className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>
              {isCleanExit
                ? 'Building Age, Roof / HVAC, Lot & Parking'
                : 'Lender-Grade Lease Terms (Years, Options, Assignability)'}
            </span>
          </span>
          {statusBadge(hasLeaseOrBldg, 8, !isCleanExit, undefined, boxCredits?.lease_building_docs)}
        </div>

        {isCleanExit ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">Building Age (yrs)</span>
              <EditableNumericInput
                placeholder="Not provided"
                value={opt.buildingAgeYears ?? null}
                onValueChange={(v) =>
                  onPatchOptional({ buildingAgeYears: v && v > 0 ? Math.round(v) : undefined })
                }
                className={inputCls}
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Exact Yrs Left</span>
                <EditableNumericInput
                  allowDecimal
                  maxVal={50}
                  placeholder="Not provided"
                  value={opt.exactLeaseYearsRemaining ?? null}
                  onValueChange={(v) => {
                    onPatchOptional({ exactLeaseYearsRemaining: v && v > 0 ? v : undefined });
                    if (v && v > 0) {
                      const optCount = opt.leaseOptionCount ?? 0;
                      const yrsEach = optCount > 0 ? (opt.leaseOptionYearsEach ?? 5) : 0;
                      const totalRunway = v + optCount * yrsEach;
                      const band: BovLeaseTermBand =
                        v >= 15
                          ? '15_plus'
                          : v >= 10 || totalRunway >= 10
                            ? '10_15'
                            : totalRunway >= 7
                              ? '7_10'
                              : 'under_7';
                      onPatchInput('leaseTermBand', band);
                    }
                  }}
                  className={inputCls}
                />
              </label>
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Options (#)</span>
                <EditableNumericInput
                  maxVal={10}
                  placeholder="e.g. 2"
                  value={opt.leaseOptionCount ?? null}
                  onValueChange={(v) => {
                    const nextCount = v !== null && v >= 0 ? Math.round(v) : undefined;
                    onPatchOptional({ leaseOptionCount: nextCount });
                    if (opt.exactLeaseYearsRemaining && opt.exactLeaseYearsRemaining > 0) {
                      const base = opt.exactLeaseYearsRemaining;
                      const optCount = nextCount ?? 0;
                      const yrsEach = optCount > 0 ? (opt.leaseOptionYearsEach ?? 5) : 0;
                      const totalRunway = base + optCount * yrsEach;
                      const band: BovLeaseTermBand =
                        base >= 15
                          ? '15_plus'
                          : base >= 10 || totalRunway >= 10
                            ? '10_15'
                            : totalRunway >= 7
                              ? '7_10'
                              : 'under_7';
                      onPatchInput('leaseTermBand', band);
                    }
                  }}
                  className={inputCls}
                />
              </label>
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Yrs / Option</span>
                <EditableNumericInput
                  maxVal={20}
                  placeholder="Default 5 if blank"
                  value={opt.leaseOptionYearsEach ?? null}
                  onValueChange={(v) => {
                    const nextYrs = v && v > 0 ? Math.round(v) : undefined;
                    onPatchOptional({ leaseOptionYearsEach: nextYrs });
                    if (opt.exactLeaseYearsRemaining && opt.exactLeaseYearsRemaining > 0) {
                      const base = opt.exactLeaseYearsRemaining;
                      const optCount = opt.leaseOptionCount ?? 0;
                      const yrsEach = optCount > 0 ? (nextYrs ?? 5) : 0;
                      const totalRunway = base + optCount * yrsEach;
                      const band: BovLeaseTermBand =
                        base >= 15
                          ? '15_plus'
                          : base >= 10 || totalRunway >= 10
                            ? '10_15'
                            : totalRunway >= 7
                              ? '7_10'
                              : 'under_7';
                      onPatchInput('leaseTermBand', band);
                    }
                  }}
                  className={inputCls}
                />
              </label>
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Escalation %/yr</span>
                <EditableNumericInput
                  allowDecimal
                  maxVal={15}
                  placeholder="e.g. 3"
                  value={opt.leaseEscalationPct ?? null}
                  onValueChange={(v) =>
                    onPatchOptional({ leaseEscalationPct: v !== null && v >= 0 ? v : undefined })
                  }
                  className={inputCls}
                />
              </label>
            </div>
            {typeof opt.leaseOptionCount === 'number' &&
              opt.leaseOptionCount > 0 &&
              !(typeof opt.leaseOptionYearsEach === 'number' && opt.leaseOptionYearsEach > 0) && (
                <div
                  data-testid="lease-option-years-assumed-notice"
                  className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900"
                >
                  <span className="font-bold uppercase tracking-wide text-amber-800 mr-1.5">
                    ASSUMED:
                  </span>
                  {opt.leaseOptionCount} renewal {opt.leaseOptionCount === 1 ? 'option' : 'options'} defaulted to{' '}
                  <strong>5 years per option</strong> ({opt.leaseOptionCount} × 5 yrs) because Yrs / Option is blank.
                  Enter the exact option length from the lease to override.
                </div>
              )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Lease Type</span>
                <select
                  value={opt.leaseType ?? 'unknown'}
                  onChange={(e) =>
                    onPatchOptional({
                      leaseType: e.target.value as BovOptionalAuditInputs['leaseType'],
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628]"
                >
                  <option value="unknown">Not provided</option>
                  <option value="nnn">NNN (Triple Net)</option>
                  <option value="modified_gross">Modified Gross</option>
                  <option value="gross">Full Service Gross</option>
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Assignable to Buyer?</span>
                <select
                  value={opt.leaseAssignable ?? 'unknown'}
                  onChange={(e) =>
                    onPatchOptional({
                      leaseAssignable: e.target.value as BovOptionalAuditInputs['leaseAssignable'],
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628]"
                >
                  <option value="unknown">Not provided</option>
                  <option value="yes">Yes — assignable</option>
                  <option value="with_landlord_consent">Landlord consent (not unreasonably withheld)</option>
                  <option value="no">No — non-assignable</option>
                </select>
              </label>
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Annual NNN / CAM ($/yr)</span>
                <EditableNumericInput
                  formatCommas
                  placeholder="Not provided"
                  value={opt.nnnAnnual ?? null}
                  onValueChange={(v) => onPatchOptional({ nnnAnnual: v && v > 0 ? v : undefined })}
                  className={inputCls}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
              <label className="space-y-0.5">
                <span className="block text-[10px] font-semibold text-slate-600">Renewal Options Note</span>
                <input
                  type="text"
                  placeholder="Not provided (e.g. 2x5 yr options)"
                  value={opt.leaseOptionsSummary ?? ''}
                  onChange={(e) => onPatchOptional({ leaseOptionsSummary: e.target.value || undefined })}
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628] placeholder:text-slate-400"
                />
              </label>
              <label className="flex items-center gap-2 pt-3 text-[11px] font-semibold text-red-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={opt.leaseDemolitionClause === 'present'}
                  onChange={(e) => onPatchOptional({ leaseDemolitionClause: e.target.checked ? 'present' : 'none' })}
                  className="h-4 w-4 rounded border-slate-300 accent-red-700"
                />
                <span>Lease has demolition / redevelopment kick-out clause</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 4. Mixed Fleet: Machine Count, New vs. Older Mix, Extract Class & Recent Remodel (+6%) */}
      <div className={boxClass(hasMachines, true, boxCredits?.machine_audit)} data-testid="opt-box-machines">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Wrench className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
            <span>Machine Fleet (Mixed New vs. Older, Age, Extract &amp; Brands)</span>
          </span>
          {statusBadge(
            hasMachines,
            6,
            true,
            (input.totalMachines ?? 0) > 0 && !hasFleetAgeConfirmed ? 'Add fleet age' : undefined,
            boxCredits?.machine_audit
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Total Machines</span>
            <EditableNumericInput
              maxVal={300}
              placeholder="Not provided"
              value={input.totalMachines && input.totalMachines > 0 ? input.totalMachines : null}
              onValueChange={(v) =>
                onPatchInput('totalMachines', v && v > 0 ? Math.round(v) : undefined)
              }
              className={inputCls}
            />
          </label>
          <div className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Overall Fleet Age</span>
            <select
              value={input.equipmentAgeConfirmed ? input.equipmentAgeBand : ''}
              onChange={(e) => {
                if (e.target.value) {
                  onPatchInput('equipmentAgeBand', e.target.value as BovEquipmentAgeBand);
                }
              }}
              className={`w-full h-8 px-2 rounded border text-xs text-[#0A1628] ${
                input.equipmentAgeConfirmed
                  ? 'border-slate-300 bg-white'
                  : 'border-red-300 bg-white'
              }`}
            >
              <option value="">Not provided</option>
              {EQUIP_AGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">200G+ High-Spin %</span>
            <EditableNumericInput
              maxVal={100}
              emptyWhenZero={false}
              placeholder="Not provided"
              value={input.highSpeedMixConfirmed ? input.highSpeed200GMixPct : null}
              onValueChange={(v) => {
                if (v !== null) {
                  onPatchInput('highSpeed200GMixPct', Math.min(100, Math.max(0, Math.round(v))));
                }
              }}
              className={`${inputCls} ${input.highSpeedMixConfirmed ? '' : 'border-red-300'}`}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Brand Mix</span>
            <input
              type="text"
              placeholder="e.g. Speed Queen / Dexter"
              value={opt.equipmentBrandsSummary ?? ''}
              onChange={(e) => onPatchOptional({ equipmentBrandsSummary: e.target.value || undefined })}
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628] placeholder:text-slate-400"
            />
          </label>
        </div>

        {/* Mixed-Fleet Breakdown (e.g., 25 new + 6 older dryers + 5 older washers) */}
        <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
          <div className="text-[10px] font-bold text-slate-700">
            Mixed Fleet Breakdown (if you replaced part of the store — optional)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">New Machines (#)</span>
              <EditableNumericInput
                maxVal={300}
                placeholder="e.g. 25"
                value={opt.newMachinesCount ?? null}
                onValueChange={(v) =>
                  onPatchOptional({ newMachinesCount: v && v > 0 ? Math.round(v) : undefined })
                }
                className={inputCls}
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">New Age (yrs)</span>
              <EditableNumericInput
                allowDecimal
                maxVal={15}
                placeholder="e.g. 1.5"
                value={opt.newMachinesAgeYears ?? null}
                onValueChange={(v) =>
                  onPatchOptional({ newMachinesAgeYears: v !== null && v >= 0 ? v : undefined })
                }
                className={inputCls}
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">Older Washers (#)</span>
              <EditableNumericInput
                maxVal={300}
                placeholder="e.g. 5"
                value={opt.olderWashersCount ?? null}
                onValueChange={(v) =>
                  onPatchOptional({ olderWashersCount: v && v > 0 ? Math.round(v) : undefined })
                }
                className={inputCls}
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">Older Dryers (#)</span>
              <EditableNumericInput
                maxVal={300}
                placeholder="e.g. 6"
                value={opt.olderDryersCount ?? null}
                onValueChange={(v) =>
                  onPatchOptional({ olderDryersCount: v && v > 0 ? Math.round(v) : undefined })
                }
                className={inputCls}
              />
            </label>
            <label className="space-y-0.5">
              <span className="block text-[10px] font-semibold text-slate-600">Older Age (yrs)</span>
              <EditableNumericInput
                allowDecimal
                maxVal={35}
                placeholder="e.g. 12"
                value={opt.olderMachinesAgeYears ?? null}
                onValueChange={(v) =>
                  onPatchOptional({ olderMachinesAgeYears: v && v > 0 ? v : undefined })
                }
                className={inputCls}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 pt-1 text-[11px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(opt.machineSerialsProvided)}
              onChange={(e) => onPatchOptional({ machineSerialsProvided: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 accent-[#0A1628]"
            />
            <span>Machine serial plates / model schedule logged</span>
          </label>
        </div>
      </div>

      {/* 4B. Recent Store Remodel / CapEx */}
      <div className={boxClass(hasRemodel)} data-testid="opt-box-remodel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Hammer className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Recent Store Remodel / CapEx Investment</span>
          </span>
          <span className="text-[10px] font-mono text-slate-600">
            {hasRemodel ? 'Credited in multiple rationale' : 'Optional · credited if entered'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Remodel / Buildout Cost ($)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided (e.g. 80,000)"
              value={opt.recentRemodelCostUsd ?? null}
              onValueChange={(v) =>
                onPatchOptional({ recentRemodelCostUsd: v && v > 0 ? v : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Remodel Year</span>
            <EditableNumericInput
              maxVal={2030}
              placeholder="e.g. 2025"
              value={opt.recentRemodelYear ?? null}
              onValueChange={(v) =>
                onPatchOptional({ recentRemodelYear: v && v > 1990 ? Math.round(v) : undefined })
              }
              className={inputCls}
            />
          </label>
        </div>
      </div>

      {/* 5. Card / App Revenue (+5%) */}
      <div className={boxClass(hasCard, false, boxCredits?.card_app_revenue)} data-testid="opt-box-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <CreditCard className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Card / App Processor Revenue (Nayax / CCI)</span>
          </span>
          {statusBadge(hasCard, 5, false, undefined, boxCredits?.card_app_revenue)}
        </div>
        <EditableNumericInput
          formatCommas
          placeholder="Not provided — enter annual card/app deposits ($/yr)"
          value={input.cardProcessorAnnualDeposits ?? null}
          onValueChange={(v) => onPatchInput('cardProcessorAnnualDeposits', v && v > 0 ? v : undefined)}
          className={inputCls}
        />
      </div>

      {/* 6. Full Operating Cost Stack: Utilities, Payroll, Insurance, Maintenance, Card Fees & Hours (+5%) */}
      <div className={boxClass(hasOps, false, boxCredits?.utilities_payroll_hours)} data-testid="opt-box-ops">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Clock className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Operating Cost Stack (Utilities, Payroll, Insurance, Repairs, Hours)</span>
          </span>
          {statusBadge(hasOps, 5, false, undefined, boxCredits?.utilities_payroll_hours)}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Utilities ($/yr)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={input.annualUtilities > 0 ? input.annualUtilities : null}
              onValueChange={(v) => onPatchInput('annualUtilities', v && v > 0 ? v : 0)}
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Payroll ($/yr)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={input.attendantPayrollAnnual > 0 ? input.attendantPayrollAnnual : null}
              onValueChange={(v) => onPatchInput('attendantPayrollAnnual', v && v > 0 ? v : 0)}
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Insurance ($/yr)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={opt.annualInsuranceUsd ?? null}
              onValueChange={(v) =>
                onPatchOptional({ annualInsuranceUsd: v && v > 0 ? v : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Repairs/Maint ($/yr)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={opt.annualMaintenanceUsd ?? null}
              onValueChange={(v) =>
                onPatchOptional({ annualMaintenanceUsd: v && v > 0 ? v : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Card/POS Fees ($/yr)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={opt.annualCardFeesUsd ?? null}
              onValueChange={(v) =>
                onPatchOptional({ annualCardFeesUsd: v && v > 0 ? v : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Owner hrs/wk</span>
            <EditableNumericInput
              maxVal={80}
              emptyWhenZero={false}
              placeholder="Not provided"
              value={input.ownerInvolvementConfirmed ? input.ownerWeeklyHours : null}
              onValueChange={(v) => {
                if (v !== null) onPatchInput('ownerWeeklyHours', Math.max(0, Math.round(v)));
              }}
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Attended hrs/wk</span>
            <EditableNumericInput
              maxVal={168}
              emptyWhenZero={false}
              placeholder="Not provided"
              value={opt.attendedWeeklyHours ?? null}
              onValueChange={(v) =>
                onPatchOptional({ attendedWeeklyHours: v !== null && v >= 0 ? Math.round(v) : undefined })
              }
              className={inputCls}
            />
          </label>
        </div>
      </div>

      {/* 7. Operations & Fix-Gating Inputs: Vend Prices, Down Machines, Top-Loaders, WDF & Photos (+4%) */}
      <div className={boxClass(hasExtras, false, boxCredits?.vend_wdf_debt_photos)} data-testid="opt-box-extras">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
            <Camera className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Vend Prices, Down Machines, Top-Loaders, WDF &amp; Photos</span>
          </span>
          {statusBadge(hasExtras, 4, false, undefined, boxCredits?.vend_wdf_debt_photos)}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Avg Wash Vend ($)</span>
            <EditableNumericInput
              allowDecimal
              maxVal={25}
              placeholder="Not provided"
              value={input.averageWashVendUsd && input.averageWashVendUsd > 0 ? input.averageWashVendUsd : null}
              onValueChange={(v) => onPatchInput('averageWashVendUsd', v && v > 0 ? v : undefined)}
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Down Machines (#)</span>
            <EditableNumericInput
              maxVal={200}
              emptyWhenZero={false}
              placeholder="Not provided (0 = none)"
              value={opt.downMachinesCount ?? null}
              onValueChange={(v) =>
                onPatchOptional({ downMachinesCount: v !== null && v >= 0 ? Math.round(v) : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Top-Loaders (#)</span>
            <EditableNumericInput
              maxVal={200}
              emptyWhenZero={false}
              placeholder="Not provided (0 = none)"
              value={opt.topLoadersCount ?? null}
              onValueChange={(v) =>
                onPatchOptional({ topLoadersCount: v !== null && v >= 0 ? Math.round(v) : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Offer WDF Drop-Off?</span>
            <select
              value={
                opt.offersWdf === true
                  ? 'yes'
                  : opt.offersWdf === false
                    ? 'no'
                    : 'unknown'
              }
              onChange={(e) =>
                onPatchOptional({
                  offersWdf:
                    e.target.value === 'yes'
                      ? true
                      : e.target.value === 'no'
                        ? false
                        : undefined,
                })
              }
              className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs text-[#0A1628]"
            >
              <option value="unknown">Not provided</option>
              <option value="yes">Yes — we run WDF</option>
              <option value="no">No WDF today</option>
            </select>
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">WDF Revenue ($/yr)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={opt.wdfAnnualRevenue ?? null}
              onValueChange={(v) =>
                onPatchOptional({ wdfAnnualRevenue: v && v > 0 ? v : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Turns/Day (TPD)</span>
            <EditableNumericInput
              allowDecimal
              maxVal={20}
              placeholder="Not provided"
              value={opt.vendTurnsPerDay ?? null}
              onValueChange={(v) =>
                onPatchOptional({ vendTurnsPerDay: v && v > 0 ? v : undefined })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] font-semibold text-slate-600">Debt Payoff ($)</span>
            <EditableNumericInput
              formatCommas
              placeholder="Not provided"
              value={opt.debtPayoffUsd ?? null}
              onValueChange={(v) =>
                onPatchOptional({ debtPayoffUsd: v && v > 0 ? v : undefined })
              }
              className={inputCls}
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
            <EditableNumericInput
              maxVal={200}
              placeholder="Not provided"
              value={opt.photosCount ?? null}
              onValueChange={(v) =>
                onPatchOptional({ photosCount: v && v > 0 ? Math.round(v) : undefined })
              }
              className={inputCls}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
