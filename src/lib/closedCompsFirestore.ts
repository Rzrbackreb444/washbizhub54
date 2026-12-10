/**
 * Firestore Client for Anonymized Verified Closed Laundromat Comps (`closed_comps`).
 *
 * - Reads only public verified comps (`where('isPublic', '==', true)`, `limit(50)`) so
 *   queries satisfy the strict Eight Pillars security rule without blanket list access.
 * - Caches session reads in memory and merges cleanly with verified baseline comps.
 * - Restricts writes to verified broker admins (`isAdmin()` enforced in firestore.rules).
 */

import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  type ClosedCompDealStructure,
  type ClosedCompSource,
  type ClosedCompVerificationType,
  type ClosedDealComp,
} from '../../shared/data/closedComps';
import type { UsMarketArchetype } from '../../shared/data/usMarketCalibration';

const VALID_ARCHETYPES = new Set<UsMarketArchetype>([
  'urban_coastal',
  'sunbelt_growth',
  'midwest_suburban',
  'mountain_west',
  'rural_regional',
]);

const VALID_STRUCTURES = new Set<ClosedCompDealStructure>([
  'business_only',
  'business_and_real_estate',
]);

const VALID_VERIFICATIONS = new Set<ClosedCompVerificationType>([
  'utility_card_verified',
  'tax_return_verified',
  'hybrid_partial',
]);

const VALID_SOURCES = new Set<ClosedCompSource>([
  'gse_verified',
  'market_benchmark',
]);

let cachedLiveComps: ClosedDealComp[] | null = null;
let inflightFetch: Promise<ClosedDealComp[]> | null = null;

function parseFirestoreClosedComp(rawId: string, data: Record<string, unknown>): ClosedDealComp | null {
  const archetype = String(data.marketArchetype ?? '') as UsMarketArchetype;
  const dealStructure = String(data.dealStructure ?? '') as ClosedCompDealStructure;
  const verificationType = String(data.verificationType ?? '') as ClosedCompVerificationType;
  const source = String(data.source ?? 'gse_verified') as ClosedCompSource;

  if (
    !VALID_ARCHETYPES.has(archetype) ||
    !VALID_STRUCTURES.has(dealStructure) ||
    !VALID_VERIFICATIONS.has(verificationType) ||
    !VALID_SOURCES.has(source)
  ) {
    return null;
  }

  const annualGross = Number(data.annualGross);
  const annualSde = Number(data.annualSde);
  const salePrice = Number(data.salePrice);
  const multiplePaid = Number(data.multiplePaid);

  if (
    !Number.isFinite(annualGross) ||
    annualGross <= 0 ||
    !Number.isFinite(annualSde) ||
    annualSde <= 0 ||
    !Number.isFinite(salePrice) ||
    salePrice <= 0 ||
    !Number.isFinite(multiplePaid) ||
    multiplePaid <= 0
  ) {
    return null;
  }

  return {
    id: typeof data.id === 'string' && data.id.trim() ? data.id.trim() : rawId,
    isPublic: data.isPublic === true,
    regionLabel: String(data.regionLabel ?? '').slice(0, 80),
    metroName: String(data.metroName ?? '').slice(0, 60),
    stateCode: String(data.stateCode ?? '').trim().toUpperCase().slice(0, 2),
    marketArchetype: archetype,
    dealStructure,
    annualGross,
    annualSde,
    salePrice,
    multiplePaid: Number(multiplePaid.toFixed(2)),
    leaseYearsAtSale: Math.max(0, Math.min(99, Math.round(Number(data.leaseYearsAtSale ?? 10)))),
    machineCount: Math.max(1, Math.min(500, Math.round(Number(data.machineCount ?? 40)))),
    equipmentAgeYears: Math.max(0, Math.min(40, Math.round(Number(data.equipmentAgeYears ?? 7)))),
    closedQuarter: String(data.closedQuarter ?? '2026 Q1').slice(0, 12),
    verificationType,
    notes: String(data.notes ?? '').slice(0, 280),
    source,
  };
}

export async function fetchPublicClosedComps(forceRefresh = false): Promise<ClosedDealComp[]> {
  if (cachedLiveComps && !forceRefresh) {
    return cachedLiveComps;
  }
  if (inflightFetch && !forceRefresh) {
    return inflightFetch;
  }

  inflightFetch = (async () => {
    try {
      const compsRef = collection(db, 'closed_comps');
      const q = query(compsRef, where('isPublic', '==', true), limit(50));
      const snap = await getDocs(q);
      const parsed: ClosedDealComp[] = [];
      snap.forEach((docSnap) => {
        const comp = parseFirestoreClosedComp(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (comp) parsed.push(comp);
      });
      cachedLiveComps = parsed;
      return parsed;
    } catch {
      // Offline or unpopulated collection gracefully falls back to verified baseline comps
      return cachedLiveComps ?? [];
    } finally {
      inflightFetch = null;
    }
  })();

  return inflightFetch;
}

export interface NewClosedCompInput {
  regionLabel: string;
  metroName: string;
  stateCode: string;
  marketArchetype: UsMarketArchetype;
  dealStructure: ClosedCompDealStructure;
  annualGross: number;
  annualSde: number;
  salePrice: number;
  multiplePaid: number;
  leaseYearsAtSale: number;
  machineCount: number;
  equipmentAgeYears: number;
  closedQuarter: string;
  verificationType: ClosedCompVerificationType;
  notes: string;
}

export async function logVerifiedClosedComp(input: NewClosedCompInput): Promise<ClosedDealComp> {
  const cleanState = input.stateCode.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
  if (cleanState.length !== 2) {
    throw new Error('State code must be a valid 2-letter U.S. state abbreviation.');
  }

  const slugMetro = input.metroName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24) || 'metro';
  const suffix = Math.random().toString(16).slice(2, 10);
  const id = `comp_${cleanState.toLowerCase()}_${slugMetro}_${suffix}`.slice(0, 64);

  const sanitized: ClosedDealComp = {
    id,
    isPublic: true,
    regionLabel: input.regionLabel.trim().slice(0, 80) || `${input.metroName.trim()}, ${cleanState}`,
    metroName: input.metroName.trim().slice(0, 60) || cleanState,
    stateCode: cleanState,
    marketArchetype: input.marketArchetype,
    dealStructure: input.dealStructure,
    annualGross: Math.max(10_000, Math.min(25_000_000, Math.round(input.annualGross))),
    annualSde: Math.max(5_000, Math.min(10_000_000, Math.round(input.annualSde))),
    salePrice: Math.max(20_000, Math.min(50_000_000, Math.round(input.salePrice))),
    multiplePaid: Math.max(0.5, Math.min(12, Number(input.multiplePaid.toFixed(2)))),
    leaseYearsAtSale: Math.max(0, Math.min(99, Math.round(input.leaseYearsAtSale))),
    machineCount: Math.max(1, Math.min(500, Math.round(input.machineCount))),
    equipmentAgeYears: Math.max(0, Math.min(40, Math.round(input.equipmentAgeYears))),
    closedQuarter: input.closedQuarter.trim().slice(0, 12) || '2026 Q1',
    verificationType: input.verificationType,
    notes: input.notes.trim().slice(0, 280) || 'Verified closed laundromat transaction.',
    source: 'gse_verified',
  };

  const docPath = `closed_comps/${id}`;
  try {
    await setDoc(doc(db, 'closed_comps', id), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    cachedLiveComps = [sanitized, ...(cachedLiveComps ?? []).filter((c) => c.id !== sanitized.id)];
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}
