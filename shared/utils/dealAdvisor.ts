import {
  dealAdvisorInputSchema,
  dealAdvisoryResultSchema,
  type AdvisoryBullet,
  type AskingPriceVerdict,
  type DealAdvisorInput,
  type DealAdvisoryResult,
  type ParsedDealAdvisorInput,
  type ValuationBand,
} from '../schemas/dealAdvisor.ts';

function fmtUsd(value: number): string {
  const abs = Math.abs(Math.round(value));
  return `${value < 0 ? '-' : ''}$${abs.toLocaleString('en-US')}`;
}

function roundDealPrice(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (raw < 25_000) return Math.round(raw / 500) * 500;
  return Math.round(raw / 1_000) * 1_000;
}

function isTier1EquipmentBrand(brand: string): boolean {
  return /dexter|speed\s*queen|continental|girbau/i.test(brand);
}

function computeValuationBand(input: ParsedDealAdvisorInput): ValuationBand {
  // CANONICAL SINGLE SOURCE OF TRUTH: when the BOV valuation engine has produced a
  // canonical result for this deal, the advisor band is pinned to canonical figures
  // only — Mid = canonical value; Low/High = the nearest DISTINCT canonical anchor
  // below/above value chosen from {ask, SBA support}. No multiple is re-applied, no
  // SDE is re-derived, and no Open/Target/Walk figure may appear that is not
  // literally the ask, the canonical value, or the canonical SBA support. When no
  // distinct anchor exists on a side, that side coincides with Mid and the
  // rationale says so — the same figure is never dressed up as two anchors.
  if (input.canonicalValue && input.canonicalValue > 0) {
    const value = roundDealPrice(input.canonicalValue);
    const support =
      input.canonicalSbaSupport && input.canonicalSbaSupport > 0
        ? roundDealPrice(input.canonicalSbaSupport)
        : 0;
    const ask = input.askingPrice > 0 ? roundDealPrice(input.askingPrice) : 0;

    // Mid is always the canonical BOV value.
    const mid = value;

    // Low: the lowest DISTINCT canonical anchor below value — the ask when the
    // seller already asks below value, else SBA support when support itself
    // sits below value. When neither exists, the floor genuinely coincides
    // with the target; the rationale says so plainly instead of presenting
    // the same figure as two different anchors.
    let low = value;
    let lowRationale: string;
    if (ask > 0 && ask < value) {
      low = ask;
      lowRationale = `Canonical floor: the ${fmtUsd(ask)} asking price sits below the canonical BOV value — the ask itself is the floor.`;
    } else if (support > 0 && support < value) {
      low = support;
      lowRationale = `Canonical floor: SBA support (${fmtUsd(support)}) is the lowest canonical anchor below the BOV value (${fmtUsd(value)}) — financing, not value, is the binding constraint at the bottom of the band.`;
    } else {
      lowRationale = `Canonical floor coincides with the target: no lower canonical anchor exists — the ask (${fmtUsd(ask)}) and SBA support (${fmtUsd(support)}) both sit at or above the canonical BOV value (${fmtUsd(value)}), so the floor and the target are the same number, not two separate anchors.`;
    }

    // High: the highest DISTINCT canonical anchor above value — SBA support
    // when it exceeds value, else the ask when the ask exceeds value. When the
    // ask sits above SBA support, the rationale warns plainly that the ask is
    // not bankable at ask instead of letting the band imply that it is.
    let high = value;
    let highRationale: string;
    if (support > value) {
      high = support;
      highRationale =
        ask > support
          ? `Canonical SBA 1.25x DSCR supportable ceiling (${fmtUsd(support)}) from the valuation engine — the most a financed buyer can pay. The ${fmtUsd(ask)} ask sits above that ceiling, so the ask is NOT bankable at ask.`
          : `Canonical SBA 1.25x DSCR supportable ceiling (${fmtUsd(support)}) from the valuation engine — the most a financed buyer can pay.`;
    } else if (ask > value) {
      high = ask;
      highRationale = `Canonical ceiling: the ${fmtUsd(ask)} ask is the only anchor above the canonical BOV value, but it exceeds SBA support (${fmtUsd(support)}) — the ask is NOT bankable at ask; treat it as the seller's number, not a financeable price.`;
    } else {
      highRationale = `Canonical ceiling coincides with the target: neither SBA support (${fmtUsd(support)}) nor the ask (${fmtUsd(ask)}) exceeds the canonical BOV value (${fmtUsd(value)}), so the ceiling and the target are the same number, not two separate anchors.`;
    }

    return {
      low,
      mid,
      high,
      assetFloorApplied: false,
      sbaCapApplied: false,
      lowRationale,
      midRationale: `Canonical BOV target value (${input.adjustedMultiple.toFixed(2)}x verified SDE of ${fmtUsd(input.annualSde)}/yr) — single source of truth from the valuation engine.`,
      highRationale,
    };
  }

  const reAddon = input.realEstateIncluded ? Math.max(0, input.realEstateValue) : 0;
  const assetFloorTotal = Math.max(0, input.assetFloorValue) + reAddon;

  const hasWaterRedFlag =
    input.waterAuditStatus === 'Over-Stated Red Flag' ||
    (input.waterAuditVariancePct !== null && input.waterAuditVariancePct > 15);
  const shortLease = !input.realEstateIncluded && input.leaseRemainingYears < 10;
  const agingFleet = input.equipmentAgeYears > 10;

  // 1. Conservative Low Floor: max of Asset Floor or 2.5x-3.0x SDE discounted for fleet, lease, or water-bill risk
  let lowMultiple = 3.0;
  const lowDiscounts: string[] = [];
  if (agingFleet) {
    const disc = input.equipmentAgeYears >= 15 ? 0.4 : 0.25;
    lowMultiple -= disc;
    lowDiscounts.push(`${input.equipmentAgeYears}-yr fleet`);
  }
  if (shortLease) {
    const disc = input.leaseRemainingYears < 5 ? 0.5 : 0.3;
    lowMultiple -= disc;
    lowDiscounts.push(`${input.leaseRemainingYears}-yr lease`);
  }
  if (hasWaterRedFlag) {
    lowMultiple -= 0.3;
    lowDiscounts.push('water-bill red flag');
  }
  if (!input.booksVerified) {
    lowMultiple -= 0.15;
    lowDiscounts.push('unverified books');
  }
  lowMultiple = Math.max(2.25, Math.min(3.0, Math.round(lowMultiple * 100) / 100));

  const conservativeSdeValue = input.annualSde * lowMultiple + reAddon;
  const retoolOffset =
    agingFleet && input.fiveYearRetoolCapex > 0 ? input.fiveYearRetoolCapex * 0.35 : 0;
  const sdeFloorNetRetool = Math.max(0, conservativeSdeValue - retoolOffset);

  const assetFloorApplied = assetFloorTotal > sdeFloorNetRetool;
  const rawLow = Math.max(assetFloorTotal, sdeFloorNetRetool);

  // 2. Fair Market / SBA-Bankable Mid Target
  // Adjust for overstated water-bill revenue if flagged (capped at 25% haircut so math stays grounded)
  let waterHaircutFactor = 1.0;
  if (hasWaterRedFlag && input.waterAuditVariancePct !== null && input.waterAuditVariancePct > 15) {
    const excessRatio = (input.waterAuditVariancePct - 10) / 100;
    waterHaircutFactor = Math.max(0.75, 1 - Math.min(0.25, excessRatio * 0.6));
  }

  const effectiveSdeForMid = input.annualSde * waterHaircutFactor;
  const sdeTargetValue = effectiveSdeForMid * input.adjustedMultiple + reAddon;

  let sbaCapApplied = false;
  let rawMid = sdeTargetValue;
  if (input.maxSbaBankableOffer > 0 && sdeTargetValue > input.maxSbaBankableOffer) {
    if (input.maxSbaBankableOffer >= assetFloorTotal) {
      rawMid = input.maxSbaBankableOffer;
      sbaCapApplied = true;
    } else {
      // Turnaround where asset floor exceeds cash-flow SBA ceiling
      rawMid = Math.max(input.maxSbaBankableOffer, assetFloorTotal);
      sbaCapApplied = true;
    }
  }

  // 3. Top-of-Market Stretch Ceiling High
  const hasLongLease = input.realEstateIncluded || input.leaseRemainingYears >= 10;
  const hasModernTier1Fleet =
    isTier1EquipmentBrand(input.equipmentBrand) && input.equipmentAgeYears <= 7;
  const hasCleanBooks = input.booksVerified && !hasWaterRedFlag;

  let stretchMultiplier = 1.05;
  const justifiedCount = [hasLongLease, hasModernTier1Fleet, hasCleanBooks].filter(Boolean).length;
  if (justifiedCount === 3) {
    stretchMultiplier = 1.12;
  } else if (justifiedCount === 2) {
    stretchMultiplier = 1.08;
  }

  let low = roundDealPrice(rawLow);
  let mid = roundDealPrice(Math.max(rawMid, rawLow));

  // If SBA ceiling is viable above asset floor, strictly keep mid <= SBA 1.25x ceiling
  if (
    input.maxSbaBankableOffer > 0 &&
    input.maxSbaBankableOffer >= assetFloorTotal &&
    mid > roundDealPrice(input.maxSbaBankableOffer)
  ) {
    mid = roundDealPrice(input.maxSbaBankableOffer);
    sbaCapApplied = true;
  }

  // Enforce low <= mid invariant strictly
  if (low > mid) {
    low = mid;
  }

  let high = roundDealPrice(mid * stretchMultiplier);
  if (high < mid) {
    high = mid;
  }

  const lowRationale = assetFloorApplied
    ? `Anchored to ${fmtUsd(assetFloorTotal)} equipment & buildout asset floor (turnaround downside protection).`
    : `${lowMultiple.toFixed(2)}x SDE (${fmtUsd(input.annualSde)}/yr)${
        lowDiscounts.length > 0 ? ` discounted for ${lowDiscounts.join(', ')}` : ''
      }.`;

  const midRationale = sbaCapApplied
    ? `Capped at ${fmtUsd(input.maxSbaBankableOffer)} SBA 7(a) 1.25x DSCR bankable ceiling.`
    : `${input.adjustedMultiple.toFixed(2)}x CLEANBI™ ${input.cleanbiGrade}-adjusted SDE${
        waterHaircutFactor < 1 ? ' (water-audit adjusted)' : ''
      }${reAddon > 0 ? ` + ${fmtUsd(reAddon)} real estate` : ''}.`;

  const highRationale =
    justifiedCount === 3
      ? `Top-of-market stretch justified by ${input.realEstateIncluded ? 'owned real estate' : `${input.leaseRemainingYears}-yr lease`}, late-model ${input.equipmentBrand} fleet (${input.equipmentAgeYears} yrs), and verified P&L.`
      : `Modest +${Math.round((stretchMultiplier - 1) * 100)}% ceiling — higher multiples require 10+ yr lease, late-model Tier-1 fleet, and tax-verified P&L.`;

  return {
    low,
    mid,
    high,
    assetFloorApplied,
    sbaCapApplied,
    lowRationale,
    midRationale,
    highRationale,
  };
}

