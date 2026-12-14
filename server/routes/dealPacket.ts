import express, { Router, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  ALLOWED_DEAL_PACKET_MIME_TYPES,
  MAX_DEAL_PACKET_TOTAL_BYTES,
  dealPacketParseRequestSchema,
  normalizeParsedDealPacket,
  type ParsedDealPacket,
} from '../../shared/schemas/dealPacket.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Sample packet PDFs come from a real (closed) deal and are confidential seller documents.
// They live in private/ (never served statically) and every demo result is anonymized
// before it leaves the server.
const SAMPLE_ASSETS_DIR = path.resolve(__dirname, '../../private/sample-packet');

const SAMPLE_STORE_LABEL = 'Sample Texas Laundromat (anonymized)';

// Strictly allowlisted 3-PDF sample packet on disk
const SAMPLE_PACKET_FILES = [
  {
    diskName: 'CIM__1__662a0342.pdf',
    displayName: 'Sample CIM (14 pages).pdf',
    mimeType: 'application/pdf',
  },
  {
    diskName: 'Lavanderia_2025__7__b9ff5fdc.pdf',
    displayName: 'Sample 2025 Monthly P&L.pdf',
    mimeType: 'application/pdf',
  },
  {
    diskName: 'Estimate_including_construction_5f39d7b4.pdf',
    displayName: 'Sample Equipment & Construction Quote.pdf',
    mimeType: 'application/pdf',
  },
] as const;

// Every identifier found in the sample PDFs (business name, street, city, ZIP, quote number),
// replaced everywhere in the public demo result, including free-text summaries and verdicts.
const SAMPLE_IDENTIFIER_REPLACEMENTS: Array<[RegExp, string]> = [
  [/lavanderia[\s-]*tek(?:,?\s*l\.?l\.?c\.?)?/gi, 'the sample store'],
  [/lavanderia/gi, 'the sample store'],
  [/atlas\s+equipment(?:\s*&\s*construction)?/gi, 'the equipment vendor'],
  [/\b3401\s+altamesa(?:\s+(?:blvd|boulevard)\.?)?/gi, 'the sample address'],
  [/altamesa/gi, 'the sample street'],
  [/fort\s+worth/gi, 'a Texas metro'],
  [/\b76133(?:-\d{4})?\b/g, ''],
  [/\b2002410\b/g, 'the quote'],
];

