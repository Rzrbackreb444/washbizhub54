/**
 * WashBizHub Operator Superstore Catalog Configuration.
 *
 * Shared pure TypeScript definitions (zero image/browser imports so both
 * Express backend routes and React storefront components share identical
 * department definitions, curated commercial search queries, high-AOV kits,
 * and Amazon Associates multi-item cart URL builders).
 */

import {
  AADVANTAGE_DISTRIBUTOR_URL,
  AMAZON_ASSOCIATES_TAG,
  buildAmazonPartsSearchUrl,
} from './oem-parts-links.ts';

export type SuperstoreDepartmentId =
  | 'oem-parts'
  | 'tech-tools'
  | 'vending-wdf'
  | 'coin-cashless'
  | 'storefront-care'
  | 'heavy-iron';

export interface SuperstoreSubcategory {
  id: string;
  label: string;
  query: string;
  note: string;
}

export interface SuperstoreDepartment {
  id: SuperstoreDepartmentId;
  name: string;
  shortLabel: string;
  tagline: string;
  description: string;
  defaultQuery: string;
  subcategories: readonly SuperstoreSubcategory[];
  isPartnerDesk?: boolean;
}

export interface SuperstoreKitItemSpec {
  slotLabel: string;
  query: string;
  recommendedQty: number;
  whyItMatters: string;
}

export interface SuperstoreOperatorKit {
  id: 'day-one-owner' | 'emergency-tech' | 'wdf-launch';
  name: string;
  audience: string;
  summary: string;
  estimatedSavingsNote: string;
  items: readonly SuperstoreKitItemSpec[];
}

export interface SuperstorePartnerOffer {
  id: string;
  category: string;
  title: string;
  summary: string;
  highlightMetric: string;
  ctaLabel: string;
  href: string;
  external: boolean;
}

