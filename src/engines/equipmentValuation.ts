/**
 * WashBizHub Brand-Specific Commercial Laundry Equipment Depreciation & Asset Floor Engine.
 * Ported & modernized from WashBizHub3 institutional underwriting models.
 *
 * Strict No Double-Counting Rule:
 * - On profitable cash-flowing stores, Depreciated Equipment FMV is NEVER added on top of
 *   (SDE/EBITDA x Multiple). Instead, fleet age drives the multiple adjustment and flags
 *   the 5-Year Retool CapEx Liability.
 * - If Cash-Flow Valuation drops below the Asset / Infrastructure Floor (Depreciated FMV +
 *   leasehold plumbing/gas/electrical buildout value), pricing anchors to the Asset Floor
 *   as an Asset-Floor / Turnaround Deal.
 */

export type EquipmentBrandId =
  | 'speed_queen'
  | 'dexter'
  | 'continental_girbau'
  | 'huebsch'
  | 'alliance'
  | 'unimac'
  | 'wascomat'
  | 'electrolux'
  | 'maytag'
  | 'lg'
  | 'other';

export type EquipmentConditionId = 'excellent' | 'good' | 'fair' | 'poor';

export type EquipmentCapacityTierId = 'small' | 'medium' | 'large' | 'extra_large' | 'mega';

export interface EquipmentBrandProfile {
  id: EquipmentBrandId;
  label: string;
  residualAt5: number;
  residualAt10: number;
  usefulLife: number;
  qualityMultiplier: number;
  annualMaintenance: number;
}

export interface EquipmentCapacityTierRow {
  id: EquipmentCapacityTierId;
  label: string;
  capacityLabel: string;
  washerCount: number;
  washerUnitCost: number;
  dryerCount: number;
  dryerUnitCost: number;
}

export interface EquipmentValuationInput {
  brand: EquipmentBrandId;
  averageAgeYears: number;
  condition: EquipmentConditionId;
  tiers: EquipmentCapacityTierRow[];
  /** Estimated leasehold plumbing, gas, bulkheads, electrical & drain infrastructure value */
  infrastructureBuildoutValue: number;
}

export interface EquipmentTierBreakdown {
  id: EquipmentCapacityTierId;
  label: string;
  capacityLabel: string;
  washerCount: number;
  dryerCount: number;
  replacementCost: number;
  depreciatedFmv: number;
}

export interface EquipmentValuationResult {
  brand: EquipmentBrandProfile;
  condition: EquipmentConditionId;
  conditionMultiplier: number;
  averageAgeYears: number;
  residualRatioBeforeCondition: number;
  totalWashers: number;
  totalDryers: number;
  totalMachines: number;
  totalReplacementCost: number;
  depreciatedEquipmentFmv: number;
  infrastructureBuildoutValue: number;
  assetFloorValue: number;
  fiveYearRetoolCapexLiability: number;
  estimatedAnnualMaintenanceDollars: number;
  remainingUsefulLifeYears: number;
  derivedAgeBand: '0_5' | '6_10' | '11_15' | '15_plus';
  tierBreakdowns: EquipmentTierBreakdown[];
}

export const SALVAGE_FLOOR_RATIO = 0.12;

export const EQUIPMENT_BRAND_PROFILES: Record<EquipmentBrandId, EquipmentBrandProfile> = {
  speed_queen: {
    id: 'speed_queen',
    label: 'Speed Queen',
    residualAt5: 0.7,
    residualAt10: 0.45,
    usefulLife: 15,
    qualityMultiplier: 1.15,
    annualMaintenance: 0.03,
  },
  dexter: {
    id: 'dexter',
    label: 'Dexter',
    residualAt5: 0.65,
    residualAt10: 0.4,
    usefulLife: 14,
    qualityMultiplier: 1.1,
    annualMaintenance: 0.035,
  },
  continental_girbau: {
    id: 'continental_girbau',
    label: 'Continental Girbau',
    residualAt5: 0.66,
    residualAt10: 0.42,
    usefulLife: 14,
    qualityMultiplier: 1.1,
    annualMaintenance: 0.035,
  },
  huebsch: {
    id: 'huebsch',
    label: 'Huebsch',
    residualAt5: 0.68,
    residualAt10: 0.42,
    usefulLife: 14,
    qualityMultiplier: 1.12,
    annualMaintenance: 0.035,
  },
  alliance: {
    id: 'alliance',
    label: 'Alliance',
    residualAt5: 0.68,
    residualAt10: 0.44,
    usefulLife: 15,
    qualityMultiplier: 1.12,
    annualMaintenance: 0.03,
  },
  unimac: {
    id: 'unimac',
    label: 'UniMac',
    residualAt5: 0.67,
    residualAt10: 0.43,
    usefulLife: 15,
    qualityMultiplier: 1.1,
    annualMaintenance: 0.032,
  },
  wascomat: {
    id: 'wascomat',
    label: 'Wascomat',
    residualAt5: 0.64,
    residualAt10: 0.4,
    usefulLife: 14,
    qualityMultiplier: 1.08,
    annualMaintenance: 0.035,
  },
  electrolux: {
    id: 'electrolux',
    label: 'Electrolux',
    residualAt5: 0.62,
    residualAt10: 0.38,
    usefulLife: 13,
    qualityMultiplier: 1.08,
    annualMaintenance: 0.04,
  },
  maytag: {
    id: 'maytag',
    label: 'Maytag Commercial',
    residualAt5: 0.6,
    residualAt10: 0.35,
    usefulLife: 12,
    qualityMultiplier: 1.05,
    annualMaintenance: 0.04,
  },
  lg: {
    id: 'lg',
    label: 'LG Commercial',
    residualAt5: 0.55,
    residualAt10: 0.3,
    usefulLife: 10,
    qualityMultiplier: 0.95,
    annualMaintenance: 0.045,
  },
  other: {
    id: 'other',
    label: 'Other / Mixed Brand',
    residualAt5: 0.5,
    residualAt10: 0.25,
    usefulLife: 10,
    qualityMultiplier: 0.9,
    annualMaintenance: 0.05,
  },
};

export const EQUIPMENT_BRAND_ORDER: EquipmentBrandId[] = [
  'speed_queen',
  'dexter',
  'continental_girbau',
  'huebsch',
  'alliance',
  'unimac',
  'wascomat',
  'electrolux',
  'maytag',
  'lg',
  'other',
];

export const EQUIPMENT_CONDITION_META: Record<
  EquipmentConditionId,
  { id: EquipmentConditionId; label: string; multiplier: number; detail: string }
