import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { createDiagnosticsRouter } from './diagnostics.ts';
import { CostGuardService } from '../services/costGuardService.ts';
import {
  FirestoreRateAndQuotaStore,
  type FirestoreRestValue,
  type PersistentQuotaBackend,
} from '../services/firestoreRateAndQuotaStore.ts';

function createMemoryBackend(): PersistentQuotaBackend {
  const store = new Map<string, Record<string, FirestoreRestValue>>();
  return {
    async getDocument(collection, docId) {
      return store.get(`${collection}/${docId}`) ?? null;
    },
    async upsertDocument(collection, docId, fields) {
      store.set(`${collection}/${docId}`, fields);
      return { ok: true, status: 200 };
    },
  };
}

async function withServer(
  router: express.Router,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use('/api/diagnostics', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('Diagnostics AI endpoints require sign-in (returning free catalog codes on /symptom) and enforce daily user + global caps', async () => {
  const quotaStore = new FirestoreRateAndQuotaStore({ backend: createMemoryBackend() });
  const costGuard = new CostGuardService({
    quotaStore,
    limits: {
      dailyUserDiagnosticsCap: 1,
      dailyMaxGeminiDiagnostics: 2,
    },
  });

  const router = createDiagnosticsRouter({
    costGuard,
    verifyUser: async (req) => {
      const auth = req.headers.authorization || '';
      if (auth === 'Bearer valid_user_1') {
        return {
          ok: true,
          user: {
            uid: 'uid_user_1',
            email: 'operator@example.com',
            emailVerified: true,
            idToken: 'valid_user_1',
          },
        };
      }
      if (auth === 'Bearer valid_admin') {
        return {
          ok: true,
          user: {
            uid: 'uid_admin',
            email: 'admin@example.com',
            emailVerified: true,
            idToken: 'valid_admin',
          },
        };
      }
      return { ok: false, status: 401, error: 'Missing token' };
    },
    resolveOptionalAdmin: async (req) => ({
      isAdmin: req.headers.authorization === 'Bearer valid_admin',
      email: req.headers.authorization === 'Bearer valid_admin' ? 'admin@example.com' : null,
    }),
    analyzeSymptomFn: async () => ({
      headline: 'Check drain valve and coin trap',
      severity: 'high',
      summary: 'Inspect drain path and resistance across drain solenoid.',
      likelyErrorCodes: ['E:dr'],
      diagnosticSteps: [],
      likelyParts: [],
      safetyWarnings: ['Disconnect power first'],
      matchedCatalogCodes: [],
    }),
  });

  await withServer(router, async (baseUrl) => {
    // 1. Unauthenticated caller receives HTTP 401 + requiresAuth + free deterministic catalog matches
    const unauthResp = await fetch(`${baseUrl}/api/diagnostics/symptom`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symptom: 'Speed Queen washer will not drain and shows E:dr error',
        manufacturer: 'Speed Queen',
      }),
    });
    assert.equal(unauthResp.status, 401);
    const unauthJson = (await unauthResp.json()) as {
      ok: boolean;
      requiresAuth?: boolean;
      matchedCatalogCodes?: unknown[];
    };
    assert.equal(unauthJson.ok, false);
    assert.equal(unauthJson.requiresAuth, true);
    assert.ok(Array.isArray(unauthJson.matchedCatalogCodes) && unauthJson.matchedCatalogCodes.length > 0);

    // 2. Signed-in user succeeds and gets quota metadata
    const okResp = await fetch(`${baseUrl}/api/diagnostics/symptom`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_1',
      },
      body: JSON.stringify({
        symptom: 'Speed Queen washer will not drain',
        manufacturer: 'Speed Queen',
      }),
    });
    assert.equal(okResp.status, 200);
    const okJson = (await okResp.json()) as {
      ok: boolean;
      quota?: { usedToday: number; dailyLimit: number; remainingToday: number };
    };
    assert.equal(okJson.ok, true);
    assert.equal(okJson.quota?.usedToday, 1);
    assert.equal(okJson.quota?.dailyLimit, 1);
    assert.equal(okJson.quota?.remainingToday, 0);

    // 3. Same user hits per-user daily cap (HTTP 429)
    const userCapResp = await fetch(`${baseUrl}/api/diagnostics/symptom`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_user_1',
      },
      body: JSON.stringify({
        symptom: 'Dryer has no heat',
      }),
    });
    assert.equal(userCapResp.status, 429);
    const userCapJson = (await userCapResp.json()) as { capReached?: string };
    assert.equal(userCapJson.capReached, 'user');

    // 4. Admin bypasses user cap for global slot #2, then global cap blocks slot #3
    const adminOk = await fetch(`${baseUrl}/api/diagnostics/symptom`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_admin',
      },
      body: JSON.stringify({ symptom: 'Washer door latch error' }),
    });
    assert.equal(adminOk.status, 200);

    const globalCapResp = await fetch(`${baseUrl}/api/diagnostics/symptom`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_admin',
      },
      body: JSON.stringify({ symptom: 'Washer door latch error' }),
    });
    assert.equal(globalCapResp.status, 429);
    const globalCapJson = (await globalCapResp.json()) as { capReached?: string };
    assert.equal(globalCapJson.capReached, 'global');
  });
});
