import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGrandStageLeadPayload,
  extractStateCodeFromAddress,
  forwardLeadToGrandStageCrm,
  type GrandStageLeadInput,
} from './grandStageWebhook.ts';

function makeSampleLead(overrides: Partial<GrandStageLeadInput> = {}): GrandStageLeadInput {
  return {
    leadType: 'buyer_match',
    leadId: 'gse-walkaway-12345',
    source: 'grand_stage_exits_due_diligence',
    name: 'Alex Morgan',
    email: 'alex@buyer.io',
    phone: '(214) 555-0199',
    targetState: 'TX',
    budget: '$250k–$500k',
    timeline: '1–3 Months',
    cleanbiGrade: 'B',
    propertyAddress: '2100 Ross Ave, Dallas, TX 75201',
    metadata: { riskScore: 42 },
    ...overrides,
  };
}

test('extractStateCodeFromAddress extracts 2-letter US state codes cleanly', () => {
  assert.equal(extractStateCodeFromAddress('2100 Ross Ave, Dallas, TX 75201'), 'TX');
  assert.equal(extractStateCodeFromAddress('800 Brickell Ave, Miami, FL'), 'FL');
  assert.equal(extractStateCodeFromAddress('Atlanta, GA 30303, USA'), 'GA');
  assert.equal(extractStateCodeFromAddress('Unknown Market'), '');
});

test('buildGrandStageLeadPayload includes all 8 required CRM fields at top-level and under lead', () => {
  const payload = buildGrandStageLeadPayload(
    makeSampleLead(),
    '2026-12-05T16:00:00.000Z'
  );

  assert.equal(payload.event, 'grand_stage_exits.lead');
  assert.equal(payload.leadType, 'buyer_match');
  assert.equal(payload.submittedAt, '2026-12-05T16:00:00.000Z');

  for (const target of [payload, payload.lead]) {
    assert.equal(target.name, 'Alex Morgan');
    assert.equal(target.email, 'alex@buyer.io');
    assert.equal(target.phone, '(214) 555-0199');
    assert.equal(target.targetState, 'TX');
    assert.equal(target.budget, '$250k–$500k');
    assert.equal(target.timeline, '1–3 Months');
    assert.equal(target.cleanbiGrade, 'B');
    assert.equal(target.propertyAddress, '2100 Ross Ave, Dallas, TX 75201');
  }
});

test('forwardLeadToGrandStageCrm skips cleanly and activates fallback when GRAND_STAGE_EXITS_CRM_WEBHOOK_URL is unset', async () => {
  let fetchCalled = false;
  const result = await forwardLeadToGrandStageCrm(makeSampleLead(), {
    webhookUrl: '',
    fetchImpl: (async () => {
      fetchCalled = true;
      return new Response('ok', { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(fetchCalled, false);
  assert.equal(result.status, 'skipped');
  assert.equal(result.forwarded, false);
  assert.equal(result.fallbackActive, true);
  assert.equal(result.reason, 'webhook_unset');
});

test('forwardLeadToGrandStageCrm blocks loopback, private, metadata, and non-HTTPS webhook URLs', async () => {
  const unsafeUrls = [
    'http://hooks.example.com/crm',
    'https://127.0.0.1/webhook',
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.12/intake',
    'https://localhost/crm',
    'https://metadata.google.internal/v1',
    'javascript:alert(1)',
  ];

  for (const url of unsafeUrls) {
    let fetchCalled = false;
    const result = await forwardLeadToGrandStageCrm(makeSampleLead(), {
      webhookUrl: url,
      fetchImpl: (async () => {
        fetchCalled = true;
        return new Response('ok', { status: 200 });
      }) as typeof fetch,
    });
    assert.equal(fetchCalled, false, `Expected fetch to be blocked for ${url}`);
    assert.equal(result.status, 'failed');
    assert.equal(result.forwarded, false);
    assert.equal(result.fallbackActive, true);
    assert.equal(result.reason, 'invalid_url');
  }
});

test('forwardLeadToGrandStageCrm delivers structured JSON payloads for buyer_match, seller_valuation, and broker_elite_inquiry', async () => {
  const leadTypes = ['buyer_match', 'seller_valuation', 'broker_elite_inquiry'] as const;

  for (const leadType of leadTypes) {
    let capturedBody: Record<string, unknown> | null = null;
    let capturedHeaderLeadType: string | null = null;

    const result = await forwardLeadToGrandStageCrm(
      makeSampleLead({
        leadType,
        budget: leadType === 'seller_valuation' ? '$650,000' : '$250k–$500k',
      }),
      {
        webhookUrl: 'https://crm.grandstageexits.example/webhooks/washbizhub',
        validateUrl: async (raw) => ({ valid: true, normalizedUrl: raw }),
        fetchImpl: (async (_input, init) => {
          const headers = new Headers(init?.headers);
          capturedHeaderLeadType = headers.get('X-WashBizHub-Lead-Type');
          capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
          return new Response(JSON.stringify({ received: true }), { status: 200 });
        }) as typeof fetch,
      }
    );

    assert.equal(result.status, 'sent');
    assert.equal(result.forwarded, true);
    assert.equal(result.fallbackActive, false);
    assert.equal(result.httpStatus, 200);
    assert.equal(result.targetHost, 'crm.grandstageexits.example');
    assert.equal(capturedHeaderLeadType, leadType);
    assert.equal(capturedBody?.leadType, leadType);
    assert.equal(capturedBody?.name, 'Alex Morgan');
    assert.equal(capturedBody?.email, 'alex@buyer.io');
    assert.equal(capturedBody?.phone, '(214) 555-0199');
    assert.equal(capturedBody?.targetState, 'TX');
    assert.equal(capturedBody?.timeline, '1–3 Months');
    assert.equal(capturedBody?.cleanbiGrade, 'B');
    assert.equal(capturedBody?.propertyAddress, '2100 Ross Ave, Dallas, TX 75201');
  }
});

test('forwardLeadToGrandStageCrm degrades cleanly on HTTP 500 or network errors without throwing', async () => {
  const httpFail = await forwardLeadToGrandStageCrm(makeSampleLead(), {
    webhookUrl: 'https://crm.grandstageexits.example/webhooks/washbizhub',
    validateUrl: async (raw) => ({ valid: true, normalizedUrl: raw }),
    fetchImpl: (async () => new Response('Internal Server Error', { status: 500 })) as typeof fetch,
  });

  assert.equal(httpFail.status, 'failed');
  assert.equal(httpFail.forwarded, false);
  assert.equal(httpFail.fallbackActive, true);
  assert.equal(httpFail.reason, 'http_error');
  assert.equal(httpFail.httpStatus, 500);

  const netFail = await forwardLeadToGrandStageCrm(makeSampleLead(), {
    webhookUrl: 'https://crm.grandstageexits.example/webhooks/washbizhub',
    validateUrl: async (raw) => ({ valid: true, normalizedUrl: raw }),
    fetchImpl: (async () => {
      throw new Error('ECONNRESET');
    }) as typeof fetch,
  });

  assert.equal(netFail.status, 'failed');
  assert.equal(netFail.forwarded, false);
  assert.equal(netFail.fallbackActive, true);
  assert.equal(netFail.reason, 'network_error');
});
