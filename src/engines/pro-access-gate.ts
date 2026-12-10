/**
 * WashBizHub Deal Simulator & Homepage Pro Access Gate Evaluator.
 * Pure deterministic logic decoupled from React UI for repeatable testing.
 *
 * Access policy:
 * 1. Authorized Broker / Admin accounts (nick@washbizhub.com, thelaundromatfb@gmail.com,
 *    rzrbackreb444@gmail.com, or role === 'admin') ALWAYS receive full unlocked institutional
 *    access with zero paywall friction (up to $3.5M ceiling, all levers unlocked).
 * 2. Active or trialing Stripe subscribers on Pro ($149/mo) or Broker / Elite ($399/mo)
 *    receive full unlocked institutional access.
 * 3. Public / free users keep the Homepage Simulator basic 5 sliders interactive up to a
 *    $750,000 Asking Price cap + DSCR gauge + Monthly Waterfall, while Pro levers
 *    (Live Dynamic Pricing Bar, Multiple Levers, EBITDA Mode, $1M-$3.5M Ceiling,
 *    25-Year Real Estate Amortization, Water-Bill Reality Check, and 1-Click PDF Export)
 *    show crisp lock badges and 1-click Pro / Broker Stripe Checkout CTAs.
 */

import { ADMIN_EMAILS, isAdminUser, isVerifiedAdminUser } from '../lib/admin-access';

export const PRO_ADMIN_EMAILS = ADMIN_EMAILS;

export const PRO_SUBSCRIPTION_TIERS = [
  'pro_monthly',
  'pro_annual',
  'broker_elite',
  'broker_elite_annual',
] as const;
export type ProSubscriptionTierId = (typeof PRO_SUBSCRIPTION_TIERS)[number];

export const SERVICE_GUY_SUBSCRIPTION_TIERS = [
  'service_guy_pro',
  'service_guy_pro_annual',
  ...PRO_SUBSCRIPTION_TIERS,
] as const;
export type ServiceGuySubscriptionTierId = (typeof SERVICE_GUY_SUBSCRIPTION_TIERS)[number];

export const FREE_HOMEPAGE_ASKING_PRICE_CAP = 750_000;
export const FREE_SIMULATOR_PRO_PRICE_CAP = FREE_HOMEPAGE_ASKING_PRICE_CAP;
export const PRO_MAX_ASKING_PRICE = 3_500_000;

export interface ProAccessInput {
  email?: string | null;
  emailVerified?: boolean;
  isAuthorizedAdmin?: boolean;
  role?: string | null;
  subscriptionTierId?: string | null;
  subscriptionStatus?: string | null;
}

export interface ProFeatureGates {
  livePricingBar: boolean;
  multipleLevers: boolean;
  ebitdaMode: boolean;
  institutionalTierOver750k: boolean;
  institutionalTierOver1M: boolean;
  realEstate25YrAmort: boolean;
  waterBillRealityCheck: boolean;
  valueAddChips: boolean;
  pdfExport: boolean;
  mechanicalEngineeringPro: boolean;
}

export interface ProAccessDecision {
  unlocked: boolean;
  isAdmin: boolean;
  reason: 'broker_admin' | 'active_subscription' | 'upgrade_required';
  tierId: 'broker_admin' | ProSubscriptionTierId | 'free';
  badgeLabel: string;
  maxFreeAskingPrice: number;
  maxHomepageAskingPrice: number;
  homepageProLeversLocked: boolean;
  gates: ProFeatureGates;
}

export function isBrokerAdminEmail(email?: string | null): boolean {
  return isAdminUser(email, null);
}

export function isActiveProSubscription(
  tierId?: string | null,
  status?: string | null
): tierId is ProSubscriptionTierId {
  if (!tierId || !status) return false;
  const normalizedTier = tierId.trim().toLowerCase();
  const normalizedStatus = status.trim().toLowerCase();
  const validTier =
    normalizedTier === 'pro_monthly' ||
    normalizedTier === 'pro_annual' ||
    normalizedTier === 'broker_elite' ||
    normalizedTier === 'broker_elite_annual';
  const validStatus = normalizedStatus === 'active' || normalizedStatus === 'trialing';
  return validTier && validStatus;
}

