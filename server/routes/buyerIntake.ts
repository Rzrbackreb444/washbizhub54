import express, { type Request, type Response, type Router } from 'express';
import {
  aggregateBuyerDemandForMarket,
  buyerDemandQuerySchema,
  buyerIntakeRequestSchema,
  sendBlindTeaserSchema,
  updateBuyerMandateStatusSchema,
  type AdminBuyerMandateRecord,
  type BuyerDemandSignal,
  type BuyerIntakeRequest,
  type SendBlindTeaserRequest,
} from '../../shared/schemas/buyerMandate.ts';
import {
  geocodeBuyerArea,
  getAdminBuyerMandateById,
  listAdminBuyerMandates,
  listPublicBuyerDemandSignals,
  persistBuyerMandateIntake,
  updateAdminBuyerMandate,
  type GeocodedBuyerArea,
} from '../services/buyerMandateStore.ts';
import {
  dispatchViaResend,
  getAdminAlertRecipients,
  type EmailDispatchRecord,
} from '../services/emailService.ts';
import {
  forwardLeadToGrandStageCrm,
  type GrandStageLeadInput,
  type GrandStageWebhookDispatchResult,
} from '../services/grandStageWebhook.ts';
import { recordEmailLogInFirestore } from '../firestore-rest.ts';
import { createLocalRateLimiter } from '../middleware/security.ts';

export const GRAND_STAGE_EXITS_NICK_EMAIL = 'n.kremers@grandstageexits.com';
export const WASHBIZHUB_NICK_EMAIL = 'nick@washbizhub.com';
export const GRAND_STAGE_EXITS_PHONE_DISPLAY = '(833) 473-9487 ext. 1008';

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_SUBMISSIONS = 15;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return 'Confidential (Upon NDA)';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export type VerifyAdminFn = (
  req: Request
) => Promise<
  | { ok: true; email: string; uid: string; idToken: string; role?: 'master' | 'verified_user' | 'admin' }
  | { ok: false; status: number; error: string }
>;

export interface BuyerIntakeRouterDeps {
  verifyAdmin: VerifyAdminFn;
  geocodeArea?: (area: string, opts?: { allowNetwork?: boolean }) => Promise<GeocodedBuyerArea>;
  persistIntake?: (
    input: BuyerIntakeRequest,
    geo: GeocodedBuyerArea
  ) => Promise<{
    ok: boolean;
    mandateId: string;
    record: AdminBuyerMandateRecord;
    firestorePersisted: boolean;
    error?: string;
  }>;
  listDemandSignals?: () => Promise<BuyerDemandSignal[]>;
  listMandates?: (firebaseToken?: string) => Promise<AdminBuyerMandateRecord[]>;
  getMandateById?: (id: string, firebaseToken?: string) => Promise<AdminBuyerMandateRecord | null>;
  updateMandate?: typeof updateAdminBuyerMandate;
  sendAdminAlertEmail?: (
    mandateId: string,
    input: BuyerIntakeRequest,
    geo: GeocodedBuyerArea
  ) => Promise<EmailDispatchRecord>;
  sendBuyerReceiptEmail?: (
    mandateId: string,
    input: BuyerIntakeRequest,
    geo: GeocodedBuyerArea
  ) => Promise<EmailDispatchRecord>;
  sendBlindTeaserEmail?: (
    mandate: AdminBuyerMandateRecord,
    teaser: SendBlindTeaserRequest
  ) => Promise<EmailDispatchRecord>;
  forwardToCrm?: (input: GrandStageLeadInput) => Promise<GrandStageWebhookDispatchResult>;
  recordEmailLog?: (log: EmailDispatchRecord) => Promise<{ ok: boolean; error?: string }>;
  rateLimitMax?: number;
}

