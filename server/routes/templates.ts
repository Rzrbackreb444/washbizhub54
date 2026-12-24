import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  PUBLIC_WORKBOOK_IDS,
  getOperatorWorkbookById,
  isPublicOperatorWorkbookId,
  resolveUnlockedWorkbookIdsForTier,
  type PublicOperatorWorkbookId,
} from '../../src/config/operator-workbooks.ts';
import {
  checkActiveProSubscriptionForEmail,
  createStripeClient,
  findExistingStripeCustomer,
  type StripeClientLike,
} from '../stripe-billing.ts';

/**
 * Signing secret for download tokens. The in-source fallback is a
 * development convenience ONLY: in production, with neither
 * TEMPLATE_DOWNLOAD_SECRET nor STRIPE_SECRET_KEY configured, token
 * creation/verification fail closed instead of signing paid-workbook
 * links with a secret anyone can read in the repository.
 */
const DEV_ONLY_FALLBACK_SECRET = 'wbh-dev-only-template-download-secret';

export function isTemplateSigningConfigured(
  secretOverride?: string,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return Boolean(
    secretOverride?.trim() ||
      env.TEMPLATE_DOWNLOAD_SECRET?.trim() ||
      env.STRIPE_SECRET_KEY?.trim() ||
      env.NODE_ENV !== 'production'
  );
}

function getDownloadSecret(secretOverride?: string): string | null {
  const configured =
    secretOverride?.trim() ||
    process.env.TEMPLATE_DOWNLOAD_SECRET?.trim() ||
    process.env.STRIPE_SECRET_KEY?.trim();
  if (configured) return configured;
  return process.env.NODE_ENV === 'production' ? null : DEV_ONLY_FALLBACK_SECRET;
}

/**
 * Shared with server/routes/excelVault.ts so Excel Vault download tokens
 * resolve the signing secret exactly the same way template tokens do.
 */
export function resolveTemplateDownloadSecret(secretOverride?: string): string | null {
  return getDownloadSecret(secretOverride);
}

export interface SignedTemplateDownloadPayload {
  workbookId: PublicOperatorWorkbookId;
  expiresAtEpochSec: number;
  subjectEmail?: string;
}

/**
 * Creates a signed HMAC-SHA256 download token for a specific operator workbook.
 * Format: `<base64url(json)>.<hmacSha256Hex32>`
 */
export function createSignedTemplateDownloadToken(params: {
  workbookId: PublicOperatorWorkbookId;
  ttlSeconds?: number;
  subjectEmail?: string;
  secretOverride?: string;
  nowMs?: number;
}): string {
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const ttlSec = Math.max(60, Math.min(60 * 60 * 24 * 60, Math.round(params.ttlSeconds ?? 86400)));
  const compact: { w: PublicOperatorWorkbookId; e: number; s?: string } = {
    w: params.workbookId,
    e: nowSec + ttlSec,
  };
  if (params.subjectEmail?.trim()) {
    compact.s = params.subjectEmail.trim().toLowerCase().slice(0, 160);
  }
  const secret = getDownloadSecret(params.secretOverride);
  if (!secret) {
    throw new Error(
      'Template download signing is not configured (set TEMPLATE_DOWNLOAD_SECRET).'
    );
  }
  const encodedPayload = Buffer.from(JSON.stringify(compact), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('hex')
    .slice(0, 32);
  return `${encodedPayload}.${sig}`;
}

/**
 * Verifies a signed template download token with timing-safe comparison,
 * strict workbook binding, and expiration validation.
 */
export function verifySignedTemplateDownloadToken(
  token: string,
  expectedWorkbookId: PublicOperatorWorkbookId,
  options?: { secretOverride?: string; nowMs?: number }
):
  | { valid: true; payload: SignedTemplateDownloadPayload }
  | { valid: false; error: string } {
  const trimmed = (token || '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    return { valid: false, error: 'Malformed download token.' };
  }
  const encodedPayload = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);
  if (!/^[a-f0-9]{32}$/i.test(providedSig)) {
    return { valid: false, error: 'Invalid download signature format.' };
  }

  const secret = getDownloadSecret(options?.secretOverride);
  if (!secret) {
    return { valid: false, error: 'Template download signing is not configured.' };
  }
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('hex')
    .slice(0, 32);

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const providedBuf = Buffer.from(providedSig.toLowerCase(), 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return { valid: false, error: 'Invalid or tampered download token.' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      w?: unknown;
      e?: unknown;
      s?: unknown;
    };
    if (typeof parsed.w !== 'string' || !isPublicOperatorWorkbookId(parsed.w)) {
      return { valid: false, error: 'Token workbook ID is invalid.' };
    }
    if (parsed.w !== expectedWorkbookId) {
      return { valid: false, error: 'Download token does not match requested workbook.' };
    }
    if (typeof parsed.e !== 'number' || !Number.isFinite(parsed.e)) {
      return { valid: false, error: 'Download token expiration is invalid.' };
    }
    const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
    if (parsed.e <= nowSec) {
      return { valid: false, error: 'Download link has expired. Recover a fresh link on /templates.' };
    }
    return {
      valid: true,
      payload: {
        workbookId: parsed.w,
        expiresAtEpochSec: parsed.e,
        subjectEmail: typeof parsed.s === 'string' ? parsed.s : undefined,
      },
    };
  } catch {
    return { valid: false, error: 'Unable to parse download token.' };
  }
}

