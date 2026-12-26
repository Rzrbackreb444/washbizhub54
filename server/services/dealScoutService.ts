/**
 * Grand Stage Exits Multi-API Territory Deal Scout & Off-Market Outreach Pipeline Service
 *
 * Triangulates all live intelligence APIs:
 *  1. Google Places API (New) `places:searchText` + Place Details (ratings, reviews, review-history dates, customer-review inactivity, address subpremise/types)
 *  2. Gemini 4 Flash (`gemini-4-hydrogen`) structured review-fatigue & review-inactivity analyzer
 *  3. Google Solar API `buildingInsights:findClosest` (roof area, standalone vs. strip-center footprint, kW capacity, annual utility offset)
 *  4. Perplexity Sonar (`sonar`) local web presence & listing footprint intelligence
 *  5. U.S. Census ACS 5-Year Tract Demographics (renter density, median household income)
 *  6. HUD SAFMR (2BR Fair Market Rent benchmark)
 *  7. Walk Score API (Walk Score, Transit Score)
 *  8. NREL Commercial Utility Rates + U.S. EIA Commercial Electric/Gas Tariffs
 *  9. Live `/buy` Buyer Mandates (`buyer_mandates` + `buyer_demand_signals`) radius overlap
 * 10. Admin-only Firestore `scout_leads` persistence with Seller Archetype & multi-API evidence tags
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  computeReviewHistoryAndInactivity,
  detectBuildingFormatAndSqFt,
  formatShortUsd,
  OWNERSHIP_EVIDENCE_SOURCES,
  scoreScoutTarget,
  SELLER_ARCHETYPES,
  type GeminiReviewAnalysisInput,
  type OwnershipEvidenceSource,
  type ScoutBuildingFootprintTelemetry,
  type ScoutLeadCreateInput,
  type ScoutLeadRecord,
  type ScoutLeadUpdateInput,
  type ScoutOwnershipEvidence,
  type ScoutTargetResult,
  type ScoutTargetsRequest,
  type ScoutTargetsResponse,
  type SellerArchetype,
  type WebFootprintStatus,
} from '../../shared/schemas/dealScout.ts';
import {
  aggregateBuyerDemandForMarket,
  matchBuyerSignalToMarket,
  type BuyerDemandSignal,
} from '../../shared/schemas/buyerMandate.ts';
import {
  deriveTariffTierFromRates,
  getStateMarketCalibration,
  getStateUtilityProfile,
  resolveUsStateCode,
} from '../../shared/data/usMarketCalibration.ts';
import {
  haversineMiles,
  isLikelyLaundromat,
  resolveMapsApiKeyCandidates,
} from '../cleanbi-maps.ts';
import {
  geocodeBuyerArea,
  listAdminBuyerMandates,
  listPublicBuyerDemandSignals,
} from './buyerMandateStore.ts';
import { fetchTractDemographics } from './censusService.ts';
import { fetchCommercialUtilityRates } from './eiaUtilityService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GEMINI_REVIEW_MODEL = 'gemini-4-hydrogen';
const SQ_METERS_TO_SQ_FT = 10.7639;
const MODERN_RIVAL_NAME_REGEX =
  /\b(express|super|mega|card|modern|luxury|eco|wave|spin|clean\s*machine|wash\s*house|24\/?7)\b/i;

interface FirestoreRestConfig {
  projectId: string;
  databaseId: string;
  apiKey: string;
  dbPath: string;
}

let cachedFsConfig: FirestoreRestConfig | null | undefined;

function getFirestoreRestConfig(): FirestoreRestConfig | null {
  if (cachedFsConfig !== undefined) return cachedFsConfig;
  const candidates = [
    path.resolve(__dirname, '../../firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
        apiKey?: string;
      };
      if (raw.projectId && raw.apiKey) {
        const databaseId = raw.firestoreDatabaseId || '(default)';
        cachedFsConfig = {
          projectId: raw.projectId,
          databaseId,
          apiKey: raw.apiKey,
          dbPath: `projects/${raw.projectId}/databases/${databaseId}`,
        };
        return cachedFsConfig;
      }
    } catch {
      // try next path
    }
  }
  cachedFsConfig = null;
  return null;
}

function parseMultipleRangeMidpoint(rangeStr: string | undefined): number {
  if (!rangeStr) return 3.6;
  const nums = rangeStr.match(/\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) ?? [];
  if (nums.length >= 2) return Number(((nums[0] + nums[1]) / 2).toFixed(2));
  if (nums.length === 1) return nums[0];
  return 3.6;
}

function estimateStateAvgSalePrice(cal: {
  hud2BrFmrBaseline: number;
  baselineMedianIncome: number;
  marketArchetype: string;
}): number {
  const archetypeBase: Record<string, number> = {
    urban_coastal: 585_000,
    sunbelt_growth: 445_000,
    mountain_west: 430_000,
    midwest_suburban: 370_000,
    rural_regional: 315_000,
  };
  const base = archetypeBase[cal.marketArchetype] ?? 395_000;
  const fmrFactor = Math.max(0.82, Math.min(1.32, (cal.hud2BrFmrBaseline || 1400) / 1450));
  return Math.round((base * fmrFactor) / 5000) * 5000;
}

function parseAddressParts(
  formattedAddress: string,
  fallbackCity: string,
  fallbackState: string
): {
  streetLine: string;
  city: string;
  state: string;
  zipCode: string;
} {
  const cleaned = String(formattedAddress || '').trim();
  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const streetLine = parts[0] || cleaned;
  const city =
    parts.length >= 3 ? parts[parts.length - 3] : parts.length === 2 ? parts[0] : fallbackCity;
  const stateZipSegment = parts.length >= 2 ? parts[parts.length - 2] : cleaned;
  const stateZipMatch = stateZipSegment.match(/\b([A-Z]{2})\s+(\d{5})(?:-\d{4})?\b/);
  const zipOnlyMatch = cleaned.match(/\b(\d{5})(?:-\d{4})?\b/);
  const state = stateZipMatch?.[1] || resolveUsStateCode(cleaned) || fallbackState || 'US';
  const zipCode = stateZipMatch?.[2] || zipOnlyMatch?.[1] || '';
  return {
    streetLine,
    city: city || fallbackCity,
    state,
    zipCode,
  };
}

export interface RawScoutPlace {
  placeId: string;
  storeName: string;
  address: string;
  lat: number;
  lng: number;
  rating: number;
  reviewCount: number;
  businessStatus: string;
  phone: string;
  website: string;
  reviewSnippets: string[];
  reviewPublishDatesIso?: string[];
  placeTypes?: string[];
  hasSubpremise?: boolean;
  source: 'google_places_live' | 'mapped_registry';
  /** Optional pre-attached footprint telemetry for unit tests */
  footprintOverride?: Partial<ScoutBuildingFootprintTelemetry> | null;
}

interface GooglePlacesNewItem {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
  nationalPhoneNumber?: string;
  websiteUri?: string;
  types?: string[];
  addressComponents?: Array<{ types?: string[]; shortText?: string; longText?: string }>;
  reviews?: Array<{
    text?: { text?: string };
    originalText?: { text?: string };
    publishTime?: string;
  }>;
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs = 7000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchLiveGooglePlacesLaundromats(params: {
  centerLat: number;
  centerLng: number;
  displayName: string;
  radiusMiles: number;
  fetchImpl: typeof fetch;
}): Promise<{ places: RawScoutPlace[]; live: boolean; error?: string }> {
  const keys = resolveMapsApiKeyCandidates();
  if (keys.length === 0) {
    return {
      places: [],
      live: false,
      error: 'Google Maps Places API key is not configured on the server.',
    };
  }

  const radiusMeters = Math.min(50_000, Math.max(5_000, Math.round(params.radiusMiles * 1609.34)));
  // Google Places locationBias circles cap at 50,000m (~31mi). For radii above
  // 50 miles, sweep a ring of sub-centers around the true center (generic
  // queries, max-size bias circles) and let the haversine distance filter
  // against the true center enforce the requested radius exactly.
  const sweepPoints: Array<{
    lat: number;
    lng: number;
    biasRadiusMeters: number;
    queries: string[];
  }> = [
    {
      lat: params.centerLat,
      lng: params.centerLng,
      biasRadiusMeters: radiusMeters,
      queries: [
        `laundromat near ${params.displayName}`,
        `coin laundry near ${params.displayName}`,
      ],
    },
  ];
  if (params.radiusMiles > 50) {
    const ringMiles = params.radiusMiles * 0.55;
    const ringCount = params.radiusMiles >= 100 ? 8 : 6;
    const cosLat = Math.cos((params.centerLat * Math.PI) / 180);
    for (let i = 0; i < ringCount; i++) {
      const bearing = (2 * Math.PI * i) / ringCount;
      sweepPoints.push({
        lat: params.centerLat + (ringMiles * Math.cos(bearing)) / 69.0,
        lng: params.centerLng + (ringMiles * Math.sin(bearing)) / (69.0 * cosLat),
        biasRadiusMeters: 50_000,
        queries: ['laundromat', 'coin laundry'],
      });
    }
  }
  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.location',
    'places.rating',
    'places.userRatingCount',
    'places.businessStatus',
    'places.nationalPhoneNumber',
    'places.websiteUri',
    'places.types',
    'places.addressComponents',
    'places.reviews',
  ].join(',');

