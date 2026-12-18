import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import {
  sponsorshipInquirySchema,
  type SponsorshipInquiryInput,
} from '../../shared/schemas/sponsorshipInquiry.ts';
import { SPONSORSHIP_TERM_DISCOUNTS } from '../../src/config/sponsorship-packages.ts';
import { recordActivityAlertInFirestore } from '../firestore-rest.ts';
import {
  dispatchViaResend,
  getAdminAlertRecipients,
  type EmailDispatchRecord,
} from '../services/emailService.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 15;

export interface SponsorshipInquiryRouterDeps {
  saveInquiry?: (params: {
    inquiryId: string;
    inquiry: SponsorshipInquiryInput;
    emailLog?: EmailDispatchRecord;
  }) => Promise<{ ok: boolean; docId: string; error?: string }>;
  sendAdminEmail?: (params: {
    inquiryId: string;
    inquiry: SponsorshipInquiryInput;
    appBaseUrl: string;
  }) => Promise<EmailDispatchRecord>;
  sendAdvertiserReceipt?: (params: {
    inquiryId: string;
    inquiry: SponsorshipInquiryInput;
    appBaseUrl: string;
  }) => Promise<EmailDispatchRecord>;
  resolveAppBaseUrl?: (req: Request) => string;
  rateLimitMax?: number;
}

