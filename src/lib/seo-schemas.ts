import {
  BRAND_NAME,
  HOMEPAGE_FAQS,
  OPERATOR_NAME,
  SUPPORT_EMAIL,
  VERIFIED_METRICS,
} from '../config/brand-constants.ts';
import { ADVERTISE_AEO_FAQS } from '../config/sponsorship-packages.ts';
import {
  ALL_PRICING_TIERS_ORDER,
  PRICING_TIERS,
  TEMPLATE_PRICING_ORDER,
} from '../config/pricing.ts';
import {
  estimateWordCount,
  resolveBlogFeaturedImage,
  type BlogPostRecord,
} from '../config/blog-seed.ts';
import {
  getArticleCanonicalPath,
  isExitStrategyGuideSlug,
} from '../config/grand-stage-exits.ts';
import {
  clampSeoTitle,
  DEFAULT_OG_IMAGE_URL,
  SITE_ORIGIN,
} from '../config/seoMetadata.ts';
import {
  DOCTRINE_BOOK_COVER_URL,
  DOCTRINE_EDITION,
} from '../config/laundromat-doctrine.ts';
import {
  EXCEL_VAULT_BUNDLES,
  EXCEL_VAULT_WORKBOOKS,
} from '../config/excel-vault-catalog.ts';
import {
  PUBLIC_ERROR_CODES,
  type PublicErrorCodeRecord,
} from '../config/error-code-slugs.ts';
import {
  METRO_MARKET_GUIDES,
  type MetroMarketGuide,
} from '../config/metro-markets.ts';

export const CANONICAL_SITE_URL = SITE_ORIGIN;
export const BRAND_LOGO_URL = `${SITE_ORIGIN}/assets/aistudio/washbizhub_horizontal_trimmed.png`;
export const DEFAULT_SOCIAL_IMAGE_URL = DEFAULT_OG_IMAGE_URL;

export interface SchemaFaqPair {
  question: string;
  answer: string;
}

export const HOMEPAGE_AEO_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'How do you value a laundromat in 2026?',
    answer:
      'Stabilized leased laundromats typically trade at 3.5x to 4.5x verified annual Seller Discretionary Earnings (SDE), capped by SBA 7(a) 1.25x DSCR debt coverage and protected on the downside by the depreciated equipment and buildout Asset Floor.',
  },
  {
    question: 'What is a CLEANBI™ laundromat score (0-100)?',
    answer: `CLEANBI™ grades any U.S. street address from 0 to 100 (A, B, or C) using 1-to-1.5 mile renter density, median household income, competitor saturation across ${VERIFIED_METRICS.laundromatsMapped} mapped laundromats, and operator cash-flow benchmarks.`,
  },
  {
    question: 'What DSCR do SBA 7(a) lenders require for a laundromat loan?',
    answer:
      'Most SBA 7(a) lenders require a minimum 1.25x Debt Service Coverage Ratio (DSCR) on tax-verified cash flow, paired with at least 10 years of guaranteed transferable lease control matching the 10-year loan amortization.',
  },
  {
    question: 'How does commercial laundry equipment age affect valuation?',
    answer:
      'Tier-1 Dexter and Speed Queen front-load washers retain roughly 58%-70% of replacement cost at years 3-5 and 38%-50% at years 6-9, dropping sharply after year 10-12 as buyers deduct retool CapEx and higher utility ratios.',
  },
  {
    question: 'How do buyers verify coin-operated laundromat revenue before closing?',
    answer:
      'Buyers triangulate IRS Form 4506-C tax transcripts, 12 months of municipal water bills converted to metered wash turns (17-21 gallons per high-spin wash vs. 26-32 gallons for older machines), and a 7-to-14 day physical coin count.',
  },
];

export const CALCULATOR_AEO_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'How does the Laundromat Valuation Calculator compute Max SBA-Bankable Offer?',
    answer:
      'It calculates annual verified SDE (or EBITDA above $1M after manager replacement), divides by the 1.25x SBA DSCR threshold to determine maximum supportable annual debt service, and solves for the highest purchase price financeable under your down payment, interest rate, and 10-year or 25-year real estate amortization.',
  },
  {
    question: 'What are the 4 SBA underwriting guardrails checked in Deal Simulator Pro?',
    answer:
      'Deal Simulator Pro automatically screens Rent-to-Revenue (target <=20%, hard warning >25%), Utility-to-Revenue (expected 18%-25% range), Lease Term Control (minimum 10 years matching SBA 7(a) loan amortization), and Asset Floor vs. SDE multiple integrity.',
  },
  {
    question: 'Which commercial laundry equipment brands are modeled in the depreciation calculator?',
    answer:
      'WashBizHub models fair-market residual value curves across 11 commercial brands including Dexter, Speed Queen, Huebsch, Continental Girbau, Electrolux, Wascomat, UniMac, Milnor, IPSO, Primus, and Maytag Commercial.',
  },
  {
    question: 'When does valuation switch from SDE to EBITDA?',
    answer:
      'Acquisitions above $1,000,000 or semi-absentee multi-store portfolios automatically switch to EBITDA underwriting, deducting a realistic $65,000-$95,000 replacement manager salary before applying multiples and DSCR coverage tests.',
  },
];

export const BUILDOUT_AEO_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'How many 199,000 BTU commercial tankless water heaters does a laundromat need?',
    answer:
      'Multiply your washer fleet total cycle water by 35% hot-water share and 1.5 peak cycles per hour, divide by 60 for peak GPM, then apply GPM x 499.8 x Temperature Rise divided by heater efficiency (84% standard or 95% condensing). A typical 36-washer Sunbelt store requires 3 units of 199,000 BTU tankless heaters (4 units with N+1 backup), while 40°F Northern winter groundwater requires 4 active units.',
  },
  {
    question: 'How much make-up air and exhaust manifold diameter do commercial laundromat dryers require?',
    answer:
      'Allow 220 square inches of unobstructed make-up air per 30 lb stack dryer and 288 square inches per 45/50 lb stack dryer, adding 25% if ducted and 30% if louvered or screened. Vent dryers through rigid 24-to-26 gauge galvanized sheet metal using 45-degree wye entries, maintaining at least 1,200 FPM duct velocity with cleanouts every 6 feet and splitting banks above 12 cabinets.',
  },
  {
    question: 'How thick must a concrete slab be for 200G commercial laundromat washers?',
    answer:
      'Hard-mount 40 lb to 60 lb variable-speed 200G washers and all 80 lb to 100 lb giant washers require a minimum 6-inch reinforced 3,500 PSI concrete slab at grade over compacted fill (10 to 12 inches monolithic excavation for new pours), secured with Grade 5 SAE 5/8-inch or 3/4-inch J-bolts or vibratory-rated acrylic adhesive anchors and 1/2-inch non-shrink machinery grout.',
  },
  {
    question: 'What are the ADA clearance requirements for a commercial laundromat restroom and aisles?',
    answer:
      'Commercial laundromat restrooms require a 60-inch (5-foot) unobstructed wheelchair turning circle, 36-by-60 inch clear floor space for the toilet (18-inch side-wall centerline), 30-by-48 inch lavatory approach clearance, and a minimum recommended 8-foot-10-inch room width. Maintain at least 36-inch accessible aisles (48 to 60 inches preferred) and 4-inch risers on 30 lb stacks where required.',
  },
];

