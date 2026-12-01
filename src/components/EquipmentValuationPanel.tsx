import { AlertTriangle, Lock, ShieldCheck, Wrench } from 'lucide-react';
import {
  EQUIPMENT_BRAND_ORDER,
  EQUIPMENT_BRAND_PROFILES,
  EQUIPMENT_CONDITION_META,
  type EquipmentBrandId,
  type EquipmentCapacityTierId,
  type EquipmentCapacityTierRow,
  type EquipmentConditionId,
  type EquipmentValuationInput,
  type EquipmentValuationResult,
} from '../engines/equipmentValuation';
import {
  EQUIPMENT_AGE_META,
  type EquipmentAgeBand,
} from '../engines/active-deal-pricing';
import { ClickableMetric } from './MetricInspector';

interface EquipmentValuationPanelProps {
  equipmentInput: EquipmentValuationInput;
  equipmentValuation: EquipmentValuationResult;
  assetFloorTriggered: boolean;
  assetFloorBanner: string | null;
  cashFlowBusinessValuation: number;
  equipmentAgeBand: EquipmentAgeBand;
  onUpdateEquipmentInput: (patch: Partial<EquipmentValuationInput>) => void;
  onUpdateEquipmentTier: (
    tierId: EquipmentCapacityTierId,
    patch: Partial<EquipmentCapacityTierRow>
  ) => void;
  onSelectEquipmentAgeBand?: (band: EquipmentAgeBand) => void;
  compact?: boolean;
  isProLocked?: boolean;
  onRequestUpgrade?: (
    featureLabel: string,
    preferredTier?: 'pro_monthly' | 'broker_elite'
  ) => void;
}

