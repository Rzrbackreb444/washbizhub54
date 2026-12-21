import assert from 'node:assert/strict';
import test from 'node:test';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import {
  buildCalendarMonthGrid,
  buildPortfolioCalendarEvents,
  filterPortfolioCalendarEvents,
  findNextEventOfKind,
  summarizeCalendarMonthEvents,
} from './portfolio-calendar';

const SAMPLE_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-oak',
    name: 'Oakwood Coin Laundry',
    address: '2100 Ross Ave, Dallas, TX',
    status: 'active',
    monthlyRent: 4600,
    leaseExpirationDate: '2026-08-20',
    leaseNotes: 'Landlord: leasing@oakwoodplaza.com · 5yr option notice due 60d prior',
    createdAt: '2025-01-01T00:00:00Z',
  },
  {
    id: 'loc-pine',
    name: 'Pinecrest Wash House',
    address: '840 Elm St, Austin, TX',
    status: 'maintenance',
    monthlyRent: 3900,
    leaseExpirationDate: '2026-06-25',
    createdAt: '2025-02-01T00:00:00Z',
  },
];

const SAMPLE_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-w1',
    locationId: 'loc-oak',
    label: 'Speed Queen 60lb #1',
    category: 'Washer',
    capacity: '60 lb',
    status: 'operational',
    vendPrice: 8.5,
    operatingHours: 1620,
    serviceIntervalHours: 1500, // Overdue
    createdAt: '2025-01-01T00:00:00Z',
  },
  {
    id: 'eq-d1',
    locationId: 'loc-oak',
    label: 'Dexter Stack Dryer #4',
    category: 'Dryer',
    capacity: '30 lb',
    status: 'operational',
    vendPrice: 0.25,
    operatingHours: 910,
    serviceIntervalHours: 1000, // 90 hrs left / 9 hrs/day = 10 days -> 2026-06-11
    createdAt: '2025-01-01T00:00:00Z',
  },
];

test('buildPortfolioCalendarEvents plots lease expirations, 90d/30d triggers, overdue PM, projected PM, and monthly OEM cycles', () => {
  const events = buildPortfolioCalendarEvents({
    locations: SAMPLE_LOCATIONS,
    equipment: SAMPLE_EQUIPMENT,
    viewYear: 2026,
    viewMonthIndex: 5, // June 2026
    referenceDateIso: '2026-06-01',
    includeWeeklyRoutine: false,
  });

  // Lease expirations present
  const pineExp = events.find((e) => e.kind === 'lease_expiration' && e.storeId === 'loc-pine');
  assert.ok(pineExp);
  assert.equal(pineExp.dateIso, '2026-06-25');
  assert.equal(pineExp.priority, 'critical'); // 24 days left <= 30d

  const oakExp = events.find((e) => e.kind === 'lease_expiration' && e.storeId === 'loc-oak');
  assert.ok(oakExp);
  assert.equal(oakExp.dateIso, '2026-08-20');
  assert.equal(oakExp.priority, 'warning'); // 80 days left <= 90d

  // 90-day and 30-day automated reminder triggers plotted cleanly
  const oak30Reminder = events.find(
    (e) => e.kind === 'lease_reminder' && e.storeId === 'loc-oak' && e.reminderMilestone === '30d'
  );
  assert.ok(oak30Reminder);
  assert.equal(oak30Reminder.dateIso, '2026-07-21');

  const oak90Reminder = events.find(
    (e) => e.kind === 'lease_reminder' && e.storeId === 'loc-oak' && e.reminderMilestone === '90d'
  );
  assert.ok(oak90Reminder);
  assert.equal(oak90Reminder.dateIso, '2026-05-22');

  // Overdue hour-meter machine anchored on reference date (2026-06-01)
  const overduePm = events.find((e) => e.equipmentId === 'eq-w1');
  assert.ok(overduePm);
  assert.equal(overduePm.dateIso, '2026-06-01');
  assert.equal(overduePm.cadence, 'Overdue PM');

  // Operational machine projected 10 days out (90 hrs / 9 hrs per day)
  const projectedPm = events.find((e) => e.equipmentId === 'eq-d1');
  assert.ok(projectedPm);
  assert.equal(projectedPm.dateIso, '2026-06-11');
  assert.equal(projectedPm.cadence, 'Hour-Meter PM');

  // Monthly OEM PM on first business day of June 2026 (2026-06-01 is a Monday)
  const monthlyOak = events.find(
    (e) => e.cadence === 'Monthly OEM' && e.storeId === 'loc-oak'
  );
  assert.ok(monthlyOak);
  assert.equal(monthlyOak.dateIso, '2026-06-01');
});

test('buildCalendarMonthGrid aligns Sunday-Saturday weeks and summarizes month metrics accurately', () => {
  const events = buildPortfolioCalendarEvents({
    locations: SAMPLE_LOCATIONS,
    equipment: SAMPLE_EQUIPMENT,
    viewYear: 2026,
    viewMonthIndex: 5, // June 2026
    referenceDateIso: '2026-06-01',
    includeWeeklyRoutine: true,
  });

  const grid = buildCalendarMonthGrid(2026, 5, events, '2026-06-01');
  assert.ok(grid.length === 35 || grid.length === 42);

  const june1Cell = grid.find((c) => c.dateIso === '2026-06-01');
  assert.ok(june1Cell);
  assert.equal(june1Cell.isToday, true);
  assert.equal(june1Cell.isCurrentMonth, true);
  assert.ok(june1Cell.events.length >= 3);

  const juneSummary = summarizeCalendarMonthEvents(2026, 5, events);
  assert.equal(juneSummary.leaseExpirations, 1); // Pinecrest expires June 25
  assert.ok(juneSummary.preventiveMaintenance >= 4);

  const onlyLeases = filterPortfolioCalendarEvents(events, 'leases');
  assert.equal(onlyLeases.length, 2);
  assert.ok(onlyLeases.every((e) => e.kind === 'lease_expiration'));

  const nextLease = findNextEventOfKind(events, 'lease_expiration', '2026-06-01');
  assert.equal(nextLease?.storeId, 'loc-pine');
});
