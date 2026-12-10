/**
 * Institutional Commercial Laundry Fix-or-Replace Decision Engine.
 *
 * Unlike simplistic one-off cost calculators, this engine evaluates:
 *  1. Brand-specific depreciated Fair Market Value (piecewise curve via equipmentValuation.ts)
 *     and the industry 50% Repair-to-FMV rule.
 *  2. Realistic net-margin downtime revenue loss (not inflated gross revenue).
 *  3. Annualized Total Cost of Ownership (TCO):
 *     - Repair path: (one-time repair + repair downtime + expected recurring annual maintenance
 *       over remaining effective life) / remaining effective years.
 *     - Replace path: (replacement CapEx + replacement lead-time downtime - salvage credit) /
 *       new useful life - annual utility & high-spin efficiency savings.
 *  4. Net payback months on replacement incremental capital based on avoided recurring repair
 *     drain, utility savings, and modest uptime/vend improvement.
 */

import {
  calculateDepreciatedUnitValue,
  EQUIPMENT_BRAND_PROFILES,
  SALVAGE_FLOOR_RATIO,
  type EquipmentBrandId,
  type EquipmentConditionId,
} from './equipmentValuation.ts';

export type FixOrReplaceMachineType = 'washer' | 'dryer' | 'stack';

export type FixOrReplaceVerdict = 'repair' | 'monitor_and_budget' | 'replace';

export interface FixOrReplaceInput {
  brand: EquipmentBrandId;
  machineType: FixOrReplaceMachineType;
  machineAgeYears: number;
  /** 0-100 overall mechanical health score (maps to condition multiplier if needed) */
  healthScore: number;
  /** Average gross daily vend revenue for THIS single machine ($/day; commercial avg $14-$45) */
  dailyRevenueUsd: number;
  /** Parts + technician labor for the immediate repair */
  repairCostUsd: number;
  /** New machine MSRP + delivery/rigging/installation */
  replacementCostUsd: number;
  /** Expected extra months of reliable service this repair buys */
  expectedRepairExtensionMonths: number;
  /** Days machine sits out-of-order waiting on repair parts/tech (default 1-2) */
  repairDowntimeDays?: number;
  /** Days machine sits out-of-order waiting on new unit delivery & install (default 10-14) */
  replaceDowntimeDays?: number;
  /** Optional parts spend on this unit over the last 30 days (flags >$500/30-day Doctrine threshold) */
  partsSpendLast30DaysUsd?: number;
}

export interface FixOrReplaceResult {
  verdict: FixOrReplaceVerdict;
  headline: string;
  rationale: string;
  brandLabel: string;
  brandUsefulLifeYears: number;
  estimatedUnitFmvUsd: number;
  salvageCreditUsd: number;
  repairToFmvPercent: number;
  /** Immediate out-of-pocket + net margin downtime loss for repair */
  totalRepairOutlayUsd: number;
  /** Immediate out-of-pocket + net margin downtime loss - salvage for replace */
  totalReplaceOutlayUsd: number;
  repairDowntimeLossUsd: number;
  replaceDowntimeLossUsd: number;
  /** Apples-to-apples annualized ownership cost for each path */
  annualizedRepairCostUsd: number;
  annualizedReplaceCostUsd: number;
  /** Positive means replacement is cheaper per year; negative means repair is cheaper per year */
  annualizedSavingsIfReplacedUsd: number;
  /** Effective remaining life in years after factoring age + health score */
  effectiveRemainingYears: number;
  /** Estimated annual water/gas/electric savings from replacing an aging unit */
  annualUtilitySavingsUsd: number;
  /** Estimated payback in months for incremental replacement CapEx (null if > 180 mo or no positive net benefit) */
  replacementPaybackMonths: number | null;
  healthRisk: 'low' | 'moderate' | 'high';
  /** Parts spend in last 30 days on this machine */
  partsSpendLast30DaysUsd: number;
  /** True when last 30-day parts spend exceeds $500 Doctrine predictive alert threshold */
  exceeds500PartsSpend30d: boolean;
  /** 25% of depreciated machine FMV Fix-vs-Replace alert ceiling */
  twentyFivePercentFmvCapUsd: number;
  /** True when repair quote >= 25% of depreciated machine FMV */
  exceeds25PercentFmvThreshold: boolean;
  /** 0-100 Predictive Maintenance Health Score incorporating 30d spend, age, and repair-to-FMV */
  predictiveMaintenanceHealthScore: number;
  triggers: string[];
}

export const MACHINE_TYPE_DEFAULTS: Record<
  FixOrReplaceMachineType,
  {
    label: string;
    defaultDailyRevenueUsd: number;
    defaultReplacementCostUsd: number;
    defaultRepairDowntimeDays: number;
    defaultReplaceDowntimeDays: number;
    /** Contribution margin after variable water/gas/electric per vend */
    netContributionMargin: number;
  }