export interface SignedTemplateDownloadItem {
  workbookId: PublicOperatorWorkbookId;
  title: string;
  filename: string;
  pageCount: number;
  downloadUrl: string;
}

export function buildSignedDownloadLinks(params: {
  workbookIds: readonly PublicOperatorWorkbookId[];
  appBaseUrl: string;
  subjectEmail?: string;
  ttlSeconds?: number;
  secretOverride?: string;
}): SignedTemplateDownloadItem[] {
  const base = params.appBaseUrl.replace(/\/+$/, '');
  const uniqueIds = Array.from(new Set(params.workbookIds)).filter(isPublicOperatorWorkbookId);
  return uniqueIds.map((workbookId) => {
    const wb = getOperatorWorkbookById(workbookId);
    const token = createSignedTemplateDownloadToken({
      workbookId,
      subjectEmail: params.subjectEmail,
      ttlSeconds: params.ttlSeconds ?? 86400,
      secretOverride: params.secretOverride,
    });
    return {
      workbookId,
      title: wb.title,
      filename: wb.downloadFilename,
      pageCount: wb.pageCount,
      downloadUrl: `${base}/api/templates/download/${encodeURIComponent(workbookId)}?token=${encodeURIComponent(token)}`,
    };
  });
}

/**
 * Resolves a validated workbook ID to an absolute PDF path strictly confined
 * inside `<workspaceRoot>/private/workbooks` (never served by express.static).
 */
export function resolveSafeWorkbookDiskPath(
  workbookId: string,
  workspaceRootDir: string
): string | null {
  if (!isPublicOperatorWorkbookId(workbookId)) {
    return null;
  }
  const wb = getOperatorWorkbookById(workbookId);
  const rawFilename = wb.privateAssetFilename || '';
  const safeBasename = path.basename(rawFilename);
  if (!safeBasename || !safeBasename.toLowerCase().endsWith('.pdf')) {
    return null;
  }

  const privateDir = path.resolve(workspaceRootDir, 'private', 'workbooks');
  const resolved = path.resolve(privateDir, safeBasename);
  if (!resolved.startsWith(privateDir + path.sep)) {
    return null;
  }
  if (fs.existsSync(resolved)) {
    return resolved;
  }
  return null;
}

