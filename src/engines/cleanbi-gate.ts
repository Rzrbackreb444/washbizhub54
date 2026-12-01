/**
 * WashBizHub CLEANBI™ 1-Free -> 2-Email-Gated -> Hard-Paywall Gate Engine.
 *
 * Pure deterministic state machine decoupled from UI & network for unit testing.
 *
 * Rules:
 * - Admin (`isAdminUser`) & active Pro/Broker subscribers: unlimited grades + full breakdown unlocked.
 * - Grade #1 (Anonymous): 100% free, no signup. Tracked by server IP + client localStorage.
 *   Shows A-C grade, 0-100 score, Renter Density, Median Income, 1.5-mi competitor count.
 *   Hides 100-pt factor breakdown & 1/3/5-mi competitor map behind paid report / Pro CTA.
 * - Grades #2 & #3 (Email-Gated): Prompt for email (creates/links free account + welcome lead hook)
 *   to unlock 2 additional free grades (total 3 free grades) and save simulator snapshots.
 * - Grade #4+ (Hard Paywall): Block further free lookups and present upgrade modal
 *   ($49 Full Report, $129 Acquisition Memo, $249 Buyer Bundle, $149/mo Pro unlimited).
 */

export const ANONYMOUS_FREE_GRADE_LIMIT = 1;
export const EMAIL_BONUS_FREE_GRADES = 2;
export const TOTAL_FREE_GRADE_LIMIT = ANONYMOUS_FREE_GRADE_LIMIT + EMAIL_BONUS_FREE_GRADES; // 3

export type CleanbiGateStage =
  | 'admin_bypass'
  | 'pro_unlimited'
  | 'anonymous_free'
  | 'email_prompt_required'
  | 'email_unlocked'
  | 'hard_paywall';

export interface CleanbiGateInput {
  isAdmin?: boolean;
  hasProSubscription?: boolean;
  /** Number of grades already consumed anonymously (max of server IP count and localStorage count) */
  anonymousGradesUsed: number;
  /** Verified/registered free-account email if unlocked */
  registeredEmail?: string | null;
  /** Total grades consumed under this email account (including anon grade if counted toward total) */
  emailAccountGradesUsed?: number;
}

export interface CleanbiGateDecision {
  allowed: boolean;
  stage: CleanbiGateStage;
  /** 1-indexed number of the grade being requested if allowed */
  nextGradeNumber: number;
  /** Grades already used before this lookup */
  gradesUsed: number;
  /** Remaining free grades AFTER this lookup succeeds (Infinity for Admin/Pro) */
  remainingFreeGradesAfter: number;
  /** Remaining free grades BEFORE this lookup (Infinity for Admin/Pro) */
  remainingFreeGradesBefore: number;
  /** Whether the full 100-pt breakdown and 1/3/5-mile map should be unlocked */
  fullBreakdownUnlocked: boolean;
  showEmailCaptureModal: boolean;
  showHardPaywallModal: boolean;
  statusBanner: string;
}