  const deduped = new Map<string, RawScoutPlace>();
  let anySuccess = false;
  let lastError = '';

  for (const apiKey of keys) {
    let keyWorked = false;
    for (const sweepPoint of sweepPoints) {
    for (const textQuery of sweepPoint.queries) {
      try {
        const resp = await fetchWithTimeout(
          params.fetchImpl,
          'https://places.googleapis.com/v1/places:searchText',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': fieldMask,
            },
            body: JSON.stringify({
              textQuery,
              maxResultCount: 20,
              locationBias: {
                circle: {
                  center: {
                    latitude: sweepPoint.lat,
                    longitude: sweepPoint.lng,
                  },
                  radius: sweepPoint.biasRadiusMeters,
                },
              },
            }),
          },
          8500
        );

        if (!resp.ok) {
          lastError = `Google Places API HTTP ${resp.status}`;
          continue;
        }

        const json = (await resp.json()) as { places?: GooglePlacesNewItem[] };
        anySuccess = true;
        keyWorked = true;

        for (const item of json.places ?? []) {
          const name = String(item.displayName?.text || '').trim();
          const lat = item.location?.latitude;
          const lng = item.location?.longitude;
          if (!name || typeof lat !== 'number' || typeof lng !== 'number') continue;
          if (!isLikelyLaundromat(name)) continue;
          if (item.businessStatus === 'CLOSED_PERMANENTLY') continue;

          const dist = haversineMiles(params.centerLat, params.centerLng, lat, lng);
          if (dist > params.radiusMiles + 2) continue;

          const placeId = String(
            item.id || `${name.toLowerCase()}_${lat.toFixed(4)}_${lng.toFixed(4)}`
          );
          if (deduped.has(placeId)) continue;

          const reviews = item.reviews ?? [];
          const reviewSnippets = reviews
            .map((r) => String(r.text?.text || r.originalText?.text || '').trim())
            .filter(Boolean)
            .slice(0, 5);
          const reviewPublishDatesIso = reviews
            .map((r) => String(r.publishTime || '').trim())
            .filter(Boolean)
            .slice(0, 5);

          const hasSubpremise = (item.addressComponents ?? []).some((c) =>
            (c.types ?? []).includes('subpremise')
          );

          deduped.set(placeId, {
            placeId,
            storeName: name,
            address: String(item.formattedAddress || params.displayName).trim(),
            lat,
            lng,
            rating: typeof item.rating === 'number' ? Number(item.rating.toFixed(1)) : 0,
            reviewCount:
              typeof item.userRatingCount === 'number' ? Math.round(item.userRatingCount) : 0,
            businessStatus: String(item.businessStatus || 'OPERATIONAL'),
            phone: String(item.nationalPhoneNumber || '').trim(),
            website: String(item.websiteUri || '').trim(),
            reviewSnippets,
            reviewPublishDatesIso,
            placeTypes: Array.isArray(item.types) ? item.types.map(String) : [],
            hasSubpremise,
            source: 'google_places_live',
          });
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Network error';
      }
    }
    }
    if (keyWorked) break;
  }

  return {
    places: Array.from(deduped.values()),
    live: anySuccess,
    error: anySuccess ? undefined : lastError || 'Unable to query Google Places API.',
  };
}

async function fetchLiveHudStateTwoBrFmr(
  stateCode: string,
  fetchImpl: typeof fetch
): Promise<{ fmr2Br: number | null; live: boolean }> {
  const hudKey = (process.env.HUD_API_KEY || '').trim();
  if (!hudKey || !/^[A-Z]{2}$/.test(stateCode)) {
    return { fmr2Br: null, live: false };
  }
  try {
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://www.huduser.gov/hudapi/public/fmr/statedata/${encodeURIComponent(stateCode)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${hudKey}`,
        },
      },
      5500
    );
    if (!resp.ok) return { fmr2Br: null, live: false };
    const json = (await resp.json()) as {
      data?: {
        metroareas?: Array<{ 'Two-Bedroom'?: number }>;
        counties?: Array<{ 'Two-Bedroom'?: number }>;
      };
    };
    const values = [...(json.data?.metroareas ?? []), ...(json.data?.counties ?? [])]
      .map((row) => Number(row['Two-Bedroom']))
      .filter((n) => Number.isFinite(n) && n > 400 && n < 8000);
    if (values.length === 0) return { fmr2Br: null, live: false };
    values.sort((a, b) => a - b);
    const median = values[Math.floor(values.length / 2)];
    return { fmr2Br: Math.round(median), live: true };
  } catch {
    return { fmr2Br: null, live: false };
  }
}

async function fetchLiveWalkScore(
  formattedAddress: string,
  lat: number,
  lng: number,
  fetchImpl: typeof fetch
): Promise<{ walkScore: number | null; transitScore: number | null; live: boolean }> {
  const key = (process.env.WALK_SCORE_API_KEY || '').trim();
  if (!key) return { walkScore: null, transitScore: null, live: false };
  try {
    const qs = new URLSearchParams({
      format: 'json',
      address: formattedAddress,
      lat: String(lat),
      lon: String(lng),
      transit: '1',
      bike: '1',
      wsapikey: key,
    });
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://api.walkscore.com/score?${qs.toString()}`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      4500
    );
    if (!resp.ok) return { walkScore: null, transitScore: null, live: false };
    const json = (await resp.json()) as {
      status?: number;
      walkscore?: number;
      transit?: { score?: number };
    };
    if (typeof json.walkscore !== 'number') {
      return { walkScore: null, transitScore: null, live: false };
    }
    return {
      walkScore: Math.round(json.walkscore),
      transitScore: typeof json.transit?.score === 'number' ? Math.round(json.transit.score) : null,
      live: true,
    };
  } catch {
    return { walkScore: null, transitScore: null, live: false };
  }
}

async function fetchLiveNrelUtilityRate(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch
): Promise<{ commercialCentsKwh: number | null; utilityName: string | null; live: boolean }> {
  const key = (process.env.UTILITY_RATE_API_KEY || process.env.NREL_API_KEY || '').trim();
  if (!key) return { commercialCentsKwh: null, utilityName: null, live: false };
  try {
    const qs = new URLSearchParams({
      api_key: key,
      lat: String(lat),
      lon: String(lng),
    });
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://developer.nrel.gov/api/utility_rates/v3.json?${qs.toString()}`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      4500
    );
    if (!resp.ok) return { commercialCentsKwh: null, utilityName: null, live: false };
    const json = (await resp.json()) as {
      outputs?: { utility_name?: string; commercial?: number | string };
    };
    const raw = Number(json.outputs?.commercial);
    if (!Number.isFinite(raw) || raw <= 0) {
      return { commercialCentsKwh: null, utilityName: null, live: false };
    }
    return {
      commercialCentsKwh: Number((raw * 100).toFixed(2)),
      utilityName: json.outputs?.utility_name || null,
      live: true,
    };
  } catch {
    return { commercialCentsKwh: null, utilityName: null, live: false };
  }
}

