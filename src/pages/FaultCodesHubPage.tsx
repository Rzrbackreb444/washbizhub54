import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  Lock,
  Package,
  QrCode,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import SeoHead from '../components/SeoHead';
import BlurredPaywallGate from '../components/BlurredPaywallGate';
import ProPaywallModal, { type UnlockModalTierId } from '../components/ProPaywallModal';
import SafetyLockoutAlert from '../components/diagnostics/SafetyLockoutAlert';
import PhotoDiagnosisPanel, {
  type FixOrReplacePrefillPayload,
} from '../components/diagnostics/PhotoDiagnosisPanel';
import FixOrReplacePanel from '../components/diagnostics/FixOrReplacePanel';
import SymptomQuickStartPanel from '../components/diagnostics/SymptomQuickStartPanel';
import DiagnosticTechWorkflowsPanel from '../components/diagnostics/DiagnosticTechWorkflowsPanel';
import LiveQrScannerPanel from '../components/diagnostics/LiveQrScannerPanel';
import { PlainEnglishMetricGrid } from '../components/PlainEnglishCallout';
import { translateFaultCodeDiagnosis } from '../engines/plain-english-translator';
import {
  AADVANTAGE_DISTRIBUTOR_URL,
  getPartOrderLinks,
} from '../config/oem-parts-links';
import {
  getErrorCodeBrands,
  getErrorCodeBySlug,
  getRelatedErrorCodes,
  PUBLIC_ERROR_CODES,
} from '../config/error-code-slugs';
import { buildErrorCodeSeo, SEO_METADATA } from '../config/seoMetadata';
import type { EquipmentBrandId } from '../engines/equipmentValuation';
import type { FixOrReplaceMachineType } from '../engines/fixOrReplace';
import { useJourneyEntitlements } from '../hooks/useJourneyEntitlements';
import BillingNoticeBanner from '../components/BillingNoticeBanner';
import {
  evaluateFaultCodeProcedureAccess,
  getMonthlyFaultLookupState,
  recordFreeFaultCodeLookup,
} from '../lib/journey-paywall';
import {
  buildErrorCodeDetailJsonLd,
  buildErrorCodesHubJsonLd,
} from '../lib/seo-schemas';
import {
  parseMachineQrSearchParams,
  type ParsedMachineQrContext,
  type ScannedQrDecodeResult,
} from '../utils/machineQrHelper';

