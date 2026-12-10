import { useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Layers,
  Lock,
  MessageSquare,
  Package,
  Printer,
  ShoppingCart,
  Wrench,
} from 'lucide-react';
import {
  AADVANTAGE_DISTRIBUTOR_URL,
  FIELD_TECH_AMAZON_TOOLKIT,
  getPartCrossReference,
  getPartOrderLinks,
} from '../../config/oem-parts-links';
import type { EquipmentBrandId } from '../../engines/equipmentValuation';
import type { FixOrReplaceMachineType } from '../../engines/fixOrReplace';
import { useJourneyEntitlements } from '../../hooks/useJourneyEntitlements';
import BlurredPaywallGate from '../BlurredPaywallGate';
import ProPaywallModal, { type UnlockModalTierId } from '../ProPaywallModal';
import FixOrReplacePanel from './FixOrReplacePanel';
import AmazonCreatorsPartsPanel from './AmazonCreatorsPartsPanel';
import type { FixOrReplacePrefillPayload } from './PhotoDiagnosisPanel';

export interface DiagnosticWorkflowPart {
  id: string;
  name: string;
  partNumber?: string;
  estimatedPriceUsd: number;
  priceDisplay?: string;
  supplier?: string;
  notes?: string;
}

interface DiagnosticTechWorkflowsPanelProps {
  brand?: string | null;
  brandId?: EquipmentBrandId;
  machineType?: FixOrReplaceMachineType;
  codeOrSymptomTitle: string;
  codeBadge?: string;
  estimatedRepairMinutes: number;
  parts: readonly DiagnosticWorkflowPart[];
  onNavigate: (path: string) => void;
  onPrefillFixOrReplace?: (payload: FixOrReplacePrefillPayload) => void;
  defaultOpenWorkflow?: 'parts' | 'estimator' | 'notify' | 'fix_replace' | null;
}

type WorkflowSectionId = 'parts' | 'estimator' | 'notify' | 'fix_replace';

