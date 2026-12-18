import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPortfolioRevenueRentCoverageTrend,
  SBA_RENT_COVERAGE_TARGET,
} from '../portfolio-analytics';
import type { EquipmentRecord, LocationRecord } from '../../types/washbiz';

function makeStore(overrides: Partial<LocationRecord> = {}): LocationRecord {
  return {
    id: overrides.id ?? 'loc-1',
    name: overrides.name ?? 'Main Street Coin Laundry',
    address: overrides.address ?? '120 Main St, Austin, TX 78701',
    monthlyRent: overrides.monthlyRent ?? 5000,
    status: overrides.status ?? 'active',
    createdAt: overrides.createdAt ?? '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeMachine(overrides: Partial<EquipmentRecord> = {}): EquipmentRecord {
  return {
    id: overrides.id ?? 'eq-1',
    locationId: overrides.locationId ?? 'loc-1',
    label: overrides.label ?? 'Dexter T-600 #1',
    category: overrides.category ?? 'Washer',
    capacity: overrides.capacity ?? '40lb',
    vendPrice: overrides.vendPrice ?? 6.5,
    status: overrides.status ?? 'operational',
    createdAt: overrides.createdAt ?? '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('buildPortfolioRevenueRentCoverageTrend computes dual-axis revenue & coverage ratio across 12M', () => {
  const locations = [makeStore({ id: 'loc-1', monthlyRent: 4200 })];
  const equipment = Array.from({ length: 24 }, (_, idx) =>
    makeMachine({
      id: `eq-${idx + 1}`,
      locationId: 'loc-1',
      label: `Washer ${idx + 1}`,
      vendPrice: 6.25,
    })
  );

  const result = buildPortfolioRevenueRentCoverageTrend(locations, equipment, {
    dateRange: '12m',
    referenceMonthIndex: 11,
    referenceYear: 2026,
  });

  assert.equal(result.monthCount, 12);
  assert.equal(result.series.length, 12);
  assert.equal(result.sbaTargetCoverage, SBA_RENT_COVERAGE_TARGET);
  assert.equal(result.hasRevenueData, true);
  assert.equal(result.hasRentData, true);
  assert.ok(result.averageMonthlyRevenue > 0);
  assert.ok(result.averageRentCoverageRatio !== null && result.averageRentCoverageRatio > 0);

  for (const pt of result.series) {
    assert.ok(pt.rentCoverageRatio !== null);
    const expectedRatio = Math.round((pt.monthlyRevenue / pt.monthlyRent) * 100) / 100;
    assert.equal(pt.rentCoverageRatio, expectedRatio);
    assert.equal(
      pt.coverageSpreadVsTarget,
      Math.round((expectedRatio - SBA_RENT_COVERAGE_TARGET) * 100) / 100
    );
  }
});

test('buildPortfolioRevenueRentCoverageTrend handles real-estate-owned stores ($0 rent) without division errors', () => {
  const locations = [makeStore({ id: 'loc-owned', monthlyRent: 0 })];
  const equipment = Array.from({ length: 12 }, (_, idx) =>
    makeMachine({ id: `eq-owned-${idx}`, locationId: 'loc-owned', vendPrice: 5.5 })
  );

  const result = buildPortfolioRevenueRentCoverageTrend(locations, equipment, {
    dateRange: '6m',
    referenceMonthIndex: 11,
    referenceYear: 2026,
  });

  assert.equal(result.monthCount, 6);
  assert.equal(result.hasRevenueData, true);
  assert.equal(result.hasRentData, false);
  assert.equal(result.averageRentCoverageRatio, null);
  assert.equal(result.latestCoverageStatus, 'debt_free');
  assert.equal(result.monthsMeetingSbaTarget, 6);
});

test('buildPortfolioRevenueRentCoverageTrend returns clean empty state when no locations exist', () => {
  const result = buildPortfolioRevenueRentCoverageTrend([], [], {
    dateRange: '12m',
  });

  assert.equal(result.hasRevenueData, false);
  assert.equal(result.hasRentData, false);
  assert.equal(result.averageMonthlyRevenue, 0);
  assert.equal(result.averageRentCoverageRatio, null);
  assert.equal(result.latestCoverageStatus, 'no_data');
});
