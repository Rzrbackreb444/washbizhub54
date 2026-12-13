import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, timestampToIso, WORKSPACE_SCOPE } from '../../lib/firebase';
import {
  BUYER_MANDATE_STATUS_OPTIONS,
  PURCHASE_BUDGET_OPTIONS,
  formatBuyerIntakeCopySummary,
  matchBuyerSignalToMarket,
  type AdminBuyerMandateRecord,
  type BuyerMandateStatus,
  type BuyerTimelineOption,
  type CashAvailableOption,
  type FinancingPlanOption,
  type PurchaseBudgetOption,
  type StoreTypeOption,
  type TravelRadiusOption,
  type BestContactOption,
  type BuyerExperienceOption,
} from '../../../shared/schemas/buyerMandate';
import { resolveUsStateCode } from '../../../shared/data/usMarketCalibration';

interface SellerDealMatchCandidate {
  id: string;
  codeName: string;
  city: string;
  state: string;
  askingPrice: number;
  annualGross: number;
  annualSde: number;
  machineCount: number;
  leaseYearsRemaining: number;
  stage: string;
  archetype: string;
}

interface BuyerMandatesTabProps {
  getIdToken: () => Promise<string>;
  onNavigate?: (path: string) => void;
}

const STATUS_LABELS: Record<BuyerMandateStatus, string> = {
  new: 'New Intake',
  contacted: 'Contacted',
  nda_sent: 'NDA / Teaser Sent',
  active_buyer: 'Active Buyer',
  closed: 'Closed',
  archived: 'Archived',
};

function fmtUsd(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return 'TBD';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(val));
}

function normalizeFirestoreMandate(
  id: string,
  d: Record<string, unknown>
): AdminBuyerMandateRecord | null {
  const buyerEmail = String(d.buyerEmail ?? '').trim();
  if (!buyerEmail) return null;
  const targetStates = Array.isArray(d.targetStates)
    ? d.targetStates.map((s) => String(s)).filter(Boolean)
    : [];
  const cityArea = String(d.targetCityArea ?? d.targetMetros ?? '').trim();
  const minPrice = Number(d.minPrice ?? 0);
  const maxPrice = Number(d.maxPrice ?? 1_500_000);
  const legacyTimeline = String(d.timeline ?? '1_3_months');
  const timelineLabel = (d.timelineLabel as BuyerTimelineOption | undefined) ||
    (legacyTimeline === 'immediate_30d'
      ? 'Ready now'
      : legacyTimeline === '1_3_months'
        ? 'Within 1–3 months'
        : legacyTimeline === '3_6_months'
          ? 'Within 3–6 months'
          : '6+ months out');

  return {
    id,
    buyerName: String(d.buyerName ?? 'Prospective Buyer'),
    buyerEmail,
    buyerPhone: String(d.buyerPhone ?? ''),
    stateCode: targetStates[0] || resolveUsStateCode(cityArea) || 'US',
    cityArea,
    lat: typeof d.targetLat === 'number' ? d.targetLat : null,
    lng: typeof d.targetLng === 'number' ? d.targetLng : null,
    travelRadius: (d.travelRadius as TravelRadiusOption) || 'Within 30 miles',
    travelRadiusMiles: Number(d.travelRadiusMiles ?? 30),
    minPrice,
    maxPrice,
    purchaseBudgetTier:
      (d.purchaseBudgetTier as PurchaseBudgetOption) ||
      (maxPrice <= 150_000
        ? 'Under $150k'
        : maxPrice <= 300_000
          ? '$150k–$300k'
          : maxPrice <= 500_000
            ? '$300k–$500k'
            : maxPrice <= 750_000
              ? '$500k–$750k'
              : maxPrice <= 1_000_000
                ? '$750k–$1,000,000'
                : 'Over $1,000,000'),
    cashDownTier: (d.cashDownTier as CashAvailableOption) || 'Not sure yet',
    storeType: (d.storeType as StoreTypeOption) || 'Either — show me both',
    financingPlan: (d.financingPlan as FinancingPlanOption) || 'SBA loan',
    timeline: timelineLabel,
    experience: (d.experience as BuyerExperienceOption) || 'First laundromat',
    bestContactMethod: (d.bestContactMethod as BestContactOption) || 'Phone call',
    mustHavesNotes: String(d.customNotes ?? ''),
    targetStates,
    geocodedDisplayName: String(d.geocodedDisplayName ?? cityArea),
    liquidCapital: Number(d.liquidCapital ?? 0),
    preApproved: Boolean(d.preApproved),
    source: String(d.source ?? 'marketplace_smart_match'),
    status: (d.status as BuyerMandateStatus) || 'new',
    teaserCount: Number(d.teaserCount ?? 0),
    lastTeaserSentAt: String(d.lastTeaserSentAt ?? ''),
    lastTeaserDealSummary: String(d.lastTeaserDealSummary ?? ''),
    createdAtIso: timestampToIso(d.createdAt),
  };
}

