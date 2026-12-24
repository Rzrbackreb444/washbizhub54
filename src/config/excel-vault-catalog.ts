/**
 * WashBizHub Excel Financial Model Vault Catalog (XLS-01 – XLS-13: twelve
 * .XLSX workbooks plus the free XLS-03 CLEANBI™ PDF scorecard) and 4
 * Role-Based Bundles backed by live WashBizHub Stripe Payment Links.
 *
 * Display codes use the XLS- prefix on purpose: the PDF operator workbooks
 * on /templates already own WBH-01 / WBH-02 / WBH-03, and no Excel product
 * may ever reuse a WBH- code as its DISPLAY code. The delivered .xlsx files
 * themselves are named WBH-01…WBH-13 on disk (see each workbook's
 * `filename` and EXCEL_VAULT_DELIVERY_FILENAMES below) — that is the naming
 * in the commercial SKU map (washbizhub-vault-sku-map.csv) and in the vault
 * archive the files were delivered in. Display code ≠ file name, on purpose.
 *
 * The real workbooks live in `private/workbooks/` (never statically served)
 * and are delivered by server/routes/excelVault.ts via HMAC-signed download
 * links after a verified Stripe Payment Link purchase (return-to-site
 * session verification or email recovery). The free scorecard also exists
 * as a real .xlsx (WBH-03) — it is the XLS-03 constituent delivered inside
 * bundles and as a free no-purchase download; the /templates card keeps
 * offering the free 1-page PDF as its primary free download.
 */

export type ExcelVaultRole = 'buy' | 'build' | 'invest' | 'sell' | 'run';

export const EXCEL_VAULT_ROLE_LABELS: Readonly<Record<ExcelVaultRole, string>> = {
  buy: 'Buying a store',
  build: 'Building new',
  invest: 'Investing',
  sell: 'Selling',
  run: 'Running a store',
};

export const EXCEL_VAULT_ROLE_ORDER: readonly ExcelVaultRole[] = [
  'buy',
  'build',
  'invest',
  'sell',
  'run',
];

export interface ExcelVaultWorkbook {
  code: string;
  sku: string;
  title: string;
  priceDollars: number;
  priceDisplay: string;
  formulas: number;
  roles: readonly ExcelVaultRole[];
  blurb: string;
  promise: string;
  audience: string;
  steps: readonly string[];
  tabs: readonly { name: string; description: string }[];
  doctrineQuote: string;
  filename: string;
  stripePaymentLinkId: string | null;
  stripePaymentLinkUrl: string | null;
}

export interface ExcelVaultBundle {
  sku: 'buyer-pack' | 'builder-pack' | 'operator-pack' | 'full-vault';
  name: string;
  priceDollars: number;
  priceDisplay: string;
  individualTotalDollars: number;
  savingsDollars: number;
  codes: readonly string[];
  who: string;
  pitch: string;
  stripePaymentLinkId: string;
  stripePaymentLinkUrl: string;
  featured?: boolean;
}