// Generic catches for anything the model might surface that is not in the list above.
const GENERIC_PII_REPLACEMENTS: Array<[RegExp, string]> = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email withheld]'],
  [/https?:\/\/\S+|\bwww\.\S+/gi, '[link withheld]'],
  [/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, '[phone withheld]'],
  [
    /\b\d{2,6}\s+(?:[A-Za-z0-9.']+\s+){0,4}(?:st|street|rd|road|ave|avenue|blvd|boulevard|dr|drive|hwy|highway|pkwy|parkway|ln|lane|way|fwy|freeway|ct|court|pl|place)\b\.?/gi,
    'address withheld',
  ],
  [/\b([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/g, '$1'],
];

/** Redacts sample-deal identifiers and generic contact/location details from one string. Exported for tests. */
export function redactSampleText(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SAMPLE_IDENTIFIER_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  for (const [pattern, replacement] of GENERIC_PII_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1');
}

function scrubSampleIdentifiers<T>(value: T): T {
  if (typeof value === 'string') {
    return redactSampleText(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubSampleIdentifiers(item)) as T;
  }
  if (value && typeof value === 'object') {
    const next: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      next[key] = scrubSampleIdentifiers(inner);
    }
    return next as T;
  }
  return value;
}

/** Strips names, street address, city and ZIP from a sample-packet result. Exported for tests. */
export function anonymizeSamplePacketResult(result: ParsedDealPacket): ParsedDealPacket {
  const scrubbed = scrubSampleIdentifiers(result);
  const profile = scrubbed.storeProfile as unknown as Record<string, unknown>;
  const anonymizedProfile: Record<string, unknown> = { ...profile, storeName: SAMPLE_STORE_LABEL };
  for (const key of ['address', 'city', 'zipCode']) {
    if (key in anonymizedProfile) {
      anonymizedProfile[key] = key === 'address' ? 'Address withheld (sample deal)' : '';
    }
  }
  // The BOV hand-off patch also carries the address (e.g. locationQuery). Keep only the state so the
  // calculator can still use state-level market data without revealing where the store is.
  const stateOnly = typeof profile.state === 'string' ? profile.state.trim() : '';
  const patch = { ...(scrubbed.bovInputPatch as Record<string, unknown>) };
  for (const key of Object.keys(patch)) {
    if (typeof patch[key] !== 'string') continue;
    if (/storeName/i.test(key)) {
      patch[key] = SAMPLE_STORE_LABEL;
    } else if (/location|address|city|zip|postal/i.test(key)) {
      patch[key] = stateOnly;
    }
  }
  return {
    ...scrubbed,
    filesProcessed: scrubbed.filesProcessed.map((file, index) => ({
      ...file,
      name: SAMPLE_PACKET_FILES[index]?.displayName ?? `Sample document ${index + 1}.pdf`,
    })),
    storeProfile: anonymizedProfile as unknown as ParsedDealPacket['storeProfile'],
    bovInputPatch: patch as ParsedDealPacket['bovInputPatch'],
  };
}

const GEMINI_PACKET_MODEL = 'gemini-4-hydrogen';

function isSpreadsheetMime(mimeType: string, filename: string): boolean {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = filename.toLowerCase();
  return (
    lowerMime.includes('spreadsheetml') ||
    lowerMime.includes('ms-excel') ||
    lowerMime === 'text/csv' ||
    lowerMime === 'application/csv' ||
    lowerMime === 'text/plain' ||
    lowerName.endsWith('.xlsx') ||
    lowerName.endsWith('.xls') ||
    lowerName.endsWith('.csv')
  );
}

function isGeminiInlineMime(mimeType: string): boolean {
  const lower = mimeType.toLowerCase();
  return (
    lower === 'application/pdf' ||
    lower === 'image/png' ||
    lower === 'image/jpeg' ||
    lower === 'image/jpg' ||
    lower === 'image/webp'
  );
}

function normalizeGeminiMime(mimeType: string): string {
  return mimeType.toLowerCase() === 'image/jpg' ? 'image/jpeg' : mimeType.toLowerCase();
}

function cellValueToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return String(val.result);
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((t) => t.text).join('');
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text;
    }
  }
  return '';
}

async function extractSpreadsheetTextTables(buffer: Buffer, filename: string): Promise<string> {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const rawText = buffer.toString('utf8').slice(0, 60_000);
    return `--- SPREADSHEET FILE: ${filename} ---\n${rawText}`;
  }
  const workbook = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer;
  await workbook.xlsx.load(arrayBuffer);
  const sections: string[] = [`--- EXCEL WORKBOOK: ${filename} ---`];
  for (const sheet of workbook.worksheets.slice(0, 8)) {
    const lines: string[] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, colNum) => {
        cells[colNum - 1] = cellValueToString(cell.value).replace(/[\r\n,]+/g, ' ').trim();
      });
      const line = cells.join(',');
      if (line.replace(/,/g, '').trim()) {
        lines.push(line);
      }
    });
    if (lines.length > 0) {
      sections.push(`[Sheet: ${sheet.name}]\n${lines.join('\n').slice(0, 25_000)}`);
    }
  }
  return sections.join('\n\n');
}

