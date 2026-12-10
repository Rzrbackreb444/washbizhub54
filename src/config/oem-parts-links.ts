/**
 * Commercial Laundry OEM Parts, Commercial Distributor & Amazon Associates Parts/Tools Lookup Directory.
 *
 * Powers actionable, clickable parts-ordering workflows in Service Guy AI (/error-codes):
 *  - Commercial Equipment & OEM Parts Distributor referral link (AAdvantage Laundry Systems)
 *  - Direct Manufacturer OEM Parts Catalogs & Distributor Locators (10+ commercial brands)
 *  - Amazon Associates (tag: nicholaskreme-20) search links for universal belts, multimeters,
 *    inlet/drain hoses, thermal fuses, door switches, and commercial repair tools
 *  - Cross-reference / OEM interchange guidance across commercial laundry platforms
 */

export const AADVANTAGE_DISTRIBUTOR_URL =
  'https://go.laundry.equipment/laundromat-fb-group-aadvantage-laundry';

export const AMAZON_ASSOCIATES_TAG = 'nicholaskreme-20';

export interface OemBrandResource {
  brandLabel: string;
  partsPortalUrl: string;
  distributorLocatorUrl: string;
  platformFamily: string;
  interchangeBrands: readonly string[];
}

const OEM_BRAND_RESOURCES: Record<string, OemBrandResource> = {
  speed_queen: {
    brandLabel: 'Speed Queen / Alliance OEM',
    partsPortalUrl: 'https://parts.alliancelaundry.com/',
    distributorLocatorUrl: 'https://speedqueencommercial.com/en-us/find-a-distributor/',
    platformFamily: 'Alliance Laundry Systems (ALS)',
    interchangeBrands: ['Huebsch', 'UniMac', 'IPSO', 'Primus', 'Cissell'],
  },
  huebsch: {
    brandLabel: 'Huebsch / Alliance OEM',
    partsPortalUrl: 'https://parts.alliancelaundry.com/',
    distributorLocatorUrl: 'https://huebsch.com/find-a-distributor/',
    platformFamily: 'Alliance Laundry Systems (ALS)',
    interchangeBrands: ['Speed Queen', 'UniMac', 'IPSO', 'Primus'],
  },
  unimac: {
    brandLabel: 'UniMac / Alliance OEM',
    partsPortalUrl: 'https://parts.alliancelaundry.com/',
    distributorLocatorUrl: 'https://unimac.com/find-a-distributor/',
    platformFamily: 'Alliance Laundry Systems (ALS)',
    interchangeBrands: ['Speed Queen', 'Huebsch', 'IPSO'],
  },
  alliance: {
    brandLabel: 'Alliance Laundry Systems OEM',
    partsPortalUrl: 'https://parts.alliancelaundry.com/',
    distributorLocatorUrl: 'https://alliancelaundry.com/contact-us/',
    platformFamily: 'Alliance Laundry Systems (ALS)',
    interchangeBrands: ['Speed Queen', 'Huebsch', 'UniMac', 'IPSO', 'Primus'],
  },
  dexter: {
    brandLabel: 'Dexter Laundry OEM',
    partsPortalUrl: 'https://www.dexter.com/support/parts/',
    distributorLocatorUrl: 'https://www.dexter.com/find-a-distributor/',
    platformFamily: 'Dexter C-Series / T-Series',
    interchangeBrands: ['Dexter T-Series', 'Dexter C-Series', 'Dexter Express'],
  },
  continental_girbau: {
    brandLabel: 'Continental Girbau OEM',
    partsPortalUrl: 'https://www.cgilaundry.com/service-parts/',
    distributorLocatorUrl: 'https://www.cgilaundry.com/distributor-locator/',
    platformFamily: 'Girbau E-Series / Pro-Series',
    interchangeBrands: ['Continental Girbau', 'Girbau North America'],
  },
  wascomat: {
    brandLabel: 'Wascomat / Laundrylux OEM',
    partsPortalUrl: 'https://www.laundrylux.com/parts/',
    distributorLocatorUrl: 'https://www.laundrylux.com/find-a-distributor/',
    platformFamily: 'Laundrylux / Electrolux Professional',
    interchangeBrands: ['Electrolux Professional', 'Wascomat Crossover', 'Encore'],
  },
  electrolux: {
    brandLabel: 'Electrolux Professional OEM',
    partsPortalUrl: 'https://www.electroluxprofessional.com/us/services/spare-parts/',
    distributorLocatorUrl: 'https://www.electroluxprofessional.com/us/find-a-dealer/',
    platformFamily: 'Electrolux Professional / Laundrylux',
    interchangeBrands: ['Wascomat', 'Electrolux W-Series / T-Series'],
  },
  maytag: {
    brandLabel: 'Maytag Commercial OEM',
    partsPortalUrl: 'https://www.maytagcommerciallaundry.com/parts-and-service/',
    distributorLocatorUrl: 'https://www.maytagcommerciallaundry.com/find-a-distributor/',
    platformFamily: 'Whirlpool Commercial Laundry',
    interchangeBrands: ['Whirlpool Commercial', 'ADC (Dryers)'],
  },
  lg: {
    brandLabel: 'LG Commercial Laundry OEM',
    partsPortalUrl: 'https://www.lg.com/us/business/commercial-laundry/support',
    distributorLocatorUrl: 'https://www.lg.com/us/business/commercial-laundry',
    platformFamily: 'LG Giant-C / Titan-C',
    interchangeBrands: ['LG Commercial'],
  },
  adc: {
    brandLabel: 'American Dryer Corp (ADC) OEM',
    partsPortalUrl: 'https://www.amdry.com/parts/',
    distributorLocatorUrl: 'https://www.amdry.com/find-a-distributor/',
    platformFamily: 'ADC / Whirlpool Commercial Dryers',
    interchangeBrands: ['Maytag Commercial Dryers', 'ADC AD-Series'],
  },
};

