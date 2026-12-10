/**
 * WashBizHub Store Command Center & Operations Engine (Door 2 — Run & Optimize a Store).
 *
 * Pure deterministic engines aligned with The Laundromat Doctrine (2026) and CLA benchmarks:
 *  1. TPD & Revenue/Sq Ft Tracker (benchmarked against CLA $160/sq ft top-quartile standard)
 *  2. 10-Variable What-If Sensitivity Engine (includes WDF 115 lbs/shift labor break-even
 *     and 15–20% summer seasonal trough modeling)
 *  3. Pickup & Delivery (PUD) Route Profit Optimizer
 */

export const CLA_TOP_QUARTILE_REV_PER_SQFT = 160;
export const CLA_MEDIAN_REV_PER_SQFT = 100;
export const WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT = 115;
export const SUMMER_DIP_BENCHMARK_MIN_PERCENT = 15;
export const SUMMER_DIP_BENCHMARK_MAX_PERCENT = 20;

export interface TpdSqftInput {
  washerCount: number;
  storeSqFt: number;
  avgWasherVendUsd: number;
  monthlySelfServeGrossUsd: number;
  monthlyWdfAndAncillaryGrossUsd: number;
  /** Fraction of self-serve gross coming from washers (typically 0.65–0.70) */
  washerRevenueShare?: number;
}

export interface TpdSqftResult {
  totalAnnualGrossUsd: number;
  annualRevenuePerSqFt: number;
  claTopQuartileGapPerSqFt: number;
  claTopQuartileAnnualUpsideUsd: number;
  claTier: 'elite' | 'top_quartile' | 'median_band' | 'below_median';
  claTierLabel: string;
  estimatedTurnsPerDay: number;
  tpdRating: 'top_decile' | 'strong' | 'healthy' | 'underperforming';
  tpdRatingLabel: string;
  monthlyGrossPerWasherUsd: number;
}

export const DEFAULT_TPD_SQFT_INPUT: TpdSqftInput = {
  washerCount: 32,
  storeSqFt: 2_400,
  avgWasherVendUsd: 4.5,
  monthlySelfServeGrossUsd: 24_500,
  monthlyWdfAndAncillaryGrossUsd: 4_500,
  washerRevenueShare: 0.68,
};

export function evaluateTpdAndRevPerSqFt(input: TpdSqftInput): TpdSqftResult {
  const washers = Math.max(1, Math.round(input.washerCount || 1));
  const sqFt = Math.max(200, Math.round(input.storeSqFt || 200));
  const avgVend = Math.max(1.5, Number(input.avgWasherVendUsd) || 4.5);
  const selfServeMonthly = Math.max(0, Number(input.monthlySelfServeGrossUsd) || 0);
  const wdfAncillaryMonthly = Math.max(0, Number(input.monthlyWdfAndAncillaryGrossUsd) || 0);
  const washerShare = Math.max(0.4, Math.min(0.85, input.washerRevenueShare ?? 0.68));

  const totalMonthlyGross = selfServeMonthly + wdfAncillaryMonthly;
  const totalAnnualGrossUsd = Math.round(totalMonthlyGross * 12);
  const annualRevenuePerSqFt = Number((totalAnnualGrossUsd / sqFt).toFixed(1));
  const claTopQuartileGapPerSqFt = Number(
    (annualRevenuePerSqFt - CLA_TOP_QUARTILE_REV_PER_SQFT).toFixed(1)
  );
  const claTopQuartileAnnualUpsideUsd = Math.max(
    0,
    Math.round((CLA_TOP_QUARTILE_REV_PER_SQFT - annualRevenuePerSqFt) * sqFt)
  );

  let claTier: TpdSqftResult['claTier'] = 'below_median';
  let claTierLabel = 'Below Median (<$100/sq ft)';
  if (annualRevenuePerSqFt >= 200) {
    claTier = 'elite';
    claTierLabel = 'Elite Tier ($200+/sq ft)';
  } else if (annualRevenuePerSqFt >= CLA_TOP_QUARTILE_REV_PER_SQFT) {
    claTier = 'top_quartile';
    claTierLabel = 'CLA Top Quartile ($160+/sq ft)';
  } else if (annualRevenuePerSqFt >= CLA_MEDIAN_REV_PER_SQFT) {
    claTier = 'median_band';
    claTierLabel = 'CLA Median Band ($100–$159/sq ft)';
  }

  const dailyWasherGross = (selfServeMonthly * washerShare) / 30.4;
  const estimatedTurnsPerDay = Number((dailyWasherGross / (washers * avgVend)).toFixed(2));

  let tpdRating: TpdSqftResult['tpdRating'] = 'underperforming';
  let tpdRatingLabel = 'Underperforming (<3.0 TPD)';
  if (estimatedTurnsPerDay >= 6.0) {
    tpdRating = 'top_decile';
    tpdRatingLabel = 'Top Decile (6.0+ TPD)';
  } else if (estimatedTurnsPerDay >= 4.5) {
    tpdRating = 'strong';
    tpdRatingLabel = 'Strong Velocity (4.5–5.9 TPD)';
  } else if (estimatedTurnsPerDay >= 3.0) {
    tpdRating = 'healthy';
    tpdRatingLabel = 'Healthy Baseline (3.0–4.4 TPD)';
  }

  const monthlyGrossPerWasherUsd = Math.round(selfServeMonthly / washers);

  return {
    totalAnnualGrossUsd,
    annualRevenuePerSqFt,
    claTopQuartileGapPerSqFt,
    claTopQuartileAnnualUpsideUsd,
    claTier,
    claTierLabel,
    estimatedTurnsPerDay,
    tpdRating,
    tpdRatingLabel,
    monthlyGrossPerWasherUsd,
  };
}

