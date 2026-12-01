/**
 * Real-time Live Call Deal Dossier Underwriting Engine.
 * Pure deterministic math decoupled from React UI for unit testing.
 */

import type {
  CapexRetoolRisk,
  LiveCallBusinessInputs,
  LiveDossierUnderwriting,
  WaterAuditVerdict,
} from '../types/deal-dossier.ts';

export const DEFAULT_LIVE_CALL_INPUTS: LiveCallBusinessInputs = {
  askingPrice: 425000,
  monthlyGrossRevenue: 28500,
  monthlyWaterBill: 1950,
  monthlySewerBill: 1150,
  monthlyGasBill: 1250,
  monthlyElectricBill: 980,
  monthlyBaseAndNnnRent: 4650,
  leaseYearsRemaining: 7,
  leaseOptionYears: 5,
  washerCount: 28,
  dryerCount: 30,
  avgEquipmentAgeYears: 9,
  wdfMonthlyRevenue: 4500,
  monthlyPayroll: 3200,
  realEstateIncluded: false,
  estimatedRealEstateValue: 0,
  avgWashVendPrice: 4.5,
  waterRatePerKGal: 11.5,
};

/**
 * Estimates average gallons consumed per wash cycle based on equipment age.
 * Newer high-spin front-loaders consume ~20 gal/cycle; aging hard-mounts consume ~30+ gal/cycle.
 */
export function estimateGallonsPerWashByAge(avgAgeYears: number): number {
  if (avgAgeYears <= 6) return 20;
  if (avgAgeYears <= 11) return 25;
  return 31;
}

/**
 * Standard amortizing loan annual debt service.
 */
export function calculateAnnualDebtService(
  principal: number,
  annualRateDecimal: number,
  termYears: number
): number {
  if (principal <= 0 || termYears <= 0) return 0;
  const monthlyRate = annualRateDecimal / 12;
  const numPayments = termYears * 12;
  if (monthlyRate <= 0) return Math.round(principal / termYears);
  const factor = Math.pow(1 + monthlyRate, numPayments);
  const monthlyPayment = (principal * (monthlyRate * factor)) / (factor - 1);
  return Math.round(monthlyPayment * 12);
}

/**
 * Computes real-time water-bill revenue verification, rent-to-revenue %,
 * verified annual SDE, SBA 7(a) DSCR, and CapEx retool risk for a live broker call.
 */
