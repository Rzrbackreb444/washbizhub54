import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import {
  NATIVE_BUYER_FINANCING_LABELS,
  nativeBuyerIntakeSchema,
  type NativeBuyerIntakeInput,
} from '../../shared/schemas/nativeBuyerIntake.ts';
import {
  recordEmailLogInFirestore,
  recordNativeBuyerIntakeInFirestore,
} from '../firestore-rest.ts';
import {
  dispatchViaResend,
  type EmailDispatchRecord,
} from '../services/emailService.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 15;
export const NATIVE_BUYER_INTAKE_FROM_EMAIL = 'WashBizHub Intake <intake@washbizhub.com>';
export const DEFAULT_BUYER_INTAKE_PRIMARY_EMAIL = 'n.kremers@grandstageexits.com';
export const DEFAULT_BUYER_INTAKE_CC_EMAILS = 'nick@washbizhub.com,rzrbackreb444@gmail.com';
export const DEFAULT_BUYER_INTAKE_EMAIL = DEFAULT_BUYER_INTAKE_PRIMARY_EMAIL;

export interface BuyerIntakeRecipients {
  primaryRecipient: string;
  secondaryRecipients: string[];
}

export interface NativeBuyerIntakeRouterDeps {
  saveBuyerIntake?: (params: {
    inquiryId: string;
    inquiry: NativeBuyerIntakeInput;
  }) => Promise<{ ok: boolean; docId: string; error?: string }>;
  sendIntakeEmail?: (params: {
    inquiryId: string;
    inquiry: NativeBuyerIntakeInput;
    toEmail: string;
    ccEmails: string[];
    fromEmail: string;
    appBaseUrl: string;
  }) => Promise<EmailDispatchRecord>;
  recordEmailLog?: (log: EmailDispatchRecord) => Promise<{ ok: boolean; error?: string }>;
  resolveAppBaseUrl?: (req: Request) => string;
  resolveRecipientEmail?: () => string;
  resolveRecipients?: () => BuyerIntakeRecipients;
  rateLimitMax?: number;
}

function escapeEmailHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function defaultResolveBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const proto =
    (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() ||
    req.protocol ||
    'http';
  const host =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    'localhost:3000';
  return `${proto}://${host}`;
}

export function resolveBuyerIntakeRecipients(
  env: NodeJS.ProcessEnv = process.env
): BuyerIntakeRecipients {
  const rawPrimary = (
    env.BUYER_INTAKE_PRIMARY_EMAIL ||
    env.BUYER_INTAKE_EMAIL ||
    DEFAULT_BUYER_INTAKE_PRIMARY_EMAIL
  ).trim();
  const primaryRecipient = rawPrimary.includes('@')
    ? rawPrimary
    : DEFAULT_BUYER_INTAKE_PRIMARY_EMAIL;

  const rawCc = env.BUYER_INTAKE_CC_EMAILS ?? DEFAULT_BUYER_INTAKE_CC_EMAILS;
  const secondaryRecipients = Array.from(
    new Set(
      rawCc
        .split(',')
        .map((e) => e.trim())
        .filter(
          (e) =>
            Boolean(e) &&
            e.includes('@') &&
            e.toLowerCase() !== primaryRecipient.toLowerCase()
        )
    )
  );

  return { primaryRecipient, secondaryRecipients };
}

function formatUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export function renderNativeBuyerIntakeEmail(params: {
  inquiryId: string;
  inquiry: NativeBuyerIntakeInput;
  appBaseUrl: string;
  primaryRecipient?: string;
  secondaryRecipients?: string[];
}): { subject: string; html: string; text: string } {
  const { inquiryId, inquiry, appBaseUrl } = params;
  const primaryRecipient = params.primaryRecipient || DEFAULT_BUYER_INTAKE_PRIMARY_EMAIL;
  const secondaryRecipients = params.secondaryRecipients ?? [];
  const financingLabel = NATIVE_BUYER_FINANCING_LABELS[inquiry.financingType];
  const budgetStr = inquiry.budgetRange || formatUsd(inquiry.targetBudget);
  const sourceRoute = inquiry.sourceRoute?.trim() || '/buy';
  const ccDisplay = secondaryRecipients.join(', ');
  const subject = `Buyer Intake: ${inquiry.fullName} — ${inquiry.targetMarket} (${budgetStr})`;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <div style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
    <div style="background:#0A1628;padding:20px 24px;border-bottom:3px solid #C8A661;">
      <div style="color:#C8A661;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">WashBizHub · Grand Stage Exits Confidential Buyer Intake</div>
      <h1 style="margin:6px 0 0;color:#FFFFFF;font-size:20px;line-height:1.3;">New Laundromat Buyer Mandate</h1>
      <div style="margin-top:6px;color:#CBD5E1;font-size:13px;">Inquiry ID: <code style="color:#E5C989;">${escapeEmailHtml(inquiryId)}</code></div>
    </div>
    <div style="padding:24px;">
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;width:36%;">Primary Desk</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(primaryRecipient)}</td></tr>
        ${
          ccDisplay
            ? `<tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">CC Copies</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(ccDisplay)}</td></tr>`
            : ''
        }
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Full Name</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.fullName)}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Email</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${inquiry.email ? `<a href="mailto:${escapeEmailHtml(inquiry.email)}" style="color:#0A1628;">${escapeEmailHtml(inquiry.email)}</a>` : 'Not provided (contact by phone)'}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Phone</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.phone || 'Not provided')}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Target Market</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.targetMarket)}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Target Budget</td><td style="padding:8px 12px;font-weight:700;color:#0F766E;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(budgetStr)}</td></tr>
        ${
          inquiry.cashDownAvailable
            ? `<tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Cash Down Available</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.cashDownAvailable)}</td></tr>`
            : ''
        }
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Financing Type</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(financingLabel)}</td></tr>
        ${
          inquiry.timeline
            ? `<tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Timeline</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.timeline)}</td></tr>`
            : ''
        }
        ${
          inquiry.storeExperience
            ? `<tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Store Experience</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.storeExperience)}</td></tr>`
            : ''
        }
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Source Route</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;"><code>${escapeEmailHtml(sourceRoute)}</code></td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Confidentiality Ack</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">Confirmed (Grand Stage Exits NDA policy)</td></tr>
      </table>
      ${
        inquiry.notes
          ? `<div style="margin-top:16px;padding:14px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;">
        <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">Buyer Acquisition Notes</div>
        <div style="font-size:13px;line-height:1.55;white-space:pre-line;color:#0F172A;">${escapeEmailHtml(inquiry.notes)}</div>
      </div>`
          : ''
      }
      <p style="margin-top:20px;font-size:12px;color:#64748B;">
        Reply directly to this email to reach ${escapeEmailHtml(inquiry.fullName)}. View saved buyer mandates inside <a href="${escapeEmailHtml(appBaseUrl)}/broker" style="color:#0A1628;">${escapeEmailHtml(appBaseUrl)}/broker</a>.
      </p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `Inquiry ID: ${inquiryId}`,
    `Primary Desk: ${primaryRecipient}`,
    `CC Copies: ${ccDisplay}`,
    `Name: ${inquiry.fullName}`,
    `Email: ${inquiry.email || 'Not provided'}`,
    `Phone: ${inquiry.phone || 'Not provided'}`,
    `Market: ${inquiry.targetMarket}`,
    `Budget: ${budgetStr}`,
    ...(inquiry.cashDownAvailable ? [`Cash Down: ${inquiry.cashDownAvailable}`] : []),
    `Financing: ${inquiry.financingType}`,
    ...(inquiry.timeline ? [`Timeline: ${inquiry.timeline}`] : []),
    ...(inquiry.storeExperience ? [`Experience: ${inquiry.storeExperience}`] : []),
    `Source: ${sourceRoute}`,
    `Notes: ${inquiry.notes || 'None'}`,
  ].join('\n');

  return { subject, html, text };
}

async function defaultSendIntakeEmail(params: {
  inquiryId: string;
  inquiry: NativeBuyerIntakeInput;
  toEmail: string;
  ccEmails: string[];
  fromEmail: string;
  appBaseUrl: string;
}): Promise<EmailDispatchRecord> {
  const rendered = renderNativeBuyerIntakeEmail({
    inquiryId: params.inquiryId,
    inquiry: params.inquiry,
    appBaseUrl: params.appBaseUrl,
    primaryRecipient: params.toEmail,
    secondaryRecipients: params.ccEmails,
  });

  return dispatchViaResend({
    templateKey: 'buyer_intake_admin_alert',
    inquiryId: params.inquiryId,
    to: [params.toEmail],
    cc: params.ccEmails,
    fromEmailOverride: params.fromEmail,
    ...(params.inquiry.email ? { replyTo: params.inquiry.email } : {}),
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    metadataSummary: `Buyer Intake (${params.inquiry.targetMarket}) | ${
      params.inquiry.budgetRange || formatUsd(params.inquiry.targetBudget)
    } | ${params.inquiry.financingType} | ${params.inquiryId}`,
  });
}

