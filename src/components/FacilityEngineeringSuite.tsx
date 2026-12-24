import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Droplets,
  Flame,
  HardHat,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  calculateDryerVentAndGasSizing,
  calculateFacilityBalanceAndUtilities,
  calculateFoundationAndComplianceSpecs,
  calculateWaterHeaterSizing,
  DEFAULT_DRYER_FLEET,
  DEFAULT_WASHER_FLEET,
  DRYER_CLASS_SPECS,
  GROUNDWATER_CLIMATE_PRESETS,
  mapActiveDealTiersToFleet,
  WASHER_CLASS_SPECS,
  type DryerClassId,
  type DryerFleetCounts,
  type WasherClassId,
  type WasherFleetCounts,
} from '../engines/facility-engineering';
import { evaluateProAccess } from '../engines/pro-access-gate';
import { useActiveDeal } from '../context/ActiveDealContext';
import ProPaywallModal, { type VerifiedSubscriptionPayload } from './ProPaywallModal';

type EngineeringSubTab = 'water' | 'dryer' | 'foundation';

export interface FacilityEngineeringSuiteProps {
  onNavigate?: (path: string) => void;
  onRequestEquipmentQuote?: () => void;
  compactHeader?: boolean;
  isAdmin?: boolean;
  userEmail?: string | null;
  emailVerified?: boolean;
  userRole?: string | null;
}

function fmtInt(val: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(val);
}

function fmtUSD(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(val);
}

function fmtMillionsBtu(btu: number): string {
  if (btu >= 1_000_000) {
    return `${(btu / 1_000_000).toFixed(2)}M BTU/hr`;
  }
  return `${fmtInt(btu)} BTU/hr`;
}

/**
 * ASSUMED label — same badge styling the BOV calculator uses for values
 * that are still the shipped default rather than the operator's own
 * figures. Shown next to each input panel while every value in that
 * panel still equals its pre-filled default (and the fleet did not come
 * from the user's Active Deal sync).
 */
function AssumedBadge() {
  return (
    <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[9px] font-mono font-bold text-amber-950 uppercase">
      ASSUMED
    </span>
  );
}

function fleetCountsEqual<T extends Record<string, number>>(a: T, b: T): boolean {
  return Object.keys(b).every((key) => a[key] === b[key]);
}