export const FUNDING_AEO_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'What down payment and DSCR do SBA 7(a) lenders require to buy a laundromat?',
    answer:
      'SBA 7(a) lenders typically require 10% to 15% buyer equity injection (sometimes paired with a 5% to 10% seller standby note), a minimum 1.25x Debt Service Coverage Ratio on tax-verified earnings, and at least 10 years of transferable lease control.',
  },
  {
    question: 'Can I finance commercial Dexter or Continental Girbau equipment separately from an acquisition?',
    answer:
      'Yes. Authorized nationwide distributors such as AAdvantage Laundry Systems offer manufacturer-backed commercial equipment financing programs for store retools, new buildouts, and high-spin 200G fleet upgrades across all 50 states.',
  },
  {
    question: 'How does real estate ownership change SBA laundromat financing terms?',
    answer:
      'When the buyer acquires owner-occupied commercial real estate (51%+ square footage occupied by the laundromat), SBA 7(a) or SBA 504 financing unlocks up to 25-year blended amortization while eliminating third-party rent.',
  },
  {
    question: 'What working capital reserves should laundromat buyers hold at closing?',
    answer:
      'Maintain $15,000 to $25,000+ in post-closing working capital for coin/card vault float, municipal utility deposits, initial lease security, and urgent boiler or equipment maintenance reserves.',
  },
];

export const TEMPLATES_AEO_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'What is included in the WashBizHub Complete Operator Template Vault ($99)?',
    answer:
      'The $99 Vault includes all three fillable WashBizHub Professional Series PDF workbooks (53 pages total): the Business Plan & Loan Proposal Master ($49), Startup Budget & Financial Calculator ($39), and Equipment Planning Worksheet ($39)—saving $28 vs. buying individually.',
  },
  {
    question: 'Are the PDF templates fillable and accepted by SBA 7(a) lenders?',
    answer:
      'Yes. Every workbook is structured around institutional SBA 7(a) underwriting standards, including 1.25x DSCR debt coverage tables, 5-year pro forma financial projections, utility-to-revenue guardrails, and equipment capacity mix worksheets.',
  },
  {
    question: 'How are the templates delivered after Stripe checkout?',
    answer:
      'Immediately upon Stripe payment confirmation, you receive instant in-browser download links plus a branded receipt email containing secure HMAC-signed download links valid for 72 hours.',
  },
  {
    question: 'Are the templates backed by a money-back guarantee?',
    answer:
      'Yes. All WashBizHub PDF workbooks and subscriptions are covered by our 30-day money-back guarantee with direct email support at nick@washbizhub.com.',
  },
];

/** One Person entity for Nick, shared by the Organization founder and the book author. */
function buildFounderPersonNode(): Record<string, unknown> {
  return {
    '@type': 'Person',
    '@id': `${CANONICAL_SITE_URL}/#founder`,
    name: OPERATOR_NAME,
    jobTitle: 'Founder & Managing Operator',
    telephone: '+1-833-473-9487 ext. 1008',
    worksFor: { '@id': `${CANONICAL_SITE_URL}/#organization` },
    knowsAbout: ['Laundromat ownership', 'Laundromat buildouts', 'Laundromat valuation'],
  };
}

function buildOrganizationNode(): Record<string, unknown> {
  return {
    '@type': 'Organization',
    '@id': `${CANONICAL_SITE_URL}/#organization`,
    name: BRAND_NAME,
    url: `${CANONICAL_SITE_URL}/`,
    logo: {
      '@type': 'ImageObject',
      url: BRAND_LOGO_URL,
    },
    image: DEFAULT_SOCIAL_IMAGE_URL,
    founder: buildFounderPersonNode(),
    areaServed: { '@type': 'Country', name: 'United States' },
    knowsAbout: [
      'Laundromat valuation',
      'Laundromat location analysis',
      'SBA 7(a) laundromat financing',
      'Commercial laundry equipment',
      'Laundromat due diligence',
      'Selling a laundromat',
    ],
    email: SUPPORT_EMAIL,
    telephone: '+1-833-473-9487 ext. 1008',
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: SUPPORT_EMAIL,
        telephone: '+1-833-473-9487 ext. 1008',
        availableLanguage: ['English'],
      },
    ],
  };
}

function buildCoreOffersArray(): Array<Record<string, unknown>> {
  return ALL_PRICING_TIERS_ORDER.map((tierId) => {
    const tier = PRICING_TIERS[tierId];
    return {
      '@type': 'Offer',
      name: tier.name,
      price: String(tier.priceDollars),
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: `${CANONICAL_SITE_URL}/pricing`,
      description: tier.summary,
      ...(tier.isRecurring
        ? {
            priceSpecification: {
              '@type': 'UnitPriceSpecification',
              price: String(tier.priceDollars),
              priceCurrency: 'USD',
              unitText: 'MONTH',
            },
          }
        : {}),
    };
  });
}

function buildFaqPageNode(
  idUrl: string,
  faqs: readonly SchemaFaqPair[]
): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    '@id': idUrl,
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