function computeAskingPriceVerdict(
  input: ParsedDealAdvisorInput,
  band: ValuationBand
): AskingPriceVerdict {
  if (input.askingPrice <= 0) {
    return {
      status: 'no_asking_price',
      label: 'Enter Asking Price to Benchmark',
      varianceDollars: 0,
      variancePct: 0,
      tone: 'slate',
      summary: `Fair market target sits at ${fmtUsd(band.mid)} (range ${fmtUsd(band.low)}–${fmtUsd(band.high)}). Enter a seller asking price to calculate exact spread and SBA bankability.`,
    };
  }

  const varianceDollars = Math.round(input.askingPrice - band.mid);
  const variancePct =
    band.mid > 0 ? Math.round(((input.askingPrice - band.mid) / band.mid) * 1000) / 10 : 0;

  const exceedsSbaCeiling =
    input.maxSbaBankableOffer > 0 && input.askingPrice > input.maxSbaBankableOffer * 1.005;
  // Canonical ceiling: when the valuation engine published a canonical SBA
  // support figure, the ask is compared against THAT figure directly, with no
  // tolerance — the 0.5% grace on maxSbaBankableOffer (a separately-derived
  // simulator figure) previously let an ask above the canonical ceiling
  // (e.g. $750,000 ask vs $749,000 support) slip through as "fairly priced"
  // whenever DSCR happened to pass.
  const exceedsCanonicalCeiling =
    typeof input.canonicalSbaSupport === 'number' &&
    input.canonicalSbaSupport > 0 &&
    input.askingPrice > input.canonicalSbaSupport;
  const failsDscr = input.effectiveDscr > 0 && input.effectiveDscr < 1.25;

  if (exceedsSbaCeiling || exceedsCanonicalCeiling || failsDscr) {
    const ceiling = exceedsCanonicalCeiling
      ? input.canonicalSbaSupport!
      : input.maxSbaBankableOffer;
    const overSba =
      ceiling > 0
        ? Math.max(0, Math.round(input.askingPrice - ceiling))
        : Math.max(0, varianceDollars);
    return {
      status: 'sba_unbankable',
      label: 'SBA Unbankable — Exceeds 1.25x DSCR Ceiling',
      varianceDollars,
      variancePct,
      tone: 'red',
      summary: `Asking ${fmtUsd(input.askingPrice)} sits ${fmtUsd(overSba)} above the ${fmtUsd(ceiling)} SBA 1.25x DSCR ceiling (live DSCR ${input.effectiveDscr.toFixed(2)}x). Requires a price cut or seller standby note to finance.`,
    };
  }

  if (variancePct > 7) {
    return {
      status: 'overpriced',
      label: `Overpriced by ${fmtUsd(varianceDollars)} (+${variancePct.toFixed(1)}%)`,
      varianceDollars,
      variancePct,
      tone: 'red',
      summary: `Asking ${fmtUsd(input.askingPrice)} is ${fmtUsd(varianceDollars)} (+${variancePct.toFixed(1)}%) above the ${fmtUsd(band.mid)} fair-market target. Anchor negotiations around ${fmtUsd(band.low)}–${fmtUsd(band.mid)}.`,
    };
  }

  if (variancePct < -7) {
    return {
      status: 'underpriced',
      label: 'Underpriced / Strong Buy',
      varianceDollars,
      variancePct,
      tone: 'emerald',
      summary: `Asking ${fmtUsd(input.askingPrice)} is ${fmtUsd(Math.abs(varianceDollars))} (${Math.abs(variancePct).toFixed(1)}%) below the ${fmtUsd(band.mid)} fair-market target with ${input.effectiveDscr.toFixed(2)}x SBA DSCR coverage. Move quickly to verify water bills and lock an LOI.`,
    };
  }

  return {
    status: 'fairly_priced',
    label: 'Fairly Priced',
    varianceDollars,
    variancePct,
    tone: varianceDollars <= 0 ? 'emerald' : 'amber',
    summary: `Asking ${fmtUsd(input.askingPrice)} sits within ${Math.abs(variancePct).toFixed(1)}% of the ${fmtUsd(band.mid)} fair-market target (${input.effectiveDscr.toFixed(2)}x DSCR). Focus diligence on water-bill verification, equipment age, and lease transfer terms.`,
  };
}

