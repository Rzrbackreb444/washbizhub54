import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Briefcase,
  Building2,
  Calculator,
  Calendar,
  Camera,
  ClipboardCheck,
  Clock,
  Columns3,
  Compass,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  KeyRound,
  Landmark,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Package,
  Pencil,
  Plus,
  QrCode,
  Radar,
  Search,
  Share2,
  Sparkles,
  Table2,
  Tag,
  Trash2,
  Upload,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutAdmin,
  timestampToIso,
  WORKSPACE_SCOPE,
} from '../../lib/firebase';
import { SEO_METADATA } from '../../config/seoMetadata';
import { GSE_CRM_INTAKE_URL } from '../../config/grand-stage-exits';
import {
  buildGseCrmIntakeUrl,
  buildGseCrmParamsFromActiveSession,
} from '../../lib/gseCrmHandoff';
import { readBovHandoffSession } from '../BovValuationCalculatorView';
import { readBovEnrichmentSession } from '../../lib/bovBrokerSnapshot';
import SeoHead from '../SeoHead';
import GlobalPublicFooter from '../GlobalPublicFooter';
import PWAInstallButton from '../PWAInstallButton';
import type { UnderwritingTab } from '../UnderwritingBovView';
import type { BrokerDeal } from '../../engines/broker-underwriting';

import { lazyWithRetry } from '../../utils/lazyWithRetry';

// Tab-level code splitting keeps the initial /broker chunk lean while loading heavy desks on demand
const BrokerDeskView = lazyWithRetry(() => import('../BrokerDeskView'));
const DealScoutOutreachTab = lazyWithRetry(() => import('./DealScoutOutreachTab'));
const BuyerMandatesTab = lazyWithRetry(() => import('./BuyerMandatesTab'));
const BuyersCrmTab = lazyWithRetry(() => import('./BuyersCrmTab'));
const FundingLeadsCrmTab = lazyWithRetry(() => import('./FundingLeadsCrmTab'));
const LiveDealDossierView = lazyWithRetry(() => import('../LiveDealDossierView'));
const UnderwritingBovView = lazyWithRetry(() => import('../UnderwritingBovView'));
const EmailAutomationView = lazyWithRetry(() => import('../EmailAutomationView'));
const AnalyticsCommandView = lazyWithRetry(() => import('../AnalyticsCommandView'));
const ContentSeoEngineView = lazyWithRetry(() => import('../ContentSeoEngineView'));
const PartnerMenuView = lazyWithRetry(() => import('../PartnerMenuView'));
const GoogleWorkspaceSuite = lazyWithRetry(() => import('../GoogleWorkspaceSuite'));
import MyStoresCalendarView from '../MyStoresCalendarView';
import {
  buildLeaseScheduleExportCsv,
  buildPortfolioExportCsv,
  type ParsedLocationImportRow,
} from '../../engines/portfolio-csv';
import {
  applyLeaseNotesTemplate,
  buildLocationFormValues,
  countLocationsByStatus,
  formatBatchDeleteNotice,
  formatBatchStatusNotice,
  getVisibleSelectionState,
  LEASE_NOTES_QUICK_FILL_TEMPLATES,
  MAX_LOCATION_LEASE_NOTES_LENGTH,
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
} from '../../engines/portfolio-batch';
import {
  buildKpiLeaseNotificationSummary,
  getLeaseCountdownStatus,
  LEASE_CRITICAL_THRESHOLD_DAYS,
  LEASE_IMMEDIATE_THRESHOLD_DAYS,
  parseLeaseExpirationDate,
  summarizePortfolioLeaseAlerts,
  type LeaseRenewalFilterWindow,
} from '../../engines/portfolio-lease';
const CleanbiView = lazyWithRetry(() => import('../../components/CleanbiView'));
const CalculatorsView = lazyWithRetry(() => import('../../components/CalculatorsView'));
const DiagnosticsView = lazyWithRetry(() => import('../../components/DiagnosticsView'));
const EquipmentCatalogView = lazyWithRetry(() => import('../../components/EquipmentCatalogView'));
const MarketsFundingView = lazyWithRetry(() => import('../../components/MarketsFundingView'));
const MyStoresPortfolioMap = lazyWithRetry(() => import('../../components/MyStoresPortfolioMap'));
const BulkLocationImportModal = lazyWithRetry(() => import('../../components/BulkLocationImportModal'));
const SideBySideStoreComparisonModal = lazyWithRetry(
  () => import('../../components/SideBySideStoreComparisonModal')
);
import {
  InstitutionalEmptyState,
  WorkspaceBootScreen,
} from '../../components/InstitutionalStates';
import MaintenanceHealthCard from '../../components/MaintenanceHealthCard';
const RevenueToRentEfficiencyChart = lazyWithRetry(
  () => import('../../components/RevenueToRentEfficiencyChart')
);
const PortfolioRevenueTrendChart = lazyWithRetry(
  () => import('../../components/PortfolioRevenueTrendChart')
);
const PortfolioMonthlyGrossRevenueComparisonChart = lazyWithRetry(
  () => import('../../components/PortfolioMonthlyGrossRevenueComparisonChart')
);
const PortfolioRevenueRentCoverageChart = lazyWithRetry(
  () => import('../../components/PortfolioRevenueRentCoverageChart')
);
const PortfolioRevenueForecastChart = lazyWithRetry(
  () => import('../../components/PortfolioRevenueForecastChart')
);
import { PORTFOLIO_DATE_RANGE_OPTIONS } from '../../components/PortfolioDateRangePicker';
import PortfolioSummaryCards from '../../components/PortfolioSummaryCards';
import PortfolioRoiCalculatorCard from '../../components/PortfolioRoiCalculatorCard';
import PerformanceScoreInfoTooltip from '../../components/PerformanceScoreInfoTooltip';
import CleanbiScoreInfoTooltip from '../../components/CleanbiScoreInfoTooltip';
import PerformanceScoreSparkline from '../../components/PerformanceScoreSparkline';
import StoreRevenueTrendSparkline from '../../components/StoreRevenueTrendSparkline';
import LeaseExpirationWarningBadge from '../../components/LeaseExpirationWarningBadge';
import {
  buildStoreTrailingSixMonthRevenueTrend,
  type StoreTrailingSixMonthRevenueTrend,
} from '../../engines/store-row-revenue-sparkline';
import { computeCleanbiScoreBreakdown } from '../../engines/cleanbi-scoring-breakdown';
import {
  buildMaintenanceHealthReport,
  buildMyStoresKpiMonthlySparklines,
  buildPortfolioSummaryMetrics,
  DEFAULT_SERVICE_INTERVAL_HOURS,
  filterEquipmentByOverduePmHours,
  isEquipmentPmServiceOverdue,
  resolveEquipmentServiceIntervalHours,
  type LocationPerformanceTier,
  type PortfolioDateRange,
  type PortfolioStoreMetric,
} from '../../engines/portfolio-analytics';
import {
  DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS,
  evaluatePortfolioRoiProjection,
  type PortfolioRoiAssumptions,
} from '../../engines/portfolio-roi-projection';
import { buildFilteredDashboardState } from '../../engines/portfolio-dashboard-metrics';
import {
  collectPortfolioTagFacets,
  groupLocationsByTag,
  LOCATION_TAG_GROUP_OPTIONS,
  LOCATION_TAG_PRESET_GROUPS,
  MAX_LOCATION_TAG_LENGTH,
  MAX_LOCATION_TAGS,
  normalizeLocationTag,
  normalizeLocationTags,
  planBatchTagUpdate,
  UNTAGGED_GROUP_KEY,
  type LocationTagCategory,
  type LocationTagGroupMode,
} from '../../engines/portfolio-tags';
import {
  buildLiveDealDossierSnapshotFromActiveDeal,
  downloadPortfolioExecutivePdf,
} from '../../lib/portfolioExecutivePdfExport';
import { downloadPortfolioEquipmentValuationPdf } from '../../lib/portfolioEquipmentValuationPdf';
import { downloadLocationEquipmentMaintenancePdf } from '../../lib/locationEquipmentMaintenancePdf';
import {
  toMachineQrDescriptor,
  type MachineQrDescriptor,
} from '../../utils/machineQrHelper';
import MachineQrCodeModal from '../../components/MachineQrCodeModal';
import LiveQrScannerModal from '../../components/diagnostics/LiveQrScannerModal';
import AnimatedCounter, { useKpiRefreshPulseState } from '../../components/ui/AnimatedCounter';
import KpiMonthlyGrowthSparkline from '../../components/ui/KpiMonthlyGrowthSparkline';
import AnalysisExportModal from '../../components/AnalysisExportModal';
import type { AnalysisExportDocument } from '../../lib/analysisExportEngine';
import type { SavedBrokerDossier } from '../../types/deal-dossier';
import LocationStatusLegend, { LocationStatusBadge } from '../../components/LocationStatusLegend';
import { useActiveDeal } from '../../context/ActiveDealContext';
import { useOtpAuth } from '../../context/OtpAuthContext';
import type {
  EquipmentCategory,
  EquipmentRecord,
  EquipmentStatus,
  LocationRecord,
  LocationStatus,
  WorkspaceSection,
} from '../../types/washbiz';

const LOGO_HORIZONTAL = '/assets/aistudio/Untitled_design__2__4be4e9ff.webp';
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
  { id: 'deal-scout', label: 'Deal Scout & Outreach', shortLabel: 'Deal Scout', group: 'brokerage', icon: Radar },
  { id: 'buyer-mandates', label: 'Buyer Mandates & Auto-Matches', shortLabel: 'Buyer Mandates', group: 'brokerage', icon: Sparkles },
  { id: 'analytics', label: 'Analytics & Carts', shortLabel: 'Analytics', group: 'brokerage', icon: BarChart3 },
  { id: 'buyers-crm', label: 'Buyers CRM', shortLabel: 'Buyers CRM', group: 'brokerage', icon: Users },
  { id: 'funding-leads', label: 'Funding Leads', shortLabel: 'Funding Leads', group: 'brokerage', icon: Landmark },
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

export interface BrokerWorkspaceAppProps {
  onNavigate: (path: string) => void;
  user: User | null;
  firestoreRole: string | null;
  authReady: boolean;
  isAdmin: boolean;
}

