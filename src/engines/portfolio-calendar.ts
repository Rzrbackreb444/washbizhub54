import type { EquipmentCategory, EquipmentRecord, LocationRecord } from '../types/washbiz';
import { getLeaseCountdownStatus, parseLeaseExpirationDate } from './portfolio-lease';
import { resolveEquipmentServiceIntervalHours } from './portfolio-analytics';
import { subtractDaysFromIsoDate } from '../../shared/leaseReminderAutomation';

export type PortfolioCalendarEventKind =
  | 'lease_expiration'
  | 'lease_reminder'
  | 'preventive_maintenance';

export type PortfolioCalendarPriority = 'critical' | 'warning' | 'scheduled' | 'routine';

export type PortfolioCalendarFilterMode = 'all' | 'leases' | 'reminders' | 'maintenance';

export interface PortfolioCalendarEvent {
  id: string;
  dateIso: string; // YYYY-MM-DD
  kind: PortfolioCalendarEventKind;
  priority: PortfolioCalendarPriority;
  title: string;
  shortLabel: string;
  subtitle: string;
  storeId: string;
  storeName: string;
  storeAddress: string;
  /** Present for lease_expiration & lease_reminder */
  leaseExpirationDate?: string;
  leaseDaysRemaining?: number | null;
  monthlyRent?: number;
  leaseNotes?: string;
  reminderMilestone?: '90d' | '30d';
  /** Present for preventive_maintenance */
  equipmentId?: string;
  equipmentLabel?: string;
  equipmentCategory?: EquipmentCategory;
  cadence?: 'Overdue PM' | 'Hour-Meter PM' | 'Monthly OEM' | 'Quarterly Safety' | 'Weekly Routine';
  operatingHours?: number;
  serviceIntervalHours?: number;
  recommendedAction?: string;
}

export interface PortfolioCalendarDayCell {
  dateIso: string;
  year: number;
  monthIndex: number; // 0..11
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  events: PortfolioCalendarEvent[];
}

export interface PortfolioCalendarMonthSummary {
  leaseExpirations: number;
  leaseReminders: number;
  preventiveMaintenance: number;
  criticalCount: number;
  totalEvents: number;
}

const MS_PER_DAY = 86_400_000;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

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

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** Estimated average daily commercial runtime hours by equipment category for projecting upcoming PM dates. */
const ESTIMATED_DAILY_RUN_HOURS: Record<EquipmentCategory, number> = {
  Washer: 8,
  Dryer: 9,
  'Water Heater': 14,
  'Payment Terminal': 12,
  Other: 7,
};

const PRIORITY_RANK: Record<PortfolioCalendarPriority, number> = {
  critical: 0,
  warning: 1,
  scheduled: 2,
  routine: 3,
};

const KIND_RANK: Record<PortfolioCalendarEventKind, number> = {
  lease_expiration: 0,
  lease_reminder: 1,
  preventive_maintenance: 2,
};

