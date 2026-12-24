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
import { resolveExcelVaultPurchaseFromPaymentLinkId } from '../src/config/excel-vault-catalog.ts';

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
  customer?: string | { id?: string } | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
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
    cancel?: (id: string) => Promise<StripeSubscriptionLike>;
  };
  coupons?: {
    list?: (params?: { limit?: number }) => Promise<{
      data: Array<{
        id: string;
        name?: string | null;
        percent_off?: number | null;
        valid?: boolean;
        metadata?: Record<string, string>;
      }>;
    }>;
    create: (params: {
      name?: string;
      amount_off?: number;
      percent_off?: number;
      currency?: string;
      duration: 'once' | 'repeating' | 'forever';
      metadata?: Record<string, string>;
    }) => Promise<{ id: string; percent_off?: number | null; valid?: boolean }>;
  };
  charges?: {
    list: (params: {
      payment_intent?: string;
      customer?: string;
      limit?: number;
    }) => Promise<{
      data: Array<{
        id: string;
        refunded?: boolean;
        amount_refunded?: number;
        amount?: number;
        payment_intent?: string | { id?: string } | null;
        metadata?: Record<string, string>;
      }>;
    }>;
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

export type OperatorProTierId =
  | 'pro_monthly'
  | 'pro_annual'
  | 'broker_elite'
  | 'broker_elite_annual';

export type ServiceGuyTierId = 'service_guy_pro' | 'service_guy_pro_annual';

export type DealPassTierId = 'full_cleanbi' | 'acquisition_memo' | 'buyer_bundle';

export type BillingState =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'refunded'
  | 'none';

export interface VerifiedDealPassRecord {
  tierId: DealPassTierId;
  orderId: string;
  sessionId: string;
  address: string;
  purchasedAtIso: string;
}

export interface UpgradeCreditEligibility {
  eligible: boolean;
  creditCents: number;
  fromTierId: ServiceGuyTierId | 'acquisition_memo' | null;
  fromSubscriptionId: string | null;
  fromSessionId: string | null;
  reason: string;
}

const OPERATOR_OR_ELITE_TIERS = new Set<string>([
  'pro_monthly',
  'pro_annual',
  'broker_elite',
  'broker_elite_annual',
]);

const SERVICE_GUY_TIERS = new Set<string>([
  'service_guy_pro',
  'service_guy_pro_annual',
]);

const DEAL_PASS_TIERS = new Set<string>([
  'full_cleanbi',
  'acquisition_memo',
  'buyer_bundle',
]);

export function isOperatorOrEliteTier(tierId: string): tierId is OperatorProTierId {
  return OPERATOR_OR_ELITE_TIERS.has(tierId);
}

export function isServiceGuyTier(tierId: string): tierId is ServiceGuyTierId {
  return SERVICE_GUY_TIERS.has(tierId);
}

export function isDealPassTier(tierId: string): tierId is DealPassTierId {
  return DEAL_PASS_TIERS.has(tierId);
}

export function classifySubscriptionTier(
  sub: StripeSubscriptionLike
): OperatorProTierId | ServiceGuyTierId | null {
  const metaTier = (sub.metadata?.tierId || '').trim();
  if (isOperatorOrEliteTier(metaTier) || isServiceGuyTier(metaTier)) {
    return metaTier;
  }

  const amounts = (sub.items?.data ?? [])
    .map((item) => item.price?.unit_amount)
    .filter((v): v is number => typeof v === 'number');

  const eliteAnnualAmount = Math.round(PRICING_TIERS.broker_elite_annual.priceDollars * 100);
  const eliteAmount = Math.round(PRICING_TIERS.broker_elite.priceDollars * 100);
  const proAnnualAmount = Math.round(PRICING_TIERS.pro_annual.priceDollars * 100);
  const proAmount = Math.round(PRICING_TIERS.pro_monthly.priceDollars * 100);
  const techAnnualAmount = Math.round(PRICING_TIERS.service_guy_pro_annual.priceDollars * 100);
  const techAmount = Math.round(PRICING_TIERS.service_guy_pro.priceDollars * 100);

  if (amounts.includes(eliteAnnualAmount)) return 'broker_elite_annual';
  if (amounts.includes(eliteAmount)) return 'broker_elite';
  if (amounts.includes(proAnnualAmount)) return 'pro_annual';
  if (amounts.includes(proAmount)) return 'pro_monthly';
  if (amounts.includes(techAnnualAmount)) return 'service_guy_pro_annual';
  if (amounts.includes(techAmount)) return 'service_guy_pro';
  return null;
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
  const requestingUpgradeToOperator = isOperatorOrEliteTier(tierId);

  for (const sub of subs.data) {
    if (!activeStatuses.has(sub.status)) continue;

    const classified = classifySubscriptionTier(sub);
    // Allow Service Guy AI Pro subscribers to upgrade directly to Operator Pro / Broker Elite
    // with their 100% upgrade credit instead of blocking them as duplicate subscriptions.
    if (requestingUpgradeToOperator && classified && isServiceGuyTier(classified)) {
      continue;
    }

    if (classified) {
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

/**
 * Evaluates server-side 100% upgrade credit eligibility:
 * - Active Service Guy AI Pro ($49/mo or $468/yr) -> Operator Pro ($149/mo or $1,428/yr) / Broker Elite
 * - Paid Acquisition Memo ($129) within 30 days -> Operator Pro / Broker Elite
 */
export async function findUpgradeCreditEligibility(
  stripe: StripeClientLike,
  customerId: string,
  targetTierId: PaidPricingTierId,
  nowMs = Date.now()
): Promise<UpgradeCreditEligibility> {
  if (!isOperatorOrEliteTier(targetTierId)) {
    return {
      eligible: false,
      creditCents: 0,
      fromTierId: null,
      fromSubscriptionId: null,
      fromSessionId: null,
      reason: '',
    };
  }

  const targetCents = resolveServerPricing(targetTierId).unitAmountCents;

  // 1. Check for active Service Guy AI Pro subscription upgrade -> 100% credit toward Operator Pro
  const subs = await stripe.subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 20,
  });
  const activeStatuses = new Set(['active', 'trialing']);
  for (const sub of subs.data) {
    if (!activeStatuses.has(sub.status)) continue;
    const classified = classifySubscriptionTier(sub);
    if (classified === 'service_guy_pro' || classified === 'service_guy_pro_annual') {
      const subAmount =
        sub.items?.data?.[0]?.price?.unit_amount ??
        Math.round(PRICING_TIERS[classified].priceDollars * 100);
      const creditCents = Math.max(0, Math.min(subAmount, targetCents));
      return {
        eligible: creditCents > 0,
        creditCents,
        fromTierId: classified,
        fromSubscriptionId: sub.id,
        fromSessionId: null,
        reason: `100% Service Guy AI Pro upgrade credit ($${(creditCents / 100).toFixed(0)}) applied toward ${PRICING_TIERS[targetTierId].name}.`,
      };
    }
  }

  // 2. Check for paid Acquisition Memo ($129) within 30 days -> 100% credit toward Operator Pro
  if (stripe.checkout.sessions.list) {
    try {
      const sessions = await stripe.checkout.sessions.list({
        customer: customerId,
        limit: 20,
      });
      const thirtyDaysSec = 30 * 24 * 60 * 60;
      const nowSec = Math.floor(nowMs / 1000);
      for (const session of sessions.data ?? []) {
        if (session.payment_status !== 'paid') continue;
        if (session.metadata?.tierId !== 'acquisition_memo') continue;
        if (typeof session.created === 'number' && nowSec - session.created > thirtyDaysSec) {
          continue;
        }
        const paidCents =
          session.amount_total ?? Math.round(PRICING_TIERS.acquisition_memo.priceDollars * 100);
        const creditCents = Math.max(0, Math.min(paidCents, targetCents));
        if (creditCents > 0) {
          return {
            eligible: true,
            creditCents,
            fromTierId: 'acquisition_memo',
            fromSubscriptionId: null,
            fromSessionId: session.id,
            reason: `100% 30-day Acquisition Memo credit ($${(creditCents / 100).toFixed(0)}) applied toward ${PRICING_TIERS[targetTierId].name}.`,
          };
        }
      }
    } catch {
      // Non-fatal: continue without one-time credit lookup if Stripe session list is unavailable
    }
  }

  return {
    eligible: false,
    creditCents: 0,
    fromTierId: null,
    fromSubscriptionId: null,
    fromSessionId: null,
    reason: '',
  };
}

export interface ProSubscriptionEntitlement {
  hasActivePro: boolean;
  hasServiceGuyPro: boolean;
  tierId: OperatorProTierId | null;
  serviceGuyTierId: ServiceGuyTierId | null;
  status: string | null;
  billingState: BillingState;
  cancelAtPeriodEnd: boolean;
  currentPeriodEndIso: string | null;
  dealPasses: VerifiedDealPassRecord[];
  refunded: boolean;
  lastRefundedAtIso: string | null;
  customerId: string | null;
}

export interface ServerEntitlementState {
  email: string;
  customerId: string | null;
  hasActivePro: boolean;
  hasServiceGuyPro: boolean;
  tierId: OperatorProTierId | null;
  serviceGuyTierId: ServiceGuyTierId | null;
  status: string | null;
  billingState: BillingState;
  cancelAtPeriodEnd: boolean;
  currentPeriodEndIso: string | null;
  dealPasses: VerifiedDealPassRecord[];
  refundedSessionIds: Set<string>;
  refundedOrderIds: Set<string>;
  refundedPaymentIntentIds: Set<string>;
  lastRefundedAtIso: string | null;
  updatedAtIso: string;
}

/**
 * Webhook-driven server-side entitlement ledger.
 * Updated strictly from verified Stripe webhooks (signature-checked) and verified Stripe API reads.
 */
export class ServerEntitlementStore {
  private readonly byEmail = new Map<string, ServerEntitlementState>();
  private readonly emailByCustomerId = new Map<string, string>();
  private readonly refundedSessionIdsGlobal = new Set<string>();
  private readonly refundedPaymentIntentIdsGlobal = new Set<string>();

  private getOrInit(email: string): ServerEntitlementState {
    const key = email.trim().toLowerCase();
    const existing = this.byEmail.get(key);
    if (existing) return existing;
    const fresh: ServerEntitlementState = {
      email: key,
      customerId: null,
      hasActivePro: false,
      hasServiceGuyPro: false,
      tierId: null,
      serviceGuyTierId: null,
      status: null,
      billingState: 'none',
      cancelAtPeriodEnd: false,
      currentPeriodEndIso: null,
      dealPasses: [],
      refundedSessionIds: new Set<string>(),
      refundedOrderIds: new Set<string>(),
      refundedPaymentIntentIds: new Set<string>(),
      lastRefundedAtIso: null,
      updatedAtIso: new Date().toISOString(),
    };
    this.byEmail.set(key, fresh);
    return fresh;
  }

  recordCheckoutFulfilled(order: FulfilledStripeOrder): void {
    const email = order.buyerEmail.trim().toLowerCase();
    if (!email) return;
    const state = this.getOrInit(email);
    if (order.customerId) {
      state.customerId = order.customerId;
      this.emailByCustomerId.set(order.customerId, email);
    }
    if (isOperatorOrEliteTier(order.tierId)) {
      state.hasActivePro = true;
      state.hasServiceGuyPro = true;
      state.tierId = order.tierId;
      state.serviceGuyTierId = null;
      state.status = 'active';
      state.billingState = 'active';
      state.cancelAtPeriodEnd = false;
    } else if (isServiceGuyTier(order.tierId)) {
      state.hasServiceGuyPro = true;
      if (!state.hasActivePro) {
        state.serviceGuyTierId = order.tierId;
        state.status = 'active';
        state.billingState = 'active';
        state.cancelAtPeriodEnd = false;
      }
    } else if (isDealPassTier(order.tierId)) {
      const exists = state.dealPasses.some((p) => p.sessionId === order.sessionId);
      if (!exists) {
        state.dealPasses.push({
          tierId: order.tierId,
          orderId: order.orderId,
          sessionId: order.sessionId,
          address: order.address,
          purchasedAtIso: new Date().toISOString(),
        });
      }
      if (state.billingState === 'none') {
        state.billingState = 'active';
      }
    }
    state.updatedAtIso = new Date().toISOString();
  }

  recordSubscriptionLifecycle(event: SubscriptionLifecycleEvent): void {
    const resolvedEmail =
      event.customerEmail.trim().toLowerCase() ||
      (event.customerId ? this.emailByCustomerId.get(event.customerId) ?? '' : '');
    if (!resolvedEmail) return;
    const state = this.getOrInit(resolvedEmail);
    if (event.customerId) {
      state.customerId = event.customerId;
      this.emailByCustomerId.set(event.customerId, resolvedEmail);
    }

    const isActive = event.status === 'active' || event.status === 'trialing';
    state.status = event.status;
    state.cancelAtPeriodEnd = event.cancelAtPeriodEnd;
    state.currentPeriodEndIso = event.currentPeriodEndIso;

    if (event.eventType === 'customer.subscription.deleted' || event.status === 'canceled') {
      if (event.tierId && isServiceGuyTier(event.tierId) && state.hasActivePro) {
        // Superseded Service Guy sub canceled during upgrade to Operator Pro — keep Operator Pro active
        state.serviceGuyTierId = null;
      } else {
        state.hasActivePro = false;
        state.hasServiceGuyPro = false;
        state.tierId = null;
        state.serviceGuyTierId = null;
        state.billingState = 'canceled';
      }
    } else if (isActive) {
      state.billingState = event.status === 'trialing' ? 'trialing' : 'active';
      if (event.tierId && isOperatorOrEliteTier(event.tierId)) {
        state.hasActivePro = true;
        state.hasServiceGuyPro = true;
        state.tierId = event.tierId;
        state.serviceGuyTierId = null;
      } else if (event.tierId && isServiceGuyTier(event.tierId)) {
        state.hasServiceGuyPro = true;
        if (!state.hasActivePro) {
          state.serviceGuyTierId = event.tierId;
        }
      }
    } else if (event.status === 'past_due' || event.status === 'unpaid') {
      state.hasActivePro = false;
      state.hasServiceGuyPro = false;
      state.billingState = 'past_due';
    }
    state.updatedAtIso = new Date().toISOString();
  }

  recordPaymentFailed(failed: FailedStripeInvoiceEvent): void {
    const resolvedEmail =
      failed.customerEmail.trim().toLowerCase() ||
      (failed.customerId ? this.emailByCustomerId.get(failed.customerId) ?? '' : '');
    if (!resolvedEmail) return;
    const state = this.getOrInit(resolvedEmail);
    state.status = 'past_due';
    state.billingState = 'past_due';
    state.updatedAtIso = new Date().toISOString();
  }

  recordChargeRefunded(refund: StripeChargeRefundEvent): void {
    if (refund.paymentIntentId) {
      this.refundedPaymentIntentIdsGlobal.add(refund.paymentIntentId);
    }
    const refundedSessionId = (refund.metadata.sessionId || '').trim();
    if (refundedSessionId) {
      this.refundedSessionIdsGlobal.add(refundedSessionId);
    }
    const resolvedEmail =
      (refund.receiptEmail || refund.metadata.buyerEmail || '').trim().toLowerCase() ||
      (refund.customerId ? this.emailByCustomerId.get(refund.customerId) ?? '' : '');
    if (!resolvedEmail) return;
    const state = this.getOrInit(resolvedEmail);
    if (refund.paymentIntentId) {
      state.refundedPaymentIntentIds.add(refund.paymentIntentId);
    }
    if (refundedSessionId) {
      state.refundedSessionIds.add(refundedSessionId);
    }
    const refundedOrderId = (refund.metadata.orderId || '').trim();
    if (refundedOrderId) {
      state.refundedOrderIds.add(refundedOrderId);
      state.dealPasses = state.dealPasses.filter((p) => p.orderId !== refundedOrderId);
    }
    if (refundedSessionId) {
      state.dealPasses = state.dealPasses.filter((p) => p.sessionId !== refundedSessionId);
    }
    state.lastRefundedAtIso = new Date().toISOString();
    if (!state.hasActivePro && !state.hasServiceGuyPro && state.dealPasses.length === 0) {
      state.billingState = 'refunded';
    }
    state.updatedAtIso = new Date().toISOString();
  }

  isPaymentIntentRefunded(paymentIntentId: string | null | undefined): boolean {
    if (!paymentIntentId) return false;
    return this.refundedPaymentIntentIdsGlobal.has(paymentIntentId);
  }

  isSessionRefunded(sessionId: string | null | undefined): boolean {
    if (!sessionId) return false;
    return this.refundedSessionIdsGlobal.has(sessionId);
  }

  getByEmail(email: string): ServerEntitlementState | null {
    const key = email.trim().toLowerCase();
    return key ? this.byEmail.get(key) ?? null : null;
  }

  clear(): void {
    this.byEmail.clear();
    this.emailByCustomerId.clear();
    this.refundedSessionIdsGlobal.clear();
    this.refundedPaymentIntentIdsGlobal.clear();
  }
}

export async function checkActiveProSubscriptionForEmail(
  stripe: StripeClientLike,
  email: string,
  entitlementStore?: ServerEntitlementStore
): Promise<ProSubscriptionEntitlement> {
  const normalized = email.trim().toLowerCase();
  const webhookState = normalized && entitlementStore ? entitlementStore.getByEmail(normalized) : null;

  if (!normalized) {
    return {
      hasActivePro: false,
      hasServiceGuyPro: false,
      tierId: null,
      serviceGuyTierId: null,
      status: null,
      billingState: 'none',
      cancelAtPeriodEnd: false,
      currentPeriodEndIso: null,
      dealPasses: [],
      refunded: false,
      lastRefundedAtIso: null,
      customerId: null,
    };
  }

  const customer = await findExistingStripeCustomer(stripe, { email: normalized });
  if (!customer) {
    return {
      hasActivePro: webhookState?.hasActivePro ?? false,
      hasServiceGuyPro: webhookState?.hasServiceGuyPro ?? false,
      tierId: webhookState?.tierId ?? null,
      serviceGuyTierId: webhookState?.serviceGuyTierId ?? null,
      status: webhookState?.status ?? null,
      billingState: webhookState?.billingState ?? 'none',
      cancelAtPeriodEnd: webhookState?.cancelAtPeriodEnd ?? false,
      currentPeriodEndIso: webhookState?.currentPeriodEndIso ?? null,
      dealPasses: webhookState?.dealPasses ?? [],
      refunded: Boolean(webhookState?.lastRefundedAtIso),
      lastRefundedAtIso: webhookState?.lastRefundedAtIso ?? null,
      customerId: webhookState?.customerId ?? null,
    };
  }

  const subs = await stripe.subscriptions.list({
    customer: customer.id,
    status: 'all',
    limit: 20,
  });

  // Collect verified one-time deal passes from paid Checkout sessions (excluding refunded sessions/PIs)
  const dealPasses: VerifiedDealPassRecord[] = [...(webhookState?.dealPasses ?? [])];
  let refundedFromStripe = false;
  if (stripe.checkout.sessions.list) {
    try {
      const sessions = await stripe.checkout.sessions.list({
        customer: customer.id,
        limit: 25,
      });
      for (const s of sessions.data ?? []) {
        if (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required') continue;
        const rawTier = (s.metadata?.tierId || '').trim();
        if (!isDealPassTier(rawTier)) continue;
        const piId =
          typeof s.payment_intent === 'string'
            ? s.payment_intent
            : s.payment_intent?.id || '';
        let isRefunded =
          Boolean(entitlementStore?.isSessionRefunded(s.id)) ||
          Boolean(entitlementStore?.isPaymentIntentRefunded(piId));

        if (!isRefunded && piId && stripe.charges?.list) {
          try {
            const charges = await stripe.charges.list({
              payment_intent: piId,
              limit: 5,
            });
            isRefunded = (charges.data ?? []).some(
              (c) =>
                Boolean(c.refunded) ||
                (typeof c.amount_refunded === 'number' && c.amount_refunded > 0)
            );
          } catch {
            // Non-fatal: rely on webhook ledger if charges.list fails
          }
        }

        if (isRefunded) {
          refundedFromStripe = true;
          // Also prune any stale copy from dealPasses
          const idx = dealPasses.findIndex((p) => p.sessionId === s.id);
          if (idx >= 0) dealPasses.splice(idx, 1);
          continue;
        }
        if (!dealPasses.some((p) => p.sessionId === s.id)) {
          dealPasses.push({
            tierId: rawTier,
            orderId: s.metadata?.orderId || s.client_reference_id || `WBH-${s.id.slice(-8).toUpperCase()}`,
            sessionId: s.id,
            address: (s.metadata?.address || '').trim(),
            purchasedAtIso:
              typeof s.created === 'number'
                ? new Date(s.created * 1000).toISOString()
                : new Date().toISOString(),
          });
        }
      }
    } catch {
      // Non-fatal: continue with subscription verification
    }
  }

  const activeStatuses = new Set(['active', 'trialing']);
  let matchedOperator: {
    tierId: OperatorProTierId;
    status: string;
    cancelAtPeriodEnd: boolean;
    currentPeriodEndIso: string | null;
  } | null = null;
  let matchedServiceGuy: {
    tierId: ServiceGuyTierId;
    status: string;
    cancelAtPeriodEnd: boolean;
    currentPeriodEndIso: string | null;
  } | null = null;
  let fallbackInactiveStatus: string | null = null;

  for (const sub of subs.data) {
    const classified = classifySubscriptionTier(sub);
    const periodEndIso =
      typeof sub.current_period_end === 'number' && sub.current_period_end > 0
        ? new Date(sub.current_period_end * 1000).toISOString()
        : null;

    if (!activeStatuses.has(sub.status)) {
      if (
        !fallbackInactiveStatus &&
        (sub.status === 'past_due' || sub.status === 'unpaid' || sub.status === 'canceled')
      ) {
        fallbackInactiveStatus = sub.status;
      }
      continue;
    }

    if (classified && isOperatorOrEliteTier(classified)) {
      // Broker Elite takes precedence over Operator Pro if both are somehow active
      const isElite = classified === 'broker_elite' || classified === 'broker_elite_annual';
      if (
        !matchedOperator ||
        (isElite &&
          matchedOperator.tierId !== 'broker_elite' &&
          matchedOperator.tierId !== 'broker_elite_annual')
      ) {
        matchedOperator = {
          tierId: classified,
          status: sub.status,
          cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
          currentPeriodEndIso: periodEndIso,
        };
      }
    } else if (classified && isServiceGuyTier(classified)) {
      matchedServiceGuy = {
        tierId: classified,
        status: sub.status,
        cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
        currentPeriodEndIso: periodEndIso,
      };
    }
  }

  const refunded = Boolean(webhookState?.lastRefundedAtIso) || refundedFromStripe;
  const lastRefundedAtIso = webhookState?.lastRefundedAtIso ?? null;

  if (matchedOperator) {
    return {
      hasActivePro: true,
      hasServiceGuyPro: true,
      tierId: matchedOperator.tierId,
      serviceGuyTierId: null,
      status: matchedOperator.status,
      billingState: matchedOperator.status === 'trialing' ? 'trialing' : 'active',
      cancelAtPeriodEnd: matchedOperator.cancelAtPeriodEnd,
      currentPeriodEndIso: matchedOperator.currentPeriodEndIso,
      dealPasses,
      refunded,
      lastRefundedAtIso,
      customerId: customer.id,
    };
  }

  if (matchedServiceGuy) {
    return {
      hasActivePro: false,
      hasServiceGuyPro: true,
      tierId: null,
      serviceGuyTierId: matchedServiceGuy.tierId,
      status: matchedServiceGuy.status,
      billingState: matchedServiceGuy.status === 'trialing' ? 'trialing' : 'active',
      cancelAtPeriodEnd: matchedServiceGuy.cancelAtPeriodEnd,
      currentPeriodEndIso: matchedServiceGuy.currentPeriodEndIso,
      dealPasses,
      refunded,
      lastRefundedAtIso,
      customerId: customer.id,
    };
  }

  const derivedBillingState: BillingState =
    fallbackInactiveStatus === 'past_due' || fallbackInactiveStatus === 'unpaid'
      ? 'past_due'
      : fallbackInactiveStatus === 'canceled'
        ? 'canceled'
        : refunded && dealPasses.length === 0
          ? 'refunded'
          : dealPasses.length > 0
            ? 'active'
            : webhookState?.billingState ?? 'none';

  return {
    hasActivePro: false,
    hasServiceGuyPro: false,
    tierId: null,
    serviceGuyTierId: null,
    status: fallbackInactiveStatus ?? webhookState?.status ?? null,
    billingState: derivedBillingState,
    cancelAtPeriodEnd: false,
    currentPeriodEndIso: null,
    dealPasses,
    refunded,
    lastRefundedAtIso,
    customerId: customer.id,
  };
}

export interface VerifiedCheckoutSessionResult {
  verified: boolean;
  paid: boolean;
  refunded: boolean;
  sessionId: string;
  orderId: string;
  tierId: PaidPricingTierId | null;
  tierName: string;
  isSubscription: boolean;
  buyerEmail: string;
  address: string;
  amountTotalCents: number;
  upgradeCreditCents: number;
  billingState: BillingState;
}

/**
 * Server-side verification of a Stripe Checkout Session ID (`cs_...`).
 * Clients MUST verify checkout returns through this helper instead of trusting
 * `?checkout=success&tier=...` query parameters.
 */
export async function verifyStripeCheckoutSession(
  stripe: StripeClientLike,
  sessionId: string,
  entitlementStore?: ServerEntitlementStore
): Promise<VerifiedCheckoutSessionResult> {
  if (!stripe.checkout.sessions.retrieve) {
    throw new Error('Stripe client does not support checkout.sessions.retrieve.');
  }
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const meta = session.metadata ?? {};
  const rawTierId = (meta.tierId || '').trim();
  const tierId: PaidPricingTierId | null = isPaidTierId(rawTierId) ? rawTierId : null;
  const tierName = tierId ? PRICING_TIERS[tierId].name : 'WashBizHub Order';
  const orderId =
    meta.orderId ||
    session.client_reference_id ||
    `WBH-${session.id.slice(-8).toUpperCase()}`;
  const buyerEmail = (
    meta.buyerEmail ||
    session.customer_details?.email ||
    session.customer_email ||
    ''
  )
    .trim()
    .toLowerCase();
  const address = (meta.address || '').trim();
  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || '';

  const paid =
    session.payment_status === 'paid' ||
    session.payment_status === 'no_payment_required';

  let refunded =
    Boolean(entitlementStore?.isSessionRefunded(session.id)) ||
    Boolean(entitlementStore?.isPaymentIntentRefunded(paymentIntentId));

  if (!refunded && paymentIntentId && stripe.charges?.list) {
    try {
      const charges = await stripe.charges.list({
        payment_intent: paymentIntentId,
        limit: 5,
      });
      refunded = (charges.data ?? []).some(
        (c) => Boolean(c.refunded) || (typeof c.amount_refunded === 'number' && c.amount_refunded > 0)
      );
    } catch {
      // Non-fatal: rely on webhook ledger if charges.list fails
    }
  }

  const upgradeCreditCents = Number.parseInt(meta.upgradeCreditCents || '0', 10) || 0;
  const isSubscription = Boolean(
    session.mode === 'subscription' || (tierId && PRICING_TIERS[tierId].isRecurring)
  );
  const verified = paid && !refunded && Boolean(tierId);

  return {
    verified,
    paid,
    refunded,
    sessionId: session.id,
    orderId,
    tierId,
    tierName,
    isSubscription,
    buyerEmail,
    address,
    amountTotalCents: session.amount_total ?? 0,
    upgradeCreditCents,
    billingState: refunded ? 'refunded' : paid ? 'active' : 'none',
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
      upgradeCreditCents?: number;
      upgradeFromTierId?: ServiceGuyTierId | 'acquisition_memo' | null;
      upgradeCreditNote?: string;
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
    /** Buyer started checkout on /templates (e.g. Pro or Buyer Bundle from the
     * Templates page) — send them back to /templates, not the homepage. */
    returnToTemplates?: boolean;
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

  // 2. Duplicate-Subscription Guard for recurring plans (allows Service Guy -> Operator Pro upgrade)
  let upgradeCredit: UpgradeCreditEligibility = {
    eligible: false,
    creditCents: 0,
    fromTierId: null,
    fromSubscriptionId: null,
    fromSessionId: null,
    reason: '',
  };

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

    upgradeCredit = await findUpgradeCreditEligibility(stripe, customer.id, tier.id);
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

  const isTemplate = isTemplateTierId(tier.id) || params.returnToTemplates === true;
  const refundPolicyUrl = `${baseUrl}/refund-policy`;
  const submitMessage = upgradeCredit.eligible
    ? `${upgradeCredit.reason} Cancel anytime. 30-day money-back guarantee: ${refundPolicyUrl}`
    : tier.isRecurring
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
    ...(upgradeCredit.eligible
      ? {
          upgradeCreditCents: String(upgradeCredit.creditCents),
          upgradeFromTierId: upgradeCredit.fromTierId ?? '',
          upgradeFromSubscriptionId: upgradeCredit.fromSubscriptionId ?? '',
          upgradeFromSessionId: upgradeCredit.fromSessionId ?? '',
        }
      : {}),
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

  let upgradeCouponId: string | null = null;
  if (upgradeCredit.eligible && upgradeCredit.creditCents > 0 && stripe.coupons?.create) {
    try {
      const coupon = await stripe.coupons.create({
        name:
          upgradeCredit.fromTierId === 'acquisition_memo'
            ? 'WashBizHub 100% Acquisition Memo Credit'
            : 'WashBizHub 100% Service Guy AI Pro Upgrade Credit',
        amount_off: upgradeCredit.creditCents,
        currency: 'usd',
        duration: 'once',
        metadata: {
          orderId,
          upgradeFromTierId: upgradeCredit.fromTierId ?? '',
          upgradeFromSubscriptionId: upgradeCredit.fromSubscriptionId ?? '',
          platform: 'washbizhub',
        },
      });
      upgradeCouponId = coupon.id;
    } catch {
      upgradeCouponId = null;
    }
  }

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
    ...(upgradeCouponId
      ? { discounts: [{ coupon: upgradeCouponId }] }
      : { allow_promotion_codes: true }),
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
    ...(upgradeCredit.eligible
      ? {
          upgradeCreditCents: upgradeCredit.creditCents,
          upgradeFromTierId: upgradeCredit.fromTierId,
          upgradeCreditNote: upgradeCredit.reason,
        }
      : {}),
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
        'No Stripe billing profile was found for that email address. Email nick@washbizhub.com if you purchased under a different email.',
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

export interface SubscriptionLifecycleEvent {
  eventType:
    | 'customer.subscription.created'
    | 'customer.subscription.updated'
    | 'customer.subscription.deleted';
  subscriptionId: string;
  customerId: string;
  customerEmail: string;
  tierId: OperatorProTierId | ServiceGuyTierId | null;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEndIso: string | null;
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

  const hasSubscription = Boolean(
    (invoice as unknown as { subscription?: string | { id?: string } | null }).subscription ||
      String(invoice.billing_reason ?? '').startsWith('subscription')
  );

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
  if (amountCents === Math.round(PRICING_TIERS.service_guy_pro.priceDollars * 100)) {
    return hasSubscription ? 'service_guy_pro' : 'full_cleanbi';
  }
  return 'pro_monthly';
}

export const STRIPE_WEBHOOK_REPLAY_TOLERANCE_SEC = 300;

/**
 * Thrown strictly for Stripe webhook signature, timestamp replay, or raw-body
 * verification failures so the HTTP handler returns 400 ONLY for invalid signatures
 * and 500 for downstream fulfillment failures (allowing Stripe to retry).
 */
export class StripeWebhookSignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StripeWebhookSignatureError';
  }
}

export interface PaymentIntentFailedEvent {
  paymentIntentId: string;
  customerId: string;
  customerEmail: string;
  amountCents: number;
  currency: string;
  failureCode: string;
  failureMessage: string;
  metadata: Record<string, string>;
}

export interface ChargeDisputeCreatedEvent {
  disputeId: string;
  chargeId: string;
  paymentIntentId: string;
  amountCents: number;
  currency: string;
  reason: string;
  status: string;
  evidenceDueByIso: string | null;
  metadata: Record<string, string>;
}

export interface StripeWebhookStageLog {
  eventId: string;
  eventType: string;
  stage:
    | 'verified'
    | 'claimed_processing'
    | 'fulfilled'
    | 'failed_retryable'
    | 'duplicate_skipped'
    | 'skipped'
    | 'ignored_unhandled';
  dedupKey?: string;
  detail?: string;
}

/**
 * Picks which endpoint signing secret must verify a webhook delivery.
 *
 * Stripe signs test-mode deliveries with the TEST endpoint's signing secret and
 * live deliveries with the LIVE endpoint's secret, so one endpoint URL serving
 * both modes needs both secrets configured. The ONLY thing read from the
 * unverified payload is the top-level `livemode` boolean, used solely to choose
 * which secret runs FULL signature verification — the payload is never trusted
 * or acted on until `constructEvent` verifies the signature over the exact raw
 * bytes (which include that flag, so flipping it invalidates the signature).
 *
 * - `livemode === true`, or the flag is missing/unreadable: the live secret —
 *   byte-for-byte the historical single-secret behavior.
 * - `livemode === false`: the test secret. When no test secret is configured,
 *   the delivery is rejected exactly like a bad signature, so production
 *   behavior is unchanged until STRIPE_WEBHOOK_SECRET_TEST is set.
 */
export function selectStripeWebhookVerificationSecret(
  rawBody: Buffer | string,
  secrets: { liveSecret: string; testSecret?: string }
): string {
  let livemode: unknown;
  try {
    const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
    livemode = (JSON.parse(text) as { livemode?: unknown } | null)?.livemode;
  } catch {
    livemode = undefined;
  }
  if (livemode === false) {
    const testSecret = secrets.testSecret?.trim();
    if (!testSecret) {
      throw new StripeWebhookSignatureError(
        'Stripe test-mode webhook received but STRIPE_WEBHOOK_SECRET_TEST is not configured on the server.'
      );
    }
    return testSecret;
  }
  return secrets.liveSecret;
}

export async function verifyAndProcessStripeWebhook(
  stripe: StripeClientLike,
  params: {
    rawBody: Buffer | string;
    signature: string;
    webhookSecret: string;
    webhookSecretTest?: string;
    appBaseUrl: string;
    fulfilledSessionIds: Set<string>;
    claimEventKey?: (dedupKey: string, eventType: string) => Promise<{ claimed: boolean }>;
    completeEventKey?: (dedupKey: string, eventType: string) => Promise<void>;
    failEventKey?: (dedupKey: string, eventType: string, errorMessage?: string) => Promise<void>;
    onStageLog?: (entry: StripeWebhookStageLog) => void;
    toleranceSeconds?: number;
    nowSec?: number;
    onFulfill: (order: FulfilledStripeOrder) => Promise<void>;
    onCreditPackFulfill?: (packOrder: FulfilledCreditPackOrder) => Promise<void>;
    onInvoicePaid?: (invoice: PaidStripeInvoiceEvent) => Promise<void>;
    onPaymentFailed?: (failed: FailedStripeInvoiceEvent) => Promise<void>;
    onPaymentIntentFailed?: (failed: PaymentIntentFailedEvent) => Promise<void>;
    onChargeRefunded?: (refund: StripeChargeRefundEvent) => Promise<void>;
    onChargeDisputeCreated?: (dispute: ChargeDisputeCreatedEvent) => Promise<void>;
    onSessionExpired?: (expired: ExpiredStripeCheckoutSessionEvent) => Promise<void>;
    onSubscriptionLifecycle?: (lifecycle: SubscriptionLifecycleEvent) => Promise<void>;
  }
): Promise<{
  received: boolean;
  eventId?: string;
  eventType: string;
  duplicate?: boolean;
  skippedReason?: string;
  subscriptionId?: string;
  fulfilledOrderId?: string;
  creditPackFulfilled?: boolean;
  expiredSessionId?: string;
  invoiceId?: string;
  refundChargeId?: string;
  paymentIntentId?: string;
  disputeId?: string;
}> {
  const tolerance = params.toleranceSeconds ?? STRIPE_WEBHOOK_REPLAY_TOLERANCE_SEC;
  let event: Stripe.Event;
  try {
    const verificationSecret = selectStripeWebhookVerificationSecret(params.rawBody, {
      liveSecret: params.webhookSecret,
      testSecret: params.webhookSecretTest,
    });
    event = stripe.webhooks.constructEvent(
      params.rawBody,
      params.signature,
      verificationSecret,
      tolerance
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Stripe webhook signature verification failed.';
    throw new StripeWebhookSignatureError(message);
  }

  // Explicit replay protection check on Stripe-Signature timestamp header when present (`t=...`)
  const tsMatch = params.signature.match(/(?:^|,)\s*t=(\d+)/);
  if (tsMatch) {
    const sigTimestampSec = Number.parseInt(tsMatch[1], 10);
    const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
    if (!Number.isFinite(sigTimestampSec) || Math.abs(nowSec - sigTimestampSec) > tolerance) {
      throw new StripeWebhookSignatureError(
        'Stripe webhook timestamp outside replay tolerance window.'
      );
    }
  }

  const eventId = event.id || `evt_unknown_${Date.now()}`;
  const baseUrl = params.appBaseUrl.replace(/\/+$/, '');

  const emitStage = (
    stage: StripeWebhookStageLog['stage'],
    dedupKey?: string,
    detail?: string
  ): void => {
    params.onStageLog?.({
      eventId,
      eventType: event.type,
      stage,
      dedupKey,
      detail,
    });
  };

  emitStage('verified');

  /**
   * Executes fulfillment under a 3-state claim (`processing` -> `fulfilled` | `failed`).
   * - Never marks `fulfilledSessionIds` until `work()` succeeds.
   * - On failure, marks claim `failed` so Stripe retries succeed instead of locking out.
   */
  async function executeWithClaim<T>(
    dedupKey: string,
    work: () => Promise<T>
  ): Promise<{ duplicate: true } | { duplicate: false; value: T }> {
    if (params.fulfilledSessionIds.has(dedupKey)) {
      emitStage('duplicate_skipped', dedupKey, 'in_memory_fulfilled_cache');
      return { duplicate: true };
    }
    if (params.claimEventKey) {
      const claim = await params.claimEventKey(dedupKey, event.type);
      if (!claim.claimed) {
        emitStage('duplicate_skipped', dedupKey, 'persistent_claim_already_held');
        return { duplicate: true };
      }
    }

    emitStage('claimed_processing', dedupKey);
    try {
      const value = await work();
      params.fulfilledSessionIds.add(dedupKey);
      if (params.completeEventKey) {
        await params.completeEventKey(dedupKey, event.type);
      }
      emitStage('fulfilled', dedupKey);
      return { duplicate: false, value };
    } catch (err) {
      const safeDetail = (
        err instanceof Error ? err.message : 'Fulfillment handler threw an error'
      )
        .replace(/(sk_|rk_|pk_|whsec_|re_)[A-Za-z0-9_]+/g, '[REDACTED]')
        .slice(0, 240);
      emitStage('failed_retryable', dedupKey, safeDetail);
      if (params.failEventKey) {
        try {
          await params.failEventKey(dedupKey, event.type, safeDetail);
        } catch {
          // Never mask original fulfillment error
        }
      }
      throw err;
    }
  }

  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    if (params.fulfilledSessionIds.has(session.id)) {
      emitStage('duplicate_skipped', session.id, 'in_memory_fulfilled_cache');
      return { received: true, eventId, eventType: event.type, duplicate: true };
    }

    const meta = session.metadata ?? {};

    // Excel Vault Payment Link purchases: the session's payment_link ID is the
    // only SKU signal (Payment Links carry no WashBizHub tier metadata). These
    // must NEVER fall into the amount-based credit-pack resolver (a $49 Excel
    // workbook would otherwise grant 5 CLEANBI™ credits) or the default-tier
    // fulfillment below. Delivery is handled at return/recovery time by
    // server/routes/excelVault.ts (the .xlsx files live in private/workbooks/;
    // the buyer verifies their session on /templates or recovers signed links
    // by checkout email), so the webhook still grants nothing here — the
    // purchase is acknowledged and skipped explicitly instead of
    // mis-fulfilled. (The skippedReason string is kept for continuity with
    // existing logs/tests even though server-side delivery now exists.)
    const excelPurchase = resolveExcelVaultPurchaseFromPaymentLinkId(
      typeof session.payment_link === 'string' ? session.payment_link : null
    );
    if (excelPurchase) {
      emitStage('skipped', session.id, 'excel_vault_payment_link_no_server_delivery');
      return {
        received: true,
        eventId,
        eventType: event.type,
        skippedReason: 'excel_vault_payment_link_no_server_delivery',
      };
    }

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
        emitStage('skipped', session.id, 'awaiting_async_payment_settlement');
        return {
          received: true,
          eventId,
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
        emitStage('skipped', session.id, 'missing_credit_pack_buyer_identity');
        return {
          received: true,
          eventId,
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

      const run = await executeWithClaim(session.id, async () => {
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
      });

      if (run.duplicate) {
        return { received: true, eventId, eventType: event.type, duplicate: true };
      }

      return {
        received: true,
        eventId,
        eventType: event.type,
        fulfilledOrderId: `CRED-${session.id.slice(-8).toUpperCase()}`,
        creditPackFulfilled: true,
      };
    }

    if (session.payment_status === 'unpaid') {
      emitStage('skipped', session.id, 'awaiting_async_payment_settlement');
      return {
        received: true,
        eventId,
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

    const run = await executeWithClaim(session.id, async () => {
      // If upgrading from Service Guy AI Pro -> Operator Pro / Broker Elite, cancel the
      // superseded standalone subscription automatically so the customer is never double-billed.
      const supersededSubId = (meta.upgradeFromSubscriptionId || '').trim();
      if (supersededSubId && stripe.subscriptions.cancel) {
        try {
          await stripe.subscriptions.cancel(supersededSubId);
        } catch {
          // Non-fatal: already canceled or cleaned up by Stripe
        }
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
    });

    if (run.duplicate) {
      return { received: true, eventId, eventType: event.type, duplicate: true };
    }

    return {
      received: true,
      eventId,
      eventType: event.type,
      fulfilledOrderId: orderId,
    };
  }

  if (
    event.type === 'customer.subscription.created' ||
    event.type === 'customer.subscription.updated' ||
    event.type === 'customer.subscription.deleted'
  ) {
    const sub = event.data.object as unknown as StripeSubscriptionLike;
    const subscriptionId = sub.id || eventId;
    const dedupKey = `sub_lifecycle:${event.id || `${event.type}:${subscriptionId}`}`;

    const run = await executeWithClaim(dedupKey, async () => {
      const customerId =
        typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || '';
      let customerEmail = (sub.metadata?.buyerEmail || '').trim().toLowerCase();
      if (!customerEmail && customerId) {
        try {
          const retrieved = await stripe.customers.retrieve(customerId);
          if (!retrieved.deleted && retrieved.email) {
            customerEmail = retrieved.email.trim().toLowerCase();
          }
        } catch {
          // Non-fatal: continue with metadata/customerId only
        }
      }

      const tierId = classifySubscriptionTier(sub);
      const currentPeriodEndIso =
        typeof sub.current_period_end === 'number' && sub.current_period_end > 0
          ? new Date(sub.current_period_end * 1000).toISOString()
          : null;

      if (params.onSubscriptionLifecycle) {
        await params.onSubscriptionLifecycle({
          eventType: event.type,
          subscriptionId,
          customerId,
          customerEmail,
          tierId,
          status:
            sub.status ||
            (event.type === 'customer.subscription.deleted' ? 'canceled' : 'active'),
          cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
          currentPeriodEndIso,
        });
      }
    });

    if (run.duplicate) {
      return { received: true, eventId, eventType: event.type, duplicate: true, subscriptionId };
    }

    return {
      received: true,
      eventId,
      eventType: event.type,
      subscriptionId,
    };
  }

  if (event.type === 'invoice.payment_succeeded' || event.type === 'invoice.paid') {
    const invoice = event.data.object as Stripe.Invoice;
    const invoiceId = invoice.id || eventId;
    // Shared dedupKey across invoice.payment_succeeded and invoice.paid so double-delivery never sends 2 receipts
    const dedupKey = `invoice_paid:${invoiceId}`;
    if (params.fulfilledSessionIds.has(dedupKey)) {
      emitStage('duplicate_skipped', dedupKey, 'in_memory_fulfilled_cache');
      return { received: true, eventId, eventType: event.type, duplicate: true, invoiceId };
    }

    // Avoid sending a second duplicate receipt on initial checkout signup (checkout.session.completed already sends it)
    const billingReason = String(invoice.billing_reason ?? '');
    if (billingReason === 'subscription_create') {
      params.fulfilledSessionIds.add(dedupKey);
      emitStage('skipped', dedupKey, 'initial_checkout_receipt_handled_by_checkout_session_completed');
      return {
        received: true,
        eventId,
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

    const run = await executeWithClaim(dedupKey, async () => {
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
    });

    if (run.duplicate) {
      return { received: true, eventId, eventType: event.type, duplicate: true, invoiceId };
    }

    return {
      received: true,
      eventId,
      eventType: event.type,
      invoiceId,
    };
  }

  if (event.type === 'invoice.payment_failed') {
    const invoice = event.data.object as Stripe.Invoice;
    const invoiceId = invoice.id || eventId;
    const dedupKey = `invoice_failed:${invoiceId}`;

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

    const run = await executeWithClaim(dedupKey, async () => {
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
    });

    if (run.duplicate) {
      return { received: true, eventId, eventType: event.type, duplicate: true, invoiceId };
    }

    return {
      received: true,
      eventId,
      eventType: event.type,
      invoiceId,
    };
  }

  if (event.type === 'payment_intent.payment_failed') {
    const intent = event.data.object as Stripe.PaymentIntent;
    const paymentIntentId = intent.id || eventId;
    const dedupKey = `pi_failed:${paymentIntentId}`;

    const customerId =
      typeof intent.customer === 'string' ? intent.customer : intent.customer?.id || '';
    const customerEmail = (
      intent.receipt_email ||
      intent.metadata?.buyerEmail ||
      ''
    )
      .trim()
      .toLowerCase();
    const failureCode = String(intent.last_payment_error?.code || 'payment_failed');
    const failureMessage = String(
      intent.last_payment_error?.message || 'Payment intent failed at card issuer.'
    );

    const run = await executeWithClaim(dedupKey, async () => {
      if (params.onPaymentIntentFailed) {
        await params.onPaymentIntentFailed({
          paymentIntentId,
          customerId,
          customerEmail,
          amountCents: intent.amount ?? 0,
          currency: intent.currency || 'usd',
          failureCode,
          failureMessage,
          metadata: (intent.metadata as Record<string, string>) ?? {},
        });
      }
    });

    if (run.duplicate) {
      return {
        received: true,
        eventId,
        eventType: event.type,
        duplicate: true,
        paymentIntentId,
      };
    }

    return {
      received: true,
      eventId,
      eventType: event.type,
      paymentIntentId,
    };
  }

  if (event.type === 'charge.refunded') {
    const charge = event.data.object as Stripe.Charge;
    const chargeId = charge.id || eventId;
    const dedupKey = `charge_refunded:${chargeId}`;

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

    const run = await executeWithClaim(dedupKey, async () => {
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
    });

    if (run.duplicate) {
      return {
        received: true,
        eventId,
        eventType: event.type,
        duplicate: true,
        refundChargeId: chargeId,
      };
    }

    return {
      received: true,
      eventId,
      eventType: event.type,
      refundChargeId: chargeId,
    };
  }

  if (event.type === 'charge.dispute.created') {
    const dispute = event.data.object as Stripe.Dispute;
    const disputeId = dispute.id || eventId;
    const dedupKey = `dispute_created:${disputeId}`;
    const chargeId =
      typeof dispute.charge === 'string' ? dispute.charge : dispute.charge?.id || '';
    const paymentIntentId =
      typeof dispute.payment_intent === 'string'
        ? dispute.payment_intent
        : dispute.payment_intent?.id || '';
    const dueBy = dispute.evidence_details?.due_by;
    const evidenceDueByIso =
      typeof dueBy === 'number' && dueBy > 0 ? new Date(dueBy * 1000).toISOString() : null;

    const run = await executeWithClaim(dedupKey, async () => {
      if (params.onChargeDisputeCreated) {
        await params.onChargeDisputeCreated({
          disputeId,
          chargeId,
          paymentIntentId,
          amountCents: dispute.amount ?? 0,
          currency: dispute.currency || 'usd',
          reason: String(dispute.reason || 'general'),
          status: String(dispute.status || 'needs_response'),
          evidenceDueByIso,
          metadata: (dispute.metadata as Record<string, string>) ?? {},
        });
      }
    });

    if (run.duplicate) {
      return {
        received: true,
        eventId,
        eventType: event.type,
        duplicate: true,
        disputeId,
      };
    }

    return {
      received: true,
      eventId,
      eventType: event.type,
      disputeId,
    };
  }

  if (event.type === 'checkout.session.expired') {
    const session = event.data.object as Stripe.Checkout.Session;
    const sessionId = session.id || eventId;
    const dedupKey = `session_expired:${sessionId}`;
    if (params.fulfilledSessionIds.has(sessionId) || params.fulfilledSessionIds.has(dedupKey)) {
      emitStage('duplicate_skipped', dedupKey, 'in_memory_fulfilled_cache');
      return {
        received: true,
        eventId,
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

    const run = await executeWithClaim(dedupKey, async () => {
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
    });

    if (run.duplicate) {
      return {
        received: true,
        eventId,
        eventType: event.type,
        duplicate: true,
        expiredSessionId: sessionId,
      };
    }

    return {
      received: true,
      eventId,
      eventType: event.type,
      expiredSessionId: sessionId,
    };
  }

  emitStage('ignored_unhandled', undefined, 'unhandled_event_type');
  return {
    received: true,
    eventId,
    eventType: event.type,
    skippedReason: 'unhandled_event_type',
  };
}
