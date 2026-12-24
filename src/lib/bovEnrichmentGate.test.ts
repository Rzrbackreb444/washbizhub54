/**
 * Settle-gate predicate (interim-figure flicker fix).
 *
 * While the silent enrichment lookup for the current address is in flight,
 * the calculator's benchmark-only result is provisional (Test B: $217,000 /
 * 4.35x pre-settle vs $220,000 / 4.40x settled) and must never render, sync,
 * export, or log as final. These tests pin exactly when the gate is up.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isBovEnrichmentPending } from './bovEnrichmentGate';

const ADDR = '1306 Ocean Ave, San Francisco, CA';
const KEY = '1306 ocean ave, san francisco, ca';

test('no address or too-short address never gates (no lookup will run)', () => {
  assert.equal(isBovEnrichmentPending({ locationQuery: '', hasMatchedEnrichment: false, settledAddressKey: '' }), false);
  assert.equal(isBovEnrichmentPending({ locationQuery: '130', hasMatchedEnrichment: false, settledAddressKey: '' }), false);
});

test('address with no matched enrichment and no completed attempt is pending', () => {
  assert.equal(isBovEnrichmentPending({ locationQuery: ADDR, hasMatchedEnrichment: false, settledAddressKey: '' }), true);
});

test('matched enrichment settles immediately', () => {
  assert.equal(isBovEnrichmentPending({ locationQuery: ADDR, hasMatchedEnrichment: true, settledAddressKey: '' }), false);
});

test('a completed attempt for this address settles on the benchmark fallback', () => {
  assert.equal(isBovEnrichmentPending({ locationQuery: ADDR, hasMatchedEnrichment: false, settledAddressKey: KEY }), false);
});

test('a completed attempt for a DIFFERENT address does not settle the current one', () => {
  assert.equal(
    isBovEnrichmentPending({ locationQuery: ADDR, hasMatchedEnrichment: false, settledAddressKey: '2100 ross ave, dallas, tx' }),
    true
  );
});

test('address key matching is case/whitespace-insensitive (mirrors normalizeBovAddressKey)', () => {
  assert.equal(
    isBovEnrichmentPending({ locationQuery: '  1306 Ocean Ave,   San Francisco, CA ', hasMatchedEnrichment: false, settledAddressKey: KEY }),
    false
  );
});
