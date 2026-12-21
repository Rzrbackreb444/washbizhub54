import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildValuationCalculatorUrlForLead,
  collectFundingPartnerTags,
  computeFundingLeadsKpis,
  filterFundingLeads,
  fundingInquiryStatusUpdateSchema,
  fundingPartnerClickSchema,
  joinFundingInquiriesWithEmailLogs,
  normalizeFundingInquiryStatus,
  resolveFundingPartnerDealValue,
  type FundingEmailLogSummary,
  type FundingInquiryRecord,
} from '../../shared/schemas/fundingInquiry.ts';

const SAMPLE_INQUIRIES: FundingInquiryRecord[] = [
  {
    id: 'fnd-1001',
    partnerTag: 'South End Capital',
    name: 'Elena Vance',
    email: 'elena@vancelaundry.com',
    phone: '(512) 555-0144',
    targetAmount: 425_000,
    purpose: 'Acquisition',
    creditTier: '720+ (Excellent)',
    notes: 'SBA 7(a) acquisition with 12-year lease in Austin, TX.',
    propertyLabel: '1402 S Congress Ave, Austin, TX 78704',
    activeAskingPrice: 500_000,
    activeMaxSbaLoan: 425_000,
    source: 'funding_hub',
    status: 'submitted',
    createdAtIso: '2026-12-18T14:00:00.000Z',
    updatedAtIso: '2026-12-19T09:15:00.000Z',
  },
  {
    id: 'fnd-1002',
    partnerTag: 'David Allen Capital (DAC)',
    name: 'Marcus Cole',
    email: 'marcus@colewash.io',
    phone: '(404) 555-0188',
    targetAmount: 85_000,
    purpose: 'Retool',
    creditTier: '680-719 (Good)',
    notes: 'Replacing 8 40lb washers with high-extract Dexter units.',
    propertyLabel: '228 Peachtree Rd, Atlanta, GA 30305',
    activeRetoolCapex: 95_000,
    source: 'funding_hub',
    status: 'funded',
    createdAtIso: '2026-12-17T10:30:00.000Z',
  },
  {
    id: 'fnd-1003',
    partnerTag: 'MyPartner / ROK Financial',
    name: 'Dana Patel',
    email: 'dana@patelclean.com',
    phone: '(312) 555-0119',
    targetAmount: 190_000,
    purpose: 'Equipment',
    creditTier: '640-679 (Fair)',
    notes: 'Card system upgrade plus 12 stack dryers.',
    propertyLabel: '',
    source: 'funding_hub',
    status: 'new',
    createdAtIso: '2026-12-19T16:45:00.000Z',
  },
];

const SAMPLE_EMAIL_LOGS: FundingEmailLogSummary[] = [
  {
    id: 'eml-201',
    inquiryId: 'fnd-1001',
    templateKey: 'funding_inquiry_admin_alert',
    to: 'thelaundromatfb@gmail.com',
    subject: '[FUNDING INQUIRY: South End Capital] Elena Vance',
    status: 'sent',
    provider: 'resend',
    providerMessageId: 're_abc123',
    errorMessage: '',
    metadataSummary: 'Funding Hub (South End Capital) | Inquiry fnd-1001',
    createdAtIso: '2026-12-18T14:00:05.000Z',
  },
  {
    id: 'eml-202',
    templateKey: 'funding_inquiry_admin_alert',
    to: 'thelaundromatfb@gmail.com',
    subject: '[FUNDING INQUIRY: David Allen Capital (DAC)] Marcus Cole (fnd-1002)',
    status: 'failed',
    provider: 'resend',
    providerMessageId: '',
    errorMessage: 'Resend API rejected request (HTTP 422)',
    metadataSummary: 'Funding Hub (DAC) | Inquiry fnd-1002',
    createdAtIso: '2026-12-17T10:30:04.000Z',
  },
  {
    id: 'eml-203',
    inquiryId: 'fnd-1001',
    templateKey: 'funding_inquiry_admin_alert',
    to: 'nick@washbizhub.com',
    subject: '[FUNDING INQUIRY: South End Capital] Follow-up',
    status: 'sent',
    provider: 'resend',
    providerMessageId: 're_abc456',
    errorMessage: '',
    metadataSummary: 'Follow-up alert for fnd-1001',
    createdAtIso: '2026-12-19T08:00:00.000Z',
  },
];

