import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  Mail,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  COMPLIANCE_RULES,
  EQUIPMENT_DATABASE_2025,
  type EquipmentItem2025,
} from '../data/equipment-database-2025';
import {
  EQUIPMENT_PACKAGES,
  type PackageSize,
} from '../data/equipment-packages-2025';
import { AADVANTAGE_DISTRIBUTOR_URL } from '../config/oem-parts-links';
import { getOperatorWorkbookById } from '../config/operator-workbooks';

export type RetoolPricingTier = 'new' | 'refurb' | 'used';

export interface EquipmentRetoolBuilderProps {
  id?: string;
  activePropertyLabel?: string;
  onSubmitToAAdvantageDesk?: (totalCapex: number, specSheetSummary: string) => void;
  onSubmitOtherBrandsToNick?: (
    estimatedCapex: number,
    specSheetSummary: string,
    brandsLabel: string
  ) => void;
}

const AADVANTAGE_MACHINERY_BRANDS = new Set([
  'dexter',
  'continental girbau',
  'lg',
  'lg commercial',
  'b&c',
  'b&c technologies',
]);

const MACHINERY_TYPES = new Set(['washer', 'dryer', 'stack', 'combo']);

export type EquipmentQuoteRoute = 'aadvantage' | 'email-nick';

function getEquipmentQuoteRoute(item: EquipmentItem2025): EquipmentQuoteRoute {
  if (!MACHINERY_TYPES.has(item.type)) {
    return 'aadvantage';
  }
  return AADVANTAGE_MACHINERY_BRANDS.has(item.brand.trim().toLowerCase())
    ? 'aadvantage'
    : 'email-nick';
}

interface PresetSpec {
  id: 'dexter-retool' | PackageSize;
  label: string;
  subtitle: string;
  items: { equipmentId: string; quantity: number }[];
}

const DEXTER_HIGH_SPIN_PRESET: PresetSpec = {
  id: 'dexter-retool',
  label: 'Dexter High-Spin Retool',
  subtitle: '350G Express washers + Dexter dryers (1,800–2,500 sf)',
  items: [
    { equipmentId: 'dexter-x350', quantity: 4 },
    { equipmentId: 'dexter-x450', quantity: 4 },
    { equipmentId: 'dexter-x600', quantity: 4 },
    { equipmentId: 'dexter-x750', quantity: 2 },
    { equipmentId: 'dexter-x1200', quantity: 2 },
    { equipmentId: 'dexter-t30', quantity: 6 },
    { equipmentId: 'dexter-t50', quantity: 6 },
    { equipmentId: 'dexter-x350-combo', quantity: 2 },
    { equipmentId: 'american-ac1005', quantity: 1 },
    { equipmentId: 'solomatic-tfd306', quantity: 4 },
  ],
};

const RETOOL_PRESETS: readonly PresetSpec[] = [
  DEXTER_HIGH_SPIN_PRESET,
  {
    id: 'micro',
    label: 'Micro Store',
    subtitle: '800–1,200 sf',
    items: EQUIPMENT_PACKAGES.micro.equipment.map((e) => ({
      equipmentId: e.equipmentId,
      quantity: e.quantity,
    })),
  },
  {
    id: 'standard',
    label: 'Standard Store',
    subtitle: '1,500–2,200 sf',
    items: EQUIPMENT_PACKAGES.standard.equipment.map((e) => ({
      equipmentId: e.equipmentId,
      quantity: e.quantity,
    })),
  },
  {
    id: 'large',
    label: 'Large Store',
    subtitle: '2,500–3,500 sf',
    items: EQUIPMENT_PACKAGES.large.equipment.map((e) => ({
      equipmentId: e.equipmentId,
      quantity: e.quantity,
    })),
  },
  {
    id: 'mega',
    label: 'Mega / WDF Store',
    subtitle: '3,500–6,000 sf',
    items: EQUIPMENT_PACKAGES.mega.equipment.map((e) => ({
      equipmentId: e.equipmentId,
      quantity: e.quantity,
    })),
  },
];

const EQUIPMENT_BY_ID: Map<string, EquipmentItem2025> = new Map(
  EQUIPMENT_DATABASE_2025.map((item) => [item.id, item])
);

const EQUIPMENT_WORKSHEET = getOperatorWorkbookById('equipment-planning-worksheet');
const OFFICIAL_PARTNERS_IMAGE_SRC = '/assets/aistudio/IMG_1147_3e92f377.jpeg';
const SECTION_179_CAP_2025 = 1_250_000;

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function getUnitPrice(item: EquipmentItem2025, tier: RetoolPricingTier): number {
  if (tier === 'new') return item.pricing.new;
  if (tier === 'refurb') return item.pricing.refurb || Math.round(item.pricing.new * 0.65);
  return item.pricing.used || Math.round(item.pricing.new * 0.45);
}

/**
 * Extracts washer and dryer pound capacities from catalog strings such as
 * "40lb", "20lb W / 20lb D", "30lb x 2", "18lb x 2".
 */
