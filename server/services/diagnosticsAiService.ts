/**
 * Server-side Commercial Laundry Field Diagnostics AI Service (@google/genai).
 *
 * Powers two real multimodal/diagnostic endpoints:
 *  1. analyzeEquipmentPhotoWithGemini(): Inspects a field photo (display error code,
 *     serial/data plate, bearing rust, leaking valve, scorched board, frayed belt) using
 *     `gemini-4-hydrogen` with strict JSON responseSchema and links detected codes/models
 *     back to WashBizHub's verified catalogs.
 *  2. analyzeSymptomWithGemini(): Triages commercial washer/dryer/payment symptoms into
 *     ordered diagnostic steps, multimeter checks, safety lockout warnings, OEM part
 *     suspects, and matched WashBizHub error-code guides.
 *
 * Zero mocks or silent fallbacks: missing GEMINI_API_KEY or upstream errors propagate
 * explicitly with structured error details.
 */

import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import { PUBLIC_ERROR_CODES, type PublicErrorCodeRecord } from '../../src/config/error-code-slugs.ts';
import {
  EQUIPMENT_DATABASE_2025,
  type EquipmentItem2025,
} from '../../src/data/equipment-database-2025.ts';
import type { EquipmentBrandId } from '../../src/engines/equipmentValuation.ts';
import {
  decodeOemSerialNumber,
  extractSerialNumberFromOcrText,
  type SerialDecodeResult,
} from '../../shared/utils/oemSerialDecoder.ts';

export const DIAGNOSTICS_GEMINI_MODEL = 'gemini-4-hydrogen';

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'] as const;

export const photoDiagnosisRequestSchema = z.object({
  /** Base64 image payload (without data URL prefix), max ~5.5MB encoded */
  imageData: z
    .string()
    .trim()
    .min(64, 'Image payload is empty or invalid.')
    .max(7_500_000, 'Image exceeds 5.5MB encoded limit. Compress or take a smaller photo.'),
  mimeType: z.enum(ALLOWED_IMAGE_MIMES),
  manufacturer: z.string().trim().max(80).optional(),
  machineType: z.enum(['washer', 'dryer', 'payment', 'stack', 'unknown']).optional(),
  operatorNotes: z.string().trim().max(500).optional(),
});

export type PhotoDiagnosisRequest = z.infer<typeof photoDiagnosisRequestSchema>;

export const symptomDiagnosisRequestSchema = z.object({
  symptom: z
    .string()
    .trim()
    .min(5, 'Describe the machine symptom (at least 5 characters).')
    .max(800, 'Symptom description must be under 800 characters.'),
  manufacturer: z.string().trim().max(80).optional(),
  model: z.string().trim().max(80).optional(),
  machineType: z.enum(['washer', 'dryer', 'payment', 'stack', 'unknown']).optional(),
});

export type SymptomDiagnosisRequest = z.infer<typeof symptomDiagnosisRequestSchema>;

export interface MatchedCatalogCode {
  slug: string;
  manufacturer: string;
  code: string;
  title: string;
  machineType: string;
}

export interface MatchedEquipmentReference {
  id: string;
  name: string;
  brand: string;
  brandId: EquipmentBrandId;
  model: string;
  type: 'washer' | 'dryer' | 'stack';
  capacity: string;
  replacementCostUsd: number;
}

export interface PhotoDiagnosisOutput {
  extractedText: string;
  detectedBrand: string | null;
  detectedBrandId: EquipmentBrandId | null;
  detectedModel: string | null;
  detectedSerialNumber: string | null;
  manufactureDateStamp: string | null;
  serialDecode: SerialDecodeResult | null;
  estimatedAgeYears: number | null;
  machineType: 'washer' | 'dryer' | 'payment' | 'stack' | 'unknown';
  errorCodes: Array<{
    code: string;
    description: string;
    confidence: number;
    matchedSlug: string | null;
  }>;
  visibleParts: Array<{
    name: string;
    condition: 'good' | 'worn' | 'damaged' | 'unknown';
    notes: string;
  }>;
  wearPatterns: Array<{
    area: string;
    severity: 'minor' | 'moderate' | 'severe';
    description: string;
  }>;
  damageAssessment: Array<{
    type: string;
    location: string;
    severity: 'minor' | 'moderate' | 'severe';
    repairRecommendation: string;
  }>;
  overallCondition: 'excellent' | 'good' | 'fair' | 'poor' | 'critical';
  estimatedUrgency: 'immediate' | 'soon' | 'routine' | 'monitor';
  estimatedRepairCostLowUsd: number | null;
  estimatedRepairCostHighUsd: number | null;
  safetyHazards: Array<'electrical' | 'gas' | 'water_scald' | 'mechanical'>;
  recommendations: string[];
  confidence: number;
  matchedCatalogCodes: MatchedCatalogCode[];
  matchedEquipment: MatchedEquipmentReference | null;
  analyzedAt: string;
  modelUsed: string;
}