export function buildHomepageJsonLd(): Record<string, unknown> {
  // Only questions a visitor can see on the live homepage go in the FAQPage markup.
  const combinedFaqs = HOMEPAGE_FAQS;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'WebSite',
        '@id': `${CANONICAL_SITE_URL}/#website`,
        url: `${CANONICAL_SITE_URL}/`,
        name: BRAND_NAME,
        publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${CANONICAL_SITE_URL}/#software`,
        name: 'WashBizHub CLEANBI™ & Deal Simulator Pro',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web',
        url: `${CANONICAL_SITE_URL}/laundromat-valuation-calculator`,
        description:
          'Institutional laundromat location scoring (CLEANBI™ 0-100), SBA 7(a) 1.25x DSCR debt modeling, 11-brand commercial equipment depreciation, and water-bill revenue verification.',
        creator: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        offers: buildCoreOffersArray(),
      },
      {
        '@type': 'Book',
        '@id': `${CANONICAL_SITE_URL}/#the-laundromat-doctrine`,
        name: `${DOCTRINE_EDITION.title}: ${DOCTRINE_EDITION.subtitle}`,
        alternateName: DOCTRINE_EDITION.title,
        bookEdition: DOCTRINE_EDITION.edition,
        numberOfPages: DOCTRINE_EDITION.pageCount,
        inLanguage: 'en',
        datePublished: '2026',
        url: `${CANONICAL_SITE_URL}/#the-laundromat-doctrine`,
        image: `${CANONICAL_SITE_URL}${DOCTRINE_BOOK_COVER_URL}`,
        description:
          '312-page revised and expanded field manual covering the 100-point CLEANBI location scoring system, 50 lease red flags, SBA SOP 50 10 8.1 funding, water-bill revenue audits, equipment sizing, and the 100-Day Launch Plan.',
        author: [
          { '@id': `${CANONICAL_SITE_URL}/#founder` },
          {
            '@type': 'Person',
            name: 'Lawrence "Laundromat Larry" Larsen',
          },
        ],
        publisher: {
          '@type': 'Organization',
          name: 'Stroke Lyfe Publishing',
        },
        about: [
          'Commercial Laundromat Valuation',
          'CLEANBI Location Scoring',
          'SBA 7(a) Acquisition Financing',
          'Commercial Lease Negotiation',
        ],
      },
      buildFaqPageNode(`${CANONICAL_SITE_URL}/#faq`, combinedFaqs),
    ],
  };
}

export function buildCalculatorJsonLd(
  canonicalPath: '/laundromat-valuation-calculator' | '/deal-analyzer' = '/laundromat-valuation-calculator'
): Record<string, unknown> {
  const calcUrl = `${CANONICAL_SITE_URL}${canonicalPath}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'WebApplication',
        '@id': `${calcUrl}#webapp`,
        name:
          canonicalPath === '/deal-analyzer'
            ? 'WashBizHub Deal Simulator Pro & SBA 7(a) Laundromat Analyzer'
            : 'WashBizHub Laundromat Valuation Calculator & SBA 7(a) Deal Simulator',
        url: calcUrl,
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web',
        browserRequirements: 'Requires JavaScript',
        description:
          'Interactive laundromat valuation and SBA 7(a) underwriting engine computing Max SBA-Bankable Offer at 1.25x DSCR, 11-brand equipment depreciation, Asset Floor value, and 4 SBA underwriting guardrails.',
        creator: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        offers: buildCoreOffersArray(),
      },
      {
        '@type': 'HowTo',
        '@id': `${calcUrl}#howto`,
        name: 'How to Underwrite and Value a Laundromat Before Signing an LOI',
        description:
          'Step-by-step institutional underwriting workflow using CLEANBI™ demographics, verified SDE/EBITDA, 11-brand equipment residual value, and SBA 7(a) 1.25x DSCR math.',
        totalTime: 'PT5M',
        step: [
          {
            '@type': 'HowToStep',
            position: 1,
            name: 'Grade the Street Address with CLEANBI™',
            text: 'Run a 0-100 CLEANBI™ grade to benchmark 1-to-1.5 mile renter density, median household income, and active competitor saturation.',
          },
          {
            '@type': 'HowToStep',
            position: 2,
            name: 'Enter Revenue, Rent, Utilities & Lease Term',
            text: 'Input trailing monthly gross revenue, base rent plus NNN/CAM, water/gas/electric bills, and remaining transferable lease years to test the 20% rent and 10-year SBA lease guardrails.',
          },
          {
            '@type': 'HowToStep',
            position: 3,
            name: 'Depreciate the Commercial Equipment Fleet',
            text: 'Select equipment brand, capacity mix, and average age across 11 commercial manufacturers to calculate true fair-market residual value and Asset Floor.',
          },
          {
            '@type': 'HowToStep',
            position: 4,
            name: 'Calculate Max SBA-Bankable Offer at 1.25x DSCR',
            text: 'Review live SBA 7(a) or 25-year real estate debt service coverage, True Cash to Close, and Target Asking vs. Max Bankable Offer before submitting an LOI.',
          },
        ],
      },
      buildFaqPageNode(`${calcUrl}#faq`, CALCULATOR_AEO_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: canonicalPath === '/deal-analyzer' ? 'Deal Simulator Pro' : 'Laundromat Valuation Calculator',
            item: calcUrl,
          },
        ],
      },
    ],
  };
}

export const DUE_DILIGENCE_AEO_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'What are the biggest commercial lease traps when buying a laundromat?',
    answer:
      'The five deadliest laundromat lease traps are a remaining lease term under 10 years (which blocks SBA 7(a) financing), uncapped multi-year personal guarantees, landlord demolition or relocation clauses, uncapped NNN/CAM pass-throughs, and excessive assignment fees or recapture rights.',
  },
  {
    question: 'How do you verify a laundromat seller’s claimed revenue using water bills?',
    answer:
      'Pull 12 months of municipal water and sewer bills, divide monthly gallons by 22–28 gallons per wash cycle, multiply by weighted average wash vend price, and add ~35% for dryer and vending revenue. If water-implied gross is more than 15% below claimed revenue, re-underwrite to water-proven turns.',
  },
  {
    question: 'How do you check commercial washer and dryer age during a field inspection?',
    answer:
      'Photograph the manufacturer serial plate on every washer and dryer bank (Dexter, Speed Queen, Huebsch, Wascomat, Continental Girbau) to decode true manufacture year rather than trusting verbal seller estimates, and spin drums by hand to inspect bearings and rear seals.',
  },
  {
    question: 'How should inspection red flags adjust my laundromat offer price?',
    answer:
      'Quantify each lease defect, boiler or slab repair, out-of-service machine rebuild, and revenue variance as a concrete CapEx or valuation deduction, subtract the total from the seller’s asking price, and stress-test the adjusted offer at a minimum 1.25x SBA DSCR before waiving contingencies.',
  },
];

