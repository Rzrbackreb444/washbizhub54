import crypto from 'node:crypto';
import {
  buildUnsubscribeUrl,
  dispatchViaResend,
  renderFreeGradeDay0Email,
  renderFreeGradeDay2Email,
  renderFreeGradeDay4Email,
  renderFreeGradeDay7Email,
  type EmailLogRecord,
  type EmailTemplateKey,
  type RenderedEmail,
} from './emailService.ts';

export type DripStep = 1 | 2 | 3 | 4;

export interface DripSequenceRecord {
  id: string;
  recipientEmail: string;
  address: string;
  grade: string;
  score: number;
  renterDensityPercent: number;
  /** null when competitors were not scanned for the graded address */
  competitorsWithin1_5Miles: number | null;
  step: DripStep;
  lastSentStep: number;
  nextSendAt: string | null;
  unsubscribed: boolean;
  status: 'active' | 'completed' | 'unsubscribed';
  createdAt: string;
  updatedAt: string;
}

export interface DripStepSendResult {
  sequenceId: string;
  recipientEmail: string;
  step: 2 | 3 | 4;
  templateKey: EmailTemplateKey;
  status: 'sent' | 'failed';
  providerMessageId: string;
  errorMessage: string;
  nextSendAt: string | null;
}

export interface ProcessDripRunSummary {
  dryRun: boolean;
  checked: number;
  due: number;
  sent: number;
  failed: number;
  skippedUnsubscribed: number;
  skippedNotDue: number;
  skippedCompleted: number;
  results: DripStepSendResult[];
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * 4-email CLEANBI™ drip cadence:
 *  Step 1 (Day 0): Welcome + saved CLEANBI™ score summary + Deal Simulator Pro CTA
 *  Step 2 (Day 2): "The 3 numbers SBA lenders check first"
 *  Step 3 (Day 4): "How to spot an inflated laundromat P&L in 60 seconds"
 *  Step 4 (Day 7): "Looking to buy or sell?"
 */
export const DRIP_STEP_OFFSET_DAYS: Record<DripStep, number> = {
  1: 0,
  2: 2,
  3: 4,
  4: 7,
};

export function computeNextSendAtIso(createdAtIso: string, completedStep: DripStep): string | null {
  const baseMs = Date.parse(createdAtIso);
  const safeBaseMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  if (completedStep === 1) {
    return new Date(safeBaseMs + DRIP_STEP_OFFSET_DAYS[2] * MS_PER_DAY).toISOString();
  }
  if (completedStep === 2) {
    return new Date(safeBaseMs + DRIP_STEP_OFFSET_DAYS[3] * MS_PER_DAY).toISOString();
  }
  if (completedStep === 3) {
    return new Date(safeBaseMs + DRIP_STEP_OFFSET_DAYS[4] * MS_PER_DAY).toISOString();
  }
  return null;
}

export function determineNextDueStep(
  record: DripSequenceRecord,
  nowMs: number = Date.now()
): 2 | 3 | 4 | null {
  if (record.unsubscribed || record.status === 'unsubscribed') return null;
  if (record.status === 'completed' || record.step >= 4 || record.lastSentStep >= 4) return null;
  if (!record.nextSendAt) return null;

  const dueMs = Date.parse(record.nextSendAt);
  if (!Number.isFinite(dueMs) || dueMs > nowMs) return null;

  const nextStep = (record.step + 1) as 2 | 3 | 4;
  if (nextStep < 2 || nextStep > 4) return null;
  // Idempotency guard: never re-send a step already recorded in lastSentStep
  if (record.lastSentStep >= nextStep) return null;

  return nextStep;
}

export function renderDripStepEmail(params: {
  step: DripStep;
  record: DripSequenceRecord;
  appBaseUrl: string;
  unsubscribeUrl: string;
}): { templateKey: EmailTemplateKey; rendered: RenderedEmail } {
  if (params.step === 1) {
    return {
      templateKey: 'free_grade_day0',
      rendered: renderFreeGradeDay0Email({
        address: params.record.address,
        grade: params.record.grade,
        score: params.record.score,
        renterDensityPercent: params.record.renterDensityPercent,
        competitorsWithin1_5Miles: params.record.competitorsWithin1_5Miles,
        appBaseUrl: params.appBaseUrl,
        unsubscribeUrl: params.unsubscribeUrl,
      }),
    };
  }
  if (params.step === 2) {
    return {
      templateKey: 'free_grade_day2',
      rendered: renderFreeGradeDay2Email({
        address: params.record.address,
        grade: params.record.grade,
        appBaseUrl: params.appBaseUrl,
        unsubscribeUrl: params.unsubscribeUrl,
      }),
    };
  }
  if (params.step === 3) {
    return {
      templateKey: 'free_grade_day4',
      rendered: renderFreeGradeDay4Email({
        address: params.record.address,
        grade: params.record.grade,
        appBaseUrl: params.appBaseUrl,
        unsubscribeUrl: params.unsubscribeUrl,
      }),
    };
  }
  return {
    templateKey: 'free_grade_day7',
    rendered: renderFreeGradeDay7Email({
      address: params.record.address,
      appBaseUrl: params.appBaseUrl,
      unsubscribeUrl: params.unsubscribeUrl,
    }),
  };
}

export function createInitialDripRecord(params: {
  id?: string;
  recipientEmail: string;
  address: string;
  grade: string;
  score: number;
  renterDensityPercent?: number;
  competitorsWithin1_5Miles?: number | null;
  step1Sent: boolean;
  nowIso?: string;
}): DripSequenceRecord {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const safeId =
    params.id ||
    `drip-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  return {
    id: safeId,
    recipientEmail: params.recipientEmail.trim().toLowerCase(),
    address: params.address.trim().slice(0, 220),
    grade: params.grade.trim().slice(0, 8) || 'B+',
    score: Math.max(0, Math.min(100, Math.round(Number(params.score) || 0))),
    renterDensityPercent: Math.max(
      0,
      Math.min(100, Math.round(Number(params.renterDensityPercent ?? 58)))
    ),
    competitorsWithin1_5Miles:
      typeof params.competitorsWithin1_5Miles === 'number' && Number.isFinite(params.competitorsWithin1_5Miles)
        ? Math.max(0, Math.min(500, Math.round(params.competitorsWithin1_5Miles)))
        : null,
    step: 1,
    lastSentStep: params.step1Sent ? 1 : 0,
    nextSendAt: computeNextSendAtIso(nowIso, 1),
    unsubscribed: false,
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Pure, idempotent batch processor for due CLEANBI™ drip emails.
 * Only advances `step`, `lastSentStep`, and `nextSendAt` when email delivery succeeds.
 */
export async function processDueDripSequences(params: {
  records: DripSequenceRecord[];
  nowMs?: number;
  appBaseUrl: string;
  dryRun?: boolean;
  unsubscribedEmails?: ReadonlySet<string>;
  sendEmail?: (args: {
    templateKey: EmailTemplateKey;
    to: string;
    subject: string;
    html: string;
    text: string;
    metadataSummary: string;
    unsubscribeUrl: string;
  }) => Promise<EmailLogRecord>;
  onRecordUpdated?: (updated: DripSequenceRecord, log?: EmailLogRecord) => Promise<void> | void;
}): Promise<ProcessDripRunSummary> {
  const nowMs = params.nowMs ?? Date.now();
  const dryRun = Boolean(params.dryRun);
  const sendFn = params.sendEmail ?? ((args) => dispatchViaResend(args));

  const summary: ProcessDripRunSummary = {
    dryRun,
    checked: params.records.length,
    due: 0,
    sent: 0,
    failed: 0,
    skippedUnsubscribed: 0,
    skippedNotDue: 0,
    skippedCompleted: 0,
    results: [],
  };

  for (const original of params.records) {
    const emailLower = original.recipientEmail.trim().toLowerCase();
    const globallyUnsubscribed = Boolean(params.unsubscribedEmails?.has(emailLower));
    if (original.unsubscribed || original.status === 'unsubscribed' || globallyUnsubscribed) {
      summary.skippedUnsubscribed += 1;
      if (globallyUnsubscribed && !original.unsubscribed && !dryRun) {
        const synced: DripSequenceRecord = {
          ...original,
          unsubscribed: true,
          status: 'unsubscribed',
          nextSendAt: null,
          updatedAt: new Date(nowMs).toISOString(),
        };
        await params.onRecordUpdated?.(synced);
      }
      continue;
    }

    if (original.status === 'completed' || original.step >= 4 || original.lastSentStep >= 4) {
      summary.skippedCompleted += 1;
      continue;
    }

    const nextStep = determineNextDueStep(original, nowMs);
    if (!nextStep) {
      summary.skippedNotDue += 1;
      continue;
    }

    summary.due += 1;
    const unsubscribeUrl = buildUnsubscribeUrl(params.appBaseUrl, emailLower, original.id);
    const { templateKey, rendered } = renderDripStepEmail({
      step: nextStep,
      record: original,
      appBaseUrl: params.appBaseUrl,
      unsubscribeUrl,
    });

    if (dryRun) {
      summary.results.push({
        sequenceId: original.id,
        recipientEmail: emailLower,
        step: nextStep,
        templateKey,
        status: 'sent',
        providerMessageId: 'dry-run',
        errorMessage: '',
        nextSendAt: computeNextSendAtIso(original.createdAt, nextStep),
      });
      continue;
    }

    const log = await sendFn({
      templateKey,
      to: emailLower,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      metadataSummary: `Drip Step ${nextStep}/4 (${templateKey}) for ${original.address}`,
      unsubscribeUrl,
    });

    if (log.status === 'sent') {
      const nextSendAt = computeNextSendAtIso(original.createdAt, nextStep);
      const updated: DripSequenceRecord = {
        ...original,
        step: nextStep,
        lastSentStep: nextStep,
        nextSendAt,
        status: nextStep >= 4 ? 'completed' : 'active',
        updatedAt: new Date(nowMs).toISOString(),
      };
      await params.onRecordUpdated?.(updated, log);
      summary.sent += 1;
      summary.results.push({
        sequenceId: original.id,
        recipientEmail: emailLower,
        step: nextStep,
        templateKey,
        status: 'sent',
        providerMessageId: log.providerMessageId,
        errorMessage: '',
        nextSendAt,
      });
    } else {
      // Do NOT advance step on delivery failure — stays idempotently retryable on next run
      summary.failed += 1;
      summary.results.push({
        sequenceId: original.id,
        recipientEmail: emailLower,
        step: nextStep,
        templateKey,
        status: 'failed',
        providerMessageId: '',
        errorMessage: log.errorMessage,
        nextSendAt: original.nextSendAt,
      });
    }
  }

  return summary;
}

// ── Constant-Time CRON_SECRET Verifier ────────────────────────────────────────

export function verifyCronSecretHeader(params: {
  cronSecretHeader?: string | string[];
  authorizationHeader?: string;
  expectedSecret?: string;
}): boolean {
  const expected = (params.expectedSecret ?? process.env.CRON_SECRET ?? '').trim();
  if (!expected) return false;

  const candidates: string[] = [];
  if (typeof params.cronSecretHeader === 'string' && params.cronSecretHeader.trim()) {
    candidates.push(params.cronSecretHeader.trim());
  }
  if (typeof params.authorizationHeader === 'string') {
    const auth = params.authorizationHeader.trim();
    if (auth.toLowerCase().startsWith('bearer ')) {
      candidates.push(auth.slice(7).trim());
    }
  }

  const expectedBuf = Buffer.from(expected, 'utf8');
  for (const candidate of candidates) {
    const candBuf = Buffer.from(candidate, 'utf8');
    if (candBuf.length === expectedBuf.length && crypto.timingSafeEqual(candBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

// ── Server Runtime Drip & Unsubscribe Registry ────────────────────────────────

const serverDripSequences = new Map<string, DripSequenceRecord>();
const serverUnsubscribedEmails = new Set<string>();

export function upsertServerDripSequence(record: DripSequenceRecord): DripSequenceRecord {
  const emailLower = record.recipientEmail.trim().toLowerCase();
  const isUnsub = record.unsubscribed || serverUnsubscribedEmails.has(emailLower);
  const normalized: DripSequenceRecord = {
    ...record,
    recipientEmail: emailLower,
    unsubscribed: isUnsub,
    status: isUnsub ? 'unsubscribed' : record.status,
    nextSendAt: isUnsub ? null : record.nextSendAt,
  };
  serverDripSequences.set(normalized.id, normalized);
  return normalized;
}

export function listServerDripSequences(): DripSequenceRecord[] {
  return Array.from(serverDripSequences.values());
}

export function markEmailUnsubscribedInMemory(email: string, sequenceId?: string): number {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return 0;
  serverUnsubscribedEmails.add(normalized);
  let updatedCount = 0;
  const nowIso = new Date().toISOString();
  for (const [id, seq] of serverDripSequences.entries()) {
    if (seq.recipientEmail === normalized || (sequenceId && id === sequenceId)) {
      serverDripSequences.set(id, {
        ...seq,
        unsubscribed: true,
        status: 'unsubscribed',
        nextSendAt: null,
        updatedAt: nowIso,
      });
      updatedCount += 1;
    }
  }
  return updatedCount;
}

export function isEmailUnsubscribedInMemory(email: string): boolean {
  return serverUnsubscribedEmails.has(email.trim().toLowerCase());
}

export function getUnsubscribedEmailSet(): ReadonlySet<string> {
  return serverUnsubscribedEmails;
}