export const EXCEL_VAULT_WORKBOOKS: readonly ExcelVaultWorkbook[] = [
  {
    code: 'XLS-01',
    sku: 'deal-analyzer',
    title: 'Deal Analyzer & Offer Workbook',
    priceDollars: 39,
    priceDisplay: '$39',
    formulas: 106,
    roles: ['buy', 'invest'],
    blurb: "Recast the seller's income to your real costs and find the most you should offer.",
    promise:
      "Turn a listing into a number you can defend: recast the seller's income to your costs, test it three ways, and find your offer ceiling.",
    audience:
      'Buyers looking at an existing laundromat, and the brokers, lenders and partners who need to see the math.',
    steps: [
      'On the Deal tab, enter what the seller reports: price, lease, equipment, income and expenses.',
      "On the Recast tab, add the costs you will have that the seller doesn't show.",
      'On the Financing tab, enter the loan you expect and the cash you will keep in reserve.',
      'Read the Value tab. It prices the store three ways and takes the lowest as your offer ceiling.',
      'Check the Stress Test, then print the Summary for your lender, partner or attorney.',
    ],
    tabs: [
      { name: 'Deal', description: "The seller's numbers and the facts about the lease and machines." },
      { name: 'Recast', description: "The seller's net rebuilt with your real costs." },
      { name: 'Financing', description: 'Loan payment, coverage ratio and the cash you need to close.' },
      { name: 'Value', description: 'Three lenses: market multiple, lease life and what a bank will lend.' },
      { name: 'Stress Test', description: 'What happens to coverage if revenue drops or costs rise.' },
      { name: 'Summary', description: 'One printable page with the answers and the warning flags.' },
    ],
    doctrineQuote:
      "A multiple treats an eight-year lease and a twenty-year lease the same. Your bank account won't. (Chapter 7)",
    filename: 'WBH-01_Deal_Analyzer.xlsx',
    stripePaymentLinkId: 'plink_1UhioPGL1nWJiIGormPUV9Pw',
    stripePaymentLinkUrl: 'https://buy.stripe.com/fZu14n3V900AfQD7l23sI0w',
  },
  {
    code: 'XLS-02',
    sku: 'due-diligence-tracker',
    title: 'Due Diligence Tracker & Water Bill Check',
    priceDollars: 29,
    priceDisplay: '$29',
    formulas: 71,
    roles: ['buy'],
    blurb: "A 34-item checklist plus the water bill check that tests the seller's income claim.",
    promise: 'Prove the income, the lease and the machines before you remove a single contingency.',
    audience:
      "Buyers under contract or about to make an offer. Allow four to six weeks and don't let anyone rush you past a step.",
    steps: [
      'Work the Checklist in order. Set a status for every line and keep notes on what you were given.',
      "Run the Water Bill Check with twelve months of bills and this store's real machine list.",
      'Do your own Day Count on one strong day and one slow day.',
      'Watch the Progress tab. Every problem is a price cut, a fix the seller makes before closing, or a reason to walk.',
    ],
    tabs: [
      { name: 'Checklist', description: 'Thirty-four items across money, lease, machines and market.' },
      { name: 'Progress', description: 'How much is verified in each area, and how many problems are open.' },
      {
        name: 'Water Bill Check',
        description: "Converts water use into a rough income range and compares it with the seller's claim.",
      },
      { name: 'Day Count', description: 'Turns two days of your own counting into a monthly estimate.' },
    ],
    doctrineQuote:
      'Water bills are a cross-check, not proof. But water use is hard to fake. (Chapter 8, Appendix B)',
    filename: 'WBH-02_Due_Diligence_Tracker.xlsx',
    stripePaymentLinkId: 'plink_1UhioRGL1nWJiIGoiowIq8At',
    stripePaymentLinkUrl: 'https://buy.stripe.com/6oU6oH2R56oYdIv9ta3sI0x',
  },
  {
    code: 'XLS-03',
    sku: 'cleanbi-location-scorecard',
    title: 'CLEANBI Location Scorecard (Free PDF)',
    priceDollars: 0,
    priceDisplay: 'Free',
    formulas: 0,
    roles: ['buy', 'build'],
    blurb: 'The free 1-page printable CLEANBI™ field scorecard (PDF): score any site out of 100 on every site tour.',
    promise:
      'Score any laundromat site on 100 points before you fall in love with it, on the official 1-page printable field scorecard from Chapter 4 of The Laundromat Doctrine.',
    audience: 'Buyers, builders and anyone choosing between locations.',
    steps: [
      'Print the scorecard and take it on every site tour.',
      'Visit on a weeknight between 6 and 10 p.m. and again on a Saturday morning.',
      'Give each of the seven categories a score from 0 to 10. Score honestly, not hopefully.',
      'Have a second person score the same site without seeing your numbers.',
      'Talk through any category where the two of you are three or more points apart.',
    ],
    tabs: [
      {
        name: 'Scorecard (PDF)',
        description: 'One printable page: seven weighted categories, two scorers, a grade and the caution flags.',
      },
    ],
    doctrineQuote: 'If you catch yourself explaining away a low score, slow down. (Chapter 4)',
    filename: 'CLEANBI-Location-Scorecard-WashBizHub.pdf',
    stripePaymentLinkId: null,
    stripePaymentLinkUrl: null,
  },
  {
    code: 'XLS-04',
    sku: 'lease-analyzer',
    title: 'Lease Analyzer',
    priceDollars: 29,
    priceDisplay: '$29',
    formulas: 168,
    roles: ['buy', 'build'],
    blurb: 'Your true occupancy cost for twenty years, and fourteen clauses to check before you sign.',
    promise:
      'See your true occupancy cost for every year you control the space, and screen the lease for the clauses that trap owners.',
    audience:
      "Buyers reviewing a store's lease, builders negotiating a new one, and operators heading into a renewal.",
    steps: [
      'On the Lease tab, enter the rent, the pass-through charges and the term exactly as the lease states them.',
      "Read the Schedule. It shows rent as a share of revenue for the next twenty years and marks the years you don't control.",
      'Answer the fourteen questions on the Clause Screen. Every "No" or "Not sure" goes to your attorney.',
    ],
    tabs: [
      { name: 'Lease', description: 'Rent, pass-throughs, term and options, with your true first-year occupancy cost.' },
      { name: 'Schedule', description: 'Twenty years of rent against projected revenue.' },
      { name: 'Clause Screen', description: 'Fourteen questions that catch the most expensive lease problems.' },
    ],
    doctrineQuote:
      "The lease is the asset you're really buying. Your true rent includes CAM, taxes and insurance passed through by the landlord. (Chapter 9)",
    filename: 'WBH-04_Lease_Analyzer.xlsx',
    stripePaymentLinkId: 'plink_1UhioTGL1nWJiIGoikxpR1UT',
    stripePaymentLinkUrl: 'https://buy.stripe.com/dRmdR99ftcNmeMzgVC3sI0y',
  },
  {
    code: 'XLS-05',
    sku: 'startup-budget',
    title: 'Startup Budget & Financing Calculator',
    priceDollars: 39,
    priceDisplay: '$39',
    formulas: 56,
    roles: ['build'],
    blurb: 'Every dollar it takes to open, rolled into a sources-and-uses page a lender can read.',
    promise:
      'Every dollar it takes to open the doors, rolled into one total project cost and a sources-and-uses page a lender can read.',
    audience: 'Entrepreneurs building a new laundromat or gutting and retooling an existing one.',
    steps: [
      'Enter machine counts and unit prices on the Equipment tab. Use distributor quotes, not list prices.',
      'Enter build-out costs and mark each one as a quote, an estimate or a guess.',
      'Fill in Soft Costs. Call the city about connection and impact fees before anything else.',
      'On the Summary tab, set your contingency and reserve, then enter where the money comes from.',
      'Check that the loan is covered and that you still have cash after closing.',
    ],
    tabs: [
      { name: 'Equipment', description: 'Washers, dryers, support equipment, freight, installation and sales tax.' },
      { name: 'Build-out', description: 'Construction costs, with a marker for how firm each number is.' },
      { name: 'Soft Costs', description: 'Fees, deposits, professionals, signs and opening costs.' },
      { name: 'Summary', description: 'Total project cost, sources and uses, loan payments and coverage.' },
    ],
    doctrineQuote:
      'Rule 10: never spend your last dollar on the deal. Cash in the bank is what lets you make good decisions when something breaks. (Chapter 10)',
    filename: 'WBH-05_Startup_Budget_and_Financing.xlsx',
    stripePaymentLinkId: 'plink_1UhioVGL1nWJiIGoiWWz23ju',
    stripePaymentLinkUrl: 'https://buy.stripe.com/8x24gz9ftcNm33R8p63sI0z',
  },
  {
    code: 'XLS-06',
    sku: 'equipment-mix-planner',
    title: 'Equipment Mix & Capacity Planner',
    priceDollars: 29,
    priceDisplay: '$29',
    formulas: 84,
    roles: ['build', 'run'],
    blurb: 'Pick the washer and dryer mix, then check dryer capacity, hot water and payback.',
    promise:
      'Choose the washer and dryer mix that earns the most from your floor, then check dryer capacity, hot water and payback.',
    audience: 'Builders choosing equipment for a new store and operators planning a retool.',
    steps: [
      'On the Washers tab, enter each size you plan to install with its price, expected turns and unit cost.',
      'On the Dryers tab, enter the dryers. The planner checks them against your washer capacity.',
      'Read Capacity for the hot water and parking checks.',
      'Read Payback to see revenue per square foot and how long the equipment takes to pay for itself.',
    ],
    tabs: [
      { name: 'Washers', description: 'Revenue, capacity and return for each washer size.' },
      { name: 'Dryers', description: 'Dryer pockets and capacity against the washers they serve.' },
      { name: 'Capacity', description: "Hot water demand using Larry's method, plus a parking check." },
      { name: 'Payback', description: 'Store revenue, revenue per square foot, payback and a turns sensitivity.' },
    ],
    doctrineQuote:
      'Track turns by machine size. Your big washers and your small ones serve different customers. (Chapter 5)',
    filename: 'WBH-06_Equipment_Mix_Planner.xlsx',
    stripePaymentLinkId: 'plink_1UhioYGL1nWJiIGoZYlu7vSl',
    stripePaymentLinkUrl: 'https://buy.stripe.com/14A9AT9ft14E33R8p63sI0A',
  },
  {
    code: 'XLS-07',
    sku: 'pro-forma-investor-returns',
    title: 'Pro Forma & Investor Returns Model',
    priceDollars: 49,
    priceDisplay: '$49',
    formulas: 266,
    roles: ['invest', 'buy', 'build'],
    blurb: 'Ten years of income, loan payments and re-equipment, ending in the returns investors ask about.',
    promise:
      'Ten years of revenue, costs, loan payments and re-equipment spending, ending in the returns an investor will ask about.',
    audience:
      'Investors, partners and buyers who need to see what a store pays over a full holding period, and the lenders who review the plan.',
    steps: [
      'Enter the deal, the first-year numbers and your growth rates on the Assumptions tab.',
      'Set the year you expect to re-equip and the year you expect to sell.',
      'Read the Projection year by year. Check that coverage stays above 1.25x.',
      'Read the Returns tab for the internal rate of return, the equity multiple and the payback year.',
    ],
    tabs: [
      { name: 'Assumptions', description: 'Price, loan, first-year revenue and costs, growth, re-equipment and exit.' },
      { name: 'Projection', description: 'Ten years of income, loan payments, capital spending and cash to the owner.' },
      { name: 'Returns', description: 'Rate of return, equity multiple, cash-on-cash, payback and a stress test.' },
    ],
    doctrineQuote:
      'If your plan shows a new store far above the industry numbers in Year 1, your lender will ask why, and you should have an answer you can prove. (Appendix H)',
    filename: 'WBH-07_Pro_Forma_and_Investor_Returns.xlsx',
    stripePaymentLinkId: 'plink_1UhiobGL1nWJiIGoYWspkwdo',
    stripePaymentLinkUrl: 'https://buy.stripe.com/8x29ATfDRdRqdIvfRy3sI0B',
  },
  {
    code: 'XLS-08',
    sku: 'exit-readiness',
    title: 'Exit Readiness & Seller Recast',
    priceDollars: 39,
    priceDisplay: '$39',
    formulas: 90,
    roles: ['sell'],
    blurb: 'See your store the way a buyer will, score how ready you are, and rank the fixes that add price.',
    promise:
      'See your store the way a buyer and their lender will, score how ready you are to sell, and find the fixes that add the most to your price.',
    audience:
      'Owners thinking about selling in the next six to eighteen months, and anyone who wants a store that is always ready to sell.',
    steps: [
      'On the Recast tab, enter your reported income, then the costs a buyer will add back in.',
      'Answer the eighteen questions on the Readiness tab honestly.',
      'List improvements on the Value Builder tab to see which ones pay.',
      'Use the Data Room tab to gather every document before you list.',
    ],
    tabs: [
      { name: 'Recast', description: 'Your net income as you see it and as a buyer will see it, with a price range for each.' },
      { name: 'Readiness', description: 'An eighteen-point score across records, lease, store and operations.' },
      { name: 'Value Builder', description: 'Improvements ranked by the value they add for each dollar spent.' },
      { name: 'Data Room', description: 'The sixteen documents a serious buyer will ask for.' },
    ],
    doctrineQuote:
      'Give ready access to a full copy of your lease. Delays kill deals. Every dollar of net income a buyer can prove is worth several dollars of price. (Chapter 25)',
    filename: 'WBH-08_Exit_Readiness_and_Seller_Recast.xlsx',
    stripePaymentLinkId: 'plink_1UhiodGL1nWJiIGoYezDkvNd',
    stripePaymentLinkUrl: 'https://buy.stripe.com/aFa7sLbnBeVucEraxe3sI0C',
  },
  {
    code: 'XLS-09',
    sku: 'collections-tracker',
    title: 'Collections & Revenue Tracker',
    priceDollars: 19,
    priceDisplay: '$19',
    formulas: 584,
    roles: ['run'],
    blurb: 'A year of weekly collections with turns per day, a two-person count record and a meter check.',
    promise:
      'A full year of weekly collections in one place: every income stream, turns per day, your two-person count record and a meter check that catches missing money.',
    audience:
      'Operators who collect, count and deposit every week and want to know the same day when something is off.',
    steps: [
      'On the Setup tab, enter your first week, your washer count, average vend price and weekly goal.',
      'Each week, add one row on the Weekly Log: what you collected from each stream, who counted, who verified and when it was deposited.',
      'If your machines have cycle counters, use the Meter Check to compare what the machines say with what you collected.',
      'Read the Dashboard on Fridays.',
    ],
    tabs: [
      { name: 'Setup', description: 'Store details and the numbers the other tabs need.' },
      { name: 'Weekly Log', description: 'Fifty-three weeks of collections across seven income streams.' },
      { name: 'Meter Check', description: 'Expected income from cycle counts against money collected.' },
      { name: 'Dashboard', description: 'Year to date, trend, turns, monthly totals and a chart.' },
    ],
    doctrineQuote:
      "Collections counted with two people, deposited the same day. If you don't measure it, you're guessing. (Chapters 14 and 15)",
    filename: 'WBH-09_Collections_and_Revenue_Tracker.xlsx',
    stripePaymentLinkId: 'plink_1UhiogGL1nWJiIGoxsXPMvck',
    stripePaymentLinkUrl: 'https://buy.stripe.com/9B6cN58bp14E33R20I3sI0D',
  },
  {
    code: 'XLS-10',
    sku: 'maintenance-log',
    title: 'Maintenance & Repair Log',
    priceDollars: 19,
    priceDisplay: '$19',
    formulas: 977,
    roles: ['run', 'sell'],
    blurb: 'Every machine and every repair in one file, with uptime and a repair-or-replace flag.',
    promise:
      'Every machine, every repair and every maintenance task in one file, with uptime, cost per machine and a repair-or-replace flag.',
    audience:
      "Operators who want fewer surprises, lower repair bills and a maintenance record that adds to the store's sale price.",
    steps: [
      'List every machine on the Machines tab. The serial plate has the brand, model and year.',
      'Each time something is fixed, add one row to the Repair Log.',
      'Enter the date you last did each task on the Schedule tab, and add your own tasks.',
      'Read the Dashboard weekly. Hand a copy of the Repair Log to your technician before each visit.',
    ],
    tabs: [
      { name: 'Dashboard', description: 'Uptime, twelve-month repair spending, the costliest machines and overdue tasks.' },
      { name: 'Machines', description: 'The register: what you own, how old it is and what it has cost you.' },
      { name: 'Repair Log', description: 'One row per repair: what broke, what it cost and how long the machine was down.' },
      { name: 'Schedule', description: 'Preventive maintenance tasks with the next due date worked out for you.' },
    ],
    doctrineQuote:
      'Uptime tracked weekly and above 95%. A two-year repair log is one of the first things a careful buyer asks for. (Chapters 11 and 14)',
    filename: 'WBH-10_Maintenance_and_Repair_Log.xlsx',
    stripePaymentLinkId: 'plink_1UhioiGL1nWJiIGopeW6rVzG',
    stripePaymentLinkUrl: 'https://buy.stripe.com/4gM4gz77l5kUeMzfRy3sI0E',
  },
  {
    code: 'XLS-11',
    sku: 'utility-tracker',
    title: 'Utility Tracker',
    priceDollars: 19,
    priceDisplay: '$19',
    formulas: 114,
    roles: ['run'],
    blurb: 'Water, gas and electric against revenue each month, with a leak check built in.',
    promise:
      "Twelve months of water, gas and electric against revenue, with cost per cycle, last year's comparison and a leak check.",
    audience:
      'Operators who want to catch a leak, a stuck valve or a rate increase in the month it happens, not at tax time.',
    steps: [
      'On the Setup tab, enter the gallons your washers should use per cycle.',
      'Each month, enter revenue, wash cycles and the three utility bills on the Monthly tab.',
      "Enter last year's total for the same month so the tracker can compare.",
      'Act on any month flagged high or showing more water per cycle than your machines should use.',
    ],
    tabs: [
      { name: 'Setup', description: 'Store details and the water your machines should use.' },
      { name: 'Monthly', description: "Bills, share of revenue, cost per cycle, leak check and last year's comparison." },
      { name: 'Summary', description: 'The year so far, with a chart of utilities as a share of revenue.' },
    ],
    doctrineQuote:
      'Utility bills compared with last year, every month. Utilities are about $20 of every $100 a self-service store takes in. (Chapters 3 and 12)',
    filename: 'WBH-11_Utility_Tracker.xlsx',
    stripePaymentLinkId: 'plink_1UhiolGL1nWJiIGoZ11FOeWd',
    stripePaymentLinkUrl: 'https://buy.stripe.com/5kQdR9dvJ5kU0VJcFm3sI0F',
  },
  {
    code: 'XLS-12',
    sku: 'staffing-planner',
    title: 'Staffing & Labor Planner',
    priceDollars: 19,
    priceDisplay: '$19',
    formulas: 120,
    roles: ['run'],
    blurb: "Build a week's schedule and see its cost, your coverage and whether labor fits revenue.",
    promise:
      "Build a week's schedule and see what it costs, how much of the day is covered and whether labor fits your revenue.",
    audience:
      'Operators with attendants, folders or drivers, and owners deciding between an attended and an unattended store.',
    steps: [
      'On the Setup tab, enter your weekly revenue, payroll taxes and the hours you are open.',
      'On the Schedule tab, list each person, their pay and their hours for each day.',
      'Read the Summary: labor as a share of revenue, overtime and how much of your open time has someone in the store.',
    ],
    tabs: [
      { name: 'Setup', description: 'Revenue, payroll burden and opening hours.' },
      { name: 'Schedule', description: 'One week of hours and cost for up to fifteen people.' },
      { name: 'Summary', description: 'Weekly, monthly and yearly labor cost, coverage and the wash-dry-fold test.' },
    ],
    doctrineQuote:
      "Labor is expensive, and it runs every hour you're open whether the orders come in or not. Pick your staffing model on purpose. (Chapters 2 and 16)",
    filename: 'WBH-12_Staffing_and_Labor_Planner.xlsx',
    stripePaymentLinkId: 'plink_1UhionGL1nWJiIGoyR6tQqZe',
    stripePaymentLinkUrl: 'https://buy.stripe.com/fZuaEXdvJ5kU1ZNdJq3sI0G',
  },
  {
    code: 'XLS-13',
    sku: 'wash-dry-fold-pricing',
    title: 'Wash-Dry-Fold & Delivery Pricing Calculator',
    priceDollars: 29,
    priceDisplay: '$29',
    formulas: 54,
    roles: ['run'],
    blurb: 'True cost per pound, the price that makes money, and the orders it takes to cover a route.',
    promise:
      'Find your true cost per pound, the price that makes money, and how many pounds and stops it takes to cover a shift and a route.',
    audience: 'Operators adding or repricing wash-dry-fold, commercial accounts or pickup and delivery.',
    steps: [
      'On the Per Pound tab, enter your price, wage, supplies and how many pounds one person processes in an hour.',
      'Read your margin and the price ladder to see what a price change does.',
      'On the Delivery tab, enter your route to see profit per order and the orders needed to cover the route.',
      'On the Monthly Plan tab, enter expected volume to see monthly profit and whether one shift can handle it.',
    ],
    tabs: [
      { name: 'Per Pound', description: 'Cost, margin and break-even price for drop-off wash-dry-fold.' },
      { name: 'Delivery', description: 'Route cost, profit per order and break-even orders.' },
      { name: 'Monthly Plan', description: 'Volume, revenue, profit and labor hours for the month.' },
    ],
    doctrineQuote:
      'Wash-dry-fold can multiply a store, but only when the pounds pay the labor. (Chapter 24)',
    filename: 'WBH-13_Wash_Dry_Fold_and_Delivery_Pricing.xlsx',
    stripePaymentLinkId: 'plink_1UhiopGL1nWJiIGoii9meaIL',
    stripePaymentLinkUrl: 'https://buy.stripe.com/3cI3cv0IXbJi1ZNeNu3sI0H',
  },
];

