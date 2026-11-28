import crypto from 'node:crypto';
import {
  ADMIN_ALERT_EMAIL,
  BRAND_NAME,
  LEGAL_COPY,
  SCORE_NAME,
  VERIFIED_METRICS,
} from '../src/config/brand-constants.ts';
import { PRICING_TIERS, type PricingTierId } from '../src/config/pricing.ts';

export type EmailTemplateKey =
  | 'buyer_intake_autoresponder'
  | 'buyer_intake_admin_alert'
  | 'seller_intake_autoresponder'
  | 'seller_intake_admin_alert'
  | 'free_grade_day0'
  | 'free_grade_day2'
  | 'free_grade_day5'
  | 'purchase_receipt';

export interface EmailDispatchRecord {
  id: string;
  templateKey: EmailTemplateKey;
  to: string;
  subject: string;
  status: 'sent' | 'failed' | 'queued';
  provider: 'resend';
  providerMessageId: string;
  errorMessage: string;
  metadataSummary: string;
}

export interface RenderedEmail {
  templateKey: EmailTemplateKey;
  subject: string;
  html: string;
  text: string;
}

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getUnsubscribeSecret(): string {
  return process.env.UNSUBSCRIBE_SECRET || RUNTIME_FALLBACK_SECRET;
}

export function createUnsubscribeToken(email: string): string {
  const normalized = email.trim().toLowerCase();
  return crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(normalized)
    .digest('hex')
    .slice(0, 32);
}

