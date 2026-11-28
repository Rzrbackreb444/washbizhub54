/**
 * WashBizHub Lease Red-Flag Scorer (SBA Bankability & Landlord Negotiation Engine).
 * Pure deterministic logic decoupled from UI for unit testing.
 *
 * Evaluates:
 * 1. Remaining Lease Years + Options vs. SBA 10-Year Rule
 * 2. Rent-to-Revenue % Ceiling
 * 3. Annual NNN / Base Rent Escalators
 * 4. Assignment & Renewal Clause
 * 5. Demolition / Redevelopment Clause
 */

export type AssignmentClauseRisk =
  | 'clear_assignable'
  | 'landlord_consent_required'
  | 'restrictive_or_recapture';

export type DemolitionClauseRisk =
  | 'none'
  | 'long_notice_buyout'
  | 'active_demo_clause';

export interface LeaseRedFlagInput {
  realEstateIncluded: boolean;
  leaseYearsRemaining: number;
  leaseOptionYears: number;
  rentToRevenuePercent: number;
  annualEscalatorPercent: number; // e.g., 3.0 means 3% annual bump
  assignmentClause: AssignmentClauseRisk;
  demolitionClause: DemolitionClauseRisk;
}

export const DEFAULT_LEASE_RED_FLAG_INPUT: LeaseRedFlagInput = {
  realEstateIncluded: false,
  leaseYearsRemaining: 7,
  leaseOptionYears: 5,
  rentToRevenuePercent: 16.3,
  annualEscalatorPercent: 3.0,
  assignmentClause: 'landlord_consent_required',
  demolitionClause: 'none',
};

export type LeaseCheckStatus = 'pass' | 'caution' | 'red_flag';

export interface LeaseRedFlagCheck {
  id: 'term' | 'rent_ratio' | 'escalator' | 'assignment' | 'demolition';
  label: string;
  status: LeaseCheckStatus;
  points: number;
  maxPoints: number;
  reading: string;
  negotiationPrompt: string;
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
  checks: LeaseRedFlagCheck[];
  topNegotiationPrompts: string[];
}

