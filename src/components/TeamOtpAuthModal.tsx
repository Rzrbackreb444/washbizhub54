import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { GRAND_STAGE_TEAM_SEED } from '../lib/admin-access';
import type { OtpRequestResult, OtpVerifyResult } from '../context/OtpAuthContext';

export interface TeamOtpAuthModalProps {
  open: boolean;
  onClose: () => void;
  prefillEmail?: string;
  contextNote?: string | null;
  onRequestOtp: (email: string) => Promise<OtpRequestResult>;
  onVerifyOtp: (email: string, code: string) => Promise<OtpVerifyResult>;
  onGoogleSignIn: () => Promise<void>;
}

export default function TeamOtpAuthModal({
  open,
  onClose,
  prefillEmail = '',
  contextNote = null,
  onRequestOtp,
  onVerifyOtp,
  onGoogleSignIn,
}: TeamOtpAuthModalProps) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(prefillEmail || GRAND_STAGE_TEAM_SEED[0].email);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStep('email');
    setEmail(prefillEmail || GRAND_STAGE_TEAM_SEED[0].email);
    setCode('');
    setError(null);
    setStatusMessage(null);
    setCooldownSec(0);
  }, [open, prefillEmail]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  if (!open) return null;

  async function handleSendCode(e?: React.FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if (busy) return;
    setError(null);
    setStatusMessage(null);

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter your verified Grand Stage Exits email address.');
      return;
    }

    setBusy(true);
    try {
      const result = await onRequestOtp(trimmed);
      if (!result.ok) {
        setError(result.error || 'Could not send OTP verification code.');
        if (result.retryAfterSec) setCooldownSec(result.retryAfterSec);
        return;
      }
      setStep('code');
      setCode('');
      setCooldownSec(45);
      setStatusMessage(
        result.message || `6-digit verification code sent to ${trimmed}. Check your inbox.`
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);

    const cleaned = code.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setError('Enter all 6 digits from your email verification code.');
      return;
    }

    setBusy(true);
    try {
      const result = await onVerifyOtp(email.trim().toLowerCase(), cleaned);
      if (!result.ok) {
        setError(result.error || 'Invalid or expired verification code.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleClick() {
    if (googleBusy) return;
    setError(null);
    setGoogleBusy(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        setError(msg);
      }
    } finally {
      setGoogleBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="otp-auth-modal-title"
      data-testid="team-otp-auth-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040914]/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-xl bg-[#0A1628] border border-slate-700/90 text-white shadow-2xl overflow-hidden">
        {/* Top Accent */}
        <div className="h-1 bg-[#C8A661]" />

        <div className="px-6 py-5 border-b border-slate-800 flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661]">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Grand Stage Exits · Verified OTP Access</span>
            </div>
            <h2 id="otp-auth-modal-title" className="mt-1 text-lg font-extrabold text-white">
              Sign In to Send BOVs &amp; Manage Desk
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {contextNote && (
            <div className="p-3 rounded-lg bg-[#0F172A] border border-[#C8A661]/35 text-xs text-[#E5C989] leading-relaxed">
              {contextNote}
            </div>
          )}

          {/* Quick-Select Verified Grand Stage Exits Accounts */}
          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Verified Grand Stage Exits Accounts
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {GRAND_STAGE_TEAM_SEED.map((acct) => {
                const selected = email.trim().toLowerCase() === acct.email;
                return (
                  <button
                    key={acct.email}
                    type="button"
                    data-testid={`otp-account-preset-${acct.email}`}
                    onClick={() => {
                      setEmail(acct.email);
                      setStep('email');
                      setCode('');
                      setError(null);
                      setStatusMessage(null);
                    }}
                    className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#C8A661]/15 border-[#C8A661] text-white'
                        : 'bg-[#0F172A] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-mono font-semibold truncate">
                        {acct.email}
                      </span>
                      <span className="block text-[11px] text-slate-400">{acct.name}</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase shrink-0 border ${
                        acct.role === 'master'
                          ? 'border-[#C8A661]/60 bg-[#C8A661]/20 text-[#E5C989]'
                          : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {acct.role === 'master' ? 'Master' : 'Verified'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              data-testid="otp-auth-error"
              className="p-3 rounded-lg bg-red-950/70 border border-red-500/45 text-xs text-red-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              data-testid="otp-auth-status"
              className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-start gap-2"
            >
              <CheckCircle2
                className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span className="leading-relaxed">{statusMessage}</span>
            </div>
          )}

          {step === 'email' ? (
            <form onSubmit={(e) => void handleSendCode(e)} className="space-y-3">
              <div>
                <label
                  htmlFor="otp-email-input"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  Work Email Address
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="otp-email-input"
                    data-testid="otp-email-input"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="n.kremers@grandstageexits.com"
                    className="w-full h-11 pl-9 pr-3 rounded-lg bg-[#0F172A] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                data-testid="otp-request-btn"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{busy ? 'Sending 6-Digit Code...' : 'Send 6-Digit OTP Code'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleVerifyCode(e)} className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Code sent to <strong className="font-mono text-white">{email}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setCode('');
                    setError(null);
                  }}
                  className="text-[#C8A661] hover:underline cursor-pointer"
                >
                  Change email
                </button>
              </div>

              <div>
                <label
                  htmlFor="otp-code-input"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  6-Digit Verification Code
                </label>
                <input
                  id="otp-code-input"
                  data-testid="otp-code-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full h-12 px-4 rounded-lg bg-[#0F172A] border border-[#C8A661]/60 text-center font-mono text-2xl tracking-[0.35em] font-extrabold text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <button
                type="submit"
                disabled={busy || code.length !== 6}
                data-testid="otp-verify-btn"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{busy ? 'Verifying Code...' : 'Verify OTP & Sign In'}</span>
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-slate-400">Expires in 10 minutes</span>
                <button
                  type="button"
                  disabled={cooldownSec > 0 || busy}
                  onClick={() => void handleSendCode()}
                  className="text-[#C8A661] hover:underline disabled:text-slate-500 disabled:no-underline cursor-pointer"
                >
                  {cooldownSec > 0 ? `Resend in ${cooldownSec}s` : 'Resend OTP Code'}
                </button>
              </div>
            </form>
          )}

          {/* Secondary Google Sign-In Option */}
          <div className="pt-4 border-t border-slate-800 space-y-2.5">
            <div className="text-center text-[11px] text-slate-400">
              Or continue with Firebase Google account
            </div>
            <button
              type="button"
              onClick={() => void handleGoogleClick()}
              disabled={googleBusy}
              data-testid="otp-modal-google-signin"
              className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {googleBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C8A661]" />}
              <span>{googleBusy ? 'Opening Google Sign-In...' : 'Sign In with Google'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
