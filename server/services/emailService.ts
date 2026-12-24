import crypto from 'node:crypto';
import { z } from 'zod';

export type EmailTemplateKey =
  | 'buyer_intake_autoresponder'
  | 'buyer_intake_admin_alert'
  | 'seller_intake_autoresponder'
  | 'seller_intake_admin_alert'
  | 'free_grade_day0'
  | 'free_grade_day2'
  | 'free_grade_day4'
  | 'free_grade_day5'
  | 'free_grade_day7'
  | 'purchase_receipt'
  | 'payment_failed_dunning'
  | 'funding_inquiry_admin_alert'
  | 'broker_deal_review_alert'
  | 'abandoned_cart_recovery'
  | 'cleanbi_activity_admin_alert'
  | 'grand_stage_exits_broker_inquiry'
  | 'grand_stage_exits_seller_receipt'
  | 'team_otp_login'
  | 'bov_client_report'
  | 'custom_broker_outreach'
  | 'revenue_threshold_alert'
  | 'lease_expiration_90d_alert'
  | 'lease_expiration_30d_alert';

export interface EmailLogRecord {
  id: string;
  inquiryId?: string;
  templateKey: EmailTemplateKey;
  to: string;
  cc?: string[];
  subject: string;
  status: 'sent' | 'failed' | 'queued';
  provider: 'resend' | 'stripe_webhook';
  providerMessageId: string;
  httpStatus?: number;
  errorMessage: string;
  metadataSummary: string;
  createdAtIso: string;
}

export type EmailDispatchRecord = EmailLogRecord;

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export const DEFAULT_RESEND_FROM_EMAIL = 'WashBizHub <nick@washbizhub.com>';
export const RESEND_SANDBOX_FROM_EMAIL = 'WashBizHub <onboarding@resend.dev>';
export const DEFAULT_ADMIN_ALERT_TO = 'n.kremers@grandstageexits.com';
export const DEFAULT_ADMIN_ALERT_CC = 'nick@washbizhub.com,rzrbackreb444@gmail.com';
export const PRIVACY_POLICY_URL = 'https://washbizhub.com/privacy';

const UNVERIFIABLE_PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
]);

const STRICT_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

function stripWrappingQuotesAndNoise(input: string): string {
  let cleaned = input
    .replace(/[\u200B-\u200D\uFEFF\r\n\t]+/g, ' ')
    .trim();
  while (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
      (cleaned.startsWith('`') && cleaned.endsWith('`')))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned.replace(/^mailto:/i, '').trim();
}

function extractBareEmailAddress(input: string): string {
  const cleaned = stripWrappingQuotesAndNoise(input);
  const angleMatch = cleaned.match(/<([^<>]+)>/);
  const candidatePool = angleMatch?.[1] ? angleMatch[1] : cleaned;
  const emailMatch = candidatePool.match(
    /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/
  );
  const candidate = (emailMatch?.[1] ?? '').trim().toLowerCase();
  if (!STRICT_EMAIL_REGEX.test(candidate)) return '';
  const domain = candidate.split('@')[1] || '';
  if (!/\.[a-zA-Z]{2,}$/.test(domain)) return '';
  return candidate;
}

function sanitizeResendDisplayName(rawName: string): string {
  return rawName
    .replace(/[\u200B-\u200D\uFEFF\r\n\t]+/g, ' ')
    .replace(/[^a-zA-Z0-9 &+\-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/**
 * Normalizes and validates the Resend `from` header so it strictly matches
 * `email@example.com` or `Name <email@example.com>` (preventing HTTP 422 rejections
 * from quoted env vars, punctuation in display names, missing brackets, or stray whitespace).
 * Also rejects unverifiable public webmail domains (like gmail.com) and falls back to
 * DEFAULT_RESEND_FROM_EMAIL while preserving the original address for `reply_to`.
 */
export function resolveVerifiedFromEmail(rawFromEmail?: string): {
  fromEmail: string;
  fallbackReplyTo?: string;
  warning?: string;
} {
  const rawTrimmed = (rawFromEmail || '').trim();
  if (!rawTrimmed) {
    return { fromEmail: DEFAULT_RESEND_FROM_EMAIL };
  }

  const cleaned = stripWrappingQuotesAndNoise(rawTrimmed);
  const bare = extractBareEmailAddress(cleaned);
  const domain = bare.split('@')[1] || '';
  if (!bare || !domain) {
    return {
      fromEmail: DEFAULT_RESEND_FROM_EMAIL,
      warning: `Invalid RESEND_FROM_EMAIL format — falling back to ${DEFAULT_RESEND_FROM_EMAIL}.`,
    };
  }

  if (UNVERIFIABLE_PUBLIC_EMAIL_DOMAINS.has(domain)) {
    return {
      fromEmail: DEFAULT_RESEND_FROM_EMAIL,
      fallbackReplyTo: bare,
      warning: `RESEND_FROM_EMAIL uses public domain "${domain}" which Resend cannot verify; using ${DEFAULT_RESEND_FROM_EMAIL} with Reply-To ${bare}.`,
    };
  }

  const angleIndex = cleaned.indexOf('<');
  const bareIndex = cleaned.toLowerCase().indexOf(bare);
  const rawDisplayPart =
    angleIndex > 0
      ? cleaned.slice(0, angleIndex)
      : angleIndex === -1 && bareIndex > 0
        ? cleaned.slice(0, bareIndex)
        : '';
  const cleanName = sanitizeResendDisplayName(rawDisplayPart);
  const normalizedFrom = cleanName ? `${cleanName} <${bare}>` : bare;

  if (normalizedFrom !== rawTrimmed) {
    return {
      fromEmail: normalizedFrom,
      warning: `Normalized RESEND_FROM_EMAIL to "${normalizedFrom}" for strict Resend RFC compliance.`,
    };
  }

  return { fromEmail: normalizedFrom };
}

// ── Strict Zod Schemas ────────────────────────────────────────────────────────

export const buyerIntakeEmailSchema = z.object({
  buyerId: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Valid email address is required').max(160),
  phone: z.string().trim().max(40).optional().default(''),
  targetLocation: z.string().trim().min(1, 'Target location is required').max(160),
  targetStates: z.array(z.string().trim().max(40)).max(55).optional().default([]),
  budgetLabel: z.string().trim().min(1).max(80).optional().default('Not specified'),
  liquidCashLabel: z.string().trim().max(80).optional().default('Not specified'),
  timeline: z.string().trim().max(60).optional().default('1_3_months'),
  hotBuyer: z.boolean().optional().default(false),
  serviceInterests: z.array(z.string().trim().max(80)).max(20).optional().default([]),
  notes: z.string().trim().max(2500).optional().default(''),
  webhookUrl: z.string().trim().max(500).optional(),
});

export const sellerIntakeEmailSchema = z.object({
  dealId: z.string().trim().min(1).max(120).optional(),
  sellerName: z.string().trim().min(1, 'Seller name is required').max(120),
  sellerEmail: z.string().trim().email('Valid seller email is required').max(160),
  sellerPhone: z.string().trim().max(40).optional().default(''),
  storeAddress: z.string().trim().min(1, 'Store address is required').max(220),
  city: z.string().trim().max(80).optional().default('Confidential'),
  state: z.string().trim().max(40).optional().default('US'),
  askingPrice: z.coerce.number().min(0).max(50_000_000).optional().default(0),
  needValuation: z.boolean().optional().default(false),
  monthlyGross: z.coerce.number().min(0).max(5_000_000).optional().default(0),
  monthlyRent: z.coerce.number().min(0).max(1_000_000).optional().default(0),
  leaseYearsRemaining: z.coerce.number().min(0).max(99).optional().default(0),
  realEstateIncluded: z.boolean().optional().default(false),
  washerCount: z.coerce.number().int().min(0).max(1000).optional().default(0),
  dryerCount: z.coerce.number().int().min(0).max(1000).optional().default(0),
  avgEquipmentAgeYears: z.coerce.number().min(0).max(60).optional().default(0),
  sellingTimeline: z.string().trim().max(60).optional().default('3_6_months'),
  motivatedSeller: z.boolean().optional().default(false),
  sellerInterests: z.array(z.string().trim().max(80)).max(20).optional().default([]),
  notes: z.string().trim().max(2500).optional().default(''),
  webhookUrl: z.string().trim().max(500).optional(),
});

export const freeGradeDripRequestSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(160),
  address: z.string().trim().min(2).max(220),
  grade: z.string().trim().min(1).max(8).default('B+'),
  score: z.coerce.number().min(0).max(100).default(78),
  renterDensityPercent: z.coerce.number().min(0).max(100).optional().default(58),
  // null = competitors not scanned for this address (never defaulted to a made-up count)
  competitorsWithin1_5Miles: z.preprocess(
    (v) => (v === null || v === undefined || v === '' ? null : Number(v)),
    z.number().min(0).max(500).nullable()
  ),
});

export const purchaseReceiptRequestSchema = z.object({
  buyerEmail: z.string().trim().email('Valid buyer email is required').max(160),
  buyerName: z.string().trim().min(1).max(120).optional().default('WashBizHub Buyer'),
  tierId: z.string().trim().min(1).max(64),
  tierName: z.string().trim().min(1).max(120),
  priceDisplay: z.string().trim().min(1).max(40),
  amountPaidCents: z.coerce.number().int().min(0).optional(),
  address: z.string().trim().max(220).optional().default(''),
  orderId: z.string().trim().min(1).max(120),
  isSubscription: z.boolean().optional().default(false),
  toolAccessUrl: z.string().trim().max(600).optional(),
  billingPortalUrl: z.string().trim().max(600).optional(),
});

export const paymentFailedDunningSchema = z.object({
  customerEmail: z.string().trim().email('Valid customer email is required').max(160),
  customerName: z.string().trim().max(120).optional().default('WashBizHub Member'),
  planName: z.string().trim().min(1).max(120).default('WashBizHub Pro'),
  amountDueDisplay: z.string().trim().min(1).max(40).default('$149.00'),
  invoiceId: z.string().trim().min(1).max(120),
  failureReason: z.string().trim().max(300).optional().default('Your card issuer declined the renewal charge.'),
  billingPortalUrl: z.string().trim().max(600).optional(),
});

export const processDripRequestSchema = z.object({
  dryRun: z.boolean().optional().default(false),
  nowIso: z.string().datetime().optional(),
});

export type BuyerIntakeEmailInput = z.infer<typeof buyerIntakeEmailSchema>;
export type SellerIntakeEmailInput = z.infer<typeof sellerIntakeEmailSchema>;
export type FreeGradeDripEmailInput = z.infer<typeof freeGradeDripRequestSchema>;
export type PurchaseReceiptEmailInput = z.infer<typeof purchaseReceiptRequestSchema>;
export type PaymentFailedDunningInput = z.infer<typeof paymentFailedDunningSchema>;

// ── Env & Security Helpers ────────────────────────────────────────────────────

export function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const resolvedFrom = resolveVerifiedFromEmail(process.env.RESEND_FROM_EMAIL);
  const adminAlertTo = (
    process.env.BUYER_INTAKE_PRIMARY_EMAIL ||
    process.env.ALERT_EMAIL_TO ||
    DEFAULT_ADMIN_ALERT_TO
  ).trim();
  const adminAlertCc = (
    process.env.BUYER_INTAKE_CC_EMAILS ??
    process.env.ALERT_EMAIL_CC ??
    DEFAULT_ADMIN_ALERT_CC
  ).trim();
  return {
    apiKey,
    configured: Boolean(apiKey),
    fromEmail: resolvedFrom.fromEmail,
    fromEmailWarning: resolvedFrom.warning || '',
    fallbackReplyTo: resolvedFrom.fallbackReplyTo,
    adminAlertTo,
    adminAlertCc,
  };
}

export function getAdminAlertRecipients(): { to: string; cc: string[] } {
  const { adminAlertTo, adminAlertCc } = getResendConfig();
  const primary = adminAlertTo && adminAlertTo.includes('@') ? adminAlertTo : DEFAULT_ADMIN_ALERT_TO;
  const normalizedTo = primary.toLowerCase();
  const ccList = Array.from(
    new Set(
      adminAlertCc
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.includes('@') && entry.toLowerCase() !== normalizedTo)
    )
  );
  return {
    to: primary,
    cc: ccList,
  };
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHref(url: string, fallback = 'https://washbizhub.com'): string {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return fallback;
}

function normalizeBaseUrl(raw?: string): string {
  const cleaned = (raw || process.env.APP_URL || 'https://washbizhub.com').trim().replace(/\/+$/, '');
  return sanitizeHref(cleaned, 'https://washbizhub.com');
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.max(0, Number.isFinite(value) ? value : 0));
}

export function formatCentsUsd(cents: number): string {
  const dollars = Math.max(0, Number.isFinite(cents) ? cents : 0) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: dollars % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}

const TIMELINE_LABELS: Record<string, string> = {
  ready_now: 'Ready Now (0–30 Days)',
  '1_3_months': '1–3 Months',
  '3_6_months': '3–6 Months',
  '6_12_months': '6–12 Months',
  '6_18_months': '6–18 Months (Prep to Exit)',
  just_researching: 'Just Researching',
  just_curious: 'Just Curious / Valuation Only',
};

function labelTimeline(code: string): string {
  return TIMELINE_LABELS[code] ?? code;
}

// ── HMAC Unsubscribe Tokens (Standalone + Legacy Compatibility) ───────────────

const FALLBACK_UNSUBSCRIBE_KEY = crypto.randomBytes(32).toString('hex');