export function evaluateCleanbiGate(input: CleanbiGateInput): CleanbiGateDecision {
  const anonUsed = Math.max(0, Math.floor(input.anonymousGradesUsed || 0));
  const emailUsed = Math.max(0, Math.floor(input.emailAccountGradesUsed || 0));
  const totalUsed = Math.max(anonUsed, emailUsed);

  if (input.isAdmin) {
    return {
      allowed: true,
      stage: 'admin_bypass',
      nextGradeNumber: totalUsed + 1,
      gradesUsed: totalUsed,
      remainingFreeGradesBefore: Number.POSITIVE_INFINITY,
      remainingFreeGradesAfter: Number.POSITIVE_INFINITY,
      fullBreakdownUnlocked: true,
      showEmailCaptureModal: false,
      showHardPaywallModal: false,
      statusBanner: 'Admin Full Access — Unlimited CLEANBI™ Grades & Full Breakdown Active',
    };
  }

  if (input.hasProSubscription) {
    return {
      allowed: true,
      stage: 'pro_unlimited',
      nextGradeNumber: totalUsed + 1,
      gradesUsed: totalUsed,
      remainingFreeGradesBefore: Number.POSITIVE_INFINITY,
      remainingFreeGradesAfter: Number.POSITIVE_INFINITY,
      fullBreakdownUnlocked: true,
      showEmailCaptureModal: false,
      showHardPaywallModal: false,
      statusBanner: 'Pro Subscription Active — Unlimited CLEANBI™ Grades & 1/3/5-Mi Map',
    };
  }

  const normalizedEmail = (input.registeredEmail ?? '').trim().toLowerCase();
  const hasRegisteredEmail = normalizedEmail.length >= 5 && normalizedEmail.includes('@');

  // Grade #1 (Anonymous free lookup)
  if (!hasRegisteredEmail && anonUsed < ANONYMOUS_FREE_GRADE_LIMIT) {
    const remainingBefore = ANONYMOUS_FREE_GRADE_LIMIT - anonUsed;
    return {
      allowed: true,
      stage: 'anonymous_free',
      nextGradeNumber: anonUsed + 1,
      gradesUsed: anonUsed,
      remainingFreeGradesBefore: remainingBefore,
      remainingFreeGradesAfter: Math.max(0, remainingBefore - 1),
      fullBreakdownUnlocked: false,
      showEmailCaptureModal: false,
      showHardPaywallModal: false,
      statusBanner: 'Free Anonymous Grade #1 of 1 — Unlock +2 more free grades with email after viewing.',
    };
  }

  // Grade #2 attempted anonymously -> require email unlock
  if (!hasRegisteredEmail && anonUsed >= ANONYMOUS_FREE_GRADE_LIMIT) {
    return {
      allowed: false,
      stage: 'email_prompt_required',
      nextGradeNumber: anonUsed + 1,
      gradesUsed: anonUsed,
      remainingFreeGradesBefore: 0,
      remainingFreeGradesAfter: 0,
      fullBreakdownUnlocked: false,
      showEmailCaptureModal: true,
      showHardPaywallModal: false,
      statusBanner: 'Your 1 free anonymous grade is used. Enter your email to unlock 2 more free grades & save snapshots.',
    };
  }

  // Email registered -> Grades #2 and #3 allowed (up to TOTAL_FREE_GRADE_LIMIT = 3)
  if (hasRegisteredEmail && totalUsed < TOTAL_FREE_GRADE_LIMIT) {
    const remainingBefore = TOTAL_FREE_GRADE_LIMIT - totalUsed;
    const nextNum = totalUsed + 1;
    return {
      allowed: true,
      stage: 'email_unlocked',
      nextGradeNumber: nextNum,
      gradesUsed: totalUsed,
      remainingFreeGradesBefore: remainingBefore,
      remainingFreeGradesAfter: Math.max(0, remainingBefore - 1),
      fullBreakdownUnlocked: false,
      showEmailCaptureModal: false,
      showHardPaywallModal: false,
      statusBanner: `Free Account Grade #${nextNum} of ${TOTAL_FREE_GRADE_LIMIT} (${normalizedEmail})`,
    };
  }

  // Grade #4+ -> Hard paywall
  return {
    allowed: false,
    stage: 'hard_paywall',
    nextGradeNumber: totalUsed + 1,
    gradesUsed: totalUsed,
    remainingFreeGradesBefore: 0,
    remainingFreeGradesAfter: 0,
    fullBreakdownUnlocked: false,
    showEmailCaptureModal: false,
    showHardPaywallModal: true,
    statusBanner: 'You have used all 3 free CLEANBI™ grades. Upgrade to continue grading addresses.',
  };
}

export interface LocalCleanbiQuotaState {
  anonymousGradesUsed: number;
  registeredEmail: string | null;
  emailAccountGradesUsed: number;
  gradedAddresses: string[];
}

const LOCAL_QUOTA_KEY = 'wbh_cleanbi_quota_v1';

export function readLocalCleanbiQuota(): LocalCleanbiQuotaState {
  if (typeof window === 'undefined') {
    return {
      anonymousGradesUsed: 0,
      registeredEmail: null,
      emailAccountGradesUsed: 0,
      gradedAddresses: [],
    };
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_QUOTA_KEY);
    if (!raw) {
      return {
        anonymousGradesUsed: 0,
        registeredEmail: null,
        emailAccountGradesUsed: 0,
        gradedAddresses: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalCleanbiQuotaState>;
    return {
      anonymousGradesUsed: Math.max(0, Number(parsed.anonymousGradesUsed) || 0),
      registeredEmail:
        typeof parsed.registeredEmail === 'string' && parsed.registeredEmail.includes('@')
          ? parsed.registeredEmail.trim().toLowerCase()
          : null,
      emailAccountGradesUsed: Math.max(0, Number(parsed.emailAccountGradesUsed) || 0),
      gradedAddresses: Array.isArray(parsed.gradedAddresses)
        ? parsed.gradedAddresses.filter((a): a is string => typeof a === 'string').slice(0, 20)
        : [],
    };
  } catch {
    return {
      anonymousGradesUsed: 0,
      registeredEmail: null,
      emailAccountGradesUsed: 0,
      gradedAddresses: [],
    };
  }
}

export function writeLocalCleanbiQuota(state: LocalCleanbiQuotaState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_QUOTA_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota exceptions
  }
}
