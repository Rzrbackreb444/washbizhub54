import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildFeelingOutTemplates,
  buildScoutGseIntakeUrl,
  buildScoutLeadsCsv,
  computeReviewHistoryAndInactivity,
  detectAgingReviewSignals,
  detectBuildingFormatAndSqFt,
  scoreScoutTarget,
  scoutLeadCreateSchema,
  scoutLeadUpdateSchema,
  scoutOutreachSendSchema,
  scoutTargetsRequestSchema,
  type ScoutLeadRecord,
} from './dealScout.ts';

test('scoutTargetsRequestSchema validates radius, archetype, competition, and review-history filters', () => {
  const parsed = scoutTargetsRequestSchema.parse({
    query: 'Fayetteville, AR',
    radiusMiles: 30,
    filters: {
      archetype: 'Burned-Out Value-Add',
      competitionMode: 'low_monopoly',
      longReviewHistoryOnly: true,
    },
  });
  assert.equal(parsed.query, 'Fayetteville, AR');
  assert.equal(parsed.radiusMiles, 30);
  assert.equal(parsed.filters.archetype, 'Burned-Out Value-Add');
  assert.equal(parsed.filters.competitionMode, 'low_monopoly');
  assert.equal(parsed.filters.longReviewHistoryOnly, true);

  // Extended sweep radii (75 / 100 miles) are supported
  for (const radiusMiles of [75, 100] as const) {
    const wide = scoutTargetsRequestSchema.safeParse({ query: 'Lexington, KY', radiusMiles });
    assert.equal(wide.success, true, `radius ${radiusMiles} should parse`);
  }

  const badRadius = scoutTargetsRequestSchema.safeParse({
    query: 'Dallas, TX',
    radiusMiles: 25,
  });
  assert.equal(badRadius.success, false);
});

test('detectAgingReviewSignals extracts dryer, out-of-order, and coin-only cues', () => {
  const signals = detectAgingReviewSignals([
    'Half the dryers are cold and three washers are out of order.',
    'Quarters only and the change machine broke again.',
  ]);
  assert.ok(signals.includes('Broken washers/dryers'));
  assert.ok(signals.includes('Dryer heat failures'));
  assert.ok(signals.includes('Coin-jam / legacy payment'));
});

test('detectBuildingFormatAndSqFt & computeReviewHistoryAndInactivity derive footprint and review history from Google APIs', () => {
  const standalone = detectBuildingFormatAndSqFt({
    address: '4200 S School Ave, Fayetteville, AR 72701',
    roofAreaSqFt: 3600,
    hasSubpremise: false,
    placeTypes: ['laundry', 'point_of_interest'],
  });
  assert.equal(standalone.buildingFormat, 'standalone');
  assert.ok((standalone.estimatedSqFt ?? 0) >= 2800 && (standalone.estimatedSqFt ?? 0) <= 3400);

  const stripCenter = detectBuildingFormatAndSqFt({
    address: '1240 N College Ave Ste B, Fayetteville, AR 72703',
    roofAreaSqFt: 18500,
    hasSubpremise: true,
    placeTypes: ['laundry', 'shopping_mall'],
  });
  assert.equal(stripCenter.buildingFormat, 'strip_center');
  assert.ok((stripCenter.estimatedSqFt ?? 0) <= 4500);

  const age = computeReviewHistoryAndInactivity([
    '2014-04-12T10:00:00Z',
    '2024-02-01T10:00:00Z',
  ]);
  assert.ok((age.reviewHistoryYears ?? 0) >= 12);
  assert.equal(age.oldestReviewDateIso, '2014-04-12T10:00:00Z');
  assert.ok((age.reviewInactivityMonths ?? 0) >= 24);
  assert.equal(age.reviewInactivityDetected, true);
});

