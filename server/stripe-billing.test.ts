import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCheckoutIdempotencyKey,
  checkActiveProSubscriptionForEmail,
  createCustomerBillingPortal,
  createProtectedCheckoutOrPortal,
  getStatementDescriptor,
  resolveServerPricing,
  selectStripeWebhookVerificationSecret,
  ServerEntitlementStore,
  StripeWebhookSignatureError,
  verifyAndProcessStripeWebhook,
  verifyStripeCheckoutSession,
  type StripeClientLike,
  type StripeCustomerLike,
  type StripeSubscriptionLike,
} from './stripe-billing.ts';

function makeMockStripe(opts?: {
  customers?: StripeCustomerLike[];
  subscriptions?: StripeSubscriptionLike[];
}) {
  const customers = [...(opts?.customers ?? [])];
  const subscriptions = [...(opts?.subscriptions ?? [])];
  const createdCustomers: Array<Record<string, unknown>> = [];
  const createdSessions: Array<{
    params: Record<string, unknown>;
    idempotencyKey?: string;
  }> = [];
  const createdPortals: Array<{ customer: string; return_url: string }> = [];

  const client: StripeClientLike = {
    customers: {
      retrieve: async (id: string) => {
        const match = customers.find((c) => c.id === id);
        if (!match) throw new Error('No such customer');
        return match;
      },
      list: async ({ email }) => ({
        data: customers.filter(
          (c) => (c.email ?? '').toLowerCase() === email.toLowerCase()
        ),
      }),
      create: async (params) => {
        const created: StripeCustomerLike = {
          id: `cus_new_${customers.length + 1}`,
          email: params.email,
        };
        customers.push(created);
        createdCustomers.push(params);
        return created;
      },
    },
    subscriptions: {
      list: async () => ({ data: subscriptions }),
    },
    checkout: {
      sessions: {
        create: async (params, options) => {
          createdSessions.push({
            params,
            idempotencyKey: options?.idempotencyKey,
          });
          return {
            id: `cs_test_${createdSessions.length}`,
            url: `https://checkout.stripe.com/pay/cs_test_${createdSessions.length}`,
          };
        },
      },
    },
    billingPortal: {
      sessions: {
        create: async (params) => {
          createdPortals.push(params);
          return {
            id: `bps_test_${createdPortals.length}`,
            url: `https://billing.stripe.com/session/bps_test_${createdPortals.length}`,
          };
        },
      },
    },
    webhooks: {
      constructEvent: (payload, sig, secret) => {
        if (sig !== 'valid_sig' || secret !== 'whsec_test') {
          throw new Error('Invalid Stripe signature');
        }
        return JSON.parse(String(payload));
      },
    },
  };

  return { client, createdCustomers, createdSessions, createdPortals };
}

test('resolveServerPricing resolves all 9 paid tiers strictly from server config and rejects free/unknown', () => {
  assert.equal(resolveServerPricing('full_cleanbi').unitAmountCents, 4900);
  assert.equal(resolveServerPricing('acquisition_memo').unitAmountCents, 12900);
  assert.equal(resolveServerPricing('buyer_bundle').unitAmountCents, 24900);
  assert.equal(resolveServerPricing('pro_monthly').unitAmountCents, 14900);
  assert.equal(resolveServerPricing('broker_elite').unitAmountCents, 39900);
  assert.equal(resolveServerPricing('template_business_plan').unitAmountCents, 4900);
  assert.equal(resolveServerPricing('template_startup_budget').unitAmountCents, 3900);
  assert.equal(resolveServerPricing('template_equipment_planner').unitAmountCents, 3900);
  assert.equal(resolveServerPricing('template_operator_vault').unitAmountCents, 9900);

  assert.throws(() => resolveServerPricing('free_grade'), /Unsupported/);
  assert.throws(() => resolveServerPricing('custom_hack'), /Unsupported/);
});

test('statement descriptors are strictly <= 22 ASCII chars with WASHBIZHUB prefix', () => {
  const tiers = [
    'full_cleanbi',
    'acquisition_memo',
    'buyer_bundle',
    'pro_monthly',
    'broker_elite',
    'template_business_plan',
    'template_startup_budget',
    'template_equipment_planner',
    'template_operator_vault',
  ] as const;

  for (const tier of tiers) {
    const desc = getStatementDescriptor(tier);
    assert.ok(desc.startsWith('WASHBIZHUB'), `Missing WASHBIZHUB prefix: ${desc}`);
    assert.ok(desc.length <= 22, `Descriptor exceeds 22 chars: ${desc}`);
    assert.ok(/^[A-Z0-9 ]+$/.test(desc), `Non-ASCII chars in descriptor: ${desc}`);
  }
});

test('template SKU checkout routes success and cancel URLs to /templates with tier and session_id', async () => {
  const { client, createdSessions } = makeMockStripe();
  const outcome = await createProtectedCheckoutOrPortal(client, {
    tierId: 'template_operator_vault',
    buyerEmail: 'operator@example.com',
    buyerName: 'Alex Operator',
    appBaseUrl: 'https://washbizhub.com',
  });

  assert.equal(outcome.action, 'checkout');
  assert.equal(outcome.unitAmountCents, 9900);
  assert.equal(createdSessions.length, 1);

  const params = createdSessions[0].params;
  assert.match(
    String(params.success_url),
    /^https:\/\/washbizhub\.com\/templates\?checkout=success&order=WBH-[A-Z0-9-]+&tier=template_operator_vault&session_id=\{CHECKOUT_SESSION_ID\}$/
  );
  assert.equal(
    params.cancel_url,
    'https://washbizhub.com/templates?checkout=cancelled&tier=template_operator_vault'
  );
  const piData = params.payment_intent_data as { statement_descriptor?: string };
  assert.equal(piData.statement_descriptor, 'WASHBIZHUB VAULT BDL');
});