async function defaultSendAdminAlertEmail(
  mandateId: string,
  input: BuyerIntakeRequest,
  geo: GeocodedBuyerArea
): Promise<EmailDispatchRecord> {
  const marketDisplay = input.cityArea.trim() || geo.displayName || 'Not specified';
  const subject = `New Laundromat Buyer Intake: ${input.fullName} — ${marketDisplay} (${input.purchaseBudget})`;

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:640px;margin:0 auto;color:#0F1E36;">
      <div style="background:#0A1628;color:#FFFFFF;padding:22px 24px;border-bottom:3px solid #C8A661;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#C8A661;text-transform:uppercase;">Grand Stage Exits · WashBizHub /buy Buyer Intake</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:800;">New Laundromat Buyer Mandate</h2>
        <div style="margin-top:4px;font-size:12px;color:#CBD5E1;">Ref: ${escapeHtml(mandateId)} · ${escapeHtml(input.timeline)} · Best Reach: ${escapeHtml(input.bestContact)}</div>
      </div>
      <div style="padding:20px 24px;border:1px solid #E2E8F0;border-top:none;background:#FFFFFF;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;color:#64748B;text-transform:uppercase;margin-bottom:8px;">About the Buyer</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
          <tr><td style="padding:5px 0;color:#64748B;width:190px;">Full Name</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(input.fullName)}</td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Email</td><td style="padding:5px 0;font-weight:700;"><a href="mailto:${escapeHtml(input.email)}" style="color:#0A1628;">${escapeHtml(input.email)}</a></td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Phone</td><td style="padding:5px 0;font-weight:700;">${input.phone ? `<a href="tel:${escapeHtml(input.phone)}" style="color:#0A1628;">${escapeHtml(input.phone)}</a>` : 'Not provided'}</td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Best Way to Reach</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(input.bestContact)}</td></tr>
        </table>

        <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;color:#64748B;text-transform:uppercase;margin-bottom:8px;padding-top:12px;border-top:1px solid #E2E8F0;">What They&rsquo;re Looking For</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
          <tr><td style="padding:5px 0;color:#64748B;width:190px;">City / Area to Buy In</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(marketDisplay)}${geo.stateCode && geo.stateCode !== 'US' ? ` (${escapeHtml(geo.stateCode)})` : ''}</td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Travel Radius</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(input.travelRadius)}</td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Store Type</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(input.storeType)}</td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Experience</td><td style="padding:5px 0;">${escapeHtml(input.experience)}</td></tr>
          ${
            geo.lat !== null && geo.lng !== null
              ? `<tr><td style="padding:5px 0;color:#64748B;">Geocoded Coords</td><td style="padding:5px 0;font-family:monospace;font-size:12px;">${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)} (${escapeHtml(geo.source)})</td></tr>`
              : ''
          }
        </table>

        <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;color:#64748B;text-transform:uppercase;margin-bottom:8px;padding-top:12px;border-top:1px solid #E2E8F0;">Budget &amp; Timing</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr><td style="padding:5px 0;color:#64748B;width:190px;">Purchase Budget</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(input.purchaseBudget)}</td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Cash Available Down</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(input.cashAvailable)}</td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Financing Plan</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(input.financingPlan)}</td></tr>
          <tr><td style="padding:5px 0;color:#64748B;">Timeline</td><td style="padding:5px 0;font-weight:700;">${escapeHtml(input.timeline)}</td></tr>
        </table>

        ${
          input.mustHavesNotes
            ? `<div style="margin-top:16px;padding:12px 14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;font-size:13px;color:#1E293B;"><strong>Must-Haves / Notes:</strong><br/>${escapeHtml(input.mustHavesNotes)}</div>`
            : ''
        }

        <div style="margin-top:20px;padding-top:14px;border-top:1px solid #E2E8F0;font-size:12px;color:#475569;">
          Review this mandate &amp; send 1-click blind teasers in <a href="https://washbizhub.com/broker/crm?tab=buyer-mandates" style="color:#0A1628;font-weight:700;">WashBizHub Broker Desk &rarr; Buyer Mandates &amp; Auto-Matches</a>.
        </div>
      </div>
    </div>
  `;

  const text = [
    `GRAND STAGE EXITS — NEW LAUNDROMAT BUYER INTAKE (${mandateId})`,
    `Full Name: ${input.fullName}`,
    `Email: ${input.email}`,
    `Phone: ${input.phone || 'Not provided'}`,
    `Best Way to Reach: ${input.bestContact}`,
    '',
    `City / Area: ${marketDisplay}`,
    `Travel Radius: ${input.travelRadius}`,
    `Store Type: ${input.storeType}`,
    `Experience: ${input.experience}`,
    '',
    `Purchase Budget: ${input.purchaseBudget}`,
    `Cash Available Down: ${input.cashAvailable}`,
    `Financing Plan: ${input.financingPlan}`,
    `Timeline: ${input.timeline}`,
    input.mustHavesNotes ? `Must-Haves / Notes: ${input.mustHavesNotes}` : '',
    '',
    'Broker Desk: https://washbizhub.com/broker/crm?tab=buyer-mandates',
  ]
    .filter(Boolean)
    .join('\n');

  const { to, cc } = getAdminAlertRecipients();
  return dispatchViaResend({
    templateKey: 'buyer_intake_admin_alert',
    inquiryId: mandateId,
    to,
    cc,
    replyTo: input.email,
    subject,
    html,
    text,
    metadataSummary: `GSE /buy Intake | ${input.fullName} | ${marketDisplay.slice(0, 60)} | ${input.purchaseBudget}`,
  });
}

async function defaultSendBuyerReceiptEmail(
  mandateId: string,
  input: BuyerIntakeRequest,
  geo: GeocodedBuyerArea
): Promise<EmailDispatchRecord> {
  const marketDisplay = input.cityArea.trim() || geo.displayName || 'Your target market';
  const subject = `Buyer Intake Received — Nick Kremers · Grand Stage Exits`;

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;color:#0F1E36;">
      <div style="background:#0A1628;color:#FFFFFF;padding:22px 24px;border-bottom:3px solid #C8A661;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#C8A661;text-transform:uppercase;">Grand Stage Exits · Laundromat Buyer Representation</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:800;">We&rsquo;ve Got Your Buyer Criteria</h2>
      </div>
      <div style="padding:22px 24px;border:1px solid #E2E8F0;border-top:none;background:#FFFFFF;font-size:14px;line-height:1.6;color:#1E293B;">
        <p style="margin-top:0;">Hi ${escapeHtml(input.fullName)},</p>
        <p>Your buyer intake for <strong>${escapeHtml(marketDisplay)}</strong> (${escapeHtml(input.purchaseBudget)} · ${escapeHtml(input.travelRadius)}) is now live in Nick Kremers&rsquo; Grand Stage Exits buyer desk (Ref: <strong>${escapeHtml(mandateId)}</strong>).</p>
        <p><strong>What happens next:</strong></p>
        <ol style="padding-left:18px;margin:8px 0 16px;">
          <li><strong>Talk it through:</strong> Nick reviews your criteria and reaches out via your preferred channel (<strong>${escapeHtml(input.bestContact)}</strong>) to tighten target lease, cash flow, and SBA financing fit.</li>
          <li><strong>Sign the NDA, see real stores:</strong> As soon as a confidential off-market or pocket listing matches your radius and budget, you receive a blind teaser and NDA link first—before it hits public boards.</li>
        </ol>
        <div style="padding:14px 16px;border-radius:6px;background:#F8FAFC;border:1px solid #CBD5E1;font-size:13px;">
          <div style="font-weight:800;color:#0A1628;">Nick Kremers · Business Broker — Laundromat Specialist</div>
          <div style="margin-top:4px;color:#334155;">
            Grand Stage Exits<br/>
            Email: <a href="mailto:${GRAND_STAGE_EXITS_NICK_EMAIL}" style="color:#0A1628;font-weight:600;">${GRAND_STAGE_EXITS_NICK_EMAIL}</a><br/>
            Phone: <a href="tel:+1-833-473-9487;ext=1008" style="color:#0A1628;font-weight:600;">${GRAND_STAGE_EXITS_PHONE_DISPLAY}</a>
          </div>
        </div>
      </div>
    </div>
  `;

  const text = [
    `Hi ${input.fullName},`,
    '',
    `Your Grand Stage Exits laundromat buyer intake for ${marketDisplay} (${input.purchaseBudget}, ${input.travelRadius}) has been received (Ref: ${mandateId}).`,
    '',
    'Next Steps:',
    `1. Talk it through — Nick Kremers will review your criteria and follow up via ${input.bestContact}.`,
    '2. Sign the NDA, see real stores — You will receive blind teasers & NDA access when matching stores surface.',
    '',
    'Nick Kremers · Business Broker — Laundromat Specialist',
    `Grand Stage Exits · ${GRAND_STAGE_EXITS_NICK_EMAIL} · ${GRAND_STAGE_EXITS_PHONE_DISPLAY}`,
  ].join('\n');

  return dispatchViaResend({
    templateKey: 'buyer_intake_autoresponder',
    to: input.email,
    replyTo: GRAND_STAGE_EXITS_NICK_EMAIL,
    subject,
    html,
    text,
    metadataSummary: `GSE /buy Receipt | ${input.fullName} | ${marketDisplay.slice(0, 60)}`,
  });
}