export function escapeEmailHtml(value: string): string {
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

function formatUsd(val: number): string {
  return `$${Math.round(val).toLocaleString('en-US')}`;
}

export function renderSponsorshipAdminAlertEmail(params: {
  inquiryId: string;
  inquiry: SponsorshipInquiryInput;
  appBaseUrl: string;
}): { subject: string; html: string; text: string } {
  const { inquiryId, inquiry, appBaseUrl } = params;
  const networkLabel =
    inquiry.networkScope === 'full_network_117k'
      ? 'Full 3-Group Network (117,000+ Members)'
      : 'Flagship Group Only (84,000+ Members)';
  const termLabel = SPONSORSHIP_TERM_DISCOUNTS[inquiry.termMonths].label;
  const monthlyStr = formatUsd(inquiry.estimatedMonthlyUsd);
  const totalStr = formatUsd(inquiry.estimatedContractTotalUsd);

  const subject = `[Facebook Sponsorship] ${inquiry.companyName} — ${monthlyStr}/mo (${termLabel})`;

  const safeWebsiteRow = inquiry.websiteUrl
    ? `<tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Website</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;"><a href="${escapeEmailHtml(inquiry.websiteUrl)}" style="color:#0A1628;">${escapeEmailHtml(inquiry.websiteUrl)}</a></td></tr>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <div style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
    <div style="background:#0A1628;padding:20px 24px;border-bottom:3px solid #C8A661;">
      <div style="color:#C8A661;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">WashBizHub Media &amp; Sponsorship Desk</div>
      <h1 style="margin:6px 0 0;color:#FFFFFF;font-size:20px;line-height:1.3;">New Facebook Group Sponsorship Request</h1>
      <div style="margin-top:6px;color:#CBD5E1;font-size:13px;">Reference: <code style="color:#E5C989;">${escapeEmailHtml(inquiryId)}</code></div>
    </div>
    <div style="padding:24px;">
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;width:36%;">Company / Brand</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.companyName)}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Contact</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.contactName)}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Email</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;"><a href="mailto:${escapeEmailHtml(inquiry.email)}" style="color:#0A1628;">${escapeEmailHtml(inquiry.email)}</a></td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Phone</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.phone || 'Not provided')}</td></tr>
        ${safeWebsiteRow}
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Vendor Category</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(inquiry.category)}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Network Scope</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(networkLabel)}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Term &amp; Start</td><td style="padding:8px 12px;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(termLabel)} · ${escapeEmailHtml(inquiry.targetStartWindow)}</td></tr>
        <tr><td style="padding:8px 12px;color:#64748B;font-weight:600;border-bottom:1px solid #E2E8F0;">Est. Monthly / Total</td><td style="padding:8px 12px;font-weight:700;color:#0F766E;border-bottom:1px solid #E2E8F0;">${escapeEmailHtml(monthlyStr)}/mo (${escapeEmailHtml(totalStr)} total)</td></tr>
      </table>
      <div style="margin-top:18px;padding:14px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;">
        <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">Selected Placements / Package Summary</div>
        <div style="font-size:13px;line-height:1.55;white-space:pre-line;color:#0F172A;">${escapeEmailHtml(inquiry.packageSummary)}</div>
      </div>
      ${
        inquiry.notes
          ? `<div style="margin-top:14px;padding:14px 16px;background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;">
        <div style="font-size:12px;font-weight:700;color:#92400E;margin-bottom:6px;">Advertiser Notes / Campaign Goals</div>
        <div style="font-size:13px;line-height:1.55;white-space:pre-line;color:#0F172A;">${escapeEmailHtml(inquiry.notes)}</div>
      </div>`
          : ''
      }
      <p style="margin-top:20px;font-size:12px;color:#64748B;">
        Reply directly to this email to respond to ${escapeEmailHtml(inquiry.contactName)} and send a calendar hold or Stripe invoice. Rate card live at <a href="${escapeEmailHtml(appBaseUrl)}/advertise" style="color:#0A1628;">${escapeEmailHtml(appBaseUrl)}/advertise</a>.
      </p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    'NEW FACEBOOK GROUP SPONSORSHIP INQUIRY',
    `Reference: ${inquiryId}`,
    `Company: ${inquiry.companyName}`,
    `Contact: ${inquiry.contactName}`,
    `Email: ${inquiry.email}`,
    `Phone: ${inquiry.phone || 'Not provided'}`,
    inquiry.websiteUrl ? `Website: ${inquiry.websiteUrl}` : '',
    `Category: ${inquiry.category}`,
    `Network: ${networkLabel}`,
    `Term: ${termLabel} | Target Start: ${inquiry.targetStartWindow}`,
    `Estimated Investment: ${monthlyStr}/mo (${totalStr} total)`,
    '',
    'Package Summary:',
    inquiry.packageSummary,
    inquiry.notes ? `\nCampaign Notes:\n${inquiry.notes}` : '',
    `\nMedia Kit: ${appBaseUrl}/advertise`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, html, text };
}

export function renderSponsorshipAdvertiserReceiptEmail(params: {
  inquiryId: string;
  inquiry: SponsorshipInquiryInput;
  appBaseUrl: string;
}): { subject: string; html: string; text: string } {
  const { inquiryId, inquiry, appBaseUrl } = params;
  const monthlyStr = formatUsd(inquiry.estimatedMonthlyUsd);
  const totalStr = formatUsd(inquiry.estimatedContractTotalUsd);
  const termLabel = SPONSORSHIP_TERM_DISCOUNTS[inquiry.termMonths].label;

  const subject = `WashBizHub Sponsorship Request Received (${inquiryId})`;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <div style="max-width:620px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
    <div style="background:#0A1628;padding:20px 24px;border-bottom:3px solid #C8A661;">
      <div style="color:#C8A661;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">WashBizHub · 117,000+ Member Facebook Network</div>
      <h1 style="margin:6px 0 0;color:#FFFFFF;font-size:19px;">We Received Your Sponsorship Inquiry</h1>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      <p style="margin-top:0;">Hi ${escapeEmailHtml(inquiry.contactName)},</p>
      <p>Thanks for reaching out about advertising <strong>${escapeEmailHtml(inquiry.companyName)}</strong> across the WashBizHub Facebook Group network. Nicholas Kremers will confirm open calendar slots and send your booking invoice within <strong>1 business day</strong>.</p>
      <div style="padding:14px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin:16px 0;">
        <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">Request Summary (Ref: ${escapeEmailHtml(inquiryId)})</div>
        <div style="font-size:13px;color:#0F172A;">
          <div><strong>Estimated Rate:</strong> ${escapeEmailHtml(monthlyStr)}/mo (${escapeEmailHtml(totalStr)} for ${escapeEmailHtml(termLabel)})</div>
          <div><strong>Target Start:</strong> ${escapeEmailHtml(inquiry.targetStartWindow)}</div>
          <div style="margin-top:8px;white-space:pre-line;">${escapeEmailHtml(inquiry.packageSummary)}</div>
        </div>
      </div>
      <p style="font-size:13px;color:#475569;"><strong>Quick Creative Prep:</strong> Cover banners should be <strong>1640 × 856 px</strong> (safe zone 1280 × 620 px center) and sponsored posts perform best with 1080 × 1080 px visuals plus a direct tracked landing URL.</p>
      <p style="margin-bottom:0;font-size:13px;color:#475569;">Need to adjust placements or ask about category exclusivity? Just reply to this email or visit <a href="${escapeEmailHtml(appBaseUrl)}/advertise" style="color:#0A1628;">${escapeEmailHtml(appBaseUrl)}/advertise</a>.</p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `Hi ${inquiry.contactName},`,
    '',
    `Thanks for requesting Facebook Group sponsorship dates for ${inquiry.companyName} on WashBizHub (117,000+ member network).`,
    'Nicholas Kremers will confirm calendar availability and send your booking link within 1 business day.',
    '',
    `Reference: ${inquiryId}`,
    `Estimated Rate: ${monthlyStr}/mo (${totalStr} for ${termLabel})`,
    `Target Start: ${inquiry.targetStartWindow}`,
    '',
    'Selected Placements:',
    inquiry.packageSummary,
    '',
    'Creative Specs: Cover images 1640 x 856 px (keep text inside 1280 x 620 px center).',
    `Media Kit: ${appBaseUrl}/advertise`,
  ].join('\n');

  return { subject, html, text };
}

async function defaultSendAdminEmail(params: {
  inquiryId: string;
  inquiry: SponsorshipInquiryInput;
  appBaseUrl: string;
}): Promise<EmailDispatchRecord> {
  const rendered = renderSponsorshipAdminAlertEmail(params);
  const { to, cc } = getAdminAlertRecipients();
  return dispatchViaResend({
    templateKey: 'custom_broker_outreach',
    to,
    cc,
    replyTo: params.inquiry.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    metadataSummary: `FB Sponsorship (${params.inquiry.companyName}) | ${formatUsd(
      params.inquiry.estimatedMonthlyUsd
    )}/mo`,
  });
}

async function defaultSendAdvertiserReceipt(params: {
  inquiryId: string;
  inquiry: SponsorshipInquiryInput;
  appBaseUrl: string;
}): Promise<EmailDispatchRecord> {
  const rendered = renderSponsorshipAdvertiserReceiptEmail(params);
  return dispatchViaResend({
    templateKey: 'custom_broker_outreach',
    to: params.inquiry.email,
    replyTo: 'nick@washbizhub.com',
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    metadataSummary: `FB Sponsorship Receipt (${params.inquiry.companyName})`,
  });
}

async function defaultSaveInquiry(params: {
  inquiryId: string;
  inquiry: SponsorshipInquiryInput;
  emailLog?: EmailDispatchRecord;
}): Promise<{ ok: boolean; docId: string; error?: string }> {
  const summary = `${params.inquiry.companyName} (${params.inquiry.category}) · ${formatUsd(
    params.inquiry.estimatedMonthlyUsd
  )}/mo (${params.inquiry.termMonths}mo) · ${params.inquiry.packageSummary}`.slice(0, 390);

  return recordActivityAlertInFirestore(
    {
      id: params.inquiryId,
      eventType: 'lead_captured',
      title: `FB Sponsorship Inquiry: ${params.inquiry.companyName}`.slice(0, 170),
      summary,
      actorEmail: params.inquiry.email,
      address: params.inquiry.websiteUrl || params.inquiry.targetStartWindow,
      cleanbiGrade: '',
      cleanbiScore: 0,
      amountCents: Math.min(10_000_000, Math.round(params.inquiry.estimatedContractTotalUsd * 100)),
      emailAlertStatus: params.emailLog?.status === 'sent' ? 'sent' : 'failed',
    },
    params.emailLog
  );
}

/**
 * Facebook Group Advertising & Sponsorship booking inquiry router.
 * Mounted at `/api/sponsorship/inquiry` (handles `POST /`).
 */
export function createSponsorshipInquiryRouter(
  deps: SponsorshipInquiryRouterDeps = {}
): Router {
  const router = express.Router();
  const buckets = new Map<string, RateBucket>();
  const maxRequests = deps.rateLimitMax ?? RATE_MAX_REQUESTS;
  const saveInquiry = deps.saveInquiry ?? defaultSaveInquiry;
  const sendAdminEmail = deps.sendAdminEmail ?? defaultSendAdminEmail;
  const sendAdvertiserReceipt = deps.sendAdvertiserReceipt ?? defaultSendAdvertiserReceipt;
  const resolveBaseUrl = deps.resolveAppBaseUrl ?? defaultResolveBaseUrl;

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
          'Too many sponsorship requests submitted from this connection. Please wait a few minutes or email nick@washbizhub.com.',
      });
      return;
    } else {
      existing.count += 1;
    }

    const parsed = sponsorshipInquirySchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        ok: false,
        error: firstIssue?.message || 'Please complete all required sponsorship fields.',
        fieldErrors: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const inquiry = parsed.data;
    const inquiryId = `spn-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const appBaseUrl = resolveBaseUrl(req);

    try {
      const adminEmailLog = await sendAdminEmail({
        inquiryId,
        inquiry,
        appBaseUrl,
      });

      // Fire advertiser receipt best-effort without blocking booking confirmation
      void sendAdvertiserReceipt({ inquiryId, inquiry, appBaseUrl }).catch((err) => {
        console.warn(
          '[POST /api/sponsorship/inquiry receipt WARN]',
          err instanceof Error ? err.message : err
        );
      });

      const saved = await saveInquiry({
        inquiryId,
        inquiry,
        emailLog: adminEmailLog,
      });

      if (!saved.ok && adminEmailLog.status !== 'sent') {
        res.status(502).json({
          ok: false,
          error:
            saved.error ||
            'Could not deliver your sponsorship inquiry right now. Please retry or email nick@washbizhub.com.',
        });
        return;
      }

      res.status(201).json({
        ok: true,
        inquiryId: saved.docId || inquiryId,
        emailStatus: adminEmailLog.status,
        persisted: saved.ok,
        message: `Sponsorship request received for ${inquiry.companyName}. Nicholas Kremers will confirm open dates within 1 business day.`,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to submit sponsorship inquiry. Please email nick@washbizhub.com.';
      console.error('[POST /api/sponsorship/inquiry FAIL]', message);
      res.status(502).json({
        ok: false,
        error: message,
      });
    }
  });

  return router;
}
