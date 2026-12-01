import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  BUYER_CRM_STAGES,
  BUYER_FINANCING_TYPES,
  computeBuyerCrmKpis,
  filterBuyerLeads,
  formatBuyerExportFilename,
  type BuyerCrmStage,
  type BuyerFinancingType,
  type BuyerLead,
  type CreateBuyerLeadInput,
} from '../../../shared/schemas/buyerLead';
import BuyerFormDrawer from './BuyerFormDrawer';
import { InstitutionalEmptyState, TableSkeleton } from '../InstitutionalStates';

export interface BuyersCrmTabProps {
  getIdToken?: () => Promise<string | null>;
}

const MIN_CAPITAL_OPTIONS: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'Any Liquid Capital', value: '' },
  { label: '$50k+ Liquid', value: '50000' },
  { label: '$100k+ Liquid', value: '100000' },
  { label: '$150k+ Liquid', value: '150000' },
  { label: '$250k+ Liquid', value: '250000' },
  { label: '$500k+ Liquid', value: '500000' },
];

function formatUsd(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatBudgetRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return 'Not specified';
  if (min !== null && max !== null) {
    if (min === max) return formatUsd(min);
    return `${formatUsd(min)} – ${formatUsd(max)}`;
  }
  if (min !== null) return `${formatUsd(min)}+`;
  return `Up to ${formatUsd(max)}`;
}