/**
 * 10-Variable What-If Sensitivity Engine
 */
export interface TenVariableSensitivityInput {
  washerCount: number;
  /** 1. Average washer vend price ($) */
  washerVendPriceUsd: number;
  /** 2. Dryer revenue captured per wash cycle ($) */
  dryerVendPerWashUsd: number;
  /** 3. Average washer turns per day (TPD) */
  turnsPerDay: number;
  /** 4. WDF pounds processed per 8-hr attended shift (break-even benchmark: 115 lbs/shift) */
  wdfLbsPerShift: number;
  /** 5. WDF retail price per lb ($) */
  wdfPricePerLbUsd: number;
  /** 6. Fully burdened attendant wage per hour ($) */
  attendantWagePerHourUsd: number;
  /** 7. Summer seasonal revenue dip % across Jun–Aug (modeled at 15–20% industry norm) */
  summerDipPercent: number;
  /** 8. Utilities as % of gross (UPG %) */
  utilityRatioPercent: number;
  /** 9. Monthly base rent + NNN ($) */
  monthlyRentNnnUsd: number;
  /** 10. Monthly soap vending / ATM / ancillary revenue ($) */
  vendingAncillaryMonthlyUsd: number;
  /** Attended shifts per month (default 30 single shifts/mo) */
  attendedShiftsPerMonth?: number;
}

export interface TenVariableSensitivityResult {
  monthlySelfServeGrossUsd: number;
  monthlyWdfGrossUsd: number;
  monthlyTotalGrossUsd: number;
  annualNormalizedGrossUsd: number;
  monthlyUtilitiesUsd: number;
  monthlyWdfLaborAndSuppliesUsd: number;
  monthlyFixedAndMaintUsd: number;
  monthlyNetSdeUsd: number;
  annualSeasonAdjustedSdeUsd: number;
  /** Monthly net cash flow during peak 15–20% summer dip months */
  summerTroughMonthlyGrossUsd: number;
  summerTroughMonthlySdeUsd: number;
  summerCashReserveNeededUsd: number;
  /** WDF shift economics benchmarked against 115 lbs/shift labor break-even */
  wdfShiftRevenueUsd: number;
  wdfShiftCostUsd: number;
  wdfShiftNetUsd: number;
  wdfDynamicBreakevenLbsPerShift: number;
  wdfClears115LbBenchmark: boolean;
  /** Implied store valuation at standard 4.0x SDE */
  impliedExitValuationUsd: number;
}

export const DEFAULT_SENSITIVITY_INPUT: TenVariableSensitivityInput = {
  washerCount: 32,
  washerVendPriceUsd: 4.5,
  dryerVendPerWashUsd: 1.85,
  turnsPerDay: 4.2,
  wdfLbsPerShift: 130,
  wdfPricePerLbUsd: 1.85,
  attendantWagePerHourUsd: 18.5,
  summerDipPercent: 18,
  utilityRatioPercent: 21,
  monthlyRentNnnUsd: 4_800,
  vendingAncillaryMonthlyUsd: 950,
  attendedShiftsPerMonth: 30,
};

