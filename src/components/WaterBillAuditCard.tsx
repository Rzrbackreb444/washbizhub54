import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  FileCheck2,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import {
  CCF_TO_GALLONS,
  type WaterBillAuditResult,
} from '../../shared/schemas/underwritingIntel';

export interface WaterBillAuditCardProps {
  statedMonthlyRevenue: number;
  defaultMonthlyWaterSpend: number;
  defaultAvgVendPrice: number;
  savedAudit: WaterBillAuditResult | null;
  leaseAndTaxConfirmed: boolean;
  onAuditComplete: (audit: WaterBillAuditResult) => void;
  onToggleLeaseAndTaxConfirmed: (confirmed: boolean) => void;
}

function fmtUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export default function WaterBillAuditCard({
  statedMonthlyRevenue,
  defaultMonthlyWaterSpend,
  defaultAvgVendPrice,
  savedAudit,
  leaseAndTaxConfirmed,
  onAuditComplete,
  onToggleLeaseAndTaxConfirmed,
}: WaterBillAuditCardProps) {
  const [monthlyWaterSpend, setMonthlyWaterSpend] = useState<string>(
    String(savedAudit?.monthlyWaterSpend ?? (defaultMonthlyWaterSpend || 1550))
  );
  const [unit, setUnit] = useState<'gallons' | 'ccf'>(savedAudit?.unit ?? 'ccf');
  const [monthlyUsage, setMonthlyUsage] = useState<string>(
    String(savedAudit?.monthlyUsage ?? 115)
  );
  const [avgVendPrice, setAvgVendPrice] = useState<string>(
    String(savedAudit?.avgVendPrice ?? (defaultAvgVendPrice || 4.75))
  );
  const [avgGallonsPerTurn, setAvgGallonsPerTurn] = useState<string>(
    String(savedAudit?.avgGallonsPerTurn ?? 22)
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (savedAudit) return;
    if (defaultAvgVendPrice > 0) {
      setAvgVendPrice(String(defaultAvgVendPrice));
    }
  }, [defaultAvgVendPrice, savedAudit]);

  function handleUnitSwitch(nextUnit: 'gallons' | 'ccf') {
    if (nextUnit === unit) return;
    const currentNum = Number(monthlyUsage);
    if (Number.isFinite(currentNum) && currentNum > 0) {
      if (nextUnit === 'gallons') {
        setMonthlyUsage(String(Math.round(currentNum * CCF_TO_GALLONS)));
      } else {
        setMonthlyUsage(String(Math.round((currentNum / CCF_TO_GALLONS) * 10) / 10));
      }
    }
    setUnit(nextUnit);
  }

  async function handleRunAudit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    const spendNum = Number(monthlyWaterSpend);
    const usageNum = Number(monthlyUsage);
    const vendNum = Number(avgVendPrice);
    const galPerTurnNum = Number(avgGallonsPerTurn);

    if (!Number.isFinite(spendNum) || spendNum < 0) {
      setErrorMsg('Enter a valid Monthly Water Bill ($0 or greater).');
      return;
    }
    if (!Number.isFinite(usageNum) || usageNum <= 0) {
      setErrorMsg('Enter a valid Monthly Water Usage greater than 0.');
      return;
    }
    if (!Number.isFinite(vendNum) || vendNum <= 0) {
      setErrorMsg('Enter a valid Average Vend Price greater than $0.');
      return;
    }
    if (!Number.isFinite(galPerTurnNum) || galPerTurnNum < 5 || galPerTurnNum > 120) {
      setErrorMsg('Average Gallons per Turn must be between 5 and 120.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/intel/water-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthlyWaterSpend: spendNum,
          monthlyUsage: usageNum,
          unit,
          avgVendPrice: vendNum,
          avgGallonsPerTurn: galPerTurnNum,
          statedMonthlyRevenue:
            statedMonthlyRevenue > 0 ? statedMonthlyRevenue : undefined,
        }),
      });
      const payload = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        data?: WaterBillAuditResult;
        error?: string;
      } | null;

      if (!resp.ok || !payload?.ok || !payload.data) {
        setErrorMsg(
          payload?.error || `Water-bill audit request failed (HTTP ${resp.status}).`
        );
        return;
      }

      onAuditComplete(payload.data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Network error while running water-bill revenue audit.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const badgeTone =
    savedAudit?.status === 'Over-Stated Red Flag'
      ? 'border-red-500/50 bg-red-500/15 text-red-300'
      : savedAudit?.status === 'Under-Reported'
        ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
        : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300';

  return (
    <section
      id="water-audit-card"
      aria-label="Water-Bill Revenue Reverse-Engineer Audit"
      data-testid="water-bill-audit-card"
      className="rounded-xl bg-[#0A1628] border border-slate-800 text-white overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
            <h2 className="text-sm sm:text-base font-bold text-white">
              Water-Bill Revenue Reverse-Engineer Audit
            </h2>
            <span className="px-2 py-0.5 rounded bg-[#C8A661]/15 border border-[#C8A661]/45 text-[10px] font-mono font-bold uppercase tracking-wider text-[#E5C989]">
              +14% Data Confidence
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Reverse-engineer true wash volume from municipal water bills (1 CCF = 748.052 gal) and flag overstated seller claims &gt;15%.
          </p>
        </div>

        <div className="text-left sm:text-right text-xs font-mono tabular-nums">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            Seller Stated Gross
          </div>
          <div className="text-sm font-bold text-white">
            {fmtUsd(statedMonthlyRevenue)}/mo
          </div>
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Input Form */}
        <form onSubmit={handleRunAudit} className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="water-audit-spend"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
              >
                Monthly Water Bill ($)
              </label>
              <input
                id="water-audit-spend"
                type="number"
                min={0}
                step={25}
                value={monthlyWaterSpend}
                onChange={(e) => setMonthlyWaterSpend(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0F172A] border border-slate-700 text-sm font-mono tabular-nums text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="water-audit-usage"
                  className="text-[11px] font-semibold uppercase tracking-wider text-slate-300"
                >
                  Monthly Usage
                </label>
                <div
                  role="group"
                  aria-label="Water usage unit"
                  className="inline-flex rounded bg-[#0F172A] border border-slate-700 p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => handleUnitSwitch('ccf')}
                    aria-pressed={unit === 'ccf'}
                    className={`min-h-[38px] lg:min-h-0 px-3 lg:px-2 py-1.5 lg:py-0.5 rounded text-xs lg:text-[10px] font-mono font-bold transition-colors ${
                      unit === 'ccf'
                        ? 'bg-[#C8A661] text-[#0A1628]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    CCF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnitSwitch('gallons')}
                    aria-pressed={unit === 'gallons'}
                    className={`min-h-[38px] lg:min-h-0 px-3 lg:px-2 py-1.5 lg:py-0.5 rounded text-xs lg:text-[10px] font-mono font-bold transition-colors ${
                      unit === 'gallons'
                        ? 'bg-[#C8A661] text-[#0A1628]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Gallons
                  </button>
                </div>
              </div>
              <input
                id="water-audit-usage"
                type="number"
                min={1}
                step={unit === 'ccf' ? 1 : 500}
                value={monthlyUsage}
                onChange={(e) => setMonthlyUsage(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0F172A] border border-slate-700 text-sm font-mono tabular-nums text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="water-audit-vend"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
              >
                Avg Vend Price ($)
              </label>
              <input
                id="water-audit-vend"
                type="number"
                min={0.5}
                max={50}
                step={0.25}
                value={avgVendPrice}
                onChange={(e) => setAvgVendPrice(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0F172A] border border-slate-700 text-sm font-mono tabular-nums text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="water-audit-gal-turn"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
              >
                Avg Gallons / Turn
              </label>
              <input
                id="water-audit-gal-turn"
                type="number"
                min={5}
                max={120}
                step={1}
                value={avgGallonsPerTurn}
                onChange={(e) => setAvgGallonsPerTurn(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0F172A] border border-slate-700 text-sm font-mono tabular-nums text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                required
              />
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/60 border border-red-500/50 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#b59452] disabled:opacity-60 text-[#0A1628] text-xs sm:text-sm font-extrabold transition-colors inline-flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Auditing Municipal Water Usage...</span>
              </>
            ) : (
              <>
                <Droplets className="w-4 h-4" aria-hidden="true" />
                <span>Run Water-Bill Revenue Audit</span>
              </>
            )}
          </button>
        </form>

        {/* Live Output Verdict */}
        <div className="lg:col-span-6 space-y-4">
          {savedAudit ? (
            <div
              data-testid="water-audit-result"
              className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-white">
                  {savedAudit.status === 'Over-Stated Red Flag' ? (
                    <ShieldAlert className="w-4 h-4 text-red-400" aria-hidden="true" />
                  ) : savedAudit.status === 'Under-Reported' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  )}
                  <span>Water-Audit Verdict</span>
                </div>

                <span
                  data-testid="water-audit-status-badge"
                  className={`px-2.5 py-1 rounded border text-[11px] font-bold uppercase tracking-wider ${badgeTone}`}
                >
                  {savedAudit.status}
                  {savedAudit.variancePct !== null &&
                    ` (${savedAudit.variancePct >= 0 ? '+' : ''}${savedAudit.variancePct.toFixed(1)}%)`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-md bg-[#0A1628] border border-slate-800 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Implied Turns / Mo
                  </div>
                  <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-white">
                    {Math.round(savedAudit.impliedMonthlyTurns).toLocaleString('en-US')}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-slate-400 mt-0.5">
                    {Math.round(savedAudit.monthlyGallons).toLocaleString('en-US')} gal/mo
                  </div>
                </div>

                <div className="rounded-md bg-[#0A1628] border border-[#C8A661]/40 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#C8A661]">
                    Water-Verified Rev
                  </div>
                  <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-white">
                    {fmtUsd(savedAudit.impliedMonthlyRevenue)}
                    <span className="text-xs font-normal text-slate-400">/mo</span>
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-slate-400 mt-0.5">
                    {fmtUsd(savedAudit.impliedAnnualRevenue)}/yr
                  </div>
                </div>

                <div className="rounded-md bg-[#0A1628] border border-slate-800 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Stated Variance
                  </div>
                  <div
                    className={`mt-1 text-lg font-extrabold font-mono tabular-nums ${
                      savedAudit.status === 'Over-Stated Red Flag'
                        ? 'text-red-400'
                        : savedAudit.status === 'Under-Reported'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }`}
                  >
                    {savedAudit.variancePct !== null
                      ? `${savedAudit.variancePct >= 0 ? '+' : ''}${savedAudit.variancePct.toFixed(1)}%`
                      : '—'}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-slate-400 mt-0.5">
                    {savedAudit.varianceDollars !== null
                      ? `${savedAudit.varianceDollars >= 0 ? '+' : '-'}${fmtUsd(Math.abs(savedAudit.varianceDollars))}/mo`
                      : `$${savedAudit.effectiveCostPerKGal.toFixed(2)}/kGal`}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{savedAudit.summary}</p>
            </div>
          ) : (
            <div className="rounded-lg bg-[#0F172A] border border-dashed border-slate-700 p-5 text-center space-y-2">
              <Droplets className="w-6 h-6 text-[#C8A661] mx-auto" aria-hidden="true" />
              <div className="text-sm font-bold text-white">
                No Water Bill Audited Yet
              </div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
                Enter the seller&apos;s monthly municipal water bill and usage (CCF or Gallons) to calculate implied monthly wash turns, verify stated revenue, and boost Data Confidence by <strong className="text-[#E5C989]">+14%</strong>.
              </p>
            </div>
          )}

          {/* Layer 5 (+8% -> 96% Lender-Ready) Lease & Tax Confirmation */}
          <div
            id="lease-tax-confirm"
            className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 flex items-start justify-between gap-3"
          >
            <label className="flex items-start gap-3 cursor-pointer flex-1">
              <input
                type="checkbox"
                checked={leaseAndTaxConfirmed}
                onChange={(e) => onToggleLeaseAndTaxConfirmed(e.target.checked)}
                data-testid="lease-tax-confirm-checkbox"
                className="mt-0.5 w-4 h-4 rounded border-slate-600 accent-[#C8A661] shrink-0"
              />
              <span className="space-y-0.5">
                <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                  <FileCheck2 className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>Confirm Lease Term + Tax Return / P&amp;L Verified</span>
                </span>
                <span className="block text-[11px] text-slate-400">
                  Check once 3 years of Schedule C / 1120S tax returns and remaining lease term (with options) have been cross-checked. Unlocks the final <strong className="text-[#E5C989]">+8%</strong> up to the <strong className="text-white">96% Lender-Ready</strong> ceiling.
                </span>
              </span>
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}