async function fetchLiveGoogleSolar(
  lat: number,
  lng: number,
  electricCentsKwh: number,
  fetchImpl: typeof fetch
): Promise<{
  roofAreaSqFt: number | null;
  roofSegmentCount: number | null;
  solarPotentialKw: number | null;
  solarAnnualOffsetUsd: number | null;
} | null> {
  const keys = [
    (process.env.SOLAR_API_KEY || '').trim(),
    ...resolveMapsApiKeyCandidates(),
  ].filter(Boolean);
  const key = keys[0];
  if (!key) return null;
  try {
    const qs = new URLSearchParams({
      'location.latitude': String(lat),
      'location.longitude': String(lng),
      requiredQuality: 'MEDIUM',
      key,
    });
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://solar.googleapis.com/v1/buildingInsights:findClosest?${qs.toString()}`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      4000
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      solarPotential?: {
        maxArrayPanelsCount?: number;
        wholeRoofStats?: { areaMeters2?: number };
        roofSegmentStats?: Array<{ stats?: { areaMeters2?: number } }>;
        solarPanelConfigs?: Array<{ yearlyEnergyDcKwh?: number }>;
      };
    };
    const sp = json.solarPotential;
    const roofM2 = sp?.wholeRoofStats?.areaMeters2 ?? 0;
    const configs = sp?.solarPanelConfigs ?? [];
    const maxKwh = configs.reduce((m, c) => Math.max(m, Number(c.yearlyEnergyDcKwh ?? 0)), 0);
    if (roofM2 <= 0 && maxKwh <= 0) return null;
    const roofAreaSqFt = Math.round(roofM2 * SQ_METERS_TO_SQ_FT);
    const roofSegmentCount = Array.isArray(sp?.roofSegmentStats)
      ? sp.roofSegmentStats.length
      : null;
    const panelCount = Math.round(sp?.maxArrayPanelsCount ?? 0);
    const solarPotentialKw = Number(
      (panelCount > 0 ? panelCount * 0.4 : maxKwh / 1450).toFixed(1)
    );
    const solarAnnualOffsetUsd = Math.round(maxKwh * (Math.max(8, electricCentsKwh) / 100));
    return {
      roofAreaSqFt,
      roofSegmentCount,
      solarPotentialKw,
      solarAnnualOffsetUsd,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches Google Places Details (New) for a specific placeId to enrich
 * review timestamps (store operating age + owner silence) and building address components.
 */
async function fetchLiveGooglePlaceDetails(
  placeId: string,
  fetchImpl: typeof fetch
): Promise<{
  reviewPublishDatesIso: string[];
  reviewSnippets: string[];
  placeTypes: string[];
  hasSubpremise: boolean;
} | null> {
  const apiKey = resolveMapsApiKeyCandidates()[0];
  if (!apiKey || !placeId || placeId.includes('_')) return null;
  try {
    const resp = await fetchWithTimeout(
      fetchImpl,
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'reviews,types,addressComponents',
        },
      },
      3800
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as GooglePlacesNewItem;
    const reviews = json.reviews ?? [];
    return {
      reviewPublishDatesIso: reviews
        .map((r) => String(r.publishTime || '').trim())
        .filter(Boolean),
      reviewSnippets: reviews
        .map((r) => String(r.text?.text || r.originalText?.text || '').trim())
        .filter(Boolean),
      placeTypes: Array.isArray(json.types) ? json.types.map(String) : [],
      hasSubpremise: (json.addressComponents ?? []).some((c) =>
        (c.types ?? []).includes('subpremise')
      ),
    };
  } catch {
    return null;
  }
}

interface PerplexityStoreWebIntel {
  webFootprintStatus: WebFootprintStatus;
  summary: string;
  localMarketMentions: string[];
}

/**
 * Single batched Perplexity Sonar lookup for top scouted stores to check for
 * missing/outdated websites, business-for-sale mentions, or local retail corridor signals.
 */
async function fetchLivePerplexityFootprintBatch(
  candidates: Array<{
    placeId: string;
    storeName: string;
    address: string;
    website: string;
  }>,
  fetchImpl: typeof fetch
): Promise<{ map: Map<string, PerplexityStoreWebIntel>; live: boolean }> {
  const apiKey = (process.env.PERPLEXITY_API_KEY || '').trim();
  const map = new Map<string, PerplexityStoreWebIntel>();
  const batch = candidates.slice(0, 5);
  if (!apiKey || batch.length === 0) {
    return { map, live: false };
  }

  try {
    const storeList = batch.map((s) => ({
      placeId: s.placeId,
      storeName: s.storeName,
      address: s.address,
      hasListedWebsite: Boolean(s.website),
    }));

    const resp = await fetchWithTimeout(
      fetchImpl,
      'https://api.perplexity.ai/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'sonar',
          messages: [
            {
              role: 'system',
              content:
                'You are a commercial laundry M&A research assistant. Return strict JSON array ONLY where each element has: placeId (string), webFootprintStatus ("missing_website" | "outdated_or_minimal" | "active_web_presence"), summary (1 concise sentence <=140 chars about web footprint, listing mentions, or local corridor reputation), localMarketMentions (string[] max 2 short phrases <=48 chars). Cite only real public web observations.',
            },
            {
              role: 'user',
              content: `Audit the public web footprint, outdated/missing websites, and any local listings or market mentions for these laundromats:\n${JSON.stringify(
                storeList
              )}\nReturn strict JSON array only.`,
            },
          ],
        }),
      },
      7500
    );

    if (!resp.ok) return { map, live: false };
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = (json.choices?.[0]?.message?.content || '')
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    const parsed = JSON.parse(raw) as Array<{
      placeId?: string;
      webFootprintStatus?: string;
      summary?: string;
      localMarketMentions?: string[];
    }>;

    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item.placeId) continue;
        const status: WebFootprintStatus =
          item.webFootprintStatus === 'missing_website' ||
          item.webFootprintStatus === 'outdated_or_minimal' ||
          item.webFootprintStatus === 'active_web_presence'
            ? item.webFootprintStatus
            : 'outdated_or_minimal';
        map.set(item.placeId, {
          webFootprintStatus: status,
          summary: String(item.summary || '').trim().slice(0, 160),
          localMarketMentions: Array.isArray(item.localMarketMentions)
            ? item.localMarketMentions
                .map((m) => String(m).trim().slice(0, 48))
                .filter(Boolean)
                .slice(0, 2)
            : [],
        });
      }
    }
    return { map, live: map.size > 0 };
  } catch {
    return { map, live: false };
  }
}

/**
 * Single batched server-side Gemini 4 Flash (`gemini-4-hydrogen`) call to parse
 * real Google review text for broken washers/dryers, coin-jam complaints,
 * cleanliness/attendant gaps, and >12mo owner response abandonment.
 */
