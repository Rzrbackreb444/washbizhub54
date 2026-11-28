import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Mail,
  Send,
  XCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
  WORKSPACE_SCOPE,
} from '../lib/firebase';
import { persistEmailLog, type EmailLogInput } from '../lib/funnel-and-email';
import { ADMIN_ALERT_EMAIL } from '../config/brand-constants';
import SystemHealthCard from './SystemHealthCard';

interface EmailLogRecord {
  id: string;
  templateKey: EmailLogInput['templateKey'];
  to: string;
  subject: string;
  status: 'sent' | 'failed' | 'queued';
  provider: string;
  providerMessageId: string;
  errorMessage: string;
  metadataSummary: string;
  createdAt: string;
}

interface EmailSequenceRecord {
  id: string;
  recipientEmail: string;
  address: string;
  grade: string;
  score: number;
  status: 'active' | 'unsubscribed' | 'completed';
  day0Status: string;
  day2Status: string;
  day5Status: string;
  createdAt: string;
}

interface SampleTemplate {
  templateKey: EmailLogInput['templateKey'];
  subject: string;
  html: string;
  text: string;
}

const TEMPLATE_LABELS: Record<EmailLogInput['templateKey'], string> = {
  buyer_intake_autoresponder: 'Buyer Intake Auto-Responder',
  buyer_intake_admin_alert: 'Buyer Intake Admin Alert',
  seller_intake_autoresponder: 'Seller Intake Auto-Responder',
  seller_intake_admin_alert: 'Seller Intake Admin Alert',
  free_grade_day0: 'Free Grade Drip — Day 0 Summary',
  free_grade_day2: 'Free Grade Drip — Day 2 Checklist',
  free_grade_day5: 'Free Grade Drip — Day 5 Memo Offer',
  purchase_receipt: 'Purchase Receipt & Dispute Protection',
};

