import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isAdminUser, isVerifiedAdminUser } from '../lib/admin-access';
import {
  ANONYMOUS_FREE_GRADE_LIMIT,
  evaluateCleanbiGate,
  TOTAL_FREE_GRADE_LIMIT,
} from './cleanbi-gate';

describe('Global Admin Bypass (isAdminUser)', () => {
  it('recognizes nick@washbizhub.com and thelaundromatfb@gmail.com case-insensitively', () => {
    assert.equal(isAdminUser('nick@washbizhub.com'), true);
    assert.equal(isAdminUser('NICK@WASHBIZHUB.COM'), true);
    assert.equal(isAdminUser('  Nick@WashBizHub.com  '), true);
    assert.equal(isAdminUser('thelaundromatfb@gmail.com'), true);
    assert.equal(isAdminUser('TheLaundromatFB@Gmail.com'), true);
    assert.equal(isAdminUser('rzrbackreb444@gmail.com'), true);
  });

  it('recognizes Firestore role === "admin" for any account', () => {
    assert.equal(isAdminUser('partner@brokerage.com', 'admin'), true);
    assert.equal(isAdminUser(null, 'ADMIN'), true);
  });

  it('rejects non-admin users and empty inputs', () => {
    assert.equal(isAdminUser('buyer@example.com'), false);
    assert.equal(isAdminUser('buyer@example.com', 'user'), false);
    assert.equal(isAdminUser(null, null), false);
    assert.equal(isAdminUser('', ''), false);
  });

  it('enforces emailVerified on verified session checks to prevent spoofing', () => {
    assert.equal(
      isVerifiedAdminUser({ email: 'nick@washbizhub.com', emailVerified: false }),
      false
    );
    assert.equal(
      isVerifiedAdminUser({ email: 'nick@washbizhub.com', emailVerified: true }),
      true
    );
    assert.equal(
      isVerifiedAdminUser({ email: 'staff@washbizhub.com', emailVerified: true, role: 'admin' }),
      true
    );
  });
});

describe('CLEANBI 1-Free -> 2-Email-Gated -> Hard-Paywall Gate', () => {
  it('allows Grade #1 anonymously with full breakdown hidden behind upgrade CTA', () => {
    const grade1 = evaluateCleanbiGate({ anonymousGradesUsed: 0 });
    assert.equal(ANONYMOUS_FREE_GRADE_LIMIT, 1);
    assert.equal(TOTAL_FREE_GRADE_LIMIT, 3);
    assert.equal(grade1.allowed, true);
    assert.equal(grade1.stage, 'anonymous_free');
    assert.equal(grade1.nextGradeNumber, 1);
    assert.equal(grade1.remainingFreeGradesAfter, 0);
    assert.equal(grade1.fullBreakdownUnlocked, false);
    assert.equal(grade1.showEmailCaptureModal, false);
    assert.equal(grade1.showHardPaywallModal, false);
  });

  it('prompts for email capture on Grade #2 when anonymous', () => {
    const grade2Anon = evaluateCleanbiGate({ anonymousGradesUsed: 1 });
    assert.equal(grade2Anon.allowed, false);
    assert.equal(grade2Anon.stage, 'email_prompt_required');
    assert.equal(grade2Anon.showEmailCaptureModal, true);
    assert.equal(grade2Anon.showHardPaywallModal, false);
  });

  it('unlocks Grades #2 and #3 after email registration', () => {
    const grade2 = evaluateCleanbiGate({
      anonymousGradesUsed: 1,
      registeredEmail: 'buyer@example.com',
      emailAccountGradesUsed: 1,
    });
    assert.equal(grade2.allowed, true);
    assert.equal(grade2.stage, 'email_unlocked');
    assert.equal(grade2.nextGradeNumber, 2);
    assert.equal(grade2.remainingFreeGradesAfter, 1);
    assert.equal(grade2.showEmailCaptureModal, false);
    assert.equal(grade2.showHardPaywallModal, false);

    const grade3 = evaluateCleanbiGate({
      anonymousGradesUsed: 1,
      registeredEmail: 'buyer@example.com',
      emailAccountGradesUsed: 2,
    });
    assert.equal(grade3.allowed, true);
    assert.equal(grade3.stage, 'email_unlocked');
    assert.equal(grade3.nextGradeNumber, 3);
    assert.equal(grade3.remainingFreeGradesAfter, 0);
  });

  it('enforces hard paywall on Grade #4+', () => {
    const grade4 = evaluateCleanbiGate({
      anonymousGradesUsed: 1,
      registeredEmail: 'buyer@example.com',
      emailAccountGradesUsed: 3,
    });
    assert.equal(grade4.allowed, false);
    assert.equal(grade4.stage, 'hard_paywall');
    assert.equal(grade4.showEmailCaptureModal, false);
    assert.equal(grade4.showHardPaywallModal, true);
  });

  it('bypasses all limits and unlocks full breakdown for Admin and Pro subscribers', () => {
    const admin = evaluateCleanbiGate({
      isAdmin: true,
      anonymousGradesUsed: 50,
      emailAccountGradesUsed: 50,
    });
    assert.equal(admin.allowed, true);
    assert.equal(admin.stage, 'admin_bypass');
    assert.equal(admin.fullBreakdownUnlocked, true);
    assert.equal(admin.showHardPaywallModal, false);

    const pro = evaluateCleanbiGate({
      hasProSubscription: true,
      anonymousGradesUsed: 25,
      registeredEmail: 'pro@example.com',
      emailAccountGradesUsed: 25,
    });
    assert.equal(pro.allowed, true);
    assert.equal(pro.stage, 'pro_unlimited');
    assert.equal(pro.fullBreakdownUnlocked, true);
    assert.equal(pro.showHardPaywallModal, false);
  });
});
