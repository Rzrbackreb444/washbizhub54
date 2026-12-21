/**
 * WashBizHub Universal Branded Analysis Export Engine
 *
 * Generates aesthetically tailored, analysis-matched exports from any WashBizHub
 * analysis view (CLEANBI™, Water-Bill Audit, Lease Red-Flag Scorer, Side-by-Side
 * Store Comparison, Service Guy Diagnostics, and My Stores Portfolio Analysis):
 *  1. Pure TypeScript PDF 1.4 vector report (`buildAnalysisExportPdfBytes`)
 *  2. Standalone, print-ready styled HTML report (`buildAnalysisExportHtml`)
 *  3. Excel-safe, formula-sanitized CSV breakdown (`buildAnalysisExportCsv`)
 */

import { sanitizeCsvCell } from '../engines/portfolio-csv';

export type AnalysisExportTheme =
  | 'cleanbi'
  | 'water_audit'
  | 'lease_audit'
  | 'store_comparison'
  | 'diagnostics'
  | 'portfolio';

export type AnalysisSemanticTone = 'positive' | 'warning' | 'danger' | 'neutral';

export interface AnalysisExportHeroScore {
  value: string;
  caption: string;
  sublabel?: string;
  tone?: AnalysisSemanticTone;
}

export interface AnalysisExportVerdict {
  label: string;
  summary: string;
  nextMove?: string;
  tone: AnalysisSemanticTone;
}

export interface AnalysisExportKpi {
  label: string;
  value: string;
  subtext?: string;
  tone?: AnalysisSemanticTone;
}

export interface AnalysisExportBar {
  label: string;
  valueLabel: string;
  /** 0..100 fill percentage */
  percent: number;
  note?: string;
  tone?: AnalysisSemanticTone;
}

export type AnalysisExportSection =
  | {
      type: 'table';
      title: string;
      subtitle?: string;
      columns: string[];
      rows: string[][];
    }
  | {
      type: 'callout_grid';
      title: string;
      subtitle?: string;
      items: Array<{
        label: string;
        body: string;
        badge?: string;
        tone?: AnalysisSemanticTone;
      }>;
    }
  | {
      type: 'checklist';
      title: string;
      subtitle?: string;
      items: string[];
    };

export interface AnalysisExportDocument {
  theme: AnalysisExportTheme;
  kicker: string;
  title: string;
  subtitle?: string;
  generatedAtIso?: string;
  filenameSlug: string;
  heroScore?: AnalysisExportHeroScore;
  verdict?: AnalysisExportVerdict;
  kpis: AnalysisExportKpi[];
  bars?: AnalysisExportBar[];
  sections?: AnalysisExportSection[];
  footerNote?: string;
}

export interface AnalysisThemePalette {
  label: string;
  headerBg: string;
  headerBgRgb: [number, number, number];
  accentHex: string;
  accentRgb: [number, number, number];
  secondaryHex: string;
  secondaryRgb: [number, number, number];
  tintBg: string;
  tintBorder: string;
}

export const ANALYSIS_THEME_PALETTES: Record<AnalysisExportTheme, AnalysisThemePalette> = {
  cleanbi: {
    label: 'CLEANBI™ Intelligence',
    headerBg: '#0A1628',
    headerBgRgb: [10, 22, 40],
    accentHex: '#1B7A78',
    accentRgb: [27, 122, 120],
    secondaryHex: '#C8A661',
    secondaryRgb: [200, 166, 97],
    tintBg: '#F0FDFA',
    tintBorder: '#99F6E4',
  },
  water_audit: {
    label: 'Water-Bill Forensic Audit',
    headerBg: '#0A1628',
    headerBgRgb: [10, 22, 40],
    accentHex: '#2BB5B2',
    accentRgb: [43, 181, 178],
    secondaryHex: '#C8A661',
    secondaryRgb: [200, 166, 97],
    tintBg: '#ECFEFF',
    tintBorder: '#A5F3FC',
  },
  lease_audit: {
    label: 'Lease Bankability & Redline',
    headerBg: '#1B365D',
    headerBgRgb: [27, 54, 93],
    accentHex: '#2BB3A3',
    accentRgb: [43, 179, 163],
    secondaryHex: '#C8A661',
    secondaryRgb: [200, 166, 97],
    tintBg: '#F8FAFC',
    tintBorder: '#CBD5E1',
  },
  store_comparison: {
    label: 'Head-to-Head Comparison',
    headerBg: '#0A1628',
    headerBgRgb: [10, 22, 40],
    accentHex: '#C8A661',
    accentRgb: [200, 166, 97],
    secondaryHex: '#1B7A78',
    secondaryRgb: [27, 122, 120],
    tintBg: '#FFFBEB',
    tintBorder: '#FDE68A',
  },
  diagnostics: {
    label: 'Service Guy Technical Brief',
    headerBg: '#0A1628',
    headerBgRgb: [10, 22, 40],
    accentHex: '#C8A661',
    accentRgb: [200, 166, 97],
    secondaryHex: '#334155',
    secondaryRgb: [51, 65, 85],
    tintBg: '#F8FAFC',
    tintBorder: '#CBD5E1',
  },
  portfolio: {
    label: 'My Stores Portfolio Brief',
    headerBg: '#0A1628',
    headerBgRgb: [10, 22, 40],
    accentHex: '#C8A661',
    accentRgb: [200, 166, 97],
    secondaryHex: '#1B7A78',
    secondaryRgb: [27, 122, 120],
    tintBg: '#F8FAFC',
    tintBorder: '#CBD5E1',
  },
};

export function sanitizeAnalysisFileSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return cleaned || 'analysis-report';
}

export function formatAnalysisDateDisplay(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function buildAnalysisExportFilename(
  doc: Pick<AnalysisExportDocument, 'filenameSlug' | 'generatedAtIso'>,
  ext: 'pdf' | 'html' | 'csv'
): string {
  const stamp = (doc.generatedAtIso || new Date().toISOString()).slice(0, 10);
  return `washbizhub-${sanitizeAnalysisFileSlug(doc.filenameSlug)}-${stamp}.${ext}`;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toneHex(tone: AnalysisSemanticTone | undefined, fallback: string): string {
  if (tone === 'positive') return '#047857';
  if (tone === 'warning') return '#B45309';
  if (tone === 'danger') return '#B91C1C';
  return fallback;
}

function toneBgHex(tone: AnalysisSemanticTone | undefined): string {
  if (tone === 'positive') return '#ECFDF5';
  if (tone === 'warning') return '#FFFBEB';
  if (tone === 'danger') return '#FEF2F2';
  return '#F8FAFC';
}

function toneBorderHex(tone: AnalysisSemanticTone | undefined): string {
  if (tone === 'positive') return '#A7F3D0';
  if (tone === 'warning') return '#FDE68A';
  if (tone === 'danger') return '#FECACA';
  return '#E2E8F0';
}

function toneRgb(
  tone: AnalysisSemanticTone | undefined,
  fallback: [number, number, number]
): [number, number, number] {
  if (tone === 'positive') return [4, 120, 87];
  if (tone === 'warning') return [180, 83, 9];
  if (tone === 'danger') return [185, 28, 28];
  return fallback;
}

/**
 * Generates a standalone, print-ready, XSS-safe HTML document whose visual hierarchy,
 * color accents, KPI tiles, factor bars, and tables match the source analysis UI.
 */
export function buildAnalysisExportHtml(doc: AnalysisExportDocument): string {
  const palette = ANALYSIS_THEME_PALETTES[doc.theme];
  const dateDisplay = formatAnalysisDateDisplay(doc.generatedAtIso);
  const heroScoreHtml = doc.heroScore
    ? `<div class="hero-score" style="border-color:${escapeHtml(
        toneHex(doc.heroScore.tone, palette.secondaryHex)
      )};">
         <div class="hero-score-val" style="color:${escapeHtml(
           doc.heroScore.tone === 'danger'
             ? '#FCA5A5'
             : doc.heroScore.tone === 'warning'
               ? '#FCD34D'
               : doc.heroScore.tone === 'positive'
                 ? '#6EE7B7'
                 : palette.secondaryHex
         )};">${escapeHtml(doc.heroScore.value)}</div>
         <div class="hero-score-cap">${escapeHtml(doc.heroScore.caption)}</div>
         ${
           doc.heroScore.sublabel
             ? `<div class="hero-score-sub">${escapeHtml(doc.heroScore.sublabel)}</div>`
             : ''
         }
       </div>`
    : '';

  const verdictHtml = doc.verdict
    ? `<section class="verdict" style="background:${toneBgHex(
        doc.verdict.tone
      )};border-color:${toneBorderHex(doc.verdict.tone)};">
         <div class="verdict-label" style="color:${toneHex(
           doc.verdict.tone,
           palette.headerBg
         )};">${escapeHtml(doc.verdict.label)}</div>
         <p class="verdict-summary">${escapeHtml(doc.verdict.summary)}</p>
         ${
           doc.verdict.nextMove
             ? `<p class="verdict-next"><strong>Recommended Next Move:</strong> ${escapeHtml(
                 doc.verdict.nextMove
               )}</p>`
             : ''
         }
       </section>`
    : '';

  const kpisHtml =
    doc.kpis.length > 0
      ? `<section class="kpi-grid">${doc.kpis
          .map(
            (kpi) => `<div class="kpi-card">
              <div class="kpi-label">${escapeHtml(kpi.label)}</div>
              <div class="kpi-value" style="color:${toneHex(
                kpi.tone,
                '#0A1628'
              )};">${escapeHtml(kpi.value)}</div>
              ${kpi.subtext ? `<div class="kpi-sub">${escapeHtml(kpi.subtext)}</div>` : ''}
            </div>`
          )
          .join('')}</section>`
      : '';

  const barsHtml =
    doc.bars && doc.bars.length > 0
      ? `<section class="panel">
           <h2 class="section-title">Weighted Factor Breakdown</h2>
           <div class="bars-list">${doc.bars
             .map((bar) => {
               const clamped = Math.max(0, Math.min(100, Math.round(bar.percent)));
               const barColor = toneHex(bar.tone, palette.accentHex);
               return `<div class="bar-item">
                 <div class="bar-head">
                   <span class="bar-label">${escapeHtml(bar.label)}</span>
                   <span class="bar-val">${escapeHtml(bar.valueLabel)}</span>
                 </div>
                 <div class="bar-track"><div class="bar-fill" style="width:${clamped}%;background:${barColor};"></div></div>
                 ${bar.note ? `<div class="bar-note">${escapeHtml(bar.note)}</div>` : ''}
               </div>`;
             })
             .join('')}</div>
         </section>`
      : '';

  const sectionsHtml = (doc.sections ?? [])
    .map((section) => {
      if (section.type === 'table') {
        const thead = `<tr>${section.columns
          .map((col) => `<th>${escapeHtml(col)}</th>`)
          .join('')}</tr>`;
        const tbody = section.rows
          .map(
            (row) =>
              `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`
          )
          .join('');
        return `<section class="panel">
          <h2 class="section-title">${escapeHtml(section.title)}</h2>
          ${section.subtitle ? `<p class="section-sub">${escapeHtml(section.subtitle)}</p>` : ''}
          <div class="table-wrap"><table><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>
        </section>`;
      }

      if (section.type === 'callout_grid') {
        return `<section class="panel">
          <h2 class="section-title">${escapeHtml(section.title)}</h2>
          ${section.subtitle ? `<p class="section-sub">${escapeHtml(section.subtitle)}</p>` : ''}
          <div class="callout-grid">${section.items
            .map(
              (item) => `<div class="callout-card" style="background:${toneBgHex(
                item.tone
              )};border-color:${toneBorderHex(item.tone)};">
                <div class="callout-head">
                  <span class="callout-label">${escapeHtml(item.label)}</span>
                  ${
                    item.badge
                      ? `<span class="callout-badge" style="color:${toneHex(
                          item.tone,
                          palette.headerBg
                        )};">${escapeHtml(item.badge)}</span>`
                      : ''
                  }
                </div>
                <p class="callout-body">${escapeHtml(item.body)}</p>
              </div>`
            )
            .join('')}</div>
        </section>`;
      }

      return `<section class="panel">
        <h2 class="section-title">${escapeHtml(section.title)}</h2>
        ${section.subtitle ? `<p class="section-sub">${escapeHtml(section.subtitle)}</p>` : ''}
        <ol class="checklist">${section.items
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join('')}</ol>
      </section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(doc.title)} — WashBizHub Analysis Report</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px 20px;
    background: #F1F5F9;
    color: #0A1628;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Plus Jakarta Sans", Helvetica, Arial, sans-serif;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet {
    max-width: 900px;
    margin: 0 auto;
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 12px;
    overflow: hidden;
    box-shadow: 0 18px 40px -24px rgba(10, 22, 40, 0.28);
  }
  .accent-bar { height: 5px; background: linear-gradient(90deg, ${palette.accentHex}, ${palette.secondaryHex}); }
  .header {
    background: ${palette.headerBg};
    color: #FFFFFF;
    padding: 28px 32px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }
  .brand-row {
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: ${palette.secondaryHex};
    font-weight: 700;
  }
  .title { margin: 6px 0 0; font-size: 24px; font-weight: 800; line-height: 1.2; color: #FFFFFF; }
  .subtitle { margin: 6px 0 0; font-size: 13px; color: #CBD5E1; max-width: 580px; }
  .hero-score {
    min-width: 148px;
    padding: 14px 18px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,0.2);
    background: rgba(255,255,255,0.06);
    text-align: center;
  }
  .hero-score-val { font-size: 28px; font-weight: 800; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; line-height: 1.1; }
  .hero-score-cap { margin-top: 4px; font-size: 11px; font-weight: 700; color: #FFFFFF; }
  .hero-score-sub { margin-top: 2px; font-size: 11px; color: #94A3B8; }
  .body { padding: 28px 32px; display: flex; flex-direction: column; gap: 22px; }
  .verdict { border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px 18px; }
  .verdict-label { font-size: 13px; font-weight: 800; margin-bottom: 4px; }
  .verdict-summary { margin: 0; font-size: 13px; color: #1E293B; }
  .verdict-next { margin: 8px 0 0; font-size: 12px; color: #334155; }
  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; }
  .kpi-card { border: 1px solid #E2E8F0; border-radius: 8px; padding: 14px 16px; background: #FFFFFF; }
  .kpi-label { font-size: 11px; font-weight: 600; color: #64748B; }
  .kpi-value { margin-top: 6px; font-size: 20px; font-weight: 800; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .kpi-sub { margin-top: 4px; font-size: 11px; color: #64748B; }
  .panel { border: 1px solid #E2E8F0; border-radius: 10px; padding: 18px 20px; background: #FFFFFF; }
  .section-title { margin: 0; font-size: 14px; font-weight: 800; color: #0A1628; }
  .section-sub { margin: 4px 0 0; font-size: 12px; color: #64748B; }
  .bars-list { margin-top: 14px; display: flex; flex-direction: column; gap: 12px; }
  .bar-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: 12px; }
  .bar-label { font-weight: 600; color: #0A1628; }
  .bar-val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; color: #0A1628; }
  .bar-track { margin-top: 5px; height: 7px; background: #E2E8F0; border-radius: 999px; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 999px; }
  .bar-note { margin-top: 4px; font-size: 11px; color: #64748B; }
  .table-wrap { margin-top: 12px; overflow-x: auto; border: 1px solid #E2E8F0; border-radius: 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; text-align: left; }
  thead th { background: #F8FAFC; color: #475569; font-weight: 700; padding: 10px 12px; border-bottom: 1px solid #E2E8F0; }
  tbody td { padding: 9px 12px; border-bottom: 1px solid #F1F5F9; color: #1E293B; vertical-align: top; }
  tbody tr:last-child td { border-bottom: none; }
  .callout-grid { margin-top: 12px; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
  .callout-card { border: 1px solid #E2E8F0; border-radius: 8px; padding: 12px 14px; }
  .callout-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 4px; }
  .callout-label { font-size: 12px; font-weight: 700; color: #0A1628; }
  .callout-badge { font-size: 11px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .callout-body { margin: 0; font-size: 12px; color: #334155; }
  .checklist { margin: 12px 0 0; padding-left: 20px; font-size: 12px; color: #1E293B; display: flex; flex-direction: column; gap: 6px; }
  .footer {
    padding: 16px 32px;
    background: #F8FAFC;
    border-top: 1px solid #E2E8F0;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 10px;
    font-size: 11px;
    color: #64748B;
  }
  @media print {
    body { background: #FFFFFF; padding: 0; }
    .sheet { box-shadow: none; border: none; border-radius: 0; max-width: 100%; }
    .panel, .kpi-card, .verdict { break-inside: avoid; }
  }
</style>
</head>
<body>
  <article class="sheet">
    <div class="accent-bar"></div>
    <header class="header">
      <div>
        <div class="brand-row">WashBizHub · ${escapeHtml(doc.kicker)}</div>
        <h1 class="title">${escapeHtml(doc.title)}</h1>
        ${doc.subtitle ? `<p class="subtitle">${escapeHtml(doc.subtitle)}</p>` : ''}
      </div>
      ${heroScoreHtml}
    </header>
    <main class="body">
      ${verdictHtml}
      ${kpisHtml}
      ${barsHtml}
      ${sectionsHtml}
    </main>
    <footer class="footer">
      <span>${escapeHtml(
        doc.footerNote ||
          'Prepared by WashBizHub Institutional Analytics — Verify all figures with primary tax returns, utility bills, and lease documents.'
      )}</span>
      <span>Generated ${escapeHtml(dateDisplay)}</span>
    </footer>
  </article>
</body>
</html>`;
}

