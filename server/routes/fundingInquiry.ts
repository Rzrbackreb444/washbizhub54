import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import {
  fundingInquirySchema,
  type FundingInquiryInput,
} from '../../shared/schemas/fundingInquiry.ts';
import {
  recordEmailLogInFirestore,
  recordFundingInquiryInFirestore,
} from '../firestore-rest.ts';
import {
  dispatchViaResend,
  getAdminAlertRecipients,
  renderFundingInquiryAdminAlert,
  type EmailDispatchRecord,
} from '../services/emailService.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;

export interface FundingInquiryRouterDeps {
  saveInquiry?: (params: {
    inquiryId: string;
    inquiry: FundingInquiryInput;
    emailLog?: EmailDispatchRecord;
  }) => Promise<{ ok: boolean; docId: string; error?: string }>;
  sendAdminEmail?: (params: {
    inquiryId: string;
    inquiry: FundingInquiryInput;
    appBaseUrl: string;
  }) => Promise<EmailDispatchRecord>;
  recordEmailLog?: (log: EmailDispatchRecord) => Promise<{ ok: boolean; error?: string }>;
  resolveAppBaseUrl?: (req: Request) => string;
  rateLimitMax?: number;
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

async function defaultSendAdminEmail(params: {
  inquiryId: string;
  inquiry: FundingInquiryInput;
  appBaseUrl: string;
}): Promise<EmailDispatchRecord> {
  const rendered = renderFundingInquiryAdminAlert(
    {
      inquiryId: params.inquiryId,
      partnerTag: params.inquiry.partnerTag,
      name: params.inquiry.name,
      email: params.inquiry.email,
      phone: params.inquiry.phone,
      targetAmount: params.inquiry.targetAmount,
      purpose: params.inquiry.purpose,
      creditTier: params.inquiry.creditTier,
      notes: params.inquiry.notes,
      propertyLabel: params.inquiry.propertyLabel,
      activeAskingPrice: params.inquiry.activeAskingPrice,
      activeMaxSbaLoan: params.inquiry.activeMaxSbaLoan,
      activeRetoolCapex: params.inquiry.activeRetoolCapex,
    },
    params.appBaseUrl
  );
  const { to, cc } = getAdminAlertRecipients();
  return dispatchViaResend({
    templateKey: 'funding_inquiry_admin_alert',
    inquiryId: params.inquiryId,
    to,
    cc,
    replyTo: params.inquiry.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    metadataSummary: `Funding Hub (${params.inquiry.partnerTag}) | $${Math.round(
      params.inquiry.targetAmount
    ).toLocaleString('en-US')} ${params.inquiry.purpose} | ${params.inquiryId}`,
  });
}

/**
 * Commercial Funding & Equipment Hub inquiry router.
 * Mounted at `/api/funding/inquiry` (handles `POST /`).
 *
 * Validates strictly via Zod (`fundingInquirySchema`), persists FIRST to Firestore
 * `fundingInquiries`, then dispatches a Resend alert to n.kremers@grandstageexits.com
 * (CC nick@washbizhub.com, rzrbackreb444@gmail.com; env-overridable), and logs
 * delivery status to `email_logs`.
 */
export function createFundingInquiryRouter(deps: FundingInquiryRouterDeps = {}): Router {
  const router = express.Router();
  const buckets = new Map<string, RateBucket>();
  const maxRequests = deps.rateLimitMax ?? RATE_MAX_REQUESTS;
  const saveInquiry = deps.saveInquiry ?? recordFundingInquiryInFirestore;
  const sendAdminEmail = deps.sendAdminEmail ?? defaultSendAdminEmail;
  const recordEmailLog = deps.recordEmailLog ?? recordEmailLogInFirestore;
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
        error: 'Too many funding inquiries submitted from this connection. Please wait a few minutes.',
      });
      return;
    } else {
      existing.count += 1;
    }

    const parsed = fundingInquirySchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        ok: false,
        error: firstIssue?.message || 'Invalid funding inquiry fields.',
        fieldErrors: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const inquiry = parsed.data;
    const inquiryId = `fnd-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const appBaseUrl = resolveBaseUrl(req);

    try {
      // 1. Persist lead FIRST to Firestore `fundingInquiries` so no inquiry is ever lost
      const saved = await saveInquiry({
        inquiryId,
        inquiry,
      });

      if (!saved.ok) {
        res.status(502).json({
          ok: false,
          error:
            saved.error ||
            'Could not save your funding inquiry to our underwriting queue. Please retry or email nick@washbizhub.com.',
        });
        return;
      }

      const persistedId = saved.docId || inquiryId;

      // 2. Dispatch Resend notification (primary n.kremers@grandstageexits.com + CC)
      const emailLog = await sendAdminEmail({
        inquiryId: persistedId,
        inquiry,
        appBaseUrl,
      });

      // 3. Record delivery status in `email_logs`
      await recordEmailLog({
        ...emailLog,
        inquiryId: persistedId,
      }).catch((logErr) => {
        console.warn(
          '[POST /api/funding/inquiry email_logs WARN]',
          logErr instanceof Error ? logErr.message : logErr
        );
      });

      res.status(201).json({
        ok: true,
        inquiryId: persistedId,
        partnerTag: inquiry.partnerTag,
        emailStatus: emailLog.status,
        message: `Your ${inquiry.partnerTag} inquiry has been logged and routed to Nicholas Kremers for direct lender introduction.`,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to submit funding inquiry. Please retry or email nick@washbizhub.com.';
      console.error('[POST /api/funding/inquiry FAIL]', message);
      res.status(502).json({
        ok: false,
        error: message,
      });
    }
  });

  return router;
}
