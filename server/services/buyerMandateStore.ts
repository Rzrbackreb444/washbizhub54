/**
 * Server-side Firestore REST persistence, geocoding, and live demand index
 * for the Grand Stage Exits /buy Laundromat Buyer Intake & Auto-Match Portal.
 *
 * - Writes full PII buyer intake records to `buyer_mandates/{mandateId}`
 *   (strictly Admin/Broker-only read/update/delete in firestore.rules).
 * - Mirrors a stripped zero-PII geographic + budget record to `buyer_demand_signals/{mandateId}`
 *   so `/sell` and `/laundromat-valuation-calculator` can display real live
 *   "Verified Grand Stage Exits Buyer Demand" without exposing any buyer PII.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mapCashAvailableToUsd,
  mapExperienceToPrimaryGoal,
  mapFinancingPlanToLegacyCodes,
  mapPurchaseBudgetToBounds,
  mapStoreTypeToArchetypes,
  mapTimelineToLegacyCode,
  mapTravelRadiusToMiles,
  type AdminBuyerMandateRecord,
  type BestContactOption,
  type BuyerDemandSignal,
  type BuyerExperienceOption,
  type BuyerIntakeRequest,
  type BuyerMandateStatus,
  type BuyerTimelineOption,
  type CashAvailableOption,
  type FinancingPlanOption,
  type PurchaseBudgetOption,
  type StoreTypeOption,
  type TravelRadiusOption,
} from '../../shared/schemas/buyerMandate.ts';
import { resolveUsStateCode } from '../../shared/data/usMarketCalibration.ts';
import { resolveMapsApiKeyCandidates } from '../cleanbi-maps.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Deterministic U.S. state centroids (all 50 states + DC) for reliable geocoding fallback. */
const US_STATE_CENTROIDS: Record<string, { lat: number; lng: number; name: string }> = {
  AL: { lat: 32.8067, lng: -86.7911, name: 'Alabama' },
  AK: { lat: 61.3707, lng: -152.4044, name: 'Alaska' },
  AZ: { lat: 33.7298, lng: -111.4312, name: 'Arizona' },
  AR: { lat: 34.9697, lng: -92.3731, name: 'Arkansas' },
  CA: { lat: 36.1162, lng: -119.6816, name: 'California' },
  CO: { lat: 39.0598, lng: -105.3111, name: 'Colorado' },
  CT: { lat: 41.5978, lng: -72.7554, name: 'Connecticut' },
  DE: { lat: 39.3185, lng: -75.5071, name: 'Delaware' },
  DC: { lat: 38.9072, lng: -77.0369, name: 'District of Columbia' },
  FL: { lat: 27.7663, lng: -81.6868, name: 'Florida' },
  GA: { lat: 33.0406, lng: -83.6431, name: 'Georgia' },
  HI: { lat: 21.0943, lng: -157.4983, name: 'Hawaii' },
  ID: { lat: 44.2405, lng: -114.4788, name: 'Idaho' },
  IL: { lat: 40.3495, lng: -88.9861, name: 'Illinois' },
  IN: { lat: 39.8494, lng: -86.2583, name: 'Indiana' },
  IA: { lat: 42.0115, lng: -93.2105, name: 'Iowa' },
  KS: { lat: 38.5266, lng: -96.7265, name: 'Kansas' },
  KY: { lat: 37.6681, lng: -84.6701, name: 'Kentucky' },
  LA: { lat: 31.1695, lng: -91.8678, name: 'Louisiana' },
  ME: { lat: 44.6939, lng: -69.3819, name: 'Maine' },
  MD: { lat: 39.0639, lng: -76.8021, name: 'Maryland' },
  MA: { lat: 42.2302, lng: -71.5301, name: 'Massachusetts' },
  MI: { lat: 43.3266, lng: -84.5361, name: 'Michigan' },
  MN: { lat: 45.6945, lng: -93.9002, name: 'Minnesota' },
  MS: { lat: 32.7416, lng: -89.6787, name: 'Mississippi' },
  MO: { lat: 38.4561, lng: -92.2884, name: 'Missouri' },
  MT: { lat: 46.9219, lng: -110.4544, name: 'Montana' },
  NE: { lat: 41.1254, lng: -98.2681, name: 'Nebraska' },
  NV: { lat: 38.3135, lng: -117.0554, name: 'Nevada' },
  NH: { lat: 43.4525, lng: -71.5639, name: 'New Hampshire' },
  NJ: { lat: 40.2989, lng: -74.521, name: 'New Jersey' },
  NM: { lat: 34.8405, lng: -106.2485, name: 'New Mexico' },
  NY: { lat: 42.1657, lng: -74.9481, name: 'New York' },
  NC: { lat: 35.6301, lng: -79.8064, name: 'North Carolina' },
  ND: { lat: 47.5289, lng: -99.784, name: 'North Dakota' },
  OH: { lat: 40.3888, lng: -82.7649, name: 'Ohio' },
  OK: { lat: 35.5653, lng: -96.9289, name: 'Oklahoma' },
  OR: { lat: 44.572, lng: -122.0709, name: 'Oregon' },
  PA: { lat: 40.5908, lng: -77.2098, name: 'Pennsylvania' },
  RI: { lat: 41.6809, lng: -71.5118, name: 'Rhode Island' },
  SC: { lat: 33.8569, lng: -80.945, name: 'South Carolina' },
  SD: { lat: 44.2998, lng: -99.4388, name: 'South Dakota' },
  TN: { lat: 35.7478, lng: -86.6923, name: 'Tennessee' },
  TX: { lat: 31.0545, lng: -97.5635, name: 'Texas' },
  UT: { lat: 40.15, lng: -111.8624, name: 'Utah' },
  VT: { lat: 44.0459, lng: -72.7107, name: 'Vermont' },
  VA: { lat: 37.7693, lng: -78.17, name: 'Virginia' },
  WA: { lat: 47.4009, lng: -121.4905, name: 'Washington' },
  WV: { lat: 38.4912, lng: -80.9545, name: 'West Virginia' },
  WI: { lat: 44.2685, lng: -89.6165, name: 'Wisconsin' },
  WY: { lat: 42.756, lng: -107.3025, name: 'Wyoming' },
};

