import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createCreditPacksRouter } from './creditPacks.ts';
import {
  buildCreditCheckoutReturnUrls,
  consumeOneCreditAtomically,
  creditPackCheckoutSchema,
  grantCreditsIdempotently,
  InMemoryCreditLedgerStore,
  resolveCreditPackFromPaymentLinkAmount,
  sanitizeCreditReturnUrl,
} from '../services/creditLedgerService.ts';
import {
  buildCreditPackPaymentLinkUrl,
  CREDIT_PACKS,
} from '../../src/config/pricing.ts';
import {
  verifyAndProcessStripeWebhook,
  type StripeClientLike,
} from '../stripe-billing.ts';
import type { VerifyUserFn } from './stripePortal.ts';

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('creditPackCheckoutSchema validates packId and rejects client-supplied price or credit tampering', () => {
  const ok5 = creditPackCheckoutSchema.safeParse({ packId: 'pack_5', returnUrl: '/pricing' });
  assert.equal(ok5.success, true);

  const ok15 = creditPackCheckoutSchema.safeParse({ packId: 'pack_15' });
  assert.equal(ok15.success, true);

  const badPack = creditPackCheckoutSchema.safeParse({ packId: 'pack_99' });
  assert.equal(badPack.success, false);

  const tamperedPrice = creditPackCheckoutSchema.safeParse({
    packId: 'pack_5',
    priceCents: 100,
    credits: 500,
  });
  assert.equal(tamperedPrice.success, false, 'Strict Zod schema must reject extra price/credit keys');
});

test('sanitizeCreditReturnUrl blocks open redirects and javascript payloads', () => {
  const base = 'https://washbizhub.com';
  assert.equal(
    sanitizeCreditReturnUrl('/pricing#credit-packs', base),
    'https://washbizhub.com/pricing#credit-packs'
  );
  assert.equal(
    sanitizeCreditReturnUrl('https://washbizhub.com/laundromat-valuation-calculator', base),
    'https://washbizhub.com/laundromat-valuation-calculator'
  );
  assert.equal(sanitizeCreditReturnUrl('https://evil.example/phish', base), 'https://washbizhub.com/');
  assert.equal(sanitizeCreditReturnUrl('//evil.example/phish', base), 'https://washbizhub.com/');
  assert.equal(sanitizeCreditReturnUrl('javascript:alert(1)', base), 'https://washbizhub.com/');

  const urls = buildCreditCheckoutReturnUrls({
    returnUrl: '/pricing',
    appBaseUrl: base,
    packId: 'pack_15',
  });
  assert.ok(urls.successUrl.includes('credits_checkout=success'));
  assert.ok(urls.successUrl.includes('pack=pack_15'));
  assert.ok(urls.successUrl.includes('session_id={CHECKOUT_SESSION_ID}'));
  assert.ok(urls.cancelUrl.includes('credits_checkout=cancelled'));
});