export const SUPERSTORE_DEPARTMENTS: readonly SuperstoreDepartment[] = [
  {
    id: 'oem-parts',
    name: 'OEM & Universal Repair Parts',
    shortLabel: 'Repair Parts',
    tagline: 'Speed Queen · Alliance · Dexter · Huebsch · Maytag',
    description:
      'High-turn wear parts every operator keeps on the back-room shelf to prevent weekend out-of-order signs.',
    defaultQuery: 'Speed Queen Alliance commercial dryer belt washer part',
    subcategories: [
      {
        id: 'all-parts',
        label: 'Top Wear Parts',
        query: 'Speed Queen Alliance commercial dryer belt washer part',
        note: 'High-turn belts, switches, seals, and valves',
      },
      {
        id: 'speed-queen',
        label: 'Speed Queen / Alliance',
        query: 'Speed Queen commercial washer dryer replacement part',
        note: 'Fits Speed Queen, Huebsch, UniMac & IPSO',
      },
      {
        id: 'dexter',
        label: 'Dexter Laundry',
        query: 'Dexter commercial laundry washer dryer replacement part',
        note: 'C-Series & T-Series belts, seals & switches',
      },
      {
        id: 'belts-rollers',
        label: 'Dryer Belts & Rollers',
        query: 'commercial laundry dryer drive belt drum roller',
        note: 'Aramid V-belts, idler pulleys & support rollers',
      },
      {
        id: 'valves-hoses',
        label: 'Inlet Hoses & Valves',
        query: 'braided stainless steel commercial washing machine fill hose valve',
        note: 'Burst-proof stainless hoses & water inlet solenoids',
      },
      {
        id: 'heat-igniters',
        label: 'Igniters & Thermal Fuses',
        query: 'commercial dryer thermal fuse high limit thermostat igniter',
        note: 'No-heat fault recovery kits & thermostats',
      },
    ],
  },
  {
    id: 'tech-tools',
    name: 'Field Tech & Diagnostic Tools',
    shortLabel: 'Tech Tools',
    tagline: 'Electrical · Mechanical · Duct & Lint Care',
    description:
      'Professional troubleshooting gear that lets store owners and route techs clear 80% of service calls in under 20 minutes.',
    defaultQuery: 'Klein Tools Fluke digital clamp multimeter appliance repair',
    subcategories: [
      {
        id: 'multimeters',
        label: 'Multimeters & Clamp Meters',
        query: 'Klein Tools Fluke digital clamp multimeter appliance repair',
        note: 'True-RMS continuity, amp draw & capacitor testing',
      },
      {
        id: 'drivers-wrenches',
        label: 'Nut Drivers & Hand Tools',
        query: 'Klein Tools hollow shaft nut driver set magnetic appliance repair',
        note: 'Hollow-shaft nut drivers, Torx security bits & pliers',
      },
      {
        id: 'thermal-cameras',
        label: 'Thermal & IR Thermometers',
        query: 'FLIR Klein infrared thermometer thermal camera HVAC',
        note: 'Verify dryer exhaust temps, hot bearings & breaker loads',
      },
      {
        id: 'lint-duct',
        label: 'Lint & Dryer Vent Cleaning',
        query: 'heavy duty dryer vent cleaner kit commercial lint brush vacuum',
        note: 'Prevent dryer fires and slash gas utility bills',
      },
      {
        id: 'clamps-fasteners',
        label: 'Clamps, Tape & Sealants',
        query: 'stainless steel worm gear hose clamp assortment electrical terminal kit',
        note: 'Stainless hose clamps, high-temp terminals & threadlocker',
      },
    ],
  },
  {
    id: 'vending-wdf',
    name: 'Soap, Vend & Wash-Dry-Fold (WDF)',
    shortLabel: 'Vend & WDF',
    tagline: 'High-Margin Add-On Revenue · 35–55% Gross Margins',
    description:
      'Turn every self-serve visit and drop-off pound into incremental high-margin store revenue.',
    defaultQuery: 'commercial laundry detergent vending single load boxes Tide Gain',
    subcategories: [
      {
        id: 'vending-soap',
        label: 'Single-Load Vend Boxes',
        query: 'commercial laundry detergent vending single load boxes Tide Gain',
        note: 'High-turn soap vending restock packs',
      },
      {
        id: 'bulk-wdf-soap',
        label: 'Bulk WDF Detergents',
        query: 'commercial 5 gallon liquid laundry detergent stain remover',
        note: 'Commercial pails & enzymatic stain treatments',
      },
      {
        id: 'laundry-carts',
        label: 'Rolling Wire Laundry Carts',
        query: 'commercial wire rolling laundry cart steel laundromat basket',
        note: 'Heavy-duty R&B-style wire carts & garment racks',
      },
      {
        id: 'wdf-scales-bags',
        label: 'WDF Scales & Poly Bags',
        query: 'commercial digital shipping scale laundry poly garment bags clear',
        note: 'Accurate per-pound WDF weighing & crisp folded packaging',
      },
      {
        id: 'tagging-printers',
        label: 'Order Tagging & Receipt Printers',
        query: 'thermal receipt printer dry cleaning laundry tagging gun',
        note: 'Zero mixed-order claims on drop-off & pickup routes',
      },
    ],
  },
  {
    id: 'coin-cashless',
    name: 'Coin, Cash & Store Security',
    shortLabel: 'Coin & Security',
    tagline: 'Cash Control · Audit Accuracy · 24/7 Surveillance',
    description:
      'Count quarters accurately, stop counterfeit bills, and monitor unattended hours from your phone.',
    defaultQuery: 'heavy duty commercial coin counter sorter machine quarters',
    subcategories: [
      {
        id: 'coin-counters',
        label: 'Coin Counters & Sorters',
        query: 'heavy duty commercial coin counter sorter machine quarters',
        note: 'High-speed quarter counting & audit scales',
      },
      {
        id: 'bill-counters',
        label: 'Bill Counters & Detectors',
        query: 'commercial money bill counter machine UV MG counterfeit detector',
        note: 'Fast cash-box reconciliation with counterfeit screening',
      },
      {
        id: 'security-cameras',
        label: 'PoE Camera & NVR Systems',
        query: 'Reolink Lorex 4K PoE security camera system 8 channel NVR commercial',
        note: 'Commercial multi-angle coverage for unattended stores',
      },
      {
        id: 'signage-safety',
        label: 'Laundromat Signage & Mats',
        query: 'laundromat rules sign heavy duty commercial anti fatigue floor mat',
        note: 'Clear customer signage, wet-floor cones & entry mats',
      },
    ],
  },
  {
    id: 'storefront-care',
    name: 'Storefront, Folding & Cleanliness',
    shortLabel: 'Storefront',
    tagline: '4.8-Star Reviews Start With Clean, Bright Floors',
    description:
      'Upgrade the exact customer-facing details that separate 4.8-star neighborhood leaders from tired zombie mats.',
    defaultQuery: 'commercial stainless steel folding table laundromat seating',
    subcategories: [
      {
        id: 'folding-tables',
        label: 'Commercial Folding Tables',
        query: 'commercial stainless steel work table folding laundromat',
        note: 'NSF stainless tables & heavy-duty folding stations',
      },
      {
        id: 'led-lighting',
        label: 'Bright Commercial LED Lighting',
        query: 'commercial LED shop light 5000K daylight 4ft linkable pack',
        note: 'Eliminate dark corners and boost evening customer comfort',
      },
      {
        id: 'floor-cleaning',
        label: 'Commercial Floor & Mop Care',
        query: 'commercial mop bucket wringer microfiber floor scrubber Rubbermaid',
        note: 'Daily floor upkeep without streaking or slip hazards',
      },
      {
        id: 'air-odor',
        label: 'Air Care & Commercial Trash',
        query: 'commercial heavy duty trash can 44 gallon odor neutralizer purifier',
        note: 'Fresh-smelling interiors and high-capacity lint bins',
      },
    ],
  },
  {
    id: 'heavy-iron',
    name: 'Heavy Iron, ATMs & Capital Desk',
    shortLabel: 'Equipment & Desk',
    tagline: 'Turnkey Retools · Distributor Quotes · SBA 7(a) · Templates',
    description:
      'High-ticket commercial washer/dryer packages, free ATM placement, SBA acquisition financing, and lender-ready playbooks.',
    defaultQuery: 'commercial washing machine dryer laundromat equipment',
    subcategories: [],
    isPartnerDesk: true,
  },
] as const;