test('scoreScoutTarget classifies all 3 Seller Archetypes accurately across 6 dimensions', () => {
  // 1. Burned-Out Value-Add (A+ renter dirt + broken machine reviews)
  const burnedOut = scoreScoutTarget({
    storeName: 'Ozark Coin Laundry',
    city: 'Fayetteville',
    stateCode: 'AR',
    rating: 3.3,
    reviewCount: 48,
    reviewSnippets: ['Several broken dryers and quarters only. Dirty floor.'],
    hasWebsite: false,
    hasPhone: true,
    nearbyRivalCount: 2,
    rivalsWithin15MiCount: 1,
    renterPct: 68,
    medianIncomeUsd: 54_000,
    hudTwoBrFmrUsd: 1_240,
    walkScore: 76,
    electricCentsKwh: 11.4,
    tariffTier: 'Low Tariff',
    stateAvgSalePriceUsd: 350_000,
    stateBaselineMultiple: 3.5,
    matchedBuyerCount: 3,
    readyNowBuyerCount: 1,
    matchedBudgetSummary: '$300k–$750k',
    closestBuyerMiles: 8,
    searchRadiusMiles: 30,
  });

  assert.equal(burnedOut.sellerArchetype, 'Burned-Out Value-Add');
  assert.equal(burnedOut.isBuyerOverlapMatch, true);
  assert.ok(burnedOut.exitScore >= 72, `Expected high exit score, got ${burnedOut.exitScore}`);
  assert.equal(burnedOut.dimensions.reviewFatigue.weightPct, 22);
  assert.equal(burnedOut.dimensions.buyerDemandOverlap.weightPct, 18);
  assert.ok(burnedOut.evidenceChips.some((c) => /A\+ Dirt/.test(c)));

  // 2. Squeezed Coin Operator (newer high-rated rival <= 1.5mi + high utility costs)
  const squeezed = scoreScoutTarget({
    storeName: 'Sunset Quarters Wash',
    city: 'Los Angeles',
    stateCode: 'CA',
    rating: 3.6,
    reviewCount: 31,
    reviewSnippets: ['Quarters only, hard to find change.'],
    hasWebsite: false,
    hasPhone: true,
    nearbyRivalCount: 5,
    rivalsWithin15MiCount: 4,
    squeezedByRival: {
      name: 'SpinZone Express Mega Laundromat',
      distanceMiles: 0.7,
      rating: 4.7,
      reviewCount: 210,
    },
    renterPct: 58,
    medianIncomeUsd: 72_000,
    hudTwoBrFmrUsd: 2_350,
    electricCentsKwh: 24.5,
    gasDollarsMcf: 15.2,
    tariffTier: 'High Tariff',
    solarAnnualOffsetUsd: 16_500,
    stateAvgSalePriceUsd: 590_000,
    stateBaselineMultiple: 4.0,
    matchedBuyerCount: 2,
    readyNowBuyerCount: 1,
    matchedBudgetSummary: '$500k–$750k',
    closestBuyerMiles: 5,
    searchRadiusMiles: 15,
  });

  assert.equal(squeezed.sellerArchetype, 'Squeezed Coin Operator');
  assert.equal(squeezed.competitionProfile, 'squeezed');
  assert.ok(squeezed.evidenceChips.some((c) => /Rival 0\.7mi/.test(c)));
  assert.ok(squeezed.evidenceChips.some((c) => /Solar Upside/.test(c)));

  // 3. Established Store — Long Review History (long review history + standalone Google Solar footprint + strong rating + low competition)
  const legacy = scoreScoutTarget({
    storeName: 'Heritage Family Laundromat',
    city: 'Plano',
    stateCode: 'TX',
    rating: 4.5,
    reviewCount: 145,
    reviewSnippets: ['Spotless store, friendly owner for 20 years.'],
    reviewPublishDatesIso: ['2014-05-14T12:00:00Z', '2026-01-10T12:00:00Z'],
    hasWebsite: true,
    hasPhone: true,
    nearbyRivalCount: 1,
    rivalsWithin15MiCount: 1,
    renterPct: 56,
    medianIncomeUsd: 78_000,
    hudTwoBrFmrUsd: 1_650,
    electricCentsKwh: 12.1,
    tariffTier: 'Low Tariff',
    buildingFootprint: {
      estimatedSqFt: 3200,
      roofAreaSqFt: 3650,
      buildingFormat: 'standalone',
      buildingFormatReason: 'Standalone roof footprint via Google Solar',
      reviewHistoryYears: 12,
      oldestReviewDateIso: '2014-05-14T12:00:00.000Z',
      reviewInactivityMonths: 2,
      webFootprintStatus: 'active_web_presence',
      perplexitySummary: 'Established neighborhood laundromat operating over a decade.',
      localMarketMentions: [],
    },
    stateAvgSalePriceUsd: 495_000,
    stateBaselineMultiple: 3.9,
    matchedBuyerCount: 1,
    readyNowBuyerCount: 0,
    matchedBudgetSummary: '$500k–$750k',
    closestBuyerMiles: 12,
    searchRadiusMiles: 30,
  });

  assert.equal(legacy.sellerArchetype, 'Established Store — Long Review History');
  assert.equal(legacy.isLongReviewHistoryMatch, true);
  assert.equal(legacy.competitionProfile, 'monopoly');
  assert.equal(legacy.dimensions.reviewHistory.label, 'Review History & Footprint');
  assert.ok(legacy.evidenceChips.some((c) => /Review History/i.test(c)));
  assert.ok(legacy.triggerTags.includes('Long Review History'));
});

