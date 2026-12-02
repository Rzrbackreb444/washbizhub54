/**
 * WashBizHub Marketplace API Router:
 * - POST /api/marketplace/nda-signed : Records executed Mutual NDA receipt, computes SHA-256 signature hash,
 *   and emails broker alert + buyer NDA copy via Resend.
 * - POST /api/marketplace/mandate    : Receives 4-Pillar Smart Match Buyer Mandate (What/Where/Why/How)
 *   and emails structured acquisition alert to WashBizHub Broker Desk + buyer confirmation.
 */

import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import {
  dispatchViaResend,
  getAdminAlertRecipients,
  type EmailDispatchRecord,
} from '../services/emailService.ts';
import { recordActivityAlertInFirestore } from '../firestore-rest.ts';
import { ADMIN_ALERT_EMAIL } from '../../src/config/brand-constants.ts';
import {
  ARCHETYPE_LABELS,
  CORRIDOR_LABELS,
  FINANCING_LABELS,
  MANDATE_GOAL_LABELS,
  type BuyerFinancingStrategy,
  type BuyerMandateGoal,
  type MarketplaceArchetype,
  type MarketplaceCorridorType,
} from '../../src/engines/marketplace-matching.ts';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const marketplaceNdaSchema = z.object({
  listingId: z.string().trim().min(2).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  listingCodeName: z.string().trim().min(2).max(160),
  metroArea: z.string().trim().min(2).max(120),
  signerName: z.string().trim().min(2).max(120),
  signerEmail: z.string().trim().email().max(160),
  signerPhone: z.string().trim().min(7).max(40),
  buyerType: z.enum([
    'Individual Buyer',
    'Multi-Store Operator',
    'Private Investor / Fund',
    'SBA Lender / Advisor',
  ]),
  typedSignature: z.string().trim().min(2).max(120),
  agreedToNonCircumvention: z.literal(true),
  liquidCapitalConfirmed: z.boolean().optional().default(true),
});

export const marketplaceMandateSchema = z.object({
  mandateId: z.string().trim().min(2).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  buyerName: z.string().trim().min(2).max(120),
  buyerEmail: z.string().trim().email().max(160),
  buyerPhone: z.string().trim().max(40).optional().default(''),
  // WHAT
  archetypes: z
    .array(
      z.enum([
        'modernized_high_spin',
        'real_estate_included',
        'wdf_commercial',
        'unattended_card',
        'value_add_retool',
      ])
    )
    .max(5),
  minPrice: z.number().min(0).max(100_000_000),
  maxPrice: z.number().min(0).max(100_000_000),
  minMachines: z.number().int().min(0).max(500),
  minAnnualSde: z.number().min(0).max(50_000_000),
  realEstatePref: z.enum(['required', 'preferred', 'lease_only', 'either']),
  // WHERE
  targetStates: z.array(z.string().trim().min(2).max(3)).min(1).max(15),
  targetMetros: z.string().trim().max(200).optional().default(''),
  corridorType: z.enum([
    'urban_high_density',
    'suburban_anchor',
    'neighborhood_corner',
    'freestanding_pad',
    'any',
  ]),
  // WHY / WHAT FOR
  primaryGoal: z.enum([
    'semi_absentee_cashflow',
    'owner_operator_income',
    'value_add_retool_refi',
    'portfolio_rollup',
    'real_estate_tax_depreciation',
  ]),
  // HOW
  financingTypes: z
    .array(
      z.enum([
        'sba_7a',
        'sba_504_real_estate',
        'all_cash',
        'seller_financing',
        'equipment_retool_loan',
      ])
    )
    .min(1)
    .max(5),
  liquidCapital: z.number().min(0).max(100_000_000),
  timeline: z.enum(['immediate_30d', '1_3_months', '3_6_months', '6_12_months']),
  preApproved: z.boolean().optional().default(false),
  customNotes: z.string().trim().max(2000).optional().default(''),
  matchedCount: z.number().int().min(0).max(1000).optional().default(0),
});

export interface MarketplaceRouterDeps {
  resolveAppBaseUrl: (req: Request) => string;
  dispatchEmail?: typeof dispatchViaResend;
}

export function computeNdaSignatureHash(params: {
  listingId: string;
  signerEmail: string;
  typedSignature: string;
  signedAtIso: string;
}): string {
  const payload = `${params.listingId}|${params.signerEmail.toLowerCase()}|${params.typedSignature.trim()}|${params.signedAtIso}`;
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24).toUpperCase();
}

