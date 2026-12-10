import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import {
  dispatchViaResend,
  renderBovClientReportEmail,
  renderCustomBrokerEmail,
  type EmailLogRecord,
} from '../services/emailService.ts';

const emailAddressSchema = z.string().trim().email('Enter a valid email address.').max(160);

const sendBovReportSchema = z.object({
  to: z
    .array(emailAddressSchema)
    .min(1, 'Enter at least one recipient email address.')
    .max(10, 'Maximum 10 recipients per dispatch.'),
  cc: z.array(emailAddressSchema).max(5, 'Maximum 5 CC recipients.').optional().default([]),
  recipientName: z.string().trim().max(120).optional().default(''),
  subject: z.string().trim().max(200).optional().default(''),
  personalNote: z.string().trim().max(3000).optional().default(''),
  senderBrand: z.enum(['grand_stage_exits', 'washbizhub']).optional().default('grand_stage_exits'),
  ccSelf: z.boolean().optional().default(true),
  bovSummary: z.object({
    propertyAddress: z.string().trim().min(2).max(220),
    asIsLow: z.coerce.number().min(0).max(500_000_000),
    asIsTarget: z.coerce.number().min(0).max(500_000_000),
    asIsHigh: z.coerce.number().min(0).max(500_000_000),
    exitOptimizedTarget: z.coerce.number().min(0).max(500_000_000),
    impliedMultiple: z.coerce.number().min(0).max(25),
    recastSde: z.coerce.number().min(0).max(100_000_000),
    annualGross: z.coerce.number().min(0).max(500_000_000),
    sbaStatus: z.string().trim().min(1).max(80),
    sbaScore: z.coerce.number().min(0).max(100),
    cleanbiGrade: z.string().trim().max(16).optional(),
    cleanbiScore: z.coerce.number().min(0).max(100).optional(),
    redFlags: z.array(z.string().trim().max(240)).max(8).optional().default([]),
    topMoves: z.array(z.string().trim().max(240)).max(6).optional().default([]),
    verifiedSignalsSummary: z.string().trim().max(400).optional().default(''),
  }),
});

const sendCustomEmailSchema = z.object({
  to: z
    .array(emailAddressSchema)
    .min(1, 'Enter at least one recipient email address.')
    .max(10, 'Maximum 10 recipients per dispatch.'),
  cc: z.array(emailAddressSchema).max(5, 'Maximum 5 CC recipients.').optional().default([]),
  recipientName: z.string().trim().max(120).optional().default(''),
  subject: z.string().trim().min(1, 'Subject is required.').max(200),
  message: z.string().trim().min(1, 'Message body is required.').max(10_000),
  senderBrand: z.enum(['grand_stage_exits', 'washbizhub']).optional().default('grand_stage_exits'),
  ctaLabel: z.string().trim().max(80).optional().default(''),
  ctaUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .default('')
    .refine((v) => !v || /^https?:\/\//i.test(v), {
      message: 'CTA URL must start with https:// or http://.',
    }),
  ccSelf: z.boolean().optional().default(true),
});

export interface AuthenticatedSenderActor {
  email: string;
  name: string;
  role: 'master' | 'verified_user' | 'admin';
}

export interface OutboundEmailRouterDeps {
  verifySenderAccess: (
    req: Request
  ) => Promise<
    | { ok: true; actor: AuthenticatedSenderActor }
    | { ok: false; status: number; error: string }
  >;
  sendEmailFn?: typeof dispatchViaResend;
  checkRateLimit?: (key: string, limit?: number, scope?: string) => Promise<boolean>;
}

const MAX_RECENT_HISTORY = 100;

function resolveAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const proto =
    (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
    req.get('host') ||
    'localhost:3000';
  return `${proto}://${host}`;
}

