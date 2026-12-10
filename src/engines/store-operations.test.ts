import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLA_TOP_QUARTILE_REV_PER_SQFT,
  DEFAULT_PUD_ROUTE_INPUT,
  DEFAULT_SENSITIVITY_INPUT,
  DEFAULT_TPD_SQFT_INPUT,
  WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT,
  evaluatePudRouteEconomics,
  evaluateTenVariableSensitivity,
  evaluateTpdAndRevPerSqFt,
} from './store-operations.ts';

describe('store-operations engine (Door 2)', () => {
  it('benchmarks revenue per sq ft against CLA $160/sq ft top-quartile standard', () => {
    const base = evaluateTpdAndRevPerSqFt(DEFAULT_TPD_SQFT_INPUT);
    assert.equal(base.annualRevenuePerSqFt, 145);
    assert.equal(base.claTier, 'median_band');
    assert.equal(
      base.claTopQuartileAnnualUpsideUsd,
      Math.round((CLA_TOP_QUARTILE_REV_PER_SQFT - 145) * 2_400)
    );

    const topQ = evaluateTpdAndRevPerSqFt({
      ...DEFAULT_TPD_SQFT_INPUT,
      monthlySelfServeGrossUsd: 29_000,
      monthlyWdfAndAncillaryGrossUsd: 6_000,
    });
    assert.ok(topQ.annualRevenuePerSqFt >= CLA_TOP_QUARTILE_REV_PER_SQFT);
    assert.equal(topQ.claTier, 'top_quartile');
  });

  it('models 10-variable sensitivity with WDF 115 lbs/shift break-even and 15-20% summer dip', () => {
    const base = evaluateTenVariableSensitivity(DEFAULT_SENSITIVITY_INPUT);
    assert.equal(base.wdfClears115LbBenchmark, true);
    assert.ok(base.summerTroughMonthlyGrossUsd < base.monthlyTotalGrossUsd);
    assert.ok(base.summerTroughMonthlySdeUsd < base.monthlyNetSdeUsd);
    assert.ok(base.summerCashReserveNeededUsd > 0);

    const subBreakevenWdf = evaluateTenVariableSensitivity({
      ...DEFAULT_SENSITIVITY_INPUT,
      wdfLbsPerShift: WDF_LABOR_BREAKEVEN_LBS_PER_SHIFT - 25,
    });
    assert.equal(subBreakevenWdf.wdfClears115LbBenchmark, false);

    const priceLift = evaluateTenVariableSensitivity({
      ...DEFAULT_SENSITIVITY_INPUT,
      washerVendPriceUsd: DEFAULT_SENSITIVITY_INPUT.washerVendPriceUsd + 0.5,
    });
    assert.ok(priceLift.impliedExitValuationUsd > base.impliedExitValuationUsd);
  });

  it('computes Pickup & Delivery route profitability and break-even stops/day', () => {
    const healthy = evaluatePudRouteEconomics(DEFAULT_PUD_ROUTE_INPUT);
    assert.ok(healthy.weeklyNetProfitUsd > 0);
    assert.ok(healthy.netMarginPercent > 20);
    assert.ok(healthy.breakEvenStopsPerDay > 0);
    assert.ok(
      healthy.breakEvenStopsPerDay <
        DEFAULT_PUD_ROUTE_INPUT.weeklyStops / DEFAULT_PUD_ROUTE_INPUT.routeDaysPerWeek
    );

    const underwater = evaluatePudRouteEconomics({
      ...DEFAULT_PUD_ROUTE_INPUT,
      weeklyStops: 12,
      pricePerLbUsd: 1.4,
    });
    assert.equal(underwater.routeGrade, 'underwater');
  });
});
