import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AADVANTAGE_DISTRIBUTOR_URL,
  AMAZON_ASSOCIATES_TAG,
  FIELD_TECH_AMAZON_TOOLKIT,
  buildAmazonPartsSearchUrl,
  getPartCrossReference,
  getPartOrderLinks,
  resolveOemPartsResource,
} from './oem-parts-links.ts';

describe('oem-parts-links service guy parts & distributor helpers', () => {
  it('builds Amazon Associates search URLs tagged with nicholaskreme-20', () => {
    const url = buildAmazonPartsSearchUrl('Speed Queen F808214P door lock solenoid');
    assert.ok(url.startsWith('https://www.amazon.com/s?k='));
    assert.ok(url.includes(`tag=${AMAZON_ASSOCIATES_TAG}`));
    assert.ok(url.includes('F808214P'));
    for (const item of FIELD_TECH_AMAZON_TOOLKIT) {
      assert.ok(item.url.includes(`tag=${AMAZON_ASSOCIATES_TAG}`));
    }
  });

  it('returns actionable AAdvantage distributor, OEM catalog, and Amazon links for diagnosed parts', () => {
    const links = getPartOrderLinks({
      brand: 'Speed Queen',
      partName: 'Door Lock Solenoid Assembly',
      partNumber: 'F808214P',
      machineType: 'washer',
    });
    assert.equal(links.distributorOrderUrl, AADVANTAGE_DISTRIBUTOR_URL);
    assert.equal(links.oemCatalogUrl, 'https://parts.alliancelaundry.com/');
    assert.ok(links.amazonSearchUrl.includes('tag=nicholaskreme-20'));
    assert.equal(links.isUniversalWearPart, true);
  });

  it('provides cross-reference interchange data for Alliance and Dexter commercial parts', () => {
    const alliance = getPartCrossReference({
      brand: 'Speed Queen',
      partName: 'Drain Valve Assembly',
      partNumber: 'F8406301',
    });
    assert.ok(alliance.interchangeBrands.includes('Huebsch'));
    assert.ok(alliance.crossReferenceTip.includes('F8406301'));
    assert.ok(alliance.recommendedTools.length >= 2);

    const dexter = resolveOemPartsResource('Dexter');
    assert.equal(dexter.partsPortalUrl, 'https://www.dexter.com/support/parts/');
  });
});