export const SUPERSTORE_OPERATOR_KITS: readonly SuperstoreOperatorKit[] = [
  {
    id: 'day-one-owner',
    name: 'Day-1 Store Owner Essentials Kit',
    audience: 'New Acquisitions & Takeovers',
    summary:
      'Everything you need on closing week: accurate quarter/bill counting, burst-proof spare hoses, a True-RMS clamp meter, and clean store signage.',
    estimatedSavingsNote: 'One-click Amazon cart checkout · Qualifies for 90-day cart hold',
    items: [
      {
        slotLabel: 'Commercial Coin Counter',
        query: 'commercial coin counter sorter machine quarters',
        recommendedQty: 1,
        whyItMatters: 'Audit coin boxes weekly without hand-rolling errors.',
      },
      {
        slotLabel: 'Bill Counter w/ Counterfeit Detection',
        query: 'commercial money bill counter UV MG counterfeit detector',
        recommendedQty: 1,
        whyItMatters: 'Verify changer cassettes and catch fake $20s fast.',
      },
      {
        slotLabel: 'True-RMS Clamp Multimeter',
        query: 'Klein Tools digital clamp multimeter True RMS',
        recommendedQty: 1,
        whyItMatters: 'Diagnose 90% of voltage, switch, and heater faults.',
      },
      {
        slotLabel: 'Braided Stainless Washer Fill Hoses',
        query: 'braided stainless steel washing machine fill hose heavy duty',
        recommendedQty: 2,
        whyItMatters: 'Replace aging rubber supply hoses before a flood.',
      },
    ],
  },
  {
    id: 'emergency-tech',
    name: 'Zero-Downtime Breakdown Tech Kit',
    audience: 'Owner-Operators & Route Techs',
    summary:
      'Keep the 4 most common weekend failure parts and tools in your trunk or utility room so machines never sit down on Saturday.',
    estimatedSavingsNote: 'Saves $175–$350 on the very first avoided service call',
    items: [
      {
        slotLabel: 'Commercial Dryer Drive Belt',
        query: 'Speed Queen Alliance commercial dryer drive belt replacement',
        recommendedQty: 2,
        whyItMatters: 'Top weekend failure item on high-turn tumble dryers.',
      },
      {
        slotLabel: 'Dryer Thermal Fuse & Thermostat Kit',
        query: 'commercial dryer thermal fuse high limit thermostat kit',
        recommendedQty: 1,
        whyItMatters: 'Fixes sudden no-heat faults in under 15 minutes.',
      },
      {
        slotLabel: 'Hollow-Shaft Nut Driver Set',
        query: 'Klein Tools hollow shaft nut driver set magnetic',
        recommendedQty: 1,
        whyItMatters: 'Fast panel access on Speed Queen, Dexter & Huebsch cabinets.',
      },
      {
        slotLabel: 'Stainless Hose Clamp Assortment',
        query: 'stainless steel worm gear hose clamp assortment heavy duty',
        recommendedQty: 1,
        whyItMatters: 'Immediate drain-hose & pump leak recovery.',
      },
    ],
  },
  {
    id: 'wdf-launch',
    name: 'Wash-Dry-Fold (WDF) Profit Launch Kit',
    audience: 'Adding $3k–$12k/mo Drop-Off Revenue',
    summary:
      'Launch high-margin Wash-Dry-Fold service with accurate weighing, commercial rolling carts, clear garment packaging, and receipt tagging.',
    estimatedSavingsNote: 'Pays for itself in the first 250 lbs of drop-off laundry',
    items: [
      {
        slotLabel: 'Digital Commercial WDF Scale',
        query: 'digital shipping receiving scale 400 lb stainless platform',
        recommendedQty: 1,
        whyItMatters: 'Eliminate guesswork on per-pound customer billing.',
      },
      {
        slotLabel: 'Commercial Rolling Wire Laundry Cart',
        query: 'commercial rolling wire laundry cart laundromat steel',
        recommendedQty: 2,
        whyItMatters: 'Move sorted customer orders smoothly between folding stations.',
      },
      {
        slotLabel: 'Clear Poly Garment & Folded Bags',
        query: 'heavy duty clear plastic laundry bags commercial bulk',
        recommendedQty: 1,
        whyItMatters: 'Crisp, clean presentation that drives repeat weekly clients.',
      },
      {
        slotLabel: 'Thermal Order Receipt Printer',
        query: 'thermal receipt printer 80mm USB POS',
        recommendedQty: 1,
        whyItMatters: 'Attach itemized bag tickets to eliminate lost-garment claims.',
      },
    ],
  },
] as const;

