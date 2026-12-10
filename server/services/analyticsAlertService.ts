import crypto from 'node:crypto';
import {
  buildUnsubscribeUrl,
  dispatchViaResend,
  formatCentsUsd,
  getAdminAlertRecipients,
  renderAbandonedCartRecoveryEmail,
  renderActivityAdminAlertEmail,
  type EmailDispatchRecord,
} from './emailService.ts';
import { isEmailUnsubscribedInMemory } from './dripQueueService.ts';
import {
  dispatchCustomWebhook,
  getActiveLeadRoutingSettings,
} from '../webhook-dispatcher.ts';
import {
  createCheckoutCartInFirestore,
  fetchCheckoutCartFromFirestore,
  listCheckoutCartsFromFirestore,
  markCheckoutCartFulfilledInFirestore,
  recordActivityAlertInFirestore,
  recordEmailLogInFirestore,
  updateCheckoutCartRecoveryInFirestore,
  type ActivityAlertRecordInput,
  type CheckoutCartRecord,
} from '../firestore-rest.ts';
import { ADMIN_ALERT_EMAIL } from '../../src/config/brand-constants.ts';

export type RecoveryOfferPresetId =
  | 'bonus_credits'
  | 'broker_sanity_check'
  | 'vip_discount'
  | 'custom';

export interface RecoveryOfferPreset {
  id: RecoveryOfferPresetId;
  label: string;
  headline: string;
  details: string;
  defaultPromoCode?: string;
}

export const RECOVERY_OFFER_PRESETS: Record<RecoveryOfferPresetId, RecoveryOfferPreset> = {
  bonus_credits: {
    id: 'bonus_credits',
    label: '2 Bonus CLEANBI™ Credits Free',
    headline: 'Complimentary 2 Bonus CLEANBI™ Location Credits',
    details:
      'Complete your order in the next 48 hours and reply to this email — we will add 2 extra CLEANBI™ location credits to your account at no additional charge.',
  },
  broker_sanity_check: {
    id: 'broker_sanity_check',
    label: '15-Min Pre-LOI Broker Sanity Check',
    headline: 'Complimentary 15-Min Pre-LOI Deal Sanity Check with Nick Kremers',
    details:
      'Finish your checkout and send over the store P&L or water bill — I will personally review the lease, utility ratio, and asking multiple with you before you submit an LOI.',
  },
  vip_discount: {
    id: 'vip_discount',
    label: '15% Come-Back Courtesy Offer',
    headline: '15% Operator Courtesy Discount Reserved for 48 Hours',
    details:
      'Still comparing stores? Complete your WashBizHub underwriting access within 48 hours using your courtesy code below (or reply directly if you want us to apply it manually).',
    defaultPromoCode: 'COMEBACK15',
  },
  custom: {
    id: 'custom',
    label: 'Custom Broker Note / Offer',
    headline: 'Direct Note from WashBizHub Deal Desk',
    details: '',
  },
};

export interface StoredActivityAlert extends ActivityAlertRecordInput {
  read: boolean;
  createdAt: string;
}

// Runtime in-memory mirrors (backed by Firestore REST persistence)
const runtimeCarts = new Map<string, CheckoutCartRecord>();
const runtimeActivityAlerts: StoredActivityAlert[] = [];
const cleanbiScanCooldownMap = new Map<string, number>();

export const CLEANBI_ALERT_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes per (ipHash + normalizedAddress)
export const MAX_RECOVERY_EMAILS_PER_CART = 3;

function normalizeCartId(sessionId: string): string {
  const cleaned = sessionId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned.startsWith('cs_') ? cleaned : `cs_${cleaned || Date.now()}`;
}

export function resetAnalyticsRuntimeStateForTests(): void {
  runtimeCarts.clear();
  runtimeActivityAlerts.length = 0;
  cleanbiScanCooldownMap.clear();
}

