import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  fetchFirestoreUserRole,
  isAuthorizedAdminUser,
  trackPageView,
} from './lib/firebase';
import { recordSiteVisitBeacon } from './lib/site-analytics';
import ErrorBoundary from './components/ErrorBoundary';
import OfflineIndicator from './components/OfflineIndicator';
import WasherLoader from './components/WasherLoader';
import SeoHead from './components/SeoHead';
import { BROKER_LANDING_SEO, getRouteSeoMetadataByPath, SEO_METADATA } from './config/seoMetadata';
import RouteSeoHead from './components/RouteSeoHead';
import {
  extractBlogSlug,
  extractErrorCodeSlug,
  extractMarketSlug,
  extractSharedBovToken,
  getCanonicalComplianceRedirect,
  resolvePublicRoute,
} from './lib/public-routes';
import {
  ERROR_CODE_HEADING_BY_SLUG,
  isKnownErrorCodeSlug,
  isKnownMarketSlug,
  MARKET_HEADING_BY_SLUG,
} from './config/route-slug-index';
import {
  buildSimProPrefillFromListing,
  type MarketplaceListing,
} from './engines/marketplace-matching';
import { useActiveDeal } from './context/ActiveDealContext';
import { useOtpAuth } from './context/OtpAuthContext';
import { lazyWithRetry } from './utils/lazyWithRetry';

// Route-level code splitting: visitors on / never download /broker, Recharts, Marketplace, or secondary routes
const PublicHomepageView = lazyWithRetry(() => import('./components/PublicHomepageView'));
const BrokerWorkspaceApp = lazyWithRetry(() => import('./components/broker/BrokerWorkspaceApp'));
const MarketplaceView = lazyWithRetry(() => import('./components/marketplace/MarketplaceView'));
const GrandStageExitsAdvisoryView = lazyWithRetry(
  () => import('./components/GrandStageExitsAdvisoryView')
);
const BuyerIntakePage = lazyWithRetry(() => import('./pages/BuyerIntakePage'));
const FundingPage = lazyWithRetry(() => import('./pages/FundingPage'));
const BusinessValuationView = lazyWithRetry(() => import('./components/BusinessValuationView'));
const AdvertisePage = lazyWithRetry(() => import('./pages/AdvertisePage'));
const TemplatesPage = lazyWithRetry(() => import('./pages/TemplatesPage'));
const SuperstorePage = lazyWithRetry(() => import('./pages/SuperstorePage'));
const DoctrinePage = lazyWithRetry(() => import('./pages/DoctrinePage'));
const EquipmentRetoolPage = lazyWithRetry(() => import('./pages/EquipmentRetoolPage'));
const AboutPage = lazyWithRetry(() => import('./pages/AboutPage'));
const BuildoutCalculatorPage = lazyWithRetry(() => import('./pages/BuildoutCalculatorPage'));
const PricingPageView = lazyWithRetry(() => import('./components/PricingPageView'));
const ResourcesBlogView = lazyWithRetry(() => import('./components/ResourcesBlogView'));
const BlogArticleView = lazyWithRetry(() => import('./components/BlogArticleView'));
const FaultCodesHubPage = lazyWithRetry(() => import('./pages/FaultCodesHubPage'));
const MetroMarketsPage = lazyWithRetry(() => import('./pages/MetroMarketsPage'));
const MachineScannerPage = lazyWithRetry(() => import('./pages/MachineScannerPage'));
const EquipmentComparePage = lazyWithRetry(() => import('./pages/EquipmentComparePage'));
const DueDiligencePage = lazyWithRetry(() => import('./pages/DueDiligencePage'));
const StoreCommandPage = lazyWithRetry(() => import('./pages/StoreCommandPage'));
const UtilityBillScannerPage = lazyWithRetry(() => import('./pages/UtilityBillScannerPage'));
const CalculatorsView = lazyWithRetry(() => import('./components/CalculatorsView'));
const Header = lazyWithRetry(() => import('./components/Header'));
const DirectAnswerBox = lazyWithRetry(() => import('./components/DirectAnswerBox'));
const GlobalPublicFooter = lazyWithRetry(() => import('./components/GlobalPublicFooter'));
const PrivacyPolicyView = lazyWithRetry(() => import('./components/PrivacyPolicyView'));
const TermsOfServiceView = lazyWithRetry(() => import('./components/TermsOfServiceView'));
const RefundPolicyView = lazyWithRetry(() => import('./components/RefundPolicyView'));
const ContactSupportView = lazyWithRetry(() => import('./components/ContactSupportView'));
const UnsubscribeView = lazyWithRetry(() => import('./components/UnsubscribeView'));
const SharedBovDossierPage = lazyWithRetry(() => import('./pages/SharedBovDossierPage'));
const NotFoundView = lazyWithRetry(() => import('./components/NotFoundView'));
// Google Maps (vendor chunk + Maps JS API with places/marker/geometry) loads only
// on routes that render a map or Places autocomplete: home hero, valuation
// calculator, and the broker workspace. SEO/content routes never download it.
const GoogleMapsProvider = lazyWithRetry(() => import('./components/GoogleMapsProvider'));
const MAPS_ROUTES = new Set(['home', 'simulator', 'broker']);

