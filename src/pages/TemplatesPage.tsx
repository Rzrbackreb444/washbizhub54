import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import DirectAnswerBox from '../components/DirectAnswerBox';
import TemplatePreviewModal from '../components/TemplatePreviewModal';
import { BrandedPrice } from '../components/BrandedPrice';
import TemplateCheckoutModal from '../components/TemplateCheckoutModal';
import ExcelVaultSection from '../components/ExcelVaultSection';
import { SEO_METADATA } from '../config/seoMetadata';
import { TEMPLATES_AEO_FAQS } from '../lib/seo-schemas';
import {
  OPERATOR_VAULT_BUNDLE,
  getPublicOperatorWorkbooks,
  type OperatorWorkbook,
  type PublicOperatorWorkbookId,
} from '../config/operator-workbooks';
import { PRICING_TIERS, type PricingTierId } from '../config/pricing';
import {
  CLEANBI_SCORECARD_DOWNLOAD_FILENAME,
  CLEANBI_SCORECARD_FREE_PDF_URL,
  DOCTRINE_BOOK_COVER_URL,
  DOCTRINE_EDITION,
} from '../config/laundromat-doctrine';

export interface TemplatesPageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
  getIdToken?: () => Promise<string | null>;
}

interface SignedDownloadItem {
  workbookId: PublicOperatorWorkbookId;
  title: string;
  filename: string;
  pageCount: number;
  downloadUrl: string;
}

interface SignedExcelDownloadItem {
  sku: string;
  title: string;
  filename: string;
  downloadUrl: string;
}

const WORKBOOK_VISUAL_SPEC: Record<
  PublicOperatorWorkbookId,
  { code: string; accent: string; secondaryStat: string }
> = {
  'business-plan-master': {
    code: 'WBH-01 · FILLABLE PDF',
    accent: 'from-[#162947] via-[#0F1D35] to-[#0A1628]',
    secondaryStat: '30-Pt Site Rubric · 1.25x DSCR',
  },
  'startup-budget-calculator': {
    code: 'WBH-02 · CAPEX WORKBOOK',
    accent: 'from-[#142A3A] via-[#0E1E2E] to-[#0A1628]',
    secondaryStat: '55/20/10/10/5 Benchmark · 1.38x Model',
  },
  'equipment-planning-worksheet': {
    code: 'WBH-03 · FLEET BLUEPRINT',
    accent: 'from-[#222238] via-[#131D34] to-[#0A1628]',
    secondaryStat: '1:1.5–2 Dryer Mix · 11-Wk Install',
  },
};