test('non-template tiers bought from /templates (returnToTemplates) return to /templates, not the homepage', async () => {
  const { client, createdSessions } = makeMockStripe();
  const outcome = await createProtectedCheckoutOrPortal(client, {
    tierId: 'pro_monthly',
    buyerEmail: 'operator@example.com',
    buyerName: 'Alex Operator',
    appBaseUrl: 'https://washbizhub.com',
    returnToTemplates: true,
  });

  assert.equal(outcome.action, 'checkout');
  assert.equal(createdSessions.length, 1);
  const params = createdSessions[0].params;
  assert.match(
    String(params.success_url),
    /^https:\/\/washbizhub\.com\/templates\?checkout=success&order=WBH-[A-Z0-9-]+&tier=pro_monthly&session_id=\{CHECKOUT_SESSION_ID\}$/
  );
  assert.equal(
    params.cancel_url,
    'https://washbizhub.com/templates?checkout=cancelled&tier=pro_monthly'
  );
});

test('non-template tiers without returnToTemplates still return to the homepage', async () => {
  const { client, createdSessions } = makeMockStripe();
  const outcome = await createProtectedCheckoutOrPortal(client, {
    tierId: 'pro_monthly',
    buyerEmail: 'operator@example.com',
    buyerName: 'Alex Operator',
    appBaseUrl: 'https://washbizhub.com',
  });

  assert.equal(outcome.action, 'checkout');
  const params = createdSessions[0].params;
  assert.match(String(params.success_url), /^https:\/\/washbizhub\.com\/\?checkout=success&/);
  assert.equal(
    params.cancel_url,
    'https://washbizhub.com/?checkout=cancelled&tier=pro_monthly#pricing'
  );
});

test('createProtectedCheckoutOrPortal reuses existing customer by stripeCustomerId and embeds dispute protection + idempotencyKey', async () => {
  const { client, createdCustomers, createdSessions } = makeMockStripe({
    customers: [{ id: 'cus_stored_123', email: 'buyer@example.com' }],
  });

  const outcome = await createProtectedCheckoutOrPortal(client, {
    tierId: 'acquisition_memo',
    buyerEmail: 'BUYER@example.com',
    buyerName: 'Jordan Mercer',
    address: '410 Oak Ave, Dallas, TX',
    existingStripeCustomerId: 'cus_stored_123',
    clientRequestId: 'req-abc-1',
    appBaseUrl: 'https://washbizhub.com',
  });

  assert.equal(outcome.action, 'checkout');
  assert.equal(outcome.customerId, 'cus_stored_123');
  assert.equal(outcome.customerReused, true);
  assert.equal(outcome.unitAmountCents, 12900);
  assert.equal(createdCustomers.length, 0);
  assert.equal(createdSessions.length, 1);

  const sessionCall = createdSessions[0];
  assert.equal(
    sessionCall.idempotencyKey,
    buildCheckoutIdempotencyKey({
      email: 'buyer@example.com',
      tierId: 'acquisition_memo',
      address: '410 Oak Ave, Dallas, TX',
      clientRequestId: 'req-abc-1',
    })
  );

  const customText = sessionCall.params.custom_text as {
    submit?: { message?: string };
  };
  assert.match(customText.submit?.message ?? '', /https:\/\/washbizhub\.com\/refund-policy/);

  const piData = sessionCall.params.payment_intent_data as {
    statement_descriptor?: string;
  };
  assert.equal(piData.statement_descriptor, 'WASHBIZHUB MEMO');
});

test('createProtectedCheckoutOrPortal blocks duplicate active/trialing subscription and returns Billing Portal URL instead', async () => {
  const { client, createdSessions, createdPortals } = makeMockStripe({
    customers: [{ id: 'cus_sub_99', email: 'pro@example.com' }],
    subscriptions: [
      {
        id: 'sub_active_1',
        status: 'active',
        metadata: { tierId: 'pro_monthly' },
      },
    ],
  });

  const outcome = await createProtectedCheckoutOrPortal(client, {
    tierId: 'pro_monthly',
    buyerEmail: 'pro@example.com',
    buyerName: 'Pro Buyer',
    appBaseUrl: 'https://washbizhub.com',
  });

  assert.equal(outcome.action, 'billing_portal');
  assert.equal(outcome.existingSubscriptionId, 'sub_active_1');
  assert.match(outcome.url, /billing\.stripe\.com/);
  assert.equal(createdSessions.length, 0, 'Must NEVER create a duplicate checkout session');
  assert.equal(createdPortals.length, 1);
});

test('createCustomerBillingPortal returns 404 cleanly when customer does not exist', async () => {
  const { client } = makeMockStripe({ customers: [] });
  const result = await createCustomerBillingPortal(client, {
    email: 'missing@example.com',
    returnUrl: 'https://washbizhub.com/refund-policy',
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 404);
  }
});

