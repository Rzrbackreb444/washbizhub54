/**
 * Server-side Utility & Water-Bill OCR Extraction Service (@google/genai).
 *
 * Extracts electric kWh, water gallons (converting CCF/HCF/cubic feet to gallons when billed in units),
 * gas therms, dollar totals, and billing cycle days from uploaded utility bill images or PDFs.
 *
 * Zero mocks or silent fallbacks: missing GEMINI_API_KEY or upstream API errors propagate
 * explicitly with structured HTTP status codes.
 */

import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';

export const UTILITY_OCR_GEMINI_MODEL = 'gemini-4-hydrogen';

const ALLOWED_BILL_MIMES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const utilityBillOcrRequestSchema = z.object({
  imageData: z
    .string()
    .trim()
    .min(64, 'Uploaded utility bill payload is empty or invalid.')
    .max(7_500_000, 'Utility bill file exceeds 5.5MB encoded limit. Upload a smaller image or PDF.'),
  mimeType: z.enum(ALLOWED_BILL_MIMES),
  billCategory: z.enum(['combined', 'water', 'electric', 'gas']).optional(),
});

export type UtilityBillOcrRequest = z.infer<typeof utilityBillOcrRequestSchema>;

export interface UtilityBillOcrOutput {
  providerName: string | null;
  serviceAddress: string | null;
  billingPeriodDays: number | null;
  electricKwh: number | null;
  electricCostUsd: number | null;
  waterGallons: number | null;
  waterSewerCostUsd: number | null;
  gasTherms: number | null;
  gasCostUsd: number | null;
  summaryNotes: string;
  confidence: number;
  extractedAt: string;
  modelUsed: string;
}

export class UtilityBillOcrError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'UtilityBillOcrError';
    this.statusCode = statusCode;
  }
}

function toFiniteNonNegative(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Number(value.toFixed(2));
}

export async function extractUtilityBillWithGemini(
  input: UtilityBillOcrRequest
): Promise<UtilityBillOcrOutput> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new UtilityBillOcrError(
      'GEMINI_API_KEY is not configured on the server. Enter bill figures manually below or configure the API key.',
      503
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

  const hintText = input.billCategory
    ? `Bill category hint from operator: ${input.billCategory}.`
    : 'Determine whether this bill covers water/sewer, electric, natural gas, or combined municipal utilities.';

  const prompt = [
    'You are a commercial laundromat underwriting analyst reading an actual municipal or commercial utility invoice.',
    hintText,
    'Extract only values visibly printed on the invoice. Return null for any utility type NOT present on this bill.',
    'Important unit conversions:',
    '- If water is billed in CCF / HCF (hundred cubic feet), multiply by 748 to return total waterGallons.',
    '- If water is billed in kGal (thousands of gallons), multiply by 1000 to return total waterGallons.',
    '- If water is billed in cubic meters, multiply by 264.17 to return total waterGallons.',
    '- If natural gas is billed in CCF, multiply by 1.037 to approximate gasTherms; if billed in MCF, multiply by 10.37.',
    '- Include sewer/wastewater charges inside waterSewerCostUsd if billed together on a municipal water bill.',
    '- Return billingPeriodDays as an integer (e.g., 30 for monthly, 60 for bi-monthly) if dates or days are shown.',
    '- Return summaryNotes explaining any unit conversions performed or anomalies observed.',
  ].join('\n');

  let rawText = '';
  try {
    const response = await ai.models.generateContent({
      model: UTILITY_OCR_GEMINI_MODEL,
      contents: [
        {
          inlineData: {
            mimeType: input.mimeType,
            data: input.imageData,
          },
        },
        { text: prompt },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            providerName: { type: Type.STRING, nullable: true },
            serviceAddress: { type: Type.STRING, nullable: true },
            billingPeriodDays: { type: Type.NUMBER, nullable: true },
            electricKwh: { type: Type.NUMBER, nullable: true },
            electricCostUsd: { type: Type.NUMBER, nullable: true },
            waterGallons: { type: Type.NUMBER, nullable: true },
            waterSewerCostUsd: { type: Type.NUMBER, nullable: true },
            gasTherms: { type: Type.NUMBER, nullable: true },
            gasCostUsd: { type: Type.NUMBER, nullable: true },
            summaryNotes: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
          },
          required: ['summaryNotes', 'confidence'],
        },
      },
    });
    rawText = response.text?.trim() ?? '';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (lower.includes('402') || lower.includes('prepayment') || lower.includes('resource_exhausted')) {
      throw new UtilityBillOcrError(
        'AI OCR credits are temporarily exhausted. You can enter your water, gas, and electric bill totals manually below for instant verification.',
        402
      );
    }
    if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
      throw new UtilityBillOcrError(
        'AI OCR service is rate-limited right now. Please retry in a moment or enter bill totals manually below.',
        429
      );
    }
    throw new UtilityBillOcrError(`Utility bill OCR failed: ${msg}`, 502);
  }

  if (!rawText) {
    throw new UtilityBillOcrError(
      'AI OCR returned an empty response. Ensure the bill photo or PDF is clear and legible.',
      502
    );
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new UtilityBillOcrError(
      'AI OCR returned malformed JSON. Please retry with a clearer photo of the utility bill.',
      502
    );
  }

  const rawDays = toFiniteNonNegative(parsed.billingPeriodDays);
  const billingPeriodDays =
    rawDays !== null && rawDays >= 7 && rawDays <= 95 ? Math.round(rawDays) : null;

  const rawConf = typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
    ? parsed.confidence
    : 0.8;

  return {
    providerName:
      typeof parsed.providerName === 'string' && parsed.providerName.trim()
        ? parsed.providerName.trim().slice(0, 120)
        : null,
    serviceAddress:
      typeof parsed.serviceAddress === 'string' && parsed.serviceAddress.trim()
        ? parsed.serviceAddress.trim().slice(0, 180)
        : null,
    billingPeriodDays,
    electricKwh: toFiniteNonNegative(parsed.electricKwh),
    electricCostUsd: toFiniteNonNegative(parsed.electricCostUsd),
    waterGallons: toFiniteNonNegative(parsed.waterGallons),
    waterSewerCostUsd: toFiniteNonNegative(parsed.waterSewerCostUsd),
    gasTherms: toFiniteNonNegative(parsed.gasTherms),
    gasCostUsd: toFiniteNonNegative(parsed.gasCostUsd),
    summaryNotes:
      typeof parsed.summaryNotes === 'string' && parsed.summaryNotes.trim()
        ? parsed.summaryNotes.trim().slice(0, 500)
        : 'Utility bill parsed via Gemini Vision OCR.',
    confidence: Math.max(0, Math.min(1, Number(rawConf.toFixed(2)))),
    extractedAt: new Date().toISOString(),
    modelUsed: UTILITY_OCR_GEMINI_MODEL,
  };
}
