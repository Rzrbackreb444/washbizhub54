/**
 * Production HTTP security headers and persistent rate-limiting middleware.
 *
 * Enforces:
 *  - Content-Security-Policy (tailored for Google Maps, Firebase, Stripe, and video embeds)
 *  - Strict-Transport-Security (HSTS, 1 year + includeSubDomains)
 *  - X-Content-Type-Options: nosniff
 *  - X-Frame-Options: SAMEORIGIN (preserved in production & direct HTTP requests)
 *  - Referrer-Policy: strict-origin-when-cross-origin
 *  - Permissions-Policy
 *  - Persistent rate limiting on every POST route and every route calling a paid outside API
 */

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { FirestoreRateAndQuotaStore } from '../services/firestoreRateAndQuotaStore.ts';

export function buildContentSecurityPolicy(options?: { isProduction?: boolean }): string {
  const isProd = options?.isProduction ?? process.env.NODE_ENV === 'production';
  const frameAncestors = isProd
    ? "frame-ancestors 'self'"
    : "frame-ancestors 'self' https://aistudio.google.com https://*.googleusercontent.com";

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    frameAncestors,
    // React + Vite runtime + Google Maps / Firebase Auth & Analytics / Stripe JS + SearchAtlas OTTO.
    // dashboard.searchatlas.com 302-redirects the script (and its analytics bundle) to
    // static-assets.searchatlas.com, and browsers check the redirect target against script-src.
    `script-src 'self' ${isProd ? '' : "'unsafe-inline' 'unsafe-eval' "}https://maps.googleapis.com https://maps.gstatic.com https://js.stripe.com https://apis.google.com https://www.gstatic.com https://www.googletagmanager.com https://dashboard.searchatlas.com https://static-assets.searchatlas.com`.replace(
      /\s+/g,
      ' '
    ),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com https://*.ggpht.com https://*.googleusercontent.com https://firebasestorage.googleapis.com https://www.googletagmanager.com https://www.google-analytics.com https://*.media-amazon.com https://*.ssl-images-amazon.com https://*.images-amazon.com",
    "media-src 'self' blob: https:",
    `connect-src 'self' ${isProd ? '' : 'ws://localhost:* '}https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com https://firestore.googleapis.com https://api.stripe.com https://maps.googleapis.com https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.google.com https://sa.searchatlas.com https://ot.searchatlas.com`.replace(
      /\s+/g,
      ' '
    ),
    "frame-src 'self' https://js.stripe.com https://checkout.stripe.com https://hooks.stripe.com https://*.firebaseapp.com https://accounts.google.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self' https://checkout.stripe.com https://buy.stripe.com",
  ];

  return directives.join('; ');
}

const DEFAULT_ALLOWED_API_ORIGINS = [
  'https://washbizhub.com',
  'https://www.washbizhub.com',
  'https://app.washbizhub.com',
  'https://aistudio.google.com',
];

export function isAllowedApiOrigin(
  origin: string | undefined,
  options?: { isProduction?: boolean; host?: string; appUrl?: string }
): boolean {
  if (!origin) return true;
  const trimmed = origin.trim();
  if (!trimmed) return true;
  const isProd = options?.isProduction ?? process.env.NODE_ENV === 'production';

  try {
    const parsed = new URL(trimmed);
    if (options?.host && parsed.host.toLowerCase() === options.host.toLowerCase()) {
      return true;
    }
    const configuredAppUrl = options?.appUrl ?? process.env.APP_URL;
    if (configuredAppUrl) {
      try {
        if (parsed.origin === new URL(configuredAppUrl).origin) return true;
      } catch {
        // Ignore malformed APP_URL
      }
    }
    if (DEFAULT_ALLOWED_API_ORIGINS.includes(parsed.origin)) {
      return true;
    }
    if (parsed.protocol === 'https:' && (parsed.hostname.endsWith('.washbizhub.com') || parsed.hostname.endsWith('.googleusercontent.com') || parsed.hostname.endsWith('.run.app'))) {
      return true;
    }
    if (!isProd && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function createSecurityHeadersMiddleware(options?: { isProduction?: boolean }) {
  const isProd = options?.isProduction ?? process.env.NODE_ENV === 'production';
  const cspHeader = buildContentSecurityPolicy({ isProduction: isProd });

  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Content-Security-Policy', cspHeader);
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self)');

    // Always emit X-Frame-Options: SAMEORIGIN in production and for non-iframe requests;
    // in local AI Studio dev preview iframes, defer to CSP frame-ancestors so the preview renders cleanly.
    const isDevIframePreview = !isProd && String(req.headers['sec-fetch-dest'] || '').toLowerCase() === 'iframe';
    if (!isDevIframePreview) {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    }

    // Strict allowlisted CORS for /api/* (never wildcard '*')
    if (req.path.startsWith('/api/')) {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      res.setHeader('Vary', 'Origin');
      if (origin) {
        const allowed = isAllowedApiOrigin(origin, {
          isProduction: isProd,
          host: typeof req.headers.host === 'string' ? req.headers.host : undefined,
        });
        if (allowed) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
          res.setHeader('Access-Control-Allow-Credentials', 'true');
        } else if (
          req.method.toUpperCase() === 'OPTIONS' ||
          ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())
        ) {
          res.status(403).json({ ok: false, error: 'Cross-origin request blocked by CORS policy.' });
          return;
        }
      }
      if (req.method.toUpperCase() === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }

    next();
  };
}

