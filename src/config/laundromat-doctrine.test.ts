import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_DOCTRINE_LEASE_RED_FLAGS,
  CLEANBI_SCORECARD_FREE_PDF_URL,
  DOCTRINE_APPENDICES,
  DOCTRINE_BOOK_COVER_URL,
  DOCTRINE_CLEANBI_RUBRIC,
  DOCTRINE_COMMANDMENTS,
  DOCTRINE_EDITION,
  DOCTRINE_LAUNCH_PHASES,
  DOCTRINE_LEASE_RED_FLAG_TIERS,
  DOCTRINE_PARTS,
  DOCTRINE_SCORECARD_PRESETS,
  calculateDoctrineCleanbiScore,
  evaluateDoctrineLeaseChecklist,
  findWeakestCleanbiFactor,
} from './laundromat-doctrine.ts';

test('CLEANBI 100-point rubric weights sum to exactly 100 and cover all 7 letters', () => {
  const totalWeight = DOCTRINE_CLEANBI_RUBRIC.reduce((sum, item) => sum + item.weight, 0);
  assert.equal(totalWeight, 100);
  const letters = new Set(DOCTRINE_CLEANBI_RUBRIC.map((item) => item.letter));
  assert.deepEqual(letters, new Set(['C', 'L', 'E', 'A', 'N', 'B', 'I']));
});

test('calculateDoctrineCleanbiScore matches Chapter 4 grade thresholds and clamps out-of-range inputs', () => {
  const gradeA = calculateDoctrineCleanbiScore({
    C: 9,
    L: 8.5,
    E: 8.5,
    A: 9,
    N: 9,
    B: 9,
    I: 8,
  });
  assert.equal(gradeA.grade, 'A');
  assert.ok(gradeA.totalPoints >= 85 && gradeA.totalPoints <= 100);

  const gradeB = calculateDoctrineCleanbiScore({
    C: 7,
    L: 7,
    E: 7,
    A: 7,
    N: 7,
    B: 7,
    I: 7,
  });
  assert.equal(gradeB.totalPoints, 70);
  assert.equal(gradeB.grade, 'B');

  const gradeC = calculateDoctrineCleanbiScore({
    C: 5.5,
    L: 5.5,
    E: 5.5,
    A: 5.5,
    N: 5.5,
    B: 5.5,
    I: 5.5,
  });
  assert.equal(gradeC.totalPoints, 55);
  assert.equal(gradeC.grade, 'C');

  const gradePass = calculateDoctrineCleanbiScore({
    C: 5.4,
    L: 5.4,
    E: 5.4,
    A: 5.4,
    N: 5.4,
    B: 5.4,
    I: 5.4,
  });
  assert.equal(gradePass.totalPoints, 54);
  assert.equal(gradePass.grade, 'Pass');

  const clampedMax = calculateDoctrineCleanbiScore({
    C: 99,
    L: 99,
    E: 99,
    A: 99,
    N: 99,
    B: 99,
    I: 99,
  });
  assert.equal(clampedMax.totalPoints, 100);
  assert.equal(clampedMax.grade, 'A');

  const clampedMin = calculateDoctrineCleanbiScore({
    C: -5,
    L: -5,
    E: -5,
    A: -5,
    N: -5,
    B: -5,
    I: -5,
  });
  assert.equal(clampedMin.totalPoints, 0);
  assert.equal(clampedMin.grade, 'Pass');
});

test('Doctrine structure matches 312-page Revised & Expanded Edition (5 parts, 25 sequential chapters, 12 commandments, 8 appendices)', () => {
  assert.equal(DOCTRINE_EDITION.pageCount, 312);
  assert.equal(DOCTRINE_PARTS.length, 5);
  const allChapters = DOCTRINE_PARTS.flatMap((part) => part.chapters);
  assert.equal(allChapters.length, 25);
  allChapters.forEach((chapter, index) => {
    assert.equal(chapter.number, index + 1);
    assert.ok(chapter.title.length > 0);
  });

  assert.equal(DOCTRINE_COMMANDMENTS.length, 12);
  assert.equal(DOCTRINE_APPENDICES.length, 8);
  assert.equal(DOCTRINE_LAUNCH_PHASES.length, 4);
});

test('public book assets reference official uploaded cover and free scorecard only (never full interior PDF)', () => {
  assert.equal(
    DOCTRINE_BOOK_COVER_URL,
    '/assets/aistudio/Laundromat_Doctrine_Kindle_Cover_1600x2400_cffcbfd4.jpg'
  );
  assert.equal(
    CLEANBI_SCORECARD_FREE_PDF_URL,
    '/assets/aistudio/CLEANBI_Location_Scorecard_Free_c62fe7da.pdf'
  );
  assert.ok(!CLEANBI_SCORECARD_FREE_PDF_URL.includes('Interior'));
  assert.ok(!CLEANBI_SCORECARD_FREE_PDF_URL.includes('FULL_DRAFT'));
});

test('scorecard presets span Grades A, B, and C and weakest-factor diagnostic flags lowest rating', () => {
  const prime = DOCTRINE_SCORECARD_PRESETS.find((p) => p.id === 'prime')!;
  const negotiate = DOCTRINE_SCORECARD_PRESETS.find((p) => p.id === 'negotiate')!;
  const turnaround = DOCTRINE_SCORECARD_PRESETS.find((p) => p.id === 'turnaround')!;

  assert.equal(calculateDoctrineCleanbiScore(prime.ratings).grade, 'A');
  assert.equal(calculateDoctrineCleanbiScore(negotiate.ratings).grade, 'B');
  assert.equal(calculateDoctrineCleanbiScore(turnaround.ratings).grade, 'C');

  const weakNegotiate = findWeakestCleanbiFactor(negotiate.ratings);
  assert.equal(weakNegotiate.factor.letter, 'L');
  assert.equal(weakNegotiate.rating, 5.5);

  const weakTurnaround = findWeakestCleanbiFactor(turnaround.ratings);
  assert.equal(weakTurnaround.factor.letter, 'E');
  assert.equal(weakTurnaround.rating, 4.5);
});

test('Appendix C Lease Red-Flag Screener covers all 5 tiers and escalates Tier 1 deal-killers cleanly', () => {
  assert.equal(DOCTRINE_LEASE_RED_FLAG_TIERS.length, 5);
  assert.equal(ALL_DOCTRINE_LEASE_RED_FLAGS.length, 15);

  const clean = evaluateDoctrineLeaseChecklist([]);
  assert.equal(clean.status, 'Clean Lease Armor');
  assert.equal(clean.flaggedCount, 0);
  assert.equal(clean.dealKillerCount, 0);

  const marginRisk = evaluateDoctrineLeaseChecklist(['high_rent_ratio', 'uncapped_nnn']);
  assert.equal(marginRisk.status, 'Negotiate Before Signing LOI');
  assert.equal(marginRisk.flaggedCount, 2);
  assert.equal(marginRisk.dealKillerCount, 0);

  const dealKiller = evaluateDoctrineLeaseChecklist(['parking_not_guaranteed', 'short_term']);
  assert.equal(dealKiller.status, 'Deal-Killer Detected — Walk or Rewrite');
  assert.equal(dealKiller.dealKillerCount, 1);
  assert.equal(dealKiller.flaggedCount, 2);
  // Tier 1 deal-killer sorted ahead of Tier 5 friction
  assert.equal(dealKiller.flaggedItems[0].id, 'short_term');
});
