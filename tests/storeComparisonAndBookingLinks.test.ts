import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDealBookingUrl,
  compareTwoStores,
  estimateMarketplaceCleanbiScore,
  estimateStandardSbaDscr,
  normalizeListingToComparable,
  normalizeLocationToComparable,
} from '../src/engines/store-comparison-engine';
import type { MarketplaceListing } from '../src/engines/marketplace-matching';
import type { LocationRecord } from '../src/types/washbiz';

const SAMPLE_RE_LISTING: MarketplaceListing = {
  id: 're-plaza-dallas-1',
  codeName: 'Oak Lawn Plaza Coin & WDF (RE Included)',
  status: 'published',
  featured: true,
  ndaRequired: true,
  archetype: 'real_estate_included',
  city: 'Dallas',
  state: 'TX',
  metroRegion: 'DFW Metroplex',
  askingPrice: 1_250_000,
  annualGross: 420_000,
  annualSde: 195_000,
  monthlyRent: 0,
  leaseYearsRemaining: 0,
  realEstateIncluded: true,
  sqFt: 3200,
  washersCount: 34,
  dryersCount: 30,
  equipmentBrand: 'Dexter',
  equipmentAgeYears: 3,
  paymentSystem: 'Hybrid Coin/Card',
  wdfMonthlyRevenue: 8500,
  sbaEligible: true,
  sellerFinancingAvailable: false,
  teaserSummary: 'Freestanding laundromat with real estate included.',
  highlights: ['Fee-simple deed', 'High-spin Dexter fleet'],
  images: [],
  confidentialVault: {
    exactStreetAddress: '2100 Oak Lawn Ave, Dallas, TX',
    plazaOrParcelName: 'Oak Lawn Parcel',
    verifiedPnlSummary: 'Verified 24-month P&L',
    monthlyUtilitiesBreakdown: 'Water $1,900 · Gas $1,100 · Electric $1,400',
    waterAuditNotes: 'Water bills reconcile within 3%',
    leaseAbstract: 'Fee-Simple Deed',
    equipmentSerialSummary: '34 Dexter washers, 30 stack dryers',
    brokerContactName: 'WashBizHub Desk',
    brokerDirectEmail: 'desk@washbizhub.com',
    brokerDirectPhone: '555-0100',
  },
  listedAtIso: '2026-10-01T00:00:00Z',
};

test('estimateStandardSbaDscr calculates 10-year business and 25-year real-estate DSCR accurately', () => {
  // $500k price -> $400k loan (80% LTV) @ 10.25% / 10yr ≈ $64,100/yr debt service -> $160k / $64.1k ≈ 2.50x
  const businessDscr = estimateStandardSbaDscr({
    price: 500_000,
    annualSde: 160_000,
    realEstateIncluded: false,
  });
  assert.ok(businessDscr !== null);
  assert.ok(businessDscr >= 2.45 && businessDscr <= 2.55, `Expected ~2.50x DSCR, got ${businessDscr}`);

  // $1.0M RE price -> $800k loan @ 10.25% / 25yr ≈ $89,000/yr debt service -> $135k / $89k ≈ 1.52x
  const reDscr = estimateStandardSbaDscr({
    price: 1_000_000,
    annualSde: 135_000,
    realEstateIncluded: true,
  });
  assert.ok(reDscr !== null);
  assert.ok(reDscr >= 1.45 && reDscr <= 1.6, `Expected ~1.52x RE DSCR, got ${reDscr}`);

  assert.equal(
    estimateStandardSbaDscr({ price: 0, annualSde: 100_000, realEstateIncluded: false }),
    null
  );
  assert.equal(
    estimateStandardSbaDscr({ price: 400_000, annualSde: 0, realEstateIncluded: false }),
    null
  );
});

test('normalizeLocationToComparable computes CLEANBI grade, SBA DSCR, and rent ratio from saved portfolio store', () => {
  const savedStore: LocationRecord = {
    id: 'loc-austin-1',
    name: 'South Lamar Coin & Wash',
    address: '2100 S Lamar Blvd, Austin, TX 78704',
    status: 'active',
    monthlyRent: 4_500,
    monthlyRevenue: 30_000,
    estimatedValue: 480_000,
    cleanbiScore: 86,
    leaseExpirationDate: '2035-06-01',
    createdAt: '2026-01-01T00:00:00Z',
  };

  const normalized = normalizeLocationToComparable(savedStore, 42);
  assert.equal(normalized.id, 'loc:loc-austin-1');
  assert.equal(normalized.source, 'saved_location');
  assert.equal(normalized.cleanbiScore, 86);
  assert.equal(normalized.cleanbiGrade, 'A-');
  assert.equal(normalized.rentToRevenuePercent, 15);
  assert.ok(normalized.sbaDscr !== null && normalized.sbaDscr >= 1.25);
  assert.equal(normalized.machineCount, 42);
});