function parseCapacityPounds(item: EquipmentItem2025): { washerLbs: number; dryerLbs: number } {
  const cap = item.capacity.toLowerCase();
  if (item.type === 'combo') {
    const comboMatch = cap.match(/(\d+)\s*lb\s*w\s*\/\s*(\d+)\s*lb\s*d/i);
    if (comboMatch) {
      return { washerLbs: Number(comboMatch[1]), dryerLbs: Number(comboMatch[2]) };
    }
    const first = Number(cap.match(/(\d+)/)?.[1] ?? 0);
    return { washerLbs: first, dryerLbs: first };
  }

  const stackMatch = cap.match(/(\d+)\s*lb\s*x\s*(\d+)/i);
  const totalLbs = stackMatch
    ? Number(stackMatch[1]) * Number(stackMatch[2])
    : Number(cap.match(/(\d+)/)?.[1] ?? 0);

  if (item.type === 'washer') return { washerLbs: totalLbs, dryerLbs: 0 };
  if (item.type === 'dryer' || item.type === 'stack') return { washerLbs: 0, dryerLbs: totalLbs };
  return { washerLbs: 0, dryerLbs: 0 };
}

function calculateMonthlyPayment(principal: number, annualRatePct: number, years: number): number {
  if (principal <= 0 || years <= 0) return 0;
  const n = years * 12;
  const r = annualRatePct / 100 / 12;
  if (r <= 0) return principal / n;
  return (principal * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);
}