function resolveRouteFallbackHeading(pathname: string): string {
  const clean = pathname.split('?')[0].replace(/\/+$/, '').toLowerCase() || '/';
  const blogSlug = extractBlogSlug(clean);
  if (blogSlug) {
    const words = blogSlug
      .split('-')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    return words.slice(0, 120) || 'WashBizHub Laundromat Underwriting Guide';
  }
  const errorSlug = extractErrorCodeSlug(clean);
  if (errorSlug) {
    const heading = ERROR_CODE_HEADING_BY_SLUG[errorSlug];
    if (heading) {
      return heading.slice(0, 120);
    }
  }
  const marketSlug = extractMarketSlug(clean);
  if (marketSlug) {
    const heading = MARKET_HEADING_BY_SLUG[marketSlug];
    if (heading) {
      return heading;
    }
  }
  if (extractSharedBovToken(pathname)) {
    return 'Confidential Broker Opinion of Value (BOV) Dossier';
  }
  const meta = getRouteSeoMetadataByPath(clean);
  return meta.title.replace(/\s*\|\s*WashBizHub.*$/i, '').trim() || 'WashBizHub Laundromat Underwriting';
}

function RouteLoadingFallback({ pathname }: { pathname: string }) {
  const heading = resolveRouteFallbackHeading(pathname);
  return (
    <main
      role="status"
      aria-live="polite"
      className="min-h-screen bg-[#07101F] text-slate-300 flex items-center justify-center p-6"
    >
      <div className="flex flex-col items-center gap-3 text-center max-w-xl">
        <WasherLoader size="medium" announce={false} className="wbh2-on-dark" />
        <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
          {heading}
        </h1>
      </div>
    </main>
  );
}

