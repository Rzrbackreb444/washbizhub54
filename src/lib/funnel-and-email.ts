import {
  doc,
  getDoc,
  increment,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, WORKSPACE_SCOPE } from './firebase';

export type FunnelEventType =
  | 'home_address_submitted'
  | 'free_grade_viewed'
  | 'price_ladder_clicked'
  | 'checkout_started'
  | 'purchase_completed'
  | 'funding_partner_click';

export interface EmailLogInput {
  id: string;
  templateKey:
    | 'buyer_intake_autoresponder'
    | 'buyer_intake_admin_alert'
    | 'seller_intake_autoresponder'
    | 'seller_intake_admin_alert'
    | 'free_grade_day0'
    | 'free_grade_day2'
    | 'free_grade_day4'
    | 'free_grade_day5'
    | 'free_grade_day7'
    | 'purchase_receipt'
    | 'payment_failed_dunning'
    | 'funding_inquiry_admin_alert'
    | 'broker_deal_review_alert'
    | 'abandoned_cart_recovery'
    | 'cleanbi_activity_admin_alert'
    | 'grand_stage_exits_broker_inquiry'
    | 'grand_stage_exits_seller_receipt'
    | 'team_otp_login'
    | 'bov_client_report'
    | 'custom_broker_outreach'
    | 'lease_expiration_90d_alert'
    | 'lease_expiration_30d_alert';
  to: string;
  subject: string;
  status: 'sent' | 'failed' | 'queued';
  provider: 'resend';
  providerMessageId: string;
  errorMessage: string;
  metadataSummary: string;
}

const SESSION_KEY = 'wbh_funnel_session_id';

function getSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const fresh = `sess-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    window.sessionStorage.setItem(SESSION_KEY, fresh);
    return fresh;
  } catch {
    return `sess-${Date.now()}`;
  }
}

function sanitizeId(prefix: string, raw?: string): string {
  const cleaned = (raw || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96);
  return `${prefix}-${cleaned || Date.now()}`;
}

export async function trackFunnelEvent(params: {
  eventType: FunnelEventType;
  address?: string;
  tierId?: string;
  grade?: string;
}): Promise<void> {
  const id = sanitizeId('fev');
  try {
    await setDoc(doc(db, 'funnel_events', id), {
      id,
      workspaceScope: WORKSPACE_SCOPE,
      eventType: params.eventType,
      address: (params.address ?? '').trim().slice(0, 200),
      tierId: (params.tierId ?? '').trim().slice(0, 64),
      grade: (params.grade ?? '').trim().slice(0, 8),
      sessionId: getSessionId().slice(0, 128),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Funnel event logging failed:', err);
  }
}

export function subscribeReportsRunCount(callback: (count: number) => void): () => void {
  const metricRef = doc(db, 'public_metrics', 'cleanbi_reports');
  return onSnapshot(
    metricRef,
    (snap) => {
      if (snap.exists()) {
        const val = Number(snap.data().count ?? 0);
        callback(Number.isFinite(val) && val >= 0 ? val : 0);
      } else {
        callback(0);
      }
    },
    () => {
      // Fail gracefully on transient listener issues
    }
  );
}

export async function incrementReportsRunCount(): Promise<void> {
  const metricRef = doc(db, 'public_metrics', 'cleanbi_reports');
  try {
    const snap = await getDoc(metricRef);
    if (snap.exists()) {
      await updateDoc(metricRef, {
        count: increment(1),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(metricRef, {
        count: 1,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Could not increment live reports counter:', err);
  }
}

export async function persistEmailLog(record: EmailLogInput): Promise<void> {
  const safeId = record.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || sanitizeId('eml');
  try {
    await setDoc(doc(db, 'email_logs', safeId), {
      id: safeId,
      workspaceScope: WORKSPACE_SCOPE,
      templateKey: record.templateKey,
      to: record.to.trim().slice(0, 160),
      subject: record.subject.trim().slice(0, 220),
      status: record.status,
      provider: 'resend',
      providerMessageId: (record.providerMessageId ?? '').slice(0, 128),
      errorMessage: (record.errorMessage ?? '').slice(0, 600),
      metadataSummary: (record.metadataSummary ?? '').slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not persist email_log to Firestore:', err);
  }
}

export async function persistEmailSequence(params: {
  recipientEmail: string;
  address: string;
  grade: string;
  score: number;
  day0Status: 'sent' | 'failed' | 'queued';
}): Promise<string | null> {
  const id = sanitizeId('seq');
  try {
    await setDoc(doc(db, 'email_sequences', id), {
      id,
      workspaceScope: WORKSPACE_SCOPE,
      recipientEmail: params.recipientEmail.trim().slice(0, 160),
      address: params.address.trim().slice(0, 200),
      grade: params.grade.trim().slice(0, 8),
      score: Math.max(0, Math.min(100, Number(params.score) || 0)),
      sequenceType: 'free_grade_drip',
      status: 'active',
      day0Status: params.day0Status,
      day2Status: 'queued',
      day5Status: 'queued',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    console.warn('Could not persist email_sequence to Firestore:', err);
    return null;
  }
}

export async function persistCleanbiFreeAccount(params: {
  email: string;
  lastAddress: string;
  gradesUsed: number;
  simulatorSnapshotSummary?: string;
}): Promise<string | null> {
  const id = sanitizeId('cba');
  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 160);
  if (!normalizedEmail.includes('@')) return null;
  try {
    await setDoc(doc(db, 'cleanbi_accounts', id), {
      id,
      workspaceScope: WORKSPACE_SCOPE,
      email: normalizedEmail,
      gradesUsed: Math.max(0, Math.min(3, Math.floor(params.gradesUsed))),
      lastAddress: (params.lastAddress ?? '').trim().slice(0, 220),
      simulatorSnapshotSummary: (params.simulatorSnapshotSummary ?? '').trim().slice(0, 400),
      source: 'cleanbi_email_gate',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    console.warn('Could not persist cleanbi_accounts record to Firestore:', err);
    return null;
  }
}
