import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCheckoutIdempotencyKey,
  checkActiveProSubscriptionForEmail,
  createCustomerBillingPortal,
  createProtectedCheckoutOrPortal,
  getStatementDescriptor,
  resolveServerPricing,
  verifyAndProcessStripeWebhook,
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



