import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_METRIC_KEYS,
  buildExpenseMarginDonutData,
  buildMetricSnapshot,
  buildMonthlyWaterfallChartData,
  canShowBrokerTalkTrack,
  resolveMetricInspection,
  type MetricKey,
} from './metricDefinitions.ts';
import {
  DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
} from '../engines/deal-simulator-pro.ts';
import {
  DEFAULT_DEAL_LEVERS,
  evaluateActiveDealPricing,
  type SyncedCleanbiLocation,
} from '../engines/active-deal-pricing.ts';
import { DEFAULT_EQUIPMENT_VALUATION_INPUT } from '../engines/equipmentValuation.ts';
import { DEFAULT_WORKING_CAPITAL_DOLLARS } from '../engines/sba-guardrails.ts';

function createFixtureSnapshot(overrides?: {
  askingPrice?: number;
  monthlyRent?: number;
  syncedLocation?: SyncedCleanbiLocation | null;
}) {
  const simProInput = {
    ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    ...(overrides?.askingPrice !== undefined ? { askingPrice: overrides.askingPrice } : {}),
    ...(overrides?.monthlyRent !== undefined ? { monthlyRent: overrides.monthlyRent } : {}),
  };
  const levers = { ...DEFAULT_DEAL_LEVERS };
  const syncedLocation = overrides?.syncedLocation ?? null;
  const pricing = evaluateActiveDealPricing(
    simProInput,
    levers,
    DEFAULT_EQUIPMENT_VALUATION_INPUT,
    DEFAULT_WORKING_CAPITAL_DOLLARS
  );

  return buildMetricSnapshot({
    syncedLocation,
    simProInput,
    pricing,
    levers,
    workingCapitalReserve: DEFAULT_WORKING_CAPITAL_DOLLARS,
  });
}

test('ALL_METRIC_KEYS contains all 14 required metric keys', () => {
  const expected: MetricKey[] = [
    'cleanbi_score',
    'dscr',
    'max_sba_offer',
    'target_asking_price',
    'sde_ebitda',
    'valuation_multiple',
    'true_cash_to_close',
    'rent_to_revenue',
    'utility_variance',
    'depreciated_fmv',
    'asset_floor',
    'retool_capex',
    'lease_horizon',
    'year_1_cash_flow',
  ];
  assert.equal(ALL_METRIC_KEYS.length, 14);
  for (const key of expected) {
    assert.ok(ALL_METRIC_KEYS.includes(key), `Missing metric key: ${key}`);
  }
});

test('Every metricKey resolves a complete definition, live formula, breakdown, and SBA benchmarks', () => {
  const snapshot = createFixtureSnapshot();
  for (const key of ALL_METRIC_KEYS) {
    const result = resolveMetricInspection(key, snapshot, {
      isAdmin: false,
      viewPerspective: 'buyer',
    });
    assert.equal(result.key, key);
    assert.ok(result.title.length > 3, `${key} title missing`);
    assert.ok(result.whatItMeans.length > 20, `${key} whatItMeans missing`);
    assert.ok(result.liveFormula.length > 15, `${key} liveFormula missing`);
    assert.ok(result.liveValueDisplay.length > 0, `${key} liveValueDisplay missing`);
    assert.ok(result.formulaBreakdown.length >= 3, `${key} formulaBreakdown too short`);
    assert.ok(result.benchmarks.green.length > 10, `${key} green benchmark missing`);
    assert.ok(result.benchmarks.yellow.length > 10, `${key} yellow benchmark missing`);
    assert.ok(result.benchmarks.red.length > 10, `${key} red benchmark missing`);
    assert.ok(result.benchmarks.whyLendersCare.length > 15, `${key} whyLendersCare missing`);
  }
});