function buildWhatNumbersTellYou(
  input: ParsedDealAdvisorInput,
  band: ValuationBand,
  rentRatioPct: number,
  utilityRatioPct: number
): AdvisoryBullet[] {
  const bullets: AdvisoryBullet[] = [];

  // 1. Earnings & Multiple Reality
  const impliedAskMultiple =
    input.annualSde > 0 && input.askingPrice > 0
      ? (Math.max(0, input.askingPrice - (input.realEstateIncluded ? input.realEstateValue : 0)) /
          input.annualSde)
      : input.adjustedMultiple;
  bullets.push({
    id: 'earnings_multiple',
    title: 'Cash-Flow Multiple & SBA Coverage',
    detail: `Verified annual SDE of ${fmtUsd(input.annualSde)} supports a ${fmtUsd(band.mid)} mid valuation (${input.adjustedMultiple.toFixed(2)}x SDE).${
      input.askingPrice > 0
        ? ` At the ${fmtUsd(input.askingPrice)} ask (${impliedAskMultiple.toFixed(2)}x SDE), live SBA DSCR is ${input.effectiveDscr.toFixed(2)}x against the 1.25x lender floor.`
        : ` Max SBA 1.25x DSCR ceiling is ${fmtUsd(input.maxSbaBankableOffer)}.`
    }`,
    metricTag: `${input.effectiveDscr.toFixed(2)}x DSCR`,
    tone: input.effectiveDscr >= 1.25 ? 'positive' : 'danger',
  });

  // 2. Rent Ratio Signal
  const targetRentDollars = Math.round(input.monthlyGrossRevenue * 0.2);
  const isZeroRent = input.realEstateIncluded || input.monthlyRent <= 0 || rentRatioPct <= 0;
  bullets.push({
    id: 'rent_ratio',
    title: input.realEstateIncluded
      ? 'Owned Real Estate (0.0% Rent)'
      : isZeroRent
        ? 'Zero Rent Occupancy (0.0%)'
        : rentRatioPct <= 20
          ? 'Healthy Occupancy Cost'
          : rentRatioPct <= 25
            ? 'Tight Rent-to-Revenue Margin'
            : 'Rent Burden Above Bankable Ceiling',
    detail: input.realEstateIncluded
      ? `Real estate is included (${fmtUsd(input.realEstateValue)} est. value), enforcing 0.0% rent-to-revenue, eliminating landlord rent risk, and enabling 25-year blended SBA amortization.`
      : isZeroRent
        ? `0.0% rent-to-revenue eliminates monthly landlord occupancy drag across ${fmtUsd(input.monthlyGrossRevenue)}/mo gross revenue.`
        : `Monthly rent of ${fmtUsd(input.monthlyRent)} equals ${rentRatioPct.toFixed(1)}% of ${fmtUsd(input.monthlyGrossRevenue)}/mo gross revenue (target ≤ 20%, or ${fmtUsd(targetRentDollars)}/mo).`,
    metricTag: input.realEstateIncluded
      ? 'Owned RE · 0.0%'
      : `${rentRatioPct.toFixed(1)}% Rent`,
    tone:
      isZeroRent || rentRatioPct <= 20
        ? 'positive'
        : rentRatioPct <= 25
          ? 'warning'
          : 'danger',
  });

  // 3. Water-Bill Audit OR Lease Horizon Signal
  if (input.waterAuditVariancePct !== null && input.waterImpliedMonthlyRevenue !== null) {
    const signed = `${input.waterAuditVariancePct >= 0 ? '+' : ''}${input.waterAuditVariancePct.toFixed(1)}%`;
    bullets.push({
      id: 'water_audit_signal',
      title: `Water-Bill Audit: ${input.waterAuditStatus ?? 'Audited'}`,
      detail: `Municipal water usage implies ${fmtUsd(input.waterImpliedMonthlyRevenue)}/mo in wash volume vs. ${fmtUsd(input.monthlyGrossRevenue)}/mo seller-stated gross (${signed} variance).`,
      metricTag: `${signed} Water`,
      tone:
        input.waterAuditStatus === 'Over-Stated Red Flag'
          ? 'danger'
          : input.waterAuditStatus === 'Under-Reported'
            ? 'warning'
            : 'positive',
    });
  } else {
    bullets.push({
      id: 'lease_horizon',
      title:
        input.realEstateIncluded || input.leaseRemainingYears >= 10
          ? 'SBA-Compliant Lease Control'
          : 'Lease Horizon Blocks SBA 7(a)',
      detail: input.realEstateIncluded
        ? `Fee-simple real estate removes lease expiration risk and unlocks 25-year SBA financing.`
        : input.leaseStructureLabel
          ? `Lease control: ${input.leaseStructureLabel} (${
              input.leaseRemainingYears >= 10
                ? 'clears the 10-year SBA 7(a) minimum term requirement'
                : `short of the 10-year SBA 7(a) minimum — landlord extension required before bank approval`
            }).`
          : `${input.leaseRemainingYears} years remaining on the lease (${
              input.leaseRemainingYears >= 10
                ? 'clears the 10-year SBA 7(a) minimum term requirement'
                : `short of the 10-year SBA 7(a) minimum by ${10 - input.leaseRemainingYears} years — landlord extension required before bank approval`
            }).`,
      metricTag: input.realEstateIncluded ? 'Owned RE' : `${input.leaseRemainingYears} Yr Lease`,
      tone: input.realEstateIncluded || input.leaseRemainingYears >= 10 ? 'positive' : 'danger',
    });
  }

  // 4. Equipment Fleet & Asset Floor Signal
  bullets.push({
    id: 'equipment_asset_floor',
    title: `${input.equipmentBrand} Fleet (${input.equipmentAgeYears} Yrs Avg Age)`,
    detail: `Asset & buildout floor is ${fmtUsd(input.assetFloorValue)}${
      input.fiveYearRetoolCapex > 0
        ? ` with ${fmtUsd(input.fiveYearRetoolCapex)} in projected 5-year retool CapEx.`
        : ` with minimal immediate replacement CapEx.`
    }`,
    metricTag: `${input.equipmentAgeYears} Yr Fleet`,
    tone: input.equipmentAgeYears <= 7 ? 'positive' : input.equipmentAgeYears <= 10 ? 'warning' : 'danger',
  });

  // 5. Location CLEANBI™ + Live EIA Utility Context (keeps total at 5 max)
  if (input.cleanbiScore !== null || input.eiaElectricCentsPerKwh !== null || utilityRatioPct > 0) {
    const parts: string[] = [];
    if (input.cleanbiScore !== null) {
      parts.push(`CLEANBI™ Grade ${input.cleanbiGrade} (${input.cleanbiScore}/100)`);
    } else {
      parts.push(`CLEANBI™ Grade ${input.cleanbiGrade} band`);
    }
    if (input.eiaElectricCentsPerKwh !== null && input.eiaGasDollarsPerMcf !== null) {
      parts.push(
        `live ${input.eiaState ?? 'state'} EIA commercial rates at ${input.eiaElectricCentsPerKwh.toFixed(2)}¢/kWh & $${input.eiaGasDollarsPerMcf.toFixed(2)}/Mcf`
      );
    } else if (utilityRatioPct > 0) {
      parts.push(`utilities at ${utilityRatioPct.toFixed(1)}% of gross (${fmtUsd(input.monthlyUtilities)}/mo)`);
    }
    bullets.push({
      id: 'location_utility_context',
      title: 'Market Grade & Utility Profile',
      detail: `${parts.join(' paired with ')}. Data Confidence sits at ${Math.round(input.dataConfidencePct)}% (96% max digital ceiling).`,
      metricTag:
        input.cleanbiScore !== null ? `${input.cleanbiGrade} · ${input.cleanbiScore}/100` : `${Math.round(input.dataConfidencePct)}% Conf.`,
      tone:
        (input.cleanbiScore ?? 75) >= 80 && utilityRatioPct <= 24
          ? 'positive'
          : utilityRatioPct > 25
            ? 'warning'
            : 'neutral',
    });
  }

  return bullets.slice(0, 5);
}