> = {
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    multiplier: 1.15,
    detail: 'Clean preventative maintenance logs, zero down machines, modern card readers.',
  },
  good: {
    id: 'good',
    label: 'Good',
    multiplier: 1.0,
    detail: 'Normal commercial wear consistent with age; all primary machines operational.',
  },
  fair: {
    id: 'fair',
    label: 'Fair',
    multiplier: 0.85,
    detail: 'Visible bearing/seal wear or 10%+ intermittent downtime requiring parts spend.',
  },
  poor: {
    id: 'poor',
    label: 'Poor',
    multiplier: 0.6,
    detail: 'Deferred maintenance, multiple out-of-service units, near-term replacement needed.',
  },
};

export const DEFAULT_EQUIPMENT_TIERS: EquipmentCapacityTierRow[] = [
  {
    id: 'small',
    label: 'Small',
    capacityLabel: '20 lb',
    washerCount: 8,
    washerUnitCost: 6_500,
    dryerCount: 0,
    dryerUnitCost: 5_200,
  },
  {
    id: 'medium',
    label: 'Medium',
    capacityLabel: '30 lb',
    washerCount: 8,
    washerUnitCost: 9_800,
    dryerCount: 16,
    dryerUnitCost: 6_800,
  },
  {
    id: 'large',
    label: 'Large',
    capacityLabel: '40 lb',
    washerCount: 6,
    washerUnitCost: 13_500,
    dryerCount: 8,
    dryerUnitCost: 8_200,
  },
  {
    id: 'extra_large',
    label: 'Extra Large',
    capacityLabel: '60 lb',
    washerCount: 4,
    washerUnitCost: 19_500,
    dryerCount: 4,
    dryerUnitCost: 10_500,
  },
  {
    id: 'mega',
    label: 'Mega',
    capacityLabel: '80 lb+',
    washerCount: 2,
    washerUnitCost: 26_500,
    dryerCount: 2,
    dryerUnitCost: 13_500,
  },
];

export const DEFAULT_EQUIPMENT_VALUATION_INPUT: EquipmentValuationInput = {
  brand: 'dexter',
  averageAgeYears: 8,
  condition: 'good',
  tiers: DEFAULT_EQUIPMENT_TIERS.map((t) => ({ ...t })),
  infrastructureBuildoutValue: 115_000,
};

/** House default when an age is missing/corrupt (matches fleet evaluators below). */
const FALLBACK_AGE_YEARS = 8;
/** Generous corruption caps: far above any real store, far below Infinity. */
const MAX_UNITS_PER_BANK = 1_000;
const MAX_UNIT_COST_USD = 2_000_000;
const MAX_BUILDOUT_USD = 10_000_000;

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  return Math.min(max, Math.max(min, finiteOr(value, fallback)));
}

/** Valid age in [0, 30] at 0.1-yr precision; corrupt ages fall back, never to "brand new". */
function sanitizeAgeYears(value: unknown): number {
  return Number(clampFinite(value, 0, 30, FALLBACK_AGE_YEARS).toFixed(1));
}

/**
 * Piecewise Declining-Balance Residual Ratio:
 * - Age <= 5: annualRate = 1 - Math.pow(residualAt5, 1/5); ratio = Math.pow(1 - annualRate, age)
 * - 5 < Age <= 10: annualRate10 = 1 - Math.pow(residualAt10 / residualAt5, 1/5);
 *                  ratio = residualAt5 * Math.pow(1 - annualRate10, age - 5)
 * - Age > 10: Linear decline from residualAt10 down to 12% salvage floor at usefulLife.
 */
export function calculatePiecewiseResidualRatio(
  brandId: EquipmentBrandId,
  ageYears: number
): number {
  const profile = EQUIPMENT_BRAND_PROFILES[brandId] ?? EQUIPMENT_BRAND_PROFILES.other;
  // A NaN/corrupt age must not price as a brand-new machine (ratio 1.0).
  const age = clampFinite(ageYears, 0, 60, FALLBACK_AGE_YEARS);

  if (age === 0) return 1;

  if (age <= 5) {
    const annualRate = 1 - Math.pow(profile.residualAt5, 1 / 5);
    return Math.pow(1 - annualRate, age);
  }

  if (age <= 10) {
    const annualRate10 = 1 - Math.pow(profile.residualAt10 / profile.residualAt5, 1 / 5);
    return profile.residualAt5 * Math.pow(1 - annualRate10, age - 5);
  }

  // Age > 10: linear decline from residualAt10 down to 12% salvage floor at usefulLife
  if (profile.usefulLife <= 10 || age >= profile.usefulLife) {
    return SALVAGE_FLOOR_RATIO;
  }

  const tailYears = profile.usefulLife - 10;
  const progress = (age - 10) / tailYears;
  const linearRatio =
    profile.residualAt10 - progress * (profile.residualAt10 - SALVAGE_FLOOR_RATIO);
  return Math.max(SALVAGE_FLOOR_RATIO, linearRatio);
}

/**
 * Computes piecewise depreciated value for a single equipment cost basis.
 */
export function calculateDepreciatedUnitValue(params: {
  replacementCost: number;
  brand: EquipmentBrandId;
  ageYears: number;
  condition?: EquipmentConditionId;
}): number {
  const cost = clampFinite(params.replacementCost, 0, MAX_UNIT_COST_USD * MAX_UNITS_PER_BANK, 0);
  if (cost === 0) return 0;
  const baseRatio = calculatePiecewiseResidualRatio(params.brand, params.ageYears);
  const condMult = params.condition
    ? (EQUIPMENT_CONDITION_META[params.condition]?.multiplier ?? 1.0)
    : 1.0;
  // Cap FMV at replacement cost when brand-new + excellent condition
  return Math.round(Math.min(cost, cost * baseRatio * condMult));
}

export function ageYearsToEquipmentBand(
  ageYears: number
): '0_5' | '6_10' | '11_15' | '15_plus' {
  const safeAge = clampFinite(ageYears, 0, 60, FALLBACK_AGE_YEARS);
  if (safeAge <= 5) return '0_5';
  if (safeAge <= 10) return '6_10';
  if (safeAge <= 15) return '11_15';
  return '15_plus';
}

export function equipmentBandToDefaultAge(
  band: '0_5' | '6_10' | '11_15' | '15_plus'
): number {
  if (band === '0_5') return 3;
  if (band === '6_10') return 8;
  if (band === '11_15') return 13;
  if (band === '15_plus') return 17;
  return FALLBACK_AGE_YEARS;
}

/**
 * Evaluates full commercial laundromat fleet replacement cost, piecewise brand-adjusted FMV,
 * leasehold infrastructure floor, and 5-year retool CapEx liability.
 */