export function evaluateTenVariableSensitivity(
  input: TenVariableSensitivityInput
): TenVariableSensitivityResult {
  const washers = Math.max(1, Math.round(input.washerCount || 1));
  const shiftsPerMonth = Math.max(0, Math.min(90, Math.round(input.attendedShiftsPerMonth ?? 30)));
  const shiftHours = 8;

  const monthlyWashes = washers * Math.max(0.5, input.turnsPerDay) * 30.4;
  const monthlySelfServeGrossUsd = Math.round(
    monthlyWashes * (Math.max(1, input.washerVendPriceUsd) + Math.max(0, input.dryerVendPerWashUsd))
  );

  const wdfMonthlyLbs = Math.max(0, input.wdfLbsPerShift) * shiftsPerMonth;
  const monthlyWdfGrossUsd = Math.round(wdfMonthlyLbs * Math.max(0.5, input.wdfPricePerLbUsd));
  const vendingMonthly = Math.max(0, Math.round(input.vendingAncillaryMonthlyUsd));

  const monthlyTotalGrossUsd = monthlySelfServeGrossUsd + monthlyWdfGrossUsd + vendingMonthly;

  const upgRatio = Math.max(0.05, Math.min(0.45, input.utilityRatioPercent / 100));
  const monthlyUtilitiesUsd = Math.round(monthlyTotalGrossUsd * upgRatio);

  // WDF shift labor (8-hr shift) + $0.24/lb detergent/bags/supplies + 12% utility share on WDF
  const wdfVariableCostPerLb = 0.24;
  const wdfShiftLaborUsd = Math.round(Math.max(0, input.attendantWagePerHourUsd) * shiftHours);
  const wdfShiftSuppliesUsd = Math.round(Math.max(0, input.wdfLbsPerShift) * wdfVariableCostPerLb);
  const wdfShiftCostUsd = wdfShiftLaborUsd + wdfShiftSuppliesUsd;
  const wdfShiftRevenueUsd = Math.round(
    Math.max(0, input.wdfLbsPerShift) * Math.max(0.5, input.wdfPricePerLbUsd)
  );
  const wdfShiftNetUsd = wdfShiftRevenueUsd - wdfShiftCostUsd;

  const contributionPerLb = Math.max(0.25, input.wdfPricePerLbUsd - wdfVariableCostPerLb);
  const wdfDynamicBreakevenLbsPerShift = Math.ceil(wdfShiftLaborUsd / contributionPerLb);
  const wdfClears115LbBenchmark = input.wdfLbsPerShift >= WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT;

  const monthlyWdfLaborAndSuppliesUsd = wdfShiftCostUsd * shiftsPerMonth;

  // Rent + standard 6% maintenance/insurance/marketing/card-fees fixed overhead
  const monthlyOtherOps = Math.round(monthlyTotalGrossUsd * 0.075) + 850;
  const monthlyFixedAndMaintUsd = Math.max(0, Math.round(input.monthlyRentNnnUsd)) + monthlyOtherOps;

  const monthlyNetSdeUsd = Math.round(
    monthlyTotalGrossUsd -
      monthlyUtilitiesUsd -
      monthlyWdfLaborAndSuppliesUsd -
      monthlyFixedAndMaintUsd
  );

  // Summer dip applies across 3 summer months (Jun, Jul, Aug)
  const dipFraction = Math.max(0, Math.min(0.45, input.summerDipPercent / 100));
  const summerTroughMonthlyGrossUsd = Math.round(monthlyTotalGrossUsd * (1 - dipFraction));
  // Variable utilities fall proportionally during dip, while rent/labor stay fixed
  const summerUtilitiesUsd = Math.round(summerTroughMonthlyGrossUsd * upgRatio);
  const summerOtherOps = Math.round(summerTroughMonthlyGrossUsd * 0.075) + 850;
  const summerTroughMonthlySdeUsd = Math.round(
    summerTroughMonthlyGrossUsd -
      summerUtilitiesUsd -
      monthlyWdfLaborAndSuppliesUsd -
      Math.max(0, Math.round(input.monthlyRentNnnUsd)) -
      summerOtherOps
  );

  // Annualized gross & SDE blend 9 standard months + 3 summer dip months
  const annualNormalizedGrossUsd = Math.round(
    monthlyTotalGrossUsd * 9 + summerTroughMonthlyGrossUsd * 3
  );
  const annualSeasonAdjustedSdeUsd = Math.round(
    monthlyNetSdeUsd * 9 + summerTroughMonthlySdeUsd * 3
  );

  const monthlyDipCashDelta = Math.max(0, monthlyNetSdeUsd - summerTroughMonthlySdeUsd);
  const summerCashReserveNeededUsd = Math.round(monthlyDipCashDelta * 3);
  const impliedExitValuationUsd = Math.max(0, Math.round(annualSeasonAdjustedSdeUsd * 4.0));

  return {
    monthlySelfServeGrossUsd,
    monthlyWdfGrossUsd,
    monthlyTotalGrossUsd,
    annualNormalizedGrossUsd,
    monthlyUtilitiesUsd,
    monthlyWdfLaborAndSuppliesUsd,
    monthlyFixedAndMaintUsd,
    monthlyNetSdeUsd,
    annualSeasonAdjustedSdeUsd,
    summerTroughMonthlyGrossUsd,
    summerTroughMonthlySdeUsd,
    summerCashReserveNeededUsd,
    wdfShiftRevenueUsd,
    wdfShiftCostUsd,
    wdfShiftNetUsd,
    wdfDynamicBreakevenLbsPerShift,
    wdfClears115LbBenchmark,
    impliedExitValuationUsd,
  };
}

