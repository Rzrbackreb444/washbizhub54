/**
 * Listing Billboard Example Templates for the WashBizHub Laundromat Marketplace.
 *
 * Replaces fabricated sample stores with an unmistakable interactive "List Your Laundromat Here"
 * Billboard showcase showing sellers and buyers exactly how Asking Price, NDA-Protected Location,
 * Facility Photos, Walkthrough Video, and 1-Click Deal Analyzer integration work.
 *
 * NEVER import this file in server.ts (keep client asset imports strictly browser-side).
 * CRITICAL PRODUCT RULE: Zero CLEANBI™ grades or scores appear on Marketplace listings.
 */

import imgModernFlagship from '../assets/images/marketplace_modern_flagship_1796099168784.webp';
import imgRealEstatePlaza from '../assets/images/marketplace_real_estate_plaza_1796099169313.webp';
import imgWdfCommercial from '../assets/images/marketplace_wdf_commercial_1796099170231.webp';
import imgCardSystemInterior from '../assets/images/marketplace_card_system_interior_1796099172155.webp';
import imgSuburbanAnchor from '../assets/images/marketplace_suburban_anchor_1796099173413.webp';
import type { MarketplaceListing } from '../engines/marketplace-matching';

export const BILLBOARD_EXAMPLE_ID_PREFIX = 'wbh-example-billboard';

export function isBillboardExampleListing(listingId: string | null | undefined): boolean {
  return typeof listingId === 'string' && listingId.startsWith(BILLBOARD_EXAMPLE_ID_PREFIX);
}

export interface BillboardPhotoExample {
  src: string;
  slotLabel: string;
  caption: string;
}

export interface BillboardExampleTemplate {
  key: 'turnkey_card' | 'with_real_estate' | 'wdf_commercial';
  tabLabel: string;
  slotTag: string;
  pricePrompt: string;
  locationPrompt: string;
  mediaPrompt: string;
  photoExamples: BillboardPhotoExample[];
  listing: MarketplaceListing;
}