export function buildDueDiligenceJsonLd(): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/due-diligence`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'WebApplication',
        '@id': `${pageUrl}#webapp`,
        name: 'WashBizHub Before You Sign Field & Lease Due-Diligence Auditor',
        url: pageUrl,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description:
          'Interactive, printable 5-category laundromat due-diligence auditor covering lease traps, building mechanicals, serial-plate equipment audits, silent local competition, and water-bill vs. P&L reality checks with live CapEx deduction math.',
        creator: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'HowTo',
        '@id': `${pageUrl}#howto`,
        name: 'How to Conduct Laundromat Field & Lease Due Diligence Before Signing an LOI',
        description:
          'Five-category physical, lease, equipment, competitive, and water-bill audit used to calculate recommended CapEx deductions and adjusted offer price.',
        step: [
          {
            '@type': 'HowToStep',
            position: 1,
            name: 'Audit Commercial Lease Traps',
            text: 'Verify at least 10 years of remaining term plus options, cap NNN pass-throughs, eliminate demolition or relocation clauses, and review assignment fees and personal guarantee burn-offs.',
          },
          {
            '@type': 'HowToStep',
            position: 2,
            name: 'Inspect Building & Mechanical Infrastructure',
            text: 'Check roof and dryer venting penetrations, concrete slab settling under high-spin washers, commercial hot-water boiler capacity, drain-trough sizing, and electrical panel amperage.',
          },
          {
            '@type': 'HowToStep',
            position: 3,
            name: 'Verify Equipment Serial Plates & Payment Contracts',
            text: 'Decode washer and dryer serial plates against seller age claims, test drum bearings and door seals, and confirm card/coin systems are owned outright rather than revenue-share leases.',
          },
          {
            '@type': 'HowToStep',
            position: 4,
            name: 'Map Neighborhood & Silent Competition',
            text: 'Count 1-mile competing laundromats, audit nearby apartment laundry vend pricing, check municipal building permits for new builds, and inspect nearby vacant retail spaces.',
          },
          {
            '@type': 'HowToStep',
            position: 5,
            name: 'Run Water-Bill & P&L Reality Check',
            text: 'Reconcile 3 years of tax returns and P&Ls against metered municipal water/sewer gallon usage to detect overstated cash revenue before finalizing your offer.',
          },
        ],
      },
      buildFaqPageNode(`${pageUrl}#faq`, DUE_DILIGENCE_AEO_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Due Diligence Auditor',
            item: pageUrl,
          },
        ],
      },
    ],
  };
}

export function buildBuildoutCalculatorJsonLd(): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/laundromat-buildout-calculator`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'WebApplication',
        '@id': `${pageUrl}#webapp`,
        name: 'WashBizHub Laundromat Mechanical & Buildout Sizing Suite',
        url: pageUrl,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Web',
        browserRequirements: 'Requires JavaScript',
        description:
          'Commercial laundromat engineering calculator sizing 199,000 BTU tankless water heaters, dryer exhaust manifolds, make-up air free area, natural gas supply piping, 200G concrete slab thickness, ADA clearances, and agitator replacement ROI.',
        creator: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        offers: buildCoreOffersArray(),
      },
      {
        '@type': 'HowTo',
        '@id': `${pageUrl}#howto`,
        name: 'How to Size Commercial Laundromat Water Heaters, Dryer Venting & Concrete Slabs',
        description:
          'Deterministic mechanical engineering sizing workflow for new laundromat buildouts and high-spin 200G store retools.',
        totalTime: 'PT5M',
        step: [
          {
            '@type': 'HowToStep',
            position: 1,
            name: 'Calculate Peak Hot Water GPM & 199k BTU Tankless Units',
            text: 'Enter your washer capacity mix, select regional winter groundwater temperature (40°F to 70°F), and compute peak hot GPM, BTU/hr input load, surge buffer tank size, and N+1 backup tankless units.',
          },
          {
            '@type': 'HowToStep',
            position: 2,
            name: 'Size Dryer Exhaust Manifolds, Make-Up Air & Gas Loop',
            text: 'Enter stack and single-pocket dryers, apply ducted (+25%) and louvered (+30%) make-up air modifiers, and confirm rigid 24-gauge manifold diameter and NFPA 54 natural gas main NPT pipe size.',
          },
          {
            '@type': 'HowToStep',
            position: 3,
            name: 'Verify 200G Concrete Slab, Anchor Bolts & ADA Clearances',
            text: 'Confirm 3,500 PSI slab thickness (4-inch vs. 6-inch), Grade 5 SAE anchor bolt embedment and dry torque specs, 60-inch ADA restroom turning circle, and agitator-to-200G NOI uplift.',
          },
        ],
      },
      buildFaqPageNode(`${pageUrl}#faq`, BUILDOUT_AEO_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Laundromat Buildout Calculator',
            item: pageUrl,
          },
        ],
      },
    ],
  };
}

export function buildFundingJsonLd(): Record<string, unknown> {
  const fundingUrl = `${CANONICAL_SITE_URL}/funding`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'FinancialService',
        '@id': `${fundingUrl}#service`,
        name: 'WashBizHub Commercial Laundromat Funding & Equipment Hub',
        url: fundingUrl,
        provider: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        areaServed: 'US',
        description:
          'Direct introductions to vetted SBA 7(a) laundromat acquisition lenders, fast working capital lines, nationwide Dexter & Continental Girbau equipment distributors, and turnkey ATM placement.',
      },
      buildFaqPageNode(`${fundingUrl}#faq`, FUNDING_AEO_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Funding & Equipment',
            item: fundingUrl,
          },
        ],
      },
    ],
  };
}

export function buildAdvertiseJsonLd(): Record<string, unknown> {
  const advertiseUrl = `${CANONICAL_SITE_URL}/advertise`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'Service',
        '@id': `${advertiseUrl}#service`,
        name: 'WashBizHub Facebook Group Advertising & Sponsorships',
        serviceType: 'B2B Facebook Group Sponsorships & Media Placements',
        url: advertiseUrl,
        provider: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        areaServed: 'US',
        description:
          'Sponsored feed posts, 7-day pinned featured posts, 30-day Facebook Group cover image takeovers, founder video demos, and category exclusivity across 117,000+ laundromat owners, buyers, and operators.',
        offers: [
          {
            '@type': 'Offer',
            name: 'Single Sponsored Feed Post (Flagship 84k Group)',
            price: '495',
            priceCurrency: 'USD',
            url: advertiseUrl,
          },
          {
            '@type': 'Offer',
            name: '7-Day Pinned Featured Sponsored Post (Flagship 84k Group)',
            price: '950',
            priceCurrency: 'USD',
            url: advertiseUrl,
          },
          {
            '@type': 'Offer',
            name: '30-Day Group Cover Image Banner Takeover (Flagship 84k Group)',
            price: '2500',
            priceCurrency: 'USD',
            url: advertiseUrl,
          },
          {
            '@type': 'Offer',
            name: 'Full-Network Takeover Bundle (All 3 Groups · 117,000+ Members)',
            price: '4500',
            priceCurrency: 'USD',
            url: advertiseUrl,
          },
        ],
      },
      buildFaqPageNode(`${advertiseUrl}#faq`, ADVERTISE_AEO_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Advertise & Facebook Sponsorships',
            item: advertiseUrl,
          },
        ],
      },
    ],
  };
}

