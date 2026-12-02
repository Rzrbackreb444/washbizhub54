import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  fetchFirestoreUserRole,
  isAuthorizedAdminUser,
  trackPageView,
} from './lib/firebase';
import { recordSiteVisitBeacon } from './lib/site-analytics';
import ErrorBoundary from './components/ErrorBoundary';
import SeoHead from './components/SeoHead';
import { SEO_METADATA } from './config/seoMetadata';
import {
  extractBlogSlug,
  extractErrorCodeSlug,
  extractMarketSlug,
  getCanonicalComplianceRedirect,
  resolvePublicRoute,
} from './lib/public-routes';
import { getErrorCodeBySlug } from './config/error-code-slugs';
import { getMetroMarketBySlug } from './config/metro-markets';
import {
  buildBrokeragePageJsonLd,
  buildBuildoutCalculatorJsonLd,
  buildCalculatorJsonLd,
  buildFundingJsonLd,
  buildHomepageJsonLd,
  buildPricingJsonLd,
  buildTemplatesJsonLd,
  buildTrustPageJsonLd,
} from './lib/seo-schemas';
import {
  buildSimProPrefillFromListing,
  type MarketplaceListing,
} from './engines/marketplace-matching';
import { useActiveDeal } from './context/ActiveDealContext';

// Route-level code splitting: visitors on / never download /broker, Recharts, Marketplace, or secondary routes
const PublicHomepageView = lazy(() => import('./components/PublicHomepageView'));
const BrokerWorkspaceApp = lazy(() => import('./components/broker/BrokerWorkspaceApp'));
const MarketplaceView = lazy(() => import('./components/marketplace/MarketplaceView'));
const PublicSellerIntakeView = lazy(() => import('./components/PublicSellerIntakeView'));
const FundingPage = lazy(() => import('./pages/FundingPage'));
const TemplatesPage = lazy(() => import('./pages/TemplatesPage'));
const BuildoutCalculatorPage = lazy(() => import('./pages/BuildoutCalculatorPage'));
const PricingPageView = lazy(() => import('./components/PricingPageView'));
const ResourcesBlogView = lazy(() => import('./components/ResourcesBlogView'));
const BlogArticleView = lazy(() => import('./components/BlogArticleView'));
const FaultCodesHubPage = lazy(() => import('./pages/FaultCodesHubPage'));
const MetroMarketsPage = lazy(() => import('./pages/MetroMarketsPage'));
const MachineScannerPage = lazy(() => import('./pages/MachineScannerPage'));
const EquipmentComparePage = lazy(() => import('./pages/EquipmentComparePage'));
const CalculatorsView = lazy(() => import('./components/CalculatorsView'));
const Header = lazy(() => import('./components/Header'));
const DirectAnswerBox = lazy(() => import('./components/DirectAnswerBox'));
const GlobalPublicFooter = lazy(() => import('./components/GlobalPublicFooter'));
const PrivacyPolicyView = lazy(() => import('./components/PrivacyPolicyView'));
const TermsOfServiceView = lazy(() => import('./components/TermsOfServiceView'));
const RefundPolicyView = lazy(() => import('./components/RefundPolicyView'));
const ContactSupportView = lazy(() => import('./components/ContactSupportView'));
const UnsubscribeView = lazy(() => import('./components/UnsubscribeView'));
const NotFoundView = lazy(() => import('./components/NotFoundView'));

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen bg-[#07101F] text-slate-300 flex items-center justify-center p-6"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <div
          className="w-8 h-8 rounded-full border-2 border-[#C8A661]/30 border-t-[#C8A661] animate-spin"
          aria-hidden="true"
        />
        <span className="text-xs font-mono uppercase tracking-widest text-slate-400">
          Loading WashBizHub...
        </span>
      </div>
    </div>
  );
}

