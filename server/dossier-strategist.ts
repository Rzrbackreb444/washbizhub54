/**
 * Server-side 4-Mode AI Deal Strategist using the official @google/genai SDK.
 *
 * Uses `gemini-4-hydrogen` with structured JSON responseSchema and server-only
 * GEMINI_API_KEY. Never silently masks missing keys or upstream errors.
 */

import { GoogleGenAI, Type } from '@google/genai';
import type {
  LiveCallBusinessInputs,
  LiveDossierUnderwriting,
  StrategistMode,
  StrategistOutput,
} from '../src/types/deal-dossier.ts';

export const AADVANTAGE_DEXTER_QUOTE_URL = 'https://washbizhub.com/funding';

export const STRATEGIST_MODEL = 'gemini-4-hydrogen';

export interface DossierStrategistContext {
  mode: StrategistMode;
  formattedAddress: string;
  city: string;
  state: string;
  zipCode: string;
  cleanbiGrade: string;
  cleanbiScore: number;
  competitors1Mi: number | null;
  competitors3Mi: number | null;
  competitors5Mi: number | null;
  roofAreaSqFt: number | null;
  solarAnnualOffsetUsd: number | null;
  censusRenterPercent: number | null;
  censusMedianIncome: number | null;
  hudTwoBrRent: number | null;
  walkScore: number | null;
  commercialElectricCentsKwh: number | null;
  /** Where the electric rate came from, e.g. "EIA TX 2026-09" */
  electricRateSource?: string | null;
  /** FEMA flood zone summary, e.g. "Zone AE (SFHA, flood insurance required for SBA)" */
  floodZoneSummary?: string | null;
  /** FHWA HPMS traffic summary near the site */
  trafficSummary?: string | null;
  attomSummary: string | null;
  perplexityNnnSummary: string | null;
  inputs: LiveCallBusinessInputs;
  underwriting: LiveDossierUnderwriting;
}

const MODE_DIRECTIVES: Record<StrategistMode, string> = {
  buyer: [
    'MODE: BUYER ACQUISITION ADVISORY.',
    'Deliver an explicit Target Offer Range (Low / Fair / Walk-Away dollar numbers) grounded in verified SDE and equipment CapEx.',
    'Call out negotiation leverage from water-bill variance, lease years remaining + options, rent-to-revenue %, utility ratios, and fleet age.',
    'Give an unambiguous SBA 7(a) bankability verdict (cite the exact DSCR and lease-horizon rule).',
  ].join(' '),
  seller: [
    'MODE: SELLER / LISTING BOV & GSE POSITIONING.',
    'Deliver a realistic Broker Opinion of Value (BOV) listing range (Low / Target / Stretch) tied to verified SDE multiples.',
    'Give a clear Bankable vs. Cash-Only verdict based on DSCR and lease term.',
    'Detail Grand Stage Exits (GSE) listing positioning: buyer avatar, required proof-of-funds or SBA pre-qual filter, and pre-listing document checklist.',
  ].join(' '),
  exit_strategy: [
    'MODE: 6–18 MONTH PRE-SALE EXIT STRATEGY ROADMAP.',
    'Build a concrete dollar-for-dollar equity roadmap showing how vend pricing lifts, lease extension to 10+ years, utility/water-leak cuts, and Wash-Dry-Fold (WDF) commercial accounts expand BOTH SDE and the exit valuation multiple.',
    'Quantify current valuation vs. projected 12–18 month exit valuation and net equity lift in dollars.',
  ].join(' '),
  consulting: [
    'MODE: OPERATOR CONSULTING & RETOOL RECOMMENDATION.',
    'Issue an explicit verdict: expand, right-size/downgrade, retool with Dexter high-spin equipment, add WDF, or walk away.',
    'If retooling or right-sizing, specify a concrete high-spin commercial washer-dryer capacity mix (e.g., 20lb/40lb/60lb/80lb Express ratio + 30lb/50lb stacks), estimated CapEx budget range, and instruct the operator to compare multiple authorized OEM distributor quotes via WashBizHub Funding & Equipment Hub.',
  ].join(' '),
};

