import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMarketplaceNdaText,
  buildSimProPrefillFromListing,
  computeImpliedMultiple,
  computeRentToRevenuePct,
  DEFAULT_MARKETPLACE_FILTERS,
  filterAndRankMarketplaceListings,
  sanitizeVideoEmbedUrl,
  scoreListingAgainstMandate,
  type BuyerSmartMandate,
  type MarketplaceListing,
} from './marketplace-matching.ts';

const SAMPLE_LISTINGS: MarketplaceListing[] = [
  {
    id: 'lst-tx-highspin',
    codeName: 'Metroplex Express 64',
    headline: 'High-Spin Card Store in Dense DFW Renter Corridor',
    city: 'Irving',
    state: 'TX',
    metroArea: 'Dallas-Fort Worth, TX',
    corridorType: 'urban_high_density',
    archetype: 'modernized_high_spin',
    status: 'published',
    featured: true,
    ndaRequired: true,
    askingPrice: 685_000,
    annualGross: 468_000,
    annualSde: 174_000,
    monthlyRent: 5_900,
    leaseYearsRemaining: 14,
    realEstateIncluded: false,
    estimatedRealEstateValue: 0,
    sbaEligible: true,
    sellerFinancingAvailable: true,
    washerCount: 34,
    dryerCount: 30,
    sqFt: 3_400,
    avgEquipmentAgeYears: 3,
    equipmentBrands: ['Dexter Laundry', 'Huebsch'],
    paymentSystem: 'Card + App',
    wdfMonthlyRevenue: 4_200,
    attendedMode: 'Unattended / Remote',
    hoursWeeklyOwner: 8,
    highlights: ['14-year transferable lease', '15.1% rent-to-revenue'],
    summary: 'Turnkey 3,400 sq ft high-spin card-operated laundromat.',
    images: ['/img/store1.jpg'],
    videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    videoDurationLabel: '2:15 Tour',
    walkthroughChapters: [],
    publicAddress: null,
    confidentialVault: {
      exactStreetAddress: '2410 W Irving Blvd, Irving, TX 75061',
      plazaOrParcelName: 'Irving Crossing Retail Center',
      verifiedPnlSummary: '24-month POS + bank statement verified.',
      monthlyUtilitiesBreakdown: 'Water $2,950 | Gas $1,680 | Electric $1,840',
      waterAuditNotes: 'Water turns reconcile within 3.1% of reported vend gross.',
      leaseAbstract: '14 yrs total control (9 yrs base + 5-yr transferable option).',
      equipmentSerialSummary: '34 Dexter Express 200G washers + 30 stack pockets.',
      brokerContactName: 'WashBizHub Brokerage Desk',
      brokerDirectEmail: 'nick@washbizhub.com',
      brokerDirectPhone: '(479) 555-0148',
    },
    listedAtIso: '2026-11-10T12:00:00Z',
    source: 'curated_showcase',
  },
  {
    id: 'lst-oh-retool',
    codeName: 'Buckeye Corner Retool',
    headline: 'Freestanding Brick Laundromat + Real Estate w/ Upside',
    city: 'Columbus',
    state: 'OH',
    metroArea: 'Columbus, OH',
    corridorType: 'freestanding_pad',
    archetype: 'real_estate_included',
    status: 'published',
    featured: false,
    ndaRequired: false,
    askingPrice: 1_180_000,
    annualGross: 342_000,
    annualSde: 158_000,
    monthlyRent: 0,
    leaseYearsRemaining: 0,
    realEstateIncluded: true,
    estimatedRealEstateValue: 690_000,
    sbaEligible: true,
    sellerFinancingAvailable: false,
    washerCount: 28,
    dryerCount: 24,
    sqFt: 3_100,
    avgEquipmentAgeYears: 11,
    equipmentBrands: ['Speed Queen'],
    paymentSystem: 'Coin-Op',
    wdfMonthlyRevenue: 0,
    attendedMode: 'Semi-Attended',
    hoursWeeklyOwner: 18,
    highlights: ['Fee-simple building + 22 parking spaces'],
    summary: 'Owned real estate with immediate high-spin retool potential.',
    images: ['/img/store2.jpg'],
    videoUrl: null,
    videoDurationLabel: '1:45 Chapters',
    walkthroughChapters: [
      {
        id: 'ch1',
        timestampLabel: '0:00',
        durationSec: 25,
        title: 'Exterior Pad & Dedicated Parking',
        caption: '22 front-door spaces with monument sign.',
        photoIndex: 0,
        metricsCallout: '22 spaces · 3,100 sq ft',
      },
    ],
    publicAddress: '1840 Parsons Ave, Columbus, OH 43207',
    confidentialVault: {
      exactStreetAddress: '1840 Parsons Ave, Columbus, OH 43207',
      plazaOrParcelName: 'Freestanding Parcel #010-44821',
      verifiedPnlSummary: 'Tax returns + municipal water logs available.',
      monthlyUtilitiesBreakdown: 'Water $2,100 | Gas $1,420 | Electric $1,190',
      waterAuditNotes: 'Water audit confirms 4.2 turns/day average.',
      leaseAbstract: 'Fee-simple real estate included — zero third-party rent.',
      equipmentSerialSummary: '28 Speed Queen hard-mounts + 24 dryers.',
      brokerContactName: 'WashBizHub Brokerage Desk',
      brokerDirectEmail: 'nick@washbizhub.com',
      brokerDirectPhone: '(479) 555-0148',
    },
    listedAtIso: '2026-11-12T12:00:00Z',
    source: 'curated_showcase',
  },
];

