import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { OtpAuthService } from '../services/otpAuthService.ts';
import { createOtpAuthRouter } from './otpAuth.ts';
import { createOutboundEmailRouter } from './outboundEmail.ts';
import type { EmailLogRecord } from '../services/emailService.ts';

interface CapturedEmail {
  templateKey: string;
  to: string | string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}

async function withTestServer(
  fn: (ctx: {
    baseUrl: string;
    service: OtpAuthService;
    sentEmails: CapturedEmail[];
  }) => Promise<void>
): Promise<void> {
  const service = new OtpAuthService('test-hmac-secret-for-unit-tests-only-32bytes');
  const sentEmails: CapturedEmail[] = [];

  const mockSendEmail = async (params: {
    templateKey: EmailLogRecord['templateKey'];
    to: string | string[];
    cc?: string[];
    replyTo?: string;
    subject: string;
    html: string;
    text: string;
    metadataSummary: string;
  }): Promise<EmailLogRecord> => {
    sentEmails.push({
      templateKey: params.templateKey,
      to: params.to,
      cc: params.cc,
      replyTo: params.replyTo,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return {
      id: `eml-test-${sentEmails.length}`,
      templateKey: params.templateKey,
      to: Array.isArray(params.to) ? params.to.join(', ') : params.to,
      subject: params.subject,
      status: 'sent',
      provider: 'resend',
      providerMessageId: `re_mock_${sentEmails.length}`,
      errorMessage: '',
      metadataSummary: params.metadataSummary,
      createdAt: new Date().toISOString(),
    };
  };

  const app = express();
  app.use(express.json());

  const verifyMasterAccess = async (req: express.Request) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1].trim() : '';
    const verified = service.verifySessionToken(token);
    if (!verified.ok) {
      return { ok: false as const, status: 401, error: verified.error };
    }
    return {
      ok: true as const,
      email: verified.account.email,
      isMaster: verified.account.role === 'master',
    };
  };

  const verifySenderAccess = async (req: express.Request) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1].trim() : '';
    const verified = service.verifySessionToken(token);
    if (!verified.ok) {
      return { ok: false as const, status: 401, error: verified.error };
    }
    return {
      ok: true as const,
      actor: {
        email: verified.account.email,
        name: verified.account.name,
        role: verified.account.role,
      },
    };
  };

  app.use(
    '/api/auth',
    createOtpAuthRouter({
      service,
      sendEmailFn: mockSendEmail,
      checkRateLimit: async () => true,
      verifyMasterAccess,
    })
  );

  app.use(
    '/api/email',
    createOutboundEmailRouter({
      sendEmailFn: mockSendEmail,
      checkRateLimit: async () => true,
      verifySenderAccess,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Failed to bind ephemeral test port');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await fn({ baseUrl, service, sentEmails });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function apiJson(
  baseUrl: string,
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

function extractOtpCode(text: string): string {
  const match = text.match(/\b(\d{6})\b/);
  assert.ok(match, `Expected 6-digit OTP code in email text, got: ${text}`);
  return match[1];
}

test('Bootstraps master (n.kremers) + verified users (c.kipp & info@grandstageexits.com)', async () => {
  await withTestServer(async ({ service }) => {
    const accounts = service.listAccounts();
    const byEmail = new Map(accounts.map((a) => [a.email, a]));

    assert.equal(byEmail.get('n.kremers@grandstageexits.com')?.role, 'master');
    assert.equal(byEmail.get('n.kremers@grandstageexits.com')?.protected, true);
    assert.equal(byEmail.get('c.kipp@grandstageexits.com')?.role, 'verified_user');
    assert.equal(byEmail.get('c.kipp@grandstageexits.com')?.verified, true);
    assert.equal(byEmail.get('info@grandstageexits.com')?.role, 'verified_user');
    assert.equal(byEmail.get('info@grandstageexits.com')?.verified, true);
  });
});

test('Completes 6-digit OTP login, enforces single-use replay protection, and revokes on logout', async () => {
  await withTestServer(async ({ baseUrl, sentEmails }) => {
    const reqRes = await apiJson(baseUrl, '/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'n.kremers@grandstageexits.com' },
    });
    assert.equal(reqRes.status, 200);
    assert.equal(reqRes.body.ok, true);
    assert.equal(reqRes.body.code, undefined);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'n.kremers@grandstageexits.com');

    const code = extractOtpCode(sentEmails[0].text);

    const verifyRes = await apiJson(baseUrl, '/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'n.kremers@grandstageexits.com', code },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.ok, true);
    const token = String(verifyRes.body.token || '');
    assert.match(token, /^wbh_otp\./);
    assert.equal((verifyRes.body.user as { role: string }).role, 'master');

    // Replay must fail
    const replayRes = await apiJson(baseUrl, '/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'n.kremers@grandstageexits.com', code },
    });
    assert.equal(replayRes.status, 401);

    // Session endpoint recognizes active token
    const sessRes = await apiJson(baseUrl, '/api/auth/otp/session', { token });
    assert.equal(sessRes.status, 200);
    assert.equal((sessRes.body.user as { email: string }).email, 'n.kremers@grandstageexits.com');

    // Logout revokes token immediately
    const logoutRes = await apiJson(baseUrl, '/api/auth/otp/logout', {
      method: 'POST',
      token,
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutRes = await apiJson(baseUrl, '/api/auth/otp/session', { token });
    assert.equal(postLogoutRes.status, 401);
  });
});

test('Rejects unauthorized email addresses and locks out OTP after 5 invalid attempts', async () => {
  await withTestServer(async ({ baseUrl, sentEmails }) => {
    const unknownRes = await apiJson(baseUrl, '/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'stranger@example.com' },
    });
    assert.equal(unknownRes.status, 403);

    const reqRes = await apiJson(baseUrl, '/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'c.kipp@grandstageexits.com' },
    });
    assert.equal(reqRes.status, 200);
    const realCode = extractOtpCode(sentEmails[0].text);
    const wrongCode = realCode === '000000' ? '111111' : '000000';

    for (let i = 0; i < 4; i++) {
      const bad = await apiJson(baseUrl, '/api/auth/otp/verify', {
        method: 'POST',
        body: { email: 'c.kipp@grandstageexits.com', code: wrongCode },
      });
      assert.equal(bad.status, 401);
    }

    // 5th bad attempt locks out the challenge (HTTP 429)
    const fifthBad = await apiJson(baseUrl, '/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'c.kipp@grandstageexits.com', code: wrongCode },
    });
    assert.equal(fifthBad.status, 429);

    const lockedRes = await apiJson(baseUrl, '/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'c.kipp@grandstageexits.com', code: realCode },
    });
    assert.equal(lockedRes.status, 401);
  });
});