export function toLocalIsoDate(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatUtcDateToIso(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex, day));
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseIsoParts(iso: string): { year: number; monthIndex: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const year = Number(iso.slice(0, 4));
  const monthIndex = Number(iso.slice(5, 7)) - 1;
  const day = Number(iso.slice(8, 10));
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null;
  return { year, monthIndex, day };
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parts = parseIsoParts(isoDate);
  if (!parts) return isoDate;
  const utcMs = Date.UTC(parts.year, parts.monthIndex, parts.day) + days * MS_PER_DAY;
  const d = new Date(utcMs);
  return formatUtcDateToIso(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function formatMonthYearLabel(year: number, monthIndex: number): string {
  const safeMonth = ((monthIndex % 12) + 12) % 12;
  return `${MONTH_NAMES[safeMonth]} ${year}`;
}

export function formatCalendarDateHeading(dateIso: string): string {
  const parts = parseIsoParts(dateIso);
  if (!parts) return dateIso;
  const d = new Date(Date.UTC(parts.year, parts.monthIndex, parts.day));
  const weekday = WEEKDAYS[d.getUTCDay()];
  return `${weekday}, ${SHORT_MONTHS[parts.monthIndex]} ${parts.day}, ${parts.year}`;
}

function getFirstBusinessDayOfMonth(year: number, monthIndex: number): string {
  for (let day = 1; day <= 3; day += 1) {
    const dow = new Date(Date.UTC(year, monthIndex, day)).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      return formatUtcDateToIso(year, monthIndex, day);
    }
  }
  return formatUtcDateToIso(year, monthIndex, 1);
}

function getRecommendedPmAction(category: EquipmentCategory, isUrgent: boolean): string {
  if (isUrgent) {
    if (category === 'Washer') {
      return 'Inspect door latch, bearings, drain valve diaphragm, and run 200G balance check; reset hour meter upon sign-off.';
    }
    if (category === 'Dryer') {
      return 'Vacuum rear blower housing, test airflow sail switch, inspect tumbler belts & igniter; reset hour meter.';
    }
    if (category === 'Water Heater') {
      return 'Flush tank sediment, test flame sensor & mixing valve, and verify 140°F delivery loop temperature.';
    }
    if (category === 'Payment Terminal') {
      return 'Clean validator optics, verify cellular/Wi-Fi telemetry settlement, and inspect vend pulse relay.';
    }
    return 'Complete OEM preventive service overhaul and log updated operating-hour baseline.';
  }

  if (category === 'Washer') {
    return 'Flush soap dispensers, clear drain troughs/hair traps, and inspect cold/hot fill valve screens.';
  }
  if (category === 'Dryer') {
    return 'Clear lint plenums, inspect door glass gaskets, and check drum belt tension.';
  }
  if (category === 'Water Heater') {
    return 'Verify 140°F loop temp, check recirculating pump pressure, and bleed sediment trap.';
  }
  if (category === 'Payment Terminal') {
    return 'Test card tap/chip readers, clean bill acceptors, and verify changer hopper payouts.';
  }
  return 'Perform scheduled preventive maintenance inspection and confirm normal vend cycles.';
}

/**
 * Generates all portfolio calendar events for a target visible month plus portfolio-wide
 * lease expirations, 90d/30d email trigger dates, and hour-meter preventive maintenance dates.
 */
export function buildPortfolioCalendarEvents(params: {
  locations: readonly LocationRecord[];
  equipment: readonly EquipmentRecord[];
  viewYear: number;
  viewMonthIndex: number; // 0..11
  referenceDateIso?: string;
  includeWeeklyRoutine?: boolean;
}): PortfolioCalendarEvent[] {
  const {
    locations,
    equipment,
    viewYear,
    viewMonthIndex,
    includeWeeklyRoutine = false,
  } = params;
  const todayIso = params.referenceDateIso ?? toLocalIsoDate();
  const events: PortfolioCalendarEvent[] = [];

  const locationById = new globalThis.Map<string, LocationRecord>(
    locations.map((loc) => [loc.id, loc])
  );

  // 1. Lease Expiration Dates & 90-Day / 30-Day Reminder Milestone Triggers (portfolio-wide)
  for (const loc of locations) {
    const expIso = parseLeaseExpirationDate(loc.leaseExpirationDate);
    if (!expIso) continue;

    const countdown = getLeaseCountdownStatus(expIso, todayIso);
    const daysRemaining = countdown.daysRemaining;
    const priority: PortfolioCalendarPriority =
      daysRemaining !== null && daysRemaining <= 30
        ? 'critical'
        : daysRemaining !== null && daysRemaining <= 90
          ? 'warning'
          : 'scheduled';

    events.push({
      id: `lease-exp-${loc.id}-${expIso}`,
      dateIso: expIso,
      kind: 'lease_expiration',
      priority,
      title: `${loc.name} — Lease Expires`,
      shortLabel: `Lease: ${loc.name}`,
      subtitle: `${countdown.statusLabel} (${countdown.shortLabel}) · $${Math.round(loc.monthlyRent).toLocaleString('en-US')}/mo`,
      storeId: loc.id,
      storeName: loc.name,
      storeAddress: loc.address,
      leaseExpirationDate: expIso,
      leaseDaysRemaining: daysRemaining,
      monthlyRent: loc.monthlyRent,
      leaseNotes: loc.leaseNotes,
    });

    // Plot automated 90-day & 30-day reminder trigger dates
    const trigger90 = subtractDaysFromIsoDate(expIso, 90);
    if (trigger90) {
      events.push({
        id: `lease-rem-90d-${loc.id}-${trigger90}`,
        dateIso: trigger90,
        kind: 'lease_reminder',
        priority: 'warning',
        title: `90-Day Lease Alert — ${loc.name}`,
        shortLabel: `90d Alert: ${loc.name}`,
        subtitle: `Automated landlord & broker renewal reminder (lease expires ${expIso})`,
        storeId: loc.id,
        storeName: loc.name,
        storeAddress: loc.address,
        leaseExpirationDate: expIso,
        leaseDaysRemaining: daysRemaining,
        monthlyRent: loc.monthlyRent,
        leaseNotes: loc.leaseNotes,
        reminderMilestone: '90d',
      });
    }

    const trigger30 = subtractDaysFromIsoDate(expIso, 30);
    if (trigger30) {
      events.push({
        id: `lease-rem-30d-${loc.id}-${trigger30}`,
        dateIso: trigger30,
        kind: 'lease_reminder',
        priority: 'critical',
        title: `30-Day Urgent Lease Alert — ${loc.name}`,
        shortLabel: `30d Alert: ${loc.name}`,
        subtitle: `Urgent landlord & broker escalation trigger (lease expires ${expIso})`,
        storeId: loc.id,
        storeName: loc.name,
        storeAddress: loc.address,
        leaseExpirationDate: expIso,
        leaseDaysRemaining: daysRemaining,
        monthlyRent: loc.monthlyRent,
        leaseNotes: loc.leaseNotes,
        reminderMilestone: '30d',
      });
    }
  }

  // 2. Machine-Level Preventive Maintenance (Overdue / Service-Due + Projected Hour-Meter PM Dates)
  for (const eq of equipment) {
    const store = eq.locationId ? locationById.get(eq.locationId) : undefined;
    if (locations.length > 0 && eq.locationId && !store) {
      // Filtered out by active location filter
      continue;
    }
    const storeId = store?.id ?? eq.locationId ?? 'unassigned';
    const storeName = store?.name ?? 'Unassigned Fleet';
    const storeAddress = store?.address ?? 'Portfolio Inventory';

    const intervalHours = resolveEquipmentServiceIntervalHours(eq);
    const hasHours =
      typeof eq.operatingHours === 'number' &&
      Number.isFinite(eq.operatingHours) &&
      eq.operatingHours >= 0;
    const operatingHours = hasHours ? Math.round(eq.operatingHours as number) : undefined;

    const isOut = eq.status === 'out_of_service';
    const isServiceDue = eq.status === 'service_due';
    const isOverdueByHours = operatingHours !== undefined && operatingHours >= intervalHours;

    if (isOut || isServiceDue || isOverdueByHours) {
      events.push({
        id: `pm-urgent-${eq.id}`,
        dateIso: todayIso,
        kind: 'preventive_maintenance',
        priority: isOut || (operatingHours !== undefined && operatingHours >= intervalHours * 1.25)
          ? 'critical'
          : 'warning',
        title: `${eq.label} — ${isOut ? 'Out of Service Repair' : 'OEM Service Due'}`,
        shortLabel: `PM Due: ${eq.label}`,
        subtitle:
          operatingHours !== undefined
            ? `${storeName} · ${operatingHours.toLocaleString('en-US')} / ${intervalHours.toLocaleString('en-US')} hrs`
            : `${storeName} · ${eq.category} (${eq.capacity})`,
        storeId,
        storeName,
        storeAddress,
        equipmentId: eq.id,
        equipmentLabel: eq.label,
        equipmentCategory: eq.category,
        cadence: 'Overdue PM',
        operatingHours,
        serviceIntervalHours: intervalHours,
        recommendedAction: getRecommendedPmAction(eq.category, true),
      });
      continue;
    }

    // Operational machine with tracked hours -> project exact upcoming OEM hour-meter PM date
    if (operatingHours !== undefined) {
      const remainingHours = Math.max(1, intervalHours - operatingHours);
      const dailyRate = ESTIMATED_DAILY_RUN_HOURS[eq.category] ?? 8;
      const estimatedDaysUntilDue = Math.max(1, Math.min(365, Math.round(remainingHours / dailyRate)));
      const projectedDateIso = addDaysToIsoDate(todayIso, estimatedDaysUntilDue);
      const utilizationPct = Math.round((operatingHours / intervalHours) * 100);

      events.push({
        id: `pm-projected-${eq.id}-${projectedDateIso}`,
        dateIso: projectedDateIso,
        kind: 'preventive_maintenance',
        priority: utilizationPct >= 85 ? 'warning' : 'scheduled',
        title: `${eq.label} — Scheduled OEM PM (${intervalHours.toLocaleString('en-US')}h)`,
        shortLabel: `PM: ${eq.label}`,
        subtitle: `${storeName} · Currently ${operatingHours.toLocaleString('en-US')}/${intervalHours.toLocaleString('en-US')} hrs (${utilizationPct}%)`,
        storeId,
        storeName,
        storeAddress,
        equipmentId: eq.id,
        equipmentLabel: eq.label,
        equipmentCategory: eq.category,
        cadence: 'Hour-Meter PM',
        operatingHours,
        serviceIntervalHours: intervalHours,
        recommendedAction: getRecommendedPmAction(eq.category, utilizationPct >= 90),
      });
    }
  }

  // 3. Recurring Store Preventive Maintenance Schedules for the Viewed Month (Monthly OEM + Quarterly Exhaust Safety + optional Weekly Lint/Drain)
  const firstBizDay = getFirstBusinessDayOfMonth(viewYear, viewMonthIndex);
  const isQuarterMonth = viewMonthIndex === 0 || viewMonthIndex === 3 || viewMonthIndex === 6 || viewMonthIndex === 9;
  const quarterlyDateIso = formatUtcDateToIso(viewYear, viewMonthIndex, 15);

  const equipmentByStore = new globalThis.Map<string, EquipmentRecord[]>();
  for (const eq of equipment) {
    const arr = equipmentByStore.get(eq.locationId) ?? [];
    arr.push(eq);
    equipmentByStore.set(eq.locationId, arr);
  }

  for (const loc of locations) {
    const storeFleet = equipmentByStore.get(loc.id) ?? [];
    const fleetCountLabel =
      storeFleet.length > 0
        ? `${storeFleet.length} tracked machine${storeFleet.length === 1 ? '' : 's'}`
        : 'Store facility checklist';

    // Monthly OEM Preventive Service (1st business day of viewed month)
    events.push({
      id: `pm-monthly-${loc.id}-${viewYear}-${viewMonthIndex + 1}`,
      dateIso: firstBizDay,
      kind: 'preventive_maintenance',
      priority: 'scheduled',
      title: `Monthly OEM PM — ${loc.name}`,
      shortLabel: `Monthly PM: ${loc.name}`,
      subtitle: `${fleetCountLabel} · Belts, blowers, drain diaphragms & 140°F boiler check`,
      storeId: loc.id,
      storeName: loc.name,
      storeAddress: loc.address,
      cadence: 'Monthly OEM',
      recommendedAction:
        'Vacuum dryer rear blower housings, test airflow sail switches, inspect washer door interlock pins, and flush water heater sediment traps.',
    });

    // Quarterly Fire-Safety Exhaust Duct Clean (Jan 15, Apr 15, Jul 15, Oct 15)
    if (isQuarterMonth) {
      events.push({
        id: `pm-quarterly-${loc.id}-${viewYear}-${viewMonthIndex + 1}`,
        dateIso: quarterlyDateIso,
        kind: 'preventive_maintenance',
        priority: 'warning',
        title: `Quarterly Exhaust & Fire Safety PM — ${loc.name}`,
        shortLabel: `Quarterly Duct PM: ${loc.name}`,
        subtitle: 'Deep-clean main dryer exhaust ducts to roof cap & test gas shutoffs',
        storeId: loc.id,
        storeName: loc.name,
        storeAddress: loc.address,
        cadence: 'Quarterly Safety',
        recommendedAction:
          'Deep-clean main dryer exhaust plenums to roof cap, verify make-up air dampers, inspect fire extinguisher tags, and test gas shutoff valves.',
      });
    }

    // Optional Weekly Routine (Mondays of viewed month)
    if (includeWeeklyRoutine) {
      const daysInMonth = new Date(Date.UTC(viewYear, viewMonthIndex + 1, 0)).getUTCDate();
      for (let day = 1; day <= daysInMonth; day += 1) {
        const dow = new Date(Date.UTC(viewYear, viewMonthIndex, day)).getUTCDay();
        if (dow === 1) {
          const mondayIso = formatUtcDateToIso(viewYear, viewMonthIndex, day);
          events.push({
            id: `pm-weekly-${loc.id}-${mondayIso}`,
            dateIso: mondayIso,
            kind: 'preventive_maintenance',
            priority: 'routine',
            title: `Weekly Lint & Drain PM — ${loc.name}`,
            shortLabel: `Weekly PM: ${loc.name}`,
            subtitle: 'Clear dryer lint traps, flush soap boxes & inspect washer hair traps',
            storeId: loc.id,
            storeName: loc.name,
            storeAddress: loc.address,
            cadence: 'Weekly Routine',
            recommendedAction:
              'Clean all dryer lint drawers & glass gaskets, flush washer soap trays, clear drain troughs, and verify bill validator optics.',
          });
        }
      }
    }
  }

  return events.sort((a, b) => {
    if (a.dateIso !== b.dateIso) return a.dateIso.localeCompare(b.dateIso);
    if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) {
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    }
    if (KIND_RANK[a.kind] !== KIND_RANK[b.kind]) {
      return KIND_RANK[a.kind] - KIND_RANK[b.kind];
    }
    return a.storeName.localeCompare(b.storeName, undefined, { sensitivity: 'base' });
  });
}

