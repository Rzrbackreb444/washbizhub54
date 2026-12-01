/**
 * Local Firebase ID Token (RS256 JWT) verifier backed by cached Google public X.509 certificates.
 *
 * Replaces per-request outbound calls to `identitytoolkit.googleapis.com/v1/accounts:lookup`
 * with local cryptographic verification of:
 *   - RS256 signature against Google's official securetoken public certificates
 *   - `iss` === `https://securetoken.google.com/<projectId>`
 *   - `aud` === `<projectId>`
 *   - `sub` non-empty string (<= 128 chars)
 *   - `exp`, `iat`, and `auth_time` timestamps (with bounded clock skew)
 *
 * Zero external dependencies — uses Node's built-in `node:crypto` and `fetch`.
 */

import crypto from 'node:crypto';

export const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const DEFAULT_CERT_TTL_SEC = 3600;
const MIN_CERT_REFRESH_COOLDOWN_MS = 10_000;
const CLOCK_SKEW_SEC = 60;
const CERT_FETCH_TIMEOUT_MS = 6000;

export interface VerifiedFirebaseJwtClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdminClaim: boolean;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
  authTime?: number;
  rawClaims: Record<string, unknown>;
}

export type VerifyFirebaseJwtResult =
  | { ok: true; claims: VerifiedFirebaseJwtClaims }
  | { ok: false; status: number; error: string };

export interface CertFetcher {
  (): Promise<{ certs: Record<string, string>; maxAgeSec: number }>;
}

interface CertCacheEntry {
  certs: Record<string, string>;
  expiresAtMs: number;
  lastFetchedAtMs: number;
}

export function parseMaxAgeSeconds(cacheControl: string | null | undefined): number {
  if (!cacheControl) return DEFAULT_CERT_TTL_SEC;
  const match = cacheControl.match(/max-age\s*=\s*(\d+)/i);
  if (!match) return DEFAULT_CERT_TTL_SEC;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_CERT_TTL_SEC;
  return Math.max(60, Math.min(86400, parsed));
}

