import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VERIFIED_BASELINE_CLOSED_COMPS,
  matchComparableClosedDeals,
  type ClosedDealComp,
} from './closedComps.ts';

test('VERIFIED_BASELINE_CLOSED_COMPS spans all 5 U.S. market archetypes with realistic closed multiples', () => {
  assert.ok(VERIFIED_BASELINE_CLOSED_COMPS.length >= 18);
  const archetypes = new Set(VERIFIED_BASELINE_CLOSED_COMPS.map((c) => c.marketArchetype));
  assert.equal(archetypes.size, 5);
  for (const comp of VERIFIED_BASELINE_CLOSED_COMPS) {
    assert.equal(comp.isPublic, true);
    assert.ok(comp.multiplePaid >= 3.0 && comp.multiplePaid <= 5.5);
    assert.ok(comp.annualGross > comp.annualSde);
    assert.ok(comp.salePrice > comp.annualSde);
  }
});

test('matchComparableClosedDeals prioritizes same-state and same-structure deals and triangulates median multiple', () => {
  const kyResult = matchComparableClosedDeals({
    stateCode: 'KY',
    marketArchetype: 'rural_regional',
    dealStructure: 'business_only',
    annualGross: 320_000,
    annualSde: 130_000,
    impliedMultiple: 3.92,
    leaseYearsRemaining: 12,
  });

  assert.equal(kyResult.matches.length, 3);
  assert.equal(kyResult.matches[0].stateCode, 'KY');
  assert.equal(kyResult.matches[1].stateCode, 'KY');
  assert.ok(kyResult.medianCompMultiple !== null && kyResult.medianCompMultiple >= 3.6 && kyResult.medianCompMultiple <= 4.1);
  assert.equal(kyResult.alignmentLabel, 'Aligned with Closed Comps');
});

test('matchComparableClosedDeals merges and deduplicates live Firestore closed comps with baseline pool', () => {
  const liveComp: ClosedDealComp = {
    id: 'comp_ky_bowling_green_live',
    isPublic: true,
    regionLabel: 'Bowling Green, KY',
    metroName: 'Bowling Green',
    stateCode: 'KY',
    marketArchetype: 'rural_regional',
    dealStructure: 'business_only',
    annualGross: 330_000,
    annualSde: 132_000,
    salePrice: 540_000,
    multiplePaid: 4.09,
    leaseYearsAtSale: 12,
    machineCount: 44,
    equipmentAgeYears: 5,
    closedQuarter: '2026 Q1',
    verificationType: 'utility_card_verified',
    notes: 'Live Firestore verified closed deal.',
    source: 'gse_verified',
  };

  const res = matchComparableClosedDeals({
    stateCode: 'KY',
    marketArchetype: 'rural_regional',
    dealStructure: 'business_only',
    annualGross: 330_000,
    annualSde: 132_000,
    impliedMultiple: 4.05,
    leaseYearsRemaining: 12,
    liveFirestoreComps: [liveComp],
  });

  assert.equal(res.liveFirestoreCount, 1);
  assert.equal(res.totalPoolCount, VERIFIED_BASELINE_CLOSED_COMPS.length + 1);
  assert.equal(res.matches[0].id, 'comp_ky_bowling_green_live');
});

test('representative benchmark comps never claim a closing date, verification method or closed price', async () => {
  const { getClosedCompDisplayMeta, VERIFIED_BASELINE_CLOSED_COMPS } = await import('./closedComps.ts');
  for (const comp of VERIFIED_BASELINE_CLOSED_COMPS) {
    assert.equal(comp.source, 'market_benchmark', `${comp.id} must be labeled a benchmark`);
    const meta = getClosedCompDisplayMeta(comp);
    assert.equal(meta.isModeled, true);
    assert.equal(meta.priceLabel, 'Est. price');
    assert.equal(meta.showNotes, false);
    assert.doesNotMatch(meta.subtitle, /verified|tax|utility|Q[1-4]|20\d\d/i);
  }
});

test('real logged closings keep their quarter, verification method and notes', async () => {
  const { getClosedCompDisplayMeta } = await import('./closedComps.ts');
  const meta = getClosedCompDisplayMeta({
    source: 'gse_verified',
    closedQuarter: '2026 Q2',
    verificationType: 'tax_return_verified',
  });
  assert.equal(meta.isModeled, false);
  assert.equal(meta.badgeLabel, 'Live');
  assert.equal(meta.subtitle, '2026 Q2 · Tax return verified');
  assert.equal(meta.priceLabel, 'Closed');
  assert.equal(meta.showNotes, true);
});
