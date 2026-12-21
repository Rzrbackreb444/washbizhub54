import type { LocationRecord } from '../types/washbiz';

export const LEASE_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Leases expiring within 30 days require urgent landlord outreach. */
export const LEASE_IMMEDIATE_THRESHOLD_DAYS = 30;

/** Leases expiring within 90 days are marked critical for immediate landlord negotiation. */
export const LEASE_CRITICAL_THRESHOLD_DAYS = 90;

/** Leases expiring within 180 days trigger a renewal countdown alert banner. */
export const LEASE_WARNING_THRESHOLD_DAYS = 180;

/** Leases expiring within 365 days are highlighted as upcoming renewals. */
export const LEASE_UPCOMING_THRESHOLD_DAYS = 365;

export type LeaseRenewalFilterWindow = 'all' | '30d' | '90d' | '180d';

const MIN_LEASE_YEAR = 1990;
const MAX_LEASE_YEAR = 2100;
const MS_PER_DAY = 86_400_000;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export type LeaseRenewalUrgency =
  | 'expired'
  | 'critical'
  | 'warning'
  | 'upcoming'
  | 'healthy'
  | 'unset';

export interface LeaseCountdownStatus {
  urgency: LeaseRenewalUrgency;
  leaseExpirationDate: string | null;
  daysRemaining: number | null;
  formattedDate: string | null;
  shortLabel: string;
  statusLabel: string;
  isAlert: boolean;
}

export interface PortfolioLeaseAlertItem {
  location: LocationRecord;
  countdown: LeaseCountdownStatus;
}

export interface PortfolioLeaseSummary {
  trackedCount: number;
  untrackedCount: number;
  expiredCount: number;
  within30DaysCount: number;
  within90DaysCount: number;
  criticalCount: number;
  warningCount: number;
  upcomingCount: number;
  healthyCount: number;
  alertCount: number;
  alerts: PortfolioLeaseAlertItem[];
  upcoming: PortfolioLeaseAlertItem[];
  nextExpiring: PortfolioLeaseAlertItem | null;
}

interface ParsedCalendarDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  utcMs: number;
  iso: string;
}

function parseStrictIsoDate(value: string): ParsedCalendarDate | null {
  const trimmed = value.trim();
  if (!LEASE_DATE_REGEX.test(trimmed)) {
    return null;
  }
  const year = Number(trimmed.slice(0, 4));
  const month = Number(trimmed.slice(5, 7));
  const day = Number(trimmed.slice(8, 10));

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < MIN_LEASE_YEAR ||
    year > MAX_LEASE_YEAR ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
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

  return { year, month, day, utcMs, iso: trimmed };
}

function resolveReferenceUtcMs(referenceDate?: Date | string): number {
  if (typeof referenceDate === 'string') {
    const parsed = parseStrictIsoDate(referenceDate);
    if (parsed) {
      return parsed.utcMs;
    }
  }
  const ref = referenceDate instanceof Date ? referenceDate : new Date();
  return Date.UTC(ref.getFullYear(), ref.getMonth(), ref.getDate());
}

/**
 * Returns true if the input is a real calendar date in YYYY-MM-DD format within supported bounds.
 */
export function isValidLeaseExpirationDate(value: string): boolean {
  return parseStrictIsoDate(value) !== null;
}

/**
 * Safely hydrates a Firestore or API value into a normalized YYYY-MM-DD lease date or undefined.
 */
export function parseLeaseExpirationDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const parsed = parseStrictIsoDate(value);
  return parsed ? parsed.iso : undefined;
}

/**
 * Validates optional user input from a form or date picker.
 * Empty string is valid (clears/omits lease expiration tracking).
 */
export function validateLeaseExpirationInput(
  raw: string | undefined
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }
  const parsed = parseStrictIsoDate(trimmed);
  if (!parsed) {
    return {
      ok: false,
      error: `Enter a valid lease expiration date in YYYY-MM-DD format between ${MIN_LEASE_YEAR} and ${MAX_LEASE_YEAR}.`,
    };
  }
  return { ok: true, value: parsed.iso };
}

