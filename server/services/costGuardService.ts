/**
 * Cost-Protection & Caching Layer for Google Maps Platform & Gemini AI:
 *  1. Persistent 14-day CLEANBI™ address lookup cache in Firestore (`cleanbi_address_cache`)
 *     using native Firestore Map/Array fields (zero JSON strings) with an in-memory LRU mirror
 *     so repeat lookups on the same address cost $0 in Google Maps API calls.
 *  2. Persistent UTC daily spend/usage caps stored in Firestore (`rate_limit_buckets`) for:
 *     - Fresh Google Maps CLEANBI lookups (`DAILY_MAX_MAPS_LOOKUPS`, default 250/day)
 *     - Live Gemini Diagnostics photo/symptom calls (`DAILY_MAX_GEMINI_DIAGNOSTICS`, default 150/day)
 *     - Per-user daily Gemini Diagnostics cap (`DAILY_USER_DIAGNOSTICS_CAP`, default 15/day)
 *     - Live Gemini Omni video generations (`DAILY_MAX_GEMINI_VIDEO`, default 3/day)
 *  3. Admin telemetry snapshot exposing live daily usage vs. caps.
 */

import crypto from 'node:crypto';
import type { CleanbiLiveLookupResponse } from '../cleanbi-maps.ts';
import {
  FirestoreRateAndQuotaStore,
  type FirestoreRestValue,
  type PersistentQuotaBackend,
} from './firestoreRateAndQuotaStore.ts';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_CACHE_TTL_DAYS = 30;
const MAX_MEMORY_CACHE_ENTRIES = 250;

export interface CostGuardLimits {
  cacheTtlDays: number;
  dailyMaxMapsLookups: number;
  dailyMaxGeminiDiagnostics: number;
  dailyUserDiagnosticsCap: number;
  dailyMaxGeminiVideo: number;
}

export interface CachedCleanbiResult {
  payload: CleanbiLiveLookupResponse;
  cachedAtMs: number;
  expiresAtMs: number;
  source: 'memory' | 'firestore';
}

export interface DailyCapCheckResult {
  allowed: boolean;
  usedToday: number;
  dailyLimit: number;
  remainingToday: number;
  retryAfterSec: number;
  utcDate: string;
}

export interface CostGuardSummary {
  utcDate: string;
  limits: CostGuardLimits;
  usageToday: {
    freshMapsLookups: number;
    cachedMapsHits: number;
    geminiDiagnostics: number;
    geminiVideoGenerations: number;
  };
  estimatedSpendTodayUsd: {
    googleMapsUsd: number;
    geminiUsd: number;
    totalUsd: number;
    savedByCacheUsd: number;
  };
}

function parsePositiveIntEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function resolveCostGuardLimits(
  env: Record<string, string | undefined> = process.env
): CostGuardLimits {
  return {
    cacheTtlDays: parsePositiveIntEnv(env.CLEANBI_CACHE_TTL_DAYS, 14, 1, MAX_CACHE_TTL_DAYS),
    dailyMaxMapsLookups: parsePositiveIntEnv(env.DAILY_MAX_MAPS_LOOKUPS, 250, 1, 50_000),
    dailyMaxGeminiDiagnostics: parsePositiveIntEnv(env.DAILY_MAX_GEMINI_DIAGNOSTICS, 150, 1, 50_000),
    dailyUserDiagnosticsCap: parsePositiveIntEnv(env.DAILY_USER_DIAGNOSTICS_CAP, 15, 1, 1_000),
    dailyMaxGeminiVideo: parsePositiveIntEnv(env.DAILY_MAX_GEMINI_VIDEO, 3, 1, 100),
  };
}

export function getUtcDateKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function normalizeCleanbiCacheAddress(address: string): string {
  return address
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9\s,.\-#/]/g, '')
    .slice(0, 240);
}

export function computeCleanbiCacheDocId(normalizedAddress: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`cleanbi_v1:${normalizedAddress}`)
    .digest('hex')
    .slice(0, 40);
  return `cc_${digest}`;
}

