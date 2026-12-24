import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FORTY_FIVE_POINT_CHECKLIST,
  hasUnderwritingPdfAccess,
  buildUnderwritingPdfPayload,
  generateUnderwritingPacketPdfBytes,
} from './pdfExport';
import {
  createBlankBovInputForAddress,
  DEFAULT_BOV_VALUATION_INPUT,
  evaluateBovValuation,
} from '../engines/bov-valuation-engine';

function decodePdfText(bytes: Uint8Array): string {
  return new TextDecoder('latin1')
    .decode(bytes)
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')');
}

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

test('buildUnderwritingPdfPayload handles completely empty input with ZERO invented numbers, packetReady=false, and zero NaN/undefined', () => {
  const payload = buildUnderwritingPdfPayload({});

  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes('NaN'), 'Payload must not contain NaN');
  assert.ok(!serialized.includes('undefined'), 'Payload must not contain undefined');

  assert.equal(payload.packetReady, false);
  assert.ok(payload.missingRequiredInputs.length >= 3);
  assert.equal(payload.scoreFactors.length, 7);
  assert.equal(
    payload.checklistGroups.reduce((sum, g) => sum + g.items.length, 0),
    45
  );
  // Zero invented defaults ($22k, $385k, $429,996, $123,552, $750k, 156k gal)
  assert.equal(payload.valuationLow, 0);
  assert.equal(payload.valuationMid, 0);
  assert.equal(payload.valuationHigh, 0);
  assert.equal(payload.trueCashToClose, 0);
  assert.equal(payload.dscrRatio, 0);
  assert.equal(payload.waterAuditIncluded, false);
  assert.equal(payload.waterAuditStatusLabel, 'Not provided — verification owed');
});

test('Regression 1: Dallas example store is clearly labeled EXAMPLE on every page of the 3-page PDF', () => {
  const dallasResult = evaluateBovValuation(DEFAULT_BOV_VALUATION_INPUT);
  const payload = buildUnderwritingPdfPayload({
    propertyAddress: DEFAULT_BOV_VALUATION_INPUT.locationQuery,
    generatedDateIso: '2026-12-21T12:00:00.000Z',
    canonicalBovInput: DEFAULT_BOV_VALUATION_INPUT,
    canonicalBovResult: dallasResult,
    canonicalMarket: dallasResult.canonicalMarket,
    isExample: true,
    exampleLabel: dallasResult.exampleLabel,
    financialsConfirmed: true,
  });

  assert.equal(payload.packetReady, true);
  assert.equal(payload.isExample, true);
  const bytes = generateUnderwritingPacketPdfBytes(payload);
  const text = decodePdfText(bytes);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/Count 3'));
  assert.ok(text.includes('EXAMPLE'));
  assert.ok(text.includes('Page 1 of 3'));
  assert.ok(text.includes('Page 2 of 3'));
  assert.ok(text.includes('Page 3 of 3'));
});

test('Regression 2: Switching to 160 W 144th St, Riverdale, IL 60827 with blank financials gates packetReady=false and invents zero numbers', () => {
  const blankInput = createBlankBovInputForAddress('160 W 144th St, Riverdale, IL 60827');
  const blankResult = evaluateBovValuation(blankInput);
  const payload = buildUnderwritingPdfPayload({
    propertyAddress: blankInput.locationQuery,
    canonicalBovInput: blankInput,
    canonicalBovResult: blankResult,
    canonicalMarket: blankResult.canonicalMarket,
    isExample: false,
    financialsConfirmed: false,
  });

  assert.equal(payload.packetReady, false);
  assert.equal(payload.valuationLow, 0);
  assert.equal(payload.valuationMid, 0);
  assert.equal(payload.valuationHigh, 0);
  assert.equal(payload.waterAuditIncluded, false);
  assert.equal(payload.waterAuditStatusLabel, 'Not provided — verification owed');
});

