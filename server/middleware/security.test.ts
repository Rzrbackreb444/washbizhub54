import assert from 'node:assert/strict';
import express from 'express';
import test from 'node:test';
import {
  buildContentSecurityPolicy,
  createGlobalRateLimitMiddleware,
  createSecurityHeadersMiddleware,
  isAllowedApiOrigin,
  isRateLimitedRequest,
} from './security.ts';
import { FirestoreRateAndQuotaStore } from '../services/firestoreRateAndQuotaStore.ts';

test('isRateLimitedRequest covers every POST /api/* route and paid external API GET routes while exempting Stripe webhook', () => {
  assert.equal(isRateLimitedRequest('POST', '/api/templates/check-access').limited, true);
  assert.equal(isRateLimitedRequest('POST', '/api/cleanbi/live-lookup').limited, true);
  assert.equal(isRateLimitedRequest('POST', '/api/marketplace/mandate').limited, true);
  assert.equal(isRateLimitedRequest('GET', '/api/underwriting/intel').limited, true);
  assert.equal(isRateLimitedRequest('GET', '/api/templates/verify-session').limited, true);
  assert.equal(isRateLimitedRequest('POST', '/api/stripe/webhook').limited, false);
  assert.equal(isRateLimitedRequest('POST', '/api/cron/run-automations').limited, false);
  assert.equal(isRateLimitedRequest('GET', '/api/cron/status').limited, false);
  assert.equal(isRateLimitedRequest('GET', '/pricing').limited, false);
});

test('security headers middleware sets CSP, HSTS, X-Content-Type-Options, X-Frame-Options, and Referrer-Policy', async () => {
  const app = express();
  const store = new FirestoreRateAndQuotaStore({ backend: null });
  app.use(createSecurityHeadersMiddleware({ isProduction: true }));
  app.use(createGlobalRateLimitMiddleware(store));
  app.get('/ping', (_req, res) => res.json({ ok: true }));
  app.post('/api/test-action', (_req, res) => res.json({ ok: true }));

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    const resp = await fetch(`${base}/ping`);
    assert.equal(resp.status, 200);
    assert.ok(resp.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.ok(resp.headers.get('content-security-policy')?.includes("frame-ancestors 'self'"));
    assert.equal(
      resp.headers.get('strict-transport-security'),
      'max-age=31536000; includeSubDomains'
    );
    assert.equal(resp.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(resp.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(resp.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    // Rate limit headers emitted on POST /api/*
    const postResp = await fetch(`${base}/api/test-action`, { method: 'POST' });
    assert.equal(postResp.status, 200);
    assert.ok(Number(postResp.headers.get('x-ratelimit-limit')) > 0);
  } finally {
    server.close();
  }
});

test('buildContentSecurityPolicy restricts frame-ancestors strictly to self in production and allows PWA workers & manifest', () => {
  const prodCsp = buildContentSecurityPolicy({ isProduction: true });
  assert.ok(prodCsp.includes("frame-ancestors 'self'"));
  assert.equal(prodCsp.includes('unsafe-eval'), false);
  assert.ok(prodCsp.includes("worker-src 'self' blob:"));
  assert.ok(prodCsp.includes("manifest-src 'self'"));
});

test('production CSP lets the SearchAtlas OTTO script load and reach its API, and nothing broader', () => {
  const csp = buildContentSecurityPolicy({ isProduction: true });
  const directive = (name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';
  const sources = (name: string) => directive(name).split(' ').filter((s) => s.includes('searchatlas'));
  assert.deepEqual(sources('script-src'), [
    'https://dashboard.searchatlas.com',
    'https://static-assets.searchatlas.com',
  ]);
  assert.deepEqual(sources('connect-src'), ['https://sa.searchatlas.com', 'https://ot.searchatlas.com']);
  assert.ok(!csp.includes('*.searchatlas.com'));
  // Production keeps inline and eval'd scripts blocked
  assert.ok(!directive('script-src').includes("'unsafe-inline'"));
  assert.ok(!directive('script-src').includes("'unsafe-eval'"));
});

test('API CORS allowlist permits WashBizHub origins with Vary: Origin, never returns *, and rejects untrusted cross-origin preflights', async () => {
  assert.equal(isAllowedApiOrigin('https://washbizhub.com'), true);
  assert.equal(isAllowedApiOrigin('https://www.washbizhub.com'), true);
  assert.equal(isAllowedApiOrigin('https://evil.example'), false);

  const app = express();
  app.use(createSecurityHeadersMiddleware({ isProduction: true }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    const allowed = await fetch(`${base}/api/health`, {
      headers: { Origin: 'https://washbizhub.com' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://washbizhub.com');
    assert.notEqual(allowed.headers.get('access-control-allow-origin'), '*');
    assert.ok(allowed.headers.get('vary')?.toLowerCase().includes('origin'));

    const blockedPreflight = await fetch(`${base}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(blockedPreflight.status, 403);
    assert.equal(blockedPreflight.headers.get('access-control-allow-origin'), null);
  } finally {
    server.close();
  }
});

test('createLocalRateLimiter enforces the cap, reports Retry-After, and stays bounded', async () => {
  const { createLocalRateLimiter } = await import('./security.ts');
  let now = 1_000_000;
  const limiter = createLocalRateLimiter({
    maxRequests: 2,
    windowMs: 60_000,
    maxBuckets: 3,
    nowMs: () => now,
  });
  assert.equal(limiter.check('a').allowed, true);
  assert.equal(limiter.check('a').allowed, true);
  const blocked = limiter.check('a');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0 && blocked.retryAfterSec <= 60);

  // Flood of distinct keys cannot grow the map past the cap.
  for (let i = 0; i < 50; i += 1) limiter.check(`ip-${i}`);
  assert.ok(limiter.size() <= 3);

  // Window expiry resets the bucket.
  now += 61_000;
  assert.equal(limiter.check('a').allowed, true);
  assert.equal(isRateLimitedRequest('GET', '/api/templates/download/business-plan-master').limited, true);
});