/**
 * Formats a validated YYYY-MM-DD string as a readable short date (e.g., "Aug 15, 2026").
 */
export function formatLeaseExpirationDate(leaseExpirationDate?: string): string | null {
  if (!leaseExpirationDate) return null;
  const parsed = parseStrictIsoDate(leaseExpirationDate);
  if (!parsed) return null;
  return `${SHORT_MONTHS[parsed.month - 1]} ${parsed.day}, ${parsed.year}`;
}

function formatDurationLabel(daysRemaining: number): string {
  if (daysRemaining === 0) {
    return 'Expires today';
  }
  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    if (overdueDays < 60) {
      return `${overdueDays}d overdue`;
    }
    const overdueMonths = Math.max(2, Math.round(overdueDays / 30.4375));
    return `${overdueMonths} mo overdue`;
  }
  if (daysRemaining <= LEASE_CRITICAL_THRESHOLD_DAYS) {
    return `${daysRemaining}d left`;
  }
  if (daysRemaining <= LEASE_UPCOMING_THRESHOLD_DAYS) {
    const months = Math.max(3, Math.round(daysRemaining / 30.4375));
    return `${months} mo left`;
  }
  const years = daysRemaining / 365.25;
  const roundedYears = Math.round(years * 10) / 10;
  return `${roundedYears.toFixed(1).replace(/\.0$/, '')} yr${roundedYears === 1 ? '' : 's'} left`;
}

/**
 * Evaluates a store's lease expiration date against a reference date (defaults to local today)
 * and produces semantic urgency tiers and human-readable countdown labels.
 */
export function getLeaseCountdownStatus(
  leaseExpirationDate?: string,
  referenceDate?: Date | string
): LeaseCountdownStatus {
  if (!leaseExpirationDate) {
    return {
      urgency: 'unset',
      leaseExpirationDate: null,
      daysRemaining: null,
      formattedDate: null,
      shortLabel: 'No lease date',
      statusLabel: 'Not tracked',
      isAlert: false,
    };
  }

  const parsed = parseStrictIsoDate(leaseExpirationDate);
  if (!parsed) {
    return {
      urgency: 'unset',
      leaseExpirationDate: null,
      daysRemaining: null,
      formattedDate: null,
      shortLabel: 'No lease date',
      statusLabel: 'Not tracked',
      isAlert: false,
    };
  }

  const refUtcMs = resolveReferenceUtcMs(referenceDate);
  const daysRemaining = Math.round((parsed.utcMs - refUtcMs) / MS_PER_DAY);
  const formattedDate = `${SHORT_MONTHS[parsed.month - 1]} ${parsed.day}, ${parsed.year}`;
  const shortLabel = formatDurationLabel(daysRemaining);

  if (daysRemaining <= 0) {
    return {
      urgency: 'expired',
      leaseExpirationDate: parsed.iso,
      daysRemaining,
      formattedDate,
      shortLabel,
      statusLabel: daysRemaining === 0 ? 'Expires today' : 'Expired',
      isAlert: true,
    };
  }

  if (daysRemaining <= LEASE_CRITICAL_THRESHOLD_DAYS) {
    return {
      urgency: 'critical',
      leaseExpirationDate: parsed.iso,
      daysRemaining,
      formattedDate,
      shortLabel,
      statusLabel: 'Renewal critical',
      isAlert: true,
    };
  }

  if (daysRemaining <= LEASE_WARNING_THRESHOLD_DAYS) {
    return {
      urgency: 'warning',
      leaseExpirationDate: parsed.iso,
      daysRemaining,
      formattedDate,
      shortLabel,
      statusLabel: 'Renewal soon',
      isAlert: true,
    };
  }

  if (daysRemaining <= LEASE_UPCOMING_THRESHOLD_DAYS) {
    return {
      urgency: 'upcoming',
      leaseExpirationDate: parsed.iso,
      daysRemaining,
      formattedDate,
      shortLabel,
      statusLabel: 'Within 12 mo',
      isAlert: false,
    };
  }

  return {
    urgency: 'healthy',
    leaseExpirationDate: parsed.iso,
    daysRemaining,
    formattedDate,
    shortLabel,
    statusLabel: 'Long-term',
    isAlert: false,
  };
}

