import { AlertTriangle, Lock, MapPin, ShieldAlert } from 'lucide-react';
import {
  MAX_ASKING_PRICE,
} from '../engines/deal-simulator-pro';
import { FREE_HOMEPAGE_ASKING_PRICE_CAP } from '../engines/pro-access-gate';
import PrecisionSlider, { type PrecisionSliderTone } from './PrecisionSlider';
import type {
  BuyerSellerPricingResult,
  DealViewPerspective,
  SyncedCleanbiLocation,
  ValuationBasisMode,
} from '../engines/active-deal-pricing';

interface LivePricingBandBarProps {
  askingPrice: number;
  onChangeAskingPrice: (nextPrice: number) => void;
  onSnapPrice: (target: 'recommended_ask' | 'max_sba' | 'target_negotiation') => void;
  onChangeValuationMode?: (mode: ValuationBasisMode) => void;
  pricing: BuyerSellerPricingResult;
  syncedLocation: SyncedCleanbiLocation | null;
  propertyLabel?: string;
  compact?: boolean;
  isInstitutionalLocked?: boolean;
  isAdmin?: boolean;
  viewPerspective?: DealViewPerspective;
  onChangeViewPerspective?: (mode: DealViewPerspective) => void;
  onRequestUpgrade?: (
    featureLabel: string,
    preferredTier?: 'pro_monthly' | 'broker_elite'
  ) => void;
  hideAdminHeader?: boolean;
  hideAskingSlider?: boolean;
}

