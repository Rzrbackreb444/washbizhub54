import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import {
  createNativeBuyerIntakeRouter,
  DEFAULT_BUYER_INTAKE_PRIMARY_EMAIL,
  NATIVE_BUYER_INTAKE_FROM_EMAIL,
  renderNativeBuyerIntakeEmail,
  resolveBuyerIntakeRecipients,
} from './nativeBuyerIntake.ts';
import type { EmailDispatchRecord } from '../services/emailService.ts';

async function startTestServer(router: express.Router) {
  const app = express();
  app.use(express.json());
  app.use('/api/intake/buyer', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

const VALID_PAYLOAD = {
  fullName: 'Jordan Ellis',
  email: 'jordan.ellis@example.com',
  phone: '(512) 555-0194',
  targetMarket: 'Dallas-Fort Worth, TX',
  targetBudget: 650000,
  financingType: 'sba_7a',
  notes: 'Seeking 3,200+ sq ft high-spin store with 10+ year lease.',
  confidentialityAck: true,
  sourceRoute: '/buyer-intake',
  website: '',
};

test('POST /api/intake/buyer silently returns 200 { ok: true } when honeypot is filled', async () => {
  let dbCalled = false;
  let emailCalled = false;

  const router = createNativeBuyerIntakeRouter({
    saveBuyerIntake: async () => {
      dbCalled = true;
      return { ok: true, docId: 'byr-hp' };
    },
    sendIntakeEmail: async () => {
      emailCalled = true;
      throw new Error('should not call email on honeypot');
    },
  });

  const srv = await startTestServer(router);
  try {
    const resp = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...VALID_PAYLOAD, website: 'https://spam.example' }),
    });
    assert.equal(resp.status, 200);
    const json = (await resp.json()) as { ok: boolean };
    assert.deepEqual(json, { ok: true });
    assert.equal(dbCalled, false);
    assert.equal(emailCalled, false);
  } finally {
    await srv.close();
  }
});

test('POST /api/intake/buyer returns 400 on Zod validation failures', async () => {
  const router = createNativeBuyerIntakeRouter();
  const srv = await startTestServer(router);
  try {
    const resp = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'A',
        email: 'bad-email',
        phone: '123',
        targetMarket: '',
        targetBudget: 0,
        financingType: 'invalid_type',
        confidentialityAck: false,
      }),
    });
    assert.equal(resp.status, 400);
    const json = (await resp.json()) as { ok: boolean; fieldErrors?: Array<{ path: string }> };
    assert.equal(json.ok, false);
    assert(Array.isArray(json.fieldErrors) && json.fieldErrors.length >= 5);
  } finally {
    await srv.close();
  }
});

test('POST /api/intake/buyer persists first, dispatches Resend to primary desk + CC copies with replyTo and from header, and logs to email_logs', async () => {
  const callOrder: string[] = [];
  let capturedTo = '';
  let capturedCc: string[] = [];
  let capturedFrom = '';
  let capturedReplyTo = '';
  let loggedRecord: EmailDispatchRecord | null = null;

  const router = createNativeBuyerIntakeRouter({
    resolveRecipients: () => ({
      primaryRecipient: DEFAULT_BUYER_INTAKE_PRIMARY_EMAIL,
      secondaryRecipients: ['nick@washbizhub.com', 'rzrbackreb444@gmail.com'],
    }),
    saveBuyerIntake: async ({ inquiryId }) => {
      callOrder.push('db');
      return { ok: true, docId: inquiryId };
    },
    sendIntakeEmail: async ({ inquiryId, inquiry, toEmail, ccEmails, fromEmail }) => {
      callOrder.push('resend');
      capturedTo = toEmail;
      capturedCc = ccEmails;
      capturedFrom = fromEmail;
      capturedReplyTo = inquiry.email;
      return {
        id: 'eml-test-1',
        inquiryId,
        templateKey: 'buyer_intake_admin_alert',
        to: toEmail,
        cc: ccEmails,
        subject: 'Buyer Intake',
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_12345',
        httpStatus: 200,
        errorMessage: '',
        metadataSummary: 'test',
        createdAtIso: new Date().toISOString(),
      };
    },
    recordEmailLog: async (log) => {
      callOrder.push('email_logs');
      loggedRecord = log;
      return { ok: true };
    },
  });

  const srv = await startTestServer(router);
  try {
    const resp = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_PAYLOAD),
    });
    assert.equal(resp.status, 201);
    const json = (await resp.json()) as {
      ok: boolean;
      inquiryId: string;
      status: string;
      deliveryStatus: string;
    };
    assert.equal(json.ok, true);
    assert.equal(json.status, 'new');
    assert.equal(json.deliveryStatus, 'sent');
    assert.deepEqual(callOrder, ['db', 'resend', 'email_logs']);
    assert.equal(capturedTo, 'n.kremers@grandstageexits.com');
    assert.deepEqual(capturedCc, ['nick@washbizhub.com', 'rzrbackreb444@gmail.com']);
    assert.equal(capturedFrom, NATIVE_BUYER_INTAKE_FROM_EMAIL);
    assert.equal(capturedReplyTo, VALID_PAYLOAD.email);
    assert(loggedRecord !== null && (loggedRecord as EmailDispatchRecord).inquiryId === json.inquiryId);
  } finally {
    await srv.close();
  }
});

