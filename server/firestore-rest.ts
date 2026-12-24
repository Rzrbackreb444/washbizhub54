/**
 * Server-side Firestore REST persistence helpers for:
 *  - Verified Stripe webhook fulfillment (funnel_events + email_logs)
 *  - CLEANBI™ 4-step drip sequences (drip_sequences)
 *  - Signed 1-click email unsubscribes (email_unsubscribes)
 *  - Outbound Resend email audit logs (email_logs)
 *
 * Uses Firestore REST `:commit` with server REQUEST_TIME transforms so every
 * document strictly satisfies firestore.rules timestamp validation.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EmailDispatchRecord } from './services/emailService.ts';
import type { DripSequenceRecord, DripStep } from './services/dripQueueService.ts';
import {
  BLOG_CATEGORIES,
  estimateReadTimeMinutes,
  type BlogCategory,
  type BlogFaqItem,
  type BlogPostRecord,
} from '../src/config/blog-seed.ts';
import type { FundingInquiryInput } from '../shared/schemas/fundingInquiry.ts';
import type { BrokerDealReviewInput } from '../shared/schemas/brokerDealReview.ts';
import type { BrokerInquiryPayload } from '../shared/schemas/brokerInquiry.ts';
import {
  NATIVE_BUYER_FINANCING_LABELS,
  type NativeBuyerIntakeInput,
} from '../shared/schemas/nativeBuyerIntake.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseWebConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

function readFirebaseConfig(): FirebaseWebConfig {
  try {
    const cfgPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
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
  if (!cfg.projectId || !databaseId || !cfg.apiKey) {
    return null;
  }
  return {
    dbPath: `projects/${cfg.projectId}/databases/${databaseId}`,
    apiKey: cfg.apiKey,
  };
}

function sanitizeDocId(prefix: string, raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96);
  return `${prefix}-${cleaned || Date.now()}`;
}

function buildRestHeaders(authToken?: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken && authToken.trim()) {
    headers.Authorization = `Bearer ${authToken.trim()}`;
  }
  return headers;
}

async function commitFirestoreWrites(
  writes: unknown[],
  authToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const db = getDbBase();
  if (!db) {
    return { ok: false, error: 'Firebase applet config missing.' };
  }
  const commitUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:commit?key=${encodeURIComponent(
    db.apiKey
  )}`;

  try {
    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: buildRestHeaders(authToken),
      body: JSON.stringify({ writes }),
    });
    if (!resp.ok) {
      const txt = (await resp.text()).slice(0, 320);
      console.error(`[Firestore REST Commit FAIL] HTTP ${resp.status}: ${txt}`);
      return { ok: false, error: `Firestore commit HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    console.error('[Firestore REST Commit FAIL]', msg);
    return { ok: false, error: msg };
  }
}

function buildEmailLogWrite(dbPath: string, emailLog: EmailDispatchRecord) {
  const emailDocId = sanitizeDocId('eml', emailLog.id.replace(/^eml-/, ''));
  const cleanInquiryId =
    typeof emailLog.inquiryId === 'string'
      ? emailLog.inquiryId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128)
      : '';
  const fields: Record<string, unknown> = {
    id: { stringValue: emailDocId },
    workspaceScope: { stringValue: 'broker_admin' },
    templateKey: { stringValue: emailLog.templateKey },
    to: { stringValue: emailLog.to.slice(0, 160) },
    subject: { stringValue: emailLog.subject.slice(0, 220) },
    status: { stringValue: emailLog.status },
    provider: { stringValue: emailLog.provider || 'resend' },
    providerMessageId: { stringValue: (emailLog.providerMessageId ?? '').slice(0, 128) },
    errorMessage: { stringValue: (emailLog.errorMessage ?? '').slice(0, 600) },
    metadataSummary: { stringValue: emailLog.metadataSummary.slice(0, 300) },
  };
  if (cleanInquiryId) {
    fields.inquiryId = { stringValue: cleanInquiryId };
  }
  return {
    update: {
      name: `${dbPath}/documents/email_logs/${emailDocId}`,
      fields,
    },
    updateTransforms: [
      { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
    ],
  };
}

/** Result of a credit-ledger commit to Firestore. */
export interface FirestoreCommitResult {
  ok: boolean;
  error?: string;
}

export async function recordEmailLogInFirestore(
  emailLog: EmailDispatchRecord,
  authToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const db = getDbBase();
  if (!db) return { ok: false, error: 'Firebase applet config missing.' };
  return commitFirestoreWrites([buildEmailLogWrite(db.dbPath, emailLog)], authToken);
}

export async function recordWebhookFulfillmentInFirestore(params: {
  orderId: string;
  tierId: string;
  address: string;
  sessionId: string;
  emailLog: EmailDispatchRecord;
  includeFunnelEvent?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const db = getDbBase();
  if (!db) {
    return { ok: false, error: 'Firebase applet config missing.' };
  }

  const writes: unknown[] = [];

  if (params.includeFunnelEvent !== false) {
    const funnelDocId = sanitizeDocId('fev', `stripe_${params.orderId}`);
    writes.push({
      update: {
        name: `${db.dbPath}/documents/funnel_events/${funnelDocId}`,
        fields: {
          id: { stringValue: funnelDocId },
          workspaceScope: { stringValue: 'broker_admin' },
          eventType: { stringValue: 'purchase_completed' },
          address: { stringValue: params.address.slice(0, 200) },
          tierId: { stringValue: params.tierId.slice(0, 64) },
          grade: { stringValue: '' },
          sessionId: { stringValue: params.sessionId.slice(0, 128) },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      ],
    });
  }

  writes.push(buildEmailLogWrite(db.dbPath, params.emailLog));
  return commitFirestoreWrites(writes);
}

export async function createDripSequenceInFirestore(
  record: DripSequenceRecord,
  emailLog?: EmailDispatchRecord
): Promise<{ ok: boolean; error?: string }> {
  const db = getDbBase();
  if (!db) return { ok: false, error: 'Firebase applet config missing.' };

  const docId = sanitizeDocId('drip', record.id.replace(/^drip-/, ''));
  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/drip_sequences/${docId}`,
        fields: {
          id: { stringValue: docId },
          workspaceScope: { stringValue: 'broker_admin' },
          recipientEmail: { stringValue: record.recipientEmail.slice(0, 160) },
          address: { stringValue: record.address.slice(0, 220) },
          grade: { stringValue: record.grade.slice(0, 8) },
          score: { integerValue: String(Math.max(0, Math.min(100, Math.round(record.score)))) },
          renterDensityPercent: {
            integerValue: String(Math.max(0, Math.min(100, Math.round(record.renterDensityPercent)))),
          },
          competitorsWithin1_5Miles:
            record.competitorsWithin1_5Miles === null
              ? { nullValue: null }
              : {
                  integerValue: String(Math.max(0, Math.min(500, Math.round(record.competitorsWithin1_5Miles)))),
                },
          step: { integerValue: String(record.step) },
          lastSentStep: { integerValue: String(record.lastSentStep) },
          nextSendAt: { stringValue: (record.nextSendAt ?? '').slice(0, 64) },
          unsubscribed: { booleanValue: Boolean(record.unsubscribed) },
          status: { stringValue: record.status },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  if (emailLog) {
    writes.push(buildEmailLogWrite(db.dbPath, emailLog));
  }

  return commitFirestoreWrites(writes);
}

export async function updateDripSequenceInFirestore(
  record: DripSequenceRecord,
  authToken: string,
  emailLog?: EmailDispatchRecord
): Promise<{ ok: boolean; error?: string }> {
  const db = getDbBase();
  if (!db) return { ok: false, error: 'Firebase applet config missing.' };

  const docId = record.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/drip_sequences/${docId}`,
        fields: {
          step: { integerValue: String(record.step) },
          lastSentStep: { integerValue: String(record.lastSentStep) },
          nextSendAt: { stringValue: (record.nextSendAt ?? '').slice(0, 64) },
          unsubscribed: { booleanValue: Boolean(record.unsubscribed) },
          status: { stringValue: record.status },
        },
      },
      updateMask: {
        fieldPaths: ['step', 'lastSentStep', 'nextSendAt', 'unsubscribed', 'status'],
      },
      updateTransforms: [
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  if (emailLog) {
    writes.push(buildEmailLogWrite(db.dbPath, emailLog));
  }

  return commitFirestoreWrites(writes, authToken);
}

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: FirestoreFieldMap };
}

