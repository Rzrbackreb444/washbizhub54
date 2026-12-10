import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Link2,
  Mail,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  OperationType,
  timestampToIso,
  WORKSPACE_SCOPE,
} from '../lib/firebase';
import {
  BUYER_PIPELINE_LABELS,
  CRM_SYNC_LABELS,
  SELLER_TIMELINE_LABELS,
  SERVICE_INTEREST_LABELS,
  TIMELINE_LABELS,
  buildLeadMailtoUrl,
  exportBuyersToCsv,
  exportDealsToCsv,
  generateFacebookGroupTeaser,
  generateGseBuyerSummary,
  generateGseDealSummary,
  isHotBuyer,
  isMotivatedSeller,
  matchBuyersToDeal,
  matchDealsToBuyer,
  resolveBuyerPipelineStatus,
  type BrokerDeal,
  type BuyerPipelineStatus,
  type BuyerQualification,
  type BuyerSource,
  type BuyerTimeline,
  type CrmSyncStatus,
  type DealStage,
  type EmailDeliveryStatus,
  type SellerInterest,
  type SellerTimeline,
  type ServiceInterest,
  type StoreArchetype,
  type VerifiedBuyer,
} from '../engines/broker-underwriting';
import { persistEmailLog, type EmailLogInput } from '../lib/funnel-and-email';
import {
  ADMIN_ALERT_EMAIL,
  GRAND_STAGE_COMPLIANCE_NOTICE,
} from '../config/brand-constants';
import SystemHealthCard from './SystemHealthCard';
import WebhookSettingsModal from './WebhookSettingsModal';
import BlindTeaserPdfModal from './BlindTeaserPdfModal';
import { InstitutionalEmptyState, TableSkeleton } from './InstitutionalStates';

const STAGE_LABELS: Record<DealStage, string> = {
  fb_lead: 'FB Group Lead',
  bov_issued: 'BOV Issued',
  pre_sale_prep: 'Pre-Sale Prep',
  under_loi: 'Under LOI',
  due_diligence: 'Due Diligence',
  closing: 'Closing',
};

const STAGE_ORDER: DealStage[] = [
  'fb_lead',
  'bov_issued',
  'pre_sale_prep',
  'under_loi',
  'due_diligence',
  'closing',
];

const ARCHETYPE_LABELS: Record<StoreArchetype, string> = {
  zombie_mat: 'Zombie Mat',
  modernized_high_spin: 'Modernized High-Spin',
  real_estate_included: 'Real Estate Included',
};

const QUAL_LABELS: Record<BuyerQualification, string> = {
  unverified: 'Unverified',
  pof_verified: 'POF Verified',
  sba_prequal: 'SBA Pre-Qual',
};

const QUAL_ORDER: BuyerQualification[] = ['unverified', 'pof_verified', 'sba_prequal'];

const TIMELINE_OPTIONS: BuyerTimeline[] = [
  'immediate_30d',
  '1_3_months',
  '3_6_months',
  '6_12_months',
  'flexible',
];

const SERVICE_OPTIONS: ServiceInterest[] = ['financing', 'consulting', 'exit_strategy'];

