import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Building2,
  CalendarClock,
  CheckCircle2,
  Eye,
  Loader2,
  Mail,
  Play,
  RefreshCw,
  Save,
  Send,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_LEASE_REMINDER_CONFIG,
  buildLeaseReminderDedupKey,
  evaluateStoreLeaseReminders,
  normalizeEmailList,
  type LeaseReminderAutomationConfig,
  type LeaseReminderStoreInput,
} from '../../shared/leaseReminderAutomation';
import type { LocationRecord } from '../types/washbiz';
import { ADMIN_ALERT_EMAIL } from '../config/brand-constants';
import { useOtpAuth } from '../context/OtpAuthContext';
import { auth } from '../lib/firebase';
import { persistEmailLog, type EmailLogInput } from '../lib/funnel-and-email';
import { InstitutionalEmptyState } from './InstitutionalStates';

interface LeaseReminderDispatchItem {
  dedupKey: string;
  storeId: string;
  storeName: string;
  leaseExpirationDate: string;
  milestone: '90d' | '30d';
  recipientRole: 'landlord' | 'broker';
  recipientEmail: string;
  status: 'sent' | 'failed' | 'dry_run';
  providerMessageId: string;
  errorMessage: string;
  sentAtIso: string;
}

interface LeaseReminderSweepResponseSummary {
  ok: boolean;
  dryRun: boolean;
  ranAt: string;
  evaluatedStores: number;
  due90dStores: number;
  due30dStores: number;
  plannedDispatches: number;
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  skippedMissingLandlordEmail: number;
  dispatches: LeaseReminderDispatchItem[];
  logs?: EmailLogInput[];
}

interface LeaseReminderServerSnapshot {
  config: LeaseReminderAutomationConfig;
  syncedStoreCount: number;
  sentCount: number;
  sentKeys: string[];
  lastSweepAt: string | null;
}

export interface LeaseReminderAutomationPanelProps {
  locations: LocationRecord[];
  onOpenMyStores?: () => void;
  onDispatchesCompleted?: () => void;
}

