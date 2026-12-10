import assert from 'node:assert/strict';
import express from 'express';
import test from 'node:test';
import {
  createCronAutomationsRouter,
  resetAutomationSchedulerStateForTests,
} from './cronAutomations.ts';
import {
  createInitialDripRecord,
  upsertServerDripSequence,
} from '../services/dripQueueService.ts';
import {
  resetAnalyticsRuntimeStateForTests,
  trackCheckoutStarted,
} from '../services/analyticsAlertService.ts';
import { setActiveLeadRoutingSettings } from '../webhook-dispatcher.ts';
import type { EmailDispatchRecord } from '../services/emailService.ts';

async function startTestApp(router: express.Router) {
  const app = express();
  app.use(express.json());
  app.use('/api/cron', router);
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as import('node:net').AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Cron automation router rejects unauthenticated requests and authorizes X-Cron-Secret', async () => {
  resetAutomationSchedulerStateForTests();
  resetAnalyticsRuntimeStateForTests();

  const prevSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-cron-secret-wbh-98765';

  const sentEmails: Array<{ to: string; templateKey: string; subject: string }> = [];
  const fakeSendEmail = async (params: {
    templateKey: EmailDispatchRecord['templateKey'];
    to: string;
    subject: string;
    metadataSummary?: string;
  }): Promise<EmailDispatchRecord> => {
    sentEmails.push({
      to: params.to,
      templateKey: params.templateKey,
      subject: params.subject,
    });
    return {
      id: `eml_${sentEmails.length}`,
      templateKey: params.templateKey,
      to: params.to,
      subject: params.subject,
      status: 'sent',
      provider: 'resend',
      providerMessageId: `msg_${sentEmails.length}`,
      errorMessage: null,
      createdAt: new Date().toISOString(),
      metadataSummary: params.metadataSummary ?? '',
    };
  };

  const router = createCronAutomationsRouter({
    verifyAdmin: async () => ({
      ok: false,
      status: 401,
      error: 'Admin Bearer token required.',
    }),
    resolveAppBaseUrl: () => 'https://washbizhub.com',
    sendEmailFn: fakeSendEmail as unknown as Parameters<
      typeof createCronAutomationsRouter
    >[0]['sendEmailFn'],
    persistFirestore: false,
  });

  const { baseUrl, close } = await startTestApp(router);
  try {
    // 1. Unauthenticated requests rejected
    const unauthStatus = await fetch(`${baseUrl}/api/cron/status`);
    assert.equal(unauthStatus.status, 401);

    const unauthRun = await fetch(`${baseUrl}/api/cron/run-automations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthRun.status, 401);

    // 2. Enqueue a due drip sequence + an aged open checkout cart (45 min old)
    const nowMs = Date.parse('2026-12-02T12:00:00.000Z');
    const startedMs = nowMs - 45 * 60 * 1000;

    setActiveLeadRoutingSettings({ autoRecoverAbandonedCarts: true });

    const seededDrip = createInitialDripRecord({
      id: 'drip-cron-test-001',
      recipientEmail: 'prospect@laundrybuyer.test',
      address: '4100 S Congress Ave, Austin, TX 78745',
      grade: 'A-',
      score: 88,
      step1Sent: true,
      nowIso: new Date(nowMs - 4 * 24 * 60 * 60 * 1000).toISOString(),
    });
    upsertServerDripSequence(seededDrip);

    await trackCheckoutStarted({
      stripeSessionId: 'cs_test_abandoned_001',
      customerEmail: 'abandoned@laundrybuyer.test',
      customerName: 'Taylor Operator',
      productType: 'credit_pack',
      itemId: 'pack_5',
      itemName: '5 CLEANBI™ Pro Credits',
      amountCents: 4900,
      checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_abandoned_001',
      nowIso: new Date(startedMs).toISOString(),
      appBaseUrl: 'https://washbizhub.com',
      sendEmailFn: fakeSendEmail as unknown as Parameters<
        typeof trackCheckoutStarted
      >[0]['sendEmailFn'],
      persistFirestore: false,
    });

    // Clear checkout-started admin alert from count so we assert cron outputs cleanly
    sentEmails.length = 0;

    // 3. Dry run reports due drips & aged carts without sending recovery emails
    const dryResp = await fetch(`${baseUrl}/api/cron/run-automations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Cron-Secret': 'test-cron-secret-wbh-98765',
      },
      body: JSON.stringify({
        dryRun: true,
        minCartAgeMinutes: 30,
        nowIso: new Date(nowMs).toISOString(),
      }),
    });
    assert.equal(dryResp.status, 200);
    const dryBody = (await dryResp.json()) as {
      ok: boolean;
      dryRun: boolean;
      drips: { due: number; sent: number };
      carts: { scanned: number; recoveryEmailsSent: number };
    };
    assert.equal(dryBody.ok, true);
    assert.equal(dryBody.dryRun, true);
    assert.ok(dryBody.drips.due >= 1);
    assert.equal(dryBody.drips.sent, 0);
    assert.equal(dryBody.carts.recoveryEmailsSent, 0);
    assert.equal(sentEmails.length, 0);

    // 4. Live cron run dispatches due drip + COMEBACK15 cart recovery email
    const liveResp = await fetch(`${baseUrl}/api/cron/run-automations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Cron-Secret': 'test-cron-secret-wbh-98765',
      },
      body: JSON.stringify({
        dryRun: false,
        minCartAgeMinutes: 30,
        presetId: 'vip_discount',
        promoCode: 'COMEBACK15',
        nowIso: new Date(nowMs).toISOString(),
      }),
    });
    assert.equal(liveResp.status, 200);
    const liveBody = (await liveResp.json()) as {
      ok: boolean;
      skippedOverlap: boolean;
      drips: { sent: number };
      carts: { newlyAbandoned: number; recoveryEmailsSent: number };
    };
    assert.equal(liveBody.ok, true);
    assert.equal(liveBody.skippedOverlap, false);
    assert.equal(liveBody.drips.sent, 1);
    assert.equal(liveBody.carts.recoveryEmailsSent, 1);
    assert.ok(
      sentEmails.some((e) => e.to === 'abandoned@laundrybuyer.test'),
      'Expected abandoned cart recovery email to be sent'
    );
    assert.ok(
      sentEmails.some((e) => e.to === 'prospect@laundrybuyer.test'),
      'Expected due drip sequence email to be sent'
    );

    // 5. Status endpoint reports completed run count
    const statusResp = await fetch(`${baseUrl}/api/cron/status`, {
      headers: { 'X-Cron-Secret': 'test-cron-secret-wbh-98765' },
    });
    assert.equal(statusResp.status, 200);
    const statusBody = (await statusResp.json()) as {
      ok: boolean;
      scheduler: { totalRuns: number; running: boolean; lastRunAt: string | null };
    };
    assert.equal(statusBody.ok, true);
    assert.equal(statusBody.scheduler.running, false);
    assert.equal(statusBody.scheduler.totalRuns, 2);
    assert.ok(statusBody.scheduler.lastRunAt);
  } finally {
    if (prevSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = prevSecret;
    }
    await close();
  }
});
