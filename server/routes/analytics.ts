import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import {
  readPublicMetricCountFromFirestore,
  recordFundingPartnerClickInFirestore,
  recordSiteVisitInFirestore,
} from '../firestore-rest.ts';
import { fundingPartnerClickSchema } from '../../shared/schemas/fundingInquiry.ts';
import { getDatasetTelemetry } from '../../src/lib/dataset-telemetry.ts';
import {
  getActiveLeadRoutingSettings,
  setActiveLeadRoutingSettings,
} from '../webhook-dispatcher.ts';
import {
  emitPlatformActivityAlert,
  RECOVERY_OFFER_PRESETS,
  resolveCartForAdminAction,
  sendAbandonedCartRecoveryOffer,
  sweepAbandonedCarts,
  type RecoveryOfferPresetId,
} from '../services/analyticsAlertService.ts';
import { verifyCronSecretHeader } from '../services/dripQueueService.ts';
import type { dispatchViaResend } from '../services/emailService.ts';

export interface VerifiedAdminContext {
  ok: true;
  uid: string;
  email: string;
  idToken: string;
}

export type VerifyAdminRequestFn = (
  req: Request
) => Promise<VerifiedAdminContext | { ok: false; status: number; error: string }>;

export interface AnalyticsRouterDeps {
  verifyAdmin: VerifyAdminRequestFn;
  resolveAppBaseUrl: (req: Request) => string;
  checkRateLimit?: (ip: string, maxRequests: number, scope: string) => Promise<boolean> | boolean;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}

export const siteVisitBodySchema = z.object({
  sessionId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  path: z.string().trim().min(1).max(200),
  referrer: z.string().trim().max(300).optional().default(''),
  utmSource: z.string().trim().max(100).optional().default(''),
  utmMedium: z.string().trim().max(100).optional().default(''),
  utmCampaign: z.string().trim().max(120).optional().default(''),
  deviceType: z.enum(['desktop', 'mobile', 'tablet']).optional().default('desktop'),
});

export const alertPreferencesUpdateSchema = z.object({
  alertEmail: z.string().trim().email().max(160).optional(),
  alertOnCleanbiScan: z.boolean().optional(),
  alertOnEmailUnlock: z.boolean().optional(),
  alertOnCheckoutStarted: z.boolean().optional(),
  alertOnPurchase: z.boolean().optional(),
  alertOnAbandonedCart: z.boolean().optional(),
  autoRecoverAbandonedCarts: z.boolean().optional(),
});

export const recoverCartBodySchema = z.object({
  cartId: z.string().trim().min(3).max(140).regex(/^[a-zA-Z0-9_-]+$/),
  presetId: z
    .enum(['bonus_credits', 'broker_sanity_check', 'vip_discount', 'custom'])
    .default('bonus_credits'),
  customHeadline: z.string().trim().max(160).optional().default(''),
  customDetails: z.string().trim().max(800).optional().default(''),
  promoCode: z.string().trim().max(40).regex(/^[a-zA-Z0-9_-]*$/).optional().default(''),
});

export const sweepCartsBodySchema = z.object({
  minAgeMinutes: z.coerce.number().min(0).max(10080).optional().default(30),
  presetId: z
    .enum(['bonus_credits', 'broker_sanity_check', 'vip_discount', 'custom'])
    .optional()
    .default('bonus_credits'),
  promoCode: z.string().trim().max(40).regex(/^[a-zA-Z0-9_-]*$/).optional(),
  sendRecoveryEmails: z.boolean().optional().default(true),
});

function sanitizeTrackedPath(rawPath: string): string {
  const withoutHash = rawPath.split('#')[0] || '/';
  const withoutQuery = withoutHash.split('?')[0] || '/';
  const normalized = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  return normalized.replace(/[^\x20-\x7E]/g, '').slice(0, 200) || '/';
}

function sanitizeReferrer(rawRef: string): string {
  const trimmed = rawRef.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    // Strip query string / tokens from external referrers
    return `${parsed.origin}${parsed.pathname}`.slice(0, 300);
  } catch {
    return trimmed.split('?')[0].slice(0, 300);
  }
}