const DEFAULT_OEM_RESOURCE: OemBrandResource = {
  brandLabel: 'OEM Commercial Parts Directory',
  partsPortalUrl: 'https://parts.alliancelaundry.com/',
  distributorLocatorUrl: AADVANTAGE_DISTRIBUTOR_URL,
  platformFamily: 'Commercial Coin / Card Laundry OEM',
  interchangeBrands: ['Alliance / Speed Queen', 'Dexter', 'Continental Girbau'],
};

export function resolveOemPartsResource(brandKeyOrName?: string | null): OemBrandResource {
  if (!brandKeyOrName) return DEFAULT_OEM_RESOURCE;
  const lower = brandKeyOrName.toLowerCase();
  if (OEM_BRAND_RESOURCES[lower]) return OEM_BRAND_RESOURCES[lower];
  if (lower.includes('speed queen')) return OEM_BRAND_RESOURCES.speed_queen;
  if (lower.includes('dexter')) return OEM_BRAND_RESOURCES.dexter;
  if (lower.includes('girbau') || lower.includes('continental')) {
    return OEM_BRAND_RESOURCES.continental_girbau;
  }
  if (lower.includes('huebsch')) return OEM_BRAND_RESOURCES.huebsch;
  if (lower.includes('unimac')) return OEM_BRAND_RESOURCES.unimac;
  if (lower.includes('wascomat')) return OEM_BRAND_RESOURCES.wascomat;
  if (lower.includes('electrolux')) return OEM_BRAND_RESOURCES.electrolux;
  if (lower.includes('maytag')) return OEM_BRAND_RESOURCES.maytag;
  if (lower.includes('lg')) return OEM_BRAND_RESOURCES.lg;
  if (lower.includes('adc') || lower.includes('american dryer')) return OEM_BRAND_RESOURCES.adc;
  if (lower.includes('alliance') || lower.includes('ipso') || lower.includes('primus')) {
    return OEM_BRAND_RESOURCES.alliance;
  }
  return DEFAULT_OEM_RESOURCE;
}

/**
 * Builds an Amazon Associates search URL tagged with nicholaskreme-20 for universal
 * belts, multimeters, commercial hoses, thermal fuses, switches, and repair tools.
 */
