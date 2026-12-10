import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateFixOrReplace,
  healthScoreToCondition,
  MACHINE_TYPE_DEFAULTS,
} from './fixOrReplace.ts';

test('Fix-or-Replace recommends repair for a mid-life Tier-1 washer with minor valve/lock repair', () => {
  const res = evaluateFixOrReplace({
    brand: 'speed_queen',
    machineType: 'washer',
    machineAgeYears: 5,
    healthScore: 80,
    dailyRevenueUsd: 26,
    repairCostUsd: 280,
    replacementCostUsd: 9_800,
    expectedRepairExtensionMonths: 36,
  });

  assert.equal(res.verdict, 'repair');
  assert.ok(res.repairToFmvPercent < 15, `Expected low repair-to-FMV %, got ${res.repairToFmvPercent}`);
  assert.ok(res.annualizedRepairCostUsd < res.annualizedReplaceCostUsd);
  assert.ok(res.repairDowntimeLossUsd < 100, 'Realistic 2-day net margin loss should be modest');
});

test('Fix-or-Replace recommends replace when an aged washer hits the 50% Repair-to-FMV rule (e.g., bearing + inverter job)', () => {
  const res = evaluateFixOrReplace({
    brand: 'dexter',
    machineType: 'washer',
    machineAgeYears: 12,
    healthScore: 42,
    dailyRevenueUsd: 28,
    repairCostUsd: 2_200,
    replacementCostUsd: 10_500,
    expectedRepairExtensionMonths: 14,
  });

  assert.equal(res.verdict, 'replace');
  assert.ok(res.repairToFmvPercent >= 50, `Expected >= 50% repair-to-FMV, got ${res.repairToFmvPercent}`);
  assert.ok(res.annualizedSavingsIfReplacedUsd > 0);
  assert.ok(res.triggers.length >= 2);
});

test('Fix-or-Replace recommends replace on critically degraded machine even with moderate repair quote', () => {
  const res = evaluateFixOrReplace({
    brand: 'maytag',
    machineType: 'dryer',
    machineAgeYears: 13,
    healthScore: 22,
    dailyRevenueUsd: 18,
    repairCostUsd: 550,
    replacementCostUsd: 6_200,
    expectedRepairExtensionMonths: 9,
  });

  assert.equal(res.verdict, 'replace');
  assert.equal(res.healthRisk, 'high');
});

test('Fix-or-Replace handles zero/edge inputs safely without NaN or Infinity', () => {
  const res = evaluateFixOrReplace({
    brand: 'other',
    machineType: 'stack',
    machineAgeYears: 0,
    healthScore: 100,
    dailyRevenueUsd: 0,
    repairCostUsd: 0,
    replacementCostUsd: 500,
    expectedRepairExtensionMonths: 0,
  });

  assert.equal(Number.isFinite(res.annualizedRepairCostUsd), true);
  assert.equal(Number.isFinite(res.annualizedReplaceCostUsd), true);
  assert.equal(Number.isFinite(res.repairToFmvPercent), true);
  assert.equal(res.repairDowntimeLossUsd, 0);
  assert.equal(res.replaceDowntimeLossUsd, 0);
});

test('healthScoreToCondition maps thresholds deterministically and defaults are realistic', () => {
  assert.equal(healthScoreToCondition(92), 'excellent');
  assert.equal(healthScoreToCondition(70), 'good');
  assert.equal(healthScoreToCondition(45), 'fair');
  assert.equal(healthScoreToCondition(20), 'poor');
  assert.ok(MACHINE_TYPE_DEFAULTS.washer.defaultDailyRevenueUsd <= 40);
});
