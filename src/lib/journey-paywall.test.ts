import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FREE_MONTHLY_FAULT_CODE_LOOKUPS,
  FREE_UTILITY_OCR_LIMIT,
  canRunUtilityOcrScan,
  evaluateFaultCodeProcedureAccess,
  getCurrentMonthKey,
  recordFreeFaultCodeLookup,
  recordFreeUtilityOcrScanUsed,
  resolveJourneyEntitlements,
} from './journey-paywall.ts';

// Minimal localStorage stub for Node test runner
const store = new Map<string, string>();
const mockWindow = {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, val);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  },
  dispatchEvent: () => true,
};

Object.defineProperty(globalThis, 'window', {
  value: mockWindow,
  writable: true,
});

test('3-stage journey paywall grants full access across all 3 doors to verified admins', () => {
  store.clear();
  const ent = resolveJourneyEntitlements({
    userEmail: 'nick@washbizhub.com',
    userEmailVerified: true,
  });
  assert.equal(ent.isAdmin, true);
  assert.equal(ent.hasOperatorPro, true);
  assert.equal(ent.hasServiceGuyPro, true);
  assert.equal(ent.hasDealDeliverables, true);
});

test('3-stage journey paywall unlocks all 3 doors for Operator Pro (monthly/annual) and Broker Elite', () => {
  store.clear();
  for (const tierId of ['pro_monthly', 'pro_annual', 'broker_elite', 'broker_elite_annual']) {
    const ent = resolveJourneyEntitlements({
      storedSub: { tierId, status: 'active' },
    });
    assert.equal(ent.hasOperatorPro, true, `expected Operator Pro unlocked for ${tierId}`);
    assert.equal(ent.hasServiceGuyPro, true, `expected Service Guy unlocked for ${tierId}`);
    assert.equal(ent.hasDealDeliverables, true, `expected Deal deliverables unlocked for ${tierId}`);
  }
});

test('standalone Service Guy AI Pro unlocks Door 3 without unlocking Operator Pro', () => {
  store.clear();
  const ent = resolveJourneyEntitlements({
    storedSub: {
      tierId: null,
      serviceGuyTierId: 'service_guy_pro',
      hasActivePro: false,
      hasServiceGuyPro: true,
      status: 'active',
    },
  });
  assert.equal(ent.hasServiceGuyPro, true);
  assert.equal(ent.hasOperatorPro, false);
  assert.equal(ent.hasDealDeliverables, false);
  assert.equal(ent.activeTierLabel, 'Service Guy AI Pro');
});

test('Single-Deal Pass unlocks Door 1 deliverables without unlocking Door 2 or Door 3 Pro', () => {
  store.clear();
  const ent = resolveJourneyEntitlements({
    storedDealPass: {
      tierId: 'acquisition_memo',
      unlockedAtIso: new Date().toISOString(),
    },
  });
  assert.equal(ent.hasDealDeliverables, true);
  assert.equal(ent.hasOperatorPro, false);
  assert.equal(ent.hasServiceGuyPro, false);
});

test('Door 2 enforces 1 free Utility Bill OCR scan hook and unlimited for Operator Pro', () => {
  store.clear();
  assert.equal(FREE_UTILITY_OCR_LIMIT, 1);
  assert.deepEqual(canRunUtilityOcrScan(false), { allowed: true, freeRemaining: 1 });
  recordFreeUtilityOcrScanUsed();
  assert.deepEqual(canRunUtilityOcrScan(false), { allowed: false, freeRemaining: 0 });
  assert.equal(canRunUtilityOcrScan(true).allowed, true);
});

test('Door 3 enforces 2 free monthly fault-code lookups without double-charging revisits', () => {
  store.clear();
  const jan = new Date('2026-01-15T12:00:00Z');
  const feb = new Date('2026-02-02T12:00:00Z');
  assert.equal(getCurrentMonthKey(jan), '2026-01');
  assert.equal(FREE_MONTHLY_FAULT_CODE_LOOKUPS, 2);

  assert.equal(evaluateFaultCodeProcedureAccess('speed-queen-er-dl', false, jan).unlocked, true);
  const after1 = recordFreeFaultCodeLookup('speed-queen-er-dl', jan);
  assert.equal(after1.usedCount, 1);
  assert.equal(after1.remainingCount, 1);

  const revisit1 = recordFreeFaultCodeLookup('speed-queen-er-dl', jan);
  assert.equal(revisit1.usedCount, 1);
  assert.equal(revisit1.remainingCount, 1);

  assert.equal(evaluateFaultCodeProcedureAccess('dexter-e02', false, jan).unlocked, true);
  const after2 = recordFreeFaultCodeLookup('dexter-e02', jan);
  assert.equal(after2.usedCount, 2);
  assert.equal(after2.remainingCount, 0);

  assert.equal(evaluateFaultCodeProcedureAccess('speed-queen-er-dl', false, jan).unlocked, true);
  assert.equal(evaluateFaultCodeProcedureAccess('dexter-e02', false, jan).unlocked, true);

  assert.equal(evaluateFaultCodeProcedureAccess('huebsch-er-dr', false, jan).unlocked, false);
  assert.equal(evaluateFaultCodeProcedureAccess('huebsch-er-dr', true, jan).unlocked, true);

  assert.equal(evaluateFaultCodeProcedureAccess('huebsch-er-dr', false, feb).unlocked, true);
});

test('canceled, past_due, and refunded subscriptions never unlock paid doors', () => {
  store.clear();
  for (const state of ['canceled', 'past_due', 'refunded'] as const) {
    const ent = resolveJourneyEntitlements({
      storedSub: {
        tierId: 'pro_monthly',
        hasActivePro: true,
        hasServiceGuyPro: true,
        status: state === 'refunded' ? 'canceled' : state,
        billingState: state,
      },
    });
    assert.equal(ent.hasOperatorPro, false, `Operator Pro must be locked for ${state}`);
    assert.equal(ent.hasServiceGuyPro, false, `Service Guy Pro must be locked for ${state}`);
    assert.equal(ent.hasDealDeliverables, false, `Deliverables must be locked for ${state}`);
    assert.equal(ent.billingState, state);
  }
});

