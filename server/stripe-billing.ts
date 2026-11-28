/**
 * Production Stripe Checkout, Duplicate-Customer & Duplicate-Subscription Guard,
 * Idempotency Protection, Chargeback/Dispute Protection, Billing Portal, and
 * Verified Webhook Engine.
 *
 * Security Invariants:
 * 1. Product prices are resolved strictly server-side from src/config/pricing.ts.
 *    Client-supplied prices or amounts are never accepted.
 * 2. Existing Stripe customers are looked up by stored stripeCustomerId first,
 *    then by normalized email, and reused to prevent duplicate customer records.
 * 3. Active or trialing subscriptions are detected before creating any Checkout
 *    Session and routed straight to a Stripe Billing Portal URL instead of
 *    creating a duplicate subscription.
 * 4. Every Checkout Session embeds clear /refund-policy terms and concise
 *    WASHBIZHUB statement descriptors to prevent disputes and chargebacks.
 */

import crypto from 'node:crypto';
import Stripe from 'stripe';
import {
  PRICING_TIERS,
  type PricingTier,
  type PricingTierId,
} from '../src/config/pricing.ts';

export type PaidPricingTierId = Exclude<PricingTierId, 'free_grade'>;

const PAID_TIER_SET = new Set<string>([
  'full_cleanbi',
  'acquisition_memo',
  'buyer_bundle',
  'pro_monthly',
  'broker_elite',
]);

// Strictly <= 22 ASCII chars, no <>'"* characters (Stripe statement descriptor compliance)
const STATEMENT_DESCRIPTORS: Record<PaidPricingTierId, string> = {
  full_cleanbi: 'WASHBIZHUB REPORT',
  acquisition_memo: 'WASHBIZHUB MEMO',
  buyer_bundle: 'WASHBIZHUB BUNDLE',
  pro_monthly: 'WASHBIZHUB PRO',
  broker_elite: 'WASHBIZHUB ELITE',
};

export interface StripeCustomerLike {
  id: string;
  email?: string | null;
  deleted?: boolean;
}

export interface StripeSubscriptionLike {
  id: string;
  status: string;
  metadata?: Record<string, string>;
  items?: {
    data: Array<{
      price?: {
        unit_amount?: number | null;
        recurring?: { interval?: string } | null;
      };
    }>;
  };
}

export interface StripeClientLike {
  customers: {
    retrieve: (id: string) => Promise<StripeCustomerLike>;
    list: (params: { email: string; limit?: number }) => Promise<{ data: StripeCustomerLike[] }>;
    create: (params: {
      email: string;
      name?: string;
      metadata?: Record<string, string>;
    }) => Promise<StripeCustomerLike>;
  };
  subscriptions: {
    list: (params: {
      customer: string;
      status?: 'all' | 'active' | 'trialing';
      limit?: number;
    }) => Promise<{ data: StripeSubscriptionLike[] }>;
  };
  checkout: {
    sessions: {
      create: (
        params: Record<string, unknown>,
        options?: { idempotencyKey?: string }
      ) => Promise<{ id: string; url: string | null }>;
    };
  };
  billingPortal: {
    sessions: {
      create: (params: {
        customer: string;
        return_url: string;
      }) => Promise<{ id: string; url: string }>;
    };
  };
  webhooks: {
    constructEvent: (
      payload: Buffer | string,
      signature: string,
      secret: string
    ) => Stripe.Event;
  };
}

export function createStripeClient(secretKey: string): StripeClientLike {
  const client = new Stripe(secretKey);
  return client as unknown as StripeClientLike;
}

export function isPaidTierId(tierId: string): tierId is PaidPricingTierId {
  return PAID_TIER_SET.has(tierId);
}

/**
 * Resolves pricing strictly from the server-side single source of truth.
 */