async function analyzeReviewsWithGemini(
  candidates: Array<{
    placeId: string;
    storeName: string;
    rating: number;
    reviewSnippets: string[];
    reviewPublishDatesIso?: string[];
  }>
): Promise<{ map: Map<string, GeminiReviewAnalysisInput>; live: boolean }> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const map = new Map<string, GeminiReviewAnalysisInput>();
  const withText = candidates.filter((c) => c.reviewSnippets.length > 0).slice(0, 8);
  if (!apiKey || withText.length === 0) {
    return { map, live: false };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const compactPayload = withText.map((c) => ({
      placeId: c.placeId,
      storeName: c.storeName,
      rating: c.rating,
      dates: (c.reviewPublishDatesIso ?? []).slice(0, 4),
      reviews: c.reviewSnippets.slice(0, 4).map((s) => s.slice(0, 220)),
    }));

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 6500)
    );

    const callPromise = ai.models.generateContent({
      model: GEMINI_REVIEW_MODEL,
      contents: `Analyze these laundromat Google reviews for operator fatigue and maintenance stress. For each store, score fatigueScore (0-100, higher = more broken washers/dryers, coin jams, dirty floors, or missing attendants), extract up to 3 concise signals (<=32 chars each), detect reviewInactivityDetected (boolean — true only when the review dates provided show no new customer reviews in 12+ months; owner responses are never available, so never claim owner silence), and write a 1-sentence objective summary.\n\nStores JSON:\n${JSON.stringify(
        compactPayload
      )}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              placeId: { type: Type.STRING },
              fatigueScore: { type: Type.INTEGER },
              signals: { type: Type.ARRAY, items: { type: Type.STRING } },
              reviewInactivityDetected: { type: Type.BOOLEAN },
              summary: { type: Type.STRING },
            },
            required: ['placeId', 'fatigueScore', 'signals', 'reviewInactivityDetected', 'summary'],
          },
        },
      },
    });

    const response = await Promise.race([callPromise, timeoutPromise]);
    if (!response || !response.text) {
      return { map, live: false };
    }

    const parsed = JSON.parse(response.text.trim()) as Array<{
      placeId?: string;
      fatigueScore?: number;
      signals?: string[];
      reviewInactivityDetected?: boolean;
      summary?: string;
    }>;

    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item.placeId) continue;
        map.set(item.placeId, {
          fatigueScore: Math.max(0, Math.min(100, Math.round(Number(item.fatigueScore ?? 40)))),
          signals: Array.isArray(item.signals)
            ? item.signals.map((s) => String(s).trim().slice(0, 44)).filter(Boolean).slice(0, 3)
            : [],
          reviewInactivityDetected: Boolean(item.reviewInactivityDetected),
          summary: String(item.summary || '').trim().slice(0, 180),
        });
      }
    }
    return { map, live: map.size > 0 };
  } catch (err) {
    console.warn(
      '[DealScoutService] Gemini review analysis skipped/fallback:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return { map, live: false };
  }
}

function summarizeBuyerBudgets(signals: BuyerDemandSignal[]): string {
  if (signals.length === 0) return '';
  const mins = signals.map((s) => s.minPrice).filter((n) => Number.isFinite(n) && n > 0);
  const maxes = signals.map((s) => s.maxPrice).filter((n) => Number.isFinite(n) && n > 0);
  if (mins.length === 0 || maxes.length === 0) return '';
  const lo = Math.min(...mins);
  const hi = Math.max(...maxes);
  return `${formatShortUsd(lo)}–${formatShortUsd(hi)}`;
}

export interface ScoutTerritoryOptions {
  adminFirebaseToken?: string;
  fetchImpl?: typeof fetch;
  placesOverride?: RawScoutPlace[];
  buyerSignalsOverride?: BuyerDemandSignal[];
  disableGeminiForTests?: boolean;
}

export async function scoutTerritoryTargets(
  request: ScoutTargetsRequest,
  options: ScoutTerritoryOptions = {}
): Promise<ScoutTargetsResponse> {
  const fetchImpl = options.fetchImpl ?? fetch;

  // 1. Geocode target territory (City, ZIP, or State)
  const geo = await geocodeBuyerArea(request.query);
  if (geo.lat === null || geo.lng === null) {
    throw new Error(
      `Unable to resolve coordinates for "${request.query}". Try a U.S. city and state (e.g., "Fayetteville, AR") or 5-digit ZIP code.`
    );
  }
  const centerLat = geo.lat;
  const centerLng = geo.lng;
  const stateCode = geo.stateCode || resolveUsStateCode(request.query) || 'TX';
  const cal = getStateMarketCalibration(stateCode) ?? getStateMarketCalibration('TX');
  if (!cal) {
    throw new Error('State market calibration data is unavailable.');
  }
  const utilProfile = getStateUtilityProfile(stateCode);
  const stateBaselineMultiple = parseMultipleRangeMidpoint(cal.medianMultipleRange);
  const stateAvgSalePriceUsd = estimateStateAvgSalePrice(cal);

  // 2. Parallel Multi-API Territory Fan-Out: Places, Census ACS, HUD SAFMR, Walk Score, NREL, EIA, & /buy Mandates
  const [
    placesResult,
    censusResult,
    hudResult,
    walkScoreResult,
    nrelResult,
    eiaResult,
    buyerSignals,
  ] = await Promise.all([
    options.placesOverride
      ? Promise.resolve({ places: options.placesOverride, live: true, error: undefined as string | undefined })
      : searchLiveGooglePlacesLaundromats({
          centerLat,
          centerLng,
          displayName: geo.displayName || request.query,
          radiusMiles: request.radiusMiles,
          fetchImpl,
        }),
    (async () => {
      try {
        const res = await fetchTractDemographics(centerLat, centerLng, { fetchImpl });
        return {
          live: true as const,
          renterPct: Math.round(res.data.renterOccupiedPct),
          medianIncomeUsd: Math.round(res.data.medianHouseholdIncome),
        };
      } catch {
        return {
          live: false as const,
          renterPct: Math.round(cal.baselineRenterPct),
          medianIncomeUsd: Math.round(cal.baselineMedianIncome),
        };
      }
    })(),
    fetchLiveHudStateTwoBrFmr(stateCode, fetchImpl),
    options.placesOverride
      ? Promise.resolve({ walkScore: null, transitScore: null, live: false })
      : fetchLiveWalkScore(geo.displayName || request.query, centerLat, centerLng, fetchImpl),
    options.placesOverride
      ? Promise.resolve({ commercialCentsKwh: null, utilityName: null, live: false })
      : fetchLiveNrelUtilityRate(centerLat, centerLng, fetchImpl),
    options.placesOverride
      ? Promise.resolve(null)
      : fetchCommercialUtilityRates(stateCode, { fetchImpl }).catch(() => null),
    (async (): Promise<BuyerDemandSignal[]> => {
      if (options.buyerSignalsOverride) return options.buyerSignalsOverride;
      const merged = new Map<string, BuyerDemandSignal>();
      const [publicSignals, adminMandates] = await Promise.all([
        listPublicBuyerDemandSignals().catch(() => []),
        listAdminBuyerMandates(options.adminFirebaseToken).catch(() => []),
      ]);
      for (const s of publicSignals) merged.set(s.id, s);
      for (const m of adminMandates) {
        if (!merged.has(m.id)) {
          merged.set(m.id, {
            id: m.id,
            stateCode: m.stateCode,
            cityArea: m.cityArea,
            lat: m.lat,
            lng: m.lng,
            travelRadius: m.travelRadius,
            travelRadiusMiles: m.travelRadiusMiles,
            minPrice: m.minPrice,
            maxPrice: m.maxPrice,
            purchaseBudgetTier: m.purchaseBudgetTier,
            cashDownTier: m.cashDownTier,
            storeType: m.storeType,
            financingPlan: m.financingPlan,
            timeline: m.timeline,
            experience: m.experience,
            createdAtIso: m.createdAtIso,
          });
        }
      }
      return Array.from(merged.values());
    })(),
  ]);

  if (!placesResult.live && placesResult.places.length === 0) {
    throw new Error(
      placesResult.error ||
        'Live Google Places territory scan failed. Confirm GOOGLE_MAPS_API_KEY has Places API (New) enabled.'
    );
  }

  const territoryRenterPct = censusResult.renterPct;
  const territoryMedianIncomeUsd = censusResult.medianIncomeUsd;
  const territoryHudTwoBrFmrUsd = hudResult.fmr2Br ?? Math.round(cal.hud2BrFmrBaseline);
  const electricCentsKwh = Number(
    (
      nrelResult.commercialCentsKwh ??
      eiaResult?.data.electricCentsPerKwh ??
      utilProfile.electricCentsPerKwh
    ).toFixed(2)
  );
  const gasDollarsMcf = Number(
    (eiaResult?.data.gasDollarsPerMcf ?? utilProfile.gasDollarsPerMcf).toFixed(2)
  );
  const tariffTier = deriveTariffTierFromRates(electricCentsKwh, gasDollarsMcf);
  const utilityTariffsLive = Boolean(nrelResult.live || eiaResult?.data.electricSource === 'eia_live');

  const territoryDemand = aggregateBuyerDemandForMarket(buyerSignals, {
    city: geo.displayName,
    state: stateCode,
    lat: centerLat,
    lng: centerLng,
    askingPrice: stateAvgSalePriceUsd,
  });

  const territoryMatchedSignals = buyerSignals.filter(
    (s) =>
      matchBuyerSignalToMarket(s, {
        city: geo.displayName,
        state: stateCode,
        lat: centerLat,
        lng: centerLng,
        askingPrice: stateAvgSalePriceUsd,
      }).matched
  );

  // 3. Per-Store Deep Enrichment (Top 6 candidates): Gemini Reviews + Places Details + Google Solar + Perplexity Sonar
  const allPlaces = placesResult.places;
  const solarConfigured = Boolean(
    (process.env.SOLAR_API_KEY || '').trim() || resolveMapsApiKeyCandidates().length > 0
  );
  const perplexityConfigured = Boolean((process.env.PERPLEXITY_API_KEY || '').trim());

  const solarByPlaceId = new Map<
    string,
    {
      roofAreaSqFt: number | null;
      roofSegmentCount: number | null;
      solarPotentialKw: number | null;
      solarAnnualOffsetUsd: number | null;
    }
  >();
  const placeDetailsByPlaceId = new Map<
    string,
    {
      reviewPublishDatesIso: string[];
      reviewSnippets: string[];
      placeTypes: string[];
      hasSubpremise: boolean;
    }
  >();

  let solarHitCount = 0;

  // Run Gemini review analysis, Perplexity Sonar web-footprint audit, Places Details, and Google Solar concurrently
  const [geminiResult, perplexityResult] = await Promise.all([
    options.disableGeminiForTests || options.placesOverride
      ? Promise.resolve({ map: new Map<string, GeminiReviewAnalysisInput>(), live: false })
      : analyzeReviewsWithGemini(allPlaces),
    options.disableGeminiForTests || options.placesOverride || !perplexityConfigured
      ? Promise.resolve({ map: new Map<string, PerplexityStoreWebIntel>(), live: false })
      : fetchLivePerplexityFootprintBatch(allPlaces.slice(0, 5), fetchImpl),
    !options.placesOverride && allPlaces.length > 0
      ? Promise.all(
          allPlaces.slice(0, 6).map(async (place) => {
            const [details, solar] = await Promise.all([
              fetchLiveGooglePlaceDetails(place.placeId, fetchImpl),
              solarConfigured
                ? fetchLiveGoogleSolar(place.lat, place.lng, electricCentsKwh, fetchImpl)
                : Promise.resolve(null),
            ]);
            if (details) {
              placeDetailsByPlaceId.set(place.placeId, details);
            }
            if (solar) {
              solarHitCount += 1;
              solarByPlaceId.set(place.placeId, solar);
            }
          })
        )
      : Promise.resolve(),
  ]);

  // 4. Score Every Store Across All 6 Dimensions + Classify Seller Archetype
  const allScoredTargets: ScoutTargetResult[] = allPlaces.map((place, idx) => {
    const distanceMiles = Number(
      haversineMiles(centerLat, centerLng, place.lat, place.lng).toFixed(1)
    );
    const parsedAddr = parseAddressParts(
      place.address,
      geo.displayName.split(',')[0]?.trim() || request.query,
      stateCode
    );

    // Competitive Squeeze vs. Monopoly Detector (1.5mi & 2.5mi radii)
    let nearbyRivalCount = 0;
    let rivalsWithin15MiCount = 0;
    let strongestCloseRival: {
      name: string;
      distanceMiles: number;
      rating: number;
      reviewCount: number;
    } | null = null;

    for (let j = 0; j < allPlaces.length; j += 1) {
      if (j === idx) continue;
      const rival = allPlaces[j];
      const d = haversineMiles(place.lat, place.lng, rival.lat, rival.lng);
      if (d <= 2.5) nearbyRivalCount += 1;
      if (d <= 1.5) {
        rivalsWithin15MiCount += 1;
        const looksModernCardMega =
          rival.rating >= 4.1 &&
          (rival.reviewCount >= 55 || MODERN_RIVAL_NAME_REGEX.test(rival.storeName));
        if (
          looksModernCardMega &&
          (!strongestCloseRival || rival.rating > strongestCloseRival.rating)
        ) {
          strongestCloseRival = {
            name: rival.storeName,
            distanceMiles: Number(d.toFixed(1)),
            rating: rival.rating,
            reviewCount: rival.reviewCount,
          };
        }
      }
    }

    // Match live /buy buyers against this store
    const matchedBuyers: Array<{ signal: BuyerDemandSignal; distanceMiles: number | null }> = [];
    for (const signal of buyerSignals) {
      const m = matchBuyerSignalToMarket(signal, {
        city: parsedAddr.city,
        state: parsedAddr.state,
        lat: place.lat,
        lng: place.lng,
        askingPrice: stateAvgSalePriceUsd,
      });
      if (m.matched) {
        matchedBuyers.push({ signal, distanceMiles: m.distanceMiles });
      }
    }

    const readyNowBuyerCount = matchedBuyers.filter(
      (b) => b.signal.timeline === 'Ready now' || b.signal.timeline === 'Within 1–3 months'
    ).length;

    const distances = matchedBuyers
      .map((b) => b.distanceMiles)
      .filter((d): d is number => typeof d === 'number' && Number.isFinite(d));
    const closestBuyerMiles =
      distances.length > 0 ? Number(Math.min(...distances).toFixed(1)) : null;
    const matchedBudgetSummary = summarizeBuyerBudgets(matchedBuyers.map((b) => b.signal));

    const details = placeDetailsByPlaceId.get(place.placeId) ?? null;
    const solar = solarByPlaceId.get(place.placeId) ?? null;
    const perplexityIntel = perplexityResult.map.get(place.placeId) ?? null;
    const geminiAnalysis = geminiResult.map.get(place.placeId) ?? null;

    const mergedReviewDates = Array.from(
      new Set([
        ...(place.reviewPublishDatesIso ?? []),
        ...(details?.reviewPublishDatesIso ?? []),
      ])
    );
    const mergedReviewSnippets = Array.from(
      new Set([...(place.reviewSnippets ?? []), ...(details?.reviewSnippets ?? [])])
    ).slice(0, 6);
    const mergedTypes = Array.from(
      new Set([...(place.placeTypes ?? []), ...(details?.placeTypes ?? [])])
    );
    const hasSubpremise = Boolean(place.hasSubpremise || details?.hasSubpremise);

    const reviewHistory = computeReviewHistoryAndInactivity(mergedReviewDates);
    const formatDetect = detectBuildingFormatAndSqFt({
      address: place.address,
      roofAreaSqFt: place.footprintOverride?.roofAreaSqFt ?? solar?.roofAreaSqFt ?? null,
      roofSegmentCount: solar?.roofSegmentCount ?? null,
      placeTypes: mergedTypes,
      hasSubpremise,
    });

    const buildingFootprint: ScoutBuildingFootprintTelemetry = {
      estimatedSqFt: place.footprintOverride?.estimatedSqFt ?? formatDetect.estimatedSqFt,
      roofAreaSqFt: place.footprintOverride?.roofAreaSqFt ?? solar?.roofAreaSqFt ?? null,
      buildingFormat: place.footprintOverride?.buildingFormat ?? formatDetect.buildingFormat,
      buildingFormatReason:
        place.footprintOverride?.buildingFormatReason ?? formatDetect.reason,
      reviewHistoryYears:
        place.footprintOverride?.reviewHistoryYears ?? reviewHistory.reviewHistoryYears,
      oldestReviewDateIso:
        place.footprintOverride?.oldestReviewDateIso ?? reviewHistory.oldestReviewDateIso,
      reviewInactivityMonths:
        place.footprintOverride?.reviewInactivityMonths ??
        reviewHistory.reviewInactivityMonths,
      webFootprintStatus:
        place.footprintOverride?.webFootprintStatus ??
        perplexityIntel?.webFootprintStatus ??
        (place.website ? 'active_web_presence' : 'missing_website'),
      perplexitySummary:
        place.footprintOverride?.perplexitySummary ?? perplexityIntel?.summary ?? null,
      localMarketMentions:
        place.footprintOverride?.localMarketMentions ??
        perplexityIntel?.localMarketMentions ??
        [],
    };

    const scored = scoreScoutTarget({
      storeName: place.storeName,
      city: parsedAddr.city,
      stateCode: parsedAddr.state,
      rating: place.rating,
      reviewCount: place.reviewCount,
      reviewSnippets: mergedReviewSnippets,
      reviewPublishDatesIso: mergedReviewDates,
      hasWebsite: Boolean(place.website),
      hasPhone: Boolean(place.phone),
      nearbyRivalCount,
      rivalsWithin15MiCount,
      squeezedByRival: strongestCloseRival,
      renterPct: territoryRenterPct,
      medianIncomeUsd: territoryMedianIncomeUsd,
      hudTwoBrFmrUsd: territoryHudTwoBrFmrUsd,
      stateHudBaselineUsd: cal.hud2BrFmrBaseline,
      walkScore: walkScoreResult.walkScore,
      transitScore: walkScoreResult.transitScore,
      electricCentsKwh,
      gasDollarsMcf,
      tariffTier,
      utilityProviderName: nrelResult.utilityName,
      roofAreaSqFt: buildingFootprint.roofAreaSqFt,
      solarPotentialKw: solar?.solarPotentialKw ?? null,
      solarAnnualOffsetUsd: solar?.solarAnnualOffsetUsd ?? null,
      stateAvgSalePriceUsd,
      stateBaselineMultiple,
      matchedBuyerCount: matchedBuyers.length,
      readyNowBuyerCount,
      matchedBudgetSummary,
      closestBuyerMiles,
      searchRadiusMiles: request.radiusMiles,
      buildingFootprint,
      geminiReviewAnalysis: geminiAnalysis,
    });

    const stableId = `scout_${crypto
      .createHash('sha1')
      .update(`${place.placeId}|${place.address}`)
      .digest('hex')
      .slice(0, 16)}`;

    return {
      id: stableId,
      placeId: place.placeId,
      storeName: place.storeName,
      address: place.address,
      city: parsedAddr.city,
      state: parsedAddr.state,
      zipCode: parsedAddr.zipCode,
      lat: place.lat,
      lng: place.lng,
      distanceMiles,
      phone: place.phone,
      website: place.website,
      googleRating: place.rating,
      reviewCount: place.reviewCount,
      businessStatus: place.businessStatus,
      source: place.source,
      exitScore: scored.exitScore,
      sellerArchetype: scored.sellerArchetype,
      archetypeReason: scored.archetypeReason,
      triggerLabel: scored.triggerLabel,
      triggerTags: scored.triggerTags,
      evidenceChips: scored.evidenceChips,
      dimensions: scored.dimensions,
      isBuyerOverlapMatch: scored.isBuyerOverlapMatch,
      isValueAddAgingMatch: scored.isValueAddAgingMatch,
      isHighMultipleSbaMatch: scored.isHighMultipleSbaMatch,
      isLongReviewHistoryMatch: scored.isLongReviewHistoryMatch,
      competitionProfile: scored.competitionProfile,
      squeezedByRivalName:
        scored.competitionProfile === 'squeezed' && strongestCloseRival
          ? strongestCloseRival.name
          : null,
      squeezedByRivalDistanceMi:
        scored.competitionProfile === 'squeezed' && strongestCloseRival
          ? strongestCloseRival.distanceMiles
          : null,
      squeezedByRivalRating:
        scored.competitionProfile === 'squeezed' && strongestCloseRival
          ? strongestCloseRival.rating
          : null,
      agingReviewSignals: scored.agingReviewSignals,
      reviewInactivityDetected: scored.reviewInactivityDetected,
      ownershipEvidence: null,
      geminiReviewSummary: geminiAnalysis?.summary || null,
      nearbyRivalCount,
      rivalsWithin15MiCount,
      matchedBuyerCount: matchedBuyers.length,
      readyNowBuyerCount,
      matchedBudgetSummary,
      closestBuyerMiles,
      bovLowUsd: scored.bovLowUsd,
      bovMidUsd: scored.bovMidUsd,
      bovHighUsd: scored.bovHighUsd,
      estMultiple: scored.estMultiple,
      estAnnualGrossUsd: scored.estAnnualGrossUsd,
      estAnnualSdeUsd: scored.estAnnualSdeUsd,
      renterPct: territoryRenterPct,
      medianIncomeUsd: territoryMedianIncomeUsd,
      hudTwoBrFmrUsd: territoryHudTwoBrFmrUsd,
      walkScore: walkScoreResult.walkScore,
      transitScore: walkScoreResult.transitScore,
      buildingFootprint,
      utilitySolar: {
        electricCentsKwh,
        gasDollarsMcf,
        tariffTier,
        utilityProviderName: nrelResult.utilityName,
        roofAreaSqFt: buildingFootprint.roofAreaSqFt,
        solarPotentialKw: solar?.solarPotentialKw ?? null,
        solarAnnualOffsetUsd: solar?.solarAnnualOffsetUsd ?? null,
      },
    };
  });

  // Compute archetype breakdown across all scanned stores before filtering
  const archetypeCounts: Record<SellerArchetype, number> = {
    'Burned-Out Value-Add': 0,
    'Squeezed Coin Operator': 0,
    'Established Store — Long Review History': 0,
  };
  for (const t of allScoredTargets) {
    archetypeCounts[t.sellerArchetype] = (archetypeCounts[t.sellerArchetype] || 0) + 1;
  }

  // 5. Filter & Rank
  const f = request.filters;
  const filtered = allScoredTargets.filter((t) => {
    if (f.buyerOverlapOnly && !t.isBuyerOverlapMatch) return false;
    if (f.valueAddAgingOnly && !t.isValueAddAgingMatch) return false;
    if (f.highMultipleSbaOnly && !t.isHighMultipleSbaMatch) return false;
    if (f.archetype !== 'all' && t.sellerArchetype !== f.archetype) return false;
    if (f.competitionMode === 'high_squeeze' && t.competitionProfile !== 'squeezed') return false;
    if (f.competitionMode === 'low_monopoly' && t.competitionProfile !== 'monopoly') return false;
    if (f.longReviewHistoryOnly && !t.isLongReviewHistoryMatch) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (b.exitScore !== a.exitScore) return b.exitScore - a.exitScore;
    if (b.matchedBuyerCount !== a.matchedBuyerCount) {
      return b.matchedBuyerCount - a.matchedBuyerCount;
    }
    return a.distanceMiles - b.distanceMiles;
  });

  const ranked = filtered.slice(0, request.maxResults);

  return {
    ok: true,
    territory: {
      query: request.query,
      displayName: geo.displayName || request.query,
      stateCode,
      centerLat,
      centerLng,
      radiusMiles: request.radiusMiles,
      renterPct: territoryRenterPct,
      medianIncomeUsd: territoryMedianIncomeUsd,
      hudTwoBrFmrUsd: territoryHudTwoBrFmrUsd,
      walkScore: walkScoreResult.walkScore,
      electricCentsKwh,
      gasDollarsMcf,
      tariffTier,
      activeBuyerCountInTerritory: territoryDemand.liveMandateCount,
      readyNowBuyerCount: territoryDemand.readyNowOr90dCount,
      buyerBudgetRangeLabel: summarizeBuyerBudgets(territoryMatchedSignals),
      totalScanned: allPlaces.length,
      totalMatched: ranked.length,
      archetypeCounts,
      apiSources: {
        googlePlaces: placesResult.live ? 'live' : 'fallback',
        geminiReviews: geminiResult.live ? 'live' : 'heuristic',
        perplexitySonar: perplexityResult.live ? 'live' : 'not_configured',
        censusAcs: censusResult.live ? 'live' : 'calibrated',
        hudSafmr: hudResult.live ? 'live' : 'calibrated',
        walkScore: walkScoreResult.live ? 'live' : 'not_configured',
        utilityTariffs: utilityTariffsLive ? 'live' : 'calibrated',
        googleSolar: solarConfigured && solarHitCount > 0 ? 'live' : 'not_configured',
        buyerMandates: 'live',
      },
    },
    targets: ranked,
  };
}

// ---------------------------------------------------------------------------
// Off-Market Seller Outreach Pipeline Persistence (`scout_leads`)
// ---------------------------------------------------------------------------

const sessionScoutLeads = new Map<string, ScoutLeadRecord>();

function readFsStr(fields: Record<string, Record<string, unknown>>, key: string): string {
  const v = fields[key]?.stringValue;
  return typeof v === 'string' ? v : '';
}

function readFsNum(fields: Record<string, Record<string, unknown>>, key: string): number {
  const i = fields[key]?.integerValue;
  const d = fields[key]?.doubleValue;
  if (typeof i === 'string' || typeof i === 'number') {
    const n = Number(i);
    return Number.isFinite(n) ? n : 0;
  }
  if (typeof d === 'number' && Number.isFinite(d)) return d;
  return 0;
}

function readFsTs(fields: Record<string, Record<string, unknown>>, key: string): string {
  const ts = fields[key]?.timestampValue;
  return typeof ts === 'string' ? ts : '';
}

function readFsArr(fields: Record<string, Record<string, unknown>>, key: string): string[] {
  const arr = fields[key]?.arrayValue as { values?: Array<{ stringValue?: unknown }> } | undefined;
  if (!arr?.values || !Array.isArray(arr.values)) return [];
  return arr.values
    .map((v) => (typeof v?.stringValue === 'string' ? v.stringValue : ''))
    .filter(Boolean);
}

function encodeScoutLeadFields(lead: ScoutLeadRecord): Record<string, unknown> {
  return {
    id: { stringValue: lead.id },
    workspaceScope: { stringValue: 'broker_admin' },
    placeId: { stringValue: lead.placeId.slice(0, 140) },
    storeName: { stringValue: lead.storeName.slice(0, 160) },
    address: { stringValue: lead.address.slice(0, 240) },
    city: { stringValue: lead.city.slice(0, 100) },
    state: { stringValue: lead.state.slice(0, 8) },
    zipCode: { stringValue: lead.zipCode.slice(0, 16) },
    phone: { stringValue: lead.phone.slice(0, 40) },
    website: { stringValue: lead.website.slice(0, 300) },
    googleRating: { doubleValue: Number(lead.googleRating.toFixed(1)) },
    reviewCount: { integerValue: String(Math.round(lead.reviewCount)) },
    exitScore: { integerValue: String(Math.round(lead.exitScore)) },
    sellerArchetype: { stringValue: lead.sellerArchetype },
    triggerLabel: { stringValue: lead.triggerLabel.slice(0, 220) },
    triggerTags: {
      arrayValue: {
        values: lead.triggerTags.slice(0, 6).map((t) => ({ stringValue: t.slice(0, 48) })),
      },
    },
    evidenceTags: {
      arrayValue: {
        values: lead.evidenceTags.slice(0, 6).map((t) => ({ stringValue: t.slice(0, 64) })),
      },
    },
    bovLowUsd: { doubleValue: Math.round(lead.bovLowUsd) },
    bovHighUsd: { doubleValue: Math.round(lead.bovHighUsd) },
    estMultiple: { doubleValue: Number(lead.estMultiple.toFixed(2)) },
    matchedBuyerCount: { integerValue: String(Math.round(lead.matchedBuyerCount)) },
    matchedBudgetSummary: { stringValue: lead.matchedBudgetSummary.slice(0, 80) },
    renterPct: { doubleValue: Math.round(lead.renterPct) },
    stage: { stringValue: lead.stage },
    ownerName: { stringValue: lead.ownerName.slice(0, 120) },
    ownerEmail: { stringValue: lead.ownerEmail.slice(0, 160) },
    ownerPhone: { stringValue: lead.ownerPhone.slice(0, 40) },
    ownerContactNotes: { stringValue: lead.ownerContactNotes.slice(0, 2000) },
    lastContactedAt: { stringValue: lead.lastContactedAt.slice(0, 64) },
    ownershipEvidence: lead.ownershipEvidence
      ? {
          mapValue: {
            fields: {
              sourceType: { stringValue: lead.ownershipEvidence.sourceType },
              yearsOwned: { doubleValue: lead.ownershipEvidence.yearsOwned },
              sourceNote: { stringValue: lead.ownershipEvidence.sourceNote.slice(0, 500) },
              verifiedAtIso: { stringValue: lead.ownershipEvidence.verifiedAtIso.slice(0, 64) },
            },
          },
        }
      : { nullValue: null },
  };
}

function decodeOwnershipEvidence(
  fields: Record<string, Record<string, unknown>>
): ScoutOwnershipEvidence | null {
  const map = fields['ownershipEvidence']?.mapValue as
    | { fields?: Record<string, Record<string, unknown>> }
    | undefined;
  if (!map?.fields) return null;
  const sourceType = readFsStr(map.fields, 'sourceType');
  if (!OWNERSHIP_EVIDENCE_SOURCES.includes(sourceType as OwnershipEvidenceSource)) {
    return null;
  }
  return {
    sourceType: sourceType as OwnershipEvidenceSource,
    yearsOwned: readFsNum(map.fields, 'yearsOwned'),
    sourceNote: readFsStr(map.fields, 'sourceNote'),
    verifiedAtIso: readFsStr(map.fields, 'verifiedAtIso'),
  };
}

function decodeScoutLeadDoc(
  docName: string,
  fields: Record<string, Record<string, unknown>>
): ScoutLeadRecord | null {
  const id = readFsStr(fields, 'id') || docName.split('/').pop() || '';
  const storeName = readFsStr(fields, 'storeName');
  if (!id || !storeName) return null;
  const rawStage = readFsStr(fields, 'stage');
  const stage = (
    ['Scouted', 'Feeling-Out Sent', 'Warm Reply', 'BOV Delivered', 'Sent to GSE Intake'].includes(
      rawStage
    )
      ? rawStage
      : 'Scouted'
  ) as ScoutLeadRecord['stage'];

  const rawArchetype = readFsStr(fields, 'sellerArchetype');
  const sellerArchetype: SellerArchetype = SELLER_ARCHETYPES.includes(
    rawArchetype as SellerArchetype
  )
    ? (rawArchetype as SellerArchetype)
    : 'Burned-Out Value-Add';

  return {
    id,
    workspaceScope: 'broker_admin',
    placeId: readFsStr(fields, 'placeId'),
    storeName,
    address: readFsStr(fields, 'address'),
    city: readFsStr(fields, 'city'),
    state: readFsStr(fields, 'state'),
    zipCode: readFsStr(fields, 'zipCode'),
    phone: readFsStr(fields, 'phone'),
    website: readFsStr(fields, 'website'),
    googleRating: readFsNum(fields, 'googleRating'),
    reviewCount: Math.round(readFsNum(fields, 'reviewCount')),
    exitScore: Math.round(readFsNum(fields, 'exitScore')),
    sellerArchetype,
    triggerLabel: readFsStr(fields, 'triggerLabel') || 'Off-Market Target',
    triggerTags: readFsArr(fields, 'triggerTags'),
    evidenceTags: readFsArr(fields, 'evidenceTags'),
    bovLowUsd: readFsNum(fields, 'bovLowUsd'),
    bovHighUsd: readFsNum(fields, 'bovHighUsd'),
    estMultiple: readFsNum(fields, 'estMultiple'),
    matchedBuyerCount: Math.round(readFsNum(fields, 'matchedBuyerCount')),
    matchedBudgetSummary: readFsStr(fields, 'matchedBudgetSummary'),
    renterPct: readFsNum(fields, 'renterPct'),
    stage,
    ownerName: readFsStr(fields, 'ownerName'),
    ownerEmail: readFsStr(fields, 'ownerEmail'),
    ownerPhone: readFsStr(fields, 'ownerPhone'),
    ownerContactNotes: readFsStr(fields, 'ownerContactNotes'),
    lastContactedAt: readFsStr(fields, 'lastContactedAt'),
    ownershipEvidence: decodeOwnershipEvidence(fields),
    createdAtIso: readFsTs(fields, 'createdAt') || new Date().toISOString(),
    updatedAtIso: readFsTs(fields, 'updatedAt') || new Date().toISOString(),
  };
}

export async function listScoutLeads(adminFirebaseToken?: string): Promise<ScoutLeadRecord[]> {
  const merged = new Map<string, ScoutLeadRecord>();
  for (const lead of sessionScoutLeads.values()) {
    merged.set(lead.id, lead);
  }

  const db = getFirestoreRestConfig();
  if (db && adminFirebaseToken) {
    try {
      const queryUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:runQuery?key=${encodeURIComponent(
        db.apiKey
      )}`;
      const resp = await fetch(queryUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminFirebaseToken}`,
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'scout_leads' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'workspaceScope' },
                op: 'EQUAL',
                value: { stringValue: 'broker_admin' },
              },
            },
            limit: 200,
          },
        }),
      });
      if (resp.ok) {
        const rows = (await resp.json()) as Array<{
          document?: { name?: string; fields?: Record<string, Record<string, unknown>> };
        }>;
        for (const row of rows) {
          if (!row.document?.fields) continue;
          const decoded = decodeScoutLeadDoc(row.document.name || '', row.document.fields);
          if (decoded) {
            merged.set(decoded.id, decoded);
            sessionScoutLeads.set(decoded.id, decoded);
          }
        }
      }
    } catch (err) {
      console.error(
        '[DealScoutService] Failed to query scout_leads:',
        err instanceof Error ? err.message : 'Unknown error'
      );
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) => new Date(b.updatedAtIso).getTime() - new Date(a.updatedAtIso).getTime()
  );
}

export async function upsertScoutLead(
  input: ScoutLeadCreateInput,
  adminFirebaseToken?: string
): Promise<{ lead: ScoutLeadRecord; firestorePersisted: boolean }> {
  const nowIso = new Date().toISOString();
  const id =
    input.id ||
    `scout_${crypto
      .createHash('sha1')
      .update(`${input.placeId || input.storeName}|${input.address}`)
      .digest('hex')
      .slice(0, 16)}`;

  const existing = sessionScoutLeads.get(id);
  const record: ScoutLeadRecord = {
    id,
    workspaceScope: 'broker_admin',
    placeId: input.placeId || existing?.placeId || '',
    storeName: input.storeName,
    address: input.address,
    city: input.city,
    state: input.state,
    zipCode: input.zipCode,
    phone: input.phone,
    website: input.website,
    googleRating: input.googleRating,
    reviewCount: input.reviewCount,
    exitScore: input.exitScore,
    sellerArchetype: input.sellerArchetype || existing?.sellerArchetype || 'Burned-Out Value-Add',
    triggerLabel: input.triggerLabel,
    triggerTags: input.triggerTags.slice(0, 6),
    evidenceTags:
      input.evidenceTags && input.evidenceTags.length > 0
        ? input.evidenceTags.slice(0, 6)
        : existing?.evidenceTags ?? [],
    bovLowUsd: input.bovLowUsd,
    bovHighUsd: input.bovHighUsd,
    estMultiple: input.estMultiple,
    matchedBuyerCount: input.matchedBuyerCount,
    matchedBudgetSummary: input.matchedBudgetSummary,
    renterPct: input.renterPct,
    stage: input.stage,
    ownerName: input.ownerName || existing?.ownerName || '',
    ownerEmail: input.ownerEmail || existing?.ownerEmail || '',
    ownerPhone: input.ownerPhone || existing?.ownerPhone || '',
    ownerContactNotes: input.ownerContactNotes || existing?.ownerContactNotes || '',
    lastContactedAt: input.lastContactedAt || existing?.lastContactedAt || '',
    ownershipEvidence: input.ownershipEvidence ?? existing?.ownershipEvidence ?? null,
    createdAtIso: existing?.createdAtIso || nowIso,
    updatedAtIso: nowIso,
  };

  sessionScoutLeads.set(id, record);

  const db = getFirestoreRestConfig();
  if (!db || !adminFirebaseToken) {
    return { lead: record, firestorePersisted: false };
  }

  let docExists = false;
  let existingCreatedAtTs = '';
  try {
    const getUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/scout_leads/${encodeURIComponent(
      id
    )}?key=${encodeURIComponent(db.apiKey)}`;
    const getResp = await fetch(getUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminFirebaseToken}` },
    });
    if (getResp.ok) {
      const json = (await getResp.json()) as {
        fields?: Record<string, Record<string, unknown>>;
      };
      docExists = true;
      existingCreatedAtTs = readFsTs(json.fields || {}, 'createdAt');
    }
  } catch {
    // proceed as create
  }

  const fields = encodeScoutLeadFields(record);
  const updateTransforms: Array<{ fieldPath: string; setToServerValue: 'REQUEST_TIME' }> = [
    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
  ];
  if (docExists && existingCreatedAtTs) {
    fields.createdAt = { timestampValue: existingCreatedAtTs };
  } else {
    updateTransforms.unshift({ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' });
  }

  const commitUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:commit?key=${encodeURIComponent(
    db.apiKey
  )}`;

  try {
    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminFirebaseToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${db.dbPath}/documents/scout_leads/${id}`,
              fields,
            },
            updateTransforms,
          },
        ],
      }),
    });
    if (!resp.ok) {
      const errTxt = (await resp.text()).slice(0, 240);
      console.error(`[DealScoutService] scout_leads commit HTTP ${resp.status}: ${errTxt}`);
      return { lead: record, firestorePersisted: false };
    }
    return { lead: record, firestorePersisted: true };
  } catch (err) {
    console.error(
      '[DealScoutService] scout_leads commit error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return { lead: record, firestorePersisted: false };
  }
}

export async function updateScoutLead(
  id: string,
  patch: ScoutLeadUpdateInput,
  adminFirebaseToken?: string
): Promise<{ lead: ScoutLeadRecord | null; firestorePersisted: boolean }> {
  let existing = sessionScoutLeads.get(id) ?? null;

  const db = getFirestoreRestConfig();
  let existingCreatedAtTs = '';
  if (db && adminFirebaseToken) {
    try {
      const getUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/scout_leads/${encodeURIComponent(
        id
      )}?key=${encodeURIComponent(db.apiKey)}`;
      const getResp = await fetch(getUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminFirebaseToken}` },
      });
      if (getResp.ok) {
        const json = (await getResp.json()) as {
          name?: string;
          fields?: Record<string, Record<string, unknown>>;
        };
        if (json.fields) {
          existingCreatedAtTs = readFsTs(json.fields, 'createdAt');
          const decoded = decodeScoutLeadDoc(json.name || id, json.fields);
          if (decoded) existing = decoded;
        }
      }
    } catch {
      // fallback to session cache
    }
  }

  if (!existing) {
    return { lead: null, firestorePersisted: false };
  }

  const updated: ScoutLeadRecord = {
    ...existing,
    stage: patch.stage ?? existing.stage,
    sellerArchetype: patch.sellerArchetype ?? existing.sellerArchetype,
    evidenceTags: patch.evidenceTags ?? existing.evidenceTags,
    ownerName: patch.ownerName ?? existing.ownerName,
    ownerEmail: patch.ownerEmail ?? existing.ownerEmail,
    ownerPhone: patch.ownerPhone ?? existing.ownerPhone,
    ownerContactNotes: patch.ownerContactNotes ?? existing.ownerContactNotes,
    lastContactedAt: patch.lastContactedAt ?? existing.lastContactedAt,
    ownershipEvidence:
      patch.ownershipEvidence !== undefined
        ? patch.ownershipEvidence
        : existing.ownershipEvidence,
    updatedAtIso: new Date().toISOString(),
  };

  sessionScoutLeads.set(id, updated);

  if (!db || !adminFirebaseToken || !existingCreatedAtTs) {
    return { lead: updated, firestorePersisted: false };
  }

  const fields = encodeScoutLeadFields(updated);
  fields.createdAt = { timestampValue: existingCreatedAtTs };

  try {
    const commitUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:commit?key=${encodeURIComponent(
      db.apiKey
    )}`;
    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminFirebaseToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${db.dbPath}/documents/scout_leads/${id}`,
              fields,
            },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
      }),
    });
    return { lead: updated, firestorePersisted: resp.ok };
  } catch {
    return { lead: updated, firestorePersisted: false };
  }
}

export async function deleteScoutLead(
  id: string,
  adminFirebaseToken?: string
): Promise<{ deleted: boolean; firestoreDeleted: boolean }> {
  const existed = sessionScoutLeads.delete(id);
  const db = getFirestoreRestConfig();
  if (!db || !adminFirebaseToken) {
    return { deleted: existed, firestoreDeleted: false };
  }
  try {
    const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/scout_leads/${encodeURIComponent(
      id
    )}?key=${encodeURIComponent(db.apiKey)}`;
    const resp = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminFirebaseToken}` },
    });
    return { deleted: existed || resp.ok, firestoreDeleted: resp.ok };
  } catch {
    return { deleted: existed, firestoreDeleted: false };
  }
}

export function __resetDealScoutStoreForTests(): void {
  sessionScoutLeads.clear();
}
