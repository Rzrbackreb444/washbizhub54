import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPreviewFlagsToAuditState,
  buildFunnelHandoffUrl,
  parseFunnelHandoffParams,
  PREVIEW_TRAP_TO_AUDIT_ITEM_ID,
} from './funnel-handoff.ts';
import { createDefaultAuditState } from '../engines/due-diligence-auditor.ts';

test('buildFunnelHandoffUrl and parseFunnelHandoffParams round-trip full 3-tool deal state safely', () => {
  const url = buildFunnelHandoffUrl('/due-diligence', {
    address: '2100 Ross Ave, Dallas, TX 75201',
    askingPrice: 485_000,
    annualGrossRevenue: 312_000,
    monthlyRent: 4_800,
    downPaymentPercent: 20,
    sbaRatePercent: 10.25,
    capexDeduction: 95_000,
    previewFlags: ['lease', 'water_pnl'],
  });

  assert.ok(url.startsWith('/due-diligence?'));
  const query = url.slice(url.indexOf('?'));
  const parsed = parseFunnelHandoffParams(query);

  assert.equal(parsed.address, '2100 Ross Ave, Dallas, TX 75201');
  assert.equal(parsed.askingPrice, 485_000);
  assert.equal(parsed.annualGrossRevenue, 312_000);
  assert.equal(parsed.monthlyRent, 4_800);
  assert.equal(parsed.downPaymentPercent, 20);
  assert.equal(parsed.sbaRatePercent, 10.25);
  assert.equal(parsed.capexDeduction, 95_000);
  assert.deepEqual(parsed.previewFlags, ['lease', 'water_pnl']);
});

test('parseFunnelHandoffParams supports legacy simulator params and strips unsafe characters/out-of-range values', () => {
  const parsed = parseFunnelHandoffParams(
    '?label=<script>Store</script>&price=550000&gross=360000&rent=5200&down=999&rate=2&flags=lease,invalid_trap'
  );
  assert.equal(parsed.address, 'scriptStore/script');
  assert.equal(parsed.askingPrice, 550_000);
  assert.equal(parsed.annualGrossRevenue, 360_000);
  assert.equal(parsed.monthlyRent, 5_200);
  assert.equal(parsed.downPaymentPercent, undefined);
  assert.equal(parsed.sbaRatePercent, undefined);
  assert.deepEqual(parsed.previewFlags, ['lease']);
});

test('applyPreviewFlagsToAuditState pre-flags canonical 19-point items while preserving existing field notes', () => {
  const base = createDefaultAuditState();
  for (const itemId of Object.values(PREVIEW_TRAP_TO_AUDIT_ITEM_ID)) {
    assert.ok(base[itemId], `Mapped item ID "${itemId}" must exist in due-diligence-auditor.ts`);
  }

  base[PREVIEW_TRAP_TO_AUDIT_ITEM_ID.lease].fieldNote = 'Seller confirmed 6 yrs left';
  const merged = applyPreviewFlagsToAuditState(base, ['lease', 'equipment', 'competition']);

  assert.equal(merged[PREVIEW_TRAP_TO_AUDIT_ITEM_ID.lease].status, 'flagged');
  assert.equal(merged[PREVIEW_TRAP_TO_AUDIT_ITEM_ID.lease].fieldNote, 'Seller confirmed 6 yrs left');
  assert.equal(merged[PREVIEW_TRAP_TO_AUDIT_ITEM_ID.equipment].status, 'flagged');
  assert.equal(merged[PREVIEW_TRAP_TO_AUDIT_ITEM_ID.competition].status, 'flagged');
  assert.equal(merged[PREVIEW_TRAP_TO_AUDIT_ITEM_ID.mechanicals].status, 'unverified');
});
