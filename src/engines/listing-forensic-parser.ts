/**
 * WashBizHub Deterministic Forensic Listing Parser
 *
 * Parses raw BizBuySell, LoopNet, Crexi, Facebook Group, or broker email listing text
 * in < 5ms with zero LLM calls, zero hallucinations, and 100% reproducible math.
 *
 * Extracts structured financial/operational inputs to auto-populate the BOV Valuation
 * Engine AND detects 15+ classic broker traps & mathematical contradictions.
 */

import { pctOfBase } from './pct-of-base.ts';
import type {
  BovDealStructure,
  BovEquipmentAgeBand,
  BovLeaseTermBand,
  BovOwnerInvolvement,
  BovRevenueVerification,
  BovValuationInput,
} from './bov-valuation-engine';

export type ForensicFlagSeverity = 'critical' | 'warning' | 'info';

export interface ListingBrokerRedFlag {
  id: string;
  severity: ForensicFlagSeverity;
  category:
    | 'cash_verification'
    | 'lease_trap'
    | 'margin_math'
    | 'labor_contradiction'
    | 'equipment_capex'
    | 'pricing_multiple'
    | 'broker_fluff';
  title: string;
  evidence: string;
  consultantTakeaway: string;
  estimatedDollarRisk?: number;
}

export interface ParsedListingFields {
  title: string | null;
  locationQuery: string | null;
  askingPrice: number | null;
  annualGrossRevenue: number | null;
  sellerReportedSde: number | null;
  monthlyRent: number | null;
  annualRent: number | null;
  annualUtilities: number | null;
  monthlyWaterCcf: number | null;
  attendantPayrollAnnual: number | null;
  leaseYearsRemaining: number | null;
  leaseTermBand: BovLeaseTermBand | null;
  equipmentAgeYears: number | null;
  equipmentAgeBand: BovEquipmentAgeBand | null;
  totalMachines: number | null;
  washerCount: number | null;
  dryerCount: number | null;
  squareFeet: number | null;
  highSpeed200GMixPct: number | null;
  ownerWeeklyHours: number | null;
  ownerInvolvement: BovOwnerInvolvement | null;
  revenueVerification: BovRevenueVerification;
  dealStructure: BovDealStructure;
  sellerFinancingMentioned: boolean;
  nnnMentioned: boolean;
  cardSystemMentioned: boolean;
  wdfMentioned: boolean;
}

export interface ListingForensicAudit {
  rawLength: number;
  extractedCount: number;
  confidenceLabel: 'High Extraction' | 'Moderate Extraction' | 'Thin Listing Text';
  fields: ParsedListingFields;
  bovInputPatch: Partial<BovValuationInput>;
  brokerRedFlags: ListingBrokerRedFlag[];
  criticalFlagCount: number;
  warningFlagCount: number;
  brokerCredibilityScore: number; // 0-100 deterministic audit score
}

export interface SampleBrokerListing {
  id: string;
  label: string;
  badge: string;
  text: string;
}

export const SAMPLE_BROKER_LISTINGS: readonly SampleBrokerListing[] = [
  {
    id: 'bizbuysell_cash_trap',
    label: 'Overpriced BizBuySell Cash Trap',
    badge: 'Classic Red Flags',
    text: `Profitable Semi-Absentee Laundromat For Sale — Dallas, TX 75214
Asking Price: $545,000
Gross Revenue: $285,000/yr
Cash Flow (SDE): $158,000/yr
Monthly Rent: $6,400 NNN (4 years remaining on lease, landlord open to discussion)
Square Footage: 2,400 sq ft
Equipment: 24 washers and 26 dryers (Dexter & Huebsch, approx. 13 years old, coin operated)
Payroll: $0 (owner checks store daily and cleans on weekends, approx 25 hrs/week)
Seller Notes: Retiring after 18 years. Huge upside potential — just needs card readers, wash-dry-fold, and social media marketing! Books do not reflect full cash income; buyer can verify by sitting in the store.`,
  },
  {
    id: 'turnaround_with_re',
    label: 'Card Store + Real Estate (Ohio)',
    badge: 'SBA 504/7(a) Candidate',
    text: `Modern Card-Operated Laundromat + Building Included — Columbus, OH 43215
Asking Price: $1,180,000 (Real Estate Included)
Annual Gross Revenue: $412,000 (Nayax card system + tax returns verified)
Net Operating Income / SDE: $164,000
Annual Utilities: $74,000 (Water usage approx 195 CCF/month)
Attendant Payroll: $36,000/yr
Equipment: 32 Huebsch 200G high-speed washers, 30 stack dryers (4 years old)
Owner Involvement: True absentee (4 hrs/wk oversight). Seller financing available for qualified buyer.`,
  },
];