export function buildAmazonPartsSearchUrl(query: string): string {
  const cleaned = query.trim().replace(/\s+/g, ' ');
  const safeQuery = cleaned.length > 0 ? cleaned : 'commercial laundromat repair parts';
  return `https://www.amazon.com/s?k=${encodeURIComponent(safeQuery)}&tag=${AMAZON_ASSOCIATES_TAG}`;
}

export interface ActionablePartLinks {
  brandLabel: string;
  distributorOrderUrl: string;
  oemCatalogUrl: string;
  amazonSearchUrl: string;
  isUniversalWearPart: boolean;
  amazonLabel: string;
}

const UNIVERSAL_WEAR_OR_TOOL_REGEX =
  /belt|hose|fuse|thermostat|thermistor|switch|multimeter|igniter|ignitor|valve|clamp|seal|gasket|bearing|relay|filter|roller|pulley|sensor|solenoid|coil|capacitor|boot|latch|strike/i;

export function getPartOrderLinks(params: {
  brand?: string | null;
  partName: string;
  partNumber?: string | null;
  machineType?: string | null;
}): ActionablePartLinks {
  const resource = resolveOemPartsResource(params.brand);
  const isUniversalWearPart = UNIVERSAL_WEAR_OR_TOOL_REGEX.test(params.partName);
  const searchTokens = [
    params.brand && params.brand !== 'ALL' ? params.brand : 'commercial laundry',
    params.partNumber && params.partNumber.trim().length >= 3 ? params.partNumber.trim() : null,
    params.partName.trim(),
  ].filter(Boolean);

  return {
    brandLabel: resource.brandLabel,
    distributorOrderUrl: AADVANTAGE_DISTRIBUTOR_URL,
    oemCatalogUrl: resource.partsPortalUrl,
    amazonSearchUrl: buildAmazonPartsSearchUrl(searchTokens.join(' ')),
    isUniversalWearPart,
    amazonLabel: isUniversalWearPart ? 'Amazon Parts / Tools' : 'Search Amazon',
  };
}

export interface PartCrossReferenceInfo {
  platformFamily: string;
  interchangeBrands: readonly string[];
  crossReferenceTip: string;
  aftermarketAlternative: string;
  recommendedTools: readonly { label: string; url: string }[];
}

export const FIELD_TECH_AMAZON_TOOLKIT: readonly { label: string; query: string; url: string }[] = [
  {
    label: 'True-RMS Digital Multimeter',
    query: 'Fluke Klein true RMS digital multimeter clamp meter HVAC appliance',
    url: buildAmazonPartsSearchUrl('Klein Tools digital multimeter clamp meter appliance'),
  },
  {
    label: 'Heavy-Duty Commercial Washer Inlet Hoses',
    query: 'braided stainless steel commercial washing machine fill hose burst proof',
    url: buildAmazonPartsSearchUrl('braided stainless steel commercial washer fill hose'),
  },
  {
    label: 'Commercial Dryer Belts & Idler Pulleys',
    query: 'commercial laundry dryer drive belt replacement',
    url: buildAmazonPartsSearchUrl('commercial laundry dryer drive belt replacement'),
  },
  {
    label: 'High-Limit Thermal Fuse & Thermostat Kit',
    query: 'commercial dryer thermal fuse high limit thermostat kit',
    url: buildAmazonPartsSearchUrl('commercial dryer thermal fuse high limit thermostat'),
  },
  {
    label: 'Stainless Hose Clamps & Nut Driver Set',
    query: 'hollow shaft nut driver set stainless steel worm gear hose clamps',
    url: buildAmazonPartsSearchUrl('hollow shaft nut driver set stainless steel hose clamps'),
  },
];

