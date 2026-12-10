import assert from 'node:assert/strict';
import test from 'node:test';
import type { CleanbiLiveLookupResponse } from '../cleanbi-maps.ts';
import {
  FirestoreRateAndQuotaStore,
  type FirestoreRestValue,
  type PersistentQuotaBackend,
} from './firestoreRateAndQuotaStore.ts';
import {
  CleanbiAddressCacheStore,
  CostGuardService,
  computeCleanbiCacheDocId,
  fromFirestoreValue,
  normalizeCleanbiCacheAddress,
  toFirestoreValue,
} from './costGuardService.ts';

function createMockBackend(): PersistentQuotaBackend {
  const store = new Map<string, Record<string, FirestoreRestValue>>();
  return {
    async getDocument(collection, docId) {
      return store.get(`${collection}/${docId}`) ?? null;
    },
    async upsertDocument(collection, docId, fields, options) {
      const key = `${collection}/${docId}`;
      if (options?.mustNotExist && store.has(key)) {
        return { ok: false, alreadyExists: true, status: 409 };
      }
      store.set(key, fields);
      return { ok: true, status: 200 };
    },
  };
}

function makeLiveCleanbiResult(formattedAddress: string): CleanbiLiveLookupResponse {
  return {
    enrichmentMode: 'live_google_maps',
    statusMessage: 'Live Google Maps + Census enrichment complete.',
    formattedAddress,
    coordinates: { lat: 32.7876, lng: -96.7985 },
    radiusCounts: { within1Mile: 2, within3Miles: 6, within5Miles: 11 },
    competitors: [
      {
        placeId: 'place_1',
        name: 'Metro Coin Laundry',
        formattedAddress: '2200 Ross Ave, Dallas, TX 75201',
        distanceMiles: 0.4,
        rating: 4.3,
        userRatingCount: 118,
        businessStatus: 'OPERATIONAL',
        lat: 32.789,
        lng: -96.797,
      },
    ],
    gradeResult: {
      address: formattedAddress,
      grade: 'A-',
      score: 86,
      tierLabel: 'Strong Acquisition Target',
      summary: 'High renter density with manageable 3-mile saturation.',
      highlights: ['64% renter share', '2 competitors within 1 mile'],
      riskFlags: ['Verify lease NNN pass-throughs'],
      subScores: {
        demographics: 88,
        competition: 84,
        accessibility: 85,
        growth: 87,
      },
    } as unknown as CleanbiLiveLookupResponse['gradeResult'],
    censusDemographics: null,
    liveSources: { googleMaps: true, censusAcs: true },
  };
}

test('toFirestoreValue / fromFirestoreValue round-trips nested native Maps, Arrays, numbers, booleans, and nulls without JSON strings', () => {
  const sample = makeLiveCleanbiResult('2100 Ross Ave, Dallas, TX 75201');
  const encoded = toFirestoreValue(sample);
  assert.ok(encoded.mapValue, 'Payload must encode as a native Firestore mapValue');
  assert.equal(encoded.stringValue, undefined, 'Payload must never be serialized as a JSON string');
  const decoded = fromFirestoreValue(encoded);
  assert.deepEqual(decoded, sample);
});

test('CleanbiAddressCacheStore persists live Google Maps lookups across server restarts, honors TTL, and ignores fallback responses', async () => {
  const backend = createMockBackend();
  let now = Date.UTC(2026, 11, 4, 10, 0, 0);

  const cacheA = new CleanbiAddressCacheStore({ backend, ttlDays: 14, nowMs: () => now });
  const liveResult = makeLiveCleanbiResult('2100 Ross Ave, Dallas, TX 75201');

  // 1. Never cache fallback/error payloads
  const fallbackSaved = await cacheA.set('2100 Ross Ave, Dallas, TX', {
    ...liveResult,
    enrichmentMode: 'fallback_api_error',
  });
  assert.equal(fallbackSaved, false);
  assert.equal(await cacheA.get('2100 Ross Ave, Dallas, TX'), null);

  // 2. Cache live Google Maps result
  const saved = await cacheA.set('  2100   Ross Ave, Dallas, TX  ', liveResult);
  assert.equal(saved, true);

  // Memory hit on normalized variation
  const memHit = await cacheA.get('2100 ross ave, dallas, tx');
  assert.ok(memHit);
  assert.equal(memHit.source, 'memory');
  assert.equal(memHit.payload.formattedAddress, '2100 Ross Ave, Dallas, TX 75201');

  // 3. Simulate server restart (fresh instance reads from Firestore backend)
  const cacheB = new CleanbiAddressCacheStore({ backend, ttlDays: 14, nowMs: () => now });
  const fsHit = await cacheB.get('2100 Ross Ave, Dallas, TX 75201');
  assert.ok(fsHit);
  assert.equal(fsHit.source, 'firestore');
  assert.equal(fsHit.payload.competitors.length, 1);

  // Doc ID matches strict firestore.rules regex `^cc_[a-f0-9]{40}$`
  const docId = computeCleanbiCacheDocId(normalizeCleanbiCacheAddress('2100 Ross Ave, Dallas, TX'));
  assert.match(docId, /^cc_[a-f0-9]{40}$/);

  // 4. Expires cleanly after 14 days
  now += 15 * 24 * 60 * 60 * 1000;
  assert.equal(await cacheB.get('2100 Ross Ave, Dallas, TX 75201'), null);
});