export function evaluateLiveDealUnderwriting(
  inputs: LiveCallBusinessInputs
): LiveDossierUnderwriting {
  const askingPrice = Math.max(0, inputs.askingPrice);
  const monthlyGrossRevenue = Math.max(0, inputs.monthlyGrossRevenue);
  const claimedAnnualGross = Math.round(monthlyGrossRevenue * 12);

  const monthlyWaterBill = Math.max(0, inputs.monthlyWaterBill);
  const monthlySewerBill = Math.max(0, inputs.monthlySewerBill);
  const monthlyGasBill = Math.max(0, inputs.monthlyGasBill);
  const monthlyElectricBill = Math.max(0, inputs.monthlyElectricBill);
  const totalMonthlyUtilities = Math.round(
    monthlyWaterBill + monthlySewerBill + monthlyGasBill + monthlyElectricBill
  );
  const annualUtilities = totalMonthlyUtilities * 12;

  const monthlyRent = Math.max(0, inputs.monthlyBaseAndNnnRent);
  const annualRent = inputs.realEstateIncluded ? 0 : Math.round(monthlyRent * 12);
  const annualPayroll = Math.round(Math.max(0, inputs.monthlyPayroll) * 12);
  const wdfMonthlyRevenue = Math.max(0, inputs.wdfMonthlyRevenue);
  const totalLeaseHorizonYears = Math.max(
    0,
    inputs.leaseYearsRemaining + inputs.leaseOptionYears
  );

  // 1. Water-Bill Implied Revenue Audit
  const safeWaterRatePerKGal = Math.max(3, inputs.waterRatePerKGal || 11.5);
  const safeAvgVend = Math.max(1.5, inputs.avgWashVendPrice || 4.5);
  const impliedGallonsPerWash = estimateGallonsPerWashByAge(
    Math.max(0, inputs.avgEquipmentAgeYears)
  );

  // Convert monthly water bill into implied gallons (water-only portion, or 60% of combined if sewer is zero)
  const effectiveWaterDollars =
    monthlySewerBill > 0 ? monthlyWaterBill : monthlyWaterBill * 0.62;
  const impliedMonthlyWaterGallons = Math.round(
    (effectiveWaterDollars / safeWaterRatePerKGal) * 1000
  );
  const impliedMonthlyWashCycles = Math.round(
    impliedMonthlyWaterGallons / impliedGallonsPerWash
  );

  // Standard 1.40x multiplier accounts for dryer revenue (~40% of washer vend)
  const impliedMonthlySelfServe = Math.round(
    impliedMonthlyWashCycles * safeAvgVend * 1.4
  );
  const waterImpliedMonthlyGross =
    monthlyWaterBill > 0 ? impliedMonthlySelfServe + wdfMonthlyRevenue : 0;
  const waterImpliedAnnualGross = Math.round(waterImpliedMonthlyGross * 12);

  const revenueDiscrepancyDollars = waterImpliedAnnualGross - claimedAnnualGross;
  const revenueDiscrepancyPercent =
    claimedAnnualGross > 0 && monthlyWaterBill > 0
      ? Number(((revenueDiscrepancyDollars / claimedAnnualGross) * 100).toFixed(1))
      : 0;

  let waterAuditVerdict: WaterAuditVerdict = 'insufficient_data';
  let waterAuditSummary =
    'Enter the monthly municipal water bill to cross-verify seller-claimed gross revenue.';

  if (monthlyWaterBill > 0 && claimedAnnualGross > 0) {
    if (revenueDiscrepancyPercent <= -12) {
      waterAuditVerdict = 'overstated_risk';
      waterAuditSummary = `Red flag: water consumption implies $${waterImpliedAnnualGross.toLocaleString()}/yr (${Math.abs(revenueDiscrepancyPercent)}% below seller claim). Audit 24-month municipal water/sewer statements before LOI.`;
    } else if (revenueDiscrepancyPercent >= 12) {
      waterAuditVerdict = 'understated_upside';
      waterAuditSummary = `Water usage supports $${waterImpliedAnnualGross.toLocaleString()}/yr (+${revenueDiscrepancyPercent}% above claim) — check for unreported cash, leaking dump valves, or underpriced vends.`;
    } else {
      waterAuditVerdict = 'aligned';
      waterAuditSummary = `Water-implied revenue ($${waterImpliedAnnualGross.toLocaleString()}/yr) aligns within ±12% of seller-claimed gross.`;
    }
  }

  // 2. Rent-to-Revenue % & Utility %
  const underwritingGross =
    waterAuditVerdict === 'overstated_risk' && waterImpliedAnnualGross > 0
      ? Math.min(claimedAnnualGross, waterImpliedAnnualGross)
      : claimedAnnualGross;

  const rentToRevenuePercent =
    !inputs.realEstateIncluded && claimedAnnualGross > 0
      ? Number(((annualRent / claimedAnnualGross) * 100).toFixed(1))
      : 0;

  const rentHealth: LiveDossierUnderwriting['rentHealth'] = inputs.realEstateIncluded
    ? 'owner_occupied'
    : rentToRevenuePercent <= 18
      ? 'healthy'
      : rentToRevenuePercent <= 22
        ? 'watch'
        : 'red_flag';

  const utilityToRevenuePercent =
    claimedAnnualGross > 0
      ? Number(((annualUtilities / claimedAnnualGross) * 100).toFixed(1))
      : 0;

  // 3. Verified Annual SDE (conservative basis when water audit flags overstatement)
  const maintenanceRate =
    inputs.avgEquipmentAgeYears >= 14
      ? 0.12
      : inputs.avgEquipmentAgeYears >= 9
        ? 0.09
        : 0.065;
  // Insurance, parts/repairs, soap/supplies, software/credit card fees
  const annualMaintenanceAndSupplies = Math.round(
    underwritingGross * maintenanceRate + wdfMonthlyRevenue * 12 * 0.12
  );
  const verifiedAnnualSde = Math.max(
    0,
    Math.round(
      underwritingGross -
        annualRent -
        annualUtilities -
        annualPayroll -
        annualMaintenanceAndSupplies
    )
  );
  const sdeMarginPercent =
    underwritingGross > 0
      ? Number(((verifiedAnnualSde / underwritingGross) * 100).toFixed(1))
      : 0;
  const askingMultiple =
    verifiedAnnualSde > 0 ? Number((askingPrice / verifiedAnnualSde).toFixed(2)) : 0;

  // 4. SBA 7(a) DSCR (20% down, 10.25% benchmark rate; 10-yr lease or 25-yr RE-included)
  const downPaymentAmount = Math.round(askingPrice * 0.2);
  const loanAmount = Math.max(0, askingPrice - downPaymentAmount);
  const amortYears = inputs.realEstateIncluded ? 25 : 10;
  const sbaRate = inputs.realEstateIncluded ? 0.0925 : 0.1025;
  const annualDebtService = calculateAnnualDebtService(loanAmount, sbaRate, amortYears);
  const sba7aDscr =
    annualDebtService > 0
      ? Number((verifiedAnnualSde / annualDebtService).toFixed(2))
      : 0;
  const year1NetCashFlow = Math.round(verifiedAnnualSde - annualDebtService);

  let dscrVerdict: LiveDossierUnderwriting['dscrVerdict'] = 'cash_only';
  if (
    sba7aDscr >= 1.35 &&
    (inputs.realEstateIncluded || totalLeaseHorizonYears >= 10)
  ) {
    dscrVerdict = 'bankable';
  } else if (
    sba7aDscr >= 1.15 &&
    (inputs.realEstateIncluded || totalLeaseHorizonYears >= 7)
  ) {
    dscrVerdict = 'borderline';
  }

  // 5. CapEx Retool Risk & Cost Estimate
  const totalMachines = Math.max(0, inputs.washerCount + inputs.dryerCount);
  const avgAge = Math.max(0, inputs.avgEquipmentAgeYears);
  let capexRetoolRisk: CapexRetoolRisk = 'low';
  let replacementFraction = 0.1;

  if (avgAge >= 15 || (!inputs.realEstateIncluded && totalLeaseHorizonYears < 5 && avgAge >= 12)) {
    capexRetoolRisk = 'critical';
    replacementFraction = 0.85;
  } else if (avgAge >= 12) {
    capexRetoolRisk = 'high';
    replacementFraction = 0.6;
  } else if (avgAge >= 8) {
    capexRetoolRisk = 'moderate';
    replacementFraction = 0.3;
  }

  // Blended installed commercial washer/dryer cost ~$8,200/unit avg across mix
  const estimatedRetoolCost = Math.round(
    totalMachines * replacementFraction * 8200
  );
  const capexSummary =
    capexRetoolRisk === 'critical'
      ? `Fleet avg age (${avgAge} yrs) signals imminent full-floor retool (~$${estimatedRetoolCost.toLocaleString()}). Price heavily as a zombie-mat turnaround or negotiate landlord TI.`
      : capexRetoolRisk === 'high'
        ? `Aging fleet (${avgAge} yrs) requires phased high-spin replacement (~$${estimatedRetoolCost.toLocaleString()}). Verify bearings, inverters, and water heaters.`
        : capexRetoolRisk === 'moderate'
          ? `Mid-life fleet (${avgAge} yrs). Budget ~$${estimatedRetoolCost.toLocaleString()} for targeted big-washer upgrades and card-system modernization.`
          : `Modern fleet (${avgAge} yrs). Low near-term CapEx (~$${estimatedRetoolCost.toLocaleString()} reserve) supports premium 3.75x–4.5x SDE multiples.`;

  // 6. Consolidated Underwriting Flags
  const underwritingFlags: string[] = [];
  if (waterAuditVerdict === 'overstated_risk') {
    underwritingFlags.push(
      `Water-bill audit shows ${Math.abs(revenueDiscrepancyPercent)}% revenue overstatement — SDE underwritten conservatively on water-implied gross.`
    );
  }
  if (!inputs.realEstateIncluded && totalLeaseHorizonYears < 10) {
    underwritingFlags.push(
      `Total lease + options (${totalLeaseHorizonYears} yrs) is below the 10-year SBA minimum — require landlord extension rider as LOI contingency.`
    );
  }
  if (rentHealth === 'red_flag') {
    underwritingFlags.push(
      `Rent-to-revenue (${rentToRevenuePercent}%) exceeds the 22% danger threshold.`
    );
  }
  if (utilityToRevenuePercent > 24) {
    underwritingFlags.push(
      `Utility ratio (${utilityToRevenuePercent}%) exceeds 24% — check water leaks, dryer exhaust, and under-market vend prices.`
    );
  }
  if (sba7aDscr > 0 && sba7aDscr < 1.25) {
    underwritingFlags.push(
      `SBA 7(a) DSCR (${sba7aDscr.toFixed(2)}x) falls short of the 1.25x–1.35x lender floor at $${askingPrice.toLocaleString()} asking price.`
    );
  }
  if (capexRetoolRisk === 'high' || capexRetoolRisk === 'critical') {
    underwritingFlags.push(
      `${capexRetoolRisk === 'critical' ? 'Critical' : 'High'} equipment CapEx risk (~$${estimatedRetoolCost.toLocaleString()} estimated retool exposure).`
    );
  }

  return {
    claimedAnnualGross,
    impliedMonthlyWaterGallons,
    impliedGallonsPerWash,
    impliedMonthlyWashCycles,
    waterImpliedMonthlyGross,
    waterImpliedAnnualGross,
    revenueDiscrepancyDollars,
    revenueDiscrepancyPercent,
    waterAuditVerdict,
    waterAuditSummary,
    rentToRevenuePercent,
    rentHealth,
    totalMonthlyUtilities,
    utilityToRevenuePercent,
    annualRent,
    annualUtilities,
    annualPayroll,
    annualMaintenanceAndSupplies,
    verifiedAnnualSde,
    sdeMarginPercent,
    askingMultiple,
    downPaymentAmount,
    loanAmount,
    annualDebtService,
    sba7aDscr,
    dscrVerdict,
    year1NetCashFlow,
    totalLeaseHorizonYears,
    capexRetoolRisk,
    estimatedRetoolCost,
    capexSummary,
    underwritingFlags,
  };
}