function buildRecommendedStructure(
  input: ParsedDealAdvisorInput,
  band: ValuationBand
): { structure: string; rationale: string } {
  if (!input.realEstateIncluded && input.leaseRemainingYears < 10) {
    return {
      structure: 'Seller Financing Required (or 10+ Yr Lease Extension Before SBA)',
      rationale: `With only ${input.leaseRemainingYears} years remaining on the lease, SBA 7(a) lenders will decline a standard 10-year note. Structure 20–25% down with a 5–7 year seller note, or make LOI contingent on a landlord extension to 10+ years.`,
    };
  }

  const exceedsSba =
    (input.maxSbaBankableOffer > 0 && input.askingPrice > input.maxSbaBankableOffer * 1.005) ||
    (input.effectiveDscr > 0 && input.effectiveDscr < 1.25);

  if (exceedsSba) {
    return {
      structure: 'Price Reduction to Mid Band + 10% Full-Standby Seller Note',
      rationale: `At ${fmtUsd(input.askingPrice)}, live DSCR (${input.effectiveDscr.toFixed(2)}x) misses the 1.25x SBA threshold. Bring purchase price down to ${fmtUsd(band.mid)} or shift 15–20% into a 24-month full-standby seller note so bankable coverage clears 1.25x.`,
    };
  }

  if (input.realEstateIncluded) {
    return {
      structure: 'SBA 7(a) / 504 Blended Real Estate (10% Down · 25-Yr Amortization)',
      rationale: `Owner-occupied real estate (${fmtUsd(input.realEstateValue)}) stretches SBA amortization to 25 years, lowering monthly debt service and keeping DSCR strong at ${input.effectiveDscr.toFixed(2)}x.`,
    };
  }

  return {
    structure: 'SBA 7(a) 10% Buyer Down + 10% Full-Standby Seller Note (10-Yr Term)',
    rationale: `Clears the 1.25x SBA DSCR threshold (${input.effectiveDscr.toFixed(2)}x) with ${
      input.leaseStructureLabel ?? `${input.leaseRemainingYears}+ years`
    } of lease control. A 10% full-standby seller note preserves buyer liquidity for working capital and day-1 tune-ups.`,
  };
}

