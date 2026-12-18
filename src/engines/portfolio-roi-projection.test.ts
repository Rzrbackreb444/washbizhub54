import assert from 'node:assert/strict';
import test from 'node:test';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import {
  DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS,
  evaluatePortfolioRoiProjection,
  solvePortfolioIrrPct,
} from './portfolio-roi-projection';

const SAMPLE_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-1',
    name: 'Phoenix Ave Express Wash',
    address: '3113 Phoenix Ave, Fort Smith, AR 72903',
    status: 'active',
    monthlyRent: 4_800,
    monthlyRevenue: 29_500,
    cleanbiScore: 86,
    estimatedValue: 540_000,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'loc-2',
    name: 'Rogers Town Center Laundry',
    address: '1420 W Walnut St, Rogers, AR 72756',
    status: 'active',
    monthlyRent: 5_200,
    monthlyRevenue: 32_000,
    cleanbiScore: 82,
    estimatedValue: 585_000,
    createdAt: '2026-01-10T00:00:00.000Z',
  },
  {
    id: 'loc-3',
    name: 'Midtown Coin Turnaround',
    address: '905 Garrison Ave, Fort Smith, AR 72901',
    status: 'maintenance',
    monthlyRent: 4_500,
    monthlyRevenue: 16_000,
    cleanbiScore: 64,
    estimatedValue: 220_000,
    createdAt: '2026-02-01T00:00:00.000Z',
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
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'eq-2',
    locationId: 'loc-2',
    label: 'Huebsch 60 lb #1',
    category: 'Washer',
    capacity: '60 lb',
    status: 'operational',
    vendPrice: 8.25,
    createdAt: '2026-01-10T00:00:00.000Z',
  },
  {
    id: 'eq-3',
    locationId: 'loc-3',
    label: 'Speed Queen 30 lb #1',
    category: 'Washer',
    capacity: '30 lb',
    status: 'service_due',
    vendPrice: 4.5,
    createdAt: '2026-02-01T00:00:00.000Z',
  },
];

test('evaluatePortfolioRoiProjection aggregates NOI, rent ratio, DSCR, CoC ROI, and multi-year schedule across all tracked locations', () => {
  const result = evaluatePortfolioRoiProjection(
    SAMPLE_LOCATIONS,
    SAMPLE_EQUIPMENT,
    DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS
  );

  assert.equal(result.totalTrackedLocations, 3);
  assert.equal(result.includedLocationCount, 3);
  assert.equal(result.excludedLocationCount, 0);
  assert.equal(result.year1GrossRevenue, (29_500 + 32_000 + 16_000) * 12);
  assert.equal(result.year1AnnualRent, (4_800 + 5_200 + 4_500) * 12);

  // Sum of individual store NOIs reconciles exactly to aggregate portfolio NOI
  const summedStoreNoi = result.storeRows.reduce((sum, r) => sum + r.annualNoi, 0);
  assert.equal(summedStoreNoi, result.year1AggregateNoi);
  assert.ok(result.year1AggregateNoi > 300_000);
  assert.ok(result.year1Dscr !== null && result.year1Dscr > 1.25);
  assert.equal(result.sbaDscrVerdict, 'bankable');
  assert.equal(result.yearlySchedule.length, 5);
  assert.ok(result.terminalNetEquity > result.totalEquityInvested);
  assert.ok(result.estimatedIrrPct > 15);
  assert.ok(result.equityMultipleMoic > 1.5);

  // Midtown Turnaround has 28.1% rent-to-revenue -> flagged as over_cap
  const midtown = result.storeRows.find((r) => r.locationId === 'loc-3');
  assert.ok(midtown);
  assert.equal(midtown.sbaRentStatus, 'over_cap');
});

test('excluding an underperforming store immediately improves portfolio NOI margin, DSCR, and excludes its revenue', () => {
  const full = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT);
  const pruned = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    excludedLocationIds: ['loc-3'],
  });

  assert.equal(pruned.includedLocationCount, 2);
  assert.equal(pruned.excludedLocationCount, 1);
  assert.equal(pruned.year1GrossRevenue, (29_500 + 32_000) * 12);
  assert.ok(pruned.year1NoiMarginPct > full.year1NoiMarginPct);
  assert.ok(pruned.year1RentToRevenuePct < full.year1RentToRevenuePct);
});

