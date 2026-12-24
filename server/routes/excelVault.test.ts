import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { AddressInfo } from 'node:net';
import {
  buildSignedExcelDownloadLinks,
  createExcelVaultRouter,
  createSignedExcelDownloadToken,
  resolveSafeExcelDiskPath,
  verifySignedExcelDownloadToken,
} from './excelVault.ts';
import { EXCEL_VAULT_WORKBOOKS } from '../../src/config/excel-vault-catalog.ts';

const SIGNING_KEY_FOR_TESTS = 'excel-vault-test-signing-key';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const DEAL_ANALYZER_PLINK = 'plink_1UhioPGL1nWJiIGormPUV9Pw';
const FULL_VAULT_PLINK = 'plink_1Uhip1GL1nWJiIGoePi47lMb';

test('signed Excel download tokens verify validly and reject tampering, wrong SKU, or expiration', () => {
  const nowMs = Date.UTC(2026, 11, 24, 12, 0, 0);
  const token = createSignedExcelDownloadToken({
    sku: 'deal-analyzer',
    subjectEmail: 'Buyer@Example.com',
    ttlSeconds: 3600,
    secretOverride: SIGNING_KEY_FOR_TESTS,
    nowMs,
  });

  const ok = verifySignedExcelDownloadToken(token, 'deal-analyzer', {
    secretOverride: SIGNING_KEY_FOR_TESTS,
    nowMs: nowMs + 60_000,
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.payload.sku, 'deal-analyzer');
    assert.equal(ok.payload.subjectEmail, 'buyer@example.com');
  }

  const wrongSku = verifySignedExcelDownloadToken(token, 'lease-analyzer', {
    secretOverride: SIGNING_KEY_FOR_TESTS,
    nowMs: nowMs + 60_000,
  });
  assert.equal(wrongSku.valid, false);

  const tampered = token.slice(0, -1) + (token.endsWith('0') ? '1' : '0');
  const badSig = verifySignedExcelDownloadToken(tampered, 'deal-analyzer', {
    secretOverride: SIGNING_KEY_FOR_TESTS,
    nowMs: nowMs + 60_000,
  });
  assert.equal(badSig.valid, false);

  const expired = verifySignedExcelDownloadToken(token, 'deal-analyzer', {
    secretOverride: SIGNING_KEY_FOR_TESTS,
    nowMs: nowMs + 3601 * 1000,
  });
  assert.equal(expired.valid, false);
  if (!expired.valid) {
    assert.match(expired.error, /expired/i);
  }

  assert.throws(
    () => createSignedExcelDownloadToken({ sku: 'not-a-sku', secretOverride: SIGNING_KEY_FOR_TESTS }),
    /Unknown Excel Vault SKU/
  );
});

test('buildSignedExcelDownloadLinks emits valid /api/excel-vault/download URLs bound per SKU', () => {
  const links = buildSignedExcelDownloadLinks({
    skus: ['deal-analyzer', 'deal-analyzer', 'utility-tracker'],
    appBaseUrl: 'https://washbizhub.com/',
    subjectEmail: 'buyer@example.com',
    secretOverride: SIGNING_KEY_FOR_TESTS,
  });
  assert.equal(links.length, 2);
  assert.equal(links[0].filename, 'WBH-01_Deal_Analyzer.xlsx');
  const url = new URL(links[0].downloadUrl);
  assert.equal(url.pathname, '/api/excel-vault/download/deal-analyzer');
  const verified = verifySignedExcelDownloadToken(url.searchParams.get('token') ?? '', 'deal-analyzer', {
    secretOverride: SIGNING_KEY_FOR_TESTS,
  });
  assert.equal(verified.valid, true);
});

test('resolveSafeExcelDiskPath confines to private/workbooks and finds every delivered file', () => {
  for (const wb of EXCEL_VAULT_WORKBOOKS) {
    const diskPath = resolveSafeExcelDiskPath(wb.sku, repoRoot);
    assert.ok(diskPath, `Delivered file missing on disk for ${wb.sku}`);
    assert.ok(diskPath!.startsWith(path.join(repoRoot, 'private', 'workbooks') + path.sep));
    assert.ok(diskPath!.endsWith('.xlsx'));
  }
  assert.equal(resolveSafeExcelDiskPath('../server', repoRoot), null);
  assert.equal(resolveSafeExcelDiskPath('not-a-sku', repoRoot), null);
});

// ---- HTTP-level router tests with a mock Stripe client ----

function makeMockStripe(sessionsById: Record<string, unknown>, listData: unknown[] = []) {
  return {
    checkout: {
      sessions: {
        retrieve: async (id: string) => {
          const s = sessionsById[id];
          if (!s) throw new Error('No such session');
          return s;
        },
        list: async () => ({ data: listData }),
      },
    },
    charges: { list: async () => ({ data: [] }) },
  } as never;
}

async function startTestServer(stripe: never, sentEmails: unknown[] = []) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/excel-vault',
    createExcelVaultRouter({
      verifyOptionalAdmin: async () => ({ isAdmin: false, email: null }),
      resolveAppBaseUrl: () => 'https://washbizhub.com',
      workspaceRootDir: repoRoot,
      createStripe: () => stripe,
      sendRecoveryEmail: async (params) => {
        sentEmails.push(params);
      },
    })
  );
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, close: () => server.close() };
}