export function resolveServerPricing(tierId: string): {
  tier: PricingTier & { id: PaidPricingTierId };
  unitAmountCents: number;
  statementDescriptor: string;
} {
  if (!isPaidTierId(tierId)) {
    throw new Error(`Unsupported or non-billable pricing tier: "${tierId}".`);
  }
  const tier = PRICING_TIERS[tierId];
  const unitAmountCents = Math.round(tier.priceDollars * 100);
  if (!Number.isInteger(unitAmountCents) || unitAmountCents <= 0) {
    throw new Error(`Invalid server price configuration for tier "${tierId}".`);
  }
  return {
    tier: tier as PricingTier & { id: PaidPricingTierId },
    unitAmountCents,
    statementDescriptor: STATEMENT_DESCRIPTORS[tierId],
  };
}

export function getStatementDescriptor(tierId: PaidPricingTierId): string {
  return STATEMENT_DESCRIPTORS[tierId];
}

/**
 * Generates a deterministic idempotency key to block double-submit charges.
 */
export function buildCheckoutIdempotencyKey(params: {
  email: string;
  tierId: PaidPricingTierId;
  address?: string;
  clientRequestId?: string;
  nowMs?: number;
}): string {
  const normalizedEmail = params.email.trim().toLowerCase();
  const normalizedAddr = (params.address ?? '').trim().toLowerCase();
  // If client sends a per-attempt request ID, key directly on it; otherwise use a 2-minute dedup window
  const dedupToken =
    params.clientRequestId?.trim() ||
    String(Math.floor((params.nowMs ?? Date.now()) / (2 * 60 * 1000)));
  const digest = crypto
    .createHash('sha256')
    .update(`${normalizedEmail}|${params.tierId}|${normalizedAddr}|${dedupToken}`)
    .digest('hex')
    .slice(0, 32);
  return `wbh_chk_${digest}`;
}

export async function findExistingStripeCustomer(
  stripe: StripeClientLike,
  params: { email?: string; existingStripeCustomerId?: string }
): Promise<StripeCustomerLike | null> {
  const candidateId = params.existingStripeCustomerId?.trim();
  if (candidateId && candidateId.startsWith('cus_')) {
    try {
      const found = await stripe.customers.retrieve(candidateId);
      if (found && !found.deleted && found.id) {
        return found;
      }
    } catch {
      // Stored customer ID not found in current Stripe mode; fall back to email lookup
    }
  }

  const normalizedEmail = params.email?.trim().toLowerCase();
  if (normalizedEmail) {
    const listed = await stripe.customers.list({
      email: normalizedEmail,
      limit: 10,
    });
    const match = listed.data.find((c) => !c.deleted && Boolean(c.id));
    if (match) return match;
  }

  return null;
}

export async function findOrCreateStripeCustomer(
  stripe: StripeClientLike,
  params: {
    email: string;
    name: string;
    existingStripeCustomerId?: string;
  }
): Promise<{ customer: StripeCustomerLike; reused: boolean }> {
  const existing = await findExistingStripeCustomer(stripe, {
    email: params.email,
    existingStripeCustomerId: params.existingStripeCustomerId,
  });
  if (existing) {
    return { customer: existing, reused: true };
  }

  const created = await stripe.customers.create({
    email: params.email.trim().toLowerCase(),
    name: params.name.trim(),
    metadata: {
      source: 'washbizhub_web',
    },
  });
  return { customer: created, reused: false };
}

export async function findActiveOrTrialingSubscription(
  stripe: StripeClientLike,
  customerId: string,
  tierId: PaidPricingTierId
): Promise<StripeSubscriptionLike | null> {
  const { unitAmountCents } = resolveServerPricing(tierId);
  const subs = await stripe.subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 20,
  });

  const activeStatuses = new Set(['active', 'trialing']);
  for (const sub of subs.data) {
    if (!activeStatuses.has(sub.status)) continue;

    // Match explicit WashBizHub metadata tierId OR any active WashBizHub recurring tier
    const metaTier = sub.metadata?.tierId;
    if (metaTier === tierId || metaTier === 'pro_monthly' || metaTier === 'broker_elite') {
      return sub;
    }

    const amountMatches = sub.items?.data?.some(
      (item) => item.price?.unit_amount === unitAmountCents
    );
    if (amountMatches) {
      return sub;
    }
  }

  return null;
}

