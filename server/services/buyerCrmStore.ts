/**
 * Server-side Firestore REST persistence layer for Prospective Buyers CRM.
 * Reads/writes the unified `verified_buyers` collection so all existing
 * `/buy-a-laundromat` public submissions load seamlessly with sensible defaults
 * and remain 100% compatible with BrokerDeskView matching & firestore.rules.
 *
 * Always fails loud (throws BuyerStoreError) on Firestore errors — never swallows
 * failures into fake empty arrays.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUYER_CRM_STAGES,
  BUYER_EXPERIENCE_LEVELS,
  BUYER_FINANCING_TYPES,
  BUYER_ID_REGEX,
  BUYER_TIMELINES,
  extractLegacyStateCodes,
  mapLegacyPipelineToStage,
  mapLegacySourceToCrm,
  mapLegacyTimelineToCrm,
  mapStageToLegacyPipeline,
  mapTimelineToLegacy,
  normalizeTargetStatesInput,
  type BuyerCrmStage,
  type BuyerExperienceLevel,
  type BuyerFinancingType,
  type BuyerLead,
  type BuyerLeadTimeline,
  type CreateBuyerLeadInput,
  type UpdateBuyerLeadInput,
} from '../../shared/schemas/buyerLead.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class BuyerStoreError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode: number = 502) {
    super(message);
    this.name = 'BuyerStoreError';
    this.statusCode = statusCode;
  }
}

export interface BuyerCrmStore {
  list(authToken: string): Promise<BuyerLead[]>;
  getById(id: string, authToken: string): Promise<BuyerLead | null>;
  create(input: CreateBuyerLeadInput, authToken: string): Promise<BuyerLead>;
  update(id: string, patch: UpdateBuyerLeadInput, authToken: string): Promise<BuyerLead | null>;
  remove(id: string, authToken: string): Promise<boolean>;
}

interface FirebaseWebConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
}

interface FirestoreFieldMap {
  [key: string]: FirestoreValue;
}

interface FirestoreDoc {
  name?: string;
  fields?: FirestoreFieldMap;
  createTime?: string;
  updateTime?: string;
}

function readFirebaseConfig(): FirebaseWebConfig {
  const cfgPath = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  return JSON.parse(raw) as FirebaseWebConfig;
}

function requireDbBase(): { dbPath: string; apiKey: string } {
  try {
    const cfg = readFirebaseConfig();
    if (!cfg.projectId || !cfg.firestoreDatabaseId || !cfg.apiKey) {
      throw new BuyerStoreError('Firebase applet configuration is incomplete on the server.', 500);
    }
    return {
      dbPath: `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}`,
      apiKey: cfg.apiKey,
    };
  } catch (err) {
    if (err instanceof BuyerStoreError) throw err;
    throw new BuyerStoreError('Could not read firebase-applet-config.json on the server.', 500);
  }
}

function buildHeaders(authToken: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken.trim()}`,
  };
}

function readNum(v?: FirestoreValue): number | null {
  if (!v) return null;
  if (typeof v.doubleValue === 'number' && Number.isFinite(v.doubleValue)) {
    return v.doubleValue;
  }
  if (typeof v.integerValue === 'string' && v.integerValue.trim() !== '') {
    const parsed = Number(v.integerValue);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toStringArray(v?: FirestoreValue): string[] {
  const values = v?.arrayValue?.values ?? [];
  return values
    .map((item) => item.stringValue?.trim() ?? '')
    .filter((s) => s.length > 0);
}

function toFirestoreNumberField(n: number): FirestoreValue {
  return Number.isInteger(n) ? { integerValue: String(n) } : { doubleValue: n };
}

function toFirestoreStringArray(items: string[]): FirestoreValue {
  return {
    arrayValue: {
      values: items.map((s) => ({ stringValue: s })),
    },
  };
}

/**
 * Normalizes any `verified_buyers` Firestore document (including legacy public
 * `/buy-a-laundromat` submissions) into a strict `BuyerLead` record with
 * sensible defaults for CRM fields.
 */