/**
 * Pickup & Delivery (PUD) Route Profit Optimizer
 */
export interface PudRouteInput {
  weeklyStops: number;
  routeDaysPerWeek: number;
  avgLbsPerStop: number;
  pricePerLbUsd: number;
  weeklyRouteMiles: number;
  driverHoursPerWeek: number;
  driverWagePerHourUsd: number;
  vanAndFuelCostPerMileUsd: number;
  processingCostPerLbUsd: number;
  monthlySoftwareAndAdsUsd: number;
}

export interface PudRouteResult {
  weeklyLbs: number;
  weeklyRevenueUsd: number;
  monthlyRevenueUsd: number;
  weeklyDriverCostUsd: number;
  weeklyVehicleCostUsd: number;
  weeklyProcessingCostUsd: number;
  weeklySoftwareAllocatedUsd: number;
  weeklyNetProfitUsd: number;
  monthlyNetProfitUsd: number;
  annualNetProfitUsd: number;
  netMarginPercent: number;
  profitPerStopUsd: number;
  netProfitPerLbUsd: number;
  breakEvenStopsPerDay: number;
  /** True stop-density economics */
  stopsPerDay: number;
  stopsPerHour: number;
  milesPerStop: number;
  grossRevenuePerLbUsd: number;
  driverCostPerStopUsd: number;
  vehicleCostPerStopUsd: number;
  /** WDF labor break-even check against the 115 lbs/shift Doctrine floor */
  dailyRouteWdfLbs: number;
  wdfShiftBreakEvenLbs: number;
  clears115LbShiftBreakEven: boolean;
  lbsGapTo115BreakEven: number;
  routeGrade: 'high_margin' | 'viable' | 'underwater';
  routeGradeLabel: string;
}

export const DEFAULT_PUD_ROUTE_INPUT: PudRouteInput = {
  weeklyStops: 65,
  routeDaysPerWeek: 5,
  avgLbsPerStop: 28,
  pricePerLbUsd: 2.25,
  weeklyRouteMiles: 240,
  driverHoursPerWeek: 24,
  driverWagePerHourUsd: 21,
  vanAndFuelCostPerMileUsd: 0.72,
  processingCostPerLbUsd: 0.78,
  monthlySoftwareAndAdsUsd: 550,
};

