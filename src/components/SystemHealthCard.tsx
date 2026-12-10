import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Webhook,
} from 'lucide-react';
import { useOtpAuth } from '../context/OtpAuthContext';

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

interface StripeCatalogPackStatus {
  packId: 'pack_5' | 'pack_15';
  name: string;
  shortName: string;
  credits: number;
  unitAmountCents: number;
  priceDisplay: string;
  envPriceKey: 'STRIPE_PRICE_PACK_5' | 'STRIPE_PRICE_PACK_15';
  statementDescriptor: string;
  productId: string | null;
  priceId: string | null;
  priceSource: 'env_override' | 'stripe_catalog' | 'unconfigured';
  createdProduct: boolean;
  createdPrice: boolean;
}

interface StripeStatusResponse {
  ok: boolean;
  stripeConfigured: boolean;
  webhookSecretConfigured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  webhookEndpointUrl: string;
  canonicalWebhookEndpointUrl: string;
  recommendedWebhookEvents: string[];
  syncedAt: string | null;
  lastError: string | null;
  packs: StripeCatalogPackStatus[];
}

export default function SystemHealthCard() {
  const { getUnifiedAuthToken } = useOtpAuth();
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripeStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncingStripe, setSyncingStripe] = useState(false);
  const [stripeNotice, setStripeNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) {
        setError('Admin authentication token unavailable.');
        return;
      }
      const [healthResp, stripeResp] = await Promise.all([
        fetch('/api/admin/system-health', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/broker/stripe/status', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (!healthResp.ok) {
        const body = (await healthResp.json().catch(() => ({}))) as { error?: string };
        setError(body.error || `Health check failed (HTTP ${healthResp.status}).`);
        return;
      }
      const data = (await healthResp.json()) as SystemHealthResponse;
      setHealth(data);

      if (stripeResp.ok) {
        const stripeData = (await stripeResp.json()) as StripeStatusResponse;
        setStripeStatus(stripeData);
      }
    } catch {
      setError('Could not reach /api/admin/system-health.');
    } finally {
      setLoading(false);
    }
  }, [getUnifiedAuthToken]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  async function handleCopy(key: string, text: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleSyncStripeCatalog() {
    setStripeNotice(null);
    setSyncingStripe(true);
    try {
      const token = await getUnifiedAuthToken();
      if (!token) {
        setStripeNotice({ kind: 'err', text: 'Admin session expired. Sign in again.' });
        return;
      }
      const resp = await fetch('/api/broker/stripe/sync-products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const body = (await resp.json().catch(() => ({}))) as StripeStatusResponse & {
        error?: string;
      };
      if (!resp.ok || !body.ok) {
        setStripeNotice({
          kind: 'err',
          text: body.error || `Stripe catalog sync failed (HTTP ${resp.status}).`,
        });
        return;
      }
      setStripeStatus(body);
      setStripeNotice({
        kind: 'ok',
        text: `Synced ${body.packs.length} CLEANBI™ Credit Pack products & one-time prices in Stripe (${body.mode.toUpperCase()} mode).`,
      });
    } catch {
      setStripeNotice({
        kind: 'err',
        text: 'Network error communicating with /api/broker/stripe/sync-products.',
      });
    } finally {
      setSyncingStripe(false);
    }
  }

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
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
              System Health, Stripe Billing &amp; Integrations
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Server-side readiness for Stripe products &amp; webhooks, Resend, Google Maps, Gemini AI, and Deal Dossier providers. Secret values are never exposed.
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
            className="min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-medium text-[#0A1628] inline-flex items-center gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Stripe Credit Packs & Webhook Setup Panel (Mobile-First Responsive) */}
      {stripeStatus && (
        <div className="border-b border-slate-200 bg-[#F8FAFC] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#0A1628]">
                  Stripe Credit Packs &amp; Webhook Setup
                </h3>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase ${
                    stripeStatus.mode === 'live'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : stripeStatus.mode === 'test'
                        ? 'bg-sky-100 text-sky-800 border border-sky-200'
                        : 'bg-amber-100 text-amber-900 border border-amber-200'
                  }`}
                >
                  {stripeStatus.mode === 'live'
                    ? 'Live Mode'
                    : stripeStatus.mode === 'test'
                      ? 'Test Mode'
                      : 'Needs STRIPE_SECRET_KEY'}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Auto-syncs persistent Stripe Products &amp; USD one-time Prices for the 5-Grade ($49) and 15-Grade ($119) CLEANBI™ packs and verifies signed webhooks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSyncStripeCatalog()}
              disabled={syncingStripe || !stripeStatus.stripeConfigured}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
            >
              {syncingStripe ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span>Syncing Products...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span>Create / Sync Products in Stripe</span>
                </>
              )}
            </button>
          </div>

          {stripeNotice && (
            <div
              role="status"
              className={`rounded-md border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                stripeNotice.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {stripeNotice.kind === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{stripeNotice.text}</span>
            </div>
          )}

          {/* Webhook Endpoint URL & Required Events */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                  <Webhook className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Stripe Webhook Endpoint URL</span>
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    stripeStatus.webhookSecretConfigured ? 'text-emerald-700' : 'text-amber-800'
                  }`}
                >
                  {stripeStatus.webhookSecretConfigured
                    ? 'Signing Secret Active'
                    : 'Add STRIPE_WEBHOOK_SECRET'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded px-2.5 py-2 text-[#0A1628] break-all">
                  {stripeStatus.webhookEndpointUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy('wh-url', stripeStatus.webhookEndpointUrl)}
                  className="min-h-[40px] sm:min-h-[34px] px-3 rounded border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1 shrink-0"
                >
                  {copiedKey === 'wh-url' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 break-all">
                Production domain URL: <span className="font-mono">{stripeStatus.canonicalWebhookEndpointUrl}</span>
              </p>
            </div>

            <div className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0A1628]">
                  Listen to These Stripe Webhook Events
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      'wh-events',
                      stripeStatus.recommendedWebhookEvents.join('\n')
                    )
                  }
                  className="min-h-[34px] px-2.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#0A1628] inline-flex items-center gap-1 shrink-0"
                >
                  {copiedKey === 'wh-events' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>Copy All</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {stripeStatus.recommendedWebhookEvents.map((evt) => (
                  <code
                    key={evt}
                    className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-[#1D3461]"
                  >
                    {evt}
                  </code>
                ))}
              </div>
            </div>
          </div>

          {/* Credit Pack Product & Price Registry */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {stripeStatus.packs.map((pack) => (
              <div
                key={pack.packId}
                className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0A1628] truncate">
                      {pack.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {pack.credits} credits · Descriptor:{' '}
                      <span className="font-mono text-[#0A1628]">{pack.statementDescriptor}</span>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-extrabold text-[#0A1628] shrink-0">
                    {pack.priceDisplay}
                  </span>
                </div>
                <div className="text-[11px] font-mono space-y-1 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Product ID:</span>
                    <span className="text-[#0A1628] truncate">
                      {pack.productId || 'Auto-created on first sync'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Price ID:</span>
                    <span
                      className={`truncate ${
                        pack.priceId ? 'text-emerald-700 font-semibold' : 'text-amber-800'
                      }`}
                    >
                      {pack.priceId || `Auto-created (${pack.envPriceKey})`}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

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
          <div className="px-4 sm:px-5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Core Platform (Email, Billing &amp; Google Maps)
          </div>
          <div className="divide-y divide-slate-200">
            {coreIntegrations.map((item) => (
              <div
                key={item.key}
                className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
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
              <div className="px-4 sm:px-5 py-2 bg-slate-50 border-y border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Live Deal Dossier &amp; AI Deal Strategist Providers
              </div>
              <div className="divide-y divide-slate-200">
                {dossierIntegrations.map((item) => (
                  <div
                    key={item.key}
                    className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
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

          <div className="px-4 sm:px-5 py-2.5 bg-slate-50/60 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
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
