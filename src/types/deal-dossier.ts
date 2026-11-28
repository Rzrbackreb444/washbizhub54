import type { CrmSyncStatus } from '../engines/broker-underwriting';
import type { CleanbiLiveLookupResponse } from './cleanbi-live';

export type DossierSourceStatus = 'live' | 'not_configured' | 'unavailable';

export interface DossierSourceEnvelope<T> {
  status: DossierSourceStatus;
  envKey: string;
  label: string;
  message: string;
  data: T | null;
}

export interface StreetViewReconData {
  imageDataUrl: string | null;
  available: boolean;
  captureDate: string | null;
  panoId: string | null;
  heading: number;
  googleMapsUrl: string;
}

export interface AerialViewReconData {
  satelliteImageDataUrl: string | null;
  aerialVideoUrl: string | null;
  aerialVideoState: string | null;
  googleMapsSatelliteUrl: string;
}

export interface SolarBuildingData {
  roofAreaSqFt: number;
  maxArrayPanelsCount: number;
  maxArrayAreaSqFt: number;
  yearlyEnergyKwh: number;
  estimatedAnnualUtilityOffsetUsd: number;
  imageryQuality: string;
  imageryDate: string | null;
}

export interface CensusDemographicsData {
  zipCode: string;
  totalPopulation: number;
  renterOccupiedPercent: number;
  medianHouseholdIncome: number;
  medianGrossRent: number;
  datasetYear: string;
}

export interface HudSafmrData {
  zipCode: string;
  areaName: string;
  year: string;
  efficiency: number;
  oneBr: number;
  twoBr: number;
  threeBr: number;
  fourBr: number;
}

export interface WalkScoreData {
  walkScore: number | null;
  walkDescription: string;
  transitScore: number | null;
  transitDescription: string;
  bikeScore: number | null;
  bikeDescription: string;
  wsLink: string | null;
}

export interface UtilityRatesData {
  utilityName: string;
  commercialElectricCentsKwh: number | null;
  residentialElectricCentsKwh: number | null;
  industrialElectricCentsKwh: number | null;
  sourceNote: string;
}

export interface AttomParcelData {
  apn: string | null;
  propertyType: string | null;
  buildingSqFt: number | null;
  lotSqFt: number | null;
  yearBuilt: number | null;
  assessedTotalValue: number | null;
  marketTotalValue: number | null;
  lastSalePrice: number | null;
  lastSaleDate: string | null;
}

export interface PerplexityResearchData {
  summary: string;
  retailNnnRentRange: string;
  parcelAndZoningNotes: string;
  localDemandSignals: string[];
  citations: string[];
}

export interface DossierReconResponse {
  checkedAt: string;
  inputAddress: string;
  formattedAddress: string;
  city: string;
  state: string;
  zipCode: string;
  coordinates: { lat: number; lng: number } | null;
  cleanbi: CleanbiLiveLookupResponse;
  staticMapDataUrl: string | null;
  streetView: DossierSourceEnvelope<StreetViewReconData>;
  aerialView: DossierSourceEnvelope<AerialViewReconData>;
  solar: DossierSourceEnvelope<SolarBuildingData>;
  census: DossierSourceEnvelope<CensusDemographicsData>;
  hudSafmr: DossierSourceEnvelope<HudSafmrData>;
  walkScore: DossierSourceEnvelope<WalkScoreData>;
  utilityRates: DossierSourceEnvelope<UtilityRatesData>;
  attomParcel: DossierSourceEnvelope<AttomParcelData>;
  perplexityResearch: DossierSourceEnvelope<PerplexityResearchData>;
}

export interface LiveCallBusinessInputs {
  askingPrice: number;
  monthlyGrossRevenue: number;
  monthlyWaterBill: number;
  monthlySewerBill: number;
  monthlyGasBill: number;
  monthlyElectricBill: number;
  monthlyBaseAndNnnRent: number;
  leaseYearsRemaining: number;
  leaseOptionYears: number;
  washerCount: number;
  dryerCount: number;
  avgEquipmentAgeYears: number;
  wdfMonthlyRevenue: number;
  monthlyPayroll: number;
  realEstateIncluded: boolean;
  estimatedRealEstateValue: number;
  avgWashVendPrice: number;
  waterRatePerKGal: number;
}

export type WaterAuditVerdict =
  | 'aligned'
  | 'overstated_risk'
  | 'understated_upside'
  | 'insufficient_data';

export type CapexRetoolRisk = 'low' | 'moderate' | 'high' | 'critical';

export interface LiveDossierUnderwriting {
  claimedAnnualGross: number;
  impliedMonthlyWaterGallons: number;
  impliedGallonsPerWash: number;
  impliedMonthlyWashCycles: number;
  waterImpliedMonthlyGross: number;
  waterImpliedAnnualGross: number;
  revenueDiscrepancyDollars: number;
  revenueDiscrepancyPercent: number;
  waterAuditVerdict: WaterAuditVerdict;
  waterAuditSummary: string;
  rentToRevenuePercent: number;
  rentHealth: 'healthy' | 'watch' | 'red_flag' | 'owner_occupied';
  totalMonthlyUtilities: number;
  utilityToRevenuePercent: number;
  annualRent: number;
  annualUtilities: number;
  annualPayroll: number;
  annualMaintenanceAndSupplies: number;
  verifiedAnnualSde: number;
  sdeMarginPercent: number;
  askingMultiple: number;
  downPaymentAmount: number;
  loanAmount: number;
  annualDebtService: number;
  sba7aDscr: number;
  dscrVerdict: 'bankable' | 'borderline' | 'cash_only';
  year1NetCashFlow: number;
  totalLeaseHorizonYears: number;
  capexRetoolRisk: CapexRetoolRisk;
  estimatedRetoolCost: number;
  capexSummary: string;
  underwritingFlags: string[];
}

export type StrategistMode = 'buyer' | 'seller' | 'exit_strategy' | 'consulting';

export interface StrategistKeyMetric {
  label: string;
  value: string;
  note: string;
}

export interface StrategistActionItem {
  title: string;
  impact: string;
  timeline: string;
  detail: string;
}

export interface StrategistOutput {
  mode: StrategistMode;
  headlineVerdict: string;
  executiveSummary: string;
  keyMetrics: StrategistKeyMetric[];
  actionPlan: StrategistActionItem[];
  negotiationPoints: string[];
  redFlags: string[];
  retoolRecommendation?: {
    verdict: 'expand' | 'right_size' | 'retool_dexter' | 'add_wdf' | 'walk_away';
    dexterMixSummary: string;
    estimatedBudgetRange: string;
    aadvantageQuoteUrl: string;
  };
  generatedAt: string;
  modelUsed: string;
}

export interface SavedBrokerDossier {
  id: string;
  address: string;
  formattedAddress: string;
  city: string;
  state: string;
  zipCode: string;
  crmSyncStatus: CrmSyncStatus;
  gseDealId: string;
  cleanbiGrade: string;
  cleanbiScore: number;
  askingPrice: number;
  claimedAnnualGross: number;
  verifiedAnnualSde: number;
  sba7aDscr: number;
  rentToRevenuePercent: number;
  capexRetoolRisk: CapexRetoolRisk;
  activeStrategyMode: StrategistMode;
  strategyHeadline: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}
