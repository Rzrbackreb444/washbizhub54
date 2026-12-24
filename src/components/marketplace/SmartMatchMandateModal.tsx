import { useState, type FormEvent } from 'react';
import { useFocusTrap } from '../../lib/useFocusTrap';
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  Compass,
  DollarSign,
  Loader2,
  MapPin,
  SlidersHorizontal,
  Target,
  X,
} from 'lucide-react';
import {
  ARCHETYPE_LABELS,
  CORRIDOR_LABELS,
  DEFAULT_SMART_MANDATE,
  FINANCING_LABELS,
  MANDATE_GOAL_LABELS,
  type BuyerFinancingStrategy,
  type BuyerMandateGoal,
  type BuyerSmartMandate,
  type BuyerTimelineOption,
  type MarketplaceArchetype,
  type MarketplaceCorridorType,
  type RealEstatePreference,
} from '../../engines/marketplace-matching';
import {
  persistSmartMatchMandate,
  saveLocalMandate,
} from '../../lib/marketplace-firestore';

const POPULAR_US_STATES = [
  'TX', 'FL', 'CA', 'NC', 'GA', 'OH', 'IL', 'AZ', 'PA', 'NY', 'NJ', 'TN', 'VA', 'CO', 'WA', 'MI', 'IN', 'MO',
];

export interface SmartMatchMandateModalProps {
  initialMandate: BuyerSmartMandate | null;
  defaultEmail?: string | null;
  matchedCountPreview: number;
  onClose: () => void;
  onApplyMandate: (mandate: BuyerSmartMandate, alertRegistered: boolean) => void;
}

