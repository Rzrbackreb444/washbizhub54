import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FORTY_FIVE_POINT_CHECKLIST,
  hasUnderwritingPdfAccess,
  buildUnderwritingPdfPayload,
  generateUnderwritingPacketPdfBytes,
} from './pdfExport';

test('FORTY_FIVE_POINT_CHECKLIST contains exactly 5 pillars x 9 items = 45 points', () => {
  assert.equal(FORTY_FIVE_POINT_CHECKLIST.length, 5);
  const totalItems = FORTY_FIVE_POINT_CHECKLIST.reduce(
    (sum, group) => sum + group.items.length,
    0
  );
  assert.equal(totalItems, 45);
});

test('hasUnderwritingPdfAccess grants access to Admin, Pro/Broker, Memo/Bundle, Credit Balance, or Credit Run and blocks unpaid free tier', () => {
  assert.equal(hasUnderwritingPdfAccess({}), false);
  assert.equal(hasUnderwritingPdfAccess({ cleanbiCredits: 0, isProOrBroker: false }), false);
  assert.equal(hasUnderwritingPdfAccess({ isAdmin: true }), true);
  assert.equal(hasUnderwritingPdfAccess({ isProOrBroker: true }), true);
  assert.equal(hasUnderwritingPdfAccess({ hasPurchasedMemoOrBundle: true }), true);
  assert.equal(hasUnderwritingPdfAccess({ cleanbiCredits: 5 }), true);
  assert.equal(hasUnderwritingPdfAccess({ creditRunActive: true }), true);
});

test('buildUnderwritingPdfPayload handles completely empty input with zero NaN and zero undefined values', () => {
  const payload = buildUnderwritingPdfPayload({});

  // Inspect serialized JSON to guarantee no NaN / undefined leaks
  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes('NaN'), 'Payload must not contain NaN');
  assert.ok(!serialized.includes('undefined'), 'Payload must not contain undefined');

  assert.equal(payload.scoreFactors.length, 7);
  assert.equal(
    payload.checklistGroups.reduce((sum, g) => sum + g.items.length, 0),
    45
  );
  assert.ok(payload.propertyAddress.length > 0);
  assert.ok(payload.valuationLow > 0);
  assert.ok(payload.valuationMid >= payload.valuationLow);
  assert.ok(payload.valuationHigh >= payload.valuationMid);
  assert.ok(payload.trueCashToClose > 0);
  assert.ok(payload.dscrRatio > 0 && Number.isFinite(payload.dscrRatio));
});

test('generateUnderwritingPacketPdfBytes outputs a valid 3-page PDF 1.4 binary with WashBizHub branding and disclaimer', () => {
  const payload = buildUnderwritingPdfPayload({
    propertyAddress: '2100 Ross Ave, Dallas, TX 75201',
    generatedDateIso: '2026-05-15T12:00:00.000Z',
    syncedLocation: {
      address: '2100 Ross Ave, Dallas, TX 75201',
      score: 87,
      grade: 'A',
      renterDensityPercent: 62,
      medianHouseholdIncome: 64_500,
      competitorsWithin1_5Miles: 2,
      analyzedAt: 1_700_000_000_000,
    },
    utilityRates: {
      state: 'TX',
      electricCentsPerKwh: 11.8,
      gasDollarsPerMcf: 9.2,
      period: '2026-02',
      source: 'EIA',
      fallbackUsed: false,
      fetchedAt: '2026-05-15T12:00:00.000Z',
    },
    censusDemographics: {
      tractFips: '48113001701',
      renterOccupiedPct: 62.4,
      medianHouseholdIncome: 64_500,
      totalHousingUnits: 3_420,
      vintage: '2023 5-Yr',
      source: 'US_CENSUS',
      fallbackUsed: false,
      fetchedAt: '2026-05-15T12:00:00.000Z',
    },
    waterAudit: {
      monthlyGallons: 92_000,
      weightedGallonsPerCycle: 22,
      avgVendPrice: 5.5,
      restroomLossPct: 6,
      impliedMonthlyTurns: 3_930,
      impliedMonthlyRevenue: 21_615,
      statedMonthlyRevenue: 24_000,
      variancePct: -9.9,
      flag: 'ALIGNED',
    },
    competitors: [
      {
        name: 'Metro Wash & Fold',
        address: '1850 Main St, Dallas, TX 75201',
        distanceMiles: 0.65,
        rating: 4.4,
        reviewCount: 112,
      },
    ],
  });

  const bytes = generateUnderwritingPacketPdfBytes(payload);
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 3_500, `Expected substantial 3-page PDF, got ${bytes.length} bytes`);

  const text = new TextDecoder('latin1').decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4\n'), 'Must start with %PDF-1.4 header');
  assert.ok(text.includes('/Count 3'), 'Must declare 3 pages');
  assert.ok(text.includes('WASHBIZHUB.COM'), 'Must contain WashBizHub header');
  assert.ok(text.includes('Page 1 of 3'), 'Must include Page 1');
  assert.ok(text.includes('Page 2 of 3'), 'Must include Page 2');
  assert.ok(text.includes('Page 3 of 3'), 'Must include Page 3');
  assert.ok(text.includes('Informational-Only Underwriting Notice'), 'Must include disclaimer');
  assert.ok(text.includes('Grand Stage Exits'), 'Must include Grand Stage Exits brokerage compliance notice');
  assert.ok(text.includes('managing principal review and signature'), 'Must require managing principal review and signature');
  assert.ok(text.includes('2100 Ross Ave, Dallas, TX 75201'), 'Must include subject address');
  assert.ok(text.includes('Metro Wash & Fold'), 'Must include competitor row');
  assert.ok(text.trimEnd().endsWith('%%EOF'), 'Must terminate with %%EOF');
  assert.ok(!text.includes('NaN'), 'Rendered PDF stream must never contain NaN');
  assert.ok(!text.includes('undefined'), 'Rendered PDF stream must never contain undefined');
});
