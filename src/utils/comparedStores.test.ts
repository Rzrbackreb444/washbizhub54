import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_COMPARED_STORES,
  normalizeStoreAddressKey,
  estimateMonthlyUtilityBenchmark,
  upsertComparedStore,
  updateComparedStoreMetrics,
  computeComparisonWinners,
  type ComparedStoreRecord,
  type ComparedStoreUpsertInput,
} from './comparedStores';

function makeStoreInput(
  overrides: Partial<ComparedStoreUpsertInput> & { address: string }
): ComparedStoreUpsertInput {
  return {
    cleanbiScore: 78,
    cleanbiGrade: 'B',
    renterDensityPercent: 52,
    medianHouseholdIncome: 61_000,
    competitorsWithin1_5Miles: 2,
    googleRating: 4.3,
    googleReviewCount: 84,
    electricRateCentsKwh: 12.6,
    gasRateDollarsMcf: 9.8,
    utilityStateCode: 'TX',
    valuationLow: 310_000,
    valuationMid: 365_000,
    valuationHigh: 420_000,
    analyzedAt: 1_700_000_000_000,
    ...overrides,
  };
}

test('normalizeStoreAddressKey canonicalizes punctuation, whitespace, and case', () => {
  assert.equal(
    normalizeStoreAddressKey('  2100 Ross Ave.,  Dallas, TX 75201  '),
    '2100 ross ave dallas tx 75201'
  );
  assert.equal(
    normalizeStoreAddressKey('2100 Ross Ave Dallas TX 75201'),
    normalizeStoreAddressKey('2100 ROSS AVE., Dallas, TX 75201')
  );
  assert.equal(normalizeStoreAddressKey('   '), '');
});

test('upsertComparedStore accumulates up to 4 stores, deduplicates by address, and keeps primary anchored at index 0', () => {
  let list: ComparedStoreRecord[] = [];

  // 1. Primary subject store
  list = upsertComparedStore(
    list,
    makeStoreInput({
      address: '2100 Ross Ave, Dallas, TX 75201',
      storeName: 'Subject Laundromat',
      isPrimarySubject: true,
      cleanbiScore: 86,
      cleanbiGrade: 'A',
      analyzedAt: 1000,
    })
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].isPrimarySubject, true);
  assert.equal(list[0].cleanbiScore, 86);

  // 2. Duplicate primary address with punctuation difference updates in place instead of duplicating
  list = upsertComparedStore(
    list,
    makeStoreInput({
      address: '2100 Ross Ave., Dallas, TX 75201',
      storeName: 'Subject Laundromat Updated',
      cleanbiScore: 89,
      cleanbiGrade: 'A',
      analyzedAt: 1500,
    })
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].isPrimarySubject, true);
  assert.equal(list[0].cleanbiScore, 89);
  assert.equal(list[0].storeName, 'Subject Laundromat Updated');

  // 3. Add 4 competitors -> list must cap at MAX_COMPARED_STORES (4) while keeping primary at index 0
  const competitors = [
    { address: '101 Main St, Dallas, TX 75201', storeName: 'Rival 1', analyzedAt: 2000 },
    { address: '202 Elm St, Dallas, TX 75201', storeName: 'Rival 2', analyzedAt: 3000 },
    { address: '303 Commerce St, Dallas, TX 75201', storeName: 'Rival 3', analyzedAt: 4000 },
    { address: '404 Akard St, Dallas, TX 75201', storeName: 'Rival 4', analyzedAt: 5000 },
  ];

  for (const comp of competitors) {
    list = upsertComparedStore(
      list,
      makeStoreInput({
        ...comp,
        isPrimarySubject: false,
      })
    );
  }

  assert.equal(list.length, MAX_COMPARED_STORES);
  assert.equal(list[0].isPrimarySubject, true);
  assert.equal(list[0].address, '2100 Ross Ave., Dallas, TX 75201');
  // Oldest rival (Rival 1) evicted, most recent 3 rivals retained
  assert.deepEqual(
    list.slice(1).map((s) => s.storeName),
    ['Rival 2', 'Rival 3', 'Rival 4']
  );
  // Only index 0 is primary
  assert.equal(list.filter((s) => s.isPrimarySubject).length, 1);
});

