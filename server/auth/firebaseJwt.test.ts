import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createFirebaseJwtVerifier, parseMaxAgeSeconds } from './firebaseJwt.ts';

function generateRsaKeyPair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function signTestJwt(params: {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  privateKeyPem: string;
}): string {
  const h = Buffer.from(JSON.stringify(params.header), 'utf8').toString('base64url');
  const p = Buffer.from(JSON.stringify(params.payload), 'utf8').toString('base64url');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(params.privateKeyPem).toString('base64url');
  return `${h}.${p}.${sig}`;
}

test('parseMaxAgeSeconds extracts max-age and clamps bounds safely', () => {
  assert.equal(parseMaxAgeSeconds('public, max-age=18422, must-revalidate'), 18422);
  assert.equal(parseMaxAgeSeconds('no-cache'), 3600);
  assert.equal(parseMaxAgeSeconds('max-age=5'), 60);
  assert.equal(parseMaxAgeSeconds(null), 3600);
});

test('createFirebaseJwtVerifier verifies valid RS256 token locally, caches keys, and enforces iss/aud/exp/signature', async () => {
  const { publicKey, privateKey } = generateRsaKeyPair();
  const projectId = 'washbizhub-prod-test';
  let nowMs = Date.UTC(2026, 11, 1, 12, 0, 0);
  let certFetchCount = 0;

  const verifier = createFirebaseJwtVerifier({
    projectId,
    nowMs: () => nowMs,
    fetchCerts: async () => {
      certFetchCount += 1;
      return { certs: { 'kid-1': publicKey }, maxAgeSec: 3600 };
    },
  });

  const nowSec = Math.floor(nowMs / 1000);
  const validToken = signTestJwt({
    header: { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
    payload: {
      iss: `https://securetoken.google.com/${projectId}`,
      aud: projectId,
      sub: 'uid_nick_123',
      email: 'Nick@WashBizHub.com',
      email_verified: true,
      admin: true,
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      exp: nowSec + 3600,
    },
    privateKeyPem: privateKey,
  });

  // First call fetches certs once and succeeds
  const res1 = await verifier.verifyIdToken(validToken);
  assert.equal(res1.ok, true);
  if (res1.ok) {
    assert.equal(res1.claims.uid, 'uid_nick_123');
    assert.equal(res1.claims.email, 'nick@washbizhub.com');
    assert.equal(res1.claims.emailVerified, true);
    assert.equal(res1.claims.isAdminClaim, true);
  }
  assert.equal(certFetchCount, 1);

  // Second call uses cached cert (zero additional fetches)
  const res2 = await verifier.verifyIdToken(validToken);
  assert.equal(res2.ok, true);
  assert.equal(certFetchCount, 1);

  // Tampered payload must fail signature check
  const parts = validToken.split('.');
  const fakePayload = Buffer.from(
    JSON.stringify({
      iss: `https://securetoken.google.com/${projectId}`,
      aud: projectId,
      sub: 'uid_attacker',
      email: 'attacker@evil.com',
      email_verified: true,
      admin: true,
      iat: nowSec - 10,
      exp: nowSec + 3600,
    }),
    'utf8'
  ).toString('base64url');
  const tamperedRes = await verifier.verifyIdToken(`${parts[0]}.${fakePayload}.${parts[2]}`);
  assert.equal(tamperedRes.ok, false);
  if (!tamperedRes.ok) {
    assert.equal(tamperedRes.status, 401);
  }

  // Wrong audience must fail
  const wrongAud = signTestJwt({
    header: { alg: 'RS256', kid: 'kid-1' },
    payload: {
      iss: `https://securetoken.google.com/${projectId}`,
      aud: 'other-firebase-project',
      sub: 'uid_1',
      iat: nowSec - 10,
      exp: nowSec + 3600,
    },
    privateKeyPem: privateKey,
  });
  const audRes = await verifier.verifyIdToken(wrongAud);
  assert.equal(audRes.ok, false);

  // Wrong issuer must fail
  const wrongIss = signTestJwt({
    header: { alg: 'RS256', kid: 'kid-1' },
    payload: {
      iss: 'https://securetoken.google.com/wrong-project',
      aud: projectId,
      sub: 'uid_1',
      iat: nowSec - 10,
      exp: nowSec + 3600,
    },
    privateKeyPem: privateKey,
  });
  const issRes = await verifier.verifyIdToken(wrongIss);
  assert.equal(issRes.ok, false);

  // alg=none attack must fail
  const algNone = `${Buffer.from(JSON.stringify({ alg: 'none', kid: 'kid-1' })).toString('base64url')}.${parts[1]}.sig`;
  const algRes = await verifier.verifyIdToken(algNone);
  assert.equal(algRes.ok, false);

  // Expired token must fail
  nowMs += 3700 * 1000;
  const expiredRes = await verifier.verifyIdToken(validToken);
  assert.equal(expiredRes.ok, false);
  if (!expiredRes.ok) {
    assert.match(expiredRes.error, /expired/i);
  }
});