export function evaluateEquipmentFleetValuation(
  input: EquipmentValuationInput
): EquipmentValuationResult {
  const profile = EQUIPMENT_BRAND_PROFILES[input.brand] ?? EQUIPMENT_BRAND_PROFILES.other;
  const conditionMeta =
    EQUIPMENT_CONDITION_META[input.condition] ?? EQUIPMENT_CONDITION_META.good;
  const ageYears = sanitizeAgeYears(input.averageAgeYears);
  const residualRatioBeforeCondition = calculatePiecewiseResidualRatio(profile.id, ageYears);

  let totalWashers = 0;
  let totalDryers = 0;
  let totalReplacementCost = 0;
  let depreciatedEquipmentFmv = 0;

  const safeTiers = Array.isArray(input.tiers) ? input.tiers : [];
  const tierBreakdowns: EquipmentTierBreakdown[] = safeTiers.map((tier) => {
    const wCount = Math.round(clampFinite(tier?.washerCount, 0, MAX_UNITS_PER_BANK, 0));
    const dCount = Math.round(clampFinite(tier?.dryerCount, 0, MAX_UNITS_PER_BANK, 0));
    const wCost = Math.round(clampFinite(tier?.washerUnitCost, 0, MAX_UNIT_COST_USD, 0));
    const dCost = Math.round(clampFinite(tier?.dryerUnitCost, 0, MAX_UNIT_COST_USD, 0));

    const tierReplacement = wCount * wCost + dCount * dCost;
    const tierFmv = calculateDepreciatedUnitValue({
      replacementCost: tierReplacement,
      brand: profile.id,
      ageYears,
      condition: conditionMeta.id,
    });

    totalWashers += wCount;
    totalDryers += dCount;
    totalReplacementCost += tierReplacement;
    depreciatedEquipmentFmv += tierFmv;

    return {
      id: tier?.id,
      label: typeof tier?.label === 'string' ? tier.label : '',
      capacityLabel: typeof tier?.capacityLabel === 'string' ? tier.capacityLabel : '',
      washerCount: wCount,
      dryerCount: dCount,
      replacementCost: tierReplacement,
      depreciatedFmv: tierFmv,
    };
  });

  const infrastructureBuildoutValue = Math.round(
    clampFinite(input.infrastructureBuildoutValue, 0, MAX_BUILDOUT_USD, 0)
  );
  const assetFloorValue = depreciatedEquipmentFmv + infrastructureBuildoutValue;
  const remainingUsefulLifeYears = Math.max(0, Number((profile.usefulLife - ageYears).toFixed(1)));
  const derivedAgeBand = ageYearsToEquipmentBand(ageYears);

  // 5-Year Retool CapEx Liability:
  // - Fleet 0–5 yrs: $0 immediate retool liability
  // - Fleet 6–10 yrs: $0 unless approaching end of useful life within 5 yrs (e.g., LG/Other 10-yr life)
  // - Fleet 11+ yrs: Explicit 5-year retool liability proportional to replacement cost vs remaining life
  let fiveYearRetoolCapexLiability = 0;
  if (ageYears > 10) {
    const yearsBeyondUsefulIn5 = Math.max(0, ageYears + 5 - profile.usefulLife);
    const urgencyFactor = Math.min(1, Math.max(0.35, yearsBeyondUsefulIn5 / 5));
    // Commercial retool typically replaces primary washers + critical stacks (~55–85% of fleet replacement)
    fiveYearRetoolCapexLiability = Math.round(totalReplacementCost * 0.65 * urgencyFactor);
  } else if (ageYears > 5 && remainingUsefulLifeYears <= 4) {
    // Shorter useful-life brands (e.g., LG/Other 10-yr life at age 7–10) begin accruing 5-yr reserve
    const fraction = Math.min(0.4, (5 - remainingUsefulLifeYears) * 0.08);
    fiveYearRetoolCapexLiability = Math.round(totalReplacementCost * fraction);
  }

  const estimatedAnnualMaintenanceDollars = Math.round(
    totalReplacementCost * profile.annualMaintenance
  );

  return {
    brand: profile,
    condition: conditionMeta.id,
    conditionMultiplier: conditionMeta.multiplier,
    averageAgeYears: ageYears,
    residualRatioBeforeCondition: Number(residualRatioBeforeCondition.toFixed(4)),
    totalWashers,
    totalDryers,
    totalMachines: totalWashers + totalDryers,
    totalReplacementCost,
    depreciatedEquipmentFmv,
    infrastructureBuildoutValue,
    assetFloorValue,
    fiveYearRetoolCapexLiability,
    estimatedAnnualMaintenanceDollars,
    remainingUsefulLifeYears,
    derivedAgeBand,
    tierBreakdowns,
  };
}

/**
 * Institutional Asset-Weighted Fleet Depreciation & 24-Month CapEx Reserve Engine.
 *
 * Machine Class Useful Lives (Commercial Coin/Card Laundry Benchmarks):
 *  - 200G+ Commercial Front-Load Washers: 18-year useful life
 *  - Commercial Top-Load Washers:         11-year useful life
 *  - Commercial Stack Dryers (per pocket): 16-year useful life
 *  - Commercial Water Heaters & Payment Systems: 10-year useful life
 */
export type MachineAssetClassId =
  | 'front_load_200g'
  | 'top_load_washer'
  | 'stack_dryer'
  | 'water_heaters_payment';

export interface MachineAssetClassProfile {
  id: MachineAssetClassId;
  label: string;
  usefulLifeYears: number;
  unitReplacementCostUsd: number;
  salvageFloorPct: number;
}

export const MACHINE_ASSET_CLASS_PROFILES: Record<MachineAssetClassId, MachineAssetClassProfile> = {
  front_load_200g: {
    id: 'front_load_200g',
    label: '200G+ Commercial Front-Load Washers',
    usefulLifeYears: 18,
    unitReplacementCostUsd: 11_500,
    salvageFloorPct: 0.14,
  },
  top_load_washer: {
    id: 'top_load_washer',
    label: 'Commercial Top-Load Washers',
    usefulLifeYears: 11,
    unitReplacementCostUsd: 2_200,
    salvageFloorPct: 0.1,
  },
  stack_dryer: {
    id: 'stack_dryer',
    label: 'Commercial Stack Dryers (Pockets)',
    usefulLifeYears: 16,
    unitReplacementCostUsd: 6_400,
    salvageFloorPct: 0.12,
  },
  water_heaters_payment: {
    id: 'water_heaters_payment',
    label: 'Water Heaters & Payment Systems',
    usefulLifeYears: 10,
    unitReplacementCostUsd: 36_000,
    salvageFloorPct: 0.08,
  },
};

export interface AssetClassDepreciationRow {
  classId: MachineAssetClassId;
  label: string;
  unitCount: number;
  usefulLifeYears: number;
  averageAgeYears: number;
  remainingUsefulLifeYears: number;
  remainingLifePct: number;
  replacementCostUsd: number;
  depreciatedFmvUsd: number;
  capExReserve24MoUsd: number;
}

export interface AssetWeightedFleetDepreciationInput {
  totalMachines: number;
  averageAgeYears: number;
  /** Share of washers that are 200G+ commercial front-loaders (0–100) */
  highSpeed200GMixPct: number;
  /** Optional explicit unit counts overriding derived fleet mix */
  explicitCounts?: Partial<Record<MachineAssetClassId, number>>;
  /** Optional explicit per-class ages overriding averageAgeYears */
  explicitAges?: Partial<Record<MachineAssetClassId, number>>;
}

