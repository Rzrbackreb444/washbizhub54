import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDealSimulator,
  DEFAULT_SIMULATOR_INPUT,
  evaluateAddressFreeGrade,
  scoreToFreeGrade,
} from './cleanbi-free-grade';

test('evaluateAddressFreeGrade produces deterministic A–C grades for any U.S. address', () => {
  const first = evaluateAddressFreeGrade('410 Oak Ave, Dallas, TX 75201');
  const second = evaluateAddressFreeGrade('  410 Oak Ave,   Dallas, TX 75201 ');

  assert.equal(first.normalizedAddress, '410 Oak Ave, Dallas, TX 75201');
  assert.equal(first.score, second.score);
  assert.equal(first.grade, second.grade);
  assert.ok(first.score >= 58 && first.score <= 94);
  assert.ok(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C'].includes(first.grade));
  assert.equal(first.verifyNext.length, 3);
});

test('scoreToFreeGrade maps boundaries accurately across A–C scale', () => {
  assert.equal(scoreToFreeGrade(92), 'A');
  assert.equal(scoreToFreeGrade(86), 'A-');
  assert.equal(scoreToFreeGrade(81), 'B+');
  assert.equal(scoreToFreeGrade(76), 'B');
  assert.equal(scoreToFreeGrade(71), 'B-');
  assert.equal(scoreToFreeGrade(66), 'C+');
  assert.equal(scoreToFreeGrade(60), 'C');
});

test('calculateDealSimulator computes non-zero real default metrics and realistic DSCR', () => {
  const out = calculateDealSimulator(DEFAULT_SIMULATOR_INPUT);

  assert.ok(out.estimatedAnnualSde > 80000);
  assert.ok(out.annualDebtService > 30000);
  assert.ok(out.yearOneNetCashFlow > 20000);
  assert.ok(out.dscr >= 1.5);
  assert.ok(out.rentToRevenuePercent < 20);
  assert.equal(out.verdict, 'strong_buy');
});

test('calculateDealSimulator flags overpriced high-rent deals as pass_or_reprice', () => {
  const out = calculateDealSimulator({
    ...DEFAULT_SIMULATOR_INPUT,
    askingPrice: 550000,
    monthlyRent: 7200,
  });

  assert.equal(out.verdict, 'pass_or_reprice');
  assert.ok(out.rentToRevenuePercent > 25);
});