const CONDITION_ORDER: EquipmentConditionId[] = ['excellent', 'good', 'fair', 'poor'];
const AGE_BAND_ORDER: EquipmentAgeBand[] = ['0_5', '6_10', '11_15', '15_plus'];

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function EquipmentValuationPanel({
  equipmentInput,
  equipmentValuation,
  assetFloorTriggered,
  assetFloorBanner,
  cashFlowBusinessValuation,
  equipmentAgeBand,
  onUpdateEquipmentInput,
  onUpdateEquipmentTier,
  onSelectEquipmentAgeBand,
  compact = false,
  isProLocked = false,
  onRequestUpgrade,
}: EquipmentValuationPanelProps) {
  const activeBrand = equipmentValuation.brand;

  return (
    <section
      aria-label="Brand-Specific Equipment Depreciation and Asset Floor Engine"
      className={`bg-white border rounded-lg ${
        isProLocked ? 'border-[#C8A661]/60' : 'border-slate-200'
      } ${compact ? 'p-4 sm:p-5 space-y-4' : 'p-5 space-y-5'}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[#1B365D] inline-flex items-center gap-1.5">
              {isProLocked ? (
                <Lock className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              ) : (
                <Wrench className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0" aria-hidden="true" />
              )}
              <span>Equipment Depreciation &amp; Asset-Floor Engine</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {isProLocked
                ? 'Pro Unlocks 11 Commercial Brands'
                : `${activeBrand.label} · ${equipmentValuation.totalMachines} Machines`}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Piecewise declining-balance brand curves, condition multipliers, 5 capacity tiers, and strict no double-counting turnaround floor.
          </p>
        </div>

        {isProLocked && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onRequestUpgrade?.(
                  'Brand-Specific Equipment Depreciation & Asset Floor Engine',
                  'pro_monthly'
                )
              }
              className="min-h-[40px] lg:min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold whitespace-nowrap transition-colors"
            >
              Unlock Pro ($149/mo)
            </button>
          </div>
        )}
      </div>

      {/* Asset-Floor / Turnaround Deal Banner (or No Double-Counting Confirmation) */}
      {assetFloorTriggered && assetFloorBanner ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-950"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="font-bold">{assetFloorBanner}</div>
            <div className="text-[11px] text-amber-900">
              Cash-Flow Valuation ({fmtUsd(cashFlowBusinessValuation)}) dropped below Asset Floor ({fmtUsd(equipmentValuation.assetFloorValue)}). Pricing is anchored to depreciated fleet + leasehold infrastructure.
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2 text-xs text-slate-700">
          <ShieldCheck className="w-4 h-4 text-[#2BB3A3] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            <strong className="text-[#1B365D]">No Double-Counting Active:</strong> Cash-flow value ({fmtUsd(cashFlowBusinessValuation)}) exceeds Asset Floor ({fmtUsd(equipmentValuation.assetFloorValue)}). Equipment FMV is not stacked on top of SDE/EBITDA multiples; age drives the multiple &amp; 5-yr retool liability.
          </span>
        </div>
      )}

      {/* Free Public Users: Simplified Age Selector + Locked Brand/Tier Preview */}
      {isProLocked ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700">Simplified Fleet Age Band</span>
              <span className="text-[11px] font-mono text-slate-500">
                {EQUIPMENT_AGE_META[equipmentAgeBand].label}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Simplified Equipment Age Band"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-[#F4F7FA] border border-slate-200 rounded-md"
            >
              {AGE_BAND_ORDER.map((band) => {
                const meta = EQUIPMENT_AGE_META[band];
                const active = equipmentAgeBand === band;
                return (
                  <button
                    key={band}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSelectEquipmentAgeBand?.(band)}
                    className={`min-h-[42px] lg:min-h-[36px] px-2 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#1B365D] text-white'
                        : 'text-slate-600 hover:text-[#1B365D] hover:bg-white'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-md bg-[#F4F7FA] border border-slate-200 p-3">
              <div className="text-[11px] text-slate-500">Est. Asset / Infrastructure Floor</div>
              <div className="mt-0.5">
                <ClickableMetric
                  metricKey="asset_floor"
                  surface="light"
                  className="font-mono text-base font-bold tabular-nums text-[#1B365D]"
                  value={fmtUsd(equipmentValuation.assetFloorValue)}
                />
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                FMV + buildout turnaround baseline
              </div>
            </div>
            <div className="rounded-md bg-[#F4F7FA] border border-slate-200 p-3">
              <div className="text-[11px] text-slate-500">5-Yr Retool CapEx Liability</div>
              <div className="mt-0.5">
                <ClickableMetric
                  metricKey="retool_capex"
                  surface="light"
                  className={`font-mono text-base font-bold tabular-nums ${
                    equipmentValuation.fiveYearRetoolCapexLiability > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                  value={fmtUsd(equipmentValuation.fiveYearRetoolCapexLiability)}
                />
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {equipmentValuation.fiveYearRetoolCapexLiability > 0
                  ? 'Flagged for aging fleet replacement'
                  : 'Minimal near-term replacement risk'}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onRequestUpgrade?.(
                  '11 Commercial Brand Depreciation Curves & 5-Tier Machine Mix',
                  'pro_monthly'
                )
              }
              className="text-left rounded-md bg-amber-50/70 hover:bg-amber-50 border border-[#C8A661]/60 p-3 transition-colors"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#9A7A3A]">
                <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Pro Equipment Schedule</span>
              </div>
              <div className="mt-1 text-xs font-semibold text-[#1B365D]">
                Speed Queen, Dexter, Girbau &amp; 8 more + 20–80lb+ mix
              </div>
              <div className="mt-1 text-[11px] font-bold text-[#1B365D] underline underline-offset-2">
                Unlock in Pro ($149/mo)
              </div>
            </button>
          </div>
        </div>
      ) : (
        /* Unlocked Pro / Broker / Admin Full Engine */
        <div className="space-y-4">
          {/* Top Controls: Brand, Average Age, Condition, Infrastructure Buildout */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Brand Selector */}
            <div className="space-y-1">
              <label
                htmlFor={compact ? 'equip-brand-compact' : 'equip-brand-full'}
                className="block text-xs font-semibold text-slate-700"
              >
                Primary Commercial Brand
              </label>
              <select
                id={compact ? 'equip-brand-compact' : 'equip-brand-full'}
                value={equipmentInput.brand}
                onChange={(e) =>
                  onUpdateEquipmentInput({ brand: e.target.value as EquipmentBrandId })
                }
                className="w-full min-h-[42px] lg:min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-[#1B365D] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
              >
                {EQUIPMENT_BRAND_ORDER.map((brandId) => {
                  const p = EQUIPMENT_BRAND_PROFILES[brandId];
                  return (
                    <option key={brandId} value={brandId}>
                      {p.label} ({p.usefulLife}yr life · {Math.round(p.residualAt5 * 100)}% @5yr)
                    </option>
                  );
                })}
              </select>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                Res@5yr {Math.round(activeBrand.residualAt5 * 100)}% · Res@10yr{' '}
                {Math.round(activeBrand.residualAt10 * 100)}% · Salvage 12%
              </div>
            </div>

            {/* Fleet Average Age */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor={compact ? 'equip-age-compact' : 'equip-age-full'}
                  className="font-semibold text-slate-700"
                >
                  Fleet Avg Age
                </label>
                <span className="font-mono font-bold tabular-nums text-[#1B365D]">
                  {equipmentInput.averageAgeYears} yrs
                </span>
              </div>
              <input
                id={compact ? 'equip-age-compact' : 'equip-age-full'}
                type="range"
                min={0}
                max={20}
                step={1}
                value={equipmentInput.averageAgeYears}
                onChange={(e) =>
                  onUpdateEquipmentInput({ averageAgeYears: Number(e.target.value) })
                }
                className="w-full accent-[#1B365D] cursor-pointer mt-2"
              />
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>Rem. Life: {equipmentValuation.remainingUsefulLifeYears} yrs</span>
                <span>
                  Curve: {Math.round(equipmentValuation.residualRatioBeforeCondition * 100)}%
                </span>
              </div>
            </div>

            {/* Condition Multiplier */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Fleet Condition</span>
                <span className="font-mono font-semibold tabular-nums text-slate-600">
                  {equipmentValuation.conditionMultiplier.toFixed(2)}x
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label="Equipment Condition Multiplier"
                className="grid grid-cols-2 gap-1 p-1 bg-[#F4F7FA] border border-slate-200 rounded-md"
              >
                {CONDITION_ORDER.map((condId) => {
                  const meta = EQUIPMENT_CONDITION_META[condId];
                  const active = equipmentInput.condition === condId;
                  return (
                    <button
                      key={condId}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onUpdateEquipmentInput({ condition: condId })}
                      className={`min-h-[40px] lg:min-h-[32px] px-1.5 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1B365D] text-white'
                          : 'text-slate-600 hover:text-[#1B365D] hover:bg-white'
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Leasehold Infrastructure Buildout */}
            <div className="space-y-1">
              <label
                htmlFor={compact ? 'equip-infra-compact' : 'equip-infra-full'}
                className="block text-xs font-semibold text-slate-700"
              >
                Infrastructure Buildout ($)
              </label>
              <input
                id={compact ? 'equip-infra-compact' : 'equip-infra-full'}
                type="number"
                min={0}
                max={1_000_000}
                step={5_000}
                value={equipmentInput.infrastructureBuildoutValue}
                onChange={(e) =>
                  onUpdateEquipmentInput({
                    infrastructureBuildoutValue: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono font-bold tabular-nums text-[#1B365D] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
              />
              <div className="text-[11px] text-slate-500">
                Plumbing, gas, drains, electrical &amp; bulkheads
              </div>
            </div>
          </div>

          {/* 4-Metric Institutional Valuation Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-md bg-[#F4F7FA] border border-slate-200 p-3">
              <div className="text-[11px] text-slate-500">New Replacement Cost</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#0A1628]">
                {fmtUsd(equipmentValuation.totalReplacementCost)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                {equipmentValuation.totalWashers}W / {equipmentValuation.totalDryers}D
              </div>
            </div>

            <div className="rounded-md bg-[#F4F7FA] border border-slate-200 p-3">
              <div className="text-[11px] text-slate-500">Depreciated Equipment FMV</div>
              <div className="mt-0.5">
                <ClickableMetric
                  metricKey="depreciated_fmv"
                  surface="light"
                  className="font-mono text-base font-bold tabular-nums text-[#1B365D]"
                  value={fmtUsd(equipmentValuation.depreciatedEquipmentFmv)}
                />
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                {activeBrand.label} · {EQUIPMENT_CONDITION_META[equipmentInput.condition].label}
              </div>
            </div>

            <div
              className={`rounded-md border p-3 ${
                assetFloorTriggered
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-[#F4F7FA] border-slate-200'
              }`}
            >
              <div className="text-[11px] text-slate-600">Asset / Infrastructure Floor</div>
              <div className="mt-0.5">
                <ClickableMetric
                  metricKey="asset_floor"
                  surface="light"
                  className="font-mono text-base font-extrabold tabular-nums text-[#1B365D]"
                  value={fmtUsd(equipmentValuation.assetFloorValue)}
                />
              </div>
              <div className="text-[11px] text-slate-500">
                {assetFloorTriggered ? 'Active Turnaround Floor' : 'FMV + Buildout Floor'}
              </div>
            </div>

            <div className="rounded-md bg-[#F4F7FA] border border-slate-200 p-3">
              <div className="text-[11px] text-slate-500">5-Yr Retool CapEx Liability</div>
              <div className="mt-0.5">
                <ClickableMetric
                  metricKey="retool_capex"
                  surface="light"
                  className={`font-mono text-base font-bold tabular-nums ${
                    equipmentValuation.fiveYearRetoolCapexLiability > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                  value={fmtUsd(equipmentValuation.fiveYearRetoolCapexLiability)}
                />
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                Est. Maint: {fmtUsd(equipmentValuation.estimatedAnnualMaintenanceDollars)}/yr
              </div>
            </div>
          </div>

          {/* 5 Capacity Tiers Machine Mix Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse min-w-[560px]">
              <thead>
                <tr className="bg-[#F4F7FA] border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2 px-3">Capacity Tier</th>
                  <th className="py-2 px-2 text-right">Washers</th>
                  <th className="py-2 px-2 text-right">Washer Cost</th>
                  <th className="py-2 px-2 text-right">Dryers</th>
                  <th className="py-2 px-2 text-right">Dryer Cost</th>
                  <th className="py-2 px-3 text-right">Depreciated FMV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {equipmentInput.tiers.map((tier) => {
                  const breakdown = equipmentValuation.tierBreakdowns.find((b) => b.id === tier.id);
                  return (
                    <tr key={tier.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-semibold text-[#1B365D] whitespace-nowrap">
                        {tier.label}{' '}
                        <span className="font-mono text-[11px] font-normal text-slate-500">
                          ({tier.capacityLabel})
                        </span>
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={120}
                          aria-label={`${tier.label} washer count`}
                          value={tier.washerCount}
                          onChange={(e) =>
                            onUpdateEquipmentTier(tier.id, {
                              washerCount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-16 text-right font-mono tabular-nums px-2 py-1 text-xs border border-slate-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-[#2BB3A3]"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={75_000}
                          step={500}
                          aria-label={`${tier.label} washer unit replacement cost`}
                          value={tier.washerUnitCost}
                          onChange={(e) =>
                            onUpdateEquipmentTier(tier.id, {
                              washerUnitCost: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-24 text-right font-mono tabular-nums px-2 py-1 text-xs border border-slate-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-[#2BB3A3]"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={150}
                          aria-label={`${tier.label} dryer count`}
                          value={tier.dryerCount}
                          onChange={(e) =>
                            onUpdateEquipmentTier(tier.id, {
                              dryerCount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-16 text-right font-mono tabular-nums px-2 py-1 text-xs border border-slate-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-[#2BB3A3]"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={40_000}
                          step={500}
                          aria-label={`${tier.label} dryer unit replacement cost`}
                          value={tier.dryerUnitCost}
                          onChange={(e) =>
                            onUpdateEquipmentTier(tier.id, {
                              dryerUnitCost: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-24 text-right font-mono tabular-nums px-2 py-1 text-xs border border-slate-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-[#2BB3A3]"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-[#1B365D]">
                        {fmtUsd(breakdown?.depreciatedFmv ?? 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
