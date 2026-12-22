/**
 * Client-side SPA website visit & campaign attribution tracker.
 * Posts non-blocking telemetry to `POST /api/analytics/visit` on public route changes
 * so the Admin Analytics Command Center tracks unique sessions, top pages, referrers,
 * UTM campaigns, and device breakdown in real time.
 */

import { trackAnalyticsEvent } from './firebase';

const VISIT_SESSION_KEY = 'wbh_visit_session_id';
const UTM_CACHE_KEY = 'wbh_visit_utm_cache';

let lastRecordedPath = '';
let lastRecordedAtMs = 0;

function getOrCreateVisitSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(VISIT_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,128}$/.test(existing)) {
      return existing;
    }
    const fresh = `vs-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 96);
    window.sessionStorage.setItem(VISIT_SESSION_KEY, fresh);
    return fresh;
  } catch {
    return `vs-${Date.now()}`;
  }
}

function detectDeviceType(): 'desktop' | 'mobile' | 'tablet' {
  if (typeof window === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/tablet|ipad|playbook|silk/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android.*mobile/i.test(ua) || window.innerWidth < 768) {
    return 'mobile';
  }
  return 'desktop';
}

function resolveUtmAttribution(): {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = (params.get('utm_source') || '').trim().slice(0, 100);
    const utmMedium = (params.get('utm_medium') || '').trim().slice(0, 100);
    const utmCampaign = (params.get('utm_campaign') || '').trim().slice(0, 120);

    if (utmSource || utmMedium || utmCampaign) {
      const payload = { utmSource, utmMedium, utmCampaign };
      window.sessionStorage.setItem(UTM_CACHE_KEY, JSON.stringify(payload));
      return payload;
    }

    const cached = window.sessionStorage.getItem(UTM_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as Partial<{
        utmSource: string;
        utmMedium: string;
        utmCampaign: string;
      }>;
      return {
        utmSource: (parsed.utmSource || '').slice(0, 100),
        utmMedium: (parsed.utmMedium || '').slice(0, 100),
        utmCampaign: (parsed.utmCampaign || '').slice(0, 120),
      };
    }
  } catch {
    // Ignore storage read errors in restricted frames
  }
  return { utmSource: '', utmMedium: '', utmCampaign: '' };
}

export function recordSiteVisitBeacon(pathname: string): void {
  if (typeof window === 'undefined') return;
  const cleanPath = (pathname || '/').split('?')[0].split('#')[0] || '/';
  // Never log internal admin console navigation as public visitor traffic
  if (cleanPath.startsWith('/broker') || cleanPath.startsWith('/api')) {
    return;
  }

  const now = Date.now();
  if (cleanPath === lastRecordedPath && now - lastRecordedAtMs < 15_000) {
    return;
  }
  lastRecordedPath = cleanPath;
  lastRecordedAtMs = now;

  const sessionId = getOrCreateVisitSessionId();
  const { utmSource, utmMedium, utmCampaign } = resolveUtmAttribution();
  const referrer = (document.referrer || '').slice(0, 300);
  const deviceType = detectDeviceType();

  const body = JSON.stringify({
    sessionId,
    path: cleanPath,
    referrer,
    utmSource,
    utmMedium,
    utmCampaign,
    deviceType,
  });

  try {
    if (typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const queued = navigator.sendBeacon('/api/analytics/visit', blob);
      if (queued) return;
    }
  } catch {
    // Fall back to fetch
  }

  void fetch('/api/analytics/visit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

export interface FundingPartnerClickEvent {
  partnerId: string;
  dealValue?: number;
  source?: string;
}

/**
 * Lightweight, non-blocking click beacon for outbound direct-apply funding partner links.
 * Logs `partnerId`, numeric `dealValue`, and sanitized `source` route to `POST /api/analytics/partner-click`.
 */
export function recordFundingPartnerClickBeacon(event: FundingPartnerClickEvent): void {
  if (typeof window === 'undefined') return;
  const partnerId = (event.partnerId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!partnerId) return;

  const rawValue = typeof event.dealValue === 'number' && Number.isFinite(event.dealValue) ? event.dealValue : 0;
  const dealValue = Math.max(0, Math.min(100_000_000, Math.round(rawValue)));

  const rawSource = event.source || window.location.pathname || '/funding';
  const withoutHash = rawSource.split('#')[0] || '/funding';
  const withoutQuery = withoutHash.split('?')[0] || '/funding';
  const source = (withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`).slice(0, 200);

  const sessionId = getOrCreateVisitSessionId();

  // Client-side PII-scrubbed telemetry (emits only partnerId, dealValue, sourceRoute)
  try {
    trackAnalyticsEvent('partner_apply_click', {
      partnerId,
      dealValue,
      sourceRoute: source,
    });
  } catch {
    // Non-blocking analytics fallback
  }

  const body = JSON.stringify({
    partnerId,
    dealValue,
    source,
    sessionId,
  });

  try {
    if (typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const queued = navigator.sendBeacon('/api/analytics/partner-click', blob);
      if (queued) return;
    }
  } catch {
    // Fall back to keepalive fetch
  }

  void fetch('/api/analytics/partner-click', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

