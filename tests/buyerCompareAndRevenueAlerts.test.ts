import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeComparisonWinners,
  computeOverallComparisonWinner,
  upsertComparedStore,
  type ComparedStoreRecord,
} from '../src/utils/comparedStores';
import {
  buildWebhookRequestBody,
  isSlackWebhookHostname,
  validateWebhookUrlSync,
} from '../server/webhook-dispatcher';

describe('Side-by-Side Buyer Deal Comparison Financials', () => {
  it('tracks Deal Simulator Pro financial metrics and identifies metric + overall winners', () => {
    let list: ComparedStoreRecord[] = [];

    list = upsertComparedStore(list, {
      address: '101 Main St, Austin, TX 78701',
      storeName: 'Deal A — Corner Plaza Coin',
      isPrimarySubject: true,
      cleanbiScore: 86,
      cleanbiGrade: 'A',
      renterDensityPercent: 62,
      medianHouseholdIncome: 68_000,
      competitorsWithin1_5Miles: 2,
      valuationLow: 380_000,
      valuationMid: 430_000,
      valuationHigh: 480_000,
      askingPrice: 395_000,
      monthlyGrossRevenue: 28_500,
      annualSde: 124_000,
      sbaDscr: 1.62,
      cashOnCashRoi: 38.5,
      rentToRevenuePercent: 14.2,
    });

    list = upsertComparedStore(list, {
      address: '450 Oak Ave, Austin, TX 78704',
      storeName: 'Deal B — Oak Strip Wash',
      isPrimarySubject: false,
      cleanbiScore: 74,
      cleanbiGrade: 'B',
      renterDensityPercent: 48,
      medianHouseholdIncome: 72_000,
      competitorsWithin1_5Miles: 5,
      valuationLow: 310_000,
      valuationMid: 350_000,
      valuationHigh: 390_000,
      askingPrice: 440_000,
      monthlyGrossRevenue: 22_000,
      annualSde: 88_000,
      sbaDscr: 1.18,
      cashOnCashRoi: 19.4,
      rentToRevenuePercent: 21.5,
    });

    assert.equal(list.length, 2);
    const dealA = list[0];
    const dealB = list[1];

    const winners = computeComparisonWinners(list);
    assert.deepEqual(winners.askingPrice.winnerIds, [dealA.id]);
    assert.deepEqual(winners.monthlyGrossRevenue.winnerIds, [dealA.id]);
    assert.deepEqual(winners.annualSde.winnerIds, [dealA.id]);
    assert.deepEqual(winners.sbaDscr.winnerIds, [dealA.id]);
    assert.deepEqual(winners.cashOnCashRoi.winnerIds, [dealA.id]);
    assert.deepEqual(winners.rentToRevenuePercent.winnerIds, [dealA.id]);
    assert.deepEqual(winners.medianHouseholdIncome.winnerIds, [dealB.id]);

    const overall = computeOverallComparisonWinner(list, winners);
    assert.equal(overall.winnerStoreId, dealA.id);
    assert.equal(overall.isTie, false);
    assert.ok(overall.winCount > overall.totalScoredMetrics / 2);
  });
});

describe('Automated Revenue Drop Alerts — Slack & Webhook Security', () => {
  it('detects Slack Incoming Webhook hosts and formats Block Kit revenue shortfall payloads', () => {
    assert.equal(isSlackWebhookHostname('hooks.slack.com'), true);
    assert.equal(isSlackWebhookHostname('hooks.gov.slack.com'), true);
    assert.equal(isSlackWebhookHostname('hooks.zapier.com'), false);

    const slackBody = buildWebhookRequestBody({
      hostname: 'hooks.slack.com',
      eventType: 'revenue_threshold_alert',
      sentAt: '2026-12-18T18:00:00.000Z',
      payload: {
        severity: 'critical',
        rangeLabel: 'Trailing 12M',
        storeCount: 3,
        targetMonthlyRevenueUsd: 45_000,
        thresholdFloorUsd: 40_500,
        breachedMonthCount: 4,
        totalMonthCount: 12,
        worstMonthLabel: 'Oct 2026',
        worstMonthActualUsd: 36_200,
        worstMonthShortfallPercent: 19.6,
        worstMonthShortfallDollars: 8_800,
      },
    });

    assert.equal(typeof slackBody.text, 'string');
    assert.ok(String(slackBody.text).includes('Oct 2026'));
    assert.ok(String(slackBody.text).includes('19.6%'));
    assert.equal(Array.isArray(slackBody.blocks), true);

    const genericBody = buildWebhookRequestBody({
      hostname: 'hooks.zapier.com',
      eventType: 'revenue_threshold_alert',
      sentAt: '2026-12-18T18:00:00.000Z',
      payload: { worstMonthLabel: 'Oct 2026' },
    });

    assert.equal(genericBody.source, 'WashBizHub');
    assert.equal(genericBody.event, 'revenue_threshold_alert');
    assert.equal((genericBody.data as Record<string, unknown>).worstMonthLabel, 'Oct 2026');
  });

  it('rejects non-HTTPS, localhost, and private/metadata webhook URLs', () => {
    assert.equal(validateWebhookUrlSync('http://hooks.slack.com/services/A/B/C').valid, false);
    assert.equal(validateWebhookUrlSync('https://localhost/hook').valid, false);
    assert.equal(validateWebhookUrlSync('https://169.254.169.254/latest/meta-data').valid, false);
    assert.equal(
      validateWebhookUrlSync('https://metadata.google.internal/computeMetadata').valid,
      false
    );
    assert.equal(
      validateWebhookUrlSync('https://hooks.slack.com/services/T000/B000/XXXX').valid,
      true
    );
  });
});