export default function App() {
  const { updateSimProInput, updateLevers, levers } = useActiveDeal();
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
          document.getElementById(nextHashRaw)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    } else if (nextHashRaw) {
      document.getElementById(nextHashRaw)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    () => isAuthorizedAdminUser(user, firestoreRole),
    [user, firestoreRole]
  );

  const activeRoute = resolvePublicRoute(pathname);
  const getIdToken = useMemo(() => (user ? () => user.getIdToken() : undefined), [user]);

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
      navigateTo('/laundromat-valuation-calculator');
    },
    [levers.valueAddChips, navigateTo, updateLevers, updateSimProInput]
  );

  function renderActiveRoute() {
    switch (activeRoute) {
      case 'home':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.home.title}
              description={SEO_METADATA.home.description}
              canonicalPath={SEO_METADATA.home.canonicalPath}
              jsonLd={buildHomepageJsonLd()}
            />
            <PublicHomepageView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
              emailVerified={user?.emailVerified ?? false}
              userRole={firestoreRole}
              getIdToken={getIdToken}
            />
          </>
        );

      case 'pricing':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.pricing.title}
              description={SEO_METADATA.pricing.description}
              canonicalPath={SEO_METADATA.pricing.canonicalPath}
              jsonLd={buildPricingJsonLd()}
            />
            <PricingPageView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
            />
          </>
        );

      case 'blog':
        return (
          <ResourcesBlogView
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={user?.email ?? null}
          />
        );

      case 'blog-post': {
        const blogSlug = extractBlogSlug(pathname) ?? '';
        return (
          <BlogArticleView
            slug={blogSlug}
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={user?.email ?? null}
          />
        );
      }

      case 'error-codes':
        return (
          <FaultCodesHubPage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={user?.email ?? null}
          />
        );

      case 'error-code-detail': {
        const codeSlug = extractErrorCodeSlug(pathname) ?? '';
        if (!getErrorCodeBySlug(codeSlug)) {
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
                userEmail={user?.email ?? null}
              />
            </>
          );
        }
        return (
          <FaultCodesHubPage
            slug={codeSlug}
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={user?.email ?? null}
          />
        );
      }

      case 'markets':
        return (
          <MetroMarketsPage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={user?.email ?? null}
          />
        );

      case 'market-detail': {
        const marketSlug = extractMarketSlug(pathname) ?? '';
        if (!getMetroMarketBySlug(marketSlug)) {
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
                userEmail={user?.email ?? null}
              />
            </>
          );
        }
        return (
          <MetroMarketsPage
            slug={marketSlug}
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={user?.email ?? null}
          />
        );
      }

      case 'machine-scanner':
        return (
          <MachineScannerPage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={user?.email ?? null}
          />
        );

      case 'equipment-compare':
        return (
          <EquipmentComparePage
            onNavigate={navigateTo}
            isAdmin={isAdmin}
            userEmail={user?.email ?? null}
          />
        );

      case 'buyers':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.buyers.title}
              description={SEO_METADATA.buyers.description}
              canonicalPath={SEO_METADATA.buyers.canonicalPath}
              jsonLd={buildBrokeragePageJsonLd('buyers')}
            />
            <MarketplaceView
              onNavigate={navigateTo}
              onAnalyzeListing={handleAnalyzeListing}
              onGradeExactAddress={(exactAddress: string) => {
                navigateTo(`/?address=${encodeURIComponent(exactAddress)}`);
              }}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
            />
          </>
        );

      case 'sellers':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.sellers.title}
              description={SEO_METADATA.sellers.description}
              canonicalPath={SEO_METADATA.sellers.canonicalPath}
              jsonLd={buildBrokeragePageJsonLd('sellers')}
            />
            <PublicSellerIntakeView
              onOpenBrokerDesk={() => navigateTo('/broker')}
              onOpenHomepage={() => navigateTo('/')}
              onOpenPublicBuyers={() => navigateTo('/buy-a-laundromat')}
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
            />
          </>
        );

      case 'funding':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.funding.title}
              description={SEO_METADATA.funding.description}
              canonicalPath={SEO_METADATA.funding.canonicalPath}
              jsonLd={buildFundingJsonLd()}
            />
            <FundingPage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
              emailVerified={user?.emailVerified ?? false}
              userRole={firestoreRole}
            />
          </>
        );

      case 'buildout':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.buildout.title}
              description={SEO_METADATA.buildout.description}
              canonicalPath={SEO_METADATA.buildout.canonicalPath}
              jsonLd={buildBuildoutCalculatorJsonLd()}
            />
            <BuildoutCalculatorPage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
              emailVerified={user?.emailVerified ?? false}
              userRole={firestoreRole}
            />
          </>
        );

      case 'templates':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.templates.title}
              description={SEO_METADATA.templates.description}
              canonicalPath={SEO_METADATA.templates.canonicalPath}
              jsonLd={buildTemplatesJsonLd()}
            />
            <TemplatesPage
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
              getIdToken={getIdToken}
            />
          </>
        );

      case 'simulator':
        return (
          <div className="min-h-screen flex flex-col bg-[#F4F7FA] text-slate-900">
            <SeoHead
              title={SEO_METADATA.calculator.title}
              description={SEO_METADATA.calculator.description}
              canonicalPath={SEO_METADATA.calculator.canonicalPath}
              jsonLd={buildCalculatorJsonLd()}
            />
            <Header
              activePath="/laundromat-valuation-calculator"
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
            />
            <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
              {SEO_METADATA.calculator.directAnswer && (
                <DirectAnswerBox
                  heading={SEO_METADATA.calculator.directAnswerHeading}
                  summary={SEO_METADATA.calculator.directAnswer}
                />
              )}
              <CalculatorsView
                onOpenBrokerDossier={() => navigateTo('/broker?tab=deal-dossier')}
                isBrokerAdmin={isAdmin}
                userEmail={user?.email ?? null}
                emailVerified={user?.emailVerified ?? false}
                userRole={firestoreRole}
              />
            </main>
            <GlobalPublicFooter onNavigate={navigateTo} />
          </div>
        );

      case 'privacy':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.privacy.title}
              description={SEO_METADATA.privacy.description}
              canonicalPath={SEO_METADATA.privacy.canonicalPath}
              jsonLd={buildTrustPageJsonLd('privacy')}
            />
            <PrivacyPolicyView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
            />
          </>
        );

      case 'tos':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.tos.title}
              description={SEO_METADATA.tos.description}
              canonicalPath={SEO_METADATA.tos.canonicalPath}
              jsonLd={buildTrustPageJsonLd('tos')}
            />
            <TermsOfServiceView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
            />
          </>
        );

      case 'refund-policy':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.refundPolicy.title}
              description={SEO_METADATA.refundPolicy.description}
              canonicalPath={SEO_METADATA.refundPolicy.canonicalPath}
              jsonLd={buildTrustPageJsonLd('refundPolicy')}
            />
            <RefundPolicyView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
            />
          </>
        );

      case 'contact':
        return (
          <>
            <SeoHead
              title={SEO_METADATA.contact.title}
              description={SEO_METADATA.contact.description}
              canonicalPath={SEO_METADATA.contact.canonicalPath}
              jsonLd={buildTrustPageJsonLd('contact')}
            />
            <ContactSupportView
              onNavigate={navigateTo}
              isAdmin={isAdmin}
              userEmail={user?.email ?? null}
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
              userEmail={user?.email ?? null}
            />
          </>
        );

      case 'broker':
      default:
        return (
          <BrokerWorkspaceApp
            onNavigate={navigateTo}
            user={user}
            firestoreRole={firestoreRole}
            authReady={authReady}
            isAdmin={isAdmin}
          />
        );
    }
  }

  return (
    <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<RouteLoadingFallback />}>{renderActiveRoute()}</Suspense>
    </ErrorBoundary>
  );
}
