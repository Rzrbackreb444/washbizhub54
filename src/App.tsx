import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  Calculator,
  ClipboardCheck,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  Landmark,
  Lock,
  LogOut,
  Mail,
  Package,
  Plus,
  Radar,
  Search,
  Trash2,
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
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isAuthorizedAdminUser,
  OperationType,
  signInWithGoogle,
  signOutAdmin,
  timestampToIso,
  WORKSPACE_SCOPE,
} from './lib/firebase';
import BrokerDeskView from './components/BrokerDeskView';
import LiveDealDossierView from './components/LiveDealDossierView';
import UnderwritingBovView, { type UnderwritingTab } from './components/UnderwritingBovView';
import EmailAutomationView from './components/EmailAutomationView';
import PartnerMenuView from './components/PartnerMenuView';
import PublicBuyerIntakeView from './components/PublicBuyerIntakeView';
import PublicSellerIntakeView from './components/PublicSellerIntakeView';
import PublicHomepageView from './components/PublicHomepageView';
import RefundPolicyView from './components/RefundPolicyView';
import UnsubscribeView from './components/UnsubscribeView';
import type { BrokerDeal } from './engines/broker-underwriting';
import CleanbiView from './components/CleanbiView';
import CalculatorsView from './components/CalculatorsView';
import DiagnosticsView from './components/DiagnosticsView';
import EquipmentCatalogView from './components/EquipmentCatalogView';
import MarketsFundingView from './components/MarketsFundingView';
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
  { id: 'deal-dossier', label: 'Live Deal Dossier', shortLabel: 'Deal Dossier', group: 'brokerage', icon: Radar },
  { id: 'underwriting', label: 'Underwriting & BOV', shortLabel: 'Underwriting', group: 'brokerage', icon: ClipboardCheck },
  { id: 'email-automation', label: 'Email Automation', shortLabel: 'Emails', group: 'brokerage', icon: Mail },
  { id: 'partner-menu', label: 'Partner Menu', shortLabel: 'Partner Menu', group: 'brokerage', icon: FileSpreadsheet },
  { id: 'cleanbi', label: 'CLEANBI Prospector', shortLabel: 'CLEANBI', group: 'intelligence', icon: Compass },
  { id: 'calculators', label: 'Calculators', shortLabel: 'Calculators', group: 'intelligence', icon: Calculator },
  { id: 'diagnostics', label: 'Error Codes', shortLabel: 'Error Codes', group: 'intelligence', icon: Wrench },
  { id: 'catalog', label: '2025 Equipment', shortLabel: 'Equipment', group: 'intelligence', icon: Package },
  { id: 'markets', label: 'Markets & Funding', shortLabel: 'Markets', group: 'intelligence', icon: Landmark },
  { id: 'overview', label: 'My Stores', shortLabel: 'My Stores', group: 'intelligence', icon: Building2 },
];

type PublicRoute =
  | 'home'
  | 'buyers'
  | 'sellers'
  | 'simulator'
  | 'refund-policy'
  | 'unsubscribe'
  | 'broker';