/** Major U.S. metro coordinates for instant zero-latency geocoding fallback. */
const MAJOR_METRO_COORDS: Array<{ keywords: string[]; lat: number; lng: number; state: string; label: string }> = [
  { keywords: ['fayetteville', 'bentonville', 'rogers', 'springdale', 'northwest arkansas', 'nwa'], lat: 36.1867, lng: -94.1288, state: 'AR', label: 'Northwest Arkansas, AR' },
  { keywords: ['little rock'], lat: 34.7465, lng: -92.2896, state: 'AR', label: 'Little Rock, AR' },
  { keywords: ['dallas', 'fort worth', 'dfw', 'plano', 'arlington', 'irving'], lat: 32.7767, lng: -96.797, state: 'TX', label: 'Dallas–Fort Worth, TX' },
  { keywords: ['houston', 'katy', 'sugar land', 'woodlands'], lat: 29.7604, lng: -95.3698, state: 'TX', label: 'Houston, TX' },
  { keywords: ['austin', 'round rock'], lat: 30.2672, lng: -97.7431, state: 'TX', label: 'Austin, TX' },
  { keywords: ['san antonio'], lat: 29.4241, lng: -98.4936, state: 'TX', label: 'San Antonio, TX' },
  { keywords: ['atlanta', 'marietta', 'decatur'], lat: 33.749, lng: -84.388, state: 'GA', label: 'Atlanta, GA' },
  { keywords: ['miami', 'fort lauderdale', 'hialeah'], lat: 25.7617, lng: -80.1918, state: 'FL', label: 'Miami, FL' },
  { keywords: ['tampa', 'st petersburg', 'clearwater'], lat: 27.9506, lng: -82.4572, state: 'FL', label: 'Tampa Bay, FL' },
  { keywords: ['orlando'], lat: 28.5383, lng: -81.3792, state: 'FL', label: 'Orlando, FL' },
  { keywords: ['jacksonville'], lat: 30.3322, lng: -81.6557, state: 'FL', label: 'Jacksonville, FL' },
  { keywords: ['phoenix', 'scottsdale', 'mesa', 'tempe'], lat: 33.4484, lng: -112.074, state: 'AZ', label: 'Phoenix, AZ' },
  { keywords: ['los angeles', 'long beach', 'anaheim', 'pasadena'], lat: 34.0522, lng: -118.2437, state: 'CA', label: 'Los Angeles, CA' },
  { keywords: ['san diego'], lat: 32.7157, lng: -117.1611, state: 'CA', label: 'San Diego, CA' },
  { keywords: ['san francisco', 'oakland', 'san jose'], lat: 37.7749, lng: -122.4194, state: 'CA', label: 'San Francisco Bay Area, CA' },
  { keywords: ['sacramento'], lat: 38.5816, lng: -121.4944, state: 'CA', label: 'Sacramento, CA' },
  { keywords: ['new york', 'brooklyn', 'queens', 'bronx', 'manhattan', 'nyc'], lat: 40.7128, lng: -74.006, state: 'NY', label: 'New York, NY' },
  { keywords: ['chicago', 'naperville', 'evanston'], lat: 41.8781, lng: -87.6298, state: 'IL', label: 'Chicago, IL' },
  { keywords: ['philadelphia'], lat: 39.9526, lng: -75.1652, state: 'PA', label: 'Philadelphia, PA' },
  { keywords: ['pittsburgh'], lat: 40.4406, lng: -79.9959, state: 'PA', label: 'Pittsburgh, PA' },
  { keywords: ['denver', 'aurora', 'boulder'], lat: 39.7392, lng: -104.9903, state: 'CO', label: 'Denver, CO' },
  { keywords: ['seattle', 'tacoma', 'bellevue'], lat: 47.6062, lng: -122.3321, state: 'WA', label: 'Seattle, WA' },
  { keywords: ['portland'], lat: 45.5152, lng: -122.6784, state: 'OR', label: 'Portland, OR' },
  { keywords: ['charlotte'], lat: 35.2271, lng: -80.8431, state: 'NC', label: 'Charlotte, NC' },
  { keywords: ['raleigh', 'durham'], lat: 35.7796, lng: -78.6382, state: 'NC', label: 'Raleigh–Durham, NC' },
  { keywords: ['nashville'], lat: 36.1627, lng: -86.7816, state: 'TN', label: 'Nashville, TN' },
  { keywords: ['memphis'], lat: 35.1495, lng: -90.049, state: 'TN', label: 'Memphis, TN' },
  { keywords: ['kansas city'], lat: 39.0997, lng: -94.5786, state: 'MO', label: 'Kansas City, MO' },
  { keywords: ['st louis', 'st. louis'], lat: 38.627, lng: -90.1994, state: 'MO', label: 'St. Louis, MO' },
  { keywords: ['tulsa'], lat: 36.154, lng: -95.9928, state: 'OK', label: 'Tulsa, OK' },
  { keywords: ['oklahoma city', 'okc'], lat: 35.4676, lng: -97.5164, state: 'OK', label: 'Oklahoma City, OK' },
  { keywords: ['columbus'], lat: 39.9612, lng: -82.9988, state: 'OH', label: 'Columbus, OH' },
  { keywords: ['cleveland'], lat: 41.4993, lng: -81.6944, state: 'OH', label: 'Cleveland, OH' },
  { keywords: ['cincinnati'], lat: 39.1031, lng: -84.512, state: 'OH', label: 'Cincinnati, OH' },
  { keywords: ['indianapolis'], lat: 39.7684, lng: -86.1581, state: 'IN', label: 'Indianapolis, IN' },
  { keywords: ['louisville'], lat: 38.2527, lng: -85.7585, state: 'KY', label: 'Louisville, KY' },
  { keywords: ['detroit'], lat: 42.3314, lng: -83.0458, state: 'MI', label: 'Detroit, MI' },
  { keywords: ['minneapolis', 'st paul'], lat: 44.9778, lng: -93.265, state: 'MN', label: 'Minneapolis–St. Paul, MN' },
  { keywords: ['las vegas', 'henderson'], lat: 36.1699, lng: -115.1398, state: 'NV', label: 'Las Vegas, NV' },
  { keywords: ['salt lake'], lat: 40.7608, lng: -111.891, state: 'UT', label: 'Salt Lake City, UT' },
  { keywords: ['boston'], lat: 42.3601, lng: -71.0589, state: 'MA', label: 'Boston, MA' },
  { keywords: ['baltimore'], lat: 39.2904, lng: -76.6122, state: 'MD', label: 'Baltimore, MD' },
  { keywords: ['washington'], lat: 38.9072, lng: -77.0369, state: 'DC', label: 'Washington, DC' },
  { keywords: ['new orleans'], lat: 29.9511, lng: -90.0715, state: 'LA', label: 'New Orleans, LA' },
];