export function verifyUnsubscribeToken(email: string, token: string): boolean {
  const expected = createUnsubscribeToken(email);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(token.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function wrapBrandedLayout(params: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  appBaseUrl: string;
  unsubscribeUrl?: string;
}): string {
  const safeBase = escapeHtml(params.appBaseUrl.replace(/\/+$/, ''));
  const unsubHtml = params.unsubscribeUrl
    ? `<p style="margin:8px 0 0 0;font-size:12px;color:#64748b;">Don't want follow-up emails? <a href="${escapeHtml(
        params.unsubscribeUrl
      )}" style="color:#0A1628;text-decoration:underline;">Unsubscribe in one click</a>.</p>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(params.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0A1628;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(params.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F8FAFC;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:#0A1628;padding:20px 28px;border-bottom:3px solid #C8A661;">
              <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;color:#ffffff;">${BRAND_NAME}</div>
              <div style="font-size:11px;letter-spacing:0.08em;color:#2BB5B2;margin-top:2px;">STRATEGY &middot; FUNDING &middot; GROWTH</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 16px 0;font-size:21px;line-height:1.3;color:#0A1628;">${escapeHtml(
                params.heading
              )}</h1>
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;padding:18px 28px;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:12px;color:#475569;line-height:1.5;">
                ${escapeHtml(LEGAL_COPY.trademarkFooter)}<br />
                Community of ${VERIFIED_METRICS.facebookCommunityMembers} operators &middot; ${
    VERIFIED_METRICS.laundromatsMapped
  } laundromats mapped.<br />
                <a href="${safeBase}/refund-policy" style="color:#0A1628;text-decoration:underline;">30-Day Refund Policy</a>
                &middot;
                <a href="${safeBase}/buyers" style="color:#0A1628;text-decoration:underline;">Buyer List</a>
              </p>
              ${unsubHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderBuyerIntakeAutoResponder(params: {
  name: string;
  targetStates: string[];
  targetLocation?: string;
  minBudget: number;
  maxBudget: number;
  liquidCapital: number;
  timeline: string;
  serviceInterests: string[];
  appBaseUrl: string;
}): RenderedEmail {
  const safeName = escapeHtml(params.name);
  const statesStr = params.targetStates.join(', ');
  const interestsStr =
    params.serviceInterests.length > 0 ? params.serviceInterests.join(', ') : 'Acquisition deal flow';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">Hi ${safeName},</p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#334155;">
      Your laundromat acquisition mandate is now logged in the ${BRAND_NAME} private buyer roster. When an off-market or verified listing matches your market and capital range, our desk will reach out directly.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:6px;margin:16px 0;background-color:#F8FAFC;">
      <tr><td style="padding:14px 16px;font-size:13px;line-height:1.7;color:#0A1628;">
        <strong>Target States:</strong> ${escapeHtml(statesStr)}${
          params.targetLocation ? ` (${escapeHtml(params.targetLocation)})` : ''
        }<br />
        <strong>Budget Range:</strong> ${fmtUsd(params.minBudget)} &ndash; ${fmtUsd(params.maxBudget)}<br />
        <strong>Liquid Cash:</strong> ${fmtUsd(params.liquidCapital)}<br />
        <strong>Timeline:</strong> ${escapeHtml(params.timeline)}<br />
        <strong>Support Requested:</strong> ${escapeHtml(interestsStr)}
      </td></tr>
    </table>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
      Evaluating an address right now? Run a free 30-second ${SCORE_NAME}™ location grade anytime before you make an offer.
    </p>
    <a href="${escapeHtml(
      params.appBaseUrl
    )}" style="display:inline-block;background-color:#0A1628;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:6px;">Score an Address Free</a>
  `;

  return {
    templateKey: 'buyer_intake_autoresponder',
    subject: `WashBizHub Buyer Roster Confirmation — ${statesStr}`,
    html: wrapBrandedLayout({
      preheader: `Your laundromat buyer criteria for ${statesStr} is logged.`,
      heading: 'Your Buyer Mandate Is Logged',
      bodyHtml,
      appBaseUrl: params.appBaseUrl,
    }),
    text: [
      `Hi ${params.name},`,
      ``,
      `Your laundromat buyer mandate is now logged in the WashBizHub private buyer roster.`,
      `Target States: ${statesStr}${params.targetLocation ? ` (${params.targetLocation})` : ''}`,
      `Budget: ${fmtUsd(params.minBudget)} - ${fmtUsd(params.maxBudget)} | Liquid: ${fmtUsd(params.liquidCapital)}`,
      `Timeline: ${params.timeline}`,
      `Support Requested: ${interestsStr}`,
      ``,
      `Run a free 30-second CLEANBI grade anytime at ${params.appBaseUrl}`,
      LEGAL_COPY.trademarkFooter,
    ].join('\n'),
  };
}

export function renderBuyerIntakeAdminAlert(params: {
  buyerId: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  targetStates: string[];
  targetLocation: string;
  minBudget: number;
  maxBudget: number;
  budgetLabel?: string;
  liquidCapital: number;
  liquidCashLabel?: string;
  timeline: string;
  hotBuyer?: boolean;
  serviceInterests: string[];
  notes: string;
  appBaseUrl: string;
}): RenderedEmail {
  const statesStr = params.targetStates.join(', ');
  const interestsStr =
    params.serviceInterests.length > 0 ? params.serviceInterests.join(', ') : 'None selected';
  const budgetStr =
    params.budgetLabel || `${fmtUsd(params.minBudget)} – ${fmtUsd(params.maxBudget)}`;
  const liquidStr = params.liquidCashLabel || fmtUsd(params.liquidCapital);
  const hotBanner = params.hotBuyer
    ? `<div style="margin:0 0 14px 0;padding:10px 14px;border-radius:6px;background-color:#FEF3C7;border:1px solid #F59E0B;color:#92400E;font-size:13px;font-weight:700;">HOT BUYER ALERT &mdash; $100k+ liquid cash &amp; ready within 0&ndash;3 months.</div>`
    : '';

  const bodyHtml = `
    ${hotBanner}
    <p style="margin:0 0 14px 0;font-size:14px;color:#334155;">
      A new buyer submitted the public <strong>/buyers</strong> intake form and was saved as <strong>WashBizHub Only</strong>.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:6px;background-color:#F8FAFC;">
      <tr><td style="padding:14px 16px;font-size:13px;line-height:1.75;color:#0A1628;">
        <strong>Name:</strong> ${escapeHtml(params.name)}${params.hotBuyer ? ' &middot; <strong>[HOT BUYER]</strong>' : ''}<br />
        <strong>Contact:</strong> ${escapeHtml(params.contact)}<br />
        <strong>Target Market:</strong> ${escapeHtml(statesStr)}${
          params.targetLocation ? ` (${escapeHtml(params.targetLocation)})` : ''
        }<br />
        <strong>Budget:</strong> ${escapeHtml(budgetStr)}<br />
        <strong>Liquid Cash:</strong> ${escapeHtml(liquidStr)}<br />
        <strong>Timeline:</strong> ${escapeHtml(params.timeline)}<br />
        <strong>Advisory Interests:</strong> ${escapeHtml(interestsStr)}<br />
        <strong>Notes:</strong> ${escapeHtml(params.notes || 'None')}<br />
        <strong>Record ID:</strong> ${escapeHtml(params.buyerId)}
      </td></tr>
    </table>
    <div style="margin-top:18px;">
      <a href="${escapeHtml(
        params.appBaseUrl.replace(/\/+$/, '')
      )}/broker" style="display:inline-block;background-color:#0A1628;color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 18px;border-radius:6px;">Open Broker Desk</a>
    </div>
  `;

  return {
    templateKey: 'buyer_intake_admin_alert',
    subject: `${params.hotBuyer ? '[HOT BUYER] ' : '[WashBizHub Buyer Lead] '}${params.name} — ${statesStr} (${budgetStr})`,
    html: wrapBrandedLayout({
      preheader: `${params.hotBuyer ? 'HOT BUYER: ' : 'New buyer lead: '}${params.name} (${statesStr}, liquid ${liquidStr})`,
      heading: `${params.hotBuyer ? 'Hot Buyer Lead: ' : 'New Public Buyer Lead: '}${params.name}`,
      bodyHtml,
      appBaseUrl: params.appBaseUrl,
    }),
    text: [
      `New WashBizHub Public Buyer Lead (WashBizHub Only)${params.hotBuyer ? ' [HOT BUYER]' : ''}`,
      `Name: ${params.name}`,
      `Contact: ${params.contact}`,
      `Target: ${statesStr}${params.targetLocation ? ` (${params.targetLocation})` : ''}`,
      `Budget: ${budgetStr} | Liquid: ${liquidStr}`,
      `Timeline: ${params.timeline} | Interests: ${interestsStr}`,
      `Notes: ${params.notes || 'None'}`,
      `Record ID: ${params.buyerId}`,
    ].join('\n'),
  };
}

export function renderSellerIntakeAutoResponder(params: {
  sellerName: string;
  storeAddress: string;
  askingPrice: number;
  needValuation: boolean;
  monthlyGross: number;
  sellingTimeline: string;
  sellerInterests: string[];
  appBaseUrl: string;
}): RenderedEmail {
  const safeName = escapeHtml(params.sellerName);
  const askingDisplay = params.needValuation || params.askingPrice <= 0
    ? 'Confidential Valuation / BOV Requested'
    : fmtUsd(params.askingPrice);
  const interestsStr =
    params.sellerInterests.length > 0 ? params.sellerInterests.join(', ') : 'Confidential Exit Review';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">Hi ${safeName},</p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#334155;">
      Your confidential laundromat seller &amp; valuation intake has been received by the ${BRAND_NAME} Broker Desk. Nothing is published publicly—every inquiry stays strictly NDA-gated.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:6px;margin:16px 0;background-color:#F8FAFC;">
      <tr><td style="padding:14px 16px;font-size:13px;line-height:1.75;color:#0A1628;">
        <strong>Store Location / Market:</strong> ${escapeHtml(params.storeAddress)}<br />
        <strong>Target Price / Valuation:</strong> ${escapeHtml(askingDisplay)}<br />
        <strong>Monthly Gross Revenue:</strong> ${fmtUsd(params.monthlyGross)}/mo<br />
        <strong>Selling Timeline:</strong> ${escapeHtml(params.sellingTimeline)}<br />
        <strong>Support Requested:</strong> ${escapeHtml(interestsStr)}
      </td></tr>
    </table>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
      Our desk will cross-match your store against verified, proof-of-funds buyers in your market and follow up confidentially.
    </p>
  `;

  return {
    templateKey: 'seller_intake_autoresponder',
    subject: `WashBizHub Confidential Seller & Valuation Intake Received`,
    html: wrapBrandedLayout({
      preheader: `Confidential valuation & buyer-matching request logged for ${params.storeAddress}.`,
      heading: 'Your Confidential Seller Intake Is Logged',
      bodyHtml,
      appBaseUrl: params.appBaseUrl,
    }),
    text: [
      `Hi ${params.sellerName},`,
      ``,
      `Your confidential laundromat seller & valuation intake has been logged by the WashBizHub Broker Desk.`,
      `Store Location: ${params.storeAddress}`,
      `Target Price: ${askingDisplay}`,
      `Monthly Gross: ${fmtUsd(params.monthlyGross)}/mo`,
      `Timeline: ${params.sellingTimeline}`,
      `Support Requested: ${interestsStr}`,
      ``,
      `Nothing is published publicly. Our desk will follow up confidentially.`,
      LEGAL_COPY.trademarkFooter,
    ].join('\n'),
  };
}

export function renderSellerIntakeAdminAlert(params: {
  dealId: string;
  sellerName: string;
  sellerEmail: string;
  sellerPhone: string;
  storeAddress: string;
  city: string;
  state: string;
  askingPrice: number;
  needValuation: boolean;
  monthlyGross: number;
  monthlyRent: number;
  leaseYearsRemaining: number;
  realEstateIncluded: boolean;
  washerCount: number;
  dryerCount: number;
  avgEquipmentAgeYears: number;
  sellingTimeline: string;
  motivatedSeller: boolean;
  sellerInterests: string[];
  notes: string;
  appBaseUrl: string;
}): RenderedEmail {
  const askingDisplay = params.needValuation || params.askingPrice <= 0
    ? 'Need Valuation / BOV'
    : fmtUsd(params.askingPrice);
  const interestsStr =
    params.sellerInterests.length > 0 ? params.sellerInterests.join(', ') : 'None selected';
  const motivatedBanner = params.motivatedSeller
    ? `<div style="margin:0 0 14px 0;padding:10px 14px;border-radius:6px;background-color:#DCFCE7;border:1px solid #16A34A;color:#14532D;font-size:13px;font-weight:700;">MOTIVATED SELLER ALERT &mdash; Targeting sale within 0&ndash;6 months.</div>`
    : '';

  const bodyHtml = `
    ${motivatedBanner}
    <p style="margin:0 0 14px 0;font-size:14px;color:#334155;">
      A store owner submitted the confidential <strong>/sellers</strong> intake form and was logged into Seller Deals as <strong>WashBizHub Only</strong>.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:6px;background-color:#F8FAFC;">
      <tr><td style="padding:14px 16px;font-size:13px;line-height:1.75;color:#0A1628;">
        <strong>Seller:</strong> ${escapeHtml(params.sellerName)}${params.motivatedSeller ? ' &middot; <strong>[MOTIVATED SELLER]</strong>' : ''}<br />
        <strong>Contact:</strong> ${escapeHtml(params.sellerPhone)} &middot; ${escapeHtml(params.sellerEmail)}<br />
        <strong>Store Address / Market:</strong> ${escapeHtml(params.storeAddress)} (${escapeHtml(params.city)}, ${escapeHtml(params.state)})<br />
        <strong>Asking Price:</strong> ${escapeHtml(askingDisplay)}<br />
        <strong>Monthly Gross:</strong> ${fmtUsd(params.monthlyGross)}/mo (${fmtUsd(params.monthlyGross * 12)}/yr)<br />
        <strong>Monthly Rent (Base + NNN):</strong> ${fmtUsd(params.monthlyRent)}/mo &middot; <strong>Lease Left:</strong> ${params.leaseYearsRemaining} yrs<br />
        <strong>Real Estate Included:</strong> ${params.realEstateIncluded ? 'Yes' : 'No (Leased)'}<br />
        <strong>Equipment Mix:</strong> ${params.washerCount} washers / ${params.dryerCount} dryers (Avg age: ${params.avgEquipmentAgeYears} yrs)<br />
        <strong>Selling Timeline:</strong> ${escapeHtml(params.sellingTimeline)}<br />
        <strong>Interests:</strong> ${escapeHtml(interestsStr)}<br />
        <strong>Notes:</strong> ${escapeHtml(params.notes || 'None')}<br />
        <strong>Deal ID:</strong> ${escapeHtml(params.dealId)}
      </td></tr>
    </table>
    <div style="margin-top:18px;">
      <a href="${escapeHtml(
        params.appBaseUrl.replace(/\/+$/, '')
      )}/broker" style="display:inline-block;background-color:#0A1628;color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 18px;border-radius:6px;">Open Seller Pipeline in Broker Desk</a>
    </div>
  `;

  return {
    templateKey: 'seller_intake_admin_alert',
    subject: `${params.motivatedSeller ? '[MOTIVATED SELLER] ' : '[WashBizHub Seller Lead] '}${params.city}, ${params.state} — ${askingDisplay}`,
    html: wrapBrandedLayout({
      preheader: `Confidential seller intake: ${params.storeAddress} (${askingDisplay})`,
      heading: `${params.motivatedSeller ? 'Motivated Seller Lead: ' : 'New Seller Lead: '}${params.city}, ${params.state}`,
      bodyHtml,
      appBaseUrl: params.appBaseUrl,
    }),
    text: [
      `New WashBizHub Confidential Seller Lead (WashBizHub Only)${params.motivatedSeller ? ' [MOTIVATED SELLER]' : ''}`,
      `Seller: ${params.sellerName} | ${params.sellerPhone} | ${params.sellerEmail}`,
      `Store: ${params.storeAddress} (${params.city}, ${params.state})`,
      `Asking: ${askingDisplay} | Monthly Gross: ${fmtUsd(params.monthlyGross)}/mo`,
      `Rent: ${fmtUsd(params.monthlyRent)}/mo | Lease: ${params.leaseYearsRemaining} yrs | RE Included: ${params.realEstateIncluded ? 'Yes' : 'No'}`,
      `Equipment: ${params.washerCount} washers / ${params.dryerCount} dryers (${params.avgEquipmentAgeYears} yrs avg)`,
      `Timeline: ${params.sellingTimeline} | Interests: ${interestsStr}`,
      `Notes: ${params.notes || 'None'}`,
      `Deal ID: ${params.dealId}`,
    ].join('\n'),
  };
}

export function renderFreeGradeDripEmail(params: {
  day: 0 | 2 | 5;
  recipientEmail: string;
  address: string;
  grade: string;
  score: number;
  renterDensityPercent: number;
  competitorsWithin1_5Miles: number;
  appBaseUrl: string;
}): RenderedEmail {
  const base = params.appBaseUrl.replace(/\/+$/, '');
  const token = createUnsubscribeToken(params.recipientEmail);
  const unsubscribeUrl = `${base}/unsubscribe?email=${encodeURIComponent(
    params.recipientEmail
  )}&token=${encodeURIComponent(token)}`;
  const safeAddr = escapeHtml(params.address);
  const safeGrade = escapeHtml(params.grade);

  if (params.day === 0) {
    const bodyHtml = `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">
        Here is your free ${SCORE_NAME}™ location grade summary for <strong>${safeAddr}</strong>:
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:6px;background-color:#F8FAFC;margin:16px 0;">
        <tr><td style="padding:16px;font-size:14px;line-height:1.7;color:#0A1628;">
          <strong>${SCORE_NAME}™ Grade:</strong> ${safeGrade} (${params.score}/100)<br />
          <strong>Renter Density:</strong> ${params.renterDensityPercent}%<br />
          <strong>Nearby Competitors (1.5 mi):</strong> ${params.competitorsWithin1_5Miles}
        </td></tr>
      </table>
      <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
        Want the full competitor radius breakdown, rent-to-revenue ceiling, and vend pricing range for this address? Unlock the ${PRICING_TIERS.full_cleanbi.name} for ${PRICING_TIERS.full_cleanbi.priceDisplay}.
      </p>
      <a href="${escapeHtml(base)}/?address=${encodeURIComponent(
        params.address
      )}#pricing" style="display:inline-block;background-color:#C8A661;color:#0A1628;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:6px;">Get Full ${SCORE_NAME}™ Report — $49</a>
    `;

    return {
      templateKey: 'free_grade_day0',
      subject: `Your CLEANBI™ Grade (${params.grade}) for ${params.address}`,
      html: wrapBrandedLayout({
        preheader: `Grade ${params.grade} (${params.score}/100) for ${params.address}.`,
        heading: `CLEANBI™ Free Grade: ${params.grade}`,
        bodyHtml,
        appBaseUrl: params.appBaseUrl,
        unsubscribeUrl,
      }),
      text: [
        `Your CLEANBI™ Grade for ${params.address}: ${params.grade} (${params.score}/100)`,
        `Renter Density: ${params.renterDensityPercent}% | Nearby Competitors: ${params.competitorsWithin1_5Miles}`,
        `Upgrade to the $49 Full CLEANBI Report at ${base}`,
        `Unsubscribe: ${unsubscribeUrl}`,
      ].join('\n'),
    };
  }

  if (params.day === 2) {
    const bodyHtml = `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">
        Before you sign an LOI on <strong>${safeAddr}</strong> (Grade ${safeGrade}), verify these 3 numbers every experienced laundromat operator checks first:
      </p>
      <ol style="margin:0 0 18px 0;padding-left:20px;font-size:14px;line-height:1.8;color:#334155;">
        <li><strong>24 months of municipal water &amp; sewer bills</strong> — gallons consumed reveal actual wash turns better than any seller spreadsheet.</li>
        <li><strong>Remaining lease horizon &amp; rent ratio</strong> — target 10+ years including options and total rent under 20% of verified gross.</li>
        <li><strong>Boiler, drain, and machine extract G-force</strong> — catch deferred CapEx before it eats Year 1 cash flow.</li>
      </ol>
      <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
        No hype, no broker spin—just verify the deal math before making an offer.
      </p>
      <a href="${escapeHtml(base)}/#simulator" style="display:inline-block;background-color:#0A1628;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:6px;">Stress-Test the Numbers</a>
    `;

    return {
      templateKey: 'free_grade_day2',
      subject: `3 numbers to verify before offering on ${params.address}`,
      html: wrapBrandedLayout({
        preheader: 'Water bills, lease horizon, and CapEx checks before signing an LOI.',
        heading: 'Underwriting Checklist Before You Offer',
        bodyHtml,
        appBaseUrl: params.appBaseUrl,
        unsubscribeUrl,
      }),
      text: [
        `3 numbers to verify on ${params.address} (Grade ${params.grade}):`,
        `1. 24 months of municipal water & sewer bills`,
        `2. 10+ year lease horizon and rent under 20% of gross`,
        `3. Boiler, drains, and machine extract G-force`,
        `Stress-test your deal at ${base}/#simulator`,
        `Unsubscribe: ${unsubscribeUrl}`,
      ].join('\n'),
    };
  }

  // Day 5: Acquisition Memo offer
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">
      Still evaluating <strong>${safeAddr}</strong> (CLEANBI™ Grade ${safeGrade}) or comparing a shortlist of stores?
    </p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#334155;">
      Our <strong>${PRICING_TIERS.acquisition_memo.name} (${PRICING_TIERS.acquisition_memo.priceDisplay})</strong> packages the full CLEANBI™ location dossier, SDE valuation multiple range, water-bill verification worksheet, and lease risk flags in one buyer-side document—backed by our 30-day money-back guarantee.
    </p>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
      Comparing several deals? Pro is ${PRICING_TIERS.pro_monthly.priceDisplay} with 5 Memos included and a 30-day money-back guarantee.
    </p>
    <a href="${escapeHtml(base)}/#pricing" style="display:inline-block;background-color:#0A1628;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:6px;">See the $129 Acquisition Memo</a>
  `;

  return {
    templateKey: 'free_grade_day5',
    subject: `Ready to underwrite ${params.address}? ($129 Acquisition Memo)`,
    html: wrapBrandedLayout({
      preheader: 'Buyer-side Acquisition Memo with 30-day money-back guarantee.',
      heading: 'Pay Only When the Deal Earns It',
      bodyHtml,
      appBaseUrl: params.appBaseUrl,
      unsubscribeUrl,
    }),
    text: [
      `Still evaluating ${params.address} (Grade ${params.grade})?`,
      `Order the $129 Acquisition Memo (full CLEANBI dossier, SDE valuation range, water-bill audit guide, 30-day money-back guarantee): ${base}/#pricing`,
      `Unsubscribe: ${unsubscribeUrl}`,
    ].join('\n'),
  };
}

