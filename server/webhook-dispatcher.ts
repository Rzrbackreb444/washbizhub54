/**
 * WashBizHub Custom Webhook Dispatcher & Lead Routing Settings
 * Enforces strict HTTPS + non-private IP/DNS validation before any outbound request.
 */

import dns from 'node:dns/promises';
import net from 'node:net';
import { DEFAULT_ADMIN_ALERT_TO } from './services/emailService.ts';

export interface LeadRoutingSettings {
  alertEmail: string;
  webhookUrl: string;
  webhookEnabled: boolean;
  alertOnCleanbiScan: boolean;
  alertOnEmailUnlock: boolean;
  alertOnCheckoutStarted: boolean;
  alertOnPurchase: boolean;
  alertOnAbandonedCart: boolean;
  autoRecoverAbandonedCarts: boolean;
  updatedAt: string;
}

export interface WebhookValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
}

export interface WebhookDispatchResult {
  status: 'sent' | 'failed' | 'skipped';
  httpStatus?: number;
  errorMessage: string;
  targetHost?: string;
}

// In-memory runtime cache synced from admin /broker settings (and env fallback)
let activeLeadRoutingSettings: LeadRoutingSettings = {
  alertEmail: (
    process.env.BUYER_INTAKE_PRIMARY_EMAIL ||
    process.env.ALERT_EMAIL_TO ||
    DEFAULT_ADMIN_ALERT_TO
  ).trim(),
  webhookUrl: process.env.LEAD_WEBHOOK_URL?.trim() || '',
  webhookEnabled: Boolean(process.env.LEAD_WEBHOOK_URL?.trim()),
  alertOnCleanbiScan: true,
  alertOnEmailUnlock: true,
  alertOnCheckoutStarted: true,
  alertOnPurchase: true,
  alertOnAbandonedCart: true,
  autoRecoverAbandonedCarts: true,
  updatedAt: new Date().toISOString(),
};

export function getActiveLeadRoutingSettings(): LeadRoutingSettings {
  return { ...activeLeadRoutingSettings };
}

export function setActiveLeadRoutingSettings(input: {
  alertEmail?: string;
  webhookUrl?: string;
  webhookEnabled?: boolean;
  alertOnCleanbiScan?: boolean;
  alertOnEmailUnlock?: boolean;
  alertOnCheckoutStarted?: boolean;
  alertOnPurchase?: boolean;
  alertOnAbandonedCart?: boolean;
  autoRecoverAbandonedCarts?: boolean;
}): LeadRoutingSettings {
  const nextAlertEmail =
    input.alertEmail !== undefined
      ? input.alertEmail.trim() || DEFAULT_ADMIN_ALERT_TO
      : activeLeadRoutingSettings.alertEmail;
  const nextWebhookUrl =
    input.webhookUrl !== undefined
      ? input.webhookUrl.trim()
      : activeLeadRoutingSettings.webhookUrl;
  const nextWebhookEnabled =
    input.webhookEnabled !== undefined
      ? Boolean(input.webhookEnabled && nextWebhookUrl)
      : Boolean(activeLeadRoutingSettings.webhookEnabled && nextWebhookUrl);

  activeLeadRoutingSettings = {
    alertEmail: nextAlertEmail,
    webhookUrl: nextWebhookUrl,
    webhookEnabled: nextWebhookEnabled,
    alertOnCleanbiScan:
      input.alertOnCleanbiScan ?? activeLeadRoutingSettings.alertOnCleanbiScan,
    alertOnEmailUnlock:
      input.alertOnEmailUnlock ?? activeLeadRoutingSettings.alertOnEmailUnlock,
    alertOnCheckoutStarted:
      input.alertOnCheckoutStarted ?? activeLeadRoutingSettings.alertOnCheckoutStarted,
    alertOnPurchase: input.alertOnPurchase ?? activeLeadRoutingSettings.alertOnPurchase,
    alertOnAbandonedCart:
      input.alertOnAbandonedCart ?? activeLeadRoutingSettings.alertOnAbandonedCart,
    autoRecoverAbandonedCarts:
      input.autoRecoverAbandonedCarts ??
      activeLeadRoutingSettings.autoRecoverAbandonedCarts,
    updatedAt: new Date().toISOString(),
  };
  return getActiveLeadRoutingSettings();
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  if (net.isIPv4(normalized)) {
    const octets = normalized.split('.').map((n) => Number.parseInt(n, 10));
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 192 && b === 0) return true; // 192.0.0.0/24 & 192.0.2.0/24
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    // Unique local fc00::/7 (fc.. or fd..)
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    // Link-local fe80::/10 (fe80..febf)
    if (/^fe[89ab]/i.test(normalized)) return true;
    // Multicast ff00::/8
    if (normalized.startsWith('ff')) return true;
    return false;
  }

  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

export function validateWebhookUrlSync(rawUrl: string): WebhookValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Webhook URL is empty.' };
  }
  if (trimmed.length > 500) {
    return { valid: false, error: 'Webhook URL exceeds maximum length (500 characters).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid HTTPS webhook URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Custom webhook URLs must use HTTPS.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Webhook URLs cannot contain embedded credentials.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.')) {
    return { valid: false, error: 'Webhook hostname must be a fully qualified public domain.' };
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return {
      valid: false,
      error: 'Internal, localhost, and cloud metadata hostnames are not allowed.',
    };
  }

  // Strip IPv6 brackets if present
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (net.isIP(bareHost)) {
    return {
      valid: false,
      error: 'Direct IP addresses are not allowed. Use a public HTTPS webhook domain (e.g. Zapier, Make, CRM).',
    };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

export async function validateWebhookUrlWithDns(
  rawUrl: string
): Promise<WebhookValidationResult> {
  const syncCheck = validateWebhookUrlSync(rawUrl);
  if (!syncCheck.valid || !syncCheck.normalizedUrl) {
    return syncCheck;
  }

  const parsed = new URL(syncCheck.normalizedUrl);
  try {
    const records = await dns.lookup(parsed.hostname, { all: true });
    if (!records || records.length === 0) {
      return { valid: false, error: 'Webhook domain could not be resolved via DNS.' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          valid: false,
          error: 'Webhook domain resolves to a private or reserved network address.',
        };
      }
    }
    return syncCheck;
  } catch {
    return { valid: false, error: 'Webhook domain failed DNS resolution.' };
  }
}