export interface GeocodedBuyerArea {
  lat: number | null;
  lng: number | null;
  stateCode: string;
  displayName: string;
  source: 'google_maps' | 'metro_index' | 'state_centroid' | 'none';
}

interface FirebaseWebConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

function readFirebaseConfig(): FirebaseWebConfig {
  try {
    const cfgPath = path.resolve(__dirname, '../..', 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    return JSON.parse(raw) as FirebaseWebConfig;
  } catch {
    return {};
  }
}

function getDbBase(): { dbPath: string; apiKey: string } | null {
  const cfg = readFirebaseConfig();
  const databaseId =
    cfg.firestoreDatabaseId || 'ai-studio-washbizhub1-363f386e-732c-4d59-af95-0f33bebcb141';
  if (!cfg.projectId || !databaseId || !cfg.apiKey) return null;
  return {
    dbPath: `projects/${cfg.projectId}/databases/${databaseId}`,
    apiKey: cfg.apiKey,
  };
}

function buildRestHeaders(authToken?: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken && authToken.trim()) {
    headers.Authorization = `Bearer ${authToken.trim()}`;
  }
  return headers;
}

// In-process hot caches for immediate consistency & resilience
const inMemorySignals = new Map<string, BuyerDemandSignal>();
const inMemoryMandates = new Map<string, AdminBuyerMandateRecord>();
const geocodeCache = new Map<string, GeocodedBuyerArea>();

export function resolveFallbackGeoForArea(rawArea: string): GeocodedBuyerArea {
  const cleaned = rawArea.trim();
  if (!cleaned) {
    return { lat: null, lng: null, stateCode: 'US', displayName: 'Nationwide', source: 'none' };
  }

  const lower = cleaned.toLowerCase();
  const explicitState = resolveUsStateCode(cleaned);

  for (const metro of MAJOR_METRO_COORDS) {
    if (metro.keywords.some((kw) => lower.includes(kw))) {
      if (!explicitState || explicitState === metro.state) {
        return {
          lat: metro.lat,
          lng: metro.lng,
          stateCode: metro.state,
          displayName: metro.label,
          source: 'metro_index',
        };
      }
    }
  }

  if (explicitState && US_STATE_CENTROIDS[explicitState]) {
    const c = US_STATE_CENTROIDS[explicitState];
    return {
      lat: c.lat,
      lng: c.lng,
      stateCode: explicitState,
      displayName: cleaned,
      source: 'state_centroid',
    };
  }

  return {
    lat: null,
    lng: null,
    stateCode: explicitState || 'US',
    displayName: cleaned,
    source: 'none',
  };
}