function fmtUSD(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const PIPELINE_STATUS_ORDER: BuyerPipelineStatus[] = [
  'new',
  'contacted',
  'pof_verified',
  'matched',
];

function normalizeDealDoc(id: string, data: Record<string, unknown>): BrokerDeal {
  return {
    id,
    codeName: String(data.codeName ?? ''),
    city: String(data.city ?? ''),
    state: String(data.state ?? ''),
    address: data.address ? String(data.address) : undefined,
    archetype: (data.archetype as StoreArchetype) ?? 'modernized_high_spin',
    stage: (data.stage as DealStage) ?? 'fb_lead',
    crmSyncStatus: (data.crmSyncStatus as CrmSyncStatus) ?? 'washbizhub_only',
    gseDealId: String(data.gseDealId ?? ''),
    askingPrice: Number(data.askingPrice ?? 0),
    needValuation: typeof data.needValuation === 'boolean' ? data.needValuation : undefined,
    annualGross: Number(data.annualGross ?? 0),
    annualSde: Number(data.annualSde ?? 0),
    monthlyRent: Number(data.monthlyRent ?? 0),
    leaseYearsRemaining: Number(data.leaseYearsRemaining ?? 0),
    machineCount: Number(data.machineCount ?? 0),
    washerCount: typeof data.washerCount === 'number' ? data.washerCount : undefined,
    dryerCount: typeof data.dryerCount === 'number' ? data.dryerCount : undefined,
    avgEquipmentAgeYears:
      typeof data.avgEquipmentAgeYears === 'number' ? data.avgEquipmentAgeYears : undefined,
    realEstateIncluded:
      typeof data.realEstateIncluded === 'boolean' ? data.realEstateIncluded : undefined,
    sqFt: Number(data.sqFt ?? 0),
    cleanbiScore: Number(data.cleanbiScore ?? 75),
    coBrokerName: data.coBrokerName ? String(data.coBrokerName) : undefined,
    sellerName: data.sellerName ? String(data.sellerName) : undefined,
    sellerEmail: data.sellerEmail ? String(data.sellerEmail) : undefined,
    sellerPhone: data.sellerPhone ? String(data.sellerPhone) : undefined,
    sellingTimeline: data.sellingTimeline
      ? (data.sellingTimeline as SellerTimeline)
      : undefined,
    sellerInterests: Array.isArray(data.sellerInterests)
      ? (data.sellerInterests as SellerInterest[])
      : undefined,
    motivatedSeller:
      typeof data.motivatedSeller === 'boolean' ? data.motivatedSeller : undefined,
    source: data.source ? (data.source as BuyerSource) : undefined,
    emailDeliveryStatus: data.emailDeliveryStatus
      ? (data.emailDeliveryStatus as EmailDeliveryStatus)
      : undefined,
    emailDeliveryError: data.emailDeliveryError ? String(data.emailDeliveryError) : undefined,
    notes: String(data.notes ?? ''),
    createdAt: timestampToIso(data.createdAt),
  };
}

function normalizeBuyerDoc(id: string, data: Record<string, unknown>): VerifiedBuyer {
  return {
    id,
    name: String(data.name ?? ''),
    contact: String(data.contact ?? ''),
    email: data.email ? String(data.email) : undefined,
    phone: data.phone ? String(data.phone) : undefined,
    targetLocation: data.targetLocation ? String(data.targetLocation) : undefined,
    targetStates: Array.isArray(data.targetStates) ? data.targetStates.map(String) : ['ANY'],
    minBudget: Number(data.minBudget ?? 0),
    maxBudget: Number(data.maxBudget ?? 0),
    budgetTier: data.budgetTier ? String(data.budgetTier) : undefined,
    liquidCapital: Number(data.liquidCapital ?? 0),
    liquidCashTier: data.liquidCashTier ? String(data.liquidCashTier) : undefined,
    qualification: (data.qualification as BuyerQualification) ?? 'unverified',
    pipelineStatus: data.pipelineStatus
      ? (data.pipelineStatus as BuyerPipelineStatus)
      : undefined,
    timeline: (data.timeline as BuyerTimeline) ?? '1_3_months',
    hotBuyer: typeof data.hotBuyer === 'boolean' ? data.hotBuyer : undefined,
    serviceInterests: Array.isArray(data.serviceInterests)
      ? (data.serviceInterests as ServiceInterest[])
      : [],
    preferredArchetypes: Array.isArray(data.preferredArchetypes)
      ? (data.preferredArchetypes as StoreArchetype[])
      : ['modernized_high_spin'],
    crmSyncStatus: (data.crmSyncStatus as CrmSyncStatus) ?? 'washbizhub_only',
    gseDealId: String(data.gseDealId ?? ''),
    source: (data.source as BuyerSource) ?? 'broker_desk',
    emailDeliveryStatus: data.emailDeliveryStatus
      ? (data.emailDeliveryStatus as EmailDeliveryStatus)
      : undefined,
    emailDeliveryError: data.emailDeliveryError ? String(data.emailDeliveryError) : undefined,
    notes: String(data.notes ?? ''),
    createdAt: timestampToIso(data.createdAt),
  };
}

export default function BrokerDeskView({
  onUnderwriteDeal,
  onOpenInDealDossier,
  onOpenPublicBuyers,
  onOpenPublicSellers,
}: {
  onUnderwriteDeal?: (deal: BrokerDeal) => void;
  onOpenInDealDossier?: (deal: BrokerDeal) => void;
  onOpenPublicBuyers?: () => void;
  onOpenPublicSellers?: () => void;
}) {
  const [deals, setDeals] = useState<BrokerDeal[]>([]);
  const [buyers, setBuyers] = useState<VerifiedBuyer[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'pipeline' | 'buyers'>('pipeline');
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | DealStage>('all');
  const [crmFilter, setCrmFilter] = useState<'all' | CrmSyncStatus>('all');
  const [selectedDealId, setSelectedDealId] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [modal, setModal] = useState<'none' | 'deal' | 'buyer' | 'gse_sync'>('none');
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [blindTeaserDeal, setBlindTeaserDeal] = useState<BrokerDeal | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [retryingLeadKey, setRetryingLeadKey] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // GSE Sync edit modal state
  const [syncTarget, setSyncTarget] = useState<{
    kind: 'deal' | 'buyer';
    id: string;
    label: string;
    crmSyncStatus: CrmSyncStatus;
    gseDealId: string;
  } | null>(null);

  // Deal form fields
  const [dCodeName, setDCodeName] = useState('');
  const [dCity, setDCity] = useState('');
  const [dState, setDState] = useState('');
  const [dArchetype, setDArchetype] = useState<StoreArchetype>('modernized_high_spin');
  const [dStage, setDStage] = useState<DealStage>('fb_lead');
  const [dCrmSync, setDCrmSync] = useState<CrmSyncStatus>('washbizhub_only');
  const [dGseId, setDGseId] = useState('');
  const [dAsking, setDAsking] = useState('');
  const [dGross, setDGross] = useState('');
  const [dSde, setDSde] = useState('');
  const [dRent, setDRent] = useState('');
  const [dLeaseYrs, setDLeaseYrs] = useState('');
  const [dMachines, setDMachines] = useState('');
  const [dSqFt, setDSqFt] = useState('');
  const [dCleanbi, setDCleanbi] = useState('80');
  const [dCoBroker, setDCoBroker] = useState('');
  const [dNotes, setDNotes] = useState('');

  // Buyer form fields
  const [bName, setBName] = useState('');
  const [bContact, setBContact] = useState('');
  const [bEmail, setBEmail] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bLocation, setBLocation] = useState('');
  const [bStates, setBStates] = useState('');
  const [bMinBudget, setBMinBudget] = useState('');
  const [bMaxBudget, setBMaxBudget] = useState('');
  const [bLiquid, setBLiquid] = useState('');
  const [bQual, setBQual] = useState<BuyerQualification>('pof_verified');
  const [bTimeline, setBTimeline] = useState<BuyerTimeline>('1_3_months');
  const [bCrmSync, setBCrmSync] = useState<CrmSyncStatus>('washbizhub_only');
  const [bGseId, setBGseId] = useState('');
  const [bInterests, setBInterests] = useState<ServiceInterest[]>([]);
  const [bArchetypes, setBArchetypes] = useState<StoreArchetype[]>(['modernized_high_spin']);
  const [bNotes, setBNotes] = useState('');

  useEffect(() => {
    let dealsLoaded = false;
    let buyersLoaded = false;

    const dealsQuery = query(
      collection(db, 'seller_deals'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );
    const buyersQuery = query(
      collection(db, 'verified_buyers'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );

    const unsubDeals = onSnapshot(
      dealsQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((snap) => normalizeDealDoc(snap.id, snap.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setDeals(list);
        dealsLoaded = true;
        if (dealsLoaded && buyersLoaded) setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'seller_deals');
      }
    );

    const unsubBuyers = onSnapshot(
      buyersQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((snap) => normalizeBuyerDoc(snap.id, snap.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setBuyers(list);
        buyersLoaded = true;
        if (dealsLoaded && buyersLoaded) setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'verified_buyers');
      }
    );

    return () => {
      unsubDeals();
      unsubBuyers();
    };
  }, []);

  // Automatically hydrate saved Firestore lead routing / webhook settings to the Express server
  useEffect(() => {
    let cancelled = false;
    async function syncLeadRoutingToServer() {
      try {
        const snap = await getDoc(doc(db, 'broker_settings', 'lead_routing'));
        if (cancelled || !snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        const token = await auth.currentUser?.getIdToken();
        if (!token || cancelled) return;
        await fetch('/api/broker/webhook-settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            alertEmail: String(data.alertEmail || ADMIN_ALERT_EMAIL),
            webhookUrl: String(data.webhookUrl || ''),
            webhookEnabled: Boolean(data.webhookEnabled),
          }),
        });
      } catch {
        // Non-blocking background sync
      }
    }
    void syncLeadRoutingToServer();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deals.filter((deal) => {
      if (stageFilter !== 'all' && deal.stage !== stageFilter) return false;
      if (crmFilter !== 'all' && deal.crmSyncStatus !== crmFilter) return false;
      if (!q) return true;
      return (
        deal.codeName.toLowerCase().includes(q) ||
        deal.city.toLowerCase().includes(q) ||
        deal.state.toLowerCase().includes(q) ||
        deal.gseDealId.toLowerCase().includes(q) ||
        (deal.coBrokerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [deals, searchQuery, stageFilter, crmFilter]);

  const filteredBuyers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return buyers.filter((b) => {
      if (crmFilter !== 'all' && b.crmSyncStatus !== crmFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.contact.toLowerCase().includes(q) ||
        (b.targetLocation ?? '').toLowerCase().includes(q) ||
        b.gseDealId.toLowerCase().includes(q) ||
        b.targetStates.join(' ').toLowerCase().includes(q)
      );
    });
  }, [buyers, searchQuery, crmFilter]);

  const selectedDeal = useMemo(() => {
    return (
      filteredDeals.find((d) => d.id === selectedDealId) ??
      deals.find((d) => d.id === selectedDealId) ??
      filteredDeals[0] ??
      null
    );
  }, [deals, selectedDealId, filteredDeals]);

  const matchedBuyers = useMemo(() => {
    if (!selectedDeal) return [];
    return matchBuyersToDeal(selectedDeal, buyers);
  }, [selectedDeal, buyers]);

  const teaserText = useMemo(() => {
    if (!selectedDeal) return '';
    return generateFacebookGroupTeaser(selectedDeal);
  }, [selectedDeal]);

  const portfolioVolume = useMemo(
    () => deals.reduce((sum, d) => sum + d.askingPrice, 0),
    [deals]
  );

  const gsePushedCount = useMemo(
    () =>
      deals.filter((d) => d.crmSyncStatus === 'pushed_to_gse').length +
      buyers.filter((b) => b.crmSyncStatus === 'pushed_to_gse').length,
    [deals, buyers]
  );

  const washbizOnlyCount = useMemo(
    () =>
      deals.filter((d) => d.crmSyncStatus === 'washbizhub_only').length +
      buyers.filter((b) => b.crmSyncStatus === 'washbizhub_only').length,
    [deals, buyers]
  );

  const fundedBuyerCount = useMemo(
    () => buyers.filter((b) => b.qualification !== 'unverified').length,
    [buyers]
  );

  function markCopied(key: string) {
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 2000);
  }

  async function copyText(key: string, text: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        markCopied(key);
        return;
      }
    } catch {
      // Fall through to textarea copy fallback
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(ta);
      if (copied) {
        markCopied(key);
      }
    } catch {
      // Clipboard blocked in environment; do not falsely show "Copied"
    }
  }

  function openDealModal() {
    setFormError(null);
    setDCodeName('');
    setDCity('');
    setDState('');
    setDArchetype('modernized_high_spin');
    setDStage('fb_lead');
    setDCrmSync('washbizhub_only');
    setDGseId('');
    setDAsking('');
    setDGross('');
    setDSde('');
    setDRent('');
    setDLeaseYrs('10');
    setDMachines('40');
    setDSqFt('2200');
    setDCleanbi('80');
    setDCoBroker('');
    setDNotes('');
    setModal('deal');
  }

  function openBuyerModal() {
    setFormError(null);
    setBName('');
    setBContact('');
    setBEmail('');
    setBPhone('');
    setBLocation('');
    setBStates('');
    setBMinBudget('');
    setBMaxBudget('');
    setBLiquid('');
    setBQual('pof_verified');
    setBTimeline('1_3_months');
    setBCrmSync('washbizhub_only');
    setBGseId('');
    setBInterests([]);
    setBArchetypes(['modernized_high_spin', 'zombie_mat']);
    setBNotes('');
    setModal('buyer');
  }

  function openSyncModal(
    kind: 'deal' | 'buyer',
    id: string,
    label: string,
    crmSyncStatus: CrmSyncStatus,
    gseDealId: string
  ) {
    setFormError(null);
    setSyncTarget({ kind, id, label, crmSyncStatus, gseDealId });
    setModal('gse_sync');
  }

  async function handleSaveDeal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const asking = Number(dAsking);
    const gross = Number(dGross || 0);
    const sde = Number(dSde);
    const rent = Number(dRent || 0);
    const leaseYrs = Number(dLeaseYrs || 0);
    const machines = Number(dMachines || 0);
    const sqFt = Number(dSqFt || 0);
    const cleanbi = Math.min(100, Math.max(0, Number(dCleanbi || 75)));
    const stateCode = dState.trim().toUpperCase();

    if (!dCodeName.trim() || !dCity.trim() || !/^[A-Z]{2}$/.test(stateCode)) {
      setFormError('Enter an internal deal name, city, and valid 2-letter US state code.');
      return;
    }
    if (!Number.isFinite(asking) || asking <= 0 || !Number.isFinite(sde) || sde < 0) {
      setFormError('Enter valid positive numbers for asking price and annual SDE.');
      return;
    }

    const dealId = `deal-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    setSaving(true);
    try {
      await setDoc(doc(db, 'seller_deals', dealId), {
        id: dealId,
        workspaceScope: WORKSPACE_SCOPE,
        codeName: dCodeName.trim().slice(0, 140),
        city: dCity.trim().slice(0, 100),
        state: stateCode,
        archetype: dArchetype,
        stage: dStage,
        crmSyncStatus: dCrmSync,
        gseDealId: dGseId.trim().slice(0, 64),
        askingPrice: asking,
        annualGross: Number.isFinite(gross) && gross >= 0 ? gross : 0,
        annualSde: sde,
        monthlyRent: Number.isFinite(rent) && rent >= 0 ? rent : 0,
        leaseYearsRemaining: Number.isFinite(leaseYrs) && leaseYrs >= 0 ? leaseYrs : 0,
        machineCount: Number.isFinite(machines) && machines >= 0 ? machines : 0,
        sqFt: Number.isFinite(sqFt) && sqFt >= 0 ? sqFt : 0,
        cleanbiScore: cleanbi,
        coBrokerName: dCoBroker.trim().slice(0, 120),
        notes: dNotes.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedDealId(dealId);
      setActiveTab('pipeline');
      setModal('none');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `seller_deals/${dealId}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveBuyer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const minB = Number(bMinBudget || 0);
    const maxB = Number(bMaxBudget);
    const liquid = Number(bLiquid || 0);
    const statesList = bStates
      .split(/[,/\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length >= 2 && s.length <= 3)
      .slice(0, 12);

    if (!bName.trim() || !bContact.trim()) {
      setFormError('Enter buyer name and primary contact (email, phone, or Facebook handle).');
      return;
    }
    if (statesList.length === 0) {
      setFormError('Enter at least one 2-letter target state (e.g., TX, FL, or ANY).');
      return;
    }
    if (!Number.isFinite(maxB) || maxB <= 0 || maxB < minB) {
      setFormError('Enter a valid max budget greater than or equal to min budget.');
      return;
    }

    const buyerId = `buyer-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    setSaving(true);
    try {
      await setDoc(doc(db, 'verified_buyers', buyerId), {
        id: buyerId,
        workspaceScope: WORKSPACE_SCOPE,
        name: bName.trim().slice(0, 120),
        contact: bContact.trim().slice(0, 200),
        email: bEmail.trim().slice(0, 160),
        phone: bPhone.trim().slice(0, 40),
        targetLocation: bLocation.trim().slice(0, 140),
        targetStates: statesList,
        minBudget: Math.max(0, minB),
        maxBudget: maxB,
        liquidCapital: Math.max(0, liquid),
        qualification: bQual,
        timeline: bTimeline,
        serviceInterests: bInterests,
        preferredArchetypes:
          bArchetypes.length > 0 ? bArchetypes : ['modernized_high_spin', 'zombie_mat'],
        crmSyncStatus: bCrmSync,
        gseDealId: bGseId.trim().slice(0, 64),
        source: 'broker_desk',
        notes: bNotes.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setModal('none');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `verified_buyers/${buyerId}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveGseSync(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!syncTarget) return;
    const col = syncTarget.kind === 'deal' ? 'seller_deals' : 'verified_buyers';
    setSaving(true);
    try {
      await updateDoc(doc(db, col, syncTarget.id), {
        crmSyncStatus: syncTarget.crmSyncStatus,
        gseDealId: syncTarget.gseDealId.trim().slice(0, 64),
        updatedAt: serverTimestamp(),
      });
      setModal('none');
      setSyncTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${col}/${syncTarget.id}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleStageSelect(deal: BrokerDeal, nextStage: DealStage) {
    try {
      await updateDoc(doc(db, 'seller_deals', deal.id), {
        stage: nextStage,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `seller_deals/${deal.id}`);
    }
  }

  async function handlePipelineStatusChange(
    buyer: VerifiedBuyer,
    nextStatus: BuyerPipelineStatus
  ) {
    try {
      const updates: Record<string, unknown> = {
        pipelineStatus: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === 'pof_verified' && buyer.qualification === 'unverified') {
        updates.qualification = 'pof_verified';
      }
      await updateDoc(doc(db, 'verified_buyers', buyer.id), updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `verified_buyers/${buyer.id}`);
    }
  }

  async function handleRetryBuyerEmail(buyer: VerifiedBuyer) {
    const key = `buyer-${buyer.id}`;
    if (retryingLeadKey) return;
    setRetryingLeadKey(key);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const hot =
        buyer.hotBuyer === true ||
        isHotBuyer({ liquidCapital: buyer.liquidCapital, timeline: buyer.timeline });
      const resp = await fetch('/api/broker/retry-lead-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          leadType: 'buyer',
          payload: {
            buyerId: buyer.id,
            name: buyer.name,
            email: buyer.email || '',
            phone: buyer.phone || '',
            contact: buyer.contact,
            targetLocation: buyer.targetLocation || '',
            targetStates: buyer.targetStates.length > 0 ? buyer.targetStates : ['ANY'],
            minBudget: buyer.minBudget,
            maxBudget: buyer.maxBudget,
            budgetLabel: buyer.budgetTier || '',
            liquidCapital: buyer.liquidCapital,
            liquidCashLabel: buyer.liquidCashTier || '',
            timeline: buyer.timeline,
            hotBuyer: hot,
            serviceInterests: buyer.serviceInterests,
            notes: buyer.notes,
          },
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        dispatched?: boolean;
        adminLog?: EmailLogInput;
        errorMessage?: string;
        error?: string;
      };
      if (data.adminLog) {
        await persistEmailLog(data.adminLog);
      }
      const delivered = Boolean(resp.ok && data.dispatched);
      await updateDoc(doc(db, 'verified_buyers', buyer.id), {
        emailDeliveryStatus: delivered ? 'sent' : 'failed',
        emailDeliveryError: delivered
          ? ''
          : (data.errorMessage || data.error || 'Resend retry failed.').slice(0, 600),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `verified_buyers/${buyer.id}`);
    } finally {
      setRetryingLeadKey(null);
    }
  }

  async function handleRetrySellerEmail(deal: BrokerDeal) {
    const key = `deal-${deal.id}`;
    if (retryingLeadKey) return;
    setRetryingLeadKey(key);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const motivated =
        deal.motivatedSeller === true || isMotivatedSeller(deal.sellingTimeline);
      const resp = await fetch('/api/broker/retry-lead-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          leadType: 'seller',
          payload: {
            dealId: deal.id,
            sellerName: deal.sellerName || deal.codeName,
            sellerEmail: deal.sellerEmail || ADMIN_ALERT_EMAIL,
            sellerPhone: deal.sellerPhone || '000-000-0000',
            storeAddress: deal.address || `${deal.city}, ${deal.state}`,
            city: deal.city,
            state: deal.state,
            askingPrice: deal.askingPrice,
            needValuation: Boolean(deal.needValuation),
            monthlyGross: Math.round(deal.annualGross / 12),
            monthlyRent: deal.monthlyRent,
            leaseYearsRemaining: deal.leaseYearsRemaining,
            realEstateIncluded:
              deal.realEstateIncluded === true || deal.archetype === 'real_estate_included',
            washerCount: deal.washerCount ?? Math.round(deal.machineCount * 0.55),
            dryerCount:
              deal.dryerCount ?? Math.max(0, deal.machineCount - Math.round(deal.machineCount * 0.55)),
            avgEquipmentAgeYears: deal.avgEquipmentAgeYears ?? 0,
            sellingTimeline: deal.sellingTimeline ?? '3_6_months',
            motivatedSeller: motivated,
            sellerInterests: deal.sellerInterests ?? [],
            notes: deal.notes,
          },
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        dispatched?: boolean;
        adminLog?: EmailLogInput;
        errorMessage?: string;
        error?: string;
      };
      if (data.adminLog) {
        await persistEmailLog(data.adminLog);
      }
      const delivered = Boolean(resp.ok && data.dispatched);
      await updateDoc(doc(db, 'seller_deals', deal.id), {
        emailDeliveryStatus: delivered ? 'sent' : 'failed',
        emailDeliveryError: delivered
          ? ''
          : (data.errorMessage || data.error || 'Resend retry failed.').slice(0, 600),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `seller_deals/${deal.id}`);
    } finally {
      setRetryingLeadKey(null);
    }
  }

  async function handleCycleBuyerQual(buyer: VerifiedBuyer) {
    const nextQual =
      QUAL_ORDER[(QUAL_ORDER.indexOf(buyer.qualification) + 1) % QUAL_ORDER.length];
    try {
      await updateDoc(doc(db, 'verified_buyers', buyer.id), {
        qualification: nextQual,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `verified_buyers/${buyer.id}`);
    }
  }

  async function handleDeleteDeal(dealId: string) {
    try {
      await deleteDoc(doc(db, 'seller_deals', dealId));
      setConfirmDeleteKey(null);
      if (selectedDealId === dealId) setSelectedDealId('');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `seller_deals/${dealId}`);
    }
  }

  async function handleDeleteBuyer(buyerId: string) {
    try {
      await deleteDoc(doc(db, 'verified_buyers', buyerId));
      setConfirmDeleteKey(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `verified_buyers/${buyerId}`);
    }
  }

  function toggleBuyerArchetype(arch: StoreArchetype) {
    setBArchetypes((prev) =>
      prev.includes(arch) ? prev.filter((a) => a !== arch) : [...prev, arch]
    );
  }

  function toggleBuyerInterest(interest: ServiceInterest) {
    setBInterests((prev) =>
      prev.includes(interest) ? prev.filter((i) => i !== interest) : [...prev, interest]
    );
  }

  function handleExportCsv() {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (activeTab === 'pipeline') {
      triggerCsvDownload(
        `washbizhub-seller-deals-${dateStamp}.csv`,
        exportDealsToCsv(filteredDeals)
      );
    } else {
      triggerCsvDownload(
        `washbizhub-verified-buyers-${dateStamp}.csv`,
        exportBuyersToCsv(filteredBuyers)
      );
    }
  }

  function handleCopyPublicBuyersLink() {
    const url = `${window.location.origin}/buy-a-laundromat`;
    void copyText('public-buyers-link', url);
  }

  function handleCopyPublicSellersLink() {
    const url = `${window.location.origin}/sell-your-laundromat`;
    void copyText('public-sellers-link', url);
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
            Broker Command &amp; GSE Handoff Desk
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Separate private Facebook group leads from active Grand Stage Exits deals, match funded buyers, and export clean GSE CRM records in one click.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setWebhookModalOpen(true)}
            className="min-h-[38px] px-3 py-2 rounded-md border border-slate-200 bg-white text-[#1B365D] hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
            <span>Email &amp; Webhook</span>
          </button>

          <button
            type="button"
            onClick={handleCopyPublicBuyersLink}
            className="min-h-[38px] px-3 py-2 rounded-md border border-slate-200 bg-white text-slate-700 hover:text-[#0A1628] hover:bg-slate-50 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            {copiedKey === 'public-buyers-link' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Copied Buyer Link</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5 text-[#20B2AA]" aria-hidden="true" />
                <span>Copy Buyer Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyPublicSellersLink}
            className="min-h-[38px] px-3 py-2 rounded-md border border-slate-200 bg-white text-slate-700 hover:text-[#0A1628] hover:bg-slate-50 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            {copiedKey === 'public-sellers-link' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Copied Seller Link</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Copy Seller Link</span>
              </>
            )}
          </button>

          {onOpenPublicBuyers && (
            <button
              type="button"
              onClick={onOpenPublicBuyers}
              className="min-h-[38px] px-2.5 py-2 rounded-md border border-slate-200 bg-white text-slate-700 hover:text-[#0A1628] hover:bg-slate-50 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
              title="Open public /buy-a-laundromat intake"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Buyers</span>
            </button>
          )}

          {onOpenPublicSellers && (
            <button
              type="button"
              onClick={onOpenPublicSellers}
              className="min-h-[38px] px-2.5 py-2 rounded-md border border-slate-200 bg-white text-slate-700 hover:text-[#0A1628] hover:bg-slate-50 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
              title="Open public /sell-your-laundromat intake"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sellers</span>
            </button>
          )}

          <button
            type="button"
            onClick={openBuyerModal}
            className="min-h-[38px] px-3.5 py-2 rounded-md border border-slate-300 bg-white text-[#0A1628] text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Add Buyer</span>
          </button>
          <button
            type="button"
            onClick={openDealModal}
            className="min-h-[38px] px-3.5 py-2 rounded-md bg-[#0A1628] text-white text-sm font-medium hover:bg-[#132542] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0 text-[#C8A661]" aria-hidden="true" />
            <span>Add Seller Deal</span>
          </button>
        </div>
      </div>

      {/* Grand Stage Exits Brokerage Compliance Notice */}
      <div
        role="note"
        aria-label="Brokerage compliance notice"
        data-testid="broker-desk-compliance-notice"
        className="rounded-lg border border-amber-200 bg-amber-50/75 px-4 py-3 flex items-start gap-3 text-xs text-[#0A1628]"
      >
        <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="font-bold text-[#0A1628]">Grand Stage Exits Brokerage Compliance:</strong>{' '}
          {GRAND_STAGE_COMPLIANCE_NOTICE.replace(/^Brokerage Compliance Notice:\s*/i, '')}
        </p>
      </div>

      {/* KPI Strip */}
      <section
        aria-label="Broker desk metrics"
        className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg divide-y lg:divide-y-0 sm:divide-x divide-slate-200 bg-white"
      >
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Pipeline Volume</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#C8A661]">
            {fmtUSD(portfolioVolume)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {deals.length} active deals
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">WashBizHub Only</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
            {washbizOnlyCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Private FB &amp; advisory records</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Pushed to GSE CRM</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#20B2AA]">
            {gsePushedCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active brokerage handoffs</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Verified / SBA Buyers</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {fundedBuyerCount}{' '}
            <span className="text-xs font-normal text-slate-400">/ {buyers.length}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {matchedBuyers.length} matched on selected deal
          </div>
        </div>
      </section>

      {/* Toolbar: Tabs + CRM Separation Filter + Search + 1-Click CSV Export */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setActiveTab('pipeline')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                activeTab === 'pipeline'
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Seller Pipeline ({filteredDeals.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('buyers')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                activeTab === 'buyers'
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Verified Buyer Roster ({filteredBuyers.length})
            </button>
          </div>

          {/* GSE CRM Separation Filter */}
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-md"
            role="group"
            aria-label="Filter by CRM sync status"
          >
            {(
              [
                ['all', 'All Records'],
                ['washbizhub_only', 'WashBizHub Only'],
                ['pushed_to_gse', 'Pushed to GSE CRM'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCrmFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                  crmFilter === val
                    ? 'bg-white text-[#0A1628] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <div className="relative flex-1 min-w-[210px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'pipeline'
                  ? 'Search deal, city, state, GSE ID...'
                  : 'Search buyer, market, GSE ID...'
              }
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          </div>

          {activeTab === 'pipeline' && (
            <select
              aria-label="Filter deals by stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as 'all' | DealStage)}
              className="min-h-[38px] px-3 py-1.5 text-sm border border-slate-200 rounded-md bg-white"
            >
              <option value="all">All Stages</option>
              {STAGE_ORDER.map((st) => (
                <option key={st} value={st}>
                  {STAGE_LABELS[st]}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={activeTab === 'pipeline' ? filteredDeals.length === 0 : filteredBuyers.length === 0}
            className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-slate-300 bg-white text-[#0A1628] hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
            <span>Export GSE CSV</span>
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton
          caption="Syncing live seller pipeline and verified buyer roster from Firestore..."
          rows={5}
          columns={[
            { label: 'Deal', widthClass: 'w-44' },
            { label: 'Stage', widthClass: 'w-24' },
            { label: 'CRM Sync', widthClass: 'w-28' },
            { label: 'Asking / SDE', align: 'right', widthClass: 'w-24' },
            { label: 'Actions', align: 'right', widthClass: 'w-16' },
          ]}
        />
      ) : null}

      {/* Pipeline View */}
      {!loading && activeTab === 'pipeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Deal Table */}
          <section className="lg:col-span-7">
            {deals.length === 0 ? (
              <InstitutionalEmptyState
                schematic="pipeline"
                eyebrow="Broker Deal Pipeline · Exit Valuation Desk"
                title="Log your first seller listing to match SBA-ready buyers & maximize exit price"
                description="Capture incoming listings from your 84,000+ Facebook community or co-brokers. Private leads stay WashBizHub Only until you push them to GSE CRM."
                framework={{
                  what: 'Calculates live asking-to-SDE multiples, flags motivated sellers, and auto-matches verified buyers by liquid capital & metro.',
                  why: 'Sellers who pre-optimize lease term, vend rates, and books before going to market routinely capture +$25k to +$250k+ more at closing.',
                  where: 'Generates confidential Blind Teaser PDFs and one-click Broker Opinion of Value (BOV) packets from the same deal record.',
                  how: 'Log your first seller deal below to unlock instant buyer matching and GSE handoff.',
                }}
                primaryAction={{
                  label: 'Log First Seller Deal',
                  onClick: openDealModal,
                }}
              />
            ) : filteredDeals.length === 0 ? (
              <InstitutionalEmptyState
                schematic="pipeline"
                compact
                eyebrow="No Matching Deals"
                title="No seller deals match your active filters"
                description="Broaden your search query or clear the stage and CRM sync filters to view all seller opportunities."
                primaryAction={{
                  label: 'Reset Filters',
                  onClick: () => {
                    setSearchQuery('');
                    setStageFilter('all');
                    setCrmFilter('all');
                  },
                }}
              />
            ) : (
              <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Deal</th>
                      <th className="py-3 px-3">Stage</th>
                      <th className="py-3 px-3">CRM Sync</th>
                      <th className="py-3 px-3 text-right">Asking / SDE</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredDeals.map((deal) => {
                      const isSelected = selectedDeal?.id === deal.id;
                      const mult =
                        deal.annualSde > 0 && deal.askingPrice > 0
                          ? (deal.askingPrice / deal.annualSde).toFixed(2)
                          : '—';
                      const motivated =
                        deal.motivatedSeller === true ||
                        isMotivatedSeller(deal.sellingTimeline);
                      const dealMatches = matchBuyersToDeal(deal, buyers);
                      const deleteKey = `deal-${deal.id}`;
                      const isConfirmingDelete = confirmDeleteKey === deleteKey;
                      const sellerMailto = buildLeadMailtoUrl({
                        to: ADMIN_ALERT_EMAIL,
                        subject: `${motivated ? '[MOTIVATED SELLER] ' : '[Seller Deal] '}${deal.codeName} (${deal.city}, ${deal.state})`,
                        body: generateGseDealSummary(deal),
                      });

                      return (
                        <tr
                          key={deal.id}
                          className={isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50/70'}
                        >
                          <td className="py-3 px-4 align-top">
                            <button
                              type="button"
                              onClick={() => setSelectedDealId(deal.id)}
                              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] rounded space-y-1"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#0A1628]">{deal.codeName}</span>
                                {motivated && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-200 text-[10px] font-bold">
                                    <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                    Motivated Seller
                                  </span>
                                )}
                                {deal.source === 'public_intake' && (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-semibold">
                                    /sellers
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500">
                                {deal.address ? `${deal.address} · ` : `${deal.city}, ${deal.state} · `}
                                {ARCHETYPE_LABELS[deal.archetype]}
                              </div>
                              {deal.sellingTimeline && (
                                <div className="text-[11px] text-slate-500">
                                  Timeline: {SELLER_TIMELINE_LABELS[deal.sellingTimeline]}
                                  {deal.sellerName ? ` · Seller: ${deal.sellerName}` : ''}
                                </div>
                              )}
                            </button>

                            {/* Inline Top Matched Buyers Preview */}
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {dealMatches.length > 0 ? (
                                dealMatches.slice(0, 2).map((m) => (
                                  <span
                                    key={m.buyer.id}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                      m.isHotBuyer
                                        ? 'bg-amber-50 text-amber-900 border-amber-300'
                                        : 'bg-slate-50 text-slate-700 border-slate-200'
                                    }`}
                                    title={m.reasons.join(' · ')}
                                  >
                                    {m.isHotBuyer && (
                                      <Flame className="w-2.5 h-2.5 text-amber-600" aria-hidden="true" />
                                    )}
                                    <span>
                                      {m.buyer.name} ({m.score}%)
                                    </span>
                                  </span>
                                ))
                              ) : (
                                <span className="text-[11px] text-slate-400">No matched buyers yet</span>
                              )}
                            </div>

                            {/* Honest Email Delivery Status & Retry / mailto Fallback */}
                            {deal.emailDeliveryStatus === 'failed' && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span
                                  className="inline-flex items-center gap-1 text-red-700 font-semibold"
                                  title={deal.emailDeliveryError || 'Alert email failed'}
                                >
                                  <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                  Email Failed
                                </span>
                                <button
                                  type="button"
                                  disabled={retryingLeadKey === `deal-${deal.id}`}
                                  onClick={() => void handleRetrySellerEmail(deal)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1B365D] text-white text-[10px] font-semibold hover:bg-[#132948] disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`w-2.5 h-2.5 ${
                                      retryingLeadKey === `deal-${deal.id}` ? 'animate-spin' : ''
                                    }`}
                                    aria-hidden="true"
                                  />
                                  Retry Email
                                </button>
                                <a
                                  href={sellerMailto}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:text-[#1B365D] text-[10px] font-semibold"
                                >
                                  <Mail className="w-2.5 h-2.5" aria-hidden="true" />
                                  mailto
                                </a>
                              </div>
                            )}
                            {deal.emailDeliveryStatus === 'sent' && (
                              <div className="mt-1 text-[10px] font-semibold text-emerald-700">
                                ✓ Alert Email Sent
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 align-top">
                            <select
                              aria-label={`Stage for ${deal.codeName}`}
                              value={deal.stage}
                              onChange={(e) =>
                                void handleStageSelect(deal, e.target.value as DealStage)
                              }
                              className="text-xs font-medium text-[#0A1628] bg-white border border-slate-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-[#2BB3A3]"
                            >
                              {STAGE_ORDER.map((st) => (
                                <option key={st} value={st}>
                                  {STAGE_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-3 align-top">
                            <button
                              type="button"
                              onClick={() =>
                                openSyncModal(
                                  'deal',
                                  deal.id,
                                  deal.codeName,
                                  deal.crmSyncStatus,
                                  deal.gseDealId
                                )
                              }
                              title="Edit GSE CRM sync status & Deal ID"
                              className="text-left group whitespace-nowrap"
                            >
                              <div
                                className={`text-xs font-semibold group-hover:underline ${
                                  deal.crmSyncStatus === 'pushed_to_gse'
                                    ? 'text-[#20B2AA]'
                                    : 'text-slate-600'
                                }`}
                              >
                                {CRM_SYNC_LABELS[deal.crmSyncStatus]}
                              </div>
                              {deal.gseDealId && (
                                <div className="text-[11px] font-mono text-slate-400">
                                  ID: {deal.gseDealId}
                                </div>
                              )}
                            </button>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums align-top">
                            <div className="font-medium text-[#0A1628]">
                              {deal.needValuation || deal.askingPrice <= 0
                                ? 'Needs BOV'
                                : fmtUSD(deal.askingPrice)}
                            </div>
                            <div className="text-xs text-slate-500">
                              {fmtUSD(deal.annualSde)} ({mult}x)
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                            <div className="inline-flex flex-col items-end gap-1.5">
                              <div className="inline-flex items-center gap-1">
                                {onOpenInDealDossier && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenInDealDossier(deal)}
                                    title="Open store in Live Deal Dossier"
                                    className="px-2 py-1 text-xs font-semibold text-white bg-[#1B365D] hover:bg-[#132948] rounded inline-flex items-center gap-1"
                                  >
                                    <Radar className="w-3 h-3 text-[#2BB3A3]" aria-hidden="true" />
                                    <span>Dossier</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setBlindTeaserDeal(deal)}
                                  title="Export 1-Page Anonymized Blind Teaser PDF"
                                  className="px-2 py-1 text-xs font-semibold text-[#1B365D] bg-[#F4F7FA] hover:bg-slate-200 rounded border border-slate-200 inline-flex items-center gap-1"
                                >
                                  <FileText className="w-3 h-3 text-[#2BB3A3]" aria-hidden="true" />
                                  <span>Teaser PDF</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyText(`gse-deal-${deal.id}`, generateGseDealSummary(deal))
                                  }
                                  title="Copy GSE CRM Summary"
                                  className="px-2 py-1 text-xs font-medium text-[#0A1628] hover:bg-slate-100 rounded border border-slate-200"
                                >
                                  {copiedKey === `gse-deal-${deal.id}` ? 'Copied' : 'GSE Copy'}
                                </button>
                                {!isConfirmingDelete ? (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(deleteKey)}
                                    aria-label={`Delete ${deal.codeName}`}
                                    className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                                  >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                ) : (
                                  <div className="inline-flex items-center gap-1 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteDeal(deal.id)}
                                      className="text-[11px] font-bold text-red-700 hover:underline"
                                    >
                                      Confirm
                                    </button>
                                    <span className="text-red-300">|</span>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="text-[11px] font-medium text-slate-600 hover:underline"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Right: GSE Handoff + Auto-Matched Buyers (Hot Buyers First) + Blind Teaser */}
          <section className="lg:col-span-5 space-y-5">
            {selectedDeal ? (
              <>
                <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 bg-[#0A1628] text-white space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs text-white/70">
                          {CRM_SYNC_LABELS[selectedDeal.crmSyncStatus]}
                          {selectedDeal.gseDealId ? ` · ${selectedDeal.gseDealId}` : ''}
                        </div>
                        <div className="text-sm font-semibold">{selectedDeal.codeName}</div>
                        {selectedDeal.address && (
                          <div className="text-xs text-white/75 mt-0.5">{selectedDeal.address}</div>
                        )}
                      </div>
                      {(selectedDeal.motivatedSeller ||
                        isMotivatedSeller(selectedDeal.sellingTimeline)) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-[10px] font-bold whitespace-nowrap">
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          Motivated Seller
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onOpenInDealDossier && (
                        <button
                          type="button"
                          onClick={() => onOpenInDealDossier(selectedDeal)}
                          className="px-2.5 py-1.5 rounded bg-[#2BB3A3] hover:bg-[#23998b] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                        >
                          <Radar className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Open in Live Deal Dossier</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            `gse-panel-${selectedDeal.id}`,
                            generateGseDealSummary(selectedDeal)
                          )
                        }
                        className="px-2.5 py-1.5 rounded border border-white/25 hover:bg-white/10 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                      >
                        {copiedKey === `gse-panel-${selectedDeal.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                            <span>Copied GSE</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                            <span>Copy GSE Summary</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBlindTeaserDeal(selectedDeal)}
                        className="px-2.5 py-1.5 rounded bg-white text-[#1B365D] hover:bg-slate-100 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
                        <span>Blind Teaser PDF</span>
                      </button>
                      {onUnderwriteDeal && (
                        <button
                          type="button"
                          onClick={() => onUnderwriteDeal(selectedDeal)}
                          className="px-2.5 py-1.5 rounded bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628] text-xs font-semibold whitespace-nowrap"
                        >
                          Open BOV
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Matched Buyers List (Hot Buyers Prioritized First) */}
                  <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0A1628]">
                      Auto-Matched Verified Buyers (Hot Buyers First)
                    </span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {matchedBuyers.length} matched
                    </span>
                  </div>

                  {buyers.length === 0 ? (
                    <div className="p-5 text-sm text-slate-600 space-y-3">
                      <p>
                        Share your public <span className="font-mono text-xs">/buyers</span> intake link in your Facebook groups or add buyers manually to run automatic deal matching.
                      </p>
                      <button
                        type="button"
                        onClick={openBuyerModal}
                        className="text-xs font-semibold text-[#0A1628] underline underline-offset-4 hover:text-[#C8A661]"
                      >
                        Add Verified Buyer
                      </button>
                    </div>
                  ) : matchedBuyers.length === 0 ? (
                    <div className="p-5 text-sm text-slate-600">
                      No buyers in your roster currently match {selectedDeal.city}, {selectedDeal.state}.
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-200">
                      {matchedBuyers.map(({ buyer, score, reasons, isHotBuyer: hot }) => (
                        <li key={buyer.id} className="p-4 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#0A1628]">
                                {buyer.name}
                              </span>
                              {hot && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                                  <Flame className="w-3 h-3 text-amber-600" aria-hidden="true" />
                                  Hot Buyer
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 shrink-0">
                              {score}% match
                            </span>
                          </div>
                          <div className="text-xs text-slate-500">
                            {buyer.contact} · {BUYER_PIPELINE_LABELS[resolveBuyerPipelineStatus(buyer)]} · Liquid{' '}
                            <span className="font-mono tabular-nums">
                              {fmtUSD(buyer.liquidCapital)}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {reasons.map((reason) => (
                              <span
                                key={reason}
                                className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                              >
                                {reason}
                              </span>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Confidential Facebook Group Blind Teaser */}
                <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                    <h2 className="text-xs font-semibold text-[#0A1628]">
                      Confidential Facebook Group Teaser
                    </h2>
                    <button
                      type="button"
                      onClick={() => void copyText(`teaser-${selectedDeal.id}`, teaserText)}
                      className="min-h-[32px] px-3 py-1 rounded-md bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedKey === `teaser-${selectedDeal.id}` ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy Teaser</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono text-slate-700 whitespace-pre-wrap leading-relaxed bg-white">
                    {teaserText}
                  </pre>
                </div>
              </>
            ) : (
              <InstitutionalEmptyState
                schematic="dossier"
                compact
                eyebrow="Deal Inspector"
                title="Select a seller deal to inspect exit levers & matched buyers"
                description="Choose any listing on the left to inspect SBA buyer matches, launch Live Deal Dossier, copy a GSE CRM summary, or generate a confidential Blind Teaser PDF."
                framework={{
                  what: 'Pairs each listing with ranked, capital-verified buyers and one-click BOV / Blind Teaser exports.',
                  why: 'Presenting multiple qualified offers protects full asking price and accelerates time-to-close.',
                  how: 'Click any row in the pipeline table to populate this inspector immediately.',
                }}
              />
            )}
          </section>
        </div>
      )}

      {/* Buyers Roster View */}
      {!loading && activeTab === 'buyers' && (
        <section>
          {buyers.length === 0 ? (
            <InstitutionalEmptyState
              schematic="buyers"
              eyebrow="Verified Buyer Roster"
              title="Build a capital-verified buyer bench for faster, full-price exits"
              description="Share the public /buy-a-laundromat intake link in your Facebook groups — every submission saves directly here as WashBizHub Only and alerts thelaundromatfb@gmail.com."
              framework={{
                what: 'Tracks verified liquid cash, target markets, SBA pre-approval status, and timeline for every active buyer.',
                why: 'Matching motivated sellers with pre-qualified buyers immediately prevents financing fallout and protects seller retirement equity.',
                how: 'Add a buyer manually or copy the public intake link below to start auto-matching against seller listings.',
              }}
              primaryAction={{
                label: 'Add First Verified Buyer',
                onClick: openBuyerModal,
              }}
              secondaryAction={{
                label: 'Copy Buyer Intake Link',
                onClick: handleCopyPublicBuyersLink,
              }}
            />
          ) : filteredBuyers.length === 0 ? (
            <InstitutionalEmptyState
              schematic="buyers"
              compact
              eyebrow="No Matching Buyers"
              title="No buyers match your active filters"
              description="Clear your search query or CRM sync filter to view the full verified buyer roster."
              primaryAction={{
                label: 'Reset Filters',
                onClick: () => {
                  setSearchQuery('');
                  setCrmFilter('all');
                },
              }}
            />
          ) : (
            <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Buyer &amp; Auto-Matched Seller Deals</th>
                    <th className="py-3 px-3">Markets &amp; Timeline</th>
                    <th className="py-3 px-3">Pipeline Status</th>
                    <th className="py-3 px-3">CRM Sync</th>
                    <th className="py-3 px-3 text-right">Budget / Liquid</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredBuyers.map((buyer) => {
                    const hot =
                      buyer.hotBuyer === true ||
                      isHotBuyer({
                        liquidCapital: buyer.liquidCapital,
                        timeline: buyer.timeline,
                      });
                    const pipelineStatus = resolveBuyerPipelineStatus(buyer);
                    const matchedDeals = matchDealsToBuyer(buyer, deals);
                    const deleteKey = `buyer-${buyer.id}`;
                    const isConfirmingDelete = confirmDeleteKey === deleteKey;
                    const buyerMailto = buildLeadMailtoUrl({
                      to: ADMIN_ALERT_EMAIL,
                      subject: `${hot ? '[HOT BUYER] ' : '[WashBizHub Buyer] '}${buyer.name} — ${buyer.targetStates.join(', ')}`,
                      body: generateGseBuyerSummary(buyer),
                    });

                    return (
                      <tr key={buyer.id} className="hover:bg-slate-50/70 align-top">
                        <td className="py-3 px-4 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#0A1628]">{buyer.name}</span>
                            {hot && (
                              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                                <Flame className="w-3 h-3 text-amber-600" aria-hidden="true" />
                                Hot Buyer
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">{buyer.contact}</div>
                          <div className="text-[11px] text-slate-500">
                            {buyer.source === 'public_intake' ? 'Public /buyers Intake' : 'Broker Desk'}
                            {buyer.serviceInterests.length > 0
                              ? ` · ${buyer.serviceInterests
                                  .map((i) => SERVICE_INTEREST_LABELS[i])
                                  .join(', ')}`
                              : ''}
                          </div>

                          {/* Auto-Matched Seller Deals for This Buyer */}
                          <div className="pt-1 space-y-1">
                            {matchedDeals.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {matchedDeals.slice(0, 3).map((m) => (
                                  <button
                                    key={m.deal.id}
                                    type="button"
                                    onClick={() => {
                                      if (onOpenInDealDossier) {
                                        onOpenInDealDossier(m.deal);
                                      } else {
                                        setSelectedDealId(m.deal.id);
                                        setActiveTab('pipeline');
                                      }
                                    }}
                                    title={`Matched Deal (${m.score}%): ${m.reasons.join(' · ')}. Click to open in Live Deal Dossier.`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 hover:bg-teal-100 text-[#1B365D] border border-[#2BB3A3]/40 text-[10px] font-semibold transition-colors"
                                  >
                                    <Radar className="w-2.5 h-2.5 text-[#2BB3A3]" aria-hidden="true" />
                                    <span>
                                      Match: {m.deal.city}, {m.deal.state} ({m.score}%)
                                    </span>
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-400">
                                No matching seller deals yet
                              </div>
                            )}
                          </div>

                          {/* Honest Email Delivery Status + Retry & mailto */}
                          {buyer.emailDeliveryStatus === 'failed' && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-0.5">
                              <span
                                className="inline-flex items-center gap-1 text-red-700 font-semibold"
                                title={buyer.emailDeliveryError || 'Alert email failed'}
                              >
                                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                Email Failed
                              </span>
                              <button
                                type="button"
                                disabled={retryingLeadKey === `buyer-${buyer.id}`}
                                onClick={() => void handleRetryBuyerEmail(buyer)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1B365D] text-white text-[10px] font-semibold hover:bg-[#132948] disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`w-2.5 h-2.5 ${
                                    retryingLeadKey === `buyer-${buyer.id}` ? 'animate-spin' : ''
                                  }`}
                                  aria-hidden="true"
                                />
                                Retry Email
                              </button>
                              <a
                                href={buyerMailto}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:text-[#1B365D] text-[10px] font-semibold"
                              >
                                <Mail className="w-2.5 h-2.5" aria-hidden="true" />
                                mailto
                              </a>
                            </div>
                          )}
                          {buyer.emailDeliveryStatus === 'sent' && (
                            <div className="text-[10px] font-semibold text-emerald-700">
                              ✓ Alert Email Sent
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono text-xs font-medium text-[#0A1628]">
                            {buyer.targetStates.join(', ')}
                          </div>
                          {buyer.targetLocation && (
                            <div className="text-xs text-slate-500">{buyer.targetLocation}</div>
                          )}
                          <div className="text-[11px] text-slate-400">
                            {TIMELINE_LABELS[buyer.timeline]}
                          </div>
                        </td>
                        <td className="py-3 px-3 space-y-1.5">
                          <select
                            aria-label={`Pipeline status for ${buyer.name}`}
                            value={pipelineStatus}
                            onChange={(e) =>
                              void handlePipelineStatusChange(
                                buyer,
                                e.target.value as BuyerPipelineStatus
                              )
                            }
                            className="text-xs font-semibold text-[#1B365D] bg-white border border-slate-200 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-[#2BB3A3]"
                          >
                            {PIPELINE_STATUS_ORDER.map((st) => (
                              <option key={st} value={st}>
                                {BUYER_PIPELINE_LABELS[st]}
                              </option>
                            ))}
                          </select>
                          <div>
                            <button
                              type="button"
                              onClick={() => void handleCycleBuyerQual(buyer)}
                              title="Click to cycle verification badge"
                              className={`text-[11px] font-medium hover:underline whitespace-nowrap ${
                                buyer.qualification === 'sba_prequal'
                                  ? 'text-emerald-700'
                                  : buyer.qualification === 'pof_verified'
                                    ? 'text-[#0A1628]'
                                    : 'text-amber-700'
                              }`}
                            >
                              {QUAL_LABELS[buyer.qualification]}
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() =>
                              openSyncModal(
                                'buyer',
                                buyer.id,
                                buyer.name,
                                buyer.crmSyncStatus,
                                buyer.gseDealId
                              )
                            }
                            title="Edit GSE CRM sync status & Deal ID"
                            className="text-left group whitespace-nowrap"
                          >
                            <div
                              className={`text-xs font-semibold group-hover:underline ${
                                buyer.crmSyncStatus === 'pushed_to_gse'
                                  ? 'text-[#20B2AA]'
                                  : 'text-slate-600'
                              }`}
                            >
                              {CRM_SYNC_LABELS[buyer.crmSyncStatus]}
                            </div>
                            {buyer.gseDealId && (
                              <div className="text-[11px] font-mono text-slate-400">
                                ID: {buyer.gseDealId}
                              </div>
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="text-slate-700">
                            {buyer.budgetTier ||
                              `${fmtUSD(buyer.minBudget)} – ${fmtUSD(buyer.maxBudget)}`}
                          </div>
                          <div className="text-xs font-medium text-[#0A1628]">
                            Liquid {buyer.liquidCashTier || fmtUSD(buyer.liquidCapital)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(
                                  `gse-buyer-${buyer.id}`,
                                  generateGseBuyerSummary(buyer)
                                )
                              }
                              className="px-2.5 py-1 text-xs font-medium text-[#0A1628] hover:bg-slate-100 rounded border border-slate-200 inline-flex items-center gap-1"
                            >
                              {copiedKey === `gse-buyer-${buyer.id}` ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                                  <span>Copy GSE Summary</span>
                                </>
                              )}
                            </button>
                            {!isConfirmingDelete ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(deleteKey)}
                                aria-label={`Delete ${buyer.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-1 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteBuyer(buyer.id)}
                                  className="text-[11px] font-bold text-red-700 hover:underline"
                                >
                                  Confirm
                                </button>
                                <span className="text-red-300">|</span>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(null)}
                                  className="text-[11px] font-medium text-slate-600 hover:underline"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* GSE Sync Status & Deal ID Edit Modal */}
      {modal === 'gse_sync' && syncTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gse-sync-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="gse-sync-title" className="text-base font-semibold text-[#0A1628]">
                GSE CRM Sync — {syncTarget.label}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setModal('none');
                  setSyncTarget(null);
                }}
                aria-label="Close sync modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveGseSync} className="space-y-4">
              <div>
                <label htmlFor="sync-status" className="block text-xs font-medium text-slate-700 mb-1">
                  CRM Sync Status
                </label>
                <select
                  id="sync-status"
                  value={syncTarget.crmSyncStatus}
                  onChange={(e) =>
                    setSyncTarget({
                      ...syncTarget,
                      crmSyncStatus: e.target.value as CrmSyncStatus,
                    })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                >
                  <option value="washbizhub_only">WashBizHub Only (Private FB / Advisory)</option>
                  <option value="pushed_to_gse">Pushed to GSE CRM (Active Brokerage)</option>
                </select>
              </div>

              <div>
                <label htmlFor="sync-gse-id" className="block text-xs font-medium text-slate-700 mb-1">
                  GSE CRM Deal / Contact ID (optional)
                </label>
                <input
                  id="sync-gse-id"
                  type="text"
                  maxLength={64}
                  value={syncTarget.gseDealId}
                  onChange={(e) =>
                    setSyncTarget({
                      ...syncTarget,
                      gseDealId: e.target.value,
                    })
                  }
                  placeholder="GSE-2026-0412"
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setModal('none');
                    setSyncTarget(null);
                  }}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Sync Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Seller Deal Modal */}
      {modal === 'deal' && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-deal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between">
              <h2 id="add-deal-title" className="text-lg font-semibold text-[#0A1628]">
                Log Seller Deal
              </h2>
              <button
                type="button"
                onClick={() => setModal('none')}
                aria-label="Close deal modal"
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

            <form onSubmit={handleSaveDeal} className="space-y-4">
              <div>
                <label htmlFor="deal-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Internal Deal Name (kept out of blind FB teaser)
                </label>
                <input
                  id="deal-name"
                  type="text"
                  value={dCodeName}
                  onChange={(e) => setDCodeName(e.target.value)}
                  placeholder="Northside 44-Machine Store"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label htmlFor="deal-city" className="block text-xs font-medium text-slate-700 mb-1">
                    City / Metro
                  </label>
                  <input
                    id="deal-city"
                    type="text"
                    value={dCity}
                    onChange={(e) => setDCity(e.target.value)}
                    placeholder="Dallas"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="deal-state" className="block text-xs font-medium text-slate-700 mb-1">
                    State (2-letter)
                  </label>
                  <input
                    id="deal-state"
                    type="text"
                    maxLength={2}
                    value={dState}
                    onChange={(e) => setDState(e.target.value.toUpperCase())}
                    placeholder="TX"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="deal-crm" className="block text-xs font-medium text-slate-700 mb-1">
                    CRM Sync Status
                  </label>
                  <select
                    id="deal-crm"
                    value={dCrmSync}
                    onChange={(e) => setDCrmSync(e.target.value as CrmSyncStatus)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="washbizhub_only">WashBizHub Only</option>
                    <option value="pushed_to_gse">Pushed to GSE CRM</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="deal-gse-id" className="block text-xs font-medium text-slate-700 mb-1">
                    GSE Deal ID (optional)
                  </label>
                  <input
                    id="deal-gse-id"
                    type="text"
                    maxLength={64}
                    value={dGseId}
                    onChange={(e) => setDGseId(e.target.value)}
                    placeholder="GSE-4012"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="deal-archetype" className="block text-xs font-medium text-slate-700 mb-1">
                    Store Archetype
                  </label>
                  <select
                    id="deal-archetype"
                    value={dArchetype}
                    onChange={(e) => setDArchetype(e.target.value as StoreArchetype)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="modernized_high_spin">Modernized High-Spin</option>
                    <option value="zombie_mat">Zombie Mat / Turnaround</option>
                    <option value="real_estate_included">Real Estate Included</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="deal-stage" className="block text-xs font-medium text-slate-700 mb-1">
                    Pipeline Stage
                  </label>
                  <select
                    id="deal-stage"
                    value={dStage}
                    onChange={(e) => setDStage(e.target.value as DealStage)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    {STAGE_ORDER.map((st) => (
                      <option key={st} value={st}>
                        {STAGE_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="deal-asking" className="block text-xs font-medium text-slate-700 mb-1">
                    Asking Price ($)
                  </label>
                  <input
                    id="deal-asking"
                    type="number"
                    min="1"
                    value={dAsking}
                    onChange={(e) => setDAsking(e.target.value)}
                    placeholder="350000"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="deal-gross" className="block text-xs font-medium text-slate-700 mb-1">
                    Annual Gross ($)
                  </label>
                  <input
                    id="deal-gross"
                    type="number"
                    min="0"
                    value={dGross}
                    onChange={(e) => setDGross(e.target.value)}
                    placeholder="285000"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="deal-sde" className="block text-xs font-medium text-slate-700 mb-1">
                    Annual SDE ($)
                  </label>
                  <input
                    id="deal-sde"
                    type="number"
                    min="0"
                    value={dSde}
                    onChange={(e) => setDSde(e.target.value)}
                    placeholder="92000"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="deal-rent" className="block text-xs font-medium text-slate-700 mb-1">
                    Rent / Mo ($)
                  </label>
                  <input
                    id="deal-rent"
                    type="number"
                    min="0"
                    value={dRent}
                    onChange={(e) => setDRent(e.target.value)}
                    placeholder="3800"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="deal-lease" className="block text-xs font-medium text-slate-700 mb-1">
                    Lease Yrs
                  </label>
                  <input
                    id="deal-lease"
                    type="number"
                    min="0"
                    value={dLeaseYrs}
                    onChange={(e) => setDLeaseYrs(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="deal-machines" className="block text-xs font-medium text-slate-700 mb-1">
                    Machines
                  </label>
                  <input
                    id="deal-machines"
                    type="number"
                    min="0"
                    value={dMachines}
                    onChange={(e) => setDMachines(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="deal-sqft" className="block text-xs font-medium text-slate-700 mb-1">
                    Sq Ft
                  </label>
                  <input
                    id="deal-sqft"
                    type="number"
                    min="0"
                    value={dSqFt}
                    onChange={(e) => setDSqFt(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="deal-cleanbi" className="block text-xs font-medium text-slate-700 mb-1">
                    CLEANBI Score (0–100)
                  </label>
                  <input
                    id="deal-cleanbi"
                    type="number"
                    min="0"
                    max="100"
                    value={dCleanbi}
                    onChange={(e) => setDCleanbi(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="deal-cobroker" className="block text-xs font-medium text-slate-700 mb-1">
                    Co-Broker / GSE Partner (optional)
                  </label>
                  <input
                    id="deal-cobroker"
                    type="text"
                    value={dCoBroker}
                    onChange={(e) => setDCoBroker(e.target.value)}
                    placeholder="Grand Stage Exits"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="deal-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Internal Broker Notes (optional)
                </label>
                <textarea
                  id="deal-notes"
                  rows={2}
                  maxLength={2000}
                  value={dNotes}
                  onChange={(e) => setDNotes(e.target.value)}
                  placeholder="Water bills requested, landlord willing to sign 10-yr option..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModal('none')}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Deal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Verified Buyer Modal */}
      {modal === 'buyer' && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-buyer-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between">
              <h2 id="add-buyer-title" className="text-lg font-semibold text-[#0A1628]">
                Add Verified Buyer
              </h2>
              <button
                type="button"
                onClick={() => setModal('none')}
                aria-label="Close buyer modal"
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

            <form onSubmit={handleSaveBuyer} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="buyer-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Buyer Name
                  </label>
                  <input
                    id="buyer-name"
                    type="text"
                    value={bName}
                    onChange={(e) => setBName(e.target.value)}
                    placeholder="Marcus Reed"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="buyer-contact" className="block text-xs font-medium text-slate-700 mb-1">
                    Primary Contact / FB Handle
                  </label>
                  <input
                    id="buyer-contact"
                    type="text"
                    value={bContact}
                    onChange={(e) => setBContact(e.target.value)}
                    placeholder="fb.com/marcusreed"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="buyer-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Email (optional)
                  </label>
                  <input
                    id="buyer-email"
                    type="email"
                    value={bEmail}
                    onChange={(e) => setBEmail(e.target.value)}
                    placeholder="marcus@example.com"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="buyer-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Phone (optional)
                  </label>
                  <input
                    id="buyer-phone"
                    type="tel"
                    value={bPhone}
                    onChange={(e) => setBPhone(e.target.value)}
                    placeholder="(555) 234-5678"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="buyer-states" className="block text-xs font-medium text-slate-700 mb-1">
                    Target States (or ANY)
                  </label>
                  <input
                    id="buyer-states"
                    type="text"
                    value={bStates}
                    onChange={(e) => setBStates(e.target.value)}
                    placeholder="TX, OK, AR"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="buyer-location" className="block text-xs font-medium text-slate-700 mb-1">
                    Target City / Metro
                  </label>
                  <input
                    id="buyer-location"
                    type="text"
                    value={bLocation}
                    onChange={(e) => setBLocation(e.target.value)}
                    placeholder="Dallas-Fort Worth"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="buyer-min" className="block text-xs font-medium text-slate-700 mb-1">
                    Min Budget ($)
                  </label>
                  <input
                    id="buyer-min"
                    type="number"
                    min="0"
                    value={bMinBudget}
                    onChange={(e) => setBMinBudget(e.target.value)}
                    placeholder="200000"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="buyer-max" className="block text-xs font-medium text-slate-700 mb-1">
                    Max Budget ($)
                  </label>
                  <input
                    id="buyer-max"
                    type="number"
                    min="1"
                    value={bMaxBudget}
                    onChange={(e) => setBMaxBudget(e.target.value)}
                    placeholder="650000"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="buyer-liquid" className="block text-xs font-medium text-slate-700 mb-1">
                    Liquid Cash ($)
                  </label>
                  <input
                    id="buyer-liquid"
                    type="number"
                    min="0"
                    value={bLiquid}
                    onChange={(e) => setBLiquid(e.target.value)}
                    placeholder="150000"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="buyer-qual" className="block text-xs font-medium text-slate-700 mb-1">
                    Qualification
                  </label>
                  <select
                    id="buyer-qual"
                    value={bQual}
                    onChange={(e) => setBQual(e.target.value as BuyerQualification)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="unverified">Unverified</option>
                    <option value="pof_verified">POF Verified</option>
                    <option value="sba_prequal">SBA Pre-Qual</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="buyer-timeline" className="block text-xs font-medium text-slate-700 mb-1">
                    Timeline
                  </label>
                  <select
                    id="buyer-timeline"
                    value={bTimeline}
                    onChange={(e) => setBTimeline(e.target.value as BuyerTimeline)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    {TIMELINE_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {TIMELINE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="buyer-crm" className="block text-xs font-medium text-slate-700 mb-1">
                    CRM Sync Status
                  </label>
                  <select
                    id="buyer-crm"
                    value={bCrmSync}
                    onChange={(e) => setBCrmSync(e.target.value as CrmSyncStatus)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                  >
                    <option value="washbizhub_only">WashBizHub Only</option>
                    <option value="pushed_to_gse">Pushed to GSE CRM</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="buyer-gse-id" className="block text-xs font-medium text-slate-700 mb-1">
                    GSE CRM ID (optional)
                  </label>
                  <input
                    id="buyer-gse-id"
                    type="text"
                    maxLength={64}
                    value={bGseId}
                    onChange={(e) => setBGseId(e.target.value)}
                    placeholder="GSE-B-914"
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-700 mb-1.5">
                  Preferred Store Archetypes
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['modernized_high_spin', 'Modernized High-Spin'],
                      ['zombie_mat', 'Zombie Mat'],
                      ['real_estate_included', 'Real Estate Included'],
                    ] as const
                  ).map(([val, label]) => {
                    const active = bArchetypes.includes(val);
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => toggleBuyerArchetype(val)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                          active
                            ? 'bg-[#0A1628] text-white border-[#0A1628]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-700 mb-1.5">
                  Advisory / Support Interests
                </div>
                <div className="flex flex-wrap gap-2">
                  {SERVICE_OPTIONS.map((interest) => {
                    const active = bInterests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() => toggleBuyerInterest(interest)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border ${
                          active
                            ? 'bg-[#C8A661] text-[#0A1628] border-[#C8A661]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {SERVICE_INTEREST_LABELS[interest]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="buyer-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes (optional)
                </label>
                <textarea
                  id="buyer-notes"
                  rows={2}
                  maxLength={2000}
                  value={bNotes}
                  onChange={(e) => setBNotes(e.target.value)}
                  placeholder="POF statement on file, prefers 3,000+ sq ft attended stores..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModal('none')}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Buyer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1-Click Anonymized Blind Teaser PDF Modal */}
      <BlindTeaserPdfModal
        deal={blindTeaserDeal}
        onClose={() => setBlindTeaserDeal(null)}
      />

      {/* Email & Custom Webhook Routing Modal */}
      <WebhookSettingsModal
        open={webhookModalOpen}
        onClose={() => setWebhookModalOpen(false)}
      />

      {/* Launch-Readiness System Health & Integrations (Admin Only) */}
      <SystemHealthCard />
    </div>
  );
}
