import { useState } from 'react';
import {
  ChevronDown,
  ExternalLink,
  Play,
  ShieldCheck,
  Video,
} from 'lucide-react';
import {
  GSE_CONTACT,
  GSE_CRM_INTAKE_URL,
  GSE_VALUE_FLYER_IMAGE,
  MUSE_WALKTHROUGH_PREVIEW_IMAGE,
  MUSE_WALKTHROUGH_URL,
} from '../config/grand-stage-exits';

export interface NickWalkthroughPlayerCardProps {
  variant?: 'dark' | 'light';
  /** When true, wraps the 16:9 player inside a clean collapsible drawer (used on /laundromat-valuation-calculator). */
  collapsibleDrawer?: boolean;
  defaultOpen?: boolean;
  crmIntakeUrl?: string;
}

const WALKTHROUGH_CHAPTERS = [
  {
    step: '01',
    title: 'Real 2026 Multiples & CLEANBI™ Triangulation',
    detail: 'How SBA lenders reconcile reported SDE, utility ratios, and local comps.',
  },
  {
    step: '02',
    title: 'Protecting Your Exit Price Before Listing',
    detail: 'The 10-year lease rule, add-back ledger, and zero-leak buyer screening.',
  },
  {
    step: '03',
    title: 'Buyer Underwriting & Confidential Intake',
    detail: 'How Grand Stage Exits matches established stores to funded buyers.',
  },
] as const;