test('computeImpliedMultiple and computeRentToRevenuePct compute accurate ratios', () => {
  assert.equal(computeImpliedMultiple(685_000, 174_000), 3.94);
  assert.equal(computeImpliedMultiple(685_000, 0), 0);
  assert.equal(computeRentToRevenuePct(5_900, 468_000), 15.1);
  assert.equal(computeRentToRevenuePct(0, 342_000), 0);
});

test('scoreListingAgainstMandate rewards exact What/Where/Why/How alignment', () => {
  const mandate: BuyerSmartMandate = {
    archetypes: ['modernized_high_spin'],
    minPrice: 400_000,
    maxPrice: 800_000,
    minMachines: 50,
    minAnnualSde: 150_000,
    realEstatePref: 'lease_only',
    targetStates: ['TX'],
    targetMetros: 'Dallas',
    corridorType: 'urban_high_density',
    primaryGoal: 'semi_absentee_cashflow',
    financingTypes: ['sba_7a'],
    liquidCapital: 160_000,
    timeline: 'immediate_30d',
    preApproved: true,
  };

  const strong = scoreListingAgainstMandate(SAMPLE_LISTINGS[0], mandate);
  const weak = scoreListingAgainstMandate(SAMPLE_LISTINGS[1], mandate);

  assert.equal(strong.tier, 'Strong Match');
  assert.ok(strong.score >= 90, `Expected strong score >= 90, got ${strong.score}`);
  assert.ok(strong.reasons.length >= 3);
  assert.ok(weak.score < 50, `Expected weak score < 50, got ${weak.score}`);
  assert.ok(weak.mismatches.length >= 2);
});

test('filterAndRankMarketplaceListings filters by NDA, Real Estate, search query, and sorts by smart_match', () => {
  const mandate: BuyerSmartMandate = {
    archetypes: ['real_estate_included'],
    minPrice: 900_000,
    maxPrice: 1_500_000,
    minMachines: 40,
    minAnnualSde: 120_000,
    realEstatePref: 'required',
    targetStates: ['OH'],
    targetMetros: 'Columbus',
    corridorType: 'freestanding_pad',
    primaryGoal: 'real_estate_tax_depreciation',
    financingTypes: ['sba_504_real_estate'],
    liquidCapital: 250_000,
    timeline: '1_3_months',
    preApproved: true,
  };

  const ranked = filterAndRankMarketplaceListings(
    SAMPLE_LISTINGS,
    DEFAULT_MARKETPLACE_FILTERS,
    mandate,
    'smart_match'
  );
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].listing.id, 'lst-oh-retool');
  assert.ok((ranked[0].match?.score ?? 0) > (ranked[1].match?.score ?? 0));

  const ndaOnly = filterAndRankMarketplaceListings(
    SAMPLE_LISTINGS,
    { ...DEFAULT_MARKETPLACE_FILTERS, ndaOnly: true },
    null,
    'featured'
  );
  assert.equal(ndaOnly.length, 1);
  assert.equal(ndaOnly[0].listing.id, 'lst-tx-highspin');

  const reOnly = filterAndRankMarketplaceListings(
    SAMPLE_LISTINGS,
    { ...DEFAULT_MARKETPLACE_FILTERS, realEstateOnly: true },
    null,
    'featured'
  );
  assert.equal(reOnly.length, 1);
  assert.equal(reOnly[0].listing.id, 'lst-oh-retool');
});

