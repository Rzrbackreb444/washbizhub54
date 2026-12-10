/**
 * WashBizHub Dynamic U.S. Market Benchmarks Engine.
 *
 * Deterministically computes local commercial laundry vend-price benchmarks,
 * utility operating margin impact, and median SDE valuation multiples from
 * live U.S. Census ACS, HUD Small Area FMR (SAFMR), and NREL/EIA utility tariffs.
 */

export interface MarketBenchmarkInput {
  slug: string;
  label: string;
  stateCode: string;
  kind: 'metro' | 'state';
  renterSharePct: number;
  medianHouseholdIncomeUsd: number;
  /** Live HUD SAFMR 1BR rent ($/mo) if available */
  hudOneBrFmrUsd: number | null;
  /** Live HUD SAFMR 2BR rent ($/mo) or Census Median Gross Rent ($/mo) */
  hudTwoBrFmrUsd: number | null;
  /** Live NREL/EIA commercial electricity rate (cents/kWh) */
  electricCentsPerKwh: number;
  /** Live NREL/EIA commercial natural gas rate ($/Mcf) */
  gasDollarsPerMcf: number;
  /** Telemetry source provenance */
  censusLive: boolean;
  hudLive: boolean;
  eiaLive: boolean;
  utilityPeriod?: string;
  fetchedAt?: string;
}

