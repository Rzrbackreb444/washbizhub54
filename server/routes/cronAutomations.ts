import express, { type Request, type Response, type Router } from 'express';
import { z } from 'zod';
import {
  listDripSequencesFromFirestore,
  listUnsubscribedEmailsFromFirestore,
  recordEmailLogInFirestore,
  updateDripSequenceInFirestore,
} from '../firestore-rest.ts';
import {
  getUnsubscribedEmailSet,
  listServerDripSequences,
  processDueDripSequences,
  upsertServerDripSequence,
  verifyCronSecretHeader,
  type ProcessDripRunSummary,
} from '../services/dripQueueService.ts';
import {
  sweepAbandonedCarts,
  type RecoveryOfferPresetId,
} from '../services/analyticsAlertService.ts';
import { getActiveLeadRoutingSettings } from '../webhook-dispatcher.ts';
import type { dispatchViaResend } from '../services/emailService.ts';
import {
  runLeaseReminderSweep,
  type LeaseReminderSweepSummary,
} from '../services/leaseReminderService.ts';
import type { VerifyAdminRequestFn } from './analytics.ts';

export const cronAutomationBodySchema = z.object({
  dryRun: z.boolean().optional().default(false),
  minCartAgeMinutes: z.coerce.number().min(0).max(10080).optional().default(30),
  presetId: z
    .enum(['bonus_credits', 'broker_sanity_check', 'vip_discount', 'custom'])
    .optional()
    .default('vip_discount'),
  promoCode: z
    .string()
    .trim()
    .max(40)
    .regex(/^[a-zA-Z0-9_-]*$/)
    .optional()
    .default('COMEBACK15'),
  nowIso: z.string().datetime().optional(),
});

export interface AutomationCycleResult {
  ranAt: string;
  skippedOverlap: boolean;
  dryRun: boolean;
  drips: ProcessDripRunSummary;
  carts: {
    scanned: number;
    newlyAbandoned: number;
    recoveryEmailsSent: number;
    skippedUnsubscribed: number;
    failedEmails: number;
  };
  leaseReminders: Pick<
    LeaseReminderSweepSummary,
    'evaluatedStores' | 'due90dStores' | 'due30dStores' | 'sent' | 'failed' | 'skippedAlreadySent'
  >;
}

export interface AutomationSchedulerState {
  running: boolean;
  intervalMinutes: number;
  lastRunAt: string | null;
  lastResult: AutomationCycleResult | null;
  lastError: string | null;
  totalRuns: number;
}

const schedulerState: AutomationSchedulerState = {
  running: false,
  intervalMinutes: 30,
  lastRunAt: null,
  lastResult: null,
  lastError: null,
  totalRuns: 0,
};

export function getAutomationSchedulerState(): AutomationSchedulerState {
  return { ...schedulerState };
}

export function resetAutomationSchedulerStateForTests(): void {
  schedulerState.running = false;
  schedulerState.lastRunAt = null;
  schedulerState.lastResult = null;
  schedulerState.lastError = null;
  schedulerState.totalRuns = 0;
}