const PROTECTED_PDF_FILENAMES: Record<string, string> = {
  'washbizhub_business_plan_master_8209e540.pdf': 'business-plan-master',
  'washbizhub_startup_budget_calculator_9710fc56.pdf': 'startup-budget-calculator',
  'washbizhub_equipment_planning_worksheet_89e3b295.pdf': 'equipment-planning-worksheet',
  'washbizhub_equipment_planning_worksheet_1_89e3b295.pdf': 'equipment-planning-worksheet',
  'the_laundromat_doctrine_full_draft_312pp_7e20ba6e.pdf': 'doctrine-draft',
  'the_laundromat_doctrine_interior_6x9_312pp_d6c998bb.pdf': 'doctrine-edition',
  'the_laundromat_doctrine_interior_6x9_312pp_1_d6c998bb.pdf': 'doctrine-edition',
  'laundromat_doctrine_cover_hardcover_312pp_premiumcolor_f6a7a63b.pdf': 'doctrine-edition',
  'laundromat_doctrine_cover_hardcover_312pp_premiumcolor_1_f6a7a63b.pdf': 'doctrine-edition',
  'laundromat_doctrine_cover_paperback_312pp_standardcolor_11d7a4e0.pdf': 'doctrine-edition',
  'laundromat_doctrine_cover_paperback_312pp_standardcolor_1_11d7a4e0.pdf': 'doctrine-edition',
  // Confidential sample-deal packet (moved to private/sample-packet); old public URLs must 404
  'cim__1__662a0342.pdf': 'confidential-sample-packet',
  'lavanderia_2025__7__b9ff5fdc.pdf': 'confidential-sample-packet',
  'estimate_including_construction_5f39d7b4.pdf': 'confidential-sample-packet',
  'washbizhub_design_studio_product_blueprint_ad45dd51.pdf': 'internal-archive',
};

/**
 * Checks whether a static request path targets a paid workbook PDF or unpublished
 * book draft that must never be served directly without authorization.
 */
export function isProtectedPaidPdfRequestPath(
  reqPath: string
): { protected: true; lockedKey: string } | { protected: false } {
  let decoded = reqPath || '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep raw path if malformed URI sequence
  }
  const normalized = decoded.split('?')[0].replace(/\\/g, '/').toLowerCase();
  if (!normalized.endsWith('.pdf')) {
    return { protected: false };
  }
  const filename = path.posix.basename(normalized);
  const lockedKey = PROTECTED_PDF_FILENAMES[filename];
  if (lockedKey) {
    return { protected: true, lockedKey };
  }
  return { protected: false };
}

export function createPaidPdfGuardMiddleware(deps?: {
  verifyOptionalAdmin?: (req: Request) => Promise<{ isAdmin: boolean; email: string | null }>;
}) {
  void deps;
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const match = isProtectedPaidPdfRequestPath(req.path);
    if (!match.protected) {
      next();
      return;
    }

    // Paid PDFs live outside public/ and are never directly served via static URLs.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const acceptHeader = String(req.headers.accept || '').toLowerCase();
    if (acceptHeader.includes('application/json') && !acceptHeader.includes('text/html')) {
      res.status(404).json({ ok: false, error: 'Not found.' });
      return;
    }
    res.status(404).type('text/plain').send('Not Found');
  };
}

const checkAccessSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(160).optional(),
});

export const GENERIC_RECOVERY_RESPONSE = {
  ok: true,
  recoveryEmailDispatched: true,
  message:
    'If a paid template order or active WashBizHub subscription matches that email, we have emailed fresh 30-minute download links to your inbox.',
} as const;

export type SendTemplateRecoveryEmailFn = (params: {
  to: string;
  downloads: SignedTemplateDownloadItem[];
  expiresMinutes: number;
  appBaseUrl: string;
}) => Promise<void>;

