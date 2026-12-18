import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { createFundingInquiryRouter } from '../server/routes/fundingInquiry.ts';
import { createStripePortalRouter } from '../server/routes/stripePortal.ts';
import { createLegacyRedirectMiddleware } from '../server/services/seoService.ts';
import type { StripeClientLike } from '../server/stripe-billing.ts';

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('POST /api/funding/inquiry enforces Zod validation, saves to Firestore, and fails loud on persistence errors', async () => {
  const savedPayloads: Array<{ inquiryId: string; partnerTag: string; amount: number }> = [];
  let forceSaveFail = false;

  const app = express();
  app.use(express.json());
  app.use(
    '/api/funding/inquiry',
    createFundingInquiryRouter({
      saveInquiry: async ({ inquiryId, inquiry }) => {
        if (forceSaveFail) {
          return { ok: false, docId: inquiryId, error: 'Simulated Firestore outage' };
        }
        savedPayloads.push({
          inquiryId,
          partnerTag: inquiry.partnerTag,
          amount: inquiry.targetAmount,
        });
        return { ok: true, docId: inquiryId };
      },
      sendAdminEmail: async ({ inquiryId, inquiry }) => ({
        id: `eml-test-${inquiryId}`,
        templateKey: 'funding_inquiry_admin_alert',
        to: 'nick@washbizhub.com',
        subject: `[FUNDING INQUIRY: ${inquiry.partnerTag}]`,
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_test_123',
        errorMessage: '',
        metadataSummary: inquiry.partnerTag,
        createdAtIso: new Date().toISOString(),
      }),
    })
  );

  await withServer(app, async (baseUrl) => {
    // 1. Invalid email, tiny amount, invalid purpose -> HTTP 400
    const badResp = await fetch(`${baseUrl}/api/funding/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        partnerTag: 'ROK Financial',
        name: 'A',
        email: 'not-an-email',
        phone: '123',
        targetAmount: 100,
        purpose: 'InvalidPurpose',
        creditTier: '720+ (Excellent)',
      }),
    });
    assert.equal(badResp.status, 400);
    const badJson = (await badResp.json()) as { ok: boolean; fieldErrors?: unknown[] };
    assert.equal(badJson.ok, false);
    assert.ok(Array.isArray(badJson.fieldErrors) && badJson.fieldErrors.length >= 3);

    // 2. Valid submission -> HTTP 201 + persisted
    const okResp = await fetch(`${baseUrl}/api/funding/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        partnerTag: 'ROK Financial',
        name: 'Jordan Mercer',
        email: 'jordan@mercerlaundry.com',
        phone: '(512) 555-0192',
        targetAmount: 425000,
        purpose: 'Acquisition',
        creditTier: '720+ (Excellent)',
        notes: 'Looking for SBA 7(a) on Austin TX store.',
      }),
    });
    assert.equal(okResp.status, 201);
    const okJson = (await okResp.json()) as {
      ok: boolean;
      inquiryId: string;
      partnerTag: string;
      emailStatus: string;
    };
    assert.equal(okJson.ok, true);
    assert.equal(okJson.partnerTag, 'ROK Financial');
    assert.equal(okJson.emailStatus, 'sent');
    assert.equal(savedPayloads.length, 1);
    assert.equal(savedPayloads[0].amount, 425000);

    // 3. Firestore failure -> fails loud with HTTP 502
    forceSaveFail = true;
    const failResp = await fetch(`${baseUrl}/api/funding/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        partnerTag: 'ATM Depot',
        name: 'Jordan Mercer',
        email: 'jordan@mercerlaundry.com',
        phone: '(512) 555-0192',
        targetAmount: 15000,
        purpose: 'Equipment',
        creditTier: '680-719 (Good)',
      }),
    });
    assert.equal(failResp.status, 502);
    const failJson = (await failResp.json()) as { ok: boolean; error: string };
    assert.equal(failJson.ok, false);
    assert.ok(failJson.error.includes('Simulated Firestore outage'));
  });
});

test('POST /api/stripe/portal enforces 401 auth guard, 503 unconfigured, 400 missing customer, and 200 live portal URL', async () => {
  let stripeKey = 'sk_test_mocked_unit_test_key';
  let firestoreCustomerId: string | null = 'cus_WBH998877';
  let stripeEmailMatchId: string | null = null;

  const mockStripe: StripeClientLike = {
    customers: {
      retrieve: async (id) => ({ id, email: 'pro@washbizhub.com' }),
      list: async () => ({
        data: stripeEmailMatchId ? [{ id: stripeEmailMatchId, email: 'pro@washbizhub.com' }] : [],
      }),
      create: async () => ({ id: 'cus_created' }),
    },
    subscriptions: {
      list: async () => ({ data: [] }),
    },
    checkout: {
      sessions: {
        create: async () => ({ id: 'cs_test', url: 'https://checkout.stripe.com/test' }),
      },
    },
    billingPortal: {
      sessions: {
        create: async ({ customer, return_url }) => ({
          id: 'bps_test_123',
          url: `https://billing.stripe.com/session/${customer}?return=${encodeURIComponent(return_url)}`,
        }),
      },
    },
    webhooks: {
      constructEvent: () => {
        throw new Error('Not used in portal test');
      },
    },
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/stripe/portal',
    createStripePortalRouter({
      verifyUser: async (req) => {
        const auth = req.headers.authorization || '';
        if (auth === 'Bearer valid-user-token') {
          return {
            ok: true,
            user: {
              uid: 'uid_pro_user_1',
              email: 'pro@washbizhub.com',
              emailVerified: true,
              idToken: 'valid-user-token',
            },
          };
        }
        return {
          ok: false,
          status: 401,
          error: 'Authentication required. Missing Authorization Bearer token.',
        };
      },
      lookupUserStripeCustomerId: async () => firestoreCustomerId,
      getStripeSecretKey: () => stripeKey,
      createStripe: () => mockStripe,
      resolveAppBaseUrl: () => 'https://washbizhub.com',
    })
  );

  await withServer(app, async (baseUrl) => {
    // 1. Unauthenticated request -> HTTP 401
    const unauthResp = await fetch(`${baseUrl}/api/stripe/portal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthResp.status, 401);

    // 2. Authenticated user with Firestore stripeCustomerId -> HTTP 200 with portal URL
    const okResp = await fetch(`${baseUrl}/api/stripe/portal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-user-token',
      },
      body: JSON.stringify({}),
    });
    assert.equal(okResp.status, 200);
    const okJson = (await okResp.json()) as { ok: boolean; url: string; customerId: string };
    assert.equal(okJson.ok, true);
    assert.equal(okJson.customerId, 'cus_WBH998877');
    assert.ok(okJson.url.startsWith('https://billing.stripe.com/session/cus_WBH998877'));

    // 3. Authenticated user without Stripe customer record -> HTTP 400 fail loud
    firestoreCustomerId = null;
    stripeEmailMatchId = null;
    const noCustResp = await fetch(`${baseUrl}/api/stripe/portal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-user-token',
      },
      body: JSON.stringify({}),
    });
    assert.equal(noCustResp.status, 400);
    const noCustJson = (await noCustResp.json()) as { ok: boolean; error: string };
    assert.equal(noCustJson.ok, false);
    assert.ok(noCustJson.error.toLowerCase().includes('no active stripe billing profile'));

    // 4. Stripe secret key unconfigured -> HTTP 503 fail loud
    stripeKey = '';
    const noStripeResp = await fetch(`${baseUrl}/api/stripe/portal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-user-token',
      },
      body: JSON.stringify({}),
    });
    assert.equal(noStripeResp.status, 503);
  });
});

test('GET /aadvantage-equipment and /aadvantage-equipment/ return HTTP 301 to /equipment', async () => {
  const app = express();
  app.use(createLegacyRedirectMiddleware());
  app.use((_req, res) => res.status(200).send('SPA fallback'));

  await withServer(app, async (baseUrl) => {
    for (const path of ['/aadvantage-equipment', '/aadvantage-equipment/']) {
      const resp = await fetch(`${baseUrl}${path}`, { redirect: 'manual' });
      assert.equal(resp.status, 301, `Expected 301 for ${path}`);
      assert.equal(resp.headers.get('location'), '/equipment');
    }
  });
});
