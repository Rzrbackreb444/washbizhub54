/**
 * Monetization-clarity guards ("Everything 95+" program, themed PR
 * "monetization-clarity"; external audit scored monetization 16/20:
 * "free-preview paywalls and multi-surface upsells still compete on the
 * same screen").
 *
 * Rule pinned here: ONE primary purchase path per surface. Duplicate paths
 * to the SAME product are demoted or removed; distinct offers stay, and a
 * product's only purchase path is never removed. These are source scans,
 * matching the style of tests/branded-price.test.ts and
 * tests/transaction-feedback.test.ts.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

describe('monetization clarity — /pricing credit packs have one path per pack', () => {
  const pricing = read('src/components/PricingPageView.tsx');

  it('the duplicate Direct Stripe Link CTA is gone from the pack cards', () => {
    assert.doesNotMatch(pricing, /pricing-payment-link-/);
    assert.doesNotMatch(pricing, /Direct Stripe Link/);
    assert.doesNotMatch(pricing, /buildCreditPackPaymentLinkUrl/);
  });

  it('the duplicate Express QR purchase card is gone from /pricing', () => {
    assert.doesNotMatch(pricing, /pricing-credit-pack-qr-card/);
    assert.doesNotMatch(pricing, /Open 15-Grade Stripe Link/);
  });

  it('the single primary CTA per pack remains (modal when signed out, checkout when signed in)', () => {
    assert.match(pricing, /openCreditPackModal\(/);
    assert.match(pricing, /startCreditPackCheckout\(pack\.id, '\/pricing#credit-packs'\)/);
  });

  it('the PR #17 credit sync notice banner still renders on /pricing', () => {
    assert.match(pricing, /creditSyncNotice/);
    assert.match(pricing, /data-testid="pricing-credit-sync-banner"/);
  });

  it('the removed QR/Express paths still live inside CreditPackModal (paths moved, not deleted)', () => {
    const modal = read('src/components/CreditPackModal.tsx');
    assert.match(modal, /credit-pack-payment-link-/);
    assert.match(modal, /CREDIT_PACKS\.pack_15\.qrImageUrl/);
  });
});

describe('monetization clarity — /templates value ladder is informational only', () => {
  const page = read('src/pages/TemplatesPage.tsx');
  const ladderStart = page.indexOf('{/* 3-Way Value Ladder');
  const ladderEnd = page.indexOf('{/* Already Purchased');
  assert.ok(ladderStart >= 0 && ladderEnd > ladderStart, 'value ladder markers found');
  const ladder = page.slice(ladderStart, ladderEnd);

  it('ladder CTAs for Vault / Pro / Business Plan no longer open checkout', () => {
    assert.doesNotMatch(ladder, /setCheckoutTierId\('template_operator_vault'\)/);
    assert.doesNotMatch(ladder, /setCheckoutTierId\('pro_monthly'\)/);
    assert.doesNotMatch(ladder, /setCheckoutTierId\('template_business_plan'\)/);
  });

  it('ladder comparison CTAs anchor back to the hero offer card instead', () => {
    assert.ok(
      (ladder.match(/href="#templates-offers"/g) ?? []).length >= 3,
      'expected at least 3 anchor links back to the hero offer card in the ladder'
    );
    assert.match(page, /id="templates-offers"/);
  });

  it('the Buyer Bundle keeps its checkout CTA in the ladder (its only purchase path on this page)', () => {
    assert.match(ladder, /setCheckoutTierId\('buyer_bundle'\)/);
  });

  it('the hero offer card remains the purchase section for Vault and Pro', () => {
    assert.match(page, /data-testid="templates-hero-buy-vault"/);
    const hero = page.slice(page.indexOf('id="templates-offers"'), ladderStart);
    assert.match(hero, /setCheckoutTierId\('template_operator_vault'\)/);
    assert.match(hero, /setCheckoutTierId\('pro_monthly'\)/);
  });

  it('individual workbook Buy CTAs stay (distinct products)', () => {
    assert.match(page, /data-testid=\{`template-buy-\$\{workbook\.id\}`\}/);
    assert.match(page, /setCheckoutTierId\(singleTier\)/);
  });
});

describe('monetization clarity — PdfPacketUnlockModal has one primary option', () => {
  const modal = read('src/components/PdfPacketUnlockModal.tsx');

  it('the Acquisition Memo (scoped to this deal) is the designated recommended option', () => {
    assert.match(modal, /data-testid="pdf-unlock-recommended-option"/);
    assert.match(modal, /Recommended for this deal/);
  });

  it('the recommended memo button carries the single filled-gold primary style', () => {
    const memoBtn = modal.slice(modal.indexOf('data-testid="pdf-unlock-memo-btn"'));
    assert.match(memoBtn.slice(0, 800), /bg-\[#C8A661\]/);
  });

  it('the Pro and credit-pack buttons are demoted to secondary outline styling', () => {
    const proBtn = modal.slice(modal.indexOf('data-testid="pdf-unlock-pro-btn"'));
    assert.doesNotMatch(proBtn.slice(0, 800), /bg-\[#C8A661\]/);
    assert.match(proBtn.slice(0, 800), /border border-slate-600/);
    const packBtn = modal.slice(modal.indexOf('data-testid="pdf-unlock-credit-pack-btn"'));
    assert.match(packBtn.slice(0, 800), /border border-slate-600/);
  });

  it('no option was removed and every handoff into the second modal is intact', () => {
    assert.match(modal, /onChooseCreditPack\(\)/);
    assert.match(modal, /onChooseAcquisitionMemo\(\)/);
    assert.match(modal, /onChooseProPlan\(\)/);
    assert.match(modal, /data-testid="pdf-unlock-credit-pack-btn"/);
    assert.match(modal, /data-testid="pdf-unlock-memo-btn"/);
    assert.match(modal, /data-testid="pdf-unlock-pro-btn"/);
  });
});

describe('monetization clarity — BOV results keep one primary CTA + primary export visible', () => {
  const view = read('src/components/BovValuationCalculatorView.tsx');

  it('the primary row (PDF packet export + Nick CTA) renders before the More-actions menu', () => {
    const pdfIdx = view.indexOf('data-testid="bov-download-pdf"');
    const nickIdx = view.indexOf('data-testid="bov-primary-cta-nick"');
    const menuIdx = view.indexOf('data-testid="bov-more-actions-btn"');
    assert.ok(pdfIdx >= 0 && nickIdx > pdfIdx, 'primary row order');
    assert.ok(menuIdx > nickIdx, 'More-actions menu follows the primary row');
  });

  it('the More-actions menu carries the "More ways to use this valuation" label', () => {
    assert.match(view, /data-testid="bov-more-actions-btn"/);
    assert.match(view, /aria-haspopup="menu"/);
    assert.match(view, /role="menu"[^>]*aria-label="More ways to use this valuation"|aria-label="More ways to use this valuation"[^>]*role="menu"/);
    assert.match(view, /moreActionsOpen/);
  });

  it('every demoted action still exists exactly once, inside the menu region', () => {
    const menuStart = view.indexOf('data-testid="bov-more-actions-btn"');
    const menuEnd = view.indexOf('data-testid="bov-shared-link-banner"');
    assert.ok(menuStart >= 0 && menuEnd > menuStart, 'menu region markers found');
    const menu = view.slice(menuStart, menuEnd);
    for (const testid of [
      'bov-export-xlsx-btn',
      'bov-export-csv-btn',
      'bov-send-any-recipient-cta',
      'bov-copy-shareable-link-btn',
      'bov-copy-crm-summary-btn',
      'bov-load-deal-simulator',
      'bov-gse-crm-intake-cta',
    ]) {
      assert.ok(
        menu.includes(`data-testid="${testid}"`),
        `${testid} should live inside the More-actions menu`
      );
      assert.equal(
        (view.match(new RegExp(`data-testid="${testid}"`, 'g')) ?? []).length,
        1,
        `${testid} should appear exactly once in the view`
      );
    }
  });

  it('menu actions keep their original handlers (functionality moved, not removed)', () => {
    assert.match(view, /handleDownloadExcel\(\)/);
    assert.match(view, /handleDownloadCsv\(\)/);
    assert.match(view, /handleCopyShareableBovLink/);
    assert.match(view, /handleCopyCrmSummary/);
    assert.match(view, /handleLoadIntoDealSimulator\(\)/);
    assert.match(view, /setSendBovModalOpen\(true\)/);
  });
});