test('Live formulas dynamically reflect ActiveDealContext mutations (askingPrice, rent, synced CLEANBI)', () => {
  const baseline = createFixtureSnapshot({ askingPrice: 450_000, monthlyRent: 3_500 });
  const stressed = createFixtureSnapshot({
    askingPrice: 720_000,
    monthlyRent: 7_800,
    syncedLocation: {
      address: '4210 S Congress Ave, Austin, TX 78745',
      score: 88,
      grade: 'A',
      lat: 30.22,
      lng: -97.76,
      syncedAt: new Date().toISOString(),
    },
  });

  const dscrBase = resolveMetricInspection('dscr', baseline, {
    isAdmin: false,
    viewPerspective: 'buyer',
  });
  const dscrStressed = resolveMetricInspection('dscr', stressed, {
    isAdmin: false,
    viewPerspective: 'buyer',
  });
  assert.notEqual(dscrBase.liveFormula, dscrStressed.liveFormula);
  assert.ok(stressed.effectiveDscr < baseline.effectiveDscr);

  const rentStressed = resolveMetricInspection('rent_to_revenue', stressed, {
    isAdmin: false,
    viewPerspective: 'buyer',
  });
  assert.equal(rentStressed.statusTone, 'red');
  assert.ok(rentStressed.liveFormula.includes('$7,800'));

  const cleanbiStressed = resolveMetricInspection('cleanbi_score', stressed, {
    isAdmin: false,
    viewPerspective: 'buyer',
  });
  assert.ok(cleanbiStressed.liveValueDisplay.includes('88/100'));
  assert.ok(cleanbiStressed.liveFormula.includes('4210 S Congress Ave'));
});

test('Broker Talk Track privacy gate: strictly hidden unless isAdmin === true AND viewPerspective === broker_split', () => {
  assert.equal(canShowBrokerTalkTrack(false, 'buyer'), false);
  assert.equal(canShowBrokerTalkTrack(false, 'seller'), false);
  assert.equal(canShowBrokerTalkTrack(false, 'broker_split'), false);
  assert.equal(canShowBrokerTalkTrack(true, 'buyer'), false);
  assert.equal(canShowBrokerTalkTrack(true, 'seller'), false);
  assert.equal(canShowBrokerTalkTrack(true, 'broker_split'), true);

  const snapshot = createFixtureSnapshot();
  const forbiddenContexts = [
    { isAdmin: false, viewPerspective: 'buyer' as const },
    { isAdmin: false, viewPerspective: 'seller' as const },
    { isAdmin: false, viewPerspective: 'broker_split' as const },
    { isAdmin: true, viewPerspective: 'buyer' as const },
    { isAdmin: true, viewPerspective: 'seller' as const },
  ];

  for (const key of ALL_METRIC_KEYS) {
    for (const ctx of forbiddenContexts) {
      const res = resolveMetricInspection(key, snapshot, ctx);
      assert.equal(
        res.brokerTalkTrack,
        null,
        `Privacy breach: ${key} leaked brokerTalkTrack for isAdmin=${ctx.isAdmin}, view=${ctx.viewPerspective}`
      );
    }

    const allowed = resolveMetricInspection(key, snapshot, {
      isAdmin: true,
      viewPerspective: 'broker_split',
    });
    assert.ok(
      typeof allowed.brokerTalkTrack === 'string' && allowed.brokerTalkTrack.length > 25,
      `Expected brokerTalkTrack script for ${key} in admin broker_split mode`
    );
  }
});

test('buildMonthlyWaterfallChartData returns all 6 steps and reconciles gross to net cash flow', () => {
  const snapshot = createFixtureSnapshot();
  const steps = buildMonthlyWaterfallChartData(snapshot);
  assert.equal(steps.length, 6);
  assert.deepEqual(
    steps.map((s) => s.step),
    ['Gross Revenue', 'Rent', 'Utilities', 'Maint/Payroll', 'SBA Debt', 'Net Cash Flow']
  );
  const gross = steps[0].delta;
  const deducted = steps
    .slice(1, 5)
    .reduce((sum, step) => sum + step.delta, 0);
  const netStep = steps[5];
  assert.equal(gross + deducted, netStep.delta);
  assert.equal(steps[4].runningAfter, netStep.delta);
});

test('buildExpenseMarginDonutData returns 4 slices totaling ~100% and flags high rent guardrail', () => {
  const healthySnap = createFixtureSnapshot({ monthlyRent: 3_500 });
  const healthyDonut = buildExpenseMarginDonutData(healthySnap);
  assert.equal(healthyDonut.length, 4);
  assert.deepEqual(
    healthyDonut.map((d) => d.id),
    ['rent', 'utilities', 'operating_debt', 'net_margin']
  );
  const totalPct = healthyDonut.reduce((acc, d) => acc + d.actualPercent, 0);
  assert.ok(Math.abs(totalPct - 100) <= 0.6, `Expected ~100% total, got ${totalPct}`);

  const highRentSnap = createFixtureSnapshot({ monthlyRent: 8_500 });
  const highRentDonut = buildExpenseMarginDonutData(highRentSnap);
  const rentSlice = highRentDonut.find((d) => d.id === 'rent');
  assert.ok(rentSlice);
  assert.equal(rentSlice.statusTone, 'red');
  assert.ok(rentSlice.guardrailNote.includes('Over 20%'));
});