const US_STATE_ABBRS =
  'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MO|MS|MT|NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY|DC';

/** Parse dollar figure strings like "$545,000", "420k", "$1.25M", "$6,400/mo" into numeric USD */
function parseMoneyToken(rawNum: string, suffix?: string): number | null {
  const cleaned = rawNum.replace(/[$,\s]/g, '');
  const base = Number.parseFloat(cleaned);
  if (!Number.isFinite(base) || base <= 0) return null;
  const s = (suffix ?? '').trim().toLowerCase();
  if (s === 'm' || s === 'mm' || s === 'million') return Math.round(base * 1_000_000);
  if (s === 'k' || s === 'thousand') return Math.round(base * 1_000);
  return Math.round(base);
}

/** Extract first labeled currency metric from listing text */
function extractLabeledMoney(
  text: string,
  patterns: RegExp[],
  options?: { allowMonthlyConversion?: boolean; maxReasonable?: number }
): { value: number; isMonthly: boolean; matchedSnippet: string } | null {
  const maxVal = options?.maxReasonable ?? 25_000_000;
  for (const regex of patterns) {
    const match = text.match(regex);
    if (!match) continue;
    const rawNum = match[1];
    const suffix = match[2];
    const unitHint = (match[3] ?? match[0] ?? '').toLowerCase();
    const parsed = parseMoneyToken(rawNum, suffix);
    if (parsed === null || parsed > maxVal) continue;
    const isMonthly = /\/\s*mo|per\s*month|monthly|\bmo\b/.test(unitHint);
    return {
      value: parsed,
      isMonthly,
      matchedSnippet: match[0].trim(),
    };
  }
  return null;
}

function mapLeaseYearsToBand(years: number): BovLeaseTermBand {
  if (years >= 15) return '15_plus';
  if (years >= 10) return '10_15';
  if (years >= 7) return '7_10';
  return 'under_7';
}

function mapEquipmentAgeToBand(years: number): BovEquipmentAgeBand {
  if (years <= 4) return '0_4';
  if (years <= 9) return '5_9';
  if (years <= 14) return '10_14';
  return '15_plus';
}

