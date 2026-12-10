/**
 * Express Router for Commercial Laundry Field Diagnostics AI Endpoints:
 *  - POST /api/diagnostics/photo   (scoped 6MB JSON body for compressed field photos)
 *  - POST /api/diagnostics/symptom (scoped 32KB JSON body for symptom triage)
 *
 * Security & Cost-Protection Enforcement:
 *  - Requires a verified Firebase Auth Bearer token (free sign-in; keeps bots from burning Gemini tokens).
 *  - Enforces persistent per-user daily AI cap (bypassed for verified Admins & active Stripe Pro subscribers)
 *    plus a hard global daily Gemini cap stored in Firestore (`CostGuardService`).
 *  - On /symptom 401/429 responses, still returns free deterministic catalog fault-code matches ($0 API cost).
 */

import express, { type Request, type Response, type Router } from 'express';
import {
  analyzeEquipmentPhotoWithGemini,
  analyzeSymptomWithGemini,
  matchCatalogErrorCodes,
  photoDiagnosisRequestSchema,
  symptomDiagnosisRequestSchema,
} from '../services/diagnosticsAiService.ts';
import type { CostGuardService } from '../services/costGuardService.ts';

export interface DiagnosticsVerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
}

export type VerifyUserFn = (
  req: Request
) => Promise<
  | { ok: true; user: DiagnosticsVerifiedUser }
  | { ok: false; status: number; error: string }
>;

export type VerifyAdminOptionalFn = (
  req: Request
) => Promise<{ isAdmin: boolean; email: string | null }>;

export interface DiagnosticsRouterDeps {
  verifyUser?: VerifyUserFn;
  resolveOptionalAdmin?: VerifyAdminOptionalFn;
  checkProSubscription?: (email: string) => Promise<boolean>;
  costGuard?: CostGuardService;
  analyzePhotoFn?: typeof analyzeEquipmentPhotoWithGemini;
  analyzeSymptomFn?: typeof analyzeSymptomWithGemini;
}

interface RateBucket {
  count: number;
  resetAtMs: number;
}

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 25;
const MAX_TRACKED_IPS = 2_000;

function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function formatDiagnosticsApiError(
  err: unknown,
  fallback: string
): { status: number; message: string; isBillingOrQuota: boolean } {
  const raw = err instanceof Error ? err.message : fallback;
  if (/GEMINI_API_KEY/i.test(raw)) {
    return { status: 503, message: raw, isBillingOrQuota: false };
  }
  if (/\b402\b|RESOURCE_EXHAUSTED|\b429\b|quota|prepayment credits/i.test(raw)) {
    return {
      status: 429,
      isBillingOrQuota: true,
      message:
        'AI diagnostics prepayment credits or quota are depleted on the attached Gemini API key. Add credits at ai.studio/projects or select an active billing-enabled key in Settings > Secrets.',
    };
  }
  if (/PERMISSION_DENIED|API_KEY_INVALID|\b403\b/i.test(raw)) {
    return {
      status: 503,
      isBillingOrQuota: false,
      message:
        'The server Gemini API key was rejected. Verify the active key in Settings > Secrets.',
    };
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return { status: 502, message: parsed.error.message.trim(), isBillingOrQuota: false };
    }
  } catch {
    // Plain string message
  }
  return { status: 502, message: raw || fallback, isBillingOrQuota: false };
}

