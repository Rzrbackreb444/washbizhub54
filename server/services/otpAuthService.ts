/**
 * Server-Side Email OTP Authentication & Grand Stage Exits Team Account Service.
 *
 * Security invariants:
 * - Bootstrapped Master account: n.kremers@grandstageexits.com (cannot be deleted or demoted)
 * - Bootstrapped Verified Users: c.kipp@grandstageexits.com, info@grandstageexits.com
 * - 6-digit OTPs generated with crypto.randomInt(100000, 1000000)
 * - OTPs are NEVER stored in plaintext; hashed with per-challenge random salt + scrypt
 * - Constant-time verification via crypto.timingSafeEqual
 * - 10-minute TTL, single-use, max 5 failed attempts per challenge, 45s resend cooldown
 * - Session Bearer tokens signed with HMAC-SHA256 using AUTH_SESSION_SECRET (in-memory random fallback)
 * - Explicit JTI revocation on logout + live account-active re-check on every request
 */

import crypto from 'node:crypto';
import {
  GRAND_STAGE_TEAM_SEED,
  MASTER_ACCOUNT_EMAIL,
  type TeamAccountRole,
} from '../../src/lib/admin-access.ts';

export type { TeamAccountRole };

export interface TeamAccountRecord {
  email: string;
  name: string;
  role: TeamAccountRole;
  verified: boolean;
  active: boolean;
  protected: boolean;
  canSendToAnyone: boolean;
  createdAtIso: string;
  lastLoginAtIso: string | null;
}

export interface VerifiedOtpSessionClaims {
  sub: string;
  email: string;
  name: string;
  role: TeamAccountRole;
  verified: true;
  canSendToAnyone: true;
  jti: string;
  iat: number;
  exp: number;
}

interface PendingOtpChallenge {
  email: string;
  saltHex: string;
  hashHex: string;
  createdAtMs: number;
  expiresAtMs: number;
  attempts: number;
}

interface EmailRequestWindow {
  timestamps: number[];
  lastSentAtMs: number;
}

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds
export const OTP_EMAIL_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const OTP_EMAIL_MAX_REQUESTS = 5;
export const OTP_SESSION_TTL_SEC = 24 * 60 * 60; // 24 hours
export const OTP_TOKEN_PREFIX = 'wbh_otp.';