export async function geocodeBuyerArea(
  rawArea: string,
  options?: { allowNetwork?: boolean }
): Promise<GeocodedBuyerArea> {
  const cleaned = rawArea.trim();
  if (!cleaned) {
    return { lat: null, lng: null, stateCode: 'US', displayName: 'Nationwide', source: 'none' };
  }

  const cacheKey = cleaned.toLowerCase();
  const cached = geocodeCache.get(cacheKey);
  if (cached) return cached;

  const allowNetwork = options?.allowNetwork !== false;
  if (allowNetwork) {
    const keys = resolveMapsApiKeyCandidates();
    for (const apiKey of keys) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3200);
        const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
          cleaned
        )}&region=us&key=${encodeURIComponent(apiKey)}`;
        const resp = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) continue;
        const json = (await resp.json()) as {
          status?: string;
          results?: Array<{
            formatted_address?: string;
            geometry?: { location?: { lat?: number; lng?: number } };
            address_components?: Array<{ short_name?: string; types?: string[] }>;
          }>;
        };
        if (json.status === 'OK' && json.results?.[0]?.geometry?.location) {
          const hit = json.results[0];
          const lat = hit.geometry?.location?.lat;
          const lng = hit.geometry?.location?.lng;
          if (typeof lat === 'number' && typeof lng === 'number') {
            const stateComp = hit.address_components?.find((c) =>
              c.types?.includes('administrative_area_level_1')
            );
            const stateCode =
              (stateComp?.short_name && /^[A-Z]{2}$/.test(stateComp.short_name)
                ? stateComp.short_name
                : resolveUsStateCode(hit.formatted_address || cleaned)) || 'US';
            const result: GeocodedBuyerArea = {
              lat: Math.round(lat * 100000) / 100000,
              lng: Math.round(lng * 100000) / 100000,
              stateCode,
              displayName: (hit.formatted_address || cleaned).slice(0, 200),
              source: 'google_maps',
            };
            geocodeCache.set(cacheKey, result);
            return result;
          }
        }
      } catch {
        // Fall through to deterministic centroid fallback
      }
    }
  }

  const fallback = resolveFallbackGeoForArea(cleaned);
  geocodeCache.set(cacheKey, fallback);
  return fallback;
}

function buildMandateRecordFromIntake(
  mandateId: string,
  input: BuyerIntakeRequest,
  geo: GeocodedBuyerArea,
  createdAtIso: string
): AdminBuyerMandateRecord {
  const { minPrice, maxPrice } = mapPurchaseBudgetToBounds(input.purchaseBudget);
  const liquidCapital = mapCashAvailableToUsd(input.cashAvailable);
  const travelRadiusMiles = mapTravelRadiusToMiles(input.travelRadius);
  const targetStates =
    geo.stateCode && geo.stateCode !== 'US'
      ? [geo.stateCode]
      : input.travelRadius === 'Open to relocating'
        ? ['US']
        : ['US'];

  return {
    id: mandateId,
    buyerName: input.fullName.trim(),
    buyerEmail: input.email.trim().toLowerCase(),
    buyerPhone: input.phone.trim(),
    stateCode: geo.stateCode || 'US',
    cityArea: input.cityArea.trim() || geo.displayName,
    lat: geo.lat,
    lng: geo.lng,
    travelRadius: input.travelRadius,
    travelRadiusMiles,
    minPrice,
    maxPrice,
    purchaseBudgetTier: input.purchaseBudget,
    cashDownTier: input.cashAvailable,
    storeType: input.storeType,
    financingPlan: input.financingPlan,
    timeline: input.timeline,
    experience: input.experience,
    bestContactMethod: input.bestContact,
    mustHavesNotes: input.mustHavesNotes.trim(),
    targetStates,
    geocodedDisplayName: geo.displayName,
    liquidCapital,
    preApproved:
      input.financingPlan === 'Already pre-approved' ||
      input.financingPlan === 'Cash purchase' ||
      input.cashAvailable === 'Paying cash in full',
    source: 'grand_stage_exits_buy_portal',
    status: 'new',
    teaserCount: 0,
    lastTeaserSentAt: '',
    lastTeaserDealSummary: '',
    createdAtIso,
  };
}

export async function persistBuyerMandateIntake(
  input: BuyerIntakeRequest,
  geo: GeocodedBuyerArea
): Promise<{
  ok: boolean;
  mandateId: string;
  record: AdminBuyerMandateRecord;
  firestorePersisted: boolean;
  error?: string;
}> {
  const mandateId = `bm-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const createdAtIso = new Date().toISOString();
  const record = buildMandateRecordFromIntake(mandateId, input, geo, createdAtIso);

  // Store in hot memory immediately
  inMemoryMandates.set(mandateId, record);
  inMemorySignals.set(mandateId, {
    id: record.id,
    stateCode: record.stateCode,
    cityArea: record.cityArea,
    lat: record.lat,
    lng: record.lng,
    travelRadius: record.travelRadius,
    travelRadiusMiles: record.travelRadiusMiles,
    minPrice: record.minPrice,
    maxPrice: record.maxPrice,
    purchaseBudgetTier: record.purchaseBudgetTier,
    cashDownTier: record.cashDownTier,
    storeType: record.storeType,
    financingPlan: record.financingPlan,
    timeline: record.timeline,
    experience: record.experience,
    createdAtIso: record.createdAtIso,
  });

  const db = getDbBase();
  if (!db) {
    return {
      ok: true,
      mandateId,
      record,
      firestorePersisted: false,
      error: 'Firebase applet config missing.',
    };
  }

  const mandateFields: Record<string, unknown> = {
    id: { stringValue: mandateId },
    workspaceScope: { stringValue: 'broker_admin' },
    ownerUid: { stringValue: '' },
    buyerName: { stringValue: record.buyerName.slice(0, 120) },
    buyerEmail: { stringValue: record.buyerEmail.slice(0, 160) },
    buyerPhone: { stringValue: record.buyerPhone.slice(0, 40) },
    archetypes: {
      arrayValue: {
        values: mapStoreTypeToArchetypes(record.storeType).map((v) => ({ stringValue: v })),
      },
    },
    minPrice: { integerValue: String(Math.round(record.minPrice)) },
    maxPrice: { integerValue: String(Math.round(record.maxPrice)) },
    minMachines: { integerValue: '0' },
    minAnnualSde: { integerValue: '0' },
    realEstatePref: { stringValue: 'either' },
    targetStates: {
      arrayValue: {
        values: record.targetStates.slice(0, 15).map((s) => ({ stringValue: s })),
      },
    },
    targetMetros: { stringValue: record.cityArea.slice(0, 200) },
    corridorType: { stringValue: 'any' },
    primaryGoal: { stringValue: mapExperienceToPrimaryGoal(record.experience) },
    financingTypes: {
      arrayValue: {
        values: mapFinancingPlanToLegacyCodes(record.financingPlan).map((v) => ({ stringValue: v })),
      },
    },
    liquidCapital: { integerValue: String(Math.round(record.liquidCapital)) },
    timeline: { stringValue: mapTimelineToLegacyCode(record.timeline) },
    preApproved: { booleanValue: record.preApproved },
    customNotes: { stringValue: record.mustHavesNotes.slice(0, 2000) },
    source: { stringValue: 'grand_stage_exits_buy_portal' },
    targetCityArea: { stringValue: record.cityArea.slice(0, 180) },
    travelRadius: { stringValue: record.travelRadius },
    travelRadiusMiles: { integerValue: String(Math.round(record.travelRadiusMiles)) },
    storeType: { stringValue: record.storeType },
    experience: { stringValue: record.experience },
    purchaseBudgetTier: { stringValue: record.purchaseBudgetTier },
    cashDownTier: { stringValue: record.cashDownTier },
    financingPlan: { stringValue: record.financingPlan },
    timelineLabel: { stringValue: record.timeline },
    bestContactMethod: { stringValue: record.bestContactMethod },
    geocodedDisplayName: { stringValue: record.geocodedDisplayName.slice(0, 200) },
    status: { stringValue: 'new' },
    teaserCount: { integerValue: '0' },
    lastTeaserSentAt: { stringValue: '' },
    lastTeaserDealSummary: { stringValue: '' },
  };

  if (typeof record.lat === 'number' && Number.isFinite(record.lat)) {
    mandateFields.targetLat = { doubleValue: record.lat };
  }
  if (typeof record.lng === 'number' && Number.isFinite(record.lng)) {
    mandateFields.targetLng = { doubleValue: record.lng };
  }

  const signalFields: Record<string, unknown> = {
    id: { stringValue: mandateId },
    workspaceScope: { stringValue: 'broker_admin' },
    stateCode: { stringValue: record.stateCode.slice(0, 8) },
    cityArea: { stringValue: record.cityArea.slice(0, 180) },
    travelRadius: { stringValue: record.travelRadius },
    travelRadiusMiles: { integerValue: String(Math.round(record.travelRadiusMiles)) },
    minPrice: { integerValue: String(Math.round(record.minPrice)) },
    maxPrice: { integerValue: String(Math.round(record.maxPrice)) },
    purchaseBudgetTier: { stringValue: record.purchaseBudgetTier },
    cashDownTier: { stringValue: record.cashDownTier },
    storeType: { stringValue: record.storeType },
    financingPlan: { stringValue: record.financingPlan },
    timeline: { stringValue: record.timeline },
    experience: { stringValue: record.experience },
  };
  if (typeof record.lat === 'number' && Number.isFinite(record.lat)) {
    signalFields.lat = { doubleValue: record.lat };
  }
  if (typeof record.lng === 'number' && Number.isFinite(record.lng)) {
    signalFields.lng = { doubleValue: record.lng };
  }

  const writes = [
    {
      update: {
        name: `${db.dbPath}/documents/buyer_mandates/${mandateId}`,
        fields: mandateFields,
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
    {
      update: {
        name: `${db.dbPath}/documents/buyer_demand_signals/${mandateId}`,
        fields: signalFields,
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ];

  const commitUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:commit?key=${encodeURIComponent(
    db.apiKey
  )}`;

  try {
    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: buildRestHeaders(),
      body: JSON.stringify({ writes }),
    });
    if (!resp.ok) {
      const errTxt = (await resp.text()).slice(0, 320);
      console.error(`[BuyerMandateStore] Firestore commit HTTP ${resp.status}: ${errTxt}`);
      return {
        ok: true,
        mandateId,
        record,
        firestorePersisted: false,
        error: `Firestore commit HTTP ${resp.status}`,
      };
    }
    return {
      ok: true,
      mandateId,
      record,
      firestorePersisted: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    console.error('[BuyerMandateStore] Firestore commit failed:', msg);
    return {
      ok: true,
      mandateId,
      record,
      firestorePersisted: false,
      error: msg,
    };
  }
}

function readFsString(fields: Record<string, Record<string, unknown>>, key: string): string {
  const v = fields[key]?.stringValue;
  return typeof v === 'string' ? v : '';
}

function readFsNumber(fields: Record<string, Record<string, unknown>>, key: string): number | null {
  const intV = fields[key]?.integerValue;
  const dblV = fields[key]?.doubleValue;
  if (typeof intV === 'string' || typeof intV === 'number') {
    const n = Number(intV);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof dblV === 'number' && Number.isFinite(dblV)) {
    return dblV;
  }
  return null;
}

function readFsTimestamp(fields: Record<string, Record<string, unknown>>, key: string): string {
  const ts = fields[key]?.timestampValue;
  return typeof ts === 'string' ? ts : '';
}

function readFsStringArray(fields: Record<string, Record<string, unknown>>, key: string): string[] {
  const arr = fields[key]?.arrayValue as { values?: Array<{ stringValue?: unknown }> } | undefined;
  if (!arr?.values || !Array.isArray(arr.values)) return [];
  return arr.values
    .map((v) => (typeof v?.stringValue === 'string' ? v.stringValue : ''))
    .filter(Boolean);
}

function parseDemandSignalDoc(
  fields: Record<string, Record<string, unknown>>
): BuyerDemandSignal | null {
  const id = readFsString(fields, 'id');
  if (!id) return null;
  return {
    id,
    stateCode: readFsString(fields, 'stateCode') || 'US',
    cityArea: readFsString(fields, 'cityArea'),
    lat: readFsNumber(fields, 'lat'),
    lng: readFsNumber(fields, 'lng'),
    travelRadius:
      (readFsString(fields, 'travelRadius') as TravelRadiusOption) || 'Within 30 miles',
    travelRadiusMiles: readFsNumber(fields, 'travelRadiusMiles') ?? 30,
    minPrice: readFsNumber(fields, 'minPrice') ?? 0,
    maxPrice: readFsNumber(fields, 'maxPrice') ?? 1_500_000,
    purchaseBudgetTier:
      (readFsString(fields, 'purchaseBudgetTier') as PurchaseBudgetOption) || 'Not sure yet',
    cashDownTier:
      (readFsString(fields, 'cashDownTier') as CashAvailableOption) || 'Not sure yet',
    storeType:
      (readFsString(fields, 'storeType') as StoreTypeOption) || 'Either — show me both',
    financingPlan:
      (readFsString(fields, 'financingPlan') as FinancingPlanOption) || 'SBA loan',
    timeline:
      (readFsString(fields, 'timeline') as BuyerTimelineOption) || 'Within 1–3 months',
    experience:
      (readFsString(fields, 'experience') as BuyerExperienceOption) || 'First laundromat',
    createdAtIso: readFsTimestamp(fields, 'createdAt') || new Date().toISOString(),
  };
}

function parseAdminMandateDoc(
  fields: Record<string, Record<string, unknown>>
): AdminBuyerMandateRecord | null {
  const id = readFsString(fields, 'id');
  const buyerEmail = readFsString(fields, 'buyerEmail');
  if (!id || !buyerEmail) return null;

  const targetStates = readFsStringArray(fields, 'targetStates');
  const cityArea = readFsString(fields, 'targetCityArea') || readFsString(fields, 'targetMetros');
  const minPrice = readFsNumber(fields, 'minPrice') ?? 0;
  const maxPrice = readFsNumber(fields, 'maxPrice') ?? 1_500_000;
  const legacyTimeline = readFsString(fields, 'timeline');
  const timelineLabel =
    (readFsString(fields, 'timelineLabel') as BuyerTimelineOption) ||
    (legacyTimeline === 'immediate_30d'
      ? 'Ready now'
      : legacyTimeline === '1_3_months'
        ? 'Within 1–3 months'
        : legacyTimeline === '3_6_months'
          ? 'Within 3–6 months'
          : '6+ months out');

  return {
    id,
    buyerName: readFsString(fields, 'buyerName') || 'Prospective Buyer',
    buyerEmail,
    buyerPhone: readFsString(fields, 'buyerPhone'),
    stateCode: targetStates[0] || resolveUsStateCode(cityArea) || 'US',
    cityArea,
    lat: readFsNumber(fields, 'targetLat'),
    lng: readFsNumber(fields, 'targetLng'),
    travelRadius:
      (readFsString(fields, 'travelRadius') as TravelRadiusOption) || 'Within 30 miles',
    travelRadiusMiles: readFsNumber(fields, 'travelRadiusMiles') ?? 30,
    minPrice,
    maxPrice,
    purchaseBudgetTier:
      (readFsString(fields, 'purchaseBudgetTier') as PurchaseBudgetOption) ||
      (maxPrice <= 150_000
        ? 'Under $150k'
        : maxPrice <= 300_000
          ? '$150k–$300k'
          : maxPrice <= 500_000
            ? '$300k–$500k'
            : maxPrice <= 750_000
              ? '$500k–$750k'
              : maxPrice <= 1_000_000
                ? '$750k–$1,000,000'
                : 'Over $1,000,000'),
    cashDownTier:
      (readFsString(fields, 'cashDownTier') as CashAvailableOption) || 'Not sure yet',
    storeType:
      (readFsString(fields, 'storeType') as StoreTypeOption) || 'Either — show me both',
    financingPlan:
      (readFsString(fields, 'financingPlan') as FinancingPlanOption) || 'SBA loan',
    timeline: timelineLabel,
    experience:
      (readFsString(fields, 'experience') as BuyerExperienceOption) || 'First laundromat',
    bestContactMethod:
      (readFsString(fields, 'bestContactMethod') as BestContactOption) || 'Phone call',
    mustHavesNotes: readFsString(fields, 'customNotes'),
    targetStates,
    geocodedDisplayName: readFsString(fields, 'geocodedDisplayName') || cityArea,
    liquidCapital: readFsNumber(fields, 'liquidCapital') ?? 0,
    preApproved: Boolean(fields.preApproved?.booleanValue),
    source: readFsString(fields, 'source') || 'marketplace_smart_match',
    status: (readFsString(fields, 'status') as BuyerMandateStatus) || 'new',
    teaserCount: readFsNumber(fields, 'teaserCount') ?? 0,
    lastTeaserSentAt: readFsString(fields, 'lastTeaserSentAt'),
    lastTeaserDealSummary: readFsString(fields, 'lastTeaserDealSummary'),
    createdAtIso: readFsTimestamp(fields, 'createdAt') || new Date().toISOString(),
  };
}

export async function listPublicBuyerDemandSignals(): Promise<BuyerDemandSignal[]> {
  const merged = new Map<string, BuyerDemandSignal>();
  for (const [k, v] of inMemorySignals.entries()) {
    merged.set(k, v);
  }

  const db = getDbBase();
  if (db) {
    const runQueryUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:runQuery?key=${encodeURIComponent(
      db.apiKey
    )}`;
    try {
      const resp = await fetch(runQueryUrl, {
        method: 'POST',
        headers: buildRestHeaders(),
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'buyer_demand_signals' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'workspaceScope' },
                op: 'EQUAL',
                value: { stringValue: 'broker_admin' },
              },
            },
            limit: 250,
          },
        }),
      });
      if (resp.ok) {
        const rows = (await resp.json()) as Array<{
          document?: { fields?: Record<string, Record<string, unknown>> };
        }>;
        for (const row of rows) {
          if (row.document?.fields) {
            const parsed = parseDemandSignalDoc(row.document.fields);
            if (parsed) merged.set(parsed.id, parsed);
          }
        }
      }
    } catch {
      // Return in-memory signals gracefully
    }
  }

  return Array.from(merged.values()).sort((a, b) =>
    b.createdAtIso.localeCompare(a.createdAtIso)
  );
}

