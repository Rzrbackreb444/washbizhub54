import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  EXCEL_VAULT_DELIVERY_FILENAMES,
  EXCEL_VAULT_FREE_SKU,
  getExcelDeliveryFilename,
  getExcelWorkbookBySku,
  isExcelVaultWorkbookSku,
  resolveExcelVaultDeliverySkus,
  resolveExcelVaultPurchaseFromPaymentLinkId,
} from '../../src/config/excel-vault-catalog.ts';
import {
  createStripeClient,
  findExistingStripeCustomer,
  type StripeClientLike,
} from '../stripe-billing.ts';
import {
  isTemplateSigningConfigured,
  resolveTemplateDownloadSecret,
} from './templates.ts';

/**
 * Excel Vault delivery for Stripe Payment Link purchases.
 *
 * Payment Link checkouts carry no WashBizHub metadata — the only SKU
 * signal is `session.payment_link`, resolved through the catalog's
 * resolveExcelVaultPurchaseFromPaymentLinkId. Delivery mirrors the
 * operator-PDF model in server/routes/templates.ts:
 *
 *  1. GET  /api/excel-vault/verify-session?session_id=cs_...
 *     The buyer returns from Stripe (Payment Link after-payment redirect
 *     to /templates with the session id), the server verifies the session
 *     is paid and non-refunded, and returns HMAC-signed download links
 *     (24h) for every file the purchase includes — bundles expand to all
 *     constituent workbooks.
 *  2. POST /api/excel-vault/check-access { email }
 *     Email recovery: finds the Stripe customer for the email, scans
 *     their paid Payment Link sessions, and EMAILS fresh 30-minute signed
 *     links. The HTTP response is identical whether or not purchases
 *     were found. Verified admins get links immediately in the response.
 *  3. GET  /api/excel-vault/download/:sku?token=...
 *     Serves the .xlsx from private/workbooks/ (never statically served)
 *     when the token verifies for that SKU, or the requester is an
 *     admin. The one free SKU (CLEANBI scorecard .xlsx) needs no token.
 *
 * The Stripe webhook intentionally grants nothing for these purchases
 * (see stripe-billing.ts): fulfillment happens here, at return/recovery
 * time, so an Excel purchase can never be misread as a CLEANBI credit
 * pack.
 */

export interface SignedExcelDownloadPayload {
  sku: string;
  expiresAtEpochSec: number;
  subjectEmail?: string;
}

export function createSignedExcelDownloadToken(params: {
  sku: string;
  ttlSeconds?: number;
  subjectEmail?: string;
  secretOverride?: string;
  nowMs?: number;
}): string {
  if (!isExcelVaultWorkbookSku(params.sku)) {
    throw new Error(`Unknown Excel Vault SKU: ${params.sku}`);
  }
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const ttlSec = Math.max(60, Math.min(60 * 60 * 24 * 60, Math.round(params.ttlSeconds ?? 86400)));
  const compact: { f: string; e: number; s?: string } = {
    f: params.sku,
    e: nowSec + ttlSec,
  };
  if (params.subjectEmail?.trim()) {
    compact.s = params.subjectEmail.trim().toLowerCase().slice(0, 160);
  }
  const secret = resolveTemplateDownloadSecret(params.secretOverride);
  if (!secret) {
    throw new Error(
      'Excel Vault download signing is not configured (set TEMPLATE_DOWNLOAD_SECRET).'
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

export function verifySignedExcelDownloadToken(
  token: string,
  expectedSku: string,
  options?: { secretOverride?: string; nowMs?: number }
):
  | { valid: true; payload: SignedExcelDownloadPayload }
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

  const secret = resolveTemplateDownloadSecret(options?.secretOverride);
  if (!secret) {
    return { valid: false, error: 'Excel Vault download signing is not configured.' };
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
      f?: unknown;
      e?: unknown;
      s?: unknown;
    };
    if (typeof parsed.f !== 'string' || !isExcelVaultWorkbookSku(parsed.f)) {
      return { valid: false, error: 'Token file ID is invalid.' };
    }
    if (parsed.f !== expectedSku) {
      return { valid: false, error: 'Download token does not match requested file.' };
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
        sku: parsed.f,
        expiresAtEpochSec: parsed.e,
        subjectEmail: typeof parsed.s === 'string' ? parsed.s : undefined,
      },
    };
  } catch {
    return { valid: false, error: 'Unable to parse download token.' };
  }
}