export function isActiveServiceGuySubscription(
  tierId?: string | null,
  status?: string | null
): tierId is ServiceGuySubscriptionTierId {
  if (!tierId || !status) return false;
  const normalizedTier = tierId.trim().toLowerCase();
  const normalizedStatus = status.trim().toLowerCase();
  const validTier =
    normalizedTier === 'service_guy_pro' ||
    normalizedTier === 'service_guy_pro_annual' ||
    normalizedTier === 'pro_monthly' ||
    normalizedTier === 'pro_annual' ||
    normalizedTier === 'broker_elite' ||
    normalizedTier === 'broker_elite_annual';
  const validStatus = normalizedStatus === 'active' || normalizedStatus === 'trialing';
  return validTier && validStatus;
}

export function evaluateProAccess(input: ProAccessInput): ProAccessDecision {
  const normalizedRole = (input.role ?? '').trim().toLowerCase();
  const adminByVerifiedSession = isVerifiedAdminUser({
    email: input.email,
    emailVerified: input.emailVerified,
    role: input.role,
  });
  const adminByRole =
    normalizedRole === 'admin' ||
    normalizedRole === 'broker_admin' ||
    normalizedRole === 'broker';

  if (input.isAuthorizedAdmin || adminByVerifiedSession || adminByRole) {
    return {
      unlocked: true,
      isAdmin: true,
      reason: 'broker_admin',
      tierId: 'broker_admin',
      badgeLabel: 'Admin Full Access — All Pro Tools Unlocked',
      maxFreeAskingPrice: PRO_MAX_ASKING_PRICE,
      maxHomepageAskingPrice: PRO_MAX_ASKING_PRICE,
      homepageProLeversLocked: false,
      gates: {
        livePricingBar: false,
        multipleLevers: false,
        ebitdaMode: false,
        institutionalTierOver750k: false,
        institutionalTierOver1M: false,
        realEstate25YrAmort: false,
        waterBillRealityCheck: false,
        valueAddChips: false,
        pdfExport: false,
        mechanicalEngineeringPro: false,
      },
    };
  }

  if (isActiveProSubscription(input.subscriptionTierId, input.subscriptionStatus)) {
    const tier = input.subscriptionTierId.trim().toLowerCase() as ProSubscriptionTierId;
    const isElite = tier === 'broker_elite' || tier === 'broker_elite_annual';
    const isAnnual = tier === 'pro_annual' || tier === 'broker_elite_annual';
    return {
      unlocked: true,
      isAdmin: false,
      reason: 'active_subscription',
      tierId: tier,
      badgeLabel: isElite
        ? isAnnual
          ? 'Broker / Elite Annual Active'
          : 'Broker / Elite Active'
        : isAnnual
          ? 'Operator Pro Annual Active'
          : 'Operator Pro Active ($149/mo)',
      maxFreeAskingPrice: PRO_MAX_ASKING_PRICE,
      maxHomepageAskingPrice: PRO_MAX_ASKING_PRICE,
      homepageProLeversLocked: false,
      gates: {
        livePricingBar: false,
        multipleLevers: false,
        ebitdaMode: false,
        institutionalTierOver750k: false,
        institutionalTierOver1M: false,
        realEstate25YrAmort: false,
        waterBillRealityCheck: false,
        valueAddChips: false,
        pdfExport: false,
        mechanicalEngineeringPro: false,
      },
    };
  }

  return {
    unlocked: false,
    isAdmin: false,
    reason: 'upgrade_required',
    tierId: 'free',
    badgeLabel: 'Free Hook ($750k Cap) · Pro Levers Locked',
    maxFreeAskingPrice: FREE_HOMEPAGE_ASKING_PRICE_CAP,
    maxHomepageAskingPrice: FREE_HOMEPAGE_ASKING_PRICE_CAP,
    homepageProLeversLocked: true,
    gates: {
      livePricingBar: true,
      multipleLevers: true,
      ebitdaMode: true,
      institutionalTierOver750k: true,
      institutionalTierOver1M: true,
      realEstate25YrAmort: true,
      waterBillRealityCheck: true,
      valueAddChips: true,
      pdfExport: true,
      mechanicalEngineeringPro: true,
    },
  };
}