export function listRuntimeCarts(): CheckoutCartRecord[] {
  return Array.from(runtimeCarts.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export function getRuntimeCart(sessionId: string): CheckoutCartRecord | null {
  return runtimeCarts.get(normalizeCartId(sessionId)) ?? null;
}

export function listRuntimeActivityAlerts(): StoredActivityAlert[] {
  return [...runtimeActivityAlerts];
}

function shouldSendEmailForEvent(
  eventType: ActivityAlertRecordInput['eventType']
): boolean {
  const settings = getActiveLeadRoutingSettings();
  switch (eventType) {
    case 'cleanbi_scan':
      return settings.alertOnCleanbiScan;
    case 'cleanbi_email_unlock':
      return settings.alertOnEmailUnlock;
    case 'checkout_started':
      return settings.alertOnCheckoutStarted;
    case 'purchase_completed':
      return settings.alertOnPurchase;
    case 'abandoned_cart':
      return settings.alertOnAbandonedCart;
    case 'nda_signed':
    case 'lead_captured':
      return true;
  }
}

export async function emitPlatformActivityAlert(params: {
  eventType: ActivityAlertRecordInput['eventType'];
  title: string;
  summary: string;
  actorEmail?: string;
  address?: string;
  cleanbiGrade?: string;
  cleanbiScore?: number;
  amountCents?: number;
  metadataRows?: Array<{ label: string; value: string; mono?: boolean }>;
  dedupKey?: string;
  dedupWindowMs?: number;
  nowMs?: number;
  appBaseUrl: string;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Promise<{
  suppressedByCooldown: boolean;
  alertRecord?: StoredActivityAlert;
  emailLog?: EmailDispatchRecord;
}> {
  const nowMs = params.nowMs ?? Date.now();
  if (params.dedupKey) {
    const windowMs = params.dedupWindowMs ?? CLEANBI_ALERT_COOLDOWN_MS;
    const prevMs = cleanbiScanCooldownMap.get(params.dedupKey);
    if (prevMs !== undefined && nowMs - prevMs < windowMs) {
      return { suppressedByCooldown: true };
    }
    if (cleanbiScanCooldownMap.size >= 2000) {
      for (const [k, ts] of cleanbiScanCooldownMap.entries()) {
        if (nowMs - ts >= windowMs) {
          cleanbiScanCooldownMap.delete(k);
        }
      }
      while (cleanbiScanCooldownMap.size >= 2000) {
        const oldestKey = cleanbiScanCooldownMap.keys().next().value;
        if (!oldestKey) break;
        cleanbiScanCooldownMap.delete(oldestKey);
      }
    }
    cleanbiScanCooldownMap.set(params.dedupKey, nowMs);
  }

  const sendFn = params.sendEmailFn ?? dispatchViaResend;
  const routing = getActiveLeadRoutingSettings();
  const adminRecipients = getAdminAlertRecipients();
  const alertTo = routing.alertEmail || adminRecipients.to || ADMIN_ALERT_EMAIL;
  const alertCc = adminRecipients.cc.filter(
    (c) => c.toLowerCase() !== alertTo.toLowerCase()
  );

  const amountCents = Math.max(0, Math.round(params.amountCents ?? 0));
  const amountDisplay = amountCents > 0 ? formatCentsUsd(amountCents) : undefined;
  const emailEnabled = shouldSendEmailForEvent(params.eventType);

  let emailLog: EmailDispatchRecord | undefined;
  let emailAlertStatus: 'sent' | 'skipped' | 'failed' = 'skipped';

  if (emailEnabled) {
    const rendered = renderActivityAdminAlertEmail({
      eventType: params.eventType,
      title: params.title,
      summary: params.summary,
      actorEmail: params.actorEmail,
      address: params.address,
      cleanbiGrade: params.cleanbiGrade,
      cleanbiScore: params.cleanbiScore,
      amountDisplay,
      metadataRows: params.metadataRows,
      appBaseUrl: params.appBaseUrl,
    });

    emailLog = await sendFn({
      templateKey: 'cleanbi_activity_admin_alert',
      to: alertTo,
      cc: alertCc,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo:
        params.actorEmail && params.actorEmail.includes('@')
          ? params.actorEmail
          : undefined,
      metadataSummary: `Activity Alert (${params.eventType}) | ${params.title.slice(0, 140)}`,
    });
    emailAlertStatus = emailLog.status === 'sent' ? 'sent' : 'failed';
  }

  if (
    emailEnabled &&
    routing.webhookEnabled &&
    routing.webhookUrl &&
    params.eventType !== 'lead_captured'
  ) {
    void dispatchCustomWebhook({
      url: routing.webhookUrl,
      eventType: params.eventType,
      payload: {
        title: params.title,
        summary: params.summary,
        actorEmail: params.actorEmail || '',
        address: params.address || '',
        cleanbiGrade: params.cleanbiGrade || '',
        cleanbiScore: params.cleanbiScore ?? 0,
        amountCents,
      },
    }).catch(() => undefined);
  }

  const id = `alt-${nowMs}-${crypto.randomBytes(3).toString('hex')}`;
  const stored: StoredActivityAlert = {
    id,
    eventType: params.eventType,
    title: params.title.slice(0, 180),
    summary: params.summary.slice(0, 400),
    actorEmail: (params.actorEmail || '').trim().slice(0, 160),
    address: (params.address || '').trim().slice(0, 220),
    cleanbiGrade: (params.cleanbiGrade || '').trim().slice(0, 16),
    cleanbiScore: Math.max(0, Math.min(100, Math.round(params.cleanbiScore ?? 0))),
    amountCents,
    emailAlertStatus,
    read: false,
    createdAt: new Date(nowMs).toISOString(),
  };

  runtimeActivityAlerts.unshift(stored);
  if (runtimeActivityAlerts.length > 250) {
    runtimeActivityAlerts.length = 250;
  }

  if (params.persistFirestore !== false) {
    await recordActivityAlertInFirestore(stored, emailLog);
  }

  return {
    suppressedByCooldown: false,
    alertRecord: stored,
    emailLog,
  };
}

export async function trackCheckoutStarted(params: {
  stripeSessionId: string;
  customerEmail: string;
  customerName?: string;
  customerUid?: string;
  productType: CheckoutCartRecord['productType'];
  itemId: string;
  itemName: string;
  amountCents: number;
  address?: string;
  checkoutUrl: string;
  appBaseUrl: string;
  nowIso?: string;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Promise<CheckoutCartRecord> {
  const id = normalizeCartId(params.stripeSessionId);
  const nowIso = params.nowIso ?? new Date().toISOString();
  const record: CheckoutCartRecord = {
    id,
    stripeSessionId: id,
    customerEmail: params.customerEmail.trim().toLowerCase(),
    customerName: (params.customerName || '').trim(),
    customerUid: (params.customerUid || '').trim(),
    productType: params.productType,
    itemId: params.itemId,
    itemName: params.itemName,
    amountCents: Math.max(0, Math.round(params.amountCents)),
    address: (params.address || '').trim(),
    checkoutUrl: params.checkoutUrl,
    status: 'open',
    recoveryEmailCount: 0,
    lastRecoveryOffer: '',
    lastRecoverySentAt: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  runtimeCarts.set(id, record);

  if (params.persistFirestore !== false) {
    await createCheckoutCartInFirestore(record);
  }

  const priceDisplay = formatCentsUsd(record.amountCents);
  await emitPlatformActivityAlert({
    eventType: 'checkout_started',
    title: `Checkout Started — ${record.itemName} (${priceDisplay})`,
    summary: `${record.customerEmail || 'A visitor'} opened Stripe Checkout for ${record.itemName}${
      record.address ? ` (${record.address})` : ''
    }.`,
    actorEmail: record.customerEmail,
    address: record.address,
    amountCents: record.amountCents,
    metadataRows: [
      { label: 'Product', value: record.itemName },
      { label: 'Stripe Session', value: record.stripeSessionId, mono: true },
    ],
    appBaseUrl: params.appBaseUrl,
    sendEmailFn: params.sendEmailFn,
    persistFirestore: params.persistFirestore,
  });

  return record;
}

export async function trackCheckoutCompleted(params: {
  stripeSessionId: string;
  customerEmail?: string;
  customerName?: string;
  itemId?: string;
  itemName?: string;
  productType?: CheckoutCartRecord['productType'];
  amountCents?: number;
  address?: string;
  appBaseUrl: string;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Promise<{ cart: CheckoutCartRecord; wasRecovered: boolean }> {
  const id = normalizeCartId(params.stripeSessionId);
  const existing = runtimeCarts.get(id);
  const nowIso = new Date().toISOString();

  // Idempotent guard if already completed/recovered
  if (existing && (existing.status === 'completed' || existing.status === 'recovered')) {
    return {
      cart: existing,
      wasRecovered: existing.status === 'recovered',
    };
  }

  const wasRecovered = Boolean(existing && existing.recoveryEmailCount > 0);
  const nextStatus: CheckoutCartRecord['status'] = wasRecovered ? 'recovered' : 'completed';

  const updated: CheckoutCartRecord = existing
    ? {
        ...existing,
        customerEmail:
          params.customerEmail?.trim().toLowerCase() || existing.customerEmail,
        customerName: params.customerName?.trim() || existing.customerName,
        status: nextStatus,
        updatedAt: nowIso,
      }
    : {
        id,
        stripeSessionId: id,
        customerEmail: (params.customerEmail || '').trim().toLowerCase(),
        customerName: (params.customerName || '').trim(),
        customerUid: '',
        productType: params.productType ?? 'pricing_tier',
        itemId: params.itemId || 'order',
        itemName: params.itemName || 'WashBizHub Order',
        amountCents: Math.max(0, Math.round(params.amountCents ?? 0)),
        address: (params.address || '').trim(),
        checkoutUrl: '',
        status: 'completed',
        recoveryEmailCount: 0,
        lastRecoveryOffer: '',
        lastRecoverySentAt: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  runtimeCarts.set(id, updated);

  if (params.persistFirestore !== false) {
    if (existing) {
      await markCheckoutCartFulfilledInFirestore({
        stripeSessionId: id,
        customerEmail: updated.customerEmail,
        customerName: updated.customerName,
        wasRecovered,
      });
    } else {
      const created = await createCheckoutCartInFirestore({
        ...updated,
        status: 'completed',
      });
      if (!created.ok) {
        await markCheckoutCartFulfilledInFirestore({
          stripeSessionId: id,
          customerEmail: updated.customerEmail,
          customerName: updated.customerName,
          wasRecovered,
        });
      }
    }
  }

  const priceDisplay = formatCentsUsd(updated.amountCents);
  await emitPlatformActivityAlert({
    eventType: 'purchase_completed',
    title: `${wasRecovered ? 'Recovered Cart Purchase' : 'Purchase Completed'} — ${updated.itemName} (${priceDisplay})`,
    summary: `${updated.customerEmail || 'A customer'} completed payment for ${updated.itemName}${
      wasRecovered ? ' after receiving a win-back offer' : ''
    }.`,
    actorEmail: updated.customerEmail,
    address: updated.address,
    amountCents: updated.amountCents,
    metadataRows: [
      { label: 'Order Status', value: wasRecovered ? 'RECOVERED VIA OUTREACH' : 'PAID' },
      { label: 'Stripe Session', value: updated.stripeSessionId, mono: true },
    ],
    appBaseUrl: params.appBaseUrl,
    sendEmailFn: params.sendEmailFn,
    persistFirestore: params.persistFirestore,
  });

  return { cart: updated, wasRecovered };
}

function buildSafeResumeUrl(cart: CheckoutCartRecord, appBaseUrl: string): string {
  const base = appBaseUrl.replace(/\/+$/, '');
  if (
    cart.status === 'open' &&
    cart.checkoutUrl &&
    cart.checkoutUrl.startsWith('https://checkout.stripe.com/')
  ) {
    return cart.checkoutUrl;
  }
  if (cart.productType === 'template') {
    return `${base}/templates?resume=${encodeURIComponent(cart.itemId)}`;
  }
  if (cart.productType === 'credit_pack') {
    return `${base}/?credits=1&pack=${encodeURIComponent(cart.itemId)}`;
  }
  if (cart.address) {
    return `${base}/?tier=${encodeURIComponent(cart.itemId)}&address=${encodeURIComponent(
      cart.address
    )}`;
  }
  return `${base}/calculators?tier=${encodeURIComponent(cart.itemId)}`;
}

export async function sendAbandonedCartRecoveryOffer(params: {
  cart: CheckoutCartRecord;
  presetId: RecoveryOfferPresetId;
  customHeadline?: string;
  customDetails?: string;
  promoCode?: string;
  appBaseUrl: string;
  adminAuthToken?: string;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Promise<{
  ok: boolean;
  skippedReason?: string;
  cart: CheckoutCartRecord;
  emailLog?: EmailDispatchRecord;
}> {
  const { cart } = params;
  const normalizedEmail = cart.customerEmail.trim().toLowerCase();

  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    return {
      ok: false,
      skippedReason: 'missing_customer_email',
      cart,
    };
  }

  if (cart.status === 'completed' || cart.status === 'recovered') {
    return {
      ok: false,
      skippedReason: 'already_purchased',
      cart,
    };
  }

  if (isEmailUnsubscribedInMemory(normalizedEmail)) {
    return {
      ok: false,
      skippedReason: 'unsubscribed',
      cart,
    };
  }

  if (cart.recoveryEmailCount >= MAX_RECOVERY_EMAILS_PER_CART) {
    return {
      ok: false,
      skippedReason: 'max_recovery_attempts_reached',
      cart,
    };
  }

  const preset = RECOVERY_OFFER_PRESETS[params.presetId] ?? RECOVERY_OFFER_PRESETS.bonus_credits;
  const offerHeadline = params.customHeadline?.trim() || preset.headline;
  const offerDetails =
    params.customDetails?.trim() ||
    preset.details ||
    'Reply directly if you want a quick broker sanity check on the deal before completing your order.';
  const promoCode =
    params.promoCode !== undefined
      ? params.promoCode.trim()
      : preset.defaultPromoCode || '';

  const unsubscribeUrl = buildUnsubscribeUrl(
    params.appBaseUrl,
    normalizedEmail,
    `cart-${cart.id.slice(0, 48)}`
  );
  const priceDisplay = formatCentsUsd(cart.amountCents);
  const resumeUrl = buildSafeResumeUrl(cart, params.appBaseUrl);

  const rendered = renderAbandonedCartRecoveryEmail({
    buyerName: cart.customerName || undefined,
    itemName: cart.itemName,
    priceDisplay,
    address: cart.address || undefined,
    offerHeadline,
    offerDetails,
    promoCode: promoCode || undefined,
    resumeUrl,
    appBaseUrl: params.appBaseUrl,
    unsubscribeUrl,
  });

  const sendFn = params.sendEmailFn ?? dispatchViaResend;
  const emailLog = await sendFn({
    templateKey: 'abandoned_cart_recovery',
    to: normalizedEmail,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    replyTo: 'nick@washbizhub.com',
    unsubscribeUrl,
    metadataSummary: `Cart Win-Back (${preset.id}) | ${cart.itemName} (${priceDisplay}) | ${normalizedEmail}`,
  });

  if (params.persistFirestore !== false) {
    await recordEmailLogInFirestore(emailLog, params.adminAuthToken);
  }

  if (emailLog.status !== 'sent') {
    return {
      ok: false,
      skippedReason: emailLog.errorMessage || 'email_send_failed',
      cart,
      emailLog,
    };
  }

  const nowIso = new Date().toISOString();
  const offerSummary = `${offerHeadline}${promoCode ? ` [Code: ${promoCode}]` : ''}`.slice(
    0,
    240
  );
  const updatedCart: CheckoutCartRecord = {
    ...cart,
    status: 'abandoned',
    recoveryEmailCount: Math.min(5, cart.recoveryEmailCount + 1),
    lastRecoveryOffer: offerSummary,
    lastRecoverySentAt: nowIso,
    updatedAt: nowIso,
  };

  runtimeCarts.set(updatedCart.id, updatedCart);

  if (params.persistFirestore !== false) {
    await updateCheckoutCartRecoveryInFirestore(
      {
        stripeSessionId: updatedCart.stripeSessionId,
        status: updatedCart.status,
        recoveryEmailCount: updatedCart.recoveryEmailCount,
        lastRecoveryOffer: updatedCart.lastRecoveryOffer,
        lastRecoverySentAt: updatedCart.lastRecoverySentAt,
      },
      params.adminAuthToken
    );
  }

  return {
    ok: true,
    cart: updatedCart,
    emailLog,
  };
}

export async function trackCheckoutExpired(params: {
  stripeSessionId: string;
  customerEmail?: string;
  customerName?: string;
  itemId?: string;
  itemName?: string;
  productType?: CheckoutCartRecord['productType'];
  address?: string;
  amountCents?: number;
  appBaseUrl: string;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Promise<{ cart: CheckoutCartRecord; autoRecoverySent: boolean }> {
  const id = normalizeCartId(params.stripeSessionId);
  const existing = runtimeCarts.get(id);
  if (existing && (existing.status === 'completed' || existing.status === 'recovered')) {
    return { cart: existing, autoRecoverySent: false };
  }

  const nowIso = new Date().toISOString();
  let abandonedCart: CheckoutCartRecord = existing
    ? {
        ...existing,
        customerEmail:
          params.customerEmail?.trim().toLowerCase() || existing.customerEmail,
        customerName: params.customerName?.trim() || existing.customerName,
        status: 'abandoned',
        updatedAt: nowIso,
      }
    : {
        id,
        stripeSessionId: id,
        customerEmail: (params.customerEmail || '').trim().toLowerCase(),
        customerName: (params.customerName || '').trim(),
        customerUid: '',
        productType: params.productType ?? 'pricing_tier',
        itemId: params.itemId || 'full_cleanbi',
        itemName: params.itemName || 'WashBizHub Order',
        amountCents: Math.max(0, Math.round(params.amountCents ?? 0)),
        address: (params.address || '').trim(),
        checkoutUrl: '',
        status: 'abandoned',
        recoveryEmailCount: 0,
        lastRecoveryOffer: '',
        lastRecoverySentAt: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  runtimeCarts.set(id, abandonedCart);

  if (params.persistFirestore !== false) {
    if (!existing) {
      await createCheckoutCartInFirestore({ ...abandonedCart, status: 'open' });
    }
    await updateCheckoutCartRecoveryInFirestore({
      stripeSessionId: id,
      status: 'abandoned',
      recoveryEmailCount: abandonedCart.recoveryEmailCount,
      lastRecoveryOffer: abandonedCart.lastRecoveryOffer,
      lastRecoverySentAt: abandonedCart.lastRecoverySentAt,
    });
  }

  const routing = getActiveLeadRoutingSettings();
  let autoRecoverySent = false;
  if (routing.autoRecoverAbandonedCarts && abandonedCart.recoveryEmailCount === 0) {
    const recoveryRes = await sendAbandonedCartRecoveryOffer({
      cart: abandonedCart,
      presetId: 'bonus_credits',
      appBaseUrl: params.appBaseUrl,
      sendEmailFn: params.sendEmailFn,
      persistFirestore: params.persistFirestore,
    });
    if (recoveryRes.ok) {
      abandonedCart = recoveryRes.cart;
      autoRecoverySent = true;
    }
  }

  const priceDisplay = formatCentsUsd(abandonedCart.amountCents);
  await emitPlatformActivityAlert({
    eventType: 'abandoned_cart',
    title: `Abandoned Cart — ${abandonedCart.itemName} (${priceDisplay})`,
    summary: `${abandonedCart.customerEmail || 'A buyer'} left checkout without completing ${
      abandonedCart.itemName
    }${autoRecoverySent ? ' — automatic win-back offer sent.' : '.'}`,
    actorEmail: abandonedCart.customerEmail,
    address: abandonedCart.address,
    amountCents: abandonedCart.amountCents,
    metadataRows: [
      {
        label: 'Win-Back Outreach',
        value: autoRecoverySent ? 'Sent automatically (2 Bonus Credits)' : 'Ready for 1-click outreach',
      },
    ],
    appBaseUrl: params.appBaseUrl,
    sendEmailFn: params.sendEmailFn,
    persistFirestore: params.persistFirestore,
  });

  return { cart: abandonedCart, autoRecoverySent };
}

export async function resolveCartForAdminAction(
  cartId: string,
  adminAuthToken?: string
): Promise<CheckoutCartRecord | null> {
  const local = getRuntimeCart(cartId);
  if (local) return local;
  if (adminAuthToken) {
    const remote = await fetchCheckoutCartFromFirestore(cartId, adminAuthToken);
    if (remote) {
      runtimeCarts.set(remote.id, remote);
      return remote;
    }
  }
  return null;
}

export async function sweepAbandonedCarts(params: {
  minAgeMinutes?: number;
  presetId?: RecoveryOfferPresetId;
  promoCode?: string;
  sendRecoveryEmails?: boolean;
  nowMs?: number;
  appBaseUrl: string;
  adminAuthToken?: string;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Promise<{
  scanned: number;
  newlyAbandoned: number;
  recoveryEmailsSent: number;
  skippedUnsubscribed: number;
  failedEmails: number;
}> {
  const nowMs = params.nowMs ?? Date.now();
  const minAgeMs = Math.max(0, (params.minAgeMinutes ?? 30) * 60 * 1000);
  const presetId = params.presetId ?? 'bonus_credits';
  const sendEmails = params.sendRecoveryEmails !== false;

  if (params.adminAuthToken && params.persistFirestore !== false) {
    const remoteCarts = await listCheckoutCartsFromFirestore(params.adminAuthToken);
    for (const rc of remoteCarts) {
      if (!runtimeCarts.has(rc.id)) {
        runtimeCarts.set(rc.id, rc);
      }
    }
  }

  const allCarts = listRuntimeCarts();
  let newlyAbandoned = 0;
  let recoveryEmailsSent = 0;
  let skippedUnsubscribed = 0;
  let failedEmails = 0;

  for (const cart of allCarts) {
    if (cart.status === 'completed' || cart.status === 'recovered') {
      continue;
    }

    const createdMs = Date.parse(cart.createdAt);
    const ageMs = Number.isFinite(createdMs) ? nowMs - createdMs : minAgeMs + 1;
    if (cart.status === 'open' && ageMs < minAgeMs) {
      continue;
    }

    let workingCart = cart;
    if (workingCart.status === 'open') {
      newlyAbandoned += 1;
      workingCart = {
        ...workingCart,
        status: 'abandoned',
        updatedAt: new Date(nowMs).toISOString(),
      };
      runtimeCarts.set(workingCart.id, workingCart);
      if (params.persistFirestore !== false) {
        await updateCheckoutCartRecoveryInFirestore(
          {
            stripeSessionId: workingCart.stripeSessionId,
            status: 'abandoned',
            recoveryEmailCount: workingCart.recoveryEmailCount,
            lastRecoveryOffer: workingCart.lastRecoveryOffer,
            lastRecoverySentAt: workingCart.lastRecoverySentAt,
          },
          params.adminAuthToken
        );
      }
    }

    if (sendEmails && workingCart.recoveryEmailCount === 0 && workingCart.customerEmail) {
      const outcome = await sendAbandonedCartRecoveryOffer({
        cart: workingCart,
        presetId,
        promoCode: params.promoCode,
        appBaseUrl: params.appBaseUrl,
        adminAuthToken: params.adminAuthToken,
        sendEmailFn: params.sendEmailFn,
        persistFirestore: params.persistFirestore,
      });
      if (outcome.ok) {
        recoveryEmailsSent += 1;
      } else if (outcome.skippedReason === 'unsubscribed') {
        skippedUnsubscribed += 1;
      } else if (outcome.skippedReason && outcome.skippedReason !== 'missing_customer_email') {
        failedEmails += 1;
      }
    }
  }

  return {
    scanned: allCarts.length,
    newlyAbandoned,
    recoveryEmailsSent,
    skippedUnsubscribed,
    failedEmails,
  };
}