function sanitizeCsvCell(raw: string | number): string {
  const str = String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildInitialSelection(preset: PresetSpec): Record<string, number> {
  const map: Record<string, number> = {};
  for (const entry of preset.items) {
    if (EQUIPMENT_BY_ID.has(entry.equipmentId) && entry.quantity > 0) {
      map[entry.equipmentId] = (map[entry.equipmentId] ?? 0) + entry.quantity;
    }
  }
  return map;
}

export default function EquipmentRetoolBuilder({
  id = 'equipment-retool-builder',
  activePropertyLabel,
  onSubmitToAAdvantageDesk,
  onSubmitOtherBrandsToNick,
}: EquipmentRetoolBuilderProps) {
  const [activePreset, setActivePreset] = useState<PresetSpec['id'] | 'custom'>('dexter-retool');
  const [selection, setSelection] = useState<Record<string, number>>(() =>
    buildInitialSelection(DEXTER_HIGH_SPIN_PRESET)
  );
  const [pricingTier, setPricingTier] = useState<RetoolPricingTier>('new');
  const [storeLabel, setStoreLabel] = useState<string>(
    activePropertyLabel && activePropertyLabel !== 'Active Deal Model' ? activePropertyLabel : ''
  );
  const [financeTermYears, setFinanceTermYears] = useState<number>(7);
  const [financeAprPct, setFinanceAprPct] = useState<number>(8.9);
  const [taxBracketPct, setTaxBracketPct] = useState<number>(32);

  // Catalog filter controls
  const [searchQuery, setSearchQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [typeGroup, setTypeGroup] = useState<'all' | 'washer' | 'dryer' | 'stack' | 'ancillary'>('all');
  const [scheduleTab, setScheduleTab] = useState<'schedule' | 'compliance'>('schedule');

  // Export feedback states
  const [copiedState, setCopiedState] = useState<'idle' | 'copied' | 'exported'>('idle');

  const selectableCatalog = useMemo(
    () =>
      EQUIPMENT_DATABASE_2025.filter(
        (item) =>
          item.category === 'equipment' ||
          item.category === 'ancillary' ||
          item.type === 'table' ||
          item.type === 'seating' ||
          item.type === 'cart'
      ),
    []
  );

  const brands = useMemo(() => {
    const unique = new Set(selectableCatalog.map((item) => item.brand));
    return ['all', ...Array.from(unique).sort()];
  }, [selectableCatalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return selectableCatalog.filter((item) => {
      if (brandFilter !== 'all' && item.brand !== brandFilter) return false;
      if (typeGroup === 'washer' && item.type !== 'washer') return false;
      if (typeGroup === 'dryer' && item.type !== 'dryer') return false;
      if (typeGroup === 'stack' && item.type !== 'stack' && item.type !== 'combo') return false;
      if (
        typeGroup === 'ancillary' &&
        (item.type === 'washer' || item.type === 'dryer' || item.type === 'stack' || item.type === 'combo')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.capacity.toLowerCase().includes(q) ||
        (item.notes?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [selectableCatalog, searchQuery, brandFilter, typeGroup]);

  const selectedLines = useMemo(() => {
    const lines: {
      item: EquipmentItem2025;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
      monthlyRevenue: number;
      route: EquipmentQuoteRoute;
    }[] = [];

    for (const [equipmentId, quantity] of Object.entries(selection)) {
      if (quantity <= 0) continue;
      const item = EQUIPMENT_BY_ID.get(equipmentId);
      if (!item) continue;
      const unitPrice = getUnitPrice(item, pricingTier);
      lines.push({
        item,
        quantity,
        unitPrice,
        lineTotal: unitPrice * quantity,
        monthlyRevenue: item.monthlyRevenue * quantity,
        route: getEquipmentQuoteRoute(item),
      });
    }

    const typeOrder: Record<string, number> = {
      washer: 1,
      dryer: 2,
      stack: 3,
      combo: 3,
    };

    return lines.sort((a, b) => {
      const orderDiff = (typeOrder[a.item.type] ?? 4) - (typeOrder[b.item.type] ?? 4);
      if (orderDiff !== 0) return orderDiff;
      return b.lineTotal - a.lineTotal;
    });
  }, [selection, pricingTier]);

  const routingSplit = useMemo(() => {
    const aadvantageLines = selectedLines.filter((l) => l.route === 'aadvantage');
    const otherBrandLines = selectedLines.filter((l) => l.route === 'email-nick');
    const aadvantageTotal = aadvantageLines.reduce((sum, l) => sum + l.lineTotal, 0);
    const otherBrandsTotal = otherBrandLines.reduce((sum, l) => sum + l.lineTotal, 0);
    const otherBrandNames = Array.from(new Set(otherBrandLines.map((l) => l.item.brand))).sort();
    return {
      aadvantageLines,
      otherBrandLines,
      aadvantageTotal,
      otherBrandsTotal,
      otherBrandNames,
      otherBrandsLabel: otherBrandNames.join(', '),
    };
  }, [selectedLines]);

  const metrics = useMemo(() => {
    let totalCapex = 0;
    let totalUnits = 0;
    let estMonthlyRevenue = 0;
    let washerCount = 0;
    let dryerAndStackCount = 0;
    let washerLbs = 0;
    let dryerLbs = 0;
    let machineFootprintSqFt = 0;
    const categoryTotals = {
      washers: 0,
      dryers: 0,
      stacks: 0,
      ancillary: 0,
    };

    for (const line of selectedLines) {
      totalCapex += line.lineTotal;
      totalUnits += line.quantity;
      estMonthlyRevenue += line.monthlyRevenue;

      const { washerLbs: wLbs, dryerLbs: dLbs } = parseCapacityPounds(line.item);
      washerLbs += wLbs * line.quantity;
      dryerLbs += dLbs * line.quantity;

      const itemSqFt = (line.item.width * line.item.depth) / 144;
      machineFootprintSqFt += itemSqFt * line.quantity;

      if (line.item.type === 'washer') {
        washerCount += line.quantity;
        categoryTotals.washers += line.lineTotal;
      } else if (line.item.type === 'dryer') {
        dryerAndStackCount += line.quantity;
        categoryTotals.dryers += line.lineTotal;
      } else if (line.item.type === 'stack' || line.item.type === 'combo') {
        if (line.item.type === 'combo') washerCount += line.quantity;
        dryerAndStackCount += line.quantity;
        categoryTotals.stacks += line.lineTotal;
      } else {
        categoryTotals.ancillary += line.lineTotal;
      }
    }

    const monthlyPayment = calculateMonthlyPayment(totalCapex, financeAprPct, financeTermYears);
    const simplePaybackMonths =
      estMonthlyRevenue > 0 ? Math.round((totalCapex / estMonthlyRevenue) * 10) / 10 : 0;
    const dryerToWasherRatio = washerLbs > 0 ? dryerLbs / washerLbs : 0;
    const recommendedStoreSqFt = Math.round(
      machineFootprintSqFt / (COMPLIANCE_RULES.layout.machinePercent / 100)
    );
    const recommendedParkingSpots = Math.ceil(washerCount * COMPLIANCE_RULES.parking.spotsPerWasher);
    const section179Deductible = Math.min(totalCapex, SECTION_179_CAP_2025);
    const section179TaxSavings = Math.round(section179Deductible * (taxBracketPct / 100));

    let balanceLabel = 'Add washers & dryers';
    let balanceTone: 'neutral' | 'good' | 'warn' = 'neutral';
    if (washerLbs > 0 && dryerLbs > 0) {
      if (dryerToWasherRatio >= 1.35 && dryerToWasherRatio <= 2.35) {
        balanceLabel = 'Balanced Dryer Ratio';
        balanceTone = 'good';
      } else if (dryerToWasherRatio < 1.35) {
        balanceLabel = 'Dryer-Light (Add Tumblers)';
        balanceTone = 'warn';
      } else {
        balanceLabel = 'Dryer-Heavy Mix';
        balanceTone = 'warn';
      }
    }

    return {
      totalCapex,
      totalUnits,
      estMonthlyRevenue,
      washerCount,
      dryerAndStackCount,
      washerLbs,
      dryerLbs,
      dryerToWasherRatio,
      balanceLabel,
      balanceTone,
      machineFootprintSqFt: Math.round(machineFootprintSqFt),
      recommendedStoreSqFt,
      recommendedParkingSpots,
      monthlyPayment,
      simplePaybackMonths,
      section179TaxSavings,
      categoryTotals,
    };
  }, [selectedLines, financeAprPct, financeTermYears, taxBracketPct]);

  function applyPreset(preset: PresetSpec) {
    setActivePreset(preset.id);
    setSelection(buildInitialSelection(preset));
    setCopiedState('idle');
  }

  function updateQuantity(equipmentId: string, delta: number) {
    setActivePreset('custom');
    setCopiedState('idle');
    setSelection((prev) => {
      const nextQty = Math.max(0, (prev[equipmentId] ?? 0) + delta);
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[equipmentId];
        return clone;
      }
      return { ...prev, [equipmentId]: nextQty };
    });
  }

  function clearFloor() {
    setActivePreset('custom');
    setSelection({});
    setCopiedState('idle');
  }

  const buildBomText = (
    lines: typeof selectedLines,
    channelHeading: string,
    channelNote: string
  ) => {
    const tierLabel =
      pricingTier === 'new'
        ? 'New Commercial'
        : pricingTier === 'refurb'
          ? 'Factory Refurbished'
          : 'Used Commercial';
    const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
    const units = lines.reduce((sum, l) => sum + l.quantity, 0);
    const headerLines = [
      channelHeading,
      channelNote,
      'NOTE: All unit prices and totals below are planning estimates only (excl. freight, rigging, install & tax). Final pricing confirmed on official quote.',
      `Store / Property: ${storeLabel.trim() || 'Not specified'}`,
      `Pricing Tier: ${tierLabel} (Estimated)`,
      `Subtotal: ${units} units | Est. Equipment CapEx ${fmtUsd(subtotal)}`,
      `Full Schedule Financing Ref (${financeTermYears}yr @ ${financeAprPct}%): ${fmtUsd(metrics.monthlyPayment)}/mo | Est. Yr-1 Sec. 179 Shield (${taxBracketPct}%): ${fmtUsd(metrics.section179TaxSavings)}`,
      '--------------------------------------------------------------------',
    ];

    const itemLines = lines.map(
      (line) =>
        `${line.quantity}x ${line.item.brand} ${line.item.model} (${line.item.capacity}) @ ~${fmtUsd(line.unitPrice)} = ~${fmtUsd(line.lineTotal)} [${line.route === 'aadvantage' ? 'AAdvantage' : 'Email Nick'}]`
    );

    return [...headerLines, ...itemLines].join('\n');
  };

  const formattedBillOfMaterials = useMemo(
    () =>
      buildBomText(
        selectedLines,
        'WASHBIZHUB — COMMERCIAL EQUIPMENT RETOOL SCHEDULE (ESTIMATED)',
        `AAdvantage Lines (Dexter, Continental Girbau, LG, B&C & Ancillary): ${AADVANTAGE_DISTRIBUTOR_URL} | Other Brands Direct Email: nick@washbizhub.com`
      ),
    [selectedLines, pricingTier, storeLabel, metrics, financeTermYears, financeAprPct, taxBracketPct]
  );

  const aadvantageBomText = useMemo(
    () =>
      buildBomText(
        routingSplit.aadvantageLines,
        'WASHBIZHUB — AADVANTAGE LAUNDRY SYSTEMS QUOTE SCHEDULE (ESTIMATED)',
        `Authorized Brands: Dexter Laundry, Continental Girbau, LG Commercial, B&C Technologies & Ancillary | Portal: ${AADVANTAGE_DISTRIBUTOR_URL}`
      ),
    [
      routingSplit.aadvantageLines,
      pricingTier,
      storeLabel,
      metrics,
      financeTermYears,
      financeAprPct,
      taxBracketPct,
    ]
  );

  const otherBrandsBomText = useMemo(
    () =>
      buildBomText(
        routingSplit.otherBrandLines,
        `WASHBIZHUB — DIRECT QUOTE REQUEST FOR OTHER BRANDS (${routingSplit.otherBrandsLabel || 'Custom'})`,
        'Routed directly to Nicholas Kremers (nick@washbizhub.com) for non-AAdvantage commercial brand sourcing.'
      ),
    [
      routingSplit.otherBrandLines,
      routingSplit.otherBrandsLabel,
      pricingTier,
      storeLabel,
      metrics,
      financeTermYears,
      financeAprPct,
      taxBracketPct,
    ]
  );

  const otherBrandsMailtoHref = useMemo(() => {
    const subject = encodeURIComponent(
      `Equipment Quote Request (${routingSplit.otherBrandsLabel || 'Other Brands'}) — ${storeLabel.trim() || 'WashBizHub Retool'}`
    );
    const body = encodeURIComponent(otherBrandsBomText.slice(0, 1750));
    return `mailto:nick@washbizhub.com?subject=${subject}&body=${body}`;
  }, [routingSplit.otherBrandsLabel, storeLabel, otherBrandsBomText]);

  async function copyTextToClipboard(text: string, mode: 'copied' | 'exported') {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(el);
    }
    setCopiedState(mode);
  }

  function handleDownloadCsv() {
    if (selectedLines.length === 0) return;
    const headers = [
      'Brand',
      'Model',
      'Equipment Name',
      'Quote Routing',
      'Type',
      'Capacity',
      'Width (in)',
      'Depth (in)',
      'G-Force',
      'Pricing Tier',
      'Quantity',
      'Est. Unit Price (USD)',
      'Est. Line Subtotal (USD)',
      'Est. Monthly Revenue (USD)',
    ];

    const rows = selectedLines.map((line) => [
      line.item.brand,
      line.item.model,
      line.item.name,
      line.route === 'aadvantage' ? 'AAdvantage Laundry Systems' : 'Email Nick (nick@washbizhub.com)',
      line.item.type,
      line.item.capacity,
      line.item.width,
      line.item.depth,
      line.item.gForce ?? '',
      pricingTier,
      line.quantity,
      line.unitPrice,
      line.lineTotal,
      line.monthlyRevenue,
    ]);

    rows.push([
      'ESTIMATED TOTAL',
      '',
      storeLabel.trim() || 'WashBizHub Retool Schedule (Estimated Prices Only)',
      routingSplit.otherBrandLines.length > 0 && routingSplit.aadvantageLines.length > 0
        ? 'Split: AAdvantage + Email Nick'
        : routingSplit.otherBrandLines.length > 0
          ? 'Email Nick (nick@washbizhub.com)'
          : 'AAdvantage Laundry Systems',
      '',
      `${metrics.washerLbs}lb W / ${metrics.dryerLbs}lb D`,
      '',
      '',
      '',
      pricingTier,
      metrics.totalUnits,
      '',
      metrics.totalCapex,
      metrics.estMonthlyRevenue,
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map(sanitizeCsvCell).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'washbizhub-equipment-retool-schedule-estimated.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleSubmitToDesk() {
    if (!onSubmitToAAdvantageDesk) return;
    const sourceText =
      routingSplit.aadvantageLines.length > 0 ? aadvantageBomText : formattedBillOfMaterials;
    const truncatedNotes =
      sourceText.length > 1800 ? `${sourceText.slice(0, 1797)}...` : sourceText;
    const capex =
      routingSplit.aadvantageTotal >= 5_000
        ? routingSplit.aadvantageTotal
        : metrics.totalCapex >= 5_000
          ? metrics.totalCapex
          : 150_000;
    onSubmitToAAdvantageDesk(capex, truncatedNotes);
  }

  function handleSubmitOtherBrands() {
    if (!onSubmitOtherBrandsToNick || routingSplit.otherBrandLines.length === 0) return;
    const truncatedNotes =
      otherBrandsBomText.length > 1800
        ? `${otherBrandsBomText.slice(0, 1797)}...`
        : otherBrandsBomText;
    onSubmitOtherBrandsToNick(
      routingSplit.otherBrandsTotal >= 5_000 ? routingSplit.otherBrandsTotal : 25_000,
      truncatedNotes,
      routingSplit.otherBrandsLabel
    );
  }

  return (
    <div
      id={id}
      data-testid="equipment-retool-builder"
      className="rounded-2xl bg-[#0A1628] border border-slate-800 overflow-hidden scroll-mt-24"
    >
      {/* Official Partners Showcase Banner */}
      <div className="relative bg-[#07101F] border-b border-slate-800">
        <div className="relative w-full h-[220px] sm:h-[300px] lg:h-[360px] overflow-hidden bg-[#07101F]">
          <img
            src={OFFICIAL_PARTNERS_IMAGE_SRC}
            alt="Modern commercial laundromat interior featuring Dexter Laundry washers, stacked dryers, folding benches, arcade lounge, and Official Partners sign for Dexter Laundry and AAdvantage Laundry Systems"
            className="w-full h-full object-cover object-center"
            referrerPolicy="no-referrer"
            loading="eager"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0A1628] via-[#0A1628]/45 to-transparent"
            aria-hidden="true"
          />
        </div>

        <div className="relative -mt-14 sm:-mt-20 px-5 sm:px-7 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-[#E5C989]">
              <Wrench className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>Official Partners · AAdvantage Laundry Systems (Dexter, Continental Girbau &amp; More)</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Interactive Equipment Retool Builder &amp; AAdvantage Quote Exporter
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              AAdvantage Laundry Systems supplies <strong className="text-white">Dexter Laundry, Continental Girbau, LG Commercial, B&amp;C Technologies</strong>, and full ancillary store systems nationwide. Load a package or pick machines below using estimated planning prices, then export your schedule for an official AAdvantage quote.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={AADVANTAGE_DISTRIBUTOR_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="retool-banner-aadvantage-link"
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Open AAdvantage Quote Portal</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href={EQUIPMENT_WORKSHEET.pdfPath}
              download={EQUIPMENT_WORKSHEET.downloadFilename}
              className="min-h-[42px] px-3.5 py-2 rounded-lg bg-[#0F172A]/95 hover:bg-[#16233B] border border-slate-700 hover:border-[#C8A661]/70 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>17-Page Planning Worksheet (PDF)</span>
            </a>
          </div>
        </div>
      </div>

      {/* Controls Bar: Turnkey Presets + Pricing Tier + Financing/Tax Inputs */}
      <div className="p-5 sm:p-6 border-b border-slate-800 space-y-4 bg-[#0B1629]">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {RETOOL_PRESETS.map((preset) => {
              const isSelected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`retool-preset-${preset.id}`}
                  onClick={() => applyPreset(preset)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#C8A661] text-[#0A1628] border-[#C8A661]'
                      : 'bg-[#0F172A] text-slate-200 border-slate-700 hover:border-[#C8A661]/70 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={clearFloor}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-800 bg-[#07101F] text-slate-400 hover:text-white hover:border-slate-600 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Clear Floor</span>
            </button>
          </div>

          {/* Pricing Tier Segmented Toggle */}
          <div
            role="group"
            aria-label="Equipment pricing tier"
            className="inline-flex items-center p-1 rounded-lg bg-[#07101F] border border-slate-800 self-start shrink-0"
          >
            {(
              [
                ['new', 'New Commercial'],
                ['refurb', 'Refurbished'],
                ['used', 'Used'],
              ] as const
            ).map(([tierId, label]) => (
              <button
                key={tierId}
                type="button"
                data-testid={`retool-tier-${tierId}`}
                onClick={() => setPricingTier(tierId)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  pricingTier === tierId
                    ? 'bg-[#1B365D] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Store & Financing Assumptions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <label className="block space-y-1">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Store / Property Label
            </span>
            <input
              type="text"
              value={storeLabel}
              onChange={(e) => setStoreLabel(e.target.value)}
              placeholder="e.g. 1240 Main St — Dallas Retool"
              className="w-full h-9 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-xs text-white placeholder:text-slate-500"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Equipment Finance Term
            </span>
            <select
              value={financeTermYears}
              onChange={(e) => setFinanceTermYears(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-xs text-white font-mono"
            >
              <option value={5}>5 Years (60 mos)</option>
              <option value={7}>7 Years (84 mos · Standard)</option>
              <option value={10}>10 Years (120 mos · SBA/Long)</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Est. Equipment APR
            </span>
            <select
              value={financeAprPct}
              onChange={(e) => setFinanceAprPct(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-xs text-white font-mono"
            >
              <option value={7.9}>7.9% (Tier-1 Promo)</option>
              <option value={8.9}>8.9% (Commercial Standard)</option>
              <option value={9.9}>9.9% (Prime / Startup)</option>
              <option value={11.5}>11.5% (Flexible Credit)</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Sec. 179 Tax Bracket
            </span>
            <select
              value={taxBracketPct}
              onChange={(e) => setTaxBracketPct(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-xs text-white font-mono"
            >
              <option value={24}>24% Marginal Rate</option>
              <option value={32}>32% Marginal Rate</option>
              <option value={37}>37% Top Bracket</option>
            </select>
          </label>
        </div>
      </div>

      {/* Live Retool Economics KPI Strip (Single-Elevation, Tabular Numerals) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 border-b border-slate-800 bg-[#0F172A]">
        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Est. Equipment Schedule CapEx
          </div>
          <div
            data-testid="retool-total-capex"
            className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#E5C989]"
          >
            {fmtUsd(metrics.totalCapex)}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            Est. {fmtUsd(metrics.monthlyPayment)}/mo ({financeTermYears}yr @ {financeAprPct}%)
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Est. Monthly Gross Revenue
          </div>
          <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-400">
            {fmtUsd(metrics.estMonthlyRevenue)}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {metrics.simplePaybackMonths > 0
              ? `~${metrics.simplePaybackMonths} mo gross payback`
              : 'Select machines to model'}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Washer / Dryer Balance
          </div>
          <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-white">
            {metrics.dryerToWasherRatio > 0 ? `${metrics.dryerToWasherRatio.toFixed(2)}x` : '—'}
          </div>
          <div
            className={`text-xs font-medium ${
              metrics.balanceTone === 'good'
                ? 'text-emerald-400'
                : metrics.balanceTone === 'warn'
                  ? 'text-amber-300'
                  : 'text-slate-400'
            }`}
          >
            {metrics.balanceLabel} · {metrics.washerLbs}lb W / {metrics.dryerLbs}lb D
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Sec. 179 Shield &amp; Footprint
          </div>
          <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-white">
            {fmtUsd(metrics.section179TaxSavings)}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            ~{metrics.recommendedStoreSqFt.toLocaleString()} sf store · {metrics.recommendedParkingSpots} parking
          </div>
        </div>
      </div>

      {/* Estimated Pricing & Brand Representation Notice */}
      <div
        data-testid="retool-estimated-pricing-notice"
        className="px-5 sm:px-6 py-3 bg-[#07101F] border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs text-slate-300"
      >
        <p>
          <strong className="text-[#E5C989]">Estimated Prices Only:</strong> All unit figures and totals are planning estimates (excl. freight, rigging, installation &amp; tax).{' '}
          <strong className="text-white">Dexter, Continental Girbau, LG, B&amp;C &amp; ancillary</strong> export to AAdvantage;{' '}
          <strong className="text-white">all other brands</strong> route directly by email to Nick (<span className="font-mono text-[#E5C989]">nick@washbizhub.com</span>).
        </p>
      </div>

      {/* Main 2-Column Workspace: Equipment Picker (Left) + AAdvantage Quote Schedule (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
        {/* Left: Interactive Equipment Picker */}
        <div className="lg:col-span-7 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm sm:text-base font-extrabold text-white">
                1. Pick Commercial Equipment ({filteredCatalog.length} Models · Est. Pricing)
              </h4>
              <p className="text-xs text-slate-400">
                AAdvantage distributes Dexter, Continental Girbau, LG Commercial, B&amp;C &amp; ancillary systems (plus multi-brand reference specs for comparison).
              </p>
            </div>
          </div>

          {/* Search + Brand + Type Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="relative sm:col-span-6">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Dexter, X-600, 80lb, Girbau, ADC..."
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <select
              aria-label="Filter equipment by brand"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="sm:col-span-3 h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-xs text-white"
            >
              {brands.map((brand) => (
                <option key={brand} value={brand}>
                  {brand === 'all' ? 'All Brands' : brand}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter equipment by type"
              value={typeGroup}
              onChange={(e) =>
                setTypeGroup(e.target.value as 'all' | 'washer' | 'dryer' | 'stack' | 'ancillary')
              }
              className="sm:col-span-3 h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-xs text-white"
            >
              <option value="all">All Categories</option>
              <option value="washer">Washers</option>
              <option value="dryer">Dryers</option>
              <option value="stack">Stacks &amp; Combos</option>
              <option value="ancillary">Ancillary &amp; Tables</option>
            </select>
          </div>

          {/* Scrollable Catalog Table */}
          <div className="rounded-xl border border-slate-800 bg-[#07101F] overflow-hidden">
            <div className="max-h-[470px] overflow-y-auto divide-y divide-slate-800/80">
              {filteredCatalog.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No commercial equipment matches your filter. Try clearing the search or brand filter.
                </div>
              ) : (
                filteredCatalog.map((item) => {
                  const qty = selection[item.id] ?? 0;
                  const unitPrice = getUnitPrice(item, pricingTier);
                  return (
                    <div
                      key={item.id}
                      data-testid={`catalog-row-${item.id}`}
                      className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                        qty > 0 ? 'bg-[#13223D]/80' : 'hover:bg-[#0F172A]/80'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-bold text-white truncate">
                            {item.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                            {item.capacity}
                            {item.gForce ? ` · ${item.gForce}G` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-slate-300 font-medium">{item.brand}</span>
                          <span>·</span>
                          <span
                            className={`font-mono ${
                              getEquipmentQuoteRoute(item) === 'aadvantage'
                                ? 'text-[#E5C989]'
                                : 'text-sky-300'
                            }`}
                          >
                            {getEquipmentQuoteRoute(item) === 'aadvantage'
                              ? 'AAdvantage'
                              : 'Email Nick'}
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {item.width}&quot;W × {item.depth}&quot;D
                          </span>
                          {item.monthlyRevenue > 0 && (
                            <>
                              <span>·</span>
                              <span className="font-mono tabular-nums text-emerald-400">
                                ~{fmtUsd(item.monthlyRevenue)}/mo rev
                              </span>
                            </>
                          )}
                          {item.notes && (
                            <>
                              <span>·</span>
                              <span className="text-[#E5C989]">{item.notes}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="text-xs sm:text-sm font-bold font-mono tabular-nums text-white">
                            ~{fmtUsd(unitPrice)}
                          </div>
                          <div className="text-[10px] font-mono uppercase text-slate-500">
                            est. {pricingTier}
                          </div>
                        </div>

                        {qty > 0 ? (
                          <div className="inline-flex items-center rounded-lg border border-[#C8A661]/60 bg-[#0A1628] overflow-hidden">
                            <button
                              type="button"
                              aria-label={`Remove one ${item.name}`}
                              onClick={() => updateQuantity(item.id, -1)}
                              className="w-8 h-8 flex items-center justify-center text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span className="w-7 text-center text-xs font-mono font-bold tabular-nums text-[#E5C989]">
                              {qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Add one ${item.name}`}
                              onClick={() => updateQuantity(item.id, 1)}
                              className="w-8 h-8 flex items-center justify-center text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, 1)}
                            className="h-8 px-3 rounded-lg border border-slate-700 hover:border-[#C8A661] bg-[#0F172A] hover:bg-[#16233B] text-xs font-bold text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                            <span>Add</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right: Retool Schedule Cart & AAdvantage Quote Exporter */}
        <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-5 bg-[#081223]">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm sm:text-base font-extrabold text-white">
                2. Export &amp; Quote Routing ({metrics.totalUnits} Units)
              </h4>

              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0F172A] border border-slate-800">
                <button
                  type="button"
                  onClick={() => setScheduleTab('schedule')}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                    scheduleTab === 'schedule'
                      ? 'bg-[#1B365D] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Schedule
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleTab('compliance')}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                    scheduleTab === 'compliance'
                      ? 'bg-[#1B365D] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ADA / Venting
                </button>
              </div>
            </div>

            {scheduleTab === 'schedule' ? (
              <>
                {/* Category Subtotal Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-[#0F172A] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">Washers ({metrics.washerCount})</span>
                    <span className="font-mono font-bold tabular-nums text-white">
                      {fmtUsd(metrics.categoryTotals.washers)}
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#0F172A] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-400">Dryers / Stacks</span>
                    <span className="font-mono font-bold tabular-nums text-white">
                      {fmtUsd(metrics.categoryTotals.dryers + metrics.categoryTotals.stacks)}
                    </span>
                  </div>
                </div>

                {/* Selected Equipment Lines */}
                <div className="rounded-xl border border-slate-800 bg-[#07101F] overflow-hidden">
                  <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-800/80">
                    {selectedLines.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400 space-y-2">
                        <p>Your equipment schedule is empty.</p>
                        <p>Select a turnkey preset above or click &quot;Add&quot; on any machine.</p>
                      </div>
                    ) : (
                      selectedLines.map((line) => (
                        <div
                          key={line.item.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">
                              {line.quantity}× {line.item.brand} {line.item.model}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                              {line.item.capacity} · ~{fmtUsd(line.unitPrice)} ea ·{' '}
                              <span
                                className={
                                  line.route === 'aadvantage' ? 'text-[#E5C989]' : 'text-sky-300'
                                }
                              >
                                {line.route === 'aadvantage' ? 'AAdvantage' : 'Email Nick'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono font-bold tabular-nums text-[#E5C989]">
                              {fmtUsd(line.lineTotal)}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${line.item.name} from schedule`}
                              onClick={() => updateQuantity(line.item.id, -line.quantity)}
                              className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800/70 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-[#07101F] divide-y divide-slate-800 text-xs">
                {[
                  ['ADA Clear Path / Front Clearance', `${COMPLIANCE_RULES.ada.pathWidth}" path · ${COMPLIANCE_RULES.ada.frontClearance}" front`],
                  ['Accessible Machine Ratio', `${Math.round(COMPLIANCE_RULES.ada.accessibleRatio * 100)}% of fleet`],
                  ['Recommended / Main Aisle', `${COMPLIANCE_RULES.aisles.recommendedWidth}" / ${COMPLIANCE_RULES.aisles.mainAisle}"`],
                  ['Dryer Rigid Vent & Rear Clearance', `${COMPLIANCE_RULES.venting.ductDiameter}" metal · ${COMPLIANCE_RULES.venting.rearClearance}"–${COMPLIANCE_RULES.venting.maxRearClearance}"`],
                  ['Service Bulkhead Access', `${COMPLIANCE_RULES.service.rearAccess}"–${COMPLIANCE_RULES.service.maxRearAccess}" rear`],
                  ['Parking Requirement', `${COMPLIANCE_RULES.parking.spotsPerWasher} spots/washer (${metrics.recommendedParkingSpots} needed)`],
                  ['Machine Floor Footprint', `${metrics.machineFootprintSqFt.toLocaleString()} sf (~${metrics.recommendedStoreSqFt.toLocaleString()} sf store)`],
                ].map(([label, val]) => (
                  <div key={label} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-400">{label}</span>
                    <span className="font-mono font-semibold tabular-nums text-white text-right">
                      {val}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Smart Brand-Aware Export & Email Routing Suite */}
          <div className="space-y-2.5 pt-3 border-t border-slate-800">
            {selectedLines.length > 0 && (
              <div className="rounded-lg bg-[#0F172A] border border-slate-800 px-3 py-2 text-[11px] text-slate-300 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">AAdvantage Lines (Dexter, Continental, Ancillary)</span>
                  <span className="font-mono font-bold tabular-nums text-[#E5C989]">
                    {routingSplit.aadvantageLines.reduce((s, l) => s + l.quantity, 0)} units · ~
                    {fmtUsd(routingSplit.aadvantageTotal)}
                  </span>
                </div>
                {routingSplit.otherBrandLines.length > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
                    <span className="text-sky-300 truncate">
                      Other Brands → Email Nick ({routingSplit.otherBrandsLabel})
                    </span>
                    <span className="font-mono font-bold tabular-nums text-white shrink-0">
                      {routingSplit.otherBrandLines.reduce((s, l) => s + l.quantity, 0)} units · ~
                      {fmtUsd(routingSplit.otherBrandsTotal)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {copiedState !== 'idle' && (
              <div
                role="status"
                data-testid="retool-export-confirmation"
                className="rounded-lg bg-emerald-950/60 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {copiedState === 'exported'
                    ? 'AAdvantage equipment schedule copied to clipboard — paste it straight into AAdvantage Laundry Systems’ quote form.'
                    : 'Full estimated Bill of Materials copied to clipboard.'}
                </span>
              </div>
            )}

            {/* AAdvantage Export CTA (shown whenever AAdvantage/ancillary items are selected, or when empty) */}
            {(routingSplit.aadvantageLines.length > 0 || selectedLines.length === 0) && (
              <a
                href={AADVANTAGE_DISTRIBUTOR_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="export-open-aadvantage-btn"
                onClick={() => {
                  void copyTextToClipboard(aadvantageBomText, 'exported');
                }}
                className={`w-full min-h-[44px] px-4 py-2.5 rounded-lg text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors ${
                  routingSplit.aadvantageLines.length > 0
                    ? 'bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628]'
                    : 'bg-slate-800 text-slate-400 pointer-events-none'
                }`}
              >
                <span>
                  {routingSplit.otherBrandLines.length > 0
                    ? 'Export AAdvantage Items & Open Portal'
                    : 'Export Schedule & Open AAdvantage Portal'}
                </span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            )}

            {/* Direct Email-to-Nick CTA for ANY Other Brand (Speed Queen, Electrolux, UniMac, ADC, etc.) */}
            {routingSplit.otherBrandLines.length > 0 && (
              <div className="space-y-2">
                {onSubmitOtherBrandsToNick ? (
                  <button
                    type="button"
                    data-testid="email-other-brands-to-nick-btn"
                    onClick={handleSubmitOtherBrands}
                    className={`w-full min-h-[44px] px-4 py-2.5 rounded-lg text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      routingSplit.aadvantageLines.length === 0
                        ? 'bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628]'
                        : 'bg-[#0F172A] hover:bg-[#16233B] border border-sky-400/60 hover:border-sky-300 text-white'
                    }`}
                  >
                    <Mail
                      className={`w-4 h-4 shrink-0 ${
                        routingSplit.aadvantageLines.length === 0 ? 'text-[#0A1628]' : 'text-sky-300'
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      Email {routingSplit.otherBrandsLabel} Schedule to Nick
                    </span>
                  </button>
                ) : null}

                <a
                  href={otherBrandsMailtoHref}
                  data-testid="mailto-other-brands-nick-link"
                  className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-[#07101F] hover:bg-[#0F172A] border border-slate-800 hover:border-slate-600 text-[11px] font-semibold text-slate-300 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                  <span>Or Open Mail App → nick@washbizhub.com</span>
                </a>
              </div>
            )}

            {onSubmitToAAdvantageDesk && routingSplit.aadvantageLines.length > 0 && (
              <button
                type="button"
                data-testid="submit-spec-to-aadvantage-desk-btn"
                onClick={handleSubmitToDesk}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#16233B] border border-[#C8A661]/60 hover:border-[#C8A661] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>Submit AAdvantage Spec Sheet via Desk</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="download-retool-csv-btn"
                disabled={selectedLines.length === 0}
                onClick={handleDownloadCsv}
                className="min-h-[38px] px-3 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>Download CSV</span>
              </button>

              <button
                type="button"
                data-testid="copy-retool-bom-btn"
                disabled={selectedLines.length === 0}
                onClick={() => void copyTextToClipboard(formattedBillOfMaterials, 'copied')}
                className="min-h-[38px] px-3 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                {copiedState === 'copied' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                )}
                <span>{copiedState === 'copied' ? 'Copied BOM' : 'Copy Full Spec Sheet'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
