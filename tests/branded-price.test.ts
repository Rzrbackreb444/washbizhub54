/**
 * Branded price mark guards.
 *
 * Nick directed Dec 23, 2026 that the WashBizHub logo sit next to EVERY
 * product price on washbizhub.com, delegating the variant choice: the
 * ICON-ONLY mark (navy washer + teal pin, no wordmark — the full lockup is
 * too cluttered at price size). The mark ships as a white-background JPG,
 * so it renders inside a rounded white badge (BrandedPrice / BrandMark in
 * src/components/BrandedPrice.tsx) that reads as a deliberate brand chip on
 * both light and dark surfaces.
 *
 * Scope pinned here: prices of things WashBizHub sells — template
 * products, credit packs, Excel workbooks, subscription plans, and the
 * checkout/order-summary lines for those products. Deal/user numbers
 * (valuation outputs, SBA figures, funding amounts) are NOT product prices
 * and must never carry the mark.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

const component = read('src/components/BrandedPrice.tsx');

describe('branded price — shared component', () => {
  it('exports BrandedPrice and BrandMark from one shared component', () => {
    assert.match(component, /export function BrandedPrice/);
    assert.match(component, /export function BrandMark/);
  });

  it('uses the icon-only mark asset with WashBizHub alt text', () => {
    assert.match(component, /WBH_MARK_SRC = '\/assets\/wbh-mark\.jpg'/);
    assert.match(component, /alt="WashBizHub"/);
  });

  it('renders the white JPG inside a rounded badge, never a raw square', () => {
    assert.match(component, /rounded-\[0\.3em\]/, 'badge needs rounded corners');
    assert.match(component, /bg-white/, 'badge needs the white tile treatment');
    assert.match(component, /ring-1/, 'badge needs a hairline ring for light surfaces');
    assert.match(component, /object-contain/, 'mark must not be cropped by the badge');
  });

  it('scales with the price text (em-based) and centers with it', () => {
    assert.match(component, /h-\[1\.15em\] w-\[1\.15em\]/);
    assert.match(component, /inline-flex items-center/);
  });

  it('ships the mark asset in public/', () => {
    const assetPath = path.join(repoRoot, 'public/assets/wbh-mark.jpg');
    assert.ok(fs.existsSync(assetPath), 'public/assets/wbh-mark.jpg missing');
    assert.ok(fs.statSync(assetPath).size > 5000, 'mark asset looks empty/corrupt');
  });
});

const SURFACES: Record<string, number> = {
  // file -> minimum BrandedPrice usages (import line + renders)
  'src/components/PricingPageView.tsx': 5, // pack card, tier card, compare table, checkout title
  'src/components/ZeroParalysisPricingSection.tsx': 5, // tier cards + Service Guy strip prices
  'src/components/ProPaywallModal.tsx': 2, // plan option price
  'src/components/PublicHomepageView.tsx': 4, // conversion card, checkout title, paywall tiers
  'src/pages/TemplatesPage.tsx': 10, // vault hero + workbook cards + value ladder prices
  'src/components/ExcelVaultSection.tsx': 3, // bundle card, workbook card
  'src/components/CreditPackModal.tsx': 2, // pack card price
  'src/components/TemplateCheckoutModal.tsx': 2, // checkout title price
  'src/components/TemplatePreviewModal.tsx': 3, // buy-single + buy-vault CTA prices (only price renders there)
  'src/components/PdfPacketUnlockModal.tsx': 4, // $49 pack, $129 memo, $149/mo Pro options
  'src/components/ResourcesBlogView.tsx': 2, // workbook card price
  // Funding cross-sell ONLY (round-2): the $49 / $99 / $39–$99 product prices in
  // the templates cross-sell section carry the mark. FundingPage's DEAL figures
  // (asking price, SBA support, retool CapEx, inquiry amounts) must never use
  // BrandedPrice — guarded separately below.
  'src/pages/FundingPage.tsx': 4, // import + 3 cross-sell product prices
};

describe('branded price — every product price surface uses the shared mark', () => {
  for (const [file, minCount] of Object.entries(SURFACES)) {
    it(`${file} renders product prices through BrandedPrice`, () => {
      const src = read(file);
      assert.match(src, /import \{ BrandedPrice \}/, `${file} must import BrandedPrice`);
      const uses = (src.match(/BrandedPrice/g) ?? []).length;
      assert.ok(
        uses >= minCount,
        `${file} should use BrandedPrice at least ${minCount} times (import + renders), found ${uses}`,
      );
    });
  }
});

describe('branded price — no raw price literals on the scanned product surfaces', () => {
  // Savings figures ("Save $28") are not product prices — they are the
  // difference between two branded prices — so they are stripped alongside
  // BrandedPrice blocks before scanning for raw price literals.
  const stripBranded = (src: string) =>
    src
      .replace(/<BrandedPrice[^>]*>[\s\S]*?<\/BrandedPrice>/g, '')
      .replace(/Save \$\d+/g, '');

  it('TemplatesPage value ladder renders every price through BrandedPrice', () => {
    const src = read('src/pages/TemplatesPage.tsx');
    const start = src.indexOf('{/* 3-Way Value Ladder');
    const end = src.indexOf('{/* Already Purchased');
    assert.ok(start >= 0 && end > start, 'value ladder section markers not found');
    const ladder = stripBranded(src.slice(start, end));
    assert.doesNotMatch(
      ladder,
      /\$\d/,
      'value ladder must not contain a product price outside BrandedPrice'
    );
  });

  it('ZeroParalysis standalone Service Guy strip renders every price through BrandedPrice', () => {
    const src = read('src/components/ZeroParalysisPricingSection.tsx');
    const start = src.indexOf('standalone-tech-pass-strip');
    assert.ok(start >= 0, 'standalone tech pass strip marker not found');
    const strip = stripBranded(src.slice(start));
    assert.doesNotMatch(
      strip,
      /\$\d/,
      'Service Guy strip must not contain a product price outside BrandedPrice'
    );
  });

  it('TemplatesPage hero CTAs render their prices through BrandedPrice', () => {
    const src = read('src/pages/TemplatesPage.tsx');
    assert.match(src, /Get Complete Vault — <BrandedPrice>\$99<\/BrandedPrice>/);
    assert.match(src, /WashBizHub Pro \(<BrandedPrice>\$149\/mo<\/BrandedPrice>\)/);
  });
});

describe('branded price — deal numbers are NOT product prices', () => {
  const DEAL_SURFACES = [
    'src/components/BovValuationCalculatorView.tsx',
    'src/components/DealAdvisorPanel.tsx',
  ];
  for (const file of DEAL_SURFACES) {
    it(`${file} does not use BrandedPrice`, () => {
      assert.doesNotMatch(read(file), /BrandedPrice/);
    });
  }

  it('FundingPage uses BrandedPrice ONLY inside the templates cross-sell section', () => {
    const src = read('src/pages/FundingPage.tsx');
    const crossSellStart = src.indexOf('funding-templates-cross-sell');
    const crossSellEnd = src.indexOf('funding-faq-heading');
    assert.ok(crossSellStart > 0 && crossSellEnd > crossSellStart, 'cross-sell section markers found');
    const before = src.slice(0, crossSellStart);
    const after = src.slice(crossSellEnd);
    // The only BrandedPrice mention allowed before the cross-sell is the import.
    assert.equal(
      (before.match(/BrandedPrice/g) ?? []).length,
      2,
      'only the import line (named import + module path) may mention BrandedPrice before the cross-sell (deal strip stays unmarked)'
    );
    assert.doesNotMatch(after, /BrandedPrice/, 'no BrandedPrice after the cross-sell section');
    const section = src.slice(crossSellStart, crossSellEnd);
    assert.ok(
      (section.match(/<BrandedPrice>/g) ?? []).length >= 3,
      'cross-sell product prices ($49, $99, $39–$99) render through BrandedPrice'
    );
    // The deal-context strip testids must not sit inside a BrandedPrice render.
    assert.doesNotMatch(src, /BrandedPrice>\s*\{?fmtUsd\(active/);
  });
});
