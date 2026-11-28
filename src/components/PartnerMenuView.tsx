import { useMemo, useState } from 'react';
import { ArrowUpRight, FileText } from 'lucide-react';
import { calculateReferralFee } from '../engines/broker-underwriting';
import type { WorkspaceSection } from '../types/washbiz';
import type { UnderwritingTab } from './UnderwritingBovView';

type TrackFilter = 'all' | 'Core' | 'Specialty' | 'Co-Broker';

interface PartnerLane {
  name: string;
  track: 'Core' | 'Specialty' | 'Co-Broker';
  summary: string;
  targetSection: WorkspaceSection;
  underwritingTab?: UnderwritingTab;
  actionLabel: string;
}

const PARTNER_LANES: PartnerLane[] = [
  {
    name: 'Acquisition & Commercial Funding',
    track: 'Core',
    summary:
      'SBA 7(a)/504, commercial real estate (CRE), equipment loans, and working capital. Pre-qualifying buyers before LOI prevents deals from dying in underwriting.',
    targetSection: 'markets',
    actionLabel: 'Open Funding Programs',
  },
  {
    name: 'Exit Strategy & Pre-Sale Prep',
    track: 'Core',
    summary:
      'Prepares owners 6–18 months out by cleaning up P&Ls and tax returns, extending short leases, adjusting vend pricing, and trimming utility ratios to lift multiples.',
    targetSection: 'underwriting',
    underwritingTab: 'bov',
    actionLabel: 'Open Exit Simulator',
  },
  {
    name: 'Store Evaluations & Due Diligence',
    track: 'Core',
    summary:
      'Verifies true gross revenue via water, sewer, and gas bills; audits local demographics and competition; validates SDE and EBITDA for buyers and lenders.',
    targetSection: 'underwriting',
    underwritingTab: 'water',
    actionLabel: 'Open Water-Bill Audit',
  },
  {
    name: 'Buyer Consulting & Turnaround',
    track: 'Core',
    summary:
      'Guides first-time buyers and operators on Day-1 operations, vend pricing strategy, Wash-Dry-Fold (WDF) expansion, commercial accounts, and store turnarounds.',
    targetSection: 'calculators',
    actionLabel: 'Open Calculators',
  },
  {
    name: 'Equipment Audits & Retooling',
    track: 'Specialty',
    summary:
      'Assesses machine life, boilers, drains, and electrical capacity, then routes retool and new-equipment needs through the AAdvantage distributor channel.',
    targetSection: 'catalog',
    actionLabel: 'Open 2025 Equipment',
  },
  {
    name: 'Lease Review & Landlord Prep',
    track: 'Specialty',
    summary:
      'Evaluates remaining lease term (targeting 10+ years with options), rent-to-revenue ratios, and CAM/NNN terms, while packaging buyer resumes for landlord approval.',
    targetSection: 'underwriting',
    underwritingTab: 'bov',
    actionLabel: 'Open Lease & BOV',
  },
  {
    name: 'Broker Opinion of Value (BOV)',
    track: 'Specialty',
    summary:
      'Provides comp-backed pricing reality checks across zombie mats, modernized high-spin stores, and real-estate-included deals so brokers win realistic listings.',
    targetSection: 'underwriting',
    underwritingTab: 'bov',
    actionLabel: 'Run Comp BOV',
  },
  {
    name: 'Mechanical & Store Inspections',
    track: 'Specialty',
    summary:
      'Conducts hands-on or remote-video inspections of machines and mechanical rooms to catch major capital surprises early and give sellers a pre-listing punch list.',
    targetSection: 'underwriting',
    underwritingTab: 'inspection',
    actionLabel: 'Open Inspection List',
  },
  {
    name: 'Verified Buyer Distribution',
    track: 'Co-Broker',
    summary:
      'Taps an 84,000+ laundromat community and segmented buyer list to match funded, location-specific buyers directly to active GSE co-broker listings.',
    targetSection: 'broker-desk',
    actionLabel: 'Open Buyer Desk',
  },
];

const PARTNER_PDF_PATH =
  '/assets/aistudio/WashBizHub___Laundromat_Specialty_Partner_Menu_ecae70a5.pdf';

function fmtUSD(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(val);
}

