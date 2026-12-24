import assert from 'node:assert/strict';
import test from 'node:test';
import { CANONICAL_APP_BASE_URL, resolveSafeAppBaseUrl } from './appBaseUrl.ts';

function fakeReq(headers: Record<string, string>, protocol = 'https') {
  return {
    headers,
    protocol,
    get: (name: string) => headers[name.toLowerCase()],
  } as never;
}

test('resolveSafeAppBaseUrl trusts production and local hosts, rejects spoofed hosts', () => {
  assert.equal(
    resolveSafeAppBaseUrl(fakeReq({ host: 'washbizhub.com' }), {}),
    'https://washbizhub.com'
  );
  assert.equal(
    resolveSafeAppBaseUrl(fakeReq({ host: 'www.washbizhub.com' }), {}),
    'https://www.washbizhub.com'
  );
  // Spoofed Host / X-Forwarded-Host must not poison emailed links.
  assert.equal(
    resolveSafeAppBaseUrl(fakeReq({ host: 'evil.example.com' }), {}),
    CANONICAL_APP_BASE_URL
  );
  assert.equal(
    resolveSafeAppBaseUrl(
      fakeReq({ host: 'washbizhub.com', 'x-forwarded-host': 'evil.example.com' }),
      {}
    ),
    CANONICAL_APP_BASE_URL
  );
  assert.equal(
    resolveSafeAppBaseUrl(fakeReq({ host: 'washbizhub.com.evil.example.com' }), {}),
    CANONICAL_APP_BASE_URL
  );
  // Local dev keeps working, including ports.
  assert.equal(
    resolveSafeAppBaseUrl(fakeReq({ host: 'localhost:3000' }, 'http'), {}),
    'http://localhost:3000'
  );
  // APP_URL wins when configured (staging/preview origins).
  assert.equal(
    resolveSafeAppBaseUrl(fakeReq({ host: 'evil.example.com' }), {
      APP_URL: 'https://staging.example.com/some/path',
    }),
    'https://staging.example.com'
  );
});