test('POST /api/credits/checkout requires auth, fails loud when Stripe missing, and creates server-priced one-time session', async () => {
  const store = new InMemoryCreditLedgerStore();
  let capturedParams: Record<string, unknown> | null = null;

  const mockStripe: StripeClientLike = {
    customers: {
      list: async () => ({ data: [] }),
      create: async () => ({ id: 'cus_test_1', email: 'buyer@example.com' }),
    },
    subscriptions: {
      list: async () => ({ data: [] }),
    },
    checkout: {
      sessions: {
        create: async (params) => {
          capturedParams = params;
          return {
            id: 'cs_test_pack_5_abc123',
            url: 'https://checkout.stripe.com/c/pay/cs_test_pack_5_abc123',
          };
        },
        retrieve: async (sessionId) => ({
          id: sessionId,
          payment_status: 'paid',
          amount_total: 4900,
          metadata: {
            kind: 'cleanbi_credit_pack',
            userId: 'uid_buyer_1',
            packId: 'pack_5',
            creditsToAdd: '5',
          },
        }),
      },
    },
    billingPortal: {
      sessions: {
        create: async () => ({ url: 'https://billing.stripe.com/p/session/test' }),
      },
    },
    webhooks: {
      constructEvent: () => {
        throw new Error('Not used');
      },
    },
  };

  const verifyUser: VerifyUserFn = async (req) => {
    const auth = req.headers.authorization;
    if (auth !== 'Bearer valid-token') {
      return { ok: false, status: 401, error: 'Authentication required.' };
    }
    return {
      ok: true,
      user: {
        uid: 'uid_buyer_1',
        email: 'buyer@example.com',
        emailVerified: true,
        idToken: 'valid-token',
      },
    };
  };

  // 1. Missing STRIPE_SECRET_KEY fails loud with 503
  const appMissingKey = express();
  appMissingKey.use(express.json());
  appMissingKey.use(
    '/api/credits',
    createCreditPacksRouter({
      verifyUser,
      creditStore: store,
      getStripeSecretKey: () => '',
    })
  );

  await withServer(appMissingKey, async (baseUrl) => {
    const unauth = await fetch(`${baseUrl}/api/credits/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId: 'pack_5' }),
    });
    assert.equal(unauth.status, 401);

    const noKey = await fetch(`${baseUrl}/api/credits/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token',
      },
      body: JSON.stringify({ packId: 'pack_5' }),
    });
    assert.equal(noKey.status, 503);
  });

  // 2. Valid Stripe checkout with server-authoritative $49 / 5 credits + sync-session idempotency
  const appLive = express();
  appLive.use(express.json());
  appLive.use(
    '/api/credits',
    createCreditPacksRouter({
      verifyUser,
      creditStore: store,
      getStripeSecretKey: () => 'sk_test_mock_secret',
      createStripe: () => mockStripe,
      resolveAppBaseUrl: () => 'https://washbizhub.com',
      env: {},
    })
  );

  await withServer(appLive, async (baseUrl) => {
    const resp = await fetch(`${baseUrl}/api/credits/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token',
      },
      body: JSON.stringify({ packId: 'pack_5', returnUrl: '/pricing#credit-packs' }),
    });
    assert.equal(resp.status, 200);
    const body = (await resp.json()) as {
      ok: boolean;
      url: string;
      packId: string;
      credits: number;
      amountCents: number;
    };
    assert.equal(body.ok, true);
    assert.equal(body.packId, 'pack_5');
    assert.equal(body.credits, 5);
    assert.equal(body.amountCents, 4900);
    assert.ok(body.url.startsWith('https://checkout.stripe.com/'));

    assert.ok(capturedParams);
    assert.equal(capturedParams['mode'], 'payment');
    assert.equal(
      capturedParams['payment_method_types'],
      undefined,
      'Must omit deprecated payment_method_types for Stripe API 2026-09-30+ compatibility'
    );
    const meta = capturedParams['metadata'] as Record<string, string>;
    assert.equal(meta.kind, 'cleanbi_credit_pack');
    assert.equal(meta.userId, 'uid_buyer_1');
    assert.equal(meta.packId, 'pack_5');
    assert.equal(meta.creditsToAdd, '5');

    // Sync session once -> grants 5 credits
    const sync1 = await fetch(`${baseUrl}/api/credits/sync-session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token',
      },
      body: JSON.stringify({ sessionId: 'cs_test_pack_5_abc123' }),
    });
    assert.equal(sync1.status, 200);
    const syncBody1 = (await sync1.json()) as { granted: boolean; duplicate: boolean; credits: number };
    assert.equal(syncBody1.granted, true);
    assert.equal(syncBody1.duplicate, false);
    assert.equal(syncBody1.credits, 5);

    // Sync same session again -> idempotent, zero double-credit
    const sync2 = await fetch(`${baseUrl}/api/credits/sync-session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token',
      },
      body: JSON.stringify({ sessionId: 'cs_test_pack_5_abc123' }),
    });
    assert.equal(sync2.status, 200);
    const syncBody2 = (await sync2.json()) as { granted: boolean; duplicate: boolean; credits: number };
    assert.equal(syncBody2.granted, false);
    assert.equal(syncBody2.duplicate, true);
    assert.equal(syncBody2.credits, 5);

    // Balance endpoint matches 5 credits
    const balResp = await fetch(`${baseUrl}/api/credits/balance`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    assert.equal(balResp.status, 200);
    const balBody = (await balResp.json()) as { ok: boolean; credits: number };
    assert.equal(balBody.ok, true);
    assert.equal(balBody.credits, 5);
  });
});

test('Stripe webhook fulfillment grants Credit Packs idempotently without double-crediting retries', async () => {
  const store = new InMemoryCreditLedgerStore();
  let fulfillCalls = 0;

  const mockStripe: StripeClientLike = {
    customers: {
      list: async () => ({ data: [] }),
      create: async () => ({ id: 'cus_wh_1', email: 'buyer@example.com' }),
    },
    subscriptions: {
      list: async () => ({ data: [] }),
    },
    checkout: {
      sessions: {
        create: async () => ({ id: 'cs_unused', url: null }),
      },
    },
    billingPortal: {
      sessions: {
        create: async () => ({ url: 'https://billing.stripe.com/p/test' }),
      },
    },
    webhooks: {
      constructEvent: () => ({
        id: 'evt_credit_pack_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_live_pack_15_xyz789',
            mode: 'payment',
            payment_status: 'paid',
            amount_total: 11900,
            customer: 'cus_wh_1',
            customer_details: { email: 'buyer@example.com', name: 'Test Buyer' },
            metadata: {
              kind: 'cleanbi_credit_pack',
              userId: 'uid_webhook_user',
              packId: 'pack_15',
              creditsToAdd: '15',
            },
          },
        },
      }),
    },
  };

  const fulfilledSessionIds = new Set<string>();
  const runWebhook = (seenSet: Set<string>) =>
    verifyAndProcessStripeWebhook(mockStripe, {
      rawBody: Buffer.from('{}'),
      signature: `t=${Math.floor(Date.now() / 1000)},v1=valid`,
      webhookSecret: 'whsec_test',
      appBaseUrl: 'https://washbizhub.com',
      fulfilledSessionIds: seenSet,
      onFulfill: async () => {
        throw new Error('Standard order fulfillment should not fire for cleanbi_credit_pack');
      },
      onCreditPackFulfill: async (order) => {
        fulfillCalls += 1;
        await grantCreditsIdempotently(store, {
          sessionId: order.sessionId,
          uid: order.uid,
          packId: order.packId,
          creditsToAdd: order.creditsToAdd,
          amountCents: order.amountTotalCents,
          customerEmail: order.buyerEmail,
        });
      },
    });

  const first = await runWebhook(fulfilledSessionIds);
  assert.equal(first.received, true);
  assert.equal(first.creditPackFulfilled, true);
  assert.equal(await store.getBalance('uid_webhook_user'), 15);
  assert.equal(store.listTransactionsForUser('uid_webhook_user').length, 1);

  // 1. Same-process duplicate webhook retry short-circuits via fulfilledSessionIds
  const retrySameProcess = await runWebhook(fulfilledSessionIds);
  assert.equal(retrySameProcess.received, true);
  assert.equal(retrySameProcess.duplicate, true);
  assert.equal(fulfillCalls, 1);
  assert.equal(await store.getBalance('uid_webhook_user'), 15);

  // 2. Post-restart duplicate webhook retry (fresh Set) still deduped inside credit ledger
  const retryFreshSet = await runWebhook(new Set<string>());
  assert.equal(retryFreshSet.received, true);
  assert.equal(fulfillCalls, 2);
  assert.equal(await store.getBalance('uid_webhook_user'), 15);
  assert.equal(store.listTransactionsForUser('uid_webhook_user').length, 1);
});

test('consumeOneCreditAtomically decrements cleanly under concurrency and never goes negative', async () => {
  const store = new InMemoryCreditLedgerStore();
  await grantCreditsIdempotently(store, {
    sessionId: 'cs_atomic_seed_1',
    uid: 'uid_atomic',
    packId: 'pack_5',
    creditsToAdd: 2,
    amountCents: 4900,
    customerEmail: 'atomic@example.com',
  });

  // Fire 4 concurrent grade deductions against a balance of 2 credits
  const results = await Promise.all([
    consumeOneCreditAtomically(store, { uid: 'uid_atomic', address: 'Store 1' }),
    consumeOneCreditAtomically(store, { uid: 'uid_atomic', address: 'Store 2' }),
    consumeOneCreditAtomically(store, { uid: 'uid_atomic', address: 'Store 3' }),
    consumeOneCreditAtomically(store, { uid: 'uid_atomic', address: 'Store 4' }),
  ]);

  const succeeded = results.filter((r) => r.ok);
  const rejected = results.filter((r) => !r.ok);
  assert.equal(succeeded.length, 2, 'Exactly 2 concurrent deductions should succeed');
  assert.equal(rejected.length, 2, 'Remaining 2 concurrent deductions must fail with INSUFFICIENT_CREDITS');
  for (const r of rejected) {
    assert.equal(r.code, 'INSUFFICIENT_CREDITS');
    assert.equal(r.remainingCredits, 0);
  }
  assert.equal(await store.getBalance('uid_atomic'), 0);
});

test('POST /api/credits/checkout auto-syncs Stripe Products/Prices, creates customer, embeds dispute protection & idempotencyKey', async () => {
  const { clearStripeCatalogCache } = await import('../services/stripeCatalogSync.ts');
  clearStripeCatalogCache();

  const store = new InMemoryCreditLedgerStore();
  let capturedParams: Record<string, unknown> | null = null;
  let capturedIdempotencyKey: string | undefined;
  let createdCustomerCalls = 0;

  const mockStripe: StripeClientLike = {
    customers: {
      retrieve: async () => {
        throw new Error('Not found');
      },
      list: async () => ({ data: [] }),
      create: async (params) => {
        createdCustomerCalls += 1;
        return { id: 'cus_auto_1', email: params.email };
      },
    },
    subscriptions: {
      list: async () => ({ data: [] }),
    },
    products: {
      list: async () => ({ data: [] }),
      create: async (params) => ({
        id: `prod_auto_${params.metadata?.washbizhub_pack_id || 'x'}`,
        name: params.name,
        active: true,
        metadata: params.metadata,
      }),
    },
    prices: {
      list: async () => ({ data: [] }),
      create: async (params) => ({
        id: `price_auto_${params.metadata?.washbizhub_pack_id || 'x'}`,
        product: params.product,
        currency: params.currency,
        unit_amount: params.unit_amount,
        active: true,
        type: 'one_time',
        metadata: params.metadata,
      }),
    },
    checkout: {
      sessions: {
        create: async (params, opts) => {
          capturedParams = params;
          capturedIdempotencyKey = opts?.idempotencyKey;
          return {
            id: 'cs_auto_pack_15',
            url: 'https://checkout.stripe.com/c/pay/cs_auto_pack_15',
          };
        },
      },
    },
    billingPortal: {
      sessions: {
        create: async () => ({ id: 'bps_1', url: 'https://billing.stripe.com/p/session/test' }),
      },
    },
    webhooks: {
      constructEvent: () => {
        throw new Error('Unused');
      },
    },
  };

  const verifyUser: VerifyUserFn = async () => ({
    ok: true,
    user: {
      uid: 'uid_mobile_1',
      email: 'mobile.buyer@example.com',
      emailVerified: true,
      idToken: 'tok',
    },
  });

  const app = express();
  app.use(express.json());
  app.use(
    '/api/credits',
    createCreditPacksRouter({
      verifyUser,
      creditStore: store,
      getStripeSecretKey: () => 'sk_test_catalog_checkout',
      createStripe: () => mockStripe,
      resolveAppBaseUrl: () => 'https://washbizhub.com',
      env: {},
    })
  );

  await withServer(app, async (baseUrl) => {
    const resp = await fetch(`${baseUrl}/api/credits/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packId: 'pack_15',
        returnUrl: '/pricing#credit-packs',
        clientRequestId: 'req-mobile-tap-1',
      }),
    });
    assert.equal(resp.status, 200);
    const body = (await resp.json()) as { ok: boolean; priceId: string | null };
    assert.equal(body.ok, true);
    assert.equal(body.priceId, 'price_auto_pack_15');
    assert.equal(createdCustomerCalls, 1);

    assert.ok(capturedParams);
    assert.equal(capturedParams['payment_method_types'], undefined);
    assert.equal(capturedParams['customer'], 'cus_auto_1');
    assert.deepEqual(capturedParams['line_items'], [
      { price: 'price_auto_pack_15', quantity: 1 },
    ]);
    const piData = capturedParams['payment_intent_data'] as { statement_descriptor?: string };
    assert.equal(piData.statement_descriptor, 'WASHBIZHUB 15PK');
    const customText = capturedParams['custom_text'] as { submit?: { message?: string } };
    assert.match(customText.submit?.message ?? '', /https:\/\/washbizhub\.com\/refund-policy/);
    assert.match(capturedIdempotencyKey ?? '', /^wbh_cred_[a-f0-9]{32}$/);
  });
});