const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(secretOverride?: string): string {
  const configured = (secretOverride ?? process.env.AUTH_SESSION_SECRET ?? '').trim();
  return configured.length >= 16 ? configured : FALLBACK_SESSION_SECRET;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashOtpCode(code: string, saltHex: string): string {
  return crypto.scryptSync(code, saltHex, 32).toString('hex');
}

function constantTimeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export class OtpAuthService {
  private readonly accounts = new Map<string, TeamAccountRecord>();
  private readonly challenges = new Map<string, PendingOtpChallenge>();
  private readonly emailRequestWindows = new Map<string, EmailRequestWindow>();
  private readonly revokedJtis = new Map<string, number>(); // jti -> expiresAtMs
  private readonly sessionSecretOverride?: string;
  private readonly nowFn: () => number;
  private readonly cooldownMs: number;

  constructor(options?: {
    sessionSecret?: string;
    nowFn?: () => number;
    cooldownMs?: number;
  }) {
    this.sessionSecretOverride = options?.sessionSecret;
    this.nowFn = options?.nowFn ?? (() => Date.now());
    this.cooldownMs = options?.cooldownMs ?? OTP_RESEND_COOLDOWN_MS;
    this.seedDefaultAccounts();
  }

  private seedDefaultAccounts(): void {
    const createdAtIso = new Date(this.nowFn()).toISOString();
    for (const seed of GRAND_STAGE_TEAM_SEED) {
      const normalized = normalizeEmail(seed.email);
      this.accounts.set(normalized, {
        email: normalized,
        name: seed.name,
        role: seed.role,
        verified: seed.verified,
        active: true,
        protected: seed.protected,
        canSendToAnyone: true,
        createdAtIso,
        lastLoginAtIso: null,
      });
    }
  }

  private pruneExpiredState(now: number): void {
    for (const [email, challenge] of this.challenges.entries()) {
      if (challenge.expiresAtMs <= now) {
        this.challenges.delete(email);
      }
    }
    for (const [jti, expMs] of this.revokedJtis.entries()) {
      if (expMs <= now) {
        this.revokedJtis.delete(jti);
      }
    }
  }

  getAccount(email: string): TeamAccountRecord | null {
    const record = this.accounts.get(normalizeEmail(email));
    return record ? { ...record } : null;
  }

  listAccounts(): TeamAccountRecord[] {
    return Array.from(this.accounts.values())
      .map((acc) => ({ ...acc }))
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'master' ? -1 : 1;
        return a.email.localeCompare(b.email);
      });
  }

  upsertAccount(input: {
    email: string;
    name: string;
    role: TeamAccountRole;
    active?: boolean;
  }): { ok: true; account: TeamAccountRecord } | { ok: false; status: number; error: string } {
    const normalized = normalizeEmail(input.email);
    const existing = this.accounts.get(normalized);

    if (normalized === MASTER_ACCOUNT_EMAIL) {
      if (input.role !== 'master' || input.active === false) {
        return {
          ok: false,
          status: 400,
          error: `Master account (${MASTER_ACCOUNT_EMAIL}) cannot be demoted or deactivated.`,
        };
      }
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    const updated: TeamAccountRecord = {
      email: normalized,
      name: input.name.trim().slice(0, 120) || existing?.name || normalized.split('@')[0],
      role: normalized === MASTER_ACCOUNT_EMAIL ? 'master' : input.role,
      verified: true,
      active: normalized === MASTER_ACCOUNT_EMAIL ? true : (input.active ?? existing?.active ?? true),
      protected: normalized === MASTER_ACCOUNT_EMAIL,
      canSendToAnyone: true,
      createdAtIso: existing?.createdAtIso ?? nowIso,
      lastLoginAtIso: existing?.lastLoginAtIso ?? null,
    };

    this.accounts.set(normalized, updated);
    if (!updated.active) {
      this.challenges.delete(normalized);
    }
    return { ok: true, account: { ...updated } };
  }

  removeAccount(
    email: string
  ): { ok: true; removedEmail: string } | { ok: false; status: number; error: string } {
    const normalized = normalizeEmail(email);
    if (normalized === MASTER_ACCOUNT_EMAIL) {
      return {
        ok: false,
        status: 400,
        error: `Master account (${MASTER_ACCOUNT_EMAIL}) is protected and cannot be removed.`,
      };
    }
    const existing = this.accounts.get(normalized);
    if (!existing) {
      return { ok: false, status: 404, error: `Account ${normalized} was not found.` };
    }
    this.accounts.delete(normalized);
    this.challenges.delete(normalized);
    return { ok: true, removedEmail: normalized };
  }

  /**
   * Issues a single-use 6-digit OTP for a registered, active team account.
   * Returns the plaintext code ONLY to the server route so it can dispatch it via Resend.
   * Never expose `code` in HTTP responses.
   */
  issueOtpChallenge(
    rawEmail: string
  ):
    | {
        ok: true;
        code: string;
        expiresInMinutes: number;
        account: TeamAccountRecord;
      }
    | {
        ok: false;
        status: number;
        error: string;
        retryAfterSec?: number;
      } {
    const now = this.nowFn();
    this.pruneExpiredState(now);

    const email = normalizeEmail(rawEmail);
    const account = this.accounts.get(email);
    if (!account || !account.active || !account.verified) {
      return {
        ok: false,
        status: 403,
        error: `This email (${email}) is not registered as an active Grand Stage Exits OTP account. Contact ${MASTER_ACCOUNT_EMAIL} for access.`,
      };
    }

    const windowState = this.emailRequestWindows.get(email) ?? {
      timestamps: [],
      lastSentAtMs: 0,
    };
    windowState.timestamps = windowState.timestamps.filter(
      (ts) => now - ts < OTP_EMAIL_WINDOW_MS
    );

    if (windowState.lastSentAtMs > 0 && now - windowState.lastSentAtMs < this.cooldownMs) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((this.cooldownMs - (now - windowState.lastSentAtMs)) / 1000)
      );
      return {
        ok: false,
        status: 429,
        error: `Please wait ${retryAfterSec}s before requesting another verification code.`,
        retryAfterSec,
      };
    }

    if (windowState.timestamps.length >= OTP_EMAIL_MAX_REQUESTS) {
      return {
        ok: false,
        status: 429,
        error: 'Too many OTP requests for this account. Wait 15 minutes and try again.',
        retryAfterSec: 60,
      };
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashOtpCode(code, saltHex);

    this.challenges.set(email, {
      email,
      saltHex,
      hashHex,
      createdAtMs: now,
      expiresAtMs: now + OTP_TTL_MS,
      attempts: 0,
    });

    windowState.timestamps.push(now);
    windowState.lastSentAtMs = now;
    this.emailRequestWindows.set(email, windowState);

    return {
      ok: true,
      code,
      expiresInMinutes: Math.round(OTP_TTL_MS / 60_000),
      account: { ...account },
    };
  }

  /**
   * Rolls back the active OTP challenge & cooldown if the email provider fails to deliver.
   */
  rollbackFailedChallenge(rawEmail: string): void {
    const email = normalizeEmail(rawEmail);
    this.challenges.delete(email);
    const windowState = this.emailRequestWindows.get(email);
    if (windowState) {
      windowState.timestamps.pop();
      windowState.lastSentAtMs = 0;
    }
  }

  verifyOtpChallenge(
    rawEmail: string,
    rawCode: string
  ):
    | {
        ok: true;
        token: string;
        claims: VerifiedOtpSessionClaims;
        account: TeamAccountRecord;
      }
    | {
        ok: false;
        status: number;
        error: string;
      } {
    const now = this.nowFn();
    this.pruneExpiredState(now);

    const email = normalizeEmail(rawEmail);
    const code = rawCode.replace(/\s+/g, '').trim();
    if (!/^\d{6}$/.test(code)) {
      return { ok: false, status: 400, error: 'Enter the 6-digit numeric verification code.' };
    }

    const account = this.accounts.get(email);
    if (!account || !account.active || !account.verified) {
      this.challenges.delete(email);
      return {
        ok: false,
        status: 403,
        error: 'This account is not active for OTP sign-in.',
      };
    }

    const challenge = this.challenges.get(email);
    if (!challenge) {
      return {
        ok: false,
        status: 401,
        error: 'No active verification code found. Request a new 6-digit code.',
      };
    }

    if (challenge.expiresAtMs <= now) {
      this.challenges.delete(email);
      return {
        ok: false,
        status: 401,
        error: 'Verification code expired. Request a new 6-digit code.',
      };
    }

    const candidateHash = hashOtpCode(code, challenge.saltHex);
    const matches = constantTimeHexEqual(candidateHash, challenge.hashHex);

    if (!matches) {
      challenge.attempts += 1;
      if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
        this.challenges.delete(email);
        return {
          ok: false,
          status: 429,
          error: 'Too many invalid attempts. This code has been invalidated—request a fresh OTP.',
        };
      }
      const remaining = OTP_MAX_ATTEMPTS - challenge.attempts;
      return {
        ok: false,
        status: 401,
        error: `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      };
    }

    // Single-use: destroy challenge immediately upon match
    this.challenges.delete(email);

    const nowSec = Math.floor(now / 1000);
    account.lastLoginAtIso = new Date(now).toISOString();
    this.accounts.set(email, account);

    const claims: VerifiedOtpSessionClaims = {
      sub: `otp:${email}`,
      email: account.email,
      name: account.name,
      role: account.role,
      verified: true,
      canSendToAnyone: true,
      jti: crypto.randomBytes(16).toString('hex'),
      iat: nowSec,
      exp: nowSec + OTP_SESSION_TTL_SEC,
    };

    const token = this.signSessionToken(claims);
    return {
      ok: true,
      token,
      claims,
      account: { ...account },
    };
  }

  private signSessionToken(claims: VerifiedOtpSessionClaims): string {
    const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', getSessionSecret(this.sessionSecretOverride))
      .update(encoded)
      .digest('base64url');
    return `${OTP_TOKEN_PREFIX}${encoded}.${sig}`;
  }

  isOtpTokenFormat(token: string): boolean {
    return token.startsWith(OTP_TOKEN_PREFIX);
  }

  verifySessionToken(
    rawToken: string
  ):
    | { ok: true; claims: VerifiedOtpSessionClaims; account: TeamAccountRecord }
    | { ok: false; status: number; error: string } {
    const token = rawToken.trim();
    if (!token.startsWith(OTP_TOKEN_PREFIX)) {
      return { ok: false, status: 401, error: 'Unsupported OTP session token format.' };
    }

    const body = token.slice(OTP_TOKEN_PREFIX.length);
    const dotIdx = body.indexOf('.');
    if (dotIdx <= 0 || dotIdx === body.length - 1) {
      return { ok: false, status: 401, error: 'Malformed OTP session token.' };
    }

    const encoded = body.slice(0, dotIdx);
    const providedSig = body.slice(dotIdx + 1);
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret(this.sessionSecretOverride))
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(expectedSig, 'utf8');
    const b = Buffer.from(providedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, status: 401, error: 'Invalid OTP session signature.' };
    }

    let claims: VerifiedOtpSessionClaims;
    try {
      claims = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8')
      ) as VerifiedOtpSessionClaims;
    } catch {
      return { ok: false, status: 401, error: 'Corrupted OTP session payload.' };
    }

    const nowMs = this.nowFn();
    const nowSec = Math.floor(nowMs / 1000);
    if (!claims || typeof claims.exp !== 'number' || claims.exp <= nowSec) {
      return { ok: false, status: 401, error: 'OTP session expired. Please sign in again.' };
    }

    if (!claims.jti || this.revokedJtis.has(claims.jti)) {
      return { ok: false, status: 401, error: 'OTP session has been signed out.' };
    }

    const account = this.accounts.get(normalizeEmail(claims.email || ''));
    if (!account || !account.active || !account.verified) {
      return {
        ok: false,
        status: 403,
        error: 'Team account access has been revoked. Contact Master Admin.',
      };
    }

    return {
      ok: true,
      claims: {
        ...claims,
        role: account.role,
        name: account.name,
      },
      account: { ...account },
    };
  }

  revokeSessionToken(rawToken: string): boolean {
    const verified = this.verifySessionToken(rawToken);
    if (!verified.ok) return false;
    this.revokedJtis.set(verified.claims.jti, verified.claims.exp * 1000);
    return true;
  }
}

export const otpAuthService = new OtpAuthService();