export default function EmailAutomationView() {
  const [logs, setLogs] = useState<EmailLogRecord[]>([]);
  const [sequences, setSequences] = useState<EmailSequenceRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'failed' | 'queued'>('all');

  const [templates, setTemplates] = useState<SampleTemplate[]>([]);
  const [resendConfigured, setResendConfigured] = useState<boolean | null>(null);
  const [fromEmail, setFromEmail] = useState<string>('');
  const [selectedTemplateKey, setSelectedTemplateKey] =
    useState<EmailLogInput['templateKey']>('buyer_intake_autoresponder');
  const [templateError, setTemplateError] = useState<string | null>(null);

  const [testRecipient, setTestRecipient] = useState<string>(ADMIN_ALERT_EMAIL);
  const [testSending, setTestSending] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    status: 'sent' | 'failed';
    message: string;
  } | null>(null);

  // Live Firestore subscriptions for email_logs & email_sequences
  useEffect(() => {
    const logsQuery = query(
      collection(db, 'email_logs'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );
    const seqQuery = query(
      collection(db, 'email_sequences'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );

    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        const list: EmailLogRecord[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              templateKey: (data.templateKey as EmailLogInput['templateKey']) ?? 'purchase_receipt',
              to: String(data.to ?? ''),
              subject: String(data.subject ?? ''),
              status: (data.status as EmailLogRecord['status']) ?? 'failed',
              provider: String(data.provider ?? 'resend'),
              providerMessageId: String(data.providerMessageId ?? ''),
              errorMessage: String(data.errorMessage ?? ''),
              metadataSummary: String(data.metadataSummary ?? ''),
              createdAt: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setLogs(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'email_logs');
      }
    );

    const unsubSeq = onSnapshot(
      seqQuery,
      (snap) => {
        const list: EmailSequenceRecord[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              recipientEmail: String(data.recipientEmail ?? ''),
              address: String(data.address ?? ''),
              grade: String(data.grade ?? ''),
              score: Number(data.score ?? 0),
              status: (data.status as EmailSequenceRecord['status']) ?? 'active',
              day0Status: String(data.day0Status ?? 'queued'),
              day2Status: String(data.day2Status ?? 'queued'),
              day5Status: String(data.day5Status ?? 'queued'),
              createdAt: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setSequences(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'email_sequences');
      }
    );

    return () => {
      unsubLogs();
      unsubSeq();
    };
  }, []);

  // Load branded templates & server Resend status via authenticated admin API
  useEffect(() => {
    let cancelled = false;
    async function loadTemplates() {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const resp = await fetch('/api/email/templates', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) {
          const errData = (await resp.json().catch(() => ({}))) as { error?: string };
          if (!cancelled) setTemplateError(errData.error || 'Could not load email templates.');
          return;
        }
        const data = (await resp.json()) as {
          resendConfigured: boolean;
          fromEmail: string;
          templates: SampleTemplate[];
        };
        if (!cancelled) {
          setResendConfigured(data.resendConfigured);
          setFromEmail(data.fromEmail);
          setTemplates(data.templates);
        }
      } catch {
        if (!cancelled) setTemplateError('Failed to connect to email template endpoint.');
      }
    }
    void loadTemplates();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredLogs = useMemo(() => {
    if (statusFilter === 'all') return logs;
    return logs.filter((l) => l.status === statusFilter);
  }, [logs, statusFilter]);

  const counts = useMemo(() => {
    return {
      total: logs.length,
      sent: logs.filter((l) => l.status === 'sent').length,
      failed: logs.filter((l) => l.status === 'failed').length,
      queued: logs.filter((l) => l.status === 'queued').length,
    };
  }, [logs]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.templateKey === selectedTemplateKey) ?? templates[0] ?? null,
    [templates, selectedTemplateKey]
  );

  async function handleSendTestEmail(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const target = testRecipient.trim();
    if (!target || !target.includes('@')) {
      setTestFeedback({ status: 'failed', message: 'Enter a valid destination email address.' });
      return;
    }

    setTestSending(true);
    setTestFeedback(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setTestFeedback({ status: 'failed', message: 'Admin session token unavailable.' });
        return;
      }

      const resp = await fetch('/api/email/send-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          templateKey: selectedTemplateKey,
          to: target,
        }),
      });
      const data = (await resp.json()) as {
        log?: EmailLogInput;
        resendConfigured?: boolean;
        error?: string;
      };

      if (typeof data.resendConfigured === 'boolean') {
        setResendConfigured(data.resendConfigured);
      }

      if (data.log) {
        await persistEmailLog(data.log);
        setTestFeedback({
          status: data.log.status === 'sent' ? 'sent' : 'failed',
          message:
            data.log.status === 'sent'
              ? `Test email delivered to ${target} (Resend ID: ${data.log.providerMessageId || 'recorded'}).`
              : data.log.errorMessage || 'Resend delivery failed — logged in email_logs.',
        });
      } else {
        setTestFeedback({
          status: 'failed',
          message: data.error || 'Test email request failed.',
        });
      }
    } catch {
      setTestFeedback({
        status: 'failed',
        message: 'Could not reach /api/email/send-test.',
      });
    } finally {
      setTestSending(false);
    }
  }

  async function handleUnsubscribeSequence(seq: EmailSequenceRecord) {
    try {
      await updateDoc(doc(db, 'email_sequences', seq.id), {
        status: 'unsubscribed',
        day2Status: seq.day2Status === 'queued' ? 'cancelled' : seq.day2Status,
        day5Status: seq.day5Status === 'queued' ? 'cancelled' : seq.day5Status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `email_sequences/${seq.id}`);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
            Email Automation &amp; Delivery Logs
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Inspect live Resend dispatches, drip sequences, branded HTML templates, and send admin test emails.
          </p>
        </div>
        {fromEmail && (
          <div className="text-xs font-mono text-slate-500">
            Sender: <span className="text-[#0A1628] font-medium">{fromEmail}</span>
          </div>
        )}
      </div>

      {/* Admin-Only Launch-Readiness System Health & Integrations */}
      <SystemHealthCard />

      {/* Loud warning if RESEND_API_KEY is missing */}
      {resendConfigured === false && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-sm space-y-1">
            <div className="font-bold">RESEND_API_KEY is not configured on the server</div>
            <p className="text-xs text-amber-900">
              All outbound email triggers fail loud and log their exact error in Firestore <span className="font-mono">email_logs</span>. Set <span className="font-mono font-semibold">RESEND_API_KEY</span> (and optionally <span className="font-mono font-semibold">RESEND_FROM_EMAIL</span>) in your server environment to enable live delivery.
            </p>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Logged</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0A1628]">
            {counts.total}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Sent (Resend OK)</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {counts.sent}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Failed (Loud Alert)</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-red-700">
            {counts.failed}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Queued Drip Steps</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#1D3461]">
            {counts.queued}
          </div>
        </div>
      </section>

      {/* Template Preview + Send Test Email */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#0A1628] flex items-center gap-2">
              <Send className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              <span>Send Test Email</span>
            </h2>
            <p className="text-xs text-slate-500">
              Dispatches the selected branded template via Resend and logs the exact result to Firestore.
            </p>
          </div>

          <form onSubmit={(e) => void handleSendTestEmail(e)} className="space-y-4">
            <div>
              <label
                htmlFor="test-template-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Template
              </label>
              <select
                id="test-template-select"
                value={selectedTemplateKey}
                onChange={(e) =>
                  setSelectedTemplateKey(e.target.value as EmailLogInput['templateKey'])
                }
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              >
                {(Object.keys(TEMPLATE_LABELS) as EmailLogInput['templateKey'][]).map((key) => (
                  <option key={key} value={key}>
                    {TEMPLATE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="test-recipient-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Destination Email
              </label>
              <input
                id="test-recipient-input"
                type="email"
                required
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder={ADMIN_ALERT_EMAIL}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>

            <button
              type="submit"
              disabled={testSending}
              className="w-full min-h-[42px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Mail className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              <span>{testSending ? 'Dispatching Test...' : 'Send Test Email'}</span>
            </button>

            {testFeedback && (
              <div
                role="status"
                className={`p-3 rounded-md text-xs border ${
                  testFeedback.status === 'sent'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {testFeedback.message}
              </div>
            )}
          </form>
        </div>

        {/* Sandboxed HTML Email Template Preview */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0A1628]">
              <Eye className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
              <span>Template Preview</span>
            </div>
            {activeTemplate && (
              <span className="text-xs text-slate-500 truncate max-w-md" title={activeTemplate.subject}>
                Subject: <strong className="text-[#0A1628]">{activeTemplate.subject}</strong>
              </span>
            )}
          </div>

          {templateError ? (
            <div className="p-6 text-sm text-red-700">{templateError}</div>
          ) : activeTemplate ? (
            <iframe
              title={`Email preview: ${TEMPLATE_LABELS[activeTemplate.templateKey]}`}
              srcDoc={activeTemplate.html}
              sandbox=""
              className="w-full h-[420px] bg-slate-50 border-0"
            />
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              Loading branded email templates...
            </div>
          )}
        </div>
      </section>

      {/* Live Email Delivery Logs */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#0A1628]">
            Live Delivery Logs (Firestore <span className="font-mono text-xs">email_logs</span>)
          </h2>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start">
            {(['all', 'sent', 'failed', 'queued'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1 text-xs font-medium rounded capitalize ${
                  statusFilter === status
                    ? 'bg-[#0A1628] text-white'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="border border-slate-200 rounded-lg bg-white p-8 text-center text-sm text-slate-500">
            No email logs match this filter yet. Trigger a buyer intake, free grade drip, purchase receipt, or click Send Test Email above.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Template</th>
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Details / Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#0A1628]">
                      <div>{TEMPLATE_LABELS[log.templateKey] || log.templateKey}</div>
                      <div className="text-xs text-slate-500 font-normal truncate max-w-xs">
                        {log.subject}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{log.to}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {log.status === 'sent' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Sent
                        </span>
                      ) : log.status === 'failed' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Failed
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-[#1D3461]">Queued</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {log.errorMessage ? (
                        <span className="text-red-700 font-medium">{log.errorMessage}</span>
                      ) : (
                        <span className="text-slate-600">
                          {log.metadataSummary}
                          {log.providerMessageId ? ` · ID ${log.providerMessageId}` : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Enrolled Free-Grade Drip Sequences */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-[#0A1628]">
          Free Grade Follow-Up Sequences (Firestore <span className="font-mono text-xs">email_sequences</span>)
        </h2>
        {sequences.length === 0 ? (
          <div className="border border-slate-200 rounded-lg bg-white p-6 text-center text-sm text-slate-500">
            No prospects enrolled in the 3-step Free Grade follow-up drip yet.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Address &amp; Grade</th>
                  <th className="py-3 px-4">Day 0 / 2 / 5</th>
                  <th className="py-3 px-4">Sequence Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sequences.map((seq) => (
                  <tr key={seq.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-[#0A1628]">
                      {seq.recipientEmail}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <span className="font-medium text-[#0A1628]">{seq.address}</span>{' '}
                      <span className="font-mono text-xs text-slate-500">
                        ({seq.grade} · {seq.score})
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {seq.day0Status} / {seq.day2Status} / {seq.day5Status}
                    </td>
                    <td className="py-3 px-4 capitalize text-xs font-semibold text-slate-700">
                      {seq.status}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {seq.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleUnsubscribeSequence(seq)}
                          className="text-xs font-medium text-red-700 hover:underline"
                        >
                          Stop Sequence
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
