import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCompetitorIntelligence } from './competitor-intelligence';

test('analyzeCompetitorIntelligence generates free preview and full 1/3/5-mile vulnerability matrix for sample Dallas address', () => {
  const report = analyzeCompetitorIntelligence({
    address: '2100 Ross Ave, Dallas, TX 75201',
    competitorsWithin1_5Miles: 4,
    renterDensityPercent: 67,
    medianHouseholdIncome: 58_000,
  });

  assert.equal(report.freePreview.nearbyCount1_5Mi, 4);
  assert.ok(
    report.freePreview.avgGoogleRating >= 3.0 && report.freePreview.avgGoogleRating <= 4.5,
    'Avg Google rating should be realistic'
  );
  assert.ok(
    report.freePreview.topComplaintTheme.includes('% of negative reviews'),
    'Top complaint theme must include percentage share'
  );
  assert.equal(report.sentimentBreakdown.length, 5);
  const totalShare = report.sentimentBreakdown.reduce((s, c) => s + c.negativeSharePct, 0);
  assert.ok(totalShare >= 98 && totalShare <= 102, `Expected sentiment shares ~100%, got ${totalShare}`);
  assert.ok(report.rivals.length >= 4);
  assert.equal(report.howToBeatPlaybook.length, 4);
});

test('analyzeCompetitorIntelligence preserves live Google Places competitor pins and radius counts when provided', () => {
  const report = analyzeCompetitorIntelligence({
    address: '4210 S Congress Ave, Austin, TX 78745',
    competitorsWithin1_5Miles: 2,
    radiusCounts: { within1Mile: 1, within3Miles: 4, within5Miles: 9 },
    liveCompetitors: [
      {
        placeId: 'place-1',
        name: 'South Congress Washateria',
        formattedAddress: '4100 S Congress Ave, Austin, TX',
        distanceMiles: 0.42,
        rating: 3.3,
        userRatingCount: 64,
        businessStatus: 'OPERATIONAL',
        lat: 30.22,
        lng: -97.76,
      },
      {
        placeId: 'place-2',
        name: 'St Elmo Coin Laundry',
        formattedAddress: '4500 S Congress Ave, Austin, TX',
        distanceMiles: 1.35,
        rating: 4.5,
        userRatingCount: 112,
        businessStatus: 'OPERATIONAL',
        lat: 30.21,
        lng: -97.77,
      },
    ],
  });

  assert.equal(report.radiusCounts.within1Mile, 1);
  assert.equal(report.radiusCounts.within3Miles, 4);
  assert.equal(report.radiusCounts.within5Miles, 9);
  assert.equal(report.rivals.length, 2);
  assert.equal(report.rivals[0].name, 'South Congress Washateria');
  assert.equal(report.rivals[0].isLiveGooglePin, true);
  assert.equal(report.rivals[0].radiusBand, '1 mi');
  assert.equal(report.rivals[0].threatLevel, 'Vulnerable');
  assert.equal(report.rivals[1].radiusBand, '3 mi');
  assert.equal(report.rivals[1].threatLevel, 'High');
  assert.equal(report.freePreview.avgGoogleRating, 3.9);
});
