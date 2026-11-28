import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  dispatchViaResend,
  getAllSampleTemplates,
  renderBuyerIntakeAdminAlert,
  renderBuyerIntakeAutoResponder,
  renderFreeGradeDripEmail,
  renderPurchaseReceiptEmail,
  renderSellerIntakeAdminAlert,
  renderSellerIntakeAutoResponder,
  verifyUnsubscribeToken,
  type EmailDispatchRecord,
  type EmailTemplateKey,
} from './server/email-engine.ts';
import { ADMIN_ALERT_EMAIL } from './src/config/brand-constants.ts';
import type { PricingTierId } from './src/config/pricing.ts';
import { runLiveCleanbiLookup } from './server/cleanbi-maps.ts';
import {
  createCustomerBillingPortal,
  createProtectedCheckoutOrPortal,
  createStripeClient,
  verifyAndProcessStripeWebhook,
} from './server/stripe-billing.ts';
import { recordWebhookFulfillmentInFirestore } from './server/firestore-rest.ts';
import { runLiveDealDossierRecon } from './server/dossier-recon.ts';
import { generateDealStrategyWithGemini } from './server/dossier-strategist.ts';
import { evaluateLiveDealUnderwriting } from './src/engines/dossier-underwriting.ts';
import {
  dispatchCustomWebhook,
  getActiveLeadRoutingSettings,
  setActiveLeadRoutingSettings,
  validateWebhookUrlWithDns,
} from './server/webhook-dispatcher.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ALERT_RECIPIENT = process.env.ALERT_EMAIL_TO || ADMIN_ALERT_EMAIL;

const ADMIN_EMAILS = new Set([
  'rzrbackreb444@gmail.com',
  'thelaundromatfb@gmail.com',
]);

function readFirebaseApiKey(): string {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return parsed.apiKey ?? '';
  } catch {
    return '';
  }
}

const FIREBASE_API_KEY = readFirebaseApiKey();

async function verifyAdminBearerToken(req: Request): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token.' };
  }
  const idToken = match[1].trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, error: 'Invalid Bearer token.' };
  }
  if (!FIREBASE_API_KEY) {
    return { ok: false, status: 500, error: 'Firebase configuration missing on server.' };
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) {
      return { ok: false, status: 401, error: 'Firebase token verification rejected.' };
    }
    const payload = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = payload.users?.[0];
    const email = user?.email?.toLowerCase() ?? '';
    if (!user || !user.emailVerified || !ADMIN_EMAILS.has(email)) {
      return { ok: false, status: 403, error: 'Authenticated account is not an authorized WashBizHub broker admin.' };
    }
    return { ok: true, email };
  } catch (err) {
    console.error('Admin token verification failed:', err);
    return { ok: false, status: 502, error: 'Could not verify Firebase ID token.' };
  }
}

function resolveAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

// Per-IP rate limiter for public email triggers (max 20 requests / 15 min)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string, limit = 20): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

const TIMELINE_LABELS: Record<string, string> = {
  immediate_30d: 'Ready Now (0–30d)',
  '1_3_months': '1–3 Months',
  '3_6_months': '3–6 Months',
  '6_12_months': '6–12 Months',
  exploring: 'Just Exploring',
  flexible: 'Flexible / Opportunistic',
};

const SELLER_TIMELINE_LABELS: Record<string, string> = {
  immediate_30d: 'Ready Now (0–30d)',
  '3_6_months': '3–6 Months',
  '6_18_months': '6–18 Month Exit Prep',
  exploring: 'Just Exploring',
};

const INTEREST_LABELS: Record<string, string> = {
  financing: 'Financing / SBA',
  consulting: 'Consulting / Store Evaluation',
  exit_strategy: 'Exit Strategy / Selling a Store',
};

const SELLER_INTEREST_LABELS: Record<string, string> = {
  confidential_listing: 'Confidential Listing',
  exit_strategy_6_18m: '6–18 Mo Exit Strategy',
  equipment_retool: 'Equipment Retool / Value-Add',
};

const buyerAlertSchema = z.object({
  buyerId: z.string().min(1).max(128),
  name: z.string().min(1).max(120),
  email: z.string().max(160).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  contact: z.string().min(1).max(200),
  targetLocation: z.string().max(140).optional().default(''),
  targetStates: z.array(z.string().min(2).max(3)).min(1).max(12),
  minBudget: z.number().min(0).max(100_000_000),
  maxBudget: z.number().min(0).max(100_000_000),
  budgetLabel: z.string().max(60).optional().default(''),
  liquidCapital: z.number().min(0).max(100_000_000),
  liquidCashLabel: z.string().max(60).optional().default(''),
  timeline: z.string().min(1).max(40),
  hotBuyer: z.boolean().optional().default(false),
  serviceInterests: z.array(z.string().max(40)).max(3).optional().default([]),
  notes: z.string().max(2000).optional().default(''),
});

const sellerAlertSchema = z.object({
  dealId: z.string().min(1).max(128),
  sellerName: z.string().min(1).max(120),
  sellerEmail: z.string().email().max(160),
  sellerPhone: z.string().min(7).max(40),
  storeAddress: z.string().min(2).max(220),
  city: z.string().min(1).max(80),
  state: z.string().min(2).max(8),
  askingPrice: z.number().min(0).max(100_000_000),
  needValuation: z.boolean().optional().default(false),
  monthlyGross: z.number().min(0).max(10_000_000),
  monthlyRent: z.number().min(0).max(1_000_000),
  leaseYearsRemaining: z.number().min(0).max(99),
  realEstateIncluded: z.boolean().optional().default(false),
  washerCount: z.number().min(0).max(500).optional().default(0),
  dryerCount: z.number().min(0).max(500).optional().default(0),
  avgEquipmentAgeYears: z.number().min(0).max(50).optional().default(0),
  sellingTimeline: z.enum(['immediate_30d', '3_6_months', '6_18_months', 'exploring']),
  motivatedSeller: z.boolean().optional().default(false),
  sellerInterests: z.array(z.string().max(40)).max(3).optional().default([]),
  notes: z.string().max(2000).optional().default(''),
});

