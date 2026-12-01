import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDealAppendRow,
  buildDealProFormaSheetRows,
  buildInvestmentDeckRequests,
  buildSellerIntakeFormRequests,
  createDealCalendarEvent,
  createDealDriveFolder,
  createMeetSpace,
  fetchSpreadsheetSummary,
  getFormSummary,
  moveFileToDriveFolder,
  queryCalendarFreeBusy,
  type WorkspaceDealSnapshot,
} from './googleWorkspaceApi';

const SAMPLE_DEAL: WorkspaceDealSnapshot = {
  propertyLabel: 'Oak Lawn Coin Laundry',
  address: '2100 Ross Ave, Dallas, TX 75201',
  cleanbiGrade: 'A',
  cleanbiScore: 89,
  askingPrice: 685000,
  annualGrossRevenue: 432000,
  monthlyRent: 4800,
  annualSde: 192000,
  annualEbitda: 158000,
  dscr: 1.44,
  targetOfferPrice: 640000,
  maxSbaOfferPrice: 710000,
  adjustedMultiple: 3.57,
  cashToClose: 145000,
  yearOneNetCashFlow: 68500,
  renterDensityPct: 67.4,
  medianIncome: 58000,
  competitors15Mi: 4,
};

test('buildDealProFormaSheetRows formats underwriting table with CLEANBI and DSCR status', () => {
  const rows = buildDealProFormaSheetRows(SAMPLE_DEAL);
  assert.ok(rows.length >= 16);
  assert.equal(rows[0][1], 'Oak Lawn Coin Laundry');
  assert.equal(rows[1][3], 'A (89/100)');
  const dscrRow = rows.find((r) => r[0] === 'Debt Service Coverage Ratio (DSCR)');
  assert.ok(dscrRow);
  assert.equal(dscrRow[1], '1.44x');
  assert.equal(dscrRow[3], 'PASS (>= 1.25x)');

  const appendRow = buildDealAppendRow(SAMPLE_DEAL);
  assert.equal(appendRow[1], 'Oak Lawn Coin Laundry');
  assert.equal(appendRow[5], '1.44x');
});

test('buildInvestmentDeckRequests tailors bank_sba and investor_pitch decks using dynamic slideIds', () => {
  const bankRequests = buildInvestmentDeckRequests({
    slideIds: ['p_initial', 's2', 's3', 's4'],
    deal: SAMPLE_DEAL,
    audience: 'bank_sba',
  });
  const bankSerialized = JSON.stringify(bankRequests);
  assert.ok(bankSerialized.includes('SBA 7(a) Lender Credit Memo: Oak Lawn Coin Laundry'));
  assert.ok(bankSerialized.includes('MEETS 1.25x SBA Credit Floor'));
  assert.ok(bankSerialized.includes('"pageObjectId":"p_initial"'));
  assert.ok(bankSerialized.includes('"objectId":"s2"'));

  const investorRequests = buildInvestmentDeckRequests({
    slideIds: ['p_initial', 's2', 's3', 's4'],
    deal: SAMPLE_DEAL,
    audience: 'investor_pitch',
  });
  const investorSerialized = JSON.stringify(investorRequests);
  assert.ok(investorSerialized.includes('Investor Equity Memorandum: Oak Lawn Coin Laundry'));
  assert.ok(investorSerialized.includes('Cash Flow Yield, Equity Stack & Return Profile'));
});

test('buildSellerIntakeFormRequests builds 5 diligence items plus form description', () => {
  const reqs = buildSellerIntakeFormRequests('Oak Lawn Coin Laundry');
  assert.equal(reqs.length, 6);
  const infoReq = reqs[0] as { updateFormInfo?: { info?: { description?: string } } };
  assert.ok(infoReq.updateFormInfo?.info?.description?.includes('Oak Lawn Coin Laundry'));
});