const DEAL_PACKET_SYSTEM_INSTRUCTION = `You are a senior commercial laundromat broker, SBA 7(a) underwriter, and equipment appraiser for WashBizHub & Grand Stage Exits.
You will receive one or more deal documents (Monthly P&L spreadsheets/PDFs, Confidential Information Memorandums / CIMs, equipment & construction quotes, utility bills, leases, or floor photos).

Your job is to extract EVERY financial, equipment, lease, and operational figure accurately AND cross-audit the documents against each other to expose discrepancies in crystal-clear layman's English.

CRITICAL AUDITING RULES:
1. PARTIAL-YEAR P&L DETECTION: Inspect every month column carefully (January through December). If December or any month is blank/missing (e.g., 11 months Jan–Nov), set monthsReported accurately (e.g., 11), extract ONLY the reported monthly rows, and flag the partial-year P&L in discrepancies.
2. EXACT LINE-ITEM READING: Read row headers and column alignments carefully on P&Ls (Sales/Gross, Payroll, Rent, Water, Electricity, Gas, Security, Repairs, Internet, Insurance, Total Expenses, Net Income). Exclude below-the-line Loan Repayment / Debt Service from operating expenses and record it in debtServiceExcluded.
3. CROSS-DOCUMENT AUDIT (CIM vs P&L vs EQUIPMENT QUOTE vs LEASE):
   - Compare CIM claimed Gross/Net/EBITDA against actual P&L numbers. Flag if the CIM adds back straight-line depreciation (e.g., 10-year depreciation add-back) or inflates EBITDA/asking multiple.
   - Compare CIM machine counts (washers & dryers) against the equipment quote (e.g., CIM claiming 52 washers while the invoice shows 50 washers).
   - Inspect lease expiration date & remaining years. Flag any lease expiring in under 10 years (or already near expiration, e.g., April 2026) as a CRITICAL SBA 7(a) deal-killer because SBA lenders require 10+ years of guaranteed lease + options.
   - Inspect embedded photos in CIMs or scans for visible operational red flags (such as handwritten "OUT OF ORDER" signs taped to dryers or washers, dated coin-only drops, ceiling/floor wear) and cite the specific page/slide or machine if visible.
   - Flag suspiciously low repairs (<2% of revenue) or unusually low utilities (<14% of gross) vs. The Laundromat Doctrine 6% maintenance CapEx reserve.
   - Extract full equipment & construction replacement cost (equipment subtotal + construction/infrastructure + sales tax = total replacement cost) so we can show replacement-cost cushion.
   - TAX RETURN TIE-OUT (IRS Schedule C / Form 1120-S / Form 1065): If a tax return is uploaded, extract taxReturnFormType, taxReturnYear, taxReturnGrossAnnual (Line 1 / Line 1a Gross Receipts), and taxReturnNetIncome (Line 31 / Line 21 / Line 22 Ordinary Business Income) and compare directly against P&L revenue—flagging any >10% variance with category "tax_tieout".
   - CARD PROCESSOR / TELEMETRY TIE-OUT (Nayax, CCI LaundryCard/FasCard, SpyderWash, Laundroworks, PayRange, DexterLive, Speed Queen Insights): If a payout or telemetry report is uploaded, extract cardProcessorVendor and annualized cardProcessorAnnualDeposits.
   - WATER METER CCF PHYSICS: If a municipal water bill is uploaded, extract average monthly consumption in CCF (convert gallons ÷ 748.052 if billed in gallons) into monthlyWaterCcf.
4. PLAIN-ENGLISH LAYMAN'S TRANSLATOR:
   - Write all explanations in plain, everyday English a store owner or first-time buyer understands immediately—zero dense finance jargon. Explain *why* a bank or buyer cares and *how* to fix it.
   - Always calculate fleetAgeYears from buildYear or equipment quote date relative to the current year (2026) if not explicitly stated.
   - Estimate highSpeed200GMixPct (e.g., Huebsch Galaxy 600 / 200G washers = 100% high-speed).
   - Never fabricate numbers that do not appear in the documents; use null or 0 when absent.`;

