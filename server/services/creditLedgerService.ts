import crypto from 'node:crypto';
import { z } from 'zod';
import {
  CREDIT_PACKS,
  type CreditPackId,
  type CreditPackSpec,
} from '../../src/config/pricing.ts';

export const creditPackCheckoutSchema = z
  .object({
    packId: z.enum(['pack_5', 'pack_15']),
    returnUrl: z.string().trim().max(500).optional(),
    clientRequestId: z.string().trim().max(120).optional(),
  })
  .strict();

export type CreditPackCheckoutRequest = z.infer<typeof creditPackCheckoutSchema>;

export const creditSessionSyncSchema = z
  .object({
    sessionId: z
      .string()
      .trim()
      .min(8, 'Valid Stripe sessionId is required.')
      .max(200)
      .regex(/^cs_[a-zA-Z0-9_]+$/, 'Invalid Stripe Checkout session ID format.'),
  })
  .strict();

export interface CreditTransactionRecord {
  sessionId: string;
  uid: string;
  packId: CreditPackId;
  creditsDelta: number;
  amountCents: number;
  customerEmail: string;
  type: 'purchase' | 'consume';
  address?: string;
  createdAt: string;
}

export interface CreditGrantInput {
  sessionId: string;
  uid: string;
  packId: CreditPackId;
  creditsToAdd: number;
  amountCents: number;
  customerEmail: string;
  authToken?: string;
}

export interface CreditGrantResult {
  granted: boolean;
  duplicate: boolean;
  uid: string;
  creditsAdded: number;
  balanceAfter: number;
  sessionId: string;
}

export interface CreditConsumeResult {
  ok: boolean;
  code?: 'INSUFFICIENT_CREDITS' | 'INVALID_USER';
  uid: string;
  deducted: number;
  remainingCredits: number;
}

export interface PendingEmailCreditGrant {
  sessionId: string;
  email: string;
  packId: CreditPackId;
  creditsToAdd: number;
  amountCents: number;
  createdAt: string;
}

export interface CreditLedgerStore {
  getBalance(uid: string, authToken?: string): Promise<number>;
  hasTransaction(sessionId: string): Promise<boolean>;
  grantIdempotently(input: CreditGrantInput): Promise<CreditGrantResult>;
  recordPendingEmailGrant?(input: {
    sessionId: string;
    email: string;
    packId: CreditPackId;
    creditsToAdd: number;
    amountCents: number;
  }): Promise<{ queued: boolean; duplicate: boolean }>;
  claimPendingEmailGrants?(params: {
    uid: string;
    email: string;
    authToken?: string;
  }): Promise<{ claimedCount: number; creditsAdded: number; balanceAfter: number }>;
  consumeOneAtomically(params: {
    uid: string;
    address?: string;
    authToken?: string;
  }): Promise<CreditConsumeResult>;
}

/**
 * Resolves authoritative CLEANBI™ credit pack & credit quantity from a Stripe Payment Link
 * checkout amount (including Stripe cross-sell bundle combinations like $49 + $119 = $168 -> 20 credits).
 * Never trusts client-supplied credit counts.
 */
export function resolveCreditPackFromPaymentLinkAmount(
  amountCents: number | null | undefined
): { packId: CreditPackId; creditsToAdd: number } | null {
  if (typeof amountCents !== 'number' || !Number.isFinite(amountCents) || amountCents <= 0) {
    return null;
  }
  const rounded = Math.round(amountCents);
  const p5 = CREDIT_PACKS.pack_5.priceCents; // 4900
  const p15 = CREDIT_PACKS.pack_15.priceCents; // 11900

  // Solve exact non-negative integer combinations: a * 11900 + b * 4900 === rounded (up to 10 packs each)
  for (let count15 = 10; count15 >= 0; count15--) {
    const rem = rounded - count15 * p15;
    if (rem < 0) continue;
    if (rem % p5 === 0) {
      const count5 = rem / p5;
      if (count5 >= 0 && count5 <= 10 && count15 + count5 > 0) {
        return {
          packId: count15 > 0 ? 'pack_15' : 'pack_5',
          creditsToAdd: count15 * CREDIT_PACKS.pack_15.credits + count5 * CREDIT_PACKS.pack_5.credits,
        };
      }
    }
  }
  return null;
}

/**
 * Resolves authoritative server-side credit pack specification.
 * Never trusts client-supplied credit quantities or dollar prices.
 */
export function resolveCreditPackSpec(packId: CreditPackId): CreditPackSpec {
  return CREDIT_PACKS[packId];
}

