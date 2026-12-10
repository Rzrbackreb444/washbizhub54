/**
 * WashBizHub Deterministic Commercial Lease Redline Scanner
 *
 * Scans raw commercial laundromat lease clauses in < 5ms with zero LLM calls.
 * Detects the 10 most lethal landlord traps specific to plumbed commercial laundries
 * and generates exact copy-paste attorney redline counter-language.
 */

export type LeaseTrapSeverity = 'critical' | 'warning';

export interface LeaseRedlineFlag {
  id: string;
  severity: LeaseTrapSeverity;
  clauseName: string;
  matchedEvidence: string;
  whyItKillsLaundromats: string;
  estimatedDollarRiskUsd: number;
  attorneyRedlineLanguage: string;
}

export interface LeaseRedlineAuditResult {
  rawLength: number;
  leaseSafetyScore: number; // 0-100
  leaseGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  criticalCount: number;
  warningCount: number;
  totalEstimatedRiskUsd: number;
  flags: LeaseRedlineFlag[];
  executiveSummary: string;
  combinedAttorneyMemo: string;
}

export const SAMPLE_PREDATORY_LEASE_TEXT = `COMMERCIAL RETAIL LEASE SUMMARY — PLAZA LAUNDRY SUITE 104
1. TERM & OPTIONS: Initial term of five (5) years. Tenant shall have one (1) 5-year renewal option with Base Rent reset to then-prevailing Fair Market Value (FMV) as determined by Landlord.
2. RELOCATION & DEMOLITION: Landlord reserves the absolute right upon 90 days' written notice to relocate Tenant to another suite in the Shopping Center or terminate this Lease in the event Landlord elects to redevelop or demolish the building.
3. NNN / CAM CHARGES: Tenant shall pay its proportionate share of all Operating Expenses, Taxes, Insurance, and Landlord management/administrative fees with no annual cap on controllable CAM increases.
4. REPAIRS & UTILITIES: Tenant shall be solely responsible at Tenant's sole cost for maintenance, repair, and full replacement of the HVAC system, roof membrane above Premises, and all underground plumbing and main sewer lateral lines serving the Premises.
5. TRADE FIXTURES: Upon expiration or earlier termination of this Lease, all bolted equipment, machinery, bulkheads, water heaters, and permanently affixed trade fixtures shall become the property of Landlord.
6. ASSIGNMENT: Tenant may not assign this Lease without Landlord's sole discretion consent; Landlord may recapture the Premises upon any assignment request and charge a $10,000 transfer fee.
7. GUARANTY: Principal shall execute an unconditional, continuing Personal Guaranty for the full Lease Term and all renewal periods.`;

interface LeaseRuleSpec {
  id: string;
  severity: LeaseTrapSeverity;
  clauseName: string;
  pattern: RegExp;
  negativeGuard?: RegExp;
  whyItKillsLaundromats: string;
  estimatedDollarRiskUsd: number;
  attorneyRedlineLanguage: string;
}

