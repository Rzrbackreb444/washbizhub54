/**
 * WashBizHub Institutional Lease Red-Flag Scorer (SBA Bankability, Dollar Haircuts & Redline Engine).
 * Pure deterministic logic decoupled from UI for unit testing.
 *
 * Evaluates all 7 commercial laundry lease clauses with exact dollar valuation haircuts
 * and attorney-ready redline negotiation language:
 *  1. <10-yr SBA Lease Cliff (Base + Options vs. SBA 10-Yr Rule)
 *  2. Rent-to-Revenue % Ceiling (<=20% SBA target)
 *  3. Annual Base Rent Escalators
 *  4. CAM / NNN Pass-Through Caps
 *  5. Assignment / Sublet Restrictions & Transfer Fees
 *  6. Demolition / Relocation Clauses
 *  7. HVAC / Roof Structural Liability & Personal Guarantee Release
 */

export type AssignmentClauseRisk =
  | 'clear_assignable'
  | 'landlord_consent_required'
  | 'restrictive_or_recapture';

export type DemolitionClauseRisk =
  | 'none'
  | 'long_notice_buyout'
  | 'active_demo_clause';

export type CamPassThroughRisk =
  | 'gross_or_capped_5pct'
  | 'uncapped_controllable_cam'
  | 'uncapped_with_capital_passthrough';

export type HvacRoofLiabilityRisk =
  | 'landlord_structural'
  | 'tenant_capped_annual'
  | 'tenant_full_replacement';

export type PersonalGuaranteeRisk =
  | 'burn_off_24mo'
  | 'good_guy_limited'
  | 'uncapped_full_term';

export interface LeaseRedFlagInput {
  realEstateIncluded: boolean;
  leaseYearsRemaining: number;
  leaseOptionYears: number;
  rentToRevenuePercent: number;
  annualEscalatorPercent: number; // e.g., 3.0 means 3% annual bump
  assignmentClause: AssignmentClauseRisk;
  demolitionClause: DemolitionClauseRisk;
  /** Optional institutional clause inputs (default to standard market baselines for backward compatibility) */
  camPassThroughRisk?: CamPassThroughRisk;
  hvacRoofLiability?: HvacRoofLiabilityRisk;
  personalGuaranteeRisk?: PersonalGuaranteeRisk;
  /** Optional store financial scale for exact dollar haircut calculation */
  annualGrossRevenueUsd?: number;
  askingPriceUsd?: number;
}

export const DEFAULT_LEASE_RED_FLAG_INPUT: LeaseRedFlagInput = {
  realEstateIncluded: false,
  leaseYearsRemaining: 7,
  leaseOptionYears: 5,
  rentToRevenuePercent: 16.3,
  annualEscalatorPercent: 3.0,
  assignmentClause: 'landlord_consent_required',
  demolitionClause: 'none',
  camPassThroughRisk: 'gross_or_capped_5pct',
  hvacRoofLiability: 'landlord_structural',
  personalGuaranteeRisk: 'burn_off_24mo',
  annualGrossRevenueUsd: 320_000,
  askingPriceUsd: 450_000,
};

export type LeaseCheckStatus = 'pass' | 'caution' | 'red_flag';

export type LeaseCheckId =
  | 'term'
  | 'rent_ratio'
  | 'escalator'
  | 'cam_cap'
  | 'assignment'
  | 'demolition'
  | 'hvac_roof'
  | 'personal_guarantee';

export interface LeaseRedFlagCheck {
  id: LeaseCheckId;
  label: string;
  status: LeaseCheckStatus;
  points: number;
  maxPoints: number;
  reading: string;
  dollarHaircutUsd: number;
  negotiationPrompt: string;
  redlineClause: string;
}

export type LeaseBankabilityVerdict =
  | 'SBA Bankable'
  | 'Negotiate Before LOI'
  | 'Deal Killer Risk';