export const BILLBOARD_EXAMPLE_TEMPLATES: readonly BillboardExampleTemplate[] = [
  {
    key: 'turnkey_card',
    tabLabel: 'Turnkey Card Store',
    slotTag: 'Example Format · Leased High-Spin Store',
    pricePrompt: 'Your Asking Price & Cash Flow Here',
    locationPrompt: 'Your City, State & Corridor Here',
    mediaPrompt: 'Your Floor Photos & Walkthrough Video Here',
    photoExamples: [
      {
        src: imgModernFlagship,
        slotLabel: 'Photo 1 · Main Washer Floor',
        caption: 'Wide shot showing high-spin stainless machines, flooring, and lighting.',
      },
      {
        src: imgCardSystemInterior,
        slotLabel: 'Photo 2 · Payment Kiosk & Lounge',
        caption: 'Showcase card/app kiosks, folding stations, or automated entry.',
      },
      {
        src: imgSuburbanAnchor,
        slotLabel: 'Photo 3 · Dryer Bank & Front Glass',
        caption: 'Highlight dryer capacity, aisle width, and storefront visibility.',
      },
      {
        src: imgRealEstatePlaza,
        slotLabel: 'Photo 4 · Exterior & Parking',
        caption: 'Front-door parking spaces and signage (street numbers redacted pre-NDA).',
      },
    ],
    listing: {
      id: 'wbh-example-billboard-turnkey',
      codeName: 'Example Store · Your Laundromat Title Here',
      headline: 'Your Headline Here — e.g. High-Spin Cashless Flagship with 12-Year Lease',
      city: 'Your City',
      state: 'ST',
      metroArea: 'Your Metro Area (Exact Street NDA-Protected)',
      corridorType: 'urban_high_density',
      archetype: 'modernized_high_spin',
      status: 'published',
      featured: true,
      ndaRequired: true,
      askingPrice: 685_000,
      annualGross: 468_000,
      annualSde: 174_000,
      monthlyRent: 5_850,
      leaseYearsRemaining: 12,
      realEstateIncluded: false,
      estimatedRealEstateValue: 0,
      sbaEligible: true,
      sellerFinancingAvailable: true,
      washerCount: 32,
      dryerCount: 28,
      sqFt: 3_400,
      avgEquipmentAgeYears: 3,
      equipmentBrands: ['Your Brand Mix', 'e.g. Dexter / Speed Queen'],
      paymentSystem: 'Card + App',
      wdfMonthlyRevenue: 4_500,
      attendedMode: 'Unattended / Remote',
      hoursWeeklyOwner: 8,
      highlights: [
        'Example Highlight 1: Transferable lease length & renewal options (e.g. 12 yrs)',
        'Example Highlight 2: Rent-to-revenue ratio & NNN terms (e.g. 15.0% occupancy)',
        'Example Highlight 3: Payment telemetry & equipment age (e.g. Card + App, 3 yrs old)',
        'Example Highlight 4: SBA 7(a) bankability or seller carry availability',
      ],
      summary:
        'This is an example listing billboard showing buyers and sellers how a WashBizHub confidential listing is presented: verified revenue & SDE benchmarks upfront, floor photography & video tour tabs, and exact street address + water bills locked inside the 24-month Mutual NDA vault.',
      images: [
        imgModernFlagship,
        imgCardSystemInterior,
        imgSuburbanAnchor,
        imgRealEstatePlaza,
      ],
      videoUrl: null,
      videoDurationLabel: 'Example 2:30 Tour',
      walkthroughChapters: [
        {
          id: 'ex-turnkey-1',
          timestampLabel: '0:00',
          durationSec: 45,
          title: 'Your Walkthrough Chapter 1: Main Washer Bank',
          caption: 'Example: Walk buyers down your primary aisle showing machine capacity mix, stainless drums, and clean epoxy floors.',
          photoIndex: 0,
          metricsCallout: 'Your Fleet Count · e.g. 32 Washers',
        },
        {
          id: 'ex-turnkey-2',
          timestampLabel: '0:45',
          durationSec: 50,
          title: 'Your Walkthrough Chapter 2: Kiosk, Folding & Dryers',
          caption: 'Example: Show your card/coin changers, dryer bank, bulkheads, and security camera setup.',
          photoIndex: 1,
          metricsCallout: 'Your Pay System · e.g. Card + App',
        },
        {
          id: 'ex-turnkey-3',
          timestampLabel: '1:35',
          durationSec: 55,
          title: 'Your Walkthrough Chapter 3: Parking & Mechanical Room',
          caption: 'Example: Highlight boiler/tankless heaters, dedicated parking lot, and curb appeal (keep exact address hidden pre-NDA).',
          photoIndex: 3,
          metricsCallout: 'Your Sq Ft & Rent · e.g. 3,400 sq ft',
        },
      ],
      publicAddress: null,
      confidentialVault: {
        exactStreetAddress: '[Example Confidential Address — Revealed Only After Buyer Signs NDA]',
        plazaOrParcelName: '[Your Shopping Center / Parcel Name Here]',
        verifiedPnlSummary:
          'Example P&L Slot: Trailing 12-month POS deposits ($468,000 gross) reconciled with Schedule C tax returns and $174,000 recast SDE.',
        monthlyUtilitiesBreakdown:
          'Example Utility Slot: Water/Sewer + Gas + Electric breakdown (e.g. 15.8% combined utility ratio).',
        waterAuditNotes:
          'Example Water Audit Slot: 12–24 months of municipal water bills verifying turns per day.',
        leaseAbstract:
          'Example Lease Slot: Base rent + NNN ($5,850/mo), annual escalations, remaining years, and assignment terms.',
        equipmentSerialSummary:
          'Example Equipment Manifest: Washer & dryer model counts, installation year, and remaining factory warranty.',
        brokerContactName: 'WashBizHub Brokerage Desk',
        brokerDirectEmail: 'nick@washbizhub.com',
        brokerDirectPhone: 'Claim This Billboard Slot to List',
      },
      listedAtIso: '2026-12-01T00:00:00Z',
      source: 'curated_showcase',
    },
  },
  {
    key: 'with_real_estate',
    tabLabel: 'Store + Real Estate',
    slotTag: 'Example Format · Building & Land Included',
    pricePrompt: 'Your Business + Real Estate Asking Price Here',
    locationPrompt: 'Your Building, Parcel & Metro Here',
    mediaPrompt: 'Your Exterior, Lot & Interior Photos/Video Here',
    photoExamples: [
      {
        src: imgRealEstatePlaza,
        slotLabel: 'Photo 1 · Freestanding Building & Lot',
        caption: 'Lead with curb appeal, roof line, pylon sign, and dedicated parking stalls.',
      },
      {
        src: imgModernFlagship,
        slotLabel: 'Photo 2 · Interior Machine Floor',
        caption: 'Clean equipment aisles showing washer/dryer capacity and buildout quality.',
      },
      {
        src: imgWdfCommercial,
        slotLabel: 'Photo 3 · WDF & Utility Capacity',
        caption: 'Dedicated wash-dry-fold or mechanical space supporting 25-yr SBA financing.',
      },
      {
        src: imgCardSystemInterior,
        slotLabel: 'Photo 4 · Customer Entrance & Kiosk',
        caption: 'Updated storefront interior demonstrating zero deferred maintenance.',
      },
    ],
    listing: {
      id: 'wbh-example-billboard-realestate',
      codeName: 'Example Store + Real Estate · Your Property Here',
      headline: 'Your Headline Here — e.g. Freestanding Laundromat + Corner Lot ($0 Rent)',
      city: 'Your City',
      state: 'ST',
      metroArea: 'Your Metro Area (Parcel Protected by NDA)',
      corridorType: 'freestanding_pad',
      archetype: 'real_estate_included',
      status: 'published',
      featured: true,
      ndaRequired: true,
      askingPrice: 1_450_000,
      annualGross: 445_000,
      annualSde: 215_000,
      monthlyRent: 0,
      leaseYearsRemaining: 0,
      realEstateIncluded: true,
      estimatedRealEstateValue: 850_000,
      sbaEligible: true,
      sellerFinancingAvailable: false,
      washerCount: 30,
      dryerCount: 28,
      sqFt: 3_200,
      avgEquipmentAgeYears: 4,
      equipmentBrands: ['Your Equipment Fleet', 'e.g. Speed Queen / Huebsch'],
      paymentSystem: 'Hybrid Coin/Card',
      wdfMonthlyRevenue: 5_200,
      attendedMode: 'Semi-Attended',
      hoursWeeklyOwner: 10,
      highlights: [
        'Example Highlight 1: Fee-simple commercial building & parking parcel included ($850k est. RE)',
        'Example Highlight 2: Eligible for 25-year blended SBA 7(a) / 504 financing with zero landlord',
        'Example Highlight 3: Dedicated parking lot & signalized arterial frontage',
        'Example Highlight 4: Cost-segregation & bonus depreciation tax upside for buyers',
      ],
      summary:
        'Example billboard layout for owners selling both the operating laundromat and the real estate. Shows buyers combined asking price, $0 third-party rent, appraised property allocation, and 25-year SBA underwriting.',
      images: [
        imgRealEstatePlaza,
        imgModernFlagship,
        imgWdfCommercial,
        imgCardSystemInterior,
      ],
      videoUrl: null,
      videoDurationLabel: 'Example 3:00 Property Tour',
      walkthroughChapters: [
        {
          id: 'ex-re-1',
          timestampLabel: '0:00',
          durationSec: 55,
          title: 'Your Walkthrough Chapter 1: Exterior Building & Parking',
          caption: 'Example: Pan across building facade, roof condition, HVAC units, and front-door parking stalls.',
          photoIndex: 0,
          metricsCallout: 'Your Lot & Sq Ft · e.g. 3,200 sq ft',
        },
        {
          id: 'ex-re-2',
          timestampLabel: '0:55',
          durationSec: 50,
          title: 'Your Walkthrough Chapter 2: Main Floor & Tankless Room',
          caption: 'Example: Highlight machine condition, hot water heaters, and clean drainage infrastructure.',
          photoIndex: 1,
          metricsCallout: 'Your Fleet · e.g. 58 Machines',
        },
        {
          id: 'ex-re-3',
          timestampLabel: '1:45',
          durationSec: 50,
          title: 'Your Walkthrough Chapter 3: WDF Counter & Rear Access',
          caption: 'Example: Show service counter, storage, and loading access supporting $215k example SDE.',
          photoIndex: 2,
          metricsCallout: '$0 Rent · 25-Yr SBA Ready',
        },
      ],
      publicAddress: null,
      confidentialVault: {
        exactStreetAddress: '[Example Parcel Address — Revealed Only After Buyer Signs NDA]',
        plazaOrParcelName: '[Your County Parcel ID & Building Description Here]',
        verifiedPnlSummary:
          'Example P&L Slot: Combined business + property financials ($445k gross, $215k SDE with $0 third-party rent).',
        monthlyUtilitiesBreakdown:
          'Example Utility + Tax Slot: Water, gas, electric, and annual property tax + hazard insurance schedule.',
        waterAuditNotes:
          'Example Water Audit Slot: 24-month municipal utility statements.',
        leaseAbstract:
          'Example Deed & Property Slot: Fee-simple warranty deed, roof/HVAC age, and recent environmental survey.',
        equipmentSerialSummary:
          'Example Fleet Manifest: Washer/dryer serial list + commercial boiler/water heater specs.',
        brokerContactName: 'WashBizHub Brokerage Desk',
        brokerDirectEmail: 'nick@washbizhub.com',
        brokerDirectPhone: 'Claim This Billboard Slot to List',
      },
      listedAtIso: '2026-12-01T00:00:00Z',
      source: 'curated_showcase',
    },
  },
  {
    key: 'wdf_commercial',
    tabLabel: 'WDF & Commercial Hub',
    slotTag: 'Example Format · Full-Attended WDF / Delivery',
    pricePrompt: 'Your Asking Price & WDF Revenue Here',
    locationPrompt: 'Your Retail Center & Delivery Territory Here',
    mediaPrompt: 'Your Production Tables, Vans & Floor Tour Here',
    photoExamples: [
      {
        src: imgWdfCommercial,
        slotLabel: 'Photo 1 · WDF Folding & Intake Bay',
        caption: 'Show production folding tables, weighing stations, and staff workflow.',
      },
      {
        src: imgSuburbanAnchor,
        slotLabel: 'Photo 2 · Self-Serve Customer Floor',
        caption: 'Highlight anchor foot traffic and wide self-serve aisles.',
      },
      {
        src: imgModernFlagship,
        slotLabel: 'Photo 3 · Heavy-Capacity Extraction Row',
        caption: 'Showcase 60–100 lb washers built for commercial hospitality & linen accounts.',
      },
      {
        src: imgRealEstatePlaza,
        slotLabel: 'Photo 4 · Storefront & Loading Access',
        caption: 'Show storefront visibility and convenient drop-off/van loading curb.',
      },
    ],
    listing: {
      id: 'wbh-example-billboard-wdf',
      codeName: 'Example WDF & Commercial Store · Your Brand Here',
      headline: 'Your Headline Here — e.g. Dual-Engine Self-Serve + $19.5k/mo Wash-Dry-Fold',
      city: 'Your City',
      state: 'ST',
      metroArea: 'Your Metro Area (B2B Accounts NDA-Protected)',
      corridorType: 'suburban_anchor',
      archetype: 'wdf_commercial',
      status: 'published',
      featured: true,
      ndaRequired: true,
      askingPrice: 895_000,
      annualGross: 660_000,
      annualSde: 228_000,
      monthlyRent: 7_100,
      leaseYearsRemaining: 11,
      realEstateIncluded: false,
      estimatedRealEstateValue: 0,
      sbaEligible: true,
      sellerFinancingAvailable: true,
      washerCount: 38,
      dryerCount: 36,
      sqFt: 4_200,
      avgEquipmentAgeYears: 4,
      equipmentBrands: ['Your Commercial Fleet', 'e.g. Continental / Dexter'],
      paymentSystem: 'Card + App',
      wdfMonthlyRevenue: 19_500,
      attendedMode: 'Full-Attended WDF',
      hoursWeeklyOwner: 14,
      highlights: [
        'Example Highlight 1: Recurring residential WDF + commercial linen contract mix',
        'Example Highlight 2: Dedicated folding & sorting suite with POS dispatch workflow',
        'Example Highlight 3: Optional delivery vehicles, trained attendants & SOP playbook',
        'Example Highlight 4: Low occupancy % in grocery-anchored shopping center',
      ],
      summary:
        'Example billboard layout for high-volume attended WDF and commercial laundry hubs. Highlights recurring drop-off & delivery revenue separately from self-serve turns while keeping client lists behind NDA.',
      images: [
        imgWdfCommercial,
        imgSuburbanAnchor,
        imgModernFlagship,
        imgRealEstatePlaza,
      ],
      videoUrl: null,
      videoDurationLabel: 'Example 2:45 Operations Tour',
      walkthroughChapters: [
        {
          id: 'ex-wdf-1',
          timestampLabel: '0:00',
          durationSec: 50,
          title: 'Your Walkthrough Chapter 1: WDF Production & POS',
          caption: 'Example: Walk buyers through drop-off check-in, scales, folding stations, and bagged pickup racks.',
          photoIndex: 0,
          metricsCallout: 'Your WDF Rev · e.g. $19.5k/mo',
        },
        {
          id: 'ex-wdf-2',
          timestampLabel: '0:50',
          durationSec: 50,
          title: 'Your Walkthrough Chapter 2: Retail Anchor Floor',
          caption: 'Example: Showcase customer seating, bright storefront glass, and high-turn dryers.',
          photoIndex: 1,
          metricsCallout: 'Your Space · e.g. 4,200 sq ft',
        },
        {
          id: 'ex-wdf-3',
          timestampLabel: '1:40',
          durationSec: 50,
          title: 'Your Walkthrough Chapter 3: 80–100 lb Commercial Row',
          caption: 'Example: Highlight heavy-capacity extractors serving hotels, salons, and vacation rentals.',
          photoIndex: 2,
          metricsCallout: 'Your Cash Flow · e.g. $228k SDE',
        },
      ],
      publicAddress: null,
      confidentialVault: {
        exactStreetAddress: '[Example Store Address — Revealed Only After Buyer Signs NDA]',
        plazaOrParcelName: '[Your Shopping Center & B2B Route Summary Here]',
        verifiedPnlSummary:
          'Example P&L Slot: Split revenue ledger ($426k self-serve + $234k WDF/commercial), attendant payroll schedule, and $228k SDE.',
        monthlyUtilitiesBreakdown:
          'Example Utility Slot: Water, gas, electric & van route operating costs.',
        waterAuditNotes:
          'Example Water Audit Slot: Municipal bills reconciled against combined self-serve + WDF poundage.',
        leaseAbstract:
          'Example Lease Slot: $7,100/mo Base + NNN, 11 years remaining transferable lease control.',
        equipmentSerialSummary:
          'Example Fleet & Assets: 74 washers/dryers, folding tables, scales, POS, and delivery vans.',
        brokerContactName: 'WashBizHub Brokerage Desk',
        brokerDirectEmail: 'nick@washbizhub.com',
        brokerDirectPhone: 'Claim This Billboard Slot to List',
      },
      listedAtIso: '2026-12-01T00:00:00Z',
      source: 'curated_showcase',
    },
  },
];