export default function LeaseReminderAutomationPanel({
  locations,
  onOpenMyStores,
  onDispatchesCompleted,
}: LeaseReminderAutomationPanelProps) {
  const { otpUser, getUnifiedAuthToken } = useOtpAuth();
  const defaultBrokerEmail = otpUser?.email || auth.currentUser?.email || ADMIN_ALERT_EMAIL;

  const [config, setConfig] = useState<LeaseReminderAutomationConfig>({
    ...DEFAULT_LEASE_REMINDER_CONFIG,
    brokerEmails: normalizeEmailList([defaultBrokerEmail, ADMIN_ALERT_EMAIL]),
  });
  const [brokerEmailsInput, setBrokerEmailsInput] = useState<string>(
    normalizeEmailList([defaultBrokerEmail, ADMIN_ALERT_EMAIL]).join(', ')
  );
  const [landlordOverrides, setLandlordOverrides] = useState<Record<string, string>>({});
  const [sentKeys, setSentKeys] = useState<Set<string>>(() => new Set());
  const [lastSweepAt, setLastSweepAt] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [runningMode, setRunningMode] = useState<'idle' | 'dry_run' | 'live' | string>('idle');
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [lastSweepResult, setLastSweepResult] = useState<LeaseReminderSweepResponseSummary | null>(
    null
  );

  const storeInputs: LeaseReminderStoreInput[] = useMemo(
    () =>
      locations.map((loc) => ({
        id: loc.id,
        name: loc.name,
        address: loc.address,
        monthlyRent: loc.monthlyRent,
        leaseExpirationDate: loc.leaseExpirationDate,
        leaseNotes: loc.leaseNotes,
        landlordEmailOverride: landlordOverrides[loc.id]?.trim() || undefined,
      })),
    [locations, landlordOverrides]
  );

  const effectiveConfig: LeaseReminderAutomationConfig = useMemo(
    () => ({
      ...config,
      brokerEmails: normalizeEmailList(brokerEmailsInput),
      landlordEmailOverrides: landlordOverrides,
    }),
    [config, brokerEmailsInput, landlordOverrides]
  );

  const evaluations = useMemo(
    () => evaluateStoreLeaseReminders(storeInputs, effectiveConfig),
    [storeInputs, effectiveConfig]
  );

  const stats = useMemo(() => {
    let due30d = 0;
    let due90d = 0;
    let missingLandlord = 0;
    for (const ev of evaluations) {
      if (ev.activeMilestone === '30d') due30d += 1;
      if (ev.activeMilestone === '90d') due90d += 1;
      if (ev.activeMilestone && ev.landlordEmails.length === 0) missingLandlord += 1;
    }
    return {
      tracked: evaluations.length,
      due30d,
      due90d,
      missingLandlord,
    };
  }, [evaluations]);

  const loadServerState = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) return;
      const resp = await fetch('/api/email/lease-reminders/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        state?: LeaseReminderServerSnapshot;
      };
      if (data.ok && data.state) {
        setConfig(data.state.config);
        if (data.state.config.brokerEmails.length > 0) {
          setBrokerEmailsInput(data.state.config.brokerEmails.join(', '));
        }
        setLandlordOverrides(data.state.config.landlordEmailOverrides ?? {});
        setSentKeys(new Set(data.state.sentKeys ?? []));
        setLastSweepAt(data.state.lastSweepAt ?? null);
      }
    } catch {
      // Non-fatal on initial load
    } finally {
      setLoadingStatus(false);
    }
  }, [getUnifiedAuthToken]);

  useEffect(() => {
    void loadServerState();
  }, [loadServerState]);

  async function handleSaveAutomationConfig() {
    if (savingConfig) return;
    setSavingConfig(true);
    setStatusMessage(null);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) {
        setStatusMessage({
          tone: 'error',
          text: 'Sign in with Google or Team OTP to sync lease automation settings.',
        });
        return;
      }

      const resp = await fetch('/api/email/lease-reminders/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          config: effectiveConfig,
          stores: storeInputs,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        state?: LeaseReminderServerSnapshot;
      };
      if (!resp.ok || !data.ok) {
        setStatusMessage({
          tone: 'error',
          text: data.error || `Failed to save lease alert rules (HTTP ${resp.status}).`,
        });
        return;
      }
      if (data.state) {
        setConfig(data.state.config);
        setSentKeys(new Set(data.state.sentKeys ?? []));
      }
      setStatusMessage({
        tone: 'success',
        text: `Saved 90d/30d reminder policy and synced ${storeInputs.filter((s) => Boolean(s.leaseExpirationDate)).length} tracked lease schedule(s) to the automated background scheduler.`,
      });
    } catch {
      setStatusMessage({
        tone: 'error',
        text: 'Network error saving lease reminder automation rules.',
      });
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleRunSweep(options: {
    dryRun: boolean;
    singleStore?: LeaseReminderStoreInput;
    forceResend?: boolean;
  }) {
    const modeKey = options.singleStore
      ? `store:${options.singleStore.id}`
      : options.dryRun
        ? 'dry_run'
        : 'live';
    if (runningMode !== 'idle') return;
    setRunningMode(modeKey);
    setStatusMessage(null);
    setLastSweepResult(null);

    try {
      const token = await getUnifiedAuthToken();
      if (!token) {
        setStatusMessage({
          tone: 'error',
          text: 'Admin or verified OTP session required to run lease alerts.',
        });
        return;
      }

      const payloadStores = options.singleStore ? [options.singleStore] : storeInputs;
      const resp = await fetch('/api/email/lease-reminders/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          stores: payloadStores,
          config: effectiveConfig,
          dryRun: options.dryRun,
          forceResend: Boolean(options.forceResend),
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        summary?: LeaseReminderSweepResponseSummary;
        state?: LeaseReminderServerSnapshot;
      };

      if (data.state) {
        setSentKeys(new Set(data.state.sentKeys ?? []));
        setLastSweepAt(data.state.lastSweepAt ?? null);
      }

      if (data.summary) {
        setLastSweepResult(data.summary);

        // Mirror logs to Firestore email_logs if Firebase Admin session is active
        if (!options.dryRun && auth.currentUser && Array.isArray(data.summary.logs)) {
          for (const log of data.summary.logs) {
            await persistEmailLog(log);
          }
        }

        if (options.dryRun) {
          setStatusMessage({
            tone: 'info',
            text: `Dry-Run Preview: ${data.summary.plannedDispatches} reminder email(s) queued across ${
              data.summary.due30dStores + data.summary.due90dStores
            } due store(s) (${data.summary.skippedAlreadySent} already sent, ${
              data.summary.skippedMissingLandlordEmail
            } missing landlord email).`,
          });
        } else if (data.ok) {
          setStatusMessage({
            tone: 'success',
            text:
              data.summary.sent > 0
                ? `Dispatched ${data.summary.sent} automated lease reminder email(s) to landlords & brokers.`
                : `Check complete — 0 new alerts needed (${data.summary.skippedAlreadySent} already sent).`,
          });
          onDispatchesCompleted?.();
        } else {
          setStatusMessage({
            tone: 'error',
            text:
              data.error ||
              `${data.summary.failed} reminder email(s) failed via Resend — inspect email_logs below.`,
          });
        }
      } else {
        setStatusMessage({
          tone: 'error',
          text: data.error || `Lease reminder sweep failed (HTTP ${resp.status}).`,
        });
      }
    } catch {
      setStatusMessage({
        tone: 'error',
        text: 'Could not reach POST /api/email/lease-reminders/run.',
      });
    } finally {
      setRunningMode('idle');
    }
  }

  return (
    <section
      data-testid="lease-reminder-automation-panel"
      aria-label="Automated 90-day and 30-day lease expiration reminders"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      {/* Header Strip */}
      <div className="px-5 py-4 bg-[#0A1628] text-white border-b-2 border-[#C8A661] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono text-[#E5C989] flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Automated Lease Protection · 90-Day &amp; 30-Day Cadence</span>
          </div>
          <h2 className="text-base font-bold text-white mt-0.5 flex items-center gap-2">
            <BellRing className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
            <span>Landlord &amp; Broker Lease Expiration Alerts</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="lease-reminder-toggle-enabled"
            aria-pressed={config.enabled}
            onClick={() => setConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
            className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              config.enabled
                ? 'bg-[#1B7A78] text-white hover:bg-[#156462]'
                : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
            }`}
          >
            {config.enabled ? 'Automation: Active' : 'Automation: Paused'}
          </button>
          <button
            type="button"
            onClick={() => void loadServerState()}
            disabled={loadingStatus}
            aria-label="Refresh lease reminder status"
            className="p-2 rounded-md border border-slate-700 bg-slate-900/60 hover:bg-slate-800 text-slate-200 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Rule Toggles + Broker Recipient Configuration */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 space-y-3">
            <div className="text-xs font-semibold text-[#0A1628]">
              Trigger Windows &amp; Recipients
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700">
              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-slate-300">
                <input
                  type="checkbox"
                  data-testid="lease-reminder-check-90d"
                  checked={config.enable90DayAlerts}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, enable90DayAlerts: e.target.checked }))
                  }
                  className="mt-0.5 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span>
                  <span className="font-semibold text-[#0A1628] block">
                    90-Day Early Notice
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Fires 31–90 days prior to expiration
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-slate-300">
                <input
                  type="checkbox"
                  data-testid="lease-reminder-check-30d"
                  checked={config.enable30DayAlerts}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, enable30DayAlerts: e.target.checked }))
                  }
                  className="mt-0.5 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span>
                  <span className="font-semibold text-red-800 block">
                    30-Day Urgent Escalation
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Fires ≤30 days prior to expiration
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-slate-300">
                <input
                  type="checkbox"
                  data-testid="lease-reminder-check-landlords"
                  checked={config.notifyLandlords}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, notifyLandlords: e.target.checked }))
                  }
                  className="mt-0.5 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span>
                  <span className="font-semibold text-[#0A1628] block">
                    Email Landlords
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Auto-parsed from lease notes (private notes excluded)
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-slate-300">
                <input
                  type="checkbox"
                  data-testid="lease-reminder-check-brokers"
                  checked={config.notifyBrokers}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, notifyBrokers: e.target.checked }))
                  }
                  className="mt-0.5 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                />
                <span>
                  <span className="font-semibold text-[#0A1628] block">
                    Email Brokers / Operators
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Includes monthly rent, SBA checklist &amp; escalation notes
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <div>
              <label
                htmlFor="lease-reminder-broker-emails"
                className="block text-xs font-semibold text-[#0A1628] mb-1"
              >
                Broker / Portfolio Alert Recipients (comma-separated)
              </label>
              <input
                id="lease-reminder-broker-emails"
                data-testid="lease-reminder-broker-emails-input"
                type="text"
                value={brokerEmailsInput}
                onChange={(e) => setBrokerEmailsInput(e.target.value)}
                placeholder="nick@washbizhub.com, broker@grandstageexits.com"
                className="w-full min-h-[40px] px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Active scheduler checks synced leases every 30 minutes and deduplicates each 90d/30d milestone automatically.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                data-testid="lease-reminder-save-btn"
                onClick={() => void handleSaveAutomationConfig()}
                disabled={savingConfig}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {savingConfig ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                )}
                <span>{savingConfig ? 'Saving...' : 'Save & Sync Rules'}</span>
              </button>

              <button
                type="button"
                data-testid="lease-reminder-dry-run-btn"
                onClick={() => void handleRunSweep({ dryRun: true })}
                disabled={runningMode !== 'idle' || evaluations.length === 0}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-[#1B7A78]/40 bg-[#1B7A78]/8 hover:bg-[#1B7A78]/15 disabled:opacity-50 text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {runningMode === 'dry_run' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                )}
                <span>Preview Due Alerts</span>
              </button>

              <button
                type="button"
                data-testid="lease-reminder-run-live-btn"
                onClick={() => void handleRunSweep({ dryRun: false })}
                disabled={runningMode !== 'idle' || evaluations.length === 0}
                className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {runningMode === 'live' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C8A661]" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                )}
                <span>{runningMode === 'live' ? 'Dispatching...' : 'Run Lease Alert Check'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Clean Unboxed Metadata Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span>
              <strong className="text-[#0A1628]">{stats.tracked}</strong> tracked leases
            </span>
            <span aria-hidden="true">&middot;</span>
            <span className={stats.due30d > 0 ? 'text-red-700 font-semibold' : ''}>
              {stats.due30d} due 30d urgent
            </span>
            <span aria-hidden="true">&middot;</span>
            <span className={stats.due90d > 0 ? 'text-amber-800 font-semibold' : ''}>
              {stats.due90d} due 90d notice
            </span>
            <span aria-hidden="true">&middot;</span>
            <span>{sentKeys.size} sent milestones</span>
            {stats.missingLandlord > 0 && (
              <>
                <span aria-hidden="true">&middot;</span>
                <span className="text-amber-800">
                  {stats.missingLandlord} due store missing landlord email
                </span>
              </>
            )}
          </div>
          {lastSweepAt && (
            <span className="text-[11px] font-mono text-slate-500">
              Last sweep: {new Date(lastSweepAt).toLocaleString()}
            </span>
          )}
        </div>

        {/* Status / Dry-Run Output Banner */}
        {statusMessage && (
          <div
            role="status"
            data-testid="lease-reminder-status-banner"
            className={`p-3.5 rounded-md border text-xs space-y-2 ${
              statusMessage.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : statusMessage.tone === 'info'
                  ? 'bg-slate-50 border-slate-300 text-[#0A1628]'
                  : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="font-semibold flex items-center gap-1.5">
              {statusMessage.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              ) : statusMessage.tone === 'error' ? (
                <XCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
              ) : (
                <Mail className="w-4 h-4 text-[#1B7A78] shrink-0" aria-hidden="true" />
              )}
              <span>{statusMessage.text}</span>
            </div>

            {lastSweepResult && lastSweepResult.dispatches.length > 0 && (
              <div className="pt-2 border-t border-slate-200/80 space-y-1">
                {lastSweepResult.dispatches.slice(0, 8).map((item) => (
                  <div
                    key={`${item.dedupKey}-${item.status}`}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
                  >
                    <span>
                      [{item.milestone.toUpperCase()} · {item.recipientRole.toUpperCase()}]{' '}
                      <strong>{item.storeName}</strong> &rarr; {item.recipientEmail}
                    </span>
                    <span
                      className={
                        item.status === 'sent'
                          ? 'text-emerald-700 font-semibold'
                          : item.status === 'dry_run'
                            ? 'text-[#1B7A78] font-semibold'
                            : 'text-red-700 font-semibold'
                      }
                    >
                      {item.status === 'dry_run'
                        ? 'Would Send'
                        : item.status === 'sent'
                          ? `Sent${item.providerMessageId ? ` (${item.providerMessageId})` : ''}`
                          : `Failed: ${item.errorMessage}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Store Lease Reminder Queue Table */}
        {evaluations.length === 0 ? (
          <InstitutionalEmptyState
            schematic="storefront"
            compact
            layout="horizontal"
            eyebrow="Portfolio Lease Automation"
            title="No store lease expiration dates tracked yet"
            description="Add a lease expiration date (and landlord email inside lease notes) on any store in My Stores to automatically trigger 90-day and 30-day alerts to landlords and brokers."
            primaryAction={
              onOpenMyStores
                ? {
                    label: 'Open My Stores',
                    onClick: onOpenMyStores,
                  }
                : undefined
            }
          />
        ) : (
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-3.5">Store &amp; Expiration</th>
                  <th className="py-2.5 px-3.5">90d / 30d Triggers</th>
                  <th className="py-2.5 px-3.5">Landlord Email</th>
                  <th className="py-2.5 px-3.5">Alert State</th>
                  <th className="py-2.5 px-3.5 text-right">Manual Trigger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {evaluations.map((ev) => {
                  const is30 = ev.activeMilestone === '30d';
                  const is90 = ev.activeMilestone === '90d';
                  const activeKeyCount =
                    ev.activeMilestone
                      ? [
                          ...ev.landlordEmails.map((e) =>
                            buildLeaseReminderDedupKey({
                              storeId: ev.store.id,
                              leaseExpirationDate: ev.leaseExpirationDate,
                              milestone: ev.activeMilestone!,
                              recipientRole: 'landlord',
                              recipientEmail: e,
                            })
                          ),
                          ...ev.brokerEmails.map((e) =>
                            buildLeaseReminderDedupKey({
                              storeId: ev.store.id,
                              leaseExpirationDate: ev.leaseExpirationDate,
                              milestone: ev.activeMilestone!,
                              recipientRole: 'broker',
                              recipientEmail: e,
                            })
                          ),
                        ].filter((k) => sentKeys.has(k)).length
                      : 0;

                  const totalPlannedRecipients =
                    (config.notifyLandlords ? ev.landlordEmails.length : 0) +
                    (config.notifyBrokers ? ev.brokerEmails.length : 0);
                  const allSent =
                    Boolean(ev.activeMilestone) &&
                    totalPlannedRecipients > 0 &&
                    activeKeyCount >= totalPlannedRecipients;

                  const isRowRunning = runningMode === `store:${ev.store.id}`;

                  return (
                    <tr key={ev.store.id} className="hover:bg-slate-50/70 align-middle">
                      <td className="py-2.5 px-3.5">
                        <div className="font-semibold text-[#0A1628] flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                          <span>{ev.store.name}</span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                          Exp: <span className="text-[#0A1628] font-medium">{ev.leaseExpirationDate}</span>
                          {' · '}
                          <span
                            className={
                              ev.daysRemaining <= 30
                                ? 'text-red-700 font-semibold'
                                : ev.daysRemaining <= 90
                                  ? 'text-amber-800 font-semibold'
                                  : 'text-slate-600'
                            }
                          >
                            {ev.daysRemaining < 0
                              ? `${Math.abs(ev.daysRemaining)}d overdue`
                              : ev.daysRemaining === 0
                                ? 'Expires today'
                                : `${ev.daysRemaining}d left`}
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3.5 font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                        <div>
                          90d: <span className="text-[#0A1628]">{ev.milestone90dDate}</span>
                        </div>
                        <div>
                          30d: <span className="text-red-700">{ev.milestone30dDate}</span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3.5 min-w-[210px]">
                        <input
                          type="email"
                          aria-label={`Landlord email for ${ev.store.name}`}
                          value={
                            landlordOverrides[ev.store.id] !== undefined
                              ? landlordOverrides[ev.store.id]
                              : ev.landlordEmails.join(', ')
                          }
                          onChange={(e) =>
                            setLandlordOverrides((prev) => ({
                              ...prev,
                              [ev.store.id]: e.target.value,
                            }))
                          }
                          placeholder="landlord@plaza.com"
                          className="w-full h-8 px-2.5 rounded border border-slate-200 bg-white text-xs font-mono text-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                        />
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {ev.detectedLandlordEmailSource === 'notes'
                            ? 'Auto-detected from store lease notes'
                            : ev.detectedLandlordEmailSource === 'override'
                              ? 'Custom landlord recipient'
                              : 'Add landlord email to include in alerts'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        {is30 ? (
                          <div className="flex items-center gap-1.5 font-semibold text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {allSent ? '30d Alert Sent' : '30-Day Urgent Due'}
                            </span>
                          </div>
                        ) : is90 ? (
                          <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                            <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {allSent ? '90d Alert Sent' : '90-Day Notice Due'}
                            </span>
                          </div>
                        ) : ev.daysRemaining < -30 ? (
                          <span className="text-red-700 font-semibold">Expired (&gt;30d ago)</span>
                        ) : (
                          <span className="text-slate-500">Scheduled (&gt;90d)</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                        {ev.activeMilestone ? (
                          <button
                            type="button"
                            data-testid={`lease-reminder-send-store-${ev.store.id}`}
                            disabled={runningMode !== 'idle'}
                            onClick={() =>
                              void handleRunSweep({
                                dryRun: false,
                                singleStore: ev.store,
                                forceResend: allSent,
                              })
                            }
                            className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                              is30
                                ? 'bg-red-700 hover:bg-red-800 text-white'
                                : 'bg-[#0A1628] hover:bg-[#1D3461] text-white'
                            }`}
                          >
                            {isRowRunning ? (
                              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Send className="w-3 h-3 text-[#E5C989]" aria-hidden="true" />
                            )}
                            <span>{allSent ? 'Resend Alert' : `Send ${ev.activeMilestone} Alert`}</span>
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono text-slate-400">
                            Auto on {ev.milestone90dDate}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
