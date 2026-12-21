/**
 * Pure Lease Expiration Reminder Engine (90-Day & 30-Day Automated Alerts)
 * Shared by both the WashBizHub Email Automation UI and server automation scheduler.
 */

export type LeaseReminderMilestone = '90d' | '30d';
export type LeaseReminderRecipientRole = 'landlord' | 'broker';

export interface LeaseReminderStoreInput {
  id: string;
  name: string;
  address: string;
  monthlyRent: number;
  leaseExpirationDate?: string;
  leaseNotes?: string;
  landlordEmailOverride?: string;
}

export interface LeaseReminderAutomationConfig {
  enabled: boolean;
  enable90DayAlerts: boolean;
  enable30DayAlerts: boolean;
  notifyLandlords: boolean;
  notifyBrokers: boolean;
  brokerEmails: string[];
  landlordEmailOverrides: Record<string, string>;
}

export interface StoreLeaseReminderEvaluation {
  store: LeaseReminderStoreInput;
  leaseExpirationDate: string;
  daysRemaining: number;
  milestone90dDate: string;
  milestone30dDate: string;
  activeMilestone: LeaseReminderMilestone | null;
  status: 'overdue' | 'due_30d' | 'due_90d' | 'scheduled' | 'outside_window';
  landlordEmails: string[];
  brokerEmails: string[];
  detectedLandlordEmailSource: 'override' | 'notes' | 'none';
}

export interface LeaseReminderPlannedDispatch {
  dedupKey: string;
  storeId: string;
  storeName: string;
  storeAddress: string;
  monthlyRent: number;
  leaseExpirationDate: string;
  leaseNotes: string;
  daysRemaining: number;
  milestone: LeaseReminderMilestone;
  recipientRole: LeaseReminderRecipientRole;
  recipientEmail: string;
}

export const LEASE_REMINDER_90D_WINDOW = 90;
export const LEASE_REMINDER_30D_WINDOW = 30;
const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STRICT_EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const EMAIL_SCAN_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+/g;

export const DEFAULT_LEASE_REMINDER_CONFIG: LeaseReminderAutomationConfig = {
  enabled: true,
  enable90DayAlerts: true,
  enable30DayAlerts: true,
  notifyLandlords: true,
  notifyBrokers: true,
  brokerEmails: [],
  landlordEmailOverrides: {},
};

