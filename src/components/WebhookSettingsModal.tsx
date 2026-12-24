import { useEffect, useState } from 'react';
import { useFocusTrap } from '../lib/useFocusTrap';
import {
  AlertTriangle,
  CheckCircle2,
  Send,
  Settings2,
  Webhook,
  X,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, WORKSPACE_SCOPE } from '../lib/firebase';
import { ADMIN_ALERT_EMAIL } from '../config/brand-constants';

interface WebhookSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export default function WebhookSettingsModal({
  open,
  onClose,
}: WebhookSettingsModalProps) {
  const [alertEmail, setAlertEmail] = useState<string>(ADMIN_ALERT_EMAIL);
  const [webhookUrl, setWebhookUrl] = useState<string>('');
  const [webhookEnabled, setWebhookEnabled] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [testing, setTesting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const dialogRef = useFocusTrap<HTMLDivElement>(open, onClose);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatusMessage(null);
    setLoading(true);

    async function load() {
      try {
        const snap = await getDoc(doc(db, 'broker_settings', 'lead_routing'));
        if (!cancelled && snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          setAlertEmail(String(data.alertEmail || ADMIN_ALERT_EMAIL));
          setWebhookUrl(String(data.webhookUrl || ''));
          setWebhookEnabled(Boolean(data.webhookEnabled));
        } else {
          const token = await auth.currentUser?.getIdToken();
          if (token) {
            const resp = await fetch('/api/broker/webhook-settings', {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (resp.ok) {
              const payload = (await resp.json()) as {
                settings?: {
                  alertEmail?: string;
                  webhookUrl?: string;
                  webhookEnabled?: boolean;
                };
              };
              if (!cancelled && payload.settings) {
                setAlertEmail(payload.settings.alertEmail || ADMIN_ALERT_EMAIL);
                setWebhookUrl(payload.settings.webhookUrl || '');
                setWebhookEnabled(Boolean(payload.settings.webhookEnabled));
              }
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          setStatusMessage({
            kind: 'err',
            text:
              err instanceof Error
                ? `Could not load routing settings: ${err.message}`
                : 'Could not load routing settings.',
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusMessage(null);

    const trimmedEmail = alertEmail.trim();
    const trimmedUrl = webhookUrl.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setStatusMessage({ kind: 'err', text: 'Enter a valid alert email address.' });
      return;
    }
    if (webhookEnabled && !trimmedUrl) {
      setStatusMessage({
        kind: 'err',
        text: 'Enter a custom HTTPS webhook URL or disable webhook forwarding.',
      });
      return;
    }

    setSaving(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setStatusMessage({ kind: 'err', text: 'Admin session expired. Sign in again.' });
        return;
      }

      // 1. Validate & sync to live Express server first (enforces HTTPS + public host validation)
      const resp = await fetch('/api/broker/webhook-settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          alertEmail: trimmedEmail,
          webhookUrl: trimmedUrl,
          webhookEnabled,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setStatusMessage({
          kind: 'err',
          text: data.error || 'Server rejected webhook settings.',
        });
        return;
      }

      // 2. Persist in Firestore for cross-session durability
      await setDoc(doc(db, 'broker_settings', 'lead_routing'), {
        id: 'lead_routing',
        workspaceScope: WORKSPACE_SCOPE,
        alertEmail: trimmedEmail.slice(0, 160),
        webhookUrl: trimmedUrl.slice(0, 500),
        webhookEnabled,
        updatedAt: serverTimestamp(),
      });

      setStatusMessage({
        kind: 'ok',
        text: webhookEnabled
          ? 'Saved to Firestore and activated live email + custom webhook forwarding.'
          : 'Saved alert email routing settings to Firestore.',
      });
    } catch (err) {
      setStatusMessage({
        kind: 'err',
        text:
          err instanceof Error
            ? `Failed to save settings: ${err.message}`
            : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestWebhook() {
    setStatusMessage(null);
    const trimmedUrl = webhookUrl.trim();
    if (!trimmedUrl) {
      setStatusMessage({ kind: 'err', text: 'Enter an HTTPS webhook URL to test.' });
      return;
    }

    setTesting(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setStatusMessage({ kind: 'err', text: 'Admin session expired. Sign in again.' });
        return;
      }

      const resp = await fetch('/api/broker/webhook-settings/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ webhookUrl: trimmedUrl }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        result?: { httpStatus?: number; targetHost?: string; errorMessage?: string };
      };

      if (!resp.ok || !data.ok) {
        setStatusMessage({
          kind: 'err',
          text: data.error || data.result?.errorMessage || 'Test webhook delivery failed.',
        });
        return;
      }

      setStatusMessage({
        kind: 'ok',
        text: `Test JSON payload delivered to ${data.result?.targetHost || 'webhook'} (HTTP ${
          data.result?.httpStatus ?? 200
        }).`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'err',
        text:
          err instanceof Error
            ? `Webhook test request failed: ${err.message}`
            : 'Webhook test request failed.',
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="webhook-settings-title"
      className="fixed inset-0 z-50 bg-[#0A1628]/60 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#2BB3A3]">
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lead Alert &amp; Webhook Forwarding</span>
            </div>
            <h2 id="webhook-settings-title" className="text-lg font-bold text-[#1B365D]">
              Email &amp; Custom Webhook Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close webhook settings"
            className="p-1.5 rounded text-slate-400 hover:text-[#1B365D]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Loading Firestore lead routing configuration...
          </div>
        ) : (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div>
              <label
                htmlFor="broker-alert-email"
                className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1"
              >
                Instant Lead Alert Email (Resend) *
              </label>
              <input
                id="broker-alert-email"
                type="email"
                required
                value={alertEmail}
                onChange={(e) => setAlertEmail(e.target.value)}
                placeholder={ADMIN_ALERT_EMAIL}
                className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Receives instant alerts for every public /buyers and /sellers intake submission.
              </p>
            </div>

            <div className="p-4 rounded-lg bg-[#F4F7FA] border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1B365D]">
                  <Webhook className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                  <span>Forward JSON to Custom Webhook</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={webhookEnabled}
                  onClick={() => setWebhookEnabled((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    webhookEnabled ? 'bg-[#2BB3A3]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      webhookEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div>
                <label
                  htmlFor="broker-webhook-url"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  HTTPS Webhook URL (Zapier, Make, n8n, or CRM)
                </label>
                <input
                  id="broker-webhook-url"
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.zapier.com/hooks/catch/..."
                  className="w-full min-h-[40px] px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Requires a public HTTPS endpoint. Private network and internal addresses are blocked automatically.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleTestWebhook()}
                disabled={testing || !webhookUrl.trim()}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-[#1B365D] disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
                <span>{testing ? 'Sending Test Payload...' : 'Send Live Test Payload'}</span>
              </button>
            </div>

            {statusMessage && (
              <div
                role="status"
                className={`p-3 rounded-lg text-xs border flex items-start gap-2 ${
                  statusMessage.kind === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {statusMessage.kind === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{statusMessage.text}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-5 py-2 rounded-md bg-[#1B365D] hover:bg-[#132948] disabled:opacity-60 text-white text-sm font-semibold"
              >
                {saving ? 'Saving...' : 'Save Routing Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