export function buildTrustPageJsonLd(
  pageKey: 'contact' | 'privacy' | 'tos' | 'refundPolicy'
): Record<string, unknown> {
  const config: Record<
    'contact' | 'privacy' | 'tos' | 'refundPolicy',
    { path: string; name: string; schemaType: 'ContactPage' | 'WebPage' }
  > = {
    contact: { path: '/contact', name: 'Contact WashBizHub', schemaType: 'ContactPage' },
    privacy: { path: '/privacy', name: 'Privacy Policy', schemaType: 'WebPage' },
    tos: { path: '/tos', name: 'Terms of Service', schemaType: 'WebPage' },
    refundPolicy: {
      path: '/refund-policy',
      name: '30-Day Money-Back Guarantee & Refund Policy',
      schemaType: 'WebPage',
    },
  };
  const spec = config[pageKey];
  const pageUrl = `${CANONICAL_SITE_URL}${spec.path}`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': spec.schemaType,
        '@id': `${pageUrl}#page`,
        url: pageUrl,
        name: spec.name,
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
        about: { '@id': `${CANONICAL_SITE_URL}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: spec.name,
            item: pageUrl,
          },
        ],
      },
    ],
  };
}

export function buildPricingJsonLd(): Record<string, unknown> {
  const pricingUrl = `${CANONICAL_SITE_URL}/pricing`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'Product',
        '@id': `${pricingUrl}#product`,
        name: 'WashBizHub CLEANBI™ Reports, Pro & Broker Underwriting Plans',
        description:
          'Laundromat location intelligence, Acquisition Memos, Deal Simulator Pro, and Broker/Elite underwriting subscriptions backed by a 30-day money-back guarantee.',
        image: DEFAULT_SOCIAL_IMAGE_URL,
        brand: {
          '@type': 'Brand',
          name: BRAND_NAME,
        },
        offers: buildCoreOffersArray(),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Pricing',
            item: pricingUrl,
          },
        ],
      },
    ],
  };
}

export function buildTemplatesJsonLd(): Record<string, unknown> {
  const templatesUrl = `${CANONICAL_SITE_URL}/templates`;
  const templateOffers = TEMPLATE_PRICING_ORDER.map((tierId) => {
    const tier = PRICING_TIERS[tierId];
    return {
      '@type': 'Offer',
      name: tier.name,
      price: String(tier.priceDollars),
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: templatesUrl,
      description: tier.summary,
    };
  });

  const excelOffers = [
    ...EXCEL_VAULT_WORKBOOKS.map((wb) => ({
      '@type': 'Offer',
      sku: wb.code,
      name: `${wb.code} ${wb.title} (Excel .xlsx)`,
      price: String(wb.priceDollars),
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: `${templatesUrl}#excel-vault`,
      description: wb.blurb,
    })),
    ...EXCEL_VAULT_BUNDLES.map((bundle) => ({
      '@type': 'Offer',
      sku: bundle.sku,
      name: `${bundle.name} (${bundle.codes.length} Excel Workbooks)`,
      price: String(bundle.priceDollars),
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: `${templatesUrl}#excel-vault`,
      description: bundle.pitch,
    })),
  ];

  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'CollectionPage',
        '@id': `${templatesUrl}#collection`,
        url: templatesUrl,
        name: 'Laundromat Business Plan, Startup Budget & 13-Workbook Excel Vault',
        description:
          'Lender-ready commercial laundromat PDF workbooks and 13 live-formula Excel models (2,738 formulas) built from The Laundromat Doctrine.',
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
        mainEntity: {
          '@type': 'Product',
          name: 'WashBizHub Operator PDF Workbooks & 13-Workbook Excel Vault',
          brand: { '@type': 'Brand', name: BRAND_NAME },
          image: DEFAULT_SOCIAL_IMAGE_URL,
          description:
            '3 fillable WashBizHub Professional Series PDF workbooks (53 pages) plus 13 Excel (.xlsx) financial models with 2,738 live formulas across buying, building, running, and selling laundromats.',
          offers: [...templateOffers, ...excelOffers],
        },
      },
      buildFaqPageNode(`${templatesUrl}#faq`, TEMPLATES_AEO_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Templates & Workbooks',
            item: templatesUrl,
          },
        ],
      },
    ],
  };
}

export function buildBrokeragePageJsonLd(
  type: 'buyers' | 'sellers'
): Record<string, unknown> {
  const isBuyer = type === 'buyers';
  const pageUrl = `${CANONICAL_SITE_URL}${isBuyer ? '/buy-a-laundromat' : '/sell-your-laundromat'}`;
  const pageName = isBuyer ? 'Buy a Laundromat' : 'Sell Your Laundromat';

  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'Service',
        '@id': `${pageUrl}#service`,
        name: isBuyer
          ? 'WashBizHub Laundromat Buyer Acquisition Desk'
          : 'WashBizHub Confidential Laundromat Valuation & Exit Advisory',
        provider: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        areaServed: 'US',
        url: pageUrl,
        description: isBuyer
          ? 'Off-market and vetted laundromat acquisition matching backed by CLEANBI™ scoring and SBA 7(a) pre-underwriting.'
          : 'Confidential laundromat Broker Opinion of Value (BOV), SDE underwriting, and pre-qualified buyer introductions.',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: pageName,
            item: pageUrl,
          },
        ],
      },
    ],
  };
}

export function resolveBlogSocialImageUrl(
  post: Pick<BlogPostRecord, 'category' | 'featuredImage' | 'featuredImageAlt' | 'featuredImageCaption' | 'title'>
): string {
  const { src } = resolveBlogFeaturedImage(post);
  if (/^https?:\/\//i.test(src)) {
    return src;
  }
  const normalizedPath = src.startsWith('/') ? src : `/${src}`;
  return `${CANONICAL_SITE_URL}${normalizedPath}`;
}