export const EXAMPLE_BILLBOARD_LISTING: MarketplaceListing =
  BILLBOARD_EXAMPLE_TEMPLATES[0].listing;

/**
 * Real verified community & seller-direct listings curated from the WashBizHub operator network.
 * Strict Zero-Fabrication Policy: Only facts and photos explicitly provided by the seller are
 * populated; undisclosed P&L or lease figures remain 0 so the UI displays "Verify w/ Seller".
 */
export const VERIFIED_COMMUNITY_LISTINGS: readonly MarketplaceListing[] = [
  {
    id: 'wbh-houston-77035-tran',
    codeName: 'Southwest Houston Laundromat (77035)',
    headline:
      '1,700 Sq Ft Owner-Operated Dexter & Huebsch Laundromat + Bonus Alteration Room — $80,000 OBO',
    city: 'Houston',
    state: 'TX',
    zipCode: '77035',
    metroArea: 'Houston, TX 77035',
    corridorType: 'neighborhood_corner',
    archetype: 'value_add_retool',
    status: 'published',
    featured: true,
    ndaRequired: false,
    askingPrice: 80_000,
    askingPriceNote: 'OBO',
    annualGross: 0,
    annualSde: 0,
    monthlyRent: 0,
    leaseYearsRemaining: 0,
    realEstateIncluded: false,
    estimatedRealEstateValue: 0,
    sbaEligible: false,
    sellerFinancingAvailable: false,
    washerCount: 22,
    dryerCount: 14,
    sqFt: 1_700,
    avgEquipmentAgeYears: 0,
    equipmentBrands: ['Dexter Laundry', 'Huebsch'],
    paymentSystem: 'Coin-Op',
    wdfMonthlyRevenue: 0,
    attendedMode: 'Semi-Attended',
    hoursWeeklyOwner: 0,
    tenureLabel: '15+ Yrs Owner',
    sellerDirectPhone: '713-240-5812',
    highlights: [
      '22 commercial washers total: 7x Dexter T-600 quadruple-load, 8x Dexter Thoroughbred T-400 triple-load, and 7x Huebsch double-load',
      '14 commercial dryers along full bulkhead wall plus rolling wire carts, folding tables, seating & TV',
      'Brand-new Standard Change-Makers bill-to-coin machine ($1 / $5 / $10 / $20)',
      'Bonus enclosed alteration / flex room (alteration equipment excluded — can be used for WDF drop-off, retail, or office)',
      'Owner-operated for 15+ years in a 1,700 sq ft Houston, TX 77035 storefront — offered at $80,000 OBO',
    ],
    summary:
      'Seller-direct Houston, TX 77035 laundromat offered at $80,000 OBO after 15+ years under the same owner-operator. Features 22 stainless front-load washers (7 Dexter T-600 quadruple-load, 8 Dexter Thoroughbred 400 triple-load, and 7 Huebsch double-load), 14 commercial dryers, a brand-new bill-to-coin changer, and an enclosed alteration/flex room ready for wash-dry-fold or retail conversion (no alteration equipment included). Serious buyers contact Mr. Tran directly at 713-240-5812.',
    images: [
      '/assets/aistudio/914987133_2705843109872437_3300763812246017680_n_8cf43532.jpg',
      '/assets/aistudio/911094808_2705843373205744_4004558605689231795_n_03e9c603.jpg',
      '/assets/aistudio/907633571_2705843316539083_6827054465962295540_n_f299d79f.jpg',
      '/assets/aistudio/907768316_2705843299872418_8954035249245261631_n_a27705ad.jpg',
      '/assets/aistudio/911230335_2705843256539089_8955554246428166888_n_10de1958.jpg',
      '/assets/aistudio/910722615_2705843106539104_5980266946569826080_n_0786714c.jpg',
      '/assets/aistudio/907724324_2705843346539080_1242643210313090091_n_e7e58687.jpg',
      '/assets/aistudio/912272616_2705843236539091_5818267525862137294_n_b59b4f70.jpg',
      '/assets/aistudio/914622816_2705843336539081_1870868544617564606_n_7f64df0f.jpg',
      '/assets/aistudio/910494492_2705843383205743_3187451204064257873_n_537fc042.jpg',
    ],
    videoUrl: null,
    videoDurationLabel: '10-Photo Tour',
    walkthroughChapters: [
      {
        id: 'houston-77035-ch1',
        timestampLabel: '0:00',
        durationSec: 35,
        title: 'Main Washer Aisle & 1,700 Sq Ft Interior',
        caption:
          'Bright LED-lit tile floor with stainless Dexter & Huebsch front-load washers, rolling wire laundry carts, and clean customer aisles.',
        photoIndex: 0,
        metricsCallout: '22 Washers · 1,700 sq ft',
      },
      {
        id: 'houston-77035-ch2',
        timestampLabel: '0:35',
        durationSec: 35,
        title: 'Dexter T-600 (4x), T-400 (3x) & Huebsch (2x) Fleet',
        caption:
          'Balanced capacity lineup: 7 large Dexter T-600 quadruple-load extractors, 8 medium Dexter Thoroughbred 400 triple-load washers, and 7 small Huebsch double-load washers.',
        photoIndex: 4,
        metricsCallout: '7 Large · 8 Med · 7 Small',
      },
      {
        id: 'houston-77035-ch3',
        timestampLabel: '1:10',
        durationSec: 35,
        title: '14-Dryer Wall & Brand-New Coin Changer',
        caption:
          'Full bank of 14 commercial dryers facing folding stations, seating, and a brand-new Standard Change-Makers bill-to-coin machine.',
        photoIndex: 3,
        metricsCallout: '14 Dryers · New Changer',
      },
      {
        id: 'houston-77035-ch4',
        timestampLabel: '1:45',
        durationSec: 35,
        title: 'Bonus Enclosed Alteration / Flex Room',
        caption:
          'Windowed interior room overlooking the main laundry floor (alteration equipment excluded; ready to repurpose for wash-dry-fold drop-off, retail, vending, or office).',
        photoIndex: 8,
        metricsCallout: 'Bonus Flex Space',
      },
    ],
    publicAddress: 'Houston, TX 77035',
    confidentialVault: {
      exactStreetAddress:
        'Houston, TX 77035 — Exact Storefront Address Shared Directly by Mr. Tran (713-240-5812)',
      plazaOrParcelName: '1,700 Sq Ft Storefront + Enclosed Alteration / Flex Room',
      verifiedPnlSummary:
        'Seller-direct $80,000 OBO offering after 15+ years of continuous owner-operation. Revenue, collections, and expense details are reviewed directly with Mr. Tran by serious buyers.',
      monthlyUtilitiesBreakdown:
        'Request current Houston water, natural gas, and electric bills directly from seller during site inspection.',
      waterAuditNotes:
        'Diligence tip: verify 12 months of municipal water statements against the 22-washer Dexter & Huebsch fleet.',
      leaseAbstract:
        '1,700 sq ft retail space including enclosed bonus alteration room. Contact Mr. Tran directly at 713-240-5812 for monthly rent and lease assignment/renewal terms.',
      equipmentSerialSummary:
        '22 Washers Total: 7x Dexter T-600 quadruple-load, 8x Dexter Thoroughbred 400 triple-load, 7x Huebsch double-load · 14 Commercial Dryers · Brand-new Standard Change-Makers bill-to-coin machine. (Alteration room equipment not included.)',
      brokerContactName: 'Mr. Tran (Owner — 15+ Years)',
      brokerDirectEmail: '',
      brokerDirectPhone: '713-240-5812',
    },
    listedAtIso: '2026-12-01T08:00:00Z',
    source: 'curated_showcase',
  },
];

export const SHOWCASE_MARKETPLACE_LISTINGS: readonly MarketplaceListing[] =
  VERIFIED_COMMUNITY_LISTINGS;

