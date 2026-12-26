/**
 * Grand Stage Exits × WashBizHub
 * 1-Page Executive Drop-In / Direct Mail Tear-Sheet PDF Generator
 *
 * Pure TypeScript PDF 1.4 binary builder (zero external runtime dependencies,
 * iframe-safe Blob download with no window.open popups).
 */

import type { FeelingOutOutreachBundle } from '../../shared/schemas/dealScout';

type Rgb = readonly [number, number, number];

const NAVY: Rgb = [0.039, 0.086, 0.157]; // #0A1628
const NAVY_MID: Rgb = [0.094, 0.188, 0.314]; // #183050
const GOLD: Rgb = [0.784, 0.651, 0.38]; // #C8A661
const TEAL: Rgb = [0.106, 0.478, 0.471]; // #1B7A78
const SLATE_DARK: Rgb = [0.118, 0.161, 0.231];
const SLATE_MUTED: Rgb = [0.392, 0.455, 0.545];
const BORDER_LIGHT: Rgb = [0.84, 0.87, 0.91];
const BG_SOFT: Rgb = [0.965, 0.974, 0.986];
const WHITE: Rgb = [1, 1, 1];

function sanitizeAscii(text: string): string {
  return String(text || '')
    .replace(/™/g, '(TM)')
    .replace(/—|–/g, '-')
    .replace(/·/g, ' | ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/×/g, 'x')
    .replace(/★/g, '*')
    .replace(/•/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdf(text: string): string {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLines(text: string, maxChars: number, maxLines = 4): string[] {
  const words = sanitizeAscii(text).split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

class SinglePagePdfCanvas {
  private ops: string[] = [];

  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    fill?: Rgb,
    stroke?: Rgb,
    lineWidth = 0.75
  ) {
    this.ops.push('q');
    if (fill) this.ops.push(`${fill[0]} ${fill[1]} ${fill[2]} rg`);
    if (stroke) {
      this.ops.push(`${stroke[0]} ${stroke[1]} ${stroke[2]} RG`);
      this.ops.push(`${lineWidth} w`);
    }
    this.ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fill && stroke) this.ops.push('B');
    else if (fill) this.ops.push('f');
    else if (stroke) this.ops.push('S');
    this.ops.push('Q');
  }

  line(x1: number, y1: number, x2: number, y2: number, stroke: Rgb, width = 0.75) {
    this.ops.push('q');
    this.ops.push(`${stroke[0]} ${stroke[1]} ${stroke[2]} RG`);
    this.ops.push(`${width} w`);
    this.ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    this.ops.push('Q');
  }

  text(
    x: number,
    y: number,
    str: string,
    opts: { font?: 'F1' | 'F2'; size?: number; rgb?: Rgb } = {}
  ) {
    const font = opts.font ?? 'F1';
    const size = opts.size ?? 10;
    const rgb = opts.rgb ?? SLATE_DARK;
    this.ops.push('BT');
    this.ops.push(`/${font} ${size} Tf`);
    this.ops.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} rg`);
    this.ops.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
    this.ops.push(`(${escapePdf(str)}) Tj`);
    this.ops.push('ET');
  }

  wrappedText(
    x: number,
    y: number,
    str: string,
    opts: { font?: 'F1' | 'F2'; size?: number; rgb?: Rgb; maxChars: number; lineHeight?: number; maxLines?: number }
  ): number {
    const lines = wrapLines(str, opts.maxChars, opts.maxLines ?? 4);
    const lh = opts.lineHeight ?? (opts.size ?? 10) * 1.42;
    let cursor = y;
    for (const line of lines) {
      this.text(x, cursor, line, opts);
      cursor -= lh;
    }
    return cursor;
  }

  toStream(): string {
    return this.ops.join('\n');
  }
}

export function generateScoutTearSheetPdfBytes(
  sheet: FeelingOutOutreachBundle['printableTearSheet']
): Uint8Array {
  const p = new SinglePagePdfCanvas();

  // Top Banner
  p.rect(0, 712, 612, 80, NAVY);
  p.rect(0, 708, 612, 4, GOLD);
  p.text(40, 768, 'GRAND STAGE EXITS  x  WASHBIZHUB', { font: 'F2', size: 13, rgb: GOLD });
  p.text(40, 748, 'CONFIDENTIAL OWNER MARKET & RETIREMENT EXIT BRIEF', {
    font: 'F2',
    size: 10.5,
    rgb: WHITE,
  });
  p.text(40, 727, `Prepared Privately: ${sheet.issuedDateLabel}   |   100% Off-Market · Zero Public Listing`, {
    font: 'F1',
    size: 8.5,
    rgb: [0.82, 0.86, 0.92],
  });

  // Subject Store Banner + Seller Archetype Profile Tag
  p.rect(40, 642, 532, 58, BG_SOFT, BORDER_LIGHT, 0.9);
  p.text(54, 686, 'PREPARED EXCLUSIVELY FOR THE OWNER OF:', {
    font: 'F2',
    size: 7.5,
    rgb: TEAL,
  });
  if (sheet.sellerArchetype) {
    p.rect(352, 679, 208, 16, NAVY);
    p.text(360, 684, `PROFILE: ${sheet.sellerArchetype.toUpperCase()}`.slice(0, 50), {
      font: 'F2',
      size: 7.1,
      rgb: GOLD,
    });
  }
  p.text(54, 666, sheet.storeName.slice(0, 52), {
    font: 'F2',
    size: 13,
    rgb: NAVY,
  });
  p.text(54, 651, sheet.storeAddress.slice(0, 92), {
    font: 'F1',
    size: 8.8,
    rgb: SLATE_MUTED,
  });

  // Complimentary $2,500+ Institutional BOV & Retirement Exit Roadmap Offer Banner
  p.rect(40, 578, 532, 56, [0.992, 0.976, 0.933], GOLD, 1.15);
  p.rect(40, 616, 532, 18, NAVY);
  p.text(
    52,
    622,
    (
      sheet.complimentaryOfferHeadline ||
      'COMPLIMENTARY $2,500+ INSTITUTIONAL BOV & RETIREMENT EXIT ROADMAP ($0 OBLIGATION)'
    ).slice(0, 96),
    { font: 'F2', size: 7.6, rgb: GOLD }
  );
  p.wrappedText(
    52,
    604,
    sheet.complimentaryOfferBody ||
      'Receive a full commercial underwriting package showing an estimated 2026 market multiple range based on regional data, live SBA 7(a) buyer demand in your ZIP, and pre-listing adjustments that maximize your retirement walk-away number. A confidential valuation with your real numbers is the accurate version.',
    { font: 'F1', size: 8.2, rgb: SLATE_DARK, maxChars: 98, lineHeight: 10.6, maxLines: 3 }
  );

  // 2-Column Executive Valuation & Market Catalyst Cards
  p.rect(40, 480, 258, 90, WHITE, BORDER_LIGHT, 0.9);
  p.rect(40, 552, 258, 18, NAVY);
  p.text(52, 558, '2026 PRELIMINARY ESTIMATED BOV RANGE (REGIONAL MODEL)', { font: 'F2', size: 7.6, rgb: GOLD });
  p.text(52, 528, sheet.valuationRangeLabel, { font: 'F2', size: 16.5, rgb: NAVY });
  p.text(52, 512, `Estimated Corridor Multiple Band: ${sheet.multipleLabel}`, {
    font: 'F2',
    size: 8.5,
    rgb: TEAL,
  });
  p.wrappedText(
    52,
    498,
    'Indicative range prior to reviewing verified utility/card revenue and remaining lease term.',
    { font: 'F1', size: 7.4, rgb: SLATE_MUTED, maxChars: 45, lineHeight: 9.8, maxLines: 2 }
  );

  p.rect(314, 480, 258, 90, WHITE, GOLD, 1.0);
  p.rect(314, 552, 258, 18, NAVY_MID);
  p.text(326, 558, 'TAILORED EXIT CATALYST & ADVISORY ANGLE', { font: 'F2', size: 7.5, rgb: WHITE });
  p.wrappedText(326, 536, sheet.triggerInsight, {
    font: 'F2',
    size: 9.0,
    rgb: NAVY,
    maxChars: 42,
    lineHeight: 11.2,
    maxLines: 2,
  });
  p.wrappedText(
    326,
    509,
    sheet.archetypeAngle ||
      'Private buyer demand in your corridor allows quiet off-market transactions without alerting staff or competitors.',
    { font: 'F1', size: 7.5, rgb: SLATE_MUTED, maxChars: 47, lineHeight: 9.8, maxLines: 3 }
  );

  // Local Market & Multi-API Evidence Section
  p.text(40, 462, 'WHY WE REACHED OUT TO YOUR STORE SPECIFICALLY', {
    font: 'F2',
    size: 9.0,
    rgb: NAVY,
  });
  p.line(40, 457, 572, 457, GOLD, 1.0);

  p.rect(40, 360, 532, 92, BG_SOFT, BORDER_LIGHT, 0.75);
  p.text(54, 439, '1. ACTIVE BUYER DEMAND:', { font: 'F2', size: 8.1, rgb: NAVY });
  p.wrappedText(54, 428, sheet.buyerDemandBullet, {
    font: 'F1',
    size: 8.3,
    rgb: SLATE_DARK,
    maxChars: 96,
    lineHeight: 10.6,
    maxLines: 2,
  });

  p.text(54, 402, '2. CORRIDOR FUNDAMENTALS:', { font: 'F2', size: 8.1, rgb: NAVY });
  p.wrappedText(54, 391, sheet.renterMarketBullet, {
    font: 'F1',
    size: 8.3,
    rgb: SLATE_DARK,
    maxChars: 96,
    lineHeight: 10.6,
    maxLines: 2,
  });

  const verifiedEvidence = (sheet.evidenceChips || []).slice(0, 4).join('  |  ');
  p.text(54, 367, '3. VERIFIED SIGNALS:', { font: 'F2', size: 7.9, rgb: TEAL });
  p.text(
    154,
    367,
    (verifiedEvidence || 'Live Google, Census, HUD, Utility & Off-Market Buyer Demand Verified').slice(0, 84),
    { font: 'F2', size: 7.8, rgb: NAVY }
  );

  // 3 Zero-Pressure Options Section
  p.text(40, 342, 'ZERO-PRESSURE WAYS TO CLAIM YOUR COMPLIMENTARY BOV & EXIT ROADMAP', {
    font: 'F2',
    size: 8.9,
    rgb: NAVY,
  });
  p.line(40, 337, 572, 337, BORDER_LIGHT, 0.9);

  let yCursor = 332;
  for (const optionText of sheet.noPressureOptions.slice(0, 3)) {
    p.rect(40, yCursor - 38, 532, 38, WHITE, BORDER_LIGHT, 0.7);
    p.wrappedText(54, yCursor - 11, optionText, {
      font: 'F1',
      size: 8.2,
      rgb: SLATE_DARK,
      maxChars: 94,
      lineHeight: 10.4,
      maxLines: 3,
    });
    yCursor -= 44;
  }

  // Private Self-Serve Valuation & Broker Contact Box
  p.rect(40, 74, 532, 114, NAVY);
  p.rect(40, 185, 532, 3, GOLD);

  p.text(56, 170, 'DIRECT CONFIDENTIAL ADVISORY DESK - GRAND STAGE EXITS', {
    font: 'F2',
    size: 8.4,
    rgb: GOLD,
  });
  p.text(56, 152, `${sheet.brokerName}  |  ${sheet.brokerTitle}`, {
    font: 'F2',
    size: 11.2,
    rgb: WHITE,
  });
  p.text(
    56,
    135,
    `Grand Stage Exits Desk: ${sheet.tollFreePhone}    |    ${sheet.brokerEmail}`,
    { font: 'F1', size: 8.6, rgb: [0.88, 0.91, 0.95] }
  );
  p.line(56, 124, 556, 124, [0.22, 0.31, 0.44], 0.6);
  p.text(56, 108, `Run Instant Free BOV: ${sheet.bovUrl}`, {
    font: 'F2',
    size: 8.2,
    rgb: GOLD,
  });
  p.text(56, 93, `Confidential Seller Intake: ${sheet.gseIntakeUrl}`, {
    font: 'F1',
    size: 8.0,
    rgb: [0.86, 0.9, 0.95],
  });
  p.text(
    56,
    80,
    'Full Confidential Representation When You Are Ready To List - Zero Public Listing, Zero Obligation',
    { font: 'F1', size: 7.4, rgb: [0.74, 0.8, 0.88] }
  );

  // Footer Confidentiality Line
  p.text(
    40,
    50,
    'Strictly Confidential: Prepared for the private review of the store owner only. No public marketing or broker obligation.',
    { font: 'F1', size: 7.4, rgb: SLATE_MUTED }
  );
  p.text(
    40,
    38,
    'To opt out of future market updates for this address, call (833) 473-9487 ext. 1008 or email n.kremers@grandstageexits.com.',
    { font: 'F1', size: 7.2, rgb: SLATE_MUTED }
  );

  // Assemble single-page PDF 1.4 binary
  const stream = p.toStream();
  const encoder = new TextEncoder();
  const streamBytes = encoder.encode(stream);

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    offset += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(offset);
    pushStr(obj);
  }

  const xrefOffset = offset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

export function downloadScoutTearSheetPdf(
  sheet: FeelingOutOutreachBundle['printableTearSheet']
): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  const slug =
    sanitizeAscii(sheet.storeName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'laundromat-brief';
  const filename = `GrandStageExits-MarketBrief-${slug}-${dateStr}.pdf`;
  const bytes = generateScoutTearSheetPdfBytes(sheet);

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return filename;
}
