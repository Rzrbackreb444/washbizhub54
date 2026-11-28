import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateLeaseRedFlags } from './lease-scorer';

test('evaluateLeaseRedFlags scores 100 and SBA Bankable when Real Estate is included', () => {
  const res = evaluateLeaseRedFlags({
    realEstateIncluded: true,
    leaseYearsRemaining: 0,
    leaseOptionYears: 0,
    rentToRevenuePercent: 0,
    annualEscalatorPercent: 0,
    assignmentClause: 'restrictive_or_recapture',
    demolitionClause: 'active_demo_clause',
  });

  assert.equal(res.score, 100);
  assert.equal(res.verdict, 'SBA Bankable');
  assert.equal(res.redFlagCount, 0);
  assert.equal(res.checks.length, 5);
});

test('evaluateLeaseRedFlags marks clean 12-year lease <=16% rent as SBA Bankable', () => {
  const res = evaluateLeaseRedFlags({
    realEstateIncluded: false,
    leaseYearsRemaining: 7,
    leaseOptionYears: 5,
    rentToRevenuePercent: 14.5,
    annualEscalatorPercent: 2.5,
    assignmentClause: 'clear_assignable',
    demolitionClause: 'none',
  });

  assert.equal(res.score, 100);
  assert.equal(res.verdict, 'SBA Bankable');
  assert.equal(res.redFlagCount, 0);
});

test('evaluateLeaseRedFlags flags active demolition clause as Deal Killer Risk with negotiation prompt', () => {
  const res = evaluateLeaseRedFlags({
    realEstateIncluded: false,
    leaseYearsRemaining: 10,
    leaseOptionYears: 5,
    rentToRevenuePercent: 15,
    annualEscalatorPercent: 3.0,
    assignmentClause: 'clear_assignable',
    demolitionClause: 'active_demo_clause',
  });

  assert.equal(res.verdict, 'Deal Killer Risk');
  assert.equal(res.redFlagCount, 1);
  assert.ok(
    res.topNegotiationPrompts.some((p) => p.toLowerCase().includes('demolition')),
    'Should include demolition removal negotiation prompt'
  );
});

test('evaluateLeaseRedFlags flags mid-horizon lease and elevated rent as Negotiate Before LOI', () => {
  const res = evaluateLeaseRedFlags({
    realEstateIncluded: false,
    leaseYearsRemaining: 8,
    leaseOptionYears: 0,
    rentToRevenuePercent: 21.5,
    annualEscalatorPercent: 3.0,
    assignmentClause: 'landlord_consent_required',
    demolitionClause: 'none',
  });

  assert.equal(res.verdict, 'Negotiate Before LOI');
  assert.ok(res.score >= 55 && res.score < 80);
  assert.ok(res.topNegotiationPrompts.length >= 2);
});