export default function App() {
  // Remove the branded boot splash shipped in index.html. A layout effect
  // runs in the same commit that first paints the app (or its Suspense
  // fallback WasherLoader), so the boot washer hands off with no flash.
  useLayoutEffect(() => {
    document.getElementById('wbh-boot-splash')?.remove();
  }, []);

  const { updateSimProInput, updateLevers, levers } = useActiveDeal();
  const { otpUser, isOtpAuthenticated, getUnifiedAuthToken } = useOtpAuth();
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [user, setUser] = useState<User | null>(null);
  const [firestoreRole, setFirestoreRole] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const canonical = getCanonicalComplianceRedirect(pathname);
    if (canonical && window.location.pathname !== canonical) {
      window.history.replaceState(
        {},
        '',
        `${canonical}${window.location.search}${window.location.hash}`
      );
      setPathname(canonical);
      return;
    }
    trackPageView(pathname);
    recordSiteVisitBeacon(pathname);
  }, [pathname]);

  const navigateTo = useCallback((nextPath: string) => {
    const scrollBehavior: ScrollBehavior =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth';
    const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const [withoutHash, nextHashRaw] = nextPath.split('#');
    const [nextPathnameRaw, nextSearchRaw] = (withoutHash || '/').split('?');
    const rawPathname = nextPathnameRaw || '/';
    const canonicalPathname = getCanonicalComplianceRedirect(rawPathname) ?? rawPathname;
    const canonicalFull = `${canonicalPathname}${nextSearchRaw ? `?${nextSearchRaw}` : ''}${
      nextHashRaw ? `#${nextHashRaw}` : ''
    }`;
    if (currentFull !== canonicalFull) {
      window.history.pushState({}, '', canonicalFull);
      setPathname(canonicalPathname);
      if (nextHashRaw) {
        window.setTimeout(() => {
          document.getElementById(nextHashRaw)?.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
        }, 80);
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    } else if (nextHashRaw) {
      document.getElementById(nextHashRaw)?.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setFirestoreRole(null);
      return;
    }
    let cancelled = false;
    fetchFirestoreUserRole(user.uid)
      .then((role) => {
        if (!cancelled) setFirestoreRole(role);
      })
      .catch(() => {
        if (!cancelled) setFirestoreRole(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const isAdmin = useMemo(
    () => isAuthorizedAdminUser(user, firestoreRole) || isOtpAuthenticated,
    [user, firestoreRole, isOtpAuthenticated]
  );

  const effectiveUserEmail = otpUser?.email ?? user?.email ?? null;
  const effectiveEmailVerified = Boolean(otpUser?.verified || user?.emailVerified);
  const effectiveUserRole = otpUser?.role ?? firestoreRole;

  const activeRoute = resolvePublicRoute(pathname);
  const getIdToken = useMemo(
    () =>
      user || isOtpAuthenticated
        ? async () => (await getUnifiedAuthToken()) ?? ''
        : undefined,
    [user, isOtpAuthenticated, getUnifiedAuthToken]
  );

  const handleAnalyzeListing = useCallback(
    (listing: MarketplaceListing, unlockedAddress?: string | null) => {
      const prefill = buildSimProPrefillFromListing(listing, unlockedAddress);
      updateSimProInput(prefill);
      const nextChips = new Set(levers.valueAddChips);
      if (listing.realEstateIncluded) {
        nextChips.add('real_estate_included');
      } else {
        nextChips.delete('real_estate_included');
      }
      if (listing.archetype === 'value_add_retool') {
        nextChips.add('dexter_retool');
      } else {
        nextChips.delete('dexter_retool');
      }
      if (listing.wdfMonthlyRevenue > 0) {
        nextChips.add('wdf');
      }
      updateLevers({ valueAddChips: Array.from(nextChips) });
      navigateTo('/deal-analyzer');
    },
    [levers.valueAddChips, navigateTo, updateLevers, updateSimProInput]
  );

  function renderActiveRoute() {
    switch (activeRoute) {
      case 'home':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.home.title}
              description={SEO_METADATA.home.description}
              canonicalPath={SEO_METADATA.home.canonicalPath}
              jsonLdRequest={{ kind: 'home' }}
            />
            <PublicHomepageView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
              emailVerified={effectiveEmailVerified}
              userRole={effectiveUserRole}
              getIdToken={getIdToken}
            />
          </>
        );

      case 'buy':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.buy.title}
              description={SEO_METADATA.buy.description}
              canonicalPath={SEO_METADATA.buy.canonicalPath}
              jsonLdRequest={{ kind: 'buyer-intake', description: SEO_METADATA.buy.description }}
            />
            <BuyerIntakePage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'pricing':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.pricing.title}
              description={SEO_METADATA.pricing.description}
              canonicalPath={SEO_METADATA.pricing.canonicalPath}
              jsonLdRequest={{ kind: 'pricing' }}
            />
            <PricingPageView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'blog':
        return (
          <ResourcesBlogView
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );

      case 'blog-post': {
        const blogSlug = extractBlogSlug(pathname) ?? '';
        return (
          <BlogArticleView
            slug={blogSlug}
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );
      }

      case 'error-codes':
        return (
          <FaultCodesHubPage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );

      case 'error-code-detail': {
        const codeSlug = extractErrorCodeSlug(pathname) ?? '';
        if (!isKnownErrorCodeSlug(codeSlug)) {
          return (
            <>
              <SeoHead
                title={SEO_METADATA.notFound.title}
                description={SEO_METADATA.notFound.description}
                canonicalPath={SEO_METADATA.notFound.canonicalPath}
                noIndex
              />
              <NotFoundView
                pathname={pathname}
                onNavigate={navigateTo}
                isAdmin={isAdmin}
                userEmail={effectiveUserEmail}
              />
            </>
          );
        }
        return (
          <FaultCodesHubPage
            slug={codeSlug}
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );
      }

      case 'markets':
        return (
          <MetroMarketsPage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );

      case 'market-detail': {
        const marketSlug = extractMarketSlug(pathname) ?? '';
        if (!isKnownMarketSlug(marketSlug)) {
          return (
            <>
              <SeoHead
                title={SEO_METADATA.notFound.title}
                description={SEO_METADATA.notFound.description}
                canonicalPath={SEO_METADATA.notFound.canonicalPath}
                noIndex
              />
              <NotFoundView
                pathname={pathname}
                onNavigate={navigateTo}
                isAdmin={isAdmin}
                userEmail={effectiveUserEmail}
              />
            </>
          );
        }
        return (
          <MetroMarketsPage
            slug={marketSlug}
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );
      }

      case 'machine-scanner':
        return (
          <MachineScannerPage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );

      case 'equipment-compare':
        return (
          <EquipmentComparePage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );

      case 'buyers':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.buyers.title}
              description={SEO_METADATA.buyers.description}
              canonicalPath={SEO_METADATA.buyers.canonicalPath}
              jsonLdRequest={{ kind: 'brokerage', page: 'buyers' }}
            />
            <MarketplaceView
              onNavigate={navigateTo}
              onAnalyzeListing={handleAnalyzeListing}
              onGradeExactAddress={(exactAddress: string) => {
                navigateTo(`/?address=${encodeURIComponent(exactAddress)}`);
              }}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'sellers':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.sellers.title}
              description={SEO_METADATA.sellers.description}
              canonicalPath={SEO_METADATA.sellers.canonicalPath}
              jsonLdRequest={{ kind: 'brokerage', page: 'sellers' }}
            />
            <GrandStageExitsAdvisoryView
              activePath={pathname || '/sell'}
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'business-valuation':
        return (
          <div className="min-h-screen flex flex-col bg-[#F4F7FA] text-slate-900">
            <RouteSeoHead
              title={SEO_METADATA.businessValuation.title}
              description={SEO_METADATA.businessValuation.description}
              canonicalPath={SEO_METADATA.businessValuation.canonicalPath}
              jsonLdRequest={{ kind: 'business-valuation' }}
            />
            <Header
              activePath="/business-valuation"
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
            <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
              <BusinessValuationView onNavigate={navigateTo} />
              {SEO_METADATA.businessValuation.directAnswer && (
                <DirectAnswerBox
                  heading={SEO_METADATA.businessValuation.directAnswerHeading}
                  summary={SEO_METADATA.businessValuation.directAnswer}
                />
              )}
            </main>
            <GlobalPublicFooter onNavigate={navigateTo} />
          </div>
        );

      case 'funding':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.funding.title}
              description={SEO_METADATA.funding.description}
              canonicalPath={SEO_METADATA.funding.canonicalPath}
              jsonLdRequest={{ kind: 'funding' }}
            />
            <FundingPage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
              emailVerified={effectiveEmailVerified}
              userRole={effectiveUserRole}
            />
          </>
        );

      case 'advertise':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.advertise.title}
              description={SEO_METADATA.advertise.description}
              canonicalPath={SEO_METADATA.advertise.canonicalPath}
              jsonLdRequest={{ kind: 'advertise' }}
            />
            <AdvertisePage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'buildout':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.buildout.title}
              description={SEO_METADATA.buildout.description}
              canonicalPath={SEO_METADATA.buildout.canonicalPath}
              jsonLdRequest={{ kind: 'buildout' }}
            />
            <BuildoutCalculatorPage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
              emailVerified={effectiveEmailVerified}
              userRole={effectiveUserRole}
            />
          </>
        );

      case 'templates':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.templates.title}
              description={SEO_METADATA.templates.description}
              canonicalPath={SEO_METADATA.templates.canonicalPath}
              jsonLdRequest={{ kind: 'templates' }}
            />
            <TemplatesPage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
              getIdToken={getIdToken}
            />
          </>
        );

      case 'superstore':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.superstore.title}
              description={SEO_METADATA.superstore.description}
              canonicalPath={SEO_METADATA.superstore.canonicalPath}
              jsonLdRequest={{ kind: 'superstore', description: SEO_METADATA.superstore.description }}
            />
            <SuperstorePage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'doctrine':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.doctrine.title}
              description={SEO_METADATA.doctrine.description}
              canonicalPath={SEO_METADATA.doctrine.canonicalPath}
              jsonLdRequest={{ kind: 'doctrine', description: SEO_METADATA.doctrine.description }}
            />
            <DoctrinePage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'equipment':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.equipment.title}
              description={SEO_METADATA.equipment.description}
              canonicalPath={SEO_METADATA.equipment.canonicalPath}
              jsonLdRequest={{ kind: 'equipment', description: SEO_METADATA.equipment.description }}
            />
            <EquipmentRetoolPage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'about':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.about.title}
              description={SEO_METADATA.about.description}
              canonicalPath={SEO_METADATA.about.canonicalPath}
              jsonLdRequest={{ kind: 'about', description: SEO_METADATA.about.description }}
            />
            <AboutPage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'due-diligence':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.dueDiligence.title}
              description={SEO_METADATA.dueDiligence.description}
              canonicalPath={SEO_METADATA.dueDiligence.canonicalPath}
              jsonLdRequest={{ kind: 'due-diligence' }}
            />
            <DueDiligencePage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'store-command':
        return (
          <StoreCommandPage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );

      case 'utility-bill-scanner':
        return (
          <UtilityBillScannerPage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={effectiveUserEmail}
          />
        );

      case 'simulator': {
        const isDealAnalyzerRoute = pathname.toLowerCase().replace(/\/+$/, '') === '/deal-analyzer';
        const simMeta = isDealAnalyzerRoute ? SEO_METADATA.dealAnalyzer : SEO_METADATA.calculator;
        const simCanonical: '/deal-analyzer' | '/laundromat-valuation-calculator' = isDealAnalyzerRoute
          ? '/deal-analyzer'
          : '/laundromat-valuation-calculator';
        return (
          <div className="min-h-screen flex flex-col bg-[#F4F7FA] text-slate-900">
            <RouteSeoHead
              title={simMeta.title}
              description={simMeta.description}
              canonicalPath={simCanonical}
              jsonLdRequest={{ kind: 'calculator', canonicalPath: simCanonical }}
            />
            <Header
              activePath={simCanonical}
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
            <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
              <CalculatorsView
                defaultTab={isDealAnalyzerRoute ? 'deal_pro' : 'valuation'}
                onOpenBrokerDossier={() => navigateTo('/broker?tab=deal-dossier')}
                onNavigate={navigateTo}
                isBrokerAdmin={isAdmin}
                userEmail={effectiveUserEmail}
                emailVerified={effectiveEmailVerified}
                userRole={effectiveUserRole}
              />
              {/* Plain-language answer stays crawlable for search/AI, but sits below the tool so visitors land on the calculator */}
              {simMeta.directAnswer && (
                <DirectAnswerBox
                  heading={simMeta.directAnswerHeading}
                  summary={simMeta.directAnswer}
                />
              )}
            </main>
            <GlobalPublicFooter onNavigate={navigateTo} />
          </div>
        );
      }

      case 'privacy':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.privacy.title}
              description={SEO_METADATA.privacy.description}
              canonicalPath={SEO_METADATA.privacy.canonicalPath}
              jsonLdRequest={{ kind: 'trust', page: 'privacy' }}
            />
            <PrivacyPolicyView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'tos':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.tos.title}
              description={SEO_METADATA.tos.description}
              canonicalPath={SEO_METADATA.tos.canonicalPath}
              jsonLdRequest={{ kind: 'trust', page: 'tos' }}
            />
            <TermsOfServiceView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'refund-policy':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.refundPolicy.title}
              description={SEO_METADATA.refundPolicy.description}
              canonicalPath={SEO_METADATA.refundPolicy.canonicalPath}
              jsonLdRequest={{ kind: 'trust', page: 'refundPolicy' }}
            />
            <RefundPolicyView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'contact':
        return (
          <>
            <RouteSeoHead
              title={SEO_METADATA.contact.title}
              description={SEO_METADATA.contact.description}
              canonicalPath={SEO_METADATA.contact.canonicalPath}
              jsonLdRequest={{ kind: 'trust', page: 'contact' }}
            />
            <ContactSupportView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'unsubscribe':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.unsubscribe.title}
              description={SEO_METADATA.unsubscribe.description}
              canonicalPath={SEO_METADATA.unsubscribe.canonicalPath}
              noIndex
            />
            <UnsubscribeView onNavigate={navigateTo} />
          </>
        );

      case 'shared-bov': {
        const sharedToken = extractSharedBovToken(pathname) ?? '';
        return (
          <>
            <SeoHead
              title="Private Broker Opinion of Value Dossier | WashBizHub × Grand Stage Exits"
              description="Confidential read-only laundromat Broker Opinion of Value (BOV) dossier with SBA 7(a) bankability, 3-year revenue forecast, and exit playbook."
              canonicalPath="/laundromat-valuation-calculator"
              noIndex
            />
            <SharedBovDossierPage token={sharedToken} onNavigate={navigateTo} />
          </>
        );
      }

      case 'not-found':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.notFound.title}
              description={SEO_METADATA.notFound.description}
              canonicalPath={SEO_METADATA.notFound.canonicalPath}
              noIndex
            />
            <NotFoundView
              pathname={pathname}
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={effectiveUserEmail}
            />
          </>
        );

      case 'broker':
      default: {
        const cleanBrokerPath = pathname.toLowerCase().replace(/\/+$/, '');
        const hasBrokerTabQuery =
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).has('tab');
        if (cleanBrokerPath === '/broker' && !hasBrokerTabQuery) {
          return (
            <>
              <RouteSeoHead
                title={BROKER_LANDING_SEO.title}
                description={BROKER_LANDING_SEO.description}
                canonicalPath={SEO_METADATA.sellers.canonicalPath}
                ogImage={SEO_METADATA.sellers.ogImage}
                jsonLdRequest={{ kind: 'brokerage', page: 'sellers' }}
              />
              <GrandStageExitsAdvisoryView
                activePath="/broker"
                onNavigate={navigateTo}
                isAdmin={isAdmin}
                userEmail={effectiveUserEmail}
              />
            </>
          );
        }
        return (
          <BrokerWorkspaceApp
            onNavigate={navigateTo}
            user={user}
            firestoreRole={effectiveUserRole}
            authReady={authReady}
            isAdmin={isAdmin}
          />
        );
      }
    }
  }

  // SPA route changes move focus to the main region (skipping first load and
  // in-page hash jumps) so keyboard/screen-reader users land on the new page
  // instead of wherever focus happened to be in the previous view.
  const isFirstRouteRef = useRef(true);
  useEffect(() => {
    if (isFirstRouteRef.current) {
      isFirstRouteRef.current = false;
      return;
    }
    if (window.location.hash) return;
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [pathname]);

  const routeContent = renderActiveRoute();

  return (
    <ErrorBoundary resetKey={pathname}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-3 focus:min-h-[44px] focus:inline-flex focus:items-center focus:rounded-lg focus:bg-[#C8A661] focus:text-[#0A1628] focus:text-sm focus:font-bold focus:shadow-lg"
      >
        Skip to main content
      </a>
      <div id="main-content" tabIndex={-1} className="focus:outline-none">
        <Suspense fallback={<RouteLoadingFallback pathname={pathname} />}>
          {MAPS_ROUTES.has(activeRoute) ? (
            <GoogleMapsProvider>{routeContent}</GoogleMapsProvider>
          ) : (
            routeContent
          )}
        </Suspense>
      </div>
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
