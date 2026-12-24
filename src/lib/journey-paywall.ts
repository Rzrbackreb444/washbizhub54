/**
 * 3-Stage Journey Paywall & Free-Hook Quota Engine
 * "Gate the Deliverable & Execution, Never the Hook."
 *
 * Pure deterministic helpers + browser localStorage persistence so free users
 * experience real value in every Door while paid deliverables unlock instantly
 * for verified subscribers, Single-Deal Pass buyers, and Admins.
 */

import {
  isActiveProSubscription,
  isActiveServiceGuySubscription,
} from '../engines/pro-access-gate';
import { isVerifiedAdminUser } from './admin-access';

export const PRO_ENTITLEMENT_STORAGE_KEY = 'wbh_pro_entitlement_v1';
export const DEAL_PASS_STORAGE_KEY = 'wbh_deal_pass_entitlement_v1';
export const UTILITY_OCR_FREE_USED_KEY = 'wbh_free_utility_ocr_used_v1';
export const FAULT_LOOKUP_MONTHLY_PREFIX = 'wbh_free_fault_lookups_';
export const ENTITLEMENT_UPDATED_EVENT = 'wbh:entitlement-updated';

export const FREE_UTILITY_OCR_LIMIT = 1;
export const FREE_MONTHLY_FAULT_CODE_LOOKUPS = 2;

export type EntitlementBillingState =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'refunded'
  | 'none';

export interface StoredSubscriptionEntitlement {
  email?: string;
  tierId?: string | null;
  serviceGuyTierId?: string | null;
  status?: string | null;
  billingState?: EntitlementBillingState;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEndIso?: string | null;
  hasActivePro?: boolean;
  hasServiceGuyPro?: boolean;
  verifiedAtIso?: string;
}

export interface StoredDealPassEntitlement {
  tierId: 'full_cleanbi' | 'acquisition_memo' | 'buyer_bundle';
  orderId?: string;
  sessionId?: string;
  unlockedAtIso: string;
}

export interface JourneyEntitlements {
  isAdmin: boolean;
  hasOperatorPro: boolean;
  hasServiceGuyPro: boolean;
  hasFullCleanbiReport: boolean;
  hasDealDeliverables: boolean;
  activeTierLabel: string | null;
  billingState: EntitlementBillingState;
  cancelAtPeriodEnd: boolean;
}

export interface FaultLookupMonthlyState {
  monthKey: string;
  unlockedCodeIds: string[];
  usedCount: number;
  remainingCount: number;
  limit: number;
}

export function getCurrentMonthKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function safeReadStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
    window.dispatchEvent(new CustomEvent(ENTITLEMENT_UPDATED_EVENT));
  } catch {
    // Ignore storage quota / private mode errors cleanly
  }
}

function safeRemoveStorage(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
    window.dispatchEvent(new CustomEvent(ENTITLEMENT_UPDATED_EVENT));
  } catch {
    // Ignore storage quota / private mode errors cleanly
  }
}