test('buildFeelingOutTemplates anchors all 3 Seller Archetypes around complimentary $2,500+ BOV & Retirement Exit Roadmap', () => {
  const archetypes = [
    'Burned-Out Value-Add',
    'Squeezed Coin Operator',
    'Established Store — Long Review History',
  ] as const;

  for (const sellerArchetype of archetypes) {
    const bundle = buildFeelingOutTemplates(
      {
        storeName: 'Razorback Washateria',
        address: '1240 N College Ave, Fayetteville, AR 72703',
        city: 'Fayetteville',
        state: 'AR',
        zipCode: '72703',
        sellerArchetype,
        evidenceChips: ['3 GSE Buyers <=30mi', 'A+ Dirt (68% Renter) · C- Store'],
        matchedBuyerCount: 3,
        matchedBudgetSummary: '$300k–$750k',
        renterPct: 68,
        hudTwoBrFmrUsd: 1_260,
        walkScore: 74,
        bovLowUsd: 295_000,
        bovHighUsd: 415_000,
        estMultiple: 3.75,
        triggerLabel: '3 Active GSE Buyers Within 30mi ($300k–$750k)',
        googleRating: 3.4,
        agingReviewSignals: ['Dryer heat failures'],
        buildingFootprint: {
          estimatedSqFt: 2900,
          roofAreaSqFt: 3300,
          buildingFormat: 'standalone',
          buildingFormatReason: 'Standalone roof via Google Solar',
          reviewHistoryYears: 11,
          oldestReviewDateIso: '2015-03-01T00:00:00.000Z',
          reviewInactivityMonths: 15,
          webFootprintStatus: 'missing_website',
          perplexitySummary: null,
          localMarketMentions: [],
        },
        utilitySolar: {
          electricCentsKwh: 11.2,
          gasDollarsMcf: 9.8,
          tariffTier: 'Low Tariff',
          utilityProviderName: 'SWEPCO',
          roofAreaSqFt: 3300,
          solarPotentialKw: 18.4,
          solarAnnualOffsetUsd: 7_200,
        },
      },
      30,
      'Sam'
    );

    assert.equal(bundle.sellerArchetype, sellerArchetype);
    // Complimentary $2,500+ Institutional BOV & Retirement Exit Roadmap offer across Email, SMS & Tear-Sheet
    assert.match(bundle.buyerDemandMatch.emailBody, /\$2,500\+/);
    assert.match(bundle.buyerDemandMatch.emailBody, /Institutional Broker Opinion of Value \(BOV\) & Retirement Exit Roadmap/);
    assert.match(bundle.buyerDemandMatch.emailBody, /\(833\) 473-9487 ext\. 1008/);
    assert.doesNotMatch(bundle.buyerDemandMatch.emailBody, /479-276-9325/);
    assert.match(bundle.buyerDemandMatch.emailBody, /https:\/\/washbizhub\.com\/laundromat-valuation-calculator/);
    assert.match(bundle.buyerDemandMatch.emailBody, /https:\/\/grandstageexitscrm\.com\/intake\.html\?b=Nick%20Kremers/);
    assert.match(bundle.buyerDemandMatch.emailBody, /STOP/i);

    assert.match(bundle.buyerDemandMatch.smsBody, /\$2,500\+/);
    assert.match(bundle.buyerDemandMatch.smsBody, /Retirement Exit Roadmap/);
    assert.match(bundle.buyerDemandMatch.smsBody, /\(833\) 473-9487 ext\. 1008/);
    assert.doesNotMatch(bundle.buyerDemandMatch.smsBody, /479-276-9325/);
    assert.match(bundle.buyerDemandMatch.smsBody, /https:\/\/washbizhub\.com\/laundromat-valuation-calculator/);
    assert.match(bundle.buyerDemandMatch.smsBody, /https:\/\/grandstageexitscrm\.com\/intake\.html\?b=Nick%20Kremers/);

    assert.match(bundle.marketMultipleBov.emailBody, /\$2,500\+/);
    assert.match(bundle.marketMultipleBov.emailBody, /Retirement Exit Roadmap/);
    assert.match(bundle.marketMultipleBov.emailBody, /\(833\) 473-9487 ext\. 1008/);
    assert.doesNotMatch(bundle.marketMultipleBov.emailBody, /479-276-9325/);
    assert.match(bundle.marketMultipleBov.emailBody, /https:\/\/washbizhub\.com\/laundromat-valuation-calculator/);
    assert.match(bundle.marketMultipleBov.emailBody, /https:\/\/grandstageexitscrm\.com\/intake\.html\?b=Nick%20Kremers/);

    // Honest BOV copy: the modeled range is always labeled an estimate —
    // never an "exact" multiple and never "comparable" sales.
    for (const body of [
      bundle.buyerDemandMatch.emailBody,
      bundle.buyerDemandMatch.smsBody,
      bundle.marketMultipleBov.emailBody,
      bundle.printableTearSheet.complimentaryOfferBody,
    ]) {
      assert.doesNotMatch(body, /exact 2026 market multiple/i);
      assert.doesNotMatch(body, /comparable laundromats/i);
      assert.match(body, /estimat/i);
    }
    assert.match(bundle.printableTearSheet.valuationRangeLabel, /^Est\. /);
    assert.match(bundle.printableTearSheet.multipleLabel, /Est\./);

    assert.equal(bundle.printableTearSheet.sellerArchetype, sellerArchetype);
    assert.match(bundle.printableTearSheet.complimentaryOfferHeadline, /\$2,500\+/);
    assert.match(bundle.printableTearSheet.complimentaryOfferBody, /Retirement Exit Roadmap|retirement walk-away/i);
    assert.equal(bundle.printableTearSheet.tollFreePhone, '(833) 473-9487 ext. 1008');
    assert.equal(bundle.printableTearSheet.bovUrl, 'https://washbizhub.com/laundromat-valuation-calculator');
    assert.equal(bundle.printableTearSheet.gseIntakeUrl, 'https://grandstageexitscrm.com/intake.html?b=Nick%20Kremers');
  }
});