export default function FacilityEngineeringSuite({
  onNavigate,
  onRequestEquipmentQuote,
  compactHeader = false,
  isAdmin = false,
  userEmail = null,
  emailVerified = false,
  userRole = null,
}: FacilityEngineeringSuiteProps) {
  const { equipmentInput, simProInput, syncedLocation } = useActiveDeal();

  const [subTab, setSubTab] = useState<EngineeringSubTab>('water');
  const [washerFleet, setWasherFleet] = useState<WasherFleetCounts>({ ...DEFAULT_WASHER_FLEET });
  const [dryerFleet, setDryerFleet] = useState<DryerFleetCounts>({ ...DEFAULT_DRYER_FLEET });
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [fleetFromDeal, setFleetFromDeal] = useState(false);

  // Pro Paywall & live Stripe entitlement verification
  const [verifiedSub, setVerifiedSub] = useState<VerifiedSubscriptionPayload | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallFeature, setPaywallFeature] = useState(
    'Commercial Mechanical & Buildout Engineering Suite'
  );

  const proAccess = useMemo(
    () =>
      evaluateProAccess({
        email: userEmail,
        emailVerified,
        isAuthorizedAdmin: isAdmin,
        role: userRole,
        subscriptionTierId: verifiedSub?.tierId ?? null,
        subscriptionStatus: verifiedSub?.status ?? null,
      }),
    [userEmail, emailVerified, isAdmin, userRole, verifiedSub]
  );

  const isProLocked = proAccess.gates.mechanicalEngineeringPro;

  useEffect(() => {
    if (isAdmin || !userEmail || verifiedSub) return;
    let cancelled = false;
    fetch('/api/stripe/check-entitlement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: userEmail }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            hasActivePro?: boolean;
            tierId?: 'pro_monthly' | 'broker_elite' | null;
            status?: string | null;
          } | null
        ) => {
          if (!cancelled && data?.hasActivePro && data.tierId) {
            setVerifiedSub({
              email: userEmail,
              tierId: data.tierId,
              status: data.status || 'active',
            });
          }
        }
      )
      .catch(() => {
        // Fail closed for public preview until verified
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, userEmail, verifiedSub]);

  // Water heater parameters
  const [hotWaterRatio, setHotWaterRatio] = useState<number>(0.35);
  const [cyclesPerHour, setCyclesPerHour] = useState<number>(1.5);
  const [incomingWaterTempF, setIncomingWaterTempF] = useState<number>(65);
  const [targetWaterTempF, setTargetWaterTempF] = useState<number>(125);
  const [thermalEfficiency, setThermalEfficiency] = useState<number>(0.84);

  // Dryer & gas parameters
  const [isMakeupAirDucted, setIsMakeupAirDucted] = useState<boolean>(false);
  const [hasLouversOrScreens, setHasLouversOrScreens] = useState<boolean>(true);
  const [exhaustRunLengthFt, setExhaustRunLengthFt] = useState<number>(14);
  const [gasMainRunLengthFt, setGasMainRunLengthFt] = useState<number>(75);

  // Foundation & agitator parameters
  const [highGExtract200G, setHighGExtract200G] = useState<boolean>(true);
  const [agitatorCount, setAgitatorCount] = useState<number>(8);
  const [agitatorTurnsPerDay, setAgitatorTurnsPerDay] = useState<number>(3.5);
  const [waterCostPerKGal, setWaterCostPerKGal] = useState<number>(
    simProInput.waterSewerCostPerKGal || 14
  );
  const [agitatorVendPrice, setAgitatorVendPrice] = useState<number>(3.25);
  const [frontLoadVendPrice, setFrontLoadVendPrice] = useState<number>(5.0);

  // ASSUMED-default tracking: a panel keeps its ASSUMED label while every
  // value in it is still the pre-filled default. Editing any value in the
  // panel clears that panel's label; syncing the fleet from the Active
  // Deal clears the fleet labels (those are the user's own figures).
  const washerFleetAssumed = !fleetFromDeal && fleetCountsEqual(washerFleet, DEFAULT_WASHER_FLEET);
  const dryerFleetAssumed = !fleetFromDeal && fleetCountsEqual(dryerFleet, DEFAULT_DRYER_FLEET);
  const waterParamsAssumed =
    hotWaterRatio === 0.35 &&
    cyclesPerHour === 1.5 &&
    incomingWaterTempF === 65 &&
    targetWaterTempF === 125 &&
    thermalEfficiency === 0.84;
  const dryerParamsAssumed =
    !isMakeupAirDucted && hasLouversOrScreens && exhaustRunLengthFt === 14 && gasMainRunLengthFt === 75;
  const agitatorAssumed =
    agitatorCount === 8 &&
    agitatorTurnsPerDay === 3.5 &&
    waterCostPerKGal === 14 &&
    agitatorVendPrice === 3.25 &&
    frontLoadVendPrice === 5.0;

  const waterResult = useMemo(
    () =>
      calculateWaterHeaterSizing({
        fleet: washerFleet,
        hotWaterRatio,
        cyclesPerHour,
        incomingWaterTempF,
        targetWaterTempF,
        thermalEfficiency,
        unitInputBtuHr: 199_000,
      }),
    [
      washerFleet,
      hotWaterRatio,
      cyclesPerHour,
      incomingWaterTempF,
      targetWaterTempF,
      thermalEfficiency,
    ]
  );

  const dryerResult = useMemo(
    () =>
      calculateDryerVentAndGasSizing({
        fleet: dryerFleet,
        waterHeaterInputBtuHr: waterResult.requiredInputBtuHr,
        isMakeupAirDucted,
        hasLouversOrScreens,
        exhaustRunLengthFt,
        gasMainRunLengthFt,
      }),
    [
      dryerFleet,
      waterResult.requiredInputBtuHr,
      isMakeupAirDucted,
      hasLouversOrScreens,
      exhaustRunLengthFt,
      gasMainRunLengthFt,
    ]
  );

  const foundationResult = useMemo(
    () =>
      calculateFoundationAndComplianceSpecs({
        fleet: washerFleet,
        highGExtract200G,
        agitatorCount,
        turnsPerDay: agitatorTurnsPerDay,
        waterCostPerKGal,
        agitatorVendPrice,
        replacementFrontLoadVendPrice: frontLoadVendPrice,
        valuationMultiple: 4.0,
      }),
    [
      washerFleet,
      highGExtract200G,
      agitatorCount,
      agitatorTurnsPerDay,
      waterCostPerKGal,
      agitatorVendPrice,
      frontLoadVendPrice,
    ]
  );

  const facilityBalance = useMemo(
    () =>
      calculateFacilityBalanceAndUtilities({
        washerFleet,
        dryerFleet,
        waterHeaterInputBtuHr: waterResult.requiredInputBtuHr,
      }),
    [washerFleet, dryerFleet, waterResult.requiredInputBtuHr]
  );

  const activeDealTotalWashers = useMemo(
    () => equipmentInput.tiers.reduce((sum, t) => sum + t.washerCount, 0),
    [equipmentInput.tiers]
  );

  function openProUpgrade(featureLabel: string) {
    setPaywallFeature(featureLabel);
    setPaywallOpen(true);
  }

  function handleWasherCountChange(id: WasherClassId, raw: string) {
    const num = Math.max(0, Math.min(200, Math.round(Number(raw) || 0)));
    setWasherFleet((prev) => ({ ...prev, [id]: num }));
    setSyncNotice(null);
  }

  function handleDryerCountChange(id: DryerClassId, raw: string) {
    const num = Math.max(0, Math.min(150, Math.round(Number(raw) || 0)));
    setDryerFleet((prev) => ({ ...prev, [id]: num }));
    setSyncNotice(null);
  }

  function handleSyncFromActiveDeal() {
    if (isProLocked) {
      openProUpgrade('1-Click Active Deal Fleet Sync & Mechanical Sizing');
      return;
    }
    const mapped = mapActiveDealTiersToFleet(equipmentInput.tiers);
    setWasherFleet(mapped.washers);
    setDryerFleet(mapped.dryers);
    setFleetFromDeal(true);
    if (simProInput.waterSewerCostPerKGal > 0) {
      setWaterCostPerKGal(simProInput.waterSewerCostPerKGal);
    }
    const syncedWashers = Object.values(mapped.washers).reduce((a, b) => a + b, 0);
    const syncedDryers = Object.values(mapped.dryers).reduce((a, b) => a + b, 0);
    setSyncNotice(
      `Loaded ${syncedWashers} washers & ${syncedDryers} dryer cabinets from your Active Deal.`
    );
  }

  function handlePrintSpecSheet() {
    if (isProLocked) {
      openProUpgrade('Printable Commercial Mechanical Engineering Spec Sheet');
      return;
    }
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  function handleReset() {
    setWasherFleet({ ...DEFAULT_WASHER_FLEET });
    setDryerFleet({ ...DEFAULT_DRYER_FLEET });
    setFleetFromDeal(false);
    setHotWaterRatio(0.35);
    setCyclesPerHour(1.5);
    setIncomingWaterTempF(65);
    setTargetWaterTempF(125);
    setThermalEfficiency(0.84);
    setIsMakeupAirDucted(false);
    setHasLouversOrScreens(true);
    setExhaustRunLengthFt(14);
    setGasMainRunLengthFt(75);
    setHighGExtract200G(true);
    setAgitatorCount(8);
    setAgitatorTurnsPerDay(3.5);
    setWaterCostPerKGal(14);
    setAgitatorVendPrice(3.25);
    setFrontLoadVendPrice(5.0);
    setSyncNotice(null);
  }

  function renderProGateOverlay(
    moduleTitle: string,
    summaryBullets: string[],
    teaserCards: Array<{ label: string; blurredValue: string; sub: string }>
  ) {
    return (
      <div
        data-testid="eng-pro-paywall-gate"
        className="space-y-5"
      >
        {/* Blurred Live Telemetry Preview */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 select-none" aria-hidden="true">
          {teaserCards.map((card) => (
            <div
              key={card.label}
              className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-1.5"
            >
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                {card.label}
              </div>
              <div className="text-2xl font-extrabold font-mono text-[#E5C989] blur-[6px] opacity-80">
                {card.blurredValue}
              </div>
              <div className="text-[11px] font-mono text-slate-500">{card.sub}</div>
            </div>
          ))}
        </div>

        {/* Institutional Pro Paywall Conversion Card */}
        <div className="rounded-xl bg-[#0F172A] border border-[#C8A661]/55 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>WashBizHub Pro Engineering Module</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-white">
              Unlock {moduleTitle}
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Water Heater &amp; BTU Sizing is 100% free. Upgrade to{' '}
              <strong className="text-white">WashBizHub Pro ($149/mo)</strong> or{' '}
              <strong className="text-white">Broker / Elite ($399/mo)</strong> to unlock full dryer exhaust manifold sizing, NFPA 54 gas pipe sizing, 200G concrete slab &amp; Grade 5 anchor bolt specs, ADA checklists, agitator-to-200G ROI modeling, and Deal Simulator Pro up to $3.5M.
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-slate-200">
              {summaryBullets.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#2BB5B2] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col gap-2.5 shrink-0 lg:min-w-[260px]">
            <button
              type="button"
              data-testid="eng-unlock-pro-btn"
              onClick={() => openProUpgrade(moduleTitle)}
              className="min-h-[46px] px-5 py-3 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors shadow-md"
            >
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Unlock Pro Suite ($149/mo)</span>
            </button>

            {onNavigate && (
              <button
                type="button"
                data-testid="eng-gate-templates-btn"
                onClick={() => onNavigate('/templates')}
                className="min-h-[42px] px-4 py-2.5 rounded-lg border border-slate-700 hover:border-[#C8A661] bg-[#0A1628] text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <span>Or Get SBA Buildout Workbooks ($39–$99)</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              </button>
            )}
            <p className="text-[11px] text-center text-slate-400">
              30-day money-back guarantee · Instant Stripe unlock
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      data-testid="facility-engineering-suite"
      aria-labelledby="facility-engineering-heading"
      className="rounded-2xl bg-[#0A1628] border border-slate-800 text-white shadow-xl overflow-hidden"
    >
      {/* Top Bar */}
      <div className="px-5 sm:px-7 py-5 border-b border-slate-800 bg-[#081222] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider font-bold">
            <span className="inline-flex items-center gap-1.5 text-[#C8A661]">
              <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Pre-Buildout &amp; Retool Mechanical Sizing</span>
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            {!isProLocked ? (
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{proAccess.isAdmin ? 'Admin Full Access' : 'Pro Suite Unlocked'}</span>
              </span>
            ) : (
              <span className="text-[#2BB5B2]">Water Sizing Free · Full Suite Pro</span>
            )}
          </div>
          <h2
            id="facility-engineering-heading"
            className={`${compactHeader ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'} font-extrabold tracking-tight text-white`}
          >
            Laundromat Mechanical &amp; Buildout Sizing Suite
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Verify tankless water heater count, dryer exhaust manifolds, make-up air, natural gas pipe diameter, 200G concrete slab specs, ADA clearances, and agitator-replacement NOI before signing a lease or equipment order.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeDealTotalWashers > 0 && (
            <button
              type="button"
              data-testid="eng-sync-deal-btn"
              onClick={handleSyncFromActiveDeal}
              className="min-h-[42px] lg:min-h-[38px] px-3.5 py-2 rounded-lg border border-[#2BB5B2]/50 bg-[#2BB5B2]/10 hover:bg-[#2BB5B2]/20 text-[#8AE3E0] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {isProLocked ? (
                <Lock className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Load Active Deal Fleet ({activeDealTotalWashers}W)</span>
            </button>
          )}
          <button
            type="button"
            data-testid="eng-print-spec-btn"
            onClick={handlePrintSpecSheet}
            className="min-h-[42px] lg:min-h-[38px] px-3 py-2 rounded-lg border border-slate-700 bg-[#0F172A] hover:border-[#C8A661] text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {isProLocked ? (
              <Lock className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            ) : (
              <Printer className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            )}
            <span>Print Spec Sheet</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[42px] lg:min-h-[38px] px-3 py-2 rounded-lg border border-slate-700 bg-[#0F172A] hover:border-slate-500 text-slate-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {syncNotice && (
        <div
          role="status"
          className="px-5 sm:px-7 py-2.5 bg-emerald-950/40 border-b border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{syncNotice}</span>
        </div>
      )}

      {/* Institutional Mechanical Balance Bar (1.5x-2.0x Ratio, Make-Up Air CFM, Sanitary Drain GPM & 3-Phase Electrical) */}
      <div
        data-testid="eng-facility-balance-strip"
        className="px-5 sm:px-7 py-3.5 bg-[#0B172B] border-b border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div
          className={`rounded-lg p-3 border ${
            facilityBalance.ratioStatus === 'optimal_1_5_to_2_0'
              ? 'bg-emerald-950/30 border-emerald-500/40'
              : 'bg-amber-950/30 border-amber-500/45'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Dryer : Washer Ratio</span>
            <span
              className={
                facilityBalance.ratioStatus === 'optimal_1_5_to_2_0'
                  ? 'text-emerald-300 font-bold'
                  : 'text-amber-300 font-bold'
              }
            >
              Target 1.5×–2.0×
            </span>
          </div>
          <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-white">
            {facilityBalance.dryerToWasherRatio.toFixed(2)}×
            <span className="ml-1.5 text-[11px] font-normal text-slate-400">
              ({fmtInt(facilityBalance.totalDryerCapacityLbs)} lb / {fmtInt(facilityBalance.totalWasherCapacityLbs)} lb)
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-300 leading-snug">
            {facilityBalance.ratioGuidance}
          </div>
        </div>

        <div className="rounded-lg p-3 bg-[#0F172A] border border-slate-800">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            Make-Up Air Demand
          </div>
          <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[#E5C989]">
            {fmtInt(facilityBalance.totalMakeupAirCfm)} CFM
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-400">
            {fmtInt(facilityBalance.dryerExhaustCfm)} exhaust + {fmtInt(facilityBalance.combustionAirCfm)} comb. CFM
          </div>
        </div>

        <div className="rounded-lg p-3 bg-[#0F172A] border border-slate-800">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            Sanitary Drain Peak
          </div>
          <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[#2BB5B2]">
            {facilityBalance.peakSanitaryDrainGpm.toFixed(1)} GPM
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-400">
            {facilityBalance.recommendedSewerMainIn}" sewer main · {facilityBalance.minLintInterceptorGal} gal lint trap
          </div>
        </div>

        <div className="rounded-lg p-3 bg-[#0F172A] border border-slate-800">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            3-Phase Electrical Panel
          </div>
          <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-white">
            {facilityBalance.recommendedMainPanelAmps}A · 3Φ
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-400">
            {facilityBalance.threePhase208vAmps}A @ 208V · {facilityBalance.threePhase240vAmps}A @ 240V (125% NEC)
          </div>
        </div>
      </div>

      {/* Segmented Engineering Tabs */}
      <div className="px-4 sm:px-7 pt-3 sm:pt-4 border-b border-slate-800 bg-[#0A1628] overflow-x-auto no-scrollbar">
        <div
          role="tablist"
          aria-label="Mechanical sizing modules"
          className="grid grid-cols-3 lg:inline-flex items-center gap-1 w-full lg:w-auto"
        >
          <button
            type="button"
            role="tab"
            data-testid="eng-tab-water"
            aria-selected={subTab === 'water'}
            onClick={() => setSubTab('water')}
            className={`min-h-[44px] px-2 sm:px-3.5 lg:px-4 py-2.5 text-xs lg:text-sm font-bold inline-flex items-center justify-center lg:justify-start gap-1.5 lg:gap-2 border-b-2 transition-colors whitespace-nowrap ${
              subTab === 'water'
                ? 'border-[#C8A661] text-[#E5C989]'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Droplets className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">Water &amp; BTU</span>
            <span className="hidden lg:inline">1. Water Heater &amp; BTU Sizing</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="eng-tab-dryer"
            aria-selected={subTab === 'dryer'}
            onClick={() => setSubTab('dryer')}
            className={`min-h-[44px] px-2 sm:px-3.5 lg:px-4 py-2.5 text-xs lg:text-sm font-bold inline-flex items-center justify-center lg:justify-start gap-1.5 lg:gap-2 border-b-2 transition-colors whitespace-nowrap ${
              subTab === 'dryer'
                ? 'border-[#C8A661] text-[#E5C989]'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            {isProLocked ? (
              <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            ) : (
              <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="lg:hidden">Vent &amp; Gas</span>
            <span className="hidden lg:inline">2. Dryer Exhaust, Make-Up Air &amp; Gas</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="eng-tab-foundation"
            aria-selected={subTab === 'foundation'}
            onClick={() => setSubTab('foundation')}
            className={`min-h-[44px] px-2 sm:px-3.5 lg:px-4 py-2.5 text-xs lg:text-sm font-bold inline-flex items-center justify-center lg:justify-start gap-1.5 lg:gap-2 border-b-2 transition-colors whitespace-nowrap ${
              subTab === 'foundation'
                ? 'border-[#C8A661] text-[#E5C989]'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            {isProLocked ? (
              <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            ) : (
              <HardHat className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="lg:hidden">Slab &amp; ADA</span>
            <span className="hidden lg:inline">3. Slab, Anchor Bolts, ADA &amp; Agitators</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-5 sm:p-7 space-y-6">
        {/* ================================================================ */}
        {/* TAB 1: WATER HEATER & COMMERCIAL TANKLESS BTU SIZING (FREE HOOK) */}
        {/* ================================================================ */}
        {subTab === 'water' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Inputs */}
            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold inline-flex items-center gap-2">
                    Washer Fleet Mix
                    {washerFleetAssumed && <AssumedBadge />}
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-300">
                    Total: <strong className="text-white">{waterResult.totalWashers}</strong> washers
                  </span>
                </div>
                <div className="divide-y divide-slate-800/80">
                  {WASHER_CLASS_SPECS.map((spec) => (
                    <div
                      key={spec.id}
                      className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-slate-900/60"
                    >
                      <label
                        htmlFor={`eng-washer-${spec.id}`}
                        className="text-xs text-slate-200 flex-1 min-w-0"
                      >
                        <span className="font-semibold text-white block truncate">
                          {spec.label}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {spec.totalGalPerCycle} gal/cycle total
                        </span>
                      </label>
                      <input
                        id={`eng-washer-${spec.id}`}
                        data-testid={`eng-washer-${spec.id}`}
                        type="number"
                        min={0}
                        max={200}
                        value={washerFleet[spec.id]}
                        onChange={(e) => handleWasherCountChange(spec.id, e.target.value)}
                        className="w-20 min-h-[36px] px-2.5 py-1 rounded-md bg-[#0A1628] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-right text-sm font-mono tabular-nums text-white"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Climate & Thermal Parameters */}
              <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-4">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold inline-flex items-center gap-2">
                  Groundwater Climate &amp; Thermal Specs
                  {waterParamsAssumed && <AssumedBadge />}
                </h3>

                <div className="space-y-2">
                  <span className="block text-[11px] font-semibold text-slate-300">
                    Incoming Cold Water Climate Preset
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {GROUNDWATER_CLIMATE_PRESETS.map((preset) => {
                      const active = incomingWaterTempF === preset.incomingTempF;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`eng-climate-${preset.id}`}
                          onClick={() => setIncomingWaterTempF(preset.incomingTempF)}
                          className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                            active
                              ? 'border-[#C8A661] bg-[#C8A661]/15 text-white'
                              : 'border-slate-700 bg-[#0A1628] text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <div className="text-xs font-mono font-bold tabular-nums">
                            {preset.incomingTempF}°F
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{preset.region}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="eng-incoming-temp"
                      className="block text-[11px] font-semibold text-slate-300 mb-1"
                    >
                      Incoming Temp (°F)
                    </label>
                    <input
                      id="eng-incoming-temp"
                      data-testid="eng-incoming-temp"
                      type="number"
                      min={32}
                      max={85}
                      value={incomingWaterTempF}
                      onChange={(e) => setIncomingWaterTempF(Number(e.target.value) || 40)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="eng-target-temp"
                      className="block text-[11px] font-semibold text-slate-300 mb-1"
                    >
                      Target Supply (°F)
                    </label>
                    <input
                      id="eng-target-temp"
                      type="number"
                      min={105}
                      max={145}
                      value={targetWaterTempF}
                      onChange={(e) => setTargetWaterTempF(Number(e.target.value) || 125)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="eng-hot-ratio"
                      className="block text-[11px] font-semibold text-slate-300 mb-1"
                    >
                      Hot Water Share
                    </label>
                    <select
                      id="eng-hot-ratio"
                      value={hotWaterRatio}
                      onChange={(e) => setHotWaterRatio(Number(e.target.value))}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md bg-[#0A1628] border border-slate-700 text-xs font-mono text-white"
                    >
                      <option value={0.35}>35% — Conservative Peak</option>
                      <option value={0.3}>30% — Mixed Fleet</option>
                      <option value={0.25}>25% — HE Front-Load</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="eng-efficiency"
                      className="block text-[11px] font-semibold text-slate-300 mb-1"
                    >
                      Heater Efficiency
                    </label>
                    <select
                      id="eng-efficiency"
                      data-testid="eng-efficiency"
                      value={thermalEfficiency}
                      onChange={(e) => setThermalEfficiency(Number(e.target.value))}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md bg-[#0A1628] border border-slate-700 text-xs font-mono text-white"
                    >
                      <option value={0.84}>84% — Non-Condensing</option>
                      <option value={0.95}>95% — Condensing Tankless</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                    <label htmlFor="eng-cycles-hr" className="font-semibold">
                      Peak Weekend Load (Cycles / Hr)
                    </label>
                    <span className="font-mono font-bold text-[#E5C989] tabular-nums">
                      {cyclesPerHour.toFixed(1)} cycles/hr
                    </span>
                  </div>
                  <input
                    id="eng-cycles-hr"
                    type="range"
                    min={0.8}
                    max={2.0}
                    step={0.1}
                    value={cyclesPerHour}
                    onChange={(e) => setCyclesPerHour(Number(e.target.value))}
                    className="w-full accent-[#C8A661]"
                  />
                </div>
              </div>
            </div>

            {/* Right Engineering Telemetry */}
            <div className="lg:col-span-7 space-y-5">
              {/* 4-KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#0F172A] border border-[#C8A661]/55 p-4 space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    199k Tankless Units
                  </div>
                  <div
                    data-testid="eng-tankless-units"
                    className="text-2xl font-extrabold font-mono tabular-nums text-[#E5C989] whitespace-nowrap"
                  >
                    {waterResult.tanklessUnitsRequired}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    N+1 Backup: <strong className="text-white">{waterResult.tanklessUnitsWithRedundancy}</strong>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Peak Hot Demand
                  </div>
                  <div
                    data-testid="eng-peak-gpm"
                    className="text-2xl font-extrabold font-mono tabular-nums text-[#2BB5B2] whitespace-nowrap"
                  >
                    {waterResult.peakHotGpm.toFixed(2)}
                    <span className="text-xs font-semibold text-slate-400 ml-1">GPM</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {fmtInt(waterResult.totalHotGph)} GPH · ΔT {waterResult.tempRiseF}°F
                  </div>
                </div>

                <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Input Load Needed
                  </div>
                  <div
                    data-testid="eng-input-btu"
                    className="text-2xl font-extrabold font-mono tabular-nums text-white whitespace-nowrap"
                  >
                    {fmtInt(waterResult.requiredInputBtuHr)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    BTU/hr ({Math.round(thermalEfficiency * 100)}% eff)
                  </div>
                </div>

                <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Surge Buffer Tank
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-white whitespace-nowrap">
                    {waterResult.recommendedBufferTankGallons}
                    <span className="text-xs font-semibold text-slate-400 ml-1">gal</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Total peak: {fmtInt(waterResult.totalPeakWaterGph)} GPH
                  </div>
                </div>
              </div>

              {/* Per-Class Water Demand Breakdown Table */}
              <div className="rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                    Peak Hot Water Load Breakdown
                  </h3>
                  <span className="text-[11px] font-mono text-slate-400">
                    Formula: GPM × 499.8 × ΔT ÷ Efficiency
                  </span>
                </div>

                {waterResult.lineItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Enter at least 1 washer on the left to compute peak GPM and commercial tankless heater requirements.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400 font-mono uppercase text-[10px]">
                          <th className="py-2.5 px-4 text-left font-semibold">Washer Class</th>
                          <th className="py-2.5 px-3 text-right font-semibold">Qty</th>
                          <th className="py-2.5 px-3 text-right font-semibold">Cycle Gal</th>
                          <th className="py-2.5 px-3 text-right font-semibold">
                            Hot ({waterResult.estimatedPeakHotWaterPercent}%)
                          </th>
                          <th className="py-2.5 px-4 text-right font-semibold">Peak Hot GPH</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {waterResult.lineItems.map((row) => (
                          <tr key={row.id} className="hover:bg-slate-900/50">
                            <td className="py-2.5 px-4 font-medium text-slate-200">{row.label}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-white">
                              {row.count}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                              {row.totalGalPerCycle}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                              {row.hotGalPerCycle.toFixed(1)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#2BB5B2]">
                              {row.hotGph.toFixed(1)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-slate-700 bg-[#0A1628] font-mono">
                          <td className="py-2.5 px-4 font-bold text-white">Total Peak Demand</td>
                          <td className="py-2.5 px-3 text-right font-bold text-white tabular-nums">
                            {waterResult.totalWashers}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-400">—</td>
                          <td className="py-2.5 px-3 text-right text-slate-400">—</td>
                          <td className="py-2.5 px-4 text-right font-bold text-[#E5C989] tabular-nums">
                            {waterResult.totalHotGph.toFixed(1)} GPH ({waterResult.peakHotGpm.toFixed(2)} GPM)
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              {/* Engineering Warnings */}
              {waterResult.warnings.length > 0 && (
                <div className="rounded-xl bg-amber-950/25 border border-amber-500/35 p-4 space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Hot Water Mechanical Notes</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-amber-100/90 leading-relaxed">
                    {waterResult.warnings.map((w, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-amber-400 font-mono">•</span>
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Free -> Pro Contextual Prompt Strip */}
              {isProLocked && (
                <div className="rounded-xl bg-[#0F172A] border border-[#C8A661]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 text-xs">
                    <div className="font-bold text-[#E5C989]">
                      Need Dryer Exhaust Manifolds, Gas Pipe Sizing &amp; 200G Slab Specs?
                    </div>
                    <p className="text-slate-300">
                      Unlock Modules 2 &amp; 3 plus printable spec sheets and Deal Simulator Pro ($3.5M cap).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openProUpgrade('Full Mechanical Buildout & Retool Suite')}
                    className="min-h-[38px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors"
                  >
                    Unlock Pro ($149/mo)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: DRYER EXHAUST MANIFOLD, MAKE-UP AIR & GAS SUPPLY (PRO)    */}
        {/* ================================================================ */}
        {subTab === 'dryer' &&
          (isProLocked ? (
            renderProGateOverlay(
              'Dryer Exhaust Manifold, Make-Up Air & Gas Loop Engine',
              [
                'Unobstructed make-up air (sq in & sq ft) with ducted +25% & louver +30% modifiers',
                '1-to-12 station rigid galvanized exhaust manifold sizing & multi-bank splitting',
                'NFPA 54 Schedule 40 natural gas main NPT pipe & 1" equalization loop specs',
                'Fire-code 1,200 FPM air velocity, 45° wye & gravity water-heater CO isolation rules',
              ],
              [
                { label: 'Make-Up Air Needed', blurredValue: '5,502 in²', sub: 'Net free area' },
                { label: 'Exhaust Manifold', blurredValue: '32" dia', sub: 'Dual bank split' },
                { label: 'Combined Gas Load', blurredValue: '3.29M BTU', sub: 'Dryers + heaters' },
                { label: 'Gas Main Supply', blurredValue: '4" NPT', sub: 'Schedule 40 main' },
              ]
            )
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Dryer Fleet & Duct Inputs */}
              <div className="lg:col-span-5 space-y-5">
                <div className="rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold inline-flex items-center gap-2">
                      Commercial Dryer Fleet
                      {dryerFleetAssumed && <AssumedBadge />}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-300">
                      <strong className="text-white">{dryerResult.totalDryerUnits}</strong> cabinets ·{' '}
                      <strong className="text-white">{dryerResult.totalDryerPockets}</strong> pockets
                    </span>
                  </div>
                  <div className="divide-y divide-slate-800/80">
                    {DRYER_CLASS_SPECS.map((spec) => (
                      <div
                        key={spec.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-900/60"
                      >
                        <label
                          htmlFor={`eng-dryer-${spec.id}`}
                          className="text-xs text-slate-200 flex-1 min-w-0"
                        >
                          <span className="font-semibold text-white block truncate">
                            {spec.label}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">
                            {fmtInt(spec.btuHr)} BTU/hr · {spec.makeupAirSqIn} sq in air · {spec.exhaustDiameterIn}" vent
                          </span>
                        </label>
                        <input
                          id={`eng-dryer-${spec.id}`}
                          data-testid={`eng-dryer-${spec.id}`}
                          type="number"
                          min={0}
                          max={150}
                          value={dryerFleet[spec.id]}
                          onChange={(e) => handleDryerCountChange(spec.id, e.target.value)}
                          className="w-20 min-h-[36px] px-2.5 py-1 rounded-md bg-[#0A1628] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-right text-sm font-mono tabular-nums text-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-4">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold inline-flex items-center gap-2">
                    Make-Up Air &amp; Piping Modifiers
                    {dryerParamsAssumed && <AssumedBadge />}
                  </h3>

                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-200">
                    <input
                      type="checkbox"
                      data-testid="eng-makeup-ducted"
                      checked={isMakeupAirDucted}
                      onChange={(e) => setIsMakeupAirDucted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-[#C8A661]"
                    />
                    <span>
                      <strong className="text-white">Ducted Make-Up Air (+25% area)</strong>
                      <span className="block text-[11px] text-slate-400">
                        Required whenever outdoor air travels through sheet-metal ducting into the bulkhead.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-200">
                    <input
                      type="checkbox"
                      data-testid="eng-makeup-louvered"
                      checked={hasLouversOrScreens}
                      onChange={(e) => setHasLouversOrScreens(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-600 accent-[#C8A661]"
                    />
                    <span>
                      <strong className="text-white">Louvered / Screened Intake (+30% free area)</strong>
                      <span className="block text-[11px] text-slate-400">
                        Compensates for ~75% net free-area restriction on weather louvers &amp; bird screens.
                      </span>
                    </span>
                  </label>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor="eng-exhaust-run"
                        className="block text-[11px] font-semibold text-slate-300 mb-1"
                      >
                        Exhaust Run Length (ft)
                      </label>
                      <input
                        id="eng-exhaust-run"
                        type="number"
                        min={6}
                        max={100}
                        value={exhaustRunLengthFt}
                        onChange={(e) => setExhaustRunLengthFt(Number(e.target.value) || 14)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="eng-gas-run"
                        className="block text-[11px] font-semibold text-slate-300 mb-1"
                      >
                        Gas Meter Run (ft)
                      </label>
                      <input
                        id="eng-gas-run"
                        type="number"
                        min={15}
                        max={250}
                        value={gasMainRunLengthFt}
                        onChange={(e) => setGasMainRunLengthFt(Number(e.target.value) || 75)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Dryer & Gas Telemetry */}
              <div className="lg:col-span-7 space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[#0F172A] border border-[#C8A661]/55 p-4 space-y-1">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      Make-Up Air Needed
                    </div>
                    <div
                      data-testid="eng-makeup-sqin"
                      className="text-2xl font-extrabold font-mono tabular-nums text-[#E5C989] whitespace-nowrap"
                    >
                      {fmtInt(dryerResult.adjustedMakeupAirSqIn)}
                      <span className="text-xs font-semibold text-slate-400 ml-1">in²</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {dryerResult.adjustedMakeupAirSqFt.toFixed(1)} sq ft net opening
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-1">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      Exhaust Manifold
                    </div>
                    <div
                      data-testid="eng-manifold-diam"
                      className="text-2xl font-extrabold font-mono tabular-nums text-[#2BB5B2] whitespace-nowrap"
                    >
                      {dryerResult.recommendedManifoldDiameterIn > 0
                        ? `${dryerResult.recommendedManifoldDiameterIn}"`
                        : '—'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {dryerResult.recommendedManifoldCount} bank(s) · {dryerResult.stationsPerManifold} units/bank
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-1">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      Combined Gas Load
                    </div>
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-white whitespace-nowrap">
                      {dryerResult.combinedFacilityBtuHr >= 1_000_000
                        ? `${(dryerResult.combinedFacilityBtuHr / 1_000_000).toFixed(2)}M`
                        : fmtInt(dryerResult.combinedFacilityBtuHr)}
                      <span className="text-xs font-semibold text-slate-400 ml-1">BTU/hr</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Design (+15%): {fmtMillionsBtu(dryerResult.designGasLoadBtuHr)}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-1">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      Gas Main Supply
                    </div>
                    <div
                      data-testid="eng-gas-main"
                      className="text-lg sm:text-xl font-extrabold font-mono tabular-nums text-white leading-tight"
                    >
                      {dryerResult.recommendedGasMainNpt}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      1" loop behind dryers
                    </div>
                  </div>
                </div>

                {dryerResult.warnings.length > 0 && (
                  <div className="rounded-xl bg-amber-950/25 border border-amber-500/35 p-4 space-y-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Airflow &amp; Gas Supply Advisories</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-amber-100/90 leading-relaxed">
                      {dryerResult.warnings.map((w, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-amber-400 font-mono">•</span>
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Mandatory Installation & Code Specs */}
                <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                      Commercial Dryer Venting &amp; Gas Loop Code Standards
                    </h3>
                    <span className="text-[11px] font-mono text-[#2BB5B2]">
                      Min Velocity: {fmtInt(dryerResult.minDuctAirVelocityFpm)} FPM · Cleanouts every {dryerResult.cleanoutIntervalFt} ft
                    </span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                    {dryerResult.safetyRules.map((rule, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="w-4 h-4 text-[#2BB5B2] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ))}

        {/* ================================================================ */}
        {/* TAB 3: CONCRETE SLAB, ANCHOR BOLTS, ADA & AGITATOR NOI (PRO)     */}
        {/* ================================================================ */}
        {subTab === 'foundation' &&
          (isProLocked ? (
            renderProGateOverlay(
              '200G Concrete Slab, Anchor Bolts, ADA & Agitator ROI Engine',
              [
                '3,500 PSI concrete slab thickness & monolithic excavation depth auto-sized to max washer',
                'Grade 5 SAE anchor bolt embedment, 1/2" non-shrink grout & 90 ± 9 ft-lbs dry torque specs',
                'Legacy top-loader agitator replacement calculator (water, gas & 4.0× equity uplift)',
                'Complete ADA restroom turning-circle, toilet/lavatory & stack-dryer clearance matrix',
              ],
              [
                { label: 'Min Concrete Slab', blurredValue: '6" slab', sub: '3,500 PSI reinforced' },
                { label: 'Anchor Bolt Spec', blurredValue: '5/8" Gr5', sub: 'Vibratory acrylic / J-bolt' },
                { label: 'Agitator NOI Lift', blurredValue: '+$21,334', sub: 'Annual water + gas + vend' },
                { label: 'Store Value Lift', blurredValue: '+$85,336', sub: 'At 4.0x SDE multiple' },
              ]
            )
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* Concrete Slab & Anchor Bolts */}
                <div className="rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                        Hard-Mount Concrete Slab &amp; Anchor Bolt Spec
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Auto-sized from heaviest washer in your fleet ({foundationResult.maxWasherCapacityLbs || 0} lb max)
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={highGExtract200G}
                        onChange={(e) => setHighGExtract200G(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-600 accent-[#C8A661]"
                      />
                      <span className="font-mono text-[11px]">200G Variable-Speed</span>
                    </label>
                  </div>

                  <dl className="divide-y divide-slate-800/80 text-xs">
                    <div className="px-5 py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-400">Min Concrete Strength</dt>
                      <dd className="font-mono font-bold text-white tabular-nums">
                        {fmtInt(foundationResult.minConcretePsi)} PSI reinforced at grade
                      </dd>
                    </div>
                    <div className="px-5 py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-400">Min Existing Slab Thickness</dt>
                      <dd
                        data-testid="eng-slab-thickness"
                        className="font-mono font-extrabold text-[#E5C989] tabular-nums"
                      >
                        {foundationResult.minExistingSlabInches}" concrete ({foundationResult.monolithicExcavationInches}" new excavation)
                      </dd>
                    </div>
                    <div className="px-5 py-3 flex items-start justify-between gap-4">
                      <dt className="text-slate-400 shrink-0">Anchor Bolt Rating</dt>
                      <dd className="font-mono text-right text-slate-200">
                        {foundationResult.anchorBoltSpec} ({foundationResult.anchorBoltEmbedmentIn}" embedment)
                      </dd>
                    </div>
                    <div className="px-5 py-3 flex items-start justify-between gap-4">
                      <dt className="text-slate-400 shrink-0">Grouting &amp; Dry Torque</dt>
                      <dd className="font-mono text-right text-slate-200">
                        {foundationResult.groutSpec}; {foundationResult.torqueSpecFtLbs}
                      </dd>
                    </div>
                    <div className="px-5 py-3 flex items-center justify-between gap-4">
                      <dt className="text-slate-400">Steel Base Frames</dt>
                      <dd
                        className={`font-mono font-bold ${
                          foundationResult.steelBaseAllowed ? 'text-[#2BB5B2]' : 'text-red-400'
                        }`}
                      >
                        {foundationResult.steelBaseAllowed
                          ? 'Permitted on 20–60 lb (bolted & grouted)'
                          : 'PROHIBITED on 80–100 lb washers'}
                      </dd>
                    </div>
                    <div className="px-5 py-3 space-y-1">
                      <dt className="text-slate-400">Elevated Concrete Pad Rule</dt>
                      <dd className="text-slate-300 leading-relaxed">
                        {foundationResult.elevatedPadRule}
                      </dd>
                    </div>
                  </dl>

                  <div className="p-4 bg-amber-950/20 border-t border-amber-500/30 space-y-1.5">
                    {foundationResult.foundationWarnings.map((warn, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-[11px] text-amber-200/95 leading-relaxed">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{warn}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Agitator (Top-Loader) Replacement ROI Calculator */}
                <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-4">
                  <div className="space-y-1 pb-2 border-b border-slate-800">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold inline-flex items-center gap-2">
                      Legacy Agitator Replacement ROI Calculator
                      {agitatorAssumed && <AssumedBadge />}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Quantify water savings, dryer gas reduction, and equity uplift from replacing high-water top-loaders with 200G front-loaders.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="eng-agitators" className="block text-[11px] text-slate-300 mb-1">
                        Top-Loaders Replaced
                      </label>
                      <input
                        id="eng-agitators"
                        data-testid="eng-agitators"
                        type="number"
                        min={0}
                        max={80}
                        value={agitatorCount}
                        onChange={(e) => setAgitatorCount(Number(e.target.value) || 0)}
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="eng-ag-tpd" className="block text-[11px] text-slate-300 mb-1">
                        Turns / Day
                      </label>
                      <input
                        id="eng-ag-tpd"
                        type="number"
                        min={1}
                        max={10}
                        step={0.5}
                        value={agitatorTurnsPerDay}
                        onChange={(e) => setAgitatorTurnsPerDay(Number(e.target.value) || 3)}
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="eng-ag-water" className="block text-[11px] text-slate-300 mb-1">
                        Water+Sewer ($/kGal)
                      </label>
                      <input
                        id="eng-ag-water"
                        type="number"
                        min={3}
                        max={40}
                        step={0.5}
                        value={waterCostPerKGal}
                        onChange={(e) => setWaterCostPerKGal(Number(e.target.value) || 14)}
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="eng-ag-vend" className="block text-[11px] text-slate-300 mb-1">
                        Top-Load Vend ($)
                      </label>
                      <input
                        id="eng-ag-vend"
                        type="number"
                        min={1.5}
                        max={10}
                        step={0.25}
                        value={agitatorVendPrice}
                        onChange={(e) => setAgitatorVendPrice(Number(e.target.value) || 3.25)}
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                      />
                    </div>
                    <div className="col-span-2">
                      <label htmlFor="eng-fl-vend" className="block text-[11px] text-slate-300 mb-1">
                        Replacement 200G Front-Load Vend ($)
                      </label>
                      <input
                        id="eng-fl-vend"
                        type="number"
                        min={2}
                        max={15}
                        step={0.25}
                        value={frontLoadVendPrice}
                        onChange={(e) => setFrontLoadVendPrice(Number(e.target.value) || 5.0)}
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-md bg-[#0A1628] border border-slate-700 text-sm font-mono tabular-nums text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="rounded-lg bg-[#0A1628] border border-slate-800 p-3.5">
                      <div className="text-[11px] font-mono text-slate-400">Annual NOI Uplift</div>
                      <div className="text-xl font-extrabold font-mono tabular-nums text-[#2BB5B2] mt-0.5">
                        +{fmtUSD(foundationResult.agitatorAnalysis.totalAnnualNoiUpliftDollars)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1">
                        {fmtInt(foundationResult.agitatorAnalysis.annualWaterGallonsSaved)} gal water saved/yr
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#0A1628] border border-[#C8A661]/50 p-3.5">
                      <div className="text-[11px] font-mono text-slate-400">
                        Implied Store Value Lift (4.0×)
                      </div>
                      <div
                        data-testid="eng-agitator-value-uplift"
                        className="text-xl font-extrabold font-mono tabular-nums text-[#E5C989] mt-0.5"
                      >
                        +{fmtUSD(foundationResult.agitatorAnalysis.impliedStoreValueUpliftDollars)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1">
                        Water {fmtUSD(foundationResult.agitatorAnalysis.annualWaterSavingsDollars)} + Gas{' '}
                        {fmtUSD(foundationResult.agitatorAnalysis.annualDryerGasSavingsDollars)} + Vend
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Row: ADA Facility Clearances + Independent Due Diligence */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <div className="rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden">
                  <div className="px-5 py-3 border-b border-slate-800">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                      ADA Restroom &amp; Floor-Plan Clearance Specs
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-800/80">
                    {foundationResult.adaChecklist.map((item) => (
                      <div key={item.area} className="px-5 py-3 flex items-start justify-between gap-4 text-xs">
                        <div>
                          <div className="font-bold text-white">{item.area}</div>
                          <div className="text-[11px] text-slate-400">{item.requirement}</div>
                        </div>
                        <div className="font-mono font-semibold text-[#2BB5B2] text-right shrink-0 max-w-[52%]">
                          {item.spec}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Independent Due Diligence Warning & Action Bar */}
                <div className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-4">
                  <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Independent Verification Standard</span>
                  </div>
                  <h3 className="text-base font-extrabold text-white">
                    Never Sign a Lease or Retool Order on Verbal Assurances
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Unverified buildout estimates routinely underestimate slab thickness, gas meter capacity, exhaust make-up air, and utility costs. Always verify 12 months of municipal water bills, core-test existing concrete before ordering 200G washers, and run independent SBA DSCR underwriting.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {onRequestEquipmentQuote && (
                      <button
                        type="button"
                        onClick={onRequestEquipmentQuote}
                        className="min-h-[40px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <span>Request Equipment Quote</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    )}
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('/templates')}
                        className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] bg-[#0A1628] text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <span>Equipment &amp; Startup Workbooks ($39–$99)</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
      </div>

      {/* Pro Paywall Modal (Stripe Checkout + Live Entitlement Unlock) */}
      <ProPaywallModal
        open={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        featureLabel={paywallFeature}
        initialTier="pro_monthly"
        syncedAddress={syncedLocation?.address || simProInput.propertyLabel}
        onVerifiedSubscription={(sub) => {
          setVerifiedSub(sub);
          setPaywallOpen(false);
        }}
      />
    </section>
  );
}
