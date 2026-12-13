import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateBuyerDemandForMarket,
  buyerIntakeRequestSchema,
  formatBuyerIntakeCopySummary,
  haversineDistanceMiles,
  mapPurchaseBudgetToBounds,
  matchBuyerSignalToMarket,
  type BuyerDemandSignal,
} from './buyerMandate.ts';

test('buyerIntakeRequestSchema validates complete 12-field intake payload', () => {
  const parsed = buyerIntakeRequestSchema.safeParse({
    fullName: 'Jordan Ellis',
    phone: '(479) 555-0192',
    email: 'jordan.ellis@example.com',
    cityArea: 'Fayetteville, AR',
    travelRadius: 'Within 30 miles',
    storeType: 'Either — show me both',
    experience: 'First laundromat',
    purchaseBudget: '$300k–$500k',
    cashAvailable: '$100k–$200k',
    financingPlan: 'SBA loan',
    timeline: 'Within 1–3 months',
    bestContact: 'Phone call',
    mustHavesNotes: 'Prefer card/hybrid payment system with at least 10 years on lease.',
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.fullName, 'Jordan Ellis');
    assert.equal(parsed.data.purchaseBudget, '$300k–$500k');
    assert.deepEqual(mapPurchaseBudgetToBounds(parsed.data.purchaseBudget), {
      minPrice: 300_000,
      maxPrice: 500_000,
    });
  }
});

test('buyerIntakeRequestSchema rejects missing name or invalid email', () => {
  const bad = buyerIntakeRequestSchema.safeParse({
    fullName: 'J',
    email: 'not-an-email',
  });
  assert.equal(bad.success, false);
});

test('matchBuyerSignalToMarket matches exact Haversine radius, statewide, and relocating buyers accurately', () => {
  const localSignal: BuyerDemandSignal = {
    id: 'mandate_local',
    stateCode: 'TX',
    cityArea: 'Austin, TX',
    lat: 30.2672,
    lng: -97.7431,
    travelRadius: 'Within 30 miles',
    travelRadiusMiles: 30,
    minPrice: 300_000,
    maxPrice: 500_000,
    purchaseBudgetTier: '$300k–$500k',
    cashDownTier: '$100k–$200k',
    storeType: 'Either — show me both',
    financingPlan: 'SBA loan',
    timeline: 'Ready now',
    experience: 'First laundromat',
    createdAtIso: new Date().toISOString(),
  };

  // Round Rock, TX is ~16 miles from Austin, TX
  const nearMatch = matchBuyerSignalToMarket(localSignal, {
    city: 'Round Rock',
    state: 'TX',
    lat: 30.5083,
    lng: -97.6789,
    askingPrice: 425_000,
  });
  assert.equal(nearMatch.matched, true);
  assert.equal(nearMatch.locationFit, 'exact_radius');
  assert.equal(nearMatch.budgetFit, 'exact');
  assert.ok((nearMatch.distanceMiles ?? 999) < 25);

  // Dallas, TX is ~195 miles away -> outside 30-mile radius
  const farMiss = matchBuyerSignalToMarket(localSignal, {
    city: 'Dallas',
    state: 'TX',
    lat: 32.7767,
    lng: -96.797,
    askingPrice: 425_000,
  });
  assert.equal(farMiss.matched, false);

  // Out-of-budget asking price ($1.4M vs $300k-$500k) -> excluded
  const budgetMiss = matchBuyerSignalToMarket(localSignal, {
    city: 'Austin',
    state: 'TX',
    lat: 30.27,
    lng: -97.74,
    askingPrice: 1_400_000,
  });
  assert.equal(budgetMiss.matched, false);
  assert.equal(budgetMiss.budgetFit, 'outside');
});

test('aggregateBuyerDemandForMarket computes counts for live radius, statewide, and relocating mandates', () => {
  const signals: BuyerDemandSignal[] = [
    {
      id: 'b1',
      stateCode: 'AR',
      cityArea: 'Bentonville, AR',
      lat: 36.3729,
      lng: -94.2088,
      travelRadius: 'Within 50 miles',
      travelRadiusMiles: 50,
      minPrice: 300_000,
      maxPrice: 500_000,
      purchaseBudgetTier: '$300k–$500k',
      cashDownTier: '$100k–$200k',
      storeType: 'Attended',
      financingPlan: 'Already pre-approved',
      timeline: 'Ready now',
      experience: 'I own one laundromat now',
      createdAtIso: new Date().toISOString(),
    },
    {
      id: 'b2',
      stateCode: 'CA',
      cityArea: 'San Diego, CA',
      lat: 32.7157,
      lng: -117.1611,
      travelRadius: 'Open to relocating',
      travelRadiusMiles: 3000,
      minPrice: 300_000,
      maxPrice: 500_000,
      purchaseBudgetTier: '$300k–$500k',
      cashDownTier: 'Paying cash in full',
      storeType: 'Either — show me both',
      financingPlan: 'Cash purchase',
      timeline: 'Within 1–3 months',
      experience: 'Investor — looking for a store to add to a portfolio',
      createdAtIso: new Date().toISOString(),
    },
  ];

  // Fayetteville, AR (~24 miles from Bentonville)
  const agg = aggregateBuyerDemandForMarket(signals, {
    location: 'Fayetteville, AR',
    lat: 36.0626,
    lng: -94.1574,
    askingPrice: 440_000,
  });

  assert.equal(agg.stateCode, 'AR');
  assert.equal(agg.liveMandateCount, 2);
  assert.equal(agg.exactRadiusCount, 1);
  assert.equal(agg.relocatingCount, 1);
  assert.equal(agg.sbaOrPreApprovedCount, 1);
  assert.equal(agg.cashBuyerCount, 1);
  assert.equal(agg.readyNowOr90dCount, 2);
  assert.ok(haversineDistanceMiles(36.3729, -94.2088, 36.0626, -94.1574) < 30);
});

test('formatBuyerIntakeCopySummary renders all sections cleanly for clipboard copy', () => {
  const summary = formatBuyerIntakeCopySummary({
    fullName: 'Alex Rivera',
    phone: '(512) 555-0144',
    email: 'alex@example.com',
    cityArea: 'Austin, TX',
    travelRadius: 'Within 30 miles',
    storeType: 'Unattended',
    experience: 'First laundromat',
    purchaseBudget: '$500k–$750k',
    cashAvailable: '$100k–$200k',
    financingPlan: 'SBA loan',
    timeline: 'Ready now',
    bestContact: 'Text',
    mustHavesNotes: 'High renter density near university corridor',
  });
  assert.match(summary, /Alex Rivera/);
  assert.match(summary, /n\.kremers@grandstageexits\.com/);
  assert.match(summary, /Within 30 miles/);
  assert.match(summary, /\$500k–\$750k/);
});
