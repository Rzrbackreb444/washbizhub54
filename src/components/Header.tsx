import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  ChevronDown,
  Coins,
  CreditCard,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Plus,
  X,
} from 'lucide-react';
import { BRAND_NAME, LOGO_ASSETS } from '../config/brand-constants';
import { useCredits } from '../context/CreditsContext';
import { useOtpAuth } from '../context/OtpAuthContext';
import {
  auth,
  fetchFirestoreUserRole,
  isAuthorizedAdminUser,
  signOutAdmin,
} from '../lib/firebase';

import { AADVANTAGE_DISTRIBUTOR_URL } from '../config/oem-parts-links';

export const AADVANTAGE_QUOTE_URL = AADVANTAGE_DISTRIBUTOR_URL;

export type AccountPlanBadge = 'Free' | 'Pro' | 'Broker' | 'Master' | 'Verified';

export interface HeaderProps {
  activePath?: string;
  onNavigate: (path: string) => void;
  onScoreFree?: () => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

function getInitials(email: string | null | undefined, displayName?: string | null): string {
  const name = (displayName || '').trim();
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
  const cleanEmail = (email || '').trim();
  if (cleanEmail) return cleanEmail.slice(0, 2).toUpperCase();
  return 'WB';
}

function planBadgeClasses(plan: AccountPlanBadge): string {
  if (plan === 'Master' || plan === 'Broker') {
    return 'border-[#C8A661]/60 bg-[#C8A661]/20 text-[#E5C989]';
  }
  if (plan === 'Verified' || plan === 'Pro') {
    return 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300';
  }
  return 'border-slate-600 bg-slate-800 text-slate-300';
}

export default function Header({
  activePath = '/',
  onNavigate,
  isAdmin: isAdminProp,
  userEmail: userEmailProp,
}: HeaderProps) {
  const [accountOpen, setAccountOpen] = useState(false);
  const [dealToolsOpen, setDealToolsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [firestoreRole, setFirestoreRole] = useState<string | null>(null);
  const [stripePlan, setStripePlan] = useState<'pro_monthly' | 'broker_elite' | null>(null);

  const [portalLoading, setPortalLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const {
    otpUser,
    isOtpAuthenticated,
    openAuthModal,
    logoutOtp,
  } = useOtpAuth();
  const {
    credits: cleanbiCredits,
    unlimited: hasUnlimitedCredits,
    openCreditPackModal,
  } = useCredits();

  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      if (!u) {
        setFirestoreRole(null);
        setStripePlan(null);
        setAccountOpen(false);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setFirestoreRole(null);
      setStripePlan(null);
      return;
    }
    let cancelled = false;
    fetchFirestoreUserRole(firebaseUser.uid)
      .then((role) => {
        if (!cancelled) setFirestoreRole(role);
      })
      .catch(() => {
        if (!cancelled) setFirestoreRole(null);
      });

    // Silently check live Stripe subscription tier for accurate plan badge
    const email = firebaseUser.email?.trim();
    if (email) {
      fetch('/api/stripe/check-entitlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { hasActivePro?: boolean; tierId?: string | null } | null) => {
          if (cancelled || !data?.hasActivePro) return;
          if (data.tierId === 'broker_elite') setStripePlan('broker_elite');
          else if (data.tierId === 'pro_monthly') setStripePlan('pro_monthly');
        })
        .catch(() => {
          // Non-blocking badge enrichment
        });
    }

    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
        setDealToolsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setAccountOpen(false);
        setDealToolsOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Prevent background body scroll when mobile drawer is open
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  const effectiveEmail = otpUser?.email ?? firebaseUser?.email ?? userEmailProp ?? null;
  const isAuthenticated = Boolean(isOtpAuthenticated || firebaseUser || userEmailProp);

  const isAdmin = useMemo(() => {
    if (isOtpAuthenticated) return true;
    if (firebaseUser) {
      return isAuthorizedAdminUser(firebaseUser, firestoreRole) || Boolean(isAdminProp);
    }
    return Boolean(isAdminProp);
  }, [isOtpAuthenticated, firebaseUser, firestoreRole, isAdminProp]);

  const planBadge: AccountPlanBadge = useMemo(() => {
    if (otpUser?.role === 'master') return 'Master';
    if (otpUser?.role === 'verified_user') return 'Verified';
    if (isAdmin || stripePlan === 'broker_elite') return 'Broker';
    if (firestoreRole === 'pro' || stripePlan === 'pro_monthly') return 'Pro';
    return 'Free';
  }, [otpUser, isAdmin, firestoreRole, stripePlan]);

  const cleanPath = (activePath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const isSellAdvisoryActive =
    cleanPath === '/sell' ||
    cleanPath === '/sell-your-laundromat' ||
    cleanPath === '/sellers' ||
    cleanPath === '/broker';
  const isValuationActive =
    cleanPath === '/laundromat-valuation-calculator' ||
    cleanPath === '/valuation' ||
    cleanPath === '/valuation-calculator' ||
    cleanPath === '/calculators' ||
    cleanPath === '/simulator';
  const isDueDiligenceActive = cleanPath === '/due-diligence';
  const isDealAnalyzerActive = cleanPath === '/deal-analyzer';
  const isOperationsActive =
    cleanPath === '/store-command' ||
    cleanPath === '/operations' ||
    cleanPath === '/utility-bill-scanner' ||
    cleanPath === '/utility-bill-auditor';
  const isDiagnosticsActive =
    cleanPath === '/error-codes' || cleanPath.startsWith('/error-codes/');
  const isTemplatesActive = cleanPath === '/templates' || cleanPath === '/workbooks';
  const isSuperstoreActive =
    cleanPath === '/store' ||
    cleanPath === '/superstore' ||
    cleanPath === '/supplies' ||
    cleanPath === '/parts-store';
  const isDoctrineActive = cleanPath === '/doctrine';
  const isEquipmentActive = cleanPath === '/equipment';
  const isAboutActive = cleanPath === '/about';
  const isBuildoutActive = cleanPath === '/laundromat-buildout-calculator';
  const isFundingActive = cleanPath === '/funding';
  const isBusinessValuationActive =
    cleanPath === '/business-valuation' || cleanPath === '/business-valuation-calculator';
  const isPricingActive = cleanPath === '/pricing';
  const isBlogActive = cleanPath === '/blog' || cleanPath.startsWith('/blog/');

  const isMarketsActive = cleanPath === '/markets' || cleanPath.startsWith('/markets/');
  const isBuyIntakeActive = cleanPath === '/buy';

  const isDealToolsActive =
    isDealAnalyzerActive ||
    isDueDiligenceActive ||
    isOperationsActive ||
    isDiagnosticsActive ||
    isSuperstoreActive ||
    isTemplatesActive ||
    isDoctrineActive ||
    isEquipmentActive ||
    isAboutActive ||
    isMarketsActive ||
    isBuildoutActive ||
    isBlogActive ||
    isBusinessValuationActive;

  const dealToolsColumns = [
    {
      heading: 'Underwriting & Operations',
      items: [
        {
          label: 'Deal Analyzer',
          desc: 'SBA 7(a) DSCR & capital stack simulator',
          path: '/deal-analyzer',
          active: isDealAnalyzerActive,
        },
        {
          label: '19-Point Due Diligence',
          desc: 'Red-flag auditor & retrade calculator',
          path: '/due-diligence',
          active: isDueDiligenceActive,
        },
        {
          label: 'Buildout Cost Calculator',
          desc: 'New-store buildout budget & ROI model',
          path: '/laundromat-buildout-calculator',
          active: isBuildoutActive,
        },
        {
          label: 'Store Command & Utility OCR',
          desc: 'Operations telemetry & water-bill audit',
          path: '/store-command',
          active: isOperationsActive,
        },
        {
          label: 'Service Guy AI',
          desc: 'Commercial washer/dryer error diagnostics',
          path: '/error-codes',
          active: isDiagnosticsActive,
        },
      ],
    },
    {
      heading: 'Resources & Advisory',
      items: [
        {
          label: 'U.S. Metro Markets',
          desc: 'Renter density & competitive saturation',
          path: '/markets',
          active: isMarketsActive,
        },
        {
          label: 'Lender-Ready Workbooks',
          desc: 'SBA spreadsheets & $99 Operator Vault',
          path: '/templates',
          active: isTemplatesActive,
        },
        {
          label: 'Equipment Retool Builder',
          desc: 'AAdvantage Dexter/Girbau CapEx planner',
          path: '/equipment',
          active: isEquipmentActive,
        },
        {
          label: 'The Laundromat Doctrine',
          desc: 'Interactive 25-chapter operator manual',
          path: '/doctrine',
          active: isDoctrineActive,
        },
        {
          label: 'Operator Superstore & About',
          desc: 'Parts kits, tools & Grand Stage Exits bio',
          path: '/superstore',
          active: isSuperstoreActive || isAboutActive,
        },
        {
          label: 'Any-Business Valuation',
          desc: "What's your business worth? Kremers Score range",
          path: '/business-valuation',
          active: isBusinessValuationActive,
        },
      ],
    },
  ] as const;

  const dealToolsItems = [
    ...dealToolsColumns[0].items,
    ...dealToolsColumns[1].items,
  ];

  function closeMenus() {
    setAccountOpen(false);
    setDealToolsOpen(false);
    setMobileOpen(false);
    setActionError(null);
  }

  function handleNav(target: string) {
    closeMenus();
    onNavigate(target);
  }

  function handleSignIn() {
    setActionError(null);
    setMobileOpen(false);
    openAuthModal();
  }

  async function handleManageBilling() {
    if (portalLoading) return;
    setActionError(null);
    setPortalLoading(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setActionError('Please sign in again before opening the Stripe Billing Portal.');
        return;
      }
      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/stripe/portal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({}),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        url?: string;
        error?: string;
      };
      if (!resp.ok || !data.url) {
        setActionError(
          data.error ||
            'Could not open Stripe Billing Portal. Contact nick@washbizhub.com for billing help.'
        );
        return;
      }
      window.location.assign(data.url);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Network error while opening Stripe Billing Portal.'
      );
    } finally {
      setPortalLoading(false);
    }
  }