export function filterPortfolioCalendarEvents(
  events: readonly PortfolioCalendarEvent[],
  filter: PortfolioCalendarFilterMode
): PortfolioCalendarEvent[] {
  if (filter === 'all') return [...events];
  if (filter === 'leases') return events.filter((e) => e.kind === 'lease_expiration');
  if (filter === 'reminders') return events.filter((e) => e.kind === 'lease_reminder');
  return events.filter((e) => e.kind === 'preventive_maintenance');
}

export function buildCalendarMonthGrid(
  viewYear: number,
  viewMonthIndex: number,
  events: readonly PortfolioCalendarEvent[],
  referenceDateIso?: string
): PortfolioCalendarDayCell[] {
  const todayIso = referenceDateIso ?? toLocalIsoDate();
  const eventsByDate = new globalThis.Map<string, PortfolioCalendarEvent[]>();
  for (const ev of events) {
    const existing = eventsByDate.get(ev.dateIso) ?? [];
    existing.push(ev);
    eventsByDate.set(ev.dateIso, existing);
  }

  const firstOfMonthDow = new Date(Date.UTC(viewYear, viewMonthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(viewYear, viewMonthIndex + 1, 0)).getUTCDate();
  const totalCells = firstOfMonthDow + daysInMonth > 35 ? 42 : 35;

  const cells: PortfolioCalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dayOffset = i - firstOfMonthDow + 1;
    const cellDate = new Date(Date.UTC(viewYear, viewMonthIndex, dayOffset));
    const y = cellDate.getUTCFullYear();
    const m = cellDate.getUTCMonth();
    const d = cellDate.getUTCDate();
    const dateIso = formatUtcDateToIso(y, m, d);

    cells.push({
      dateIso,
      year: y,
      monthIndex: m,
      dayNumber: d,
      isCurrentMonth: y === viewYear && m === viewMonthIndex,
      isToday: dateIso === todayIso,
      events: eventsByDate.get(dateIso) ?? [],
    });
  }

  return cells;
}

