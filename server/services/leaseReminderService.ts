import {
  DEFAULT_LEASE_REMINDER_CONFIG,
  buildPlannedLeaseReminderDispatches,
  evaluateStoreLeaseReminders,
  normalizeEmailList,
  type LeaseReminderAutomationConfig,
  type LeaseReminderMilestone,
  type LeaseReminderRecipientRole,
  type LeaseReminderStoreInput,
} from '../../shared/leaseReminderAutomation.ts';
import {
  DEFAULT_ADMIN_ALERT_CC,
  DEFAULT_ADMIN_ALERT_TO,
  dispatchViaResend,
  renderLeaseExpirationReminderEmail,
  type EmailLogRecord,
} from './emailService.ts';
import { recordEmailLogInFirestore } from '../firestore-rest.ts';

export interface LeaseReminderDispatchResult {
  dedupKey: string;
  storeId: string;
  storeName: string;
  leaseExpirationDate: string;
  milestone: LeaseReminderMilestone;
  recipientRole: LeaseReminderRecipientRole;
  recipientEmail: string;
  status: 'sent' | 'failed' | 'dry_run';
  providerMessageId: string;
  errorMessage: string;
  sentAtIso: string;
}

export interface LeaseReminderSweepSummary {
  ok: boolean;
  dryRun: boolean;
  ranAt: string;
  evaluatedStores: number;
  due90dStores: number;
  due30dStores: number;
  plannedDispatches: number;
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  skippedMissingLandlordEmail: number;
  dispatches: LeaseReminderDispatchResult[];
  logs: EmailLogRecord[];
}

export interface LeaseReminderServerState {
  config: LeaseReminderAutomationConfig;
  syncedStores: LeaseReminderStoreInput[];
  sentRecords: Record<
    string,
    {
      sentAtIso: string;
      status: 'sent' | 'failed';
      providerMessageId: string;
      storeId: string;
      milestone: LeaseReminderMilestone;
      recipientRole: LeaseReminderRecipientRole;
      recipientEmail: string;
    }
  >;
  lastSweepAt: string | null;
  lastSweepSummary: Omit<LeaseReminderSweepSummary, 'logs'> | null;
}

const state: LeaseReminderServerState = {
  config: {
    ...DEFAULT_LEASE_REMINDER_CONFIG,
    brokerEmails: normalizeEmailList([DEFAULT_ADMIN_ALERT_TO, DEFAULT_ADMIN_ALERT_CC]),
  },
  syncedStores: [],
  sentRecords: {},
  lastSweepAt: null,
  lastSweepSummary: null,
};

export function getLeaseReminderAutomationState(): {
  config: LeaseReminderAutomationConfig;
  syncedStoreCount: number;
  sentCount: number;
  sentKeys: string[];
  lastSweepAt: string | null;
  lastSweepSummary: Omit<LeaseReminderSweepSummary, 'logs'> | null;
} {
  const sentKeys = Object.entries(state.sentRecords)
    .filter(([, rec]) => rec.status === 'sent')
    .map(([key]) => key);

  return {
    config: {
      ...state.config,
      brokerEmails: [...state.config.brokerEmails],
      landlordEmailOverrides: { ...state.config.landlordEmailOverrides },
    },
    syncedStoreCount: state.syncedStores.length,
    sentCount: sentKeys.length,
    sentKeys,
    lastSweepAt: state.lastSweepAt,
    lastSweepSummary: state.lastSweepSummary,
  };
}

