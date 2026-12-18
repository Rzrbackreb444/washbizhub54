import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Loader2,
  Mail,
  Megaphone,
  Minus,
  Pin,
  Plus,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import { OPERATOR_NAME, SUPPORT_EMAIL } from '../config/brand-constants';
import {
  ADVERTISE_AEO_FAQS,
  SPONSOR_CATEGORIES,
  SPONSORSHIP_CREATIVE_SPECS,
  SPONSORSHIP_GUIDELINES,
  SPONSORSHIP_NETWORK_GROUPS,
  SPONSORSHIP_PLACEMENTS,
  SPONSORSHIP_TERM_DISCOUNTS,
  SPONSORSHIP_TOTAL_MEMBERS_LABEL,
  calculateSponsorshipQuote,
  formatSponsorshipProposalText,
  type SponsorCategory,
  type SponsorshipNetworkScope,
  type SponsorshipPlacementSpec,
  type SponsorshipQuoteInput,
  type SponsorshipTermMonths,
} from '../config/sponsorship-packages';
import {
  SPONSORSHIP_START_WINDOWS,
  sponsorshipInquirySchema,
  type SponsorshipStartWindow,
} from '../../shared/schemas/sponsorshipInquiry';

export interface AdvertisePageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

const TERM_OPTIONS: readonly SponsorshipTermMonths[] = [1, 3, 6, 12];