export default function NickWalkthroughPlayerCard({
  variant = 'dark',
  collapsibleDrawer = false,
  defaultOpen = false,
  crmIntakeUrl = GSE_CRM_INTAKE_URL,
}: NickWalkthroughPlayerCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [previewFailed, setPreviewFailed] = useState(false);
  const isDark = variant === 'dark';

  const playerContent = (
    <div className="space-y-4">
      {/* Responsive 16:9 Muse.ai Walkthrough Player Card */}
      <a
        href={MUSE_WALKTHROUGH_URL}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="nick-muse-walkthrough-player"
        aria-label="Watch Nick Kremers' 2-Minute Laundromat Valuation and Buyer Underwriting Walkthrough on Muse.ai"
        className={`group relative block w-full aspect-video rounded-xl overflow-hidden border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
          isDark
            ? 'border-[#C59B5F]/55 bg-[#081121] hover:border-[#E5C989]'
            : 'border-slate-300 bg-[#0A1628] hover:border-[#C8A661]'
        }`}
      >
        <img
          src={previewFailed ? GSE_VALUE_FLYER_IMAGE : MUSE_WALKTHROUGH_PREVIEW_IMAGE}
          alt="Nick Kremers Laundromat Valuation & Buyer Underwriting Walkthrough preview"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setPreviewFailed(true)}
          className="w-full h-full object-cover object-center opacity-50 group-hover:opacity-65 group-hover:scale-[1.02] transition-all duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A1628] via-[#0A1628]/55 to-[#0A1628]/35" />

        {/* Top Bar */}
        <div className="absolute top-3 left-3 right-3 sm:top-4 sm:left-4 sm:right-4 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0A1628]/85 border border-[#C8A661]/55 text-[11px] font-bold text-[#E5C989] backdrop-blur-xs">
            <Video className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            <span>Muse.ai Interactive Walkthrough · 2 Min</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 border border-white/20 text-[11px] font-semibold text-white backdrop-blur-xs">
            <span>Open Player</span>
            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
          </span>
        </div>

        {/* Center Play Action */}
        <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
          <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#C8A661] group-hover:bg-[#d8b873] text-[#0A1628] flex items-center justify-center shadow-2xl ring-8 ring-[#C8A661]/25 group-hover:scale-105 transition-transform">
            <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current ml-1" aria-hidden="true" />
          </span>
          <span className="mt-4 text-sm sm:text-lg font-extrabold text-white tracking-tight max-w-lg drop-shadow">
            Watch Nick Kremers Explain Laundromat Valuation &amp; Buyer Underwriting
          </span>
          <span className="mt-1 text-xs text-slate-200 max-w-md hidden sm:block">
            See how Grand Stage Exits verifies SDE, lease runway, and buyer proof-of-funds before you ever go to market.
          </span>
        </div>

        {/* Bottom Attribution Strip */}
        <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-200">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            <span>
              {GSE_CONTACT.brokerName} · Grand Stage Exits
            </span>
          </span>
          <span className="font-mono text-[#E5C989] tabular-nums">
            {GSE_CONTACT.deskPhoneDisplay} · {GSE_CONTACT.tagline}
          </span>
        </div>
      </a>

      {/* 3-Point Walkthrough Chapter Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {WALKTHROUGH_CHAPTERS.map((chapter) => (
          <div
            key={chapter.step}
            className={`rounded-lg border px-3.5 py-2.5 ${
              isDark
                ? 'bg-[#081121] border-slate-700/80'
                : 'bg-[#F8FAFC] border-slate-200'
            }`}
          >
            <div className="text-[11px] font-mono font-bold text-[#C8A661]">
              Chapter {chapter.step}
            </div>
            <div
              className={`text-xs font-extrabold mt-0.5 ${
                isDark ? 'text-white' : 'text-[#0A1628]'
              }`}
            >
              {chapter.title}
            </div>
            <p
              className={`text-[11px] leading-snug mt-0.5 ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {chapter.detail}
            </p>
          </div>
        ))}
      </div>

      {/* Footer Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <a
          href={MUSE_WALKTHROUGH_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`min-h-[38px] px-4 py-2 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            isDark
              ? 'bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628]'
              : 'bg-[#0A1628] hover:bg-[#1B365D] text-white'
          }`}
        >
          <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
          <span>Launch Muse.ai Walkthrough</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </a>

        <a
          href={crmIntakeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`text-xs font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
            isDark
              ? 'text-[#E5C989] hover:text-white'
              : 'text-[#1D3461] hover:text-[#0A1628] underline underline-offset-4'
          }`}
        >
          <span>Start Official Grand Stage Exits Seller Intake →</span>
        </a>
      </div>
    </div>
  );

  if (collapsibleDrawer) {
    return (
      <div
        data-testid="bov-walkthrough-drawer"
        className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
      >
        <button
          type="button"
          data-testid="bov-walkthrough-drawer-toggle"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="w-full px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
        >
          <div className="flex items-start sm:items-center gap-2.5 flex-1 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#0A1628] text-[#C8A661] flex items-center justify-center shrink-0">
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-sm font-extrabold text-[#0A1628] leading-snug">
                Watch Nick&rsquo;s 2-Minute Valuation Walkthrough
              </div>
              <div className="text-xs text-slate-600 leading-snug mt-0.5">
                See how buyers &amp; SBA lenders underwrite your laundromat before listing · Muse.ai
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1D3461] whitespace-nowrap shrink-0">
            <span>{open ? 'Close Video' : 'Watch Walkthrough'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </span>
        </button>

        {open && (
          <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100">
            {playerContent}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border p-5 sm:p-6 space-y-4 ${
        isDark
          ? 'bg-[#0F1E36] border-[#C59B5F]/45 text-white shadow-xl'
          : 'bg-white border-slate-200 text-[#0A1628] shadow-sm'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div
            className={`text-[11px] font-bold uppercase tracking-wider ${
              isDark ? 'text-[#C59B5F]' : 'text-[#9E7C38]'
            }`}
          >
            Broker Video Briefing · Nick Kremers
          </div>
          <h3
            className={`text-lg sm:text-xl font-extrabold tracking-tight mt-0.5 ${
              isDark ? 'text-white' : 'text-[#0A1628]'
            }`}
          >
            2-Minute Laundromat Valuation &amp; Buyer Underwriting Walkthrough
          </h3>
        </div>
        <span
          className={`text-xs font-mono tabular-nums ${
            isDark ? 'text-slate-300' : 'text-slate-500'
          }`}
        >
          Grand Stage Exits · Confidential
        </span>
      </div>

      {playerContent}
    </div>
  );
}