test('fundingInquiryStatusUpdateSchema validates allowed CRM statuses and rejects invalid statuses or IDs', () => {
  for (const status of ['new', 'contacted', 'submitted', 'funded', 'closed'] as const) {
    const ok = fundingInquiryStatusUpdateSchema.safeParse({ inquiryId: 'fnd-1001', status });
    assert.equal(ok.success, true);
  }

  const badStatus = fundingInquiryStatusUpdateSchema.safeParse({
    inquiryId: 'fnd-1001',
    status: 'approved_magic',
  });
  assert.equal(badStatus.success, false);

  const badId = fundingInquiryStatusUpdateSchema.safeParse({
    inquiryId: '../etc/passwd',
    status: 'contacted',
  });
  assert.equal(badId.success, false);

  assert.equal(normalizeFundingInquiryStatus('FUNDED'), 'funded');
  assert.equal(normalizeFundingInquiryStatus(undefined), 'new');
  assert.equal(normalizeFundingInquiryStatus('unknown_val'), 'new');
});

test('joinFundingInquiriesWithEmailLogs joins by inquiryId with newest-first ordering and legacy metadata fallback', () => {
  const joined = joinFundingInquiriesWithEmailLogs(SAMPLE_INQUIRIES, SAMPLE_EMAIL_LOGS);
  assert.equal(joined.length, 3);
  // Newest inquiry first (fnd-1003 -> fnd-1001 -> fnd-1002)
  assert.equal(joined[0].id, 'fnd-1003');
  assert.equal(joined[0].emailLogs.length, 0);
  assert.equal(joined[0].latestEmailLog, null);

  // fnd-1001 has 2 exact inquiryId matches, newest log first
  assert.equal(joined[1].id, 'fnd-1001');
  assert.equal(joined[1].emailLogs.length, 2);
  assert.equal(joined[1].latestEmailLog?.id, 'eml-203');
  assert.equal(joined[1].latestEmailLog?.status, 'sent');

  // fnd-1002 matched via legacy metadata/subject fallback when inquiryId absent
  assert.equal(joined[2].id, 'fnd-1002');
  assert.equal(joined[2].emailLogs.length, 1);
  assert.equal(joined[2].latestEmailLog?.status, 'failed');
});

test('filterFundingLeads, collectFundingPartnerTags, and computeFundingLeadsKpis work together accurately', () => {
  const joined = joinFundingInquiriesWithEmailLogs(SAMPLE_INQUIRIES, SAMPLE_EMAIL_LOGS);

  assert.deepEqual(collectFundingPartnerTags(joined), [
    'David Allen Capital (DAC)',
    'MyPartner / ROK Financial',
    'South End Capital',
  ]);

  assert.equal(filterFundingLeads(joined, { status: 'funded' }).length, 1);
  assert.equal(filterFundingLeads(joined, { partnerTag: 'South End Capital' }).length, 1);
  assert.equal(filterFundingLeads(joined, { search: 'Austin' }).length, 1);
  assert.equal(filterFundingLeads(joined, { search: 'patelclean.com' }).length, 1);
  assert.equal(filterFundingLeads(joined, { status: 'new', partnerTag: 'South End Capital' }).length, 0);

  const kpis = computeFundingLeadsKpis(joined);
  assert.equal(kpis.totalLeads, 3);
  assert.equal(kpis.activePipelineCount, 2); // new + submitted
  assert.equal(kpis.fundedCount, 1);
  assert.equal(kpis.fundedVolume, 85_000);
  assert.equal(kpis.totalRequestedVolume, 700_000);
  assert.equal(kpis.emailsDeliveredCount, 1);
  assert.equal(kpis.emailsFailedCount, 1);
});