test('resolveBuyerIntakeRecipients and renderNativeBuyerIntakeEmail format primary desk, CC copies, subject, and text summary', () => {
  const defaults = resolveBuyerIntakeRecipients({});
  assert.equal(defaults.primaryRecipient, 'n.kremers@grandstageexits.com');
  assert.deepEqual(defaults.secondaryRecipients, [
    'nick@washbizhub.com',
    'rzrbackreb444@gmail.com',
  ]);

  const overridden = resolveBuyerIntakeRecipients({
    BUYER_INTAKE_PRIMARY_EMAIL: 'desk@example.com',
    BUYER_INTAKE_CC_EMAILS: ' desk@example.com, ops@example.com ,  , partner@example.com ',
  });
  assert.equal(overridden.primaryRecipient, 'desk@example.com');
  assert.deepEqual(overridden.secondaryRecipients, ['ops@example.com', 'partner@example.com']);

  const rendered = renderNativeBuyerIntakeEmail({
    inquiryId: 'byr-test-99',
    inquiry: {
      fullName: VALID_PAYLOAD.fullName,
      email: VALID_PAYLOAD.email,
      phone: VALID_PAYLOAD.phone,
      targetMarket: VALID_PAYLOAD.targetMarket,
      targetBudget: VALID_PAYLOAD.targetBudget,
      financingType: 'sba_7a',
      notes: VALID_PAYLOAD.notes,
      confidentialityAck: true,
      sourceRoute: VALID_PAYLOAD.sourceRoute,
      website: '',
    },
    appBaseUrl: 'https://washbizhub.com',
    primaryRecipient: defaults.primaryRecipient,
    secondaryRecipients: defaults.secondaryRecipients,
  });

  assert.equal(
    rendered.subject,
    'Buyer Intake: Jordan Ellis — Dallas-Fort Worth, TX ($650,000)'
  );
  assert.ok(rendered.text.includes('Inquiry ID: byr-test-99'));
  assert.ok(rendered.text.includes('Primary Desk: n.kremers@grandstageexits.com'));
  assert.ok(rendered.text.includes('CC Copies: nick@washbizhub.com, rzrbackreb444@gmail.com'));
  assert.ok(rendered.text.includes('Budget: $650,000'));
  assert.ok(rendered.text.includes('Financing: sba_7a'));
  assert.ok(rendered.text.includes('Source: /buyer-intake'));
});

test('POST /api/intake/buyer marks delivery-failed in email_logs and returns 502 on Resend failure', async () => {
  let loggedStatus = '';

  const router = createNativeBuyerIntakeRouter({
    saveBuyerIntake: async ({ inquiryId }) => ({ ok: true, docId: inquiryId }),
    sendIntakeEmail: async ({ inquiryId, toEmail }) => ({
      id: 'eml-fail-1',
      inquiryId,
      templateKey: 'buyer_intake_admin_alert',
      to: toEmail,
      subject: 'Buyer Intake',
      status: 'failed',
      provider: 'resend',
      providerMessageId: '',
      httpStatus: 503,
      errorMessage: 'RESEND_API_KEY is not configured',
      metadataSummary: 'test',
      createdAtIso: new Date().toISOString(),
    }),
    recordEmailLog: async (log) => {
      loggedStatus = log.status;
      return { ok: true };
    },
  });

  const srv = await startTestServer(router);
  try {
    const resp = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_PAYLOAD),
    });
    assert.equal(resp.status, 502);
    const json = (await resp.json()) as { ok: boolean; deliveryStatus: string };
    assert.equal(json.ok, false);
    assert.equal(json.deliveryStatus, 'delivery-failed');
    assert.equal(loggedStatus, 'failed');
  } finally {
    await srv.close();
  }
});