export function evaluateLeaseRedFlags(input: LeaseRedFlagInput): LeaseRedFlagResult {
  const totalHorizonYears = Math.max(
    0,
    Math.round((input.leaseYearsRemaining + input.leaseOptionYears) * 10) / 10
  );

  if (input.realEstateIncluded) {
    const checks: LeaseRedFlagCheck[] = [
      {
        id: 'term',
        label: 'Lease Horizon vs. SBA 10-Yr Rule',
        status: 'pass',
        points: 30,
        maxPoints: 30,
        reading: 'Fee Simple Real Estate Included',
        negotiationPrompt: 'Supports 25-year SBA 504/7(a) real estate amortization with zero landlord renewal risk.',
      },
      {
        id: 'rent_ratio',
        label: 'Rent-to-Revenue Ceiling',
        status: 'pass',
        points: 25,
        maxPoints: 25,
        reading: '0% (Owner-Occupied)',
        negotiationPrompt: 'Confirm Phase I environmental clearance and property tax reassessment post-closing.',
      },
      {
        id: 'escalator',
        label: 'NNN & Annual Escalators',
        status: 'pass',
        points: 15,
        maxPoints: 15,
        reading: 'Eliminated by Ownership',
        negotiationPrompt: 'Budget annual property tax, roof reserve, and commercial hazard insurance in pro forma.',
      },
      {
        id: 'assignment',
        label: 'Assignment & Exit Transferability',
        status: 'pass',
        points: 15,
        maxPoints: 15,
        reading: 'Unrestricted Ownership',
        negotiationPrompt: 'Structure real estate in a separate PropCo LLC leasing to OpCo for liability & tax flexibility.',
      },
      {
        id: 'demolition',
        label: 'Demolition / Redevelopment Clause',
        status: 'pass',
        points: 15,
        maxPoints: 15,
        reading: 'None (Owner Controls Parcel)',
        negotiationPrompt: 'Verify municipal zoning permits self-serve laundry and water-meter tap capacity.',
      },
    ];
    return {
      score: 100,
      verdict: 'SBA Bankable',
      redFlagCount: 0,
      cautionCount: 0,
      totalHorizonYears: 25,
      checks,
      topNegotiationPrompts: [
        'Structure real estate in a separate PropCo LLC and request 25-year SBA 504/7(a) amortization.',
      ],
    };
  }

  const checks: LeaseRedFlagCheck[] = [];

  // 1. Lease Horizon vs. SBA 10-Year Rule (30 pts)
  if (totalHorizonYears >= 10) {
    checks.push({
      id: 'term',
      label: 'Lease Horizon vs. SBA 10-Yr Rule',
      status: 'pass',
      points: 30,
      maxPoints: 30,
      reading: `${totalHorizonYears} yrs (${input.leaseYearsRemaining} base + ${input.leaseOptionYears} opt)`,
      negotiationPrompt: 'Meets SBA 10-year minimum. Verify option exercise windows are 90–180 days with fixed formulas.',
    });
  } else if (totalHorizonYears >= 7) {
    checks.push({
      id: 'term',
      label: 'Lease Horizon vs. SBA 10-Yr Rule',
      status: 'caution',
      points: 16,
      maxPoints: 30,
      reading: `${totalHorizonYears} yrs total (below 10-yr SBA rule)`,
      negotiationPrompt: `Make LOI contingent on landlord adding one 5-year renewal option to cross the 10-year SBA 7(a) requirement.`,
    });
  } else {
    checks.push({
      id: 'term',
      label: 'Lease Horizon vs. SBA 10-Yr Rule',
      status: 'red_flag',
      points: 4,
      maxPoints: 30,
      reading: `${totalHorizonYears} yrs total (SBA Deal Killer)`,
      negotiationPrompt: 'Do NOT close without a signed 10+ year new lease or extension rider—banks will reject and exit value collapses.',
    });
  }

  // 2. Rent-to-Revenue % Ceiling (25 pts)
  const rentPct = Math.max(0, Number(input.rentToRevenuePercent.toFixed(1)));
  if (rentPct <= 16) {
    checks.push({
      id: 'rent_ratio',
      label: 'Rent-to-Revenue Ceiling',
      status: 'pass',
      points: 25,
      maxPoints: 25,
      reading: `${rentPct}% of gross (<=16% prime)`,
      negotiationPrompt: 'Strong rent cushion. Lock in existing NNN reconciliation caps during lease assignment.',
    });
  } else if (rentPct <= 20) {
    checks.push({
      id: 'rent_ratio',
      label: 'Rent-to-Revenue Ceiling',
      status: 'pass',
      points: 20,
      maxPoints: 25,
      reading: `${rentPct}% of gross (16–20% bankable)`,
      negotiationPrompt: 'Within bankable 20% ceiling. Confirm whether NNN CAM reconciliations have spiked in the last 24 months.',
    });
  } else if (rentPct <= 24) {
    checks.push({
      id: 'rent_ratio',
      label: 'Rent-to-Revenue Ceiling',
      status: 'caution',
      points: 9,
      maxPoints: 25,
      reading: `${rentPct}% of gross (exceeds 20% ceiling)`,
      negotiationPrompt: 'Rent ratio compresses SDE. Negotiate either a lower purchase multiple or a 2-year rent freeze / TI credit from landlord.',
    });
  } else {
    checks.push({
      id: 'rent_ratio',
      label: 'Rent-to-Revenue Ceiling',
      status: 'red_flag',
      points: 0,
      maxPoints: 25,
      reading: `${rentPct}% of gross (>24% danger zone)`,
      negotiationPrompt: 'Rent exceeds 24% of gross—severe cash-flow compression. Require landlord rent reset or reprice acquisition down.',
    });
  }

  // 3. Annual NNN / Base Rent Escalators (15 pts)
  const esc = Math.max(0, Number(input.annualEscalatorPercent.toFixed(1)));
  if (esc <= 3.0) {
    checks.push({
      id: 'escalator',
      label: 'NNN & Annual Escalators',
      status: 'pass',
      points: 15,
      maxPoints: 15,
      reading: `${esc}% / yr fixed`,
      negotiationPrompt: 'Standard <=3% annual bump is manageable via biennial $0.25–$0.50 vend adjustments.',
    });
  } else if (esc <= 4.5) {
    checks.push({
      id: 'escalator',
      label: 'NNN & Annual Escalators',
      status: 'caution',
      points: 8,
      maxPoints: 15,
      reading: `${esc}% / yr (above market)`,
      negotiationPrompt: 'Push back to cap annual escalators at 3.0% and cap controllable CAM increases at 5% non-cumulative.',
    });
  } else {
    checks.push({
      id: 'escalator',
      label: 'NNN & Annual Escalators',
      status: 'red_flag',
      points: 2,
      maxPoints: 15,
      reading: `${esc}% / yr (aggressive / uncapped)`,
      negotiationPrompt: 'Escalator above 4.5% compounds rapidly over 10 years—negotiate a hard 3% ceiling before executing assignment.',
    });
  }

  // 4. Assignment & Renewal Clause (15 pts)
  if (input.assignmentClause === 'clear_assignable') {
    checks.push({
      id: 'assignment',
      label: 'Assignment & Exit Transferability',
      status: 'pass',
      points: 15,
      maxPoints: 15,
      reading: 'Assignable (not unreasonably withheld)',
      negotiationPrompt: 'Verify assignment transfer fee is capped under $2,500 and options transfer cleanly to future buyers.',
    });
  } else if (input.assignmentClause === 'landlord_consent_required') {
    checks.push({
      id: 'assignment',
      label: 'Assignment & Exit Transferability',
      status: 'caution',
      points: 9,
      maxPoints: 15,
      reading: 'Landlord consent / review required',
      negotiationPrompt: 'Request written language stating consent "shall not be unreasonably withheld" and release of seller/buyer personal guarantee upon resale.',
    });
  } else {
    checks.push({
      id: 'assignment',
      label: 'Assignment & Exit Transferability',
      status: 'red_flag',
      points: 2,
      maxPoints: 15,
      reading: 'Recapture right / restrictive transfer',
      negotiationPrompt: 'Strike landlord recapture clause and personal-option restriction—otherwise you cannot resell the store cleanly.',
    });
  }

  // 5. Demolition / Redevelopment Clause (15 pts)
  if (input.demolitionClause === 'none') {
    checks.push({
      id: 'demolition',
      label: 'Demolition / Redevelopment Clause',
      status: 'pass',
      points: 15,
      maxPoints: 15,
      reading: 'No demolition clause',
      negotiationPrompt: 'Clean occupancy security. Confirm SBA landlord waiver / collateral access agreement will be signed.',
    });
  } else if (input.demolitionClause === 'long_notice_buyout') {
    checks.push({
      id: 'demolition',
      label: 'Demolition / Redevelopment Clause',
      status: 'caution',
      points: 6,
      maxPoints: 15,
      reading: 'Demo clause with notice / buyout',
      negotiationPrompt: 'Require minimum 18-month notice plus unamortized equipment & buildout reimbursement; verify SBA lender will approve.',
    });
  } else {
    checks.push({
      id: 'demolition',
      label: 'Demolition / Redevelopment Clause',
      status: 'red_flag',
      points: 0,
      maxPoints: 15,
      reading: 'Active demolition clause (Unbankable)',
      negotiationPrompt: 'Hard SBA deal-killer. Demand removal of demolition clause for at least the 10-year loan term or walk away.',
    });
  }

  const score = Math.min(
    100,
    Math.max(0, checks.reduce((sum, c) => sum + c.points, 0))
  );
  const redFlagCount = checks.filter((c) => c.status === 'red_flag').length;
  const cautionCount = checks.filter((c) => c.status === 'caution').length;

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
    checks,
    topNegotiationPrompts,
  };
}