export function summarizeCalendarMonthEvents(
  viewYear: number,
  viewMonthIndex: number,
  events: readonly PortfolioCalendarEvent[]
): PortfolioCalendarMonthSummary {
  const monthPrefix = `${viewYear}-${String(viewMonthIndex + 1).padStart(2, '0')}-`;
  let leaseExpirations = 0;
  let leaseReminders = 0;
  let preventiveMaintenance = 0;
  let criticalCount = 0;

  for (const ev of events) {
    if (!ev.dateIso.startsWith(monthPrefix)) continue;
    if (ev.kind === 'lease_expiration') leaseExpirations += 1;
    else if (ev.kind === 'lease_reminder') leaseReminders += 1;
    else preventiveMaintenance += 1;

    if (ev.priority === 'critical') criticalCount += 1;
  }

  return {
    leaseExpirations,
    leaseReminders,
    preventiveMaintenance,
    criticalCount,
    totalEvents: leaseExpirations + leaseReminders + preventiveMaintenance,
  };
}

export function findNextEventOfKind(
  events: readonly PortfolioCalendarEvent[],
  kind: PortfolioCalendarEventKind,
  referenceDateIso?: string
): PortfolioCalendarEvent | null {
  const todayIso = referenceDateIso ?? toLocalIsoDate();
  const matching = events
    .filter((ev) => ev.kind === kind)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));
  if (matching.length === 0) return null;
  return matching.find((ev) => ev.dateIso >= todayIso) ?? matching[0];
}