function formatRelativeDate(iso: string): string {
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

function stageBadgeTone(stage: BuyerCrmStage): string {
  switch (stage) {
    case 'New':
      return 'border-[#C8A661]/50 bg-[#C8A661]/15 text-[#E8CB8B]';
    case 'Contacted':
      return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
    case 'NDA Signed':
      return 'border-indigo-400/40 bg-indigo-500/15 text-indigo-300';
    case 'Pre-Qualified':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
    case 'Touring':
      return 'border-teal-400/40 bg-teal-500/15 text-teal-300';
    case 'Under LOI':
      return 'border-amber-400/50 bg-amber-500/15 text-amber-300';
    case 'Closed':
      return 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200';
    case 'Archived':
      return 'border-slate-700 bg-slate-800/80 text-slate-400';
  }
}

export default function BuyersCrmTab({ getIdToken }: BuyersCrmTabProps) {
  const [buyers, setBuyers] = useState<BuyerLead[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filter toolbar state
  const [search, setSearch] = useState<string>('');
  const [stageFilter, setStageFilter] = useState<BuyerCrmStage | ''>('');
  const [financingFilter, setFinancingFilter] = useState<BuyerFinancingType | ''>('');
  const [minCapitalFilter, setMinCapitalFilter] = useState<string>('');
  const [preApprovedOnly, setPreApprovedOnly] = useState<boolean>(false);

  // Drawer & Delete modal state
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [activeBuyer, setActiveBuyer] = useState<BuyerLead | null>(null);
  const [savingDrawer, setSavingDrawer] = useState<boolean>(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const [pendingStageIds, setPendingStageIds] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<BuyerLead | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [exportingCsv, setExportingCsv] = useState<boolean>(false);

  const fetchAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = getIdToken ? await getIdToken() : null;
    if (!token) {
      throw new Error('Admin session expired. Sign in again to access Buyers CRM.');
    }
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }, [getIdToken]);

  const loadBuyers = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const headers = await fetchAuthHeaders();
        const resp = await fetch('/api/broker/buyers', {
          method: 'GET',
          headers: { Authorization: headers.Authorization },
        });
        const body = (await resp.json().catch(() => ({}))) as {
          buyers?: BuyerLead[];
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(body.error || `Failed to load buyers (HTTP ${resp.status}).`);
        }
        setBuyers(Array.isArray(body.buyers) ? body.buyers : []);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load prospective buyers.';
        setError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchAuthHeaders]
  );

  useEffect(() => {
    void loadBuyers();
  }, [loadBuyers]);

  const filteredBuyers = useMemo(
    () =>
      filterBuyerLeads(buyers, {
        search: search.trim() || undefined,
        stage: stageFilter || undefined,
        financingType: financingFilter || undefined,
        minCapital: minCapitalFilter ? Number(minCapitalFilter) : undefined,
        preApproved: preApprovedOnly ? true : undefined,
      }),
    [buyers, search, stageFilter, financingFilter, minCapitalFilter, preApprovedOnly]
  );

  const kpis = useMemo(() => computeBuyerCrmKpis(buyers), [buyers]);

  const hasActiveFilters = Boolean(
    search.trim() || stageFilter || financingFilter || minCapitalFilter || preApprovedOnly
  );

  const clearFilters = () => {
    setSearch('');
    setStageFilter('');
    setFinancingFilter('');
    setMinCapitalFilter('');
    setPreApprovedOnly(false);
  };

  const openCreateDrawer = () => {
    setDrawerMode('create');
    setActiveBuyer(null);
    setDrawerError(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (buyer: BuyerLead) => {
    setDrawerMode('edit');
    setActiveBuyer(buyer);
    setDrawerError(null);
    setDrawerOpen(true);
  };

  const handleDrawerSubmit = async (payload: CreateBuyerLeadInput) => {
    setSavingDrawer(true);
    setDrawerError(null);
    setNotice(null);

    try {
      const headers = await fetchAuthHeaders();
      if (drawerMode === 'create') {
        const resp = await fetch('/api/broker/buyers', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        const body = (await resp.json().catch(() => ({}))) as {
          buyer?: BuyerLead;
          error?: string;
        };
        if (!resp.ok || !body.buyer) {
          throw new Error(body.error || `Failed to add buyer (HTTP ${resp.status}).`);
        }
        setBuyers((prev) => [body.buyer!, ...prev]);
        setNotice(`Added prospective buyer ${body.buyer.fullName} to CRM.`);
        setDrawerOpen(false);
      } else if (activeBuyer) {
        const resp = await fetch(`/api/broker/buyers/${encodeURIComponent(activeBuyer.id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(payload),
        });
        const body = (await resp.json().catch(() => ({}))) as {
          buyer?: BuyerLead;
          error?: string;
        };
        if (!resp.ok || !body.buyer) {
          throw new Error(body.error || `Failed to update buyer (HTTP ${resp.status}).`);
        }
        setBuyers((prev) =>
          prev.map((item) => (item.id === body.buyer!.id ? body.buyer! : item))
        );
        setNotice(`Updated buyer profile for ${body.buyer.fullName}.`);
        setDrawerOpen(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save buyer changes.';
      setDrawerError(msg);
    } finally {
      setSavingDrawer(false);
    }
  };

  const handleInlineStageChange = async (buyer: BuyerLead, nextStage: BuyerCrmStage) => {
    if (buyer.stage === nextStage) return;
    const previousSnapshot = buyers;

    // Optimistic UI update
    setBuyers((prev) =>
      prev.map((item) =>
        item.id === buyer.id
          ? { ...item, stage: nextStage, updatedAt: new Date().toISOString() }
          : item
      )
    );
    setPendingStageIds((prev) => ({ ...prev, [buyer.id]: true }));
    setError(null);

    try {
      const headers = await fetchAuthHeaders();
      const resp = await fetch(`/api/broker/buyers/${encodeURIComponent(buyer.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ stage: nextStage }),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        buyer?: BuyerLead;
        error?: string;
      };
      if (!resp.ok || !body.buyer) {
        throw new Error(body.error || `Stage update failed (HTTP ${resp.status}).`);
      }
      setBuyers((prev) =>
        prev.map((item) => (item.id === body.buyer!.id ? body.buyer! : item))
      );
      setNotice(`Moved ${buyer.fullName} to "${nextStage}".`);
    } catch (err) {
      // Rollback on failure
      setBuyers(previousSnapshot);
      const msg =
        err instanceof Error ? err.message : 'Failed to update stage. Changes reverted.';
      setError(msg);
    } finally {
      setPendingStageIds((prev) => {
        const next = { ...prev };
        delete next[buyer.id];
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setNotice(null);

    try {
      const headers = await fetchAuthHeaders();
      const resp = await fetch(`/api/broker/buyers/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers: { Authorization: headers.Authorization },
      });
      const body = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!resp.ok) {
        throw new Error(body.error || `Failed to delete buyer (HTTP ${resp.status}).`);
      }
      setBuyers((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setNotice(`Permanently removed ${deleteTarget.fullName} from Buyers CRM.`);
      setDeleteTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete buyer record.';
      setError(msg);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setError(null);
    try {
      const headers = await fetchAuthHeaders();
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (stageFilter) params.set('stage', stageFilter);
      if (financingFilter) params.set('financingType', financingFilter);
      if (minCapitalFilter) params.set('minCapital', minCapitalFilter);
      if (preApprovedOnly) params.set('preApproved', 'true');

      const qs = params.toString();
      const resp = await fetch(`/api/broker/buyers/export${qs ? `?${qs}` : ''}`, {
        method: 'GET',
        headers: { Authorization: headers.Authorization },
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `CSV export failed (HTTP ${resp.status}).`);
      }

      const csvBlob = await resp.blob();
      const url = URL.createObjectURL(csvBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = formatBuyerExportFilename(new Date());
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(
        `Exported ${filteredBuyers.length} prospective buyer${
          filteredBuyers.length === 1 ? '' : 's'
        } to CSV.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export buyers CSV.';
      setError(msg);
    } finally {
      setExportingCsv(false);
    }
  };

  return (
    <div
      data-testid="buyers-crm-tab"
      className="space-y-6 rounded-xl bg-[#090F1B] border border-slate-800 p-4 sm:p-6 text-slate-100"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Brokerage Acquisition Pipeline</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Prospective Buyers CRM
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage verified acquisition mandates, track SBA pre-approvals, update stages inline, and export filtered buyer sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadBuyers({ silent: true })}
            disabled={loading || refreshing}
            aria-label="Refresh buyers list"
            className="min-h-[40px] px-3 py-2 rounded-md border border-slate-700 bg-slate-900 text-slate-200 text-xs font-medium hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-slate-400 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={exportingCsv || loading}
            data-testid="buyers-crm-export-csv"
            className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-700 bg-slate-900 text-slate-100 text-sm font-medium hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
            <span>{exportingCsv ? 'Exporting...' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            onClick={openCreateDrawer}
            data-testid="buyers-crm-add-button"
            className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#D5B574] text-[#0A1628] text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Buyer</span>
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
            className="text-red-300 hover:text-white p-0.5"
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
            className="text-emerald-300 hover:text-white p-0.5"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Top KPI Strip (4 compact dark-industrial cards) */}
      <section
        aria-label="Prospective Buyers KPI Summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
      >
        <div
          data-testid="kpi-total-buyers"
          className="rounded-lg bg-[#0F172A] border border-slate-800 p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Total Buyers</span>
            <Users className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-white">
            {kpis.totalBuyers}
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {filteredBuyers.length} shown in current view
          </div>
        </div>

        <div
          data-testid="kpi-liquid-capital"
          className="rounded-lg bg-[#0F172A] border border-slate-800 p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Stated Liquid Capital</span>
            <Wallet className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#E8CB8B]">
            {formatUsd(kpis.totalLiquidCapital)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Combined deployable equity across roster
          </div>
        </div>

        <div
          data-testid="kpi-prequal-nda"
          className="rounded-lg bg-[#0F172A] border border-slate-800 p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Pre-Qualified / NDA Signed</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-400">
            {kpis.preQualifiedOrNdaCount}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Ready for confidential CIM & LOI review
          </div>
        </div>

        <div
          data-testid="kpi-new-7d"
          className="rounded-lg bg-[#0F172A] border border-slate-800 p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>New Leads (Last 7 Days)</span>
            <Plus className="w-4 h-4 text-sky-400" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-white">
            {kpis.newLeadsLast7Days}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Intake + manual broker additions
          </div>
        </div>
      </section>

      {/* Search & Filter Toolbar */}
      <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-3.5 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          {/* Live search */}
          <div className="relative lg:col-span-4">
            <Search
              className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search buyers by name, email, phone, location, or notes"
              placeholder="Search name, email, phone, state, notes..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-md bg-[#090F1B] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          </div>

          {/* Stage filter */}
          <div className="lg:col-span-2">
            <select
              aria-label="Filter by stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as BuyerCrmStage | '')}
              className="w-full min-h-[40px] px-3 py-2 rounded-md bg-[#090F1B] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            >
              <option value="">All Stages</option>
              {BUYER_CRM_STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* Financing filter */}
          <div className="lg:col-span-2">
            <select
              aria-label="Filter by financing type"
              value={financingFilter}
              onChange={(e) => setFinancingFilter(e.target.value as BuyerFinancingType | '')}
              className="w-full min-h-[40px] px-3 py-2 rounded-md bg-[#090F1B] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            >
              <option value="">All Financing</option>
              {BUYER_FINANCING_TYPES.map((ft) => (
                <option key={ft} value={ft}>
                  {ft}
                </option>
              ))}
            </select>
          </div>

          {/* Min Liquid Capital */}
          <div className="lg:col-span-2">
            <select
              aria-label="Filter by minimum liquid capital"
              value={minCapitalFilter}
              onChange={(e) => setMinCapitalFilter(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-md bg-[#090F1B] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            >
              {MIN_CAPITAL_OPTIONS.map((opt) => (
                <option key={opt.value || 'any'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Pre-Approved Only Toggle */}
          <div className="lg:col-span-2 flex items-center">
            <button
              type="button"
              role="switch"
              aria-checked={preApprovedOnly}
              onClick={() => setPreApprovedOnly((v) => !v)}
              className={`w-full min-h-[40px] px-3 py-2 rounded-md border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                preApprovedOnly
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-[#090F1B] text-slate-300 hover:bg-slate-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Pre-Approved Only</span>
            </button>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs text-slate-400">
            <span>
              Showing <strong className="text-white font-mono">{filteredBuyers.length}</strong> of{' '}
              <strong className="text-white font-mono">{buyers.length}</strong> buyers
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="text-[#C8A661] hover:text-[#E8CB8B] font-medium inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          </div>
        )}
      </div>

      {/* Loading / Empty / Responsive Data Views */}
      {loading ? (
        <TableSkeleton
          tone="dark"
          caption="Synchronizing prospective buyer pipeline from Firestore..."
          whyNote="Pre-vetted buyers with verified liquid capital and SBA pre-approval compress closing timelines and protect full asking price."
          rows={5}
          columns={[
            { label: 'Buyer & Contact', widthClass: 'w-36' },
            { label: 'Target Market', widthClass: 'w-28' },
            { label: 'Budget & Liquid', widthClass: 'w-28' },
            { label: 'Financing', widthClass: 'w-24' },
            { label: 'Stage', widthClass: 'w-20' },
            { label: 'Updated', widthClass: 'w-20' },
            { label: 'Actions', align: 'right', widthClass: 'w-16' },
          ]}
        />
      ) : filteredBuyers.length === 0 ? (
        <InstitutionalEmptyState
          tone="dark"
          schematic="buyers"
          eyebrow={buyers.length === 0 ? 'Buyer Pipeline' : 'Filtered View'}
          title={
            buyers.length === 0
              ? 'Build a verified, SBA-ready buyer bench before you list'
              : 'No buyers match your current filters'
          }
          description={
            buyers.length === 0
              ? 'Every store is potentially for sale—submissions from /buy-a-laundromat stream directly here with liquid capital, target geography, and SBA pre-approval flags.'
              : 'Try broadening your financing or stage filters, or clear the search term to view all buyers.'
          }
          framework={
            buyers.length === 0
              ? {
                  what: 'Captures buyer liquidity, max purchase budget, financing readiness, and target metros in one CRM ledger.',
                  why: 'Competing SBA-qualified buyers prevent last-minute price retrades—protecting $25k–$100k+ of seller equity at closing.',
                  where: 'Populates automatically from /buy-a-laundromat intake or manual broker entry.',
                  how: 'Add your first buyer manually below or share your intake link to auto-match against active seller listings.',
                }
              : undefined
          }
          primaryAction={
            hasActiveFilters
              ? { label: 'Reset Filters', onClick: clearFilters }
              : { label: 'Add First Buyer', onClick: openCreateDrawer }
          }
        />
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden md:block rounded-lg border border-slate-800 bg-[#0F172A] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B1220] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Buyer & Contact</th>
                  <th className="py-3 px-4">Target Market</th>
                  <th className="py-3 px-4">Budget & Liquid</th>
                  <th className="py-3 px-4">Financing</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4">Updated</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {filteredBuyers.map((buyer) => {
                  const isStageSaving = Boolean(pendingStageIds[buyer.id]);
                  return (
                    <tr
                      key={buyer.id}
                      onClick={() => openEditDrawer(buyer)}
                      className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-semibold text-white">{buyer.fullName}</div>
                        <div className="text-xs text-slate-400 mt-0.5 break-all">
                          {buyer.email}
                        </div>
                        {buyer.phone && (
                          <div className="text-xs text-slate-500 font-mono mt-0.5">
                            {buyer.phone}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="text-xs font-medium text-slate-200 max-w-[180px]">
                          {buyer.targetStates.length > 0
                            ? buyer.targetStates.join(', ')
                            : 'Nationwide / Open'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {buyer.experienceLevel} · {buyer.timeline}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top font-mono tabular-nums">
                        <div className="text-xs text-slate-200">
                          {formatBudgetRange(buyer.minBudget, buyer.maxBudget)}
                        </div>
                        <div className="text-xs font-semibold text-[#E8CB8B] mt-0.5">
                          Liquid: {formatUsd(buyer.liquidCapital)}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="text-xs text-slate-200">{buyer.financingType}</div>
                        {buyer.preApproved ? (
                          <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-[11px] font-semibold text-emerald-300">
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            Pre-Approved
                          </span>
                        ) : (
                          <span className="mt-1 inline-block text-[11px] text-slate-500">
                            Unverified POF
                          </span>
                        )}
                      </td>

                      <td
                        className="py-3.5 px-4 align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          aria-label={`Pipeline stage for ${buyer.fullName}`}
                          value={buyer.stage}
                          disabled={isStageSaving}
                          onChange={(e) =>
                            void handleInlineStageChange(buyer, e.target.value as BuyerCrmStage)
                          }
                          className={`min-h-[34px] px-2.5 py-1 rounded-md border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#C8A661] cursor-pointer disabled:opacity-60 ${stageBadgeTone(
                            buyer.stage
                          )}`}
                        >
                          {BUYER_CRM_STAGES.map((st) => (
                            <option
                              key={st}
                              value={st}
                              className="bg-[#0F172A] text-slate-100"
                            >
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <div className="text-xs text-slate-300 font-mono tabular-nums">
                          {formatRelativeDate(buyer.updatedAt)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{buyer.source}</div>
                      </td>

                      <td
                        className="py-3.5 px-4 align-top text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditDrawer(buyer)}
                            aria-label={`View or edit ${buyer.fullName}`}
                            className="p-2 rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(buyer)}
                            aria-label={`Delete ${buyer.fullName}`}
                            className="p-2 rounded-md border border-red-900/60 bg-red-950/30 text-red-300 hover:bg-red-950/70 hover:text-red-200"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (< md, zero horizontal overflow at 390px) */}
          <div className="md:hidden space-y-3">
            {filteredBuyers.map((buyer) => {
              const isStageSaving = Boolean(pendingStageIds[buyer.id]);
              return (
                <article
                  key={buyer.id}
                  className="rounded-lg border border-slate-800 bg-[#0F172A] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-white text-sm truncate">
                        {buyer.fullName}
                      </h3>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400 break-all">
                        <Mail className="w-3 h-3 shrink-0 text-slate-500" aria-hidden="true" />
                        <span>{buyer.email}</span>
                      </div>
                      {buyer.phone && (
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400 font-mono">
                          <Phone className="w-3 h-3 shrink-0 text-slate-500" aria-hidden="true" />
                          <span>{buyer.phone}</span>
                        </div>
                      )}
                    </div>

                    {buyer.preApproved && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-[11px] font-semibold text-emerald-300 shrink-0">
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                        Pre-Appr.
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs border-y border-slate-800 py-2.5">
                    <div>
                      <div className="text-slate-500">Budget Range</div>
                      <div className="mt-0.5 font-mono text-slate-200">
                        {formatBudgetRange(buyer.minBudget, buyer.maxBudget)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Liquid Capital</div>
                      <div className="mt-0.5 font-mono font-semibold text-[#E8CB8B]">
                        {formatUsd(buyer.liquidCapital)}
                      </div>
                    </div>
                    <div className="col-span-2 flex items-start gap-1.5 text-slate-300">
                      <MapPin className="w-3.5 h-3.5 text-[#C8A661] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        {buyer.targetStates.length > 0
                          ? buyer.targetStates.join(', ')
                          : 'Nationwide / Open'}{' '}
                        · {buyer.financingType}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      aria-label={`Pipeline stage for ${buyer.fullName}`}
                      value={buyer.stage}
                      disabled={isStageSaving}
                      onChange={(e) =>
                        void handleInlineStageChange(buyer, e.target.value as BuyerCrmStage)
                      }
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-md border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#C8A661] ${stageBadgeTone(
                        buyer.stage
                      )}`}
                    >
                      {BUYER_CRM_STAGES.map((st) => (
                        <option key={st} value={st} className="bg-[#0F172A] text-slate-100">
                          {st}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditDrawer(buyer)}
                        className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-700 bg-slate-900 text-xs font-medium text-white hover:bg-slate-800"
                      >
                        View / Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(buyer)}
                        aria-label={`Delete ${buyer.fullName}`}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-red-900/60 bg-red-950/30 text-red-300 hover:bg-red-950/70"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Slide-Over Add / Edit Buyer Drawer */}
      <BuyerFormDrawer
        open={drawerOpen}
        mode={drawerMode}
        buyer={activeBuyer}
        saving={savingDrawer}
        serverError={drawerError}
        onClose={() => setDrawerOpen(false)}
        onSubmit={handleDrawerSubmit}
      />

      {/* Safe Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-buyer-modal-title"
          data-testid="buyer-delete-modal"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#0F172A] p-5 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-red-500/15 border border-red-500/30 text-red-400 shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="delete-buyer-modal-title"
                  className="text-base font-bold text-white"
                >
                  Permanently delete buyer lead?
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  This removes the record from Firestore permanently and cannot be undone.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#090F1B] p-3 text-xs space-y-1">
              <div className="font-semibold text-white">{deleteTarget.fullName}</div>
              <div className="text-slate-400 break-all">{deleteTarget.email}</div>
              {deleteTarget.targetStates.length > 0 && (
                <div className="text-slate-500">
                  Markets: {deleteTarget.targetStates.join(', ')}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[38px] px-4 py-1.5 rounded-md border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                data-testid="confirm-delete-buyer"
                onClick={() => void handleConfirmDelete()}
                className="min-h-[38px] px-4 py-1.5 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