test('buildScoutLeadsCsv includes Seller Archetype & Multi-API Evidence while neutralizing CSV injection', () => {
  const lead: ScoutLeadRecord = {
    id: 'scout_1',
    workspaceScope: 'broker_admin',
    placeId: 'ChIJ123',
    storeName: '=CMD() Coin, Laundry',
    address: '100 Main St, Dallas, TX',
    city: 'Dallas',
    state: 'TX',
    zipCode: '75201',
    phone: '214-555-0199',
    website: '',
    googleRating: 3.5,
    reviewCount: 41,
    exitScore: 84,
    sellerArchetype: 'Squeezed Coin Operator',
    triggerLabel: '2 Active GSE Buyers Within 30mi',
    triggerTags: ['Active Buyer Overlap', 'Squeezed Coin'],
    evidenceTags: ['4.7★ Rival 0.8mi Away', 'High Tariff (21.0¢/kWh)'],
    bovLowUsd: 310_000,
    bovHighUsd: 430_000,
    estMultiple: 3.8,
    matchedBuyerCount: 2,
    matchedBudgetSummary: '$300k–$500k',
    renterPct: 61,
    stage: 'Scouted',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
    ownerContactNotes: '+SUM(A1:A2)',
    lastContactedAt: '',
    ownershipEvidence: null,
    createdAtIso: '2026-01-01T00:00:00.000Z',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  };

  const csv = buildScoutLeadsCsv([lead]);
  assert.ok(csv.includes('Seller Archetype'));
  assert.ok(csv.includes('Multi-API Evidence'));
  assert.ok(csv.includes('Squeezed Coin Operator'));
  assert.ok(csv.includes(`"'=CMD() Coin, Laundry"`));
  assert.ok(csv.includes(`'+SUM(A1:A2)`));

  const gseUrl = buildScoutGseIntakeUrl({
    storeName: lead.storeName,
    address: lead.address,
    city: lead.city,
    state: lead.state,
    bovLowUsd: lead.bovLowUsd,
    bovHighUsd: lead.bovHighUsd,
    sellerArchetype: lead.sellerArchetype,
    evidenceTags: lead.evidenceTags,
    triggerLabel: lead.triggerLabel,
  });
  assert.ok(gseUrl.startsWith('https://grandstageexitscrm.com/intake.html?b=Nick%20Kremers'));
  assert.ok(gseUrl.includes('archetype=Squeezed%20Coin%20Operator'));

  const validLead = scoutLeadCreateSchema.safeParse({
    storeName: 'Clean Spin',
    address: '123 Oak St, Austin, TX 78701',
    sellerArchetype: 'Established Store — Long Review History',
    evidenceTags: ['18yr Review History'],
    triggerLabel: 'High-Demand Metro',
  });
  assert.equal(validLead.success, true);

  const validSend = scoutOutreachSendSchema.safeParse({
    storeName: 'Clean Spin',
    storeAddress: '123 Oak St, Austin, TX 78701',
    ownerEmail: 'owner@example.com',
    templateType: 'buyer_demand_match',
    subject: 'Private inquiry for Clean Spin',
    bodyText: 'Hello, we have pre-vetted buyers looking in Austin right now.',
    sellerArchetype: 'Established Store — Long Review History',
    evidenceTags: ['18yr Review History'],
  });
  assert.equal(validSend.success, true);
});