test('Regression 3: Riverdale $232k/$76.6k/$5k rent business-only produces 3.3x-4.0x (~$253k-$306k), 25.9% rent flag, explainable confidence, 2 mandatory lists, and ZERO invented $429,996/$123,552/$750k/156k water audit', () => {
  const riverdaleInput = {
    ...createBlankBovInputForAddress('160 W 144th St, Riverdale, IL 60827'),
    underwritingMode: 'business_only' as const,
    dealStructure: 'business_only' as const,
    annualGrossRevenue: 232_000,
    sellerReportedSde: 76_600,
    sdeRentBasis: 'after_rent' as const,
    annualRent: 60_000, // $5,000/mo -> 25.9%
    financialsConfirmed: true,
  };
  const riverdaleResult = evaluateBovValuation(riverdaleInput);

  assert.equal(riverdaleResult.valuationReady, true);
  assert.equal(riverdaleResult.rentToRevenuePct, 25.9);
  assert.ok(riverdaleResult.impliedMultiple >= 3.3 && riverdaleResult.impliedMultiple <= 4.0);
  assert.ok(riverdaleResult.asIsLow >= 245_000 && riverdaleResult.asIsLow <= 265_000);
  assert.ok(riverdaleResult.asIsHigh >= 295_000 && riverdaleResult.asIsHigh <= 315_000);
  assert.equal(riverdaleResult.waterPhysicsAudit, null);
  assert.equal(riverdaleResult.waterAuditStatusLabel, 'Not provided — verification owed');

  const payload = buildUnderwritingPdfPayload({
    propertyAddress: riverdaleInput.locationQuery,
    generatedDateIso: '2026-12-21T12:00:00.000Z',
    canonicalBovInput: riverdaleInput,
    canonicalBovResult: riverdaleResult,
    canonicalMarket: riverdaleResult.canonicalMarket,
    underwritingMode: 'business_only',
    isExample: false,
    financialsConfirmed: true,
    // Even if a stale waterAudit from Fort Smith were passed with a mismatched address key, it MUST be ignored!
    waterAudit: {
      monthlyGallons: 156_000,
      weightedGallonsPerCycle: 22,
      avgVendPrice: 5.5,
      restroomLossPct: 6,
      impliedMonthlyTurns: 6_600,
      impliedMonthlyRevenue: 35_833,
      statedMonthlyRevenue: 35_833,
      variancePct: 0,
      flag: 'ALIGNED',
    },
    waterAuditAddressKey: '3113 phoenix ave fort smith ar 72903',
  });

  assert.equal(payload.packetReady, true);
  assert.equal(payload.waterAuditIncluded, false);
  assert.equal(payload.waterAuditStatusLabel, 'Not provided — verification owed');
  assert.equal(payload.valuationLow, riverdaleResult.asIsLow);
  assert.equal(payload.valuationMid, riverdaleResult.asIsTarget);
  assert.equal(payload.valuationHigh, riverdaleResult.asIsHigh);

  const bytes = generateUnderwritingPacketPdfBytes(payload);
  const text = decodePdfText(bytes);
  assert.ok(text.includes('160 W 144th St, Riverdale, IL 60827'));
  assert.ok(text.includes('MODE: BUSINESS-ONLY'));
  assert.ok(text.includes('Not provided - verification owed') || text.includes('Not provided'));
  assert.ok(text.includes('1. WHAT WE USED'));
  assert.ok(text.includes('2. WHAT WOULD MAKE THIS STRONGER'));
  assert.ok(text.includes('50%') && text.includes('Medium'));
  // Kill list: none of the old invented Fort Smith / fabricated values may EVER appear
  assert.ok(!text.includes('429,996'), 'Must never invent $429,996 gross');
  assert.ok(!text.includes('123,552'), 'Must never invent $123,552 SDE');
  assert.ok(!text.includes('750,000'), 'Must never invent $750,000 asking');
  assert.ok(!text.includes('156,000'), 'Must never leak 156,000 gal water audit');
  assert.ok(!text.includes('463,320'), 'Must never invent $463,320 value');
  assert.ok(!text.includes('NaN'));
  assert.ok(!text.includes('undefined'));
});

test('Regression 4: Riverdale Clean Exit Business+Building ($1M min, no seller financing) separates Business Bucket & Building Bucket with zero invented figures', () => {
  const cleanExitInput = {
    ...createBlankBovInputForAddress('160 W 144th St, Riverdale, IL 60827'),
    underwritingMode: 'business_and_building_clean_exit' as const,
    dealStructure: 'business_and_real_estate' as const,
    annualGrossRevenue: 232_000,
    sellerReportedSde: 76_600,
    sdeRentBasis: 'after_rent' as const,
    marketRentAnnual: 60_000,
    realEstateNoiAnnual: 0, // Building appraisal / NOI not provided yet
    sellerMinimumPrice: 1_000_000,
    noSellerFinancing: true,
    financialsConfirmed: true,
  };
  const cleanExitResult = evaluateBovValuation(cleanExitInput);
  assert.equal(cleanExitResult.valuationReady, true);
  assert.equal(cleanExitResult.underwritingMode, 'business_and_building_clean_exit');
  assert.equal(cleanExitResult.realEstateValue, 0);

  const payload = buildUnderwritingPdfPayload({
    propertyAddress: cleanExitInput.locationQuery,
    generatedDateIso: '2026-12-21T12:00:00.000Z',
    canonicalBovInput: cleanExitInput,
    canonicalBovResult: cleanExitResult,
    canonicalMarket: cleanExitResult.canonicalMarket,
    underwritingMode: 'business_and_building_clean_exit',
    isExample: false,
    financialsConfirmed: true,
    sellerMinimumPrice: 1_000_000,
    noSellerFinancing: true,
  });

  assert.equal(payload.packetReady, true);
  assert.equal(payload.underwritingMode, 'business_and_building_clean_exit');
  assert.equal(payload.businessBucketValue, cleanExitResult.businessValueTarget);
  assert.equal(payload.buildingBucketValue, 0);
  assert.equal(payload.sellerMinimumPrice, 1_000_000);
  assert.equal(payload.noSellerFinancing, true);

  const bytes = generateUnderwritingPacketPdfBytes(payload);
  const text = decodePdfText(bytes);
  assert.ok(text.includes('MODE: BUSINESS + BUILDING'));
  assert.ok(text.includes('Business Bucket') || text.includes('BUSINESS BUCKET'));
  assert.ok(text.includes('Building Bucket') || text.includes('BUILDING BUCKET'));
  assert.ok(text.includes('$1,000,000'));
  assert.ok(text.toLowerCase().includes('no seller financing'));
  assert.ok(!text.includes('429,996'));
  assert.ok(!text.includes('123,552'));
  assert.ok(!text.includes('750,000'));
  assert.ok(!text.includes('156,000'));
});

