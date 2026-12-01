import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Briefcase,
  Building2,
  Calculator,
  Calendar,
  ClipboardCheck,
  Compass,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Landmark,
  Lock,
  LogOut,
  Mail,
  Package,
  Pencil,
  Plus,
  Radar,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  fetchFirestoreUserRole,
  handleFirestoreError,
  isAuthorizedAdminUser,
  OperationType,
  signInWithGoogle,
  signOutAdmin,
  timestampToIso,
  trackPageView,
  WORKSPACE_SCOPE,
} from './lib/firebase';
import BrokerDeskView from './components/BrokerDeskView';
import BuyersCrmTab from './components/broker/BuyersCrmTab';
import LiveDealDossierView from './components/LiveDealDossierView';
import UnderwritingBovView, { type UnderwritingTab } from './components/UnderwritingBovView';
import EmailAutomationView from './components/EmailAutomationView';
import PartnerMenuView from './components/PartnerMenuView';
import PublicBuyerIntakeView from './components/PublicBuyerIntakeView';
import PublicSellerIntakeView from './components/PublicSellerIntakeView';
import PublicHomepageView from './components/PublicHomepageView';
import Header from './components/Header';
import FundingPage from './pages/FundingPage';
import TemplatesPage from './pages/TemplatesPage';
import BuildoutCalculatorPage from './pages/BuildoutCalculatorPage';
import PricingPageView from './components/PricingPageView';
import ResourcesBlogView from './components/ResourcesBlogView';
import BlogArticleView from './components/BlogArticleView';
import ContentSeoEngineView from './components/ContentSeoEngineView';
import GoogleWorkspaceSuite from './components/GoogleWorkspaceSuite';
import SeoHead from './components/SeoHead';
import DirectAnswerBox from './components/DirectAnswerBox';
import PrivacyPolicyView from './components/PrivacyPolicyView';
import TermsOfServiceView from './components/TermsOfServiceView';
import RefundPolicyView from './components/RefundPolicyView';
import ContactSupportView from './components/ContactSupportView';
import GlobalPublicFooter from './components/GlobalPublicFooter';
import UnsubscribeView from './components/UnsubscribeView';
import NotFoundView from './components/NotFoundView';
import { SEO_METADATA } from './config/seoMetadata';
import {
  extractBlogSlug,
  getCanonicalComplianceRedirect,
  resolvePublicRoute,
} from './lib/public-routes';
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
import type { BrokerDeal } from './engines/broker-underwriting';
import {
  buildPortfolioExportCsv,
  type ParsedLocationImportRow,
} from './engines/portfolio-csv';
import {
  buildLocationFormValues,
  countLocationsByStatus,
  formatBatchDeleteNotice,
  formatBatchStatusNotice,
  getVisibleSelectionState,
  planBatchDeleteLocations,
  planBatchStatusUpdate,
  reconcileSelectedLocationIds,
  sortLocations,
  toggleLocationSelection,
  toggleLocationSort,
  toggleLocationStatusFilter,
  toggleSelectAllVisible,
  validateLocationFormInput,
  type LocationSortColumn,
  type LocationSortConfig,
  type LocationStatusFilter,
} from './engines/portfolio-batch';
import CleanbiView from './components/CleanbiView';
import CalculatorsView from './components/CalculatorsView';
import DiagnosticsView from './components/DiagnosticsView';
import EquipmentCatalogView from './components/EquipmentCatalogView';
import MarketsFundingView from './components/MarketsFundingView';
import MyStoresPortfolioMap from './components/MyStoresPortfolioMap';
import BulkLocationImportModal from './components/BulkLocationImportModal';
import {
  InstitutionalEmptyState,
  WorkspaceBootScreen,
} from './components/InstitutionalStates';
import MaintenanceHealthCard from './components/MaintenanceHealthCard';
import RevenueToRentEfficiencyChart from './components/RevenueToRentEfficiencyChart';
import PortfolioRevenueTrendChart from './components/PortfolioRevenueTrendChart';
import { PORTFOLIO_DATE_RANGE_OPTIONS } from './components/PortfolioDateRangePicker';
import PortfolioSummaryCards from './components/PortfolioSummaryCards';
import PerformanceScoreInfoTooltip from './components/PerformanceScoreInfoTooltip';
import PerformanceScoreSparkline from './components/PerformanceScoreSparkline';
import {
  buildPortfolioSummaryMetrics,
  type LocationPerformanceTier,
  type PortfolioDateRange,
  type PortfolioStoreMetric,
} from './engines/portfolio-analytics';
import { buildFilteredDashboardState } from './engines/portfolio-dashboard-metrics';
import LocationStatusLegend, { LocationStatusBadge } from './components/LocationStatusLegend';
import { useActiveDeal } from './context/ActiveDealContext';
import type {
  EquipmentCategory,
  EquipmentRecord,
  EquipmentStatus,
  LocationRecord,
  LocationStatus,
  WorkspaceSection,
} from './types/washbiz';

const LOGO_HORIZONTAL = '/assets/aistudio/Untitled_design__2__4be4e9ff.png';
const LOGO_STACKED = '/assets/aistudio/wbh_logo_cemoressed_940410d5.png';
const LOGO_ICON = '/assets/aistudio/Untitled_design__7__b0a8918b.png';

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

const LOCATION_STATUS_LABELS: Record<LocationStatus, string> = {
  active: 'Active',
  setup: 'In Setup',
  maintenance: 'Maintenance',
};

const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  operational: 'Operational',
  service_due: 'Service Due',
  out_of_service: 'Out of Service',
};

const EQUIPMENT_CATEGORIES: EquipmentCategory[] = [
  'Washer',
  'Dryer',
  'Payment Terminal',
  'Water Heater',
  'Other',
];

const NAV_ITEMS: {
  id: WorkspaceSection;
  label: string;
  shortLabel: string;
  group: 'brokerage' | 'intelligence';
  icon: typeof Building2;
}[] = [
  { id: 'broker-desk', label: 'Broker Desk', shortLabel: 'Broker Desk', group: 'brokerage', icon: Briefcase },
  { id: 'buyers-crm', label: 'Buyers CRM', shortLabel: 'Buyers CRM', group: 'brokerage', icon: Users },
  { id: 'deal-dossier', label: 'Live Deal Dossier', shortLabel: 'Deal Dossier', group: 'brokerage', icon: Radar },
  { id: 'underwriting', label: 'Underwriting & BOV', shortLabel: 'Underwriting', group: 'brokerage', icon: ClipboardCheck },
  { id: 'email-automation', label: 'Email Automation', shortLabel: 'Emails', group: 'brokerage', icon: Mail },
  { id: 'content-seo', label: 'Content & SEO Engine', shortLabel: 'Content & SEO', group: 'brokerage', icon: Sparkles },
  { id: 'partner-menu', label: 'Partner Menu', shortLabel: 'Partner Menu', group: 'brokerage', icon: FileSpreadsheet },
  { id: 'cleanbi', label: 'CLEANBI Prospector', shortLabel: 'CLEANBI', group: 'intelligence', icon: Compass },
  { id: 'calculators', label: 'Calculators', shortLabel: 'Calculators', group: 'intelligence', icon: Calculator },
  { id: 'google-workspace', label: 'Google Workspace', shortLabel: 'Workspace', group: 'intelligence', icon: Share2 },
  { id: 'diagnostics', label: 'Error Codes', shortLabel: 'Error Codes', group: 'intelligence', icon: Wrench },
  { id: 'catalog', label: '2025 Equipment', shortLabel: 'Equipment', group: 'intelligence', icon: Package },
  { id: 'markets', label: 'Markets & Funding', shortLabel: 'Markets', group: 'intelligence', icon: Landmark },
  { id: 'overview', label: 'My Stores', shortLabel: 'My Stores', group: 'intelligence', icon: Building2 },
];

function resolveRoute(pathname: string) {
  return resolvePublicRoute(pathname);
}