test('updateComparedStoreMetrics patches EIA, Census, and valuation bands onto the matching address', () => {
  const initial = upsertComparedStore(
    [],
    makeStoreInput({
      address: '550 Oak St, Austin, TX 78701',
      electricRateCentsKwh: null,
      gasRateDollarsMcf: null,
      renterDensityPercent: 45,
    })
  );

  const patched = updateComparedStoreMetrics(initial, '550 OAK ST., AUSTIN, TX 78701', {
    electricRateCentsKwh: 11.4,
    gasRateDollarsMcf: 8.9,
    utilityStateCode: 'TX',
    renterDensityPercent: 64,
    medianHouseholdIncome: 72_500,
    valuationLow: 410_000,
    valuationMid: 475_000,
    valuationHigh: 530_000,
  });

  assert.equal(patched[0].electricRateCentsKwh, 11.4);
  assert.equal(patched[0].gasRateDollarsMcf, 8.9);
  assert.equal(patched[0].renterDensityPercent, 64);
  assert.equal(patched[0].medianHouseholdIncome, 72_500);
  assert.equal(patched[0].valuationMid, 475_000);
});

test('computeComparisonWinners highlights best max/min metrics and suppresses highlight on full ties', () => {
  let stores: ComparedStoreRecord[] = [];
  stores = upsertComparedStore(
    stores,
    makeStoreInput({
      address: '100 Alpha Ave, Dallas, TX',
      isPrimarySubject: true,
      cleanbiScore: 88,
      renterDensityPercent: 61,
      medianHouseholdIncome: 68_000,
      competitorsWithin1_5Miles: 1,
      googleRating: 4.2,
      electricRateCentsKwh: 11.2,
      gasRateDollarsMcf: 9.5,
      monthlyUtilityBenchmark: 3_800,
      valuationMid: 480_000,
    })
  );
  stores = upsertComparedStore(
    stores,
    makeStoreInput({
      address: '200 Beta Blvd, Dallas, TX',
      isPrimarySubject: false,
      cleanbiScore: 74,
      renterDensityPercent: 61, // Tied with store 0
      medianHouseholdIncome: 59_000,
      competitorsWithin1_5Miles: 4,
      googleRating: 4.7,
      electricRateCentsKwh: 14.1,
      gasRateDollarsMcf: 8.4,
      monthlyUtilityBenchmark: 4_350,
      valuationMid: 340_000,
    })
  );

  const winners = computeComparisonWinners(stores);
  const [alpha, beta] = stores;

  assert.deepEqual(winners.cleanbiScore.winnerIds, [alpha.id]);
  assert.deepEqual(winners.competitorsWithin1_5Miles.winnerIds, [alpha.id]);
  assert.deepEqual(winners.googleRating.winnerIds, [beta.id]);
  assert.deepEqual(winners.electricRateCentsKwh.winnerIds, [alpha.id]);
  assert.deepEqual(winners.gasRateDollarsMcf.winnerIds, [beta.id]);
  assert.deepEqual(winners.monthlyUtilityBenchmark.winnerIds, [alpha.id]);
  assert.deepEqual(winners.valuationMid.winnerIds, [alpha.id]);
  // Full tie across all compared stores -> no winner badge
  assert.deepEqual(winners.renterDensityPercent.winnerIds, []);
});

test('estimateMonthlyUtilityBenchmark respects explicit utilities and returns finite positive default', () => {
  assert.equal(
    estimateMonthlyUtilityBenchmark({ cleanbiScore: 80, explicitMonthlyUtilities: 4412.6 }),
    4413
  );
  const modeled = estimateMonthlyUtilityBenchmark({
    cleanbiScore: 82,
    electricRateCentsKwh: 13.5,
    gasRateDollarsMcf: 10.8,
  });
  assert.ok(Number.isFinite(modeled) && modeled > 2000 && modeled < 15000);
});