/**
 * Generates an Excel-safe, formula-sanitized CSV summary of any AnalysisExportDocument.
 */
export function buildAnalysisExportCsv(doc: AnalysisExportDocument): string {
  const lines: string[] = [];
  const pushRow = (cells: string[]) => {
    lines.push(cells.map(sanitizeCsvCell).join(','));
  };

  pushRow(['WashBizHub Analysis Report', doc.kicker]);
  pushRow(['Title', doc.title]);
  if (doc.subtitle) pushRow(['Summary', doc.subtitle]);
  pushRow(['Generated', formatAnalysisDateDisplay(doc.generatedAtIso)]);
  if (doc.heroScore) {
    pushRow([doc.heroScore.caption, doc.heroScore.value, doc.heroScore.sublabel ?? '']);
  }
  if (doc.verdict) {
    pushRow(['Verdict', doc.verdict.label, doc.verdict.summary]);
    if (doc.verdict.nextMove) {
      pushRow(['Recommended Next Move', doc.verdict.nextMove]);
    }
  }

  if (doc.kpis.length > 0) {
    pushRow([]);
    pushRow(['Key Metric', 'Value', 'Context']);
    for (const kpi of doc.kpis) {
      pushRow([kpi.label, kpi.value, kpi.subtext ?? '']);
    }
  }

  if (doc.bars && doc.bars.length > 0) {
    pushRow([]);
    pushRow(['Factor', 'Score / Value', 'Percent', 'Notes']);
    for (const bar of doc.bars) {
      pushRow([bar.label, bar.valueLabel, `${Math.round(bar.percent)}%`, bar.note ?? '']);
    }
  }

  for (const section of doc.sections ?? []) {
    pushRow([]);
    pushRow([section.title]);
    if (section.type === 'table') {
      pushRow(section.columns);
      for (const row of section.rows) {
        pushRow(row);
      }
    } else if (section.type === 'callout_grid') {
      pushRow(['Item', 'Status', 'Detail']);
      for (const item of section.items) {
        pushRow([item.label, item.badge ?? '', item.body]);
      }
    } else {
      pushRow(['Step', 'Action']);
      section.items.forEach((step, idx) => {
        pushRow([String(idx + 1), step]);
      });
    }
  }

  return lines.join('\r\n');
}