export async function fetchGoogleSecureTokenCerts(
  fetchImpl: typeof fetch = fetch
): Promise<{ certs: Record<string, string>; maxAgeSec: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CERT_FETCH_TIMEOUT_MS);
  try {
    const resp = await fetchImpl(GOOGLE_SECURETOKEN_CERTS_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`Google public certs endpoint returned HTTP ${resp.status}`);
    }
    const maxAgeSec = parseMaxAgeSeconds(resp.headers.get('cache-control'));
    const raw = (await resp.json()) as Record<string, unknown>;
    const certs: Record<string, string> = {};
    for (const [kid, pem] of Object.entries(raw)) {
      if (typeof kid === 'string' && typeof pem === 'string' && pem.includes('BEGIN CERTIFICATE')) {
        certs[kid] = pem;
      }
    }
    if (Object.keys(certs).length === 0) {
      throw new Error('Google public certs response contained no valid X.509 certificates');
    }
    return { certs, maxAgeSec };
  } finally {
    clearTimeout(timer);
  }
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const text = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(text) as T;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function createFirebaseJwtVerifier(options: {
  projectId: string;
  fetchCerts?: CertFetcher;
  nowMs?: () => number;
}) {
  const projectId = options.projectId.trim();
  const fetchCerts: CertFetcher = options.fetchCerts ?? (() => fetchGoogleSecureTokenCerts());
  const getNowMs = options.nowMs ?? (() => Date.now());

  let cache: CertCacheEntry | null = null;
  let inflightRefresh: Promise<Record<string, string>> | null = null;

  async function getCertForKid(kid: string): Promise<string | null> {
    const now = getNowMs();
    if (cache && now < cache.expiresAtMs && cache.certs[kid]) {
      return cache.certs[kid];
    }

    // Avoid thundering-herd or DoS-driven cert hammering for unknown kids
    const canRefresh =
      !cache ||
      now >= cache.expiresAtMs ||
      now - cache.lastFetchedAtMs >= MIN_CERT_REFRESH_COOLDOWN_MS;

    if (!canRefresh) {
      return cache?.certs[kid] ?? null;
    }

    if (!inflightRefresh) {
      inflightRefresh = fetchCerts()
        .then(({ certs, maxAgeSec }) => {
          const fetchedAt = getNowMs();
          cache = {
            certs,
            expiresAtMs: fetchedAt + maxAgeSec * 1000,
            lastFetchedAtMs: fetchedAt,
          };
          return certs;
        })
        .finally(() => {
          inflightRefresh = null;
        });
    }

    const certs = await inflightRefresh;
    return certs[kid] ?? null;
  }

  async function verifyIdToken(idToken: string): Promise<VerifyFirebaseJwtResult> {
    if (!projectId) {
      return { ok: false, status: 500, error: 'Firebase projectId missing on server.' };
    }
    const trimmed = (idToken || '').trim();
    if (!trimmed || trimmed.length > 8192) {
      return { ok: false, status: 401, error: 'Invalid Bearer token.' };
    }

    const parts = trimmed.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      return { ok: false, status: 401, error: 'Malformed Firebase ID token.' };
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown; typ?: unknown }>(
      encodedHeader
    );
    if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid.trim()) {
      return { ok: false, status: 401, error: 'Unsupported or malformed Firebase token header.' };
    }

    const payload = decodeBase64UrlJson<Record<string, unknown>>(encodedPayload);
    if (!payload) {
      return { ok: false, status: 401, error: 'Malformed Firebase token payload.' };
    }

    // 1. Validate standard Firebase claims before/alongside signature verification
    const expectedIss = `https://securetoken.google.com/${projectId}`;
    const iss = typeof payload.iss === 'string' ? payload.iss : '';
    const aud = typeof payload.aud === 'string' ? payload.aud : '';
    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const exp = typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp : 0;
    const iat = typeof payload.iat === 'number' && Number.isFinite(payload.iat) ? payload.iat : 0;
    const authTime =
      typeof payload.auth_time === 'number' && Number.isFinite(payload.auth_time)
        ? payload.auth_time
        : undefined;

    if (iss !== expectedIss) {
      return { ok: false, status: 401, error: 'Firebase token issuer mismatch.' };
    }
    if (aud !== projectId) {
      return { ok: false, status: 401, error: 'Firebase token audience mismatch.' };
    }
    if (!sub || sub.length > 128) {
      return { ok: false, status: 401, error: 'Firebase token missing valid subject.' };
    }

    const nowSec = Math.floor(getNowMs() / 1000);
    if (exp <= nowSec - CLOCK_SKEW_SEC) {
      return { ok: false, status: 401, error: 'Firebase ID token has expired.' };
    }
    if (iat <= 0 || iat > nowSec + CLOCK_SKEW_SEC) {
      return { ok: false, status: 401, error: 'Firebase ID token issued-at time is invalid.' };
    }
    if (authTime !== undefined && authTime > nowSec + CLOCK_SKEW_SEC) {
      return { ok: false, status: 401, error: 'Firebase ID token auth_time is in the future.' };
    }

    // 2. Cryptographically verify RS256 signature against Google's cached X.509 certificate
    let certPem: string | null;
    try {
      certPem = await getCertForKid(header.kid);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch Firebase public keys';
      console.error('[Firebase JWT Cert Fetch FAIL]', msg);
      return { ok: false, status: 502, error: 'Could not fetch Firebase signing certificates.' };
    }

    if (!certPem) {
      return { ok: false, status: 401, error: 'Unknown Firebase token signing key ID.' };
    }

    try {
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${encodedHeader}.${encodedPayload}`);
      verifier.end();
      const signatureBuf = Buffer.from(encodedSignature, 'base64url');
      const isSignatureValid = verifier.verify(certPem, signatureBuf);
      if (!isSignatureValid) {
        return { ok: false, status: 401, error: 'Firebase ID token signature verification failed.' };
      }
    } catch {
      return { ok: false, status: 401, error: 'Firebase ID token signature verification failed.' };
    }

    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const emailVerified = payload.email_verified === true;
    const isAdminClaim = payload.admin === true;

    return {
      ok: true,
      claims: {
        uid: sub,
        email,
        emailVerified,
        isAdminClaim,
        iss,
        aud,
        exp,
        iat,
        authTime,
        rawClaims: payload,
      },
    };
  }

  return {
    verifyIdToken,
    clearCache: () => {
      cache = null;
    },
  };
}
