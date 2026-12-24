import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  getOperatorWorkbookById,
  getPublicOperatorWorkbooks,
  OPERATOR_VAULT_BUNDLE,
  OPERATOR_WORKBOOKS,
  PARTNER_MENU_WORKBOOK,
  PUBLIC_WORKBOOK_IDS,
  resolveUnlockedWorkbookIdsForTier,
} from './operator-workbooks';

test('paid PDF workbooks live strictly inside private/workbooks (never public/assets/aistudio) while free scorecard remains public', () => {
  for (const wb of OPERATOR_WORKBOOKS) {
    if (wb.audience === 'public') {
      assert.ok(wb.privateAssetFilename?.endsWith('.pdf'), `Missing privateAssetFilename for ${wb.id}`);
      const privatePath = path.resolve(process.cwd(), 'private', 'workbooks', wb.privateAssetFilename);
      assert.ok(fs.existsSync(privatePath), `Missing private PDF asset on disk for ${wb.id}: ${privatePath}`);
      const stat = fs.statSync(privatePath);
      assert.ok(stat.size > 10_000, `Private PDF asset unexpectedly small for ${wb.id}: ${stat.size} bytes`);

      // Must NEVER exist inside public/assets/aistudio
      const leakedPublicPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', wb.privateAssetFilename);
      assert.equal(
        fs.existsSync(leakedPublicPath),
        false,
        `Paid PDF ${wb.privateAssetFilename} must NOT exist under public/assets/aistudio`
      );
    } else {
      assert.ok(
        wb.pdfPath.startsWith('/assets/aistudio/') && wb.pdfPath.endsWith('.pdf'),
        `Invalid pdfPath format for ${wb.id}: ${wb.pdfPath}`
      );
      const diskPath = path.resolve(process.cwd(), 'public', wb.pdfPath.slice(1));
      assert.ok(fs.existsSync(diskPath), `Missing PDF asset on disk for ${wb.id}: ${diskPath}`);
    }
  }

  // Free CLEANBI Scorecard must remain publicly accessible
  const freeScorecardPath = path.resolve(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'CLEANBI_Location_Scorecard_Free_c62fe7da.pdf'
  );
  assert.ok(fs.existsSync(freeScorecardPath), 'Free CLEANBI scorecard must remain in public/assets/aistudio');
});

test('workbook catalog has unique IDs and unique asset paths (no duplicate assets)', () => {
  const ids = new Set(OPERATOR_WORKBOOKS.map((w) => w.id));
  const paths = new Set(OPERATOR_WORKBOOKS.map((w) => w.privateAssetFilename || w.pdfPath));
  assert.equal(ids.size, OPERATOR_WORKBOOKS.length);
  assert.equal(paths.size, OPERATOR_WORKBOOKS.length);

  for (const wb of OPERATOR_WORKBOOKS) {
    const assetRef = wb.privateAssetFilename || wb.pdfPath;
    assert.ok(
      !assetRef.includes('Worksheet_1_89e3b295'),
      'Duplicate Equipment Planning Worksheet PDF must not be registered'
    );
    assert.ok(
      !assetRef.includes('The_Laundromat_Doctrine_FULL_DRAFT'),
      'Unpublished 312-page book draft PDF must not be registered for public download'
    );
  }
});

test('public operator workbooks strictly return the 3 finished workbooks and exclude admin broker partner PDF', () => {
  const publicWorkbooks = getPublicOperatorWorkbooks();
  assert.equal(publicWorkbooks.length, 3);
  assert.deepEqual(
    publicWorkbooks.map((w) => w.id),
    ['business-plan-master', 'startup-budget-calculator', 'equipment-planning-worksheet']
  );
  assert.ok(
    publicWorkbooks.every((w) => w.audience === 'public'),
    'Every public workbook must have audience="public"'
  );
  assert.equal(PARTNER_MENU_WORKBOOK.audience, 'admin-broker');
  assert.equal(
    getOperatorWorkbookById('specialty-partner-menu').pdfPath,
    '/assets/aistudio/WashBizHub___Laundromat_Specialty_Partner_Menu_ecae70a5.pdf'
  );
});

test('commercial workbook pricing, Vault bundle savings, and TOC metadata are consistent', () => {
  const publicWorkbooks = getPublicOperatorWorkbooks();
  const sumPrice = publicWorkbooks.reduce((acc, wb) => acc + wb.priceDollars, 0);
  const sumPages = publicWorkbooks.reduce((acc, wb) => acc + wb.pageCount, 0);

  assert.equal(getOperatorWorkbookById('business-plan-master').priceDollars, 49);
  assert.equal(getOperatorWorkbookById('startup-budget-calculator').priceDollars, 39);
  assert.equal(getOperatorWorkbookById('equipment-planning-worksheet').priceDollars, 39);
  assert.equal(sumPrice, 127);
  assert.equal(sumPages, 53);

  assert.equal(OPERATOR_VAULT_BUNDLE.priceDollars, 99);
  assert.equal(OPERATOR_VAULT_BUNDLE.individualTotalDollars, 127);
  assert.equal(OPERATOR_VAULT_BUNDLE.savingsDollars, 28);
  assert.equal(OPERATOR_VAULT_BUNDLE.totalPages, 53);
  assert.equal(OPERATOR_VAULT_BUNDLE.totalSections, 37);

  for (const wb of publicWorkbooks) {
    assert.ok(wb.tableOfContents.length >= 3, `${wb.id} must have >= 3 TOC parts`);
    assert.ok(wb.sampleInsights.length >= 3, `${wb.id} must have >= 3 sample insights`);
    assert.ok(wb.pricingTierId, `${wb.id} must bind to a Stripe pricingTierId`);
  }
});

test('resolveUnlockedWorkbookIdsForTier maps single SKUs, Vault, Buyer Bundle, and Pro/Elite accurately', () => {
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('template_business_plan'), [
    'business-plan-master',
  ]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('template_startup_budget'), [
    'startup-budget-calculator',
  ]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('template_equipment_planner'), [
    'equipment-planning-worksheet',
  ]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('template_operator_vault'), [
    ...PUBLIC_WORKBOOK_IDS,
  ]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('buyer_bundle'), [...PUBLIC_WORKBOOK_IDS]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('pro_monthly'), [...PUBLIC_WORKBOOK_IDS]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('pro_annual'), [...PUBLIC_WORKBOOK_IDS]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('broker_elite'), [...PUBLIC_WORKBOOK_IDS]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('broker_elite_annual'), [
    ...PUBLIC_WORKBOOK_IDS,
  ]);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('free_grade'), []);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('full_cleanbi'), []);
  assert.deepEqual(resolveUnlockedWorkbookIdsForTier('unknown_tier'), []);
});
