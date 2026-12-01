export interface WorkspaceDealSnapshot {
  propertyLabel: string;
  address: string;
  cleanbiGrade: string;
  cleanbiScore: number;
  askingPrice: number;
  annualGrossRevenue: number;
  monthlyRent: number;
  annualSde: number;
  annualEbitda: number;
  dscr: number;
  targetOfferPrice: number;
  maxSbaOfferPrice: number;
  adjustedMultiple: number;
  cashToClose: number;
  yearOneNetCashFlow: number;
  renterDensityPct: number | null;
  medianIncome: number | null;
  competitors15Mi: number | null;
}

export type DeckAudience = 'bank_sba' | 'investor_pitch' | 'bov';

export interface DriveWorkspaceFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  parents?: string[];
}

export interface DriveWorkspaceFolder {
  id: string;
  name: string;
  webViewLink: string;
}

export interface CalendarBusySlot {
  start: string;
  end: string;
}

export interface SpreadsheetSummary {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
  activeSheetTitle: string;
  previewRows: string[][];
}

export interface SlideDeckSummary {
  presentationId: string;
  title: string;
  url: string;
  slideCount: number;
  slideTitles: string[];
}

export interface FormQuestionSummary {
  itemId: string;
  title: string;
}

export interface FormResponseSummary {
  responseId: string;
  createTime: string;
  lastSubmittedTime: string;
  respondentEmail?: string;
  answers: Array<{ questionId: string; value: string }>;
}

export interface FormSummary {
  formId: string;
  title: string;
  description: string;
  responderUri: string;
  linkedSheetId?: string;
  questions: FormQuestionSummary[];
  responses: FormResponseSummary[];
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  htmlLink?: string;
  hangoutLink?: string;
}

export interface MeetSpaceSummary {
  name: string;
  meetingUri: string;
  meetingCode: string;
  accessType: string;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

async function googleApiJson<T>(url: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 204) {
    return {} as T;
  }

  const rawText = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }

  if (!res.ok) {
    const errObj = parsed.error as { message?: string; status?: string } | undefined;
    const msg =
      errObj?.message ||
      (typeof parsed.message === 'string' ? parsed.message : null) ||
      `Google API request failed (HTTP ${res.status}).`;
    const error = new Error(msg) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  return parsed as T;
}

// ============================================================================
// Pure Data Builders (Decoupled & Unit-Testable)
// ============================================================================

export function buildDealProFormaSheetRows(deal: WorkspaceDealSnapshot): string[][] {
  const generatedAt = new Date().toISOString().slice(0, 10);
  return [
    ['WashBizHub Institutional Deal Pro Forma', deal.propertyLabel || deal.address, `Generated ${generatedAt}`, 'Source: CLEANBI™ + SBA Engine'],
    ['Property Address', deal.address || deal.propertyLabel, 'CLEANBI™ Grade', `${deal.cleanbiGrade} (${deal.cleanbiScore}/100)`],
    [],
    ['Valuation & Capital Stack Metric', 'Amount / Ratio', 'Benchmark / Notes', 'Underwriting Status'],
    ['Seller Asking Price', fmtUsd(deal.askingPrice), `${deal.adjustedMultiple.toFixed(2)}x Adjusted Multiple`, deal.askingPrice <= deal.targetOfferPrice ? 'Below Target Offer' : 'Above Target Offer'],
    ['Target Buyer Offer Price', fmtUsd(deal.targetOfferPrice), 'Net of CapEx & working capital reserves', 'Disciplined Entry'],
    ['Max SBA 7(a) Bankable Ceiling', fmtUsd(deal.maxSbaOfferPrice), '1.25x DSCR lender floor (10-yr amort.)', deal.askingPrice <= deal.maxSbaOfferPrice ? 'SBA Eligible' : 'Exceeds 1.25x Ceiling'],
    ['Verified Annual Gross Revenue', fmtUsd(deal.annualGrossRevenue), `Rent ${fmtUsd(deal.monthlyRent)}/mo`, deal.annualGrossRevenue > 0 ? `${((deal.monthlyRent * 12) / deal.annualGrossRevenue * 100).toFixed(1)}% Rent Ratio` : 'N/A'],
    ['Seller Discretionary Earnings (SDE)', fmtUsd(deal.annualSde), 'Owner-operator pre-debt cash flow', 'Recast Baseline'],
    ['Adjusted EBITDA', fmtUsd(deal.annualEbitda), 'Net of replacement manager salary', 'Institutional Basis'],
    ['Debt Service Coverage Ratio (DSCR)', `${deal.dscr.toFixed(2)}x`, 'SBA minimum floor: 1.25x', deal.dscr >= 1.25 ? 'PASS (>= 1.25x)' : 'REVIEW (< 1.25x)'],
    ['Estimated Cash to Close', fmtUsd(deal.cashToClose), 'Down payment + closing + reserve', 'Buyer Capital'],
    ['Year-1 Net Cash Flow (After Debt)', fmtUsd(deal.yearOneNetCashFlow), 'Post-SBA debt service projection', deal.yearOneNetCashFlow >= 0 ? 'Cash Positive' : 'Deficit'],
    [],
    ['Market & Demographic Context', 'Live Figure', 'Radius / Scope', 'Signal'],
    ['Renter Density', deal.renterDensityPct !== null ? `${deal.renterDensityPct.toFixed(1)}%` : 'Run CLEANBI™ scan', 'Census ACS Tract', 'Core Customer Base'],
    ['Median Household Income', deal.medianIncome !== null ? fmtUsd(deal.medianIncome) : 'Run CLEANBI™ scan', 'Census ACS Tract', 'Sweet Spot $35k–$75k'],
    ['Nearby Competitors', deal.competitors15Mi !== null ? `${deal.competitors15Mi} stores` : 'Run CLEANBI™ scan', '1.5-mile trade area', 'Saturation Check'],
  ];
}

