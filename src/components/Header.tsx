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
  Menu,
  Plus,
  Store,
  Users,
  X,
} from 'lucide-react';
import { BRAND_NAME, LOGO_ASSETS } from '../config/brand-constants';
import { useCredits } from '../context/CreditsContext';
import {
  auth,
  fetchFirestoreUserRole,
  isAuthorizedAdminUser,
  signInWithGoogle,
  signOutAdmin,
} from '../lib/firebase';

export const AADVANTAGE_QUOTE_URL =
  'https://go.laundry.equipment/laundromat-fb-group-aadvantage-laundry';

export type AccountPlanBadge = 'Free' | 'Pro' | 'Broker';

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
  if (plan === 'Broker') {
    return 'border-[#C8A661]/60 bg-[#C8A661]/20 text-[#E5C989]';
  }
  if (plan === 'Pro') {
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
  const [buySellOpen, setBuySellOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [firestoreRole, setFirestoreRole] = useState<string | null>(null);
  const [stripePlan, setStripePlan] = useState<'pro_monthly' | 'broker_elite' | null>(null);

  const [signingIn, setSigningIn] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const {
    credits: cleanbiCredits,
    unlimited: hasUnlimitedCredits,
    openCreditPackModal,
  } = useCredits();

  const headerRef = useRef<HTMLElement | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const hoverOpenedAtRef = useRef<number>(0);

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
        setBuySellOpen(false);
        setAccountOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setBuySellOpen(false);
        setAccountOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      if (hoverCloseTimerRef.current) {
        window.clearTimeout(hoverCloseTimerRef.current);
      }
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

  const effectiveEmail = firebaseUser?.email ?? userEmailProp ?? null;
  const isAuthenticated = Boolean(firebaseUser || userEmailProp);

  const isAdmin = useMemo(() => {
    if (firebaseUser) {
      return isAuthorizedAdminUser(firebaseUser, firestoreRole) || Boolean(isAdminProp);
    }
    return Boolean(isAdminProp);
  }, [firebaseUser, firestoreRole, isAdminProp]);

  const planBadge: AccountPlanBadge = useMemo(() => {
    if (isAdmin || stripePlan === 'broker_elite') return 'Broker';
    if (firestoreRole === 'pro' || stripePlan === 'pro_monthly') return 'Pro';
    return 'Free';
  }, [isAdmin, firestoreRole, stripePlan]);

  const cleanPath = (activePath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const isDealAnalyzerActive =
    cleanPath === '/laundromat-valuation-calculator' ||
    cleanPath === '/calculators' ||
    cleanPath === '/simulator';
  const isMarketplaceActive =
    cleanPath === '/marketplace' ||
    cleanPath === '/buy-a-laundromat' ||
    cleanPath === '/buyers';
  const isBuySellActive =
    cleanPath === '/sell-your-laundromat' || cleanPath === '/sellers';
  const isTemplatesActive = cleanPath === '/templates' || cleanPath === '/workbooks';
  const isBuildoutActive = cleanPath === '/laundromat-buildout-calculator';
  const isFundingActive = cleanPath === '/funding';
  const isPricingActive = cleanPath === '/pricing';
  const isBlogActive = cleanPath === '/blog' || cleanPath.startsWith('/blog/');

  function closeMenus() {
    setBuySellOpen(false);
    setAccountOpen(false);
    setMobileOpen(false);
    setActionError(null);
  }

  function handleNav(target: string) {
    closeMenus();
    onNavigate(target);
  }

  function handleBuySellMouseEnter() {
    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    if (!buySellOpen) {
      hoverOpenedAtRef.current = Date.now();
    }
    setBuySellOpen(true);
  }

  function handleBuySellMouseLeave() {
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setBuySellOpen(false);
    }, 140);
  }

  async function handleSignIn() {
    if (signingIn) return;
    setActionError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
      setMobileOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        setActionError(msg);
      }
    } finally {
      setSigningIn(false);
    }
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
      await signOutAdmin();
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
    return `relative h-16 px-2 xl:px-3 inline-flex items-center gap-1 text-[13px] xl:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] rounded-sm ${
      active
        ? 'text-white after:content-[""] after:absolute after:left-2 after:right-2 after:bottom-0 after:h-[2px] after:bg-[#C8A661] after:rounded-full'
        : 'text-slate-300 hover:text-white'
    }`;
  }

  const userInitials = getInitials(effectiveEmail, firebaseUser?.displayName);
  const shortAccountLabel = effectiveEmail ? effectiveEmail.split('@')[0].slice(0, 14) : 'Account';

  return (
    <>
      <header
        ref={headerRef}
        data-testid="site-header"
        className="sticky top-0 z-40 h-16 bg-[#0A1628]/95 backdrop-blur-md border-b border-slate-800/90 text-white"
      >
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 lg:gap-4">
          {/* Left: Brand Mark + Wordmark */}
          <button
            type="button"
            onClick={() => handleNav('/')}
            aria-label={`${BRAND_NAME} Home`}
            className="flex items-center gap-2.5 shrink-0 py-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] group"
          >
            <span className="w-8 h-8 rounded-md bg-white/95 border border-[#C8A661]/40 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
              <img
                src={LOGO_ASSETS.icon}
                alt="WashBizHub Mark"
                width={32}
                height={32}
                className="w-full h-full object-contain scale-125"
              />
            </span>
            <span className="flex flex-col text-left leading-none">
              <span className="text-sm sm:text-[15px] font-extrabold tracking-tight text-white group-hover:text-[#E5C989] transition-colors whitespace-nowrap">
                WASHBIZHUB
              </span>
              <span className="hidden sm:block text-[9px] font-mono uppercase tracking-[0.16em] text-[#C8A661] mt-0.5 whitespace-nowrap">
                Underwriting · Funding
              </span>
            </span>
          </button>

          {/* Center: Balanced Single-Line Desktop Navigation Items (1024px–1440px zero-wrap) */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center justify-center gap-0.5 xl:gap-1 min-w-0 shrink-0"
          >
            {/* 1. Marketplace (Flagship Exchange) */}
            <button
              type="button"
              data-testid="nav-marketplace-link"
              onClick={() => handleNav('/marketplace')}
              className={navItemClass(isMarketplaceActive)}
            >
              <span>Marketplace</span>
            </button>

            {/* 2. Deal Analyzer */}
            <button
              type="button"
              onClick={() => handleNav('/laundromat-valuation-calculator')}
              className={navItemClass(isDealAnalyzerActive)}
            >
              Deal Analyzer
            </button>

            {/* 3. Buy / Sell Dropdown */}
            <div
              className="relative shrink-0"
              onMouseEnter={handleBuySellMouseEnter}
              onMouseLeave={handleBuySellMouseLeave}
            >
              <button
                type="button"
                aria-expanded={buySellOpen}
                aria-haspopup="menu"
                data-testid="nav-buy-sell-trigger"
                onClick={() => {
                  setAccountOpen(false);
                  if (Date.now() - hoverOpenedAtRef.current < 400) {
                    hoverOpenedAtRef.current = 0;
                    setBuySellOpen(true);
                    return;
                  }
                  setBuySellOpen((prev) => !prev);
                }}
                className={navItemClass(isBuySellActive || buySellOpen)}
              >
                <span>Buy / Sell</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#C8A661] transition-transform ${
                    buySellOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {buySellOpen && (
                <div
                  role="menu"
                  aria-label="Buy or Sell a Laundromat"
                  className="absolute left-0 top-full pt-1.5 w-72 z-50"
                >
                  <div className="rounded-lg bg-[#0F172A] border border-slate-700/90 shadow-2xl p-2 space-y-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNav('/marketplace')}
                      className={`w-full text-left p-2.5 rounded-md flex items-start gap-3 transition-colors ${
                        isMarketplaceActive
                          ? 'bg-[#C8A661]/15 border border-[#C8A661]/40'
                          : 'hover:bg-slate-800/80 border border-transparent'
                      }`}
                    >
                      <Users className="w-4 h-4 text-[#C8A661] mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white whitespace-nowrap">
                          Laundromat Marketplace
                        </div>
                        <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                          Browse listings, sign instant Mutual NDAs &amp; set Smart Match alerts.
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNav('/sell-your-laundromat')}
                      className={`w-full text-left p-2.5 rounded-md flex items-start gap-3 transition-colors ${
                        cleanPath === '/sell-your-laundromat'
                          ? 'bg-[#C8A661]/15 border border-[#C8A661]/40'
                          : 'hover:bg-slate-800/80 border border-transparent'
                      }`}
                    >
                      <Store className="w-4 h-4 text-[#2BB5B2] mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white whitespace-nowrap">
                          Sell Your Laundromat
                        </div>
                        <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                          Confidential valuation &amp; direct proof-of-funds buyer match.
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 4. Templates */}
            <button
              type="button"
              onClick={() => handleNav('/templates')}
              className={navItemClass(isTemplatesActive)}
            >
              Templates
            </button>

            {/* 5. Funding */}
            <button
              type="button"
              onClick={() => handleNav('/funding')}
              className={navItemClass(isFundingActive)}
            >
              Funding
            </button>

            {/* 5. Pricing */}
            <button
              type="button"
              onClick={() => handleNav('/pricing')}
              className={navItemClass(isPricingActive)}
            >
              Pricing
            </button>

            {/* 6. Blog */}
            <button
              type="button"
              onClick={() => handleNav('/blog')}
              className={navItemClass(isBlogActive)}
            >
              Blog
            </button>
          </nav>

          {/* Right: Auth / Account Dropdown + Primary CTA + Mobile Hamburger */}
          <div className="flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <div className="hidden lg:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="header-credits-pill"
                  onClick={() => openCreditPackModal()}
                  title="CLEANBI™ Credit Balance — Buy 5-Grade ($49) or 15-Grade ($119) Packs"
                  className="h-9 px-2.5 rounded-md bg-[#0F172A] hover:bg-[#16233B] border border-[#C8A661]/45 hover:border-[#C8A661] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                >
                  <Coins className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    Credits: {hasUnlimitedCredits ? '∞' : cleanbiCredits}
                  </span>
                  <span className="text-[10px] font-bold text-[#C8A661] pl-1 border-l border-slate-700">
                    + Buy Pack
                  </span>
                </button>
                <div className="relative">
                <button
                  type="button"
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  data-testid="header-account-trigger"
                  onClick={() => {
                    setBuySellOpen(false);
                    setAccountOpen((prev) => !prev);
                  }}
                  className="h-9 pl-1.5 pr-2.5 rounded-full bg-[#0F172A] hover:bg-[#16233B] border border-slate-700 hover:border-[#C8A661]/70 inline-flex items-center gap-2 text-xs font-semibold text-white whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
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
                  <span className="max-w-[110px] truncate">{shortAccountLabel}</span>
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
                    className="absolute right-0 top-full mt-2 w-72 rounded-lg bg-[#0F172A] border border-slate-700/90 shadow-2xl overflow-hidden z-50"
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

                    <div className="p-1.5 space-y-1">
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="header-buy-credits-menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          openCreditPackModal();
                        }}
                        className="w-full text-left px-3 py-2 rounded-md text-xs font-semibold text-[#E5C989] hover:text-white hover:bg-slate-800/80 flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Coins className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                          <span>CLEANBI™ Credits ({hasUnlimitedCredits ? '∞' : cleanbiCredits})</span>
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
                        className="w-full text-left px-3 py-2 rounded-md text-xs font-semibold text-slate-200 hover:text-white hover:bg-slate-800/80 disabled:opacity-60 flex items-center justify-between gap-2 transition-colors"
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
                        <button
                          type="button"
                          role="menuitem"
                          data-testid="header-broker-crm"
                          onClick={() => handleNav('/broker')}
                          className="w-full text-left px-3 py-2 rounded-md text-xs font-semibold text-[#E5C989] hover:text-white hover:bg-slate-800/80 flex items-center gap-2 transition-colors"
                        >
                          <Building2 className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                          <span>Broker CRM</span>
                        </button>
                      )}

                      <div className="my-1 border-t border-slate-800" />

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="header-sign-out"
                        onClick={() => void handleSignOut()}
                        className="w-full text-left px-3 py-2 rounded-md text-xs font-semibold text-slate-300 hover:text-red-300 hover:bg-red-950/35 flex items-center gap-2 transition-colors"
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
              <div className="hidden lg:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="header-credits-guest-pill"
                  onClick={() => openCreditPackModal()}
                  title="Buy CLEANBI™ 5-Grade ($49) or 15-Grade ($119) Credit Packs"
                  className="h-9 px-2.5 rounded-md bg-[#0F172A] hover:bg-[#16233B] border border-[#C8A661]/45 hover:border-[#C8A661] inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5C989] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                >
                  <Coins className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span>+ Buy Pack</span>
                </button>
                <button
                  type="button"
                  data-testid="header-sign-in"
                  onClick={() => void handleSignIn()}
                  disabled={signingIn}
                  className="h-9 px-3 rounded-md text-xs xl:text-[13px] font-semibold text-slate-300 hover:text-white hover:bg-white/5 border border-transparent hover:border-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                >
                  {signingIn ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C8A661]" aria-hidden="true" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  )}
                  <span>{signingIn ? 'Signing In...' : 'Sign In'}</span>
                </button>
                <button
                  type="button"
                  data-testid="header-analyze-cta"
                  onClick={() => handleNav('/laundromat-valuation-calculator')}
                  className="h-9 px-3.5 xl:px-4 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs xl:text-[13px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <span>Analyze a Deal</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Mobile Primary CTA + Hamburger */}
            <button
              type="button"
              onClick={() => handleNav('/laundromat-valuation-calculator')}
              className="lg:hidden min-h-[42px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors"
            >
              Analyze Deal
            </button>
            <button
              type="button"
              data-testid="header-mobile-menu-toggle"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="lg:hidden min-h-[44px] min-w-[44px] p-2 rounded-md border border-slate-700 bg-[#0F172A] text-white hover:border-[#C8A661] flex items-center justify-center shrink-0 transition-colors"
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
                    alt="WashBizHub"
                    width={28}
                    height={28}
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
              <div className="space-y-1">
                <div className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-widest text-slate-400">
                  Platform
                </div>
                <button
                  type="button"
                  onClick={() => handleNav('/laundromat-valuation-calculator')}
                  className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                    isDealAnalyzerActive
                      ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span>Deal Analyzer</span>
                  {isDealAnalyzerActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C8A661]" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleNav('/laundromat-buildout-calculator')}
                  className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                    isBuildoutActive
                      ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span>Buildout Calculator</span>
                  {isBuildoutActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C8A661]" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleNav('/marketplace')}
                  className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                    isMarketplaceActive
                      ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span>Laundromat Marketplace</span>
                  {isMarketplaceActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C8A661]" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleNav('/sell-your-laundromat')}
                  className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                    cleanPath === '/sell-your-laundromat'
                      ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span>Sell Your Laundromat</span>
                  {cleanPath === '/sell-your-laundromat' && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C8A661]" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleNav('/templates')}
                  className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                    isTemplatesActive
                      ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span>Templates &amp; Workbooks</span>
                  {isTemplatesActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C8A661]" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleNav('/funding')}
                  className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                    isFundingActive
                      ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span>Funding &amp; Equipment</span>
                  {isFundingActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C8A661]" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleNav('/pricing')}
                  className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                    isPricingActive
                      ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span>Pricing</span>
                  {isPricingActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C8A661]" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleNav('/blog')}
                  className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-between transition-colors ${
                    isBlogActive
                      ? 'bg-[#C8A661]/15 text-[#E5C989] border border-[#C8A661]/45'
                      : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <span>Blog</span>
                  {isBlogActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C8A661]" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Account / Auth Section */}
              <div className="pt-4 border-t border-slate-800 space-y-3">
                <div className="px-2.5 text-[10px] font-mono uppercase tracking-widest text-slate-400">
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
                        <button
                          type="button"
                          onClick={() => handleNav('/broker')}
                          className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#C8A661]/15 border border-[#C8A661]/45 text-xs font-bold text-[#E5C989] flex items-center gap-2"
                        >
                          <Building2 className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                          <span>Broker CRM</span>
                        </button>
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
                      <span>Analyze a Deal</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        openCreditPackModal();
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0F172A] border border-[#C8A661]/45 hover:border-[#C8A661] text-[#E5C989] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Coins className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Buy CLEANBI™ Credit Pack</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignIn()}
                      disabled={signingIn}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0F172A] border border-slate-700 hover:border-[#C8A661] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      {signingIn ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#C8A661]" aria-hidden="true" />
                      ) : (
                        <LogIn className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      )}
                      <span>{signingIn ? 'Signing In...' : 'Sign In'}</span>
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