test('verifyAndProcessStripeWebhook verifies signature, deduplicates retries, and passes Billing Portal URL to fulfillment', async () => {
  const { client } = makeMockStripe();
  const fulfilled: Array<{ orderId: string; billingPortalUrl: string; tierId: string }> = [];
  const fulfilledSet = new Set<string>();

  const payload = JSON.stringify({
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_live_555',
        customer: 'cus_live_555',
        amount_total: 12900,
        client_reference_id: 'WBH-555001',
        metadata: {
          orderId: 'WBH-555001',
          tierId: 'acquisition_memo',
          buyerEmail: 'buyer@example.com',
          buyerName: 'Jordan Mercer',
          address: '410 Oak Ave, Dallas, TX',
        },
      },
    },
  });

  // Invalid signature must throw
  await assert.rejects(() =>
    verifyAndProcessStripeWebhook(client, {
      rawBody: payload,
      signature: 'bad_sig',
      webhookSecret: 'whsec_test',
      appBaseUrl: 'https://washbizhub.com',
      fulfilledSessionIds: fulfilledSet,
      onFulfill: async () => {},
    })
  );

  // Valid signature fulfills once
  const first = await verifyAndProcessStripeWebhook(client, {
    rawBody: payload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    onFulfill: async (order) => {
      fulfilled.push({
        orderId: order.orderId,
        billingPortalUrl: order.billingPortalUrl,
        tierId: order.tierId,
      });
    },
  });

  assert.equal(first.fulfilledOrderId, 'WBH-555001');
  assert.equal(fulfilled.length, 1);
  assert.match(fulfilled[0].billingPortalUrl, /billing\.stripe\.com/);

  // Duplicate webhook retry is safely ignored
  const retry = await verifyAndProcessStripeWebhook(client, {
    rawBody: payload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    onFulfill: async () => {
      fulfilled.push({ orderId: 'SHOULD_NOT_RUN', billingPortalUrl: '', tierId: '' });
    },
  });

  assert.equal(retry.duplicate, true);
  assert.equal(fulfilled.length, 1);
});

test('verifyAndProcessStripeWebhook never mis-fulfills Excel Vault Payment Link purchases as credit packs or tiers', async () => {
  const { client } = makeMockStripe();
  const fulfilledSet = new Set<string>();
  let tierFulfillCount = 0;
  let creditFulfillCount = 0;

  // XLS-07 Pro Forma is $49 — exactly the amount the credit-pack Payment Link
  // resolver maps to a 5-credit pack. The Excel payment_link ID must win.
  const payload = JSON.stringify({
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_live_excel_1',
        mode: 'payment',
        payment_status: 'paid',
        payment_link: 'plink_1UhiobGL1nWJiIGoYWspkwdo',
        amount_total: 4900,
        amount_subtotal: 4900,
        customer: 'cus_excel_1',
        customer_details: { email: 'buyer@example.com', name: 'Excel Buyer' },
        metadata: {},
      },
    },
  });

  const res = await verifyAndProcessStripeWebhook(client, {
    rawBody: payload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    onFulfill: async () => {
      tierFulfillCount += 1;
    },
    onCreditPackFulfill: async () => {
      creditFulfillCount += 1;
    },
  });

  assert.equal(res.received, true);
  assert.equal(res.skippedReason, 'excel_vault_payment_link_no_server_delivery');
  assert.equal(tierFulfillCount, 0);
  assert.equal(creditFulfillCount, 0);
});

test('verifyAndProcessStripeWebhook handles invoice.payment_succeeded renewals, skips initial subscription_create duplicate, and fires invoice.payment_failed dunning', async () => {
  const { client } = makeMockStripe();
  const fulfilledSet = new Set<string>();
  const paidInvoices: Array<{ invoiceId: string; tierId: string; billingPortalUrl: string }> = [];
  const failedInvoices: Array<{ invoiceId: string; failureReason: string; billingPortalUrl: string }> = [];

  // 1. Initial subscription_create invoice is skipped (checkout.session.completed already sends receipt)
  const initialInvoicePayload = JSON.stringify({
    id: 'evt_inv_init',
    type: 'invoice.payment_succeeded',
    data: {
      object: {
        id: 'in_initial_1',
        billing_reason: 'subscription_create',
        customer: 'cus_pro_1',
        customer_email: 'pro@example.com',
        customer_name: 'Pro Buyer',
        amount_paid: 14900,
        metadata: { tierId: 'pro_monthly' },
      },
    },
  });

  const initialRes = await verifyAndProcessStripeWebhook(client, {
    rawBody: initialInvoicePayload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    onFulfill: async () => {},
    onInvoicePaid: async (inv) => {
      paidInvoices.push({
        invoiceId: inv.invoiceId,
        tierId: inv.tierId,
        billingPortalUrl: inv.billingPortalUrl,
      });
    },
  });
  assert.equal(initialRes.skippedReason, 'initial_checkout_receipt_handled_by_checkout_session_completed');
  assert.equal(paidInvoices.length, 0);

  // 2. Recurring subscription_cycle renewal sends receipt once and deduplicates retries
  const renewalPayload = JSON.stringify({
    id: 'evt_inv_renew',
    type: 'invoice.payment_succeeded',
    data: {
      object: {
        id: 'in_renew_2',
        billing_reason: 'subscription_cycle',
        customer: 'cus_pro_1',
        customer_email: 'pro@example.com',
        customer_name: 'Pro Buyer',
        amount_paid: 14900,
        subscription: 'sub_pro_1',
      },
    },
  });

  const renewRes = await verifyAndProcessStripeWebhook(client, {
    rawBody: renewalPayload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    onFulfill: async () => {},
    onInvoicePaid: async (inv) => {
      paidInvoices.push({
        invoiceId: inv.invoiceId,
        tierId: inv.tierId,
        billingPortalUrl: inv.billingPortalUrl,
      });
    },
  });
  assert.equal(renewRes.invoiceId, 'in_renew_2');
  assert.equal(paidInvoices.length, 1);
  assert.equal(paidInvoices[0].tierId, 'pro_monthly');
  assert.match(paidInvoices[0].billingPortalUrl, /billing\.stripe\.com/);

  const renewRetry = await verifyAndProcessStripeWebhook(client, {
    rawBody: renewalPayload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    onFulfill: async () => {},
    onInvoicePaid: async () => {
      paidInvoices.push({ invoiceId: 'DUPLICATE', tierId: '', billingPortalUrl: '' });
    },
  });
  assert.equal(renewRetry.duplicate, true);
  assert.equal(paidInvoices.length, 1);

  // 3. invoice.payment_failed triggers polite dunning with Stripe Billing Portal link
  const failedPayload = JSON.stringify({
    id: 'evt_inv_fail',
    type: 'invoice.payment_failed',
    data: {
      object: {
        id: 'in_fail_3',
        customer: 'cus_broker_1',
        customer_email: 'broker@example.com',
        customer_name: 'Broker Member',
        amount_due: 39900,
        subscription: 'sub_broker_1',
        last_finalization_error: { message: 'Card expired' },
      },
    },
  });

  const failRes = await verifyAndProcessStripeWebhook(client, {
    rawBody: failedPayload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    onFulfill: async () => {},
    onPaymentFailed: async (failed) => {
      failedInvoices.push({
        invoiceId: failed.invoiceId,
        failureReason: failed.failureReason,
        billingPortalUrl: failed.billingPortalUrl,
      });
    },
  });
  assert.equal(failRes.invoiceId, 'in_fail_3');
  assert.equal(failedInvoices.length, 1);
  assert.equal(failedInvoices[0].failureReason, 'Card expired');
  assert.match(failedInvoices[0].billingPortalUrl, /billing\.stripe\.com/);
});