interface FirestoreFieldMap {
  [key: string]: FirestoreValue;
}

function parseDripDoc(doc: { name?: string; fields?: FirestoreFieldMap }): DripSequenceRecord | null {
  const f = doc.fields;
  if (!f) return null;
  const email = f.recipientEmail?.stringValue?.trim().toLowerCase() ?? '';
  if (!email) return null;

  const docIdFromName = doc.name?.split('/').pop() ?? '';
  const id = f.id?.stringValue || docIdFromName;
  if (!id) return null;

  const rawStep = Number(f.step?.integerValue ?? f.step?.doubleValue ?? 1);
  const step = (rawStep >= 1 && rawStep <= 4 ? Math.round(rawStep) : 1) as DripStep;
  const lastSentStep = Number(f.lastSentStep?.integerValue ?? f.lastSentStep?.doubleValue ?? step);
  const unsubscribed = Boolean(f.unsubscribed?.booleanValue);
  const rawStatus = f.status?.stringValue ?? 'active';
  const status: DripSequenceRecord['status'] =
    unsubscribed || rawStatus === 'unsubscribed'
      ? 'unsubscribed'
      : rawStatus === 'completed' || step >= 4
        ? 'completed'
        : 'active';

  const nextSendAtStr = f.nextSendAt?.stringValue?.trim() || null;
  const createdAt = f.createdAt?.timestampValue || new Date().toISOString();
  const updatedAt = f.updatedAt?.timestampValue || createdAt;

  return {
    id,
    recipientEmail: email,
    address: f.address?.stringValue || '',
    grade: f.grade?.stringValue || 'B+',
    score: Number(f.score?.integerValue ?? f.score?.doubleValue ?? 75),
    renterDensityPercent: Number(f.renterDensityPercent?.integerValue ?? 58),
    competitorsWithin1_5Miles:
      f.competitorsWithin1_5Miles?.integerValue !== undefined ? Number(f.competitorsWithin1_5Miles.integerValue) : null,
    step,
    lastSentStep: Number.isFinite(lastSentStep) ? lastSentStep : step,
    nextSendAt: nextSendAtStr,
    unsubscribed,
    status,
    createdAt,
    updatedAt,
  };
}

export async function listDripSequencesFromFirestore(
  authToken: string
): Promise<DripSequenceRecord[]> {
  const db = getDbBase();
  if (!db || !authToken.trim()) return [];
  const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/drip_sequences?pageSize=200&key=${encodeURIComponent(
    db.apiKey
  )}`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: buildRestHeaders(authToken),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      documents?: Array<{ name?: string; fields?: FirestoreFieldMap }>;
    };
    return (data.documents ?? [])
      .map((d) => parseDripDoc(d))
      .filter((r): r is DripSequenceRecord => r !== null);
  } catch {
    return [];
  }
}

export async function listUnsubscribedEmailsFromFirestore(
  authToken: string
): Promise<string[]> {
  const db = getDbBase();
  if (!db || !authToken.trim()) return [];
  const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/email_unsubscribes?pageSize=200&key=${encodeURIComponent(
    db.apiKey
  )}`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: buildRestHeaders(authToken),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      documents?: Array<{ fields?: FirestoreFieldMap }>;
    };
    return (data.documents ?? [])
      .map((d) => d.fields?.email?.stringValue?.trim().toLowerCase() ?? '')
      .filter((e) => e.includes('@'));
  } catch {
    return [];
  }
}

