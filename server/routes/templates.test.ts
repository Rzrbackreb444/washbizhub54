import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  buildSignedDownloadLinks,
  createSignedTemplateDownloadToken,
  isProtectedPaidPdfRequestPath,
  resolveSafeWorkbookDiskPath,
  verifySignedTemplateDownloadToken,
} from './templates.ts';

const TEST_SECRET = 'wbh-unit-test-hmac-secret-2026';

test('signed template download tokens verify validly and reject tampering, wrong workbook, or expiration', () => {
  const nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);
  const token = createSignedTemplateDownloadToken({
    workbookId: 'business-plan-master',
    subjectEmail: 'Buyer@Example.com',
    ttlSeconds: 3600,
    secretOverride: TEST_SECRET,
    nowMs,
  });

  // Valid token within TTL
  const ok = verifySignedTemplateDownloadToken(token, 'business-plan-master', {
    secretOverride: TEST_SECRET,
    nowMs: nowMs + 60_000,
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.payload.workbookId, 'business-plan-master');
    assert.equal(ok.payload.subjectEmail, 'buyer@example.com');
  }

  // Wrong workbook binding must fail
  const wrongBook = verifySignedTemplateDownloadToken(token, 'startup-budget-calculator', {
    secretOverride: TEST_SECRET,
    nowMs: nowMs + 60_000,
  });
  assert.equal(wrongBook.valid, false);

  // Tampered signature must fail
  const tampered = token.slice(0, -1) + (token.endsWith('0') ? '1' : '0');
  const badSig = verifySignedTemplateDownloadToken(tampered, 'business-plan-master', {
    secretOverride: TEST_SECRET,
    nowMs: nowMs + 60_000,
  });
  assert.equal(badSig.valid, false);

  // Expired token must fail
  const expired = verifySignedTemplateDownloadToken(token, 'business-plan-master', {
    secretOverride: TEST_SECRET,
    nowMs: nowMs + 3601 * 1000,
  });
  assert.equal(expired.valid, false);
  if (!expired.valid) {
    assert.match(expired.error, /expired/i);
  }
});

test('buildSignedDownloadLinks deduplicates IDs and emits valid /api/templates/download URLs', () => {
  const links = buildSignedDownloadLinks({
    workbookIds: ['business-plan-master', 'business-plan-master', 'startup-budget-calculator'],
    appBaseUrl: 'https://washbizhub.com/',
    subjectEmail: 'buyer@example.com',
    secretOverride: TEST_SECRET,
  });

  assert.equal(links.length, 2);
  assert.equal(links[0].workbookId, 'business-plan-master');
  assert.match(
    links[0].downloadUrl,
    /^https:\/\/washbizhub\.com\/api\/templates\/download\/business-plan-master\?token=/
  );
  const url = new URL(links[0].downloadUrl);
  const token = url.searchParams.get('token') ?? '';
  const verified = verifySignedTemplateDownloadToken(token, 'business-plan-master', {
    secretOverride: TEST_SECRET,
  });
  assert.equal(verified.valid, true);
});

test('resolveSafeWorkbookDiskPath resolves valid paid workbooks strictly inside private/workbooks and blocks traversal/unknown IDs', () => {
  const rootDir = process.cwd();
  const allowedPrefix = path.resolve(rootDir, 'private', 'workbooks') + path.sep;

  const validIds = [
    'business-plan-master',
    'startup-budget-calculator',
    'equipment-planning-worksheet',
  ] as const;

  for (const id of validIds) {
    const resolved = resolveSafeWorkbookDiskPath(id, rootDir);
    assert.ok(resolved, `Expected private disk path for ${id}`);
    assert.ok(
      resolved.startsWith(allowedPrefix),
      `Path ${resolved} must be confined under ${allowedPrefix}`
    );
  }

  assert.equal(resolveSafeWorkbookDiskPath('specialty-partner-menu', rootDir), null);
  assert.equal(resolveSafeWorkbookDiskPath('../package.json', rootDir), null);
  assert.equal(resolveSafeWorkbookDiskPath('../../etc/passwd', rootDir), null);
  assert.equal(resolveSafeWorkbookDiskPath('non-existent-id', rootDir), null);
});