test('verifyAndProcessStripeWebhook rejects stale replayed Stripe-Signature timestamps outside 300s window', async () => {
  const { client } = makeMockStripe();
  // Override mock constructEvent to accept t=<ts>,v1=valid
  client.webhooks.constructEvent = (payload, sig, secret) => {
    if (!sig.includes('v1=valid') || secret !== 'whsec_test') {
      throw new Error('Invalid Stripe signature');
    }
    return JSON.parse(String(payload));
  };

  const payload = JSON.stringify({
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_replay_1', amount_total: 4900, metadata: { tierId: 'full_cleanbi' } } },
  });

  const nowSec = 1_750_000_000;
  const staleTimestamp = nowSec - 600; // 10 minutes old (> 300s tolerance)

  await assert.rejects(
    () =>
      verifyAndProcessStripeWebhook(client, {
        rawBody: payload,
        signature: `t=${staleTimestamp},v1=valid`,
        webhookSecret: 'whsec_test',
        appBaseUrl: 'https://washbizhub.com',
        fulfilledSessionIds: new Set<string>(),
        nowSec,
        toleranceSeconds: 300,
        onFulfill: async () => {},
      }),
    /replay tolerance/i
  );
});

const DUAL_LIVE_SECRET = 'whsec_live_mode_secret';
const DUAL_TEST_SECRET = 'whsec_test_mode_secret';

/**
 * Mock whose constructEvent models real Stripe verification: a signature only
 * verifies under the secret that produced it (`valid_for:<secret>`), and every
 * call's secret is recorded so tests can prove WHICH secret the handler chose.
 */
function makeModeAwareStripe() {
  const { client } = makeMockStripe();
  const constructCalls: Array<{ secret: string }> = [];
  client.webhooks.constructEvent = (payload, sig, secret) => {
    constructCalls.push({ secret });
    if (sig !== `valid_for:${secret}`) {
      throw new Error('Invalid Stripe signature');
    }
    return JSON.parse(String(payload));
  };
  return { client, constructCalls };
}

function dualSecretCheckoutPayload(livemode: boolean, suffix: string) {
  return JSON.stringify({
    id: `evt_dual_${suffix}`,
    type: 'checkout.session.completed',
    livemode,
    data: {
      object: {
        id: `cs_dual_${suffix}`,
        customer: `cus_dual_${suffix}`,
        amount_total: 4900,
        client_reference_id: `WBH-DUAL-${suffix}`,
        metadata: {
          orderId: `WBH-DUAL-${suffix}`,
          tierId: 'full_cleanbi',
          buyerEmail: 'dual@example.com',
          buyerName: 'Dual Mode Buyer',
          address: '1 Mode Way, Dallas, TX',
        },
      },
    },
  });
}

test('selectStripeWebhookVerificationSecret picks by livemode and defaults to live', () => {
  const liveBody = JSON.stringify({ livemode: true, type: 'checkout.session.completed' });
  const testBody = JSON.stringify({ livemode: false, type: 'checkout.session.completed' });
  const noFlagBody = JSON.stringify({ type: 'checkout.session.completed' });

  assert.equal(
    selectStripeWebhookVerificationSecret(liveBody, {
      liveSecret: DUAL_LIVE_SECRET,
      testSecret: DUAL_TEST_SECRET,
    }),
    DUAL_LIVE_SECRET
  );
  assert.equal(
    selectStripeWebhookVerificationSecret(Buffer.from(testBody), {
      liveSecret: DUAL_LIVE_SECRET,
      testSecret: DUAL_TEST_SECRET,
    }),
    DUAL_TEST_SECRET
  );
  // Missing flag or unreadable body keeps the historical live-secret behavior.
  assert.equal(
    selectStripeWebhookVerificationSecret(noFlagBody, {
      liveSecret: DUAL_LIVE_SECRET,
      testSecret: DUAL_TEST_SECRET,
    }),
    DUAL_LIVE_SECRET
  );
  assert.equal(
    selectStripeWebhookVerificationSecret('not json at all', {
      liveSecret: DUAL_LIVE_SECRET,
      testSecret: DUAL_TEST_SECRET,
    }),
    DUAL_LIVE_SECRET
  );
  // Test-mode with no test secret configured is a hard rejection.
  assert.throws(
    () =>
      selectStripeWebhookVerificationSecret(testBody, { liveSecret: DUAL_LIVE_SECRET }),
    (err: unknown) =>
      err instanceof StripeWebhookSignatureError && /STRIPE_WEBHOOK_SECRET_TEST/.test(err.message)
  );
});