export const EXCEL_VAULT_TOTAL_FORMULAS = EXCEL_VAULT_WORKBOOKS.reduce(
  (sum, wb) => sum + wb.formulas,
  0
);

export const EXCEL_VAULT_BUNDLES: readonly ExcelVaultBundle[] = [
  {
    sku: 'buyer-pack',
    name: 'Buyer Pack',
    priceDollars: 99,
    priceDisplay: '$99',
    individualTotalDollars: 146,
    savingsDollars: 47,
    codes: ['XLS-01', 'XLS-02', 'XLS-03', 'XLS-04', 'XLS-07'],
    who: 'For anyone evaluating a store for sale',
    pitch: "Score the location, test the seller's numbers, read the lease and model the return before you make an offer.",
    stripePaymentLinkId: 'plink_1UhiorGL1nWJiIGo5WDtviIh',
    stripePaymentLinkUrl: 'https://buy.stripe.com/bJe28rezN00AbAn6gY3sI0I',
  },
  {
    sku: 'builder-pack',
    name: 'Builder Pack',
    priceDollars: 89,
    priceDisplay: '$89',
    individualTotalDollars: 146,
    savingsDollars: 57,
    codes: ['XLS-03', 'XLS-04', 'XLS-05', 'XLS-06', 'XLS-07'],
    who: 'For new builds and full retools',
    pitch: 'Choose the site, budget the build, pick the equipment and show a lender ten years of numbers.',
    stripePaymentLinkId: 'plink_1UhiouGL1nWJiIGoe7ODyEVx',
    stripePaymentLinkUrl: 'https://buy.stripe.com/cNifZhfDR00AdIvdJq3sI0J',
  },
  {
    sku: 'operator-pack',
    name: 'Operator Pack',
    priceDollars: 79,
    priceDisplay: '$79',
    individualTotalDollars: 105,
    savingsDollars: 26,
    codes: ['XLS-09', 'XLS-10', 'XLS-11', 'XLS-12', 'XLS-13'],
    who: 'For owners running a store today',
    pitch: 'Collections, maintenance, utilities, labor and wash-dry-fold pricing: the five things to measure every week.',
    stripePaymentLinkId: 'plink_1UhiowGL1nWJiIGoSlF30sYF',
    stripePaymentLinkUrl: 'https://buy.stripe.com/9B68wPajx7t2awj6gY3sI0K',
  },
  {
    sku: 'full-vault',
    name: 'The Full Vault',
    priceDollars: 199,
    priceDisplay: '$199',
    individualTotalDollars: 358,
    savingsDollars: 159,
    codes: EXCEL_VAULT_WORKBOOKS.map((w) => w.code),
    who: 'Everything, for owners who buy, build, run and sell',
    pitch: 'All thirteen vault workbooks (2,690 live Excel formulas) in one download.',
    stripePaymentLinkId: 'plink_1Uhip1GL1nWJiIGoePi47lMb',
    stripePaymentLinkUrl: 'https://buy.stripe.com/bJe5kD3V9cNmfQDeNu3sI0L',
    featured: true,
  },
];