export interface LeaseRedFlagResult {
  score: number; // 0-100
  verdict: LeaseBankabilityVerdict;
  redFlagCount: number;
  cautionCount: number;
  totalHorizonYears: number;
  totalLeaseHaircutUsd: number;
  checks: LeaseRedFlagCheck[];
  topNegotiationPrompts: string[];
}

export function evaluateLeaseRedFlags(input: LeaseRedFlagInput): LeaseRedFlagResult {
  const totalHorizonYears = Math.max(
    0,
    Math.round((input.leaseYearsRemaining + input.leaseOptionYears) * 10) / 10
  );
  const annualGross = Math.max(80_000, Number(input.annualGrossRevenueUsd) || 320_000);
  const askingPrice = Math.max(100_000, Number(input.askingPriceUsd) || 450_000);
  const camRisk: CamPassThroughRisk = input.camPassThroughRisk ?? 'gross_or_capped_5pct';
  const hvacRisk: HvacRoofLiabilityRisk = input.hvacRoofLiability ?? 'landlord_structural';
  const pgRisk: PersonalGuaranteeRisk = input.personalGuaranteeRisk ?? 'burn_off_24mo';

  if (input.realEstateIncluded) {
    const checks: LeaseRedFlagCheck[] = [
      {
        id: 'term',
        label: 'Lease Horizon vs. SBA 10-Yr Rule',
        status: 'pass',
        points: 20,
        maxPoints: 20,
        reading: 'Fee Simple Real Estate Included',
        dollarHaircutUsd: 0,
        negotiationPrompt:
          'Supports 25-year SBA 504/7(a) real estate amortization with zero landlord renewal risk.',
        redlineClause:
          'Purchase Agreement shall convey fee simple marketable title to the real property free of unrecorded leases, with a PropCo/OpCo lease structure matching the 25-year SBA loan term.',
      },
      {
        id: 'rent_ratio',
        label: 'Rent-to-Revenue Ceiling',
        status: 'pass',
        points: 18,
        maxPoints: 18,
        reading: '0% (Owner-Occupied)',
        dollarHaircutUsd: 0,
        negotiationPrompt:
          'Confirm Phase I environmental clearance and property tax reassessment post-closing.',
        redlineClause:
          'Buyer closing is contingent upon clean Phase I Environmental Site Assessment (ESA) and verification of municipal water/sewer tap capacity.',
      },
      {
        id: 'escalator',
        label: 'Base Rent Annual Escalators',
        status: 'pass',
        points: 10,
        maxPoints: 10,
        reading: 'Eliminated by Ownership',
        dollarHaircutUsd: 0,
        negotiationPrompt:
          'Budget annual property tax, roof reserve, and commercial hazard insurance in pro forma.',
        redlineClause:
          'Real estate taxes, assessments, and municipal utility charges shall be prorated to the Closing Date based on the most recent tax bill.',
      },
      {
        id: 'cam_cap',
        label: 'CAM / NNN Pass-Through Caps',
        status: 'pass',
        points: 10,
        maxPoints: 10,
        reading: 'Owner Controls Operating Costs',
        dollarHaircutUsd: 0,
        negotiationPrompt:
          'Verify whether shared plaza easement or POA maintenance assessments exist on title.',
        redlineClause:
          'Seller warrants there are no undisclosed REA, reciprocal parking assessments, or special municipal assessments pending against the Parcel.',
      },
      {
        id: 'assignment',
        label: 'Assignment & Exit Transferability',
        status: 'pass',
        points: 12,
        maxPoints: 12,
        reading: 'Unrestricted Ownership',
        dollarHaircutUsd: 0,
        negotiationPrompt:
          'Structure real estate in a separate PropCo LLC leasing to OpCo for liability & tax flexibility.',
        redlineClause:
          'Buyer may assign this Purchase Agreement at Closing to separate affiliated OpCo and PropCo single-purpose LLCs without Seller consent.',
      },
      {
        id: 'demolition',
        label: 'Demolition / Relocation Clause',
        status: 'pass',
        points: 12,
        maxPoints: 12,
        reading: 'None (Owner Controls Parcel)',
        dollarHaircutUsd: 0,
        negotiationPrompt:
          'Verify municipal zoning permits self-serve laundry and water-meter tap capacity.',
        redlineClause:
          'Seller represents that current commercial laundromat operations are a legally conforming use under municipal zoning ordinances.',
      },
      {
        id: 'hvac_roof',
        label: 'HVAC / Roof Structural Liability',
        status: 'pass',
        points: 10,
        maxPoints: 10,
        reading: 'Inspected via Building CapEx Reserve',
        dollarHaircutUsd: 0,
        negotiationPrompt:
          'Order licensed roof & RTU inspection during due diligence; escrow deferred roof repairs.',
        redlineClause:
          'Seller shall deliver roof membrane and commercial HVAC units in watertight, working condition or credit Buyer for licensed contractor repair estimates.',
      },
      {
        id: 'personal_guarantee',
        label: 'Personal Guarantee Release',
        status: 'pass',
        points: 8,
        maxPoints: 8,
        reading: 'No Third-Party Landlord Guarantee',
        dollarHaircutUsd: 0,
        negotiationPrompt:
          'No third-party landlord guarantee exposure; SBA loan collateralized directly by real estate.',
        redlineClause:
          'No third-party lease guaranty is assumed by Buyer at Closing.',
      },
    ];
    return {
      score: 100,
      verdict: 'SBA Bankable',
      redFlagCount: 0,
      cautionCount: 0,
      totalHorizonYears: 25,
      totalLeaseHaircutUsd: 0,
      checks,
      topNegotiationPrompts: [
        'Structure real estate in a separate PropCo LLC and request 25-year SBA 504/7(a) amortization.',
      ],
    };
  }

  const checks: LeaseRedFlagCheck[] = [];

  // 1. Lease Horizon vs. SBA 10-Year Rule (20 pts)
  if (totalHorizonYears >= 10) {
    checks.push({
      id: 'term',
      label: 'Lease Horizon vs. SBA 10-Yr Rule',
      status: 'pass',
      points: 20,
      maxPoints: 20,
      reading: `${totalHorizonYears} yrs (${input.leaseYearsRemaining} base + ${input.leaseOptionYears} opt)`,
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Meets SBA 10-year minimum. Verify option exercise windows are 90–180 days with fixed formulas.',
      redlineClause:
        'Tenant shall have the right to exercise each renewal option by written notice delivered at least ninety (90) days prior to expiration, and all renewal options shall automatically transfer to any approved Assignee.',
    });
  } else if (totalHorizonYears >= 7) {
    const shortfallYears = Math.max(1, 10 - totalHorizonYears);
    const haircut = Math.round(askingPrice * Math.min(0.18, shortfallYears * 0.045));
    checks.push({
      id: 'term',
      label: 'Lease Horizon vs. SBA 10-Yr Rule',
      status: 'caution',
      points: 10,
      maxPoints: 20,
      reading: `${totalHorizonYears} yrs total (below 10-yr SBA cliff)`,
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Make LOI contingent on landlord adding one 5-year renewal option to cross the 10-year SBA 7(a) requirement.',
      redlineClause:
        'Condition Precedent: Closing is strictly contingent upon Landlord executing a Lease Extension Addendum granting Tenant additional five (5)-year renewal options so aggregate remaining term plus options equals or exceeds ten (10) full years from Closing.',
    });
  } else {
    const haircut = Math.round(askingPrice * 0.25);
    checks.push({
      id: 'term',
      label: 'Lease Horizon vs. SBA 10-Yr Rule',
      status: 'red_flag',
      points: 2,
      maxPoints: 20,
      reading: `${totalHorizonYears} yrs total (SBA Deal Killer Cliff)`,
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Do NOT close without a signed 10+ year new lease or extension rider—banks will reject and exit value collapses.',
      redlineClause:
        'SBA Financing Contingency: Buyer shall have no obligation to close unless Landlord executes a new ten (10)-year base Lease (or five (5)-year base plus two (2) five (5)-year options) with an SBA Landlord Subordination & Collateral Access Waiver prior to Closing.',
    });
  }

  // 2. Rent-to-Revenue % Ceiling (18 pts)
  const rentPct = Math.max(0, Number(input.rentToRevenuePercent.toFixed(1)));
  if (rentPct <= 16) {
    checks.push({
      id: 'rent_ratio',
      label: 'Rent-to-Revenue Ceiling',
      status: 'pass',
      points: 18,
      maxPoints: 18,
      reading: `${rentPct}% of gross (<=16% prime)`,
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Strong rent cushion. Lock in existing NNN reconciliation caps during lease assignment.',
      redlineClause:
        'Base Rent and NNN charges upon Assignment shall remain on the existing rent schedule with no market-rate reset triggered by the transfer.',
    });
  } else if (rentPct <= 20) {
    checks.push({
      id: 'rent_ratio',
      label: 'Rent-to-Revenue Ceiling',
      status: 'pass',
      points: 15,
      maxPoints: 18,
      reading: `${rentPct}% of gross (16–20% bankable)`,
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Within bankable 20% ceiling. Confirm whether NNN CAM reconciliations have spiked in the last 24 months.',
      redlineClause:
        'Seller shall deliver the prior twenty-four (24) months of Landlord CAM/NNN reconciliation statements and warrant no unpaid Landlord balance exists.',
    });
  } else if (rentPct <= 24) {
    const excessRentAnnual = Math.round(((rentPct - 20) / 100) * annualGross);
    const haircut = Math.round(excessRentAnnual * 3.8);
    checks.push({
      id: 'rent_ratio',
      label: 'Rent-to-Revenue Ceiling',
      status: 'caution',
      points: 7,
      maxPoints: 18,
      reading: `${rentPct}% of gross (exceeds 20% ceiling)`,
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Rent ratio compresses SDE. Negotiate either a lower purchase multiple or a 2-year rent freeze / TI credit from landlord.',
      redlineClause:
        'Landlord agrees to freeze Base Rent at the current monthly rate for twenty-four (24) months following Assignment to support Tenant equipment modernization, or Purchase Price shall be reduced by capitalized excess rent.',
    });
  } else {
    const excessRentAnnual = Math.round(((rentPct - 20) / 100) * annualGross);
    const haircut = Math.round(excessRentAnnual * 4.0);
    checks.push({
      id: 'rent_ratio',
      label: 'Rent-to-Revenue Ceiling',
      status: 'red_flag',
      points: 0,
      maxPoints: 18,
      reading: `${rentPct}% of gross (>24% danger zone)`,
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Rent exceeds 24% of gross—severe cash-flow compression. Require landlord rent reset or reprice acquisition down.',
      redlineClause:
        'Closing is conditioned upon Landlord executing a Rent Modification reducing total occupancy cost (Base Rent + NNN) to no more than 20.0% of verified trailing gross revenue, or a direct Purchase Price reduction equal to 4.0x annual excess rent.',
    });
  }

  // 3. Annual Base Rent Escalators (10 pts)
  const esc = Math.max(0, Number(input.annualEscalatorPercent.toFixed(1)));
  const currentAnnualRent = Math.round((rentPct / 100) * annualGross);
  if (esc <= 3.0) {
    checks.push({
      id: 'escalator',
      label: 'Base Rent Annual Escalators',
      status: 'pass',
      points: 10,
      maxPoints: 10,
      reading: `${esc}% / yr fixed`,
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Standard <=3% annual bump is manageable via biennial $0.25–$0.50 vend adjustments.',
      redlineClause:
        'Annual Base Rent escalations during the remaining initial term and all option periods shall be fixed at no greater than three percent (3.0%) per annum.',
    });
  } else if (esc <= 4.5) {
    // 5-yr cumulative excess rent over 3.0% cap
    const haircut = Math.round(currentAnnualRent * ((esc - 3.0) / 100) * 5 * 2.5);
    checks.push({
      id: 'escalator',
      label: 'Base Rent Annual Escalators',
      status: 'caution',
      points: 5,
      maxPoints: 10,
      reading: `${esc}% / yr (above 3% market norm)`,
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Push back to cap annual escalators at 3.0% so rent inflation does not erode SDE.',
      redlineClause:
        'Section [Rent Escalation] is amended to cap annual Base Rent increases at the lesser of CPI-U or three percent (3.0%) per lease year, non-compounding on option resets.',
    });
  } else {
    const haircut = Math.round(currentAnnualRent * ((esc - 3.0) / 100) * 6 * 3.0);
    checks.push({
      id: 'escalator',
      label: 'Base Rent Annual Escalators',
      status: 'red_flag',
      points: 1,
      maxPoints: 10,
      reading: `${esc}% / yr (aggressive / uncapped)`,
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Escalator above 4.5% compounds rapidly over 10 years—negotiate a hard 3% ceiling before executing assignment.',
      redlineClause:
        'All references to uncapped CPI or escalations exceeding 3.0% are hereby deleted and replaced with a hard fixed escalation of three percent (3.0%) per annum.',
    });
  }

  // 4. CAM / NNN Pass-Through Caps (10 pts)
  if (camRisk === 'gross_or_capped_5pct') {
    checks.push({
      id: 'cam_cap',
      label: 'CAM / NNN Pass-Through Caps',
      status: 'pass',
      points: 10,
      maxPoints: 10,
      reading: 'Capped <=5%/yr or Modified Gross',
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Confirm non-cumulative CAM cap applies through all renewal option periods and excludes capital replacements.',
      redlineClause:
        'Controllable Common Area Maintenance (CAM) expenses charged to Tenant shall not increase by more than five percent (5.0%) per calendar year on a non-cumulative basis, and Tenant shall have annual audit rights.',
    });
  } else if (camRisk === 'uncapped_controllable_cam') {
    const haircut = Math.round(Math.max(12_000, currentAnnualRent * 0.25));
    checks.push({
      id: 'cam_cap',
      label: 'CAM / NNN Pass-Through Caps',
      status: 'caution',
      points: 5,
      maxPoints: 10,
      reading: 'Uncapped Controllable CAM',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Add a 5% annual non-cumulative cap on controllable CAM and require 3 years of prior NNN reconciliations.',
      redlineClause:
        'Notwithstanding anything to the contrary in the Lease, Controllable Operating Expenses (excluding real estate taxes, insurance, and snow removal) shall be capped at a maximum five percent (5.0%) annual non-cumulative increase.',
    });
  } else {
    const haircut = Math.round(Math.max(22_000, currentAnnualRent * 0.45));
    checks.push({
      id: 'cam_cap',
      label: 'CAM / NNN Pass-Through Caps',
      status: 'red_flag',
      points: 1,
      maxPoints: 10,
      reading: 'Uncapped CAM + Capital Assessments',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Exclude parking-lot repaving, roof replacement, and structural plaza CapEx from Tenant CAM pass-throughs.',
      redlineClause:
        'Capital expenditures, structural repairs, roof replacements, and parking-lot repaving shall be strictly excluded from Operating Expenses / CAM charges passed through to Tenant, and controllable CAM shall be capped at 5.0% annually.',
    });
  }

  // 5. Assignment & Sublet Restrictions (12 pts)
  if (input.assignmentClause === 'clear_assignable') {
    checks.push({
      id: 'assignment',
      label: 'Assignment / Sublet Restrictions',
      status: 'pass',
      points: 12,
      maxPoints: 12,
      reading: 'Assignable (not unreasonably withheld)',
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Verify assignment transfer fee is capped under $2,500 and options transfer cleanly to future buyers.',
      redlineClause:
        'Landlord consent to any Lease assignment to a qualified laundromat operator shall not be unreasonably withheld, conditioned, or delayed beyond fifteen (15) business days, and administrative transfer fees shall not exceed $1,500.',
    });
  } else if (input.assignmentClause === 'landlord_consent_required') {
    const haircut = 10_000;
    checks.push({
      id: 'assignment',
      label: 'Assignment / Sublet Restrictions',
      status: 'caution',
      points: 7,
      maxPoints: 12,
      reading: 'Landlord consent / fee review required',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Require written language stating consent "shall not be unreasonably withheld", cap transfer fee <=$2,000, and transfer all renewal options.',
      redlineClause:
        'Landlord consent to any future assignment or change of control shall not be unreasonably withheld, conditioned, or delayed; all renewal options shall transfer to Assignee; and Landlord transfer fees shall be capped at $2,000 with zero profit-sharing.',
    });
  } else {
    const haircut = Math.round(Math.max(25_000, askingPrice * 0.08));
    checks.push({
      id: 'assignment',
      label: 'Assignment / Sublet Restrictions',
      status: 'red_flag',
      points: 1,
      maxPoints: 12,
      reading: 'Recapture right / restrictive transfer',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Strike landlord recapture clause and personal-option restriction—otherwise you cannot resell the store cleanly.',
      redlineClause:
        'Any Landlord recapture right, profit-sharing clause, or prohibition on transferring renewal options upon sale of the business is hereby deleted in its entirety.',
    });
  }

  // 6. Demolition / Relocation Clauses (12 pts)
  if (input.demolitionClause === 'none') {
    checks.push({
      id: 'demolition',
      label: 'Demolition / Relocation Clauses',
      status: 'pass',
      points: 12,
      maxPoints: 12,
      reading: 'No demolition or relocation clause',
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Clean occupancy security. Confirm SBA landlord waiver / collateral access agreement will be signed.',
      redlineClause:
        'Landlord warrants that no demolition, redevelopment, or forced relocation right exists during the Lease Term or any Renewal Option period.',
    });
  } else if (input.demolitionClause === 'long_notice_buyout') {
    const haircut = Math.round(Math.max(30_000, askingPrice * 0.1));
    checks.push({
      id: 'demolition',
      label: 'Demolition / Relocation Clauses',
      status: 'caution',
      points: 5,
      maxPoints: 12,
      reading: 'Demo / relocation with notice & buyout',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Require minimum 18-month notice plus 100% unamortized buildout/plumbing buyout; verify SBA lender approval.',
      redlineClause:
        'Landlord may not exercise any demolition or relocation clause during the first ten (10) years of the Term; thereafter, any termination requires 18 months prior written notice plus lump-sum payment equal to 100% of fair market business value and unamortized buildout/equipment relocation costs.',
    });
  } else {
    const haircut = Math.round(Math.max(60_000, askingPrice * 0.22));
    checks.push({
      id: 'demolition',
      label: 'Demolition / Relocation Clauses',
      status: 'red_flag',
      points: 0,
      maxPoints: 12,
      reading: 'Active demolition / relocation clause (Unbankable)',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Hard SBA deal-killer. Demand full deletion of demolition/relocation clause for at least the 10-year loan term or walk away.',
      redlineClause:
        'Sections governing Landlord Demolition, Redevelopment Termination, and Substitute Premises Relocation are hereby deleted in their entirety as a strict condition of SBA financing.',
    });
  }

  // 7. HVAC / Roof Structural Liability (10 pts)
  if (hvacRisk === 'landlord_structural') {
    checks.push({
      id: 'hvac_roof',
      label: 'HVAC / Roof Structural Liability',
      status: 'pass',
      points: 10,
      maxPoints: 10,
      reading: 'Landlord responsible for roof, slab & structural',
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Confirm HVAC service contract covers routine PM while Landlord bears major compressor/RTU replacement.',
      redlineClause:
        'Landlord shall maintain, repair, and replace at Landlord sole expense the roof, foundation, exterior walls, structural slab, and main utility lines to the Premises.',
    });
  } else if (hvacRisk === 'tenant_capped_annual') {
    const haircut = 9_500;
    checks.push({
      id: 'hvac_roof',
      label: 'HVAC / Roof Structural Liability',
      status: 'caution',
      points: 6,
      maxPoints: 10,
      reading: 'Tenant HVAC repair capped (check RTU age)',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Cap Tenant annual HVAC repair obligation at $1,500–$2,500/year with Landlord responsible for full unit replacement.',
      redlineClause:
        'Tenant maintenance obligation for HVAC equipment shall be strictly capped at $1,500 per unit per lease year; any capital replacement of an RTU, heat exchanger, or roof membrane shall be at Landlord sole cost.',
    });
  } else {
    const haircut = 28_000;
    checks.push({
      id: 'hvac_roof',
      label: 'HVAC / Roof Structural Liability',
      status: 'red_flag',
      points: 1,
      maxPoints: 10,
      reading: 'Tenant bears full HVAC & roof replacement',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'A 10-ton commercial RTU + roof curb runs $18k–$35k. Shift structural roof/HVAC replacement back to Landlord or deduct CapEx.',
      redlineClause:
        'Lease is amended to assign 100% of roof membrane, structural slab, and commercial HVAC unit replacement costs to Landlord; Tenant obligation is limited solely to quarterly filter/belt preventative maintenance.',
    });
  }

  // 8. Personal Guarantee Release (8 pts)
  if (pgRisk === 'burn_off_24mo') {
    checks.push({
      id: 'personal_guarantee',
      label: 'Personal Guarantee Release',
      status: 'pass',
      points: 8,
      maxPoints: 8,
      reading: '24–36 mo burn-off & release on assignment',
      dollarHaircutUsd: 0,
      negotiationPrompt:
        'Verify automatic release of Guarantor upon any Landlord-approved resale of the store.',
      redlineClause:
        'Personal Guaranty shall automatically terminate and burn off following twenty-four (24) consecutive months of timely rent payment, and Guarantor shall be fully released upon any Landlord-approved Lease Assignment.',
    });
  } else if (pgRisk === 'good_guy_limited') {
    const haircut = 7_500;
    checks.push({
      id: 'personal_guarantee',
      label: 'Personal Guarantee Release',
      status: 'caution',
      points: 5,
      maxPoints: 8,
      reading: 'Rolling / Good-Guy cap (add resale release)',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Lock in a 12-month rolling cap plus full release of personal guarantee upon future sale of the laundromat.',
      redlineClause:
        'Guarantor liability shall at no time exceed twelve (12) months of Base Rent (rolling cap) and shall automatically terminate upon delivery of vacant possession or approved Lease Assignment.',
    });
  } else {
    const haircut = 18_000;
    checks.push({
      id: 'personal_guarantee',
      label: 'Personal Guarantee Release',
      status: 'red_flag',
      points: 1,
      maxPoints: 8,
      reading: 'Uncapped full-term personal guarantee',
      dollarHaircutUsd: haircut,
      negotiationPrompt:
        'Never sign an uncapped 10–15 year personal guarantee without a 24-month burn-off or release upon approved assignment.',
      redlineClause:
        'The Personal Guaranty is modified to cap aggregate Guarantor liability at twelve (12) months of Base Rent with full burn-off after twenty-four (24) timely payments and automatic release upon any approved Lease Assignment.',
    });
  }

  const score = Math.min(
    100,
    Math.max(0, checks.reduce((sum, c) => sum + c.points, 0))
  );
  const redFlagCount = checks.filter((c) => c.status === 'red_flag').length;
  const cautionCount = checks.filter((c) => c.status === 'caution').length;
  const totalLeaseHaircutUsd = checks.reduce((sum, c) => sum + c.dollarHaircutUsd, 0);

  let verdict: LeaseBankabilityVerdict = 'SBA Bankable';
  if (
    input.demolitionClause === 'active_demo_clause' ||
    totalHorizonYears < 5 ||
    redFlagCount >= 2 ||
    score < 55
  ) {
    verdict = 'Deal Killer Risk';
  } else if (redFlagCount >= 1 || score < 80) {
    verdict = 'Negotiate Before LOI';
  }

  const topNegotiationPrompts = checks
    .filter((c) => c.status !== 'pass')
    .sort((a, b) => (a.status === 'red_flag' ? -1 : 1) - (b.status === 'red_flag' ? -1 : 1))
    .map((c) => `${c.label}: ${c.negotiationPrompt}`);

  return {
    score,
    verdict,
    redFlagCount,
    cautionCount,
    totalHorizonYears,
    totalLeaseHaircutUsd,
    checks,
    topNegotiationPrompts,
  };
}