export interface SignedExcelDownloadItem {
  sku: string;
  title: string;
  filename: string;
  downloadUrl: string;
}

export function buildSignedExcelDownloadLinks(params: {
  skus: readonly string[];
  appBaseUrl: string;
  subjectEmail?: string;
  ttlSeconds?: number;
  secretOverride?: string;
}): SignedExcelDownloadItem[] {
  const base = params.appBaseUrl.replace(/\/+$/, '');
  const uniqueSkus = Array.from(new Set(params.skus)).filter(isExcelVaultWorkbookSku);
  return uniqueSkus.map((sku) => {
    const wb = getExcelWorkbookBySku(sku)!;
    const token = createSignedExcelDownloadToken({
      sku,
      subjectEmail: params.subjectEmail,
      ttlSeconds: params.ttlSeconds ?? 86400,
      secretOverride: params.secretOverride,
    });
    return {
      sku,
      title: wb.title,
      filename: getExcelDeliveryFilename(sku)!,
      downloadUrl: `${base}/api/excel-vault/download/${encodeURIComponent(sku)}?token=${encodeURIComponent(token)}`,
    };
  });
}

/**
 * Resolves a validated Excel SKU to an absolute .xlsx path strictly
 * confined inside `<workspaceRoot>/private/workbooks`.
 */
export function resolveSafeExcelDiskPath(
  sku: string,
  workspaceRootDir: string
): string | null {
  if (!isExcelVaultWorkbookSku(sku)) {
    return null;
  }
  const rawFilename = getExcelDeliveryFilename(sku) || '';
  const safeBasename = path.basename(rawFilename);
  if (!safeBasename || !safeBasename.toLowerCase().endsWith('.xlsx')) {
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

const checkAccessSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(160).optional(),
});

export const GENERIC_EXCEL_RECOVERY_RESPONSE = {
  ok: true,
  recoveryEmailDispatched: true,
  message:
    'If an Excel Vault order matches that email, we have emailed fresh 30-minute download links to your inbox.',
} as const;

export type SendExcelRecoveryEmailFn = (params: {
  to: string;
  downloads: SignedExcelDownloadItem[];
  expiresMinutes: number;
  appBaseUrl: string;
}) => Promise<void>;

