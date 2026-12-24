import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createErrorReference,
  formatErrorForDisplay,
  GENERIC_ERROR_MESSAGE,
  resolveErrorDisplay,
} from './errorDisplay.ts';

const FIRESTORE_ERROR = new Error(
  JSON.stringify({
    error: 'Missing or insufficient permissions.',
    operationType: 'list',
    path: 'users/abc123/listings',
  })
);

test('production display never leaks raw error, Firestore path, or operation details', () => {
  const display = resolveErrorDisplay(FIRESTORE_ERROR, true);
  assert.equal(display.message, GENERIC_ERROR_MESSAGE);
  assert.ok(display.reference, 'production display must carry a reference code');
  assert.match(display.reference!, /^WBH-[A-Z0-9]{6}$/);
  for (const leaked of [
    'Missing or insufficient permissions',
    'users/abc123/listings',
    'operationType',
    'Database list failed',
  ]) {
    assert.ok(!display.message.includes(leaked), `production message leaked: ${leaked}`);
    assert.ok(!display.reference!.includes(leaked));
  }
});

test('production display also hides plain raw error messages', () => {
  const display = resolveErrorDisplay(new Error('secret internal stack detail'), true);
  assert.equal(display.message, GENERIC_ERROR_MESSAGE);
  assert.ok(!display.message.includes('secret internal'));
  assert.match(display.reference!, /^WBH-/);
});

test('development display preserves the readable formatted message and has no reference', () => {
  const display = resolveErrorDisplay(FIRESTORE_ERROR, false);
  assert.equal(
    display.message,
    'Database list failed on users/abc123/listings: Missing or insufficient permissions.'
  );
  assert.equal(display.reference, null);
});

test('formatErrorForDisplay passes plain messages through and defaults empty ones', () => {
  assert.equal(formatErrorForDisplay(new Error('plain failure')), 'plain failure');
  assert.equal(
    formatErrorForDisplay(new Error('')),
    'An unexpected application error occurred.'
  );
});

test('error references are well-formed and effectively unique', () => {
  const refs = new Set<string>();
  for (let i = 0; i < 100; i += 1) {
    const ref = createErrorReference();
    assert.match(ref, /^WBH-[A-Z0-9]{6}$/);
    refs.add(ref);
  }
  assert.ok(refs.size >= 95, `expected near-unique references, got ${refs.size}/100`);
});