/**
 * Generates an attorney-ready Lease Redline & Assignment Rider Pack (.txt)
 * detailing every flagged clause, its exact dollar valuation haircut, and verbatim redline language.
 */
export function buildLeaseRedlineDocument(
  result: LeaseRedFlagResult,
  propertyAddress = 'Subject Commercial Laundromat'
): string {
  const flagged = result.checks.filter((c) => c.status !== 'pass');
  const lines = [
    '========================================================================',
    'WASHBIZHUB — COMMERCIAL LAUNDRY LEASE REDLINE & ASSIGNMENT RIDER PACK',
    '========================================================================',
    `Subject Property: ${propertyAddress}`,
    `SBA Lease Bankability Score: ${result.score}/100 (${result.verdict})`,
    `Aggregate Lease Horizon: ${result.totalHorizonYears} years`,
    `Estimated Valuation Haircut from Lease Defects: -$${result.totalLeaseHaircutUsd.toLocaleString('en-US')}`,
    `Generated: ${new Date().toISOString().slice(0, 10)}`,
    '',
    '1. CLAUSE-BY-CLAUSE SCORECARD & DOLLAR HAIRCUTS',
    '------------------------------------------------------------------------',
    ...result.checks.map(
      (chk, idx) =>
        `${idx + 1}. ${chk.label} [${chk.status.toUpperCase()} · ${chk.points}/${chk.maxPoints} pts]` +
        `\n   Finding: ${chk.reading}` +
        `\n   Dollar Haircut Impact: ${chk.dollarHaircutUsd > 0 ? `-$${chk.dollarHaircutUsd.toLocaleString('en-US')}` : '$0 (Bankable)'}` +
        `\n   Strategy: ${chk.negotiationPrompt}`
    ),
    '',
    '2. RECOMMENDED REDLINE RIDER LANGUAGE (SEND TO LANDLORD / ATTORNEY)',
    '------------------------------------------------------------------------',
    ...(flagged.length > 0
      ? flagged.map(
          (chk, idx) =>
            `REDLINE ${idx + 1} — ${chk.label.toUpperCase()} (Haircut Protected: $${chk.dollarHaircutUsd.toLocaleString('en-US')}):` +
            `\n"${chk.redlineClause}"\n`
        )
      : [
          'All evaluated lease provisions meet SBA 7(a) institutional standards. Include standard SBA Landlord Collateral Access Waiver and transfer-of-options confirmation at assignment.',
        ]),
    '------------------------------------------------------------------------',
    'Note: Sample commercial negotiation clauses for underwriting preparation.',
    'Have licensed local real estate counsel review prior to lease execution.',
  ];

  return lines.join('\n');
}