function buildBuyerLeveragePoints(
  input: ParsedDealAdvisorInput,
  band: ValuationBand,
  rentRatioPct: number,
  utilityRatioPct: number
): AdvisoryBullet[] {
  const points: AdvisoryBullet[] = [];

  if (
    input.waterAuditStatus === 'Over-Stated Red Flag' ||
    (input.waterAuditVariancePct !== null && input.waterAuditVariancePct > 15)
  ) {
    const pct = input.waterAuditVariancePct ?? 15;
    const gap =
      input.waterImpliedMonthlyRevenue !== null
        ? Math.max(0, Math.round(input.monthlyGrossRevenue - input.waterImpliedMonthlyRevenue))
        : 0;
    const annualizedValImpact = Math.round(gap * 12 * 0.55 * input.adjustedMultiple);
    points.push({
      id: 'lev_water_overstated',
      title: 'Water-Bill Overstatement Discount',
      detail: `Stated revenue exceeds water-implied volume by +${pct.toFixed(1)}%${
        gap > 0 ? ` (${fmtUsd(gap)}/mo gap)` : ''
      }. Re-price offer strictly on water-verified cash flow and require 12 months of utility bills + bank statements.`,
      metricTag: `+${pct.toFixed(1)}% Over-Stated`,
      tone: 'danger',
      dollarImpact: annualizedValImpact > 0 ? -annualizedValImpact : undefined,
    });
  }

  if (!input.realEstateIncluded && rentRatioPct > 20) {
    const excessMonthlyRent = Math.max(
      0,
      Math.round(input.monthlyRent - input.monthlyGrossRevenue * 0.2)
    );
    const valDrag = Math.round(excessMonthlyRent * 12 * input.adjustedMultiple);
    points.push({
      id: 'lev_high_rent',
      title: 'Excess Rent-to-Revenue Margin Drag',
      detail: `Rent at ${rentRatioPct.toFixed(1)}% (${fmtUsd(input.monthlyRent)}/mo) exceeds the 20% bankable benchmark by ${fmtUsd(excessMonthlyRent)}/mo (${fmtUsd(excessMonthlyRent * 12)}/yr). Negotiate landlord rent abatement or deduct ~${fmtUsd(valDrag)} from purchase price.`,
      metricTag: `${rentRatioPct.toFixed(1)}% Rent`,
      tone: rentRatioPct > 25 ? 'danger' : 'warning',
      dollarImpact: -valDrag,
    });
  }

  if (input.equipmentAgeYears > 10) {
    const retoolEst =
      input.fiveYearRetoolCapex > 0
        ? input.fiveYearRetoolCapex
        : Math.round(input.washerCount * 3_500);
    points.push({
      id: 'lev_old_equipment',
      title: 'Aging Fleet Retool CapEx Credit',
      detail: `${input.equipmentBrand} machines average ${input.equipmentAgeYears} years old with an estimated ${fmtUsd(retoolEst)} in 5-year retool CapEx. Request a direct price credit or seller financing holdback to absorb near-term replacements.`,
      metricTag: `${input.equipmentAgeYears} Yr Fleet`,
      tone: 'warning',
      dollarImpact: -retoolEst,
    });
  }

  if (!input.realEstateIncluded && input.leaseRemainingYears < 10) {
    points.push({
      id: 'lev_short_lease',
      title: 'Sub-10-Year Lease SBA Disqualifier',
      detail: `Only ${input.leaseRemainingYears} years remain on the lease, disqualifying standard 10-year SBA 7(a) loans. Use the reduced cash-only buyer pool to anchor at ${fmtUsd(band.low)} or require a seller-paid lease extension to 10+ years.`,
      metricTag: `${input.leaseRemainingYears} Yr Lease`,
      tone: 'danger',
    });
  }

  if (
    utilityRatioPct > 24 ||
    (input.eiaElectricCentsPerKwh !== null && input.eiaElectricCentsPerKwh >= 15)
  ) {
    const eiaNote =
      input.eiaElectricCentsPerKwh !== null
        ? ` (live ${input.eiaState ?? 'state'} EIA commercial electric at ${input.eiaElectricCentsPerKwh.toFixed(2)}¢/kWh)`
        : '';
    points.push({
      id: 'lev_high_utility',
      title: 'Elevated Utility Cost Pressure',
      detail: `Utilities run ${utilityRatioPct.toFixed(1)}% of gross (${fmtUsd(input.monthlyUtilities)}/mo)${eiaNote}. Audit high-water top loaders and gas dryer burners before closing to protect net SDE.`,
      metricTag: `${utilityRatioPct.toFixed(1)}% Utilities`,
      tone: 'warning',
    });
  }

  if (!input.booksVerified || input.dataConfidencePct < 74) {
    points.push({
      id: 'lev_unverified_books',
      title: 'Unverified Coin-Op / P&L Haircut',
      detail: `Data Confidence is only ${Math.round(input.dataConfidencePct)}%. Never pay a card-verified multiple for unverified coin income — make closing contingent on IRS Form 4506-C tax transcripts and 12 months of water & gas bills.`,
      metricTag: `${Math.round(input.dataConfidencePct)}% Conf.`,
      tone: 'warning',
    });
  }

  if (points.length === 0) {
    points.push({
      id: 'lev_clean_deal_anchor',
      title: 'Clean Store — Anchor on SBA 1.25x DSCR Ceiling',
      detail: `Fundamentals are clean (${input.realEstateIncluded ? '0.0% rent · Owned RE' : `${rentRatioPct.toFixed(1)}% rent, ${input.leaseRemainingYears}-yr lease`}, ${input.equipmentAgeYears}-yr fleet). Anchor opening offer at ${fmtUsd(band.low)} citing closing costs and working capital reserves, targeting ${fmtUsd(band.mid)}.`,
      metricTag: `${fmtUsd(band.low)} Open`,
      tone: 'positive',
    });
  }

  return points.slice(0, 4);
}