test('Enforces Master-only team RBAC and protects Master account from deletion', async () => {
  await withTestServer(async ({ baseUrl, sentEmails }) => {
    await apiJson(baseUrl, '/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'info@grandstageexits.com' },
    });
    const infoCode = extractOtpCode(sentEmails[0].text);
    const infoLogin = await apiJson(baseUrl, '/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'info@grandstageexits.com', code: infoCode },
    });
    const infoToken = String(infoLogin.body.token || '');

    const listRes = await apiJson(baseUrl, '/api/auth/team', { token: infoToken });
    assert.equal(listRes.status, 200);
    assert.ok((listRes.body.accounts as unknown[]).length >= 3);

    const blockedAdd = await apiJson(baseUrl, '/api/auth/team', {
      method: 'POST',
      token: infoToken,
      body: { email: 'newbroker@grandstageexits.com', name: 'New Broker', role: 'verified_user' },
    });
    assert.equal(blockedAdd.status, 403);

    await apiJson(baseUrl, '/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'n.kremers@grandstageexits.com' },
    });
    const masterCode = extractOtpCode(sentEmails[1].text);
    const masterLogin = await apiJson(baseUrl, '/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'n.kremers@grandstageexits.com', code: masterCode },
    });
    const masterToken = String(masterLogin.body.token || '');

    const addRes = await apiJson(baseUrl, '/api/auth/team', {
      method: 'POST',
      token: masterToken,
      body: { email: 'associate@grandstageexits.com', name: 'Associate Advisor', role: 'verified_user' },
    });
    assert.equal(addRes.status, 200);
    assert.ok(
      (addRes.body.accounts as Array<{ email: string }>).some(
        (a) => a.email === 'associate@grandstageexits.com'
      )
    );

    const delMasterRes = await apiJson(
      baseUrl,
      '/api/auth/team/n.kremers%40grandstageexits.com',
      { method: 'DELETE', token: masterToken }
    );
    assert.equal(delMasterRes.status, 400);

    const delAssocRes = await apiJson(
      baseUrl,
      '/api/auth/team/associate%40grandstageexits.com',
      { method: 'DELETE', token: masterToken }
    );
    assert.equal(delAssocRes.status, 200);
  });
});

