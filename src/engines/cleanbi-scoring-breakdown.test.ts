import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLEANBI_BASE_SCORE,
  computeCleanbiScoreBreakdown,
  describePortfolioStoreCleanbi,
} from './cleanbi-scoring-breakdown';
import { computeEnrichedCleanbiGrade } from '../../server/cleanbi-maps';
import { evaluateAddressFreeGrade } from './cleanbi-free-grade';

test('computeCleanbiScoreBreakdown matches server computeEnrichedCleanbiGrade exactly', () => {
  const baseGrade = evaluateAddressFreeGrade('2100 Ross Ave, Dallas, TX 75201');
  const radiusCounts = { within1Mile: 1, within3Miles: 3, within5Miles: 9 };
  const census = {
    tractFips: '48113001900',
    stateFips: '48',
    countyFips: '113',
    tractCode: '001900',
    totalHousingUnits: 2400,
    renterOccupiedUnits: 1632,
    renterOccupiedPct: 68.0,
    medianHouseholdIncome: 62000,
    avgHouseholdSize: 2.3,
    vintage: 'ACS 2023 5-Year',
    source: 'census_acs_live' as const,
  };

  const serverGrade = computeEnrichedCleanbiGrade(
    '2100 Ross Ave, Dallas, TX 75201',
    baseGrade,
    radiusCounts,
    [
      {
        placeId: 'p1',
        name: 'Downtown Wash',
        formattedAddress: '2000 Bryan St, Dallas, TX',
        distanceMiles: 0.6,
        rating: 4.3,
        userRatingCount: 110,
        businessStatus: 'OPERATIONAL',
        lat: 32.78,
        lng: -96.79,
      },
    ],
    census
  );

  const breakdown = computeCleanbiScoreBreakdown({
    displayedScore: serverGrade.score,
    renterDensityPercent: serverGrade.renterDensityPercent,
    medianHouseholdIncome: serverGrade.medianHouseholdIncome,
    radiusCounts,
    competitorsWithin1_5Miles: serverGrade.competitorsWithin1_5Miles,
    estimatedPopulation1Mile: serverGrade.estimatedPopulation1Mile,
    avgHouseholdSize: census.avgHouseholdSize,
    liveSources: { googleMaps: true, censusAcs: true },
    hasLiveLookup: true,
  });

  assert.equal(breakdown.baseScore, CLEANBI_BASE_SCORE);
  assert.equal(breakdown.computedScore, serverGrade.score);
  assert.equal(breakdown.displayedGrade, serverGrade.grade);
  assert.equal(breakdown.isManualOverride, false);

  const weightSum = breakdown.factors.reduce((sum, f) => sum + f.variableWeightPct, 0);
  assert.equal(weightSum, 100);

  const renterFactor = breakdown.factors.find((f) => f.id === 'renter_density');
  const incomeFactor = breakdown.factors.find((f) => f.id === 'median_income');
  const compFactor = breakdown.factors.find((f) => f.id === 'competition');
  assert.equal(renterFactor?.pointsEarned, 22);
  assert.equal(incomeFactor?.pointsEarned, 14);
  assert.equal(compFactor?.pointsEarned, 12);
});

test('computeCleanbiScoreBreakdown flags manual slider override and negative saturation penalty', () => {
  const breakdown = computeCleanbiScoreBreakdown({
    displayedScore: 91,
    renterDensityPercent: 40,
    medianHouseholdIncome: 112000,
    radiusCounts: { within1Mile: 6, within3Miles: 14, within5Miles: 20 },
    estimatedPopulation1Mile: 15000,
    liveSources: { googleMaps: true, censusAcs: true },
    hasLiveLookup: true,
  });

  // 54 base + 8 renter + 5 income - 5 competition + 0 pop = 62
  assert.equal(breakdown.rawTotal, 62);
  assert.equal(breakdown.computedScore, 62);
  assert.equal(breakdown.computedGrade, 'C');
  assert.equal(breakdown.isManualOverride, true);
  assert.equal(breakdown.displayedGrade, 'A');
});

test('describePortfolioStoreCleanbi accurately describes underwriting baseline provenance', () => {
  const provenance = describePortfolioStoreCleanbi({
    cleanbiScore: 88,
    status: 'active',
    machineCount: 40,
    operationalCount: 38,
    monthlyRent: 3600,
    monthlyRevenue: 24000,
    rentToRevenuePercent: 15.0,
  });

  assert.equal(provenance.sourceType, 'store_underwriting_model');
  assert.equal(provenance.gradeLabel, 'A-');
  assert.equal(provenance.rows.length, 3);
  assert.equal(provenance.rows[0].deltaLabel, '+8 pts');
  assert.equal(provenance.rows[2].deltaLabel, '+6 pts');
});
