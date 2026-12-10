import { Check, Lock, Plus, RotateCcw, ShieldAlert } from 'lucide-react';
import {
  BOOKS_VERIFICATION_META,
  EQUIPMENT_AGE_META,
  gradeToCleanbiBand,
  LEASE_TERM_META,
  VALUE_ADD_CHIPS_META,
  type BooksVerificationMode,
  type CleanbiGradeBand,
  type DealLeversState,
  type EquipmentAgeBand,
  type LeaseTermBand,
  type SyncedCleanbiLocation,
  type ValueAddChipId,
} from '../engines/active-deal-pricing';
import {
  MAX_MANAGER_SALARY,
  MAX_REAL_ESTATE_VALUE,
  MIN_REAL_ESTATE_VALUE,
  REAL_ESTATE_SBA_TERM_YEARS,
} from '../engines/deal-simulator-pro';

interface DealLeversPanelProps {
  levers: DealLeversState;
  syncedLocation: SyncedCleanbiLocation | null;
  managerSalaryAnnual: number;
  onChangeManagerSalary: (nextSalary: number) => void;
  onUpdateLevers: (patch: Partial<DealLeversState>) => void;
  onToggleChip: (chipId: ValueAddChipId) => void;
  compact?: boolean;
  isProLocked?: boolean;
  onRequestUpgrade?: (
    featureLabel: string,
    preferredTier?: 'pro_monthly' | 'broker_elite'
  ) => void;
}

const CLEANBI_OPTIONS: { id: CleanbiGradeBand; label: string; delta: string }[] = [
  { id: 'A', label: 'A-Grade', delta: '+0.35x' },
  { id: 'B', label: 'B-Grade', delta: 'Base' },
  { id: 'C', label: 'C-Grade', delta: '-0.35x' },
];

