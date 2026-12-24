/**
 * Client-side helper for server-tracked valuation runs (IP quota + grace run + lead logging).
 * Computes a lawful, privacy-safe coarse browser fingerprint hash (timezone, language, viewport bucket)
 * without invasive canvas/audio fingerprinting.
 */

export interface ValuationAccessStatus {
  ok: boolean;
  allowed: boolean;
  status: 'free' | 'grace' | 'email_unlocked' | 'quota_reached';
  usedRuns: number;
  freeLimit: number;
  graceLimit: number;
  totalAllowed: number;
  freeRemaining: number;
  graceRemaining: number;
  totalRemaining: number;
  emailUnlocked: boolean;
  emailCaptureAvailable: boolean;
  notice?: string | null;
  nickContact: {
    name: string;
    role: string;
    email: string;
    ctaLabel: string;
    mailtoHref: string;
  };
}

let cachedFingerprintPromise: Promise<string> | null = null;

export function getPrivacySafeFingerprintHash(): Promise<string> {
  if (cachedFingerprintPromise) return cachedFingerprintPromise;
  cachedFingerprintPromise = (async () => {
    try {
      if (typeof window === 'undefined') return 'ssr';
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'utc';
      const lang = navigator.language || 'en-US';
      const wBucket = Math.round((window.screen?.width || 1280) / 100) * 100;
      const hBucket = Math.round((window.screen?.height || 800) / 100) * 100;
      const raw = `${tz}|${lang}|${wBucket}x${hBucket}|${navigator.hardwareConcurrency || 0}`;
      if (window.crypto?.subtle) {
        const encoded = new TextEncoder().encode(raw);
        const buf = await window.crypto.subtle.digest('SHA-256', encoded);
        return Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
          .slice(0, 32);
      }
      return btoa(raw).slice(0, 32);
    } catch {
      return 'client-anon';
    }
  })();
  return cachedFingerprintPromise;
}

export async function trackValuationRunOnServer(payload: {
  address: string;
  source: 'calculator' | 'home_form';
  dealStructure: 'business_only' | 'business_and_real_estate';
  annualGrossRevenue: number;
  sellerReportedSde: number;
  annualRent: number;
  asIsTarget: number;
  impliedMultiple: number;
  cleanbiGrade: string;
  confidencePct: number;
}): Promise<ValuationAccessStatus | null> {
  try {
    const fingerprintHash = await getPrivacySafeFingerprintHash();
    const res = await fetch('/api/bov/track-run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        fingerprintHash,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as ValuationAccessStatus;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function unlockValuationRunsWithEmail(payload: {
  email: string;
  name?: string;
  address?: string;
  asIsTarget?: number;
}): Promise<{ ok: boolean; message?: string; error?: string; status?: ValuationAccessStatus }> {
  try {
    const fingerprintHash = await getPrivacySafeFingerprintHash();
    const res = await fetch('/api/bov/unlock-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        fingerprintHash,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data?.error || 'Could not unlock extra runs. Please try again.' };
    }
    return { ok: true, message: data?.message, status: data as ValuationAccessStatus };
  } catch {
    return { ok: false, error: 'Network error while unlocking runs. Please try again.' };
  }
}
