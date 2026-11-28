import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveLeadRoutingSettings,
  isPrivateOrReservedIp,
  setActiveLeadRoutingSettings,
  validateWebhookUrlSync,
} from './webhook-dispatcher.ts';

test('validateWebhookUrlSync blocks non-HTTPS, localhost, internal, IP, and credential URLs', () => {
  const blockedUrls = [
    '',
    'http://hooks.zapier.com/hooks/catch/1/2',
    'https://localhost/hook',
    'https://sub.localhost/hook',
    'https://127.0.0.1/hook',
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.1/webhook',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://service.internal/intake',
    'https://printer.local/hook',
    'https://user:pass@hooks.zapier.com/hooks/catch/1/2',
    'https://intranet/hook',
  ];

  for (const url of blockedUrls) {
    const res = validateWebhookUrlSync(url);
    assert.equal(res.valid, false, `Expected URL to be rejected: ${url}`);
  }
});

test('validateWebhookUrlSync accepts valid public HTTPS webhook URLs', () => {
  const validUrls = [
    'https://hooks.zapier.com/hooks/catch/123456/abcdef/',
    'https://hook.us1.make.com/xyz1234567890',
    'https://api.example-crm.com/v1/webhooks/washbizhub?source=intake',
  ];

  for (const url of validUrls) {
    const res = validateWebhookUrlSync(url);
    assert.equal(res.valid, true, `Expected URL to be accepted: ${url}`);
    assert.ok(res.normalizedUrl?.startsWith('https://'));
  }
});

test('isPrivateOrReservedIp rejects loopback, RFC1918, link-local, metadata, and IPv6 private addresses', () => {
  const blockedIps = [
    '127.0.0.1',
    '10.0.0.1',
    '10.255.255.254',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
  ];

  for (const ip of blockedIps) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected IP to be blocked: ${ip}`);
  }

  const publicIps = ['8.8.8.8', '1.1.1.1', '54.239.28.85', '2606:4700:4700::1111'];
  for (const ip of publicIps) {
    assert.equal(isPrivateOrReservedIp(ip), false, `Expected public IP to be allowed: ${ip}`);
  }
});

test('setActiveLeadRoutingSettings updates active alert email and webhook toggle cleanly', () => {
  const prev = getActiveLeadRoutingSettings();
  try {
    const updated = setActiveLeadRoutingSettings({
      alertEmail: 'desk@washbizhub.com',
      webhookUrl: 'https://hooks.zapier.com/hooks/catch/99/abc',
      webhookEnabled: true,
    });
    assert.equal(updated.alertEmail, 'desk@washbizhub.com');
    assert.equal(updated.webhookEnabled, true);
    assert.equal(updated.webhookUrl, 'https://hooks.zapier.com/hooks/catch/99/abc');

    const disabledWhenEmpty = setActiveLeadRoutingSettings({
      alertEmail: 'thelaundromatfb@gmail.com',
      webhookUrl: '',
      webhookEnabled: true,
    });
    assert.equal(disabledWhenEmpty.webhookEnabled, false);
  } finally {
    setActiveLeadRoutingSettings(prev);
  }
});