/**
 * Resolves the optional Stripe Price ID from server environment variables
 * (`STRIPE_PRICE_PACK_5` or `STRIPE_PRICE_PACK_15`).
 */
export function resolveCreditPackStripePriceId(
  packId: CreditPackId,
  env: Record<string, string | undefined> = process.env
): string | null {
  const pack = CREDIT_PACKS[packId];
  const raw = env[pack.envPriceKey]?.trim();
  if (!raw || !raw.startsWith('price_')) return null;
  return raw;
}

/**
 * Generates a deterministic Stripe Checkout idempotency key for credit pack purchases
 * to block double-tap duplicate charges on mobile and desktop.
 */
export function buildCreditPackIdempotencyKey(params: {
  uid: string;
  packId: CreditPackId;
  clientRequestId?: string;
  nowMs?: number;
}): string {
  const dedupToken =
    params.clientRequestId?.trim() ||
    String(Math.floor((params.nowMs ?? Date.now()) / (2 * 60 * 1000)));
  const digest = crypto
    .createHash('sha256')
    .update(`${params.uid.trim()}|${params.packId}|${dedupToken}`)
    .digest('hex')
    .slice(0, 32);
  return `wbh_cred_${digest}`;
}

/**
 * Sanitizes an optional client-supplied `returnUrl` to block open redirects or
 * `javascript:` payloads. Allows safe relative app paths (`/`, `/pricing`, etc.)
 * or URLs matching `appBaseUrl`'s exact origin.
 */