function buildSellerValueBoosters(
  input: ParsedDealAdvisorInput,
  band: ValuationBand
): AdvisoryBullet[] {
  const boosters: AdvisoryBullet[] = [];

  // 1. Lease extension unlock (if < 10 yrs and no RE)
  if (!input.realEstateIncluded && input.leaseRemainingYears < 10) {
    const sbaUnlock =
      input.sbaThresholdIfLeaseExtended && input.sbaThresholdIfLeaseExtended > band.mid
        ? roundDealPrice(input.sbaThresholdIfLeaseExtended - band.mid)
        : roundDealPrice(input.annualSde * 0.45);
    boosters.push({
      id: 'boost_lease_extension',
      title: 'Extend Lease to 10+ Years Before Listing',
      detail: `Extending your ${input.leaseRemainingYears}-year lease to 10+ years (including options) unlocks SBA 7(a) buyers putting 10% down — expanding your buyer pool and adding an estimated +${fmtUsd(sbaUnlock)} in exit value.`,
      metricTag: `+${fmtUsd(sbaUnlock)}`,
      tone: 'positive',
      dollarImpact: sbaUnlock,
    });
  }

  // 2. Vend-price $0.25/turn lift — exact deterministic math
  const annualTurns = input.washerCount * input.baseTpd * 365;
  const vendLiftAnnualSde = Math.round(annualTurns * 0.25);
  const vendLiftValuation = roundDealPrice(vendLiftAnnualSde * input.adjustedMultiple);
  boosters.push({
    id: 'boost_vend_price',
    title: 'Implement +$0.25/Turn Vend-Price Adjustment',
    detail: `Across ${input.washerCount} washers averaging ${input.baseTpd.toFixed(1)} TPD (current avg $${input.baseAvgVendPrice.toFixed(2)}), raising vend by $0.25/turn adds ~${fmtUsd(vendLiftAnnualSde)}/yr in pure-margin SDE (+${fmtUsd(vendLiftValuation)} at ${input.adjustedMultiple.toFixed(2)}x multiple).`,
    metricTag: `+${fmtUsd(vendLiftValuation)}`,
    tone: 'positive',
    dollarImpact: vendLiftValuation,
  });

  // 3. Documentation / Data Confidence to 96%
  if (input.dataConfidencePct < 96) {
    const confidenceLiftVal = roundDealPrice(input.annualSde * 0.25);
    boosters.push({
      id: 'boost_data_package',
      title: 'Assemble Lender-Ready Utility & Tax Package (96% Confidence)',
      detail: `Organizing 12 months of municipal water bills, 3 years of tax returns, and a serial-numbered machine schedule lifts Data Confidence from ${Math.round(input.dataConfidencePct)}% to 96% — defending ~+${fmtUsd(confidenceLiftVal)} (+0.25x SDE) against buyer diligence haircuts.`,
      metricTag: `${Math.round(input.dataConfidencePct)}% → 96%`,
      tone: 'positive',
      dollarImpact: confidenceLiftVal,
    });
  }

  // 4. Offer 10% Standby Seller Note to expand SBA leverage
  const sellerNoteAmount = roundDealPrice(band.mid * 0.1);
  boosters.push({
    id: 'boost_seller_note',
    title: 'Offer a 10% Standby Seller Note to Hold Top Price',
    detail: `Carrying a ${fmtUsd(sellerNoteAmount)} (10%) seller note lets SBA 7(a) buyers close with 10% down instead of 20–25%, helping you defend your ${fmtUsd(band.high)} list anchor and close near ${fmtUsd(band.mid)}.`,
    metricTag: `${fmtUsd(sellerNoteAmount)} Note`,
    tone: 'neutral',
  });

  return boosters.slice(0, 3);
}

function buildSellerObjections(
  input: ParsedDealAdvisorInput,
  rentRatioPct: number
): AdvisoryBullet[] {
  const objections: AdvisoryBullet[] = [];

  if (
    input.waterAuditStatus === 'Over-Stated Red Flag' ||
    (input.waterAuditVariancePct !== null && input.waterAuditVariancePct > 15)
  ) {
    objections.push({
      id: 'obj_water_gap',
      title: 'Buyers Will Flag Water-to-Revenue Gap',
      detail: `Water usage shows a +${(input.waterAuditVariancePct ?? 15).toFixed(1)}% variance against stated gross (${fmtUsd(input.monthlyGrossRevenue)}/mo). Document WDF, soap/vending, or drop-off revenue separately so buyers do not discount your entire P&L.`,
      metricTag: 'High Risk',
      tone: 'danger',
    });
  }

  if (!input.realEstateIncluded && rentRatioPct > 20) {
    objections.push({
      id: 'obj_rent_ratio',
      title: 'SBA Underwriters Will Scrutinize Rent Ratio',
      detail: `At ${rentRatioPct.toFixed(1)}% of gross (${fmtUsd(input.monthlyRent)}/mo), lenders will ask how margins survive inflation. Show CAM/NNN caps, multi-year rent schedule, and vend-price headroom.`,
      metricTag: `${rentRatioPct.toFixed(1)}% Rent`,
      tone: 'warning',
    });
  }

  if (input.equipmentAgeYears > 10) {
    objections.push({
      id: 'obj_fleet_age',
      title: 'Buyers Will Price In Retool CapEx',
      detail: `At ${input.equipmentAgeYears} years average age, buyers will model ~${fmtUsd(input.fiveYearRetoolCapex || input.washerCount * 3500)} in retool costs. Provide maintenance logs, bearing/seal service records, and working machine uptime counts.`,
      metricTag: `${input.equipmentAgeYears} Yr Fleet`,
      tone: 'warning',
    });
  }

  if (!input.realEstateIncluded && input.leaseRemainingYears < 10) {
    objections.push({
      id: 'obj_lease_term',
      title: 'Short Lease Eliminates SBA Buyers',
      detail: `${input.leaseRemainingYears} years remaining prevents standard 10-year SBA loans. Speak with your landlord before going to market to pre-approve a fresh 10-year assignment/option rider.`,
      metricTag: `${input.leaseRemainingYears} Yr Lease`,
      tone: 'danger',
    });
  }

  if (objections.length === 0) {
    objections.push({
      id: 'obj_standard_diligence',
      title: 'Standard SBA Verification Scrutiny',
      detail: `Expect buyers to request 12 months of water/gas/electric bills, 3 years of tax returns, and a 2-week coin/card count audit to verify ${fmtUsd(input.annualSde)}/yr SDE before releasing contingencies.`,
      metricTag: 'Diligence Prep',
      tone: 'neutral',
    });
  }

  return objections.slice(0, 3);
}

