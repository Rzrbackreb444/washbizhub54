import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYSIS_THEME_PALETTES,
  buildAnalysisExportCsv,
  buildAnalysisExportFilename,
  buildAnalysisExportHtml,
  buildAnalysisExportPdfBytes,
  type AnalysisExportDocument,
} from './analysisExportEngine';
import { parseCsvRows } from '../engines/portfolio-csv';

const SAMPLE_DOC: AnalysisExportDocument = {
  theme: 'cleanbi',
  kicker: 'CLEANBI™ Location Intelligence Report',
  title: '2100 Ross Ave, Dallas, TX 75201',
  subtitle: 'Upper-Middle market tier · 2,400 sq ft facility · High Opportunity',
  generatedAtIso: '2026-06-15T12:00:00.000Z',
  filenameSlug: 'cleanbi-analysis-2100 Ross Ave, Dallas TX!',
  heroScore: {
    value: '86/100',
    caption: 'Grade A-',
    sublabel: 'Gold Mine Zone',
    tone: 'positive',
  },
  verdict: {
    label: 'CLEANBI™ Verdict — Grade A- (High Opportunity)',
    summary: 'Strong renter density and manageable competitor saturation within 1.5 miles.',
    nextMove: 'Verify 12 months of municipal water bills before issuing an LOI.',
    tone: 'positive',
  },
  kpis: [
    { label: 'CLEANBI Score', value: '86 / 100', subtext: 'Grade A-', tone: 'positive' },
    { label: 'Median Income', value: '$64,000', subtext: 'Catchment band' },
    { label: 'Est. Valuation', value: '$540,000', subtext: '$485k – $595k', tone: 'positive' },
    { label: 'Data Confidence', value: '82%', subtext: 'Lender-Track' },
  ],
  bars: [
    {
      label: 'Renter Density (42% wt)',
      valueLabel: '+18 / 22 pts',
      percent: 82,
      note: '61% renter-occupied households',
      tone: 'positive',
    },
    {
      label: 'Competition Radius (23% wt)',
      valueLabel: '+8 / 12 pts',
      percent: 67,
      note: '2 rivals within 1.5 miles',
      tone: 'warning',
    },
  ],
  sections: [
    {
      type: 'table',
      title: 'Projected Store Financial Profile',
      columns: ['Financial Metric', 'Conservative', 'Base Estimate', 'Upside'],
      rows: [
        ['Annual Gross Revenue', '$320,000', '$365,000', '$410,000'],
        ['Estimated Valuation', '$485,000', '$540,000', '$595,000'],
      ],
    },
    {
      type: 'checklist',
      title: 'Due Diligence Next Steps',
      items: ['Pull 12 months municipal water bills', 'Inspect lease assignment clause'],
    },
  ],
};

test('buildAnalysisExportFilename generates clean slugs and ISO date stamps', () => {
  assert.equal(
    buildAnalysisExportFilename(SAMPLE_DOC, 'pdf'),
    'washbizhub-cleanbi-analysis-2100-ross-ave-dallas-tx-2026-06-15.pdf'
  );
  assert.equal(
    buildAnalysisExportFilename(SAMPLE_DOC, 'html'),
    'washbizhub-cleanbi-analysis-2100-ross-ave-dallas-tx-2026-06-15.html'
  );
});

test('buildAnalysisExportPdfBytes generates valid multi-object PDF 1.4 binary with theme layout', () => {
  const bytes = buildAnalysisExportPdfBytes(SAMPLE_DOC);
  const text = new TextDecoder().decode(bytes);
  assert.ok(bytes.byteLength > 1000, 'PDF binary should contain full vector content');
  assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF should begin with valid PDF 1.4 header');
  assert.ok(text.includes('%%EOF'), 'PDF should end with EOF trailer');
  assert.ok(text.includes('2100 Ross Ave, Dallas, TX 75201'));
  assert.ok(text.includes('86/100'));
  assert.ok(text.includes('Projected Store Financial Profile'));
});

test('buildAnalysisExportHtml embeds matching analysis theme colors and strictly escapes XSS payloads', () => {
  const maliciousDoc: AnalysisExportDocument = {
    ...SAMPLE_DOC,
    theme: 'water_audit',
    title: '<script>alert("xss")</script> Water Audit',
    kpis: [{ label: 'Formula', value: '=CMD()', subtext: '<img src=x onerror=alert(1)>' }],
  };
  const html = buildAnalysisExportHtml(maliciousDoc);
  assert.ok(html.includes(ANALYSIS_THEME_PALETTES.water_audit.accentHex));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>alert'));
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
});

test('buildAnalysisExportCsv exports KPIs, factor bars, and tables while neutralizing formula injection', () => {
  const csv = buildAnalysisExportCsv({
    ...SAMPLE_DOC,
    kpis: [
      { label: 'Phone Note', value: '+1-555-0199', subtext: '=SUM(A1:A2)' },
    ],
  });
  const rows = parseCsvRows(csv);
  const phoneRow = rows.find((r) => r[0] === 'Phone Note');
  assert.ok(phoneRow, 'CSV should include KPI row');
  assert.equal(phoneRow[1], "'+1-555-0199");
  assert.equal(phoneRow[2], "'=SUM(A1:A2)");
  assert.ok(rows.some((r) => r[0] === 'Renter Density (42% wt)'));
  assert.ok(rows.some((r) => r[0] === 'Annual Gross Revenue'));
});