export async function listAdminBuyerMandates(
  firebaseAdminIdToken?: string
): Promise<AdminBuyerMandateRecord[]> {
  const merged = new Map<string, AdminBuyerMandateRecord>();
  for (const [k, v] of inMemoryMandates.entries()) {
    merged.set(k, v);
  }

  const db = getDbBase();
  if (db && firebaseAdminIdToken && firebaseAdminIdToken.trim()) {
    const runQueryUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:runQuery?key=${encodeURIComponent(
      db.apiKey
    )}`;
    try {
      const resp = await fetch(runQueryUrl, {
        method: 'POST',
        headers: buildRestHeaders(firebaseAdminIdToken),
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'buyer_mandates' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'workspaceScope' },
                op: 'EQUAL',
                value: { stringValue: 'broker_admin' },
              },
            },
            limit: 250,
          },
        }),
      });
      if (resp.ok) {
        const rows = (await resp.json()) as Array<{
          document?: { fields?: Record<string, Record<string, unknown>> };
        }>;
        for (const row of rows) {
          if (row.document?.fields) {
            const parsed = parseAdminMandateDoc(row.document.fields);
            if (parsed) {
              merged.set(parsed.id, parsed);
              inMemoryMandates.set(parsed.id, parsed);
            }
          }
        }
      }
    } catch {
      // Keep in-memory fallback
    }
  }

  return Array.from(merged.values()).sort((a, b) =>
    b.createdAtIso.localeCompare(a.createdAtIso)
  );
}

export async function getAdminBuyerMandateById(
  mandateId: string,
  firebaseAdminIdToken?: string
): Promise<AdminBuyerMandateRecord | null> {
  const cleanId = mandateId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!cleanId) return null;

  const db = getDbBase();
  if (db && firebaseAdminIdToken && firebaseAdminIdToken.trim()) {
    const docUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/buyer_mandates/${encodeURIComponent(
      cleanId
    )}?key=${encodeURIComponent(db.apiKey)}`;
    try {
      const resp = await fetch(docUrl, {
        headers: buildRestHeaders(firebaseAdminIdToken),
      });
      if (resp.ok) {
        const doc = (await resp.json()) as {
          fields?: Record<string, Record<string, unknown>>;
        };
        if (doc.fields) {
          const parsed = parseAdminMandateDoc(doc.fields);
          if (parsed) {
            inMemoryMandates.set(parsed.id, parsed);
            return parsed;
          }
        }
      }
    } catch {
      // Fall through to in-memory cache
    }
  }

  return inMemoryMandates.get(cleanId) ?? null;
}

