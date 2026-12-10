import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Sparkles,
  Wrench,
  ShieldCheck,
} from 'lucide-react';
import { PRICING_TIERS, type PricingTierId } from '../config/pricing';

export type PricingMode = 'unlimited' | 'single_deal';
export type BillingCadence = 'monthly' | 'annual';

interface ZeroParalysisPricingSectionProps {
  onSelectTier: (tierId: PricingTierId) => void;
  onStartFree?: () => void;
  defaultMode?: PricingMode;
  defaultCadence?: BillingCadence;
  compactHeading?: boolean;
}

export default function ZeroParalysisPricingSection({
  onSelectTier,
  onStartFree,
  defaultMode = 'unlimited',
  defaultCadence = 'monthly',
  compactHeading = false,
}: ZeroParalysisPricingSectionProps) {
  const [mode, setMode] = useState<PricingMode>(defaultMode);
  const [cadence, setCadence] = useState<BillingCadence>(defaultCadence);

  const isAnnual = cadence === 'annual';

  const unlimitedTierIds: PricingTierId[] = [
    'free_grade',
    isAnnual ? 'pro_annual' : 'pro_monthly',
    isAnnual ? 'broker_elite_annual' : 'broker_elite',
  ];

  const singleDealTierIds: PricingTierId[] = [
    'free_grade',
    'acquisition_memo',
    'buyer_bundle',
  ];

  const activeTierIds = mode === 'unlimited' ? unlimitedTierIds : singleDealTierIds;
  const serviceGuyTierId: PricingTierId = isAnnual
    ? 'service_guy_pro_annual'
    : 'service_guy_pro';
  const serviceGuyTier = PRICING_TIERS[serviceGuyTierId];

  return (
    <div className="space-y-6">
      {/* Top Mode Toggle + Annual Save 20% Switch */}
      <div className="flex flex-col items-center gap-3">
        <div
          role="tablist"
          aria-label="Pricing mode"
          className="inline-flex flex-wrap items-center justify-center p-1 rounded-lg bg-[#0A1628] border border-slate-800 shadow-sm gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'unlimited'}
            onClick={() => setMode('unlimited')}
            className={`min-h-[42px] px-4 py-2 rounded-md text-xs sm:text-sm font-bold transition-colors ${
              mode === 'unlimited'
                ? 'bg-[#C8A661] text-[#0A1628]'
                : 'text-slate-200 hover:text-white hover:bg-white/10'
            }`}
          >
            Unlimited Operator &amp; Broker (Monthly / Annual · Save 20%)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'single_deal'}
            onClick={() => setMode('single_deal')}
            className={`min-h-[42px] px-4 py-2 rounded-md text-xs sm:text-sm font-bold transition-colors ${
              mode === 'single_deal'
                ? 'bg-[#C8A661] text-[#0A1628]'
                : 'text-slate-200 hover:text-white hover:bg-white/10'
            }`}
          >
            Single-Deal Pass (One-Time)
          </button>
        </div>

        {mode === 'unlimited' && (
          <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-md p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setCadence('monthly')}
              aria-pressed={!isAnnual}
              className={`min-h-[34px] px-3.5 py-1 rounded text-xs font-bold transition-colors ${
                !isAnnual
                  ? 'bg-[#1B365D] text-white'
                  : 'text-slate-600 hover:text-[#1B365D]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setCadence('annual')}
              aria-pressed={isAnnual}
              className={`min-h-[34px] px-3.5 py-1 rounded text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                isAnnual
                  ? 'bg-[#1B365D] text-white'
                  : 'text-slate-600 hover:text-[#1B365D]'
              }`}
            >
              <span>Annual</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider ${
                  isAnnual
                    ? 'bg-[#2BB3A3] text-[#0A1628]'
                    : 'bg-[#2BB3A3]/15 text-[#0F766E]'
                }`}
              >
                Save 20%
              </span>
            </button>
          </div>
        )}
      </div>

      {/* 3 Primary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {activeTierIds.map((tierId) => {
          const tier = PRICING_TIERS[tierId];
          const isMostPopular =
            tierId === 'pro_monthly' ||
            tierId === 'pro_annual' ||
            tierId === 'acquisition_memo';
          const isElite =
            tierId === 'broker_elite' ||
            tierId === 'broker_elite_annual' ||
            tierId === 'buyer_bundle';
          const isFree = tierId === 'free_grade';

          return (
            <div
              key={tier.id}
              data-testid={`pricing-card-${tier.id}`}
              className={`rounded-lg flex flex-col justify-between p-6 transition-shadow ${
                isMostPopular
                  ? 'bg-[#0A1628] text-white border-2 border-[#C8A661] shadow-xl relative'
                  : isElite
                    ? 'bg-white text-slate-900 border-2 border-[#1B365D]/35 shadow-sm'
                    : 'bg-white text-slate-900 border border-slate-200 shadow-xs'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 min-h-[26px]">
                  <h3
                    className={`font-bold tracking-tight ${
                      compactHeading ? 'text-lg' : 'text-xl'
                    } ${isMostPopular ? 'text-white' : 'text-[#1B365D]'}`}
                  >
                    {tier.name.replace(' (Annual)', '')}
                  </h3>
                  {tier.highlightLabel && (
                    <span
                      className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded shrink-0 ${
                        isMostPopular
                          ? 'bg-[#C8A661] text-[#0A1628]'
                          : 'bg-[#1B365D]/10 text-[#1B365D]'
                      }`}
                    >
                      {tier.highlightLabel}
                    </span>
                  )}
                </div>

                {/* Price */}
                <div className="mt-4 flex items-baseline gap-2">
                  <span
                    className={`font-mono text-4xl font-extrabold tabular-nums ${
                      isMostPopular ? 'text-white' : 'text-[#0A1628]'
                    }`}
                  >
                    {tier.priceDisplay}
                  </span>
                  {!isFree && tier.billingInterval === 'year' && (
                    <span
                      className={`text-xs font-semibold ${
                        isMostPopular ? 'text-[#2BB3A3]' : 'text-[#0F766E]'
                      }`}
                    >
                      billed annually
                    </span>
                  )}
                </div>
                <p
                  className={`text-xs mt-1 ${
                    isMostPopular ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {tier.billingLabel}
                </p>

                {/* 100% Upgrade Credit Callout Badge for Acquisition Memo */}
                {tier.upgradeCreditBadge && (
                  <div className="mt-3.5 px-3 py-2 rounded-md bg-[#2BB3A3]/15 border border-[#2BB3A3]/40 text-xs font-semibold text-[#5EEAD4] flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-[#C8A661] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{tier.upgradeCreditBadge}</span>
                  </div>
                )}

                <p
                  className={`text-sm mt-3 leading-relaxed ${
                    isMostPopular ? 'text-slate-200' : 'text-slate-600'
                  }`}
                >
                  {tier.summary}
                </p>

                <ul className="mt-5 space-y-2.5">
                  {tier.features.map((feat) => (
                    <li
                      key={feat}
                      className={`flex items-start gap-2 text-xs sm:text-sm leading-snug ${
                        isMostPopular ? 'text-slate-100' : 'text-slate-700'
                      }`}
                    >
                      <Check
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          isMostPopular ? 'text-[#C8A661]' : 'text-[#2BB3A3]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-4 border-t border-current/10">
                <button
                  type="button"
                  onClick={() => {
                    if (isFree) {
                      if (onStartFree) {
                        onStartFree();
                      } else {
                        window.location.href = '/#cleanbi-grader';
                      }
                      return;
                    }
                    onSelectTier(tier.id);
                  }}
                  className={`w-full min-h-[46px] px-4 py-3 rounded-md text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                    isMostPopular
                      ? 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
                      : isElite
                        ? 'bg-[#1B365D] hover:bg-[#132846] text-white'
                        : 'bg-slate-100 hover:bg-slate-200 text-[#1B365D] border border-slate-300'
                  }`}
                >
                  <span>{tier.ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Dedicated Standalone Tech Pass Callout Strip */}
      <div
        data-testid="standalone-tech-pass-strip"
        className="rounded-lg bg-gradient-to-r from-[#0A1628] via-[#122642] to-[#0A1628] border border-[#C8A661]/45 p-5 sm:p-6 text-white shadow-md"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C8A661]">
              <Wrench className="w-4 h-4" aria-hidden="true" />
              <span>Standalone Tech Pass · Service Guy AI Pro</span>
              <span className="px-2 py-0.5 rounded bg-[#2BB3A3]/20 text-[#5EEAD4] text-[10px]">
                100% Upgrade Credit Toward Operator Pro
              </span>
            </div>
            <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
              <strong className="text-white">
                Just need machine diagnostics &amp; repair workflows?
              </strong>{' '}
              Get <strong className="text-[#C8A661]">Service Guy AI Pro</strong> standalone for{' '}
              <strong className="font-mono text-white">
                {isAnnual ? '$39/mo' : '$49/mo'}
              </strong>{' '}
              ({isAnnual ? '$468 billed annually · save 20%' : '$39/mo billed annually'}) — includes
              unlimited error-code lookups, Gemini Vision photo diagnosis, voice symptom triage,
              predictive fleet health, and branded repair quotes/invoices (with 100% upgrade credit
              toward Operator Pro).
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
                All OEM, AAdvantage &amp; Amazon parts links stay 100% free on every plan
              </span>
              <button
                type="button"
                onClick={() => setCadence(isAnnual ? 'monthly' : 'annual')}
                className="underline text-[#C8A661] hover:text-white font-semibold"
              >
                Switch to {isAnnual ? 'monthly ($49/mo)' : 'annual ($39/mo · save 20%)'}
              </button>
            </div>
          </div>

          <div className="shrink-0 flex flex-col sm:flex-row lg:flex-col items-stretch gap-2">
            <button
              type="button"
              onClick={() => onSelectTier(serviceGuyTier.id)}
              className="min-h-[46px] px-5 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
            >
              <span>{serviceGuyTier.ctaLabel}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