export default function BuyerMandatesTab({ getIdToken, onNavigate }: BuyerMandatesTabProps) {
  const [apiMandates, setApiMandates] = useState<AdminBuyerMandateRecord[]>([]);
  const [firestoreMandates, setFirestoreMandates] = useState<AdminBuyerMandateRecord[]>([]);
  const [sellerDeals, setSellerDeals] = useState<SellerDealMatchCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BuyerMandateStatus>('all');
  const [budgetFilter, setBudgetFilter] = useState<'all' | PurchaseBudgetOption>('all');
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Custom off-market blind teaser modal state (when sending a pocket listing not yet in seller_deals)
  const [customTeaserMandate, setCustomTeaserMandate] = useState<AdminBuyerMandateRecord | null>(
    null
  );
  const [customHeadline, setCustomHeadline] = useState('');
  const [customRegion, setCustomRegion] = useState('');
  const [customAsking, setCustomAsking] = useState('425000');
  const [customGross, setCustomGross] = useState('310000');
  const [customSde, setCustomSde] = useState('115000');
  const [customHighlights, setCustomHighlights] = useState('');

  const fetchMandatesFromApi = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setLoading(false);
        return;
      }
      const resp = await fetch('/api/buyers/mandates', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        mandates?: AdminBuyerMandateRecord[];
        error?: string;
      };
      if (resp.ok && data.ok && Array.isArray(data.mandates)) {
        setApiMandates(data.mandates);
      } else if (!resp.ok && data.error) {
        setError(data.error);
      }
    } catch {
      setError('Unable to reach /api/buyers/mandates. Showing live Firestore cache if available.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void fetchMandatesFromApi();
  }, [fetchMandatesFromApi]);

  // Live Firestore subscriptions for buyer_mandates & seller_deals when Firebase Admin is active
  useEffect(() => {
    const mandatesQ = query(
      collection(db, 'buyer_mandates'),
      where('workspaceScope', '==', WORKSPACE_SCOPE),
      limit(200)
    );
    const dealsQ = query(
      collection(db, 'seller_deals'),
      where('workspaceScope', '==', WORKSPACE_SCOPE),
      limit(150)
    );

    const unsubMandates = onSnapshot(
      mandatesQ,
      (snap) => {
        const list: AdminBuyerMandateRecord[] = [];
        for (const docSnap of snap.docs) {
          const parsed = normalizeFirestoreMandate(
            docSnap.id,
            docSnap.data() as Record<string, unknown>
          );
          if (parsed) list.push(parsed);
        }
        setFirestoreMandates(list);
      },
      () => {
        // OTP-only sessions rely on GET /api/buyers/mandates
      }
    );

    const unsubDeals = onSnapshot(
      dealsQ,
      (snap) => {
        const list: SellerDealMatchCandidate[] = snap.docs.map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          return {
            id: docSnap.id,
            codeName: String(d.codeName ?? 'Confidential Laundromat'),
            city: String(d.city ?? ''),
            state: String(d.state ?? ''),
            askingPrice: Number(d.askingPrice ?? 0),
            annualGross: Number(d.annualGross ?? 0),
            annualSde: Number(d.annualSde ?? 0),
            machineCount: Number(d.machineCount ?? 0),
            leaseYearsRemaining: Number(d.leaseYearsRemaining ?? 0),
            stage: String(d.stage ?? 'fb_lead'),
            archetype: String(d.archetype ?? 'modernized_high_spin'),
          };
        });
        setSellerDeals(list);
      },
      () => {
        // Non-blocking if OTP-only session
      }
    );

    return () => {
      unsubMandates();
      unsubDeals();
    };
  }, []);

  const mandates = useMemo(() => {
    const merged = new Map<string, AdminBuyerMandateRecord>();
    for (const m of firestoreMandates) merged.set(m.id, m);
    for (const m of apiMandates) merged.set(m.id, m);
    return Array.from(merged.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
  }, [apiMandates, firestoreMandates]);

  const filteredMandates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mandates.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (budgetFilter !== 'all' && m.purchaseBudgetTier !== budgetFilter) return false;
      if (!q) return true;
      const haystack = [
        m.buyerName,
        m.buyerEmail,
        m.buyerPhone,
        m.cityArea,
        m.stateCode,
        m.purchaseBudgetTier,
        m.financingPlan,
        m.mustHavesNotes,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [mandates, searchQuery, statusFilter, budgetFilter]);

  function getMatchedDealsForBuyer(mandate: AdminBuyerMandateRecord) {
    return sellerDeals
      .map((deal) => ({
        deal,
        match: matchBuyerSignalToMarket(mandate, {
          city: deal.city,
          state: deal.state,
          location: [deal.city, deal.state].filter(Boolean).join(', '),
          askingPrice: deal.askingPrice > 0 ? deal.askingPrice : null,
        }),
      }))
      .filter((item) => item.match.matched)
      .sort((a, b) => b.match.score - a.match.score)
      .slice(0, 3);
  }

  async function handleStatusChange(mandateId: string, nextStatus: BuyerMandateStatus) {
    setNotice(null);
    setError(null);
    try {
      const token = await getIdToken();
      const resp = await fetch(`/api/buyers/mandates/${encodeURIComponent(mandateId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        mandate?: AdminBuyerMandateRecord;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setError(data.error || 'Could not update buyer status.');
        return;
      }
      if (data.mandate) {
        setApiMandates((prev) =>
          prev.some((m) => m.id === mandateId)
            ? prev.map((m) => (m.id === mandateId ? data.mandate! : m))
            : [data.mandate!, ...prev]
        );
      }
      setNotice(`Updated status to "${STATUS_LABELS[nextStatus]}".`);
    } catch {
      setError('Network error updating status.');
    }
  }

  async function handleSendBlindTeaser(
    mandate: AdminBuyerMandateRecord,
    payload: {
      dealId?: string;
      dealHeadline: string;
      marketRegion: string;
      askingPriceUsd: number;
      annualGrossUsd: number;
      annualSdeUsd: number;
      storeTypeSummary: string;
      highlights: string;
    }
  ) {
    const key = `${mandate.id}:${payload.dealId || 'custom'}`;
    setSendingKey(key);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const resp = await fetch(
        `/api/buyers/mandates/${encodeURIComponent(mandate.id)}/send-teaser`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...payload,
            ndaUrl: `${window.location.origin}/buy`,
          }),
        }
      );
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        mandate?: AdminBuyerMandateRecord;
      };
      if (!resp.ok || !data.ok) {
        setError(data.error || 'Failed to send blind store teaser via Resend.');
        return;
      }
      if (data.mandate) {
        setApiMandates((prev) =>
          prev.some((m) => m.id === mandate.id)
            ? prev.map((m) => (m.id === mandate.id ? data.mandate! : m))
            : [data.mandate!, ...prev]
        );
      }
      setCustomTeaserMandate(null);
      setNotice(
        `Blind store teaser & NDA invitation sent to ${mandate.buyerName} (${mandate.buyerEmail}).`
      );
    } catch {
      setError('Network error sending blind store teaser.');
    } finally {
      setSendingKey(null);
    }
  }

  async function handleCopyMandate(m: AdminBuyerMandateRecord) {
    const text = formatBuyerIntakeCopySummary({
      fullName: m.buyerName,
      phone: m.buyerPhone,
      email: m.buyerEmail,
      cityArea: m.cityArea,
      travelRadius: m.travelRadius,
      storeType: m.storeType,
      experience: m.experience,
      purchaseBudget: m.purchaseBudgetTier,
      cashAvailable: m.cashDownTier,
      financingPlan: m.financingPlan,
      timeline: m.timeline,
      bestContact: m.bestContactMethod,
      mustHavesNotes: m.mustHavesNotes,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(m.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Clipboard unavailable.');
    }
  }

  const totalMatchesAcrossDesk = useMemo(
    () => mandates.reduce((acc, m) => acc + getMatchedDealsForBuyer(m).length, 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mandates, sellerDeals]
  );

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#C8A661] font-bold">
            Grand Stage Exits · Live /buy Deal Scout
          </div>
          <h2 className="text-xl font-extrabold text-white tracking-tight mt-0.5">
            Buyer Mandates &amp; Auto-Matches
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Review verified /buy buyer intakes, see radius &amp; budget auto-matched seller deals,
            and dispatch blind store teasers + NDAs in 1 click.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchMandatesFromApi()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#172B4B] border border-[#243B61] text-xs font-bold text-slate-200 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/buy')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#D4B675] text-[#0A1628] text-xs font-extrabold whitespace-nowrap"
            >
              <span>Open Public /buy Portal</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#0F1E36] border border-[#1E3354] p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Active Buyer Mandates
          </div>
          <div className="mt-1 text-2xl font-mono font-extrabold text-white tabular-nums">
            {mandates.length}
          </div>
        </div>
        <div className="rounded-xl bg-[#0F1E36] border border-[#1E3354] p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Ready Now / 1–3 Mo
          </div>
          <div className="mt-1 text-2xl font-mono font-extrabold text-emerald-400 tabular-nums">
            {
              mandates.filter(
                (m) => m.timeline === 'Ready now' || m.timeline === 'Within 1–3 months'
              ).length
            }
          </div>
        </div>
        <div className="rounded-xl bg-[#0F1E36] border border-[#1E3354] p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Auto-Matched Deal Pairs
          </div>
          <div className="mt-1 text-2xl font-mono font-extrabold text-[#E5C989] tabular-nums">
            {totalMatchesAcrossDesk}
          </div>
        </div>
        <div className="rounded-xl bg-[#0F1E36] border border-[#1E3354] p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Blind Teasers Sent
          </div>
          <div className="mt-1 text-2xl font-mono font-extrabold text-white tabular-nums">
            {mandates.reduce((acc, m) => acc + (m.teaserCount || 0), 0)}
          </div>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-lg bg-emerald-950/60 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-lg bg-red-950/60 border border-red-500/40 px-4 py-3 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search buyer name, city, state, email, notes..."
            className="w-full rounded-lg bg-[#0A1628] border border-[#243B61] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
          />
        </div>
        <select
          aria-label="Filter by mandate status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | BuyerMandateStatus)}
          className="rounded-lg bg-[#0A1628] border border-[#243B61] px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-[#C8A661]"
        >
          <option value="all">All Statuses</option>
          {BUYER_MANDATE_STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {STATUS_LABELS[st]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by budget tier"
          value={budgetFilter}
          onChange={(e) => setBudgetFilter(e.target.value as 'all' | PurchaseBudgetOption)}
          className="rounded-lg bg-[#0A1628] border border-[#243B61] px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-[#C8A661]"
        >
          <option value="all">All Budgets</option>
          {PURCHASE_BUDGET_OPTIONS.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </div>

      {/* Mandates List */}
      {filteredMandates.length === 0 ? (
        <div className="rounded-xl bg-[#0F1E36] border border-[#1E3354] p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
          <div className="text-sm font-bold text-white">No buyer mandates match these filters</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            New submissions from <span className="font-mono text-slate-200">/buy</span> appear here
            automatically with geocoded radius &amp; budget matches against your seller pipeline.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredMandates.map((m) => {
            const matchedDeals = getMatchedDealsForBuyer(m);
            return (
              <article
                key={m.id}
                className="rounded-xl bg-[#0F1E36] border border-[#1E3354] overflow-hidden"
              >
                <div className="p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h3 className="text-base font-extrabold text-white">{m.buyerName}</h3>
                        <span className="text-xs font-mono text-[#E5C989]">
                          {m.purchaseBudgetTier}
                        </span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs text-slate-300">{m.timeline}</span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs text-emerald-400 font-semibold">
                          {m.financingPlan}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                          <span>
                            {m.cityArea || m.stateCode} ({m.travelRadius})
                          </span>
                        </span>
                        <a
                          href={`mailto:${m.buyerEmail}`}
                          className="inline-flex items-center gap-1 hover:text-[#E5C989] font-mono"
                        >
                          <Mail className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          <span>{m.buyerEmail}</span>
                        </a>
                        {m.buyerPhone && (
                          <a
                            href={`tel:${m.buyerPhone}`}
                            className="inline-flex items-center gap-1 hover:text-[#E5C989] font-mono tabular-nums"
                          >
                            <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                            <span>{m.buyerPhone}</span>
                          </a>
                        )}
                      </div>

                      <div className="text-xs text-slate-400">
                        Store Type: <span className="text-slate-200">{m.storeType}</span> ·
                        Experience: <span className="text-slate-200">{m.experience}</span> · Cash
                        Down: <span className="text-slate-200">{m.cashDownTier}</span> · Reach Via:{' '}
                        <span className="text-slate-200">{m.bestContactMethod}</span>
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`Status for ${m.buyerName}`}
                        value={m.status}
                        onChange={(e) =>
                          void handleStatusChange(m.id, e.target.value as BuyerMandateStatus)
                        }
                        className="rounded-lg bg-[#0A1628] border border-[#243B61] px-2.5 py-1.5 text-xs font-bold text-slate-100 focus:outline-none focus:border-[#C8A661]"
                      >
                        {BUYER_MANDATE_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => void handleCopyMandate(m)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0A1628] hover:bg-[#132544] border border-[#243B61] text-xs font-semibold text-slate-200 whitespace-nowrap"
                      >
                        <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setCustomTeaserMandate(m);
                          setCustomHeadline(
                            `Off-Market ${m.storeType === 'Either — show me both' ? 'Commercial' : m.storeType} Laundromat`
                          );
                          setCustomRegion(m.cityArea || m.stateCode || 'Confidential Market');
                          setCustomHighlights(
                            'Verified utility-to-revenue audit, assignable long-term lease, and SBA 7(a) eligible cash flow.'
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C8A661] hover:bg-[#D4B675] text-[#0A1628] text-xs font-extrabold whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Send Blind Teaser / NDA</span>
                      </button>
                    </div>
                  </div>

                  {m.mustHavesNotes && (
                    <div className="rounded-lg bg-[#0A1628]/80 border border-[#1E3354] px-3.5 py-2.5 text-xs text-slate-300 leading-relaxed">
                      <span className="font-bold text-slate-200">Must-Haves / Notes: </span>
                      {m.mustHavesNotes}
                    </div>
                  )}

                  {m.teaserCount > 0 && (
                    <div className="text-[11px] font-mono text-emerald-300">
                      Teasers Sent: {m.teaserCount}
                      {m.lastTeaserDealSummary ? ` · Last: ${m.lastTeaserDealSummary}` : ''}
                    </div>
                  )}

                  {/* Auto-Matched Seller Deals */}
                  {matchedDeals.length > 0 && (
                    <div className="pt-3 border-t border-[#1E3354] space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#E5C989] font-bold">
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Auto-Matched Seller Pipeline Deals ({matchedDeals.length})</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                        {matchedDeals.map(({ deal, match }) => {
                          const isSending = sendingKey === `${m.id}:${deal.id}`;
                          return (
                            <div
                              key={deal.id}
                              className="rounded-lg bg-[#0A1628] border border-[#243B61] p-3 flex flex-col justify-between gap-2.5"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-extrabold text-white truncate">
                                    {deal.codeName}
                                  </span>
                                  <span className="text-[11px] font-mono font-bold text-emerald-400 tabular-nums">
                                    {match.score}% fit
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {[deal.city, deal.state].filter(Boolean).join(', ')} ·{' '}
                                  <span className="font-mono text-slate-200 tabular-nums">
                                    {fmtUsd(deal.askingPrice)}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 tabular-nums">
                                  Gross {fmtUsd(deal.annualGross)} · SDE {fmtUsd(deal.annualSde)} ·{' '}
                                  {deal.leaseYearsRemaining}yr lease
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isSending}
                                onClick={() =>
                                  void handleSendBlindTeaser(m, {
                                    dealId: deal.id,
                                    dealHeadline: deal.codeName,
                                    marketRegion:
                                      [deal.city, deal.state].filter(Boolean).join(', ') ||
                                      m.cityArea ||
                                      'Confidential Market',
                                    askingPriceUsd: deal.askingPrice,
                                    annualGrossUsd: deal.annualGross,
                                    annualSdeUsd: deal.annualSde,
                                    storeTypeSummary:
                                      deal.machineCount > 0
                                        ? `${deal.machineCount}-machine commercial laundromat`
                                        : 'Commercial Laundromat',
                                    highlights: `${deal.leaseYearsRemaining} years remaining on lease. Matched via ${match.matchReasons.join(', ')}.`,
                                  })
                                }
                                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-extrabold whitespace-nowrap transition-colors"
                              >
                                <Send className="w-3 h-3" aria-hidden="true" />
                                <span>
                                  {isSending ? 'Sending...' : '1-Click Send Blind Teaser & NDA'}
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Custom Blind Store Teaser Modal */}
      {customTeaserMandate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Send Blind Store Teaser and NDA"
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#0F1E36] border border-[#C8A661]/50 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0A1628] border-b border-[#1E3354] flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#C8A661]">
                  1-Click Blind Store Teaser &amp; NDA
                </div>
                <h3 className="text-sm font-extrabold text-white mt-0.5">
                  Send to {customTeaserMandate.buyerName} ({customTeaserMandate.buyerEmail})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCustomTeaserMandate(null)}
                className="text-xs font-bold text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Blind Store Headline
                </label>
                <input
                  type="text"
                  value={customHeadline}
                  onChange={(e) => setCustomHeadline(e.target.value)}
                  className="w-full rounded-lg bg-[#0A1628] border border-[#243B61] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Market / Corridor (No Street Address)
                </label>
                <input
                  type="text"
                  value={customRegion}
                  onChange={(e) => setCustomRegion(e.target.value)}
                  className="w-full rounded-lg bg-[#0A1628] border border-[#243B61] px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Asking ($)</label>
                  <input
                    type="number"
                    value={customAsking}
                    onChange={(e) => setCustomAsking(e.target.value)}
                    className="w-full rounded-lg bg-[#0A1628] border border-[#243B61] px-3 py-2 text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Annual Gross ($)</label>
                  <input
                    type="number"
                    value={customGross}
                    onChange={(e) => setCustomGross(e.target.value)}
                    className="w-full rounded-lg bg-[#0A1628] border border-[#243B61] px-3 py-2 text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Annual SDE ($)</label>
                  <input
                    type="number"
                    value={customSde}
                    onChange={(e) => setCustomSde(e.target.value)}
                    className="w-full rounded-lg bg-[#0A1628] border border-[#243B61] px-3 py-2 text-white tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Confidential Highlights
                </label>
                <textarea
                  rows={3}
                  value={customHighlights}
                  onChange={(e) => setCustomHighlights(e.target.value)}
                  className="w-full rounded-lg bg-[#0A1628] border border-[#243B61] px-3 py-2 text-white"
                />
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCustomTeaserMandate(null)}
                  className="px-3.5 py-2 rounded-lg border border-[#243B61] text-slate-300 hover:text-white font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sendingKey === `${customTeaserMandate.id}:custom`}
                  onClick={() =>
                    void handleSendBlindTeaser(customTeaserMandate, {
                      dealHeadline: customHeadline.trim() || 'Confidential Laundromat Opportunity',
                      marketRegion:
                        customRegion.trim() || customTeaserMandate.cityArea || 'United States',
                      askingPriceUsd: Number(customAsking) || 0,
                      annualGrossUsd: Number(customGross) || 0,
                      annualSdeUsd: Number(customSde) || 0,
                      storeTypeSummary: customTeaserMandate.storeType,
                      highlights: customHighlights.trim(),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#D4B675] text-[#0A1628] font-extrabold"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {sendingKey === `${customTeaserMandate.id}:custom`
                      ? 'Dispatching...'
                      : 'Send Teaser & NDA Now'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