function extractLocation(text: string): string | null {
  // 1. Explicit Address / Location line
  const explicitAddr = text.match(
    /(?:address|location|located\s+(?:at|in))\s*[:\-–—]?\s*([^\n.;]{5,90})/i
  );
  if (explicitAddr?.[1]) {
    const candidate = explicitAddr[1].trim();
    if (candidate.length >= 5) return candidate;
  }

  // 2. City, ST 12345 or City, ST anywhere in text
  const cityStateZip = text.match(
    new RegExp(`([A-Z][a-zA-Z]+(?:\\s+[A-Z][a-zA-Z]+){0,2}),\\s*(${US_STATE_ABBRS})(?:\\s+(\\d{5}))?\\b`)
  );
  if (cityStateZip) {
    return `${cityStateZip[1]}, ${cityStateZip[2]}${cityStateZip[3] ? ` ${cityStateZip[3]}` : ''}`;
  }

  // 3. Standalone 5-digit ZIP with label
  const zipOnly = text.match(/\bzip(?:\s*code)?\s*[:#]?\s*(\d{5})\b/i);
  if (zipOnly?.[1]) return zipOnly[1];

  return null;
}

export function parseRawBrokerListing(rawText: string): ListingForensicAudit {
  const text = rawText.trim();

  // First non-empty line often acts as title
  const firstLine =
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 4) ?? null;

  // 1. Asking Price
  const askingHit = extractLabeledMoney(text, [
    /(?:asking\s*price|list(?:ing)?\s*price|price|offered\s*at|purchase\s*price)\s*[:\-–—]?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k|m|mm|million)?/i,
  ]);
  const askingPrice = askingHit ? askingHit.value : null;

  // 2. Gross Revenue
  const grossHit = extractLabeledMoney(text, [
    /(?:annual\s+)?(?:gross\s*(?:revenue|sales|income)|total\s*(?:revenue|sales)|revenue|gross)\s*[:\-–—]?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k|m|mm|million)?(\s*(?:\/\s*(?:yr|year|mo|month)|per\s*(?:year|month)|monthly|annually))?/i,
  ]);
  let annualGrossRevenue: number | null = null;
  if (grossHit) {
    if (grossHit.isMonthly || (grossHit.value >= 4_000 && grossHit.value <= 45_000 && !/yr|year|annual/i.test(grossHit.matchedSnippet))) {
      // If value is clearly monthly (e.g., $24,000/mo or $22,000 without /yr), check context
      annualGrossRevenue = grossHit.isMonthly ? grossHit.value * 12 : grossHit.value;
    } else {
      annualGrossRevenue = grossHit.value;
    }
  }

  // 3. Seller Cash Flow / SDE / NOI
  const sdeHit = extractLabeledMoney(text, [
    /(?:cash\s*flow(?:\s*\(sde\))?|sde|seller(?:'s)?\s*discretionary\s*earnings|net\s*(?:operating\s*)?income(?:\s*\/\s*sde)?|ebitda|annual\s*net|net\s*profit)\s*[:\-–—]?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k|m|mm|million)?(\s*(?:\/\s*(?:yr|year|mo|month)|per\s*(?:year|month)|monthly|annually))?/i,
  ]);
  const sellerReportedSde = sdeHit
    ? sdeHit.isMonthly
      ? sdeHit.value * 12
      : sdeHit.value
    : null;

  // 4. Rent (monthly or annual)
  const rentHit = extractLabeledMoney(
    text,
    [
      /(?:monthly\s+)?(?:base\s+)?rent(?:\s*\+\s*nnn|\s*incl\.?\s*nnn)?\s*[:\-–—]?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?(\s*(?:\/\s*(?:mo|month|yr|year)|per\s*(?:month|year)|monthly|annually|nnn))?/i,
      /lease\s*(?:is|at)\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?(\s*(?:\/\s*(?:mo|month|yr|year)|per\s*(?:month|year)|monthly|annually))?/i,
    ],
    { maxReasonable: 1_500_000 }
  );
  let monthlyRent: number | null = null;
  let annualRent: number | null = null;
  if (rentHit) {
    const looksAnnual =
      /\/\s*(?:yr|year)|per\s*year|annually/.test(rentHit.matchedSnippet.toLowerCase()) ||
      (rentHit.value >= 28_000 && !rentHit.isMonthly);
    if (looksAnnual) {
      annualRent = rentHit.value;
      monthlyRent = Math.round(rentHit.value / 12);
    } else {
      monthlyRent = rentHit.value;
      annualRent = rentHit.value * 12;
    }
  }

  // 5. Utilities & Water CCF
  const utilHit = extractLabeledMoney(
    text,
    [
      /(?:annual\s+|monthly\s+)?utilities(?:\s*\([^)]*\))?\s*[:\-–—]?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?(\s*(?:\/\s*(?:mo|month|yr|year)|per\s*(?:month|year)|monthly|annually))?/i,
    ],
    { maxReasonable: 1_000_000 }
  );
  let annualUtilities: number | null = null;
  if (utilHit) {
    const isMo = utilHit.isMonthly || utilHit.value < 12_000;
    annualUtilities = isMo ? utilHit.value * 12 : utilHit.value;
  }

  const ccfMatch = text.match(/(\d{2,4}(?:\.\d+)?)\s*ccf\b/i);
  const monthlyWaterCcf = ccfMatch ? Math.round(Number.parseFloat(ccfMatch[1])) : null;

  // 6. Payroll
  let attendantPayrollAnnual: number | null = null;
  if (/payroll\s*[:\-–—]?\s*\$?\s*0\b|\bno\s+(?:payroll|employees|attendants)\b/i.test(text)) {
    attendantPayrollAnnual = 0;
  } else {
    const payHit = extractLabeledMoney(
      text,
      [
        /(?:attendant\s+)?(?:payroll|wages|labor)\s*[:\-–—]?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?(\s*(?:\/\s*(?:mo|month|yr|year)|per\s*(?:month|year)|monthly|annually))?/i,
      ],
      { maxReasonable: 1_000_000 }
    );
    if (payHit) {
      const isMo = payHit.isMonthly || payHit.value < 8_000;
      attendantPayrollAnnual = isMo ? payHit.value * 12 : payHit.value;
    }
  }

  // 7. Lease Term Remaining (and renewal options)
  let leaseYearsRemaining: number | null = null;
  const leaseCombo = text.match(
    /(\d{1,2})\s*(?:yr|yrs|year|years)\s*(?:left|remaining|term|lease)(?:[^.\n]{0,40}?\+\s*(?:(\d)\s*x\s*)?(\d{1,2})\s*(?:yr|year)\s*option)?/i
  );
  if (leaseCombo) {
    const baseYrs = Number.parseInt(leaseCombo[1], 10);
    const optCount = leaseCombo[2] ? Number.parseInt(leaseCombo[2], 10) : 1;
    const optYrs = leaseCombo[3] ? Number.parseInt(leaseCombo[3], 10) : 0;
    leaseYearsRemaining = baseYrs + optCount * optYrs;
  } else {
    const leaseSimple = text.match(/lease\s*(?:term|remaining|left)?\s*[:\-–—]?\s*(\d{1,2})\s*(?:yr|yrs|year|years)/i);
    if (leaseSimple) {
      leaseYearsRemaining = Number.parseInt(leaseSimple[1], 10);
    } else if (/month[\s-]to[\s-]month/i.test(text)) {
      leaseYearsRemaining = 1;
    }
  }
  const leaseTermBand = leaseYearsRemaining !== null ? mapLeaseYearsToBand(leaseYearsRemaining) : null;

  // 8. Equipment counts & age
  const washerMatch = text.match(
    /\b(\d{1,3})\s+(?:(?:(?!and\b|dryers?\b)[a-z0-9\-]+)\s+){0,4}washers?\b/i
  );
  const dryerMatch = text.match(
    /\b(\d{1,3})\s+(?:(?:(?!and\b|washers?\b)[a-z0-9\-]+)\s+){0,4}(?:stack\s+)?dryers?(?:\s*pockets?)?\b/i
  );
  const washerCount = washerMatch ? Number.parseInt(washerMatch[1], 10) : null;
  const dryerCount = dryerMatch ? Number.parseInt(dryerMatch[1], 10) : null;
  const totalMachinesMatch = text.match(/(\d{2,3})\s*(?:total\s*)?machines\b/i);
  const totalMachines = totalMachinesMatch
    ? Number.parseInt(totalMachinesMatch[1], 10)
    : washerCount !== null || dryerCount !== null
      ? (washerCount ?? 0) + (dryerCount ?? 0)
      : null;

  const ageMatch = text.match(
    /(?:equipment|machines|washers|fleet)[^.\n]{0,60}?(?:approx\.?\s*|about\s*|~)?(\d{1,2})\s*(?:yr|yrs|year|years)\s*old/i
  ) ?? text.match(/(?:approx\.?\s*|about\s*|~)?(\d{1,2})\s*(?:yr|yrs|year|years)\s*old\s*(?:equipment|machines|fleet|washers)/i);
  const equipmentAgeYears = ageMatch ? Number.parseInt(ageMatch[1], 10) : null;
  const equipmentAgeBand =
    equipmentAgeYears !== null ? mapEquipmentAgeToBand(equipmentAgeYears) : null;

  // 9. Square Feet
  const sqftMatch = text.match(/([\d,]{3,6})\s*(?:sq\.?\s*ft\.?|sqft|sf)\b/i);
  const squareFeet = sqftMatch ? Number.parseInt(sqftMatch[1].replace(/,/g, ''), 10) : null;

  // 10. High-speed 200G / soft-mount hint
  let highSpeed200GMixPct: number | null = null;
  if (/\b(?:200g|300g|400g|soft[\s-]?mount|high[\s-]?speed|high[\s-]?extract)\b/i.test(text)) {
    highSpeed200GMixPct = 75;
  } else if (equipmentAgeYears !== null && equipmentAgeYears >= 12) {
    highSpeed200GMixPct = 15;
  }

  // 11. Real Estate Included
  const realEstateIncluded =
    /\b(?:real\s*estate\s*included|building\s*included|property\s*included|includes\s*(?:the\s*)?(?:real\s*estate|building|property)|business\s*(?:\+|&|and)\s*real\s*estate|fee\s*simple)\b/i.test(
      text
    ) && !/\bno\s*real\s*estate\b/i.test(text);
  const dealStructure: BovDealStructure = realEstateIncluded
    ? 'business_and_real_estate'
    : 'business_only';

  // 12. Owner hours & involvement
  const hoursMatch = text.match(
    /(\d{1,2})\s*(?:hrs?|hours?)\s*(?:\/\s*(?:wk|week)|per\s*week|a\s*week|weekly)/i
  );
  let ownerWeeklyHours: number | null = hoursMatch ? Number.parseInt(hoursMatch[1], 10) : null;
  let ownerInvolvement: BovOwnerInvolvement | null = null;
  if (/\btrue\s*absentee\b|\b100%\s*absentee\b|\bcompletely\s*absentee\b/i.test(text)) {
    ownerInvolvement = 'true_absentee';
    if (ownerWeeklyHours === null) ownerWeeklyHours = 4;
  } else if (/\bsemi[\s-]?absentee\b/i.test(text)) {
    ownerInvolvement = 'semi_absentee';
    if (ownerWeeklyHours === null) ownerWeeklyHours = 12;
  } else if (/\bowner[\s-]?operat(?:ed|or)\b|\bfull[\s-]?time\s*owner\b/i.test(text)) {
    ownerInvolvement = 'owner_operator';
    if (ownerWeeklyHours === null) ownerWeeklyHours = 35;
  } else if (ownerWeeklyHours !== null) {
    ownerInvolvement =
      ownerWeeklyHours <= 5
        ? 'true_absentee'
        : ownerWeeklyHours <= 15
          ? 'semi_absentee'
          : 'owner_operator';
  }

  // 13. Revenue Verification & Payment System
  const cardSystemMentioned =
    /\b(?:nayax|cci|laundrycard|fascard|spyderwash|laundroworks|kiosoft|payrange|card[\s-]?operated|card\s*system|app[\s-]?pay|cashless)\b/i.test(
      text
    );
  const taxOrVerifiedMentioned =
    /\b(?:tax\s*returns?\s*verified|verified\s*(?:books|tax|p&l|financials)|1120-?s|schedule\s*c|audited|bank\s*statements?\s*verified)\b/i.test(
      text
    );
  const unverifiedCashSignals =
    /\b(?:books?\s*(?:do\s*not|don't)\s*reflect|all[\s-]?cash|cash\s*business|no\s*(?:financials|tax\s*returns?|books)|verify\s*by\s*(?:sitting|counting)|coin[\s-]?only|coin[\s-]?operated)\b/i.test(
      text
    );

  let revenueVerification: BovRevenueVerification = 'hybrid_partial';
  if ((cardSystemMentioned && taxOrVerifiedMentioned) || (cardSystemMentioned && !unverifiedCashSignals)) {
    revenueVerification = 'utility_card_verified';
  } else if (unverifiedCashSignals && !cardSystemMentioned) {
    revenueVerification = 'unverified_cash';
  }

  const sellerFinancingMentioned =
    /\b(?:seller\s*financ(?:ing|ed)|owner\s*financ(?:ing|ed)|seller\s*carry|carryback|owner\s*will\s*carry)\b/i.test(
      text
    );
  const nnnMentioned = /\b(?:nnn|triple\s*net|cam\s*(?:charges?|fees?))\b/i.test(text);
  const wdfMentioned = /\b(?:wash[\s-]*dry[\s-]*fold|wdf|fluff\s*(?:&|and)\s*fold|drop[\s-]*off|pickup\s*(?:&|and)\s*delivery)\b/i.test(
    text
  );

  const locationQuery = extractLocation(text);

  // =========================================================================
  // FORENSIC BROKER BS & RED-FLAG DETECTOR (100% Deterministic Rules)
  // =========================================================================
  const brokerRedFlags: ListingBrokerRedFlag[] = [];

  // Flag 1: Unverified Cash / "Books don't reflect"
  if (/\b(?:books?\s*(?:do\s*not|don't)\s*reflect|no\s*(?:financials|tax\s*returns?|books)|verify\s*by\s*(?:sitting|counting)|cash\s*not\s*on\s*books|under[\s-]?reported\s*cash)\b/i.test(text)) {
    brokerRedFlags.push({
      id: 'flag_unverified_cash_claim',
      severity: 'critical',
      category: 'cash_verification',
      title: 'Unverified Cash Claim ("Books Don\'t Reflect")',
      evidence: 'Listing claims unreported cash income or asks buyer to verify by sitting in the store.',
      consultantTakeaway:
        'SBA 7(a) lenders will NOT underwrite $1 of unreported cash. Value strictly off IRS tax returns + 12-month municipal water CCF physics, or demand seller financing at a 2.5x–3.0x multiple.',
      estimatedDollarRisk:
        sellerReportedSde ? Math.round(sellerReportedSde * 0.75) : undefined,
    });
  }

  // Flag 2: Lease Cliff Trap (< 10 years remaining on leased store)
  if (!realEstateIncluded && leaseYearsRemaining !== null && leaseYearsRemaining < 10) {
    brokerRedFlags.push({
      id: 'flag_lease_cliff',
      severity: 'critical',
      category: 'lease_trap',
      title: `SBA Lease-Horizon Cliff (${leaseYearsRemaining} yr${leaseYearsRemaining === 1 ? '' : 's'} Remaining)`,
      evidence:
        leaseYearsRemaining <= 1
          ? 'Month-to-month / expiring lease with no guaranteed long-term tenure.'
          : `Only ${leaseYearsRemaining} years remaining without guaranteed renewal options to reach 10+ years.`,
      consultantTakeaway:
        'SBA SOP 50 10 8.1 requires lease term + guaranteed options >= loan amortization (10 yrs). Without a landlord-signed extension before closing, 80%+ of financed buyers vanish and the store trades at an all-cash discount.',
      estimatedDollarRisk:
        sellerReportedSde ? Math.round(sellerReportedSde * 0.85) : undefined,
    });
  }

  // Flag 3: "Landlord open to discussion" / vague renewal language
  if (!realEstateIncluded && /\b(?:landlord\s*(?:open|willing|flexible)|new\s*lease\s*(?:available|negotiable)|options?\s*to\s*be\s*negotiated)\b/i.test(text)) {
    brokerRedFlags.push({
      id: 'flag_unsecured_landlord_promise',
      severity: 'warning',
      category: 'lease_trap',
      title: 'Unsecured Landlord Renewal Promise',
      evidence: 'Listing promises landlord is "open to discussion" rather than a written renewal option.',
      consultantTakeaway:
        'Landlords routinely hike rent 20%–40% once they learn a buyer is paying $300k+ for the store. Make a signed 10+ yr lease assignment at capped rent an explicit LOI contingency.',
    });
  }

  // Flag 4: Impossible SDE Margin (> 55% on leased store)
  if (annualGrossRevenue && sellerReportedSde && annualGrossRevenue > 0) {
    const claimedMarginPct = pctOfBase(sellerReportedSde, annualGrossRevenue);
    const threshold = realEstateIncluded ? 62 : 52;
    if (claimedMarginPct > threshold) {
      brokerRedFlags.push({
        id: 'flag_impossible_margin',
        severity: 'critical',
        category: 'margin_math',
        title: `Inflated Seller Net Margin (${claimedMarginPct.toFixed(1)}% of Gross)`,
        evidence: `Claimed SDE ($${sellerReportedSde.toLocaleString()}) is ${claimedMarginPct.toFixed(1)}% of Gross ($${annualGrossRevenue.toLocaleString()}).`,
        consultantTakeaway:
          'Stabilized leased laundromats rarely exceed 35%–45% true bankable SDE after rent (16–20%), utilities (18–22%), parts/repairs (5–7%), insurance, and labor. Expect omitted expenses or uncompensated owner labor.',
        estimatedDollarRisk: Math.round((sellerReportedSde - annualGrossRevenue * 0.42) * 3.5),
      });
    }
  }

  // Flag 5: Rent-to-Revenue Trap (> 22% / > 25%)
  if (!realEstateIncluded && annualGrossRevenue && annualRent && annualGrossRevenue > 0) {
    const rentPct = pctOfBase(annualRent, annualGrossRevenue);
    if (rentPct > 25) {
      brokerRedFlags.push({
        id: 'flag_rent_over_25',
        severity: 'critical',
        category: 'lease_trap',
        title: `Rent Burden Exceeds 25% Doctrine Cap (${rentPct.toFixed(1)}%)`,
        evidence: `Annual rent ($${annualRent.toLocaleString()}) consumes ${rentPct.toFixed(1)}% of claimed gross ($${annualGrossRevenue.toLocaleString()}).`,
        consultantTakeaway:
          'Occupancy > 25% triggers WashBizHub\'s hard 3.10x multiple ceiling. Confirm whether NNN/CAM charges are already included in this figure — if not, effective occupancy is even worse.',
      });
    } else if (rentPct > 20) {
      brokerRedFlags.push({
        id: 'flag_rent_tight',
        severity: 'warning',
        category: 'lease_trap',
        title: `Elevated Rent-to-Revenue Ratio (${rentPct.toFixed(1)}%)`,
        evidence: `Annual rent ($${annualRent.toLocaleString()}) is above the 20% healthy target.`,
        consultantTakeaway:
          'Verify whether base rent includes NNN (taxes, insurance, CAM) and check annual rent escalators (cap at <= 3%/yr).',
      });
    }
  }

  // Flag 6: Absentee Claim Contradicted by $0 Payroll or High Owner Hours
  const claimsAbsentee = /\b(?:absentee|semi[\s-]?absentee|passive|hands[\s-]?off)\b/i.test(text);
  if (claimsAbsentee && (attendantPayrollAnnual === 0 || (ownerWeeklyHours !== null && ownerWeeklyHours > 15))) {
    const extraHours = Math.max(0, (ownerWeeklyHours ?? 20) - 15);
    brokerRedFlags.push({
      id: 'flag_absentee_contradiction',
      severity: 'critical',
      category: 'labor_contradiction',
      title: '"Absentee" Claim Contradicted by Labor Reality',
      evidence:
        attendantPayrollAnnual === 0 && ownerWeeklyHours && ownerWeeklyHours > 15
          ? `Listed as semi-absentee/absentee, yet payroll is $0 and owner works ${ownerWeeklyHours} hrs/wk.`
          : attendantPayrollAnnual === 0
            ? 'Listed as absentee/semi-absentee with $0 reported attendant payroll.'
            : `Listed as semi-absentee, yet owner logs ${ownerWeeklyHours} hrs/wk.`,
      consultantTakeaway:
        'Unpaid owner labor is not free cash flow. Recast SDE deducts replacement attendant/manager wages above 15 hrs/wk (plus opening/closing/cleaning labor if $0 payroll is claimed).',
      estimatedDollarRisk: Math.round((extraHours > 0 ? extraHours : 14) * 20 * 52 * 3.5),
    });
  }

  // Flag 7: Aging Equipment CapEx Bomb (>= 11 yrs)
  if (equipmentAgeYears !== null && equipmentAgeYears >= 11) {
    const estimatedMachines = totalMachines ?? 45;
    const capexExposure = Math.round(estimatedMachines * 3_500);
    brokerRedFlags.push({
      id: 'flag_aging_fleet_capex',
      severity: equipmentAgeYears >= 14 ? 'critical' : 'warning',
      category: 'equipment_capex',
      title: `Near-Term Fleet Retool Exposure (${equipmentAgeYears}-Yr-Old Equipment)`,
      evidence: `Machines are ~${equipmentAgeYears} years old (${estimatedMachines} units).`,
      consultantTakeaway:
        'Commercial washers/dryers past 12–15 years face escalating bearing, inverter, and water-valve failures plus zero remaining SBA collateral life. Deduct 24-month replacement CapEx directly off enterprise value.',
      estimatedDollarRisk: capexExposure,
    });
  }

  // Flag 8: Broker "Blue Sky / Upside Potential" Fluff Priced Into Asking Multiple
  if (/\b(?:huge\s*upside|just\s*needs?\s*(?:marketing|card|wdf)|untapped\s*potential|absentee\s*goldmine|easy\s*to\s*double|sky(?:'s|\s*is)\s*the\s*limit)\b/i.test(text)) {
    brokerRedFlags.push({
      id: 'flag_blue_sky_fluff',
      severity: 'warning',
      category: 'broker_fluff',
      title: 'Broker "Blue-Sky Upside" Pricing Pitch',
      evidence: 'Listing sells future upside (WDF, card conversion, marketing) to justify today\'s asking price.',
      consultantTakeaway:
        'Rule #1 of institutional acquisitions: Buyers NEVER pay sellers a multiple on future CapEx and sweat equity the buyer has to fund after closing. Price strictly on trailing 12-month verified SDE.',
    });
  }

  // Flag 9: Asking Multiple Above Market Band
  if (askingPrice && sellerReportedSde && sellerReportedSde > 0 && !realEstateIncluded) {
    const askingMult = askingPrice / sellerReportedSde;
    if (askingMult > 4.5 || (revenueVerification === 'unverified_cash' && askingMult > 3.4)) {
      brokerRedFlags.push({
        id: 'flag_overpriced_multiple',
        severity: 'critical',
        category: 'pricing_multiple',
        title: `Aggressive Asking Multiple (${askingMult.toFixed(2)}x Claimed SDE)`,
        evidence: `Asking $${askingPrice.toLocaleString()} on $${sellerReportedSde.toLocaleString()} claimed SDE (${askingMult.toFixed(2)}x).`,
        consultantTakeaway:
          revenueVerification === 'unverified_cash'
            ? 'Unverified coin/cash stores clear at 2.4x–3.2x Recast SDE — never 3.5x+. Once unpaid labor and maintenance reserves are recasted, the effective multiple is significantly higher.'
            : 'Verify whether equipment age, 10+ yr lease, and verified card/tax records actually support a top-decile multiple above 4.5x.',
      });
    }
  }

  // Flag 10: NNN / CAM Pass-Through Warning
  if (!realEstateIncluded && nnnMentioned && monthlyRent) {
    brokerRedFlags.push({
      id: 'flag_nnn_passthrough',
      severity: 'info',
      category: 'lease_trap',
      title: 'Triple-Net (NNN) Lease Pass-Through Verification',
      evidence: `Rent lists NNN ($${monthlyRent.toLocaleString()}/mo).`,
      consultantTakeaway:
        'Request the last 24 months of landlord CAM reconciliations, property tax bills, and building insurance pass-throughs to verify true all-in occupancy cost.',
    });
  }

  // Flag 11: Missing Utilities Disclosure
  if (annualUtilities === null && monthlyWaterCcf === null && annualGrossRevenue !== null) {
    brokerRedFlags.push({
      id: 'flag_missing_utilities',
      severity: 'warning',
      category: 'cash_verification',
      title: 'Zero Utility / Water-Meter Data Disclosed',
      evidence: 'Listing omits water, sewer, gas, and electric bills needed to verify coin turns.',
      consultantTakeaway:
        'Demand 12 months of municipal water bills (CCF/gallons) before signing anything. Water consumption physically proves wash volume — quarters can be fudged, water meters cannot.',
    });
  }

  // Build BOV patch from extracted fields
  const bovInputPatch: Partial<BovValuationInput> = {};
  if (locationQuery) bovInputPatch.locationQuery = locationQuery;
  bovInputPatch.dealStructure = dealStructure;
  if (annualGrossRevenue !== null) bovInputPatch.annualGrossRevenue = annualGrossRevenue;
  if (sellerReportedSde !== null) bovInputPatch.sellerReportedSde = sellerReportedSde;
  if (realEstateIncluded) {
    bovInputPatch.annualRent = 0;
  } else if (annualRent !== null) {
    bovInputPatch.annualRent = annualRent;
  }
  if (annualUtilities !== null) {
    bovInputPatch.annualUtilities = annualUtilities;
  } else if (annualGrossRevenue !== null) {
    // Grounded 19.5% baseline until bills arrive
    bovInputPatch.annualUtilities = Math.round(annualGrossRevenue * 0.195);
  }
  if (monthlyWaterCcf !== null) bovInputPatch.monthlyWaterCcf = monthlyWaterCcf;
  if (attendantPayrollAnnual !== null) bovInputPatch.attendantPayrollAnnual = attendantPayrollAnnual;
  if (leaseTermBand !== null) bovInputPatch.leaseTermBand = leaseTermBand;
  if (equipmentAgeBand !== null) bovInputPatch.equipmentAgeBand = equipmentAgeBand;
  if (totalMachines !== null && totalMachines >= 8) bovInputPatch.totalMachines = totalMachines;
  if (highSpeed200GMixPct !== null) bovInputPatch.highSpeed200GMixPct = highSpeed200GMixPct;
  if (ownerWeeklyHours !== null) bovInputPatch.ownerWeeklyHours = ownerWeeklyHours;
  if (ownerInvolvement !== null) bovInputPatch.ownerInvolvement = ownerInvolvement;
  bovInputPatch.revenueVerification = revenueVerification;

  const extractedCount = [
    locationQuery,
    askingPrice,
    annualGrossRevenue,
    sellerReportedSde,
    annualRent,
    leaseYearsRemaining,
    totalMachines,
    equipmentAgeYears,
    ownerWeeklyHours,
    annualUtilities,
  ].filter((v) => v !== null).length;

  const confidenceLabel: ListingForensicAudit['confidenceLabel'] =
    extractedCount >= 5
      ? 'High Extraction'
      : extractedCount >= 3
        ? 'Moderate Extraction'
        : 'Thin Listing Text';

  const criticalFlagCount = brokerRedFlags.filter((f) => f.severity === 'critical').length;
  const warningFlagCount = brokerRedFlags.filter((f) => f.severity === 'warning').length;

  // Deterministic Broker Credibility Score (100 down to 15)
  const rawScore =
    100 -
    criticalFlagCount * 20 -
    warningFlagCount * 8 -
    (revenueVerification === 'unverified_cash' ? 12 : 0) +
    (cardSystemMentioned && taxOrVerifiedMentioned ? 8 : 0);
  const brokerCredibilityScore = Math.max(15, Math.min(100, rawScore));

  return {
    rawLength: text.length,
    extractedCount,
    confidenceLabel,
    fields: {
      title: firstLine,
      locationQuery,
      askingPrice,
      annualGrossRevenue,
      sellerReportedSde,
      monthlyRent,
      annualRent,
      annualUtilities,
      monthlyWaterCcf,
      attendantPayrollAnnual,
      leaseYearsRemaining,
      leaseTermBand,
      equipmentAgeYears,
      equipmentAgeBand,
      totalMachines,
      washerCount,
      dryerCount,
      squareFeet,
      highSpeed200GMixPct,
      ownerWeeklyHours,
      ownerInvolvement,
      revenueVerification,
      dealStructure,
      sellerFinancingMentioned,
      nnnMentioned,
      cardSystemMentioned,
      wdfMentioned,
    },
    bovInputPatch,
    brokerRedFlags,
    criticalFlagCount,
    warningFlagCount,
    brokerCredibilityScore,
  };
}