// ---------------------------------------------------------------------------
// Pure TypeScript Branded PDF 1.4 Vector Renderer (Zero External Dependencies)
// ---------------------------------------------------------------------------

function toPdfAscii(raw: string): string {
  return String(raw ?? '')
    .replace(/™/g, 'TM')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/[—–]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/•|·/g, '|')
    .replace(/→/g, '->')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pdfEscape(raw: string): string {
  return toPdfAscii(raw)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(raw: string, maxChars: number): string[] {
  const clean = toPdfAscii(raw);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function rgbFill([r, g, b]: [number, number, number]): string {
  return `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} rg`;
}

function rgbStroke([r, g, b]: [number, number, number]): string {
  return `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} RG`;
}

/**
 * Generates a clean, multi-page, theme-matched vector PDF 1.4 binary for any
 * WashBizHub analysis document.
 */
export function buildAnalysisExportPdfBytes(doc: AnalysisExportDocument): Uint8Array {
  const palette = ANALYSIS_THEME_PALETTES[doc.theme];
  const dateDisplay = formatAnalysisDateDisplay(doc.generatedAtIso);
  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN = 40;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const MIN_Y = 58;

  const pages: string[][] = [];
  let ops: string[] = [];
  let y = PAGE_H;

  const drawText = (
    text: string,
    x: number,
    baselineY: number,
    size: number,
    bold = false,
    color: [number, number, number] = [10, 22, 40]
  ) => {
    const safe = pdfEscape(text);
    if (!safe) return;
    ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgbFill(color)} 1 0 0 1 ${x.toFixed(
        1
      )} ${baselineY.toFixed(1)} Tm (${safe}) Tj ET`
    );
  };

  const drawRect = (
    x: number,
    bottomY: number,
    w: number,
    h: number,
    fill?: [number, number, number],
    stroke?: [number, number, number]
  ) => {
    const parts: string[] = [];
    if (fill) parts.push(rgbFill(fill));
    if (stroke) parts.push(`0.75 w ${rgbStroke(stroke)}`);
    parts.push(`${x.toFixed(1)} ${bottomY.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re`);
    parts.push(fill && stroke ? 'B' : fill ? 'f' : 'S');
    ops.push(parts.join(' '));
  };

  const startPage = (isFirst: boolean) => {
    if (ops.length > 0) {
      pages.push(ops);
    }
    ops = [];
    if (isFirst) {
      // Top accent bar + institutional Navy header
      drawRect(0, PAGE_H - 6, PAGE_W, 6, palette.accentRgb);
      const headerH = doc.subtitle ? 98 : 84;
      drawRect(0, PAGE_H - 6 - headerH, PAGE_W, headerH, palette.headerBgRgb);

      drawText(
        `WASHBIZHUB  |  ${doc.kicker.toUpperCase()}`,
        MARGIN,
        PAGE_H - 28,
        8.5,
        true,
        palette.secondaryRgb
      );
      const titleMaxChars = doc.heroScore ? 46 : 64;
      const titleLines = wrapText(doc.title, titleMaxChars).slice(0, 2);
      titleLines.forEach((line, idx) => {
        drawText(line, MARGIN, PAGE_H - 49 - idx * 18, 16, true, [255, 255, 255]);
      });
      if (doc.subtitle) {
        const subLines = wrapText(doc.subtitle, doc.heroScore ? 62 : 90).slice(0, 2);
        const subStartY = PAGE_H - 52 - titleLines.length * 16;
        subLines.forEach((line, idx) => {
          drawText(line, MARGIN, subStartY - idx * 12, 9, false, [203, 213, 225]);
        });
      }

      if (doc.heroScore) {
        const boxW = 134;
        const boxH = 66;
        const boxX = PAGE_W - MARGIN - boxW;
        const boxY = PAGE_H - 6 - headerH + (headerH - boxH) / 2;
        const accentTone = toneRgb(doc.heroScore.tone, palette.secondaryRgb);
        drawRect(boxX, boxY, boxW, boxH, [18, 34, 58], accentTone);
        drawText(doc.heroScore.value, boxX + 12, boxY + 38, 18, true, [255, 255, 255]);
        drawText(doc.heroScore.caption, boxX + 12, boxY + 22, 8.5, true, palette.secondaryRgb);
        if (doc.heroScore.sublabel) {
          drawText(doc.heroScore.sublabel, boxX + 12, boxY + 10, 7.5, false, [203, 213, 225]);
        }
      }

      y = PAGE_H - 6 - headerH - 22;
    } else {
      drawRect(0, PAGE_H - 4, PAGE_W, 4, palette.accentRgb);
      drawText(
        `WASHBIZHUB  |  ${doc.title}`,
        MARGIN,
        PAGE_H - 24,
        9,
        true,
        [100, 116, 139]
      );
      drawRect(MARGIN, PAGE_H - 32, CONTENT_W, 0.75, [226, 232, 240]);
      y = PAGE_H - 50;
    }
  };

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < MIN_Y) {
      startPage(false);
    }
  };

  startPage(true);

  // Verdict Banner
  if (doc.verdict) {
    const summaryLines = wrapText(doc.verdict.summary, 94);
    const nextLines = doc.verdict.nextMove
      ? wrapText(`Next Move: ${doc.verdict.nextMove}`, 94)
      : [];
    const boxH = 28 + summaryLines.length * 12.5 + (nextLines.length > 0 ? 6 + nextLines.length * 12 : 0);
    ensureSpace(boxH + 14);
    const toneColor = toneRgb(doc.verdict.tone, palette.accentRgb);
    drawRect(MARGIN, y - boxH, CONTENT_W, boxH, [248, 250, 252], toneColor);
    drawRect(MARGIN, y - boxH, 4, boxH, toneColor);
    drawText(doc.verdict.label, MARGIN + 14, y - 16, 10, true, toneColor);
    let cursorY = y - 31;
    for (const line of summaryLines) {
      drawText(line, MARGIN + 14, cursorY, 9, false, [30, 41, 59]);
      cursorY -= 12.5;
    }
    if (nextLines.length > 0) {
      cursorY -= 4;
      for (const line of nextLines) {
        drawText(line, MARGIN + 14, cursorY, 8.5, true, [51, 65, 85]);
        cursorY -= 12;
      }
    }
    y -= boxH + 16;
  }

  // KPI Grid (up to 4 cards per row)
  if (doc.kpis.length > 0) {
    const cols = Math.min(4, Math.max(2, doc.kpis.length));
    const gap = 10;
    const cardW = (CONTENT_W - gap * (cols - 1)) / cols;
    const cardH = 58;

    for (let i = 0; i < doc.kpis.length; i += cols) {
      ensureSpace(cardH + 12);
      const rowItems = doc.kpis.slice(i, i + cols);
      rowItems.forEach((kpi, colIdx) => {
        const x = MARGIN + colIdx * (cardW + gap);
        drawRect(x, y - cardH, cardW, cardH, [255, 255, 255], [226, 232, 240]);
        drawText(
          toPdfAscii(kpi.label).slice(0, 24),
          x + 10,
          y - 16,
          8,
          true,
          [100, 116, 139]
        );
        drawText(
          toPdfAscii(kpi.value).slice(0, 20),
          x + 10,
          y - 35,
          13,
          true,
          toneRgb(kpi.tone, [10, 22, 40])
        );
        if (kpi.subtext) {
          drawText(
            toPdfAscii(kpi.subtext).slice(0, 28),
            x + 10,
            y - 49,
            7.5,
            false,
            [100, 116, 139]
          );
        }
      });
      y -= cardH + 14;
    }
  }

  // Weighted Progress Bars
  if (doc.bars && doc.bars.length > 0) {
    ensureSpace(34);
    drawText('Weighted Factor Breakdown', MARGIN, y - 10, 11, true, [10, 22, 40]);
    y -= 24;

    for (const bar of doc.bars) {
      const noteLines = bar.note ? wrapText(bar.note, 96).slice(0, 2) : [];
      const rowH = 26 + noteLines.length * 11;
      ensureSpace(rowH + 6);
      drawText(bar.label, MARGIN, y - 10, 9, true, [15, 23, 42]);
      drawText(bar.valueLabel, PAGE_W - MARGIN - 96, y - 10, 9, true, palette.headerBgRgb);
      drawRect(MARGIN, y - 20, CONTENT_W, 6, [226, 232, 240]);
      const fillW = (CONTENT_W * Math.max(0, Math.min(100, bar.percent))) / 100;
      if (fillW > 0) {
        drawRect(MARGIN, y - 20, fillW, 6, toneRgb(bar.tone, palette.accentRgb));
      }
      let noteY = y - 32;
      for (const nLine of noteLines) {
        drawText(nLine, MARGIN, noteY, 8, false, [100, 116, 139]);
        noteY -= 11;
      }
      y -= rowH + 6;
    }
    y -= 6;
  }

  // Sections (Tables, Callout Grids, Checklists)
  for (const section of doc.sections ?? []) {
    ensureSpace(46);
    drawText(section.title, MARGIN, y - 10, 11, true, [10, 22, 40]);
    y -= 20;
    if (section.subtitle) {
      const subLines = wrapText(section.subtitle, 96).slice(0, 2);
      for (const line of subLines) {
        drawText(line, MARGIN, y - 4, 8.5, false, [100, 116, 139]);
        y -= 12;
      }
      y -= 4;
    }

    if (section.type === 'table' && section.columns.length > 0) {
      const colCount = section.columns.length;
      const colW = CONTENT_W / colCount;
      const maxCharsPerCell = Math.max(12, Math.floor(colW / 5.3));

      ensureSpace(24);
      drawRect(MARGIN, y - 20, CONTENT_W, 20, palette.headerBgRgb);
      section.columns.forEach((col, cIdx) => {
        drawText(
          toPdfAscii(col).slice(0, maxCharsPerCell),
          MARGIN + cIdx * colW + 6,
          y - 13,
          8,
          true,
          [255, 255, 255]
        );
      });
      y -= 20;

      section.rows.forEach((row, rIdx) => {
        const wrappedCols = row.map((cell) => wrapText(cell, maxCharsPerCell).slice(0, 3));
        const maxLines = Math.max(1, ...wrappedCols.map((w) => w.length));
        const rowH = 10 + maxLines * 11;
        ensureSpace(rowH + 4);
        drawRect(
          MARGIN,
          y - rowH,
          CONTENT_W,
          rowH,
          rIdx % 2 === 0 ? [255, 255, 255] : [248, 250, 252],
          [226, 232, 240]
        );
        wrappedCols.forEach((cellLines, cIdx) => {
          cellLines.forEach((line, lIdx) => {
            drawText(
              line,
              MARGIN + cIdx * colW + 6,
              y - 12 - lIdx * 11,
              8,
              cIdx === 0,
              [30, 41, 59]
            );
          });
        });
        y -= rowH;
      });
      y -= 14;
    } else if (section.type === 'callout_grid') {
      for (const item of section.items) {
        const bodyLines = wrapText(item.body, 94).slice(0, 4);
        const boxH = 22 + bodyLines.length * 11.5;
        ensureSpace(boxH + 8);
        const borderRgb = toneRgb(item.tone, [203, 213, 225]);
        drawRect(MARGIN, y - boxH, CONTENT_W, boxH, [248, 250, 252], borderRgb);
        drawText(item.label, MARGIN + 10, y - 14, 9, true, [10, 22, 40]);
        if (item.badge) {
          drawText(item.badge, PAGE_W - MARGIN - 110, y - 14, 8.5, true, borderRgb);
        }
        bodyLines.forEach((line, idx) => {
          drawText(line, MARGIN + 10, y - 27 - idx * 11.5, 8.5, false, [51, 65, 85]);
        });
        y -= boxH + 8;
      }
      y -= 6;
    } else if (section.type === 'checklist') {
      section.items.forEach((step, idx) => {
        const stepLines = wrapText(`${idx + 1}. ${step}`, 94).slice(0, 3);
        const stepH = stepLines.length * 12 + 4;
        ensureSpace(stepH);
        stepLines.forEach((line, lIdx) => {
          drawText(line, MARGIN + 6, y - 10 - lIdx * 12, 8.5, false, [30, 41, 59]);
        });
        y -= stepH;
      });
      y -= 10;
    }
  }

  if (ops.length > 0) {
    pages.push(ops);
  }

  // Add consistent branded footers with page numbers to every page
  const totalPages = pages.length;
  const footerText =
    doc.footerNote ||
    'WashBizHub Institutional Analytics | Verify figures with primary tax, utility, and lease records.';
  const finalPageStreams = pages.map((pageOps, idx) => {
    const footerOps = [
      `0.75 w ${rgbStroke([226, 232, 240])} ${MARGIN} 42 m ${PAGE_W - MARGIN} 42 l S`,
      `BT /F1 7.5 Tf ${rgbFill([100, 116, 139])} 1 0 0 1 ${MARGIN} 28 Tm (${pdfEscape(
        toPdfAscii(footerText).slice(0, 86)
      )}) Tj ET`,
      `BT /F1 7.5 Tf ${rgbFill([100, 116, 139])} 1 0 0 1 ${PAGE_W - MARGIN - 115} 28 Tm (${pdfEscape(
        `${dateDisplay} | Page ${idx + 1} of ${totalPages}`
      )}) Tj ET`,
    ];
    return [...pageOps, ...footerOps].join('\n');
  });

  // Assemble valid PDF 1.4 binary with cross-reference table
  const encoder = new TextEncoder();
  const objects: string[] = [];
  // Obj 1: Catalog, Obj 2: Pages, Obj 3: Helvetica, Obj 4: Helvetica-Bold
  const pageObjIds: number[] = [];
  let nextId = 5;
  for (let i = 0; i < finalPageStreams.length; i++) {
    pageObjIds.push(nextId);
    nextId += 2; // page obj + content stream obj
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${
      pageObjIds.length
    } >>\nendobj\n`
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`
  );
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`
  );

  finalPageStreams.forEach((stream, idx) => {
    const pageId = pageObjIds[idx];
    const contentId = pageId + 1;
    const streamBytes = encoder.encode(stream);
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const chunks: Uint8Array[] = [encoder.encode(header)];
  const offsets: number[] = [0];
  let byteOffset = chunks[0].length;

  for (const objStr of objects) {
    offsets.push(byteOffset);
    const bytes = encoder.encode(objStr);
    chunks.push(bytes);
    byteOffset += bytes.length;
  }

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(encoder.encode(xref + trailer));

  const totalBytes = chunks.reduce((acc, c) => acc + c.length, 0);
  const output = new Uint8Array(totalBytes);
  let pos = 0;
  for (const chunk of chunks) {
    output.set(chunk, pos);
    pos += chunk.length;
  }
  return output;
}

/**
 * Triggers a browser download for a generated Uint8Array or UTF-8 string file.
 */
export function triggerAnalysisBlobDownload(
  content: Uint8Array | string,
  mimeType: string,
  filename: string
): void {
  const parts: BlobPart[] =
    typeof content === 'string' ? [content] : [new Uint8Array(content)];
  const blob = new Blob(parts, { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