export function buildDealAppendRow(deal: WorkspaceDealSnapshot): string[] {
  return [
    new Date().toISOString().slice(0, 10),
    deal.propertyLabel || deal.address,
    `${deal.cleanbiGrade} (${deal.cleanbiScore})`,
    fmtUsd(deal.askingPrice),
    fmtUsd(deal.targetOfferPrice),
    `${deal.dscr.toFixed(2)}x`,
    fmtUsd(deal.annualSde),
    fmtUsd(deal.yearOneNetCashFlow),
  ];
}

export function buildInvestmentDeckRequests(params: {
  slideIds: [string, string, string, string];
  deal: WorkspaceDealSnapshot;
  audience?: DeckAudience;
}): Array<Record<string, unknown>> {
  const { slideIds, deal, audience = 'bov' } = params;
  const dealTitle = deal.propertyLabel || deal.address || 'Subject Laundromat Acquisition';
  const requests: Array<Record<string, unknown>> = [];

  const audienceTitlePrefix =
    audience === 'bank_sba'
      ? 'SBA 7(a) Lender Credit Memo'
      : audience === 'investor_pitch'
        ? 'Investor Equity Memorandum'
        : 'WashBizHub Deal Brief';

  const slide2Heading =
    audience === 'bank_sba'
      ? '1. Debt Serviceability & SBA 7(a) Lender Guardrails'
      : audience === 'investor_pitch'
        ? '1. Cash Flow Yield, Equity Stack & Return Profile'
        : '1. Financial Stack & SBA 7(a) DSCR Underwriting';

  const slide2Body =
    audience === 'bank_sba'
      ? [
          `Verified Annual Gross Revenue: ${fmtUsd(deal.annualGrossRevenue)}`,
          `Monthly Occupancy (Base + NNN): ${fmtUsd(deal.monthlyRent)}/mo`,
          `Recast SDE: ${fmtUsd(deal.annualSde)} | Adjusted EBITDA: ${fmtUsd(deal.annualEbitda)}`,
          `Pro Forma DSCR: ${deal.dscr.toFixed(2)}x (${deal.dscr >= 1.25 ? 'MEETS 1.25x SBA Credit Floor' : 'Below 1.25x — Require Price Reduction / Seller Standby'})`,
          `Max Bankable Ceiling @ 1.25x: ${fmtUsd(deal.maxSbaOfferPrice)} | Borrower Cash Injection: ${fmtUsd(deal.cashToClose)}`,
        ].join('\n')
      : audience === 'investor_pitch'
        ? [
            `Acquisition Price: ${fmtUsd(deal.askingPrice)} | Disciplined Target: ${fmtUsd(deal.targetOfferPrice)} (${deal.adjustedMultiple.toFixed(2)}x SDE)`,
            `Total Equity / Cash to Close: ${fmtUsd(deal.cashToClose)}`,
            `Year-1 Net Cash Flow After Debt Service: ${fmtUsd(deal.yearOneNetCashFlow)}`,
            `Annual Recast SDE: ${fmtUsd(deal.annualSde)} | Adjusted EBITDA: ${fmtUsd(deal.annualEbitda)}`,
            `SBA Leverage Coverage: ${deal.dscr.toFixed(2)}x DSCR`,
          ].join('\n')
        : [
            `Annual Gross Revenue: ${fmtUsd(deal.annualGrossRevenue)}`,
            `Monthly Base + NNN Rent: ${fmtUsd(deal.monthlyRent)}/mo`,
            `Verified SDE: ${fmtUsd(deal.annualSde)} | Adjusted EBITDA: ${fmtUsd(deal.annualEbitda)}`,
            `Live DSCR: ${deal.dscr.toFixed(2)}x (${deal.dscr >= 1.25 ? 'Meets 1.25x SBA Floor' : 'Below 1.25x SBA Floor'})`,
            `Estimated Cash to Close: ${fmtUsd(deal.cashToClose)} | Yr-1 Net Cash Flow: ${fmtUsd(deal.yearOneNetCashFlow)}`,
          ].join('\n');

  const slide4Heading =
    audience === 'bank_sba'
      ? '3. Lender Closing Conditions & Water-Bill Audit Plan'
      : audience === 'investor_pitch'
        ? '3. Value-Add Execution Levers & Exit Readiness'
        : '3. Next-Step Due Diligence & Verification Checklist';

  const slide4Body =
    audience === 'bank_sba'
      ? [
          '• Reconcile 12 months municipal water/sewer gallons against stated coin & card deposits.',
          '• Verify lease term >= 10 years (base + renewal options) to satisfy SBA loan amortization.',
          '• Obtain itemized serial-number equipment appraisal & distributor quote if re-tooling.',
          '• Confirm borrower liquidity reserve post-closing and business interruption insurance.',
        ].join('\n')
      : audience === 'investor_pitch'
        ? [
            '• Optimize vend pricing + card/app telemetry to capture margin & lift SDE multiple.',
            '• Launch Wash-Dry-Fold (WDF) & commercial route accounts for recurring revenue expansion.',
            '• Audit high-extract 200G washer mix to compress natural gas & water utility ratios.',
            '• Institutional exit thesis: de-risked cashflow positioned at 4.0x–5.0x SDE resale.',
          ].join('\n')
        : [
            '• Verify 12 consecutive monthly municipal water/sewer bills against stated vend revenue.',
            '• Inspect lease assignment rights, NNN pass-through caps, and >= 10-year renewal options.',
            '• Audit washer/dryer serial tags, 200G high-extract mix, and card telemetry logs.',
            '• Confirm SBA 7(a) lender commitment at >= 1.25x DSCR before removing contingencies.',
          ].join('\n');

  const slideContents: Array<{
    slideId: string;
    heading: string;
    body: string;
  }> = [
    {
      slideId: slideIds[0],
      heading: `${audienceTitlePrefix}: ${dealTitle}`,
      body: [
        `Address: ${deal.address || dealTitle}`,
        `CLEANBI™ Location Grade: ${deal.cleanbiGrade} (${deal.cleanbiScore}/100)`,
        `Asking Price: ${fmtUsd(deal.askingPrice)} | Target Offer: ${fmtUsd(deal.targetOfferPrice)}`,
        `SBA 7(a) Max Bankable Price (1.25x DSCR): ${fmtUsd(deal.maxSbaOfferPrice)}`,
      ].join('\n'),
    },
    {
      slideId: slideIds[1],
      heading: slide2Heading,
      body: slide2Body,
    },
    {
      slideId: slideIds[2],
      heading: '2. Trade Area Demographics & Competitor Context',
      body: [
        `Renter Density: ${deal.renterDensityPct !== null ? `${deal.renterDensityPct.toFixed(1)}%` : 'Pending Census Lookup'}`,
        `Median Household Income: ${deal.medianIncome !== null ? fmtUsd(deal.medianIncome) : 'Pending Census Lookup'}`,
        `Competitors Within 1.5 Miles: ${deal.competitors15Mi !== null ? `${deal.competitors15Mi} stores` : 'Pending Map Scan'}`,
        `Valuation Multiple Applied: ${deal.adjustedMultiple.toFixed(2)}x`,
      ].join('\n'),
    },
    {
      slideId: slideIds[3],
      heading: slide4Heading,
      body: slide4Body,
    },
  ];

  slideContents.forEach((item, idx) => {
    const titleBoxId = `wbh_title_${idx}_${Date.now()}`;
    const bodyBoxId = `wbh_body_${idx}_${Date.now()}`;

    if (idx > 0) {
      requests.push({
        createSlide: {
          objectId: item.slideId,
          insertionIndex: idx,
          slideLayoutReference: { predefinedLayout: 'BLANK' },
        },
      });
    }

    requests.push(
      {
        createShape: {
          objectId: titleBoxId,
          shapeType: 'TEXT_BOX',
          elementProperties: {
            pageObjectId: item.slideId,
            size: {
              width: { magnitude: 640, unit: 'PT' },
              height: { magnitude: 68, unit: 'PT' },
            },
            transform: {
              scaleX: 1,
              scaleY: 1,
              translateX: 40,
              translateY: 36,
              unit: 'PT',
            },
          },
        },
      },
      {
        insertText: {
          objectId: titleBoxId,
          insertionIndex: 0,
          text: item.heading,
        },
      },
      {
        updateTextStyle: {
          objectId: titleBoxId,
          style: {
            bold: true,
            fontSize: { magnitude: 22, unit: 'PT' },
            foregroundColor: {
              opaqueColor: { rgbColor: { red: 0.04, green: 0.09, blue: 0.16 } },
            },
          },
          fields: 'bold,fontSize,foregroundColor',
        },
      },
      {
        createShape: {
          objectId: bodyBoxId,
          shapeType: 'TEXT_BOX',
          elementProperties: {
            pageObjectId: item.slideId,
            size: {
              width: { magnitude: 640, unit: 'PT' },
              height: { magnitude: 260, unit: 'PT' },
            },
            transform: {
              scaleX: 1,
              scaleY: 1,
              translateX: 40,
              translateY: 118,
              unit: 'PT',
            },
          },
        },
      },
      {
        insertText: {
          objectId: bodyBoxId,
          insertionIndex: 0,
          text: item.body,
        },
      },
      {
        updateTextStyle: {
          objectId: bodyBoxId,
          style: {
            fontSize: { magnitude: 14, unit: 'PT' },
            foregroundColor: {
              opaqueColor: { rgbColor: { red: 0.16, green: 0.22, blue: 0.3 } },
            },
          },
          fields: 'fontSize,foregroundColor',
        },
      }
    );
  });

  return requests;
}