export interface AssetWeightedFleetDepreciationResult {
  totalMachines: number;
  totalReplacementCostUsd: number;
  totalDepreciatedFmvUsd: number;
  assetWeightedRemainingLifePct: number;
  assetWeightedRemainingLifeYears: number;
  total24MonthCapExReserveUsd: number;
  classes: AssetClassDepreciationRow[];
}

export function evaluateAssetWeightedFleetDepreciation(
  input: AssetWeightedFleetDepreciationInput
): AssetWeightedFleetDepreciationResult {
  // An explicit small-store count is honored (a verified 8-machine floor must
  // not be inflated to a 10+ machine fleet); corrupt counts fall back to 48.
  const totalMachines = Math.round(clampFinite(input.totalMachines, 1, MAX_UNITS_PER_BANK, 48));
  const baseAge = Math.min(25, sanitizeAgeYears(input.averageAgeYears));
  const highSpeedShare = clampFinite(input.highSpeed200GMixPct, 0, 100, 50) / 100;

  // Typical commercial store floor split: ~52% washers, ~48% dryer pockets + 1 core mechanical/payment package per ~45 machines
  const derivedWashers =
    totalMachines >= 10
      ? Math.max(6, Math.round(totalMachines * 0.52))
      : Math.max(1, Math.round(totalMachines * 0.52));
  const derivedFrontLoad = Math.round(derivedWashers * highSpeedShare);
  const derivedTopLoad = Math.max(0, derivedWashers - derivedFrontLoad);
  const derivedDryers =
    totalMachines >= 10
      ? Math.max(4, totalMachines - derivedWashers)
      : Math.max(0, totalMachines - derivedWashers);
  const derivedSystemsPackages = Math.max(1, Math.round(totalMachines / 48));

  // Explicit counts are honored verbatim (including an explicit 0 — e.g. no
  // water-heater package must not invent a $36k system); NaN/corrupt explicit
  // values fall back to the derived mix instead of poisoning totals with NaN.
  const explicitCount = (value: number | undefined, derived: number): number =>
    Math.round(clampFinite(value, 0, MAX_UNITS_PER_BANK, derived));
  const counts: Record<MachineAssetClassId, number> = {
    front_load_200g: explicitCount(input.explicitCounts?.front_load_200g, derivedFrontLoad),
    top_load_washer: explicitCount(input.explicitCounts?.top_load_washer, derivedTopLoad),
    stack_dryer: explicitCount(input.explicitCounts?.stack_dryer, derivedDryers),
    water_heaters_payment: explicitCount(
      input.explicitCounts?.water_heaters_payment,
      derivedSystemsPackages
    ),
  };

  const classOrder: MachineAssetClassId[] = [
    'front_load_200g',
    'top_load_washer',
    'stack_dryer',
    'water_heaters_payment',
  ];

  let totalReplacementCostUsd = 0;
  let totalDepreciatedFmvUsd = 0;
  let weightedRemainingLifeNumerator = 0;
  let weightedRemainingYearsNumerator = 0;
  let total24MonthCapExReserveUsd = 0;

  const classes: AssetClassDepreciationRow[] = classOrder.map((classId) => {
    const profile = MACHINE_ASSET_CLASS_PROFILES[classId];
    const unitCount = counts[classId];
    const classAge = Math.min(
      25,
      clampFinite(input.explicitAges?.[classId], 0, 25, baseAge)
    );
    const remainingYears = Math.max(0, Number((profile.usefulLifeYears - classAge).toFixed(1)));
    const remainingRatio = Math.max(0, Math.min(1, remainingYears / profile.usefulLifeYears));
    const remainingLifePct = Math.round(remainingRatio * 100);

    const replacementCostUsd = unitCount * profile.unitReplacementCostUsd;
    // Depreciated FMV floors at class salvage percentage once beyond useful life
    const fmvRatio =
      profile.salvageFloorPct + (1 - profile.salvageFloorPct) * Math.pow(remainingRatio, 1.12);
    const depreciatedFmvUsd = Math.round(replacementCostUsd * fmvRatio);

    // Deterministic 24-Month CapEx Reserve by Remaining Useful Life:
    // - If class is past useful life (remainingYears == 0): 42% near-term staggered replacement reserve
    // - If remainingYears <= 2: 28% near-term replacement reserve
    // - If remainingYears <= 4: linear ramp from 6% to 22% (preventative overhaul/staging)
    // - If remainingYears > 4: $0 immediate 24-mo replacement haircut (covered by ongoing 6% OpEx maint.)
    let capExReserveRate = 0;
    if (remainingYears <= 0) {
      capExReserveRate = 0.42;
    } else if (remainingYears <= 2) {
      capExReserveRate = 0.28 + ((2 - remainingYears) / 2) * 0.12;
    } else if (remainingYears <= 4) {
      capExReserveRate = 0.06 + ((4 - remainingYears) / 2) * 0.16;
    }
    const capExReserve24MoUsd = Math.round(replacementCostUsd * capExReserveRate);

    totalReplacementCostUsd += replacementCostUsd;
    totalDepreciatedFmvUsd += depreciatedFmvUsd;
    weightedRemainingLifeNumerator += replacementCostUsd * remainingRatio;
    weightedRemainingYearsNumerator += replacementCostUsd * remainingYears;
    total24MonthCapExReserveUsd += capExReserve24MoUsd;

    return {
      classId,
      label: profile.label,
      unitCount,
      usefulLifeYears: profile.usefulLifeYears,
      averageAgeYears: classAge,
      remainingUsefulLifeYears: remainingYears,
      remainingLifePct,
      replacementCostUsd,
      depreciatedFmvUsd,
      capExReserve24MoUsd,
    };
  });

  const assetWeightedRemainingLifePct =
    totalReplacementCostUsd > 0
      ? Math.round((weightedRemainingLifeNumerator / totalReplacementCostUsd) * 100)
      : 0;
  const assetWeightedRemainingLifeYears =
    totalReplacementCostUsd > 0
      ? Number((weightedRemainingYearsNumerator / totalReplacementCostUsd).toFixed(1))
      : 0;

  return {
    totalMachines: counts.front_load_200g + counts.top_load_washer + counts.stack_dryer,
    totalReplacementCostUsd,
    totalDepreciatedFmvUsd,
    assetWeightedRemainingLifePct,
    assetWeightedRemainingLifeYears,
    total24MonthCapExReserveUsd: Math.round(total24MonthCapExReserveUsd / 500) * 500,
    classes,
  };
}

// ============================================================================
// Mixed-Fleet Multi-Bank Floor Manifest, Seller Age-Claim Audit & 5-Yr Forecast
// ============================================================================