function fmtUsd(amount: number): string {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

export default function AdvertisePage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: AdvertisePageProps) {
  const builderRef = useRef<HTMLElement | null>(null);
  const bookingRef = useRef<HTMLElement | null>(null);

  // Interactive Campaign Builder state (defaults to recommended Full-Network Takeover Bundle)
  const [mode, setMode] = useState<'bundle' | 'custom'>('bundle');
  const [networkScope, setNetworkScope] = useState<SponsorshipNetworkScope>('full_network_117k');
  const [includeCoverTakeover, setIncludeCoverTakeover] = useState<boolean>(true);
  const [sponsoredPostsPerMonth, setSponsoredPostsPerMonth] = useState<number>(4);
  const [pinnedPostsPerMonth, setPinnedPostsPerMonth] = useState<number>(1);
  const [includeVideoSpotlight, setIncludeVideoSpotlight] = useState<boolean>(false);
  const [includeCategoryExclusivity, setIncludeCategoryExclusivity] = useState<boolean>(false);
  const [termMonths, setTermMonths] = useState<SponsorshipTermMonths>(3);

  const [copiedProposal, setCopiedProposal] = useState<boolean>(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  // Booking form state
  const [companyName, setCompanyName] = useState<string>('');
  const [contactName, setContactName] = useState<string>('');
  const [email, setEmail] = useState<string>(userEmail ?? '');
  const [phone, setPhone] = useState<string>('');
  const [websiteUrl, setWebsiteUrl] = useState<string>('');
  const [category, setCategory] = useState<SponsorCategory>(SPONSOR_CATEGORIES[0]);
  const [targetStartWindow, setTargetStartWindow] = useState<SponsorshipStartWindow>(
    SPONSORSHIP_START_WINDOWS[1]
  );
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    inquiryId: string;
    message: string;
  } | null>(null);

  const quoteInput: SponsorshipQuoteInput = useMemo(
    () => ({
      mode,
      networkScope,
      includeCoverTakeover,
      sponsoredPostsPerMonth,
      pinnedPostsPerMonth,
      includeVideoSpotlight,
      includeCategoryExclusivity,
      termMonths,
    }),
    [
      mode,
      networkScope,
      includeCoverTakeover,
      sponsoredPostsPerMonth,
      pinnedPostsPerMonth,
      includeVideoSpotlight,
      includeCategoryExclusivity,
      termMonths,
    ]
  );

  const quote = useMemo(() => calculateSponsorshipQuote(quoteInput), [quoteInput]);

  const packageSummaryText = useMemo(() => {
    if (quote.lineItems.length === 0) {
      return 'Custom sponsorship inquiry — please send open calendar availability.';
    }
    const items = quote.lineItems
      .map((item) => `${item.label} (${fmtUsd(item.monthlyUsd)}/mo)`)
      .join(' + ');
    return `${quote.networkLabel} | ${SPONSORSHIP_TERM_DISCOUNTS[quote.termMonths].label}: ${items}`;
  }, [quote]);

  function scrollToSection(ref: { current: HTMLElement | null }) {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function applyPlacementPreset(placement: SponsorshipPlacementSpec) {
    if (placement.id === 'full-takeover-bundle') {
      setMode('bundle');
      setNetworkScope('full_network_117k');
      setIncludeVideoSpotlight(false);
      setIncludeCategoryExclusivity(false);
      setTermMonths(3);
    } else if (placement.id === 'category-exclusivity') {
      setIncludeCategoryExclusivity(true);
    } else {
      setMode('custom');
      setIncludeCoverTakeover(placement.id === 'cover-takeover');
      setSponsoredPostsPerMonth(
        placement.id === 'single-post' ? 1 : placement.id === 'monthly-4pack' ? 4 : 0
      );
      setPinnedPostsPerMonth(placement.id === 'pinned-post' ? 1 : 0);
      setIncludeVideoSpotlight(placement.id === 'video-spotlight');
      setIncludeCategoryExclusivity(false);
      setTermMonths(1);
    }
    scrollToSection(builderRef);
  }

  async function handleCopyProposal() {
    setCopyError(null);
    const text = formatSponsorshipProposalText(quote);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopiedProposal(true);
      window.setTimeout(() => setCopiedProposal(false), 2200);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) throw new Error('Copy rejected');
        setCopiedProposal(true);
        window.setTimeout(() => setCopiedProposal(false), 2200);
      } catch {
        setCopyError(`Clipboard blocked. Email ${SUPPORT_EMAIL} to request a PDF quote.`);
      }
    }
  }

  async function handleSubmitInquiry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const normalizedWebsite = websiteUrl.trim()
      ? /^https?:\/\//i.test(websiteUrl.trim())
        ? websiteUrl.trim()
        : `https://${websiteUrl.trim()}`
      : '';

    const payload = {
      companyName,
      contactName,
      email,
      phone,
      websiteUrl: normalizedWebsite,
      category,
      networkScope: quote.networkScope,
      termMonths: quote.termMonths,
      estimatedMonthlyUsd: quote.monthlyNetUsd,
      estimatedContractTotalUsd: quote.contractTotalUsd,
      packageSummary: packageSummaryText,
      targetStartWindow,
      notes,
    };

    const validated = sponsorshipInquirySchema.safeParse(payload);
    if (!validated.success) {
      setSubmitError(
        validated.error.issues[0]?.message || 'Please complete all required booking fields.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/sponsorship/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validated.data),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        inquiryId?: string;
        message?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setSubmitError(
          data.error ||
            `Could not submit your sponsorship request right now. Email ${SUPPORT_EMAIL} directly.`
        );
        return;
      }
      setSubmittedReceipt({
        inquiryId: data.inquiryId || 'logged',
        message:
          data.message ||
          'Sponsorship inquiry received. Expect calendar availability within 1 business day.',
      });
      setNotes('');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : `Network error submitting sponsorship request. Email ${SUPPORT_EMAIL}.`
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#07101F] text-slate-100">
      <Header
        activePath="/advertise"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1">
        {/* 01. Hero & Verified Facebook Community Reach */}
        <section className="border-b border-[#1E3354] bg-[#0A1628]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
              <div className="lg:col-span-8 space-y-5">
                <p className="text-xs font-semibold tracking-wider uppercase text-[#C8A661]">
                  WashBizHub Media Kit · 2026 Facebook Group Sponsorships
                </p>
                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08] text-balance">
                  Advertise to 117,000+ Laundromat Owners, Buyers &amp; Operators
                </h1>
                <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
                  Put your equipment line, payment hardware, SBA lending program, or commercial
                  laundry service directly in front of the largest dedicated laundromat Facebook
                  community—with group cover image takeovers, pinned featured posts, and category
                  exclusivity.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => scrollToSection(builderRef)}
                    className="min-h-[44px] px-5 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#d6b672] text-[#0A1628] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
                  >
                    <span>Build Your Campaign Quote</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection(bookingRef)}
                    className="min-h-[44px] px-5 py-2.5 rounded-md border border-[#2B4369] bg-[#0D1B30] hover:border-[#C8A661] text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
                  >
                    <Calendar className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                    <span>Reserve Calendar Dates</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-4 border border-[#1E3354] rounded-lg bg-[#0D1B30] p-6 space-y-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#2BB5B2]">
                  Verified Community Footprint
                </div>
                <div className="grid grid-cols-2 gap-4 pt-1 border-t border-[#1E3354]">
                  <div>
                    <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-white">
                      {SPONSORSHIP_TOTAL_MEMBERS_LABEL}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">Combined Group Members</div>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#C8A661]">
                      84,000+
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">Flagship Group Reach</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold font-mono tabular-nums text-white">1 / mo</div>
                    <div className="text-xs text-slate-400 mt-0.5">Cover Takeover Cap</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold font-mono tabular-nums text-white">24 hrs</div>
                    <div className="text-xs text-slate-400 mt-0.5">Creative Review SLA</div>
                  </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed border-t border-[#1E3354] pt-3">
                  Direct booking with {OPERATOR_NAME} · No agency markups · FTC &amp; Meta
                  disclosure compliant.
                </p>
              </div>
            </div>

            {/* 3 Verified Facebook Group Properties */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {SPONSORSHIP_NETWORK_GROUPS.map((group, idx) => (
                <article
                  key={group.url}
                  className="rounded-lg border border-[#1E3354] bg-[#0D1B30] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span className="font-mono text-[#C8A661] font-semibold">
                        0{idx + 1}. Facebook Group
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#2BB5B2]">
                        {group.memberCountLabel}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-white leading-snug">{group.name}</h2>
                    <p className="text-xs text-slate-300 leading-relaxed">{group.audienceFocus}</p>
                    <p className="text-xs text-slate-400 leading-relaxed pt-1 border-t border-[#1E3354]/80">
                      <span className="font-semibold text-slate-300">Best fit:</span>{' '}
                      {group.idealAdvertisers}
                    </p>
                  </div>
                  <a
                    href={group.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8A661] hover:text-white transition-colors"
                  >
                    <span>Inspect Live Facebook Group</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 02. Recommended Rate Card & Placement Catalog */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1E3354] pb-6">
            <div className="space-y-2 max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#2BB5B2]">
                01. Official 2026 Rate Card
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                Recommended Placement Pricing &amp; Deliverables
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Transparent B2B commercial laundry rates priced for high-intent store owners, SBA
                buyers, and equipment decision-makers. Book single placements or bundle all 3 groups
                with multi-month partner discounts up to 20% off.
              </p>
            </div>
            <div className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
              Quarterly −10% · 6-Month −15% · Annual −20%
            </div>
          </div>

          {/* Marquee Highlight: Full-Network Takeover Bundle */}
          {(() => {
            const bundle = SPONSORSHIP_PLACEMENTS.find((p) => p.id === 'full-takeover-bundle');
            if (!bundle) return null;
            return (
              <div className="rounded-lg border border-[#C8A661]/60 bg-[#0D1B30] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-8 space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
                    Recommended Flagship Package · {bundle.inventoryLimit}
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold text-white">{bundle.name}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{bundle.summary}</p>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-xs text-slate-200">
                    {bundle.deliverables.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#2BB5B2] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#1E3354] pt-5 lg:pt-0 lg:pl-6 space-y-4">
                  <div>
                    <div className="text-xs text-slate-400">1-Month Standard Rate</div>
                    <div className="text-3xl font-extrabold font-mono tabular-nums text-white mt-0.5">
                      {fmtUsd(bundle.fullNetworkPriceUsd)}
                      <span className="text-sm font-normal text-slate-400">/mo</span>
                    </div>
                    <div className="text-xs text-[#2BB5B2] font-mono tabular-nums mt-1">
                      $4,050/mo Quarterly · $3,600/mo Annual
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyPlacementPreset(bundle)}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#d6b672] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                  >
                    <span>Configure Full-Network Bundle</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Complete Rate Card Table */}
          <div className="rounded-lg border border-[#1E3354] bg-[#0D1B30] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#0A1628] border-b border-[#1E3354] text-xs font-semibold text-slate-300">
                    <th className="py-3.5 px-5">Placement &amp; Format</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Cadence / Limit</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">Flagship (84k)</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">
                      Full Network (117k+)
                    </th>
                    <th className="py-3.5 px-5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E3354]">
                  {SPONSORSHIP_PLACEMENTS.map((placement) => (
                    <tr key={placement.id} className="hover:bg-[#11233D]/60 transition-colors">
                      <td className="py-4 px-5 align-top max-w-md">
                        <div className="font-bold text-white flex items-center gap-2">
                          <span>{placement.name}</span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                          {placement.summary}
                        </p>
                        <div className="text-[11px] text-slate-400 mt-1.5">
                          <span className="font-semibold text-slate-300">Best for:</span>{' '}
                          {placement.bestFor}
                        </div>
                      </td>
                      <td className="py-4 px-4 align-top whitespace-nowrap text-xs">
                        <div className="font-semibold text-slate-200">{placement.cadence}</div>
                        <div className="text-slate-400 mt-0.5">{placement.inventoryLimit}</div>
                      </td>
                      <td className="py-4 px-4 align-top text-right whitespace-nowrap font-mono tabular-nums font-bold text-slate-200">
                        {placement.id === 'full-takeover-bundle'
                          ? 'Network Only'
                          : placement.id === 'category-exclusivity'
                            ? `+${fmtUsd(placement.flagshipPriceUsd)}/mo`
                            : fmtUsd(placement.flagshipPriceUsd)}
                      </td>
                      <td className="py-4 px-4 align-top text-right whitespace-nowrap font-mono tabular-nums font-bold text-[#C8A661]">
                        {placement.id === 'category-exclusivity'
                          ? `+${fmtUsd(placement.fullNetworkPriceUsd)}/mo`
                          : fmtUsd(placement.fullNetworkPriceUsd)}
                      </td>
                      <td className="py-4 px-5 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => applyPlacementPreset(placement)}
                          className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#2B4369] bg-[#0A1628] hover:border-[#C8A661] text-xs font-semibold text-white transition-colors whitespace-nowrap"
                        >
                          Select in Builder
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 03. Interactive Campaign & Sponsorship Quote Builder */}
        <section
          ref={builderRef}
          id="campaign-builder"
          className="border-y border-[#1E3354] bg-[#0A1628]"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="space-y-2 max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
                02. Interactive Campaign &amp; Rate-Card Calculator
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                Build Your Sponsorship Package &amp; Instant Quote
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Combine Cover Image Takeovers, Sponsored Feed Posts, 7-Day Pinned Featured slots,
                Founder Video Spotlights, and Category Exclusivity. Copy a ready-to-send quote or
                lock your calendar dates directly below.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Controls */}
              <div className="lg:col-span-7 space-y-6">
                {/* Package Structure Mode */}
                <div className="rounded-lg border border-[#1E3354] bg-[#0D1B30] p-5 space-y-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    1. Choose Campaign Structure
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('bundle');
                        setNetworkScope('full_network_117k');
                      }}
                      className={`text-left p-4 rounded-md border transition-colors ${
                        mode === 'bundle'
                          ? 'border-[#C8A661] bg-[#132642]'
                          : 'border-[#1E3354] bg-[#0A1628] hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white">
                          Full-Network Takeover Bundle
                        </span>
                        <span className="text-xs font-mono font-bold text-[#C8A661] tabular-nums">
                          $4,500/mo
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                        30-day Cover across all 3 groups + 4 Sponsored Posts (2 pinned 7 days) +
                        site partner spotlight.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMode('custom')}
                      className={`text-left p-4 rounded-md border transition-colors ${
                        mode === 'custom'
                          ? 'border-[#C8A661] bg-[#132642]'
                          : 'border-[#1E3354] bg-[#0A1628] hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white">Custom A La Carte Mix</span>
                        <span className="text-xs font-mono font-semibold text-[#2BB5B2]">
                          Flexible
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                        Pick Flagship 84k or Full 3-Group Network and choose exact Cover, Feed Post,
                        and Pinned quantities.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Network Scope (for custom mode) */}
                {mode === 'custom' && (
                  <div className="rounded-lg border border-[#1E3354] bg-[#0D1B30] p-5 space-y-4">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      2. Audience Network Scope
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setNetworkScope('flagship_84k')}
                        className={`text-left p-3.5 rounded-md border transition-colors ${
                          networkScope === 'flagship_84k'
                            ? 'border-[#2BB5B2] bg-[#132642]'
                            : 'border-[#1E3354] bg-[#0A1628] hover:border-slate-500'
                        }`}
                      >
                        <div className="text-sm font-bold text-white">Flagship Group Only</div>
                        <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                          84,000+ Members · Laundromats For Sale
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setNetworkScope('full_network_117k')}
                        className={`text-left p-3.5 rounded-md border transition-colors ${
                          networkScope === 'full_network_117k'
                            ? 'border-[#2BB5B2] bg-[#132642]'
                            : 'border-[#1E3354] bg-[#0A1628] hover:border-slate-500'
                        }`}
                      >
                        <div className="text-sm font-bold text-white">Full 3-Group Network</div>
                        <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                          117,000+ Members · All 3 WashBizHub Groups
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {/* Placements & Add-Ons */}
                <div className="rounded-lg border border-[#1E3354] bg-[#0D1B30] p-5 space-y-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    {mode === 'custom'
                      ? '3. Select Placements & Add-Ons'
                      : '2. Optional High-Impact Add-Ons'}
                  </div>

                  {mode === 'custom' && (
                    <div className="space-y-3">
                      {/* Cover Image Toggle */}
                      <label className="flex items-start justify-between gap-4 p-3.5 rounded-md border border-[#1E3354] bg-[#0A1628] cursor-pointer hover:border-slate-500 transition-colors">
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={includeCoverTakeover}
                            onChange={(e) => setIncludeCoverTakeover(e.target.checked)}
                            className="mt-1 h-4 w-4 accent-[#C8A661]"
                          />
                          <div>
                            <div className="text-sm font-bold text-white flex items-center gap-2">
                              <ImageIcon
                                className="w-4 h-4 text-[#C8A661] shrink-0"
                                aria-hidden="true"
                              />
                              <span>30-Day Group Cover Image Takeover</span>
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              1640 × 856 px top billboard + clickable UTM offer link in caption.
                            </div>
                          </div>
                        </div>
                        <span className="text-sm font-mono font-bold tabular-nums text-[#C8A661] whitespace-nowrap">
                          {networkScope === 'full_network_117k' ? '$3,500' : '$2,500'}/mo
                        </span>
                      </label>

                      {/* Sponsored Feed Posts Stepper */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-md border border-[#1E3354] bg-[#0A1628]">
                        <div>
                          <div className="text-sm font-bold text-white flex items-center gap-2">
                            <Megaphone
                              className="w-4 h-4 text-[#2BB5B2] shrink-0"
                              aria-hidden="true"
                            />
                            <span>Sponsored Feed Posts (Per Month)</span>
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {networkScope === 'full_network_117k'
                              ? '$695/post · 4-Pack auto-discounts to $2,250/mo'
                              : '$495/post · 4-Pack auto-discounts to $1,650/mo'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            aria-label="Decrease sponsored posts"
                            onClick={() => setSponsoredPostsPerMonth((n) => Math.max(0, n - 1))}
                            className="w-9 h-9 rounded border border-[#2B4369] bg-[#0D1B30] hover:border-[#C8A661] text-white inline-flex items-center justify-center"
                          >
                            <Minus className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <span className="w-10 text-center font-mono tabular-nums font-bold text-white text-sm">
                            {sponsoredPostsPerMonth}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase sponsored posts"
                            onClick={() => setSponsoredPostsPerMonth((n) => Math.min(8, n + 1))}
                            className="w-9 h-9 rounded border border-[#2B4369] bg-[#0D1B30] hover:border-[#C8A661] text-white inline-flex items-center justify-center"
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {/* Pinned / Featured Posts Stepper */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-md border border-[#1E3354] bg-[#0A1628]">
                        <div>
                          <div className="text-sm font-bold text-white flex items-center gap-2">
                            <Pin className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                            <span>7-Day Pinned / Featured Posts (Per Month)</span>
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {networkScope === 'full_network_117k'
                              ? '$1,250/week · Locked at the top Featured slot for 7 days'
                              : '$950/week · Locked at the top Featured slot for 7 days'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            aria-label="Decrease pinned featured posts"
                            onClick={() => setPinnedPostsPerMonth((n) => Math.max(0, n - 1))}
                            className="w-9 h-9 rounded border border-[#2B4369] bg-[#0D1B30] hover:border-[#C8A661] text-white inline-flex items-center justify-center"
                          >
                            <Minus className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <span className="w-10 text-center font-mono tabular-nums font-bold text-white text-sm">
                            {pinnedPostsPerMonth}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase pinned featured posts"
                            onClick={() => setPinnedPostsPerMonth((n) => Math.min(4, n + 1))}
                            className="w-9 h-9 rounded border border-[#2B4369] bg-[#0D1B30] hover:border-[#C8A661] text-white inline-flex items-center justify-center"
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Founder Video Demo / Live AMA */}
                  <label className="flex items-start justify-between gap-4 p-3.5 rounded-md border border-[#1E3354] bg-[#0A1628] cursor-pointer hover:border-slate-500 transition-colors">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={includeVideoSpotlight}
                        onChange={(e) => setIncludeVideoSpotlight(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#C8A661]"
                      />
                      <div>
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          <Video className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                          <span>Founder Video Demo / Live AMA Spotlight</span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          15–30 min co-hosted product walkthrough with {OPERATOR_NAME}, pinned 7
                          days + reusable clip rights.
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-mono font-bold tabular-nums text-white whitespace-nowrap">
                      +{quote.networkScope === 'full_network_117k' ? '$2,200' : '$1,800'}/mo
                    </span>
                  </label>

                  {/* Category Exclusivity Lock */}
                  <label className="flex items-start justify-between gap-4 p-3.5 rounded-md border border-[#1E3354] bg-[#0A1628] cursor-pointer hover:border-slate-500 transition-colors">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={includeCategoryExclusivity}
                        onChange={(e) => setIncludeCategoryExclusivity(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#C8A661]"
                      />
                      <div>
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          <ShieldCheck
                            className="w-4 h-4 text-[#C8A661] shrink-0"
                            aria-hidden="true"
                          />
                          <span>Category Exclusivity Lock</span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Blocks competing vendors in your vertical from running paid placements
                          during your campaign.
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-mono font-bold tabular-nums text-white whitespace-nowrap">
                      +$1,500/mo
                    </span>
                  </label>
                </div>

                {/* Term Length & Multi-Month Discounts */}
                <div className="rounded-lg border border-[#1E3354] bg-[#0D1B30] p-5 space-y-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    {mode === 'custom'
                      ? '4. Commitment Term & Multi-Month Discount'
                      : '3. Commitment Term & Multi-Month Discount'}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {TERM_OPTIONS.map((months) => {
                      const info = SPONSORSHIP_TERM_DISCOUNTS[months];
                      const active = termMonths === months;
                      return (
                        <button
                          key={months}
                          type="button"
                          onClick={() => setTermMonths(months)}
                          className={`p-3 rounded-md border text-left transition-colors ${
                            active
                              ? 'border-[#C8A661] bg-[#132642]'
                              : 'border-[#1E3354] bg-[#0A1628] hover:border-slate-500'
                          }`}
                        >
                          <div className="text-sm font-bold text-white font-mono tabular-nums">
                            {months} {months === 1 ? 'Month' : 'Months'}
                          </div>
                          <div
                            className={`text-xs mt-0.5 font-mono tabular-nums ${
                              info.discountPct > 0 ? 'text-[#2BB5B2] font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {info.discountPct > 0 ? `Save ${info.discountPct}%` : 'Standard'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: Live Itemized Quote Card */}
              <aside className="lg:col-span-5 lg:sticky lg:top-24 rounded-lg border border-[#C8A661]/50 bg-[#0D1B30] p-6 space-y-5">
                <div className="border-b border-[#1E3354] pb-4 space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
                    Live Sponsorship Estimate
                  </div>
                  <div className="text-sm font-bold text-white">{quote.networkLabel}</div>
                  <div className="text-xs text-slate-400">
                    {SPONSORSHIP_TERM_DISCOUNTS[quote.termMonths].label} ·{' '}
                    {SPONSORSHIP_TERM_DISCOUNTS[quote.termMonths].note}
                  </div>
                </div>

                {/* Line Items */}
                <div className="space-y-3">
                  {quote.lineItems.length === 0 ? (
                    <p className="text-xs text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded-md p-3">
                      Select at least one placement on the left to calculate your sponsorship rate.
                    </p>
                  ) : (
                    quote.lineItems.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white">{item.label}</div>
                          <div className="text-slate-400 mt-0.5 leading-relaxed">{item.detail}</div>
                        </div>
                        <div className="font-mono tabular-nums font-bold text-slate-200 whitespace-nowrap">
                          {fmtUsd(item.monthlyUsd)}/mo
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Totals */}
                <div className="border-t border-[#1E3354] pt-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Monthly Subtotal</span>
                    <span className="font-mono tabular-nums">{fmtUsd(quote.monthlySubtotalUsd)}</span>
                  </div>
                  {quote.monthlyDiscountUsd > 0 && (
                    <div className="flex items-center justify-between text-[#2BB5B2] font-semibold">
                      <span>{quote.discountPct}% Multi-Month Discount</span>
                      <span className="font-mono tabular-nums">
                        −{fmtUsd(quote.monthlyDiscountUsd)}/mo
                      </span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between pt-2 border-t border-[#1E3354]">
                    <span className="text-sm font-bold text-white">Net Monthly Rate</span>
                    <span className="text-2xl font-extrabold font-mono tabular-nums text-[#C8A661]">
                      {fmtUsd(quote.monthlyNetUsd)}
                      <span className="text-xs font-normal text-slate-400">/mo</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300 pt-1">
                    <span>Total {quote.termMonths}-Month Commitment</span>
                    <span className="font-mono tabular-nums font-bold text-white">
                      {fmtUsd(quote.contractTotalUsd)}
                    </span>
                  </div>
                  {quote.totalSavingsUsd > 0 && (
                    <div className="text-[11px] text-emerald-300 font-mono tabular-nums text-right">
                      Total term savings: {fmtUsd(quote.totalSavingsUsd)}
                    </div>
                  )}
                </div>

                {/* Visibility Context */}
                {quote.estimatedMonthlyImpressionsHigh > 0 && (
                  <div className="rounded-md bg-[#0A1628] border border-[#1E3354] p-3.5 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-slate-400">Est. Monthly Views</div>
                      <div className="font-mono tabular-nums font-bold text-white mt-0.5">
                        {quote.estimatedMonthlyImpressionsLow.toLocaleString('en-US')}–
                        {quote.estimatedMonthlyImpressionsHigh.toLocaleString('en-US')}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Est. B2B Niche CPM</div>
                      <div className="font-mono tabular-nums font-bold text-[#2BB5B2] mt-0.5">
                        ~${quote.estimatedCpmUsd.toFixed(2)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => scrollToSection(bookingRef)}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#d6b672] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                  >
                    <span>Lock This Package &amp; Check Dates</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyProposal()}
                    className="w-full min-h-[40px] px-4 py-2 rounded-md border border-[#2B4369] bg-[#0A1628] hover:border-[#C8A661] text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                  >
                    {copiedProposal ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Copied Proposal Summary</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy Rate Card Proposal</span>
                      </>
                    )}
                  </button>
                  {copyError && (
                    <p role="alert" className="text-xs text-amber-300">
                      {copyError}
                    </p>
                  )}
                </div>
              </aside>
            </div>
          </div>
        </section>

        {/* 04. Creative Specs, Cover Safe-Zone Schematic & Live Booking Form */}
        <section ref={bookingRef} id="book-sponsorship" className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Left: Creative Specifications & Rules */}
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#2BB5B2]">
                  03. Creative Specs &amp; Community Rules
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  Built to Convert Operators Without Spamming the Feed
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Strict placement caps keep sponsor click-through rates strong and protect member
                  trust across all three groups.
                </p>
              </div>

              {/* Cover Banner Safe-Zone Schematic */}
              <div className="rounded-lg border border-[#1E3354] bg-[#0D1B30] p-5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Cover Image Safe-Zone Guide</span>
                  <span className="font-mono tabular-nums text-[#C8A661]">1640 × 856 px</span>
                </div>
                <div className="relative w-full aspect-[1640/856] rounded-md border border-dashed border-slate-500 bg-[#0A1628] p-4 flex items-center justify-center">
                  <div className="w-[78%] h-[72%] rounded border border-[#2BB5B2]/80 bg-[#0F243B] flex flex-col items-center justify-center text-center p-3">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#2BB5B2]">
                      Mobile &amp; Desktop Safe Zone
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-white mt-1">
                      1280 × 620 px Center Area
                    </span>
                    <span className="text-[11px] text-slate-400 mt-0.5">
                      Place logo, core headline &amp; offer URL here
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Facebook crops the top and bottom edges differently on iOS/Android vs. desktop.
                  Keeping key text inside the inner 1280 × 620 px frame guarantees crisp legibility
                  everywhere.
                </p>
              </div>

              {/* Spec Table */}
              <div className="rounded-lg border border-[#1E3354] bg-[#0D1B30] divide-y divide-[#1E3354]">
                {SPONSORSHIP_CREATIVE_SPECS.map((spec) => (
                  <div key={spec.format} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white">{spec.format}</span>
                      <span className="font-mono tabular-nums text-[#C8A661]">{spec.dimensions}</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{spec.safeZone}</p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{spec.notes}</p>
                  </div>
                ))}
              </div>

              {/* Sponsorship Guidelines */}
              <div className="rounded-lg border border-[#1E3354] bg-[#0D1B30] p-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Sponsorship Standards &amp; Booking Terms
                </div>
                <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
                  {SPONSORSHIP_GUIDELINES.map((rule) => (
                    <li key={rule} className="flex items-start gap-2">
                      <Check
                        className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Right: Live Sponsorship Booking Form */}
            <div className="lg:col-span-7 rounded-lg border border-[#1E3354] bg-[#0D1B30] p-6 sm:p-8 space-y-6">
              <div className="space-y-1.5 border-b border-[#1E3354] pb-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
                  04. Reserve Sponsorship Inventory
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  Request Open Dates &amp; Sponsorship Invoice
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Routed directly to {OPERATOR_NAME}. We confirm open calendar dates and send a
                  direct Stripe / ACH booking link within 1 business day.
                </p>
              </div>

              {/* Pre-filled Active Package Bar */}
              <div className="rounded-md bg-[#0A1628] border border-[#1E3354] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#2BB5B2]">
                    Attached Campaign Configuration
                  </div>
                  <div className="text-xs text-slate-200 leading-relaxed">{packageSummaryText}</div>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <div className="text-lg font-extrabold font-mono tabular-nums text-[#C8A661]">
                    {fmtUsd(quote.monthlyNetUsd)}/mo
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    {fmtUsd(quote.contractTotalUsd)} total ({quote.termMonths} mo)
                  </div>
                </div>
              </div>

              {submittedReceipt ? (
                <div className="rounded-lg bg-emerald-950/45 border border-emerald-500/40 p-6 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-300 font-bold text-base">
                    <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>Sponsorship Inquiry Confirmed</span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {submittedReceipt.message}
                  </p>
                  <div className="text-xs text-slate-300">
                    Reference ID:{' '}
                    <span className="font-mono text-emerald-300">{submittedReceipt.inquiryId}</span>
                  </div>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setSubmittedReceipt(null)}
                      className="text-xs font-semibold text-[#C8A661] hover:underline"
                    >
                      Submit another campaign request
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleSubmitInquiry(e)}
                  className="space-y-4"
                  noValidate
                >
                  {submitError && (
                    <div
                      role="alert"
                      className="rounded-md bg-red-950/60 border border-red-500/45 p-3.5 text-xs text-red-200 flex items-start gap-2"
                    >
                      <AlertCircle
                        className="w-4 h-4 text-red-400 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">
                        Company / Brand Name *
                      </span>
                      <input
                        type="text"
                        required
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="e.g. Apex Commercial Laundry Systems"
                        className="w-full min-h-[42px] px-3 rounded-md bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">Your Full Name *</span>
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="e.g. Jordan Mercer"
                        className="w-full min-h-[42px] px-3 rounded-md bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">Work Email *</span>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="marketing@yourcompany.com"
                        className="w-full min-h-[42px] px-3 rounded-md bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">Phone (Optional)</span>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 234-5678"
                        className="w-full min-h-[42px] px-3 rounded-md bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">
                        Vendor Category *
                      </span>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as SponsorCategory)}
                        className="w-full min-h-[42px] px-3 rounded-md bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white"
                      >
                        {SPONSOR_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-300">
                        Target Launch Window *
                      </span>
                      <select
                        value={targetStartWindow}
                        onChange={(e) =>
                          setTargetStartWindow(e.target.value as SponsorshipStartWindow)
                        }
                        className="w-full min-h-[42px] px-3 rounded-md bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white"
                      >
                        {SPONSORSHIP_START_WINDOWS.map((win) => (
                          <option key={win} value={win}>
                            {win}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-300">
                      Landing Page / Website URL (Optional)
                    </span>
                    <input
                      type="url"
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      placeholder="https://yourcompany.com/laundromat-offer"
                      className="w-full min-h-[42px] px-3 rounded-md bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-300">
                      Campaign Goals, Preferred Dates or Category Exclusivity Notes
                    </span>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Tell us about the offer you want to promote, desired launch week, or if you need category exclusivity..."
                      className="w-full p-3 rounded-md bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </label>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                    <a
                      href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                        'WashBizHub Facebook Group Sponsorship Inquiry'
                      )}`}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Or email {SUPPORT_EMAIL} directly</span>
                    </a>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[44px] px-6 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#d6b672] disabled:opacity-60 text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                    >
                      {submitting && (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {submitting ? 'Sending Request...' : 'Request Sponsorship Calendar'}
                      </span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>

        {/* 05. Frequently Asked Questions */}
        <section className="border-t border-[#1E3354] bg-[#0A1628]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#2BB5B2]">
                  05. Advertiser FAQ
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  Common Questions About Facebook Group Sponsorships
                </h2>
              </div>
              <div className="inline-flex items-center gap-2 text-xs text-slate-400">
                <Users className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>117,000+ laundromat operators &amp; buyers</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {ADVERTISE_AEO_FAQS.map((faq) => (
                <article
                  key={faq.question}
                  className="rounded-lg border border-[#1E3354] bg-[#0D1B30] p-5 space-y-2"
                >
                  <h3 className="text-sm font-bold text-white leading-snug">{faq.question}</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{faq.answer}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