export async function recordEmailUnsubscribeInFirestore(params: {
  email: string;
  sequenceId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const db = getDbBase();
  if (!db) return { ok: false, error: 'Firebase applet config missing.' };
  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 160);
  const docId = sanitizeDocId(
    'unsub',
    normalizedEmail.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 64) + '_' + Date.now()
  );

  return commitFirestoreWrites([
    {
      update: {
        name: `${db.dbPath}/documents/email_unsubscribes/${docId}`,
        fields: {
          id: { stringValue: docId },
          workspaceScope: { stringValue: 'broker_admin' },
          email: { stringValue: normalizedEmail },
          sequenceId: { stringValue: (params.sequenceId ?? '').slice(0, 120) },
          source: { stringValue: 'signed_hmac_link' },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ]);
}

function parseBlogPostDoc(doc: {
  name?: string;
  fields?: FirestoreFieldMap;
}): BlogPostRecord | null {
  const f = doc.fields;
  if (!f) return null;
  const slug = f.slug?.stringValue?.trim() ?? '';
  const title = f.title?.stringValue?.trim() ?? '';
  const markdownBody = f.markdownBody?.stringValue ?? '';
  if (!slug || !title || !markdownBody) return null;

  const docIdFromName = doc.name?.split('/').pop() ?? '';
  const id = f.id?.stringValue || docIdFromName;
  if (!id) return null;

  const rawCategory = f.category?.stringValue ?? 'Valuation';
  const category = (
    (BLOG_CATEGORIES as readonly string[]).includes(rawCategory) ? rawCategory : 'Valuation'
  ) as BlogCategory;

  const faqs: BlogFaqItem[] = [];
  const faqValues = f.faqs?.arrayValue?.values ?? [];
  for (const item of faqValues) {
    const q = item.mapValue?.fields?.question?.stringValue?.trim() ?? '';
    const a = item.mapValue?.fields?.answer?.stringValue?.trim() ?? '';
    if (q && a) {
      faqs.push({ question: q, answer: a });
    }
  }

  const createdAt = f.createdAt?.timestampValue || new Date().toISOString();
  const updatedAt = f.updatedAt?.timestampValue || createdAt;
  const publishedAt = f.publishedAt?.stringValue || updatedAt;
  const readTimeRaw = Number(f.readTimeMinutes?.integerValue ?? f.readTimeMinutes?.doubleValue ?? 0);

  return {
    id,
    slug,
    title,
    seoTitle: f.seoTitle?.stringValue || undefined,
    metaDescription: f.metaDescription?.stringValue || '',
    directAnswer: f.directAnswer?.stringValue || undefined,
    category,
    cityState: f.cityState?.stringValue || '',
    targetKeyword: f.targetKeyword?.stringValue || '',
    excerpt: f.excerpt?.stringValue || f.metaDescription?.stringValue || '',
    markdownBody,
    faqs,
    status: f.status?.stringValue === 'published' ? 'published' : 'draft',
    authorName: f.authorName?.stringValue || 'Nicholas Kremers',
    readTimeMinutes:
      readTimeRaw >= 1 && readTimeRaw <= 60 ? Math.round(readTimeRaw) : estimateReadTimeMinutes(markdownBody),
    publishedAt,
    updatedAt,
    source: 'firestore',
  };
}

/**
 * Fetches published blog posts from Firestore via REST `:runQuery` (status == 'published')
 * so /sitemap.xml and /api/blog include live admin-published posts without requiring auth.
 */
export async function listPublishedBlogPostsFromFirestore(): Promise<BlogPostRecord[]> {
  const db = getDbBase();
  if (!db) return [];

  const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:runQuery?key=${encodeURIComponent(
    db.apiKey
  )}`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'blog_posts' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'published' },
            },
          },
          limit: 200,
        },
      }),
    });
    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<{
      document?: { name?: string; fields?: FirestoreFieldMap };
    }>;
    return rows
      .map((row) => (row.document ? parseBlogPostDoc(row.document) : null))
      .filter((p): p is BlogPostRecord => p !== null && p.status === 'published');
  } catch {
    return [];
  }
}

/**
 * Persists a validated /funding lender or equipment inquiry into Firestore `fundingInquiries/{id}`.
 * Strictly matches firestore.rules `isValidFundingInquiry` and REQUEST_TIME server timestamp.
 */
export async function recordFundingInquiryInFirestore(params: {
  inquiryId: string;
  inquiry: FundingInquiryInput;
  emailLog?: EmailDispatchRecord;
}): Promise<{ ok: boolean; docId: string; error?: string }> {
  const db = getDbBase();
  const docId = sanitizeDocId('fnd', params.inquiryId.replace(/^fnd-/, ''));
  if (!db) {
    return { ok: false, docId, error: 'Firebase applet config missing.' };
  }

  const inquiryFields: Record<string, unknown> = {
    id: { stringValue: docId },
    workspaceScope: { stringValue: 'broker_admin' },
    partnerTag: { stringValue: params.inquiry.partnerTag.slice(0, 120) },
    name: { stringValue: params.inquiry.name.slice(0, 120) },
    email: { stringValue: params.inquiry.email.trim().toLowerCase().slice(0, 160) },
    phone: { stringValue: params.inquiry.phone.slice(0, 40) },
    targetAmount: { doubleValue: Math.round(params.inquiry.targetAmount) },
    purpose: { stringValue: params.inquiry.purpose },
    creditTier: { stringValue: params.inquiry.creditTier },
    notes: { stringValue: (params.inquiry.notes ?? '').slice(0, 2000) },
    propertyLabel: { stringValue: (params.inquiry.propertyLabel ?? '').slice(0, 220) },
    source: { stringValue: 'funding_hub' },
    status: { stringValue: 'new' },
  };

  if (
    typeof params.inquiry.activeAskingPrice === 'number' &&
    Number.isFinite(params.inquiry.activeAskingPrice) &&
    params.inquiry.activeAskingPrice >= 0
  ) {
    inquiryFields.activeAskingPrice = {
      doubleValue: Math.min(100_000_000, Math.round(params.inquiry.activeAskingPrice)),
    };
  }
  if (
    typeof params.inquiry.activeMaxSbaLoan === 'number' &&
    Number.isFinite(params.inquiry.activeMaxSbaLoan) &&
    params.inquiry.activeMaxSbaLoan >= 0
  ) {
    inquiryFields.activeMaxSbaLoan = {
      doubleValue: Math.min(100_000_000, Math.round(params.inquiry.activeMaxSbaLoan)),
    };
  }
  if (
    typeof params.inquiry.activeRetoolCapex === 'number' &&
    Number.isFinite(params.inquiry.activeRetoolCapex) &&
    params.inquiry.activeRetoolCapex >= 0
  ) {
    inquiryFields.activeRetoolCapex = {
      doubleValue: Math.min(50_000_000, Math.round(params.inquiry.activeRetoolCapex)),
    };
  }

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/fundingInquiries/${docId}`,
        fields: inquiryFields,
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  if (params.emailLog) {
    writes.push(
      buildEmailLogWrite(db.dbPath, {
        ...params.emailLog,
        inquiryId: docId,
      })
    );
  }

  const result = await commitFirestoreWrites(writes);
  return { ...result, docId };
}

const US_STATE_ABBREVS = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC',
]);

function extractTargetStateCodes(market: string): string[] {
  const matches = market.toUpperCase().match(/\b[A-Z]{2}\b/g) ?? [];
  const valid = Array.from(new Set(matches.filter((code) => US_STATE_ABBREVS.has(code)))).slice(
    0,
    15
  );
  return valid.length > 0 ? valid : ['US'];
}

/**
 * Persists a validated POST /api/intake/buyer mandate into existing Firestore `buyer_mandates/{id}`
 * with status "new" and server REQUEST_TIME timestamps, strictly matching isValidBuyerMandate.
 */