function resolveRoute(pathname: string): PublicRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/buyers') return 'buyers';
  if (normalized === '/sellers') return 'sellers';
  if (normalized === '/simulator') return 'simulator';
  if (normalized === '/refund-policy') return 'refund-policy';
  if (normalized === '/unsubscribe') return 'unsubscribe';
  if (normalized === '/broker' || normalized.startsWith('/broker/')) return 'broker';
  return 'home';
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [equipment, setEquipment] = useState<EquipmentRecord[]>([]);
  const [section, setSection] = useState<WorkspaceSection>('broker-desk');
  const [underwritingTab, setUnderwritingTab] = useState<UnderwritingTab>('water');
  const [prefilledDeal, setPrefilledDeal] = useState<BrokerDeal | null>(null);
  const [dossierPrefillDeal, setDossierPrefillDeal] = useState<BrokerDeal | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [equipmentFilter, setEquipmentFilter] = useState<'all' | EquipmentStatus>('all');
  const [activeModal, setActiveModal] = useState<'none' | 'location' | 'equipment'>('none');
  const [formError, setFormError] = useState<string | null>(null);

  // Location form state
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

  function navigateTo(nextPath: string) {
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== nextPath) {
      window.history.pushState({}, '', nextPath);
      const nextPathname = nextPath.split('?')[0] || '/';
      setPathname(nextPathname);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const isAdmin = useMemo(() => isAuthorizedAdminUser(user), [user]);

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
            return {
              id: snap.id,
              name: String(d.name ?? ''),
              address: String(d.address ?? ''),
              status: (d.status as LocationStatus) ?? 'active',
              monthlyRent: Number(d.monthlyRent ?? 0),
              createdAt: timestampToIso(d.createdAt),
            };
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

  const locationMap = useMemo(
    () => new Map(locations.map((loc) => [loc.id, loc])),
    [locations]
  );

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return locations;
    return locations.filter(
      (loc) =>
        loc.name.toLowerCase().includes(q) ||
        loc.address.toLowerCase().includes(q) ||
        LOCATION_STATUS_LABELS[loc.status].toLowerCase().includes(q)
    );
  }, [locations, searchQuery]);

  const filteredEquipment = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return equipment.filter((item) => {
      if (equipmentFilter !== 'all' && item.status !== equipmentFilter) return false;
      if (!q) return true;
      const locationName = locationMap.get(item.locationId)?.name.toLowerCase() ?? '';
      return (
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.capacity.toLowerCase().includes(q) ||
        locationName.includes(q)
      );
    });
  }, [equipment, equipmentFilter, searchQuery, locationMap]);

  const metrics = useMemo(() => {
    const totalRent = locations.reduce((sum, loc) => sum + loc.monthlyRent, 0);
    const serviceNeeded = equipment.filter(
      (item) => item.status === 'service_due' || item.status === 'out_of_service'
    ).length;
    return {
      locationCount: locations.length,
      equipmentCount: equipment.length,
      serviceNeeded,
      totalRent,
    };
  }, [locations, equipment]);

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

  // Public Flagship Homepage (/)
  if (activeRoute === 'home') {
    return <PublicHomepageView onNavigate={navigateTo} />;
  }

  // Public Buyer Intake Route (/buyers) — always accessible without authentication
  if (activeRoute === 'buyers') {
    return (
      <PublicBuyerIntakeView
        onOpenBrokerDesk={() => navigateTo('/broker')}
        onOpenHomepage={() => navigateTo('/')}
        onOpenPublicSellers={() => navigateTo('/sellers')}
      />
    );
  }

  // Public Confidential Seller & Valuation Intake Route (/sellers)
  if (activeRoute === 'sellers') {
    return (
      <PublicSellerIntakeView
        onOpenBrokerDesk={() => navigateTo('/broker')}
        onOpenHomepage={() => navigateTo('/')}
        onOpenPublicBuyers={() => navigateTo('/buyers')}
      />
    );
  }

  // Public Deal Simulator Pro (/simulator)
  if (activeRoute === 'simulator') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F4F7FA] text-slate-900">
        <header className="sticky top-0 z-40 h-14 bg-[#1B365D] border-b border-white/10 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="flex items-center gap-2.5 text-left shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] rounded"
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
              <div className="text-[10px] font-medium tracking-wider text-[#2BB3A3]">
                DEAL SIMULATOR PRO
              </div>
            </div>
          </button>

          <nav aria-label="Simulator navigation" className="flex items-center gap-3 sm:gap-5 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="text-white/85 hover:text-white whitespace-nowrap shrink-0"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateTo('/buyers')}
              className="hidden sm:inline-block text-white/85 hover:text-white whitespace-nowrap shrink-0"
            >
              Buyer List
            </button>
            <button
              type="button"
              onClick={() => navigateTo('/sellers')}
              className="hidden sm:inline-block text-white/85 hover:text-white whitespace-nowrap shrink-0"
            >
              Sell a Store
            </button>
            <button
              type="button"
              onClick={() => navigateTo('/broker')}
              className="px-3 py-1.5 rounded bg-[#2BB3A3] hover:bg-[#239a8c] text-white whitespace-nowrap shrink-0"
            >
              Broker Login
            </button>
          </nav>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
          <CalculatorsView />
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 py-5 text-center text-xs text-slate-500">
          WashBizHub™ and CLEANBI™ are trademarks of WashBizHub. Underwriting outputs are for educational deal modeling and do not constitute formal lending commitments.
        </footer>
      </div>
    );
  }

  // Public 30-Day Refund Policy & Billing Management (/refund-policy)
  if (activeRoute === 'refund-policy') {
    return <RefundPolicyView onNavigate={navigateTo} />;
  }

  // Public One-Click Unsubscribe Confirmation (/unsubscribe)
  if (activeRoute === 'unsubscribe') {
    return <UnsubscribeView onNavigate={navigateTo} />;
  }

  // Loading Firebase auth session
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 gap-4">
        <img
          src={LOGO_STACKED}
          alt="WashBizHub"
          className="w-20 h-20 object-contain"
        />
        <p className="text-sm text-slate-500">Connecting to WashBizHub Broker Command...</p>
      </div>
    );
  }

  // Admin Authentication Gate protecting Broker Desk & Pipeline
  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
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
              onClick={() => navigateTo('/buyers')}
              className="text-xs font-medium text-[#C8A661] hover:text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Public /buyers Form</span>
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
                onClick={() => navigateTo('/buyers')}
                className="font-semibold text-[#0A1628] hover:text-[#C8A661] underline underline-offset-4"
              >
                Open Buyer Intake (/buyers)
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  function openLocationModal(): void {
    setFormError(null);
    setLocName('');
    setLocAddress('');
    setLocStatus('active');
    setLocRent('');
    setActiveModal('location');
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

  async function handleCreateLocation(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmedName = locName.trim();
    const trimmedAddress = locAddress.trim();
    const parsedRent = locRent.trim() === '' ? 0 : Number(locRent);

    if (!trimmedName) {
      setFormError('Enter a location name.');
      return;
    }
    if (!trimmedAddress) {
      setFormError('Enter a street address or market area.');
      return;
    }
    if (Number.isNaN(parsedRent) || parsedRent < 0) {
      setFormError('Monthly rent must be a valid non-negative number.');
      return;
    }

    const locationId = `loc-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    try {
      await setDoc(doc(db, 'locations', locationId), {
        id: locationId,
        workspaceScope: WORKSPACE_SCOPE,
        name: trimmedName.slice(0, 120),
        address: trimmedAddress.slice(0, 200),
        status: locStatus,
        monthlyRent: parsedRent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSection('overview');
      setActiveModal('none');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `locations/${locationId}`);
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

  const activeNav = NAV_ITEMS.find((n) => n.id === section);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/40 text-slate-900">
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
            onClick={() => navigateTo('/buyers')}
            className="hidden sm:flex items-center gap-1 text-xs font-medium text-white/80 hover:text-[#C8A661] whitespace-nowrap"
          >
            <span>/buyers</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => navigateTo('/sellers')}
            className="hidden sm:flex items-center gap-1 text-xs font-medium text-white/80 hover:text-[#C8A661] whitespace-nowrap"
          >
            <span>/sellers</span>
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
                    {item.id === 'overview' && metrics.locationCount > 0 && (
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isActive ? 'text-[#C8A661]' : 'text-slate-400'
                        }`}
                      >
                        {metrics.locationCount}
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
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                  section === item.id
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <main className="flex-1 p-6 lg:p-8 max-w-6xl w-full mx-auto">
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
                onOpenPublicBuyers={() => navigateTo('/buyers')}
                onOpenPublicSellers={() => navigateTo('/sellers')}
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
            {section === 'email-automation' && <EmailAutomationView />}
            {section === 'partner-menu' && (
              <PartnerMenuView
                onNavigate={(target, subTab) => {
                  if (subTab) setUnderwritingTab(subTab);
                  setSection(target);
                }}
              />
            )}
            {section === 'cleanbi' && <CleanbiView />}
            {section === 'calculators' && <CalculatorsView />}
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
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={openLocationModal}
                      className="min-h-[38px] px-4 py-2 rounded-md bg-[#0A1628] text-white text-sm font-medium hover:bg-[#132542] whitespace-nowrap shrink-0"
                    >
                      Add Location
                    </button>
                    <button
                      type="button"
                      onClick={openEquipmentModal}
                      className="min-h-[38px] px-4 py-2 rounded-md border border-slate-200 bg-white text-[#0A1628] text-sm font-medium hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      Add Machine
                    </button>
                  </div>
                </div>

                {/* KPI Summary Strip */}
                <section
                  aria-label="Store portfolio metrics"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white"
                >
                  <div className="p-5">
                    <div className="text-xs font-medium text-slate-500">Locations</div>
                    <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
                      {metrics.locationCount}
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="text-xs font-medium text-slate-500">Tracked Machines</div>
                    <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
                      {metrics.equipmentCount}
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="text-xs font-medium text-slate-500">Service Attention</div>
                    <div
                      className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                        metrics.serviceNeeded > 0 ? 'text-amber-700' : 'text-[#0A1628]'
                      }`}
                    >
                      {metrics.serviceNeeded}
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="text-xs font-medium text-slate-500">Monthly Lease Total</div>
                    <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#C8A661]">
                      {formatCurrency(metrics.totalRent)}
                    </div>
                  </div>
                </section>

                {(locations.length > 0 || equipment.length > 0) && (
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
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

                    <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start">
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
                          className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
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
                )}

                {/* Locations */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#0A1628]">Locations</h2>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {filteredLocations.length} shown
                    </span>
                  </div>

                  {locations.length === 0 ? (
                    <div className="border border-slate-200 rounded-lg p-10 text-center bg-white">
                      <h3 className="text-base font-semibold text-[#0A1628]">
                        No locations saved yet
                      </h3>
                      <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                        Add your first laundromat store to track lease overhead and assign floor equipment.
                      </p>
                      <div className="mt-5">
                        <button
                          type="button"
                          onClick={openLocationModal}
                          className="min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] text-white text-sm font-medium hover:bg-[#132542]"
                        >
                          Add First Location
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="py-3 px-4">Location</th>
                            <th className="py-3 px-4">Address</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Monthly Rent</th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {filteredLocations.map((loc) => (
                            <tr key={loc.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 font-medium text-[#0A1628]">{loc.name}</td>
                              <td className="py-3 px-4 text-slate-600">{loc.address}</td>
                              <td className="py-3 px-4">
                                <span
                                  className={`text-xs font-medium ${
                                    loc.status === 'active'
                                      ? 'text-emerald-700'
                                      : loc.status === 'maintenance'
                                        ? 'text-amber-700'
                                        : 'text-slate-600'
                                  }`}
                                >
                                  {LOCATION_STATUS_LABELS[loc.status]}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0A1628]">
                                {formatCurrency(loc.monthlyRent)}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteLocation(loc.id)}
                                  aria-label={`Remove ${loc.name}`}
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
                    <div className="border border-slate-200 rounded-lg p-10 text-center bg-white">
                      <h3 className="text-base font-semibold text-[#0A1628]">
                        No floor equipment logged
                      </h3>
                      <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                        Log washers, dryers, or payment kiosks to track vend pricing and maintenance status.
                      </p>
                      <div className="mt-5">
                        <button
                          type="button"
                          onClick={openEquipmentModal}
                          className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-[#0A1628] text-sm font-medium hover:bg-slate-50"
                        >
                          Add First Machine
                        </button>
                      </div>
                    </div>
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

      {/* Add Location Modal */}
      {activeModal === 'location' && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-location-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="add-location-title" className="text-lg font-semibold text-[#0A1628]">
                Add Location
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

            <form onSubmit={(e) => void handleCreateLocation(e)} className="space-y-4">
              <div>
                <label htmlFor="loc-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Store Name
                </label>
                <input
                  id="loc-name"
                  type="text"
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
                  onClick={() => setActiveModal('none')}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542]"
                >
                  Save Location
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
    </div>
  );
}
