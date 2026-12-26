import { Router, type Request } from 'express';
import {
  GRAND_STAGE_CAN_SPAM_FOOTER,
  GSE_BROKER_EMAIL,
  scoutLeadCreateSchema,
  scoutLeadUpdateSchema,
  scoutOutreachSendSchema,
  scoutTargetsRequestSchema,
  type ScoutTargetsResponse,
} from '../../shared/schemas/dealScout.ts';
import {
  deleteScoutLead,
  listScoutLeads,
  scoutTerritoryTargets,
  updateScoutLead,
  upsertScoutLead,
  type ScoutTerritoryOptions,
} from '../services/dealScoutService.ts';
import {
  dispatchViaResend,
  escapeHtml,
  type EmailLogRecord,
} from '../services/emailService.ts';

export interface VerifyAdminResult {
  authorized: boolean;
  uid?: string;
  email?: string;
  error?: string;
}

export interface DealScoutRouterOptions {
  verifyAdmin: (req: Request) => Promise<VerifyAdminResult>;
  scoutFn?: typeof scoutTerritoryTargets;
  sendEmailFn?: typeof dispatchViaResend;
  onEmailLogged?: (log: EmailLogRecord) => Promise<void> | void;
  /** Max feeling-out emails per admin per hour (default 25) */
  maxOutreachPerHour?: number;
}

function extractAdminFirebaseBearerToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return undefined;
  const token = auth.slice('Bearer '.length).trim();
  // Firebase ID tokens are 3-segment JWTs; OTP session tokens use 'wbh_otp_' prefix
  if (!token || token.startsWith('wbh_otp_')) return undefined;
  return token.split('.').length === 3 ? token : undefined;
}

function renderFeelingOutHtmlEmail(subject: string, plainTextBody: string): string {
  const paragraphs = plainTextBody
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const escapedLines = block
        .split('\n')
        .map((line) => escapeHtml(line))
        .join('<br />');
      return `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.62;color:#1e293b;">${escapedLines}</p>`;
    })
    .join('');

  return `
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="max-width:620px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
      <div style="background-color:#0A1628;border-bottom:3px solid #C8A661;padding:18px 24px;">
        <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#C8A661;font-weight:700;">Grand Stage Exits × WashBizHub</div>
        <div style="font-size:16px;color:#ffffff;font-weight:600;margin-top:4px;">Confidential Owner Market Brief</div>
      </div>
      <div style="padding:24px;">
        ${paragraphs}
      </div>
    </div>
  </body>
</html>`.trim();
}