export function renderPurchaseReceiptEmail(params: {
  orderId: string;
  buyerEmail: string;
  buyerName: string;
  tierId: PricingTierId;
  address?: string;
  appBaseUrl: string;
  billingPortalUrl?: string;
}): RenderedEmail {
  const tier = PRICING_TIERS[params.tierId];
  const base = params.appBaseUrl.replace(/\/+$/, '');
  const refundUrl = `${base}/refund-policy`;
  const portalUrl = params.billingPortalUrl || `${base}/refund-policy#manage-billing`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">Hi ${escapeHtml(
      params.buyerName || 'Operator'
    )},</p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#334155;">
      Thank you for your WashBizHub order. Here is your itemized receipt and billing management information for your records.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:6px;background-color:#F8FAFC;margin:16px 0;">
      <tr><td style="padding:16px;font-size:13px;line-height:1.8;color:#0A1628;">
        <strong>Order Reference:</strong> ${escapeHtml(params.orderId)}<br />
        <strong>Product:</strong> ${escapeHtml(tier.name)} (${escapeHtml(tier.billingLabel)})<br />
        <strong>Amount:</strong> ${escapeHtml(tier.priceDisplay)}<br />
        ${params.address ? `<strong>Property Address:</strong> ${escapeHtml(params.address)}<br />` : ''}
        <strong>Account Email:</strong> ${escapeHtml(params.buyerEmail)}
      </td></tr>
    </table>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#334155;">
      <strong>30-Day Money-Back Guarantee &amp; Billing Control:</strong> ${escapeHtml(
        LEGAL_COPY.refundGuarantee
      )}
    </p>
    <p style="margin:0 0 18px 0;font-size:13px;line-height:1.6;color:#475569;">
      Need a refund, invoice adjustment, or want to manage/cancel a subscription? Use the links below or reply directly to ${ADMIN_ALERT_EMAIL}—no hoops, no chargeback runaround.
    </p>
    <div>
      <a href="${escapeHtml(
        portalUrl
      )}" style="display:inline-block;background-color:#0A1628;color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 18px;border-radius:6px;margin-right:8px;">Manage / Cancel Billing</a>
      <a href="${escapeHtml(
        refundUrl
      )}" style="display:inline-block;background-color:#ffffff;color:#0A1628;border:1px solid #cbd5e1;text-decoration:none;font-weight:600;font-size:13px;padding:10px 18px;border-radius:6px;">View Refund Policy</a>
    </div>
  `;

  return {
    templateKey: 'purchase_receipt',
    subject: `WashBizHub Receipt — ${tier.name} (${tier.priceDisplay}) [#${params.orderId}]`,
    html: wrapBrandedLayout({
      preheader: `Receipt for ${tier.name} (${tier.priceDisplay}). Includes 30-day refund policy & billing links.`,
      heading: `Receipt: ${tier.name}`,
      bodyHtml,
      appBaseUrl: params.appBaseUrl,
    }),
    text: [
      `WashBizHub Purchase Receipt`,
      `Order ID: ${params.orderId}`,
      `Product: ${tier.name} (${tier.priceDisplay})`,
      params.address ? `Property: ${params.address}` : null,
      `30-Day Refund Policy: ${refundUrl}`,
      `Manage / Cancel Billing: ${portalUrl}`,
      `Support: ${ADMIN_ALERT_EMAIL}`,
      LEGAL_COPY.trademarkFooter,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export async function dispatchViaResend(params: {
  to: string;
  rendered: RenderedEmail;
  replyTo?: string;
  metadataSummary: string;
}): Promise<EmailDispatchRecord> {
  const id = `eml-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() || 'WashBizHub <onboarding@resend.dev>';

  if (!resendKey) {
    const errorMessage =
      'RESEND_API_KEY is not configured on the server. Set RESEND_API_KEY in environment secrets to enable live delivery.';
    console.error(`[EmailEngine FAIL] template=${params.rendered.templateKey} to=${params.to}: ${errorMessage}`);
    return {
      id,
      templateKey: params.rendered.templateKey,
      to: params.to,
      subject: params.rendered.subject,
      status: 'failed',
      provider: 'resend',
      providerMessageId: '',
      errorMessage,
      metadataSummary: params.metadataSummary,
    };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.to],
        subject: params.rendered.subject,
        html: params.rendered.html,
        text: params.rendered.text,
        reply_to: params.replyTo || ADMIN_ALERT_EMAIL,
      }),
    });

    if (!response.ok) {
      const errText = (await response.text()).slice(0, 400);
      const errorMessage = `Resend API HTTP ${response.status}: ${errText || response.statusText}`;
      console.error(`[EmailEngine FAIL] template=${params.rendered.templateKey} to=${params.to}: ${errorMessage}`);
      return {
        id,
        templateKey: params.rendered.templateKey,
        to: params.to,
        subject: params.rendered.subject,
        status: 'failed',
        provider: 'resend',
        providerMessageId: '',
        errorMessage,
        metadataSummary: params.metadataSummary,
      };
    }

    const data = (await response.json()) as { id?: string };
    return {
      id,
      templateKey: params.rendered.templateKey,
      to: params.to,
      subject: params.rendered.subject,
      status: 'sent',
      provider: 'resend',
      providerMessageId: String(data.id ?? ''),
      errorMessage: '',
      metadataSummary: params.metadataSummary,
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? `Network error calling Resend: ${err.message}` : 'Unknown email dispatch error';
    console.error(`[EmailEngine FAIL] template=${params.rendered.templateKey} to=${params.to}: ${errorMessage}`);
    return {
      id,
      templateKey: params.rendered.templateKey,
      to: params.to,
      subject: params.rendered.subject,
      status: 'failed',
      provider: 'resend',
      providerMessageId: '',
      errorMessage,
      metadataSummary: params.metadataSummary,
    };
  }
}

export function getAllSampleTemplates(appBaseUrl: string): RenderedEmail[] {
  return [
    renderBuyerIntakeAutoResponder({
      name: 'Jordan Mercer',
      targetStates: ['TX', 'OK'],
      targetLocation: 'Dallas-Fort Worth',
      minBudget: 200000,
      maxBudget: 500000,
      liquidCapital: 125000,
      timeline: '1–3 months',
      serviceInterests: ['Financing / SBA', 'Consulting'],
      appBaseUrl,
    }),
    renderBuyerIntakeAdminAlert({
      buyerId: 'buyer-sample-001',
      name: 'Jordan Mercer',
      contact: 'jordan@example.com · (555) 234-5678',
      email: 'jordan@example.com',
      phone: '(555) 234-5678',
      targetStates: ['TX', 'OK'],
      targetLocation: 'Dallas-Fort Worth',
      minBudget: 250000,
      maxBudget: 500000,
      budgetLabel: '$250k–$500k',
      liquidCapital: 150000,
      liquidCashLabel: '$100k–$250k',
      timeline: '1–3 Months',
      hotBuyer: true,
      serviceInterests: ['Financing / SBA', 'Consulting'],
      notes: 'Looking for 2,500+ sq ft high-spin store with 10+ year lease.',
      appBaseUrl,
    }),
    renderSellerIntakeAutoResponder({
      sellerName: 'Pat Alvarez',
      storeAddress: '2100 Ross Ave, Dallas, TX 75201',
      askingPrice: 425000,
      needValuation: false,
      monthlyGross: 28500,
      sellingTimeline: '3–6 Months',
      sellerInterests: ['Confidential Listing', '6–18 Mo Exit Strategy'],
      appBaseUrl,
    }),
    renderSellerIntakeAdminAlert({
      dealId: 'deal-sample-001',
      sellerName: 'Pat Alvarez',
      sellerEmail: 'seller@example.com',
      sellerPhone: '(214) 555-0192',
      storeAddress: '2100 Ross Ave, Dallas, TX 75201',
      city: 'Dallas',
      state: 'TX',
      askingPrice: 425000,
      needValuation: false,
      monthlyGross: 28500,
      monthlyRent: 4600,
      leaseYearsRemaining: 11,
      realEstateIncluded: false,
      washerCount: 28,
      dryerCount: 24,
      avgEquipmentAgeYears: 6,
      sellingTimeline: '3–6 Months',
      motivatedSeller: true,
      sellerInterests: ['Confidential Listing'],
      notes: 'Absentee-run store with room to raise vend prices and add WDF.',
      appBaseUrl,
    }),
    renderFreeGradeDripEmail({
      day: 0,
      recipientEmail: 'buyer@example.com',
      address: '410 Oak Ave, Dallas, TX 75201',
      grade: 'A-',
      score: 87,
      renterDensityPercent: 64,
      competitorsWithin1_5Miles: 2,
      appBaseUrl,
    }),
    renderFreeGradeDripEmail({
      day: 2,
      recipientEmail: 'buyer@example.com',
      address: '410 Oak Ave, Dallas, TX 75201',
      grade: 'A-',
      score: 87,
      renterDensityPercent: 64,
      competitorsWithin1_5Miles: 2,
      appBaseUrl,
    }),
    renderFreeGradeDripEmail({
      day: 5,
      recipientEmail: 'buyer@example.com',
      address: '410 Oak Ave, Dallas, TX 75201',
      grade: 'A-',
      score: 87,
      renterDensityPercent: 64,
      competitorsWithin1_5Miles: 2,
      appBaseUrl,
    }),
    renderPurchaseReceiptEmail({
      orderId: 'WBH-2026-8412',
      buyerEmail: 'buyer@example.com',
      buyerName: 'Jordan Mercer',
      tierId: 'acquisition_memo',
      address: '410 Oak Ave, Dallas, TX 75201',
      appBaseUrl,
    }),
  ];
}