test('verifyAndProcessStripeWebhook verifies test-mode events with the test secret and fulfills', async () => {
  const { client, constructCalls } = makeModeAwareStripe();
  const fulfilled: string[] = [];

  const result = await verifyAndProcessStripeWebhook(client, {
    rawBody: dualSecretCheckoutPayload(false, 'testok'),
    signature: `valid_for:${DUAL_TEST_SECRET}`,
    webhookSecret: DUAL_LIVE_SECRET,
    webhookSecretTest: DUAL_TEST_SECRET,
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: new Set<string>(),
    onFulfill: async (order) => {
      fulfilled.push(order.orderId);
    },
  });

  assert.equal(result.fulfilledOrderId, 'WBH-DUAL-testok');
  assert.deepEqual(fulfilled, ['WBH-DUAL-testok']);
  // Verification ran against the TEST secret, never the live one.
  assert.deepEqual(constructCalls, [{ secret: DUAL_TEST_SECRET }]);
});

test('verifyAndProcessStripeWebhook rejects a test-mode event signed with the live secret', async () => {
  const { client, constructCalls } = makeModeAwareStripe();

  await assert.rejects(
    () =>
      verifyAndProcessStripeWebhook(client, {
        rawBody: dualSecretCheckoutPayload(false, 'wrongsig'),
        signature: `valid_for:${DUAL_LIVE_SECRET}`,
        webhookSecret: DUAL_LIVE_SECRET,
        webhookSecretTest: DUAL_TEST_SECRET,
        appBaseUrl: 'https://washbizhub.com',
        fulfilledSessionIds: new Set<string>(),
        onFulfill: async () => {},
      }),
    (err: unknown) => err instanceof StripeWebhookSignatureError
  );
  // It tried the test secret (mode-selected) and did NOT fall back to live.
  assert.deepEqual(constructCalls, [{ secret: DUAL_TEST_SECRET }]);
});

test('verifyAndProcessStripeWebhook verifies live events with the live secret only', async () => {
  const { client, constructCalls } = makeModeAwareStripe();
  const fulfilled: string[] = [];

  const result = await verifyAndProcessStripeWebhook(client, {
    rawBody: dualSecretCheckoutPayload(true, 'liveok'),
    signature: `valid_for:${DUAL_LIVE_SECRET}`,
    webhookSecret: DUAL_LIVE_SECRET,
    webhookSecretTest: DUAL_TEST_SECRET,
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: new Set<string>(),
    onFulfill: async (order) => {
      fulfilled.push(order.orderId);
    },
  });

  assert.equal(result.fulfilledOrderId, 'WBH-DUAL-liveok');
  assert.deepEqual(fulfilled, ['WBH-DUAL-liveok']);
  assert.deepEqual(constructCalls, [{ secret: DUAL_LIVE_SECRET }]);

  // A live event signed with the TEST secret must not verify.
  const second = makeModeAwareStripe();
  await assert.rejects(
    () =>
      verifyAndProcessStripeWebhook(second.client, {
        rawBody: dualSecretCheckoutPayload(true, 'livetestsig'),
        signature: `valid_for:${DUAL_TEST_SECRET}`,
        webhookSecret: DUAL_LIVE_SECRET,
        webhookSecretTest: DUAL_TEST_SECRET,
        appBaseUrl: 'https://washbizhub.com',
        fulfilledSessionIds: new Set<string>(),
        onFulfill: async () => {},
      }),
    (err: unknown) => err instanceof StripeWebhookSignatureError
  );
  assert.deepEqual(second.constructCalls, [{ secret: DUAL_LIVE_SECRET }]);
});

test('verifyAndProcessStripeWebhook rejects test-mode events when the test secret is unset', async () => {
  const { client, constructCalls } = makeModeAwareStripe();

  await assert.rejects(
    () =>
      verifyAndProcessStripeWebhook(client, {
        rawBody: dualSecretCheckoutPayload(false, 'nosecret'),
        signature: `valid_for:${DUAL_TEST_SECRET}`,
        webhookSecret: DUAL_LIVE_SECRET,
        // webhookSecretTest intentionally omitted — production default today.
        appBaseUrl: 'https://washbizhub.com',
        fulfilledSessionIds: new Set<string>(),
        onFulfill: async () => {},
      }),
    (err: unknown) =>
      err instanceof StripeWebhookSignatureError && /STRIPE_WEBHOOK_SECRET_TEST/.test(err.message)
  );
  // Rejected before any verification attempt — no secret exists to verify with.
  assert.deepEqual(constructCalls, []);
});

test('verifyAndProcessStripeWebhook prevents duplicate fulfillment across server restarts using persistent claimEventKey', async () => {
  const { client } = makeMockStripe();
  const persistedKeys = new Set<string>();
  const claimEventKey = async (dedupKey: string) => {
    if (persistedKeys.has(dedupKey)) return { claimed: false };
    persistedKeys.add(dedupKey);
    return { claimed: true };
  };

  const payload = JSON.stringify({
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_restart_safe_777',
        customer: 'cus_restart_1',
        amount_total: 4900,
        client_reference_id: 'WBH-777001',
        metadata: {
          orderId: 'WBH-777001',
          tierId: 'full_cleanbi',
          buyerEmail: 'buyer@example.com',
          buyerName: 'Casey Buyer',
          address: '900 Main St, Austin, TX',
        },
      },
    },
  });

  let fulfillCalls = 0;

  // Instance 1 processes event with a fresh in-memory Set
  const first = await verifyAndProcessStripeWebhook(client, {
    rawBody: payload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: new Set<string>(),
    claimEventKey,
    onFulfill: async () => {
      fulfillCalls += 1;
    },
  });
  assert.equal(first.duplicate, undefined);
  assert.equal(first.fulfilledOrderId, 'WBH-777001');
  assert.equal(fulfillCalls, 1);

  // Instance 2 (after server restart) has an EMPTY in-memory Set, but shares persistent claimEventKey
  const afterRestart = await verifyAndProcessStripeWebhook(client, {
    rawBody: payload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: new Set<string>(),
    claimEventKey,
    onFulfill: async () => {
      fulfillCalls += 1;
    },
  });
  assert.equal(afterRestart.duplicate, true);
  assert.equal(fulfillCalls, 1, 'Fulfillment handler must NOT re-execute after server restart');
});