export function buildBlogIndexJsonLd(posts: readonly BlogPostRecord[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'Blog',
        '@id': `${CANONICAL_SITE_URL}/blog#blog`,
        url: `${CANONICAL_SITE_URL}/blog`,
        name: 'WashBizHub Laundromat Valuation, SBA 7(a) & Due Diligence Guides',
        description:
          'Institutional guides on laundromat SDE multiples, SBA 7(a) 1.25x DSCR rules, Dexter vs. Speed Queen depreciation, water-bill P&L verification, and A-grade CLEANBI™ corridors.',
        inLanguage: 'en-US',
        publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        blogPost: posts.slice(0, 20).map((post) => {
          const imageMeta = resolveBlogFeaturedImage(post);
          return {
            '@type': 'BlogPosting',
            headline: clampSeoTitle(post.seoTitle || post.title),
            description: post.metaDescription || post.excerpt,
            url: `${CANONICAL_SITE_URL}${getArticleCanonicalPath(post.slug)}`,
            articleSection: post.category,
            image: {
              '@type': 'ImageObject',
              url: resolveBlogSocialImageUrl(post),
              width: 1376,
              height: 768,
              caption: imageMeta.caption,
            },
            datePublished: post.publishedAt,
            dateModified: post.updatedAt || post.publishedAt,
            author: {
              '@type': 'Person',
              name: post.authorName || OPERATOR_NAME,
            },
          };
        }),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${CANONICAL_SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Guides & Insights',
            item: `${CANONICAL_SITE_URL}/blog`,
          },
        ],
      },
    ],
  };
}

export function buildBlogArticleJsonLd(post: BlogPostRecord): Record<string, unknown> {
  const isExitGuide = isExitStrategyGuideSlug(post.slug);
  const articleUrl = `${CANONICAL_SITE_URL}${getArticleCanonicalPath(post.slug)}`;
  const headline = clampSeoTitle(post.seoTitle || post.title);
  const imageMeta = resolveBlogFeaturedImage(post);
  const absoluteImageUrl = resolveBlogSocialImageUrl(post);
  const wordCount = estimateWordCount(post.markdownBody || post.excerpt || '');
  const graph: Array<Record<string, unknown>> = [
    buildOrganizationNode(),
    {
      '@type': 'Article',
      '@id': `${articleUrl}#article`,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': articleUrl,
      },
      headline,
      description: post.metaDescription || post.excerpt,
      image: {
        '@type': 'ImageObject',
        url: absoluteImageUrl,
        width: 1376,
        height: 768,
        caption: imageMeta.caption,
      },
      thumbnailUrl: absoluteImageUrl,
      articleSection: post.category,
      inLanguage: 'en-US',
      isAccessibleForFree: true,
      wordCount,
      timeRequired: `PT${Math.max(1, Math.round(post.readTimeMinutes || 6))}M`,
      keywords: [post.targetKeyword, post.category, post.cityState, 'CLEANBI', 'SBA 7(a)']
        .filter(Boolean)
        .join(', '),
      about: [
        { '@type': 'Thing', name: post.category },
        ...(post.targetKeyword ? [{ '@type': 'Thing', name: post.targetKeyword }] : []),
      ],
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: [
          'h1',
          '[data-testid="direct-answer-box"]',
          '[data-testid="article-key-takeaways"]',
        ],
      },
      datePublished: post.publishedAt,
      dateModified: post.updatedAt || post.publishedAt,
      author: {
        '@type': 'Person',
        ...(!post.authorName || post.authorName === OPERATOR_NAME
          ? { '@id': `${CANONICAL_SITE_URL}/#founder` }
          : {}),
        name: post.authorName || OPERATOR_NAME,
        jobTitle: post.authorRole || 'Founder & Managing Operator',
        telephone: '+1-833-473-9487 ext. 1008',
        url: `${CANONICAL_SITE_URL}/contact`,
      },
      publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${CANONICAL_SITE_URL}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Insights',
          item: `${CANONICAL_SITE_URL}${isExitGuide ? '/insights' : '/blog'}`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: headline,
          item: articleUrl,
        },
      ],
    },
  ];

  if (Array.isArray(post.faqs) && post.faqs.length > 0) {
    graph.push(buildFaqPageNode(`${articleUrl}#faq`, post.faqs));
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

export function buildErrorCodesHubJsonLd(): Record<string, unknown> {
  const hubUrl = `${CANONICAL_SITE_URL}/error-codes`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'CollectionPage',
        '@id': `${hubUrl}#collection`,
        url: hubUrl,
        name: 'Commercial Laundromat Error Code Lookup & Repair Directory',
        description:
          'Public commercial laundry fault code lookup covering Speed Queen, Dexter, Huebsch, Continental Girbau, Electrolux, Wascomat, Maytag, LG, ADC, Nayax, and PayRange equipment.',
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: PUBLIC_ERROR_CODES.length,
          itemListElement: PUBLIC_ERROR_CODES.map((item, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: `${item.manufacturer} ${item.code} — ${item.title}`,
            url: `${hubUrl}/${item.slug}`,
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Error Codes', item: hubUrl },
        ],
      },
    ],
  };
}

export function buildErrorCodeDetailJsonLd(item: PublicErrorCodeRecord): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/error-codes/${item.slug}`;
  const faqs: SchemaFaqPair[] = [
    {
      question: `What does ${item.manufacturer} error code ${item.code} mean?`,
      answer: `${item.manufacturer} ${item.machineType} error code ${item.code} (${item.title}) means: ${item.description}`,
    },
    {
      question: `What is the quickest fix for ${item.manufacturer} ${item.code}?`,
      answer: item.quickFix,
    },
    {
      question: `How do I enter test or service mode on ${item.manufacturer} (${item.code})?`,
      answer: item.testModeEntry,
    },
    {
      question: `What OEM parts commonly fix ${item.manufacturer} error ${item.code}?`,
      answer:
        item.partsWithPricing.length > 0
          ? item.partsWithPricing
              .map((p) => `${p.name} (Part #${p.partNumber}, ~$${p.price} via ${p.supplier})`)
              .join('; ')
          : `Inspect wiring harnesses, sensors, and control boards associated with ${item.title}.`,
    },
  ];

  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'HowTo',
        '@id': `${pageUrl}#howto`,
        name: `How to Fix ${item.manufacturer} ${item.machineType} Error Code ${item.code} (${item.title})`,
        description: item.description,
        totalTime: `PT${Math.max(5, Math.round(item.estimatedRepairTime || 30))}M`,
        supply: item.partsWithPricing.map((p) => ({
          '@type': 'HowToSupply',
          name: `${p.name} (${p.partNumber})`,
        })),
        step: item.troubleshootingSteps.map((stepText, idx) => ({
          '@type': 'HowToStep',
          position: idx + 1,
          name: `Step ${idx + 1}`,
          text: stepText,
        })),
      },
      buildFaqPageNode(`${pageUrl}#faq`, faqs),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Error Codes',
            item: `${CANONICAL_SITE_URL}/error-codes`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: `${item.manufacturer} ${item.code}`,
            item: pageUrl,
          },
        ],
      },
    ],
  };
}