const PERSPECTIVE_OPTIONS: { id: DealViewPerspective; label: string }[] = [
  { id: 'seller', label: 'Seller Mode' },
  { id: 'buyer', label: 'Buyer Mode' },
  { id: 'broker_split', label: 'Broker Split' },
];

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function LivePricingBandBar({
  askingPrice,
  onChangeAskingPrice,
  onSnapPrice,
  onChangeValuationMode,
  pricing,
  syncedLocation,
  propertyLabel,
  compact = false,
  isInstitutionalLocked = false,
  isAdmin = false,
  viewPerspective = 'buyer',
  onChangeViewPerspective,
  onRequestUpgrade,
  hideAdminHeader = false,
  hideAskingSlider = false,
}: LivePricingBandBarProps) {
  // Public users are strictly locked to Buyer Mode; never leak Broker Split or private Seller BOV framing.
  const effectivePerspective: DealViewPerspective = isAdmin ? viewPerspective : 'buyer';

  const sliderMin = 50_000;
  const sliderMax = MAX_ASKING_PRICE;
  const sliderStep = 5_000;

  const clampedAsk = Math.min(sliderMax, Math.max(sliderMin, askingPrice));
  const posPct = (val: number) =>
    sliderMax > sliderMin
      ? Math.max(0, Math.min(100, ((val - sliderMin) / (sliderMax - sliderMin)) * 100))
      : 50;

  const targetPct = posPct(pricing.targetNegotiationPrice);
  const sbaPct = posPct(pricing.maxSbaBankableOffer);
  const sellerPct = posPct(pricing.recommendedAskingPrice);

  const verdictTextClass =
    pricing.pricingVerdict === 'underpriced_opportunity'
      ? 'text-emerald-300'
      : pricing.pricingVerdict === 'fair_market_band'
        ? 'text-[#2BB5B2]'
        : 'text-amber-300';

  const activeDrivers = pricing.drivers.filter((d) => d.deltaMultiple !== 0);
  const isEbitdaMode = !isInstitutionalLocked && pricing.activeValuationMode === 'ebitda';

  const dscrSignalLabel =
    pricing.effectiveDscr >= 1.25
      ? 'Bankable (≥ 1.25x DSCR)'
      : pricing.effectiveDscr >= 1.15
        ? 'Borderline (1.15x–1.24x)'
        : 'Below SBA 1.25x Floor';

  const dscrSignalColor =
    pricing.effectiveDscr >= 1.25
      ? 'text-emerald-300'
      : pricing.effectiveDscr >= 1.15
        ? 'text-amber-300'
        : 'text-red-300';

  const headerEyebrow =
    effectivePerspective === 'seller'
      ? 'Seller Valuation Presentation (BOV)'
      : effectivePerspective === 'broker_split'
        ? 'Private Broker Desk · Live Spread'
        : 'Live Buyer Underwriting Engine';

  function handleSelectMode(nextMode: ValuationBasisMode) {
    if (nextMode === 'ebitda' && isInstitutionalLocked) {
      onRequestUpgrade?.('EBITDA Institutional Valuation Mode', 'pro_monthly');
      return;
    }
    onChangeValuationMode?.(nextMode);
  }

  function handleSliderPriceChange(nextVal: number) {
    if (isInstitutionalLocked) {
      if (nextVal > FREE_HOMEPAGE_ASKING_PRICE_CAP) {
        onChangeAskingPrice(FREE_HOMEPAGE_ASKING_PRICE_CAP);
        onRequestUpgrade?.(
          'Live Buyer Pricing Bar & $1M–$3.5M Institutional Ceiling',
          'pro_monthly'
        );
        return;
      }
      onRequestUpgrade?.('Live Buyer Dynamic Pricing Bar', 'pro_monthly');
      return;
    }
    onChangeAskingPrice(nextVal);
  }

  function handleSnap(target: 'recommended_ask' | 'max_sba' | 'target_negotiation') {
    if (isInstitutionalLocked) {
      onRequestUpgrade?.('Live Buyer Dynamic Pricing Bar', 'pro_monthly');
      return;
    }
    onSnapPrice(target);
  }

  return (
    <section
      aria-label={headerEyebrow}
      className={`rounded-lg bg-[#0A1628] text-white border ${
        isInstitutionalLocked ? 'border-[#C8A661]/45' : 'border-[#1E3354]'
      } ${compact ? 'p-4 sm:p-5 space-y-4' : 'p-5 sm:p-6 space-y-4'}`}
    >
      {/* Admin / Broker 3-Way Perspective Toggle (Strictly hidden for non-Admin public users or when hoisted) */}
      {!hideAdminHeader && isAdmin && onChangeViewPerspective && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-300">
            <span className="font-bold text-[#C8A661]">ADMIN / BROKER VIEW</span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span>
              {effectivePerspective === 'seller'
                ? 'Screen-Share Safe (Seller Call)'
                : effectivePerspective === 'buyer'
                  ? 'Screen-Share Safe (Buyer Call)'
                  : 'Private Desk (Seller vs. Buyer Spread)'}
            </span>
          </div>
          <div
            role="tablist"
            aria-label="Admin Deal View Perspective"
            className="inline-flex rounded-md bg-white/10 p-0.5 border border-white/15"
          >
            {PERSPECTIVE_OPTIONS.map((opt) => {
              const active = effectivePerspective === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeViewPerspective(opt.id)}
                  className={`min-h-[40px] lg:min-h-[28px] px-3 py-1 rounded text-[11px] font-bold whitespace-nowrap transition-colors ${
                    active
                      ? opt.id === 'seller'
                        ? 'bg-[#C8A661] text-[#0A1628]'
                        : opt.id === 'buyer'
                          ? 'bg-[#2BB5B2] text-[#0A1628]'
                          : 'bg-white text-[#0A1628]'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Top Bar: Synced Address / Deal Identity + Dual SDE / EBITDA Mode & Multiple */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs">
            <span className="font-semibold text-[#2BB5B2] inline-flex items-center gap-1.5 whitespace-nowrap">
              {isInstitutionalLocked && (
                <Lock className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              )}
              <span>{headerEyebrow}</span>
            </span>
            <span aria-hidden="true" className="text-white/30 hidden sm:inline">
              ·
            </span>
            <span
              className={`font-semibold whitespace-nowrap ${
                effectivePerspective === 'seller' ? dscrSignalColor : verdictTextClass
              }`}
            >
              {effectivePerspective === 'seller'
                ? dscrSignalLabel
                : pricing.pricingVerdictLabel}
            </span>
            {pricing.realEstateAmortizationActive && !isInstitutionalLocked && (
              <>
                <span aria-hidden="true" className="text-white/30 hidden sm:inline">
                  ·
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#C8A661] whitespace-nowrap">
                  25-Yr SBA 7(a)/504 RE Amort.
                </span>
              </>
            )}
            {isInstitutionalLocked && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() =>
                    onRequestUpgrade?.(
                      'Live Buyer Pricing Bar & $1M–$3.5M Ceiling',
                      'pro_monthly'
                    )
                  }
                  className="min-h-[40px] lg:min-h-[24px] px-3 py-1.5 lg:px-2 lg:py-0.5 rounded bg-white/10 hover:bg-white/15 inline-flex items-center gap-1 text-[11px] font-bold text-[#C8A661] transition-colors whitespace-nowrap"
                >
                  <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Unlock Pro ($149/mo)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onRequestUpgrade?.(
                      'Broker / Elite White-Label Underwriting Suite',
                      'broker_elite'
                    )
                  }
                  className="min-h-[40px] lg:min-h-[24px] px-3 py-1.5 lg:px-2 lg:py-0.5 rounded bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap"
                >
                  Broker ($399/mo)
                </button>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-white">
            <MapPin className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            <span className="truncate max-w-xl">
              {syncedLocation?.address || propertyLabel || 'Subject Laundromat Acquisition'}
            </span>
            {syncedLocation && (
              <span className="text-xs font-mono tabular-nums text-[#C8A661] whitespace-nowrap">
                · CLEANBI™ {syncedLocation.grade} ({syncedLocation.score}/100) · {syncedLocation.renterDensityPercent}% Renters
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4 shrink-0 border-t lg:border-t-0 border-white/10 pt-2.5 lg:pt-0">
          {/* Manual SDE / EBITDA Toggle */}
          {onChangeValuationMode && (
            <div className="space-y-1">
              <div
                role="group"
                aria-label="Valuation Basis Toggle"
                className="inline-flex rounded-md bg-white/10 p-0.5 border border-white/15"
              >
                <button
                  type="button"
                  aria-pressed={!isEbitdaMode}
                  onClick={() => handleSelectMode('sde')}
                  className={`min-h-[38px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                    !isEbitdaMode
                      ? 'bg-[#2BB5B2] text-[#0A1628]'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  SDE
                </button>
                <button
                  type="button"
                  aria-pressed={isEbitdaMode}
                  onClick={() => handleSelectMode('ebitda')}
                  className={`min-h-[38px] lg:min-h-[28px] px-3 lg:px-2.5 py-1 rounded text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                    isEbitdaMode
                      ? 'bg-[#C8A661] text-[#0A1628]'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {isInstitutionalLocked && <Lock className="w-2.5 h-2.5 text-[#C8A661]" aria-hidden="true" />}
                  <span>EBITDA</span>
                </button>
              </div>
              {pricing.autoEbitdaTriggered && !isInstitutionalLocked && (
                <div className="text-[10px] font-mono text-[#C8A661] text-center">
                  Auto ≥$1M
                </div>
              )}
            </div>
          )}

          <div className="text-left sm:text-right">
            <div className="text-[11px] text-slate-300">
              {isEbitdaMode ? 'Institutional Multiple' : 'Live Adjusted Multiple'}
            </div>
            <div className="font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-[#C8A661] leading-tight">
              {isEbitdaMode
                ? pricing.adjustedEbitdaMultiple > 0
                  ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`
                  : 'N/A EBITDA'
                : `${pricing.adjustedMultiple.toFixed(2)}x SDE`}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-300">
              {isEbitdaMode
                ? `${pricing.adjustedMultiple.toFixed(2)}x SDE equiv.`
                : pricing.adjustedEbitdaMultiple > 0
                  ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA equiv.`
                  : 'EBITDA ≤ $0'}
            </div>
          </div>

          <div className="h-10 w-px bg-white/15 shrink-0 hidden sm:block" aria-hidden="true" />

          <div className="text-left sm:text-right">
            <div className="text-[11px] text-slate-300">
              {isEbitdaMode ? 'Est. Annual EBITDA' : 'Est. Annual SDE'}
            </div>
            <div className="font-mono text-lg font-bold tabular-nums text-white leading-tight">
              {fmtUsd(isEbitdaMode ? pricing.verifiedAnnualEbitda : pricing.verifiedAnnualSde)}/yr
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-300">
              {isEbitdaMode
                ? `SDE ${fmtUsd(pricing.verifiedAnnualSde)} − ${fmtUsd(pricing.managerSalaryAnnual)} Mgr`
                : `EBITDA ${fmtUsd(pricing.verifiedAnnualEbitda)}/yr`}
            </div>
          </div>
        </div>
      </div>

      {/* Mode-Specific 3-Column Headline Cards */}
      {effectivePerspective === 'seller' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => handleSnap('recommended_ask')}
            className="text-left p-3.5 rounded-md bg-white/5 hover:bg-white/10 border border-[#C8A661]/45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>Target Asking Price</span>
              <span className="text-[#C8A661] font-semibold">Apply</span>
            </div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#C8A661]">
              {fmtUsd(pricing.recommendedAskingPrice)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-mono tabular-nums">
              {pricing.assetFloorTriggered
                ? 'Asset-Floor Valuation Basis'
                : isEbitdaMode && pricing.adjustedEbitdaMultiple > 0
                  ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x Verified EBITDA`
                  : `${pricing.adjustedMultiple.toFixed(2)}x Verified SDE`}
              {pricing.realEstateAddonDollars > 0
                ? ` + ${fmtUsd(pricing.realEstateAddonDollars)} RE`
                : ''}
            </div>
          </button>

          <div className="text-left p-3.5 rounded-md bg-white/5 border border-white/15">
            <div className="text-[11px] text-slate-300">Defensible Market Range</div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-white">
              {fmtUsd(pricing.defensibleMarketRangeLow)} – {fmtUsd(pricing.defensibleMarketRangeHigh)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-mono tabular-nums">
              ±7% comparable market band · Asset Floor {fmtUsd(pricing.equipmentValuation.assetFloorValue)}
            </div>
          </div>

          <div className="text-left p-3.5 rounded-md bg-white/5 border border-white/15">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>SBA Bankability Signal</span>
              <span className={`font-mono font-bold ${dscrSignalColor}`}>
                {pricing.effectiveDscr.toFixed(2)}x DSCR
              </span>
            </div>
            <div className={`mt-1 text-lg font-extrabold ${dscrSignalColor}`}>
              {dscrSignalLabel}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-mono tabular-nums">
              {pricing.sbaBankable
                ? `Qualified for ${pricing.effectiveSbaTermYears}-yr SBA financing`
                : 'Requires 10-yr lease renewal for SBA buyer pool'}
            </div>
          </div>
        </div>
      )}

      {effectivePerspective === 'buyer' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => handleSnap('max_sba')}
            className="text-left p-3.5 rounded-md bg-white/5 hover:bg-white/10 border border-[#2BB5B2]/45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB5B2]"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>
                {pricing.sbaBankable ? 'Max SBA-Bankable Offer' : 'Max Cash-Only Offer'}
              </span>
              {isInstitutionalLocked ? (
                <span className="inline-flex items-center gap-1 text-[#C8A661] font-semibold">
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Pro</span>
                </span>
              ) : (
                <span className="text-[#2BB5B2] font-semibold">Apply</span>
              )}
            </div>
            <div
              className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${
                pricing.sbaBankable ? 'text-[#2BB5B2]' : 'text-amber-300'
              }`}
            >
              {fmtUsd(pricing.maxSbaBankableOffer)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-mono tabular-nums">
              {pricing.sbaBankable
                ? `1.25x DSCR ceiling · ${pricing.effectiveSbaTermYears}-yr SBA amort.`
                : `Lease <5 yrs · SBA unlocks ${fmtUsd(pricing.sbaThresholdIfLeaseExtended)}`}
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSnap('target_negotiation')}
            className="text-left p-3.5 rounded-md bg-white/5 hover:bg-white/10 border border-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>Target Offer Price</span>
              {isInstitutionalLocked ? (
                <span className="inline-flex items-center gap-1 text-[#C8A661] font-semibold">
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Pro</span>
                </span>
              ) : (
                <span className="text-[#C8A661] font-semibold">Apply</span>
              )}
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-white">
              {fmtUsd(pricing.targetNegotiationPrice)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-mono tabular-nums">
              {pricing.immediateCapexReserve > 0
                ? `Net of -${fmtUsd(pricing.immediateCapexReserve)} CapEx reserve`
                : pricing.leaseRiskDiscountDollars > 0
                  ? `Net of -${fmtUsd(pricing.leaseRiskDiscountDollars)} lease risk`
                  : 'Disciplined buyer entry net of reserves'}
            </div>
          </button>

          <div className="text-left p-3.5 rounded-md bg-white/5 border border-white/15">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>True Cash to Close</span>
              <span className="font-mono font-semibold text-emerald-300">
                {pricing.effectiveCashOnCashPercent.toFixed(1)}% CoC
              </span>
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#C8A661]">
              {fmtUsd(pricing.effectiveTrueCashToClose)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-mono tabular-nums">
              Yr-1 Net CF {fmtUsd(pricing.effectiveYear1NetCashFlow)} · Incl. SBA fee &amp; WC
            </div>
          </div>
        </div>
      )}

      {effectivePerspective === 'broker_split' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => handleSnap('recommended_ask')}
            className="text-left p-3.5 rounded-md bg-white/5 hover:bg-white/10 border border-[#C8A661]/45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>Seller Target Asking Price</span>
              <span className="text-[#C8A661] font-semibold">Apply</span>
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#C8A661]">
              {fmtUsd(pricing.recommendedAskingPrice)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-mono tabular-nums">
              Range {fmtUsd(pricing.defensibleMarketRangeLow)}–{fmtUsd(pricing.defensibleMarketRangeHigh)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSnap('max_sba')}
            className="text-left p-3.5 rounded-md bg-white/5 hover:bg-white/10 border border-[#2BB5B2]/45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB5B2]"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>Buyer Max SBA-Bankable Offer</span>
              <span className="text-[#2BB5B2] font-semibold">Apply</span>
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#2BB5B2]">
              {fmtUsd(pricing.maxSbaBankableOffer)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300 font-mono tabular-nums">
              Target Offer {fmtUsd(pricing.targetNegotiationPrice)} · True Cash {fmtUsd(pricing.effectiveTrueCashToClose)}
            </div>
          </button>

          <div className="text-left p-3.5 rounded-md bg-white/5 border border-white/15">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>Live Valuation Spread</span>
              <span
                className={`font-mono font-bold ${
                  pricing.valuationSpread <= 0 ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {pricing.effectiveDscr.toFixed(2)}x DSCR
              </span>
            </div>
            <div
              className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
                pricing.valuationSpread <= 0 ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {pricing.valuationSpread > 0 ? '+' : ''}
              {fmtUsd(pricing.valuationSpread)}
            </div>
            <div className="mt-1 text-[11px] text-slate-300">
              {pricing.valuationSpread <= 0
                ? 'Seller ask clears SBA 1.25x buyer ceiling cleanly'
                : 'Seller ask exceeds SBA 1.25x ceiling — bridge via seller note or reprice'}
            </div>
          </div>
        </div>
      )}

      {/* Asset-Floor / Turnaround Deal Banner (when Cash-Flow Valuation < Asset Floor) */}
      {pricing.assetFloorTriggered && pricing.assetFloorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md bg-[#C8A661]/20 border border-[#C8A661]/60 px-3.5 py-2.5 text-xs text-amber-100"
        >
          <AlertTriangle className="w-4 h-4 text-[#C8A661] shrink-0 mt-0.5" aria-hidden="true" />
          <span className="font-semibold">{pricing.assetFloorBanner}</span>
        </div>
      )}

      {/* Interactive Slide Left & Right Asking Price Spectrum (up to $3.5M) */}
      {!hideAskingSlider && (
      <div className="space-y-2 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label
            htmlFor={compact ? 'home-band-ask-slider' : 'pro-band-ask-slider'}
            className="text-slate-200 font-medium inline-flex items-center gap-1.5"
          >
            {isInstitutionalLocked && (
              <Lock className="w-3 h-3 text-[#C8A661] shrink-0" aria-hidden="true" />
            )}
            <span>
              {isInstitutionalLocked
                ? 'Dynamic Pricing Band (Pro Unlocks Live Drag & $1M–$3.5M Ceiling)'
                : effectivePerspective === 'seller'
                  ? 'Slide Listing Price Left & Right (up to $3.5M)'
                  : 'Slide Offer / Purchase Price Left & Right (up to $3.5M)'}
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono tabular-nums">
            <span className="text-white font-bold">
              Active: {fmtUsd(askingPrice)}
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span className={`font-bold ${dscrSignalColor}`}>
              DSCR {pricing.effectiveDscr.toFixed(2)}x
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span className="text-slate-200">
              Debt {fmtUsd(pricing.effectiveMonthlyDebtService)}/mo
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span className="text-slate-200">
              Yr-1 CF {fmtUsd(pricing.effectiveYear1NetCashFlow)}
            </span>
          </div>
        </div>

        {/* Unified Colored Band Track + Interactive Precision Slider */}
        {(() => {
          const bandTone: PrecisionSliderTone =
            pricing.effectiveDscr >= 1.25
              ? 'emerald'
              : pricing.effectiveDscr >= 1.15
                ? 'amber'
                : 'red';
          const bandId = compact ? 'home-band-ask-slider' : 'pro-band-ask-slider';
          return (
            <div className="pt-1">
              <PrecisionSlider
                id={bandId}
                ariaLabel="Slide active asking or offer price up to 3.5 million dollars"
                value={clampedAsk}
                min={sliderMin}
                max={sliderMax}
                step={sliderStep}
                darkSurface
                accentTone={bandTone}
                formatValue={(v) => fmtUsd(v)}
                formatTooltip={(v) =>
                  `${fmtUsd(v)} · ${pricing.effectiveDscr.toFixed(2)}x DSCR`
                }
                onChange={handleSliderPriceChange}
                customTrackBackground={
                  <div className="relative w-full h-full">
                    {/* Emerald / Teal buyer value zone up to Target Negotiation */}
                    <div
                      style={{ width: `${targetPct}%` }}
                      className="absolute inset-y-0 left-0 bg-emerald-500/80"
                    />
                    {/* Gold / Amber fair market zone from Target up to Seller Recommended */}
                    <div
                      style={{
                        left: `${Math.min(targetPct, sellerPct)}%`,
                        width: `${Math.max(2, Math.abs(sellerPct - targetPct))}%`,
                      }}
                      className="absolute inset-y-0 bg-amber-400/85"
                    />
                    {/* Red danger zone beyond Max SBA 1.25x Ceiling */}
                    {sbaPct < 99 && (
                      <div
                        style={{
                          left: `${sbaPct}%`,
                          width: `${Math.max(1, 100 - sbaPct)}%`,
                        }}
                        className="absolute inset-y-0 bg-red-500/45"
                      />
                    )}
                  </div>
                }
                markers={[
                  {
                    value: Math.min(sliderMax, Math.max(sliderMin, pricing.targetNegotiationPrice)),
                    label: `Target (${fmtUsd(pricing.targetNegotiationPrice)})`,
                    tone: 'emerald',
                    onClick: () => handleSnap('target_negotiation'),
                  },
                  {
                    value: Math.min(sliderMax, Math.max(sliderMin, pricing.maxSbaBankableOffer)),
                    label: `1.25x SBA Ceiling (${fmtUsd(pricing.maxSbaBankableOffer)})`,
                    tone: 'gold',
                    onClick: () => handleSnap('max_sba'),
                  },
                ]}
                helperLeft={fmtUsd(sliderMin)}
                helperCenter={
                  <span className="hidden sm:inline text-slate-300">
                    Implied Multiple: {pricing.askingSdeMultiple.toFixed(2)}x SDE
                    {pricing.askingEbitdaMultiple > 0
                      ? ` · ${pricing.askingEbitdaMultiple.toFixed(2)}x EBITDA`
                      : ''}
                  </span>
                }
                helperRight={
                  isInstitutionalLocked ? '$750k Free Cap · $3.5M Pro' : fmtUsd(sliderMax)
                }
              />
            </div>
          );
        })()}
      </div>
      )}

      {/* High-Contrast SBA 10-Year Lease-Horizon Hard Stop Warning */}
      {pricing.guardrails.leaseHardStop.triggered && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md bg-red-600/25 border border-red-400/60 px-3.5 py-2.5 text-xs text-red-100"
        >
          <ShieldAlert className="w-4 h-4 text-red-300 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-bold text-white">
              {pricing.guardrails.leaseHardStop.badgeLabel}:{' '}
            </span>
            <span>{pricing.sbaWarning ?? pricing.guardrails.leaseHardStop.detail}</span>
          </div>
        </div>
      )}

      {/* Clean Unboxed Multiple Drivers Breakdown Strip (Zero-Pill Discipline) */}
      <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="text-slate-400 font-medium">
          Base {pricing.baseMultiple.toFixed(2)}x:
        </span>
        {activeDrivers.length === 0 ? (
          <span className="text-slate-300">Baseline underwriting factors active (0.00x net shift)</span>
        ) : (
          activeDrivers.map((driver, idx) => (
            <span key={driver.id} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              {idx > 0 && (
                <span aria-hidden="true" className="text-white/25 mr-1">
                  ·
                </span>
              )}
              <span className="text-slate-200 font-sans">{driver.label}</span>
              <span
                className={
                  driver.deltaMultiple > 0
                    ? 'text-emerald-300 font-bold'
                    : 'text-rose-300 font-bold'
                }
              >
                {driver.deltaMultiple > 0 ? '+' : ''}
                {driver.deltaMultiple.toFixed(2)}x
              </span>
            </span>
          ))
        )}
      </div>
    </section>
  );
}
