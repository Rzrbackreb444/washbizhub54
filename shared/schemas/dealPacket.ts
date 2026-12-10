import { z } from 'zod';
import type {
  BovEquipmentAgeBand,
  BovLeaseTermBand,
  BovOwnerInvolvement,
  BovRevenueVerification,
  BovValuationInput,
} from '../../src/engines/bov-valuation-engine';

export const ALLOWED_DEAL_PACKET_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'text/csv',
  'application/csv',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
] as const;

export const MAX_DEAL_PACKET_FILES = 8;
export const MAX_DEAL_PACKET_SINGLE_FILE_BYTES = 14 * 1024 * 1024; // 14 MB per file
export const MAX_DEAL_PACKET_TOTAL_BYTES = 32 * 1024 * 1024; // 32 MB total decoded

export const dealPacketUploadFileSchema = z.object({
  name: z.string().trim().min(1).max(240),
  mimeType: z.string().trim().min(3).max(160),
  sizeBytes: z.number().int().min(1).max(MAX_DEAL_PACKET_SINGLE_FILE_BYTES).optional(),
  base64Data: z.string().min(4).max(22_000_000),
});

export const dealPacketParseRequestSchema = z.object({
  files: z.array(dealPacketUploadFileSchema).min(1).max(MAX_DEAL_PACKET_FILES),
  contextNote: z.string().trim().max(500).optional(),
});

export type DealPacketUploadFile = z.infer<typeof dealPacketUploadFileSchema>;

export type DealDocumentType =
  | 'pnl'
  | 'cim'
  | 'equipment_quote'
  | 'utility_bill'
  | 'lease'
  | 'tax_return'
  | 'card_processor'
  | 'other';

export interface DealPacketProcessedFile {
  name: string;
  mimeType: string;
  sizeBytes: number;
  detectedDocType: DealDocumentType;
  summary: string;
}

export interface DealPacketStoreProfile {
  storeName: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  sqFt: number | null;
  buildYear: number | null;
  fleetAgeYears: number | null;
  washerCount: number | null;
  dryerPockets: number | null;
  totalMachines: number | null;
  highSpeed200GMixPct: number | null;
  equipmentBrand: string;
  leaseMonthlyRent: number | null;
  leaseExpirationDate: string;
  leaseYearsRemaining: number | null;
  leaseType: string;
  ownerHoursPerWeek: number | null;
  cimAskingPrice: number | null;
  cimClaimedGross: number | null;
  cimClaimedNet: number | null;
  cimClaimedEbitda: number | null;
  cimClaimedDepreciationAddBack: number | null;
  /** Extracted IRS return type (Schedule C, Form 1120-S, Form 1065) */
  taxReturnFormType?: string;
  taxReturnYear?: number | null;
  taxReturnGrossAnnual?: number | null;
  taxReturnNetIncome?: number | null;
  /** Extracted laundry card/app processor (Nayax, CCI, SpyderWash, Laundroworks, PayRange) */
  cardProcessorVendor?: string;
  cardProcessorAnnualDeposits?: number | null;
  /** Extracted average monthly municipal water meter usage in CCF (1 CCF = 748.052 gal) */
  monthlyWaterCcf?: number | null;
}

export interface DealPacketMonthlyRow {
  month: string;
  revenue: number;
  payroll: number;
  rent: number;
  water: number;
  electricity: number;
  gas: number;
  repairs: number;
  insurance: number;
  security: number;
  internet: number;
  otherExpenses: number;
  totalExpenses: number;
  netIncome: number;
}

export interface DealPacketAnnualizedTotals {
  revenue: number;
  payroll: number;
  rent: number;
  utilities: number;
  water: number;
  electricity: number;
  gas: number;
  repairs: number;
  insurance: number;
  security: number;
  internet: number;
  otherExpenses: number;
  totalExpenses: number;
  netIncome: number;
  debtServiceExcluded: number;
}

export interface DealPacketMonthlyPnl {
  year: number | null;
  monthsReported: number;
  missingMonths: string[];
  isPartialYear: boolean;
  annualizationFactor: number;
  rows: DealPacketMonthlyRow[];
  reportedTotals: DealPacketAnnualizedTotals;
  annualizedTotals: DealPacketAnnualizedTotals;
}

