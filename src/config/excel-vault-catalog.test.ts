import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXCEL_VAULT_BUNDLES,
  EXCEL_VAULT_TOTAL_FORMULAS,
  EXCEL_VAULT_WORKBOOKS,
  filterExcelVaultByRole,
  getExcelWorkbookByCode,
  resolveExcelVaultPurchaseFromPaymentLinkId,
} from './excel-vault-catalog.ts';

test('Excel Vault catalog contains all 13 XLS-01..XLS-13 workbooks with accurate formula total', () => {
  assert.equal(EXCEL_VAULT_WORKBOOKS.length, 13);
  assert.equal(EXCEL_VAULT_TOTAL_FORMULAS, 2690);
  const codes = EXCEL_VAULT_WORKBOOKS.map((w) => w.code);
  assert.equal(codes[0], 'XLS-01');
  assert.equal(codes[12], 'XLS-13');
});

test('Excel Vault display codes never collide with the PDF workbook WBH- codes', () => {
  // TemplatesPage sells three PDF workbooks as WBH-01 / WBH-02 / WBH-03.
  // Every Excel Vault product must use the distinct XLS- scheme.
  for (const wb of EXCEL_VAULT_WORKBOOKS) {
    assert.match(wb.code, /^XLS-\d{2}$/, `Excel code ${wb.code} must use the XLS- scheme`);
    assert.ok(!wb.filename.startsWith('WBH-'), `Excel filename ${wb.filename} must not use a WBH- code`);
  }
  for (const bundle of EXCEL_VAULT_BUNDLES) {
    for (const code of bundle.codes) {
      assert.match(code, /^XLS-\d{2}$/);
      assert.ok(getExcelWorkbookByCode(code), `Bundle ${bundle.sku} references unknown code ${code}`);
    }
  }
});

test('The free CLEANBI scorecard is honestly labeled as the PDF that is actually delivered', () => {
  const free = EXCEL_VAULT_WORKBOOKS.filter((wb) => wb.priceDollars === 0);
  assert.equal(free.length, 1);
  assert.equal(free[0].code, 'XLS-03');
  assert.equal(free[0].stripePaymentLinkUrl, null);
  assert.ok(free[0].title.includes('PDF'), 'Free scorecard title must say PDF');
  assert.ok(free[0].filename.endsWith('.pdf'), 'Free scorecard filename must be the delivered PDF');
  assert.equal(free[0].formulas, 0, 'A PDF has no live formulas to claim');
});

test('resolveExcelVaultPurchaseFromPaymentLinkId identifies Excel workbooks and bundles only', () => {
  const paid = EXCEL_VAULT_WORKBOOKS.find((wb) => wb.sku === 'pro-forma-investor-returns')!;
  assert.deepEqual(resolveExcelVaultPurchaseFromPaymentLinkId(paid.stripePaymentLinkId), {
    kind: 'workbook',
    sku: 'pro-forma-investor-returns',
    code: 'XLS-07',
    title: paid.title,
  });
  const fullVault = EXCEL_VAULT_BUNDLES.find((b) => b.sku === 'full-vault')!;
  assert.deepEqual(resolveExcelVaultPurchaseFromPaymentLinkId(fullVault.stripePaymentLinkId), {
    kind: 'bundle',
    sku: 'full-vault',
    name: 'The Full Vault',
  });
  assert.equal(resolveExcelVaultPurchaseFromPaymentLinkId('plink_unknown'), null);
  assert.equal(resolveExcelVaultPurchaseFromPaymentLinkId(null), null);
  assert.equal(resolveExcelVaultPurchaseFromPaymentLinkId(''), null);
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
      assert.equal(wb.code, 'XLS-03');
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