export function updateLeaseReminderAutomationState(params: {
  config?: Partial<LeaseReminderAutomationConfig>;
  stores?: LeaseReminderStoreInput[];
}): ReturnType<typeof getLeaseReminderAutomationState> {
  if (params.config) {
    if (typeof params.config.enabled === 'boolean') {
      state.config.enabled = params.config.enabled;
    }
    if (typeof params.config.enable90DayAlerts === 'boolean') {
      state.config.enable90DayAlerts = params.config.enable90DayAlerts;
    }
    if (typeof params.config.enable30DayAlerts === 'boolean') {
      state.config.enable30DayAlerts = params.config.enable30DayAlerts;
    }
    if (typeof params.config.notifyLandlords === 'boolean') {
      state.config.notifyLandlords = params.config.notifyLandlords;
    }
    if (typeof params.config.notifyBrokers === 'boolean') {
      state.config.notifyBrokers = params.config.notifyBrokers;
    }
    if (Array.isArray(params.config.brokerEmails)) {
      state.config.brokerEmails = normalizeEmailList(params.config.brokerEmails).slice(0, 10);
    }
    if (params.config.landlordEmailOverrides && typeof params.config.landlordEmailOverrides === 'object') {
      const cleanedOverrides: Record<string, string> = {};
      for (const [storeId, rawVal] of Object.entries(params.config.landlordEmailOverrides).slice(0, 200)) {
        const safeId = storeId.trim().slice(0, 128);
        const normalized = normalizeEmailList(String(rawVal ?? '')).join(', ');
        if (safeId && normalized) {
          cleanedOverrides[safeId] = normalized;
        }
      }
      state.config.landlordEmailOverrides = cleanedOverrides;
    }
  }

  if (Array.isArray(params.stores)) {
    state.syncedStores = params.stores.slice(0, 250).map((s) => ({
      id: s.id.trim().slice(0, 128),
      name: s.name.trim().slice(0, 120),
      address: s.address.trim().slice(0, 200),
      monthlyRent: Number.isFinite(s.monthlyRent) ? Math.max(0, s.monthlyRent) : 0,
      leaseExpirationDate: s.leaseExpirationDate?.trim().slice(0, 10) || undefined,
      leaseNotes: s.leaseNotes?.trim().slice(0, 1000) || undefined,
      landlordEmailOverride: s.landlordEmailOverride?.trim().slice(0, 160) || undefined,
    }));
  }

  return getLeaseReminderAutomationState();
}

export function resetLeaseReminderStateForTests(): void {
  state.config = {
    ...DEFAULT_LEASE_REMINDER_CONFIG,
    brokerEmails: normalizeEmailList([DEFAULT_ADMIN_ALERT_TO, DEFAULT_ADMIN_ALERT_CC]),
  };
  state.syncedStores = [];
  state.sentRecords = {};
  state.lastSweepAt = null;
  state.lastSweepSummary = null;
}

