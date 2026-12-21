import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKpiLeaseNotificationSummary,
  compareLocationsByLeaseExpiration,
  formatLeaseExpirationDate,
  getLeaseCountdownStatus,
  isValidLeaseExpirationDate,
  parseLeaseExpirationDate,
  summarizePortfolioLeaseAlerts,
  validateLeaseExpirationInput,
} from './portfolio-lease';
import type { LocationRecord } from '../types/washbiz';

function makeStore(id: string, name: string, leaseExpirationDate?: string): LocationRecord {
  return {
    id,
    name,
    address: '100 Main St, Dallas, TX',
    status: 'active',
    monthlyRent: 4200,
    leaseExpirationDate,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('portfolio-lease date validation & formatting', () => {
  it('accepts real YYYY-MM-DD calendar dates including leap days and rejects impossible dates', () => {
    assert.equal(isValidLeaseExpirationDate('2028-02-29'), true);
    assert.equal(isValidLeaseExpirationDate('2027-02-29'), false);
    assert.equal(isValidLeaseExpirationDate('2026-04-31'), false);
    assert.equal(isValidLeaseExpirationDate('04/15/2027'), false);
    assert.equal(isValidLeaseExpirationDate('1899-01-01'), false);
    assert.equal(isValidLeaseExpirationDate(''), false);
  });

  it('parses unknown values safely and validates optional form input', () => {
    assert.equal(parseLeaseExpirationDate('2027-08-15'), '2027-08-15');
    assert.equal(parseLeaseExpirationDate(''), undefined);
    assert.equal(parseLeaseExpirationDate('not-a-date'), undefined);
    assert.equal(parseLeaseExpirationDate(null), undefined);

    assert.deepEqual(validateLeaseExpirationInput(''), { ok: true, value: '' });
    assert.deepEqual(validateLeaseExpirationInput('  2027-11-30  '), {
      ok: true,
      value: '2027-11-30',
    });
    const invalid = validateLeaseExpirationInput('2026-02-30');
    assert.equal(invalid.ok, false);
  });

  it('formats validated dates into readable short labels', () => {
    assert.equal(formatLeaseExpirationDate('2027-08-05'), 'Aug 5, 2027');
    assert.equal(formatLeaseExpirationDate(undefined), null);
    assert.equal(formatLeaseExpirationDate('invalid'), null);
  });
});

describe('portfolio-lease countdown tiers', () => {
  const REF_DATE = '2026-06-01';

  it('classifies expired, today, critical, warning, upcoming, healthy, and unset leases accurately', () => {
    const expired = getLeaseCountdownStatus('2026-05-15', REF_DATE);
    assert.equal(expired.urgency, 'expired');
    assert.equal(expired.daysRemaining, -17);
    assert.equal(expired.shortLabel, '17d overdue');
    assert.equal(expired.statusLabel, 'Expired');
    assert.equal(expired.isAlert, true);

    const expiresToday = getLeaseCountdownStatus('2026-06-01', REF_DATE);
    assert.equal(expiresToday.urgency, 'expired');
    assert.equal(expiresToday.daysRemaining, 0);
    assert.equal(expiresToday.shortLabel, 'Expires today');
    assert.equal(expiresToday.isAlert, true);

    const critical = getLeaseCountdownStatus('2026-07-15', REF_DATE);
    assert.equal(critical.urgency, 'critical');
    assert.equal(critical.daysRemaining, 44);
    assert.equal(critical.shortLabel, '44d left');
    assert.equal(critical.statusLabel, 'Renewal critical');
    assert.equal(critical.isAlert, true);

    const warning = getLeaseCountdownStatus('2026-10-15', REF_DATE);
    assert.equal(warning.urgency, 'warning');
    assert.equal(warning.daysRemaining, 136);
    assert.equal(warning.statusLabel, 'Renewal soon');
    assert.equal(warning.isAlert, true);

    const upcoming = getLeaseCountdownStatus('2027-03-01', REF_DATE);
    assert.equal(upcoming.urgency, 'upcoming');
    assert.equal(upcoming.daysRemaining, 273);
    assert.equal(upcoming.isAlert, false);

    const healthy = getLeaseCountdownStatus('2030-06-01', REF_DATE);
    assert.equal(healthy.urgency, 'healthy');
    assert.equal(healthy.shortLabel, '4 yrs left');
    assert.equal(healthy.isAlert, false);

    const unset = getLeaseCountdownStatus(undefined, REF_DATE);
    assert.equal(unset.urgency, 'unset');
    assert.equal(unset.daysRemaining, null);
    assert.equal(unset.isAlert, false);
  });
});

describe('portfolio-lease portfolio summarization & sorting', () => {
  const REF_DATE = '2026-06-01';

  it('summarizes renewal alerts sorted soonest-first and counts all tiers accurately', () => {
    const stores = [
      makeStore('loc-healthy', 'Healthy Store', '2031-01-01'),
      makeStore('loc-warning', 'Warning Store', '2026-11-01'),
      makeStore('loc-expired', 'Expired Store', '2026-04-01'),
      makeStore('loc-unset', 'Unset Store', undefined),
      makeStore('loc-critical', 'Critical Store', '2026-07-10'),
      makeStore('loc-upcoming', 'Upcoming Store', '2027-02-01'),
    ];

    const summary = summarizePortfolioLeaseAlerts(stores, REF_DATE);
    assert.equal(summary.trackedCount, 5);
    assert.equal(summary.untrackedCount, 1);
    assert.equal(summary.expiredCount, 1);
    assert.equal(summary.criticalCount, 1);
    assert.equal(summary.warningCount, 1);
    assert.equal(summary.upcomingCount, 1);
    assert.equal(summary.healthyCount, 1);
    assert.equal(summary.alertCount, 3);
    assert.deepEqual(
      summary.alerts.map((item) => item.location.id),
      ['loc-expired', 'loc-critical', 'loc-warning']
    );
    assert.equal(summary.nextExpiring?.location.id, 'loc-expired');
  });

  it('sorts dated stores asc/desc while keeping undated stores at the bottom', () => {
    const stores = [
      makeStore('loc-unset', 'Alpha Unset', undefined),
      makeStore('loc-far', 'Far Lease', '2032-05-01'),
      makeStore('loc-soon', 'Soon Lease', '2026-08-01'),
      makeStore('loc-mid', 'Mid Lease', '2028-01-15'),
    ];

    const asc = [...stores].sort((a, b) => compareLocationsByLeaseExpiration(a, b, 'asc'));
    assert.deepEqual(
      asc.map((s) => s.id),
      ['loc-soon', 'loc-mid', 'loc-far', 'loc-unset']
    );

    const desc = [...stores].sort((a, b) => compareLocationsByLeaseExpiration(a, b, 'desc'));
    assert.deepEqual(
      desc.map((s) => s.id),
      ['loc-far', 'loc-mid', 'loc-soon', 'loc-unset']
    );
  });

  it('builds 30-day and 90-day KPI notification badge metadata with tooltips and breakdowns', () => {
    const stores = [
      makeStore('loc-overdue', 'Oak Cliff Overdue', '2026-05-20'), // -12d (<=30d)
      makeStore('loc-urgent', 'Midtown Urgent', '2026-06-22'), // 21d (<=30d)
      makeStore('loc-warn-a', 'Lakewood 60d', '2026-07-31'), // 60d (31-90d)
      makeStore('loc-warn-b', 'Plano 85d', '2026-08-25'), // 85d (31-90d)
      makeStore('loc-150d', 'Frisco 150d', '2026-10-29'), // 150d (91-180d)
      makeStore('loc-healthy', 'Austin Long-Term', '2030-01-01'),
    ];

    const summary = summarizePortfolioLeaseAlerts(stores, REF_DATE);
    const badges = buildKpiLeaseNotificationSummary(summary);

    assert.equal(badges.within30DaysCount, 2);
    assert.equal(badges.within90DaysCount, 4);
    assert.equal(badges.between31And90DaysCount, 2);
    assert.equal(badges.expiredCount, 1);
    assert.equal(badges.hasUrgent30d, true);
    assert.equal(badges.hasWarning90d, true);
    assert.deepEqual(badges.urgent30dStoreNames, ['Oak Cliff Overdue', 'Midtown Urgent']);
    assert.deepEqual(badges.warning90dStoreNames, [
      'Oak Cliff Overdue',
      'Midtown Urgent',
      'Lakewood 60d',
    ]);
    assert.match(badges.urgent30dTooltip, /2 stores expiring within 30 days/);
    assert.match(badges.urgent30dTooltip, /Oak Cliff Overdue, Midtown Urgent/);
    assert.match(badges.warning90dTooltip, /4 stores expiring within 90 days/);
    assert.match(badges.warning90dTooltip, /2 ≤30d, 2 in 31–90d/);

    const healthyOnly = buildKpiLeaseNotificationSummary(
      summarizePortfolioLeaseAlerts([makeStore('loc-ok', 'Safe Store', '2031-05-01')], REF_DATE)
    );
    assert.equal(healthyOnly.hasUrgent30d, false);
    assert.equal(healthyOnly.hasWarning90d, false);
    assert.equal(healthyOnly.within30DaysCount, 0);
    assert.equal(healthyOnly.within90DaysCount, 0);
  });
});