function getUnsubscribeSecret(secretOverride?: string): string {
  return (
    secretOverride ||
    process.env.UNSUBSCRIBE_SECRET ||
    process.env.RESEND_API_KEY ||
    FALLBACK_UNSUBSCRIBE_KEY
  );
}

/**
 * Legacy helper: creates a 32-char HMAC hex digest for a given email.
 */
export function createUnsubscribeToken(email: string, secretOverride?: string): string {
  const secret = getUnsubscribeSecret(secretOverride);
  return crypto
    .createHmac('sha256', secret)
    .update(email.trim().toLowerCase())
    .digest('hex')
    .slice(0, 32);
}

/**
 * Legacy helper: verifies `?email=...&token=...` using timing-safe comparison.
 */
export function verifyUnsubscribeToken(
  email: string,
  token: string,
  secretOverride?: string
): boolean {
  if (!email || !token) return false;
  const expected = createUnsubscribeToken(email, secretOverride);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(token.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface SignedUnsubscribePayload {
  email: string;
  sequenceId?: string;
}

/**
 * Standalone signed token for 1-click `GET /api/emails/unsubscribe?token=...`.
 * Format: `<base64url(jsonPayload)>.<hmacSha256Hex32>`
 */
export function createSignedUnsubscribeToken(
  payload: SignedUnsubscribePayload,
  secretOverride?: string
): string {
  const normalizedEmail = payload.email.trim().toLowerCase();
  const compact: { e: string; s?: string } = { e: normalizedEmail };
  if (payload.sequenceId && payload.sequenceId.trim()) {
    compact.s = payload.sequenceId.trim().slice(0, 120);
  }
  const encodedPayload = Buffer.from(JSON.stringify(compact), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getUnsubscribeSecret(secretOverride))
    .update(encodedPayload)
    .digest('hex')
    .slice(0, 32);
  return `${encodedPayload}.${sig}`;
}

/**
 * Verifies a standalone signed token with `crypto.timingSafeEqual` and extracts the email + optional sequenceId.
 */
export function verifySignedUnsubscribeToken(
  token: string,
  secretOverride?: string
): { valid: true; email: string; sequenceId?: string } | { valid: false; error: string } {
  const trimmed = (token || '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    return { valid: false, error: 'Malformed unsubscribe token.' };
  }
  const encodedPayload = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);
  if (!/^[a-f0-9]{32}$/i.test(providedSig)) {
    return { valid: false, error: 'Invalid unsubscribe signature format.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', getUnsubscribeSecret(secretOverride))
    .update(encodedPayload)
    .digest('hex')
    .slice(0, 32);

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const providedBuf = Buffer.from(providedSig.toLowerCase(), 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return { valid: false, error: 'Invalid or tampered unsubscribe token.' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      e?: unknown;
      s?: unknown;
    };
    const email = typeof parsed.e === 'string' ? parsed.e.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
      return { valid: false, error: 'Unsubscribe token payload missing valid email.' };
    }
    const sequenceId = typeof parsed.s === 'string' && parsed.s.trim() ? parsed.s.trim() : undefined;
    return { valid: true, email, sequenceId };
  } catch {
    return { valid: false, error: 'Unable to decode unsubscribe token payload.' };
  }
}

export function buildUnsubscribeUrl(
  appBaseUrl: string,
  email: string,
  sequenceId?: string,
  secretOverride?: string
): string {
  const base = normalizeBaseUrl(appBaseUrl);
  const token = createSignedUnsubscribeToken({ email, sequenceId }, secretOverride);
  return `${base}/api/emails/unsubscribe?token=${encodeURIComponent(token)}`;
}

// ── Dark/Industrial Responsive HTML Layout ────────────────────────────────────

function wrapDarkIndustrialHtml(params: {
  eyebrow: string;
  headline: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaHref?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
  unsubscribeUrl?: string;
  footerNote?: string;
}): string {
  const primaryCta =
    params.ctaLabel && params.ctaHref
      ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 8px 0;">
          <tr>
            <td style="border-radius:6px;background:#C8A661;">
              <a href="${escapeHtml(sanitizeHref(params.ctaHref))}" style="display:inline-block;padding:13px 22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;color:#0A1628;text-decoration:none;border-radius:6px;">
                ${escapeHtml(params.ctaLabel)} &rarr;
              </a>
            </td>
          </tr>
        </table>`
      : '';

  const secondaryCta =
    params.secondaryCtaLabel && params.secondaryCtaHref
      ? `<p style="margin:8px 0 0 0;font-size:13px;line-height:1.5;color:#94A3B8;">
          <a href="${escapeHtml(sanitizeHref(params.secondaryCtaHref))}" style="color:#C8A661;font-weight:600;text-decoration:underline;">
            ${escapeHtml(params.secondaryCtaLabel)}
          </a>
        </p>`
      : '';

  const unsubFooter = params.unsubscribeUrl
    ? `<p style="margin:8px 0 0 0;font-size:11px;line-height:1.5;color:#94A3B8;">
        Don&rsquo;t want these underwriting notes?
        <a href="${escapeHtml(sanitizeHref(params.unsubscribeUrl))}" style="color:#C8A661;text-decoration:underline;">One-click unsubscribe</a>.
      </p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <title>${escapeHtml(params.headline)}</title>
</head>
<body style="margin:0;padding:0;background-color:#070D17;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E2E8F0;-webkit-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#070D17;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#0F172A;border:1px solid #1E293B;border-radius:10px;overflow:hidden;">
          <!-- Copper Accent Bar -->
          <tr>
            <td style="height:4px;background-color:#C8A661;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <!-- Header -->
          <tr>
            <td style="background-color:#0A1628;padding:20px 26px;border-bottom:1px solid #1E293B;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#C8A661;">
                ${escapeHtml(params.eyebrow)}
              </div>
              <div style="font-size:21px;font-weight:800;color:#F8FAFC;margin-top:6px;line-height:1.25;">
                ${escapeHtml(params.headline)}
              </div>
            </td>
          </tr>
          <!-- Main Body -->
          <tr>
            <td style="padding:26px;font-size:14px;line-height:1.65;color:#E2E8F0;">
              ${params.bodyHtml}
              ${primaryCta}
              ${secondaryCta}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background-color:#0A1628;padding:18px 26px;border-top:1px solid #1E293B;">
              <p style="margin:0;font-size:11px;line-height:1.6;color:#94A3B8;">
                <strong style="color:#F8FAFC;">WashBizHub</strong> &middot; Laundromat Intelligence &amp; Underwriting &middot; Nicholas Kremers<br />
                ${escapeHtml(params.footerNote || 'Informational underwriting estimates only. Not legal, tax, or lending advice.')}
              </p>
              <p style="margin:8px 0 0 0;font-size:11px;line-height:1.5;color:#94A3B8;">
                <a href="${PRIVACY_POLICY_URL}" style="color:#C8A661;text-decoration:underline;">Privacy Policy</a>
                &nbsp;&middot;&nbsp;
                <a href="https://washbizhub.com/tos" style="color:#94A3B8;text-decoration:underline;">Terms</a>
                &nbsp;&middot;&nbsp;
                <a href="https://washbizhub.com/contact" style="color:#94A3B8;text-decoration:underline;">Contact</a>
              </p>
              ${unsubFooter}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderKeyValueRows(rows: Array<{ label: string; value: string; mono?: boolean }>): string {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;margin:16px 0;background-color:#0A1628;border:1px solid #1E293B;border-radius:8px;">
    ${rows
      .map(
        (row, idx) => `<tr>
          <td style="padding:10px 14px;font-size:12px;color:#94A3B8;border-bottom:${idx === rows.length - 1 ? '0' : '1px solid #1E293B'};width:38%;vertical-align:top;">
            ${escapeHtml(row.label)}
          </td>
          <td style="padding:10px 14px;font-size:13px;font-weight:600;color:#F8FAFC;border-bottom:${idx === rows.length - 1 ? '0' : '1px solid #1E293B'};${row.mono ? "font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;" : ''}">
            ${escapeHtml(row.value)}
          </td>
        </tr>`
      )
      .join('')}
  </table>`;
}

// ── 1. Brokerage Lead Templates (/buyers & /sellers) ──────────────────────────

export function renderBuyerIntakeAdminAlert(
  payload: BuyerIntakeEmailInput,
  appBaseUrl: string
): RenderedEmail {
  const base = normalizeBaseUrl(appBaseUrl);
  const brokerUrl = `${base}/broker`;
  const subject = `[NEW BUYER LEAD] ${payload.name} — ${payload.budgetLabel} / ${payload.targetLocation}`;
  const statesDisplay = payload.targetStates.length ? payload.targetStates.join(', ') : 'Nationwide / Unspecified';
  const interestsDisplay = payload.serviceInterests.length ? payload.serviceInterests.join(', ') : 'None selected';
  const timelineDisplay = labelTimeline(payload.timeline);

  const bodyHtml = `
    <p style="margin:0 0 12px 0;color:#CBD5E1;">
      A new confidential buyer mandate was submitted via <strong style="color:#F8FAFC;">/buyers</strong>${
        payload.hotBuyer ? ' and flagged as <strong style="color:#C8A661;">PRIORITY HOT BUYER</strong>' : ''
      }.
    </p>
    ${renderKeyValueRows([
      { label: 'Lead ID', value: payload.buyerId || 'pub-buyer', mono: true },
      { label: 'Buyer Name', value: payload.name },
      { label: 'Email', value: payload.email },
      { label: 'Phone', value: payload.phone || 'Not provided' },
      { label: 'Target Location', value: payload.targetLocation },
      { label: 'Matched States', value: statesDisplay, mono: true },
      { label: 'Target Budget', value: payload.budgetLabel, mono: true },
      { label: 'Liquid Capital', value: payload.liquidCashLabel, mono: true },
      { label: 'Buying Timeline', value: timelineDisplay },
      { label: 'Priority Flag', value: payload.hotBuyer ? 'HOT BUYER (Verified High-Intent)' : 'Standard Roster' },
      { label: 'Help Requested', value: interestsDisplay },
      { label: 'Notes', value: payload.notes || 'None provided' },
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;color:#94A3B8;">
      Open the Broker Desk to cross-match against confidential seller inventory and log outreach.
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: payload.hotBuyer ? 'WASHBIZHUB BROKER DESK · PRIORITY HOT BUYER' : 'WASHBIZHUB BROKER DESK · NEW BUYER LEAD',
    headline: `${payload.name} — ${payload.budgetLabel}`,
    bodyHtml,
    ctaLabel: 'Open Broker Desk (/broker)',
    ctaHref: brokerUrl,
    footerNote: 'Internal brokerage alert dispatched via WashBizHub Resend Engine.',
  });

  const text = [
    subject,
    '',
    `Lead ID: ${payload.buyerId || 'pub-buyer'}`,
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Phone: ${payload.phone || 'Not provided'}`,
    `Target Location: ${payload.targetLocation}`,
    `Matched States: ${statesDisplay}`,
    `Target Budget: ${payload.budgetLabel}`,
    `Liquid Capital: ${payload.liquidCashLabel}`,
    `Timeline: ${timelineDisplay}`,
    `Priority: ${payload.hotBuyer ? 'HOT BUYER' : 'Standard'}`,
    `Help Requested: ${interestsDisplay}`,
    `Notes: ${payload.notes || 'None provided'}`,
    '',
    `Review in Broker Desk: ${brokerUrl}`,
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

export function renderBuyerIntakeAutoResponder(
  payload: BuyerIntakeEmailInput,
  appBaseUrl: string
): RenderedEmail {
  const base = normalizeBaseUrl(appBaseUrl);
  const firstName = payload.name.split(/\s+/)[0] || payload.name;
  const cleanbiUrl = `${base}/`;
  const simulatorUrl = `${base}/#simulator`;
  const subject = `Received: Your WashBizHub Buyer Criteria (${payload.targetLocation})`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi ${escapeHtml(firstName)},</p>
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      We received your laundromat buyer mandate and logged it privately inside WashBizHub. I personally review every buyer intake and will follow up within <strong style="color:#F8FAFC;">1 business day</strong> with next steps and any off-market matches in your target area.
    </p>
    ${renderKeyValueRows([
      { label: 'Target Market', value: payload.targetLocation },
      { label: 'Target Budget', value: payload.budgetLabel, mono: true },
      { label: 'Liquid Cash', value: payload.liquidCashLabel, mono: true },
      { label: 'Timeline', value: labelTimeline(payload.timeline) },
    ])}
    <p style="margin:14px 0 0 0;color:#CBD5E1;">
      While you wait, you can paste any address you&rsquo;re considering into <strong style="color:#F8FAFC;">CLEANBI&trade;</strong> for a free 30-second location grade, or stress-test SBA debt coverage in the <strong style="color:#F8FAFC;">Deal Simulator</strong>.
    </p>
    <p style="margin:18px 0 0 0;color:#F8FAFC;">
      &mdash; Nick Kremers<br />
      <span style="font-size:12px;color:#94A3B8;">WashBizHub &middot; Third-Generation Laundromat Advisory</span>
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'WASHBIZHUB BUYER MANDATE CONFIRMED',
    headline: 'Your buyer criteria are logged',
    bodyHtml,
    ctaLabel: 'Run a Free CLEANBI Grade',
    ctaHref: cleanbiUrl,
    secondaryCtaLabel: 'Open the Deal Simulator →',
    secondaryCtaHref: simulatorUrl,
    footerNote: 'You received this transactional confirmation because you submitted your buyer criteria at washbizhub.com/buyers.',
  });

  const text = [
    `Hi ${firstName},`,
    '',
    'We received your laundromat buyer mandate and logged it privately inside WashBizHub.',
    'Next steps: I personally review every buyer intake and will follow up within 1 business day.',
    '',
    `Target Market: ${payload.targetLocation}`,
    `Target Budget: ${payload.budgetLabel}`,
    `Liquid Cash: ${payload.liquidCashLabel}`,
    `Timeline: ${labelTimeline(payload.timeline)}`,
    '',
    'While you wait:',
    `- Run a free CLEANBI grade: ${cleanbiUrl}`,
    `- Stress-test a deal in the Deal Simulator: ${simulatorUrl}`,
    '',
    '— Nick Kremers, WashBizHub',
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

export function renderSellerIntakeAdminAlert(
  payload: SellerIntakeEmailInput,
  appBaseUrl: string
): RenderedEmail {
  const base = normalizeBaseUrl(appBaseUrl);
  const brokerUrl = `${base}/broker`;
  const askingDisplay = payload.needValuation
    ? 'Need Valuation (BOV)'
    : fmtUsd(payload.askingPrice);
  const locationShort = `${payload.city}, ${payload.state}`;
  const subject = `[NEW SELLER LEAD] ${payload.sellerName} — ${locationShort} / ${askingDisplay}`;
  const interestsDisplay = payload.sellerInterests.length
    ? payload.sellerInterests.join(', ')
    : 'Confidential Listing';
  const timelineDisplay = labelTimeline(payload.sellingTimeline);

  const bodyHtml = `
    <p style="margin:0 0 12px 0;color:#CBD5E1;">
      A new confidential seller intake was submitted via <strong style="color:#F8FAFC;">/sellers</strong>${
        payload.motivatedSeller ? ' (<strong style="color:#C8A661;">MOTIVATED SELLER</strong>)' : ''
      }.
    </p>
    ${renderKeyValueRows([
      { label: 'Deal ID', value: payload.dealId || 'pub-seller', mono: true },
      { label: 'Seller Name', value: payload.sellerName },
      { label: 'Email', value: payload.sellerEmail },
      { label: 'Phone', value: payload.sellerPhone || 'Not provided' },
      { label: 'Store Address', value: payload.storeAddress },
      { label: 'City / State', value: locationShort },
      { label: 'Asking Price', value: askingDisplay, mono: true },
      { label: 'Monthly Gross Revenue', value: `${fmtUsd(payload.monthlyGross)}/mo`, mono: true },
      { label: 'Monthly Base + NNN Rent', value: `${fmtUsd(payload.monthlyRent)}/mo`, mono: true },
      { label: 'Remaining Lease', value: `${payload.leaseYearsRemaining} yrs`, mono: true },
      { label: 'Real Estate Included', value: payload.realEstateIncluded ? 'Yes' : 'No' },
      { label: 'Equipment Mix', value: `${payload.washerCount} washers / ${payload.dryerCount} dryers (${payload.avgEquipmentAgeYears} yrs avg age)`, mono: true },
      { label: 'Selling Timeline', value: timelineDisplay },
      { label: 'Support Requested', value: interestsDisplay },
      { label: 'Notes', value: payload.notes || 'None provided' },
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;color:#94A3B8;">
      Open the Broker Desk to review valuation comps and cross-match against verified buyers.
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: payload.motivatedSeller ? 'WASHBIZHUB BROKER DESK · MOTIVATED SELLER' : 'WASHBIZHUB BROKER DESK · NEW SELLER LEAD',
    headline: `${payload.sellerName} — ${locationShort}`,
    bodyHtml,
    ctaLabel: 'Open Broker Desk (/broker)',
    ctaHref: brokerUrl,
    footerNote: 'Confidential internal brokerage alert dispatched via WashBizHub Resend Engine.',
  });

  const text = [
    subject,
    '',
    `Deal ID: ${payload.dealId || 'pub-seller'}`,
    `Seller: ${payload.sellerName}`,
    `Email: ${payload.sellerEmail}`,
    `Phone: ${payload.sellerPhone || 'Not provided'}`,
    `Store Address: ${payload.storeAddress}`,
    `City / State: ${locationShort}`,
    `Asking Price: ${askingDisplay}`,
    `Monthly Gross: ${fmtUsd(payload.monthlyGross)}/mo`,
    `Monthly Rent: ${fmtUsd(payload.monthlyRent)}/mo`,
    `Lease Remaining: ${payload.leaseYearsRemaining} yrs`,
    `Real Estate Included: ${payload.realEstateIncluded ? 'Yes' : 'No'}`,
    `Equipment: ${payload.washerCount} washers / ${payload.dryerCount} dryers (${payload.avgEquipmentAgeYears} yrs avg)`,
    `Timeline: ${timelineDisplay}`,
    `Support Requested: ${interestsDisplay}`,
    `Notes: ${payload.notes || 'None provided'}`,
    '',
    `Review in Broker Desk: ${brokerUrl}`,
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

export function renderSellerIntakeAutoResponder(
  payload: SellerIntakeEmailInput,
  appBaseUrl: string
): RenderedEmail {
  const base = normalizeBaseUrl(appBaseUrl);
  const firstName = payload.sellerName.split(/\s+/)[0] || payload.sellerName;
  const askingDisplay = payload.needValuation ? 'Broker Opinion of Value (BOV)' : fmtUsd(payload.askingPrice);
  const cleanbiUrl = `${base}/`;
  const simulatorUrl = `${base}/#simulator`;
  const subject = `Confidential Receipt: Your WashBizHub Store Intake (${payload.city}, ${payload.state})`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi ${escapeHtml(firstName)},</p>
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      We received your confidential store details. Nothing is posted publicly—your address and financials stay inside WashBizHub strictly for NDA-gated valuation and buyer matching.
    </p>
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      <strong style="color:#F8FAFC;">Next steps:</strong> I will review your numbers and reach out within <strong style="color:#F8FAFC;">1 business day</strong> with initial valuation feedback and qualified buyer interest in your market.
    </p>
    ${renderKeyValueRows([
      { label: 'Store Location', value: payload.storeAddress },
      { label: 'Target Price / Valuation', value: askingDisplay, mono: true },
      { label: 'Timeline', value: labelTimeline(payload.sellingTimeline) },
    ])}
    <p style="margin:14px 0 0 0;color:#CBD5E1;">
      While you wait, you can check how buyers will score your trade area using <strong style="color:#F8FAFC;">CLEANBI&trade;</strong> or preview buyer debt coverage in our <strong style="color:#F8FAFC;">Deal Simulator</strong>.
    </p>
    <p style="margin:18px 0 0 0;color:#F8FAFC;">
      &mdash; Nick Kremers<br />
      <span style="font-size:12px;color:#94A3B8;">WashBizHub &middot; Confidential Laundromat Advisory</span>
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'WASHBIZHUB CONFIDENTIAL SELLER RECEIPT',
    headline: 'Your store details are safely logged',
    bodyHtml,
    ctaLabel: 'Run a Free CLEANBI Grade',
    ctaHref: cleanbiUrl,
    secondaryCtaLabel: 'Open the Deal Simulator →',
    secondaryCtaHref: simulatorUrl,
    footerNote: 'You received this transactional confirmation because you submitted a confidential intake at washbizhub.com/sellers.',
  });

  const text = [
    `Hi ${firstName},`,
    '',
    'We received your confidential store details. Nothing is posted publicly.',
    'Next steps: I will review your numbers and follow up within 1 business day.',
    '',
    `Store Location: ${payload.storeAddress}`,
    `Target Price / Valuation: ${askingDisplay}`,
    `Timeline: ${labelTimeline(payload.sellingTimeline)}`,
    '',
    'While you wait:',
    `- Run a free CLEANBI grade: ${cleanbiUrl}`,
    `- Preview buyer math in the Deal Simulator: ${simulatorUrl}`,
    '',
    '— Nick Kremers, WashBizHub',
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

// ── 2. 4-Email CLEANBI™ Drip Sequence (Day 0, Day 2, Day 4, Day 7) ────────────

export function renderFreeGradeDay0Email(params: {
  address: string;
  grade: string;
  score: number;
  renterDensityPercent: number;
  competitorsWithin1_5Miles: number | null;
  appBaseUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const competitorsText =
    params.competitorsWithin1_5Miles === null ? 'Not scanned yet' : `${params.competitorsWithin1_5Miles} stores`;
  const base = normalizeBaseUrl(params.appBaseUrl);
  const simulatorUrl = `${base}/#simulator`;
  const pricingUrl = `${base}/pricing`;
  const subject = `Welcome to WashBizHub — Your CLEANBI™ Grade ${params.grade} (${params.score}/100) for ${params.address}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      Your 2 additional free CLEANBI&trade; grades are unlocked, and we&rsquo;ve saved your latest location snapshot below.
    </p>
    ${renderKeyValueRows([
      { label: 'Property Address', value: params.address },
      { label: 'CLEANBI™ Grade & Score', value: `${params.grade} (${Math.round(params.score)}/100)`, mono: true },
      { label: 'Renter Density', value: `${params.renterDensityPercent}%`, mono: true },
      { label: 'Competitors (1.5 mi)', value: competitorsText, mono: true },
    ])}
    <p style="margin:14px 0 0 0;color:#CBD5E1;">
      <strong style="color:#F8FAFC;">Next step before you make an offer:</strong> plug the seller&rsquo;s asking price, gross revenue, and base + NNN rent into <strong style="color:#F8FAFC;">Deal Simulator Pro</strong> to check SBA DSCR, rent-to-revenue guardrails, and equipment depreciation.
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'CLEANBI™ WELCOME · STEP 1 OF 4',
    headline: `Grade ${params.grade} (${Math.round(params.score)}/100) Saved`,
    bodyHtml,
    ctaLabel: 'Open Deal Simulator Pro',
    ctaHref: simulatorUrl,
    secondaryCtaLabel: 'Compare Full Report ($49), Acquisition Memo ($129) & Pro ($149/mo) →',
    secondaryCtaHref: pricingUrl,
    unsubscribeUrl: params.unsubscribeUrl,
  });

  const text = [
    `Welcome to WashBizHub — Your CLEANBI Grade ${params.grade} (${Math.round(params.score)}/100) is saved.`,
    '',
    `Address: ${params.address}`,
    `Grade: ${params.grade} (${Math.round(params.score)}/100)`,
    `Renter Density: ${params.renterDensityPercent}%`,
    `Competitors (1.5 mi): ${competitorsText}`,
    '',
    `Open Deal Simulator Pro: ${simulatorUrl}`,
    `View Report & Pro Pricing: ${pricingUrl}`,
    '',
    `Unsubscribe: ${params.unsubscribeUrl}`,
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

export function renderFreeGradeDay2Email(params: {
  address: string;
  grade: string;
  appBaseUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const simulatorUrl = `${base}/#simulator`;
  const subject = 'The 3 numbers SBA lenders check first';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      Before you spend weeks negotiating on <strong style="color:#F8FAFC;">${escapeHtml(params.address)}</strong> (Grade ${escapeHtml(params.grade)}), run the exact three thresholds SBA 7(a) underwriters look at in the first five minutes:
    </p>
    ${renderKeyValueRows([
      { label: '1. Debt Service Coverage (DSCR)', value: '>= 1.25x required for bankable SBA debt', mono: true },
      { label: '2. Rent-to-Gross Revenue', value: '<= 20% (Base + NNN combined)', mono: true },
      { label: '3. Remaining Lease Term', value: '>= 10 years (including options) to match loan term', mono: true },
    ])}
    <p style="margin:14px 0 0 0;color:#CBD5E1;">
      If a seller&rsquo;s asking price breaks any one of these three rules, you have concrete lender math to re-trade the price—or walk away before burning due-diligence cash.
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'SBA UNDERWRITING FIELD NOTE · DAY 2',
    headline: 'The 3 numbers SBA lenders check first',
    bodyHtml,
    ctaLabel: 'Test Your Deal in the Simulator',
    ctaHref: simulatorUrl,
    unsubscribeUrl: params.unsubscribeUrl,
  });

  const text = [
    'The 3 numbers SBA lenders check first',
    '',
    `Before negotiating further on ${params.address} (Grade ${params.grade}), verify:`,
    '1. DSCR >= 1.25x (minimum bankable cash flow over debt service)',
    '2. Rent <= 20% of gross revenue (base + NNN combined)',
    '3. Lease >= 10 years remaining (including renewal options)',
    '',
    `Stress-test your numbers in the Deal Simulator: ${simulatorUrl}`,
    '',
    `Unsubscribe: ${params.unsubscribeUrl}`,
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

export function renderFreeGradeDay4Email(params: {
  address: string;
  grade: string;
  appBaseUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const pricingUrl = `${base}/pricing`;
  const subject = 'How to spot an inflated laundromat P&L in 60 seconds';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      Cash-heavy laundromat P&amp;Ls are notorious for optimistic revenue claims. Two quick reality checks catch 90% of overpriced deals before you ever sign an LOI:
    </p>
    ${renderKeyValueRows([
      {
        label: '1. Water-Bill Reality Check',
        value: 'Pull 12 months of municipal water/sewer bills. Gallons consumed map directly to real washer turns—if reported gross revenue outruns water usage by >20%, dig immediately.',
      },
      {
        label: '2. Brand & Age Depreciation',
        value: '12+ year-old machines carry looming retool CapEx ($150k–$400k+). Commercial Speed Queen / Dexter fleets depreciate differently than worn legacy stacks.',
      },
    ])}
    <p style="margin:14px 0 0 0;color:#CBD5E1;">
      Ready for full underwriting on <strong style="color:#F8FAFC;">${escapeHtml(params.address)}</strong>? Unlock the <strong style="color:#F8FAFC;">$49 Full CLEANBI&trade; Report</strong> (100-pt factor breakdown + 1/3/5-mile rival map) or the <strong style="color:#F8FAFC;">$129 Lender-Ready Acquisition Memo</strong> with water-bill cross-checks and equipment valuation built in.
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'DUE DILIGENCE PLAYBOOK · DAY 4',
    headline: 'How to spot an inflated laundromat P&L in 60 seconds',
    bodyHtml,
    ctaLabel: 'Unlock $49 Full Report or $129 Acquisition Memo',
    ctaHref: pricingUrl,
    unsubscribeUrl: params.unsubscribeUrl,
  });

  const text = [
    'How to spot an inflated laundromat P&L in 60 seconds',
    '',
    '1. Water-Bill Reality Check: Pull 12 months of water/sewer bills. Gallons used prove actual washer turns.',
    '2. Brand Depreciation: Factor remaining useful life and looming retool CapEx before paying peak SDE multiples.',
    '',
    `Get the $49 Full CLEANBI Report or $129 Acquisition Memo for ${params.address}: ${pricingUrl}`,
    '',
    `Unsubscribe: ${params.unsubscribeUrl}`,
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

/** Backwards-compatible alias for legacy Day 5 references */
export function renderFreeGradeDay5Email(params: {
  address: string;
  grade: string;
  appBaseUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  return renderFreeGradeDay4Email(params);
}

export function renderFreeGradeDay7Email(params: {
  address: string;
  appBaseUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const buyersUrl = `${base}/buyers`;
  const sellersUrl = `${base}/sellers`;
  const pricingUrl = `${base}/pricing`;
  const subject = 'Looking to buy or sell?';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      A week ago you graded <strong style="color:#F8FAFC;">${escapeHtml(params.address)}</strong> on WashBizHub. Whether you&rsquo;re hunting for an off-market store, preparing a confidential exit, or underwriting multiple deals every week, here is the fastest way forward:
    </p>
    ${renderKeyValueRows([
      { label: 'Buying a Laundromat (Free)', value: `Submit your market & budget privately at ${buyersUrl}` },
      { label: 'Selling Confidentially (Free)', value: `Request a private BOV & NDA buyer match at ${sellersUrl}` },
      { label: 'Underwriting Actively ($149/mo)', value: `Upgrade to WashBizHub Pro for unlimited CLEANBI™ grades & Deal Simulator Pro` },
    ])}
    <p style="margin:14px 0 0 0;color:#CBD5E1;">
      Reply directly to this email anytime if you want a quick gut-check on a store you&rsquo;re looking at.
    </p>
    <p style="margin:16px 0 0 0;color:#F8FAFC;">
      &mdash; Nick Kremers<br />
      <span style="font-size:12px;color:#94A3B8;">WashBizHub</span>
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'WASHBIZHUB ADVISORY · DAY 7',
    headline: 'Looking to buy or sell?',
    bodyHtml,
    ctaLabel: 'Join Private Buyer Roster (Free)',
    ctaHref: buyersUrl,
    secondaryCtaLabel: 'Selling a store? Submit confidentially at /sellers · Or upgrade to Pro ($149/mo) →',
    secondaryCtaHref: sellersUrl,
    unsubscribeUrl: params.unsubscribeUrl,
  });

  const text = [
    'Looking to buy or sell?',
    '',
    `A week ago you graded ${params.address} on WashBizHub.`,
    `- Buying? Submit your private criteria (free): ${buyersUrl}`,
    `- Selling? Request a confidential valuation & NDA match (free): ${sellersUrl}`,
    `- Underwriting multiple deals? Upgrade to Pro ($149/mo): ${pricingUrl}`,
    '',
    '— Nick Kremers, WashBizHub',
    `Unsubscribe: ${params.unsubscribeUrl}`,
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

// ── 3. Post-Purchase Stripe Receipt & Payment Failed Dunning ──────────────────

export function renderPurchaseReceiptEmail(params: {
  buyerName: string;
  tierName: string;
  priceDisplay: string;
  address: string;
  orderId: string;
  appBaseUrl: string;
  isSubscription?: boolean;
  toolAccessUrl?: string;
  billingPortalUrl?: string;
  downloadLinks?: Array<{ label: string; url: string }>;
}): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const accessHref = params.toolAccessUrl
    ? sanitizeHref(params.toolAccessUrl, `${base}/calculators`)
    : params.address
      ? `${base}/?address=${encodeURIComponent(params.address)}`
      : `${base}/calculators`;

  const subject = `Receipt: ${params.tierName} (${params.priceDisplay}) — WashBizHub`;

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Order / Invoice ID', value: params.orderId, mono: true },
    { label: 'Customer', value: params.buyerName || 'WashBizHub Member' },
    { label: 'Product / Plan', value: params.tierName },
    { label: 'Amount Paid', value: params.priceDisplay, mono: true },
  ];
  if (params.address) {
    rows.push({ label: 'Property Address', value: params.address });
  }

  const downloads = (params.downloadLinks ?? []).filter((d) => d.label && d.url);
  const downloadsSection =
    downloads.length > 0
      ? `<div style="margin:18px 0;padding:16px;background-color:#0A1628;border:1px solid #C8A661;border-radius:8px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#C8A661;margin-bottom:10px;">
            Instant PDF Downloads (30-Day Direct Links)
          </div>
          ${downloads
            .map(
              (item) => `<div style="margin:6px 0;">
                <a href="${escapeHtml(sanitizeHref(item.url))}" style="color:#F8FAFC;font-size:13px;font-weight:600;text-decoration:underline;">
                  Download ${escapeHtml(item.label)} &darr;
                </a>
              </div>`
            )
            .join('')}
          <p style="margin:10px 0 0 0;font-size:11px;color:#94A3B8;">
            Need a fresh link later? Recover anytime at <a href="${escapeHtml(`${base}/templates`)}" style="color:#C8A661;text-decoration:underline;">${escapeHtml(`${base}/templates`)}</a>.
          </p>
        </div>`
      : '';

  const portalSection = params.billingPortalUrl
    ? `<p style="margin:14px 0 0 0;font-size:13px;color:#CBD5E1;">
        Manage your subscription, download Stripe invoices, or update your payment method anytime in your
        <a href="${escapeHtml(sanitizeHref(params.billingPortalUrl))}" style="color:#C8A661;font-weight:600;text-decoration:underline;">Stripe Billing Portal</a>.
      </p>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      Thank you for your WashBizHub order. Your payment has been verified by Stripe and your access is active immediately.
    </p>
    ${renderKeyValueRows(rows)}
    ${downloadsSection}
    ${portalSection}`;

  const primaryCtaLabel = params.isSubscription
    ? 'Open Deal Simulator Pro'
    : downloads.length > 0
      ? 'Open Your Template Downloads'
      : 'Access Your Unlocked Report';

  const html = wrapDarkIndustrialHtml({
    eyebrow: params.isSubscription ? 'WASHBIZHUB SUBSCRIPTION RECEIPT' : 'WASHBIZHUB ORDER RECEIPT',
    headline: `${params.tierName} — ${params.priceDisplay}`,
    bodyHtml,
    ctaLabel: primaryCtaLabel,
    ctaHref: accessHref,
    secondaryCtaLabel: params.billingPortalUrl ? 'Open Stripe Billing Portal →' : undefined,
    secondaryCtaHref: params.billingPortalUrl,
    footerNote: 'Official Stripe-verified receipt from WashBizHub. Keep this email for your business records.',
  });

  const downloadTextLines =
    downloads.length > 0
      ? [
          '',
          'Instant PDF Downloads:',
          ...downloads.map((item) => `- ${item.label}: ${sanitizeHref(item.url)}`),
        ]
      : [];

  const text = [
    `WashBizHub Receipt — ${params.tierName} (${params.priceDisplay})`,
    '',
    `Order / Invoice ID: ${params.orderId}`,
    `Customer: ${params.buyerName || 'WashBizHub Member'}`,
    `Product / Plan: ${params.tierName}`,
    `Amount Paid: ${params.priceDisplay}`,
    params.address ? `Property Address: ${params.address}` : '',
    ...downloadTextLines,
    '',
    `Access your unlocked tool/report: ${accessHref}`,
    params.billingPortalUrl ? `Manage billing in Stripe Billing Portal: ${params.billingPortalUrl}` : '',
    '',
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function renderPaymentFailedDunningEmail(params: {
  customerName: string;
  planName: string;
  amountDueDisplay: string;
  invoiceId: string;
  failureReason?: string;
  billingPortalUrl: string;
  appBaseUrl: string;
}): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const portalHref = sanitizeHref(params.billingPortalUrl, `${base}/pricing`);
  const subject = `Action needed: Payment failed for ${params.planName} (${params.amountDueDisplay})`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi ${escapeHtml(params.customerName || 'there')},</p>
    <p style="margin:0 0 14px 0;color:#CBD5E1;">
      We couldn&rsquo;t process your latest Stripe renewal payment for <strong style="color:#F8FAFC;">${escapeHtml(params.planName)}</strong>. To keep uninterrupted access to unlimited CLEANBI&trade; grades and Deal Simulator Pro, please update your payment method in the Stripe Billing Portal.
    </p>
    ${renderKeyValueRows([
      { label: 'Plan', value: params.planName },
      { label: 'Amount Due', value: params.amountDueDisplay, mono: true },
      { label: 'Invoice ID', value: params.invoiceId, mono: true },
      { label: 'Details', value: params.failureReason || 'Card issuer declined the charge.' },
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;color:#94A3B8;">
      If you have any questions or need help with billing, reply to this email or write to nick@washbizhub.com.
    </p>`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'WASHBIZHUB BILLING NOTICE',
    headline: 'Please update your payment method',
    bodyHtml,
    ctaLabel: 'Update Payment Method in Stripe',
    ctaHref: portalHref,
    footerNote: 'Billing notification triggered by Stripe invoice.payment_failed webhook.',
  });

  const text = [
    `Hi ${params.customerName || 'there'},`,
    '',
    `We could not process your renewal payment for ${params.planName} (${params.amountDueDisplay}).`,
    `Invoice ID: ${params.invoiceId}`,
    `Details: ${params.failureReason || 'Card issuer declined the charge.'}`,
    '',
    `Update your payment method in Stripe Billing Portal: ${portalHref}`,
    '',
    'Questions? Reply to this email or contact nick@washbizhub.com.',
    `Privacy Policy: ${PRIVACY_POLICY_URL}`,
  ].join('\n');

  return { subject, html, text };
}

// ── 4. Resend API Dispatch (Fail Loud, Never Fake 200) ────────────────────────

export async function dispatchViaResend(params: {
  templateKey: EmailTemplateKey;
  inquiryId?: string;
  to: string | string[];
  cc?: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  metadataSummary: string;
  unsubscribeUrl?: string;
  fetchImpl?: typeof fetch;
  apiKeyOverride?: string;
  fromEmailOverride?: string;
}): Promise<EmailLogRecord> {
  const id = `eml-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const createdAtIso = new Date().toISOString();
  const config = getResendConfig();
  const apiKey = (params.apiKeyOverride ?? config.apiKey).trim();
  const resolvedFrom = resolveVerifiedFromEmail(params.fromEmailOverride ?? config.fromEmail);
  const fromEmail = resolvedFrom.fromEmail;
  const parsedReplyTo = extractBareEmailAddress(params.replyTo || '');
  const effectiveReplyTo =
    (parsedReplyTo || undefined) ??
    resolvedFrom.fallbackReplyTo ??
    config.fallbackReplyTo;
  const rawToList = Array.isArray(params.to) ? params.to : [params.to];
  const normalizedToList = Array.from(
    new Set(
      rawToList
        .map((addr) => extractBareEmailAddress(addr) || addr.trim())
        .filter((addr) => Boolean(addr))
    )
  );
  const normalizedTo = normalizedToList.join(', ');
  const normalizedToLowerSet = new Set(normalizedToList.map((addr) => addr.toLowerCase()));
  const normalizedCc = Array.from(
    new Set(
      (params.cc ?? [])
        .map((addr) => extractBareEmailAddress(addr))
        .filter((addr) => Boolean(addr) && !normalizedToLowerSet.has(addr.toLowerCase()))
    )
  );

  if (!apiKey) {
    const errorMessage =
      'RESEND_API_KEY is not configured in server environment variables. Live email delivery aborted.';
    console.error(`[EmailService] FATAL CONFIG ERROR (${params.templateKey} -> ${normalizedTo}): ${errorMessage}`);
    return {
      id,
      ...(params.inquiryId ? { inquiryId: params.inquiryId } : {}),
      templateKey: params.templateKey,
      to: normalizedTo,
      cc: normalizedCc.length ? normalizedCc : undefined,
      subject: params.subject,
      status: 'failed',
      provider: 'resend',
      providerMessageId: '',
      httpStatus: 503,
      errorMessage,
      metadataSummary: params.metadataSummary,
      createdAtIso,
    };
  }

  const body: Record<string, unknown> = {
    from: fromEmail,
    to: normalizedToList,
    subject: params.subject,
    html: params.html,
    text: params.text,
  };
  if (normalizedCc.length > 0) {
    body.cc = normalizedCc;
  }
  if (effectiveReplyTo && effectiveReplyTo.includes('@')) {
    body.reply_to = effectiveReplyTo;
  }
  if (params.unsubscribeUrl) {
    body.headers = {
      'List-Unsubscribe': `<${sanitizeHref(params.unsubscribeUrl)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };
  }

  const doFetch = params.fetchImpl ?? fetch;

  const postToResend = async (payload: Record<string, unknown>) => {
    const resp = await doFetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const rawText = await resp.text();
    let parsed: { id?: string; message?: string; error?: { message?: string } } = {};
    try {
      parsed = JSON.parse(rawText) as { id?: string; message?: string; error?: { message?: string } };
    } catch {
      // Non-JSON response body
    }
    const apiDetail =
      parsed.message || parsed.error?.message || rawText.slice(0, 300) || `HTTP ${resp.status}`;
    return { resp, parsed, apiDetail };
  };

  try {
    let attempt = await postToResend(body);
    let deliveredTo = normalizedTo;
    let deliveredCc = normalizedCc;
    let activeFromEmail = fromEmail;

    // Defensive guard: if Resend still rejects `from` with HTTP 422 due to an unexpected env format,
    // retry once with the guaranteed-valid DEFAULT_RESEND_FROM_EMAIL header.
    if (
      !attempt.resp.ok &&
      attempt.resp.status === 422 &&
      /invalid [`'"]?from[`'"]? field/i.test(attempt.apiDetail) &&
      activeFromEmail !== DEFAULT_RESEND_FROM_EMAIL
    ) {
      console.warn(
        `[EmailService] Resend rejected custom from header (${params.templateKey}); retrying with ${DEFAULT_RESEND_FROM_EMAIL}.`
      );
      activeFromEmail = DEFAULT_RESEND_FROM_EMAIL;
      body.from = DEFAULT_RESEND_FROM_EMAIL;
      attempt = await postToResend(body);
    }

    // For internal admin alerts only: if the custom domain is not yet verified in Resend (HTTP 403),
    // retry via Resend's built-in onboarding@resend.dev sender so operator alerts still deliver cleanly.
    const isAdminAlertTemplate = params.templateKey.endsWith('_admin_alert');
    if (
      !attempt.resp.ok &&
      attempt.resp.status === 403 &&
      isAdminAlertTemplate &&
      /domain is not verified/i.test(attempt.apiDetail) &&
      !activeFromEmail.toLowerCase().includes('onboarding@resend.dev')
    ) {
      const sandboxBody: Record<string, unknown> = {
        ...body,
        from: RESEND_SANDBOX_FROM_EMAIL,
        reply_to: effectiveReplyTo || 'nick@washbizhub.com',
      };
      delete sandboxBody.cc;
      deliveredCc = [];
      attempt = await postToResend(sandboxBody);

      // If Resend sandbox restricts delivery to the Resend account owner's verified email,
      // deliver this internal admin alert to that verified owner inbox instead of dropping it.
      if (!attempt.resp.ok && attempt.resp.status === 403) {
        const ownerEmailMatch = attempt.apiDetail.match(
          /your own email address \(([^()\s]+@[^()\s]+)\)/i
        );
        const ownerEmail = ownerEmailMatch?.[1]?.trim().toLowerCase();
        if (ownerEmail && ownerEmail !== normalizedTo.toLowerCase()) {
          deliveredTo = ownerEmail;
          attempt = await postToResend({
            ...sandboxBody,
            to: [ownerEmail],
          });
        }
      }
    }

    if (!attempt.resp.ok) {
      const isDomainOrSandboxRestriction =
        attempt.resp.status === 403 &&
        (/only send testing emails to your own email address/i.test(attempt.apiDetail) ||
          /domain is not verified/i.test(attempt.apiDetail));
      const actionableHint = isDomainOrSandboxRestriction
        ? ' Action required: verify grandstageexits.com (or washbizhub.com) in Resend -> Domains and set RESEND_FROM_EMAIL to an address on that verified domain (for example, Grand Stage Exits <n.kremers@grandstageexits.com>) to send to any external recipient.'
        : '';
      const errorMessage = `Resend API rejected request (HTTP ${attempt.resp.status}): ${attempt.apiDetail}${actionableHint}`;
      console.error(
        `[EmailService] RESEND API ERROR (${params.templateKey} -> ${deliveredTo}): ${errorMessage}`
      );
      return {
        id,
        ...(params.inquiryId ? { inquiryId: params.inquiryId } : {}),
        templateKey: params.templateKey,
        to: deliveredTo,
        cc: deliveredCc.length ? deliveredCc : undefined,
        subject: params.subject,
        status: 'failed',
        provider: 'resend',
        providerMessageId: '',
        httpStatus: attempt.resp.status,
        errorMessage: errorMessage.slice(0, 600),
        metadataSummary: params.metadataSummary,
        createdAtIso,
      };
    }

    return {
      id,
      ...(params.inquiryId ? { inquiryId: params.inquiryId } : {}),
      templateKey: params.templateKey,
      to: deliveredTo,
      cc: deliveredCc.length ? deliveredCc : undefined,
      subject: params.subject,
      status: 'sent',
      provider: 'resend',
      providerMessageId: typeof attempt.parsed.id === 'string' ? attempt.parsed.id : '',
      httpStatus: attempt.resp.status,
      errorMessage: '',
      metadataSummary: params.metadataSummary,
      createdAtIso,
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error
        ? `Resend network failure: ${err.message}`
        : 'Resend network failure: unknown error';
    console.error(
      `[EmailService] NETWORK ERROR (${params.templateKey} -> ${normalizedTo}): ${errorMessage}`
    );
    return {
      id,
      ...(params.inquiryId ? { inquiryId: params.inquiryId } : {}),
      templateKey: params.templateKey,
      to: normalizedTo,
      cc: normalizedCc.length ? normalizedCc : undefined,
      subject: params.subject,
      status: 'failed',
      provider: 'resend',
      providerMessageId: '',
      httpStatus: 502,
      errorMessage: errorMessage.slice(0, 600),
      metadataSummary: params.metadataSummary,
      createdAtIso,
    };
  }
}

export const sendResendEmail = dispatchViaResend;

export interface SampleTemplatePreview extends RenderedEmail {
  templateKey: EmailTemplateKey;
  label: string;
  trigger: string;
}

export function getAllSampleTemplates(appBaseUrl: string): SampleTemplatePreview[] {
  const base = normalizeBaseUrl(appBaseUrl);
  const sampleUnsub = buildUnsubscribeUrl(base, 'buyer@example.com', 'drip-sample-preview');

  return [
    {
      templateKey: 'buyer_intake_admin_alert',
      label: 'Buyer Lead Admin Alert (to + CC)',
      trigger:
        'Instant on /buy or /buyers submit (to n.kremers@grandstageexits.com, CC nick@washbizhub.com, rzrbackreb444@gmail.com)',
      ...renderBuyerIntakeAdminAlert(
        {
          buyerId: 'pub-buyer-sample',
          name: 'Jordan Mercer',
          email: 'jordan@example.com',
          phone: '(214) 555-0199',
          targetLocation: 'Dallas-Fort Worth, TX',
          targetStates: ['TX'],
          budgetLabel: '$500k–$1M',
          liquidCashLabel: '$100k–$250k',
          timeline: 'ready_now',
          hotBuyer: true,
          serviceInterests: ['SBA Financing', 'Store Evaluation'],
          notes: 'Seeking 2,800+ sq ft high-spin store with 10+ yr lease.',
        },
        base
      ),
    },
    {
      templateKey: 'buyer_intake_autoresponder',
      label: 'Buyer Confirmation Auto-Responder',
      trigger: 'Instant confirmation to submitter on /buyers (1 business day SLA)',
      ...renderBuyerIntakeAutoResponder(
        {
          buyerId: 'pub-buyer-sample',
          name: 'Jordan Mercer',
          email: 'jordan@example.com',
          phone: '(214) 555-0199',
          targetLocation: 'Dallas-Fort Worth, TX',
          targetStates: ['TX'],
          budgetLabel: '$500k–$1M',
          liquidCashLabel: '$100k–$250k',
          timeline: 'ready_now',
          hotBuyer: true,
          serviceInterests: ['SBA Financing'],
          notes: '',
        },
        base
      ),
    },
    {
      templateKey: 'seller_intake_admin_alert',
      label: 'Seller Lead Admin Alert (to + CC)',
      trigger:
        'Instant on /sell or /sellers submit (to n.kremers@grandstageexits.com, CC nick@washbizhub.com, rzrbackreb444@gmail.com)',
      ...renderSellerIntakeAdminAlert(
        {
          dealId: 'pub-seller-sample',
          sellerName: 'Pat Alvarez',
          sellerEmail: 'owner@example.com',
          sellerPhone: '(214) 555-0192',
          storeAddress: '2100 Ross Ave, Dallas, TX 75201',
          city: 'Dallas',
          state: 'TX',
          askingPrice: 525000,
          needValuation: false,
          monthlyGross: 29500,
          monthlyRent: 4600,
          leaseYearsRemaining: 11,
          realEstateIncluded: false,
          washerCount: 30,
          dryerCount: 28,
          avgEquipmentAgeYears: 6,
          sellingTimeline: '3_6_months',
          motivatedSeller: true,
          sellerInterests: ['Confidential Listing'],
          notes: 'Speed Queen fleet, clean tax returns, retiring next spring.',
        },
        base
      ),
    },
    {
      templateKey: 'seller_intake_autoresponder',
      label: 'Seller Confidential Receipt',
      trigger: 'Instant confidential receipt to submitter on /sellers (1 business day SLA)',
      ...renderSellerIntakeAutoResponder(
        {
          dealId: 'pub-seller-sample',
          sellerName: 'Pat Alvarez',
          sellerEmail: 'owner@example.com',
          sellerPhone: '(214) 555-0192',
          storeAddress: '2100 Ross Ave, Dallas, TX 75201',
          city: 'Dallas',
          state: 'TX',
          askingPrice: 525000,
          needValuation: false,
          monthlyGross: 29500,
          monthlyRent: 4600,
          leaseYearsRemaining: 11,
          realEstateIncluded: false,
          washerCount: 30,
          dryerCount: 28,
          avgEquipmentAgeYears: 6,
          sellingTimeline: '3_6_months',
          motivatedSeller: true,
          sellerInterests: ['Confidential Listing'],
          notes: '',
        },
        base
      ),
    },
    {
      templateKey: 'free_grade_day0',
      label: 'Drip #1 (Day 0): Welcome + CLEANBI™ Summary',
      trigger: 'Immediate upon unlocking Grades #2 & #3 via email',
      ...renderFreeGradeDay0Email({
        address: '2100 Ross Ave, Dallas, TX 75201',
        grade: 'A-',
        score: 86,
        renterDensityPercent: 64,
        competitorsWithin1_5Miles: 2,
        appBaseUrl: base,
        unsubscribeUrl: sampleUnsub,
      }),
    },
    {
      templateKey: 'free_grade_day2',
      label: 'Drip #2 (Day 2): 3 Numbers SBA Lenders Check First',
      trigger: 'Day +2 via /api/emails/process-drip (DSCR >= 1.25x, Rent <= 20%, Lease >= 10 yrs)',
      ...renderFreeGradeDay2Email({
        address: '2100 Ross Ave, Dallas, TX 75201',
        grade: 'A-',
        appBaseUrl: base,
        unsubscribeUrl: sampleUnsub,
      }),
    },
    {
      templateKey: 'free_grade_day4',
      label: 'Drip #3 (Day 4): Spot an Inflated P&L in 60s',
      trigger: 'Day +4 via /api/emails/process-drip (Water-bill check + depreciation -> $49/$129 CTA)',
      ...renderFreeGradeDay4Email({
        address: '2100 Ross Ave, Dallas, TX 75201',
        grade: 'A-',
        appBaseUrl: base,
        unsubscribeUrl: sampleUnsub,
      }),
    },
    {
      templateKey: 'free_grade_day7',
      label: 'Drip #4 (Day 7): Looking to Buy or Sell?',
      trigger: 'Day +7 via /api/emails/process-drip (/buyers, /sellers & Pro $149/mo CTA)',
      ...renderFreeGradeDay7Email({
        address: '2100 Ross Ave, Dallas, TX 75201',
        appBaseUrl: base,
        unsubscribeUrl: sampleUnsub,
      }),
    },
    {
      templateKey: 'purchase_receipt',
      label: 'Stripe Post-Purchase Receipt',
      trigger: 'Stripe checkout.session.completed & invoice.payment_succeeded',
      ...renderPurchaseReceiptEmail({
        buyerName: 'Jordan Mercer',
        tierName: 'WashBizHub Pro ($149/mo)',
        priceDisplay: '$149/mo',
        address: '2100 Ross Ave, Dallas, TX 75201',
        orderId: 'WBH-48219A',
        appBaseUrl: base,
        isSubscription: true,
        toolAccessUrl: `${base}/calculators`,
        billingPortalUrl: `${base}/refund-policy#manage-billing`,
      }),
    },
    {
      templateKey: 'payment_failed_dunning',
      label: 'Stripe Payment Failed Dunning Notice',
      trigger: 'Stripe invoice.payment_failed webhook (includes Billing Portal link)',
      ...renderPaymentFailedDunningEmail({
        customerName: 'Jordan Mercer',
        planName: 'WashBizHub Pro ($149/mo)',
        amountDueDisplay: '$149.00',
        invoiceId: 'in_sample_94812',
        failureReason: 'Card issuer declined the automatic renewal charge.',
        billingPortalUrl: `${base}/refund-policy#manage-billing`,
        appBaseUrl: base,
      }),
    },
    {
      templateKey: 'abandoned_cart_recovery',
      label: 'Abandoned Cart Win-Back Offer',
      trigger: '1-click or automated sweep for uncompleted Stripe checkouts',
      ...renderAbandonedCartRecoveryEmail({
        buyerName: 'Jordan Mercer',
        itemName: 'Full CLEANBI™ Property Report ($99)',
        priceDisplay: '$99.00',
        address: '2100 Ross Ave, Dallas, TX 75201',
        offerHeadline: 'Complimentary 2 Bonus CLEANBI™ Credits Included',
        offerDetails:
          'Complete your checkout in the next 48 hours and reply to this email — we will add 2 extra CLEANBI™ location credits to your account at no charge.',
        promoCode: 'COMEBACK15',
        resumeUrl: `${base}/?checkout=resume`,
        appBaseUrl: base,
        unsubscribeUrl: sampleUnsub,
      }),
    },
    {
      templateKey: 'cleanbi_activity_admin_alert',
      label: 'Real-Time CLEANBI™ & Checkout Activity Alert',
      trigger: 'Instant admin alert on CLEANBI™ location scan, email unlock, checkout, or abandoned cart',
      ...renderActivityAdminAlertEmail({
        eventType: 'cleanbi_scan',
        title: 'CLEANBI™ Location Scan — A- (86/100)',
        summary: '2100 Ross Ave, Dallas, TX 75201 was just graded on WashBizHub.',
        actorEmail: 'jordan@example.com',
        address: '2100 Ross Ave, Dallas, TX 75201',
        cleanbiGrade: 'A-',
        cleanbiScore: 86,
        metadataRows: [
          { label: 'Access Tier', value: 'Email-Unlocked Free Grade (2 of 3)' },
        ],
        appBaseUrl: base,
      }),
    },
    {
      templateKey: 'lease_expiration_90d_alert',
      label: 'Lease Expiration Alert (90-Day Renewal Window)',
      trigger: 'Automated reminder to landlord & broker 90 days before store lease expiration',
      ...renderLeaseExpirationReminderEmail({
        milestone: '90d',
        recipientRole: 'broker',
        storeName: 'Oakwood Coin & Card Laundry',
        storeAddress: '2100 Ross Ave, Dallas, TX 75201',
        leaseExpirationDate: '2027-03-19',
        daysRemaining: 88,
        monthlyRent: 4600,
        leaseNotes: 'Landlord: Oakwood Plaza LLC (leasing@oakwoodplaza.com) · 5-yr option notice due 60 days prior, 3% annual cap.',
        brokerContactName: 'Nick Kremers',
        brokerContactEmail: 'nick@washbizhub.com',
        appBaseUrl: base,
      }),
    },
    {
      templateKey: 'lease_expiration_30d_alert',
      label: 'Lease Expiration Alert (30-Day Urgent Deadline)',
      trigger: 'Automated urgent escalation to landlord & broker 30 days before lease expiration',
      ...renderLeaseExpirationReminderEmail({
        milestone: '30d',
        recipientRole: 'landlord',
        storeName: 'Oakwood Coin & Card Laundry',
        storeAddress: '2100 Ross Ave, Dallas, TX 75201',
        leaseExpirationDate: '2027-01-18',
        daysRemaining: 28,
        monthlyRent: 4600,
        brokerContactName: 'Nick Kremers',
        brokerContactEmail: 'nick@washbizhub.com',
        appBaseUrl: base,
      }),
    },
  ];
}

export function renderFundingInquiryAdminAlert(
  payload: {
    inquiryId: string;
    partnerTag: string;
    name: string;
    email: string;
    phone: string;
    targetAmount: number;
    purpose: string;
    creditTier: string;
    notes?: string;
    propertyLabel?: string;
    activeAskingPrice?: number;
    activeMaxSbaLoan?: number;
    activeRetoolCapex?: number;
  },
  appBaseUrl: string
): RenderedEmail {
  const base = normalizeBaseUrl(appBaseUrl);
  const amountFormatted = `$${Math.round(payload.targetAmount).toLocaleString('en-US')}`;
  const subject = `[FUNDING INQUIRY: ${payload.partnerTag}] ${payload.name} — ${amountFormatted} (${payload.purpose})`;

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Inquiry ID', value: payload.inquiryId, mono: true },
    { label: 'Requested Partner', value: payload.partnerTag },
    { label: 'Borrower / Operator', value: payload.name },
    { label: 'Email', value: payload.email, mono: true },
    { label: 'Phone', value: payload.phone, mono: true },
    { label: 'Target Amount', value: amountFormatted, mono: true },
    { label: 'Purpose', value: payload.purpose },
    { label: 'Credit Tier', value: payload.creditTier },
  ];

  if (payload.propertyLabel) {
    rows.push({ label: 'Active Deal Property', value: payload.propertyLabel });
  }
  if (typeof payload.activeAskingPrice === 'number' && payload.activeAskingPrice > 0) {
    rows.push({
      label: 'Active Asking Price',
      value: `$${Math.round(payload.activeAskingPrice).toLocaleString('en-US')}`,
      mono: true,
    });
  }
  if (typeof payload.activeMaxSbaLoan === 'number' && payload.activeMaxSbaLoan > 0) {
    rows.push({
      label: 'SBA 1.25x DSCR Max Loan',
      value: `$${Math.round(payload.activeMaxSbaLoan).toLocaleString('en-US')}`,
      mono: true,
    });
  }
  if (typeof payload.activeRetoolCapex === 'number' && payload.activeRetoolCapex > 0) {
    rows.push({
      label: 'Estimated Retool CapEx',
      value: `$${Math.round(payload.activeRetoolCapex).toLocaleString('en-US')}`,
      mono: true,
    });
  }

  const notesBlock = payload.notes?.trim()
    ? `<div style="margin:16px 0;padding:12px 14px;background-color:#0A1628;border:1px solid #1E293B;border-radius:8px;">
         <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#C8A661;margin-bottom:6px;">Operator Notes</div>
         <div style="font-size:13px;color:#E2E8F0;white-space:pre-wrap;">${escapeHtml(payload.notes.trim())}</div>
       </div>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">A new commercial financing / equipment inquiry was submitted via the WashBizHub Funding &amp; Equipment Hub (<code>/funding</code>).</p>
    ${renderKeyValueRows(rows)}
    ${notesBlock}
  `;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'WASHBIZHUB FUNDING & EQUIPMENT HUB',
    headline: `${payload.partnerTag} — ${amountFormatted} ${payload.purpose}`,
    bodyHtml,
    ctaLabel: 'Open Broker Command',
    ctaHref: `${base}/broker`,
    secondaryCtaLabel: `Reply directly to ${payload.email}`,
    secondaryCtaHref: `mailto:${payload.email}`,
    footerNote: 'WashBizHub Commercial Funding Routing · Saved to Firestore fundingInquiries.',
  });

  const text = [
    `NEW WASHBIZHUB FUNDING INQUIRY (${payload.partnerTag})`,
    `Inquiry ID: ${payload.inquiryId}`,
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Phone: ${payload.phone}`,
    `Target Amount: ${amountFormatted}`,
    `Purpose: ${payload.purpose}`,
    `Credit Tier: ${payload.creditTier}`,
    payload.propertyLabel ? `Active Deal: ${payload.propertyLabel}` : '',
    payload.notes?.trim() ? `Notes: ${payload.notes.trim()}` : '',
    `Broker Desk: ${base}/broker`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function renderBrokerDealReviewAdminAlert(
  payload: {
    leadId: string;
    name: string;
    email: string;
    phone: string;
    askingPrice: number;
    address: string;
    cleanbiGrade?: string;
    cleanbiScore?: number;
    notes?: string;
  },
  appBaseUrl: string
): RenderedEmail {
  const base = normalizeBaseUrl(appBaseUrl);
  const priceFormatted =
    payload.askingPrice > 0
      ? `$${Math.round(payload.askingPrice).toLocaleString('en-US')}`
      : 'Not specified';
  const gradeLabel = payload.cleanbiGrade
    ? `${payload.cleanbiGrade}${typeof payload.cleanbiScore === 'number' && payload.cleanbiScore > 0 ? ` (${Math.round(payload.cleanbiScore)}/100)` : ''}`
    : 'Pending';

  const subject = `[PRE-LOI DEAL REVIEW] ${payload.name} — ${payload.address} (${priceFormatted})`;

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Lead ID', value: payload.leadId, mono: true },
    { label: 'Source', value: 'deal_analyzer_review', mono: true },
    { label: 'Buyer / Operator', value: payload.name },
    { label: 'Email', value: payload.email, mono: true },
    { label: 'Phone', value: payload.phone, mono: true },
    { label: 'Property Address', value: payload.address },
    { label: 'Asking Price', value: priceFormatted, mono: true },
    { label: 'CLEANBI™ Grade', value: gradeLabel, mono: true },
  ];

  const notesBlock = payload.notes?.trim()
    ? `<div style="margin:16px 0;padding:12px 14px;background-color:#0A1628;border:1px solid #1E293B;border-radius:8px;">
         <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#C8A661;margin-bottom:6px;">Buyer Pre-LOI Notes</div>
         <div style="font-size:13px;color:#E2E8F0;white-space:pre-wrap;">${escapeHtml(payload.notes.trim())}</div>
       </div>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">A buyer analyzing a laundromat on WashBizHub requested a <strong>second set of eyes before submitting an LOI</strong>.</p>
    ${renderKeyValueRows(rows)}
    ${notesBlock}
  `;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'WASHBIZHUB PRE-LOI BROKER DEAL REVIEW',
    headline: `Second Set of Eyes Requested — ${payload.address}`,
    bodyHtml,
    ctaLabel: 'Open Broker Desk',
    ctaHref: `${base}/broker`,
    secondaryCtaLabel: `Reply directly to ${payload.email}`,
    secondaryCtaHref: `mailto:${payload.email}`,
    footerNote: 'WashBizHub Deal Analyzer Review · Saved to Firestore brokerLeads.',
  });

  const text = [
    'NEW WASHBIZHUB PRE-LOI BROKER DEAL REVIEW REQUEST',
    `Lead ID: ${payload.leadId}`,
    `Source: deal_analyzer_review`,
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Phone: ${payload.phone}`,
    `Address: ${payload.address}`,
    `Asking Price: ${priceFormatted}`,
    `CLEANBI Grade: ${gradeLabel}`,
    payload.notes?.trim() ? `Notes: ${payload.notes.trim()}` : '',
    `Broker Desk: ${base}/broker`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export interface AbandonedCartRecoveryEmailInput {
  buyerName?: string;
  itemName: string;
  priceDisplay: string;
  address?: string;
  offerHeadline?: string;
  offerDetails?: string;
  promoCode?: string;
  resumeUrl: string;
  appBaseUrl: string;
  unsubscribeUrl: string;
}

export function renderAbandonedCartRecoveryEmail(
  params: AbandonedCartRecoveryEmailInput
): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const firstName = (params.buyerName || '').trim().split(/\s+/)[0] || 'there';
  const safeFirstName = escapeHtml(firstName);
  const safeItem = escapeHtml(params.itemName);
  const safePrice = escapeHtml(params.priceDisplay);
  const safeAddress = params.address?.trim() ? escapeHtml(params.address.trim()) : '';
  const hasOffer = Boolean(params.offerHeadline?.trim() || params.offerDetails?.trim() || params.promoCode?.trim());

  const subject = params.offerHeadline?.trim()
    ? `Still underwriting ${params.address?.trim() ? params.address.trim() : 'your laundromat deal'}? (${params.offerHeadline.trim()})`
    : `Your ${params.itemName} checkout is saved — pick up where you left off`;

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Saved Order', value: params.itemName },
    { label: 'Amount', value: params.priceDisplay, mono: true },
  ];
  if (params.address?.trim()) {
    rows.push({ label: 'Target Property', value: params.address.trim() });
  }
  if (params.promoCode?.trim()) {
    rows.push({ label: 'Checkout Promo Code', value: params.promoCode.trim(), mono: true });
  }

  const offerBoxHtml = hasOffer
    ? `<div style="margin:18px 0;padding:14px 16px;background-color:#0A1628;border:1px solid #C8A661;border-radius:8px;">
         <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#C8A661;margin-bottom:6px;">
           ${escapeHtml(params.offerHeadline?.trim() || 'Special Broker Courtesy Offer')}
         </div>
         ${
           params.offerDetails?.trim()
             ? `<div style="font-size:13px;line-height:1.55;color:#F1F5F9;">${escapeHtml(params.offerDetails.trim())}</div>`
             : ''
         }
         ${
           params.promoCode?.trim()
             ? `<div style="margin-top:10px;font-size:12px;color:#CBD5E1;">Use code <strong style="font-family:monospace;color:#FDE68A;background:#1E293B;padding:2px 8px;border-radius:4px;">${escapeHtml(params.promoCode.trim())}</strong> at checkout or reply directly to claim.</div>`
             : ''
         }
       </div>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Hi ${safeFirstName},</p>
    <p style="margin:0 0 12px 0;">I noticed you started checking out for <strong>${safeItem}</strong> (${safePrice})${
      safeAddress ? ` while underwriting <strong>${safeAddress}</strong>` : ''
    }, and didn't finish completing the order.</p>
    ${renderKeyValueRows(rows)}
    ${offerBoxHtml}
    <p style="margin:14px 0 0 0;color:#CBD5E1;">If you hit a snag with checkout or have a quick question on whether this tool fits the store you're looking at, hit reply — it comes straight to my desk at WashBizHub &amp; Grand Stage Exits.</p>
  `;

  const safeResumeHref =
    params.resumeUrl.startsWith('https://') || params.resumeUrl.startsWith('http://')
      ? params.resumeUrl
      : `${base}/`;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'WASHBIZHUBSAVED CHECKOUT · DEAL DESK',
    headline: `Complete Your ${params.itemName}`,
    bodyHtml,
    ctaLabel: 'Resume & Complete Checkout',
    ctaHref: safeResumeHref,
    secondaryCtaLabel: 'Explore Live Calculators',
    secondaryCtaHref: `${base}/calculators`,
    unsubscribeUrl: params.unsubscribeUrl,
    footerNote: 'Sent because you initiated checkout on WashBizHub. One-click unsubscribe below.',
  }).replace('WASHBIZHUBSAVED CHECKOUT', 'WASHBIZHUB · SAVED CHECKOUT');

  const text = [
    `Hi ${firstName},`,
    '',
    `You started checking out for ${params.itemName} (${params.priceDisplay})${
      params.address?.trim() ? ` for ${params.address.trim()}` : ''
    } on WashBizHub.`,
    params.offerHeadline?.trim() ? `\nOFFER: ${params.offerHeadline.trim()}` : '',
    params.offerDetails?.trim() ? params.offerDetails.trim() : '',
    params.promoCode?.trim() ? `Promo Code: ${params.promoCode.trim()}` : '',
    '',
    `Resume checkout: ${safeResumeHref}`,
    'Questions before buying? Reply directly to nick@washbizhub.com.',
    '',
    `Unsubscribe: ${params.unsubscribeUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export interface ActivityAdminAlertEmailInput {
  eventType: string;
  title: string;
  summary: string;
  actorEmail?: string;
  address?: string;
  cleanbiGrade?: string;
  cleanbiScore?: number;
  amountDisplay?: string;
  metadataRows?: Array<{ label: string; value: string; mono?: boolean }>;
  appBaseUrl: string;
}

export function renderActivityAdminAlertEmail(
  params: ActivityAdminAlertEmailInput
): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const tagMap: Record<string, string> = {
    cleanbi_scan: 'CLEANBI™ SCAN',
    cleanbi_email_unlock: 'CLEANBI™ EMAIL UNLOCK',
    checkout_started: 'CHECKOUT STARTED',
    purchase_completed: 'PURCHASE COMPLETED',
    abandoned_cart: 'ABANDONED CART',
    nda_signed: 'MARKETPLACE NDA',
    lead_captured: 'NEW LEAD',
  };
  const tag = tagMap[params.eventType] || 'PLATFORM ALERT';
  const subject = `[${tag}] ${params.title}`.slice(0, 210);

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Event Type', value: tag, mono: true },
  ];
  if (params.actorEmail?.trim()) {
    rows.push({ label: 'Visitor / Buyer', value: params.actorEmail.trim(), mono: true });
  }
  if (params.address?.trim()) {
    rows.push({ label: 'Property Address', value: params.address.trim() });
  }
  if (params.cleanbiGrade?.trim()) {
    const scoreSuffix =
      typeof params.cleanbiScore === 'number' && params.cleanbiScore > 0
        ? ` (${Math.round(params.cleanbiScore)}/100)`
        : '';
    rows.push({
      label: 'CLEANBI™ Score',
      value: `${params.cleanbiGrade.trim()}${scoreSuffix}`,
      mono: true,
    });
  }
  if (params.amountDisplay?.trim()) {
    rows.push({ label: 'Order Value', value: params.amountDisplay.trim(), mono: true });
  }
  if (params.metadataRows?.length) {
    for (const extra of params.metadataRows) {
      rows.push(extra);
    }
  }

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">${escapeHtml(params.summary)}</p>
    ${renderKeyValueRows(rows)}
  `;

  const html = wrapDarkIndustrialHtml({
    eyebrow: `WASHBIZHUB LIVE RADAR · ${tag}`,
    headline: params.title,
    bodyHtml,
    ctaLabel: 'Open Analytics & Cart Recovery',
    ctaHref: `${base}/broker?tab=analytics`,
    secondaryCtaLabel: params.actorEmail?.includes('@')
      ? `Email ${params.actorEmail.trim()}`
      : undefined,
    secondaryCtaHref: params.actorEmail?.includes('@')
      ? `mailto:${params.actorEmail.trim()}`
      : undefined,
    footerNote: 'Real-time WashBizHub operator alert · Manage alert toggles in Broker Desk -> Analytics.',
  });

  const text = [
    `[${tag}] ${params.title}`,
    params.summary,
    params.actorEmail?.trim() ? `Visitor/Buyer: ${params.actorEmail.trim()}` : '',
    params.address?.trim() ? `Address: ${params.address.trim()}` : '',
    params.cleanbiGrade?.trim()
      ? `CLEANBI: ${params.cleanbiGrade.trim()} (${Math.round(params.cleanbiScore ?? 0)}/100)`
      : '',
    params.amountDisplay?.trim() ? `Amount: ${params.amountDisplay.trim()}` : '',
    ...(params.metadataRows ?? []).map((r) => `${r.label}: ${r.value}`),
    `Open Analytics & Carts: ${base}/broker?tab=analytics`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

// ── 5. Grand Stage Exits Team OTP & Send-To-Anyone BOV / Broker Emails ────────

export function renderTeamOtpLoginEmail(params: {
  recipientName: string;
  recipientEmail: string;
  roleLabel: string;
  otpCode: string;
  expiresInMinutes: number;
  appBaseUrl: string;
}): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const subject = `${params.otpCode} is your Grand Stage Exits / WashBizHub verification code`;

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">Hi ${escapeHtml(params.recipientName)},</p>
    <p style="margin:0 0 16px 0;color:#CBD5E1;">
      Use the single-use 6-digit verification code below to sign in to your <strong style="color:#F8FAFC;">${escapeHtml(
        params.roleLabel
      )}</strong> account (<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#E5C989;">${escapeHtml(
        params.recipientEmail
      )}</span>):
    </p>
    <div style="margin:20px 0;padding:18px 20px;background-color:#0A1628;border:2px solid #C8A661;border-radius:10px;text-align:center;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#94A3B8;margin-bottom:8px;">
        One-Time Verification Code
      </div>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:34px;font-weight:800;letter-spacing:0.28em;color:#F8FAFC;">
        ${escapeHtml(params.otpCode)}
      </div>
      <div style="font-size:12px;color:#C8A661;margin-top:8px;">
        Expires in ${params.expiresInMinutes} minutes &middot; Single use only
      </div>
    </div>
    <p style="margin:12px 0 0 0;font-size:12px;color:#94A3B8;">
      If you did not request this code, ignore this email—your account remains locked and no session is created without this code.
    </p>
  `;

  const html = wrapDarkIndustrialHtml({
    eyebrow: 'GRAND STAGE EXITS · SECURE OTP SIGN-IN',
    headline: 'Your 6-Digit Verification Code',
    bodyHtml,
    ctaLabel: 'Open WashBizHub Platform',
    ctaHref: `${base}/laundromat-valuation-calculator`,
    footerNote:
      'Security notice: never share your one-time verification code with anyone. Issued by Grand Stage Exits / WashBizHub.',
  });

  const text = [
    `Hi ${params.recipientName},`,
    '',
    `Your Grand Stage Exits / WashBizHub (${params.roleLabel}) verification code is: ${params.otpCode}`,
    '',
    `Account: ${params.recipientEmail}`,
    `Expires in: ${params.expiresInMinutes} minutes (single use only).`,
    '',
    'If you did not request this login code, you can safely ignore this email.',
  ].join('\n');

  return { subject, html, text };
}

export interface BovClientReportEmailInput {
  recipientName?: string;
  senderName: string;
  senderEmail: string;
  senderBrand: 'grand_stage_exits' | 'washbizhub';
  subject?: string;
  personalNote?: string;
  propertyAddress: string;
  asIsLow: number;
  asIsTarget: number;
  asIsHigh: number;
  exitOptimizedTarget: number;
  impliedMultiple: number;
  recastSde: number;
  annualGross: number;
  sbaStatus: string;
  sbaScore: number;
  cleanbiGrade?: string;
  cleanbiScore?: number;
  redFlags?: string[];
  topMoves?: string[];
  verifiedSignalsSummary?: string;
  appBaseUrl: string;
}

export function renderBovClientReportEmail(params: BovClientReportEmailInput): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const brandTitle =
    params.senderBrand === 'grand_stage_exits'
      ? 'Grand Stage Exits · Commercial Laundry Advisory'
      : 'WashBizHub · Laundromat Valuation & Advisory';
  const greetingName = params.recipientName?.trim() || 'there';
  const subject =
    params.subject?.trim() ||
    `Broker Opinion of Value (BOV): ${params.propertyAddress} (${fmtUsd(params.asIsLow)}–${fmtUsd(params.asIsHigh)})`;

  const personalNoteHtml = params.personalNote?.trim()
    ? `<div style="margin:0 0 18px 0;padding:14px 16px;background-color:#0A1628;border-left:3px solid #C8A661;border-radius:6px;color:#F1F5F9;font-size:14px;line-height:1.65;white-space:pre-wrap;">${escapeHtml(
        params.personalNote.trim()
      )}</div>`
    : '';

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Subject Property', value: params.propertyAddress },
    {
      label: 'Defensible As-Is Range',
      value: `${fmtUsd(params.asIsLow)} – ${fmtUsd(params.asIsHigh)}`,
      mono: true,
    },
    {
      label: 'Target Market Value (As-Is)',
      value: `${fmtUsd(params.asIsTarget)} (${params.impliedMultiple.toFixed(2)}x Recast SDE)`,
      mono: true,
    },
    {
      label: 'Exit-Optimized Potential',
      value: fmtUsd(params.exitOptimizedTarget),
      mono: true,
    },
    {
      label: 'Annual Gross / Recast SDE',
      value: `${fmtUsd(params.annualGross)} Gross · ${fmtUsd(params.recastSde)} Recast SDE`,
      mono: true,
    },
    {
      label: 'SBA 7(a) Bankability',
      value: `${params.sbaStatus} (${Math.round(params.sbaScore)}/100)`,
      mono: true,
    },
  ];

  if (params.cleanbiGrade) {
    rows.push({
      label: 'CLEANBI™ Location Grade',
      value: `${params.cleanbiGrade}${
        typeof params.cleanbiScore === 'number' ? ` (${Math.round(params.cleanbiScore)}/100)` : ''
      }`,
      mono: true,
    });
  }
  if (params.verifiedSignalsSummary?.trim()) {
    rows.push({
      label: 'Verified Market Signals',
      value: params.verifiedSignalsSummary.trim(),
    });
  }

  const redFlagsHtml =
    params.redFlags && params.redFlags.length > 0
      ? `<div style="margin:16px 0;padding:14px 16px;background-color:#1F1215;border:1px solid #7F1D1D;border-radius:8px;">
           <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#FCA5A5;margin-bottom:6px;">
             Key Underwriting Risks Identified
           </div>
           <ul style="margin:0;padding-left:18px;font-size:13px;color:#FECACA;line-height:1.55;">
             ${params.redFlags.map((flag) => `<li>${escapeHtml(flag)}</li>`).join('')}
           </ul>
         </div>`
      : '';

  const topMovesHtml =
    params.topMoves && params.topMoves.length > 0
      ? `<div style="margin:16px 0;padding:14px 16px;background-color:#0B221D;border:1px solid #065F46;border-radius:8px;">
           <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#6EE7B7;margin-bottom:6px;">
             Highest-ROI Pre-Listing / Value-Add Moves
           </div>
           <ol style="margin:0;padding-left:18px;font-size:13px;color:#D1FAE5;line-height:1.55;">
             ${params.topMoves.map((move) => `<li>${escapeHtml(move)}</li>`).join('')}
           </ol>
         </div>`
      : '';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Hi ${escapeHtml(greetingName)},</p>
    ${personalNoteHtml}
    <p style="margin:0 0 12px 0;color:#CBD5E1;">
      Here is the institutional <strong style="color:#F8FAFC;">Broker Opinion of Value (BOV)</strong> underwriting summary for <strong style="color:#F8FAFC;">${escapeHtml(
        params.propertyAddress
      )}</strong>:
    </p>
    ${renderKeyValueRows(rows)}
    ${redFlagsHtml}
    ${topMovesHtml}
    <p style="margin:18px 0 0 0;color:#F8FAFC;">
      Reply directly to this email anytime to review the line-by-line recast, SBA 7(a) debt structure, or confidential exit strategy.<br /><br />
      &mdash; <strong>${escapeHtml(params.senderName)}</strong><br />
      <span style="font-size:12px;color:#94A3B8;">${escapeHtml(brandTitle)} &middot; ${escapeHtml(
        params.senderEmail
      )} &middot; (833) 473-9487 ext. 1008</span>
    </p>
  `;

  const html = wrapDarkIndustrialHtml({
    eyebrow: brandTitle.toUpperCase(),
    headline: `BOV Summary: ${params.propertyAddress}`,
    bodyHtml,
    ctaLabel: 'Open Interactive BOV Calculator',
    ctaHref: `${base}/laundromat-valuation-calculator`,
    secondaryCtaLabel: 'Schedule Confidential Exit Strategy Review →',
    secondaryCtaHref: `${base}/sell`,
    footerNote:
      'Confidential Broker Opinion of Value prepared via Grand Stage Exits & WashBizHub. Informational underwriting estimate; not legal, tax, or lending advice.',
  });

  const text = [
    `Hi ${greetingName},`,
    '',
    params.personalNote?.trim() ? `${params.personalNote.trim()}\n` : '',
    `BROKER OPINION OF VALUE (BOV) SUMMARY — ${params.propertyAddress}`,
    `Defensible As-Is Range: ${fmtUsd(params.asIsLow)} – ${fmtUsd(params.asIsHigh)}`,
    `Target Market Value (As-Is): ${fmtUsd(params.asIsTarget)} (${params.impliedMultiple.toFixed(2)}x Recast SDE)`,
    `Exit-Optimized Potential: ${fmtUsd(params.exitOptimizedTarget)}`,
    `Annual Gross: ${fmtUsd(params.annualGross)} | Recast SDE: ${fmtUsd(params.recastSde)}`,
    `SBA 7(a) Bankability: ${params.sbaStatus} (${Math.round(params.sbaScore)}/100)`,
    params.cleanbiGrade
      ? `CLEANBI Grade: ${params.cleanbiGrade}${
          typeof params.cleanbiScore === 'number' ? ` (${Math.round(params.cleanbiScore)}/100)` : ''
        }`
      : '',
    params.redFlags?.length ? `\nKey Risks:\n- ${params.redFlags.join('\n- ')}` : '',
    params.topMoves?.length ? `\nTop Value-Add Moves:\n- ${params.topMoves.join('\n- ')}` : '',
    '',
    `Open Interactive BOV Calculator: ${base}/laundromat-valuation-calculator`,
    `Confidential Advisory: ${base}/sell`,
    '',
    `— ${params.senderName} (${params.senderEmail})`,
    brandTitle,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function renderCustomBrokerEmail(params: {
  recipientName?: string;
  senderName: string;
  senderEmail: string;
  senderBrand: 'grand_stage_exits' | 'washbizhub';
  subject: string;
  message: string;
  ctaLabel?: string;
  ctaUrl?: string;
  appBaseUrl: string;
}): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const brandTitle =
    params.senderBrand === 'grand_stage_exits'
      ? 'Grand Stage Exits · Commercial Laundry Advisory'
      : 'WashBizHub · Laundromat Intelligence & Advisory';

  const paragraphs = params.message
    .trim()
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const greetingHtml = params.recipientName?.trim()
    ? `<p style="margin:0 0 14px 0;">Hi ${escapeHtml(params.recipientName.trim())},</p>`
    : '';

  const messageHtml = paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;color:#E2E8F0;white-space:pre-wrap;">${escapeHtml(p)}</p>`
    )
    .join('');

  const bodyHtml = `
    ${greetingHtml}
    ${messageHtml}
    <p style="margin:20px 0 0 0;color:#F8FAFC;">
      &mdash; <strong>${escapeHtml(params.senderName)}</strong><br />
      <span style="font-size:12px;color:#94A3B8;">${escapeHtml(brandTitle)} &middot; ${escapeHtml(
        params.senderEmail
      )}</span>
    </p>
  `;

  const safeCtaUrl =
    params.ctaUrl && /^https?:\/\//i.test(params.ctaUrl.trim())
      ? params.ctaUrl.trim()
      : undefined;

  const html = wrapDarkIndustrialHtml({
    eyebrow: brandTitle.toUpperCase(),
    headline: params.subject.trim(),
    bodyHtml,
    ctaLabel: safeCtaUrl ? params.ctaLabel?.trim() || 'View Details' : undefined,
    ctaHref: safeCtaUrl,
    footerNote: `Direct advisory correspondence sent by ${params.senderName} (${params.senderEmail}) via ${brandTitle}.`,
  });

  const text = [
    params.recipientName?.trim() ? `Hi ${params.recipientName.trim()},\n` : '',
    params.message.trim(),
    safeCtaUrl ? `\n${params.ctaLabel?.trim() || 'Link'}: ${safeCtaUrl}` : '',
    '',
    `— ${params.senderName} (${params.senderEmail})`,
    brandTitle,
    base,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject: params.subject.trim(), html, text };
}

export function renderLeaseExpirationReminderEmail(params: {
  milestone: '90d' | '30d';
  recipientRole: 'landlord' | 'broker';
  storeName: string;
  storeAddress: string;
  leaseExpirationDate: string;
  daysRemaining: number;
  monthlyRent: number;
  leaseNotes?: string;
  brokerContactName?: string;
  brokerContactEmail?: string;
  appBaseUrl: string;
}): RenderedEmail {
  const base = normalizeBaseUrl(params.appBaseUrl);
  const isUrgent30 = params.milestone === '30d';
  const isOverdue = params.daysRemaining < 0;
  const senderName = params.brokerContactName?.trim() || 'WashBizHub Portfolio Advisory';
  const senderEmail = params.brokerContactEmail?.trim() || DEFAULT_ADMIN_ALERT_CC;

  const countdownLabel =
    params.daysRemaining < 0
      ? `${Math.abs(params.daysRemaining)} day${Math.abs(params.daysRemaining) === 1 ? '' : 's'} past expiration`
      : params.daysRemaining === 0
        ? 'Expires today'
        : `${params.daysRemaining} day${params.daysRemaining === 1 ? '' : 's'} remaining`;

  const bannerAccentBg = isUrgent30 ? '#2D0F16' : '#261D0B';
  const bannerAccentBorder = isUrgent30 ? '#991B1B' : '#92400E';
  const bannerAccentText = isUrgent30 ? '#FCA5A5' : '#FCD34D';

  if (params.recipientRole === 'landlord') {
    // External landlord notice: strictly exclude private broker leaseNotes!
    const subject = isUrgent30
      ? `[URGENT 30-Day Lease Renewal Notice] ${params.storeName} — Expires ${params.leaseExpirationDate}`
      : `[90-Day Lease Renewal Notice] ${params.storeName} — Expires ${params.leaseExpirationDate}`;

    const rows: Array<{ label: string; value: string; mono?: boolean }> = [
      { label: 'Premises / Store', value: params.storeName },
      { label: 'Property Address', value: params.storeAddress },
      { label: 'Scheduled Expiration', value: params.leaseExpirationDate, mono: true },
      { label: 'Time Remaining', value: countdownLabel, mono: true },
      { label: 'Representative Contact', value: `${senderName} (${senderEmail})` },
    ];

    const bodyHtml = `
      <p style="margin:0 0 14px 0;">Hello Property Management / Landlord Team,</p>
      <div style="margin:0 0 16px 0;padding:14px 16px;background-color:${bannerAccentBg};border:1px solid ${bannerAccentBorder};border-radius:8px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${bannerAccentText};margin-bottom:4px;">
          ${isUrgent30 ? 'Urgent 30-Day Lease Expiration Reminder' : '90-Day Advance Lease Renewal Notice'}
        </div>
        <div style="font-size:13px;color:#F8FAFC;line-height:1.55;">
          ${
            isUrgent30
              ? `The commercial lease for <strong>${escapeHtml(params.storeName)}</strong> is scheduled to expire on <strong>${escapeHtml(params.leaseExpirationDate)}</strong> (${escapeHtml(countdownLabel)}). Please confirm renewal option execution or extension terms as soon as possible.`
              : `This is an advance 90-day courtesy notice that the commercial lease for <strong>${escapeHtml(params.storeName)}</strong> is scheduled to expire on <strong>${escapeHtml(params.leaseExpirationDate)}</strong> (${escapeHtml(countdownLabel)}). We would like to coordinate lease extension and renewal option documentation ahead of the deadline.`
          }
        </div>
      </div>
      ${renderKeyValueRows(rows)}
      <p style="margin:16px 0 0 0;color:#CBD5E1;">
        Please reply directly to this email with your preferred renewal schedule, updated rent/CAM terms, or option exercise paperwork so we can finalize seamlessly.
      </p>
      <p style="margin:18px 0 0 0;color:#F8FAFC;">
        Best regards,<br />
        <strong>${escapeHtml(senderName)}</strong><br />
        <span style="font-size:12px;color:#94A3B8;">${escapeHtml(senderEmail)} &middot; WashBizHub Commercial Portfolio Desk</span>
      </p>
    `;

    const html = wrapDarkIndustrialHtml({
      eyebrow: isUrgent30
        ? '30-DAY URGENT LEASE RENEWAL NOTICE'
        : '90-DAY LEASE RENEWAL REMINDER',
      headline: `${params.storeName} — Lease ${isOverdue ? 'Past Due' : `Expires ${params.leaseExpirationDate}`}`,
      bodyHtml,
      footerNote:
        'Automated commercial lease renewal correspondence sent via WashBizHub Portfolio Operations. Reply directly to reach the tenant representative.',
    });

    const text = [
      'Hello Property Management / Landlord Team,',
      '',
      isUrgent30
        ? `URGENT 30-DAY LEASE RENEWAL NOTICE: ${params.storeName}`
        : `90-DAY LEASE RENEWAL REMINDER: ${params.storeName}`,
      `Property Address: ${params.storeAddress}`,
      `Scheduled Expiration: ${params.leaseExpirationDate} (${countdownLabel})`,
      '',
      'Please reply directly to this email to confirm renewal option execution, extension terms, or next steps.',
      '',
      `— ${senderName} (${senderEmail})`,
    ].join('\n');

    return { subject, html, text };
  }

  // Broker / Operator Internal Alert (includes monthly rent, landlord contact notes, and SBA bankability checklist)
  const subject = isUrgent30
    ? `[ACTION REQUIRED · 30d Lease Alert] ${params.storeName} (${countdownLabel})`
    : `[90-Day Lease Alert] ${params.storeName} — Expiration ${params.leaseExpirationDate}`;

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Store Location', value: params.storeName },
    { label: 'Address', value: params.storeAddress },
    { label: 'Lease Expiration Date', value: params.leaseExpirationDate, mono: true },
    { label: 'Countdown', value: countdownLabel, mono: true },
    { label: 'Current Monthly Rent', value: `${fmtUsd(params.monthlyRent)} / mo`, mono: true },
    { label: 'Trigger Milestone', value: isUrgent30 ? '30-Day Urgent Escalation' : '90-Day Renewal Window' },
  ];

  const notesBlockHtml = params.leaseNotes?.trim()
    ? `<div style="margin:16px 0;padding:14px 16px;background-color:#111D32;border:1px solid #1E3A5F;border-radius:8px;">
         <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#C8A661;margin-bottom:6px;">
           Recorded Landlord Contact &amp; Escalation Notes
         </div>
         <p style="margin:0;font-size:13px;color:#E2E8F0;line-height:1.55;white-space:pre-wrap;">${escapeHtml(
           params.leaseNotes.trim()
         )}</p>
       </div>`
    : `<div style="margin:16px 0;padding:12px 14px;background-color:#1E293B;border:1px solid #334155;border-radius:8px;font-size:12px;color:#CBD5E1;">
         No landlord contact or renewal terms recorded yet. Add landlord email &amp; option deadlines inside My Stores &rarr; Edit Location.
       </div>`;

  const bodyHtml = `
    <div style="margin:0 0 16px 0;padding:14px 16px;background-color:${bannerAccentBg};border:1px solid ${bannerAccentBorder};border-radius:8px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${bannerAccentText};margin-bottom:4px;">
        ${isUrgent30 ? 'Critical 30-Day Broker & Operator Lease Alert' : '90-Day Portfolio Lease Renewal Alert'}
      </div>
      <div style="font-size:13px;color:#F8FAFC;line-height:1.55;">
        <strong>${escapeHtml(params.storeName)}</strong> has <strong>${escapeHtml(countdownLabel)}</strong> before lease expiration (${escapeHtml(
          params.leaseExpirationDate
        )}). Protect store exit valuation and SBA 7(a) bankability by securing written renewal options (target 10+ total remaining years, &le;3% annual escalators, and assignment rights).
      </div>
    </div>
    ${renderKeyValueRows(rows)}
    ${notesBlockHtml}
    <p style="margin:16px 0 0 0;font-size:13px;color:#CBD5E1;">
      Open your My Stores Calendar View or Email Automation desk to review landlord outreach status and export the Lease Schedule CSV.
    </p>
  `;

  const html = wrapDarkIndustrialHtml({
    eyebrow: isUrgent30 ? 'BROKER DESK · 30-DAY URGENT LEASE ALERT' : 'BROKER DESK · 90-DAY LEASE ALERT',
    headline: `${params.storeName}: ${countdownLabel}`,
    bodyHtml,
    ctaLabel: 'Open My Stores Portfolio',
    ctaHref: `${base}/broker/crm?tab=overview`,
    secondaryCtaLabel: 'Manage Lease Email Alerts →',
    secondaryCtaHref: `${base}/broker/crm?tab=email-automation`,
    footerNote:
      'Automated portfolio lease monitoring alert generated by WashBizHub Email Automation (90-day & 30-day cadence).',
  });

  const text = [
    isUrgent30
      ? `ACTION REQUIRED (30-DAY LEASE ALERT): ${params.storeName}`
      : `90-DAY LEASE RENEWAL ALERT: ${params.storeName}`,
    `Address: ${params.storeAddress}`,
    `Lease Expiration Date: ${params.leaseExpirationDate} (${countdownLabel})`,
    `Current Monthly Rent: ${fmtUsd(params.monthlyRent)}/mo`,
    params.leaseNotes?.trim() ? `\nLandlord & Escalation Notes:\n${params.leaseNotes.trim()}` : '',
    '',
    `Open My Stores: ${base}/broker/crm?tab=overview`,
    `Email Automation Desk: ${base}/broker/crm?tab=email-automation`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}




