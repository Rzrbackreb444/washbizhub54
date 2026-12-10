import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Loader2,
  MapPin,
  Radar,
  SlidersHorizontal,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  DEAL_SCOUT_FREQUENCY_LABELS,
  DEAL_SCOUT_SIGNAL_LABELS,
  encodeDealScoutNotesTag,
  evaluateDealScoutOpportunities,
  getAlertQualifiedOpportunities,
  type DealScoutAlertPreferences,
  type DealScoutFrequency,
  type DealScoutOpportunity,
  type DealScoutSignalType,
} from '../../engines/deal-scout';
import {
  DEFAULT_SMART_MANDATE,
  type BuyerSmartMandate,
  type MarketplaceListing,
} from '../../engines/marketplace-matching';
import {
  loadLocalDealScoutPrefs,
  persistSmartMatchMandate,
  saveLocalDealScoutPrefs,
  saveLocalMandate,
} from '../../lib/marketplace-firestore';

const SCOUT_STATES = [
  'TX',
  'FL',
  'CA',
  'NC',
  'GA',
  'OH',
  'IL',
  'AZ',
  'PA',
  'NY',
  'NJ',
  'TN',
  'VA',
  'CO',
  'WA',
];

const ALL_SIGNAL_TYPES: DealScoutSignalType[] = [
  'below_market_multiple',
  'real_estate_upside',
  'value_add_retool',
  'sba_bankable',
  'seller_financing',
  'fresh_listing',
];

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export interface DealScoutPanelProps {
  listings: readonly MarketplaceListing[];
  activeMandate: BuyerSmartMandate | null;
  defaultEmail?: string | null;
  onInspectListing: (listing: MarketplaceListing) => void;
  onAnalyzeListing: (listing: MarketplaceListing) => void;
  onSyncMandate: (mandate: BuyerSmartMandate, alertRegistered: boolean) => void;
  onOpenFullMandateBuilder: () => void;
}

