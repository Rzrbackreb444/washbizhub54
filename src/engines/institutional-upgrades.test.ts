import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getDatasetTelemetry, formatAuditsLabel } from '../lib/platform-telemetry';
import {
  calculateBlendedSba7aAmortization,
  calculateSba7aGuarantyFee,
  SBA_7A_DEFAULT_RATE_PCT,
} from './sba-amortization';
import {
  evaluateAssetWeightedFleetDepreciation,
  MACHINE_ASSET_CLASS_PROFILES,
} from './equipmentValuation';
import {
  ccfToGallons,
  computeFleetGallonsPerLoad,
  evaluateUtilityBillAudit,
  GALLONS_PER_CCF,
  THERMS_PER_DRYER_CYCLE,
} from './utility-verifier';
import { calculateFacilityBalanceAndUtilities } from './facility-engineering';
import { runInstitutionalMonteCarloSimulation } from './calculators';
import {
  DEFAULT_PUD_ROUTE_INPUT,
  evaluatePudRouteEconomics,
  WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT,
} from './store-operations';
import {
  buildLeaseRedlineDocument,
  evaluateLeaseRedFlags,
} from './lease-scorer';
import {
  buildDueDiligenceRedlinePack,
  createDefaultAuditState,
  evaluateDueDiligenceAudit,
} from './due-diligence-auditor';
import { computeDynamicMarketBenchmark } from './market-benchmarks';

