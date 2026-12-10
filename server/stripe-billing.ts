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
  isTemplateTierId,
  type PricingTier,
  type PricingTierId,
} from '../src/config/pricing.ts';
import { resolveCreditPackFromPaymentLinkAmount } from './services/creditLedgerService.ts';

export type PaidPricingTierId = Exclude<PricingTierId, 'free_grade'>;

const PAID_TIER_SET = new Set<string>([
  'full_cleanbi',
  'acquisition_memo',
  'buyer_bundle',
  'pro_monthly',
  'pro_annual',
  'broker_elite',
  'broker_elite_annual',
  'service_guy_pro',
  'service_guy_pro_annual',
  'template_business_plan',
  'template_startup_budget',
  'template_equipment_planner',
  'template_operator_vault',
]);

// Strictly <= 22 ASCII chars, no <>'"* characters (Stripe statement descriptor compliance)
const STATEMENT_DESCRIPTORS: Record<PaidPricingTierId, string> = {
  full_cleanbi: 'WASHBIZHUB REPORT',
  acquisition_memo: 'WASHBIZHUB MEMO',
  buyer_bundle: 'WASHBIZHUB SBA BUNDLE',
  pro_monthly: 'WASHBIZHUB PRO',
  pro_annual: 'WASHBIZHUB PRO YR',
  broker_elite: 'WASHBIZHUB ELITE',
  broker_elite_annual: 'WASHBIZHUB ELITE YR',
  service_guy_pro: 'WASHBIZHUB TECH PRO',
  service_guy_pro_annual: 'WASHBIZHUB TECH YR',
  template_business_plan: 'WASHBIZHUB PLAN PDF',
  template_startup_budget: 'WASHBIZHUB BUDGET PDF',
  template_equipment_planner: 'WASHBIZHUB EQUIP PDF',
  template_operator_vault: 'WASHBIZHUB VAULT BDL',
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
      retrieve?: (id: string) => Promise<Stripe.Checkout.Session>;
      list?: (params: {
        customer?: string;
        limit?: number;
      }) => Promise<{ data: Stripe.Checkout.Session[] }>;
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
  products?: {
    list: (params?: { active?: boolean; limit?: number }) => Promise<{
      data: Array<{
        id: string;
        name: string;
        description?: string | null;
        active?: boolean;
        metadata?: Record<string, string>;
      }>;
    }>;
    create: (params: {
      name: string;
      description?: string;
      active?: boolean;
      statement_descriptor?: string;
      metadata?: Record<string, string>;
    }) => Promise<{
      id: string;
      name: string;
      description?: string | null;
      active?: boolean;
      metadata?: Record<string, string>;
    }>;
  };
  prices?: {
    list: (params?: {
      product?: string;
      active?: boolean;
      type?: 'one_time' | 'recurring';
      limit?: number;
    }) => Promise<{
      data: Array<{
        id: string;
        product: string | { id?: string };
        currency: string;
        unit_amount: number | null;
        active?: boolean;
        type?: string;
        nickname?: string | null;
        metadata?: Record<string, string>;
      }>;
    }>;
    create: (params: {
      product: string;
      currency: string;
      unit_amount: number;
      nickname?: string;
      metadata?: Record<string, string>;
    }) => Promise<{
      id: string;
      product: string | { id?: string };
      currency: string;
      unit_amount: number | null;
      active?: boolean;
      type?: string;
      nickname?: string | null;
      metadata?: Record<string, string>;
    }>;
  };
  webhooks: {
    constructEvent: (
      payload: Buffer | string,
      signature: string,
      secret: string,
      tolerance?: number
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
  const allRecurringTiers = new Set<string>([
    'pro_monthly',
    'pro_annual',
    'broker_elite',
    'broker_elite_annual',
    'service_guy_pro',
    'service_guy_pro_annual',
  ]);
  for (const sub of subs.data) {
    if (!activeStatuses.has(sub.status)) continue;

    // Match explicit WashBizHub metadata tierId OR any active WashBizHub recurring tier
    const metaTier = sub.metadata?.tierId;
    if (metaTier === tierId || (metaTier && allRecurringTiers.has(metaTier))) {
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

export interface ProSubscriptionEntitlement {
  hasActivePro: boolean;
  hasServiceGuyPro?: boolean;
  tierId: 'pro_monthly' | 'pro_annual' | 'broker_elite' | 'broker_elite_annual' | null;
  serviceGuyTierId?: 'service_guy_pro' | 'service_guy_pro_annual' | null;
  status: string | null;
  customerId: string | null;
}

export async function checkActiveProSubscriptionForEmail(
  stripe: StripeClientLike,
  email: string
): Promise<ProSubscriptionEntitlement> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return {
      hasActivePro: false,
      hasServiceGuyPro: false,
      tierId: null,
      serviceGuyTierId: null,
      status: null,
      customerId: null,
    };
  }

  const customer = await findExistingStripeCustomer(stripe, { email: normalized });
  if (!customer) {
    return {
      hasActivePro: false,
      hasServiceGuyPro: false,
      tierId: null,
      serviceGuyTierId: null,
      status: null,
      customerId: null,
    };
  }

  const subs = await stripe.subscriptions.list({
    customer: customer.id,
    status: 'all',
    limit: 20,
  });

  const activeStatuses = new Set(['active', 'trialing']);
  const proAmount = Math.round(PRICING_TIERS.pro_monthly.priceDollars * 100);
  const proAnnualAmount = Math.round(PRICING_TIERS.pro_annual.priceDollars * 100);
  const eliteAmount = Math.round(PRICING_TIERS.broker_elite.priceDollars * 100);
  const eliteAnnualAmount = Math.round(PRICING_TIERS.broker_elite_annual.priceDollars * 100);
  const techAmount = Math.round(PRICING_TIERS.service_guy_pro.priceDollars * 100);
  const techAnnualAmount = Math.round(PRICING_TIERS.service_guy_pro_annual.priceDollars * 100);

  let matchedServiceGuy: {
    tierId: 'service_guy_pro' | 'service_guy_pro_annual';
    status: string;
  } | null = null;

  for (const sub of subs.data) {
    if (!activeStatuses.has(sub.status)) continue;
    const metaTier = sub.metadata?.tierId;
    if (metaTier === 'broker_elite' || metaTier === 'broker_elite_annual') {
      return {
        hasActivePro: true,
        hasServiceGuyPro: true,
        tierId: metaTier,
        serviceGuyTierId: null,
        status: sub.status,
        customerId: customer.id,
      };
    }
    if (metaTier === 'pro_monthly' || metaTier === 'pro_annual') {
      return {
        hasActivePro: true,
        hasServiceGuyPro: true,
        tierId: metaTier,
        serviceGuyTierId: null,
        status: sub.status,
        customerId: customer.id,
      };
    }
    if (metaTier === 'service_guy_pro' || metaTier === 'service_guy_pro_annual') {
      matchedServiceGuy = { tierId: metaTier, status: sub.status };
    }

    const amounts = (sub.items?.data ?? [])
      .map((item) => item.price?.unit_amount)
      .filter((v): v is number => typeof v === 'number');
    if (amounts.includes(eliteAmount)) {
      return {
        hasActivePro: true,
        hasServiceGuyPro: true,
        tierId: 'broker_elite',
        serviceGuyTierId: null,
        status: sub.status,
        customerId: customer.id,
      };
    }
    if (amounts.includes(eliteAnnualAmount)) {
      return {
        hasActivePro: true,
        hasServiceGuyPro: true,
        tierId: 'broker_elite_annual',
        serviceGuyTierId: null,
        status: sub.status,
        customerId: customer.id,
      };
    }
    if (amounts.includes(proAmount)) {
      return {
        hasActivePro: true,
        hasServiceGuyPro: true,
        tierId: 'pro_monthly',
        serviceGuyTierId: null,
        status: sub.status,
        customerId: customer.id,
      };
    }
    if (amounts.includes(proAnnualAmount)) {
      return {
        hasActivePro: true,
        hasServiceGuyPro: true,
        tierId: 'pro_annual',
        serviceGuyTierId: null,
        status: sub.status,
        customerId: customer.id,
      };
    }
    if (amounts.includes(techAnnualAmount)) {
      matchedServiceGuy = { tierId: 'service_guy_pro_annual', status: sub.status };
    } else if (amounts.includes(techAmount)) {
      matchedServiceGuy = { tierId: 'service_guy_pro', status: sub.status };
    }
  }

  if (matchedServiceGuy) {
    return {
      hasActivePro: false,
      hasServiceGuyPro: true,
      tierId: null,
      serviceGuyTierId: matchedServiceGuy.tierId,
      status: matchedServiceGuy.status,
      customerId: customer.id,
    };
  }

  return {
    hasActivePro: false,
    hasServiceGuyPro: false,
    tierId: null,
    serviceGuyTierId: null,
    status: null,
    customerId: customer.id,
  };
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

  const isTemplate = isTemplateTierId(tier.id);
  const refundPolicyUrl = `${baseUrl}/refund-policy`;
  const submitMessage = tier.isRecurring
    ? `Cancel anytime. 30-day money-back guarantee & billing terms: ${refundPolicyUrl}`
    : isTemplate
      ? `Instant PDF download. 30-day money-back guarantee & refund terms: ${refundPolicyUrl}`
      : `One-time report. 30-day money-back guarantee & refund terms: ${refundPolicyUrl}`;

  const metadata: Record<string, string> = {
    orderId,
    tierId: tier.id,
    buyerEmail: normalizedEmail,
    buyerName: safeName.slice(0, 120),
    address: safeAddress,
    statementDescriptor,
  };

  const successUrl = isTemplate
    ? `${baseUrl}/templates?checkout=success&order=${encodeURIComponent(
        orderId
      )}&tier=${encodeURIComponent(tier.id)}&session_id={CHECKOUT_SESSION_ID}`
    : `${baseUrl}/?checkout=success&order=${encodeURIComponent(
        orderId
      )}&tier=${encodeURIComponent(tier.id)}&session_id={CHECKOUT_SESSION_ID}`;

  const cancelUrl = isTemplate
    ? `${baseUrl}/templates?checkout=cancelled&tier=${encodeURIComponent(tier.id)}`
    : `${baseUrl}/?checkout=cancelled&tier=${encodeURIComponent(tier.id)}#pricing`;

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
          ...(tier.isRecurring
            ? { recurring: { interval: tier.billingInterval ?? 'month' } }
            : {}),
        },
      },
    ],
    custom_text: {
      submit: {
        message: submitMessage,
      },
    },
    allow_promotion_codes: true,
    metadata,
    success_url: successUrl,
    cancel_url: cancelUrl,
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

export interface FulfilledCreditPackOrder {
  sessionId: string;
  uid: string;
  packId: 'pack_5' | 'pack_15';
  creditsToAdd: number;
  buyerEmail: string;
  buyerName: string;
  customerId: string;
  amountTotalCents: number;
}

export interface FulfilledStripeOrder {
  sessionId: string;
  orderId: string;
  tierId: PaidPricingTierId;
  isSubscription: boolean;
  buyerEmail: string;
  buyerName: string;
  address: string;
  customerId: string;
  amountTotalCents: number;
  billingPortalUrl: string;
  toolAccessUrl: string;
}

export interface PaidStripeInvoiceEvent {
  invoiceId: string;
  subscriptionId: string;
  customerId: string;
  customerEmail: string;
  customerName: string;
  tierId: PaidPricingTierId;
  tierName: string;
  amountPaidCents: number;
  billingReason: string;
  billingPortalUrl: string;
  toolAccessUrl: string;
}

export interface FailedStripeInvoiceEvent {
  invoiceId: string;
  subscriptionId: string;
  customerId: string;
  customerEmail: string;
  customerName: string;
  tierId: PaidPricingTierId;
  tierName: string;
  amountDueCents: number;
  failureReason: string;
  billingPortalUrl: string;
}

export interface StripeChargeRefundEvent {
  chargeId: string;
  paymentIntentId: string;
  customerId: string;
  receiptEmail: string;
  amountRefundedCents: number;
  currency: string;
  reason: string;
  metadata: Record<string, string>;
}

export interface ExpiredStripeCheckoutSessionEvent {
  sessionId: string;
  customerEmail: string;
  customerName: string;
  itemId: string;
  itemName: string;
  productType: 'pricing_tier' | 'credit_pack' | 'template';
  address: string;
  amountTotalCents: number;
}

async function resolveBillingPortalLink(
  stripe: StripeClientLike,
  customerId: string,
  baseUrl: string
): Promise<string> {
  const fallback = `${baseUrl}/refund-policy#manage-billing`;
  if (!customerId) return fallback;
  try {
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: fallback,
    });
    return portal.url || fallback;
  } catch {
    return fallback;
  }
}

