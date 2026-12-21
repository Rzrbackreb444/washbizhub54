import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createAnalyticsRouter, type VerifyAdminRequestFn } from './analytics.ts';
import {
  CLEANBI_ALERT_COOLDOWN_MS,
  emitPlatformActivityAlert,
  getRuntimeCart,
  resetAnalyticsRuntimeStateForTests,
  trackCheckoutCompleted,
  trackCheckoutExpired,
  trackCheckoutStarted,
} from '../services/analyticsAlertService.ts';
import { setActiveLeadRoutingSettings } from '../webhook-dispatcher.ts';
import { markEmailUnsubscribedInMemory } from '../services/dripQueueService.ts';
import type { EmailDispatchRecord, EmailTemplateKey } from '../services/emailService.ts';

interface CapturedEmailCall {
  templateKey: EmailTemplateKey;
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl?: string;
}

function createFakeEmailSender(captured: CapturedEmailCall[]) {
  return async (args: {
    templateKey: EmailTemplateKey;
    to: string;
    cc?: string[];
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
    unsubscribeUrl?: string;
    metadataSummary: string;
  }): Promise<EmailDispatchRecord> => {
    captured.push({
      templateKey: args.templateKey,
      to: args.to,
      subject: args.subject,
      html: args.html,
      text: args.text,
      unsubscribeUrl: args.unsubscribeUrl,
    });
    return {
      id: `el-test-${captured.length}`,
      templateKey: args.templateKey,
      to: args.to,
      cc: args.cc,
      subject: args.subject,
      status: 'sent',
      provider: 'resend',
      providerMessageId: `re_test_${captured.length}`,
      errorMessage: '',
      metadataSummary: args.metadataSummary,
      createdAtIso: new Date().toISOString(),
    };
  };
}

