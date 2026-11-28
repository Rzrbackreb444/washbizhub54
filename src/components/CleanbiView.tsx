import { useMemo, useState } from 'react';
import {
  calculateProjections,
  formatCurrency,
  type LaundryProjection,
  type ResidentialProjection,
} from '../engines/cleanbi-projection-calculator';
import {
  getMarketTierFromIncome,
  inferStoreSize,
  VEND_PRICING_BY_TIER,
  type AddressType,
} from '../engines/cleanbi-benchmarks';
import { getGradeInfo } from '../engines/cleanbi-grades';
import PlacesAddressInput from './PlacesAddressInput';
import LaundromatCompetitorMap from './LaundromatCompetitorMap';
import { CleanbiRadialDial } from './DealVisualCharts';
import type { LatLngPoint, ResolvedPlaceSelection } from '../lib/google-maps';
import type { CleanbiLiveLookupResponse } from '../types/cleanbi-live';

const ADDRESS_TYPE_OPTIONS: { value: AddressType; label: string }[] = [
  { value: 'operating_laundromat', label: 'Operating Laundromat' },
  { value: 'prospective_commercial', label: 'Prospective Commercial Site' },
  { value: 'residential', label: 'Residential Property' },
];

export default function CleanbiView() {
  const [siteAddressInput, setSiteAddressInput] = useState<string>('2100 Ross Ave, Dallas, TX 75201');
  const [activeSiteAddress, setActiveSiteAddress] = useState<string>('2100 Ross Ave, Dallas, TX 75201');
  const [activeSiteLocation, setActiveSiteLocation] = useState<LatLngPoint | null>(null);
  const [selectedSitePlace, setSelectedSitePlace] = useState<ResolvedPlaceSelection | null>(null);
  const [siteLookup, setSiteLookup] = useState<CleanbiLiveLookupResponse | null>(null);
  const [lookupLoading, setLookupLoading] = useState<boolean>(false);
  const [addressType, setAddressType] = useState<AddressType>('operating_laundromat');
  const [cleanbiScore, setCleanbiScore] = useState<number>(82);
  const [sqFt, setSqFt] = useState<number>(2400);
  const [medianIncome, setMedianIncome] = useState<number>(64000);
  const [existingMachines, setExistingMachines] = useState<string>('48');
  const [existingRevenue, setExistingRevenue] = useState<string>('');
  const [propertyValue, setPropertyValue] = useState<string>('420000');

  async function runServerCleanbiLookup(address: string, explicitLocation?: LatLngPoint | null) {
    const trimmed = address.trim();
    if (!trimmed) return;
    setActiveSiteAddress(trimmed);
    if (explicitLocation !== undefined) {
      setActiveSiteLocation(explicitLocation);
    }
    setLookupLoading(true);
    try {
      const resp = await fetch('/api/cleanbi/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: trimmed }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as CleanbiLiveLookupResponse;
        setSiteLookup(data);
        if (data.coordinates) {
          setActiveSiteLocation(data.coordinates);
        }
        if (data.gradeResult) {
          setCleanbiScore(data.gradeResult.score);
          setMedianIncome(data.gradeResult.medianHouseholdIncome);
        }
      }
    } catch {
      // Keep interactive parameters usable even if lookup fails
    } finally {
      setLookupLoading(false);
    }
  }

  const gradeInfo = useMemo(() => getGradeInfo(cleanbiScore), [cleanbiScore]);
  const marketTier = useMemo(() => getMarketTierFromIncome(medianIncome), [medianIncome]);
  const inferredSize = useMemo(
    () => inferStoreSize(sqFt, existingMachines ? Number(existingMachines) : undefined),
    [sqFt, existingMachines]
  );

  const projection = useMemo(() => {
    const parsedMachines = existingMachines.trim() ? Number(existingMachines) : undefined;
    const parsedRev = existingRevenue.trim() ? Number(existingRevenue) : undefined;
    const parsedPropVal = propertyValue.trim() ? Number(propertyValue) : undefined;

    return calculateProjections({
      addressType,
      confidenceScore: cleanbiScore,
      medianIncome,
      isOperatingLaundromat: addressType === 'operating_laundromat',
      existingMachineCount: parsedMachines && parsedMachines > 0 ? parsedMachines : undefined,
      existingRevenue: parsedRev && parsedRev > 0 ? parsedRev : undefined,
      sqFt: sqFt > 0 ? sqFt : undefined,
      propertyValue: parsedPropVal && parsedPropVal > 0 ? parsedPropVal : undefined,
    });
  }, [addressType, cleanbiScore, medianIncome, existingMachines, existingRevenue, sqFt, propertyValue]);

  const tierPricing = VEND_PRICING_BY_TIER[marketTier];
  const isLaundry = projection.isBusinessProjection;
  const laundryProj = isLaundry ? (projection as LaundryProjection) : null;
  const resProj = !isLaundry ? (projection as ResidentialProjection) : null;

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
          CLEANBI Site Prospector & Valuation Engine
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Benchmark-backed revenue, EBITDA, valuation multiple, and live Google Maps competitor mapping calibrated to store size and household income.
        </p>
      </div>

      {/* Live Google Maps Address Search & Nearby Laundromat Competitor Map */}
      <section className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = siteAddressInput.trim();
            if (!trimmed) return;
            const matchedLoc =
              selectedSitePlace?.formattedAddress === trimmed
                ? selectedSitePlace.location
                : null;
            void runServerCleanbiLookup(trimmed, matchedLoc);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <label htmlFor="cleanbi-prospector-address" className="sr-only">
            Search U.S. deal address to map nearby laundromats
          </label>
          <PlacesAddressInput
            id="cleanbi-prospector-address"
            value={siteAddressInput}
            onChange={(val) => {
              setSiteAddressInput(val);
              setSelectedSitePlace(null);
            }}
            onSelectPlace={(place) => {
              setSelectedSitePlace(place);
              void runServerCleanbiLookup(place.formattedAddress, place.location);
            }}
            showPinIcon
            placeholder="Search any U.S. laundromat address or market..."
            className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm text-[#0A1628] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
          />
          <button
            type="submit"
            disabled={lookupLoading}
            className="min-h-[42px] px-5 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0"
          >
            {lookupLoading ? 'Running CLEANBI™...' : 'Map Site & Competitors'}
          </button>
        </form>

        {siteLookup && (
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#0A1628]">
                {siteLookup.enrichmentMode === 'live_google_maps'
                  ? 'Live Google Maps 1 / 3 / 5-Mile Competitor Audit'
                  : 'Server CLEANBI™ Lookup Status'}
              </span>
              {siteLookup.coordinates && (
                <span className="font-mono text-slate-500 tabular-nums">
                  {siteLookup.coordinates.lat.toFixed(5)}, {siteLookup.coordinates.lng.toFixed(5)}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">{siteLookup.statusMessage}</p>
            {siteLookup.radiusCounts && (
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">1-Mile Radius</div>
                  <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                    {siteLookup.radiusCounts.within1Mile}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">3-Mile Radius</div>
                  <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                    {siteLookup.radiusCounts.within3Miles}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">5-Mile Radius</div>
                  <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                    {siteLookup.radiusCounts.within5Miles}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <LaundromatCompetitorMap
          address={activeSiteAddress}
          resolvedLocation={activeSiteLocation}
          radiusMiles={1.5}
          title="Broker CLEANBI™ Site & Competitor Radar"
        />
      </section>

      {/* Input & Grade Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Panel */}
        <section className="lg:col-span-5 border border-slate-200 rounded-lg bg-white p-6 space-y-5">
          <h2 className="text-sm font-semibold text-[#0A1628]">Site Parameters</h2>

          <div>
            <label htmlFor="cb-type" className="block text-xs font-medium text-slate-700 mb-1.5">
              Property Classification
            </label>
            <select
              id="cb-type"
              value={addressType}
              onChange={(e) => setAddressType(e.target.value as AddressType)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            >
              {ADDRESS_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="cb-score" className="text-xs font-medium text-slate-700">
                CLEANBI Composite Score
              </label>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#0A1628]">
                {cleanbiScore} / 100
              </span>
            </div>
            <input
              id="cb-score"
              type="range"
              min={15}
              max={100}
              value={cleanbiScore}
              onChange={(e) => setCleanbiScore(Number(e.target.value))}
              className="w-full accent-[#0A1628]"
            />
            <div className="mt-1 flex justify-between text-xs text-slate-500">
              <span>Needs Work (&lt;55)</span>
              <span>C (55+)</span>
              <span>B (70+)</span>
              <span>A (85+)</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="cb-sqft" className="block text-xs font-medium text-slate-700 mb-1.5">
                Store Sq Ft
              </label>
              <input
                id="cb-sqft"
                type="number"
                min={500}
                max={12000}
                step={100}
                value={sqFt}
                onChange={(e) => setSqFt(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>

            <div>
              <label htmlFor="cb-income" className="block text-xs font-medium text-slate-700 mb-1.5">
                Median Income ($)
              </label>
              <input
                id="cb-income"
                type="number"
                min={20000}
                max={200000}
                step={2500}
                value={medianIncome}
                onChange={(e) => setMedianIncome(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>
          </div>

          {addressType !== 'residential' ? (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="cb-machines" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Machine Count (optional)
                </label>
                <input
                  id="cb-machines"
                  type="number"
                  min={0}
                  max={200}
                  value={existingMachines}
                  onChange={(e) => setExistingMachines(e.target.value)}
                  placeholder="Auto from sq ft"
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div>
                <label htmlFor="cb-rev" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Actual Annual Rev ($)
                </label>
                <input
                  id="cb-rev"
                  type="number"
                  min={0}
                  step={5000}
                  value={existingRevenue}
                  onChange={(e) => setExistingRevenue(e.target.value)}
                  placeholder="Optional override"
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="cb-propval" className="block text-xs font-medium text-slate-700 mb-1.5">
                Estimated Property Value ($)
              </label>
              <input
                id="cb-propval"
                type="number"
                min={50000}
                step={10000}
                value={propertyValue}
                onChange={(e) => setPropertyValue(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-1">
            <span>Profile: {inferredSize}</span>
            <span aria-hidden="true">·</span>
            <span>Market Tier: {marketTier}</span>
            <span aria-hidden="true">·</span>
            <span>Confidence: {projection.confidenceLevel.replace('_', ' ')}</span>
          </div>
        </section>

        {/* Results Column */}
        <section className="lg:col-span-7 space-y-6">
          {/* Grade Summary Bar with Radial Score Dial */}
          <div className="border border-slate-200 rounded-lg bg-[#1B365D] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-2">
              <CleanbiRadialDial
                score={cleanbiScore}
                grade={gradeInfo.grade}
                label={gradeInfo.label}
                color={gradeInfo.color}
              />
              <p className="text-xs text-white/80 max-w-xl">{gradeInfo.description}</p>
            </div>
            <div className="shrink-0 text-left sm:text-right border-t sm:border-t-0 sm:border-l border-white/15 pt-3 sm:pt-0 sm:pl-5">
              <div className="text-xs text-white/60">Opportunity Rating</div>
              <div className="text-sm font-bold text-[#C8A661] mt-0.5">
                {gradeInfo.opportunity}
              </div>
              <div className="text-[11px] font-mono text-[#2BB3A3] mt-1">
                {marketTier} Market Tier
              </div>
            </div>
          </div>

          {laundryProj && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
                <div className="p-5 space-y-2.5">
                  <div className="text-xs font-medium text-slate-500">Projected Annual Revenue</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#1B365D]">
                    {formatCurrency(laundryProj.annualRevenue.avg)}
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden relative">
                      <div className="h-full bg-[#2BB3A3] rounded-full" style={{ width: '68%' }} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>Low {formatCurrency(laundryProj.annualRevenue.low)}</span>
                      <span>High {formatCurrency(laundryProj.annualRevenue.high)}</span>
                    </div>
                  </div>
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="text-xs font-medium text-slate-500">
                    Valuation ({laundryProj.valuation.method})
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#C8A661]">
                    {formatCurrency(laundryProj.valuation.avg)}
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden relative">
                      <div className="h-full bg-[#1B365D] rounded-full" style={{ width: '64%' }} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>Low {formatCurrency(laundryProj.valuation.low)}</span>
                      <span>High {formatCurrency(laundryProj.valuation.high)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
                <div className="p-4">
                  <div className="text-xs text-slate-500">Est. EBITDA</div>
                  <div className="mt-1 text-base font-semibold font-mono tabular-nums text-emerald-700">
                    {formatCurrency(laundryProj.ebitda.avg)}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">ROI Potential</div>
                  <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[#0A1628]">
                    {laundryProj.roiPotential.avg}%
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">Blended TPD</div>
                  <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[#0A1628]">
                    {laundryProj.tpd.avg}x / day
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">Machine Mix</div>
                  <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[#0A1628]">
                    {laundryProj.washerCount.typical}W / {laundryProj.dryerCount.typical}D
                  </div>
                </div>
              </div>

              {/* Tier Vend Pricing Benchmarks */}
              <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#0A1628]">
                    Recommended Vend Pricing ({marketTier} market tier)
                  </h3>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    Avg vend {formatCurrency(laundryProj.avgVendPrice)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-sm">
                  {[
                    ['Top Load', tierPricing.topLoadWasher.typical],
                    ['20 lb Front', tierPricing.frontLoad20lb.typical],
                    ['40 lb Front', tierPricing.frontLoad40lb.typical],
                    ['60 lb Front', tierPricing.frontLoad60lb.typical],
                    ['80 lb Front', tierPricing.frontLoad80lb.typical],
                  ].map(([label, price]) => (
                    <div key={String(label)} className="p-3.5">
                      <div className="text-xs text-slate-500">{label}</div>
                      <div className="mt-1 font-mono font-semibold tabular-nums text-[#0A1628]">
                        ${Number(price).toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {resProj && (
            <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
              <div className="p-5">
                <div className="text-xs text-slate-500">Estimated Property Value</div>
                <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  {formatCurrency(resProj.estimatedValue.avg)}
                </div>
              </div>
              <div className="p-5">
                <div className="text-xs text-slate-500">Annual Rent Potential</div>
                <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-emerald-700">
                  {formatCurrency(resProj.annualRentPotential.avg)}
                </div>
              </div>
              <div className="p-5">
                <div className="text-xs text-slate-500">Cap Rate / Cash-on-Cash</div>
                <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  {resProj.capRate.avg}% / {resProj.cashOnCashReturn.avg}%
                </div>
              </div>
            </div>
          )}

          <p className="text-xs text-slate-500">{projection.disclaimer}</p>
        </section>
      </div>
    </div>
  );
}
