import { useMemo, useState, type FormEvent } from 'react';
import { useFocusTrap } from '../../lib/useFocusTrap';
import {
  AlertCircle,
  CheckCircle2,
  FileSignature,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  buildMarketplaceNdaText,
  type MarketplaceListing,
} from '../../engines/marketplace-matching';
import {
  persistExecutedNda,
  saveLocalNdaUnlock,
  type StoredNdaUnlock,
} from '../../lib/marketplace-firestore';

export interface NdaSignatureModalProps {
  listing: MarketplaceListing;
  defaultEmail?: string | null;
  onClose: () => void;
  onUnlocked: (unlock: StoredNdaUnlock) => void;
}

const BUYER_TYPES = [
  'Individual Buyer',
  'Multi-Store Operator',
  'Private Investor / Fund',
  'SBA Lender / Advisor',
] as const;

export default function NdaSignatureModal({
  listing,
  defaultEmail,
  onClose,
  onUnlocked,
}: NdaSignatureModalProps) {
  const [signerName, setSignerName] = useState('');
  const [signerEmail, setSignerEmail] = useState(defaultEmail || '');
  const [signerPhone, setSignerPhone] = useState('');
  const [buyerType, setBuyerType] = useState<(typeof BUYER_TYPES)[number]>('Individual Buyer');
  const [typedSignature, setTypedSignature] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [pofConfirmed, setPofConfirmed] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ndaPreviewText = useMemo(
    () =>
      buildMarketplaceNdaText({
        listingCodeName: listing.codeName,
        metroArea: listing.metroArea,
        signerName,
        buyerType,
        executedDateIso: new Date().toISOString(),
      }),
    [listing.codeName, listing.metroArea, signerName, buyerType]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = signerName.trim();
    const cleanEmail = signerEmail.trim();
    const cleanPhone = signerPhone.trim();
    const cleanSig = typedSignature.trim();

    if (cleanName.length < 2) {
      setErrorMsg('Enter your full legal name to execute the Mutual NDA.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Enter a valid email address to receive your executed NDA copy.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 7) {
      setErrorMsg('Enter a direct phone number for broker walkthrough verification.');
      return;
    }
    if (cleanSig.length < 2) {
      setErrorMsg('Type your electronic signature to bind this Mutual NDA.');
      return;
    }
    if (!agreed) {
      setErrorMsg('You must confirm the Confidentiality & 24-Month Non-Circumvention terms.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/marketplace/nda-signed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: listing.id,
          listingCodeName: listing.codeName,
          metroArea: listing.metroArea,
          signerName: cleanName,
          signerEmail: cleanEmail,
          signerPhone: cleanPhone,
          buyerType,
          typedSignature: cleanSig,
          agreedToNonCircumvention: true,
          liquidCapitalConfirmed: pofConfirmed,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        ndaReceiptId?: string;
        signatureHash?: string;
        signedAtIso?: string;
        error?: string;
      };

      if (!resp.ok || !data.ok || !data.ndaReceiptId || !data.signatureHash) {
        throw new Error(data.error || 'Could not record Mutual NDA execution.');
      }

      // Persist audit trail in Firestore (non-blocking if guest hits transient offline state)
      try {
        await persistExecutedNda({
          listingId: listing.id,
          listingCodeName: listing.codeName,
          signerName: cleanName,
          signerEmail: cleanEmail,
          signerPhone: cleanPhone,
          buyerType,
          typedSignature: cleanSig,
          liquidCapitalConfirmed: pofConfirmed,
          ndaReceiptId: data.ndaReceiptId,
          signatureHash: data.signatureHash,
        });
      } catch (fsErr) {
        console.warn('[Marketplace NDA] Firestore audit write warning:', fsErr);
      }

      const unlockRecord: StoredNdaUnlock = {
        listingId: listing.id,
        ndaReceiptId: data.ndaReceiptId,
        signatureHash: data.signatureHash,
        signerName: cleanName,
        signerEmail: cleanEmail,
        signedAtIso: data.signedAtIso || new Date().toISOString(),
      };
      saveLocalNdaUnlock(unlockRecord);
      onUnlocked(unlockRecord);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to complete Mutual NDA right now.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const dialogRef = useFocusTrap<HTMLDivElement>(true, onClose);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="nda-modal-title"
      data-testid="marketplace-nda-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#040914]/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative w-full max-w-2xl bg-white text-slate-900 rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Top Industrial Header */}
        <div className="bg-[#0A1628] text-white px-6 py-5 border-b border-slate-800 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.16em] text-[#C8A661]">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Instant Electronic Mutual NDA</span>
            </div>
            <h2
              id="nda-modal-title"
              className="text-xl font-bold tracking-tight text-white [text-wrap:balance]"
            >
              Unlock Confidential Vault — {listing.codeName}
            </h2>
            <p className="text-xs text-slate-300">
              {listing.metroArea} · Reveals exact street address, 24-month P&amp;L notes, lease
              abstract &amp; equipment serial manifest
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Mutual NDA modal"
            className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white hover:border-[#C8A661] flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Scrollable Agreement Document */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Mutual Non-Disclosure &amp; Non-Circumvention Agreement</span>
              <span className="font-mono text-[11px] text-slate-500">24-Month Protection</span>
            </div>
            <pre className="h-44 overflow-y-auto rounded-lg bg-[#F8FAFC] border border-slate-200 p-4 text-[12px] leading-relaxed text-slate-700 whitespace-pre-wrap font-sans">
              {ndaPreviewText}
            </pre>
          </div>

          {/* Signer Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">Full Legal Name *</span>
              <input
                type="text"
                required
                data-testid="nda-signer-name"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder="Jordan Ellis"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661] focus:border-[#0A1628]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">Buyer Profile *</span>
              <select
                value={buyerType}
                onChange={(e) => setBuyerType(e.target.value as (typeof BUYER_TYPES)[number])}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661] focus:border-[#0A1628]"
              >
                {BUYER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">Email for Executed Copy *</span>
              <input
                type="email"
                required
                data-testid="nda-signer-email"
                value={signerEmail}
                onChange={(e) => setSignerEmail(e.target.value)}
                placeholder="jordan@company.com"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661] focus:border-[#0A1628]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">Direct Phone *</span>
              <input
                type="tel"
                required
                data-testid="nda-signer-phone"
                value={signerPhone}
                onChange={(e) => setSignerPhone(e.target.value)}
                placeholder="(555) 234-5678"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661] focus:border-[#0A1628]"
              />
            </label>
          </div>

          {/* Typed Electronic Signature */}
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <FileSignature className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                <span>Electronic Signature (Type Your Full Name) *</span>
              </span>
              <input
                type="text"
                required
                data-testid="nda-typed-signature"
                value={typedSignature}
                onChange={(e) => setTypedSignature(e.target.value)}
                placeholder="Type full legal name as e-signature"
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white font-serif italic text-base text-[#0A1628] placeholder:font-sans placeholder:not-italic placeholder:text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </label>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="nda-agree-checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span className="text-xs leading-relaxed text-slate-700">
                  I agree to the Mutual Non-Disclosure &amp; 24-Month Non-Circumvention Agreement
                  above and will not contact store staff, customers, or the landlord without
                  WashBizHub written consent.
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pofConfirmed}
                  onChange={(e) => setPofConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span className="text-xs leading-relaxed text-slate-600">
                  I confirm I have access to acquisition equity or SBA financing capacity to
                  pursue this opportunity seriously.
                </span>
              </label>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Action Footer with Tactile Shaded Buttons */}
          <div className="pt-2 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="nda-submit-button"
              className="h-11 px-6 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] hover:from-[#DEC17D] hover:to-[#C49D51] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-[0_1px_2px_rgba(10,22,40,0.28),inset_0_1px_0_rgba(255,255,255,0.45)] active:translate-y-[0.5px] disabled:opacity-60 transition-all"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Recording Mutual NDA...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>Execute NDA &amp; Unlock Vault</span>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
