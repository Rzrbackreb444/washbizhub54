import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import {
  brokerDealReviewSchema,
  type BrokerDealReviewInput,
} from '../../shared/schemas/brokerDealReview.ts';
import { recordBrokerDealReviewLeadInFirestore } from '../firestore-rest.ts';
import {
  dispatchViaResend,
  getAdminAlertRecipients,
  renderBrokerDealReviewAdminAlert,
  type EmailDispatchRecord,
} from '../services/emailService.ts';
import {
  extractStateCodeFromAddress,
  forwardLeadToGrandStageCrm,
  type GrandStageLeadInput,
  type GrandStageWebhookDispatchResult,
} from '../services/grandStageWebhook.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;

export interface BrokerDealReviewRouterDeps {
  saveLead?: (params: {
    leadId: string;
    lead: BrokerDealReviewInput;
    emailLog?: EmailDispatchRecord;
  }) => Promise<{ ok: boolean; docId: string; error?: string }>;
  sendAdminEmail?: (params: {
    leadId: string;
    lead: BrokerDealReviewInput;
    appBaseUrl: string;
  }) => Promise<EmailDispatchRecord>;
  forwardToCrm?: (input: GrandStageLeadInput) => Promise<GrandStageWebhookDispatchResult>;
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
  leadId: string;
  lead: BrokerDealReviewInput;
  appBaseUrl: string;
}): Promise<EmailDispatchRecord> {
  const rendered = renderBrokerDealReviewAdminAlert(
    {
      leadId: params.leadId,
      name: params.lead.name,
      email: params.lead.email,
      phone: params.lead.phone,
      askingPrice: params.lead.askingPrice,
      address: params.lead.address,
      cleanbiGrade: params.lead.cleanbiGrade,
      cleanbiScore: params.lead.cleanbiScore,
      notes: params.lead.notes,
    },
    params.appBaseUrl
  );
  const { to, cc } = getAdminAlertRecipients();
  return dispatchViaResend({
    templateKey: 'broker_deal_review_alert',
    to,
    cc,
    replyTo: params.lead.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    metadataSummary: `Pre-LOI Deal Review | ${params.lead.address.slice(0, 80)} | $${Math.round(
      params.lead.askingPrice
    ).toLocaleString('en-US')}`,
  });
}

/**
 * Inline Pre-LOI Broker Deal Review & Broker / Elite Desk Inquiry router.
 * Mounted at `/api/broker/deal-review-lead` and `/api/broker/elite-inquiry` (handles `POST /`).
 *
 * Strictly validates via Zod (`brokerDealReviewSchema`), writes to Firestore `brokerLeads`,
 * triggers a Resend email alert to `nick@washbizhub.com`, and forwards structured lead payloads
 * to `GRAND_STAGE_EXITS_CRM_WEBHOOK_URL` when configured.
 */
export function createBrokerDealReviewRouter(
  deps: BrokerDealReviewRouterDeps = {}
): Router {
  const router = express.Router();
  const buckets = new Map<string, RateBucket>();
  const maxRequests = deps.rateLimitMax ?? RATE_MAX_REQUESTS;
  const saveLead = deps.saveLead ?? recordBrokerDealReviewLeadInFirestore;
  const sendAdminEmail = deps.sendAdminEmail ?? defaultSendAdminEmail;
  const forwardToCrm = deps.forwardToCrm ?? forwardLeadToGrandStageCrm;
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
        error: 'Too many deal review requests submitted from this connection. Please wait a few minutes.',
      });
      return;
    } else {
      existing.count += 1;
    }

    const parsed = brokerDealReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        ok: false,
        error: firstIssue?.message || 'Invalid broker deal review request fields.',
        fieldErrors: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const lead = parsed.data;
    const leadId = `bld-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const appBaseUrl = resolveBaseUrl(req);

    try {
      const emailLog = await sendAdminEmail({
        leadId,
        lead,
        appBaseUrl,
      });

      const saved = await saveLead({
        leadId,
        lead,
        emailLog,
      });

      const resolvedTargetState =
        lead.targetState || extractStateCodeFromAddress(lead.address);
      const budgetFormatted =
        lead.askingPrice > 0
          ? `$${Math.round(lead.askingPrice).toLocaleString('en-US')}`
          : 'TBD';

      const grandStageWebhookResult = await forwardToCrm({
        leadType: 'broker_elite_inquiry',
        leadId: saved.ok ? saved.docId : leadId,
        source: lead.source,
        name: lead.name,
        email: lead.email,
        phone: lead.phone,
        targetState: resolvedTargetState,
        budget: budgetFormatted,
        timeline: lead.timeline || 'Pre-LOI / Broker Review',
        cleanbiGrade: lead.cleanbiGrade || '',
        propertyAddress: lead.address,
        metadata: {
          askingPrice: lead.askingPrice,
          cleanbiScore: lead.cleanbiScore,
          notes: lead.notes,
        },
      });

      if (!saved.ok) {
        res.status(502).json({
          ok: false,
          error:
            saved.error ||
            'Could not save your deal review request right now. Please retry or email nick@washbizhub.com.',
        });
        return;
      }

      res.status(201).json({
        ok: true,
        leadId: saved.docId,
        source: lead.source,
        emailStatus: emailLog.status,
        grandStageWebhookResult: {
          status: grandStageWebhookResult.status,
          forwarded: grandStageWebhookResult.forwarded,
          fallbackActive: grandStageWebhookResult.fallbackActive,
        },
        message:
          'Your Pre-LOI Broker Deal Review request has been logged and sent directly to Nicholas Kremers (nick@washbizhub.com).',
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to submit broker deal review request. Please retry or email nick@washbizhub.com.';
      console.error('[POST /api/broker/deal-review-lead FAIL]', message);
      res.status(502).json({
        ok: false,
        error: message,
      });
    }
  });

  return router;
}