export function buildSellerIntakeFormRequests(dealLabel: string): Array<Record<string, unknown>> {
  const cleanLabel = dealLabel.trim() || 'Subject Laundromat';
  return [
    {
      updateFormInfo: {
        info: {
          description: `Confidential seller due-diligence & water-bill verification questionnaire for ${cleanLabel}. Prepared via WashBizHub Underwriting.`,
        },
        updateMask: 'description',
      },
    },
    {
      createItem: {
        item: {
          title: 'Trailing 12-Month Gross Monthly Revenue (Self-Serve + WDF)',
          questionItem: {
            question: {
              required: true,
              textQuestion: { paragraph: false },
            },
          },
        },
        location: { index: 0 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Last 12 Months Municipal Water & Sewer Usage (Gallons + Total Dollars)',
          questionItem: {
            question: {
              required: true,
              textQuestion: { paragraph: true },
            },
          },
        },
        location: { index: 1 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Remaining Base Lease Term + Renewal Options & Monthly Base + NNN Rent',
          questionItem: {
            question: {
              required: true,
              textQuestion: { paragraph: true },
            },
          },
        },
        location: { index: 2 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Payment System Mix',
          questionItem: {
            question: {
              required: true,
              choiceQuestion: {
                type: 'RADIO',
                options: [
                  { value: 'Card / App + Telemetry Verified' },
                  { value: 'Hybrid (Coin + Card/Mobile)' },
                  { value: 'Coin-Only' },
                ],
              },
            },
          },
        },
        location: { index: 3 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Washer/Dryer Brand, Capacity Mix, Age & Known Repairs Needed',
          questionItem: {
            question: {
              required: false,
              textQuestion: { paragraph: true },
            },
          },
        },
        location: { index: 4 },
      },
    },
  ];
}