export async function recordNativeBuyerIntakeInFirestore(params: {
  inquiryId: string;
  inquiry: NativeBuyerIntakeInput;
}): Promise<{ ok: boolean; docId: string; error?: string }> {
  const db = getDbBase();
  const docId = sanitizeDocId('byr', params.inquiryId.replace(/^byr-/, ''));
  if (!db) {
    return { ok: false, docId, error: 'Firebase applet config missing.' };
  }

  const budget = Math.min(
    100_000_000,
    Math.max(1, Math.round(params.inquiry.targetBudget || 500_000))
  );
  const minPrice = Math.max(0, Math.round(budget * 0.6));
  const targetStates = extractTargetStateCodes(params.inquiry.targetMarket);
  const financingMap: Record<
    NativeBuyerIntakeInput['financingType'],
    { types: string[]; plan: string }
  > = {
    sba_7a: { types: ['sba_7a'], plan: 'SBA loan' },
    conventional: { types: ['sba_7a'], plan: 'Conventional / bank loan' },
    cash: { types: ['all_cash'], plan: 'Cash purchase' },
    seller_finance: { types: ['seller_financing'], plan: 'Seller financing preferred' },
    equipment_combo: { types: ['sba_7a', 'equipment_financing'], plan: 'Conventional / bank loan' },
  };
  const fin = financingMap[params.inquiry.financingType] ?? financingMap.sba_7a;
  const financingLabel = NATIVE_BUYER_FINANCING_LABELS[params.inquiry.financingType] ?? 'SBA 7(a) Acquisition Loan';
  const sourceTag = params.inquiry.sourceRoute || '/buyer-intake';
  const timelineCodeMap: Record<string, string> = {
    'Ready now': 'immediate_30d',
    'Within 1–3 months': '1_3_months',
    'Within 3–6 months': '3_6_months',
    '6+ months out': '6_12_months',
    'Just researching for now': '6_12_months',
  };
  const timelineCode =
    (params.inquiry.timeline && timelineCodeMap[params.inquiry.timeline]) || '1_3_months';
  const liquidCapital = (() => {
    switch (params.inquiry.cashDownAvailable) {
      case 'Under $50k':
        return 40_000;
      case '$50k–$100k':
        return 75_000;
      case '$100k–$200k':
        return 150_000;
      case '$200k–$400k':
        return 300_000;
      case 'Over $400k':
        return 500_000;
      case 'Paying cash in full':
        return budget;
      default:
        return Math.round(budget * 0.25);
    }
  })();

  const combinedNotes = [
    `[Source: ${sourceTag} | Financing: ${financingLabel}${
      params.inquiry.budgetRange ? ` | Budget: ${params.inquiry.budgetRange}` : ''
    }${params.inquiry.cashDownAvailable ? ` | Cash Down: ${params.inquiry.cashDownAvailable}` : ''}${
      params.inquiry.timeline ? ` | Timeline: ${params.inquiry.timeline}` : ''
    }${params.inquiry.storeExperience ? ` | Experience: ${params.inquiry.storeExperience}` : ''} | NDA Ack: Confirmed]`,
    params.inquiry.notes?.trim() || '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);

  const mandateFields: Record<string, unknown> = {
    id: { stringValue: docId },
    workspaceScope: { stringValue: 'broker_admin' },
    ownerUid: { stringValue: '' },
    buyerName: { stringValue: params.inquiry.fullName.trim().slice(0, 120) },
    buyerEmail: { stringValue: (params.inquiry.email || '').trim().toLowerCase().slice(0, 160) },
    buyerPhone: { stringValue: (params.inquiry.phone || '').trim().slice(0, 40) },
    archetypes: { arrayValue: { values: [{ stringValue: 'modernized_high_spin' }] } },
    minPrice: { doubleValue: minPrice },
    maxPrice: { doubleValue: budget },
    minMachines: { integerValue: '0' },
    minAnnualSde: { doubleValue: 0 },
    realEstatePref: { stringValue: 'either' },
    targetStates: {
      arrayValue: {
        values: targetStates.map((st) => ({ stringValue: st })),
      },
    },
    targetMetros: { stringValue: params.inquiry.targetMarket.trim().slice(0, 200) },
    corridorType: { stringValue: 'any' },
    primaryGoal: { stringValue: 'semi_absentee_cashflow' },
    financingTypes: {
      arrayValue: {
        values: fin.types.map((ft) => ({ stringValue: ft })),
      },
    },
    liquidCapital: { doubleValue: liquidCapital },
    timeline: { stringValue: timelineCode },
    preApproved: { booleanValue: false },
    customNotes: { stringValue: combinedNotes },
    source: { stringValue: 'grand_stage_exits_buy_portal' },
    targetCityArea: { stringValue: params.inquiry.targetMarket.trim().slice(0, 180) },
    ...(params.inquiry.budgetRange
      ? { purchaseBudgetTier: { stringValue: params.inquiry.budgetRange } }
      : {}),
    ...(params.inquiry.cashDownAvailable
      ? { cashDownTier: { stringValue: params.inquiry.cashDownAvailable } }
      : {}),
    ...(params.inquiry.timeline
      ? { timelineLabel: { stringValue: params.inquiry.timeline } }
      : {}),
    ...(params.inquiry.storeExperience
      ? { experience: { stringValue: params.inquiry.storeExperience } }
      : {}),
    financingPlan: { stringValue: fin.plan },
    status: { stringValue: 'new' },
    teaserCount: { integerValue: '0' },
  };

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/buyer_mandates/${docId}`,
        fields: mandateFields,
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  const result = await commitFirestoreWrites(writes);
  return { ...result, docId };
}

/**
 * Persists a validated POST /api/broker/inquiry confidential seller inquiry FIRST
 * into Firestore `seller_deals/{id}` matching firestore.rules `isValidSellerDeal`
 * and `isValidPublicSellerIntake` so every seller lead appears in `/broker`.
 */
export async function recordBrokerInquirySellerDealInFirestore(params: {
  inquiryId: string;
  payload: BrokerInquiryPayload;
}): Promise<{ ok: boolean; docId: string; error?: string }> {
  const db = getDbBase();
  const docId = sanitizeDocId('gse', params.inquiryId.replace(/^gse-/, ''));
  if (!db) {
    return { ok: false, docId, error: 'Firebase applet config missing.' };
  }

  const loc = params.payload.storeLocation.trim();
  const stateCodes = extractTargetStateCodes(loc);
  const state = stateCodes[0] && stateCodes[0].length === 2 ? stateCodes[0] : 'US';
  const parts = loc.split(',').map((p) => p.trim()).filter(Boolean);
  const city = (parts.length >= 2 ? parts[parts.length - 2] : parts[0] || 'Confidential').slice(0, 100);
  const realEstateIncluded = params.payload.propertyType === 'store_plus_real_estate';
  const archetype = realEstateIncluded ? 'real_estate_included' : 'modernized_high_spin';
  const timelineMap: Record<BrokerInquiryPayload['exitTimeline'], string> = {
    ready_now: 'immediate_30d',
    '3_6_months': '3_6_months',
    '6_12_plus_months': '6_18_months',
    confidential_valuation: 'exploring',
  };
  const sellingTimeline = timelineMap[params.payload.exitTimeline] ?? 'exploring';
  const snap = params.payload.bovSnapshot;
  const askingPrice = Math.min(
    100_000_000,
    Math.max(0, Math.round(snap?.asIsTarget ?? params.payload.annualCashFlow * 3.5))
  );
  const annualGross = Math.min(100_000_000, Math.max(0, Math.round(params.payload.annualGross)));
  const annualSde = Math.min(100_000_000, Math.max(0, Math.round(params.payload.annualCashFlow)));
  const cleanbiScore = Math.min(100, Math.max(0, Math.round(snap?.cleanbiScore ?? 75)));
  const codeName = `Confidential ${city} ${realEstateIncluded ? 'Store + Real Estate' : 'Laundromat'}`.slice(
    0,
    140
  );
  const notesText = [
    `[Source: ${params.payload.sourceRoute}]`,
    params.payload.notes?.trim() || '',
    snap ? `BOV Target: $${Math.round(snap.asIsTarget).toLocaleString('en-US')} | CLEANBI ${snap.cleanbiGrade} (${snap.cleanbiScore})` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);

  const fields: Record<string, unknown> = {
    id: { stringValue: docId },
    workspaceScope: { stringValue: 'broker_admin' },
    codeName: { stringValue: codeName },
    city: { stringValue: city },
    state: { stringValue: state },
    address: { stringValue: loc.slice(0, 220) },
    archetype: { stringValue: archetype },
    stage: { stringValue: 'fb_lead' },
    crmSyncStatus: { stringValue: 'washbizhub_only' },
    gseDealId: { stringValue: '' },
    askingPrice: { doubleValue: askingPrice },
    needValuation: { booleanValue: params.payload.exitTimeline === 'confidential_valuation' },
    annualGross: { doubleValue: annualGross },
    annualSde: { doubleValue: annualSde },
    monthlyRent: { doubleValue: 0 },
    leaseYearsRemaining: { doubleValue: 0 },
    machineCount: { integerValue: '0' },
    sqFt: { integerValue: '0' },
    cleanbiScore: { integerValue: String(cleanbiScore) },
    coBrokerName: { stringValue: '' },
    realEstateIncluded: { booleanValue: realEstateIncluded },
    sellerName: { stringValue: params.payload.ownerName.trim().slice(0, 120) },
    sellerEmail: { stringValue: params.payload.email.trim().toLowerCase().slice(0, 160) },
    sellerPhone: { stringValue: params.payload.phone.trim().slice(0, 40) },
    sellingTimeline: { stringValue: sellingTimeline },
    sellerInterests: { arrayValue: { values: [{ stringValue: 'confidential_listing' }] } },
    motivatedSeller: {
      booleanValue:
        params.payload.exitTimeline === 'ready_now' || params.payload.exitTimeline === '3_6_months',
    },
    source: { stringValue: 'public_intake' },
    emailDeliveryStatus: { stringValue: 'pending' },
    emailDeliveryError: { stringValue: '' },
    notes: { stringValue: notesText },
  };

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/seller_deals/${docId}`,
        fields,
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  const result = await commitFirestoreWrites(writes);
  return { ...result, docId };
}

/**
 * Reads the authenticated user's `users/{uid}` profile from Firestore via REST using
 * their verified Firebase ID token, returning their stored `stripeCustomerId` (if present).
 */
export async function fetchUserStripeCustomerIdFromFirestore(
  uid: string,
  authToken: string
): Promise<string | null> {
  const db = getDbBase();
  const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!db || !cleanUid || !authToken.trim()) return null;

  const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/users/${encodeURIComponent(
    cleanUid
  )}?key=${encodeURIComponent(db.apiKey)}`;

  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: buildRestHeaders(authToken),
    });
    if (!resp.ok) return null;
    const doc = (await resp.json()) as { fields?: FirestoreFieldMap };
    const candidate = doc.fields?.stripeCustomerId?.stringValue?.trim() ?? '';
    return candidate.startsWith('cus_') ? candidate : null;
  } catch {
    return null;
  }
}

/**
 * Reads `users/{uid}.cleanbiCredits` from Firestore via REST using the authenticated user's
 * verified Firebase ID token.
 */
export async function fetchUserCleanbiCreditsFromFirestore(
  uid: string,
  authToken?: string
): Promise<number | null> {
  const db = getDbBase();
  const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!db || !cleanUid || !authToken?.trim()) return null;

  const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/users/${encodeURIComponent(
    cleanUid
  )}?key=${encodeURIComponent(db.apiKey)}`;

  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: buildRestHeaders(authToken),
    });
    if (!resp.ok) return null;
    const doc = (await resp.json()) as { fields?: FirestoreFieldMap };
    const rawInt = doc.fields?.cleanbiCredits?.integerValue;
    const rawDouble = doc.fields?.cleanbiCredits?.doubleValue;
    if (rawInt !== undefined) {
      const parsed = Number.parseInt(rawInt, 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    }
    if (rawDouble !== undefined && Number.isFinite(rawDouble) && rawDouble >= 0) {
      return Math.floor(rawDouble);
    }
    return 0;
  } catch {
    return null;
  }
}

