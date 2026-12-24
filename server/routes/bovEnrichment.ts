import { Router, type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import {
  bovEnrichRequestSchema,
  type BovAiPreListingMove,
  type BovEnrichSellerContext,
  type BovEnrichmentResponse,
  type BovTelemetryRow,
} from '../../shared/schemas/bovEnrichment.ts';
import { extractUsStateCode, type UsStateCode } from '../../shared/schemas/underwritingIntel.ts';
import {
  classifyLocalVendCeiling,
  deriveTariffTierFromRates,
  deriveUtilityAuditThresholds,
  getStateMarketCalibration,
  getStateUtilityProfile,
  resolveUsStateCode,
  US_STATE_MARKET_CALIBRATION,
} from '../../shared/data/usMarketCalibration.ts';
import { runLiveDealDossierRecon, parseUsAddressParts } from '../dossier-recon.ts';
import { fetchCommercialUtilityRates } from '../services/eiaUtilityService.ts';
import { resolveMapsApiKeyCandidates } from '../cleanbi-maps.ts';
import { fetchDriveTime, type DriveTimeResult } from '../services/driveTime.ts';
import { evaluateAddressFreeGrade } from '../../src/engines/cleanbi-free-grade.ts';
import { cleanbiCompositeScore, cleanbiLetterGrade } from '../../shared/utils/cleanbiComposite.ts';
import { detectBuildingFormatAndSqFt } from '../../shared/schemas/dealScout.ts';

const ENRICH_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const GEMINI_TIMEOUT_MS = 7_500;
const GEMINI_QUOTA_COOLDOWN_MS = 15 * 60 * 1000; // Avoid hammering depleted billing keys
const GEMINI_MODEL = 'gemini-2.5-flash';

interface BaseCacheEntry {
  expiresAt: number;
  payload: Omit<BovEnrichmentResponse, 'aiPreListingMoves' | 'geminiLive'>;
}

interface GeminiCacheEntry {
  expiresAt: number;
  moves: BovAiPreListingMove[];
  live: boolean;
}

const baseEnrichCache = new Map<string, BaseCacheEntry>();
const geminiMovesCache = new Map<string, GeminiCacheEntry>();
const liveStateScanHits = new Map<string, number>();
let geminiQuotaCooldownUntil = 0;

function isQuotaOrBillingError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('402') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('prepayment credits') ||
    msg.includes('quota')
  );
}

function buildDeterministicPreListingMoves(
  base: Omit<BovEnrichmentResponse, 'aiPreListingMoves' | 'geminiLive'>,
  sellerContext?: BovEnrichSellerContext
): BovAiPreListingMove[] {
  if (
    !sellerContext ||
    typeof sellerContext.annualGrossRevenue !== 'number' ||
    sellerContext.annualGrossRevenue <= 0 ||
    typeof sellerContext.sellerReportedSde !== 'number' ||
    sellerContext.sellerReportedSde <= 0
  ) {
    return [];
  }
  const gross = Math.max(10_000, sellerContext.annualGrossRevenue);
  const sde = Math.max(1_000, sellerContext.sellerReportedSde);
  const rent = Math.max(0, sellerContext.annualRent ?? 0);
  const leaseBand = sellerContext.leaseTermBand ?? '10_15';
  const c = base.signals.catchment;
  const u = base.signals.utilitySolar;
  const b = base.signals.buildingLease;

  const moves: BovAiPreListingMove[] = [];

  if (leaseBand === 'under_7' || leaseBand === '7_10') {
    moves.push({
      priority: 1,
      title: 'Lock 10+ Year Assignable Lease Options Before Listing',
      timeframe: 'Days 1–45',
      estimatedCost: 3_500,
      estimatedEquityLift: Math.round(sde * 0.55),
      rationale: `Extending guaranteed transferable lease control to 10+ years unlocks SBA 7(a) bankability (local NNN benchmark $${b.benchmarkRentPerSqFtAnnual}/sq ft/yr) and expands qualified buyers ~3x.`,
      dataSources: ['SBA 7(a) SOP', 'Local NNN Benchmark'],
    });
  } else {
    const vendLift = Math.round(gross * (c.vendPriceCeilingIndex === 'Premium' ? 0.09 : 0.06));
    moves.push({
      priority: 1,
      title: `Calibrate Big-Washer Vend Pricing to ${c.vendPriceCeilingIndex} Market Ceiling`,
      timeframe: 'Days 1–30',
      estimatedCost: 1_200,
      estimatedEquityLift: Math.round(vendLift * 3.8),
      rationale: `With ${c.renterPct}% local renters and ${c.hudTwoBrFmr ? `$${c.hudTwoBrFmr.toLocaleString()}/mo HUD 2BR FMR` : `$${c.medianHouseholdIncome.toLocaleString()} median income`}, a $0.50–$0.75 lift on 40–80 lb washers drops ~85% straight to SDE.`,
      dataSources: ['Census ACS', 'HUD SAFMR'],
    });
  }

  const cardAuditLift = Math.round(sde * 0.35);
  moves.push({
    priority: 2,
    title: 'Package 12-Month Water CCF, Card Deposits & Tax Tie-Out',
    timeframe: 'Days 15–60',
    estimatedCost: 2_500,
    estimatedEquityLift: Math.max(25_000, cardAuditLift),
    rationale: `Reconciling municipal water CCF against Schedule C/1120-S and card-reader settlements eliminates cash-store buyer haircuts and supports a tighter ±8% bankable valuation band.`,
    dataSources: ['EIA/NREL Tariff', 'SBA Underwriting'],
  });

  const rentPct = gross > 0 ? (rent / gross) * 100 : 0;
  if (u.solarOffsetAnnualUsd && u.solarOffsetAnnualUsd >= 6_000) {
    moves.push({
      priority: 3,
      title: 'Document Utility Audit & Solar / High-Spin Efficiency Upside',
      timeframe: 'Days 30–90',
      estimatedCost: 4_000,
      estimatedEquityLift: Math.round(u.solarOffsetAnnualUsd * 3.5),
      rationale: `At ${u.electricCentsPerKwh.toFixed(1)}¢/kWh (${u.tariffTier}), documenting ~${u.solarOffsetAnnualUsd.toLocaleString()}/yr roof solar offset or 200G extraction savings protects net margin against tariff creep.`,
      dataSources: ['EIA/NREL Tariff', 'Google Solar API'],
    });
  } else {
    moves.push({
      priority: 3,
      title: rentPct > 20 ? 'Negotiate Rent / CAM Cap & Launch Drop-Off WDF' : 'Add Structured Wash-Dry-Fold Counter (115+ lbs/Shift)',
      timeframe: 'Days 30–90',
      estimatedCost: 6_500,
      estimatedEquityLift: Math.round(gross * 0.12 * 3.2),
      rationale: `${c.wdfDemandTier} local WDF demand (${c.renterPct}% renters) supports $1.85–$2.25/lb drop-off revenue on existing rent & utilities once volume clears the 115 lbs/shift labor break-even.`,
      dataSources: ['Census ACS', 'WDF Economics'],
    });
  }

  return moves.slice(0, 3);
}