export default function App() {
  const { syncPortfolio, syncedLocation } = useActiveDeal();
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [user, setUser] = useState<User | null>(null);
  const [firestoreRole, setFirestoreRole] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [equipment, setEquipment] = useState<EquipmentRecord[]>([]);
  const [section, setSection] = useState<WorkspaceSection>(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    if (requestedTab === 'buyers-crm') return 'buyers-crm';
    if (requestedTab === 'deal-dossier') return 'deal-dossier';
    if (requestedTab === 'calculators') return 'calculators';
    if (requestedTab === 'google-workspace') return 'google-workspace';
    if (requestedTab === 'underwriting') return 'underwriting';
    if (requestedTab === 'content-seo') return 'content-seo';
    if (requestedTab === 'overview') return 'overview';
    return 'broker-desk';
  });
  const [underwritingTab, setUnderwritingTab] = useState<UnderwritingTab>('water');
  const [prefilledDeal, setPrefilledDeal] = useState<BrokerDeal | null>(null);
  const [dossierPrefillDeal, setDossierPrefillDeal] = useState<BrokerDeal | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [locationStatusFilter, setLocationStatusFilter] = useState<LocationStatusFilter>('all');
  const [locationSort, setLocationSort] = useState<LocationSortConfig | null>(null);
  const [equipmentFilter, setEquipmentFilter] = useState<'all' | EquipmentStatus>('all');
  const [activeModal, setActiveModal] = useState<
    'none' | 'location' | 'equipment' | 'import-locations'
  >('none');
  const [formError, setFormError] = useState<string | null>(null);
  const [portfolioNotice, setPortfolioNotice] = useState<string | null>(null);
  const [selectedMapStoreId, setSelectedMapStoreId] = useState<string | null>(null);
  const [selectedMaintenanceStoreId, setSelectedMaintenanceStoreId] = useState<string>('all');
  const [portfolioDateRange, setPortfolioDateRange] = useState<PortfolioDateRange>('all');
  const [selectedLocationIds, setSelectedLocationIds] = useState<string[]>([]);
  const [batchTargetStatus, setBatchTargetStatus] = useState<LocationStatus>('maintenance');
  const [batchUpdatingStatus, setBatchUpdatingStatus] = useState<boolean>(false);
  const [batchDeletingLocations, setBatchDeletingLocations] = useState<boolean>(false);
  const [confirmingBatchDelete, setConfirmingBatchDelete] = useState<boolean>(false);
  const [batchActionError, setBatchActionError] = useState<string | null>(null);
  const selectAllLocationsRef = useRef<HTMLInputElement | null>(null);

  // Location form state (shared by Add & Edit Location modal)
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null);
  const [savingLocation, setSavingLocation] = useState<boolean>(false);
  const [locName, setLocName] = useState<string>('');
  const [locAddress, setLocAddress] = useState<string>('');
  const [locStatus, setLocStatus] = useState<LocationStatus>('active');
  const [locRent, setLocRent] = useState<string>('');

  // Equipment form state
  const [eqLocationId, setEqLocationId] = useState<string>('');
  const [eqLabel, setEqLabel] = useState<string>('');
  const [eqCategory, setEqCategory] = useState<EquipmentCategory>('Washer');
  const [eqCapacity, setEqCapacity] = useState<string>('');
  const [eqStatus, setEqStatus] = useState<EquipmentStatus>('operational');
  const [eqVendPrice, setEqVendPrice] = useState<string>('');

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const canonical = getCanonicalComplianceRedirect(pathname);
    if (canonical && window.location.pathname !== canonical) {
      window.history.replaceState({}, '', `${canonical}${window.location.search}${window.location.hash}`);
      setPathname(canonical);
      return;
    }
    trackPageView(pathname);
  }, [pathname]);

  function navigateTo(nextPath: string) {
    const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    const [withoutHash, nextHashRaw] = nextPath.split('#');
    const [nextPathnameRaw, nextSearchRaw] = (withoutHash || '/').split('?');
    const rawPathname = nextPathnameRaw || '/';
    const canonicalPathname = getCanonicalComplianceRedirect(rawPathname) ?? rawPathname;
    const canonicalFull = `${canonicalPathname}${nextSearchRaw ? `?${nextSearchRaw}` : ''}${
      nextHashRaw ? `#${nextHashRaw}` : ''
    }`;
    if (nextSearchRaw) {
      const params = new URLSearchParams(nextSearchRaw);
      const requestedTab = params.get('tab');
      if (
        requestedTab &&
        NAV_ITEMS.some((item) => item.id === requestedTab)
      ) {
        setSection(requestedTab as WorkspaceSection);
      }
    }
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
  }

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

  useEffect(() => {
    if (!authReady || !isAdmin) {
      setLocations([]);
      setEquipment([]);
      return;
    }

    const locQuery = query(
      collection(db, 'locations'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );
    const eqQuery = query(
      collection(db, 'equipment'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );

    const unsubLocations = onSnapshot(
      locQuery,
      (snapshot) => {
        const list: LocationRecord[] = snapshot.docs
          .map((snap) => {
            const d = snap.data() as Record<string, unknown>;
            const record: LocationRecord = {
              id: snap.id,
              name: String(d.name ?? ''),
              address: String(d.address ?? ''),
              status: (d.status as LocationStatus) ?? 'active',
              monthlyRent: Number(d.monthlyRent ?? 0),
              createdAt: timestampToIso(d.createdAt),
            };
            if (typeof d.cleanbiScore === 'number' && Number.isFinite(d.cleanbiScore)) {
              record.cleanbiScore = d.cleanbiScore;
            }
            if (typeof d.monthlyRevenue === 'number' && Number.isFinite(d.monthlyRevenue)) {
              record.monthlyRevenue = d.monthlyRevenue;
            }
            if (typeof d.estimatedValue === 'number' && Number.isFinite(d.estimatedValue)) {
              record.estimatedValue = d.estimatedValue;
            }
            if (
              typeof d.previousPerformanceScore === 'number' &&
              Number.isFinite(d.previousPerformanceScore)
            ) {
              record.previousPerformanceScore = d.previousPerformanceScore;
            }
            if (
              typeof d.previousMonthlyRevenue === 'number' &&
              Number.isFinite(d.previousMonthlyRevenue)
            ) {
              record.previousMonthlyRevenue = d.previousMonthlyRevenue;
            }
            return record;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setLocations(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'locations');
      }
    );

    const unsubEquipment = onSnapshot(
      eqQuery,
      (snapshot) => {
        const list: EquipmentRecord[] = snapshot.docs
          .map((snap) => {
            const d = snap.data() as Record<string, unknown>;
            return {
              id: snap.id,
              locationId: String(d.locationId ?? ''),
              label: String(d.label ?? ''),
              category: (d.category as EquipmentCategory) ?? 'Washer',
              capacity: String(d.capacity ?? 'Standard'),
              status: (d.status as EquipmentStatus) ?? 'operational',
              vendPrice: Number(d.vendPrice ?? 0),
              createdAt: timestampToIso(d.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setEquipment(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'equipment');
      }
    );

    return () => {
      unsubLocations();
      unsubEquipment();
    };
  }, [authReady, isAdmin]);

  useEffect(() => {
    syncPortfolio(locations, equipment);
  }, [locations, equipment, syncPortfolio]);

  const locationMap = useMemo(
    () => new Map(locations.map((loc) => [loc.id, loc])),
    [locations]
  );

  const locationStatusCounts = useMemo(
    () => countLocationsByStatus(locations),
    [locations]
  );

  const portfolioMetrics = useMemo(
    () =>
      buildPortfolioSummaryMetrics(locations, equipment, {
        syncedAddress: syncedLocation?.address ?? null,
        syncedCleanbiScore: syncedLocation?.score ?? null,
        dateRange: portfolioDateRange,
      }),
    [locations, equipment, syncedLocation, portfolioDateRange]
  );

  const storeMetricsByLocationId = useMemo(
    () => new Map<string, PortfolioStoreMetric>(portfolioMetrics.stores.map((s) => [s.locationId, s])),
    [portfolioMetrics.stores]
  );

  const performanceScoreByLocationId = useMemo(
    () => new Map<string, number>(portfolioMetrics.stores.map((s) => [s.locationId, s.performanceScore])),
    [portfolioMetrics.stores]
  );

  const dashboardState = useMemo(
    () =>
      buildFilteredDashboardState({
        locations,
        equipment,
        searchQuery,
        locationStatusFilter,
        equipmentFilter,
      }),
    [locations, equipment, searchQuery, locationStatusFilter, equipmentFilter]
  );

  const { filteredLocations, filteredEquipment, chartEquipment, kpis: metrics } = dashboardState;

  const sortedFilteredLocations = useMemo(
    () => sortLocations(filteredLocations, locationSort, performanceScoreByLocationId),
    [filteredLocations, locationSort, performanceScoreByLocationId]
  );

  const resetPortfolioFilters = useCallback(() => {
    setSearchQuery('');
    setLocationStatusFilter('all');
    setEquipmentFilter('all');
  }, []);

  useEffect(() => {
    const existingIds = locations.map((loc) => loc.id);
    setSelectedLocationIds((prev) => {
      const reconciled = reconcileSelectedLocationIds(prev, existingIds);
      return reconciled.length === prev.length ? prev : reconciled;
    });
  }, [locations]);

  useEffect(() => {
    setConfirmingBatchDelete(false);
  }, [selectedLocationIds]);

  const visibleLocationIds = useMemo(
    () => sortedFilteredLocations.map((loc) => loc.id),
    [sortedFilteredLocations]
  );

  const locationSelectionState = useMemo(
    () => getVisibleSelectionState(selectedLocationIds, visibleLocationIds),
    [selectedLocationIds, visibleLocationIds]
  );

  const selectedDeleteLinkedEquipmentCount = useMemo(() => {
    if (selectedLocationIds.length === 0) return 0;
    const selectedSet = new Set(selectedLocationIds);
    return equipment.filter((eq) => eq.locationId && selectedSet.has(eq.locationId)).length;
  }, [equipment, selectedLocationIds]);

  useEffect(() => {
    if (selectAllLocationsRef.current) {
      selectAllLocationsRef.current.indeterminate = locationSelectionState.someSelected;
    }
  }, [locationSelectionState.someSelected]);

  async function handleGoogleSignIn() {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    setAuthError(null);
    await signOutAdmin();
  }

  const activeRoute = resolveRoute(pathname);
  const getIdToken = user ? () => user.getIdToken() : undefined;

  // Public Flagship Homepage (/)
  if (activeRoute === 'home') {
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
  }

  // Dedicated Pricing Page (/pricing)
  if (activeRoute === 'pricing') {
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
  }

  // Operator Insights & Blog Index (/blog)
  if (activeRoute === 'blog') {
    return (
      <ResourcesBlogView
        onNavigate={navigateTo}
        isAdmin={isAdmin}
        userEmail={user?.email ?? null}
      />
    );
  }

  // Individual Blog Article (/blog/:slug)
  if (activeRoute === 'blog-post') {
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

  // Public Buyer Intake Route (/buy-a-laundromat) — always 100% free and ungated
  if (activeRoute === 'buyers') {
    return (
      <>
        <SeoHead
          title={SEO_METADATA.buyers.title}
          description={SEO_METADATA.buyers.description}
          canonicalPath={SEO_METADATA.buyers.canonicalPath}
          jsonLd={buildBrokeragePageJsonLd('buyers')}
        />
        <PublicBuyerIntakeView
          onOpenBrokerDesk={() => navigateTo('/broker')}
          onOpenHomepage={() => navigateTo('/')}
          onOpenPublicSellers={() => navigateTo('/sell-your-laundromat')}
          onNavigate={navigateTo}
          isAdmin={isAdmin}
          userEmail={user?.email ?? null}
        />
      </>
    );
  }

  // Public Confidential Seller & Valuation Intake Route (/sell-your-laundromat) — always 100% free and ungated
  if (activeRoute === 'sellers') {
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
  }

  // Commercial Funding & Equipment Hub (/funding)
  if (activeRoute === 'funding') {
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
  }

  // Commercial Mechanical & Buildout Sizing Suite (/laundromat-buildout-calculator)
  if (activeRoute === 'buildout') {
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
  }

  // Commercial Operator Templates & Workbooks Storefront (/templates)
  if (activeRoute === 'templates') {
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
  }

  // Public Laundromat Valuation Calculator & Deal Simulator Pro (/laundromat-valuation-calculator)
  if (activeRoute === 'simulator') {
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
  }

  // Public Compliance & Trust Pages (/privacy, /tos, /terms, /refund-policy, /contact) — 100% un-gated
  if (activeRoute === 'privacy') {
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
  }

  if (activeRoute === 'tos') {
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
  }

  if (activeRoute === 'refund-policy') {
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
  }

  if (activeRoute === 'contact') {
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
  }

  // Public One-Click Unsubscribe Confirmation (/unsubscribe)
  if (activeRoute === 'unsubscribe') {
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
  }

  // Real 404 View for Unknown Paths (paired with server HTTP 404 + noindex)
  if (activeRoute === 'not-found') {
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

  // Loading Firebase auth session
  if (!authReady) {
    return (
      <>
        <SeoHead
          title={SEO_METADATA.broker.title}
          description={SEO_METADATA.broker.description}
          canonicalPath={SEO_METADATA.broker.canonicalPath}
          noIndex
        />
        <WorkspaceBootScreen
          logoSrc={LOGO_STACKED}
          title="WashBizHub Broker Command"
          subtitle="Verifying session credentials and synchronizing workspace..."
        />
      </>
    );
  }

  // Admin Authentication Gate protecting Broker Desk & Pipeline
  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <SeoHead
          title={SEO_METADATA.broker.title}
          description={SEO_METADATA.broker.description}
          canonicalPath={SEO_METADATA.broker.canonicalPath}
          noIndex
        />
        <header className="h-14 bg-[#0A1628] border-b border-[#C8A661]/25 px-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-8 h-8 rounded-md bg-white overflow-hidden flex items-center justify-center shrink-0">
              <img
                src={LOGO_ICON}
                alt="WashBizHub Emblem"
                className="w-full h-full object-contain scale-125"
              />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-white">WASHBIZHUB</div>
              <div className="text-[10px] font-medium tracking-wider text-[#2BB3A8]">
                STRATEGY · FUNDING · GROWTH
              </div>
            </div>
          </button>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="text-xs font-medium text-white/80 hover:text-white whitespace-nowrap"
            >
              Public Site
            </button>
            <button
              type="button"
              onClick={() => navigateTo('/buy-a-laundromat')}
              className="text-xs font-medium text-[#C8A661] hover:text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Buyer Intake</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <section className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-8 text-center space-y-6">
            <div className="w-40 h-40 mx-auto overflow-hidden flex items-center justify-center">
              <img
                src={LOGO_STACKED}
                alt="WashBizHub Official Logo"
                className="w-full h-full object-contain scale-125"
              />
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8A661]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Broker Admin Workspace</span>
              </div>
              <h1 className="text-xl font-bold text-[#0A1628]">
                WashBizHub Broker Command
              </h1>
              <p className="text-sm text-slate-600">
                Sign in with your authorized broker Google account to access your private Seller Pipeline, Verified Buyer Roster, and live multi-device Firestore sync.
              </p>
            </div>

            {user && !isAdmin && (
              <div
                role="alert"
                className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3 text-left space-y-2"
              >
                <p>
                  Signed in as <span className="font-mono font-semibold">{user.email}</span>, which is not authorized for admin broker access.
                </p>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="text-xs font-semibold text-[#0A1628] underline underline-offset-4"
                >
                  Sign out and switch Google account
                </button>
              </div>
            )}

            {authError && (
              <p
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 text-left"
              >
                {authError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={signingIn}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {signingIn ? 'Opening Google Sign-In...' : 'Sign In with Google'}
            </button>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>Looking to buy a laundromat?</span>
              <button
                type="button"
                onClick={() => navigateTo('/buy-a-laundromat')}
                className="font-semibold text-[#0A1628] hover:text-[#C8A661] underline underline-offset-4"
              >
                Open Buyer Intake
              </button>
            </div>
          </section>
        </main>

        <GlobalPublicFooter onNavigate={navigateTo} />
      </div>
    );
  }

  function openLocationModal(): void {
    setFormError(null);
    setEditingLocationId(null);
    setLocName('');
    setLocAddress('');
    setLocStatus('active');
    setLocRent('');
    setActiveModal('location');
  }

  function openEditLocationModal(location: LocationRecord): void {
    const prefilled = buildLocationFormValues(location);
    setFormError(null);
    setEditingLocationId(location.id);
    setLocName(prefilled.name);
    setLocAddress(prefilled.address);
    setLocStatus(prefilled.status);
    setLocRent(prefilled.monthlyRentInput);
    setActiveModal('location');
  }

  function closeLocationModal(): void {
    setFormError(null);
    setEditingLocationId(null);
    setActiveModal('none');
  }

  function openEquipmentModal(): void {
    setFormError(null);
    setEqLocationId(locations[0]?.id ?? '');
    setEqLabel('');
    setEqCategory('Washer');
    setEqCapacity('');
    setEqStatus('operational');
    setEqVendPrice('');
    setActiveModal('equipment');
  }

  async function handleSaveLocation(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (savingLocation) return;

    const validated = validateLocationFormInput({
      name: locName,
      address: locAddress,
      status: locStatus,
      monthlyRentInput: locRent,
    });
    if (!validated.ok) {
      setFormError(validated.error);
      return;
    }

    setSavingLocation(true);
    setFormError(null);
    try {
      if (editingLocationId) {
        await updateDoc(doc(db, 'locations', editingLocationId), {
          name: validated.data.name,
          address: validated.data.address,
          status: validated.data.status,
          monthlyRent: validated.data.monthlyRent,
          updatedAt: serverTimestamp(),
        });
        setEditingLocationId(null);
        setActiveModal('none');
        setPortfolioNotice(`Updated "${validated.data.name}".`);
      } else {
        const locationId = `loc-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
        await setDoc(doc(db, 'locations', locationId), {
          id: locationId,
          workspaceScope: WORKSPACE_SCOPE,
          name: validated.data.name,
          address: validated.data.address,
          status: validated.data.status,
          monthlyRent: validated.data.monthlyRent,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSection('overview');
        setActiveModal('none');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to save location. Please verify your inputs and admin session.';
      setFormError(msg);
      handleFirestoreError(
        err,
        editingLocationId ? OperationType.UPDATE : OperationType.CREATE,
        editingLocationId ? `locations/${editingLocationId}` : 'locations'
      );
    } finally {
      setSavingLocation(false);
    }
  }

  async function handleCreateEquipment(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmedLabel = eqLabel.trim();
    const parsedVend = eqVendPrice.trim() === '' ? 0 : Number(eqVendPrice);

    if (!trimmedLabel) {
      setFormError('Enter a unit identifier (for example, Washer 04).');
      return;
    }
    if (Number.isNaN(parsedVend) || parsedVend < 0) {
      setFormError('Vend price must be a valid non-negative number.');
      return;
    }

    const eqId = `eq-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    try {
      await setDoc(doc(db, 'equipment', eqId), {
        id: eqId,
        workspaceScope: WORKSPACE_SCOPE,
        locationId: eqLocationId,
        label: trimmedLabel.slice(0, 120),
        category: eqCategory,
        capacity: (eqCapacity.trim() || 'Standard').slice(0, 60),
        status: eqStatus,
        vendPrice: parsedVend,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSection('overview');
      setActiveModal('none');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `equipment/${eqId}`);
    }
  }

  async function handleDeleteLocation(id: string): Promise<void> {
    try {
      const assigned = equipment.filter((eq) => eq.locationId === id);
      await Promise.all(
        assigned.map((eq) =>
          updateDoc(doc(db, 'equipment', eq.id), {
            locationId: '',
            updatedAt: serverTimestamp(),
          })
        )
      );
      await deleteDoc(doc(db, 'locations', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `locations/${id}`);
    }
  }

  async function handleDeleteEquipment(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, 'equipment', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `equipment/${id}`);
    }
  }

  async function handleCycleEquipmentStatus(item: EquipmentRecord): Promise<void> {
    const order: EquipmentStatus[] = ['operational', 'service_due', 'out_of_service'];
    const nextStatus = order[(order.indexOf(item.status) + 1) % order.length];
    try {
      await updateDoc(doc(db, 'equipment', item.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `equipment/${item.id}`);
    }
  }

  function handleExportPortfolioCsv(): void {
    const csvContent = buildPortfolioExportCsv(locations, equipment, locations);
    const blob = new Blob([`\uFEFF${csvContent}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `washbizhub-my-stores-${dateStamp}.csv`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    setPortfolioNotice(
      `Exported entire 'My Stores' inventory (${locations.length} location${
        locations.length === 1 ? '' : 's'
      }, ${equipment.length} machine${
        equipment.length === 1 ? '' : 's'
      }) to ${filename}.`
    );
  }

  async function handleBulkImportLocations(rows: ParsedLocationImportRow[]): Promise<void> {
    const CHUNK_SIZE = 400;
    try {
      for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        const chunk = rows.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const row of chunk) {
          const locationId = `loc-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
          batch.set(doc(db, 'locations', locationId), {
            id: locationId,
            workspaceScope: WORKSPACE_SCOPE,
            name: row.name.slice(0, 120),
            address: row.address.slice(0, 200),
            status: row.status,
            monthlyRent: row.monthlyRent,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      setActiveModal('none');
      setPortfolioNotice(
        `Imported ${rows.length} location${rows.length === 1 ? '' : 's'} into your portfolio.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'locations');
    }
  }

  const batchBusy = batchUpdatingStatus || batchDeletingLocations;

  async function handleBatchUpdateLocationStatus(): Promise<void> {
    if (batchBusy || selectedLocationIds.length === 0) return;

    const plan = planBatchStatusUpdate(locations, selectedLocationIds, batchTargetStatus);
    const statusLabel = LOCATION_STATUS_LABELS[batchTargetStatus];

    if (plan.targetIds.length === 0) {
      setBatchActionError(null);
      setSelectedLocationIds([]);
      setPortfolioNotice(formatBatchStatusNotice(0, plan.unchangedCount, statusLabel));
      return;
    }

    setBatchUpdatingStatus(true);
    setConfirmingBatchDelete(false);
    setBatchActionError(null);
    try {
      for (const batchIds of plan.chunkedBatches) {
        const batch = writeBatch(db);
        for (const id of batchIds) {
          batch.update(doc(db, 'locations', id), {
            status: batchTargetStatus,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      setSelectedLocationIds([]);
      setPortfolioNotice(
        formatBatchStatusNotice(plan.targetIds.length, plan.unchangedCount, statusLabel)
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to update selected store statuses. Please try again.';
      setBatchActionError(msg);
      handleFirestoreError(err, OperationType.WRITE, 'locations');
    } finally {
      setBatchUpdatingStatus(false);
    }
  }

  async function handleBatchDeleteLocations(): Promise<void> {
    if (!isAdmin || batchBusy || selectedLocationIds.length === 0) return;

    const plan = planBatchDeleteLocations(locations, equipment, selectedLocationIds);
    if (plan.locationIds.length === 0) {
      setSelectedLocationIds([]);
      setConfirmingBatchDelete(false);
      return;
    }

    setBatchDeletingLocations(true);
    setBatchActionError(null);
    try {
      for (const ops of plan.chunkedBatches) {
        const batch = writeBatch(db);
        for (const op of ops) {
          if (op.type === 'unassign_equipment') {
            batch.update(doc(db, 'equipment', op.equipmentId), {
              locationId: '',
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.delete(doc(db, 'locations', op.locationId));
          }
        }
        await batch.commit();
      }

      const deletedSet = new Set(plan.locationIds);
      if (selectedMapStoreId && deletedSet.has(selectedMapStoreId)) {
        setSelectedMapStoreId(null);
      }
      if (selectedMaintenanceStoreId !== 'all' && deletedSet.has(selectedMaintenanceStoreId)) {
        setSelectedMaintenanceStoreId('all');
      }

      setSelectedLocationIds([]);
      setConfirmingBatchDelete(false);
      setPortfolioNotice(
        formatBatchDeleteNotice(plan.locationIds.length, plan.unassignedEquipmentIds.length)
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to delete selected stores. Please verify your admin session and try again.';
      setBatchActionError(msg);
      handleFirestoreError(err, OperationType.DELETE, 'locations');
    } finally {
      setBatchDeletingLocations(false);
    }
  }

  function handleSortLocationColumn(column: LocationSortColumn): void {
    setLocationSort((prev) => toggleLocationSort(prev, column));
  }

  function renderLocationSortIcon(column: LocationSortColumn) {
    if (locationSort?.column !== column) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
    }
    return locationSort.direction === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === section);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/40 text-slate-900">
      <SeoHead
        title={SEO_METADATA.broker.title}
        description={SEO_METADATA.broker.description}
        canonicalPath={SEO_METADATA.broker.canonicalPath}
        noIndex
      />
      {/* Solid Navy Top Bar with Official WashBizHub Logo */}
      <header className="sticky top-0 z-40 h-14 bg-[#0A1628] border-b border-[#C8A661]/25 px-5 flex items-center justify-between gap-6 shrink-0">
        <button
          type="button"
          onClick={() => setSection('broker-desk')}
          className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] rounded"
          aria-label="WashBizHub Home"
        >
          <div className="w-8 h-8 rounded-md bg-white overflow-hidden flex items-center justify-center shrink-0">
            <img
              src={LOGO_ICON}
              alt="WashBizHub Emblem"
              className="w-full h-full object-contain scale-125"
            />
          </div>
          <div className="text-left leading-tight">
            <div className="text-sm font-bold tracking-tight text-white">WASHBIZHUB</div>
            <div className="text-[10px] font-medium tracking-wider text-[#2BB3A8]">
              STRATEGY · FUNDING · GROWTH
            </div>
          </div>
        </button>

        <nav
          className="hidden lg:flex items-center gap-6 text-sm font-medium"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.slice(0, 5).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] rounded ${
                section === item.id
                  ? 'text-[#C8A661]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              {item.shortLabel}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="hidden sm:flex items-center gap-1 text-xs font-medium text-white/80 hover:text-[#C8A661] whitespace-nowrap"
          >
            <span>Public Home</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => navigateTo('/buy-a-laundromat')}
            className="hidden sm:flex items-center gap-1 text-xs font-medium text-white/80 hover:text-[#C8A661] whitespace-nowrap"
          >
            <span>Buyers</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => navigateTo('/sell-your-laundromat')}
            className="hidden sm:flex items-center gap-1 text-xs font-medium text-white/80 hover:text-[#C8A661] whitespace-nowrap"
          >
            <span>Sellers</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setUnderwritingTab('bov');
              setSection('underwriting');
            }}
            className="min-h-[36px] px-4 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Run BOV</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-w-0">
        {/* Sidebar Navigation with Official WashBizHub Horizontal Logo */}
        <aside className="w-60 shrink-0 border-r border-slate-200 bg-white hidden md:flex flex-col">
          <div className="px-3 py-2.5 border-b border-slate-200 overflow-hidden flex items-center justify-center">
            <img
              src={LOGO_HORIZONTAL}
              alt="WashBizHub — Strategy, Funding, Growth"
              className="w-full h-14 object-contain"
            />
          </div>

          <nav className="flex-1 p-3 space-y-5" aria-label="Workspace modules">
            <div className="space-y-1">
              <div className="px-3 pb-1 text-xs font-medium text-slate-400">
                Brokerage &amp; Advisory
              </div>
              {NAV_ITEMS.filter((i) => i.group === 'brokerage').map((item) => {
                const Icon = item.icon;
                const isActive = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`w-full min-h-[40px] px-3 py-2 rounded-md text-sm font-medium flex items-center gap-3 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                      isActive
                        ? 'bg-[#0A1628] text-white'
                        : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-100/80'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#C8A661]' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <div className="px-3 pb-1 text-xs font-medium text-slate-400">
                Intelligence &amp; Operations
              </div>
              {NAV_ITEMS.filter((i) => i.group === 'intelligence').map((item) => {
                const Icon = item.icon;
                const isActive = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`w-full min-h-[40px] px-3 py-2 rounded-md text-sm font-medium flex items-center justify-between gap-3 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                      isActive
                        ? 'bg-[#0A1628] text-white'
                        : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-100/80'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#C8A661]' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'overview' && metrics.totalLocationCount > 0 && (
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isActive ? 'text-[#C8A661]' : 'text-slate-400'
                        }`}
                      >
                        {metrics.totalLocationCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          <div className="p-3.5 border-t border-slate-200 space-y-2">
            <div className="text-[11px] text-slate-500 truncate" title={user.email ?? ''}>
              {user.email}
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full min-h-[34px] px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-600 hover:text-[#0A1628] hover:bg-slate-50 flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Mobile Section Switcher */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="md:hidden border-b border-slate-200 bg-white px-4 py-2 overflow-x-auto flex gap-1.5">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                  section === item.id
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto min-w-0">
            {section === 'broker-desk' && (
              <BrokerDeskView
                onUnderwriteDeal={(deal) => {
                  setPrefilledDeal(deal);
                  setUnderwritingTab('bov');
                  setSection('underwriting');
                }}
                onOpenInDealDossier={(deal) => {
                  setDossierPrefillDeal(deal);
                  setSection('deal-dossier');
                }}
                onOpenPublicBuyers={() => navigateTo('/buy-a-laundromat')}
                onOpenPublicSellers={() => navigateTo('/sell-your-laundromat')}
              />
            )}
            {section === 'buyers-crm' && (
              <BuyersCrmTab getIdToken={getIdToken} />
            )}
            {section === 'deal-dossier' && (
              <LiveDealDossierView prefilledDeal={dossierPrefillDeal} />
            )}
            {section === 'underwriting' && (
              <UnderwritingBovView
                initialSubTab={underwritingTab}
                prefilledDeal={prefilledDeal}
              />
            )}
            {section === 'email-automation' && <EmailAutomationView />}
            {section === 'content-seo' && (
              <ContentSeoEngineView getIdToken={getIdToken} onNavigate={navigateTo} />
            )}
            {section === 'partner-menu' && (
              <PartnerMenuView
                onNavigate={(target, subTab) => {
                  if (subTab) setUnderwritingTab(subTab);
                  setSection(target);
                }}
              />
            )}
            {section === 'cleanbi' && <CleanbiView />}
            {section === 'calculators' && (
              <CalculatorsView
                onOpenBrokerDossier={() => setSection('deal-dossier')}
                isBrokerAdmin={isAdmin}
                userEmail={user?.email ?? null}
                emailVerified={user?.emailVerified ?? false}
                userRole={firestoreRole}
              />
            )}
            {section === 'google-workspace' && <GoogleWorkspaceSuite />}
            {section === 'diagnostics' && <DiagnosticsView />}
            {section === 'catalog' && <EquipmentCatalogView />}
            {section === 'markets' && <MarketsFundingView />}

            {section === 'overview' && (
              <div className="space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
                      {activeNav?.label ?? 'My Stores'}
                    </h1>
                    <p className="mt-1 text-sm text-slate-600">
                      Track your active laundromat locations, lease obligations, and floor equipment status.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <div className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-md border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-[#C8A661]">
                      <Calendar className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                      <label htmlFor="my-stores-date-range" className="sr-only">
                        Portfolio Date Range
                      </label>
                      <select
                        id="my-stores-date-range"
                        data-testid="my-stores-date-range-select"
                        aria-label="Portfolio Date Range"
                        value={portfolioDateRange}
                        onChange={(e) =>
                          setPortfolioDateRange(e.target.value as PortfolioDateRange)
                        }
                        className="bg-transparent text-sm font-medium text-[#0A1628] pr-1 py-1.5 focus:outline-none cursor-pointer"
                      >
                        {PORTFOLIO_DATE_RANGE_OPTIONS.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setActiveModal('import-locations');
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-200 bg-white text-[#0A1628] text-sm font-medium hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Import CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPortfolioCsv}
                      disabled={locations.length === 0 && equipment.length === 0}
                      className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-200 bg-white text-[#0A1628] text-sm font-medium hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Download className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={openLocationModal}
                      className="min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] text-white text-sm font-medium hover:bg-[#132542] whitespace-nowrap shrink-0"
                    >
                      Add Location
                    </button>
                    <button
                      type="button"
                      onClick={openEquipmentModal}
                      className="min-h-[40px] px-4 py-2 rounded-md border border-slate-200 bg-white text-[#0A1628] text-sm font-medium hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      Add Machine
                    </button>
                  </div>
                </div>

                {portfolioNotice && (
                  <div
                    role="status"
                    className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-md border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-900"
                  >
                    <span>{portfolioNotice}</span>
                    <button
                      type="button"
                      onClick={() => setPortfolioNotice(null)}
                      aria-label="Dismiss notification"
                      className="text-emerald-700 hover:text-emerald-950 p-1 rounded"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {/* KPI Summary Strip (Reflects Real-Time Filtered Metrics) */}
                <section
                  aria-label="Store portfolio metrics"
                  data-testid="my-stores-kpi-strip"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white"
                >
                  <div className="p-5" data-testid="kpi-card-locations">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">Locations</span>
                      {dashboardState.isLocationFiltered && (
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          of {metrics.totalLocationCount}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
                      {metrics.locationCount}
                    </div>
                  </div>
                  <div className="p-5" data-testid="kpi-card-machines">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">Tracked Machines</span>
                      {dashboardState.isFiltered && (
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          of {metrics.totalEquipmentCount}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
                      {metrics.equipmentCount}
                    </div>
                  </div>
                  <div className="p-5" data-testid="kpi-card-service">
                    <div className="text-xs font-medium text-slate-500">Service Attention</div>
                    <div
                      className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                        metrics.serviceNeeded > 0 ? 'text-amber-700' : 'text-[#0A1628]'
                      }`}
                    >
                      {metrics.serviceNeeded}
                    </div>
                  </div>
                  <div className="p-5" data-testid="kpi-card-rent">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">Monthly Lease Total</span>
                      {dashboardState.isLocationFiltered &&
                        metrics.totalRent !== metrics.totalPortfolioRent && (
                          <span className="text-[11px] font-mono tabular-nums text-slate-400">
                            Filtered
                          </span>
                        )}
                    </div>
                    <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#C8A661]">
                      {formatCurrency(metrics.totalRent)}
                    </div>
                  </div>
                </section>

                {(locations.length > 0 || equipment.length > 0) && (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="relative flex-1 max-w-md">
                        <Search
                          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search your locations or machines..."
                          className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div
                          role="group"
                          aria-label="Filter locations by status"
                          className="inline-flex items-center p-1 bg-slate-100 rounded-md max-w-full overflow-x-auto"
                        >
                          {(
                            [
                              ['all', `All Stores (${locations.length})`],
                              ['active', `Active (${locationStatusCounts.active})`],
                              ['setup', `In Setup (${locationStatusCounts.setup})`],
                              ['maintenance', `Maintenance (${locationStatusCounts.maintenance})`],
                            ] as const
                          ).map(([value, label]) => (
                            <button
                              key={value}
                              type="button"
                              data-testid={`location-status-filter-${value}`}
                              onClick={() => setLocationStatusFilter(value)}
                              className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                                locationStatusFilter === value
                                  ? 'bg-[#0A1628] text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        <div className="inline-flex items-center p-1 bg-slate-100 rounded-md max-w-full overflow-x-auto">
                          {(
                            [
                              ['all', 'All'],
                              ['operational', 'Operational'],
                              ['service_due', 'Service Due'],
                              ['out_of_service', 'Out of Service'],
                            ] as const
                          ).map(([value, label]) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setEquipmentFilter(value)}
                              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                                equipmentFilter === value
                                  ? 'bg-[#0A1628] text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {dashboardState.isFiltered && (
                      <div
                        data-testid="my-stores-active-filter-bar"
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-md border border-[#C8A661]/30 bg-[#C8A661]/10 text-xs text-[#0A1628]"
                      >
                        <span className="font-medium">
                          Showing real-time filtered metrics for{' '}
                          <strong className="font-mono tabular-nums">
                            {filteredLocations.length} of {locations.length}
                          </strong>{' '}
                          location{locations.length === 1 ? '' : 's'} and{' '}
                          <strong className="font-mono tabular-nums">
                            {filteredEquipment.length} of {equipment.length}
                          </strong>{' '}
                          machine{equipment.length === 1 ? '' : 's'}.
                        </span>
                        <button
                          type="button"
                          onClick={resetPortfolioFilters}
                          className="inline-flex items-center gap-1 font-semibold text-[#0A1628] hover:text-[#9A742B] underline underline-offset-2"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reset all filters</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Geographic Portfolio Distribution Map */}
                <MyStoresPortfolioMap
                  locations={filteredLocations}
                  totalLocationsCount={locations.length}
                  equipment={chartEquipment}
                  selectedStoreId={selectedMapStoreId}
                  onSelectStore={(locationId) => {
                    setSelectedMapStoreId(locationId);
                    if (locationId) {
                      setSelectedMaintenanceStoreId(locationId);
                    }
                  }}
                />

                {/* Maintenance Health & Portfolio Analytics */}
                <MaintenanceHealthCard
                  locations={filteredLocations}
                  equipment={chartEquipment}
                  selectedStoreId={selectedMaintenanceStoreId}
                  onSelectStoreId={(id) => {
                    setSelectedMaintenanceStoreId(id);
                    setSelectedMapStoreId(id === 'all' ? null : id);
                  }}
                  onChecklistGenerated={(msg) => setPortfolioNotice(msg)}
                />

                <PortfolioRevenueTrendChart
                  locations={filteredLocations}
                  equipment={chartEquipment}
                  totalLocationsCount={locations.length}
                  isFiltered={dashboardState.isFiltered}
                  onResetFilters={resetPortfolioFilters}
                  dateRange={portfolioDateRange}
                  onDateRangeChange={setPortfolioDateRange}
                />

                <RevenueToRentEfficiencyChart
                  locations={filteredLocations}
                  equipment={chartEquipment}
                  totalLocationsCount={locations.length}
                  isFiltered={dashboardState.isFiltered}
                  onResetFilters={resetPortfolioFilters}
                />

                {/* Dynamic Portfolio Valuation, CLEANBI™ Score & Annual Revenue Summary Cards */}
                <PortfolioSummaryCards
                  locations={filteredLocations}
                  equipment={chartEquipment}
                  totalLocationsCount={locations.length}
                  isFiltered={dashboardState.isFiltered}
                  dateRange={portfolioDateRange}
                />

                {/* Locations */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-base font-semibold text-[#0A1628]">Locations</h2>
                      {locationStatusFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setLocationStatusFilter('all')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#0A1628]/20 bg-[#F8FAFC] text-xs font-medium text-[#0A1628] hover:bg-slate-100 whitespace-nowrap"
                        >
                          <span>Status: {LOCATION_STATUS_LABELS[locationStatusFilter]}</span>
                          <X className="w-3 h-3 text-slate-500" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {filteredLocations.length}
                      {locationStatusFilter !== 'all' || searchQuery.trim()
                        ? ` of ${locations.length}`
                        : ''}{' '}
                      shown
                    </span>
                  </div>

                  {selectedLocationIds.length > 0 && (
                    <div
                      role="region"
                      aria-label="Batch location actions"
                      data-testid="locations-batch-toolbar"
                      className="flex flex-col gap-3 px-4 py-3 rounded-lg border border-[#0A1628]/20 bg-[#F8FAFC]"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#0A1628]">
                          <span className="font-semibold font-mono tabular-nums">
                            {locationSelectionState.totalSelectedCount} store
                            {locationSelectionState.totalSelectedCount === 1 ? '' : 's'} selected
                          </span>
                          {locationSelectionState.hiddenSelectedCount > 0 && (
                            <span className="text-slate-500">
                              ({locationSelectionState.hiddenSelectedCount} outside current filter)
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            htmlFor="batch-location-status"
                            className="text-xs font-medium text-slate-600 whitespace-nowrap"
                          >
                            Set status:
                          </label>
                          <select
                            id="batch-location-status"
                            data-testid="batch-location-status-select"
                            value={batchTargetStatus}
                            disabled={batchBusy}
                            onChange={(e) => {
                              setBatchActionError(null);
                              setBatchTargetStatus(e.target.value as LocationStatus);
                            }}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                          >
                            <option value="active">{LOCATION_STATUS_LABELS.active}</option>
                            <option value="setup">{LOCATION_STATUS_LABELS.setup}</option>
                            <option value="maintenance">{LOCATION_STATUS_LABELS.maintenance}</option>
                          </select>
                          <button
                            type="button"
                            data-testid="batch-apply-status-btn"
                            disabled={batchBusy}
                            onClick={() => void handleBatchUpdateLocationStatus()}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                          >
                            {batchUpdatingStatus ? 'Updating...' : 'Apply Status'}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              data-testid="batch-delete-selected-btn"
                              disabled={batchBusy}
                              onClick={() => {
                                setBatchActionError(null);
                                setConfirmingBatchDelete(true);
                              }}
                              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-60 text-red-700 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {batchDeletingLocations ? 'Deleting...' : 'Delete Selected'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid="batch-clear-selection-btn"
                            disabled={batchBusy}
                            onClick={() => {
                              setBatchActionError(null);
                              setConfirmingBatchDelete(false);
                              setSelectedLocationIds([]);
                            }}
                            className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0"
                          >
                            Clear
                          </button>
                        </div>
                      </div>

                      {isAdmin && confirmingBatchDelete && (
                        <div
                          role="alertdialog"
                          aria-label="Confirm batch deletion"
                          data-testid="batch-delete-confirm-bar"
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-red-200/80 text-xs"
                        >
                          <p className="text-red-800 font-medium">
                            Permanently delete{' '}
                            <span className="font-mono font-bold tabular-nums">
                              {locationSelectionState.totalSelectedCount}
                            </span>{' '}
                            selected store
                            {locationSelectionState.totalSelectedCount === 1 ? '' : 's'}?
                            {selectedDeleteLinkedEquipmentCount > 0 && (
                              <span className="text-red-700 font-normal">
                                {' '}
                                ({selectedDeleteLinkedEquipmentCount} assigned machine
                                {selectedDeleteLinkedEquipmentCount === 1 ? '' : 's'} will be
                                unassigned)
                              </span>
                            )}
                          </p>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              data-testid="batch-confirm-delete-btn"
                              disabled={batchBusy}
                              onClick={() => void handleBatchDeleteLocations()}
                              className="min-h-[32px] px-3 py-1 rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                            >
                              {batchDeletingLocations ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              data-testid="batch-cancel-delete-btn"
                              disabled={batchBusy}
                              onClick={() => setConfirmingBatchDelete(false)}
                              className="min-h-[32px] px-3 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-medium text-slate-700 whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {batchActionError && (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-md border border-red-200 bg-red-50 text-xs font-medium text-red-800"
                    >
                      <span>{batchActionError}</span>
                      <button
                        type="button"
                        onClick={() => setBatchActionError(null)}
                        aria-label="Dismiss batch error"
                        className="text-red-600 hover:text-red-900 p-1 rounded"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {locations.length === 0 ? (
                    <InstitutionalEmptyState
                      schematic="storefront"
                      eyebrow="Portfolio Operations · Exit-Ready Ledger"
                      title="Track every store as an exit-ready asset from day one"
                      description="Log your first laundromat (or bulk-import a CSV) to monitor monthly lease ratios, Performance Scores, and portfolio equity upside."
                      framework={{
                        what: 'Centralizes gross revenue, lease rent, utility ratio, and live Performance Scores for every store you own or evaluate.',
                        why: 'Every store is always potentially for sale. Clean, verifiable store-by-store metrics command 0.5x–1.0x higher exit multiples from SBA buyers and aggregators.',
                        where: 'Spots margin leaks early—especially rent creep above 20% of gross or lagging turns/day compared to local tract renters.',
                        how: 'Add one store manually below or upload your spreadsheet with automatic column mapping; pins sync straight to the portfolio map.',
                      }}
                      whatIfScenarios={[
                        {
                          exitEquityLift: '+$25k+ / Store',
                          bottomLineImpact: '+$500/mo SDE',
                          move: 'Spot underpriced giant washers & eliminate 1–2% utility drift across tracked stores.',
                        },
                        {
                          exitEquityLift: '+$95k+ / Store',
                          bottomLineImpact: '≤20% Rent Ratio',
                          move: 'Flag lease renewals 24 months early so you lock 10+ yr SBA-bankable options before listing.',
                        },
                        {
                          exitEquityLift: '+$250k+ Portfolio',
                          bottomLineImpact: 'Multi-Unit Multiple',
                          move: 'Document 2–3+ clustered stores with clean P&Ls to trade at institutional EBITDA multiples.',
                        },
                      ]}
                      primaryAction={{
                        label: 'Add First Location',
                        onClick: openLocationModal,
                      }}
                      secondaryAction={{
                        label: 'Import CSV',
                        onClick: () => {
                          setFormError(null);
                          setActiveModal('import-locations');
                        },
                      }}
                    />
                  ) : (
                    <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="py-3 pl-4 pr-2 w-10">
                              <input
                                ref={selectAllLocationsRef}
                                type="checkbox"
                                data-testid="locations-select-all"
                                aria-label="Select all shown locations"
                                checked={locationSelectionState.allSelected}
                                disabled={sortedFilteredLocations.length === 0 || batchBusy}
                                onChange={() => {
                                  setBatchActionError(null);
                                  setSelectedLocationIds((prev) =>
                                    toggleSelectAllVisible(prev, visibleLocationIds)
                                  );
                                }}
                                className="h-4 w-4 rounded border-slate-300 text-[#0A1628] accent-[#0A1628] cursor-pointer focus:ring-2 focus:ring-[#C8A661]"
                              />
                            </th>
                            <th
                              className="py-3 px-4"
                              aria-sort={
                                locationSort?.column === 'name'
                                  ? locationSort.direction === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                            >
                              <button
                                type="button"
                                data-testid="locations-sort-name"
                                onClick={() => handleSortLocationColumn('name')}
                                className={`inline-flex items-center gap-1.5 font-medium transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                                  locationSort?.column === 'name'
                                    ? 'text-[#0A1628] font-semibold'
                                    : 'text-slate-500 hover:text-[#0A1628]'
                                }`}
                                aria-label={`Sort by Name (${
                                  locationSort?.column === 'name' && locationSort.direction === 'asc'
                                    ? 'currently ascending, switch to descending'
                                    : 'switch to ascending'
                                })`}
                              >
                                <span>Name</span>
                                {renderLocationSortIcon('name')}
                              </button>
                            </th>
                            <th className="py-3 px-4">Address</th>
                            <th
                              className="py-3 px-4"
                              aria-sort={
                                locationSort?.column === 'status'
                                  ? locationSort.direction === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                            >
                              <button
                                type="button"
                                data-testid="locations-sort-status"
                                onClick={() => handleSortLocationColumn('status')}
                                className={`inline-flex items-center gap-1.5 font-medium transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                                  locationSort?.column === 'status'
                                    ? 'text-[#0A1628] font-semibold'
                                    : 'text-slate-500 hover:text-[#0A1628]'
                                }`}
                                aria-label={`Sort by Status (${
                                  locationSort?.column === 'status' &&
                                  locationSort.direction === 'asc'
                                    ? 'currently ascending, switch to descending'
                                    : 'switch to ascending'
                                })`}
                              >
                                <span>Status</span>
                                {renderLocationSortIcon('status')}
                              </button>
                            </th>
                            <th
                              className="py-3 px-4 text-right"
                              aria-sort={
                                locationSort?.column === 'monthlyRent'
                                  ? locationSort.direction === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                            >
                              <button
                                type="button"
                                data-testid="locations-sort-monthlyRent"
                                onClick={() => handleSortLocationColumn('monthlyRent')}
                                className={`inline-flex items-center justify-end gap-1.5 ml-auto font-medium transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                                  locationSort?.column === 'monthlyRent'
                                    ? 'text-[#0A1628] font-semibold'
                                    : 'text-slate-500 hover:text-[#0A1628]'
                                }`}
                                aria-label={`Sort by Monthly Rent (${
                                  locationSort?.column === 'monthlyRent' &&
                                  locationSort.direction === 'asc'
                                    ? 'currently ascending, switch to descending'
                                    : 'switch to ascending'
                                })`}
                              >
                                <span>Monthly Rent</span>
                                {renderLocationSortIcon('monthlyRent')}
                              </button>
                            </th>
                            <th
                              className="py-3 px-4 text-right"
                              aria-sort={
                                locationSort?.column === 'performanceScore'
                                  ? locationSort.direction === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                            >
                              <div className="inline-flex items-center justify-end gap-1 ml-auto">
                                <button
                                  type="button"
                                  data-testid="locations-sort-performanceScore"
                                  onClick={() => handleSortLocationColumn('performanceScore')}
                                  className={`inline-flex items-center justify-end gap-1.5 font-medium transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                                    locationSort?.column === 'performanceScore'
                                      ? 'text-[#0A1628] font-semibold'
                                      : 'text-slate-500 hover:text-[#0A1628]'
                                  }`}
                                  aria-label={`Sort by Performance Score (${
                                    locationSort?.column === 'performanceScore' &&
                                    locationSort.direction === 'desc'
                                      ? 'currently descending, switch to ascending'
                                      : 'switch to descending'
                                  })`}
                                >
                                  <span>Performance Score</span>
                                  {renderLocationSortIcon('performanceScore')}
                                </button>
                                <PerformanceScoreInfoTooltip />
                              </div>
                            </th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {sortedFilteredLocations.length === 0 ? (
                            <tr>
                              <td
                                colSpan={7}
                                className="py-8 px-4 text-center text-xs text-slate-500"
                              >
                                <span>
                                  {locationStatusFilter !== 'all'
                                    ? `No saved locations currently have status "${LOCATION_STATUS_LABELS[locationStatusFilter]}".`
                                    : 'No saved locations match your current search filter.'}
                                </span>
                                {locationStatusFilter !== 'all' && (
                                  <button
                                    type="button"
                                    onClick={() => setLocationStatusFilter('all')}
                                    className="ml-2 font-semibold text-[#0A1628] underline underline-offset-4 hover:text-[#C8A661]"
                                  >
                                    Show all locations
                                  </button>
                                )}
                              </td>
                            </tr>
                          ) : (
                            sortedFilteredLocations.map((loc) => {
                              const isSelected = selectedLocationIds.includes(loc.id);
                              const storeMetric = storeMetricsByLocationId.get(loc.id);
                              const perfScore = storeMetric?.performanceScore ?? 0;
                              const perfTier: LocationPerformanceTier =
                                storeMetric?.performanceTier ?? 'At Risk';
                              const perfTierClass =
                                perfTier === 'Top Performer'
                                  ? 'text-emerald-700'
                                  : perfTier === 'Strong'
                                  ? 'text-[#1D8F8C]'
                                  : perfTier === 'Watch'
                                  ? 'text-amber-700'
                                  : 'text-red-700';
                              const compactRev =
                                storeMetric && storeMetric.monthlyRevenue >= 1_000
                                  ? `$${(storeMetric.monthlyRevenue / 1_000).toFixed(1).replace(/\.0$/, '')}k/mo`
                                  : storeMetric
                                  ? `$${storeMetric.monthlyRevenue}/mo`
                                  : '$0/mo';
                              const breakdownTitle = storeMetric
                                ? `Performance ${storeMetric.performanceScore}/100 (${storeMetric.performanceTier}) — CLEANBI ${storeMetric.cleanbiScore} (${storeMetric.performanceBreakdown.cleanbiComponent}/50 pts), Monthly Revenue ${formatCurrency(storeMetric.monthlyRevenue)} (${storeMetric.performanceBreakdown.revenueComponent}/35 pts), Rent Ratio ${storeMetric.rentToRevenuePercent.toFixed(1)}% (${storeMetric.performanceBreakdown.efficiencyComponent}/15 pts)`
                                : 'Performance Score based on CLEANBI score and store revenue';
                              return (
                                <tr
                                  key={loc.id}
                                  className={
                                    isSelected
                                      ? 'bg-[#0A1628]/[0.04] hover:bg-[#0A1628]/[0.06]'
                                      : 'hover:bg-slate-50/70'
                                  }
                                >
                                  <td className="py-3 pl-4 pr-2 w-10">
                                    <input
                                      type="checkbox"
                                      data-testid={`location-select-${loc.id}`}
                                      aria-label={`Select ${loc.name}`}
                                      checked={isSelected}
                                      disabled={batchBusy}
                                      onChange={() => {
                                        setBatchActionError(null);
                                        setSelectedLocationIds((prev) =>
                                          toggleLocationSelection(prev, loc.id)
                                        );
                                      }}
                                      className="h-4 w-4 rounded border-slate-300 text-[#0A1628] accent-[#0A1628] cursor-pointer focus:ring-2 focus:ring-[#C8A661]"
                                    />
                                  </td>
                                  <td className="py-3 px-4 font-medium text-[#0A1628]">{loc.name}</td>
                                  <td className="py-3 px-4 text-slate-600">{loc.address}</td>
                                  <td className="py-3 px-4">
                                    <LocationStatusBadge status={loc.status} />
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0A1628]">
                                    {formatCurrency(loc.monthlyRent)}
                                  </td>
                                  <td
                                    className="py-3 px-4 text-right"
                                    data-testid={`location-performance-score-${loc.id}`}
                                    title={breakdownTitle}
                                  >
                                    <div className="inline-flex items-center justify-end gap-3">
                                      <div className="inline-flex flex-col items-end gap-0.5">
                                        <div className="inline-flex items-baseline gap-1.5">
                                          <span className="font-mono tabular-nums font-bold text-[#0A1628]">
                                            {perfScore}
                                          </span>
                                          <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                            /100
                                          </span>
                                          <span className={`text-[11px] font-semibold ${perfTierClass}`}>
                                            {perfTier}
                                          </span>
                                        </div>
                                        <div className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                          CLEANBI {storeMetric?.cleanbiScore ?? 0} · {compactRev}
                                        </div>
                                      </div>
                                      {storeMetric && (
                                        <>
                                          <span
                                            className="w-px h-7 bg-slate-200/80 shrink-0"
                                            aria-hidden="true"
                                          />
                                          <PerformanceScoreSparkline
                                            trend={storeMetric.performanceTrend}
                                            storeId={loc.id}
                                            storeName={loc.name}
                                          />
                                        </>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-3 px-4 text-right">
                                    <div className="inline-flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        data-testid={`location-edit-${loc.id}`}
                                        disabled={batchBusy}
                                        onClick={() => openEditLocationModal(loc)}
                                        aria-label={`Edit ${loc.name}`}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0A1628] bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                                      >
                                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={batchBusy}
                                        onClick={() => void handleDeleteLocation(loc.id)}
                                        aria-label={`Remove ${loc.name}`}
                                        className="p-2 text-slate-400 hover:text-red-600 disabled:opacity-40 rounded"
                                      >
                                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <LocationStatusLegend
                    activeFilter={locationStatusFilter}
                    statusCounts={locationStatusCounts}
                    totalCount={locations.length}
                    onToggleStatus={(status) =>
                      setLocationStatusFilter((prev) => toggleLocationStatusFilter(prev, status))
                    }
                    onResetFilter={() => setLocationStatusFilter('all')}
                  />
                </section>

                {/* Equipment */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Tracked Floor Equipment
                    </h2>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {filteredEquipment.length} shown
                    </span>
                  </div>

                  {equipment.length === 0 ? (
                    <InstitutionalEmptyState
                      schematic="fleet"
                      eyebrow="Floor Fleet Ledger · Collateral & Vend Power"
                      title="Inventory your iron to unlock hidden vend lift & SBA asset value"
                      description="Log commercial washers, stack dryers, changers, and card kiosks to track vend pricing by capacity tier (20lb–80lb) and machine uptime."
                      framework={{
                        what: 'Tracks machine capacity mix, vend prices, daily turns, and live Operational / Service Due / Offline status across your floor.',
                        why: 'Buyers and SBA appraisers inspect fleet age & mix first. Documented 40–80lb big-iron fleets command top-tier asking multiples and protect against buyer CapEx haircuts.',
                        where: 'Idle out-of-order machines and underpriced 60–80lb washers quietly cost operators $400–$1,200/mo in lost SDE.',
                        how: 'Add your first machine tier below to start tracking vend-price upside and service readiness.',
                      }}
                      whatIfScenarios={[
                        {
                          exitEquityLift: '+$25k–$35k Asking Price',
                          bottomLineImpact: '+$550/mo SDE',
                          move: 'Dial in +$0.50 vend lift on 40–80lb big-load washers while keeping turns/day steady.',
                        },
                        {
                          exitEquityLift: '+$120k–$250k+ Exit',
                          bottomLineImpact: '100% SBA Collateral',
                          move: 'Retool aging 15+ yr top-loaders into 200G high-extract washers to slash dryer gas & lift exit multiple +0.8x.',
                        },
                      ]}
                      primaryAction={{
                        label: 'Add First Machine',
                        onClick: openEquipmentModal,
                      }}
                    />
                  ) : (
                    <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="py-3 px-4">Unit</th>
                            <th className="py-3 px-4">Details</th>
                            <th className="py-3 px-4">Location</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Vend Price</th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {filteredEquipment.map((item) => (
                            <tr key={item.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 font-medium text-[#0A1628]">{item.label}</td>
                              <td className="py-3 px-4 text-slate-600">
                                {item.category} · {item.capacity}
                              </td>
                              <td className="py-3 px-4 text-slate-600">
                                {locationMap.get(item.locationId)?.name ?? 'Unassigned'}
                              </td>
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={() => void handleCycleEquipmentStatus(item)}
                                  className={`text-xs font-medium hover:underline ${
                                    item.status === 'operational'
                                      ? 'text-emerald-700'
                                      : item.status === 'service_due'
                                        ? 'text-amber-700'
                                        : 'text-red-700'
                                  }`}
                                >
                                  {EQUIPMENT_STATUS_LABELS[item.status]}
                                </button>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0A1628]">
                                {formatCurrency(item.vendPrice)}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteEquipment(item.id)}
                                  aria-label={`Remove ${item.label}`}
                                  className="p-2 text-slate-400 hover:text-red-600 rounded"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Add / Edit Location Modal */}
      {activeModal === 'location' && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-location-title"
          data-testid="location-modal"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="add-location-title" className="text-lg font-semibold text-[#0A1628]">
                {editingLocationId ? 'Edit Location' : 'Add Location'}
              </h2>
              <button
                type="button"
                disabled={savingLocation}
                onClick={closeLocationModal}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-50 rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {formError && (
              <p
                role="alert"
                className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
              >
                {formError}
              </p>
            )}

            <form onSubmit={(e) => void handleSaveLocation(e)} className="space-y-4">
              <div>
                <label htmlFor="loc-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Store Name
                </label>
                <input
                  id="loc-name"
                  type="text"
                  maxLength={120}
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder="Midtown Express Wash"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div>
                <label
                  htmlFor="loc-address"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Address
                </label>
                <input
                  id="loc-address"
                  type="text"
                  maxLength={200}
                  value={locAddress}
                  onChange={(e) => setLocAddress(e.target.value)}
                  placeholder="410 Oak Ave, Suite B"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="loc-status"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="loc-status"
                    value={locStatus}
                    onChange={(e) => setLocStatus(e.target.value as LocationStatus)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="setup">In Setup</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="loc-rent"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Monthly Rent (USD)
                  </label>
                  <input
                    id="loc-rent"
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    value={locRent}
                    onChange={(e) => setLocRent(e.target.value)}
                    placeholder="3500"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={savingLocation}
                  onClick={closeLocationModal}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="location-modal-submit"
                  disabled={savingLocation}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542] disabled:opacity-60"
                >
                  {savingLocation
                    ? editingLocationId
                      ? 'Updating...'
                      : 'Saving...'
                    : editingLocationId
                      ? 'Update Location'
                      : 'Save Location'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Equipment Modal */}
      {activeModal === 'equipment' && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-equipment-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="add-equipment-title" className="text-lg font-semibold text-[#0A1628]">
                Add Machine
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {formError && (
              <p
                role="alert"
                className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
              >
                {formError}
              </p>
            )}

            <form onSubmit={(e) => void handleCreateEquipment(e)} className="space-y-4">
              <div>
                <label htmlFor="eq-label" className="block text-xs font-medium text-slate-700 mb-1">
                  Unit Label
                </label>
                <input
                  id="eq-label"
                  type="text"
                  value={eqLabel}
                  onChange={(e) => setEqLabel(e.target.value)}
                  placeholder="Speed Queen SC40 #01"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="eq-category"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="eq-category"
                    value={eqCategory}
                    onChange={(e) => setEqCategory(e.target.value as EquipmentCategory)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    {EQUIPMENT_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="eq-capacity"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Capacity / Spec
                  </label>
                  <input
                    id="eq-capacity"
                    type="text"
                    value={eqCapacity}
                    onChange={(e) => setEqCapacity(e.target.value)}
                    placeholder="40 lb"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="eq-location"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Assigned Location
                </label>
                <select
                  id="eq-location"
                  value={eqLocationId}
                  onChange={(e) => setEqLocationId(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                >
                  <option value="">Unassigned</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="eq-status"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Service Status
                  </label>
                  <select
                    id="eq-status"
                    value={eqStatus}
                    onChange={(e) => setEqStatus(e.target.value as EquipmentStatus)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="operational">Operational</option>
                    <option value="service_due">Service Due</option>
                    <option value="out_of_service">Out of Service</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="eq-vend"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Vend Price (USD)
                  </label>
                  <input
                    id="eq-vend"
                    type="number"
                    min="0"
                    step="0.25"
                    value={eqVendPrice}
                    onChange={(e) => setEqVendPrice(e.target.value)}
                    placeholder="5.50"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModal('none')}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542]"
                >
                  Save Machine
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Bulk Import Locations Modal */}
      {activeModal === 'import-locations' && (
        <BulkLocationImportModal
          existingLocations={locations}
          onClose={() => setActiveModal('none')}
          onImport={handleBulkImportLocations}
        />
      )}
    </div>
  );
}
