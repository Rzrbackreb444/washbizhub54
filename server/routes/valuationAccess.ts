import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

export const FREE_DAILY_VALUATION_RUNS = 3;
export const AUTOMATIC_GRACE_RUNS = 1;
export const EMAIL_UNLOCK_BONUS_RUNS = 5;
const BURST_WINDOW_MS = 60_000;
const BURST_MAX_REQUESTS = 18;
const MAX_LEAD_LOG_ENTRIES = 500;

export const NICK_ADVISOR_CONTACT = {
  name: 'Nick Kremers',
  role: 'Laundromat Valuation & Exit Advisor',
  email: 'nick@washbizhub.com',
  ctaLabel: 'Email Nick directly (nick@washbizhub.com)',
  mailtoHref:
    'mailto:nick@washbizhub.com?subject=WashBizHub%20Valuation%20Review%20Request',
} as const;

const BOT_UA_PATTERNS: readonly RegExp[] = [
  /\b(?:scrapy|curl|wget|httpie|python-requests|python-urllib|go-http-client|libwww-perl|java\/\d|okhttp|axios\/\d|node-fetch|undici|headlesschrome|phantomjs|slimerjs|puppeteer|playwright|selenium|ahrefsbot|semrushbot|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|ccbot|bingbot|googlebot)\b/i,
];

const TrackRunSchema = z.object({
  address: z.string().trim().min(3).max(240),
  fingerprintHash: z.string().trim().max(128).optional().default(''),
  source: z.enum(['calculator', 'home_form']).optional().default('calculator'),
  dealStructure: z.enum(['business_only', 'business_and_real_estate']).optional().default('business_only'),
  annualGrossRevenue: z.number().finite().min(0).max(100_000_000),
  sellerReportedSde: z.number().finite().min(0).max(50_000_000),
  annualRent: z.number().finite().min(0).max(50_000_000).optional().default(0),
  asIsTarget: z.number().finite().min(0).max(200_000_000),
  impliedMultiple: z.number().finite().min(0).max(20).optional().default(0),
  cleanbiGrade: z.string().trim().max(32).optional().default(''),
  confidencePct: z.number().finite().min(0).max(100).optional().default(0),
});

const UnlockEmailSchema = z.object({
  email: z.string().trim().email().max(160),
  name: z.string().trim().max(100).optional().default(''),
  fingerprintHash: z.string().trim().max(128).optional().default(''),
  address: z.string().trim().max(240).optional().default(''),
  asIsTarget: z.number().finite().min(0).max(200_000_000).optional(),
});

export interface ValuationLeadSignal {
  id: string;
  timestampIso: string;
  ipHash: string;
  maskedIp: string;
  fingerprintHash: string;
  source: 'calculator' | 'home_form';
  address: string;
  dealStructure: string;
  annualGrossRevenue: number;
  sellerReportedSde: number;
  annualRent: number;
  asIsTarget: number;
  impliedMultiple: number;
  cleanbiGrade: string;
  confidencePct: number;
  email: string | null;
  contactName: string | null;
  accessTier: 'free' | 'grace' | 'email_unlocked' | 'quota_reached';
}

interface DailyIpQuotaBucket {
  dayKey: string;
  distinctStoreKeys: Set<string>;
  emailUnlocked: boolean;
  email: string | null;
  bonusRunsGranted: number;
  lastSeenMs: number;
}

export interface ValuationAccessRouterDeps {
  verifyAdmin?: (req: Request) => Promise<{ isAdmin: boolean; email: string | null }>;
  onLeadLogged?: (signal: ValuationLeadSignal) => void;
}

function getRawClientIp(req: Request): string {
  const forwarded = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  return forwarded || req.ip || req.socket.remoteAddress || 'unknown';
}

export function hashClientIp(rawIp: string): string {
  const secret = process.env.TEMPLATE_SIGNING_SECRET || 'wbh-valuation-ip-salt';
  return crypto.createHmac('sha256', secret).update(rawIp).digest('hex').slice(0, 32);
}

