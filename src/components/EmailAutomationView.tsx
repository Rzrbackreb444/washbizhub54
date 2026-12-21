import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Eye,
  KeyRound,
  Loader2,
  Mail,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Users,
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
import { useOtpAuth } from '../context/OtpAuthContext';
import type { LocationRecord } from '../types/washbiz';
import SystemHealthCard from './SystemHealthCard';
import LeaseReminderAutomationPanel from './LeaseReminderAutomationPanel';
import { InstitutionalEmptyState } from './InstitutionalStates';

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

interface DripQueueSequenceRecord {
  id: string;
  recipientEmail: string;
  address: string;
  grade: string;
  score: number;
  step: number;
  lastSentStep: number;
  nextSendAt: string;
  unsubscribed: boolean;
  status: 'active' | 'unsubscribed' | 'completed';
  createdAt: string;
}

interface DripCheckSummary {
  ok: boolean;
  checked: number;
  due: number;
  sent: number;
  failed: number;
  skippedUnsubscribed: number;
  skippedNotDue: number;
  skippedCompleted: number;
  error?: string;
}

interface SampleTemplate {
  templateKey: EmailLogInput['templateKey'];
  subject: string;
  html: string;
  text: string;
}

interface TeamAccountRecord {
  email: string;
  name: string;
  role: 'master' | 'verified_user';
  verified: boolean;
  protected: boolean;
  active: boolean;
  canSendToAnyone: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

interface OutboundSentItem {
  id: string;
  createdAt: string;
  sentByEmail: string;
  sentByRole: string;
  templateKey: string;
  to: string;
  cc?: string[];
  subject: string;
  status: 'sent' | 'failed' | 'queued';
  providerMessageId: string;
  errorMessage: string;
}

const TEMPLATE_LABELS: Record<EmailLogInput['templateKey'], string> = {
  buyer_intake_autoresponder: 'Buyer Confirmation Auto-Responder (1-Day SLA)',
  buyer_intake_admin_alert: 'Buyer Lead Admin Alert (to + CC)',
  seller_intake_autoresponder: 'Seller Confidential Confirmation (1-Day SLA)',
  seller_intake_admin_alert: 'Seller Lead Admin Alert (to + CC)',
  free_grade_day0: 'Drip #1 (Day 0): Welcome + CLEANBI™ Summary',
  free_grade_day2: 'Drip #2 (Day 2): 3 Numbers SBA Lenders Check First',
  free_grade_day4: 'Drip #3 (Day 4): Spot an Inflated P&L in 60s',
  free_grade_day5: 'Drip #3 (Legacy Day 5 Alias)',
  free_grade_day7: 'Drip #4 (Day 7): Looking to Buy or Sell?',
  purchase_receipt: 'Stripe Post-Purchase Receipt',
  payment_failed_dunning: 'Stripe Payment Failed Dunning Notice',
  funding_inquiry_admin_alert: 'Funding & Equipment Hub Admin Alert',
  broker_deal_review_alert: 'Pre-LOI Broker Deal Review Alert',
  abandoned_cart_recovery: 'Abandoned Cart Win-Back Offer',
  cleanbi_activity_admin_alert: 'Real-Time CLEANBI™ & Checkout Alert',
  grand_stage_exits_broker_inquiry: 'Grand Stage Exits Broker Inquiry',
  grand_stage_exits_seller_receipt: 'Grand Stage Exits Seller Receipt',
  team_otp_login: 'Grand Stage Exits 6-Digit OTP Code',
  bov_client_report: 'Client BOV Valuation Report (Any Recipient)',
  custom_broker_outreach: 'Custom Branded Outreach (Any Recipient)',
  lease_expiration_90d_alert: 'Lease Expiration Alert (90-Day Renewal Window)',
  lease_expiration_30d_alert: 'Lease Expiration Alert (30-Day Urgent Deadline)',
};

const SELECTABLE_TEMPLATE_KEYS: EmailLogInput['templateKey'][] = [
  'lease_expiration_90d_alert',
  'lease_expiration_30d_alert',
  'buyer_intake_admin_alert',
  'buyer_intake_autoresponder',
  'seller_intake_admin_alert',
  'seller_intake_autoresponder',
  'free_grade_day0',
  'free_grade_day2',
  'free_grade_day4',
  'free_grade_day7',
  'purchase_receipt',
  'payment_failed_dunning',
  'abandoned_cart_recovery',
  'cleanbi_activity_admin_alert',
];

export interface EmailAutomationViewProps {
  locations?: LocationRecord[];
  onOpenMyStores?: () => void;
}

export default function EmailAutomationView({
  locations: propLocations,
  onOpenMyStores,
}: EmailAutomationViewProps = {}) {
  const { otpUser, getUnifiedAuthToken } = useOtpAuth();
  const [fetchedLocations, setFetchedLocations] = useState<LocationRecord[]>([]);
  const effectiveLocations = propLocations ?? fetchedLocations;
  const [logs, setLogs] = useState<EmailLogRecord[]>([]);
  const [sequences, setSequences] = useState<EmailSequenceRecord[]>([]);
  const [dripSequences, setDripSequences] = useState<DripQueueSequenceRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'failed' | 'queued'>('all');

  const [templates, setTemplates] = useState<SampleTemplate[]>([]);
  const [resendConfigured, setResendConfigured] = useState<boolean | null>(null);
  const [fromEmail, setFromEmail] = useState<string>('');
  const [selectedTemplateKey, setSelectedTemplateKey] =
    useState<EmailLogInput['templateKey']>('buyer_intake_admin_alert');
  const [templateError, setTemplateError] = useState<string | null>(null);

  const [testRecipient, setTestRecipient] = useState<string>(ADMIN_ALERT_EMAIL);
  const [testSending, setTestSending] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    status: 'sent' | 'failed';
    message: string;
  } | null>(null);