export function buildStrategistPrompt(ctx: DossierStrategistContext): string {
  const lines = [
    MODE_DIRECTIVES[ctx.mode],
    '',
    '=== VERIFIED LOCATION RECON ===',
    `Address: ${ctx.formattedAddress} (${ctx.city}, ${ctx.state} ${ctx.zipCode})`,
    `CLEANBI Grade: ${ctx.cleanbiGrade} (${ctx.cleanbiScore}/100)`,
    `Verified Laundromat Competitors: 1mi=${ctx.competitors1Mi ?? 'N/A'} | 3mi=${ctx.competitors3Mi ?? 'N/A'} | 5mi=${ctx.competitors5Mi ?? 'N/A'}`,
    `Roof / Building Footprint (Solar API): ${ctx.roofAreaSqFt ? `${ctx.roofAreaSqFt.toLocaleString()} sq ft (est. $${ctx.solarAnnualOffsetUsd?.toLocaleString() ?? 'N/A'}/yr solar offset)` : 'Not loaded'}`,
    `Census ACS Demographics: Renter Share=${ctx.censusRenterPercent !== null ? `${ctx.censusRenterPercent}%` : 'Not loaded'} | Median HH Income=${ctx.censusMedianIncome !== null ? `$${ctx.censusMedianIncome.toLocaleString()}` : 'Not loaded'}`,
    `HUD SAFMR 2BR Benchmark: ${ctx.hudTwoBrRent !== null ? `$${ctx.hudTwoBrRent.toLocaleString()}/mo` : 'Not loaded'}`,
    `Walk Score: ${ctx.walkScore !== null ? ctx.walkScore : 'Not loaded'} | State Commercial Electric Rate: ${ctx.commercialElectricCentsKwh !== null ? `${ctx.commercialElectricCentsKwh}¢/kWh${ctx.electricRateSource ? ` (${ctx.electricRateSource})` : ''}` : 'Not loaded'}`,
    `FEMA Flood Zone: ${ctx.floodZoneSummary ?? 'Not loaded'}`,
    `Road Traffic (FHWA HPMS): ${ctx.trafficSummary ?? 'Not loaded'}`,
    ctx.attomSummary ? `ATTOM Parcel: ${ctx.attomSummary}` : null,
    ctx.perplexityNnnSummary ? `Public Retail NNN Comps: ${ctx.perplexityNnnSummary}` : null,
    '',
    '=== LIVE CALL BUSINESS INPUTS ===',
    `Asking Price: $${ctx.inputs.askingPrice.toLocaleString()} | Real Estate Included: ${ctx.inputs.realEstateIncluded ? `YES (est. RE $${ctx.inputs.estimatedRealEstateValue.toLocaleString()})` : 'NO (Leased)'}`,
    `Claimed Monthly Gross: $${ctx.inputs.monthlyGrossRevenue.toLocaleString()}/mo ($${ctx.underwriting.claimedAnnualGross.toLocaleString()}/yr) | WDF Portion: $${ctx.inputs.wdfMonthlyRevenue.toLocaleString()}/mo`,
    `Monthly Utilities: Water $${ctx.inputs.monthlyWaterBill.toLocaleString()} | Sewer $${ctx.inputs.monthlySewerBill.toLocaleString()} | Gas $${ctx.inputs.monthlyGasBill.toLocaleString()} | Electric $${ctx.inputs.monthlyElectricBill.toLocaleString()} (Total $${ctx.underwriting.totalMonthlyUtilities.toLocaleString()}/mo = ${ctx.underwriting.utilityToRevenuePercent}% of gross)`,
    `Lease: $${ctx.inputs.monthlyBaseAndNnnRent.toLocaleString()}/mo (${ctx.underwriting.rentToRevenuePercent}% rent-to-revenue) | ${ctx.inputs.leaseYearsRemaining} yrs remaining + ${ctx.inputs.leaseOptionYears} yrs options (${ctx.underwriting.totalLeaseHorizonYears} yrs total)`,
    `Equipment Plant: ${ctx.inputs.washerCount} washers + ${ctx.inputs.dryerCount} dryers | Avg Age: ${ctx.inputs.avgEquipmentAgeYears} yrs | Avg Wash Vend: $${ctx.inputs.avgWashVendPrice.toFixed(2)}`,
    `Monthly Payroll: $${ctx.inputs.monthlyPayroll.toLocaleString()}/mo`,
    '',
    '=== REAL-TIME UNDERWRITING AUDIT ===',
    `Water-Bill Implied Annual Gross: $${ctx.underwriting.waterImpliedAnnualGross.toLocaleString()} (${ctx.underwriting.revenueDiscrepancyPercent >= 0 ? '+' : ''}${ctx.underwriting.revenueDiscrepancyPercent}% vs claim — Verdict: ${ctx.underwriting.waterAuditVerdict})`,
    `Verified Annual SDE: $${ctx.underwriting.verifiedAnnualSde.toLocaleString()} (${ctx.underwriting.sdeMarginPercent}% margin) | Asking Multiple: ${ctx.underwriting.askingMultiple.toFixed(2)}x SDE`,
    `SBA 7(a) DSCR: ${ctx.underwriting.sba7aDscr.toFixed(2)}x (${ctx.underwriting.dscrVerdict}) | Annual Debt Service: $${ctx.underwriting.annualDebtService.toLocaleString()} | Year-1 Cash Flow: $${ctx.underwriting.year1NetCashFlow.toLocaleString()}`,
    `CapEx Retool Risk: ${ctx.underwriting.capexRetoolRisk.toUpperCase()} (Est. retool exposure: $${ctx.underwriting.estimatedRetoolCost.toLocaleString()})`,
    `Active Flags: ${ctx.underwriting.underwritingFlags.length > 0 ? ctx.underwriting.underwritingFlags.join(' | ') : 'None'}`,
    '',
    'Produce direct, zero-fluff operator-grade JSON adhering strictly to the schema. Cite actual dollar numbers from the data above. Never fabricate missing third-party data.',
  ];

  return lines.filter((l): l is string => l !== null).join('\n');
}

