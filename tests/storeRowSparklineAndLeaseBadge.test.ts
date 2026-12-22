import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStoreTrailingSixMonthRevenueTrend,
  formatCompactTrailingUsd,
} from '../src/engines/store-row-revenue-sparkline';
import {
  getLeaseCountdownStatus,
  LEASE_CRITICAL_THRESHOLD_DAYS,
  LEASE_IMMEDIATE_THRESHOLD_DAYS,
  matchesLeaseRenewalFilter,
  summarizePortfolioLeaseAlerts,
} from '../src/engines/portfolio-lease';
import {
  applyLeaseNotesTemplate,
  buildLocationFormValues,
  LEASE_NOTES_QUICK_FILL_TEMPLATES,
  MAX_LOCATION_LEASE_NOTES_LENGTH,
  validateLocationFormInput,
} from '../src/engines/portfolio-batch';
import type { LocationRecord } from '../src/types/washbiz';

describe('My Stores trailing 6-month gross revenue sparkline engine', () => {
  it('produces exactly 6 chronological trailing months anchored to live current monthly revenue', () => {
    const trend = buildStoreTrailingSixMonthRevenueTrend({
      locationId: 'store-alpha',
      monthlyRevenue: 28_500,
      status: 'active',
      machineCount: 40,
      operationalCount: 39,
      rentToRevenuePercent: 16.5,
      referenceMonthIndex: 11, // Dec
      referenceYear: 2026,
    });

    assert.equal(trend.points.length, 6);
    assert.deepEqual(
      trend.points.map((pt) => pt.period),
      ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    );
    assert.equal(trend.latestMonthlyRevenue, 28_500);
    assert.equal(trend.points[5].grossRevenue, 28_500);
    assert.equal(
      trend.trailingSixMonthTotal,
      trend.points.reduce((sum, pt) => sum + pt.grossRevenue, 0)
    );
    assert.equal(trend.hasRevenue, true);
    assert.equal(trend.direction, 'up');
    assert.ok(trend.deltaPercent > 0);
  });

  it('honors explicit previousMonthlyRevenue anchor and flags downward trajectory for declining stores', () => {
    const trend = buildStoreTrailingSixMonthRevenueTrend({
      locationId: 'store-maintenance',
      monthlyRevenue: 18_000,
      previousMonthlyRevenue: 22_500,
      status: 'maintenance',
      machineCount: 30,
      operationalCount: 20,
      referenceMonthIndex: 5, // Jun
      referenceYear: 2026,
    });

    assert.equal(trend.points.length, 6);
    assert.equal(trend.startMonthlyRevenue, 22_500);
    assert.equal(trend.latestMonthlyRevenue, 18_000);
    assert.equal(trend.deltaDollars, -4_500);
    assert.equal(trend.deltaPercent, -20);
    assert.equal(trend.direction, 'down');
  });

  it('handles zero-revenue stores gracefully without NaN or negative values', () => {
    const trend = buildStoreTrailingSixMonthRevenueTrend({
      locationId: 'store-empty',
      monthlyRevenue: 0,
      status: 'setup',
      referenceMonthIndex: 11,
      referenceYear: 2026,
    });

    assert.equal(trend.points.length, 6);
    assert.equal(trend.hasRevenue, false);
    assert.equal(trend.trailingSixMonthTotal, 0);
    assert.equal(trend.deltaPercent, 0);
    assert.equal(trend.direction, 'flat');
  });

  it('formats compact trailing 6-month gross dollar summaries cleanly', () => {
    assert.equal(formatCompactTrailingUsd(148_200), '$148.2k');
    assert.equal(formatCompactTrailingUsd(120_000), '$120k');
    assert.equal(formatCompactTrailingUsd(1_250_000), '$1.25M');
    assert.equal(formatCompactTrailingUsd(850), '$850');
  });
});

