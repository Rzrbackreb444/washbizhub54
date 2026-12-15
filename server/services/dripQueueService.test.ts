import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextSendAtIso,
  createInitialDripRecord,
  determineNextDueStep,
  processDueDripSequences,
  verifyCronSecretHeader,
  type DripSequenceRecord,
} from './dripQueueService.ts';
import type { EmailLogRecord } from './emailService.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

test('verifyCronSecretHeader validates x-cron-secret and Bearer header in constant time', () => {
  assert.equal(
    verifyCronSecretHeader({
      cronSecretHeader: 'super-secret-cron-token',
      expectedSecret: 'super-secret-cron-token',
    }),
    true
  );

  assert.equal(
    verifyCronSecretHeader({
      authorizationHeader: 'Bearer super-secret-cron-token',
      expectedSecret: 'super-secret-cron-token',
    }),
    true
  );

  assert.equal(
    verifyCronSecretHeader({
      cronSecretHeader: 'wrong-secret',
      expectedSecret: 'super-secret-cron-token',
    }),
    false
  );

  assert.equal(
    verifyCronSecretHeader({
      cronSecretHeader: 'super-secret-cron-token',
      expectedSecret: '',
    }),
    false
  );
});

test('4-step CLEANBI drip progression advances Day 0 -> Day 2 -> Day 4 -> Day 7 -> completed idempotently', async () => {
  const day0Iso = '2026-11-01T12:00:00.000Z';
  const day0Ms = Date.parse(day0Iso);

  let record: DripSequenceRecord = createInitialDripRecord({
    id: 'drip-test-001',
    recipientEmail: 'Buyer@Example.com',
    address: '2100 Ross Ave, Dallas, TX',
    grade: 'A-',
    score: 86,
    renterDensityPercent: 64,
    competitorsWithin1_5Miles: 2,
    step1Sent: true,
    nowIso: day0Iso,
  });

  assert.equal(record.step, 1);
  assert.equal(record.lastSentStep, 1);
  assert.equal(record.nextSendAt, computeNextSendAtIso(day0Iso, 1));
  assert.equal(determineNextDueStep(record, day0Ms + 1 * DAY_MS), null);

  const sentTemplates: string[] = [];
  const mockSend = async (args: {
    templateKey: EmailLogRecord['templateKey'];
    to: string;
    subject: string;
    html: string;
    text: string;
    metadataSummary: string;
    unsubscribeUrl: string;
  }): Promise<EmailLogRecord> => {
    sentTemplates.push(`${args.templateKey}:${args.subject}`);
    return {
      id: `eml-${sentTemplates.length}`,
      templateKey: args.templateKey,
      to: args.to,
      subject: args.subject,
      status: 'sent',
      provider: 'resend',
      providerMessageId: `re_msg_${sentTemplates.length}`,
      httpStatus: 200,
      errorMessage: '',
      metadataSummary: args.metadataSummary,
      createdAtIso: new Date().toISOString(),
    };
  };

  // Day +1: Not yet due
  const runDay1 = await processDueDripSequences({
    records: [record],
    nowMs: day0Ms + 1 * DAY_MS,
    appBaseUrl: 'https://washbizhub.com',
    sendEmail: mockSend,
    onRecordUpdated: (u) => {
      record = u;
    },
  });
  assert.equal(runDay1.due, 0);
  assert.equal(runDay1.skippedNotDue, 1);
  assert.equal(sentTemplates.length, 0);

  // Day +2: Sends Step 2 ("The 3 numbers SBA lenders check first")
  const runDay2 = await processDueDripSequences({
    records: [record],
    nowMs: day0Ms + 2 * DAY_MS,
    appBaseUrl: 'https://washbizhub.com',
    sendEmail: mockSend,
    onRecordUpdated: (u) => {
      record = u;
    },
  });
  assert.equal(runDay2.sent, 1);
  assert.equal(record.step, 2);
  assert.equal(record.lastSentStep, 2);
  assert.equal(sentTemplates[0], 'free_grade_day2:The 3 numbers SBA lenders check first');

  // Re-running immediately at Day +2 is strictly idempotent (0 duplicates)
  const runDay2Repeat = await processDueDripSequences({
    records: [record],
    nowMs: day0Ms + 2 * DAY_MS + 60_000,
    appBaseUrl: 'https://washbizhub.com',
    sendEmail: mockSend,
    onRecordUpdated: (u) => {
      record = u;
    },
  });
  assert.equal(runDay2Repeat.sent, 0);
  assert.equal(runDay2Repeat.skippedNotDue, 1);
  assert.equal(sentTemplates.length, 1);

  // Day +4: Sends Step 3 ("How to spot an inflated laundromat P&L in 60 seconds")
  const runDay4 = await processDueDripSequences({
    records: [record],
    nowMs: day0Ms + 4 * DAY_MS,
    appBaseUrl: 'https://washbizhub.com',
    sendEmail: mockSend,
    onRecordUpdated: (u) => {
      record = u;
    },
  });
  assert.equal(runDay4.sent, 1);
  assert.equal(record.step, 3);
  assert.equal(
    sentTemplates[1],
    'free_grade_day4:How to spot an inflated laundromat P&L in 60 seconds'
  );

  // Day +7: Sends Step 4 ("Looking to buy or sell?") and marks completed
  const runDay7 = await processDueDripSequences({
    records: [record],
    nowMs: day0Ms + 7 * DAY_MS,
    appBaseUrl: 'https://washbizhub.com',
    sendEmail: mockSend,
    onRecordUpdated: (u) => {
      record = u;
    },
  });
  assert.equal(runDay7.sent, 1);
  assert.equal(record.step, 4);
  assert.equal(record.status, 'completed');
  assert.equal(record.nextSendAt, null);
  assert.equal(sentTemplates[2], 'free_grade_day7:Looking to buy or sell?');

  // Day +10: Completed sequence is skipped forever
  const runDay10 = await processDueDripSequences({
    records: [record],
    nowMs: day0Ms + 10 * DAY_MS,
    appBaseUrl: 'https://washbizhub.com',
    sendEmail: mockSend,
  });
  assert.equal(runDay10.skippedCompleted, 1);
  assert.equal(runDay10.sent, 0);
});