test('Webhook skips unpaid async credit pack session, fulfills on async_payment_succeeded, and records charge.refunded', async () => {
  const store = new InMemoryCreditLedgerStore();
  const seenSet = new Set<string>();
  const refunds: string[] = [];

  let currentEvent: Record<string, unknown> = {
    id: 'evt_unpaid',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_async_1',
        payment_status: 'unpaid',
        amount_total: 4900,
        customer: 'cus_async_1',
        metadata: {
          kind: 'cleanbi_credit_pack',
          userId: 'uid_async_user',
          packId: 'pack_5',
          creditsToAdd: '5',
        },
      },
    },
  };

  const mockStripe: StripeClientLike = {
    customers: {
      retrieve: async () => ({ id: 'cus_async_1', email: 'async@example.com' }),
      list: async () => ({ data: [] }),
      create: async () => ({ id: 'cus_async_1', email: 'async@example.com' }),
    },
    subscriptions: { list: async () => ({ data: [] }) },
    checkout: { sessions: { create: async () => ({ id: 'cs_x', url: null }) } },
    billingPortal: { sessions: { create: async () => ({ id: 'bps_x', url: 'https://billing.stripe.com/p/x' }) } },
    webhooks: {
      constructEvent: () => currentEvent as never,
    },
  };

  const invoke = () =>
    verifyAndProcessStripeWebhook(mockStripe, {
      rawBody: Buffer.from('{}'),
      signature: 'sig',
      webhookSecret: 'whsec',
      appBaseUrl: 'https://washbizhub.com',
      fulfilledSessionIds: seenSet,
      onFulfill: async () => {},
      onCreditPackFulfill: async (order) => {
        await grantCreditsIdempotently(store, {
          sessionId: order.sessionId,
          uid: order.uid,
          packId: order.packId,
          creditsToAdd: order.creditsToAdd,
          amountCents: order.amountTotalCents,
          customerEmail: order.buyerEmail,
        });
      },
      onChargeRefunded: async (refund) => {
        refunds.push(refund.chargeId);
      },
    });

  // 1. Unpaid session does NOT unlock credits
  const unpaidRes = await invoke();
  assert.equal(unpaidRes.skippedReason, 'awaiting_async_payment_settlement');
  assert.equal(await store.getBalance('uid_async_user'), 0);

  // 2. async_payment_succeeded settles and grants 5 credits once
  currentEvent = {
    id: 'evt_async_paid',
    type: 'checkout.session.async_payment_succeeded',
    data: {
      object: {
        id: 'cs_async_1',
        payment_status: 'paid',
        amount_total: 4900,
        customer: 'cus_async_1',
        customer_details: { email: 'async@example.com', name: 'Async Buyer' },
        metadata: {
          kind: 'cleanbi_credit_pack',
          userId: 'uid_async_user',
          packId: 'pack_5',
          creditsToAdd: '5',
        },
      },
    },
  };
  const asyncPaidRes = await invoke();
  assert.equal(asyncPaidRes.creditPackFulfilled, true);
  assert.equal(await store.getBalance('uid_async_user'), 5);

  // 3. charge.refunded logs refund idempotently
  currentEvent = {
    id: 'evt_ref_1',
    type: 'charge.refunded',
    data: {
      object: {
        id: 'ch_ref_999',
        payment_intent: 'pi_999',
        customer: 'cus_async_1',
        receipt_email: 'async@example.com',
        amount_refunded: 4900,
        currency: 'usd',
      },
    },
  };
  const refundRes = await invoke();
  assert.equal(refundRes.refundChargeId, 'ch_ref_999');
  assert.deepEqual(refunds, ['ch_ref_999']);

  const refundDupRes = await invoke();
  assert.equal(refundDupRes.duplicate, true);
  assert.deepEqual(refunds, ['ch_ref_999']);
});