> = {
  washer: {
    label: 'Commercial Washer-Extractor',
    defaultDailyRevenueUsd: 24,
    defaultReplacementCostUsd: 9_500,
    defaultRepairDowntimeDays: 2,
    defaultReplaceDowntimeDays: 14,
    netContributionMargin: 0.72,
  },
  dryer: {
    label: 'Commercial Tumbler Dryer',
    defaultDailyRevenueUsd: 16,
    defaultReplacementCostUsd: 6_200,
    defaultRepairDowntimeDays: 2,
    defaultReplaceDowntimeDays: 12,
    netContributionMargin: 0.74,
  },
  stack: {
    label: 'Stack Dryer / Washer-Dryer Combo',
    defaultDailyRevenueUsd: 32,
    defaultReplacementCostUsd: 10_800,
    defaultRepairDowntimeDays: 2,
    defaultReplaceDowntimeDays: 16,
    netContributionMargin: 0.73,
  },
};

export function healthScoreToCondition(healthScore: number): EquipmentConditionId {
  if (healthScore >= 85) return 'excellent';
  if (healthScore >= 65) return 'good';
  if (healthScore >= 40) return 'fair';
  return 'poor';
}

export function evaluateFixOrReplace(input: FixOrReplaceInput): FixOrReplaceResult {
  const profile = EQUIPMENT_BRAND_PROFILES[input.brand] ?? EQUIPMENT_BRAND_PROFILES.other;
  const typeMeta = MACHINE_TYPE_DEFAULTS[input.machineType] ?? MACHINE_TYPE_DEFAULTS.washer;

  const safeAge = Math.max(0, Math.min(30, Number.isFinite(input.machineAgeYears) ? input.machineAgeYears : 8));
  const safeHealth = Math.max(0, Math.min(100, Number.isFinite(input.healthScore) ? input.healthScore : 65));
  const safeDaily = Math.max(0, Math.min(500, Number.isFinite(input.dailyRevenueUsd) ? input.dailyRevenueUsd : typeMeta.defaultDailyRevenueUsd));
  const safeRepair = Math.max(0, Number.isFinite(input.repairCostUsd) ? input.repairCostUsd : 0);
  const safeReplace = Math.max(500, Number.isFinite(input.replacementCostUsd) ? input.replacementCostUsd : typeMeta.defaultReplacementCostUsd);
  const safeExtMonths = Math.max(3, Math.min(120, Number.isFinite(input.expectedRepairExtensionMonths) ? input.expectedRepairExtensionMonths : 18));

  const repairDowntimeDays = Math.max(
    0,
    Math.min(30, input.repairDowntimeDays ?? typeMeta.defaultRepairDowntimeDays)
  );
  const replaceDowntimeDays = Math.max(
    0,
    Math.min(60, input.replaceDowntimeDays ?? typeMeta.defaultReplaceDowntimeDays)
  );

  const condition = healthScoreToCondition(safeHealth);
  const estimatedUnitFmvUsd = calculateDepreciatedUnitValue({
    replacementCost: safeReplace,
    brand: profile.id,
    ageYears: safeAge,
    condition,
  });

  // Realistic trade-in / salvage recovery when replacing an existing commercial unit
  const salvageCreditUsd = Math.round(
    Math.min(estimatedUnitFmvUsd * 0.5, safeReplace * SALVAGE_FLOOR_RATIO)
  );

  // Lost NET contribution margin during out-of-order days (variable utilities aren't spent while down)
  const repairDowntimeLossUsd = Math.round(safeDaily * repairDowntimeDays * typeMeta.netContributionMargin);
  const replaceDowntimeLossUsd = Math.round(safeDaily * replaceDowntimeDays * typeMeta.netContributionMargin);

  const totalRepairOutlayUsd = Math.round(safeRepair + repairDowntimeLossUsd);
  const totalReplaceOutlayUsd = Math.max(
    0,
    Math.round(safeReplace + replaceDowntimeLossUsd - salvageCreditUsd)
  );

  const repairToFmvPercent =
    estimatedUnitFmvUsd > 0 ? Math.round((safeRepair / estimatedUnitFmvUsd) * 100) : 100;

  // Effective remaining life is bounded by both the operator's expected extension and remaining useful life
  const physicalRemainingYears = Math.max(0.5, profile.usefulLife - safeAge);
  const extensionYears = safeExtMonths / 12;
  const healthFactor = 0.55 + (safeHealth / 100) * 0.45; // 0.55 at 0 health -> 1.0 at 100 health
  const effectiveRemainingYears = Number(
    Math.max(0.35, Math.min(extensionYears, physicalRemainingYears) * healthFactor).toFixed(2)
  );

  // Aging machines incur escalating secondary maintenance (seals, valves, belts, relays)
  const ageEscalator =
    safeAge >= profile.usefulLife
      ? 2.2
      : safeAge >= profile.usefulLife * 0.7
        ? 1.55
        : safeAge >= 5
          ? 1.15
          : 0.75;
  const healthEscalator = safeHealth < 40 ? 1.75 : safeHealth < 65 ? 1.25 : 0.9;
  const expectedRecurringAnnualMaintUsd = Math.round(
    safeReplace * profile.annualMaintenance * ageEscalator * healthEscalator
  );

  // New commercial equipment utility efficiency gain (water + gas extraction savings on aging machines)
  const utilityEfficiencyFactor =
    safeAge >= 10
      ? input.machineType === 'washer'
        ? 0.09
        : 0.06
      : safeAge >= 6
        ? 0.04
        : 0.015;
  const annualGrossRevenue = safeDaily * 365;
  const annualUtilitySavingsUsd = Math.round(annualGrossRevenue * utilityEfficiencyFactor);

  // Annualized Total Cost of Ownership (Apples-to-Apples)
  const annualizedRepairCostUsd = Math.round(
    totalRepairOutlayUsd / effectiveRemainingYears + expectedRecurringAnnualMaintUsd
  );

  // New machine starts with lower baseline maintenance (first half of life ~55% of mid-life avg)
  const newUnitBaselineAnnualMaintUsd = Math.round(safeReplace * profile.annualMaintenance * 0.55);
  const annualizedReplaceCostUsd = Math.max(
    100,
    Math.round(
      totalReplaceOutlayUsd / profile.usefulLife +
        newUnitBaselineAnnualMaintUsd -
        annualUtilitySavingsUsd
    )
  );

  const annualizedSavingsIfReplacedUsd = annualizedRepairCostUsd - annualizedReplaceCostUsd;

  // Replacement payback months: incremental CapEx vs annual recurring maint avoided + utility savings + uptime lift
  const incrementalCapexUsd = Math.max(0, totalReplaceOutlayUsd - totalRepairOutlayUsd);
  const avoidedAnnualMaintDelta = Math.max(
    0,
    expectedRecurringAnnualMaintUsd - newUnitBaselineAnnualMaintUsd
  );
  // Modest 4% vend/uptime lift on a brand-new machine replacing a poor/aged unit
  const uptimeLiftAnnualUsd =
    safeHealth < 55 || safeAge >= 10
      ? Math.round(annualGrossRevenue * 0.04 * typeMeta.netContributionMargin)
      : 0;
  const annualCashBenefitOfNewUsd =
    avoidedAnnualMaintDelta + annualUtilitySavingsUsd + uptimeLiftAnnualUsd;

  let replacementPaybackMonths: number | null = null;
  if (incrementalCapexUsd === 0) {
    replacementPaybackMonths = 0;
  } else if (annualCashBenefitOfNewUsd > 0) {
    const rawMonths = (incrementalCapexUsd / annualCashBenefitOfNewUsd) * 12;
    replacementPaybackMonths = rawMonths <= 180 ? Number(rawMonths.toFixed(1)) : null;
  }

  const partsSpendLast30DaysUsd = Math.max(
    0,
    Math.round(Number.isFinite(input.partsSpendLast30DaysUsd) ? (input.partsSpendLast30DaysUsd ?? 0) : 0)
  );
  const exceeds500PartsSpend30d = partsSpendLast30DaysUsd > 500;
  const twentyFivePercentFmvCapUsd = Math.round(estimatedUnitFmvUsd * 0.25);
  const exceeds25PercentFmvThreshold = repairToFmvPercent >= 25;

  const ageRatioPenalty = Math.min(28, Math.round((safeAge / Math.max(1, profile.usefulLife)) * 22));
  const spend30dPenalty = exceeds500PartsSpend30d
    ? Math.min(25, 12 + Math.round((partsSpendLast30DaysUsd - 500) / 80))
    : Math.round((partsSpendLast30DaysUsd / 500) * 6);
  const fmvPenalty = exceeds25PercentFmvThreshold ? Math.min(20, Math.round((repairToFmvPercent - 20) * 0.5)) : 0;
  const predictiveMaintenanceHealthScore = Math.max(
    5,
    Math.min(100, Math.round(safeHealth - ageRatioPenalty * 0.45 - spend30dPenalty - fmvPenalty))
  );

  const healthRisk: 'low' | 'moderate' | 'high' =
    predictiveMaintenanceHealthScore < 45 || exceeds500PartsSpend30d
      ? 'high'
      : predictiveMaintenanceHealthScore < 68 || exceeds25PercentFmvThreshold
        ? 'moderate'
        : 'low';

  const triggers: string[] = [];
  if (exceeds500PartsSpend30d) {
    triggers.push(
      `30-day parts spend ($${partsSpendLast30DaysUsd.toLocaleString('en-US')}) exceeds the $500/30-day Predictive Maintenance threshold — high risk of cascading failure.`
    );
  }
  if (repairToFmvPercent >= 50) {
    triggers.push(
      `Repair quote is ${repairToFmvPercent}% of depreciated FMV ($${estimatedUnitFmvUsd.toLocaleString('en-US')}) — crosses the 50% Hard Replace ceiling.`
    );
  } else if (exceeds25PercentFmvThreshold) {
    triggers.push(
      `Repair quote (${repairToFmvPercent}% of FMV) crosses the 25% of Machine FMV Fix-vs.-Replace threshold ($${twentyFivePercentFmvCapUsd.toLocaleString('en-US')}).`
    );
  }
  if (safeAge >= profile.usefulLife) {
    triggers.push(
      `Machine age (${safeAge} yrs) has reached or exceeded the ${profile.label} ${profile.usefulLife}-yr commercial benchmark.`
    );
  }
  if (safeHealth < 35) {
    triggers.push(`Critical mechanical health score (${safeHealth}/100) indicates high risk of repeat downtime.`);
  }
  if (annualizedSavingsIfReplacedUsd > 0) {
    triggers.push(
      `Replacing lowers annualized ownership cost by $${annualizedSavingsIfReplacedUsd.toLocaleString('en-US')}/yr vs. keeping this unit patched.`
    );
  }

  let verdict: FixOrReplaceVerdict = 'repair';
  if (
    totalRepairOutlayUsd >= totalReplaceOutlayUsd ||
    (repairToFmvPercent >= 50 && (safeAge >= profile.usefulLife * 0.65 || safeHealth < 55)) ||
    safeHealth < 30 ||
    (safeAge >= profile.usefulLife && repairToFmvPercent >= 35) ||
    (annualizedSavingsIfReplacedUsd > 250 && effectiveRemainingYears < 1.25)
  ) {
    verdict = 'replace';
  } else if (
    repairToFmvPercent >= 35 ||
    annualizedSavingsIfReplacedUsd > 0 ||
    safeHealth < 55 ||
    safeAge >= profile.usefulLife * 0.8
  ) {
    verdict = 'monitor_and_budget';
  }

  let headline: string;
  let rationale: string;
  if (verdict === 'replace') {
    headline = 'Replace This Machine — Repair Capital Is Better Applied to a New Unit';
    rationale = `At ${safeAge} years old and ${safeHealth}/100 health, a $${safeRepair.toLocaleString('en-US')} repair equals ${repairToFmvPercent}% of the unit's ~$${estimatedUnitFmvUsd.toLocaleString('en-US')} fair-market value. Replacing amortizes to $${annualizedReplaceCostUsd.toLocaleString('en-US')}/yr vs. $${annualizedRepairCostUsd.toLocaleString('en-US')}/yr to keep patching this machine.`;
  } else if (verdict === 'monitor_and_budget') {
    headline = 'Repair Now, But Budget Replacement Within 12–24 Months';
    rationale = `The immediate $${totalRepairOutlayUsd.toLocaleString('en-US')} outlay (including net downtime) keeps cash flowing today, but age (${safeAge} yrs) and condition (${safeHealth}/100) mean secondary repairs are likely. Cap future spend and price a financed retool.`;
  } else {
    headline = 'Repair Is the Higher-ROI Call';
    rationale = `The repair is only ${repairToFmvPercent}% of this ${profile.label}'s ~$${estimatedUnitFmvUsd.toLocaleString('en-US')} fair-market value and keeps annualized ownership cost at $${annualizedRepairCostUsd.toLocaleString('en-US')}/yr while preserving ~$${(totalReplaceOutlayUsd - totalRepairOutlayUsd).toLocaleString('en-US')} in CapEx.`;
  }

  return {
    verdict,
    headline,
    rationale,
    brandLabel: profile.label,
    brandUsefulLifeYears: profile.usefulLife,
    estimatedUnitFmvUsd,
    salvageCreditUsd,
    repairToFmvPercent,
    totalRepairOutlayUsd,
    totalReplaceOutlayUsd,
    repairDowntimeLossUsd,
    replaceDowntimeLossUsd,
    annualizedRepairCostUsd,
    annualizedReplaceCostUsd,
    annualizedSavingsIfReplacedUsd,
    effectiveRemainingYears,
    annualUtilitySavingsUsd,
    replacementPaybackMonths,
    healthRisk,
    partsSpendLast30DaysUsd,
    exceeds500PartsSpend30d,
    twentyFivePercentFmvCapUsd,
    exceeds25PercentFmvThreshold,
    predictiveMaintenanceHealthScore,
    triggers,
  };
}