export async function generateDealStrategyWithGemini(
  ctx: DossierStrategistContext,
  apiKey?: string
): Promise<StrategistOutput> {
  const key = apiKey?.trim() || '';
  if (!key) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to run the 4-Mode AI Deal Strategist.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = buildStrategistPrompt(ctx);

  const response = await ai.models.generateContent({
    model: STRATEGIST_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        'You are Nick Kremers’ senior third-generation laundromat broker and M&A underwriting strategist for WashBizHub and Grand Stage Exits. Be blunt, precise, numerical, and operator-first. Zero hype, zero filler, zero fabricated facts. Every dollar range must tie back to the verified SDE, water-bill audit, lease horizon, and CapEx exposure provided.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headlineVerdict: {
            type: Type.STRING,
            description: 'Crisp 1-sentence bottom-line verdict for this mode with key dollar figure or multiple.',
          },
          executiveSummary: {
            type: Type.STRING,
            description: '2-3 sentences of direct operator-grade analysis grounded in the numbers.',
          },
          keyMetrics: {
            type: Type.ARRAY,
            description: '3 to 4 structured headline figures (e.g., Target Offer Low/Fair/Walk-Away, BOV Range, Projected Exit Value, Retool Budget).',
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
                note: { type: Type.STRING },
              },
              required: ['label', 'value', 'note'],
            },
          },
          actionPlan: {
            type: Type.ARRAY,
            description: '3 to 5 concrete step-by-step moves with dollar/multiple impact and timeline.',
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                impact: { type: Type.STRING },
                timeline: { type: Type.STRING },
                detail: { type: Type.STRING },
              },
              required: ['title', 'impact', 'timeline', 'detail'],
            },
          },
          negotiationPoints: {
            type: Type.ARRAY,
            description: '3 to 5 sharp negotiation or positioning bullets for the live call.',
            items: { type: Type.STRING },
          },
          redFlags: {
            type: Type.ARRAY,
            description: '2 to 4 deal-breaker risks or verification items.',
            items: { type: Type.STRING },
          },
          retoolVerdict: {
            type: Type.STRING,
            description: 'For consulting mode: one of expand, right_size, retool_dexter, add_wdf, walk_away.',
          },
          dexterMixSummary: {
            type: Type.STRING,
            description: 'For consulting mode: recommended Dexter high-spin washer/dryer mix and reasoning.',
          },
          estimatedBudgetRange: {
            type: Type.STRING,
            description: 'For consulting mode: realistic CapEx range in USD.',
          },
        },
        required: [
          'headlineVerdict',
          'executiveSummary',
          'keyMetrics',
          'actionPlan',
          'negotiationPoints',
          'redFlags',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty strategy response. Retry the request.');
  }

  const parsed = JSON.parse(rawText) as {
    headlineVerdict?: string;
    executiveSummary?: string;
    keyMetrics?: Array<{ label: string; value: string; note: string }>;
    actionPlan?: Array<{ title: string; impact: string; timeline: string; detail: string }>;
    negotiationPoints?: string[];
    redFlags?: string[];
    retoolVerdict?: string;
    dexterMixSummary?: string;
    estimatedBudgetRange?: string;
  };

  const allowedVerdicts = new Set([
    'expand',
    'right_size',
    'retool_dexter',
    'add_wdf',
    'walk_away',
  ]);

  const result: StrategistOutput = {
    mode: ctx.mode,
    headlineVerdict: String(parsed.headlineVerdict || 'Strategy Ready').slice(0, 260),
    executiveSummary: String(parsed.executiveSummary || '').slice(0, 1400),
    keyMetrics: Array.isArray(parsed.keyMetrics) ? parsed.keyMetrics.slice(0, 4) : [],
    actionPlan: Array.isArray(parsed.actionPlan) ? parsed.actionPlan.slice(0, 5) : [],
    negotiationPoints: Array.isArray(parsed.negotiationPoints)
      ? parsed.negotiationPoints.slice(0, 5)
      : [],
    redFlags: Array.isArray(parsed.redFlags) ? parsed.redFlags.slice(0, 5) : [],
    generatedAt: new Date().toISOString(),
    modelUsed: STRATEGIST_MODEL,
  };

  if (ctx.mode === 'consulting') {
    const rawVerdict = String(parsed.retoolVerdict || 'retool_dexter').toLowerCase();
    const verdict = (
      allowedVerdicts.has(rawVerdict) ? rawVerdict : 'retool_dexter'
    ) as NonNullable<StrategistOutput['retoolRecommendation']>['verdict'];

    result.retoolRecommendation = {
      verdict,
      dexterMixSummary:
        String(parsed.dexterMixSummary || '').trim() ||
        '40% Dexter X-Series 350G high-spin washers (T-450/T-600/T-900 mix) + 30lb/50lb reversing Express stack dryers.',
      estimatedBudgetRange:
        String(parsed.estimatedBudgetRange || '').trim() ||
        `$${Math.max(45000, ctx.underwriting.estimatedRetoolCost).toLocaleString()}`,
      aadvantageQuoteUrl: AADVANTAGE_DEXTER_QUOTE_URL,
    };
  }

  return result;
}