function inferTierFromInvoice(invoice: Stripe.Invoice): PaidPricingTierId {
  const rawLines = (invoice as unknown as {
    lines?: {
      data?: Array<{
        metadata?: Record<string, string>;
        price?: { unit_amount?: number | null };
        amount?: number;
      }>;
    };
  }).lines?.data ?? [];

  const metaTier =
    (invoice.metadata?.tierId || rawLines[0]?.metadata?.tierId || '').trim();
  if (isPaidTierId(metaTier)) return metaTier;

  const amountCents =
    rawLines[0]?.price?.unit_amount ??
    rawLines[0]?.amount ??
    invoice.amount_paid ??
    invoice.amount_due ??
    0;
  if (amountCents === Math.round(PRICING_TIERS.broker_elite_annual.priceDollars * 100)) {
    return 'broker_elite_annual';
  }
  if (amountCents === Math.round(PRICING_TIERS.broker_elite.priceDollars * 100)) {
    return 'broker_elite';
  }
  if (amountCents === Math.round(PRICING_TIERS.pro_annual.priceDollars * 100)) {
    return 'pro_annual';
  }
  if (amountCents === Math.round(PRICING_TIERS.pro_monthly.priceDollars * 100)) {
    return 'pro_monthly';
  }
  if (amountCents === Math.round(PRICING_TIERS.service_guy_pro_annual.priceDollars * 100)) {
    return 'service_guy_pro_annual';
  }
  if (amountCents === Math.round(PRICING_TIERS.buyer_bundle.priceDollars * 100)) {
    return 'buyer_bundle';
  }
  if (amountCents === Math.round(PRICING_TIERS.acquisition_memo.priceDollars * 100)) {
    return 'acquisition_memo';
  }
  if (amountCents === Math.round(PRICING_TIERS.full_cleanbi.priceDollars * 100)) {
    return 'full_cleanbi';
  }
  return 'pro_monthly';
}