async function startAnalyticsTestServer(params: {
  verifyAdmin: VerifyAdminRequestFn;
  capturedEmails: CapturedEmailCall[];
}) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/analytics',
    createAnalyticsRouter({
      verifyAdmin: params.verifyAdmin,
      resolveAppBaseUrl: () => 'https://washbizhub.com',
      sendEmailFn: createFakeEmailSender(params.capturedEmails),
      persistFirestore: false,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

const allowAdmin: VerifyAdminRequestFn = async () => ({
  ok: true,
  uid: 'admin-uid-1',
  email: 'rzrbackreb444@gmail.com',
  idToken: 'fake-admin-id-token',
});

const denyNonAdmin: VerifyAdminRequestFn = async () => ({
  ok: false,
  status: 403,
  error: 'Forbidden: Admin broker credentials required.',
});

test('POST /api/analytics/visit strips query strings, skips /broker routes, and rejects invalid sessionId', async () => {
  resetAnalyticsRuntimeStateForTests();
  const capturedEmails: CapturedEmailCall[] = [];
  const srv = await startAnalyticsTestServer({ verifyAdmin: allowAdmin, capturedEmails });

  try {
    // 1. Public pageview strips query params and referrer query tokens
    const okRes = await fetch(`${srv.baseUrl}/api/analytics/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'sess_abc_123',
        path: '/calculators?token=secret123#section',
        referrer: 'https://www.google.com/search?q=laundromat+for+sale',
        utmSource: 'google',
        utmMedium: 'cpc',
        deviceType: 'mobile',
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { ok: boolean; path: string; visitId: string };
    assert.equal(okBody.ok, true);
    assert.equal(okBody.path, '/calculators');
    assert.ok(okBody.visitId.startsWith('vis-'));

    // 2. Internal /broker route is skipped so admin usage does not pollute visitor analytics
    const brokerRes = await fetch(`${srv.baseUrl}/api/analytics/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'sess_admin_1',
        path: '/broker?tab=analytics',
      }),
    });
    assert.equal(brokerRes.status, 200);
    const brokerBody = (await brokerRes.json()) as { ok: boolean; skipped?: boolean };
    assert.equal(brokerBody.ok, true);
    assert.equal(brokerBody.skipped, true);

    // 3. Invalid sessionId rejected with 400
    const badRes = await fetch(`${srv.baseUrl}/api/analytics/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'bad session with spaces!',
        path: '/',
      }),
    });
    assert.equal(badRes.status, 400);
  } finally {
    await srv.close();
  }
});

test('POST /api/analytics/partner-click validates partnerId, dealValue, and sanitizes source route', async () => {
  resetAnalyticsRuntimeStateForTests();
  const capturedEmails: CapturedEmailCall[] = [];
  const srv = await startAnalyticsTestServer({ verifyAdmin: allowAdmin, capturedEmails });
  try {
    // 1. Valid direct-apply partner click logs partnerId, dealValue, and sanitized source route
    const okRes = await fetch(`${srv.baseUrl}/api/analytics/partner-click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        partnerId: 'south-end-capital',
        dealValue: 485000,
        source: '/funding?address=123+Main&token=secret#sba',
        sessionId: 'vs-test-partner-click-1',
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as {
      ok: boolean;
      clickId: string;
      partnerId: string;
      dealValue: number;
      source: string;
    };
    assert.equal(okBody.ok, true);
    assert.ok(okBody.clickId.startsWith('fpc-'));
    assert.equal(okBody.partnerId, 'south-end-capital');
    assert.equal(okBody.dealValue, 485000);
    assert.equal(okBody.source, '/funding');

    // 2. Defaults dealValue to 0 and source to /funding when omitted
    const minimalRes = await fetch(`${srv.baseUrl}/api/analytics/partner-click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerId: 'david-allen-capital' }),
    });
    assert.equal(minimalRes.status, 200);
    const minimalBody = (await minimalRes.json()) as {
      ok: boolean;
      partnerId: string;
      dealValue: number;
      source: string;
    };
    assert.equal(minimalBody.ok, true);
    assert.equal(minimalBody.partnerId, 'david-allen-capital');
    assert.equal(minimalBody.dealValue, 0);
    assert.equal(minimalBody.source, '/funding');

    // 3. Rejects invalid partnerId or negative dealValue with HTTP 400
    const badPartnerRes = await fetch(`${srv.baseUrl}/api/analytics/partner-click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerId: 'bad partner/id!', dealValue: 100000, source: '/funding' }),
    });
    assert.equal(badPartnerRes.status, 400);

    const negativeValueRes = await fetch(`${srv.baseUrl}/api/analytics/partner-click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerId: 'rok-financial', dealValue: -500, source: '/funding' }),
    });
    assert.equal(negativeValueRes.status, 400);
  } finally {
    await srv.close();
  }
});

test('Checkout cart lifecycle transitions open -> abandoned (auto win-back) -> recovered, and direct open -> completed', async () => {
  resetAnalyticsRuntimeStateForTests();
  setActiveLeadRoutingSettings({
    alertEmail: 'rzrbackreb444@gmail.com',
    alertOnCheckoutStarted: true,
    alertOnAbandonedCart: true,
    alertOnPurchase: true,
    autoRecoverAbandonedCarts: true,
  });

  const capturedEmails: CapturedEmailCall[] = [];
  const sendFn = createFakeEmailSender(capturedEmails);

  // Flow A: Checkout started -> Session expires (auto win-back sent) -> Buyer completes purchase -> status === 'recovered'
  const started = await trackCheckoutStarted({
    stripeSessionId: 'cs_test_recover_flow_1',
    customerEmail: 'buyer1@example.com',
    customerName: 'Casey Buyer',
    productType: 'pricing_tier',
    itemId: 'full_cleanbi',
    itemName: 'Full CLEANBI™ Property Dossier',
    amountCents: 9900,
    address: '4501 Bryan St, Dallas, TX',
    checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_recover_flow_1',
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });
  assert.equal(started.status, 'open');
  assert.equal(started.recoveryEmailCount, 0);

  const expired = await trackCheckoutExpired({
    stripeSessionId: 'cs_test_recover_flow_1',
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });
  assert.equal(expired.autoRecoverySent, true);
  assert.equal(expired.cart.status, 'abandoned');
  assert.equal(expired.cart.recoveryEmailCount, 1);
  assert.ok(
    capturedEmails.some(
      (e) => e.templateKey === 'abandoned_cart_recovery' && e.to === 'buyer1@example.com'
    )
  );

  const recovered = await trackCheckoutCompleted({
    stripeSessionId: 'cs_test_recover_flow_1',
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });
  assert.equal(recovered.wasRecovered, true);
  assert.equal(recovered.cart.status, 'recovered');

  // Flow B: Direct checkout completion without recovery emails -> status === 'completed'
  await trackCheckoutStarted({
    stripeSessionId: 'cs_test_direct_paid_2',
    customerEmail: 'direct@example.com',
    productType: 'credit_pack',
    itemId: 'pack_5',
    itemName: '5 CLEANBI™ Location Credits',
    amountCents: 14900,
    checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_direct_paid_2',
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });
  const directPaid = await trackCheckoutCompleted({
    stripeSessionId: 'cs_test_direct_paid_2',
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });
  assert.equal(directPaid.wasRecovered, false);
  assert.equal(directPaid.cart.status, 'completed');
});

test('POST /api/analytics/abandoned-cart/recover enforces admin auth, sends promo offer with signed unsubscribe link, and honors unsubscribes', async () => {
  resetAnalyticsRuntimeStateForTests();
  const capturedEmails: CapturedEmailCall[] = [];
  const sendFn = createFakeEmailSender(capturedEmails);

  await trackCheckoutStarted({
    stripeSessionId: 'cs_test_manual_offer_99',
    customerEmail: 'prospect@laundrygroup.com',
    customerName: 'Taylor Operator',
    productType: 'template',
    itemId: 'loi_pack',
    itemName: 'Laundromat LOI & Due Diligence Pack',
    amountCents: 7900,
    address: '1200 Lamar St, Houston, TX',
    checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_manual_offer_99',
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });

  // 1. Non-admin caller rejected with 403
  const unauthSrv = await startAnalyticsTestServer({
    verifyAdmin: denyNonAdmin,
    capturedEmails,
  });
  try {
    const deniedRes = await fetch(`${unauthSrv.baseUrl}/api/analytics/abandoned-cart/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cartId: 'cs_test_manual_offer_99',
        presetId: 'vip_discount',
      }),
    });
    assert.equal(deniedRes.status, 403);
  } finally {
    await unauthSrv.close();
  }

  // 2. Authorized admin sends 15% VIP Come-Back Offer
  const adminSrv = await startAnalyticsTestServer({
    verifyAdmin: allowAdmin,
    capturedEmails,
  });
  try {
    const beforeCount = capturedEmails.length;
    const recoverRes = await fetch(`${adminSrv.baseUrl}/api/analytics/abandoned-cart/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cartId: 'cs_test_manual_offer_99',
        presetId: 'vip_discount',
        promoCode: 'COMEBACK15',
      }),
    });
    assert.equal(recoverRes.status, 200);
    const recoverBody = (await recoverRes.json()) as {
      ok: boolean;
      cart: { status: string; recoveryEmailCount: number; lastRecoveryOffer: string };
    };
    assert.equal(recoverBody.ok, true);
    assert.equal(recoverBody.cart.status, 'abandoned');
    assert.equal(recoverBody.cart.recoveryEmailCount, 1);
    assert.ok(recoverBody.cart.lastRecoveryOffer.includes('COMEBACK15'));

    assert.equal(capturedEmails.length, beforeCount + 1);
    const sentOffer = capturedEmails[capturedEmails.length - 1];
    assert.equal(sentOffer.templateKey, 'abandoned_cart_recovery');
    assert.equal(sentOffer.to, 'prospect@laundrygroup.com');
    assert.ok(sentOffer.html.includes('COMEBACK15'));
    assert.ok(sentOffer.unsubscribeUrl?.includes('/api/emails/unsubscribe?'));

    // 3. Unsubscribed buyer is blocked with HTTP 409
    markEmailUnsubscribedInMemory('prospect@laundrygroup.com');
    const blockedRes = await fetch(`${adminSrv.baseUrl}/api/analytics/abandoned-cart/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cartId: 'cs_test_manual_offer_99',
        presetId: 'bonus_credits',
      }),
    });
    assert.equal(blockedRes.status, 409);
    const blockedBody = (await blockedRes.json()) as { ok: boolean; skippedReason: string };
    assert.equal(blockedBody.ok, false);
    assert.equal(blockedBody.skippedReason, 'unsubscribed');
    assert.equal(getRuntimeCart('cs_test_manual_offer_99')?.recoveryEmailCount, 1);
  } finally {
    await adminSrv.close();
  }
});