/**
 * Persists a credit pack purchase transaction idempotently into `creditTransactions/{sessionId}`
 * (using Firestore `currentDocument: { exists: false }` precondition so duplicates are rejected)
 * and updates `users/{uid}.cleanbiCredits` when an authenticated token is present.
 */
export async function persistCreditPackGrantToFirestore(params: {
  sessionId: string;
  uid: string;
  packId: 'pack_5' | 'pack_15';
  creditsDelta: number;
  amountCents: number;
  customerEmail: string;
  nextBalance: number;
  authToken?: string;
}): Promise<FirestoreCommitResult> {
  const db = getDbBase();
  const cleanSessionId = params.sessionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const cleanUid = params.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!db || !cleanSessionId || !cleanUid) {
    return { ok: false, error: 'Missing Firestore config or valid IDs' };
  }

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/creditTransactions/${cleanSessionId}`,
        fields: {
          id: { stringValue: cleanSessionId },
          workspaceScope: { stringValue: 'broker_admin' },
          uid: { stringValue: cleanUid },
          packId: { stringValue: params.packId },
          creditsDelta: { integerValue: String(Math.max(1, Math.floor(params.creditsDelta))) },
          amountCents: { integerValue: String(Math.max(0, Math.round(params.amountCents))) },
          customerEmail: { stringValue: params.customerEmail.trim().toLowerCase().slice(0, 160) },
          type: { stringValue: 'purchase' },
        },
      },
      currentDocument: { exists: false },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  // If caller has an authenticated token (e.g., Stripe return sync), also ensure users/{uid} reflects balance
  if (params.authToken?.trim()) {
    writes.push({
      update: {
        name: `${db.dbPath}/documents/users/${cleanUid}`,
        fields: {
          uid: { stringValue: cleanUid },
          email: { stringValue: params.customerEmail.trim().toLowerCase().slice(0, 160) },
          role: { stringValue: 'member' },
          cleanbiCredits: { integerValue: String(Math.max(0, Math.floor(params.nextBalance))) },
        },
      },
      updateMask: {
        fieldPaths: ['cleanbiCredits', 'updatedAt'],
      },
      updateTransforms: [
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    });
  }

  return commitFirestoreWrites(writes, params.authToken);
}

/**
 * Syncs a decremented `cleanbiCredits` count onto `users/{uid}` using the user's verified
 * Firebase ID token (validated by firestore.rules so a user can only decrement, never self-mint).
 */
export async function syncConsumedCreditToFirestore(params: {
  uid: string;
  nextBalance: number;
  authToken?: string;
}): Promise<FirestoreCommitResult> {
  const db = getDbBase();
  const cleanUid = params.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!db || !cleanUid || !params.authToken?.trim()) {
    return { ok: false };
  }

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/users/${cleanUid}`,
        fields: {
          cleanbiCredits: { integerValue: String(Math.max(0, Math.floor(params.nextBalance))) },
        },
      },
      updateMask: {
        fieldPaths: ['cleanbiCredits', 'updatedAt'],
      },
      currentDocument: { exists: true },
      updateTransforms: [
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  return commitFirestoreWrites(writes, params.authToken);
}

