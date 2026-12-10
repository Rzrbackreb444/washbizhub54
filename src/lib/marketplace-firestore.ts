/**
 * Firestore persistence layer for WashBizHub Laundromat Marketplace:
 * - Loads live published listings from `marketplace_listings`
 * - Reads NDA-unlocked confidential vault from `marketplace_listings/{id}/vault/confidential`
 * - Persists executed Mutual NDAs to `marketplace_ndas/{ndaId}`
 * - Persists 4-Pillar Smart Match Buyer Mandates to `buyer_mandates/{mandateId}`
 *   AND mirrors into `verified_buyers` so existing Broker CRM workflows stay unified
 * - Allows Broker Admin to publish new Marketplace listings + confidential vaults live
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type {
  BuyerSmartMandate,
  MarketplaceConfidentialVault,
  MarketplaceListing,
} from '../engines/marketplace-matching';
import {
  DEFAULT_DEAL_SCOUT_PREFS,
  type DealScoutAlertPreferences,
} from '../engines/deal-scout';

const LOCAL_NDA_STORAGE_KEY = 'wbh_marketplace_ndas_v1';
const LOCAL_SHORTLIST_KEY = 'wbh_marketplace_shortlist_v1';
const LOCAL_MANDATE_KEY = 'wbh_marketplace_mandate_v1';
const LOCAL_DEAL_SCOUT_PREFS_KEY = 'wbh_deal_scout_prefs_v1';

export interface StoredNdaUnlock {
  listingId: string;
  ndaReceiptId: string;
  signatureHash: string;
  signerName: string;
  signerEmail: string;
  signedAtIso: string;
}

export function loadLocalNdaUnlocks(): Record<string, StoredNdaUnlock> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_NDA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredNdaUnlock>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalNdaUnlock(record: StoredNdaUnlock): Record<string, StoredNdaUnlock> {
  const existing = loadLocalNdaUnlocks();
  const next = { ...existing, [record.listingId]: record };
  try {
    window.localStorage.setItem(LOCAL_NDA_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage restriction
  }
  return next;
}

export function loadLocalShortlist(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_SHORTLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveLocalShortlist(ids: string[]): void {
  try {
    window.localStorage.setItem(LOCAL_SHORTLIST_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage restriction
  }
}

export function loadLocalMandate(): BuyerSmartMandate | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_MANDATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BuyerSmartMandate;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.targetStates)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalMandate(mandate: BuyerSmartMandate | null): void {
  try {
    if (!mandate) {
      window.localStorage.removeItem(LOCAL_MANDATE_KEY);
    } else {
      window.localStorage.setItem(LOCAL_MANDATE_KEY, JSON.stringify(mandate));
    }
  } catch {
    // Ignore storage restriction
  }
}

export function loadLocalDealScoutPrefs(): DealScoutAlertPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_DEAL_SCOUT_PREFS };
  try {
    const raw = window.localStorage.getItem(LOCAL_DEAL_SCOUT_PREFS_KEY);
    if (!raw) return { ...DEFAULT_DEAL_SCOUT_PREFS };
    const parsed = JSON.parse(raw) as Partial<DealScoutAlertPreferences>;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_DEAL_SCOUT_PREFS };
    return {
      enabled: Boolean(parsed.enabled),
      frequency:
        parsed.frequency === 'daily' || parsed.frequency === 'weekly' ? parsed.frequency : 'instant',
      triggers:
        Array.isArray(parsed.triggers) && parsed.triggers.length > 0
          ? parsed.triggers
          : [...DEFAULT_DEAL_SCOUT_PREFS.triggers],
      minMatchScore:
        typeof parsed.minMatchScore === 'number' && Number.isFinite(parsed.minMatchScore)
          ? Math.max(30, Math.min(95, Math.round(parsed.minMatchScore)))
          : DEFAULT_DEAL_SCOUT_PREFS.minMatchScore,
      buyerName: typeof parsed.buyerName === 'string' ? parsed.buyerName : '',
      buyerEmail: typeof parsed.buyerEmail === 'string' ? parsed.buyerEmail : '',
      buyerPhone: typeof parsed.buyerPhone === 'string' ? parsed.buyerPhone : '',
      lastSyncedAtIso: typeof parsed.lastSyncedAtIso === 'string' ? parsed.lastSyncedAtIso : undefined,
    };
  } catch {
    return { ...DEFAULT_DEAL_SCOUT_PREFS };
  }
}

export function saveLocalDealScoutPrefs(prefs: DealScoutAlertPreferences): void {
  try {
    window.localStorage.setItem(LOCAL_DEAL_SCOUT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage restriction
  }
}

export async function fetchPublishedMarketplaceListings(): Promise<MarketplaceListing[]> {
  try {
    const q = query(
      collection(db, 'marketplace_listings'),
      where('status', '==', 'published')
    );
    const snap = await getDocs(q);
    const results: MarketplaceListing[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const images = Array.isArray(d.images)
        ? d.images.filter((u: unknown): u is string => typeof u === 'string' && u.length > 0)
        : [];
      results.push({
        id: String(d.id || docSnap.id),
        codeName: String(d.codeName || 'Confidential Listing'),
        headline: String(d.headline || ''),
        city: String(d.city || ''),
        state: String(d.state || ''),
        metroArea: String(d.metroArea || `${d.city || ''}, ${d.state || ''}`),
        corridorType: d.corridorType || 'suburban_anchor',
        archetype: d.archetype || 'modernized_high_spin',
        status: d.status || 'published',
        featured: Boolean(d.featured),
        ndaRequired: Boolean(d.ndaRequired),
        askingPrice: Number(d.askingPrice || 0),
        annualGross: Number(d.annualGross || 0),
        annualSde: Number(d.annualSde || 0),
        monthlyRent: Number(d.monthlyRent || 0),
        leaseYearsRemaining: Number(d.leaseYearsRemaining || 0),
        realEstateIncluded: Boolean(d.realEstateIncluded),
        estimatedRealEstateValue: Number(d.estimatedRealEstateValue || 0),
        sbaEligible: Boolean(d.sbaEligible),
        sellerFinancingAvailable: Boolean(d.sellerFinancingAvailable),
        washerCount: Number(d.washerCount || 0),
        dryerCount: Number(d.dryerCount || 0),
        sqFt: Number(d.sqFt || 0),
        avgEquipmentAgeYears: Number(d.avgEquipmentAgeYears || 0),
        equipmentBrands: Array.isArray(d.equipmentBrands) ? d.equipmentBrands.map(String) : [],
        paymentSystem: d.paymentSystem || 'Hybrid Coin/Card',
        wdfMonthlyRevenue: Number(d.wdfMonthlyRevenue || 0),
        attendedMode: d.attendedMode || 'Semi-Attended',
        hoursWeeklyOwner: Number(d.hoursWeeklyOwner || 10),
        highlights: Array.isArray(d.highlights) ? d.highlights.map(String) : [],
        summary: String(d.summary || ''),
        images,
        videoUrl: typeof d.videoUrl === 'string' && d.videoUrl.trim() ? d.videoUrl.trim() : null,
        videoDurationLabel: String(d.videoDurationLabel || 'Video Tour'),
        walkthroughChapters: [],
        publicAddress:
          typeof d.publicAddress === 'string' && d.publicAddress.trim()
            ? d.publicAddress.trim()
            : null,
        confidentialVault: {
          exactStreetAddress:
            typeof d.publicAddress === 'string' && d.publicAddress.trim()
              ? d.publicAddress.trim()
              : 'Confidential — Sign Mutual NDA to reveal',
          plazaOrParcelName: 'Protected under Mutual NDA',
          verifiedPnlSummary: 'Unlocked upon NDA execution.',
          monthlyUtilitiesBreakdown: 'Unlocked upon NDA execution.',
          waterAuditNotes: 'Unlocked upon NDA execution.',
          leaseAbstract: 'Unlocked upon NDA execution.',
          equipmentSerialSummary: 'Unlocked upon NDA execution.',
          brokerContactName: 'WashBizHub Brokerage Desk',
          brokerDirectEmail: 'nick@washbizhub.com',
          brokerDirectPhone: 'Request Walkthrough via Desk',
        },
        listedAtIso: new Date().toISOString(),
        source: 'firestore_live',
      });
    });
    return results;
  } catch (err) {
    console.warn('[Marketplace] Could not fetch Firestore listings:', err);
    return [];
  }
}

export async function fetchConfidentialVaultForListing(
  listingId: string
): Promise<MarketplaceConfidentialVault | null> {
  try {
    const ref = doc(db, 'marketplace_listings', listingId, 'vault', 'confidential');
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      exactStreetAddress: String(d.exactStreetAddress || ''),
      plazaOrParcelName: String(d.plazaOrParcelName || ''),
      verifiedPnlSummary: String(d.verifiedPnlSummary || ''),
      monthlyUtilitiesBreakdown: String(d.monthlyUtilitiesBreakdown || ''),
      waterAuditNotes: String(d.waterAuditNotes || ''),
      leaseAbstract: String(d.leaseAbstract || ''),
      equipmentSerialSummary: String(d.equipmentSerialSummary || ''),
      brokerContactName: String(d.brokerContactName || 'WashBizHub Desk'),
      brokerDirectEmail: String(d.brokerDirectEmail || 'nick@washbizhub.com'),
      brokerDirectPhone: String(d.brokerDirectPhone || ''),
    };
  } catch {
    return null;
  }
}

export async function persistExecutedNda(input: {
  listingId: string;
  listingCodeName: string;
  signerName: string;
  signerEmail: string;
  signerPhone: string;
  buyerType: 'Individual Buyer' | 'Multi-Store Operator' | 'Private Investor / Fund' | 'SBA Lender / Advisor';
  typedSignature: string;
  liquidCapitalConfirmed: boolean;
  ndaReceiptId: string;
  signatureHash: string;
}): Promise<string> {
  const uid = auth.currentUser?.uid ?? '';
  // Deterministic doc ID `{listingId}_{uid}` when signed in so Firestore vault rules verify via exists()
  const ndaId = uid
    ? `${input.listingId}_${uid}`.slice(0, 120)
    : `nda_${input.listingId}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);

  await setDoc(doc(db, 'marketplace_ndas', ndaId), {
    id: ndaId,
    workspaceScope: 'broker_admin',
    listingId: input.listingId,
    listingCodeName: input.listingCodeName.slice(0, 160),
    signerUid: uid,
    signerName: input.signerName.trim().slice(0, 120),
    signerEmail: input.signerEmail.trim().slice(0, 160),
    signerPhone: input.signerPhone.trim().slice(0, 40),
    buyerType: input.buyerType,
    typedSignature: input.typedSignature.trim().slice(0, 120),
    agreedToNonCircumvention: true,
    liquidCapitalConfirmed: Boolean(input.liquidCapitalConfirmed),
    ndaReceiptId: input.ndaReceiptId.slice(0, 40),
    signatureHash: input.signatureHash.slice(0, 64),
    createdAt: serverTimestamp(),
  });
  return ndaId;
}

export async function persistSmartMatchMandate(input: {
  mandateId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  mandate: BuyerSmartMandate;
}): Promise<void> {
  const uid = auth.currentUser?.uid ?? '';
  const m = input.mandate;
  const states = m.targetStates.length > 0 ? m.targetStates.slice(0, 12) : ['TX'];

  // 1. Persist structured 4-pillar mandate to `buyer_mandates`
  await setDoc(doc(db, 'buyer_mandates', input.mandateId), {
    id: input.mandateId,
    workspaceScope: 'broker_admin',
    ownerUid: uid,
    buyerName: input.buyerName.trim().slice(0, 120),
    buyerEmail: input.buyerEmail.trim().slice(0, 160),
    buyerPhone: input.buyerPhone.trim().slice(0, 40),
    archetypes: m.archetypes.slice(0, 5),
    minPrice: Math.max(0, Math.round(m.minPrice)),
    maxPrice: Math.max(Math.round(m.minPrice), Math.round(m.maxPrice)),
    minMachines: Math.max(0, Math.round(m.minMachines)),
    minAnnualSde: Math.max(0, Math.round(m.minAnnualSde)),
    realEstatePref: m.realEstatePref,
    targetStates: states,
    targetMetros: m.targetMetros.trim().slice(0, 200),
    corridorType: m.corridorType,
    primaryGoal: m.primaryGoal,
    financingTypes: m.financingTypes.length > 0 ? m.financingTypes.slice(0, 5) : ['sba_7a'],
    liquidCapital: Math.max(0, Math.round(m.liquidCapital)),
    timeline: m.timeline,
    preApproved: Boolean(m.preApproved),
    customNotes: (m.customNotes || '').trim().slice(0, 2000),
    createdAt: serverTimestamp(),
  });

  // 2. Also mirror into `verified_buyers` so the Broker CRM Buyers Desk sees every Smart Match lead seamlessly
  const buyerId = `vb_${input.mandateId}`.slice(0, 120);
  const mappedArchetypes: Array<'zombie_mat' | 'modernized_high_spin' | 'real_estate_included'> = [];
  if (m.archetypes.includes('value_add_retool')) mappedArchetypes.push('zombie_mat');
  if (m.archetypes.includes('real_estate_included') || m.realEstatePref === 'required') {
    mappedArchetypes.push('real_estate_included');
  }
  if (mappedArchetypes.length === 0 || m.archetypes.includes('modernized_high_spin') || m.archetypes.includes('unattended_card') || m.archetypes.includes('wdf_commercial')) {
    mappedArchetypes.push('modernized_high_spin');
  }
  const uniqueArchetypes = Array.from(new Set(mappedArchetypes)).slice(0, 3);
  const hotBuyer =
    m.liquidCapital >= 100_000 && (m.timeline === 'immediate_30d' || m.timeline === '1_3_months');
  const financingMap: Record<string, 'SBA 7(a)' | 'Cash' | 'Seller Financing' | 'Conventional' | 'Undecided'> = {
    sba_7a: 'SBA 7(a)',
    sba_504_real_estate: 'SBA 7(a)',
    all_cash: 'Cash',
    seller_financing: 'Seller Financing',
    equipment_retool_loan: 'Conventional',
  };
  const primaryFinancing = financingMap[m.financingTypes[0] ?? 'sba_7a'] ?? 'SBA 7(a)';

  try {
    await setDoc(doc(db, 'verified_buyers', buyerId), {
      id: buyerId,
      workspaceScope: 'broker_admin',
      name: input.buyerName.trim().slice(0, 120),
      contact: `${input.buyerEmail.trim()}${input.buyerPhone.trim() ? ` · ${input.buyerPhone.trim()}` : ''}`.slice(0, 200),
      email: input.buyerEmail.trim().slice(0, 160),
      phone: input.buyerPhone.trim().slice(0, 40),
      targetLocation: (m.targetMetros.trim() || states.join(', ')).slice(0, 140),
      targetStates: states.slice(0, 12),
      minBudget: Math.max(0, Math.round(m.minPrice)),
      maxBudget: Math.max(Math.round(m.minPrice), Math.round(m.maxPrice)),
      liquidCapital: Math.max(0, Math.round(m.liquidCapital)),
      qualification: 'unverified',
      pipelineStatus: 'new',
      timeline: m.timeline,
      hotBuyer,
      serviceInterests: m.financingTypes.includes('sba_7a') ? ['financing'] : ['consulting'],
      preferredArchetypes: uniqueArchetypes,
      crmSyncStatus: 'washbizhub_only',
      gseDealId: '',
      source: 'public_intake',
      financingType: primaryFinancing,
      preApproved: Boolean(m.preApproved),
      crmSource: 'marketplace_smart_match',
      targetRegions: (m.targetMetros.trim() || states.join(', ')).slice(0, 240),
      notes: `Smart Match Goal: ${m.primaryGoal} | Min Machines: ${m.minMachines} | Min SDE: $${Math.round(m.minAnnualSde).toLocaleString()} | ${(m.customNotes || '').trim()}`.slice(0, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking CRM mirror
    console.warn('[Marketplace] verified_buyers CRM mirror skipped:', err);
  }
}

export async function publishMarketplaceListingAsAdmin(input: {
  listing: Omit<MarketplaceListing, 'listedAtIso' | 'source' | 'walkthroughChapters'>;
}): Promise<void> {
  const { listing } = input;
  const now = serverTimestamp();

  // 1. Write public teaser document (never exposes confidential vault fields)
  await setDoc(doc(db, 'marketplace_listings', listing.id), {
    id: listing.id,
    workspaceScope: 'broker_admin',
    codeName: listing.codeName.trim().slice(0, 140),
    headline: listing.headline.trim().slice(0, 200),
    city: listing.city.trim().slice(0, 100),
    state: listing.state.trim().toUpperCase().slice(0, 2),
    metroArea: listing.metroArea.trim().slice(0, 120),
    corridorType: listing.corridorType,
    archetype: listing.archetype,
    status: listing.status,
    featured: listing.featured,
    ndaRequired: listing.ndaRequired,
    askingPrice: Math.round(listing.askingPrice),
    annualGross: Math.round(listing.annualGross),
    annualSde: Math.round(listing.annualSde),
    monthlyRent: Math.round(listing.monthlyRent),
    leaseYearsRemaining: Math.round(listing.leaseYearsRemaining),
    realEstateIncluded: listing.realEstateIncluded,
    estimatedRealEstateValue: Math.round(listing.estimatedRealEstateValue),
    sbaEligible: listing.sbaEligible,
    sellerFinancingAvailable: listing.sellerFinancingAvailable,
    washerCount: Math.round(listing.washerCount),
    dryerCount: Math.round(listing.dryerCount),
    sqFt: Math.round(listing.sqFt),
    avgEquipmentAgeYears: Math.round(listing.avgEquipmentAgeYears),
    equipmentBrands: listing.equipmentBrands.slice(0, 8),
    paymentSystem: listing.paymentSystem,
    wdfMonthlyRevenue: Math.round(listing.wdfMonthlyRevenue),
    attendedMode: listing.attendedMode,
    hoursWeeklyOwner: Math.round(listing.hoursWeeklyOwner),
    highlights: listing.highlights.slice(0, 10),
    summary: listing.summary.trim().slice(0, 2000),
    images: listing.images.slice(0, 12),
    videoUrl: (listing.videoUrl || '').trim().slice(0, 500),
    videoDurationLabel: listing.videoDurationLabel.trim().slice(0, 60),
    publicAddress: (listing.publicAddress || '').trim().slice(0, 220),
    createdAt: now,
    updatedAt: now,
  });

  // 2. Write strictly NDA-gated confidential vault subcollection doc
  const v = listing.confidentialVault;
  await setDoc(doc(db, 'marketplace_listings', listing.id, 'vault', 'confidential'), {
    listingId: listing.id,
    exactStreetAddress: v.exactStreetAddress.trim().slice(0, 220),
    plazaOrParcelName: v.plazaOrParcelName.trim().slice(0, 180),
    verifiedPnlSummary: v.verifiedPnlSummary.trim().slice(0, 1200),
    monthlyUtilitiesBreakdown: v.monthlyUtilitiesBreakdown.trim().slice(0, 600),
    waterAuditNotes: v.waterAuditNotes.trim().slice(0, 800),
    leaseAbstract: v.leaseAbstract.trim().slice(0, 1000),
    equipmentSerialSummary: v.equipmentSerialSummary.trim().slice(0, 1000),
    brokerContactName: v.brokerContactName.trim().slice(0, 120),
    brokerDirectEmail: v.brokerDirectEmail.trim().slice(0, 160),
    brokerDirectPhone: v.brokerDirectPhone.trim().slice(0, 60),
    updatedAt: now,
  });
}