export function createOutboundEmailRouter(deps: OutboundEmailRouterDeps): Router {
  const router = express.Router();
  const sendEmail = deps.sendEmailFn ?? dispatchViaResend;
  const recentHistory: Array<EmailLogRecord & { sentByEmail: string; sentByRole: string }> = [];

  function pushHistory(log: EmailLogRecord, actor: AuthenticatedSenderActor) {
    recentHistory.unshift({
      ...log,
      sentByEmail: actor.email,
      sentByRole: actor.role,
    });
    if (recentHistory.length > MAX_RECENT_HISTORY) {
      recentHistory.length = MAX_RECENT_HISTORY;
    }
  }

  // POST /api/email/send-bov — Send a formatted BOV Valuation Report to ANY email recipient(s)
  router.post('/send-bov', async (req: Request, res: Response) => {
    const authCheck = await deps.verifySenderAccess(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }

    if (deps.checkRateLimit) {
      const allowed = await deps.checkRateLimit(
        `sender:${authCheck.actor.email.toLowerCase()}`,
        30,
        'outbound_bov_email'
      );
      if (!allowed) {
        res.status(429).json({
          ok: false,
          error: 'Outbound email rate limit reached (30/15m). Wait a few minutes before sending again.',
        });
        return;
      }
    }

    const parsed = sendBovReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Check recipient email addresses and BOV details.',
      });
      return;
    }

    const data = parsed.data;
    const ccList = [...data.cc];
    if (data.ccSelf && authCheck.actor.email) {
      ccList.push(authCheck.actor.email);
    }

    const rendered = renderBovClientReportEmail({
      recipientName: data.recipientName,
      senderName: authCheck.actor.name,
      senderEmail: authCheck.actor.email,
      senderBrand: data.senderBrand,
      subject: data.subject,
      personalNote: data.personalNote,
      propertyAddress: data.bovSummary.propertyAddress,
      asIsLow: data.bovSummary.asIsLow,
      asIsTarget: data.bovSummary.asIsTarget,
      asIsHigh: data.bovSummary.asIsHigh,
      exitOptimizedTarget: data.bovSummary.exitOptimizedTarget,
      impliedMultiple: data.bovSummary.impliedMultiple,
      recastSde: data.bovSummary.recastSde,
      annualGross: data.bovSummary.annualGross,
      sbaStatus: data.bovSummary.sbaStatus,
      sbaScore: data.bovSummary.sbaScore,
      cleanbiGrade: data.bovSummary.cleanbiGrade,
      cleanbiScore: data.bovSummary.cleanbiScore,
      redFlags: data.bovSummary.redFlags,
      topMoves: data.bovSummary.topMoves,
      verifiedSignalsSummary: data.bovSummary.verifiedSignalsSummary,
      appBaseUrl: resolveAppBaseUrl(req),
    });

    const log = await sendEmail({
      templateKey: 'bov_client_report',
      to: data.to,
      cc: ccList,
      replyTo: authCheck.actor.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      metadataSummary: `BOV sent by ${authCheck.actor.email} (${authCheck.actor.role}) | ${data.bovSummary.propertyAddress.slice(0, 80)}`,
    });

    pushHistory(log, authCheck.actor);

    const ok = log.status === 'sent';
    res.status(ok ? 200 : log.httpStatus || 502).json({
      ok,
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      log,
      error: ok ? undefined : log.errorMessage,
    });
  });

  // POST /api/email/send-custom — Send a custom branded email to ANY recipient(s)
  router.post('/send-custom', async (req: Request, res: Response) => {
    const authCheck = await deps.verifySenderAccess(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }

    if (deps.checkRateLimit) {
      const allowed = await deps.checkRateLimit(
        `sender:${authCheck.actor.email.toLowerCase()}`,
        30,
        'outbound_custom_email'
      );
      if (!allowed) {
        res.status(429).json({
          ok: false,
          error: 'Outbound email rate limit reached (30/15m). Wait a few minutes before sending again.',
        });
        return;
      }
    }

    const parsed = sendCustomEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Check recipient email, subject, and message.',
      });
      return;
    }

    const data = parsed.data;
    const ccList = [...data.cc];
    if (data.ccSelf && authCheck.actor.email) {
      ccList.push(authCheck.actor.email);
    }

    const rendered = renderCustomBrokerEmail({
      recipientName: data.recipientName,
      senderName: authCheck.actor.name,
      senderEmail: authCheck.actor.email,
      senderBrand: data.senderBrand,
      subject: data.subject,
      message: data.message,
      ctaLabel: data.ctaLabel || undefined,
      ctaUrl: data.ctaUrl || undefined,
      appBaseUrl: resolveAppBaseUrl(req),
    });

    const log = await sendEmail({
      templateKey: 'custom_broker_outreach',
      to: data.to,
      cc: ccList,
      replyTo: authCheck.actor.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      metadataSummary: `Custom send by ${authCheck.actor.email} (${authCheck.actor.role})`,
    });

    pushHistory(log, authCheck.actor);

    const ok = log.status === 'sent';
    res.status(ok ? 200 : log.httpStatus || 502).json({
      ok,
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      log,
      error: ok ? undefined : log.errorMessage,
    });
  });

  // GET /api/email/sent-history — View recent outbound dispatches (for Master & Verified Users)
  router.get('/sent-history', async (req: Request, res: Response) => {
    const authCheck = await deps.verifySenderAccess(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }
    res.status(200).json({
      ok: true,
      history: recentHistory,
    });
  });

  return router;
}
