import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  DEFAULT_RESEND_FROM_EMAIL,
  buildUnsubscribeUrl,
  dispatchViaResend,
  formatCentsUsd,
  getAdminAlertRecipients,
  getAllSampleTemplates,
  getResendConfig,
  processDripRequestSchema,
  renderBuyerIntakeAdminAlert,
  renderBuyerIntakeAutoResponder,
  renderFreeGradeDay0Email,
  renderFreeGradeDay2Email,
  renderFreeGradeDay4Email,
  renderFreeGradeDay7Email,
  renderPaymentFailedDunningEmail,
  renderPurchaseReceiptEmail,
  renderSellerIntakeAdminAlert,
  renderSellerIntakeAutoResponder,
  verifySignedUnsubscribeToken,
  verifyUnsubscribeToken,
  type EmailDispatchRecord,
  type EmailTemplateKey,
} from './server/services/emailService.ts';
import {
  createInitialDripRecord,
  getUnsubscribedEmailSet,
  listServerDripSequences,
  markEmailUnsubscribedInMemory,
  processDueDripSequences,
  upsertServerDripSequence,
  verifyCronSecretHeader,
  type DripSequenceRecord,
} from './server/services/dripQueueService.ts';
import { resolveSafeAppBaseUrl } from './server/appBaseUrl.ts';
import { PRICING_TIERS, type PricingTierId } from './src/config/pricing.ts';
import { isAdminUser, isVerifiedAdminUser } from './src/lib/admin-access.ts';
import {
  ANONYMOUS_FREE_GRADE_LIMIT,
  evaluateCleanbiGate,
  TOTAL_FREE_GRADE_LIMIT,
} from './src/engines/cleanbi-gate.ts';
import {
  resolveMapsApiKeyCandidates,
  runLiveCleanbiLookup,
} from './server/cleanbi-maps.ts';
import {
  ServerEntitlementStore,
  StripeWebhookSignatureError,
  checkActiveProSubscriptionForEmail,
  createCustomerBillingPortal,
  createProtectedCheckoutOrPortal,
  createStripeClient,
  verifyAndProcessStripeWebhook,
  verifyStripeCheckoutSession,
} from './server/stripe-billing.ts';
import {
  createDripSequenceInFirestore,
  fetchUserCleanbiCreditsFromFirestore,
  listDripSequencesFromFirestore,
  listPublishedBlogPostsFromFirestore,
  listUnsubscribedEmailsFromFirestore,
  persistCreditPackGrantToFirestore,
  recordEmailLogInFirestore,
  recordEmailUnsubscribeInFirestore,
  recordWebhookFulfillmentInFirestore,
  syncConsumedCreditToFirestore,
  updateDripSequenceInFirestore,
} from './server/firestore-rest.ts';
import { runLiveDealDossierRecon } from './server/dossier-recon.ts';
import { generateDealStrategyWithGemini } from './server/dossier-strategist.ts';
import { evaluateLiveDealUnderwriting } from './src/engines/dossier-underwriting.ts';
import {
  dispatchCustomWebhook,
  getActiveLeadRoutingSettings,
  setActiveLeadRoutingSettings,
  validateWebhookUrlWithDns,
} from './server/webhook-dispatcher.ts';
import {
  forwardLeadToGrandStageCrm,
  isGrandStageCrmWebhookConfigured,
} from './server/services/grandStageWebhook.ts';
import {
  buildIndexNowUrlList,
  buildSectionSitemapXml,
  buildSitemapIndexXml,
  SITEMAP_SECTIONS,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRobotsTxt,
  buildRssXml,
  createApiNotFoundMiddleware,
  createLegacyRedirectMiddleware,
  injectRouteSeoIntoHtml,
  resolveServerRouteSeo,
} from './server/services/seoService.ts';
import { buildSsrBodyHtml } from './server/services/ssrContentService.ts';
import { evaluateEnvReadiness, logStructured } from './server/config/env.ts';
import {
  blogGenerateRequestSchema,
  generateBlogArticleWithGemini,
} from './server/services/blogGeneratorService.ts';
import { mergePublishedBlogPosts } from './src/config/blog-seed.ts';
import { blogSeoGuardrailsSchema } from './src/config/seoMetadata.ts';
import { createBrokerBuyersRouter } from './server/routes/brokerBuyers.ts';
import { createBuyerIntakeRouter } from './server/routes/buyerIntake.ts';
import { createDealScoutRouter } from './server/routes/dealScout.ts';
import { createUnderwritingIntelRouter } from './server/routes/underwritingIntel.ts';
import { warmAllStatesEiaCache } from './server/services/eiaUtilityService.ts';
import { createStripePortalRouter, type VerifiedFirebaseUser } from './server/routes/stripePortal.ts';
import { createCreditPacksRouter } from './server/routes/creditPacks.ts';
import {
  consumeOneCreditAtomically,
  grantCreditsIdempotently,
  InMemoryCreditLedgerStore,
} from './server/services/creditLedgerService.ts';
import {
  ensureStripeComebackPromoCode,
  ensureStripeCreditPackCatalog,
  getCachedCreditPackCatalogSnapshot,
  RECOMMENDED_STRIPE_WEBHOOK_EVENTS,
} from './server/services/stripeCatalogSync.ts';
import { createFundingInquiryRouter } from './server/routes/fundingInquiry.ts';
import { createNativeBuyerIntakeRouter } from './server/routes/nativeBuyerIntake.ts';
import { createSponsorshipInquiryRouter } from './server/routes/sponsorshipInquiry.ts';
import { createBrokerDealReviewRouter } from './server/routes/brokerDealReview.ts';
import { createBrokerInquiryRouter } from './server/routes/brokerInquiry.ts';
import { createMarketplaceRouter } from './server/routes/marketplace.ts';
import {
  buildSignedDownloadLinks,
  createPaidPdfGuardMiddleware,
  createTemplatesRouter,
} from './server/routes/templates.ts';
import { createExcelVaultRouter } from './server/routes/excelVault.ts';
import { createAmazonPartsRouter } from './server/routes/amazonParts.ts';
import { createBovEnrichmentRouter } from './server/routes/bovEnrichment.ts';
import { createValuationAccessRouter } from './server/routes/valuationAccess.ts';
import { createDealPacketRouter } from './server/routes/dealPacket.ts';
import { createOtpAuthRouter } from './server/routes/otpAuth.ts';
import {
  createOutboundEmailRouter,
  type AuthenticatedSenderActor,
} from './server/routes/outboundEmail.ts';
import { otpAuthService } from './server/services/otpAuthService.ts';
import { createAnalyticsRouter } from './server/routes/analytics.ts';
import {
  createCronAutomationsRouter,
  startAutomationScheduler,
} from './server/routes/cronAutomations.ts';
import { createDiagnosticsRouter } from './server/routes/diagnostics.ts';
import {
  emitPlatformActivityAlert,
  trackCheckoutCompleted,
  trackCheckoutExpired,
  trackCheckoutStarted,
} from './server/services/analyticsAlertService.ts';
import { resolveUnlockedWorkbookIdsForTier } from './src/config/operator-workbooks.ts';
import {
  CLEANBI_VIDEO_PUBLIC_URL,
  cleanbiVideoGenerateRequestSchema,
  generateCleanbiGuideVideo,
  getCleanbiVideoStatus,
  resolveExistingCleanbiVideoFile,
} from './server/services/cleanbiVideoService.ts';
import { createFirebaseJwtVerifier } from './server/auth/firebaseJwt.ts';
import { FirestoreRateAndQuotaStore } from './server/services/firestoreRateAndQuotaStore.ts';
import { CostGuardService } from './server/services/costGuardService.ts';
import {
  createGlobalRateLimitMiddleware,
  createSecurityHeadersMiddleware,
} from './server/middleware/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, 'dist');
const IS_TSX_RUNTIME = process.execArgv.some((arg) => arg.includes('tsx'));
const IS_PRODUCTION =
  process.env.NODE_ENV === 'production' ||
  (process.env.NODE_ENV !== 'development' &&
    !IS_TSX_RUNTIME &&
    fs.existsSync(path.join(DIST_DIR, 'index.html')));

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--port' || arg === '-p') {
      const next = Number(args[i + 1]);
      if (Number.isInteger(next) && next > 0 && next < 65536) return next;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) return parsed;
    }
  }
  if (IS_PRODUCTION) {
    const envPort = Number(process.env.PORT);
    if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) return envPort;
  }
  return 3000;
}

const PORT = resolveServerPort();
const ALERT_RECIPIENT =
  process.env.BUYER_INTAKE_PRIMARY_EMAIL ||
  process.env.ALERT_EMAIL_TO ||
  'n.kremers@grandstageexits.com';

function readFirebaseServerConfig(): {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
} {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as {
      projectId?: string;
      apiKey?: string;
      firestoreDatabaseId?: string;
    };
    return {
      projectId: parsed.projectId ?? '',
      apiKey: parsed.apiKey ?? '',
      firestoreDatabaseId:
        parsed.firestoreDatabaseId ||
        'ai-studio-washbizhub1-363f386e-732c-4d59-af95-0f33bebcb141',
    };
  } catch {
    return {
      projectId: '',
      apiKey: '',
      firestoreDatabaseId:
        'ai-studio-washbizhub1-363f386e-732c-4d59-af95-0f33bebcb141',
    };
  }
}

const FIREBASE_SERVER_CONFIG = readFirebaseServerConfig();
const firebaseJwtVerifier = createFirebaseJwtVerifier({
  projectId: FIREBASE_SERVER_CONFIG.projectId,
});

// Short-lived in-memory cache of Firestore admins/{uid} existence checks (60s TTL)
const adminDocCheckCache = new Map<string, { isAdmin: boolean; expiresAtMs: number }>();