export default function BrokerWorkspaceApp({
  onNavigate: navigateTo,
  user,
  firestoreRole,
  authReady,
  isAdmin,
}: BrokerWorkspaceAppProps) {
  const {
    syncPortfolio,
    syncedLocation,
    simProInput,
    simProOutput,
    pricing,
    confidenceBreakdown,
    waterAudit,
    utilityRates,
    censusDemographics,
  } = useActiveDeal();
  const { otpUser, isOtpAuthenticated, openAuthModal, logoutOtp, getUnifiedAuthToken } =
    useOtpAuth();
  const getIdToken = useCallback(async () => {
    const token = await getUnifiedAuthToken();
    return token ?? '';
  }, [getUnifiedAuthToken]);
  const effectiveBrokerEmail = otpUser?.email ?? user?.email ?? '';
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [equipment, setEquipment] = useState<EquipmentRecord[]>([]);
  const [unreadAlertCount, setUnreadAlertCount] = useState<number>(0);
  const [section, setSection] = useState<WorkspaceSection>(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    if (requestedTab === 'deal-scout') return 'deal-scout';
    if (requestedTab === 'buyer-mandates') return 'buyer-mandates';
    if (requestedTab === 'analytics') return 'analytics';
    if (requestedTab === 'buyers-crm') return 'buyers-crm';
    if (requestedTab === 'funding-leads') return 'funding-leads';
    if (requestedTab === 'deal-dossier') return 'deal-dossier';
    if (requestedTab === 'email-automation') return 'email-automation';
    if (requestedTab === 'calculators') return 'calculators';
    if (requestedTab === 'google-workspace') return 'google-workspace';
    if (requestedTab === 'underwriting') return 'underwriting';
    if (requestedTab === 'content-seo') return 'content-seo';
    if (requestedTab === 'overview') return 'overview';
    return !user && isOtpAuthenticated ? 'email-automation' : 'broker-desk';
  });
  const [underwritingTab, setUnderwritingTab] = useState<UnderwritingTab>('water');
  const [prefilledDeal, setPrefilledDeal] = useState<BrokerDeal | null>(null);
  const [dossierPrefillDeal, setDossierPrefillDeal] = useState<BrokerDeal | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [locationStatusFilter, setLocationStatusFilter] = useState<LocationStatusFilter>('all');
  const [locationTagFilter, setLocationTagFilter] = useState<string>('all');
  const [leaseRenewalFilter, setLeaseRenewalFilter] = useState<LeaseRenewalFilterWindow>('all');
  const [storesViewMode, setStoresViewMode] = useState<'table' | 'calendar'>('table');
  const [locationGroupMode, setLocationGroupMode] = useState<LocationTagGroupMode>('none');
  const [locationSort, setLocationSort] = useState<LocationSortConfig | null>(null);
  const [equipmentFilter, setEquipmentFilter] = useState<'all' | EquipmentStatus>('all');
  const [equipmentOverduePmOnly, setEquipmentOverduePmOnly] = useState(false);
  const [activeModal, setActiveModal] = useState<
    'none' | 'location' | 'equipment' | 'import-locations' | 'compare-stores'
  >('none');
  const [formError, setFormError] = useState<string | null>(null);
  const [portfolioNotice, setPortfolioNotice] = useState<string | null>(null);
  const [selectedMapStoreId, setSelectedMapStoreId] = useState<string | null>(null);
  const [selectedMaintenanceStoreId, setSelectedMaintenanceStoreId] = useState<string>('all');
  const [portfolioDateRange, setPortfolioDateRange] = useState<PortfolioDateRange>('all');
  const [roiAssumptions, setRoiAssumptions] = useState<PortfolioRoiAssumptions>(
    DEFAULT_PORTFOLIO_ROI_ASSUMPTIONS
  );
  const [exportingExecutivePdf, setExportingExecutivePdf] = useState<boolean>(false);
  const [exportingEquipmentPdf, setExportingEquipmentPdf] = useState<boolean>(false);
  const [portfolioAnalysisExportOpen, setPortfolioAnalysisExportOpen] = useState<boolean>(false);
  const [qrModalMachines, setQrModalMachines] = useState<MachineQrDescriptor[] | null>(null);
  const [showLiveQrScanner, setShowLiveQrScanner] = useState<boolean>(false);
  const [selectedLocationIds, setSelectedLocationIds] = useState<string[]>([]);
  const [batchTargetStatus, setBatchTargetStatus] = useState<LocationStatus>('maintenance');
  const [batchTagInput, setBatchTagInput] = useState<string>('');
  const [batchUpdatingStatus, setBatchUpdatingStatus] = useState<boolean>(false);
  const [batchTagging, setBatchTagging] = useState<boolean>(false);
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
  const [locLeaseExpiration, setLocLeaseExpiration] = useState<string>('');
  const [locLeaseNotes, setLocLeaseNotes] = useState<string>('');
  const [locTags, setLocTags] = useState<string[]>([]);
  const [locTagCategory, setLocTagCategory] = useState<LocationTagCategory>('region');
  const [locTagDraft, setLocTagDraft] = useState<string>('');

  // Equipment form state
  const [eqLocationId, setEqLocationId] = useState<string>('');
  const [eqLabel, setEqLabel] = useState<string>('');
  const [eqCategory, setEqCategory] = useState<EquipmentCategory>('Washer');
  const [eqCapacity, setEqCapacity] = useState<string>('');
  const [eqStatus, setEqStatus] = useState<EquipmentStatus>('operational');
  const [eqVendPrice, setEqVendPrice] = useState<string>('');
  const [eqOperatingHours, setEqOperatingHours] = useState<string>('');
  const [eqServiceIntervalHours, setEqServiceIntervalHours] = useState<string>(
    String(DEFAULT_SERVICE_INTERVAL_HOURS.Washer)
  );


  useEffect(() => {
    const syncTabFromUrl = () => {
      const requestedTab = new URLSearchParams(window.location.search).get('tab');
      if (requestedTab && NAV_ITEMS.some((item) => item.id === requestedTab)) {
        setSection(requestedTab as WorkspaceSection);
      }
    };
    window.addEventListener('popstate', syncTabFromUrl);
    return () => window.removeEventListener('popstate', syncTabFromUrl);
  }, []);

  useEffect(() => {
    if (!authReady || !isAdmin || !user) {
      setLocations([]);
      setEquipment([]);
      setUnreadAlertCount(0);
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
    const alertsQuery = query(
      collection(db, 'activity_alerts'),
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
            const parsedTags = normalizeLocationTags(d.tags);
            if (parsedTags.length > 0) {
              record.tags = parsedTags;
            }
            const parsedLeaseDate = parseLeaseExpirationDate(d.leaseExpirationDate);
            if (parsedLeaseDate) {
              record.leaseExpirationDate = parsedLeaseDate;
            }
            if (typeof d.leaseNotes === 'string' && d.leaseNotes.trim().length > 0) {
              record.leaseNotes = d.leaseNotes.trim();
            }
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
            const record: EquipmentRecord = {
              id: snap.id,
              locationId: String(d.locationId ?? ''),
              label: String(d.label ?? ''),
              category: (d.category as EquipmentCategory) ?? 'Washer',
              capacity: String(d.capacity ?? 'Standard'),
              status: (d.status as EquipmentStatus) ?? 'operational',
              vendPrice: Number(d.vendPrice ?? 0),
              createdAt: timestampToIso(d.createdAt),
            };
            if (typeof d.operatingHours === 'number' && Number.isFinite(d.operatingHours)) {
              record.operatingHours = d.operatingHours;
            }
            if (
              typeof d.serviceIntervalHours === 'number' &&
              Number.isFinite(d.serviceIntervalHours)
            ) {
              record.serviceIntervalHours = d.serviceIntervalHours;
            }
            return record;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setEquipment(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'equipment');
      }
    );

    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snapshot) => {
        const unread = snapshot.docs.reduce((acc, snap) => {
          const d = snap.data() as Record<string, unknown>;
          return d.read === false ? acc + 1 : acc;
        }, 0);
        setUnreadAlertCount(unread);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'activity_alerts');
      }
    );

    return () => {
      unsubLocations();
      unsubEquipment();
      unsubAlerts();
    };
  }, [authReady, isAdmin, user]);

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

  const trailingSixMonthRevenueByLocationId = useMemo(() => {
    const map = new Map<string, StoreTrailingSixMonthRevenueTrend>();
    for (const loc of locations) {
      const storeMetric = storeMetricsByLocationId.get(loc.id);
      map.set(
        loc.id,
        buildStoreTrailingSixMonthRevenueTrend({
          locationId: loc.id,
          monthlyRevenue: storeMetric?.monthlyRevenue ?? loc.monthlyRevenue ?? 0,
          previousMonthlyRevenue: loc.previousMonthlyRevenue,
          status: loc.status,
          machineCount: storeMetric?.machineCount ?? 0,
          operationalCount: storeMetric?.operationalCount ?? 0,
          rentToRevenuePercent: storeMetric?.rentToRevenuePercent,
        })
      );
    }
    return map;
  }, [locations, storeMetricsByLocationId]);

  const syncedCleanbiBreakdown = useMemo(() => {
    if (!syncedLocation) return null;
    return computeCleanbiScoreBreakdown({
      displayedScore: syncedLocation.score,
      renterDensityPercent: syncedLocation.renterDensityPercent,
      medianHouseholdIncome: syncedLocation.medianHouseholdIncome,
      competitorsWithin1_5Miles: syncedLocation.competitorsWithin1_5Miles,
      estimatedPopulation1Mile: syncedLocation.estimatedPopulation1Mile,
      hasLiveLookup: true,
    });
  }, [syncedLocation]);

  const performanceScoreByLocationId = useMemo(
    () => new Map<string, number>(portfolioMetrics.stores.map((s) => [s.locationId, s.performanceScore])),
    [portfolioMetrics.stores]
  );

  const portfolioTagFacets = useMemo(
    () => collectPortfolioTagFacets(locations),
    [locations]
  );

  const untaggedLocationsCount = useMemo(
    () => locations.filter((loc) => !loc.tags || loc.tags.length === 0).length,
    [locations]
  );

  const dashboardState = useMemo(
    () =>
      buildFilteredDashboardState({
        locations,
        equipment,
        searchQuery,
        locationStatusFilter,
        locationTagFilter,
        leaseRenewalFilter,
        equipmentFilter,
      }),
    [
      locations,
      equipment,
      searchQuery,
      locationStatusFilter,
      locationTagFilter,
      leaseRenewalFilter,
      equipmentFilter,
    ]
  );

  const { filteredLocations, filteredEquipment, chartEquipment, kpis: metrics } = dashboardState;

  const overduePmEquipmentCount = useMemo(
    () => filteredEquipment.filter((item) => isEquipmentPmServiceOverdue(item)).length,
    [filteredEquipment]
  );

  const displayedEquipment = useMemo(
    () => filterEquipmentByOverduePmHours(filteredEquipment, equipmentOverduePmOnly),
    [filteredEquipment, equipmentOverduePmOnly]
  );

  const portfolioRoiProjection = useMemo(
    () =>
      evaluatePortfolioRoiProjection(filteredLocations, chartEquipment, roiAssumptions, {
        syncedAddress: syncedLocation?.address ?? null,
        syncedCleanbiScore: syncedLocation?.score ?? null,
        dateRange: portfolioDateRange,
      }),
    [
      filteredLocations,
      chartEquipment,
      roiAssumptions,
      syncedLocation?.address,
      syncedLocation?.score,
      portfolioDateRange,
    ]
  );

  const kpiFilterSignature = useMemo(
    () =>
      [
        locationStatusFilter,
        locationTagFilter,
        equipmentFilter,
        leaseRenewalFilter,
        searchQuery.trim().toLowerCase(),
        portfolioDateRange,
      ].join('|'),
    [
      locationStatusFilter,
      locationTagFilter,
      equipmentFilter,
      leaseRenewalFilter,
      searchQuery,
      portfolioDateRange,
    ]
  );

  const kpiCounterTransitionKey = `${kpiFilterSignature}:${metrics.locationCount}:${metrics.equipmentCount}:${metrics.serviceNeeded}:${metrics.totalRent}`;

  const kpiStripPulse = useKpiRefreshPulseState(kpiCounterTransitionKey, 540);
  const kpiInnerMorphClass = kpiStripPulse.isPulsing
    ? kpiStripPulse.pulseEpoch % 2 === 0
      ? 'wbh-kpi-filter-morph-a'
      : 'wbh-kpi-filter-morph-b'
    : '';

  const portfolioMaintenanceReport = useMemo(
    () => buildMaintenanceHealthReport(filteredLocations, chartEquipment, 'all'),
    [filteredLocations, chartEquipment]
  );

  const myStoresKpiSparklines = useMemo(
    () =>
      buildMyStoresKpiMonthlySparklines(filteredLocations, filteredEquipment, {
        dateRange: portfolioDateRange,
      }),
    [filteredLocations, filteredEquipment, portfolioDateRange]
  );

  const portfolioLeaseSummary = useMemo(
    () => summarizePortfolioLeaseAlerts(locations),
    [locations]
  );

  const kpiLeaseBadges = useMemo(
    () => buildKpiLeaseNotificationSummary(portfolioLeaseSummary),
    [portfolioLeaseSummary]
  );

  const sortedFilteredLocations = useMemo(
    () => sortLocations(filteredLocations, locationSort, performanceScoreByLocationId),
    [filteredLocations, locationSort, performanceScoreByLocationId]
  );

  const groupedLocations = useMemo(
    () => groupLocationsByTag(sortedFilteredLocations, locationGroupMode),
    [sortedFilteredLocations, locationGroupMode]
  );

  const modalLeaseCountdown = useMemo(
    () => (locLeaseExpiration ? getLeaseCountdownStatus(locLeaseExpiration) : null),
    [locLeaseExpiration]
  );

  const resetPortfolioFilters = useCallback(() => {
    setSearchQuery('');
    setLocationStatusFilter('all');
    setLocationTagFilter('all');
    setLeaseRenewalFilter('all');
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
    await Promise.allSettled([logoutOtp(), signOutAdmin()]);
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
  if ((!user && !isOtpAuthenticated) || !isAdmin) {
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
                Sign in with your Grand Stage Exits Email OTP account (<span className="font-mono text-xs">n.kremers@grandstageexits.com</span>, <span className="font-mono text-xs">c.kipp@grandstageexits.com</span>, <span className="font-mono text-xs">info@grandstageexits.com</span>) or authorized broker Google account.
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

            <div className="space-y-2.5">
              <button
                type="button"
                data-testid="broker-signin-otp-btn"
                onClick={() =>
                  openAuthModal({
                    contextNote:
                      'Sign in with a 6-digit email OTP code to unlock Grand Stage Exits outbound email, BOV sharing, and team controls.',
                  })
                }
                className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>Sign In with Grand Stage Exits Email OTP</span>
              </button>

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={signingIn}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {signingIn ? 'Opening Google Sign-In...' : 'Sign In with Google'}
              </button>
            </div>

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
    setLocLeaseExpiration('');
    setLocLeaseNotes('');
    setLocTags([]);
    setLocTagCategory('region');
    setLocTagDraft('');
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
    setLocLeaseExpiration(prefilled.leaseExpirationDate ?? '');
    setLocLeaseNotes(prefilled.leaseNotes ?? '');
    setLocTags(prefilled.tags ?? []);
    setLocTagCategory('region');
    setLocTagDraft('');
    setActiveModal('location');
  }

  function toggleModalLocationTag(rawTag: string): void {
    const normalized = normalizeLocationTag(rawTag);
    if (!normalized) return;
    setLocTags((prev) => {
      const exists = prev.some((t) => t.toLowerCase() === normalized.toLowerCase());
      if (exists) {
        return prev.filter((t) => t.toLowerCase() !== normalized.toLowerCase());
      }
      if (prev.length >= MAX_LOCATION_TAGS) return prev;
      return [...prev, normalized];
    });
  }

  function addDraftLocationTag(): void {
    const raw = locTagDraft.trim();
    if (!raw) return;
    const hasExplicitPrefix = raw.includes(':');
    const prefix =
      hasExplicitPrefix || locTagCategory === 'custom'
        ? ''
        : locTagCategory === 'region'
          ? 'Region: '
          : locTagCategory === 'franchise'
            ? 'Franchise: '
            : 'Tier: ';
    const candidate = normalizeLocationTag(`${prefix}${raw}`);
    if (!candidate) return;
    setLocTags((prev) => {
      if (prev.some((t) => t.toLowerCase() === candidate.toLowerCase())) return prev;
      if (prev.length >= MAX_LOCATION_TAGS) return prev;
      return [...prev, candidate];
    });
    setLocTagDraft('');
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
    setEqOperatingHours('');
    setEqServiceIntervalHours(String(DEFAULT_SERVICE_INTERVAL_HOURS.Washer));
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
      leaseExpirationDate: locLeaseExpiration,
      leaseNotes: locLeaseNotes,
      tags: locTags,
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
          leaseExpirationDate: validated.data.leaseExpirationDate,
          leaseNotes: validated.data.leaseNotes,
          tags: validated.data.tags,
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
          leaseExpirationDate: validated.data.leaseExpirationDate,
          leaseNotes: validated.data.leaseNotes,
          tags: validated.data.tags,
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
    const hasHoursInput = eqOperatingHours.trim() !== '';
    const parsedHours = hasHoursInput ? Number(eqOperatingHours) : null;
    const hasIntervalInput = eqServiceIntervalHours.trim() !== '';
    const parsedInterval = hasIntervalInput ? Number(eqServiceIntervalHours) : null;

    if (!trimmedLabel) {
      setFormError('Enter a unit identifier (for example, Washer 04).');
      return;
    }
    if (Number.isNaN(parsedVend) || parsedVend < 0 || parsedVend > 500) {
      setFormError('Vend price must be a valid number between $0 and $500.');
      return;
    }
    if (parsedHours !== null && (!Number.isFinite(parsedHours) || parsedHours < 0 || parsedHours > 250000)) {
      setFormError('Operating hours must be between 0 and 250,000.');
      return;
    }
    if (
      parsedInterval !== null &&
      (!Number.isFinite(parsedInterval) || parsedInterval < 50 || parsedInterval > 50000)
    ) {
      setFormError('Service interval must be between 50 and 50,000 hours.');
      return;
    }

    const eqId = `eq-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const payload: Record<string, unknown> = {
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
    };
    if (parsedHours !== null) {
      payload.operatingHours = Math.round(parsedHours);
    }
    if (parsedInterval !== null) {
      payload.serviceIntervalHours = Math.round(parsedInterval);
    }

    try {
      await setDoc(doc(db, 'equipment', eqId), payload);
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

  async function handleUpdateEquipmentHours(
    equipmentId: string,
    updates: {
      operatingHours: number;
      serviceIntervalHours: number;
      status?: EquipmentStatus;
    }
  ): Promise<void> {
    const safeHours = Math.min(250000, Math.max(0, Math.round(updates.operatingHours)));
    const safeInterval = Math.min(50000, Math.max(50, Math.round(updates.serviceIntervalHours)));
    const patch: Record<string, unknown> = {
      operatingHours: safeHours,
      serviceIntervalHours: safeInterval,
      updatedAt: serverTimestamp(),
    };
    if (updates.status) {
      patch.status = updates.status;
    }
    try {
      await updateDoc(doc(db, 'equipment', equipmentId), patch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `equipment/${equipmentId}`);
    }
  }

  async function handleFlagEquipmentServiceDue(equipmentId: string): Promise<void> {
    try {
      await updateDoc(doc(db, 'equipment', equipmentId), {
        status: 'service_due',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `equipment/${equipmentId}`);
    }
  }

  async function handleLogEquipmentServiceReset(
    equipmentId: string,
    serviceIntervalHours: number
  ): Promise<void> {
    const safeInterval = Math.min(50000, Math.max(50, Math.round(serviceIntervalHours)));
    try {
      await updateDoc(doc(db, 'equipment', equipmentId), {
        operatingHours: 0,
        serviceIntervalHours: safeInterval,
        status: 'operational',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `equipment/${equipmentId}`);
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

  function handleExportLeaseScheduleCsv(): void {
    const csvContent = buildLeaseScheduleExportCsv(locations);
    const blob = new Blob([`\uFEFF${csvContent}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `washbizhub-lease-schedule-${dateStamp}.csv`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    const trackedLeaseCount = locations.filter((loc) => Boolean(loc.leaseExpirationDate)).length;
    const notesLoggedCount = locations.filter((loc) => Boolean(loc.leaseNotes?.trim())).length;
    setPortfolioNotice(
      `Exported lease schedule report for ${locations.length} store${
        locations.length === 1 ? '' : 's'
      } (${trackedLeaseCount} with lease dates, ${notesLoggedCount} with landlord & escalation notes) to ${filename}.`
    );
  }

  async function handleExportExecutivePdf(): Promise<void> {
    if (exportingExecutivePdf) return;
    setExportingExecutivePdf(true);
    try {
      let savedDossiers: SavedBrokerDossier[] = [];
      if (isAdmin) {
        try {
          const dossiersSnap = await getDocs(
            query(
              collection(db, 'broker_dossiers'),
              where('workspaceScope', '==', WORKSPACE_SCOPE),
              limit(25)
            )
          );
          savedDossiers = dossiersSnap.docs
            .map((snap): SavedBrokerDossier => {
              const d = snap.data() as Record<string, unknown>;
              return {
                id: snap.id,
                address: String(d.address ?? ''),
                formattedAddress: String(d.formattedAddress ?? d.address ?? ''),
                city: String(d.city ?? ''),
                state: String(d.state ?? ''),
                zipCode: String(d.zipCode ?? ''),
                crmSyncStatus:
                  d.crmSyncStatus === 'pushed_to_gse'
                    ? 'pushed_to_gse'
                    : 'washbizhub_only',
                gseDealId: String(d.gseDealId ?? ''),
                cleanbiGrade: String(d.cleanbiGrade ?? 'C'),
                cleanbiScore: Number(d.cleanbiScore ?? 0),
                askingPrice: Number(d.askingPrice ?? 0),
                claimedAnnualGross: Number(d.claimedAnnualGross ?? 0),
                verifiedAnnualSde: Number(d.verifiedAnnualSde ?? 0),
                sba7aDscr: Number(d.sba7aDscr ?? 0),
                rentToRevenuePercent: Number(d.rentToRevenuePercent ?? 0),
                capexRetoolRisk:
                  d.capexRetoolRisk === 'critical' ||
                  d.capexRetoolRisk === 'high' ||
                  d.capexRetoolRisk === 'moderate'
                    ? d.capexRetoolRisk
                    : 'low',
                activeStrategyMode:
                  d.activeStrategyMode === 'seller' ||
                  d.activeStrategyMode === 'exit_strategy' ||
                  d.activeStrategyMode === 'consulting'
                    ? d.activeStrategyMode
                    : 'buyer',
                strategyHeadline: String(d.strategyHeadline ?? ''),
                notes: String(d.notes ?? ''),
                createdAt: timestampToIso(d.createdAt),
                updatedAt: timestampToIso(d.updatedAt),
              };
            })
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'broker_dossiers');
        }
      }

      const activeDateOption = PORTFOLIO_DATE_RANGE_OPTIONS.find(
        (opt) => opt.id === portfolioDateRange
      );
      const liveDealDossier = buildLiveDealDossierSnapshotFromActiveDeal({
        syncedLocation,
        simProInput,
        simProOutput,
        pricing,
        confidenceBreakdown,
        waterAudit,
        utilityRates,
        censusDemographics,
      });

      const filename = downloadPortfolioExecutivePdf({
        portfolioTitle: 'My Stores Portfolio & Live Deal Dossier',
        preparedFor: effectiveBrokerEmail || 'Portfolio Principal',
        dateRangeLabel: activeDateOption?.label ?? 'All Time',
        isSubsetFiltered: dashboardState.isFiltered,
        totalPortfolioLocationCount: locations.length,
        projection: portfolioRoiProjection,
        maintenanceReport: portfolioMaintenanceReport,
        liveDealDossier,
        savedDossiers,
      });

      setPortfolioNotice(
        `Downloaded executive PDF report (${portfolioRoiProjection.includedLocationCount} modeled location${
          portfolioRoiProjection.includedLocationCount === 1 ? '' : 's'
        } + live deal dossier metrics) to ${filename}.`
      );
    } finally {
      setExportingExecutivePdf(false);
    }
  }

  function handleExportEquipmentValuationPdf(): void {
    if (exportingEquipmentPdf) return;
    setExportingEquipmentPdf(true);
    try {
      const targetLocations =
        filteredLocations.length > 0 ? filteredLocations : locations;
      const targetEquipment =
        filteredEquipment.length > 0 ? filteredEquipment : equipment;
      const filename = downloadPortfolioEquipmentValuationPdf({
        locations: targetLocations,
        equipment: targetEquipment,
        portfolioTitle: 'Portfolio Equipment Depreciation & Valuation',
        preparedFor: effectiveBrokerEmail || 'Portfolio Operator',
      });
      setPortfolioNotice(
        `Downloaded Equipment Depreciation & Valuation PDF (${targetEquipment.length} tracked machine${
          targetEquipment.length === 1 ? '' : 's'
        } across ${targetLocations.length} location${
          targetLocations.length === 1 ? '' : 's'
        }) to ${filename}.`
      );
    } finally {
      setExportingEquipmentPdf(false);
    }
  }

  function handleExportLocationEquipmentPdf(loc: LocationRecord): void {
    const locEquipment = equipment.filter((item) => item.locationId === loc.id);
    const filename = downloadLocationEquipmentMaintenancePdf({
      location: loc,
      equipment: equipment,
      preparedFor: effectiveBrokerEmail || 'Store Operator',
    });
    setPortfolioNotice(
      `Downloaded Equipment Report & Maintenance Schedule PDF for ${loc.name} (${locEquipment.length} tracked machine${
        locEquipment.length === 1 ? '' : 's'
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

  const batchBusy = batchUpdatingStatus || batchTagging || batchDeletingLocations;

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

  async function handleBatchApplyLocationTag(mode: 'add' | 'remove' = 'add'): Promise<void> {
    if (batchBusy || selectedLocationIds.length === 0) return;
    const plan = planBatchTagUpdate(locations, selectedLocationIds, batchTagInput, mode);
    if (!plan.tag) {
      setBatchActionError('Enter or select a tag (e.g., Region: Southwest or Tier: Flagship (A)).');
      return;
    }
    if (plan.updates.length === 0) {
      setBatchActionError(null);
      setPortfolioNotice(
        mode === 'add'
          ? `All selected stores already carry "${plan.tag}"${plan.skippedAtLimitCount > 0 ? ` (${plan.skippedAtLimitCount} at ${MAX_LOCATION_TAGS}-tag limit)` : ''}.`
          : `None of the selected stores had tag "${plan.tag}".`
      );
      return;
    }

    setBatchTagging(true);
    setBatchActionError(null);
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < plan.updates.length; i += CHUNK_SIZE) {
        const chunk = plan.updates.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const entry of chunk) {
          batch.update(doc(db, 'locations', entry.locationId), {
            tags: entry.nextTags,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      setBatchTagInput('');
      setPortfolioNotice(
        `${mode === 'add' ? 'Tagged' : 'Removed tag from'} ${plan.updates.length} store${
          plan.updates.length === 1 ? '' : 's'
        } with "${plan.tag}".`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to update tags on selected locations.';
      setBatchActionError(msg);
      handleFirestoreError(err, OperationType.WRITE, 'locations');
    } finally {
      setBatchTagging(false);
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
          <a
            href={
              buildGseCrmIntakeUrl(
                buildGseCrmParamsFromActiveSession(
                  readBovHandoffSession(),
                  readBovEnrichmentSession(),
                  { source: 'broker_workspace' }
                )
              ) || GSE_CRM_INTAKE_URL
            }
            target="_blank"
            rel="noopener noreferrer"
            data-testid="broker-gse-crm-intake-cta"
            className="hidden lg:flex items-center gap-1 text-xs font-semibold text-[#E5C989] hover:text-white whitespace-nowrap"
          >
            <span>GSE Seller Intake</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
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
                    {item.id === 'analytics' && unreadAlertCount > 0 && (
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isActive ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                        }`}
                      >
                        {unreadAlertCount}
                      </span>
                    )}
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
            <div className="text-[11px] text-slate-500 truncate" title={effectiveBrokerEmail}>
              {effectiveBrokerEmail}
            </div>
            {otpUser && (
              <div className="inline-flex items-center px-2 py-0.5 rounded bg-[#0A1628] text-[#E5C989] text-[10px] font-mono font-bold uppercase">
                {otpUser.role === 'master' ? 'Master OTP Session' : 'Verified OTP Session'}
              </div>
            )}
            <PWAInstallButton variant="sidebar" />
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
            <Suspense
              fallback={
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
                  <div className="w-6 h-6 rounded-full border-2 border-[#0A1628] border-t-[#C8A661] animate-spin" />
                  <span className="text-xs font-mono tracking-wider uppercase text-slate-500">
                    Loading workspace module…
                  </span>
                </div>
              }
            >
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
                onOpenPublicBuyers={() => navigateTo('/buy')}
                onOpenPublicSellers={() => navigateTo('/sell-your-laundromat')}
              />
            )}
            {section === 'deal-scout' && (
              <DealScoutOutreachTab getIdToken={getIdToken} onNavigate={navigateTo} />
            )}
            {section === 'buyer-mandates' && (
              <BuyerMandatesTab getIdToken={getIdToken} onNavigate={navigateTo} />
            )}
            {section === 'analytics' && (
              <AnalyticsCommandView getIdToken={getIdToken} />
            )}
            {section === 'buyers-crm' && (
              <BuyersCrmTab getIdToken={getIdToken} />
            )}
            {section === 'funding-leads' && (
              <FundingLeadsCrmTab
                user={user}
                authReady={authReady}
                isAdmin={isAdmin}
                onNavigate={navigateTo}
              />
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
            {section === 'email-automation' && (
              <EmailAutomationView
                locations={locations}
                onOpenMyStores={() => setSection('overview')}
              />
            )}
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
                userEmail={effectiveBrokerEmail || null}
                emailVerified={Boolean(otpUser?.verified || user?.emailVerified)}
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
                      data-testid="my-stores-compare-modal-btn"
                      onClick={() => setActiveModal('compare-stores')}
                      className="min-h-[40px] px-3.5 py-2 rounded-md border border-[#1B7A78]/50 bg-[#1B7A78]/10 text-[#0A1628] text-sm font-semibold hover:bg-[#1B7A78]/18 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Columns3 className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
                      <span>Compare Stores</span>
                    </button>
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
                      data-testid="export-lease-schedule-csv-btn"
                      onClick={handleExportLeaseScheduleCsv}
                      disabled={locations.length === 0}
                      title="Export all store lease expiration dates, landlord contact details, and escalation notes to CSV"
                      className="min-h-[40px] px-3.5 py-2 rounded-md border border-[#1B7A78]/40 bg-white text-[#0A1628] text-sm font-medium hover:bg-[#1B7A78]/8 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
                      <span>Export Leases CSV</span>
                    </button>
                    <button
                      type="button"
                      data-testid="my-stores-export-analysis-btn"
                      onClick={() => setPortfolioAnalysisExportOpen(true)}
                      disabled={locations.length === 0}
                      title="Preview and export a styled portfolio analysis report (PDF, Visual HTML, CSV, or Print)"
                      className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      <FileDown className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Export Analysis</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportExecutivePdf()}
                      disabled={exportingExecutivePdf}
                      className="min-h-[40px] px-3.5 py-2 rounded-md border border-[#C8A661]/60 bg-[#C8A661]/15 text-[#0A1628] text-sm font-semibold hover:bg-[#C8A661]/25 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {exportingExecutivePdf ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#0A1628]" aria-hidden="true" />
                      ) : (
                        <FileDown className="w-4 h-4 text-[#0A1628]" aria-hidden="true" />
                      )}
                      <span>{exportingExecutivePdf ? 'Generating...' : 'Executive PDF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportEquipmentValuationPdf}
                      disabled={
                        exportingEquipmentPdf ||
                        (locations.length === 0 && equipment.length === 0)
                      }
                      className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-200 bg-white text-[#0A1628] text-sm font-medium hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {exportingEquipmentPdf ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#0A1628]" aria-hidden="true" />
                      ) : (
                        <FileDown className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                      )}
                      <span>
                        {exportingEquipmentPdf ? 'Building PDF...' : 'Equipment Valuation PDF'}
                      </span>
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

                {/* KPI Summary Strip (Reflects Real-Time Filtered Metrics with Staggered Entrance Animations, Per-Digit Counter Morphs, Lease Notification Badges & Monthly Growth Sparklines) */}
                <section
                  aria-label="Store portfolio metrics"
                  data-testid="my-stores-kpi-strip"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
                >
                  <div
                    className={`wbh-kpi-card wbh-kpi-slide-up wbh-stagger-0 ${kpiStripPulse.isPulsing ? 'wbh-kpi-card-morphing' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
                    data-testid="kpi-card-locations"
                  >
                    <div className={kpiInnerMorphClass}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-500">Locations</span>
                        {dashboardState.isLocationFiltered && (
                          <span
                            key={`loc-filter-${metrics.locationCount}-${metrics.totalLocationCount}-${leaseRenewalFilter}`}
                            className="wbh-enter text-[11px] font-mono tabular-nums text-slate-400"
                          >
                            of {metrics.totalLocationCount}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-3">
                        <div className="text-2xl font-semibold font-mono tabular-nums text-[#0A1628] leading-none">
                          <AnimatedCounter
                            value={metrics.locationCount}
                            easing="easeOutExpo"
                            staggerDelayMs={0}
                            transitionKey={kpiCounterTransitionKey}
                            highlightDelta={true}
                            morphDigits={true}
                          />
                        </div>
                        <KpiMonthlyGrowthSparkline
                          data={myStoresKpiSparklines.locations}
                          transitionKey={`${kpiFilterSignature}:${metrics.locationCount}`}
                          entranceDelayMs={110}
                        />
                      </div>
                    </div>
                    {(kpiLeaseBadges.hasUrgent30d || kpiLeaseBadges.hasWarning90d) && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1.5">
                        {kpiLeaseBadges.hasUrgent30d ? (
                          <button
                            type="button"
                            data-testid="kpi-locations-lease-alert"
                            aria-pressed={leaseRenewalFilter === '30d'}
                            title={kpiLeaseBadges.urgent30dTooltip}
                            onClick={() =>
                              setLeaseRenewalFilter((prev) => (prev === '30d' ? 'all' : '30d'))
                            }
                            className={`wbh-badge-enter wbh-lease-urgent-pulse inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                              leaseRenewalFilter === '30d'
                                ? 'border-red-700 bg-red-700 text-white'
                                : 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>
                              {kpiLeaseBadges.within30DaysCount} store
                              {kpiLeaseBadges.within30DaysCount === 1 ? '' : 's'} ≤30d
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid="kpi-locations-lease-alert"
                            aria-pressed={leaseRenewalFilter === '90d'}
                            title={kpiLeaseBadges.warning90dTooltip}
                            onClick={() =>
                              setLeaseRenewalFilter((prev) => (prev === '90d' ? 'all' : '90d'))
                            }
                            className={`wbh-badge-enter inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                              leaseRenewalFilter === '90d'
                                ? 'border-amber-700 bg-amber-700 text-white'
                                : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                            }`}
                          >
                            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>
                              {kpiLeaseBadges.within90DaysCount} store
                              {kpiLeaseBadges.within90DaysCount === 1 ? '' : 's'} ≤90d
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div
                    className={`wbh-kpi-card wbh-kpi-slide-up wbh-stagger-1 ${kpiStripPulse.isPulsing ? 'wbh-kpi-card-morphing' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
                    data-testid="kpi-card-machines"
                  >
                    <div className={kpiInnerMorphClass}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-500">Tracked Machines</span>
                        {dashboardState.isFiltered && (
                          <span
                            key={`eq-filter-${metrics.equipmentCount}-${metrics.totalEquipmentCount}-${leaseRenewalFilter}`}
                            className="wbh-enter text-[11px] font-mono tabular-nums text-slate-400"
                          >
                            of {metrics.totalEquipmentCount}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-3">
                        <div className="text-2xl font-semibold font-mono tabular-nums text-[#0A1628] leading-none">
                          <AnimatedCounter
                            value={metrics.equipmentCount}
                            easing="easeOutExpo"
                            staggerDelayMs={65}
                            transitionKey={kpiCounterTransitionKey}
                            highlightDelta={true}
                            morphDigits={true}
                          />
                        </div>
                        <KpiMonthlyGrowthSparkline
                          data={myStoresKpiSparklines.machines}
                          transitionKey={`${kpiFilterSignature}:${metrics.equipmentCount}`}
                          entranceDelayMs={180}
                        />
                      </div>
                    </div>
                  </div>
                  <div
                    className={`wbh-kpi-card wbh-kpi-slide-up wbh-stagger-2 ${kpiStripPulse.isPulsing ? 'wbh-kpi-card-morphing' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
                    data-testid="kpi-card-service"
                  >
                    <div className={kpiInnerMorphClass}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-500">Service Attention</span>
                        {portfolioMaintenanceReport.overdueIntervalCount > 0 && (
                          <span className="wbh-enter text-[11px] font-mono tabular-nums font-semibold text-red-700">
                            {portfolioMaintenanceReport.overdueIntervalCount} past PM hrs
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-3">
                        <div
                          className={`text-2xl font-semibold font-mono tabular-nums leading-none transition-colors duration-200 ${
                            metrics.serviceNeeded > 0 || portfolioMaintenanceReport.overdueIntervalCount > 0
                              ? 'text-amber-700'
                              : 'text-[#0A1628]'
                          }`}
                        >
                          <AnimatedCounter
                            value={metrics.serviceNeeded}
                            easing="easeOutExpo"
                            staggerDelayMs={130}
                            transitionKey={kpiCounterTransitionKey}
                            highlightDelta={true}
                            morphDigits={true}
                          />
                        </div>
                        <KpiMonthlyGrowthSparkline
                          data={myStoresKpiSparklines.service}
                          transitionKey={`${kpiFilterSignature}:${metrics.serviceNeeded}`}
                          entranceDelayMs={250}
                        />
                      </div>
                    </div>
                  </div>
                  <div
                    className={`wbh-kpi-card wbh-kpi-slide-up wbh-stagger-3 ${kpiStripPulse.isPulsing ? 'wbh-kpi-card-morphing' : ''} border border-slate-200 rounded-lg bg-white p-5 flex flex-col justify-between`}
                    data-testid="kpi-card-rent"
                  >
                    <div className={kpiInnerMorphClass}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-500">Monthly Lease Total</span>
                        {dashboardState.isLocationFiltered && (
                          <span
                            key={`rent-filter-${metrics.totalRent}-${leaseRenewalFilter}`}
                            className="wbh-enter text-[11px] font-mono tabular-nums text-slate-400"
                          >
                            Filtered
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-3">
                        <div className="text-2xl font-semibold font-mono tabular-nums text-[#C8A661] leading-none min-w-0 truncate">
                          <AnimatedCounter
                            value={metrics.totalRent}
                            formatter={formatCurrency}
                            easing="easeOutExpo"
                            staggerDelayMs={195}
                            transitionKey={kpiCounterTransitionKey}
                            highlightDelta={true}
                            morphDigits={true}
                          />
                        </div>
                        <KpiMonthlyGrowthSparkline
                          data={myStoresKpiSparklines.lease}
                          formatValue={formatCurrency}
                          transitionKey={`${kpiFilterSignature}:${metrics.totalRent}`}
                          entranceDelayMs={320}
                        />
                      </div>
                    </div>
                    {kpiLeaseBadges.hasUrgent30d || kpiLeaseBadges.hasWarning90d ? (
                      <div
                        role="group"
                        aria-label="Lease expiration renewal notifications"
                        data-testid="kpi-lease-notification-badges"
                        className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5"
                      >
                        {kpiLeaseBadges.hasUrgent30d && (
                          <button
                            type="button"
                            data-testid="kpi-lease-badge-30d"
                            aria-pressed={leaseRenewalFilter === '30d'}
                            title={kpiLeaseBadges.urgent30dTooltip}
                            onClick={() =>
                              setLeaseRenewalFilter((prev) => (prev === '30d' ? 'all' : '30d'))
                            }
                            className={`wbh-badge-enter wbh-lease-urgent-pulse inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                              leaseRenewalFilter === '30d'
                                ? 'border-red-700 bg-red-700 text-white'
                                : 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>
                              {kpiLeaseBadges.within30DaysCount}{' '}
                              {kpiLeaseBadges.hasWarning90d ? '≤30d' : '≤30d urgent'}
                            </span>
                          </button>
                        )}
                        {kpiLeaseBadges.hasWarning90d && (
                          <button
                            type="button"
                            data-testid="kpi-lease-badge-90d"
                            aria-pressed={leaseRenewalFilter === '90d'}
                            title={kpiLeaseBadges.warning90dTooltip}
                            onClick={() =>
                              setLeaseRenewalFilter((prev) => (prev === '90d' ? 'all' : '90d'))
                            }
                            className={`wbh-badge-enter inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                              leaseRenewalFilter === '90d'
                                ? 'border-amber-700 bg-amber-700 text-white'
                                : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                            }`}
                          >
                            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>
                              {kpiLeaseBadges.within90DaysCount}{' '}
                              {kpiLeaseBadges.hasUrgent30d ? '≤90d' : '≤90d warning'}
                            </span>
                          </button>
                        )}
                      </div>
                    ) : portfolioLeaseSummary.alertCount > 0 ? (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid="kpi-lease-badge-180d"
                          aria-pressed={leaseRenewalFilter === '180d'}
                          onClick={() =>
                            setLeaseRenewalFilter((prev) => (prev === '180d' ? 'all' : '180d'))
                          }
                          className={`wbh-badge-enter inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                            leaseRenewalFilter === '180d'
                              ? 'border-[#0A1628] bg-[#0A1628] text-white'
                              : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>
                            {portfolioLeaseSummary.alertCount} ≤180d renewal
                            {portfolioLeaseSummary.alertCount === 1 ? '' : 's'}
                          </span>
                        </button>
                      </div>
                    ) : portfolioLeaseSummary.nextExpiring?.countdown.formattedDate ? (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500 font-mono tabular-nums">
                        Next renewal: {portfolioLeaseSummary.nextExpiring.countdown.formattedDate}
                      </div>
                    ) : null}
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

                    {portfolioTagFacets.length > 0 && (
                      <div
                        role="group"
                        aria-label="Filter portfolio by location tag"
                        data-testid="my-stores-tag-filter-bar"
                        className="flex flex-wrap items-center gap-1.5 pt-1"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 mr-1">
                          <Tag className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                          <span>Tags:</span>
                        </span>
                        <button
                          type="button"
                          data-testid="location-tag-filter-all"
                          onClick={() => setLocationTagFilter('all')}
                          className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                            locationTagFilter === 'all'
                              ? 'bg-[#0A1628] text-white'
                              : 'bg-slate-100 text-slate-600 hover:text-[#0A1628]'
                          }`}
                        >
                          All Tags ({locations.length})
                        </button>
                        {portfolioTagFacets.map((facet) => (
                          <button
                            key={facet.tag}
                            type="button"
                            data-testid={`location-tag-filter-${facet.tag}`}
                            onClick={() =>
                              setLocationTagFilter((prev) =>
                                prev.toLowerCase() === facet.tag.toLowerCase() ? 'all' : facet.tag
                              )
                            }
                            className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                              locationTagFilter.toLowerCase() === facet.tag.toLowerCase()
                                ? 'bg-[#1B7A78] text-white'
                                : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300 hover:text-[#0A1628]'
                            }`}
                          >
                            {facet.tag}{' '}
                            <span className="font-mono tabular-nums opacity-75">
                              ({facet.count})
                            </span>
                          </button>
                        ))}
                        {untaggedLocationsCount > 0 && (
                          <button
                            type="button"
                            data-testid="location-tag-filter-untagged"
                            onClick={() =>
                              setLocationTagFilter((prev) =>
                                prev === UNTAGGED_GROUP_KEY ? 'all' : UNTAGGED_GROUP_KEY
                              )
                            }
                            className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                              locationTagFilter === UNTAGGED_GROUP_KEY
                                ? 'bg-[#0A1628] text-white'
                                : 'bg-white border border-slate-200 text-slate-500 hover:border-slate-300 hover:text-[#0A1628]'
                            }`}
                          >
                            Untagged{' '}
                            <span className="font-mono tabular-nums opacity-75">
                              ({untaggedLocationsCount})
                            </span>
                          </button>
                        )}
                      </div>
                    )}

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
                  onExportLocationPdf={handleExportLocationEquipmentPdf}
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
                  onUpdateEquipmentHours={handleUpdateEquipmentHours}
                  onFlagServiceDue={handleFlagEquipmentServiceDue}
                  onLogServiceReset={handleLogEquipmentServiceReset}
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

                <PortfolioMonthlyGrossRevenueComparisonChart
                  locations={filteredLocations}
                  equipment={chartEquipment}
                  totalLocationsCount={locations.length}
                  isFiltered={dashboardState.isFiltered}
                  onResetFilters={resetPortfolioFilters}
                  dateRange={portfolioDateRange}
                  onDateRangeChange={setPortfolioDateRange}
                  operatorTargetMonthlyRevenue={roiAssumptions.targetMonthlyGrossRevenueUsd}
                  onChangeOperatorTargetMonthlyRevenue={(nextTarget) =>
                    setRoiAssumptions((prev) => ({
                      ...prev,
                      targetMonthlyGrossRevenueUsd: nextTarget,
                    }))
                  }
                />

                <PortfolioRevenueRentCoverageChart
                  locations={filteredLocations}
                  equipment={chartEquipment}
                  totalLocationsCount={locations.length}
                  isFiltered={dashboardState.isFiltered}
                  onResetFilters={resetPortfolioFilters}
                  dateRange={portfolioDateRange}
                  onDateRangeChange={setPortfolioDateRange}
                />

                <PortfolioRevenueForecastChart
                  locations={filteredLocations}
                  equipment={chartEquipment}
                  totalLocationsCount={locations.length}
                  isFiltered={dashboardState.isFiltered}
                  onResetFilters={resetPortfolioFilters}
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
                  onOpenCleanbiProspector={() => setSection('cleanbi')}
                />

                {/* Interactive Multi-Store ROI & Cash-Flow Projection Calculator */}
                <PortfolioRoiCalculatorCard
                  projection={portfolioRoiProjection}
                  assumptions={roiAssumptions}
                  onChangeAssumptions={setRoiAssumptions}
                  onExportExecutivePdf={() => void handleExportExecutivePdf()}
                  exportingPdf={exportingExecutivePdf}
                  isSubsetFiltered={dashboardState.isFiltered}
                  totalPortfolioLocationCount={locations.length}
                  onAddLocation={openLocationModal}
                />

                {/* Lease Renewal Countdown Alerts Banner */}
                {portfolioLeaseSummary.alertCount > 0 && (
                  <section
                    data-testid="lease-renewal-alerts-banner"
                    aria-label="Lease renewal countdown alerts"
                    className={`rounded-lg border px-4 py-3.5 space-y-3 ${
                      portfolioLeaseSummary.expiredCount > 0 ||
                      portfolioLeaseSummary.criticalCount > 0
                        ? 'border-red-200 bg-red-50/60'
                        : 'border-amber-200 bg-amber-50/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {portfolioLeaseSummary.expiredCount > 0 ||
                        portfolioLeaseSummary.criticalCount > 0 ? (
                          <AlertTriangle
                            className="w-4 h-4 text-red-700 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Clock
                            className="w-4 h-4 text-amber-700 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-semibold text-[#0A1628]">
                          Lease Renewal Countdown Alerts
                        </span>
                        <span className="text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-700">
                          {[
                            portfolioLeaseSummary.expiredCount > 0
                              ? `${portfolioLeaseSummary.expiredCount} expired`
                              : null,
                            portfolioLeaseSummary.within30DaysCount > 0
                              ? `${portfolioLeaseSummary.within30DaysCount} urgent (≤30d)`
                              : null,
                            portfolioLeaseSummary.criticalCount > 0
                              ? `${portfolioLeaseSummary.criticalCount} critical (≤90d)`
                              : null,
                            portfolioLeaseSummary.warningCount > 0
                              ? `${portfolioLeaseSummary.warningCount} soon (≤180d)`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {portfolioLeaseSummary.within30DaysCount > 0 && (
                          <button
                            type="button"
                            data-testid="banner-lease-filter-30d"
                            aria-pressed={leaseRenewalFilter === '30d'}
                            onClick={() =>
                              setLeaseRenewalFilter((prev) => (prev === '30d' ? 'all' : '30d'))
                            }
                            className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              leaseRenewalFilter === '30d'
                                ? 'bg-red-700 text-white'
                                : 'border border-red-300 bg-white text-red-800 hover:bg-red-50'
                            }`}
                          >
                            ≤30d Urgent ({portfolioLeaseSummary.within30DaysCount})
                          </button>
                        )}
                        {portfolioLeaseSummary.within90DaysCount > 0 && (
                          <button
                            type="button"
                            data-testid="banner-lease-filter-90d"
                            aria-pressed={leaseRenewalFilter === '90d'}
                            onClick={() =>
                              setLeaseRenewalFilter((prev) => (prev === '90d' ? 'all' : '90d'))
                            }
                            className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              leaseRenewalFilter === '90d'
                                ? 'bg-[#0A1628] text-white'
                                : 'border border-amber-300 bg-white text-amber-900 hover:bg-amber-50'
                            }`}
                          >
                            ≤90d Warnings ({portfolioLeaseSummary.within90DaysCount})
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="lease-renewal-filter-toggle"
                          aria-pressed={leaseRenewalFilter === '180d'}
                          onClick={() =>
                            setLeaseRenewalFilter((prev) => (prev === '180d' ? 'all' : '180d'))
                          }
                          className={`min-h-[30px] px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            leaseRenewalFilter === '180d'
                              ? 'bg-[#0A1628] text-white'
                              : 'border border-slate-300 bg-white text-[#0A1628] hover:bg-slate-50'
                          }`}
                        >
                          {leaseRenewalFilter === '180d'
                            ? 'Showing All ≤180d'
                            : `All Renewals (${portfolioLeaseSummary.alertCount})`}
                        </button>
                        <button
                          type="button"
                          data-testid="banner-export-lease-schedule-csv-btn"
                          onClick={handleExportLeaseScheduleCsv}
                          className="min-h-[30px] px-2.5 py-1 rounded-md border border-[#1B7A78]/50 bg-white text-[#0A1628] text-xs font-semibold hover:bg-[#1B7A78]/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                          <span>Export Leases CSV</span>
                        </button>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200/70 border-t border-slate-200/70 pt-1">
                      {portfolioLeaseSummary.alerts.slice(0, 4).map((item) => {
                        const urgentTone =
                          item.countdown.urgency === 'expired' ||
                          item.countdown.urgency === 'critical'
                            ? 'text-red-700'
                            : 'text-amber-800';
                        return (
                          <div
                            key={item.location.id}
                            data-testid={`lease-alert-row-${item.location.id}`}
                            className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                              <span className="font-semibold text-[#0A1628]">
                                {item.location.name}
                              </span>
                              <span className="text-slate-400" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-slate-600">
                                {item.countdown.formattedDate}
                              </span>
                              <span className="text-slate-400" aria-hidden="true">
                                ·
                              </span>
                              <span className={`font-semibold font-mono tabular-nums ${urgentTone}`}>
                                {item.countdown.statusLabel} ({item.countdown.shortLabel})
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => openEditLocationModal(item.location)}
                              className="text-xs font-semibold text-[#0A1628] hover:text-[#1B7A78] underline underline-offset-2 cursor-pointer whitespace-nowrap"
                            >
                              Update Lease
                            </button>
                          </div>
                        );
                      })}
                      {portfolioLeaseSummary.alerts.length > 4 && (
                        <div className="pt-2 text-[11px] text-slate-600">
                          +{portfolioLeaseSummary.alerts.length - 4} additional store
                          {portfolioLeaseSummary.alerts.length - 4 === 1 ? '' : 's'} within 180-day
                          renewal window.
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* Locations */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-base font-semibold text-[#0A1628]">Locations</h2>
                      {locationStatusFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setLocationStatusFilter('all')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#0A1628]/20 bg-[#F8FAFC] text-xs font-medium text-[#0A1628] hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                        >
                          <span>Status: {LOCATION_STATUS_LABELS[locationStatusFilter]}</span>
                          <X className="w-3 h-3 text-slate-500" aria-hidden="true" />
                        </button>
                      )}
                      {locationTagFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setLocationTagFilter('all')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#1B7A78]/30 bg-[#1B7A78]/10 text-xs font-medium text-[#0A1628] hover:bg-[#1B7A78]/15 whitespace-nowrap cursor-pointer"
                        >
                          <span>
                            Tag:{' '}
                            {locationTagFilter === UNTAGGED_GROUP_KEY
                              ? 'Untagged'
                              : locationTagFilter}
                          </span>
                          <X className="w-3 h-3 text-slate-500" aria-hidden="true" />
                        </button>
                      )}
                      {leaseRenewalFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setLeaseRenewalFilter('all')}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium whitespace-nowrap cursor-pointer ${
                            leaseRenewalFilter === '30d'
                              ? 'border-red-300 bg-red-50 text-red-900 hover:bg-red-100'
                              : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                          }`}
                        >
                          <span>
                            {leaseRenewalFilter === '30d'
                              ? 'Lease Expiring ≤30d'
                              : leaseRenewalFilter === '90d'
                                ? 'Lease Warnings ≤90d'
                                : 'Lease Renewals ≤180d'}
                          </span>
                          <X
                            className={`w-3 h-3 ${
                              leaseRenewalFilter === '30d' ? 'text-red-700' : 'text-amber-700'
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div
                        role="group"
                        data-testid="my-stores-view-switcher"
                        aria-label="Switch My Stores view mode"
                        className="inline-flex items-center p-1 bg-slate-100 rounded-md"
                      >
                        <button
                          type="button"
                          data-testid="my-stores-view-table"
                          aria-pressed={storesViewMode === 'table'}
                          onClick={() => setStoresViewMode('table')}
                          className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                            storesViewMode === 'table'
                              ? 'bg-[#0A1628] text-white'
                              : 'text-slate-600 hover:text-[#0A1628]'
                          }`}
                        >
                          <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Table</span>
                        </button>
                        <button
                          type="button"
                          data-testid="my-stores-view-calendar"
                          aria-pressed={storesViewMode === 'calendar'}
                          onClick={() => setStoresViewMode('calendar')}
                          className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                            storesViewMode === 'calendar'
                              ? 'bg-[#0A1628] text-white'
                              : 'text-slate-600 hover:text-[#0A1628]'
                          }`}
                        >
                          <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Calendar</span>
                        </button>
                      </div>

                      <div
                        role="group"
                        data-testid="lease-window-quick-filter"
                        aria-label="Quick filter locations by lease expiration window"
                        className="inline-flex items-center p-1 bg-slate-100 rounded-md max-w-full overflow-x-auto"
                      >
                        <span className="inline-flex items-center gap-1 px-2 text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                          <Clock className="w-3 h-3 text-amber-700" aria-hidden="true" />
                          <span>Lease:</span>
                        </span>
                        <button
                          type="button"
                          data-testid="lease-quick-filter-all"
                          aria-pressed={leaseRenewalFilter === 'all'}
                          onClick={() => setLeaseRenewalFilter('all')}
                          className={`min-h-[30px] px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                            leaseRenewalFilter === 'all'
                              ? 'bg-[#0A1628] text-white'
                              : 'text-slate-600 hover:text-[#0A1628]'
                          }`}
                        >
                          All
                        </button>
                        <button
                          type="button"
                          data-testid="lease-quick-filter-30d"
                          aria-pressed={leaseRenewalFilter === '30d'}
                          onClick={() =>
                            setLeaseRenewalFilter((prev) => (prev === '30d' ? 'all' : '30d'))
                          }
                          className={`min-h-[30px] px-2.5 py-1 text-xs font-semibold font-mono tabular-nums rounded transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                            leaseRenewalFilter === '30d'
                              ? 'bg-red-700 text-white'
                              : portfolioLeaseSummary.within30DaysCount > 0
                                ? 'text-red-700 hover:bg-red-50'
                                : 'text-slate-600 hover:text-[#0A1628]'
                          }`}
                        >
                          ≤30d
                          {portfolioLeaseSummary.within30DaysCount > 0
                            ? ` (${portfolioLeaseSummary.within30DaysCount})`
                            : ''}
                        </button>
                        <button
                          type="button"
                          data-testid="lease-quick-filter-90d"
                          aria-pressed={leaseRenewalFilter === '90d'}
                          onClick={() =>
                            setLeaseRenewalFilter((prev) => (prev === '90d' ? 'all' : '90d'))
                          }
                          className={`min-h-[30px] px-2.5 py-1 text-xs font-semibold font-mono tabular-nums rounded transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                            leaseRenewalFilter === '90d'
                              ? 'bg-[#0A1628] text-white'
                              : portfolioLeaseSummary.within90DaysCount > 0
                                ? 'text-amber-800 hover:bg-amber-50'
                                : 'text-slate-600 hover:text-[#0A1628]'
                          }`}
                        >
                          ≤90d
                          {portfolioLeaseSummary.within90DaysCount > 0
                            ? ` (${portfolioLeaseSummary.within90DaysCount})`
                            : ''}
                        </button>
                      </div>

                      {storesViewMode === 'table' && (
                        <div
                          role="group"
                          aria-label="Group locations by tag category"
                          className="inline-flex items-center p-1 bg-slate-100 rounded-md max-w-full overflow-x-auto"
                        >
                          <span className="inline-flex items-center gap-1 px-2 text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                            <Layers className="w-3 h-3 text-[#1B7A78]" aria-hidden="true" />
                            <span>Group:</span>
                          </span>
                          {LOCATION_TAG_GROUP_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              data-testid={`locations-group-by-${opt.id}`}
                              onClick={() => setLocationGroupMode(opt.id)}
                              className={`min-h-[30px] px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                                locationGroupMode === opt.id
                                  ? 'bg-[#0A1628] text-white'
                                  : 'text-slate-600 hover:text-[#0A1628]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}
                      <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                        {sortedFilteredLocations.length}
                        {locationStatusFilter !== 'all' ||
                        locationTagFilter !== 'all' ||
                        leaseRenewalFilter !== 'all' ||
                        searchQuery.trim()
                          ? ` of ${locations.length}`
                          : ''}{' '}
                        shown
                      </span>
                    </div>
                  </div>

                  {storesViewMode === 'table' && selectedLocationIds.length > 0 && (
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
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="text"
                              list="wbh-location-tag-suggestions"
                              maxLength={MAX_LOCATION_TAG_LENGTH}
                              value={batchTagInput}
                              disabled={batchBusy}
                              onChange={(e) => {
                                setBatchActionError(null);
                                setBatchTagInput(e.target.value);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleBatchApplyLocationTag('add');
                                }
                              }}
                              aria-label="Tag to apply to selected locations"
                              placeholder="Region: Southwest"
                              className="min-h-[36px] w-40 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                            />
                            <datalist id="wbh-location-tag-suggestions">
                              {LOCATION_TAG_PRESET_GROUPS.flatMap((grp) => grp.presets).map(
                                (preset) => (
                                  <option key={preset} value={preset} />
                                )
                              )}
                              {portfolioTagFacets.map((facet) => (
                                <option key={`existing-${facet.tag}`} value={facet.tag} />
                              ))}
                            </datalist>
                            <button
                              type="button"
                              data-testid="batch-apply-tag-btn"
                              disabled={batchBusy || !batchTagInput.trim()}
                              onClick={() => void handleBatchApplyLocationTag('add')}
                              className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#1B7A78]/40 bg-[#1B7A78]/10 hover:bg-[#1B7A78]/20 disabled:opacity-50 text-[#0A1628] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {batchTagging ? 'Tagging...' : 'Add Tag'}
                            </button>
                          </div>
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

                  {storesViewMode === 'calendar' ? (
                    <MyStoresCalendarView
                      locations={sortedFilteredLocations}
                      equipment={chartEquipment}
                      onEditLocation={openEditLocationModal}
                      onOpenLeaseAlerts={() => setSection('email-automation')}
                      onLogServiceReset={handleLogEquipmentServiceReset}
                      onFlagServiceDue={handleFlagEquipmentServiceDue}
                      onAddLocation={openLocationModal}
                      onAddMachine={openEquipmentModal}
                    />
                  ) : locations.length === 0 ? (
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
                      <table className="w-full text-left border-separate border-spacing-0 text-sm">
                        <thead>
                          <tr className="bg-slate-50 text-xs font-medium text-slate-500 [&>th]:border-b [&>th]:border-slate-200">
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
                              data-testid="locations-header-revenue-trend"
                              className="py-3 px-4 text-right whitespace-nowrap"
                            >
                              6-Mo Gross Trend
                            </th>
                            <th
                              className="py-3 px-4"
                              aria-sort={
                                locationSort?.column === 'leaseExpiration'
                                  ? locationSort.direction === 'asc'
                                    ? 'ascending'
                                    : 'descending'
                                  : 'none'
                              }
                            >
                              <button
                                type="button"
                                data-testid="locations-sort-leaseExpiration"
                                onClick={() => handleSortLocationColumn('leaseExpiration')}
                                className={`inline-flex items-center gap-1.5 font-medium transition-colors rounded whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                                  locationSort?.column === 'leaseExpiration'
                                    ? 'text-[#0A1628] font-semibold'
                                    : 'text-slate-500 hover:text-[#0A1628]'
                                }`}
                                aria-label={`Sort by Lease Expiration (${
                                  locationSort?.column === 'leaseExpiration' &&
                                  locationSort.direction === 'asc'
                                    ? 'currently soonest first, switch to furthest first'
                                    : 'switch to soonest first'
                                })`}
                              >
                                <span>Lease Expiration</span>
                                {renderLocationSortIcon('leaseExpiration')}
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
                                colSpan={9}
                                className="py-8 px-4 text-center text-xs text-slate-500"
                              >
                                <span>
                                  {leaseRenewalFilter !== 'all'
                                    ? leaseRenewalFilter === '30d'
                                      ? 'No saved locations have leases expiring within 30 days.'
                                      : leaseRenewalFilter === '90d'
                                        ? 'No saved locations have leases expiring within 90 days.'
                                        : 'No locations match the current 180-day lease renewal alert filter.'
                                    : locationTagFilter !== 'all'
                                      ? `No saved locations match tag "${
                                          locationTagFilter === UNTAGGED_GROUP_KEY
                                            ? 'Untagged'
                                            : locationTagFilter
                                        }".`
                                      : locationStatusFilter !== 'all'
                                        ? `No saved locations currently have status "${LOCATION_STATUS_LABELS[locationStatusFilter]}".`
                                        : 'No saved locations match your current search filter.'}
                                </span>
                                {(locationStatusFilter !== 'all' ||
                                  locationTagFilter !== 'all' ||
                                  leaseRenewalFilter !== 'all') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLocationStatusFilter('all');
                                      setLocationTagFilter('all');
                                      setLeaseRenewalFilter('all');
                                    }}
                                    className="ml-2 font-semibold text-[#0A1628] underline underline-offset-4 hover:text-[#C8A661] cursor-pointer"
                                  >
                                    Show all locations
                                  </button>
                                )}
                              </td>
                            </tr>
                          ) : (
                            groupedLocations.map((group) => (
                              <Fragment key={group.groupKey}>
                                {locationGroupMode !== 'none' && (
                                  <tr
                                    data-testid={`location-group-header-${group.groupKey}`}
                                    className="bg-[#F8FAFC] border-y border-slate-200"
                                  >
                                    <td colSpan={9} className="py-2.5 px-4">
                                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <div className="inline-flex items-center gap-2">
                                          <span className="font-semibold text-[#0A1628]">
                                            {group.groupLabel}
                                          </span>
                                          <span className="text-slate-400" aria-hidden="true">·</span>
                                          <span className="text-slate-500">
                                            {group.categoryLabel}
                                          </span>
                                        </div>
                                        <div className="font-mono tabular-nums text-slate-600 flex items-center gap-3">
                                          <span>
                                            {group.locations.length} store
                                            {group.locations.length === 1 ? '' : 's'} ({group.activeCount}{' '}
                                            active)
                                          </span>
                                          <span className="text-slate-300" aria-hidden="true">·</span>
                                          <span className="font-semibold text-[#0A1628]">
                                            {formatCurrency(group.totalMonthlyRent)}/mo rent
                                          </span>
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                                {group.locations.map((loc) => {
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
                                  const locDisplayTags = loc.tags ?? [];
                                  const lease = getLeaseCountdownStatus(loc.leaseExpirationDate);
                                  const isLeaseWithin90Days =
                                    lease.urgency === 'expired' ||
                                    (lease.urgency === 'critical' &&
                                      lease.daysRemaining !== null &&
                                      lease.daysRemaining <= LEASE_CRITICAL_THRESHOLD_DAYS);
                                  const isLeaseSevere =
                                    lease.urgency === 'expired' ||
                                    (lease.daysRemaining !== null &&
                                      lease.daysRemaining <= LEASE_IMMEDIATE_THRESHOLD_DAYS);
                                  const trailingRevenueTrend =
                                    trailingSixMonthRevenueByLocationId.get(loc.id) ??
                                    buildStoreTrailingSixMonthRevenueTrend({
                                      locationId: loc.id,
                                      monthlyRevenue: storeMetric?.monthlyRevenue ?? 0,
                                      previousMonthlyRevenue: loc.previousMonthlyRevenue,
                                      status: loc.status,
                                    });
                                  const rowBgClass = isSelected
                                    ? 'bg-[#0A1628]/[0.04]'
                                    : isLeaseSevere
                                      ? 'bg-red-50/35'
                                      : isLeaseWithin90Days
                                        ? 'bg-amber-50/35'
                                        : 'bg-white';
                                  return (
                                    <tr
                                      key={loc.id}
                                      data-lease-warning-90d={isLeaseWithin90Days ? 'true' : undefined}
                                      className={`wbh-hover-elevate-row [&>td]:border-b [&>td]:border-slate-200/90 ${rowBgClass}`}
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
                                      <td className="py-3 px-4 font-medium text-[#0A1628]">
                                        <div>{loc.name}</div>
                                        {locDisplayTags.length > 0 && (
                                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-normal text-slate-500">
                                            {locDisplayTags.map((tag, tagIdx) => (
                                              <span key={tag} className="inline-flex items-center gap-1.5">
                                                {tagIdx > 0 && (
                                                  <span aria-hidden="true" className="text-slate-300">
                                                    ·
                                                  </span>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => setLocationTagFilter(tag)}
                                                  className="hover:text-[#1B7A78] hover:underline underline-offset-2 cursor-pointer"
                                                >
                                                  {tag}
                                                </button>
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </td>
                                      <td className="py-3 px-4 text-slate-600">{loc.address}</td>
                                      <td className="py-3 px-4">
                                        <LocationStatusBadge status={loc.status} />
                                      </td>
                                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0A1628]">
                                        {formatCurrency(loc.monthlyRent)}
                                      </td>
                                      <td
                                        className="py-3 px-4 text-right whitespace-nowrap"
                                        data-testid={`location-revenue-trend-cell-${loc.id}`}
                                      >
                                        <StoreRevenueTrendSparkline
                                          trend={trailingRevenueTrend}
                                          storeName={loc.name}
                                        />
                                      </td>
                                      <td
                                        className="py-3 px-4 whitespace-nowrap"
                                        data-testid={`location-lease-expiration-${loc.id}`}
                                      >
                                        <LeaseExpirationWarningBadge
                                          location={loc}
                                          lease={lease}
                                          disabled={batchBusy}
                                          activeRenewalFilter={leaseRenewalFilter}
                                          onEditLease={openEditLocationModal}
                                          onSelectRenewalFilter={setLeaseRenewalFilter}
                                        />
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
                                        <div className="inline-flex items-center justify-end gap-1 text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                          <span>CLEANBI {storeMetric?.cleanbiScore ?? 0}</span>
                                          <CleanbiScoreInfoTooltip
                                            variant="store_row"
                                            score={storeMetric?.cleanbiScore ?? null}
                                            siteBreakdown={
                                              syncedLocation &&
                                              syncedLocation.address.trim().toLowerCase().replace(/\s+/g, ' ') ===
                                                loc.address.trim().toLowerCase().replace(/\s+/g, ' ')
                                                ? syncedCleanbiBreakdown
                                                : null
                                            }
                                            storeContext={{
                                              storeName: loc.name,
                                              address: loc.address,
                                              status: loc.status,
                                              explicitSavedScore: loc.cleanbiScore ?? null,
                                              isSyncedAddress: Boolean(
                                                syncedLocation &&
                                                  syncedLocation.address.trim().toLowerCase().replace(/\s+/g, ' ') ===
                                                    loc.address.trim().toLowerCase().replace(/\s+/g, ' ')
                                              ),
                                              machineCount: storeMetric?.machineCount ?? 0,
                                              operationalCount: storeMetric?.operationalCount ?? 0,
                                              monthlyRent: loc.monthlyRent,
                                              monthlyRevenue: storeMetric?.monthlyRevenue ?? 0,
                                              rentToRevenuePercent: storeMetric?.rentToRevenuePercent ?? 0,
                                            }}
                                            onOpenCleanbiProspector={() => setSection('cleanbi')}
                                            testId={`store-cleanbi-info-${loc.id}`}
                                          />
                                          <span aria-hidden="true">·</span>
                                          <span>{compactRev}</span>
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
                                    <div className="inline-flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        data-testid={`location-export-pdf-${loc.id}`}
                                        disabled={batchBusy}
                                        onClick={() => handleExportLocationEquipmentPdf(loc)}
                                        title={`Export equipment report and maintenance schedule PDF for ${loc.name}`}
                                        aria-label={`Export equipment report and maintenance schedule PDF for ${loc.name}`}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0A1628] bg-[#C8A661]/15 border border-[#C8A661]/55 hover:bg-[#C8A661]/25 disabled:opacity-40 rounded transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                                      >
                                        <FileDown className="w-3.5 h-3.5 text-[#0A1628]" aria-hidden="true" />
                                        <span>Report PDF</span>
                                      </button>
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
                            })}
                              </Fragment>
                            ))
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
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-base font-semibold text-[#0A1628]">
                        Tracked Floor Equipment
                      </h2>
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        {displayedEquipment.length} shown
                      </span>
                      <button
                        type="button"
                        data-testid="equipment-overdue-pm-toggle"
                        aria-pressed={equipmentOverduePmOnly}
                        onClick={() => setEquipmentOverduePmOnly((prev) => !prev)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                          equipmentOverduePmOnly
                            ? 'bg-red-700 border-red-700 text-white shadow-xs'
                            : overduePmEquipmentCount > 0
                              ? 'bg-amber-50/90 border-amber-300 text-amber-900 hover:bg-amber-100/90'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:text-[#0A1628]'
                        }`}
                      >
                        <Wrench
                          className={`w-3.5 h-3.5 shrink-0 ${
                            equipmentOverduePmOnly
                              ? 'text-amber-200'
                              : overduePmEquipmentCount > 0
                                ? 'text-amber-700'
                                : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span>Overdue PM Hours</span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[11px] tabular-nums ${
                            equipmentOverduePmOnly
                              ? 'bg-white/20 text-white'
                              : overduePmEquipmentCount > 0
                                ? 'bg-amber-200/80 text-amber-950'
                                : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {overduePmEquipmentCount}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowLiveQrScanner(true)}
                        className="min-h-[38px] px-3 py-1.5 rounded-md bg-[#0A1628] text-white text-xs font-semibold hover:bg-[#132542] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                        <span>Scan Machine QR</span>
                      </button>

                      {displayedEquipment.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setQrModalMachines(
                                displayedEquipment.map((item) =>
                                  toMachineQrDescriptor(
                                    item,
                                    locationMap.get(item.locationId)?.name
                                  )
                                )
                              )
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-200 bg-white text-[#0A1628] text-xs font-medium hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <QrCode className="w-3.5 h-3.5 text-[#0A1628]" aria-hidden="true" />
                            <span>Print All QR Labels</span>
                          </button>
                        <button
                          type="button"
                          onClick={handleExportEquipmentValuationPdf}
                          disabled={exportingEquipmentPdf}
                          className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#C8A661]/60 bg-[#C8A661]/15 text-[#0A1628] text-xs font-semibold hover:bg-[#C8A661]/25 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <FileDown className="w-3.5 h-3.5 text-[#0A1628]" aria-hidden="true" />
                          <span>Depreciation &amp; Valuation PDF</span>
                          </button>
                        </>
                      )}
                    </div>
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
                      <table className="w-full text-left border-separate border-spacing-0 text-sm">
                        <thead>
                          <tr className="bg-slate-50 text-xs font-medium text-slate-500 [&>th]:border-b [&>th]:border-slate-200">
                            <th className="py-3 px-4">Unit</th>
                            <th className="py-3 px-4">Details</th>
                            <th className="py-3 px-4">Location</th>
                            <th className="py-3 px-4">Hour Meter</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Vend Price</th>
                            <th className="py-3 px-4 text-right">Fault QR &amp; Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayedEquipment.length === 0 ? (
                            <tr>
                              <td
                                colSpan={7}
                                className="py-8 px-4 text-center text-xs text-slate-500 bg-white"
                              >
                                <div className="space-y-2">
                                  <p className="font-medium text-slate-700">
                                    {equipmentOverduePmOnly
                                      ? 'No tracked machines currently exceed their PM service hour interval.'
                                      : 'No equipment matches your active portfolio filters.'}
                                  </p>
                                  {equipmentOverduePmOnly && (
                                    <button
                                      type="button"
                                      onClick={() => setEquipmentOverduePmOnly(false)}
                                      className="text-xs font-semibold text-[#1B365D] hover:text-[#0A1628] underline underline-offset-4 cursor-pointer"
                                    >
                                      Show all tracked equipment
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ) : (
                          displayedEquipment.map((item) => {
                            const intervalHours = resolveEquipmentServiceIntervalHours(item);
                            const loggedHours =
                              typeof item.operatingHours === 'number' &&
                              Number.isFinite(item.operatingHours)
                                ? Math.round(item.operatingHours)
                                : null;
                            const isIntervalExceeded =
                              loggedHours !== null && loggedHours >= intervalHours;
                            const isIntervalApproaching =
                              loggedHours !== null &&
                              loggedHours < intervalHours &&
                              loggedHours / intervalHours >= 0.9;
                            return (
                            <tr key={item.id} className="wbh-hover-elevate-row bg-white [&>td]:border-b [&>td]:border-slate-200/90">
                              <td className="py-3 px-4 font-medium text-[#0A1628]">{item.label}</td>
                              <td className="py-3 px-4 text-slate-600">
                                {item.category} · {item.capacity}
                              </td>
                              <td className="py-3 px-4 text-slate-600">
                                {locationMap.get(item.locationId)?.name ?? 'Unassigned'}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-xs whitespace-nowrap">
                                {loggedHours !== null ? (
                                  <span
                                    className={
                                      isIntervalExceeded
                                        ? 'font-semibold text-red-700'
                                        : isIntervalApproaching
                                          ? 'font-semibold text-amber-800'
                                          : 'text-slate-600'
                                    }
                                  >
                                    {loggedHours.toLocaleString('en-US')} /{' '}
                                    {intervalHours.toLocaleString('en-US')}h
                                    {isIntervalExceeded ? ' (Overdue)' : ''}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                {(() => {
                                  const isServiceDueBadge =
                                    item.status === 'service_due' ||
                                    (item.status === 'operational' && isIntervalExceeded);
                                  return (
                                    <button
                                      type="button"
                                      data-testid={`equipment-status-badge-${item.id}`}
                                      data-status-pulse={isServiceDueBadge ? 'true' : undefined}
                                      onClick={() => void handleCycleEquipmentStatus(item)}
                                      title={
                                        isServiceDueBadge
                                          ? 'Service due — click to cycle machine status'
                                          : 'Click to cycle machine status'
                                      }
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                        item.status === 'service_due'
                                          ? 'wbh-status-service-due-pulse bg-amber-50 border-amber-300/90 text-amber-900 hover:bg-amber-100'
                                          : item.status === 'operational'
                                            ? `${
                                                isServiceDueBadge
                                                  ? 'wbh-status-service-due-pulse border-amber-300 '
                                                  : 'border-emerald-200 '
                                              }bg-emerald-50 text-emerald-800 hover:bg-emerald-100`
                                            : 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
                                      }`}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className="relative inline-flex h-2 w-2 shrink-0 items-center justify-center"
                                      >
                                        {isServiceDueBadge && (
                                          <span className="wbh-status-dot-ring absolute inset-0 rounded-full bg-amber-400/75" />
                                        )}
                                        <span
                                          className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
                                            item.status === 'service_due'
                                              ? 'bg-amber-500 wbh-status-dot-pulse'
                                              : item.status === 'operational'
                                                ? isServiceDueBadge
                                                  ? 'bg-amber-500 wbh-status-dot-pulse'
                                                  : 'bg-emerald-500'
                                                : 'bg-red-500'
                                          }`}
                                        />
                                      </span>
                                      <span>{EQUIPMENT_STATUS_LABELS[item.status]}</span>
                                    </button>
                                  );
                                })()}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0A1628]">
                                {formatCurrency(item.vendPrice)}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQrModalMachines([
                                        toMachineQrDescriptor(
                                          item,
                                          locationMap.get(item.locationId)?.name
                                        ),
                                      ])
                                    }
                                    data-service-due={item.status === 'service_due' ? 'true' : undefined}
                                    title={
                                      item.status === 'service_due'
                                        ? 'Service due — open fault-code QR sticker for rapid diagnostics'
                                        : 'Generate fault-code QR sticker'
                                    }
                                    aria-label={
                                      item.status === 'service_due'
                                        ? `Service due: generate fault-code QR sticker for ${item.label}`
                                        : `Generate fault-code QR sticker for ${item.label}`
                                    }
                                    className={`min-h-[34px] px-2.5 py-1 rounded border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                                      item.status === 'service_due'
                                        ? 'wbh-qr-service-due-pulse border-amber-400/90 bg-amber-50/80 hover:bg-amber-100/80 hover:border-amber-500 text-amber-950 font-semibold'
                                        : 'border-slate-200 hover:border-[#C8A661] hover:bg-[#C8A661]/10 text-[#0A1628]'
                                    }`}
                                  >
                                    <QrCode
                                      className={`w-3.5 h-3.5 ${
                                        item.status === 'service_due'
                                          ? 'text-amber-700'
                                          : 'text-[#0A1628]'
                                      }`}
                                      aria-hidden="true"
                                    />
                                    <span>QR Code</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteEquipment(item.id)}
                                    aria-label={`Remove ${item.label}`}
                                    className="p-2 text-slate-400 hover:text-red-600 rounded"
                                  >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                            );
                          }))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}
            </Suspense>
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
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg max-h-[90vh] overflow-y-auto w-full p-6 space-y-5">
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

              {/* Lease Expiration Date Tracking */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="loc-lease-expiration"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Lease Expiration Date (Optional)
                  </label>
                  {locLeaseExpiration && (
                    <button
                      type="button"
                      onClick={() => setLocLeaseExpiration('')}
                      className="text-[11px] font-medium text-slate-500 hover:text-[#0A1628] underline underline-offset-2 cursor-pointer"
                    >
                      Clear date
                    </button>
                  )}
                </div>
                <input
                  id="loc-lease-expiration"
                  data-testid="location-lease-expiration-input"
                  type="date"
                  min="1990-01-01"
                  max="2100-12-31"
                  value={locLeaseExpiration}
                  onChange={(e) => setLocLeaseExpiration(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                {modalLeaseCountdown && modalLeaseCountdown.urgency !== 'unset' ? (
                  <p
                    className={`mt-1 text-[11px] font-mono tabular-nums ${
                      modalLeaseCountdown.urgency === 'expired' ||
                      modalLeaseCountdown.urgency === 'critical'
                        ? 'text-red-700 font-semibold'
                        : modalLeaseCountdown.urgency === 'warning'
                          ? 'text-amber-700 font-semibold'
                          : 'text-slate-600'
                    }`}
                  >
                    {modalLeaseCountdown.statusLabel} · {modalLeaseCountdown.shortLabel}
                    {modalLeaseCountdown.isAlert
                      ? ' — triggers portfolio renewal countdown alert'
                      : ''}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Tracks lease maturity and surfaces renewal countdown alerts within 180 days.
                  </p>
                )}
              </div>

              {/* Landlord Contact & Lease Renewal Terms Notes */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="loc-lease-notes"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Landlord Contact &amp; Renewal Terms (Optional)
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {locLeaseNotes.length} / {MAX_LOCATION_LEASE_NOTES_LENGTH}
                    </span>
                    {locLeaseNotes.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLocLeaseNotes('')}
                        className="text-[11px] font-medium text-slate-500 hover:text-[#0A1628] underline underline-offset-2 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <div className="mb-2 flex items-center gap-2">
                  <label htmlFor="loc-lease-notes-template" className="sr-only">
                    Quick-fill lease escalation template
                  </label>
                  <select
                    id="loc-lease-notes-template"
                    data-testid="location-lease-notes-template-select"
                    value=""
                    onChange={(e) => {
                      const templateId = e.target.value;
                      if (!templateId) return;
                      setLocLeaseNotes((prev) => applyLeaseNotesTemplate(prev, templateId));
                    }}
                    className="w-full h-9 px-2.5 text-xs font-medium text-[#0A1628] bg-slate-50 border border-slate-200 rounded-md hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C8A661] cursor-pointer"
                  >
                    <option value="">Quick-fill escalation cap or CPI clause…</option>
                    {LEASE_NOTES_QUICK_FILL_TEMPLATES.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.label}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  id="loc-lease-notes"
                  data-testid="location-lease-notes-input"
                  rows={3}
                  maxLength={MAX_LOCATION_LEASE_NOTES_LENGTH}
                  value={locLeaseNotes}
                  onChange={(e) => setLocLeaseNotes(e.target.value)}
                  placeholder="Property manager name, phone/email, renewal option count, escalation cap (e.g., 3% annual / CPI), and written notice deadline."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md resize-y focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Surfaced inside lease renewal warning popovers and copied into landlord outreach briefs.
                </p>
              </div>

              {/* Tag-Based Categorization (Region, Franchise Group, Management Tier) */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="loc-tag-draft"
                    className="text-xs font-medium text-slate-700"
                  >
                    Store Tags (Region, Franchise Group, Management Tier)
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {locTags.length} / {MAX_LOCATION_TAGS}
                  </span>
                </div>

                {locTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {locTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleModalLocationTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0A1628] text-white text-xs font-medium hover:bg-[#132542] cursor-pointer"
                      >
                        <span>{tag}</span>
                        <X className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Tag category prefix"
                    value={locTagCategory}
                    onChange={(e) => setLocTagCategory(e.target.value as LocationTagCategory)}
                    className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md bg-white text-[#0A1628]"
                  >
                    <option value="region">Region:</option>
                    <option value="franchise">Franchise:</option>
                    <option value="tier">Tier:</option>
                    <option value="custom">Custom</option>
                  </select>
                  <input
                    id="loc-tag-draft"
                    type="text"
                    maxLength={MAX_LOCATION_TAG_LENGTH}
                    value={locTagDraft}
                    onChange={(e) => setLocTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDraftLocationTag();
                      }
                    }}
                    placeholder="e.g. Texas, Dexter Express, Flagship"
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                  <button
                    type="button"
                    disabled={!locTagDraft.trim() || locTags.length >= MAX_LOCATION_TAGS}
                    onClick={addDraftLocationTag}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-[#0A1628] whitespace-nowrap cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                  {LOCATION_TAG_PRESET_GROUPS.map((group) => (
                    <div key={group.category} className="flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-medium text-slate-500 mr-1">
                        {group.label}:
                      </span>
                      {group.presets.map((preset) => {
                        const active = locTags.some(
                          (t) => t.toLowerCase() === preset.toLowerCase()
                        );
                        return (
                          <button
                            key={preset}
                            type="button"
                            disabled={!active && locTags.length >= MAX_LOCATION_TAGS}
                            onClick={() => toggleModalLocationTag(preset)}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors duration-150 cursor-pointer disabled:opacity-40 ${
                              active
                                ? 'bg-[#1B7A78] text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-[#0A1628]'
                            }`}
                          >
                            {preset.replace(group.prefix, '').trim()}
                          </button>
                        );
                      })}
                    </div>
                  ))}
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
                    onChange={(e) => {
                      const nextCategory = e.target.value as EquipmentCategory;
                      setEqCategory(nextCategory);
                      setEqServiceIntervalHours(String(DEFAULT_SERVICE_INTERVAL_HOURS[nextCategory]));
                    }}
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

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="eq-operating-hours"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Operating Hours (Optional)
                  </label>
                  <input
                    id="eq-operating-hours"
                    type="number"
                    min="0"
                    max="250000"
                    step="10"
                    value={eqOperatingHours}
                    onChange={(e) => setEqOperatingHours(e.target.value)}
                    placeholder="e.g. 1200"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>

                <div>
                  <label
                    htmlFor="eq-service-interval"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    PM Service Interval (hrs)
                  </label>
                  <input
                    id="eq-service-interval"
                    type="number"
                    min="50"
                    max="50000"
                    step="50"
                    value={eqServiceIntervalHours}
                    onChange={(e) => setEqServiceIntervalHours(e.target.value)}
                    placeholder={String(DEFAULT_SERVICE_INTERVAL_HOURS[eqCategory])}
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
        <Suspense fallback={null}>
          <BulkLocationImportModal
            existingLocations={locations}
            onClose={() => setActiveModal('none')}
            onImport={handleBulkImportLocations}
          />
        </Suspense>
      )}
      {/* Side-by-Side Store Comparison Modal */}
      {activeModal === 'compare-stores' && (
        <Suspense fallback={null}>
          <SideBySideStoreComparisonModal
            open
            onClose={() => setActiveModal('none')}
            savedLocations={locations}
            equipment={equipment}
            initialLeftId={selectedLocationIds[0] ? `loc:${selectedLocationIds[0]}` : null}
            initialRightId={selectedLocationIds[1] ? `loc:${selectedLocationIds[1]}` : null}
            onNavigate={navigateTo}
          />
        </Suspense>
      )}
      {/* Machine Fault-Code QR Sticker Modal */}
      {qrModalMachines && qrModalMachines.length > 0 && (
        <MachineQrCodeModal
          machines={qrModalMachines}
          onClose={() => setQrModalMachines(null)}
          onNavigate={navigateTo}
        />
      )}
      {/* Live Camera Machine QR Scanner Modal */}
      {showLiveQrScanner && (
        <LiveQrScannerModal
          onClose={() => setShowLiveQrScanner(false)}
          onNavigate={navigateTo}
        />
      )}
      {/* Styled Portfolio Analysis Export Studio Modal */}
      <AnalysisExportModal
        open={portfolioAnalysisExportOpen}
        onClose={() => setPortfolioAnalysisExportOpen(false)}
        document={
          locations.length > 0
            ? ({
                theme: 'portfolio',
                kicker: 'My Stores Portfolio & Lease Analysis',
                title: dashboardState.isLocationFiltered
                  ? `Filtered Portfolio Brief (${metrics.locationCount} of ${metrics.totalLocationCount} Stores)`
                  : `Multi-Store Portfolio Brief (${metrics.locationCount} Stores)`,
                subtitle: `${metrics.equipmentCount} tracked machines · ${formatCurrency(metrics.totalRent)}/mo lease obligations · ${kpiLeaseBadges.within30DaysCount} urgent (≤30d) & ${kpiLeaseBadges.within90DaysCount} renewal (≤90d) leases`,
                filenameSlug: 'my-stores-portfolio-analysis',
                heroScore: {
                  value: formatCurrency(metrics.totalRent),
                  caption: 'Monthly Lease Total',
                  sublabel: `${metrics.locationCount} Store${metrics.locationCount === 1 ? '' : 's'}`,
                  tone: kpiLeaseBadges.hasUrgent30d ? 'warning' : 'positive',
                },
                verdict: {
                  label: kpiLeaseBadges.hasUrgent30d
                    ? `Lease Renewal Action Required (${kpiLeaseBadges.within30DaysCount} ≤30d)`
                    : kpiLeaseBadges.hasWarning90d
                      ? `Upcoming Lease Renewals (${kpiLeaseBadges.within90DaysCount} ≤90d)`
                      : 'Portfolio Lease & Fleet Posture Nominal',
                  summary: `Monitoring ${metrics.locationCount} store${
                    metrics.locationCount === 1 ? '' : 's'
                  } and ${metrics.equipmentCount} floor machine${
                    metrics.equipmentCount === 1 ? '' : 's'
                  } with ${metrics.serviceNeeded} unit${
                    metrics.serviceNeeded === 1 ? '' : 's'
                  } requiring service attention and ${formatCurrency(
                    portfolioRoiProjection.year1GrossRevenue
                  )} projected annualized revenue.`,
                  nextMove: kpiLeaseBadges.hasUrgent30d
                    ? 'Contact landlords for ≤30d leases immediately and export the Lease Schedule CSV for renewal tracking.'
                    : 'Review store-level revenue-to-rent ratios and equipment preventive maintenance intervals.',
                  tone: kpiLeaseBadges.hasUrgent30d
                    ? 'danger'
                    : kpiLeaseBadges.hasWarning90d
                      ? 'warning'
                      : 'positive',
                },
                kpis: [
                  {
                    label: 'Locations',
                    value: String(metrics.locationCount),
                    subtext: dashboardState.isLocationFiltered
                      ? `Filtered of ${metrics.totalLocationCount}`
                      : 'Active portfolio',
                  },
                  {
                    label: 'Tracked Machines',
                    value: String(metrics.equipmentCount),
                    subtext: `${metrics.serviceNeeded} needing service`,
                    tone: metrics.serviceNeeded > 0 ? 'warning' : 'positive',
                  },
                  {
                    label: 'Monthly Lease Total',
                    value: formatCurrency(metrics.totalRent),
                    subtext: `${formatCurrency(metrics.totalRent * 12)}/yr`,
                  },
                  {
                    label: 'Projected Annual NOI',
                    value: formatCurrency(portfolioRoiProjection.year1AggregateNoi),
                    subtext: `${portfolioRoiProjection.year1CashOnCashRoiPct.toFixed(1)}% modeled CoC`,
                    tone: 'positive',
                  },
                ],
                sections: [
                  {
                    type: 'table',
                    title: 'Store Inventory, Lease Expiration & Landlord Notes',
                    columns: [
                      'Store Name',
                      'Status',
                      'Monthly Rent',
                      'Lease Expiration',
                      'Landlord & Escalation Notes',
                    ],
                    rows: sortedFilteredLocations.map((loc) => {
                      const leaseInfo = getLeaseCountdownStatus(loc.leaseExpirationDate);
                      return [
                        loc.name,
                        loc.status.toUpperCase(),
                        formatCurrency(loc.monthlyRent),
                        leaseInfo.formattedDate
                          ? `${leaseInfo.formattedDate} (${leaseInfo.shortLabel})`
                          : 'Not tracked',
                        loc.leaseNotes?.trim() || '—',
                      ];
                    }),
                  },
                ],
              } satisfies AnalysisExportDocument)
            : null
        }
      />
    </div>
  );
}