/**
 * Aggregates portfolio-wide lease expiration alerts sorted by soonest expiration date first.
 */
export function summarizePortfolioLeaseAlerts(
  locations: readonly LocationRecord[],
  referenceDate?: Date | string
): PortfolioLeaseSummary {
  let trackedCount = 0;
  let untrackedCount = 0;
  let expiredCount = 0;
  let within30DaysCount = 0;
  let within90DaysCount = 0;
  let criticalCount = 0;
  let warningCount = 0;
  let upcomingCount = 0;
  let healthyCount = 0;

  const trackedItems: PortfolioLeaseAlertItem[] = [];
  const alerts: PortfolioLeaseAlertItem[] = [];
  const upcoming: PortfolioLeaseAlertItem[] = [];

  for (const location of locations) {
    const countdown = getLeaseCountdownStatus(location.leaseExpirationDate, referenceDate);
    if (countdown.urgency === 'unset') {
      untrackedCount += 1;
      continue;
    }

    trackedCount += 1;
    const item: PortfolioLeaseAlertItem = { location, countdown };
    trackedItems.push(item);

    if (
      countdown.daysRemaining !== null &&
      countdown.daysRemaining <= LEASE_IMMEDIATE_THRESHOLD_DAYS
    ) {
      within30DaysCount += 1;
    }
    if (
      countdown.daysRemaining !== null &&
      countdown.daysRemaining <= LEASE_CRITICAL_THRESHOLD_DAYS
    ) {
      within90DaysCount += 1;
    }

    if (countdown.urgency === 'expired') {
      expiredCount += 1;
      alerts.push(item);
    } else if (countdown.urgency === 'critical') {
      criticalCount += 1;
      alerts.push(item);
    } else if (countdown.urgency === 'warning') {
      warningCount += 1;
      alerts.push(item);
    } else if (countdown.urgency === 'upcoming') {
      upcomingCount += 1;
      upcoming.push(item);
    } else {
      healthyCount += 1;
    }
  }

  const bySoonest = (a: PortfolioLeaseAlertItem, b: PortfolioLeaseAlertItem): number => {
    const aDays = a.countdown.daysRemaining ?? Number.POSITIVE_INFINITY;
    const bDays = b.countdown.daysRemaining ?? Number.POSITIVE_INFINITY;
    if (aDays !== bDays) return aDays - bDays;
    return a.location.name.localeCompare(b.location.name, undefined, { sensitivity: 'base' });
  };

  trackedItems.sort(bySoonest);
  alerts.sort(bySoonest);
  upcoming.sort(bySoonest);

  return {
    trackedCount,
    untrackedCount,
    expiredCount,
    within30DaysCount,
    within90DaysCount,
    criticalCount,
    warningCount,
    upcomingCount,
    healthyCount,
    alertCount: alerts.length,
    alerts,
    upcoming,
    nextExpiring: trackedItems[0] ?? null,
  };
}

/**
 * Returns true if a location matches the active lease renewal quick-filter window
 * ('all', '30d' <= 30 days / overdue, '90d' <= 90 days / overdue, or '180d' <= 180 days / overdue).
 */
export function matchesLeaseRenewalFilter(
  location: Pick<LocationRecord, 'leaseExpirationDate'>,
  filter: LeaseRenewalFilterWindow,
  referenceDate?: Date | string
): boolean {
  if (filter === 'all') return true;
  const countdown = getLeaseCountdownStatus(location.leaseExpirationDate, referenceDate);
  if (countdown.daysRemaining === null) return false;

  if (filter === '30d') {
    return countdown.daysRemaining <= LEASE_IMMEDIATE_THRESHOLD_DAYS;
  }
  if (filter === '90d') {
    return countdown.daysRemaining <= LEASE_CRITICAL_THRESHOLD_DAYS;
  }
  return countdown.daysRemaining <= LEASE_WARNING_THRESHOLD_DAYS;
}