export function parseVerifiedBuyerDocToLead(doc: FirestoreDoc): BuyerLead | null {
  const f = doc.fields;
  if (!f) return null;

  const docIdFromName = doc.name?.split('/').pop() ?? '';
  const id = (f.id?.stringValue || docIdFromName).trim();
  if (!id || !BUYER_ID_REGEX.test(id)) return null;

  const fullName = (f.name?.stringValue || 'Unnamed Buyer').trim().slice(0, 120);
  const email = (f.email?.stringValue || '').trim().slice(0, 160);
  const phone = (f.phone?.stringValue || '').trim().slice(0, 40);

  const rawTargetRegions = f.targetRegions?.stringValue?.trim();
  const rawTargetLocation = f.targetLocation?.stringValue?.trim();
  const rawLegacyStates = toStringArray(f.targetStates);
  const targetStates = rawTargetRegions
    ? normalizeTargetStatesInput(rawTargetRegions)
    : rawTargetLocation
      ? normalizeTargetStatesInput(rawTargetLocation)
      : normalizeTargetStatesInput(rawLegacyStates);

  const rawMin = readNum(f.minBudget);
  const rawMax = readNum(f.maxBudget);
  const rawLiquid = readNum(f.liquidCapital);

  // Legacy docs require numeric min/max/liquid >= 0; treat 0/0 budget pair as unset null
  const bothBudgetsZero = (rawMin ?? 0) === 0 && (rawMax ?? 0) === 0;
  const minBudget = bothBudgetsZero ? null : rawMin;
  const maxBudget = bothBudgetsZero ? null : rawMax;
  const liquidCapital = rawLiquid !== null && rawLiquid > 0 ? rawLiquid : null;

  const rawFinancing = f.financingType?.stringValue;
  const financingType: BuyerFinancingType = (
    BUYER_FINANCING_TYPES as readonly string[]
  ).includes(rawFinancing ?? '')
    ? (rawFinancing as BuyerFinancingType)
    : 'Undecided';

  const qualification = f.qualification?.stringValue ?? 'unverified';
  const preApproved =
    typeof f.preApproved?.booleanValue === 'boolean'
      ? f.preApproved.booleanValue
      : qualification === 'sba_prequal';

  const rawExperience = f.experienceLevel?.stringValue;
  const experienceLevel: BuyerExperienceLevel = (
    BUYER_EXPERIENCE_LEVELS as readonly string[]
  ).includes(rawExperience ?? '')
    ? (rawExperience as BuyerExperienceLevel)
    : 'First-Time Buyer';

  const rawCrmTimeline = f.crmTimeline?.stringValue;
  const timeline: BuyerLeadTimeline = (
    BUYER_TIMELINES as readonly string[]
  ).includes(rawCrmTimeline ?? '')
    ? (rawCrmTimeline as BuyerLeadTimeline)
    : mapLegacyTimelineToCrm(f.timeline?.stringValue);

  const rawCrmStage = f.crmStage?.stringValue;
  const stage: BuyerCrmStage = (
    BUYER_CRM_STAGES as readonly string[]
  ).includes(rawCrmStage ?? '')
    ? (rawCrmStage as BuyerCrmStage)
    : mapLegacyPipelineToStage(f.pipelineStatus?.stringValue, qualification);

  const source = mapLegacySourceToCrm(
    f.crmSource?.stringValue || f.source?.stringValue
  );

  const criteriaNotes = (
    f.criteriaNotes?.stringValue ??
    f.notes?.stringValue ??
    ''
  )
    .trim()
    .slice(0, 2000);
  const brokerNotes = (f.brokerNotes?.stringValue ?? '').trim().slice(0, 4000);

  const createdAt =
    f.createdAt?.timestampValue || doc.createTime || new Date().toISOString();
  const updatedAt =
    f.updatedAt?.timestampValue || doc.updateTime || createdAt;

  return {
    id,
    fullName,
    email,
    phone,
    targetStates,
    minBudget,
    maxBudget,
    liquidCapital,
    financingType,
    preApproved,
    experienceLevel,
    timeline,
    stage,
    source,
    criteriaNotes,
    brokerNotes,
    createdAt,
    updatedAt,
  };
}

function buildContactLine(email: string, phone: string): string {
  const parts = [email.trim(), phone.trim()].filter(Boolean);
  return (parts.join(' · ') || 'No contact').slice(0, 200);
}

