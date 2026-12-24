import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { createFundingInquiryRouter } from './fundingInquiry.ts';
import { getAdminAlertRecipients } from '../services/emailService.ts';

async function startServer(router: express.Router) {
  const app = express();
  app.use(express.json());
  app.use('/api/funding/inquiry', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind port');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('getAdminAlertRecipients defaults to n.kremers@grandstageexits.com primary with nick@washbizhub.com and rzrbackreb444@gmail.com CC and supports env overrides', () => {
  const prevPrimary = process.env.BUYER_INTAKE_PRIMARY_EMAIL;
  const prevAlertTo = process.env.ALERT_EMAIL_TO;
  const prevCc = process.env.BUYER_INTAKE_CC_EMAILS;
  const prevAlertCc = process.env.ALERT_EMAIL_CC;

  try {
    delete process.env.BUYER_INTAKE_PRIMARY_EMAIL;
    delete process.env.ALERT_EMAIL_TO;
    delete process.env.BUYER_INTAKE_CC_EMAILS;
    delete process.env.ALERT_EMAIL_CC;

    const defaults = getAdminAlertRecipients();
    assert.equal(defaults.to, 'n.kremers@grandstageexits.com');
    assert.deepEqual(defaults.cc, ['nick@washbizhub.com', 'rzrbackreb444@gmail.com']);

    process.env.BUYER_INTAKE_PRIMARY_EMAIL = 'desk@example.com';
    process.env.BUYER_INTAKE_CC_EMAILS = 'ops@example.com, desk@example.com, backup@example.com';
    const overridden = getAdminAlertRecipients();
    assert.equal(overridden.to, 'desk@example.com');
    assert.deepEqual(overridden.cc, ['ops@example.com', 'backup@example.com']);
  } finally {
    if (prevPrimary === undefined) delete process.env.BUYER_INTAKE_PRIMARY_EMAIL;
    else process.env.BUYER_INTAKE_PRIMARY_EMAIL = prevPrimary;
    if (prevAlertTo === undefined) delete process.env.ALERT_EMAIL_TO;
    else process.env.ALERT_EMAIL_TO = prevAlertTo;
    if (prevCc === undefined) delete process.env.BUYER_INTAKE_CC_EMAILS;
    else process.env.BUYER_INTAKE_CC_EMAILS = prevCc;
    if (prevAlertCc === undefined) delete process.env.ALERT_EMAIL_CC;
    else process.env.ALERT_EMAIL_CC = prevAlertCc;
  }
});

test('POST /api/funding/inquiry persists FIRST to Firestore, then dispatches Resend alert, then logs delivery status', async () => {
  const events: string[] = [];
  const router = createFundingInquiryRouter({
    saveInquiry: async ({ inquiryId }) => {
      events.push(`persist:${inquiryId}`);
      return { ok: true, docId: inquiryId };
    },
    sendAdminEmail: async ({ inquiryId }) => {
      events.push(`email:${inquiryId}`);
      return {
        id: 'eml-fnd-1',
        inquiryId,
        templateKey: 'funding_inquiry_admin_alert',
        to: 'n.kremers@grandstageexits.com',
        cc: ['nick@washbizhub.com', 'rzrbackreb444@gmail.com'],
        subject: 'Funding Lead',
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_fnd_1',
        errorMessage: '',
        metadataSummary: 'Funding test',
        createdAtIso: new Date().toISOString(),
      };
    },
    recordEmailLog: async (log) => {
      events.push(`log:${log.status}:${log.inquiryId}`);
      return { ok: true };
    },
  });

  const srv = await startServer(router);
  try {
    const resp = await fetch(`${srv.baseUrl}/api/funding/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        partnerTag: 'Live Oak Bank SBA 7(a)',
        name: 'Jordan Buyer',
        email: 'jordan@example.com',
        phone: '555-234-5678',
        targetAmount: 450000,
        purpose: 'Acquisition',
        creditTier: '720+ (Excellent)',
        notes: 'Ready with 20% down',
      }),
    });
    assert.equal(resp.status, 201);
    const body = (await resp.json()) as { ok: boolean; inquiryId: string; emailStatus: string };
    assert.equal(body.ok, true);
    assert.equal(body.emailStatus, 'sent');
    assert.equal(events.length, 3);
    assert.ok(events[0].startsWith('persist:'), `Expected persist first, got ${events.join(' -> ')}`);
    assert.ok(events[1].startsWith('email:'), `Expected email second, got ${events.join(' -> ')}`);
    assert.ok(events[2].startsWith('log:sent:'), `Expected email_logs third, got ${events.join(' -> ')}`);
  } finally {
    await srv.close();
  }
});

test('POST /api/funding/inquiry returns 502 and does NOT send email when persistence fails', async () => {
  let emailCalled = false;
  const router = createFundingInquiryRouter({
    saveInquiry: async ({ inquiryId }) => ({ ok: false, docId: inquiryId, error: 'Firestore write failed' }),
    sendAdminEmail: async () => {
      emailCalled = true;
      throw new Error('Should not be called');
    },
  });

  const srv = await startServer(router);
  try {
    const resp = await fetch(`${srv.baseUrl}/api/funding/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        partnerTag: 'Eastern Funding',
        name: 'Casey Operator',
        email: 'casey@example.com',
        phone: '555-999-0000',
        targetAmount: 250000,
        purpose: 'Retool',
        creditTier: '680-719 (Good)',
      }),
    });
    assert.equal(resp.status, 502);
    assert.equal(emailCalled, false);
  } finally {
    await srv.close();
  }
});