export function filterExcelVaultByRole(
  role: ExcelVaultRole | 'all'
): readonly ExcelVaultWorkbook[] {
  if (role === 'all') return EXCEL_VAULT_WORKBOOKS;
  return EXCEL_VAULT_WORKBOOKS.filter((wb) => wb.roles.includes(role));
}

export function getExcelWorkbookByCode(code: string): ExcelVaultWorkbook | undefined {
  return EXCEL_VAULT_WORKBOOKS.find((wb) => wb.code === code);
}

export type ExcelVaultPaymentLinkPurchase =
  | { kind: 'workbook'; sku: string; code: string; title: string }
  | { kind: 'bundle'; sku: ExcelVaultBundle['sku']; name: string };

/**
 * Identifies an Excel Vault purchase from the Stripe Payment Link ID on a
 * completed checkout session (`session.payment_link`). Payment Link sessions
 * carry no WashBizHub tier metadata, so the link ID is the only reliable SKU
 * signal server-side. Returns null for any non-Excel link (credit packs,
 * API checkout sessions, unknown links).
 */
export function getExcelWorkbookBySku(sku: string): ExcelVaultWorkbook | undefined {
  return EXCEL_VAULT_WORKBOOKS.find((wb) => wb.sku === sku);
}

export function getExcelBundleBySku(
  sku: string
): ExcelVaultBundle | undefined {
  return EXCEL_VAULT_BUNDLES.find((b) => b.sku === sku);
}

