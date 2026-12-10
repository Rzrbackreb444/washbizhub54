import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateCleanbiRedFlagCaps,
  evaluateRecastPaybackTest,
  evaluateSbaSop501081Compliance,
} from './doctrine-underwriting.ts';

describe('doctrine-underwriting engine', () => {
  it('enforces rent > 25% cap at Grade B (max 84)', () => {
    const res = evaluateCleanbiRedFlagCaps({
      rawScore: 92,
      rentToGrossPercent: 27.5,
      upgPercent: 20,
      dscr: 1.5,
      remainingLeaseYears: 12,
      realEstateIncluded: false,
    });
    assert.equal(res.wasCapped, true);
    assert.equal(res.cappedScore, 84);
    assert.equal(res.effectiveGrade, 'B');
    assert.deepEqual(
      res.capsTriggered.map((c) => c.id),
      ['rent_over_25']
    );
  });

  it('enforces UPG > 30% cap at Grade C (max 69)', () => {
    const res = evaluateCleanbiRedFlagCaps({
      rawScore: 88,
      rentToGrossPercent: 18,
      upgPercent: 32.4,
      dscr: 1.4,
      remainingLeaseYears: 12,
      realEstateIncluded: false,
    });
    assert.equal(res.cappedScore, 69);
    assert.equal(res.effectiveGrade, 'C');
    assert.ok(res.capsTriggered.map((c) => c.id).includes('upg_over_30'));
  });

  it('enforces lease < 1 yr cap at 70 and DSCR < 1.0x cap at 60 (strictest wins)', () => {
    const leaseOnly = evaluateCleanbiRedFlagCaps({
      rawScore: 86,
      rentToGrossPercent: 18,
      upgPercent: 20,
      dscr: 1.35,
      remainingLeaseYears: 0.75,
      realEstateIncluded: false,
    });
    assert.equal(leaseOnly.cappedScore, 70);
    assert.deepEqual(
      leaseOnly.capsTriggered.map((c) => c.id),
      ['lease_under_1yr']
    );

    const combined = evaluateCleanbiRedFlagCaps({
      rawScore: 90,
      rentToGrossPercent: 28,
      upgPercent: 33,
      dscr: 0.92,
      remainingLeaseYears: 0.5,
      realEstateIncluded: false,
    });
    assert.equal(combined.cappedScore, 60);
    assert.equal(combined.effectiveGrade, 'C');
    assert.equal(combined.capsTriggered.length, 4);
  });

  it('does not trigger rent or lease caps when real estate is included', () => {
    const res = evaluateCleanbiRedFlagCaps({
      rawScore: 91,
      rentToGrossPercent: 35,
      upgPercent: 19,
      dscr: 1.45,
      remainingLeaseYears: 0,
      realEstateIncluded: true,
    });
    assert.equal(res.wasCapped, false);
    assert.equal(res.cappedScore, 91);
    assert.equal(res.effectiveGrade, 'A');
  });

  it('evaluates Recast Net & Payback Test against guaranteed lease years', () => {
    const healthy = evaluateRecastPaybackTest({
      askingPrice: 360_000,
      annualRecastNet: 100_000,
      guaranteedLeaseYears: 12,
      realEstateIncluded: false,
    });
    assert.equal(healthy.status, 'pass');
    assert.equal(healthy.paybackYears, 3.6);
    assert.equal(healthy.leaseHeadroomYears, 8.4);

    const failLease = evaluateRecastPaybackTest({
      askingPrice: 400_000,
      annualRecastNet: 100_000,
      guaranteedLeaseYears: 3,
      realEstateIncluded: false,
    });
    assert.equal(failLease.status, 'fail');
    assert.equal(failLease.badgeLabel, 'Payback Exceeds Lease');
  });

  it('enforces SBA SOP 50 10 8.1 (Oct 1, 2026) 10% equity injection floor and 1.25x DSCR', () => {
    const pass = evaluateSbaSop501081Compliance({
      downPaymentPercent: 10,
      dscr: 1.28,
      remainingLeaseYears: 10,
      realEstateIncluded: false,
    });
    assert.equal(pass.compliant, true);
    assert.equal(pass.effectiveDate, 'October 1, 2026');

    const failEquity = evaluateSbaSop501081Compliance({
      downPaymentPercent: 5,
      dscr: 1.4,
      remainingLeaseYears: 12,
      realEstateIncluded: false,
    });
    assert.equal(failEquity.compliant, false);
    assert.equal(failEquity.meetsEquityFloor, false);
    assert.equal(failEquity.badgeLabel, 'Below 10% Equity Floor');

    const failDscr = evaluateSbaSop501081Compliance({
      downPaymentPercent: 15,
      dscr: 1.12,
      remainingLeaseYears: 12,
      realEstateIncluded: false,
    });
    assert.equal(failDscr.compliant, false);
    assert.equal(failDscr.meetsDscrFloor, false);
  });
});
