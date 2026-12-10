import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEAL_SCOUT_PREFS,
  detectListingSignals,
  encodeDealScoutNotesTag,
  evaluateDealScoutOpportunities,
  getAlertQualifiedOpportunities,
  parseDealScoutNotesTag,
} from './deal-scout.ts';
import type { BuyerSmartMandate, MarketplaceListing } from './marketplace-matching.ts';

const NOW_MS = Date.parse('2026-12-02T12:00:00Z');

function makeListing(overrides: Partial<MarketplaceListing>): MarketplaceListing {
  return {
    id: 'lst-base',
    codeName: 'Test Store',
    headline: 'Test Laundromat Headline',
    city: 'Dallas',
    state: 'TX',
    metroArea: 'Dallas, TX',
    corridorType: 'suburban_anchor',
    archetype: 'modernized_high_spin',
    status: 'published',
    featured: false,
    ndaRequired: true,
    askingPrice: 540_000,
    annualGross: 420_000,
    annualSde: 160_000, // 3.38x multiple -> below 3.75x threshold
    monthlyRent: 4_800,
    leaseYearsRemaining: 12,
    realEstateIncluded: false,
    estimatedRealEstateValue: 0,
    sbaEligible: true,
    sellerFinancingAvailable: false,
    washerCount: 30,
    dryerCount: 28,
    sqFt: 3_200,
    avgEquipmentAgeYears: 4,
    equipmentBrands: ['Dexter Laundry'],
    paymentSystem: 'Card + App',
    wdfMonthlyRevenue: 3_500,
    attendedMode: 'Semi-Attended',
    hoursWeeklyOwner: 10,
    highlights: ['Clean lease'],
    summary: 'Verified store',
    images: [],
    videoUrl: null,
    videoDurationLabel: 'Photo Gallery',
    walkthroughChapters: [],
    publicAddress: null,
    confidentialVault: {
      exactStreetAddress: '123 Main St',
      plazaOrParcelName: 'Plaza',
      verifiedPnlSummary: 'Verified',
      monthlyUtilitiesBreakdown: 'Utilities',
      waterAuditNotes: 'Water',
      leaseAbstract: 'Lease',
      equipmentSerialSummary: 'Serials',
      brokerContactName: 'Desk',
      brokerDirectEmail: 'nick@washbizhub.com',
      brokerDirectPhone: '',
    },
    listedAtIso: '2026-11-28T12:00:00Z',
    source: 'firestore_live',
    ...overrides,
  };
}

test('detectListingSignals flags below-market multiple & benchmark discount only when financials disclosed', () => {
  const disclosedListing = makeListing({
    askingPrice: 540_000,
    annualGross: 420_000,
    annualSde: 160_000,
  });

  const detected = detectListingSignals(disclosedListing, NOW_MS);
  assert.equal(detected.disclosedFinancials, true);
  assert.ok(detected.impliedMultiple !== null && detected.impliedMultiple < 3.4);
  assert.equal(detected.benchmarkMultiple, 4.25);
  assert.equal(detected.benchmarkValueEstimate, 680_000);
  assert.equal(detected.discountToBenchmarkPct, 21);
  assert.equal(detected.signals[0].type, 'below_market_multiple');
  assert.ok(detected.signals.some((s) => s.type === 'sba_bankable'));
  assert.ok(detected.signals.some((s) => s.type === 'fresh_listing'));
});

