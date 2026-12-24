import { Download, Printer, X } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';
import {
  BRAND_NAME,
  LEGAL_COPY,
  LOGO_ASSETS,
  SCORE_NAME,
} from '../config/brand-constants';
import {
  CRM_SYNC_LABELS,
  type CrmSyncStatus,
} from '../engines/broker-underwriting';
import type {
  DossierReconResponse,
  LiveCallBusinessInputs,
  LiveDossierUnderwriting,
  StrategistMode,
  StrategistOutput,
} from '../types/deal-dossier';
import type { LeaseRedFlagResult } from '../engines/lease-scorer';
import {
  BOOKS_VERIFICATION_META,
  EQUIPMENT_AGE_META,
  LEASE_TERM_META,
  VALUE_ADD_CHIPS_META,
  type BuyerSellerPricingResult,
  type DealLeversState,
} from '../engines/active-deal-pricing';

interface DossierPdfPreviewModalProps {
  open: boolean;
  onClose: () => void;
  recon: DossierReconResponse;
  inputs: LiveCallBusinessInputs;
  underwriting: LiveDossierUnderwriting;
  leaseScore?: LeaseRedFlagResult;
  pricing?: BuyerSellerPricingResult;
  levers?: DealLeversState;
  strategy: StrategistOutput | null;
  activeMode: StrategistMode;
  crmSyncStatus: CrmSyncStatus;
  gseDealId: string;
  notes: string;
}