export interface DealPacketEquipmentItem {
  itemCode: string;
  description: string;
  category: 'washer' | 'dryer' | 'water_heater' | 'payment' | 'ancillary' | 'construction' | 'other';
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export interface DealPacketEquipmentSchedule {
  vendor: string;
  estimateDate: string;
  equipmentSubtotal: number;
  constructionCost: number;
  salesTax: number;
  totalReplacementCost: number;
  items: DealPacketEquipmentItem[];
}

export interface DealPacketDiscrepancy {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category:
    | 'partial_year'
    | 'ebitda_inflation'
    | 'lease_expiry'
    | 'equipment_condition'
    | 'expense_anomaly'
    | 'machine_count'
    | 'replacement_cost'
    | 'tax_tieout'
    | 'other';
  title: string;
  plainEnglishExplanation: string;
  dollarImpactUsd: number | null;
  sourcesCompared: string;
}

export interface DealPacketPlainEnglishMove {
  title: string;
  plainEnglishAction: string;
  estimatedGainUsd: number;
}

export interface DealPacketPlainEnglishVerdict {
  headline: string;
  worthRightNowSummary: string;
  afterFixesSummary: string;
  replacementCostTakeaway: string;
  buyerBankPushback: string[];
  topThreeMoves: DealPacketPlainEnglishMove[];
}

export interface ParsedDealPacket {
  ok: true;
  parsedAtIso: string;
  modelUsed: string;
  filesProcessed: DealPacketProcessedFile[];
  storeProfile: DealPacketStoreProfile;
  monthlyPnl: DealPacketMonthlyPnl;
  equipmentSchedule: DealPacketEquipmentSchedule;
  discrepancies: DealPacketDiscrepancy[];
  plainEnglishVerdict: DealPacketPlainEnglishVerdict;
  bovInputPatch: Partial<BovValuationInput>;
}

const ALL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function safeNum(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : 0;
}

function safeNonNeg(val: unknown): number {
  return Math.max(0, Math.round(safeNum(val) * 100) / 100);
}

function safeOptionalPos(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function normalizeMonthLabel(raw: string): string {
  const clean = raw.trim().toLowerCase();
  const found = ALL_MONTH_NAMES.find(
    (m) => m.toLowerCase() === clean || m.slice(0, 3).toLowerCase() === clean.slice(0, 3)
  );
  return found ?? raw.trim();
}

export function deriveLeaseTermBandFromYears(years: number | null): BovLeaseTermBand | undefined {
  if (years === null || !Number.isFinite(years)) return undefined;
  if (years >= 15) return '15_plus';
  if (years >= 10) return '10_15';
  if (years >= 7) return '7_10';
  return 'under_7';
}

export function deriveEquipmentAgeBandFromYears(years: number | null): BovEquipmentAgeBand | undefined {
  if (years === null || !Number.isFinite(years)) return undefined;
  if (years <= 4) return '0_4';
  if (years <= 9) return '5_9';
  if (years <= 14) return '10_14';
  return '15_plus';
}

export function estimateLeaseYearsFromExpirationString(expirationStr: string, nowDate = new Date()): number | null {
  const trimmed = expirationStr.trim();
  if (!trimmed) return null;
  // Match "April 2026", "Apr 2026", "04/2026", "2026-04-30", etc.
  const parsed = Date.parse(trimmed);
  let targetDate: Date | null = null;
  if (Number.isFinite(parsed)) {
    targetDate = new Date(parsed);
  } else {
    const monthYearMatch = trimmed.match(
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{4})\b/i
    );
    if (monthYearMatch) {
      const candidate = Date.parse(`${monthYearMatch[1]} 1, ${monthYearMatch[2]}`);
      if (Number.isFinite(candidate)) {
        targetDate = new Date(candidate);
      }
    } else {
      const yearOnly = trimmed.match(/\b(20\d{2})\b/);
      if (yearOnly) {
        targetDate = new Date(Number(yearOnly[1]), 5, 1);
      }
    }
  }
  if (!targetDate) return null;
  const diffYears = (targetDate.getTime() - nowDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  return Math.max(0, Number(diffYears.toFixed(1)));
}

/**
 * Deterministic math validation & normalization over raw Gemini structured extraction.
 * Verifies partial-year annualization (e.g., 11-month P&L × 12/11), replacement cost roll-up,
 * and builds a clean `bovInputPatch` to auto-populate the BOV calculator.
 */
export function normalizeParsedDealPacket(raw: {
  modelUsed: string;
  filesMeta: Array<{ name: string; mimeType: string; sizeBytes: number }>;
  extracted: {
    filesProcessed?: Array<{ name?: string; detectedDocType?: string; summary?: string }>;
    storeProfile?: Partial<DealPacketStoreProfile>;
    monthlyPnl?: {
      year?: number | null;
      monthsReported?: number | null;
      debtServiceExcluded?: number | null;
      rows?: Array<Partial<DealPacketMonthlyRow>>;
      reportedTotals?: Partial<DealPacketAnnualizedTotals>;
    };
    equipmentSchedule?: {
      vendor?: string;
      estimateDate?: string;
      equipmentSubtotal?: number | null;
      constructionCost?: number | null;
      salesTax?: number | null;
      totalReplacementCost?: number | null;
      items?: Array<Partial<DealPacketEquipmentItem>>;
    };
    discrepancies?: Array<Partial<DealPacketDiscrepancy>>;
    plainEnglishVerdict?: Partial<DealPacketPlainEnglishVerdict>;
  };
}): ParsedDealPacket {
  const validDocTypes: DealDocumentType[] = [
    'pnl',
    'cim',
    'equipment_quote',
    'utility_bill',
    'lease',
    'tax_return',
    'card_processor',
    'other',
  ];

  const filesProcessed: DealPacketProcessedFile[] = raw.filesMeta.map((meta, idx) => {
    const match =
      raw.extracted.filesProcessed?.find(
        (f) => f.name?.toLowerCase() === meta.name.toLowerCase()
      ) ?? raw.extracted.filesProcessed?.[idx];
    const detected = validDocTypes.includes(match?.detectedDocType as DealDocumentType)
      ? (match?.detectedDocType as DealDocumentType)
      : 'other';
    return {
      name: meta.name,
      mimeType: meta.mimeType,
      sizeBytes: meta.sizeBytes,
      detectedDocType: detected,
      summary: (match?.summary || `Parsed ${meta.name}`).trim().slice(0, 280),
    };
  });

  // 1. Normalize Monthly P&L rows & deterministic annualization
  const rawRows = (raw.extracted.monthlyPnl?.rows ?? [])
    .filter((r) => Boolean(r && (r.month || safeNum(r.revenue) > 0 || safeNum(r.totalExpenses) > 0)))
    .map((r): DealPacketMonthlyRow => {
      const revenue = safeNonNeg(r.revenue);
      const payroll = safeNonNeg(r.payroll);
      const rent = safeNonNeg(r.rent);
      const water = safeNonNeg(r.water);
      const electricity = safeNonNeg(r.electricity);
      const gas = safeNonNeg(r.gas);
      const repairs = safeNonNeg(r.repairs);
      const insurance = safeNonNeg(r.insurance);
      const security = safeNonNeg(r.security);
      const internet = safeNonNeg(r.internet);
      const otherExpenses = safeNonNeg(r.otherExpenses);
      const summedExpenses =
        payroll + rent + water + electricity + gas + repairs + insurance + security + internet + otherExpenses;
      const reportedTotalExp = safeNonNeg(r.totalExpenses);
      const totalExpenses =
        reportedTotalExp > 0 ? reportedTotalExp : Math.round(summedExpenses * 100) / 100;
      const reportedNet = safeNum(r.netIncome);
      const netIncome =
        reportedNet !== 0 || revenue === 0
          ? Math.round(reportedNet * 100) / 100
          : Math.round((revenue - totalExpenses) * 100) / 100;
      return {
        month: normalizeMonthLabel(String(r.month ?? '')),
        revenue,
        payroll,
        rent,
        water,
        electricity,
        gas,
        repairs,
        insurance,
        security,
        internet,
        otherExpenses,
        totalExpenses,
        netIncome,
      };
    })
    .filter((r) => r.revenue > 0 || r.totalExpenses > 0);

  const activeMonthsSet = new Set(rawRows.map((r) => r.month));
  const inferredMonthsCount =
    rawRows.length > 0
      ? Math.min(12, Math.max(1, rawRows.length))
      : Math.min(12, Math.max(0, Math.round(safeNum(raw.extracted.monthlyPnl?.monthsReported))));

  const monthsReported =
    inferredMonthsCount > 0 ? inferredMonthsCount : raw.extracted.storeProfile?.cimClaimedGross ? 12 : 0;

  const missingMonths =
    rawRows.length > 0 && rawRows.length < 12
      ? ALL_MONTH_NAMES.filter((m) => !activeMonthsSet.has(m))
      : [];

  const isPartialYear = monthsReported > 0 && monthsReported < 12;
  const annualizationFactor =
    monthsReported > 0 && monthsReported < 12 ? Number((12 / monthsReported).toFixed(4)) : 1;

  const sumField = (key: keyof DealPacketMonthlyRow): number =>
    Math.round(rawRows.reduce((sum, r) => sum + safeNum(r[key]), 0) * 100) / 100;

  const rep = raw.extracted.monthlyPnl?.reportedTotals;
  const reportedRevenue = rawRows.length > 0 ? sumField('revenue') : safeNonNeg(rep?.revenue);
  const reportedPayroll = rawRows.length > 0 ? sumField('payroll') : safeNonNeg(rep?.payroll);
  const reportedRent = rawRows.length > 0 ? sumField('rent') : safeNonNeg(rep?.rent);
  const reportedWater = rawRows.length > 0 ? sumField('water') : safeNonNeg(rep?.water);
  const reportedElectricity =
    rawRows.length > 0 ? sumField('electricity') : safeNonNeg(rep?.electricity);
  const reportedGas = rawRows.length > 0 ? sumField('gas') : safeNonNeg(rep?.gas);
  const reportedUtilities =
    reportedWater + reportedElectricity + reportedGas > 0
      ? Math.round((reportedWater + reportedElectricity + reportedGas) * 100) / 100
      : safeNonNeg(rep?.utilities);
  const reportedRepairs = rawRows.length > 0 ? sumField('repairs') : safeNonNeg(rep?.repairs);
  const reportedInsurance =
    rawRows.length > 0 ? sumField('insurance') : safeNonNeg(rep?.insurance);
  const reportedSecurity = rawRows.length > 0 ? sumField('security') : safeNonNeg(rep?.security);
  const reportedInternet = rawRows.length > 0 ? sumField('internet') : safeNonNeg(rep?.internet);
  const reportedOther =
    rawRows.length > 0 ? sumField('otherExpenses') : safeNonNeg(rep?.otherExpenses);
  const reportedTotalExpenses =
    rawRows.length > 0
      ? sumField('totalExpenses')
      : safeNonNeg(rep?.totalExpenses) ||
        Math.round(
          (reportedPayroll +
            reportedRent +
            reportedUtilities +
            reportedRepairs +
            reportedInsurance +
            reportedSecurity +
            reportedInternet +
            reportedOther) *
            100
        ) / 100;
  const reportedNet =
    rawRows.length > 0
      ? Math.round((reportedRevenue - reportedTotalExpenses) * 100) / 100
      : safeNum(rep?.netIncome) || Math.round((reportedRevenue - reportedTotalExpenses) * 100) / 100;
  const debtServiceExcluded = safeNonNeg(
    raw.extracted.monthlyPnl?.debtServiceExcluded ?? rep?.debtServiceExcluded
  );

  const reportedTotals: DealPacketAnnualizedTotals = {
    revenue: reportedRevenue,
    payroll: reportedPayroll,
    rent: reportedRent,
    utilities: reportedUtilities,
    water: reportedWater,
    electricity: reportedElectricity,
    gas: reportedGas,
    repairs: reportedRepairs,
    insurance: reportedInsurance,
    security: reportedSecurity,
    internet: reportedInternet,
    otherExpenses: reportedOther,
    totalExpenses: reportedTotalExpenses,
    netIncome: reportedNet,
    debtServiceExcluded,
  };

  const ann = (v: number) =>
    monthsReported > 0 && monthsReported < 12 ? Math.round((v * 12) / monthsReported) : Math.round(v);
  const annualizedTotals: DealPacketAnnualizedTotals = {
    revenue: ann(reportedTotals.revenue),
    payroll: ann(reportedTotals.payroll),
    rent: ann(reportedTotals.rent),
    utilities: ann(reportedTotals.utilities),
    water: ann(reportedTotals.water),
    electricity: ann(reportedTotals.electricity),
    gas: ann(reportedTotals.gas),
    repairs: ann(reportedTotals.repairs),
    insurance: ann(reportedTotals.insurance),
    security: ann(reportedTotals.security),
    internet: ann(reportedTotals.internet),
    otherExpenses: ann(reportedTotals.otherExpenses),
    totalExpenses: ann(reportedTotals.totalExpenses),
    netIncome: ann(reportedTotals.netIncome),
    debtServiceExcluded: Math.round(debtServiceExcluded),
  };

  // 2. Normalize Store Profile
  const sp = raw.extracted.storeProfile ?? {};
  const leaseExpirationDate = String(sp.leaseExpirationDate ?? '').trim();
  const estimatedYearsFromDate = leaseExpirationDate
    ? estimateLeaseYearsFromExpirationString(leaseExpirationDate)
    : null;
  const leaseYearsRemaining =
    safeOptionalPos(sp.leaseYearsRemaining) ?? estimatedYearsFromDate;

  const washerCount = safeOptionalPos(sp.washerCount);
  const dryerPockets = safeOptionalPos(sp.dryerPockets);
  const totalMachines =
    safeOptionalPos(sp.totalMachines) ??
    (washerCount !== null || dryerPockets !== null
      ? Math.round((washerCount ?? 0) + (dryerPockets ?? 0))
      : null);

  const inferredMonthlyRent =
    safeOptionalPos(sp.leaseMonthlyRent) ??
    (annualizedTotals.rent > 0 ? Math.round(annualizedTotals.rent / 12) : null);

  const storeProfile: DealPacketStoreProfile = {
    storeName: String(sp.storeName ?? '').trim() || 'Subject Laundromat',
    address: String(sp.address ?? '').trim(),
    city: String(sp.city ?? '').trim(),
    state: String(sp.state ?? '').trim().toUpperCase().slice(0, 2),
    zipCode: String(sp.zipCode ?? '').trim().slice(0, 10),
    sqFt: safeOptionalPos(sp.sqFt),
    buildYear: safeOptionalPos(sp.buildYear),
    fleetAgeYears: safeOptionalPos(sp.fleetAgeYears),
    washerCount,
    dryerPockets,
    totalMachines,
    highSpeed200GMixPct: safeOptionalPos(sp.highSpeed200GMixPct),
    equipmentBrand: String(sp.equipmentBrand ?? '').trim(),
    leaseMonthlyRent: inferredMonthlyRent,
    leaseExpirationDate,
    leaseYearsRemaining,
    leaseType: String(sp.leaseType ?? '').trim(),
    ownerHoursPerWeek: safeOptionalPos(sp.ownerHoursPerWeek),
    cimAskingPrice: safeOptionalPos(sp.cimAskingPrice),
    cimClaimedGross: safeOptionalPos(sp.cimClaimedGross),
    cimClaimedNet: safeOptionalPos(sp.cimClaimedNet),
    cimClaimedEbitda: safeOptionalPos(sp.cimClaimedEbitda),
    cimClaimedDepreciationAddBack: safeOptionalPos(sp.cimClaimedDepreciationAddBack),
    taxReturnFormType: String(sp.taxReturnFormType ?? '').trim().slice(0, 60),
    taxReturnYear: safeOptionalPos(sp.taxReturnYear),
    taxReturnGrossAnnual: safeOptionalPos(sp.taxReturnGrossAnnual),
    taxReturnNetIncome: safeOptionalPos(sp.taxReturnNetIncome),
    cardProcessorVendor: String(sp.cardProcessorVendor ?? '').trim().slice(0, 80),
    cardProcessorAnnualDeposits: safeOptionalPos(sp.cardProcessorAnnualDeposits),
    monthlyWaterCcf: safeOptionalPos(sp.monthlyWaterCcf),
  };

  // 3. Normalize Equipment Schedule
  const eq = raw.extracted.equipmentSchedule ?? {};
  const validCategories: DealPacketEquipmentItem['category'][] = [
    'washer',
    'dryer',
    'water_heater',
    'payment',
    'ancillary',
    'construction',
    'other',
  ];
  const eqItems: DealPacketEquipmentItem[] = (eq.items ?? [])
    .filter((item) => Boolean(item && String(item.description ?? '').trim()))
    .map((item) => {
      const qty = Math.max(1, Math.round(safeNum(item.quantity) || 1));
      const total = safeNonNeg(item.totalCost);
      const unit = safeNonNeg(item.unitCost) || (qty > 0 ? Math.round((total / qty) * 100) / 100 : 0);
      const cat = validCategories.includes(item.category as DealPacketEquipmentItem['category'])
        ? (item.category as DealPacketEquipmentItem['category'])
        : 'other';
      return {
        itemCode: String(item.itemCode ?? '').trim().slice(0, 60),
        description: String(item.description ?? '').trim().slice(0, 200),
        category: cat,
        quantity: qty,
        unitCost: unit,
        totalCost: total || Math.round(unit * qty * 100) / 100,
      };
    });

  const equipmentSubtotal = safeNonNeg(eq.equipmentSubtotal);
  const constructionCost = safeNonNeg(eq.constructionCost);
  const salesTax = safeNonNeg(eq.salesTax);
  const computedTotal = Math.round((equipmentSubtotal + constructionCost + salesTax) * 100) / 100;
  const totalReplacementCost = safeNonNeg(eq.totalReplacementCost) || computedTotal;

  const equipmentSchedule: DealPacketEquipmentSchedule = {
    vendor: String(eq.vendor ?? '').trim(),
    estimateDate: String(eq.estimateDate ?? '').trim(),
    equipmentSubtotal,
    constructionCost,
    salesTax,
    totalReplacementCost,
    items: eqItems,
  };

  // 4. Discrepancies (combine Gemini findings + deterministic guardrails if missed)
  const validSeverities: DealPacketDiscrepancy['severity'][] = ['critical', 'warning', 'info'];
  const validDiscCats: DealPacketDiscrepancy['category'][] = [
    'partial_year',
    'ebitda_inflation',
    'lease_expiry',
    'equipment_condition',
    'expense_anomaly',
    'machine_count',
    'replacement_cost',
    'tax_tieout',
    'other',
  ];
  const discrepancies: DealPacketDiscrepancy[] = (raw.extracted.discrepancies ?? [])
    .filter((d) => Boolean(d && d.title && d.plainEnglishExplanation))
    .map((d, i) => ({
      id: String(d.id || `disc_${i + 1}`).slice(0, 60),
      severity: validSeverities.includes(d.severity as DealPacketDiscrepancy['severity'])
        ? (d.severity as DealPacketDiscrepancy['severity'])
        : 'warning',
      category: validDiscCats.includes(d.category as DealPacketDiscrepancy['category'])
        ? (d.category as DealPacketDiscrepancy['category'])
        : 'other',
      title: String(d.title ?? '').trim().slice(0, 140),
      plainEnglishExplanation: String(d.plainEnglishExplanation ?? '').trim().slice(0, 480),
      dollarImpactUsd:
        d.dollarImpactUsd !== null && d.dollarImpactUsd !== undefined && Number.isFinite(Number(d.dollarImpactUsd))
          ? Math.round(Number(d.dollarImpactUsd))
          : null,
      sourcesCompared: String(d.sourcesCompared ?? 'Deal Packet Audit').trim().slice(0, 120),
    }));

  // Deterministic guardrail: ensure partial-year P&L is always surfaced clearly
  if (
    isPartialYear &&
    reportedTotals.revenue > 0 &&
    !discrepancies.some((d) => d.category === 'partial_year')
  ) {
    discrepancies.unshift({
      id: 'disc_partial_year_auto',
      severity: 'warning',
      category: 'partial_year',
      title: `Partial-Year P&L Detected (${monthsReported} of 12 Months Reported)`,
      plainEnglishExplanation: `The P&L only reports ${monthsReported} months (${missingMonths.join(', ')} blank). We automatically annualized revenue from $${Math.round(reportedTotals.revenue).toLocaleString()} to $${annualizedTotals.revenue.toLocaleString()} and net cash flow from $${Math.round(reportedTotals.netIncome).toLocaleString()} to $${annualizedTotals.netIncome.toLocaleString()} so your valuation reflects a full 12-month run-rate.`,
      dollarImpactUsd: Math.round(annualizedTotals.netIncome - reportedTotals.netIncome),
      sourcesCompared: 'Monthly P&L',
    });
  }

  // Deterministic guardrail: flag suspiciously low repairs (<2% of revenue)
  if (
    annualizedTotals.revenue > 0 &&
    annualizedTotals.repairs > 0 &&
    annualizedTotals.repairs / annualizedTotals.revenue < 0.02 &&
    !discrepancies.some((d) => d.category === 'expense_anomaly' && /repair|maint/i.test(d.title + d.plainEnglishExplanation))
  ) {
    const reserve6Pct = Math.round(annualizedTotals.revenue * 0.06);
    discrepancies.push({
      id: 'disc_low_repairs_auto',
      severity: 'warning',
      category: 'expense_anomaly',
      title: `Unusually Low Repairs Logged ($${annualizedTotals.repairs.toLocaleString()}/yr vs. 6% Reserve)`,
      plainEnglishExplanation: `Logged repairs are under 2% of revenue. SBA lenders and experienced laundromat buyers automatically deduct a 6% maintenance reserve (~$${reserve6Pct.toLocaleString()}/yr) so cash flow isn't overstated.`,
      dollarImpactUsd: -(reserve6Pct - annualizedTotals.repairs),
      sourcesCompared: 'Monthly P&L vs. Laundromat Doctrine',
    });
  }

  // Deterministic guardrail: IRS Tax Return (Schedule C / 1120-S / 1065) vs Claimed P&L Gross Tie-Out
  const claimedGrossForTieOut =
    annualizedTotals.revenue > 0
      ? annualizedTotals.revenue
      : storeProfile.cimClaimedGross ?? 0;
  if (
    storeProfile.taxReturnGrossAnnual &&
    storeProfile.taxReturnGrossAnnual > 0 &&
    claimedGrossForTieOut > 0
  ) {
    const taxGapUsd = Math.round(claimedGrossForTieOut - storeProfile.taxReturnGrossAnnual);
    const taxGapPct = Math.abs((taxGapUsd / storeProfile.taxReturnGrossAnnual) * 100);
    if (taxGapPct > 10 && !discrepancies.some((d) => d.category === 'tax_tieout')) {
      discrepancies.unshift({
        id: 'disc_tax_return_tieout_auto',
        severity: taxGapPct > 18 ? 'critical' : 'warning',
        category: 'tax_tieout',
        title: `${storeProfile.taxReturnFormType || 'Tax Return'} Gross ($${Math.round(storeProfile.taxReturnGrossAnnual).toLocaleString()}) Differs ${taxGapPct.toFixed(1)}% From P&L`,
        plainEnglishExplanation: `SBA 7(a) lenders underwrite strictly to IRS transcripts (4506-C). Because claimed P&L revenue differs by $${Math.abs(taxGapUsd).toLocaleString()} (${taxGapPct.toFixed(1)}%) from the tax return, expect bank underwriting to anchor on the filed tax-return revenue unless reconciled with card-processor deposits.`,
        dollarImpactUsd: -Math.abs(taxGapUsd),
        sourcesCompared: `${storeProfile.taxReturnFormType || 'IRS Tax Return'} vs. Monthly P&L`,
      });
    }
  }

  // 5. Build clean BovValuationInput patch
  const fullAddress = [
    storeProfile.address,
    storeProfile.city && !storeProfile.address.toLowerCase().includes(storeProfile.city.toLowerCase())
      ? storeProfile.city
      : '',
    storeProfile.state && !storeProfile.address.toUpperCase().includes(storeProfile.state)
      ? storeProfile.state
      : '',
    storeProfile.zipCode && !storeProfile.address.includes(storeProfile.zipCode)
      ? storeProfile.zipCode
      : '',
  ]
    .filter(Boolean)
    .join(', ');

  const effectiveGross =
    annualizedTotals.revenue > 0
      ? annualizedTotals.revenue
      : storeProfile.cimClaimedGross
        ? Math.round(storeProfile.cimClaimedGross)
        : undefined;

  const effectiveSde =
    annualizedTotals.netIncome > 0
      ? annualizedTotals.netIncome
      : storeProfile.cimClaimedNet
        ? Math.round(storeProfile.cimClaimedNet)
        : undefined;

  const effectiveAnnualRent =
    annualizedTotals.rent > 0
      ? annualizedTotals.rent
      : storeProfile.leaseMonthlyRent
        ? Math.round(storeProfile.leaseMonthlyRent * 12)
        : undefined;

  const leaseBand = deriveLeaseTermBandFromYears(storeProfile.leaseYearsRemaining);
  const ageBand = deriveEquipmentAgeBandFromYears(storeProfile.fleetAgeYears);

  const ownerHours =
    storeProfile.ownerHoursPerWeek !== null ? Math.round(storeProfile.ownerHoursPerWeek) : undefined;
  const ownerInvolvement: BovOwnerInvolvement | undefined =
    ownerHours !== undefined
      ? ownerHours < 5
        ? 'true_absentee'
        : ownerHours <= 18
          ? 'semi_absentee'
          : 'owner_operator'
      : undefined;

  const hasUtilityBreakdown = annualizedTotals.utilities > 0;
  const taxReconciles =
    Boolean(
      storeProfile.taxReturnGrossAnnual &&
        effectiveGross &&
        Math.abs((effectiveGross - storeProfile.taxReturnGrossAnnual) / storeProfile.taxReturnGrossAnnual) <= 0.08
    );
  const cardDepositsProveMajority =
    Boolean(
      storeProfile.cardProcessorAnnualDeposits &&
        effectiveGross &&
        storeProfile.cardProcessorAnnualDeposits / effectiveGross >= 0.65
    );
  const revenueVerification: BovRevenueVerification | undefined =
    taxReconciles || cardDepositsProveMajority || Boolean(storeProfile.monthlyWaterCcf && hasUtilityBreakdown)
      ? 'utility_card_verified'
      : hasUtilityBreakdown
        ? 'hybrid_partial'
        : undefined;

  const bovInputPatch: Partial<BovValuationInput> = {
    ...(fullAddress ? { locationQuery: fullAddress } : {}),
    ...(effectiveGross !== undefined ? { annualGrossRevenue: effectiveGross } : {}),
    ...(effectiveSde !== undefined ? { sellerReportedSde: effectiveSde } : {}),
    ...(effectiveAnnualRent !== undefined ? { annualRent: effectiveAnnualRent } : {}),
    ...(annualizedTotals.utilities > 0 ? { annualUtilities: annualizedTotals.utilities } : {}),
    ...(annualizedTotals.payroll > 0 ? { attendantPayrollAnnual: annualizedTotals.payroll } : {}),
    ...(leaseBand ? { leaseTermBand: leaseBand } : {}),
    ...(ageBand ? { equipmentAgeBand: ageBand } : {}),
    ...(storeProfile.highSpeed200GMixPct !== null
      ? { highSpeed200GMixPct: Math.min(100, Math.max(0, Math.round(storeProfile.highSpeed200GMixPct))) }
      : {}),
    ...(storeProfile.totalMachines !== null && storeProfile.totalMachines >= 10
      ? { totalMachines: Math.min(300, Math.round(storeProfile.totalMachines)) }
      : {}),
    ...(ownerHours !== undefined ? { ownerWeeklyHours: ownerHours } : {}),
    ...(ownerInvolvement ? { ownerInvolvement } : {}),
    ...(revenueVerification ? { revenueVerification } : {}),
    ...(storeProfile.monthlyWaterCcf && storeProfile.monthlyWaterCcf > 0
      ? { monthlyWaterCcf: storeProfile.monthlyWaterCcf }
      : {}),
    ...(storeProfile.taxReturnGrossAnnual && storeProfile.taxReturnGrossAnnual > 0
      ? { taxReturnGrossAnnual: Math.round(storeProfile.taxReturnGrossAnnual) }
      : {}),
    ...(storeProfile.cardProcessorAnnualDeposits && storeProfile.cardProcessorAnnualDeposits > 0
      ? { cardProcessorAnnualDeposits: Math.round(storeProfile.cardProcessorAnnualDeposits) }
      : {}),
  };

  // 6. Plain-English Verdict
  const pv = raw.extracted.plainEnglishVerdict ?? {};
  const plainEnglishVerdict: DealPacketPlainEnglishVerdict = {
    headline:
      String(pv.headline ?? '').trim() ||
      `Deal Packet Audited (${filesProcessed.length} document${filesProcessed.length === 1 ? '' : 's'} cross-checked)`,
    worthRightNowSummary:
      String(pv.worthRightNowSummary ?? '').trim() ||
      'Your store numbers have been extracted and loaded into the BOV equation below—showing what a qualified buyer or SBA lender will realistically pay today.',
    afterFixesSummary:
      String(pv.afterFixesSummary ?? '').trim() ||
      'Fixing lease length, verifying utility bills, and tuning vend prices unlocks SBA 7(a) buyers and adds substantial exit equity before listing.',
    replacementCostTakeaway:
      String(pv.replacementCostTakeaway ?? '').trim() ||
      (totalReplacementCost > 0
        ? `Building this exact store new today would cost roughly $${Math.round(totalReplacementCost).toLocaleString()}—giving a buyer a strong replacement-cost cushion once lease and cash flow are verified.`
        : ''),
    buyerBankPushback: (pv.buyerBankPushback ?? [])
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 6),
    topThreeMoves: (pv.topThreeMoves ?? [])
      .filter((m) => Boolean(m && m.title && m.plainEnglishAction))
      .map((m) => ({
        title: String(m.title).trim().slice(0, 120),
        plainEnglishAction: String(m.plainEnglishAction).trim().slice(0, 320),
        estimatedGainUsd: Math.max(0, Math.round(safeNum(m.estimatedGainUsd))),
      }))
      .slice(0, 3),
  };

  return {
    ok: true,
    parsedAtIso: new Date().toISOString(),
    modelUsed: raw.modelUsed,
    filesProcessed,
    storeProfile,
    monthlyPnl: {
      year: raw.extracted.monthlyPnl?.year ?? null,
      monthsReported,
      missingMonths,
      isPartialYear,
      annualizationFactor,
      rows: rawRows,
      reportedTotals,
      annualizedTotals,
    },
    equipmentSchedule,
    discrepancies,
    plainEnglishVerdict,
    bovInputPatch,
  };
}
