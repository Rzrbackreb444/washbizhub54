import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { auth } from '../lib/firebase';

interface IntegrationHealthItem {
  key: string;
  label: string;
  configured: boolean;
  scope: string;
  group?: 'core' | 'dossier';
  optional?: boolean;
  purpose: string;
}

interface SystemHealthResponse {
  checkedAt: string;
  checkedBy: string;
  integrations: IntegrationHealthItem[];
}

export default function SystemHealthCard() {
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setError('Admin authentication token unavailable.');
        return;
      }
      const resp = await fetch('/api/admin/system-health', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        setError(body.error || `Health check failed (HTTP ${resp.status}).`);
        return;
      }
      const data = (await resp.json()) as SystemHealthResponse;
      setHealth(data);
    } catch {
      setError('Could not reach /api/admin/system-health.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const configuredCount = health
    ? health.integrations.filter((i) => i.configured).length
    : 0;
  const totalCount = health ? health.integrations.length : 14;

  const coreIntegrations = health
    ? health.integrations.filter((i) => i.group !== 'dossier')
    : [];
  const dossierIntegrations = health
    ? health.integrations.filter((i) => i.group === 'dossier')
    : [];

  return (
    <section
      aria-labelledby="system-health-heading"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck
            className="w-5 h-5 text-[#2BB5B2] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <h2
              id="system-health-heading"
              className="text-sm font-bold text-[#0A1628]"
            >
              System Health &amp; Integrations
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Server-side readiness for Resend, Stripe, Google Maps, Gemini AI, and Live Deal Dossier recon providers. Secret values are never exposed.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {health && (
            <span className="font-mono text-xs font-semibold tabular-nums text-[#1D3461]">
              {configuredCount} / {totalCount} Configured
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={loading}
            className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#0A1628] inline-flex items-center gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="p-5 text-xs text-red-700 bg-red-50">
          {error}
        </div>
      ) : loading && !health ? (
        <div className="p-5 text-xs text-slate-500">
          Checking server integration status...
        </div>
      ) : health ? (
        <div>
          <div className="px-5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Core Platform (Email, Billing &amp; Google Maps)
          </div>
          <div className="divide-y divide-slate-200">
            {coreIntegrations.map((item) => (
              <div
                key={item.key}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0A1628]">
                      {item.key}
                    </span>
                    <span className="text-xs font-medium text-slate-700">
                      {item.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{item.purpose}</p>
                </div>
                <div className="shrink-0 flex items-center gap-2">
                  {item.configured ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Configured
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      Missing
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {dossierIntegrations.length > 0 && (
            <>
              <div className="px-5 py-2 bg-slate-50 border-y border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Live Deal Dossier &amp; AI Deal Strategist Providers
              </div>
              <div className="divide-y divide-slate-200">
                {dossierIntegrations.map((item) => (
                  <div
                    key={item.key}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#0A1628]">
                          {item.key}
                        </span>
                        <span className="text-xs font-medium text-slate-700">
                          {item.label}
                        </span>
                        {item.optional && (
                          <span className="text-[11px] font-medium text-slate-500">
                            (Optional)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{item.purpose}</p>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      {item.configured ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          Configured
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                          {item.optional ? 'Not Configured (Optional)' : 'Missing'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="px-5 py-2.5 bg-slate-50/60 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span>
              Last verified: {new Date(health.checkedAt).toLocaleTimeString()}
            </span>
            <span className="font-mono">Admin: {health.checkedBy}</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