/**
 * Persists a validated Pre-LOI Broker Deal Review request into Firestore `brokerLeads/{leadId}`
 * with `source: 'deal_analyzer_review'` and REQUEST_TIME server timestamp.
 */
export async function recordBrokerDealReviewLeadInFirestore(params: {
  leadId: string;
  lead: BrokerDealReviewInput;
  emailLog?: EmailDispatchRecord;
}): Promise<{ ok: boolean; docId: string; error?: string }> {
  const db = getDbBase();
  const docId = sanitizeDocId('bld', params.leadId.replace(/^bld-/, ''));
  if (!db) {
    return { ok: false, docId, error: 'Firebase applet config missing.' };
  }

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/brokerLeads/${docId}`,
        fields: {
          id: { stringValue: docId },
          workspaceScope: { stringValue: 'broker_admin' },
          source: { stringValue: 'deal_analyzer_review' },
          name: { stringValue: params.lead.name.slice(0, 120) },
          email: { stringValue: params.lead.email.trim().toLowerCase().slice(0, 160) },
          phone: { stringValue: params.lead.phone.slice(0, 40) },
          askingPrice: { doubleValue: Math.max(0, Math.round(params.lead.askingPrice)) },
          address: { stringValue: params.lead.address.slice(0, 220) },
          cleanbiGrade: { stringValue: (params.lead.cleanbiGrade ?? '').slice(0, 16) },
          cleanbiScore: {
            integerValue: String(
              Math.max(0, Math.min(100, Math.round(params.lead.cleanbiScore ?? 0)))
            ),
          },
          notes: { stringValue: (params.lead.notes ?? '').slice(0, 2000) },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  if (params.emailLog) {
    writes.push(buildEmailLogWrite(db.dbPath, params.emailLog));
  }

  const result = await commitFirestoreWrites(writes);
  return { ...result, docId };
}

export interface SiteVisitRecordInput {
  id: string;
  sessionId: string;
  path: string;
  referrer: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
}

export async function recordSiteVisitInFirestore(
  visit: SiteVisitRecordInput
): Promise<{ ok: boolean; docId: string; error?: string }> {
  const db = getDbBase();
  const docId = sanitizeDocId('vis', visit.id.replace(/^vis-/, ''));
  if (!db) {
    return { ok: false, docId, error: 'Firebase applet config missing.' };
  }

  const safeDevice =
    visit.deviceType === 'mobile' || visit.deviceType === 'tablet'
      ? visit.deviceType
      : 'desktop';

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/site_visits/${docId}`,
        fields: {
          id: { stringValue: docId },
          workspaceScope: { stringValue: 'broker_admin' },
          sessionId: { stringValue: (visit.sessionId || 'anon').slice(0, 128) },
          path: { stringValue: (visit.path || '/').slice(0, 200) },
          referrer: { stringValue: (visit.referrer || '').slice(0, 300) },
          utmSource: { stringValue: (visit.utmSource || '').slice(0, 100) },
          utmMedium: { stringValue: (visit.utmMedium || '').slice(0, 100) },
          utmCampaign: { stringValue: (visit.utmCampaign || '').slice(0, 120) },
          deviceType: { stringValue: safeDevice },
        },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ];

  const result = await commitFirestoreWrites(writes);
  return { ...result, docId };
}

export interface FundingPartnerClickRecordInput {
  id: string;
  partnerId: string;
  dealValue: number;
  source: string;
  sessionId: string;
}

export async function recordFundingPartnerClickInFirestore(
  click: FundingPartnerClickRecordInput
): Promise<{ ok: boolean; docId: string; error?: string }> {
  const db = getDbBase();
  const docId = sanitizeDocId('fpc', click.id.replace(/^fpc-/, ''));
  if (!db) {
    return { ok: false, docId, error: 'Firebase applet config missing.' };
  }

  const safePartnerId = click.partnerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'unknown';
  const safeDealValue =
    Number.isFinite(click.dealValue) && click.dealValue >= 0
      ? Math.min(100_000_000, Math.round(click.dealValue))
      : 0;
  const safeSource = (click.source || '/funding').slice(0, 200);
  const safeSessionId = (click.sessionId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'anon';

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/funnel_events/${docId}`,
        fields: {
          id: { stringValue: docId },
          workspaceScope: { stringValue: 'broker_admin' },
          eventType: { stringValue: 'funding_partner_click' },
          partnerId: { stringValue: safePartnerId },
          dealValue: { doubleValue: safeDealValue },
          source: { stringValue: safeSource },
          address: { stringValue: safeSource },
          tierId: { stringValue: safePartnerId },
          grade: { stringValue: '' },
          sessionId: { stringValue: safeSessionId },
        },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ];

  const result = await commitFirestoreWrites(writes);
  return { ...result, docId };
}

export interface CheckoutCartRecord {
  id: string;
  stripeSessionId: string;
  customerEmail: string;
  customerName: string;
  customerUid: string;
  productType: 'pricing_tier' | 'credit_pack' | 'template';
  itemId: string;
  itemName: string;
  amountCents: number;
  address: string;
  checkoutUrl: string;
  status: 'open' | 'completed' | 'abandoned' | 'recovered';
  recoveryEmailCount: number;
  lastRecoveryOffer: string;
  lastRecoverySentAt: string;
  createdAt: string;
  updatedAt: string;
}

function cleanCartDocId(rawSessionId: string): string {
  const trimmed = rawSessionId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return trimmed.startsWith('cs_') ? trimmed : `cs_${trimmed || Date.now()}`;
}

export async function createCheckoutCartInFirestore(
  cart: Omit<CheckoutCartRecord, 'id' | 'createdAt' | 'updatedAt'>
): Promise<{ ok: boolean; docId: string; error?: string }> {
  const db = getDbBase();
  const docId = cleanCartDocId(cart.stripeSessionId);
  if (!db) {
    return { ok: false, docId, error: 'Firebase applet config missing.' };
  }

  const initialStatus = cart.status === 'completed' ? 'completed' : 'open';
  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/checkout_carts/${docId}`,
        fields: {
          id: { stringValue: docId },
          workspaceScope: { stringValue: 'broker_admin' },
          stripeSessionId: { stringValue: docId.slice(0, 140) },
          customerEmail: { stringValue: (cart.customerEmail || '').trim().toLowerCase().slice(0, 160) },
          customerName: { stringValue: (cart.customerName || '').trim().slice(0, 120) },
          customerUid: { stringValue: (cart.customerUid || '').trim().slice(0, 128) },
          productType: { stringValue: cart.productType },
          itemId: { stringValue: (cart.itemId || 'unknown').slice(0, 80) },
          itemName: { stringValue: (cart.itemName || 'WashBizHub Order').slice(0, 160) },
          amountCents: {
            integerValue: String(Math.max(0, Math.min(10_000_000, Math.round(cart.amountCents || 0)))),
          },
          address: { stringValue: (cart.address || '').slice(0, 220) },
          checkoutUrl: { stringValue: (cart.checkoutUrl || '').slice(0, 1000) },
          status: { stringValue: initialStatus },
          recoveryEmailCount: { integerValue: '0' },
          lastRecoveryOffer: { stringValue: '' },
          lastRecoverySentAt: { stringValue: '' },
        },
      },
      currentDocument: { exists: false },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  const result = await commitFirestoreWrites(writes);
  return { ...result, docId };
}