/**
 * Native Confidential Buyer Intake Router.
 * Mounted at `/api/intake/buyer` (handles `POST /`).
 *
 * Flow:
 * 1. IP rate limit check
 * 2. Silent honeypot (`website`) check -> 200 `{ ok: true }`
 * 3. Shared Zod schema validation -> 400 on failure
 * 4. Persist inquiry FIRST to Firestore `buyer_mandates` with status `new` & server timestamp
 * 5. Dispatch Resend email to BUYER_INTAKE_PRIMARY_EMAIL (default n.kremers@grandstageexits.com)
 *    with CC to BUYER_INTAKE_CC_EMAILS (default nick@washbizhub.com,rzrbackreb444@gmail.com)
 *    and replyTo: data.email
 * 6. Log delivery record to Firestore `email_logs`; on Resend failure return 502 with `delivery-failed`
 */
export function createNativeBuyerIntakeRouter(
  deps: NativeBuyerIntakeRouterDeps = {}
): Router {
  const router = express.Router();
  const buckets = new Map<string, RateBucket>();
  const maxRequests = deps.rateLimitMax ?? RATE_MAX_REQUESTS;
  const saveBuyerIntake = deps.saveBuyerIntake ?? recordNativeBuyerIntakeInFirestore;
  const sendIntakeEmail = deps.sendIntakeEmail ?? defaultSendIntakeEmail;
  const recordEmailLog = deps.recordEmailLog ?? recordEmailLogInFirestore;
  const resolveBaseUrl = deps.resolveAppBaseUrl ?? defaultResolveBaseUrl;
  const resolveRecipients =
    deps.resolveRecipients ??
    (() => {
      const defaults = resolveBuyerIntakeRecipients();
      if (deps.resolveRecipientEmail) {
        const primaryRecipient = deps.resolveRecipientEmail();
        return {
          primaryRecipient,
          secondaryRecipients: defaults.secondaryRecipients.filter(
            (e) => e.toLowerCase() !== primaryRecipient.toLowerCase()
          ),
        };
      }
      return defaults;
    });

  router.post('/', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const existing = buckets.get(ip);
    if (!existing || existing.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    } else if (existing.count >= maxRequests) {
      res.status(429).json({
        ok: false,
        error:
          'Too many buyer intake requests submitted from this connection. Please wait a few minutes or email nick@washbizhub.com.',
      });
      return;
    } else {
      existing.count += 1;
    }

    // Silent anti-bot honeypot check before strict validation
    const rawBody =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    if (typeof rawBody.website === 'string' && rawBody.website.trim().length > 0) {
      res.status(200).json({ ok: true });
      return;
    }

    const parsed = nativeBuyerIntakeSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        ok: false,
        error: firstIssue?.message || 'Please complete all required buyer intake fields.',
        fieldErrors: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const inquiry = parsed.data;
    const inquiryId = `byr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const appBaseUrl = resolveBaseUrl(req);
    const { primaryRecipient, secondaryRecipients } = resolveRecipients();

    try {
      // 1. Atomic DB persistence FIRST with status "new" and server timestamp
      const saved = await saveBuyerIntake({ inquiryId, inquiry });
      if (!saved.ok) {
        res.status(502).json({
          ok: false,
          deliveryStatus: 'persistence-failed',
          error:
            saved.error ||
            'Could not persist your buyer intake right now. Please retry or email nick@washbizhub.com.',
        });
        return;
      }

      const persistedId = saved.docId || inquiryId;

      // 2. Dispatch notification via Resend
      const emailLog = await sendIntakeEmail({
        inquiryId: persistedId,
        inquiry,
        toEmail: primaryRecipient,
        ccEmails: secondaryRecipients,
        fromEmail: NATIVE_BUYER_INTAKE_FROM_EMAIL,
        appBaseUrl,
      });

      // 3. Log delivery result to existing `email_logs` collection
      const logRecord: EmailDispatchRecord = {
        ...emailLog,
        inquiryId: persistedId,
      };
      await recordEmailLog(logRecord).catch((logErr) => {
        console.warn(
          '[POST /api/intake/buyer email_logs WARN]',
          logErr instanceof Error ? logErr.message : logErr
        );
      });

      // 4. On Resend failure, mark delivery-failed and return 502 (never silently swallow)
      if (emailLog.status !== 'sent') {
        res.status(502).json({
          ok: false,
          inquiryId: persistedId,
          status: 'new',
          deliveryStatus: 'delivery-failed',
          error:
            emailLog.errorMessage ||
            'Your buyer mandate was saved, but alert email delivery failed. Please retry or email nick@washbizhub.com.',
        });
        return;
      }

      res.status(201).json({
        ok: true,
        inquiryId: persistedId,
        status: 'new',
        deliveryStatus: 'sent',
        message: `Confidential buyer mandate logged for ${inquiry.fullName}. Nick Kremers will reach out directly as matching stores qualify.`,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unexpected error processing buyer intake. Please email nick@washbizhub.com.';
      console.error('[POST /api/intake/buyer FAIL]', message);
      res.status(502).json({
        ok: false,
        deliveryStatus: 'delivery-failed',
        error: message,
      });
    }
  });

  return router;
}