/**
 * Pure, deterministic Executive Deal Advisor engine.
 * Computes Low/Mid/High valuation bands, Asking Price verdict, Buyer & Seller playbooks,
 * and clipboard-ready executive briefs strictly from real ActiveDealContext numbers.
 */
/**
 * Headline anchor formatting with honest dedupe: when two (or all three)
 * anchors genuinely coincide, they are printed ONCE with a combined label —
 * never as the same figure repeated as if they were different anchors
 * (e.g. "Open at $704,000, Target $704,000" when the floor and the target are
 * the same canonical number).
 */
function formatBuyerAnchorTrio(open: number, target: number, walk: number): string {
  if (open === target && target === walk)
    return `Single anchor ${fmtUsd(open)} — Open, Target, and Walk-Away all coincide`;
  if (open === target) return `Open/Target ${fmtUsd(open)}, Walk at ${fmtUsd(walk)}`;
  if (target === walk) return `Open at ${fmtUsd(open)}, Target/Walk ${fmtUsd(target)}`;
  return `Open at ${fmtUsd(open)}, Target ${fmtUsd(target)}, Walk at ${fmtUsd(walk)}`;
}

/**
 * Raw band line (briefs, exports) with the same honest dedupe as the headline
 * trios: when two anchors coincide they are printed ONCE with a combined label
 * and coincidence wording — never as the same figure repeated as if it were
 * two separate anchors (e.g. "Low $704,000 | Mid (Target) $704,000").
 */
export function formatValuationBandLine(
  band: ValuationBand,
  labels: { low: string; mid: string; high: string } = {
    low: 'Low',
    mid: 'Mid (Target)',
    high: 'High',
  }
): string {
  const { low, mid, high } = band;
  if (low === mid && mid === high)
    return `${labels.low} / ${labels.mid} / ${labels.high} all coincide at ${fmtUsd(low)} — a single anchor, not three separate ones`;
  if (low === mid)
    return `${labels.low} and ${labels.mid} coincide at ${fmtUsd(low)} — no lower distinct anchor exists | ${labels.high} ${fmtUsd(high)}`;
  if (mid === high)
    return `${labels.low} ${fmtUsd(low)} | ${labels.mid} and ${labels.high} coincide at ${fmtUsd(mid)} — no higher distinct anchor exists`;
  return `${labels.low} ${fmtUsd(low)} | ${labels.mid} ${fmtUsd(mid)} | ${labels.high} ${fmtUsd(high)}`;
}

function formatSellerAnchorTrio(list: number, close: number, floor: number): string {
  if (list === close && close === floor)
    return `Single anchor ${fmtUsd(list)} — List, Expected Close, and Walk-Away Floor all coincide`;
  if (close === floor)
    return `List at ${fmtUsd(list)} — Expect ${fmtUsd(close)} Close, which is also the Walk-Away Floor`;
  if (list === close) return `List/Expect Close ${fmtUsd(list)}, Hold Firm at ${fmtUsd(floor)}`;
  return `List at ${fmtUsd(list)} — Expect ${fmtUsd(close)} Close, Hold Firm at ${fmtUsd(floor)}`;
}