test('POST /api/intake/buyer enforces IP rate limiting with HTTP 429', async () => {
  const router = createNativeBuyerIntakeRouter({
    rateLimitMax: 2,
    saveBuyerIntake: async ({ inquiryId }) => ({ ok: true, docId: inquiryId }),
    sendIntakeEmail: async ({ inquiryId, toEmail }) => ({
      id: 'eml-rl',
      inquiryId,
      templateKey: 'buyer_intake_admin_alert',
      to: toEmail,
      subject: 'Buyer Intake',
      status: 'sent',
      provider: 'resend',
      providerMessageId: 're_ok',
      httpStatus: 200,
      errorMessage: '',
      metadataSummary: 'test',
      createdAtIso: new Date().toISOString(),
    }),
    recordEmailLog: async () => ({ ok: true }),
  });

  const srv = await startTestServer(router);
  try {
    for (let i = 0; i < 2; i++) {
      const okResp = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(VALID_PAYLOAD),
      });
      assert.equal(okResp.status, 201);
    }
    const limited = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_PAYLOAD),
    });
    assert.equal(limited.status, 429);
  } finally {
    await srv.close();
  }
});

test('POST /api/intake/buyer accepts phone-only, email-only, and V7 buyer fields, and rejects missing both email and phone', async () => {
  const saved: Array<Record<string, unknown>> = [];
  const emailsSent: Array<{ subject: string; text: string; inquiryEmail: string }> = [];

  const router = createNativeBuyerIntakeRouter({
    rateLimitMax: 10,
    saveBuyerIntake: async ({ inquiryId, inquiry }) => {
      saved.push(inquiry as unknown as Record<string, unknown>);
      return { ok: true, docId: inquiryId };
    },
    sendIntakeEmail: async ({ inquiryId, inquiry, toEmail, ccEmails, appBaseUrl }) => {
      const rendered = renderNativeBuyerIntakeEmail({
        inquiryId,
        inquiry,
        appBaseUrl,
        primaryRecipient: toEmail,
        secondaryRecipients: ccEmails,
      });
      emailsSent.push({
        subject: rendered.subject,
        text: rendered.text,
        inquiryEmail: inquiry.email || '',
      });
      return {
        id: `eml-${inquiryId}`,
        inquiryId,
        templateKey: 'buyer_intake_admin_alert',
        to: toEmail,
        subject: rendered.subject,
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_v7_ok',
        httpStatus: 200,
        errorMessage: '',
        metadataSummary: 'v7 test',
        createdAtIso: new Date().toISOString(),
      };
    },
    recordEmailLog: async () => ({ ok: true }),
  });

  const srv = await startTestServer(router);
  try {
    // 1. Neither email nor phone -> 400
    const missingContact = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Alex Buyer',
        targetMarket: 'Austin, TX',
        financingType: 'conventional',
      }),
    });
    assert.equal(missingContact.status, 400);

    // 2. Phone-only with all V7 fields -> 201
    const phoneOnly = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Casey Operator',
        phone: '(512) 555-0199',
        targetMarket: 'Austin, TX',
        budgetRange: '$500k–$750k',
        cashDownAvailable: '$100k–$200k',
        financingType: 'conventional',
        timeline: 'Within 1–3 months',
        storeExperience: 'First laundromat',
        notes: 'Looking for 2500+ sq ft corner strip store.',
        sourceRoute: '/buyer-intake',
      }),
    });
    assert.equal(phoneOnly.status, 201);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].financingType, 'conventional');
    assert.equal(saved[0].budgetRange, '$500k–$750k');
    assert.equal(saved[0].cashDownAvailable, '$100k–$200k');
    assert.equal(saved[0].timeline, 'Within 1–3 months');
    assert.equal(saved[0].storeExperience, 'First laundromat');
    assert.equal(emailsSent[0].inquiryEmail, '');
    assert.ok(emailsSent[0].text.includes('Cash Down: $100k–$200k'));
    assert.ok(emailsSent[0].text.includes('Timeline: Within 1–3 months'));
    assert.ok(emailsSent[0].text.includes('Experience: First laundromat'));

    // 3. Email-only (blank phone) -> 201
    const emailOnly = await fetch(`${srv.baseUrl}/api/intake/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Morgan Investor',
        email: 'morgan@example.com',
        targetMarket: 'Denver, CO',
        financingType: 'cash',
      }),
    });
    assert.equal(emailOnly.status, 201);
    assert.equal(emailsSent[1].inquiryEmail, 'morgan@example.com');
  } finally {
    await srv.close();
  }
});
