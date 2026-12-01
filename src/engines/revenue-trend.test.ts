import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
  evaluateDealSimulatorPro,
} from './deal-simulator-pro';
import { DEFAULT_DEAL_LEVERS } from './active-deal-pricing';
import { buildGrossRevenueTrend } from './revenue-trend';

test('buildGrossRevenueTrend produces 12 historical months summing exactly to TTM baseline gross', () => {
  const simProOutput = evaluateDealSimulatorPro(DEFAULT_DEAL_SIMULATOR_PRO_INPUT);
  const result = buildGrossRevenueTrend({
    simProInput: DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    simProOutput,
    levers: DEFAULT_DEAL_LEVERS,
  });

  assert.equal(result.historicalSeries.length, 12);
  const sum = result.historicalSeries.reduce((acc, p) => acc + p.grossRevenue, 0);
  assert.equal(sum, result.baselineAnnualGross);
  assert.equal(result.historicalSummary.ttmGrossRevenue, result.baselineAnnualGross);

  for (let i = 0; i < result.historicalSeries.length; i++) {
    const pt = result.historicalSeries[i];
    assert.equal(pt.selfServeRevenue + pt.wdfRevenue, pt.grossRevenue);
    assert.ok(pt.waterImpliedBenchmark > 0);
    assert.ok(pt.projectedOverlayGross >= pt.grossRevenue);
    assert.ok(pt.projectedOverlayEbitda >= pt.historicalMonthlyEbitda);
    assert.equal(
      pt.projectedOverlayEbitda - pt.historicalMonthlyEbitda,
      pt.monthlyEbitdaUplift
    );
    if (i === 0) {
      assert.equal(pt.momGrowthPercent, null);
    } else {
      assert.equal(typeof pt.momGrowthPercent, 'number');
      assert.equal(Number.isFinite(pt.momGrowthPercent), true);
    }
    assert.equal(Number.isFinite(pt.vsMonthlyAvgPercent), true);
    assert.ok(pt.projectedOverlayGrowthPercent >= 0);
    assert.ok(pt.ebitdaUpliftPercent >= 0);
  }
});

test('buildGrossRevenueTrend reflects equipment age in historical trailing momentum', () => {
  const simProOutput = evaluateDealSimulatorPro(DEFAULT_DEAL_SIMULATOR_PRO_INPUT);
  const newerFleet = buildGrossRevenueTrend({
    simProInput: DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    simProOutput,
    levers: { ...DEFAULT_DEAL_LEVERS, equipmentAge: '0_5' },
  });
  const olderFleet = buildGrossRevenueTrend({
    simProInput: DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    simProOutput,
    levers: { ...DEFAULT_DEAL_LEVERS, equipmentAge: '15_plus' },
  });

  assert.ok(
    newerFleet.historicalSummary.trailingMomentumPercent >
      olderFleet.historicalSummary.trailingMomentumPercent
  );
});

test('buildGrossRevenueTrend projected 5-year growth and EBITDA uplift scale with CLEANBI grade and value-add chips', () => {
  const simProOutput = evaluateDealSimulatorPro(DEFAULT_DEAL_SIMULATOR_PRO_INPUT);
  const baseline = buildGrossRevenueTrend({
    simProInput: { ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT, retoolEnabled: false },
    simProOutput,
    levers: { ...DEFAULT_DEAL_LEVERS, cleanbiBand: 'C', valueAddChips: [] },
    liveEbitdaMultiple: 4.5,
  });
  const valueAdd = buildGrossRevenueTrend({
    simProInput: DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    simProOutput,
    levers: {
      ...DEFAULT_DEAL_LEVERS,
      cleanbiBand: 'A',
      valueAddChips: ['wdf', 'pickup_delivery', 'dexter_retool'],
    },
    liveEbitdaMultiple: 4.5,
  });

  assert.equal(valueAdd.projectedSeries.length, 6);
  assert.equal(valueAdd.projectedSeries[0].period, 'Current');
  assert.equal(valueAdd.projectedSeries[5].period, 'Year 5');
  assert.ok(
    valueAdd.projectedSummary.year5ProjectedGross > baseline.projectedSummary.year5ProjectedGross
  );
  assert.ok(valueAdd.projectedSummary.year5SpreadVsAsIs > 0);
  assert.ok(valueAdd.projectedSummary.projectedCagrPercent > 5);
  assert.ok(valueAdd.activeGrowthDrivers.includes('WDF Expansion'));
  assert.ok(valueAdd.activeGrowthDrivers.includes('Pickup & Delivery'));

  // Overlay & EBITDA uplift assertions
  assert.ok(
    valueAdd.ebitdaUpliftSummary.annualEbitdaUpliftDollars >
      baseline.ebitdaUpliftSummary.annualEbitdaUpliftDollars
  );
  assert.equal(
    valueAdd.ebitdaUpliftSummary.impliedExitValueLift,
    Math.round(valueAdd.ebitdaUpliftSummary.annualEbitdaUpliftDollars * 4.5)
  );
  assert.ok(
    valueAdd.historicalSeries[11].projectedOverlayGross >
      valueAdd.historicalSeries[11].grossRevenue
  );
  assert.ok(
    valueAdd.projectedSeries[5].projectedAnnualEbitda >
      valueAdd.projectedSeries[0].projectedAnnualEbitda
  );
  assert.equal(valueAdd.projectedSeries[0].yoyGrowthPercent, null);
  assert.equal(valueAdd.projectedSeries[0].cumulativeGrowthPercent, 0);
  assert.ok((valueAdd.projectedSeries[1].yoyGrowthPercent ?? 0) > 0);
  assert.ok(valueAdd.projectedSeries[5].cumulativeGrowthPercent > 25);
  assert.ok(valueAdd.projectedSeries[5].upsideVsAsIsPercent > 15);
  assert.ok(valueAdd.projectedSeries[5].ebitdaUpliftPercent > 20);
});

test('buildGrossRevenueTrend handles zero revenue safely without NaN', () => {
  const zeroInput = {
    ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    monthlyGrossRevenue: 0,
    wdfMonthlyRevenue: 0,
    monthlyWaterSewerBill: 0,
  };
  const simProOutput = evaluateDealSimulatorPro(zeroInput);
  const result = buildGrossRevenueTrend({
    simProInput: zeroInput,
    simProOutput,
    levers: DEFAULT_DEAL_LEVERS,
    liveMonthlyGrossOverride: 0,
    liveWdfMonthlyOverride: 0,
    liveWaterImpliedAnnualOverride: 0,
    liveAnnualSdeOverride: 0,
  });

  assert.equal(result.baselineAnnualGross, 0);
  assert.equal(result.ebitdaUpliftSummary.baselineAnnualEbitda, 0);
  assert.equal(result.ebitdaUpliftSummary.annualEbitdaUpliftDollars, 0);
  assert.equal(Number.isFinite(result.historicalSummary.trailingMomentumPercent), true);
  assert.equal(Number.isFinite(result.projectedSummary.projectedCagrPercent), true);
  assert.equal(Number.isFinite(result.ebitdaUpliftSummary.annualEbitdaUpliftPercent), true);
  assert.equal(result.historicalSeries[1].momGrowthPercent, 0);
  assert.equal(result.historicalSeries[1].projectedOverlayGrowthPercent, 0);
  assert.equal(result.projectedSeries[5].cumulativeGrowthPercent, 0);
  assert.equal(result.projectedSeries[5].upsideVsAsIsPercent, 0);
});