test('detectListingSignals never fabricates multiples or benchmark estimates for undisclosed seller-direct stores', () => {
  const undisclosedStore = makeListing({
    id: 'wbh-houston-77035-tran',
    city: 'Houston',
    state: 'TX',
    archetype: 'value_add_retool',
    askingPrice: 80_000,
    annualGross: 0,
    annualSde: 0,
    monthlyRent: 0,
    leaseYearsRemaining: 0,
    sbaEligible: false,
    paymentSystem: 'Coin-Op',
    wdfMonthlyRevenue: 0,
    washerCount: 22,
    dryerCount: 14,
  });

  const detected = detectListingSignals(undisclosedStore, NOW_MS);
  assert.equal(detected.disclosedFinancials, false);
  assert.equal(detected.impliedMultiple, null);
  assert.equal(detected.benchmarkMultiple, null);
  assert.equal(detected.benchmarkValueEstimate, null);
  assert.equal(detected.discountToBenchmarkPct, null);
  assert.equal(detected.signals[0].type, 'value_add_retool');
  assert.ok(!detected.signals.some((s) => s.type === 'below_market_multiple'));
});

test('evaluateDealScoutOpportunities ranks matching stores ahead of non-matching markets and skips drafts', () => {
  const mandate: BuyerSmartMandate = {
    archetypes: ['real_estate_included', 'modernized_high_spin'],
    minPrice: 300_000,
    maxPrice: 1_500_000,
    minMachines: 40,
    minAnnualSde: 140_000,
    realEstatePref: 'preferred',
    targetStates: ['TX', 'FL'],
    targetMetros: 'Dallas, Tampa',
    corridorType: 'any',
    primaryGoal: 'semi_absentee_cashflow',
    financingTypes: ['sba_7a'],
    liquidCapital: 250_000,
    timeline: '1_3_months',
    preApproved: true,
    customNotes: '',
  };

  const strongTx = makeListing({
    id: 'tx-match',
    city: 'Dallas',
    state: 'TX',
    realEstateIncluded: true,
    askingPrice: 950_000,
    annualGross: 480_000,
    annualSde: 210_000,
    monthlyRent: 0,
  });

  const weakNy = makeListing({
    id: 'ny-mismatch',
    city: 'Buffalo',
    state: 'NY',
    askingPrice: 2_800_000,
    annualGross: 500_000,
    annualSde: 90_000,
    washerCount: 10,
    dryerCount: 10,
    sbaEligible: false,
    listedAtIso: '2025-01-01T00:00:00Z',
  });

  const draftTx = makeListing({
    id: 'tx-draft',
    status: 'draft',
  });

  const opportunities = evaluateDealScoutOpportunities(
    [weakNy, draftTx, strongTx],
    mandate,
    DEFAULT_DEAL_SCOUT_PREFS,
    NOW_MS
  );

  assert.equal(opportunities.length, 2);
  assert.equal(opportunities[0].listing.id, 'tx-match');
  assert.ok(opportunities[0].match.score > opportunities[1].match.score);
  assert.ok(opportunities[0].signals.some((s) => s.type === 'real_estate_upside'));

  const qualified = getAlertQualifiedOpportunities(opportunities, {
    triggers: ['real_estate_upside', 'below_market_multiple'],
    minMatchScore: 65,
  });
  assert.equal(qualified.length, 1);
  assert.equal(qualified[0].listing.id, 'tx-match');
});

test('encodeDealScoutNotesTag and parseDealScoutNotesTag round-trip cleanly without duplicating tags', () => {
  const encoded = encodeDealScoutNotesTag('Prefer Dexter fleet with parking.', {
    frequency: 'daily',
    minMatchScore: 70,
    triggers: ['below_market_multiple', 'real_estate_upside'],
  });
  assert.ok(encoded.startsWith('[DealScout freq=daily minMatch=70 triggers=below_market_multiple,real_estate_upside]'));

  const reEncoded = encodeDealScoutNotesTag(encoded, {
    frequency: 'weekly',
    minMatchScore: 60,
    triggers: ['sba_bankable'],
  });
  assert.equal((reEncoded.match(/\[DealScout/g) || []).length, 1);

  const parsed = parseDealScoutNotesTag(reEncoded);
  assert.equal(parsed.frequency, 'weekly');
  assert.equal(parsed.minMatchScore, 60);
  assert.deepEqual(parsed.triggers, ['sba_bankable']);
  assert.equal(parsed.cleanNotes, 'Prefer Dexter fleet with parking.');
});