test('vend-price lift increases aggregate NOI with ~85% margin flow-through and debt-free mode sets DSCR null', () => {
  const base = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    portfolioDebtLtvPct: 0,
    vendPriceLiftPct: 0,
  });
  const lifted = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    portfolioDebtLtvPct: 0,
    vendPriceLiftPct: 10,
  });

  assert.equal(base.year1Dscr, null);
  assert.equal(base.sbaDscrVerdict, 'debt_free');
  assert.equal(base.year1AnnualDebtService, 0);

  const revenueDelta = lifted.year1GrossRevenue - base.year1GrossRevenue;
  const noiDelta = lifted.year1AggregateNoi - base.year1AggregateNoi;
  const flowThroughRatio = noiDelta / revenueDelta;
  assert.ok(flowThroughRatio >= 0.83 && flowThroughRatio <= 0.87);
});

test('handles empty portfolio cleanly without NaN or division errors', () => {
  const empty = evaluatePortfolioRoiProjection([], []);
  assert.equal(empty.includedLocationCount, 0);
  assert.equal(empty.year1AggregateNoi, 0);
  assert.equal(empty.year1CashOnCashRoiPct, 0);
  assert.equal(empty.estimatedIrrPct, 0);
  assert.equal(empty.paybackYears, null);
  assert.equal(empty.yearlySchedule.length, 5);
});

test('solvePortfolioIrrPct matches known exact textbook cash-flow IRR', () => {
  // Invest $100, receive $20/yr for 5 years + $100 principal back at Year 5 => exact 20.0% IRR
  const irr = solvePortfolioIrrPct([-100, 20, 20, 20, 20, 120]);
  assert.ok(Math.abs(irr - 20.0) <= 0.2, `Expected ~20%, got ${irr}%`);
});

test('targetMonthlyGrossRevenueUsd simulates aggressive revenue growth with operating leverage and exact store reconciliation', () => {
  const base = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT);
  const aggressiveRevMonthly = Math.round(base.baselineMonthlyGrossRevenue * 1.5);
  const simulated = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    targetMonthlyGrossRevenueUsd: aggressiveRevMonthly,
  });

  assert.equal(simulated.targetScenarioActive, true);
  assert.equal(simulated.year1GrossRevenue, aggressiveRevMonthly * 12);
  assert.equal(simulated.year1MonthlyGrossRevenue, aggressiveRevMonthly);
  assert.ok(simulated.targetRevenueLiftPct !== null && simulated.targetRevenueLiftPct > 45);
  assert.ok(simulated.year1AggregateNoi > base.year1AggregateNoi);
  assert.ok(simulated.year1NoiMarginPct > base.year1NoiMarginPct);
  assert.ok(simulated.year1CashOnCashRoiPct > base.year1CashOnCashRoiPct);
  assert.ok(simulated.terminalNetEquity > base.terminalNetEquity);

  // Per-store revenues and NOIs reconcile exactly to portfolio totals
  const summedRev = simulated.storeRows
    .filter((r) => r.included)
    .reduce((sum, r) => sum + r.projectedYear1Revenue, 0);
  const summedNoi = simulated.storeRows
    .filter((r) => r.included)
    .reduce((sum, r) => sum + r.annualNoi, 0);
  assert.equal(summedRev, simulated.year1GrossRevenue);
  assert.equal(summedNoi, simulated.year1AggregateNoi);
});

test('targetMonthlyEbitdaUsd calibrates Year-1 NOI, DSCR, IRR, and respects contractual lease ceiling', () => {
  const base = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT);
  const targetRev = Math.round(base.baselineMonthlyGrossRevenue * 1.45);
  const targetEbitda = Math.round(base.baselineMonthlyEbitda * 1.65);

  const simulated = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    targetMonthlyGrossRevenueUsd: targetRev,
    targetMonthlyEbitdaUsd: targetEbitda,
  });

  assert.equal(simulated.targetScenarioActive, true);
  assert.equal(simulated.year1AggregateNoi, targetEbitda * 12);
  assert.equal(simulated.year1MonthlyNoi, targetEbitda);
  assert.ok(simulated.year1Dscr !== null && base.year1Dscr !== null);
  assert.ok(simulated.year1Dscr > base.year1Dscr);
  assert.ok(simulated.estimatedIrrPct > base.estimatedIrrPct);

  // Exact per-store reconciliation still holds
  const summedNoi = simulated.storeRows
    .filter((r) => r.included)
    .reduce((sum, r) => sum + r.annualNoi, 0);
  assert.equal(summedNoi, simulated.year1AggregateNoi);

  // Requesting EBITDA above gross revenue minus rent clamps cleanly at maxAchievableMonthlyEbitda
  const overCapped = evaluatePortfolioRoiProjection(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    targetMonthlyEbitdaUsd: 2_000_000,
  });
  assert.equal(
    overCapped.year1AggregateNoi,
    overCapped.year1GrossRevenue - overCapped.year1AnnualRent
  );
  assert.ok(overCapped.year1OperatingExpenses >= overCapped.year1AnnualRent);
});

