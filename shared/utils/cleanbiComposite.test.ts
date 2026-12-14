import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanbiCompositeScore, cleanbiLetterGrade, CLEANBI_SIGNAL_WEIGHTS } from './cleanbiComposite.ts';
import { scoreToFreeGrade } from '../../src/engines/cleanbi-free-grade.ts';

test('letter bands follow the published CLEANBI scorecard: 85+ is A, 70-84 is B, under 70 is C', () => {
  for (let score = 35; score <= 100; score++) {
    const family = cleanbiLetterGrade(score)[0];
    const expected = score >= 85 ? 'A' : score >= 70 ? 'B' : 'C';
    assert.equal(family, expected, `score ${score} graded ${cleanbiLetterGrade(score)}`);
  }
});

test('the free address grade and the valuation grade use the same bands', () => {
  for (let score = 35; score <= 100; score++) {
    assert.equal(scoreToFreeGrade(score), cleanbiLetterGrade(score));
  }
});

test('composite score uses the published weights and stays within 35-98', () => {
  const weights = Object.values(CLEANBI_SIGNAL_WEIGHTS).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(weights - 1) < 1e-9, 'weights sum to 1');
  assert.equal(cleanbiCompositeScore({ catchment: 80, rivalPressure: 70, utilitySolar: 60, buildingLease: 90 }), 76);
  assert.equal(cleanbiCompositeScore({ catchment: 0, rivalPressure: 0, utilitySolar: 0, buildingLease: 0 }), 35);
  assert.equal(cleanbiCompositeScore({ catchment: 100, rivalPressure: 100, utilitySolar: 100, buildingLease: 100 }), 98);
});
