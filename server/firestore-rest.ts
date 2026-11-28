/**
 * Server-side Firestore REST persistence helper for verified Stripe webhook
 * fulfillment (purchase_completed funnel event + purchase_receipt email log).
 *
 * Uses Firestore REST `:commit` with server REQUEST_TIME transforms so documents
 * strictly satisfy firestore.rules timestamp validation without loosening rules.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EmailDispatchRecord } from './email-engine.ts';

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

function sanitizeDocId(prefix: string, raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96);
  return `${prefix}-${cleaned || Date.now()}`;
}

export async function recordWebhookFulfillmentInFirestore(params: {
  orderId: string;
  tierId: string;
  address: string;
  sessionId: string;
  emailLog: EmailDispatchRecord;
}): Promise<{ ok: boolean; error?: string }> {
  const cfg = readFirebaseConfig();
  if (!cfg.projectId || !cfg.firestoreDatabaseId || !cfg.apiKey) {
    return { ok: false, error: 'Firebase applet config missing.' };
  }

  const dbPath = `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}`;
  const commitUrl = `https://firestore.googleapis.com/v1/${dbPath}/documents:commit?key=${encodeURIComponent(
    cfg.apiKey
  )}`;

  const funnelDocId = sanitizeDocId('fev', `stripe_${params.orderId}`);
  const emailDocId = sanitizeDocId('eml', params.emailLog.id.replace(/^eml-/, ''));

  const writes = [
    {
      update: {
        name: `${dbPath}/documents/funnel_events/${funnelDocId}`,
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
    },
    {
      update: {
        name: `${dbPath}/documents/email_logs/${emailDocId}`,
        fields: {
          id: { stringValue: emailDocId },
          workspaceScope: { stringValue: 'broker_admin' },
          templateKey: { stringValue: params.emailLog.templateKey },
          to: { stringValue: params.emailLog.to.slice(0, 160) },
          subject: { stringValue: params.emailLog.subject.slice(0, 220) },
          status: { stringValue: params.emailLog.status },
          provider: { stringValue: 'resend' },
          providerMessageId: { stringValue: (params.emailLog.providerMessageId ?? '').slice(0, 128) },
          errorMessage: { stringValue: (params.emailLog.errorMessage ?? '').slice(0, 600) },
          metadataSummary: { stringValue: params.emailLog.metadataSummary.slice(0, 300) },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ];

  try {
    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });
    if (!resp.ok) {
      const txt = (await resp.text()).slice(0, 300);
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