test('resolveServerPricing & createProtectedCheckoutOrPortal support annual Operator Pro, Broker Elite, and standalone Service Guy AI Pro', async () => {
  assert.equal(resolveServerPricing('pro_annual').unitAmountCents, 142800);
  assert.equal(resolveServerPricing('broker_elite_annual').unitAmountCents, 382800);
  assert.equal(resolveServerPricing('service_guy_pro').unitAmountCents, 4900);
  assert.equal(resolveServerPricing('service_guy_pro_annual').unitAmountCents, 46800);

  for (const tier of [
    'pro_annual',
    'broker_elite_annual',
    'service_guy_pro',
    'service_guy_pro_annual',
  ] as const) {
    const desc = getStatementDescriptor(tier);
    assert.ok(desc.length <= 22, `descriptor too long for ${tier}: ${desc}`);
    assert.ok(desc.startsWith('WASHBIZHUB'), `descriptor missing brand prefix for ${tier}`);
  }

  const { client, createdSessions } = makeMockStripe();
  const outcome = await createProtectedCheckoutOrPortal(client, {
    tierId: 'pro_annual',
    buyerEmail: 'annual@example.com',
    buyerName: 'Annual Operator',
    appBaseUrl: 'https://washbizhub.com',
  });
  assert.equal(outcome.action, 'checkout');
  assert.equal(outcome.unitAmountCents, 142800);
  const lineItem = (createdSessions[0].params.line_items as Array<{ price_data: { recurring?: { interval?: string } } }>)[0];
  assert.equal(lineItem.price_data.recurring?.interval, 'year');
});

test('checkActiveProSubscriptionForEmail distinguishes Service Guy AI Pro from full Operator Pro', async () => {
  const { client } = makeMockStripe({
    customers: [{ id: 'cus_tech_1', email: 'tech@example.com' }],
    subscriptions: [
      {
        id: 'sub_tech_1',
        status: 'active',
        metadata: { tierId: 'service_guy_pro' },
        items: { data: [{ price: { unit_amount: 4900, recurring: { interval: 'month' } } }] },
      },
    ],
  });

  const ent = await checkActiveProSubscriptionForEmail(client, 'tech@example.com');
  assert.equal(ent.hasActivePro, false);
  assert.equal(ent.hasServiceGuyPro, true);
  assert.equal(ent.tierId, null);
  assert.equal(ent.serviceGuyTierId, 'service_guy_pro');
});

test('Service Guy AI Pro ($49/mo) upgrading to Operator Pro ($149/mo) applies 100% credit coupon and cancels superseded sub on webhook completion', async () => {
  const createdCoupons: Array<Record<string, unknown>> = [];
  const canceledSubIds: string[] = [];

  const { client, createdSessions } = makeMockStripe({
    customers: [{ id: 'cus_upgrade_1', email: 'upgrade@example.com' }],
    subscriptions: [
      {
        id: 'sub_service_guy_active',
        customer: 'cus_upgrade_1',
        status: 'active',
        metadata: { tierId: 'service_guy_pro' },
        items: { data: [{ price: { unit_amount: 4900, recurring: { interval: 'month' } } }] },
      },
    ],
  });

  client.coupons = {
    create: async (params) => {
      createdCoupons.push(params);
      return { id: 'cpn_upgrade_4900' };
    },
  };
  client.subscriptions.cancel = async (id) => {
    canceledSubIds.push(id);
    return { id, status: 'canceled' };
  };

  // 1. Upgrading from Service Guy AI Pro -> Operator Pro must NOT redirect to portal as duplicate;
  //    it must create checkout with a $49 (4900c) one-time coupon and record upgradeFromSubscriptionId.
  const outcome = await createProtectedCheckoutOrPortal(client, {
    tierId: 'pro_monthly',
    buyerEmail: 'upgrade@example.com',
    buyerName: 'Upgrading Operator',
    appBaseUrl: 'https://washbizhub.com',
  });

  assert.equal(outcome.action, 'checkout');
  assert.equal(outcome.upgradeCreditCents, 4900);
  assert.equal(outcome.upgradeFromTierId, 'service_guy_pro');
  assert.equal(createdCoupons.length, 1);
  assert.equal(createdCoupons[0].amount_off, 4900);
  assert.equal(createdCoupons[0].duration, 'once');

  const sessionParams = createdSessions[0].params;
  assert.deepEqual(sessionParams.discounts, [{ coupon: 'cpn_upgrade_4900' }]);
  assert.equal(sessionParams.allow_promotion_codes, undefined);
  assert.equal(
    (sessionParams.metadata as Record<string, string>).upgradeFromSubscriptionId,
    'sub_service_guy_active'
  );

  // 2. When checkout.session.completed fires, the superseded Service Guy subscription is canceled
  const store = new ServerEntitlementStore();
  const payload = JSON.stringify({
    id: 'evt_upgrade_done',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_upgrade_1',
        customer: 'cus_upgrade_1',
        customer_email: 'upgrade@example.com',
        payment_status: 'paid',
        amount_total: 10000,
        subscription: 'sub_operator_pro_new',
        metadata: {
          tierId: 'pro_monthly',
          orderId: 'WBH-UPG-1',
          upgradeCreditCents: '4900',
          upgradeFromTierId: 'service_guy_pro',
          upgradeFromSubscriptionId: 'sub_service_guy_active',
        },
      },
    },
  });

  const wh = await verifyAndProcessStripeWebhook(client, {
    rawBody: payload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: new Set<string>(),
    onFulfill: async (f) => {
      store.recordCheckoutFulfilled(f);
    },
  });

  assert.equal(wh.received, true);
  assert.deepEqual(canceledSubIds, ['sub_service_guy_active']);
  const ent = store.getByEmail('upgrade@example.com');
  assert.equal(ent?.hasActivePro, true);
  assert.equal(ent?.tierId, 'pro_monthly');
});