export function createTemplatesRouter(deps: {
  verifyOptionalAdmin: (req: Request) => Promise<{ isAdmin: boolean; email: string | null }>;
  resolveAppBaseUrl: (req: Request) => string;
  workspaceRootDir: string;
  createStripe?: (secretKey: string) => StripeClientLike;
  sendRecoveryEmail?: SendTemplateRecoveryEmailFn;
}): Router {
  const router = express.Router();
  const makeStripe = deps.createStripe ?? createStripeClient;

  // 1. Verify a completed Stripe Checkout Session and return signed download links
  router.get('/verify-session', async (req: Request, res: Response) => {
    const sessionId = String(req.query.session_id || '').trim();
    if (!sessionId || !sessionId.startsWith('cs_') || sessionId.length > 200) {
      res.status(400).json({ ok: false, error: 'Provide a valid Stripe checkout session_id.' });
      return;
    }

    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secretKey) {
      res.status(503).json({
        ok: false,
        error: 'Stripe checkout verification is not configured on this server.',
      });
      return;
    }

    try {
      const stripe = makeStripe(secretKey);
      if (!stripe.checkout.sessions.retrieve) {
        res.status(503).json({ ok: false, error: 'Stripe session retrieval unavailable.' });
        return;
      }
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      // A 'complete' session can still be unpaid (async payment methods);
      // only an actually-paid session unlocks paid workbooks.
      const isPaid =
        session.payment_status === 'paid' ||
        session.payment_status === 'no_payment_required';

      if (!isPaid) {
        res.status(402).json({
          ok: false,
          error: 'Payment for this Stripe session has not been completed yet.',
        });
        return;
      }

      const paymentIntentId =
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id || '';
      if (paymentIntentId && stripe.charges?.list) {
        try {
          const charges = await stripe.charges.list({
            payment_intent: paymentIntentId,
            limit: 5,
          });
          const wasRefunded = (charges.data ?? []).some(
            (c) =>
              Boolean(c.refunded) ||
              (typeof c.amount_refunded === 'number' && c.amount_refunded > 0)
          );
          if (wasRefunded) {
            res.status(402).json({
              ok: false,
              refunded: true,
              error: 'This workbook order was refunded in Stripe. Download access has been closed.',
            });
            return;
          }
        } catch {
          // Non-fatal if charges.list is unavailable on a mock client
        }
      }

      const tierId = String(session.metadata?.tierId || '').trim();
      const unlockedWorkbookIds = resolveUnlockedWorkbookIdsForTier(tierId);
      if (unlockedWorkbookIds.length === 0) {
        res.status(404).json({
          ok: false,
          error: 'This Stripe order does not include operator PDF templates.',
        });
        return;
      }

      if (!isTemplateSigningConfigured()) {
        res.status(503).json({
          ok: false,
          error: 'Template download signing is not configured on this server.',
        });
        return;
      }
      const buyerEmail =
        session.metadata?.buyerEmail ||
        session.customer_details?.email ||
        session.customer_email ||
        '';
      const orderId = session.metadata?.orderId || session.client_reference_id || session.id;
      const appBaseUrl = deps.resolveAppBaseUrl(req);
      const downloads = buildSignedDownloadLinks({
        workbookIds: unlockedWorkbookIds,
        appBaseUrl,
        subjectEmail: buyerEmail || undefined,
        ttlSeconds: 60 * 60 * 24,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        orderId,
        tierId,
        accessSource: 'stripe_session',
        unlockedWorkbookIds,
        downloads,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to verify Stripe session.';
      console.error('[Templates verify-session FAIL]', message);
      res.status(400).json({ ok: false, error: 'Could not verify that Stripe checkout session.' });
    }
  });

  // 2. Check/recover template access:
  //    - Cryptographically verified Admin Bearer receives immediate signed links.
  //    - Unauthenticated email recovery NEVER returns download links in HTTP JSON;
  //      it emails short-lived (30-min) signed links if purchases exist and ALWAYS
  //      returns the identical response regardless of whether purchases were found.
  router.post('/check-access', async (req: Request, res: Response) => {
    const appBaseUrl = deps.resolveAppBaseUrl(req);
    const admin = await deps.verifyOptionalAdmin(req);
    if (admin.isAdmin) {
      if (!isTemplateSigningConfigured()) {
        res.status(503).json({
          ok: false,
          error: 'Template download signing is not configured on this server.',
        });
        return;
      }
      const downloads = buildSignedDownloadLinks({
        workbookIds: PUBLIC_WORKBOOK_IDS,
        appBaseUrl,
        subjectEmail: admin.email || undefined,
        ttlSeconds: 60 * 60 * 24,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        hasAccess: true,
        accessSource: 'admin',
        email: admin.email,
        unlockedWorkbookIds: [...PUBLIC_WORKBOOK_IDS],
        downloads,
      });
      return;
    }

    const parsed = checkAccessSchema.safeParse(req.body ?? {});
    if (!parsed.success || !parsed.data.email) {
      res.status(400).json({
        ok: false,
        error: 'Enter the email address used at Stripe checkout or on your WashBizHub Pro account.',
      });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();

    if (secretKey && deps.sendRecoveryEmail) {
      try {
        const stripe = makeStripe(secretKey);
        const unlocked = new Set<PublicOperatorWorkbookId>();

        const entitlement = await checkActiveProSubscriptionForEmail(stripe, email);
        if (entitlement.hasActivePro) {
          for (const id of PUBLIC_WORKBOOK_IDS) unlocked.add(id);
        }

        const customer = entitlement.customerId
          ? { id: entitlement.customerId }
          : await findExistingStripeCustomer(stripe, { email });

        if (customer?.id && stripe.checkout.sessions.list && unlocked.size < PUBLIC_WORKBOOK_IDS.length) {
          const listed = await stripe.checkout.sessions.list({
            customer: customer.id,
            limit: 30,
          });
          for (const session of listed.data) {
            if (session.payment_status !== 'paid') continue;
            const tierId = String(session.metadata?.tierId || '').trim();
            const ids = resolveUnlockedWorkbookIdsForTier(tierId);
            for (const id of ids) {
              unlocked.add(id);
            }
          }
        }

        const unlockedWorkbookIds = Array.from(unlocked);
        if (unlockedWorkbookIds.length > 0) {
          const expiresMinutes = 30;
          const downloads = buildSignedDownloadLinks({
            workbookIds: unlockedWorkbookIds,
            appBaseUrl,
            subjectEmail: email,
            ttlSeconds: expiresMinutes * 60,
          });
          await deps.sendRecoveryEmail({
            to: email,
            downloads,
            expiresMinutes,
            appBaseUrl,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to verify purchase access.';
        console.error('[Templates check-access background lookup FAIL]', message);
      }
    }

    // Always return the exact same response whether or not the email has purchases.
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...GENERIC_RECOVERY_RESPONSE });
  });

  // 3. Authenticated / HMAC-signed PDF download endpoint with strict path confinement
  router.get('/download/:workbookId', async (req: Request, res: Response) => {
    const workbookId = String(req.params.workbookId || '').trim();
    if (!isPublicOperatorWorkbookId(workbookId)) {
      res.status(404).json({ ok: false, error: 'Operator template not found.' });
      return;
    }

    const token = String(req.query.token || '').trim();
    let authorized = false;

    if (token) {
      const verified = verifySignedTemplateDownloadToken(token, workbookId);
      if (verified.valid) {
        authorized = true;
      }
    }

    if (!authorized) {
      const admin = await deps.verifyOptionalAdmin(req);
      if (admin.isAdmin) {
        authorized = true;
      }
    }

    if (!authorized) {
      res.status(403).json({
        ok: false,
        error:
          'A valid purchase download link, active Pro subscription, or admin session is required to download this workbook.',
      });
      return;
    }

    const diskPath = resolveSafeWorkbookDiskPath(workbookId, deps.workspaceRootDir);
    if (!diskPath) {
      res.status(404).json({ ok: false, error: 'Template PDF file is not available on disk.' });
      return;
    }

    const wb = getOperatorWorkbookById(workbookId);
    const disposition = req.query.preview === '1' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${wb.downloadFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(diskPath);
  });

  return router;
}