test('fetchSpreadsheetSummary discovers dynamic tab name instead of hardcoding Sheet1', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    calledUrls.push(url);
    if (url.includes('fields=spreadsheetId,spreadsheetUrl')) {
      return new Response(
        JSON.stringify({
          spreadsheetId: 'sheet-123',
          spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/sheet-123/edit',
          properties: { title: 'Oak Lawn Underwriting' },
          sheets: [{ properties: { title: 'Store Pro Forma' } }],
        }),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify({
        values: [['Metric', 'Amount'], ['DSCR', '1.44x']],
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  try {
    const summary = await fetchSpreadsheetSummary('tok-abc', 'sheet-123');
    assert.equal(summary.activeSheetTitle, 'Store Pro Forma');
    assert.equal(summary.sheetTitles[0], 'Store Pro Forma');
    assert.equal(calledUrls.length, 2);
    assert.ok(calledUrls[1].includes(encodeURIComponent("'Store Pro Forma'!A1:H20")));
    assert.ok(!calledUrls[1].includes('Sheet1'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('getFormSummary URL-encodes formId on form and responses fetches', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    calledUrls.push(url);
    if (url.endsWith('/responses')) {
      return new Response(JSON.stringify({ responses: [] }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        formId: 'form/with spaces?1',
        info: { title: 'Seller Intake' },
        items: [{ itemId: 'q1', title: 'Water Bills' }],
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  try {
    const summary = await getFormSummary('tok-abc', ' form/with spaces?1 ');
    assert.equal(summary.title, 'Seller Intake');
    assert.equal(calledUrls[0], 'https://forms.googleapis.com/v1/forms/form%2Fwith%20spaces%3F1');
    assert.equal(
      calledUrls[1],
      'https://forms.googleapis.com/v1/forms/form%2Fwith%20spaces%3F1/responses'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Calendar event with Meet, Calendar freeBusy, Meet space creation, and Drive folder filing hit expected endpoints', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: string }> = [];

  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const body = typeof init?.body === 'string' ? init.body : undefined;
    calls.push({ url, method, body });

    if (url.includes('/calendar/v3/freeBusy')) {
      return new Response(
        JSON.stringify({
          calendars: { primary: { busy: [{ start: '2026-12-01T15:00:00Z', end: '2026-12-01T16:00:00Z' }] } },
        }),
        { status: 200 }
      );
    }
    if (url.includes('/calendar/v3/calendars/primary/events')) {
      return new Response(
        JSON.stringify({
          id: 'evt-1',
          summary: 'Consulting Call',
          hangoutLink: 'https://meet.google.com/abc-defg-hij',
        }),
        { status: 200 }
      );
    }
    if (url === 'https://meet.googleapis.com/v2/spaces') {
      return new Response(
        JSON.stringify({
          name: 'spaces/xyz',
          meetingUri: 'https://meet.google.com/xyz-1234-567',
          meetingCode: 'xyz-1234-567',
          config: { accessType: 'TRUSTED' },
        }),
        { status: 200 }
      );
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink')) {
      return new Response(
        JSON.stringify({
          id: 'folder-99',
          name: 'WashBizHub Deal Room — Oak Lawn Coin Laundry',
          webViewLink: 'https://drive.google.com/drive/folders/folder-99',
        }),
        { status: 200 }
      );
    }
    if (method === 'GET' && url.includes('?fields=parents')) {
      return new Response(JSON.stringify({ parents: ['root-1'] }), { status: 200 });
    }
    return new Response(
      JSON.stringify({ id: 'file-1', name: 'Deal Sheet', mimeType: 'application/vnd.google-apps.spreadsheet', parents: ['folder-99'] }),
      { status: 200 }
    );
  }) as typeof fetch;

  try {
    const busy = await queryCalendarFreeBusy('tok', '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z');
    assert.equal(busy.length, 1);

    const evt = await createDealCalendarEvent('tok', {
      summary: 'Consulting Call',
      location: 'Google Meet',
      description: 'Review DSCR',
      startIso: '2026-12-01T17:00:00Z',
      endIso: '2026-12-01T17:45:00Z',
      attachGoogleMeet: true,
    });
    assert.equal(evt.hangoutLink, 'https://meet.google.com/abc-defg-hij');
    assert.ok(calls[1].url.includes('conferenceDataVersion=1'));

    const space = await createMeetSpace('tok', 'TRUSTED');
    assert.equal(space.meetingCode, 'xyz-1234-567');

    const folder = await createDealDriveFolder('tok', 'Oak Lawn Coin Laundry');
    assert.equal(folder.id, 'folder-99');

    const moved = await moveFileToDriveFolder('tok', 'file-1', 'folder-99');
    assert.deepEqual(moved.parents, ['folder-99']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