export default function TemplatesPage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
  getIdToken,
}: TemplatesPageProps) {
  const workbooks = useMemo(() => getPublicOperatorWorkbooks(), []);

  const [previewWorkbook, setPreviewWorkbook] = useState<OperatorWorkbook | null>(null);
  const [checkoutTierId, setCheckoutTierId] = useState<PricingTierId | null>(null);

  // Unlocked downloads state (from Stripe return, Admin auth, or email recovery)
  const [unlockedDownloads, setUnlockedDownloads] = useState<SignedDownloadItem[]>([]);
  const [accessSourceLabel, setAccessSourceLabel] = useState<string | null>(null);
  const [verifyingSession, setVerifyingSession] = useState(false);

  // Excel Vault downloads state (Stripe Payment Link return or Admin auth;
  // email recovery for Excel arrives by email only, like the PDF flow)
  const [excelDownloads, setExcelDownloads] = useState<SignedExcelDownloadItem[]>([]);
  const [excelAccessLabel, setExcelAccessLabel] = useState<string | null>(null);
  const [verifyingExcelSession, setVerifyingExcelSession] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  // Recovery form state
  const [recoveryEmail, setRecoveryEmail] = useState(userEmail ?? '');
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryInfo, setRecoveryInfo] = useState<string | null>(null);

  useEffect(() => {
    if (userEmail) {
      setRecoveryEmail((prev) => (prev ? prev : userEmail));
    }
  }, [userEmail]);

  // 1. Handle Stripe checkout return (?checkout=success&session_id=...) or ?locked=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get('checkout');
    const sessionId = params.get('session_id');
    const lockedId = params.get('locked');

    if (checkoutState === 'cancelled') {
      setBannerMessage({
        tone: 'info',
        text: 'Checkout was cancelled and no charge was made. Choose any workbook or the $99 Complete Vault whenever you are ready.',
      });
      return;
    }

    if (checkoutState === 'success' && !(sessionId && sessionId.startsWith('cs_'))) {
      // A success return without a verifiable Stripe session must not fall
      // through silently (the homepage shows an "unverified" banner for the
      // same case) — nothing is unlocked until a session verifies.
      setBannerMessage({
        tone: 'warning',
        text: 'We could not verify this checkout return — it arrived without a valid Stripe session reference, so nothing has been unlocked. If you completed a payment, enter your checkout email in the recovery bar below to retrieve your download links.',
      });
      return;
    }

    if (lockedId) {
      const matched = workbooks.find((w) => w.id === lockedId);
      setBannerMessage({
        tone: 'warning',
        text: matched
          ? `"${matched.title}" is a WashBizHub commercial workbook (${matched.priceDisplay}). Purchase below, unlock all 3 in the $99 Vault, or recover your order using your checkout email.`
          : 'WashBizHub commercial PDF workbooks require purchase or an active Pro / Broker subscription. Purchase below or recover your downloads using your checkout email.',
      });
    }

    if (checkoutState === 'success' && sessionId && sessionId.startsWith('cs_')) {
      let cancelled = false;
      setVerifyingSession(true);
      fetch(`/api/templates/verify-session?session_id=${encodeURIComponent(sessionId)}`)
        .then(async (resp) => {
          const data = (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            orderId?: string;
            downloads?: SignedDownloadItem[];
            error?: string;
          };
          if (cancelled) return;
          if (resp.ok && data.ok && Array.isArray(data.downloads) && data.downloads.length > 0) {
            setUnlockedDownloads(data.downloads);
            setAccessSourceLabel(`Verified Stripe Order (${data.orderId || 'Confirmed'})`);
            setBannerMessage({
              tone: 'success',
              text: `Payment confirmed! Your ${data.downloads.length} PDF workbook${
                data.downloads.length === 1 ? ' is' : 's are'
              } unlocked below and a copy with direct download links has been emailed to you.`,
            });
          } else {
            setBannerMessage({
              tone: 'warning',
              text:
                data.error ||
                'Your Stripe order is processing. Enter your checkout email in the recovery bar below to retrieve your download links.',
            });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setBannerMessage({
              tone: 'warning',
              text: 'Could not automatically verify your Stripe return session. Use the email recovery box below to pull your downloads.',
            });
          }
        })
        .finally(() => {
          if (!cancelled) setVerifyingSession(false);
        });

      return () => {
        cancelled = true;
      };
    }
  }, [workbooks]);

  // 1b. Excel Vault Payment Link return: the after-payment redirect lands
  //     on /templates with the Stripe session id in the URL. Verify it
  //     against the Excel Vault endpoint (independent of the PDF flow —
  //     a session is one or the other) and unlock the buyer's .xlsx files
  //     right on this page, bundles included.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id');
    if (!sessionId || !sessionId.startsWith('cs_')) return;

    let cancelled = false;
    setVerifyingExcelSession(true);
    fetch(`/api/excel-vault/verify-session?session_id=${encodeURIComponent(sessionId)}`)
      .then(async (resp) => {
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          orderId?: string;
          downloads?: SignedExcelDownloadItem[];
          error?: string;
        };
        if (cancelled) return;
        const excelDownloads = data.downloads;
        if (resp.ok && data.ok && Array.isArray(excelDownloads) && excelDownloads.length > 0) {
          setExcelDownloads(excelDownloads);
          setExcelAccessLabel(`Verified Stripe Order (${data.orderId || 'Confirmed'})`);
          setBannerMessage((prev) =>
            prev?.tone === 'success'
              ? prev
              : {
                  tone: 'success',
                  text: `Payment confirmed! Your ${excelDownloads.length} Excel workbook${
                    excelDownloads.length === 1 ? ' is' : 's are'
                  } unlocked below. You can also recover them anytime with your checkout email.`,
                }
          );
        }
      })
      .catch(() => {
        // Non-blocking: the PDF flow and the email recovery bar still apply.
      })
      .finally(() => {
        if (!cancelled) setVerifyingExcelSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Auto-unlock all 3 workbooks for verified Admin sessions
  useEffect(() => {
    if (!isAdmin || !getIdToken) return;
    let cancelled = false;
    getIdToken()
      .then((token) => {
        if (!token || cancelled) return null;
        // Excel Vault admin unlock runs alongside the PDF unlock.
        fetch('/api/excel-vault/check-access', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({}),
        })
          .then((resp) => (resp && resp.ok ? resp.json() : null))
          .then(
            (
              data: {
                ok?: boolean;
                hasAccess?: boolean;
                downloads?: SignedExcelDownloadItem[];
              } | null
            ) => {
              if (cancelled || !data?.ok || !data.hasAccess || !data.downloads?.length) return;
              setExcelDownloads((prev) =>
                prev.length >= data.downloads!.length ? prev : data.downloads!
              );
              setExcelAccessLabel((prev) => prev || 'Admin / Broker Full Vault Access');
            }
          )
          .catch(() => {
            // Non-blocking admin auto-unlock
          });
        return fetch('/api/templates/check-access', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({}),
        });
      })
      .then((resp) => (resp && resp.ok ? resp.json() : null))
      .then(
        (
          data: {
            ok?: boolean;
            hasAccess?: boolean;
            downloads?: SignedDownloadItem[];
          } | null
        ) => {
          if (cancelled || !data?.ok || !data.hasAccess || !data.downloads?.length) return;
          setUnlockedDownloads((prev) => (prev.length >= data.downloads!.length ? prev : data.downloads!));
          setAccessSourceLabel((prev) => prev || 'Admin / Broker Full Vault Access');
        }
      )
      .catch(() => {
        // Non-blocking admin auto-unlock
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin, getIdToken]);

  const downloadMap = useMemo(() => {
    const map = new Map<PublicOperatorWorkbookId, SignedDownloadItem>();
    for (const item of unlockedDownloads) {
      map.set(item.workbookId, item);
    }
    return map;
  }, [unlockedDownloads]);

  async function handleRecoverAccess(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (recoveryLoading) return;
    setRecoveryError(null);
    setRecoveryInfo(null);

    const trimmed = recoveryEmail.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setRecoveryError('Enter a valid email address used at Stripe checkout or on your Pro subscription.');
      return;
    }

    setRecoveryLoading(true);
    // Excel Vault recovery runs on the same email: if the buyer owns any
    // Excel workbooks, fresh signed links are emailed alongside the PDF
    // ones. The response is generic by design, so nothing is awaited here.
    void fetch('/api/excel-vault/check-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: trimmed }),
    }).catch(() => {
      // Non-blocking: the PDF recovery response below is what the buyer sees.
    });
    try {
      const resp = await fetch('/api/templates/check-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        hasAccess?: boolean;
        recoveryEmailDispatched?: boolean;
        accessSource?: string | null;
        downloads?: SignedDownloadItem[];
        message?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setRecoveryError(
          data.error || 'Could not verify your account right now. Please try again shortly.'
        );
        return;
      }
      if (data.recoveryEmailDispatched) {
        setRecoveryInfo(
          data.message ||
            'If a paid template order or active WashBizHub subscription matches that email, we have emailed fresh 30-minute download links to your inbox.'
        );
        return;
      }
      if (!data.hasAccess || !data.downloads?.length) {
        setRecoveryInfo(
          data.message ||
            'If a paid template order or active WashBizHub subscription matches that email, we have emailed fresh 30-minute download links to your inbox.'
        );
        return;
      }
      setUnlockedDownloads(data.downloads);
      setAccessSourceLabel(
        data.accessSource === 'pro_monthly' || data.accessSource === 'broker_elite'
          ? 'Active WashBizHub Subscription'
          : `Verified Purchase (${trimmed})`
      );
      setRecoveryInfo(
        `Unlocked ${data.downloads.length} workbook${
          data.downloads.length === 1 ? '' : 's'
        } for ${trimmed}. Download buttons are active above.`
      );
    } catch {
      setRecoveryError('Network error while checking access. Check your connection and try again.');
    } finally {
      setRecoveryLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#07101F] text-white">
      <Header
        activePath="/templates"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12">
        {/* Status / Redirect / Verification Banner */}
        {(verifyingSession || verifyingExcelSession || bannerMessage) && (
          <section
            role="status"
            data-testid="templates-status-banner"
            className={`rounded-xl px-4 sm:px-5 py-3.5 border text-xs sm:text-sm flex items-start gap-3 ${
              verifyingSession || verifyingExcelSession
                ? 'bg-[#0A1628] border-[#C8A661]/50 text-slate-200'
                : bannerMessage?.tone === 'success'
                  ? 'bg-emerald-950/50 border-emerald-500/45 text-emerald-100'
                  : bannerMessage?.tone === 'warning'
                    ? 'bg-amber-950/45 border-amber-500/45 text-amber-100'
                    : 'bg-[#0F172A] border-slate-700 text-slate-200'
            }`}
          >
            {verifyingSession || verifyingExcelSession ? (
              <Loader2 className="w-4 h-4 text-[#C8A661] animate-spin shrink-0 mt-0.5" aria-hidden="true" />
            ) : bannerMessage?.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Lock className="w-4 h-4 text-[#C8A661] shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>
              {verifyingSession
                ? 'Verifying your Stripe checkout session and generating signed PDF download links...'
                : verifyingExcelSession
                  ? 'Verifying your Stripe checkout session and generating signed Excel download links...'
                  : bannerMessage?.text}
            </span>
          </section>
        )}

        {/* Unlocked Downloads Vault Bar (visible whenever 1+ workbooks are unlocked) */}
        {unlockedDownloads.length > 0 && (
          <section
            aria-label="Unlocked PDF Downloads"
            data-testid="templates-unlocked-bar"
            className="rounded-xl bg-[#0A1628] border border-emerald-500/50 p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>{accessSourceLabel || 'Unlocked Downloads Active'}</span>
                </div>
                <h2 className="text-base sm:text-lg font-extrabold text-white">
                  Your Ready-to-Download Operator PDFs ({unlockedDownloads.length})
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Signed private links · Print &amp; fillable ready
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {unlockedDownloads.map((item) => (
                <a
                  key={item.workbookId}
                  href={item.downloadUrl}
                  download={item.filename}
                  className="rounded-lg bg-[#0F172A] hover:bg-[#162542] border border-slate-700 hover:border-[#C8A661] p-4 flex items-center justify-between gap-3 transition-colors group"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{item.title}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {item.pageCount} pages · PDF
                    </div>
                  </div>
                  <span className="w-9 h-9 rounded-md bg-[#C8A661] text-[#0A1628] flex items-center justify-center shrink-0 group-hover:bg-[#d8b873] transition-colors">
                    <Download className="w-4 h-4" aria-hidden="true" />
                  </span>
                </a>
              ))}
            </div>
          </section>
        )}

        {/* Unlocked Excel Vault Downloads (Stripe Payment Link purchases) */}
        {excelDownloads.length > 0 && (
          <section
            aria-label="Unlocked Excel Downloads"
            data-testid="templates-excel-unlocked-bar"
            className="rounded-xl bg-[#0A1628] border border-emerald-500/50 p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  <span>{excelAccessLabel || 'Unlocked Excel Downloads Active'}</span>
                </div>
                <h2 className="text-base sm:text-lg font-extrabold text-white">
                  Your Ready-to-Download Excel Workbooks ({excelDownloads.length})
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Signed private links · Works in Excel &amp; Google Sheets
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {excelDownloads.map((item) => (
                <a
                  key={item.sku}
                  href={item.downloadUrl}
                  download={item.filename}
                  className="rounded-lg bg-[#0F172A] hover:bg-[#162542] border border-slate-700 hover:border-[#C8A661] p-4 flex items-center justify-between gap-3 transition-colors group"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{item.title}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                      {item.filename} · XLSX
                    </div>
                  </div>
                  <span className="w-9 h-9 rounded-md bg-[#C8A661] text-[#0A1628] flex items-center justify-center shrink-0 group-hover:bg-[#d8b873] transition-colors">
                    <Download className="w-4 h-4" aria-hidden="true" />
                  </span>
                </a>
              ))}
            </div>
          </section>
        )}

        {/* Storefront Hero: Complete Operator Template Vault.
            Monetization clarity: this hero offer card is the ONE purchase
            section for the Vault and Pro on this page — the value ladder
            below anchors back here instead of repeating the CTAs. */}
        <section
          id="templates-offers"
          className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F172A] to-[#0A1628] border border-slate-800 p-6 sm:p-8 lg:p-10 shadow-2xl"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>WashBizHub Professional Series · Instant PDF Downloads</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-white leading-[1.1] [text-wrap:balance]">
                Lender-Ready Laundromat Templates &amp; Operator Workbooks
              </h1>

              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
                Skip blank spreadsheets and rejected SBA packages. Three publication-grade workbooks distilled directly from <em className="not-italic font-semibold text-white">The Laundromat Doctrine</em>—built for bank credit committees, distributor quote vetting, and turnkey buildout budgets.
              </p>

              <div className="flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1.5 text-xs text-slate-300 pt-1">
                <span className="font-mono tabular-nums text-[#E5C989] font-bold">
                  53 Total Pages
                </span>
                <span className="hidden sm:inline text-slate-600" aria-hidden="true">
                  &middot;
                </span>
                <span className="font-mono tabular-nums text-white font-semibold">
                  37 Structured Sections
                </span>
                <span className="hidden sm:inline text-slate-600" aria-hidden="true">
                  &middot;
                </span>
                <span>Interactive Fillable + Print-Ready</span>
              </div>
            </div>

            {/* Right Dominant Bundle Card ($99 Complete Vault) */}
            <div className="lg:col-span-5">
              <div className="rounded-xl bg-[#07101F] border-2 border-[#C8A661] p-6 space-y-4 shadow-xl">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold whitespace-nowrap">
                      Best Value · Save ${OPERATOR_VAULT_BUNDLE.savingsDollars}
                    </div>
                    <h2 className="text-xl font-extrabold text-white mt-0.5 leading-snug">
                      {OPERATOR_VAULT_BUNDLE.title}
                    </h2>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono text-slate-400 line-through tabular-nums">
                      ${OPERATOR_VAULT_BUNDLE.individualTotalDollars}
                    </div>
                    <div className="text-3xl font-extrabold font-mono text-[#C8A661] tabular-nums leading-none">
                      <BrandedPrice>{OPERATOR_VAULT_BUNDLE.priceDisplay}</BrandedPrice>
                    </div>
                  </div>
                </div>

                <ul className="space-y-2 text-xs text-slate-200 border-t border-slate-800 pt-3.5">
                  {OPERATOR_VAULT_BUNDLE.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check
                        className="w-4 h-4 text-[#2BB5B2] mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="space-y-2.5 pt-2">
                  <button
                    type="button"
                    data-testid="templates-hero-buy-vault"
                    onClick={() => setCheckoutTierId('template_operator_vault')}
                    className="w-full min-h-[46px] px-5 py-3 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <span>Get Complete Vault — <BrandedPrice>$99</BrandedPrice></span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutTierId('pro_monthly')}
                    className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#162542] border border-slate-700 text-slate-200 hover:text-white text-xs font-semibold transition-colors"
                  >
                    Or unlock FREE inside WashBizHub Pro (<BrandedPrice>$149/mo</BrandedPrice>)
                  </button>
                </div>

                <p className="text-[11px] text-slate-400 text-center">
                  One-time payment · Instant download · 30-day money-back guarantee
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* AEO Direct Answer Box for Google Featured Snippets & AI Engines */}
        {SEO_METADATA.templates.directAnswer && (
          <DirectAnswerBox
            tone="dark"
            heading={SEO_METADATA.templates.directAnswerHeading}
            summary={SEO_METADATA.templates.directAnswer}
          />
        )}

        {/* Individual Workbooks Grid (3 Columns) */}
        <section aria-labelledby="individual-workbooks-heading" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                Buy Individually or Save $28 in the Vault
              </div>
              <h2
                id="individual-workbooks-heading"
                className="text-2xl sm:text-3xl font-extrabold text-white"
              >
                Three Institutional Operator Workbooks
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-md">
              Click <strong className="text-white">Look Inside</strong> on any edition to inspect the complete part-by-part table of contents and worked lender benchmarks before purchasing.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {workbooks.map((workbook) => {
              const id = workbook.id as PublicOperatorWorkbookId;
              const visual = WORKBOOK_VISUAL_SPEC[id];
              const unlockedItem = downloadMap.get(id);
              const singleTier = workbook.pricingTierId ?? 'template_business_plan';

              return (
                <article
                  key={workbook.id}
                  data-testid={`template-card-${workbook.id}`}
                  className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 overflow-hidden flex flex-col justify-between transition-colors shadow-lg"
                >
                  <div>
                    {/* Editorial Specimen Cover Strip */}
                    <div
                      className={`bg-gradient-to-br ${visual.accent} p-5 border-b border-slate-800 space-y-3`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-[#C8A661] font-bold tracking-wider">
                          {visual.code}
                        </span>
                        <span className="text-slate-300 tabular-nums">
                          {workbook.pageCount} pp · {workbook.sectionCount} sec
                        </span>
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-lg font-extrabold text-white leading-snug">
                          {workbook.title}
                        </h3>
                        <span className="text-2xl font-extrabold font-mono tabular-nums text-[#C8A661] shrink-0">
                          <BrandedPrice>{workbook.priceDisplay}</BrandedPrice>
                        </span>
                      </div>

                      <div className="text-[11px] font-mono text-[#2BB5B2]">
                        {visual.secondaryStat}
                      </div>
                    </div>

                    {/* Card Details */}
                    <div className="p-5 space-y-4">
                      <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
                        {workbook.summary}
                      </p>

                      <ul className="space-y-2 text-xs text-slate-200 border-t border-slate-800/90 pt-3.5">
                        {workbook.highlights.map((bullet) => (
                          <li key={bullet} className="flex items-start gap-2">
                            <Check
                              className="w-3.5 h-3.5 text-[#C8A661] mt-0.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="px-5 pb-5 pt-3 border-t border-slate-800/80 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        data-testid={`template-look-inside-${workbook.id}`}
                        onClick={() => setPreviewWorkbook(workbook)}
                        className="min-h-[42px] px-3 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162542] border border-slate-700 hover:border-slate-500 text-xs font-bold text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                        <span>Look Inside</span>
                      </button>

                      {unlockedItem ? (
                        <a
                          href={unlockedItem.downloadUrl}
                          download={unlockedItem.filename}
                          className="min-h-[42px] px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Download PDF</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          data-testid={`template-buy-${workbook.id}`}
                          onClick={() => setCheckoutTierId(singleTier)}
                          className="min-h-[42px] px-3 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <span>Buy {workbook.priceDisplay}</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {workbook.formatLabel}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 13-Workbook Excel Financial Model Vault (XLS-01 – XLS-13 + 4 Role Packs) */}
        <ExcelVaultSection />

        {/* Free Field Companion from The Laundromat Doctrine (Ch. 4) */}
        <section
          aria-labelledby="free-scorecard-heading"
          className="rounded-2xl bg-[#0A1628] border border-[#2BB5B2]/40 p-5 sm:p-6 flex flex-col md:flex-row items-center justify-between gap-6"
        >
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
            <div className="w-20 sm:w-24 aspect-[2/3] rounded overflow-hidden shadow-lg ring-1 ring-white/15 bg-[#121212] shrink-0">
              <img
                src={DOCTRINE_BOOK_COVER_URL}
                alt="The Laundromat Doctrine — Revised and Expanded Edition"
                width={1600}
                height={2400}
                loading="lazy"
                className="w-full h-full object-cover object-center block"
              />
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                Free Field Tool &middot; Chapter 4 of {DOCTRINE_EDITION.title}
              </div>
              <h2
                id="free-scorecard-heading"
                className="text-lg sm:text-xl font-extrabold text-white"
              >
                CLEANBI™ 100-Point Location Scorecard (Printable PDF)
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                Take the official 1-page scoring sheet on every site tour: Community (20), Building &amp; Visibility (18), Equipment (15), Numbers (15), Lease (12), Access (12), and Improving Area (8) with A–C &amp; Pass thresholds.
              </p>
            </div>
          </div>

          <a
            href={CLEANBI_SCORECARD_FREE_PDF_URL}
            download={CLEANBI_SCORECARD_DOWNLOAD_FILENAME}
            data-testid="templates-free-scorecard-download"
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#2BB5B2] hover:bg-[#239b98] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Download Free Scorecard PDF</span>
          </a>
        </section>

        {/* 3-Way Value Ladder: A La Carte vs. Vault vs. Pro / Buyer Bundle */}
        <section aria-labelledby="value-ladder-heading" className="space-y-5">
          <div className="space-y-1">
            <div className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              Choose How You Unlock
            </div>
            <h2 id="value-ladder-heading" className="text-2xl font-extrabold text-white">
              Multiple Ways to Get the Workbooks
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="text-xs font-mono uppercase text-slate-400">Single Workbook</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-white">
                  <BrandedPrice>$39 – $49</BrandedPrice>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Buy only the exact workbook you need right now—SBA Business Plan (<BrandedPrice>$49</BrandedPrice>), Startup Budget (<BrandedPrice>$39</BrandedPrice>), or Equipment Planner (<BrandedPrice>$39</BrandedPrice>).
                </p>
              </div>
              <a
                href="#templates-offers"
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] text-xs font-bold text-white transition-colors inline-flex items-center justify-center"
              >
                See workbook options above — <BrandedPrice>$49</BrandedPrice>
              </a>
            </div>

            <div className="rounded-xl bg-[#0A1628] border-2 border-[#C8A661] p-5 flex flex-col justify-between gap-4 shadow-lg">
              <div className="space-y-2">
                <div className="text-xs font-mono uppercase text-[#C8A661] font-bold">
                  Complete Vault · Save $28
                </div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-[#C8A661]">
                  <BrandedPrice>$99</BrandedPrice>{' '}
                  <span className="text-xs font-normal text-slate-400">one-time</span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  All 3 workbooks (53 pages · 37 sections) delivered immediately with emailed backup links and lifetime edition updates.
                </p>
              </div>
              <a
                href="#templates-offers"
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold transition-colors inline-flex items-center justify-center"
              >
                Get the Vault in the offer above — <BrandedPrice>$99</BrandedPrice>
              </a>
            </div>

            <div className="rounded-xl bg-[#0F172A] border border-[#2BB5B2]/45 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="text-xs font-mono uppercase text-[#2BB5B2] font-bold">
                  Included Free With Pro &amp; Bundle
                </div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-white">
                  <BrandedPrice>$149/mo</BrandedPrice>{' '}
                  <span className="text-xs font-normal text-slate-400">or</span>{' '}
                  <BrandedPrice>$249</BrandedPrice>{' '}
                  <span className="text-xs font-normal text-slate-400">bundle</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {PRICING_TIERS.pro_monthly.summary}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {/* Pro is purchasable from the hero offer card — anchor back to
                    it instead of a second checkout CTA. The Buyer Bundle keeps
                    its CTA here: this ladder card is its ONLY purchase path on
                    this page, so it is never removed. */}
                <a
                  href="#templates-offers"
                  className="min-h-[40px] px-3 py-2 rounded-lg bg-[#2BB5B2] hover:bg-[#239a97] text-[#0A1628] text-xs font-extrabold transition-colors inline-flex items-center justify-center"
                >
                  Pro <BrandedPrice>$149/mo</BrandedPrice>
                </a>
                <button
                  type="button"
                  onClick={() => setCheckoutTierId('buyer_bundle')}
                  className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] text-white text-xs font-bold transition-colors"
                >
                  Bundle <BrandedPrice>$249</BrandedPrice>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Already Purchased / Pro Subscriber Access Recovery */}
        <section
          aria-labelledby="recover-downloads-heading"
          className="rounded-xl bg-[#0A1628] border border-slate-800 p-6 sm:p-7 space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Instant Order &amp; Subscriber Recovery</span>
              </div>
              <h2 id="recover-downloads-heading" className="text-lg font-extrabold text-white">
                Already Purchased a Workbook, Buyer Bundle, or WashBizHub Pro?
              </h2>
              <p className="text-xs text-slate-400">
                Enter the email address used at Stripe checkout and we will email fresh 30-minute download links (PDF workbooks and Excel Vault workbooks) directly to your inbox.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleRecoverAccess(e)}
              noValidate
              className="flex flex-col sm:flex-row gap-2.5 w-full md:w-auto md:min-w-[380px]"
            >
              <label htmlFor="template-recovery-email" className="sr-only">
                Email address used at Stripe checkout
              </label>
              <input
                id="template-recovery-email"
                type="email"
                value={recoveryEmail}
                onChange={(e) => {
                  setRecoveryEmail(e.target.value);
                  if (recoveryError) setRecoveryError(null);
                }}
                placeholder="you@company.com"
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
              />
              <button
                type="submit"
                data-testid="template-recover-submit"
                disabled={recoveryLoading}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#0A1628] text-xs font-extrabold whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                {recoveryLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <span>Email Download Links</span>
                )}
              </button>
            </form>
          </div>

          {recoveryError && (
            <div
              role="alert"
              data-testid="template-recovery-error"
              className="rounded-lg bg-red-950/60 border border-red-500/45 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
              <span>{recoveryError}</span>
            </div>
          )}

          {recoveryInfo && (
            <div
              role="status"
              data-testid="template-recovery-info"
              className="rounded-lg bg-[#0F172A] border border-slate-700 px-3.5 py-2.5 text-xs text-slate-200 flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>{recoveryInfo}</span>
            </div>
          )}
        </section>

        {/* Cross-Sell Bar to Deal Analyzer & SBA Lenders */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#2BB5B2] font-bold">
                <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Live Underwriting Math</span>
              </div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                Plug Your Workbook Numbers Into Deal Analyzer
              </h3>
              <p className="text-xs text-slate-400">
                Compute Max SBA 1.25x DSCR loans, 11-brand depreciation, and water-bill revenue checks live.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/laundromat-valuation-calculator')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0A1628] border border-slate-700 hover:border-[#C8A661] text-xs font-bold text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Deal Analyzer →
            </button>
          </div>

          <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#C8A661] font-bold">
                <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Commercial Capital &amp; Equipment</span>
              </div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                Ready to Submit Your Business Plan to Lenders?
              </h3>
              <p className="text-xs text-slate-400">
                Match directly with SBA 7(a) acquisition lenders and nationwide Dexter / Continental distributors.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/funding')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0A1628] border border-slate-700 hover:border-[#C8A661] text-xs font-bold text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Funding Hub →
            </button>
          </div>
        </section>

        {/* Visible Templates FAQs Matching FAQPage JSON-LD 1:1 */}
        <section
          aria-labelledby="templates-faq-heading"
          className="rounded-2xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              Operator Workbooks FAQ · Licensing &amp; SBA Delivery
            </div>
            <h2 id="templates-faq-heading" className="text-xl sm:text-2xl font-extrabold text-white">
              Laundromat Business Plan &amp; Template Questions
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {TEMPLATES_AEO_FAQS.map((faq) => (
              <article
                key={faq.question}
                className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-2"
              >
                <h3 className="text-sm font-bold text-white leading-snug">{faq.question}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{faq.answer}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />

      <TemplatePreviewModal
        workbook={previewWorkbook}
        onClose={() => setPreviewWorkbook(null)}
        onBuyTier={(tierId) => setCheckoutTierId(tierId)}
        unlockedDownloadUrl={
          previewWorkbook
            ? downloadMap.get(previewWorkbook.id as PublicOperatorWorkbookId)?.downloadUrl ?? null
            : null
        }
      />

      <TemplateCheckoutModal
        tierId={checkoutTierId}
        defaultEmail={userEmail}
        onClose={() => setCheckoutTierId(null)}
        onNavigate={onNavigate}
        returnContext="templates"
      />
    </div>
  );
}
