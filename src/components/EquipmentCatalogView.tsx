import { useMemo, useState } from 'react';
import { ArrowUpRight, Download, Search } from 'lucide-react';
import {
  COMPLIANCE_RULES,
  EQUIPMENT_DATABASE_2025,
  type EquipmentItem2025,
} from '../data/equipment-database-2025';
import {
  calculatePackageTotal,
  EQUIPMENT_PACKAGES,
  getPackageEquipmentDetails,
  type PackageSize,
} from '../data/equipment-packages-2025';
import { AADVANTAGE_DISTRIBUTOR_URL } from '../config/oem-parts-links';
import { getOperatorWorkbookById } from '../config/operator-workbooks';

const EQUIPMENT_WORKSHEET = getOperatorWorkbookById('equipment-planning-worksheet');

function fmtUSD(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(val);
}

export default function EquipmentCatalogView() {
  const [subTab, setSubTab] = useState<'packages' | 'catalog' | 'compliance'>('packages');
  const [selectedPkg, setSelectedPkg] = useState<PackageSize>('standard');
  const [pricingTier, setPricingTier] = useState<'new' | 'refurb'>('new');
  const [query, setQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const pkg = EQUIPMENT_PACKAGES[selectedPkg];
  const pkgSummary = useMemo(
    () => calculatePackageTotal(selectedPkg, pricingTier),
    [selectedPkg, pricingTier]
  );
  const pkgItems = useMemo(() => getPackageEquipmentDetails(selectedPkg), [selectedPkg]);

  const commercialMachines = useMemo(
    () =>
      EQUIPMENT_DATABASE_2025.filter(
        (item) => item.category === 'equipment' || item.category === 'ancillary'
      ),
    []
  );

  const brands = useMemo(() => {
    const set = new Set(commercialMachines.map((item) => item.brand));
    return ['all', ...Array.from(set).sort()];
  }, [commercialMachines]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return commercialMachines.filter((item: EquipmentItem2025) => {
      if (brandFilter !== 'all' && item.brand !== brandFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.capacity.toLowerCase().includes(q)
      );
    });
  }, [commercialMachines, query, brandFilter, typeFilter]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
            2025 Commercial Equipment &amp; Turnkey Packages
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            CAD-ready specs, estimated 3-tier planning prices, turnkey store packages, and direct AAdvantage Laundry Systems quoting (Dexter, Continental Girbau, LG Commercial, B&amp;C &amp; more).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start shrink-0">
          <a
            href={AADVANTAGE_DISTRIBUTOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-xs font-extrabold text-[#0A1628] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <span>Get Quote (AAdvantage)</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>

          <a
            href={EQUIPMENT_WORKSHEET.pdfPath}
            download={EQUIPMENT_WORKSHEET.downloadFilename}
            className="min-h-[36px] px-3.5 py-1.5 rounded-md border border-slate-200 bg-white hover:border-[#0A1628] text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
            <span>Planning Worksheet (17 pp PDF)</span>
          </a>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
            {(
              [
                ['packages', 'Turnkey Packages'],
                ['catalog', 'Machine Catalog'],
                ['compliance', 'Store Compliance'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  subTab === id ? 'bg-[#0A1628] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {subTab === 'packages' && (
        <div className="space-y-6">
          {/* Package Tier Selector + Pricing Toggle */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-2">
              {(['micro', 'standard', 'large', 'mega'] as PackageSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setSelectedPkg(size)}
                  className={`min-h-[40px] px-4 py-2 rounded-md text-sm font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    selectedPkg === size
                      ? 'bg-[#0A1628] text-white border-[#0A1628]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {EQUIPMENT_PACKAGES[size].name}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start">
              <button
                type="button"
                onClick={() => setPricingTier('new')}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                  pricingTier === 'new' ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                }`}
              >
                New Equipment
              </button>
              <button
                type="button"
                onClick={() => setPricingTier('refurb')}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                  pricingTier === 'refurb' ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                }`}
              >
                Refurbished
              </button>
            </div>
          </div>

          {/* Package KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
            <div className="p-5">
              <div className="text-xs text-slate-500">Footprint Target</div>
              <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                {pkg.sqftRange.min.toLocaleString()}–{pkg.sqftRange.max.toLocaleString()} sq ft
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500">
                Est. Equipment Budget ({pricingTier === 'new' ? 'New' : 'Refurb'})
              </div>
              <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#C8A661]">
                {pkgSummary.total > 0
                  ? fmtUSD(pkgSummary.total)
                  : `${fmtUSD(pkg.pricing[pricingTier].min)}–${fmtUSD(pkg.pricing[pricingTier].max)}`}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500">Projected Monthly Revenue</div>
              <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-emerald-700">
                {fmtUSD(pkg.revenue.monthly.min)}–{fmtUSD(pkg.revenue.monthly.max)}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500">Target ROI Payback</div>
              <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                {pkg.roi}
              </div>
            </div>
          </div>

          {/* Itemized Equipment Mix */}
          <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0A1628]">
                {pkg.name} — {pkg.description}
              </span>
              <span className="text-xs text-slate-500">
                {pkg.equipment.filter((e) => e.category === 'washer').reduce((s, e) => s + e.quantity, 0)}{' '}
                washers ·{' '}
                {pkg.equipment.filter((e) => e.category === 'dryer' || e.category === 'stack').reduce((s, e) => s + e.quantity, 0)}{' '}
                dryers/stacks
              </span>
            </div>
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Model</th>
                  <th className="py-3 px-4">Manufacturer</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">Line Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pkgItems.map((item) => {
                  const unit = pricingTier === 'new' ? item.newPrice : item.refurbPrice;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-[#0A1628]">{item.name}</td>
                      <td className="py-3 px-4 text-slate-600">{item.manufacturer}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{item.quantity}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {unit > 0 ? fmtUSD(unit) : 'Quote'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0A1628]">
                        {unit > 0 ? fmtUSD(unit * item.quantity) : 'Quote'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'catalog' && (
        <div className="space-y-4">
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
                placeholder="Search model, brand, or capacity (e.g., Dexter, 60lb, Speed Queen)..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>

            <select
              aria-label="Filter by brand"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
            >
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b === 'all' ? 'All Brands' : b}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by machine type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
            >
              <option value="all">All Types</option>
              <option value="washer">Washers</option>
              <option value="dryer">Dryers</option>
              <option value="stack">Stack Dryers</option>
              <option value="changer">Changers</option>
              <option value="atm">ATMs</option>
              <option value="vending">Vending</option>
            </select>
          </div>

          <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Equipment</th>
                  <th className="py-3 px-4">Specs</th>
                  <th className="py-3 px-4 text-right">Est. New</th>
                  <th className="py-3 px-4 text-right">Est. Refurb</th>
                  <th className="py-3 px-4 text-right">Est. Used</th>
                  <th className="py-3 px-4 text-right">Est. Monthly Rev</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCatalog.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0A1628]">{item.name}</div>
                      <div className="text-xs text-slate-500">
                        {item.brand} · {item.model}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 font-mono tabular-nums">
                      {item.capacity} · {item.width}&quot;W × {item.depth}&quot;D
                      {item.gForce ? ` · ${item.gForce}G` : ''}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0A1628]">
                      {fmtUSD(item.pricing.new)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {fmtUSD(item.pricing.refurb)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                      {fmtUSD(item.pricing.used)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {item.monthlyRevenue > 0 ? fmtUSD(item.monthlyRevenue) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'compliance' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <ComplianceCard
            title="ADA Accessibility"
            rows={[
              ['Minimum Clear Path', `${COMPLIANCE_RULES.ada.pathWidth} in`],
              ['Bathroom Turning Radius', `${COMPLIANCE_RULES.ada.turningRadius} in`],
              ['Max Machine Reach', `${COMPLIANCE_RULES.ada.machineReach} in`],
              ['Front Wheelchair Clearance', `${COMPLIANCE_RULES.ada.frontClearance} in`],
              ['Accessible Machine Ratio', `${Math.round(COMPLIANCE_RULES.ada.accessibleRatio * 100)}%`],
            ]}
          />
          <ComplianceCard
            title="Aisles & Floor Allocation"
            rows={[
              ['Minimum Aisle Width', `${COMPLIANCE_RULES.aisles.minWidth} in`],
              ['Recommended Aisle Width', `${COMPLIANCE_RULES.aisles.recommendedWidth} in`],
              ['Main Traffic Aisle', `${COMPLIANCE_RULES.aisles.mainAisle} in`],
              ['Machine Floor Share', `${COMPLIANCE_RULES.layout.machinePercent}%`],
              ['Circulation / Amenities', `${COMPLIANCE_RULES.layout.aislePercent}% / ${COMPLIANCE_RULES.layout.amenityPercent}%`],
            ]}
          />
          <ComplianceCard
            title="Parking, Venting & Service"
            rows={[
              ['Parking per Washer', `${COMPLIANCE_RULES.parking.spotsPerWasher} spots`],
              ['ADA Parking Ratio', `1 per ${COMPLIANCE_RULES.parking.adaRatio} spaces`],
              ['Dryer Vent Duct', `${COMPLIANCE_RULES.venting.ductDiameter} in rigid metal`],
              ['Rear Service Access', `${COMPLIANCE_RULES.service.rearAccess}–${COMPLIANCE_RULES.service.maxRearAccess} in`],
              ['Fire Extinguisher Spacing', `Every ${COMPLIANCE_RULES.fire.extinguisherSpacing} ft`],
            ]}
          />
        </div>
      )}
    </div>
  );
}

function ComplianceCard({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 text-sm font-semibold text-[#0A1628]">
        {title}
      </div>
      <dl className="divide-y divide-slate-200 text-sm">
        {rows.map(([label, val]) => (
          <div key={label} className="px-5 py-3 flex items-center justify-between gap-4">
            <dt className="text-slate-600">{label}</dt>
            <dd className="font-mono font-medium tabular-nums text-[#0A1628]">{val}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
