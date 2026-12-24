import type { Request } from 'express';

/**
 * Canonical app-base-URL resolution for links embedded in emails and Stripe
 * return URLs.
 *
 * The Host / X-Forwarded-Host headers are attacker-controlled when APP_URL is
 * unset: a spoofed host would put download/recovery links on an attacker
 * domain inside otherwise-genuine WashBizHub email (host-header poisoning).
 * Only the production domains and local dev hosts are trusted from headers;
 * anything else falls back to the canonical production origin. Set APP_URL
 * to override (e.g. a staging origin).
 */
export const CANONICAL_APP_BASE_URL = 'https://washbizhub.com';

const TRUSTED_HOSTS = new Set(['washbizhub.com', 'www.washbizhub.com']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function firstHeaderValue(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? '').split(',')[0]?.trim() ?? '';
}

export function resolveSafeAppBaseUrl(
  req: Pick<Request, 'headers' | 'protocol' | 'get'>,
  env: NodeJS.ProcessEnv = process.env
): string {
  const configured = env.APP_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return `${url.protocol}//${url.host}`;
      }
    } catch {
      // Fall through to header-based resolution on a malformed APP_URL.
    }
  }

  const hostHeader =
    firstHeaderValue(req.headers['x-forwarded-host']) || req.get('host') || '';
  // Strip any userinfo/path tricks; a Host header is host[:port] only.
  const host = hostHeader.split('/')[0].split('@').pop()?.trim().toLowerCase() ?? '';
  const hostname = host.startsWith('[')
    ? host.slice(0, host.indexOf(']') + 1)
    : host.split(':')[0];

  if (TRUSTED_HOSTS.has(hostname)) {
    return `https://${host}`;
  }
  if (LOCAL_HOSTS.has(hostname)) {
    const proto = firstHeaderValue(req.headers['x-forwarded-proto']) || req.protocol;
    return `${proto === 'https' ? 'https' : 'http'}://${host}`;
  }
  return CANONICAL_APP_BASE_URL;
}