const PAID_API_GET_PREFIXES = [
  '/api/underwriting/',
  '/api/intel/',
  '/api/cleanbi/',
  '/api/templates/verify-session',
  '/api/templates/download',
  '/api/credits/',
  '/api/broker/',
];

export function isRateLimitedRequest(method: string, path: string): {
  limited: boolean;
  scope: string;
  limit: number;
  windowMs: number;
} {
  const upper = method.toUpperCase();
  const normalizedPath = path.split('?')[0];

  // Stripe webhooks are authenticated via cryptographic signature + replay/idempotency checks
  if (normalizedPath === '/api/stripe/webhook') {
    return { limited: false, scope: 'webhook', limit: 1000, windowMs: 60_000 };
  }

  // Cron automation endpoints enforce X-Cron-Secret / admin Bearer token + overlap lock
  if (normalizedPath.startsWith('/api/cron/')) {
    return { limited: false, scope: 'cron', limit: 120, windowMs: 60_000 };
  }

  // Tighter limits for expensive external AI / Maps / Stripe / Email POST routes
  if (upper === 'POST' && normalizedPath.startsWith('/api/')) {
    if (
      normalizedPath.includes('/generate') ||
      normalizedPath.includes('/strategist') ||
      normalizedPath.includes('/dossier') ||
      normalizedPath.includes('/cleanbi/live-lookup') ||
      normalizedPath.includes('/templates/check-access')
    ) {
      return { limited: true, scope: `post_heavy:${normalizedPath}`, limit: 25, windowMs: 15 * 60 * 1000 };
    }
    return { limited: true, scope: `post_api:${normalizedPath}`, limit: 45, windowMs: 15 * 60 * 1000 };
  }

  // Paid external API GET routes (Census, EIA, Maps, Stripe session lookup, Credit balance)
  if (upper === 'GET' && PAID_API_GET_PREFIXES.some((prefix) => normalizedPath.startsWith(prefix))) {
    return { limited: true, scope: `get_paid:${normalizedPath}`, limit: 90, windowMs: 15 * 60 * 1000 };
  }

  return { limited: false, scope: 'none', limit: 0, windowMs: 0 };
}

function hashClientIp(req: Request): string {
  const forwarded = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  const rawIp = forwarded || req.ip || req.socket.remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(`wbh-rl:${rawIp}`).digest('hex').slice(0, 32);
}

export function createGlobalRateLimitMiddleware(store: FirestoreRateAndQuotaStore) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const policy = isRateLimitedRequest(req.method, req.path);
    if (!policy.limited) {
      next();
      return;
    }

    const ipHash = hashClientIp(req);
    const result = await store.checkRateLimit({
      scope: policy.scope,
      identifier: ipHash,
      limit: policy.limit,
      windowMs: policy.windowMs,
    });

    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, result.limit - result.count)));

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a few minutes and try again.',
      });
      return;
    }

    next();
  };
}

/**
 * Bounded in-memory per-key rate limiter for public conversion endpoints.
 * Defense-in-depth alongside the persistent global limiter: expired buckets
 * are evicted and the map is hard-capped so spoofed-IP floods cannot grow
 * process memory without bound.
 */
export interface LocalRateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export function createLocalRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  maxBuckets?: number;
  nowMs?: () => number;
}): { check: (key: string) => LocalRateLimitResult; size: () => number } {
  const maxBuckets = options.maxBuckets ?? 10_000;
  const nowMs = options.nowMs ?? (() => Date.now());
  const buckets = new Map<string, { count: number; resetAt: number }>();

  function evict(now: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
    // Still full of live buckets: drop oldest-inserted entries.
    while (buckets.size >= maxBuckets) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  }

  return {
    check(key: string): LocalRateLimitResult {
      const now = nowMs();
      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= now) {
        if (buckets.size >= maxBuckets) evict(now);
        buckets.set(key, { count: 1, resetAt: now + options.windowMs });
        return { allowed: true, retryAfterSec: 0 };
      }
      if (existing.count >= options.maxRequests) {
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        };
      }
      existing.count += 1;
      return { allowed: true, retryAfterSec: 0 };
    },
    size: () => buckets.size,
  };
}