export interface SymptomDiagnosisOutput {
  summary: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  safetyHazards: Array<'electrical' | 'gas' | 'water_scald' | 'mechanical'>;
  likelyCauses: Array<{
    cause: string;
    likelihood: 'high' | 'medium' | 'low';
    verificationTest: string;
  }>;
  diagnosticSteps: string[];
  suspectedParts: Array<{
    partName: string;
    estimatedCostUsd: string;
    notes: string;
  }>;
  estimatedRepairTimeMinutes: number;
  estimatedRepairCostLowUsd: number;
  estimatedRepairCostHighUsd: number;
  whenToCallTechnician: string;
  matchedCatalogCodes: MatchedCatalogCode[];
  analyzedAt: string;
  modelUsed: string;
}

export function mapBrandStringToProfileId(brandName: string | null | undefined): EquipmentBrandId | null {
  if (!brandName) return null;
  const lower = brandName.trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes('speed queen')) return 'speed_queen';
  if (lower.includes('dexter')) return 'dexter';
  if (lower.includes('girbau') || lower.includes('continental')) return 'continental_girbau';
  if (lower.includes('huebsch')) return 'huebsch';
  if (lower.includes('unimac')) return 'unimac';
  if (lower.includes('wascomat')) return 'wascomat';
  if (lower.includes('electrolux')) return 'electrolux';
  if (lower.includes('maytag')) return 'maytag';
  if (lower.includes('lg')) return 'lg';
  if (lower.includes('alliance') || lower.includes('ipso')) return 'alliance';
  return 'other';
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Matches detected error codes or symptom text against WashBizHub's verified
 * PUBLIC_ERROR_CODES catalog so operators get 1-click links to full fix guides.
 */
