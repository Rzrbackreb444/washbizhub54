import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  computeBuyerCrmKpis,
  escapeBuyerCsvCell,
  formatBuyerExportFilename,
  type BuyerLead,
  type CreateBuyerLeadInput,
  type UpdateBuyerLeadInput,
} from '../../shared/schemas/buyerLead.ts';
import {
  BuyerStoreError,
  parseVerifiedBuyerDocToLead,
  type BuyerCrmStore,
} from '../services/buyerCrmStore.ts';
import {
  createBrokerBuyersRouter,
  type AdminTokenVerifier,
} from './brokerBuyers.ts';

function createMemoryStore(initial: BuyerLead[] = []): BuyerCrmStore & { records: BuyerLead[] } {
  const records: BuyerLead[] = initial.map((r) => ({ ...r }));
  let seq = 1;

  return {
    records,
    async list() {
      return [...records].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },
    async getById(id) {
      return records.find((r) => r.id === id) ?? null;
    },
    async create(input: CreateBuyerLeadInput) {
      const now = new Date().toISOString();
      const created: BuyerLead = {
        id: `crm-test-${seq++}`,
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        targetStates: input.targetStates,
        minBudget: input.minBudget,
        maxBudget: input.maxBudget,
        liquidCapital: input.liquidCapital,
        financingType: input.financingType,
        preApproved: input.preApproved,
        experienceLevel: input.experienceLevel,
        timeline: input.timeline,
        stage: input.stage,
        source: input.source,
        criteriaNotes: input.criteriaNotes,
        brokerNotes: input.brokerNotes,
        createdAt: now,
        updatedAt: now,
      };
      records.push(created);
      return created;
    },
    async update(id: string, patch: UpdateBuyerLeadInput) {
      const idx = records.findIndex((r) => r.id === id);
      if (idx === -1) return null;
      const existing = records[idx];
      const merged: BuyerLead = {
        ...existing,
        ...patch,
        updatedAt: new Date(Date.now() + 1000).toISOString(),
      };
      if (
        merged.minBudget !== null &&
        merged.maxBudget !== null &&
        merged.maxBudget < merged.minBudget
      ) {
        throw new BuyerStoreError(
          'Max budget must be greater than or equal to min budget.',
          400
        );
      }
      records[idx] = merged;
      return merged;
    },
    async remove(id: string) {
      const idx = records.findIndex((r) => r.id === id);
      if (idx === -1) return false;
      records.splice(idx, 1);
      return true;
    },
  };
}

async function withTestServer(
  verifyAdmin: AdminTokenVerifier,
  store: BuyerCrmStore,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use('/api/broker/buyers', createBrokerBuyersRouter({ verifyAdmin, store }));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const mockVerifier: AdminTokenVerifier = async (req) => {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token.' };
  }
  const token = auth.slice(7).trim();
  if (token === 'admin-token') {
    return { ok: true, email: 'nick@washbizhub.com', idToken: token };
  }
  return {
    ok: false,
    status: 403,
    error: 'Authenticated account is not an authorized WashBizHub broker admin.',
  };
};