describe('My Stores 30-day and 90-day lease expiration countdown filters & summary', () => {
  it('marks leases within 90 days as critical and expired leases as expired', () => {
    const ref = '2026-12-19';

    const in45Days = getLeaseCountdownStatus('2027-02-02', ref);
    assert.equal(in45Days.urgency, 'critical');
    assert.equal(in45Days.daysRemaining, 45);
    assert.ok(in45Days.daysRemaining !== null && in45Days.daysRemaining <= LEASE_CRITICAL_THRESHOLD_DAYS);
    assert.equal(in45Days.shortLabel, '45d left');

    const exact90Days = getLeaseCountdownStatus('2027-03-19', ref);
    assert.equal(exact90Days.urgency, 'critical');
    assert.equal(exact90Days.daysRemaining, 90);

    const beyond90Days = getLeaseCountdownStatus('2027-03-20', ref);
    assert.equal(beyond90Days.urgency, 'warning');
    assert.equal(beyond90Days.daysRemaining, 91);

    const overdue = getLeaseCountdownStatus('2026-12-01', ref);
    assert.equal(overdue.urgency, 'expired');
    assert.equal(overdue.daysRemaining, -18);
    assert.equal(overdue.shortLabel, '18d overdue');
  });

  it('accurately counts and filters <=30d, <=90d, and <=180d lease expiration windows', () => {
    const ref = '2026-12-19';
    assert.equal(LEASE_IMMEDIATE_THRESHOLD_DAYS, 30);

    const base = {
      address: '100 Main St',
      status: 'active' as const,
      monthlyRent: 4200,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const locs: LocationRecord[] = [
      { ...base, id: 'loc-overdue', name: 'Overdue Store', leaseExpirationDate: '2026-12-10' },
      { ...base, id: 'loc-20d', name: '20-Day Store', leaseExpirationDate: '2027-01-08' },
      { ...base, id: 'loc-30d', name: '30-Day Store', leaseExpirationDate: '2027-01-18' },
      { ...base, id: 'loc-60d', name: '60-Day Store', leaseExpirationDate: '2027-02-17' },
      { ...base, id: 'loc-120d', name: '120-Day Store', leaseExpirationDate: '2027-04-18' },
      { ...base, id: 'loc-365d', name: 'Healthy Store', leaseExpirationDate: '2027-12-19' },
      { ...base, id: 'loc-unset', name: 'Unset Store' },
    ];

    const summary = summarizePortfolioLeaseAlerts(locs, ref);
    assert.equal(summary.within30DaysCount, 3); // overdue + 20d + 30d
    assert.equal(summary.within90DaysCount, 4); // + 60d
    assert.equal(summary.alertCount, 5); // + 120d

    assert.deepEqual(
      locs.filter((l) => matchesLeaseRenewalFilter(l, '30d', ref)).map((l) => l.id),
      ['loc-overdue', 'loc-20d', 'loc-30d']
    );
    assert.deepEqual(
      locs.filter((l) => matchesLeaseRenewalFilter(l, '90d', ref)).map((l) => l.id),
      ['loc-overdue', 'loc-20d', 'loc-30d', 'loc-60d']
    );
    assert.deepEqual(
      locs.filter((l) => matchesLeaseRenewalFilter(l, '180d', ref)).map((l) => l.id),
      ['loc-overdue', 'loc-20d', 'loc-30d', 'loc-60d', 'loc-120d']
    );
    assert.equal(locs.filter((l) => matchesLeaseRenewalFilter(l, 'all', ref)).length, locs.length);
  });
});

describe('Location landlord contact & renewal terms notes prefill and validation', () => {
  it('prefills existing leaseNotes when opening edit modal and defaults to empty string', () => {
    const withNotes = buildLocationFormValues({
      id: 'loc-1',
      name: 'Midtown Express Wash',
      address: '410 Oak Ave',
      status: 'active',
      monthlyRent: 4500,
      leaseExpirationDate: '2027-01-15',
      leaseNotes: 'Landlord: Crestline Realty (Sarah Lin, 555-0192). Two 5-yr options at 3% CPI cap; 90-day written notice.',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    assert.equal(
      withNotes.leaseNotes,
      'Landlord: Crestline Realty (Sarah Lin, 555-0192). Two 5-yr options at 3% CPI cap; 90-day written notice.'
    );

    const withoutNotes = buildLocationFormValues({
      id: 'loc-2',
      name: 'Oak Plaza Coin',
      address: '820 Pine Rd',
      status: 'active',
      monthlyRent: 3200,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    assert.equal(withoutNotes.leaseNotes, undefined);
  });

  it('trims valid leaseNotes and rejects notes exceeding MAX_LOCATION_LEASE_NOTES_LENGTH', () => {
    const valid = validateLocationFormInput({
      name: 'Midtown Express Wash',
      address: '410 Oak Ave',
      status: 'active',
      monthlyRentInput: '4500',
      leaseExpirationDate: '2027-01-15',
      leaseNotes: '  Call property manager 60 days prior to lock 5-year option.  ',
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.leaseNotes, 'Call property manager 60 days prior to lock 5-year option.');
    }

    const tooLong = validateLocationFormInput({
      name: 'Midtown Express Wash',
      address: '410 Oak Ave',
      status: 'active',
      monthlyRentInput: '4500',
      leaseNotes: 'x'.repeat(MAX_LOCATION_LEASE_NOTES_LENGTH + 1),
    });
    assert.equal(tooLong.ok, false);
    if (!tooLong.ok) {
      assert.match(tooLong.error, /1,000 characters/);
    }
  });

  it('inserts and appends escalation cap and CPI quick-fill templates without duplicating or exceeding limit', () => {
    assert.ok(LEASE_NOTES_QUICK_FILL_TEMPLATES.some((t) => /3%/.test(t.label)));
    assert.ok(LEASE_NOTES_QUICK_FILL_TEMPLATES.some((t) => /CPI/.test(t.label)));

    const first = applyLeaseNotesTemplate('', 'fixed_3pct_cap');
    assert.match(first, /3\.0% annual/);

    // Applying the same template twice does not duplicate the snippet
    assert.equal(applyLeaseNotesTemplate(first, 'fixed_3pct_cap'), first);

    // Appending a second template preserves existing contact/notes cleanly
    const combined = applyLeaseNotesTemplate('Landlord: Sarah Lin (555-0192)', 'cpi_capped_4pct');
    assert.ok(combined.startsWith('Landlord: Sarah Lin (555-0192)\n'));
    assert.match(combined, /CPI-U/);
    assert.ok(combined.length <= MAX_LOCATION_LEASE_NOTES_LENGTH);

    // Unknown template ID leaves notes untouched
    assert.equal(applyLeaseNotesTemplate('Existing note', 'nonexistent_id'), 'Existing note');
  });
});


