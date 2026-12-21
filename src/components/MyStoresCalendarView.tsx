import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Mail,
  Pencil,
  Plus,
  Wrench,
} from 'lucide-react';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import {
  buildCalendarMonthGrid,
  buildPortfolioCalendarEvents,
  filterPortfolioCalendarEvents,
  findNextEventOfKind,
  formatCalendarDateHeading,
  formatMonthYearLabel,
  parseIsoParts,
  summarizeCalendarMonthEvents,
  toLocalIsoDate,
  type PortfolioCalendarEvent,
  type PortfolioCalendarFilterMode,
} from '../engines/portfolio-calendar';

export interface MyStoresCalendarViewProps {
  locations: LocationRecord[];
  equipment: EquipmentRecord[];
  onEditLocation: (location: LocationRecord) => void;
  onOpenLeaseAlerts: () => void;
  onLogServiceReset: (equipmentId: string, serviceIntervalHours: number) => Promise<void>;
  onFlagServiceDue: (equipmentId: string) => Promise<void>;
  onAddLocation: () => void;
  onAddMachine: () => void;
}

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const FILTER_OPTIONS: ReadonlyArray<{ id: PortfolioCalendarFilterMode; label: string }> = [
  { id: 'all', label: 'All Events' },
  { id: 'leases', label: 'Lease Expirations' },
  { id: 'reminders', label: '90d / 30d Alerts' },
  { id: 'maintenance', label: 'Preventive Maint.' },
];

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

function getEventCellClasses(ev: PortfolioCalendarEvent): string {
  if (ev.kind === 'lease_expiration') {
    if (ev.priority === 'critical') {
      return 'bg-red-50 text-red-900 border-red-200 hover:bg-red-100';
    }
    if (ev.priority === 'warning') {
      return 'bg-amber-50 text-amber-950 border-amber-200 hover:bg-amber-100';
    }
    return 'bg-[#0A1628]/5 text-[#0A1628] border-[#0A1628]/20 hover:bg-[#0A1628]/10';
  }
  if (ev.kind === 'lease_reminder') {
    return ev.reminderMilestone === '30d'
      ? 'bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100'
      : 'bg-[#C8A661]/15 text-[#6E5118] border-[#C8A661]/40 hover:bg-[#C8A661]/25';
  }
  if (ev.priority === 'critical') {
    return 'bg-red-50 text-red-900 border-red-200 hover:bg-red-100';
  }
  if (ev.priority === 'warning') {
    return 'bg-amber-50 text-amber-950 border-amber-200 hover:bg-amber-100';
  }
  if (ev.priority === 'routine') {
    return 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100';
  }
  return 'bg-[#1B7A78]/10 text-[#115E59] border-[#1B7A78]/30 hover:bg-[#1B7A78]/20';
}

function getEventKindTag(ev: PortfolioCalendarEvent): {
  label: string;
  textClass: string;
} {
  if (ev.kind === 'lease_expiration') {
    if (ev.priority === 'critical') {
      return { label: 'Critical Lease Expiration', textClass: 'text-red-700' };
    }
    if (ev.priority === 'warning') {
      return { label: 'Lease Renewal Window', textClass: 'text-amber-800' };
    }
    return { label: 'Lease Expiration', textClass: 'text-[#0A1628]' };
  }
  if (ev.kind === 'lease_reminder') {
    return ev.reminderMilestone === '30d'
      ? { label: '30-Day Auto Alert Trigger', textClass: 'text-rose-700' }
      : { label: '90-Day Auto Alert Trigger', textClass: 'text-[#8C6A22]' };
  }
  if (ev.cadence === 'Overdue PM') {
    return {
      label: ev.priority === 'critical' ? 'Out of Service / Overdue PM' : 'Service Due PM',
      textClass: ev.priority === 'critical' ? 'text-red-700' : 'text-amber-800',
    };
  }
  return {
    label: ev.cadence ?? 'Scheduled PM',
    textClass: ev.priority === 'warning' ? 'text-amber-800' : 'text-[#1B7A78]',
  };
}

function EventKindIcon({
  event,
  className = 'w-3.5 h-3.5 shrink-0',
}: {
  event: PortfolioCalendarEvent;
  className?: string;
}) {
  if (event.kind === 'lease_expiration') {
    return event.priority === 'critical' ? (
      <AlertTriangle className={className} aria-hidden="true" />
    ) : (
      <Clock className={className} aria-hidden="true" />
    );
  }
  if (event.kind === 'lease_reminder') {
    return <Bell className={className} aria-hidden="true" />;
  }
  return <Wrench className={className} aria-hidden="true" />;
}

