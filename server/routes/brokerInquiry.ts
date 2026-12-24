import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import {
  brokerInquirySchema,
  type BrokerInquiryPayload,
} from '../../shared/schemas/brokerInquiry.ts';
import {
  dispatchViaResend,
  getAdminAlertRecipients,
  type EmailDispatchRecord,
} from '../services/emailService.ts';
import {
  recordBrokerInquirySellerDealInFirestore,
  recordEmailLogInFirestore,
} from '../firestore-rest.ts';
import {
  extractStateCodeFromAddress,
  forwardLeadToGrandStageCrm,
  type GrandStageLeadInput,
  type GrandStageWebhookDispatchResult,
} from '../services/grandStageWebhook.ts';
import { createLocalRateLimiter } from '../middleware/security.ts';

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;

const TIMELINE_LABELS: Record<BrokerInquiryPayload['exitTimeline'], string> = {
  ready_now: 'Ready Now',
  '3_6_months': '3–6 Months',
  '6_12_plus_months': '6–12+ Months',
  confidential_valuation: 'Just Want a Confidential Valuation',
};

const PROPERTY_LABELS: Record<BrokerInquiryPayload['propertyType'], string> = {
  leased_store: 'Leased Store (Business Only)',
  store_plus_real_estate: 'Store + Real Estate Owned',
};

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function escapeHtml(raw: string): string {
  return raw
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

export interface BrokerInquiryRouterDeps {
  saveSellerInquiry?: (params: {
    inquiryId: string;
    payload: BrokerInquiryPayload;
  }) => Promise<{ ok: boolean; docId: string; error?: string }>;
  sendAdminEmail?: (inquiryId: string, payload: BrokerInquiryPayload) => Promise<EmailDispatchRecord>;
  sendSellerReceiptEmail?: (
    inquiryId: string,
    payload: BrokerInquiryPayload
  ) => Promise<EmailDispatchRecord>;
  recordEmailLog?: (log: EmailDispatchRecord) => Promise<{ ok: boolean; error?: string }>;
  forwardToCrm?: (input: GrandStageLeadInput) => Promise<GrandStageWebhookDispatchResult>;
  rateLimitMax?: number;
}

async function defaultSendAdminEmail(
  inquiryId: string,
  payload: BrokerInquiryPayload
): Promise<EmailDispatchRecord> {
  const { to, cc } = getAdminAlertRecipients();
  const timelineLabel = TIMELINE_LABELS[payload.exitTimeline];
  const propertyLabel = PROPERTY_LABELS[payload.propertyType];
  const subject = `Confidential Grand Stage Exits Inquiry: ${payload.ownerName} (${payload.storeLocation})`;

  const snap = payload.bovSnapshot;
  const redFlagsHtml =
    snap?.redFlags && snap.redFlags.length > 0
      ? `
        <div style="margin-top:12px;padding:12px;border:1px solid #FECACA;border-radius:6px;background:#FEF2F2;">
          <div style="font-size:11px;font-weight:700;color:#991B1B;text-transform:uppercase;letter-spacing:0.06em;">Key Underwriting Red Flags</div>
          <ul style="margin:6px 0 0;padding-left:18px;font-size:12px;color:#7F1D1D;line-height:1.5;">
            ${snap.redFlags.map((flag) => `<li>${escapeHtml(flag)}</li>`).join('')}
          </ul>
        </div>
      `
      : '';

  const topMovesHtml =
    snap?.topMoves && snap.topMoves.length > 0
      ? `
        <div style="margin-top:12px;padding:12px;border:1px solid #A7F3D0;border-radius:6px;background:#ECFDF5;">
          <div style="font-size:11px;font-weight:700;color:#065F46;text-transform:uppercase;letter-spacing:0.06em;">Top Pre-Listing Value-Add Moves</div>
          <ol style="margin:6px 0 0;padding-left:18px;font-size:12px;color:#064E3B;line-height:1.5;">
            ${snap.topMoves.map((move) => `<li>${escapeHtml(move)}</li>`).join('')}
          </ol>
        </div>
      `
      : '';

  const telemetryGridHtml = snap
    ? `
      <div style="margin-top:12px;padding:10px 12px;border:1px solid #E2E8F0;border-radius:6px;background:#FFFFFF;font-size:12px;color:#334155;">
        <div style="font-size:11px;font-weight:700;color:#0F1E36;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px;">
          10-API Silent Triangulation (${snap.liveProvidersCount ?? 0}/${snap.totalProvidersChecked ?? 10} Live Feeds)
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <tr>
            <td style="padding:3px 0;color:#64748B;">Demand &amp; Pricing Power</td>
            <td style="padding:3px 0;font-weight:700;">${snap.demandIndex ?? '—'}/100${snap.hudTwoBrFmr ? ` · HUD 2BR $${snap.hudTwoBrFmr.toLocaleString()}` : ''}${snap.walkScore != null ? ` · Walk ${snap.walkScore}` : ''}</td>
          </tr>
          <tr>
            <td style="padding:3px 0;color:#64748B;">Competitive Moat</td>
            <td style="padding:3px 0;font-weight:700;">${snap.rivalIndex ?? '—'}/100</td>
          </tr>
          <tr>
            <td style="padding:3px 0;color:#64748B;">Utility &amp; Solar Audit</td>
            <td style="padding:3px 0;font-weight:700;">${snap.utilitySolarIndex ?? '—'}/100${snap.electricCentsKwh != null ? ` · ${snap.electricCentsKwh.toFixed(1)}¢/kWh` : ''}${snap.solarOffsetAnnualUsd ? ` · $${snap.solarOffsetAnnualUsd.toLocaleString()}/yr Solar` : ''}</td>
          </tr>
          <tr>
            <td style="padding:3px 0;color:#64748B;">Real Estate &amp; Lease Comps</td>
            <td style="padding:3px 0;font-weight:700;">${snap.buildingLeaseIndex ?? '—'}/100${snap.buildingSqFt ? ` · ${snap.buildingSqFt.toLocaleString()} sq ft` : ''}${snap.benchmarkRentPerSqFt ? ` · ~$${snap.benchmarkRentPerSqFt}/sf NNN` : ''}${snap.perplexityRentRange ? ` (${escapeHtml(snap.perplexityRentRange)})` : ''}</td>
          </tr>
        </table>
      </div>
    `
    : '';

  const bovBlockHtml = snap
    ? `
      <div style="margin-top:16px;padding:14px;border:1px solid #C59B5F;border-radius:8px;background:#F8FAFC;">
        <div style="font-size:12px;font-weight:700;color:#0F1E36;text-transform:uppercase;letter-spacing:0.06em;">Attached BOV Gauge &amp; CLEANBI Telemetry</div>
        <p style="margin:8px 0 0;font-size:13px;color:#1E293B;line-height:1.5;">
          <strong>As-Is Range:</strong> ${fmtUsd(snap.asIsLow)} – ${fmtUsd(snap.asIsHigh)} (Target ${fmtUsd(snap.asIsTarget)})<br/>
          <strong>Exit-Optimized Target:</strong> ${fmtUsd(snap.exitOptimizedTarget)} (${snap.impliedMultiple.toFixed(2)}x SDE)<br/>
          <strong>SBA 7(a) Bankability:</strong> ${escapeHtml(snap.sbaBankabilityStatus)} (${snap.sbaBankabilityScore}/100)<br/>
          <strong>CLEANBI™:</strong> Grade ${escapeHtml(snap.cleanbiGrade)} (${snap.cleanbiScore}/100) · Lease Band: ${escapeHtml(snap.leaseTermBand)}
          ${snap.verifiedSignalsSummary ? `<br/><strong>Verified Signals:</strong> ${escapeHtml(snap.verifiedSignalsSummary)}` : ''}
        </p>
        ${telemetryGridHtml}
        ${redFlagsHtml}
        ${topMovesHtml}
      </div>
    `
    : '';

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:640px;margin:0 auto;color:#0F1E36;">
      <div style="background:#0F1E36;color:#FFFFFF;padding:20px 24px;border-bottom:3px solid #C59B5F;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#C59B5F;text-transform:uppercase;">Grand Stage Exits · Commercial Laundry Advisory</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:800;">New Confidential Seller Exit Inquiry</h2>
      </div>
      <div style="padding:20px 24px;border:1px solid #E2E8F0;border-top:none;background:#FFFFFF;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr><td style="padding:6px 0;color:#64748B;width:160px;">Reference ID</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(inquiryId)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B;">Owner Name</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(payload.ownerName)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B;">Phone (Call/Text)</td><td style="padding:6px 0;font-weight:700;"><a href="tel:${escapeHtml(payload.phone)}" style="color:#0F1E36;text-decoration:underline;">${escapeHtml(payload.phone)}</a></td></tr>
          <tr><td style="padding:6px 0;color:#64748B;">Email</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(payload.email)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B;">Store Location</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(payload.storeLocation)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B;">Annual Gross / SDE</td><td style="padding:6px 0;font-weight:700;">${fmtUsd(payload.annualGross)} Gross · ${fmtUsd(payload.annualCashFlow)} Cash Flow</td></tr>
          <tr><td style="padding:6px 0;color:#64748B;">Property Structure</td><td style="padding:6px 0;">${escapeHtml(propertyLabel)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B;">Target Timeline</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(timelineLabel)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748B;">Source Route</td><td style="padding:6px 0;">${escapeHtml(payload.sourceRoute)}</td></tr>
        </table>
        ${
          payload.notes
            ? `<div style="margin-top:14px;padding:12px;background:#F8FAFC;border-radius:6px;font-size:13px;color:#334155;"><strong>Confidential Notes:</strong><br/>${escapeHtml(payload.notes)}</div>`
            : ''
        }
        ${bovBlockHtml}
      </div>
    </div>
  `;

  const text = [
    `Grand Stage Exits — Confidential Seller Exit Inquiry (${inquiryId})`,
    `Owner: ${payload.ownerName}`,
    `Phone: ${payload.phone}`,
    `Email: ${payload.email}`,
    `Location: ${payload.storeLocation}`,
    `Annual Gross: ${fmtUsd(payload.annualGross)} | Cash Flow: ${fmtUsd(payload.annualCashFlow)}`,
    `Structure: ${propertyLabel}`,
    `Timeline: ${timelineLabel}`,
    `Source Route: ${payload.sourceRoute}`,
    payload.notes ? `Notes: ${payload.notes}` : '',
    snap
      ? `BOV As-Is: ${fmtUsd(snap.asIsLow)}–${fmtUsd(snap.asIsHigh)} (Target ${fmtUsd(snap.asIsTarget)} @ ${snap.impliedMultiple.toFixed(2)}x) | Exit-Optimized: ${fmtUsd(snap.exitOptimizedTarget)} | CLEANBI: ${snap.cleanbiGrade} (${snap.cleanbiScore})`
      : '',
    snap?.verifiedSignalsSummary ? `Verified Signals: ${snap.verifiedSignalsSummary}` : '',
    snap?.redFlags?.length ? `Red Flags: ${snap.redFlags.join(' | ')}` : '',
    snap?.topMoves?.length ? `Top Pre-Listing Moves: ${snap.topMoves.join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return dispatchViaResend({
    templateKey: 'grand_stage_exits_broker_inquiry',
    inquiryId,
    to,
    cc,
    replyTo: payload.email,
    subject,
    html,
    text,
    metadataSummary: `GSE Seller Inquiry | ${payload.ownerName} | ${payload.storeLocation.slice(0, 60)}`,
  });
}

async function defaultSendSellerReceiptEmail(
  inquiryId: string,
  payload: BrokerInquiryPayload
): Promise<EmailDispatchRecord> {
  const snap = payload.bovSnapshot;
  const subject = `Confidential Valuation Receipt — Grand Stage Exits (${payload.storeLocation})`;

  const valuationBlock = snap
    ? `
      <div style="margin:18px 0;padding:16px;border:1px solid #C59B5F;border-radius:8px;background:#0F1E36;color:#FFFFFF;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;color:#C59B5F;text-transform:uppercase;">Your Preliminary BOV Snapshot</div>
        <table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:13px;color:#E2E8F0;">
          <tr>
            <td style="padding:5px 0;color:#94A3B8;">Defensible As-Is Range</td>
            <td style="padding:5px 0;font-weight:700;color:#FFFFFF;text-align:right;">${fmtUsd(snap.asIsLow)} – ${fmtUsd(snap.asIsHigh)} (Target ${fmtUsd(snap.asIsTarget)})</td>
          </tr>
          <tr>
            <td style="padding:5px 0;color:#94A3B8;">Exit-Optimized Potential</td>
            <td style="padding:5px 0;font-weight:700;color:#6EE7B7;text-align:right;">${fmtUsd(snap.exitOptimizedTarget)}</td>
          </tr>
          <tr>
            <td style="padding:5px 0;color:#94A3B8;">SBA 7(a) Bankability</td>
            <td style="padding:5px 0;font-weight:700;color:#E5C989;text-align:right;">${escapeHtml(snap.sbaBankabilityStatus)} (${snap.sbaBankabilityScore}/100)</td>
          </tr>
        </table>
      </div>
    `
    : '';

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;color:#0F1E36;">
      <div style="background:#0F1E36;color:#FFFFFF;padding:22px 24px;border-bottom:3px solid #C59B5F;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#C59B5F;text-transform:uppercase;">Grand Stage Exits · Commercial Laundry Advisory</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:800;">Confidential Request Received</h2>
      </div>
      <div style="padding:22px 24px;border:1px solid #E2E8F0;border-top:none;background:#FFFFFF;font-size:14px;line-height:1.6;color:#1E293B;">
        <p style="margin-top:0;">Hi ${escapeHtml(payload.ownerName)},</p>
        <p>Your confidential Broker Opinion of Value &amp; exit advisory request for <strong>${escapeHtml(payload.storeLocation)}</strong> has been received directly by Nicholas Kremers&rsquo; private brokerage desk (Ref: <strong>${escapeHtml(inquiryId)}</strong>).</p>
        <p>Your inquiry is handled under strict owner confidentiality—never shared with public listing boards, landlords, employees, or unvetted buyers. Nick personally reviews every file within one business day.</p>
        ${valuationBlock}
        <div style="margin-top:18px;padding:14px 16px;border-radius:8px;background:#F8FAFC;border:1px solid #CBD5E1;font-size:13px;">
          <div style="font-weight:800;color:#0F1E36;">Need to speak sooner?</div>
          <div style="margin-top:4px;color:#334155;">
            Grand Stage Exits Desk: <strong><a href="tel:+1-833-473-9487;ext=1008" style="color:#0F1E36;text-decoration:none;">(833) 473-9487 ext. 1008</a></strong><br/>
            Email: <strong>nick@washbizhub.com</strong>
          </div>
        </div>
        <p style="margin-top:18px;margin-bottom:0;font-size:12px;color:#64748B;">
          Nicholas Kremers · Commercial Business Broker, Grand Stage Exits · Founder, WashBizHub
        </p>
      </div>
    </div>
  `;

  const text = [
    `Hi ${payload.ownerName},`,
    ``,
    `Your confidential Broker Opinion of Value & exit advisory request for ${payload.storeLocation} has been received directly by Nicholas Kremers at Grand Stage Exits (Ref: ${inquiryId}).`,
    snap
      ? `Preliminary BOV Snapshot: As-Is ${fmtUsd(snap.asIsLow)}–${fmtUsd(snap.asIsHigh)} (Target ${fmtUsd(snap.asIsTarget)}) | Exit-Optimized ${fmtUsd(snap.exitOptimizedTarget)} | SBA ${snap.sbaBankabilityStatus}.`
      : '',
    ``,
    `Strict NDA confidentiality applies—never shared with employees, landlords, or public listing portals. Expect a private response within 1 business day.`,
    `Grand Stage Exits Desk: (833) 473-9487 ext. 1008 | Email: nick@washbizhub.com`,
  ]
    .filter((line) => line !== '')
    .join('\n');

  return dispatchViaResend({
    templateKey: 'grand_stage_exits_seller_receipt',
    inquiryId,
    to: [payload.email],
    replyTo: 'nick@washbizhub.com',
    subject,
    html,
    text,
    metadataSummary: `GSE Seller Receipt | ${payload.ownerName} | ${inquiryId}`,
  });
}

/**
 * Grand Stage Exits Confidential Seller & Broker Inquiry dispatch router.
 * Mounted at `/api/broker/inquiry` (handles `POST /`).
 * Validates via Zod, notifies Nick Kremers via Resend with full 10-API telemetry + red flags,
 * sends a branded confirmation receipt to the seller, and dispatches to
 * `GRAND_STAGE_EXITS_CRM_WEBHOOK_URL` when configured.
 */
export function createBrokerInquiryRouter(deps: BrokerInquiryRouterDeps = {}): Router {
  const router = express.Router();
  const rateLimiter = createLocalRateLimiter({
    maxRequests: deps.rateLimitMax ?? RATE_MAX_REQUESTS,
    windowMs: RATE_WINDOW_MS,
  });
  const saveSellerInquiry = deps.saveSellerInquiry ?? recordBrokerInquirySellerDealInFirestore;
  const sendAdminEmail = deps.sendAdminEmail ?? defaultSendAdminEmail;
  const sendSellerReceiptEmail = deps.sendSellerReceiptEmail ?? defaultSendSellerReceiptEmail;
  const recordEmailLog = deps.recordEmailLog ?? recordEmailLogInFirestore;
  const forwardToCrm = deps.forwardToCrm ?? forwardLeadToGrandStageCrm;

  router.post('/', async (req: Request, res: Response) => {
    const limit = rateLimiter.check(getClientIp(req));
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Too many confidential inquiry submissions from this connection. Please wait a few minutes or call (833) 473-9487 ext. 1008.',
      });
      return;
    }

    const parsed = brokerInquirySchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        ok: false,
        error: firstIssue?.message || 'Please check your inquiry fields and try again.',
        fieldErrors: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const payload = parsed.data;
    const inquiryId =
      payload.inquiryId || `gse-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    try {
      // 1. Persist seller lead FIRST to Firestore `seller_deals` so it always surfaces in /broker
      const saved = await saveSellerInquiry({ inquiryId, payload });
      const persistedId = saved.docId || inquiryId;

      // 2. Dispatch admin alert + seller receipt + CRM forward. allSettled so a
      // receipt failure cannot mask a delivered admin alert (and vice versa).
      const [adminEmailResult, sellerReceiptResult, webhookResult] = await Promise.allSettled([
        sendAdminEmail(persistedId, payload),
        sendSellerReceiptEmail(persistedId, payload),
        forwardToCrm({
          leadType: 'seller_valuation',
          leadId: persistedId,
          source: `washbizhub:${payload.sourceRoute}`,
          name: payload.ownerName,
          email: payload.email,
          phone: payload.phone,
          targetState: extractStateCodeFromAddress(payload.storeLocation) || 'US',
          budget: fmtUsd(payload.bovSnapshot?.asIsTarget ?? Math.round(payload.annualCashFlow * 3.5)),
          timeline: TIMELINE_LABELS[payload.exitTimeline],
          cleanbiGrade: payload.bovSnapshot?.cleanbiGrade || 'N/A',
          propertyAddress: payload.storeLocation,
          metadata: {
            annualGross: payload.annualGross,
            annualCashFlow: payload.annualCashFlow,
            propertyType: payload.propertyType,
            exitTimeline: payload.exitTimeline,
            notes: payload.notes,
            bovSnapshot: payload.bovSnapshot ?? null,
          },
        }),
      ]);

      const adminLog =
        adminEmailResult.status === 'fulfilled' ? adminEmailResult.value : null;
      const receiptLog =
        sellerReceiptResult.status === 'fulfilled' ? sellerReceiptResult.value : null;
      const webhook =
        webhookResult.status === 'fulfilled' ? webhookResult.value : null;

      // 3. Log Resend delivery status to Firestore `email_logs` for the
      // dispatches that actually produced a record.
      await Promise.allSettled([
        ...(adminLog ? [recordEmailLog({ ...adminLog, inquiryId: persistedId })] : []),
        ...(receiptLog ? [recordEmailLog({ ...receiptLog, inquiryId: persistedId })] : []),
      ]);

      // Success requires the lead to reach a durable channel: Firestore
      // persistence, the admin email, or the CRM forward. A seller receipt
      // alone must fail loud so the seller retries / calls instead of the
      // lead being silently lost.
      const reachedNick =
        saved.ok || adminLog?.status === 'sent' || Boolean(webhook?.forwarded);
      if (!reachedNick) {
        console.error(
          `[POST /api/broker/inquiry] inquiry ${persistedId} reached no durable channel (adminEmail=${adminLog?.status ?? 'rejected'}, webhook=${webhook?.status ?? 'rejected'})`
        );
        res.status(502).json({
          ok: false,
          inquiryId: persistedId,
          firestorePersisted: saved.ok,
          emailStatus: adminLog?.status ?? 'failed',
          sellerReceiptStatus: receiptLog?.status ?? 'failed',
          webhookStatus: webhook?.status ?? 'failed',
          error:
            'We could not deliver your confidential inquiry just now. Please try again, or call the Grand Stage Exits Desk at (833) 473-9487 ext. 1008.',
        });
        return;
      }

      res.status(200).json({
        ok: true,
        inquiryId: persistedId,
        firestorePersisted: saved.ok,
        emailStatus: adminLog?.status ?? 'failed',
        sellerReceiptStatus: receiptLog?.status ?? 'failed',
        webhookStatus: webhook?.status ?? 'failed',
      });
    } catch (err) {
      console.error(
        '[POST /api/broker/inquiry FAIL]',
        err instanceof Error ? err.message : err
      );
      res.status(500).json({
        ok: false,
        error:
          'Failed to dispatch broker inquiry notification. Call the Grand Stage Exits Desk at (833) 473-9487 ext. 1008.',
      });
    }
  });

  return router;
}