// ============================================================================
// Google Drive File Listing (Pick Existing Sheets / Slides / Forms)
// ============================================================================

export async function listRecentWorkspaceFiles(
  accessToken: string,
  mimeType?: string,
  parentFolderId?: string
): Promise<DriveWorkspaceFile[]> {
  const filters = ['trashed=false'];
  if (mimeType) {
    filters.push(`mimeType='${mimeType}'`);
  }
  if (parentFolderId) {
    filters.push(`'${parentFolderId.trim()}' in parents`);
  }
  const q = encodeURIComponent(filters.join(' and '));
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=15&fields=files(id,name,mimeType,modifiedTime,webViewLink,parents)`;
  const data = await googleApiJson<{ files?: DriveWorkspaceFile[] }>(url, accessToken);
  return Array.isArray(data.files) ? data.files : [];
}

export async function createDealDriveFolder(
  accessToken: string,
  dealLabel: string
): Promise<DriveWorkspaceFolder> {
  const cleanLabel = (dealLabel.trim() || 'Subject Laundromat').slice(0, 60);
  const created = await googleApiJson<{
    id: string;
    name: string;
    webViewLink?: string;
  }>('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      name: `WashBizHub Deal Room — ${cleanLabel}`,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  return {
    id: created.id,
    name: created.name,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

export async function moveFileToDriveFolder(
  accessToken: string,
  fileId: string,
  targetFolderId: string
): Promise<DriveWorkspaceFile> {
  const cleanFileId = encodeURIComponent(fileId.trim());
  const meta = await googleApiJson<{ parents?: string[] }>(
    `https://www.googleapis.com/drive/v3/files/${cleanFileId}?fields=parents`,
    accessToken
  );
  const removeParents = (meta.parents ?? []).join(',');
  const params = new URLSearchParams({
    addParents: targetFolderId.trim(),
    fields: 'id,name,mimeType,modifiedTime,webViewLink,parents',
  });
  if (removeParents) {
    params.set('removeParents', removeParents);
  }
  return googleApiJson<DriveWorkspaceFile>(
    `https://www.googleapis.com/drive/v3/files/${cleanFileId}?${params.toString()}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({}),
    }
  );
}

// ============================================================================
// Google Sheets API (sheets.googleapis.com)
// ============================================================================

export async function createDealProFormaSpreadsheet(
  accessToken: string,
  deal: WorkspaceDealSnapshot
): Promise<SpreadsheetSummary> {
  const title = `WashBizHub Pro Forma — ${(deal.propertyLabel || deal.address || 'Laundromat Deal').slice(0, 60)}`;
  const tabName = 'Deal Pro Forma';

  const created = await googleApiJson<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: tabName,
            gridProperties: { rowCount: 40, columnCount: 8, frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const rows = buildDealProFormaSheetRows(deal);
  const actualTabName = created.sheets?.[0]?.properties?.title || tabName;
  const encodedRange = `${encodeURIComponent(`'${actualTabName}'!A1:D${rows.length}`)}`;

  await googleApiJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${encodedRange}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitles: [actualTabName],
    activeSheetTitle: actualTabName,
    previewRows: rows.slice(0, 12),
  };
}

export async function fetchSpreadsheetSummary(
  accessToken: string,
  spreadsheetId: string,
  preferredTabName?: string
): Promise<SpreadsheetSummary> {
  const cleanId = encodeURIComponent(spreadsheetId.trim());
  // Never assume "Sheet1": always fetch spreadsheet metadata first to discover real tab names.
  const meta = await googleApiJson<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    accessToken
  );

  const sheetTitles = (meta.sheets ?? [])
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t));

  const activeSheetTitle =
    preferredTabName && sheetTitles.includes(preferredTabName)
      ? preferredTabName
      : sheetTitles[0] || '';

  let previewRows: string[][] = [];
  if (activeSheetTitle) {
    const encodedRange = encodeURIComponent(`'${activeSheetTitle}'!A1:H20`);
    const valuesRes = await googleApiJson<{ values?: string[][] }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodedRange}`,
      accessToken
    );
    previewRows = Array.isArray(valuesRes.values) ? valuesRes.values : [];
  }

  return {
    spreadsheetId: meta.spreadsheetId,
    title: meta.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: meta.spreadsheetUrl,
    sheetTitles,
    activeSheetTitle,
    previewRows,
  };
}

