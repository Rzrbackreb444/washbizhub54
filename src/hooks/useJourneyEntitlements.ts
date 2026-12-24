import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  ENTITLEMENT_UPDATED_EVENT,
  clearStoredDealPass,
  clearStoredEntitlement,
  readStoredDealPass,
  readStoredEntitlement,
  resolveJourneyEntitlements,
  saveStoredDealPass,
  saveStoredEntitlement,
  type EntitlementBillingState,
  type JourneyEntitlements,
} from '../lib/journey-paywall';

export interface BillingStatusNotice {
  kind: 'purchased' | 'cancelled' | 'past_due' | 'refunded' | 'unverified';
  message: string;
}

export interface UseJourneyEntitlementsResult extends JourneyEntitlements {
  user: User | null;
  userEmail: string | null;
  billingNotice: BillingStatusNotice | null;
  refresh: () => void;
}

export function useJourneyEntitlements(): UseJourneyEntitlementsResult {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [revision, setRevision] = useState(0);
  const [billingNotice, setBillingNotice] = useState<BillingStatusNotice | null>(null);

  const refresh = useCallback(() => {
    setRevision((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return () => unsub();
  }, []);

  // Server-verify Stripe checkout return (?checkout=success&session_id=cs_...) — NEVER trust bare query strings
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    try {
      const params = new URLSearchParams(window.location.search);
      const status = params.get('checkout');
      const sessionId = params.get('session_id')?.trim() ?? '';

      if (status === 'cancelled') {
        setBillingNotice({
          kind: 'cancelled',
          message: 'Stripe checkout was cancelled. No charge was made.',
        });
        return;
      }

      if (status !== 'success') return;

      if (!sessionId || !/^cs_(test_|live_)?[a-zA-Z0-9_]{8,120}$/.test(sessionId)) {
        setBillingNotice({
          kind: 'unverified',
          message:
            'Checkout return is missing a verified Stripe session ID. Sign in or verify your billing email to sync paid access.',
        });
        return;
      }

      void (async () => {
        try {
          const resp = await fetch(
            `/api/stripe/verify-session?session_id=${encodeURIComponent(sessionId)}`
          );
          const data = (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            verified?: boolean;
            paid?: boolean;
            refunded?: boolean;
            tierId?: string | null;
            tierName?: string;
            orderId?: string;
            buyerEmail?: string;
            isSubscription?: boolean;
            billingState?: EntitlementBillingState;
          };
          if (cancelled) return;

          if (data.refunded) {
            clearStoredDealPass();
            setBillingNotice({
              kind: 'refunded',
              message: `Order ${data.orderId || ''} has been refunded in Stripe. Paid access for this order has been closed.`,
            });
            return;
          }

          if (!resp.ok || !data.verified || !data.tierId) {
            setBillingNotice({
              kind: 'unverified',
              message:
                'Payment is still confirming with Stripe. Refresh in a moment or verify your email if you completed checkout.',
            });
            return;
          }

          if (
            data.tierId === 'full_cleanbi' ||
            data.tierId === 'acquisition_memo' ||
            data.tierId === 'buyer_bundle'
          ) {
            saveStoredDealPass(data.tierId, data.orderId, sessionId);
          } else if (
            data.tierId === 'pro_monthly' ||
            data.tierId === 'pro_annual' ||
            data.tierId === 'broker_elite' ||
            data.tierId === 'broker_elite_annual'
          ) {
            saveStoredEntitlement({
              email: data.buyerEmail || undefined,
              tierId: data.tierId,
              serviceGuyTierId: null,
              hasActivePro: true,
              hasServiceGuyPro: true,
              status: 'active',
              billingState: 'active',
            });
          } else if (
            data.tierId === 'service_guy_pro' ||
            data.tierId === 'service_guy_pro_annual'
          ) {
            saveStoredEntitlement({
              email: data.buyerEmail || undefined,
              tierId: null,
              serviceGuyTierId: data.tierId,
              hasActivePro: false,
              hasServiceGuyPro: true,
              status: 'active',
              billingState: 'active',
            });
          }

          setBillingNotice({
            kind: 'purchased',
            message: `${data.tierName || 'WashBizHub order'} confirmed via Stripe (${data.orderId || sessionId.slice(-8)}).`,
          });
        } catch {
          if (!cancelled) {
            setBillingNotice({
              kind: 'unverified',
              message:
                'Could not verify Stripe payment right now. Refresh or verify your email to sync access.',
            });
          }
        }
      })();
    } catch {
      // Ignore malformed query strings
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-verify stored or signed-in entitlements against server-side Stripe / webhook truth
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = readStoredEntitlement();
    const emailToVerify = (user?.email || stored?.email || '').trim().toLowerCase();
    if (!emailToVerify) return;

    let cancelled = false;
    void (async () => {
      try {
        const resp = await fetch('/api/stripe/check-entitlement', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: emailToVerify }),
        });
        if (!resp.ok || cancelled) return;
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          stripeConfigured?: boolean;
          hasActivePro?: boolean;
          hasServiceGuyPro?: boolean;
          tierId?: string | null;
          serviceGuyTierId?: string | null;
          status?: string | null;
          billingState?: EntitlementBillingState;
          cancelAtPeriodEnd?: boolean;
          currentPeriodEndIso?: string | null;
          dealPasses?: Array<{ tierId: string; orderId?: string; sessionId?: string }>;
          refunded?: boolean;
        };
        if (cancelled || !data.ok || !data.stripeConfigured) return;

        if (data.hasActivePro || data.hasServiceGuyPro) {
          saveStoredEntitlement({
            email: emailToVerify,
            tierId: data.tierId ?? null,
            serviceGuyTierId: data.serviceGuyTierId ?? null,
            hasActivePro: Boolean(data.hasActivePro),
            hasServiceGuyPro: Boolean(data.hasServiceGuyPro),
            status: data.status ?? 'active',
            billingState: data.billingState ?? 'active',
            cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
            currentPeriodEndIso: data.currentPeriodEndIso ?? null,
          });
        } else if (
          data.billingState === 'canceled' ||
          data.billingState === 'past_due' ||
          data.billingState === 'refunded'
        ) {
          saveStoredEntitlement({
            email: emailToVerify,
            tierId: null,
            serviceGuyTierId: null,
            hasActivePro: false,
            hasServiceGuyPro: false,
            status: data.status ?? data.billingState,
            billingState: data.billingState,
            cancelAtPeriodEnd: false,
          });
          if (data.billingState === 'past_due') {
            setBillingNotice({
              kind: 'past_due',
              message:
                'Your subscription payment is past due. Update your card in the Stripe Billing Portal to restore access.',
            });
          } else if (data.billingState === 'refunded') {
            clearStoredDealPass();
            setBillingNotice({
              kind: 'refunded',
              message: 'Your order was refunded via Stripe. Paid access has been closed.',
            });
          } else if (data.billingState === 'canceled') {
            setBillingNotice({
              kind: 'cancelled',
              message: 'Your subscription has been canceled in Stripe.',
            });
          }
        } else if (stored?.hasActivePro || stored?.hasServiceGuyPro) {
          // Revoke stale client cache if server reports no active entitlement
          clearStoredEntitlement();
        }

        // Sync verified server deal passes (and revoke if refunded)
        const activePasses = Array.isArray(data.dealPasses) ? data.dealPasses : [];
        const verifiedBundle = activePasses.find((p) => p.tierId === 'buyer_bundle');
        const verifiedMemo = activePasses.find((p) => p.tierId === 'acquisition_memo');
        const verifiedFullReport = activePasses.find((p) => p.tierId === 'full_cleanbi');
        const bestPass = verifiedBundle ?? verifiedMemo ?? verifiedFullReport;
        if (
          bestPass &&
          (bestPass.tierId === 'buyer_bundle' ||
            bestPass.tierId === 'acquisition_memo' ||
            bestPass.tierId === 'full_cleanbi')
        ) {
          saveStoredDealPass(bestPass.tierId, bestPass.orderId, bestPass.sessionId);
        } else if (data.refunded) {
          clearStoredDealPass();
        }
      } catch {
        // Non-blocking background sync
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.email]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleUpdate = () => setRevision((prev) => prev + 1);
    window.addEventListener(ENTITLEMENT_UPDATED_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener(ENTITLEMENT_UPDATED_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  void revision;
  const resolved = resolveJourneyEntitlements({
    userEmail: user?.email ?? null,
    userEmailVerified: user?.emailVerified ?? false,
    storedSub: readStoredEntitlement(),
    storedDealPass: readStoredDealPass(),
  });

  return {
    ...resolved,
    user,
    userEmail: user?.email ?? null,
    billingNotice,
    refresh,
  };
}