export function generateDealAdvisory(rawInput: DealAdvisorInput): DealAdvisoryResult {
  const parsedInput = dealAdvisorInputSchema.parse(rawInput);
  const input: ParsedDealAdvisorInput = parsedInput.realEstateIncluded
    ? { ...parsedInput, monthlyRent: 0 }
    : parsedInput;

  const rentRatioPct =
    input.realEstateIncluded || input.monthlyRent <= 0 || input.monthlyGrossRevenue <= 0
      ? 0
      : Math.round((input.monthlyRent / input.monthlyGrossRevenue) * 1000) / 10;
  const utilityRatioPct =
    input.monthlyGrossRevenue > 0
      ? Math.round((input.monthlyUtilities / input.monthlyGrossRevenue) * 1000) / 10
      : 0;

  const band = computeValuationBand(input);
  const askingVerdict = computeAskingPriceVerdict(input, band);
  const whatNumbersTellYou = buildWhatNumbersTellYou(input, band, rentRatioPct, utilityRatioPct);
  const { structure, rationale } = buildRecommendedStructure(input, band);

  // Buyer Playbook
  const buyerOpeningOffer = band.low;
  const buyerTargetClose = band.mid;
  // Enforce SBA 1.25x DSCR cap on buyer hardWalkAway when SBA ceiling is active and viable
  const buyerHardWalkAway =
    input.maxSbaBankableOffer > 0 && input.maxSbaBankableOffer >= band.low
      ? Math.min(band.high, Math.max(band.mid, roundDealPrice(input.maxSbaBankableOffer)))
      : band.high;

  let buyerHeadline: string;
  if (askingVerdict.status === 'sba_unbankable') {
    const overSba =
      input.maxSbaBankableOffer > 0
        ? Math.max(0, Math.round(input.askingPrice - input.maxSbaBankableOffer))
        : Math.max(0, askingVerdict.varianceDollars);
    buyerHeadline = `SBA Unbankable by ${fmtUsd(overSba)} (${input.effectiveDscr.toFixed(2)}x DSCR) — ${formatBuyerAnchorTrio(buyerOpeningOffer, buyerTargetClose, buyerHardWalkAway)}`;
  } else if (askingVerdict.status === 'overpriced') {
    buyerHeadline = `Overpriced by ${fmtUsd(askingVerdict.varianceDollars)} — ${formatBuyerAnchorTrio(buyerOpeningOffer, buyerTargetClose, buyerHardWalkAway)}`;
  } else if (askingVerdict.status === 'underpriced') {
    buyerHeadline = `Underpriced by ${fmtUsd(Math.abs(askingVerdict.varianceDollars))} (Strong Buy) — ${formatBuyerAnchorTrio(buyerOpeningOffer, buyerTargetClose, buyerHardWalkAway)}`;
  } else if (askingVerdict.status === 'fairly_priced') {
    buyerHeadline = `Fairly Priced Near Market Target — ${formatBuyerAnchorTrio(buyerOpeningOffer, buyerTargetClose, buyerHardWalkAway)}`;
  } else {
    buyerHeadline = `Target Acquisition Range — ${formatBuyerAnchorTrio(buyerOpeningOffer, buyerTargetClose, buyerHardWalkAway)}`;
  }

  const buyerLeveragePoints = buildBuyerLeveragePoints(input, band, rentRatioPct, utilityRatioPct);
  const buyerNextSteps: [string, string, string] = [
    input.waterAuditStatus === null
      ? `Pull 12 months of municipal water & sewer bills to audit the ${fmtUsd(input.monthlyGrossRevenue)}/mo stated gross before signing an LOI.`
      : `Verify 12 months of water & utility invoices alongside bank statements to lock down the ${input.waterAuditStatus} (${input.waterAuditVariancePct !== null ? `${input.waterAuditVariancePct >= 0 ? '+' : ''}${input.waterAuditVariancePct.toFixed(1)}%` : 'audited'}) revenue baseline.`,
    !input.realEstateIncluded && input.leaseRemainingYears < 10
      ? `Make LOI strictly contingent on landlord extending the ${input.leaseRemainingYears}-year lease to 10+ years with capped CAM/NNN increases.`
      : `Review the full lease assignment clause and confirm ${input.realEstateIncluded ? 'commercial appraisal & environmental Phase I' : `remaining ${input.leaseRemainingYears}-year option notice dates`} with an SBA lender.`,
    `Submit a structured LOI opening at ${fmtUsd(buyerOpeningOffer)} (hard cap ${fmtUsd(buyerHardWalkAway)}) with ${structure} and a 14-day coin/card audit contingency.`,
  ];

  // Seller Playbook
  const sellerListPrice = band.high;
  const sellerExpectedClose = band.mid;
  const sellerWalkAwayFloor = band.low;
  const sellerHeadline = formatSellerAnchorTrio(
    sellerListPrice,
    sellerExpectedClose,
    sellerWalkAwayFloor
  );
  const sellerValueBoosters = buildSellerValueBoosters(input, band);
  const sellerObjections = buildSellerObjections(input, rentRatioPct);

  const COMPLIANCE_LINE =
    'Brokerage Compliance Notice: Analytical valuations, offer ladders, and negotiation scripts are decision-support tools only. Formal listing agreements, Letters of Intent (LOIs), and final offers routed through Grand Stage Exits require managing principal review and signature.';

  // Formatted Plain-English Clipboard Briefs
  const buyerBriefLines = [
    `WASHBIZHUB EXECUTIVE BUYER BRIEF — ${input.propertyLabel}`,
    `Verdict: ${buyerHeadline}`,
    `Asking Price Check: ${askingVerdict.label}`,
    `Valuation Band: ${formatValuationBandLine(band)}`,
    `Recommended Financing: ${structure}`,
    '',
    'WHAT THE NUMBERS SAY:',
    ...whatNumbersTellYou.map((b) => `- ${b.title} (${b.metricTag}): ${b.detail}`),
    '',
    'NEGOTIATION LEVERAGE:',
    ...buyerLeveragePoints.map((b) => `- ${b.title}: ${b.detail}`),
    '',
    'PRE-LOI NEXT STEPS:',
    ...buyerNextSteps.map((s, idx) => `${idx + 1}. ${s}`),
    '',
    COMPLIANCE_LINE,
  ].join('\n');

  const sellerBriefLines = [
    `WASHBIZHUB EXECUTIVE SELLER BRIEF — ${input.propertyLabel}`,
    `Pricing Strategy: ${sellerHeadline}`,
    `Valuation Band: ${formatValuationBandLine(band, { low: 'Walk-Away Floor', mid: 'Expected Close', high: 'List Anchor' })}`,
    `Buyer Financing Profile: ${structure}`,
    '',
    'WHAT THE NUMBERS SAY:',
    ...whatNumbersTellYou.map((b) => `- ${b.title} (${b.metricTag}): ${b.detail}`),
    '',
    'PRE-SALE VALUE BOOSTERS:',
    ...sellerValueBoosters.map((b) => `- ${b.title} (${b.metricTag}): ${b.detail}`),
    '',
    'LIKELY BUYER / SBA OBJECTIONS TO PRE-EMPT:',
    ...sellerObjections.map((b) => `- ${b.title}: ${b.detail}`),
    '',
    COMPLIANCE_LINE,
  ].join('\n');

  return dealAdvisoryResultSchema.parse({
    band,
    askingVerdict,
    whatNumbersTellYou,
    buyer: {
      headlineVerdict: buyerHeadline,
      openingOffer: buyerOpeningOffer,
      targetClose: buyerTargetClose,
      hardWalkAway: buyerHardWalkAway,
      recommendedStructure: structure,
      structureRationale: rationale,
      leveragePoints: buyerLeveragePoints,
      nextSteps: buyerNextSteps,
    },
    seller: {
      headlineVerdict: sellerHeadline,
      recommendedListPrice: sellerListPrice,
      expectedClosePrice: sellerExpectedClose,
      walkAwayFloor: sellerWalkAwayFloor,
      recommendedStructure: structure,
      structureRationale: rationale,
      valueBoosters: sellerValueBoosters,
      buyerObjections: sellerObjections,
    },
    briefText: {
      buyer: buyerBriefLines,
      seller: sellerBriefLines,
    },
  });
}