export function createDiagnosticsRouter(deps: DiagnosticsRouterDeps = {}): Router {
  const router = express.Router();
  const ipBuckets = new Map<string, RateBucket>();
  const analyzePhoto = deps.analyzePhotoFn ?? analyzeEquipmentPhotoWithGemini;
  const analyzeSymptom = deps.analyzeSymptomFn ?? analyzeSymptomWithGemini;

  function checkDiagnosticsRateLimit(req: Request, res: Response): boolean {
    const now = Date.now();
    if (ipBuckets.size > MAX_TRACKED_IPS) {
      for (const [k, b] of ipBuckets.entries()) {
        if (b.resetAtMs <= now) ipBuckets.delete(k);
      }
    }

    const ip = extractClientIp(req);
    const existing = ipBuckets.get(ip);
    if (!existing || existing.resetAtMs <= now) {
      ipBuckets.set(ip, { count: 1, resetAtMs: now + RATE_WINDOW_MS });
      return true;
    }

    if (existing.count >= MAX_REQUESTS_PER_WINDOW) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: `AI diagnostics rate limit reached (${MAX_REQUESTS_PER_WINDOW} inspections per 15 min). Try again in ${Math.ceil(retryAfterSec / 60)} min.`,
      });
      return false;
    }

    existing.count += 1;
    return true;
  }

  async function enforceAuthAndCostCap(
    req: Request,
    res: Response,
    fallbackCatalogMatches?: ReturnType<typeof matchCatalogErrorCodes>
  ): Promise<
    | {
        ok: true;
        quota: {
          usedToday: number;
          dailyLimit: number | null;
          remainingToday: number | null;
          unlimited: boolean;
        } | null;
      }
    | { ok: false }
  > {
    if (!deps.verifyUser) {
      return { ok: true, quota: null };
    }

    const authResult = await deps.verifyUser(req);
    if (!authResult.ok) {
      res.status(401).json({
        ok: false,
        requiresAuth: true,
        error:
          'Sign in with Google (free) to run live AI diagnostics. The searchable fault-code catalog below remains 100% free without sign-in.',
        ...(fallbackCatalogMatches ? { matchedCatalogCodes: fallbackCatalogMatches } : {}),
      });
      return { ok: false };
    }

    const { user } = authResult;
    const adminSession = deps.resolveOptionalAdmin
      ? await deps.resolveOptionalAdmin(req)
      : { isAdmin: false, email: null };
    let isPro = false;
    if (!adminSession.isAdmin && deps.checkProSubscription && user.email) {
      try {
        isPro = await deps.checkProSubscription(user.email);
      } catch {
        isPro = false;
      }
    }

    const unlimited = adminSession.isAdmin || isPro;

    if (!deps.costGuard) {
      return {
        ok: true,
        quota: { usedToday: 0, dailyLimit: null, remainingToday: null, unlimited },
      };
    }

    const cap = await deps.costGuard.consumeDailyGeminiDiagnostics({
      uid: user.uid,
      bypassUserCap: unlimited,
    });

    if (!cap.allowed) {
      res.setHeader('Retry-After', String(cap.retryAfterSec));
      const message =
        cap.reason === 'user_daily_cap'
          ? `You've used all ${cap.dailyLimit} free daily AI diagnostic inspections. Daily allowance resets at midnight UTC, or upgrade to Pro for unlimited AI diagnostics.`
          : `Platform daily AI diagnostics safety cap (${cap.dailyLimit}/day) has been reached to protect operating costs. Resets at midnight UTC — use the free fault-code library below in the meantime.`;
      res.status(429).json({
        ok: false,
        capReached: cap.reason === 'user_daily_cap' ? 'user' : 'global',
        usedToday: cap.usedToday,
        dailyLimit: cap.dailyLimit,
        error: message,
        ...(fallbackCatalogMatches ? { matchedCatalogCodes: fallbackCatalogMatches } : {}),
      });
      return { ok: false };
    }

    return {
      ok: true,
      quota: {
        usedToday: cap.userUsedToday,
        dailyLimit: cap.userLimit,
        remainingToday: cap.remainingToday,
        unlimited,
      },
    };
  }

  router.post(
    '/photo',
    express.json({ limit: '6mb' }),
    async (req: Request, res: Response) => {
      if (!checkDiagnosticsRateLimit(req, res)) return;

      const parsed = photoDiagnosisRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message || 'Invalid photo upload payload.';
        res.status(400).json({ ok: false, error: firstIssue });
        return;
      }

      const gate = await enforceAuthAndCostCap(req, res);
      if (!gate.ok) return;

      try {
        const diagnosis = await analyzePhoto(parsed.data);
        res.status(200).json({ ok: true, diagnosis, quota: gate.quota });
      } catch (err) {
        const formatted = formatDiagnosticsApiError(
          err,
          'Equipment photo analysis failed unexpectedly.'
        );
        if (formatted.isBillingOrQuota) {
          console.warn('[Diagnostics Photo AI Quota/Billing]', formatted.message);
        } else {
          console.error('[Diagnostics Photo AI Error]', formatted.message);
        }
        res.status(formatted.status).json({
          ok: false,
          error: formatted.message,
          billingDepleted: formatted.isBillingOrQuota,
        });
      }
    }
  );

  router.post(
    '/symptom',
    express.json({ limit: '32kb' }),
    async (req: Request, res: Response) => {
      if (!checkDiagnosticsRateLimit(req, res)) return;

      const parsed = symptomDiagnosisRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message || 'Invalid symptom diagnosis payload.';
        res.status(400).json({ ok: false, error: firstIssue });
        return;
      }

      const fallbackMatches = matchCatalogErrorCodes({
        brand: parsed.data.manufacturer ?? null,
        queryText: parsed.data.symptom,
        limit: 5,
      });

      const gate = await enforceAuthAndCostCap(req, res, fallbackMatches);
      if (!gate.ok) return;

      try {
        const diagnosis = await analyzeSymptom(parsed.data);
        res.status(200).json({ ok: true, diagnosis, quota: gate.quota });
      } catch (err) {
        const formatted = formatDiagnosticsApiError(
          err,
          'Symptom diagnosis failed unexpectedly.'
        );
        if (formatted.isBillingOrQuota) {
          console.warn('[Diagnostics Symptom AI Quota/Billing]', formatted.message);
        } else {
          console.error('[Diagnostics Symptom AI Error]', formatted.message);
        }
        res.status(formatted.status).json({
          ok: false,
          error: formatted.message,
          billingDepleted: formatted.isBillingOrQuota,
          matchedCatalogCodes: fallbackMatches,
        });
      }
    }
  );

  return router;
}