export function buildMarketsHubJsonLd(): Record<string, unknown> {
  const hubUrl = `${CANONICAL_SITE_URL}/markets`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'CollectionPage',
        '@id': `${hubUrl}#collection`,
        url: hubUrl,
        name: 'U.S. Laundromat Market Guides & Local Acquisition Benchmarks',
        description:
          'Renter density, commercial rent/sq ft, utility tariffs, groundwater temperature, and SBA 7(a) 1.25x DSCR benchmarks across top U.S. laundromat acquisition markets.',
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: METRO_MARKET_GUIDES.length,
          itemListElement: METRO_MARKET_GUIDES.map((m, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: `${m.city}, ${m.state} Laundromat Market Guide`,
            url: `${hubUrl}/${m.slug}`,
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'U.S. Markets', item: hubUrl },
        ],
      },
    ],
  };
}

export function buildMetroMarketJsonLd(metro: MetroMarketGuide): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/markets/${metro.slug}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'WebPage',
        '@id': `${pageUrl}#webpage`,
        url: pageUrl,
        name: `Buying & Valuing a Laundromat in ${metro.city}, ${metro.state} (2026 Market Guide)`,
        description: `${metro.metroLabel} laundromat underwriting benchmarks: ${metro.renterSharePct}% renter share, ${metro.sdeMultipleBand}, ${metro.avgCommercialRentSqFt}, and SBA 7(a) 1.25x DSCR math.`,
        dateModified: metro.updatedAt,
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
        about: {
          '@type': 'Place',
          name: `${metro.city}, ${metro.stateName}`,
          address: {
            '@type': 'PostalAddress',
            addressLocality: metro.city,
            addressRegion: metro.state,
            addressCountry: 'US',
          },
        },
      },
      buildFaqPageNode(`${pageUrl}#faq`, metro.faqs),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'U.S. Markets',
            item: `${CANONICAL_SITE_URL}/markets`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: `${metro.city}, ${metro.state}`,
            item: pageUrl,
          },
        ],
      },
    ],
  };
}

export const MACHINE_SCANNER_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'How does the WashBizHub Commercial Machine Scanner value used laundry equipment?',
    answer:
      'It applies WashBizHub’s piecewise declining-balance residual curves across 11 commercial manufacturers, adjusting replacement cost by exact fleet age (0-5, 6-10, and 11+ years down to a 12% salvage floor) and physical condition multiplier (0.60x to 1.15x).',
  },
  {
    question: 'Why do Speed Queen and Dexter washers hold higher resale value after year 5?',
    answer:
      'Tier-1 commercial brands retain 65%-70% of replacement cost at year 5 and 40%-45% at year 10 due to heavy-duty bearing housings, nationwide distributor parts availability, and lower annual maintenance ratios (3.0%-3.5% vs. 4.0%-5.0% on light commercial lines).',
  },
  {
    question: 'Is depreciated equipment FMV added on top of an SDE multiple when buying a laundromat?',
    answer:
      'Never on a profitable store. Cash-flowing laundromats trade on verified SDE or EBITDA multiples (typically 3.5x-4.5x), while equipment age adjusts the multiple and flags 5-year retool CapEx liability. Equipment FMV only sets the Asset Floor on breakeven turnaround deals.',
  },
  {
    question: 'When does an aging washer fleet trigger a 5-year retool CapEx reserve in SBA underwriting?',
    answer:
      'Fleets older than 10 years (or within 4 years of manufacturer useful life) accrue an explicit 5-year retool reserve equal to 35%-65% of primary replacement cost so buyers do not overleverage cash flow right before mandatory machine replacement.',
  },
];

export const EQUIPMENT_COMPARISON_FAQS: readonly SchemaFaqPair[] = [
  {
    question: 'Which commercial washer holds better resale value: Speed Queen or Maytag Commercial?',
    answer:
      'Under WashBizHub’s 2026 underwriting curves, Speed Queen retains ~70% of replacement cost at year 5 and ~45% at year 10 over a 15-year useful life, compared to ~60% at year 5 and ~35% at year 10 over a 12-year useful life for Maytag Commercial.',
  },
  {
    question: 'Which commercial washer is better for high-volume Texas laundromats?',
    answer:
      'For high-turn Texas self-serve and Wash-Dry-Fold stores facing rising municipal water and sewer tariffs in Houston, Dallas-Fort Worth, Austin, and San Antonio, heavy-duty Speed Queen Quantum Touch or Dexter 200G-350G front-load extractors outperform light-commercial chassis on bearing longevity, moisture extraction, and exit multiple defense.',
  },
  {
    question: 'Where does Maytag Commercial make financial sense for operators?',
    answer:
      'Maytag Commercial multi-housing and mid-capacity front-load units offer lower upfront CapEx per pocket for lower-turn apartment laundry rooms (2-3 turns per day) or budget-constrained satellite drop-stores where 15-year heavy industrial duty cycles are unnecessary.',
  },
  {
    question: 'How much does brand selection impact a laundromat’s SBA exit multiple?',
    answer:
      'Stores equipped with Tier-1 Dexter, Speed Queen, or Continental Girbau fleets under 8 years old routinely command +0.35x to +0.60x higher verified SDE multiples at exit than stores running aging light-commercial or mixed-brand fleets.',
  },
];

export function buildMachineScannerJsonLd(): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/machine-scanner`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'WebApplication',
        '@id': `${pageUrl}#app`,
        url: pageUrl,
        name: 'WashBizHub Commercial Laundry Machine Scanner & Residual Value Lookup',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        description:
          'Interactive commercial washer and dryer model scanner calculating 2026 fair-market residual value, G-force extraction specs, 5-year retool CapEx reserves, and OEM fault code links across 11 brands.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
      },
      buildFaqPageNode(`${pageUrl}#faq`, MACHINE_SCANNER_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Machine Scanner', item: pageUrl },
        ],
      },
    ],
  };
}