/**
 * Delivery manifest: the exact .xlsx file (in `private/workbooks/`) that a
 * purchase of each SKU delivers. Keys are workbook SKU slugs; values are the
 * file names from the commercial SKU map / vault archive. For the twelve
 * paid workbooks this equals the workbook's `filename`. XLS-03 is the one
 * deliberate exception: its catalog `filename` is the free 1-page PDF the
 * /templates card hands out, while its delivered vault file is the real
 * WBH-03 .xlsx scorecard below.
 */
export const EXCEL_VAULT_DELIVERY_FILENAMES: Readonly<Record<string, string>> = {
  'deal-analyzer': 'WBH-01_Deal_Analyzer.xlsx',
  'due-diligence-tracker': 'WBH-02_Due_Diligence_Tracker.xlsx',
  'cleanbi-location-scorecard': 'WBH-03_CLEANBI_Location_Scorecard.xlsx',
  'lease-analyzer': 'WBH-04_Lease_Analyzer.xlsx',
  'startup-budget': 'WBH-05_Startup_Budget_and_Financing.xlsx',
  'equipment-mix-planner': 'WBH-06_Equipment_Mix_Planner.xlsx',
  'pro-forma-investor-returns': 'WBH-07_Pro_Forma_and_Investor_Returns.xlsx',
  'exit-readiness': 'WBH-08_Exit_Readiness_and_Seller_Recast.xlsx',
  'collections-tracker': 'WBH-09_Collections_and_Revenue_Tracker.xlsx',
  'maintenance-log': 'WBH-10_Maintenance_and_Repair_Log.xlsx',
  'utility-tracker': 'WBH-11_Utility_Tracker.xlsx',
  'staffing-planner': 'WBH-12_Staffing_and_Labor_Planner.xlsx',
  'wash-dry-fold-pricing': 'WBH-13_Wash_Dry_Fold_and_Delivery_Pricing.xlsx',
};