  // Send Custom Branded Email to ANY Recipient(s)
  const [customTo, setCustomTo] = useState('');
  const [customCc, setCustomCc] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [customCtaLabel, setCustomCtaLabel] = useState('');
  const [customCtaUrl, setCustomCtaUrl] = useState('');
  const [customBrand, setCustomBrand] = useState<'grand_stage_exits' | 'washbizhub'>(
    'grand_stage_exits'
  );
  const [customCcSelf, setCustomCcSelf] = useState(true);
  const [customSending, setCustomSending] = useState(false);
  const [customFeedback, setCustomFeedback] = useState<{
    status: 'sent' | 'failed';
    message: string;
  } | null>(null);

  // Server-recorded outbound email history (works for OTP + Firebase sessions)
  const [outboundHistory, setOutboundHistory] = useState<OutboundSentItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Grand Stage Exits Team & OTP Accounts
  const [teamAccounts, setTeamAccounts] = useState<TeamAccountRecord[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [teamMutating, setTeamMutating] = useState(false);
  const [teamNotice, setTeamNotice] = useState<string | null>(null);

  const [runningDripCheck, setRunningDripCheck] = useState(false);
  const [dripCheckSummary, setDripCheckSummary] = useState<DripCheckSummary | null>(null);

  const activeSenderEmail = otpUser?.email ?? auth.currentUser?.email ?? '';
  const isMasterOperator =
    otpUser?.role === 'master' ||
    Boolean(
      auth.currentUser?.emailVerified &&
        ['n.kremers@grandstageexits.com', 'nick@washbizhub.com', 'thelaundromatfb@gmail.com', 'rzrbackreb444@gmail.com'].includes(
          (auth.currentUser.email ?? '').toLowerCase()
        )
    );

  const loadOutboundHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) return;
      const resp = await fetch('/api/email/sent-history', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json().catch(() => ({}))) as { history?: OutboundSentItem[] };
      if (Array.isArray(data.history)) {
        setOutboundHistory(data.history);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingHistory(false);
    }
  }, [getUnifiedAuthToken]);

  const loadTeamAccounts = useCallback(async () => {
    setTeamLoading(true);
    setTeamError(null);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) return;
      const resp = await fetch('/api/auth/team', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        setTeamError(body.error || `Unable to load team accounts (HTTP ${resp.status}).`);
        return;
      }
      const data = (await resp.json()) as { accounts?: TeamAccountRecord[] };
      setTeamAccounts(Array.isArray(data.accounts) ? data.accounts : []);
    } catch {
      setTeamError('Could not load Grand Stage Exits team accounts.');
    } finally {
      setTeamLoading(false);
    }
  }, [getUnifiedAuthToken]);

  // Live Firestore subscriptions for email_logs & email_sequences (guarded for Firebase Auth)
  useEffect(() => {
    if (!auth.currentUser) {
      return;
    }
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

    const dripQuery = query(
      collection(db, 'drip_sequences'),
      where('workspaceScope', '==', WORKSPACE_SCOPE)
    );

    const unsubDrip = onSnapshot(
      dripQuery,
      (snap) => {
        const list: DripQueueSequenceRecord[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              recipientEmail: String(data.recipientEmail ?? ''),
              address: String(data.address ?? ''),
              grade: String(data.grade ?? ''),
              score: Number(data.score ?? 0),
              step: Number(data.step ?? 1),
              lastSentStep: Number(data.lastSentStep ?? 0),
              nextSendAt: String(data.nextSendAt ?? ''),
              unsubscribed: Boolean(data.unsubscribed),
              status: (data.status as DripQueueSequenceRecord['status']) ?? 'active',
              createdAt: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setDripSequences(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'drip_sequences');
      }
    );

    const unsubLocations = propLocations
      ? () => {}
      : onSnapshot(
          query(collection(db, 'locations'), where('workspaceScope', '==', WORKSPACE_SCOPE)),
          (snap) => {
            const list: LocationRecord[] = snap.docs.map((d) => {
              const data = d.data() as Record<string, unknown>;
              return {
                id: d.id,
                name: String(data.name ?? ''),
                address: String(data.address ?? ''),
                status: (data.status as LocationRecord['status']) ?? 'active',
                monthlyRent: Number(data.monthlyRent ?? 0),
                leaseExpirationDate:
                  typeof data.leaseExpirationDate === 'string' && data.leaseExpirationDate
                    ? data.leaseExpirationDate
                    : undefined,
                leaseNotes:
                  typeof data.leaseNotes === 'string' && data.leaseNotes
                    ? data.leaseNotes
                    : undefined,
                createdAt: timestampToIso(data.createdAt),
              };
            });
            setFetchedLocations(list);
          },
          () => {
            // Non-fatal fallback
          }
        );

    return () => {
      unsubLogs();
      unsubSeq();
      unsubDrip();
      unsubLocations();
    };
  }, [propLocations]);

  // Load branded templates, outbound history & team accounts via unified Bearer token
  useEffect(() => {
    let cancelled = false;
    async function loadTemplates() {
      try {
        const token = await getUnifiedAuthToken();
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
    void loadOutboundHistory();
    void loadTeamAccounts();
    return () => {
      cancelled = true;
    };
  }, [getUnifiedAuthToken, loadOutboundHistory, loadTeamAccounts]);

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

  async function handleSendCustomEmail(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (customSending) return;
    setCustomFeedback(null);

    const toList = Array.from(
      new Set(
        customTo
          .split(/[,;\n]+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      )
    );
    const ccList = Array.from(
      new Set(
        customCc
          .split(/[,;\n]+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      )
    );

    if (toList.length === 0) {
      setCustomFeedback({ status: 'failed', message: 'Enter at least one destination email address.' });
      return;
    }

    setCustomSending(true);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) {
        setCustomFeedback({ status: 'failed', message: 'Sign in with Email OTP or Google to send.' });
        return;
      }

      const resp = await fetch('/api/email/send-custom', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: toList,
          cc: ccList,
          subject: customSubject.trim(),
          message: customBody.trim(),
          ctaLabel: customCtaLabel.trim() || undefined,
          ctaUrl: customCtaUrl.trim() || undefined,
          senderBrand: customBrand,
          ccSelf: customCcSelf,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        log?: { to?: string; providerMessageId?: string };
      };
      if (!resp.ok || !data.ok) {
        setCustomFeedback({
          status: 'failed',
          message: data.error || `Failed to dispatch email (HTTP ${resp.status}).`,
        });
        return;
      }
      setCustomFeedback({
        status: 'sent',
        message: `Delivered to ${data.log?.to || toList.join(', ')}${
          data.log?.providerMessageId ? ` (Resend ID: ${data.log.providerMessageId})` : ''
        }.`,
      });
      setCustomSubject('');
      setCustomBody('');
      setCustomCtaLabel('');
      setCustomCtaUrl('');
      void loadOutboundHistory();
    } catch {
      setCustomFeedback({ status: 'failed', message: 'Network error reaching /api/email/send-custom.' });
    } finally {
      setCustomSending(false);
    }
  }

  async function handleAddTeamMember(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (teamMutating) return;
    setTeamError(null);
    setTeamNotice(null);
    const email = newMemberEmail.trim().toLowerCase();
    if (!email.includes('@')) {
      setTeamError('Enter a valid email address for the verified team user.');
      return;
    }

    setTeamMutating(true);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) {
        setTeamError('Master session token unavailable.');
        return;
      }
      const resp = await fetch('/api/auth/team', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email,
          name: newMemberName.trim() || email.split('@')[0],
          role: 'verified_user',
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        accounts?: TeamAccountRecord[];
      };
      if (!resp.ok || !data.ok) {
        setTeamError(data.error || `Could not add team account (HTTP ${resp.status}).`);
        return;
      }
      if (Array.isArray(data.accounts)) {
        setTeamAccounts(data.accounts);
      } else {
        await loadTeamAccounts();
      }
      setNewMemberEmail('');
      setNewMemberName('');
      setTeamNotice(`Added ${email} as a verified OTP user with outbound send access.`);
    } catch {
      setTeamError('Network error updating team accounts.');
    } finally {
      setTeamMutating(false);
    }
  }

  async function handleRevokeTeamMember(email: string) {
    if (teamMutating) return;
    setTeamError(null);
    setTeamNotice(null);
    setTeamMutating(true);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) {
        setTeamError('Master session token unavailable.');
        return;
      }
      const resp = await fetch(`/api/auth/team/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        accounts?: TeamAccountRecord[];
      };
      if (!resp.ok || !data.ok) {
        setTeamError(data.error || `Could not revoke ${email} (HTTP ${resp.status}).`);
        return;
      }
      if (Array.isArray(data.accounts)) {
        setTeamAccounts(data.accounts);
      } else {
        await loadTeamAccounts();
      }
      setTeamNotice(`Revoked OTP & outbound send access for ${email}.`);
    } catch {
      setTeamError('Network error revoking team account.');
    } finally {
      setTeamMutating(false);
    }
  }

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
      const token = await getUnifiedAuthToken();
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
        if (auth.currentUser) {
          await persistEmailLog(data.log);
        }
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

  async function handleUnsubscribeDripSequence(seq: DripQueueSequenceRecord) {
    try {
      await updateDoc(doc(db, 'drip_sequences', seq.id), {
        unsubscribed: true,
        status: 'unsubscribed',
        nextSendAt: '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `drip_sequences/${seq.id}`);
    }
  }

  async function handleRunDripCheck() {
    if (runningDripCheck) return;
    setRunningDripCheck(true);
    setDripCheckSummary(null);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) {
        setDripCheckSummary({
          ok: false,
          checked: 0,
          due: 0,
          sent: 0,
          failed: 0,
          skippedUnsubscribed: 0,
          skippedNotDue: 0,
          skippedCompleted: 0,
          error: 'Admin session token unavailable.',
        });
        return;
      }

      const resp = await fetch('/api/emails/process-drip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dryRun: false }),
      });
      const data = (await resp.json().catch(() => ({}))) as Partial<DripCheckSummary> & {
        error?: string;
        resendConfigured?: boolean;
      };
      if (typeof data.resendConfigured === 'boolean') {
        setResendConfigured(data.resendConfigured);
      }
      setDripCheckSummary({
        ok: Boolean(resp.ok && data.ok),
        checked: Number(data.checked ?? 0),
        due: Number(data.due ?? 0),
        sent: Number(data.sent ?? 0),
        failed: Number(data.failed ?? 0),
        skippedUnsubscribed: Number(data.skippedUnsubscribed ?? 0),
        skippedNotDue: Number(data.skippedNotDue ?? 0),
        skippedCompleted: Number(data.skippedCompleted ?? 0),
        error:
          data.error ||
          (!resp.ok && Number(data.failed ?? 0) > 0
            ? `${data.failed} due drip email(s) failed via Resend — check RESEND_API_KEY and email_logs.`
            : undefined),
      });
    } catch {
      setDripCheckSummary({
        ok: false,
        checked: 0,
        due: 0,
        sent: 0,
        failed: 0,
        skippedUnsubscribed: 0,
        skippedNotDue: 0,
        skippedCompleted: 0,
        error: 'Could not reach POST /api/emails/process-drip.',
      });
    } finally {
      setRunningDripCheck(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
            Grand Stage Exits · Outbound Email &amp; Team OTP Desk
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Send branded emails or BOV summaries to any external recipient, manage OTP-verified team accounts, and inspect Resend delivery logs.
          </p>
        </div>
        {fromEmail && (
          <div className="text-xs font-mono text-slate-500">
            Sender: <span className="text-[#0A1628] font-medium">{fromEmail}</span>
          </div>
        )}
      </div>

      {/* Automated 90-Day & 30-Day Lease Expiration Alerts to Landlords & Brokers */}
      <LeaseReminderAutomationPanel
        locations={effectiveLocations}
        onOpenMyStores={onOpenMyStores}
        onDispatchesCompleted={() => void loadOutboundHistory()}
      />

      {/* Send Branded Email to ANY Recipient(s) + Grand Stage Exits Team & OTP Manager */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Send Branded Email to Anyone */}
        <div
          data-testid="email-send-anyone-panel"
          className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs"
        >
          <div className="px-5 py-4 bg-[#0A1628] text-white border-b-2 border-[#C8A661] flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#C8A661]">
                Outbound Dispatch · Any External Recipient
              </div>
              <h2 className="text-base font-extrabold text-white mt-0.5 flex items-center gap-2">
                <Send className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>Send Branded Email to Anyone</span>
              </h2>
            </div>
            {activeSenderEmail && (
              <span className="text-[11px] font-mono text-slate-300">
                Reply-To: <strong className="text-white">{activeSenderEmail}</strong>
              </span>
            )}
          </div>

          <form onSubmit={(e) => void handleSendCustomEmail(e)} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-email-to"
                  className="block text-xs font-bold text-[#0A1628] mb-1"
                >
                  To Email Address(es) <span className="text-red-600">*</span>
                </label>
                <input
                  id="custom-email-to"
                  data-testid="custom-email-to-input"
                  type="text"
                  required
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  placeholder="seller@domain.com, buyer@capital.com"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Send to up to 10 recipients at once (comma-separated). Works with any external domain once your sending domain is verified in Resend.
                </p>
              </div>

              <div>
                <label
                  htmlFor="custom-email-cc"
                  className="block text-xs font-bold text-[#0A1628] mb-1"
                >
                  CC Emails (optional)
                </label>
                <input
                  id="custom-email-cc"
                  type="text"
                  value={customCc}
                  onChange={(e) => setCustomCc(e.target.value)}
                  placeholder="c.kipp@grandstageexits.com"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div>
                <span className="block text-xs font-bold text-[#0A1628] mb-1">Brand Header</span>
                <div className="inline-flex w-full rounded-md border border-slate-300 p-0.5 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setCustomBrand('grand_stage_exits')}
                    className={`flex-1 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer ${
                      customBrand === 'grand_stage_exits'
                        ? 'bg-[#0A1628] text-[#E5C989]'
                        : 'text-slate-600 hover:text-[#0A1628]'
                    }`}
                  >
                    Grand Stage Exits
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomBrand('washbizhub')}
                    className={`flex-1 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer ${
                      customBrand === 'washbizhub'
                        ? 'bg-[#0A1628] text-[#E5C989]'
                        : 'text-slate-600 hover:text-[#0A1628]'
                    }`}
                  >
                    WashBizHub
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-email-subject"
                  className="block text-xs font-bold text-[#0A1628] mb-1"
                >
                  Subject <span className="text-red-600">*</span>
                </label>
                <input
                  id="custom-email-subject"
                  data-testid="custom-email-subject-input"
                  type="text"
                  required
                  value={customSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  placeholder="Confidential Laundromat BOV & Pre-Listing Strategy"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-email-body"
                  className="block text-xs font-bold text-[#0A1628] mb-1"
                >
                  Message <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="custom-email-body"
                  data-testid="custom-email-body-input"
                  required
                  rows={4}
                  value={customBody}
                  onChange={(e) => setCustomBody(e.target.value)}
                  placeholder="Write your outreach or deal update. Blank lines automatically format into clean executive paragraphs."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-email-cta-label"
                  className="block text-xs font-bold text-[#0A1628] mb-1"
                >
                  Button Label (optional)
                </label>
                <input
                  id="custom-email-cta-label"
                  type="text"
                  value={customCtaLabel}
                  onChange={(e) => setCustomCtaLabel(e.target.value)}
                  placeholder="Open Interactive BOV"
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-email-cta-url"
                  className="block text-xs font-bold text-[#0A1628] mb-1"
                >
                  Button URL (https:// optional)
                </label>
                <input
                  id="custom-email-cta-url"
                  type="url"
                  value={customCtaUrl}
                  onChange={(e) => setCustomCtaUrl(e.target.value)}
                  placeholder="https://washbizhub.com/laundromat-valuation-calculator"
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={customCcSelf}
                  onChange={(e) => setCustomCcSelf(e.target.checked)}
                  className="rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span>CC copy to {activeSenderEmail || 'my inbox'}</span>
              </label>

              <button
                type="submit"
                disabled={customSending}
                data-testid="custom-email-submit-btn"
                className="min-h-[42px] px-5 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                {customSending ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#C8A661]" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                )}
                <span>{customSending ? 'Sending...' : 'Send Email Now'}</span>
              </button>
            </div>

            {customFeedback && (
              <div
                role="status"
                className={`p-3 rounded-md text-xs border leading-relaxed ${
                  customFeedback.status === 'sent'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {customFeedback.message}
              </div>
            )}
          </form>
        </div>

        {/* Right: Grand Stage Exits Master & Verified OTP Accounts */}
        <div
          data-testid="team-otp-accounts-panel"
          className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs"
        >
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#9E7C38] font-bold flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Email OTP Access Control</span>
              </div>
              <h2 className="text-base font-extrabold text-[#0A1628] mt-0.5 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
                <span>Grand Stage Exits Accounts</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void loadTeamAccounts()}
              disabled={teamLoading}
              className="p-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
              aria-label="Refresh team accounts"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${teamLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            {teamError && (
              <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-900">
                {teamError}
              </div>
            )}
            {teamNotice && (
              <div role="status" className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                {teamNotice}
              </div>
            )}

            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 overflow-hidden">
              {teamAccounts.map((acc) => (
                <div
                  key={acc.email}
                  className="px-3.5 py-3 bg-white flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-[#0A1628] truncate">
                        {acc.name}
                      </span>
                      {acc.role === 'master' ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0A1628] text-[#E5C989] text-[10px] font-mono font-bold uppercase">
                          <Crown className="w-2.5 h-2.5" aria-hidden="true" />
                          Master
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-mono font-bold uppercase">
                          <ShieldCheck className="w-2.5 h-2.5" aria-hidden="true" />
                          Verified OTP
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 truncate mt-0.5">
                      {acc.email}
                    </div>
                  </div>

                  {isMasterOperator && !acc.protected ? (
                    <button
                      type="button"
                      onClick={() => void handleRevokeTeamMember(acc.email)}
                      disabled={teamMutating}
                      className="p-1.5 rounded-md border border-slate-200 hover:border-red-300 text-slate-500 hover:text-red-700 transition-colors cursor-pointer shrink-0"
                      title={`Revoke ${acc.email}`}
                      aria-label={`Revoke ${acc.email}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="text-[10px] font-mono uppercase text-slate-400 shrink-0">
                      {acc.protected ? 'Protected' : 'Active'}
                    </span>
                  )}
                </div>
              ))}
              {teamAccounts.length === 0 && !teamLoading && (
                <div className="px-3.5 py-4 text-xs text-slate-500 text-center">
                  No team accounts loaded yet.
                </div>
              )}
            </div>

            {isMasterOperator ? (
              <form
                onSubmit={(e) => void handleAddTeamMember(e)}
                className="pt-3 border-t border-slate-200 space-y-2.5"
              >
                <div className="text-xs font-bold text-[#0A1628]">
                  Add Verified OTP User (Master Control)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Full Name"
                    className="h-9 px-3 rounded-md border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                  <input
                    type="email"
                    required
                    value={newMemberEmail}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    placeholder="advisor@grandstageexits.com"
                    className="h-9 px-3 rounded-md border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={teamMutating}
                  className="w-full min-h-[38px] px-3 py-2 rounded-md bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{teamMutating ? 'Saving...' : 'Authorize Verified OTP User'}</span>
                </button>
              </form>
            ) : (
              <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                Only Master account (<span className="font-mono">n.kremers@grandstageexits.com</span>) can add or revoke team OTP accounts.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Server-Recorded Outbound Dispatches (Visible to Master & Verified OTP Users) */}
      {outboundHistory.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0A1628]">
              Recent Outbound Dispatches (BOV &amp; Custom Emails)
            </h2>
            <button
              type="button"
              onClick={() => void loadOutboundHistory()}
              disabled={loadingHistory}
              className="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
          <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Sent At</th>
                  <th className="py-2.5 px-4">From / Sender</th>
                  <th className="py-2.5 px-4">To</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {outboundHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#0A1628]">{item.sentByEmail}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {item.to}
                      {item.cc && item.cc.length > 0 && (
                        <div className="text-[10px] text-slate-400">CC: {item.cc.join(', ')}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[#0A1628] font-medium max-w-xs truncate">
                      {item.subject}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {item.status === 'sent' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Sent
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700" title={item.errorMessage}>
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Failed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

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
                {SELECTABLE_TEMPLATE_KEYS.map((key) => (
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
          <InstitutionalEmptyState
            schematic="mail"
            compact
            eyebrow={statusFilter === 'all' ? 'Delivery Ledger' : `Filter: ${statusFilter}`}
            title={
              statusFilter === 'all'
                ? 'No email delivery logs recorded yet'
                : `No ${statusFilter} email logs yet`
            }
            description="Delivery events log here automatically whenever a buyer submits intake, unlocks Grades #2 & #3, completes a checkout receipt, or you send a test email above."
            primaryAction={
              statusFilter !== 'all'
                ? {
                    label: 'Show All Logs',
                    onClick: () => setStatusFilter('all'),
                  }
                : undefined
            }
          />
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

      {/* 4-Step CLEANBI Drip Queue + Manual Admin Run Drip Check */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0A1628]">
              4-Email CLEANBI&trade; Drip Queue (Firestore{' '}
              <span className="font-mono text-xs">drip_sequences</span>)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Day 0 Welcome &rarr; Day 2 SBA 3 Numbers &rarr; Day 4 Inflated P&amp;L &rarr; Day 7 Buy/Sell &amp; Pro
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRunDripCheck()}
            disabled={runningDripCheck}
            className="inline-flex items-center justify-center gap-2 min-h-[38px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-xs font-semibold shrink-0"
          >
            <Play className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
            <span>{runningDripCheck ? 'Running Drip Check...' : 'Run Drip Check'}</span>
          </button>
        </div>

        {dripCheckSummary && (
          <div
            role="status"
            className={`p-3.5 rounded-lg border text-xs ${
              dripCheckSummary.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="font-semibold">
              {dripCheckSummary.ok
                ? `Drip Check Complete — Checked ${dripCheckSummary.checked}, Due ${dripCheckSummary.due}, Sent ${dripCheckSummary.sent}`
                : dripCheckSummary.error ||
                  `Drip Check Completed with Errors — Sent ${dripCheckSummary.sent}, Failed ${dripCheckSummary.failed}`}
            </div>
            <div className="mt-1 font-mono text-[11px] opacity-85">
              Not Yet Due: {dripCheckSummary.skippedNotDue} &middot; Completed:{' '}
              {dripCheckSummary.skippedCompleted} &middot; Unsubscribed:{' '}
              {dripCheckSummary.skippedUnsubscribed}
            </div>
          </div>
        )}

        {dripSequences.length === 0 ? (
          <InstitutionalEmptyState
            schematic="mail"
            layout="horizontal"
            compact
            eyebrow="4-Step CLEANBI™ Drip Sequence"
            title="No prospects enrolled in the follow-up queue yet"
            description="When a visitor enters their email to unlock Grades #2 and #3 on the homepage, they are enrolled automatically into the Day 0 → Day 2 → Day 4 → Day 7 cadence."
            hints={[
              'Day 2 SBA 3-Numbers Checklist',
              'Day 4 Water-Bill P&L Audit',
              'One-click HMAC unsubscribe built in',
            ]}
          />
        ) : (
          <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Address &amp; Grade</th>
                  <th className="py-3 px-4">Step</th>
                  <th className="py-3 px-4">Next Send At</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {dripSequences.map((seq) => (
                  <tr key={seq.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-[#0A1628]">
                      {seq.recipientEmail}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <span className="font-medium text-[#0A1628]">{seq.address}</span>{' '}
                      <span className="font-mono text-xs text-slate-500">
                        ({seq.grade} &middot; {seq.score})
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#0A1628] whitespace-nowrap">
                      Step {seq.step} / 4
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {seq.nextSendAt && !seq.unsubscribed && seq.status === 'active'
                        ? new Date(seq.nextSendAt).toLocaleString()
                        : '—'}
                    </td>
                    <td className="py-3 px-4 capitalize text-xs font-semibold text-slate-700">
                      {seq.unsubscribed ? 'unsubscribed' : seq.status}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {seq.status === 'active' && !seq.unsubscribed && (
                        <button
                          type="button"
                          onClick={() => void handleUnsubscribeDripSequence(seq)}
                          className="text-xs font-medium text-red-700 hover:underline"
                        >
                          Unsubscribe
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

      {/* Legacy Enrolled Free-Grade Drip Sequences (if any exist) */}
      {sequences.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-[#0A1628]">
            Legacy Free Grade Sequences (Firestore <span className="font-mono text-xs">email_sequences</span>)
          </h2>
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
                        ({seq.grade} &middot; {seq.score})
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
        </section>
      )}
    </div>
  );
}