const EQUIPMENT_ORDER: EquipmentAgeBand[] = ['0_5', '6_10', '11_15', '15_plus'];
const LEASE_ORDER: LeaseTermBand[] = ['10_plus', '5_9', 'under_5'];
const BOOKS_ORDER: BooksVerificationMode[] = ['card_verified', 'hybrid', 'coin_unverified'];
const VALUE_ADD_ORDER: ValueAddChipId[] = [
  'real_estate_included',
  'wdf',
  'pickup_delivery',
  'vend_price_lift',
  'dexter_retool',
];

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function DealLeversPanel({
  levers,
  syncedLocation,
  managerSalaryAnnual,
  onChangeManagerSalary,
  onUpdateLevers,
  onToggleChip,
  compact = false,
  isProLocked = false,
  onRequestUpgrade,
}: DealLeversPanelProps) {
  const realEstateActive = !isProLocked && levers.valueAddChips.includes('real_estate_included');
  const syncedBand = syncedLocation ? gradeToCleanbiBand(syncedLocation.grade) : null;

  function handleLeverUpdate(patch: Partial<DealLeversState>, featureLabel: string) {
    if (isProLocked) {
      onRequestUpgrade?.(featureLabel, 'pro_monthly');
      return;
    }
    onUpdateLevers(patch);
  }

  function handleChipClick(chipId: ValueAddChipId) {
    if (isProLocked) {
      onRequestUpgrade?.(
        chipId === 'real_estate_included'
          ? '25-Year Real Estate Amortization & Value-Add Levers'
          : 'Value-Add Deal Levers',
        'pro_monthly'
      );
      return;
    }
    onToggleChip(chipId);
  }

  function handleManagerSalaryChange(nextVal: number) {
    if (isProLocked) {
      onRequestUpgrade?.('EBITDA & Manager Salary Modeling', 'pro_monthly');
      return;
    }
    onChangeManagerSalary(nextVal);
  }

  return (
    <section
      aria-label="Real-World Deal Levers"
      className={`bg-white border rounded-lg ${
        isProLocked ? 'border-[#C8A661]/60' : 'border-slate-200'
      } ${compact ? 'p-4 sm:p-5 space-y-4' : 'p-5 space-y-4'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[#1B365D] inline-flex items-center gap-1.5">
              {isProLocked && <Lock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />}
              <span>Real-World Deal Levers &amp; EBITDA Controls</span>
            </h3>
            {isProLocked && (
              <span className="text-[11px] font-bold text-[#9A7A3A] bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                Pro Feature
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Shift risk factors, Manager Salary, and value-add levers to update SDE/EBITDA, CapEx reserve, DSCR, and 25-yr Real Estate amortization live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isProLocked && (
            <>
              <button
                type="button"
                onClick={() =>
                  onRequestUpgrade?.('Real-World Multiple Levers & Value-Add Chips', 'pro_monthly')
                }
                className="min-h-[42px] lg:min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold whitespace-nowrap transition-colors"
              >
                Unlock Pro ($149/mo)
              </button>
              <button
                type="button"
                onClick={() =>
                  onRequestUpgrade?.('Broker / Elite White-Label Suite', 'broker_elite')
                }
                className="min-h-[42px] lg:min-h-[34px] px-3.5 py-1.5 rounded-md border border-[#1B365D]/30 hover:bg-[#F4F7FA] text-[#1B365D] text-xs font-semibold whitespace-nowrap transition-colors"
              >
                Broker ($399/mo)
              </button>
            </>
          )}
          {!isProLocked && syncedLocation && levers.cleanbiOverridden && syncedBand && (
            <button
              type="button"
              onClick={() =>
                onUpdateLevers({ cleanbiBand: syncedBand, cleanbiOverridden: false })
              }
              className="min-h-[40px] lg:min-h-0 px-2.5 lg:px-0 text-xs font-semibold text-[#1B365D] hover:text-[#2BB3A3] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Restore synced {syncedLocation.grade}</span>
            </button>
          )}
        </div>
      </div>

      {/* 1. CLEANBI™ Location Multiplier + Books Verification */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 inline-flex items-center gap-1">
              {isProLocked && <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />}
              <span>CLEANBI™ Location Multiplier</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              {syncedLocation
                ? levers.cleanbiOverridden
                  ? `Testing ${levers.cleanbiBand} (Synced ${syncedLocation.grade})`
                  : `Auto-synced (${syncedLocation.grade} · ${syncedLocation.score})`
                : 'Scenario Mode'}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="CLEANBI Location Multiplier"
            className="grid grid-cols-3 gap-1 p-1 bg-[#F4F7FA] border border-slate-200 rounded-md"
          >
            {CLEANBI_OPTIONS.map((opt) => {
              const active = levers.cleanbiBand === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() =>
                    handleLeverUpdate(
                      {
                        cleanbiBand: opt.id,
                        cleanbiOverridden: Boolean(syncedBand && opt.id !== syncedBand),
                      },
                      'CLEANBI™ Location Multiplier Override'
                    )
                  }
                  className={`min-h-[44px] md:min-h-[36px] px-1.5 sm:px-2 py-1.5 rounded text-[11px] sm:text-xs font-semibold leading-tight text-center transition-colors min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] ${
                    active
                      ? 'bg-[#1B365D] text-white'
                      : isProLocked
                        ? 'text-slate-500 hover:text-[#1B365D] hover:bg-white/80'
                        : 'text-slate-600 hover:text-[#1B365D] hover:bg-white/80'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`ml-1 font-mono text-[10px] ${
                      active ? 'text-[#C8A661]' : 'text-slate-400'
                    }`}
                  >
                    {opt.delta}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 inline-flex items-center gap-1">
              {isProLocked && <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />}
              <span>Books &amp; Payment System</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              {BOOKS_VERIFICATION_META[levers.booksVerification].multipleDelta >= 0 ? '+' : ''}
              {BOOKS_VERIFICATION_META[levers.booksVerification].multipleDelta.toFixed(2)}x
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Books and Payment System"
            className="grid grid-cols-3 gap-1 p-1 bg-[#F4F7FA] border border-slate-200 rounded-md"
          >
            {BOOKS_ORDER.map((mode) => {
              const meta = BOOKS_VERIFICATION_META[mode];
              const active = levers.booksVerification === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() =>
                    handleLeverUpdate(
                      { booksVerification: mode },
                      'Books & Payment Verification Multiple Lever'
                    )
                  }
                  className={`min-h-[44px] md:min-h-[36px] px-1.5 sm:px-2 py-1.5 rounded text-[11px] sm:text-xs font-semibold leading-tight text-center transition-colors min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] ${
                    active
                      ? 'bg-[#1B365D] text-white'
                      : isProLocked
                        ? 'text-slate-500 hover:text-[#1B365D] hover:bg-white/80'
                        : 'text-slate-600 hover:text-[#1B365D] hover:bg-white/80'
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Equipment Age & Remaining Lease Term */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 inline-flex items-center gap-1">
              {isProLocked && <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />}
              <span>Equipment Age &amp; Fleet Health</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              {EQUIPMENT_AGE_META[levers.equipmentAge].multipleDelta >= 0 ? '+' : ''}
              {EQUIPMENT_AGE_META[levers.equipmentAge].multipleDelta.toFixed(2)}x
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Equipment Age and Fleet Health"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-[#F4F7FA] border border-slate-200 rounded-md"
          >
            {EQUIPMENT_ORDER.map((band) => {
              const meta = EQUIPMENT_AGE_META[band];
              const active = levers.equipmentAge === band;
              return (
                <button
                  key={band}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() =>
                    handleLeverUpdate(
                      { equipmentAge: band },
                      'Equipment Age & CapEx Reserve Lever'
                    )
                  }
                  className={`min-h-[44px] md:min-h-[36px] px-2 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] ${
                    active
                      ? 'bg-[#1B365D] text-white'
                      : isProLocked
                        ? 'text-slate-500 hover:text-[#1B365D] hover:bg-white/80'
                        : 'text-slate-600 hover:text-[#1B365D] hover:bg-white/80'
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 inline-flex items-center gap-1">
              {isProLocked && <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />}
              <span>Remaining Lease Term</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              {realEstateActive
                ? 'Owner-Occupied (25-Yr SBA)'
                : `${LEASE_TERM_META[levers.leaseTerm].multipleDelta >= 0 ? '+' : ''}${LEASE_TERM_META[levers.leaseTerm].multipleDelta.toFixed(2)}x`}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Remaining Lease Term"
            className="grid grid-cols-3 gap-1 p-1 bg-[#F4F7FA] border border-slate-200 rounded-md"
          >
            {LEASE_ORDER.map((band) => {
              const meta = LEASE_TERM_META[band];
              const active = !realEstateActive && levers.leaseTerm === band;
              return (
                <button
                  key={band}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={realEstateActive}
                  onClick={() =>
                    handleLeverUpdate(
                      { leaseTerm: band },
                      'Remaining Lease Term & SBA Haircut Lever'
                    )
                  }
                  className={`min-h-[44px] md:min-h-[36px] px-1.5 sm:px-2 py-1.5 rounded text-[11px] sm:text-xs font-semibold leading-tight text-center transition-colors min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] disabled:opacity-50 ${
                    active
                      ? band === 'under_5'
                        ? 'bg-red-700 text-white'
                        : 'bg-[#1B365D] text-white'
                      : isProLocked
                        ? 'text-slate-500 hover:text-[#1B365D] hover:bg-white/80'
                        : 'text-slate-600 hover:text-[#1B365D] hover:bg-white/80'
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>
          {!realEstateActive && levers.leaseTerm !== '10_plus' && (
            <div
              role="alert"
              className="mt-1.5 flex items-center gap-1.5 rounded bg-red-50 border border-red-300 px-2.5 py-1.5 text-[11px] font-bold text-red-800"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
              <span>Lease Extension Required for SBA 7(a)</span>
            </div>
          )}
        </div>
      </div>

      {/* 3. Manager / Operator Salary (SDE -> EBITDA Deduction) */}
      <div className="pt-2 border-t border-slate-100">
        <div className="bg-[#F4F7FA] border border-slate-200 rounded-md px-3.5 py-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label
              htmlFor={compact ? 'home-mgr-salary-slider' : 'pro-mgr-salary-slider'}
              className="font-semibold text-[#1B365D] inline-flex items-center gap-1.5"
            >
              {isProLocked && <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />}
              <span>Manager / Operator Salary (EBITDA Deduction)</span>
            </label>
            <span className="font-mono font-bold tabular-nums text-[#0A1628]">
              {fmtUsd(managerSalaryAnnual)}/yr
            </span>
          </div>
          <input
            id={compact ? 'home-mgr-salary-slider' : 'pro-mgr-salary-slider'}
            type="range"
            min={0}
            max={MAX_MANAGER_SALARY}
            step={5_000}
            value={managerSalaryAnnual}
            onChange={(e) => handleManagerSalaryChange(Number(e.target.value))}
            aria-label="Manager or replacement operator annual salary for EBITDA calculation"
            className="w-full accent-[#1B365D] cursor-pointer"
          />
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
            <span>$0 (Owner-Operated)</span>
            <span className="hidden sm:inline font-sans text-slate-600">
              EBITDA = Verified SDE − Manager Salary
            </span>
            <span>{fmtUsd(MAX_MANAGER_SALARY)}/yr</span>
          </div>
        </div>
      </div>

      {/* 4. Add / Remove Value-Add Factors Live */}
      <div className="space-y-2 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
            {isProLocked && <Lock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />}
            <span>Add / Remove Value-Add Levers (Live Impact)</span>
          </span>
          {isProLocked ? (
            <button
              type="button"
              onClick={() =>
                onRequestUpgrade?.('Value-Add Levers & 25-Yr Real Estate', 'pro_monthly')
              }
              className="min-h-[40px] lg:min-h-0 inline-flex items-center px-2 lg:px-0 text-[11px] font-bold text-[#1B365D] hover:text-[#2BB3A3] underline underline-offset-2"
            >
              Pro Feature — Unlock ($149/mo)
            </button>
          ) : (
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {levers.valueAddChips.length} active
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {VALUE_ADD_ORDER.map((chipId) => {
            const meta = VALUE_ADD_CHIPS_META[chipId];
            const active = !isProLocked && levers.valueAddChips.includes(chipId);
            return (
              <button
                key={chipId}
                type="button"
                aria-pressed={active}
                onClick={() => handleChipClick(chipId)}
                className={`min-h-[42px] md:min-h-[36px] px-3 py-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] ${
                  active
                    ? 'bg-[#1B365D] border-[#1B365D] text-white'
                    : isProLocked
                      ? 'bg-slate-50 border-slate-200 text-slate-500 hover:border-[#C8A661] hover:text-[#1B365D]'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-[#1B365D] hover:text-[#1B365D]'
                }`}
              >
                {isProLocked ? (
                  <Lock className="w-3 h-3 text-[#C8A661] shrink-0" aria-hidden="true" />
                ) : active ? (
                  <Check className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0" aria-hidden="true" />
                ) : (
                  <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                )}
                <span>{meta.label}</span>
                <span
                  className={`font-mono text-[10px] ${
                    active ? 'text-[#C8A661]' : 'text-slate-400'
                  }`}
                >
                  +{meta.multipleDelta.toFixed(2)}x
                </span>
              </button>
            );
          })}
        </div>

        {realEstateActive && (
          <div className="pt-2 bg-[#F4F7FA] border border-[#1B365D]/20 rounded-md px-3.5 py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label
                  htmlFor={compact ? 'home-re-val-slider' : 'pro-re-val-slider'}
                  className="text-xs font-bold text-[#1B365D]"
                >
                  Included Real Estate Value (up to $2.5M)
                </label>
                <div className="text-[11px] font-medium text-[#2BB3A3]">
                  Auto-switched SBA loan to {REAL_ESTATE_SBA_TERM_YEARS}-year SBA 7(a) / 504 blended amortization · Rent removed from OpEx
                </div>
              </div>
              <input
                id={compact ? 'home-re-val' : 'pro-re-val'}
                type="number"
                min={MIN_REAL_ESTATE_VALUE}
                max={MAX_REAL_ESTATE_VALUE}
                step={25_000}
                value={levers.realEstateValueEstimate}
                onChange={(e) =>
                  onUpdateLevers({
                    realEstateValueEstimate: Math.min(
                      MAX_REAL_ESTATE_VALUE,
                      Math.max(MIN_REAL_ESTATE_VALUE, Number(e.target.value) || MIN_REAL_ESTATE_VALUE)
                    ),
                  })
                }
                aria-label="Included Real Estate Value in dollars"
                className="w-full sm:w-40 min-h-[42px] lg:min-h-[34px] px-2.5 py-1 text-xs font-mono font-bold tabular-nums text-[#1B365D] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
              />
            </div>
            <input
              id={compact ? 'home-re-val-slider' : 'pro-re-val-slider'}
              type="range"
              min={MIN_REAL_ESTATE_VALUE}
              max={MAX_REAL_ESTATE_VALUE}
              step={25_000}
              value={Math.min(
                MAX_REAL_ESTATE_VALUE,
                Math.max(MIN_REAL_ESTATE_VALUE, levers.realEstateValueEstimate)
              )}
              onChange={(e) =>
                onUpdateLevers({
                  realEstateValueEstimate: Number(e.target.value),
                })
              }
              aria-label="Slide included real estate property value up to 2.5 million dollars"
              className="w-full accent-[#2BB3A3] cursor-pointer"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
              <span>{fmtUsd(MIN_REAL_ESTATE_VALUE)}</span>
              <span className="font-bold text-[#1B365D]">
                {fmtUsd(levers.realEstateValueEstimate)} Real Estate Equity
              </span>
              <span>{fmtUsd(MAX_REAL_ESTATE_VALUE)}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