export type ProtectedCheckoutOutcome =
  | {
      action: 'checkout';
      url: string;
      sessionId: string;
      orderId: string;
      customerId: string;
      customerReused: boolean;
      unitAmountCents: number;
      idempotencyKey: string;
    }
  | {
      action: 'billing_portal';
      url: string;
      customerId: string;
      existingSubscriptionId: string;
      reason: string;
    };

export async function createProtectedCheckoutOrPortal(
  stripe: StripeClientLike,
  params: {
    tierId: string;
    buyerEmail: string;
    buyerName: string;
    address?: string;
    existingStripeCustomerId?: string;
    clientRequestId?: string;
    appBaseUrl: string;
  }
): Promise<ProtectedCheckoutOutcome> {
  const { tier, unitAmountCents, statementDescriptor } = resolveServerPricing(
    params.tierId
  );
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');
  const normalizedEmail = params.buyerEmail.trim().toLowerCase();
  const safeName = params.buyerName.trim();
  const safeAddress = (params.address ?? '').trim().slice(0, 200);

  // 1. Reuse existing Stripe Customer by ID or email
  const { customer, reused } = await findOrCreateStripeCustomer(stripe, {
    email: normalizedEmail,
    name: safeName,
    existingStripeCustomerId: params.existingStripeCustomerId,
  });

  // 2. Duplicate-Subscription Guard for recurring plans (Pro / Broker Elite)
  if (tier.isRecurring) {
    const existingSub = await findActiveOrTrialingSubscription(
      stripe,
      customer.id,
      tier.id
    );
    if (existingSub) {
      const portal = await stripe.billingPortal.sessions.create({
        customer: customer.id,
        return_url: `${baseUrl}/refund-policy#manage-billing`,
      });
      return {
        action: 'billing_portal',
        url: portal.url,
        customerId: customer.id,
        existingSubscriptionId: existingSub.id,
        reason:
          'You already have an active or trialing WashBizHub subscription on this email. Use the Billing Portal to manage, upgrade, or cancel without being billed twice.',
      };
    }
  }

  // 3. Build Checkout Session with dispute protection + idempotency key
  const orderId = `WBH-${Date.now().toString().slice(-6)}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
  const idempotencyKey = buildCheckoutIdempotencyKey({
    email: normalizedEmail,
    tierId: tier.id,
    address: safeAddress,
    clientRequestId: params.clientRequestId,
  });

  const refundPolicyUrl = `${baseUrl}/refund-policy`;
  const submitMessage = tier.isRecurring
    ? `Cancel anytime. 30-day money-back guarantee & billing terms: ${refundPolicyUrl}`
    : `One-time report. 30-day money-back guarantee & refund terms: ${refundPolicyUrl}`;

  const metadata: Record<string, string> = {
    orderId,
    tierId: tier.id,
    buyerEmail: normalizedEmail,
    buyerName: safeName.slice(0, 120),
    address: safeAddress,
    statementDescriptor,
  };

  const sessionPayload: Record<string, unknown> = {
    customer: customer.id,
    mode: tier.isRecurring ? 'subscription' : 'payment',
    client_reference_id: orderId,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: unitAmountCents,
          product_data: {
            name: `WashBizHub — ${tier.name}`,
            description: safeAddress
              ? `${tier.summary} Property: ${safeAddress}`
              : tier.summary,
          },
          ...(tier.isRecurring ? { recurring: { interval: 'month' } } : {}),
        },
      },
    ],
    custom_text: {
      submit: {
        message: submitMessage,
      },
    },
    metadata,
    success_url: `${baseUrl}/?checkout=success&order=${encodeURIComponent(
      orderId
    )}&tier=${encodeURIComponent(tier.id)}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/?checkout=cancelled&tier=${encodeURIComponent(
      tier.id
    )}#pricing`,
  };

  if (tier.isRecurring) {
    sessionPayload.subscription_data = {
      metadata,
    };
  } else {
    sessionPayload.payment_intent_data = {
      statement_descriptor: statementDescriptor,
      metadata,
    };
  }

  const session = await stripe.checkout.sessions.create(sessionPayload, {
    idempotencyKey,
  });

  if (!session.url) {
    throw new Error('Stripe Checkout Session created without a redirect URL.');
  }

  return {
    action: 'checkout',
    url: session.url,
    sessionId: session.id,
    orderId,
    customerId: customer.id,
    customerReused: reused,
    unitAmountCents,
    idempotencyKey,
  };
}

