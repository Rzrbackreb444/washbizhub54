import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXCEL_VAULT_BUNDLES,
  EXCEL_VAULT_TOTAL_FORMULAS,
  EXCEL_VAULT_WORKBOOKS,
  filterExcelVaultByRole,
  getExcelWorkbookByCode,
} from './excel-vault-catalog.ts';

test('Excel Vault catalog contains all 13 WBH-01..WBH-13 workbooks with accurate formula total', () => {
  assert.equal(EXCEL_VAULT_WORKBOOKS.length, 13);
  assert.equal(EXCEL_VAULT_TOTAL_FORMULAS, 2738);
  const codes = EXCEL_VAULT_WORKBOOKS.map((w) => w.code);
  assert.equal(codes[0], 'WBH-01');
  assert.equal(codes[12], 'WBH-13');
});

test('Every paid Excel workbook and every bundle has a verified Stripe Payment Link URL', () => {
  for (const wb of EXCEL_VAULT_WORKBOOKS) {
    if (wb.priceDollars > 0) {
      assert.ok(
        wb.stripePaymentLinkUrl?.startsWith('https://buy.stripe.com/'),
        `Missing Stripe Payment Link for ${wb.code}`
      );
      assert.ok(wb.tabs.length >= 2, `Expected tabs for ${wb.code}`);
      assert.ok(wb.steps.length >= 3, `Expected steps for ${wb.code}`);
    } else {
      assert.equal(wb.code, 'WBH-03');
    }
  }

  assert.equal(EXCEL_VAULT_BUNDLES.length, 4);
  for (const bundle of EXCEL_VAULT_BUNDLES) {
    assert.ok(bundle.stripePaymentLinkUrl.startsWith('https://buy.stripe.com/'));
    const computedIndividual = bundle.codes.reduce(
      (sum, code) => sum + (getExcelWorkbookByCode(code)?.priceDollars ?? 0),
      0
    );
    assert.equal(
      bundle.individualTotalDollars,
      computedIndividual,
      `Bundle ${bundle.sku} individual total mismatch`
    );
    assert.equal(
      bundle.savingsDollars,
      computedIndividual - bundle.priceDollars,
      `Bundle ${bundle.sku} savings mismatch`
    );
  }
});

test('filterExcelVaultByRole returns matching role workbooks', () => {
  assert.equal(filterExcelVaultByRole('all').length, 13);
  assert.equal(filterExcelVaultByRole('buy').length, 5);
  assert.equal(filterExcelVaultByRole('build').length, 5);
  assert.equal(filterExcelVaultByRole('run').length, 6);
  assert.equal(filterExcelVaultByRole('sell').length, 2);
  assert.equal(filterExcelVaultByRole('invest').length, 2);
});
