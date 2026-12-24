import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  DEFAULT_BOV_VALUATION_INPUT,
  evaluateBovValuation,
} from '../src/engines/bov-valuation-engine.ts';
import {
  buildBrokerInquiryBovSnapshot,
  buildSellPageBovInput,
  hasSellerEnteredBovFinancials,
  PARTIAL_BOV_SNAPSHOT_DISCLOSURE,
  resolveEnrichmentSqFt,
} from '../src/lib/bovBrokerSnapshot.ts';
import type { BovEnrichmentResponse } from '../shared/schemas/bovEnrichment.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

function assertBlankSellerInput(input: ReturnType<typeof buildSellPageBovInput>) {
  assert.notEqual(input.locationQuery, DEFAULT_BOV_VALUATION_INPUT.locationQuery);
  assert.ok(!input.locationQuery.includes('2100 Ross Ave'), 'no Dallas example address');
  assert.equal(input.annualRent, 0);
  assert.equal(input.annualUtilities, 0);
  assert.equal(input.attendantPayrollAnnual, 0);
  assert.equal(input.realEstateNoiAnnual, 0);
  assert.equal(input.totalMachines, undefined, 'no invented 52-machine fleet');
  assert.equal(input.equipmentAgeConfirmed, false);
  assert.equal(input.highSpeedMixConfirmed, false);
  assert.equal(input.ownerInvolvementConfirmed, false);
  assert.equal(input.revenueVerificationConfirmed, false);
  assert.equal(input.repairsInPnlConfirmed, false);
  assert.equal(input.leaseTermConfirmed, false);
  assert.equal(input.financialsConfirmed, false);
  assert.notEqual(input.isExample, true);
}

test('sell page BOV starts blank: contact-only inquiry carries no Dallas example or confirmed flags', () => {
  const input = buildSellPageBovInput({
    syncedBov: null,
    storeLocation: 'Fort Smith, AR',
    annualGross: 0,
    annualCashFlow: 0,
    propertyType: 'leased_store',
  });
  assert.equal(input.locationQuery, 'Fort Smith, AR');
  assertBlankSellerInput(input);
  // Contact-only => the advisory view attaches NO snapshot at all.
  assert.equal(hasSellerEnteredBovFinancials(input), false);
});

test('sell page BOV ignores a synced Dallas example session entirely', () => {
  const input = buildSellPageBovInput({
    syncedBov: { ...DEFAULT_BOV_VALUATION_INPUT },
    storeLocation: 'Tulsa, OK',
    annualGross: 0,
    annualCashFlow: 0,
    propertyType: 'leased_store',
  });
  assert.equal(input.locationQuery, 'Tulsa, OK');
  assertBlankSellerInput(input);
});

test('sell page BOV strips leaked Dallas example fields riding on a real address', () => {
  const input = buildSellPageBovInput({
    syncedBov: { ...DEFAULT_BOV_VALUATION_INPUT, isExample: false, locationQuery: 'Tulsa, OK' },
    storeLocation: 'Tulsa, OK',
    annualGross: 210_000,
    annualCashFlow: 70_000,
    propertyType: 'leased_store',
  });
  assert.equal(input.annualGrossRevenue, 210_000);
  assert.equal(input.sellerReportedSde, 70_000);
  assertBlankSellerInput(input);
  assert.equal(hasSellerEnteredBovFinancials(input), true);
});

test('snapshot built from partial inputs is stamped with the ASSUMED disclosure', () => {
  const input = buildSellPageBovInput({
    syncedBov: null,
    storeLocation: 'Fort Smith, AR',
    annualGross: 120_000,
    annualCashFlow: 0,
    propertyType: 'leased_store',
  });
  const result = evaluateBovValuation(input, null);
  const partial = buildBrokerInquiryBovSnapshot(input, result, null, { partialInputs: true });
  assert.equal(partial.assumptionsDisclosure, PARTIAL_BOV_SNAPSHOT_DISCLOSURE);
  assert.match(partial.assumptionsDisclosure ?? '', /ASSUMED/);
  const complete = buildBrokerInquiryBovSnapshot(input, result, null);
  assert.equal(complete.assumptionsDisclosure, undefined);
});

