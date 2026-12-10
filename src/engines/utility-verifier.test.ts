import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_UTILITY_VERIFIER_INPUT,
  evaluateUtilityBillAudit,
} from './utility-verifier.ts';

describe('utility-verifier engine', () => {
  it('computes healthy UPG, cost per load, and water-implied revenue for baseline store', () => {
    const res = evaluateUtilityBillAudit(DEFAULT_UTILITY_VERIFIER_INPUT);
    assert.equal(res.totalMonthlyUtilitiesUsd, 4_220);
    assert.equal(res.upgPercent, 19.2);
    assert.equal(res.upgStatus, 'healthy');
    assert.equal(res.triggersDoctrineGradeCCap, false);
    assert.equal(res.estimatedMonthlyWashLoads, Math.round(84_000 / 22));
    assert.ok(res.costPerLoadUsd > 0.8 && res.costPerLoadUsd < 1.5);
    assert.ok(res.waterImpliedMonthlyGrossUsd > 20_000);
  });

  it('normalizes 60-day bi-monthly utility bills cleanly to 30-day monthly totals', () => {
    const res = evaluateUtilityBillAudit({
      ...DEFAULT_UTILITY_VERIFIER_INPUT,
      billingPeriodDays: 60,
      electricKwh: 10_000,
      electricCostUsd: 1_600,
      waterGallons: 160_000,
      waterSewerCostUsd: 3_600,
      gasTherms: 2_000,
      gasCostUsd: 2_800,
    });
    assert.equal(res.monthlyElectricCostUsd, 800);
    assert.equal(res.monthlyWaterGallons, 80_000);
    assert.equal(res.monthlyGasCostUsd, 1_400);
    assert.equal(res.totalMonthlyUtilitiesUsd, 4_000);
  });

  it('triggers Doctrine Grade C cap and leak warning when UPG > 30% and water spikes >20%', () => {
    const res = evaluateUtilityBillAudit({
      ...DEFAULT_UTILITY_VERIFIER_INPUT,
      waterGallons: 120_000,
      waterSewerCostUsd: 3_600,
      electricCostUsd: 1_500,
      gasCostUsd: 2_100,
      claimedMonthlyGrossUsd: 20_000,
      priorMonthWaterGallons: 90_000,
    });
    assert.equal(res.upgPercent, 36);
    assert.equal(res.triggersDoctrineGradeCCap, true);
    assert.equal(res.upgStatus, 'critical_grade_c_cap');
    assert.equal(res.leakDetected, true);
    assert.ok(
      res.waterSpikePercent !== null && Math.abs(res.waterSpikePercent - 33.3) < 0.2
    );
    assert.ok(res.alerts.some((a) => a.id === 'upg_grade_c_cap'));
    assert.ok(res.alerts.some((a) => a.id === 'water_usage_spike'));
  });

  it('flags overstated seller revenue when UPG < 15% and water meter falls >20% short', () => {
    const res = evaluateUtilityBillAudit({
      ...DEFAULT_UTILITY_VERIFIER_INPUT,
      waterGallons: 40_000,
      waterSewerCostUsd: 900,
      electricCostUsd: 600,
      gasCostUsd: 700,
      claimedMonthlyGrossUsd: 28_000,
      priorMonthWaterGallons: null,
    });
    assert.equal(res.upgStatus, 'low_overstated_risk');
    assert.ok(res.alerts.some((a) => a.id === 'upg_low_overstated'));
    assert.ok(res.alerts.some((a) => a.id === 'water_revenue_shortfall'));
  });
});