export function evaluatePudRouteEconomics(input: PudRouteInput): PudRouteResult {
  const stops = Math.max(1, Math.round(input.weeklyStops || 1));
  const routeDays = Math.max(1, Math.min(7, Math.round(input.routeDaysPerWeek || 5)));
  const lbsPerStop = Math.max(5, Number(input.avgLbsPerStop) || 25);
  const pricePerLb = Math.max(0.75, Number(input.pricePerLbUsd) || 2.15);
  const driverHours = Math.max(0.5, Number(input.driverHoursPerWeek) || 1);
  const routeMiles = Math.max(0, Number(input.weeklyRouteMiles) || 0);

  const weeklyLbs = Math.round(stops * lbsPerStop);
  const weeklyRevenueUsd = Math.round(weeklyLbs * pricePerLb);
  const monthlyRevenueUsd = Math.round(weeklyRevenueUsd * 4.33);

  const weeklyDriverCostUsd = Math.round(
    Math.max(0, input.driverHoursPerWeek) * Math.max(0, input.driverWagePerHourUsd)
  );
  const weeklyVehicleCostUsd = Math.round(
    routeMiles * Math.max(0, input.vanAndFuelCostPerMileUsd)
  );
  const weeklyProcessingCostUsd = Math.round(weeklyLbs * Math.max(0, input.processingCostPerLbUsd));
  const weeklySoftwareAllocatedUsd = Math.round(Math.max(0, input.monthlySoftwareAndAdsUsd) / 4.33);

  const weeklyTotalCost =
    weeklyDriverCostUsd +
    weeklyVehicleCostUsd +
    weeklyProcessingCostUsd +
    weeklySoftwareAllocatedUsd;
  const weeklyNetProfitUsd = weeklyRevenueUsd - weeklyTotalCost;
  const monthlyNetProfitUsd = Math.round(weeklyNetProfitUsd * 4.33);
  const annualNetProfitUsd = Math.round(weeklyNetProfitUsd * 52);

  const netMarginPercent =
    weeklyRevenueUsd > 0 ? Number(((weeklyNetProfitUsd / weeklyRevenueUsd) * 100).toFixed(1)) : 0;
  const profitPerStopUsd = Number((weeklyNetProfitUsd / stops).toFixed(2));
  const netProfitPerLbUsd =
    weeklyLbs > 0 ? Number((weeklyNetProfitUsd / weeklyLbs).toFixed(2)) : 0;

  // True stop-density economics
  const stopsPerDay = Number((stops / routeDays).toFixed(1));
  const stopsPerHour = Number((stops / driverHours).toFixed(2));
  const milesPerStop = Number((routeMiles / stops).toFixed(2));
  const grossRevenuePerLbUsd = Number(pricePerLb.toFixed(2));
  const driverCostPerStopUsd = Number((weeklyDriverCostUsd / stops).toFixed(2));
  const vehicleCostPerStopUsd = Number((weeklyVehicleCostUsd / stops).toFixed(2));

  // WDF 115 lbs/shift labor break-even threshold check
  const dailyRouteWdfLbs = Math.round(weeklyLbs / routeDays);
  const wdfShiftBreakEvenLbs = WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT;
  const clears115LbShiftBreakEven = dailyRouteWdfLbs >= wdfShiftBreakEvenLbs;
  const lbsGapTo115BreakEven = dailyRouteWdfLbs - wdfShiftBreakEvenLbs;

  // Fixed route overhead per week = driver + van/fuel + software; contribution per stop = (price - proc) * lbs
  const fixedRouteWeekly = weeklyDriverCostUsd + weeklyVehicleCostUsd + weeklySoftwareAllocatedUsd;
  const contributionPerStop = Math.max(
    1,
    lbsPerStop * Math.max(0.1, pricePerLb - Math.max(0, input.processingCostPerLbUsd))
  );
  const breakEvenStopsPerWeek = Math.ceil(fixedRouteWeekly / contributionPerStop);
  const breakEvenStopsPerDay = Number((breakEvenStopsPerWeek / routeDays).toFixed(1));

  let routeGrade: PudRouteResult['routeGrade'] = 'underwater';
  let routeGradeLabel = 'Underwater Route — Raise Density or $/lb';
  if (netMarginPercent >= 25 && clears115LbShiftBreakEven) {
    routeGrade = 'high_margin';
    routeGradeLabel = 'High-Margin Route (25%+ Net)';
  } else if (netMarginPercent >= 12) {
    routeGrade = 'viable';
    routeGradeLabel = clears115LbShiftBreakEven
      ? 'Viable Route (12%–24% Net)'
      : 'Viable Margin — Below 115 lb/Shift WDF Floor';
  }

  return {
    weeklyLbs,
    weeklyRevenueUsd,
    monthlyRevenueUsd,
    weeklyDriverCostUsd,
    weeklyVehicleCostUsd,
    weeklyProcessingCostUsd,
    weeklySoftwareAllocatedUsd,
    weeklyNetProfitUsd,
    monthlyNetProfitUsd,
    annualNetProfitUsd,
    netMarginPercent,
    profitPerStopUsd,
    netProfitPerLbUsd,
    breakEvenStopsPerDay,
    stopsPerDay,
    stopsPerHour,
    milesPerStop,
    grossRevenuePerLbUsd,
    driverCostPerStopUsd,
    vehicleCostPerStopUsd,
    dailyRouteWdfLbs,
    wdfShiftBreakEvenLbs,
    clears115LbShiftBreakEven,
    lbsGapTo115BreakEven,
    routeGrade,
    routeGradeLabel,
  };
}
