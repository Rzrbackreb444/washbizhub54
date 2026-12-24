/**
 * Accessibility hardening guards (a11y PR):
 * 1. ErrorBoundary must not render raw error details in production.
 * 2. Small text in the failing brand teals/gold (#1D8F8C / #2BB5B2 /
 *    #C8A661) must not sit on light backgrounds — the passing teal
 *    #1B7A78 (4.81:1 on white) or navy is used instead. The same colors
 *    stay untouched on dark (navy) surfaces, on icons/graphics, and as
 *    button backgrounds.
 * 3. Grid/card images in Marketplace / Resources / BlogArticle carry
 *    loading="lazy" plus explicit dimensions; heroes stay eager.
 * 4. ProPaywallModal and PdfPacketUnlockModal use the shared
 *    useFocusTrap hook (focus trap + Escape + focus restore).
 * 5. Every remaining modal family uses the same shared useFocusTrap
 *    hook (leftovers round): the BOV/teaser/dossier PDF modals, the
 *    marketplace modals, the QR scanner modals, the template checkout /
 *    preview modals, and the Excel Vault inspect modal.
 * 6. FacilityEngineeringSuite labels its pre-filled defaults ASSUMED
 *    (per-panel badges driven by equality with the shipped defaults).
 * 7. The journey billingNotice computed by useJourneyEntitlements is
 *    rendered via BillingNoticeBanner on the gated tool surfaces.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

describe('a11y — ErrorBoundary customer-safe errors', () => {
  const boundary = read('src/components/ErrorBoundary.tsx');

  it('routes error text through resolveErrorDisplay instead of formatting raw errors inline', () => {
    assert.match(boundary, /resolveErrorDisplay/);
    assert.ok(!boundary.includes('parsed.path'), 'boundary must not interpolate a Firestore path');
    assert.ok(!boundary.includes('Database ${'), 'boundary must not format raw database errors');
  });

  it('renders the production reference code when one is present', () => {
    assert.match(boundary, /errorReference/);
    assert.match(boundary, /Reference:/);
  });

  it('preserves the stale-chunk auto-reload recovery UI', () => {
    assert.match(boundary, /Refreshing updated workspace/);
    assert.match(boundary, /triggerGuardedReload/);
    assert.match(boundary, /WasherLoader/);
  });
});

describe('a11y — contrast on light backgrounds', () => {
  const resources = read('src/components/ResourcesBlogView.tsx');
  const article = read('src/components/BlogArticleView.tsx');

  it('ResourcesBlogView has no small #1D8F8C text or gold hover text left', () => {
    assert.ok(!resources.includes('text-[#1D8F8C] font-bold'));
    assert.ok(!resources.includes('tracking-[0.14em] text-[#1D8F8C]'));
    assert.ok(!resources.includes('group-hover:text-[#C8A661]'));
    assert.ok(resources.includes('text-[#1B7A78]'), 'passing teal should replace failing teal text');
  });

  it('BlogArticleView has no #1D8F8C text/hover or gold hover text left', () => {
    assert.ok(!article.includes('hover:text-[#1D8F8C]'));
    assert.ok(!article.includes('text-[#1D8F8C] font-bold'));
    assert.ok(!article.includes('group-hover:text-[#C8A661]'));
    assert.ok(article.includes('text-[#1B7A78]'));
  });

  it('tooltip / methodology / portfolio small teal text uses the passing teal', () => {
    for (const rel of [
      'src/components/CleanbiScoreInfoTooltip.tsx',
      'src/components/PerformanceScoreInfoTooltip.tsx',
      'src/components/CleanbiMethodologyModal.tsx',
      'src/components/PortfolioSummaryCards.tsx',
    ]) {
      const src = read(rel);
      // The changed small-text patterns are gone (icons/bar/border uses of
      // #1D8F8C in these files are graphics and deliberately remain).
      assert.ok(!src.includes('font-semibold text-[#1D8F8C]'), `${rel} still has small #1D8F8C text`);
      assert.ok(!src.includes('hover:text-[#1D8F8C]'), `${rel} still has #1D8F8C hover text`);
      assert.ok(!src.includes("'text-[#1D8F8C] font-medium'"), `${rel} still has #1D8F8C label text`);
      assert.ok(!src.includes("toneClass: 'text-[#1D8F8C]'"), `${rel} still has #1D8F8C grade text`);
      assert.ok(src.includes('#1B7A78'), `${rel} should use #1B7A78 for that text`);
    }
    const scoreTooltip = read('src/components/CleanbiScoreInfoTooltip.tsx');
    assert.ok(!scoreTooltip.includes('text-[#1D8F8C]'), 'score tooltip has no #1D8F8C text left at all');
  });

  it('dark-surface brand colors are preserved (they pass on navy)', () => {
    // BlogArticle dark CLEANBI grader + dark sidebar keep gold/teal.
    assert.ok(article.includes('text-[#C8A661]'), 'dark-surface gold text must stay');
    assert.ok(article.includes('text-[#2BB5B2]'), 'dark-surface teal text must stay');
    // Marketplace hero/strip gold on navy must stay.
    const marketplace = read('src/components/marketplace/MarketplaceView.tsx');
    assert.ok(marketplace.includes('text-[#C8A661]'), 'marketplace dark gold text must stay');
    // Resources dark book spotlight keeps gold.
    assert.ok(resources.includes('text-[#C8A661]'), 'resources dark gold text must stay');
  });

  it('icons keep their brand colors (graphic accents are out of scope)', () => {
    assert.ok(resources.includes('text-[#1D8F8C] shrink-0'), 'icon color should be untouched');
  });
});

describe('a11y — image loading and dimensions (CLS)', () => {
  it('Marketplace listing card image is lazy with explicit 4:3 dimensions', () => {
    const src = read('src/components/marketplace/MarketplaceView.tsx');
    assert.match(src, /src=\{listing\.images\[0\]\}[\s\S]{0,200}width=\{800\}[\s\S]{0,120}height=\{600\}[\s\S]{0,120}loading="lazy"/);
  });

  it('ResourcesBlog lead image stays eager with dimensions; grid cards are lazy with dimensions', () => {
    const src = read('src/components/ResourcesBlogView.tsx');
    assert.match(src, /src=\{leadImage\.src\}[\s\S]{0,200}width=\{1600\}[\s\S]{0,120}height=\{900\}[\s\S]{0,120}loading="eager"/);
    assert.match(src, /src=\{imgMeta\.src\}[\s\S]{0,200}width=\{1200\}[\s\S]{0,120}height=\{675\}[\s\S]{0,120}loading="lazy"/);
  });

  it('BlogArticle hero stays eager with dimensions; related cards are lazy with dimensions', () => {
    const src = read('src/components/BlogArticleView.tsx');
    assert.match(src, /src=\{heroImage\.src\}[\s\S]{0,200}width=\{1600\}[\s\S]{0,120}height=\{900\}[\s\S]{0,120}loading="eager"/);
    assert.match(src, /src=\{relImg\.src\}[\s\S]{0,200}width=\{1200\}[\s\S]{0,120}height=\{675\}[\s\S]{0,120}loading="lazy"/);
  });
});

describe('a11y — modal focus management', () => {
  it('ProPaywallModal uses the shared focus trap (which provides Escape)', () => {
    const src = read('src/components/ProPaywallModal.tsx');
    assert.match(src, /useFocusTrap/);
    assert.match(src, /ref=\{dialogRef\}/);
  });

  it('PdfPacketUnlockModal uses the shared focus trap instead of its Escape-only listener', () => {
    const src = read('src/components/PdfPacketUnlockModal.tsx');
    assert.match(src, /useFocusTrap/);
    assert.match(src, /ref=\{dialogRef\}/);
    assert.ok(!src.includes("e.key === 'Escape'"), 'redundant Escape-only listener should be gone');
  });

  it('the shared hook restores focus and handles Escape', () => {
    const src = read('src/lib/useFocusTrap.ts');
    assert.match(src, /previouslyFocused/);
    assert.match(src, /Escape/);
  });

  it('every remaining modal family uses the shared focus trap', () => {
    const modalFiles = [
      'src/components/AnalysisExportModal.tsx',
      'src/components/BlindTeaserPdfModal.tsx',
      'src/components/BulkLocationImportModal.tsx',
      'src/components/CleanbiMethodologyModal.tsx',
      'src/components/CleanbiVideoModal.tsx',
      'src/components/ConfidentialBovModal.tsx',
      'src/components/CreditPackModal.tsx',
      'src/components/DossierPdfPreviewModal.tsx',
      'src/components/GrandStageExitsModal.tsx',
      'src/components/MachineQrCodeModal.tsx',
      'src/components/SendBovEmailModal.tsx',
      'src/components/SideBySideStoreComparisonModal.tsx',
      'src/components/TeamOtpAuthModal.tsx',
      'src/components/TemplateCheckoutModal.tsx',
      'src/components/TemplatePreviewModal.tsx',
      'src/components/UnderwritingSheetPdfModal.tsx',
      'src/components/WebhookSettingsModal.tsx',
      'src/components/WorkspaceConfirmModal.tsx',
      'src/components/ExcelVaultSection.tsx',
      'src/components/marketplace/NdaSignatureModal.tsx',
      'src/components/marketplace/PublishListingModal.tsx',
      'src/components/marketplace/SmartMatchMandateModal.tsx',
      'src/components/diagnostics/LiveQrScannerModal.tsx',
    ];
    for (const rel of modalFiles) {
      const src = read(rel);
      assert.match(src, /useFocusTrap/, `${rel} should use the shared focus trap`);
      assert.match(src, /ref=\{dialogRef\}/, `${rel} should attach dialogRef to its dialog`);
    }
  });
});

describe('leftovers — FacilityEngineeringSuite ASSUMED defaults', () => {
  const suite = read('src/components/FacilityEngineeringSuite.tsx');

  it('labels pre-filled defaults ASSUMED with the shared badge styling', () => {
    assert.match(suite, /AssumedBadge/);
    assert.match(suite, />\s*ASSUMED\s*<\/span>/);
    assert.match(suite, /bg-amber-100 border border-amber-300/);
  });

  it('drives the badges from equality with the shipped defaults + deal-sync state', () => {
    assert.match(suite, /washerFleetAssumed/);
    assert.match(suite, /dryerFleetAssumed/);
    assert.match(suite, /waterParamsAssumed/);
    assert.match(suite, /dryerParamsAssumed/);
    assert.match(suite, /agitatorAssumed/);
    assert.match(suite, /fleetCountsEqual\(washerFleet, DEFAULT_WASHER_FLEET\)/);
    assert.match(suite, /fleetCountsEqual\(dryerFleet, DEFAULT_DRYER_FLEET\)/);
    assert.match(suite, /setFleetFromDeal\(true\)/);
    assert.match(suite, /setFleetFromDeal\(false\)/);
  });
});

describe('leftovers — billingNotice is rendered', () => {
  it('BillingNoticeBanner renders the notice with dismiss + urgent alert role', () => {
    const banner = read('src/components/BillingNoticeBanner.tsx');
    assert.match(banner, /data-testid="billing-notice-banner"/);
    assert.match(banner, /notice\.message/);
    assert.match(banner, /past_due/);
    assert.match(banner, /Dismiss billing notification/);
  });

  it('the gated tool surfaces destructure and render billingNotice', () => {
    for (const rel of [
      'src/components/CalculatorsView.tsx',
      'src/components/CleanbiView.tsx',
      'src/pages/DueDiligencePage.tsx',
      'src/pages/FaultCodesHubPage.tsx',
      'src/pages/StoreCommandPage.tsx',
    ]) {
      const src = read(rel);
      assert.match(src, /billingNotice/, `${rel} should destructure billingNotice`);
      assert.match(
        src,
        /<BillingNoticeBanner notice=\{billingNotice\} \/>/,
        `${rel} should render BillingNoticeBanner`
      );
    }
  });
});
