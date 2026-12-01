import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeQueryText,
  sanitizeQueryPrice,
  mapFundingQueryType,
  parseFundingQueryParams,
  buildFundingDeepLink,
} from './fundingPrefill';

test('parseFundingQueryParams cleanly hydrates valid acquisition and equipment deep-links', () => {
  const acq = parseFundingQueryParams(
    '?address=2100+Ross+Ave%2C+Dallas%2C+TX+75201&price=450000&type=acquisition'
  );
  assert.equal(acq.hasPrefill, true);
  assert.equal(acq.address, '2100 Ross Ave, Dallas, TX 75201');
  assert.equal(acq.price, 450_000);
  assert.equal(acq.purpose, 'Acquisition');
  assert.equal(acq.partnerTag, 'SBA 7(a) Acquisition Match');

  const equip = parseFundingQueryParams(
    '?address=1400+Oak+Blvd%2C+Houston%2C+TX&price=$175,000&type=equipment'
  );
  assert.equal(equip.hasPrefill, true);
  assert.equal(equip.address, '1400 Oak Blvd, Houston, TX');
  assert.equal(equip.price, 175_000);
  assert.equal(equip.purpose, 'Equipment');
  assert.equal(equip.partnerTag, 'AAdvantage Laundry Systems');
});

test('sanitizeQueryText strips HTML angle brackets, control chars, dangerous URI schemes, and oversized strings', () => {
  assert.equal(
    sanitizeQueryText('<script>alert(1)</script>2100 Main St'),
    'scriptalert(1)/script2100 Main St'
  );
  assert.equal(sanitizeQueryText('javascript:alert(1)'), null);
  assert.equal(sanitizeQueryText('DATA:text/html,evil'), null);
  assert.equal(sanitizeQueryText('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeQueryText('123\u0000\u001FMain St'), '123 Main St');

  const longAddress = 'A'.repeat(350);
  const clamped = sanitizeQueryText(longAddress);
  assert.ok(clamped && clamped.length === 200);
});

test('sanitizeQueryPrice rejects NaN, negative, or script-injected strings and clamps extreme ranges', () => {
  assert.equal(sanitizeQueryPrice('NaN'), null);
  assert.equal(sanitizeQueryPrice('-50000'), null);
  assert.equal(sanitizeQueryPrice('0'), null);
  assert.equal(sanitizeQueryPrice('450000<script>'), null);
  assert.equal(sanitizeQueryPrice('abc123'), null);
  // Clamps below $5,000 up to $5,000 and above $50M down to $50M
  assert.equal(sanitizeQueryPrice('100'), 5_000);
  assert.equal(sanitizeQueryPrice('999000000'), 50_000_000);
});

test('mapFundingQueryType maps known aliases and rejects unknown types', () => {
  assert.equal(mapFundingQueryType('acquisition'), 'Acquisition');
  assert.equal(mapFundingQueryType('sba_7a'), 'Acquisition');
  assert.equal(mapFundingQueryType('equipment'), 'Equipment');
  assert.equal(mapFundingQueryType('dexter'), 'Equipment');
  assert.equal(mapFundingQueryType('retool'), 'Retool');
  assert.equal(mapFundingQueryType('working_capital'), 'Working Capital');
  assert.equal(mapFundingQueryType('unknown_type'), null);
});

test('buildFundingDeepLink constructs safe internal /funding links that round-trip cleanly', () => {
  const href = buildFundingDeepLink({
    address: '2100 Ross Ave, Dallas, TX 75201',
    price: 425_000,
    type: 'acquisition',
  });
  assert.ok(href.startsWith('/funding?'));
  const parsed = parseFundingQueryParams(href.slice('/funding'.length));
  assert.equal(parsed.address, '2100 Ross Ave, Dallas, TX 75201');
  assert.equal(parsed.price, 425_000);
  assert.equal(parsed.purpose, 'Acquisition');
});
