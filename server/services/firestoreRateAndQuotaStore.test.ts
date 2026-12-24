import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FirestoreRateAndQuotaStore,
  type FirestoreRestValue,
  type PersistentQuotaBackend,
} from './firestoreRateAndQuotaStore.ts';

function createMockFirestoreBackend(): PersistentQuotaBackend {
  const db = new Map<string, Record<string, FirestoreRestValue>>();
  return {
    async getDocument(collection, docId) {
      return db.get(`${collection}/${docId}`) ?? null;
    },
    async upsertDocument(collection, docId, fields, options) {
      const key = `${collection}/${docId}`;
      if (options?.mustNotExist && db.has(key)) {
        return { ok: false, alreadyExists: true, status: 409 };
      }
      db.set(key, fields);
      return { ok: true, status: 200 };
    },
  };
}

test('rate limit buckets persist across server restarts (new store instances sharing Firestore backend)', async () => {
  const backend = createMockFirestoreBackend();
  let now = Date.UTC(2026, 11, 1, 12, 0, 0);

  const instanceA = new FirestoreRateAndQuotaStore({ backend, nowMs: () => now });
  const r1 = await instanceA.checkRateLimit({ scope: 'post_api:/api/test', identifier: 'ip1', limit: 2, windowMs: 60_000 });
  const r2 = await instanceA.checkRateLimit({ scope: 'post_api:/api/test', identifier: 'ip1', limit: 2, windowMs: 60_000 });
  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);

  // Simulate server restart: fresh store instance with empty local memory
  const instanceB = new FirestoreRateAndQuotaStore({ backend, nowMs: () => now });
  const r3 = await instanceB.checkRateLimit({ scope: 'post_api:/api/test', identifier: 'ip1', limit: 2, windowMs: 60_000 });
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSec >= 1);

  // After window expires, requests are allowed again
  now += 61_000;
  const r4 = await instanceB.checkRateLimit({ scope: 'post_api:/api/test', identifier: 'ip1', limit: 2, windowMs: 60_000 });
  assert.equal(r4.allowed, true);
  assert.equal(r4.count, 1);
});

test('CLEANBI IP and Email free grade quotas survive server restarts monotonically', async () => {
  const backend = createMockFirestoreBackend();
  const instanceA = new FirestoreRateAndQuotaStore({ backend });

  const c1 = await instanceA.incrementIpAnonymousCount('iphash_abc');
  assert.equal(c1, 1);
  await instanceA.upsertEmailQuota('Buyer@Example.com', {
    gradesUsed: 2,
    addresses: ['2100 Ross Ave, Dallas, TX'],
    unlockedAt: 1700000000000,
  });

  // Fresh instance after restart
  const instanceB = new FirestoreRateAndQuotaStore({ backend });
  assert.equal(await instanceB.getIpAnonymousCount('iphash_abc'), 1);
  const emailRec = await instanceB.getEmailQuota('buyer@example.com');
  assert.ok(emailRec);
  assert.equal(emailRec.gradesUsed, 2);
  assert.deepEqual(emailRec.addresses, ['2100 Ross Ave, Dallas, TX']);
});

test('claimStripeWebhookKey atomically prevents duplicate webhook processing across server restarts', async () => {
  const backend = createMockFirestoreBackend();
  const instanceA = new FirestoreRateAndQuotaStore({ backend });
  const instanceB = new FirestoreRateAndQuotaStore({ backend });

  const first = await instanceA.claimStripeWebhookKey('evt_123456', 'checkout.session.completed');
  assert.equal(first.claimed, true);
  assert.equal(first.status, 'processing');

  // Second instance simulating concurrent replica receives the same event while processing
  const second = await instanceB.claimStripeWebhookKey('evt_123456', 'checkout.session.completed');
  assert.equal(second.claimed, false);
  assert.equal(second.status, 'processing');
});

test('Stripe webhook claim releases on failure for retry, reclaims stale processing (>5m), and locks forever once fulfilled', async () => {
  const backend = createMockFirestoreBackend();
  let now = Date.UTC(2026, 11, 23, 12, 0, 0);
  const instanceA = new FirestoreRateAndQuotaStore({ backend, nowMs: () => now });
  const instanceB = new FirestoreRateAndQuotaStore({ backend, nowMs: () => now });

  // 1. Claim -> processing -> fail -> retry succeeds
  const c1 = await instanceA.claimStripeWebhookKey('cs_retry_1', 'checkout.session.completed');
  assert.equal(c1.claimed, true);
  await instanceA.failStripeWebhookKey('cs_retry_1', 'checkout.session.completed', 'Transient Firestore timeout');

  const retryClaim = await instanceB.claimStripeWebhookKey('cs_retry_1', 'checkout.session.completed');
  assert.equal(retryClaim.claimed, true);
  assert.equal(retryClaim.reclaimed, true);

  // 2. Complete -> fulfilled -> never reclaimable even after 10 minutes
  await instanceB.completeStripeWebhookKey('cs_retry_1', 'checkout.session.completed');
  now += 10 * 60 * 1000;
  const afterFulfill = await instanceA.claimStripeWebhookKey('cs_retry_1', 'checkout.session.completed');
  assert.equal(afterFulfill.claimed, false);
  assert.equal(afterFulfill.status, 'fulfilled');

  // 3. Stale processing (>5 min) is reclaimable by another instance
  const staleStart = await instanceA.claimStripeWebhookKey('cs_stale_1', 'checkout.session.completed');
  assert.equal(staleStart.claimed, true);
  now += 60 * 1000; // 1 min -> still locked
  assert.equal((await instanceB.claimStripeWebhookKey('cs_stale_1', 'checkout.session.completed')).claimed, false);
  now += 5 * 60 * 1000; // 6 min -> stale, reclaimable!
  const reclaimed = await instanceB.claimStripeWebhookKey('cs_stale_1', 'checkout.session.completed');
  assert.equal(reclaimed.claimed, true);
  assert.equal(reclaimed.reclaimed, true);
});

test('rate limit count does not reset to zero when Firestore reads fail mid-window', async () => {
  let readsFail = false;
  const backend: PersistentQuotaBackend = {
    async getDocument() {
      return null; // doc missing or read outage: both surface as null
    },
    async upsertDocument() {
      return { ok: !readsFail, status: readsFail ? 500 : 200 };
    },
  };
  const store = new FirestoreRateAndQuotaStore({ backend });
  const first = await store.checkRateLimit({ scope: 'post_api:/api/x', identifier: 'ip9', limit: 2, windowMs: 60_000 });
  assert.equal(first.allowed, true);
  readsFail = true;
  const second = await store.checkRateLimit({ scope: 'post_api:/api/x', identifier: 'ip9', limit: 2, windowMs: 60_000 });
  assert.equal(second.allowed, true);
  assert.equal(second.count, 2);
  const third = await store.checkRateLimit({ scope: 'post_api:/api/x', identifier: 'ip9', limit: 2, windowMs: 60_000 });
  assert.equal(third.allowed, false);
});