export async function markCheckoutCartFulfilledInFirestore(params: {
  stripeSessionId: string;
  customerEmail?: string;
  customerName?: string;
  wasRecovered: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const db = getDbBase();
  const docId = cleanCartDocId(params.stripeSessionId);
  if (!db) return { ok: false, error: 'Firebase applet config missing.' };

  const fields: Record<string, unknown> = {
    status: { stringValue: params.wasRecovered ? 'recovered' : 'completed' },
  };
  const fieldPaths = ['status', 'updatedAt'];

  if (params.customerEmail !== undefined && params.customerEmail.trim()) {
    fields.customerEmail = {
      stringValue: params.customerEmail.trim().toLowerCase().slice(0, 160),
    };
    fieldPaths.push('customerEmail');
  }
  if (params.customerName !== undefined && params.customerName.trim()) {
    fields.customerName = { stringValue: params.customerName.trim().slice(0, 120) };
    fieldPaths.push('customerName');
  }

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/checkout_carts/${docId}`,
        fields,
      },
      updateMask: { fieldPaths },
      currentDocument: { exists: true },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ];

  return commitFirestoreWrites(writes);
}

export async function updateCheckoutCartRecoveryInFirestore(
  params: {
    stripeSessionId: string;
    status: 'open' | 'abandoned' | 'completed' | 'recovered';
    recoveryEmailCount: number;
    lastRecoveryOffer: string;
    lastRecoverySentAt: string;
  },
  authToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const db = getDbBase();
  const docId = cleanCartDocId(params.stripeSessionId);
  if (!db) return { ok: false, error: 'Firebase applet config missing.' };

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/checkout_carts/${docId}`,
        fields: {
          status: { stringValue: params.status },
          recoveryEmailCount: {
            integerValue: String(Math.max(0, Math.min(5, Math.floor(params.recoveryEmailCount)))),
          },
          lastRecoveryOffer: { stringValue: params.lastRecoveryOffer.slice(0, 240) },
          lastRecoverySentAt: { stringValue: params.lastRecoverySentAt.slice(0, 64) },
        },
      },
      updateMask: {
        fieldPaths: [
          'status',
          'recoveryEmailCount',
          'lastRecoveryOffer',
          'lastRecoverySentAt',
          'updatedAt',
        ],
      },
      currentDocument: { exists: true },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ];

  return commitFirestoreWrites(writes, authToken);
}

function parseFirestoreCartDoc(fields: Record<string, Record<string, unknown>>): CheckoutCartRecord | null {
  const str = (k: string) => (typeof fields[k]?.stringValue === 'string' ? (fields[k].stringValue as string) : '');
  const intVal = (k: string) => {
    const raw = fields[k]?.integerValue ?? fields[k]?.doubleValue;
    const n = Number(raw ?? 0);
    return Number.isFinite(n) ? Math.round(n) : 0;
  };
  const ts = (k: string) =>
    typeof fields[k]?.timestampValue === 'string'
      ? (fields[k].timestampValue as string)
      : new Date().toISOString();

  const id = str('id') || str('stripeSessionId');
  if (!id) return null;
  const rawProductType = str('productType');
  const productType: CheckoutCartRecord['productType'] =
    rawProductType === 'credit_pack' || rawProductType === 'template'
      ? rawProductType
      : 'pricing_tier';
  const rawStatus = str('status');
  const status: CheckoutCartRecord['status'] =
    rawStatus === 'completed' || rawStatus === 'abandoned' || rawStatus === 'recovered'
      ? rawStatus
      : 'open';

  return {
    id,
    stripeSessionId: str('stripeSessionId') || id,
    customerEmail: str('customerEmail'),
    customerName: str('customerName'),
    customerUid: str('customerUid'),
    productType,
    itemId: str('itemId') || 'unknown',
    itemName: str('itemName') || 'WashBizHub Order',
    amountCents: intVal('amountCents'),
    address: str('address'),
    checkoutUrl: str('checkoutUrl'),
    status,
    recoveryEmailCount: intVal('recoveryEmailCount'),
    lastRecoveryOffer: str('lastRecoveryOffer'),
    lastRecoverySentAt: str('lastRecoverySentAt'),
    createdAt: ts('createdAt'),
    updatedAt: ts('updatedAt'),
  };
}

export async function fetchCheckoutCartFromFirestore(
  stripeSessionId: string,
  adminAuthToken: string
): Promise<CheckoutCartRecord | null> {
  const db = getDbBase();
  const docId = cleanCartDocId(stripeSessionId);
  if (!db || !adminAuthToken.trim()) return null;

  const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/checkout_carts/${encodeURIComponent(
    docId
  )}?key=${encodeURIComponent(db.apiKey)}`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: buildRestHeaders(adminAuthToken),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json.fields) return null;
    return parseFirestoreCartDoc(json.fields);
  } catch {
    return null;
  }
}

export async function listCheckoutCartsFromFirestore(
  adminAuthToken: string
): Promise<CheckoutCartRecord[]> {
  const db = getDbBase();
  if (!db || !adminAuthToken.trim()) return [];

  const runQueryUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:runQuery?key=${encodeURIComponent(
    db.apiKey
  )}`;
  try {
    const resp = await fetch(runQueryUrl, {
      method: 'POST',
      headers: buildRestHeaders(adminAuthToken),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'checkout_carts' }],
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
    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<{
      document?: { fields?: Record<string, Record<string, unknown>> };
    }>;
    const carts: CheckoutCartRecord[] = [];
    for (const row of rows) {
      if (row.document?.fields) {
        const parsed = parseFirestoreCartDoc(row.document.fields);
        if (parsed) carts.push(parsed);
      }
    }
    return carts;
  } catch {
    return [];
  }
}