test('emitPlatformActivityAlert enforces 10-minute CLEANBI scan deduplication cooldown and respects alertOnCleanbiScan toggle', async () => {
  resetAnalyticsRuntimeStateForTests();
  setActiveLeadRoutingSettings({
    alertEmail: 'rzrbackreb444@gmail.com',
    alertOnCleanbiScan: true,
  });

  const capturedEmails: CapturedEmailCall[] = [];
  const sendFn = createFakeEmailSender(capturedEmails);
  const t0 = 1_760_000_000_000;

  // 1. First CLEANBI scan dispatches admin alert email
  const first = await emitPlatformActivityAlert({
    eventType: 'cleanbi_scan',
    title: 'CLEANBI™ Analysis (A · 91/100) — 500 Main St, Frisco, TX',
    summary: 'Visitor ran a live CLEANBI™ location analysis.',
    address: '500 Main St, Frisco, TX',
    cleanbiGrade: 'A',
    cleanbiScore: 91,
    dedupKey: 'iphash1:500 main st, frisco, tx',
    nowMs: t0,
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });
  assert.equal(first.suppressedByCooldown, false);
  assert.equal(first.alertRecord?.emailAlertStatus, 'sent');
  assert.equal(capturedEmails.length, 1);

  // 2. Duplicate scan within 10-minute cooldown is suppressed
  const duplicate = await emitPlatformActivityAlert({
    eventType: 'cleanbi_scan',
    title: 'CLEANBI™ Analysis (A · 91/100) — 500 Main St, Frisco, TX',
    summary: 'Repeat scan 2 minutes later.',
    address: '500 Main St, Frisco, TX',
    cleanbiGrade: 'A',
    cleanbiScore: 91,
    dedupKey: 'iphash1:500 main st, frisco, tx',
    nowMs: t0 + 2 * 60 * 1000,
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });
  assert.equal(duplicate.suppressedByCooldown, true);
  assert.equal(capturedEmails.length, 1);

  // 3. After cooldown window expires, turning alertOnCleanbiScan=false logs alert in feed with emailAlertStatus='skipped'
  setActiveLeadRoutingSettings({ alertOnCleanbiScan: false });
  const afterCooldownMuted = await emitPlatformActivityAlert({
    eventType: 'cleanbi_scan',
    title: 'CLEANBI™ Analysis (B+ · 83/100) — 500 Main St, Frisco, TX',
    summary: 'Scan after cooldown while email notifications are muted.',
    address: '500 Main St, Frisco, TX',
    cleanbiGrade: 'B+',
    cleanbiScore: 83,
    dedupKey: 'iphash1:500 main st, frisco, tx',
    nowMs: t0 + CLEANBI_ALERT_COOLDOWN_MS + 1000,
    appBaseUrl: 'https://washbizhub.com',
    sendEmailFn: sendFn,
    persistFirestore: false,
  });
  assert.equal(afterCooldownMuted.suppressedByCooldown, false);
  assert.equal(afterCooldownMuted.alertRecord?.emailAlertStatus, 'skipped');
  assert.equal(capturedEmails.length, 1);

  // Restore default for subsequent tests
  setActiveLeadRoutingSettings({ alertOnCleanbiScan: true });
});
