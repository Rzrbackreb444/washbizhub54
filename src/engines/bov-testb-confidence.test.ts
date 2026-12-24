/**
 * Test B confidence determinism + attribution (live-audit defect, Dec 23 2026).
 *
 * The live audit caught Test B (1306 Ocean Ave SF, SDE $50k) reading 50%
 * confidence against a recorded canonical anchor of 60%, and hypothesized
 * that live-source completeness (7 of 13) was folding into the score
 * mid-stream. These tests pin what the canonical engine ACTUALLY does:
 *
 *  - scorePct NEVER depends on enrichment source counts: the same input at
 *    0/13, 7/13, 13/13, and with no enrichment at all yields the identical
 *    score. (Source completeness moves the ± range spread by +2% when fewer
 *    than 65% of sources are live — by design, and the range-drivers note
 *    says so in plain English. It never moves the score.)
 *  - Test B's 50% is the engine's deterministic output for the UNPROVEN
 *    fixture: core 50 + lease paper 4 + machine audit 6 − 10 for the
 *    margin_unrealistic_for_market cut (SDE margin 43.5% with only 31.5% of
 *    gross left for all other costs vs a 34% high-tariff market floor, and
 *    no P&L / tax / cost proof on file). The cut is ledgered: a
 *    margin_proof_restore item (+10%) explains it in plain English.
 *  - With verified P&L/tax proof the margin check cannot fire and the same
 *    store scores a deterministic 70% — proof, not source counts, is what
 *    moves Test B's confidence.
 *  - Test A stays at its locked 56% in every source state.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBlankBovInputForAddress,
  evaluateBovValuation,
} from './bov-valuation-engine';

  const sfLiveEnrichment = {
    checkedAt: '2026-12-23T12:00:00.000Z',
    cached: false,
    inputAddress: '1306 Ocean Ave, San Francisco, CA',
    formattedAddress: '1306 Ocean Ave, San Francisco, CA 94112',
    city: 'San Francisco',
    state: 'CA',
    zipCode: '94112',
    coordinates: { lat: 37.7239, lng: -122.4561 },
    liveProvidersCount: 7,
    totalProvidersChecked: 13,
    summaryBadgeText: '28% Renters · HUD 2BR $3,697 · 11 Rivals (1.5mi)',
    geminiLive: false,
    aiPreListingMoves: [],
    signals: {
      catchment: {
        indexScore: 67,
        renterPct: 28,
        walkScore: 91,
        walkDescription: "Walker's Paradise",
        transitScore: 76,
        drive5MinPopulation: 54_604,
        medianHouseholdIncome: 151_839,
        hudOneBrFmr: 2_980,
        hudTwoBrFmr: 3_697,
        hudAreaName: 'San Francisco, CA HUD Metro FMR Area',
        hudLive: true,
        vendPriceCeilingIndex: 'Premium' as const,
        wdfDemandTier: 'High' as const,
        liveSources: ['U.S. Census ACS', 'HUD SAFMR', 'Walk Score'],
      },
      rivalPressure: {
        indexScore: 28,
        competitorsWithin1Mile: 6,
        competitorsWithin1_5Miles: 11,
        competitorsWithin3Miles: 24,
        competitorsWithin5Miles: 40,
        totalNearbyCompetitors: 40,
        avgRivalRating: 4.16,
        nearestTopRivalName: 'Ocean Wash',
        nearestTopRivalRating: 4.2,
        nearestTopRivalDriveMinutes: 6,
        nearestTopRivalDistanceMiles: 0.7,
        pressureLabel: 'Heavy Pressure' as const,
        distanceMatrixLive: true,
        aerialVideoUrl: null,
        satelliteImageDataUrl: null,
        streetViewImageDataUrl: null,
        googleMapsSatelliteUrl: null,
        googleMapsStreetUrl: null,
        aerialLive: false,
        streetViewLive: false,
      },
      utilitySolar: {
        indexScore: 42,
        electricCentsPerKwh: 32.1,
        gasDollarsPerMcf: 22.4,
        utilityProviderName: 'PG&E',
        tariffTier: 'High Tariff' as const,
        solarPotentialKw: null,
        solarYearlyKwh: null,
        solarOffsetAnnualUsd: null,
        solarTier: 'Standard Roof' as const,
        recommendedUtilityPctLow: 15,
        recommendedUtilityPctHigh: 31,
        nrelLive: true,
        eiaLive: true,
        solarLive: false,
      },
      buildingLease: {
        indexScore: 60,
        buildingSqFt: 2_100,
        yearBuilt: 1954,
        assessedTotalValue: null,
        marketTotalValue: null,
        benchmarkRentPerSqFtAnnual: 49,
        perplexityRentRange: null,
        perplexitySummary: null,
        localDemandSignals: [],
        solarFootprintLive: false,
        perplexityLive: false,
      },
    },
    telemetryRows: [],
  };

  const baseV5Sf = {
    ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
    annualGrossRevenue: 115_000,
    sellerReportedSde: 24_000,
    sdeRentBasis: 'after_rent' as const,
    annualRent: 28_800, // $2,400/mo -> 25.04%
    leaseTermBand: '10_15' as const,
    leaseTermConfirmed: true,
    totalMachines: 36,
    financialsConfirmed: true,
    dealStructure: 'business_only' as const,
    optionalAuditInputs: {
      leaseOptionsSummary: '2x5-year options',
      newMachinesCount: 25,
      newMachinesAgeYears: 1.5,
      olderDryersCount: 6,
      olderWashersCount: 5,
      olderMachinesAgeYears: 12,
      recentRemodelCostUsd: 80_000,
      recentRemodelYear: 2025,
    },
  };

const testBInput = { ...baseV5Sf, sellerReportedSde: 50_000 };

test('Test B confidence is deterministic and source-count invariant', () => {
  const at7of13 = evaluateBovValuation(testBInput, sfLiveEnrichment);
  const at0of13 = evaluateBovValuation(testBInput, { ...sfLiveEnrichment, liveProvidersCount: 0 });
  const at13of13 = evaluateBovValuation(testBInput, { ...sfLiveEnrichment, liveProvidersCount: 13 });
  const noEnrichment = evaluateBovValuation(testBInput, null);

  // Locked value anchors at the settled (enriched) state.
  assert.equal(at7of13.asIsTarget, 220_000);
  assert.equal(at7of13.impliedMultiple, 4.4);

  // The score is IDENTICAL in every source state — live-source completeness
  // never folds into confidence. (Pre-settle, the VALUE moves: $217,000 with
  // no enrichment vs $220,000 settled — that is why the UI settle gate
  // exists. The score does not move.)
  assert.equal(at7of13.explainableConfidence.scorePct, 50);
  assert.equal(at0of13.explainableConfidence.scorePct, 50);
  assert.equal(at13of13.explainableConfidence.scorePct, 50);
  assert.equal(noEnrichment.explainableConfidence.scorePct, 50);
  assert.equal(noEnrichment.asIsTarget, 217_000);
  assert.equal(noEnrichment.impliedMultiple, 4.35);
});

test('Test B 50% is the explained margin cut, fully ledgered', () => {
  const res = evaluateBovValuation(testBInput, sfLiveEnrichment);
  assert.ok(
    res.inputSanityChecks.some((c) => c.id === 'margin_unrealistic_for_market'),
    'margin sanity check must fire for the unproven 43.5% margin fixture'
  );
  const restore = res.explainableConfidence.whatWouldMakeThisStronger.find(
    (w) => w.id === 'margin_proof_restore'
  );
  assert.ok(restore, 'margin cut must be ledgered as a restorable strengthen item');
  assert.equal(restore.impactPct, 10);
  assert.match(res.explainableConfidence.plainEnglishSummary, /cut by 10%/);
  // Ledger coherence: score + every remaining impact (incl. the +10 restore)
  // sums to the raw 100-point scale.
  const remaining = res.explainableConfidence.whatWouldMakeThisStronger.reduce(
    (sum, item) => sum + item.impactPct,
    0
  );
  assert.equal(res.explainableConfidence.scorePct + remaining, 100);
});

test('Test B with verified P&L/tax proof: margin check cannot fire, confidence is a deterministic 70%', () => {
  const proven = evaluateBovValuation(
    {
      ...testBInput,
      uploadedDocsVerified: true,
      taxReturnGrossAnnual: 115_000,
      optionalAuditInputs: { ...testBInput.optionalAuditInputs, pnlProvided: true },
    },
    sfLiveEnrichment
  );
  assert.ok(
    !proven.inputSanityChecks.some((c) => c.id === 'margin_unrealistic_for_market'),
    'verified P&L/tax proof must suppress the margin sanity check'
  );
  assert.equal(proven.explainableConfidence.scorePct, 70);
});

test('Test B margin cut fires for a naturally typed address without a state token (production path)', () => {
  // Regression (Dec 24, 2026 live defect): the production calculator builds
  // its input from the user's RAW typed address. Typed as
  // "1306 Ocean Ave, San Francisco" (no ", CA", no ZIP), the sanity check's
  // string-only tariff derivation fell back to Moderate (floor 29%), the
  // margin check silently never fired, and live Test B settled at 60% while
  // the enrichment-driven range penalty (High Tariff, floor 34%) still fired.
  // The sanity check must use the same enrichment-resolved tier as the rest
  // of the engine, so the settled live result matches the canonical fixture.
  const typedInput = {
    ...testBInput,
    locationQuery: '1306 Ocean Ave, San Francisco',
  };
  const res = evaluateBovValuation(typedInput, sfLiveEnrichment);
  assert.equal(res.asIsTarget, 220_000);
  assert.equal(res.impliedMultiple, 4.4);
  assert.ok(
    res.inputSanityChecks.some((c) => c.id === 'margin_unrealistic_for_market'),
    'margin sanity check must fire from the enrichment tariff tier even when the typed address has no state token'
  );
  assert.equal(res.explainableConfidence.scorePct, 50);
  assert.match(res.explainableConfidence.plainEnglishSummary, /cut by 10%/);

  const resA = evaluateBovValuation(
    { ...baseV5Sf, locationQuery: '1306 Ocean Ave, San Francisco' },
    sfLiveEnrichment
  );
  assert.equal(resA.asIsTarget, 103_000);
  assert.equal(resA.impliedMultiple, 4.3);
  assert.equal(resA.explainableConfidence.scorePct, 56);
});

test('Test A stays at its locked 56% in every source state', () => {
  for (const enrichment of [
    sfLiveEnrichment,
    { ...sfLiveEnrichment, liveProvidersCount: 0 },
    { ...sfLiveEnrichment, liveProvidersCount: 13 },
    null,
  ]) {
    const res = evaluateBovValuation(baseV5Sf, enrichment);
    assert.equal(res.explainableConfidence.scorePct, 56);
  }
  const settled = evaluateBovValuation(baseV5Sf, sfLiveEnrichment);
  assert.equal(settled.asIsTarget, 103_000);
  assert.equal(settled.impliedMultiple, 4.3);
});