export interface ActivityAlertRecordInput {
  id: string;
  eventType:
    | 'cleanbi_scan'
    | 'cleanbi_email_unlock'
    | 'checkout_started'
    | 'purchase_completed'
    | 'abandoned_cart'
    | 'nda_signed'
    | 'lead_captured';
  title: string;
  summary: string;
  actorEmail: string;
  address: string;
  cleanbiGrade: string;
  cleanbiScore: number;
  amountCents: number;
  emailAlertStatus: 'sent' | 'skipped' | 'failed';
}

export async function recordActivityAlertInFirestore(
  alert: ActivityAlertRecordInput,
  emailLog?: EmailDispatchRecord
): Promise<{ ok: boolean; docId: string; error?: string }> {
  const db = getDbBase();
  const docId = sanitizeDocId('alt', alert.id.replace(/^alt-/, ''));
  if (!db) {
    return { ok: false, docId, error: 'Firebase applet config missing.' };
  }

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/activity_alerts/${docId}`,
        fields: {
          id: { stringValue: docId },
          workspaceScope: { stringValue: 'broker_admin' },
          eventType: { stringValue: alert.eventType },
          title: { stringValue: (alert.title || 'Platform Activity').slice(0, 180) },
          summary: { stringValue: (alert.summary || 'New activity recorded.').slice(0, 400) },
          actorEmail: { stringValue: (alert.actorEmail || '').trim().slice(0, 160) },
          address: { stringValue: (alert.address || '').trim().slice(0, 220) },
          cleanbiGrade: { stringValue: (alert.cleanbiGrade || '').trim().slice(0, 16) },
          cleanbiScore: {
            integerValue: String(Math.max(0, Math.min(100, Math.round(alert.cleanbiScore || 0)))),
          },
          amountCents: {
            integerValue: String(
              Math.max(0, Math.min(10_000_000, Math.round(alert.amountCents || 0)))
            ),
          },
          read: { booleanValue: false },
          emailAlertStatus: { stringValue: alert.emailAlertStatus },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  if (emailLog) {
    writes.push(buildEmailLogWrite(db.dbPath, emailLog));
  }

  const result = await commitFirestoreWrites(writes);
  return { ...result, docId };
}

export interface PersistedBuyerMandateRecord {
  id: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  archetypes: string[];
  minPrice: number;
  maxPrice: number;
  minMachines: number;
  minAnnualSde: number;
  realEstatePref: string;
  targetStates: string[];
  targetMetros: string;
  corridorType: string;
  primaryGoal: string;
  financingTypes: string[];
  liquidCapital: number;
  timeline: string;
  preApproved: boolean;
  customNotes: string;
}

function parseFirestoreBuyerMandateDoc(
  fields: Record<string, Record<string, unknown>>
): PersistedBuyerMandateRecord | null {
  const str = (key: string): string => {
    const raw = fields[key]?.stringValue;
    return typeof raw === 'string' ? raw : '';
  };
  const num = (key: string): number => {
    const intVal = fields[key]?.integerValue;
    const dblVal = fields[key]?.doubleValue;
    const parsed =
      typeof intVal === 'string' || typeof intVal === 'number'
        ? Number(intVal)
        : typeof dblVal === 'number'
          ? dblVal
          : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const boolVal = (key: string): boolean => Boolean(fields[key]?.booleanValue);
  const strArr = (key: string): string[] => {
    const arr = fields[key]?.arrayValue as
      | { values?: Array<{ stringValue?: unknown }> }
      | undefined;
    if (!arr?.values || !Array.isArray(arr.values)) return [];
    return arr.values
      .map((v) => (typeof v?.stringValue === 'string' ? v.stringValue : ''))
      .filter((s) => s.length > 0);
  };

  const id = str('id');
  const buyerEmail = str('buyerEmail').trim();
  if (!id || !buyerEmail) return null;

  return {
    id,
    buyerName: str('buyerName') || 'Verified Buyer',
    buyerEmail,
    buyerPhone: str('buyerPhone'),
    archetypes: strArr('archetypes'),
    minPrice: num('minPrice'),
    maxPrice: num('maxPrice'),
    minMachines: num('minMachines'),
    minAnnualSde: num('minAnnualSde'),
    realEstatePref: str('realEstatePref') || 'either',
    targetStates: strArr('targetStates'),
    targetMetros: str('targetMetros'),
    corridorType: str('corridorType') || 'any',
    primaryGoal: str('primaryGoal') || 'semi_absentee_cashflow',
    financingTypes: strArr('financingTypes'),
    liquidCapital: num('liquidCapital'),
    timeline: str('timeline') || '1_3_months',
    preApproved: boolVal('preApproved'),
    customNotes: str('customNotes'),
  };
}

export async function listBuyerMandatesFromFirestore(
  adminAuthToken: string
): Promise<PersistedBuyerMandateRecord[]> {
  const db = getDbBase();
  if (!db || !adminAuthToken.trim()) return [];

  const runQueryUrl = `https://firestore.googleapis.com/v1/${db.dbPath}/documents:runQuery?key=${encodeURIComponent(
    db.apiKey
  )}`;
  try {
    const resp = await fetch(runQueryUrl, {
      method: 'POST',
      headers: buildRestHeaders(adminAuthToken),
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
    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<{
      document?: { fields?: Record<string, Record<string, unknown>> };
    }>;
    const mandates: PersistedBuyerMandateRecord[] = [];
    for (const row of rows) {
      if (row.document?.fields) {
        const parsed = parseFirestoreBuyerMandateDoc(row.document.fields);
        if (parsed) mandates.push(parsed);
      }
    }
    return mandates;
  } catch {
    return [];
  }
}
export async function readPublicMetricCountFromFirestore(
  metricId: string
): Promise<number | null> {
  const db = getDbBase();
  const cleanId = metricId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!db || !cleanId) return null;

  const url = `https://firestore.googleapis.com/v1/${db.dbPath}/documents/public_metrics/${encodeURIComponent(
    cleanId
  )}?key=${encodeURIComponent(db.apiKey)}`;

  try {
    const resp = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
    if (!resp.ok) return null;
    const doc = (await resp.json()) as { fields?: FirestoreFieldMap };
    const rawInt = doc.fields?.count?.integerValue;
    const rawDouble = doc.fields?.count?.doubleValue;
    if (rawInt !== undefined) {
      const parsed = Number.parseInt(rawInt, 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    }
    if (rawDouble !== undefined && Number.isFinite(rawDouble) && rawDouble >= 0) {
      return Math.round(rawDouble);
    }
    return null;
  } catch {
    return null;
  }
}