test('Admin auth guard enforces 401 for unauthenticated and 403 for non-admin callers on every route', async () => {
  const store = createMemoryStore();
  await withTestServer(mockVerifier, store, async (base) => {
    const unauthGet = await fetch(`${base}/api/broker/buyers`);
    assert.equal(unauthGet.status, 401);

    const nonAdminGet = await fetch(`${base}/api/broker/buyers`, {
      headers: { Authorization: 'Bearer regular-member-token' },
    });
    assert.equal(nonAdminGet.status, 403);

    const nonAdminPost = await fetch(`${base}/api/broker/buyers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer regular-member-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fullName: 'Sneaky User', email: 'sneaky@example.com' }),
    });
    assert.equal(nonAdminPost.status, 403);

    const nonAdminExport = await fetch(`${base}/api/broker/buyers/export`, {
      headers: { Authorization: 'Bearer regular-member-token' },
    });
    assert.equal(nonAdminExport.status, 403);

    const nonAdminDelete = await fetch(`${base}/api/broker/buyers/crm-test-1`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer regular-member-token' },
    });
    assert.equal(nonAdminDelete.status, 403);
  });
});

test('POST and PATCH enforce strict Zod validation and reject malformed payloads with 400', async () => {
  const store = createMemoryStore();
  await withTestServer(mockVerifier, store, async (base) => {
    // Missing email & empty name
    const badPost1 = await fetch(`${base}/api/broker/buyers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fullName: '', email: 'not-an-email' }),
    });
    assert.equal(badPost1.status, 400);

    // minBudget > maxBudget
    const badPost2 = await fetch(`${base}/api/broker/buyers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Jordan Mercer',
        email: 'jordan@example.com',
        minBudget: 800_000,
        maxBudget: 400_000,
      }),
    });
    assert.equal(badPost2.status, 400);

    // Valid POST
    const okPost = await fetch(`${base}/api/broker/buyers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Jordan Mercer',
        email: 'jordan@example.com',
        phone: '(214) 555-0199',
        targetStates: 'Dallas TX, Fort Worth TX',
        minBudget: 300_000,
        maxBudget: 750_000,
        liquidCapital: 175_000,
        financingType: 'SBA 7(a)',
        preApproved: true,
        experienceLevel: 'Existing Operator',
        timeline: 'Immediate (0-30d)',
        stage: 'Pre-Qualified',
        source: 'Facebook Group',
        criteriaNotes: 'Looking for 3,000 sq ft high-spin Dexter store.',
        brokerNotes: 'Verified Chase POF letter.',
      }),
    });
    assert.equal(okPost.status, 201);
    const createdBody = (await okPost.json()) as { buyer: BuyerLead };
    assert.equal(createdBody.buyer.fullName, 'Jordan Mercer');
    assert.deepEqual(createdBody.buyer.targetStates, ['Dallas TX', 'Fort Worth TX']);

    // Empty PATCH rejected with 400
    const emptyPatch = await fetch(`${base}/api/broker/buyers/${createdBody.buyer.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(emptyPatch.status, 400);

    // Invalid stage enum rejected with 400
    const badStagePatch = await fetch(`${base}/api/broker/buyers/${createdBody.buyer.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stage: 'InvalidStage' }),
    });
    assert.equal(badStagePatch.status, 400);

    // Valid inline stage PATCH updates stage & updatedAt
    const okPatch = await fetch(`${base}/api/broker/buyers/${createdBody.buyer.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stage: 'Under LOI', brokerNotes: 'Submitted LOI at $620k.' }),
    });
    assert.equal(okPatch.status, 200);
    const updatedBody = (await okPatch.json()) as { buyer: BuyerLead };
    assert.equal(updatedBody.buyer.stage, 'Under LOI');
    assert.equal(updatedBody.buyer.brokerNotes, 'Submitted LOI at $620k.');
  });
});

test('DELETE returns 404 when buyer does not exist and 200 when deleted', async () => {
  const store = createMemoryStore();
  await withTestServer(mockVerifier, store, async (base) => {
    const missing = await fetch(`${base}/api/broker/buyers/nonexistent-id`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(missing.status, 404);

    const createdResp = await fetch(`${base}/api/broker/buyers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Alex Rivera',
        email: 'alex@example.com',
      }),
    });
    const { buyer } = (await createdResp.json()) as { buyer: BuyerLead };

    const deleted = await fetch(`${base}/api/broker/buyers/${buyer.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(deleted.status, 200);

    const secondDelete = await fetch(`${base}/api/broker/buyers/${buyer.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(secondDelete.status, 404);
  });
});

