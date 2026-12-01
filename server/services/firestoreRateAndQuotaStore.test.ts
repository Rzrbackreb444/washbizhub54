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

  // Second instance simulating restart or concurrent replica receives the same event
  const second = await instanceB.claimStripeWebhookKey('evt_123456', 'checkout.session.completed');
  assert.equal(second.claimed, false);
});