test('verify-session returns signed links for a paid Payment Link workbook purchase', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_mock';
  try {
    const stripe = makeMockStripe({
      cs_single: {
        id: 'cs_single',
        payment_status: 'paid',
        payment_link: DEAL_ANALYZER_PLINK,
        payment_intent: 'pi_1',
        customer_details: { email: 'buyer@example.com' },
      },
      cs_bundle: {
        id: 'cs_bundle',
        payment_status: 'paid',
        payment_link: FULL_VAULT_PLINK,
        payment_intent: 'pi_2',
        customer_details: { email: 'buyer@example.com' },
      },
      cs_unpaid: {
        id: 'cs_unpaid',
        payment_status: 'unpaid',
        payment_link: DEAL_ANALYZER_PLINK,
        payment_intent: 'pi_3',
      },
      cs_other: {
        id: 'cs_other',
        payment_status: 'paid',
        payment_link: 'plink_something_else',
        payment_intent: 'pi_4',
      },
    });
    const { base, close } = await startTestServer(stripe);
    try {
      const single = await fetch(`${base}/api/excel-vault/verify-session?session_id=cs_single`);
      assert.equal(single.status, 200);
      const singleBody = (await single.json()) as { ok: boolean; downloads: { sku: string }[] };
      assert.equal(singleBody.ok, true);
      assert.deepEqual(singleBody.downloads.map((d) => d.sku), ['deal-analyzer']);

      const bundle = await fetch(`${base}/api/excel-vault/verify-session?session_id=cs_bundle`);
      assert.equal(bundle.status, 200);
      const bundleBody = (await bundle.json()) as { ok: boolean; downloads: unknown[] };
      assert.equal(bundleBody.downloads.length, 13, 'Full Vault must deliver all 13 files');

      const unpaid = await fetch(`${base}/api/excel-vault/verify-session?session_id=cs_unpaid`);
      assert.equal(unpaid.status, 402);

      const other = await fetch(`${base}/api/excel-vault/verify-session?session_id=cs_other`);
      assert.equal(other.status, 404);
    } finally {
      close();
    }
  } finally {
    delete process.env.STRIPE_SECRET_KEY;
  }
});

test('download endpoint: free scorecard is open, paid files require a valid token', async () => {
  const stripe = makeMockStripe({});
  const { base, close } = await startTestServer(stripe);
  try {
    const free = await fetch(`${base}/api/excel-vault/download/cleanbi-location-scorecard`);
    assert.equal(free.status, 200);
    assert.match(free.headers.get('content-type') || '', /spreadsheetml/);
    assert.match(
      free.headers.get('content-disposition') || '',
      /WBH-03_CLEANBI_Location_Scorecard\.xlsx/
    );
    await free.arrayBuffer();

    const denied = await fetch(`${base}/api/excel-vault/download/deal-analyzer`);
    assert.equal(denied.status, 403);

    const token = createSignedExcelDownloadToken({ sku: 'deal-analyzer', ttlSeconds: 600 });
    const allowed = await fetch(
      `${base}/api/excel-vault/download/deal-analyzer?token=${encodeURIComponent(token)}`
    );
    assert.equal(allowed.status, 200);
    assert.match(
      allowed.headers.get('content-disposition') || '',
      /WBH-01_Deal_Analyzer\.xlsx/
    );
    await allowed.arrayBuffer();

    // A token for one SKU must not unlock another
    const cross = await fetch(
      `${base}/api/excel-vault/download/lease-analyzer?token=${encodeURIComponent(token)}`
    );
    assert.equal(cross.status, 403);

    const missing = await fetch(`${base}/api/excel-vault/download/not-a-sku`);
    assert.equal(missing.status, 404);
  } finally {
    close();
  }
});

test('check-access emails recovery links for a matching buyer and always answers generically', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_mock';
  try {
    const stripe = {
      customers: {
        list: async () => ({ data: [{ id: 'cus_buyer', email: 'buyer@example.com' }] }),
      },
      checkout: {
        sessions: {
          list: async () => ({
            data: [
              {
                id: 'cs_hist',
                payment_status: 'paid',
                payment_link: FULL_VAULT_PLINK,
                payment_intent: 'pi_9',
              },
            ],
          }),
        },
      },
      charges: { list: async () => ({ data: [] }) },
    } as never;
    const sent: { to: string; downloads: unknown[] }[] = [];
    const app = express();
    app.use(express.json());
    app.use(
      '/api/excel-vault',
      createExcelVaultRouter({
        verifyOptionalAdmin: async () => ({ isAdmin: false, email: null }),
        resolveAppBaseUrl: () => 'https://washbizhub.com',
        workspaceRootDir: repoRoot,
        createStripe: () => stripe,
        sendRecoveryEmail: async (params) => {
          sent.push(params as never);
        },
      })
    );
    const server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/api/excel-vault/check-access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'buyer@example.com' }),
      });
      assert.equal(resp.status, 200);
      const body = (await resp.json()) as { ok: boolean; recoveryEmailDispatched: boolean };
      assert.equal(body.ok, true);
      assert.equal(body.recoveryEmailDispatched, true);
      // The buyer's historical Full Vault purchase must produce one
      // recovery email carrying all 13 signed download links.
      assert.equal(sent.length, 1);
      assert.equal(sent[0].to, 'buyer@example.com');
      assert.equal(sent[0].downloads.length, 13);
    } finally {
      server.close();
    }
  } finally {
    delete process.env.STRIPE_SECRET_KEY;
  }
});