test('generateUnderwritingPacketPdfBytes outputs a valid 3-page PDF 1.4 binary with WashBizHub branding, disclaimer, and matching-address water audit', () => {
  const dallasInput = {
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: '2100 Ross Ave, Dallas, TX 75201',
    isExample: false,
    financialsConfirmed: true,
  };
  const dallasResult = evaluateBovValuation(dallasInput);
  const payload = buildUnderwritingPdfPayload({
    propertyAddress: '2100 Ross Ave, Dallas, TX 75201',
    generatedDateIso: '2026-05-15T12:00:00.000Z',
    canonicalBovInput: dallasInput,
    canonicalBovResult: dallasResult,
    canonicalMarket: dallasResult.canonicalMarket,
    isExample: false,
    financialsConfirmed: true,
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
    waterAuditAddressKey: '2100 Ross Ave, Dallas, TX 75201',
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

  assert.equal(payload.packetReady, true);
  assert.equal(payload.waterAuditIncluded, true);
  const bytes = generateUnderwritingPacketPdfBytes(payload);
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 3_500, `Expected substantial 3-page PDF, got ${bytes.length} bytes`);

  const text = decodePdfText(bytes);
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

test('Claim 3 residual: standalone PDF confidence obeys the canonical 96% cap (never 100 reachable)', () => {
  // No BOV result at all -> buildStandaloneConfidence path.
  const empty = buildUnderwritingPdfPayload({});
  assert.ok(
    empty.explainableConfidence.scorePct <= 96,
    `standalone scorePct must be capped at 96, got ${empty.explainableConfidence.scorePct}`
  );
  assert.equal(empty.explainableConfidence.maxReachablePct, 96);
});

test('Claim 3 residual: standalone confidence cannot show its top (High) rating while water bills are unverified', () => {
  // Packet-ready standalone payload (bovInput only, NO bovResult, NO water audit):
  // water bills are a missing verification item, so the tier must not be High.
  const bovInputOnly = {
    ...createBlankBovInputForAddress('160 W 144th St, Riverdale, IL 60827'),
    underwritingMode: 'business_only' as const,
    dealStructure: 'business_only' as const,
    annualGrossRevenue: 232_000,
    sellerReportedSde: 76_600,
    sdeRentBasis: 'after_rent' as const,
    annualRent: 60_000,
    financialsConfirmed: true,
  };
  const payload = buildUnderwritingPdfPayload({
    propertyAddress: bovInputOnly.locationQuery,
    bovInput: bovInputOnly,
    pricing: { verifiedAnnualSde: 76_600 },
    isExample: false,
    financialsConfirmed: true,
  });
  assert.equal(payload.packetReady, true);
  assert.equal(payload.waterAuditIncluded, false);
  assert.ok(
    payload.explainableConfidence.whatWouldMakeThisStronger.some(
      (m) => m.id === 'water_bills'
    ),
    'water bills must be listed as a missing verification item'
  );
  assert.notEqual(
    payload.explainableConfidence.tierLabel,
    'High',
    `unverified water bills must not produce the top rating, got ${payload.explainableConfidence.scorePct}% (${payload.explainableConfidence.tierLabel})`
  );
  assert.ok(payload.explainableConfidence.scorePct <= 96);
  assert.equal(payload.explainableConfidence.maxReachablePct, 96);
});

test('Claim 3 residual: no "(100% confidence)" string remains in any confidence surface (source guard)', () => {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    '..'
  );
  for (const rel of [
    'src/lib/pdfExport.ts',
    'src/lib/bovPdfExport.ts',
    'src/engines/consultant-dossier-engine.ts',
  ]) {
    const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.ok(
      !src.includes('(100% confidence)'),
      `${rel} must not claim 100% confidence — the digital maximum is 96%`
    );
    assert.ok(
      !src.includes('maxReachablePct: 100'),
      `${rel} must not declare 100% reachable`
    );
  }
});
