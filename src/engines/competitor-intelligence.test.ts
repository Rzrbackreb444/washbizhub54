import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCompetitorIntelligence } from './competitor-intelligence';

test('analyzeCompetitorIntelligence never invents rivals, ratings or complaint shares without a live scan', () => {
  const report = analyzeCompetitorIntelligence({
    address: '2100 Ross Ave, Dallas, TX 75201',
    competitorsWithin1_5Miles: 4,
    renterDensityPercent: 67,
    medianHouseholdIncome: 58_000,
  });

  // The count came from a real scan upstream, so it is reported as given.
  assert.equal(report.freePreview.nearbyCount1_5Mi, 4);
  assert.equal(report.isLive, true);
  // No live pins: no named rivals, no average rating and no complaint percentages.
  assert.equal(report.rivals.length, 0);
  assert.equal(report.freePreview.avgGoogleRating, null);
  assert.equal(report.freePreview.topComplaintTheme, null);
  assert.equal(report.freePreview.topComplaintSharePct, null);
  assert.equal(report.radiusCounts, null);
  // Complaint themes are a checklist to read rival reviews against, never measured shares.
  assert.equal(report.sentimentBreakdown.length, 5);
  assert.ok(report.sentimentBreakdown.every((c) => c.negativeSharePct === null));
  assert.equal(report.howToBeatPlaybook.length, 4);
});

test('analyzeCompetitorIntelligence reports an unscanned address as not live', () => {
  const report = analyzeCompetitorIntelligence({ address: '2100 Ross Ave, Dallas, TX 75201' });
  assert.equal(report.isLive, false);
  assert.equal(report.threatTier, 'Not Scanned');
  assert.equal(report.freePreview.nearbyCount1_5Mi, null);
  assert.equal(report.rivals.length, 0);
  assert.match(report.freePreview.plainEnglishSummary, /not been scanned/);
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