/** The one free Excel Vault SKU: downloadable with no purchase. */
export const EXCEL_VAULT_FREE_SKU = 'cleanbi-location-scorecard';

export function isExcelVaultWorkbookSku(sku: string): boolean {
  return Object.prototype.hasOwnProperty.call(EXCEL_VAULT_DELIVERY_FILENAMES, sku);
}

export function getExcelDeliveryFilename(sku: string): string | null {
  return EXCEL_VAULT_DELIVERY_FILENAMES[sku] ?? null;
}

/**
 * Expands a verified Payment Link purchase into the workbook SKUs it
 * delivers: a single workbook delivers itself; a bundle delivers every
 * constituent workbook (including the free XLS-03 scorecard .xlsx).
 */
export function resolveExcelVaultDeliverySkus(
  purchase: ExcelVaultPaymentLinkPurchase
): string[] {
  if (purchase.kind === 'workbook') {
    return [purchase.sku];
  }
  const bundle = getExcelBundleBySku(purchase.sku);
  if (!bundle) return [];
  return bundle.codes
    .map((code) => getExcelWorkbookByCode(code)?.sku)
    .filter((sku): sku is string => Boolean(sku));
}

export function resolveExcelVaultPurchaseFromPaymentLinkId(
  paymentLinkId: string | null | undefined
): ExcelVaultPaymentLinkPurchase | null {
  const id = (paymentLinkId ?? '').trim();
  if (!id) return null;
  const workbook = EXCEL_VAULT_WORKBOOKS.find((wb) => wb.stripePaymentLinkId === id);
  if (workbook) {
    return { kind: 'workbook', sku: workbook.sku, code: workbook.code, title: workbook.title };
  }
  const bundle = EXCEL_VAULT_BUNDLES.find((b) => b.stripePaymentLinkId === id);
  if (bundle) {
    return { kind: 'bundle', sku: bundle.sku, name: bundle.name };
  }
  return null;
}