export default function DealScoutPanel({
  listings,
  activeMandate,
  defaultEmail = null,
  onInspectListing,
  onAnalyzeListing,
  onSyncMandate,
  onOpenFullMandateBuilder,
}: DealScoutPanelProps) {
  const [prefs, setPrefs] = useState<DealScoutAlertPreferences>(() => {
    const loaded = loadLocalDealScoutPrefs();
    return {
      ...loaded,
      buyerEmail: loaded.buyerEmail || defaultEmail || '',
    };
  });
  const [selectedSignalFilter, setSelectedSignalFilter] = useState<'all' | DealScoutSignalType>('all');
  const [configOpen, setConfigOpen] = useState(false);
  const [expandedFeed, setExpandedFeed] = useState(true);

  // Local editable buy-box fields inside the Deal Scout configuration drawer
  const effectiveMandate = activeMandate ?? DEFAULT_SMART_MANDATE;
  const [draftStates, setDraftStates] = useState<string[]>(() => effectiveMandate.targetStates);
  const [draftMaxPrice, setDraftMaxPrice] = useState<number>(() => effectiveMandate.maxPrice);
  const [draftMinSde, setDraftMinSde] = useState<number>(() => effectiveMandate.minAnnualSde);
  const [draftMetros, setDraftMetros] = useState<string>(() => effectiveMandate.targetMetros);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const allOpportunities = useMemo(
    () => evaluateDealScoutOpportunities(listings, activeMandate, prefs),
    [listings, activeMandate, prefs]
  );

  const qualifiedOpportunities = useMemo(
    () => getAlertQualifiedOpportunities(allOpportunities, prefs),
    [allOpportunities, prefs]
  );

  const visibleOpportunities = useMemo(() => {
    const base = selectedSignalFilter === 'all'
      ? allOpportunities
      : allOpportunities.filter((opp) =>
          opp.signals.some((s) => s.type === selectedSignalFilter)
        );
    return base.slice(0, 6);
  }, [allOpportunities, selectedSignalFilter]);

  function openConfigDrawer() {
    const current = activeMandate ?? DEFAULT_SMART_MANDATE;
    setDraftStates(current.targetStates);
    setDraftMaxPrice(current.maxPrice);
    setDraftMinSde(current.minAnnualSde);
    setDraftMetros(current.targetMetros);
    setErrorMsg(null);
    setConfigOpen(true);
  }

  function toggleState(st: string) {
    setDraftStates((prev) => {
      const exists = prev.includes(st);
      const next = exists ? prev.filter((s) => s !== st) : [...prev, st].slice(0, 12);
      return next.length > 0 ? next : [st];
    });
  }

  function toggleTrigger(sig: DealScoutSignalType) {
    setPrefs((prev) => {
      const exists = prev.triggers.includes(sig);
      const next = exists
        ? prev.triggers.filter((t) => t !== sig)
        : [...prev.triggers, sig];
      return {
        ...prev,
        triggers: next.length > 0 ? next : [sig],
      };
    });
  }

  async function handleSaveDealScoutAlerts(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusNotice(null);

    const cleanName = prefs.buyerName.trim();
    const cleanEmail = prefs.buyerEmail.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Enter your name so we can personalize your Deal Scout alerts.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Enter a valid email address to receive live Deal Scout alerts.');
      return;
    }

    const baseMandate = activeMandate ?? DEFAULT_SMART_MANDATE;
    const updatedMandate: BuyerSmartMandate = {
      ...baseMandate,
      targetStates: draftStates.length > 0 ? draftStates : ['TX'],
      targetMetros: draftMetros.trim(),
      maxPrice: Math.max(baseMandate.minPrice, draftMaxPrice),
      minAnnualSde: Math.max(0, draftMinSde),
      customNotes: encodeDealScoutNotesTag(baseMandate.customNotes || '', prefs),
    };

    // Recompute real matched opportunities against the updated buy box before dispatch
    const freshEvaluated = evaluateDealScoutOpportunities(listings, updatedMandate, prefs);
    const freshQualified = getAlertQualifiedOpportunities(freshEvaluated, prefs);
    const matchedPayload = (freshQualified.length > 0 ? freshQualified : freshEvaluated.slice(0, 3))
      .slice(0, 6)
      .map((opp) => ({
        listingId: opp.listing.id,
        codeName: opp.listing.codeName,
        city: opp.listing.city,
        state: opp.listing.state,
        askingPrice: opp.listing.askingPrice,
        askingPriceNote: opp.listing.askingPriceNote || '',
        annualSde: opp.listing.annualSde,
        disclosedFinancials: opp.disclosedFinancials,
        impliedMultiple: opp.impliedMultiple,
        totalMachines: opp.totalMachines,
        matchScore: opp.match.score,
        primarySignalLabel: opp.primarySignal.label,
        primarySignalDetail: opp.primarySignal.detail,
      }));

    setSubmitting(true);
    const mandateId = `scout_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      const resp = await fetch('/api/marketplace/deal-scout/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mandateId,
          buyerName: cleanName,
          buyerEmail: cleanEmail,
          buyerPhone: prefs.buyerPhone.trim(),
          frequency: prefs.frequency,
          triggers: prefs.triggers,
          minMatchScore: prefs.minMatchScore,
          archetypes: updatedMandate.archetypes,
          minPrice: updatedMandate.minPrice,
          maxPrice: updatedMandate.maxPrice,
          minMachines: updatedMandate.minMachines,
          minAnnualSde: updatedMandate.minAnnualSde,
          realEstatePref: updatedMandate.realEstatePref,
          targetStates: updatedMandate.targetStates,
          targetMetros: updatedMandate.targetMetros,
          corridorType: updatedMandate.corridorType,
          primaryGoal: updatedMandate.primaryGoal,
          financingTypes: updatedMandate.financingTypes,
          liquidCapital: updatedMandate.liquidCapital,
          timeline: updatedMandate.timeline,
          preApproved: updatedMandate.preApproved,
          customNotes: updatedMandate.customNotes || '',
          matchedCount: matchedPayload.length,
          matchedOpportunities: matchedPayload,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        buyerEmailDelivered?: boolean;
        matchedCount?: number;
      };

      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Could not activate Deal Scout alerts.');
      }

      // Persist structured mandate + Deal Scout metadata to Firestore (`buyer_mandates` + CRM mirror)
      try {
        await persistSmartMatchMandate({
          mandateId,
          buyerName: cleanName,
          buyerEmail: cleanEmail,
          buyerPhone: prefs.buyerPhone.trim(),
          mandate: updatedMandate,
        });
      } catch (fsErr) {
        console.warn('[DealScout] Firestore mandate sync warning:', fsErr);
      }

      const savedPrefs: DealScoutAlertPreferences = {
        ...prefs,
        enabled: true,
        buyerName: cleanName,
        buyerEmail: cleanEmail,
        lastSyncedAtIso: new Date().toISOString(),
      };
      setPrefs(savedPrefs);
      saveLocalDealScoutPrefs(savedPrefs);
      saveLocalMandate(updatedMandate);
      onSyncMandate(updatedMandate, true);

      const deliveryDetail = data.buyerEmailDelivered
        ? `Live alert digest sent to ${cleanEmail}`
        : `Alert preferences saved for ${cleanEmail}`;
      setStatusNotice(
        `${deliveryDetail} (${DEAL_SCOUT_FREQUENCY_LABELS[savedPrefs.frequency]} · ${updatedMandate.targetStates.join(', ')}).`
      );
      setConfigOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save Deal Scout alerts right now.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      data-testid="deal-scout-radar-panel"
      className="rounded-2xl bg-[#0A1628] text-white border border-slate-800 shadow-lg overflow-hidden"
    >
      {/* Top Command Header */}
      <div className="px-5 sm:px-6 py-5 border-b border-slate-800/90 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-[radial-gradient(ellipse_at_top_right,rgba(43,181,178,0.12),transparent_55%)]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.16em]">
            <span className="inline-flex items-center gap-1.5 text-[#2BB5B2] font-bold">
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Deal Scout Live Radar</span>
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-[#E5C989] tabular-nums">
              {listings.length} Verified {listings.length === 1 ? 'Store' : 'Stores'} Scanned
            </span>
            {prefs.enabled && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-400 font-semibold">
                  Alerts Active ({prefs.frequency})
                </span>
              </>
            )}
          </div>

          <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
            {qualifiedOpportunities.length > 0
              ? `${qualifiedOpportunities.length} Live ${
                  qualifiedOpportunities.length === 1 ? 'Opportunity' : 'Opportunities'
                } Matching Your Acquisition Radar`
              : listings.length > 0
                ? 'Real-Time Signal Radar Across Verified Listings'
                : 'Automated Off-Market Deal Scout Alerts'}
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Scores real verified stores against your buy box for below-market SDE multiples,
            fee-simple real estate, SBA bankability, and value-add retool upside. Zero pre-baked
            ratings — click Analyze to underwrite live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="deal-scout-configure-btn"
            onClick={() => (configOpen ? setConfigOpen(false) : openConfigDrawer())}
            className="h-10 px-4 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer"
          >
            {prefs.enabled ? (
              <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{prefs.enabled ? 'Manage Deal Scout Alerts' : 'Activate Deal Scout Alerts'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenFullMandateBuilder}
            className="h-10 px-3.5 rounded-lg bg-[#13223A] hover:bg-[#1B2F4F] border border-slate-700 text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
            <span>4-Pillar Mandate</span>
          </button>

          {listings.length > 0 && (
            <button
              type="button"
              onClick={() => setExpandedFeed((prev) => !prev)}
              aria-label={expandedFeed ? 'Collapse Deal Scout feed' : 'Expand Deal Scout feed'}
              className="h-10 w-10 rounded-lg border border-slate-700 bg-[#0F1D34] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              {expandedFeed ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Live Delivery Status Notice */}
      {statusNotice && (
        <div
          role="status"
          data-testid="deal-scout-status-notice"
          className="px-5 sm:px-6 py-3 bg-emerald-950/70 border-b border-emerald-800/70 flex items-center justify-between gap-3 text-xs text-emerald-200"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss alert status"
            className="text-emerald-300 hover:text-white"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Interactive Deal Scout Alert Configuration Panel */}
      {configOpen && (
        <form
          onSubmit={handleSaveDealScoutAlerts}
          data-testid="deal-scout-config-form"
          className="px-5 sm:px-6 py-5 bg-[#07101F] border-b border-slate-800 space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                Configure Automated Deal Scout Email Alerts
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Persists your buy box to WashBizHub and dispatches live matched listings via email
                whenever a qualifying store publishes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfigOpen(false)}
              aria-label="Close Deal Scout settings"
              className="w-8 h-8 rounded-lg border border-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Target Geography & Price */}
            <div className="lg:col-span-6 space-y-3.5">
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  Target States ({draftStates.length} selected)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SCOUT_STATES.map((st) => {
                    const active = draftStates.includes(st);
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => toggleState(st)}
                        className={`h-7 px-2.5 rounded-md border text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#C8A661] border-[#E5C989] text-[#0A1628]'
                            : 'bg-[#0F1D34] border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300">Max Asking ($)</span>
                  <input
                    type="number"
                    min={50000}
                    step={25000}
                    value={draftMaxPrice}
                    onChange={(e) => setDraftMaxPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-700 bg-[#0F1D34] text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300">Min Annual SDE ($)</span>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={draftMinSde}
                    onChange={(e) => setDraftMinSde(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-700 bg-[#0F1D34] text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300">Min Match %</span>
                  <select
                    value={prefs.minMatchScore}
                    onChange={(e) =>
                      setPrefs((prev) => ({ ...prev, minMatchScore: Number(e.target.value) }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-700 bg-[#0F1D34] text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  >
                    <option value={45}>45%+ (Broad)</option>
                    <option value={55}>55%+ (Balanced)</option>
                    <option value={70}>70%+ (High Fit)</option>
                    <option value={80}>80%+ (Exact Fit)</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Target Metros / Cities (Optional)
                </span>
                <input
                  type="text"
                  value={draftMetros}
                  onChange={(e) => setDraftMetros(e.target.value)}
                  placeholder="e.g. Houston, Dallas, Tampa, Charlotte"
                  className="w-full h-9 px-3 rounded-lg border border-slate-700 bg-[#0F1D34] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </label>
            </div>

            {/* Right: Signal Triggers + Cadence + Contact */}
            <div className="lg:col-span-6 space-y-3.5">
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  Opportunity Signal Triggers
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ALL_SIGNAL_TYPES.map((sig) => {
                    const checked = prefs.triggers.includes(sig);
                    return (
                      <button
                        key={sig}
                        type="button"
                        onClick={() => toggleTrigger(sig)}
                        className={`h-8 px-2.5 rounded-lg border text-left text-[11px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#132946] border-[#2BB5B2]/70 text-white'
                            : 'bg-[#0F1D34] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span className="truncate">{DEAL_SCOUT_SIGNAL_LABELS[sig]}</span>
                        {checked && <Check className="w-3 h-3 text-[#2BB5B2] shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300">Your Name *</span>
                  <input
                    type="text"
                    required
                    data-testid="deal-scout-name-input"
                    value={prefs.buyerName}
                    onChange={(e) => setPrefs((prev) => ({ ...prev, buyerName: e.target.value }))}
                    placeholder="Full Name"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-700 bg-[#0F1D34] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300">Alert Email *</span>
                  <input
                    type="email"
                    required
                    data-testid="deal-scout-email-input"
                    value={prefs.buyerEmail}
                    onChange={(e) => setPrefs((prev) => ({ ...prev, buyerEmail: e.target.value }))}
                    placeholder="you@domain.com"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-700 bg-[#0F1D34] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-300">Alert Cadence</span>
                  <select
                    value={prefs.frequency}
                    onChange={(e) =>
                      setPrefs((prev) => ({
                        ...prev,
                        frequency: e.target.value as DealScoutFrequency,
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-700 bg-[#0F1D34] text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  >
                    <option value="instant">Instant (As Listed)</option>
                    <option value="daily">Daily Digest</option>
                    <option value="weekly">Weekly Summary</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/70 border border-red-700/70 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setConfigOpen(false)}
              className="h-9 px-4 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="deal-scout-save-submit"
              className="h-9 px-5 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Sending Digest &amp; Saving...</span>
                </>
              ) : (
                <>
                  <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save &amp; Send Live Matched Digest</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Live Opportunity Feed */}
      {expandedFeed && listings.length > 0 && (
        <div className="p-5 sm:p-6 space-y-4">
          {/* Signal Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedSignalFilter('all')}
                className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  selectedSignalFilter === 'all'
                    ? 'bg-[#C8A661] text-[#0A1628] font-bold'
                    : 'bg-[#112038] text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                All Signals ({allOpportunities.length})
              </button>
              {ALL_SIGNAL_TYPES.map((sig) => {
                const count = allOpportunities.filter((opp) =>
                  opp.signals.some((s) => s.type === sig)
                ).length;
                if (count === 0) return null;
                const active = selectedSignalFilter === sig;
                return (
                  <button
                    key={sig}
                    type="button"
                    onClick={() => setSelectedSignalFilter(sig)}
                    className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2BB5B2] text-[#07101F] font-bold'
                        : 'bg-[#112038] text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    {DEAL_SCOUT_SIGNAL_LABELS[sig]} ({count})
                  </button>
                );
              })}
            </div>

            <div className="text-[11px] font-mono text-slate-400">
              Buy Box: {effectiveMandate.targetStates.join(', ')} · ≤ {fmtUsd(effectiveMandate.maxPrice)}
            </div>
          </div>

          {visibleOpportunities.length === 0 ? (
            <div className="rounded-xl bg-[#0F1D34] border border-slate-800 px-5 py-6 text-center space-y-2">
              <div className="text-sm font-semibold text-white">
                No verified listings currently trigger that specific signal
              </div>
              <p className="text-xs text-slate-400">
                Activate Deal Scout email alerts above to be notified the moment a matching store
                is published.
              </p>
            </div>
          ) : (
            <div
              className={`grid gap-4 ${
                visibleOpportunities.length === 1
                  ? 'grid-cols-1'
                  : visibleOpportunities.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {visibleOpportunities.map((opp: DealScoutOpportunity) => {
                const askingLabel = opp.listing.askingPriceNote
                  ? `${fmtUsd(opp.listing.askingPrice)} ${opp.listing.askingPriceNote}`
                  : fmtUsd(opp.listing.askingPrice);
                return (
                  <article
                    key={opp.listing.id}
                    data-testid={`deal-scout-opp-${opp.listing.id}`}
                    className="rounded-xl bg-[#0F1D34] border border-slate-800 hover:border-[#C8A661]/60 p-4 flex flex-col justify-between gap-4 transition-colors"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#2BB5B2] font-semibold">
                            <TrendingDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{opp.primarySignal.label}</span>
                          </div>
                          <h3 className="text-sm font-bold text-white leading-snug truncate">
                            {opp.listing.codeName}
                          </h3>
                          <div className="flex items-center gap-1 text-[11px] text-slate-400">
                            <MapPin className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                            <span>
                              {opp.listing.city}, {opp.listing.state}
                              {opp.listing.zipCode ? ` ${opp.listing.zipCode}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="px-2 py-0.5 rounded bg-[#C8A661]/15 border border-[#C8A661]/40 text-[#E5C989] text-[11px] font-mono font-bold tabular-nums">
                            {opp.match.score}% Match
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-1">
                            {opp.match.tier}
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {opp.primarySignal.detail}
                      </p>

                      {/* Verified Metrics Ledger (Strict Zero-Fabrication & Zero CLEANBI Grades) */}
                      <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-800/90">
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                            Asking
                          </div>
                          <div className="text-xs font-mono font-bold tabular-nums text-white mt-0.5">
                            {askingLabel}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                            {opp.disclosedFinancials ? 'Annual SDE' : 'Fleet'}
                          </div>
                          <div className="text-xs font-mono font-bold tabular-nums text-emerald-300 mt-0.5">
                            {opp.disclosedFinancials
                              ? fmtUsd(opp.listing.annualSde)
                              : `${opp.totalMachines} Machines`}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                            {opp.disclosedFinancials ? 'Multiple' : 'Financials'}
                          </div>
                          <div className="text-xs font-mono font-semibold tabular-nums text-slate-200 mt-0.5">
                            {opp.disclosedFinancials && opp.impliedMultiple !== null
                              ? `${opp.impliedMultiple.toFixed(2)}x`
                              : 'Ask Seller'}
                          </div>
                        </div>
                      </div>

                      {opp.disclosedFinancials &&
                        opp.benchmarkValueEstimate !== null &&
                        opp.discountToBenchmarkPct !== null &&
                        opp.discountToBenchmarkPct > 0 && (
                          <div className="text-[11px] text-emerald-300 bg-emerald-950/50 border border-emerald-800/50 rounded-md px-2.5 py-1.5 font-mono">
                            Est. {opp.benchmarkMultiple}x Benchmark: {fmtUsd(opp.benchmarkValueEstimate)} (~{opp.discountToBenchmarkPct}% discount)
                          </div>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/90">
                      <button
                        type="button"
                        onClick={() => onInspectListing(opp.listing)}
                        className="h-8 px-2.5 rounded-lg bg-[#162744] hover:bg-[#1E345A] border border-slate-700 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                        <span>Inspect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAnalyzeListing(opp.listing)}
                        className="h-8 px-2.5 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Analyze</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