async function checkFirestoreAdminRecord(uid: string, idToken: string): Promise<boolean> {
  const cached = adminDocCheckCache.get(uid);
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.isAdmin;
  }
  if (!FIREBASE_SERVER_CONFIG.projectId || !FIREBASE_SERVER_CONFIG.firestoreDatabaseId) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_SERVER_CONFIG.projectId
    )}/databases/${encodeURIComponent(
      FIREBASE_SERVER_CONFIG.firestoreDatabaseId
    )}/documents/admins/${encodeURIComponent(uid)}`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: controller.signal,
    });
    const isAdmin = resp.ok;
    adminDocCheckCache.set(uid, { isAdmin, expiresAtMs: Date.now() + 60_000 });
    return isAdmin;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyAdminBearerToken(
  req: Request
): Promise<
  | { ok: true; email: string; uid: string; idToken: string; role?: 'master' | 'verified_user' | 'admin' }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token.' };
  }
  const idToken = match[1].trim();
  if (!idToken || idToken.length > 8192) {
    return { ok: false, status: 401, error: 'Invalid Bearer token.' };
  }

  // Support verified Grand Stage Exits Email OTP sessions
  if (otpAuthService.isOtpTokenFormat(idToken)) {
    const otpVerified = otpAuthService.verifySessionToken(idToken);
    if (!otpVerified.ok) {
      return { ok: false, status: otpVerified.status, error: otpVerified.error };
    }
    return {
      ok: true,
      email: otpVerified.account.email,
      uid: otpVerified.claims.sub,
      idToken,
      role: otpVerified.account.role,
    };
  }

  const verified = await firebaseJwtVerifier.verifyIdToken(idToken);
  if (!verified.ok) {
    return { ok: false, status: verified.status, error: verified.error };
  }

  const { uid, email, emailVerified, isAdminClaim } = verified.claims;
  if (!emailVerified) {
    return { ok: false, status: 403, error: 'Email address must be verified for admin access.' };
  }

  const authorized =
    isAdminClaim ||
    isVerifiedAdminUser({ email, emailVerified }) ||
    (await checkFirestoreAdminRecord(uid, idToken));

  if (!authorized) {
    return {
      ok: false,
      status: 403,
      error: 'Authenticated account is not an authorized WashBizHub broker admin.',
    };
  }
  return { ok: true, email, uid, idToken, role: 'admin' };
}

async function verifyMasterAccess(
  req: Request
): Promise<
  { ok: true; email: string; isMaster: boolean } | { ok: false; status: number; error: string }
> {
  const verified = await verifyAdminBearerToken(req);
  if (!verified.ok) {
    return verified;
  }
  const isMaster = verified.role === 'master' || verified.role === 'admin';
  return { ok: true, email: verified.email, isMaster };
}

async function verifySenderAccess(
  req: Request
): Promise<
  | { ok: true; actor: AuthenticatedSenderActor }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return {
      ok: false,
      status: 401,
      error: 'Sign in with your Grand Stage Exits OTP account or Admin Google account to send emails.',
    };
  }
  const token = match[1].trim();
  if (otpAuthService.isOtpTokenFormat(token)) {
    const otpVerified = otpAuthService.verifySessionToken(token);
    if (!otpVerified.ok) {
      return { ok: false, status: otpVerified.status, error: otpVerified.error };
    }
    return {
      ok: true,
      actor: {
        email: otpVerified.account.email,
        name: otpVerified.account.name,
        role: otpVerified.account.role,
      },
    };
  }

  const adminVerified = await verifyAdminBearerToken(req);
  if (!adminVerified.ok) {
    return adminVerified;
  }
  return {
    ok: true,
    actor: {
      email: adminVerified.email,
      name:
        adminVerified.email.toLowerCase() === 'n.kremers@grandstageexits.com' ||
        adminVerified.email.toLowerCase() === 'nick@washbizhub.com'
          ? 'Nicholas Kremers'
          : adminVerified.email.split('@')[0],
      role: 'admin',
    },
  };
}

async function verifyUserBearerToken(
  req: Request
): Promise<
  | { ok: true; user: VerifiedFirebaseUser }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Authentication required. Missing Authorization Bearer token.' };
  }
  const idToken = match[1].trim();
  if (!idToken || idToken.length > 8192) {
    return { ok: false, status: 401, error: 'Invalid Authorization Bearer token.' };
  }

  if (otpAuthService.isOtpTokenFormat(idToken)) {
    const otpVerified = otpAuthService.verifySessionToken(idToken);
    if (!otpVerified.ok) {
      return { ok: false, status: otpVerified.status, error: otpVerified.error };
    }
    return {
      ok: true,
      user: {
        uid: otpVerified.claims.sub,
        email: otpVerified.account.email,
        emailVerified: true,
        idToken,
      },
    };
  }

  const verified = await firebaseJwtVerifier.verifyIdToken(idToken);
  if (!verified.ok) {
    return { ok: false, status: verified.status, error: verified.error };
  }

  const { uid, email, emailVerified } = verified.claims;
  if (!uid || !email) {
    return { ok: false, status: 401, error: 'Invalid authenticated Firebase user record.' };
  }
  return {
    ok: true,
    user: {
      uid,
      email,
      emailVerified,
      idToken,
    },
  };
}

async function resolveOptionalVerifiedAdmin(req: Request): Promise<{ isAdmin: boolean; email: string | null }> {
  const authHeader = req.headers.authorization || '';
  if (!/^Bearer\s+.+$/i.test(authHeader)) {
    return { isAdmin: false, email: null };
  }
  const verified = await verifyAdminBearerToken(req);
  // OTP 'verified_user' team sessions pass verifyAdminBearerToken but are
  // not admins; they must not unlock the paid template vault.
  if (verified.ok && (verified.role === 'admin' || verified.role === 'master')) {
    return { isAdmin: true, email: verified.email };
  }
  return { isAdmin: false, email: null };
}

function getClientIpHash(req: Request): string {
  const forwarded = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  const rawIp = forwarded || req.ip || req.socket.remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(`wbh-ip:${rawIp}`).digest('hex').slice(0, 32);
}

// Persistent Firestore-backed store for rate limits, CLEANBI™ free quotas, and Stripe webhook deduplication
const persistentQuotaStore = new FirestoreRateAndQuotaStore();
const costGuard = new CostGuardService({ quotaStore: persistentQuotaStore });

function resolveAppBaseUrl(req: Request): string {
  return resolveSafeAppBaseUrl(req);
}

// Persistent per-IP rate limiter backed by Firestore (survives server restarts)
async function checkRateLimit(ip: string, limit = 20, scope = 'public_route'): Promise<boolean> {
  const ipHash = crypto.createHash('sha256').update(`wbh-ip:${ip}`).digest('hex').slice(0, 32);
  const result = await persistentQuotaStore.checkRateLimit({
    scope,
    identifier: ipHash,
    limit,
    windowMs: 15 * 60 * 1000,
  });
  return result.allowed;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
  cleanbiGrade: z.string().max(32).optional().default(''),
  propertyAddress: z.string().max(240).optional().default(''),
  source: z.string().max(80).optional().default('buyer_intake'),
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
  cleanbiGrade: z.string().max(32).optional().default(''),
  source: z.string().max(80).optional().default('seller_intake'),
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

const revenueThresholdAlertSchema = z.object({
  channel: z.enum(['email', 'slack', 'both']),
  recipientEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
  webhookUrl: z.string().trim().max(500).optional().or(z.literal('')),
  severity: z.enum(['warning', 'critical']),
  rangeLabel: z.string().trim().min(1).max(60),
  storeCount: z.number().int().min(1).max(500),
  targetMonthlyRevenueUsd: z.number().finite().positive().max(50_000_000),
  thresholdFloorUsd: z.number().finite().nonnegative().max(50_000_000),
  breachedMonthCount: z.number().int().min(1).max(120),
  totalMonthCount: z.number().int().min(1).max(120),
  worstMonthLabel: z.string().trim().min(1).max(80),
  worstMonthActualUsd: z.number().finite().nonnegative().max(50_000_000),
  worstMonthShortfallPercent: z.number().finite().min(0).max(100),
  worstMonthShortfallDollars: z.number().finite().nonnegative().max(50_000_000),
  alertSignature: z.string().trim().min(1).max(160),
});

const freeGradeDripSchema = z.object({
  email: z.string().email().max(160),
  address: z.string().min(3).max(200),
  grade: z.string().min(1).max(8),
  score: z.number().min(0).max(100),
  renterDensityPercent: z.number().min(0).max(100),
  // null = competitors not scanned for this address
  competitorsWithin1_5Miles: z.number().min(0).max(500).nullable(),
});

const purchaseReceiptSchema = z.object({
  orderId: z.string().min(2).max(64),
  buyerEmail: z.string().email().max(160),
  buyerName: z.string().min(1).max(120),
  tierId: z.enum([
    'free_grade',
    'full_cleanbi',
    'acquisition_memo',
    'buyer_bundle',
    'pro_monthly',
    'broker_elite',
    'template_business_plan',
    'template_startup_budget',
    'template_equipment_planner',
    'template_operator_vault',
  ]),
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
    'free_grade_day4',
    'free_grade_day5',
    'free_grade_day7',
    'purchase_receipt',
    'payment_failed_dunning',
    'abandoned_cart_recovery',
    'cleanbi_activity_admin_alert',
    'lease_expiration_90d_alert',
    'lease_expiration_30d_alert',
  ]),
  to: z.string().email().max(160),
});

const cleanbiGradeSchema = z.object({
  address: z.string().trim().min(3).max(200),
  registeredEmail: z.string().trim().email().max(160).optional().nullable(),
  clientAnonymousUsed: z.number().int().min(0).max(100).optional().default(0),
  clientEmailUsed: z.number().int().min(0).max(100).optional().default(0),
  proSubscriberEmail: z.string().trim().email().max(160).optional().nullable(),
});

const cleanbiUnlockEmailSchema = z.object({
  email: z.string().trim().email().max(160),
  address: z.string().trim().max(200).optional().default(''),
  grade: z.string().trim().max(8).optional(),
  score: z.number().min(0).max(100).optional(),
  renterDensityPercent: z.number().min(0).max(100).optional(),
  competitorsWithin1_5Miles: z.number().min(0).max(500).nullable().optional(),
  clientAnonymousUsed: z.number().int().min(0).max(100).optional().default(0),
});

const cleanbiQuotaStatusSchema = z.object({
  registeredEmail: z.string().trim().email().max(160).optional().nullable(),
  clientAnonymousUsed: z.number().int().min(0).max(100).optional().default(0),
  clientEmailUsed: z.number().int().min(0).max(100).optional().default(0),
});

const stripeCheckoutSchema = z.object({
  tierId: z.enum([
    'full_cleanbi',
    'acquisition_memo',
    'buyer_bundle',
    'pro_monthly',
    'pro_annual',
    'broker_elite',
    'broker_elite_annual',
    'service_guy_pro',
    'service_guy_pro_annual',
    'template_business_plan',
    'template_startup_budget',
    'template_equipment_planner',
    'template_operator_vault',
  ]),
  buyerEmail: z.string().trim().email().max(160),
  buyerName: z.string().trim().min(1).max(120),
  address: z.string().trim().max(200).optional().default(''),
  stripeCustomerId: z.string().trim().max(120).optional(),
  clientRequestId: z.string().trim().max(120).optional(),
  returnContext: z.enum(['templates']).optional(),
});

const billingPortalSchema = z
  .object({
    email: z.string().trim().email().max(160).optional(),
    stripeCustomerId: z.string().trim().max(120).optional(),
  })
  .refine((v) => Boolean(v.email || v.stripeCustomerId), {
    message: 'Provide an account email or Stripe customer ID.',
  });

const entitlementCheckSchema = z.object({
  email: z.string().trim().email().max(160),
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
  electricRateSource: z.string().max(120).nullable().optional().default(null),
  floodZoneSummary: z.string().max(240).nullable().optional().default(null),
  trafficSummary: z.string().max(240).nullable().optional().default(null),
  attomSummary: z.string().max(500).nullable().optional().default(null),
  perplexityNnnSummary: z.string().max(800).nullable().optional().default(null),
  inputs: liveCallInputsSchema,
});

const fulfilledStripeSessionIds = new Set<string>();
const serverEntitlementStore = new ServerEntitlementStore();
const cleanbiCreditStore = new InMemoryCreditLedgerStore({
  readRemoteBalance: fetchUserCleanbiCreditsFromFirestore,
  persistGrant: async (tx, nextBalance, authToken) => {
    await persistCreditPackGrantToFirestore({
      sessionId: tx.sessionId,
      uid: tx.uid,
      packId: tx.packId,
      creditsDelta: tx.creditsDelta,
      amountCents: tx.amountCents,
      customerEmail: tx.customerEmail,
      nextBalance,
      authToken,
    });
  },
  persistConsume: async (uid, nextBalance, _address, authToken) => {
    await syncConsumedCreditToFirestore({
      uid,
      nextBalance,
      authToken,
    });
  },
});

async function handleBuyerIntakeEmail(req: Request, res: Response) {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!(await checkRateLimit(clientIp, 20, 'buyer_intake'))) {
    res.status(429).json({
      ok: false,
      dispatched: false,
      adminDelivered: false,
      error: 'Too many submissions from this connection. Please wait a few minutes.',
    });
    return;
  }

  const parsed = buyerAlertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      ok: false,
      dispatched: false,
      adminDelivered: false,
      error: 'Invalid buyer intake payload.',
    });
    return;
  }

  const lead = parsed.data;
  const appBaseUrl = resolveAppBaseUrl(req);
  const routing = getActiveLeadRoutingSettings();
  const adminRecipients = getAdminAlertRecipients();
  const alertRecipient = routing.alertEmail || adminRecipients.to || ALERT_RECIPIENT;
  const alertCc = adminRecipients.cc.filter(
    (addr) => addr.toLowerCase() !== alertRecipient.toLowerCase()
  );
  const timelineDisplay = TIMELINE_LABELS[lead.timeline] || lead.timeline;
  const interestsDisplay = lead.serviceInterests.map((i) => INTEREST_LABELS[i] || i);
  const budgetLabel =
    lead.budgetLabel ||
    `$${Math.round(lead.minBudget / 1000)}k–$${Math.round(lead.maxBudget / 1000)}k`;
  const liquidCashLabel =
    lead.liquidCashLabel || `$${Math.round(lead.liquidCapital).toLocaleString()}`;
  const computedHotBuyer =
    lead.hotBuyer ||
    (lead.liquidCapital >= 100_000 &&
      (lead.timeline === 'immediate_30d' || lead.timeline === '1_3_months'));
  const logs: EmailDispatchRecord[] = [];

  const buyerEmailPayload = {
    buyerId: lead.buyerId,
    name: lead.name,
    email: lead.email || 'no-email@washbizhub.com',
    phone: lead.phone,
    targetLocation: lead.targetLocation || lead.targetStates.join(', '),
    targetStates: lead.targetStates,
    budgetLabel,
    liquidCashLabel,
    timeline: timelineDisplay,
    hotBuyer: computedHotBuyer,
    serviceInterests: interestsDisplay,
    notes: lead.notes,
  };

  // 1. Admin Lead Alert -> n.kremers@grandstageexits.com (CC nick@washbizhub.com, rzrbackreb444@gmail.com; env-overridable)
  const adminRendered = renderBuyerIntakeAdminAlert(buyerEmailPayload, appBaseUrl);

  const adminLog = await dispatchViaResend({
    templateKey: 'buyer_intake_admin_alert',
    inquiryId: lead.buyerId,
    to: alertRecipient,
    cc: alertCc,
    subject: adminRendered.subject,
    html: adminRendered.html,
    text: adminRendered.text,
    replyTo: lead.email && lead.email.includes('@') ? lead.email : undefined,
    metadataSummary: `${computedHotBuyer ? 'HOT BUYER ' : 'Buyer '}${lead.name} | ${lead.targetStates.join('/')} | ID ${lead.buyerId}`,
  });
  logs.push(adminLog);

  // 2. Buyer Confirmation Auto-Responder -> submitter email
  const validEmail = z.string().email().safeParse(lead.email.trim());
  if (validEmail.success) {
    const buyerRendered = renderBuyerIntakeAutoResponder(buyerEmailPayload, appBaseUrl);
    const buyerLog = await dispatchViaResend({
      templateKey: 'buyer_intake_autoresponder',
      inquiryId: lead.buyerId,
      to: validEmail.data,
      subject: buyerRendered.subject,
      html: buyerRendered.html,
      text: buyerRendered.text,
      replyTo: 'nick@washbizhub.com',
      metadataSummary: `Buyer confirmation for ${lead.name} | ${lead.targetStates.join('/')}`,
    });
    logs.push(buyerLog);
  }

  // Persist Resend delivery logs server-side to Firestore `email_logs`
  await Promise.allSettled(
    logs.map((entry) =>
      recordEmailLogInFirestore({
        ...entry,
        inquiryId: lead.buyerId,
      })
    )
  );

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
            budgetLabel,
            liquidCapital: lead.liquidCapital,
            liquidCashLabel,
            timeline: timelineDisplay,
            hotBuyer: computedHotBuyer,
            serviceInterests: interestsDisplay,
            notes: lead.notes,
            crmSyncStatus: 'washbizhub_only',
          },
        })
      : { status: 'skipped' as const, errorMessage: '' };

  // 4. Optional Grand Stage Exits CRM webhook forwarder (falls back cleanly to Firestore + admin email when unset)
  const grandStageWebhookResult = await forwardLeadToGrandStageCrm({
    leadType: 'buyer_match',
    leadId: lead.buyerId,
    source: lead.source || 'buyer_intake',
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    targetState: lead.targetStates.join(', ') || lead.targetLocation,
    budget: budgetLabel,
    timeline: timelineDisplay,
    cleanbiGrade: lead.cleanbiGrade || '',
    propertyAddress: lead.propertyAddress || lead.targetLocation,
    metadata: {
      targetLocation: lead.targetLocation,
      targetStates: lead.targetStates,
      minBudget: lead.minBudget,
      maxBudget: lead.maxBudget,
      liquidCapital: lead.liquidCapital,
      liquidCashLabel,
      hotBuyer: computedHotBuyer,
      serviceInterests: interestsDisplay,
      notes: lead.notes,
    },
  });

  const adminDelivered = adminLog.status === 'sent';
  const statusCode = adminDelivered ? 200 : adminLog.httpStatus || 502;
  if (!adminDelivered) {
    console.error(`[Buyer Intake Email FAIL] buyerId=${lead.buyerId}: ${adminLog.errorMessage}`);
  }
  // Persist delivery logs server-side; never return admin recipients or
  // raw dispatch logs to unauthenticated callers.
  for (const log of logs) {
    void recordEmailLogInFirestore(log).catch(() => undefined);
  }
  res.status(statusCode).json({
    ok: adminDelivered,
    dispatched: adminDelivered,
    adminDelivered,
    error: adminDelivered
      ? undefined
      : 'We could not deliver your buyer intake just now. Please try again or call (833) 473-9487 ext. 1008.',
    webhookStatus: webhookResult.status,
    grandStageWebhookResult: {
      status: grandStageWebhookResult.status,
      forwarded: grandStageWebhookResult.forwarded,
      fallbackActive: grandStageWebhookResult.fallbackActive,
    },
  });
}

async function handleSellerIntakeEmail(req: Request, res: Response) {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!(await checkRateLimit(clientIp, 20, 'seller_intake'))) {
    res.status(429).json({
      ok: false,
      dispatched: false,
      adminDelivered: false,
      error: 'Too many submissions from this connection. Please wait a few minutes.',
    });
    return;
  }

  const parsed = sellerAlertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      ok: false,
      dispatched: false,
      adminDelivered: false,
      error: 'Invalid seller intake payload.',
    });
    return;
  }

  const lead = parsed.data;
  const appBaseUrl = resolveAppBaseUrl(req);
  const routing = getActiveLeadRoutingSettings();
  const adminRecipients = getAdminAlertRecipients();
  const alertRecipient = routing.alertEmail || adminRecipients.to || ALERT_RECIPIENT;
  const alertCc = adminRecipients.cc.filter(
    (addr) => addr.toLowerCase() !== alertRecipient.toLowerCase()
  );
  const timelineDisplay = SELLER_TIMELINE_LABELS[lead.sellingTimeline] || lead.sellingTimeline;
  const interestsDisplay = lead.sellerInterests.map((i) => SELLER_INTEREST_LABELS[i] || i);
  const computedMotivated =
    lead.motivatedSeller ||
    lead.sellingTimeline === 'immediate_30d' ||
    lead.sellingTimeline === '3_6_months';
  const logs: EmailDispatchRecord[] = [];

  const sellerEmailPayload = {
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
  };

  // 1. Admin Seller Lead Alert -> n.kremers@grandstageexits.com (CC nick@washbizhub.com, rzrbackreb444@gmail.com; env-overridable)
  const adminRendered = renderSellerIntakeAdminAlert(sellerEmailPayload, appBaseUrl);

  const adminLog = await dispatchViaResend({
    templateKey: 'seller_intake_admin_alert',
    inquiryId: lead.dealId,
    to: alertRecipient,
    cc: alertCc,
    subject: adminRendered.subject,
    html: adminRendered.html,
    text: adminRendered.text,
    replyTo: lead.sellerEmail,
    metadataSummary: `${computedMotivated ? 'MOTIVATED SELLER ' : 'Seller '}${lead.city}, ${lead.state} | ID ${lead.dealId}`,
  });
  logs.push(adminLog);

  // 2. Seller Confirmation Auto-Responder -> submitter email
  const sellerRendered = renderSellerIntakeAutoResponder(sellerEmailPayload, appBaseUrl);

  const sellerLog = await dispatchViaResend({
    templateKey: 'seller_intake_autoresponder',
    inquiryId: lead.dealId,
    to: lead.sellerEmail,
    subject: sellerRendered.subject,
    html: sellerRendered.html,
    text: sellerRendered.text,
    replyTo: 'nick@washbizhub.com',
    metadataSummary: `Seller confirmation for ${lead.sellerName} | ${lead.city}, ${lead.state}`,
  });
  logs.push(sellerLog);

  // Persist Resend delivery logs server-side to Firestore `email_logs`
  await Promise.allSettled(
    logs.map((entry) =>
      recordEmailLogInFirestore({
        ...entry,
        inquiryId: lead.dealId,
      })
    )
  );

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

  // 4. Optional Grand Stage Exits CRM webhook forwarder (falls back cleanly to Firestore + admin email when unset)
  const sellerBudgetDisplay = lead.needValuation
    ? 'Need Valuation / BOV'
    : `$${Math.round(lead.askingPrice).toLocaleString('en-US')}`;
  const grandStageWebhookResult = await forwardLeadToGrandStageCrm({
    leadType: 'seller_valuation',
    leadId: lead.dealId,
    source: lead.source || 'seller_intake',
    name: lead.sellerName,
    email: lead.sellerEmail,
    phone: lead.sellerPhone,
    targetState: lead.state,
    budget: sellerBudgetDisplay,
    timeline: timelineDisplay,
    cleanbiGrade: lead.cleanbiGrade || '',
    propertyAddress: lead.storeAddress,
    metadata: {
      city: lead.city,
      askingPrice: lead.askingPrice,
      needValuation: lead.needValuation,
      monthlyGross: lead.monthlyGross,
      monthlyRent: lead.monthlyRent,
      leaseYearsRemaining: lead.leaseYearsRemaining,
      realEstateIncluded: lead.realEstateIncluded,
      washerCount: lead.washerCount,
      dryerCount: lead.dryerCount,
      avgEquipmentAgeYears: lead.avgEquipmentAgeYears,
      motivatedSeller: computedMotivated,
      sellerInterests: interestsDisplay,
      notes: lead.notes,
    },
  });

  const adminDelivered = adminLog.status === 'sent';
  const statusCode = adminDelivered ? 200 : adminLog.httpStatus || 502;
  if (!adminDelivered) {
    console.error(`[Seller Intake Email FAIL] dealId=${lead.dealId}: ${adminLog.errorMessage}`);
  }
  for (const log of logs) {
    void recordEmailLogInFirestore(log).catch(() => undefined);
  }
  res.status(statusCode).json({
    ok: adminDelivered,
    dispatched: adminDelivered,
    adminDelivered,
    error: adminDelivered
      ? undefined
      : 'We could not deliver your seller intake just now. Please try again or call (833) 473-9487 ext. 1008.',
    webhookStatus: webhookResult.status,
    grandStageWebhookResult: {
      status: grandStageWebhookResult.status,
      forwarded: grandStageWebhookResult.forwarded,
      fallbackActive: grandStageWebhookResult.fallbackActive,
    },
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(createSecurityHeadersMiddleware());
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  // Verified Stripe Webhook MUST receive the raw Buffer before express.json() parses the body
  app.post(
    '/api/stripe/webhook',
    express.raw({ type: 'application/json', limit: '1mb' }),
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

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Stripe webhook requires a non-empty raw JSON request body.' });
        return;
      }
      const rawBody = req.body;

      try {
        const stripe = createStripeClient(secretKey);
        const appBaseUrl = resolveAppBaseUrl(req);

        const result = await verifyAndProcessStripeWebhook(stripe, {
          rawBody,
          signature,
          webhookSecret,
          webhookSecretTest: process.env.STRIPE_WEBHOOK_SECRET_TEST?.trim() || undefined,
          appBaseUrl,
          fulfilledSessionIds: fulfilledStripeSessionIds,
          claimEventKey: (dedupKey, eventType) =>
            persistentQuotaStore.claimStripeWebhookKey(dedupKey, eventType),
          completeEventKey: (dedupKey, eventType) =>
            persistentQuotaStore.completeStripeWebhookKey(dedupKey, eventType),
          failEventKey: (dedupKey, eventType, errorMessage) =>
            persistentQuotaStore.failStripeWebhookKey(dedupKey, eventType, errorMessage),
          onStageLog: (entry) => {
            console.log(
              JSON.stringify({
                timestamp: new Date().toISOString(),
                event: 'stripe_webhook_stage',
                eventId: entry.eventId,
                eventType: entry.eventType,
                stage: entry.stage,
                ...(entry.detail ? { detail: entry.detail } : {}),
              })
            );
          },
          onFulfill: async (order) => {
            serverEntitlementStore.recordCheckoutFulfilled(order);
            const tierMeta = PRICING_TIERS[order.tierId];
            const amountDisplay = order.amountTotalCents
              ? formatCentsUsd(order.amountTotalCents)
              : tierMeta.priceDisplay;
            const unlockedWorkbookIds = resolveUnlockedWorkbookIdsForTier(order.tierId);
            const downloadLinks =
              unlockedWorkbookIds.length > 0
                ? buildSignedDownloadLinks({
                    workbookIds: unlockedWorkbookIds,
                    appBaseUrl,
                    subjectEmail: order.buyerEmail || undefined,
                    ttlSeconds: 60 * 60 * 24 * 30,
                  }).map((item) => ({ label: item.title, url: item.downloadUrl }))
                : undefined;
            const rendered = renderPurchaseReceiptEmail({
              orderId: order.orderId,
              buyerName: order.buyerName,
              tierName: tierMeta.name,
              priceDisplay: amountDisplay,
              address: order.address,
              appBaseUrl,
              isSubscription: order.isSubscription,
              toolAccessUrl: order.toolAccessUrl,
              billingPortalUrl: order.isSubscription ? order.billingPortalUrl : undefined,
              downloadLinks,
            });

            const emailLog: EmailDispatchRecord = order.buyerEmail
              ? await dispatchViaResend({
                  templateKey: 'purchase_receipt',
                  to: order.buyerEmail,
                  subject: rendered.subject,
                  html: rendered.html,
                  text: rendered.text,
                  replyTo: 'nick@washbizhub.com',
                  metadataSummary: `Stripe Checkout ${order.orderId} | ${tierMeta.name} (${amountDisplay}) | Session ${order.sessionId}`,
                })
              : {
                  id: `eml-stripe-${Date.now()}`,
                  templateKey: 'purchase_receipt',
                  to: ALERT_RECIPIENT,
                  subject: rendered.subject,
                  status: 'failed',
                  provider: 'resend',
                  providerMessageId: '',
                  errorMessage: 'Stripe checkout session completed without buyer email.',
                  metadataSummary: `Stripe Checkout ${order.orderId} | Session ${order.sessionId}`,
                  createdAtIso: new Date().toISOString(),
                };

            await Promise.all([
              recordWebhookFulfillmentInFirestore({
                orderId: order.orderId,
                tierId: order.tierId,
                address: order.address,
                sessionId: order.sessionId,
                emailLog,
                includeFunnelEvent: true,
              }),
              trackCheckoutCompleted({
                stripeSessionId: order.sessionId,
                customerEmail: order.buyerEmail,
                customerName: order.buyerName,
                itemId: order.tierId,
                itemName: tierMeta.name,
                productType: order.tierId.startsWith('template_') ? 'template' : 'pricing_tier',
                amountCents: order.amountTotalCents || Math.round(tierMeta.priceDollars * 100),
                address: order.address,
                appBaseUrl,
              }),
            ]);
          },
          onCreditPackFulfill: async (packOrder) => {
            let grantedOrQueued = false;
            let receiptAddressLine = '';

            if (packOrder.uid) {
              const grantResult = await grantCreditsIdempotently(cleanbiCreditStore, {
                sessionId: packOrder.sessionId,
                uid: packOrder.uid,
                packId: packOrder.packId,
                creditsToAdd: packOrder.creditsToAdd,
                amountCents: packOrder.amountTotalCents,
                customerEmail: packOrder.buyerEmail,
              });
              grantedOrQueued = grantResult.granted;
              receiptAddressLine = `${packOrder.creditsToAdd} CLEANBI™ Credits added (Balance: ${grantResult.balanceAfter})`;
            } else if (packOrder.buyerEmail && cleanbiCreditStore.recordPendingEmailGrant) {
              const pending = await cleanbiCreditStore.recordPendingEmailGrant({
                sessionId: packOrder.sessionId,
                email: packOrder.buyerEmail,
                packId: packOrder.packId,
                creditsToAdd: packOrder.creditsToAdd,
                amountCents: packOrder.amountTotalCents,
              });
              grantedOrQueued = pending.queued;
              receiptAddressLine = `${packOrder.creditsToAdd} CLEANBI™ Credits reserved — sign in with ${packOrder.buyerEmail} to claim automatically`;
            }

            if (grantedOrQueued && packOrder.buyerEmail) {
              const packLabel =
                packOrder.creditsToAdd === 20
                  ? 'CLEANBI™ 5-Grade + 15-Grade Credit Bundle'
                  : packOrder.packId === 'pack_15'
                    ? '15-Grade CLEANBI™ Credit Pack'
                    : '5-Grade CLEANBI™ Credit Pack';
              const amountDisplay = formatCentsUsd(packOrder.amountTotalCents);
              const rendered = renderPurchaseReceiptEmail({
                orderId: `CRED-${packOrder.sessionId.slice(-8).toUpperCase()}`,
                buyerName: packOrder.buyerName,
                tierName: packLabel,
                priceDisplay: amountDisplay,
                address: receiptAddressLine,
                appBaseUrl,
                isSubscription: false,
                toolAccessUrl: `${appBaseUrl}/`,
              });
              const emailLog = await dispatchViaResend({
                templateKey: 'purchase_receipt',
                to: packOrder.buyerEmail,
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
                replyTo: 'nick@washbizhub.com',
                metadataSummary: `Stripe Credit Pack ${packOrder.packId} (+${packOrder.creditsToAdd} credits) | Session ${packOrder.sessionId}`,
              });
              await recordEmailLogInFirestore(emailLog);
            }

            await trackCheckoutCompleted({
              stripeSessionId: packOrder.sessionId,
              customerEmail: packOrder.buyerEmail,
              customerName: packOrder.buyerName,
              itemId: packOrder.packId,
              itemName:
                packOrder.packId === 'pack_15'
                  ? '15-Grade CLEANBI™ Credit Pack'
                  : '5-Grade CLEANBI™ Credit Pack',
              productType: 'credit_pack',
              amountCents: packOrder.amountTotalCents,
              appBaseUrl,
            });
          },
          onInvoicePaid: async (invoice) => {
            const amountDisplay = formatCentsUsd(invoice.amountPaidCents);
            const rendered = renderPurchaseReceiptEmail({
              orderId: invoice.invoiceId,
              buyerName: invoice.customerName,
              tierName: invoice.tierName,
              priceDisplay: amountDisplay,
              address: '',
              appBaseUrl,
              isSubscription: true,
              toolAccessUrl: invoice.toolAccessUrl,
              billingPortalUrl: invoice.billingPortalUrl,
            });

            const emailLog: EmailDispatchRecord = invoice.customerEmail
              ? await dispatchViaResend({
                  templateKey: 'purchase_receipt',
                  to: invoice.customerEmail,
                  subject: rendered.subject,
                  html: rendered.html,
                  text: rendered.text,
                  replyTo: 'nick@washbizhub.com',
                  metadataSummary: `Stripe Renewal ${invoice.invoiceId} | ${invoice.tierName} (${amountDisplay})`,
                })
              : {
                  id: `eml-inv-${Date.now()}`,
                  templateKey: 'purchase_receipt',
                  to: ALERT_RECIPIENT,
                  subject: rendered.subject,
                  status: 'failed',
                  provider: 'resend',
                  providerMessageId: '',
                  errorMessage: 'Stripe invoice.payment_succeeded missing customer_email.',
                  metadataSummary: `Stripe Invoice ${invoice.invoiceId}`,
                  createdAtIso: new Date().toISOString(),
                };

            await recordWebhookFulfillmentInFirestore({
              orderId: invoice.invoiceId,
              tierId: invoice.tierId,
              address: '',
              sessionId: invoice.invoiceId,
              emailLog,
              includeFunnelEvent: true,
            });
          },
          onPaymentFailed: async (failed) => {
            const amountDisplay = formatCentsUsd(failed.amountDueCents);
            const rendered = renderPaymentFailedDunningEmail({
              customerName: failed.customerName,
              planName: failed.tierName,
              amountDueDisplay: amountDisplay,
              invoiceId: failed.invoiceId,
              failureReason: failed.failureReason,
              billingPortalUrl: failed.billingPortalUrl,
              appBaseUrl,
            });

            const emailLog: EmailDispatchRecord = failed.customerEmail
              ? await dispatchViaResend({
                  templateKey: 'payment_failed_dunning',
                  to: failed.customerEmail,
                  subject: rendered.subject,
                  html: rendered.html,
                  text: rendered.text,
                  replyTo: 'nick@washbizhub.com',
                  metadataSummary: `Stripe Payment Failed ${failed.invoiceId} | ${failed.tierName} (${amountDisplay})`,
                })
              : {
                  id: `eml-dun-${Date.now()}`,
                  templateKey: 'payment_failed_dunning',
                  to: ALERT_RECIPIENT,
                  subject: rendered.subject,
                  status: 'failed',
                  provider: 'resend',
                  providerMessageId: '',
                  errorMessage: 'Stripe invoice.payment_failed missing customer_email.',
                  metadataSummary: `Stripe Payment Failed ${failed.invoiceId}`,
                  createdAtIso: new Date().toISOString(),
                };

            serverEntitlementStore.recordPaymentFailed(failed);
            await recordWebhookFulfillmentInFirestore({
              orderId: failed.invoiceId,
              tierId: failed.tierId,
              address: '',
              sessionId: failed.invoiceId,
              emailLog,
              includeFunnelEvent: false,
            });
          },
          onSubscriptionLifecycle: async (lifecycle) => {
            serverEntitlementStore.recordSubscriptionLifecycle(lifecycle);
            console.log(
              `[Stripe Subscription Lifecycle] ${lifecycle.eventType} sub=${lifecycle.subscriptionId} status=${lifecycle.status} tier=${lifecycle.tierId ?? 'unknown'}`
            );
          },
          onChargeRefunded: async (refund) => {
            serverEntitlementStore.recordChargeRefunded(refund);
            const amountDisplay = formatCentsUsd(refund.amountRefundedCents);
            await recordEmailLogInFirestore({
              id: `eml-ref-${Date.now()}`,
              templateKey: 'purchase_receipt',
              to: refund.receiptEmail || ALERT_RECIPIENT,
              subject: `Stripe Refund Processed — ${amountDisplay} (${refund.chargeId})`,
              status: 'sent',
              provider: 'resend',
              providerMessageId: refund.paymentIntentId || refund.chargeId,
              errorMessage: '',
              metadataSummary: `[Stripe Webhook] charge.refunded ${refund.chargeId} | ${amountDisplay} | Reason: ${refund.reason}`,
              createdAtIso: new Date().toISOString(),
            });
          },
          onPaymentIntentFailed: async (failed) => {
            const amountDisplay = formatCentsUsd(failed.amountCents);
            await recordEmailLogInFirestore({
              id: `eml-pif-${Date.now()}`,
              templateKey: 'payment_failed_dunning',
              to: failed.customerEmail || ALERT_RECIPIENT,
              subject: `Stripe Payment Failed — ${amountDisplay} (${failed.paymentIntentId})`,
              status: 'failed',
              provider: 'resend',
              providerMessageId: failed.paymentIntentId,
              errorMessage: `${failed.failureCode}: ${failed.failureMessage}`.slice(0, 280),
              metadataSummary: `[Stripe Webhook] payment_intent.payment_failed ${failed.paymentIntentId} | ${amountDisplay} | Code: ${failed.failureCode}`,
              createdAtIso: new Date().toISOString(),
            });
          },
          onChargeDisputeCreated: async (dispute) => {
            const amountDisplay = formatCentsUsd(dispute.amountCents);
            const emailLog = await dispatchViaResend({
              templateKey: 'payment_failed_dunning',
              to: ALERT_RECIPIENT,
              subject: `[URGENT] Stripe Dispute Opened — ${amountDisplay} (${dispute.disputeId})`,
              html: `<p><strong>Stripe charge dispute opened</strong></p><p>Dispute ID: ${dispute.disputeId}<br/>Charge ID: ${dispute.chargeId}<br/>Amount: ${amountDisplay} (${dispute.currency.toUpperCase()})<br/>Reason: ${dispute.reason}<br/>Status: ${dispute.status}${dispute.evidenceDueByIso ? `<br/>Evidence Due: ${dispute.evidenceDueByIso}` : ''}</p>`,
              text: `Stripe charge dispute opened\nDispute ID: ${dispute.disputeId}\nCharge ID: ${dispute.chargeId}\nAmount: ${amountDisplay} (${dispute.currency.toUpperCase()})\nReason: ${dispute.reason}\nStatus: ${dispute.status}${dispute.evidenceDueByIso ? `\nEvidence Due: ${dispute.evidenceDueByIso}` : ''}`,
              replyTo: 'nick@washbizhub.com',
              metadataSummary: `[Stripe Webhook] charge.dispute.created ${dispute.disputeId} | ${amountDisplay} | Reason: ${dispute.reason}`,
            });
            await recordEmailLogInFirestore(emailLog);
          },
          onSessionExpired: async (expired) => {
            await trackCheckoutExpired({
              stripeSessionId: expired.sessionId,
              customerEmail: expired.customerEmail,
              customerName: expired.customerName,
              itemId: expired.itemId,
              itemName: expired.itemName,
              productType: expired.productType,
              address: expired.address,
              amountCents: expired.amountTotalCents,
              appBaseUrl,
            });
          },
        });

        res.json(result);
      } catch (err) {
        const rawMsg =
          err instanceof Error ? err.message : 'Stripe webhook processing failed.';
        const safeMsg = rawMsg.replace(/(sk_|rk_|pk_|whsec_|re_)[A-Za-z0-9_]+/g, '[REDACTED]');

        if (err instanceof StripeWebhookSignatureError) {
          console.error(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              event: 'stripe_webhook_signature_rejected',
              detail: safeMsg.slice(0, 240),
            })
          );
          res.status(400).json({ error: safeMsg });
          return;
        }

        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            event: 'stripe_webhook_fulfillment_error',
            detail: safeMsg.slice(0, 240),
          })
        );
        res.status(500).json({
          error: 'Stripe webhook fulfillment failed; claim released for automatic Stripe retry.',
        });
      }
    }
  );

  // Field diagnostics AI endpoints (photo route uses scoped 6MB JSON parser before global 64KB cap)
  app.use(
    '/api/diagnostics',
    createDiagnosticsRouter({
      verifyUser: verifyUserBearerToken,
      resolveOptionalAdmin: resolveOptionalVerifiedAdmin,
      costGuard,
      checkProSubscription: async (email: string) => {
        const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
        if (!secretKey || !email) return false;
        const stripe = createStripeClient(secretKey);
        const ent = await checkActiveProSubscriptionForEmail(stripe, email, serverEntitlementStore);
        return Boolean(ent.hasActivePro || ent.hasServiceGuyPro);
      },
    })
  );

  // Admin-only daily cost-protection & cache telemetry (Maps/Gemini caps vs live usage)
  app.get('/api/admin/cost-guard', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const summary = await costGuard.getDailySummary();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...summary });
  });

  // Route-scoped high-limit multimodal Deal Packet parser (mounted before global 64kb JSON limit)
  app.use('/api/bov', createDealPacketRouter({ checkRateLimit }));

  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));
  app.use(createGlobalRateLimitMiddleware(persistentQuotaStore));

  // Grand Stage Exits Email OTP Auth & Master Team Account Management
  app.use('/api/auth', createOtpAuthRouter({ checkRateLimit, verifyMasterAccess }));

  // Authenticated Send-To-Anyone BOV Report & Custom Broker Email Dispatch
  app.use('/api/email', createOutboundEmailRouter({ verifySenderAccess, checkRateLimit }));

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

  // CLEANBI™ Server IP + Email Quota Status (hydrates incognito tabs accurately)
  app.post('/api/cleanbi/quota-status', async (req, res) => {
    const parsed = cleanbiQuotaStatusSchema.safeParse(req.body ?? {});
    const ipHash = getClientIpHash(req);
    const adminSession = await resolveOptionalVerifiedAdmin(req);
    const serverAnonUsed = await persistentQuotaStore.getIpAnonymousCount(ipHash);
    const registeredEmail = parsed.success ? parsed.data.registeredEmail?.toLowerCase() ?? null : null;
    const serverEmailRecord = registeredEmail
      ? await persistentQuotaStore.getEmailQuota(registeredEmail)
      : null;
    const anonymousGradesUsed = Math.max(
      serverAnonUsed,
      parsed.success ? parsed.data.clientAnonymousUsed : 0
    );
    const emailAccountGradesUsed = registeredEmail
      ? Math.max(
          serverEmailRecord?.gradesUsed ?? 0,
          parsed.success ? parsed.data.clientEmailUsed : 0,
          Math.min(ANONYMOUS_FREE_GRADE_LIMIT, anonymousGradesUsed)
        )
      : 0;

    const gateDecision = evaluateCleanbiGate({
      isAdmin: adminSession.isAdmin,
      hasProSubscription: false,
      anonymousGradesUsed,
      registeredEmail,
      emailAccountGradesUsed,
    });

    res.json({
      ok: true,
      quota: {
        anonymousGradesUsed,
        registeredEmail,
        emailAccountGradesUsed,
      },
      gateDecision,
    });
  });

  // CLEANBI™ Email Unlock (Grades #2 & #3 + Welcome/Lead-Capture Hook)
  app.post('/api/cleanbi/unlock-email', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!(await checkRateLimit(clientIp, 25, 'cleanbi_unlock_email'))) {
      res.status(429).json({
        ok: false,
        error: 'Too many requests from this connection. Please wait a few minutes.',
      });
      return;
    }

    const parsed = cleanbiUnlockEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: 'Enter a valid email address to unlock 2 additional free CLEANBI™ grades.',
      });
      return;
    }

    const ipHash = getClientIpHash(req);
    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const persistedAnon = await persistentQuotaStore.getIpAnonymousCount(ipHash);
    const serverAnonUsed = Math.max(persistedAnon, parsed.data.clientAnonymousUsed);
    if (serverAnonUsed > persistedAnon) {
      await persistentQuotaStore.incrementIpAnonymousCount(ipHash, serverAnonUsed - 1);
    }

    const existing = await persistentQuotaStore.getEmailQuota(normalizedEmail);
    const baselineGradesUsed = existing
      ? existing.gradesUsed
      : Math.min(ANONYMOUS_FREE_GRADE_LIMIT, serverAnonUsed);

    if (!existing) {
      await persistentQuotaStore.upsertEmailQuota(normalizedEmail, {
        gradesUsed: baselineGradesUsed,
        addresses: parsed.data.address ? [parsed.data.address] : [],
        unlockedAt: Date.now(),
      });
    }

    // Immediately dispatch Email #1 (Welcome + saved CLEANBI™ summary) & enroll in 4-step drip_sequences
    const appBaseUrl = resolveAppBaseUrl(req);
    const savedAddress = parsed.data.address || 'Your Saved Property Search';
    const savedGrade = parsed.data.grade || 'B+';
    const savedScore = parsed.data.score ?? 78;
    const savedRenterDensity = parsed.data.renterDensityPercent ?? 58;
    const savedCompetitors = parsed.data.competitorsWithin1_5Miles ?? null;

    const draftSequence = createInitialDripRecord({
      recipientEmail: normalizedEmail,
      address: savedAddress,
      grade: savedGrade,
      score: savedScore,
      renterDensityPercent: savedRenterDensity,
      competitorsWithin1_5Miles: savedCompetitors,
      step1Sent: false,
    });
    const unsubscribeUrl = buildUnsubscribeUrl(appBaseUrl, normalizedEmail, draftSequence.id);
    const welcomeRendered = renderFreeGradeDay0Email({
      address: savedAddress,
      grade: savedGrade,
      score: savedScore,
      renterDensityPercent: savedRenterDensity,
      competitorsWithin1_5Miles: savedCompetitors,
      appBaseUrl,
      unsubscribeUrl,
    });

    const welcomeEmailLog = await dispatchViaResend({
      templateKey: 'free_grade_day0',
      to: normalizedEmail,
      subject: welcomeRendered.subject,
      html: welcomeRendered.html,
      text: welcomeRendered.text,
      replyTo: 'nick@washbizhub.com',
      unsubscribeUrl,
      metadataSummary: `CLEANBI Email Unlock (Step 1/4) | ${savedGrade} (${savedScore}/100) | ${savedAddress.slice(0, 100)}`,
    });

    const welcomeEmailDispatched = welcomeEmailLog.status === 'sent';
    const enrolledSequence = upsertServerDripSequence({
      ...draftSequence,
      step: 1,
      lastSentStep: welcomeEmailDispatched ? 1 : 0,
    });

    // Persist drip_sequences state + email_log in Firestore
    void createDripSequenceInFirestore(enrolledSequence, welcomeEmailLog);

    // Emit real-time admin alert for CLEANBI™ email gate unlock
    void emitPlatformActivityAlert({
      eventType: 'cleanbi_email_unlock',
      title: `CLEANBI™ Email Unlocked — ${normalizedEmail}`,
      summary: `${normalizedEmail} unlocked Free Grades #2 & #3 (${savedGrade} · ${savedScore}/100 on ${savedAddress}).`,
      actorEmail: normalizedEmail,
      address: savedAddress,
      cleanbiGrade: savedGrade,
      cleanbiScore: savedScore,
      metadataRows: [
        { label: 'Drip Sequence', value: 'Enrolled (Step 1/4 Sent)' },
      ],
      appBaseUrl,
    }).catch(() => undefined);

    const adminSession = await resolveOptionalVerifiedAdmin(req);
    const gateDecision = evaluateCleanbiGate({
      isAdmin: adminSession.isAdmin,
      hasProSubscription: false,
      anonymousGradesUsed: serverAnonUsed,
      registeredEmail: normalizedEmail,
      emailAccountGradesUsed: baselineGradesUsed,
    });

    res.json({
      ok: true,
      registeredEmail: normalizedEmail,
      welcomeEmailDispatched,
      welcomeEmailLog,
      dripSequence: enrolledSequence,
      quota: {
        anonymousGradesUsed: serverAnonUsed,
        registeredEmail: normalizedEmail,
        emailAccountGradesUsed: baselineGradesUsed,
      },
      gateDecision,
    });
  });

  // Live Google Maps Geocoding + Places API (New) CLEANBI™ Enrichment with 1-Free -> 2-Email -> Hard-Paywall Enforcement
  app.post('/api/cleanbi/grade', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!(await checkRateLimit(clientIp, 45, 'cleanbi_grade'))) {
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

    const ipHash = getClientIpHash(req);
    const adminSession = await resolveOptionalVerifiedAdmin(req);
    const optionalUserAuth =
      typeof req.headers.authorization === 'string' &&
      req.headers.authorization.startsWith('Bearer ')
        ? await verifyUserBearerToken(req)
        : null;
    const verifiedUser = optionalUserAuth?.ok ? optionalUserAuth.user : null;

    // Check active Stripe Pro/Elite subscription if subscriber email supplied (or verified user email) and Stripe configured
    let hasActivePro = false;
    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
    const proCheckEmail = parsed.data.proSubscriberEmail || verifiedUser?.email || '';
    if (!adminSession.isAdmin && secretKey && proCheckEmail) {
      try {
        const stripe = createStripeClient(secretKey);
        const ent = await checkActiveProSubscriptionForEmail(stripe, proCheckEmail);
        hasActivePro = ent.hasActivePro;
      } catch {
        hasActivePro = false;
      }
    }

    const registeredEmail =
      parsed.data.registeredEmail?.trim().toLowerCase() ||
      verifiedUser?.email?.trim().toLowerCase() ||
      null;
    const serverAnonUsed = Math.max(
      await persistentQuotaStore.getIpAnonymousCount(ipHash),
      parsed.data.clientAnonymousUsed
    );
    const serverEmailEntry = registeredEmail
      ? await persistentQuotaStore.getEmailQuota(registeredEmail)
      : null;
    const emailAccountGradesUsed = registeredEmail
      ? Math.max(
          serverEmailEntry?.gradesUsed ?? 0,
          parsed.data.clientEmailUsed,
          Math.min(ANONYMOUS_FREE_GRADE_LIMIT, serverAnonUsed)
        )
      : 0;

    let gateDecision = evaluateCleanbiGate({
      isAdmin: adminSession.isAdmin,
      hasProSubscription: hasActivePro,
      anonymousGradesUsed: serverAnonUsed,
      registeredEmail,
      emailAccountGradesUsed,
    });

    let creditDeducted = false;
    let creditsRemaining: number | null = verifiedUser
      ? await cleanbiCreditStore.getBalance(verifiedUser.uid, verifiedUser.idToken)
      : null;

    // Check persistent 14-day Firestore CLEANBI™ cache BEFORE deducting credits or calling Google Maps ($0 on cache hits)
    const cachedLookup = await costGuard.addressCache.get(parsed.data.address);
    let mapsDailyCap: { allowed: boolean; retryAfterSec: number; dailyLimit: number } | null = null;
    if (!cachedLookup && !adminSession.isAdmin) {
      mapsDailyCap = await costGuard.consumeDailyMapsLookup();
      if (!mapsDailyCap.allowed) {
        res.setHeader('Retry-After', String(mapsDailyCap.retryAfterSec));
        res.status(429).json({
          ok: false,
          capReached: 'maps_daily_cap',
          error: `Daily live Google Maps lookup budget cap (${mapsDailyCap.dailyLimit}/day) reached to protect operating costs. Cached addresses remain available and live lookups reset at midnight UTC.`,
        });
        return;
      }
    }

    // If free grades are exhausted (or user explicitly wants full competitor breakdown with credit balance),
    // atomically deduct 1 server-side credit for authenticated credit-pack holders.
    if (!gateDecision.allowed && !adminSession.isAdmin && !hasActivePro && verifiedUser) {
      const consumeResult = await consumeOneCreditAtomically(cleanbiCreditStore, {
        uid: verifiedUser.uid,
        address: parsed.data.address,
        authToken: verifiedUser.idToken,
      });
      creditsRemaining = consumeResult.remainingCredits;
      if (consumeResult.ok) {
        creditDeducted = true;
        gateDecision = {
          ...gateDecision,
          allowed: true,
          fullBreakdownUnlocked: true,
          showEmailCaptureModal: false,
          showHardPaywallModal: false,
          statusBanner: `CLEANBI™ Credit Pack Applied — 1 credit used (${consumeResult.remainingCredits} remaining)`,
        };
      } else {
        res.json({
          gated: true,
          reason: 'insufficient_credits',
          creditsRemaining: 0,
          gateDecision,
          quota: {
            anonymousGradesUsed: serverAnonUsed,
            registeredEmail,
            emailAccountGradesUsed,
          },
        });
        return;
      }
    }

    if (!gateDecision.allowed) {
      res.json({
        gated: true,
        reason: gateDecision.showEmailCaptureModal ? 'email_required' : 'insufficient_credits',
        creditsRemaining: creditsRemaining ?? 0,
        gateDecision,
        quota: {
          anonymousGradesUsed: serverAnonUsed,
          registeredEmail,
          emailAccountGradesUsed,
        },
      });
      return;
    }

    // Consume free quota before returning result (skipped for Admin / Pro / Credit Pack redemption)
    let nextAnonUsed = serverAnonUsed;
    let nextEmailUsed = emailAccountGradesUsed;
    if (!adminSession.isAdmin && !hasActivePro && !creditDeducted) {
      if (!registeredEmail) {
        nextAnonUsed = await persistentQuotaStore.incrementIpAnonymousCount(ipHash, serverAnonUsed);
      } else {
        nextAnonUsed = Math.max(ANONYMOUS_FREE_GRADE_LIMIT, serverAnonUsed);
        await persistentQuotaStore.incrementIpAnonymousCount(ipHash, nextAnonUsed - 1);
        nextEmailUsed = Math.min(TOTAL_FREE_GRADE_LIMIT, Math.max(emailAccountGradesUsed, serverAnonUsed) + 1);
        const existingAddresses = serverEmailEntry?.addresses ?? [];
        await persistentQuotaStore.upsertEmailQuota(registeredEmail, {
          gradesUsed: nextEmailUsed,
          addresses: [...existingAddresses, parsed.data.address].slice(-10),
          unlockedAt: serverEmailEntry?.unlockedAt ?? Date.now(),
        });
      }
    }

    let result;
    let cacheHit = false;
    let cachedAtIso: string | undefined;
    if (cachedLookup) {
      cacheHit = true;
      cachedAtIso = new Date(cachedLookup.cachedAtMs).toISOString();
      costGuard.recordCleanbiCacheHit();
      result = cachedLookup.payload;
    } else {
      if (adminSession.isAdmin) {
        void costGuard.consumeDailyMapsLookup().catch(() => undefined);
      }
      result = await runLiveCleanbiLookup(parsed.data.address, {
        apiKeys: resolveMapsApiKeyCandidates(),
        censusApiKey: process.env.CENSUS_API_KEY?.trim(),
      });
      if (result.enrichmentMode === 'live_google_maps') {
        void costGuard.addressCache.set(parsed.data.address, result).catch(() => undefined);
      }
    }

    // Unlock full 1/3/5-mile breakdown for Admin, Pro/Broker, or Credit Pack redemptions
    const payload = gateDecision.fullBreakdownUnlocked
      ? result
      : {
          ...result,
          radiusCounts: null,
          competitors: [],
        };

    const resolvedAddress =
      (result as { formattedAddress?: string }).formattedAddress || parsed.data.address;
    const resolvedGrade = String((result as { grade?: string }).grade || '');
    const resolvedScore = Number((result as { score?: number }).score ?? 0);
    const actorLabel =
      registeredEmail ||
      (adminSession.isAdmin ? adminSession.email || 'admin' : 'Anonymous Visitor');
    const tierNote = adminSession.isAdmin
      ? 'Broker Admin'
      : hasActivePro
        ? 'Pro Subscriber'
        : creditDeducted
          ? `Credit Pack (${creditsRemaining ?? 0} left)`
          : registeredEmail
            ? `Email-Unlocked Free (${nextEmailUsed}/${TOTAL_FREE_GRADE_LIMIT})`
            : `Anonymous Free (${nextAnonUsed}/${ANONYMOUS_FREE_GRADE_LIMIT})`;

    void emitPlatformActivityAlert({
      eventType: 'cleanbi_scan',
      title: `CLEANBI™ Analysis — ${resolvedGrade || 'Graded'} (${Math.round(resolvedScore)}/100)`,
      summary: `${actorLabel} ran a CLEANBI™ location analysis on ${resolvedAddress}.`,
      actorEmail: registeredEmail || adminSession.email || '',
      address: resolvedAddress,
      cleanbiGrade: resolvedGrade,
      cleanbiScore: resolvedScore,
      metadataRows: [{ label: 'Access Tier', value: tierNote }],
      dedupKey: `scan:${ipHash}:${resolvedAddress.trim().toLowerCase()}`,
      appBaseUrl: resolveAppBaseUrl(req),
    }).catch(() => undefined);

    res.json({
      ...payload,
      cacheHit,
      ...(cachedAtIso ? { cachedAtIso } : {}),
      gated: false,
      creditDeducted,
      creditsRemaining,
      gateDecision,
      quota: {
        anonymousGradesUsed: nextAnonUsed,
        registeredEmail,
        emailAccountGradesUsed: nextEmailUsed,
      },
    });
  });

  // Production Stripe Checkout with server-only price resolution & duplicate-subscription guard
  app.post('/api/stripe/checkout', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!(await checkRateLimit(clientIp, 25, 'stripe_checkout'))) {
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
      const appBaseUrl = resolveAppBaseUrl(req);
      const outcome = await createProtectedCheckoutOrPortal(stripe, {
        tierId: parsed.data.tierId,
        buyerEmail: parsed.data.buyerEmail,
        buyerName: parsed.data.buyerName,
        address: parsed.data.address,
        existingStripeCustomerId: parsed.data.stripeCustomerId,
        clientRequestId: parsed.data.clientRequestId,
        returnToTemplates: parsed.data.returnContext === 'templates',
        appBaseUrl,
      });

      if (outcome.action === 'checkout') {
        const tierMeta = PRICING_TIERS[parsed.data.tierId as PricingTierId];
        void trackCheckoutStarted({
          stripeSessionId: outcome.sessionId,
          customerEmail: parsed.data.buyerEmail,
          customerName: parsed.data.buyerName,
          productType: parsed.data.tierId.startsWith('template_')
            ? 'template'
            : 'pricing_tier',
          itemId: parsed.data.tierId,
          itemName: tierMeta?.name || parsed.data.tierId,
          amountCents: outcome.unitAmountCents,
          address: parsed.data.address,
          checkoutUrl: outcome.url,
          appBaseUrl,
        }).catch(() => undefined);
      }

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

  // Verify active Pro ($149/mo) or Broker / Elite ($399/mo) Stripe subscription by email
  app.post('/api/stripe/check-entitlement', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!(await checkRateLimit(clientIp, 30, 'stripe_entitlement'))) {
      res.status(429).json({
        ok: false,
        hasActivePro: false,
        tierId: null,
        status: null,
        error: 'Too many verification attempts. Please wait a few minutes.',
      });
      return;
    }

    const parsed = entitlementCheckSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        hasActivePro: false,
        tierId: null,
        status: null,
        error: 'Enter the email address associated with your Pro or Broker / Elite subscription.',
      });
      return;
    }

    // Admin free bypass check on entitlement lookup (verified Bearer or known admin email when authenticated)
    const adminSession = await resolveOptionalVerifiedAdmin(req);
    if (adminSession.isAdmin && isAdminUser(parsed.data.email)) {
      res.json({
        ok: true,
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
        hasActivePro: true,
        hasServiceGuyPro: true,
        tierId: 'broker_elite',
        serviceGuyTierId: null,
        status: 'active',
        adminBypass: true,
      });
      return;
    }

    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secretKey) {
      const localWebhookState = serverEntitlementStore.getByEmail(parsed.data.email);
      res.json({
        ok: true,
        stripeConfigured: false,
        hasActivePro: localWebhookState?.hasActivePro ?? false,
        hasServiceGuyPro: localWebhookState?.hasServiceGuyPro ?? false,
        tierId: localWebhookState?.tierId ?? null,
        serviceGuyTierId: localWebhookState?.serviceGuyTierId ?? null,
        status: localWebhookState?.status ?? null,
        billingState: localWebhookState?.billingState ?? 'none',
        cancelAtPeriodEnd: localWebhookState?.cancelAtPeriodEnd ?? false,
        currentPeriodEndIso: localWebhookState?.currentPeriodEndIso ?? null,
        dealPasses: localWebhookState?.dealPasses ?? [],
        refunded: Boolean(localWebhookState?.lastRefundedAtIso),
        lastRefundedAtIso: localWebhookState?.lastRefundedAtIso ?? null,
        message:
          'Stripe subscription verification requires STRIPE_SECRET_KEY on the server. Authorized brokers can sign in with Google for immediate access.',
      });
      return;
    }

    try {
      const stripe = createStripeClient(secretKey);
      const result = await checkActiveProSubscriptionForEmail(
        stripe,
        parsed.data.email,
        serverEntitlementStore
      );
      res.json({
        ok: true,
        stripeConfigured: true,
        hasActivePro: result.hasActivePro,
        hasServiceGuyPro: result.hasServiceGuyPro,
        tierId: result.tierId,
        serviceGuyTierId: result.serviceGuyTierId,
        status: result.status,
        billingState: result.billingState,
        cancelAtPeriodEnd: result.cancelAtPeriodEnd,
        currentPeriodEndIso: result.currentPeriodEndIso,
        dealPasses: result.dealPasses,
        refunded: result.refunded,
        lastRefundedAtIso: result.lastRefundedAtIso,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to verify Stripe subscription status.';
      console.error('[Stripe Entitlement Check FAIL]', message);
      res.status(502).json({
        ok: false,
        hasActivePro: false,
        hasServiceGuyPro: false,
        tierId: null,
        serviceGuyTierId: null,
        status: null,
        billingState: 'none',
        dealPasses: [],
        error: message,
      });
    }
  });

  // Server-side verification of a completed Stripe Checkout Session ID (prevents client URL spoofing)
  app.get('/api/stripe/verify-session', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!(await checkRateLimit(clientIp, 40, 'stripe_verify_session'))) {
      res.status(429).json({
        ok: false,
        verified: false,
        error: 'Too many verification requests. Please wait a moment.',
      });
      return;
    }

    const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';
    if (!/^cs_(test_|live_)?[a-zA-Z0-9_]{8,120}$/.test(sessionId)) {
      res.status(400).json({
        ok: false,
        verified: false,
        error: 'A valid Stripe Checkout session_id is required.',
      });
      return;
    }

    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secretKey) {
      res.status(503).json({
        ok: false,
        verified: false,
        stripeConfigured: false,
        error: 'Stripe verification is not configured on this server.',
      });
      return;
    }

    try {
      const stripe = createStripeClient(secretKey);
      const result = await verifyStripeCheckoutSession(stripe, sessionId, serverEntitlementStore);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        ...result,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to verify Stripe checkout session.';
      console.error('[Stripe Verify Session FAIL]', message);
      res.status(502).json({
        ok: false,
        verified: false,
        error: message,
      });
    }
  });

  // Stripe Billing Portal session (authenticated users get direct portal link; unauthenticated email requests receive a secure emailed link)
  app.post('/api/billing/portal', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!(await checkRateLimit(clientIp, 20, 'billing_portal'))) {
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
          'STRIPE_SECRET_KEY is not configured on the server. Contact nick@washbizhub.com for immediate billing support.',
      });
      return;
    }

    try {
      const stripe = createStripeClient(secretKey);
      const appBaseUrl = resolveAppBaseUrl(req);
      const returnUrl = `${appBaseUrl}/refund-policy#manage-billing`;

      // Check if caller carries a verified user or admin Bearer token
      const hasAuthHeader = Boolean(req.headers.authorization?.trim());
      if (hasAuthHeader) {
        const verifiedUser = await verifyUserBearerToken(req);
        if (!verifiedUser.ok) {
          res.status(verifiedUser.status).json({ ok: false, error: verifiedUser.error });
          return;
        }
        const adminCheck = await resolveOptionalVerifiedAdmin(req);
        const authedEmail = (verifiedUser.user.email || '').trim().toLowerCase();
        const requestedEmail = (parsed.data.email || authedEmail).trim().toLowerCase();
        if (
          !adminCheck.isAdmin &&
          requestedEmail &&
          authedEmail &&
          requestedEmail !== authedEmail
        ) {
          res.status(403).json({
            ok: false,
            error: 'Sign in with the billing email address to open this Stripe Billing Portal directly.',
          });
          return;
        }
        const result = await createCustomerBillingPortal(stripe, {
          email: requestedEmail || authedEmail,
          stripeCustomerId: adminCheck.isAdmin ? parsed.data.stripeCustomerId : undefined,
          returnUrl,
        });
        if (!result.ok) {
          res.status(result.status).json({ ok: false, error: result.error });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          deliveryMethod: 'direct',
          url: result.url,
          customerId: result.customerId,
        });
        return;
      }

      // Unauthenticated request: NEVER return a live Stripe Billing Portal URL in HTTP JSON.
      // Email the verified portal link via Resend and return a generic non-enumerating confirmation.
      const requestedEmail = (parsed.data.email || '').trim().toLowerCase();
      if (!requestedEmail) {
        res.status(400).json({
          ok: false,
          error: 'Enter the email address used at checkout.',
        });
        return;
      }

      const portalResult = await createCustomerBillingPortal(stripe, {
        email: requestedEmail,
        returnUrl,
      });

      if (portalResult.ok) {
        const subject = 'Your Secure WashBizHub Stripe Billing Portal Link';
        const html = `<p>Use the secure link below to manage your WashBizHub subscription, update your card, download invoices, or cancel anytime:</p><p><a href="${portalResult.url}" style="display:inline-block;padding:10px 18px;background:#0A1628;color:#C8A661;font-weight:700;text-decoration:none;border-radius:6px;">Open Stripe Billing Portal</a></p><p style="font-size:12px;color:#64748b;">If you did not request this link, you can safely ignore this email. Need help? Reply to nick@washbizhub.com.</p>`;
        const text = `Manage your WashBizHub subscription in the Stripe Billing Portal:\n${portalResult.url}\n\nIf you did not request this link, you can safely ignore this email.`;
        await dispatchViaResend({
          templateKey: 'purchase_receipt',
          to: requestedEmail,
          subject,
          html,
          text,
          replyTo: 'nick@washbizhub.com',
          metadataSummary: `Self-serve Stripe Billing Portal link dispatched to ${requestedEmail}`,
        }).catch(() => undefined);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        deliveryMethod: 'email',
        message:
          'If an active WashBizHub billing profile matches that email address, we have sent a secure Stripe Billing Portal link to your inbox. Check your email (or sign in above for instant access).',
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
          googleMapsApiKey: resolveMapsApiKeyCandidates()[0],
          googleMapsApiKeys: resolveMapsApiKeyCandidates(),
          streetViewStaticApiKey: process.env.STREET_VIEW_STATIC_API_KEY?.trim(),
          mapsStaticApiKey: process.env.MAPS_STATIC_API_KEY?.trim(),
          aerialViewApiKey: process.env.AERIAL_VIEW_API_KEY?.trim(),
          solarApiKey: process.env.SOLAR_API_KEY?.trim(),
          censusApiKey: process.env.CENSUS_API_KEY?.trim(),
          hudApiKey: process.env.HUD_API_KEY?.trim(),
          walkScoreApiKey: process.env.WALK_SCORE_API_KEY?.trim(),
          utilityRateApiKey: (process.env.UTILITY_RATE_API_KEY || process.env.NREL_API_KEY || '').trim(),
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
      const raw =
        err instanceof Error ? err.message : 'Gemini Deal Strategist request failed.';
      if (/\b402\b|RESOURCE_EXHAUSTED|\b429\b|quota|prepayment credits/i.test(raw)) {
        const friendly =
          'Gemini prepayment credits or quota are depleted on the attached API key. Add credits at ai.studio/projects or select an active billing-enabled key in Settings > Secrets.';
        console.warn('[Broker Dossier Strategist Quota/Billing]', friendly);
        res.status(429).json({ error: friendly, billingDepleted: true });
        return;
      }
      console.error('[Broker Dossier Strategist FAIL]', raw);
      res.status(502).json({ error: raw });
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
            'Buyer/seller lead alerts (+CC), 4-step CLEANBI drip, and Stripe receipts/dunning.',
        },
        {
          key: 'CRON_SECRET',
          label: 'Drip Queue Cron Secret (POST /api/emails/process-drip)',
          configured: Boolean(process.env.CRON_SECRET?.trim()),
          scope: 'Server',
          group: 'core',
          purpose:
            'Constant-time secret header authorizing automated Day 2 / Day 4 / Day 7 drip runs.',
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
          key: 'STRIPE_WEBHOOK_SECRET_TEST',
          label: 'Stripe Test-Mode Webhook Signing',
          configured: Boolean(process.env.STRIPE_WEBHOOK_SECRET_TEST?.trim()),
          scope: 'Server',
          group: 'core',
          purpose:
            'Signature verification for Stripe test-mode deliveries on /api/stripe/webhook (livemode=false events only); live deliveries always use STRIPE_WEBHOOK_SECRET.',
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
        {
          key: 'GRAND_STAGE_EXITS_CRM_WEBHOOK_URL',
          label: 'Grand Stage Exits CRM Webhook Forwarder',
          configured: isGrandStageCrmWebhookConfigured(),
          scope: 'Server',
          group: 'core',
          optional: true,
          purpose:
            'Optional HTTPS webhook pushing buyer-match, seller valuation, and Broker/Elite inquiries to Grand Stage Exits CRM (falls back to Firestore + admin email when unset).',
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

  // Admin-only: Read live Stripe Credit Pack catalog, webhook readiness & event checklist (never returns secret keys)
  app.get('/api/broker/stripe/status', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const secretKey = process.env.STRIPE_SECRET_KEY?.trim() || '';
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || '';
    const appBaseUrl = resolveAppBaseUrl(req);
    const snapshot = getCachedCreditPackCatalogSnapshot({
      secretKey,
      env: process.env,
    });

    res.json({
      ok: true,
      stripeConfigured: Boolean(secretKey),
      webhookSecretConfigured: Boolean(webhookSecret),
      webhookTestSecretConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET_TEST?.trim()),
      mode: snapshot.mode,
      webhookEndpointUrl: `${appBaseUrl}/api/stripe/webhook`,
      canonicalWebhookEndpointUrl: 'https://washbizhub.com/api/stripe/webhook',
      recommendedWebhookEvents: [...RECOMMENDED_STRIPE_WEBHOOK_EVENTS],
      syncedAt: snapshot.syncedAt,
      lastError: snapshot.lastError,
      packs: Object.values(snapshot.entries),
    });
  });

  // Admin-only: Idempotently create/sync persistent CLEANBI™ Credit Pack Products & Prices inside Stripe
  app.post('/api/broker/stripe/sync-products', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const secretKey = process.env.STRIPE_SECRET_KEY?.trim() || '';
    if (!secretKey) {
      res.status(503).json({
        ok: false,
        stripeConfigured: false,
        error:
          'Add STRIPE_SECRET_KEY in AI Studio Settings → Secrets (or server environment) before syncing Credit Pack products to Stripe.',
      });
      return;
    }

    try {
      const stripe = createStripeClient(secretKey);
      const snapshot = await ensureStripeCreditPackCatalog(stripe, {
        secretKey,
        env: process.env,
        forceRefresh: true,
      });

      const appBaseUrl = resolveAppBaseUrl(req);
      res.json({
        ok: true,
        stripeConfigured: true,
        webhookSecretConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
        webhookTestSecretConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET_TEST?.trim()),
        mode: snapshot.mode,
        webhookEndpointUrl: `${appBaseUrl}/api/stripe/webhook`,
        canonicalWebhookEndpointUrl: 'https://washbizhub.com/api/stripe/webhook',
        recommendedWebhookEvents: [...RECOMMENDED_STRIPE_WEBHOOK_EVENTS],
        syncedAt: snapshot.syncedAt,
        lastError: snapshot.lastError,
        packs: Object.values(snapshot.entries),
        envSnippet: {
          STRIPE_PRICE_PACK_5: snapshot.entries.pack_5.priceId,
          STRIPE_PRICE_PACK_15: snapshot.entries.pack_15.priceId,
        },
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to sync Credit Pack products to Stripe.';
      console.error('[POST /api/broker/stripe/sync-products FAIL]', message);
      res.status(502).json({ ok: false, error: message });
    }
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

  // Authenticated operator endpoint: Send revenue threshold (>10% shortfall) alert via Email and/or Slack/HTTPS webhook
  app.post('/api/alerts/revenue-threshold', async (req, res) => {
    const authResult = await verifyUserBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const clientIp = getClientIpHash(req);
    if (!(await checkRateLimit(clientIp, 10, 'revenue_threshold_alert'))) {
      res.status(429).json({
        error: 'Too many revenue alert dispatches. Please wait a minute before sending another.',
      });
      return;
    }

    const parsed = revenueThresholdAlertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid revenue threshold alert payload.',
      });
      return;
    }

    const data = parsed.data;
    const wantsEmail = data.channel === 'email' || data.channel === 'both';
    const wantsSlack = data.channel === 'slack' || data.channel === 'both';
    const webhookUrl = (data.webhookUrl || '').trim();

    if (wantsSlack && !webhookUrl) {
      res.status(400).json({
        error: 'Enter a valid HTTPS Slack or custom webhook URL to send webhook alerts.',
      });
      return;
    }

    const fmtUsd = (val: number) => `$${Math.round(val).toLocaleString('en-US')}`;
    const severityTitle =
      data.severity === 'critical' ? 'Critical Revenue Shortfall Alert' : 'Revenue Threshold Watch';

    let emailStatus: 'sent' | 'failed' | 'queued' | 'skipped' = 'skipped';
    let emailError = '';
    let deliveredToEmail: string | null = null;

    if (wantsEmail) {
      // Prevent open-relay abuse: standard operators deliver to their verified account email;
      // verified admins may optionally target a custom recipient email.
      const adminCheck = await resolveOptionalVerifiedAdmin(req);
      const requestedEmail = (data.recipientEmail || '').trim().toLowerCase();
      const accountEmail = authResult.user.email.trim().toLowerCase();
      const targetEmail =
        adminCheck.isAdmin && requestedEmail ? requestedEmail : accountEmail;

      const safeRange = escapeHtmlAttr(data.rangeLabel);
      const safeWorstMonth = escapeHtmlAttr(data.worstMonthLabel);
      const safeSeverity = escapeHtmlAttr(severityTitle);
      const safeDashboardUrl = escapeHtmlAttr(`${resolveAppBaseUrl(req)}/dashboard`);

      const subject = `[WashBizHub] ${severityTitle}: ${data.worstMonthLabel} fell ${data.worstMonthShortfallPercent.toFixed(1)}% below target`;
      const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #0A1628;">
          <div style="background: #0A1628; color: #ffffff; padding: 20px 24px; border-bottom: 3px solid #C8A661;">
            <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #C8A661; font-weight: 700;">WashBizHub Portfolio Monitor</div>
            <h1 style="margin: 6px 0 0; font-size: 18px; font-weight: 800;">${safeSeverity}</h1>
          </div>
          <div style="padding: 24px; border: 1px solid #E2E8F0; border-top: none; background: #ffffff;">
            <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5; color: #334155;">
              Actual monthly gross revenue dropped more than <strong>10%</strong> below your operator target in
              <strong>${data.breachedMonthCount} of ${data.totalMonthCount} months</strong> (${safeRange}) across
              <strong>${data.storeCount} store${data.storeCount === 1 ? '' : 's'}</strong>.
            </p>
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px;">
              <tr>
                <td style="padding: 8px 10px; border: 1px solid #E2E8F0; background: #F8FAFC; font-weight: 600;">Monthly Target</td>
                <td style="padding: 8px 10px; border: 1px solid #E2E8F0; font-family: monospace; font-weight: 700;">${fmtUsd(data.targetMonthlyRevenueUsd)}/mo</td>
              </tr>
              <tr>
                <td style="padding: 8px 10px; border: 1px solid #E2E8F0; background: #F8FAFC; font-weight: 600;">-10% Alert Floor</td>
                <td style="padding: 8px 10px; border: 1px solid #E2E8F0; font-family: monospace; font-weight: 700;">${fmtUsd(data.thresholdFloorUsd)}/mo</td>
              </tr>
              <tr>
                <td style="padding: 8px 10px; border: 1px solid #E2E8F0; background: #F8FAFC; font-weight: 600;">Deepest Gap (${safeWorstMonth})</td>
                <td style="padding: 8px 10px; border: 1px solid #E2E8F0; font-family: monospace; font-weight: 700; color: #B91C1C;">${fmtUsd(data.worstMonthActualUsd)} (-${data.worstMonthShortfallPercent.toFixed(1)}%, -${fmtUsd(data.worstMonthShortfallDollars)})</td>
              </tr>
            </table>
            <a href="${safeDashboardUrl}" style="display: inline-block; background: #0A1628; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 18px; border-radius: 6px;">Review Portfolio Analytics</a>
          </div>
        </div>
      `;
      const text = `${severityTitle}\n${data.breachedMonthCount} of ${data.totalMonthCount} months (${data.rangeLabel}) dropped >10% below your ${fmtUsd(data.targetMonthlyRevenueUsd)}/mo target across ${data.storeCount} store(s).\nDeepest gap: ${data.worstMonthLabel} at ${fmtUsd(data.worstMonthActualUsd)} (-${data.worstMonthShortfallPercent.toFixed(1)}%, -${fmtUsd(data.worstMonthShortfallDollars)}).`;

      const emailLog = await dispatchViaResend({
        templateKey: 'revenue_threshold_alert',
        to: targetEmail,
        subject,
        html,
        text,
        metadataSummary: `Revenue threshold alert (${data.severity}) | ${data.worstMonthLabel} -${data.worstMonthShortfallPercent.toFixed(1)}%`,
      });
      emailStatus = emailLog.status;
      deliveredToEmail = targetEmail;
      if (emailLog.status === 'failed') {
        emailError = emailLog.errorMessage || 'Email delivery failed.';
      }
    }

    let webhookStatus: 'sent' | 'failed' | 'skipped' = 'skipped';
    let webhookError = '';
    if (wantsSlack) {
      const hookResult = await dispatchCustomWebhook({
        url: webhookUrl,
        eventType: 'revenue_threshold_alert',
        payload: {
          triggeredBy: authResult.user.email,
          severity: data.severity,
          rangeLabel: data.rangeLabel,
          storeCount: data.storeCount,
          targetMonthlyRevenueUsd: data.targetMonthlyRevenueUsd,
          thresholdFloorUsd: data.thresholdFloorUsd,
          breachedMonthCount: data.breachedMonthCount,
          totalMonthCount: data.totalMonthCount,
          worstMonthLabel: data.worstMonthLabel,
          worstMonthActualUsd: data.worstMonthActualUsd,
          worstMonthShortfallPercent: data.worstMonthShortfallPercent,
          worstMonthShortfallDollars: data.worstMonthShortfallDollars,
          alertSignature: data.alertSignature,
        },
      });
      webhookStatus = hookResult.status;
      if (hookResult.status === 'failed') {
        webhookError = hookResult.errorMessage || 'Webhook delivery failed.';
      }
    }

    const emailOk = !wantsEmail || emailStatus === 'sent' || emailStatus === 'queued';
    const webhookOk = !wantsSlack || webhookStatus === 'sent';
    if (!emailOk && !webhookOk) {
      res.status(400).json({
        ok: false,
        emailStatus,
        webhookStatus,
        error: webhookError || emailError || 'Could not deliver revenue threshold alert.',
      });
      return;
    }

    res.json({
      ok: true,
      emailStatus,
      deliveredToEmail,
      webhookStatus,
      warnings: [emailError, webhookError].filter(Boolean),
    });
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
    const adminRecipients = getAdminAlertRecipients();
    const alertRecipient = routing.alertEmail || adminRecipients.to || ALERT_RECIPIENT;
    const alertCc = adminRecipients.cc.filter(
      (addr) => addr.toLowerCase() !== alertRecipient.toLowerCase()
    );

    if (leadType === 'buyer') {
      const parsed = buyerAlertSchema.safeParse(req.body?.payload);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid buyer payload for email retry.' });
        return;
      }
      const lead = parsed.data;
      const timelineDisplay = TIMELINE_LABELS[lead.timeline] || lead.timeline;
      const interestsDisplay = lead.serviceInterests.map((i) => INTEREST_LABELS[i] || i);
      const rendered = renderBuyerIntakeAdminAlert(
        {
          buyerId: lead.buyerId,
          name: lead.name,
          email: lead.email || 'no-email@washbizhub.com',
          phone: lead.phone,
          targetLocation: lead.targetLocation || lead.targetStates.join(', '),
          targetStates: lead.targetStates,
          budgetLabel:
            lead.budgetLabel ||
            `$${Math.round(lead.minBudget / 1000)}k–$${Math.round(lead.maxBudget / 1000)}k`,
          liquidCashLabel:
            lead.liquidCashLabel || `$${Math.round(lead.liquidCapital).toLocaleString()}`,
          timeline: timelineDisplay,
          hotBuyer: lead.hotBuyer,
          serviceInterests: interestsDisplay,
          notes: lead.notes,
        },
        appBaseUrl
      );
      const adminLog = await dispatchViaResend({
        templateKey: 'buyer_intake_admin_alert',
        to: alertRecipient,
        cc: alertCc,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        replyTo: lead.email && lead.email.includes('@') ? lead.email : undefined,
        metadataSummary: `Retry Buyer ${lead.name} | ID ${lead.buyerId}`,
      });
      const ok = adminLog.status === 'sent';
      res.status(ok ? 200 : adminLog.httpStatus || 502).json({
        dispatched: ok,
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
      const rendered = renderSellerIntakeAdminAlert(
        {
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
        },
        appBaseUrl
      );
      const adminLog = await dispatchViaResend({
        templateKey: 'seller_intake_admin_alert',
        to: alertRecipient,
        cc: alertCc,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        replyTo: lead.sellerEmail,
        metadataSummary: `Retry Seller ${lead.city}, ${lead.state} | ID ${lead.dealId}`,
      });
      const ok = adminLog.status === 'sent';
      res.status(ok ? 200 : adminLog.httpStatus || 502).json({
        dispatched: ok,
        adminLog,
        errorMessage: adminLog.errorMessage || '',
      });
      return;
    }

    res.status(400).json({ error: 'Specify leadType as "buyer" or "seller".' });
  });

  // Free Grade 4-Email Follow-Up Drip (Step 1 immediate + Day 2, Day 4, Day 7 queued in drip_sequences)
  app.post('/api/email/free-grade-drip', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!(await checkRateLimit(clientIp, 20, 'free_grade_drip'))) {
      res.status(429).json({ error: 'Too many requests. Please wait a few minutes.' });
      return;
    }

    const parsed = freeGradeDripSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address and property address.' });
      return;
    }

    const data = parsed.data;
    const normalizedEmail = data.email.trim().toLowerCase();
    const appBaseUrl = resolveAppBaseUrl(req);
    const draftSeq = createInitialDripRecord({
      recipientEmail: normalizedEmail,
      address: data.address,
      grade: data.grade,
      score: data.score,
      renterDensityPercent: data.renterDensityPercent,
      competitorsWithin1_5Miles: data.competitorsWithin1_5Miles,
      step1Sent: false,
    });
    const unsubscribeUrl = buildUnsubscribeUrl(appBaseUrl, normalizedEmail, draftSeq.id);

    const day0Rendered = renderFreeGradeDay0Email({
      address: data.address,
      grade: data.grade,
      score: data.score,
      renterDensityPercent: data.renterDensityPercent,
      competitorsWithin1_5Miles: data.competitorsWithin1_5Miles,
      appBaseUrl,
      unsubscribeUrl,
    });

    const day0Log = await dispatchViaResend({
      templateKey: 'free_grade_day0',
      to: normalizedEmail,
      subject: day0Rendered.subject,
      html: day0Rendered.html,
      text: day0Rendered.text,
      replyTo: 'nick@washbizhub.com',
      unsubscribeUrl,
      metadataSummary: `Free Grade Drip #1 (Day 0) | ${data.grade} (${data.score}/100) | ${data.address.slice(0, 120)}`,
    });

    const enrolledSeq = upsertServerDripSequence({
      ...draftSeq,
      step: 1,
      lastSentStep: day0Log.status === 'sent' ? 1 : 0,
    });
    void createDripSequenceInFirestore(enrolledSeq, day0Log);

    const day2Rendered = renderFreeGradeDay2Email({
      address: data.address,
      grade: data.grade,
      appBaseUrl,
      unsubscribeUrl,
    });
    const day4Rendered = renderFreeGradeDay4Email({
      address: data.address,
      grade: data.grade,
      appBaseUrl,
      unsubscribeUrl,
    });
    const day7Rendered = renderFreeGradeDay7Email({
      address: data.address,
      appBaseUrl,
      unsubscribeUrl,
    });

    const nowIso = new Date().toISOString();
    const queuedLogs: EmailDispatchRecord[] = [
      {
        id: `eml-q2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        templateKey: 'free_grade_day2',
        to: normalizedEmail,
        subject: day2Rendered.subject,
        status: 'queued',
        provider: 'resend',
        providerMessageId: '',
        errorMessage: '',
        metadataSummary: `Scheduled Day +2 SBA 3-numbers guide | ${data.address.slice(0, 100)}`,
        createdAtIso: nowIso,
      },
      {
        id: `eml-q4-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        templateKey: 'free_grade_day4',
        to: normalizedEmail,
        subject: day4Rendered.subject,
        status: 'queued',
        provider: 'resend',
        providerMessageId: '',
        errorMessage: '',
        metadataSummary: `Scheduled Day +4 inflated P&L guide | ${data.address.slice(0, 100)}`,
        createdAtIso: nowIso,
      },
      {
        id: `eml-q7-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        templateKey: 'free_grade_day7',
        to: normalizedEmail,
        subject: day7Rendered.subject,
        status: 'queued',
        provider: 'resend',
        providerMessageId: '',
        errorMessage: '',
        metadataSummary: `Scheduled Day +7 Buy/Sell & Pro invite | ${data.address.slice(0, 100)}`,
        createdAtIso: nowIso,
      },
    ];

    const sentOk = day0Log.status === 'sent';
    res.status(sentOk ? 200 : day0Log.httpStatus || 502).json({
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      day0Log,
      queuedLogs,
      dripSequence: enrolledSeq,
      error: sentOk ? undefined : day0Log.errorMessage,
    });
  });

  // Secure, Idempotent 4-Email CLEANBI™ Drip Queue Processor (CRON_SECRET OR Admin Bearer Token)
  app.post('/api/emails/process-drip', async (req, res) => {
    const cronAuthorized = verifyCronSecretHeader({
      cronSecretHeader: req.headers['x-cron-secret'],
      authorizationHeader: req.headers.authorization,
    });

    let adminIdToken: string | undefined;
    let triggeredBy = 'cron';
    if (!cronAuthorized) {
      const adminAuth = await verifyAdminBearerToken(req);
      if (!adminAuth.ok) {
        res.status(401).json({
          ok: false,
          error:
            'Unauthorized. Provide a valid x-cron-secret header (matching CRON_SECRET) or an authorized WashBizHub Admin Bearer token.',
        });
        return;
      }
      adminIdToken = adminAuth.idToken;
      triggeredBy = adminAuth.email;
    }

    const parsedBody = processDripRequestSchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      res.status(400).json({ ok: false, error: 'Invalid drip processor options.' });
      return;
    }

    const appBaseUrl = resolveAppBaseUrl(req);
    const nowMs = parsedBody.data.nowIso ? Date.parse(parsedBody.data.nowIso) : Date.now();

    // Merge server runtime records with Firestore drip_sequences & unsubscribes when Admin token is present
    const mergedMap = new Map<string, DripSequenceRecord>();
    for (const seq of listServerDripSequences()) {
      mergedMap.set(seq.id, seq);
    }

    const combinedUnsub = new Set<string>(getUnsubscribedEmailSet());
    if (adminIdToken) {
      const [firestoreSeqs, firestoreUnsubs] = await Promise.all([
        listDripSequencesFromFirestore(adminIdToken),
        listUnsubscribedEmailsFromFirestore(adminIdToken),
      ]);
      for (const email of firestoreUnsubs) {
        combinedUnsub.add(email);
        markEmailUnsubscribedInMemory(email);
      }
      for (const seq of firestoreSeqs) {
        const existing = mergedMap.get(seq.id);
        if (!existing || seq.step > existing.step || seq.unsubscribed) {
          mergedMap.set(seq.id, upsertServerDripSequence(seq));
        }
      }
    }

    const summary = await processDueDripSequences({
      records: Array.from(mergedMap.values()),
      nowMs,
      appBaseUrl,
      dryRun: parsedBody.data.dryRun,
      unsubscribedEmails: combinedUnsub,
      onRecordUpdated: async (updated, log) => {
        upsertServerDripSequence(updated);
        if (adminIdToken) {
          await updateDripSequenceInFirestore(updated, adminIdToken, log);
        } else if (log) {
          await recordEmailLogInFirestore(log);
        }
      },
    });

    const hasFailures = summary.failed > 0;
    if (hasFailures) {
      console.error(
        `[Drip Queue FAIL] triggeredBy=${triggeredBy} sent=${summary.sent} failed=${summary.failed}`
      );
    }

    res.status(hasFailures ? 502 : 200).json({
      ok: !hasFailures,
      triggeredBy,
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      ...summary,
    });
  });

  // Purchase Receipt & Dispute-Protection Email
  app.post('/api/email/purchase-receipt', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!(await checkRateLimit(clientIp, 20, 'purchase_receipt'))) {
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
    const tierMeta = PRICING_TIERS[data.tierId as PricingTierId];
    const rendered = renderPurchaseReceiptEmail({
      orderId: data.orderId,
      buyerName: data.buyerName,
      tierName: tierMeta.name,
      priceDisplay: tierMeta.priceDisplay,
      address: data.address,
      appBaseUrl,
      isSubscription: tierMeta.isRecurring,
      billingPortalUrl: tierMeta.isRecurring
        ? `${appBaseUrl}/refund-policy#manage-billing`
        : undefined,
    });

    const log = await dispatchViaResend({
      templateKey: 'purchase_receipt',
      to: data.buyerEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo: 'nick@washbizhub.com',
      metadataSummary: `Order ${data.orderId} | Tier ${data.tierId}${data.address ? ` | ${data.address.slice(0, 100)}` : ''}`,
    });

    const ok = log.status === 'sent';
    res.status(ok ? 200 : log.httpStatus || 502).json({
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      log,
      error: ok ? undefined : log.errorMessage,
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
    const config = getResendConfig();
    res.json({
      resendConfigured: config.configured,
      fromEmail: config.fromEmail || DEFAULT_RESEND_FROM_EMAIL,
      templates: getAllSampleTemplates(appBaseUrl),
    });
  });

  // Admin-only: Send a test email for any template (fail loud — never fake 200 on failure)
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
    const requestedKey = (
      parsed.data.templateKey === 'free_grade_day5' ? 'free_grade_day4' : parsed.data.templateKey
    ) as EmailTemplateKey;
    const selected = templates.find((t) => t.templateKey === requestedKey);
    if (!selected) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }

    const log = await dispatchViaResend({
      templateKey: selected.templateKey,
      to: parsed.data.to,
      subject: selected.subject,
      html: selected.html,
      text: selected.text,
      replyTo: 'nick@washbizhub.com',
      metadataSummary: `Admin test send by ${authResult.email}`,
    });

    const ok = log.status === 'sent';
    res.status(ok ? 200 : log.httpStatus || 502).json({
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      log,
      error: ok ? undefined : log.errorMessage,
    });
  });

  // Working 1-Click HMAC-Verified Unsubscribe (supports standalone ?token=... AND legacy ?email=...&token=...)
  async function handleOneClickUnsubscribe(req: Request, res: Response) {
    const token = String(req.query.token || '').trim();
    const legacyEmail = String(req.query.email || '').trim().toLowerCase();

    let verifiedEmail = '';
    let verifiedSequenceId: string | undefined;

    if (token) {
      const signedCheck = verifySignedUnsubscribeToken(token);
      if (signedCheck.valid) {
        verifiedEmail = signedCheck.email;
        verifiedSequenceId = signedCheck.sequenceId;
      } else if (legacyEmail && verifyUnsubscribeToken(legacyEmail, token)) {
        verifiedEmail = legacyEmail;
      }
    }

    const wantsHtml =
      String(req.headers.accept || '').includes('text/html') &&
      !String(req.headers.accept || '').includes('application/json');

    if (!verifiedEmail) {
      if (wantsHtml) {
        res.status(400).type('html').send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Invalid Unsubscribe Link | WashBizHub</title><meta name="description" content="Manage your WashBizHub email preferences or contact support to unsubscribe immediately." /><meta name="robots" content="noindex, nofollow" /></head><body style="margin:0;background:#070D17;color:#F8FAFC;font-family:system-ui,sans-serif;padding:40px 16px;"><div style="max-width:520px;margin:0 auto;background:#0F172A;border:1px solid #1E293B;border-top:4px solid #C8A661;border-radius:10px;padding:28px;"><h1 style="margin:0 0 12px;font-size:20px;">Invalid Unsubscribe Link</h1><p style="margin:0;color:#CBD5E1;font-size:14px;line-height:1.6;">This unsubscribe link is invalid or tampered. Email <a href="mailto:nick@washbizhub.com" style="color:#C8A661;">nick@washbizhub.com</a> and we will remove you immediately.</p></div></body></html>`);
        return;
      }
      res.status(400).json({
        ok: false,
        error: 'Invalid or tampered unsubscribe token. Email nick@washbizhub.com to be removed immediately.',
      });
      return;
    }

    markEmailUnsubscribedInMemory(verifiedEmail, verifiedSequenceId);
    await recordEmailUnsubscribeInFirestore({
      email: verifiedEmail,
      sequenceId: verifiedSequenceId,
    });

    if (wantsHtml) {
      const safeEmail = verifiedEmail
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      res.status(200).type('html').send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Unsubscribed | WashBizHub Email Preferences</title><meta name="description" content="Confirmation that your email address has been unsubscribed from WashBizHub follow-up drip emails." /><meta name="robots" content="noindex, nofollow" /></head><body style="margin:0;background:#070D17;color:#F8FAFC;font-family:system-ui,sans-serif;padding:40px 16px;"><div style="max-width:520px;margin:0 auto;background:#0F172A;border:1px solid #1E293B;border-top:4px solid #C8A661;border-radius:10px;padding:28px;"><div style="font-size:11px;font-weight:700;letter-spacing:0.12em;color:#C8A661;text-transform:uppercase;">WashBizHub Email Preferences</div><h1 style="margin:8px 0 12px;font-size:22px;">You have been unsubscribed</h1><p style="margin:0 0 18px;color:#CBD5E1;font-size:14px;line-height:1.6;"><strong>${safeEmail}</strong> will no longer receive CLEANBI™ follow-up drip emails from WashBizHub. Transactional receipts for completed orders remain unaffected.</p><a href="/" style="display:inline-block;padding:10px 18px;background:#C8A661;color:#0A1628;font-weight:700;font-size:13px;border-radius:6px;text-decoration:none;">Return to WashBizHub</a></div></body></html>`);
      return;
    }

    res.json({
      ok: true,
      email: verifiedEmail,
      unsubscribed: true,
      message: `${verifiedEmail} has been unsubscribed from WashBizHub follow-up drip emails.`,
    });
  }

  app.get('/api/emails/unsubscribe', handleOneClickUnsubscribe);
  app.get('/api/unsubscribe', handleOneClickUnsubscribe);

  // Legacy Crawl & Indexed URL 301 Redirects (registered BEFORE SPA catch-all; matches exact & trailing-slash variants)
  app.use(createLegacyRedirectMiddleware());

  // Helper to fetch merged published posts (seed + Firestore) with safe fallback
  async function getMergedPublishedPosts() {
    try {
      const firestorePosts = await listPublishedBlogPostsFromFirestore();
      return mergePublishedBlogPosts(firestorePosts);
    } catch {
      return mergePublishedBlogPosts([]);
    }
  }

  // Dynamic Technical SEO, AEO & GEO Endpoints
  // /sitemap.xml is a sitemap index; each site section has its own child sitemap so
  // Search Console and Bing report indexing per section.
  app.get('/sitemap.xml', async (_req, res) => {
    const publishedPosts = await getMergedPublishedPosts();
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.type('application/xml; charset=utf-8').send(buildSitemapIndexXml(publishedPosts));
  });

  app.get('/sitemaps/:file', async (req, res, next) => {
    const match = /^([a-z-]+)\.xml$/.exec(String(req.params.file));
    const section = SITEMAP_SECTIONS.find((s) => s.id === match?.[1]);
    if (!section) {
      next();
      return;
    }
    const publishedPosts = await getMergedPublishedPosts();
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.type('application/xml; charset=utf-8').send(buildSectionSitemapXml(section.id, publishedPosts));
  });

  app.get('/robots.txt', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain; charset=utf-8').send(buildRobotsTxt());
  });

  app.get('/llms.txt', async (_req, res) => {
    const publishedPosts = await getMergedPublishedPosts();
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain; charset=utf-8').send(buildLlmsTxt(publishedPosts));
  });

  app.get('/llms-full.txt', async (_req, res) => {
    const publishedPosts = await getMergedPublishedPosts();
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain; charset=utf-8').send(buildLlmsFullTxt(publishedPosts));
  });

  app.get('/rss.xml', async (_req, res) => {
    const publishedPosts = await getMergedPublishedPosts();
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.type('application/rss+xml; charset=utf-8').send(buildRssXml(publishedPosts));
  });

  app.get('/indexnow-key.txt', (_req, res) => {
    const key = process.env.INDEXNOW_KEY?.trim();
    if (!key) {
      res.status(404).type('text/plain; charset=utf-8').send('IndexNow key not configured.');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain; charset=utf-8').send(key);
  });

  app.post('/api/seo/ping-indexnow', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const key = process.env.INDEXNOW_KEY?.trim();
    if (!key) {
      res.status(503).json({
        ok: false,
        error: 'INDEXNOW_KEY environment variable is not configured on the server.',
      });
      return;
    }
    const publishedPosts = await getMergedPublishedPosts();
    const urlList = buildIndexNowUrlList(publishedPosts);
    try {
      const resp = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host: 'washbizhub.com',
          key,
          keyLocation: 'https://washbizhub.com/indexnow-key.txt',
          urlList,
        }),
      });
      if (!resp.ok) {
        const bodyText = await resp.text().catch(() => '');
        res.status(502).json({
          ok: false,
          error: `IndexNow rejected submission (HTTP ${resp.status}).`,
          detail: bodyText.slice(0, 300),
          submittedCount: urlList.length,
        });
        return;
      }
      res.json({
        ok: true,
        status: resp.status,
        submittedCount: urlList.length,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to reach IndexNow API.',
      });
    }
  });

  // Default social card: now a 1200x630 JPEG (190 KB) — the photographic
  // PNG was 441 KB and palette PNG could not go below ~240 KB without
  // visible posterization. The legacy /og-default.png path stays as an
  // alias so already-shared links keep resolving.
  const serveOgDefault = (_req: express.Request, res: express.Response) => {
    const candidates = [
      path.resolve(__dirname, 'dist/og-default.jpg'),
      path.resolve(__dirname, 'public/og-default.jpg'),
      path.resolve(__dirname, 'dist/og-default.png'),
      path.resolve(__dirname, 'public/og-default.png'),
      path.resolve(__dirname, 'dist/assets/aistudio/Untitled_design__2__4be4e9ff.png'),
      path.resolve(__dirname, 'public/assets/aistudio/Untitled_design__2__4be4e9ff.png'),
      path.resolve(__dirname, 'public/assets/aistudio/washbizhub_horizontal_trimmed.png'),
    ];
    const imagePath = candidates.find((candidate) => fs.existsSync(candidate));
    if (imagePath) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.type(imagePath.endsWith('.jpg') ? 'image/jpeg' : 'image/png');
      res.sendFile(imagePath);
      return;
    }
    res.status(404).end();
  };
  app.get('/og-default.jpg', serveOgDefault);
  app.get('/og-default.png', serveOgDefault);

  // Public Published Blog Posts API (merged seed + Firestore published)
  app.get('/api/blog', async (_req, res) => {
    const posts = await getMergedPublishedPosts();
    res.json({ ok: true, posts });
  });

  app.get('/api/blog/:slug', async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const posts = await getMergedPublishedPosts();
    const match = posts.find((p) => p.slug === slug);
    if (!match) {
      res.status(404).json({ ok: false, error: 'Article not found.' });
      return;
    }
    res.json({ ok: true, post: match });
  });

  // Admin-only Blog SEO Guardrails Validator (Zod enforcement prior to publish)
  app.post('/api/blog/validate', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const parsed = blogSeoGuardrailsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        errors: parsed.error.issues.map((issue) => issue.message),
      });
      return;
    }
    res.json({ ok: true, validated: parsed.data });
  });

  // Admin-only AI Blog Generator (Zod-validated, Firebase Bearer Admin Auth, Gemini 4 Hydrogen)
  app.post('/api/blog/generate', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }

    const parsed = blogGenerateRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid blog generation parameters.',
      });
      return;
    }

    try {
      const generated = await generateBlogArticleWithGemini(
        parsed.data,
        process.env.GEMINI_API_KEY
      );
      res.json({
        ok: true,
        generatedBy: authResult.email,
        article: generated,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to generate SEO article with Gemini.';
      if (/\b402\b|RESOURCE_EXHAUSTED|\b429\b|quota|prepayment credits/i.test(msg)) {
        const friendly =
          'Gemini prepayment credits or quota are depleted on the attached API key. Add credits at ai.studio/projects or select an active billing-enabled key in Settings > Secrets.';
        console.warn('[Blog Generator Quota/Billing]', friendly);
        res.status(429).json({ ok: false, error: friendly, billingDepleted: true });
        return;
      }
      console.error('[Blog Generator FAIL]', msg);
      const statusCode = msg.includes('GEMINI_API_KEY') ? 503 : 502;
      res.status(statusCode).json({ ok: false, error: msg });
    }
  });

  // CLEANBI™ Instructional Walkthrough Video (Gemini Omni Flash — cached MP4 + status/generation API)
  app.get('/api/video/cleanbi-guide/status', (_req, res) => {
    const status = getCleanbiVideoStatus(__dirname);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...status });
  });

  app.post('/api/video/cleanbi-guide/generate', async (req, res) => {
    const parsed = cleanbiVideoGenerateRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid video generation request.',
      });
      return;
    }

    // If cached MP4 already exists and not forcing regeneration, return $0 cached status directly
    if (!parsed.data.forceRegenerate && resolveExistingCleanbiVideoFile(__dirname)) {
      res.json({ ok: true, ...getCleanbiVideoStatus(__dirname) });
      return;
    }

    // Generating a brand-new Gemini Omni walkthrough video always requires a verified Broker Admin
    const authResult = await verifyAdminBearerToken(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({
        ok: false,
        requiresAdmin: true,
        error: 'Broker admin sign-in is required to generate the master CLEANBI™ walkthrough video.',
      });
      return;
    }

    const videoCap = await costGuard.consumeDailyGeminiVideo();
    if (!videoCap.allowed) {
      res.setHeader('Retry-After', String(videoCap.retryAfterSec));
      res.status(429).json({
        ok: false,
        capReached: 'video_daily_cap',
        error: `Daily Gemini video generation safety cap (${videoCap.dailyLimit}/day) reached. Resets at midnight UTC.`,
      });
      return;
    }

    try {
      const status = await generateCleanbiGuideVideo({
        apiKey: process.env.GEMINI_API_KEY,
        workspaceRootDir: __dirname,
        forceRegenerate: parsed.data.forceRegenerate,
      });
      res.json({ ok: true, ...status });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to generate CLEANBI™ walkthrough video.';
      console.error('[CLEANBI Video Generator FAIL]', msg);
      const lower = msg.toLowerCase();
      const statusCode = msg.includes('GEMINI_API_KEY')
        ? 503
        : lower.includes('402') || lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')
          ? 429
          : lower.includes('403') || lower.includes('permission_denied')
            ? 403
            : 502;
      res.status(statusCode).json({ ok: false, error: msg });
    }
  });

  app.get(CLEANBI_VIDEO_PUBLIC_URL, (_req, res, next) => {
    const existingPath = resolveExistingCleanbiVideoFile(__dirname);
    if (!existingPath) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(existingPath);
  });

  // Admin-only Prospective Buyers CRM API (Full CRUD + Filtering + RFC-4180 CSV Export)
  app.use(
    '/api/broker/buyers',
    createBrokerBuyersRouter({ verifyAdmin: verifyAdminBearerToken })
  );

  // Unit 5 Underwriting Intelligence API (EIA Live Commercial Rates, Census ACS Tract Demographics, Water-Bill Audit)
  app.use('/api/intel', createUnderwritingIntelRouter());

  // Unit 8 Authenticated Stripe Customer Billing Portal (POST /api/stripe/portal)
  app.use(
    '/api/stripe/portal',
    createStripePortalRouter({
      verifyUser: verifyUserBearerToken,
      resolveAppBaseUrl,
    })
  );

  // Unit 9 Authenticated CLEANBI™ Credit Packs (GET /api/credits/balance, POST /api/credits/checkout, POST /api/credits/sync-session)
  app.use(
    '/api/credits',
    createCreditPacksRouter({
      verifyUser: verifyUserBearerToken,
      creditStore: cleanbiCreditStore,
      resolveAppBaseUrl,
      isUnlimitedUser: async (email, emailVerified) => {
        if (isVerifiedAdminUser({ email, emailVerified })) return true;
        const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
        if (!secretKey || !email) return false;
        try {
          const stripe = createStripeClient(secretKey);
          const ent = await checkActiveProSubscriptionForEmail(stripe, email);
          return ent.hasActivePro;
        } catch {
          return false;
        }
      },
      onCheckoutCreated: async (cart) => {
        await trackCheckoutStarted({
          stripeSessionId: cart.sessionId,
          customerEmail: cart.email,
          customerUid: cart.uid,
          productType: 'credit_pack',
          itemId: cart.packId,
          itemName: cart.itemName,
          amountCents: cart.amountCents,
          checkoutUrl: cart.checkoutUrl,
          appBaseUrl: cart.appBaseUrl,
        });
      },
      onCheckoutCompleted: async (fulfilled) => {
        if (!fulfilled.granted) return;
        await trackCheckoutCompleted({
          stripeSessionId: fulfilled.sessionId,
          customerEmail: fulfilled.email,
          itemId: fulfilled.packId,
          itemName: fulfilled.itemName,
          productType: 'credit_pack',
          amountCents: fulfilled.amountCents,
          appBaseUrl: fulfilled.appBaseUrl,
        });
      },
    })
  );

  // Unit 8 Commercial Funding & Equipment Hub Inquiry Intake (POST /api/funding/inquiry)
  app.use(
    '/api/funding/inquiry',
    createFundingInquiryRouter({
      resolveAppBaseUrl,
    })
  );

  // Native Confidential Buyer Intake (POST /api/intake/buyer)
  app.use(
    '/api/intake/buyer',
    createNativeBuyerIntakeRouter({
      resolveAppBaseUrl,
    })
  );

  // Facebook Group Advertising & Sponsorship Inquiry Intake (POST /api/sponsorship/inquiry)
  app.use(
    '/api/sponsorship/inquiry',
    createSponsorshipInquiryRouter({
      resolveAppBaseUrl,
    })
  );

  // Unit 10 Inline Pre-LOI Broker Deal Review & Broker / Elite Desk Inquiry Intake
  const brokerDealReviewRouter = createBrokerDealReviewRouter({
    resolveAppBaseUrl,
  });
  app.use('/api/broker/deal-review-lead', brokerDealReviewRouter);
  app.use('/api/broker/elite-inquiry', brokerDealReviewRouter);
  app.use('/api/broker/inquiry', createBrokerInquiryRouter());
  app.use(
    '/api/broker',
    createDealScoutRouter({
      // Deal Scout expects { authorized }; the shared check returns { ok }. Only admin or
      // master roles may scout or send outreach (a plain verified_user session may not).
      verifyAdmin: async (req) => {
        const result = await verifyAdminBearerToken(req);
        if (!result.ok) return { authorized: false, error: result.error };
        if (result.role !== 'admin' && result.role !== 'master') {
          return { authorized: false, error: 'Broker admin access required.' };
        }
        return { authorized: true, uid: result.uid, email: result.email };
      },
      onEmailLogged: async (log) => {
        await recordEmailLogInFirestore(log);
      },
    })
  );
  app.use('/api/buyers', createBuyerIntakeRouter({ verifyAdmin: verifyAdminBearerToken }));

  // Commercial Operator Templates & Workbooks (Stripe verification, email-only purchase recovery, HMAC-signed PDF downloads)
  app.use(
    '/api/templates',
    createTemplatesRouter({
      verifyOptionalAdmin: resolveOptionalVerifiedAdmin,
      resolveAppBaseUrl,
      workspaceRootDir: __dirname,
      sendRecoveryEmail: async ({ to, downloads, expiresMinutes, appBaseUrl }) => {
        const listHtml = downloads
          .map(
            (d) =>
              `<li style="margin:10px 0;"><a href="${escapeHtmlAttr(d.downloadUrl)}" style="color:#b45309;font-weight:700;text-decoration:underline;">${escapeHtmlAttr(d.title)} (PDF)</a></li>`
          )
          .join('');
        const listText = downloads
          .map((d) => `- ${d.title}: ${d.downloadUrl}`)
          .join('\n');
        const html = `
          <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;">
            <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#b45309;font-weight:700;">WashBizHub Template Vault</p>
            <h1 style="font-size:22px;margin:8px 0 12px;">Your Secure Template Download Links</h1>
            <p style="font-size:14px;line-height:1.6;color:#334155;">Use the signed links below to download your WashBizHub operator workbooks. For your security, each link expires in <strong>${expiresMinutes} minutes</strong>.</p>
            <ul style="padding-left:18px;margin:16px 0;">${listHtml}</ul>
            <p style="font-size:12px;color:#64748b;margin-top:24px;">Need a fresh link later? Visit <a href="${escapeHtmlAttr(appBaseUrl)}/templates" style="color:#b45309;">${escapeHtmlAttr(appBaseUrl)}/templates</a>. If you did not request this email, you can safely ignore it.</p>
          </div>
        `;
        const text = `WashBizHub Template Vault — Your Secure Download Links (valid for ${expiresMinutes} minutes):\n\n${listText}\n\nRecover fresh links anytime at ${appBaseUrl}/templates`;
        const emailLog = await dispatchViaResend({
          templateKey: 'purchase_receipt',
          to,
          subject: 'Your WashBizHub Template Download Links (30-Min Access)',
          html,
          text,
          replyTo: 'nick@washbizhub.com',
          metadataSummary: `Template recovery links (${downloads.length} file${downloads.length === 1 ? '' : 's'})`,
        });
        await recordEmailLogInFirestore(emailLog);
      },
    })
  );

  // Excel Vault (.XLSX workbooks sold via Stripe Payment Links: return-to-site
  // session verification, email-only purchase recovery, HMAC-signed downloads)
  app.use(
    '/api/excel-vault',
    createExcelVaultRouter({
      verifyOptionalAdmin: resolveOptionalVerifiedAdmin,
      resolveAppBaseUrl,
      workspaceRootDir: __dirname,
      sendRecoveryEmail: async ({ to, downloads, expiresMinutes, appBaseUrl }) => {
        const listHtml = downloads
          .map(
            (d) =>
              `<li style="margin:10px 0;"><a href="${escapeHtmlAttr(d.downloadUrl)}" style="color:#b45309;font-weight:700;text-decoration:underline;">${escapeHtmlAttr(d.title)} (Excel)</a></li>`
          )
          .join('');
        const listText = downloads
          .map((d) => `- ${d.title}: ${d.downloadUrl}`)
          .join('\n');
        const html = `
          <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;">
            <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#b45309;font-weight:700;">WashBizHub Excel Vault</p>
            <h1 style="font-size:22px;margin:8px 0 12px;">Your Secure Excel Workbook Download Links</h1>
            <p style="font-size:14px;line-height:1.6;color:#334155;">Use the signed links below to download your WashBizHub Excel workbooks. For your security, each link expires in <strong>${expiresMinutes} minutes</strong>.</p>
            <ul style="padding-left:18px;margin:16px 0;">${listHtml}</ul>
            <p style="font-size:12px;color:#64748b;margin-top:24px;">Need a fresh link later? Visit <a href="${escapeHtmlAttr(appBaseUrl)}/templates" style="color:#b45309;">${escapeHtmlAttr(appBaseUrl)}/templates</a>. If you did not request this email, you can safely ignore it.</p>
          </div>
        `;
        const text = `WashBizHub Excel Vault — Your Secure Download Links (valid for ${expiresMinutes} minutes):\n\n${listText}\n\nRecover fresh links anytime at ${appBaseUrl}/templates`;
        const emailLog = await dispatchViaResend({
          templateKey: 'purchase_receipt',
          to,
          subject: 'Your WashBizHub Excel Workbook Download Links (30-Min Access)',
          html,
          text,
          replyTo: 'nick@washbizhub.com',
          metadataSummary: `Excel Vault recovery links (${downloads.length} file${downloads.length === 1 ? '' : 's'})`,
        });
        await recordEmailLogInFirestore(emailLog);
      },
    })
  );

  // WashBizHub Laundromat Marketplace (Mutual NDA Execution + 4-Pillar Smart Match & Deal Scout Alerts)
  app.use(
    '/api/marketplace',
    createMarketplaceRouter({
      resolveAppBaseUrl,
      verifyAdmin: verifyAdminBearerToken,
    })
  );

  // Analytics, Abandoned Cart Recovery & Real-Time Activity Alerts
  app.use(
    '/api/analytics',
    createAnalyticsRouter({
      verifyAdmin: verifyAdminBearerToken,
      resolveAppBaseUrl,
      checkRateLimit,
    })
  );

  // Scheduled Automations Cron Endpoint (Drip Queue + Abandoned Cart Recovery)
  app.use(
    '/api/cron',
    createCronAutomationsRouter({
      verifyAdmin: verifyAdminBearerToken,
      resolveAppBaseUrl,
    })
  );

  // Amazon Associates Creators API (PA-API v5 successor) — Live Parts & Tools Lookup
  app.use('/api/amazon', createAmazonPartsRouter());

  // Silent Multi-API BOV Market Enrichment Pipeline (CLEANBI, Census, Walk Score, Places, Distance Matrix, Solar, EIA, ATTOM)
  app.use('/api/bov', createBovEnrichmentRouter({ checkRateLimit }));

  // IP Abuse Protection, Automatic Grace Run, Bot Blocking & Server Lead Signal Logging
  app.use(
    '/api/bov',
    createValuationAccessRouter({
      verifyAdmin: async (req) => {
        const result = await verifyAdminBearerToken(req);
        if (!result.ok) {
          return { isAdmin: false, email: null };
        }
        return {
          isAdmin: result.role === 'admin' || result.role === 'master',
          email: result.email || null,
        };
      },
    })
  );

  // Explicit JSON HTTP 404 catch-all for any unregistered /api/* route
  app.use('/api', createApiNotFoundMiddleware());

  // Paid PDFs live strictly in private/workbooks/ — return HTTP 404 for any legacy public PDF URL
  app.use(createPaidPdfGuardMiddleware());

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

  // Liveness & readiness health check (never leaks secrets)
  app.get('/healthz', (_req, res) => {
    const report = evaluateEnvReadiness(process.env);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: report.ok,
      service: 'washbizhub',
      environment: report.environment,
      uptimeSeconds: report.uptimeSeconds,
      integrations: report.integrations,
    });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    // Server-side HTML meta, JSON-LD & semantic SSR body injection with real HTTP 404 status in dev
    app.use(async (req, res, next) => {
      if (
        (req.method !== 'GET' && req.method !== 'HEAD') ||
        req.path.startsWith('/api/') ||
        /\.[a-z0-9]{2,6}$/i.test(req.path)
      ) {
        next();
        return;
      }
      try {
        const templatePath = path.resolve(__dirname, 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const publishedPosts = await getMergedPublishedPosts();
        const routeSeo = resolveServerRouteSeo(req.originalUrl, publishedPosts);
        const ssrBodyHtml = buildSsrBodyHtml(req.path, publishedPosts, routeSeo.isNotFound);
        const finalHtml = injectRouteSeoIntoHtml(transformed, routeSeo, ssrBodyHtml);
        if (routeSeo.isNotFound || routeSeo.robots.includes('noindex')) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        } else if (routeSeo.canonicalUrl) {
          res.setHeader('Link', `<${routeSeo.canonicalUrl}>; rel="canonical"`);
        }
        res
          .status(routeSeo.isNotFound ? 404 : 200)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .send(finalHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = DIST_DIR;
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base === 'index.html' ||
            base.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.use(async (req, res, next) => {
      if (
        (req.method !== 'GET' && req.method !== 'HEAD') ||
        req.path.startsWith('/api/')
      ) {
        next();
        return;
      }
      const indexHtmlPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(404).send('Build output not found. Run npm run build.');
        return;
      }
      try {
        const rawHtml = fs.readFileSync(indexHtmlPath, 'utf8');
        const publishedPosts = await getMergedPublishedPosts();
        const routeSeo = resolveServerRouteSeo(req.originalUrl, publishedPosts);
        const ssrBodyHtml = buildSsrBodyHtml(req.path, publishedPosts, routeSeo.isNotFound);
        const finalHtml = injectRouteSeoIntoHtml(rawHtml, routeSeo, ssrBodyHtml);
        if (routeSeo.isNotFound || routeSeo.robots.includes('noindex')) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        } else if (routeSeo.canonicalUrl) {
          res.setHeader('Link', `<${routeSeo.canonicalUrl}>; rel="canonical"`);
        }
        res
          .status(routeSeo.isNotFound ? 404 : 200)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .setHeader('Cache-Control', 'no-cache, must-revalidate')
          .send(finalHtml);
      } catch (err) {
        next(err);
      }
    });
  }

  // Centralized safe Express error handler (assigns requestId, never leaks stack traces)
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const requestId = crypto.randomUUID().slice(0, 12);
      const message = err instanceof Error ? err.message : String(err);
      logStructured('error', 'http_unhandled_error', {
        requestId,
        method: req.method,
        path: req.path,
        message,
      });
      if (res.headersSent) return;
      if (req.path.startsWith('/api/')) {
        res.status(500).json({
          ok: false,
          error: 'An unexpected server error occurred. Please try again.',
          requestId,
        });
        return;
      }
      res
        .status(500)
        .type('text/plain')
        .send(`Internal Server Error (ref: ${requestId})`);
    }
  );

  app.listen(PORT, '0.0.0.0', () => {
    const readiness = evaluateEnvReadiness(process.env, 0);
    logStructured('info', 'server_started', {
      port: PORT,
      environment: readiness.environment,
      integrations: readiness.integrations,
      warningCount: readiness.warnings.length,
    });
    const bootStripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (bootStripeKey) {
      const bootStripeClient = createStripeClient(bootStripeKey);
      void ensureStripeCreditPackCatalog(bootStripeClient, {
        secretKey: bootStripeKey,
        env: process.env,
      }).catch((err) => {
        console.warn(
          '[Stripe Catalog Boot Sync Warning]',
          err instanceof Error ? err.message : String(err)
        );
      });
      void ensureStripeComebackPromoCode(bootStripeClient, {
        secretKey: bootStripeKey,
        env: process.env,
      })
        .then((promo) => {
          if (promo.status === 'synced') {
            logStructured('info', 'stripe_comeback_promo_synced', {
              code: promo.code,
              createdCoupon: promo.createdCoupon,
              createdPromotionCode: promo.createdPromotionCode,
            });
          }
        })
        .catch((err) => {
          console.warn(
            '[Stripe Promo Sync Warning]',
            err instanceof Error ? err.message : String(err)
          );
        });
    }

    const schedulerAppBaseUrl = (process.env.APP_URL || 'https://washbizhub.com')
      .trim()
      .replace(/\/+$/, '');
    startAutomationScheduler({
      appBaseUrl: schedulerAppBaseUrl,
      intervalMinutes: 30,
      onLog: (level, event, meta) => logStructured(level, event, meta),
    });

    const bootEiaKey = process.env.EIA_API_KEY?.trim();
    if (bootEiaKey) {
      void warmAllStatesEiaCache({ apiKey: bootEiaKey })
        .then((res) => {
          if (res.warmedStates > 0) {
            logStructured('info', 'eia_cache_prewarmed', {
              warmedStates: res.warmedStates,
            });
          } else {
            logStructured('warn', 'eia_cache_prewarm_deferred', {
              reason: res.error ?? 'empty_response',
            });
            setTimeout(() => {
              void warmAllStatesEiaCache({ apiKey: bootEiaKey }).catch(() => undefined);
            }, 60_000).unref();
          }
        })
        .catch(() => undefined);
    }
  });
}

process.on('unhandledRejection', (reason) => {
  logStructured('warn', 'unhandled_promise_rejection', {
    message: reason instanceof Error ? reason.message : String(reason),
  });
});

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