export function maskClientIp(rawIp: string): string {
  const cleaned = rawIp.replace(/^::ffff:/, '').trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned)) {
    const parts = cleaned.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.***`;
  }
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').slice(0, 3);
    return `${parts.join(':')}::***`;
  }
  return 'unknown';
}

function normalizeStoreKey(address: string): string {
  return address
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 120);
}

function getUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function isLikelyBotRequest(req: Request): { blocked: boolean; reason?: string } {
  const ua = String(req.headers['user-agent'] || '').trim();
  if (!ua) {
    return { blocked: true, reason: 'missing_user_agent' };
  }
  for (const pattern of BOT_UA_PATTERNS) {
    if (pattern.test(ua)) {
      return { blocked: true, reason: 'automated_user_agent' };
    }
  }
  return { blocked: false };
}

export function createValuationAccessRouter(deps: ValuationAccessRouterDeps = {}): Router {
  const router = Router();
  const dailyBuckets = new Map<string, DailyIpQuotaBucket>();
  const burstWindows = new Map<string, number[]>();
  const leadSignals: ValuationLeadSignal[] = [];

  function pruneOldBuckets(todayKey: string) {
    if (dailyBuckets.size > 5_000) {
      for (const [key, bucket] of dailyBuckets.entries()) {
        if (bucket.dayKey !== todayKey) dailyBuckets.delete(key);
      }
    }
  }

  function checkBurstAllowed(ipHash: string, nowMs: number): boolean {
    const history = burstWindows.get(ipHash) ?? [];
    const recent = history.filter((t) => nowMs - t < BURST_WINDOW_MS);
    if (recent.length >= BURST_MAX_REQUESTS) {
      burstWindows.set(ipHash, recent);
      return false;
    }
    recent.push(nowMs);
    burstWindows.set(ipHash, recent);
    return true;
  }

  function getOrCreateBucket(ipHash: string, nowMs: number): DailyIpQuotaBucket {
    const dayKey = getUtcDayKey(nowMs);
    pruneOldBuckets(dayKey);
    const key = `${dayKey}:${ipHash}`;
    const existing = dailyBuckets.get(key);
    if (existing) {
      existing.lastSeenMs = nowMs;
      return existing;
    }
    const created: DailyIpQuotaBucket = {
      dayKey,
      distinctStoreKeys: new Set<string>(),
      emailUnlocked: false,
      email: null,
      bonusRunsGranted: 0,
      lastSeenMs: nowMs,
    };
    dailyBuckets.set(key, created);
    return created;
  }

  function computeQuotaSummary(bucket: DailyIpQuotaBucket) {
    const usedRuns = bucket.distinctStoreKeys.size;
    const baseAllowed = FREE_DAILY_VALUATION_RUNS + AUTOMATIC_GRACE_RUNS;
    const totalAllowed = baseAllowed + bucket.bonusRunsGranted;
    const freeRemaining = Math.max(0, FREE_DAILY_VALUATION_RUNS - usedRuns);
    const graceRemaining =
      usedRuns >= FREE_DAILY_VALUATION_RUNS
        ? Math.max(0, baseAllowed - usedRuns)
        : AUTOMATIC_GRACE_RUNS;
    const totalRemaining = Math.max(0, totalAllowed - usedRuns);

    let status: 'free' | 'grace' | 'email_unlocked' | 'quota_reached' = 'free';
    if (bucket.emailUnlocked && usedRuns <= totalAllowed) {
      status = 'email_unlocked';
    } else if (usedRuns <= FREE_DAILY_VALUATION_RUNS) {
      status = 'free';
    } else if (usedRuns <= baseAllowed) {
      status = 'grace';
    } else {
      status = 'quota_reached';
    }

    return {
      status,
      usedRuns,
      freeLimit: FREE_DAILY_VALUATION_RUNS,
      graceLimit: AUTOMATIC_GRACE_RUNS,
      totalAllowed,
      freeRemaining,
      graceRemaining,
      totalRemaining,
      emailUnlocked: bucket.emailUnlocked,
      emailCaptureAvailable: !bucket.emailUnlocked,
      nickContact: NICK_ADVISOR_CONTACT,
    };
  }

  function appendLead(signal: ValuationLeadSignal) {
    leadSignals.unshift(signal);
    if (leadSignals.length > MAX_LEAD_LOG_ENTRIES) {
      leadSignals.length = MAX_LEAD_LOG_ENTRIES;
    }
    deps.onLeadLogged?.(signal);
    try {
      console.log(
        JSON.stringify({
          timestamp: signal.timestampIso,
          level: 'info',
          event: 'bov_valuation_run_lead',
          source: signal.source,
          ipHash: signal.ipHash,
          maskedIp: signal.maskedIp,
          address: signal.address,
          asIsTarget: signal.asIsTarget,
          annualGrossRevenue: signal.annualGrossRevenue,
          sellerReportedSde: signal.sellerReportedSde,
          accessTier: signal.accessTier,
          hasEmail: Boolean(signal.email),
        })
      );
    } catch {
      // Ignore logging serialization failures
    }
  }

  router.get('/access-status', (req: Request, res: Response) => {
    const bot = isLikelyBotRequest(req);
    if (bot.blocked) {
      return res.status(403).json({
        error: 'Automated scraping is blocked. Use a standard browser or contact nick@washbizhub.com for bulk valuation licensing.',
        code: bot.reason,
      });
    }
    const nowMs = Date.now();
    const rawIp = getRawClientIp(req);
    const ipHash = hashClientIp(rawIp);
    const bucket = getOrCreateBucket(ipHash, nowMs);
    return res.json({
      ok: true,
      ...computeQuotaSummary(bucket),
    });
  });

  router.post('/track-run', (req: Request, res: Response) => {
    const bot = isLikelyBotRequest(req);
    if (bot.blocked) {
      return res.status(403).json({
        error: 'Automated scraping is blocked. Contact nick@washbizhub.com for commercial API access.',
        code: bot.reason,
      });
    }

    const nowMs = Date.now();
    const rawIp = getRawClientIp(req);
    const ipHash = hashClientIp(rawIp);
    const maskedIp = maskClientIp(rawIp);

    if (!checkBurstAllowed(ipHash, nowMs)) {
      return res.status(429).json({
        error: 'Too many rapid valuation requests. Please wait a minute and try again.',
        code: 'burst_rate_limited',
        nickContact: NICK_ADVISOR_CONTACT,
      });
    }

    const parsed = TrackRunSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid valuation run payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
    }

    const payload = parsed.data;
    const bucket = getOrCreateBucket(ipHash, nowMs);
    const storeKey = normalizeStoreKey(payload.address);
    const alreadyValuedThisStore = bucket.distinctStoreKeys.has(storeKey);
    const baseAllowed = FREE_DAILY_VALUATION_RUNS + AUTOMATIC_GRACE_RUNS;
    const totalAllowed = baseAllowed + bucket.bonusRunsGranted;

    let quotaBlockedNewStore = false;
    if (!alreadyValuedThisStore) {
      if (bucket.distinctStoreKeys.size < totalAllowed) {
        bucket.distinctStoreKeys.add(storeKey);
      } else {
        quotaBlockedNewStore = true;
      }
    }

    const summary = computeQuotaSummary(bucket);
    const effectiveStatus: ValuationLeadSignal['accessTier'] = quotaBlockedNewStore
      ? 'quota_reached'
      : summary.status;

    const signal: ValuationLeadSignal = {
      id: `lead_${crypto.randomBytes(6).toString('hex')}`,
      timestampIso: new Date(nowMs).toISOString(),
      ipHash,
      maskedIp,
      fingerprintHash: payload.fingerprintHash.slice(0, 64),
      source: payload.source,
      address: payload.address,
      dealStructure: payload.dealStructure,
      annualGrossRevenue: Math.round(payload.annualGrossRevenue),
      sellerReportedSde: Math.round(payload.sellerReportedSde),
      annualRent: Math.round(payload.annualRent),
      asIsTarget: Math.round(payload.asIsTarget),
      impliedMultiple: Number(payload.impliedMultiple.toFixed(2)),
      cleanbiGrade: payload.cleanbiGrade,
      confidencePct: Math.round(payload.confidencePct),
      email: bucket.email,
      contactName: null,
      accessTier: effectiveStatus,
    };
    appendLead(signal);

    const notice =
      effectiveStatus === 'grace'
        ? `Automatic grace run active (${summary.usedRuns} of ${baseAllowed} free stores today) so your valuation is never interrupted. Enter your email to unlock ${EMAIL_UNLOCK_BONUS_RUNS} more runs today, or email Nick for a full advisor review.`
        : effectiveStatus === 'quota_reached'
          ? `You've used all ${baseAllowed} daily free store runs from this IP. Enter your email below for ${EMAIL_UNLOCK_BONUS_RUNS} additional runs today, unlock the Seller Valuation Packet, or contact Nick directly.`
          : null;

    return res.json({
      ok: true,
      allowed: !quotaBlockedNewStore,
      sameStoreReedit: alreadyValuedThisStore,
      ...summary,
      status: effectiveStatus,
      notice,
    });
  });

  router.post('/unlock-email', (req: Request, res: Response) => {
    const bot = isLikelyBotRequest(req);
    if (bot.blocked) {
      return res.status(403).json({
        error: 'Automated requests are not allowed.',
        code: bot.reason,
      });
    }

    const nowMs = Date.now();
    const rawIp = getRawClientIp(req);
    const ipHash = hashClientIp(rawIp);
    const maskedIp = maskClientIp(rawIp);

    if (!checkBurstAllowed(ipHash, nowMs)) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a minute and try again.',
        code: 'burst_rate_limited',
      });
    }

    const parsed = UnlockEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please enter a valid email address.',
      });
    }

    const bucket = getOrCreateBucket(ipHash, nowMs);
    bucket.emailUnlocked = true;
    bucket.email = parsed.data.email.toLowerCase();
    bucket.bonusRunsGranted = Math.max(bucket.bonusRunsGranted, EMAIL_UNLOCK_BONUS_RUNS);

    appendLead({
      id: `lead_${crypto.randomBytes(6).toString('hex')}`,
      timestampIso: new Date(nowMs).toISOString(),
      ipHash,
      maskedIp,
      fingerprintHash: parsed.data.fingerprintHash.slice(0, 64),
      source: 'calculator',
      address: parsed.data.address || '(email unlock)',
      dealStructure: 'business_only',
      annualGrossRevenue: 0,
      sellerReportedSde: 0,
      annualRent: 0,
      asIsTarget: Math.round(parsed.data.asIsTarget ?? 0),
      impliedMultiple: 0,
      cleanbiGrade: '',
      confidencePct: 0,
      email: bucket.email,
      contactName: parsed.data.name || null,
      accessTier: 'email_unlocked',
    });

    return res.json({
      ok: true,
      unlocked: true,
      message: `Unlocked ${EMAIL_UNLOCK_BONUS_RUNS} additional store valuations today. Need Nick to review your numbers? Reach him anytime at ${NICK_ADVISOR_CONTACT.email}.`,
      ...computeQuotaSummary(bucket),
    });
  });

  // Admin-only read endpoint for logged valuation lead signals (never exposed publicly)
  router.get('/admin/lead-signals', async (req: Request, res: Response) => {
    if (!deps.verifyAdmin) {
      return res.status(403).json({ error: 'Admin verification is not configured.' });
    }
    const auth = await deps.verifyAdmin(req);
    if (!auth.isAdmin) {
      return res.status(403).json({ error: 'Admin authorization required.' });
    }
    return res.json({
      ok: true,
      count: leadSignals.length,
      leads: leadSignals.slice(0, 100),
    });
  });

  return router;
}