export default function PartnerMenuView({
  onNavigate,
}: {
  onNavigate: (section: WorkspaceSection, subTab?: UnderwritingTab) => void;
}) {
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [engagementFee, setEngagementFee] = useState<number>(12500);
  const [referralRate, setReferralRate] = useState<number>(25);

  const visibleLanes = useMemo(() => {
    if (trackFilter === 'all') return PARTNER_LANES;
    return PARTNER_LANES.filter((l) => l.track === trackFilter);
  }, [trackFilter]);

  const payout = useMemo(
    () => calculateReferralFee(engagementFee, referralRate),
    [engagementFee, referralRate]
  );

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4">
          <div className="w-20 h-20 rounded-lg border border-slate-200 bg-white overflow-hidden shrink-0 flex items-center justify-center">
            <img
              src="/assets/aistudio/wbh_logo_cemoressed_940410d5.png"
              alt="WashBizHub Official Logo"
              className="w-full h-full object-contain scale-125"
            />
          </div>
          <div>
            <div className="text-xs font-semibold text-[#C8A661]">
              Grand Stage Exits · Specialty Vertical Partner Overview
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0A1628]">
              Laundromat Advisory, Funding &amp; Deal Support Menu
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              WashBizHub (84,000+ Facebook Community) · Partner Contact: thelaundromatfb@gmail.com
            </p>
          </div>
        </div>

        <a
          href={PARTNER_PDF_PATH}
          download="WashBizHub_Laundromat_Specialty_Partner_Menu.pdf"
          className="min-h-[38px] px-4 py-2 rounded-md bg-[#0A1628] text-white text-sm font-medium hover:bg-[#132542] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <FileText className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
          <span>Download Partner PDF</span>
        </a>
      </div>

      {/* Filter Bar */}
      <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
        {(['all', 'Core', 'Specialty', 'Co-Broker'] as TrackFilter[]).map((track) => (
          <button
            key={track}
            type="button"
            onClick={() => setTrackFilter(track)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors ${
              trackFilter === track ? 'bg-[#0A1628] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {track === 'all' ? 'All 9 Lanes' : track}
          </button>
        ))}
      </div>

      {/* Service Lanes Table */}
      <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-[#0A1628] text-white text-xs font-medium">
              <th className="py-3.5 px-4">Service Lane</th>
              <th className="py-3.5 px-4">Track</th>
              <th className="py-3.5 px-4">How It Supports Deals & Clients</th>
              <th className="py-3.5 px-4 text-right">Tool</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visibleLanes.map((lane) => (
              <tr key={lane.name} className="hover:bg-slate-50/70">
                <td className="py-3.5 px-4 font-semibold text-[#0A1628] whitespace-nowrap">
                  {lane.name}
                </td>
                <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                  <span
                    className={
                      lane.track === 'Core'
                        ? 'text-emerald-700'
                        : lane.track === 'Co-Broker'
                          ? 'text-[#C8A661]'
                          : 'text-[#0A1628]'
                    }
                  >
                    {lane.track}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-slate-600">{lane.summary}</td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onNavigate(lane.targetSection, lane.underwritingTab)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A1628] hover:text-[#C8A661]"
                  >
                    <span>{lane.actionLabel}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 25% Internal Broker Referral Program Calculator */}
      <section className="border border-slate-200 rounded-lg bg-white p-6 space-y-5">
        <div className="border-b border-slate-200 pb-4">
          <h2 className="text-base font-bold text-[#0A1628]">
            Internal Broker Referral Program (25% Partner Fee)
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Loop WashBizHub in on any laundromat buyer or seller needing funding, exit prep, water-bill underwriting, valuation, or consulting — brokerage relationship protected, 25% referral fee paid on closed engagements.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
          <div className="md:col-span-4">
            <label htmlFor="ref-fee" className="block text-xs font-medium text-slate-700 mb-1.5">
              Closed Advisory / Funding Fee ($)
            </label>
            <input
              id="ref-fee"
              type="number"
              min="0"
              step="500"
              value={engagementFee}
              onChange={(e) => setEngagementFee(Number(e.target.value) || 0)}
              className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="ref-rate" className="block text-xs font-medium text-slate-700 mb-1.5">
              Partner Split (%)
            </label>
            <input
              id="ref-rate"
              type="number"
              min="0"
              max="50"
              step="1"
              value={referralRate}
              onChange={(e) => setReferralRate(Number(e.target.value) || 0)}
              className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          </div>

          <div className="md:col-span-5 grid grid-cols-2 border border-slate-200 rounded-lg divide-x divide-slate-200 bg-slate-50/60">
            <div className="p-3.5">
              <div className="text-xs text-slate-500">GSE Broker Payout</div>
              <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-700">
                {fmtUSD(payout.partnerPayout)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-xs text-slate-500">WashBizHub Net</div>
              <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-[#0A1628]">
                {fmtUSD(payout.netRetained)}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