test('advisory view never merges the Dallas example default into the sell form', () => {
  const src = read('src/components/GrandStageExitsAdvisoryView.tsx');
  assert.ok(!src.includes('DEFAULT_BOV_VALUATION_INPUT'), 'sell page must not reference the example default');
  assert.ok(src.includes('buildSellPageBovInput'));
  assert.ok(src.includes('showBovSnapshotCard'));
});

test('resolveEnrichmentSqFt returns null instead of fabricating sq ft from machine count', () => {
  assert.equal(resolveEnrichmentSqFt(null), null);
  assert.equal(resolveEnrichmentSqFt(undefined), null);
  const noBuilding = {
    signals: { buildingLease: { buildingSqFt: null } },
  } as unknown as BovEnrichmentResponse;
  assert.equal(resolveEnrichmentSqFt(noBuilding), null);
  const withBuilding = {
    signals: { buildingLease: { buildingSqFt: 3_250 } },
  } as unknown as BovEnrichmentResponse;
  assert.equal(resolveEnrichmentSqFt(withBuilding), 3_250);
});

test('ConfidentialBovModal: no machine-count sq ft fabrication; failed email gets partial-success state', () => {
  const src = read('src/components/ConfidentialBovModal.tsx');
  assert.ok(!src.includes('totalMachines * 55'), 'sq ft must not be derived from machine count');
  assert.ok(src.includes('resolveEnrichmentSqFt(enrichment)'));
  assert.ok(src.includes("submittedEmailStatus === 'failed'"));
  assert.ok(src.includes('(833) 473-9487 ext. 1008'), 'partial-success shows the desk phone');
  assert.ok(src.includes('Alert Email Needs a Follow-Up'));
});

test('GrandStageExitsModal: failed alert email renders partial success with phone + reference', () => {
  const src = read('src/components/GrandStageExitsModal.tsx');
  assert.ok(src.includes("submitted.emailDeliveryStatus === 'failed'"));
  assert.ok(src.includes('(833) 473-9487 ext. 1008'));
  assert.ok(src.includes('emailDeliveryStatus,'));
});

function assertLabelsAssociated(rel: string) {
  const src = read(rel);
  const labelFors = [...src.matchAll(/<label[^>]*\bhtmlFor="([^"]+)"/g)].map((m) => m[1]);
  const allLabels = [...src.matchAll(/<label\b/g)].length;
  assert.equal(labelFors.length, allLabels, `${rel}: every <label> must carry htmlFor`);
  assert.ok(labelFors.length > 0, `${rel}: expected labelled fields`);
  for (const id of labelFors) {
    assert.ok(src.includes(`id="${id}"`), `${rel}: label htmlFor="${id}" has no matching control id`);
  }
}

test('lead-form labels are associated with controls (htmlFor/id pairs)', () => {
  assertLabelsAssociated('src/components/GrandStageExitsModal.tsx');
  assertLabelsAssociated('src/components/ContactSupportView.tsx');
});

test('BuyerIntakeForm confidentiality checkbox defaults unchecked with no cast-through', () => {
  const src = read('src/components/BuyerIntakeForm.tsx');
  assert.ok(src.includes('useState(false)'));
  assert.ok(!src.includes('false as unknown as true'));
  assert.ok(!src.includes('setConfidentialityAck] = useState(true)'));
});

test('BrokerDeskView never writes a fake 000-000-0000 seller phone', () => {
  const src = read('src/components/BrokerDeskView.tsx');
  assert.ok(!src.includes('000-000-0000'));
  assert.ok(src.includes("deal.sellerPhone || ''"));
});

test('buyer-demand card is labelled as modeled benchmarks, not live telemetry', () => {
  const src = read('src/components/GrandStageExitsAdvisoryView.tsx');
  assert.ok(!src.includes('Live Buyer-Demand Telemetry'));
  assert.ok(src.includes('Buyer-Demand Benchmarks (Model)'));
  assert.ok(src.includes('national model default'));
});

test('firestore rules allow seller_deals with unknown (null/absent) sqFt', () => {
  const rules = read('firestore.rules');
  assert.ok(rules.includes("data.sqFt == null"));
});

test('dead fabricated-data intake views are deleted and unreferenced', () => {
  for (const rel of [
    'src/components/PublicSellerIntakeView.tsx',
    'src/components/PublicBuyerIntakeView.tsx',
    'src/components/BeforeYouSignPreviewCard.tsx',
  ]) {
    assert.equal(existsSync(new URL(`../${rel}`, import.meta.url)), false, `${rel} should be deleted`);
  }
});