function recordStateUnderwritingHit(stateCode: string): void {
  const code = stateCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return;
  liveStateScanHits.set(code, (liveStateScanHits.get(code) ?? 0) + 1);
}

/**
 * State market model for the advisory page. Returns modeled benchmarks only (typical multiple,
 * SBA-financed share, days to LOI, active metros). It deliberately exposes no buyer counts or
 * audit counts: the calibration table's buyer and scan figures are internal model weights, not
 * live data, and must never be shown as real activity.
 */
function buildStateDemandTelemetry(rawState?: string, rawCity?: string) {
  const resolved = resolveUsStateCode(rawState) ?? 'TX';
  const totalLiveSessionScans = Array.from(liveStateScanHits.values()).reduce((s, n) => s + n, 0);
  const preset = US_STATE_MARKET_CALIBRATION[resolved];

  return {
    stateCode: resolved,
    stateName: preset.stateName,
    focusMetro: rawCity?.trim() || preset.hotMetros[0],
    medianMultipleRange: preset.medianMultipleRange,
    sbaEligibleDemandSharePct: preset.sbaDemandSharePct,
    avgDaysToLoi: preset.avgDaysToLoi,
    hotMetros: preset.hotMetros,
    liveSessionUnderwrites: totalLiveSessionScans,
    isModeledBenchmark: true as const,
    updatedAt: new Date().toISOString(),
  };
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function estimateBenchmarkRentPerSqFt(state: string, medianIncome: number): number {
  const cal = getStateMarketCalibration(state);
  if (cal) {
    const incomeRatio = clamp(medianIncome / Math.max(40_000, cal.baselineMedianIncome), 0.82, 1.32);
    return Math.round(cal.retailNnnRentPerSqFt * incomeRatio);
  }
  const base = 20;
  const incomeAdj = medianIncome >= 80_000 ? 5 : medianIncome >= 60_000 ? 2 : 0;
  return base + incomeAdj;
}

/**
 * Parses a Perplexity Sonar NNN rent string like "$24–$32/sq ft NNN" into a numeric annual midpoint.
 */
function parsePerplexityRentMidpoint(rentRange: string | null | undefined): number | null {
  if (!rentRange) return null;
  const matches = rentRange.match(/\$?\s*(\d{1,3}(?:\.\d{1,2})?)/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches
    .map((m) => Number.parseFloat(m.replace(/[^0-9.]/g, '')))
    .filter((n) => Number.isFinite(n) && n >= 8 && n <= 120);
  if (nums.length === 0) return null;
  if (nums.length === 1) return Math.round(nums[0]);
  return Math.round((nums[0] + nums[1]) / 2);
}

/**
 * Server-side Gemini 4 Hydrogen strategist synthesizing live 10-API telemetry
 * into 3 store-specific Pre-Listing Value-Add Moves with quantified dollar gains.
 */
async function synthesizeGeminiPreListingMoves(
  base: Omit<BovEnrichmentResponse, 'aiPreListingMoves' | 'geminiLive'>,
  sellerContext?: BovEnrichSellerContext
): Promise<{ moves: BovAiPreListingMove[]; live: boolean }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { moves: [], live: false };
  }

  if (
    !sellerContext ||
    typeof sellerContext.annualGrossRevenue !== 'number' ||
    sellerContext.annualGrossRevenue <= 0 ||
    typeof sellerContext.sellerReportedSde !== 'number' ||
    sellerContext.sellerReportedSde <= 0
  ) {
    return { moves: [], live: false };
  }

  const gross = sellerContext.annualGrossRevenue;
  const sde = sellerContext.sellerReportedSde;
  const rent = Math.max(0, sellerContext.annualRent ?? 0);
  const utilities = Math.max(0, sellerContext.annualUtilities ?? 0);
  const leaseBand = sellerContext.leaseTermBand ?? '10_15';
  const dealStructure = sellerContext.dealStructure ?? 'business_only';

  const cacheKey = [
    base.inputAddress.toLowerCase(),
    Math.round(gross / 25_000),
    Math.round(sde / 15_000),
    Math.round(rent / 6_000),
    Math.round(utilities / 6_000),
    leaseBand,
    dealStructure,
  ].join('|');

  const now = Date.now();
  const cached = geminiMovesCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { moves: cached.moves, live: cached.live };
  }

  if (now < geminiQuotaCooldownUntil) {
    const fallbackMoves = buildDeterministicPreListingMoves(base, sellerContext);
    geminiMovesCache.set(cacheKey, {
      expiresAt: now + ENRICH_CACHE_TTL_MS,
      moves: fallbackMoves,
      live: false,
    });
    return { moves: fallbackMoves, live: false };
  }

  const rentPct = gross > 0 ? ((rent / gross) * 100).toFixed(1) : '0.0';
  const utilPct = gross > 0 ? ((utilities / gross) * 100).toFixed(1) : '0.0';
  const c = base.signals.catchment;
  const r = base.signals.rivalPressure;
  const u = base.signals.utilitySolar;
  const b = base.signals.buildingLease;

  const prompt = [
    `You are Nick Kremers' institutional commercial laundromat BOV & exit strategist at Grand Stage Exits.`,
    `Given the live property telemetry and seller baseline below, return EXACTLY 3 specific, high-ROI "Pre-Listing Value-Add Moves" that maximize sale price over the next 90–180 days before listing.`,
    `Cite exact figures from the telemetry whenever relevant (HUD 2BR FMR, NREL electric tariff, Google Solar annual offset & building sq ft, Perplexity NNN $/sq ft, competitor count/ratings, lease band, utility %).`,
    `Keep each title under 75 characters and each rationale to 1–2 direct operator sentences with concrete math.`,
    ``,
    `STORE & TELEMETRY:`,
    `- Address: ${base.formattedAddress}`,
    `- Demand & Pricing Power (${c.indexScore}/100): ${c.renterPct}% renters, $${c.medianHouseholdIncome.toLocaleString()} median income, Walk Score ${c.walkScore ?? 'N/A'}, Transit ${c.transitScore ?? 'N/A'}, HUD 1BR/2BR FMR ${c.hudOneBrFmr ? `$${c.hudOneBrFmr}` : 'N/A'}/${c.hudTwoBrFmr ? `$${c.hudTwoBrFmr}` : 'N/A'} (${c.vendPriceCeilingIndex} vend ceiling, ${c.wdfDemandTier} WDF demand).`,
    `- Competitive Moat (${r.indexScore}/100): ${r.competitorsWithin1Mile} rivals in 1 mi, ${r.competitorsWithin3Miles} in 3 mi, ${r.competitorsWithin5Miles} in 5 mi, avg rival rating ${r.avgRivalRating ?? 'N/A'}★, nearest top rival ${r.nearestTopRivalName ?? 'N/A'} (${r.nearestTopRivalDriveMinutes ?? 'N/A'} min drive).`,
    `- Utility & Solar Audit (${u.indexScore}/100): ${u.electricCentsPerKwh}¢/kWh electric (${u.tariffTier}), $${u.gasDollarsPerMcf}/Mcf gas, Roof Solar potential ${u.solarPotentialKw ?? 'N/A'} kW / $${u.solarOffsetAnnualUsd?.toLocaleString() ?? 'N/A'}/yr offset.`,
    `- Building & Lease Comps (${b.indexScore}/100): ${b.buildingSqFt ? `${b.buildingSqFt.toLocaleString()} sq ft (${b.buildingFormat ?? 'commercial'} via Google Solar)` : 'Sq ft benchmarked'}, Local NNN Benchmark $${b.benchmarkRentPerSqFtAnnual}/sq ft/yr${b.perplexityRentRange ? ` (Perplexity: ${b.perplexityRentRange})` : ''}.`,
    `- Seller Baseline: Gross $${Math.round(gross).toLocaleString()}/yr, Reported SDE $${Math.round(sde).toLocaleString()}/yr, Rent $${Math.round(rent).toLocaleString()}/yr (${rentPct}% of gross), Utilities $${Math.round(utilities).toLocaleString()}/yr (${utilPct}% of gross), Lease Band ${leaseBand}, Deal Structure ${dealStructure}.`,
  ].join('\n');

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), GEMINI_TIMEOUT_MS)
    );

    const response = await Promise.race([
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              moves: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    timeframe: { type: Type.STRING },
                    estimatedCost: { type: Type.NUMBER },
                    estimatedEquityLift: { type: Type.NUMBER },
                    rationale: { type: Type.STRING },
                    dataSources: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: [
                    'title',
                    'timeframe',
                    'estimatedCost',
                    'estimatedEquityLift',
                    'rationale',
                    'dataSources',
                  ],
                },
              },
            },
            required: ['moves'],
          },
        },
      }),
      timeoutPromise,
    ]);

    if (!response || !response.text) {
      return { moves: [], live: false };
    }

    const parsed = JSON.parse(response.text) as {
      moves?: Array<{
        title?: string;
        timeframe?: string;
        estimatedCost?: number;
        estimatedEquityLift?: number;
        rationale?: string;
        dataSources?: string[];
      }>;
    };

    const rawMoves = Array.isArray(parsed.moves) ? parsed.moves : [];
    const cleaned: BovAiPreListingMove[] = rawMoves
      .slice(0, 3)
      .filter((m) => typeof m.title === 'string' && m.title.trim().length >= 5)
      .map((m, idx) => ({
        priority: (idx + 1) as 1 | 2 | 3,
        title: String(m.title).trim().slice(0, 110),
        timeframe: String(m.timeframe || 'Days 1–90').trim().slice(0, 32),
        estimatedCost: Math.max(0, Math.min(250_000, Math.round(Number(m.estimatedCost) || 0))),
        estimatedEquityLift: Math.max(
          5_000,
          Math.min(1_000_000, Math.round(Number(m.estimatedEquityLift) || 25_000))
        ),
        rationale: String(m.rationale || '').trim().slice(0, 420),
        dataSources: Array.isArray(m.dataSources)
          ? m.dataSources
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 4)
          : ['10-API Triangulation'],
      }));

    if (cleaned.length > 0) {
      geminiMovesCache.set(cacheKey, {
        expiresAt: now + ENRICH_CACHE_TTL_MS,
        moves: cleaned,
        live: true,
      });
      return { moves: cleaned, live: true };
    }

    const fallbackMoves = buildDeterministicPreListingMoves(base, sellerContext);
    return { moves: fallbackMoves, live: false };
  } catch (err) {
    if (isQuotaOrBillingError(err)) {
      geminiQuotaCooldownUntil = Date.now() + GEMINI_QUOTA_COOLDOWN_MS;
    }
    const fallbackMoves = buildDeterministicPreListingMoves(base, sellerContext);
    geminiMovesCache.set(cacheKey, {
      expiresAt: Date.now() + ENRICH_CACHE_TTL_MS,
      moves: fallbackMoves,
      live: false,
    });
    return { moves: fallbackMoves, live: false };
  }
}