export function parseMidpointUsdFromRange(raw?: string | null, fallback: number = 85): number {
  if (!raw) return fallback;
  const nums = raw.match(/\d+(?:,\d{3})*(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return fallback;
  const parsed = nums.map((n) => Number(n.replace(/,/g, ''))).filter((n) => Number.isFinite(n) && n >= 0);
  if (parsed.length === 0) return fallback;
  if (parsed.length === 1) return Math.round(parsed[0]);
  return Math.round((parsed[0] + parsed[1]) / 2);
}

export default function DiagnosticTechWorkflowsPanel({
  brand,
  brandId,
  machineType = 'washer',
  codeOrSymptomTitle,
  codeBadge,
  estimatedRepairMinutes,
  parts,
  onNavigate,
  onPrefillFixOrReplace,
  defaultOpenWorkflow = 'parts',
}: DiagnosticTechWorkflowsPanelProps) {
  const { hasServiceGuyPro, refresh: refreshEntitlements } = useJourneyEntitlements();
  const [paywallModal, setPaywallModal] = useState<{
    open: boolean;
    featureLabel: string;
    initialTier: UnlockModalTierId;
  }>({
    open: false,
    featureLabel: 'Repair Cost Estimator & Branded Quote PDFs',
    initialTier: 'service_guy_pro',
  });

  function openTechUnlock(
    featureLabel: string,
    initialTier: UnlockModalTierId = 'service_guy_pro'
  ) {
    setPaywallModal({ open: true, featureLabel, initialTier });
  }

  const [openSection, setOpenSection] = useState<WorkflowSectionId | null>(defaultOpenWorkflow);
  const [expandedCrossRefId, setExpandedCrossRefId] = useState<string | null>(parts[0]?.id ?? null);
  const [expandedAmazonPartId, setExpandedAmazonPartId] = useState<string | null>(null);

  // Repair Cost Estimator state
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>(() =>
    parts.length > 0 ? [parts[0].id] : []
  );
  const [isDiy, setIsDiy] = useState<boolean>(false);
  const [laborRatePerHr, setLaborRatePerHr] = useState<number>(125);
  const [laborHours, setLaborHours] = useState<number>(() =>
    Math.max(0.5, Number((estimatedRepairMinutes / 60).toFixed(2)) || 1)
  );
  const [tripFeeUsd, setTripFeeUsd] = useState<number>(95);

  // Notification Message Generator state
  const [audience, setAudience] = useState<'owner' | 'customer'>('owner');
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [machineLabel, setMachineLabel] = useState<string>(
    `${machineType === 'dryer' ? 'Dryer' : machineType === 'stack' ? 'Stack Unit' : 'Washer'} #4`
  );
  const [ticketStatus, setTicketStatus] = useState<
    'parts_ordered' | 'tech_dispatched' | 'back_online'
  >('parts_ordered');
  const [etaText, setEtaText] = useState<string>('2 business days');
  const [copiedMessage, setCopiedMessage] = useState<boolean>(false);

  const selectedPartsCostUsd = useMemo(() => {
    return parts
      .filter((p) => selectedPartIds.includes(p.id))
      .reduce((sum, p) => sum + Math.max(0, p.estimatedPriceUsd), 0);
  }, [parts, selectedPartIds]);

  const laborTotalUsd = isDiy ? 0 : Math.round(laborHours * laborRatePerHr);
  const effectiveTripFeeUsd = isDiy ? 0 : tripFeeUsd;
  const totalEstimatedRepairUsd = Math.round(
    selectedPartsCostUsd + laborTotalUsd + effectiveTripFeeUsd
  );

  const generatedNotification = useMemo(() => {
    const brandPrefix = brand && brand !== 'ALL' ? `${brand} ` : '';
    const faultLabel = codeBadge ? `${codeBadge} (${codeOrSymptomTitle})` : codeOrSymptomTitle;
    const selectedPartNames = parts
      .filter((p) => selectedPartIds.includes(p.id))
      .map((p) => (p.partNumber ? `${p.name} (#${p.partNumber})` : p.name));
    const partsSummary =
      selectedPartNames.length > 0 ? selectedPartNames.join(', ') : 'standard OEM replacement component';

    if (audience === 'customer') {
      if (ticketStatus === 'back_online') {
        return channel === 'sms'
          ? `Hi! Good news — ${machineLabel} is repaired, tested, and back in service. Thank you for your patience, and let an attendant know if you need a cycle credit.`
          : `Subject: ${machineLabel} Back Online & Ready for Use\n\nHello,\n\nThank you for alerting us about ${machineLabel}. Our service team completed the repair and verified full cycle operation. The machine is back online and ready for use.\n\nIf your load was interrupted, please reply with your phone number or card last 4 digits so we can issue an immediate refund or cycle credit.\n\nThank you for washing with us!`;
      }
      return channel === 'sms'
        ? `Hi — ${machineLabel} is temporarily out of service for repair (ETA: ${etaText}). If your cycle was interrupted, reply with your machine # and payment method for an instant refund/credit.`
        : `Subject: Service Update & Refund Credit — ${machineLabel}\n\nHello,\n\nWe apologize for the inconvenience with ${machineLabel}. Our technician has diagnosed the issue and scheduled repair (estimated return to service: ${etaText}).\n\nIf you lost a vend on this machine, please reply with the approximate time and payment method (coin/card/app) so we can credit you right away.\n\nThank you for your patience!`;
    }

    // Store Owner / Manager update
    const statusLine =
      ticketStatus === 'back_online'
        ? `Status: Repaired, test-cycled, and returned to service.`
        : ticketStatus === 'tech_dispatched'
          ? `Status: Machine locked out / tagged out of service. Tech dispatched (ETA: ${etaText}).`
          : `Status: Machine tagged out of service. OEM parts sourced (${partsSummary}) — ETA: ${etaText}.`;

    if (channel === 'sms') {
      return `Service Update [${brandPrefix}${machineLabel}]: Diagnosed ${faultLabel}. ${statusLine} Est. total repair: $${totalEstimatedRepairUsd.toLocaleString('en-US')} ($${selectedPartsCostUsd} parts${isDiy ? ', in-house install' : ` + $${laborTotalUsd + effectiveTripFeeUsd} labor/trip`}).`;
    }

    return `Subject: Field Service Report — ${brandPrefix}${machineLabel} (${faultLabel})\n\nOwner / Manager Summary:\n- Unit: ${brandPrefix}${machineLabel}\n- Fault / Symptom: ${faultLabel}\n- ${statusLine}\n- Parts Identified: ${partsSummary}\n- Estimated Repair Cost: $${totalEstimatedRepairUsd.toLocaleString('en-US')} (Parts: $${selectedPartsCostUsd} | ${isDiy ? 'In-House Labor: $0' : `Tech Labor: $${laborTotalUsd} + Trip: $${effectiveTripFeeUsd}`})\n\nReply APPROVE to proceed with parts order or request Fix-vs.-Replace equipment quote.`;
  }, [
    audience,
    brand,
    channel,
    codeBadge,
    codeOrSymptomTitle,
    effectiveTripFeeUsd,
    etaText,
    isDiy,
    laborTotalUsd,
    machineLabel,
    parts,
    selectedPartIds,
    selectedPartsCostUsd,
    ticketStatus,
    totalEstimatedRepairUsd,
  ]);

  function toggleSection(id: WorkflowSectionId) {
    setOpenSection((prev) => (prev === id ? null : id));
  }

  function toggleSelectedPart(partId: string) {
    setSelectedPartIds((prev) =>
      prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId]
    );
  }

  async function handleCopyMessage() {
    try {
      await navigator.clipboard.writeText(generatedNotification);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2200);
    } catch {
      setCopiedMessage(false);
    }
  }

  function handlePushToFixOrReplace() {
    if (onPrefillFixOrReplace) {
      onPrefillFixOrReplace({
        brand: brandId,
        machineType,
        repairCostUsd: totalEstimatedRepairUsd,
      });
    } else {
      setOpenSection('fix_replace');
    }
  }

  return (
    <section
      aria-label="Interactive Service Guy AI Technician Workflows"
      className="rounded-2xl bg-[#0A1628] border border-[#C8A661]/35 p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
          <h3 className="text-sm sm:text-base font-extrabold text-white">
            Interactive Tech Workflows &amp; Parts Ordering
          </h3>
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          Parts · Cross-Reference · Cost Estimator · Owner/Customer Alert · Fix vs. Replace
        </span>
      </div>

      {/* 1. Collapsible Parts Order & Cross-Reference / Alternatives Lookup */}
      <div className="rounded-xl bg-[#07101F] border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('parts')}
          aria-expanded={openSection === 'parts'}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-900/60 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingCart className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-white">
                1. Order OEM Parts, Cross-Reference &amp; Universal Tool Kit
              </div>
              <div className="text-[11px] text-slate-400">
                Direct AAdvantage distributor, OEM parts catalogs, Amazon Associates (nicholaskreme-20), and interchange alternatives
              </div>
            </div>
          </div>
          {openSection === 'parts' ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {openSection === 'parts' && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0A1628] border border-slate-800 px-3 py-2 text-[11px]">
              <span className="text-slate-300">
                Building a multi-item back-room stock order or need commercial tools?
              </span>
              <a
                href={`/superstore?q=${encodeURIComponent(
                  `${brand && brand !== 'ALL' ? brand : 'commercial laundry'} replacement part`
                )}`}
                className="font-bold text-[#C8A661] hover:text-white underline underline-offset-4 whitespace-nowrap"
              >
                Open WashBizHub Superstore &rarr;
              </a>
            </div>
            {parts.length > 0 ? (
              <div className="space-y-2.5">
                {parts.map((part) => {
                  const links = getPartOrderLinks({
                    brand,
                    partName: part.name,
                    partNumber: part.partNumber,
                    machineType,
                  });
                  const crossRef = getPartCrossReference({
                    brand,
                    partName: part.name,
                    partNumber: part.partNumber,
                  });
                  const showCrossRef = expandedCrossRefId === part.id;
                  const showLiveAmazon = expandedAmazonPartId === part.id;

                  return (
                    <div
                      key={part.id}
                      className="rounded-lg bg-[#0A1628] border border-slate-800 p-3 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-white flex flex-wrap items-center gap-2">
                            <span>{part.name}</span>
                            {part.partNumber && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 font-mono text-[11px] text-[#2BB5B2]">
                                #{part.partNumber}
                              </span>
                            )}
                          </div>
                          {(part.supplier || part.notes) && (
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {[part.supplier, part.notes].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-mono font-extrabold text-[#C8A661] shrink-0">
                          {part.priceDisplay || `~$${part.estimatedPriceUsd}`}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={links.distributorOrderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Package className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Order OEM Part (AAdvantage)</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                        <a
                          href={links.oemCatalogUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#0F172A] hover:border-[#2BB5B2] border border-slate-700 text-[11px] font-bold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>{links.brandLabel} Catalog</span>
                          <ExternalLink className="w-3 h-3 text-[#2BB5B2]" aria-hidden="true" />
                        </a>
                        <a
                          href={links.amazonSearchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-3 py-1.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[11px] font-bold text-amber-200 inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>{links.amazonLabel}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          data-testid={`live-amazon-lookup-${part.id}`}
                          onClick={() =>
                            setExpandedAmazonPartId((prev) => (prev === part.id ? null : part.id))
                          }
                          className={`min-h-[34px] px-2.5 py-1.5 rounded-md border text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                            showLiveAmazon
                              ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                              : 'bg-[#0F172A] border-slate-700 hover:border-amber-400/60 text-slate-200 hover:text-amber-200'
                          }`}
                        >
                          <ShoppingCart className="w-3 h-3 text-amber-300" aria-hidden="true" />
                          <span>{showLiveAmazon ? 'Hide Live Prices' : 'Live Amazon Prices'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCrossRefId((prev) => (prev === part.id ? null : part.id))
                          }
                          className="min-h-[34px] px-2.5 py-1.5 rounded-md border border-slate-700 hover:border-slate-500 text-[11px] font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1 ml-auto cursor-pointer"
                        >
                          <Layers className="w-3 h-3 text-[#2BB5B2]" aria-hidden="true" />
                          <span>{showCrossRef ? 'Hide Cross-Ref' : 'Cross-Ref & Alternatives'}</span>
                        </button>
                      </div>

                      {showLiveAmazon && (
                        <AmazonCreatorsPartsPanel
                          query={part.name}
                          brand={brand}
                          partNumber={part.partNumber}
                          fallbackUrl={links.amazonSearchUrl}
                          limit={3}
                        />
                      )}

                      {showCrossRef && (
                        <div className="rounded-lg bg-[#07101F] border border-slate-800/90 p-3 space-y-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-[#2BB5B2]">
                            <span className="font-bold">Platform: {crossRef.platformFamily}</span>
                            <span className="text-slate-500">·</span>
                            <span className="text-slate-300">
                              Interchange: {crossRef.interchangeBrands.join(', ')}
                            </span>
                          </div>
                          <p className="text-slate-300 leading-relaxed">
                            <strong className="text-white">Cross-Reference Check:</strong>{' '}
                            {crossRef.crossReferenceTip}
                          </p>
                          <p className="text-slate-400 leading-relaxed">
                            <strong className="text-slate-200">Aftermarket / Rebuild Option:</strong>{' '}
                            {crossRef.aftermarketAlternative}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg bg-[#0A1628] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                <span>Order commercial OEM parts or replacement assemblies directly from our distributor desk:</span>
                <a
                  href={AADVANTAGE_DISTRIBUTOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-md bg-[#C8A661] text-[#07101F] font-extrabold inline-flex items-center gap-1.5"
                >
                  <span>Order Commercial Parts (AAdvantage)</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            )}

            {/* Universal Amazon Associates Repair Tools & Consumables Strip */}
            <div className="rounded-lg bg-[#0A1628] border border-slate-800 p-3 space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                Field Tech Essentials — Universal Belts, Multimeters, Hoses &amp; Thermal Fuses (Amazon)
              </div>
              <div className="flex flex-wrap gap-2">
                {FIELD_TECH_AMAZON_TOOLKIT.map((tool) => (
                  <a
                    key={tool.label}
                    href={tool.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-md bg-[#07101F] border border-slate-700 hover:border-amber-400/70 text-[11px] font-semibold text-slate-200 hover:text-amber-200 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>{tool.label}</span>
                    <ExternalLink className="w-3 h-3 text-amber-300" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Collapsible Repair Cost Estimator (Parts + Labor) */}
      <div className="rounded-xl bg-[#07101F] border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('estimator')}
          aria-expanded={openSection === 'estimator'}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-900/60 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Calculator className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-white inline-flex items-center gap-1.5">
                <span>2. Repair Cost Estimator &amp; Branded Quote / Invoice PDF</span>
                {!hasServiceGuyPro && <Lock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />}
              </div>
              <div className="text-[11px] text-slate-400">
                Current total:{' '}
                <span className="font-mono font-bold text-[#E5C989]">
                  ${totalEstimatedRepairUsd.toLocaleString('en-US')}
                </span>{' '}
                ({isDiy ? 'In-House DIY' : `Pro Tech @ $${laborRatePerHr}/hr`})
              </div>
            </div>
          </div>
          {openSection === 'estimator' ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {openSection === 'estimator' && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-800/80">
            <BlurredPaywallGate
              unlocked={hasServiceGuyPro}
              eyebrow="Door 3 · Service Guy AI Pro"
              title="Unlock Repair Cost Estimator & Branded Quote / Invoice PDFs"
              description="Customize parts + tech labor + trip fees, export printable repair quotes/invoices for store owners, and test repair ROI automatically."
              upgradeCreditNote="100% upgrade credit toward Operator Pro."
              minHeightClass="min-h-[240px]"
              actions={[
                {
                  label: 'Service Guy AI Pro — $49/mo',
                  onClick: () =>
                    openTechUnlock('Repair Cost Estimator & Branded Quote PDFs', 'service_guy_pro'),
                  variant: 'gold',
                },
                {
                  label: 'Operator Pro — $149/mo',
                  onClick: () => openTechUnlock('Operator Pro Full Suite', 'pro_monthly'),
                  variant: 'outline',
                },
              ]}
            >
              <div className="space-y-4">
            {parts.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-300">Select Parts Needed:</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {parts.map((p) => {
                    const checked = selectedPartIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`cursor-pointer rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                          checked
                            ? 'bg-[#C8A661]/15 border-[#C8A661]/60 text-white'
                            : 'bg-[#0A1628] border-slate-800 text-slate-400'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectedPart(p.id)}
                            className="accent-[#C8A661]"
                          />
                          <span className="truncate font-semibold">{p.name}</span>
                        </span>
                        <span className="font-mono font-bold text-[#E5C989] shrink-0">
                          ${p.estimatedPriceUsd}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsDiy(false)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold border ${
                  !isDiy
                    ? 'bg-[#2BB5B2]/20 border-[#2BB5B2] text-white'
                    : 'bg-[#0A1628] border-slate-800 text-slate-400'
                }`}
              >
                Commercial Service Tech
              </button>
              <button
                type="button"
                onClick={() => setIsDiy(true)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold border ${
                  isDiy
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-[#0A1628] border-slate-800 text-slate-400'
                }`}
              >
                In-House / Owner DIY ($0 Labor)
              </button>
            </div>

            {!isDiy && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Tech Hourly Rate ($/hr)</span>
                  <input
                    type="number"
                    min={0}
                    max={350}
                    step={5}
                    value={laborRatePerHr}
                    onChange={(e) => setLaborRatePerHr(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[38px] rounded-lg bg-[#0A1628] border border-slate-700 px-3 py-1.5 text-sm font-mono text-white focus:outline-none focus:border-[#C8A661]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Est. Labor Hours</span>
                  <input
                    type="number"
                    min={0.25}
                    max={24}
                    step={0.25}
                    value={laborHours}
                    onChange={(e) => setLaborHours(Math.max(0.25, Number(e.target.value) || 0.25))}
                    className="w-full min-h-[38px] rounded-lg bg-[#0A1628] border border-slate-700 px-3 py-1.5 text-sm font-mono text-white focus:outline-none focus:border-[#C8A661]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Trip / Diagnostic Fee ($)</span>
                  <input
                    type="number"
                    min={0}
                    max={400}
                    step={5}
                    value={tripFeeUsd}
                    onChange={(e) => setTripFeeUsd(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[38px] rounded-lg bg-[#0A1628] border border-slate-700 px-3 py-1.5 text-sm font-mono text-white focus:outline-none focus:border-[#C8A661]"
                  />
                </label>
              </div>
            )}

            <div className="rounded-lg bg-[#0A1628] border border-[#C8A661]/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs font-mono">
                <div className="text-slate-400">
                  Parts: <span className="text-white font-bold">${selectedPartsCostUsd}</span> · Labor:{' '}
                  <span className="text-white font-bold">${laborTotalUsd}</span> · Trip:{' '}
                  <span className="text-white font-bold">${effectiveTripFeeUsd}</span>
                </div>
                <div className="text-base font-extrabold text-[#C8A661]">
                  Total Estimated Repair: ${totalEstimatedRepairUsd.toLocaleString('en-US')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Print Quote / Invoice PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handlePushToFixOrReplace}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#2BB5B2]/15 hover:bg-[#2BB5B2]/25 border border-[#2BB5B2]/45 text-[#2BB5B2] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Test ${totalEstimatedRepairUsd} in Fix vs. Replace ROI</span>
                </button>
              </div>
            </div>
              </div>
            </BlurredPaywallGate>
          </div>
        )}
      </div>

      {/* 3. Collapsible Customer / Owner Notification Message Generator */}
      <div className="rounded-xl bg-[#07101F] border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('notify')}
          aria-expanded={openSection === 'notify'}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-900/60 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-white">
                3. Customer &amp; Store Owner Notification Generator
              </div>
              <div className="text-[11px] text-slate-400">
                1-click SMS or email dispatch update for store owners, managers, or customer refund credits
              </div>
            </div>
          </div>
          {openSection === 'notify' ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {openSection === 'notify' && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Recipient</span>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as 'owner' | 'customer')}
                  className="w-full min-h-[38px] rounded-lg bg-[#0A1628] border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="owner">Store Owner / Manager</option>
                  <option value="customer">Customer (Refund / ETA)</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Format</span>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as 'sms' | 'email')}
                  className="w-full min-h-[38px] rounded-lg bg-[#0A1628] border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="sms">SMS / Text Message</option>
                  <option value="email">Email / Ticket Report</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Machine ID</span>
                <input
                  type="text"
                  value={machineLabel}
                  onChange={(e) => setMachineLabel(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg bg-[#0A1628] border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Status</span>
                <select
                  value={ticketStatus}
                  onChange={(e) =>
                    setTicketStatus(
                      e.target.value as 'parts_ordered' | 'tech_dispatched' | 'back_online'
                    )
                  }
                  className="w-full min-h-[38px] rounded-lg bg-[#0A1628] border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="parts_ordered">Parts Ordered</option>
                  <option value="tech_dispatched">Tech Dispatched</option>
                  <option value="back_online">Repaired &amp; Online</option>
                </select>
              </label>
            </div>

            {ticketStatus !== 'back_online' && (
              <label className="block space-y-1 max-w-xs">
                <span className="text-[11px] text-slate-400">ETA / Turnaround</span>
                <input
                  type="text"
                  value={etaText}
                  onChange={(e) => setEtaText(e.target.value)}
                  placeholder="e.g., 2 business days"
                  className="w-full min-h-[36px] rounded-lg bg-[#0A1628] border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                />
              </label>
            )}

            <textarea
              readOnly
              rows={channel === 'sms' ? 3 : 7}
              value={generatedNotification}
              aria-label="Generated notification message"
              className="w-full rounded-lg bg-[#0A1628] border border-slate-700 p-3 text-xs font-mono text-slate-200 leading-relaxed focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCopyMessage}
                className="min-h-[36px] px-4 py-1.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                {copiedMessage ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copied to Clipboard</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy {channel === 'sms' ? 'SMS' : 'Email'} Notification</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. Collapsible Inline Fix vs. Replace ROI Comparison */}
      <div className="rounded-xl bg-[#07101F] border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('fix_replace')}
          aria-expanded={openSection === 'fix_replace'}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-900/60 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Calculator className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-white inline-flex items-center gap-1.5">
                <span>4. Fix vs. Replace ROI Comparison (25% / 50% FMV &amp; Predictive Health)</span>
                {!hasServiceGuyPro && <Lock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />}
              </div>
              <div className="text-[11px] text-slate-400">
                Compare your ${totalEstimatedRepairUsd.toLocaleString('en-US')} repair estimate against depreciated unit FMV and high-spin replacement payback
              </div>
            </div>
          </div>
          {openSection === 'fix_replace' ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {openSection === 'fix_replace' && (
          <div className="p-3 sm:p-4 border-t border-slate-800/80">
            <BlurredPaywallGate
              unlocked={hasServiceGuyPro}
              eyebrow="Door 3 · Predictive Fleet Health & Fix vs. Replace"
              title="Unlock Predictive Fleet Health & Fix vs. Replace ROI"
              description="Flag money-pit units exceeding $500/30-day parts spend and compare repair cost against depreciated FMV before writing another tech check."
              upgradeCreditNote="100% upgrade credit toward Operator Pro."
              minHeightClass="min-h-[260px]"
              actions={[
                {
                  label: 'Service Guy AI Pro — $49/mo',
                  onClick: () =>
                    openTechUnlock('Predictive Fleet Health & Fix vs. Replace ROI', 'service_guy_pro'),
                  variant: 'gold',
                },
                {
                  label: 'Operator Pro — $149/mo',
                  onClick: () => openTechUnlock('Operator Pro Full Suite', 'pro_monthly'),
                  variant: 'outline',
                },
              ]}
            >
              <FixOrReplacePanel
                onNavigate={onNavigate}
                compact
                prefill={{
                  brand: brandId,
                  machineType,
                  repairCostUsd: totalEstimatedRepairUsd,
                }}
              />
            </BlurredPaywallGate>
          </div>
        )}
      </div>

      <ProPaywallModal
        open={paywallModal.open}
        onClose={() => setPaywallModal((prev) => ({ ...prev, open: false }))}
        featureLabel={paywallModal.featureLabel}
        preset="service_guy"
        initialTier={paywallModal.initialTier}
        onVerifiedSubscription={() => refreshEntitlements()}
      />
    </section>
  );
}