const MODE_TITLES: Record<StrategistMode, string> = {
  buyer: 'Buyer Acquisition Strategy',
  seller: 'Seller / Listing BOV Positioning',
  exit_strategy: '6–18 Month Pre-Sale Exit Roadmap',
  consulting: 'Operator Consulting & Retool Playbook',
};

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildStandaloneHtmlDossier(
  props: Omit<DossierPdfPreviewModalProps, 'open' | 'onClose'>
): string {
  const {
    recon,
    inputs,
    underwriting,
    leaseScore,
    pricing,
    levers,
    strategy,
    activeMode,
    crmSyncStatus,
    gseDealId,
    notes,
  } = props;

  const mapImg =
    recon.staticMapDataUrl ||
    recon.aerialView.data?.satelliteImageDataUrl ||
    recon.streetView.data?.imageDataUrl ||
    '';

  const safeMapImgTag =
    mapImg && mapImg.startsWith('data:image/')
      ? `<img src="${mapImg}" alt="Location Map" style="width:100%;max-height:240px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1;" />`
      : '';

  const strategyBlock = strategy
    ? `
      <section style="margin-top:24px;border:1px solid #cbd5e1;border-radius:8px;padding:18px;background:#f8fafc;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#2BB5B2;">
          ${escapeHtml(MODE_TITLES[strategy.mode])}
        </div>
        <h2 style="margin:6px 0 8px;font-size:17px;color:#0A1628;">${escapeHtml(strategy.headlineVerdict)}</h2>
        <p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:#334155;">${escapeHtml(strategy.executiveSummary)}</p>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px;">
          ${strategy.keyMetrics
            .map(
              (m) => `
            <div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:10px;">
              <div style="font-size:10px;color:#64748b;text-transform:uppercase;">${escapeHtml(m.label)}</div>
              <div style="font-size:15px;font-weight:700;color:#0A1628;margin-top:2px;">${escapeHtml(m.value)}</div>
              <div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(m.note)}</div>
            </div>
          `
            )
            .join('')}
        </div>
        <h3 style="margin:12px 0 6px;font-size:13px;color:#0A1628;">Action Roadmap</h3>
        <ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.55;color:#334155;">
          ${strategy.actionPlan
            .map(
              (step) =>
                `<li><strong>${escapeHtml(step.title)}</strong> (${escapeHtml(step.impact)} · ${escapeHtml(step.timeline)}) — ${escapeHtml(step.detail)}</li>`
            )
            .join('')}
        </ul>
      </section>
    `
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(BRAND_NAME)} Deal Dossier — ${escapeHtml(recon.formattedAddress)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0A1628; margin: 0; padding: 32px; background: #fff; }
    .container { max-width: 820px; margin: 0 auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f8fafc; color: #475569; font-weight: 600; }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  </style>
</head>
<body>
  <div class="container">
    <header style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0A1628;padding-bottom:14px;">
      <div>
        <div style="font-size:20px;font-weight:800;letter-spacing:0.04em;color:#0A1628;">WASHBIZHUB</div>
        <div style="font-size:11px;font-weight:600;letter-spacing:0.12em;color:#2BB5B2;">STRATEGY · FUNDING · GROWTH</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div style="font-weight:700;color:#0A1628;">CONFIDENTIAL DEAL DOSSIER</div>
        <div>${escapeHtml(new Date().toLocaleDateString())} · ${escapeHtml(CRM_SYNC_LABELS[crmSyncStatus])}${gseDealId ? ` (${escapeHtml(gseDealId)})` : ''}</div>
      </div>
    </header>

    <section style="margin-top:18px;">
      <h1 style="margin:0;font-size:20px;color:#0A1628;">${escapeHtml(recon.formattedAddress)}</h1>
      <p style="margin:4px 0 12px;font-size:12px;color:#475569;">
        ${escapeHtml(SCORE_NAME)}™ Grade: <strong>${escapeHtml(recon.cleanbi.gradeResult.grade)} (${recon.cleanbi.gradeResult.score}/100)</strong>
        · Active Mode: <strong>${escapeHtml(MODE_TITLES[activeMode])}</strong>
      </p>
      ${safeMapImgTag}
    </section>

    <section style="margin-top:20px;">
      <h2 style="font-size:14px;margin:0 0 8px;color:#0A1628;">Verified Location Metrics</h2>
      <table>
        <thead>
          <tr><th>Data Source</th><th>Metric</th><th class="num">Value</th></tr>
        </thead>
        <tbody>
          <tr><td>Google Places (New)</td><td>Operating Laundromats (1 / 3 / 5 mi)</td><td class="num">${
            recon.cleanbi.radiusCounts
              ? `${recon.cleanbi.radiusCounts.within1Mile} / ${recon.cleanbi.radiusCounts.within3Miles} / ${recon.cleanbi.radiusCounts.within5Miles}`
              : 'Not configured'
          }</td></tr>
          <tr><td>Google Solar API</td><td>Roof Footprint &amp; Annual Solar Offset</td><td class="num">${
            recon.solar.data
              ? `${recon.solar.data.roofAreaSqFt.toLocaleString()} sq ft · ${fmtUsd(recon.solar.data.estimatedAnnualUtilityOffsetUsd)}/yr`
              : escapeHtml(recon.solar.status)
          }</td></tr>
          <tr><td>U.S. Census ACS</td><td>Renter Density &amp; Median HH Income</td><td class="num">${
            recon.census.data
              ? `${recon.census.data.renterOccupiedPercent !== null ? `${recon.census.data.renterOccupiedPercent}%` : 'N/A'} renters · ${
                  recon.census.data.medianHouseholdIncome !== null ? fmtUsd(recon.census.data.medianHouseholdIncome) : 'income N/A'
                } (1 mi)`
              : escapeHtml(recon.census.status)
          }</td></tr>
          <tr><td>HUD SAFMR</td><td>2-Bedroom Fair Market Rent</td><td class="num">${
            recon.hudSafmr.data ? `${fmtUsd(recon.hudSafmr.data.twoBr)}/mo` : escapeHtml(recon.hudSafmr.status)
          }</td></tr>
          <tr><td>Walk Score &amp; NREL</td><td>Walk Score · Commercial Electric Rate</td><td class="num">${
            recon.walkScore.data?.walkScore ?? 'N/A'
          } · ${
            recon.utilityRates.data?.commercialElectricCentsKwh !== null &&
            recon.utilityRates.data?.commercialElectricCentsKwh !== undefined
              ? `${recon.utilityRates.data.commercialElectricCentsKwh}¢/kWh (${recon.utilityRates.data.rateDataYear ?? 2012} avg)`
              : 'N/A'
          }</td></tr>
          <tr><td>FHWA HPMS</td><td>Busiest Counted Road (500 ft / 1/4 mi)</td><td class="num">${
            recon.trafficCounts?.data
              ? `${
                  recon.trafficCounts.data.busiestWithin500Ft
                    ? `${recon.trafficCounts.data.busiestWithin500Ft.aadt.toLocaleString()}/day`
                    : 'none counted'
                } / ${
                  recon.trafficCounts.data.busiestWithinQuarterMile
                    ? `${recon.trafficCounts.data.busiestWithinQuarterMile.aadt.toLocaleString()}/day`
                    : 'none counted'
                }`
              : escapeHtml(recon.trafficCounts?.status ?? 'unavailable')
          }</td></tr>
          <tr><td>FEMA NFHL</td><td>Flood Zone &amp; FIRM Panel</td><td class="num">${
            recon.floodZone?.data
              ? `Zone ${escapeHtml(recon.floodZone.data.floodZone ?? 'not mapped')}${
                  recon.floodZone.data.inSpecialFloodHazardArea ? ' (SFHA, flood insurance required)' : ''
                }${recon.floodZone.data.firmPanel ? ` · ${escapeHtml(recon.floodZone.data.firmPanel)}` : ''}`
              : escapeHtml(recon.floodZone?.status ?? 'unavailable')
          }</td></tr>
        </tbody>
      </table>
    </section>

    <section style="margin-top:20px;">
      <h2 style="font-size:14px;margin:0 0 8px;color:#0A1628;">Live Call Financial Underwriting</h2>
      <table>
        <thead>
          <tr><th>Underwriting Line Item</th><th>Status / Notes</th><th class="num">Amount / Ratio</th></tr>
        </thead>
        <tbody>
          <tr><td>Asking Price</td><td>${inputs.realEstateIncluded || pricing?.realEstateAmortizationActive ? 'Real Estate Included (25-yr SBA 7(a)/504 amort.)' : `Leased (${underwriting.totalLeaseHorizonYears > 0 ? `${underwriting.totalLeaseHorizonYears} yrs incl. options` : 'Lease term Not provided'})`}</td><td class="num">${inputs.askingPrice > 0 ? `${fmtUsd(inputs.askingPrice)} (${underwriting.askingMultiple.toFixed(2)}x SDE${pricing ? ` · ${pricing.askingEbitdaMultiple.toFixed(2)}x EBITDA` : ''})` : 'Not provided'}</td></tr>
          <tr><td>Seller Claimed Annual Gross</td><td>${inputs.wdfMonthlyRevenue > 0 ? `Includes ${fmtUsd(inputs.wdfMonthlyRevenue)}/mo WDF` : 'WDF revenue Not provided'}</td><td class="num">${underwriting.claimedAnnualGross > 0 ? fmtUsd(underwriting.claimedAnnualGross) : 'Not provided'}</td></tr>
          <tr><td>Water-Bill Implied Annual Gross</td><td>${inputs.monthlyWaterBill + inputs.monthlySewerBill > 0 ? `${escapeHtml(underwriting.waterAuditVerdict.replace('_', ' '))} (${underwriting.revenueDiscrepancyPercent >= 0 ? '+' : ''}${underwriting.revenueDiscrepancyPercent}%)` : 'Not provided — verification owed'}</td><td class="num">${inputs.monthlyWaterBill + inputs.monthlySewerBill > 0 ? fmtUsd(underwriting.waterImpliedAnnualGross) : 'Not provided'}</td></tr>
          <tr><td>Rent-to-Revenue Ratio</td><td>${inputs.realEstateIncluded ? 'Owner-Occupied' : inputs.monthlyBaseAndNnnRent > 0 ? `${fmtUsd(inputs.monthlyBaseAndNnnRent)}/mo Base + NNN` : 'Not provided'}</td><td class="num">${inputs.realEstateIncluded ? '0% (Owned RE)' : inputs.monthlyBaseAndNnnRent > 0 ? `${underwriting.rentToRevenuePercent}%` : 'Not provided'}</td></tr>
          <tr><td>Annual Utilities</td><td>${underwriting.annualUtilities > 0 ? `${underwriting.utilityToRevenuePercent}% of gross` : 'Not provided'}</td><td class="num">${underwriting.annualUtilities > 0 ? fmtUsd(underwriting.annualUtilities) : 'Not provided'}</td></tr>
          <tr><td>Verified Annual SDE</td><td>${underwriting.verifiedAnnualSde > 0 ? `${underwriting.sdeMarginPercent}% SDE margin` : 'Not provided'}</td><td class="num"><strong>${underwriting.verifiedAnnualSde > 0 ? fmtUsd(underwriting.verifiedAnnualSde) : 'Not provided'}</strong></td></tr>
          ${
            pricing && underwriting.verifiedAnnualSde > 0
              ? `<tr><td>Est. Annual EBITDA</td><td>After ${fmtUsd(pricing.managerSalaryAnnual)}/yr manager salary · Active Mode: ${pricing.activeValuationMode.toUpperCase()}${pricing.autoEbitdaTriggered ? ' (Auto ≥$1M)' : ''}</td><td class="num"><strong>${fmtUsd(pricing.verifiedAnnualEbitda)}</strong> (${pricing.adjustedEbitdaMultiple.toFixed(2)}x)</td></tr>`
              : ''
          }
          <tr><td>${inputs.realEstateIncluded || pricing?.realEstateAmortizationActive ? 'SBA 7(a) / 504 Blended DSCR (25-Yr)' : 'SBA 7(a) DSCR (10-Yr)'}</td><td>${inputs.askingPrice > 0 && underwriting.verifiedAnnualSde > 0 ? `${escapeHtml(underwriting.dscrVerdict.toUpperCase())} · Year-1 Net ${fmtUsd(underwriting.year1NetCashFlow)}` : 'Requires asking price & verified SDE'}</td><td class="num"><strong>${inputs.askingPrice > 0 && underwriting.verifiedAnnualSde > 0 ? `${underwriting.sba7aDscr.toFixed(2)}x` : 'Not provided'}</strong></td></tr>
          <tr><td>CapEx Retool Risk</td><td>${inputs.washerCount > 0 ? `${inputs.washerCount}W / ${inputs.dryerCount}D · Avg ${inputs.avgEquipmentAgeYears} yrs` : 'Machine count & age Not provided'}</td><td class="num">${inputs.washerCount > 0 ? `${escapeHtml(underwriting.capexRetoolRisk.toUpperCase())} (${fmtUsd(underwriting.estimatedRetoolCost)})` : 'Not provided'}</td></tr>
        </tbody>
      </table>
    </section>

    ${
      pricing
        ? `
      <section style="margin-top:20px;border:1px solid #1B365D;border-radius:8px;padding:14px 16px;background:#0A1628;color:#fff;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,255,255,0.14);padding-bottom:8px;margin-bottom:10px;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#2BB5B2;">
            Live Buyer / Seller Dynamic Pricing Band · ${pricing.activeValuationMode === 'ebitda' ? `EBITDA Mode${pricing.autoEbitdaTriggered ? ' (Auto ≥$1M)' : ''}` : 'SDE Mode'}${pricing.realEstateAmortizationActive ? ' · 25-Yr SBA RE' : ''}
          </div>
          <div style="text-align:right;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
            <div style="font-size:15px;font-weight:800;color:#C8A661;">
              ${
                pricing.activeValuationMode === 'ebitda'
                  ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x Adjusted EBITDA`
                  : `${pricing.adjustedMultiple.toFixed(2)}x Adjusted SDE`
              }
            </div>
            <div style="font-size:10px;color:#cbd5e1;">
              ${
                pricing.activeValuationMode === 'ebitda'
                  ? `${pricing.adjustedMultiple.toFixed(2)}x SDE`
                  : `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`
              } · SDE ${fmtUsd(pricing.verifiedAnnualSde)} · EBITDA ${fmtUsd(pricing.verifiedAnnualEbitda)} (−${fmtUsd(pricing.managerSalaryAnnual)} mgr)
            </div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
          <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:8px 10px;">
            <div style="font-size:10px;color:#cbd5e1;">Target Negotiation / Value-Add</div>
            <div style="font-size:16px;font-weight:800;color:#2BB5B2;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:2px;">${fmtUsd(pricing.targetNegotiationPrice)}</div>
          </div>
          <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:8px 10px;">
            <div style="font-size:10px;color:#cbd5e1;">${pricing.sbaBankable ? `Max SBA-Bankable Offer (${pricing.effectiveSbaTermYears}yr · 1.25x)` : 'Max Cash-Only Offer'}</div>
            <div style="font-size:16px;font-weight:800;color:#ffffff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:2px;">${fmtUsd(pricing.maxSbaBankableOffer)}</div>
          </div>
          <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:8px 10px;">
            <div style="font-size:10px;color:#cbd5e1;">Recommended Asking (Seller / BOV)</div>
            <div style="font-size:16px;font-weight:800;color:#C8A661;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:2px;">${fmtUsd(pricing.recommendedAskingPrice)}</div>
          </div>
        </div>
        ${
          levers
            ? `<div style="margin-top:10px;font-size:11px;color:#cbd5e1;">
                <strong>Active Levers:</strong>
                CLEANBI™ ${escapeHtml(levers.cleanbiBand)}-Grade ·
                Equipment ${escapeHtml(EQUIPMENT_AGE_META[levers.equipmentAge].shortLabel)} ·
                Lease ${levers.valueAddChips.includes('real_estate_included') ? `Owner-Occupied RE (${fmtUsd(levers.realEstateValueEstimate)})` : escapeHtml(LEASE_TERM_META[levers.leaseTerm].shortLabel)} ·
                Books ${escapeHtml(BOOKS_VERIFICATION_META[levers.booksVerification].shortLabel)}
                ${
                  levers.valueAddChips.length > 0
                    ? ` · Value-Add: ${levers.valueAddChips.map((id) => escapeHtml(VALUE_ADD_CHIPS_META[id].shortLabel)).join(', ')}`
                    : ''
                }
              </div>`
            : ''
        }
        ${
          pricing.assetFloorTriggered && pricing.assetFloorBanner
            ? `<div style="margin-top:8px;padding:6px 10px;border-radius:4px;background:rgba(200,166,97,0.22);border:1px solid rgba(200,166,97,0.6);font-size:11px;color:#fef3c7;"><strong>${escapeHtml(pricing.assetFloorBanner)}</strong></div>`
            : ''
        }
        ${
          pricing.guardrails.leaseHardStop.triggered
            ? `<div style="margin-top:8px;padding:6px 10px;border-radius:4px;background:rgba(220,38,38,0.24);border:1px solid rgba(248,113,113,0.6);font-size:11px;color:#fee2e2;"><strong>${escapeHtml(pricing.guardrails.leaseHardStop.badgeLabel)}:</strong> ${escapeHtml(pricing.guardrails.leaseHardStop.detail)}</div>`
            : ''
        }
      </section>

      <section style="margin-top:20px;">
        <h2 style="font-size:14px;margin:0 0 8px;color:#0A1628;">Bank-Grade SBA Guardrails, True Cash to Close &amp; Equipment Asset Floor</h2>
        <table>
          <thead>
            <tr><th>Guardrail / Asset Valuation Metric</th><th>Underwriting Context</th><th class="num">Value</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Rent-to-Revenue Guardrail</strong></td>
              <td>${escapeHtml(pricing.guardrails.rentToRevenue.badgeLabel)} — ${escapeHtml(pricing.guardrails.rentToRevenue.detail)}</td>
              <td class="num"><strong>${pricing.guardrails.rentToRevenue.ratioPercent.toFixed(1)}%</strong></td>
            </tr>
            <tr>
              <td><strong>Utility Reality Check (21% Norm)</strong></td>
              <td>${pricing.guardrails.utilityReality.monthlyUtilitiesTotal > 0 ? `${escapeHtml(pricing.guardrails.utilityReality.badgeLabel)} — Implied ${fmtUsd(pricing.guardrails.utilityReality.impliedMonthlyGross)}/mo` : 'Not provided — utility bills not entered'}</td>
              <td class="num"><strong>${pricing.guardrails.utilityReality.monthlyUtilitiesTotal > 0 ? `${pricing.guardrails.utilityReality.utilityToRevenuePercent.toFixed(1)}% (${fmtUsd(pricing.guardrails.utilityReality.monthlyUtilitiesTotal)}/mo)` : 'Not provided'}</strong></td>
            </tr>
            <tr>
              <td><strong>SBA 10-Yr Lease-Horizon Hard Stop</strong></td>
              <td>${escapeHtml(pricing.guardrails.leaseHardStop.badgeLabel)}</td>
              <td class="num"><strong>${pricing.guardrails.leaseHardStop.realEstateIncluded ? 'Owner-Occupied (25-Yr)' : pricing.guardrails.leaseHardStop.remainingLeaseYears > 0 ? `${pricing.guardrails.leaseHardStop.remainingLeaseYears} yrs` : 'Not provided'}</strong></td>
            </tr>
            <tr>
              <td><strong>True Cash to Close</strong></td>
              <td>Down ${fmtUsd(pricing.guardrails.trueCashToClose.downPayment)} + SBA Fee (3.0% of ${pricing.guardrails.trueCashToClose.sbaGuaranteedSharePercent}% guar.) ${fmtUsd(pricing.guardrails.trueCashToClose.sbaGuaranteeFee)} + Closing ${fmtUsd(pricing.guardrails.trueCashToClose.estimatedClosingCosts)} + WC ${fmtUsd(pricing.guardrails.trueCashToClose.initialWorkingCapital)}</td>
              <td class="num"><strong>${fmtUsd(pricing.guardrails.trueCashToClose.totalTrueCashToClose)}</strong></td>
            </tr>
            <tr>
              <td><strong>Equipment FMV (${escapeHtml(pricing.equipmentValuation.brand.label)})</strong></td>
              <td>${inputs.washerCount > 0 ? `${pricing.equipmentValuation.totalWashers}W / ${pricing.equipmentValuation.totalDryers}D · Avg ${pricing.equipmentValuation.averageAgeYears} yrs · ${escapeHtml(pricing.equipmentValuation.condition)} (${pricing.equipmentValuation.conditionMultiplier.toFixed(2)}x) · 5-Yr Retool ${fmtUsd(pricing.equipmentValuation.fiveYearRetoolCapexLiability)}` : 'Machine count & age Not provided'}</td>
              <td class="num"><strong>${inputs.washerCount > 0 ? fmtUsd(pricing.equipmentValuation.depreciatedEquipmentFmv) : 'Not provided'}</strong></td>
            </tr>
            <tr>
              <td><strong>Asset / Infrastructure Floor</strong></td>
              <td>${inputs.washerCount > 0 ? (pricing.assetFloorTriggered ? 'Active Turnaround Floor (Cash-Flow Val below Asset Floor)' : `FMV + ${fmtUsd(pricing.equipmentValuation.infrastructureBuildoutValue)} buildout (Strict No Double-Counting)`) : 'Not provided — enter equipment schedule'}</td>
              <td class="num"><strong>${inputs.washerCount > 0 ? fmtUsd(pricing.equipmentValuation.assetFloorValue) : 'Not provided'}</strong></td>
            </tr>
          </tbody>
        </table>
      </section>
    `
        : ''
    }

    ${
      leaseScore
        ? `
      <section style="margin-top:20px;">
        <h2 style="font-size:14px;margin:0 0 8px;color:#0A1628;">Lease Red-Flag Bankability Audit — ${leaseScore.score}/100 (${escapeHtml(leaseScore.verdict)})</h2>
        <table>
          <thead>
            <tr><th>Lease Clause</th><th>Reading</th><th>Negotiation Prompt</th><th class="num">Score</th></tr>
          </thead>
          <tbody>
            ${(leaseScore.checks ?? [])
              .map(
                (chk) => `<tr>
              <td><strong>${escapeHtml(chk.label)}</strong></td>
              <td>${escapeHtml(chk.reading)}</td>
              <td>${escapeHtml(chk.negotiationPrompt)}</td>
              <td class="num">${chk.points}/${chk.maxPoints}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>
    `
        : ''
    }

    ${strategyBlock}

    ${
      notes.trim()
        ? `<section style="margin-top:18px;border-top:1px solid #e2e8f0;padding-top:12px;font-size:12px;color:#334155;"><strong>Broker Call Notes:</strong> ${escapeHtml(notes)}</section>`
        : ''
    }

    <footer style="margin-top:26px;border-top:1px solid #cbd5e1;padding-top:10px;font-size:10px;color:#64748b;">
      <div>${escapeHtml(LEGAL_COPY.trademarkFooter)}</div>
      <div style="margin-top:3px;">${escapeHtml(LEGAL_COPY.notFinancialAdvice)}</div>
      <div style="margin-top:4px;font-weight:600;color:#1B365D;">${escapeHtml(LEGAL_COPY.grandStageComplianceNotice)}</div>
    </footer>
  </div>
</body>
</html>`;
}

export default function DossierPdfPreviewModal(props: DossierPdfPreviewModalProps) {
  const {
    open,
    onClose,
    recon,
    inputs,
    underwriting,
    leaseScore,
    pricing,
    levers,
    strategy,
    activeMode,
    crmSyncStatus,
    gseDealId,
    notes,
  } = props;

  const dialogRef = useFocusTrap<HTMLDivElement>(open, onClose);

  if (!open) return null;

  const mapPreview =
    recon.staticMapDataUrl ||
    recon.aerialView.data?.satelliteImageDataUrl ||
    recon.streetView.data?.imageDataUrl;

  function handleDownloadHtml() {
    const html = buildStandaloneHtmlDossier({
      recon,
      inputs,
      underwriting,
      leaseScore,
      pricing,
      levers,
      strategy,
      activeMode,
      crmSyncStatus,
      gseDealId,
      notes,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = recon.formattedAddress
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 48);
    a.href = url;
    a.download = `washbizhub-dossier-${slug || 'property'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-dossier-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center dossier-print-overlay"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full shadow-2xl overflow-hidden my-auto dossier-print-sheet">
        {/* Modal Toolbar (Hidden when printing) */}
        <div className="px-5 py-3.5 bg-[#0A1628] text-white flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 id="pdf-dossier-modal-title" className="text-sm font-bold">
              Branded Executive PDF Dossier
            </h2>
            <p className="text-[11px] text-slate-300">
              Print / Save as PDF directly or download a self-contained branded dossier file for client email delivery.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="min-h-[34px] px-3 py-1.5 rounded-md border border-white/25 hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download File</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF preview"
              className="p-1.5 rounded hover:bg-white/10 text-white/80 hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Printable Branded Dossier Body */}
        <div className="p-6 sm:p-8 space-y-6 bg-white text-[#0A1628]">
          {/* Letterhead */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A1628] pb-4">
            <div className="h-12 w-52 overflow-hidden flex items-center">
              <img
                src={LOGO_ASSETS.horizontal}
                alt="WashBizHub — Strategy, Funding, Growth"
                className="w-full h-full object-contain object-left scale-125 origin-left"
              />
            </div>
            <div className="text-right text-xs text-slate-600">
              <div className="font-bold uppercase tracking-wider text-[#0A1628]">
                Confidential Broker Deal Dossier
              </div>
              <div className="mt-0.5 font-mono">
                {new Date().toLocaleDateString()} · {CRM_SYNC_LABELS[crmSyncStatus]}
                {gseDealId ? ` (${gseDealId})` : ''}
              </div>
            </div>
          </div>

          {/* Property Banner & Static Map */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            <div className="md:col-span-7 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#2BB5B2]">
                Subject Laundromat Reconnaissance
              </div>
              <h3 className="text-xl font-bold text-[#0A1628] leading-snug">
                {recon.formattedAddress}
              </h3>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                <span>
                  {SCORE_NAME}™ Grade:{' '}
                  <strong className="font-mono text-[#0A1628]">
                    {recon.cleanbi.gradeResult.grade} ({recon.cleanbi.gradeResult.score}/100)
                  </strong>
                </span>
                {recon.cleanbi.radiusCounts && (
                  <span className="font-mono text-slate-700">
                    Rivals: {recon.cleanbi.radiusCounts.within1Mile} (1mi) ·{' '}
                    {recon.cleanbi.radiusCounts.within3Miles} (3mi) ·{' '}
                    {recon.cleanbi.radiusCounts.within5Miles} (5mi)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                {recon.cleanbi.gradeResult.marketSignal}
              </p>
            </div>
            <div className="md:col-span-5">
              {mapPreview ? (
                <img
                  src={mapPreview}
                  alt={`Static map of ${recon.formattedAddress}`}
                  className="w-full h-40 object-cover rounded-md border border-slate-200"
                />
              ) : (
                <div className="w-full h-40 rounded-md border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-xs text-slate-500 text-center p-4">
                  Static map image unavailable (configure MAPS_STATIC_API_KEY or GOOGLE_MAPS_API_KEY).
                </div>
              )}
            </div>
          </div>

          {/* Verified Location Metrics Grid */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Verified Location &amp; Market Metrics
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Solar Roof Footprint</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.solar.data
                    ? `${recon.solar.data.roofAreaSqFt.toLocaleString()} sq ft`
                    : recon.solar.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.solar.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Est. {fmtUsd(recon.solar.data.estimatedAnnualUtilityOffsetUsd)}/yr solar offset
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Census Renter Share</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.census.data
                    ? recon.census.data.renterOccupiedPercent !== null
                      ? `${recon.census.data.renterOccupiedPercent}%`
                      : 'Not published'
                    : recon.census.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.census.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Median HH{' '}
                    {recon.census.data.medianHouseholdIncome !== null
                      ? fmtUsd(recon.census.data.medianHouseholdIncome)
                      : 'not published by ACS'}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">HUD SAFMR (2BR)</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.hudSafmr.data
                    ? `${fmtUsd(recon.hudSafmr.data.twoBr)}/mo`
                    : recon.hudSafmr.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.hudSafmr.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                    {recon.hudSafmr.data.areaName}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">FEMA Flood Zone</div>
                <div
                  className={`mt-1 font-mono font-bold ${
                    recon.floodZone?.data?.inSpecialFloodHazardArea ? 'text-red-700' : 'text-[#0A1628]'
                  }`}
                >
                  {recon.floodZone?.data
                    ? `Zone ${recon.floodZone.data.floodZone ?? 'not mapped'}`
                    : 'Unavailable'}
                </div>
                {recon.floodZone?.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5">{recon.floodZone.data.riskLabel}</div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Walk / Transit Score</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.walkScore.data
                    ? `${recon.walkScore.data.walkScore ?? '—'} / ${recon.walkScore.data.transitScore ?? '—'}`
                    : recon.walkScore.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.walkScore.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {recon.walkScore.data.walkDescription}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">
                  Commercial Electric Rate ({recon.utilityRates.data?.rateDataYear ?? 2012} avg)
                </div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.utilityRates.data?.commercialElectricCentsKwh !== null &&
                  recon.utilityRates.data?.commercialElectricCentsKwh !== undefined
                    ? `${recon.utilityRates.data.commercialElectricCentsKwh}¢/kWh`
                    : recon.utilityRates.status === 'not_configured'
                      ? 'Key Not Configured'
                      : 'Unavailable'}
                </div>
                {recon.utilityRates.data && (
                  <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                    {recon.utilityRates.data.utilityName}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                <div className="text-slate-500">Parcel / NNN Comps</div>
                <div className="mt-1 font-mono font-bold text-[#0A1628]">
                  {recon.attomParcel.data?.buildingSqFt
                    ? `${recon.attomParcel.data.buildingSqFt.toLocaleString()} sq ft`
                    : recon.perplexityResearch.data?.retailNnnRentRange
                      ? recon.perplexityResearch.data.retailNnnRentRange
                      : 'Optional / On-Demand'}
                </div>
                {recon.attomParcel.data?.assessedTotalValue && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Assessed {fmtUsd(recon.attomParcel.data.assessedTotalValue)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Financial Underwriting Table */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Live Financial Underwriting Audit
            </h4>
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 px-3">Metric</th>
                    <th className="py-2.5 px-3">Audit Context</th>
                    <th className="py-2.5 px-3 text-right">Underwritten Figure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2 px-3 font-medium">Asking Price</td>
                    <td className="py-2 px-3 text-slate-600">
                      {inputs.realEstateIncluded || pricing?.realEstateAmortizationActive
                        ? 'Real Estate Included (25-yr SBA 7(a)/504 amort.)'
                        : `Leased (${underwriting.totalLeaseHorizonYears} yrs incl. options)`}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                      {fmtUsd(inputs.askingPrice)} ({underwriting.askingMultiple.toFixed(2)}x SDE
                      {pricing ? ` · ${pricing.askingEbitdaMultiple.toFixed(2)}x EBITDA` : ''})
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">Claimed vs. Water-Implied Gross</td>
                    <td className="py-2 px-3 text-slate-600">
                      Verdict: {underwriting.waterAuditVerdict.replace('_', ' ')} (
                      {underwriting.revenueDiscrepancyPercent >= 0 ? '+' : ''}
                      {underwriting.revenueDiscrepancyPercent}%)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {fmtUsd(underwriting.claimedAnnualGross)} / {fmtUsd(underwriting.waterImpliedAnnualGross)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">Rent-to-Revenue &amp; Utilities</td>
                    <td className="py-2 px-3 text-slate-600">
                      Utilities: {fmtUsd(underwriting.annualUtilities)}/yr ({underwriting.utilityToRevenuePercent}%)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {underwriting.rentToRevenuePercent}% Rent
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">Verified Annual SDE</td>
                    <td className="py-2 px-3 text-slate-600">
                      {underwriting.sdeMarginPercent}% SDE Margin (conservative basis)
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-[#0A1628] tabular-nums">
                      {fmtUsd(underwriting.verifiedAnnualSde)}
                    </td>
                  </tr>
                  {pricing && (
                    <tr>
                      <td className="py-2 px-3 font-medium">Est. Annual EBITDA</td>
                      <td className="py-2 px-3 text-slate-600">
                        After {fmtUsd(pricing.managerSalaryAnnual)}/yr Manager Salary · Mode:{' '}
                        {pricing.activeValuationMode.toUpperCase()}
                        {pricing.autoEbitdaTriggered ? ' (Auto ≥$1M)' : ''}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-[#0A1628] tabular-nums">
                        {fmtUsd(pricing.verifiedAnnualEbitda)} ({pricing.adjustedEbitdaMultiple.toFixed(2)}x)
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td className="py-2 px-3 font-medium">
                      {inputs.realEstateIncluded || pricing?.realEstateAmortizationActive
                        ? 'SBA 7(a) / 504 Blended DSCR (25-Yr) & Yr-1 CF'
                        : 'SBA 7(a) DSCR & Year-1 Cash Flow'}
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      {underwriting.dscrVerdict.toUpperCase()} · Debt Service {fmtUsd(underwriting.annualDebtService)}/yr
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-[#0A1628] tabular-nums">
                      {underwriting.sba7aDscr.toFixed(2)}x ({fmtUsd(underwriting.year1NetCashFlow)}/yr)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium">CapEx Retool Risk</td>
                    <td className="py-2 px-3 text-slate-600">
                      {inputs.washerCount} Washers / {inputs.dryerCount} Dryers · Avg {inputs.avgEquipmentAgeYears} yrs
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold uppercase tabular-nums">
                      {underwriting.capexRetoolRisk} ({fmtUsd(underwriting.estimatedRetoolCost)})
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Buyer / Seller Dynamic Pricing Band */}
          {pricing && (
            <div className="rounded-md bg-[#0A1628] text-white p-4 sm:p-5 space-y-3 border border-[#1E3354]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2.5">
                <div className="text-xs font-semibold text-[#2BB5B2] flex flex-wrap items-center gap-2">
                  <span>Live Buyer / Seller Dynamic Pricing Band</span>
                  <span className="text-white/30" aria-hidden="true">·</span>
                  <span className="text-[#C8A661]">
                    {pricing.activeValuationMode === 'ebitda'
                      ? `EBITDA Mode${pricing.autoEbitdaTriggered ? ' (Auto ≥$1M)' : ''}`
                      : 'SDE Mode'}
                  </span>
                  {pricing.realEstateAmortizationActive && (
                    <span className="text-emerald-300">· 25-Yr SBA 7(a)/504 RE</span>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-mono text-base font-extrabold tabular-nums text-[#C8A661]">
                    {pricing.activeValuationMode === 'ebitda'
                      ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x Adjusted EBITDA`
                      : `${pricing.adjustedMultiple.toFixed(2)}x Adjusted SDE`}
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                    {pricing.activeValuationMode === 'ebitda'
                      ? `${pricing.adjustedMultiple.toFixed(2)}x SDE`
                      : `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-200">
                <span>
                  SDE <strong className="text-white">{fmtUsd(pricing.verifiedAnnualSde)}/yr</strong>
                </span>
                <span>
                  Manager Salary <strong className="text-slate-100">−{fmtUsd(pricing.managerSalaryAnnual)}/yr</strong>
                </span>
                <span>
                  EBITDA <strong className="text-[#C8A661]">{fmtUsd(pricing.verifiedAnnualEbitda)}/yr</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded bg-white/5 border border-white/10">
                  <div className="text-[11px] text-slate-300">Target Negotiation / Value-Add</div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#2BB5B2]">
                    {fmtUsd(pricing.targetNegotiationPrice)}
                  </div>
                </div>
                <div className="p-3 rounded bg-white/5 border border-white/10">
                  <div className="text-[11px] text-slate-300">
                    {pricing.sbaBankable
                      ? `Max SBA-Bankable Offer (${pricing.effectiveSbaTermYears}yr · 1.25x)`
                      : 'Max Cash-Only Offer'}
                  </div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-white">
                    {fmtUsd(pricing.maxSbaBankableOffer)}
                  </div>
                </div>
                <div className="p-3 rounded bg-white/5 border border-white/10">
                  <div className="text-[11px] text-slate-300">Recommended Asking (Seller / BOV)</div>
                  <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#C8A661]">
                    {fmtUsd(pricing.recommendedAskingPrice)}
                  </div>
                </div>
              </div>
              {levers && (
                <div className="pt-2 border-t border-white/10 text-[11px] text-slate-300 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-semibold text-white">Active Deal Levers:</span>
                  <span>CLEANBI™ {levers.cleanbiBand}-Grade</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>Equipment {EQUIPMENT_AGE_META[levers.equipmentAge].shortLabel}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>
                    Lease{' '}
                    {levers.valueAddChips.includes('real_estate_included')
                      ? `Owner-Occupied RE (${fmtUsd(levers.realEstateValueEstimate)})`
                      : LEASE_TERM_META[levers.leaseTerm].shortLabel}
                  </span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>Books {BOOKS_VERIFICATION_META[levers.booksVerification].shortLabel}</span>
                  {levers.valueAddChips.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-white/30">·</span>
                      <span className="text-[#C8A661]">
                        Value-Add:{' '}
                        {levers.valueAddChips
                          .map((id) => VALUE_ADD_CHIPS_META[id].shortLabel)
                          .join(', ')}
                      </span>
                    </>
                  )}
                </div>
              )}
              {pricing.assetFloorTriggered && pricing.assetFloorBanner && (
                <div className="text-[11px] font-semibold text-amber-100 bg-[#C8A661]/25 border border-[#C8A661]/60 rounded px-3 py-1.5">
                  {pricing.assetFloorBanner}
                </div>
              )}
              {pricing.guardrails.leaseHardStop.triggered && (
                <div className="text-[11px] text-red-100 bg-red-600/25 border border-red-400/50 rounded px-3 py-1.5">
                  <strong>{pricing.guardrails.leaseHardStop.badgeLabel}:</strong>{' '}
                  {pricing.guardrails.leaseHardStop.detail}
                </div>
              )}
            </div>
          )}

          {/* Bank-Grade SBA Guardrails & Brand Equipment Asset Floor */}
          {pricing && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-[#0A1628]">
                  SBA Guardrails &amp; True Cash to Close
                </div>
                <dl className="divide-y divide-slate-200 text-xs">
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">Rent-to-Revenue</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#0A1628]">
                      {pricing.guardrails.rentToRevenue.ratioPercent.toFixed(1)}% ·{' '}
                      {pricing.guardrails.rentToRevenue.badgeLabel}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">Utility Reality (21% Norm)</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#0A1628]">
                      {pricing.guardrails.utilityReality.utilityToRevenuePercent.toFixed(1)}% ·{' '}
                      {pricing.guardrails.utilityReality.badgeLabel}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">SBA 10-Yr Lease Check</dt>
                    <dd
                      className={`font-semibold ${
                        pricing.guardrails.leaseHardStop.triggered
                          ? 'text-red-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {pricing.guardrails.leaseHardStop.badgeLabel}
                    </dd>
                  </div>
                  <div className="px-3 py-2 space-y-1 bg-slate-50/70">
                    <div className="flex items-center justify-between font-bold text-[#0A1628]">
                      <span>True Cash to Close</span>
                      <span className="font-mono tabular-nums">
                        {fmtUsd(pricing.guardrails.trueCashToClose.totalTrueCashToClose)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                      Down {fmtUsd(pricing.guardrails.trueCashToClose.downPayment)} + SBA Fee{' '}
                      {fmtUsd(pricing.guardrails.trueCashToClose.sbaGuaranteeFee)} + Closing{' '}
                      {fmtUsd(pricing.guardrails.trueCashToClose.estimatedClosingCosts)} + WC{' '}
                      {fmtUsd(pricing.guardrails.trueCashToClose.initialWorkingCapital)}
                    </div>
                  </div>
                </dl>
              </div>

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-[#0A1628]">
                  Equipment FMV &amp; Asset Floor ({pricing.equipmentValuation.brand.label})
                </div>
                <dl className="divide-y divide-slate-200 text-xs">
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">
                      Replacement Cost ({pricing.equipmentValuation.totalWashers}W /{' '}
                      {pricing.equipmentValuation.totalDryers}D)
                    </dt>
                    <dd className="font-mono font-semibold tabular-nums text-[#0A1628]">
                      {fmtUsd(pricing.equipmentValuation.totalReplacementCost)}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">
                      Depreciated FMV ({pricing.equipmentValuation.averageAgeYears} yrs ·{' '}
                      {pricing.equipmentValuation.condition})
                    </dt>
                    <dd className="font-mono font-bold tabular-nums text-[#0A1628]">
                      {fmtUsd(pricing.equipmentValuation.depreciatedEquipmentFmv)}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <dt className="text-slate-600">Asset / Infrastructure Floor</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#0A1628]">
                      {fmtUsd(pricing.equipmentValuation.assetFloorValue)}
                    </dd>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2 bg-slate-50/70">
                    <dt className="text-slate-600">5-Yr Retool CapEx Liability</dt>
                    <dd className="font-mono font-bold tabular-nums text-amber-800">
                      {fmtUsd(pricing.equipmentValuation.fiveYearRetoolCapexLiability)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}

          {/* Lease Red-Flag Bankability Audit */}
          {leaseScore && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Lease Red-Flag Bankability Audit
                </h4>
                <span className="text-xs font-mono font-bold text-[#1B365D]">
                  {leaseScore.score}/100 · {leaseScore.verdict}
                </span>
              </div>
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="py-2 px-3">Clause</th>
                      <th className="py-2 px-3">Reading &amp; Negotiation Prompt</th>
                      <th className="py-2 px-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(leaseScore.checks ?? []).map((chk) => (
                      <tr key={chk.id}>
                        <td className="py-2 px-3 font-medium text-[#0A1628] align-top whitespace-nowrap">
                          {chk.label}
                        </td>
                        <td className="py-2 px-3 text-slate-600 align-top">
                          <div className="font-semibold text-slate-800">{chk.reading}</div>
                          <div className="text-[11px] text-slate-600 mt-0.5">{chk.negotiationPrompt}</div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums align-top whitespace-nowrap">
                          {chk.points}/{chk.maxPoints}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Active 4-Mode Strategy Playbook */}
          {strategy && (
            <div className="border border-slate-200 rounded-lg p-5 bg-[#F8FAFC] space-y-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2BB5B2]">
                  {MODE_TITLES[strategy.mode]}
                </div>
                <h4 className="text-base font-bold text-[#0A1628] mt-1">
                  {strategy.headlineVerdict}
                </h4>
                <p className="text-xs text-slate-700 leading-relaxed mt-1.5">
                  {strategy.executiveSummary}
                </p>
              </div>

              {strategy.keyMetrics.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {strategy.keyMetrics.map((m) => (
                    <div
                      key={m.label}
                      className="bg-white border border-slate-200 rounded-md p-3"
                    >
                      <div className="text-[11px] text-slate-500">{m.label}</div>
                      <div className="text-sm font-bold font-mono text-[#0A1628] mt-0.5">
                        {m.value}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{m.note}</div>
                    </div>
                  ))}
                </div>
              )}

              {strategy.actionPlan.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#0A1628]">Execution Playbook</div>
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {strategy.actionPlan.map((step) => (
                      <li key={step.title}>
                        <strong className="text-[#0A1628]">{step.title}</strong> ({step.impact} ·{' '}
                        {step.timeline}): {step.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {strategy.retoolRecommendation && (
                <div className="border-t border-slate-200 pt-3 text-xs">
                  <strong className="text-[#0A1628]">
                    Dexter Equipment Retool Recommendation ({strategy.retoolRecommendation.estimatedBudgetRange}):
                  </strong>{' '}
                  {strategy.retoolRecommendation.dexterMixSummary}
                </div>
              )}
            </div>
          )}

          {notes.trim() && (
            <div className="text-xs text-slate-700 border-t border-slate-200 pt-3">
              <strong className="text-[#0A1628]">Broker Call Notes:</strong> {notes}
            </div>
          )}

          {/* Legal & Trademark Footer */}
          <footer className="border-t border-slate-200 pt-4 text-[11px] text-slate-500 space-y-1">
            <p>{LEGAL_COPY.trademarkFooter}</p>
            <p>{LEGAL_COPY.notFinancialAdvice}</p>
            <p className="font-semibold text-[#1B365D]">{LEGAL_COPY.grandStageComplianceNotice}</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