const webhookSettingsSchema = z.object({
  alertEmail: z.string().trim().email().max(160),
  webhookUrl: z.string().trim().max(500).optional().default(''),
  webhookEnabled: z.boolean(),
});

const webhookTestSchema = z.object({
  webhookUrl: z.string().trim().min(1).max(500),
});

const freeGradeDripSchema = z.object({
  email: z.string().email().max(160),
  address: z.string().min(3).max(200),
  grade: z.string().min(1).max(8),
  score: z.number().min(0).max(100),
  renterDensityPercent: z.number().min(0).max(100),
  competitorsWithin1_5Miles: z.number().min(0).max(100),
});

const purchaseReceiptSchema = z.object({
  orderId: z.string().min(2).max(64),
  buyerEmail: z.string().email().max(160),
  buyerName: z.string().min(1).max(120),
  tierId: z.enum(['free_grade', 'full_cleanbi', 'acquisition_memo', 'buyer_bundle', 'pro_monthly', 'broker_elite']),
  address: z.string().max(200).optional().default(''),
});

const sendTestEmailSchema = z.object({
  templateKey: z.enum([
    'buyer_intake_autoresponder',
    'buyer_intake_admin_alert',
    'seller_intake_autoresponder',
    'seller_intake_admin_alert',
    'free_grade_day0',
    'free_grade_day2',
    'free_grade_day5',
    'purchase_receipt',
  ]),
  to: z.string().email().max(160),
});

const cleanbiGradeSchema = z.object({
  address: z.string().trim().min(3).max(200),
});

const stripeCheckoutSchema = z.object({
  tierId: z.enum([
    'full_cleanbi',
    'acquisition_memo',
    'buyer_bundle',
    'pro_monthly',
    'broker_elite',
  ]),
  buyerEmail: z.string().trim().email().max(160),
  buyerName: z.string().trim().min(1).max(120),
  address: z.string().trim().max(200).optional().default(''),
  stripeCustomerId: z.string().trim().max(120).optional(),
  clientRequestId: z.string().trim().max(120).optional(),
});

const billingPortalSchema = z
  .object({
    email: z.string().trim().email().max(160).optional(),
    stripeCustomerId: z.string().trim().max(120).optional(),
  })
  .refine((v) => Boolean(v.email || v.stripeCustomerId), {
    message: 'Provide an account email or Stripe customer ID.',
  });

const dossierLookupSchema = z.object({
  address: z.string().trim().min(3).max(200),
  includePerplexityResearch: z.boolean().optional().default(false),
});

const liveCallInputsSchema = z.object({
  askingPrice: z.number().min(0).max(100_000_000),
  monthlyGrossRevenue: z.number().min(0).max(10_000_000),
  monthlyWaterBill: z.number().min(0).max(500_000),
  monthlySewerBill: z.number().min(0).max(500_000),
  monthlyGasBill: z.number().min(0).max(500_000),
  monthlyElectricBill: z.number().min(0).max(500_000),
  monthlyBaseAndNnnRent: z.number().min(0).max(500_000),
  leaseYearsRemaining: z.number().min(0).max(99),
  leaseOptionYears: z.number().min(0).max(99),
  washerCount: z.number().min(0).max(500),
  dryerCount: z.number().min(0).max(500),
  avgEquipmentAgeYears: z.number().min(0).max(50),
  wdfMonthlyRevenue: z.number().min(0).max(5_000_000),
  monthlyPayroll: z.number().min(0).max(2_000_000),
  realEstateIncluded: z.boolean(),
  estimatedRealEstateValue: z.number().min(0).max(100_000_000),
  avgWashVendPrice: z.number().min(0.5).max(50),
  waterRatePerKGal: z.number().min(1).max(100),
});

const dossierStrategizeSchema = z.object({
  mode: z.enum(['buyer', 'seller', 'exit_strategy', 'consulting']),
  formattedAddress: z.string().trim().min(3).max(220),
  city: z.string().max(100).optional().default(''),
  state: z.string().max(10).optional().default(''),
  zipCode: z.string().max(12).optional().default(''),
  cleanbiGrade: z.string().max(8).optional().default('B'),
  cleanbiScore: z.number().min(0).max(100).optional().default(75),
  competitors1Mi: z.number().nullable().optional().default(null),
  competitors3Mi: z.number().nullable().optional().default(null),
  competitors5Mi: z.number().nullable().optional().default(null),
  roofAreaSqFt: z.number().nullable().optional().default(null),
  solarAnnualOffsetUsd: z.number().nullable().optional().default(null),
  censusRenterPercent: z.number().nullable().optional().default(null),
  censusMedianIncome: z.number().nullable().optional().default(null),
  hudTwoBrRent: z.number().nullable().optional().default(null),
  walkScore: z.number().nullable().optional().default(null),
  commercialElectricCentsKwh: z.number().nullable().optional().default(null),
  attomSummary: z.string().max(500).nullable().optional().default(null),
  perplexityNnnSummary: z.string().max(800).nullable().optional().default(null),
  inputs: liveCallInputsSchema,
});

const fulfilledStripeSessionIds = new Set<string>();

