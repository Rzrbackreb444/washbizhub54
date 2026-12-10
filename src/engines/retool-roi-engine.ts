/**
 * WashBizHub Machine-Mix Retool & Section 179 Tax-Shield ROI Engine
 *
 * Models real-world commercial laundromat equipment upgrades grounded in
 * live metro/EIA utility tariffs and HUD vend-price power:
 *  - Replacing tired small hard-mounts with high-margin 40lb / 60lb / 80lb 200G soft-mounts
 *  - Full-fleet cashless card/app reader conversion (Nayax / CCI / SpyderWash)
 *  - Commercial high-efficiency boiler / water-heater retrofit
 *  - Section 179 / Bonus Depreciation Year-1 tax shield calculation
 *  - 200G high-extract water & dryer-gas utility savings + vend-price uplift
 */

import type { BovValuationInput, BovValuationResult } from './bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import { getEffectiveWaterSewerRatePerCcf, getStateUtilityProfile } from '../../shared/data/usMarketCalibration';

export interface RetoolScenarioInput {
  replaceWith40LbCount: number;
  replaceWith60LbCount: number;
  replaceWith80LbCount: number;
  upgradeCardReadersFullFleet: boolean;
  upgradeHighEffBoiler: boolean;
  marginalTaxBracketPct: number; // e.g. 32, 35, 37
}

export interface RetoolRoiResult {
  totalWashersReplaced: number;
  equipmentCostUsd: number;
  riggingAndInstallUsd: number;
  cardSystemCostUsd: number;
  boilerCostUsd: number;
  grossTurnkeyCapexUsd: number;
  section179TaxShieldUsd: number;
  afterTaxNetCashCostUsd: number;
  annualVendUpliftUsd: number;
  annualUtilitySavingsUsd: number;
  annualCardConvenienceLiftUsd: number;
  totalAnnualSdeLiftUsd: number;
  projectedEquityValueLiftUsd: number;
  netEquityCreatedAfterCapexUsd: number;
  preTaxPaybackMonths: number;
  afterTaxPaybackMonths: number;
  year1AfterTaxRoiPct: number;
  localWaterTariffPerCcfUsd: number;
  localElectricCentsPerKwh: number;
  consultantSummary: string;
}

// Grounded 2026 distributor turnkey equipment pricing (Huebsch / Dexter / Speed Queen / Electrolux 200G+)
const COST_40LB_200G = 14_800;
const COST_60LB_200G = 21_500;
const COST_80LB_200G = 29_500;
const RIGGING_INSTALL_PER_WASHER = 2_600;
const CARD_READER_PER_MACHINE = 425;
const CARD_KIOSK_NETWORK_BASE = 4_800;
const HIGH_EFF_BOILER_TURNKEY = 26_000;

export function getRecommendedRetoolPreset(
  input: BovValuationInput,
  result: BovValuationResult
): RetoolScenarioInput {
  const machines = Math.max(18, result.estimatedMachineCount || input.totalMachines || 44);
  const scale = machines >= 60 ? 1.3 : machines >= 40 ? 1.0 : 0.7;
  const needsCard = input.revenueVerification !== 'utility_card_verified';
  const oldFleet = input.equipmentAgeBand === '10_14' || input.equipmentAgeBand === '15_plus';

  return {
    replaceWith40LbCount: Math.max(2, Math.round(4 * scale)),
    replaceWith60LbCount: Math.max(2, Math.round(4 * scale)),
    replaceWith80LbCount: Math.max(1, Math.round(2 * scale)),
    upgradeCardReadersFullFleet: needsCard,
    upgradeHighEffBoiler: oldFleet,
    marginalTaxBracketPct: 35,
  };
}

