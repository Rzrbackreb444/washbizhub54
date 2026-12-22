import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGrandStageAnalyticsPayload,
  buildGrandStageIntakeUrl,
  GRAND_STAGE_INTAKE_BASE_URL,
  GRAND_STAGE_INTAKE_STORAGE_KEY,
  normalizeCleanbiValue,
  normalizeLeaseBucket,
  readGrandStageIntakeSnapshot,
  resolveGrandStageIntakeCopy,
  saveGrandStageIntakeSnapshot,
  shouldShowDealAnalyzerIntake,
  shouldShowServiceGuyIntake,
} from './buildGrandStageIntakeUrl.ts';

test('buildGrandStageIntakeUrl preserves official base params and encodes valid context params', () => {
  const url = buildGrandStageIntakeUrl({
    source: 'valuation',
    address: '1420 Oak Lawn Ave, Dallas, TX',
    rev: 360000.4,
    sde: 118400.6,
    cleanbi: 84,
    lease: '10_15',
    dscr: 1.423,
  });

  const parsed = new URL(url);
  assert.equal(parsed.origin, new URL(GRAND_STAGE_INTAKE_BASE_URL).origin);
  assert.equal(parsed.searchParams.get('b'), 'Nick Kremers');
  assert.equal(parsed.searchParams.get('source'), 'valuation');
  assert.equal(parsed.searchParams.get('address'), '1420 Oak Lawn Ave, Dallas, TX');
  assert.equal(parsed.searchParams.get('rev'), '360000');
  assert.equal(parsed.searchParams.get('sde'), '118401');
  assert.equal(parsed.searchParams.get('cleanbi'), '84');
  assert.equal(parsed.searchParams.get('lease'), '10-15');
  assert.equal(parsed.searchParams.get('dscr'), '1.42');
});

test('buildGrandStageIntakeUrl strips undefined, empty, NaN, Infinity, and negative values safely', () => {
  const url = buildGrandStageIntakeUrl({
    source: 'utility_audit',
    address: '   ',
    rev: Number.NaN,
    sde: -500,
    cleanbi: Number.POSITIVE_INFINITY,
    lease: '',
    dscr: 'not-a-number',
  });

  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('source'), 'utility_audit');
  assert.equal(parsed.searchParams.has('address'), false);
  assert.equal(parsed.searchParams.has('rev'), false);
  assert.equal(parsed.searchParams.has('sde'), false);
  assert.equal(parsed.searchParams.has('cleanbi'), false);
  assert.equal(parsed.searchParams.has('lease'), false);
  assert.equal(parsed.searchParams.has('dscr'), false);
});

test('buildGrandStageIntakeUrl fails safe on malformed baseUrl without throwing', () => {
  const url = buildGrandStageIntakeUrl({
    source: 'comp_card',
    baseUrl: 'javascript:alert(1)',
    cleanbi: 'A',
  });

  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'https:');
  assert.equal(parsed.origin, new URL(GRAND_STAGE_INTAKE_BASE_URL).origin);
  assert.equal(parsed.searchParams.get('cleanbi'), 'A');
});

test('buildGrandStageAnalyticsPayload strictly scrubs PII (address, rev, sde, dscr)', () => {
  const payload = buildGrandStageAnalyticsPayload({
    source: 'valuation',
    address: '999 Private Street, Austin, TX 78701',
    rev: 420000,
    sde: 145000,
    cleanbi: 88,
    lease: 'under_7',
    dscr: 1.18,
  });

  const keys = Object.keys(payload);
  assert.deepEqual(keys.sort(), ['cleanbi', 'lease', 'source']);
  assert.equal(payload.source, 'valuation');
  assert.equal(payload.cleanbi, '88');
  assert.equal(payload.lease, '<7');
  assert.equal('address' in payload, false);
  assert.equal('rev' in payload, false);
  assert.equal('sde' in payload, false);
  assert.equal('dscr' in payload, false);
});