export async function appendDealSnapshotToSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  deal: WorkspaceDealSnapshot
): Promise<{ updatedRange: string }> {
  const cleanId = encodeURIComponent(spreadsheetId.trim());
  const encodedRange = encodeURIComponent(`'${sheetTitle}'!A1:H1`);
  const row = buildDealAppendRow(deal);
  const res = await googleApiJson<{ updates?: { updatedRange?: string } }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${cleanId}/values/${encodedRange}:append?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    }
  );
  return {
    updatedRange: res.updates?.updatedRange || `${sheetTitle}`,
  };
}

// ============================================================================
// Google Slides API (slides.googleapis.com)
// ============================================================================

export async function createInvestmentBovPresentation(
  accessToken: string,
  deal: WorkspaceDealSnapshot,
  audience: DeckAudience = 'bank_sba'
): Promise<SlideDeckSummary> {
  const labelPrefix =
    audience === 'bank_sba'
      ? 'SBA Bank Deck'
      : audience === 'investor_pitch'
        ? 'Investor Pitch Deck'
        : 'WashBizHub Deal Brief';
  const title = `${labelPrefix} — ${(deal.propertyLabel || deal.address || 'Laundromat Acquisition').slice(0, 56)}`;
  const created = await googleApiJson<{
    presentationId: string;
    title: string;
    slides?: Array<{ objectId: string }>;
  }>('https://slides.googleapis.com/v1/presentations', accessToken, {
    method: 'POST',
    body: JSON.stringify({ title }),
  });

  const firstSlideId = created.slides?.[0]?.objectId;
  if (!firstSlideId) {
    throw new Error('Google Slides created an empty presentation without an initial slide ID.');
  }

  const ts = Date.now();
  const requests = buildInvestmentDeckRequests({
    slideIds: [
      firstSlideId,
      `wbh_slide_fin_${ts}`,
      `wbh_slide_mkt_${ts}`,
      `wbh_slide_dd_${ts}`,
    ],
    deal,
    audience,
  });

  await googleApiJson(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(created.presentationId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    }
  );

  return getPresentationSummary(accessToken, created.presentationId);
}