export function evaluateRetoolRoi(
  bovInput: BovValuationInput,
  bovResult: BovValuationResult,
  retool: RetoolScenarioInput,
  enrichment?: BovEnrichmentResponse | null
): RetoolRoiResult {
  const c40 = Math.max(0, Math.min(30, Math.round(retool.replaceWith40LbCount)));
  const c60 = Math.max(0, Math.min(30, Math.round(retool.replaceWith60LbCount)));
  const c80 = Math.max(0, Math.min(20, Math.round(retool.replaceWith80LbCount)));
  const totalWashersReplaced = c40 + c60 + c80;

  const utilityProfile = getStateUtilityProfile(bovInput.locationQuery);
  const waterTariff = getEffectiveWaterSewerRatePerCcf(bovInput.locationQuery).ratePerCcfUsd;
  const electricCents =
    enrichment?.signals.utilitySolar.electricCentsPerKwh ?? utilityProfile.electricCentsPerKwh ?? 15.2;

  const equipmentCostUsd =
    c40 * COST_40LB_200G + c60 * COST_60LB_200G + c80 * COST_80LB_200G;
  const riggingAndInstallUsd = totalWashersReplaced * RIGGING_INSTALL_PER_WASHER;

  const totalFleet = Math.max(18, bovResult.estimatedMachineCount || bovInput.totalMachines || 44);
  const cardSystemCostUsd = retool.upgradeCardReadersFullFleet
    ? totalFleet * CARD_READER_PER_MACHINE + CARD_KIOSK_NETWORK_BASE
    : 0;
  const boilerCostUsd = retool.upgradeHighEffBoiler ? HIGH_EFF_BOILER_TURNKEY : 0;

  const grossTurnkeyCapexUsd =
    equipmentCostUsd + riggingAndInstallUsd + cardSystemCostUsd + boilerCostUsd;

  // Section 179 (2026 limit > $1.25M for qualifying Section 1245 commercial laundry equipment)
  const taxRate = Math.max(0.15, Math.min(0.45, retool.marginalTaxBracketPct / 100));
  const section179TaxShieldUsd = Math.round(grossTurnkeyCapexUsd * taxRate);
  const afterTaxNetCashCostUsd = Math.max(0, grossTurnkeyCapexUsd - section179TaxShieldUsd);

  // Market pricing power multiplier from HUD / metro vend index
  const vendIndex =
    enrichment?.signals.catchment.vendPriceCeilingIndex === 'Premium'
      ? 1.18
      : enrichment?.signals.catchment.vendPriceCeilingIndex === 'Moderate'
        ? 0.94
        : 1.04;

  // Incremental net vend revenue per upgraded big-capacity 200G washer (higher vend + higher turns)
  // Conservative incremental net vend/day: 40lb (+$5.25/day), 60lb (+$8.50/day), 80lb (+$12.25/day)
  const dailyVendLift = (c40 * 5.25 + c60 * 8.5 + c80 * 12.25) * vendIndex;
  const annualVendUpliftUsd = Math.round(dailyVendLift * 365 * 0.85); // 85% drops to SDE after marginal utilities

  // 200G high-extract savings: saves ~4.5 gallons/wash vs older hard-mounts + cuts dryer gas 18% on extracted loads
  const annualWaterGallonsSaved = totalWashersReplaced * 3.8 * 365 * 4.5;
  const waterSavingsUsd = (annualWaterGallonsSaved / 748.052) * waterTariff;
  const dryerGasAndElectricSavingsUsd =
    totalWashersReplaced * 340 * (electricCents / 15.0) +
    (retool.upgradeHighEffBoiler ? Math.round(bovInput.annualUtilities * 0.085) : 0);
  const annualUtilitySavingsUsd = Math.round(waterSavingsUsd + dryerGasAndElectricSavingsUsd);

  // Card/App reader conversion: empirically lifts average vend ticket & turns ~8% net after 2.9% processing fee
  const annualCardConvenienceLiftUsd = retool.upgradeCardReadersFullFleet
    ? Math.round(bovInput.annualGrossRevenue * 0.055)
    : 0;

  const totalAnnualSdeLiftUsd =
    annualVendUpliftUsd + annualUtilitySavingsUsd + annualCardConvenienceLiftUsd;

  // Value creation multiple: modernized 200G + card store also expands exit multiple by +0.20x to +0.35x
  const exitMult = Math.min(5.25, bovResult.impliedMultiple + (retool.upgradeCardReadersFullFleet ? 0.25 : 0.15));
  const projectedEquityValueLiftUsd = Math.round(totalAnnualSdeLiftUsd * exitMult);
  const netEquityCreatedAfterCapexUsd = projectedEquityValueLiftUsd - afterTaxNetCashCostUsd;

  const preTaxPaybackMonths =
    totalAnnualSdeLiftUsd > 0
      ? Number(((grossTurnkeyCapexUsd / totalAnnualSdeLiftUsd) * 12).toFixed(1))
      : 0;
  const afterTaxPaybackMonths =
    totalAnnualSdeLiftUsd > 0
      ? Number(((afterTaxNetCashCostUsd / totalAnnualSdeLiftUsd) * 12).toFixed(1))
      : 0;
  const year1AfterTaxRoiPct =
    afterTaxNetCashCostUsd > 0
      ? Number(((totalAnnualSdeLiftUsd / afterTaxNetCashCostUsd) * 100).toFixed(1))
      : 0;

  const consultantSummary =
    grossTurnkeyCapexUsd === 0
      ? 'Select big-capacity 200G washers, card readers, or boiler upgrade to model exact payback and Section 179 tax shield.'
      : `Replacing ${totalWashersReplaced} washers${retool.upgradeCardReadersFullFleet ? ' + full-fleet card readers' : ''}${retool.upgradeHighEffBoiler ? ' + high-efficiency boiler' : ''} costs ${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(grossTurnkeyCapexUsd)} gross (${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(afterTaxNetCashCostUsd)} after Sec. 179 shield), adding +${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(totalAnnualSdeLiftUsd)}/yr SDE (${afterTaxPaybackMonths} mo after-tax payback).`;

  return {
    totalWashersReplaced,
    equipmentCostUsd,
    riggingAndInstallUsd,
    cardSystemCostUsd,
    boilerCostUsd,
    grossTurnkeyCapexUsd,
    section179TaxShieldUsd,
    afterTaxNetCashCostUsd,
    annualVendUpliftUsd,
    annualUtilitySavingsUsd,
    annualCardConvenienceLiftUsd,
    totalAnnualSdeLiftUsd,
    projectedEquityValueLiftUsd,
    netEquityCreatedAfterCapexUsd,
    preTaxPaybackMonths,
    afterTaxPaybackMonths,
    year1AfterTaxRoiPct,
    localWaterTariffPerCcfUsd: Number(waterTariff.toFixed(2)),
    localElectricCentsPerKwh: Number(electricCents.toFixed(1)),
    consultantSummary,
  };
}