interface FaultCodesHubPageProps {
  slug?: string | null;
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

type DiagnosticsHubTab = 'codes' | 'qr_scanner' | 'photo' | 'fix_or_replace';

function severityClasses(severity: string): string {
  const s = severity.toLowerCase();
  if (s === 'critical') return 'bg-red-500/15 text-red-300 border-red-500/40';
  if (s === 'high') return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  return 'bg-[#2BB5B2]/15 text-[#2BB5B2] border-[#2BB5B2]/40';
}

function mapManufacturerToBrandId(manufacturer: string): EquipmentBrandId {
  const lower = manufacturer.toLowerCase();
  if (lower.includes('speed queen')) return 'speed_queen';
  if (lower.includes('dexter')) return 'dexter';
  if (lower.includes('girbau') || lower.includes('continental')) return 'continental_girbau';
  if (lower.includes('huebsch')) return 'huebsch';
  if (lower.includes('unimac')) return 'unimac';
  if (lower.includes('wascomat')) return 'wascomat';
  if (lower.includes('electrolux')) return 'electrolux';
  if (lower.includes('maytag')) return 'maytag';
  if (lower.includes('lg')) return 'lg';
  if (lower.includes('alliance')) return 'alliance';
  return 'other';
}

function mapMachineType(rawType: string): FixOrReplaceMachineType {
  const lower = rawType.toLowerCase();
  if (lower.includes('dryer')) return 'dryer';
  if (lower.includes('stack') || lower.includes('combo')) return 'stack';
  return 'washer';
}

export default function FaultCodesHubPage({
  slug,
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: FaultCodesHubPageProps) {
  const {
    hasServiceGuyPro,
    isAdmin: isJourneyAdmin,
    refresh: refreshEntitlements,
    billingNotice,
  } = useJourneyEntitlements();
  const serviceGuyUnlocked = Boolean(isAdmin || isJourneyAdmin || hasServiceGuyPro);

  const [paywallModal, setPaywallModal] = useState<{
    open: boolean;
    featureLabel: string;
    initialTier: UnlockModalTierId;
  }>({
    open: false,
    featureLabel: 'Service Guy AI Pro Diagnostics',
    initialTier: 'service_guy_pro',
  });
  const [lookupQuotaTick, setLookupQuotaTick] = useState(0);

  function openServiceGuyUnlock(
    featureLabel: string,
    initialTier: UnlockModalTierId = 'service_guy_pro'
  ) {
    setPaywallModal({ open: true, featureLabel, initialTier });
  }

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrand, setSelectedBrand] = useState<string>('ALL');
  const [selectedMachineTypeFilter, setSelectedMachineTypeFilter] = useState<string>('ALL');
  const [scannedMachine, setScannedMachine] = useState<ParsedMachineQrContext | null>(() =>
    typeof window !== 'undefined' ? parseMachineQrSearchParams(window.location.search) : null
  );
  const [activeTab, setActiveTab] = useState<DiagnosticsHubTab>('codes');
  const [fixOrReplacePrefill, setFixOrReplacePrefill] =
    useState<FixOrReplacePrefillPayload | null>(null);
  const [showDetailFixCalc, setShowDetailFixCalc] = useState(false);

  const brands = useMemo(() => getErrorCodeBrands(), []);
  const activeCode = useMemo(() => (slug ? getErrorCodeBySlug(slug) : undefined), [slug]);

  // Hydrate brand & machine-type filters automatically when arriving via a scanned Machine QR sticker
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const parsed = parseMachineQrSearchParams(window.location.search);
    setScannedMachine(parsed);
    if (!parsed) return;
    if (parsed.brand) {
      const matched = brands.find(
        (b) => b.toLowerCase() === parsed.brand!.toLowerCase()
      );
      if (matched) {
        setSelectedBrand(matched);
      }
    }
    if (parsed.machineType) {
      const lowerType = parsed.machineType.toLowerCase();
      if (lowerType.includes('washer')) {
        setSelectedMachineTypeFilter('washer');
      } else if (lowerType.includes('dryer') || lowerType.includes('stack')) {
        setSelectedMachineTypeFilter('dryer');
      } else {
        setSelectedMachineTypeFilter('ALL');
      }
    }
  }, [brands]);

  // Track 2 free fault-code detail lookups per calendar month without double-counting revisits
  useEffect(() => {
    if (!activeCode || serviceGuyUnlocked) return;
    const access = evaluateFaultCodeProcedureAccess(activeCode.slug, false);
    if (access.unlocked && !access.alreadyCounted) {
      recordFreeFaultCodeLookup(activeCode.slug);
      setLookupQuotaTick((t) => t + 1);
    }
  }, [activeCode, serviceGuyUnlocked]);

  void lookupQuotaTick;
  const monthlyLookupState = getMonthlyFaultLookupState();
  const activeCodeAccess = activeCode
    ? evaluateFaultCodeProcedureAccess(activeCode.slug, serviceGuyUnlocked)
    : null;

  const filteredCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return PUBLIC_ERROR_CODES.filter((item) => {
      if (selectedBrand !== 'ALL' && item.manufacturer !== selectedBrand) return false;
      if (selectedMachineTypeFilter !== 'ALL') {
        const itemType = item.machineType.toLowerCase();
        if (selectedMachineTypeFilter === 'washer' && !itemType.includes('wash')) return false;
        if (
          selectedMachineTypeFilter === 'dryer' &&
          !itemType.includes('dry') &&
          !itemType.includes('stack')
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.manufacturer.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.machineType.toLowerCase().includes(q) ||
        (item.modelSeries ?? '').toLowerCase().includes(q) ||
        item.possibleCauses.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, selectedBrand, selectedMachineTypeFilter]);

  function handleApplyScannedQrToCatalog(decoded: ScannedQrDecodeResult) {
    setScannedMachine(decoded.context);
    if (decoded.context.brand) {
      const matched = brands.find(
        (b) => b.toLowerCase() === decoded.context.brand!.toLowerCase()
      );
      if (matched) setSelectedBrand(matched);
    }
    if (decoded.context.machineType) {
      const lowerType = decoded.context.machineType.toLowerCase();
      if (lowerType.includes('wash')) setSelectedMachineTypeFilter('washer');
      else if (lowerType.includes('dry') || lowerType.includes('stack'))
        setSelectedMachineTypeFilter('dryer');
      else setSelectedMachineTypeFilter('ALL');
    }
    if (decoded.detectedFaultToken) {
      setSearchQuery(decoded.detectedFaultToken);
    }
    setActiveTab('codes');
  }

  function handleHandoffToFixOrReplace(payload: FixOrReplacePrefillPayload) {
    setFixOrReplacePrefill(payload);
    setActiveTab('fix_or_replace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (slug && activeCode) {
    const related = getRelatedErrorCodes(activeCode, 6);
    const totalPartsLow = activeCode.partsWithPricing.reduce(
      (min, p) => Math.min(min, p.price),
      activeCode.partsWithPricing[0]?.price ?? 0
    );
    const estLaborUsd = Math.max(95, Math.round((activeCode.estimatedRepairTime / 60) * 125));
    const estTotalRepairUsd = Math.round(totalPartsLow + estLaborUsd);

    return (
      <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
        <SeoHead
          title={buildErrorCodeSeo(activeCode).title}
          description={buildErrorCodeSeo(activeCode).description}
          canonicalPath={`/error-codes/${activeCode.slug}`}
          jsonLd={buildErrorCodeDetailJsonLd(activeCode)}
        />
        <Header
          activePath={`/error-codes/${activeCode.slug}`}
          onNavigate={onNavigate}
          isAdmin={isAdmin}
          userEmail={userEmail}
        />

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('/error-codes')}
              className="inline-flex items-center gap-1.5 text-[#2BB5B2] hover:text-white font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>All Commercial Laundry Error Codes</span>
            </button>
            <span>/</span>
            <span className="text-slate-300 font-mono">
              {activeCode.manufacturer} {activeCode.code}
            </span>
          </nav>

          {/* Hero Card */}
          <section className="rounded-2xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="px-2.5 py-1 rounded bg-[#C8A661]/15 border border-[#C8A661]/40 text-[#E5C989] font-bold">
                {activeCode.manufacturer}
              </span>
              <span className="px-2.5 py-1 rounded bg-slate-800 text-slate-200 uppercase">
                {activeCode.machineType}
              </span>
              <span
                className={`px-2.5 py-1 rounded border uppercase font-bold ${severityClasses(
                  activeCode.severity
                )}`}
              >
                {activeCode.severity} severity
              </span>
              <span className="inline-flex items-center gap-1 text-slate-400 ml-auto">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />~
                {activeCode.estimatedRepairTime} min · {activeCode.skillLevel}
              </span>
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                {activeCode.manufacturer} Error Code{' '}
                <span className="font-mono text-[#C8A661]">{activeCode.code}</span> —{' '}
                {activeCode.title}
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                {activeCode.description}
              </p>
              {activeCode.modelSeries && (
                <p className="text-xs font-mono text-slate-400">
                  Models: {activeCode.modelSeries} · Era: {activeCode.eraCompatibility}
                </p>
              )}
            </div>

            {/* Field Quick Fix */}
            <div className="rounded-xl bg-[#07101F] border-l-4 border-[#2BB5B2] p-4 space-y-1">
              <div className="text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                Technician Quick Fix (Check This First)
              </div>
              <p className="text-sm text-slate-100 leading-relaxed">{activeCode.quickFix}</p>
            </div>

            {/* Contextual LOTO Safety Protocol */}
            <SafetyLockoutAlert
              contextText={`${activeCode.title} ${activeCode.description} ${activeCode.troubleshootingSteps.join(' ')}`}
              machineType={activeCode.machineType}
              compact
            />

            {/* Plain-English Downtime & Repair Translation */}
            <PlainEnglishMetricGrid
              title="What This Fault Means in Plain English + Exact Next Move"
              subtitle="Translates fault severity, lost daily machine revenue, and repair cost into one clear operator action."
              surface="dark"
              columns={1}
              metrics={[
                translateFaultCodeDiagnosis({
                  manufacturer: activeCode.manufacturer,
                  code: activeCode.code,
                  title: activeCode.title,
                  machineType: activeCode.machineType,
                  severity: activeCode.severity,
                  estimatedRepairMinutes: activeCode.estimatedRepairTime,
                  estPartsLowUsd: totalPartsLow,
                  estTotalRepairUsd,
                }),
              ]}
              testId="service-guy-plain-english-fault"
            />
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Step-by-step troubleshooting (2 Free Lookups/mo -> Service Guy AI Pro) */}
            <section className="lg:col-span-7 rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <Wrench className="w-5 h-5 text-[#C8A661]" aria-hidden="true" />
                  <span>Step-by-Step Troubleshooting Procedure</span>
                </h2>
                {!serviceGuyUnlocked && (
                  <span className="text-[11px] font-mono text-[#2BB5B2]">
                    {monthlyLookupState.remainingCount} of {monthlyLookupState.limit} free lookups left this month
                  </span>
                )}
              </div>

              <BlurredPaywallGate
                unlocked={Boolean(activeCodeAccess?.unlocked)}
                eyebrow="Door 3 · Service Guy AI Pro"
                title={`Unlock Full ${activeCode.manufacturer} ${activeCode.code} Repair Steps & Test Mode`}
                description="You used your 2 free monthly fault-code procedure lookups. All OEM, AAdvantage & Amazon parts links on this page stay 100% free — unlock Service Guy AI Pro for unlimited step-by-step procedures, Vision OCR photo reading, voice triage & repair quotes."
                upgradeCreditNote="100% upgrade credit toward Operator Pro."
                minHeightClass="min-h-[260px]"
                actions={[
                  {
                    label: 'Service Guy AI Pro — $49/mo',
                    onClick: () =>
                      openServiceGuyUnlock(
                        `${activeCode.manufacturer} ${activeCode.code} Step-by-Step Repair Procedure`,
                        'service_guy_pro'
                      ),
                    variant: 'gold',
                  },
                  {
                    label: 'Operator Pro — $149/mo',
                    onClick: () =>
                      openServiceGuyUnlock('All 3 Doors + Unlimited Service Guy AI', 'pro_monthly'),
                    variant: 'outline',
                  },
                ]}
              >
                <div className="space-y-5">
                  <ol className="space-y-3">
                    {activeCode.troubleshootingSteps.map((step, i) => (
                      <li key={step} className="flex items-start gap-3 text-sm text-slate-200">
                        <span className="w-6 h-6 rounded-full bg-[#C8A661]/20 border border-[#C8A661]/45 text-[#E5C989] text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {i + 1}
                        </span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>

                  <div className="pt-4 border-t border-slate-800 space-y-2">
                    <div className="text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold flex items-center gap-1.5">
                      <Cpu className="w-4 h-4" aria-hidden="true" />
                      <span>Service / Test Mode Entry</span>
                    </div>
                    <p className="text-sm text-slate-300 bg-[#0A1628] border border-slate-800 rounded-lg p-3 font-mono">
                      {activeCode.testModeEntry}
                    </p>
                  </div>
                </div>
              </BlurredPaywallGate>
            </section>

            {/* Likely causes + OEM parts */}
            <aside className="lg:col-span-5 space-y-6">
              <section className="rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-3">
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  <span>Most Likely Causes</span>
                </h2>
                <ul className="space-y-2 text-sm text-slate-300">
                  {activeCode.possibleCauses.map((cause) => (
                    <li key={cause} className="flex items-start gap-2">
                      <CheckCircle2
                        className="w-4 h-4 text-[#2BB5B2] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{cause}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-white">OEM Parts &amp; Est. Pricing</h2>
                  {totalPartsLow > 0 && (
                    <span className="text-xs font-mono text-[#C8A661]">From ${totalPartsLow}</span>
                  )}
                </div>
                <div className="space-y-2.5">
                  {activeCode.partsWithPricing.map((part) => {
                    const partLinks = getPartOrderLinks({
                      brand: activeCode.manufacturer,
                      partName: part.name,
                      partNumber: part.partNumber,
                      machineType: activeCode.machineType,
                    });
                    return (
                      <div
                        key={`${part.partNumber}-${part.name}`}
                        className="rounded-lg bg-[#0A1628] border border-slate-800 hover:border-[#C8A661]/50 p-3 space-y-2 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <a
                              href={partLinks.distributorOrderUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-bold text-white hover:text-[#E5C989] inline-flex items-center gap-1 transition-colors"
                            >
                              <span>{part.name}</span>
                              <ExternalLink className="w-3 h-3 text-[#C8A661] shrink-0" aria-hidden="true" />
                            </a>
                            <div className="text-[11px] font-mono text-slate-400">
                              Part #{part.partNumber} · {part.supplier}
                            </div>
                          </div>
                          <div className="text-sm font-mono font-extrabold text-[#C8A661] shrink-0">
                            ${part.price}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                          <a
                            href={partLinks.distributorOrderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors"
                          >
                            <span>Order OEM Part</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                          <a
                            href={partLinks.oemCatalogUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded bg-[#0F172A] border border-slate-700 hover:border-[#2BB5B2] text-[11px] font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1 transition-colors"
                          >
                            <span>OEM Catalog</span>
                            <ExternalLink className="w-2.5 h-2.5 text-[#2BB5B2]" aria-hidden="true" />
                          </a>
                          <a
                            href={partLinks.amazonSearchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded bg-amber-500/15 border border-amber-500/35 hover:bg-amber-500/25 text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1 transition-colors"
                          >
                            <span>Amazon Parts</span>
                            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setShowDetailFixCalc((prev) => !prev)}
                  className="w-full min-h-[42px] mt-2 px-4 py-2 rounded-lg bg-[#0A1628] hover:border-[#C8A661] border border-slate-700 text-xs font-bold text-[#E5C989] inline-flex items-center justify-center gap-1.5"
                >
                  <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {showDetailFixCalc
                      ? 'Hide Fix-or-Replace Calculator'
                      : `Run Fix vs. Replace Math (~$${estTotalRepairUsd} est. repair)`}
                  </span>
                </button>

                <div
                  data-testid="fault-code-superstore-kits"
                  className="pt-3 mt-2 border-t border-slate-800 space-y-2"
                >
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                    Operator Superstore · 1-Click Kits
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Keep spares and diagnostic gear on hand so one fault code never stalls weekend turns.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="/store?kit=emergency-repair"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/store?kit=emergency-repair');
                      }}
                      className="px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors"
                    >
                      <span>Load Emergency Repair Kit</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </a>
                    <a
                      href="/store?dept=tech-tools"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/store?dept=tech-tools');
                      }}
                      className="px-2.5 py-1.5 rounded-md bg-[#0A1628] border border-slate-700 hover:border-[#2BB5B2] text-[11px] font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1 transition-colors"
                    >
                      <span>Field Tech Tools</span>
                    </a>
                  </div>
                </div>
              </section>
            </aside>
          </div>

          <DiagnosticTechWorkflowsPanel
            brand={activeCode.manufacturer}
            brandId={mapManufacturerToBrandId(activeCode.manufacturer)}
            machineType={mapMachineType(activeCode.machineType)}
            codeOrSymptomTitle={activeCode.title}
            codeBadge={activeCode.code}
            estimatedRepairMinutes={activeCode.estimatedRepairTime}
            parts={activeCode.partsWithPricing.map((p, idx) => ({
              id: `${p.partNumber}-${idx}`,
              name: p.name,
              partNumber: p.partNumber,
              estimatedPriceUsd: p.price,
              priceDisplay: `$${p.price}`,
              supplier: p.supplier,
            }))}
            onNavigate={onNavigate}
            defaultOpenWorkflow="parts"
          />

          {showDetailFixCalc && (
            <BlurredPaywallGate
              unlocked={serviceGuyUnlocked}
              eyebrow="Door 3 · Predictive Fleet Health & Fix vs. Replace"
              title="Unlock Predictive Fleet Health & Fix vs. Replace ROI"
              description="Model depreciated machine FMV, flag >$500/30-day parts drain, and test the 25% Fix-vs.-Replace threshold before authorizing major repairs."
              upgradeCreditNote="100% upgrade credit toward Operator Pro."
              minHeightClass="min-h-[260px]"
              actions={[
                {
                  label: 'Service Guy AI Pro — $49/mo',
                  onClick: () =>
                    openServiceGuyUnlock('Predictive Fleet Health & Fix vs. Replace ROI', 'service_guy_pro'),
                  variant: 'gold',
                },
                {
                  label: 'Operator Pro — $149/mo',
                  onClick: () => openServiceGuyUnlock('Operator Pro Full Suite', 'pro_monthly'),
                  variant: 'outline',
                },
              ]}
            >
              <FixOrReplacePanel
                onNavigate={onNavigate}
                compact
                prefill={{
                  brand: mapManufacturerToBrandId(activeCode.manufacturer),
                  machineType: mapMachineType(activeCode.machineType),
                  repairCostUsd: estTotalRepairUsd,
                }}
              />
            </BlurredPaywallGate>
          )}

          {/* Retool / Underwriting Conversion Strip */}
          <section className="rounded-2xl bg-gradient-to-r from-[#0A1628] via-[#10203B] to-[#0A1628] border border-[#C8A661]/40 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                Constant Breakdowns on an Aging Fleet?
              </div>
              <h2 className="text-lg font-extrabold text-white">
                Model Equipment Retool Payback or Get Nationwide Dexter / Continental Financing
              </h2>
              <p className="text-xs text-slate-300">
                Compare repair drain vs. a 200G high-spin upgrade in Deal Simulator Pro, or request manufacturer-backed retool quotes directly from our Funding &amp; Equipment Hub.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <a
                href={AADVANTAGE_DISTRIBUTOR_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <span>Order Parts &amp; Equipment (AAdvantage)</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => onNavigate('/funding')}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#162542] border border-slate-700 text-xs font-bold text-white inline-flex items-center gap-1.5"
              >
                <span>Equipment Retool Financing</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/templates#excel-vault')}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#162542] border border-slate-700 text-xs font-bold text-white"
              >
                Maintenance Log (.XLSX)
              </button>
            </div>
          </section>

          {/* Related Codes Internal Links */}
          <section className="space-y-4">
            <h2 className="text-lg font-extrabold text-white">
              Related Commercial Laundry Error Codes
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {related.map((rel) => (
                <a
                  key={rel.slug}
                  href={`/error-codes/${rel.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/error-codes/${rel.slug}`);
                  }}
                  className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 p-4 space-y-1.5 transition-colors block"
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#C8A661] font-bold">{rel.manufacturer}</span>
                    <span className="text-white font-bold">{rel.code}</span>
                  </div>
                  <div className="text-sm font-bold text-white">{rel.title}</div>
                  <p className="text-xs text-slate-400 line-clamp-2">{rel.description}</p>
                </a>
              ))}
            </div>
          </section>
        </main>

        <GlobalPublicFooter onNavigate={onNavigate} />

        <ProPaywallModal
          open={paywallModal.open}
          onClose={() => setPaywallModal((prev) => ({ ...prev, open: false }))}
          featureLabel={paywallModal.featureLabel}
          preset="service_guy"
          initialTier={paywallModal.initialTier}
          onVerifiedSubscription={() => refreshEntitlements()}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
      <SeoHead
        title={SEO_METADATA.errorCodes.title}
        description={SEO_METADATA.errorCodes.description}
        canonicalPath={SEO_METADATA.errorCodes.canonicalPath}
        jsonLd={buildErrorCodesHubJsonLd()}
      />
      <Header
        activePath="/error-codes"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />
      <BillingNoticeBanner notice={billingNotice} />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <section className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F1B33] to-[#0A1628] border border-[#C8A661]/35 p-6 sm:p-8 space-y-5">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
              <Wrench className="w-4 h-4" aria-hidden="true" />
              <span>
                Door 3 · Service Guy AI Diagnostics Hub · 2,000+ Fault Codes Across 15 Brands
              </span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Service Guy AI: Error Codes, Vision OCR &amp; Predictive Maintenance
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Search verified OEM fault codes across 15 commercial brands, snap a photo of a flashing LED display with Vision OCR, dictate symptoms hands-free with Voice Triage, order OEM/distributor parts &amp; Amazon repair tools in one click, and run Repair Cost Estimators, Owner/Customer Notifications, and Fix vs. Replace ROI math.
            </p>
          </div>

          {/* Mobile QR Scan Context Card */}
          {scannedMachine && (
            <div
              role="region"
              aria-label="Scanned machine details"
              className="rounded-xl bg-[#07101F] border border-[#C8A661]/55 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#C8A661]/15 border border-[#C8A661]/40 flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5 text-[#C8A661]" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-mono text-[#E5C989]">
                    Scanned Machine QR · Instant Fault Lookup
                  </div>
                  <div className="text-base font-bold text-white truncate">
                    {scannedMachine.machineLabel || scannedMachine.brand || 'Tracked Floor Unit'}
                  </div>
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {scannedMachine.brand && <span>{scannedMachine.brand}</span>}
                    {scannedMachine.machineType && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{scannedMachine.machineType}</span>
                      </>
                    )}
                    {scannedMachine.capacity && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{scannedMachine.capacity}</span>
                      </>
                    )}
                    {scannedMachine.locationName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Store: {scannedMachine.locationName}</span>
                      </>
                    )}
                    {scannedMachine.serialNumber && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-300">
                          S/N {scannedMachine.serialNumber}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {selectedMachineTypeFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedMachineTypeFilter('ALL')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
                  >
                    Show All Types
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('photo')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Scan LED Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScannedMachine(null);
                    setSelectedBrand('ALL');
                    setSelectedMachineTypeFilter('ALL');
                    if (typeof window !== 'undefined') {
                      window.history.replaceState({}, '', '/error-codes');
                    }
                  }}
                  aria-label="Clear scanned machine filter"
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Search & Brand Filter */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeTab !== 'codes') setActiveTab('codes');
                }}
                placeholder="Search code, brand, or symptom (e.g., Er_dL, Dexter, drain, door lock)..."
                aria-label="Search commercial laundry error codes"
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg bg-[#07101F] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
              />
            </div>
            <select
              value={selectedBrand}
              onChange={(e) => {
                setSelectedBrand(e.target.value);
                if (activeTab !== 'codes') setActiveTab('codes');
              }}
              aria-label="Filter by equipment brand"
              className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#07101F] border border-slate-700 text-sm text-white focus:outline-none focus:border-[#C8A661]"
            >
              <option value="ALL">
                All {brands.length} Brands ({PUBLIC_ERROR_CODES.length} codes)
              </option>
              {brands.map((brand) => (
                <option key={brand} value={brand}>
                  {brand}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setActiveTab((prev) => (prev === 'qr_scanner' ? 'codes' : 'qr_scanner'))}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span>{activeTab === 'qr_scanner' ? 'Back to Codes' : 'Scan Machine QR'}</span>
            </button>
          </div>

          {/* Brand Quick Chips */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick brand filters">
            <button
              type="button"
              onClick={() => {
                setSelectedBrand('ALL');
                setActiveTab('codes');
              }}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                selectedBrand === 'ALL' && activeTab === 'codes'
                  ? 'bg-[#C8A661] text-[#07101F] font-bold'
                  : 'bg-[#07101F] border border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              All Brands
            </button>
            {brands.map((brand) => (
              <button
                key={brand}
                type="button"
                onClick={() => {
                  setSelectedBrand(brand);
                  setActiveTab('codes');
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  selectedBrand === brand && activeTab === 'codes'
                    ? 'bg-[#C8A661] text-[#07101F] font-bold'
                    : 'bg-[#07101F] border border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                {brand}
              </button>
            ))}
          </div>

          {/* Field Diagnostics Mode Switcher */}
          <div
            role="tablist"
            aria-label="Diagnostics workspace mode"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800/80"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'codes'}
              onClick={() => setActiveTab('codes')}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                activeTab === 'codes'
                  ? 'bg-[#C8A661] border-[#C8A661] text-[#07101F]'
                  : 'bg-[#07101F] border-slate-800 hover:border-slate-600 text-slate-200'
              }`}
            >
              <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-extrabold leading-tight">Error Codes &amp; Symptoms</div>
                <div
                  className={`text-[11px] truncate ${
                    activeTab === 'codes' ? 'text-[#07101F]/80' : 'text-slate-400'
                  }`}
                >
                  {PUBLIC_ERROR_CODES.length} OEM codes + AI symptom triage
                </div>
              </div>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'qr_scanner'}
              onClick={() => setActiveTab('qr_scanner')}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                activeTab === 'qr_scanner'
                  ? 'bg-[#C8A661] border-[#C8A661] text-[#07101F]'
                  : 'bg-[#07101F] border-slate-800 hover:border-slate-600 text-slate-200'
              }`}
            >
              <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-extrabold leading-tight">Live QR Camera Scanner</div>
                <div
                  className={`text-[11px] truncate ${
                    activeTab === 'qr_scanner' ? 'text-[#07101F]/80' : 'text-slate-400'
                  }`}
                >
                  Instant mobile camera tag lookup (Free)
                </div>
              </div>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'photo'}
              onClick={() => setActiveTab('photo')}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                activeTab === 'photo'
                  ? 'bg-[#C8A661] border-[#C8A661] text-[#07101F]'
                  : 'bg-[#07101F] border-slate-800 hover:border-slate-600 text-slate-200'
              }`}
            >
              <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-extrabold leading-tight">Photo Diagnosis (AI Vision)</span>
                  {!serviceGuyUnlocked && <Lock className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />}
                </div>
                <div
                  className={`text-[11px] truncate ${
                    activeTab === 'photo' ? 'text-[#07101F]/80' : 'text-slate-400'
                  }`}
                >
                  Read LED codes, serial plates &amp; wear
                </div>
              </div>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'fix_or_replace'}
              onClick={() => setActiveTab('fix_or_replace')}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                activeTab === 'fix_or_replace'
                  ? 'bg-[#C8A661] border-[#C8A661] text-[#07101F]'
                  : 'bg-[#07101F] border-slate-800 hover:border-slate-600 text-slate-200'
              }`}
            >
              <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-extrabold leading-tight">
                    Predictive Health &amp; Fix vs. Replace
                  </span>
                  {!serviceGuyUnlocked && <Lock className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />}
                </div>
                <div
                  className={`text-[11px] truncate ${
                    activeTab === 'fix_or_replace' ? 'text-[#07101F]/80' : 'text-slate-400'
                  }`}
                >
                  &gt;$500/30d spend alert &amp; 25% FMV cap
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* Dedicated Standalone Service Guy AI Pro Callout Strip */}
        {!serviceGuyUnlocked && (
          <section
            data-testid="error-codes-standalone-tech-pass"
            className="rounded-xl bg-gradient-to-r from-[#0A1628] via-[#122642] to-[#0A1628] border border-[#C8A661]/45 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="space-y-1 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider font-bold">
                <span className="text-[#C8A661] inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Standalone Tech Pass · Service Guy AI Pro ($49/mo · $39/mo Annual)</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-[#2BB5B2]/15 border border-[#2BB5B2]/35 text-[#2BB5B2]">
                  {monthlyLookupState.remainingCount} of {monthlyLookupState.limit} free lookups left this month
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                <strong className="text-white">
                  Just need machine diagnostics &amp; repair workflows?
                </strong>{' '}
                Unlock unlimited error-code procedures, Gemini Vision photo OCR, voice symptom triage, predictive fleet health, and branded repair quotes/invoices — with{' '}
                <strong className="text-[#5EEAD4]">100% upgrade credit toward Operator Pro</strong>. All OEM, AAdvantage &amp; Amazon parts links remain 100% free.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  openServiceGuyUnlock('Service Guy AI Pro — Unlimited Diagnostics & Workflows', 'service_guy_pro')
                }
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <span>Unlock Service Guy AI Pro — $49/mo</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  openServiceGuyUnlock('Service Guy AI Pro Annual (Save 20%)', 'service_guy_pro_annual')
                }
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 text-white text-xs font-bold whitespace-nowrap transition-colors"
              >
                $39/mo Annual
              </button>
            </div>
          </section>
        )}

        {activeTab === 'qr_scanner' && (
          <LiveQrScannerPanel
            onNavigate={onNavigate}
            onApplyToCatalog={handleApplyScannedQrToCatalog}
          />
        )}

        {activeTab === 'photo' && (
          <BlurredPaywallGate
            unlocked={serviceGuyUnlocked}
            eyebrow="Door 3 · Service Guy AI Pro Vision OCR"
            title="Unlock Gemini Vision Photo Diagnosis (LED Codes & Serial Plates)"
            description="Snap any flashing control board, rusted bearing, or faded serial plate to extract the exact fault code, decode manufacture year, and launch OEM parts & repair workflows."
            upgradeCreditNote="100% upgrade credit toward Operator Pro."
            minHeightClass="min-h-[380px]"
            actions={[
              {
                label: 'Service Guy AI Pro — $49/mo',
                onClick: () =>
                  openServiceGuyUnlock('Gemini Vision Photo Diagnosis', 'service_guy_pro'),
                variant: 'gold',
              },
              {
                label: 'Operator Pro — $149/mo',
                onClick: () =>
                  openServiceGuyUnlock('Operator Pro (All 3 Doors)', 'pro_monthly'),
                variant: 'outline',
              },
            ]}
            ungatedFooter={
              <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
                <span>Need commercial OEM parts right now? Distributor &amp; parts catalog links are always free:</span>
                <a
                  href={AADVANTAGE_DISTRIBUTOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] font-extrabold inline-flex items-center gap-1.5"
                >
                  <span>Order OEM Parts (AAdvantage)</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            }
          >
            <PhotoDiagnosisPanel
              brands={brands}
              onNavigate={onNavigate}
              onPrefillFixOrReplace={handleHandoffToFixOrReplace}
            />
          </BlurredPaywallGate>
        )}

        {activeTab === 'fix_or_replace' && (
          <BlurredPaywallGate
            unlocked={serviceGuyUnlocked}
            eyebrow="Door 3 · Predictive Fleet Health & Fix vs. Replace"
            title="Unlock Predictive Fleet Health Score & Fix vs. Replace Engine"
            description="Flag money-pit machines exceeding $500/30-day parts spend, calculate real depreciated FMV by brand, and apply the 25% Fix-vs.-Replace Doctrine cutoff."
            upgradeCreditNote="100% upgrade credit toward Operator Pro."
            minHeightClass="min-h-[380px]"
            actions={[
              {
                label: 'Service Guy AI Pro — $49/mo',
                onClick: () =>
                  openServiceGuyUnlock('Predictive Fleet Health & Fix vs. Replace', 'service_guy_pro'),
                variant: 'gold',
              },
              {
                label: 'Operator Pro — $149/mo',
                onClick: () =>
                  openServiceGuyUnlock('Operator Pro (All 3 Doors)', 'pro_monthly'),
                variant: 'outline',
              },
            ]}
            ungatedFooter={
              <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
                <span>Exploring replacement machines or retool financing? Always 100% free &amp; ungated:</span>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={AADVANTAGE_DISTRIBUTOR_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] font-extrabold inline-flex items-center gap-1.5"
                  >
                    <span>Equipment Quotes (AAdvantage)</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                  <a
                    href="https://southendcapital.com/?rp=RP020811"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-md border border-slate-700 bg-[#0F172A] hover:border-[#2BB5B2] text-white font-bold inline-flex items-center gap-1.5"
                  >
                    <span>SBA / Equipment Financing</span>
                    <ExternalLink className="w-3 h-3 text-[#2BB5B2]" aria-hidden="true" />
                  </a>
                </div>
              </div>
            }
          >
            <FixOrReplacePanel onNavigate={onNavigate} prefill={fixOrReplacePrefill} />
          </BlurredPaywallGate>
        )}

        {activeTab === 'codes' && (
          <>
            <SymptomQuickStartPanel
              brands={brands}
              selectedBrand={selectedBrand}
              onSelectBrand={setSelectedBrand}
              onQuickFilterCatalog={setSearchQuery}
              onNavigate={onNavigate}
              onPrefillFixOrReplace={handleHandoffToFixOrReplace}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
              <span>
                Showing {filteredCodes.length} of {PUBLIC_ERROR_CODES.length} verified commercial fault codes
              </span>
              {(searchQuery || selectedBrand !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedBrand('ALL');
                  }}
                  className="text-[#2BB5B2] hover:text-white font-sans font-semibold"
                >
                  Reset Filters
                </button>
              )}
            </div>

            {filteredCodes.length === 0 ? (
              <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-8 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  No catalog codes matched &ldquo;{searchQuery}&rdquo;. Use the{' '}
                  <strong className="text-white">Run AI Field Diagnosis</strong> button above or snap a photo for unlisted models.
                </p>
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('photo')}
                    className="px-4 py-2 rounded-lg bg-[#C8A661] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Diagnose With Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedBrand('ALL');
                    }}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700"
                  >
                    Show All {PUBLIC_ERROR_CODES.length} Codes
                  </button>
                </div>
              </div>
            ) : (
              <section
                aria-label="Commercial laundry error code directory"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
              >
                {filteredCodes.map((item) => {
                  const primaryPart = item.partsWithPricing[0];
                  const primaryPartLinks = primaryPart
                    ? getPartOrderLinks({
                        brand: item.manufacturer,
                        partName: primaryPart.name,
                        partNumber: primaryPart.partNumber,
                        machineType: item.machineType,
                      })
                    : null;

                  return (
                    <article
                      key={item.slug}
                      className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 p-5 flex flex-col justify-between gap-4 transition-colors"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                          <span className="text-[#C8A661] font-bold">{item.manufacturer}</span>
                          <span
                            className={`px-2 py-0.5 rounded border uppercase font-bold ${severityClasses(
                              item.severity
                            )}`}
                          >
                            {item.severity}
                          </span>
                        </div>
                        <h2 className="text-base font-extrabold text-white leading-snug">
                          <a
                            href={`/error-codes/${item.slug}`}
                            onClick={(e) => {
                              e.preventDefault();
                              onNavigate(`/error-codes/${item.slug}`);
                            }}
                            className="hover:text-[#E5C989] transition-colors"
                          >
                            <span className="font-mono text-[#2BB5B2] mr-1.5">{item.code}</span>
                            {item.title}
                          </a>
                        </h2>
                        <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                          {item.description}
                        </p>

                        {primaryPart && primaryPartLinks && (
                          <div className="pt-2 border-t border-slate-800/70 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-slate-400 truncate flex items-center gap-1">
                                <Package className="w-3 h-3 text-[#C8A661] shrink-0" aria-hidden="true" />
                                <span className="truncate font-semibold text-slate-200">
                                  {primaryPart.name}
                                </span>
                              </span>
                              <span className="font-mono font-bold text-[#C8A661] shrink-0">
                                ${primaryPart.price}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                href={primaryPartLinks.distributorOrderUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-0.5 rounded bg-[#C8A661]/15 hover:bg-[#C8A661]/30 border border-[#C8A661]/40 text-[10px] font-bold text-[#E5C989] inline-flex items-center gap-1 transition-colors"
                              >
                                <span>Order OEM Part</span>
                                <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                              </a>
                              <a
                                href={primaryPartLinks.oemCatalogUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-0.5 rounded bg-[#0A1628] hover:border-[#2BB5B2] border border-slate-700 text-[10px] font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                              >
                                <span>OEM Catalog</span>
                                <ExternalLink className="w-2.5 h-2.5 text-[#2BB5B2]" aria-hidden="true" />
                              </a>
                              <a
                                href={primaryPartLinks.amazonSearchUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-0.5 rounded bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-[10px] font-semibold text-amber-200 inline-flex items-center gap-1 transition-colors"
                              >
                                <span>Amazon</span>
                                <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-400 capitalize">
                          {item.machineType} · ~{item.estimatedRepairTime}m
                        </span>
                        <a
                          href={`/error-codes/${item.slug}`}
                          onClick={(e) => {
                            e.preventDefault();
                            onNavigate(`/error-codes/${item.slug}`);
                          }}
                          className="font-bold text-[#C8A661] hover:text-white inline-flex items-center gap-1"
                        >
                          <span>Fix Guide &amp; Workflows</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />

      <ProPaywallModal
        open={paywallModal.open}
        onClose={() => setPaywallModal((prev) => ({ ...prev, open: false }))}
        featureLabel={paywallModal.featureLabel}
        preset="service_guy"
        initialTier={paywallModal.initialTier}
        onVerifiedSubscription={() => refreshEntitlements()}
      />
    </div>
  );
}