export const STRIPE_WEBHOOK_REPLAY_TOLERANCE_SEC = 300;

export async function verifyAndProcessStripeWebhook(
  stripe: StripeClientLike,
  params: {
    rawBody: Buffer | string;
    signature: string;
    webhookSecret: string;
    appBaseUrl: string;
    fulfilledSessionIds: Set<string>;
    claimEventKey?: (dedupKey: string, eventType: string) => Promise<{ claimed: boolean }>;
    toleranceSeconds?: number;
    nowSec?: number;
    onFulfill: (order: FulfilledStripeOrder) => Promise<void>;
    onCreditPackFulfill?: (packOrder: FulfilledCreditPackOrder) => Promise<void>;
    onInvoicePaid?: (invoice: PaidStripeInvoiceEvent) => Promise<void>;
    onPaymentFailed?: (failed: FailedStripeInvoiceEvent) => Promise<void>;
    onChargeRefunded?: (refund: StripeChargeRefundEvent) => Promise<void>;
    onSessionExpired?: (expired: ExpiredStripeCheckoutSessionEvent) => Promise<void>;
  }
): Promise<{
  received: boolean;
  eventType: string;
  duplicate?: boolean;
  skippedReason?: string;
  fulfilledOrderId?: string;
  creditPackFulfilled?: boolean;
  expiredSessionId?: string;
  invoiceId?: string;
  refundChargeId?: string;
}> {
  const tolerance = params.toleranceSeconds ?? STRIPE_WEBHOOK_REPLAY_TOLERANCE_SEC;
  const event = stripe.webhooks.constructEvent(
    params.rawBody,
    params.signature,
    params.webhookSecret,
    tolerance
  );

  // Explicit replay protection check on Stripe-Signature timestamp header when present (`t=...`)
  const tsMatch = params.signature.match(/(?:^|,)\s*t=(\d+)/);
  if (tsMatch) {
    const sigTimestampSec = Number.parseInt(tsMatch[1], 10);
    const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
    if (!Number.isFinite(sigTimestampSec) || Math.abs(nowSec - sigTimestampSec) > tolerance) {
      throw new Error('Stripe webhook timestamp outside replay tolerance window.');
    }
  }

  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');

  async function claimIdempotencyKey(dedupKey: string): Promise<boolean> {
    if (params.fulfilledSessionIds.has(dedupKey)) {
      return false;
    }
    if (params.claimEventKey) {
      const claim = await params.claimEventKey(dedupKey, event.type);
      if (!claim.claimed) {
        params.fulfilledSessionIds.add(dedupKey);
        return false;
      }
    }
    params.fulfilledSessionIds.add(dedupKey);
    return true;
  }

  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    if (params.fulfilledSessionIds.has(session.id)) {
      return { received: true, eventType: event.type, duplicate: true };
    }

    const meta = session.metadata ?? {};

    // CLEANBI™ Credit Pack one-time checkout fulfillment (API Checkout Session OR live Stripe Payment Link)
    const isExplicitCreditPack = meta.kind === 'cleanbi_credit_pack';
    const paymentLinkPack =
      !isExplicitCreditPack && session.mode === 'payment' && Boolean(session.payment_link)
        ? resolveCreditPackFromPaymentLinkAmount(
            session.amount_subtotal ?? session.amount_total ?? null
          )
        : null;

    if (isExplicitCreditPack || paymentLinkPack) {
      if (session.payment_status && session.payment_status !== 'paid') {
        return {
          received: true,
          eventType: event.type,
          skippedReason: 'awaiting_async_payment_settlement',
        };
      }

      const resolvedUid = (meta.userId || session.client_reference_id || '').trim();
      const buyerEmail = (
        meta.buyerEmail ||
        session.customer_details?.email ||
        session.customer_email ||
        ''
      )
        .trim()
        .toLowerCase();

      if (!resolvedUid && !buyerEmail) {
        return {
          received: true,
          eventType: event.type,
          skippedReason: 'missing_credit_pack_buyer_identity',
        };
      }

      const packId = isExplicitCreditPack
        ? meta.packId === 'pack_15'
          ? 'pack_15'
          : 'pack_5'
        : paymentLinkPack!.packId;
      const serverCredits = isExplicitCreditPack
        ? packId === 'pack_15'
          ? 15
          : 5
        : paymentLinkPack!.creditsToAdd;
      const serverAmount = isExplicitCreditPack
        ? packId === 'pack_15'
          ? 11900
          : 4900
        : session.amount_total ?? (packId === 'pack_15' ? 11900 : 4900);
      const buyerName =
        meta.buyerName || session.customer_details?.name || 'WashBizHub Member';
      const customerId =
        typeof session.customer === 'string'
          ? session.customer
          : session.customer?.id || '';

      const claimed = await claimIdempotencyKey(session.id);
      if (!claimed) {
        return { received: true, eventType: event.type, duplicate: true };
      }

      if (params.onCreditPackFulfill) {
        await params.onCreditPackFulfill({
          sessionId: session.id,
          uid: resolvedUid,
          packId,
          creditsToAdd: serverCredits,
          buyerEmail,
          buyerName,
          customerId,
          amountTotalCents: session.amount_total ?? serverAmount,
        });
      }

      return {
        received: true,
        eventType: event.type,
        fulfilledOrderId: `CRED-${session.id.slice(-8).toUpperCase()}`,
        creditPackFulfilled: true,
      };
    }

    if (session.payment_status === 'unpaid') {
      return {
        received: true,
        eventType: event.type,
        skippedReason: 'awaiting_async_payment_settlement',
      };
    }

    const rawTierId = meta.tierId || 'full_cleanbi';
    const tierId: PaidPricingTierId = isPaidTierId(rawTierId)
      ? rawTierId
      : 'full_cleanbi';
    const { tier, unitAmountCents } = resolveServerPricing(tierId);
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

    const billingPortalUrl = await resolveBillingPortalLink(stripe, customerId, baseUrl);
    const toolAccessUrl = isTemplateTierId(tierId)
      ? `${baseUrl}/templates?checkout=success&order=${encodeURIComponent(
          orderId
        )}&tier=${encodeURIComponent(tierId)}&session_id=${encodeURIComponent(session.id)}`
      : tier.isRecurring
        ? `${baseUrl}/calculators`
        : address
          ? `${baseUrl}/?address=${encodeURIComponent(address)}`
          : `${baseUrl}/calculators`;

    const claimed = await claimIdempotencyKey(session.id);
    if (!claimed) {
      return { received: true, eventType: event.type, duplicate: true };
    }

    await params.onFulfill({
      sessionId: session.id,
      orderId,
      tierId,
      isSubscription: Boolean(tier.isRecurring || session.mode === 'subscription'),
      buyerEmail,
      buyerName,
      address,
      customerId,
      amountTotalCents: session.amount_total ?? unitAmountCents,
      billingPortalUrl,
      toolAccessUrl,
    });

    return {
      received: true,
      eventType: event.type,
      fulfilledOrderId: orderId,
    };
  }

  if (event.type === 'invoice.payment_succeeded') {
    const invoice = event.data.object as Stripe.Invoice;
    const invoiceId = invoice.id || event.id;
    const dedupKey = `invoice_paid:${invoiceId}`;
    if (params.fulfilledSessionIds.has(dedupKey)) {
      return { received: true, eventType: event.type, duplicate: true, invoiceId };
    }

    // Avoid sending a second duplicate receipt on initial checkout signup (checkout.session.completed already sends it)
    const billingReason = String(invoice.billing_reason ?? '');
    if (billingReason === 'subscription_create') {
      params.fulfilledSessionIds.add(dedupKey);
      return {
        received: true,
        eventType: event.type,
        invoiceId,
        skippedReason: 'initial_checkout_receipt_handled_by_checkout_session_completed',
      };
    }

    const customerId =
      typeof invoice.customer === 'string'
        ? invoice.customer
        : invoice.customer?.id || '';
    const customerEmail = (invoice.customer_email || '').trim();
    const customerName = (invoice.customer_name || 'WashBizHub Member').trim();
    const tierId = inferTierFromInvoice(invoice);
    const { tier, unitAmountCents } = resolveServerPricing(tierId);
    const subscriptionRaw = (invoice as unknown as { subscription?: string | { id?: string } }).subscription;
    const subscriptionId =
      typeof subscriptionRaw === 'string' ? subscriptionRaw : subscriptionRaw?.id || '';
    const billingPortalUrl = await resolveBillingPortalLink(stripe, customerId, baseUrl);

    const claimed = await claimIdempotencyKey(dedupKey);
    if (!claimed) {
      return { received: true, eventType: event.type, duplicate: true, invoiceId };
    }

    if (params.onInvoicePaid) {
      await params.onInvoicePaid({
        invoiceId,
        subscriptionId,
        customerId,
        customerEmail,
        customerName,
        tierId,
        tierName: tier.name,
        amountPaidCents: invoice.amount_paid ?? unitAmountCents,
        billingReason,
        billingPortalUrl,
        toolAccessUrl: `${baseUrl}/calculators`,
      });
    }

    return {
      received: true,
      eventType: event.type,
      invoiceId,
    };
  }

  if (event.type === 'invoice.payment_failed') {
    const invoice = event.data.object as Stripe.Invoice;
    const invoiceId = invoice.id || event.id;
    const dedupKey = `invoice_failed:${invoiceId}`;
    if (params.fulfilledSessionIds.has(dedupKey)) {
      return { received: true, eventType: event.type, duplicate: true, invoiceId };
    }

    const customerId =
      typeof invoice.customer === 'string'
        ? invoice.customer
        : invoice.customer?.id || '';
    const customerEmail = (invoice.customer_email || '').trim();
    const customerName = (invoice.customer_name || 'WashBizHub Member').trim();
    const tierId = inferTierFromInvoice(invoice);
    const { tier, unitAmountCents } = resolveServerPricing(tierId);
    const subscriptionRaw = (invoice as unknown as { subscription?: string | { id?: string } }).subscription;
    const subscriptionId =
      typeof subscriptionRaw === 'string' ? subscriptionRaw : subscriptionRaw?.id || '';
    const billingPortalUrl = await resolveBillingPortalLink(stripe, customerId, baseUrl);

    const lastPaymentError = (invoice as unknown as {
      last_finalization_error?: { message?: string } | null;
    }).last_finalization_error?.message;
    const failureReason =
      lastPaymentError ||
      'Your card issuer declined the automatic renewal charge.';

    const claimed = await claimIdempotencyKey(dedupKey);
    if (!claimed) {
      return { received: true, eventType: event.type, duplicate: true, invoiceId };
    }

    if (params.onPaymentFailed) {
      await params.onPaymentFailed({
        invoiceId,
        subscriptionId,
        customerId,
        customerEmail,
        customerName,
        tierId,
        tierName: tier.name,
        amountDueCents: invoice.amount_due ?? unitAmountCents,
        failureReason,
        billingPortalUrl,
      });
    }

    return {
      received: true,
      eventType: event.type,
      invoiceId,
    };
  }

  if (event.type === 'charge.refunded') {
    const charge = event.data.object as Stripe.Charge;
    const chargeId = charge.id || event.id;
    const dedupKey = `charge_refunded:${chargeId}`;
    if (params.fulfilledSessionIds.has(dedupKey)) {
      return {
        received: true,
        eventType: event.type,
        duplicate: true,
        refundChargeId: chargeId,
      };
    }

    const paymentIntentId =
      typeof charge.payment_intent === 'string'
        ? charge.payment_intent
        : charge.payment_intent?.id || '';
    const customerId =
      typeof charge.customer === 'string'
        ? charge.customer
        : charge.customer?.id || '';
    const receiptEmail = (
      charge.receipt_email ||
      charge.billing_details?.email ||
      ''
    ).trim();
    const rawRefunds = (
      charge as unknown as { refunds?: { data?: Array<{ reason?: string | null }> } }
    ).refunds?.data;
    const refundReason =
      rawRefunds?.[0]?.reason || 'requested_by_customer';

    const claimed = await claimIdempotencyKey(dedupKey);
    if (!claimed) {
      return {
        received: true,
        eventType: event.type,
        duplicate: true,
        refundChargeId: chargeId,
      };
    }

    if (params.onChargeRefunded) {
      await params.onChargeRefunded({
        chargeId,
        paymentIntentId,
        customerId,
        receiptEmail,
        amountRefundedCents: charge.amount_refunded ?? charge.amount ?? 0,
        currency: charge.currency || 'usd',
        reason: String(refundReason),
        metadata: (charge.metadata as Record<string, string>) ?? {},
      });
    }

    return {
      received: true,
      eventType: event.type,
      refundChargeId: chargeId,
    };
  }

  if (event.type === 'checkout.session.expired') {
    const session = event.data.object as Stripe.Checkout.Session;
    const sessionId = session.id || event.id;
    const dedupKey = `session_expired:${sessionId}`;
    if (params.fulfilledSessionIds.has(sessionId) || params.fulfilledSessionIds.has(dedupKey)) {
      return {
        received: true,
        eventType: event.type,
        duplicate: true,
        expiredSessionId: sessionId,
      };
    }

    const claimed = await claimIdempotencyKey(dedupKey);
    if (!claimed) {
      return {
        received: true,
        eventType: event.type,
        duplicate: true,
        expiredSessionId: sessionId,
      };
    }

    const meta = session.metadata ?? {};
    const customerEmail = (
      meta.buyerEmail ||
      session.customer_details?.email ||
      session.customer_email ||
      ''
    )
      .trim()
      .toLowerCase();
    const customerName = (
      meta.buyerName ||
      session.customer_details?.name ||
      'WashBizHub Buyer'
    ).trim();
    const isCreditPack = meta.kind === 'cleanbi_credit_pack';
    const rawTierId = (meta.tierId || '').trim();
    const productType: ExpiredStripeCheckoutSessionEvent['productType'] = isCreditPack
      ? 'credit_pack'
      : rawTierId.startsWith('template_')
        ? 'template'
        : 'pricing_tier';
    const itemId = isCreditPack
      ? meta.packId || 'pack_5'
      : isPaidTierId(rawTierId)
        ? rawTierId
        : 'full_cleanbi';
    const itemName = isCreditPack
      ? itemId === 'pack_15'
        ? '15-Grade CLEANBI™ Credit Pack'
        : '5-Grade CLEANBI™ Credit Pack'
      : isPaidTierId(rawTierId)
        ? PRICING_TIERS[rawTierId].name
        : 'WashBizHub Order';

    if (params.onSessionExpired) {
      await params.onSessionExpired({
        sessionId,
        customerEmail,
        customerName,
        itemId,
        itemName,
        productType,
        address: (meta.address || '').trim(),
        amountTotalCents: session.amount_total ?? 0,
      });
    }

    return {
      received: true,
      eventType: event.type,
      expiredSessionId: sessionId,
    };
  }

  return { received: true, eventType: event.type };
}