export default function SmartMatchMandateModal({
  initialMandate,
  defaultEmail,
  matchedCountPreview,
  onClose,
  onApplyMandate,
}: SmartMatchMandateModalProps) {
  const [mandate, setMandate] = useState<BuyerSmartMandate>(
    () => initialMandate ?? { ...DEFAULT_SMART_MANDATE }
  );
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState(defaultEmail || '');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [registerBrokerAlerts, setRegisterBrokerAlerts] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  function toggleArchetype(arch: MarketplaceArchetype) {
    setMandate((prev) => {
      const exists = prev.archetypes.includes(arch);
      const next = exists
        ? prev.archetypes.filter((a) => a !== arch)
        : [...prev.archetypes, arch];
      return { ...prev, archetypes: next };
    });
  }

  function toggleState(st: string) {
    setMandate((prev) => {
      const exists = prev.targetStates.includes(st);
      const next = exists
        ? prev.targetStates.filter((s) => s !== st)
        : [...prev.targetStates, st].slice(0, 12);
      return { ...prev, targetStates: next.length > 0 ? next : [st] };
    });
  }

  function toggleFinancing(fin: BuyerFinancingStrategy) {
    setMandate((prev) => {
      const exists = prev.financingTypes.includes(fin);
      const next = exists
        ? prev.financingTypes.filter((f) => f !== fin)
        : [...prev.financingTypes, fin];
      return { ...prev, financingTypes: next.length > 0 ? next : [fin] };
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (mandate.maxPrice < mandate.minPrice) {
      setErrorMsg('Maximum asking price must be greater than or equal to minimum price.');
      return;
    }

    if (!registerBrokerAlerts) {
      saveLocalMandate(mandate);
      onApplyMandate(mandate, false);
      onClose();
      return;
    }

    const cleanName = buyerName.trim();
    const cleanEmail = buyerEmail.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Enter your name to activate direct broker alerts (or uncheck alerts to rank locally).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Enter a valid email address so we can notify you when matching listings appear.');
      return;
    }

    setSubmitting(true);
    const mandateId = `mnd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      const resp = await fetch('/api/marketplace/mandate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mandateId,
          buyerName: cleanName,
          buyerEmail: cleanEmail,
          buyerPhone: buyerPhone.trim(),
          archetypes: mandate.archetypes,
          minPrice: mandate.minPrice,
          maxPrice: mandate.maxPrice,
          minMachines: mandate.minMachines,
          minAnnualSde: mandate.minAnnualSde,
          realEstatePref: mandate.realEstatePref,
          targetStates: mandate.targetStates,
          targetMetros: mandate.targetMetros,
          corridorType: mandate.corridorType,
          primaryGoal: mandate.primaryGoal,
          financingTypes: mandate.financingTypes,
          liquidCapital: mandate.liquidCapital,
          timeline: mandate.timeline,
          preApproved: mandate.preApproved,
          customNotes: mandate.customNotes || '',
          matchedCount: matchedCountPreview,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Could not register Smart Match mandate.');
      }

      try {
        await persistSmartMatchMandate({
          mandateId,
          buyerName: cleanName,
          buyerEmail: cleanEmail,
          buyerPhone: buyerPhone.trim(),
          mandate,
        });
      } catch (fsErr) {
        console.warn('[SmartMatch] Firestore persistence warning:', fsErr);
      }

      saveLocalMandate(mandate);
      onApplyMandate(mandate, true);
      setSubmittedNotice(
        `Smart Match active & broker alerts registered for ${cleanEmail}. Listings are now ranked by your 4-pillar fit score.`
      );
      window.setTimeout(() => {
        onClose();
      }, 1100);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save Smart Match alerts right now.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const dialogRef = useFocusTrap<HTMLDivElement>(true, onClose);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-match-title"
      data-testid="smart-match-mandate-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#040914]/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl bg-white text-slate-900 rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-[#0A1628] text-white px-6 py-5 border-b border-slate-800 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.16em] text-[#C8A661]">
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Smart Match Buyer Mandate &amp; Off-Market Alerts</span>
            </div>
            <h2
              id="smart-match-title"
              className="text-xl sm:text-2xl font-bold tracking-tight text-white [text-wrap:balance]"
            >
              Tell Us What, Where, Why &amp; How You Buy
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
              Rank live Marketplace listings instantly by fit percentage and receive direct
              broker notifications whenever an off-market store matches your exact thesis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Smart Match builder"
            className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white hover:border-[#C8A661] flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {/* PILLAR 1: WHAT */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <Target className="w-4 h-4 text-[#9A742B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0A1628] uppercase tracking-wider">
                1. What Are You Buying?
              </h3>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600">Target Store Archetypes</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(Object.keys(ARCHETYPE_LABELS) as MarketplaceArchetype[]).map((arch) => {
                  const selected = mandate.archetypes.includes(arch);
                  return (
                    <button
                      key={arch}
                      type="button"
                      onClick={() => toggleArchetype(arch)}
                      className={`h-10 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 transition-all ${
                        selected
                          ? 'bg-[#0A1628] border-[#0A1628] text-white shadow-sm'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <span className="truncate">{ARCHETYPE_LABELS[arch]}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">Min Asking ($)</span>
                <input
                  type="number"
                  min={0}
                  step={25000}
                  value={mandate.minPrice}
                  onChange={(e) =>
                    setMandate((prev) => ({ ...prev, minPrice: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">Max Asking ($)</span>
                <input
                  type="number"
                  min={50000}
                  step={25000}
                  value={mandate.maxPrice}
                  onChange={(e) =>
                    setMandate((prev) => ({ ...prev, maxPrice: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">Min Annual SDE ($)</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={mandate.minAnnualSde}
                  onChange={(e) =>
                    setMandate((prev) => ({
                      ...prev,
                      minAnnualSde: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">Min Machines</span>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={mandate.minMachines}
                  onChange={(e) =>
                    setMandate((prev) => ({
                      ...prev,
                      minMachines: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-600">Real Estate Preference</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    ['either', 'Open to Either'],
                    ['preferred', 'RE Preferred'],
                    ['required', 'RE Required'],
                    ['lease_only', 'Leased Only'],
                  ] as [RealEstatePreference, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setMandate((prev) => ({ ...prev, realEstatePref: val }))}
                    className={`h-9 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      mandate.realEstatePref === val
                        ? 'bg-[#0A1628] border-[#0A1628] text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* PILLAR 2: WHERE */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <MapPin className="w-4 h-4 text-[#9A742B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0A1628] uppercase tracking-wider">
                2. Where Are You Looking?
              </h3>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600">
                Target States ({mandate.targetStates.length} selected)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {POPULAR_US_STATES.map((st) => {
                  const selected = mandate.targetStates.includes(st);
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => toggleState(st)}
                      className={`h-8 px-2.5 rounded-md border text-xs font-mono font-bold transition-colors ${
                        selected
                          ? 'bg-[#0A1628] border-[#0A1628] text-[#E5C989]'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">
                  Target Metros / ZIPs (Optional)
                </span>
                <input
                  type="text"
                  value={mandate.targetMetros}
                  onChange={(e) =>
                    setMandate((prev) => ({ ...prev, targetMetros: e.target.value }))
                  }
                  placeholder="e.g. Dallas, Tampa, Charlotte, Phoenix"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">Preferred Corridor Type</span>
                <select
                  value={mandate.corridorType}
                  onChange={(e) =>
                    setMandate((prev) => ({
                      ...prev,
                      corridorType: e.target.value as MarketplaceCorridorType,
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  {(Object.keys(CORRIDOR_LABELS) as MarketplaceCorridorType[]).map((k) => (
                    <option key={k} value={k}>
                      {CORRIDOR_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* PILLAR 3: WHY / WHAT FOR */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <Compass className="w-4 h-4 text-[#9A742B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0A1628] uppercase tracking-wider">
                3. Why / What For? (Primary Investment Objective)
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(Object.keys(MANDATE_GOAL_LABELS) as BuyerMandateGoal[]).map((goal) => {
                const selected = mandate.primaryGoal === goal;
                return (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => setMandate((prev) => ({ ...prev, primaryGoal: goal }))}
                    className={`min-h-[42px] px-3.5 py-2 rounded-lg border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-all ${
                      selected
                        ? 'bg-[#0A1628] border-[#0A1628] text-white shadow-sm'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <span>{MANDATE_GOAL_LABELS[goal]}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* PILLAR 4: HOW */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <DollarSign className="w-4 h-4 text-[#9A742B]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0A1628] uppercase tracking-wider">
                4. How Will You Structure &amp; Close?
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(Object.keys(FINANCING_LABELS) as BuyerFinancingStrategy[]).map((fin) => {
                const selected = mandate.financingTypes.includes(fin);
                return (
                  <button
                    key={fin}
                    type="button"
                    onClick={() => toggleFinancing(fin)}
                    className={`h-10 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                      selected
                        ? 'bg-[#0A1628] border-[#0A1628] text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <span className="truncate">{FINANCING_LABELS[fin]}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">Liquid Capital Ready ($)</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={mandate.liquidCapital}
                  onChange={(e) =>
                    setMandate((prev) => ({
                      ...prev,
                      liquidCapital: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">Target Close Timeline</span>
                <select
                  value={mandate.timeline}
                  onChange={(e) =>
                    setMandate((prev) => ({
                      ...prev,
                      timeline: e.target.value as BuyerTimelineOption,
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  <option value="immediate_30d">Immediate (0–30 Days)</option>
                  <option value="1_3_months">1–3 Months</option>
                  <option value="3_6_months">3–6 Months</option>
                  <option value="6_12_months">6–12 Months</option>
                </select>
              </label>

              <label className="flex items-center gap-2.5 h-10 px-3 mt-5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mandate.preApproved}
                  onChange={(e) =>
                    setMandate((prev) => ({ ...prev, preApproved: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span className="text-xs font-semibold text-slate-700">SBA / POF Pre-Qualified</span>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">
                Specific Deal Criteria or Notes (Optional)
              </span>
              <textarea
                rows={2}
                value={mandate.customNotes || ''}
                onChange={(e) =>
                  setMandate((prev) => ({ ...prev, customNotes: e.target.value }))
                }
                placeholder="e.g. Prefer 10+ year transferable lease, Dexter/Speed Queen fleet, room for WDF drop-off counter..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </label>
          </section>

          {/* DIRECT BROKER ALERT REGISTRATION */}
          <section className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={registerBrokerAlerts}
                onChange={(e) => setRegisterBrokerAlerts(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
              />
              <div>
                <div className="text-xs font-bold text-[#0A1628] flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                  <span>Notify Me Directly When Matching Listings Pop Up</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Sends your 4-pillar mandate directly to WashBizHub&apos;s brokerage desk for
                  off-market &amp; pre-public listing alerts.
                </p>
              </div>
            </label>

            {registerBrokerAlerts && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <input
                  type="text"
                  data-testid="smart-match-name"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Your Full Name *"
                  className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                <input
                  type="email"
                  data-testid="smart-match-email"
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="Email for Deal Alerts *"
                  className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                <input
                  type="tel"
                  data-testid="smart-match-phone"
                  value={buyerPhone}
                  onChange={(e) => setBuyerPhone(e.target.value)}
                  placeholder="Phone (Optional)"
                  className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>
            )}
          </section>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {submittedNotice && (
            <div
              role="status"
              data-testid="smart-match-success"
              className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submittedNotice}</span>
            </div>
          )}

          {/* Footer */}
          <div className="pt-2 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="smart-match-submit"
              className="h-11 px-6 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] hover:from-[#DEC17D] hover:to-[#C49D51] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-[0_1px_2px_rgba(10,22,40,0.28),inset_0_1px_0_rgba(255,255,255,0.45)] active:translate-y-[0.5px] disabled:opacity-60 transition-all"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Activating Smart Match...</span>
                </>
              ) : (
                <>
                  <BellRing className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {registerBrokerAlerts
                      ? 'Save Smart Match & Activate Broker Alerts'
                      : 'Apply Smart Match Ranking'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