test('Stripe Payment Links map accurately to 5-Grade ($49) and 15-Grade ($119) packs with safe query params', () => {
  assert.equal(CREDIT_PACKS.pack_5.paymentLinkUrl, 'https://buy.stripe.com/6oU4gzgHV6oY8obaxe3sI0u');
  assert.equal(CREDIT_PACKS.pack_15.paymentLinkUrl, 'https://buy.stripe.com/4gM6oH9ft28IeMz48Q3sI0v');
  assert.equal(CREDIT_PACKS.pack_15.qrImageUrl, '/assets/aistudio/image_d1f86b35.png');

  const url5 = buildCreditPackPaymentLinkUrl('pack_5', {
    uid: 'uid_buyer_42',
    email: 'Buyer@WashBizHub.com',
  });
  assert.equal(
    url5,
    'https://buy.stripe.com/6oU4gzgHV6oY8obaxe3sI0u?client_reference_id=uid_buyer_42&prefilled_email=buyer%40washbizhub.com'
  );

  // Rejects invalid/injected client_reference_id characters cleanly
  const safe15 = buildCreditPackPaymentLinkUrl('pack_15', {
    uid: 'bad/uid?foo=bar',
    email: 'invalid-email',
  });
  assert.equal(safe15, 'https://buy.stripe.com/4gM6oH9ft28IeMz48Q3sI0v');
});