export type FleetMachineCategory = 'washer' | 'dryer' | 'stack' | 'ancillary';

export interface FleetBankEntry {
  id: string;
  label: string;
  brand: EquipmentBrandId;
  machineType: FleetMachineCategory;
  capacityLabel?: string;
  quantity: number;
  unitReplacementCost: number;
  ageYears: number;
  condition: EquipmentConditionId;
  /** Optional OEM serial number captured during floor walk or photo scan */
  serialNumber?: string;
  /** Optional decoded manufacture month/year label (e.g., "Oct 2021") */
  manufactureLabel?: string;
  /** True when ageYears came from a deterministic OEM serial decode or explicit plate stamp */
  serialVerified?: boolean;
  /** Optional high-speed 200G+ flag for washer banks (used for BOV handoff mix %) */
  isHighSpeed200G?: boolean;
}

export interface MixedFleetBankEvaluation {
  entry: FleetBankEntry;
  brandProfile: EquipmentBrandProfile;
  replacementCost: number;
  depreciatedFmv: number;
  residualPct: number;
  remainingUsefulLifeYears: number;
  fiveYearRetoolCapexLiability: number;
  estimatedAnnualMaintenanceDollars: number;
}

export type AgeDiscrepancySeverity = 'none' | 'minor' | 'material' | 'critical';

export interface SellerAgeDiscrepancy {
  sellerClaimedAvgAgeYears: number;
  verifiedWeightedAvgAgeYears: number;
  /** Positive when machines are OLDER than the seller claimed */
  ageGapYears: number;
  /** Fleet FMV calculated at seller's claimed age */
  claimedFmvUsd: number;
  /** Fleet FMV calculated at actual verified ages */
  verifiedFmvUsd: number;
  /** Dollar overstatement in FMV caused by understating equipment age (clamped >= 0) */
  fmvOverstatementUsd: number;
  /** Additional 5-year retool CapEx triggered by the real age vs. seller's claimed age */
  addedRetoolCapexUsd: number;
  /** Combined negotiation anchor (FMV overstatement + 50% of newly triggered near-term retool) */
  recommendedPriceAdjustmentUsd: number;
  severity: AgeDiscrepancySeverity;
  headline: string;
  loiClauseSummary: string;
}

export interface FleetDepreciationForecastPoint {
  yearOffset: number;
  label: string;
  depreciatedFmvUsd: number;
  residualPctOfReplacement: number;
  annualValueDropUsd: number;
  cumulativeRetoolCapexUsd: number;
}

export interface MixedFleetManifestResult {
  banks: MixedFleetBankEvaluation[];
  bankCount: number;
  totalMachines: number;
  totalWashers: number;
  totalDryerPockets: number;
  totalAncillaryUnits: number;
  serialVerifiedMachineCount: number;
  serialVerifiedPct: number;
  totalReplacementCost: number;
  depreciatedEquipmentFmv: number;
  blendedResidualPct: number;
  infrastructureBuildoutValue: number;
  assetFloorValue: number;
  costWeightedAvgAgeYears: number;
  costWeightedRemainingLifeYears: number;
  fiveYearRetoolCapexLiability: number;
  estimatedAnnualMaintenanceDollars: number;
  derivedAgeBand: '0_5' | '6_10' | '11_15' | '15_plus';
  bovEquipmentAgeBand: '0_4' | '5_9' | '10_14' | '15_plus';
  estimatedHighSpeed200GMixPct: number;
  ageDiscrepancy: SellerAgeDiscrepancy | null;
  fiveYearForecast: FleetDepreciationForecastPoint[];
}

export function ageYearsToBovEquipmentBand(
  ageYears: number
): '0_4' | '5_9' | '10_14' | '15_plus' {
  const safeAge = clampFinite(ageYears, 0, 60, FALLBACK_AGE_YEARS);
  if (safeAge < 5) return '0_4';
  if (safeAge < 10) return '5_9';
  if (safeAge < 15) return '10_14';
  return '15_plus';
}

function computeBankFiveYearRetoolLiability(
  replacementCost: number,
  ageYears: number,
  usefulLifeYears: number
): number {
  const remaining = Math.max(0, usefulLifeYears - ageYears);
  if (ageYears > 10) {
    const yearsBeyondUsefulIn5 = Math.max(0, ageYears + 5 - usefulLifeYears);
    const urgencyFactor = Math.min(1, Math.max(0.35, yearsBeyondUsefulIn5 / 5));
    return Math.round(replacementCost * 0.65 * urgencyFactor);
  }
  if (ageYears > 5 && remaining <= 4) {
    const fraction = Math.min(0.4, (5 - remaining) * 0.08);
    return Math.round(replacementCost * fraction);
  }
  return 0;
}

const FLEET_MACHINE_CATEGORIES: ReadonlySet<string> = new Set([
  'washer',
  'dryer',
  'stack',
  'ancillary',
]);

function cleanManifestText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, maxLength);
  return trimmed ? trimmed : undefined;
}

/**
 * Validates untrusted floor-manifest banks (localStorage, imports, corrupt
 * state) into safe FleetBankEntry rows. One corrupt row must never poison
 * fleet totals with NaN/Infinity, duplicate ids (quantity edits would hit
 * every duplicate), or a truthy string "false" counting as serial-verified.
 * Rows with no usable quantity are dropped; everything else is clamped to
 * the same ranges the field UI enforces.
 */
export function sanitizeFleetBankEntries(input: unknown): FleetBankEntry[] {
  if (!Array.isArray(input)) return [];
  const seenIds = new Set<string>();
  const banks: FleetBankEntry[] = [];

  input.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const entry = raw as Record<string, unknown>;
    const quantity = Math.round(clampFinite(entry.quantity, 0, MAX_UNITS_PER_BANK, 0));
    if (quantity <= 0) return;

    let id = cleanManifestText(entry.id, 80) ?? `bank-${index + 1}`;
    if (seenIds.has(id)) {
      let suffix = 2;
      while (seenIds.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
    }
    seenIds.add(id);

    const brand =
      typeof entry.brand === 'string' && entry.brand in EQUIPMENT_BRAND_PROFILES
        ? (entry.brand as EquipmentBrandId)
        : 'other';
    const machineType =
      typeof entry.machineType === 'string' && FLEET_MACHINE_CATEGORIES.has(entry.machineType)
        ? (entry.machineType as FleetMachineCategory)
        : 'ancillary';
    const condition =
      typeof entry.condition === 'string' && entry.condition in EQUIPMENT_CONDITION_META
        ? (entry.condition as EquipmentConditionId)
        : 'good';

    banks.push({
      id,
      label: cleanManifestText(entry.label, 200) ?? 'Unnamed Machine Bank',
      brand,
      machineType,
      capacityLabel: cleanManifestText(entry.capacityLabel, 40),
      quantity,
      unitReplacementCost: Math.round(
        clampFinite(entry.unitReplacementCost, 0, MAX_UNIT_COST_USD, 0)
      ),
      ageYears: sanitizeAgeYears(entry.ageYears),
      condition,
      serialNumber: cleanManifestText(entry.serialNumber, 80),
      manufactureLabel: cleanManifestText(entry.manufactureLabel, 80),
      serialVerified: entry.serialVerified === true,
      isHighSpeed200G:
        typeof entry.isHighSpeed200G === 'boolean' ? entry.isHighSpeed200G : undefined,
    });
  });

  return banks;
}