function buildCreateFirestoreFields(
  id: string,
  input: CreateBuyerLeadInput
): FirestoreFieldMap {
  const targetStatesNormalized = normalizeTargetStatesInput(input.targetStates);
  const targetRegionsStr = targetStatesNormalized.join(', ').slice(0, 240);
  const targetLocationStr = (targetRegionsStr || 'Nationwide').slice(0, 140);
  const legacyStates = extractLegacyStateCodes(targetStatesNormalized);

  const minBudgetNum = input.minBudget ?? 0;
  const maxBudgetNum = Math.max(minBudgetNum, input.maxBudget ?? minBudgetNum);
  const liquidCapitalNum = input.liquidCapital ?? 0;

  const legacyTimeline = mapTimelineToLegacy(input.timeline);
  const legacyPipeline = mapStageToLegacyPipeline(input.stage);
  const qualification = input.preApproved
    ? 'sba_prequal'
    : input.stage === 'Pre-Qualified'
      ? 'pof_verified'
      : 'unverified';
  const legacySource =
    input.source.toLowerCase() === 'website intake' ? 'public_intake' : 'broker_desk';
  const hotBuyer =
    liquidCapitalNum >= 150_000 &&
    (input.timeline === 'Immediate (0-30d)' || input.timeline === '1-3 Months');

  return {
    id: { stringValue: id },
    workspaceScope: { stringValue: 'broker_admin' },
    name: { stringValue: input.fullName.slice(0, 120) },
    contact: { stringValue: buildContactLine(input.email, input.phone) },
    email: { stringValue: input.email.slice(0, 160) },
    phone: { stringValue: input.phone.slice(0, 40) },
    targetLocation: { stringValue: targetLocationStr },
    targetStates: toFirestoreStringArray(legacyStates),
    targetRegions: { stringValue: targetRegionsStr },
    minBudget: toFirestoreNumberField(minBudgetNum),
    maxBudget: toFirestoreNumberField(maxBudgetNum),
    liquidCapital: toFirestoreNumberField(liquidCapitalNum),
    qualification: { stringValue: qualification },
    pipelineStatus: { stringValue: legacyPipeline },
    crmStage: { stringValue: input.stage },
    timeline: { stringValue: legacyTimeline },
    crmTimeline: { stringValue: input.timeline },
    hotBuyer: { booleanValue: hotBuyer },
    financingType: { stringValue: input.financingType },
    preApproved: { booleanValue: Boolean(input.preApproved) },
    experienceLevel: { stringValue: input.experienceLevel },
    serviceInterests: toFirestoreStringArray([]),
    preferredArchetypes: toFirestoreStringArray(['modernized_high_spin']),
    crmSyncStatus: { stringValue: 'washbizhub_only' },
    gseDealId: { stringValue: '' },
    source: { stringValue: legacySource },
    crmSource: { stringValue: input.source.slice(0, 80) },
    notes: { stringValue: input.criteriaNotes.slice(0, 2000) },
    criteriaNotes: { stringValue: input.criteriaNotes.slice(0, 2000) },
    brokerNotes: { stringValue: input.brokerNotes.slice(0, 4000) },
  };
}