const DEAL_PACKET_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    filesProcessed: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          detectedDocType: {
            type: Type.STRING,
            description: 'One of: pnl, cim, equipment_quote, utility_bill, lease, tax_return, card_processor, other',
          },
          summary: { type: Type.STRING, description: '1-sentence summary of what was extracted.' },
        },
        required: ['name', 'detectedDocType', 'summary'],
      },
    },
    storeProfile: {
      type: Type.OBJECT,
      properties: {
        storeName: { type: Type.STRING },
        address: {
          type: Type.STRING,
          description: 'Full street address including street number, street name, city, state, and ZIP.',
        },
        city: { type: Type.STRING },
        state: { type: Type.STRING },
        zipCode: { type: Type.STRING },
        sqFt: { type: Type.NUMBER, nullable: true },
        buildYear: { type: Type.NUMBER, nullable: true },
        fleetAgeYears: { type: Type.NUMBER, nullable: true },
        washerCount: { type: Type.NUMBER, nullable: true },
        dryerPockets: { type: Type.NUMBER, nullable: true },
        totalMachines: { type: Type.NUMBER, nullable: true },
        highSpeed200GMixPct: { type: Type.NUMBER, nullable: true },
        equipmentBrand: { type: Type.STRING },
        leaseMonthlyRent: { type: Type.NUMBER, nullable: true },
        leaseExpirationDate: {
          type: Type.STRING,
          description: 'Exact lease expiration month/year or date from lease or CIM (e.g., "April 2026").',
        },
        leaseYearsRemaining: { type: Type.NUMBER, nullable: true },
        leaseType: { type: Type.STRING },
        ownerHoursPerWeek: { type: Type.NUMBER, nullable: true },
        cimAskingPrice: { type: Type.NUMBER, nullable: true },
        cimClaimedGross: { type: Type.NUMBER, nullable: true },
        cimClaimedNet: { type: Type.NUMBER, nullable: true },
        cimClaimedEbitda: { type: Type.NUMBER, nullable: true },
        cimClaimedDepreciationAddBack: { type: Type.NUMBER, nullable: true },
        taxReturnFormType: {
          type: Type.STRING,
          description: 'e.g., "Schedule C", "Form 1120-S", "Form 1065", or empty string if absent.',
        },
        taxReturnYear: { type: Type.NUMBER, nullable: true },
        taxReturnGrossAnnual: { type: Type.NUMBER, nullable: true },
        taxReturnNetIncome: { type: Type.NUMBER, nullable: true },
        cardProcessorVendor: {
          type: Type.STRING,
          description: 'e.g., "Nayax", "CCI LaundryCard", "SpyderWash", "Laundroworks", or empty string.',
        },
        cardProcessorAnnualDeposits: { type: Type.NUMBER, nullable: true },
        monthlyWaterCcf: {
          type: Type.NUMBER,
          nullable: true,
          description: 'Average monthly water meter usage in CCF (1 CCF = 748.052 gallons).',
        },
      },
      required: [
        'storeName',
        'address',
        'city',
        'state',
        'zipCode',
        'fleetAgeYears',
        'washerCount',
        'dryerPockets',
        'totalMachines',
        'highSpeed200GMixPct',
        'equipmentBrand',
        'leaseMonthlyRent',
        'leaseExpirationDate',
        'leaseYearsRemaining',
        'leaseType',
        'cimAskingPrice',
        'cimClaimedGross',
        'cimClaimedNet',
        'cimClaimedEbitda',
      ],
    },
    monthlyPnl: {
      type: Type.OBJECT,
      properties: {
        year: { type: Type.NUMBER, nullable: true },
        monthsReported: { type: Type.INTEGER },
        debtServiceExcluded: { type: Type.NUMBER },
        rows: {
          type: Type.ARRAY,
          description: 'One object per reported month column in the P&L (e.g., January through November if December is blank).',
          items: {
            type: Type.OBJECT,
            properties: {
              month: { type: Type.STRING },
              revenue: { type: Type.NUMBER },
              payroll: { type: Type.NUMBER },
              rent: { type: Type.NUMBER },
              water: { type: Type.NUMBER },
              electricity: { type: Type.NUMBER },
              gas: { type: Type.NUMBER },
              repairs: { type: Type.NUMBER },
              insurance: { type: Type.NUMBER },
              security: { type: Type.NUMBER },
              internet: { type: Type.NUMBER },
              otherExpenses: { type: Type.NUMBER },
              totalExpenses: { type: Type.NUMBER },
              netIncome: { type: Type.NUMBER },
            },
            required: [
              'month',
              'revenue',
              'payroll',
              'rent',
              'water',
              'electricity',
              'gas',
              'repairs',
              'insurance',
              'security',
              'internet',
              'totalExpenses',
              'netIncome',
            ],
          },
        },
        reportedTotals: {
          type: Type.OBJECT,
          properties: {
            revenue: { type: Type.NUMBER },
            payroll: { type: Type.NUMBER },
            rent: { type: Type.NUMBER },
            utilities: { type: Type.NUMBER },
            water: { type: Type.NUMBER },
            electricity: { type: Type.NUMBER },
            gas: { type: Type.NUMBER },
            repairs: { type: Type.NUMBER },
            insurance: { type: Type.NUMBER },
            security: { type: Type.NUMBER },
            internet: { type: Type.NUMBER },
            otherExpenses: { type: Type.NUMBER },
            totalExpenses: { type: Type.NUMBER },
            netIncome: { type: Type.NUMBER },
            debtServiceExcluded: { type: Type.NUMBER },
          },
          required: [
            'revenue',
            'payroll',
            'rent',
            'utilities',
            'water',
            'electricity',
            'gas',
            'repairs',
            'insurance',
            'totalExpenses',
            'netIncome',
            'debtServiceExcluded',
          ],
        },
      },
      required: ['year', 'monthsReported', 'debtServiceExcluded', 'rows', 'reportedTotals'],
    },
    equipmentSchedule: {
      type: Type.OBJECT,
      properties: {
        vendor: { type: Type.STRING },
        estimateDate: { type: Type.STRING },
        equipmentSubtotal: { type: Type.NUMBER },
        constructionCost: { type: Type.NUMBER },
        salesTax: { type: Type.NUMBER },
        totalReplacementCost: { type: Type.NUMBER },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              itemCode: { type: Type.STRING },
              description: { type: Type.STRING },
              category: {
                type: Type.STRING,
                description:
                  'One of: washer, dryer, water_heater, payment, ancillary, construction, other',
              },
              quantity: { type: Type.NUMBER },
              unitCost: { type: Type.NUMBER },
              totalCost: { type: Type.NUMBER },
            },
            required: ['description', 'category', 'quantity', 'unitCost', 'totalCost'],
          },
        },
      },
      required: [
        'vendor',
        'estimateDate',
        'equipmentSubtotal',
        'constructionCost',
        'salesTax',
        'totalReplacementCost',
        'items',
      ],
    },
    discrepancies: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          severity: { type: Type.STRING, description: 'critical, warning, or info' },
          category: {
            type: Type.STRING,
            description:
              'One of: partial_year, ebitda_inflation, lease_expiry, equipment_condition, expense_anomaly, machine_count, replacement_cost, tax_tieout, other',
          },
          title: { type: Type.STRING },
          plainEnglishExplanation: { type: Type.STRING },
          dollarImpactUsd: { type: Type.NUMBER, nullable: true },
          sourcesCompared: { type: Type.STRING },
        },
        required: ['severity', 'category', 'title', 'plainEnglishExplanation', 'sourcesCompared'],
      },
    },
    plainEnglishVerdict: {
      type: Type.OBJECT,
      properties: {
        headline: { type: Type.STRING },
        worthRightNowSummary: { type: Type.STRING },
        afterFixesSummary: { type: Type.STRING },
        replacementCostTakeaway: { type: Type.STRING },
        buyerBankPushback: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        topThreeMoves: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              plainEnglishAction: { type: Type.STRING },
              estimatedGainUsd: { type: Type.NUMBER },
            },
            required: ['title', 'plainEnglishAction', 'estimatedGainUsd'],
          },
        },
      },
      required: [
        'headline',
        'worthRightNowSummary',
        'afterFixesSummary',
        'buyerBankPushback',
        'topThreeMoves',
      ],
    },
  },
  required: [
    'filesProcessed',
    'storeProfile',
    'monthlyPnl',
    'equipmentSchedule',
    'discrepancies',
    'plainEnglishVerdict',
  ],
};