test('GET /export escapes RFC-4180 quotes, commas, newlines, and spreadsheet formulas cleanly', async () => {
  const store = createMemoryStore([
    {
      id: 'crm-csv-1',
      fullName: 'Morgan "Mo" Vance, Jr.',
      email: 'mo@example.com',
      phone: '+1-555-0100',
      targetStates: ['Austin, TX', 'San Antonio, TX'],
      minBudget: 400_000,
      maxBudget: 900_000,
      liquidCapital: 220_000,
      financingType: 'SBA 7(a)',
      preApproved: true,
      experienceLevel: 'Multi-Store / Investor',
      timeline: 'Immediate (0-30d)',
      stage: 'NDA Signed',
      source: 'Website Intake',
      criteriaNotes: 'Line 1\nLine 2 with "quotes", commas',
      brokerNotes: '=HYPERLINK("http://evil.example","click")',
      createdAt: '2026-11-28T12:00:00.000Z',
      updatedAt: '2026-11-28T14:00:00.000Z',
    },
  ]);

  assert.equal(escapeBuyerCsvCell('plain'), 'plain');
  assert.equal(escapeBuyerCsvCell('a,b'), '"a,b"');
  assert.equal(escapeBuyerCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeBuyerCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(formatBuyerExportFilename(new Date('2026-11-29T10:00:00Z')), 'washbizhub-buyers-2026-11-29.csv');

  await withTestServer(mockVerifier, store, async (base) => {
    const resp = await fetch(`${base}/api/broker/buyers/export?preApproved=true`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(resp.status, 200);
    assert.match(resp.headers.get('content-type') ?? '', /text\/csv/i);
    assert.match(
      resp.headers.get('content-disposition') ?? '',
      /attachment; filename="washbizhub-buyers-\d{4}-\d{2}-\d{2}\.csv"/
    );
    const csv = await resp.text();
    assert.ok(csv.includes('"Morgan ""Mo"" Vance, Jr."'));
    assert.ok(csv.includes('"\'=HYPERLINK(""http://evil.example"",""click"")"'));
    assert.ok(csv.includes('"Line 1\nLine 2 with ""quotes"", commas"'));
  });
});

test('GET fails loud (502) when Firestore errors instead of swallowing into fake empty arrays', async () => {
  const failingStore: BuyerCrmStore = {
    async list() {
      throw new BuyerStoreError('Firestore rejected buyer list query (HTTP 503).', 502);
    },
    async getById() {
      return null;
    },
    async create() {
      throw new BuyerStoreError('Unavailable', 502);
    },
    async update() {
      return null;
    },
    async remove() {
      return false;
    },
  };

  await withTestServer(mockVerifier, failingStore, async (base) => {
    const resp = await fetch(`${base}/api/broker/buyers`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(resp.status, 502);
    const body = (await resp.json()) as { error?: string };
    assert.match(body.error ?? '', /Firestore/i);
  });
});

test('Legacy /buy-a-laundromat verified_buyers documents normalize cleanly with CRM defaults and accurate KPIs', () => {
  const legacyLead = parseVerifiedBuyerDocToLead({
    name: 'projects/p/databases/d/documents/verified_buyers/pub-buyer-1710000',
    fields: {
      id: { stringValue: 'pub-buyer-1710000' },
      name: { stringValue: 'Taylor Brooks' },
      email: { stringValue: 'taylor@example.com' },
      phone: { stringValue: '(512) 555-0188' },
      targetLocation: { stringValue: 'Austin, TX' },
      targetStates: { arrayValue: { values: [{ stringValue: 'TX' }] } },
      minBudget: { integerValue: '250000' },
      maxBudget: { integerValue: '500000' },
      liquidCapital: { integerValue: '150000' },
      qualification: { stringValue: 'unverified' },
      pipelineStatus: { stringValue: 'new' },
      timeline: { stringValue: 'immediate_30d' },
      source: { stringValue: 'public_intake' },
      notes: { stringValue: 'Looking for high-spin store near UT.' },
      createdAt: { timestampValue: '2026-11-27T10:00:00.000Z' },
      updatedAt: { timestampValue: '2026-11-27T10:00:00.000Z' },
    },
  });

  assert.ok(legacyLead);
  assert.equal(legacyLead.fullName, 'Taylor Brooks');
  assert.deepEqual(legacyLead.targetStates, ['Austin', 'TX']);
  assert.equal(legacyLead.financingType, 'Undecided');
  assert.equal(legacyLead.preApproved, false);
  assert.equal(legacyLead.experienceLevel, 'First-Time Buyer');
  assert.equal(legacyLead.timeline, 'Immediate (0-30d)');
  assert.equal(legacyLead.stage, 'New');
  assert.equal(legacyLead.source, 'Website Intake');
  assert.equal(legacyLead.criteriaNotes, 'Looking for high-spin store near UT.');
  assert.equal(legacyLead.brokerNotes, '');

  const kpis = computeBuyerCrmKpis(
    [legacyLead],
    Date.parse('2026-11-29T12:00:00.000Z')
  );
  assert.equal(kpis.totalBuyers, 1);
  assert.equal(kpis.totalLiquidCapital, 150_000);
  assert.equal(kpis.preQualifiedOrNdaCount, 0);
  assert.equal(kpis.newLeadsLast7Days, 1);
});
