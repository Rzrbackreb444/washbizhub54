import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCheckoutIdempotencyKey,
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

test('resolveServerPricing resolves all 5 paid tiers strictly from server config and rejects free/unknown', () => {
  assert.equal(resolveServerPricing('full_cleanbi').unitAmountCents, 4900);
  assert.equal(resolveServerPricing('acquisition_memo').unitAmountCents, 12900);
  assert.equal(resolveServerPricing('buyer_bundle').unitAmountCents, 24900);
  assert.equal(resolveServerPricing('pro_monthly').unitAmountCents, 14900);
  assert.equal(resolveServerPricing('broker_elite').unitAmountCents, 39900);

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
  ] as const;

  for (const tier of tiers) {
    const desc = getStatementDescriptor(tier);
    assert.ok(desc.startsWith('WASHBIZHUB'), `Missing WASHBIZHUB prefix: ${desc}`);
    assert.ok(desc.length <= 22, `Descriptor exceeds 22 chars: ${desc}`);
    assert.ok(/^[A-Z0-9 ]+$/.test(desc), `Non-ASCII chars in descriptor: ${desc}`);
  }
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