test('Sends branded BOV & custom emails to ANY external recipient(s) and rejects unauthenticated or unsafe CTA URLs', async () => {
  await withTestServer(async ({ baseUrl, sentEmails }) => {
    const unauthBov = await apiJson(baseUrl, '/api/email/send-bov', {
      method: 'POST',
      body: { to: ['external.seller@gmail.com'] },
    });
    assert.equal(unauthBov.status, 401);

    await apiJson(baseUrl, '/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'c.kipp@grandstageexits.com' },
    });
    const kippCode = extractOtpCode(sentEmails[0].text);
    const kippLogin = await apiJson(baseUrl, '/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'c.kipp@grandstageexits.com', code: kippCode },
    });
    const kippToken = String(kippLogin.body.token || '');

    const sendBovRes = await apiJson(baseUrl, '/api/email/send-bov', {
      method: 'POST',
      token: kippToken,
      body: {
        to: ['seller@externalstore.com', 'lender@sba-bank.com'],
        cc: ['n.kremers@grandstageexits.com'],
        recipientName: 'Alex Morgan',
        personalNote: 'Here is our updated institutional BOV range.',
        senderBrand: 'grand_stage_exits',
        ccSelf: true,
        bovSummary: {
          propertyAddress: '3113 Phoenix Ave, Fort Smith, AR 72903',
          asIsLow: 410000,
          asIsTarget: 455000,
          asIsHigh: 495000,
          exitOptimizedTarget: 585000,
          impliedMultiple: 3.85,
          recastSde: 118000,
          annualGross: 354000,
          sbaStatus: 'SBA 7(a) Bankable',
          sbaScore: 86,
          cleanbiGrade: 'A',
          cleanbiScore: 88,
          redFlags: ['Utilities need 12-month water bill audit'],
          topMoves: ['Extend lease to 12+ years (+$95,000)'],
        },
      },
    });
    assert.equal(sendBovRes.status, 200);
    assert.equal(sendBovRes.body.ok, true);

    const bovDispatch = sentEmails[1];
    assert.deepEqual(bovDispatch.to, ['seller@externalstore.com', 'lender@sba-bank.com']);
    assert.equal(bovDispatch.replyTo, 'c.kipp@grandstageexits.com');
    assert.ok(bovDispatch.cc?.includes('n.kremers@grandstageexits.com'));
    assert.ok(bovDispatch.cc?.includes('c.kipp@grandstageexits.com'));
    assert.ok(bovDispatch.html.includes('3113 Phoenix Ave'));

    const badUrlRes = await apiJson(baseUrl, '/api/email/send-custom', {
      method: 'POST',
      token: kippToken,
      body: {
        to: ['prospect@example.com'],
        subject: 'Deal Follow-Up',
        message: 'Checking in on your store valuation.',
        ctaLabel: 'Click',
        ctaUrl: 'javascript:alert(1)',
      },
    });
    assert.equal(badUrlRes.status, 400);

    const customRes = await apiJson(baseUrl, '/api/email/send-custom', {
      method: 'POST',
      token: kippToken,
      body: {
        to: ['prospect@example.com'],
        subject: 'Confidential Exit Roadmap',
        message: 'Great speaking with you today.\n\nLet us review your lease options this week.',
        ctaLabel: 'View Valuation',
        ctaUrl: 'https://washbizhub.com/laundromat-valuation-calculator',
        senderBrand: 'grand_stage_exits',
      },
    });
    assert.equal(customRes.status, 200);
    assert.equal(customRes.body.ok, true);

    const historyRes = await apiJson(baseUrl, '/api/email/sent-history', { token: kippToken });
    assert.equal(historyRes.status, 200);
    const history = historyRes.body.history as Array<{ to: string; sentByEmail: string }>;
    assert.equal(history.length, 2);
    assert.equal(history[0].to, 'prospect@example.com');
    assert.equal(history[0].sentByEmail, 'c.kipp@grandstageexits.com');
  });
});