  async function handleSignOut() {
    setActionError(null);
    try {
      await Promise.allSettled([logoutOtp(), signOutAdmin()]);
    } finally {
      setFirestoreRole(null);
      setStripePlan(null);
      setAccountOpen(false);
      setMobileOpen(false);
      const currentPathname =
        typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : cleanPath;
      if (currentPathname === '/broker' || currentPathname.startsWith('/broker/')) {
        onNavigate('/');
      }
    }
  }

  function navItemClass(active: boolean): string {
    return `relative h-16 px-2.5 xl:px-3.5 inline-flex items-center gap-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] rounded-sm ${
      active
        ? 'text-white after:content-[""] after:absolute after:left-2 after:right-2 after:bottom-0 after:h-[2px] after:bg-[#C8A661] after:rounded-full'
        : 'text-slate-400 hover:text-white'
    }`;
  }

  const userInitials = getInitials(effectiveEmail, firebaseUser?.displayName);
  const shortAccountLabel = effectiveEmail ? effectiveEmail.split('@')[0].slice(0, 14) : 'Account';

  return (
    <>
      <header
        ref={headerRef}
        data-testid="site-header"
        className="sticky top-0 z-40 h-16 bg-[#0A1628]/95 backdrop-blur-xl backdrop-saturate-150 border-b border-white/[0.07] text-white"
      >
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 lg:gap-4">
          {/* Left: Single-Line Brand Mark + Wordmark */}
          <button
            type="button"
            onClick={() => handleNav('/')}
            aria-label={`${BRAND_NAME} Home`}
            className="flex items-center gap-2.5 shrink-0 py-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] group cursor-pointer"
          >
            <span className="w-8 h-8 rounded-md bg-white/95 border border-[#C8A661]/40 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
              <img
                src={LOGO_ASSETS.icon}
                alt=""
                width={32}
                height={32}
                decoding="async"
                className="w-full h-full object-contain scale-125"
              />
            </span>
            <span className="text-sm sm:text-[15px] font-extrabold tracking-tight text-white group-hover:text-[#E5C989] transition-colors whitespace-nowrap shrink-0">
              WASHBIZHUB
            </span>
          </button>

          {/* Center: 6 Calm, Single-Line Primary Destinations */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center justify-center gap-0.5 xl:gap-2 min-w-0 shrink-0"
          >
            <button
              type="button"
              data-testid="nav-valuation-link"
              onClick={() => handleNav('/laundromat-valuation-calculator')}
              className={navItemClass(isValuationActive)}
            >
              Value a Store
            </button>

            <button
              type="button"
              data-testid="nav-buy-link"
              onClick={() => handleNav('/buy')}
              className={navItemClass(isBuyIntakeActive)}
            >
              Buy
            </button>

            <button
              type="button"
              data-testid="nav-sell-bov-link"
              onClick={() => handleNav('/sell-your-laundromat')}
              className={navItemClass(isSellAdvisoryActive)}
            >
              Sell
            </button>

            <button
              type="button"
              data-testid="nav-funding-link"
              onClick={() => handleNav('/funding')}
              className={navItemClass(isFundingActive)}
            >
              Funding
            </button>

            <button
              type="button"
              data-testid="nav-pricing-link"
              onClick={() => handleNav('/pricing')}
              className={navItemClass(isPricingActive)}
            >
              Pricing
            </button>

            {/* Single Organized Tools Dropdown */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={dealToolsOpen}
                aria-haspopup="menu"
                data-testid="nav-deal-tools-trigger"
                onClick={() => {
                  setAccountOpen(false);
                  setDealToolsOpen((prev) => !prev);
                }}
                className={navItemClass(isDealToolsActive || dealToolsOpen)}
              >
                <span>Tools</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    dealToolsOpen ? 'rotate-180 text-[#C8A661]' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {dealToolsOpen && (
                <div
                  role="menu"
                  aria-label="Tools menu"
                  data-testid="nav-deal-tools-menu"
                  className="absolute right-0 xl:left-1/2 xl:-translate-x-1/2 top-full mt-2 w-[540px] max-w-[calc(100vw-2rem)] rounded-xl bg-[#0D1A2E] border border-white/10 shadow-[0_24px_48px_-16px_rgba(4,9,20,0.85)] p-3.5 z-50 grid grid-cols-2 gap-4"
                >
                  {dealToolsColumns.map((col) => (
                    <div key={col.heading} className="space-y-1">
                      <div className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold text-[#C8A661]">
                        {col.heading}
                      </div>
                      {col.items.map((item) => (
                        <button
                          key={item.path}
                          type="button"
                          role="menuitem"
                          onClick={() => handleNav(item.path)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            item.active
                              ? 'bg-[#C8A661]/15 text-[#E5C989]'
                              : 'text-slate-200 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold leading-tight">
                              {item.label}
                            </span>
                            <span className="block text-[11px] text-slate-400 truncate mt-0.5">
                              {item.desc}
                            </span>
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  ))}
                  <div className="col-span-2 pt-2.5 mt-0.5 border-t border-white/10 flex items-center justify-between px-2.5 text-[11px] text-slate-400">
                    <span>Brokerage executed by Grand Stage Exits</span>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNav('/about')}
                      className="font-semibold text-[#E5C989] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      About &amp; Lineage →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Right: Minimal Utility Area (Account Dropdown with Consolidated Credits OR Sign In + Get Free BOV) */}
          <div className="flex items-center gap-2.5 shrink-0">
            {isAuthenticated ? (
              <div className="hidden lg:flex items-center gap-2.5 shrink-0">
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={accountOpen}
                    aria-haspopup="menu"
                    data-testid="header-account-trigger"
                    onClick={() => {
                      setDealToolsOpen(false);
                      setAccountOpen((prev) => !prev);
                    }}
                    className="h-9 pl-1.5 pr-2.5 rounded-full bg-[#0F172A] hover:bg-[#16233B] border border-slate-700 hover:border-[#C8A661]/70 inline-flex items-center gap-2 text-xs font-semibold text-white whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] cursor-pointer"
                  >
                    {firebaseUser?.photoURL ? (
                      <img
                        src={firebaseUser.photoURL}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-6 h-6 rounded-full object-cover border border-[#C8A661]/50 shrink-0"
                      />
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-[#C8A661]/20 border border-[#C8A661]/60 text-[#E5C989] text-[10px] font-bold flex items-center justify-center shrink-0">
                        {userInitials}
                      </span>
                    )}
                    <span className="max-w-[120px] truncate">{shortAccountLabel}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold uppercase leading-none ${planBadgeClasses(
                        planBadge
                      )}`}
                    >
                      {planBadge}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                        accountOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {accountOpen && (
                    <div
                      role="menu"
                      aria-label="Account menu"
                      data-testid="header-account-menu"
                      className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg bg-[#0F172A] border border-slate-700/90 shadow-2xl overflow-hidden z-50"
                    >
                      <div className="px-3.5 py-3 bg-[#0A1628] border-b border-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                            Signed In Account
                          </span>
                          <span
                            data-testid="header-plan-badge"
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold uppercase ${planBadgeClasses(
                              planBadge
                            )}`}
                          >
                            {planBadge} Plan
                          </span>
                        </div>
                        <div className="text-xs font-mono text-white truncate" title={effectiveEmail || ''}>
                          {effectiveEmail}
                        </div>
                      </div>

                      {actionError && (
                        <div
                          role="alert"
                          className="mx-2.5 mt-2.5 p-2.5 rounded-md bg-red-950/60 border border-red-500/45 text-[11px] text-red-200 flex items-start gap-2"
                        >
                          <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{actionError}</span>
                        </div>
                      )}

                      <div className="p-2 space-y-1">
                        {/* Consolidated Credits / Buy Pack Pill inside Account Dropdown */}
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="header-buy-credits-menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            openCreditPackModal();
                          }}
                          className="w-full text-left px-3 py-2.5 rounded-md bg-[#0A1628] border border-[#C8A661]/45 hover:border-[#C8A661] text-xs font-semibold text-[#E5C989] hover:text-white flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2 font-mono tabular-nums">
                            <Coins className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                            <span>Credits: {hasUnlimitedCredits ? '∞' : cleanbiCredits}</span>
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase text-[#C8A661]">
                            <Plus className="w-3 h-3" aria-hidden="true" />
                            <span>Buy Pack</span>
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          data-testid="header-manage-billing"
                          onClick={() => void handleManageBilling()}
                          disabled={portalLoading}
                          className="w-full text-left px-3 py-2 rounded-md text-xs font-semibold text-slate-200 hover:text-white hover:bg-slate-800/80 disabled:opacity-60 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2">
                            {portalLoading ? (
                              <Loader2 className="w-3.5 h-3.5 text-[#C8A661] animate-spin" aria-hidden="true" />
                            ) : (
                              <CreditCard className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                            )}
                            <span>{portalLoading ? 'Opening Billing Portal...' : 'Manage Billing'}</span>
                          </span>
                        </button>

                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              role="menuitem"
                              data-testid="header-email-desk"
                              onClick={() => handleNav('/broker/crm?tab=email-automation')}
                              className="w-full text-left px-3 py-2 rounded-md text-xs font-semibold text-emerald-300 hover:text-white hover:bg-slate-800/80 flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                              <span>Email Desk &amp; Team OTP</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              data-testid="header-broker-crm"
                              onClick={() => handleNav('/broker/crm')}
                              className="w-full text-left px-3 py-2 rounded-md text-xs font-semibold text-[#E5C989] hover:text-white hover:bg-slate-800/80 flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <Building2 className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                              <span>Broker CRM</span>
                            </button>
                          </>
                        )}

                        <div className="my-1 border-t border-slate-800" />

                        <button
                          type="button"
                          role="menuitem"
                          data-testid="header-sign-out"
                          onClick={() => void handleSignOut()}
                          className="w-full text-left px-3 py-2 rounded-md text-xs font-semibold text-slate-300 hover:text-red-300 hover:bg-red-950/35 flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="hidden lg:flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  data-testid="header-sign-in"
                  onClick={handleSignIn}
                  className="h-9 px-3 rounded-md text-[13px] font-semibold text-slate-300 hover:text-white hover:bg-white/5 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  data-testid="header-free-bov-cta"
                  onClick={() => handleNav('/laundromat-valuation-calculator')}
                  className="h-9 px-4 rounded-lg bg-[#C8A661] hover:bg-[#D6B573] text-[#0A1628] text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
                >
                  <span>Free valuation</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Mobile Primary CTA (Logged-Out Only) + Minimal Hamburger */}
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => handleNav('/laundromat-valuation-calculator')}
                className="lg:hidden min-h-[44px] px-3.5 py-1.5 rounded-lg bg-[#C8A661] hover:bg-[#D6B573] text-[#0A1628] text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                Free valuation
              </button>
            )}
            <button
              type="button"
              data-testid="header-mobile-menu-toggle"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="lg:hidden min-h-[44px] min-w-[44px] p-2 rounded-md border border-slate-700 bg-[#0F172A] text-white hover:border-[#C8A661] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              {mobileOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Non-blocking inline error bar for desktop sign-in errors */}
        {actionError && !accountOpen && !mobileOpen && (
          <div
            role="alert"
            className="bg-red-950/95 border-b border-red-500/40 px-4 py-2 text-xs text-red-200 flex items-center justify-center gap-2"
          >
            <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="ml-2 text-red-300 hover:text-white underline text-[11px]"
            >
              Dismiss
            </button>
          </div>
        )}
      </header>

      {/* Full-Height Dark-Glass Mobile Slide-Out Drawer (390px zero-overflow) */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
          data-testid="mobile-nav-drawer"
          className="lg:hidden fixed inset-0 z-50 flex justify-end"
        >
          {/* Dark-glass backdrop */}
          <div
            className="fixed inset-0 bg-[#040914]/80 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />

          {/* Slide-out panel */}
          <div className="relative z-10 w-full max-w-[320px] h-full bg-[#0A1628]/98 backdrop-blur-xl border-l border-slate-800 text-white flex flex-col shadow-2xl overflow-y-auto pb-safe">
            {/* Drawer Header */}
            <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-md bg-white/95 border border-[#C8A661]/40 overflow-hidden flex items-center justify-center shrink-0">
                  <img
                    src={LOGO_ASSETS.icon}
                    alt=""
                    width={28}
                    height={28}
                    decoding="async"
                    className="w-full h-full object-contain scale-125"
                  />
                </span>
                <span className="text-sm font-extrabold tracking-tight text-white truncate">
                  WASHBIZHUB
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="min-h-[44px] min-w-[44px] rounded-md border border-slate-700 bg-[#0F172A] text-slate-200 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Drawer Nav Links */}
            <nav aria-label="Mobile primary navigation" className="flex-1 px-4 py-5 space-y-5">
              {/* Primary Destinations */}
              <div className="space-y-1">
                <div className="px-2.5 pb-1 text-[11px] font-semibold text-[#C8A661]">
                  Start Here
                </div>
                {[
                  { label: 'Value a Store', path: '/laundromat-valuation-calculator', active: isValuationActive },
                  { label: 'Buy a Laundromat', path: '/buy', active: isBuyIntakeActive },
                  { label: 'Sell a Laundromat', path: '/sell-your-laundromat', active: isSellAdvisoryActive },
                  { label: 'Funding & SBA Loans', path: '/funding', active: isFundingActive },
                  { label: 'Pricing & Plans', path: '/pricing', active: isPricingActive },
                ].map((navItem) => (
                  <button
                    key={navItem.path}
                    type="button"
                    onClick={() => handleNav(navItem.path)}
                    className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                      navItem.active
                        ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                        : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                    }`}
                  >
                    <span>{navItem.label}</span>
                  </button>
                ))}
              </div>

              {/* Deal Tools Group */}
              <div className="pt-4 border-t border-slate-800 space-y-1">
                <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400">
                  Tools &amp; Resources
                </div>
                {dealToolsItems.map((item) => (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => handleNav(item.path)}
                    className={`w-full min-h-[42px] text-left px-3 py-2 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                      item.active
                        ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                        : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              {/* Account / Auth Section */}
              <div className="pt-4 border-t border-slate-800 space-y-3">
                <div className="px-2.5 text-[11px] font-semibold text-slate-400">
                  Account
                </div>

                {actionError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-950/60 border border-red-500/45 text-xs text-red-200 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{actionError}</span>
                  </div>
                )}

                {isAuthenticated ? (
                  <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-white truncate">
                        {effectiveEmail}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold uppercase shrink-0 ${planBadgeClasses(
                          planBadge
                        )}`}
                      >
                        {planBadge}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileOpen(false);
                          openCreditPackModal();
                        }}
                        className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0A1628] border border-[#C8A661]/45 hover:border-[#C8A661] text-xs font-semibold text-[#E5C989] flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Coins className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                          <span className="font-mono tabular-nums">
                            Credits: {hasUnlimitedCredits ? '∞' : cleanbiCredits}
                          </span>
                        </span>
                        <span className="text-[10px] font-bold uppercase text-[#C8A661]">
                          + Buy Pack
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleManageBilling()}
                        disabled={portalLoading}
                        className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0A1628] border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-white flex items-center gap-2 transition-colors"
                      >
                        {portalLoading ? (
                          <Loader2 className="w-4 h-4 text-[#C8A661] animate-spin" aria-hidden="true" />
                        ) : (
                          <CreditCard className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                        )}
                        <span>{portalLoading ? 'Opening Billing Portal...' : 'Manage Billing'}</span>
                      </button>

                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleNav('/broker/crm?tab=email-automation')}
                            className="w-full min-h-[42px] px-3 py-2 rounded-md bg-emerald-500/15 border border-emerald-500/45 text-xs font-bold text-emerald-300 flex items-center gap-2"
                          >
                            <Mail className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                            <span>Email Desk &amp; Team OTP</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNav('/broker/crm')}
                            className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#C8A661]/15 border border-[#C8A661]/45 text-xs font-bold text-[#E5C989] flex items-center gap-2"
                          >
                            <Building2 className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                            <span>Broker CRM</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="w-full min-h-[42px] px-3 py-2 rounded-md border border-slate-800 hover:border-red-500/40 text-xs font-semibold text-slate-300 hover:text-red-300 flex items-center gap-2 transition-colors"
                      >
                        <LogOut className="w-4 h-4" aria-hidden="true" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => handleNav('/laundromat-valuation-calculator')}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-extrabold flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>Free valuation</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleSignIn}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0F172A] border border-slate-700 hover:border-[#C8A661] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <LogIn className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Sign In</span>
                    </button>
                  </div>
                )}
              </div>
            </nav>

            {/* Drawer Footer */}
            <div className="px-4 py-4 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between gap-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => handleNav('/contact')}
                className="hover:text-white underline underline-offset-4"
              >
                Contact &amp; Support
              </button>
              <button
                type="button"
                onClick={() => handleNav('/refund-policy')}
                className="hover:text-white underline underline-offset-4"
              >
                30-Day Guarantee
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
