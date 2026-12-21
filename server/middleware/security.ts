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

    next();
  };
}

const PAID_API_GET_PREFIXES = [
  '/api/underwriting/',
  '/api/intel/',
  '/api/cleanbi/',
  '/api/templates/verify-session',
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