export async function runAutomationCycle(params: {
  appBaseUrl: string;
  adminAuthToken?: string;
  dryRun?: boolean;
  minCartAgeMinutes?: number;
  presetId?: RecoveryOfferPresetId;
  promoCode?: string;
  nowMs?: number;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Promise<AutomationCycleResult> {
  const ranAt = new Date(params.nowMs ?? Date.now()).toISOString();
  if (schedulerState.running) {
    return {
      ranAt,
      skippedOverlap: true,
      dryRun: Boolean(params.dryRun),
      drips: {
        dryRun: Boolean(params.dryRun),
        checked: 0,
        due: 0,
        sent: 0,
        failed: 0,
        skippedUnsubscribed: 0,
        skippedNotDue: 0,
        skippedCompleted: 0,
        results: [],
      },
      carts: {
        scanned: 0,
        newlyAbandoned: 0,
        recoveryEmailsSent: 0,
        skippedUnsubscribed: 0,
        failedEmails: 0,
      },
      leaseReminders: {
        evaluatedStores: 0,
        due90dStores: 0,
        due30dStores: 0,
        sent: 0,
        failed: 0,
        skippedAlreadySent: 0,
      },
    };
  }

  schedulerState.running = true;
  try {
    const persist = params.persistFirestore !== false;
    const token = params.adminAuthToken?.trim() || '';

    // Merge Firestore + in-memory drip records (prevents cold-start misses when admin/service token is present)
    const remoteSequences =
      persist && token ? await listDripSequencesFromFirestore(token) : [];
    const localSequences = listServerDripSequences();
    const mergedMap = new Map<string, (typeof localSequences)[number]>();
    for (const seq of remoteSequences) mergedMap.set(seq.id, seq);
    for (const seq of localSequences) mergedMap.set(seq.id, seq);

    const remoteUnsubs =
      persist && token ? await listUnsubscribedEmailsFromFirestore(token) : [];
    const mergedUnsubs = new Set<string>([
      ...getUnsubscribedEmailSet(),
      ...remoteUnsubs,
    ]);

    const drips = await processDueDripSequences({
      records: Array.from(mergedMap.values()),
      unsubscribedEmails: mergedUnsubs,
      appBaseUrl: params.appBaseUrl,
      dryRun: Boolean(params.dryRun),
      nowMs: params.nowMs,
      sendEmail: params.sendEmailFn,
      onRecordUpdated: async (record, log) => {
        upsertServerDripSequence(record);
        if (persist) {
          await updateDripSequenceInFirestore(record, token);
          if (log) {
            await recordEmailLogInFirestore(log, token || undefined);
          }
        }
      },
    });

    const routing = getActiveLeadRoutingSettings();
    const shouldEmailCarts = !params.dryRun && routing.autoRecoverAbandonedCarts;

    const carts = await sweepAbandonedCarts({
      minAgeMinutes: params.minCartAgeMinutes ?? 30,
      presetId: params.presetId ?? 'vip_discount',
      promoCode: params.promoCode ?? 'COMEBACK15',
      sendRecoveryEmails: shouldEmailCarts,
      nowMs: params.nowMs,
      appBaseUrl: params.appBaseUrl,
      adminAuthToken: token || undefined,
      sendEmailFn: params.sendEmailFn,
      persistFirestore: persist,
    });

    const leaseSweep = await runLeaseReminderSweep({
      appBaseUrl: params.appBaseUrl,
      dryRun: Boolean(params.dryRun),
      nowMs: params.nowMs,
      adminAuthToken: token || undefined,
      sendEmailFn: params.sendEmailFn,
      persistFirestore: persist,
    });

    const result: AutomationCycleResult = {
      ranAt,
      skippedOverlap: false,
      dryRun: Boolean(params.dryRun),
      drips,
      carts,
      leaseReminders: {
        evaluatedStores: leaseSweep.evaluatedStores,
        due90dStores: leaseSweep.due90dStores,
        due30dStores: leaseSweep.due30dStores,
        sent: leaseSweep.sent,
        failed: leaseSweep.failed,
        skippedAlreadySent: leaseSweep.skippedAlreadySent,
      },
    };

    schedulerState.lastRunAt = ranAt;
    schedulerState.lastResult = result;
    schedulerState.lastError = null;
    schedulerState.totalRuns += 1;
    return result;
  } catch (err) {
    schedulerState.lastError = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    schedulerState.running = false;
  }
}

export function startAutomationScheduler(params: {
  appBaseUrl: string;
  intervalMinutes?: number;
  onLog?: (level: 'info' | 'warn', event: string, meta: Record<string, unknown>) => void;
}): () => void {
  const intervalMinutes = Math.max(5, Math.min(180, params.intervalMinutes ?? 30));
  schedulerState.intervalMinutes = intervalMinutes;
  const intervalMs = intervalMinutes * 60 * 1000;

  const timer = setInterval(() => {
    void runAutomationCycle({
      appBaseUrl: params.appBaseUrl,
      minCartAgeMinutes: 30,
      presetId: 'vip_discount',
      promoCode: 'COMEBACK15',
    })
      .then((res) => {
        if (
          res.drips.sent > 0 ||
          res.carts.recoveryEmailsSent > 0 ||
          res.carts.newlyAbandoned > 0 ||
          res.leaseReminders.sent > 0
        ) {
          params.onLog?.('info', 'automation_scheduler_cycle', {
            dripsSent: res.drips.sent,
            cartsNewlyAbandoned: res.carts.newlyAbandoned,
            cartRecoveryEmailsSent: res.carts.recoveryEmailsSent,
            leaseRemindersSent: res.leaseReminders.sent,
          });
        }
      })
      .catch((err) => {
        params.onLog?.('warn', 'automation_scheduler_error', {
          message: err instanceof Error ? err.message : String(err),
        });
      });
  }, intervalMs);

  // Never prevent Node / test runners from exiting cleanly
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return () => clearInterval(timer);
}

export function createCronAutomationsRouter(deps: {
  verifyAdmin: VerifyAdminRequestFn;
  resolveAppBaseUrl: (req: Request) => string;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Router {
  const router = express.Router();

  router.get('/status', async (req: Request, res: Response) => {
    const cronAuthorized = verifyCronSecretHeader({
      cronSecretHeader: req.headers['x-cron-secret'],
      authorizationHeader: req.headers.authorization,
    });
    if (!cronAuthorized) {
      const adminAuth = await deps.verifyAdmin(req);
      if (!adminAuth.ok) {
        res.status(adminAuth.status).json({ ok: false, error: adminAuth.error });
        return;
      }
    }
    res.json({
      ok: true,
      scheduler: getAutomationSchedulerState(),
    });
  });

  router.post('/run-automations', async (req: Request, res: Response) => {
    const cronAuthorized = verifyCronSecretHeader({
      cronSecretHeader: req.headers['x-cron-secret'],
      authorizationHeader: req.headers.authorization,
    });
    let adminToken: string | undefined;
    if (!cronAuthorized) {
      const adminAuth = await deps.verifyAdmin(req);
      if (!adminAuth.ok) {
        res.status(adminAuth.status).json({ ok: false, error: adminAuth.error });
        return;
      }
      adminToken = adminAuth.idToken;
    }

    const parsed = cronAutomationBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid automation parameters.',
      });
      return;
    }

    const nowMs = parsed.data.nowIso ? Date.parse(parsed.data.nowIso) : undefined;
    const result = await runAutomationCycle({
      appBaseUrl: deps.resolveAppBaseUrl(req),
      adminAuthToken: adminToken,
      dryRun: parsed.data.dryRun,
      minCartAgeMinutes: parsed.data.minCartAgeMinutes,
      presetId: parsed.data.presetId as RecoveryOfferPresetId,
      promoCode: parsed.data.promoCode,
      nowMs,
      sendEmailFn: deps.sendEmailFn,
      persistFirestore: deps.persistFirestore,
    });

    res.json({
      ok: true,
      ...result,
    });
  });

  return router;
}
