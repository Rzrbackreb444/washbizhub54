import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPortfolioMonthlyGrossRevenueComparison } from '../engines/portfolio-analytics';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import { buildRevenueComparisonPngSummaryModel } from './revenueComparisonPngExport';

const TEST_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-a',
    name: 'Phoenix Ave Express Wash',
    address: '3113 Phoenix Ave, Fort Smith, AR 72903',
    status: 'active',
    monthlyRent: 4_800,
    monthlyRevenue: 31_000,
    cleanbiScore: 86,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'loc-b',
    name: 'Rogers Town Center Laundry',
    address: '1420 W Walnut St, Rogers, AR 72756',
    status: 'active',
    monthlyRent: 5_100,
    monthlyRevenue: 27_000,
    cleanbiScore: 82,
    createdAt: '2026-01-10T00:00:00.000Z',
  },
];

const TEST_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-a',
    locationId: 'loc-a',
    label: 'Dexter T-600 #1',
    category: 'Washer',
    capacity: '40 lb',
    status: 'operational',
    vendPrice: 6.5,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'eq-b',
    locationId: 'loc-b',
    label: 'Huebsch 60 lb #1',
    category: 'Washer',
    capacity: '60 lb',
    status: 'operational',
    vendPrice: 8.25,
    createdAt: '2026-01-10T00:00:00.000Z',
  },
];

test('buildRevenueComparisonPngSummaryModel computes target attainment, per-store benchmark, and filename accurately', () => {
  const comparison = buildPortfolioMonthlyGrossRevenueComparison(
    TEST_LOCATIONS,
    TEST_EQUIPMENT,
    { dateRange: '12m' }
  );

  const targetMonthly = Math.round(comparison.averageMonthlyPortfolioRevenue * 1.15);
  const model = buildRevenueComparisonPngSummaryModel({
    comparison,
    viewMode: 'yoy',
    showTargetOverlay: true,
    targetMonthlyRevenueUsd: targetMonthly,
    generatedAt: new Date('2026-12-18T12:00:00.000Z'),
  });

  assert.equal(model.filename, 'washbizhub-gross-revenue-comparison-yoy-12m-2026-12-18.png');
  assert.equal(model.activeTargetMonthlyUsd, targetMonthly);
  assert.equal(model.perStoreTargetMonthlyUsd, Math.round(targetMonthly / 2));
  assert.equal(model.totalPeriodTargetUsd, targetMonthly * 12);
  assert.equal(model.benchmarkRows.length, 12);
  assert.ok(
    model.targetAttainmentPercent !== null &&
      model.targetAttainmentPercent > 75 &&
      model.targetAttainmentPercent < 100
  );
  assert.equal(
    model.targetVarianceDollars,
    comparison.totalCurrentRevenue - targetMonthly * 12
  );
  assert.ok(
    model.targetVariancePercent !== null &&
      model.targetVariancePercent < 0 &&
      model.targetVariancePercent > -25
  );

  // Exceeding projection produces positive targetVariancePercent
  const conservativeTarget = Math.round(comparison.averageMonthlyPortfolioRevenue * 0.85);
  const exceedingModel = buildRevenueComparisonPngSummaryModel({
    comparison,
    viewMode: 'yoy',
    showTargetOverlay: true,
    targetMonthlyRevenueUsd: conservativeTarget,
  });
  assert.ok(
    exceedingModel.targetVariancePercent !== null && exceedingModel.targetVariancePercent > 10
  );
});

test('buildRevenueComparisonPngSummaryModel handles store comparison mode and zero target cleanly', () => {
  const comparison = buildPortfolioMonthlyGrossRevenueComparison(
    TEST_LOCATIONS,
    TEST_EQUIPMENT,
    { dateRange: '6m' }
  );

  const model = buildRevenueComparisonPngSummaryModel({
    comparison,
    viewMode: 'stores',
    showTargetOverlay: false,
    targetMonthlyRevenueUsd: 0,
    isFiltered: true,
    totalLocationsCount: 5,
    generatedAt: new Date('2026-12-18T12:00:00.000Z'),
  });

  assert.equal(model.filename, 'washbizhub-gross-revenue-comparison-by-store-6m-2026-12-18.png');
  assert.match(model.subtitle, /Store-by-Store Monthly Comparison/);
  assert.match(model.subtitle, /2 of 5 Filtered Stores/);
  assert.equal(model.targetAttainmentPercent, null);
  assert.equal(model.targetVariancePercent, null);
  assert.equal(model.monthsMeetingTarget, 0);
});