export const SUPERSTORE_PARTNER_OFFERS: readonly SuperstorePartnerOffer[] = [
  {
    id: 'aadvantage-commercial',
    category: 'Commercial Equipment & OEM Parts',
    title: 'AAdvantage Commercial Laundry Distributor Desk',
    summary:
      'Request factory-direct commercial quotes on Dexter, Continental Girbau, and turnkey store retool packages—plus hard-to-find OEM control boards and inverters.',
    highlightMetric: 'Dexter · Continental · Turnkey Retools',
    ctaLabel: 'Request Distributor Quote',
    href: AADVANTAGE_DISTRIBUTOR_URL,
    external: true,
  },
  {
    id: 'funding-sba-equipment',
    category: 'Capital & Equipment Financing',
    title: 'SBA 7(a), Equipment Loans & Turnkey ATM Placement',
    summary:
      'Compare SBA acquisition financing (10-yr business / 25-yr real estate), manufacturer-backed retool loans, working capital, and zero-cost 50/50 revenue-share ATM bundles.',
    highlightMetric: '1.25x DSCR Verified · $50k–$5M+',
    ctaLabel: 'Explore Funding & ATM Hub',
    href: '/funding',
    external: false,
  },
  {
    id: 'templates-excel-vault',
    category: 'Lender-Ready Digital Arsenal',
    title: 'Operator PDF Workbooks & 13-Workbook Excel Vault',
    summary:
      'Download fillable SBA Business Plan Masters ($49), Startup Budget & Equipment Worksheets ($39), or the complete 2,738-formula Excel Financial Vault ($199).',
    highlightMetric: 'Instant Download · 30-Day Guarantee',
    ctaLabel: 'Browse Templates & Vault',
    href: '/templates',
    external: false,
  },
] as const;

export const SUPERSTORE_QUICK_SEARCHES: readonly string[] = [
  'Speed Queen dryer belt',
  'Dexter drain valve',
  'Klein clamp multimeter',
  'Tide vend laundry boxes',
  'Commercial coin counter',
  'Rolling wire laundry cart',
  'Braided stainless washer hose',
  'Commercial dryer vent brush',
] as const;

export function getSuperstoreDepartmentById(
  id: string
): SuperstoreDepartment | undefined {
  return SUPERSTORE_DEPARTMENTS.find((d) => d.id === id);
}

export function getSuperstoreKitById(
  id: string
): SuperstoreOperatorKit | undefined {
  return SUPERSTORE_OPERATOR_KITS.find((k) => k.id === id);
}

export interface CartAsinItem {
  asin: string;
  quantity: number;
}

/**
 * Builds Amazon's official multi-item Associates Add-to-Cart URL.
 * Sending shoppers via `gp/aws/cart/add.html` loads all selected ASINs into
 * their Amazon cart in a single click and triggers Amazon's 90-day cart window.
 */
export function buildAmazonMultiItemCartUrl(
  items: readonly CartAsinItem[],
  partnerTag = AMAZON_ASSOCIATES_TAG,
  marketplace = 'www.amazon.com'
): string | null {
  const validItems = items
    .map((item) => ({
      asin: item.asin.trim().toUpperCase(),
      quantity: Math.max(1, Math.min(99, Math.round(item.quantity))),
    }))
    .filter((item) => /^[A-Z0-9]{10}$/.test(item.asin))
    .slice(0, 25);

  if (validItems.length === 0) return null;

  const params = new URLSearchParams();
  params.set('AssociateTag', partnerTag.trim() || AMAZON_ASSOCIATES_TAG);
  validItems.forEach((item, index) => {
    const idx = index + 1;
    params.set(`ASIN.${idx}`, item.asin);
    params.set(`Quantity.${idx}`, String(item.quantity));
  });

  const host = marketplace.trim().toLowerCase() === 'www.amazon.com'
    ? 'www.amazon.com'
    : 'www.amazon.com';

  return `https://${host}/gp/aws/cart/add.html?${params.toString()}`;
}

export function getDepartmentFallbackUrl(department: SuperstoreDepartment): string {
  return buildAmazonPartsSearchUrl(department.defaultQuery);
}