test('resolveCreditPackFromPaymentLinkAmount handles single packs, $168 cross-sell bundle, and rejects unknown amounts', () => {
  assert.deepEqual(resolveCreditPackFromPaymentLinkAmount(4900), {
    packId: 'pack_5',
    creditsToAdd: 5,
  });
  assert.deepEqual(resolveCreditPackFromPaymentLinkAmount(11900), {
    packId: 'pack_15',
    creditsToAdd: 15,
  });
  // $49 + $119 Stripe cross-sell bundle = $168 -> 20 credits
  assert.deepEqual(resolveCreditPackFromPaymentLinkAmount(16800), {
    packId: 'pack_15',
    creditsToAdd: 20,
  });
  assert.deepEqual(resolveCreditPackFromPaymentLinkAmount(9800), {
    packId: 'pack_5',
    creditsToAdd: 10,
  });
  assert.equal(resolveCreditPackFromPaymentLinkAmount(1234), null);
  assert.equal(resolveCreditPackFromPaymentLinkAmount(0), null);
  assert.equal(resolveCreditPackFromPaymentLinkAmount(-4900), null);
});

test('Stripe Payment Link webhooks fulfill UID-linked orders and auto-claim email-only QR orders only for verified accounts', async () => {
  const store = new InMemoryCreditLedgerStore();
  const fulfilled = new Set<string>();

  let currentEvent: Record<string, unknown> = {
    id: 'evt_plink_uid',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_live_plink_bundle',
        mode: 'payment',
        payment_link: 'plink_15pack_live',
        payment_status: 'paid',
        amount_subtotal: 16800,
        amount_total: 16800,
        client_reference_id: 'uid_direct_link_buyer',
        customer: 'cus_plink_1',
        customer_details: { email: 'direct@example.com', name: 'Direct Buyer' },
        metadata: {},
      },
    },
  };

  const mockStripe: StripeClientLike = {
    customers: { list: async () => ({ data: [] }), create: async () => ({ id: 'cus_1' }) },
    subscriptions: { list: async () => ({ data: [] }) },
    checkout: { sessions: { create: async () => ({ id: 'cs_x', url: 'https://checkout.stripe.com/x' }) } },
    billingPortal: { sessions: { create: async () => ({ url: 'https://billing.stripe.com/x' }) } },
    webhooks: { constructEvent: () => currentEvent },
  };

  const invoke = () =>
    verifyAndProcessStripeWebhook(mockStripe, {
      rawBody: Buffer.from('{}'),
      signature: `t=${Math.floor(Date.now() / 1000)},v1=valid`,
      webhookSecret: 'whsec_test',
      appBaseUrl: 'https://washbizhub.com',
      fulfilledSessionIds: fulfilled,
      onFulfill: async () => {},
      onCreditPackFulfill: async (order) => {
        if (order.uid) {
          await grantCreditsIdempotently(store, {
            sessionId: order.sessionId,
            uid: order.uid,
            packId: order.packId,
            creditsToAdd: order.creditsToAdd,
            amountCents: order.amountTotalCents,
            customerEmail: order.buyerEmail,
          });
        } else if (order.buyerEmail) {
          await store.recordPendingEmailGrant({
            sessionId: order.sessionId,
            email: order.buyerEmail,
            packId: order.packId,
            creditsToAdd: order.creditsToAdd,
            amountCents: order.amountTotalCents,
          });
        }
      },
    });

  // 1. Payment Link with client_reference_id + $168 cross-sell grants 20 credits immediately
  const res1 = await invoke();
  assert.equal(res1.creditPackFulfilled, true);
  assert.equal(await store.getBalance('uid_direct_link_buyer'), 20);

  // 2. Mobile QR scan (no client_reference_id, only buyer email) queues pending grant for 15 credits
  currentEvent = {
    id: 'evt_plink_qr_scan',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_live_qr_15pack',
        mode: 'payment',
        payment_link: 'plink_15pack_qr',
        payment_status: 'paid',
        amount_subtotal: 11900,
        amount_total: 11900,
        client_reference_id: null,
        customer: 'cus_qr_1',
        customer_details: { email: 'qrbuyer@example.com', name: 'QR Scanner' },
        metadata: {},
      },
    },
  };
  const res2 = await invoke();
  assert.equal(res2.creditPackFulfilled, true);

  // 3. Unverified email MUST NOT claim pending QR credits
  const app = express();
  app.use(express.json());
  app.use(
    '/api/credits',
    createCreditPacksRouter({
      verifyUser: async (req) => {
        const auth = req.headers.authorization;
        if (auth === 'Bearer unverified') {
          return {
            ok: true,
            user: {
              uid: 'uid_qr_buyer',
              email: 'qrbuyer@example.com',
              emailVerified: false,
              idToken: 'tok-unverified',
            },
          };
        }
        return {
          ok: true,
          user: {
            uid: 'uid_qr_buyer',
            email: 'qrbuyer@example.com',
            emailVerified: true,
            idToken: 'tok-verified',
          },
        };
      },
      creditStore: store,
      getStripeSecretKey: () => '',
    })
  );

  await withServer(app, async (baseUrl) => {
    const unverifiedResp = await fetch(`${baseUrl}/api/credits/balance`, {
      headers: { Authorization: 'Bearer unverified' },
    });
    const unverifiedData = (await unverifiedResp.json()) as { credits: number };
    assert.equal(unverifiedData.credits, 0);

    // 4. Verified email automatically claims all 15 credits exactly once
    const verifiedResp = await fetch(`${baseUrl}/api/credits/balance`, {
      headers: { Authorization: 'Bearer verified' },
    });
    const verifiedData = (await verifiedResp.json()) as { credits: number };
    assert.equal(verifiedData.credits, 15);

    const repeatResp = await fetch(`${baseUrl}/api/credits/balance`, {
      headers: { Authorization: 'Bearer verified' },
    });
    const repeatData = (await repeatResp.json()) as { credits: number };
    assert.equal(repeatData.credits, 15, 'Pending QR grant must not double-credit on repeat reads');

    // 5. Missing STRIPE_SECRET_KEY returns 503 with verified fallbackPaymentLinkUrl
    const fallbackResp = await fetch(`${baseUrl}/api/credits/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer verified',
      },
      body: JSON.stringify({ packId: 'pack_15' }),
    });
    assert.equal(fallbackResp.status, 503);
    const fallbackBody = (await fallbackResp.json()) as { fallbackPaymentLinkUrl?: string };
    assert.ok(
      fallbackBody.fallbackPaymentLinkUrl?.startsWith(
        'https://buy.stripe.com/4gM6oH9ft28IeMz48Q3sI0v?'
      )
    );
    assert.ok(fallbackBody.fallbackPaymentLinkUrl?.includes('client_reference_id=uid_qr_buyer'));
  });
});



test('POST /api/credits/checkout still returns the Stripe URL when the cart-created hook is wired', async () => {
  // Regression: the hook payload referenced an undefined `baseUrl`, which threw after Stripe
  // had created the session and turned every credit-pack checkout into a 500.
  const store = new InMemoryCreditLedgerStore();
  const mockStripe: StripeClientLike = {
    customers: {
      list: async () => ({ data: [] }),
      create: async () => ({ id: 'cus_hook_1', email: 'buyer@example.com' }),
    },
    subscriptions: { list: async () => ({ data: [] }) },
    checkout: {
      sessions: {
        create: async () => ({ id: 'cs_hook_1', url: 'https://checkout.stripe.com/c/pay/cs_hook_1' }),
        retrieve: async (sessionId) => ({ id: sessionId, payment_status: 'unpaid', metadata: {} }),
      },
    },
    billingPortal: { sessions: { create: async () => ({ url: 'https://billing.stripe.com/p/x' }) } },
    webhooks: {
      constructEvent: () => {
        throw new Error('Not used');
      },
    },
  };
  const verifyUser: VerifyUserFn = async () => ({
    ok: true,
    user: { uid: 'uid_hook_1', email: 'buyer@example.com', emailVerified: true, idToken: 't' },
  });
  const carts: Array<{ appBaseUrl: string; sessionId: string }> = [];

  const app = express();
  app.use(express.json());
  app.use(
    '/api/credits',
    createCreditPacksRouter({
      verifyUser,
      creditStore: store,
      getStripeSecretKey: () => 'sk_test_mock_secret',
      createStripe: () => mockStripe,
      resolveAppBaseUrl: () => 'https://washbizhub.com',
      env: {},
      onCheckoutCreated: async (cart) => {
        carts.push({ appBaseUrl: cart.appBaseUrl, sessionId: cart.sessionId });
      },
    })
  );

  await withServer(app, async (baseUrl) => {
    const resp = await fetch(`${baseUrl}/api/credits/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' },
      body: JSON.stringify({ packId: 'pack_5', returnUrl: '/pricing#credit-packs' }),
    });
    assert.equal(resp.status, 200);
    const body = (await resp.json()) as { ok: boolean; url: string };
    assert.equal(body.ok, true);
    assert.equal(body.url, 'https://checkout.stripe.com/c/pay/cs_hook_1');
  });

  assert.deepEqual(carts, [{ appBaseUrl: 'https://washbizhub.com', sessionId: 'cs_hook_1' }]);
});
