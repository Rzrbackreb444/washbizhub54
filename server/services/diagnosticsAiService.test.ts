import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectSafetyHazardsFromText,
  mapBrandStringToProfileId,
  matchCatalogErrorCodes,
  matchEquipmentModel,
  photoDiagnosisRequestSchema,
  symptomDiagnosisRequestSchema,
} from './diagnosticsAiService.ts';

test('matchCatalogErrorCodes links detected Speed Queen Er_dL code directly to catalog slug', () => {
  const matches = matchCatalogErrorCodes({
    codes: ['Er_dL'],
    brand: 'Speed Queen',
  });
  assert.ok(matches.length >= 1);
  assert.equal(matches[0].slug, 'speed-queen-er-dl');
});

test('matchEquipmentModel resolves Speed Queen SC40 to 2025 equipment catalog pricing', () => {
  const matched = matchEquipmentModel('Speed Queen', 'SC40');
  assert.ok(matched, 'Expected SC40 to match catalog');
  assert.equal(matched.brandId, 'speed_queen');
  assert.ok(matched.replacementCostUsd > 1000);
});

test('detectSafetyHazardsFromText flags gas and electrical hazards accurately', () => {
  const dryerHazards = detectSafetyHazardsFromText('Dryer gas burner not igniting, sail switch fault', 'dryer');
  assert.ok(dryerHazards.includes('gas'));

  const washerHazards = detectSafetyHazardsFromText('240V inverter VFD fault and rear bearing rumble', 'washer');
  assert.ok(washerHazards.includes('electrical'));
  assert.ok(washerHazards.includes('mechanical'));
});

test('Zod schemas reject malformed photo and symptom payloads', () => {
  const badPhoto = photoDiagnosisRequestSchema.safeParse({
    imageData: 'too-short',
    mimeType: 'image/jpeg',
  });
  assert.equal(badPhoto.success, false);

  const badMime = photoDiagnosisRequestSchema.safeParse({
    imageData: 'a'.repeat(128),
    mimeType: 'application/pdf',
  });
  assert.equal(badMime.success, false);

  const badSymptom = symptomDiagnosisRequestSchema.safeParse({
    symptom: 'hi',
  });
  assert.equal(badSymptom.success, false);

  assert.equal(mapBrandStringToProfileId('Dexter Laundry'), 'dexter');
  assert.equal(mapBrandStringToProfileId('Continental Girbau'), 'continental_girbau');
});