test('accuracy guards: no invented silence, gated long-review-history flag, honest labels', () => {
  // 1. No hard-coded silence value exists anywhere in the schema source,
  //    and the dishonest labels are gone from the source entirely.
  const source = readFileSync(new URL('./dealScout.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /ownerSilence/);
  assert.doesNotMatch(source, /operatingAge/);
  assert.doesNotMatch(source, /isLongTenure/);
  assert.doesNotMatch(source, /Legacy Retiring/);
  assert.doesNotMatch(source, /Long-Tenure/);
  assert.doesNotMatch(source, /\?\? 14/);
  assert.doesNotMatch(source, /exact 2026 market multiple/i);
  assert.doesNotMatch(source, /comparable laundromats/i);
  assert.match(source, /Review History & Listing Age/);

  // 2. Review inactivity is computed ONLY from real review dates:
  //    no dates -> null + not detected (never an invented number).
  const noDates = computeReviewHistoryAndInactivity(undefined);
  assert.equal(noDates.reviewHistoryYears, null);
  assert.equal(noDates.reviewInactivityMonths, null);
  assert.equal(noDates.reviewInactivityDetected, false);
  const emptyDates = computeReviewHistoryAndInactivity([]);
  assert.equal(emptyDates.reviewInactivityMonths, null);
  assert.equal(emptyDates.reviewInactivityDetected, false);

  // Recent reviews -> small inactivity, not detected.
  const recentIso = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const recent = computeReviewHistoryAndInactivity([recentIso]);
  assert.ok((recent.reviewInactivityMonths ?? 99) <= 2);
  assert.equal(recent.reviewInactivityDetected, false);

  // 3. The long-review-history flag CANNOT fire without review-date evidence:
  //    standalone building + 200 reviews + no website used to trigger it.
  const noEvidence = scoreScoutTarget({
    storeName: 'Big Standalone Wash',
    city: 'Plano',
    stateCode: 'TX',
    rating: 4.6,
    reviewCount: 210,
    reviewSnippets: ['Spotless and well run.'],
    hasWebsite: false,
    hasPhone: true,
    nearbyRivalCount: 1,
    rivalsWithin15MiCount: 1,
    renterPct: 56,
    medianIncomeUsd: 78_000,
    hudTwoBrFmrUsd: 1_650,
    electricCentsKwh: 12.1,
    tariffTier: 'Low Tariff',
    buildingFootprint: {
      estimatedSqFt: 3400,
      roofAreaSqFt: 3800,
      buildingFormat: 'standalone',
      buildingFormatReason: 'Standalone roof via Google Solar',
      reviewHistoryYears: null,
      oldestReviewDateIso: null,
      reviewInactivityMonths: null,
      webFootprintStatus: 'missing_website',
      perplexitySummary: null,
      localMarketMentions: [],
    },
    stateAvgSalePriceUsd: 495_000,
    stateBaselineMultiple: 3.9,
    matchedBuyerCount: 1,
    readyNowBuyerCount: 0,
    matchedBudgetSummary: '$500k–$750k',
    closestBuyerMiles: 12,
    searchRadiusMiles: 30,
  });
  assert.equal(noEvidence.isLongReviewHistoryMatch, false);
  assert.notEqual(noEvidence.sellerArchetype, 'Established Store — Long Review History');
  assert.ok(!noEvidence.triggerTags.includes('Long Review History'));
  assert.ok(!noEvidence.evidenceChips.some((c) => /Review History/i.test(c)));

  // 4. Labels say review history — never tenure / operating age / owner silence.
  const withHistory = scoreScoutTarget({
    storeName: 'Heritage Family Laundromat',
    city: 'Plano',
    stateCode: 'TX',
    rating: 4.5,
    reviewCount: 145,
    reviewSnippets: ['Spotless store.'],
    reviewPublishDatesIso: ['2014-05-14T12:00:00Z', '2026-01-10T12:00:00Z'],
    hasWebsite: true,
    hasPhone: true,
    nearbyRivalCount: 1,
    rivalsWithin15MiCount: 1,
    renterPct: 56,
    medianIncomeUsd: 78_000,
    hudTwoBrFmrUsd: 1_650,
    stateAvgSalePriceUsd: 495_000,
    stateBaselineMultiple: 3.9,
    matchedBuyerCount: 0,
    readyNowBuyerCount: 0,
    matchedBudgetSummary: '',
    closestBuyerMiles: null,
    searchRadiusMiles: 30,
  });
  const labelSurfaces = [
    withHistory.triggerLabel,
    ...withHistory.triggerTags,
    ...withHistory.evidenceChips,
    withHistory.dimensions.reviewHistory.label,
    withHistory.dimensions.reviewHistory.summary,
    withHistory.dimensions.reviewFatigue.summary,
  ];
  for (const surface of labelSurfaces) {
    assert.doesNotMatch(surface, /tenure|operating age|owner silent|owner \d+mo/i);
  }
  assert.ok(labelSurfaces.some((s) => /Review History/i.test(s)));
});

test('ownershipEvidence defaults to null and only accepts real-source records', () => {
  const bare = scoutLeadCreateSchema.parse({
    storeName: 'Clean Spin',
    address: '123 Oak St, Austin, TX 78701',
    triggerLabel: 'High-Demand Metro',
  });
  assert.equal(bare.ownershipEvidence, null);

  const withEvidence = scoutLeadCreateSchema.parse({
    storeName: 'Clean Spin',
    address: '123 Oak St, Austin, TX 78701',
    triggerLabel: 'High-Demand Metro',
    ownershipEvidence: {
      sourceType: 'deed_property_record',
      yearsOwned: 14,
      sourceNote: 'Fayette County deed book 412 / page 88',
      verifiedAtIso: '2026-12-26T00:00:00.000Z',
    },
  });
  assert.equal(withEvidence.ownershipEvidence?.sourceType, 'deed_property_record');
  assert.equal(withEvidence.ownershipEvidence?.yearsOwned, 14);

  const bogusSource = scoutLeadCreateSchema.safeParse({
    storeName: 'Clean Spin',
    address: '123 Oak St, Austin, TX 78701',
    triggerLabel: 'High-Demand Metro',
    ownershipEvidence: {
      sourceType: 'google_reviews',
      yearsOwned: 14,
      sourceNote: 'inferred from reviews',
      verifiedAtIso: '2026-12-26T00:00:00.000Z',
    },
  });
  assert.equal(bogusSource.success, false);

  // Updates may set it or clear it back to null.
  const setPatch = scoutLeadUpdateSchema.safeParse({
    ownershipEvidence: {
      sourceType: 'business_registration',
      yearsOwned: 9,
      sourceNote: 'KY SOS org #0123456',
      verifiedAtIso: '2026-12-26T00:00:00.000Z',
    },
  });
  assert.equal(setPatch.success, true);
  const clearPatch = scoutLeadUpdateSchema.safeParse({ ownershipEvidence: null });
  assert.equal(clearPatch.success, true);
});