const inFlightBaseEnrich = new Map<
  string,
  Promise<Omit<BovEnrichmentResponse, 'aiPreListingMoves' | 'geminiLive'>>
>();

function normalizeEnrichCacheKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/,?\s*(?:usa|united states)$/i, '')
    .replace(/\b(\d{5})-\d{4}\b/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function runSilentBovEnrichment(
  rawAddress: string,
  sellerContext?: BovEnrichSellerContext,
  fetchImpl: typeof fetch = fetch
): Promise<BovEnrichmentResponse> {
  const cleanAddr = rawAddress.trim();
  const cacheKey = normalizeEnrichCacheKey(cleanAddr);
  const now = Date.now();
  const cachedBase = baseEnrichCache.get(cacheKey);

  let basePayload: Omit<BovEnrichmentResponse, 'aiPreListingMoves' | 'geminiLive'>;
  let wasCached = false;

  if (cachedBase && cachedBase.expiresAt > now) {
    basePayload = cachedBase.payload;
    wasCached = true;
  } else if (inFlightBaseEnrich.has(cacheKey)) {
    basePayload = await inFlightBaseEnrich.get(cacheKey)!;
    wasCached = true;
  } else {
    let resolveInFlight!: (val: Omit<BovEnrichmentResponse, 'aiPreListingMoves' | 'geminiLive'>) => void;
    let rejectInFlight!: (err: unknown) => void;
    const inflightPromise = new Promise<Omit<BovEnrichmentResponse, 'aiPreListingMoves' | 'geminiLive'>>(
      (res, rej) => {
        resolveInFlight = res;
        rejectInFlight = rej;
      }
    );
    inFlightBaseEnrich.set(cacheKey, inflightPromise);
    try {
    // Every configured Maps key, tried in order: one key can be restricted while another works
    const mapsKeys = resolveMapsApiKeyCandidates();
    const mapsKey = mapsKeys[0] ?? '';
    const baseline = evaluateAddressFreeGrade(cleanAddr);
    const initialState = extractUsStateCode(cleanAddr) ?? parseUsAddressParts(cleanAddr).state;
    const hasPerplexityKey = Boolean(process.env.PERPLEXITY_API_KEY?.trim());

    // Run ALL configured providers in parallel with Promise.allSettled (never fails if one provider lacks coverage)
    const [reconSettled, eiaSettled] = await Promise.allSettled([
      runLiveDealDossierRecon(
        cleanAddr,
        {
          googleMapsApiKey: mapsKey,
          googleMapsApiKeys: mapsKeys,
          streetViewStaticApiKey: process.env.STREET_VIEW_STATIC_API_KEY?.trim() || mapsKey,
          mapsStaticApiKey: process.env.MAPS_STATIC_API_KEY?.trim() || mapsKey,
          aerialViewApiKey: process.env.AERIAL_VIEW_API_KEY?.trim() || mapsKey,
          solarApiKey: process.env.SOLAR_API_KEY?.trim() || mapsKey,
          censusApiKey: process.env.CENSUS_API_KEY?.trim(),
          hudApiKey: process.env.HUD_API_KEY?.trim(),
          walkScoreApiKey: process.env.WALK_SCORE_API_KEY?.trim(),
          utilityRateApiKey: (process.env.UTILITY_RATE_API_KEY || process.env.NREL_API_KEY || '').trim(),
          attomApiKey: process.env.ATTOM_API_KEY?.trim(),
          perplexityApiKey: process.env.PERPLEXITY_API_KEY?.trim(),
        },
        { includePerplexityResearch: hasPerplexityKey, fetchImpl }
      ),
      initialState
        ? fetchCommercialUtilityRates(initialState, {
            apiKey: process.env.EIA_API_KEY?.trim(),
            fetchImpl,
          })
        : Promise.resolve(null),
    ]);

    const recon = reconSettled.status === 'fulfilled' ? reconSettled.value : null;
    let eia = eiaSettled.status === 'fulfilled' ? (eiaSettled.value?.data ?? null) : null;

    const formattedAddress = recon?.formattedAddress || baseline.normalizedAddress || cleanAddr;
    const parsed = parseUsAddressParts(formattedAddress);
    const resolvedStateCode: UsStateCode | null =
      resolveUsStateCode(recon?.state) ??
      resolveUsStateCode(parsed.state) ??
      resolveUsStateCode(formattedAddress) ??
      resolveUsStateCode(cleanAddr);
    const resolvedState =
      resolvedStateCode ||
      recon?.state ||
      parsed.state ||
      extractUsStateCode(formattedAddress) ||
      initialState ||
      '';
    const stateCal = resolvedStateCode ? US_STATE_MARKET_CALIBRATION[resolvedStateCode] : null;

    // Secondary EIA fetch if state resolved after geocoding
    if (!eia && resolvedState && process.env.EIA_API_KEY?.trim()) {
      try {
        const eiaRes = await fetchCommercialUtilityRates(resolvedState, {
          apiKey: process.env.EIA_API_KEY?.trim(),
          fetchImpl,
        });
        eia = eiaRes.data;
      } catch {
        eia = null;
      }
    }

    // Distance Matrix: live drive time to nearest 4.0★+ rival laundromat
    const competitors = recon?.cleanbi?.competitors ?? [];
    const topRatedRivals = competitors
      .filter((c) => (c.rating ?? 0) >= 4.0 && Number.isFinite(c.lat) && Number.isFinite(c.lng))
      .sort((a, b) => a.distanceMiles - b.distanceMiles);
    const nearestTopRival = topRatedRivals[0] ?? competitors[0] ?? null;

    let distanceResult: DriveTimeResult = { driveMinutes: null, driveMiles: null, live: false, provider: null };
    if (
      recon?.coordinates &&
      nearestTopRival &&
      Number.isFinite(nearestTopRival.lat) &&
      Number.isFinite(nearestTopRival.lng) &&
      mapsKeys.length > 0
    ) {
      distanceResult = await fetchDriveTime(
        recon.coordinates,
        { lat: nearestTopRival.lat, lng: nearestTopRival.lng },
        mapsKeys,
        fetchImpl
      );
    }

    const telemetryRows: BovTelemetryRow[] = [];
    let liveProvidersCount = 0;

    // ------------------------------------------------------------------
    // INDEX 1: Demand & Pricing Power (Census ACS + HUD SAFMR + Walk Score)
    // ------------------------------------------------------------------
    const censusData = recon?.census?.status === 'live' ? recon.census.data : null;
    const hudData = recon?.hudSafmr?.status === 'live' ? recon.hudSafmr.data : null;
    const walkData = recon?.walkScore?.status === 'live' ? recon.walkScore.data : null;

    if (censusData) liveProvidersCount += 1;
    if (hudData && (hudData.twoBr || hudData.oneBr)) liveProvidersCount += 1;
    if (walkData && typeof walkData.walkScore === 'number') liveProvidersCount += 1;

    // 1-mile ACS block-group ring when live; otherwise the state averages (labeled as such)
    const renterPct = censusData?.renterOccupiedPercent ?? baseline.renterDensityPercent;
    const acsIncome = censusData?.medianHouseholdIncome ?? null;
    const medianIncome: number = acsIncome !== null && acsIncome > 0 ? acsIncome : baseline.medianHouseholdIncome;
    const population1Mile = censusData && censusData.totalPopulation > 0 ? censusData.totalPopulation : null;
    const population3Mile = censusData?.population3Mile ?? null;
    const multifamily5PlusPct = censusData?.multifamily5PlusPct ?? null;
    const demographicsVintage = censusData?.datasetYear ?? 'State benchmark';
    const walkScore = walkData?.walkScore ?? null;
    const transitScore = walkData?.transitScore ?? null;
    const walkDescription =
      walkData?.walkDescription || (walkScore !== null ? 'Verified Walk Score' : 'Metro benchmark');

    const hudOneBrFmr = hudData?.oneBr ?? null;
    const hudTwoBrFmr = hudData?.twoBr ?? null;
    const hudAreaName = hudData?.areaName ?? null;
    const hudLive = Boolean(hudData && (hudTwoBrFmr || hudOneBrFmr));

    const vendPriceCeilingIndex = classifyLocalVendCeiling({
      hudTwoBrFmr,
      medianIncome,
      stateCode: resolvedStateCode,
    });

    const stateIncomeBase = stateCal?.baselineMedianIncome ?? 70_000;
    const stateRenterBase = stateCal?.baselineRenterPct ?? 40;
    const wdfDemandTier: 'High' | 'Moderate' | 'Standard' =
      (medianIncome >= Math.min(68_000, stateIncomeBase * 0.95) &&
        renterPct >= Math.min(44, stateRenterBase)) ||
      vendPriceCeilingIndex === 'Premium'
        ? 'High'
        : medianIncome >= Math.min(48_000, stateIncomeBase * 0.72) && renterPct >= 28
          ? 'Moderate'
          : 'Standard';

    const catchmentLiveSources: string[] = [];
    if (censusData) catchmentLiveSources.push('U.S. Census ACS');
    if (hudLive) catchmentLiveSources.push('HUD FMR');
    if (walkData && walkScore !== null) catchmentLiveSources.push('Walk Score');

    // Dual-Mode Nationwide Catchment Scoring (50 States + DC):
    // - Urban Pedestrian Mode (walkScore >= 65): weights walkability, transit, and dense renter ratio.
    // - Suburban / Regional Drive-Up Mode (walkScore < 65 or null): calibrates renter share against
    //   the state's own renter baseline + 1-mile ACS population so strip-center laundromats in
    //   Midwest, South, Mountain West, and rural markets score accurately alongside coastal cities.
    const isUrbanPedestrian = walkScore !== null && walkScore >= 65;
    const hudPricingSubScore =
      vendPriceCeilingIndex === 'Premium' ? 16 : vendPriceCeilingIndex === 'Strong' ? 13 : 9;
    const incomeSweetSpotBonus =
      medianIncome >= Math.min(38_000, stateIncomeBase * 0.6) &&
      medianIncome <= Math.max(95_000, stateIncomeBase * 1.35)
        ? 12
        : 7;

    let catchmentIndexScore: number;
    if (isUrbanPedestrian) {
      const renterSubScore = clamp((renterPct / 68) * 42, 12, 42);
      const walkSubScore = clamp(
        (walkScore / 100) * 24 + (transitScore ? (transitScore / 100) * 6 : 0),
        12,
        30
      );
      catchmentIndexScore = Math.round(
        clamp(renterSubScore + walkSubScore + hudPricingSubScore + incomeSweetSpotBonus, 38, 98)
      );
    } else {
      const targetSuburbanRenter = clamp(stateRenterBase + 8, 38, 56);
      const suburbanRenterSubScore = clamp((renterPct / targetSuburbanRenter) * 40, 15, 40);
      // Rule of thumb: a self-serve store wants ~12,000+ residents within 1 mile (5,000+ in rural markets).
      // Unknown population scores the midpoint rather than an assumed figure.
      const popTarget1Mile = stateCal?.marketArchetype === 'rural_regional' ? 5_000 : 12_000;
      const drivePopSubScore =
        population1Mile === null ? 17 : clamp((population1Mile / popTarget1Mile) * 24, 10, 24);
      const driveIngressBonus = walkScore !== null && walkScore >= 45 ? 4 : 2;
      catchmentIndexScore = Math.round(
        clamp(
          suburbanRenterSubScore +
            drivePopSubScore +
            driveIngressBonus +
            hudPricingSubScore +
            incomeSweetSpotBonus,
          45,
          94
        )
      );
    }

    telemetryRows.push({
      provider: 'U.S. Census ACS',
      signal: 'Renter Density, Income & Population (1 & 3 mi)',
      value: censusData
        ? `1 mi: ${population1Mile?.toLocaleString() ?? 'N/A'} residents · ${Math.round(renterPct)}% renters${
            censusData.renterOccupiedPercent === null ? ' (state avg)' : ''
          } · $${Math.round(medianIncome).toLocaleString()} median${acsIncome !== null && acsIncome > 0 ? '' : ' (state avg)'}${multifamily5PlusPct !== null ? ` · ${multifamily5PlusPct}% in 5+ unit buildings` : ''}${population3Mile !== null ? ` | 3 mi: ${population3Mile.toLocaleString()} residents` : ''} (${demographicsVintage})`
        : `State averages: ${Math.round(renterPct)}% renters · $${Math.round(medianIncome).toLocaleString()} median (no address-level Census data)`,
      status: censusData ? 'live' : 'benchmark',
    });
    telemetryRows.push({
      provider: 'HUD Fair Market Rent',
      signal: '1BR/2BR Fair Market Rent (Vend Ceiling)',
      value: hudLive
        ? `${hudOneBrFmr ? `$${hudOneBrFmr.toLocaleString()}` : 'N/A'} 1BR · ${hudTwoBrFmr ? `$${hudTwoBrFmr.toLocaleString()}` : 'N/A'} 2BR, ${hudAreaName ?? 'local area'} (${vendPriceCeilingIndex} vend ceiling)`
        : `${vendPriceCeilingIndex} vend ceiling · ${wdfDemandTier} WDF tier (income proxy)`,
      status: hudLive ? 'live' : 'benchmark',
    });
    telemetryRows.push({
      provider: 'Walk Score & Transit',
      signal: 'Foot-Traffic & Ingress Score',
      value:
        walkScore !== null
          ? `${walkScore}/100 Walk${transitScore !== null ? ` · ${transitScore}/100 Transit` : ''} (${walkDescription})`
          : 'Using renter-corridor baseline',
      status: walkScore !== null ? 'live' : 'benchmark',
    });

    // ------------------------------------------------------------------
    // INDEX 2: Competitive Moat & Ingress (Google Maps Places + Distance Matrix + Aerial View 3D)
    // ------------------------------------------------------------------
    const placesLive = Boolean(recon?.cleanbi?.enrichmentMode === 'live_google_maps' || competitors.length > 0);
    const aerialData = recon?.aerialView?.status === 'live' ? recon.aerialView.data : null;
    const streetData = recon?.streetView?.status === 'live' ? recon.streetView.data : null;

    if (placesLive || distanceResult.live) liveProvidersCount += 1;
    if (aerialData || streetData) liveProvidersCount += 1;

    const radiusCounts = recon?.cleanbi?.radiusCounts ?? null;
    const competitorCountsCapped = Boolean(recon?.cleanbi?.competitorScan?.capped);
    // Live Google Places counts only. With no scan the counts stay null and the index stays neutral.
    const competitorsWithin1Mile: number | null = placesLive
      ? (radiusCounts?.within1Mile ?? competitors.filter((c) => c.distanceMiles <= 1.0).length)
      : null;
    const competitors15: number | null = placesLive
      ? competitors.filter((c) => c.distanceMiles <= 1.5).length
      : null;
    const competitorsWithin3Miles: number | null = placesLive
      ? (radiusCounts?.within3Miles ?? competitors.filter((c) => c.distanceMiles <= 3.0).length)
      : null;
    const competitorsWithin5Miles: number | null = placesLive
      ? (radiusCounts?.within5Miles ?? competitors.length)
      : null;
    const totalNearby: number | null = placesLive ? competitors.length : null;

    const ratedCompetitors = competitors.filter(
      (c) => typeof c.rating === 'number' && Number.isFinite(c.rating) && c.rating > 0
    );
    const avgRivalRating =
      ratedCompetitors.length > 0
        ? Number(
            (
              ratedCompetitors.reduce((sum, c) => sum + (c.rating ?? 0), 0) /
              ratedCompetitors.length
            ).toFixed(2)
          )
        : null;

    // Drive time only from a live routing call; straight-line distance is reported separately
    const nearestDriveMin = distanceResult.driveMinutes;
    const nearestDistMiles =
      distanceResult.driveMiles ??
      (nearestTopRival ? Number(nearestTopRival.distanceMiles.toFixed(1)) : null);

    const pressureLabel: BovEnrichmentResponse['signals']['rivalPressure']['pressureLabel'] =
      competitors15 === null
        ? 'Not Scanned'
        : competitors15 <= 2
          ? 'Low Pressure'
          : competitors15 <= 4
            ? 'Moderate Pressure'
            : 'High Saturation';

    const weakRivalsBonus = avgRivalRating !== null && avgRivalRating < 3.9 ? 6 : 0;
    const rivalIndexScore =
      competitors15 === null || competitorsWithin3Miles === null
        ? 60
        : Math.round(
            clamp(
              90 -
                competitors15 * 10 -
                Math.max(0, competitorsWithin3Miles - 5) * 2 +
                (nearestDriveMin && nearestDriveMin >= 6 ? 8 : 0) +
                weakRivalsBonus,
              28,
              96
            )
          );

    telemetryRows.push({
      provider: 'Google Maps Places & Routes',
      signal: '1/3/5-mi Competitive Moat & Drive Time',
      value: !placesLive
        ? 'Competitor scan unavailable for this address (not scored)'
        : nearestTopRival
          ? `${competitorsWithin1Mile}/${competitorsWithin3Miles}/${competitorsWithin5Miles}${competitorCountsCapped ? '+' : ''} rivals (1/3/5 mi)${avgRivalRating ? ` · ${avgRivalRating}★ avg` : ''} · Nearest ${nearestTopRival.name} (${nearestDriveMin !== null ? `${nearestDriveMin} min drive` : `${nearestTopRival.distanceMiles.toFixed(1)} mi`})`
          : `${competitorsWithin1Mile}/${competitorsWithin3Miles}/${competitorsWithin5Miles} rivals (1/3/5 mi)`,
      status: placesLive ? 'live' : 'benchmark',
    });
    telemetryRows.push({
      provider: 'Google Aerial View 3D & Street View',
      signal: 'Visual Ingress & Roofline Recon',
      value: aerialData?.aerialVideoUrl
        ? '3D Aerial flyover + Satellite recon attached'
        : aerialData?.satelliteImageDataUrl || streetData?.imageDataUrl
          ? `${aerialData?.satelliteImageDataUrl ? 'Satellite' : ''}${aerialData?.satelliteImageDataUrl && streetData?.imageDataUrl ? ' + ' : ''}${streetData?.imageDataUrl ? 'Street View' : ''} visual recon attached`
          : 'Standard satellite map links ready',
      status: aerialData || streetData ? 'live' : 'benchmark',
    });

    // ------------------------------------------------------------------
    // INDEX 3: Utility & Margin Audit (NREL Utility Rates + EIA + Google Solar)
    // ------------------------------------------------------------------
    const solarData = recon?.solar?.status === 'live' ? recon.solar.data : null;
    const nrelData = recon?.utilityRates?.status === 'live' ? recon.utilityRates.data : null;
    const eiaLive = Boolean(eia && (eia.source === 'eia_live' || eia.source === 'eia_partial_live'));
    // NREL identifies the serving utility; its rate table dates from 2012, so the rate itself
    // always comes from the current EIA state commercial average (or the published EIA baseline).
    const nrelLive = Boolean(nrelData?.utilityName);

    if (eiaLive) liveProvidersCount += 1;
    if (solarData) liveProvidersCount += 1;

    const stateUtilityFallback = getStateUtilityProfile(resolvedStateCode || formattedAddress);
    const electricCents = eia?.electricCentsPerKwh ?? stateUtilityFallback.electricCentsPerKwh;
    const gasDollarsMcf =
      eia?.gasDollarsPerMcf ?? stateUtilityFallback.gasDollarsPerMcf;

    const tariffTier = deriveTariffTierFromRates(electricCents, gasDollarsMcf);
    const utilityAuditBounds = deriveUtilityAuditThresholds(tariffTier);

    const solarPotentialKw = solarData
      ? Number(((solarData.maxArrayPanelsCount * 0.4) || (solarData.yearlyEnergyKwh / 1450)).toFixed(1))
      : null;
    const solarYearlyKwh = solarData?.yearlyEnergyKwh ?? null;
    const solarOffsetAnnualUsd =
      solarYearlyKwh !== null ? Math.round(solarYearlyKwh * (electricCents / 100)) : null;
    const solarTier: 'High Solar Offset' | 'Moderate Solar Offset' | 'Standard Roof' =
      solarOffsetAnnualUsd !== null && solarOffsetAnnualUsd >= 12_000
        ? 'High Solar Offset'
        : solarOffsetAnnualUsd !== null && solarOffsetAnnualUsd >= 5_000
          ? 'Moderate Solar Offset'
          : 'Standard Roof';

    const utilitySolarIndexScore = Math.round(
      clamp(
        (tariffTier === 'Low Tariff' ? 84 : tariffTier === 'Moderate Tariff' ? 72 : 56) +
          (solarTier === 'High Solar Offset' ? 12 : solarTier === 'Moderate Solar Offset' ? 6 : 0),
        35,
        96
      )
    );

    telemetryRows.push({
      provider: 'U.S. EIA Commercial Rates',
      signal: 'Commercial Electric & Gas (state average)',
      value: `${electricCents.toFixed(1)}¢/kWh electric${eia?.electricPeriod ? ` (${eia.electricPeriod})` : ''} · $${gasDollarsMcf.toFixed(2)}/Mcf gas${eia?.gasPeriod ? ` (${eia.gasPeriod})` : ''} · ${tariffTier}${nrelData?.utilityName ? ` · Serving utility: ${nrelData.utilityName}` : ''}`,
      status: eiaLive ? 'live' : 'benchmark',
    });
    telemetryRows.push({
      provider: 'Google Solar API',
      signal: 'Roof Solar kW Offset Potential',
      value:
        solarPotentialKw !== null && solarOffsetAnnualUsd !== null
          ? `${solarPotentialKw} kW array · Est. $${solarOffsetAnnualUsd.toLocaleString()}/yr offset (${solarTier})`
          : `${solarTier} (roof telemetry pending solar coverage)`,
      status: solarData ? 'live' : 'benchmark',
    });

    // ------------------------------------------------------------------
    // INDEX 4: Building Footprint & Retail NNN Comps (Google Solar + Google Places + Perplexity Sonar)
    // ------------------------------------------------------------------
    const perplexityData =
      recon?.perplexityResearch?.status === 'live' ? recon.perplexityResearch.data : null;

    const footprintAnalysis = detectBuildingFormatAndSqFt({
      address: formattedAddress,
      roofAreaSqFt: solarData?.roofAreaSqFt ?? null,
    });
    const solarFootprintLive = Boolean(solarData && solarData.roofAreaSqFt > 0);

    // ATTOM county records (when ATTOM_API_KEY is set) beat the roof-footprint estimate
    const attomData = recon?.attomParcel?.status === 'live' ? recon.attomParcel.data : null;
    const attomSqFt =
      attomData && typeof attomData.buildingSqFt === 'number' && attomData.buildingSqFt > 0
        ? Math.round(attomData.buildingSqFt)
        : null;
    const buildingSqFt = attomSqFt ?? footprintAnalysis.estimatedSqFt;
    const yearBuilt: number | null = attomData?.yearBuilt ?? null;
    const perplexityRentRange = perplexityData?.retailNnnRentRange ?? null;
    const perplexityHasLiveComps = Boolean(
      perplexityData && perplexityRentRange && perplexityRentRange.trim().length > 0
    );
    const perplexityMidpoint = parsePerplexityRentMidpoint(perplexityRentRange);
    const benchmarkRentPerSqFtAnnual =
      perplexityMidpoint ?? estimateBenchmarkRentPerSqFt(resolvedState, medianIncome);

    const buildingFitScore = Math.round(
      clamp(
        76 +
          (buildingSqFt && buildingSqFt >= 1800 && buildingSqFt <= 6500 ? 10 : 0) +
          (footprintAnalysis.buildingFormat === 'standalone' ? 6 : 2) +
          (perplexityData ? 4 : 0),
        45,
        96
      )
    );

    telemetryRows.push({
      provider: 'Google Solar & Places Footprint',
      signal: 'Building Sq Ft & Standalone vs. Strip-Center',
      value: buildingSqFt
        ? `~${buildingSqFt.toLocaleString()} sq ft (${
            footprintAnalysis.buildingFormat === 'standalone'
              ? 'Standalone Building'
              : footprintAnalysis.buildingFormat === 'strip_center'
                ? 'Strip-Center Suite'
                : 'Commercial Footprint'
          })`
        : `~$${benchmarkRentPerSqFtAnnual}/sq ft regional retail NNN baseline`,
      status: solarFootprintLive ? 'live' : 'benchmark',
    });
    const siteLevelGeography = Boolean(
      recon?.cleanbi?.censusGeography && recon.cleanbi.locationPrecision && recon.cleanbi.locationPrecision !== 'area'
    );

    telemetryRows.push({
      provider: 'ATTOM County Parcel Records',
      signal: 'Assessor Sq Ft, Year Built & Assessed Value',
      value: attomData
        ? [
            attomSqFt ? `${attomSqFt.toLocaleString()} sq ft` : null,
            yearBuilt ? `Built ${yearBuilt}` : null,
            attomData.assessedTotalValue ? `Assessed $${Math.round(attomData.assessedTotalValue).toLocaleString()}` : null,
          ]
            .filter(Boolean)
            .join(' · ') || 'County parcel record loaded'
        : 'County assessor feed not configured — roof footprint used as baseline',
      status: attomData ? 'live' : 'benchmark',
    });

    // FHWA HPMS traffic counts (keyless): reported, never used to move the multiple
    const trafficData = recon?.trafficCounts?.status === 'live' ? recon.trafficCounts.data : null;
    telemetryRows.push({
      provider: 'FHWA Highway Performance Monitoring System',
      signal: 'Road Traffic Near the Site (AADT)',
      value: trafficData
        ? recon?.trafficCounts?.message ?? 'Counts loaded'
        : 'USDOT traffic counts not reached; count cars on the site visit',
      status: trafficData ? 'live' : 'benchmark',
    });

    // FEMA flood zone (keyless). SBA requires flood insurance on financed equipment in an SFHA.
    const floodData = recon?.floodZone?.status === 'live' ? recon.floodZone.data : null;
    telemetryRows.push({
      provider: 'FEMA National Flood Hazard Layer',
      signal: 'Flood Zone & SBA Flood Insurance Rule',
      value: floodData
        ? `Zone ${floodData.floodZone ?? 'not mapped'}${
            floodData.inSpecialFloodHazardArea ? ' (SFHA: flood insurance required)' : ''
          }${floodData.firmPanel ? `, FIRM ${floodData.firmPanel}` : ''}`
        : 'FEMA flood map not reached; check msc.fema.gov before setting the offer',
      status: floodData ? 'live' : 'benchmark',
    });

    telemetryRows.push({
      provider: 'Perplexity Sonar Market Comps',
      signal: 'Local Strip-Center NNN Rent Comps',
      value: perplexityHasLiveComps
        ? `${perplexityRentRange} (midpoint ~$${benchmarkRentPerSqFtAnnual}/sf)`
        : `~$${benchmarkRentPerSqFtAnnual}/sq ft/yr regional retail NNN comp (benchmark)`,
      status: perplexityHasLiveComps ? 'live' : 'benchmark',
    });

    // The badge shows the same blended CLEANBI score the valuation engine uses
    const compositeScore = cleanbiCompositeScore({
      catchment: catchmentIndexScore,
      rivalPressure: rivalIndexScore,
      utilitySolar: utilitySolarIndexScore,
      buildingLease: buildingFitScore,
    });
    const compositeGrade = cleanbiLetterGrade(compositeScore);

    // Single crisp Summary Badge string (zero raw API dumps!)
    const badgeParts: string[] = [
      `${Math.round(renterPct)}% Renters`,
      hudTwoBrFmr ? `HUD 2BR $${hudTwoBrFmr.toLocaleString()}` : walkScore !== null ? `Walk ${walkScore}` : `CLEANBI ${compositeGrade} (${compositeScore})`,
      competitors15 === null
        ? 'Rivals not scanned'
        : `${competitors15} ${competitors15 === 1 ? 'Rival' : 'Rivals'} (1.5mi)`,
      solarOffsetAnnualUsd ? `$${Math.round(solarOffsetAnnualUsd / 1000)}k/yr Solar` : `${electricCents.toFixed(1)}¢/kWh`,
    ];

    // Derive canonical provider counts directly from telemetryRows (+1 for Gemini row appended below)
    const baseLiveCount = telemetryRows.filter((r) => r.status === 'live').length;
    const baseTotalWithGemini = telemetryRows.length + 1;
    liveProvidersCount = baseLiveCount;

    const rawCleanbiGradeScore = recon?.cleanbi?.gradeResult?.score ?? null;
    const sourceDisagreementNote =
      rawCleanbiGradeScore !== null && Math.abs(rawCleanbiGradeScore - compositeScore) >= 8
        ? `Quick address screen scored ${rawCleanbiGradeScore}/100 while the 4-factor CLEANBI composite (demographics, rivals, utility/solar, building fit) scored ${compositeScore}/100; all views use the canonical ${compositeGrade} (${compositeScore}/100) composite.`
        : baseLiveCount < baseTotalWithGemini
          ? `${baseLiveCount} of ${baseTotalWithGemini} live providers returned data; remaining factors use state benchmarks.`
          : null;

    basePayload = {
      checkedAt: new Date().toISOString(),
      cached: false,
      inputAddress: cleanAddr,
      formattedAddress,
      city: recon?.city || parsed.city,
      state: resolvedState,
      zipCode: recon?.zipCode || parsed.zipCode,
      coordinates: recon?.coordinates ?? null,
      liveProvidersCount: baseLiveCount,
      totalProvidersChecked: baseTotalWithGemini,
      summaryBadgeText: badgeParts.join(' · '),
      canonicalCleanbiScore: compositeScore,
      canonicalCleanbiGrade: compositeGrade,
      sourceDisagreementNote,
      signals: {
        catchment: {
          indexScore: catchmentIndexScore,
          renterPct: Math.round(renterPct),
          walkScore,
          walkDescription,
          transitScore,
          population1Mile,
          population3Mile,
          multifamily5PlusPct,
          demographicsVintage,
          medianHouseholdIncome: Math.round(medianIncome),
          hudOneBrFmr,
          hudTwoBrFmr,
          hudAreaName,
          hudLive,
          // A ZIP or city centroid match says nothing reliable about the store's own location,
          // so the rural hint is only given for rooftop/street-level matches.
          censusUrbanAreaName: siteLevelGeography ? (recon?.cleanbi?.censusGeography?.urbanAreaName ?? null) : null,
          outsideCensusUrbanArea:
            siteLevelGeography && typeof recon?.cleanbi?.censusGeography?.inCensusUrbanArea === 'boolean'
              ? !recon.cleanbi.censusGeography.inCensusUrbanArea
              : null,
          trafficAadtWithin500Ft: trafficData?.busiestWithin500Ft?.aadt ?? null,
          trafficAadtWithinQuarterMile: trafficData?.busiestWithinQuarterMile?.aadt ?? null,
          trafficSummary: trafficData ? (recon?.trafficCounts?.message ?? null) : null,
          trafficLive: Boolean(trafficData),
          vendPriceCeilingIndex,
          wdfDemandTier,
          liveSources: catchmentLiveSources,
        },
        rivalPressure: {
          indexScore: rivalIndexScore,
          competitorsWithin1Mile,
          competitorsWithin1_5Miles: competitors15,
          competitorsWithin3Miles,
          competitorsWithin5Miles,
          totalNearbyCompetitors: totalNearby,
          competitorCountsCapped,
          placesLive,
          avgRivalRating,
          nearestTopRivalName: nearestTopRival?.name ?? null,
          nearestTopRivalRating: nearestTopRival?.rating ?? null,
          nearestTopRivalDriveMinutes: nearestDriveMin,
          nearestTopRivalDistanceMiles: nearestDistMiles,
          pressureLabel,
          distanceMatrixLive: distanceResult.live,
          aerialVideoUrl: aerialData?.aerialVideoUrl ?? null,
          satelliteImageDataUrl: aerialData?.satelliteImageDataUrl ?? null,
          streetViewImageDataUrl: streetData?.imageDataUrl ?? null,
          googleMapsSatelliteUrl: aerialData?.googleMapsSatelliteUrl ?? null,
          googleMapsStreetUrl: streetData?.googleMapsUrl ?? null,
          aerialLive: Boolean(aerialData),
          streetViewLive: Boolean(streetData?.available && streetData.imageDataUrl),
        },
        utilitySolar: {
          indexScore: utilitySolarIndexScore,
          electricCentsPerKwh: Number(electricCents.toFixed(1)),
          gasDollarsPerMcf: Number(gasDollarsMcf.toFixed(2)),
          utilityProviderName: nrelData?.utilityName ?? null,
          tariffTier,
          solarPotentialKw,
          solarYearlyKwh,
          solarOffsetAnnualUsd,
          solarTier,
          recommendedUtilityPctLow: utilityAuditBounds.lowFloorPct,
          recommendedUtilityPctHigh: utilityAuditBounds.leakCeilingPct,
          nrelLive,
          eiaLive,
          solarLive: Boolean(solarData),
        },
        buildingLease: {
          indexScore: buildingFitScore,
          buildingSqFt,
          roofAreaSqFt: solarData?.roofAreaSqFt ?? null,
          buildingFormat: footprintAnalysis.buildingFormat,
          yearBuilt,
          assessedTotalValue: attomData?.assessedTotalValue ?? null,
          marketTotalValue: attomData?.marketTotalValue ?? null,
          benchmarkRentPerSqFtAnnual,
          perplexityRentRange,
          perplexitySummary: perplexityData?.summary ?? null,
          localDemandSignals: perplexityData?.localDemandSignals ?? [],
          solarFootprintLive,
          perplexityLive: perplexityHasLiveComps,
          floodZone: floodData?.floodZone ?? null,
          floodRiskLabel: floodData?.riskLabel ?? null,
          inSpecialFloodHazardArea: floodData?.inSpecialFloodHazardArea ?? null,
          floodLenderNote: floodData?.lenderNote ?? null,
          femaFloodMapUrl: floodData?.femaMapUrl ?? null,
          floodLive: Boolean(floodData),
        },
      },
      telemetryRows,
    };

      const entry = {
        expiresAt: now + ENRICH_CACHE_TTL_MS,
        payload: basePayload,
      };
      baseEnrichCache.set(cacheKey, entry);
      const formattedKey = normalizeEnrichCacheKey(basePayload.formattedAddress);
      if (formattedKey && formattedKey !== cacheKey) {
        baseEnrichCache.set(formattedKey, entry);
      }
      resolveInFlight(basePayload);
    } catch (err) {
      rejectInFlight(err);
      throw err;
    } finally {
      inFlightBaseEnrich.delete(cacheKey);
    }
  }

  // Synthesize store-specific Pre-Listing Value-Add Moves with Gemini
  const geminiResult = await synthesizeGeminiPreListingMoves(basePayload, sellerContext);

  const telemetryRows: BovTelemetryRow[] = [
    ...basePayload.telemetryRows,
    {
      provider: 'Gemini Exit Strategist',
      signal: 'Store-Specific Pre-Listing Value-Add Moves',
      value: geminiResult.live
        ? `${geminiResult.moves.length} custom moves synthesized from live telemetry`
        : 'Doctrine deterministic exit roadmap active',
      status: geminiResult.live ? 'live' : 'benchmark',
    },
  ];
  // Canonical counts strictly equal telemetryRows (zero 6↔7/13 flip, zero 12-row vs 13-denominator mismatch)
  const finalTotalProvidersChecked = telemetryRows.length;
  const finalLiveCount = telemetryRows.filter((r) => r.status === 'live').length;
  const finalSourceDisagreementNote =
    basePayload.sourceDisagreementNote && !basePayload.sourceDisagreementNote.includes('live providers returned data')
      ? basePayload.sourceDisagreementNote
      : finalLiveCount < finalTotalProvidersChecked
        ? `${finalLiveCount} of ${finalTotalProvidersChecked} live providers returned data; remaining factors use state benchmarks.`
        : null;

  if (basePayload.state) {
    recordStateUnderwritingHit(basePayload.state);
  }

  return {
    ...basePayload,
    cached: wasCached,
    liveProvidersCount: finalLiveCount,
    totalProvidersChecked: finalTotalProvidersChecked,
    sourceDisagreementNote: finalSourceDisagreementNote,
    geminiLive: geminiResult.live,
    aiPreListingMoves: geminiResult.moves,
    telemetryRows,
  };
}

export interface BovEnrichmentRouterDeps {
  /** Shared per-IP limiter (15-minute window). Each enrichment calls several paid Google APIs. */
  checkRateLimit?: (ip: string, limit?: number, scope?: string) => Promise<boolean>;
}

export function createBovEnrichmentRouter(deps: BovEnrichmentRouterDeps = {}): Router {
  const router = Router();

  router.get('/demand-telemetry', (req: Request, res: Response) => {
    const rawState = typeof req.query.state === 'string' ? req.query.state : undefined;
    const rawCity = typeof req.query.city === 'string' ? req.query.city : undefined;
    const extracted = rawState ? extractUsStateCode(rawState) || rawState : undefined;
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json(buildStateDemandTelemetry(extracted, rawCity));
  });

  router.post('/enrich', async (req: Request, res: Response) => {
    if (deps.checkRateLimit) {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      if (!(await deps.checkRateLimit(clientIp, 30, 'bov_enrich'))) {
        res.status(429).json({ error: 'Too many valuation lookups from this connection. Please wait a few minutes.' });
        return;
      }
    }
    const parsed = bovEnrichRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid store address.',
      });
      return;
    }

    try {
      const result = await runSilentBovEnrichment(
        parsed.data.address,
        parsed.data.sellerContext
      );
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to enrich store market signals.';
      console.error('[BOV Enrichment FAIL]', message);
      res.status(502).json({ error: message });
    }
  });

  return router;
}