describe('WashBizHub Institutional Engineering Upgrades', () => {
  it('1. Computes live dataset telemetry dynamically from 50-state dataset & error codes', () => {
    const telemetry = getDatasetTelemetry();
    assert.ok(telemetry.mappedStoresCount > 25_000, 'Expected >25k mapped stores across 50 states');
    assert.equal(telemetry.statesCoveredCount, 50);
    assert.ok(telemetry.metrosBenchmarkedCount >= 25);
    assert.ok(telemetry.diagnosticCodesCount > 0);
    assert.match(formatAuditsLabel(142), /142/);
  });

  it('2a. Computes asset-weighted fleet depreciation & 24-month CapEx reserve (18/11/16/10-yr lives)', () => {
    assert.equal(MACHINE_ASSET_CLASS_PROFILES.front_load_200g.usefulLifeYears, 18);
    assert.equal(MACHINE_ASSET_CLASS_PROFILES.top_load_washer.usefulLifeYears, 11);
    assert.equal(MACHINE_ASSET_CLASS_PROFILES.stack_dryer.usefulLifeYears, 16);
    assert.equal(MACHINE_ASSET_CLASS_PROFILES.water_heaters_payment.usefulLifeYears, 10);

    const agingFleet = evaluateAssetWeightedFleetDepreciation({
      totalMachines: 48,
      averageAgeYears: 12,
      highSpeed200GMixPct: 67,
      explicitCounts: {
        front_load_200g: 16,
        top_load_washer: 8,
        stack_dryer: 24,
        water_heaters_payment: 2,
      },
    });
    const youngFleet = evaluateAssetWeightedFleetDepreciation({
      totalMachines: 48,
      averageAgeYears: 3,
      highSpeed200GMixPct: 67,
      explicitCounts: {
        front_load_200g: 16,
        top_load_washer: 8,
        stack_dryer: 24,
        water_heaters_payment: 2,
      },
    });

    assert.ok(agingFleet.total24MonthCapExReserveUsd > youngFleet.total24MonthCapExReserveUsd);
    assert.ok(youngFleet.assetWeightedRemainingLifeYears > agingFleet.assetWeightedRemainingLifeYears);
    assert.ok(youngFleet.totalDepreciatedFmvUsd > agingFleet.totalDepreciatedFmvUsd);
  });

  it('2b. Computes exact blended SBA 7(a) amortization (120m business vs 300m RE) + SBA guaranty fee', () => {
    assert.equal(SBA_7A_DEFAULT_RATE_PCT, 10.25);

    const bizOnly = calculateBlendedSba7aAmortization({
      totalProjectCost: 500_000,
      realEstateValue: 0,
      equityInjectionPct: 12,
    });
    assert.equal(bizOnly.amortizationMonths, 120);
    assert.equal(bizOnly.amortizationMode, 'business_120m');
    assert.ok(bizOnly.guarantyFee.guarantyFeeUsd > 0);
    assert.equal(bizOnly.meetsMinimum10PctEquity, true);

    const withMajorityRe = calculateBlendedSba7aAmortization({
      totalProjectCost: 1_000_000,
      realEstateValue: 650_000,
      equityInjectionPct: 15,
    });
    assert.equal(withMajorityRe.amortizationMonths, 300);
    assert.equal(withMajorityRe.amortizationMode, 'real_estate_300m');
    // 300m monthly payment per $1 borrowed is significantly lower than 120m
    assert.ok(
      withMajorityRe.monthlyPaymentUsd / withMajorityRe.financedLoanPrincipalUsd <
        bizOnly.monthlyPaymentUsd / bizOnly.financedLoanPrincipalUsd
    );

    const smallFee = calculateSba7aGuarantyFee(120_000);
    assert.equal(smallFee.guarantySharePct, 85);
    assert.equal(smallFee.effectiveFeeRateOnGuaranteedPct, 2.0);
  });

  it('2c. Reconciles water CCF (748.052 gal/CCF), 20/34 gal fleet mix, and 0.20 therm/dryer cycle physics', () => {
    assert.equal(GALLONS_PER_CCF, 748.052);
    assert.equal(THERMS_PER_DRYER_CYCLE, 0.2);
    assert.equal(ccfToGallons(100), 74_805);
    assert.equal(computeFleetGallonsPerLoad(100), 20);
    assert.equal(computeFleetGallonsPerLoad(0), 34);

    // Trigger water-vs-gas mismatch leak flag (high water CCF, very low gas therms)
    const leakAudit = evaluateUtilityBillAudit({
      electricKwh: 5_000,
      electricCostUsd: 750,
      waterGallons: 0,
      waterCcf: 160,
      waterInputUnit: 'ccf',
      waterSewerCostUsd: 2_600,
      gasTherms: 400,
      gasCostUsd: 520,
      billingPeriodDays: 30,
      claimedMonthlyGrossUsd: 22_000,
      averageVendPriceUsd: 4.5,
      frontLoad200GSharePct: 100,
      washerCount: 28,
      localElectricCentsPerKwh: 12.0,
      localGasDollarsPerTherm: 1.1,
    });

    assert.equal(leakAudit.effectiveGallonsPerWashCycle, 20);
    assert.equal(leakAudit.gasImpliedMonthlyDryerCycles, 2_000);
    assert.ok(leakAudit.waterImpliedTpd !== null && leakAudit.gasImpliedTpd !== null);
    assert.equal(leakAudit.waterVsGasLeakFlag, true);
    assert.equal(leakAudit.leakDetected, true);
    assert.equal(leakAudit.tariffCalibration.calibrationStatus, 'live_nrel_eia');
  });

  it('3a. Buildout & Mechanical enforces 1.5x-2.0x dryer:washer ratio, makeup air CFM, drain GPM, and 3-phase amps', () => {
    const balanced = calculateFacilityBalanceAndUtilities({
      washerFleet: { front_20: 10, front_40: 10 }, // 600 lbs washer capacity
      dryerFleet: { stack_30: 18 }, // 1,080 lbs dryer capacity -> 1.80x ratio
    });
    assert.equal(balanced.totalWasherCapacityLbs, 600);
    assert.equal(balanced.totalDryerCapacityLbs, 1080);
    assert.equal(balanced.dryerToWasherRatio, 1.8);
    assert.equal(balanced.ratioStatus, 'optimal_1_5_to_2_0');
    assert.ok(balanced.totalMakeupAirCfm > 0);
    assert.ok(balanced.peakSanitaryDrainGpm > 0);
    assert.ok(balanced.recommendedMainPanelAmps >= 200);

    const starved = calculateFacilityBalanceAndUtilities({
      washerFleet: { front_60: 15 }, // 900 lbs washer
      dryerFleet: { stack_30: 10 }, // 600 lbs dryer -> 0.67x ratio
    });
    assert.equal(starved.ratioStatus, 'undersized_dryers');
    assert.ok(starved.dryerCapacityAdjustmentLbs > 0);
  });

  it('3b. Runs real 1,000-iteration Monte Carlo simulation with ordered P10 <= P50 <= P90 5-yr IRR and DSCR survival', () => {
    const mc = runInstitutionalMonteCarloSimulation({
      purchasePrice: 520_000,
      initialEquityInjection: 90_000,
      baseAnnualGrossRevenue: 336_000,
      baseAnnualRent: 57_600,
      baseAnnualUtilities: 68_000,
      baseAnnualPayrollAndOtherOpEx: 38_000,
      annualDebtService: 68_000,
      year5RemainingDebt: 245_000,
      exitMultiple: 3.85,
      baseAnnualRepairCapEx: 9_500,
      iterations: 1000,
      seed: 42,
    });

    assert.equal(mc.iterations, 1000);
    assert.ok(mc.p10IrrPct <= mc.p50IrrPct, `Expected P10 (${mc.p10IrrPct}) <= P50 (${mc.p50IrrPct})`);
    assert.ok(mc.p50IrrPct <= mc.p90IrrPct, `Expected P50 (${mc.p50IrrPct}) <= P90 (${mc.p90IrrPct})`);
    assert.ok(mc.dscrSurvival100Pct >= 0 && mc.dscrSurvival100Pct <= 100);
    assert.ok(mc.dscrBankable125Pct >= 0 && mc.dscrBankable125Pct <= 100);
  });

  it('4. Evaluates P&D route stop-density economics and 115 lbs/shift WDF labor break-even', () => {
    const healthy = evaluatePudRouteEconomics(DEFAULT_PUD_ROUTE_INPUT);
    assert.equal(healthy.wdfShiftBreakEvenLbs, WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT);
    assert.ok(healthy.stopsPerHour > 0);
    assert.ok(healthy.milesPerStop > 0);
    assert.ok(healthy.driverCostPerStopUsd > 0);
    assert.ok(healthy.vehicleCostPerStopUsd > 0);
    assert.equal(healthy.clears115LbShiftBreakEven, true);

    const sparse = evaluatePudRouteEconomics({
      ...DEFAULT_PUD_ROUTE_INPUT,
      weeklyStops: 15,
      avgLbsPerStop: 20, // 300 lbs/wk / 5 days = 60 lbs/day < 115 lbs/shift
    });
    assert.equal(sparse.clears115LbShiftBreakEven, false);
    assert.ok(sparse.lbsGapTo115BreakEven < 0);
  });

  it('5. Scores all 8 lease clauses with dollar haircuts and generates downloadable redline packs', () => {
    const risky = evaluateLeaseRedFlags({
      realEstateIncluded: false,
      leaseYearsRemaining: 4,
      leaseOptionYears: 2, // 6 yrs < 10-yr SBA cliff
      rentToRevenuePercent: 25.5,
      annualEscalatorPercent: 5.0,
      assignmentClause: 'restrictive_or_recapture',
      demolitionClause: 'active_demo_clause',
      camPassThroughRisk: 'uncapped_with_capital_passthrough',
      hvacRoofLiability: 'tenant_full_replacement',
      personalGuaranteeRisk: 'uncapped_full_term',
      annualGrossRevenueUsd: 360_000,
      askingPriceUsd: 500_000,
    });

    assert.equal(risky.checks.length, 8);
    assert.equal(risky.verdict, 'Deal Killer Risk');
    assert.ok(risky.totalLeaseHaircutUsd > 150_000);
    const leasePack = buildLeaseRedlineDocument(risky, '3113 Phoenix Ave, Fort Smith, AR');
    assert.match(leasePack, /REDLINE 1/);
    assert.match(leasePack, /3113 Phoenix Ave/);

    const ddState = createDefaultAuditState();
    ddState.lease_term_sub_10.status = 'flagged';
    ddState.fin_water_variance.status = 'flagged';
    const ddSummary = evaluateDueDiligenceAudit(ddState, 450_000);
    assert.equal(ddSummary.talkingPoints.length, 2);
    assert.ok(ddSummary.talkingPoints[0].redlineLanguage.length > 20);
    const ddPack = buildDueDiligenceRedlinePack(ddSummary, '3113 Phoenix Ave, Fort Smith, AR', 'A');
    assert.match(ddPack, /Attorney-Ready Redline Clause/);
  });

  it('6. Computes dynamic Census, HUD SAFMR & NREL/EIA market benchmarks for states & metros', () => {
    const highCostMetro = computeDynamicMarketBenchmark({
      slug: 'los-angeles-ca',
      label: 'Los Angeles, CA',
      stateCode: 'CA',
      kind: 'metro',
      renterSharePct: 63,
      medianHouseholdIncomeUsd: 78_000,
      hudOneBrFmrUsd: 2_050,
      hudTwoBrFmrUsd: 2_620,
      electricCentsPerKwh: 26.4,
      gasDollarsPerMcf: 14.2,
      censusLive: true,
      hudLive: true,
      eiaLive: true,
    });

    const lowCostState = computeDynamicMarketBenchmark({
      slug: 'arkansas',
      label: 'Arkansas',
      stateCode: 'AR',
      kind: 'state',
      renterSharePct: 34,
      medianHouseholdIncomeUsd: 56_000,
      hudOneBrFmrUsd: 840,
      hudTwoBrFmrUsd: 1_040,
      electricCentsPerKwh: 10.2,
      gasDollarsPerMcf: 9.8,
      censusLive: true,
      hudLive: false,
      eiaLive: true,
    });

    assert.ok(highCostMetro.vendPrice20lbUsd > lowCostState.vendPrice20lbUsd);
    assert.ok(highCostMetro.wdfRatePerLbUsd > lowCostState.wdfRatePerLbUsd);
    assert.equal(highCostMetro.vendCeilingTier, 'Premium');
    assert.match(highCostMetro.sdeMultipleBand, /x–.*x SDE/);
    assert.ok(lowCostState.estimatedUpgPct < highCostMetro.estimatedUpgPct);
  });
});