async function handleBuyerIntakeEmail(req: Request, res: Response) {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({
      dispatched: false,
      adminDelivered: false,
      logs: [],
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      error: 'Too many submissions from this connection. Please wait a few minutes.',
    });
    return;
  }

  const parsed = buyerAlertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      dispatched: false,
      adminDelivered: false,
      logs: [],
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      error: 'Invalid buyer intake payload.',
    });
    return;
  }

  const lead = parsed.data;
  const appBaseUrl = resolveAppBaseUrl(req);
  const routing = getActiveLeadRoutingSettings();
  const alertRecipient = routing.alertEmail || ALERT_RECIPIENT;
  const timelineDisplay = TIMELINE_LABELS[lead.timeline] || lead.timeline;
  const interestsDisplay = lead.serviceInterests.map((i) => INTEREST_LABELS[i] || i);
  const computedHotBuyer =
    lead.hotBuyer ||
    (lead.liquidCapital >= 100_000 &&
      (lead.timeline === 'immediate_30d' || lead.timeline === '1_3_months'));
  const logs: EmailDispatchRecord[] = [];

  // 1. Admin Lead Alert -> alertRecipient (default thelaundromatfb@gmail.com)
  const adminRendered = renderBuyerIntakeAdminAlert({
    buyerId: lead.buyerId,
    name: lead.name,
    contact: lead.contact,
    email: lead.email,
    phone: lead.phone,
    targetStates: lead.targetStates,
    targetLocation: lead.targetLocation,
    minBudget: lead.minBudget,
    maxBudget: lead.maxBudget,
    budgetLabel: lead.budgetLabel || undefined,
    liquidCapital: lead.liquidCapital,
    liquidCashLabel: lead.liquidCashLabel || undefined,
    timeline: timelineDisplay,
    hotBuyer: computedHotBuyer,
    serviceInterests: interestsDisplay,
    notes: lead.notes,
    appBaseUrl,
  });

  const adminLog = await dispatchViaResend({
    to: alertRecipient,
    rendered: adminRendered,
    replyTo: lead.email && lead.email.includes('@') ? lead.email : undefined,
    metadataSummary: `${computedHotBuyer ? 'HOT BUYER ' : 'Buyer '}${lead.name} | ${lead.targetStates.join('/')} | ID ${lead.buyerId}`,
  });
  logs.push(adminLog);

  // 2. Buyer Intake Auto-Responder -> buyer email (if valid email supplied)
  const validEmail = z.string().email().safeParse(lead.email.trim());
  if (validEmail.success) {
    const buyerRendered = renderBuyerIntakeAutoResponder({
      name: lead.name,
      targetStates: lead.targetStates,
      targetLocation: lead.targetLocation,
      minBudget: lead.minBudget,
      maxBudget: lead.maxBudget,
      liquidCapital: lead.liquidCapital,
      timeline: timelineDisplay,
      serviceInterests: interestsDisplay,
      appBaseUrl,
    });
    const buyerLog = await dispatchViaResend({
      to: validEmail.data,
      rendered: buyerRendered,
      metadataSummary: `Auto-responder for ${lead.name} | ${lead.targetStates.join('/')}`,
    });
    logs.push(buyerLog);
  }

  // 3. Optional custom HTTPS webhook forwarding (Zapier, Make, CRM)
  const webhookResult =
    routing.webhookEnabled && routing.webhookUrl
      ? await dispatchCustomWebhook({
          url: routing.webhookUrl,
          eventType: 'buyer_intake',
          payload: {
            buyerId: lead.buyerId,
            name: lead.name,
            email: lead.email,
            phone: lead.phone,
            targetLocation: lead.targetLocation,
            targetStates: lead.targetStates,
            minBudget: lead.minBudget,
            maxBudget: lead.maxBudget,
            budgetLabel: lead.budgetLabel,
            liquidCapital: lead.liquidCapital,
            liquidCashLabel: lead.liquidCashLabel,
            timeline: timelineDisplay,
            hotBuyer: computedHotBuyer,
            serviceInterests: interestsDisplay,
            notes: lead.notes,
            crmSyncStatus: 'washbizhub_only',
          },
        })
      : { status: 'skipped' as const, errorMessage: '' };

  const adminDelivered = adminLog.status === 'sent';
  res.json({
    dispatched: adminDelivered,
    adminDelivered,
    recipient: alertRecipient,
    resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    errorMessage: adminLog.errorMessage || '',
    adminLog,
    logs,
    webhookResult,
  });
}