function stripDataUrlPrefix(b64: string): string {
  const commaIdx = b64.indexOf(',');
  if (b64.startsWith('data:') && commaIdx !== -1) {
    return b64.slice(commaIdx + 1).trim();
  }
  return b64.trim();
}

async function runGeminiMultimodalPacketExtraction(params: {
  files: Array<{ name: string; mimeType: string; buffer: Buffer }>;
  contextNote?: string;
}): Promise<ParsedDealPacket> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI Deal Packet parsing.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  const fileManifestLines: string[] = [];

  for (const file of params.files) {
    fileManifestLines.push(
      `- ${file.name} (${file.mimeType}, ${(file.buffer.byteLength / 1024).toFixed(0)} KB)`
    );

    if (isSpreadsheetMime(file.mimeType, file.name)) {
      const tableText = await extractSpreadsheetTextTables(file.buffer, file.name);
      parts.push({ text: tableText });
    } else if (isGeminiInlineMime(file.mimeType)) {
      parts.push({
        text: `Attached document: "${file.name}" (${file.mimeType}). Inspect every table, number, date, lease term, equipment list, and photo carefully.`,
      });
      parts.push({
        inlineData: {
          mimeType: normalizeGeminiMime(file.mimeType),
          data: file.buffer.toString('base64'),
        },
      });
    } else {
      parts.push({
        text: `Attached text file "${file.name}":\n${file.buffer.toString('utf8').slice(0, 40_000)}`,
      });
    }
  }

  const promptText = [
    `Audit and cross-reconcile all ${params.files.length} deal packet file(s) below:`,
    ...fileManifestLines,
    params.contextNote ? `Seller/Buyer context note: ${params.contextNote}` : '',
    `Current date reference: ${new Date().toISOString().slice(0, 10)}.`,
    'Extract exact monthly P&L numbers, store profile, lease details, equipment schedule + replacement cost, cross-document discrepancies (including any photo-visible "OUT OF ORDER" machines, partial-year P&Ls, CIM EBITDA/depreciation inflation, machine count mismatches, and short lease expirations), and a crystal-clear layman verdict.',
  ]
    .filter(Boolean)
    .join('\n');

  parts.push({ text: promptText });

  const response = await ai.models.generateContent({
    model: GEMINI_PACKET_MODEL,
    contents: { parts },
    config: {
      systemInstruction: DEAL_PACKET_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: DEAL_PACKET_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response while parsing the deal packet.');
  }

  let parsedJson: Record<string, unknown>;
  try {
    parsedJson = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('Could not parse structured JSON from AI deal packet extraction.');
  }

  return normalizeParsedDealPacket({
    modelUsed: GEMINI_PACKET_MODEL,
    filesMeta: params.files.map((f) => ({
      name: f.name,
      mimeType: f.mimeType,
      sizeBytes: f.buffer.byteLength,
    })),
    extracted: parsedJson as Parameters<typeof normalizeParsedDealPacket>[0]['extracted'],
  });
}

export interface DealPacketRouterDeps {
  checkRateLimit: (ip: string, limit: number, scope: string) => Promise<boolean>;
}

export function createDealPacketRouter(deps: DealPacketRouterDeps): Router {
  const router = Router();

  // Dedicated high-limit JSON body parser scoped ONLY to deal packet upload routes
  const largeJsonParser = express.json({ limit: '45mb' });

  router.post('/parse-packet', largeJsonParser, async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const allowed = await deps.checkRateLimit(clientIp, 15, 'bov_parse_packet');
    if (!allowed) {
      res.status(429).json({
        ok: false,
        error: 'Too many deal packet uploads in a short window. Please wait a few minutes.',
      });
      return;
    }

    const parsed = dealPacketParseRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: 'Invalid deal packet upload payload. Upload 1–8 PDF, image, CSV, or Excel files.',
      });
      return;
    }

    const decodedFiles: Array<{ name: string; mimeType: string; buffer: Buffer }> = [];
    let totalBytes = 0;

    for (const file of parsed.data.files) {
      const normalizedMime = file.mimeType.toLowerCase();
      const mimeAllowed = (ALLOWED_DEAL_PACKET_MIME_TYPES as readonly string[]).includes(
        normalizedMime
      );
      const extAllowed = /\.(pdf|png|jpe?g|webp|csv|xlsx|xls)$/i.test(file.name);
      if (!mimeAllowed && !extAllowed) {
        res.status(400).json({
          ok: false,
          error: `Unsupported file type for "${file.name}". Please upload PDF, PNG/JPG/WEBP, CSV, or XLSX files.`,
        });
        return;
      }

      const cleanB64 = stripDataUrlPrefix(file.base64Data);
      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.byteLength === 0) {
        res.status(400).json({
          ok: false,
          error: `File "${file.name}" appears empty.`,
        });
        return;
      }
      totalBytes += buffer.byteLength;
      if (totalBytes > MAX_DEAL_PACKET_TOTAL_BYTES) {
        res.status(413).json({
          ok: false,
          error: 'Total uploaded deal packet size exceeds the 32 MB limit.',
        });
        return;
      }
      decodedFiles.push({
        name: file.name,
        mimeType: normalizedMime,
        buffer,
      });
    }

    try {
      const result = await runGeminiMultimodalPacketExtraction({
        files: decodedFiles,
        contextNote: parsed.data.contextNote,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to parse deal packet with AI extraction.';
      const statusCode = /GEMINI_API_KEY/i.test(message) ? 503 : 502;
      res.status(statusCode).json({
        ok: false,
        error: message,
      });
    }
  });

  // 1-click live test endpoint: reads the 3 private sample-deal PDFs from disk (strict allowlist),
  // runs them through the exact same Gemini multimodal cross-document parser, then anonymizes the result
  router.post('/parse-sample-packet', largeJsonParser, async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const allowed = await deps.checkRateLimit(clientIp, 15, 'bov_parse_packet');
    if (!allowed) {
      res.status(429).json({
        ok: false,
        error: 'Rate limit reached for sample packet parsing. Please wait a few minutes.',
      });
      return;
    }

    try {
      const sampleFiles: Array<{ name: string; mimeType: string; buffer: Buffer }> = [];
      for (const spec of SAMPLE_PACKET_FILES) {
        const resolved = path.resolve(SAMPLE_ASSETS_DIR, spec.diskName);
        if (!resolved.startsWith(SAMPLE_ASSETS_DIR + path.sep) || !fs.existsSync(resolved)) {
          continue;
        }
        sampleFiles.push({
          name: spec.displayName,
          mimeType: spec.mimeType,
          buffer: fs.readFileSync(resolved),
        });
      }

      if (sampleFiles.length === 0) {
        res.status(404).json({
          ok: false,
          error: 'Sample deal packet files were not found on the server.',
        });
        return;
      }

      const result = await runGeminiMultimodalPacketExtraction({
        files: sampleFiles,
        contextNote:
          'Cross-audit this 3-document Texas laundromat package (CIM, 2025 Monthly P&L, and equipment & construction quote). ' +
          'This is a confidential sample deal: refer to the business only as "the sample store" and the vendor only as "the equipment vendor". ' +
          'Never output business legal names, people names, street addresses, cities, ZIP codes, phone numbers or emails.',
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(anonymizeSamplePacketResult(result));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to parse sample deal packet.';
      const statusCode = /GEMINI_API_KEY/i.test(message) ? 503 : 502;
      res.status(statusCode).json({
        ok: false,
        error: message,
      });
    }
  });

  return router;
}
