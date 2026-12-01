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
  return {
    update: {
      name: `${dbPath}/documents/email_logs/${emailDocId}`,
      fields: {
        id: { stringValue: emailDocId },
        workspaceScope: { stringValue: 'broker_admin' },
        templateKey: { stringValue: emailLog.templateKey },
        to: { stringValue: emailLog.to.slice(0, 160) },
        subject: { stringValue: emailLog.subject.slice(0, 220) },
        status: { stringValue: emailLog.status },
        provider: { stringValue: 'resend' },
        providerMessageId: { stringValue: (emailLog.providerMessageId ?? '').slice(0, 128) },
        errorMessage: { stringValue: (emailLog.errorMessage ?? '').slice(0, 600) },
        metadataSummary: { stringValue: emailLog.metadataSummary.slice(0, 300) },
      },
    },
    updateTransforms: [
      { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
    ],
  };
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
          competitorsWithin1_5Miles: {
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
    competitorsWithin1_5Miles: Number(f.competitorsWithin1_5Miles?.integerValue ?? 3),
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

  const writes: unknown[] = [
    {
      update: {
        name: `${db.dbPath}/documents/fundingInquiries/${docId}`,
        fields: {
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
    return { persisted: false, error: 'Missing Firestore config or valid IDs' };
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
    return { persisted: false };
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