export async function runLeaseReminderSweep(params: {
  appBaseUrl: string;
  stores?: LeaseReminderStoreInput[];
  configOverride?: Partial<LeaseReminderAutomationConfig>;
  dryRun?: boolean;
  forceResend?: boolean;
  nowMs?: number;
  brokerContactName?: string;
  brokerContactEmail?: string;
  adminAuthToken?: string;
  sendEmailFn?: typeof dispatchViaResend;
  persistFirestore?: boolean;
}): Promise<LeaseReminderSweepSummary> {
  const ranAt = new Date(params.nowMs ?? Date.now()).toISOString();
  const activeConfig: LeaseReminderAutomationConfig = {
    ...state.config,
    ...params.configOverride,
    brokerEmails:
      params.configOverride?.brokerEmails !== undefined
        ? normalizeEmailList(params.configOverride.brokerEmails)
        : [...state.config.brokerEmails],
    landlordEmailOverrides: {
      ...state.config.landlordEmailOverrides,
      ...(params.configOverride?.landlordEmailOverrides ?? {}),
    },
  };

  const targetStores = params.stores ?? state.syncedStores;
  const dryRun = Boolean(params.dryRun);
  const sendEmail = params.sendEmailFn ?? dispatchViaResend;
  const persist = params.persistFirestore !== false;

  // If disabled globally and not explicitly forced via manual store sweep
  if (!activeConfig.enabled && !params.forceResend && !params.stores) {
    return {
      ok: true,
      dryRun,
      ranAt,
      evaluatedStores: 0,
      due90dStores: 0,
      due30dStores: 0,
      plannedDispatches: 0,
      sent: 0,
      failed: 0,
      skippedAlreadySent: 0,
      skippedMissingLandlordEmail: 0,
      dispatches: [],
      logs: [],
    };
  }

  const evaluations = evaluateStoreLeaseReminders(
    targetStores,
    activeConfig,
    new Date(params.nowMs ?? Date.now())
  );

  const alreadySentKeys = new Set<string>(
    Object.entries(state.sentRecords)
      .filter(([, rec]) => rec.status === 'sent')
      .map(([key]) => key)
  );

  const { dispatches: planned, skippedAlreadySent, skippedMissingLandlordEmail } =
    buildPlannedLeaseReminderDispatches(evaluations, activeConfig, alreadySentKeys, {
      forceResend: Boolean(params.forceResend),
    });

  const due90dStores = evaluations.filter((ev) => ev.activeMilestone === '90d').length;
  const due30dStores = evaluations.filter((ev) => ev.activeMilestone === '30d').length;

  const results: LeaseReminderDispatchResult[] = [];
  const logs: EmailLogRecord[] = [];
  let sent = 0;
  let failed = 0;

  for (const plan of planned) {
    if (dryRun) {
      results.push({
        dedupKey: plan.dedupKey,
        storeId: plan.storeId,
        storeName: plan.storeName,
        leaseExpirationDate: plan.leaseExpirationDate,
        milestone: plan.milestone,
        recipientRole: plan.recipientRole,
        recipientEmail: plan.recipientEmail,
        status: 'dry_run',
        providerMessageId: '',
        errorMessage: '',
        sentAtIso: ranAt,
      });
      continue;
    }

    const templateKey =
      plan.milestone === '30d' ? 'lease_expiration_30d_alert' : 'lease_expiration_90d_alert';

    const rendered = renderLeaseExpirationReminderEmail({
      milestone: plan.milestone,
      recipientRole: plan.recipientRole,
      storeName: plan.storeName,
      storeAddress: plan.storeAddress,
      leaseExpirationDate: plan.leaseExpirationDate,
      daysRemaining: plan.daysRemaining,
      monthlyRent: plan.monthlyRent,
      leaseNotes: plan.recipientRole === 'broker' ? plan.leaseNotes : undefined,
      brokerContactName: params.brokerContactName,
      brokerContactEmail: params.brokerContactEmail || activeConfig.brokerEmails[0],
      appBaseUrl: params.appBaseUrl,
    });

    const log = await sendEmail({
      templateKey,
      to: plan.recipientEmail,
      replyTo: params.brokerContactEmail || activeConfig.brokerEmails[0] || DEFAULT_ADMIN_ALERT_CC,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      metadataSummary: `Lease ${plan.milestone} ${plan.recipientRole} alert | ${plan.storeName.slice(0, 60)} | Exp ${plan.leaseExpirationDate} | key=${plan.dedupKey.slice(0, 120)}`,
    });

    logs.push(log);

    if (persist) {
      await recordEmailLogInFirestore(log, params.adminAuthToken);
    }

    const delivered = log.status === 'sent';
    if (delivered) {
      sent += 1;
      state.sentRecords[plan.dedupKey] = {
        sentAtIso: ranAt,
        status: 'sent',
        providerMessageId: log.providerMessageId,
        storeId: plan.storeId,
        milestone: plan.milestone,
        recipientRole: plan.recipientRole,
        recipientEmail: plan.recipientEmail,
      };
    } else {
      failed += 1;
    }

    results.push({
      dedupKey: plan.dedupKey,
      storeId: plan.storeId,
      storeName: plan.storeName,
      leaseExpirationDate: plan.leaseExpirationDate,
      milestone: plan.milestone,
      recipientRole: plan.recipientRole,
      recipientEmail: plan.recipientEmail,
      status: delivered ? 'sent' : 'failed',
      providerMessageId: log.providerMessageId,
      errorMessage: log.errorMessage,
      sentAtIso: ranAt,
    });
  }

  const summary: LeaseReminderSweepSummary = {
    ok: failed === 0,
    dryRun,
    ranAt,
    evaluatedStores: evaluations.length,
    due90dStores,
    due30dStores,
    plannedDispatches: planned.length,
    sent,
    failed,
    skippedAlreadySent,
    skippedMissingLandlordEmail,
    dispatches: results,
    logs,
  };

  if (!dryRun) {
    state.lastSweepAt = ranAt;
    const { logs: _omitLogs, ...publicSummary } = summary;
    state.lastSweepSummary = publicSummary;
  }

  return summary;
}
