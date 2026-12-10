import { useMemo, useState } from 'react';
import { ArrowRight, Calculator, Camera, Search, Wrench } from 'lucide-react';
import Header from '../components/Header';
import DirectAnswerBox from '../components/DirectAnswerBox';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import SeoHead from '../components/SeoHead';
import PhotoDiagnosisPanel, {
  type ScannerAutoFillPayload,
} from '../components/diagnostics/PhotoDiagnosisPanel';
import { EQUIPMENT_DATABASE_2025, type EquipmentItem2025 } from '../data/equipment-database-2025';
import {
  calculateDepreciatedUnitValue,
  calculatePiecewiseResidualRatio,
  EQUIPMENT_BRAND_ORDER,
  EQUIPMENT_BRAND_PROFILES,
  EQUIPMENT_CONDITION_META,
  type EquipmentBrandId,
  type EquipmentConditionId,
} from '../engines/equipmentValuation';
import { getErrorCodeBrands, PUBLIC_ERROR_CODES } from '../config/error-code-slugs';
import {
  buildMachineScannerJsonLd,
  MACHINE_SCANNER_FAQS,
} from '../lib/seo-schemas';

export const MACHINE_SCANNER_SEO = {
  title: 'Commercial Laundry Machine Scanner & FMV Lookup | WashBizHub',
  description:
    'Scan commercial washer and dryer models to calculate 2026 fair-market residual value, G-force specs, 5-year retool CapEx reserves, and OEM fault codes.',
  canonicalPath: '/machine-scanner',
  directAnswerHeading:
    'How do buyers verify commercial laundromat equipment value during due diligence?',
  directAnswer:
    'Appraise commercial washers and dryers using brand-specific piecewise residual curves rather than straight-line tax depreciation: Tier-1 Speed Queen and Dexter units retain 65%–70% of replacement cost at year 5 and 40%–45% at year 10, while fleets older than 10 years require an explicit 35%–65% 5-year retool CapEx reserve in SBA 7(a) underwriting.',
} as const;

interface MachineScannerPageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

const COMMERCIAL_MACHINE_CATALOG: readonly EquipmentItem2025[] = EQUIPMENT_DATABASE_2025.filter(
  (item) =>
    item.category === 'equipment' &&
    (item.type === 'washer' || item.type === 'dryer' || item.type === 'stack' || item.type === 'combo')
);

function mapCatalogBrandToProfileId(brandName: string): EquipmentBrandId {
  const lower = brandName.toLowerCase();
  if (lower.includes('speed queen')) return 'speed_queen';
  if (lower.includes('dexter')) return 'dexter';
  if (lower.includes('girbau') || lower.includes('continental')) return 'continental_girbau';
  if (lower.includes('huebsch')) return 'huebsch';
  if (lower.includes('unimac')) return 'unimac';
  if (lower.includes('wascomat')) return 'wascomat';
  if (lower.includes('electrolux')) return 'electrolux';
  if (lower.includes('maytag')) return 'maytag';
  if (lower.includes('lg')) return 'lg';
  if (lower.includes('alliance') || lower.includes('ipso')) return 'alliance';
  return 'other';
}

