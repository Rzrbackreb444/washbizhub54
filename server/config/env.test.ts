import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateEnvReadiness } from './env.ts';

test('evaluateEnvReadiness reports integration flags without exposing secret values', () => {
  const report = evaluateEnvReadiness(
    {
      NODE_ENV: 'production',
      STRIPE_SECRET_KEY: 'sk_live_secret_do_not_expose',
      STRIPE_WEBHOOK_SECRET: 'whsec_secret',
      RESEND_API_KEY: 're_secret',
      GOOGLE_MAPS_API_KEY: 'maps_secret',
      GEMINI_API_KEY: 'gem_secret',
      TEMPLATE_DOWNLOAD_SECRET: 'tmpl_secret',
    },
    42
  );
  assert.equal(report.ok, true);
  assert.equal(report.environment, 'production');
  assert.equal(report.uptimeSeconds, 42);
  assert.equal(report.integrations.stripe, true);
  assert.equal(report.integrations.stripeWebhook, true);
  assert.equal(report.integrations.resend, true);
  assert.equal(report.integrations.googleMaps, true);
  assert.equal(report.integrations.gemini, true);
  assert.equal(report.integrations.templateSigningSecret, true);
  assert.equal(report.warnings.length, 0);

  const serialized = JSON.stringify(report);
  assert.ok(!serialized.includes('sk_live_secret'));
  assert.ok(!serialized.includes('whsec_secret'));
});

test('evaluateEnvReadiness surfaces clear warnings when optional integrations are unset', () => {
  const report = evaluateEnvReadiness({ NODE_ENV: 'development' }, 5);
  assert.equal(report.ok, true);
  assert.equal(report.integrations.stripe, false);
  assert.ok(report.warnings.some((w) => w.includes('STRIPE_SECRET_KEY')));
});
