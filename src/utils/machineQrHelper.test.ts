import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMachineFaultCodesUrl,
  generateMachineQrDataUrl,
  inferEquipmentBrandIdFromLabel,
  inferFaultCodeBrandFromLabel,
  MOCK_QR_SCAN_PRESETS,
  parseMachineQrSearchParams,
  parseScannedQrPayload,
  queryFaultCodesForScannedMachine,
} from './machineQrHelper.ts';
import { PUBLIC_ERROR_CODES } from '../config/error-code-slugs.ts';

test('Infers exact Fault Codes Hub OEM brand and valuation brand ID from tracked machine labels', () => {
  assert.equal(inferFaultCodeBrandFromLabel('Speed Queen SC40 #01', 'Washer'), 'Speed Queen');
  assert.equal(inferEquipmentBrandIdFromLabel('Speed Queen SC40 #01'), 'speed_queen');

  assert.equal(inferFaultCodeBrandFromLabel('Dexter T-600 Express #04', 'Washer'), 'Dexter');
  assert.equal(inferEquipmentBrandIdFromLabel('Dexter T-600 Express #04'), 'dexter');

  assert.equal(inferFaultCodeBrandFromLabel('Huebsch 30lb Stack Dryer #12', 'Dryer'), 'Huebsch');
  assert.equal(inferFaultCodeBrandFromLabel('Continental Girbau EH060', 'Washer'), 'Continental Girbau');
  assert.equal(inferFaultCodeBrandFromLabel('Card Reader #02', 'Payment Terminal'), 'Nayax');
});

test('Builds mobile deep-link URL and round-trips query parameters cleanly', () => {
  const url = buildMachineFaultCodesUrl(
    {
      id: 'eq-sq-01',
      label: 'Speed Queen SC40 #01',
      category: 'Washer',
      capacity: '40 lb',
      locationName: 'Fort Smith Main St',
      serialNumber: '2110003250',
    },
    'https://washbizhub.com'
  );

  assert.ok(url.startsWith('https://washbizhub.com/error-codes?'));
  const parsedUrl = new URL(url);
  const ctx = parseMachineQrSearchParams(parsedUrl.search);
  assert.ok(ctx !== null);
  assert.equal(ctx!.brand, 'Speed Queen');
  assert.equal(ctx!.machineLabel, 'Speed Queen SC40 #01');
  assert.equal(ctx!.machineType, 'Washer');
  assert.equal(ctx!.capacity, '40 lb');
  assert.equal(ctx!.locationName, 'Fort Smith Main St');
  assert.equal(ctx!.serialNumber, '2110003250');
  assert.equal(ctx!.machineId, 'eq-sq-01');
});

test('Generates a real scannable PNG data URL QR matrix', async () => {
  const dataUrl = await generateMachineQrDataUrl(
    'https://washbizhub.com/error-codes?brand=Dexter&machine=T-600+%2304',
    240
  );
  assert.ok(dataUrl.startsWith('data:image/png;base64,'));
  assert.ok(dataUrl.length > 400);
});

test('parseScannedQrPayload decodes WashBizHub stickers, JSON tags, and raw OEM strings and queries matching fault codes', () => {
  // 1. WashBizHub generated machine QR URL
  const wbhUrl = buildMachineFaultCodesUrl(
    {
      id: 'eq-sq-01',
      label: 'Speed Queen SC40 #01',
      category: 'Washer',
      capacity: '40 lb',
      locationName: 'Fort Smith Main St',
      serialNumber: '2110003250',
    },
    'https://washbizhub.com'
  );
  const parsedWbh = parseScannedQrPayload(wbhUrl);
  assert.ok(parsedWbh !== null);
  assert.equal(parsedWbh!.sourceKind, 'washbizhub_machine_qr');
  assert.equal(parsedWbh!.context.brand, 'Speed Queen');
  assert.equal(parsedWbh!.context.serialNumber, '2110003250');

  const sqFaults = queryFaultCodesForScannedMachine(parsedWbh!, PUBLIC_ERROR_CODES, { limit: 8 });
  assert.ok(sqFaults.length > 0);
  assert.ok(sqFaults.every((f) => f.manufacturer === 'Speed Queen'));

  // 2. JSON tag payload
  const parsedJson = parseScannedQrPayload(
    JSON.stringify({ brand: 'Dexter', machine: 'T-600 #04', type: 'Washer', serial: 'W1.482910' })
  );
  assert.ok(parsedJson !== null);
  assert.equal(parsedJson!.sourceKind, 'json_tag');
  assert.equal(parsedJson!.context.brand, 'Dexter');
  assert.equal(parsedJson!.context.serialNumber, 'W1.482910');

  const dexFaults = queryFaultCodesForScannedMachine(parsedJson!, PUBLIC_ERROR_CODES, { limit: 8 });
  assert.ok(dexFaults.length > 0);
  assert.ok(dexFaults.every((f) => f.manufacturer === 'Dexter'));

  // 3. Raw OEM cabinet text with embedded serial and fault token
  const parsedRaw = parseScannedQrPayload('Speed Queen SC40 Washer 40 lb S/N: 2110003250 Er_dL');
  assert.ok(parsedRaw !== null);
  assert.equal(parsedRaw!.sourceKind, 'oem_text_tag');
  assert.equal(parsedRaw!.context.brand, 'Speed Queen');
  assert.equal(parsedRaw!.context.machineType, 'Washer');
  assert.equal(parsedRaw!.context.serialNumber, '2110003250');
  assert.equal(parsedRaw!.detectedFaultToken, 'Er_dL');

  const prioritized = queryFaultCodesForScannedMachine(parsedRaw!, PUBLIC_ERROR_CODES, { limit: 5 });
  assert.ok(prioritized.length > 0);
  assert.equal(prioritized[0].code.toLowerCase(), 'er_dl');
});

test('MOCK_QR_SCAN_PRESETS all decode cleanly and match catalog fault codes without camera hardware', () => {
  assert.ok(MOCK_QR_SCAN_PRESETS.length >= 4);
  const seenKinds = new Set<string>();
  for (const preset of MOCK_QR_SCAN_PRESETS) {
    const parsed = parseScannedQrPayload(preset.rawPayload);
    assert.ok(parsed !== null, `Preset ${preset.id} failed to parse`);
    seenKinds.add(parsed!.sourceKind);
    const matches = queryFaultCodesForScannedMachine(parsed!, PUBLIC_ERROR_CODES, { limit: 6 });
    assert.ok(matches.length > 0, `Preset ${preset.id} returned no catalog fault codes`);
    assert.equal(
      matches[0].manufacturer,
      preset.brand,
      `Preset ${preset.id} top fault code manufacturer mismatch`
    );
  }
  assert.ok(seenKinds.has('washbizhub_fault_url'));
  assert.ok(seenKinds.has('washbizhub_machine_qr'));
  assert.ok(seenKinds.has('json_tag'));
  assert.ok(seenKinds.has('oem_text_tag'));
});