test('normalizeListingToComparable handles real-estate included listings with 0% rent load and CLEANBI score', () => {
  const score = estimateMarketplaceCleanbiScore(SAMPLE_RE_LISTING);
  assert.ok(score >= 45 && score <= 96, `Expected bounded CLEANBI score, got ${score}`);

  const normalized = normalizeListingToComparable(SAMPLE_RE_LISTING);
  assert.equal(normalized.id, `mkt:${SAMPLE_RE_LISTING.id}`);
  assert.equal(normalized.rentToRevenuePercent, 0);
  assert.equal(normalized.leaseControlLabel, 'Fee-Simple Real Estate');
  assert.ok(normalized.sbaDscr !== null && normalized.sbaDscr > 1.0);
});

test('compareTwoStores identifies metric winners across CLEANBI grade, SBA DSCR, and rent ratio', () => {
  const strongStore = normalizeLocationToComparable(
    {
      id: 'strong',
      name: 'Midtown Express Wash',
      address: '100 Main St, Dallas, TX',
      status: 'active',
      monthlyRent: 4_200,
      monthlyRevenue: 35_000,
      estimatedValue: 520_000,
      cleanbiScore: 89,
      leaseExpirationDate: '2037-01-01',
      createdAt: '2026-01-01T00:00:00Z',
    },
    48
  );

  const riskyStore = normalizeLocationToComparable(
    {
      id: 'risky',
      name: 'High-Rent Strip Wash',
      address: '999 Oak Rd, Dallas, TX',
      status: 'active',
      monthlyRent: 7_500,
      monthlyRevenue: 24_000,
      estimatedValue: 820_000,
      cleanbiScore: 62,
      leaseExpirationDate: '2028-01-01',
      createdAt: '2026-01-01T00:00:00Z',
    },
    26
  );

  const result = compareTwoStores(strongStore, riskyStore);
  assert.equal(result.winner, 'A');
  assert.ok(result.winCountA > result.winCountB);

  const cleanbiRow = result.rows.find((r) => r.key === 'cleanbi');
  const dscrRow = result.rows.find((r) => r.key === 'dscr');
  const rentRow = result.rows.find((r) => r.key === 'rentRatio');

  assert.equal(cleanbiRow?.winner, 'A');
  assert.equal(cleanbiRow?.statusA, 'good');
  assert.equal(cleanbiRow?.statusB, 'risk');

  assert.equal(dscrRow?.winner, 'A');
  assert.equal(dscrRow?.statusA, 'good');
  assert.equal(dscrRow?.statusB, 'risk');

  assert.equal(rentRow?.winner, 'A');
  assert.equal(rentRow?.statusA, 'good');
  assert.equal(rentRow?.statusB, 'risk');
});

test('buildDealBookingUrl generates safe URL-encoded pre-filled booking links for CLEANBI, Water Audit, and Comparison Modal', () => {
  const cleanbiUrl = buildDealBookingUrl({
    source: 'cleanbi_grade_card',
    address: '2100 Ross Ave, Dallas, TX 75201',
    cleanbiGrade: 'A',
    cleanbiScore: 87,
    askingPrice: 495_000,
  });

  assert.ok(cleanbiUrl.startsWith('/contact?'));
  assert.ok(cleanbiUrl.endsWith('#broker-desk'));
  const cleanbiQs = new URLSearchParams(cleanbiUrl.split('?')[1].split('#')[0]);
  assert.equal(cleanbiQs.get('booking'), '1');
  assert.equal(cleanbiQs.get('source'), 'cleanbi_grade_card');
  assert.equal(cleanbiQs.get('address'), '2100 Ross Ave, Dallas, TX 75201');
  assert.equal(cleanbiQs.get('grade'), 'A');
  assert.equal(cleanbiQs.get('score'), '87');
  assert.equal(cleanbiQs.get('budget'), '495000');

  const waterUrl = buildDealBookingUrl({
    source: 'water_audit_calculator',
    address: '4500 Peachtree Rd, Atlanta, GA',
    askingPrice: 380_000,
    statedMonthlyRevenue: 28_000,
    waterImpliedMonthlyRevenue: 19_400,
    waterVariancePercent: -30.7,
    waterStatus: 'Over-Stated Red Flag',
  });

  const waterQs = new URLSearchParams(waterUrl.split('?')[1].split('#')[0]);
  assert.equal(waterQs.get('source'), 'water_audit_calculator');
  assert.equal(waterQs.get('statedRev'), '28000');
  assert.equal(waterQs.get('impliedRev'), '19400');
  assert.equal(waterQs.get('waterVariance'), '-30.7');
  assert.equal(waterQs.get('waterStatus'), 'Over-Stated Red Flag');
});