test('buildValuationCalculatorUrlForLead produces clean hydrated /laundromat-valuation-calculator URLs', () => {
  const acqUrl = buildValuationCalculatorUrlForLead(SAMPLE_INQUIRIES[0]);
  assert.ok(acqUrl.startsWith('/laundromat-valuation-calculator?'));
  const acqParams = new URLSearchParams(acqUrl.split('?')[1]);
  assert.equal(acqParams.get('address'), '1402 S Congress Ave, Austin, TX 78704');
  assert.equal(acqParams.get('ask'), '500000');
  assert.equal(acqParams.get('inquiryId'), 'fnd-1001');

  const retoolUrl = buildValuationCalculatorUrlForLead(SAMPLE_INQUIRIES[1]);
  const retoolParams = new URLSearchParams(retoolUrl.split('?')[1]);
  assert.equal(retoolParams.get('capex'), '95000');
  assert.equal(retoolParams.get('inquiryId'), 'fnd-1002');

  const fallbackUrl = buildValuationCalculatorUrlForLead(SAMPLE_INQUIRIES[2]);
  const fallbackParams = new URLSearchParams(fallbackUrl.split('?')[1]);
  assert.equal(fallbackParams.get('address'), 'Dana Patel — MyPartner / ROK Financial (Equipment)');
  assert.equal(fallbackParams.get('ask'), '190000');
  assert.equal(fallbackParams.get('capex'), '190000');
});

test('fundingPartnerClickSchema and resolveFundingPartnerDealValue validate and resolve direct-apply tracking payloads', () => {
  const valid = fundingPartnerClickSchema.safeParse({
    partnerId: 'south-end-capital',
    dealValue: 525_000,
    source: '/funding',
    sessionId: 'vs-abc123',
  });
  assert.equal(valid.success, true);

  const defaults = fundingPartnerClickSchema.safeParse({
    partnerId: 'preferred-funding-group',
  });
  assert.equal(defaults.success, true);
  if (defaults.success) {
    assert.equal(defaults.data.dealValue, 0);
    assert.equal(defaults.data.source, '/funding');
  }

  assert.equal(
    fundingPartnerClickSchema.safeParse({ partnerId: '', dealValue: 100_000 }).success,
    false
  );
  assert.equal(
    fundingPartnerClickSchema.safeParse({ partnerId: 'rok-financial', dealValue: -1 }).success,
    false
  );

  // Deal value resolution
  assert.equal(
    resolveFundingPartnerDealValue({
      hasActiveDeal: false,
      defaultPurpose: 'Acquisition',
      activeAskingPrice: 600_000,
      activeMaxSbaLoan: 510_000,
      activeRetoolCapex: 140_000,
    }),
    0
  );
  assert.equal(
    resolveFundingPartnerDealValue({
      hasActiveDeal: true,
      defaultPurpose: 'Acquisition',
      activeAskingPrice: 600_000,
      activeMaxSbaLoan: 510_000,
      activeRetoolCapex: 140_000,
    }),
    600_000
  );
  assert.equal(
    resolveFundingPartnerDealValue({
      hasActiveDeal: true,
      defaultPurpose: 'Equipment',
      activeAskingPrice: 600_000,
      activeMaxSbaLoan: 510_000,
      activeRetoolCapex: 140_000,
    }),
    140_000
  );
  assert.equal(
    resolveFundingPartnerDealValue({
      hasActiveDeal: true,
      defaultPurpose: 'Working Capital',
      activeAskingPrice: 0,
      activeMaxSbaLoan: 425_000,
      activeRetoolCapex: 0,
    }),
    425_000
  );
});