async function handleSellerIntakeEmail(req: Request, res: Response) {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({
      dispatched: false,
      adminDelivered: false,
      logs: [],
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      error: 'Too many submissions from this connection. Please wait a few minutes.',
    });
    return;
  }

  const parsed = sellerAlertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      dispatched: false,
      adminDelivered: false,
      logs: [],
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      error: 'Invalid seller intake payload.',
    });
    return;
  }

  const lead = parsed.data;
  const appBaseUrl = resolveAppBaseUrl(req);
  const routing = getActiveLeadRoutingSettings();
  const alertRecipient = routing.alertEmail || ALERT_RECIPIENT;
  const timelineDisplay = SELLER_TIMELINE_LABELS[lead.sellingTimeline] || lead.sellingTimeline;
  const interestsDisplay = lead.sellerInterests.map((i) => SELLER_INTEREST_LABELS[i] || i);
  const computedMotivated =
    lead.motivatedSeller ||
    lead.sellingTimeline === 'immediate_30d' ||
    lead.sellingTimeline === '3_6_months';
  const logs: EmailDispatchRecord[] = [];

  // 1. Admin Seller Lead Alert
  const adminRendered = renderSellerIntakeAdminAlert({
    dealId: lead.dealId,
    sellerName: lead.sellerName,
    sellerEmail: lead.sellerEmail,
    sellerPhone: lead.sellerPhone,
    storeAddress: lead.storeAddress,
    city: lead.city,
    state: lead.state,
    askingPrice: lead.askingPrice,
    needValuation: lead.needValuation,
    monthlyGross: lead.monthlyGross,
    monthlyRent: lead.monthlyRent,
    leaseYearsRemaining: lead.leaseYearsRemaining,
    realEstateIncluded: lead.realEstateIncluded,
    washerCount: lead.washerCount,
    dryerCount: lead.dryerCount,
    avgEquipmentAgeYears: lead.avgEquipmentAgeYears,
    sellingTimeline: timelineDisplay,
    motivatedSeller: computedMotivated,
    sellerInterests: interestsDisplay,
    notes: lead.notes,
    appBaseUrl,
  });

  const adminLog = await dispatchViaResend({
    to: alertRecipient,
    rendered: adminRendered,
    replyTo: lead.sellerEmail,
    metadataSummary: `${computedMotivated ? 'MOTIVATED SELLER ' : 'Seller '}${lead.city}, ${lead.state} | ID ${lead.dealId}`,
  });
  logs.push(adminLog);

  // 2. Seller Auto-Responder
  const sellerRendered = renderSellerIntakeAutoResponder({
    sellerName: lead.sellerName,
    storeAddress: lead.storeAddress,
    askingPrice: lead.askingPrice,
    needValuation: lead.needValuation,
    monthlyGross: lead.monthlyGross,
    sellingTimeline: timelineDisplay,
    sellerInterests: interestsDisplay,
    appBaseUrl,
  });

  const sellerLog = await dispatchViaResend({
    to: lead.sellerEmail,
    rendered: sellerRendered,
    metadataSummary: `Seller auto-responder for ${lead.sellerName} | ${lead.city}, ${lead.state}`,
  });
  logs.push(sellerLog);

  // 3. Optional custom HTTPS webhook forwarding
  const webhookResult =
    routing.webhookEnabled && routing.webhookUrl
      ? await dispatchCustomWebhook({
          url: routing.webhookUrl,
          eventType: 'seller_intake',
          payload: {
            dealId: lead.dealId,
            sellerName: lead.sellerName,
            sellerEmail: lead.sellerEmail,
            sellerPhone: lead.sellerPhone,
            storeAddress: lead.storeAddress,
            city: lead.city,
            state: lead.state,
            askingPrice: lead.askingPrice,
            needValuation: lead.needValuation,
            monthlyGross: lead.monthlyGross,
            monthlyRent: lead.monthlyRent,
            leaseYearsRemaining: lead.leaseYearsRemaining,
            realEstateIncluded: lead.realEstateIncluded,
            washerCount: lead.washerCount,
            dryerCount: lead.dryerCount,
            avgEquipmentAgeYears: lead.avgEquipmentAgeYears,
            sellingTimeline: timelineDisplay,
            motivatedSeller: computedMotivated,
            sellerInterests: interestsDisplay,
            notes: lead.notes,
            crmSyncStatus: 'washbizhub_only',
          },
        })
      : { status: 'skipped' as const, errorMessage: '' };

  const adminDelivered = adminLog.status === 'sent';
  res.json({
    dispatched: adminDelivered,
    adminDelivered,
    recipient: alertRecipient,
    resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    errorMessage: adminLog.errorMessage || '',
    adminLog,
    logs,
    webhookResult,
  });
}

