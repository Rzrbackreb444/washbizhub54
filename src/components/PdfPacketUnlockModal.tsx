import { ArrowRight, Check, Coins, FileDown, FileText, Lock, Sparkles, X } from 'lucide-react';
import { BrandedPrice } from './BrandedPrice';
import { useFocusTrap } from '../lib/useFocusTrap';

export interface PdfPacketUnlockModalProps {
  open: boolean;
  onClose: () => void;
  propertyAddress?: string | null;
  onChooseCreditPack: () => void;
  onChooseAcquisitionMemo: () => void;
  onChooseProPlan: () => void;
}

export default function PdfPacketUnlockModal({
  open,
  onClose,
  propertyAddress,
  onChooseCreditPack,
  onChooseAcquisitionMemo,
  onChooseProPlan,
}: PdfPacketUnlockModalProps) {
  // Focus trap + Escape-to-close + focus restore (shared a11y hook;
  // replaces this modal's previous Escape-only listener).
  const dialogRef = useFocusTrap<HTMLDivElement>(open, onClose);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-unlock-modal-title"
      data-testid="pdf-packet-unlock-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-[#040914]/80 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl bg-[#0A1628] border border-[#C8A661]/45 text-white shadow-2xl outline-none"
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 sticky top-0 bg-[#0A1628] z-10">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Unlock 3-Page Lender-Ready Underwriting PDF</span>
            </div>
            <h2 id="pdf-unlock-modal-title" className="text-lg sm:text-xl font-extrabold text-white">
              Download Branded Deal Packet for Bank &amp; Seller Negotiations
            </h2>
            {propertyAddress && (
              <p className="text-xs text-slate-300 truncate">
                Subject: <strong className="text-white">{propertyAddress}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PDF unlock modal"
            className="min-h-[38px] min-w-[38px] rounded-md border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* What's Inside the 3-Page PDF */}
          <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-2">
            <div className="text-xs font-bold text-[#2BB5B2] flex items-center gap-1.5">
              <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Included in Your Instant 3-Page Branded PDF Export:</span>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-300">
              <li className="flex items-start gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#C8A661] mt-0.5 shrink-0" aria-hidden="true" />
                <span>Page 1: Executive Summary, CLEANBI™ Scorecard &amp; Offer Ladder</span>
              </li>
              <li className="flex items-start gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#C8A661] mt-0.5 shrink-0" aria-hidden="true" />
                <span>Page 2: Census Demographics, EIA Tariffs, Water Audit &amp; Rivals</span>
              </li>
              <li className="flex items-start gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#C8A661] mt-0.5 shrink-0" aria-hidden="true" />
                <span>Page 3: SBA 7(a) 1.25x DSCR, Cash to Close &amp; 45-Pt Checklist</span>
              </li>
            </ul>
          </div>

          {/* 3 Clear Unlock Options.
              Monetization clarity: exactly ONE visually primary action. The
              context here is a single property's packet, so the Acquisition
              Memo — the only option scoped to THIS deal — is the recommended
              primary. The credit pack (future runs) and Pro (subscription)
              stay available as secondary options; all three keep their
              existing handoff into their own checkout modal. */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Option 1: Credit Pack $49 (secondary) */}
            <div className="rounded-lg bg-[#0F172A] border border-slate-700 p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#2BB5B2] uppercase">
                  <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>One-Time Pack</span>
                </div>
                <div className="text-base font-extrabold text-white">5-Grade Credit Pack</div>
                <div className="text-2xl font-extrabold font-mono text-[#E5C989] tabular-nums">
                  <BrandedPrice>$49</BrandedPrice>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  5 full CLEANBI™ address + competitor runs with instant 1-Click PDF exports. Credits never expire.
                </p>
              </div>
              <button
                type="button"
                data-testid="pdf-unlock-credit-pack-btn"
                onClick={() => {
                  onClose();
                  onChooseCreditPack();
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-600 bg-transparent hover:bg-white/10 text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Buy 5-Grade Pack</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Option 2: Acquisition Memo $129 (RECOMMENDED primary — scoped to this deal) */}
            <div
              data-testid="pdf-unlock-recommended-option"
              className="rounded-lg bg-[#132542] border-2 border-[#C8A661] p-4 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#C8A661] uppercase">
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Single Deal · Recommended for this deal</span>
                </div>
                <div className="text-base font-extrabold text-white">Acquisition Memo</div>
                <div className="text-2xl font-extrabold font-mono text-[#E5C989] tabular-nums">
                  <BrandedPrice>$129</BrandedPrice>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Complete pre-LOI buyer dossier, water-bill audit breakdown, and lender-ready PDF export for this deal.
                </p>
              </div>
              <button
                type="button"
                data-testid="pdf-unlock-memo-btn"
                onClick={() => {
                  onClose();
                  onChooseAcquisitionMemo();
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Order Memo ($129)</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Option 3: Pro $149/mo (secondary — a subscription is a bigger
                commitment than this one packet unlock) */}
            <div className="rounded-lg bg-[#0F172A] border border-slate-700 p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#E5C989] uppercase">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Subscription</span>
                </div>
                <div className="text-base font-extrabold text-white">WashBizHub Pro</div>
                <div className="text-2xl font-extrabold font-mono text-[#E5C989] tabular-nums">
                  <BrandedPrice>
                    $149<span className="text-xs font-sans font-normal text-slate-300">/mo</span>
                  </BrandedPrice>
                </div>
                <p className="text-[11px] text-slate-200 leading-relaxed">
                  Unlimited CLEANBI™ grades, full Deal Simulator Pro ($3.5M), EBITDA mode, and unlimited PDF packets.
                </p>
              </div>
              <button
                type="button"
                data-testid="pdf-unlock-pro-btn"
                onClick={() => {
                  onClose();
                  onChooseProPlan();
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-600 bg-transparent hover:bg-white/10 text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Unlock Pro ($149/mo)</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