export function createAnalyticsRouter(deps: AnalyticsRouterDeps): Router {
  const router = express.Router();

  const localBuckets = new Map<string, { count: number; resetAt: number }>();
  async function allowRate(req: Request, max: number, scope: string): Promise<boolean> {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (deps.checkRateLimit) {
      return deps.checkRateLimit(ip, max, scope);
    }
    const key = `${scope}:${ip}`;
    const now = Date.now();
    const bucket = localBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      localBuckets.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
      return true;
    }
    if (bucket.count >= max) return false;
    bucket.count += 1;
    return true;
  }

  let cachedTelemetry: {
    expiresAt: number;
    payload: {
      ok: true;
      mappedStoresCount: number;
      mappedStoresFormatted: string;
      statesCoveredCount: number;
      metrosBenchmarkedCount: number;
      diagnosticCodesCount: number;
      auditsRunCount: number | null;
      source: 'firestore' | 'dataset_baseline';
      cachedAt: string;
    };
  } | null = null;

  // 0. Public Live Platform Telemetry (GET /api/analytics/public-telemetry)
  router.get('/public-telemetry', async (req: Request, res: Response) => {
    if (!(await allowRate(req, 120, 'analytics_public_telemetry'))) {
      res.status(429).json({ ok: false, error: 'Too many telemetry requests.' });
      return;
    }

    const now = Date.now();
    if (cachedTelemetry && now < cachedTelemetry.expiresAt) {
      res.json(cachedTelemetry.payload);
      return;
    }

    const dataset = getDatasetTelemetry();
    const firestoreCount =
      deps.persistFirestore !== false
        ? await readPublicMetricCountFromFirestore('cleanbi_reports')
        : null;

    const payload = {
      ok: true as const,
      mappedStoresCount: dataset.mappedStoresCount,
      mappedStoresFormatted: dataset.mappedStoresFormatted,
      statesCoveredCount: dataset.statesCoveredCount,
      metrosBenchmarkedCount: dataset.metrosBenchmarkedCount,
      diagnosticCodesCount: dataset.diagnosticCodesCount,
      auditsRunCount: firestoreCount,
      source: firestoreCount !== null ? ('firestore' as const) : ('dataset_baseline' as const),
      cachedAt: new Date(now).toISOString(),
    };

    cachedTelemetry = {
      expiresAt: now + 60_000,
      payload,
    };

    res.json(payload);
  });

  // 1. Public SPA Pageview & Attribution Beacon (POST /api/analytics/visit)
  router.post('/visit', async (req: Request, res: Response) => {
    if (!(await allowRate(req, 120, 'analytics_visit'))) {
      res.status(429).json({ ok: false, error: 'Too many analytics events.' });
      return;
    }

    const parsed = siteVisitBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid visit payload.',
      });
      return;
    }

    const cleanPath = sanitizeTrackedPath(parsed.data.path);
    // Skip internal admin console or API routes so admin sessions don't skew visitor metrics
    if (cleanPath.startsWith('/broker') || cleanPath.startsWith('/api')) {
      res.json({ ok: true, skipped: true });
      return;
    }

    const visitId = `vis-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const cleanRef = sanitizeReferrer(parsed.data.referrer);

    if (deps.persistFirestore !== false) {
      void recordSiteVisitInFirestore({
        id: visitId,
        sessionId: parsed.data.sessionId,
        path: cleanPath,
        referrer: cleanRef,
        utmSource: parsed.data.utmSource.slice(0, 100),
        utmMedium: parsed.data.utmMedium.slice(0, 100),
        utmCampaign: parsed.data.utmCampaign.slice(0, 120),
        deviceType: parsed.data.deviceType,
      }).catch(() => undefined);
    }

    res.json({
      ok: true,
      visitId,
      path: cleanPath,
    });
  });

  // 1b. Public Funding Partner Outbound Click Beacon (POST /api/analytics/partner-click)
  router.post('/partner-click', async (req: Request, res: Response) => {
    if (!(await allowRate(req, 120, 'analytics_partner_click'))) {
      res.status(429).json({ ok: false, error: 'Too many analytics events.' });
      return;
    }

    const parsed = fundingPartnerClickSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid partner click payload.',
      });
      return;
    }

    const cleanSource = sanitizeTrackedPath(parsed.data.source);
    const dealValue = Math.round(parsed.data.dealValue);
    const clickId = `fpc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const sessionId = parsed.data.sessionId || `fpc-sess-${Date.now()}`;

    if (deps.persistFirestore !== false) {
      void recordFundingPartnerClickInFirestore({
        id: clickId,
        partnerId: parsed.data.partnerId,
        dealValue,
        source: cleanSource,
        sessionId,
      }).catch(() => undefined);
    }

    res.json({
      ok: true,
      clickId,
      partnerId: parsed.data.partnerId,
      dealValue,
      source: cleanSource,
    });
  });

  // 2. Admin Alert & Auto-Recovery Preferences (GET & PUT /api/analytics/alert-preferences)
  router.get('/alert-preferences', async (req: Request, res: Response) => {
    const adminAuth = await deps.verifyAdmin(req);
    if (!adminAuth.ok) {
      res.status(adminAuth.status).json({ ok: false, error: adminAuth.error });
      return;
    }

    res.json({
      ok: true,
      preferences: getActiveLeadRoutingSettings(),
      presets: Object.values(RECOVERY_OFFER_PRESETS),
    });
  });

  router.put('/alert-preferences', async (req: Request, res: Response) => {
    const adminAuth = await deps.verifyAdmin(req);
    if (!adminAuth.ok) {
      res.status(adminAuth.status).json({ ok: false, error: adminAuth.error });
      return;
    }

    const parsed = alertPreferencesUpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid alert preferences payload.',
      });
      return;
    }

    const updated = setActiveLeadRoutingSettings(parsed.data);
    res.json({
      ok: true,
      preferences: updated,
    });
  });

  // 3. Admin 1-Click Abandoned Cart Win-Back Email (POST /api/analytics/abandoned-cart/recover)
  router.post('/abandoned-cart/recover', async (req: Request, res: Response) => {
    const adminAuth = await deps.verifyAdmin(req);
    if (!adminAuth.ok) {
      res.status(adminAuth.status).json({ ok: false, error: adminAuth.error });
      return;
    }

    const parsed = recoverCartBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid cart recovery request.',
      });
      return;
    }

    const cart = await resolveCartForAdminAction(parsed.data.cartId, adminAuth.idToken);
    if (!cart) {
      res.status(404).json({
        ok: false,
        error: 'Checkout cart not found.',
      });
      return;
    }

    const result = await sendAbandonedCartRecoveryOffer({
      cart,
      presetId: parsed.data.presetId as RecoveryOfferPresetId,
      customHeadline: parsed.data.customHeadline,
      customDetails: parsed.data.customDetails,
      promoCode: parsed.data.promoCode,
      appBaseUrl: deps.resolveAppBaseUrl(req),
      adminAuthToken: adminAuth.idToken,
      sendEmailFn: deps.sendEmailFn,
      persistFirestore: deps.persistFirestore,
    });

    if (!result.ok) {
      const status =
        result.skippedReason === 'unsubscribed' ||
        result.skippedReason === 'already_purchased' ||
        result.skippedReason === 'max_recovery_attempts_reached' ||
        result.skippedReason === 'missing_customer_email'
          ? 409
          : 502;
      res.status(status).json({
        ok: false,
        skippedReason: result.skippedReason,
        error:
          result.skippedReason === 'unsubscribed'
            ? 'Buyer has unsubscribed from WashBizHub outreach emails.'
            : result.skippedReason === 'already_purchased'
              ? 'This cart has already been completed.'
              : result.skippedReason === 'max_recovery_attempts_reached'
                ? 'Maximum of 3 win-back emails already sent for this cart.'
                : result.skippedReason === 'missing_customer_email'
                  ? 'No customer email was recorded on this checkout session.'
                  : result.skippedReason || 'Unable to send recovery email via Resend.',
        cart: result.cart,
      });
      return;
    }

    res.json({
      ok: true,
      cart: result.cart,
      emailLog: result.emailLog,
    });
  });

  // 4. Admin / Scheduled Abandoned Cart Sweep (POST /api/analytics/abandoned-cart/sweep)
  router.post('/abandoned-cart/sweep', async (req: Request, res: Response) => {
    const cronAuthorized = verifyCronSecretHeader({
      cronSecretHeader: req.headers['x-cron-secret'],
      authorizationHeader: req.headers.authorization,
    });

    let adminToken: string | undefined;
    if (!cronAuthorized) {
      const adminAuth = await deps.verifyAdmin(req);
      if (!adminAuth.ok) {
        res.status(adminAuth.status).json({ ok: false, error: adminAuth.error });
        return;
      }
      adminToken = adminAuth.idToken;
    }

    const parsed = sweepCartsBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid sweep parameters.',
      });
      return;
    }

    const summary = await sweepAbandonedCarts({
      minAgeMinutes: parsed.data.minAgeMinutes,
      presetId: parsed.data.presetId as RecoveryOfferPresetId,
      promoCode: parsed.data.promoCode,
      sendRecoveryEmails: parsed.data.sendRecoveryEmails,
      appBaseUrl: deps.resolveAppBaseUrl(req),
      adminAuthToken: adminToken,
      sendEmailFn: deps.sendEmailFn,
      persistFirestore: deps.persistFirestore,
    });

    res.json({
      ok: true,
      ...summary,
    });
  });

  // 5. Admin Live Alert Verification Trigger (POST /api/analytics/alerts/test)
  router.post('/alerts/test', async (req: Request, res: Response) => {
    const adminAuth = await deps.verifyAdmin(req);
    if (!adminAuth.ok) {
      res.status(adminAuth.status).json({ ok: false, error: adminAuth.error });
      return;
    }

    const outcome = await emitPlatformActivityAlert({
      eventType: 'cleanbi_scan',
      title: 'Test Alert — CLEANBI™ Scan (A- · 86/100)',
      summary: `Test alert triggered by ${adminAuth.email} from the WashBizHub Analytics Command Center.`,
      actorEmail: adminAuth.email,
      address: '2100 Ross Ave, Dallas, TX 75201',
      cleanbiGrade: 'A-',
      cleanbiScore: 86,
      metadataRows: [{ label: 'Source', value: 'Manual Admin Alert Test' }],
      appBaseUrl: deps.resolveAppBaseUrl(req),
      sendEmailFn: deps.sendEmailFn,
      persistFirestore: deps.persistFirestore,
    });

    res.json({
      ok: true,
      alertRecord: outcome.alertRecord,
      emailDelivered: outcome.emailLog?.status === 'sent',
      emailStatus: outcome.alertRecord?.emailAlertStatus ?? 'skipped',
      errorMessage: outcome.emailLog?.errorMessage || '',
    });
  });

  return router;
}
