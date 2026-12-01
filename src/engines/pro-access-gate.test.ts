import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateProAccess,
  FREE_HOMEPAGE_ASKING_PRICE_CAP,
  FREE_SIMULATOR_PRO_PRICE_CAP,
  isActiveProSubscription,
  isBrokerAdminEmail,
  PRO_MAX_ASKING_PRICE,
} from './pro-access-gate';

describe('Pro / Broker Access Gate Evaluator', () => {
  it('grants full unlocked $3.5M access to nick@washbizhub.com, thelaundromatfb@gmail.com, and role === admin', () => {
    for (const email of [
      'nick@washbizhub.com',
      'Nick@WashBizHub.com',
      'thelaundromatfb@gmail.com',
      'rzrbackreb444@gmail.com',
    ]) {
      assert.equal(isBrokerAdminEmail(email), true);
      const decision = evaluateProAccess({ email, emailVerified: true });
      assert.equal(decision.unlocked, true);
      assert.equal(decision.isAdmin, true);
      assert.equal(decision.reason, 'broker_admin');
      assert.equal(decision.tierId, 'broker_admin');
      assert.equal(decision.maxHomepageAskingPrice, PRO_MAX_ASKING_PRICE);
      assert.equal(decision.homepageProLeversLocked, false);
      assert.equal(decision.gates.livePricingBar, false);
      assert.equal(decision.gates.multipleLevers, false);
      assert.equal(decision.gates.ebitdaMode, false);
      assert.equal(decision.gates.institutionalTierOver750k, false);
      assert.equal(decision.gates.institutionalTierOver1M, false);
      assert.equal(decision.gates.realEstate25YrAmort, false);
      assert.equal(decision.gates.waterBillRealityCheck, false);
      assert.equal(decision.gates.valueAddChips, false);
      assert.equal(decision.gates.pdfExport, false);
      assert.equal(decision.gates.mechanicalEngineeringPro, false);
    }

    const roleAdmin = evaluateProAccess({
      email: 'partner@washbizhub.com',
      role: 'admin',
    });
    assert.equal(roleAdmin.unlocked, true);
    assert.equal(roleAdmin.isAdmin, true);
    assert.equal(roleAdmin.maxHomepageAskingPrice, 3_500_000);
  });

  it('blocks unverified email spoofing of admin email unless isAuthorizedAdmin or role === admin', () => {
    const decision = evaluateProAccess({
      email: 'nick@washbizhub.com',
      emailVerified: false,
    });
    assert.equal(decision.unlocked, false);
    assert.equal(decision.reason, 'upgrade_required');
    assert.equal(decision.maxHomepageAskingPrice, 750_000);
  });

  it('grants full unlocked $3.5M access to active Pro ($149/mo) and Broker / Elite ($399/mo) Stripe subscriptions', () => {
    assert.equal(isActiveProSubscription('pro_monthly', 'active'), true);
    assert.equal(isActiveProSubscription('broker_elite', 'trialing'), true);

    const pro = evaluateProAccess({
      email: 'buyer@example.com',
      subscriptionTierId: 'pro_monthly',
      subscriptionStatus: 'active',
    });
    assert.equal(pro.unlocked, true);
    assert.equal(pro.reason, 'active_subscription');
    assert.equal(pro.tierId, 'pro_monthly');
    assert.equal(pro.maxHomepageAskingPrice, 3_500_000);
    assert.equal(pro.homepageProLeversLocked, false);
    assert.equal(pro.gates.ebitdaMode, false);
    assert.equal(pro.gates.pdfExport, false);
    assert.equal(pro.gates.mechanicalEngineeringPro, false);

    const elite = evaluateProAccess({
      email: 'broker@example.com',
      subscriptionTierId: 'broker_elite',
      subscriptionStatus: 'trialing',
    });
    assert.equal(elite.unlocked, true);
    assert.equal(elite.tierId, 'broker_elite');
    assert.equal(elite.maxHomepageAskingPrice, 3_500_000);
  });

  it('caps free Homepage Asking Price at $750,000 and locks Pro levers for public, canceled, or one-time-only users', () => {
    assert.equal(FREE_HOMEPAGE_ASKING_PRICE_CAP, 750_000);
    assert.equal(FREE_SIMULATOR_PRO_PRICE_CAP, 750_000);

    const publicUser = evaluateProAccess({});
    assert.equal(publicUser.unlocked, false);
    assert.equal(publicUser.reason, 'upgrade_required');
    assert.equal(publicUser.maxFreeAskingPrice, 750_000);
    assert.equal(publicUser.maxHomepageAskingPrice, 750_000);
    assert.equal(publicUser.homepageProLeversLocked, true);
    assert.equal(publicUser.gates.livePricingBar, true);
    assert.equal(publicUser.gates.multipleLevers, true);
    assert.equal(publicUser.gates.ebitdaMode, true);
    assert.equal(publicUser.gates.institutionalTierOver750k, true);
    assert.equal(publicUser.gates.institutionalTierOver1M, true);
    assert.equal(publicUser.gates.realEstate25YrAmort, true);
    assert.equal(publicUser.gates.waterBillRealityCheck, true);
    assert.equal(publicUser.gates.valueAddChips, true);
    assert.equal(publicUser.gates.pdfExport, true);
    assert.equal(publicUser.gates.mechanicalEngineeringPro, true);

    const canceled = evaluateProAccess({
      email: 'former@example.com',
      subscriptionTierId: 'pro_monthly',
      subscriptionStatus: 'canceled',
    });
    assert.equal(canceled.unlocked, false);
    assert.equal(canceled.maxHomepageAskingPrice, 750_000);
    assert.equal(canceled.gates.mechanicalEngineeringPro, true);

    const oneTimeOnly = evaluateProAccess({
      email: 'memo@example.com',
      subscriptionTierId: 'acquisition_memo',
      subscriptionStatus: 'active',
    });
    assert.equal(oneTimeOnly.unlocked, false);
    assert.equal(oneTimeOnly.maxHomepageAskingPrice, 750_000);
    assert.equal(oneTimeOnly.gates.mechanicalEngineeringPro, true);
  });
});