export default function MyStoresCalendarView({
  locations,
  equipment,
  onEditLocation,
  onOpenLeaseAlerts,
  onLogServiceReset,
  onFlagServiceDue,
  onAddLocation,
  onAddMachine,
}: MyStoresCalendarViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const todayParts = useMemo(
    () => parseIsoParts(todayIso) ?? { year: new Date().getFullYear(), monthIndex: new Date().getMonth(), day: new Date().getDate() },
    [todayIso]
  );

  const [viewYear, setViewYear] = useState<number>(todayParts.year);
  const [viewMonthIndex, setViewMonthIndex] = useState<number>(todayParts.monthIndex);
  const [selectedDateIso, setSelectedDateIso] = useState<string>(todayIso);
  const [filterMode, setFilterMode] = useState<PortfolioCalendarFilterMode>('all');
  const [includeWeeklyRoutine, setIncludeWeeklyRoutine] = useState<boolean>(false);
  const [busyEquipmentId, setBusyEquipmentId] = useState<string | null>(null);
  const [calendarFeedback, setCalendarFeedback] = useState<string | null>(null);

  const locationById = useMemo(
    () => new globalThis.Map<string, LocationRecord>(locations.map((loc) => [loc.id, loc])),
    [locations]
  );

  const allEvents = useMemo(
    () =>
      buildPortfolioCalendarEvents({
        locations,
        equipment,
        viewYear,
        viewMonthIndex,
        referenceDateIso: todayIso,
        includeWeeklyRoutine,
      }),
    [locations, equipment, viewYear, viewMonthIndex, todayIso, includeWeeklyRoutine]
  );

  const filteredEvents = useMemo(
    () => filterPortfolioCalendarEvents(allEvents, filterMode),
    [allEvents, filterMode]
  );

  const monthGrid = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonthIndex, filteredEvents, todayIso),
    [viewYear, viewMonthIndex, filteredEvents, todayIso]
  );

  const monthSummary = useMemo(
    () => summarizeCalendarMonthEvents(viewYear, viewMonthIndex, allEvents),
    [viewYear, viewMonthIndex, allEvents]
  );

  const selectedDayEvents = useMemo(
    () => filteredEvents.filter((ev) => ev.dateIso === selectedDateIso),
    [filteredEvents, selectedDateIso]
  );

  const nextLeaseEvent = useMemo(
    () => findNextEventOfKind(allEvents, 'lease_expiration', todayIso),
    [allEvents, todayIso]
  );

  const nextMaintenanceEvent = useMemo(
    () => findNextEventOfKind(allEvents, 'preventive_maintenance', todayIso),
    [allEvents, todayIso]
  );

  const upcomingMilestones = useMemo(() => {
    return allEvents
      .filter((ev) => {
        if (ev.dateIso < todayIso) return false;
        if (ev.kind === 'lease_expiration' || ev.kind === 'lease_reminder') return true;
        return ev.cadence === 'Overdue PM' || ev.cadence === 'Hour-Meter PM' || ev.cadence === 'Quarterly Safety';
      })
      .slice(0, 6);
  }, [allEvents, todayIso]);

  function navigateToDate(dateIso: string): void {
    const parts = parseIsoParts(dateIso);
    if (!parts) return;
    setViewYear(parts.year);
    setViewMonthIndex(parts.monthIndex);
    setSelectedDateIso(dateIso);
  }

  function handlePrevMonth(): void {
    if (viewMonthIndex === 0) {
      setViewYear((y) => y - 1);
      setViewMonthIndex(11);
    } else {
      setViewMonthIndex((m) => m - 1);
    }
  }

  function handleNextMonth(): void {
    if (viewMonthIndex === 11) {
      setViewYear((y) => y + 1);
      setViewMonthIndex(0);
    } else {
      setViewMonthIndex((m) => m + 1);
    }
  }

  function handleJumpToday(): void {
    setViewYear(todayParts.year);
    setViewMonthIndex(todayParts.monthIndex);
    setSelectedDateIso(todayIso);
  }

  async function handleCompletePm(ev: PortfolioCalendarEvent): Promise<void> {
    if (!ev.equipmentId) return;
    setBusyEquipmentId(ev.equipmentId);
    setCalendarFeedback(null);
    try {
      await onLogServiceReset(ev.equipmentId, ev.serviceIntervalHours ?? 1000);
      setCalendarFeedback(
        `Logged preventive maintenance complete for ${ev.equipmentLabel ?? ev.title} and reset hour meter.`
      );
    } finally {
      setBusyEquipmentId(null);
    }
  }

  async function handleFlagPm(ev: PortfolioCalendarEvent): Promise<void> {
    if (!ev.equipmentId) return;
    setBusyEquipmentId(ev.equipmentId);
    setCalendarFeedback(null);
    try {
      await onFlagServiceDue(ev.equipmentId);
      setCalendarFeedback(
        `Flagged ${ev.equipmentLabel ?? ev.title} as service due on today's schedule.`
      );
    } finally {
      setBusyEquipmentId(null);
    }
  }

  if (locations.length === 0 && equipment.length === 0) {
    return (
      <div
        data-testid="my-stores-calendar-empty"
        className="border border-slate-200 rounded-lg bg-white p-8 text-center space-y-4"
      >
        <div className="mx-auto w-11 h-11 rounded-lg bg-[#0A1628]/5 flex items-center justify-center text-[#0A1628]">
          <CalendarIcon className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1 max-w-md mx-auto">
          <h3 className="text-base font-semibold text-[#0A1628]">
            Portfolio Lease &amp; Maintenance Calendar
          </h3>
          <p className="text-sm text-slate-600">
            Add your first store or tracked machine to plot lease expiration deadlines, automated 90-day and 30-day alert triggers, and OEM preventive maintenance schedules.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onAddLocation}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
            <span>Add First Location</span>
          </button>
          <button
            type="button"
            onClick={onAddMachine}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
            <span>Log Equipment</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="my-stores-calendar-view" className="space-y-4">
      {/* Calendar Header & Controls */}
      <div className="border border-slate-200 rounded-lg bg-white p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                data-testid="calendar-prev-month"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="min-h-[32px] px-2 text-slate-600 hover:text-[#0A1628] hover:bg-white rounded transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="calendar-today-btn"
                onClick={handleJumpToday}
                className="min-h-[32px] px-3 text-xs font-semibold text-[#0A1628] hover:bg-white rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                data-testid="calendar-next-month"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="min-h-[32px] px-2 text-slate-600 hover:text-[#0A1628] hover:bg-white rounded transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <h3
              data-testid="calendar-month-label"
              className="text-base font-semibold text-[#0A1628] font-mono tabular-nums tracking-tight"
            >
              {formatMonthYearLabel(viewYear, viewMonthIndex)}
            </h3>

            <div className="flex flex-wrap items-center gap-1.5">
              {nextLeaseEvent && (
                <button
                  type="button"
                  data-testid="calendar-jump-next-lease"
                  onClick={() => navigateToDate(nextLeaseEvent.dateIso)}
                  className="min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                  <span>Next Lease ({nextLeaseEvent.dateIso})</span>
                </button>
              )}
              {nextMaintenanceEvent && (
                <button
                  type="button"
                  data-testid="calendar-jump-next-pm"
                  onClick={() => navigateToDate(nextMaintenanceEvent.dateIso)}
                  className="min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#1B7A78]/35 bg-[#1B7A78]/10 hover:bg-[#1B7A78]/20 text-[#0A1628] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                  <span>Next PM ({nextMaintenanceEvent.dateIso})</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Filter calendar event types"
              className="inline-flex items-center p-1 bg-slate-100 rounded-md max-w-full overflow-x-auto"
            >
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`calendar-filter-${opt.id}`}
                  aria-pressed={filterMode === opt.id}
                  onClick={() => setFilterMode(opt.id)}
                  className={`min-h-[30px] px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterMode === opt.id
                      ? 'bg-[#0A1628] text-white'
                      : 'text-slate-600 hover:text-[#0A1628]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                data-testid="calendar-include-weekly-toggle"
                checked={includeWeeklyRoutine}
                onChange={(e) => setIncludeWeeklyRoutine(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#0A1628] accent-[#0A1628] cursor-pointer"
              />
              <span>Weekly Routine PM</span>
            </label>
          </div>
        </div>

        {/* Clean Unboxed Visible-Month Summary & Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono tabular-nums text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-red-700" aria-hidden="true" />
              <strong className="text-[#0A1628]">{monthSummary.leaseExpirations}</strong>
              <span>lease expiration{monthSummary.leaseExpirations === 1 ? '' : 's'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 text-[#8C6A22]" aria-hidden="true" />
              <strong className="text-[#0A1628]">{monthSummary.leaseReminders}</strong>
              <span>90d/30d alert trigger{monthSummary.leaseReminders === 1 ? '' : 's'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
              <strong className="text-[#0A1628]">{monthSummary.preventiveMaintenance}</strong>
              <span>PM task{monthSummary.preventiveMaintenance === 1 ? '' : 's'}</span>
            </span>
            {monthSummary.criticalCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-red-700 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {monthSummary.criticalCount} urgent this month
                </span>
              </span>
            )}
          </div>

          <button
            type="button"
            data-testid="calendar-open-lease-alerts-btn"
            onClick={onOpenLeaseAlerts}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B7A78] hover:text-[#0A1628] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Configure 90d / 30d Email Alerts</span>
          </button>
        </div>
      </div>

      {calendarFeedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-md border border-[#1B7A78]/30 bg-[#1B7A78]/10 text-xs font-medium text-[#0A1628]"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1B7A78] shrink-0" aria-hidden="true" />
            <span>{calendarFeedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setCalendarFeedback(null)}
            className="text-slate-500 hover:text-[#0A1628] text-xs font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 12-Column Split: Month Grid (8 cols) + Selected Day & Upcoming Inspector (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Month Grid */}
        <div className="xl:col-span-8 border border-slate-200 rounded-lg bg-white overflow-hidden">
          <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
            {WEEKDAY_HEADERS.map((day) => (
              <div
                key={day}
                className="py-2.5 px-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
            {monthGrid.map((cell) => {
              const isSelected = cell.dateIso === selectedDateIso;
              const visibleEvents = cell.events.slice(0, 3);
              const overflowCount = Math.max(0, cell.events.length - visibleEvents.length);

              return (
                <div
                  key={cell.dateIso}
                  data-testid={`calendar-day-${cell.dateIso}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedDateIso(cell.dateIso)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDateIso(cell.dateIso);
                    }
                  }}
                  aria-label={`${formatCalendarDateHeading(cell.dateIso)}, ${cell.events.length} scheduled event${cell.events.length === 1 ? '' : 's'}`}
                  aria-pressed={isSelected}
                  className={`min-h-[96px] sm:min-h-[112px] p-1.5 sm:p-2 flex flex-col gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C8A661] ${
                    isSelected
                      ? 'bg-[#0A1628]/[0.04] ring-2 ring-inset ring-[#0A1628]'
                      : cell.isCurrentMonth
                        ? 'bg-white hover:bg-slate-50/70'
                        : 'bg-slate-50/60 text-slate-400 hover:bg-slate-100/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 text-xs font-mono tabular-nums rounded ${
                        cell.isToday
                          ? 'bg-[#0A1628] text-white font-bold'
                          : isSelected
                            ? 'bg-[#C8A661]/25 text-[#0A1628] font-bold'
                            : cell.isCurrentMonth
                              ? 'text-[#0A1628] font-medium'
                              : 'text-slate-400'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    {cell.events.length > 0 && (
                      <span className="text-[10px] font-mono tabular-nums font-semibold text-slate-500">
                        {cell.events.length}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-1 min-w-0">
                    {visibleEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDateIso(cell.dateIso);
                        }}
                        title={`${ev.title} — ${ev.subtitle}`}
                        className={`w-full text-left inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium leading-tight truncate cursor-pointer transition-colors ${getEventCellClasses(ev)}`}
                      >
                        <EventKindIcon event={ev} className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ev.shortLabel}</span>
                      </button>
                    ))}
                    {overflowCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDateIso(cell.dateIso);
                        }}
                        className="text-left px-1 text-[10px] font-mono tabular-nums font-semibold text-slate-600 hover:text-[#0A1628] cursor-pointer"
                      >
                        +{overflowCount} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Rail: Selected Day Inspector + Upcoming Portfolio Milestones */}
        <div className="xl:col-span-4 space-y-4">
          {/* Selected Day Inspector */}
          <div
            data-testid="calendar-day-inspector"
            className="border border-slate-200 rounded-lg bg-white p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Selected Date
                </p>
                <h4 className="text-sm font-semibold text-[#0A1628] mt-0.5">
                  {formatCalendarDateHeading(selectedDateIso)}
                </h4>
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-500 whitespace-nowrap">
                {selectedDayEvents.length} item{selectedDayEvents.length === 1 ? '' : 's'}
              </span>
            </div>

            {selectedDayEvents.length === 0 ? (
              <div className="py-5 text-center space-y-2">
                <p className="text-xs text-slate-500">
                  No lease deadlines, reminder triggers, or scheduled PM tasks on this date.
                </p>
                {nextLeaseEvent && (
                  <button
                    type="button"
                    onClick={() => navigateToDate(nextLeaseEvent.dateIso)}
                    className="text-xs font-semibold text-[#1B7A78] hover:text-[#0A1628] underline underline-offset-2 cursor-pointer"
                  >
                    Jump to next lease expiration ({nextLeaseEvent.dateIso})
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-0.5">
                {selectedDayEvents.map((ev) => {
                  const tag = getEventKindTag(ev);
                  const linkedLocation = locationById.get(ev.storeId);
                  const isBusy = Boolean(ev.equipmentId && busyEquipmentId === ev.equipmentId);

                  return (
                    <div
                      key={ev.id}
                      data-testid={`calendar-inspector-event-${ev.id}`}
                      className="rounded-md border border-slate-200 bg-slate-50/60 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${tag.textClass}`}>
                            <EventKindIcon event={ev} className="w-3.5 h-3.5 shrink-0" />
                            <span>{tag.label}</span>
                          </div>
                          <h5 className="text-xs font-semibold text-[#0A1628] leading-snug">
                            {ev.title}
                          </h5>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed">{ev.subtitle}</p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-slate-400" aria-hidden="true" />
                          <span>{ev.storeName}</span>
                        </span>
                        {typeof ev.monthlyRent === 'number' && ev.monthlyRent > 0 && (
                          <span className="font-mono tabular-nums">
                            {formatCurrency(ev.monthlyRent)}/mo
                          </span>
                        )}
                      </div>

                      {ev.leaseNotes && (
                        <div className="flex items-start gap-1.5 text-[11px] text-slate-600 bg-white border border-slate-200 rounded p-2">
                          <FileText className="w-3.5 h-3.5 text-[#8C6A22] shrink-0 mt-0.5" aria-hidden="true" />
                          <p className="line-clamp-2">{ev.leaseNotes}</p>
                        </div>
                      )}

                      {ev.recommendedAction && (
                        <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded p-2 leading-relaxed">
                          <strong className="text-[#0A1628]">Checklist:</strong> {ev.recommendedAction}
                        </p>
                      )}

                      {/* Contextual Actions */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {(ev.kind === 'lease_expiration' || ev.kind === 'lease_reminder') && linkedLocation && (
                          <button
                            type="button"
                            onClick={() => onEditLocation(linkedLocation)}
                            className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0A1628] hover:bg-[#132542] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                            <span>Update Lease</span>
                          </button>
                        )}
                        {(ev.kind === 'lease_expiration' || ev.kind === 'lease_reminder') && (
                          <button
                            type="button"
                            onClick={onOpenLeaseAlerts}
                            className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Mail className="w-3 h-3 text-[#1B7A78]" aria-hidden="true" />
                            <span>Lease Alerts</span>
                          </button>
                        )}
                        {ev.kind === 'preventive_maintenance' && ev.equipmentId && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleCompletePm(ev)}
                              className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1B7A78] hover:bg-[#14615F] disabled:opacity-50 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              <span>{isBusy ? 'Saving...' : 'Log PM Complete'}</span>
                            </button>
                            {ev.cadence !== 'Overdue PM' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleFlagPm(ev)}
                                className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-950 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <AlertTriangle className="w-3 h-3 text-amber-700" aria-hidden="true" />
                                <span>Flag Service Due</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Upcoming Portfolio Milestones Timeline */}
          <div className="border border-slate-200 rounded-lg bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0A1628]">
                Upcoming Milestones
              </h4>
              <span className="text-[11px] text-slate-500">Click to jump</span>
            </div>

            {upcomingMilestones.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No upcoming lease renewals or hour-meter PM deadlines found.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {upcomingMilestones.map((ev) => {
                  const tag = getEventKindTag(ev);
                  return (
                    <li key={`upcoming-${ev.id}`}>
                      <button
                        type="button"
                        onClick={() => navigateToDate(ev.dateIso)}
                        className="w-full py-2.5 text-left flex items-start justify-between gap-2.5 hover:bg-slate-50 rounded px-1.5 -mx-1.5 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className={`inline-flex items-center gap-1 text-[11px] font-semibold ${tag.textClass}`}>
                            <EventKindIcon event={ev} className="w-3 h-3 shrink-0" />
                            <span className="truncate">{ev.shortLabel}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">{ev.storeName}</p>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums font-medium text-slate-600 whitespace-nowrap shrink-0">
                          {ev.dateIso}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
