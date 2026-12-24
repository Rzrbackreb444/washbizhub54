import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  Eye,
  Landmark,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
  WORKSPACE_SCOPE,
} from '../../lib/firebase';
import { useActiveDeal } from '../../context/ActiveDealContext';
import {
  buildValuationCalculatorUrlForLead,
  collectFundingPartnerTags,
  computeFundingLeadsKpis,
  filterFundingLeads,
  FUNDING_CREDIT_TIERS,
  FUNDING_INQUIRY_STATUS_LABELS,
  FUNDING_INQUIRY_STATUSES,
  FUNDING_PURPOSES,
  fundingInquiryStatusUpdateSchema,
  joinFundingInquiriesWithEmailLogs,
  normalizeFundingInquiryStatus,
  type FundingCreditTier,
  type FundingEmailLogSummary,
  type FundingInquiryRecord,
  type FundingInquiryStatus,
  type FundingLeadWithEmails,
  type FundingPurpose,
} from '../../../shared/schemas/fundingInquiry';
import { InstitutionalEmptyState, TableSkeleton } from '../InstitutionalStates';

export interface FundingLeadsCrmTabProps {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  onNavigate: (path: string) => void;
}

const KNOWN_FUNDING_PARTNERS: readonly string[] = [
  'South End Capital',
  'MyPartner / ROK Financial',
  'Preferred Funding Group',
  'David Allen Capital (DAC)',
  'Commercial Equipment Financing',
  'Advance Funds Network',
  'General Lender Match',
];

function formatUsd(amount: number | undefined | null): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