function formatUsd(amount: number): string {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

export default function MachineScannerPage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: MachineScannerPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [machineTypeFilter, setMachineTypeFilter] = useState<'all' | 'washer' | 'dryer'>('all');
  const [selectedBrand, setSelectedBrand] = useState<EquipmentBrandId>('speed_queen');
  const [unitReplacementCost, setUnitReplacementCost] = useState<number>(8_900);
  const [quantity, setQuantity] = useState<number>(12);
  const [ageYears, setAgeYears] = useState<number>(6);
  const [condition, setCondition] = useState<EquipmentConditionId>('good');
  const [selectedModelLabel, setSelectedModelLabel] = useState<string>('Speed Queen SC40 (40lb)');
  const [showPhotoScanner, setShowPhotoScanner] = useState<boolean>(false);

  const diagnosticBrands = useMemo(() => getErrorCodeBrands(), []);

  const handleApplyPhotoToScanner = (payload: ScannerAutoFillPayload) => {
    setSelectedBrand(payload.brandId);
    setSelectedModelLabel(payload.modelLabel);
    if (typeof payload.replacementCostUsd === 'number' && payload.replacementCostUsd >= 500) {
      setUnitReplacementCost(payload.replacementCostUsd);
    }
    if (typeof payload.ageYears === 'number') {
      setAgeYears(Math.max(0, Math.min(22, payload.ageYears)));
    }
    if (payload.condition) {
      setCondition(payload.condition);
    }
  };

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return COMMERCIAL_MACHINE_CATALOG.filter((item) => {
      if (machineTypeFilter === 'washer' && item.type !== 'washer') return false;
      if (
        machineTypeFilter === 'dryer' &&
        item.type !== 'dryer' &&
        item.type !== 'stack' &&
        item.type !== 'combo'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.capacity.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, machineTypeFilter]);

  const appraisal = useMemo(() => {
    const profile = EQUIPMENT_BRAND_PROFILES[selectedBrand];
    const conditionMeta = EQUIPMENT_CONDITION_META[condition];
    const safeQty = Math.max(1, Math.min(200, Math.round(quantity || 1)));
    const safeUnitCost = Math.max(500, Math.round(unitReplacementCost || 500));
    const safeAge = Math.max(0, Math.min(25, Math.round(ageYears || 0)));

    const totalReplacement = safeUnitCost * safeQty;
    const baseResidualRatio = calculatePiecewiseResidualRatio(selectedBrand, safeAge);
    const singleUnitFmv = calculateDepreciatedUnitValue({
      replacementCost: safeUnitCost,
      brand: selectedBrand,
      ageYears: safeAge,
      condition,
    });
    const totalFmv = singleUnitFmv * safeQty;
    const remainingLife = Math.max(0, Number((profile.usefulLife - safeAge).toFixed(1)));
    const annualMaintenance = Math.round(totalReplacement * profile.annualMaintenance);

    let fiveYearRetoolReserve = 0;
    if (safeAge > 10) {
      const yearsBeyondUsefulIn5 = Math.max(0, safeAge + 5 - profile.usefulLife);
      const urgencyFactor = Math.min(1, Math.max(0.35, yearsBeyondUsefulIn5 / 5));
      fiveYearRetoolReserve = Math.round(totalReplacement * 0.65 * urgencyFactor);
    } else if (safeAge > 5 && remainingLife <= 4) {
      const fraction = Math.min(0.4, (5 - remainingLife) * 0.08);
      fiveYearRetoolReserve = Math.round(totalReplacement * fraction);
    }

    return {
      profile,
      conditionMeta,
      safeQty,
      safeUnitCost,
      safeAge,
      totalReplacement,
      effectiveResidualPct: Math.round((totalFmv / totalReplacement) * 100),
      baseResidualPct: Math.round(baseResidualRatio * 100),
      singleUnitFmv,
      totalFmv,
      remainingLife,
      annualMaintenance,
      fiveYearRetoolReserve,
    };
  }, [selectedBrand, unitReplacementCost, quantity, ageYears, condition]);

  const matchedErrorCodes = useMemo(() => {
    const targetBrandLabel = EQUIPMENT_BRAND_PROFILES[selectedBrand].label.toLowerCase();
    const matches = PUBLIC_ERROR_CODES.filter((code) => {
      const m = code.manufacturer.toLowerCase();
      return (
        targetBrandLabel.includes(m) ||
        m.includes(targetBrandLabel.split(' ')[0])
      );
    });
    return (matches.length > 0 ? matches : PUBLIC_ERROR_CODES).slice(0, 4);
  }, [selectedBrand]);

  const handleLoadModelIntoScanner = (item: EquipmentItem2025) => {
    setSelectedBrand(mapCatalogBrandToProfileId(item.brand));
    setUnitReplacementCost(item.pricing.new);
    setSelectedModelLabel(`${item.name} (${item.capacity})`);
  };

  return (
    <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
      <SeoHead
        title={MACHINE_SCANNER_SEO.title}
        description={MACHINE_SCANNER_SEO.description}
        canonicalPath={MACHINE_SCANNER_SEO.canonicalPath}
        jsonLd={buildMachineScannerJsonLd()}
      />
      <Header
        activePath="/machine-scanner"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* Hero & Direct Answer */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Equipment Underwriting Desk</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">11 Commercial Brands</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{COMMERCIAL_MACHINE_CATALOG.length} Indexed CAD Models</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight [text-wrap:balance]">
                Commercial Laundry Machine Scanner &amp; Fleet Residual Lookup
              </h1>
              <p className="text-base text-slate-300 leading-relaxed">
                Verify fair-market equipment value, remaining useful life, G-force extraction tiers, and
                5-year SBA retool CapEx reserves before submitting a Letter of Intent.
              </p>
            </div>
          <div className="flex items-center gap-3 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => setShowPhotoScanner((prev) => !prev)}
                className="px-4 py-2.5 rounded-lg bg-[#0A1628] border border-[#C8A661]/60 text-[#E5C989] text-sm font-semibold hover:bg-[#10203B] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>{showPhotoScanner ? 'Hide Photo Plate Scanner' : 'Scan Plate / Photo (AI)'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/laundromat-valuation-calculator')}
                className="px-4 py-2.5 rounded-lg bg-[#C8A661] text-[#07101F] text-sm font-semibold hover:bg-[#d8b874] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                <span>Open Full Deal Simulator</span>
              </button>
            </div>
          </div>

          <DirectAnswerBox
            heading={MACHINE_SCANNER_SEO.directAnswerHeading}
            summary={MACHINE_SCANNER_SEO.directAnswer}
          />
        </section>

        {showPhotoScanner && (
          <PhotoDiagnosisPanel
            brands={diagnosticBrands}
            onNavigate={onNavigate}
            onApplyToScanner={handleApplyPhotoToScanner}
            title="AI Serial Plate & Equipment Photo Auto-Fill"
            subtitle="Snap a commercial washer/dryer front or rear serial plate. Gemini Vision extracts brand, model, estimated age, condition, and visible wear — then click Load Into Scanner to populate the residual calculator below."
            compact
          />
        )}

        {/* Interactive Fleet Bank Scanner */}
        <section
          aria-labelledby="scanner-calculator-heading"
          className="rounded-xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-800">
            <div>
              <h2 id="scanner-calculator-heading" className="text-xl font-bold text-white">
                01. Live Machine Bank Residual &amp; Retool Appraiser
              </h2>
              <p className="text-sm text-slate-400">
                Active baseline: <span className="text-slate-200 font-medium">{selectedModelLabel}</span>
              </p>
            </div>
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              5-Yr Curve: {Math.round(appraisal.profile.residualAt5 * 100)}% · 10-Yr Curve:{' '}
              {Math.round(appraisal.profile.residualAt10 * 100)}% · Salvage Floor: 12%
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Controls */}
            <div className="lg:col-span-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">Manufacturer Curve</span>
                  <select
                    value={selectedBrand}
                    onChange={(e) => {
                      const next = e.target.value as EquipmentBrandId;
                      setSelectedBrand(next);
                      setSelectedModelLabel(`${EQUIPMENT_BRAND_PROFILES[next].label} Custom Bank`);
                    }}
                    className="w-full rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#C8A661]"
                  >
                    {EQUIPMENT_BRAND_ORDER.map((brandId) => (
                      <option key={brandId} value={brandId}>
                        {EQUIPMENT_BRAND_PROFILES[brandId].label} ({EQUIPMENT_BRAND_PROFILES[brandId].usefulLife}-yr life)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">Physical Condition</span>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as EquipmentConditionId)}
                    className="w-full rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#C8A661]"
                  >
                    {Object.values(EQUIPMENT_CONDITION_META).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label} ({c.multiplier.toFixed(2)}x)
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    New Unit Replacement Cost ($)
                  </span>
                  <input
                    type="number"
                    min={500}
                    max={65000}
                    step={100}
                    value={unitReplacementCost}
                    onChange={(e) => setUnitReplacementCost(Number(e.target.value) || 0)}
                    className="w-full rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#C8A661]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">Machine Count in Bank</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    step={1}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value) || 1)}
                    className="w-full rounded-lg bg-[#07101F] border border-slate-700 px-3 py-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#C8A661]"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="scanner-age-slider" className="font-medium text-slate-300">
                    Installed Serial / Fleet Age
                  </label>
                  <span className="font-mono tabular-nums text-[#E5C989] font-semibold">
                    {appraisal.safeAge} {appraisal.safeAge === 1 ? 'year' : 'years'} old
                  </span>
                </div>
                <input
                  id="scanner-age-slider"
                  type="range"
                  min={0}
                  max={22}
                  step={1}
                  value={appraisal.safeAge}
                  onChange={(e) => setAgeYears(Number(e.target.value))}
                  className="w-full accent-[#C8A661]"
                />
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                  <span>New (0 yr)</span>
                  <span>5 yrs</span>
                  <span>10 yrs</span>
                  <span>15 yrs</span>
                  <span>22 yrs</span>
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                {appraisal.conditionMeta.detail}
              </p>
            </div>

            {/* Appraisal Readout */}
            <div className="lg:col-span-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-[#07101F] border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-400">Depreciated Bank FMV</div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#E5C989]">
                    {formatUsd(appraisal.totalFmv)}
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    {formatUsd(appraisal.singleUnitFmv)} / unit ({appraisal.effectiveResidualPct}% of new)
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-[#07101F] border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-400">New Replacement Cost</div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-white">
                    {formatUsd(appraisal.totalReplacement)}
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    {appraisal.safeQty} units × {formatUsd(appraisal.safeUnitCost)}
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-[#07101F] border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-400">Remaining Useful Life</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-white">
                    {appraisal.remainingLife} yrs
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    {appraisal.profile.usefulLife}-yr commercial benchmark
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-[#07101F] border border-slate-800 space-y-1">
                  <div className="text-xs text-slate-400">5-Year Retool CapEx Reserve</div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums ${
                      appraisal.fiveYearRetoolReserve > 0 ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {formatUsd(appraisal.fiveYearRetoolReserve)}
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    Est. parts/maint: {formatUsd(appraisal.annualMaintenance)}/yr
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-slate-300">
                <span>Need turnkey retool financing or distributor fleet pricing?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/funding')}
                  className="text-[#2BB5B2] hover:text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>Request Commercial Equipment Quote</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Indexed Model Directory */}
        <section aria-labelledby="catalog-directory-heading" className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 id="catalog-directory-heading" className="text-xl font-bold text-white">
                02. Commercial Washer &amp; Dryer Model Reference
              </h2>
              <p className="text-sm text-slate-400">
                Click any model row to load its new replacement cost and manufacturer curve into the scanner above.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-full sm:w-auto">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter model (e.g. SC40, X-600, 60lb)..."
                  aria-label="Filter commercial laundry models"
                  className="w-full sm:w-64 rounded-lg bg-[#0A1628] border border-slate-700 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
                />
              </div>

              <div
                role="group"
                aria-label="Filter by machine type"
                className="flex items-center gap-1 p-1 rounded-lg bg-[#0A1628] border border-slate-800"
              >
                {(['all', 'washer', 'dryer'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMachineTypeFilter(tab)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      machineTypeFilter === tab
                        ? 'bg-[#C8A661] text-[#07101F] font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab === 'all' ? 'All Units' : tab === 'washer' ? 'Washers' : 'Dryers & Stacks'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredModels.length === 0 ? (
            <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-8 text-center space-y-3">
              <p className="text-sm text-slate-300">
                No indexed models matched &ldquo;{searchQuery}&rdquo;. Reset filters to view all{' '}
                {COMMERCIAL_MACHINE_CATALOG.length} commercial washers and dryers.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setMachineTypeFilter('all');
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                Reset Model Filters
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0A1628] border border-slate-800 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3 px-4 font-medium">Model &amp; Manufacturer</th>
                    <th className="py-3 px-4 font-medium">Capacity</th>
                    <th className="py-3 px-4 font-medium text-right">Extraction</th>
                    <th className="py-3 px-4 font-medium text-right">New MSRP</th>
                    <th className="py-3 px-4 font-medium text-right">Refurbished</th>
                    <th className="py-3 px-4 font-medium text-right">Used Market</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {filteredModels.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{item.name}</div>
                        <div className="text-xs text-slate-400">
                          {item.brand} · {item.width}&quot;W × {item.depth}&quot;D
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-200">
                        {item.capacity}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-300">
                        {item.gForce ? `${item.gForce}G` : item.type === 'washer' ? '100–200G' : 'Airflow'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-white font-semibold">
                        {formatUsd(item.pricing.new)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-300">
                        {formatUsd(item.pricing.refurb)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-400">
                        {formatUsd(item.pricing.used)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleLoadModelIntoScanner(item)}
                          className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-[#C8A661] hover:text-[#07101F] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                        >
                          Scan Residual
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Cross-Links: OEM Error Codes + Brand Comparison */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl bg-[#0A1628] border border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-white">
                03. Common {appraisal.profile.label} Field Fault Codes
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/error-codes')}
                className="text-xs font-semibold text-[#2BB5B2] hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>All {PUBLIC_ERROR_CODES.length} Fault Codes</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-slate-800">
              {matchedErrorCodes.map((err) => (
                <div key={err.slug} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      <span className="font-mono text-[#E5C989]">{err.code}</span> — {err.title}
                    </div>
                    <div className="text-xs text-slate-400">
                      {err.manufacturer} · {err.machineType} · ~{err.estimatedRepairTime} min repair
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/error-codes/${err.slug}`)}
                    className="px-3 py-1.5 rounded-md border border-slate-700 hover:border-[#2BB5B2] text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>View Fix</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl bg-[#0A1628] border border-slate-800 p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <div className="text-xs text-slate-400">Head-to-Head Retool Benchmark</div>
              <h2 className="text-lg font-bold text-white">
                Speed Queen vs. Maytag Commercial (2026 Operator &amp; Texas Utility Guide)
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Compare 5- and 10-year resale curves, annual bearing &amp; valve maintenance ratios, and
                Texas municipal water/sewer cost per wash turn before ordering a new fleet.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/equipment/compare/speed-queen-vs-maytag-commercial')}
                className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <span>Compare Speed Queen vs. Maytag</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/laundromat-buildout-calculator')}
                className="px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                Mechanical &amp; Slab Sizing
              </button>
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section aria-labelledby="scanner-faq-heading" className="space-y-4">
          <h2 id="scanner-faq-heading" className="text-xl font-bold text-white">
            04. Equipment Valuation &amp; Inspection FAQs
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {MACHINE_SCANNER_FAQS.map((faq) => (
              <div
                key={faq.question}
                className="rounded-xl bg-[#0A1628] border border-slate-800 p-5 space-y-2"
              >
                <h3 className="text-sm font-bold text-white leading-snug">{faq.question}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