export function createDealScoutRouter(options: DealScoutRouterOptions): Router {
  const router = Router();
  const scoutFn = options.scoutFn ?? scoutTerritoryTargets;
  const sendEmailFn = options.sendEmailFn ?? dispatchViaResend;
  const maxOutreachPerHour = options.maxOutreachPerHour ?? 25;

  // Per-admin sliding window outreach rate limiter (strictly server-side)
  const outreachTimestampsByActor = new Map<string, number[]>();

  function checkOutreachRateLimit(actorKey: string): { allowed: boolean; remaining: number } {
    const now = Date.now();
    const oneHourAgo = now - 60 * 60 * 1000;
    const recent = (outreachTimestampsByActor.get(actorKey) ?? []).filter((ts) => ts > oneHourAgo);
    if (recent.length >= maxOutreachPerHour) {
      outreachTimestampsByActor.set(actorKey, recent);
      return { allowed: false, remaining: 0 };
    }
    recent.push(now);
    outreachTimestampsByActor.set(actorKey, recent);
    return { allowed: true, remaining: Math.max(0, maxOutreachPerHour - recent.length) };
  }

  // 1. POST /api/broker/scout-targets — Live Territory Deal Scout & Exit-Motivation Scorer
  router.post('/scout-targets', async (req, res) => {
    const auth = await options.verifyAdmin(req);
    if (!auth.authorized) {
      return res.status(401).json({
        error: auth.error || 'Admin or Broker authentication required to run Territory Deal Scout.',
      });
    }

    const parsed = scoutTargetsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid territory scout request.',
        issues: parsed.error.issues,
      });
    }

    try {
      const scoutOptions: ScoutTerritoryOptions = {
        adminFirebaseToken: extractAdminFirebaseBearerToken(req),
      };
      const result: ScoutTargetsResponse = await scoutFn(parsed.data, scoutOptions);
      return res.status(200).json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Territory Deal Scout failed unexpectedly.';
      console.error('[POST /api/broker/scout-targets FAIL]', message);
      return res.status(502).json({ error: message });
    }
  });

  // 2. POST /api/broker/scout-outreach/send — CAN-SPAM Compliant Feeling-Out Email via Resend
  router.post('/scout-outreach/send', async (req, res) => {
    const auth = await options.verifyAdmin(req);
    if (!auth.authorized) {
      return res.status(401).json({
        error: auth.error || 'Admin or Broker authentication required to send outreach.',
      });
    }

    const parsed = scoutOutreachSendSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid outreach email payload.',
        issues: parsed.error.issues,
      });
    }

    const actorKey = (auth.email || auth.uid || 'broker_admin').toLowerCase();
    const rate = checkOutreachRateLimit(actorKey);
    if (!rate.allowed) {
      return res.status(429).json({
        error: `Hourly feeling-out outreach cap (${maxOutreachPerHour}/hour) reached. Wait before sending additional emails.`,
      });
    }

    const data = parsed.data;
    // Always enforce CAN-SPAM opt-out footer even if the user edited the message body
    const hasOptOut = /\b(stop|opt[\s-]?out|unsubscribe)\b/i.test(data.bodyText);
    const finalBodyText = hasOptOut
      ? data.bodyText
      : `${data.bodyText.trim()}\n\n${GRAND_STAGE_CAN_SPAM_FOOTER}`;

    const html = renderFeelingOutHtmlEmail(data.subject, finalBodyText);

    try {
      const emailLog = await sendEmailFn({
        templateKey: 'custom_broker_outreach',
        to: data.ownerEmail,
        cc: [GSE_BROKER_EMAIL],
        replyTo: GSE_BROKER_EMAIL,
        subject: data.subject,
        html,
        text: finalBodyText,
        metadataSummary: `Deal Scout Feeling-Out (${data.templateType}) -> ${data.storeName}`,
      });

      if (options.onEmailLogged) {
        try {
          await options.onEmailLogged(emailLog);
        } catch {
          // non-blocking log failure
        }
      }

      if (emailLog.status !== 'sent') {
        return res.status(502).json({
          error:
            emailLog.errorMessage ||
            'Resend could not deliver this outreach email. Check RESEND_API_KEY configuration.',
          emailLog,
        });
      }

      const nowIso = new Date().toISOString();
      const adminToken = extractAdminFirebaseBearerToken(req);

      const { lead, firestorePersisted } = await upsertScoutLead(
        {
          id: data.leadId,
          placeId: data.placeId,
          storeName: data.storeName,
          address: data.storeAddress,
          city: data.storeCity,
          state: data.storeState,
          zipCode: data.storeZipCode,
          phone: data.storePhone,
          website: data.storeWebsite,
          googleRating: data.googleRating,
          reviewCount: data.reviewCount,
          exitScore: data.exitScore,
          sellerArchetype: data.sellerArchetype,
          triggerLabel: data.triggerLabel,
          triggerTags: data.triggerTags,
          evidenceTags: data.evidenceTags,
          bovLowUsd: data.bovLowUsd,
          bovHighUsd: data.bovHighUsd,
          estMultiple: data.estMultiple,
          matchedBuyerCount: data.matchedBuyerCount,
          matchedBudgetSummary: data.matchedBudgetSummary,
          renterPct: data.renterPct,
          stage: 'Feeling-Out Sent',
          ownerName: data.ownerName,
          ownerEmail: data.ownerEmail,
          ownerPhone: data.storePhone,
          ownerContactNotes: `Sent "${data.subject}" (${data.templateType}) via Resend on ${nowIso.slice(0, 10)}.`,
          lastContactedAt: nowIso,
          // Outreach sends never carry ownership evidence; null preserves any
          // evidence already recorded on the lead (upsert falls back to existing).
          ownershipEvidence: null,
        },
        adminToken
      );

      return res.status(200).json({
        ok: true,
        messageId: emailLog.providerMessageId,
        rateLimitRemaining: rate.remaining,
        lead,
        firestorePersisted,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send outreach email.';
      console.error('[POST /api/broker/scout-outreach/send FAIL]', msg);
      return res.status(500).json({ error: msg });
    }
  });

  // 3. GET /api/broker/scout-leads — List Saved Off-Market Pipeline Leads
  router.get('/scout-leads', async (req, res) => {
    const auth = await options.verifyAdmin(req);
    if (!auth.authorized) {
      return res.status(401).json({
        error: auth.error || 'Admin or Broker authentication required.',
      });
    }

    try {
      const leads = await listScoutLeads(extractAdminFirebaseBearerToken(req));
      return res.status(200).json({ ok: true, leads });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load scout leads.';
      return res.status(500).json({ error: msg });
    }
  });

  // 4. POST /api/broker/scout-leads — Save a Scouted Target into Off-Market Pipeline
  router.post('/scout-leads', async (req, res) => {
    const auth = await options.verifyAdmin(req);
    if (!auth.authorized) {
      return res.status(401).json({
        error: auth.error || 'Admin or Broker authentication required.',
      });
    }

    const parsed = scoutLeadCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid scout lead payload.',
        issues: parsed.error.issues,
      });
    }

    try {
      const result = await upsertScoutLead(parsed.data, extractAdminFirebaseBearerToken(req));
      return res.status(201).json({
        ok: true,
        lead: result.lead,
        firestorePersisted: result.firestorePersisted,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save scout lead.';
      return res.status(500).json({ error: msg });
    }
  });

  // 5. PATCH /api/broker/scout-leads/:id — Update Pipeline Stage / Contact Notes
  router.patch('/scout-leads/:id', async (req, res) => {
    const auth = await options.verifyAdmin(req);
    if (!auth.authorized) {
      return res.status(401).json({
        error: auth.error || 'Admin or Broker authentication required.',
      });
    }

    const leadId = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(leadId)) {
      return res.status(400).json({ error: 'Invalid scout lead ID.' });
    }

    const parsed = scoutLeadUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid scout lead update payload.',
        issues: parsed.error.issues,
      });
    }

    try {
      const result = await updateScoutLead(
        leadId,
        parsed.data,
        extractAdminFirebaseBearerToken(req)
      );
      if (!result.lead) {
        return res.status(404).json({ error: 'Scout lead not found.' });
      }
      return res.status(200).json({
        ok: true,
        lead: result.lead,
        firestorePersisted: result.firestorePersisted,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update scout lead.';
      return res.status(500).json({ error: msg });
    }
  });

  // 6. DELETE /api/broker/scout-leads/:id — Remove Lead from Pipeline
  router.delete('/scout-leads/:id', async (req, res) => {
    const auth = await options.verifyAdmin(req);
    if (!auth.authorized) {
      return res.status(401).json({
        error: auth.error || 'Admin or Broker authentication required.',
      });
    }

    const leadId = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(leadId)) {
      return res.status(400).json({ error: 'Invalid scout lead ID.' });
    }

    try {
      const result = await deleteScoutLead(leadId, extractAdminFirebaseBearerToken(req));
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete scout lead.';
      return res.status(500).json({ error: msg });
    }
  });

  return router;
}
