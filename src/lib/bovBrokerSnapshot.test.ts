import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBrokerInquiryBovSnapshot } from './bovBrokerSnapshot.ts';
import { brokerInquirySchema } from '../../shared/schemas/brokerInquiry.ts';

test('buildBrokerInquiryBovSnapshot clamps oversized values into brokerInquirySchema bounds', () => {
  const input = { leaseTermBand: '10_15' } as never;
  const result = {
    alerts: [],
    exitRoadmap: [],
    asIsLow: 150_000_000,
    asIsTarget: 200_000_000,
    asIsHigh: Number.NaN,
    exitOptimizedTarget: 300_000_000,
    impliedMultiple: 42,
    sbaBankabilityScore: 140,
    sbaBankabilityStatus: 'Strong',
    cleanbiGrade: 'A',
    cleanbiScore: -5,
  } as never;

  const snapshot = buildBrokerInquiryBovSnapshot(input, result, null);
  assert.equal(snapshot.asIsTarget, 100_000_000);
  assert.equal(snapshot.asIsHigh, 0);
  assert.equal(snapshot.impliedMultiple, 20);
  assert.equal(snapshot.sbaBankabilityScore, 100);
  assert.equal(snapshot.cleanbiScore, 0);

  // The full inquiry payload must pass server validation.
  const parsed = brokerInquirySchema.safeParse({
    ownerName: 'Jordan Mercer',
    phone: '(512) 555-0192',
    email: 'jordan@example.com',
    storeLocation: 'Austin, TX',
    annualGross: 1_000_000,
    annualCashFlow: 300_000,
    propertyType: 'leased_store',
    exitTimeline: 'ready_now',
    notes: '',
    sourceRoute: '/sell',
    bovSnapshot: snapshot,
  });
  assert.equal(parsed.success, true);
});
