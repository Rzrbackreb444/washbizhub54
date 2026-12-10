import test from 'node:test';
import assert from 'node:assert/strict';
import { US_STATE_CODES } from '../schemas/underwritingIntel.ts';
import {
  US_STATE_MARKET_CALIBRATION,
  classifyLocalVendCeiling,
  deriveUtilityAuditThresholds,
  getStateMarketCalibration,
  getStateUtilityProfile,
  resolveStateCodeFromZip,
  resolveUsStateCode,
} from './usMarketCalibration.ts';

test('US_STATE_MARKET_CALIBRATION covers all 50 U.S. states + DC with realistic positive bounds', () => {
  assert.equal(US_STATE_CODES.length, 51);
  for (const code of US_STATE_CODES) {
    const cal = US_STATE_MARKET_CALIBRATION[code];
    assert.ok(cal, `Missing calibration row for ${code}`);
    assert.equal(cal.stateCode, code);
    assert.ok(cal.stateName.length >= 4, `Invalid stateName for ${code}`);
    assert.ok(cal.baselineRenterPct >= 28 && cal.baselineRenterPct <= 68, `${code} renterPct out of range`);
    assert.ok(cal.baselineMedianIncome >= 50_000 && cal.baselineMedianIncome <= 115_000, `${code} income out of range`);
    assert.ok(cal.hud2BrFmrBaseline >= 900 && cal.hud2BrFmrBaseline <= 2_800, `${code} HUD FMR out of range`);
    assert.ok(cal.attendantWageUsd >= 14 && cal.attendantWageUsd <= 23, `${code} wage out of range`);
    assert.ok(cal.retailNnnRentPerSqFt >= 14 && cal.retailNnnRentPerSqFt <= 46, `${code} NNN rent out of range`);
    assert.ok(cal.typicalReCapRatePct >= 6.0 && cal.typicalReCapRatePct <= 8.25, `${code} cap rate out of range`);
    assert.ok(cal.activeSbaBuyers >= 15, `${code} activeSbaBuyers too low`);
    assert.ok(cal.hotMetros.length >= 2, `${code} missing hotMetros`);

    // Every single state resolves cleanly via abbreviation AND full state name
    assert.equal(resolveUsStateCode(code), code);
    assert.equal(resolveUsStateCode(`100 Main St, ${cal.hotMetros[0]}, ${code}`), code);
    assert.equal(resolveUsStateCode(`100 Main St, ${cal.hotMetros[0]}, ${cal.stateName}`), code);

    // Every single state maps cleanly to official EIA tariffs
    const util = getStateUtilityProfile(code);
    assert.equal(util.stateCode, code);
    assert.ok(util.electricCentsPerKwh >= 8 && util.electricCentsPerKwh <= 45);
    assert.ok(util.gasDollarsPerMcf >= 5 && util.gasDollarsPerMcf <= 45);
  }
});

test('resolveUsStateCode and resolveStateCodeFromZip accurately resolve abbreviations, full names, and bare 5-digit ZIP codes nationwide', () => {
  assert.equal(resolveUsStateCode('1420 Bardstown Rd, Louisville, KY 40204'), 'KY');
  assert.equal(resolveUsStateCode('Lexington, Kentucky'), 'KY');
  assert.equal(resolveUsStateCode('40204'), 'KY');
  assert.equal(resolveUsStateCode('90210'), 'CA');
  assert.equal(resolveUsStateCode('10001'), 'NY');
  assert.equal(resolveUsStateCode('96815'), 'HI');
  assert.equal(resolveUsStateCode('72903'), 'AR');
  assert.equal(resolveUsStateCode('58102'), 'ND');
  assert.equal(resolveUsStateCode('20001'), 'DC');
  assert.equal(resolveUsStateCode('25301'), 'WV');
  assert.equal(resolveUsStateCode('02116'), 'MA');
  assert.equal(resolveUsStateCode('99501'), 'AK');
  assert.equal(resolveStateCodeFromZip('33139'), 'FL');
  assert.equal(resolveStateCodeFromZip('80202'), 'CO');
  assert.equal(resolveStateCodeFromZip('98101'), 'WA');
  // Must not confuse street suffixes or city names containing another state name
  assert.equal(resolveUsStateCode('410 Main St, Charleston, West Virginia'), 'WV');
  assert.equal(resolveUsStateCode('500 Oak Dr, District of Columbia'), 'DC');
  assert.equal(resolveUsStateCode('100 Main St, Kansas City, Missouri'), 'MO');
  assert.equal(resolveUsStateCode('200 Market St, Washington, Pennsylvania'), 'PA');
});

