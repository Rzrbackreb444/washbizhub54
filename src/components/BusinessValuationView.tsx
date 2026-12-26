import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CircleMinus,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import {
  evaluateBusinessValuation,
  INDUSTRY_PROFILES,
  type BusinessValuationInput,
  type FinancialVerification,
  type OwnerInvolvement,
  type RevenueTrend,
} from '../engines/business-valuation';
import GrandStageIntakeLink from './GrandStageIntakeLink';
import { BROKER_DISCLOSURE_SHORT } from '../config/grand-stage-exits';

interface BusinessValuationViewProps {
  onNavigate: (path: string) => void;
}

function parseMoney(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseYears(raw: string): number | null {
  if (!raw.trim()) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function fmtMoney(v: number | null): string {
  if (v === null) return '—';
  return `$${Math.round(v).toLocaleString('en-US')}`;
}

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#17b3a6] focus:border-transparent';
const labelCls = 'block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5';
const optionalTag = (
  <span className="ml-1.5 font-normal normal-case tracking-normal text-slate-400">(optional)</span>
);

export default function BusinessValuationView({ onNavigate }: BusinessValuationViewProps) {
  const [industryId, setIndustryId] = useState('');
  const [earningsMode, setEarningsMode] = useState<'direct' | 'recast'>('direct');
  const [earningsDirect, setEarningsDirect] = useState('');
  const [netIncome, setNetIncome] = useState('');
  const [ownerSalary, setOwnerSalary] = useState('');
  const [ownerBenefits, setOwnerBenefits] = useState('');
  const [interest, setInterest] = useState('');
  const [depreciation, setDepreciation] = useState('');
  const [oneTime, setOneTime] = useState('');
  const [personal, setPersonal] = useState('');
  const [revenue, setRevenue] = useState('');
  const [rent, setRent] = useState('');
  const [leaseYears, setLeaseYears] = useState('');
  const [yearsInBusiness, setYearsInBusiness] = useState('');
  const [involvement, setInvolvement] = useState<OwnerInvolvement | ''>('');
  const [trend, setTrend] = useState<RevenueTrend | ''>('');
  const [reChoice, setReChoice] = useState<'yes' | 'no' | ''>('');
  const [reValue, setReValue] = useState('');
  const [verification, setVerification] = useState<FinancialVerification | ''>('');

  const industry = INDUSTRY_PROFILES.find((p) => p.id === industryId) ?? null;
  const earningsLabel = industry?.earningsLabel ?? 'SDE';
  const canRecast = industry?.basis === 'sde';

  const input: BusinessValuationInput = useMemo(
    () => ({
      industryId: industryId || null,
      earningsDirect: earningsMode === 'direct' ? parseMoney(earningsDirect) : null,
      netIncome: earningsMode === 'recast' ? parseMoney(netIncome) : null,
      ownerSalary: earningsMode === 'recast' ? parseMoney(ownerSalary) : null,
      ownerBenefits: earningsMode === 'recast' ? parseMoney(ownerBenefits) : null,
      interest: earningsMode === 'recast' ? parseMoney(interest) : null,
      depreciationAmortization: earningsMode === 'recast' ? parseMoney(depreciation) : null,
      oneTimeExpenses: earningsMode === 'recast' ? parseMoney(oneTime) : null,
      personalExpenses: earningsMode === 'recast' ? parseMoney(personal) : null,
      annualRevenue: parseMoney(revenue),
      monthlyRent: parseMoney(rent),
      leaseYearsRemaining: parseYears(leaseYears),
      yearsInBusiness: parseYears(yearsInBusiness),
      ownerInvolvement: involvement || null,
      revenueTrend: trend || null,
      realEstateIncluded: reChoice === '' ? null : reChoice === 'yes',
      realEstateValue: reChoice === 'yes' ? parseMoney(reValue) : null,
      financialVerification: verification || null,
    }),
    [
      industryId, earningsMode, earningsDirect, netIncome, ownerSalary, ownerBenefits,
      interest, depreciation, oneTime, personal, revenue, rent, leaseYears,
      yearsInBusiness, involvement, trend, reChoice, reValue, verification,
    ]
  );

  const result = useMemo(() => evaluateBusinessValuation(input), [input]);
  const leaseYearsValue = input.leaseYearsRemaining ?? null;
  const leaseBucket =
    result.realEstateValue !== null || input.realEstateIncluded === true
      ? 'owned_re'
      : leaseYearsValue === null
        ? undefined
        : leaseYearsValue < 7
          ? '<7'
          : leaseYearsValue < 10
            ? '7-10'
            : leaseYearsValue < 15
              ? '10-15'
              : '15+';

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#0A1628] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#E5C989]">
          <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
          Any-Business Valuation · Grand Stage Exits
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0A1628]">
          What&apos;s Your Business Worth?
        </h1>
        <p className="max-w-3xl text-sm sm:text-base leading-relaxed text-slate-600">
          The same SDE discipline behind WashBizHub&apos;s laundromat calculator, applied to
          almost any small business. Pick your industry, enter what you know — every other
          field is optional and the tool runs clean on blanks — and get an honest value
          range, the multiple behind it, and your <strong>Kremers Score</strong>: a plain
          0–100 read on how much of the picture the estimate actually has.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        {/* Inputs */}
        <section
          aria-label="Valuation inputs"
          className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-sm"
        >
          <div>
            <label htmlFor="bv-industry" className={labelCls}>
              Type of business
            </label>
            <select
              id="bv-industry"
              data-testid="bv-industry-select"
              className={inputCls}
              value={industryId}
              onChange={(e) => setIndustryId(e.target.value)}
            >
              <option value="">Select an industry…</option>
              {INDUSTRY_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {industry && (
            <>
              <div>
                <span className={labelCls}>
                  {industry.basis === 'cap_rate'
                    ? 'Net operating income (NOI)'
                    : industry.basis === 'ebitda'
                      ? 'EBITDA'
                      : "Owner's earnings (SDE)"}
                </span>
                {canRecast && (
                  <div className="flex gap-2 mb-3" role="group" aria-label="Earnings entry mode">
                    <button
                      type="button"
                      onClick={() => setEarningsMode('direct')}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                        earningsMode === 'direct'
                          ? 'bg-[#0A1628] text-white border-[#0A1628]'
                          : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      I know my SDE
                    </button>
                    <button
                      type="button"
                      onClick={() => setEarningsMode('recast')}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                        earningsMode === 'recast'
                          ? 'bg-[#0A1628] text-white border-[#0A1628]'
                          : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      Build it from net income
                    </button>
                  </div>
                )}
                {earningsMode === 'direct' || !canRecast ? (
                  <input
                    data-testid="bv-earnings-input"
                    inputMode="numeric"
                    className={inputCls}
                    placeholder={
                      industry.basis === 'cap_rate'
                        ? 'NOI after a market management fee'
                        : industry.basis === 'ebitda'
                          ? 'Adjusted EBITDA'
                          : 'SDE / owner earnings per year'
                    }
                    value={earningsDirect}
                    onChange={(e) => setEarningsDirect(e.target.value)}
                  />
                ) : (
                  <div className="space-y-3">
                    <input
                      inputMode="numeric" className={inputCls} placeholder="Net income (bottom line)"
                      value={netIncome} onChange={(e) => setNetIncome(e.target.value)}
                    />
                    <input
                      inputMode="numeric" className={inputCls} placeholder="Add back: owner's salary (optional)"
                      value={ownerSalary} onChange={(e) => setOwnerSalary(e.target.value)}
                    />
                    <input
                      inputMode="numeric" className={inputCls} placeholder="Add back: owner's benefits (optional)"
                      value={ownerBenefits} onChange={(e) => setOwnerBenefits(e.target.value)}
                    />
                    <input
                      inputMode="numeric" className={inputCls} placeholder="Add back: interest (optional)"
                      value={interest} onChange={(e) => setInterest(e.target.value)}
                    />
                    <input
                      inputMode="numeric" className={inputCls} placeholder="Add back: depreciation & amortization (optional)"
                      value={depreciation} onChange={(e) => setDepreciation(e.target.value)}
                    />
                    <input
                      inputMode="numeric" className={inputCls} placeholder="Add back: one-time expenses (optional)"
                      value={oneTime} onChange={(e) => setOneTime(e.target.value)}
                    />
                    <input
                      inputMode="numeric" className={inputCls} placeholder="Add back: personal expenses through the business (optional)"
                      value={personal} onChange={(e) => setPersonal(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="bv-revenue" className={labelCls}>
                  Annual revenue {optionalTag}
                </label>
                <input
                  id="bv-revenue" inputMode="numeric" className={inputCls} placeholder="Gross sales per year"
                  value={revenue} onChange={(e) => setRevenue(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="bv-verification" className={labelCls}>
                  Financials documented by {optionalTag}
                </label>
                <select
                  id="bv-verification" className={inputCls} value={verification}
                  onChange={(e) => setVerification(e.target.value as FinancialVerification | '')}
                >
                  <option value="">Not answered</option>
                  <option value="tax_returns">Tax returns</option>
                  <option value="p_and_l">Profit &amp; loss statement</option>
                  <option value="owner_stated">Owner-stated (no documents yet)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bv-years" className={labelCls}>
                    Years in business {optionalTag}
                  </label>
                  <input
                    id="bv-years" inputMode="numeric" className={inputCls} placeholder="e.g. 9"
                    value={yearsInBusiness} onChange={(e) => setYearsInBusiness(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="bv-trend" className={labelCls}>
                    Revenue trend {optionalTag}
                  </label>
                  <select
                    id="bv-trend" className={inputCls} value={trend}
                    onChange={(e) => setTrend(e.target.value as RevenueTrend | '')}
                  >
                    <option value="">Not answered</option>
                    <option value="growing">Growing</option>
                    <option value="flat">Flat / steady</option>
                    <option value="declining">Declining</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="bv-involvement" className={labelCls}>
                  Owner involvement {optionalTag}
                </label>
                <select
                  id="bv-involvement" className={inputCls} value={involvement}
                  onChange={(e) => setInvolvement(e.target.value as OwnerInvolvement | '')}
                >
                  <option value="">Not answered</option>
                  <option value="absentee">Absentee — runs without me</option>
                  <option value="semi_absentee">Semi-absentee — I oversee, staff run the day</option>
                  <option value="owner_operator">Owner-operator — I work in it daily</option>
                </select>
              </div>

              <div>
                <label htmlFor="bv-re" className={labelCls}>
                  Real estate in the deal? {optionalTag}
                </label>
                <select
                  id="bv-re" className={inputCls} value={reChoice}
                  onChange={(e) => setReChoice(e.target.value as 'yes' | 'no' | '')}
                >
                  <option value="">Not answered</option>
                  <option value="no">No — business only (leased or relocatable)</option>
                  <option value="yes">Yes — I own the real estate and it&apos;s included</option>
                </select>
              </div>

              {reChoice === 'yes' && (
                <div>
                  <label htmlFor="bv-revalue" className={labelCls}>
                    Real-estate value {optionalTag}
                  </label>
                  <input
                    id="bv-revalue" inputMode="numeric" className={inputCls}
                    placeholder="Appraisal or comp value — never estimated here"
                    value={reValue} onChange={(e) => setReValue(e.target.value)}
                  />
                </div>
              )}

              {reChoice !== 'yes' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="bv-rent" className={labelCls}>
                      Monthly rent {optionalTag}
                    </label>
                    <input
                      id="bv-rent" inputMode="numeric" className={inputCls} placeholder="e.g. 4,500"
                      value={rent} onChange={(e) => setRent(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="bv-lease" className={labelCls}>
                      Lease years left {optionalTag}
                    </label>
                    <input
                      id="bv-lease" inputMode="numeric" className={inputCls} placeholder="Incl. options"
                      value={leaseYears} onChange={(e) => setLeaseYears(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Results */}
        <section aria-label="Valuation result" className="lg:col-span-3 space-y-5">
          {result.status === 'insufficient' && (
            <div
              data-testid="bv-insufficient"
              className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 sm:p-8 space-y-3"
            >
              <h2 className="text-lg font-bold text-[#0A1628]">Not enough to value it yet — and nothing here is made up</h2>
              <p className="text-sm leading-relaxed text-slate-600">
                This tool never fills in a number you didn&apos;t give it. To produce a range it
                still needs:
              </p>
              <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
                {result.missingInputs
                  .filter((m) => m === 'industry' || m.includes('earnings') || m.includes('NOI') || m.includes('EBITDA'))
                  .map((m) => (
                    <li key={m}>{m === 'industry' ? 'a type of business' : m}</li>
                  ))}
              </ul>
              <p className="text-sm text-slate-600">
                Everything else is optional — but each piece you add sharpens the range and
                raises the Kremers Score.
              </p>
            </div>
          )}

          {result.status === 'valued' && result.industry && (
            <>
              <div className="rounded-2xl bg-[#0A1628] text-white p-6 sm:p-8 space-y-5 shadow-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                    {result.industry.label} — estimated value range
                  </h2>
                  <span className="text-xs text-slate-400">
                    {earningsLabel} {fmtMoney(result.earnings)}
                    {result.earningsBasisUsed === 'recast' ? ' (recast from net income + add-backs)' : ''}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3 sm:gap-4 text-center">
                  <div className="rounded-xl bg-white/[0.06] border border-white/10 px-2 py-4">
                    <div className="text-[11px] uppercase tracking-wide text-slate-400">Low</div>
                    <div className="mt-1 text-lg sm:text-2xl font-extrabold">{fmtMoney(result.valueLow)}</div>
                    <div className="text-[11px] text-slate-400">
                      {result.basis === 'cap_rate' ? `${result.band?.high}% cap` : `${result.band?.low}x ${earningsLabel}`}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#C8A661]/15 border border-[#C8A661]/50 px-2 py-4">
                    <div className="text-[11px] uppercase tracking-wide text-[#E5C989]">Most likely</div>
                    <div className="mt-1 text-xl sm:text-3xl font-extrabold text-white">{fmtMoney(result.valueMid)}</div>
                    <div className="text-[11px] text-[#E5C989]">
                      {result.basis === 'cap_rate'
                        ? `${result.appliedCapRatePct}% cap rate`
                        : `${result.appliedMultiple}x ${earningsLabel}`}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.06] border border-white/10 px-2 py-4">
                    <div className="text-[11px] uppercase tracking-wide text-slate-400">High</div>
                    <div className="mt-1 text-lg sm:text-2xl font-extrabold">{fmtMoney(result.valueHigh)}</div>
                    <div className="text-[11px] text-slate-400">
                      {result.basis === 'cap_rate' ? `${result.band?.low}% cap` : `${result.band?.high}x ${earningsLabel}`}
                    </div>
                  </div>
                </div>
                {result.totalWithRealEstate !== null ? (
                  <p className="text-sm text-slate-300">
                    Plus real estate you valued at {fmtMoney(result.realEstateValue)} —{' '}
                    <strong className="text-white">total with real estate: {fmtMoney(result.totalWithRealEstate)}</strong>.
                    The real estate is priced separately, never inside the earnings multiple.
                  </p>
                ) : input.realEstateIncluded === true ? (
                  <p className="text-sm text-slate-300">
                    Business value only. The real estate isn&apos;t valued yet — add an appraisal or
                    comp value and it will show as its own line, never inside the multiple.
                  </p>
                ) : null}
                <p className="text-xs leading-relaxed text-slate-400">{result.sourceNote}</p>
              </div>

              {result.kremersScore && (
                <div
                  data-testid="bv-kremers-score"
                  className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="inline-flex items-center gap-2 text-base font-bold text-[#0A1628]">
                      <ShieldCheck className="w-5 h-5 text-[#0e8f84]" aria-hidden="true" />
                      Kremers Score
                    </h3>
                    <span className="text-2xl font-extrabold text-[#0A1628]">
                      {result.kremersScore.score}
                      <span className="text-sm font-semibold text-slate-400"> / 100 · {result.kremersScore.label}</span>
                    </span>
                  </div>
                  <div
                    className="h-2.5 rounded-full bg-slate-100 overflow-hidden"
                    role="img"
                    aria-label={`Kremers Score ${result.kremersScore.score} out of 100`}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#17b3a6] to-[#0e8f84]"
                      style={{ width: `${result.kremersScore.score}%` }}
                    />
                  </div>
                  <p className="text-sm leading-relaxed text-slate-600">{result.kremersScore.explanation}</p>
                </div>
              )}

              {result.factors.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-sm">
                  <h3 className="text-base font-bold text-[#0A1628]">What&apos;s moving the value</h3>
                  <ul className="space-y-2.5">
                    {result.factors.map((f) => (
                      <li key={f.label} className="flex gap-2.5 text-sm">
                        {f.direction === 'up' ? (
                          <ArrowUpRight className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        ) : f.direction === 'down' ? (
                          <ArrowDownRight className="w-4 h-4 mt-0.5 shrink-0 text-red-500" aria-hidden="true" />
                        ) : (
                          <CircleMinus className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                        )}
                        <span className="text-slate-700">
                          <strong className="text-slate-900">{f.label}.</strong> {f.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.sba && (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-sm">
                  <h3 className="inline-flex items-center gap-2 text-base font-bold text-[#0A1628]">
                    <Landmark className="w-5 h-5 text-[#1d3f63]" aria-hidden="true" />
                    Can a buyer finance it? (SBA screen)
                  </h3>
                  {result.sba.verdict === 'bankable' && (
                    <p className="text-sm leading-relaxed text-slate-700">
                      At the most-likely value, the earnings cover the loan payment about{' '}
                      <strong>{result.sba.dscr}x</strong> over — above the 1.25x coverage SBA lenders
                      standardly require on historical numbers. That does not guarantee a loan, but
                      the price and the earnings are in a financeable relationship.
                    </p>
                  )}
                  {result.sba.verdict === 'tight' && (
                    <p className="text-sm leading-relaxed text-slate-700">
                      Coverage comes out around <strong>{result.sba.dscr}x</strong> — under the 1.25x
                      SBA lenders standardly require. A buyer would likely need more money down, a
                      seller note, or a lower price. On these earnings, the price that clears 1.25x
                      coverage is roughly <strong>{fmtMoney(result.sba.maxSupportablePrice)}</strong>.
                    </p>
                  )}
                  {result.sba.verdict === 'below_coverage' && (
                    <p className="text-sm leading-relaxed text-slate-700">
                      At the most-likely value the earnings cover the payment only about{' '}
                      <strong>{result.sba.dscr}x</strong> — a lender&apos;s math does not clear at this
                      price on these earnings. The price that clears the standard 1.25x coverage test
                      is roughly <strong>{fmtMoney(result.sba.maxSupportablePrice)}</strong>. Deals
                      like this still close — with cash buyers, heavy seller financing, or a price
                      conversation first.
                    </p>
                  )}
                  <p className="text-xs leading-relaxed text-slate-500">{result.sba.note}</p>
                </div>
              )}

              <div className="rounded-2xl border border-[#C8A661]/40 bg-[#FBF7EE] p-6 space-y-3">
                <h3 className="text-base font-bold text-[#0A1628]">Get the full confidential report</h3>
                <p className="text-sm leading-relaxed text-slate-700">
                  This range is a screen, built on published closed-sale bands. A broker valuation
                  pressure-tests the add-backs, the lease, and the real numbers buyers and lenders
                  will actually underwrite — confidential, no obligation.
                </p>
                <GrandStageIntakeLink
                  source="business_valuation"
                  rev={input.annualRevenue ?? undefined}
                  sde={result.earnings ?? undefined}
                  lease={leaseBucket}
                  showCaption
                />
                {result.industry.id === 'laundromat' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/laundromat-valuation-calculator')}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1d3f63] hover:text-[#0A1628]"
                  >
                    Laundromat? Run the full calculator — CLEANBI™ grade, equipment value, water-bill audit
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                <p className="text-[11px] leading-relaxed text-slate-500">{BROKER_DISCLOSURE_SHORT}</p>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
