import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  createValuationAccessRouter,
  FREE_DAILY_VALUATION_RUNS,
  NICK_ADVISOR_CONTACT,
  type ValuationLeadSignal,
} from './valuationAccess.ts';

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function withServer(
  run: (baseUrl: string, logged: ValuationLeadSignal[]) => Promise<void>
) {
  const logged: ValuationLeadSignal[] = [];
  const app = express();
  app.use(express.json());
  app.use(
    '/api/bov',
    createValuationAccessRouter({
      onLeadLogged: (sig) => logged.push(sig),
      verifyAdmin: async (req) => ({
        isAdmin: req.headers.authorization === 'Bearer test-admin-secret',
        email: req.headers.authorization === 'Bearer test-admin-secret' ? 'nick@washbizhub.com' : null,
      }),
    })
  );
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await run(`http://127.0.0.1:${port}`, logged);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('Valuation access: 3 free runs + same-store re-edits do not burn runs + 4th automatic grace run + 5th quota gate + email unlock', async () => {
  await withServer(async (baseUrl, logged) => {
    const postRun = async (address: string, ip = '203.0.113.42') => {
      const res = await fetch(`${baseUrl}/api/bov/track-run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': BROWSER_UA,
          'X-Forwarded-For': ip,
        },
        body: JSON.stringify({
          address,
          source: 'calculator',
          dealStructure: 'business_only',
          annualGrossRevenue: 115_000,
          sellerReportedSde: 24_000,
          annualRent: 28_800,
          asIsTarget: 103_000,
          impliedMultiple: 4.3,
          cleanbiGrade: 'A',
          confidencePct: 68,
          fingerprintHash: 'fp_test_123',
        }),
      });
      return { status: res.status, body: await res.json() };
    };

    // Runs 1, 2, 3 -> free
    const r1 = await postRun('1306 Ocean Ave, San Francisco, CA');
    assert.equal(r1.status, 200);
    assert.equal(r1.body.allowed, true);
    assert.equal(r1.body.status, 'free');
    assert.equal(r1.body.usedRuns, 1);

    // Editing the SAME store does NOT burn another free run
    const r1Edit = await postRun('1306 Ocean Ave, San Francisco, CA');
    assert.equal(r1Edit.body.sameStoreReedit, true);
    assert.equal(r1Edit.body.usedRuns, 1);

    const r2 = await postRun('500 Main St, Austin, TX');
    assert.equal(r2.body.status, 'free');
    assert.equal(r2.body.usedRuns, 2);

    const r3 = await postRun('900 Oak Blvd, Denver, CO');
    assert.equal(r3.body.status, 'free');
    assert.equal(r3.body.usedRuns, FREE_DAILY_VALUATION_RUNS);

    // Run 4 -> automatic grace run (seller is NEVER cut off mid-valuation!)
    const r4 = await postRun('1200 Pine St, Seattle, WA');
    assert.equal(r4.body.allowed, true);
    assert.equal(r4.body.status, 'grace');
    assert.match(String(r4.body.notice), /grace run/i);

    // Run 5 -> quota reached with email capture + Nick advisor CTA
    const r5 = await postRun('450 Market St, San Diego, CA');
    assert.equal(r5.body.allowed, false);
    assert.equal(r5.body.status, 'quota_reached');
    assert.equal(r5.body.emailCaptureAvailable, true);
    assert.equal(r5.body.nickContact.email, NICK_ADVISOR_CONTACT.email);

    // Lead signals logged on server with hashed & masked IP (never raw IP!)
    assert.ok(logged.length >= 5);
    assert.equal(logged[0].maskedIp, '203.0.113.***');
    assert.ok(logged[0].ipHash.length === 32);

    // Unlock via email grants bonus runs
    const unlockRes = await fetch(`${baseUrl}/api/bov/unlock-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_UA,
        'X-Forwarded-For': '203.0.113.42',
      },
      body: JSON.stringify({
        email: 'seller@example.com',
        name: 'Kacie',
        address: '450 Market St, San Diego, CA',
        asIsTarget: 103_000,
      }),
    });
    assert.equal(unlockRes.status, 200);
    const unlockBody = await unlockRes.json();
    assert.equal(unlockBody.unlocked, true);

    // Run 5 now succeeds under email_unlocked!
    const r5AfterUnlock = await postRun('450 Market St, San Diego, CA');
    assert.equal(r5AfterUnlock.body.allowed, true);
    assert.equal(r5AfterUnlock.body.status, 'email_unlocked');
  });
});

test('Valuation access: blocks obvious bots with 403 and protects admin lead endpoint', async () => {
  await withServer(async (baseUrl) => {
    const botRes = await fetch(`${baseUrl}/api/bov/track-run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'python-requests/2.31.0',
      },
      body: JSON.stringify({
        address: '1306 Ocean Ave, San Francisco, CA',
        annualGrossRevenue: 115_000,
        sellerReportedSde: 24_000,
        asIsTarget: 103_000,
      }),
    });
    assert.equal(botRes.status, 403);

    // Admin lead signals endpoint rejects unauthenticated callers
    const unauthAdmin = await fetch(`${baseUrl}/api/bov/admin/lead-signals`, {
      headers: { 'User-Agent': BROWSER_UA },
    });
    assert.equal(unauthAdmin.status, 403);

    // Authorized admin gets lead signals
    const authAdmin = await fetch(`${baseUrl}/api/bov/admin/lead-signals`, {
      headers: {
        'User-Agent': BROWSER_UA,
        Authorization: 'Bearer test-admin-secret',
      },
    });
    assert.equal(authAdmin.status, 200);
    const body = await authAdmin.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.leads));
  });
});
