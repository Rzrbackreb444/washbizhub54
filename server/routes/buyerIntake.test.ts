import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import {
  createBuyerIntakeRouter,
  GRAND_STAGE_EXITS_NICK_EMAIL,
  WASHBIZHUB_NICK_EMAIL,
} from './buyerIntake.ts';
import { __resetBuyerMandateStoreForTests } from '../services/buyerMandateStore.ts';
import type { EmailDispatchRecord } from '../services/emailService.ts';
import type { AdminBuyerMandateRecord } from '../../shared/schemas/buyerMandate.ts';

async function startTestServer(router: express.Router) {
  const app = express();
  app.use(express.json());
  app.use('/api/buyers', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to start test server');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('POST /api/buyers/intake persists mandate, sends alerts, forwards to CRM, and feeds GET /api/buyers/demand', async () => {
  __resetBuyerMandateStoreForTests();
  const capturedEmails: Array<{ kind: string; to: string; cc?: string[]; subject: string }> = [];
  const capturedCrm: Array<{ leadType: string; name: string; email: string; phone: string; targetState: string }> = [];
  const persistedMandates: AdminBuyerMandateRecord[] = [];

  const router = createBuyerIntakeRouter({
    verifyAdmin: async (req) => {
      if (req.headers.authorization === 'Bearer admin-ok') {
        return { ok: true, email: GRAND_STAGE_EXITS_NICK_EMAIL, uid: 'admin-1', idToken: 'admin-ok', role: 'admin' };
      }
      return { ok: false, status: 401, error: 'Unauthorized' };
    },
    geocodeArea: async (area) => ({
      lat: 36.0626,
      lng: -94.1574,
      stateCode: 'AR',
      displayName: area || 'Fayetteville, AR',
      source: 'metro_index',
    }),
    persistIntake: async (input, geo) => {
      const record: AdminBuyerMandateRecord = {
        id: 'bm-test-1',
        buyerName: input.fullName,
        buyerEmail: input.email,
        buyerPhone: input.phone,
        stateCode: geo.stateCode,
        cityArea: input.cityArea,
        lat: geo.lat,
        lng: geo.lng,
        travelRadius: input.travelRadius,
        travelRadiusMiles: 30,
        minPrice: 300_000,
        maxPrice: 500_000,
        purchaseBudgetTier: input.purchaseBudget,
        cashDownTier: input.cashAvailable,
        storeType: input.storeType,
        financingPlan: input.financingPlan,
        timeline: input.timeline,
        experience: input.experience,
        bestContactMethod: input.bestContact,
        mustHavesNotes: input.mustHavesNotes,
        targetStates: [geo.stateCode],
        geocodedDisplayName: geo.displayName,
        liquidCapital: 150_000,
        preApproved: false,
        source: 'grand_stage_exits_buy_portal',
        status: 'new',
        teaserCount: 0,
        lastTeaserSentAt: '',
        lastTeaserDealSummary: '',
        createdAtIso: new Date().toISOString(),
      };
      persistedMandates.push(record);
      return { ok: true, mandateId: record.id, record, firestorePersisted: true };
    },
    listDemandSignals: async () => persistedMandates,
    listMandates: async () => persistedMandates,
    getMandateById: async (id) => persistedMandates.find((m) => m.id === id) ?? null,
    updateMandate: async (id, patch) => {
      const found = persistedMandates.find((m) => m.id === id);
      if (!found) return { ok: false, record: null, firestoreUpdated: false };
      Object.assign(found, patch);
      return { ok: true, record: found, firestoreUpdated: true };
    },
    sendAdminAlertEmail: async (_id, input): Promise<EmailDispatchRecord> => {
      capturedEmails.push({
        kind: 'admin',
        to: GRAND_STAGE_EXITS_NICK_EMAIL,
        cc: [WASHBIZHUB_NICK_EMAIL],
        subject: `New Laundromat Buyer Intake: ${input.fullName}`,
      });
      return {
        id: 'eml-admin-1',
        templateKey: 'buyer_intake_admin_alert',
        to: GRAND_STAGE_EXITS_NICK_EMAIL,
        cc: [WASHBIZHUB_NICK_EMAIL],
        subject: 'Admin alert',
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_123',
        errorMessage: '',
        metadataSummary: 'admin alert',
        createdAtIso: new Date().toISOString(),
      };
    },
    sendBuyerReceiptEmail: async (_id, input): Promise<EmailDispatchRecord> => {
      capturedEmails.push({
        kind: 'receipt',
        to: input.email,
        subject: 'Buyer Intake Received',
      });
      return {
        id: 'eml-buyer-1',
        templateKey: 'buyer_intake_autoresponder',
        to: input.email,
        subject: 'Buyer receipt',
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_124',
        errorMessage: '',
        metadataSummary: 'receipt',
        createdAtIso: new Date().toISOString(),
      };
    },
    sendBlindTeaserEmail: async (mandate, teaser): Promise<EmailDispatchRecord> => {
      capturedEmails.push({
        kind: 'teaser',
        to: mandate.buyerEmail,
        subject: teaser.dealHeadline,
      });
      return {
        id: 'eml-teaser-1',
        templateKey: 'custom_broker_outreach',
        to: mandate.buyerEmail,
        subject: teaser.dealHeadline,
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_125',
        errorMessage: '',
        metadataSummary: 'teaser',
        createdAtIso: new Date().toISOString(),
      };
    },
    forwardToCrm: async (lead) => {
      capturedCrm.push({
        leadType: lead.leadType,
        name: lead.name,
        email: lead.email,
        phone: lead.phone,
        targetState: lead.targetState,
      });
      return { ok: true, forwarded: true, status: 200 };
    },
    recordEmailLog: async () => ({ ok: true }),
  });

  const srv = await startTestServer(router);
  try {
    // 1. Submit intake
    const intakeResp = await fetch(`${srv.baseUrl}/api/buyers/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Taylor Brooks',
        phone: '(479) 555-0188',
        email: 'taylor.brooks@example.com',
        cityArea: 'Fayetteville, AR',
        travelRadius: 'Within 30 miles',
        storeType: 'Either — show me both',
        experience: 'First laundromat',
        purchaseBudget: '$300k–$500k',
        cashAvailable: '$100k–$200k',
        financingPlan: 'SBA loan',
        timeline: 'Within 1–3 months',
        bestContact: 'Phone call',
        mustHavesNotes: 'Prefer 2,500+ sq ft with strong parking',
      }),
    });
    assert.equal(intakeResp.status, 200);
    const intakeJson = (await intakeResp.json()) as {
      ok: boolean;
      mandateId: string;
      emailAlertSent: boolean;
      crmForwarded: boolean;
    };
    assert.equal(intakeJson.ok, true);
    assert.equal(intakeJson.mandateId, 'bm-test-1');
    assert.equal(intakeJson.emailAlertSent, true);
    assert.equal(intakeJson.crmForwarded, true);
    assert.equal(capturedEmails.length, 2);
    assert.equal(capturedEmails[0].to, GRAND_STAGE_EXITS_NICK_EMAIL);
    assert.deepEqual(capturedEmails[0].cc, [WASHBIZHUB_NICK_EMAIL]);
    assert.equal(capturedCrm.length, 1);
    assert.equal(capturedCrm[0].leadType, 'buyer_mandate');
    // The CRM must receive the buyer's real contact details, not blanks.
    assert.equal(capturedCrm[0].name, 'Taylor Brooks');
    assert.equal(capturedCrm[0].email, 'taylor.brooks@example.com');
    assert.equal(capturedCrm[0].phone, '(479) 555-0188');

    // 2. Public demand query returns zero-PII live matched count
    const demandResp = await fetch(
      `${srv.baseUrl}/api/buyers/demand?location=${encodeURIComponent('Springdale, AR')}&price=420000`
    );
    assert.equal(demandResp.status, 200);
    const demandJson = (await demandResp.json()) as {
      ok: boolean;
      demand: { liveMandateCount: number; exactRadiusCount: number; stateCode: string };
    };
    assert.equal(demandJson.ok, true);
    assert.equal(demandJson.demand.stateCode, 'AR');
    assert.equal(demandJson.demand.liveMandateCount, 1);
    assert.equal(demandJson.demand.exactRadiusCount, 1);

    // 3. Admin-only mandates list blocks unauthenticated callers
    const unauthResp = await fetch(`${srv.baseUrl}/api/buyers/mandates`);
    assert.equal(unauthResp.status, 401);

    // 4. Admin-only mandates list succeeds for authorized admin
    const adminResp = await fetch(`${srv.baseUrl}/api/buyers/mandates`, {
      headers: { Authorization: 'Bearer admin-ok' },
    });
    assert.equal(adminResp.status, 200);
    const adminJson = (await adminResp.json()) as { ok: boolean; mandates: AdminBuyerMandateRecord[] };
    assert.equal(adminJson.mandates.length, 1);
    assert.equal(adminJson.mandates[0].buyerEmail, 'taylor.brooks@example.com');

    // 5. 1-Click Blind Store Teaser & NDA dispatch updates mandate status
    const teaserResp = await fetch(`${srv.baseUrl}/api/buyers/mandates/bm-test-1/send-teaser`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-ok',
      },
      body: JSON.stringify({
        dealId: 'deal-nwa-1',
        dealHeadline: 'High-Density 3,100 SF Hybrid Laundromat',
        marketRegion: 'Northwest Arkansas, AR',
        askingPriceUsd: 435_000,
        annualGrossUsd: 312_000,
        annualSdeUsd: 118_000,
        storeTypeSummary: 'Unattended / Card Hybrid',
        highlights: '11-year assignable lease at 12.8% rent-to-revenue; Dexter fleet.',
      }),
    });
    assert.equal(teaserResp.status, 200);
    const teaserJson = (await teaserResp.json()) as {
      ok: boolean;
      mandate: AdminBuyerMandateRecord;
    };
    assert.equal(teaserJson.ok, true);
    assert.equal(teaserJson.mandate.status, 'nda_sent');
    assert.equal(teaserJson.mandate.teaserCount, 1);
    assert.equal(capturedEmails[2].kind, 'teaser');
    assert.equal(capturedEmails[2].to, 'taylor.brooks@example.com');
  } finally {
    await srv.close();
  }
});

test('POST /api/buyers/intake fails loud (502) when the lead reaches no durable channel', async () => {
  const failedLog = (id: string): EmailDispatchRecord => ({
    id,
    templateKey: 'buyer_intake_admin_alert',
    to: GRAND_STAGE_EXITS_NICK_EMAIL,
    subject: 'alert',
    status: 'failed',
    provider: 'resend',
    providerMessageId: '',
    errorMessage: 'simulated outage',
    metadataSummary: 'alert',
    createdAtIso: new Date().toISOString(),
  });
  const router = createBuyerIntakeRouter({
    verifyAdmin: async () => ({ ok: false, status: 401, error: 'Unauthorized' }),
    geocodeArea: async (area) => ({
      lat: null,
      lng: null,
      stateCode: 'US',
      displayName: area,
      source: 'metro_index',
    }),
    persistIntake: async (input) =>
      ({
        ok: true,
        mandateId: 'bm-lost-1',
        record: { id: 'bm-lost-1', buyerName: input.fullName },
        firestorePersisted: false,
        error: 'Firestore unavailable',
      }) as never,
    sendAdminAlertEmail: async () => failedLog('eml-admin-failed'),
    sendBuyerReceiptEmail: async () => failedLog('eml-receipt-failed'),
    forwardToCrm: async () =>
      ({ status: 'failed', forwarded: false, fallbackActive: true }) as never,
    recordEmailLog: async () => ({ ok: true }),
  });

  const { baseUrl, close } = await startTestServer(router);
  try {
    const resp = await fetch(`${baseUrl}/api/buyers/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Jordan Mercer',
        phone: '(512) 555-0192',
        email: 'jordan@example.com',
        cityArea: 'Austin, TX',
        bestContact: 'Phone call',
      }),
    });
    assert.equal(resp.status, 502);
    const body = (await resp.json()) as { ok: boolean; error: string };
    assert.equal(body.ok, false);
    assert.match(body.error, /n\.kremers@grandstageexits\.com/);
    assert.ok(!body.error.includes('simulated outage'));
  } finally {
    await close();
  }
});

test('POST /api/buyers/intake requires a phone when best contact is call/text', async () => {
  const router = createBuyerIntakeRouter({
    verifyAdmin: async () => ({ ok: false, status: 401, error: 'Unauthorized' }),
  });
  const { baseUrl, close } = await startTestServer(router);
  try {
    const resp = await fetch(`${baseUrl}/api/buyers/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Jordan Mercer',
        phone: '',
        email: 'jordan@example.com',
        cityArea: 'Austin, TX',
        bestContact: 'Text',
      }),
    });
    assert.equal(resp.status, 400);
    const body = (await resp.json()) as { ok: boolean; field: string };
    assert.equal(body.ok, false);
    assert.equal(body.field, 'phone');
  } finally {
    await close();
  }
});
