import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import {
  buildMyStoresKpiMonthlySparklines,
  buildPortfolioMonthlyGrossRevenueComparison,
  evaluateRevenueThresholdAlerts,
} from './portfolio-analytics';

const SAMPLE_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-1',
    name: 'Heights Express Laundry',
    address: '1420 N Shepherd Dr, Houston, TX 77008',
    status: 'active',
    monthlyRent: 4800,
    monthlyRevenue: 32000,
    cleanbiScore: 86,
    createdAt: '2025-02-15T00:00:00.000Z',
  },
  {
    id: 'loc-2',
    name: 'Katy Spin & Fold',
    address: '2110 Fry Rd, Katy, TX 77449',
    status: 'active',
    monthlyRent: 3900,
    monthlyRevenue: 24000,
    cleanbiScore: 82,
    createdAt: '2025-11-10T00:00:00.000Z',
  },
];

const SAMPLE_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-1',
    locationId: 'loc-1',
    label: 'Dexter T-600 #1',
    category: 'Washer',
    capacity: '40 lb',
    status: 'operational',
    vendPrice: 6.5,
    createdAt: '2025-02-15T00:00:00.000Z',
  },
  {
    id: 'eq-2',
    locationId: 'loc-1',
    label: 'Dexter T-900 #2',
    category: 'Washer',
    capacity: '60 lb',
    status: 'service_due',
    vendPrice: 8.5,
    createdAt: '2025-04-01T00:00:00.000Z',
  },
  {
    id: 'eq-3',
    locationId: 'loc-2',
    label: 'Speed Queen Stack #1',
    category: 'Dryer',
    capacity: '30 lb',
    status: 'out_of_service',
    vendPrice: 2.5,
    createdAt: '2025-11-12T00:00:00.000Z',
  },
  {
    id: 'eq-4',
    locationId: 'loc-2',
    label: 'Speed Queen Stack #2',
    category: 'Dryer',
    capacity: '30 lb',
    status: 'operational',
    vendPrice: 2.5,
    createdAt: '2026-01-08T00:00:00.000Z',
  },
];

describe('evaluateRevenueThresholdAlerts', () => {
  it('returns no alert when all monthly actuals remain within 10% of the operator target', () => {
    const comparison = buildPortfolioMonthlyGrossRevenueComparison(
      SAMPLE_LOCATIONS,
      SAMPLE_EQUIPMENT,
      { dateRange: '12m', referenceMonthIndex: 2, referenceYear: 2026 }
    );

    const minMonthRevenue = Math.min(...comparison.series.map((pt) => pt.currentGrossRevenue));
    // Target positioned so even the lowest month is only ~5% below target
    const comfortableTarget = Math.round(minMonthRevenue / 0.95);
    const report = evaluateRevenueThresholdAlerts(comparison, comfortableTarget, 10);

    assert.equal(report.hasAlert, false);
    assert.equal(report.severity, 'none');
    assert.equal(report.breachedMonths.length, 0);
    assert.equal(report.worstMonthBreach, null);
    assert.equal(report.thresholdFloorUsd, Math.round(comfortableTarget * 0.9));
  });

  it('triggers a critical shortfall alert when actual monthly revenue falls >10% below target', () => {
    const comparison = buildPortfolioMonthlyGrossRevenueComparison(
      SAMPLE_LOCATIONS,
      SAMPLE_EQUIPMENT,
      { dateRange: '12m', referenceMonthIndex: 2, referenceYear: 2026 }
    );

    // Aggressive target 30% above average guarantees >10% shortfall across the window
    const aggressiveTarget = Math.round(comparison.averageMonthlyPortfolioRevenue * 1.3);
    const report = evaluateRevenueThresholdAlerts(comparison, aggressiveTarget, 10);

    assert.equal(report.hasAlert, true);
    assert.equal(report.severity, 'critical');
    assert.ok(report.breachedMonths.length > 0);
    assert.ok(report.worstMonthBreach !== null);
    assert.ok((report.worstMonthBreach?.shortfallPercent ?? 0) > 10);
    assert.equal(report.thresholdFloorUsd, Math.round(aggressiveTarget * 0.9));
  });

  it('handles empty portfolios or zero target safely without NaN', () => {
    const emptyComparison = buildPortfolioMonthlyGrossRevenueComparison([], [], {
      dateRange: '6m',
    });
    const report = evaluateRevenueThresholdAlerts(emptyComparison, 50000, 10);

    assert.equal(report.hasAlert, false);
    assert.equal(report.severity, 'none');
    assert.equal(report.breachedMonths.length, 0);

    const zeroTargetReport = evaluateRevenueThresholdAlerts(emptyComparison, 0, 10);
    assert.equal(zeroTargetReport.hasAlert, false);
    assert.equal(zeroTargetReport.thresholdFloorUsd, 0);
  });
});

describe('buildMyStoresKpiMonthlySparklines', () => {
  it('reconciles terminal sparkline points exactly to live My Stores KPI card totals', () => {
    const result = buildMyStoresKpiMonthlySparklines(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
      dateRange: '12m',
      referenceMonthIndex: 2,
      referenceYear: 2026,
    });

    assert.equal(result.monthCount, 12);
    assert.equal(result.locations.points.length, 12);
    assert.equal(result.machines.points.length, 12);
    assert.equal(result.service.points.length, 12);
    assert.equal(result.lease.points.length, 12);

    // Terminal values must reconcile 100% with the active KPI strip counters
    assert.equal(result.locations.currentValue, SAMPLE_LOCATIONS.length);
    assert.equal(result.machines.currentValue, SAMPLE_EQUIPMENT.length);
    assert.equal(result.service.currentValue, 2); // 1 service_due + 1 out_of_service
    assert.equal(result.lease.currentValue, 4800 + 3900);

    // Polarity rules: Locations & Machines upward = positive; Service & Lease inverted
    assert.equal(result.locations.invertPolarity, false);
    assert.equal(result.machines.invertPolarity, false);
    assert.equal(result.service.invertPolarity, true);
    assert.equal(result.lease.invertPolarity, true);

    // Chronological onboarding inside the 12m window should show growth
    assert.equal(result.locations.direction, 'up');
    assert.ok(result.locations.deltaPercent > 0);
    assert.equal(result.machines.direction, 'up');
    assert.ok(result.machines.deltaPercent > 0);
  });

  it('handles empty portfolios cleanly with flat zero sparklines', () => {
    const result = buildMyStoresKpiMonthlySparklines([], [], {
      dateRange: '6m',
      referenceMonthIndex: 2,
      referenceYear: 2026,
    });

    assert.equal(result.monthCount, 6);
    assert.equal(result.locations.currentValue, 0);
    assert.equal(result.machines.currentValue, 0);
    assert.equal(result.service.currentValue, 0);
    assert.equal(result.lease.currentValue, 0);
    assert.equal(result.locations.direction, 'flat');
    assert.equal(result.lease.deltaPercent, 0);
  });
});
