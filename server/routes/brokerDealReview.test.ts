import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { brokerDealReviewSchema } from '../../shared/schemas/brokerDealReview.ts';
import { createBrokerDealReviewRouter } from './brokerDealReview.ts';
import type { EmailDispatchRecord } from '../services/emailService.ts';

async function startTestServer(router: express.Router) {
  const app = express();
  app.use(express.json());
  app.use('/api/broker/deal-review-lead', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('brokerDealReviewSchema validates complete payload and rejects unknown keys or invalid values', () => {
  const valid = brokerDealReviewSchema.safeParse({
    name: 'Alex Morgan',
    email: 'Alex@BuyerGroup.com',
    phone: '(214) 555-0199',
    askingPrice: 450_000,
    address: '2100 Ross Ave, Dallas, TX 75201',
    cleanbiGrade: 'A',
    cleanbiScore: 88,
    notes: 'Seller claims $28k/mo gross; need water-bill review before LOI.',
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.email, 'alex@buyergroup.com');
    assert.equal(valid.data.source, 'deal_analyzer_review');
  }

  // Rejects negative askingPrice
  const badPrice = brokerDealReviewSchema.safeParse({
    name: 'Alex Morgan',
    email: 'alex@buyergroup.com',
    phone: '214-555-0199',
    askingPrice: -10,
    address: '2100 Ross Ave',
  });
  assert.equal(badPrice.success, false);

  // Rejects extra unexpected fields (.strict())
  const extraKey = brokerDealReviewSchema.safeParse({
    name: 'Alex Morgan',
    email: 'alex@buyergroup.com',
    phone: '214-555-0199',
    askingPrice: 300_000,
    address: '2100 Ross Ave',
    role: 'admin',
  });
  assert.equal(extraKey.success, false);
});

test('POST /api/broker/deal-review-lead persists to brokerLeads with source deal_analyzer_review and triggers admin email', async () => {
  let savedRecord: { leadId: string; source: string; address: string } | null = null;
  let emailedToLeadId: string | null = null;
  let forwardedPayload: Record<string, unknown> | null = null;

  const router = createBrokerDealReviewRouter({
    sendAdminEmail: async ({ leadId }) => {
      emailedToLeadId = leadId;
      const rec: EmailDispatchRecord = {
        templateKey: 'broker_deal_review_alert',
        recipient: 'nick@washbizhub.com',
        subject: 'Pre-LOI Deal Review',
        status: 'sent',
        providerMessageId: 're_test_123',
        metadataSummary: 'test',
        sentAt: new Date().toISOString(),
      };
      return rec;
    },
    saveLead: async ({ leadId, lead }) => {
      savedRecord = { leadId, source: lead.source, address: lead.address };
      return { ok: true, docId: leadId };
    },
    forwardToCrm: async (input) => {
      forwardedPayload = { ...input };
      return {
        status: 'sent',
        forwarded: true,
        fallbackActive: false,
        reason: 'delivered',
        httpStatus: 200,
        errorMessage: '',
      };
    },
  });

  const srv = await startTestServer(router);
  try {
    const res = await fetch(`${srv.baseUrl}/api/broker/deal-review-lead`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Jordan Buyer',
        email: 'jordan@example.com',
        phone: '512-555-0144',
        askingPrice: 415_000,
        address: '800 Congress Ave, Austin, TX 78701',
        cleanbiGrade: 'B',
        cleanbiScore: 81,
        notes: 'Looking to close with SBA 7(a) in 60 days.',
      }),
    });

    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      ok: boolean;
      leadId: string;
      source: string;
      emailStatus: string;
      grandStageWebhookResult: { status: string; forwarded: boolean; fallbackActive: boolean };
    };
    assert.equal(body.ok, true);
    assert.equal(body.source, 'deal_analyzer_review');
    assert.equal(body.emailStatus, 'sent');
    assert.equal(body.grandStageWebhookResult.forwarded, true);
    assert.ok(body.leadId.startsWith('bld-'));
    assert.equal(emailedToLeadId, body.leadId);
    assert.deepEqual(savedRecord, {
      leadId: body.leadId,
      source: 'deal_analyzer_review',
      address: '800 Congress Ave, Austin, TX 78701',
    });
    assert.equal(forwardedPayload?.leadType, 'broker_elite_inquiry');
    assert.equal(forwardedPayload?.targetState, 'TX');
    assert.equal(forwardedPayload?.budget, '$415,000');
    assert.equal(forwardedPayload?.cleanbiGrade, 'B');
    assert.equal(forwardedPayload?.propertyAddress, '800 Congress Ave, Austin, TX 78701');
  } finally {
    await srv.close();
  }
});

test('POST /api/broker/deal-review-lead rejects invalid email and missing phone with HTTP 400', async () => {
  const router = createBrokerDealReviewRouter({
    sendAdminEmail: async () => {
      throw new Error('Should not send email on invalid input');
    },
    saveLead: async () => {
      throw new Error('Should not save lead on invalid input');
    },
  });

  const srv = await startTestServer(router);
  try {
    const res = await fetch(`${srv.baseUrl}/api/broker/deal-review-lead`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Jordan Buyer',
        email: 'not-an-email',
        phone: '123',
        askingPrice: 415_000,
        address: '800 Congress Ave, Austin, TX',
      }),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as { ok: boolean; error: string; fieldErrors: unknown[] };
    assert.equal(body.ok, false);
    assert.ok(Array.isArray(body.fieldErrors) && body.fieldErrors.length >= 2);
  } finally {
    await srv.close();
  }
});
