import { useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  FileImage,
  PhoneCall,
  X,
} from 'lucide-react';
import {
  BIZBUYSELL_2026_BENCHMARKS,
  GSE_CONTACT,
  GSE_CRM_INTAKE_URL,
  GSE_VALUE_FLYER_IMAGE,
} from '../config/grand-stage-exits';

export interface BizBuySellBenchmarksCardProps {
  variant?: 'dark' | 'light';
  compact?: boolean;
  showFlyerPreview?: boolean;
  crmIntakeUrl?: string;
}

export default function BizBuySellBenchmarksCard({
  variant = 'light',
  compact = false,
  showFlyerPreview = false,
  crmIntakeUrl = GSE_CRM_INTAKE_URL,
}: BizBuySellBenchmarksCardProps) {
  const [flyerModalOpen, setFlyerModalOpen] = useState(false);
  const isDark = variant === 'dark';

  return (
    <>
      <section
        data-testid="bizbuysell-2026-benchmarks"
        aria-label="2025/2026 BizBuySell Laundromat Market Benchmarks"
        className={`rounded-xl border overflow-hidden ${
          isDark
            ? 'bg-[#0F1E36] border-[#C59B5F]/45 text-white shadow-xl'
            : 'bg-white border-slate-200 text-[#0A1628] shadow-xs'
        }`}
      >
        <div
          className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${
            isDark
              ? 'bg-[#0B172B] border-[#C59B5F]/30'
              : 'bg-[#F8FAFC] border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <BarChart3
              className={`w-4 h-4 shrink-0 ${isDark ? 'text-[#C59B5F]' : 'text-[#1B7A78]'}`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-[#C59B5F]' : 'text-[#9E7C38]'
                }`}
              >
                Verified Market Telemetry · BizBuySell Closed Sales &amp; 2026 Data
              </div>
              <h3
                className={`text-sm sm:text-base font-extrabold leading-tight ${
                  isDark ? 'text-white' : 'text-[#0A1628]'
                }`}
              >
                2025/2026 Laundromat Sale Price &amp; Multiple Benchmarks
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {showFlyerPreview && (
              <button
                type="button"
                onClick={() => setFlyerModalOpen(true)}
                className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  isDark
                    ? 'border-[#C59B5F]/50 bg-[#0A1628] text-[#E5C989] hover:bg-[#C59B5F] hover:text-[#0A1628]'
                    : 'border-slate-300 bg-white text-[#0A1628] hover:border-[#0A1628]'
                }`}
              >
                <FileImage className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>View Market Flyer</span>
              </button>
            )}
            <a
              href={crmIntakeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`px-3 py-1.5 rounded-md text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                isDark
                  ? 'bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628]'
                  : 'bg-[#0A1628] hover:bg-[#1B365D] text-white'
              }`}
            >
              <span>Official Seller Intake</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className={compact ? 'p-4' : 'p-5'}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {BIZBUYSELL_2026_BENCHMARKS.map((row) => (
              <div
                key={row.label}
                className={`rounded-lg border p-3.5 space-y-1 ${
                  isDark
                    ? 'bg-[#081121] border-slate-700/80'
                    : 'bg-[#F8FAFC] border-slate-200'
                }`}
              >
                <div
                  className={`text-[11px] font-semibold leading-snug ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {row.label}
                </div>
                <div
                  className={`font-mono font-extrabold tabular-nums leading-tight ${
                    compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
                  } ${
                    row.emphasis === 'gold'
                      ? isDark
                        ? 'text-[#E5C989]'
                        : 'text-[#9E7C38]'
                      : row.emphasis === 'emerald'
                        ? isDark
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                        : isDark
                          ? 'text-white'
                          : 'text-[#0A1628]'
                  }`}
                >
                  {row.value}
                </div>
                <div
                  className={`text-[11px] leading-snug ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {row.note}
                </div>
              </div>
            ))}
          </div>

          <div
            className={`mt-3.5 pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${
              isDark
                ? 'border-slate-800 text-slate-300'
                : 'border-slate-200 text-slate-600'
            }`}
          >
            <span>
              <strong className={isDark ? 'text-white' : 'text-[#0A1628]'}>
                {GSE_CONTACT.brokerName}
              </strong>{' '}
              · {GSE_CONTACT.brokerRoleLine}
            </span>
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
              <a
                href={GSE_CONTACT.deskPhoneHref}
                className={`inline-flex items-center gap-1 font-bold hover:underline ${
                  isDark ? 'text-[#E5C989]' : 'text-[#0A1628]'
                }`}
              >
                <PhoneCall className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>GSE Desk {GSE_CONTACT.deskPhoneDisplay}</span>
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={GSE_CONTACT.directPhoneHref}
                className={`font-bold hover:underline ${
                  isDark ? 'text-slate-200' : 'text-[#1B7A78]'
                }`}
              >
                Direct {GSE_CONTACT.directPhoneDisplay}
              </a>
              <span aria-hidden="true">·</span>
              <span>{GSE_CONTACT.tagline}</span>
            </span>
          </div>
        </div>
      </section>

      {/* Optional Official Grand Stage Exits Valuation Flyer Preview Modal */}
      {flyerModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Grand Stage Exits 2026 Laundromat Valuation Benchmarks Flyer"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setFlyerModalOpen(false)}
        >
          <div
            className="relative max-w-xl w-full max-h-[90vh] bg-white rounded-xl overflow-hidden shadow-2xl border border-[#C59B5F]/60 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#0A1628] text-white flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#E5C989]">
                Grand Stage Exits · 2025/2026 BizBuySell Laundromat Benchmarks
              </span>
              <button
                type="button"
                aria-label="Close market flyer preview"
                onClick={() => setFlyerModalOpen(false)}
                className="p-1.5 rounded-md hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-y-auto p-3 bg-[#F8FAFC]">
              <img
                src={GSE_VALUE_FLYER_IMAGE}
                alt="Grand Stage Exits — What Is Your Laundromat Worth? 2025 closed sales median $287,000, 4.12x SDE multiple, 91% of asking price, 2026 medians Texas $560k, Florida $500k, New York up to $650k"
                className="w-full h-auto rounded-lg border border-slate-200"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