test('Webhook subscription lifecycle (updated/deleted) and charge.refunded update ServerEntitlementStore and revoke verifyStripeCheckoutSession', async () => {
  const store = new ServerEntitlementStore();
  const { client } = makeMockStripe({
    customers: [{ id: 'cus_life_1', email: 'life@example.com' }],
  });
  client.customers.retrieve = async () => ({ id: 'cus_life_1', email: 'life@example.com' });
  client.checkout.sessions.retrieve = async (id) => ({
    id,
    payment_status: 'paid',
    status: 'complete',
    amount_total: 12900,
    customer_email: 'life@example.com',
    payment_intent: 'pi_life_1',
    metadata: { tierId: 'acquisition_memo', orderId: 'WBH-LIFE-1' },
  });

  // 1. Checkout verified while paid and unrefunded
  const verifiedBefore = await verifyStripeCheckoutSession(client, 'cs_life_1', store);
  assert.equal(verifiedBefore.verified, true);
  assert.equal(verifiedBefore.refunded, false);
  assert.equal(verifiedBefore.tierId, 'acquisition_memo');

  // 2. Subscription created -> active, then updated -> past_due, then deleted -> canceled
  const fulfilledSet = new Set<string>();
  const sendSubEvent = (id: string, type: string, status: string, cancelAtPeriodEnd = false) =>
    verifyAndProcessStripeWebhook(client, {
      rawBody: JSON.stringify({
        id,
        type,
        data: {
          object: {
            id: 'sub_life_1',
            customer: 'cus_life_1',
            status,
            cancel_at_period_end: cancelAtPeriodEnd,
            current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30,
            metadata: { tierId: 'pro_monthly' },
            items: { data: [{ price: { unit_amount: 14900, recurring: { interval: 'month' } } }] },
          },
        },
      }),
      signature: 'valid_sig',
      webhookSecret: 'whsec_test',
      appBaseUrl: 'https://washbizhub.com',
      fulfilledSessionIds: fulfilledSet,
      onFulfill: async () => {},
      onSubscriptionLifecycle: async (ev) => {
        store.recordSubscriptionLifecycle(ev);
      },
    });

  await sendSubEvent('evt_sub_1', 'customer.subscription.created', 'active');
  assert.equal(store.getByEmail('life@example.com')?.hasActivePro, true);
  assert.equal(store.getByEmail('life@example.com')?.billingState, 'active');

  await sendSubEvent('evt_sub_2', 'customer.subscription.updated', 'past_due');
  assert.equal(store.getByEmail('life@example.com')?.hasActivePro, false);
  assert.equal(store.getByEmail('life@example.com')?.billingState, 'past_due');

  await sendSubEvent('evt_sub_3', 'customer.subscription.deleted', 'canceled');
  assert.equal(store.getByEmail('life@example.com')?.hasActivePro, false);
  assert.equal(store.getByEmail('life@example.com')?.billingState, 'canceled');

  // 3. charge.refunded revokes session verification immediately
  await verifyAndProcessStripeWebhook(client, {
    rawBody: JSON.stringify({
      id: 'evt_refund_1',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_life_1',
          payment_intent: 'pi_life_1',
          amount_refunded: 12900,
          receipt_email: 'life@example.com',
          metadata: { orderId: 'WBH-LIFE-1', checkoutSessionId: 'cs_life_1' },
        },
      },
    }),
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    onFulfill: async () => {},
    onChargeRefunded: async (ref) => {
      store.recordChargeRefunded(ref);
    },
  });

  const verifiedAfterRefund = await verifyStripeCheckoutSession(client, 'cs_life_1', store);
  assert.equal(verifiedAfterRefund.verified, false);
  assert.equal(verifiedAfterRefund.refunded, true);
});