export async function getPresentationSummary(
  accessToken: string,
  presentationId: string
): Promise<SlideDeckSummary> {
  const cleanId = encodeURIComponent(presentationId.trim());
  const data = await googleApiJson<{
    presentationId: string;
    title?: string;
    slides?: Array<{
      objectId: string;
      pageElements?: Array<{
        shape?: {
          text?: {
            textElements?: Array<{ textRun?: { content?: string } }>;
          };
        };
      }>;
    }>;
  }>(`https://slides.googleapis.com/v1/presentations/${cleanId}`, accessToken);

  const slides = data.slides ?? [];
  const slideTitles = slides.map((slide, idx) => {
    for (const el of slide.pageElements ?? []) {
      const text = (el.shape?.text?.textElements ?? [])
        .map((te) => te.textRun?.content ?? '')
        .join('')
        .trim();
      if (text) {
        return text.split('\n')[0].slice(0, 90);
      }
    }
    return `Slide ${idx + 1}`;
  });

  return {
    presentationId: data.presentationId,
    title: data.title || 'Untitled Presentation',
    url: `https://docs.google.com/presentation/d/${data.presentationId}/edit`,
    slideCount: slides.length,
    slideTitles,
  };
}

export async function appendMemoSummarySlide(
  accessToken: string,
  presentationId: string,
  deal: WorkspaceDealSnapshot
): Promise<SlideDeckSummary> {
  const cleanId = encodeURIComponent(presentationId.trim());
  const ts = Date.now();
  const slideId = `wbh_slide_append_${ts}`;
  const titleId = `wbh_append_title_${ts}`;
  const bodyId = `wbh_append_body_${ts}`;
  const dealTitle = deal.propertyLabel || deal.address || 'Subject Store';

  await googleApiJson(
    `https://slides.googleapis.com/v1/presentations/${cleanId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            createSlide: {
              objectId: slideId,
              slideLayoutReference: { predefinedLayout: 'BLANK' },
            },
          },
          {
            createShape: {
              objectId: titleId,
              shapeType: 'TEXT_BOX',
              elementProperties: {
                pageObjectId: slideId,
                size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 60, unit: 'PT' } },
                transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 36, unit: 'PT' },
              },
            },
          },
          {
            insertText: {
              objectId: titleId,
              insertionIndex: 0,
              text: `Updated Deal Snapshot: ${dealTitle}`,
            },
          },
          {
            createShape: {
              objectId: bodyId,
              shapeType: 'TEXT_BOX',
              elementProperties: {
                pageObjectId: slideId,
                size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 240, unit: 'PT' } },
                transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 112, unit: 'PT' },
              },
            },
          },
          {
            insertText: {
              objectId: bodyId,
              insertionIndex: 0,
              text: [
                `Synced ${new Date().toISOString().slice(0, 10)} via WashBizHub`,
                `CLEANBI™ Grade: ${deal.cleanbiGrade} (${deal.cleanbiScore}/100)`,
                `Asking Price: ${fmtUsd(deal.askingPrice)} | Target Offer: ${fmtUsd(deal.targetOfferPrice)}`,
                `SBA DSCR: ${deal.dscr.toFixed(2)}x | Annual SDE: ${fmtUsd(deal.annualSde)}`,
              ].join('\n'),
            },
          },
        ],
      }),
    }
  );

  return getPresentationSummary(accessToken, presentationId);
}

// ============================================================================
// Google Forms API (forms.googleapis.com)
// ============================================================================

export async function createSellerDiligenceForm(
  accessToken: string,
  dealLabel: string
): Promise<FormSummary> {
  const cleanLabel = (dealLabel.trim() || 'Subject Laundromat').slice(0, 60);
  const created = await googleApiJson<{
    formId: string;
    responderUri?: string;
    info?: { title?: string };
  }>('https://forms.googleapis.com/v1/forms', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      info: {
        title: `Seller Diligence Intake — ${cleanLabel}`,
        documentTitle: `WashBizHub Seller Intake - ${cleanLabel}`,
      },
    }),
  });

  const safeFormId = encodeURIComponent(created.formId.trim());
  await googleApiJson(`https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: buildSellerIntakeFormRequests(cleanLabel),
    }),
  });

  return getFormSummary(accessToken, created.formId);
}