test('sanitizeVideoEmbedUrl enforces strict HTTPS + safe local /assets allowlist and blocks XSS/traversal', () => {
  assert.deepEqual(sanitizeVideoEmbedUrl('/assets/video/cleanbi-grading-guide.mp4'), {
    kind: 'video',
    src: '/assets/video/cleanbi-grading-guide.mp4',
  });
  assert.deepEqual(sanitizeVideoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), {
    kind: 'iframe',
    src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
  });
  assert.deepEqual(sanitizeVideoEmbedUrl('https://youtu.be/abcDEF12345'), {
    kind: 'iframe',
    src: 'https://www.youtube-nocookie.com/embed/abcDEF12345?rel=0',
  });
  assert.deepEqual(sanitizeVideoEmbedUrl('https://vimeo.com/123456789'), {
    kind: 'iframe',
    src: 'https://player.vimeo.com/video/123456789',
  });
  assert.deepEqual(sanitizeVideoEmbedUrl('https://cdn.washbizhub.com/tours/store1.mp4'), {
    kind: 'video',
    src: 'https://cdn.washbizhub.com/tours/store1.mp4',
  });

  // Malicious, traversal, or non-allowlisted inputs must return null
  assert.equal(sanitizeVideoEmbedUrl('/assets/../etc/passwd.mp4'), null);
  assert.equal(sanitizeVideoEmbedUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeVideoEmbedUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeVideoEmbedUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(sanitizeVideoEmbedUrl('https://evil.example.com/phish.html'), null);
});

test('buildMarketplaceNdaText and buildSimProPrefillFromListing produce clean underwriting payloads', () => {
  const nda = buildMarketplaceNdaText({
    listingCodeName: 'Metroplex Express 64',
    metroArea: 'Dallas-Fort Worth, TX',
    signerName: 'Jordan Ellis',
    buyerType: 'Multi-Store Operator',
    executedDateIso: '2026-11-30T18:00:00Z',
  });
  assert.ok(nda.includes('Metroplex Express 64'));
  assert.ok(nda.includes('Jordan Ellis'));
  assert.ok(nda.includes('NON-CIRCUMVENTION'));

  const prefillLeased = buildSimProPrefillFromListing(SAMPLE_LISTINGS[0]);
  assert.equal(prefillLeased.askingPrice, 685_000);
  assert.equal(prefillLeased.monthlyGrossRevenue, 39_000);
  assert.equal(prefillLeased.monthlyRent, 5_900);
  assert.equal(prefillLeased.sbaTermYears, 10);
  assert.equal(prefillLeased.downPaymentPercent, 10);

  const prefillRe = buildSimProPrefillFromListing(
    SAMPLE_LISTINGS[1],
    SAMPLE_LISTINGS[1].publicAddress
  );
  assert.equal(prefillRe.monthlyRent, 0);
  assert.equal(prefillRe.sbaTermYears, 25);
  assert.equal(prefillRe.downPaymentPercent, 15);
  assert.ok(prefillRe.propertyLabel?.includes('1840 Parsons Ave'));
});

test('seller-direct listings with undisclosed P&L search by ZIP/model, sanitize tel links, and model sensible baseline prefill', async () => {
  const { hasDisclosedFinancials, sanitizeTelHref } = await import('./marketplace-matching.ts');
  assert.equal(hasDisclosedFinancials(SAMPLE_LISTINGS[0]), true);

  const houstonListing: MarketplaceListing = {
    ...SAMPLE_LISTINGS[0],
    id: 'wbh-houston-77035-tran',
    codeName: 'Houston 77035 Owner-Operated Laundromat',
    headline: '1,700 Sq Ft Dexter & Huebsch Coin Laundromat + Bonus Alteration Room',
    city: 'Houston',
    state: 'TX',
    zipCode: '77035',
    metroArea: 'Southwest Houston, TX 77035',
    archetype: 'value_add_retool',
    ndaRequired: false,
    askingPrice: 80_000,
    askingPriceNote: 'OBO',
    annualGross: 0,
    annualSde: 0,
    monthlyRent: 0,
    leaseYearsRemaining: 0,
    realEstateIncluded: false,
    washerCount: 22,
    dryerCount: 14,
    sqFt: 1_700,
    sellerDirectPhone: '713-240-5812',
    highlights: ['7x Dexter T-600 quadruple load, 8x Dexter Thoroughbred 400, 7x Huebsch double load'],
  };

  assert.equal(hasDisclosedFinancials(houstonListing), false);
  assert.equal(sanitizeTelHref('713-240-5812'), 'tel:+17132405812');
  assert.equal(sanitizeTelHref('javascript:alert(1)'), null);

  const byZip = filterAndRankMarketplaceListings(
    [houstonListing],
    { ...DEFAULT_MARKETPLACE_FILTERS, searchQuery: '77035' },
    null,
    'featured'
  );
  assert.equal(byZip.length, 1);

  const byModel = filterAndRankMarketplaceListings(
    [houstonListing],
    { ...DEFAULT_MARKETPLACE_FILTERS, searchQuery: 't-600' },
    null,
    'featured'
  );
  assert.equal(byModel.length, 1);

  const prefill = buildSimProPrefillFromListing(houstonListing, 'Houston, TX 77035');
  assert.equal(prefill.askingPrice, 80_000);
  assert.equal(prefill.washerCount, 22);
  assert.equal(prefill.monthlyGrossRevenue, 9_350);
  assert.equal(prefill.monthlyRent, 2_295);
});

