import { useMemo, useState } from 'react';
import { Download, FileText, Search } from 'lucide-react';
import { getAllStates, STATE_DATA } from '../data/state-laundromat-data';
import { fundingTypes } from '../data/funding-types';
import { getOperatorWorkbookById } from '../config/operator-workbooks';

const LENDER_WORKBOOKS = [
  getOperatorWorkbookById('business-plan-master'),
  getOperatorWorkbookById('startup-budget-calculator'),
] as const;

export default function MarketsFundingView() {
  const [subTab, setSubTab] = useState<'states' | 'funding'>('states');
  const [stateSearch, setStateSearch] = useState('');
  const allStates = useMemo(() => getAllStates(), []);
  const [selectedSlug, setSelectedSlug] = useState<string>(allStates[0]?.slug ?? 'texas');
  const [selectedFundingId, setSelectedFundingId] = useState<string>(fundingTypes[0]?.id ?? '');

  const filteredStates = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    if (!q) return allStates;
    return allStates.filter(
      (s) => s.name.toLowerCase().includes(q) || s.abbr.toLowerCase().includes(q)
    );
  }, [allStates, stateSearch]);

  const activeState = STATE_DATA[selectedSlug] ?? Object.values(STATE_DATA)[0];
  const activeFunding =
    fundingTypes.find((f) => f.id === selectedFundingId) ?? fundingTypes[0];

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
            50-State Market Intelligence & Acquisition Funding
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Regional laundromat transaction comparables, demographics, and SBA / equipment financing programs.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('states')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'states' ? 'bg-[#0A1628] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            50-State Markets ({allStates.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('funding')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              subTab === 'funding' ? 'bg-[#0A1628] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Financing Programs ({fundingTypes.length})
          </button>
        </div>
      </div>

      {subTab === 'states' && activeState && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* State List */}
          <section className="lg:col-span-4 border border-slate-200 rounded-lg bg-white overflow-hidden">
            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={stateSearch}
                  onChange={(e) => setStateSearch(e.target.value)}
                  placeholder="Filter states..."
                  className="w-full min-h-[36px] pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-200 max-h-[580px] overflow-y-auto">
              {filteredStates.map((st) => {
                const active = st.slug === activeState.slug;
                const data = STATE_DATA[st.slug];
                return (
                  <button
                    key={st.slug}
                    type="button"
                    onClick={() => setSelectedSlug(st.slug)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between text-sm transition-colors ${
                      active ? 'bg-[#0A1628] text-white' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <span className="font-medium">
                      {st.name}{' '}
                      <span className={active ? 'text-[#C8A661]' : 'text-slate-400'}>
                        ({st.abbr})
                      </span>
                    </span>
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-white/80' : 'text-slate-500'
                      }`}
                    >
                      {data?.avgSalePrice}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* State Detail */}
          <section className="lg:col-span-8 space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
              <div className="p-4">
                <div className="text-xs text-slate-500">Avg Sale Price</div>
                <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  {activeState.avgSalePrice}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Avg Revenue</div>
                <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-emerald-700">
                  {activeState.avgRevenue}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Store Count</div>
                <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  {activeState.laundromatCount}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Annual Growth</div>
                <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#C8A661]">
                  {activeState.marketGrowth}
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-4">
                <h2 className="text-lg font-bold text-[#0A1628]">
                  {activeState.name} Market Profile
                </h2>
                <div className="text-xs text-slate-500">
                  Renters {activeState.demographics.renterPercentage} · Median Income{' '}
                  {activeState.demographics.medianIncome} · Pop {activeState.population}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-xs font-semibold text-[#0A1628] mb-2">Market Insights</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                    {activeState.marketInsights.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#0A1628] mb-2">
                    Top Metro Markets
                  </h3>
                  <p className="text-sm text-slate-700">{activeState.topCities.join(' · ')}</p>

                  <h3 className="text-xs font-semibold text-[#0A1628] mt-4 mb-2">
                    Acquisition & Seller Notes
                  </h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                    {activeState.sellerTips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {activeState.recentSales.length > 0 && (
                <div className="pt-2 space-y-2">
                  <h3 className="text-xs font-semibold text-[#0A1628]">Recent Comparable Sales</h3>
                  <div className="border border-slate-200 rounded-md overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-3">City</th>
                          <th className="py-2.5 px-3 text-right">Sale Price</th>
                          <th className="py-2.5 px-3 text-right">Sq Ft</th>
                          <th className="py-2.5 px-3 text-right">Machines</th>
                          <th className="py-2.5 px-3 text-right">Days on Market</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeState.recentSales.map((sale, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 px-3 font-medium text-[#0A1628]">{sale.city}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {sale.price}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {sale.sqft}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {sale.machines}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {sale.daysOnMarket}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {subTab === 'funding' && activeFunding && (
        <div className="space-y-6">
          {/* Lender-Ready PDF Workbooks Strip */}
          <div className="border border-slate-200 rounded-lg bg-white px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-md bg-[#0A1628] text-[#C8A661] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#0A1628]">
                  SBA &amp; Lender Package Workbooks (Free PDF)
                </div>
                <p className="text-xs text-slate-600">
                  Download the fill-in Business Plan Master and Startup Budget Calculator to prepare credit-ready loan packages.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {LENDER_WORKBOOKS.map((wb) => (
                <a
                  key={wb.id}
                  href={wb.pdfPath}
                  download={wb.downloadFilename}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>
                    {wb.shortTitle.replace(' (PDF)', '')} ({wb.pageCount} pp)
                  </span>
                </a>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 border border-slate-200 rounded-lg bg-white divide-y divide-slate-200 overflow-hidden">
            {fundingTypes.map((fund) => {
              const active = fund.id === activeFunding.id;
              return (
                <button
                  key={fund.id}
                  type="button"
                  onClick={() => setSelectedFundingId(fund.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors ${
                    active ? 'bg-[#0A1628] text-white' : 'hover:bg-slate-50 text-slate-900'
                  }`}
                >
                  <div className="text-sm font-semibold">{fund.shortTitle}</div>
                  <div
                    className={`mt-0.5 text-xs font-mono tabular-nums ${
                      active ? 'text-[#C8A661]' : 'text-slate-500'
                    }`}
                  >
                    {fund.fundingRange.min} – {fund.fundingRange.max} · {fund.timeline}
                  </div>
                </button>
              );
            })}
          </section>

          <section className="lg:col-span-8 border border-slate-200 rounded-lg bg-white p-6 space-y-6">
            <div className="border-b border-slate-200 pb-4">
              <h2 className="text-xl font-bold text-[#0A1628]">{activeFunding.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{activeFunding.description}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Range</div>
                <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-[#0A1628]">
                  {activeFunding.fundingRange.min}–{activeFunding.fundingRange.max}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Rates</div>
                <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-[#0A1628]">
                  {activeFunding.interestRates}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Term</div>
                <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-[#0A1628]">
                  {activeFunding.termLength}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Closing Speed</div>
                <div className="mt-1 text-sm font-semibold font-mono tabular-nums text-[#C8A661]">
                  {activeFunding.timeline}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-semibold text-[#0A1628] mb-2">Qualification Criteria</h3>
                <dl className="divide-y divide-slate-200 border border-slate-200 rounded-md text-sm">
                  {activeFunding.requirements.map((req) => (
                    <div key={req.label} className="px-3.5 py-2.5 flex justify-between gap-3">
                      <dt className="text-slate-600">{req.label}</dt>
                      <dd className="font-mono font-medium tabular-nums text-[#0A1628] text-right">
                        {req.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-semibold text-emerald-700 mb-1.5">Advantages</h3>
                  <ul className="space-y-1 text-sm text-slate-700 list-disc list-inside">
                    {activeFunding.pros.map((pro, idx) => (
                      <li key={idx}>{pro}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-amber-700 mb-1.5">Trade-offs</h3>
                  <ul className="space-y-1 text-sm text-slate-700 list-disc list-inside">
                    {activeFunding.cons.map((con, idx) => (
                      <li key={idx}>{con}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>
        </div>
        </div>
      )}
    </div>
  );
}