export async function updateAdminBuyerMandate(
  mandateId: string,
  patch: {
    status?: BuyerMandateStatus;
    customNotes?: string;
    teaserCount?: number;
    lastTeaserSentAt?: string;
    lastTeaserDealSummary?: string;
  },
  firebaseAdminIdToken?: string
): Promise<{ ok: boolean; record: AdminBuyerMandateRecord | null; firestoreUpdated: boolean }> {
  const cleanId = mandateId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const existing = await getAdminBuyerMandateById(cleanId, firebaseAdminIdToken);

  const updated: AdminBuyerMandateRecord | null = existing
    ? {
        ...existing,
        status: patch.status ?? existing.status,
        mustHavesNotes:
          patch.customNotes !== undefined ? patch.customNotes : existing.mustHavesNotes,
        teaserCount:
          patch.teaserCount !== undefined ? patch.teaserCount : existing.teaserCount,
        lastTeaserSentAt:
          patch.lastTeaserSentAt !== undefined
            ? patch.lastTeaserSentAt
            : existing.lastTeaserSentAt,
        lastTeaserDealSummary:
          patch.lastTeaserDealSummary !== undefined
            ? patch.lastTeaserDealSummary
            : existing.lastTeaserDealSummary,
      }
    : null;

  if (updated) {
    inMemoryMandates.set(cleanId, updated);
  }

  const db = getDbBase();
  if (!db || !firebaseAdminIdToken || !firebaseAdminIdToken.trim()) {
    return { ok: Boolean(updated), record: updated, firestoreUpdated: false };
  }

  const fields: Record<string, unknown> = {};
  const fieldPaths: string[] = [];

  if (patch.status !== undefined) {
    fields.status = { stringValue: patch.status };
    fieldPaths.push('status');
  }
  if (patch.customNotes !== undefined) {
    fields.customNotes = { stringValue: patch.customNotes.slice(0, 2000) };
    fieldPaths.push('customNotes');
  }
  if (patch.teaserCount !== undefined) {
    fields.teaserCount = { integerValue: String(Math.max(0, Math.round(patch.teaserCount))) };
    fieldPaths.push('teaserCount');
  }
  if (patch.lastTeaserSentAt !== undefined) {
    fields.lastTeaserSentAt = { stringValue: patch.lastTeaserSentAt.slice(0, 60) };
    fieldPaths.push('lastTeaserSentAt');
  }
  if (patch.lastTeaserDealSummary !== undefined) {
    fields.lastTeaserDealSummary = { stringValue: patch.lastTeaserDealSummary.slice(0, 300) };
    fieldPaths.push('lastTeaserDealSummary');
  }

  if (fieldPaths.length === 0) {
    return { ok: Boolean(updated), record: updated, firestoreUpdated: false };
  }

  const commitUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:commit?key=${encodeURIComponent(
    db.apiKey
  )}`;

  try {
    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: buildRestHeaders(firebaseAdminIdToken),
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${db.dbPath}/documents/buyer_mandates/${cleanId}`,
              fields,
            },
            updateMask: { fieldPaths },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
      }),
    });
    return {
      ok: resp.ok || Boolean(updated),
      record: updated,
      firestoreUpdated: resp.ok,
    };
  } catch {
    return { ok: Boolean(updated), record: updated, firestoreUpdated: false };
  }
}

export function __resetBuyerMandateStoreForTests() {
  inMemorySignals.clear();
  inMemoryMandates.clear();
  geocodeCache.clear();
}
