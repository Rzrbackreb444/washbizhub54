import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, isAdminUser } from '../lib/firebase';
import { useOtpAuth } from './OtpAuthContext';
import { buildCreditPackPaymentLinkUrl, type CreditPackId } from '../config/pricing';
import CreditPackModal from '../components/CreditPackModal';

export interface CreditsContextValue {
  credits: number;
  unlimited: boolean;
  loading: boolean;
  isSignedIn: boolean;
  userUid: string | null;
  userEmail: string | null;
  modalOpen: boolean;
  creditSyncNotice: string | null;
  clearCreditSyncNotice: () => void;
  refreshCredits: () => Promise<number>;
  setCreditsFromServer: (nextCredits: number | null | undefined) => void;
  openCreditPackModal: (contextNote?: string) => void;
  closeCreditPackModal: () => void;
  startCreditPackCheckout: (packId: CreditPackId, returnUrl?: string) => Promise<void>;
  checkoutLoadingPackId: CreditPackId | null;
  checkoutError: string | null;
}

const CreditsContext = createContext<CreditsContextValue | null>(null);

export function CreditsProvider({ children }: { children: ReactNode }) {
  const { otpUser, isOtpAuthenticated } = useOtpAuth();
  const [user, setUser] = useState<User | null>(null);
  const [credits, setCredits] = useState<number>(0);
  const [unlimited, setUnlimited] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalContextNote, setModalContextNote] = useState<string | null>(null);
  const [checkoutLoadingPackId, setCheckoutLoadingPackId] = useState<CreditPackId | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [creditSyncNotice, setCreditSyncNotice] = useState<string | null>(null);
  const syncedSessionsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setCredits(0);
        setUnlimited(false);
        setLoading(false);
      } else {
        setUnlimited(isAdminUser(firebaseUser.email) && firebaseUser.emailVerified);
      }
    });
    return () => unsub();
  }, []);

  const refreshCredits = useCallback(async (): Promise<number> => {
    if (!user) {
      setCredits(0);
      setUnlimited(false);
      return 0;
    }
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const resp = await fetch('/api/credits/balance', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        return credits;
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        credits?: number;
        unlimited?: boolean;
      };
      const nextCredits =
        typeof data.credits === 'number' && Number.isFinite(data.credits)
          ? Math.max(0, Math.floor(data.credits))
          : 0;
      setCredits(nextCredits);
      setUnlimited(Boolean(data.unlimited));
      return nextCredits;
    } catch {
      return credits;
    } finally {
      setLoading(false);
    }
  }, [user, credits]);

  useEffect(() => {
    if (!user) return;
    void refreshCredits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // Cancelled Stripe Credit Pack return (`?credits_checkout=cancelled`): surface a
  // notice instead of landing silently, and clean the params so reloads don't
  // re-trigger. Runs without waiting for auth — a cancelled checkout may return
  // before the Firebase session resolves.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('credits_checkout') !== 'cancelled') return;
    setCreditSyncNotice(
      'Credit pack checkout was cancelled and no charge was made. Your credit balance is unchanged — pick a pack whenever you are ready.'
    );
    const cleaned = new URL(window.location.href);
    cleaned.searchParams.delete('credits_checkout');
    cleaned.searchParams.delete('session_id');
    cleaned.searchParams.delete('pack');
    window.history.replaceState({}, '', `${cleaned.pathname}${cleaned.search}${cleaned.hash}`);
  }, []);

  // Auto-sync Stripe Credit Pack return URL (`?credits_checkout=success&session_id=cs_...`)
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get('credits_checkout');
    const sessionId = params.get('session_id')?.trim();
    if (status !== 'success' || !sessionId || syncedSessionsRef.current.has(sessionId)) {
      return;
    }
    syncedSessionsRef.current.add(sessionId);

    let cancelled = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const resp = await fetch('/api/credits/sync-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ sessionId }),
        });
        const data = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          credits?: number;
          creditsAdded?: number;
          duplicate?: boolean;
        } | null;

        if (!cancelled && resp.ok && data?.ok) {
          if (typeof data.credits === 'number') {
            setCredits(data.credits);
          } else {
            await refreshCredits();
          }
          setCreditSyncNotice(
            data.duplicate
              ? `Your CLEANBI™ credit balance (${data.credits ?? credits} credits) is active and ready to use.`
              : `Added +${data.creditsAdded ?? 5} CLEANBI™ credits to your account. New balance: ${data.credits ?? credits}.`
          );
          // Clean query params so reloads don't re-trigger
          const cleaned = new URL(window.location.href);
          cleaned.searchParams.delete('credits_checkout');
          cleaned.searchParams.delete('session_id');
          cleaned.searchParams.delete('pack');
          window.history.replaceState({}, '', `${cleaned.pathname}${cleaned.search}${cleaned.hash}`);
        }
      } catch {
        // Non-fatal; webhook will also credit server ledger
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const setCreditsFromServer = useCallback((nextCredits: number | null | undefined) => {
    if (typeof nextCredits === 'number' && Number.isFinite(nextCredits) && nextCredits >= 0) {
      setCredits(Math.floor(nextCredits));
    }
  }, []);

  const openCreditPackModal = useCallback((contextNote?: string) => {
    setCheckoutError(null);
    setModalContextNote(contextNote ?? null);
    setModalOpen(true);
  }, []);

  const closeCreditPackModal = useCallback(() => {
    setModalOpen(false);
    setCheckoutError(null);
  }, []);

  const clearCreditSyncNotice = useCallback(() => {
    setCreditSyncNotice(null);
  }, []);

  const startCreditPackCheckout = useCallback(
    async (packId: CreditPackId, returnUrl?: string) => {
      if (!user) {
        setCheckoutError('Please sign in with Google before purchasing a credit pack.');
        return;
      }
      setCheckoutError(null);
      setCheckoutLoadingPackId(packId);
      try {
        const token = await user.getIdToken();
        const safeReturn =
          returnUrl || `${window.location.pathname}${window.location.search}`;
        const clientRequestId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `wbh-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const resp = await fetch('/api/credits/checkout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            packId,
            returnUrl: safeReturn,
            clientRequestId,
          }),
        });
        const data = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          url?: string;
          stripeConfigured?: boolean;
          fallbackPaymentLinkUrl?: string;
          error?: string;
        } | null;

        // If server API key isn't set yet, redirect seamlessly to the verified live Stripe Payment Link
        if (resp.status === 503 && data?.stripeConfigured === false) {
          const verifiedLink =
            typeof data.fallbackPaymentLinkUrl === 'string' &&
            data.fallbackPaymentLinkUrl.startsWith('https://buy.stripe.com/')
              ? data.fallbackPaymentLinkUrl
              : buildCreditPackPaymentLinkUrl(packId, {
                  uid: user.uid,
                  email: user.email,
                });
          window.location.assign(verifiedLink);
          return;
        }

        if (!resp.ok || !data?.ok || !data.url) {
          setCheckoutError(
            data?.error || `Unable to start Stripe Checkout (HTTP ${resp.status}).`
          );
          return;
        }
        window.location.assign(data.url);
      } catch (err) {
        setCheckoutError(
          err instanceof Error ? err.message : 'Network error starting Stripe Checkout.'
        );
      } finally {
        setCheckoutLoadingPackId(null);
      }
    },
    [user]
  );

  const effectiveUnlimited = unlimited || isOtpAuthenticated;
  const effectiveSignedIn = Boolean(user || isOtpAuthenticated);
  const effectiveUserUid = user?.uid ?? (otpUser ? `otp:${otpUser.email}` : null);
  const effectiveUserEmail = otpUser?.email ?? user?.email ?? null;

  const value = useMemo<CreditsContextValue>(
    () => ({
      credits,
      unlimited: effectiveUnlimited,
      loading,
      isSignedIn: effectiveSignedIn,
      userUid: effectiveUserUid,
      userEmail: effectiveUserEmail,
      modalOpen,
      creditSyncNotice,
      clearCreditSyncNotice,
      refreshCredits,
      setCreditsFromServer,
      openCreditPackModal,
      closeCreditPackModal,
      startCreditPackCheckout,
      checkoutLoadingPackId,
      checkoutError,
    }),
    [
      credits,
      effectiveUnlimited,
      loading,
      effectiveSignedIn,
      effectiveUserUid,
      effectiveUserEmail,
      modalOpen,
      creditSyncNotice,
      clearCreditSyncNotice,
      refreshCredits,
      setCreditsFromServer,
      openCreditPackModal,
      closeCreditPackModal,
      startCreditPackCheckout,
      checkoutLoadingPackId,
      checkoutError,
    ]
  );

  return (
    <CreditsContext.Provider value={value}>
      {children}
      <CreditPackModal
        open={modalOpen}
        onClose={closeCreditPackModal}
        credits={credits}
        unlimited={effectiveUnlimited}
        isSignedIn={effectiveSignedIn}
        userUid={effectiveUserUid}
        userEmail={effectiveUserEmail}
        contextNote={modalContextNote}
        checkoutLoadingPackId={checkoutLoadingPackId}
        checkoutError={checkoutError}
        onPurchasePack={(packId) => startCreditPackCheckout(packId)}
        onNavigatePricing={() => {
          window.history.pushState({}, '', '/pricing#credit-packs');
          window.dispatchEvent(new PopStateEvent('popstate'));
        }}
      />
    </CreditsContext.Provider>
  );
}

export function useCredits(): CreditsContextValue {
  const ctx = useContext(CreditsContext);
  if (!ctx) {
    throw new Error('useCredits must be used within a CreditsProvider');
  }
  return ctx;
}