export function buildEquipmentComparisonJsonLd(): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/equipment/compare/speed-queen-vs-maytag-commercial`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'Article',
        '@id': `${pageUrl}#article`,
        mainEntityOfPage: pageUrl,
        headline: 'Speed Queen vs. Maytag Commercial Washers: 2026 Operator & Texas Guide',
        description:
          'Head-to-head underwriting comparison of Speed Queen vs. Maytag Commercial washers covering 5- and 10-year residual value, useful life, Texas water/sewer utility math, and SBA exit impact.',
        datePublished: '2026-11-15',
        dateModified: '2026-12-01',
        author: {
          '@type': 'Person',
          name: OPERATOR_NAME,
        },
        publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        image: DEFAULT_SOCIAL_IMAGE_URL,
      },
      buildFaqPageNode(`${pageUrl}#faq`, EQUIPMENT_COMPARISON_FAQS),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Equipment & Funding', item: `${CANONICAL_SITE_URL}/funding` },
          {
            '@type': 'ListItem',
            position: 3,
            name: 'Speed Queen vs. Maytag Commercial',
            item: pageUrl,
          },
        ],
      },
    ],
  };
}


function buildTwoLevelBreadcrumb(name: string, path: string): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name, item: `${CANONICAL_SITE_URL}${path}` },
    ],
  };
}

/** Free in-browser tool pages (operations dashboard, utility bill checker). */
export function buildToolPageJsonLd(params: {
  path: string;
  name: string;
  breadcrumbName: string;
  description: string;
}): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}${params.path}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'WebApplication',
        '@id': `${pageUrl}#webapp`,
        name: params.name,
        url: pageUrl,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: params.description,
        creator: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      buildTwoLevelBreadcrumb(params.breadcrumbName, params.path),
    ],
  };
}

/** Laundromat parts, tools and supplies catalog. */
export function buildSuperstoreJsonLd(description: string): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/superstore`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'CollectionPage',
        '@id': `${pageUrl}#collection`,
        url: pageUrl,
        name: 'Laundromat Parts, Tools and Supplies',
        description,
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
        publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
      },
      buildTwoLevelBreadcrumb('Parts & Supplies', '/superstore'),
    ],
  };
}

/** Buyer criteria intake page. */
export function buildBuyerIntakeJsonLd(description: string): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/buy`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'WebPage',
        '@id': `${pageUrl}#webpage`,
        url: pageUrl,
        name: 'Buy a Laundromat: Share Your Buying Criteria',
        description,
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
        publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        potentialAction: { '@type': 'CommunicateAction', target: pageUrl, name: 'Share buying criteria' },
      },
      buildTwoLevelBreadcrumb('Buy a Laundromat', '/buy'),
    ],
  };
}

/** Seller-side exit guides index (/insights). */
export function buildInsightsIndexJsonLd(
  posts: readonly BlogPostRecord[],
  guideSlugs: readonly string[],
  description: string
): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/insights`;
  const guides = guideSlugs
    .map((slug) => posts.find((post) => post.slug === slug))
    .filter((post): post is BlogPostRecord => Boolean(post));
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'CollectionPage',
        '@id': `${pageUrl}#collection`,
        url: pageUrl,
        name: 'Selling a Laundromat: Exit & Pricing Insights',
        description,
        inLanguage: 'en-US',
        publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: guides.map((post, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            url: `${CANONICAL_SITE_URL}${getArticleCanonicalPath(post.slug)}`,
            name: post.seoTitle || post.title,
          })),
        },
      },
      buildTwoLevelBreadcrumb('Insights', '/insights'),
    ],
  };
}

/** /store-command, shared by server render and client head so they never drift. */
export function buildStoreCommandJsonLd(description: string): Record<string, unknown> {
  return buildToolPageJsonLd({
    path: '/store-command',
    name: 'WashBizHub Laundromat Operations and Profit Dashboard',
    breadcrumbName: 'Operations Dashboard',
    description,
  });
}

/** /utility-bill-scanner, shared by server render and client head. */
export function buildUtilityBillScannerJsonLd(description: string): Record<string, unknown> {
  return buildToolPageJsonLd({
    path: '/utility-bill-scanner',
    name: 'WashBizHub Laundromat Water and Utility Bill Checker',
    breadcrumbName: 'Utility Bill Checker',
    description,
  });
}

/** /doctrine interactive 25-chapter book showcase. */
export function buildDoctrineJsonLd(description: string): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/doctrine`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'Book',
        '@id': `${pageUrl}#book`,
        url: pageUrl,
        name: DOCTRINE_EDITION.title,
        alternateName: DOCTRINE_EDITION.subtitle,
        description,
        numberOfPages: DOCTRINE_EDITION.pageCount,
        bookEdition: DOCTRINE_EDITION.edition,
        image: DOCTRINE_BOOK_COVER_URL,
        author: {
          '@type': 'Person',
          name: OPERATOR_NAME,
        },
        publisher: { '@id': `${CANONICAL_SITE_URL}/#organization` },
      },
      buildTwoLevelBreadcrumb('The Laundromat Doctrine', '/doctrine'),
    ],
  };
}

/** /equipment interactive AAdvantage equipment retool builder. */
export function buildEquipmentRetoolJsonLd(description: string): Record<string, unknown> {
  return buildToolPageJsonLd({
    path: '/equipment',
    name: 'WashBizHub Commercial Laundry Equipment Retool Builder',
    breadcrumbName: 'Equipment Retool Builder',
    description,
  });
}

/** /about three generations story & Grand Stage Exits advisory bio. */
export function buildAboutJsonLd(description: string): Record<string, unknown> {
  const pageUrl = `${CANONICAL_SITE_URL}/about`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildOrganizationNode(),
      {
        '@type': 'AboutPage',
        '@id': `${pageUrl}#about`,
        url: pageUrl,
        name: 'About WashBizHub: Three Generations & Grand Stage Exits',
        description,
        isPartOf: { '@id': `${CANONICAL_SITE_URL}/#website` },
        mainEntity: { '@id': `${CANONICAL_SITE_URL}/#organization` },
      },
      buildTwoLevelBreadcrumb('About', '/about'),
    ],
  };
}