test('isProtectedPaidPdfRequestPath flags all 3 paid PDFs, book draft, and paid book interior/wrap PDFs while allowing free scorecard & cover JPG', () => {
  const blocked = [
    ['/assets/aistudio/WashBizHub_Business_Plan_Master_8209e540.pdf', 'business-plan-master'],
    ['/assets/aistudio/WashBizHub_Startup_Budget_Calculator_9710fc56.pdf', 'startup-budget-calculator'],
    ['/assets/aistudio/WashBizHub_Equipment_Planning_Worksheet_89e3b295.pdf', 'equipment-planning-worksheet'],
    ['/assets/aistudio/WashBizHub_Equipment_Planning_Worksheet_1_89e3b295.pdf', 'equipment-planning-worksheet'],
    ['/assets/aistudio/The_Laundromat_Doctrine_FULL_DRAFT_312pp_7e20ba6e.pdf', 'doctrine-draft'],
    ['/assets/aistudio/The_Laundromat_Doctrine_Interior_6x9_312pp_d6c998bb.pdf', 'doctrine-edition'],
    ['/assets/aistudio/The_Laundromat_Doctrine_Interior_6x9_312pp_1_d6c998bb.pdf', 'doctrine-edition'],
    ['/assets/aistudio/Laundromat_Doctrine_Cover_Hardcover_312pp_PremiumColor_f6a7a63b.pdf', 'doctrine-edition'],
    ['/assets/aistudio/Laundromat_Doctrine_Cover_Hardcover_312pp_PremiumColor_1_f6a7a63b.pdf', 'doctrine-edition'],
    ['/assets/aistudio/Laundromat_Doctrine_Cover_Paperback_312pp_StandardColor_11d7a4e0.pdf', 'doctrine-edition'],
    ['/assets/aistudio/Laundromat_Doctrine_Cover_Paperback_312pp_StandardColor_1_11d7a4e0.pdf', 'doctrine-edition'],
    ['/ASSETS/AISTUDIO/washbizhub_business_plan_master_8209e540.pdf?raw=1', 'business-plan-master'],
  ] as const;

  for (const [reqPath, expectedKey] of blocked) {
    const match = isProtectedPaidPdfRequestPath(reqPath);
    assert.equal(match.protected, true, `Expected ${reqPath} to be protected`);
    if (match.protected) {
      assert.equal(match.lockedKey, expectedKey);
    }
  }

  const allowed = [
    '/assets/aistudio/935559381_29699609143006676_6839380620542975880_n_9653a227.jpg',
    '/assets/aistudio/Laundromat_Doctrine_Kindle_Cover_1600x2400_cffcbfd4.jpg',
    '/assets/aistudio/CLEANBI_Location_Scorecard_Free_c62fe7da.pdf',
    '/templates',
    '/pricing',
    '/assets/aistudio/WashBizHub___Laundromat_Specialty_Partner_Menu_ecae70a5.pdf',
  ];

  for (const reqPath of allowed) {
    const match = isProtectedPaidPdfRequestPath(reqPath);
    assert.equal(match.protected, false, `Expected ${reqPath} not to be caught by paid PDF guard`);
  }
});

