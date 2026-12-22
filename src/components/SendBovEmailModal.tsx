import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth, isAuthorizedAdminUser } from '../lib/firebase';
import { useOtpAuth } from '../context/OtpAuthContext';
import type { BovValuationInput, BovValuationResult } from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';

export interface SendBovEmailModalProps {
  open: boolean;
  onClose: () => void;
  bovInput: BovValuationInput;
  bovResult: BovValuationResult;
  enrichment?: BovEnrichmentResponse | null;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function parseEmailList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,;\n]+/)
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean)
    )
  );
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function SendBovEmailModal({
  open,
  onClose,
  bovInput,
  bovResult,
  enrichment = null,
}: SendBovEmailModalProps) {
  const { otpUser, isOtpAuthenticated, openAuthModal, getUnifiedAuthToken } = useOtpAuth();
  const firebaseUser = auth.currentUser;
  const isFirebaseAdmin = isAuthorizedAdminUser(firebaseUser);
  const canSend = isOtpAuthenticated || isFirebaseAdmin;
  const activeSenderEmail = otpUser?.email ?? firebaseUser?.email ?? '';
  const activeSenderRole =
    otpUser?.role === 'master'
      ? 'Master Account'
      : otpUser?.role === 'verified_user'
        ? 'Verified Advisor'
        : isFirebaseAdmin
          ? 'Admin'
          : '';

  const propertyLabel =
    bovInput.locationQuery.trim() || bovResult.locationLabel || 'Subject Laundromat';

  const [toRaw, setToRaw] = useState('');
  const [ccRaw, setCcRaw] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [senderBrand, setSenderBrand] = useState<'grand_stage_exits' | 'washbizhub'>(
    'grand_stage_exits'
  );
  const [subject, setSubject] = useState('');
  const [personalNote, setPersonalNote] = useState('');
  const [ccSelf, setCcSelf] = useState(true);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentInfo, setSentInfo] = useState<{
    to: string;
    cc?: string[];
    messageId?: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const prefix = bovResult.isExample ? '[EXAMPLE] ' : '';
    setSubject(
      `${prefix}Broker Opinion of Value (BOV): ${propertyLabel} (${fmtUsd(bovResult.asIsLow)}–${fmtUsd(
        bovResult.asIsHigh
      )})`
    );
    setError(null);
    setSentInfo(null);
  }, [open, propertyLabel, bovResult.asIsLow, bovResult.asIsHigh, bovResult.isExample]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    setError(null);
    setSentInfo(null);

    const toList = parseEmailList(toRaw);
    if (toList.length === 0) {
      setError('Enter at least one destination email address.');
      return;
    }
    const invalidTo = toList.find((addr) => !SIMPLE_EMAIL_RE.test(addr));
    if (invalidTo) {
      setError(`"${invalidTo}" is not a valid email address.`);
      return;
    }
    if (toList.length > 10) {
      setError('Maximum 10 recipients per email dispatch.');
      return;
    }

    const ccList = parseEmailList(ccRaw);
    const invalidCc = ccList.find((addr) => !SIMPLE_EMAIL_RE.test(addr));
    if (invalidCc) {
      setError(`CC address "${invalidCc}" is not valid.`);
      return;
    }

    const token = await getUnifiedAuthToken();
    if (!token) {
      setError('Sign in with your Grand Stage Exits OTP account to send BOV emails to any recipient.');
      return;
    }

    if (!bovResult.valuationReady) {
      setError(`Enter and confirm this store's required numbers (${bovResult.readiness.missingFields.join(', ')}) before emailing a BOV report.`);
      return;
    }

    setSending(true);
    try {
      const cm = bovResult.canonicalMarket;
      const rivalsNote =
        cm.competitorsWithin1_5Miles !== null
          ? `${cm.competitorsWithin1_5Miles} rivals (1.5 mi)`
          : 'Rivals pending scan';
      const sourceNote =
        cm.totalProvidersChecked > 0
          ? `${cm.liveProvidersCount}/${cm.totalProvidersChecked} sources live`
          : 'Baseline model';
      const resp = await fetch('/api/email/send-bov', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: toList,
          cc: ccList,
          recipientName: recipientName.trim(),
          subject: subject.trim(),
          personalNote: personalNote.trim(),
          senderBrand,
          ccSelf,
          bovSummary: {
            propertyAddress: bovResult.isExample ? `[EXAMPLE] ${propertyLabel}` : propertyLabel,
            asIsLow: bovResult.asIsLow,
            asIsTarget: bovResult.asIsTarget,
            asIsHigh: bovResult.asIsHigh,
            exitOptimizedTarget: bovResult.exitOptimizedTarget,
            impliedMultiple: bovResult.impliedMultiple,
            recastSde: bovResult.sdeBreakdown.normalizedSde,
            annualGross: bovInput.annualGrossRevenue,
            sbaStatus: bovResult.sbaBankabilityStatus,
            sbaScore: bovResult.sbaBankabilityScore,
            cleanbiGrade: cm.cleanbiGrade,
            cleanbiScore: cm.cleanbiScore,
            redFlags: bovResult.alerts.slice(0, 5).map((a) => `${a.title}: ${a.detail}`),
            topMoves: bovResult.exitRoadmap
              .slice(0, 3)
              .map((m) => `${m.title} (+${fmtUsd(m.estimatedEquityLift)}): ${m.actionPlan}`),
            verifiedSignalsSummary: `Mode: ${bovResult.underwritingModeLabel} · Confidence: ${bovResult.explainableConfidence.scorePct}% (${bovResult.explainableConfidence.tierLabel}) · Water Audit: ${bovResult.waterPhysicsAudit ? `${bovResult.waterPhysicsAudit.verifiedTurnsPerDay} TPD` : bovResult.waterAuditStatusLabel} · ${sourceNote} · ${rivalsNote} · Multiple Band ${cm.multipleBandLabel}${
              enrichment
                ? ` · Demand ${enrichment.signals.catchment.indexScore}/100 · Moat ${enrichment.signals.rivalPressure.indexScore}/100`
                : ''
            }${cm.sourceCoverageNote ? ` · ${cm.sourceCoverageNote}` : ''}${cm.sourceDisagreementNote ? ` · SPREAD FLAG: ${cm.sourceDisagreementNote}` : ''}`,
          },
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        log?: { to?: string; cc?: string[]; providerMessageId?: string };
      };

      if (!resp.ok || !data.ok) {
        setError(data.error || `Failed to send BOV email (HTTP ${resp.status}).`);
        return;
      }

      setSentInfo({
        to: data.log?.to || toList.join(', '),
        cc: data.log?.cc,
        messageId: data.log?.providerMessageId,
      });
    } catch {
      setError('Network error dispatching BOV email. Please try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-bov-modal-title"
      data-testid="send-bov-email-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040914]/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="w-full max-w-xl my-auto rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-[#0A1628]">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0A1628] text-white border-b-2 border-[#C8A661] flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661]">
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Send BOV Report to Any Recipient</span>
            </div>
            <h2 id="send-bov-modal-title" className="mt-1 text-lg font-extrabold text-white">
              Email Branded Valuation Summary
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close send BOV modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Live BOV Preview Strip */}
          {bovResult.isExample && (
            <div className="rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-2 text-xs text-amber-950 font-semibold">
              EXAMPLE STORE: This email contains illustrative sample figures ({bovResult.exampleLabel ?? 'Sample Store'}) — not a real owner&apos;s verified financials.
            </div>
          )}
          <div className="rounded-lg bg-[#0F172A] text-white p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs border border-slate-800">
            <div>
              <div className="text-[10px] font-mono uppercase text-slate-400">Property</div>
              <div className="font-bold truncate mt-0.5">{propertyLabel}</div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-slate-400">As-Is BOV Range</div>
              <div className="font-mono font-bold text-[#E5C989] mt-0.5 tabular-nums">
                {fmtUsd(bovResult.asIsLow)} – {fmtUsd(bovResult.asIsHigh)}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-[10px] font-mono uppercase text-slate-400">Exit-Optimized</div>
              <div className="font-mono font-bold text-emerald-300 mt-0.5 tabular-nums">
                {fmtUsd(bovResult.exitOptimizedTarget)} ({bovResult.impliedMultiple.toFixed(2)}x)
              </div>
            </div>
          </div>

          {/* Auth Gate Notice if Not Signed In */}
          {!canSend ? (
            <div className="rounded-xl bg-[#0A1628] text-white p-5 space-y-3 border border-[#C8A661]/40">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#C8A661] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <div className="text-sm font-extrabold">
                    Verified Grand Stage Exits Account Required
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Sign in with a 6-digit OTP code using{' '}
                    <span className="font-mono text-[#E5C989]">n.kremers@grandstageexits.com</span>,{' '}
                    <span className="font-mono text-emerald-300">c.kipp@grandstageexits.com</span>, or{' '}
                    <span className="font-mono text-emerald-300">info@grandstageexits.com</span> to
                    email formatted BOV reports directly to sellers, buyers, or lenders.
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="send-bov-signin-otp-btn"
                onClick={() =>
                  openAuthModal({
                    contextNote:
                      'Verify your Grand Stage Exits account with a 6-digit email OTP to send this BOV report to any recipient.',
                  })
                }
                className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>Sign In with Email OTP</span>
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSend(e)} className="space-y-4">
              {/* Authenticated Sender Badge */}
              <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>
                    Reply-To: <strong className="font-mono">{activeSenderEmail}</strong>
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold uppercase">
                  {activeSenderRole}
                </span>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              {sentInfo && (
                <div
                  role="status"
                  data-testid="send-bov-success"
                  className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 space-y-1"
                >
                  <div className="font-extrabold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                    <span>BOV Report Sent Successfully</span>
                  </div>
                  <div>
                    Delivered to: <strong className="font-mono">{sentInfo.to}</strong>
                    {sentInfo.cc?.length ? (
                      <span> (CC: {sentInfo.cc.join(', ')})</span>
                    ) : null}
                  </div>
                  {sentInfo.messageId && (
                    <div className="text-[11px] font-mono text-emerald-700">
                      Resend ID: {sentInfo.messageId}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="bov-send-to"
                    className="block text-xs font-bold text-[#0A1628] mb-1"
                  >
                    To Email Address(es) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="bov-send-to"
                    data-testid="bov-send-to-input"
                    type="text"
                    required
                    value={toRaw}
                    onChange={(e) => setToRaw(e.target.value)}
                    placeholder="owner@store.com, buyer@fund.com"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Send to any seller, buyer, SBA lender, or co-broker (separate multiple addresses with commas).
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="bov-send-name"
                    className="block text-xs font-bold text-[#0A1628] mb-1"
                  >
                    Recipient Name (optional)
                  </label>
                  <input
                    id="bov-send-name"
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Pat Alvarez"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="bov-send-cc"
                    className="block text-xs font-bold text-[#0A1628] mb-1"
                  >
                    CC Emails (optional)
                  </label>
                  <input
                    id="bov-send-cc"
                    type="text"
                    value={ccRaw}
                    onChange={(e) => setCcRaw(e.target.value)}
                    placeholder="c.kipp@grandstageexits.com"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="bov-send-subject"
                    className="block text-xs font-bold text-[#0A1628] mb-1"
                  >
                    Email Subject
                  </label>
                  <input
                    id="bov-send-subject"
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="bov-send-note"
                    className="block text-xs font-bold text-[#0A1628] mb-1"
                  >
                    Personal Broker Note (optional)
                  </label>
                  <textarea
                    id="bov-send-note"
                    rows={3}
                    value={personalNote}
                    onChange={(e) => setPersonalNote(e.target.value)}
                    placeholder="Following up on our call—here is the institutional BOV range and top pre-listing value-add moves for your store..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 p-1 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setSenderBrand('grand_stage_exits')}
                    className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                      senderBrand === 'grand_stage_exits'
                        ? 'bg-[#0A1628] text-[#E5C989]'
                        : 'text-slate-600 hover:text-[#0A1628]'
                    }`}
                  >
                    Grand Stage Exits
                  </button>
                  <button
                    type="button"
                    onClick={() => setSenderBrand('washbizhub')}
                    className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                      senderBrand === 'washbizhub'
                        ? 'bg-[#0A1628] text-[#E5C989]'
                        : 'text-slate-600 hover:text-[#0A1628]'
                    }`}
                  >
                    WashBizHub
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ccSelf}
                    onChange={(e) => setCcSelf(e.target.checked)}
                    className="rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                  />
                  <span>CC copy to {activeSenderEmail}</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  data-testid="bov-send-submit-btn"
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#C8A661]" aria-hidden="true" />
                  ) : (
                    <Mail className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  )}
                  <span>{sending ? 'Sending BOV Email...' : 'Send BOV Email Now'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