export function isSlackWebhookHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return (
    host === 'hooks.slack.com' ||
    host.endsWith('.hooks.slack.com') ||
    host === 'hooks.gov.slack.com'
  );
}

export function buildWebhookRequestBody(params: {
  hostname: string;
  eventType: string;
  payload: Record<string, unknown>;
  sentAt?: string;
}): Record<string, unknown> {
  const sentAt = params.sentAt ?? new Date().toISOString();

  if (params.eventType === 'revenue_threshold_alert' && isSlackWebhookHostname(params.hostname)) {
    const severity = String(params.payload.severity ?? 'warning').toUpperCase();
    const worstMonthLabel = String(params.payload.worstMonthLabel ?? 'Recent period');
    const targetUsd = Number(params.payload.targetMonthlyRevenueUsd ?? 0);
    const floorUsd = Number(params.payload.thresholdFloorUsd ?? 0);
    const actualUsd = Number(params.payload.worstMonthActualUsd ?? 0);
    const shortfallPct = Number(params.payload.worstMonthShortfallPercent ?? 0);
    const shortfallUsd = Number(params.payload.worstMonthShortfallDollars ?? 0);
    const breachedCount = Number(params.payload.breachedMonthCount ?? 0);
    const totalCount = Number(params.payload.totalMonthCount ?? 0);
    const storeCount = Number(params.payload.storeCount ?? 1);
    const rangeLabel = String(params.payload.rangeLabel ?? 'Trailing 12M');

    const fmtUsd = (n: number) => `$${Math.round(Number.isFinite(n) ? n : 0).toLocaleString('en-US')}`;
    const summaryText = `[WashBizHub ${severity}] Monthly gross revenue dropped ${shortfallPct.toFixed(1)}% below target in ${worstMonthLabel} (${fmtUsd(actualUsd)} actual vs. ${fmtUsd(targetUsd)}/mo target).`;

    return {
      text: summaryText,
      blocks: [
        {
          type: 'header',
          text: {
            type: 'plain_text',
            text: `WashBizHub Revenue Target Alert (${severity})`,
            emoji: false,
          },
        },
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*${breachedCount} of ${totalCount} months* in *${rangeLabel}* fell more than 10% below your operator target across *${storeCount} store${storeCount === 1 ? '' : 's'}*.`,
          },
        },
        {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: `*Monthly Target:*\n${fmtUsd(targetUsd)}/mo` },
            { type: 'mrkdwn', text: `*-10% Alert Floor:*\n${fmtUsd(floorUsd)}/mo` },
            {
              type: 'mrkdwn',
              text: `*Deepest Shortfall (${worstMonthLabel}):*\n${fmtUsd(actualUsd)} (-${shortfallPct.toFixed(1)}%)`,
            },
            { type: 'mrkdwn', text: `*Dollar Gap:*\n-${fmtUsd(shortfallUsd)}` },
          ],
        },
        {
          type: 'context',
          elements: [
            {
              type: 'mrkdwn',
              text: `WashBizHub Portfolio Analytics · Sent ${sentAt}`,
            },
          ],
        },
      ],
    };
  }

  return {
    source: 'WashBizHub',
    event: params.eventType,
    sentAt,
    data: params.payload,
  };
}

export async function dispatchCustomWebhook(params: {
  url: string;
  eventType:
    | 'buyer_intake'
    | 'seller_intake'
    | 'webhook_test'
    | 'cleanbi_scan'
    | 'cleanbi_email_unlock'
    | 'checkout_started'
    | 'purchase_completed'
    | 'abandoned_cart'
    | 'nda_signed'
    | 'revenue_threshold_alert';
  payload: Record<string, unknown>;
}): Promise<WebhookDispatchResult> {
  if (!params.url.trim()) {
    return { status: 'skipped', errorMessage: '' };
  }

  const validation = await validateWebhookUrlWithDns(params.url);
  if (!validation.valid || !validation.normalizedUrl) {
    return {
      status: 'failed',
      errorMessage: validation.error || 'Webhook URL failed security validation.',
    };
  }

  const parsed = new URL(validation.normalizedUrl);
  const requestBody = buildWebhookRequestBody({
    hostname: parsed.hostname,
    eventType: params.eventType,
    payload: params.payload,
  });

  try {
    const resp = await fetch(validation.normalizedUrl, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'WashBizHub-Webhook/1.0',
        'X-WashBizHub-Event': params.eventType,
      },
      body: JSON.stringify(requestBody),
    });

    if (!resp.ok) {
      return {
        status: 'failed',
        httpStatus: resp.status,
        targetHost: parsed.hostname,
        errorMessage: `Webhook endpoint returned HTTP ${resp.status}.`,
      };
    }

    return {
      status: 'sent',
      httpStatus: resp.status,
      targetHost: parsed.hostname,
      errorMessage: '',
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Webhook request timed out after 8 seconds.'
        : err instanceof Error
          ? err.message
          : 'Webhook request failed.';
    return {
      status: 'failed',
      targetHost: parsed.hostname,
      errorMessage: msg.slice(0, 300),
    };
  }
}