test('processDueDripSequences skips unsubscribed users and does NOT advance step on delivery failure', async () => {
  const day0Iso = '2026-11-01T12:00:00.000Z';
  const day3Ms = Date.parse(day0Iso) + 3 * DAY_MS;

  const unsubSeq = createInitialDripRecord({
    id: 'drip-unsub',
    recipientEmail: 'optout@example.com',
    address: '100 Main St',
    grade: 'B',
    score: 75,
    step1Sent: true,
    nowIso: day0Iso,
  });

  const failingSeq = createInitialDripRecord({
    id: 'drip-fail',
    recipientEmail: 'retry@example.com',
    address: '200 Oak St',
    grade: 'A',
    score: 91,
    step1Sent: true,
    nowIso: day0Iso,
  });

  const updatedRecords: DripSequenceRecord[] = [];
  const summary = await processDueDripSequences({
    records: [unsubSeq, failingSeq],
    nowMs: day3Ms,
    appBaseUrl: 'https://washbizhub.com',
    unsubscribedEmails: new Set(['optout@example.com']),
    sendEmail: async (args) => ({
      id: 'eml-fail-1',
      templateKey: args.templateKey,
      to: args.to,
      subject: args.subject,
      status: 'failed',
      provider: 'resend',
      providerMessageId: '',
      httpStatus: 502,
      errorMessage: 'Resend temporary outage',
      metadataSummary: args.metadataSummary,
      createdAtIso: new Date().toISOString(),
    }),
    onRecordUpdated: (u) => {
      updatedRecords.push(u);
    },
  });

  assert.equal(summary.skippedUnsubscribed, 1);
  assert.equal(summary.due, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.sent, 0);
  // The unsubscribed record was synced to unsubscribed=true, while failingSeq did NOT advance
  assert.equal(updatedRecords.length, 1);
  assert.equal(updatedRecords[0].id, 'drip-unsub');
  assert.equal(updatedRecords[0].unsubscribed, true);
  assert.equal(updatedRecords[0].status, 'unsubscribed');
  assert.equal(failingSeq.step, 1);
});

test('createInitialDripRecord keeps an unscanned competitor count unknown instead of inventing one', () => {
  const unscanned = createInitialDripRecord({
    recipientEmail: 'Buyer@Example.com',
    address: '5901 Maple Ave, Dallas, TX 75235',
    grade: 'B+',
    score: 81,
    renterDensityPercent: 86,
    competitorsWithin1_5Miles: null,
    step1Sent: false,
  });
  assert.equal(unscanned.competitorsWithin1_5Miles, null);
  const omitted = createInitialDripRecord({
    recipientEmail: 'buyer@example.com',
    address: '5901 Maple Ave, Dallas, TX 75235',
    grade: 'B+',
    score: 81,
    step1Sent: false,
  });
  assert.equal(omitted.competitorsWithin1_5Miles, null);
});
