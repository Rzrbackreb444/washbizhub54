import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { DETAILED_ERROR_CODES, type DetailedErrorCode } from '../data/error-codes';

export default function DiagnosticsView() {
  const [query, setQuery] = useState('');
  const [manufacturer, setManufacturer] = useState<string>('all');
  const [machineType, setMachineType] = useState<string>('all');
  const [selected, setSelected] = useState<DetailedErrorCode | null>(
    DETAILED_ERROR_CODES[0] ?? null
  );

  const manufacturers = useMemo(() => {
    const set = new Set(DETAILED_ERROR_CODES.map((c) => c.manufacturer));
    return ['all', ...Array.from(set).sort()];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DETAILED_ERROR_CODES.filter((item) => {
      if (manufacturer !== 'all' && item.manufacturer !== manufacturer) return false;
      if (machineType !== 'all' && item.machineType !== machineType) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.manufacturer.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.quickFix.toLowerCase().includes(q)
      );
    });
  }, [query, manufacturer, machineType]);

  const activeCode = useMemo(() => {
    if (selected && filtered.some((c) => c.code === selected.code && c.manufacturer === selected.manufacturer)) {
      return selected;
    }
    return filtered[0] ?? null;
  }, [selected, filtered]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
          Service Guy Error Code Diagnostics
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Commercial washer and dryer fault lookup with test-mode entry, step-by-step troubleshooting, and OEM replacement part pricing.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search fault code (e.g., Er_dL, F20, E10), symptom, or brand..."
            className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
          />
        </div>

        <select
          aria-label="Filter by manufacturer"
          value={manufacturer}
          onChange={(e) => setManufacturer(e.target.value)}
          className="min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
        >
          {manufacturers.map((m) => (
            <option key={m} value={m}>
              {m === 'all' ? 'All Manufacturers' : m}
            </option>
          ))}
        </select>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start">
          {(['all', 'washer', 'dryer'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setMachineType(type)}
              className={`px-3 py-1.5 text-xs font-medium rounded capitalize whitespace-nowrap shrink-0 transition-colors ${
                machineType === type
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {type === 'all' ? 'All Units' : `${type}s`}
            </button>
          ))}
        </div>
      </div>

      {/* Split Master/Detail View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 border border-slate-200 rounded-lg bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span className="font-semibold text-[#0A1628]">Fault Directory</span>
            <span className="font-mono tabular-nums">{filtered.length} codes</span>
          </div>

          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-600">
              No diagnostic codes match your search.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[620px] overflow-y-auto">
              {filtered.map((item) => {
                const isSelected =
                  activeCode?.code === item.code && activeCode?.manufacturer === item.manufacturer;
                return (
                  <button
                    key={`${item.manufacturer}-${item.code}-${item.machineType}`}
                    type="button"
                    onClick={() => setSelected(item)}
                    className={`w-full text-left px-4 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C8A661] ${
                      isSelected ? 'bg-[#0A1628] text-white' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`font-mono font-semibold text-sm ${
                          isSelected ? 'text-[#C8A661]' : 'text-[#0A1628]'
                        }`}
                      >
                        {item.code}
                      </span>
                      <span
                        className={`text-xs capitalize ${
                          isSelected ? 'text-white/75' : 'text-slate-500'
                        }`}
                      >
                        {item.manufacturer} · {item.machineType}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-medium truncate">{item.title}</div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 border border-slate-200 rounded-lg bg-white p-6 space-y-6">
          {activeCode ? (
            <>
              <div className="border-b border-slate-200 pb-4 space-y-1.5">
                <div className="text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-1">
                  <span className="font-semibold text-[#0A1628]">{activeCode.manufacturer}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{activeCode.machineType}</span>
                  {activeCode.modelSeries && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeCode.modelSeries}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{activeCode.estimatedRepairTime} min est.</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`capitalize font-medium ${
                      activeCode.severity === 'critical' || activeCode.severity === 'high'
                        ? 'text-red-700'
                        : activeCode.severity === 'medium'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {activeCode.severity} severity
                  </span>
                </div>
                <h2 className="text-xl font-bold text-[#0A1628]">
                  <span className="font-mono text-[#C8A661] mr-2">{activeCode.code}</span>
                  {activeCode.title}
                </h2>
                <p className="text-sm text-slate-600">{activeCode.description}</p>
              </div>

              {/* Quick Fix & Test Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-xs font-semibold text-[#0A1628]">Fastest Field Fix</div>
                  <p className="mt-1 text-sm text-slate-700">{activeCode.quickFix}</p>
                </div>
                <div className="p-4 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-xs font-semibold text-[#0A1628]">Service Test Mode Entry</div>
                  <p className="mt-1 text-sm text-slate-700">{activeCode.testModeEntry}</p>
                </div>
              </div>

              {/* Troubleshooting Steps */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[#0A1628]">Troubleshooting Sequence</h3>
                <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-700">
                  {activeCode.troubleshootingSteps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>

              {/* Parts & Pricing */}
              {activeCode.partsWithPricing.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#0A1628]">Replacement Parts</h3>
                  <div className="border border-slate-200 rounded-md overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-3">Part #</th>
                          <th className="py-2.5 px-3">Component</th>
                          <th className="py-2.5 px-3">Supplier</th>
                          <th className="py-2.5 px-3 text-right">Est. Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {activeCode.partsWithPricing.map((part) => (
                          <tr key={part.partNumber}>
                            <td className="py-2.5 px-3 font-mono text-xs text-[#0A1628]">
                              {part.partNumber}
                            </td>
                            <td className="py-2.5 px-3 text-slate-800">{part.name}</td>
                            <td className="py-2.5 px-3 text-slate-600">{part.supplier}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[#0A1628]">
                              ${part.price.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="rounded-md bg-[#0A1628] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-200">
                      Need wear parts, multimeter gear, or a 1-click Emergency Repair Kit?
                    </span>
                    <a
                      href="/store?kit=emergency-repair"
                      className="font-bold text-[#E5C989] hover:text-white underline underline-offset-4 whitespace-nowrap"
                    >
                      Shop Operator Superstore (/store) →
                    </a>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-8 text-center text-sm text-slate-600">
              Select a diagnostic code from the directory to view repair instructions.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