async function startServer() {
  const app = express();

  // Verified Stripe Webhook MUST receive the raw Buffer before express.json() parses the body
  app.post(
    '/api/stripe/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req, res) => {
      const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
      const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
      if (!secretKey || !webhookSecret) {
        res.status(503).json({
          error:
            'Stripe webhook handling requires both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET on the server.',
        });
        return;
      }

      const signature = req.headers['stripe-signature'];
      if (typeof signature !== 'string' || !signature.trim()) {
        res.status(400).json({ error: 'Missing Stripe-Signature header.' });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

      try {
        const stripe = createStripeClient(secretKey);
        const appBaseUrl = resolveAppBaseUrl(req);

        const result = await verifyAndProcessStripeWebhook(stripe, {
          rawBody,
          signature,
          webhookSecret,
          appBaseUrl,
          fulfilledSessionIds: fulfilledStripeSessionIds,
          onFulfill: async (order) => {
            const rendered = renderPurchaseReceiptEmail({
              orderId: order.orderId,
              buyerEmail: order.buyerEmail,
              buyerName: order.buyerName,
              tierId: order.tierId,
              address: order.address,
              appBaseUrl,
              billingPortalUrl: order.billingPortalUrl,
            });

            const emailLog = order.buyerEmail
              ? await dispatchViaResend({
                  to: order.buyerEmail,
                  rendered,
                  metadataSummary: `Stripe Fulfilled ${order.orderId} | Tier ${order.tierId} | Session ${order.sessionId}`,
                })
              : {
                  id: `eml-stripe-${Date.now()}`,
                  templateKey: 'purchase_receipt' as const,
                  to: ALERT_RECIPIENT,
                  subject: rendered.subject,
                  status: 'failed' as const,
                  provider: 'resend' as const,
                  providerMessageId: '',
                  errorMessage: 'Stripe checkout session completed without buyer email.',
                  metadataSummary: `Stripe Fulfilled ${order.orderId} | Session ${order.sessionId}`,
                };

            await recordWebhookFulfillmentInFirestore({
              orderId: order.orderId,
              tierId: order.tierId,
              address: order.address,
              sessionId: order.sessionId,
              emailLog,
            });
          },
        });

        res.json(result);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Stripe webhook verification failed.';
        console.error('[Stripe Webhook FAIL]', message);
        res.status(400).json({ error: message });
      }
    }
  );

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      mapsConfigured: Boolean(
        process.env.GOOGLE_MAPS_API_KEY?.trim() ||
          process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
      ),
    });
  });

  // Expose browser-scoped VITE_GOOGLE_MAPS_API_KEY only (never private server-only keys)
  app.get('/api/maps-config', (_req, res) => {
    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
    res.json({ apiKey });
  });

  // Live Google Maps Geocoding + Places API (New) CLEANBI™ Enrichment
  app.post('/api/cleanbi/grade', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp, 45)) {
      res.status(429).json({
        error: 'Too many CLEANBI lookups from this connection. Please wait a few minutes.',
      });
      return;
    }

    const parsed = cleanbiGradeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Enter a valid U.S. street address, city, or ZIP code.',
      });
      return;
    }

    const mapsApiKey =
      process.env.GOOGLE_MAPS_API_KEY?.trim() ||
      process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
      '';

    const result = await runLiveCleanbiLookup(parsed.data.address, mapsApiKey);
    res.json(result);
  });

  // Production Stripe Checkout with server-only price resolution & duplicate-subscription guard
  app.post('/api/stripe/checkout', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp, 25)) {
      res.status(429).json({
        error: 'Too many checkout requests. Please wait a few minutes.',
      });
      return;
    }

    const parsed = stripeCheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide a valid plan tier, full name, and email address.',
      });
      return;
    }

    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secretKey) {
      res.status(503).json({
        stripeConfigured: false,
        error:
          'STRIPE_SECRET_KEY is not configured on the server. Add STRIPE_SECRET_KEY in your environment secrets to enable live Stripe checkout.',
      });
      return;
    }

    try {
      const stripe = createStripeClient(secretKey);
      const outcome = await createProtectedCheckoutOrPortal(stripe, {
        tierId: parsed.data.tierId,
        buyerEmail: parsed.data.buyerEmail,
        buyerName: parsed.data.buyerName,
        address: parsed.data.address,
        existingStripeCustomerId: parsed.data.stripeCustomerId,
        clientRequestId: parsed.data.clientRequestId,
        appBaseUrl: resolveAppBaseUrl(req),
      });
      res.json({ ok: true, stripeConfigured: true, ...outcome });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to start Stripe checkout.';
      console.error('[Stripe Checkout FAIL]', message);
      res.status(502).json({
        stripeConfigured: true,
        error: message,
      });
    }
  });

  // One-click Stripe Billing Portal session
  app.post('/api/billing/portal', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp, 20)) {
      res.status(429).json({
        error: 'Too many billing portal requests. Please wait a few minutes.',
      });
      return;
    }

    const parsed = billingPortalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Enter the email address used at checkout.',
      });
      return;
    }

    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secretKey) {
      res.status(503).json({
        stripeConfigured: false,
        error:
          'STRIPE_SECRET_KEY is not configured on the server. Contact thelaundromatfb@gmail.com for immediate billing support.',
      });
      return;
    }

    try {
      const stripe = createStripeClient(secretKey);
      const appBaseUrl = resolveAppBaseUrl(req);
      const result = await createCustomerBillingPortal(stripe, {
        email: parsed.data.email,
        stripeCustomerId: parsed.data.stripeCustomerId,
        returnUrl: `${appBaseUrl}/refund-policy#manage-billing`,
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({
        ok: true,
        url: result.url,
        customerId: result.customerId,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not create Stripe Billing Portal session.';
      console.error('[Stripe Billing Portal FAIL]', message);
      res.status(502).json({ ok: false, error: message });
    }
  });

  // Admin-only Live Deal Dossier Multi-Source Reconnaissance
  app.post('/api/broker/dossier/lookup', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const parsed = dossierLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Enter a valid U.S. street address, city, state, or ZIP code.',
      });
      return;
    }

    try {
      const result = await runLiveDealDossierRecon(
        parsed.data.address,
        {
          googleMapsApiKey:
            process.env.GOOGLE_MAPS_API_KEY?.trim() ||
            process.env.VITE_GOOGLE_MAPS_API_KEY?.trim(),
          streetViewStaticApiKey: process.env.STREET_VIEW_STATIC_API_KEY?.trim(),
          mapsStaticApiKey: process.env.MAPS_STATIC_API_KEY?.trim(),
          aerialViewApiKey: process.env.AERIAL_VIEW_API_KEY?.trim(),
          solarApiKey: process.env.SOLAR_API_KEY?.trim(),
          censusApiKey: process.env.CENSUS_API_KEY?.trim(),
          hudApiKey: process.env.HUD_API_KEY?.trim(),
          walkScoreApiKey: process.env.WALK_SCORE_API_KEY?.trim(),
          utilityRateApiKey: process.env.UTILITY_RATE_API_KEY?.trim(),
          attomApiKey: process.env.ATTOM_API_KEY?.trim(),
          perplexityApiKey: process.env.PERPLEXITY_API_KEY?.trim(),
        },
        {
          includePerplexityResearch: parsed.data.includePerplexityResearch,
        }
      );
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Live Deal Dossier lookup failed.';
      console.error('[Broker Dossier Lookup FAIL]', message);
      res.status(502).json({ error: message });
    }
  });

  // Admin-only 4-Mode AI Deal Strategist (server-side Gemini via @google/genai)
  app.post('/api/broker/dossier/strategize', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const parsed = dossierStrategizeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide a valid strategy mode, property address, and live business inputs.',
      });
      return;
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiKey) {
      res.status(503).json({
        geminiConfigured: false,
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to run the 4-Mode AI Deal Strategist.',
      });
      return;
    }

    try {
      const underwriting = evaluateLiveDealUnderwriting(parsed.data.inputs);
      const strategy = await generateDealStrategyWithGemini(
        {
          ...parsed.data,
          underwriting,
        },
        geminiKey
      );
      res.json({ ok: true, strategy, underwriting });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gemini Deal Strategist request failed.';
      console.error('[Broker Dossier Strategist FAIL]', message);
      res.status(502).json({ error: message });
    }
  });

  // Admin-only Launch-Readiness System Health check (returns Configured vs. Missing only — never secrets)
  app.get('/api/admin/system-health', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const mapsBaseConfigured = Boolean(
      process.env.GOOGLE_MAPS_API_KEY?.trim() ||
        process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
    );

    res.json({
      checkedAt: new Date().toISOString(),
      checkedBy: authResult.email,
      integrations: [
        {
          key: 'RESEND_API_KEY',
          label: 'Resend Automated Email Delivery',
          configured: Boolean(process.env.RESEND_API_KEY?.trim()),
          scope: 'Server',
          group: 'core',
          purpose:
            'Buyer intake alerts, auto-responders, free-grade drip, and purchase receipts.',
        },
        {
          key: 'UNSUBSCRIBE_SECRET',
          label: 'HMAC Unsubscribe Link Signing',
          configured: Boolean(process.env.UNSUBSCRIBE_SECRET?.trim()),
          scope: 'Server',
          group: 'core',
          purpose:
            'Persistent cryptographic signing for one-click unsubscribe tokens across restarts.',
        },
        {
          key: 'STRIPE_SECRET_KEY',
          label: 'Stripe Checkout & Billing Portal',
          configured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
          scope: 'Server',
          group: 'core',
          purpose:
            'Server-priced checkout sessions, duplicate-subscription guard, and 1-click portal.',
        },
        {
          key: 'STRIPE_WEBHOOK_SECRET',
          label: 'Stripe Verified Webhook Signing',
          configured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
          scope: 'Server',
          group: 'core',
          purpose:
            'Signature verification on /api/stripe/webhook before fulfilling orders and receipts.',
        },
        {
          key: 'GOOGLE_MAPS_API_KEY',
          label: 'Google Maps Geocoding, Places & Street View',
          configured: mapsBaseConfigured,
          scope: 'Server & Client',
          group: 'core',
          purpose:
            'Live U.S. geocoding, 1/3/5-mile laundromat lookup, Street View, Static Map, and Autocomplete.',
        },
        {
          key: 'GEMINI_API_KEY',
          label: 'Gemini 4-Mode AI Deal Strategist',
          configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          purpose:
            'Buyer, Seller BOV, 6–18 Month Exit Strategy, and Consulting/Retool playbooks inside Live Deal Dossier.',
        },
        {
          key: 'SOLAR_API_KEY',
          label: 'Google Solar API (Building Footprint)',
          configured: Boolean(process.env.SOLAR_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          purpose:
            'Commercial roof square footage, solar panel capacity, and annual utility kWh offset.',
        },
        {
          key: 'CENSUS_API_KEY',
          label: 'U.S. Census ACS 5-Year Demographics',
          configured: Boolean(process.env.CENSUS_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          purpose:
            'Verified ZIP-level renter density, median household income, population, and median gross rent.',
        },
        {
          key: 'HUD_API_KEY',
          label: 'HUD Small Area FMR (SAFMR)',
          configured: Boolean(process.env.HUD_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          purpose:
            'ZIP-level apartment Fair Market Rents to calibrate self-serve vs. WDF demand and vend pricing.',
        },
        {
          key: 'AERIAL_VIEW_API_KEY',
          label: 'Google Aerial View 3D Imagery',
          configured: Boolean(process.env.AERIAL_VIEW_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          purpose:
            '3D aerial flyover video and plaza ingress/egress visual recon when available.',
        },
        {
          key: 'UTILITY_RATE_API_KEY',
          label: 'NREL Local Utility Rate Benchmarks',
          configured: Boolean(process.env.UTILITY_RATE_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          purpose:
            'Local commercial & residential electric tariff benchmarks for utility ratio & solar audits.',
        },
        {
          key: 'WALK_SCORE_API_KEY',
          label: 'Walk & Transit Score API',
          configured: Boolean(process.env.WALK_SCORE_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          purpose:
            'Pedestrian walkability, transit corridor, and bike scores for urban storefront demand.',
        },
        {
          key: 'PERPLEXITY_API_KEY',
          label: 'Perplexity Sonar Public Comp Research',
          configured: Boolean(process.env.PERPLEXITY_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          purpose:
            'On-demand public parcel, zoning, and local retail strip-center NNN rent comp research.',
        },
        {
          key: 'ATTOM_API_KEY',
          label: 'ATTOM Commercial Parcel & Tax Records',
          configured: Boolean(process.env.ATTOM_API_KEY?.trim()),
          scope: 'Server',
          group: 'dossier',
          optional: true,
          purpose:
            'Optional hook: auto-activates commercial building sq ft, tax assessment, and deed sale history.',
        },
      ],
    });
  });

  // Backwards-compatible and Phase 2 buyer & seller intake email + webhook endpoints
  app.post('/api/buyer-intake-alert', handleBuyerIntakeEmail);
  app.post('/api/email/buyer-intake', handleBuyerIntakeEmail);
  app.post('/api/email/seller-intake', handleSellerIntakeEmail);

  // Admin-only: Read active lead email & custom webhook forwarding settings
  app.get('/api/broker/webhook-settings', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    res.json({
      ok: true,
      settings: getActiveLeadRoutingSettings(),
    });
  });

  // Admin-only: Sync & validate custom HTTPS webhook URL + alert email
  app.put('/api/broker/webhook-settings', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const parsed = webhookSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid alert email and webhook configuration.' });
      return;
    }

    const { alertEmail, webhookUrl, webhookEnabled } = parsed.data;
    if (webhookUrl.trim()) {
      const check = await validateWebhookUrlWithDns(webhookUrl);
      if (!check.valid) {
        res.status(400).json({ error: check.error || 'Webhook URL is not allowed.' });
        return;
      }
    }

    const saved = setActiveLeadRoutingSettings({
      alertEmail,
      webhookUrl,
      webhookEnabled,
    });

    res.json({ ok: true, settings: saved });
  });

  // Admin-only: Send live test JSON payload to candidate HTTPS webhook URL
  app.post('/api/broker/webhook-settings/test', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const parsed = webhookTestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid HTTPS webhook URL to test.' });
      return;
    }

    const result = await dispatchCustomWebhook({
      url: parsed.data.webhookUrl,
      eventType: 'webhook_test',
      payload: {
        test: true,
        triggeredBy: authResult.email,
        sampleLead: {
          type: 'buyer_intake',
          name: 'Sample Hot Buyer',
          targetLocation: 'Dallas, TX',
          budgetLabel: '$500k–$1M',
          liquidCashLabel: '$100k–$250k',
          timeline: 'Ready Now (0–30d)',
          hotBuyer: true,
          crmSyncStatus: 'washbizhub_only',
        },
      },
    });

    if (result.status !== 'sent') {
      res.status(400).json({
        ok: false,
        result,
        error: result.errorMessage || 'Webhook test failed.',
      });
      return;
    }

    res.json({ ok: true, result });
  });

  // Admin-only: Retry a failed buyer or seller admin alert email via Resend
  app.post('/api/broker/retry-lead-email', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const leadType = req.body?.leadType;
    const appBaseUrl = resolveAppBaseUrl(req);
    const routing = getActiveLeadRoutingSettings();
    const alertRecipient = routing.alertEmail || ALERT_RECIPIENT;

    if (leadType === 'buyer') {
      const parsed = buyerAlertSchema.safeParse(req.body?.payload);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid buyer payload for email retry.' });
        return;
      }
      const lead = parsed.data;
      const timelineDisplay = TIMELINE_LABELS[lead.timeline] || lead.timeline;
      const interestsDisplay = lead.serviceInterests.map((i) => INTEREST_LABELS[i] || i);
      const rendered = renderBuyerIntakeAdminAlert({
        buyerId: lead.buyerId,
        name: lead.name,
        contact: lead.contact,
        email: lead.email,
        phone: lead.phone,
        targetStates: lead.targetStates,
        targetLocation: lead.targetLocation,
        minBudget: lead.minBudget,
        maxBudget: lead.maxBudget,
        budgetLabel: lead.budgetLabel || undefined,
        liquidCapital: lead.liquidCapital,
        liquidCashLabel: lead.liquidCashLabel || undefined,
        timeline: timelineDisplay,
        hotBuyer: lead.hotBuyer,
        serviceInterests: interestsDisplay,
        notes: lead.notes,
        appBaseUrl,
      });
      const adminLog = await dispatchViaResend({
        to: alertRecipient,
        rendered,
        replyTo: lead.email && lead.email.includes('@') ? lead.email : undefined,
        metadataSummary: `Retry Buyer ${lead.name} | ID ${lead.buyerId}`,
      });
      res.json({
        dispatched: adminLog.status === 'sent',
        adminLog,
        errorMessage: adminLog.errorMessage || '',
      });
      return;
    }

    if (leadType === 'seller') {
      const parsed = sellerAlertSchema.safeParse(req.body?.payload);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid seller payload for email retry.' });
        return;
      }
      const lead = parsed.data;
      const timelineDisplay = SELLER_TIMELINE_LABELS[lead.sellingTimeline] || lead.sellingTimeline;
      const interestsDisplay = lead.sellerInterests.map((i) => SELLER_INTEREST_LABELS[i] || i);
      const rendered = renderSellerIntakeAdminAlert({
        dealId: lead.dealId,
        sellerName: lead.sellerName,
        sellerEmail: lead.sellerEmail,
        sellerPhone: lead.sellerPhone,
        storeAddress: lead.storeAddress,
        city: lead.city,
        state: lead.state,
        askingPrice: lead.askingPrice,
        needValuation: lead.needValuation,
        monthlyGross: lead.monthlyGross,
        monthlyRent: lead.monthlyRent,
        leaseYearsRemaining: lead.leaseYearsRemaining,
        realEstateIncluded: lead.realEstateIncluded,
        washerCount: lead.washerCount,
        dryerCount: lead.dryerCount,
        avgEquipmentAgeYears: lead.avgEquipmentAgeYears,
        sellingTimeline: timelineDisplay,
        motivatedSeller: lead.motivatedSeller,
        sellerInterests: interestsDisplay,
        notes: lead.notes,
        appBaseUrl,
      });
      const adminLog = await dispatchViaResend({
        to: alertRecipient,
        rendered,
        replyTo: lead.sellerEmail,
        metadataSummary: `Retry Seller ${lead.city}, ${lead.state} | ID ${lead.dealId}`,
      });
      res.json({
        dispatched: adminLog.status === 'sent',
        adminLog,
        errorMessage: adminLog.errorMessage || '',
      });
      return;
    }

    res.status(400).json({ error: 'Specify leadType as "buyer" or "seller".' });
  });

  // Free Grade Follow-Up Drip (Day 0 immediate + Day 2 & Day 5 queued records)
  app.post('/api/email/free-grade-drip', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many requests. Please wait a few minutes.' });
      return;
    }

    const parsed = freeGradeDripSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address and property address.' });
      return;
    }

    const data = parsed.data;
    const appBaseUrl = resolveAppBaseUrl(req);

    const day0Rendered = renderFreeGradeDripEmail({
      day: 0,
      recipientEmail: data.email,
      address: data.address,
      grade: data.grade,
      score: data.score,
      renterDensityPercent: data.renterDensityPercent,
      competitorsWithin1_5Miles: data.competitorsWithin1_5Miles,
      appBaseUrl,
    });

    const day0Log = await dispatchViaResend({
      to: data.email,
      rendered: day0Rendered,
      metadataSummary: `Free Grade Day 0 | ${data.grade} (${data.score}/100) | ${data.address.slice(0, 120)}`,
    });

    const day2Rendered = renderFreeGradeDripEmail({
      day: 2,
      recipientEmail: data.email,
      address: data.address,
      grade: data.grade,
      score: data.score,
      renterDensityPercent: data.renterDensityPercent,
      competitorsWithin1_5Miles: data.competitorsWithin1_5Miles,
      appBaseUrl,
    });

    const day5Rendered = renderFreeGradeDripEmail({
      day: 5,
      recipientEmail: data.email,
      address: data.address,
      grade: data.grade,
      score: data.score,
      renterDensityPercent: data.renterDensityPercent,
      competitorsWithin1_5Miles: data.competitorsWithin1_5Miles,
      appBaseUrl,
    });

    const queuedLogs: EmailDispatchRecord[] = [
      {
        id: `eml-q2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        templateKey: 'free_grade_day2',
        to: data.email,
        subject: day2Rendered.subject,
        status: 'queued',
        provider: 'resend',
        providerMessageId: '',
        errorMessage: '',
        metadataSummary: `Scheduled Day +2 underwriting checklist | ${data.address.slice(0, 120)}`,
      },
      {
        id: `eml-q5-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        templateKey: 'free_grade_day5',
        to: data.email,
        subject: day5Rendered.subject,
        status: 'queued',
        provider: 'resend',
        providerMessageId: '',
        errorMessage: '',
        metadataSummary: `Scheduled Day +5 Acquisition Memo offer | ${data.address.slice(0, 120)}`,
      },
    ];

    res.json({
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      day0Log,
      queuedLogs,
    });
  });

  // Purchase Receipt & Dispute-Protection Email
  app.post('/api/email/purchase-receipt', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many requests. Please wait a few minutes.' });
      return;
    }

    const parsed = purchaseReceiptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid purchase receipt payload.' });
      return;
    }

    const data = parsed.data;
    const appBaseUrl = resolveAppBaseUrl(req);
    const rendered = renderPurchaseReceiptEmail({
      orderId: data.orderId,
      buyerEmail: data.buyerEmail,
      buyerName: data.buyerName,
      tierId: data.tierId as PricingTierId,
      address: data.address,
      appBaseUrl,
    });

    const log = await dispatchViaResend({
      to: data.buyerEmail,
      rendered,
      metadataSummary: `Order ${data.orderId} | Tier ${data.tierId}${data.address ? ` | ${data.address.slice(0, 100)}` : ''}`,
    });

    res.json({
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      log,
    });
  });

  // Admin-only: Fetch all branded HTML email templates for preview
  app.get('/api/email/templates', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const appBaseUrl = resolveAppBaseUrl(req);
    res.json({
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      fromEmail: process.env.RESEND_FROM_EMAIL?.trim() || 'WashBizHub <onboarding@resend.dev>',
      templates: getAllSampleTemplates(appBaseUrl),
    });
  });

  // Admin-only: Send a test email for any template
  app.post('/api/email/send-test', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const parsed = sendTestEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid templateKey and recipient email address.' });
      return;
    }

    const appBaseUrl = resolveAppBaseUrl(req);
    const templates = getAllSampleTemplates(appBaseUrl);
    const selected = templates.find((t) => t.templateKey === (parsed.data.templateKey as EmailTemplateKey));
    if (!selected) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }

    const log = await dispatchViaResend({
      to: parsed.data.to,
      rendered: selected,
      metadataSummary: `Admin test send by ${authResult.email}`,
    });

    res.json({
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      log,
    });
  });

  // One-click HMAC-verified Unsubscribe endpoint
  app.get('/api/unsubscribe', (req, res) => {
    const email = String(req.query.email || '').trim();
    const token = String(req.query.token || '').trim();
    if (!email || !token || !verifyUnsubscribeToken(email, token)) {
      res.status(400).json({
        ok: false,
        error: 'Invalid or expired unsubscribe link. Email thelaundromatfb@gmail.com to be removed immediately.',
      });
      return;
    }
    res.json({
      ok: true,
      email,
      message: `${email} has been unsubscribed from WashBizHub follow-up drip emails.`,
    });
  });

  app.get('/favicon.ico', (_req, res) => {
    const candidates = [
      path.resolve(__dirname, 'dist/favicon.ico'),
      path.resolve(__dirname, 'public/favicon.ico'),
      path.resolve(__dirname, 'public/assets/aistudio/Untitled_design__7__b0a8918b.png'),
      path.resolve(__dirname, 'dist/assets/aistudio/Untitled_design__7__b0a8918b.png'),
    ];
    const iconPath = candidates.find((candidate) => fs.existsSync(candidate));
    if (iconPath) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.type('image/png');
      res.sendFile(iconPath);
      return;
    }
    res.status(204).end();
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WashBizHub server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
