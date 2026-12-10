import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  ENTITLEMENT_UPDATED_EVENT,
  readStoredDealPass,
  readStoredEntitlement,
  resolveJourneyEntitlements,
  saveStoredDealPass,
  type JourneyEntitlements,
} from '../lib/journey-paywall';

export interface UseJourneyEntitlementsResult extends JourneyEntitlements {
  user: User | null;
  userEmail: string | null;
  refresh: () => void;
}

export function useJourneyEntitlements(): UseJourneyEntitlementsResult {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(() => {
    setRevision((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return () => unsub();
  }, []);

  // Capture successful one-time deal pass redirect if present in URL
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const status = params.get('checkout');
      const tier = params.get('tier');
      const order = params.get('order') ?? undefined;
      if (status === 'success' && (tier === 'acquisition_memo' || tier === 'buyer_bundle')) {
        saveStoredDealPass(tier, order);
      }
    } catch {
      // Ignore malformed query strings
    }
  }, []);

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

  // Reading inside render ensures immediate sync when revision or user changes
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
    refresh,
  };
}