test('deriveUtilityAuditThresholds protects high-tariff coastal markets while keeping low-tariff leak discipline sharp', () => {
  const kyProfile = getStateUtilityProfile('KY');
  const caProfile = getStateUtilityProfile('CA');
  const hiProfile = getStateUtilityProfile('HI');
  const flProfile = getStateUtilityProfile('FL');

  assert.equal(kyProfile.tariffTier, 'Low Tariff');
  assert.equal(caProfile.tariffTier, 'High Tariff');
  assert.equal(hiProfile.tariffTier, 'High Tariff');
  assert.equal(flProfile.tariffTier, 'Moderate Tariff');

  const lowT = deriveUtilityAuditThresholds(kyProfile.tariffTier);
  const modT = deriveUtilityAuditThresholds(flProfile.tariffTier);
  const highT = deriveUtilityAuditThresholds(caProfile.tariffTier);

  assert.equal(lowT.lowFloorPct, 12);
  assert.equal(lowT.leakCeilingPct, 27);
  assert.equal(modT.lowFloorPct, 14);
  assert.equal(modT.leakCeilingPct, 28);
  assert.equal(highT.lowFloorPct, 15);
  assert.equal(highT.efficientCeilingPct, 26);
  assert.equal(highT.leakCeilingPct, 31);
});

test('classifyLocalVendCeiling evaluates local pricing power relative to state HUD 2BR FMR baseline', () => {
  // Louisville KY ($1,380 vs $1,160 KY baseline = 1.19x -> Premium!)
  assert.equal(
    classifyLocalVendCeiling({ hudTwoBrFmr: 1_380, medianIncome: 62_000, stateCode: 'KY' }),
    'Premium'
  );
  // Secondary KY city ($1,120 vs $1,160 KY baseline = 0.97x -> Strong)
  assert.equal(
    classifyLocalVendCeiling({ hudTwoBrFmr: 1_120, medianIncome: 55_000, stateCode: 'KY' }),
    'Strong'
  );
  // High-cost coastal metro ($2,400 CA -> Premium)
  assert.equal(
    classifyLocalVendCeiling({ hudTwoBrFmr: 2_400, medianIncome: 95_000, stateCode: 'CA' }),
    'Premium'
  );
  // Rural WV baseline lookup works cleanly
  const wv = getStateMarketCalibration('Charleston, WV 25301');
  assert.equal(wv?.stateCode, 'WV');
  assert.equal(wv?.marketArchetype, 'rural_regional');
});

test('Top-120 U.S. Metro / CBSA overlays cleanly separate intra-state wages, NNN rents, cap rates, and municipal water tariffs', () => {
  const nyc = getStateMarketCalibration('10001');
  const buffalo = getStateMarketCalibration('Buffalo, NY 14202');
  assert.ok(nyc && buffalo);
  assert.ok(nyc.attendantWageUsd > buffalo.attendantWageUsd);
  assert.ok(nyc.retailNnnRentPerSqFt > buffalo.retailNnnRentPerSqFt * 1.5);
  assert.ok(nyc.typicalReCapRatePct < buffalo.typicalReCapRatePct);

  const sf = getStateMarketCalibration('San Francisco, CA 94107');
  const fresno = getStateMarketCalibration('Fresno, CA 93721');
  assert.ok(sf && fresno);
  assert.ok(sf.attendantWageUsd > fresno.attendantWageUsd);
  assert.ok(sf.hud2BrFmrBaseline > fresno.hud2BrFmrBaseline * 1.5);
  assert.ok((sf.waterSewerPerCcfUsd ?? 0) > (fresno.waterSewerPerCcfUsd ?? 0));

  const seattle = getStateMarketCalibration('Seattle, WA 98101');
  const spokane = getStateMarketCalibration('Spokane, WA 99201');
  assert.ok(seattle && spokane);
  assert.ok(seattle.attendantWageUsd > spokane.attendantWageUsd);
  assert.ok((seattle.waterSewerPerCcfUsd ?? 0) > (spokane.waterSewerPerCcfUsd ?? 0));

  const chicago = getStateMarketCalibration('Chicago, IL 60606');
  const peoria = getStateMarketCalibration('Peoria, IL 61602');
  assert.ok(chicago && peoria);
  assert.ok(chicago.retailNnnRentPerSqFt > peoria.retailNnnRentPerSqFt);

  // State-locked city matching: Portland OR must never collide with Portland ME
  const portlandOr = getStateMarketCalibration('Portland, OR 97205');
  const portlandMe = getStateMarketCalibration('Portland, ME 04101');
  assert.equal(portlandOr?.stateCode, 'OR');
  assert.equal(portlandMe?.stateCode, 'ME');
  assert.notEqual(portlandOr?.metroName, portlandMe?.metroName);
});

