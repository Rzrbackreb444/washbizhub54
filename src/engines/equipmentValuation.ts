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
  const age = Math.max(0, Number.isFinite(ageYears) ? ageYears : 0);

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
  const cost = Math.max(0, params.replacementCost);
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
  const safeAge = Math.max(0, Number.isFinite(ageYears) ? ageYears : 0);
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
  return 17;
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
  const ageYears = Math.max(0, Math.min(30, Number.isFinite(input.averageAgeYears) ? input.averageAgeYears : 8));
  const residualRatioBeforeCondition = calculatePiecewiseResidualRatio(profile.id, ageYears);

  let totalWashers = 0;
  let totalDryers = 0;
  let totalReplacementCost = 0;
  let depreciatedEquipmentFmv = 0;

  const tierBreakdowns: EquipmentTierBreakdown[] = input.tiers.map((tier) => {
    const wCount = Math.max(0, Math.round(tier.washerCount || 0));
    const dCount = Math.max(0, Math.round(tier.dryerCount || 0));
    const wCost = Math.max(0, Math.round(tier.washerUnitCost || 0));
    const dCost = Math.max(0, Math.round(tier.dryerUnitCost || 0));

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
      id: tier.id,
      label: tier.label,
      capacityLabel: tier.capacityLabel,
      washerCount: wCount,
      dryerCount: dCount,
      replacementCost: tierReplacement,
      depreciatedFmv: tierFmv,
    };
  });

  const infrastructureBuildoutValue = Math.max(
    0,
    Math.round(input.infrastructureBuildoutValue || 0)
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