export function evaluateMixedFleetManifest(params: {
  banks: readonly FleetBankEntry[];
  infrastructureBuildoutValue: number;
  sellerClaimedAvgAgeYears?: number | null;
}): MixedFleetManifestResult {
  const infrastructureBuildoutValue = Math.round(
    clampFinite(params?.infrastructureBuildoutValue, 0, MAX_BUILDOUT_USD, 0)
  );

  let totalMachines = 0;
  let totalWashers = 0;
  let totalDryerPockets = 0;
  let totalAncillaryUnits = 0;
  let highSpeedWashers = 0;
  let serialVerifiedMachineCount = 0;
  let totalReplacementCost = 0;
  let depreciatedEquipmentFmv = 0;
  let weightedAgeNumerator = 0;
  let weightedRemainingNumerator = 0;
  let qtyWeightedAgeNumerator = 0;
  let qtyWeightedRemainingNumerator = 0;
  let totalBankUnits = 0;
  let fiveYearRetoolCapexLiability = 0;
  let estimatedAnnualMaintenanceDollars = 0;

  const banks: MixedFleetBankEvaluation[] = sanitizeFleetBankEntries(params?.banks).map(
    (entry) => {
      const profile = EQUIPMENT_BRAND_PROFILES[entry.brand];
      const qty = entry.quantity;
      const unitCost = entry.unitReplacementCost;
      const age = entry.ageYears;
      const condition = entry.condition;

      const replacementCost = qty * unitCost;
      const depreciatedFmv = calculateDepreciatedUnitValue({
        replacementCost,
        brand: profile.id,
        ageYears: age,
        condition,
      });
      const residualPct =
        replacementCost > 0 ? Math.round((depreciatedFmv / replacementCost) * 100) : 0;
      const remainingUsefulLifeYears = Math.max(
        0,
        Number((profile.usefulLife - age).toFixed(1))
      );
      const bankRetool = computeBankFiveYearRetoolLiability(
        replacementCost,
        age,
        profile.usefulLife
      );
      const bankMaint = Math.round(replacementCost * profile.annualMaintenance);

      if (entry.machineType === 'washer') {
        totalWashers += qty;
        totalMachines += qty;
        const looksHighSpeed =
          entry.isHighSpeed200G ??
          (unitCost >= 8_000 && !/top\s*load/i.test(entry.label));
        if (looksHighSpeed) highSpeedWashers += qty;
      } else if (entry.machineType === 'stack') {
        // Each commercial stack cabinet houses 2 dryer pockets (count cabinets for machines, pockets tracked)
        totalDryerPockets += qty * 2;
        totalMachines += qty;
      } else if (entry.machineType === 'dryer') {
        totalDryerPockets += qty;
        totalMachines += qty;
      } else {
        totalAncillaryUnits += qty;
      }

      if (entry.serialVerified) {
        serialVerifiedMachineCount += qty;
      }

      totalReplacementCost += replacementCost;
      depreciatedEquipmentFmv += depreciatedFmv;
      weightedAgeNumerator += replacementCost * age;
      weightedRemainingNumerator += replacementCost * remainingUsefulLifeYears;
      qtyWeightedAgeNumerator += qty * age;
      qtyWeightedRemainingNumerator += qty * remainingUsefulLifeYears;
      totalBankUnits += qty;
      fiveYearRetoolCapexLiability += bankRetool;
      estimatedAnnualMaintenanceDollars += bankMaint;

      return {
        entry,
        brandProfile: profile,
        replacementCost,
        depreciatedFmv,
        residualPct,
        remainingUsefulLifeYears,
        fiveYearRetoolCapexLiability: bankRetool,
        estimatedAnnualMaintenanceDollars: bankMaint,
      };
    });

  // Cost-weighted normally; when every bank has $0 replacement cost (costs not
  // entered yet) fall back to quantity weighting so an old fleet is not
  // reported as age 0 / "0-4 yrs" to the valuation handoff.
  const costWeightedAvgAgeYears =
    totalReplacementCost > 0
      ? Number((weightedAgeNumerator / totalReplacementCost).toFixed(1))
      : totalBankUnits > 0
        ? Number((qtyWeightedAgeNumerator / totalBankUnits).toFixed(1))
        : 0;
  const costWeightedRemainingLifeYears =
    totalReplacementCost > 0
      ? Number((weightedRemainingNumerator / totalReplacementCost).toFixed(1))
      : totalBankUnits > 0
        ? Number((qtyWeightedRemainingNumerator / totalBankUnits).toFixed(1))
        : 0;
  const blendedResidualPct =
    totalReplacementCost > 0
      ? Math.round((depreciatedEquipmentFmv / totalReplacementCost) * 100)
      : 0;
  const assetFloorValue = depreciatedEquipmentFmv + infrastructureBuildoutValue;
  const totalAuditableUnits = totalMachines + totalAncillaryUnits;
  const serialVerifiedPct =
    totalAuditableUnits > 0
      ? Math.round((serialVerifiedMachineCount / totalAuditableUnits) * 100)
      : 0;
  const estimatedHighSpeed200GMixPct =
    totalWashers > 0 ? Math.round((highSpeedWashers / totalWashers) * 100) : 50;

  // 5-Year Depreciation Cliff Forecast (Today + Years 1..5)
  const fiveYearForecast: FleetDepreciationForecastPoint[] = [];
  let prevFmv = depreciatedEquipmentFmv;
  for (let yearOffset = 0; yearOffset <= 5; yearOffset += 1) {
    let yearFmv = 0;
    let yearRetool = 0;
    for (const bank of banks) {
      const projectedAge = Math.min(30, bank.entry.ageYears + yearOffset);
      yearFmv += calculateDepreciatedUnitValue({
        replacementCost: bank.replacementCost,
        brand: bank.brandProfile.id,
        ageYears: projectedAge,
        condition: bank.entry.condition,
      });
      yearRetool += computeBankFiveYearRetoolLiability(
        bank.replacementCost,
        projectedAge,
        bank.brandProfile.usefulLife
      );
    }
    const annualValueDropUsd = yearOffset === 0 ? 0 : Math.max(0, prevFmv - yearFmv);
    prevFmv = yearFmv;
    fiveYearForecast.push({
      yearOffset,
      label: yearOffset === 0 ? 'Today' : `Year +${yearOffset}`,
      depreciatedFmvUsd: yearFmv,
      residualPctOfReplacement:
        totalReplacementCost > 0 ? Math.round((yearFmv / totalReplacementCost) * 100) : 0,
      annualValueDropUsd,
      cumulativeRetoolCapexUsd: yearRetool,
    });
  }

  // Seller Age-Claim Discrepancy ("Lie Detector")
  let ageDiscrepancy: SellerAgeDiscrepancy | null = null;
  if (
    banks.length > 0 &&
    typeof params.sellerClaimedAvgAgeYears === 'number' &&
    Number.isFinite(params.sellerClaimedAvgAgeYears) &&
    params.sellerClaimedAvgAgeYears >= 0
  ) {
    const claimedAge = Math.max(0, Math.min(30, Number(params.sellerClaimedAvgAgeYears.toFixed(1))));
    let claimedFmvUsd = 0;
    let claimedRetoolUsd = 0;
    for (const bank of banks) {
      claimedFmvUsd += calculateDepreciatedUnitValue({
        replacementCost: bank.replacementCost,
        brand: bank.brandProfile.id,
        ageYears: claimedAge,
        condition: bank.entry.condition,
      });
      claimedRetoolUsd += computeBankFiveYearRetoolLiability(
        bank.replacementCost,
        claimedAge,
        bank.brandProfile.usefulLife
      );
    }

    const ageGapYears = Number((costWeightedAvgAgeYears - claimedAge).toFixed(1));
    const fmvOverstatementUsd = Math.max(0, claimedFmvUsd - depreciatedEquipmentFmv);
    const addedRetoolCapexUsd = Math.max(0, fiveYearRetoolCapexLiability - claimedRetoolUsd);
    const recommendedPriceAdjustmentUsd = Math.round(
      (fmvOverstatementUsd + addedRetoolCapexUsd * 0.5) / 500
    ) * 500;

    let severity: AgeDiscrepancySeverity = 'none';
    if (ageGapYears >= 4 || fmvOverstatementUsd >= 45_000) {
      severity = 'critical';
    } else if (ageGapYears >= 2 || fmvOverstatementUsd >= 18_000) {
      severity = 'material';
    } else if (ageGapYears >= 0.8 || fmvOverstatementUsd >= 5_000) {
      severity = 'minor';
    }

    const fmt = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
    let headline = 'Verified fleet age aligns with seller representation.';
    if (ageGapYears < -0.5) {
      headline = `Equipment is ${Math.abs(ageGapYears).toFixed(1)} years NEWER than advertised — positive asset upside.`;
    } else if (severity === 'critical') {
      headline = `CRITICAL AGE GAP: Fleet is ${ageGapYears.toFixed(1)} yrs older than seller claimed (${fmt(fmvOverstatementUsd)} FMV overstatement).`;
    } else if (severity === 'material') {
      headline = `MATERIAL AGE GAP: Fleet is ${ageGapYears.toFixed(1)} yrs older than advertised (${fmt(fmvOverstatementUsd)} FMV gap).`;
    } else if (severity === 'minor') {
      headline = `Minor age variance: Fleet averages ${ageGapYears.toFixed(1)} yrs older than seller estimate (${fmt(fmvOverstatementUsd)} FMV delta).`;
    }

    const loiClauseSummary =
      ageGapYears > 0.7
        ? `Schedule A Equipment Audit Adjustment: Physical serial-plate inspection of ${totalMachines} commercial machines established a cost-weighted average fleet age of ${costWeightedAvgAgeYears.toFixed(1)} years versus the ${claimedAge.toFixed(1)} years represented in marketing materials (+${ageGapYears.toFixed(1)} yr variance). On an estimated ${fmt(totalReplacementCost)} replacement cost basis, verified depreciated FMV is ${fmt(depreciatedEquipmentFmv)} (vs. ${fmt(claimedFmvUsd)} implied at claimed age, a ${fmt(fmvOverstatementUsd)} asset gap) with ${fmt(fiveYearRetoolCapexLiability)} in 5-year retool CapEx exposure. Buyer requests a ${fmt(recommendedPriceAdjustmentUsd)} purchase price adjustment or closing CapEx credit prior to SBA underwriting.`
        : `Schedule A Equipment Verification: On-site inspection of ${totalMachines} machines confirms a cost-weighted average fleet age of ${costWeightedAvgAgeYears.toFixed(1)} years (estimated replacement cost ${fmt(totalReplacementCost)}, depreciated FMV ${fmt(depreciatedEquipmentFmv)}, total asset floor with buildout ${fmt(assetFloorValue)}).`;

    ageDiscrepancy = {
      sellerClaimedAvgAgeYears: claimedAge,
      verifiedWeightedAvgAgeYears: costWeightedAvgAgeYears,
      ageGapYears,
      claimedFmvUsd,
      verifiedFmvUsd: depreciatedEquipmentFmv,
      fmvOverstatementUsd,
      addedRetoolCapexUsd,
      recommendedPriceAdjustmentUsd,
      severity,
      headline,
      loiClauseSummary,
    };
  }

  return {
    banks,
    bankCount: banks.length,
    totalMachines,
    totalWashers,
    totalDryerPockets,
    totalAncillaryUnits,
    serialVerifiedMachineCount,
    serialVerifiedPct,
    totalReplacementCost,
    depreciatedEquipmentFmv,
    blendedResidualPct,
    infrastructureBuildoutValue,
    assetFloorValue,
    costWeightedAvgAgeYears,
    costWeightedRemainingLifeYears,
    fiveYearRetoolCapexLiability,
    estimatedAnnualMaintenanceDollars,
    derivedAgeBand: ageYearsToEquipmentBand(costWeightedAvgAgeYears),
    bovEquipmentAgeBand: ageYearsToBovEquipmentBand(costWeightedAvgAgeYears),
    estimatedHighSpeed200GMixPct,
    ageDiscrepancy,
    fiveYearForecast,
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let str = value == null ? '' : String(value);
  // Spreadsheet formula injection: a seller-supplied label/serial/store name
  // starting with = + - @ (or | %) executes as a formula when the lender opens
  // the Schedule A in Excel/Sheets. Neutralize with a leading apostrophe.
  if (/^\s*[=+\-@|%]/.test(str) || /^[\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates an RFC-4180 Schedule A Floor Manifest CSV ready for LOIs, SBA lenders, and Excel/Sheets.
 */
export function buildFleetManifestCsv(
  result: MixedFleetManifestResult,
  storeLabel = 'Laundromat Subject Store'
): string {
  const lines: string[] = [];
  const row = (cells: Array<string | number | boolean | null | undefined>) =>
    lines.push(cells.map(escapeCsvCell).join(','));

  row(['WashBizHub Schedule A — Commercial Equipment Valuation & Serial Audit']);
  const now = new Date();
  const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  row(['Store / Deal Reference', storeLabel, 'Generated', localDate]);
  row([
    'Pricing Disclaimer',
    'All replacement costs and depreciated values are estimated commercial benchmarks, not binding distributor quotes. Request formal distributor quotes (AAdvantage for Dexter/Continental Girbau; nick@washbizhub.com for other OEMs) prior to closing.',
  ]);
  row([]);

  row([
    'Bank / Model Label',
    'Brand',
    'Category',
    'Capacity',
    'Qty',
    'Sample Serial / Plate Stamp',
    'Verified Build Date',
    'Serial Verified',
    'Age (Yrs)',
    'Condition',
    'Est. Unit Replacement ($)',
    'Est. Bank Replacement ($)',
    'Depreciated FMV ($)',
    'Residual %',
    'Remaining Life (Yrs)',
    '5-Yr Retool Reserve ($)',
    'Est. Annual Maint ($)',
  ]);

  for (const bank of result.banks) {
    row([
      bank.entry.label,
      bank.brandProfile.label,
      bank.entry.machineType,
      bank.entry.capacityLabel ?? '',
      bank.entry.quantity,
      bank.entry.serialNumber ?? '',
      bank.entry.manufactureLabel ?? '',
      bank.entry.serialVerified ? 'YES' : 'Manual Est.',
      bank.entry.ageYears,
      bank.entry.condition,
      bank.entry.unitReplacementCost,
      bank.replacementCost,
      bank.depreciatedFmv,
      `${bank.residualPct}%`,
      bank.remainingUsefulLifeYears,
      bank.fiveYearRetoolCapexLiability,
      bank.estimatedAnnualMaintenanceDollars,
    ]);
  }

  row([]);
  row(['FLEET SUMMARY']);
  row(['Total Machines (Washers + Dryer Cabinets)', result.totalMachines]);
  row(['Total Washers', result.totalWashers]);
  row(['Total Dryer Pockets', result.totalDryerPockets]);
  row(['Serial-Verified Coverage', `${result.serialVerifiedPct}% (${result.serialVerifiedMachineCount} units)`]);
  row(['Cost-Weighted Average Fleet Age (Yrs)', result.costWeightedAvgAgeYears]);
  row(['Cost-Weighted Remaining Useful Life (Yrs)', result.costWeightedRemainingLifeYears]);
  row(['Total Estimated Replacement Cost ($)', result.totalReplacementCost]);
  row(['Total Depreciated Equipment FMV ($)', result.depreciatedEquipmentFmv]);
  row(['Leasehold Buildout Infrastructure Floor ($)', result.infrastructureBuildoutValue]);
  row(['Total Asset Floor (FMV + Buildout) ($)', result.assetFloorValue]);
  row(['5-Year Retool CapEx Liability ($)', result.fiveYearRetoolCapexLiability]);
  row(['Estimated Annual Maintenance ($)', result.estimatedAnnualMaintenanceDollars]);

  if (result.ageDiscrepancy) {
    row([]);
    row(['SELLER AGE-CLAIM AUDIT']);
    row(['Seller Advertised Avg Age (Yrs)', result.ageDiscrepancy.sellerClaimedAvgAgeYears]);
    row(['Verified Weighted Avg Age (Yrs)', result.ageDiscrepancy.verifiedWeightedAvgAgeYears]);
    row(['Age Discrepancy (Yrs)', result.ageDiscrepancy.ageGapYears]);
    row(['Implied FMV at Seller Claim ($)', result.ageDiscrepancy.claimedFmvUsd]);
    row(['Verified FMV ($)', result.ageDiscrepancy.verifiedFmvUsd]);
    row(['FMV Overstatement ($)', result.ageDiscrepancy.fmvOverstatementUsd]);
    row(['Added 5-Yr Retool Exposure ($)', result.ageDiscrepancy.addedRetoolCapexUsd]);
    row(['Recommended Price Adjustment ($)', result.ageDiscrepancy.recommendedPriceAdjustmentUsd]);
  }

  return lines.join('\r\n');
}

export const SAMPLE_MIXED_FLEET_MANIFEST: FleetBankEntry[] = [
  {
    id: 'sample-sq-40',
    label: 'Speed Queen Quantum Touch 40 lb Washers',
    brand: 'speed_queen',
    machineType: 'washer',
    capacityLabel: '40 lb',
    quantity: 8,
    unitReplacementCost: 14_800,
    ageYears: 5.2,
    condition: 'good',
    serialNumber: '2110003250',
    manufactureLabel: 'Oct 2021',
    serialVerified: true,
    isHighSpeed200G: true,
  },
  {
    id: 'sample-dex-60',
    label: 'Dexter T-900 Express 60 lb Washers',
    brand: 'dexter',
    machineType: 'washer',
    capacityLabel: '60 lb',
    quantity: 4,
    unitReplacementCost: 22_500,
    ageYears: 8.5,
    condition: 'good',
    serialNumber: 'W1.482910',
    manufactureLabel: 'Factory Verified 2018',
    serialVerified: true,
    isHighSpeed200G: true,
  },
  {
    id: 'sample-hue-20',
    label: 'Huebsch Galaxy 20 lb Front-Load Washers',
    brand: 'huebsch',
    machineType: 'washer',
    capacityLabel: '20 lb',
    quantity: 10,
    unitReplacementCost: 7_200,
    ageYears: 11.4,
    condition: 'fair',
    serialNumber: '1507019482',
    manufactureLabel: 'Jul 2015',
    serialVerified: true,
    isHighSpeed200G: false,
  },
  {
    id: 'sample-sq-stack30',
    label: 'Speed Queen 30 lb Stack Dryers (2-Pocket)',
    brand: 'speed_queen',
    machineType: 'stack',
    capacityLabel: '2x30 lb',
    quantity: 14,
    unitReplacementCost: 9_600,
    ageYears: 9.8,
    condition: 'good',
    serialNumber: '1703044120',
    manufactureLabel: 'Mar 2017',
    serialVerified: true,
  },
  {
    id: 'sample-may-tl',
    label: 'Maytag Commercial Top-Load Washers',
    brand: 'maytag',
    machineType: 'washer',
    capacityLabel: '18 lb',
    quantity: 6,
    unitReplacementCost: 1_950,
    ageYears: 13.0,
    condition: 'poor',
    serialNumber: 'C31410294',
    manufactureLabel: 'Apr 2013 (Wk 14)',
    serialVerified: true,
    isHighSpeed200G: false,
  },
  {
    id: 'sample-anc-wh',
    label: 'Commercial Tankless Water Heater + Changer Package',
    brand: 'other',
    machineType: 'ancillary',
    capacityLabel: 'Utility Pkg',
    quantity: 1,
    unitReplacementCost: 24_000,
    ageYears: 7.0,
    condition: 'good',
    serialVerified: false,
  },
];