const LEASE_REDLINE_RULES: readonly LeaseRuleSpec[] = [
  {
    id: 'trap_demolition',
    severity: 'critical',
    clauseName: 'Demolition / Redevelopment Termination Clause',
    pattern: /\b(?:demolish|demolition|redevelop(?:ment)?\s*(?:clause|termination|notice)|terminate\s*(?:this\s*)?lease\s*(?:for|upon|in\s*the\s*event\s*of)\s*(?:redevelop|demolish|sale))\b/i,
    negativeGuard: /\bno\s+demolition\b|\bwaives?\s+any\s+demolition\b/i,
    whyItKillsLaundromats:
      'A laundromat carries $300k–$1M+ in sunk underground plumbing, gas headers, and bolted equipment. A landlord demolition right wipes out your equity and instantly disqualifies SBA 7(a) financing.',
    estimatedDollarRiskUsd: 350_000,
    attorneyRedlineLanguage:
      'REDLINE: Delete Landlord demolition/redevelopment termination rights in their entirety during the Initial Term and all Renewal Options. If Landlord insists on a post-Year-10 redevelopment right, require 24 months prior notice plus liquidated reimbursement of unamortized leasehold improvements, equipment relocation, and 3.5x trailing 12-month EBITDA.',
  },
  {
    id: 'trap_relocation',
    severity: 'critical',
    clauseName: 'Landlord Relocation Right',
    pattern: /\b(?:right\s*(?:upon[^.]{0,40})?to\s*relocate\s*tenant|relocation\s*(?:clause|right)|relocate\s*(?:the\s*)?premises)\b/i,
    negativeGuard: /\bno\s+relocation\b|\bshall\s+not\s+relocate\b/i,
    whyItKillsLaundromats:
      'Unlike an office or retail boutique, relocating a plumbed commercial laundry requires $250k+ in concrete trenching, sewer impact fees, 3-phase power, and gas manifold work plus 4–6 months of zero revenue.',
    estimatedDollarRiskUsd: 250_000,
    attorneyRedlineLanguage:
      'REDLINE: Strike the Relocation Clause in full ("Landlord acknowledges Tenant operates a heavy-utility commercial laundromat and expressly waives any right to relocate Tenant during the Term or any Renewal Period").',
  },
  {
    id: 'trap_trade_fixtures',
    severity: 'critical',
    clauseName: 'Trade Fixture Forfeiture (Bolted Equipment Claim)',
    pattern: /\b(?:trade\s*fixtures?[^.]{0,90}?(?:become\s*(?:the\s*)?property\s*of\s*landlord|surrendered\s*to\s*landlord|remain\s*with\s*landlord)|bolted\s*equipment[^.]{0,80}?property\s*of\s*landlord)\b/i,
    whyItKillsLaundromats:
      'Commercial washers are anchor-bolted to concrete steel bases. Ambiguous fixture language allows a predatory landlord to claim ownership of $300k+ of washers, dryers, and boilers — and SBA lenders will refuse to close without a Landlord Lien Waiver.',
    estimatedDollarRiskUsd: 220_000,
    attorneyRedlineLanguage:
      'REDLINE: Clarify explicitly that all washers, dryers, water heaters/boilers, card/payment kiosks, changers, folding tables, signage, and unattached bulkheads remain Tenant\'s personal property and trade fixtures at all times, subject to Tenant\'s right of removal and SBA lender Landlord Lien Waiver & Collateral Access Agreement.',
  },
  {
    id: 'trap_fmv_option_reset',
    severity: 'critical',
    clauseName: '"Fair Market Value" (FMV) Option Rent Reset',
    pattern: /\b(?:fair\s*market\s*(?:value|rent)|fmv|prevailing\s*market\s*rate)\b/i,
    whyItKillsLaundromats:
      'An uncapped FMV reset at renewal lets the landlord weaponize your trapped plumbing build-out to hike rent 35%–60% at Year 5 or Year 10, destroying resale value.',
    estimatedDollarRiskUsd: 95_000,
    attorneyRedlineLanguage:
      'REDLINE: Replace "Fair Market Value" option rent resets with fixed, pre-agreed annual escalators of 2.5%–3.0% per year (or CPI capped at 3.0% maximum) across all Renewal Option periods.',
  },
  {
    id: 'trap_uncapped_cam',
    severity: 'warning',
    clauseName: 'Uncapped NNN / Controllable CAM Escalations',
    pattern: /\b(?:no\s*(?:annual\s*)?cap\s*on[^.]{0,40}?cam|uncapped\s*(?:cam|nnn|operating\s*expenses?)|administrative\s*fees?\s*with\s*no\s*(?:annual\s*)?cap|proportionate\s*share\s*of\s*all\s*operating\s*expenses)\b/i,
    whyItKillsLaundromats:
      'Uncapped CAM/NNN charges allow landlords to pass through capital roof/parking-lot overhauls and 15% admin fees, pushing total occupancy above the 25% Doctrine redline.',
    estimatedDollarRiskUsd: 48_000,
    attorneyRedlineLanguage:
      'REDLINE: Cap controllable CAM increases at 5.0% non-cumulative per calendar year, exclude capital replacements/structural repairs from CAM, cap management/admin fees at 5% of CAM (excluding taxes/insurance), and grant Tenant 90-day annual CAM audit rights.',
  },
  {
    id: 'trap_assignment_recapture',
    severity: 'critical',
    clauseName: 'Restrictive Assignment / Landlord Recapture / High Transfer Fee',
    pattern: /\b(?:recapture\s*(?:the\s*)?premises|sole\s*discretion\s*consent|transfer\s*fee\s*(?:of\s*)?\$?\s*(?:[3-9],\d{3}|\d{2,},\d{3})|may\s*not\s*assign)\b/i,
    whyItKillsLaundromats:
      'When you exit in 5–7 years, a recapture right lets the landlord kill your sale and steal your store, and "sole discretion" consent lets them hold your closing hostage.',
    estimatedDollarRiskUsd: 120_000,
    attorneyRedlineLanguage:
      'REDLINE: Delete Landlord recapture rights. Require that Landlord consent to Assignment shall "not be unreasonably withheld, conditioned, or delayed" for a buyer with equal or greater net worth or commercial operating experience; cap legal/transfer review fees at $1,500 maximum and release Assignor upon assignment.',
  },
  {
    id: 'trap_hvac_roof_sewer',
    severity: 'warning',
    clauseName: 'Tenant Liability for Roof, Structural Slab, HVAC or Main Sewer Replacement',
    pattern: /\b(?:full\s*replacement\s*of\s*(?:the\s*)?hvac|roof\s*membrane|main\s*sewer\s*lateral|underground\s*plumbing[^.]{0,50}?sole\s*cost)\b/i,
    whyItKillsLaundromats:
      'A single 10-ton RTU HVAC unit ($22k–$35k), roof section ($40k+), or collapsed main plaza sewer lateral ($30k+) can wipe out an entire year of net profit.',
    estimatedDollarRiskUsd: 65_000,
    attorneyRedlineLanguage:
      'REDLINE: Landlord shall deliver HVAC, roof, and main sewer lateral in good working order with a 12-month warranty. Cap Tenant annual HVAC repair exposure at $1,500/unit/year with capital replacement amortized over useful life (15 yrs) or paid by Landlord; Landlord remains responsible for roof, structure, and exterior main sewer trunk lines.',
  },
  {
    id: 'trap_personal_guaranty',
    severity: 'warning',
    clauseName: 'Full-Term Uncapped Personal Guaranty (No Burn-Off)',
    pattern: /\b(?:unconditional(?:,\s*continuing)?\s*personal\s*guarant(?:y|ee)|full\s*lease\s*term\s*and\s*all\s*renewal)\b/i,
    whyItKillsLaundromats:
      'A 15-year unconditional personal guarantee exposes personal net worth for $1M+ in future rent even after years of spotless payment history or after you sell the store.',
    estimatedDollarRiskUsd: 80_000,
    attorneyRedlineLanguage:
      'REDLINE: Limit Personal Guaranty to a 24–36 month rolling "Good Guy" burn-off (or cap maximum liability at 12 months of Base Rent) provided Tenant has no uncured monetary defaults, with automatic release upon approved lease assignment.',
  },
  {
    id: 'trap_short_initial_horizon',
    severity: 'critical',
    clauseName: 'Sub-10-Year Guaranteed Lease Horizon (SBA Hard-Stop)',
    pattern: /\b(?:initial\s*term\s*of\s*(?:[1-4]|five|three|four|two)\s*(?:\(\d\)\s*)?years?|month[\s-]to[\s-]month)\b/i,
    negativeGuard: /\b(?:two|three|four|\(2\)|\(3\)|\(4\))\s*(?:5[\s-]?year|five[\s-]?year)\s*(?:renewal\s*)?options?\b/i,
    whyItKillsLaundromats:
      'SBA 7(a) SOP 50 10 8.1 mandates that base term plus guaranteed buyer-controlled renewal options equal or exceed the 10-year loan term. Short leases strip 80%+ of financed buyers from your exit.',
    estimatedDollarRiskUsd: 110_000,
    attorneyRedlineLanguage:
      'REDLINE: Structure minimum 10-year combined guaranteed control (e.g., 5-year initial term + two 5-year buyer-controlled renewal options, or 10-year initial + two 5-year options) with pre-agreed fixed annual escalators.',
  },
];

