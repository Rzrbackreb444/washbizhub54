import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXCEL_VAULT_BUNDLES,
  EXCEL_VAULT_DELIVERY_FILENAMES,
  EXCEL_VAULT_WORKBOOKS,
  getExcelBundleBySku,
  getExcelWorkbookByCode,
  getExcelWorkbookBySku,
} from './excel-vault-catalog.ts';

/**
 * Manifest test: the commercial SKU map (washbizhub-vault-sku-map.csv —
 * the source of truth that carries the live Stripe Payment Link IDs) is
 * reconciled against the in-repo catalog AND against the actual .xlsx
 * files in private/workbooks/. If a delivered file goes missing, a price
 * drifts, a bundle's contents change, or a buy link stops matching the
 * map, this test fails.
 *
 * One KNOWN, deliberate exception (do not "fix" it silently):
 *  - cleanbi-location-scorecard (XLS-03): the map's free product is the
 *    WBH-03 .xlsx scorecard; the site card's free download is the 1-page
 *    PDF, so the catalog title/blurb/filename describe the PDF. The .xlsx
 *    is still delivered (bundles + free download endpoint).
 *
 * Resolved: the full-vault display price. The map and the live Stripe
 * Payment Link both charge $199; the site once displayed $99. Nick ruled
 * (Dec 24, 2026) the display must match the charge, so the catalog now
 * pins $199 and the price assertion below is uniform for every bundle.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const csvPath = path.join(here, 'washbizhub-vault-sku-map.csv');
const privateWorkbooksDir = path.join(repoRoot, 'private', 'workbooks');

interface SkuMapRow {
  sku: string;
  code: string;
  name: string;
  priceUsd: number;
  type: string;
  files: string[];
  stripePaymentLinkId: string;
  stripePaymentLinkUrl: string;
  roles: string[];
  blurb: string;
}

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  const header = rows[0];
  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    header.forEach((h, idx) => {
      obj[h.trim()] = (r[idx] ?? '').trim();
    });
    return obj;
  });
}

const skuMap: SkuMapRow[] = parseCsv(fs.readFileSync(csvPath, 'utf8')).map((r) => ({
  sku: r.sku,
  code: r.code,
  name: r.name,
  priceUsd: Number(r.price_usd),
  type: r.type,
  files: r.files.split(/\s+/).filter(Boolean),
  stripePaymentLinkId: r.stripe_payment_link_id,
  stripePaymentLinkUrl: r.stripe_payment_link_url,
  roles: r.roles.split(/\s+/).filter(Boolean),
  blurb: r.blurb,
}));

test('SKU map contains 13 singles and 4 bundles', () => {
  assert.equal(skuMap.length, 17);
  assert.equal(skuMap.filter((r) => r.type === 'single').length, 13);
  assert.equal(skuMap.filter((r) => r.type === 'bundle').length, 4);
});

test('Every single in the SKU map matches the catalog (price, links, roles, delivery file)', () => {
  for (const row of skuMap.filter((r) => r.type === 'single')) {
    const wb = getExcelWorkbookBySku(row.sku);
    assert.ok(wb, `Catalog is missing SKU ${row.sku}`);
    assert.equal(wb.priceDollars, row.priceUsd, `Price drift for ${row.sku}`);
    assert.equal(wb.stripePaymentLinkId, row.stripePaymentLinkId || null, `Plink ID drift for ${row.sku}`);
    assert.equal(wb.stripePaymentLinkUrl, row.stripePaymentLinkUrl || null, `Plink URL drift for ${row.sku}`);
    assert.deepEqual([...wb.roles].sort(), [...row.roles].sort(), `Role drift for ${row.sku}`);
    // The delivered file for the SKU is exactly the file named in the map
    assert.deepEqual(row.files, [EXCEL_VAULT_DELIVERY_FILENAMES[row.sku]], `Delivery file drift for ${row.sku}`);
    if (row.sku === 'cleanbi-location-scorecard') {
      // Known exception #2: catalog title/blurb describe the free PDF.
      assert.ok(wb.title.startsWith(row.name), 'XLS-03 catalog title must start with the map name');
    } else {
      assert.equal(wb.title, row.name, `Name drift for ${row.sku}`);
      assert.equal(wb.blurb, row.blurb, `Blurb drift for ${row.sku}`);
      assert.equal(wb.filename, row.files[0], `Filename drift for ${row.sku}`);
    }
    // Map code WBH-NN and display code XLS-NN share the same number
    assert.equal(wb.code, row.code.replace(/^WBH-/, 'XLS-'), `Code number drift for ${row.sku}`);
  }
  // No catalog workbook exists that the map does not know about
  assert.equal(EXCEL_VAULT_WORKBOOKS.length, 13);
});

test('Every bundle in the SKU map matches the catalog (contents, links, price)', () => {
  for (const row of skuMap.filter((r) => r.type === 'bundle')) {
    const bundle = getExcelBundleBySku(row.sku);
    assert.ok(bundle, `Catalog is missing bundle ${row.sku}`);
    assert.equal(bundle.name, row.name, `Bundle name drift for ${row.sku}`);
    assert.equal(bundle.stripePaymentLinkId, row.stripePaymentLinkId);
    assert.equal(bundle.stripePaymentLinkUrl, row.stripePaymentLinkUrl);
    if (row.sku === 'full-vault') {
      // Known exception: the site pitch is the longer, still-accurate
      // form ("…vault workbooks (2,690 live Excel formulas)…"); the map
      // blurb is the short form. Both strings pinned so any drift fails.
      assert.equal(row.blurb, 'All thirteen workbooks in one download.');
      assert.equal(
        bundle.pitch,
        'All thirteen vault workbooks (2,690 live Excel formulas) in one download.'
      );
    } else {
      assert.equal(bundle.pitch, row.blurb, `Bundle pitch drift for ${row.sku}`);
    }
    // Constituent files in the map ↔ constituent display codes in the catalog
    const mapCodes = row.files.map((f) => f.slice(0, 6).replace(/^WBH-/, 'XLS-'));
    assert.deepEqual([...bundle.codes].sort(), [...mapCodes].sort(), `Bundle contents drift for ${row.sku}`);
    for (const code of bundle.codes) {
      assert.ok(getExcelWorkbookByCode(code), `Bundle ${row.sku} references unknown code ${code}`);
    }
    // Price must match the map for EVERY bundle — the display price is
    // what Stripe charges (Nick's ruling, Dec 24, 2026; full-vault $199).
    assert.equal(bundle.priceDollars, row.priceUsd, `Bundle price drift for ${row.sku}`);
  }
  assert.equal(EXCEL_VAULT_BUNDLES.length, 4);
});

test('Every delivered .xlsx file in the SKU map exists in private/workbooks/', () => {
  const expected = new Set<string>();
  for (const row of skuMap) {
    for (const f of row.files) expected.add(f);
  }
  assert.equal(expected.size, 13);
  for (const filename of expected) {
    const diskPath = path.join(privateWorkbooksDir, filename);
    assert.ok(fs.existsSync(diskPath), `Missing delivered file: private/workbooks/${filename}`);
    const stat = fs.statSync(diskPath);
    assert.ok(stat.size > 5000, `Delivered file looks truncated: ${filename} (${stat.size} bytes)`);
    // .xlsx is a zip archive — verify the PK signature so a corrupt or
    // wrong-format file can never silently ship again.
    const fd = fs.openSync(diskPath, 'r');
    const sig = Buffer.alloc(2);
    fs.readSync(fd, sig, 0, 2, 0);
    fs.closeSync(fd);
    assert.equal(sig.toString('latin1'), 'PK', `Delivered file is not a valid xlsx/zip: ${filename}`);
  }
});