async function defaultSendBlindTeaserEmail(
  mandate: AdminBuyerMandateRecord,
  teaser: SendBlindTeaserRequest
): Promise<EmailDispatchRecord> {
  const ndaHref = teaser.ndaUrl.trim() || 'https://washbizhub.com/buy';
  const subject = `Confidential Laundromat Opportunity (${teaser.marketRegion}) — Blind Teaser & NDA`;

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:620px;margin:0 auto;color:#0F1E36;">
      <div style="background:#0A1628;color:#FFFFFF;padding:22px 24px;border-bottom:3px solid #C8A661;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#C8A661;text-transform:uppercase;">Grand Stage Exits · Confidential Blind Teaser</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:800;">${escapeHtml(teaser.dealHeadline)}</h2>
        <div style="margin-top:4px;font-size:12px;color:#CBD5E1;">Market: ${escapeHtml(teaser.marketRegion)} · Matched to Your Buyer Mandate</div>
      </div>
      <div style="padding:22px 24px;border:1px solid #E2E8F0;border-top:none;background:#FFFFFF;font-size:14px;line-height:1.6;color:#1E293B;">
        <p style="margin-top:0;">Hi ${escapeHtml(mandate.buyerName)},</p>
        <p>Based on your buyer intake for <strong>${escapeHtml(mandate.cityArea || mandate.stateCode)}</strong> (${escapeHtml(mandate.purchaseBudgetTier)}), we have a confidential laundromat opportunity that matches your acquisition criteria:</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin:14px 0;background:#F8FAFC;border:1px solid #E2E8F0;">
          <tr><td style="padding:8px 12px;color:#64748B;border-bottom:1px solid #E2E8F0;">Market / Corridor</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeHtml(teaser.marketRegion)}</td></tr>
          <tr><td style="padding:8px 12px;color:#64748B;border-bottom:1px solid #E2E8F0;">Store Profile</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeHtml(teaser.storeTypeSummary)}</td></tr>
          <tr><td style="padding:8px 12px;color:#64748B;border-bottom:1px solid #E2E8F0;">Asking / Target Price</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeHtml(fmtUsd(teaser.askingPriceUsd))}</td></tr>
          <tr><td style="padding:8px 12px;color:#64748B;border-bottom:1px solid #E2E8F0;">Annual Gross Revenue</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #E2E8F0;">${escapeHtml(fmtUsd(teaser.annualGrossUsd))}</td></tr>
          <tr><td style="padding:8px 12px;color:#64748B;">Estimated Annual Cash Flow (SDE)</td><td style="padding:8px 12px;font-weight:700;">${escapeHtml(fmtUsd(teaser.annualSdeUsd))}</td></tr>
        </table>
        ${
          teaser.highlights
            ? `<div style="margin:14px 0;padding:12px 14px;background:#FFFBEB;border:1px solid #FDE68A;border-radius:6px;font-size:13px;color:#78350F;"><strong>Underwriting Highlights:</strong><br/>${escapeHtml(teaser.highlights)}</div>`
            : ''
        }
        <p>Exact store address, lease abstract, utility bills, and equipment manifest are released strictly under mutual NDA.</p>
        <p style="margin:18px 0;">
          <a href="${escapeHtml(ndaHref)}" style="display:inline-block;background:#0A1628;color:#FFFFFF;text-decoration:none;font-weight:700;padding:11px 18px;border-radius:6px;border:1px solid #C8A661;">Reply or Request Mutual NDA &rarr;</a>
        </p>
        <div style="margin-top:18px;padding-top:14px;border-top:1px solid #E2E8F0;font-size:12px;color:#475569;">
          <strong>Nick Kremers</strong> · Business Broker — Laundromat Specialist · Grand Stage Exits<br/>
          ${GRAND_STAGE_EXITS_NICK_EMAIL} · ${GRAND_STAGE_EXITS_PHONE_DISPLAY}
        </div>
      </div>
    </div>
  `;

  const text = [
    `CONFIDENTIAL BLIND TEASER — GRAND STAGE EXITS`,
    `Hi ${mandate.buyerName},`,
    '',
    `Opportunity: ${teaser.dealHeadline}`,
    `Market: ${teaser.marketRegion}`,
    `Store Profile: ${teaser.storeTypeSummary}`,
    `Asking / Target Price: ${fmtUsd(teaser.askingPriceUsd)}`,
    `Annual Gross: ${fmtUsd(teaser.annualGrossUsd)}`,
    `Annual SDE: ${fmtUsd(teaser.annualSdeUsd)}`,
    teaser.highlights ? `Highlights: ${teaser.highlights}` : '',
    '',
    `Reply directly to this email or call ${GRAND_STAGE_EXITS_PHONE_DISPLAY} to execute the NDA and review the full store dossier.`,
    `NDA / Deal Desk Link: ${ndaHref}`,
    '',
    `Nick Kremers · Business Broker — Laundromat Specialist · Grand Stage Exits`,
    `${GRAND_STAGE_EXITS_NICK_EMAIL} · ${GRAND_STAGE_EXITS_PHONE_DISPLAY}`,
  ]
    .filter(Boolean)
    .join('\n');

  return dispatchViaResend({
    templateKey: 'custom_broker_outreach',
    to: mandate.buyerEmail,
    cc: [GRAND_STAGE_EXITS_NICK_EMAIL],
    replyTo: GRAND_STAGE_EXITS_NICK_EMAIL,
    subject,
    html,
    text,
    metadataSummary: `Blind Teaser & NDA | ${mandate.buyerName} | ${teaser.dealHeadline.slice(0, 80)}`,
  });
}

export function createBuyerIntakeRouter(deps: BuyerIntakeRouterDeps): Router {
  const router = express.Router();
  const rateLimiter = createLocalRateLimiter({
    maxRequests: deps.rateLimitMax ?? RATE_MAX_SUBMISSIONS,
    windowMs: RATE_WINDOW_MS,
  });

  const geocodeArea = deps.geocodeArea ?? geocodeBuyerArea;
  const persistIntake = deps.persistIntake ?? persistBuyerMandateIntake;
  const listDemandSignals = deps.listDemandSignals ?? listPublicBuyerDemandSignals;
  const listMandates = deps.listMandates ?? listAdminBuyerMandates;
  const getMandateById = deps.getMandateById ?? getAdminBuyerMandateById;
  const updateMandate = deps.updateMandate ?? updateAdminBuyerMandate;
  const sendAdminAlertEmail = deps.sendAdminAlertEmail ?? defaultSendAdminAlertEmail;
  const sendBuyerReceiptEmail = deps.sendBuyerReceiptEmail ?? defaultSendBuyerReceiptEmail;
  const sendBlindTeaserEmail = deps.sendBlindTeaserEmail ?? defaultSendBlindTeaserEmail;
  const forwardToCrm = deps.forwardToCrm ?? forwardLeadToGrandStageCrm;
  const recordEmailLog = deps.recordEmailLog ?? recordEmailLogInFirestore;

  // 1. Public Buyer Intake Submission (POST /api/buyers/intake)
  router.post('/intake', async (req: Request, res: Response) => {
    const limit = rateLimiter.check(getClientIp(req));
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Too many intake submissions from this connection. Please wait a few minutes or call (833) 473-9487 ext. 1008.',
      });
      return;
    }

    const parsed = buyerIntakeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        ok: false,
        error: firstIssue?.message || 'Please check your buyer intake fields and try again.',
        field: firstIssue?.path?.[0] ?? null,
      });
      return;
    }

    const input = parsed.data;

    // Silent honey-pot guard
    if (input.companyWebsite && input.companyWebsite.trim().length > 0) {
      res.status(200).json({
        ok: true,
        mandateId: `bm-filtered-${Date.now()}`,
        emailAlertSent: false,
        crmForwarded: false,
      });
      return;
    }

    try {
      const geo = await geocodeArea(input.cityArea);
      const persisted = await persistIntake(input, geo);
      if (!persisted.ok) {
        res.status(502).json({
          ok: false,
          error:
            persisted.error ||
            'Could not save your buyer intake right now. Please try again or call Nick at (833) 473-9487 ext. 1008.',
        });
        return;
      }

      const crmPayload: GrandStageLeadInput = {
        leadType: 'buyer_mandate',
        leadId: persisted.mandateId,
        source: 'washbizhub:/buy',
        name: input.fullName,
        email: input.email,
        phone: input.phone,
        targetState: geo.stateCode || 'US',
        budget: input.purchaseBudget,
        timeline: input.timeline,
        cleanbiGrade: 'N/A',
        propertyAddress: input.cityArea || geo.displayName,
        metadata: {
          travelRadius: input.travelRadius,
          storeType: input.storeType,
          experience: input.experience,
          cashAvailable: input.cashAvailable,
          financingPlan: input.financingPlan,
          bestContact: input.bestContact,
          mustHavesNotes: input.mustHavesNotes || '',
        },
      };

      const [adminEmailResult, buyerReceiptResult, crmResult] = await Promise.allSettled([
        sendAdminAlertEmail(persisted.mandateId, input, geo),
        sendBuyerReceiptEmail(persisted.mandateId, input, geo),
        forwardToCrm(crmPayload),
      ]);

      const adminLog =
        adminEmailResult.status === 'fulfilled' ? adminEmailResult.value : null;
      const buyerLog =
        buyerReceiptResult.status === 'fulfilled' ? buyerReceiptResult.value : null;
      const crmRes = crmResult.status === 'fulfilled' ? crmResult.value : null;

      if (adminLog) void recordEmailLog(adminLog).catch(() => undefined);
      if (buyerLog) void recordEmailLog(buyerLog).catch(() => undefined);

      // Never report success when the lead reached no durable channel:
      // in-memory-only mandates vanish on restart, so the buyer must be
      // told to retry / contact Nick directly instead of silently losing
      // the lead. A buyer receipt alone does not reach Nick.
      const reachedNick =
        persisted.firestorePersisted ||
        adminLog?.status === 'sent' ||
        Boolean(crmRes?.forwarded);
      if (!reachedNick) {
        console.error(
          `[BuyerIntakeRouter] Lead ${persisted.mandateId} reached no durable channel (firestore=${persisted.firestorePersisted}, adminEmail=${adminLog?.status ?? 'rejected'}, crmForwarded=${Boolean(crmRes?.forwarded)})`
        );
        res.status(502).json({
          ok: false,
          mandateId: persisted.mandateId,
          error:
            'We could not save your intake just now. Please try again in a few minutes, or email n.kremers@grandstageexits.com / call (833) 473-9487 ext. 1008 so Nick gets your criteria.',
        });
        return;
      }

      res.status(200).json({
        ok: true,
        mandateId: persisted.mandateId,
        firestorePersisted: persisted.firestorePersisted,
        geocoded: {
          lat: geo.lat,
          lng: geo.lng,
          stateCode: geo.stateCode,
          displayName: geo.displayName,
          source: geo.source,
        },
        emailAlertSent: adminLog?.status === 'sent',
        buyerReceiptSent: buyerLog?.status === 'sent',
        crmForwarded: Boolean(crmRes?.forwarded),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save buyer intake right now.';
      console.error('[BuyerIntakeRouter] POST /intake failed:', msg);
      res.status(500).json({
        ok: false,
        error: 'We hit a temporary error saving your intake. Please try again or call Nick at (833) 473-9487 ext. 1008.',
      });
    }
  });

  // 2. Public Zero-PII Live Verified Buyer Demand Query (GET /api/buyers/demand)
  router.get('/demand', async (req: Request, res: Response) => {
    const parsed = buyerDemandQuerySchema.safeParse({
      location: typeof req.query.location === 'string' ? req.query.location : '',
      city: typeof req.query.city === 'string' ? req.query.city : '',
      state: typeof req.query.state === 'string' ? req.query.state : '',
      lat: req.query.lat !== undefined && req.query.lat !== '' ? req.query.lat : undefined,
      lng: req.query.lng !== undefined && req.query.lng !== '' ? req.query.lng : undefined,
      price: req.query.price !== undefined && req.query.price !== '' ? req.query.price : undefined,
      storeType: typeof req.query.storeType === 'string' && req.query.storeType ? req.query.storeType : undefined,
    });

    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid buyer demand query parameters.' });
      return;
    }

    const q = parsed.data;
    try {
      let lat = q.lat ?? null;
      let lng = q.lng ?? null;
      let state = q.state;

      if ((lat === null || lng === null) && (q.location || q.city || q.state)) {
        const lookupText = q.location || [q.city, q.state].filter(Boolean).join(', ');
        // Fast non-network centroid/metro match first to keep GET /demand sub-100ms
        const geo = await geocodeArea(lookupText, { allowNetwork: false });
        if (lat === null) lat = geo.lat;
        if (lng === null) lng = geo.lng;
        if (!state && geo.stateCode && geo.stateCode !== 'US') state = geo.stateCode;
      }

      const signals = await listDemandSignals();
      const demand = aggregateBuyerDemandForMarket(signals, {
        location: q.location,
        city: q.city,
        state,
        lat,
        lng,
        askingPrice: q.price,
        storeType: q.storeType,
      });

      res.setHeader('Cache-Control', 'public, max-age=30');
      res.json({ ok: true, demand });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to compute buyer demand.';
      console.error('[BuyerIntakeRouter] GET /demand failed:', msg);
      res.status(500).json({ ok: false, error: 'Unable to load verified buyer demand right now.' });
    }
  });

  // 3. Admin/Broker-Only Buyer Mandates List (GET /api/buyers/mandates)
  router.get('/mandates', async (req: Request, res: Response) => {
    const auth = await deps.verifyAdmin(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, error: auth.error });
      return;
    }

    try {
      const firebaseToken = auth.role === 'admin' ? auth.idToken : undefined;
      const mandates = await listMandates(firebaseToken);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, mandates });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load buyer mandates.';
      console.error('[BuyerIntakeRouter] GET /mandates failed:', msg);
      res.status(500).json({ ok: false, error: 'Unable to load buyer mandates.' });
    }
  });

  // 4. Admin/Broker-Only Update Mandate Status/Notes (PATCH /api/buyers/mandates/:id)
  router.patch('/mandates/:id', async (req: Request, res: Response) => {
    const auth = await deps.verifyAdmin(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, error: auth.error });
      return;
    }

    const parsed = updateBuyerMandateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid status update payload.' });
      return;
    }

    const mandateId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!mandateId) {
      res.status(400).json({ ok: false, error: 'Invalid mandate ID.' });
      return;
    }

    try {
      const firebaseToken = auth.role === 'admin' ? auth.idToken : undefined;
      const result = await updateMandate(mandateId, parsed.data, firebaseToken);
      if (!result.ok) {
        res.status(404).json({ ok: false, error: 'Buyer mandate not found.' });
        return;
      }
      res.json({ ok: true, mandate: result.record, firestoreUpdated: result.firestoreUpdated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update mandate.';
      console.error('[BuyerIntakeRouter] PATCH /mandates/:id failed:', msg);
      res.status(500).json({ ok: false, error: 'Unable to update buyer mandate.' });
    }
  });

  // 5. Admin/Broker-Only 1-Click Blind Store Teaser & NDA Dispatch (POST /api/buyers/mandates/:id/send-teaser)
  router.post('/mandates/:id/send-teaser', async (req: Request, res: Response) => {
    const auth = await deps.verifyAdmin(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, error: auth.error });
      return;
    }

    const parsed = sendBlindTeaserSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        ok: false,
        error: firstIssue?.message || 'Please provide valid blind teaser details.',
      });
      return;
    }

    const mandateId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!mandateId) {
      res.status(400).json({ ok: false, error: 'Invalid mandate ID.' });
      return;
    }

    try {
      const firebaseToken = auth.role === 'admin' ? auth.idToken : undefined;
      const mandate = await getMandateById(mandateId, firebaseToken);
      if (!mandate) {
        res.status(404).json({
          ok: false,
          error: 'Buyer mandate not found in authorized store.',
        });
        return;
      }

      const emailLog = await sendBlindTeaserEmail(mandate, parsed.data);
      void recordEmailLog(emailLog).catch(() => undefined);

      const nowIso = new Date().toISOString();
      const dealSummary = `${parsed.data.dealHeadline} (${parsed.data.marketRegion})`.slice(0, 280);
      const updated = await updateMandate(
        mandateId,
        {
          status: 'nda_sent',
          teaserCount: (mandate.teaserCount ?? 0) + 1,
          lastTeaserSentAt: nowIso,
          lastTeaserDealSummary: dealSummary,
        },
        firebaseToken
      );

      res.status(emailLog.status === 'sent' ? 200 : 502).json({
        ok: emailLog.status === 'sent',
        error: emailLog.status === 'sent' ? undefined : emailLog.errorMessage || 'Email dispatch failed.',
        emailLog,
        mandate: updated.record ?? mandate,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send blind teaser.';
      console.error('[BuyerIntakeRouter] POST /mandates/:id/send-teaser failed:', msg);
      res.status(500).json({ ok: false, error: 'Unable to send blind store teaser right now.' });
    }
  });

  return router;
}