export function sanitizeCreditReturnUrl(
  rawReturnUrl: string | undefined,
  appBaseUrl: string
): string {
  const cleanBase = appBaseUrl.replace(/\/+$/, '');
  if (!rawReturnUrl || !rawReturnUrl.trim()) {
    return `${cleanBase}/`;
  }
  const trimmed = rawReturnUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${cleanBase}${trimmed}`;
  }
  try {
    const parsedBase = new URL(cleanBase);
    const parsedCandidate = new URL(trimmed);
    if (
      parsedCandidate.origin === parsedBase.origin &&
      (parsedCandidate.protocol === 'http:' || parsedCandidate.protocol === 'https:')
    ) {
      return `${parsedCandidate.origin}${parsedCandidate.pathname}${parsedCandidate.search}`;
    }
  } catch {
    // Fall through to safe default
  }
  return `${cleanBase}/`;
}

/**
 * Appends Stripe Checkout success/cancel query parameters cleanly to a sanitized return URL.
 */
export function buildCreditCheckoutReturnUrls(params: {
  returnUrl?: string;
  appBaseUrl: string;
  packId: CreditPackId;
}): { successUrl: string; cancelUrl: string } {
  const safeBase = sanitizeCreditReturnUrl(params.returnUrl, params.appBaseUrl);
  const successParsed = new URL(safeBase);
  successParsed.searchParams.set('credits_checkout', 'success');
  successParsed.searchParams.set('pack', params.packId);
  // Keep Stripe's `{CHECKOUT_SESSION_ID}` template literal unescaped
  const successSep = successParsed.search ? '&' : '?';
  const successUrl = `${successParsed.origin}${successParsed.pathname}${successParsed.search}${successSep}session_id={CHECKOUT_SESSION_ID}`;

  const cancelParsed = new URL(safeBase);
  cancelParsed.searchParams.set('credits_checkout', 'cancelled');
  cancelParsed.searchParams.set('pack', params.packId);

  return {
    successUrl,
    cancelUrl: cancelParsed.toString(),
  };
}

/**
 * Atomic, mutex-serialized in-memory Credit Ledger store with optional external persistence hooks
 * (e.g., Firestore REST adapter). Guarantees:
 * - Zero duplicate credit grants for the same Stripe `sessionId`.
 * - Atomic decrement by 1 with strict non-negative floor (never drops below 0).
 */
export class InMemoryCreditLedgerStore implements CreditLedgerStore {
  private readonly balances = new Map<string, number>();
  private readonly transactions = new Map<string, CreditTransactionRecord>();
  private readonly pendingEmailGrants = new Map<string, PendingEmailCreditGrant>();
  private readonly locks = new Map<string, Promise<void>>();

  private readonly hooks: {
    readRemoteBalance?: (uid: string, authToken?: string) => Promise<number | null>;
    persistGrant?: (
      tx: CreditTransactionRecord,
      nextBalance: number,
      authToken?: string
    ) => Promise<void>;
    persistConsume?: (
      uid: string,
      nextBalance: number,
      address?: string,
      authToken?: string
    ) => Promise<void>;
  };

  constructor(
    hooks: {
      readRemoteBalance?: (uid: string, authToken?: string) => Promise<number | null>;
      persistGrant?: (
        tx: CreditTransactionRecord,
        nextBalance: number,
        authToken?: string
      ) => Promise<void>;
      persistConsume?: (
        uid: string,
        nextBalance: number,
        address?: string,
        authToken?: string
      ) => Promise<void>;
    } = {}
  ) {
    this.hooks = hooks;
  }

  private async withUserLock<T>(uid: string, task: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(uid) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => current);
    this.locks.set(uid, chained);
    await prev;
    try {
      return await task();
    } finally {
      release();
      if (this.locks.get(uid) === chained) {
        this.locks.delete(uid);
      }
    }
  }

  private async ensureHydratedBalance(uid: string, authToken?: string): Promise<number> {
    const existing = this.balances.get(uid);
    if (existing !== undefined) return existing;

    if (this.hooks.readRemoteBalance) {
      try {
        const remote = await this.hooks.readRemoteBalance(uid, authToken);
        if (typeof remote === 'number' && Number.isFinite(remote) && remote >= 0) {
          const floored = Math.floor(remote);
          this.balances.set(uid, floored);
          return floored;
        }
      } catch {
        // Fallback to 0 if remote read fails
      }
    }

    this.balances.set(uid, 0);
    return 0;
  }

  async getBalance(uid: string, authToken?: string): Promise<number> {
    const cleanUid = uid.trim();
    if (!cleanUid) return 0;
    return this.withUserLock(cleanUid, async () => {
      // Refresh from Firestore when an authenticated token is supplied and no local mutations are pending
      if (this.hooks.readRemoteBalance && authToken) {
        try {
          const remote = await this.hooks.readRemoteBalance(cleanUid, authToken);
          if (typeof remote === 'number' && Number.isFinite(remote) && remote >= 0) {
            const currentLocal = this.balances.get(cleanUid);
            if (currentLocal === undefined) {
              this.balances.set(cleanUid, Math.floor(remote));
            } else {
              // Use higher of authoritative remote or in-flight webhook grant so webhook credits are never overwritten by stale reads
              this.balances.set(cleanUid, Math.max(currentLocal, Math.floor(remote)));
            }
          }
        } catch {
          // Keep current local balance
        }
      }
      return this.ensureHydratedBalance(cleanUid, authToken);
    });
  }

  async hasTransaction(sessionId: string): Promise<boolean> {
    return this.transactions.has(sessionId.trim());
  }

  async grantIdempotently(input: CreditGrantInput): Promise<CreditGrantResult> {
    const cleanUid = input.uid.trim();
    const cleanSessionId = input.sessionId.trim();
    const creditsToAdd = Math.max(0, Math.floor(input.creditsToAdd));

    if (!cleanUid || !cleanSessionId || creditsToAdd <= 0) {
      throw new Error('Invalid credit grant payload.');
    }

    return this.withUserLock(cleanUid, async () => {
      const currentBalance = await this.ensureHydratedBalance(cleanUid, input.authToken);
      if (this.transactions.has(cleanSessionId)) {
        return {
          granted: false,
          duplicate: true,
          uid: cleanUid,
          creditsAdded: 0,
          balanceAfter: currentBalance,
          sessionId: cleanSessionId,
        };
      }

      const nextBalance = currentBalance + creditsToAdd;
      const tx: CreditTransactionRecord = {
        sessionId: cleanSessionId,
        uid: cleanUid,
        packId: input.packId,
        creditsDelta: creditsToAdd,
        amountCents: Math.max(0, Math.round(input.amountCents)),
        customerEmail: input.customerEmail.trim().toLowerCase(),
        type: 'purchase',
        createdAt: new Date().toISOString(),
      };

      this.transactions.set(cleanSessionId, tx);
      this.balances.set(cleanUid, nextBalance);

      if (this.hooks.persistGrant) {
        try {
          await this.hooks.persistGrant(tx, nextBalance, input.authToken);
        } catch (err) {
          console.error('[creditLedger] Remote persistGrant failed:', err);
        }
      }

      return {
        granted: true,
        duplicate: false,
        uid: cleanUid,
        creditsAdded: creditsToAdd,
        balanceAfter: nextBalance,
        sessionId: cleanSessionId,
      };
    });
  }

  async consumeOneAtomically(params: {
    uid: string;
    address?: string;
    authToken?: string;
  }): Promise<CreditConsumeResult> {
    const cleanUid = params.uid.trim();
    if (!cleanUid) {
      return {
        ok: false,
        code: 'INVALID_USER',
        uid: '',
        deducted: 0,
        remainingCredits: 0,
      };
    }

    return this.withUserLock(cleanUid, async () => {
      const currentBalance = await this.ensureHydratedBalance(cleanUid, params.authToken);
      if (currentBalance < 1) {
        return {
          ok: false,
          code: 'INSUFFICIENT_CREDITS',
          uid: cleanUid,
          deducted: 0,
          remainingCredits: 0,
        };
      }

      const nextBalance = currentBalance - 1;
      this.balances.set(cleanUid, nextBalance);

      if (this.hooks.persistConsume) {
        try {
          await this.hooks.persistConsume(
            cleanUid,
            nextBalance,
            params.address,
            params.authToken
          );
        } catch (err) {
          console.error('[creditLedger] Remote persistConsume failed:', err);
        }
      }

      return {
        ok: true,
        uid: cleanUid,
        deducted: 1,
        remainingCredits: nextBalance,
      };
    });
  }

  async recordPendingEmailGrant(input: {
    sessionId: string;
    email: string;
    packId: CreditPackId;
    creditsToAdd: number;
    amountCents: number;
  }): Promise<{ queued: boolean; duplicate: boolean }> {
    const cleanSessionId = input.sessionId.trim();
    const cleanEmail = input.email.trim().toLowerCase();
    const creditsToAdd = Math.max(0, Math.floor(input.creditsToAdd));
    if (!cleanSessionId || !cleanEmail || creditsToAdd <= 0) {
      return { queued: false, duplicate: false };
    }
    if (this.transactions.has(cleanSessionId) || this.pendingEmailGrants.has(cleanSessionId)) {
      return { queued: false, duplicate: true };
    }
    this.pendingEmailGrants.set(cleanSessionId, {
      sessionId: cleanSessionId,
      email: cleanEmail,
      packId: input.packId,
      creditsToAdd,
      amountCents: Math.max(0, Math.round(input.amountCents)),
      createdAt: new Date().toISOString(),
    });
    return { queued: true, duplicate: false };
  }

  async claimPendingEmailGrants(params: {
    uid: string;
    email: string;
    authToken?: string;
  }): Promise<{ claimedCount: number; creditsAdded: number; balanceAfter: number }> {
    const cleanUid = params.uid.trim();
    const cleanEmail = params.email.trim().toLowerCase();
    if (!cleanUid || !cleanEmail) {
      const bal = cleanUid ? await this.getBalance(cleanUid, params.authToken) : 0;
      return { claimedCount: 0, creditsAdded: 0, balanceAfter: bal };
    }

    const matching = Array.from(this.pendingEmailGrants.values()).filter(
      (item) => item.email === cleanEmail
    );
    if (matching.length === 0) {
      const bal = await this.getBalance(cleanUid, params.authToken);
      return { claimedCount: 0, creditsAdded: 0, balanceAfter: bal };
    }

    let claimedCount = 0;
    let creditsAdded = 0;
    let balanceAfter = await this.getBalance(cleanUid, params.authToken);

    for (const grant of matching) {
      this.pendingEmailGrants.delete(grant.sessionId);
      const res = await this.grantIdempotently({
        sessionId: grant.sessionId,
        uid: cleanUid,
        packId: grant.packId,
        creditsToAdd: grant.creditsToAdd,
        amountCents: grant.amountCents,
        customerEmail: cleanEmail,
        authToken: params.authToken,
      });
      balanceAfter = res.balanceAfter;
      if (res.granted) {
        claimedCount += 1;
        creditsAdded += res.creditsAdded;
      }
    }

    return { claimedCount, creditsAdded, balanceAfter };
  }

  /** Inspection helper for unit tests */
  listTransactionsForUser(uid: string): CreditTransactionRecord[] {
    return Array.from(this.transactions.values()).filter((tx) => tx.uid === uid);
  }
}

export async function grantCreditsIdempotently(
  store: CreditLedgerStore,
  input: CreditGrantInput
): Promise<CreditGrantResult> {
  return store.grantIdempotently(input);
}

export async function consumeOneCreditAtomically(
  store: CreditLedgerStore,
  params: { uid: string; address?: string; authToken?: string }
): Promise<CreditConsumeResult> {
  return store.consumeOneAtomically(params);
}