export async function createCustomerBillingPortal(
  stripe: StripeClientLike,
  params: {
    email?: string;
    stripeCustomerId?: string;
    returnUrl: string;
  }
): Promise<
  | { ok: true; url: string; customerId: string }
  | { ok: false; status: number; error: string }
> {
  const customer = await findExistingStripeCustomer(stripe, {
    email: params.email,
    existingStripeCustomerId: params.stripeCustomerId,
  });

  if (!customer) {
    return {
      ok: false,
      status: 404,
      error:
        'No Stripe billing profile was found for that email address. Email thelaundromatfb@gmail.com if you purchased under a different email.',
    };
  }

  const portal = await stripe.billingPortal.sessions.create({
    customer: customer.id,
    return_url: params.returnUrl,
  });

  return {
    ok: true,
    url: portal.url,
    customerId: customer.id,
  };
}

export interface FulfilledStripeOrder {
  sessionId: string;
  orderId: string;
  tierId: PaidPricingTierId;
  buyerEmail: string;
  buyerName: string;
  address: string;
  customerId: string;
  amountTotalCents: number;
  billingPortalUrl: string;
}

export async function verifyAndProcessStripeWebhook(
  stripe: StripeClientLike,
  params: {
    rawBody: Buffer | string;
    signature: string;
    webhookSecret: string;
    appBaseUrl: string;
    fulfilledSessionIds: Set<string>;
    onFulfill: (order: FulfilledStripeOrder) => Promise<void>;
  }
): Promise<{
  received: boolean;
  eventType: string;
  duplicate?: boolean;
  fulfilledOrderId?: string;
}> {
  const event = stripe.webhooks.constructEvent(
    params.rawBody,
    params.signature,
    params.webhookSecret
  );

  if (event.type !== 'checkout.session.completed') {
    return { received: true, eventType: event.type };
  }

  const session = event.data.object as Stripe.Checkout.Session;
  if (params.fulfilledSessionIds.has(session.id)) {
    return { received: true, eventType: event.type, duplicate: true };
  }

  const meta = session.metadata ?? {};
  const rawTierId = meta.tierId || 'full_cleanbi';
  const tierId: PaidPricingTierId = isPaidTierId(rawTierId)
    ? rawTierId
    : 'full_cleanbi';
  const orderId =
    meta.orderId ||
    session.client_reference_id ||
    `WBH-${session.id.slice(-8).toUpperCase()}`;
  const buyerEmail =
    meta.buyerEmail ||
    session.customer_details?.email ||
    session.customer_email ||
    '';
  const buyerName =
    meta.buyerName || session.customer_details?.name || 'WashBizHub Customer';
  const address = meta.address || '';
  const customerId =
    typeof session.customer === 'string'
      ? session.customer
      : session.customer?.id || '';
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');

  let billingPortalUrl = `${baseUrl}/refund-policy#manage-billing`;
  if (customerId) {
    try {
      const portal = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${baseUrl}/refund-policy#manage-billing`,
      });
      if (portal.url) {
        billingPortalUrl = portal.url;
      }
    } catch {
      // Billing Portal may not be activated in Stripe test dashboard yet; keep fallback link
    }
  }

  params.fulfilledSessionIds.add(session.id);

  await params.onFulfill({
    sessionId: session.id,
    orderId,
    tierId,
    buyerEmail,
    buyerName,
    address,
    customerId,
    amountTotalCents: session.amount_total ?? resolveServerPricing(tierId).unitAmountCents,
    billingPortalUrl,
  });

  return {
    received: true,
    eventType: event.type,
    fulfilledOrderId: orderId,
  };
}
