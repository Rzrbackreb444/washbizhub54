import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anonymizeSamplePacketResult, redactSampleText } from './dealPacket.ts';
import { isProtectedPaidPdfRequestPath } from './templates.ts';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function fakeResult(): ParsedDealPacket {
  return {
    ok: true,
    parsedAtIso: '2026-12-14T00:00:00.000Z',
    modelUsed: 'gemini-4-hydrogen',
    filesProcessed: [
      { name: 'Lavanderia-Tek CIM (14 pages).pdf', detectedDocType: 'cim', summary: 'Lavanderia-Tek, LLC offering memo' },
      { name: 'Lavanderia_2025.pdf', detectedDocType: 'pnl', summary: '11-month P&L' },
      { name: 'Atlas Equipment & Construction Quote.pdf', detectedDocType: 'quote', summary: 'Atlas Equipment quote' },
    ],
    storeProfile: {
      storeName: 'Lavanderia-Tek, LLC',
      address: '123 Main St, Houston, TX 77001',
      city: 'Houston',
      state: 'TX',
      zipCode: '77001',
    },
    monthlyPnl: {},
    equipmentSchedule: {},
    discrepancies: [
      { severity: 'critical', title: 'CIM overstates EBITDA', detail: 'Lavanderia-Tek claims more than the P&L shows; Atlas Equipment quote is stale.' },
    ],
    plainEnglishVerdict: {
      headline: 'Lavanderia-Tek is overpriced',
      worthRightNowSummary: '',
      afterFixesSummary: '',
      replacementCostTakeaway: '',
      buyerBankPushback: [],
      topThreeMoves: [],
    },
    bovInputPatch: { locationQuery: '123 Main St, Houston, TX 77001', annualGrossRevenue: 354000 },
  } as unknown as ParsedDealPacket;
}

test('sample packet results never leak the seller name, vendor name or street address', () => {
  const out = anonymizeSamplePacketResult(fakeResult());
  const serialized = JSON.stringify(out);
  assert.doesNotMatch(serialized, /lavanderia/i);
  assert.doesNotMatch(serialized, /atlas/i);
  assert.doesNotMatch(serialized, /123 Main St/);
  assert.doesNotMatch(serialized, /Houston|77001/);
  assert.equal(out.storeProfile.storeName, 'Sample Texas Laundromat (anonymized)');
  assert.equal((out.storeProfile as unknown as Record<string, string>).state, 'TX');
  const patch = out.bovInputPatch as unknown as Record<string, unknown>;
  assert.equal(patch.locationQuery, 'TX', 'BOV hand-off keeps only the state');
  assert.equal(patch.annualGrossRevenue, 354000, 'financial inputs pass through untouched');
});

test('confidential sample packet PDFs live in private/, not public/', () => {
  for (const name of [
    'CIM__1__662a0342.pdf',
    'Lavanderia_2025__7__b9ff5fdc.pdf',
    'Estimate_including_construction_5f39d7b4.pdf',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, 'private/sample-packet', name)), `${name} missing from private/sample-packet`);
    assert.ok(!fs.existsSync(path.join(ROOT, 'public/assets/aistudio', name)), `${name} must not be in public/`);
  }
});

test('old public URLs of the confidential sample packet return 404 via the PDF guard', () => {
  assert.equal(isProtectedPaidPdfRequestPath('/assets/aistudio/CIM__1__662a0342.pdf').protected, true);
  assert.equal(isProtectedPaidPdfRequestPath('/assets/aistudio/Lavanderia_2025__7__b9ff5fdc.pdf').protected, true);
  assert.equal(isProtectedPaidPdfRequestPath('/assets/aistudio/CLEANBI_Location_Scorecard_Free_c62fe7da.pdf').protected, false);
});

test('free-text fields are scrubbed of every identifier in the sample PDFs and generic contact details', () => {
  const result = fakeResult();
  (result.discrepancies as unknown as Array<Record<string, string>>).push({
    severity: 'warning',
    title: 'Quote 2002410 is from 2020',
    detail:
      'Ship to 3401 Altamesa Blvd, Fort Worth, TX 76133. Call the owner at (817) 555-0142 or owner@example.com, see www.example.com. Second site: 125 Oak Street.',
  });
  const serialized = JSON.stringify(anonymizeSamplePacketResult(result));
  for (const leak of [/altamesa/i, /fort worth/i, /76133/, /2002410/, /555-0142/, /owner@example\.com/, /www\.example/, /125 Oak Street/]) {
    assert.doesNotMatch(serialized, leak);
  }
  assert.match(serialized, /\bTX\b/, 'state is kept for market context');
});

test('redaction leaves equipment specs and dollar figures intact', () => {
  const spec = 'HUEBSCH 20Lb washer-extractor, 200 G-force, 21 units at $6,417.00 = $134,757 total.';
  assert.equal(redactSampleText(spec), spec);
});