export function toFirestoreValue(value: unknown): FirestoreRestValue {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }
  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { nullValue: null };
    if (Number.isInteger(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (typeof value === 'string') {
    return { stringValue: value };
  }
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value.map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof value === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

export function fromFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if (typeof val.booleanValue === 'boolean') return val.booleanValue;
  if (typeof val.stringValue === 'string') return val.stringValue;
  if (val.integerValue !== undefined) {
    const parsed = Number.parseInt(val.integerValue, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof val.doubleValue === 'number') return val.doubleValue;
  if (val.arrayValue) {
    const items = val.arrayValue.values ?? [];
    return items.map((item) => fromFirestoreValue(item));
  }
  if (val.mapValue) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function readIntField(
  fields: Record<string, FirestoreRestValue> | null,
  key: string,
  fallback = 0
): number {
  const val = fields?.[key];
  if (!val) return fallback;
  const raw =
    val.integerValue !== undefined ? Number.parseInt(val.integerValue, 10) : val.doubleValue;
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function isValidCachedCleanbiPayload(candidate: unknown): candidate is CleanbiLiveLookupResponse {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  return (
    obj.enrichmentMode === 'live_google_maps' &&
    typeof obj.formattedAddress === 'string' &&
    obj.formattedAddress.length >= 2 &&
    typeof obj.gradeResult === 'object' &&
    obj.gradeResult !== null &&
    Array.isArray(obj.competitors)
  );
}

function prunePayloadForCache(payload: CleanbiLiveLookupResponse): CleanbiLiveLookupResponse {
  // Keep cached documents compact (<100KB, well under Firestore's 1MB limit)
  return {
    ...payload,
    competitors: Array.isArray(payload.competitors) ? payload.competitors.slice(0, 25) : [],
  };
}

export class CleanbiAddressCacheStore {
  private readonly backend: PersistentQuotaBackend | null;
  private readonly nowMs: () => number;
  private readonly ttlDays: number;
  private readonly memoryCache = new Map<
    string,
    { payload: CleanbiLiveLookupResponse; cachedAtMs: number; expiresAtMs: number }
  >();

  constructor(options: {
    backend: PersistentQuotaBackend | null;
    ttlDays?: number;
    nowMs?: () => number;
  }) {
    this.backend = options.backend;
    this.ttlDays = Math.max(1, Math.min(MAX_CACHE_TTL_DAYS, options.ttlDays ?? 14));
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  private setMemoryEntry(
    docId: string,
    entry: { payload: CleanbiLiveLookupResponse; cachedAtMs: number; expiresAtMs: number }
  ): void {
    if (this.memoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey) this.memoryCache.delete(oldestKey);
    }
    this.memoryCache.set(docId, entry);
  }

  async get(rawAddress: string): Promise<CachedCleanbiResult | null> {
    const normalized = normalizeCleanbiCacheAddress(rawAddress);
    if (normalized.length < 2) return null;
    const docId = computeCleanbiCacheDocId(normalized);
    const now = this.nowMs();

    const memHit = this.memoryCache.get(docId);
    if (memHit && memHit.expiresAtMs > now) {
      return { ...memHit, source: 'memory' };
    }
    if (memHit && memHit.expiresAtMs <= now) {
      this.memoryCache.delete(docId);
    }

    if (!this.backend) return null;

    const fields = await this.backend.getDocument('cleanbi_address_cache', docId);
    if (!fields) return null;

    const cachedAtMs = readIntField(fields, 'cachedAtMs', 0);
    const expiresAtMs = readIntField(fields, 'expiresAtMs', 0);
    if (expiresAtMs <= now || cachedAtMs <= 0) {
      return null;
    }

    const decoded = fromFirestoreValue(fields.payload);
    if (!isValidCachedCleanbiPayload(decoded)) {
      return null;
    }

    const entry = { payload: decoded, cachedAtMs, expiresAtMs };
    this.setMemoryEntry(docId, entry);
    return { ...entry, source: 'firestore' };
  }

  async set(rawAddress: string, result: CleanbiLiveLookupResponse): Promise<boolean> {
    // Never cache fallback / error responses — only verified live Google Maps + Census results
    if (result.enrichmentMode !== 'live_google_maps') {
      return false;
    }

    const normalized = normalizeCleanbiCacheAddress(rawAddress);
    if (normalized.length < 2) return false;

    const now = this.nowMs();
    const expiresAtMs = now + this.ttlDays * MS_PER_DAY;
    const compact = prunePayloadForCache(result);
    const formattedAddress = (compact.formattedAddress || rawAddress).trim().slice(0, 240);

    const keysToWrite = new Set<string>([normalized]);
    const normalizedFormatted = normalizeCleanbiCacheAddress(formattedAddress);
    if (normalizedFormatted.length >= 2) {
      keysToWrite.add(normalizedFormatted);
    }

    let wroteAny = false;
    for (const keyAddr of keysToWrite) {
      const docId = computeCleanbiCacheDocId(keyAddr);
      this.setMemoryEntry(docId, {
        payload: compact,
        cachedAtMs: now,
        expiresAtMs,
      });
      wroteAny = true;

      if (this.backend) {
        const payloadField = toFirestoreValue(compact);
        if (payloadField.mapValue) {
          await this.backend.upsertDocument('cleanbi_address_cache', docId, {
            id: { stringValue: docId },
            normalizedAddress: { stringValue: keyAddr },
            formattedAddress: { stringValue: formattedAddress },
            cachedAtMs: { integerValue: String(now) },
            expiresAtMs: { integerValue: String(expiresAtMs) },
            payload: payloadField,
          });
        }
      }
    }

    return wroteAny;
  }
}

export class CostGuardService {
  private readonly quotaStore: FirestoreRateAndQuotaStore;
  private readonly nowMs: () => number;
  private readonly limits: CostGuardLimits;
  private readonly cacheHitsByDate = new Map<string, number>();
  public readonly addressCache: CleanbiAddressCacheStore;

  constructor(options: {
    quotaStore: FirestoreRateAndQuotaStore;
    limits?: Partial<CostGuardLimits>;
    nowMs?: () => number;
  }) {
    this.quotaStore = options.quotaStore;
    this.nowMs = options.nowMs ?? (() => Date.now());
    const defaults = resolveCostGuardLimits();
    this.limits = {
      ...defaults,
      ...options.limits,
    };
    this.addressCache = new CleanbiAddressCacheStore({
      backend: options.quotaStore.getBackend(),
      ttlDays: this.limits.cacheTtlDays,
      nowMs: this.nowMs,
    });
  }

  getLimits(): CostGuardLimits {
    return { ...this.limits };
  }

  recordCleanbiCacheHit(): void {
    const day = getUtcDateKey(this.nowMs());
    this.cacheHitsByDate.set(day, (this.cacheHitsByDate.get(day) ?? 0) + 1);
  }

  private async consumeDailyBucket(
    scope: string,
    identifier: string,
    limit: number
  ): Promise<DailyCapCheckResult> {
    const now = this.nowMs();
    const utcDate = getUtcDateKey(now);
    const result = await this.quotaStore.checkRateLimit({
      scope,
      identifier: `${identifier}:${utcDate}`,
      limit,
      windowMs: MS_PER_DAY,
    });
    return {
      allowed: result.allowed,
      usedToday: result.count,
      dailyLimit: result.limit,
      remainingToday: Math.max(0, result.limit - result.count),
      retryAfterSec: result.retryAfterSec,
      utcDate,
    };
  }

  async consumeDailyMapsLookup(): Promise<DailyCapCheckResult> {
    return this.consumeDailyBucket(
      'daily_cap:google_maps_cleanbi',
      'global',
      this.limits.dailyMaxMapsLookups
    );
  }

  async consumeDailyGeminiDiagnostics(params: {
    uid: string;
    bypassUserCap: boolean;
  }): Promise<
    | {
        allowed: true;
        globalUsedToday: number;
        globalLimit: number;
        userUsedToday: number;
        userLimit: number | null;
        remainingToday: number | null;
      }
    | {
        allowed: false;
        reason: 'global_daily_cap' | 'user_daily_cap';
        retryAfterSec: number;
        usedToday: number;
        dailyLimit: number;
      }
  > {
    // 1. Check per-user daily cap first (unless Admin or Pro subscriber)
    let userUsedToday = 0;
    let userLimit: number | null = null;
    let remainingToday: number | null = null;

    if (!params.bypassUserCap) {
      const userCheck = await this.consumeDailyBucket(
        'daily_cap:gemini_diag_user',
        params.uid,
        this.limits.dailyUserDiagnosticsCap
      );
      if (!userCheck.allowed) {
        return {
          allowed: false,
          reason: 'user_daily_cap',
          retryAfterSec: userCheck.retryAfterSec,
          usedToday: userCheck.usedToday,
          dailyLimit: userCheck.dailyLimit,
        };
      }
      userUsedToday = userCheck.usedToday;
      userLimit = userCheck.dailyLimit;
      remainingToday = userCheck.remainingToday;
    }

    // 2. Always enforce global daily Gemini budget cap
    const globalCheck = await this.consumeDailyBucket(
      'daily_cap:gemini_diagnostics',
      'global',
      this.limits.dailyMaxGeminiDiagnostics
    );
    if (!globalCheck.allowed) {
      return {
        allowed: false,
        reason: 'global_daily_cap',
        retryAfterSec: globalCheck.retryAfterSec,
        usedToday: globalCheck.usedToday,
        dailyLimit: globalCheck.dailyLimit,
      };
    }

    return {
      allowed: true,
      globalUsedToday: globalCheck.usedToday,
      globalLimit: globalCheck.dailyLimit,
      userUsedToday,
      userLimit,
      remainingToday,
    };
  }

  async consumeDailyGeminiVideo(): Promise<DailyCapCheckResult> {
    return this.consumeDailyBucket(
      'daily_cap:gemini_video',
      'global',
      this.limits.dailyMaxGeminiVideo
    );
  }

  async getDailySummary(): Promise<CostGuardSummary> {
    const utcDate = getUtcDateKey(this.nowMs());
    const [freshMapsLookups, geminiDiagnostics, geminiVideoGenerations] = await Promise.all([
      this.quotaStore.getRateLimitCount({
        scope: 'daily_cap:google_maps_cleanbi',
        identifier: `global:${utcDate}`,
      }),
      this.quotaStore.getRateLimitCount({
        scope: 'daily_cap:gemini_diagnostics',
        identifier: `global:${utcDate}`,
      }),
      this.quotaStore.getRateLimitCount({
        scope: 'daily_cap:gemini_video',
        identifier: `global:${utcDate}`,
      }),
    ]);

    const cachedMapsHits = this.cacheHitsByDate.get(utcDate) ?? 0;
    // Conservative blended estimates: ~$0.06/fresh Maps lookup, ~$0.01/Gemini diagnostic, ~$0.10/video
    const googleMapsUsd = Number((freshMapsLookups * 0.06).toFixed(2));
    const geminiUsd = Number((geminiDiagnostics * 0.01 + geminiVideoGenerations * 0.1).toFixed(2));
    const savedByCacheUsd = Number((cachedMapsHits * 0.06).toFixed(2));

    return {
      utcDate,
      limits: this.getLimits(),
      usageToday: {
        freshMapsLookups,
        cachedMapsHits,
        geminiDiagnostics,
        geminiVideoGenerations,
      },
      estimatedSpendTodayUsd: {
        googleMapsUsd,
        geminiUsd,
        totalUsd: Number((googleMapsUsd + geminiUsd).toFixed(2)),
        savedByCacheUsd,
      },
    };
  }
}