export function getPartCrossReference(params: {
  brand?: string | null;
  partName: string;
  partNumber?: string | null;
}): PartCrossReferenceInfo {
  const resource = resolveOemPartsResource(params.brand);
  const lowerPart = params.partName.toLowerCase();
  const partNumNote = params.partNumber ? `Part #${params.partNumber}` : params.partName;

  let crossReferenceTip = `Verify serial plate prefix before ordering ${partNumNote}. ${resource.platformFamily} assemblies frequently share mounting hardware across ${resource.interchangeBrands.join(', ')}.`;
  let aftermarketAlternative =
    'For safety-critical gas valves, main control boards, and VFD inverters, stay OEM via authorized distributor. Universal hoses, drive belts, thermal fuses, and microswitches can be cross-referenced by voltage/rating.';

  if (lowerPart.includes('drain') || lowerPart.includes('valve')) {
    crossReferenceTip = `${partNumNote} — Check coil voltage (24V vs. 120V vs. 208-240V) and normally-open (NO) vs. normally-closed (NC) spec. Commercial dump valves (e.g., Elbi / Parker / OEM) interchange when port diameter and voltage match.`;
    aftermarketAlternative =
      'Rebuild diaphragm/seal kits ($18–$35) often restore a weeping dump valve without replacing the full brass/polymer body.';
  } else if (lowerPart.includes('door') || lowerPart.includes('lock') || lowerPart.includes('latch') || lowerPart.includes('switch')) {
    crossReferenceTip = `${partNumNote} — Inspect the microswitch stack and strike alignment before swapping the full lock assembly. Alliance Quantum / Speed Queen / Huebsch share common F-prefix door lock solenoids.`;
    aftermarketAlternative =
      'Omron / Cherry commercial 15A–21A snap-action microswitches can be sourced individually when only the door-closed switch fails continuity.';
  } else if (lowerPart.includes('belt') || lowerPart.includes('pulley') || lowerPart.includes('bearing') || lowerPart.includes('seal')) {
    crossReferenceTip = `${partNumNote} — Measure belt length/rib profile (4L/5L/Poly-V) or bearing race numbers stamped on the steel housing (e.g., SKF/Timken 6306–6310 series).`;
    aftermarketAlternative =
      'Industrial Kevlar/aramid V-belts and name-brand SKF/Timken double-lip Viton shaft seals outperform generic replacement kits in 200G extract washers.';
  } else if (lowerPart.includes('ignit') || lowerPart.includes('thermostat') || lowerPart.includes('limit') || lowerPart.includes('fuse') || lowerPart.includes('heat') || lowerPart.includes('flame')) {
    crossReferenceTip = `${partNumNote} — Match cut-out temperature (°F), reset type (auto vs. manual), and ignition voltage (24VAC hot-surface vs. spark DSI). Always verify duct static pressure before replacing a tripped high-limit.`;
    aftermarketAlternative =
      'Universal ceramic hot-surface igniters and UL-listed commercial high-limit thermostats interchange cleanly when temp rating and mounting flange match.';
  } else if (lowerPart.includes('board') || lowerPart.includes('inverter') || lowerPart.includes('drive') || lowerPart.includes('motor')) {
    crossReferenceTip = `${partNumNote} — Match exact firmware revision, input voltage (1-phase vs. 3-phase 208–240V), and harness pinout from the machine serial plate.`;
    aftermarketAlternative =
      'Compare OEM replacement via AAdvantage Commercial Parts against certified board-repair exchange services for legacy out-of-production controls.';
  }

  const recommendedTools = [
    FIELD_TECH_AMAZON_TOOLKIT[0],
    lowerPart.includes('hose') || lowerPart.includes('drain') || lowerPart.includes('fill')
      ? FIELD_TECH_AMAZON_TOOLKIT[1]
      : lowerPart.includes('belt') || lowerPart.includes('drum')
        ? FIELD_TECH_AMAZON_TOOLKIT[2]
        : lowerPart.includes('heat') || lowerPart.includes('fuse') || lowerPart.includes('limit')
          ? FIELD_TECH_AMAZON_TOOLKIT[3]
          : FIELD_TECH_AMAZON_TOOLKIT[4],
  ];

  return {
    platformFamily: resource.platformFamily,
    interchangeBrands: resource.interchangeBrands,
    crossReferenceTip,
    aftermarketAlternative,
    recommendedTools,
  };
}