function buildLeadMailtoHref(lead: FundingLeadWithEmails): string {
  const subject = `WashBizHub / Grand Stage Exits Funding Follow-Up — ${lead.partnerTag} (${lead.id})`;
  const bodyLines = [
    `Hi ${lead.name},`,
    '',
    `Following up on your ${lead.purpose} funding request (${formatUsd(lead.targetAmount)}) via WashBizHub (${lead.partnerTag}).`,
    lead.propertyLabel ? `Subject Property: ${lead.propertyLabel}` : '',
    '',
    'Best regards,',
    'Nicholas Kremers',
    'Grand Stage Exits · WashBizHub',
  ].filter(Boolean);
  return `mailto:${encodeURIComponent(lead.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
}

function formatRelativeDate(iso?: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  const diffMs = Date.now() - ts;
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimestampShort(iso?: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function statusSelectTone(status: FundingInquiryStatus): string {
  switch (status) {
    case 'new':
      return 'border-[#C8A661]/50 bg-[#C8A661]/15 text-[#E8CB8B]';
    case 'contacted':
      return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
    case 'submitted':
      return 'border-amber-400/50 bg-amber-500/15 text-amber-300';
    case 'funded':
      return 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300';
    case 'closed':
      return 'border-slate-700 bg-slate-800/80 text-slate-300';
  }
}

function parseFundingInquiryDoc(
  docId: string,
  data: Record<string, unknown>
): FundingInquiryRecord {
  const rawPurpose = typeof data.purpose === 'string' ? data.purpose : 'Acquisition';
  const purpose: FundingPurpose = (FUNDING_PURPOSES as readonly string[]).includes(rawPurpose)
    ? (rawPurpose as FundingPurpose)
    : 'Acquisition';

  const rawTier = typeof data.creditTier === 'string' ? data.creditTier : '680-719 (Good)';
  const creditTier: FundingCreditTier = (FUNDING_CREDIT_TIERS as readonly string[]).includes(rawTier)
    ? (rawTier as FundingCreditTier)
    : '680-719 (Good)';

  const targetAmount =
    typeof data.targetAmount === 'number' && Number.isFinite(data.targetAmount)
      ? data.targetAmount
      : Number(data.targetAmount ?? 0) || 0;

  const activeAskingPrice =
    typeof data.activeAskingPrice === 'number' && Number.isFinite(data.activeAskingPrice)
      ? data.activeAskingPrice
      : undefined;
  const activeMaxSbaLoan =
    typeof data.activeMaxSbaLoan === 'number' && Number.isFinite(data.activeMaxSbaLoan)
      ? data.activeMaxSbaLoan
      : undefined;
  const activeRetoolCapex =
    typeof data.activeRetoolCapex === 'number' && Number.isFinite(data.activeRetoolCapex)
      ? data.activeRetoolCapex
      : undefined;

  return {
    id: typeof data.id === 'string' && data.id.trim() ? data.id : docId,
    partnerTag:
      typeof data.partnerTag === 'string' && data.partnerTag.trim()
        ? data.partnerTag.trim()
        : 'General Lender Match',
    name: typeof data.name === 'string' ? data.name : 'Unknown Applicant',
    email: typeof data.email === 'string' ? data.email : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    targetAmount,
    purpose,
    creditTier,
    notes: typeof data.notes === 'string' ? data.notes : '',
    propertyLabel: typeof data.propertyLabel === 'string' ? data.propertyLabel : '',
    activeAskingPrice,
    activeMaxSbaLoan,
    activeRetoolCapex,
    source: 'funding_hub',
    status: normalizeFundingInquiryStatus(data.status),
    createdAtIso: timestampToIso(data.createdAt),
    updatedAtIso: data.updatedAt ? timestampToIso(data.updatedAt) : undefined,
  };
}

function parseEmailLogDoc(
  docId: string,
  data: Record<string, unknown>
): FundingEmailLogSummary {
  const rawStatus = typeof data.status === 'string' ? data.status : 'queued';
  const status: 'sent' | 'failed' | 'queued' =
    rawStatus === 'sent' || rawStatus === 'failed' ? rawStatus : 'queued';

  return {
    id: typeof data.id === 'string' && data.id.trim() ? data.id : docId,
    inquiryId:
      typeof data.inquiryId === 'string' && data.inquiryId.trim()
        ? data.inquiryId.trim()
        : undefined,
    templateKey: typeof data.templateKey === 'string' ? data.templateKey : '',
    to: typeof data.to === 'string' ? data.to : '',
    subject: typeof data.subject === 'string' ? data.subject : '',
    status,
    provider: typeof data.provider === 'string' ? data.provider : 'resend',
    providerMessageId:
      typeof data.providerMessageId === 'string' ? data.providerMessageId : '',
    errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage : '',
    metadataSummary: typeof data.metadataSummary === 'string' ? data.metadataSummary : '',
    createdAtIso: timestampToIso(data.createdAt),
  };
}

export default function FundingLeadsCrmTab({
  user,
  authReady,
  isAdmin,
  onNavigate,
}: FundingLeadsCrmTabProps) {
  const { updateSimProInput } = useActiveDeal();

  const [inquiries, setInquiries] = useState<FundingInquiryRecord[]>([]);
  const [emailLogs, setEmailLogs] = useState<FundingEmailLogSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filter toolbar state
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<FundingInquiryStatus | ''>('');
  const [partnerFilter, setPartnerFilter] = useState<string>('');

  // Inline update & inspector drawer state
  const [pendingStatusIds, setPendingStatusIds] = useState<Record<string, boolean>>({});
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  const canQueryFirestore = Boolean(authReady && user && isAdmin);

  useEffect(() => {
    if (!authReady) return;
    if (!user || !isAdmin) {
      setLoading(false);
      setInquiries([]);
      setEmailLogs([]);
      return;
    }

    setLoading(true);
    setError(null);

    let inquiriesLoaded = false;
    let emailsLoaded = false;
    const finishInitialLoad = () => {
      if (inquiriesLoaded && emailsLoaded) {
        setLoading(false);
      }
    };

    const inquiriesQuery = query(
      collection(db, 'fundingInquiries'),
      where('workspaceScope', '==', WORKSPACE_SCOPE),
      limit(250)
    );
    const emailsQuery = query(
      collection(db, 'email_logs'),
      where('workspaceScope', '==', WORKSPACE_SCOPE),
      limit(400)
    );

    const unsubInquiries = onSnapshot(
      inquiriesQuery,
      (snapshot) => {
        const list = snapshot.docs.map((snap) =>
          parseFundingInquiryDoc(snap.id, snap.data() as Record<string, unknown>)
        );
        setInquiries(list);
        inquiriesLoaded = true;
        finishInitialLoad();
      },
      (err) => {
        inquiriesLoaded = true;
        finishInitialLoad();
        setError('Unable to read funding inquiries from Firestore. Check your admin session.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'fundingInquiries');
        } catch {
          // Handled via inline alert state
        }
      }
    );

    const unsubEmails = onSnapshot(
      emailsQuery,
      (snapshot) => {
        const logs = snapshot.docs.map((snap) =>
          parseEmailLogDoc(snap.id, snap.data() as Record<string, unknown>)
        );
        setEmailLogs(logs);
        emailsLoaded = true;
        finishInitialLoad();
      },
      (err) => {
        emailsLoaded = true;
        finishInitialLoad();
        try {
          handleFirestoreError(err, OperationType.LIST, 'email_logs');
        } catch {
          // Non-fatal: inquiries remain usable even if email_logs snapshot fails
        }
      }
    );

    return () => {
      unsubInquiries();
      unsubEmails();
    };
  }, [authReady, user, isAdmin]);

  const handleManualRefresh = useCallback(async () => {
    if (!canQueryFirestore) return;
    setRefreshing(true);
    setError(null);
    try {
      const [inqSnap, emailSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'fundingInquiries'),
            where('workspaceScope', '==', WORKSPACE_SCOPE),
            limit(250)
          )
        ),
        getDocs(
          query(
            collection(db, 'email_logs'),
            where('workspaceScope', '==', WORKSPACE_SCOPE),
            limit(400)
          )
        ),
      ]);
      setInquiries(
        inqSnap.docs.map((snap) =>
          parseFundingInquiryDoc(snap.id, snap.data() as Record<string, unknown>)
        )
      );
      setEmailLogs(
        emailSnap.docs.map((snap) =>
          parseEmailLogDoc(snap.id, snap.data() as Record<string, unknown>)
        )
      );
      setNotice('Refreshed funding inquiries and linked email delivery logs.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to refresh funding inquiries from Firestore.'
      );
    } finally {
      setRefreshing(false);
    }
  }, [canQueryFirestore]);

  const joinedLeads = useMemo<FundingLeadWithEmails[]>(
    () => joinFundingInquiriesWithEmailLogs(inquiries, emailLogs),
    [inquiries, emailLogs]
  );

  const partnerOptions = useMemo(() => {
    const liveTags = collectFundingPartnerTags(joinedLeads);
    const merged = new Set<string>([...liveTags, ...KNOWN_FUNDING_PARTNERS]);
    return Array.from(merged).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [joinedLeads]);

  const filteredLeads = useMemo(
    () =>
      filterFundingLeads(joinedLeads, {
        status: statusFilter,
        partnerTag: partnerFilter,
        search,
      }),
    [joinedLeads, statusFilter, partnerFilter, search]
  );

  const kpis = useMemo(() => computeFundingLeadsKpis(joinedLeads), [joinedLeads]);

  const activeLead = useMemo(
    () => joinedLeads.find((item) => item.id === selectedLeadId) ?? null,
    [joinedLeads, selectedLeadId]
  );

  const hasActiveFilters = Boolean(search.trim() || statusFilter || partnerFilter);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setPartnerFilter('');
  };

  const handleStatusChange = async (
    lead: FundingLeadWithEmails,
    nextStatusRaw: string
  ) => {
    const parsed = fundingInquiryStatusUpdateSchema.safeParse({
      inquiryId: lead.id,
      status: nextStatusRaw,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Invalid funding lead status.');
      return;
    }

    const { inquiryId, status: validatedStatus } = parsed.data;
    if (lead.status === validatedStatus) return;

    const previousSnapshot = inquiries;
    setError(null);
    setNotice(null);

    // Optimistic state update
    setInquiries((prev) =>
      prev.map((item) =>
        item.id === inquiryId
          ? { ...item, status: validatedStatus, updatedAtIso: new Date().toISOString() }
          : item
      )
    );
    setPendingStatusIds((prev) => ({ ...prev, [inquiryId]: true }));

    try {
      await updateDoc(doc(db, 'fundingInquiries', inquiryId), {
        status: validatedStatus,
        updatedAt: serverTimestamp(),
      });
      setNotice(
        `Updated ${lead.name} (${lead.partnerTag}) to "${FUNDING_INQUIRY_STATUS_LABELS[validatedStatus]}".`
      );
    } catch (err) {
      setInquiries(previousSnapshot);
      setError(
        'Could not persist status update to Firestore. Changes were reverted.'
      );
      try {
        handleFirestoreError(err, OperationType.UPDATE, `fundingInquiries/${inquiryId}`);
      } catch {
        // Error surfaced in banner
      }
    } finally {
      setPendingStatusIds((prev) => {
        const next = { ...prev };
        delete next[inquiryId];
        return next;
      });
    }
  };

  const handleOpenInValuationCalculator = (lead: FundingLeadWithEmails) => {
    const propertyLabel =
      lead.propertyLabel.trim() ||
      `${lead.name.trim()} — ${lead.partnerTag.trim()} (${lead.purpose})`;

    const askingPrice =
      typeof lead.activeAskingPrice === 'number' && lead.activeAskingPrice >= 25_000
        ? Math.round(lead.activeAskingPrice)
        : lead.purpose === 'Acquisition' && lead.targetAmount >= 25_000
          ? Math.round(lead.targetAmount / 0.85)
          : lead.targetAmount >= 25_000
            ? Math.round(lead.targetAmount)
            : undefined;

    const isRetoolOrEquip = lead.purpose === 'Retool' || lead.purpose === 'Equipment';
    const retoolCapex =
      typeof lead.activeRetoolCapex === 'number' && lead.activeRetoolCapex > 0
        ? Math.round(lead.activeRetoolCapex)
        : isRetoolOrEquip && lead.targetAmount > 0
          ? Math.round(lead.targetAmount)
          : undefined;

    updateSimProInput({
      propertyLabel: propertyLabel.slice(0, 140),
      ...(askingPrice !== undefined ? { askingPrice } : {}),
      ...(isRetoolOrEquip ? { retoolEnabled: true } : {}),
      ...(retoolCapex !== undefined ? { retoolCapex } : {}),
    });

    onNavigate(buildValuationCalculatorUrlForLead(lead));
  };

  return (
    <div
      data-testid="funding-leads-crm-tab"
      className="space-y-6 rounded-xl bg-[#090F1B] border border-slate-800 p-4 sm:p-6 text-slate-100"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#C8A661]">
            <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Commercial Financing Desk</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Funding Leads CRM
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Track live lender inquiries joined with email delivery logs, update underwriting status inline, and launch any synced deal into the Valuation Calculator.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={loading || refreshing || !canQueryFirestore}
            data-testid="funding-leads-refresh-btn"
            aria-label="Refresh funding leads"
            className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-700 bg-slate-900 text-slate-200 text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#C8A661] ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/funding')}
            className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#D5B574] text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
            <span>View Public Funding Hub</span>
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 px-4 py-3 rounded-lg border border-red-500/40 bg-red-950/50 text-xs text-red-200"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="text-red-300 hover:text-white p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 text-xs text-emerald-200"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="text-emerald-300 hover:text-white p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Auth Gate Notice when Google Admin Firebase Auth is not active */}
      {authReady && (!user || !isAdmin) ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-amber-200">
            Google Admin Sign-In Required for Live Funding Inquiries
          </p>
          <p className="text-xs text-slate-300 max-w-lg mx-auto">
            Firestore security rules restrict funding inquiry records and linked email delivery logs to verified Google Admin accounts. Sign in with your Google Admin account in the sidebar to inspect and update leads.
          </p>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <section
            aria-label="Funding Leads KPI Summary"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
          >
            <div
              data-testid="funding-kpi-total"
              className="rounded-lg bg-[#0F172A] border border-slate-800 p-4"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Total Funding Leads</span>
                <Landmark className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-white">
                {kpis.totalLeads}
              </div>
              <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                {kpis.activePipelineCount} active · {filteredLeads.length} shown
              </div>
            </div>

            <div
              data-testid="funding-kpi-requested"
              className="rounded-lg bg-[#0F172A] border border-slate-800 p-4"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Requested Capital</span>
                <Wallet className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#E8CB8B]">
                {formatUsd(kpis.totalRequestedVolume)}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Combined SBA, retool &amp; equipment volume
              </div>
            </div>

            <div
              data-testid="funding-kpi-funded"
              className="rounded-lg bg-[#0F172A] border border-slate-800 p-4"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Funded Deals</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-400">
                {formatUsd(kpis.fundedVolume)}
              </div>
              <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                {kpis.fundedCount} closed-funded transaction{kpis.fundedCount === 1 ? '' : 's'}
              </div>
            </div>

            <div
              data-testid="funding-kpi-emails"
              className="rounded-lg bg-[#0F172A] border border-slate-800 p-4"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Routing Alerts Joined</span>
                <Mail className="w-4 h-4 text-sky-400" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-white">
                {kpis.emailsDeliveredCount}
              </div>
              <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                {kpis.emailsFailedCount > 0
                  ? `${kpis.emailsFailedCount} failed delivery alert${kpis.emailsFailedCount === 1 ? '' : 's'}`
                  : 'Matched by inquiryId in email_logs'}
              </div>
            </div>
          </section>

          {/* Search & Filter Toolbar */}
          <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-3.5 space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              {/* Search Bar */}
              <div className="relative lg:col-span-6">
                <Search
                  className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  data-testid="funding-leads-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search funding leads by name, email, phone, partner, property, or notes"
                  placeholder="Search borrower, email, partner, property address, or inquiry ID..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-md bg-[#090F1B] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              {/* Status Filter */}
              <div className="lg:col-span-3">
                <select
                  data-testid="funding-leads-status-filter"
                  aria-label="Filter funding leads by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as FundingInquiryStatus | '')}
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-[#090F1B] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  <option value="">All Statuses</option>
                  {FUNDING_INQUIRY_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {FUNDING_INQUIRY_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Partner Filter */}
              <div className="lg:col-span-3">
                <select
                  data-testid="funding-leads-partner-filter"
                  aria-label="Filter funding leads by partner"
                  value={partnerFilter}
                  onChange={(e) => setPartnerFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-[#090F1B] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  <option value="">All Partners</option>
                  {partnerOptions.map((partner) => (
                    <option key={partner} value={partner}>
                      {partner}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs text-slate-400">
                <span className="font-mono tabular-nums">
                  Showing <strong className="text-white">{filteredLeads.length}</strong> of{' '}
                  <strong className="text-white">{joinedLeads.length}</strong> funding leads
                </span>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[#C8A661] hover:text-[#E8CB8B] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset filters</span>
                </button>
              </div>
            )}
          </div>

          {/* Loading / Empty / Table Views */}
          {loading ? (
            <TableSkeleton
              tone="dark"
              caption="Loading funding inquiries and joining email delivery logs from Firestore..."
              whyNote="Fast lender routing with pre-underwritten SBA deal models converts financing inquiries into funded closings."
              rows={5}
              columns={[
                { label: 'Borrower & Deal', widthClass: 'w-40' },
                { label: 'Partner & Purpose', widthClass: 'w-32' },
                { label: 'Amount & Credit', widthClass: 'w-28' },
                { label: 'Email Alert Log', widthClass: 'w-28' },
                { label: 'Status', widthClass: 'w-24' },
                { label: 'Submitted', widthClass: 'w-20' },
                { label: 'Actions', align: 'right', widthClass: 'w-32' },
              ]}
            />
          ) : filteredLeads.length === 0 ? (
            <InstitutionalEmptyState
              tone="dark"
              schematic="buyers"
              eyebrow={joinedLeads.length === 0 ? 'Commercial Funding Pipeline' : 'Filtered View'}
              title={
                joinedLeads.length === 0
                  ? 'No commercial funding inquiries logged yet'
                  : 'No funding leads match your filters'
              }
              description={
                joinedLeads.length === 0
                  ? 'Every financing request submitted through /funding streams directly into this ledger with its partner tag, synced deal metrics, and linked email delivery record.'
                  : 'Try clearing the status or partner filter, or broaden your search query.'
              }
              primaryAction={
                hasActiveFilters
                  ? { label: 'Reset Filters', onClick: clearFilters }
                  : { label: 'Open /funding Hub', onClick: () => onNavigate('/funding') }
              }
            />
          ) : (
            <>
              {/* Desktop Data Table */}
              <div className="hidden md:block rounded-lg border border-slate-800 bg-[#0F172A] overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0B1220] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-4">Borrower &amp; Synced Deal</th>
                      <th className="py-3 px-4">Partner &amp; Purpose</th>
                      <th className="py-3 px-4 text-right">Amount &amp; Credit</th>
                      <th className="py-3 px-4">Email Alert Log</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Submitted</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-sm">
                    {filteredLeads.map((lead) => {
                      const isSaving = Boolean(pendingStatusIds[lead.id]);
                      const log = lead.latestEmailLog;
                      return (
                        <tr
                          key={lead.id}
                          data-testid={`funding-lead-row-${lead.id}`}
                          onClick={() => setSelectedLeadId(lead.id)}
                          className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-4 align-top">
                            <div className="font-semibold text-white">{lead.name}</div>
                            <div className="text-xs text-slate-400 mt-0.5 break-all">
                              <a
                                href={buildLeadMailtoHref(lead)}
                                onClick={(e) => e.stopPropagation()}
                                className="hover:text-[#E8CB8B] underline decoration-slate-600 hover:decoration-[#C8A661] underline-offset-2 transition-colors"
                              >
                                {lead.email}
                              </a>
                              {lead.phone ? ` · ${lead.phone}` : ''}
                            </div>
                            {lead.propertyLabel && (
                              <div className="mt-1 inline-flex items-center gap-1 text-xs text-[#E8CB8B] max-w-[260px]">
                                <Building2 className="w-3 h-3 shrink-0 text-[#C8A661]" aria-hidden="true" />
                                <span className="truncate">{lead.propertyLabel}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            <div className="text-xs font-semibold text-slate-100">
                              {lead.partnerTag}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {lead.purpose}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                              {lead.id}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="text-sm font-semibold text-[#E8CB8B]">
                              {formatUsd(lead.targetAmount)}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {lead.creditTier}
                            </div>
                            {typeof lead.activeAskingPrice === 'number' && lead.activeAskingPrice > 0 && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                Ask: {formatUsd(lead.activeAskingPrice)}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4 align-top">
                            {log ? (
                              <div className="space-y-0.5">
                                <div
                                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                    log.status === 'sent'
                                      ? 'text-emerald-300'
                                      : log.status === 'failed'
                                        ? 'text-red-300'
                                        : 'text-amber-300'
                                  }`}
                                >
                                  {log.status === 'sent' ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  ) : log.status === 'failed' ? (
                                    <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  )}
                                  <span>
                                    {log.status === 'sent'
                                      ? 'Alert Sent'
                                      : log.status === 'failed'
                                        ? 'Delivery Failed'
                                        : 'Queued'}
                                  </span>
                                  {lead.emailLogs.length > 1 && (
                                    <span className="font-mono text-[11px] text-slate-400">
                                      ({lead.emailLogs.length})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate max-w-[190px]">
                                  {log.to || 'Admin alert'}
                                </div>
                                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                  {formatTimestampShort(log.createdAtIso)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-500">No linked log</span>
                            )}
                          </td>

                          <td
                            className="py-3.5 px-4 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              data-testid={`funding-lead-status-${lead.id}`}
                              aria-label={`Status for ${lead.name}`}
                              value={lead.status}
                              disabled={isSaving}
                              onChange={(e) => void handleStatusChange(lead, e.target.value)}
                              className={`min-h-[34px] px-2.5 py-1 rounded-md border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#C8A661] cursor-pointer disabled:opacity-60 ${statusSelectTone(
                                lead.status
                              )}`}
                            >
                              {FUNDING_INQUIRY_STATUSES.map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  className="bg-[#0F172A] text-slate-100"
                                >
                                  {FUNDING_INQUIRY_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="py-3.5 px-4 align-top whitespace-nowrap">
                            <div className="text-xs text-slate-300 font-mono tabular-nums">
                              {formatRelativeDate(lead.createdAtIso)}
                            </div>
                            {lead.updatedAtIso && (
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                                Upd. {formatRelativeDate(lead.updatedAtIso)}
                              </div>
                            )}
                          </td>

                          <td
                            className="py-3.5 px-4 align-top text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <a
                                href={buildLeadMailtoHref(lead)}
                                data-testid={`funding-lead-mailto-${lead.id}`}
                                aria-label={`Email ${lead.name}`}
                                title={`Email ${lead.email}`}
                                className="min-h-[34px] p-2 rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:border-[#C8A661] hover:text-[#E8CB8B] inline-flex items-center justify-center transition-colors"
                              >
                                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                              <button
                                type="button"
                                data-testid={`funding-lead-open-calc-${lead.id}`}
                                onClick={() => handleOpenInValuationCalculator(lead)}
                                className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#C8A661] hover:bg-[#D5B574] text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                              >
                                <Calculator className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Valuation Calc</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedLeadId(lead.id)}
                                aria-label={`Inspect details for ${lead.name}`}
                                className="min-h-[34px] p-2 rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden space-y-3">
                {filteredLeads.map((lead) => {
                  const isSaving = Boolean(pendingStatusIds[lead.id]);
                  const log = lead.latestEmailLog;
                  return (
                    <article
                      key={lead.id}
                      className="rounded-lg border border-slate-800 bg-[#0F172A] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-white text-sm truncate">
                            {lead.name}
                          </h3>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400 break-all">
                            <Mail className="w-3 h-3 shrink-0 text-[#C8A661]" aria-hidden="true" />
                            <a
                              href={buildLeadMailtoHref(lead)}
                              className="text-slate-200 hover:text-[#E8CB8B] underline decoration-slate-600 underline-offset-2"
                            >
                              {lead.email}
                            </a>
                          </div>
                          {lead.phone && (
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400 font-mono">
                              <Phone className="w-3 h-3 shrink-0 text-slate-500" aria-hidden="true" />
                              <span>{lead.phone}</span>
                            </div>
                          )}
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-sm font-bold text-[#E8CB8B]">
                            {formatUsd(lead.targetAmount)}
                          </div>
                          <div className="text-[11px] text-slate-400">{lead.purpose}</div>
                        </div>
                      </div>

                      <div className="text-xs text-slate-300 border-y border-slate-800 py-2.5 space-y-1">
                        <div>
                          <span className="text-slate-500">Partner:</span>{' '}
                          <span className="font-medium text-white">{lead.partnerTag}</span> ·{' '}
                          <span className="text-slate-400">{lead.creditTier}</span>
                        </div>
                        {lead.propertyLabel && (
                          <div className="text-[#E8CB8B] truncate">{lead.propertyLabel}</div>
                        )}
                        <div className="text-slate-400">
                          Email log:{' '}
                          {log ? (
                            <span
                              className={
                                log.status === 'sent'
                                  ? 'text-emerald-300 font-medium'
                                  : log.status === 'failed'
                                    ? 'text-red-300 font-medium'
                                    : 'text-amber-300 font-medium'
                              }
                            >
                              {log.status} ({formatTimestampShort(log.createdAtIso)})
                            </span>
                          ) : (
                            'No linked log'
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label={`Status for ${lead.name}`}
                          value={lead.status}
                          disabled={isSaving}
                          onChange={(e) => void handleStatusChange(lead, e.target.value)}
                          className={`min-h-[38px] px-2.5 py-1.5 rounded-md border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#C8A661] ${statusSelectTone(
                            lead.status
                          )}`}
                        >
                          {FUNDING_INQUIRY_STATUSES.map((st) => (
                            <option key={st} value={st} className="bg-[#0F172A] text-slate-100">
                              {FUNDING_INQUIRY_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenInValuationCalculator(lead)}
                            className="min-h-[38px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#D5B574] text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Valuation Calc</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedLeadId(lead.id)}
                            className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-700 bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      {/* Slide-Over Funding Lead & Joined Email Logs Inspector */}
      {activeLead && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="funding-lead-drawer-title"
          data-testid="funding-lead-detail-drawer"
          onClick={() => setSelectedLeadId(null)}
        >
          <div
            className="w-full max-w-lg h-full bg-[#0F172A] border-l border-slate-800 text-slate-100 overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="min-w-0">
                <p className="text-xs font-mono text-slate-400">{activeLead.id}</p>
                <h2
                  id="funding-lead-drawer-title"
                  className="mt-1 text-lg font-bold text-white truncate"
                >
                  {activeLead.name}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {activeLead.partnerTag} · {activeLead.purpose} · Submitted{' '}
                  {formatTimestampShort(activeLead.createdAtIso)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLeadId(null)}
                aria-label="Close funding lead details"
                className="p-2 rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Status & Primary Calculator CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="space-y-1">
                <label
                  htmlFor="drawer-funding-status"
                  className="block text-xs font-medium text-slate-400"
                >
                  Pipeline Status
                </label>
                <select
                  id="drawer-funding-status"
                  value={activeLead.status}
                  disabled={Boolean(pendingStatusIds[activeLead.id])}
                  onChange={(e) => void handleStatusChange(activeLead, e.target.value)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#C8A661] cursor-pointer ${statusSelectTone(
                    activeLead.status
                  )}`}
                >
                  {FUNDING_INQUIRY_STATUSES.map((st) => (
                    <option key={st} value={st} className="bg-[#0F172A] text-slate-100">
                      {FUNDING_INQUIRY_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                data-testid="drawer-open-valuation-calculator"
                onClick={() => handleOpenInValuationCalculator(activeLead)}
                className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#D5B574] text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                <span>Open in Valuation Calculator</span>
              </button>
            </div>

            {/* Borrower & Synced Deal Specs */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-md border border-slate-800 bg-[#090F1B] p-3">
                <div className="text-slate-400">Target Funding</div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-[#E8CB8B]">
                  {formatUsd(activeLead.targetAmount)}
                </div>
              </div>
              <div className="rounded-md border border-slate-800 bg-[#090F1B] p-3">
                <div className="text-slate-400">Credit Tier</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {activeLead.creditTier}
                </div>
              </div>
              <div className="col-span-2 rounded-md border border-slate-800 bg-[#090F1B] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-slate-400">Contact</div>
                  <a
                    href={buildLeadMailtoHref(activeLead)}
                    data-testid="funding-lead-drawer-mailto"
                    className="inline-flex items-center gap-1 rounded border border-[#C8A661]/50 bg-[#C8A661]/10 px-2 py-0.5 text-[11px] font-semibold text-[#E8CB8B] hover:bg-[#C8A661]/20 transition-colors"
                  >
                    <Mail className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Email Applicant</span>
                  </a>
                </div>
                <div className="text-slate-100 break-all">
                  <a
                    href={buildLeadMailtoHref(activeLead)}
                    className="hover:text-[#E8CB8B] underline decoration-slate-600 hover:decoration-[#C8A661] underline-offset-2 transition-colors"
                  >
                    {activeLead.email}
                  </a>
                  {activeLead.phone ? ` · ${activeLead.phone}` : ''}
                </div>
                {activeLead.propertyLabel && (
                  <div className="pt-1 text-[#E8CB8B]">
                    Synced Property: {activeLead.propertyLabel}
                  </div>
                )}
                {(activeLead.activeAskingPrice ||
                  activeLead.activeMaxSbaLoan ||
                  activeLead.activeRetoolCapex) && (
                  <div className="pt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums text-[11px] text-slate-400">
                    {activeLead.activeAskingPrice ? (
                      <span>Asking: {formatUsd(activeLead.activeAskingPrice)}</span>
                    ) : null}
                    {activeLead.activeMaxSbaLoan ? (
                      <span>Max SBA: {formatUsd(activeLead.activeMaxSbaLoan)}</span>
                    ) : null}
                    {activeLead.activeRetoolCapex ? (
                      <span>Retool CapEx: {formatUsd(activeLead.activeRetoolCapex)}</span>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            {activeLead.notes && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-slate-300">Applicant Notes</h3>
                <p className="rounded-md border border-slate-800 bg-[#090F1B] p-3 text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {activeLead.notes}
                </p>
              </div>
            )}

            {/* Joined email_logs Audit Trail */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-300">
                  Linked Email Delivery Logs ({activeLead.emailLogs.length})
                </h3>
                <span className="text-[11px] font-mono text-slate-500">
                  Joined by inquiryId
                </span>
              </div>

              {activeLead.emailLogs.length === 0 ? (
                <div className="rounded-md border border-slate-800 bg-[#090F1B] p-4 text-xs text-slate-400">
                  No `email_logs` entries matched inquiry ID{' '}
                  <span className="font-mono text-slate-300">{activeLead.id}</span>.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeLead.emailLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-md border border-slate-800 bg-[#090F1B] p-3 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            log.status === 'sent'
                              ? 'text-emerald-300'
                              : log.status === 'failed'
                                ? 'text-red-300'
                                : 'text-amber-300'
                          }`}
                        >
                          {log.status === 'sent' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : log.status === 'failed' ? (
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {log.status === 'sent'
                              ? 'Sent via Resend'
                              : log.status === 'failed'
                                ? 'Delivery Failed'
                                : 'Queued'}
                          </span>
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {formatTimestampShort(log.createdAtIso)}
                        </span>
                      </div>
                      <div className="text-slate-200 font-medium">{log.subject}</div>
                      <div className="text-[11px] text-slate-400 break-all">
                        To: {log.to}
                        {log.providerMessageId ? ` · ID: ${log.providerMessageId}` : ''}
                      </div>
                      {log.errorMessage && (
                        <div className="text-[11px] text-red-300 pt-1">{log.errorMessage}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