const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function createExcelVaultRouter(deps: {
  verifyOptionalAdmin: (req: Request) => Promise<{ isAdmin: boolean; email: string | null }>;
  resolveAppBaseUrl: (req: Request) => string;
  workspaceRootDir: string;
  createStripe?: (secretKey: string) => StripeClientLike;
  sendRecoveryEmail?: SendExcelRecoveryEmailFn;
}): Router {
  const router = express.Router();
  const makeStripe = deps.createStripe ?? createStripeClient;

  async function sessionWasRefunded(
    stripe: StripeClientLike,
    session: { payment_intent?: unknown }
  ): Promise<boolean> {
    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : (session.payment_intent as { id?: string } | null)?.id || '';
    if (!paymentIntentId || !stripe.charges?.list) return false;
    try {
      const charges = await stripe.charges.list({
        payment_intent: paymentIntentId,
        limit: 5,
      });
      return (charges.data ?? []).some(
        (c) =>
          Boolean(c.refunded) ||
          (typeof c.amount_refunded === 'number' && c.amount_refunded > 0)
      );
    } catch {
      return false;
    }
  }

  // 1. Verify a completed Stripe Payment Link checkout session and return
  //    signed download links for everything the purchase includes.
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

      const purchase = resolveExcelVaultPurchaseFromPaymentLinkId(
        typeof session.payment_link === 'string' ? session.payment_link : null
      );
      if (!purchase) {
        res.status(404).json({
          ok: false,
          error: 'This Stripe order does not include Excel Vault workbooks.',
        });
        return;
      }

      if (await sessionWasRefunded(stripe, session)) {
        res.status(402).json({
          ok: false,
          refunded: true,
          error: 'This Excel Vault order was refunded in Stripe. Download access has been closed.',
        });
        return;
      }

      if (!isTemplateSigningConfigured()) {
        res.status(503).json({
          ok: false,
          error: 'Excel Vault download signing is not configured on this server.',
        });
        return;
      }

      const deliverySkus = resolveExcelVaultDeliverySkus(purchase);
      const buyerEmail =
        session.customer_details?.email || session.customer_email || '';
      const appBaseUrl = deps.resolveAppBaseUrl(req);
      const downloads = buildSignedExcelDownloadLinks({
        skus: deliverySkus,
        appBaseUrl,
        subjectEmail: buyerEmail || undefined,
        ttlSeconds: 60 * 60 * 24,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        orderId: session.id,
        purchase,
        unlockedSkus: deliverySkus,
        downloads,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to verify Stripe session.';
      console.error('[ExcelVault verify-session FAIL]', message);
      res.status(400).json({ ok: false, error: 'Could not verify that Stripe checkout session.' });
    }
  });

  // 2. Check/recover Excel Vault access by email. Unauthenticated recovery
  //    NEVER returns links in the HTTP response — it emails short-lived
  //    signed links and always answers identically. Verified admins get
  //    immediate links for every file.
  router.post('/check-access', async (req: Request, res: Response) => {
    const appBaseUrl = deps.resolveAppBaseUrl(req);
    const admin = await deps.verifyOptionalAdmin(req);
    if (admin.isAdmin) {
      if (!isTemplateSigningConfigured()) {
        res.status(503).json({
          ok: false,
          error: 'Excel Vault download signing is not configured on this server.',
        });
        return;
      }
      const allSkus = Object.keys(EXCEL_VAULT_DELIVERY_FILENAMES);
      const downloads = buildSignedExcelDownloadLinks({
        skus: allSkus,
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
        unlockedSkus: allSkus,
        downloads,
      });
      return;
    }

    const parsed = checkAccessSchema.safeParse(req.body ?? {});
    if (!parsed.success || !parsed.data.email) {
      res.status(400).json({
        ok: false,
        error: 'Enter the email address used at Stripe checkout.',
      });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();

    if (secretKey && deps.sendRecoveryEmail) {
      try {
        const stripe = makeStripe(secretKey);
        const unlocked = new Set<string>();
        const customer = await findExistingStripeCustomer(stripe, { email });
        if (customer?.id && stripe.checkout.sessions.list) {
          const listed = await stripe.checkout.sessions.list({
            customer: customer.id,
            limit: 100,
          });
          for (const session of listed.data) {
            if (session.payment_status !== 'paid') continue;
            const purchase = resolveExcelVaultPurchaseFromPaymentLinkId(
              typeof session.payment_link === 'string' ? session.payment_link : null
            );
            if (!purchase) continue;
            for (const sku of resolveExcelVaultDeliverySkus(purchase)) {
              unlocked.add(sku);
            }
          }
        }

        const unlockedSkus = Array.from(unlocked);
        if (unlockedSkus.length > 0) {
          const expiresMinutes = 30;
          const downloads = buildSignedExcelDownloadLinks({
            skus: unlockedSkus,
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
        console.error('[ExcelVault check-access background lookup FAIL]', message);
      }
    }

    // Always return the exact same response whether or not the email has purchases.
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...GENERIC_EXCEL_RECOVERY_RESPONSE });
  });

  // 3. Signed download endpoint. The free scorecard .xlsx is open; every
  //    paid file requires a valid signed token or an admin session.
  router.get('/download/:sku', async (req: Request, res: Response) => {
    const sku = String(req.params.sku || '').trim();
    if (!isExcelVaultWorkbookSku(sku)) {
      res.status(404).json({ ok: false, error: 'Excel workbook not found.' });
      return;
    }

    let authorized = sku === EXCEL_VAULT_FREE_SKU;
    if (!authorized) {
      const token = String(req.query.token || '').trim();
      if (token) {
        const verified = verifySignedExcelDownloadToken(token, sku);
        if (verified.valid) {
          authorized = true;
        }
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
          'A valid purchase download link or admin session is required to download this workbook. Recover a fresh link on /templates with your checkout email.',
      });
      return;
    }

    const diskPath = resolveSafeExcelDiskPath(sku, deps.workspaceRootDir);
    if (!diskPath) {
      res.status(404).json({ ok: false, error: 'Excel workbook file is not available on disk.' });
      return;
    }

    const filename = getExcelDeliveryFilename(sku)!;
    res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(diskPath);
  });

  return router;
}