export function createMarketplaceRouter(deps: MarketplaceRouterDeps): Router {
  const router = express.Router();
  const sendEmail = deps.dispatchEmail ?? dispatchViaResend;

  // Per-IP lightweight rate limiter (30 requests / 15 min)
  const ipBuckets = new Map<string, { count: number; resetAt: number }>();
  function allowRate(req: Request): boolean {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = ipBuckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      ipBuckets.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
      return true;
    }
    if (bucket.count >= 30) return false;
    bucket.count += 1;
    return true;
  }

  router.post('/nda-signed', async (req: Request, res: Response) => {
    if (!allowRate(req)) {
      res.status(429).json({ ok: false, error: 'Too many NDA submissions. Please wait a few minutes.' });
      return;
    }

    const parsed = marketplaceNdaSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid NDA execution payload.',
      });
      return;
    }

    const data = parsed.data;
    const signedAtIso = new Date().toISOString();
    const signatureHash = computeNdaSignatureHash({
      listingId: data.listingId,
      signerEmail: data.signerEmail,
      typedSignature: data.typedSignature,
      signedAtIso,
    });
    const ndaReceiptId = `NDA-${signatureHash.slice(0, 10)}`;

    const adminRecipients = getAdminAlertRecipients();
    const alertTo = adminRecipients.to || ADMIN_ALERT_EMAIL;
    const alertCc = adminRecipients.cc.filter((c) => c.toLowerCase() !== alertTo.toLowerCase());
    const appBaseUrl = deps.resolveAppBaseUrl(req);

    const safeCodeName = escapeHtml(data.listingCodeName);
    const safeMetro = escapeHtml(data.metroArea);
    const safeSigner = escapeHtml(data.signerName);
    const safeEmail = escapeHtml(data.signerEmail);
    const safePhone = escapeHtml(data.signerPhone);
    const safeBuyerType = escapeHtml(data.buyerType);
    const safeSig = escapeHtml(data.typedSignature);

    const adminHtml = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:620px;margin:0 auto;background:#0A1628;color:#F8FAFC;border-radius:10px;overflow:hidden;border:1px solid #1E293B;">
        <div style="padding:20px 24px;border-bottom:1px solid #1E293B;background:#0F172A;">
          <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#C8A661;font-weight:700;">WashBizHub Marketplace · Executed Mutual NDA</div>
          <h2 style="margin:6px 0 0;font-size:20px;color:#FFFFFF;">${safeCodeName} (${safeMetro})</h2>
        </div>
        <div style="padding:22px 24px;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 14px;color:#CBD5E1;">A prospective buyer has executed a Mutual Non-Disclosure &amp; Non-Circumvention Agreement and unlocked the Confidential Data Vault.</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <tr><td style="padding:6px 0;color:#94A3B8;width:160px;">NDA Receipt ID</td><td style="padding:6px 0;font-family:monospace;color:#E5C989;font-weight:700;">${ndaReceiptId}</td></tr>
            <tr><td style="padding:6px 0;color:#94A3B8;">Signer Name</td><td style="padding:6px 0;color:#FFFFFF;font-weight:600;">${safeSigner}</td></tr>
            <tr><td style="padding:6px 0;color:#94A3B8;">Buyer Profile</td><td style="padding:6px 0;color:#E2E8F0;">${safeBuyerType}</td></tr>
            <tr><td style="padding:6px 0;color:#94A3B8;">Email</td><td style="padding:6px 0;color:#E2E8F0;">${safeEmail}</td></tr>
            <tr><td style="padding:6px 0;color:#94A3B8;">Phone</td><td style="padding:6px 0;color:#E2E8F0;">${safePhone}</td></tr>
            <tr><td style="padding:6px 0;color:#94A3B8;">Electronic Signature</td><td style="padding:6px 0;font-family:monospace;color:#FFFFFF;">/s/ ${safeSig}</td></tr>
            <tr><td style="padding:6px 0;color:#94A3B8;">SHA-256 Fingerprint</td><td style="padding:6px 0;font-family:monospace;color:#94A3B8;">${signatureHash}</td></tr>
            <tr><td style="padding:6px 0;color:#94A3B8;">Executed At (UTC)</td><td style="padding:6px 0;font-family:monospace;color:#94A3B8;">${signedAtIso}</td></tr>
          </table>
          <div style="margin-top:18px;">
            <a href="${escapeHtml(appBaseUrl)}/broker" style="display:inline-block;padding:10px 18px;background:#C8A661;color:#0A1628;text-decoration:none;border-radius:6px;font-weight:700;font-size:13px;">Open Broker Desk</a>
          </div>
        </div>
      </div>
    `;

    const buyerHtml = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:620px;margin:0 auto;background:#FFFFFF;color:#0F172A;border-radius:10px;overflow:hidden;border:1px solid #E2E8F0;">
        <div style="padding:20px 24px;background:#0A1628;color:#FFFFFF;">
          <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#C8A661;font-weight:700;">WashBizHub · Mutual NDA Execution Copy</div>
          <h2 style="margin:6px 0 0;font-size:19px;">Confidential Vault Unlocked: ${safeCodeName}</h2>
        </div>
        <div style="padding:22px 24px;font-size:14px;line-height:1.65;color:#334155;">
          <p>Hi ${safeSigner},</p>
          <p>This confirms your executed Mutual Non-Disclosure &amp; Non-Circumvention Agreement for <strong>${safeCodeName}</strong> (${safeMetro}).</p>
          <p style="background:#F8FAFC;border:1px solid #E2E8F0;padding:12px 14px;border-radius:8px;font-family:monospace;font-size:12px;color:#0F172A;">
            Receipt ID: ${ndaReceiptId}<br/>
            Signed By: /s/ ${safeSig}<br/>
            Verification Hash: ${signatureHash}<br/>
            Timestamp: ${signedAtIso}
          </p>
          <p><strong>Site Visit Protocol:</strong> Please do not speak with store attendants, customers, or the landlord regarding a sale. Reply directly to this email to schedule a private owner walkthrough or request 24-month water bills and tax transcripts.</p>
          <p style="margin-top:16px;"><a href="${escapeHtml(appBaseUrl)}/marketplace" style="display:inline-block;padding:10px 18px;background:#0A1628;color:#FFFFFF;text-decoration:none;border-radius:6px;font-weight:700;font-size:13px;">Return to WashBizHub Marketplace</a></p>
        </div>
      </div>
    `;

    const logs: EmailDispatchRecord[] = [];
    const adminLog = await sendEmail({
      templateKey: 'buyer_intake_admin_alert',
      to: alertTo,
      cc: alertCc,
      subject: `[NDA Executed] ${data.listingCodeName} — ${data.signerName} (${ndaReceiptId})`,
      html: adminHtml,
      text: `Mutual NDA Executed (${ndaReceiptId})\nListing: ${data.listingCodeName} (${data.metroArea})\nSigner: ${data.signerName} (${data.buyerType})\nEmail: ${data.signerEmail}\nPhone: ${data.signerPhone}\nSignature: /s/ ${data.typedSignature}\nHash: ${signatureHash}\nUTC: ${signedAtIso}`,
      replyTo: data.signerEmail,
      metadataSummary: `Marketplace NDA ${ndaReceiptId} | ${data.listingId} | ${data.signerName}`,
    });
    logs.push(adminLog);

    const buyerLog = await sendEmail({
      templateKey: 'buyer_intake_autoresponder',
      to: data.signerEmail,
      subject: `Executed NDA Copy — ${data.listingCodeName} (${ndaReceiptId})`,
      html: buyerHtml,
      text: `Hi ${data.signerName}, your Mutual NDA (${ndaReceiptId}) for ${data.listingCodeName} (${data.metroArea}) is confirmed. Hash: ${signatureHash}.`,
      replyTo: 'nick@washbizhub.com',
      metadataSummary: `Buyer NDA Copy ${ndaReceiptId} | ${data.listingId}`,
    });
    logs.push(buyerLog);

    void recordActivityAlertInFirestore({
      id: `alt-nda-${Date.now()}-${signatureHash.slice(0, 6).toLowerCase()}`,
      eventType: 'nda_signed',
      title: `Mutual NDA Executed — ${data.listingCodeName}`,
      summary: `${data.signerName} (${data.buyerType}) signed NDA ${ndaReceiptId} for ${data.listingCodeName} (${data.metroArea}).`,
      actorEmail: data.signerEmail,
      address: `${data.listingCodeName} · ${data.metroArea}`,
      cleanbiGrade: '',
      cleanbiScore: 0,
      amountCents: 0,
      emailAlertStatus: adminLog.status === 'sent' ? 'sent' : 'failed',
    }).catch(() => undefined);

    res.json({
      ok: true,
      ndaReceiptId,
      signatureHash,
      signedAtIso,
      emailDelivered: adminLog.status === 'sent',
      logs,
    });
  });

  router.post('/mandate', async (req: Request, res: Response) => {
    if (!allowRate(req)) {
      res.status(429).json({ ok: false, error: 'Too many Smart Match submissions. Please wait a few minutes.' });
      return;
    }

    const parsed = marketplaceMandateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid Smart Match mandate payload.',
      });
      return;
    }

    const m = parsed.data;
    const adminRecipients = getAdminAlertRecipients();
    const alertTo = adminRecipients.to || ADMIN_ALERT_EMAIL;
    const alertCc = adminRecipients.cc.filter((c) => c.toLowerCase() !== alertTo.toLowerCase());
    const appBaseUrl = deps.resolveAppBaseUrl(req);

    const archetypeText =
      m.archetypes.length > 0
        ? m.archetypes.map((a) => ARCHETYPE_LABELS[a as MarketplaceArchetype]).join(', ')
        : 'All Store Archetypes';
    const financingText = m.financingTypes
      .map((f) => FINANCING_LABELS[f as BuyerFinancingStrategy])
      .join(', ');
    const goalText = MANDATE_GOAL_LABELS[m.primaryGoal as BuyerMandateGoal];
    const corridorText = CORRIDOR_LABELS[m.corridorType as MarketplaceCorridorType];
    const priceRangeText = `$${Math.round(m.minPrice).toLocaleString()} – $${Math.round(m.maxPrice).toLocaleString()}`;
    const liquidText = `$${Math.round(m.liquidCapital).toLocaleString()}`;
    const statesText = m.targetStates.join(', ');

    const adminHtml = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:640px;margin:0 auto;background:#0A1628;color:#F8FAFC;border-radius:10px;overflow:hidden;border:1px solid #1E293B;">
        <div style="padding:20px 24px;border-bottom:1px solid #1E293B;background:#0F172A;">
          <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#C8A661;font-weight:700;">WashBizHub Marketplace · Smart Match Buyer Mandate</div>
          <h2 style="margin:6px 0 0;font-size:20px;color:#FFFFFF;">${escapeHtml(m.buyerName)} — ${escapeHtml(statesText)} (${escapeHtml(priceRangeText)})</h2>
        </div>
        <div style="padding:22px 24px;font-size:14px;line-height:1.6;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <tr><td style="padding:7px 0;color:#C8A661;font-weight:700;width:150px;">WHAT (Asset)</td><td style="padding:7px 0;color:#FFFFFF;">${escapeHtml(archetypeText)} · Min ${m.minMachines} machines · Min $${Math.round(m.minAnnualSde).toLocaleString()} SDE · Real Estate: ${escapeHtml(m.realEstatePref)}</td></tr>
            <tr><td style="padding:7px 0;color:#C8A661;font-weight:700;">WHERE (Market)</td><td style="padding:7px 0;color:#FFFFFF;">States: ${escapeHtml(statesText)}${m.targetMetros ? ` · Metros: ${escapeHtml(m.targetMetros)}` : ''} · ${escapeHtml(corridorText)}</td></tr>
            <tr><td style="padding:7px 0;color:#C8A661;font-weight:700;">WHY (Thesis)</td><td style="padding:7px 0;color:#FFFFFF;">${escapeHtml(goalText)}</td></tr>
            <tr><td style="padding:7px 0;color:#C8A661;font-weight:700;">HOW (Capital)</td><td style="padding:7px 0;color:#FFFFFF;">${escapeHtml(financingText)} · Liquid Cash: ${escapeHtml(liquidText)} · Pre-Approved: ${m.preApproved ? 'Yes' : 'Not Yet'} · Timeline: ${escapeHtml(m.timeline)}</td></tr>
            <tr><td style="padding:7px 0;color:#94A3B8;">Buyer Contact</td><td style="padding:7px 0;color:#E2E8F0;">${escapeHtml(m.buyerEmail)}${m.buyerPhone ? ` · ${escapeHtml(m.buyerPhone)}` : ''}</td></tr>
            ${m.customNotes ? `<tr><td style="padding:7px 0;color:#94A3B8;vertical-align:top;">Mandate Notes</td><td style="padding:7px 0;color:#CBD5E1;">${escapeHtml(m.customNotes)}</td></tr>` : ''}
          </table>
          <div style="margin-top:18px;">
            <a href="${escapeHtml(appBaseUrl)}/broker" style="display:inline-block;padding:10px 18px;background:#C8A661;color:#0A1628;text-decoration:none;border-radius:6px;font-weight:700;font-size:13px;">View Buyer Mandate in Broker CRM</a>
          </div>
        </div>
      </div>
    `;

    const buyerHtml = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:620px;margin:0 auto;background:#FFFFFF;color:#0F172A;border-radius:10px;overflow:hidden;border:1px solid #E2E8F0;">
        <div style="padding:20px 24px;background:#0A1628;color:#FFFFFF;">
          <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#C8A661;font-weight:700;">WashBizHub Marketplace · Smart Match Alerts Active</div>
          <h2 style="margin:6px 0 0;font-size:19px;">Your Acquisition Mandate Is Registered</h2>
        </div>
        <div style="padding:22px 24px;font-size:14px;line-height:1.65;color:#334155;">
          <p>Hi ${escapeHtml(m.buyerName)},</p>
          <p>We have registered your <strong>What / Where / Why / How</strong> acquisition criteria on WashBizHub. Whenever an off-market or confidential listing matches your profile, Nicholas Kremers &amp; the WashBizHub Brokerage Desk will notify you directly before public syndication.</p>
          <ul style="padding-left:18px;margin:12px 0;color:#0F172A;">
            <li><strong>What:</strong> ${escapeHtml(archetypeText)} (${escapeHtml(priceRangeText)})</li>
            <li><strong>Where:</strong> ${escapeHtml(statesText)}${m.targetMetros ? ` (${escapeHtml(m.targetMetros)})` : ''}</li>
            <li><strong>Why:</strong> ${escapeHtml(goalText)}</li>
            <li><strong>How:</strong> ${escapeHtml(financingText)} · ${escapeHtml(liquidText)} liquid capital</li>
          </ul>
          <p style="margin-top:16px;"><a href="${escapeHtml(appBaseUrl)}/marketplace" style="display:inline-block;padding:10px 18px;background:#0A1628;color:#FFFFFF;text-decoration:none;border-radius:6px;font-weight:700;font-size:13px;">Explore Live Marketplace Listings</a></p>
        </div>
      </div>
    `;

    const logs: EmailDispatchRecord[] = [];
    const adminLog = await sendEmail({
      templateKey: 'buyer_intake_admin_alert',
      to: alertTo,
      cc: alertCc,
      subject: `[Smart Match Mandate] ${m.buyerName} · ${statesText} · ${priceRangeText}`,
      html: adminHtml,
      text: `Smart Match Mandate (${m.mandateId})\nBuyer: ${m.buyerName} (${m.buyerEmail} ${m.buyerPhone})\nWHAT: ${archetypeText} | ${priceRangeText} | Min ${m.minMachines} machines | Min $${m.minAnnualSde} SDE\nWHERE: ${statesText} ${m.targetMetros} (${corridorText})\nWHY: ${goalText}\nHOW: ${financingText} | Liquid ${liquidText} | Timeline ${m.timeline}\nNotes: ${m.customNotes}`,
      replyTo: m.buyerEmail,
      metadataSummary: `Smart Match Mandate ${m.mandateId} | ${m.buyerName} | ${statesText}`,
    });
    logs.push(adminLog);

    const buyerLog = await sendEmail({
      templateKey: 'buyer_intake_autoresponder',
      to: m.buyerEmail,
      subject: `Smart Match Alerts Active — WashBizHub Laundromat Marketplace`,
      html: buyerHtml,
      text: `Hi ${m.buyerName}, your WashBizHub Smart Match criteria (${statesText}, ${priceRangeText}) are active. We will alert you when matching off-market listings arrive.`,
      replyTo: 'nick@washbizhub.com',
      metadataSummary: `Smart Match Confirmation ${m.mandateId} | ${m.buyerEmail}`,
    });
    logs.push(buyerLog);

    res.json({
      ok: true,
      mandateId: m.mandateId,
      emailDelivered: adminLog.status === 'sent',
      logs,
    });
  });

  return router;
}