test('CostGuardService enforces persistent daily Maps, Gemini Diagnostics (user + global), and Video caps across restarts', async () => {
  const backend = createMockBackend();
  let now = Date.UTC(2026, 11, 4, 14, 0, 0);

  const quotaA = new FirestoreRateAndQuotaStore({ backend, nowMs: () => now });
  const guardA = new CostGuardService({
    quotaStore: quotaA,
    nowMs: () => now,
    limits: {
      dailyMaxMapsLookups: 2,
      dailyMaxGeminiDiagnostics: 3,
      dailyUserDiagnosticsCap: 2,
      dailyMaxGeminiVideo: 1,
    },
  });

  // Maps daily cap = 2
  assert.equal((await guardA.consumeDailyMapsLookup()).allowed, true);
  assert.equal((await guardA.consumeDailyMapsLookup()).allowed, true);
  assert.equal((await guardA.consumeDailyMapsLookup()).allowed, false);

  // Diagnostics user cap = 2, global cap = 3
  const u1a = await guardA.consumeDailyGeminiDiagnostics({ uid: 'user_1', bypassUserCap: false });
  assert.equal(u1a.allowed, true);
  const u1b = await guardA.consumeDailyGeminiDiagnostics({ uid: 'user_1', bypassUserCap: false });
  assert.equal(u1b.allowed, true);
  const u1c = await guardA.consumeDailyGeminiDiagnostics({ uid: 'user_1', bypassUserCap: false });
  assert.equal(u1c.allowed, false);
  if (!u1c.allowed) assert.equal(u1c.reason, 'user_daily_cap');

  // Another user hits the 3rd global slot, then admin is blocked by global cap
  const u2a = await guardA.consumeDailyGeminiDiagnostics({ uid: 'user_2', bypassUserCap: false });
  assert.equal(u2a.allowed, true);
  const adminBlocked = await guardA.consumeDailyGeminiDiagnostics({
    uid: 'admin_1',
    bypassUserCap: true,
  });
  assert.equal(adminBlocked.allowed, false);
  if (!adminBlocked.allowed) assert.equal(adminBlocked.reason, 'global_daily_cap');

  // Video cap = 1
  assert.equal((await guardA.consumeDailyGeminiVideo()).allowed, true);
  assert.equal((await guardA.consumeDailyGeminiVideo()).allowed, false);

  // Simulate server restart and check admin summary reflects persisted counts
  const quotaB = new FirestoreRateAndQuotaStore({ backend, nowMs: () => now });
  const guardB = new CostGuardService({
    quotaStore: quotaB,
    nowMs: () => now,
    limits: {
      dailyMaxMapsLookups: 2,
      dailyMaxGeminiDiagnostics: 3,
      dailyUserDiagnosticsCap: 2,
      dailyMaxGeminiVideo: 1,
    },
  });
  guardB.recordCleanbiCacheHit();
  const summary = await guardB.getDailySummary();
  assert.equal(summary.usageToday.freshMapsLookups, 2);
  assert.equal(summary.usageToday.cachedMapsHits, 1);
  assert.equal(summary.usageToday.geminiDiagnostics, 3);
  assert.equal(summary.usageToday.geminiVideoGenerations, 1);
  assert.ok(summary.estimatedSpendTodayUsd.savedByCacheUsd > 0);

  // Next UTC day resets all daily caps cleanly
  now += 24 * 60 * 60 * 1000;
  assert.equal((await guardB.consumeDailyMapsLookup()).allowed, true);
});
