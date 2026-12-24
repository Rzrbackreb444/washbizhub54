import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import test from 'node:test';
import { createBrokerInquiryRouter } from './brokerInquiry.ts';
import type { EmailDispatchRecord } from '../services/emailService.ts';

function emailLog(status: 'sent' | 'failed'): EmailDispatchRecord {
  return {
    id: `eml-${status}`,
    templateKey: 'test',
    to: 'nick@washbizhub.com',
    subject: 'test',
    status,
    provider: 'resend',
    providerMessageId: '',
    errorMessage: status === 'failed' ? 'simulated outage' : '',
    metadataSummary: 'test',
    createdAtIso: new Date().toISOString(),
  };
}

const VALID_BODY = {
  ownerName: 'Jordan Mercer',
  phone: '(512) 555-0192',
  email: 'Jordan@MercerLaundry.com',
  storeLocation: 'Austin, TX',
  annualGross: 480_000,
  annualCashFlow: 150_000,
  propertyType: 'leased_store',
  exitTimeline: '3_6_months',
  notes: '',
  sourceRoute: '/sell',
};

async function withServer(
  router: express.Router,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use('/api/broker/inquiry', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
  }
}

function post(baseUrl: string, body: unknown) {
  return fetch(`${baseUrl}/api/broker/inquiry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('POST /api/broker/inquiry succeeds when the admin email is delivered, even if the seller receipt fails', async () => {
  const router = createBrokerInquiryRouter({
    saveSellerInquiry: async ({ inquiryId }) => ({ ok: false, docId: inquiryId, error: 'stubbed persistence outage' }),
    sendAdminEmail: async () => emailLog('sent'),
    sendSellerReceiptEmail: async () => {
      throw new Error('receipt outage');
    },
    forwardToCrm: async () => ({
      status: 'skipped',
      forwarded: false,
      fallbackActive: true,
    }) as never,
  });
  await withServer(router, async (baseUrl) => {
    const resp = await post(baseUrl, VALID_BODY);
    assert.equal(resp.status, 200);
    const body = (await resp.json()) as { ok: boolean; emailStatus: string };
    assert.equal(body.ok, true);
    assert.equal(body.emailStatus, 'sent');
  });
});

test('POST /api/broker/inquiry fails loud (502) when no channel reaches Nick', async () => {
  const router = createBrokerInquiryRouter({
    saveSellerInquiry: async ({ inquiryId }) => ({ ok: false, docId: inquiryId, error: 'stubbed persistence outage' }),
    sendAdminEmail: async () => emailLog('failed'),
    sendSellerReceiptEmail: async () => emailLog('sent'),
    forwardToCrm: async () => ({
      status: 'failed',
      forwarded: false,
      fallbackActive: true,
    }) as never,
  });
  await withServer(router, async (baseUrl) => {
    const resp = await post(baseUrl, VALID_BODY);
    assert.equal(resp.status, 502);
    const body = (await resp.json()) as { ok: boolean; error: string };
    assert.equal(body.ok, false);
    assert.match(body.error, /\(833\) 473-9487/);
    assert.ok(!body.error.includes('simulated outage'));
  });
});

test('POST /api/broker/inquiry rejects unknown fields and digit-free phone numbers', async () => {
  const router = createBrokerInquiryRouter({
    sendAdminEmail: async () => emailLog('sent'),
    sendSellerReceiptEmail: async () => emailLog('sent'),
    forwardToCrm: async () =>
      ({ status: 'skipped', forwarded: false, fallbackActive: true }) as never,
  });
  await withServer(router, async (baseUrl) => {
    const extra = await post(baseUrl, { ...VALID_BODY, unexpected: 'field' });
    assert.equal(extra.status, 400);
    const badPhone = await post(baseUrl, { ...VALID_BODY, phone: 'call-me' });
    assert.equal(badPhone.status, 400);
  });
});