test('V7 Fix 4: Stripe webhook releases claim on fulfillment failure for retry, distinguishes signature 400 vs fulfillment 500, and handles invoice.paid, payment_intent.payment_failed, charge.dispute.created, and unhandled events', async () => {
  const { client } = makeMockStripe();
  const states = new Map<string, 'processing' | 'fulfilled' | 'failed'>();
  const stages: Array<{ eventId: string; eventType: string; stage: string }> = [];
  const fulfilledSet = new Set<string>();

  const claimCallbacks = {
    claimEventKey: async (key: string) => {
      const cur = states.get(key);
      if (cur === 'fulfilled' || cur === 'processing') return { claimed: false };
      states.set(key, 'processing');
      return { claimed: true };
    },
    completeEventKey: async (key: string) => {
      states.set(key, 'fulfilled');
    },
    failEventKey: async (key: string) => {
      states.set(key, 'failed');
    },
    onStageLog: (entry: { eventId: string; eventType: string; stage: string }) => {
      stages.push({ eventId: entry.eventId, eventType: entry.eventType, stage: entry.stage });
    },
  };

  // 1. Bad signature throws StripeWebhookSignatureError (maps to HTTP 400)
  await assert.rejects(
    () =>
      verifyAndProcessStripeWebhook(client, {
        rawBody: '{}',
        signature: 'bad_sig',
        webhookSecret: 'whsec_test',
        appBaseUrl: 'https://washbizhub.com',
        fulfilledSessionIds: fulfilledSet,
        onFulfill: async () => {},
      }),
    (err: unknown) => err instanceof StripeWebhookSignatureError
  );

  // 2. Simulated fulfillment failure marks claim failed (NOT StripeWebhookSignatureError -> maps to HTTP 500)
  const checkoutPayload = JSON.stringify({
    id: 'evt_chk_retry_1',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_retry_v7',
        mode: 'payment',
        payment_status: 'paid',
        amount_total: 4900,
        customer_email: 'buyer@example.com',
        metadata: { tierId: 'full_cleanbi', orderId: 'WBH-RETRY-1' },
      },
    },
  });

  await assert.rejects(
    () =>
      verifyAndProcessStripeWebhook(client, {
        rawBody: checkoutPayload,
        signature: 'valid_sig',
        webhookSecret: 'whsec_test',
        appBaseUrl: 'https://washbizhub.com',
        fulfilledSessionIds: fulfilledSet,
        ...claimCallbacks,
        onFulfill: async () => {
          throw new Error('Simulated Firestore write outage');
        },
      }),
    (err: unknown) => !(err instanceof StripeWebhookSignatureError)
  );
  assert.equal(states.get('cs_retry_v7'), 'failed');
  assert.equal(fulfilledSet.has('cs_retry_v7'), false);

  // 3. Stripe retry succeeds, marks fulfilled, and subsequent duplicate is skipped
  let fulfillCalls = 0;
  const retryRes = await verifyAndProcessStripeWebhook(client, {
    rawBody: checkoutPayload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    ...claimCallbacks,
    onFulfill: async () => {
      fulfillCalls += 1;
    },
  });
  assert.equal(retryRes.received, true);
  assert.equal(retryRes.duplicate, undefined);
  assert.equal(fulfillCalls, 1);
  assert.equal(states.get('cs_retry_v7'), 'fulfilled');

  const dupRes = await verifyAndProcessStripeWebhook(client, {
    rawBody: checkoutPayload,
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    ...claimCallbacks,
    onFulfill: async () => {
      fulfillCalls += 1;
    },
  });
  assert.equal(dupRes.duplicate, true);
  assert.equal(fulfillCalls, 1);

  // 4. invoice.paid + invoice.payment_succeeded share dedup key -> only 1 receipt
  let invoiceReceipts = 0;
  const invObj = {
    id: 'in_v7_1',
    billing_reason: 'subscription_cycle',
    customer: 'cus_1',
    customer_email: 'sub@example.com',
    amount_paid: 14900,
  };
  await verifyAndProcessStripeWebhook(client, {
    rawBody: JSON.stringify({ id: 'evt_inv_paid_1', type: 'invoice.paid', data: { object: invObj } }),
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    ...claimCallbacks,
    onFulfill: async () => {},
    onInvoicePaid: async () => {
      invoiceReceipts += 1;
    },
  });
  const secondInv = await verifyAndProcessStripeWebhook(client, {
    rawBody: JSON.stringify({ id: 'evt_inv_succ_1', type: 'invoice.payment_succeeded', data: { object: invObj } }),
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    ...claimCallbacks,
    onFulfill: async () => {},
    onInvoicePaid: async () => {
      invoiceReceipts += 1;
    },
  });
  assert.equal(invoiceReceipts, 1);
  assert.equal(secondInv.duplicate, true);

  // 5. payment_intent.payment_failed & charge.dispute.created
  let piFailedCount = 0;
  let disputeCount = 0;
  const piRes = await verifyAndProcessStripeWebhook(client, {
    rawBody: JSON.stringify({
      id: 'evt_pif_1',
      type: 'payment_intent.payment_failed',
      data: {
        object: {
          id: 'pi_fail_1',
          amount: 12900,
          currency: 'usd',
          receipt_email: 'card@example.com',
          last_payment_error: { code: 'card_declined', message: 'Insufficient funds' },
        },
      },
    }),
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    ...claimCallbacks,
    onFulfill: async () => {},
    onPaymentIntentFailed: async (f) => {
      assert.equal(f.failureCode, 'card_declined');
      piFailedCount += 1;
    },
  });
  assert.equal(piRes.paymentIntentId, 'pi_fail_1');
  assert.equal(piFailedCount, 1);

  const dispRes = await verifyAndProcessStripeWebhook(client, {
    rawBody: JSON.stringify({
      id: 'evt_disp_1',
      type: 'charge.dispute.created',
      data: {
        object: {
          id: 'dp_v7_1',
          charge: 'ch_v7_1',
          payment_intent: 'pi_v7_1',
          amount: 12900,
          currency: 'usd',
          reason: 'fraudulent',
          status: 'needs_response',
        },
      },
    }),
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    ...claimCallbacks,
    onFulfill: async () => {},
    onChargeDisputeCreated: async (d) => {
      assert.equal(d.reason, 'fraudulent');
      disputeCount += 1;
    },
  });
  assert.equal(dispRes.disputeId, 'dp_v7_1');
  assert.equal(disputeCount, 1);

  // 6. Unhandled event type returns 200 payload & logs ignored_unhandled
  const unhandled = await verifyAndProcessStripeWebhook(client, {
    rawBody: JSON.stringify({ id: 'evt_misc_1', type: 'account.updated', data: { object: {} } }),
    signature: 'valid_sig',
    webhookSecret: 'whsec_test',
    appBaseUrl: 'https://washbizhub.com',
    fulfilledSessionIds: fulfilledSet,
    ...claimCallbacks,
    onFulfill: async () => {},
  });
  assert.equal(unhandled.received, true);
  assert.equal(unhandled.skippedReason, 'unhandled_event_type');
  assert.ok(stages.some((s) => s.eventId === 'evt_misc_1' && s.stage === 'ignored_unhandled'));
});