export interface DynamicMarketBenchmark {
  slug: string;
  label: string;
  stateCode: string;
  kind: 'metro' | 'state';
  renterSharePct: number;
  medianHouseholdIncomeUsd: number;
  hudOneBrFmrUsd: number;
  hudTwoBrFmrUsd: number;
  electricCentsPerKwh: number;
  gasDollarsPerMcf: number;
  gasDollarsPerTherm: number;
  /** Dynamically computed HUD SAFMR-calibrated vend-price benchmarks */
  vendPrice20lbUsd: number;
  vendPrice40lbUsd: number;
  vendPrice60lbUsd: number;
  wdfRatePerLbUsd: number;
  vendCeilingTier: 'Premium' | 'Strong' | 'Standard';
  /** Utility operating drag estimate (% of gross revenue) */
  estimatedUpgPct: number;
  /** Dynamically computed median valuation multiple & range */
  medianSdeMultiple: number;
  sdeMultipleLow: number;
  sdeMultipleHigh: number;
  sdeMultipleBand: string;
  /** Composite 0–100 market attractiveness index */
  marketScore100: number;
  sources: {
    censusLive: boolean;
    hudLive: boolean;
    eiaLive: boolean;
    utilityPeriod: string;
    fetchedAt: string;
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundToQuarter(val: number): number {
  return Math.round(val * 4) / 4;
}

/**
 * Pure deterministic commercial laundry benchmark calculator.
 * Calibrates washer vend pricing (20/40/60 lb), WDF $/lb, utility UPG drag,
 * and median SDE acquisition multiple from Census, HUD SAFMR, and NREL/EIA inputs.
 */
export function computeDynamicMarketBenchmark(
  input: MarketBenchmarkInput
): DynamicMarketBenchmark {
  const renterSharePct = Number(clamp(input.renterSharePct || 35, 18, 82).toFixed(1));
  const medianHouseholdIncomeUsd = Math.round(
    clamp(input.medianHouseholdIncomeUsd || 68_000, 32_000, 165_000)
  );
  const electricCentsPerKwh = Number(clamp(input.electricCentsPerKwh || 13.5, 6.5, 48).toFixed(2));
  const gasDollarsPerMcf = Number(clamp(input.gasDollarsPerMcf || 11.2, 4.5, 36).toFixed(2));
  const gasDollarsPerTherm = Number((gasDollarsPerMcf / 10.38).toFixed(2));

  // Derive HUD 2BR / 1BR benchmarks (uses live HUD SAFMR when present, else income-calibrated rent baseline)
  const hudTwoBrFmrUsd = Math.round(
    input.hudTwoBrFmrUsd && input.hudTwoBrFmrUsd > 500
      ? input.hudTwoBrFmrUsd
      : clamp(Math.round((medianHouseholdIncomeUsd / 12) * 0.285), 950, 3_650)
  );
  const hudOneBrFmrUsd = Math.round(
    input.hudOneBrFmrUsd && input.hudOneBrFmrUsd > 400
      ? input.hudOneBrFmrUsd
      : Math.round(hudTwoBrFmrUsd * 0.82)
  );

  // HUD SAFMR & local purchasing-power vend-price elasticity index (1.00 = $1,600 national 2BR baseline)
  const rentIndex = clamp(hudTwoBrFmrUsd / 1_600, 0.72, 1.95);
  const incomeIndex = clamp(medianHouseholdIncomeUsd / 75_000, 0.72, 1.55);
  const compositePricingIndex = rentIndex * 0.65 + incomeIndex * 0.35;

  const vendPrice20lbUsd = Number(
    clamp(roundToQuarter(3.75 * compositePricingIndex), 2.75, 6.75).toFixed(2)
  );
  const vendPrice40lbUsd = Number(
    clamp(roundToQuarter(vendPrice20lbUsd * 1.62), 4.75, 10.75).toFixed(2)
  );
  const vendPrice60lbUsd = Number(
    clamp(roundToQuarter(vendPrice20lbUsd * 2.25), 6.5, 14.5).toFixed(2)
  );
  const wdfRatePerLbUsd = Number(
    clamp(Math.round((1.65 * compositePricingIndex) * 20) / 20, 1.35, 3.15).toFixed(2)
  );

  const vendCeilingTier: DynamicMarketBenchmark['vendCeilingTier'] =
    hudTwoBrFmrUsd >= 1_950 || vendPrice20lbUsd >= 4.75
      ? 'Premium'
      : hudTwoBrFmrUsd >= 1_375 || vendPrice20lbUsd >= 3.75
        ? 'Strong'
        : 'Standard';

  // Estimate UPG % (Utilities as % of Gross) from NREL/EIA electric & gas tariffs relative to US avg (13.2c/kWh, $11.5/Mcf)
  const electricDeltaPct = (electricCentsPerKwh - 13.2) * 0.24;
  const gasDeltaPct = (gasDollarsPerMcf - 11.5) * 0.28;
  const vendOffsetPct = (vendPrice20lbUsd - 4.0) * -1.4; // Higher vend prices cushion UPG %
  const estimatedUpgPct = Number(
    clamp(20.5 + electricDeltaPct + gasDeltaPct + vendOffsetPct, 14.5, 29.5).toFixed(1)
  );

  // Dynamic Median Valuation Multiple (SDE):
  // Base 3.65x + renter density premium + HUD pricing-power premium - utility cost drag
  const renterBonus = clamp((renterSharePct - 32) * 0.024, -0.25, 0.75);
  const pricingBonus = clamp((compositePricingIndex - 1.0) * 0.45, -0.2, 0.45);
  const utilityMarginAdj = clamp((21.0 - estimatedUpgPct) * 0.045, -0.35, 0.3);

  const medianSdeMultiple = Number(
    clamp(3.65 + renterBonus + pricingBonus + utilityMarginAdj, 3.15, 4.75).toFixed(2)
  );
  const sdeMultipleLow = Number(Math.max(2.85, medianSdeMultiple - 0.35).toFixed(2));
  const sdeMultipleHigh = Number(Math.min(5.25, medianSdeMultiple + 0.45).toFixed(2));
  const sdeMultipleBand = `${sdeMultipleLow.toFixed(1)}x–${sdeMultipleHigh.toFixed(1)}x SDE`;

  // Composite 0–100 Market Attractiveness Score
  const renterPts = clamp((renterSharePct / 60) * 45, 16, 45);
  const pricingPts = clamp(((compositePricingIndex - 0.65) / 1.1) * 30, 10, 30);
  const utilityPts = clamp(((30 - estimatedUpgPct) / 16) * 25, 6, 25);
  const marketScore100 = Math.round(clamp(renterPts + pricingPts + utilityPts, 42, 97));

  return {
    slug: input.slug,
    label: input.label,
    stateCode: input.stateCode,
    kind: input.kind,
    renterSharePct,
    medianHouseholdIncomeUsd,
    hudOneBrFmrUsd,
    hudTwoBrFmrUsd,
    electricCentsPerKwh,
    gasDollarsPerMcf,
    gasDollarsPerTherm,
    vendPrice20lbUsd,
    vendPrice40lbUsd,
    vendPrice60lbUsd,
    wdfRatePerLbUsd,
    vendCeilingTier,
    estimatedUpgPct,
    medianSdeMultiple,
    sdeMultipleLow,
    sdeMultipleHigh,
    sdeMultipleBand,
    marketScore100,
    sources: {
      censusLive: input.censusLive,
      hudLive: input.hudLive,
      eiaLive: input.eiaLive,
      utilityPeriod: input.utilityPeriod || '2026',
      fetchedAt: input.fetchedAt || new Date().toISOString(),
    },
  };
}