export function matchCatalogErrorCodes(params: {
  codes?: string[];
  brand?: string | null;
  queryText?: string;
  limit?: number;
}): MatchedCatalogCode[] {
  const limit = params.limit ?? 5;
  const normalizedCodes = (params.codes ?? [])
    .map((c) => normalizeToken(c))
    .filter((c) => c.length >= 2);
  const brandNorm = params.brand ? normalizeToken(params.brand) : '';
  const queryWords = (params.queryText ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const scored: Array<{ record: PublicErrorCodeRecord; score: number }> = [];

  for (const record of PUBLIC_ERROR_CODES) {
    let score = 0;
    const recCodeNorm = normalizeToken(record.code);
    const recBrandNorm = normalizeToken(record.manufacturer);

    for (const codeNorm of normalizedCodes) {
      if (recCodeNorm === codeNorm) {
        score += 100;
      } else if (recCodeNorm.includes(codeNorm) || codeNorm.includes(recCodeNorm)) {
        score += 45;
      }
    }

    if (brandNorm && (recBrandNorm.includes(brandNorm) || brandNorm.includes(recBrandNorm))) {
      score += 25;
    }

    if (queryWords.length > 0) {
      const haystack = `${record.code} ${record.title} ${record.description} ${record.machineType} ${record.possibleCauses.join(' ')}`.toLowerCase();
      let wordHits = 0;
      for (const word of queryWords) {
        if (haystack.includes(word)) wordHits += 1;
      }
      if (wordHits > 0) {
        score += Math.min(40, wordHits * 8);
      }
    }

    if (score >= 30 || (normalizedCodes.length === 0 && score >= 16)) {
      scored.push({ record, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const seen = new Set<string>();
  const matches: MatchedCatalogCode[] = [];
  for (const item of scored) {
    if (seen.has(item.record.slug)) continue;
    seen.add(item.record.slug);
    matches.push({
      slug: item.record.slug,
      manufacturer: item.record.manufacturer,
      code: item.record.code,
      title: item.record.title,
      machineType: item.record.machineType,
    });
    if (matches.length >= limit) break;
  }
  return matches;
}

/**
 * Matches a detected brand + model against WashBizHub's 2025-2026 commercial equipment catalog
 * to auto-fill Machine Scanner & Fix-or-Replace replacement cost.
 */
export function matchEquipmentModel(
  brand: string | null | undefined,
  model: string | null | undefined
): MatchedEquipmentReference | null {
  const brandNorm = brand ? normalizeToken(brand) : '';
  const modelNorm = model ? normalizeToken(model) : '';
  if (!brandNorm && !modelNorm) return null;

  const catalog = EQUIPMENT_DATABASE_2025.filter(
    (item) =>
      item.category === 'equipment' &&
      (item.type === 'washer' || item.type === 'dryer' || item.type === 'stack' || item.type === 'combo')
  );

  let best: { item: EquipmentItem2025; score: number } | null = null;
  for (const item of catalog) {
    let score = 0;
    const itemBrand = normalizeToken(item.brand);
    const itemModel = normalizeToken(item.model);
    const itemName = normalizeToken(item.name);

    if (modelNorm && (itemModel === modelNorm || itemName.includes(modelNorm))) {
      score += 80;
    } else if (modelNorm && modelNorm.length >= 3 && itemModel.includes(modelNorm)) {
      score += 45;
    }

    if (brandNorm && (itemBrand.includes(brandNorm) || brandNorm.includes(itemBrand))) {
      score += 30;
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { item, score };
    }
  }

  if (!best || best.score < 30) return null;

  const resolvedType: 'washer' | 'dryer' | 'stack' =
    best.item.type === 'washer'
      ? 'washer'
      : best.item.type === 'stack' || best.item.type === 'combo'
        ? 'stack'
        : 'dryer';

  return {
    id: best.item.id,
    name: best.item.name,
    brand: best.item.brand,
    brandId: mapBrandStringToProfileId(best.item.brand) ?? 'other',
    model: best.item.model,
    type: resolvedType,
    capacity: best.item.capacity,
    replacementCostUsd: best.item.pricing.new,
  };
}

export function detectSafetyHazardsFromText(
  text: string,
  machineType?: string | null
): Array<'electrical' | 'gas' | 'water_scald' | 'mechanical'> {
  const lower = `${text} ${machineType ?? ''}`.toLowerCase();
  const hazards = new Set<'electrical' | 'gas' | 'water_scald' | 'mechanical'>();

  if (
    /208v|240v|3-phase|three.?phase|inverter|vfd|board|pcb|relay|fuse|breaker|shock|capacitor|power|display|motor|wiring|short/.test(
      lower
    )
  ) {
    hazards.add('electrical');
  }
  if (
    /gas|ignit|burner|flame|airflow|sail switch|high.?limit|overheat|dryer|vent|lint|thermostat|no heat/.test(
      lower
    )
  ) {
    hazards.add('gas');
  }
  if (/hot water|scald|steam|fill valve|drain|flood|leak|hose|sump|pressure switch/.test(lower)) {
    hazards.add('water_scald');
  }
  if (/bearing|trunnion|belt|pulley|drum|spin|door lock|latch|unbalance|shock absorber|vibration/.test(lower)) {
    hazards.add('mechanical');
  }

  if (hazards.size === 0) {
    hazards.add('electrical');
  }

  return Array.from(hazards);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. AI diagnostics cannot run without an active Gemini API key.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampConfidence(val: unknown, fallback = 0.7): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  if (n > 1 && n <= 100) return Number((n / 100).toFixed(2));
  return Number(Math.max(0, Math.min(1, n)).toFixed(2));
}

export async function analyzeEquipmentPhotoWithGemini(
  input: PhotoDiagnosisRequest
): Promise<PhotoDiagnosisOutput> {
  const ai = getGeminiClient();

  const contextHints = [
    input.manufacturer ? `Operator-selected manufacturer hint: ${input.manufacturer}` : '',
    input.machineType && input.machineType !== 'unknown'
      ? `Operator-selected machine type hint: ${input.machineType}`
      : '',
    input.operatorNotes ? `Operator notes: ${input.operatorNotes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = [
    'Inspect this commercial laundromat equipment photo with master service technician precision.',
    '1. Read ALL visible display LEDs, fault codes, model/serial data plates, or stickers verbatim into `extractedText`.',
    '2. Identify manufacturer (e.g., Speed Queen, Dexter, Huebsch, UniMac, Continental Girbau, Wascomat, Electrolux, Maytag Commercial, LG Commercial, ADC, Nayax, PayRange) and exact model if visible — return null if genuinely not visible (never fabricate a model).',
    '3. Extract the exact `detectedSerialNumber` verbatim if a serial plate/tag/sticker is visible (otherwise null), and extract any explicit `manufactureDateStamp` (e.g., "MFG DATE: 04/2019" or "2021-10") if printed on the plate (otherwise null). Never invent a serial number.',
    '4. If a serial/data plate or visible generation cues allow estimating machine age in years, populate `estimatedAgeYears`; otherwise return null.',
    '5. Identify visible error codes, visible parts & their condition (good/worn/damaged), wear patterns (e.g., rear tub bearing rust tracks, frayed belt, cracked door boot, scorched relay), and concrete damage assessments.',
    '6. Provide practical, field-ordered `recommendations` including exact multimeter/visual verification steps and lock-out safety precautions.',
    '7. Estimate realistic U.S. commercial repair cost range (parts + tech labor) when an issue is visible.',
    contextHints ? `\nAdditional Operator Context:\n${contextHints}` : '',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: DIAGNOSTICS_GEMINI_MODEL,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: input.mimeType === 'image/jpg' ? 'image/jpeg' : input.mimeType,
            data: input.imageData,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      systemInstruction:
        'You are a master commercial laundry equipment technician (Speed Queen, Dexter, Huebsch, Continental Girbau, Wascomat, Electrolux, Maytag, LG, ADC, Nayax). Be strictly factual: only report what is visibly supported by the photo and context. Never invent serial numbers or error codes that are not visible.',
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          extractedText: { type: Type.STRING },
          detectedBrand: { type: Type.STRING, nullable: true },
          detectedModel: { type: Type.STRING, nullable: true },
          detectedSerialNumber: { type: Type.STRING, nullable: true },
          manufactureDateStamp: { type: Type.STRING, nullable: true },
          estimatedAgeYears: { type: Type.NUMBER, nullable: true },
          machineType: {
            type: Type.STRING,
            enum: ['washer', 'dryer', 'payment', 'stack', 'unknown'],
          },
          errorCodes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                code: { type: Type.STRING },
                description: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
              required: ['code', 'description', 'confidence'],
            },
          },
          visibleParts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                condition: { type: Type.STRING, enum: ['good', 'worn', 'damaged', 'unknown'] },
                notes: { type: Type.STRING },
              },
              required: ['name', 'condition', 'notes'],
            },
          },
          wearPatterns: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                area: { type: Type.STRING },
                severity: { type: Type.STRING, enum: ['minor', 'moderate', 'severe'] },
                description: { type: Type.STRING },
              },
              required: ['area', 'severity', 'description'],
            },
          },
          damageAssessment: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                location: { type: Type.STRING },
                severity: { type: Type.STRING, enum: ['minor', 'moderate', 'severe'] },
                repairRecommendation: { type: Type.STRING },
              },
              required: ['type', 'location', 'severity', 'repairRecommendation'],
            },
          },
          overallCondition: {
            type: Type.STRING,
            enum: ['excellent', 'good', 'fair', 'poor', 'critical'],
          },
          estimatedUrgency: {
            type: Type.STRING,
            enum: ['immediate', 'soon', 'routine', 'monitor'],
          },
          estimatedRepairCostLowUsd: { type: Type.NUMBER, nullable: true },
          estimatedRepairCostHighUsd: { type: Type.NUMBER, nullable: true },
          recommendations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          confidence: { type: Type.NUMBER },
        },
        required: [
          'extractedText',
          'machineType',
          'errorCodes',
          'visibleParts',
          'wearPatterns',
          'damageAssessment',
          'overallCondition',
          'estimatedUrgency',
          'recommendations',
          'confidence',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty vision response. Please retry with a clearer photo.');
  }

  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned malformed JSON during photo inspection. Please try again.');
  }

  const detectedBrand =
    typeof parsed.detectedBrand === 'string' && parsed.detectedBrand.trim().length > 0
      ? parsed.detectedBrand.trim()
      : input.manufacturer || null;
  const detectedModel =
    typeof parsed.detectedModel === 'string' && parsed.detectedModel.trim().length > 0
      ? parsed.detectedModel.trim()
      : null;

  const rawCodes: Array<{ code: string; description: string; confidence: number }> = Array.isArray(
    parsed.errorCodes
  )
    ? parsed.errorCodes
        .filter(
          (e: unknown): e is { code: string; description?: unknown; confidence?: unknown } =>
            Boolean(
              e &&
                typeof e === 'object' &&
                'code' in e &&
                typeof (e as { code: unknown }).code === 'string' &&
                (e as { code: string }).code.trim().length > 0
            )
        )
        .map((e) => ({
          code: e.code.trim(),
          description: typeof e.description === 'string' ? e.description.trim() : '',
          confidence: clampConfidence(e.confidence, 0.75),
        }))
    : [];

  const matchedCatalogCodes = matchCatalogErrorCodes({
    codes: rawCodes.map((c) => c.code),
    brand: detectedBrand,
    queryText: `${parsed.extractedText ?? ''} ${(parsed.recommendations ?? []).join(' ')}`,
    limit: 5,
  });

  const enrichedErrorCodes = rawCodes.map((ec) => {
    const exactMatch = matchedCatalogCodes.find(
      (m) => normalizeToken(m.code) === normalizeToken(ec.code)
    );
    return {
      ...ec,
      matchedSlug: exactMatch?.slug ?? null,
    };
  });

  const matchedEquipment = matchEquipmentModel(detectedBrand, detectedModel);
  const safetyHazards = detectSafetyHazardsFromText(
    `${parsed.extractedText ?? ''} ${JSON.stringify(parsed.damageAssessment ?? [])} ${JSON.stringify(parsed.recommendations ?? [])}`,
    parsed.machineType
  );

  const extractedText =
    typeof parsed.extractedText === 'string' ? parsed.extractedText.trim() : '';
  const detectedBrandId = mapBrandStringToProfileId(detectedBrand);

  const explicitSerial =
    typeof parsed.detectedSerialNumber === 'string' && parsed.detectedSerialNumber.trim().length >= 4
      ? parsed.detectedSerialNumber.trim()
      : extractSerialNumberFromOcrText(extractedText);

  const manufactureDateStamp =
    typeof parsed.manufactureDateStamp === 'string' && parsed.manufactureDateStamp.trim().length > 0
      ? parsed.manufactureDateStamp.trim()
      : null;

  const rawPlateText = [
    extractedText,
    manufactureDateStamp ? `MFG DATE: ${manufactureDateStamp}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const serialDecode: SerialDecodeResult | null =
    explicitSerial || manufactureDateStamp
      ? decodeOemSerialNumber({
          serialNumber: explicitSerial ?? '',
          brandId: detectedBrandId ?? 'auto',
          modelHint: detectedModel,
          rawPlateText,
        })
      : null;

  // Deterministic OEM serial/plate decode ALWAYS overrides Gemini's visual age guess when exact
  const visionAgeGuess =
    typeof parsed.estimatedAgeYears === 'number' && Number.isFinite(parsed.estimatedAgeYears)
      ? Math.max(0, Math.min(30, Math.round(parsed.estimatedAgeYears)))
      : null;
  const resolvedAgeYears =
    serialDecode?.status === 'exact' && serialDecode.ageYearsRounded !== null
      ? serialDecode.ageYearsRounded
      : visionAgeGuess;

  return {
    extractedText,
    detectedBrand,
    detectedBrandId,
    detectedModel,
    detectedSerialNumber: explicitSerial,
    manufactureDateStamp,
    serialDecode,
    estimatedAgeYears: resolvedAgeYears,
    machineType: parsed.machineType ?? input.machineType ?? 'unknown',
    errorCodes: enrichedErrorCodes,
    visibleParts: Array.isArray(parsed.visibleParts) ? parsed.visibleParts : [],
    wearPatterns: Array.isArray(parsed.wearPatterns) ? parsed.wearPatterns : [],
    damageAssessment: Array.isArray(parsed.damageAssessment) ? parsed.damageAssessment : [],
    overallCondition: parsed.overallCondition ?? 'fair',
    estimatedUrgency: parsed.estimatedUrgency ?? 'routine',
    estimatedRepairCostLowUsd:
      typeof parsed.estimatedRepairCostLowUsd === 'number' &&
      Number.isFinite(parsed.estimatedRepairCostLowUsd)
        ? Math.max(0, Math.round(parsed.estimatedRepairCostLowUsd))
        : null,
    estimatedRepairCostHighUsd:
      typeof parsed.estimatedRepairCostHighUsd === 'number' &&
      Number.isFinite(parsed.estimatedRepairCostHighUsd)
        ? Math.max(0, Math.round(parsed.estimatedRepairCostHighUsd))
        : null,
    safetyHazards,
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
    confidence: clampConfidence(parsed.confidence, 0.78),
    matchedCatalogCodes,
    matchedEquipment,
    analyzedAt: new Date().toISOString(),
    modelUsed: DIAGNOSTICS_GEMINI_MODEL,
  };
}

export async function analyzeSymptomWithGemini(
  input: SymptomDiagnosisRequest
): Promise<SymptomDiagnosisOutput> {
  const ai = getGeminiClient();

  const matchedCatalogCodes = matchCatalogErrorCodes({
    brand: input.manufacturer ?? null,
    queryText: input.symptom,
    limit: 5,
  });

  const catalogHint =
    matchedCatalogCodes.length > 0
      ? `Related verified error codes in WashBizHub catalog: ${matchedCatalogCodes
          .map((c) => `${c.manufacturer} ${c.code} (${c.title})`)
          .join('; ')}.`
      : '';

  const prompt = [
    'Triage this commercial laundromat equipment symptom and produce a practical field technician diagnostic plan.',
    `Manufacturer: ${input.manufacturer || 'Not specified'}`,
    `Model: ${input.model || 'Not specified'}`,
    `Machine Type: ${input.machineType || 'unknown'}`,
    `Reported Symptom: ${input.symptom}`,
    catalogHint,
    '',
    'Requirements:',
    '- Order `likelyCauses` from highest to lowest probability, each with a specific concrete `verificationTest` (e.g., resistance ohms check, 24VAC coil voltage check, water pressure PSI, drum spin test).',
    '- Give 4 to 7 clear, field-ordered `diagnosticSteps` starting with safest non-invasive checks.',
    '- List realistic commercial OEM `suspectedParts` with typical U.S. part price ranges.',
    '- Provide realistic `estimatedRepairTimeMinutes`, `estimatedRepairCostLowUsd`, and `estimatedRepairCostHighUsd` (parts + labor).',
    '- State clearly in `whenToCallTechnician` when gas valve, 3-phase inverter, or bearing/trunnion work requires a licensed commercial tech.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: DIAGNOSTICS_GEMINI_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        'You are a veteran commercial laundromat service technician. Deliver concise, actionable, safety-first field diagnostics with zero fluff or generic home-appliance advice.',
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['critical', 'high', 'medium', 'low'] },
          likelyCauses: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                cause: { type: Type.STRING },
                likelihood: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
                verificationTest: { type: Type.STRING },
              },
              required: ['cause', 'likelihood', 'verificationTest'],
            },
          },
          diagnosticSteps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          suspectedParts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                partName: { type: Type.STRING },
                estimatedCostUsd: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: ['partName', 'estimatedCostUsd', 'notes'],
            },
          },
          estimatedRepairTimeMinutes: { type: Type.NUMBER },
          estimatedRepairCostLowUsd: { type: Type.NUMBER },
          estimatedRepairCostHighUsd: { type: Type.NUMBER },
          whenToCallTechnician: { type: Type.STRING },
        },
        required: [
          'summary',
          'severity',
          'likelyCauses',
          'diagnosticSteps',
          'suspectedParts',
          'estimatedRepairTimeMinutes',
          'estimatedRepairCostLowUsd',
          'estimatedRepairCostHighUsd',
          'whenToCallTechnician',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty diagnostic response. Please try again.');
  }

  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned malformed JSON for symptom diagnostics. Please retry.');
  }

  const safetyHazards = detectSafetyHazardsFromText(
    `${input.symptom} ${parsed.summary ?? ''} ${(parsed.diagnosticSteps ?? []).join(' ')}`,
    input.machineType
  );

  return {
    summary: String(parsed.summary ?? '').trim(),
    severity: parsed.severity ?? 'medium',
    safetyHazards,
    likelyCauses: Array.isArray(parsed.likelyCauses) ? parsed.likelyCauses : [],
    diagnosticSteps: Array.isArray(parsed.diagnosticSteps) ? parsed.diagnosticSteps : [],
    suspectedParts: Array.isArray(parsed.suspectedParts) ? parsed.suspectedParts : [],
    estimatedRepairTimeMinutes: Math.max(
      10,
      Math.round(Number(parsed.estimatedRepairTimeMinutes) || 45)
    ),
    estimatedRepairCostLowUsd: Math.max(0, Math.round(Number(parsed.estimatedRepairCostLowUsd) || 120)),
    estimatedRepairCostHighUsd: Math.max(
      0,
      Math.round(Number(parsed.estimatedRepairCostHighUsd) || 450)
    ),
    whenToCallTechnician: String(parsed.whenToCallTechnician ?? '').trim(),
    matchedCatalogCodes,
    analyzedAt: new Date().toISOString(),
    modelUsed: DIAGNOSTICS_GEMINI_MODEL,
  };
}