test('POST /check-access never returns download links for email alone, emails short-lived links to buyers, and returns identical responses', async () => {
  const express = (await import('express')).default;
  const { createTemplatesRouter, createPaidPdfGuardMiddleware, GENERIC_RECOVERY_RESPONSE } = await import('./templates.ts');

  const emailed: Array<{ to: string; count: number; expiresMinutes: number }> = [];
  const prevStripeKey = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = 'sk_test_unit_check_access';

  const mockStripe = {
    customers: {
      retrieve: async () => ({ id: 'cus_1', email: 'buyer@example.com' }),
      list: async ({ email }: { email: string }) => ({
        data: email === 'buyer@example.com' ? [{ id: 'cus_1', email }] : [],
      }),
      create: async () => ({ id: 'cus_new' }),
    },
    subscriptions: {
      list: async () => ({ data: [] }),
    },
    checkout: {
      sessions: {
        create: async () => ({ id: 'cs_1', url: null }),
        list: async ({ customer }: { customer?: string }) => ({
          data:
            customer === 'cus_1'
              ? ([
                  {
                    id: 'cs_paid_1',
                    payment_status: 'paid',
                    metadata: { tierId: 'template_business_plan' },
                  },
                ] as never[])
              : [],
        }),
      },
    },
    billingPortal: { sessions: { create: async () => ({ id: 'bps_1', url: '' }) } },
    webhooks: { constructEvent: () => ({}) as never },
  };

  const app = express();
  app.use(express.json());
  app.use(createPaidPdfGuardMiddleware());
  app.use(
    '/api/templates',
    createTemplatesRouter({
      verifyOptionalAdmin: async () => ({ isAdmin: false, email: null }),
      resolveAppBaseUrl: () => 'https://washbizhub.com',
      workspaceRootDir: process.cwd(),
      createStripe: () => mockStripe as never,
      sendRecoveryEmail: async ({ to, downloads, expiresMinutes }) => {
        emailed.push({ to, count: downloads.length, expiresMinutes });
      },
    })
  );

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as import('node:net').AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    // Old public paid PDF URL must return 404
    const oldPdfResp = await fetch(`${base}/assets/aistudio/WashBizHub_Business_Plan_Master_8209e540.pdf`);
    assert.equal(oldPdfResp.status, 404);

    // Known buyer email -> emails short-lived link, returns generic response WITHOUT downloads
    const buyerResp = await fetch(`${base}/api/templates/check-access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'buyer@example.com' }),
    });
    assert.equal(buyerResp.status, 200);
    const buyerBody = await buyerResp.json();
    assert.deepEqual(buyerBody, GENERIC_RECOVERY_RESPONSE);
    assert.equal('downloads' in buyerBody, false);
    assert.equal(emailed.length, 1);
    assert.equal(emailed[0].to, 'buyer@example.com');
    assert.equal(emailed[0].count, 1);
    assert.equal(emailed[0].expiresMinutes, 30);

    // Unknown email -> does NOT email, returns byte-for-byte identical response
    const unknownResp = await fetch(`${base}/api/templates/check-access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'stranger@example.com' }),
    });
    assert.equal(unknownResp.status, 200);
    const unknownBody = await unknownResp.json();
    assert.deepEqual(unknownBody, buyerBody);
    assert.equal(emailed.length, 1);
  } finally {
    if (prevStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevStripeKey;
    server.close();
  }
});

test('template signing fails closed in production without a configured secret', async () => {
  const { isTemplateSigningConfigured } = await import('./templates.ts');
  assert.equal(isTemplateSigningConfigured(undefined, { NODE_ENV: 'production' }), false);
  assert.equal(
    isTemplateSigningConfigured(undefined, {
      NODE_ENV: 'production',
      TEMPLATE_DOWNLOAD_SECRET: 'configured',
    }),
    true
  );
  assert.equal(isTemplateSigningConfigured(undefined, { NODE_ENV: 'development' }), true);

  const prevEnv = {
    NODE_ENV: process.env.NODE_ENV,
    TEMPLATE_DOWNLOAD_SECRET: process.env.TEMPLATE_DOWNLOAD_SECRET,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
  };
  process.env.NODE_ENV = 'production';
  delete process.env.TEMPLATE_DOWNLOAD_SECRET;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    assert.throws(
      () => createSignedTemplateDownloadToken({ workbookId: 'business-plan-master' }),
      /not configured/
    );
    const forged = verifySignedTemplateDownloadToken(
      'eyJ3IjoiYnVzaW5lc3MtcGxhbi1tYXN0ZXIiLCJlIjo5OTk5OTk5OTk5fQ.00000000000000000000000000000000',
      'business-plan-master'
    );
    assert.equal(forged.valid, false);
  } finally {
    for (const [key, value] of Object.entries(prevEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