export async function getFormSummary(accessToken: string, formId: string): Promise<FormSummary> {
  const safeFormId = encodeURIComponent(formId.trim());
  const form = await googleApiJson<{
    formId: string;
    info?: { title?: string; description?: string };
    responderUri?: string;
    linkedSheetId?: string;
    items?: Array<{ itemId?: string; title?: string }>;
  }>(`https://forms.googleapis.com/v1/forms/${safeFormId}`, accessToken);

  let responses: FormResponseSummary[] = [];
  try {
    const respData = await googleApiJson<{
      responses?: Array<{
        responseId: string;
        createTime?: string;
        lastSubmittedTime?: string;
        respondentEmail?: string;
        answers?: Record<
          string,
          { textAnswers?: { answers?: Array<{ value?: string }> } }
        >;
      }>;
    }>(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`, accessToken);

    responses = (respData.responses ?? []).map((r) => ({
      responseId: r.responseId,
      createTime: r.createTime || '',
      lastSubmittedTime: r.lastSubmittedTime || '',
      respondentEmail: r.respondentEmail,
      answers: Object.entries(r.answers ?? {}).map(([questionId, ans]) => ({
        questionId,
        value: (ans.textAnswers?.answers ?? [])
          .map((a) => a.value ?? '')
          .filter(Boolean)
          .join(', '),
      })),
    }));
  } catch {
    // Form may have zero responses or read-only permissions on body only
    responses = [];
  }

  return {
    formId: form.formId,
    title: form.info?.title || 'Untitled Form',
    description: form.info?.description || '',
    responderUri: form.responderUri || `https://docs.google.com/forms/d/${form.formId}/viewform`,
    linkedSheetId: form.linkedSheetId,
    questions: (form.items ?? []).map((item, idx) => ({
      itemId: item.itemId || `item_${idx}`,
      title: item.title || `Question ${idx + 1}`,
    })),
    responses,
  };
}

export async function appendCustomQuestionToForm(
  accessToken: string,
  formId: string,
  questionTitle: string,
  insertIndex: number
): Promise<FormSummary> {
  const safeFormId = encodeURIComponent(formId.trim());
  await googleApiJson(`https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          createItem: {
            item: {
              title: questionTitle.trim(),
              questionItem: {
                question: {
                  required: false,
                  textQuestion: { paragraph: true },
                },
              },
            },
            location: { index: Math.max(0, insertIndex) },
          },
        },
      ],
    }),
  });
  return getFormSummary(accessToken, formId);
}

// ============================================================================
// Google Calendar & Google Meet APIs
// ============================================================================

export async function listUpcomingCalendarEvents(
  accessToken: string
): Promise<CalendarEventSummary[]> {
  const timeMin = encodeURIComponent(new Date().toISOString());
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=12&timeMin=${timeMin}`;
  const data = await googleApiJson<{
    items?: Array<{
      id: string;
      summary?: string;
      description?: string;
      location?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      htmlLink?: string;
      hangoutLink?: string;
    }>;
  }>(url, accessToken);

  return (data.items ?? []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled Event)',
    description: ev.description,
    location: ev.location,
    startIso: ev.start?.dateTime || ev.start?.date || '',
    endIso: ev.end?.dateTime || ev.end?.date || '',
    htmlLink: ev.htmlLink,
    hangoutLink: ev.hangoutLink,
  }));
}