/**
 * Deterministic comparator for sorting locations by lease expiration date.
 * Locations without a tracked lease date are always placed at the bottom of the list.
 */
export function compareLocationsByLeaseExpiration(
  a: Pick<LocationRecord, 'name' | 'leaseExpirationDate'>,
  b: Pick<LocationRecord, 'name' | 'leaseExpirationDate'>,
  direction: 'asc' | 'desc'
): number {
  const aDate = parseLeaseExpirationDate(a.leaseExpirationDate);
  const bDate = parseLeaseExpirationDate(b.leaseExpirationDate);

  if (aDate && !bDate) return -1;
  if (!aDate && bDate) return 1;

  if (aDate && bDate && aDate !== bDate) {
    const cmp = aDate.localeCompare(bDate);
    return direction === 'asc' ? cmp : -cmp;
  }

  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

export interface KpiLeaseNotificationSummary {
  /** Stores expiring within 30 days (including already expired / overdue leases). */
  within30DaysCount: number;
  /** Stores expiring within 90 days (cumulative: includes <=30d and 31-90d). */
  within90DaysCount: number;
  /** Stores strictly between 31 and 90 days from expiration. */
  between31And90DaysCount: number;
  /** Stores already expired or expiring today. */
  expiredCount: number;
  hasUrgent30d: boolean;
  hasWarning90d: boolean;
  urgent30dStoreNames: string[];
  warning90dStoreNames: string[];
  urgent30dTooltip: string;
  warning90dTooltip: string;
}

/**
 * Derives 30-day urgent and 90-day renewal warning notification badge metadata
 * for the My Stores KPI summary strip from an already-computed PortfolioLeaseSummary.
 */
export function buildKpiLeaseNotificationSummary(
  summary: PortfolioLeaseSummary
): KpiLeaseNotificationSummary {
  const urgentItems = summary.alerts.filter(
    (item) =>
      item.countdown.daysRemaining !== null &&
      item.countdown.daysRemaining <= LEASE_IMMEDIATE_THRESHOLD_DAYS
  );
  const warning90Items = summary.alerts.filter(
    (item) =>
      item.countdown.daysRemaining !== null &&
      item.countdown.daysRemaining <= LEASE_CRITICAL_THRESHOLD_DAYS
  );

  const within30DaysCount = summary.within30DaysCount;
  const within90DaysCount = summary.within90DaysCount;
  const between31And90DaysCount = Math.max(0, within90DaysCount - within30DaysCount);

  const urgent30dStoreNames = urgentItems.slice(0, 3).map((item) => item.location.name);
  const warning90dStoreNames = warning90Items.slice(0, 3).map((item) => item.location.name);

  const formatNamePreview = (names: string[], total: number): string => {
    if (names.length === 0) return '';
    const extra = total - names.length;
    return extra > 0 ? ` (${names.join(', ')} +${extra} more)` : ` (${names.join(', ')})`;
  };

  const urgent30dTooltip =
    within30DaysCount > 0
      ? `${within30DaysCount} store${within30DaysCount === 1 ? '' : 's'} expiring within 30 days${formatNamePreview(
          urgent30dStoreNames,
          within30DaysCount
        )} — click to filter`
      : 'No leases expiring within 30 days';

  const breakdown90d =
    within30DaysCount > 0 && between31And90DaysCount > 0
      ? ` (${within30DaysCount} ≤30d, ${between31And90DaysCount} in 31–90d)`
      : formatNamePreview(warning90dStoreNames, within90DaysCount);

  const warning90dTooltip =
    within90DaysCount > 0
      ? `${within90DaysCount} store${within90DaysCount === 1 ? '' : 's'} expiring within 90 days${breakdown90d} — click to filter`
      : 'No leases expiring within 90 days';

  return {
    within30DaysCount,
    within90DaysCount,
    between31And90DaysCount,
    expiredCount: summary.expiredCount,
    hasUrgent30d: within30DaysCount > 0,
    hasWarning90d: within90DaysCount > 0,
    urgent30dStoreNames,
    warning90dStoreNames,
    urgent30dTooltip,
    warning90dTooltip,
  };
}