export function auditCommercialLeaseText(rawLeaseText: string): LeaseRedlineAuditResult {
  const text = rawLeaseText.trim();
  const flags: LeaseRedlineFlag[] = [];

  for (const rule of LEASE_REDLINE_RULES) {
    if (rule.negativeGuard && rule.negativeGuard.test(text)) continue;
    const match = text.match(rule.pattern);
    if (!match) continue;

    // Grab surrounding context sentence/phrase for evidence
    const idx = match.index ?? 0;
    const start = Math.max(0, idx - 25);
    const end = Math.min(text.length, idx + match[0].length + 45);
    const snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();

    flags.push({
      id: rule.id,
      severity: rule.severity,
      clauseName: rule.clauseName,
      matchedEvidence: `"...${snippet}..."`,
      whyItKillsLaundromats: rule.whyItKillsLaundromats,
      estimatedDollarRiskUsd: rule.estimatedDollarRiskUsd,
      attorneyRedlineLanguage: rule.attorneyRedlineLanguage,
    });
  }

  // Bonus check: if lease text is substantial (> 180 chars) and omits "exclusive" / "exclusivity"
  if (text.length >= 180 && !/\bexclusiv(?:e|ity)\b/i.test(text)) {
    flags.push({
      id: 'trap_missing_exclusivity',
      severity: 'warning',
      clauseName: 'Missing Plaza Exclusive-Use & WDF Permission Covenant',
      matchedEvidence: 'No exclusive-use protection detected in pasted lease excerpt.',
      whyItKillsLaundromats:
        'Without an exclusive-use covenant, the landlord can lease a neighboring suite to a competing laundromat or drop-off dry cleaner.',
      estimatedDollarRiskUsd: 55_000,
      attorneyRedlineLanguage:
        'REDLINE: Add Exclusive-Use Covenant prohibiting Landlord from leasing any other space in the Shopping Center to a self-service laundry, wash-dry-fold drop-off, or commercial dry-cleaning pickup depot, and explicitly permit Wash-Dry-Fold and commercial pickup/delivery operations.',
    });
  }

  const criticalCount = flags.filter((f) => f.severity === 'critical').length;
  const warningCount = flags.filter((f) => f.severity === 'warning').length;
  const totalEstimatedRiskUsd = flags.reduce((s, f) => s + f.estimatedDollarRiskUsd, 0);

  const rawScore = 100 - criticalCount * 18 - warningCount * 8;
  const leaseSafetyScore = Math.max(10, Math.min(100, rawScore));

  const leaseGrade: LeaseRedlineAuditResult['leaseGrade'] =
    leaseSafetyScore >= 85
      ? 'A'
      : leaseSafetyScore >= 70
        ? 'B'
        : leaseSafetyScore >= 52
          ? 'C'
          : leaseSafetyScore >= 35
            ? 'D'
            : 'F';

  const executiveSummary =
    criticalCount > 0
      ? `DO NOT SIGN AS WRITTEN. Detected ${criticalCount} critical SBA/equity-destroying clause${criticalCount === 1 ? '' : 's'} and ${warningCount} warning item${warningCount === 1 ? '' : 's'} carrying ~${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(totalEstimatedRiskUsd)} in unhedged downside exposure.`
      : warningCount > 0
        ? `Negotiable Lease (${warningCount} warning item${warningCount === 1 ? '' : 's'}). Send the attorney redlines below before waiving your lease contingency.`
        : 'No major predatory clauses detected in pasted excerpt. Still confirm full lease document, CAM reconciliations, and SBA Landlord Lien Waiver with commercial counsel.';

  const combinedAttorneyMemo = [
    `WASHBIZHUB COMMERCIAL LAUNDROMAT LEASE REDLINE MEMO`,
    `Lease Safety Grade: ${leaseGrade} (${leaseSafetyScore}/100) | Critical Traps: ${criticalCount} | Warnings: ${warningCount}`,
    ``,
    ...flags.map(
      (f, i) =>
        `${i + 1}. [${f.severity.toUpperCase()}] ${f.clauseName}\n   Evidence: ${f.matchedEvidence}\n   Risk: ${f.whyItKillsLaundromats}\n   ${f.attorneyRedlineLanguage}\n`
    ),
    `[Prepared via WashBizHub Deterministic Lease Redline Scanner — review with licensed commercial real estate counsel.]`,
  ].join('\n');

  return {
    rawLength: text.length,
    leaseSafetyScore,
    leaseGrade,
    criticalCount,
    warningCount,
    totalEstimatedRiskUsd,
    flags,
    executiveSummary,
    combinedAttorneyMemo,
  };
}