test('sessionStorage context snapshot saves and hydrates cleanly', () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;

  (globalThis as { window?: unknown }).window = {
    sessionStorage: {
      setItem: (k: string, v: string) => store.set(k, v),
      getItem: (k: string) => store.get(k) ?? null,
    },
  };

  try {
    const saved = saveGrandStageIntakeSnapshot({
      source: 'valuation_flags',
      address: '2150 Main St, Phoenix, AZ',
      rev: 310000,
      sde: 98000,
      cleanbi: 76,
      lease: '7_10',
      dscr: 1.31,
    });
    assert.equal(saved, true);
    assert(store.has(GRAND_STAGE_INTAKE_STORAGE_KEY));

    const hydrated = readGrandStageIntakeSnapshot();
    assert(hydrated !== null);
    assert.equal(hydrated.source, 'valuation_flags');
    assert.equal(hydrated.address, '2150 Main St, Phoenix, AZ');
    assert.equal(hydrated.rev, 310000);
    assert.equal(hydrated.sde, 98000);
    assert.equal(hydrated.cleanbi, '76');
    assert.equal(hydrated.lease, '7-10');
    assert.equal(hydrated.dscr, 1.31);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('resolveGrandStageIntakeCopy matches exact dynamic copy matrix without pushy brokerage phrasing', () => {
  const cases = [
    {
      params: { source: 'valuation' as const, lease: '<7', dscr: 1.4 },
      expected: 'Lease/DSCR may shrink buyer pool — review exit options confidentially →',
    },
    {
      params: { source: 'valuation' as const, lease: '10_15', dscr: 1.12 },
      expected: 'Lease/DSCR may shrink buyer pool — review exit options confidentially →',
    },
    {
      params: { source: 'valuation' as const, lease: '10_15', cleanbi: 82, dscr: 1.38 },
      expected: 'Want a confidential market check with Grand Stage Exits? →',
    },
    {
      params: { source: 'valuation_fixes' as const },
      expected: 'Sell as-is or fix first? Get a confidential take from Grand Stage Exits →',
    },
    {
      params: { source: 'valuation_flags' as const },
      expected: 'Not sure how buyers will discount these flags? Review confidentially →',
    },
    {
      params: { source: 'utility_audit' as const },
      expected: 'Thinking about an exit in the next 6–18 months? Quiet market check →',
    },
    {
      params: { source: 'service_guy' as const },
      expected: 'Time to retool or exit? Quietly check store value →',
    },
    {
      params: { source: 'deal_analyzer' as const, dscr: 1.08, cleanbi: 'C' },
      expected: 'Looking for SBA-ready deals instead? Check off-market inventory →',
    },
    {
      params: { source: 'comp_card' as const },
      expected: 'Own a store like this? Confidential valuation check →',
    },
  ];

  for (const tc of cases) {
    const copy = resolveGrandStageIntakeCopy(tc.params);
    assert.equal(copy, tc.expected);
    assert.equal(/list your store/i.test(copy), false);
    assert.equal(/hire a broker/i.test(copy), false);
  }
});

test('normalizers and conditional visibility gates for Deal Analyzer and Service Guy AI', () => {
  assert.equal(normalizeLeaseBucket('under_7'), '<7');
  assert.equal(normalizeLeaseBucket(5), '<7');
  assert.equal(normalizeLeaseBucket('15_plus'), '15+');
  assert.equal(normalizeCleanbiValue('b'), 'B');
  assert.equal(normalizeCleanbiValue(75.4), '75');

  assert.equal(shouldShowDealAnalyzerIntake({ dscr: 1.18, cleanbi: 'A' }), true);
  assert.equal(shouldShowDealAnalyzerIntake({ dscr: 1.45, cleanbi: 'C' }), true);
  assert.equal(shouldShowDealAnalyzerIntake({ dscr: 1.45, cleanbi: 84 }), false);

  assert.equal(shouldShowServiceGuyIntake({ repairCostUsd: 600, repairToFmvPercent: 18, verdict: 'repair' }), false);
  assert.equal(shouldShowServiceGuyIntake({ repairCostUsd: 2800, repairToFmvPercent: 30, verdict: 'borderline' }), true);
  assert.equal(shouldShowServiceGuyIntake({ repairCostUsd: 900, repairToFmvPercent: 55, verdict: 'replace' }), true);
  assert.equal(shouldShowServiceGuyIntake({ agingUnitCount: 2, repairCostUsd: 400 }), true);
});
