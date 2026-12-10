import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { auth, signInWithGoogle } from '../lib/firebase';
import type { TeamAccountRole } from '../lib/admin-access';
import TeamOtpAuthModal from '../components/TeamOtpAuthModal';

export interface OtpSessionUser {
  email: string;
  name: string;
  role: TeamAccountRole;
  verified: boolean;
  canSendToAnyone: boolean;
}

export interface OtpRequestResult {
  ok: boolean;
  email?: string;
  role?: TeamAccountRole;
  expiresInMinutes?: number;
  message?: string;
  error?: string;
  retryAfterSec?: number;
}

export interface OtpVerifyResult {
  ok: boolean;
  user?: OtpSessionUser;
  error?: string;
}

export interface OtpAuthContextValue {
  otpUser: OtpSessionUser | null;
  otpToken: string | null;
  expiresAtIso: string | null;
  isOtpAuthenticated: boolean;
  isMasterAccount: boolean;
  canSendToAnyone: boolean;
  authModalOpen: boolean;
  openAuthModal: (options?: { prefillEmail?: string; contextNote?: string }) => void;
  closeAuthModal: () => void;
  requestOtp: (email: string) => Promise<OtpRequestResult>;
  verifyOtp: (email: string, code: string) => Promise<OtpVerifyResult>;
  logoutOtp: () => Promise<void>;
  getUnifiedAuthToken: () => Promise<string | null>;
}

const OtpAuthContext = createContext<OtpAuthContextValue | null>(null);

export function OtpAuthProvider({ children }: { children: ReactNode }) {
  // Held strictly in React memory (never persisted to localStorage or sessionStorage)
  const [otpToken, setOtpToken] = useState<string | null>(null);
  const [otpUser, setOtpUser] = useState<OtpSessionUser | null>(null);
  const [expiresAtIso, setExpiresAtIso] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [prefillEmail, setPrefillEmail] = useState<string>('');
  const [contextNote, setContextNote] = useState<string | null>(null);

  const openAuthModal = useCallback(
    (options?: { prefillEmail?: string; contextNote?: string }) => {
      setPrefillEmail(options?.prefillEmail ?? '');
      setContextNote(options?.contextNote ?? null);
      setAuthModalOpen(true);
    },
    []
  );

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setContextNote(null);
  }, []);

  const requestOtp = useCallback(async (email: string): Promise<OtpRequestResult> => {
    try {
      const resp = await fetch('/api/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await resp.json().catch(() => ({}))) as OtpRequestResult;
      if (!resp.ok || !data.ok) {
        return {
          ok: false,
          error: data.error || `Could not send verification code (HTTP ${resp.status}).`,
          retryAfterSec: data.retryAfterSec,
        };
      }
      return data;
    } catch {
      return {
        ok: false,
        error: 'Network error requesting OTP verification code. Please try again.',
      };
    }
  }, []);

  const verifyOtp = useCallback(async (email: string, code: string): Promise<OtpVerifyResult> => {
    try {
      const resp = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          code: code.replace(/\D/g, '').slice(0, 6),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        expiresAtIso?: string;
        user?: OtpSessionUser;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.token || !data.user) {
        return {
          ok: false,
          error: data.error || `Invalid verification code (HTTP ${resp.status}).`,
        };
      }
      setOtpToken(data.token);
      setOtpUser(data.user);
      setExpiresAtIso(data.expiresAtIso ?? null);
      setAuthModalOpen(false);
      setContextNote(null);
      return { ok: true, user: data.user };
    } catch {
      return {
        ok: false,
        error: 'Network error verifying OTP code. Please try again.',
      };
    }
  }, []);

  const logoutOtp = useCallback(async () => {
    const activeToken = otpToken;
    setOtpToken(null);
    setOtpUser(null);
    setExpiresAtIso(null);
    if (activeToken) {
      try {
        await fetch('/api/auth/otp/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeToken}` },
        });
      } catch {
        // Non-blocking revocation
      }
    }
  }, [otpToken]);

  const getUnifiedAuthToken = useCallback(async (): Promise<string | null> => {
    if (otpToken) return otpToken;
    if (auth.currentUser) {
      try {
        return await auth.currentUser.getIdToken();
      } catch {
        return null;
      }
    }
    return null;
  }, [otpToken]);

  const handleGoogleSignIn = useCallback(async () => {
    await signInWithGoogle();
    setAuthModalOpen(false);
    setContextNote(null);
  }, []);

  const value = useMemo<OtpAuthContextValue>(
    () => ({
      otpUser,
      otpToken,
      expiresAtIso,
      isOtpAuthenticated: Boolean(otpToken && otpUser),
      isMasterAccount: otpUser?.role === 'master',
      canSendToAnyone: Boolean(otpUser?.canSendToAnyone),
      authModalOpen,
      openAuthModal,
      closeAuthModal,
      requestOtp,
      verifyOtp,
      logoutOtp,
      getUnifiedAuthToken,
    }),
    [
      otpUser,
      otpToken,
      expiresAtIso,
      authModalOpen,
      openAuthModal,
      closeAuthModal,
      requestOtp,
      verifyOtp,
      logoutOtp,
      getUnifiedAuthToken,
    ]
  );

  return (
    <OtpAuthContext.Provider value={value}>
      {children}
      <TeamOtpAuthModal
        open={authModalOpen}
        onClose={closeAuthModal}
        prefillEmail={prefillEmail}
        contextNote={contextNote}
        onRequestOtp={requestOtp}
        onVerifyOtp={verifyOtp}
        onGoogleSignIn={handleGoogleSignIn}
      />
    </OtpAuthContext.Provider>
  );
}

export function useOtpAuth(): OtpAuthContextValue {
  const ctx = useContext(OtpAuthContext);
  if (!ctx) {
    throw new Error('useOtpAuth must be used within an OtpAuthProvider');
  }
  return ctx;
}