export async function queryCalendarFreeBusy(
  accessToken: string,
  timeMinIso: string,
  timeMaxIso: string
): Promise<CalendarBusySlot[]> {
  const data = await googleApiJson<{
    calendars?: {
      primary?: {
        busy?: CalendarBusySlot[];
      };
    };
  }>('https://www.googleapis.com/calendar/v3/freeBusy', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      timeMin: timeMinIso,
      timeMax: timeMaxIso,
      items: [{ id: 'primary' }],
    }),
  });
  return Array.isArray(data.calendars?.primary?.busy)
    ? data.calendars!.primary!.busy!
    : [];
}

export async function createMeetSpace(
  accessToken: string,
  accessType: 'OPEN' | 'TRUSTED' = 'TRUSTED'
): Promise<MeetSpaceSummary> {
  const space = await googleApiJson<{
    name: string;
    meetingUri?: string;
    meetingCode?: string;
    config?: { accessType?: string };
  }>('https://meet.googleapis.com/v2/spaces', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      config: { accessType },
    }),
  });

  return {
    name: space.name,
    meetingUri: space.meetingUri || '',
    meetingCode: space.meetingCode || '',
    accessType: space.config?.accessType || accessType,
  };
}

export async function updateMeetSpaceAccess(
  accessToken: string,
  spaceName: string,
  accessType: 'OPEN' | 'TRUSTED'
): Promise<MeetSpaceSummary> {
  const cleanName = spaceName.trim().replace(/^\/+/, '');
  const space = await googleApiJson<{
    name: string;
    meetingUri?: string;
    meetingCode?: string;
    config?: { accessType?: string };
  }>(`https://meet.googleapis.com/v2/${cleanName}?updateMask=config.accessType`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify({
      config: { accessType },
    }),
  });
  return {
    name: space.name,
    meetingUri: space.meetingUri || '',
    meetingCode: space.meetingCode || '',
    accessType: space.config?.accessType || accessType,
  };
}

export async function createDealCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    location: string;
    description: string;
    startIso: string;
    endIso: string;
    attendeeEmail?: string;
    attachGoogleMeet?: boolean;
  }
): Promise<CalendarEventSummary> {
  const conferenceParam = params.attachGoogleMeet ? '?conferenceDataVersion=1' : '';
  const body: Record<string, unknown> = {
    summary: params.summary.trim(),
    location: params.location.trim(),
    description: params.description.trim(),
    start: { dateTime: params.startIso },
    end: { dateTime: params.endIso },
  };

  if (params.attendeeEmail && params.attendeeEmail.includes('@')) {
    body.attendees = [{ email: params.attendeeEmail.trim() }];
  }

  if (params.attachGoogleMeet) {
    body.conferenceData = {
      createRequest: {
        requestId: `wbh-meet-${Date.now()}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  const created = await googleApiJson<{
    id: string;
    summary?: string;
    description?: string;
    location?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
    htmlLink?: string;
    hangoutLink?: string;
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events${conferenceParam}`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );

  return {
    id: created.id,
    summary: created.summary || params.summary,
    description: created.description,
    location: created.location,
    startIso: created.start?.dateTime || params.startIso,
    endIso: created.end?.dateTime || params.endIso,
    htmlLink: created.htmlLink,
    hangoutLink: created.hangoutLink,
  };
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<void> {
  const safeId = encodeURIComponent(eventId.trim());
  await googleApiJson<Record<string, never>>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${safeId}`,
    accessToken,
    { method: 'DELETE' }
  );
}