export function readStoredEntitlement(): StoredSubscriptionEntitlement | null {
  const raw = safeReadStorage(PRO_ENTITLEMENT_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredSubscriptionEntitlement;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStoredEntitlement(entitlement: StoredSubscriptionEntitlement): void {
  safeWriteStorage(
    PRO_ENTITLEMENT_STORAGE_KEY,
    JSON.stringify({
      ...entitlement,
      verifiedAtIso: entitlement.verifiedAtIso ?? new Date().toISOString(),
    })
  );
}

export function clearStoredEntitlement(): void {
  safeRemoveStorage(PRO_ENTITLEMENT_STORAGE_KEY);
}

export function readStoredDealPass(): StoredDealPassEntitlement | null {
  const raw = safeReadStorage(DEAL_PASS_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredDealPassEntitlement;
    if (
      parsed &&
      (parsed.tierId === 'full_cleanbi' ||
        parsed.tierId === 'acquisition_memo' ||
        parsed.tierId === 'buyer_bundle')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredDealPass(
  tierId: 'full_cleanbi' | 'acquisition_memo' | 'buyer_bundle',
  orderId?: string,
  sessionId?: string
): void {
  safeWriteStorage(
    DEAL_PASS_STORAGE_KEY,
    JSON.stringify({
      tierId,
      orderId,
      sessionId,
      unlockedAtIso: new Date().toISOString(),
    })
  );
}

export function clearStoredDealPass(): void {
  safeRemoveStorage(DEAL_PASS_STORAGE_KEY);
}

/**
 * Pure entitlement evaluator across all 3 Doors.
 */
export function resolveJourneyEntitlements(params: {
  userEmail?: string | null;
  userEmailVerified?: boolean;
  userRole?: string | null;
  isAuthorizedAdmin?: boolean;
  storedSub?: StoredSubscriptionEntitlement | null;
  storedDealPass?: StoredDealPassEntitlement | null;
}): JourneyEntitlements {
  const isAdmin =
    Boolean(params.isAuthorizedAdmin) ||
    isVerifiedAdminUser({
      email: params.userEmail,
      emailVerified: params.userEmailVerified,
      role: params.userRole,
    });

  if (isAdmin) {
    return {
      isAdmin: true,
      hasOperatorPro: true,
      hasServiceGuyPro: true,
      hasFullCleanbiReport: true,
      hasDealDeliverables: true,
      activeTierLabel: 'Admin Full Access',
      billingState: 'active',
      cancelAtPeriodEnd: false,
    };
  }

  const sub = params.storedSub ?? null;
  const subStatus = sub?.status ?? (sub?.hasActivePro || sub?.hasServiceGuyPro ? 'active' : null);
  const normalizedStatus = (subStatus ?? '').toLowerCase();
  const isRevokedState =
    normalizedStatus === 'canceled' ||
    normalizedStatus === 'past_due' ||
    normalizedStatus === 'unpaid' ||
    sub?.billingState === 'canceled' ||
    sub?.billingState === 'past_due' ||
    sub?.billingState === 'refunded';

  const hasOperatorPro =
    !isRevokedState &&
    (Boolean(sub?.hasActivePro) || isActiveProSubscription(sub?.tierId, subStatus));

  const hasServiceGuyPro =
    hasOperatorPro ||
    (!isRevokedState &&
      (Boolean(sub?.hasServiceGuyPro) ||
        isActiveServiceGuySubscription(sub?.serviceGuyTierId ?? sub?.tierId, subStatus)));

  const hasFullCleanbiReport =
    hasOperatorPro ||
    params.storedDealPass?.tierId === 'full_cleanbi' ||
    params.storedDealPass?.tierId === 'acquisition_memo' ||
    params.storedDealPass?.tierId === 'buyer_bundle';

  const hasDealDeliverables =
    hasOperatorPro ||
    params.storedDealPass?.tierId === 'acquisition_memo' ||
    params.storedDealPass?.tierId === 'buyer_bundle';

  let activeTierLabel: string | null = null;
  if (hasOperatorPro) {
    activeTierLabel =
      sub?.tierId === 'broker_elite' || sub?.tierId === 'broker_elite_annual'
        ? 'Broker / Multi-Store Elite'
        : 'Operator Pro';
  } else if (hasServiceGuyPro) {
    activeTierLabel = 'Service Guy AI Pro';
  } else if (params.storedDealPass) {
    activeTierLabel =
      params.storedDealPass.tierId === 'buyer_bundle'
        ? 'SBA Closing Bundle'
        : params.storedDealPass.tierId === 'acquisition_memo'
          ? 'Acquisition Memo'
          : 'Full CLEANBI Report';
  }

  const billingState: EntitlementBillingState = sub?.billingState
    ? sub.billingState
    : hasOperatorPro || hasServiceGuyPro
      ? normalizedStatus === 'trialing'
        ? 'trialing'
        : 'active'
      : normalizedStatus === 'past_due' || normalizedStatus === 'unpaid'
        ? 'past_due'
        : normalizedStatus === 'canceled'
          ? 'canceled'
          : params.storedDealPass
            ? 'active'
            : 'none';

  return {
    isAdmin: false,
    hasOperatorPro,
    hasServiceGuyPro,
    hasFullCleanbiReport,
    hasDealDeliverables,
    activeTierLabel,
    billingState,
    cancelAtPeriodEnd: Boolean(sub?.cancelAtPeriodEnd),
  };
}

/**
 * Door 2: 1 Free Utility Bill OCR Scan Tracker
 */
export function getFreeUtilityOcrUsedCount(): number {
  const raw = safeReadStorage(UTILITY_OCR_FREE_USED_KEY);
  const parsed = Number.parseInt(raw ?? '0', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function getFreeUtilityOcrRemaining(): number {
  return Math.max(0, FREE_UTILITY_OCR_LIMIT - getFreeUtilityOcrUsedCount());
}

export function recordFreeUtilityOcrScanUsed(): number {
  const next = getFreeUtilityOcrUsedCount() + 1;
  safeWriteStorage(UTILITY_OCR_FREE_USED_KEY, String(next));
  return next;
}

export function canRunUtilityOcrScan(hasOperatorPro: boolean): {
  allowed: boolean;
  freeRemaining: number;
} {
  if (hasOperatorPro) {
    return { allowed: true, freeRemaining: FREE_UTILITY_OCR_LIMIT };
  }
  const freeRemaining = getFreeUtilityOcrRemaining();
  return { allowed: freeRemaining > 0, freeRemaining };
}

/**
 * Door 3: 2 Free Service Guy AI Fault-Code Detail Lookups Per Month
 * Note: Clicking the same code ID twice within the month does NOT double-charge.
 */
export function getMonthlyFaultLookupState(now: Date = new Date()): FaultLookupMonthlyState {
  const monthKey = getCurrentMonthKey(now);
  const storageKey = `${FAULT_LOOKUP_MONTHLY_PREFIX}${monthKey}`;
  const raw = safeReadStorage(storageKey);
  let unlockedCodeIds: string[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        unlockedCodeIds = parsed
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 20);
      }
    } catch {
      unlockedCodeIds = [];
    }
  }
  const usedCount = unlockedCodeIds.length;
  return {
    monthKey,
    unlockedCodeIds,
    usedCount,
    remainingCount: Math.max(0, FREE_MONTHLY_FAULT_CODE_LOOKUPS - usedCount),
    limit: FREE_MONTHLY_FAULT_CODE_LOOKUPS,
  };
}

export function evaluateFaultCodeProcedureAccess(
  codeId: string,
  hasServiceGuyPro: boolean,
  now: Date = new Date()
): {
  unlocked: boolean;
  alreadyCounted: boolean;
  state: FaultLookupMonthlyState;
} {
  const state = getMonthlyFaultLookupState(now);
  if (hasServiceGuyPro) {
    return { unlocked: true, alreadyCounted: true, state };
  }
  const normalized = codeId.trim();
  const alreadyCounted = state.unlockedCodeIds.includes(normalized);
  if (alreadyCounted) {
    return { unlocked: true, alreadyCounted: true, state };
  }
  return {
    unlocked: state.remainingCount > 0,
    alreadyCounted: false,
    state,
  };
}

export function recordFreeFaultCodeLookup(
  codeId: string,
  now: Date = new Date()
): FaultLookupMonthlyState {
  const normalized = codeId.trim();
  const current = getMonthlyFaultLookupState(now);
  if (!normalized || current.unlockedCodeIds.includes(normalized)) {
    return current;
  }
  const nextIds = [...current.unlockedCodeIds, normalized].slice(
    0,
    FREE_MONTHLY_FAULT_CODE_LOOKUPS
  );
  safeWriteStorage(`${FAULT_LOOKUP_MONTHLY_PREFIX}${current.monthKey}`, JSON.stringify(nextIds));
  return {
    monthKey: current.monthKey,
    unlockedCodeIds: nextIds,
    usedCount: nextIds.length,
    remainingCount: Math.max(0, FREE_MONTHLY_FAULT_CODE_LOOKUPS - nextIds.length),
    limit: FREE_MONTHLY_FAULT_CODE_LOOKUPS,
  };
}
