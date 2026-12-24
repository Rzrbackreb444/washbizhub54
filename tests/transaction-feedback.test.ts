/**
 * Transaction-feedback guards (audit at dd3c41c, "Everything 95+" program).
 *
 * Pins the checkout-return and copy fixes that pure unit tests cannot reach
 * (React surfaces are source-scanned here, matching tests/branded-price.test.ts
 * style):
 *  1. Cancelled credit-pack checkout surfaces a notice, and the notice renders
 *     on /pricing where credit-pack checkout returns.
 *  2. CreditPackModal's Express Stripe Link is gated when signed out (a live
 *     payment link without client_reference_id cannot credit an account).
 *  3a. TemplatesPage shows an unverified banner when checkout=success arrives
 *      without a cs_ session_id instead of falling through silently.
 *  4. Money copy matches the catalog: Role Pack savings $57 / Full Vault $259,
 *     and the Service Guy monthly branch reads $49/mo billed monthly.
 *  7. Checkout placeholders are neutral — no fake-person names or pre-filled
 *     example street addresses in the in-scope checkout surfaces.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

describe('transaction feedback — cancelled credit-pack checkout is not silent', () => {
  const ctx = read('src/context/CreditsContext.tsx');

  it('CreditsContext handles credits_checkout=cancelled with a notice', () => {
    assert.match(ctx, /credits_checkout'\) !== 'cancelled'/);
    assert.match(ctx, /Credit pack checkout was cancelled and no charge was made/);
  });

  it('PricingPageView renders the credit sync notice (checkout returns to /pricing)', () => {
    const pricing = read('src/components/PricingPageView.tsx');
    assert.match(pricing, /creditSyncNotice/);
    assert.match(pricing, /data-testid="pricing-credit-sync-banner"/);
    assert.match(pricing, /clearCreditSyncNotice/);
  });
});

describe('transaction feedback — CreditPackModal Express Link is gated when signed out', () => {
  const modal = read('src/components/CreditPackModal.tsx');

  it('renders the live Express anchor only in the signed-in branch', () => {
    assert.match(modal, /isSignedIn \? \(\s*<a\s+href=\{buildCreditPackPaymentLinkUrl/);
  });

  it('signed-out users get a sign-in button instead of the payment link', () => {
    assert.match(modal, /Sign In for Express Stripe Link/);
  });
});

describe('transaction feedback — Templates success return without a session is unverified, not silent', () => {
  it('TemplatesPage warns when checkout=success arrives without a cs_ session_id', () => {
    const page = read('src/pages/TemplatesPage.tsx');
    assert.match(
      page,
      /checkoutState === 'success' && !\(sessionId && sessionId\.startsWith\('cs_'\)\)/
    );
    assert.match(page, /could not verify this checkout return/i);
  });

  it('TemplatesPage passes returnContext="templates" so Pro/Bundle buyers return to /templates', () => {
    const page = read('src/pages/TemplatesPage.tsx');
    assert.match(page, /returnContext="templates"/);
    const modal = read('src/components/TemplateCheckoutModal.tsx');
    assert.match(modal, /returnContext \? \{ returnContext \} : \{\}/);
  });
});

describe('transaction feedback — money copy matches the catalog', () => {
  it('ExcelVaultSection claims the real bundle savings ($57 Role Pack / $259 Full Vault)', () => {
    const section = read('src/components/ExcelVaultSection.tsx');
    assert.match(section, /save \$57 with a Role Pack — or \$259 with the Full Vault/);
    assert.doesNotMatch(section, /save up to \$159/);
  });

  it('ZeroParalysis monthly branch reads $49/mo billed monthly (annual is $39/mo)', () => {
    const zp = read('src/components/ZeroParalysisPricingSection.tsx');
    assert.match(zp, /'\$468\/yr billed annually' : '\$49\/mo billed monthly'/);
    assert.doesNotMatch(zp, /\$39\/mo billed annually/);
  });
});

describe('transaction feedback — neutral checkout placeholders (no fake people)', () => {
  const FILES = [
    'src/components/TemplateCheckoutModal.tsx',
    'src/components/PricingPageView.tsx',
    'src/components/ProPaywallModal.tsx',
  ];
  for (const file of FILES) {
    it(`${file} uses neutral placeholders`, () => {
      const src = read(file);
      assert.doesNotMatch(src, /placeholder="Jordan (Mercer|Ellis)"/);
      assert.doesNotMatch(src, /placeholder="2100 Ross Ave, Dallas, TX 75201"/);
    });
  }

  it('name fields say "Your full name" and the address field is a neutral pattern', () => {
    assert.match(read('src/components/TemplateCheckoutModal.tsx'), /placeholder="Your full name"/);
    assert.match(read('src/components/PricingPageView.tsx'), /placeholder="Your full name"/);
    assert.match(
      read('src/components/PricingPageView.tsx'),
      /placeholder="Street address, City, ST ZIP"/
    );
    assert.match(read('src/components/ProPaywallModal.tsx'), /placeholder="Your full name"/);
  });

  // Monetization-clarity PR: the same neutral-placeholder cleanup extended to
  // the remaining form surfaces that still carried the fake person/address.
  const EXTRA_FILES = [
    'src/components/PublicHomepageView.tsx',
    'src/components/ContextualDealActionBar.tsx',
    'src/pages/AdvertisePage.tsx',
    'src/pages/FundingPage.tsx',
    'src/components/ContactSupportView.tsx',
  ];
  for (const file of EXTRA_FILES) {
    it(`${file} uses neutral placeholders`, () => {
      const src = read(file);
      assert.doesNotMatch(src, /placeholder="[^"]*Jordan/);
      assert.doesNotMatch(src, /placeholder="[^"]*Ross Ave/);
      assert.match(src, /placeholder="Your full name"/);
    });
  }

  it('address fields in the extended surfaces use the neutral pattern', () => {
    assert.match(
      read('src/components/PublicHomepageView.tsx'),
      /placeholder="Street address, City, ST ZIP"/
    );
    assert.match(
      read('src/components/ContactSupportView.tsx'),
      /placeholder="Street address, City, ST ZIP"/
    );
  });
});
