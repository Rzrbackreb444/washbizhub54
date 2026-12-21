import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateStoreLeaseReminders,
  extractLandlordEmailsFromNotes,
  DEFAULT_LEASE_REMINDER_CONFIG,
} from '../../shared/leaseReminderAutomation.ts';
import {
  getLeaseReminderAutomationState,
  resetLeaseReminderStateForTests,
  runLeaseReminderSweep,
  updateLeaseReminderAutomationState,
} from './leaseReminderService.ts';
import type { EmailDispatchRecord } from './emailService.ts';

test('extractLandlordEmailsFromNotes parses deduplicated landlord emails cleanly', () => {
  const emails = extractLandlordEmailsFromNotes(
    'Landlord: Oak Plaza LLC (Leasing@OakPlaza.com) | Backup: billing@oakplaza.com, leasing@oakplaza.com'
  );
  assert.deepEqual(emails, ['leasing@oakplaza.com', 'billing@oakplaza.com']);
  assert.deepEqual(extractLandlordEmailsFromNotes('Call landlord at 555-0192'), []);
});

test('runLeaseReminderSweep triggers 90d & 30d alerts to landlords and brokers, protects private notes from landlords, and deduplicates repeat runs', async () => {
  resetLeaseReminderStateForTests();

  const sentPayloads: Array<{
    templateKey: string;
    to: string;
    subject: string;
    html: string;
    text: string;
  }> = [];

  const fakeSend = async (params: {
    templateKey: EmailDispatchRecord['templateKey'];
    to: string | string[];
    subject: string;
    html: string;
    text: string;
    metadataSummary?: string;
  }): Promise<EmailDispatchRecord> => {
    const toStr = Array.isArray(params.to) ? params.to.join(', ') : params.to;
    sentPayloads.push({
      templateKey: params.templateKey,
      to: toStr,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return {
      id: `eml_lease_${sentPayloads.length}`,
      templateKey: params.templateKey,
      to: toStr,
      subject: params.subject,
      status: 'sent',
      provider: 'resend',
      providerMessageId: `msg_lease_${sentPayloads.length}`,
      errorMessage: '',
      metadataSummary: params.metadataSummary ?? '',
      createdAtIso: '2026-06-01T12:00:00.000Z',
    };
  };

  const stores = [
    {
      id: 'store-30d',
      name: 'Pinecrest Wash House',
      address: '840 Elm St, Austin, TX',
      monthlyRent: 3900,
      leaseExpirationDate: '2026-06-25', // 24 days from 2026-06-01 -> 30d urgent
      leaseNotes:
        'Landlord: maria@pinecrestrealty.com | PRIVATE NEGOTIATION: Push for 10yr option and 2% cap',
    },
    {
      id: 'store-90d',
      name: 'Oakwood Coin Laundry',
      address: '2100 Ross Ave, Dallas, TX',
      monthlyRent: 4600,
      leaseExpirationDate: '2026-08-20', // 80 days from 2026-06-01 -> 90d notice
      leaseNotes: 'Landlord: leasing@oakwoodplaza.com',
    },
    {
      id: 'store-longterm',
      name: 'Riverside Spin',
      address: '100 River Rd, Waco, TX',
      monthlyRent: 3200,
      leaseExpirationDate: '2029-12-31', // >90 days -> should NOT fire
      leaseNotes: 'Landlord: owner@riverside.com',
    },
  ];

  updateLeaseReminderAutomationState({
    config: {
      ...DEFAULT_LEASE_REMINDER_CONFIG,
      enabled: true,
      enable90DayAlerts: true,
      enable30DayAlerts: true,
      notifyLandlords: true,
      notifyBrokers: true,
      brokerEmails: ['broker@grandstageexits.com'],
    },
    stores,
  });

  // 1. Dry-run evaluates cleanly without sending
  const dryRun = await runLeaseReminderSweep({
    appBaseUrl: 'https://washbizhub.com',
    dryRun: true,
    nowMs: Date.parse('2026-06-01T12:00:00.000Z'),
    sendEmailFn: fakeSend as unknown as Parameters<typeof runLeaseReminderSweep>[0]['sendEmailFn'],
    persistFirestore: false,
  });
  assert.equal(dryRun.ok, true);
  assert.equal(dryRun.due30dStores, 1);
  assert.equal(dryRun.due90dStores, 1);
  assert.equal(dryRun.plannedDispatches, 4); // 2 stores * (1 landlord + 1 broker)
  assert.equal(dryRun.sent, 0);
  assert.equal(sentPayloads.length, 0);

  // 2. Live sweep dispatches all 4 emails
  const liveRun = await runLeaseReminderSweep({
    appBaseUrl: 'https://washbizhub.com',
    dryRun: false,
    nowMs: Date.parse('2026-06-01T12:00:00.000Z'),
    brokerContactName: 'Nick Kremers',
    brokerContactEmail: 'nick@washbizhub.com',
    sendEmailFn: fakeSend as unknown as Parameters<typeof runLeaseReminderSweep>[0]['sendEmailFn'],
    persistFirestore: false,
  });

  assert.equal(liveRun.ok, true);
  assert.equal(liveRun.sent, 4);
  assert.equal(liveRun.failed, 0);
  assert.equal(sentPayloads.length, 4);

  // Verify privacy: landlord email NEVER contains private broker negotiation notes
  const landlord30 = sentPayloads.find((p) => p.to === 'maria@pinecrestrealty.com');
  assert.ok(landlord30);
  assert.equal(landlord30.templateKey, 'lease_expiration_30d_alert');
  assert.ok(!landlord30.html.includes('PRIVATE NEGOTIATION'));
  assert.ok(!landlord30.text.includes('PRIVATE NEGOTIATION'));

  // Verify broker email DOES include private escalation notes
  const broker30 = sentPayloads.find(
    (p) => p.to === 'broker@grandstageexits.com' && p.templateKey === 'lease_expiration_30d_alert'
  );
  assert.ok(broker30);
  assert.ok(broker30.html.includes('PRIVATE NEGOTIATION'));

  // Verify 90d template used for Oakwood
  const landlord90 = sentPayloads.find((p) => p.to === 'leasing@oakwoodplaza.com');
  assert.ok(landlord90);
  assert.equal(landlord90.templateKey, 'lease_expiration_90d_alert');

  // 3. Second sweep on same day deduplicates all 4 milestones (0 new emails)
  const repeatRun = await runLeaseReminderSweep({
    appBaseUrl: 'https://washbizhub.com',
    dryRun: false,
    nowMs: Date.parse('2026-06-01T18:00:00.000Z'),
    sendEmailFn: fakeSend as unknown as Parameters<typeof runLeaseReminderSweep>[0]['sendEmailFn'],
    persistFirestore: false,
  });
  assert.equal(repeatRun.sent, 0);
  assert.equal(repeatRun.skippedAlreadySent, 4);
  assert.equal(getLeaseReminderAutomationState().sentCount, 4);

  // 4. Advance clock 60 days so Oakwood enters the 30-day window -> fires 30d alerts cleanly!
  const evalLater = evaluateStoreLeaseReminders(
    [stores[1]],
    getLeaseReminderAutomationState().config,
    '2026-07-25'
  );
  assert.equal(evalLater[0].activeMilestone, '30d');
});