export function createFirestoreBuyerCrmStore(): BuyerCrmStore {
  return {
    async list(authToken: string): Promise<BuyerLead[]> {
      const db = requireDbBase();
      const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:runQuery?key=${encodeURIComponent(
        db.apiKey
      )}`;

      let resp: Response;
      try {
        resp = await fetch(url, {
          method: 'POST',
          headers: buildHeaders(authToken),
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'verified_buyers' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'workspaceScope' },
                  op: 'EQUAL',
                  value: { stringValue: 'broker_admin' },
                },
              },
              limit: 500,
            },
          }),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network failure';
        console.error('[BuyerCRM Firestore LIST FAIL]', msg);
        throw new BuyerStoreError(`Could not reach Firestore: ${msg}`, 502);
      }

      if (!resp.ok) {
        const body = (await resp.text()).slice(0, 400);
        console.error(`[BuyerCRM Firestore LIST FAIL] HTTP ${resp.status}: ${body}`);
        throw new BuyerStoreError(
          `Firestore rejected buyer list query (HTTP ${resp.status}).`,
          resp.status === 403 ? 403 : 502
        );
      }

      const rows = (await resp.json()) as Array<{ document?: FirestoreDoc }>;
      const leads = rows
        .map((row) => (row.document ? parseVerifiedBuyerDocToLead(row.document) : null))
        .filter((lead): lead is BuyerLead => lead !== null);

      leads.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return leads;
    },

    async getById(id: string, authToken: string): Promise<BuyerLead | null> {
      if (!BUYER_ID_REGEX.test(id)) return null;
      const db = requireDbBase();
      const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/verified_buyers/${encodeURIComponent(
        id
      )}?key=${encodeURIComponent(db.apiKey)}`;

      let resp: Response;
      try {
        resp = await fetch(url, {
          method: 'GET',
          headers: buildHeaders(authToken),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network failure';
        console.error('[BuyerCRM Firestore GET FAIL]', msg);
        throw new BuyerStoreError(`Could not reach Firestore: ${msg}`, 502);
      }

      if (resp.status === 404) {
        return null;
      }
      if (!resp.ok) {
        const body = (await resp.text()).slice(0, 400);
        console.error(`[BuyerCRM Firestore GET FAIL] HTTP ${resp.status}: ${body}`);
        throw new BuyerStoreError(
          `Firestore failed to read buyer ${id} (HTTP ${resp.status}).`,
          resp.status === 403 ? 403 : 502
        );
      }

      const doc = (await resp.json()) as FirestoreDoc;
      return parseVerifiedBuyerDocToLead(doc);
    },

    async create(input: CreateBuyerLeadInput, authToken: string): Promise<BuyerLead> {
      const db = requireDbBase();
      const id = `crm-buyer-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const fields = buildCreateFirestoreFields(id, input);

      const commitUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:commit?key=${encodeURIComponent(
        db.apiKey
      )}`;

      let resp: Response;
      try {
        resp = await fetch(commitUrl, {
          method: 'POST',
          headers: buildHeaders(authToken),
          body: JSON.stringify({
            writes: [
              {
                update: {
                  name: `${db.dbPath}/documents/verified_buyers/${id}`,
                  fields,
                },
                currentDocument: { exists: false },
                updateTransforms: [
                  { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
              },
            ],
          }),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network failure';
        console.error('[BuyerCRM Firestore CREATE FAIL]', msg);
        throw new BuyerStoreError(`Could not reach Firestore: ${msg}`, 502);
      }

      if (!resp.ok) {
        const body = (await resp.text()).slice(0, 500);
        console.error(`[BuyerCRM Firestore CREATE FAIL] HTTP ${resp.status}: ${body}`);
        throw new BuyerStoreError(
          `Firestore rejected buyer creation (HTTP ${resp.status}).`,
          resp.status === 403 ? 403 : 502
        );
      }

      const result = (await resp.json()) as {
        commitTime?: string;
        writeResults?: Array<{ updateTime?: string }>;
      };
      const nowIso =
        result.writeResults?.[0]?.updateTime ||
        result.commitTime ||
        new Date().toISOString();

      return {
        id,
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        targetStates: normalizeTargetStatesInput(input.targetStates),
        minBudget: input.minBudget,
        maxBudget: input.maxBudget,
        liquidCapital: input.liquidCapital,
        financingType: input.financingType,
        preApproved: input.preApproved,
        experienceLevel: input.experienceLevel,
        timeline: input.timeline,
        stage: input.stage,
        source: input.source,
        criteriaNotes: input.criteriaNotes,
        brokerNotes: input.brokerNotes,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    },

    async update(
      id: string,
      patch: UpdateBuyerLeadInput,
      authToken: string
    ): Promise<BuyerLead | null> {
      const existing = await this.getById(id, authToken);
      if (!existing) return null;

      const merged: BuyerLead = {
        ...existing,
        fullName: patch.fullName ?? existing.fullName,
        email: patch.email ?? existing.email,
        phone: patch.phone ?? existing.phone,
        targetStates:
          patch.targetStates !== undefined
            ? normalizeTargetStatesInput(patch.targetStates)
            : existing.targetStates,
        minBudget: patch.minBudget !== undefined ? patch.minBudget : existing.minBudget,
        maxBudget: patch.maxBudget !== undefined ? patch.maxBudget : existing.maxBudget,
        liquidCapital:
          patch.liquidCapital !== undefined ? patch.liquidCapital : existing.liquidCapital,
        financingType: patch.financingType ?? existing.financingType,
        preApproved: patch.preApproved ?? existing.preApproved,
        experienceLevel: patch.experienceLevel ?? existing.experienceLevel,
        timeline: patch.timeline ?? existing.timeline,
        stage: patch.stage ?? existing.stage,
        source: patch.source ?? existing.source,
        criteriaNotes: patch.criteriaNotes ?? existing.criteriaNotes,
        brokerNotes: patch.brokerNotes ?? existing.brokerNotes,
      };

      if (
        merged.minBudget !== null &&
        merged.maxBudget !== null &&
        merged.maxBudget < merged.minBudget
      ) {
        throw new BuyerStoreError(
          'Max budget must be greater than or equal to min budget.',
          400
        );
      }

      const db = requireDbBase();
      const targetRegionsStr = merged.targetStates.join(', ').slice(0, 240);
      const targetLocationStr = (targetRegionsStr || 'Nationwide').slice(0, 140);
      const legacyStates = extractLegacyStateCodes(merged.targetStates);
      const minBudgetNum = merged.minBudget ?? 0;
      const maxBudgetNum = Math.max(minBudgetNum, merged.maxBudget ?? minBudgetNum);
      const liquidCapitalNum = merged.liquidCapital ?? 0;
      const qualification = merged.preApproved
        ? 'sba_prequal'
        : merged.stage === 'Pre-Qualified'
          ? 'pof_verified'
          : 'unverified';
      const legacyPipeline = mapStageToLegacyPipeline(merged.stage);
      const legacyTimeline = mapTimelineToLegacy(merged.timeline);
      const hotBuyer =
        liquidCapitalNum >= 150_000 &&
        (merged.timeline === 'Immediate (0-30d)' || merged.timeline === '1-3 Months');

      const updateFields: FirestoreFieldMap = {
        name: { stringValue: merged.fullName.slice(0, 120) },
        contact: { stringValue: buildContactLine(merged.email, merged.phone) },
        email: { stringValue: merged.email.slice(0, 160) },
        phone: { stringValue: merged.phone.slice(0, 40) },
        targetLocation: { stringValue: targetLocationStr },
        targetStates: toFirestoreStringArray(legacyStates),
        targetRegions: { stringValue: targetRegionsStr },
        minBudget: toFirestoreNumberField(minBudgetNum),
        maxBudget: toFirestoreNumberField(maxBudgetNum),
        liquidCapital: toFirestoreNumberField(liquidCapitalNum),
        qualification: { stringValue: qualification },
        pipelineStatus: { stringValue: legacyPipeline },
        crmStage: { stringValue: merged.stage },
        timeline: { stringValue: legacyTimeline },
        crmTimeline: { stringValue: merged.timeline },
        hotBuyer: { booleanValue: hotBuyer },
        financingType: { stringValue: merged.financingType },
        preApproved: { booleanValue: Boolean(merged.preApproved) },
        experienceLevel: { stringValue: merged.experienceLevel },
        crmSource: { stringValue: merged.source.slice(0, 80) },
        notes: { stringValue: merged.criteriaNotes.slice(0, 2000) },
        criteriaNotes: { stringValue: merged.criteriaNotes.slice(0, 2000) },
        brokerNotes: { stringValue: merged.brokerNotes.slice(0, 4000) },
      };

      const commitUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:commit?key=${encodeURIComponent(
        db.apiKey
      )}`;

      let resp: Response;
      try {
        resp = await fetch(commitUrl, {
          method: 'POST',
          headers: buildHeaders(authToken),
          body: JSON.stringify({
            writes: [
              {
                update: {
                  name: `${db.dbPath}/documents/verified_buyers/${id}`,
                  fields: updateFields,
                },
                currentDocument: { exists: true },
                updateMask: {
                  fieldPaths: Object.keys(updateFields),
                },
                updateTransforms: [
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
              },
            ],
          }),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network failure';
        console.error('[BuyerCRM Firestore PATCH FAIL]', msg);
        throw new BuyerStoreError(`Could not reach Firestore: ${msg}`, 502);
      }

      if (!resp.ok) {
        const body = (await resp.text()).slice(0, 500);
        console.error(`[BuyerCRM Firestore PATCH FAIL] HTTP ${resp.status}: ${body}`);
        throw new BuyerStoreError(
          `Firestore rejected buyer update (HTTP ${resp.status}).`,
          resp.status === 403 ? 403 : 502
        );
      }

      const result = (await resp.json()) as {
        commitTime?: string;
        writeResults?: Array<{ updateTime?: string }>;
      };
      const updatedIso =
        result.writeResults?.[0]?.updateTime ||
        result.commitTime ||
        new Date().toISOString();

      return {
        ...merged,
        updatedAt: updatedIso,
      };
    },

    async remove(id: string, authToken: string): Promise<boolean> {
      const existing = await this.getById(id, authToken);
      if (!existing) return false;

      const db = requireDbBase();
      const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/verified_buyers/${encodeURIComponent(
        id
      )}?key=${encodeURIComponent(db.apiKey)}`;

      let resp: Response;
      try {
        resp = await fetch(url, {
          method: 'DELETE',
          headers: buildHeaders(authToken),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network failure';
        console.error('[BuyerCRM Firestore DELETE FAIL]', msg);
        throw new BuyerStoreError(`Could not reach Firestore: ${msg}`, 502);
      }

      if (resp.status === 404) {
        return false;
      }
      if (!resp.ok) {
        const body = (await resp.text()).slice(0, 400);
        console.error(`[BuyerCRM Firestore DELETE FAIL] HTTP ${resp.status}: ${body}`);
        throw new BuyerStoreError(
          `Firestore rejected buyer delete (HTTP ${resp.status}).`,
          resp.status === 403 ? 403 : 502
        );
      }

      return true;
    },
  };
}