function parseIsoUtcMs(isoDate: string): number | null {
  const trimmed = isoDate.trim();
  if (!ISO_DATE_RE.test(trimmed)) return null;
  const year = Number(trimmed.slice(0, 4));
  const month = Number(trimmed.slice(5, 7));
  const day = Number(trimmed.slice(8, 10));
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const utcMs = Date.UTC(year, month - 1, day);
  const verify = new Date(utcMs);
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

function formatUtcMsToIso(utcMs: number): string {
  const d = new Date(utcMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function subtractDaysFromIsoDate(isoDate: string, days: number): string | null {
  const utcMs = parseIsoUtcMs(isoDate);
  if (utcMs === null) return null;
  return formatUtcMsToIso(utcMs - days * MS_PER_DAY);
}

export function normalizeEmailList(rawEmails: readonly string[] | string | undefined): string[] {
  const parts =
    typeof rawEmails === 'string'
      ? rawEmails.split(/[,;\n\s]+/)
      : Array.isArray(rawEmails)
        ? rawEmails
        : [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const clean = part.trim().toLowerCase().replace(/^mailto:/i, '');
    if (clean && clean.length <= 160 && STRICT_EMAIL_RE.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

/**
 * Extracts one or more valid landlord email addresses from freeform store leaseNotes
 * (e.g., "Landlord: Oak Plaza LLC - maria@oakplaza.com, 555-0192").
 */
export function extractLandlordEmailsFromNotes(leaseNotes?: string): string[] {
  if (!leaseNotes || typeof leaseNotes !== 'string') return [];
  const matches = leaseNotes.match(EMAIL_SCAN_RE) ?? [];
  return normalizeEmailList(matches);
}

export function buildLeaseReminderDedupKey(params: {
  storeId: string;
  leaseExpirationDate: string;
  milestone: LeaseReminderMilestone;
  recipientRole: LeaseReminderRecipientRole;
  recipientEmail: string;
}): string {
  return [
    params.storeId.trim(),
    params.leaseExpirationDate.trim(),
    params.milestone,
    params.recipientRole,
    params.recipientEmail.trim().toLowerCase(),
  ].join('::');
}

function resolveReferenceUtcMs(referenceDate?: Date | string): number {
  if (typeof referenceDate === 'string') {
    const isoPart = referenceDate.slice(0, 10);
    const parsed = parseIsoUtcMs(isoPart);
    if (parsed !== null) return parsed;
  }
  const ref = referenceDate instanceof Date ? referenceDate : new Date();
  return Date.UTC(ref.getFullYear(), ref.getMonth(), ref.getDate());
}

/**
 * Evaluates all stores with valid lease expiration dates and returns their
 * 90-day and 30-day reminder schedule, active trigger window, and resolved recipients.
 */
export function evaluateStoreLeaseReminders(
  stores: readonly LeaseReminderStoreInput[],
  config: LeaseReminderAutomationConfig,
  referenceDate?: Date | string
): StoreLeaseReminderEvaluation[] {
  const refUtcMs = resolveReferenceUtcMs(referenceDate);
  const brokerEmails = normalizeEmailList(config.brokerEmails);
  const evaluations: StoreLeaseReminderEvaluation[] = [];

  for (const store of stores) {
    if (!store.leaseExpirationDate) continue;
    const expUtcMs = parseIsoUtcMs(store.leaseExpirationDate);
    if (expUtcMs === null) continue;

    const normalizedExpDate = formatUtcMsToIso(expUtcMs);
    const daysRemaining = Math.round((expUtcMs - refUtcMs) / MS_PER_DAY);
    const milestone90dDate = formatUtcMsToIso(expUtcMs - LEASE_REMINDER_90D_WINDOW * MS_PER_DAY);
    const milestone30dDate = formatUtcMsToIso(expUtcMs - LEASE_REMINDER_30D_WINDOW * MS_PER_DAY);

    const overrideRaw =
      store.landlordEmailOverride?.trim() ||
      config.landlordEmailOverrides?.[store.id]?.trim() ||
      '';
    const overrideEmails = normalizeEmailList(overrideRaw);
    const noteEmails = extractLandlordEmailsFromNotes(store.leaseNotes);

    let landlordEmails: string[] = [];
    let detectedLandlordEmailSource: 'override' | 'notes' | 'none' = 'none';
    if (overrideEmails.length > 0) {
      landlordEmails = overrideEmails;
      detectedLandlordEmailSource = 'override';
    } else if (noteEmails.length > 0) {
      landlordEmails = noteEmails;
      detectedLandlordEmailSource = 'notes';
    }

    let activeMilestone: LeaseReminderMilestone | null = null;
    let status: StoreLeaseReminderEvaluation['status'] = 'scheduled';

    if (daysRemaining < 0) {
      status = 'overdue';
      if (config.enable30DayAlerts && daysRemaining >= -30) {
        activeMilestone = '30d';
      }
    } else if (daysRemaining <= LEASE_REMINDER_30D_WINDOW) {
      status = 'due_30d';
      if (config.enable30DayAlerts) {
        activeMilestone = '30d';
      }
    } else if (daysRemaining <= LEASE_REMINDER_90D_WINDOW) {
      status = 'due_90d';
      if (config.enable90DayAlerts) {
        activeMilestone = '90d';
      }
    } else {
      status = 'scheduled';
      activeMilestone = null;
    }

    evaluations.push({
      store: { ...store, leaseExpirationDate: normalizedExpDate },
      leaseExpirationDate: normalizedExpDate,
      daysRemaining,
      milestone90dDate,
      milestone30dDate,
      activeMilestone,
      status,
      landlordEmails,
      brokerEmails,
      detectedLandlordEmailSource,
    });
  }

  return evaluations.sort((a, b) => {
    if (a.daysRemaining !== b.daysRemaining) return a.daysRemaining - b.daysRemaining;
    return a.store.name.localeCompare(b.store.name, undefined, { sensitivity: 'base' });
  });
}

/**
 * Expands active 90d / 30d store evaluations into deduplicated per-recipient email dispatches
 * for landlords and brokers.
 */
export function buildPlannedLeaseReminderDispatches(
  evaluations: readonly StoreLeaseReminderEvaluation[],
  config: LeaseReminderAutomationConfig,
  alreadySentKeys?: ReadonlySet<string>,
  options?: { forceResend?: boolean }
): {
  dispatches: LeaseReminderPlannedDispatch[];
  skippedAlreadySent: number;
  skippedMissingLandlordEmail: number;
} {
  const dispatches: LeaseReminderPlannedDispatch[] = [];
  let skippedAlreadySent = 0;
  let skippedMissingLandlordEmail = 0;
  const forceResend = Boolean(options?.forceResend);
  const localSeen = new Set<string>();

  for (const ev of evaluations) {
    if (!ev.activeMilestone) continue;

    if (config.notifyLandlords) {
      if (ev.landlordEmails.length === 0) {
        skippedMissingLandlordEmail += 1;
      } else {
        for (const email of ev.landlordEmails) {
          const dedupKey = buildLeaseReminderDedupKey({
            storeId: ev.store.id,
            leaseExpirationDate: ev.leaseExpirationDate,
            milestone: ev.activeMilestone,
            recipientRole: 'landlord',
            recipientEmail: email,
          });
          if (localSeen.has(dedupKey)) continue;
          if (!forceResend && alreadySentKeys?.has(dedupKey)) {
            skippedAlreadySent += 1;
            continue;
          }
          localSeen.add(dedupKey);
          dispatches.push({
            dedupKey,
            storeId: ev.store.id,
            storeName: ev.store.name,
            storeAddress: ev.store.address,
            monthlyRent: ev.store.monthlyRent,
            leaseExpirationDate: ev.leaseExpirationDate,
            leaseNotes: ev.store.leaseNotes ?? '',
            daysRemaining: ev.daysRemaining,
            milestone: ev.activeMilestone,
            recipientRole: 'landlord',
            recipientEmail: email,
          });
        }
      }
    }

    if (config.notifyBrokers) {
      for (const email of ev.brokerEmails) {
        const dedupKey = buildLeaseReminderDedupKey({
          storeId: ev.store.id,
          leaseExpirationDate: ev.leaseExpirationDate,
          milestone: ev.activeMilestone,
          recipientRole: 'broker',
          recipientEmail: email,
        });
        if (localSeen.has(dedupKey)) continue;
        if (!forceResend && alreadySentKeys?.has(dedupKey)) {
          skippedAlreadySent += 1;
          continue;
        }
        localSeen.add(dedupKey);
        dispatches.push({
          dedupKey,
          storeId: ev.store.id,
          storeName: ev.store.name,
          storeAddress: ev.store.address,
          monthlyRent: ev.store.monthlyRent,
          leaseExpirationDate: ev.leaseExpirationDate,
          leaseNotes: ev.store.leaseNotes ?? '',
          daysRemaining: ev.daysRemaining,
          milestone: ev.activeMilestone,
          recipientRole: 'broker',
          recipientEmail: email,
        });
      }
    }
  }

  return { dispatches, skippedAlreadySent, skippedMissingLandlordEmail };
}
