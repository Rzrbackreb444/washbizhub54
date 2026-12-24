/**
 * Persistent Firestore-backed Rate Limit Bucket, CLEANBI™ Free Grade Quota,
 * and Stripe Webhook Event Idempotency Store.
 *
 * Replaces process-local in-memory Maps (`rateBuckets`, `cleanbiIpAnonymousCounts`,
 * `cleanbiEmailAccountCounts`, `fulfilledStripeSessionIds`) so rate limits,
 * free CLEANBI quotas, and Stripe webhook deduplication survive server restarts
 * and multi-instance scaling.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
  resetAtMs: number;
  retryAfterSec: number;
}

export interface EmailQuotaRecord {
  gradesUsed: number;
  addresses: string[];
  unlockedAt: number;
}

export type StripeWebhookClaimStatus = 'processing' | 'fulfilled' | 'failed';

export const STRIPE_WEBHOOK_STALE_PROCESSING_MS = 5 * 60 * 1000;

interface LocalWebhookClaimState {
  status: StripeWebhookClaimStatus;
  eventType: string;
  processedAtMs: number;
  lastError?: string;
}

export interface PersistentQuotaBackend {
  getDocument(collection: string, docId: string): Promise<Record<string, FirestoreRestValue> | null>;
  upsertDocument(
    collection: string,
    docId: string,
    fields: Record<string, FirestoreRestValue>,
    options?: { mustNotExist?: boolean }
  ): Promise<{ ok: boolean; alreadyExists?: boolean; status?: number }>;
}

export interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

function hashDocKey(prefix: string, rawKey: string): string {
  const digest = crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 40);
  return `${prefix}_${digest}`;
}

function readFirebaseRestConfig(): { dbPath: string; apiKey: string } | null {
  try {
    const cfgPath = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as {
      projectId?: string;
      apiKey?: string;
      firestoreDatabaseId?: string;
    };
    const dbId =
      parsed.firestoreDatabaseId || 'ai-studio-washbizhub1-363f386e-732c-4d59-af95-0f33bebcb141';
    if (!parsed.projectId || !parsed.apiKey || !dbId) return null;
    return {
      dbPath: `projects/${parsed.projectId}/databases/${dbId}`,
      apiKey: parsed.apiKey,
    };
  } catch {
    return null;
  }
}

export function createFirestoreRestQuotaBackend(
  fetchImpl: typeof fetch = fetch
): PersistentQuotaBackend | null {
  const cfg = readFirebaseRestConfig();
  if (!cfg) return null;

  const TIMEOUT_MS = 3500;

  return {
    async getDocument(collection, docId) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const url = `https://firestore.googleapis.com/v1/${cfg.dbPath}/documents/${encodeURIComponent(
          collection
        )}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`;
        const resp = await fetchImpl(url, { method: 'GET', signal: controller.signal });
        if (resp.status === 404) return null;
        if (!resp.ok) return null;
        const json = (await resp.json()) as { fields?: Record<string, FirestoreRestValue> };
        return json.fields ?? null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    },

    async upsertDocument(collection, docId, fields, options) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const url = `https://firestore.googleapis.com/v1/${cfg.dbPath}/documents:commit?key=${encodeURIComponent(
          cfg.apiKey
        )}`;
        const write: Record<string, unknown> = {
          update: {
            name: `${cfg.dbPath}/documents/${collection}/${docId}`,
            fields,
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        };
        if (options?.mustNotExist) {
          write.currentDocument = { exists: false };
        }
        const resp = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ writes: [write] }),
          signal: controller.signal,
        });
        if (resp.status === 409 || resp.status === 400) {
          const text = await resp.text().catch(() => '');
          if (options?.mustNotExist && /ALREADY_EXISTS|FAILED_PRECONDITION/i.test(text)) {
            return { ok: false, alreadyExists: true, status: resp.status };
          }
          return { ok: false, status: resp.status };
        }
        return { ok: resp.ok, status: resp.status };
      } catch {
        return { ok: false };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

function readInt(fields: Record<string, FirestoreRestValue> | null, key: string, fallback = 0): number {
  const val = fields?.[key];
  if (!val) return fallback;
  const raw = val.integerValue !== undefined ? Number.parseInt(val.integerValue, 10) : val.doubleValue;
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function readString(
  fields: Record<string, FirestoreRestValue> | null,
  key: string,
  fallback = ''
): string {
  const val = fields?.[key]?.stringValue;
  return typeof val === 'string' && val.length > 0 ? val : fallback;
}

function readStringArray(fields: Record<string, FirestoreRestValue> | null, key: string): string[] {
  const values = fields?.[key]?.arrayValue?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((v) => (typeof v.stringValue === 'string' ? v.stringValue : ''))
    .filter(Boolean);
}

export class FirestoreRateAndQuotaStore {
  private readonly backend: PersistentQuotaBackend | null;
  private readonly nowMs: () => number;
  // Local mirror used only as an ephemeral resilience layer when Firestore is unreachable
  private readonly fallbackRateBuckets = new Map<string, { count: number; resetAtMs: number }>();
  private readonly fallbackIpCounts = new Map<string, number>();
  private readonly fallbackEmailCounts = new Map<string, EmailQuotaRecord>();
  private readonly fallbackWebhookStates = new Map<string, LocalWebhookClaimState>();

  constructor(options?: {
    backend?: PersistentQuotaBackend | null;
    nowMs?: () => number;
  }) {
    this.backend = options && 'backend' in options ? (options.backend ?? null) : createFirestoreRestQuotaBackend();
    this.nowMs = options?.nowMs ?? (() => Date.now());
  }

  getBackend(): PersistentQuotaBackend | null {
    return this.backend;
  }

  /**
   * Read-only lookup of the current active count for a sliding/daily window bucket.
   */
  async getRateLimitCount(params: { scope: string; identifier: string }): Promise<number> {
    const now = this.nowMs();
    const docId = hashDocKey('rl', `${params.scope}:${params.identifier}`);
    if (this.backend) {
      const existing = await this.backend.getDocument('rate_limit_buckets', docId);
      const existingResetAt = readInt(existing, 'resetAtMs', 0);
      if (existing && existingResetAt > now) {
        return readInt(existing, 'count', 0);
      }
      return 0;
    }
    const local = this.fallbackRateBuckets.get(docId);
    if (local && local.resetAtMs > now) {
      return local.count;
    }
    return 0;
  }

  /**
   * Persistent sliding-window rate limiter stored in `rate_limit_buckets/{docId}`.
   */
  async checkRateLimit(params: {
    scope: string;
    identifier: string;
    limit: number;
    windowMs?: number;
  }): Promise<RateLimitResult> {
    const now = this.nowMs();
    const windowMs = Math.max(1000, params.windowMs ?? 15 * 60 * 1000);
    const limit = Math.max(1, params.limit);
    const docId = hashDocKey('rl', `${params.scope}:${params.identifier}`);

    let currentCount = 0;
    let resetAtMs = now + windowMs;

    if (this.backend) {
      const existing = await this.backend.getDocument('rate_limit_buckets', docId);
      const existingResetAt = readInt(existing, 'resetAtMs', 0);
      const existingCount = readInt(existing, 'count', 0);
      if (existing && existingResetAt > now) {
        currentCount = existingCount;
        resetAtMs = existingResetAt;
      } else if (!existing) {
        // Backend read failed / doc missing: fall back to the local mirror
        // instead of resetting the count to zero on every request during
        // a Firestore outage.
        const local = this.fallbackRateBuckets.get(docId);
        if (local && local.resetAtMs > now) {
          currentCount = local.count;
          resetAtMs = local.resetAtMs;
        }
      }
    } else {
      const local = this.fallbackRateBuckets.get(docId);
      if (local && local.resetAtMs > now) {
        currentCount = local.count;
        resetAtMs = local.resetAtMs;
      }
    }

    if (currentCount >= limit) {
      return {
        allowed: false,
        count: currentCount,
        limit,
        resetAtMs,
        retryAfterSec: Math.max(1, Math.ceil((resetAtMs - now) / 1000)),
      };
    }

    const nextCount = currentCount + 1;
    this.fallbackRateBuckets.set(docId, { count: nextCount, resetAtMs });

    if (this.backend) {
      await this.backend.upsertDocument('rate_limit_buckets', docId, {
        id: { stringValue: docId },
        scope: { stringValue: params.scope.slice(0, 64) },
        count: { integerValue: String(nextCount) },
        resetAtMs: { integerValue: String(resetAtMs) },
      });
    }

    return {
      allowed: true,
      count: nextCount,
      limit,
      resetAtMs,
      retryAfterSec: 0,
    };
  }

  /**
   * Reads persisted anonymous IP CLEANBI™ free grade count from `cleanbi_ip_quotas/{docId}`.
   */
  async getIpAnonymousCount(ipHash: string): Promise<number> {
    const docId = hashDocKey('cip', ipHash);
    const local = this.fallbackIpCounts.get(docId) ?? 0;
    if (!this.backend) return local;
    const fields = await this.backend.getDocument('cleanbi_ip_quotas', docId);
    const persisted = readInt(fields, 'gradesUsed', 0);
    const merged = Math.max(local, persisted);
    this.fallbackIpCounts.set(docId, merged);
    return merged;
  }

  /**
   * Persists monotonically incremented anonymous IP CLEANBI™ count.
   */
  async incrementIpAnonymousCount(ipHash: string, floorCount = 0): Promise<number> {
    const docId = hashDocKey('cip', ipHash);
    const current = await this.getIpAnonymousCount(ipHash);
    const next = Math.max(current, floorCount) + 1;
    this.fallbackIpCounts.set(docId, next);

    if (this.backend) {
      await this.backend.upsertDocument('cleanbi_ip_quotas', docId, {
        id: { stringValue: docId },
        gradesUsed: { integerValue: String(next) },
      });
    }
    return next;
  }

  /**
   * Reads persisted email CLEANBI™ free grade quota from `cleanbi_email_quotas/{docId}`.
   */
  async getEmailQuota(email: string): Promise<EmailQuotaRecord | null> {
    const clean = email.trim().toLowerCase();
    if (!clean) return null;
    const docId = hashDocKey('cem', clean);
    const local = this.fallbackEmailCounts.get(docId) ?? null;

    if (!this.backend) return local;
    const fields = await this.backend.getDocument('cleanbi_email_quotas', docId);
    if (!fields) return local;

    const persisted: EmailQuotaRecord = {
      gradesUsed: readInt(fields, 'gradesUsed', 0),
      addresses: readStringArray(fields, 'addresses'),
      unlockedAt: readInt(fields, 'unlockedAtMs', this.nowMs()),
    };

    const merged: EmailQuotaRecord = local
      ? {
          gradesUsed: Math.max(local.gradesUsed, persisted.gradesUsed),
          addresses: Array.from(new Set([...persisted.addresses, ...local.addresses])).slice(0, 20),
          unlockedAt: Math.min(local.unlockedAt, persisted.unlockedAt),
        }
      : persisted;

    this.fallbackEmailCounts.set(docId, merged);
    return merged;
  }

  /**
   * Upserts persisted email CLEANBI™ quota with monotonic `gradesUsed`.
   */
  async upsertEmailQuota(email: string, record: EmailQuotaRecord): Promise<EmailQuotaRecord> {
    const clean = email.trim().toLowerCase();
    const docId = hashDocKey('cem', clean);
    const existing = await this.getEmailQuota(clean);
    const merged: EmailQuotaRecord = {
      gradesUsed: Math.max(existing?.gradesUsed ?? 0, record.gradesUsed),
      addresses: Array.from(new Set([...(existing?.addresses ?? []), ...record.addresses])).slice(0, 20),
      unlockedAt: existing?.unlockedAt ?? record.unlockedAt,
    };
    this.fallbackEmailCounts.set(docId, merged);

    if (this.backend) {
      await this.backend.upsertDocument('cleanbi_email_quotas', docId, {
        id: { stringValue: docId },
        gradesUsed: { integerValue: String(merged.gradesUsed) },
        unlockedAtMs: { integerValue: String(merged.unlockedAt) },
        addresses: {
          arrayValue: {
            values: merged.addresses.slice(0, 20).map((a) => ({ stringValue: a.slice(0, 220) })),
          },
        },
      });
    }
    return merged;
  }

  /**
   * Atomically claims a Stripe webhook event/session key in `stripe_webhook_events/{docId}`
   * using a 3-state claim ledger (`processing` -> `fulfilled` | `failed`):
   * - Fresh key: atomically created with `status: 'processing'` (`mustNotExist: true`).
   * - Already `fulfilled`: rejected (`claimed: false`) forever.
   * - Currently `processing` and fresh (<5 min): rejected (`claimed: false`) to prevent concurrent double-fulfillment.
   * - `failed` OR stale `processing` (>=5 min): reclaimed cleanly to `processing` so Stripe retries succeed.
   */
  async claimStripeWebhookKey(
    dedupKey: string,
    eventType: string
  ): Promise<{ claimed: boolean; status?: StripeWebhookClaimStatus; reclaimed?: boolean }> {
    const docId = hashDocKey('swe', dedupKey);
    const now = this.nowMs();
    const safeEventType = eventType.slice(0, 80);

    const local = this.fallbackWebhookStates.get(docId);
    if (local) {
      if (local.status === 'fulfilled') {
        return { claimed: false, status: 'fulfilled' };
      }
      if (
        local.status === 'processing' &&
        now - local.processedAtMs < STRIPE_WEBHOOK_STALE_PROCESSING_MS
      ) {
        return { claimed: false, status: 'processing' };
      }
    }

    if (this.backend) {
      const createResult = await this.backend.upsertDocument(
        'stripe_webhook_events',
        docId,
        {
          id: { stringValue: docId },
          eventType: { stringValue: safeEventType },
          status: { stringValue: 'processing' },
          processedAtMs: { integerValue: String(now) },
        },
        { mustNotExist: true }
      );

      if (createResult.ok) {
        this.fallbackWebhookStates.set(docId, {
          status: 'processing',
          eventType: safeEventType,
          processedAtMs: now,
        });
        return { claimed: true, status: 'processing' };
      }

      // Already exists (or transient write failure) — inspect current persisted state
      const existing = await this.backend.getDocument('stripe_webhook_events', docId);
      if (existing) {
        // Legacy docs written before status field existed are treated as immutable fulfilled
        const rawStatus = readString(existing, 'status', 'fulfilled');
        const existingStatus: StripeWebhookClaimStatus =
          rawStatus === 'processing' || rawStatus === 'failed' || rawStatus === 'fulfilled'
            ? rawStatus
            : 'fulfilled';
        const existingProcessedAtMs = readInt(existing, 'processedAtMs', 0);

        if (existingStatus === 'fulfilled') {
          this.fallbackWebhookStates.set(docId, {
            status: 'fulfilled',
            eventType: readString(existing, 'eventType', safeEventType),
            processedAtMs: existingProcessedAtMs || now,
          });
          return { claimed: false, status: 'fulfilled' };
        }

        const isStaleProcessing =
          existingStatus === 'processing' &&
          existingProcessedAtMs > 0 &&
          now - existingProcessedAtMs >= STRIPE_WEBHOOK_STALE_PROCESSING_MS;

        if (existingStatus === 'processing' && !isStaleProcessing) {
          this.fallbackWebhookStates.set(docId, {
            status: 'processing',
            eventType: readString(existing, 'eventType', safeEventType),
            processedAtMs: existingProcessedAtMs || now,
          });
          return { claimed: false, status: 'processing' };
        }

        // Reclaim a `failed` or stale `processing` event so Stripe's retry can fulfill it
        const reclaimResult = await this.backend.upsertDocument('stripe_webhook_events', docId, {
          id: { stringValue: docId },
          eventType: { stringValue: safeEventType },
          status: { stringValue: 'processing' },
          processedAtMs: { integerValue: String(now) },
        });
        if (reclaimResult.ok) {
          this.fallbackWebhookStates.set(docId, {
            status: 'processing',
            eventType: safeEventType,
            processedAtMs: now,
          });
          return { claimed: true, status: 'processing', reclaimed: true };
        }
        return { claimed: false, status: existingStatus };
      }
    }

    this.fallbackWebhookStates.set(docId, {
      status: 'processing',
      eventType: safeEventType,
      processedAtMs: now,
    });
    return {
      claimed: true,
      status: 'processing',
      reclaimed: Boolean(local && (local.status === 'failed' || local.status === 'processing')),
    };
  }

  /**
   * Transitions a claimed Stripe webhook key to `fulfilled` AFTER fulfillment succeeds.
   */
  async completeStripeWebhookKey(dedupKey: string, eventType: string): Promise<void> {
    const docId = hashDocKey('swe', dedupKey);
    const now = this.nowMs();
    const safeEventType = eventType.slice(0, 80);

    this.fallbackWebhookStates.set(docId, {
      status: 'fulfilled',
      eventType: safeEventType,
      processedAtMs: now,
    });

    if (this.backend) {
      await this.backend.upsertDocument('stripe_webhook_events', docId, {
        id: { stringValue: docId },
        eventType: { stringValue: safeEventType },
        status: { stringValue: 'fulfilled' },
        processedAtMs: { integerValue: String(now) },
      });
    }
  }

  /**
   * Releases a claimed Stripe webhook key by marking it `failed` so Stripe retries
   * will reclaim and execute fulfillment rather than being locked out.
   */
  async failStripeWebhookKey(
    dedupKey: string,
    eventType: string,
    errorMessage?: string
  ): Promise<void> {
    const docId = hashDocKey('swe', dedupKey);
    const now = this.nowMs();
    const safeEventType = eventType.slice(0, 80);
    const sanitizedError = (errorMessage || 'Fulfillment error')
      .replace(/(sk_|rk_|pk_|whsec_|re_)[A-Za-z0-9_]+/g, '[REDACTED]')
      .slice(0, 280);

    this.fallbackWebhookStates.set(docId, {
      status: 'failed',
      eventType: safeEventType,
      processedAtMs: now,
      lastError: sanitizedError,
    });

    if (this.backend) {
      await this.backend.upsertDocument('stripe_webhook_events', docId, {
        id: { stringValue: docId },
        eventType: { stringValue: safeEventType },
        status: { stringValue: 'failed' },
        processedAtMs: { integerValue: String(now) },
        lastError: { stringValue: sanitizedError },
      });
    }
  }
}
