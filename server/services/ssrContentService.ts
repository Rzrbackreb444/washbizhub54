/**
 * Server-Side Semantic HTML Prerendering Service for WashBizHub.
 *
 * Generates crawlable, strictly escaped semantic HTML (<header>, <nav>, <main>,
 * <h1>, <h2>, <article>, lists, FAQs, and <footer>) injected inside
 * `<div id="root">...</div>` before sending HTML responses.
 *
 * Benefits:
 * - Googlebot, Bingbot, and AI crawlers immediately receive full page copy,
 *   headings, internal links, pricing tables, template catalogs, and full blog
 *   articles without requiring headless JS execution (fixing "Crawled - currently
 *   not indexed" and "Discovered - currently not indexed").
 * - React mounts cleanly over `#root` on the client without layout flicker.
 * - Zero raw HTML passthrough: every text node and attribute is escaped.
 */

import type { BlogPostRecord } from '../../src/config/blog-seed.ts';
import {
  BRAND_NAME,
  DISTRIBUTION_GROUPS,
  HOMEPAGE_FAQS,
  OPERATOR_NAME,
  SUPPORT_EMAIL,
  VERIFIED_METRICS,
} from '../../src/config/brand-constants.ts';
import {
  EXCEL_VAULT_BUNDLES,
  EXCEL_VAULT_TOTAL_FORMULAS,
  EXCEL_VAULT_WORKBOOKS,
} from '../../src/config/excel-vault-catalog.ts';
import {
  CLEANBI_SCORECARD_FREE_PDF_URL,
  DOCTRINE_EDITION,
} from '../../src/config/laundromat-doctrine.ts';
import {
  getPublicOperatorWorkbooks,
  OPERATOR_VAULT_BUNDLE,
} from '../../src/config/operator-workbooks.ts';
import {
  ALL_PRICING_TIERS_ORDER,
  CREDIT_PACK_ORDER,
  CREDIT_PACKS,
  PRICING_TIERS,
} from '../../src/config/pricing.ts';
import { SEO_METADATA } from '../../src/config/seoMetadata.ts';
import {
  EXIT_STRATEGY_GUIDE_SLUGS,
  GSE_CONTACT,
  getArticleCanonicalPath,
} from '../../src/config/grand-stage-exits.ts';
import {
  BUILDOUT_AEO_FAQS,
  CALCULATOR_AEO_FAQS,
  EQUIPMENT_COMPARISON_FAQS,
  FUNDING_AEO_FAQS,
  HOMEPAGE_AEO_FAQS,
  MACHINE_SCANNER_FAQS,
  TEMPLATES_AEO_FAQS,
  type SchemaFaqPair,
} from '../../src/lib/seo-schemas.ts';
import {
  ADVERTISE_AEO_FAQS,
  SPONSORSHIP_NETWORK_GROUPS,
  SPONSORSHIP_PLACEMENTS,
} from '../../src/config/sponsorship-packages.ts';
import {
  EQUIPMENT_BRAND_ORDER,
  EQUIPMENT_BRAND_PROFILES,
} from '../../src/engines/equipmentValuation.ts';
import { EQUIPMENT_DATABASE_2025 } from '../../src/data/equipment-database-2025.ts';
import {
  getErrorCodeBySlug,
  getRelatedErrorCodes,
  PUBLIC_ERROR_CODES,
  type PublicErrorCodeRecord,
} from '../../src/config/error-code-slugs.ts';
import { STATE_DATA, type StateData } from '../../src/data/state-laundromat-data.ts';
import { getEiaStateBaseline } from '../../shared/data/eiaStateBaselines.ts';
import {
  getMetroMarketBySlug,
  METRO_MARKET_GUIDES,
  type MetroMarketGuide,
} from '../../src/config/metro-markets.ts';

export function escapeHtml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineMarkdown(line: string): string {
  // Escape HTML first so raw tags in markdown can never execute
  let escaped = escapeHtml(line);
  // Safe markdown links [label](https://... or /...)
  escaped = escaped.replace(
    /\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g,
    (_m, label: string, url: string) =>
      `<a href="${url}" class="underline text-[#C8A661]">${label}</a>`
  );
  // Bold **text**
  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Inline code `code`
  escaped = escaped.replace(/`([^`]+)`/g, '<code>$1</code>');
  return escaped;
}

/**
 * Deterministic, XSS-safe Markdown-to-HTML converter for published blog articles.
 */
export function renderSafeMarkdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }

    if (trimmed.startsWith('### ')) {
      closeLists();
      out.push(`<h3>${renderInlineMarkdown(trimmed.slice(4))}</h3>`);
      continue;
    }
    if (trimmed.startsWith('## ')) {
      closeLists();
      out.push(`<h2>${renderInlineMarkdown(trimmed.slice(3))}</h2>`);
      continue;
    }
    if (trimmed.startsWith('# ')) {
      closeLists();
      out.push(`<h2>${renderInlineMarkdown(trimmed.slice(2))}</h2>`);
      continue;
    }
    if (trimmed.startsWith('> ')) {
      closeLists();
      out.push(`<blockquote><p>${renderInlineMarkdown(trimmed.slice(2))}</p></blockquote>`);
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${renderInlineMarkdown(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
      continue;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${renderInlineMarkdown(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
      continue;
    }
    // Skip raw markdown table divider lines
    if (/^\|?[\s:-]+\|[\s|:-]+$/.test(trimmed)) {
      continue;
    }
    closeLists();
    out.push(`<p>${renderInlineMarkdown(trimmed)}</p>`);
  }

  closeLists();
  return out.join('\n');
}

function renderFaqSection(heading: string, faqs: readonly SchemaFaqPair[]): string {
  const items = faqs
    .map(
      (faq) =>
        `<article><h3>${escapeHtml(faq.question)}</h3><p>${escapeHtml(faq.answer)}</p></article>`
    )
    .join('\n');
  return `<section aria-label="${escapeHtml(heading)}"><h2>${escapeHtml(heading)}</h2>${items}</section>`;
}

function renderSiteShell(bodyHtml: string): string {
  return [
    '<div data-wbh-ssr="true" style="min-height:100vh;background:#07101F;color:#E2E8F0;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;">',
    '  <header style="border-bottom:1px solid #1E293B;background:#0A1628;padding:16px 24px;">',
    '    <div style="max-width:1120px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;">',
    `      <a href="/" style="color:#FFFFFF;font-weight:800;text-decoration:none;letter-spacing:0.04em;">${escapeHtml(BRAND_NAME.toUpperCase())}</a>`,
    '      <nav aria-label="Primary navigation" style="display:flex;flex-wrap:wrap;gap:16px;font-size:14px;">',
    '        <a href="/marketplace" style="color:#CBD5E1;text-decoration:none;">Marketplace</a>',
    '        <a href="/laundromat-valuation-calculator" style="color:#CBD5E1;text-decoration:none;">Deal Analyzer</a>',
    '        <a href="/laundromat-buildout-calculator" style="color:#CBD5E1;text-decoration:none;">Buildout Calculator</a>',
    '        <a href="/markets" style="color:#CBD5E1;text-decoration:none;">U.S. Markets</a>',
    '        <a href="/error-codes" style="color:#CBD5E1;text-decoration:none;">Error Codes</a>',
    '        <a href="/templates" style="color:#CBD5E1;text-decoration:none;">Templates</a>',
    '        <a href="/funding" style="color:#CBD5E1;text-decoration:none;">Funding</a>',
    '        <a href="/pricing" style="color:#CBD5E1;text-decoration:none;">Pricing</a>',
    '        <a href="/blog" style="color:#CBD5E1;text-decoration:none;">Blog</a>',
    '        <a href="/sell-your-laundromat" style="color:#C8A661;text-decoration:none;">Sell Your Laundromat</a>',
    '      </nav>',
    '    </div>',
    '  </header>',
    '  <main style="max-width:1120px;margin:0 auto;padding:32px 24px;">',
    bodyHtml,
    '  </main>',
    '  <footer style="border-top:1px solid #1E293B;background:#0A1628;padding:24px;font-size:13px;color:#94A3B8;">',
    '    <div style="max-width:1120px;margin:0 auto;display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px;">',
    `      <p>&copy; ${new Date().getUTCFullYear()} ${escapeHtml(BRAND_NAME)}. Founded by ${escapeHtml(OPERATOR_NAME)}. Contact: <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#C8A661;">${escapeHtml(SUPPORT_EMAIL)}</a></p>`,
    '      <nav aria-label="Footer navigation" style="display:flex;flex-wrap:wrap;gap:16px;">',
    '        <a href="/buy" style="color:#CBD5E1;">Buy a Laundromat</a>',
    '        <a href="/sell-your-laundromat" style="color:#CBD5E1;">Sell Your Laundromat</a>',
    '        <a href="/markets" style="color:#CBD5E1;">U.S. Markets</a>',
    '        <a href="/error-codes" style="color:#CBD5E1;">Error Codes</a>',
    '        <a href="/templates" style="color:#CBD5E1;">Templates &amp; Excel Vault</a>',
    '        <a href="/blog" style="color:#CBD5E1;">Underwriting Guides</a>',
    '        <a href="/rss.xml" style="color:#CBD5E1;">RSS Feed</a>',
    '        <a href="/contact" style="color:#CBD5E1;">Contact</a>',
    '        <a href="/refund-policy" style="color:#CBD5E1;">30-Day Guarantee</a>',
    '        <a href="/privacy" style="color:#CBD5E1;">Privacy</a>',
    '        <a href="/tos" style="color:#CBD5E1;">Terms</a>',
    '      </nav>',
    '    </div>',
    '  </footer>',
    '</div>',
  ].join('\n');
}

function renderHomepageSsr(publishedPosts: readonly BlogPostRecord[]): string {
  const workbooks = getPublicOperatorWorkbooks();
  const topPosts = publishedPosts.filter((p) => p.status === 'published').slice(0, 30);
  const featuredErrorCodes = PUBLIC_ERROR_CODES.slice(0, 12);

  const distributionLine = DISTRIBUTION_GROUPS.map(
    (g) =>
      `<a href="${escapeHtml(g.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(g.name)}${g.sizeLabel ? ` (${escapeHtml(g.sizeLabel)})` : ''}</a>`
  ).join(' &middot; ');

  return [
    '<section>',
    '  <h1>Commercial Laundromat Valuation, CLEANBI™ Address Grader &amp; SBA 7(a) Deal Simulator</h1>',
    `  <p>${escapeHtml(SEO_METADATA.home.directAnswer || SEO_METADATA.home.description)}</p>`,
    `  <p>Built by third-generation operator ${escapeHtml(OPERATOR_NAME)} and backed by ${escapeHtml(VERIFIED_METRICS.laundromatsMapped)} mapped U.S. laundromats and ${escapeHtml(VERIFIED_METRICS.facebookCommunityMembers)} industry operators.</p>`,
    `  <p><strong>Distribution:</strong> ${distributionLine}</p>`,
    '</section>',
    '<section>',
    '  <h2>CLEANBI™ 0–100 Location Intelligence Scoring System</h2>',
    '  <p>Score any U.S. laundromat address before making an offer. CLEANBI™ evaluates seven weighted pillars from The Laundromat Doctrine (Grade A 85–100, Grade B 70–84, Grade C 55–69, Pass &lt;55):</p>',
    '  <ul>',
    '    <li><strong>Community (20 pts):</strong> 1-to-1.5 mile renter household density (1,500 minimum, 3,000+ ideal) and household income fit.</li>',
    '    <li><strong>Building &amp; Visibility (18 pts):</strong> Unobstructed street sightlines, signage, traffic count, and facade condition.</li>',
    '    <li><strong>Equipment (15 pts):</strong> 11-brand commercial depreciation (Dexter, Speed Queen, Huebsch, Continental Girbau, Electrolux, Wascomat, UniMac, Milnor, IPSO, Primus, Maytag Commercial).</li>',
    '    <li><strong>Numbers (15 pts):</strong> Recast SDE/EBITDA, true occupancy cost (&lt;20% ceiling), water-bill revenue verification, and 1.25x SBA DSCR.</li>',
    '    <li><strong>Lease (12 pts):</strong> 10+ years of guaranteed transferable lease control matching SBA 7(a) amortization.</li>',
    '    <li><strong>Access (12 pts):</strong> Dedicated front-door parking (1 space per 300–400 sq ft) and ADA accessibility.</li>',
    '    <li><strong>Improving Area (8 pts):</strong> Neighborhood momentum, multifamily growth, and lighting/safety audits.</li>',
    '  </ul>',
    `  <p><a href="${escapeHtml(CLEANBI_SCORECARD_FREE_PDF_URL)}">Download the Free Chapter 4 CLEANBI™ 100-Point Field Scorecard PDF</a></p>`,
    '</section>',
    '<section>',
    '  <h2>Core Laundromat Underwriting, Operations &amp; Brokerage Tools</h2>',
    '  <ul>',
    '    <li><a href="/laundromat-valuation-calculator">Laundromat Valuation Calculator &amp; Deal Simulator Pro</a> — Calculate Max SBA-Bankable Offer at 1.25x DSCR, SDE vs. EBITDA above $1M, Asset Floor value, and 4 SBA underwriting guardrails.</li>',
    '    <li><a href="/deal-analyzer">SBA 7(a) Deal Analyzer</a> — Stress-test asking prices, lease escalators, and water-verified gross revenue before signing an LOI.</li>',
    '    <li><a href="/due-diligence">30-Day Laundromat Due Diligence Vault</a> — Step-by-step escrow verification covering water-bill audits, lease assignment, and equipment inspections.</li>',
    '    <li><a href="/laundromat-buildout-calculator">Commercial Mechanical &amp; Buildout Sizing Suite</a> — Size 199,000 BTU tankless water heaters, dryer exhaust manifolds, make-up air, Schedule 40 gas loops, 200G concrete slabs, and ADA clearances.</li>',
    '    <li><a href="/marketplace">Off-Market Laundromat Marketplace &amp; Confidential Deal Flow</a> — Register your state, budget, and financing criteria for off-market alerts, sign Mutual NDAs, and test 1.25x DSCR live.</li>',
    '    <li><a href="/buy">Buy a Laundromat — Buyer Advisory &amp; NDA Intake</a> — Get matched with vetted off-market laundromats across the U.S.</li>',
    '    <li><a href="/sell-your-laundromat">Sell Your Laundromat</a> — Request a free confidential Broker Opinion of Value (BOV), walk through our 4-step exit timeline with Nick Kremers, and reach NDA + proof-of-funds buyers.</li>',
    '    <li><a href="/funding">Commercial Funding &amp; SBA 7(a) Lending Hub</a> — Connect with SBA 7(a) acquisition lenders, working capital partners, and nationwide Dexter / Continental equipment distributors.</li>',
    '    <li><a href="/templates">Lender-Ready PDF Workbooks &amp; 13-Workbook Excel Vault</a> — Download fillable SBA business plan workbooks and 12 live-formula spreadsheets (2,690 formulas) plus a free PDF location scorecard.</li>',
    '    <li><a href="/store-command">Store Command Operations Suite</a> — Track weekly turns per day, utility ratios, machine downtime, and wash-dry-fold margins.</li>',
    '    <li><a href="/utility-bill-scanner">Utility Bill Revenue Audit Scanner</a> — Cross-check seller-claimed gross revenue against municipal water, sewer, gas, and electric bills.</li>',
    '    <li><a href="/machine-scanner">Commercial Machine Depreciation Scanner</a> — Identify equipment fleet age, residual Asset Floor value, and retool CapEx across 11 commercial brands.</li>',
    '    <li><a href="/equipment">Commercial Laundry Equipment Guide</a> &amp; <a href="/equipment/compare/speed-queen-vs-maytag-commercial">Speed Queen vs. Maytag Commercial Comparison</a> — Compare 200G extractors, stack dryers, and distributor warranties.</li>',
    '    <li><a href="/superstore">Operator Superstore &amp; Parts Directory</a> — Source commercial coin-op supplies, signage, vending, and replacement parts.</li>',
    '    <li><a href="/doctrine">The Laundromat Doctrine</a> — Complete 312-page acquisition, underwriting, and multi-store scaling framework.</li>',
    '    <li><a href="/markets">U.S. Laundromat Market Benchmarks (50 States &amp; 25 Metros)</a> — Compare state EIA commercial utility rates, renter density, and SDE multiples.</li>',
    '    <li><a href="/error-codes">Commercial Laundry Error Codes Library</a> — Diagnose Dexter, Speed Queen, Huebsch, Electrolux, Wascomat, Maytag, and ADC fault codes.</li>',
    '    <li><a href="/pricing">WashBizHub Pricing &amp; Operator Plans</a> — Compare Free, Operator Pro, and Advisory tiers.</li>',
    '  </ul>',
    '</section>',
    '<section>',
    `  <h2>${escapeHtml(DOCTRINE_EDITION.title)} &amp; Operator Workbooks</h2>`,
    `  <p>${escapeHtml(DOCTRINE_EDITION.subtitle)} (${DOCTRINE_EDITION.pageCount} pages, ${escapeHtml(DOCTRINE_EDITION.edition)}).</p>`,
    '  <ul>',
    ...workbooks.map(
      (wb) =>
        `    <li><a href="/templates">${escapeHtml(wb.title)} (${escapeHtml(wb.priceDisplay)})</a> — ${escapeHtml(wb.summary)}</li>`
    ),
    `    <li><a href="/templates#excel-vault">13-Workbook Excel Financial Model Vault (${EXCEL_VAULT_TOTAL_FORMULAS.toLocaleString()} live formulas)</a> — Singles from $19, Role Packs from $79, or The Full Vault for $99.</li>`,
    '  </ul>',
    '</section>',
    topPosts.length > 0
      ? [
          '<section>',
          '  <h2>Laundromat Valuation, SBA 7(a) &amp; Exit Strategy Guides</h2>',
          '  <ul>',
          ...topPosts.map((post) => {
            const canonicalPath = getArticleCanonicalPath(post.slug);
            return `    <li><a href="${escapeHtml(canonicalPath)}">${escapeHtml(post.seoTitle || post.title)}</a> — ${escapeHtml(post.metaDescription || post.excerpt)}</li>`;
          }),
          '  </ul>',
          '</section>',
        ].join('\n')
      : '',
    '<section>',
    '  <h2>Top U.S. Laundromat Metro Market Guides</h2>',
    '  <p>Underwriting benchmarks, renter density, commercial utility tariffs, and SBA 7(a) 1.25x DSCR sample deals across 25 major U.S. metros (<a href="/markets">view all 50 states</a>):</p>',
    '  <ul>',
    ...METRO_MARKET_GUIDES.map(
      (metro) =>
        `    <li><a href="/markets/${encodeURIComponent(metro.slug)}">${escapeHtml(metro.city)}, ${escapeHtml(metro.state)} Laundromat Market Guide</a> — ${metro.renterSharePct}% renters, ${escapeHtml(metro.sdeMultipleBand)}, avg 20 lb wash ${escapeHtml(metro.avgVendWash20lb)}</li>`
    ),
    '  </ul>',
    '</section>',
    '<section>',
    '  <h2>Popular Commercial Washer &amp; Dryer Error Codes</h2>',
    '  <p>Step-by-step technician diagnostics and OEM parts lookup (<a href="/error-codes">browse all 39 commercial error codes</a>):</p>',
    '  <ul>',
    ...featuredErrorCodes.map(
      (ec) =>
        `    <li><a href="/error-codes/${encodeURIComponent(ec.slug)}">${escapeHtml(ec.manufacturer)} ${escapeHtml(ec.code)} (${escapeHtml(ec.machineType)})</a> — ${escapeHtml(ec.title)}</li>`
    ),
    '  </ul>',
    '</section>',
    renderFaqSection('How laundromat valuation works', HOMEPAGE_AEO_FAQS),
    renderFaqSection('Questions people ask first', HOMEPAGE_FAQS),
  ].join('\n');
}

function renderTemplatesSsr(): string {
  const pdfWorkbooks = getPublicOperatorWorkbooks();
  return [
    '<section>',
    '  <h1>Lender-Ready Laundromat Templates, Fillable PDF Workbooks &amp; 13-Workbook Excel Vault</h1>',
    `  <p>${escapeHtml(SEO_METADATA.templates.directAnswer || SEO_METADATA.templates.description)}</p>`,
    '</section>',
    '<section>',
    '  <h2>Three Institutional Fillable PDF Workbooks (53 Total Pages)</h2>',
    `  <p><strong>${escapeHtml(OPERATOR_VAULT_BUNDLE.title)} (${escapeHtml(OPERATOR_VAULT_BUNDLE.priceDisplay)} — Save $${OPERATOR_VAULT_BUNDLE.savingsDollars}):</strong> ${escapeHtml(OPERATOR_VAULT_BUNDLE.subtitle)}</p>`,
    '  <ul>',
    ...pdfWorkbooks.map(
      (wb) =>
        `    <li><h3>${escapeHtml(wb.title)} — ${escapeHtml(wb.priceDisplay)} (${wb.pageCount} pages)</h3><p>${escapeHtml(wb.summary)}</p></li>`
    ),
    '  </ul>',
    '</section>',
    '<section id="excel-vault">',
    `  <h2>WashBizHub Excel Financial Model Vault (13 Spreadsheets · ${EXCEL_VAULT_TOTAL_FORMULAS.toLocaleString()} Live Formulas)</h2>`,
    '  <p>Every spreadsheet works in Microsoft Excel and Google Sheets with unlocked formulas, print-ready lender summaries, and direct benchmarks from The Laundromat Doctrine.</p>',
    '  <h3>Four Role-Based Bundles</h3>',
    '  <ul>',
    ...EXCEL_VAULT_BUNDLES.map(
      (b) =>
        `    <li><strong>${escapeHtml(b.name)} — ${escapeHtml(b.priceDisplay)} (Save $${b.savingsDollars}):</strong> ${escapeHtml(b.who)}. ${escapeHtml(b.pitch)} Includes ${escapeHtml(b.codes.join(', '))}.</li>`
    ),
    '  </ul>',
    '  <h3>All 13 Individual Vault Workbooks (XLS-01 to XLS-13)</h3>',
    '  <ul>',
    ...EXCEL_VAULT_WORKBOOKS.map(
      (wb) =>
        `    <li><strong>${escapeHtml(wb.code)}: ${escapeHtml(wb.title)} (${escapeHtml(wb.priceDisplay)}, ${wb.formulas} formulas)</strong> — ${escapeHtml(wb.promise)} Tabs: ${escapeHtml(wb.tabs.map((t) => t.name).join(', '))}.</li>`
    ),
    '  </ul>',
    '</section>',
    renderFaqSection('Laundromat Business Plan & Template Questions', TEMPLATES_AEO_FAQS),
  ].join('\n');
}

function renderPricingSsr(): string {
  return [
    '<section>',
    '  <h1>WashBizHub Pricing: CLEANBI™ Reports, Credit Packs &amp; Pro Underwriting Plans</h1>',
    `  <p>${escapeHtml(SEO_METADATA.pricing.directAnswer || SEO_METADATA.pricing.description)}</p>`,
    '</section>',
    '<section>',
    '  <h2>One-Time Reports &amp; Monthly Underwriting Plans</h2>',
    '  <ul>',
    ...ALL_PRICING_TIERS_ORDER.map((tierId) => {
      const tier = PRICING_TIERS[tierId];
      return `    <li><h3>${escapeHtml(tier.name)} — ${escapeHtml(tier.priceDisplay)} (${escapeHtml(tier.billingLabel)})</h3><p>${escapeHtml(tier.summary)}</p><ul>${tier.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul></li>`;
    }),
    '  </ul>',
    '</section>',
    '<section>',
    '  <h2>CLEANBI™ Pay-As-You-Go Credit Packs (Never Expire)</h2>',
    '  <ul>',
    ...CREDIT_PACK_ORDER.map((packId) => {
      const pack = CREDIT_PACKS[packId];
      return `    <li><strong>${escapeHtml(pack.name)} — ${escapeHtml(pack.priceDisplay)}</strong> (${pack.credits} full address &amp; competitor reports): ${escapeHtml(pack.tagline)}</li>`;
    }),
    '  </ul>',
    '  <p>All paid plans and workbooks are backed by our <a href="/refund-policy">30-Day Money-Back Guarantee</a>.</p>',
    '</section>',
  ].join('\n');
}

function renderCalculatorSsr(): string {
  return [
    '<section>',
    '  <h1>Laundromat Valuation Calculator &amp; SBA 7(a) Deal Simulator Pro</h1>',
    `  <p>${escapeHtml(SEO_METADATA.calculator.directAnswer || SEO_METADATA.calculator.description)}</p>`,
    '</section>',
    '<section>',
    '  <h2>Institutional Underwriting Guardrails Modeled Live</h2>',
    '  <ul>',
    '    <li><strong>SBA 7(a) 1.25x DSCR Max Bankable Offer:</strong> Solves for the maximum financeable purchase price under 10-year business-only or 25-year real-estate blended amortization.</li>',
    '    <li><strong>Rent-to-Revenue Guardrail:</strong> Measures Base Rent + NNN/CAM + Property Taxes + Insurance against gross revenue (target &lt;=20%, danger &gt;25%).</li>',
    '    <li><strong>Utility-to-Revenue Audit:</strong> Benchmarks combined water, sewer, gas, and electricity against the 18%–25% commercial range and cross-checks metered water turns.</li>',
    '    <li><strong>10-Year Transferable Lease Control:</strong> Screens remaining lease term plus guaranteed renewal options against SBA SOP 50 10 8.1 rules.</li>',
    '    <li><strong>11-Brand Equipment Depreciation &amp; Asset Floor:</strong> Models residual fair-market value for Dexter, Speed Queen, Huebsch, Continental Girbau, Electrolux, Wascomat, UniMac, Milnor, IPSO, Primus, and Maytag Commercial.</li>',
    '  </ul>',
    '</section>',
    renderFaqSection('Laundromat Valuation & SBA 7(a) Calculator FAQ', CALCULATOR_AEO_FAQS),
  ].join('\n');
}

function renderBuildoutSsr(): string {
  return [
    '<section>',
    '  <h1>Commercial Laundromat Mechanical &amp; Buildout Sizing Calculator</h1>',
    `  <p>${escapeHtml(SEO_METADATA.buildout.directAnswer || SEO_METADATA.buildout.description)}</p>`,
    '</section>',
    '<section>',
    '  <h2>Engineering Modules Included</h2>',
    '  <ul>',
    '    <li><strong>Tankless Water Heater Sizing (199,000 BTU):</strong> Computes peak hot water GPM, regional groundwater temperature rise (40°F–70°F), thermal efficiency (84% vs 95% condensing), surge buffer tank, and N+1 backup units.</li>',
    '    <li><strong>Dryer Exhaust Manifolds &amp; Make-Up Air:</strong> Sizes rigid 24–26 ga galvanized ductwork, 45° wyes, &gt;=1,200 FPM velocity, 220/288 sq in make-up air per stack, and ducted/louvered derates.</li>',
    '    <li><strong>Natural Gas Schedule 40 Piping:</strong> Calculates combined dryer + boiler BTU/hr load with 15% headroom and 1-inch rear equalization loops.</li>',
    '    <li><strong>200G Concrete Slab, Anchors &amp; ADA Clearances:</strong> Verifies 6-inch 3,500 PSI slabs, Grade 5 SAE anchor bolts, 1/2-inch non-shrink grout, 60-inch ADA turning circles, and agitator-to-200G retool ROI.</li>',
    '  </ul>',
    '</section>',
    renderFaqSection('Commercial Laundromat Buildout & Mechanical Sizing FAQ', BUILDOUT_AEO_FAQS),
  ].join('\n');
}

function renderMarketplaceSsr(): string {
  return [
    '<section>',
    '  <h1>Register for Off-Market Laundromat Alerts &amp; Confidential Deal Flow</h1>',
    `  <p>${escapeHtml(SEO_METADATA.buyers.directAnswer || SEO_METADATA.buyers.description)}</p>`,
    '</section>',
    '<section>',
    '  <h2>Why Most Deals Trade Off-Market — And How to Get Direct Alerts</h2>',
    '  <p>We never pad this board with fake or recycled filler listings. Most established laundromats trade privately under Mutual NDA so owners do not spook employees, customers, or landlords. Register your buying criteria on <a href="/buy">Buyer Criteria Intake</a> or set up Smart Match Alerts here to receive blind teasers directly when stores match your strike zone.</p>',
    '  <ul>',
    '    <li><strong>4-Pillar Buyer Alert Mandate:</strong> Lock in your target state/metro, asking-price range, store archetype (self-serve, WDF, or real-estate-included), and financing path (SBA 7(a) vs. cash).</li>',
    '    <li><strong>Mutual NDA + Proof-of-Funds Gate:</strong> Exact street addresses, lease abstracts, equipment schedules, and trailing P&amp;Ls unlock only after executing a binding Mutual NDA.</li>',
    '    <li><strong>Checkable Live Underwriting:</strong> Push any active public listing or private deal directly into <a href="/laundromat-valuation-calculator">Deal Simulator Pro</a> to test 1.25x SBA DSCR, &le;20% rent ratio, 18–25% utility verification, and SDE-to-EBITDA math above $1M.</li>',
    '    <li><strong>Selling a Store?</strong> Submit confidentially on <a href="/sell-your-laundromat">Sell Your Laundromat</a> to reach NDA-signed, proof-of-funds buyers across <a href="https://www.facebook.com/groups/thelaundromat/" target="_blank" rel="noopener noreferrer">Laundromats For Sale | WashBizHub (84k)</a>, <a href="https://www.facebook.com/groups/laundromatforsale/" target="_blank" rel="noopener noreferrer">Marketplace USA (~33k)</a>, and <a href="https://www.facebook.com/groups/laundromatbuysell/" target="_blank" rel="noopener noreferrer">Growth Strategies</a>.</li>',
    '  </ul>',
    '</section>',
  ].join('\n');
}

function renderSellersSsr(): string {
  return [
    '<section>',
    '  <h1>Sell Your Laundromat Confidentially — Free Broker Opinion of Value (BOV)</h1>',
    `  <p>${escapeHtml(SEO_METADATA.sellers.directAnswer || SEO_METADATA.sellers.description)}</p>`,
    '</section>',
    '<section>',
    '  <h2>What Happens After You Submit — 4-Step Process &amp; Timeline</h2>',
    '  <ol>',
    '    <li><strong>Step 1 · Day 0 (Confidential Intake):</strong> Share city/state, approximate gross revenue, SDE, and lease status—or upload a P&amp;L. Your store name and street address stay off public portals, with zero contact to employees, customers, or your landlord.</li>',
    '    <li><strong>Step 2 · Within 24–48 Hours (Line-Item Recast &amp; Call With Nick Kremers):</strong> Nicholas Kremers reviews your rent-to-revenue (&le;20% target, &gt;25% warning), utility ratio (18–25% check), 10-year SBA lease control, and equipment age, then walks through your As-Is vs. Exit-Optimized valuation range by phone.</li>',
    '    <li><strong>Step 3 · Days 3–14 (Blind Teaser &amp; Mutual NDA + Proof-of-Funds Gate):</strong> If you choose to list, we circulate a blind profile (no store name or address) across <a href="https://www.facebook.com/groups/thelaundromat/" target="_blank" rel="noopener noreferrer">Laundromats For Sale | WashBizHub (84k)</a>, <a href="https://www.facebook.com/groups/laundromatforsale/" target="_blank" rel="noopener noreferrer">Marketplace USA (~33k)</a>, <a href="https://www.facebook.com/groups/laundromatbuysell/" target="_blank" rel="noopener noreferrer">Growth Strategies</a>, and active buyer mandates. Every buyer signs a Mutual NDA and verifies Proof of Funds before seeing your street address.</li>',
    '    <li><strong>Step 4 · Weeks 3–10 (After-Hours Tours, 1.25x DSCR SBA Package &amp; Closing):</strong> Scheduled off-hours site visits, lender-ready SDE/EBITDA recast (switching to EBITDA above $1M), SBA 7(a) 1.25x DSCR package assembly, and LOI-to-closing coordination.</li>',
    '  </ol>',
    '</section>',
    '<section>',
    '  <h2>Who Calls You: Nicholas Kremers · Grand Stage Exits</h2>',
    `  <p><strong>${escapeHtml(GSE_CONTACT.brokerName)}</strong> (${escapeHtml(GSE_CONTACT.brokerRoleLine)}) is a third-generation laundromat operator, founder of WashBizHub, and co-author of <em>The Laundromat Doctrine</em> with Laundromat Larry Larsen. Direct Grand Stage Exits Desk: <strong>${escapeHtml(GSE_CONTACT.deskPhoneDisplay)}</strong> | <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}">${escapeHtml(SUPPORT_EMAIL)}</a>.</p>`,
    '  <h3>Straight Answer: Broker Relationship &amp; Commission Disclosure</h3>',
    '  <p>WashBizHub is independently owned by Nick Kremers, who is also an independently contracted business broker with Grand Stage Exits. Your BOV and valuation math are free and follow the exact same published rules on every deal; Nick only earns a brokerage commission if you choose to list and close through Grand Stage Exits.</p>',
    '  <p>Want to test your own numbers first? Run the <a href="/laundromat-valuation-calculator">Laundromat Valuation Calculator</a> or review <a href="/templates#excel-vault">XLS-08 Exit Readiness &amp; Seller Recast</a>.</p>',
    '</section>',
  ].join('\n');
}

function renderFundingSsr(): string {
  return [
    '<section>',
    '  <h1>Commercial Laundromat Funding, SBA 7(a) Loans &amp; Equipment Financing Hub</h1>',
    `  <p>${escapeHtml(SEO_METADATA.funding.directAnswer || SEO_METADATA.funding.description)}</p>`,
    '</section>',
    '<section>',
    '  <h2>Specialized Capital &amp; Equipment Partners</h2>',
    '  <ul>',
    '    <li><strong>SBA 7(a) &amp; 504 Acquisition Lending:</strong> 10-year business-only financing or 25-year real-estate blended amortization for 51%+ owner-occupied stores at 1.25x minimum DSCR.</li>',
    '    <li><strong>Commercial Equipment Financing &amp; Retools:</strong> Dedicated 24–84 month washer, dryer, and payment-system financing programs for store retools, buildouts, and high-spin upgrades.</li>',
    '    <li><strong>Working Capital &amp; Bridge Liquidity:</strong> Rapid 24–72 hour funding lines for lease deposits, store refreshes, WDF expansion, and urgent equipment or HVAC repairs.</li>',
    '  </ul>',
    '</section>',
    renderFaqSection('Commercial Laundromat Financing & SBA 7(a) FAQ', FUNDING_AEO_FAQS),
  ].join('\n');
}

function renderBlogIndexSsr(publishedPosts: readonly BlogPostRecord[]): string {
  const published = publishedPosts.filter((p) => p.status === 'published');
  return [
    '<section>',
    '  <h1>Laundromat Valuation, SBA 7(a) Financing &amp; Due Diligence Guides</h1>',
    `  <p>${escapeHtml(SEO_METADATA.blog.directAnswer || SEO_METADATA.blog.description)}</p>`,
    '</section>',
    '<section>',
    `  <h2>Published Operator Playbooks (${published.length} Guides)</h2>`,
    ...published.map(
      (post) => [
        '<article style="margin-bottom:24px;padding-bottom:16px;border-bottom:1px solid #1E293B;">',
        `  <h3><a href="/blog/${encodeURIComponent(post.slug)}" style="color:#E5C989;">${escapeHtml(post.seoTitle || post.title)}</a></h3>`,
        `  <p><strong>${escapeHtml(post.category)}</strong> &middot; ${escapeHtml(post.cityState || 'United States')} &middot; ${Math.max(1, Math.round(post.readTimeMinutes || 6))} min read</p>`,
        `  <p>${escapeHtml(post.metaDescription || post.excerpt)}</p>`,
        '</article>',
      ].join('\n')
    ),
    '</section>',
  ].join('\n');
}

function renderBlogArticleSsr(
  post: BlogPostRecord,
  publishedPosts: readonly BlogPostRecord[],
  section: { label: string; path: string } = { label: 'Blog', path: '/blog' }
): string {
  const related = publishedPosts
    .filter((p) => p.status === 'published' && p.slug !== post.slug)
    .slice(0, 4);

  const bodyHtml = renderSafeMarkdownToHtml(post.markdownBody || post.excerpt || '');
  const faqsHtml =
    Array.isArray(post.faqs) && post.faqs.length > 0
      ? renderFaqSection('Frequently Asked Questions', post.faqs)
      : '';

  return [
    '<article>',
    `  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="${section.path}">${escapeHtml(section.label)}</a></nav>`,
    `  <h1>${escapeHtml(post.title)}</h1>`,
    `  <p>By <strong>${escapeHtml(post.authorName || OPERATOR_NAME)}</strong> (${escapeHtml(post.authorRole || 'Founder & Managing Operator')}) &middot; ${escapeHtml(post.category)} &middot; ${Math.max(1, Math.round(post.readTimeMinutes || 6))} min read</p>`,
    post.directAnswer
      ? `  <section data-testid="direct-answer-box"><h2>Direct Answer</h2><p>${escapeHtml(post.directAnswer)}</p></section>`
      : '',
    `  <div>${bodyHtml}</div>`,
    faqsHtml,
    '</article>',
    related.length > 0
      ? [
          '<aside>',
          '  <h2>More Laundromat Underwriting Guides</h2>',
          '  <ul>',
          ...related.map(
            (r) =>
              `    <li><a href="${getArticleCanonicalPath(r.slug)}">${escapeHtml(r.seoTitle || r.title)}</a></li>`
          ),
          '  </ul>',
          '</aside>',
        ].join('\n')
      : '',
  ].join('\n');
}

function renderInsightsIndexSsr(publishedPosts: readonly BlogPostRecord[]): string {
  const guides = EXIT_STRATEGY_GUIDE_SLUGS.map((slug) =>
    publishedPosts.find((p) => p.status === 'published' && p.slug === slug)
  ).filter((p): p is BlogPostRecord => Boolean(p));
  return [
    '<section>',
    '  <h1>Selling a Laundromat: Exit &amp; Pricing Insights</h1>',
    `  <p>${escapeHtml(SEO_METADATA.insights.description)}</p>`,
    '  <p>Each guide is written from three generations of buying, building and selling real stores, and uses the same valuation rules as the free <a href="/laundromat-valuation-calculator">laundromat valuation calculator</a>. If you are on the buying side, start with the <a href="/blog">buying and valuation guides</a> instead.</p>',
    '</section>',
    '<section>',
    '  <h2>Seller guides</h2>',
    ...guides.map(
      (post) =>
        `  <article><h3><a href="${getArticleCanonicalPath(post.slug)}">${escapeHtml(post.seoTitle || post.title)}</a></h3><p>${escapeHtml(post.metaDescription || post.excerpt)}</p></article>`
    ),
    '</section>',
    '<section>',
    '  <h2>Before you list</h2>',
    '  <ul>',
    '    <li><a href="/laundromat-valuation-calculator">Value your store</a>: a bank-ready range, the value after fixes, and the fixes that add the most.</li>',
    '    <li><a href="/utility-bill-scanner">Check your water and utility bills</a>: buyers will test your reported revenue against them.</li>',
    '    <li><a href="/sell-your-laundromat">Sell confidentially</a>: how a private sale works, with no listing pressure.</li>',
    '  </ul>',
    '</section>',
  ].join('\n');
}

function renderToolPageSsr(page: {
  h1: string;
  intro: string;
  checksHeading: string;
  checks: readonly string[];
  steps: readonly string[];
  faqs: readonly SchemaFaqPair[];
  related: ReadonlyArray<{ href: string; label: string }>;
}): string {
  return [
    '<section>',
    `  <h1>${escapeHtml(page.h1)}</h1>`,
    `  <p>${escapeHtml(page.intro)}</p>`,
    '</section>',
    '<section>',
    `  <h2>${escapeHtml(page.checksHeading)}</h2>`,
    '  <ul>',
    ...page.checks.map((item) => `    <li>${escapeHtml(item)}</li>`),
    '  </ul>',
    '</section>',
    '<section>',
    '  <h2>How to use it</h2>',
    '  <ol>',
    ...page.steps.map((step) => `    <li>${escapeHtml(step)}</li>`),
    '  </ol>',
    '</section>',
    renderFaqSection(`${page.h1}: common questions`, page.faqs),
    '<nav aria-label="Related tools">',
    '  <h2>Related tools</h2>',
    '  <ul>',
    ...page.related.map((link) => `    <li><a href="${link.href}">${escapeHtml(link.label)}</a></li>`),
    '  </ul>',
    '</nav>',
  ].join('\n');
}

const TOOL_PAGES = {
  '/due-diligence': {
    h1: 'Laundromat Due Diligence and Lease Trap Auditor',
    intro: SEO_METADATA.dueDiligence.directAnswer || SEO_METADATA.dueDiligence.description,
    checksHeading: 'What the auditor checks',
    checks: [
      'Lease terms: remaining years plus guaranteed renewal options, relocation or demolition clauses, and NNN or CAM pass-throughs that eat into cash flow.',
      'Building mechanicals: water heater capacity, dryer venting, gas supply, electrical service and drains, priced as deductions from the offer.',
      'Equipment age from serial plates, so the price reflects replacement cost instead of the seller description.',
      'Local competition and new permits within a mile that could split the customer base after you close.',
      'Metered water and sewer bills against the reported revenue in three years of tax returns, the fastest way to catch inflated books.',
    ],
    steps: [
      'Enter the asking price and the reported revenue and cash flow.',
      'Work through each risk category and mark what you have verified.',
      'Review the capital expense deductions the auditor calculates.',
      'Use the deductions to set your offer or a retrade before you waive contingencies.',
    ],
    faqs: [
      {
        question: 'What should I check before buying a laundromat?',
        answer:
          'Start with the lease, because a bank will not finance a store without enough guaranteed term. Then verify revenue against metered water bills, date the equipment from serial plates, inspect the mechanicals, and look for new competition nearby.',
      },
      {
        question: 'How do water bills verify laundromat revenue?',
        answer:
          'Every wash uses a predictable amount of water, so metered usage implies roughly how many loads ran and what they should have earned. A large gap between that and the reported revenue is a red flag worth resolving before closing.',
      },
    ],
    related: [
      { href: '/laundromat-valuation-calculator', label: 'Laundromat valuation calculator' },
      { href: '/utility-bill-scanner', label: 'Water and utility bill checker' },
      { href: '/deal-analyzer', label: 'Deal analyzer and SBA 7(a) simulator' },
      { href: '/blog/laundromat-due-diligence-checklist-30-day-schedule', label: '30-day laundromat due diligence checklist' },
    ],
  },
  '/business-valuation': {
    h1: "What's Your Business Worth?",
    intro:
      'The same SDE discipline behind the WashBizHub laundromat calculator, applied to almost any small business: pick your industry, enter the earnings you know, and get an honest value range with the multiple behind it and a Kremers Score that says how much of the picture the estimate actually has.',
    checksHeading: 'What the tool shows',
    checks: [
      'A value range — low, most likely, high — from the published closed-sale multiple band for your industry, never a single invented number.',
      'The Kremers Score: a 0 to 100 confidence grade that rises with documented financials, revenue, lease runway and track record, and falls when the picture is thin.',
      'The factors moving your value up or down, in plain language: owner involvement, lease years remaining, revenue trend, rent load and earnings size.',
      'An SBA bankability screen at the standard 1.25x coverage test, with the highest price the earnings can support when coverage falls short.',
      'Real estate priced as its own line when it is in the deal — never blended into the earnings multiple.',
    ],
    steps: [
      'Pick your type of business from the industry list.',
      'Enter your SDE or EBITDA — or build SDE from net income plus the standard owner add-backs.',
      'Add the optional pieces you know: revenue, rent, lease years, years in business, owner involvement.',
      'Review the range and the Kremers Score, then request the full confidential broker report if you want it pressure-tested.',
    ],
    faqs: [
      {
        question: 'How are small businesses usually valued?',
        answer:
          'Most small owner-operated businesses sell for a multiple of SDE (seller discretionary earnings) set by their industry. Closed-sale data from sources like DealStats and BizBuySell puts most industries between roughly 1.3x and 4.5x, adjusted for owner involvement, lease runway, revenue trend and earnings size.',
      },
      {
        question: 'What is the Kremers Score?',
        answer:
          'A plain 0 to 100 confidence grade for the estimate itself. A high score means the range rests on documented financials and a complete picture; a low score means the range is wide and a broker review would tighten it. It grades the estimate, not the business.',
      },
      {
        question: 'Is the real estate included in the value?',
        answer:
          'Only as its own line, at a value you supply from an appraisal or comparable sales. The business multiple is never applied to real estate, and the tool never estimates property value for you.',
      },
    ],
    related: [
      { href: '/laundromat-valuation-calculator', label: 'Laundromat valuation calculator with CLEANBI grade' },
      { href: '/sell-your-laundromat', label: 'Sell your laundromat confidentially' },
      { href: '/deal-analyzer', label: 'Deal analyzer and SBA 7(a) simulator' },
      { href: '/funding', label: 'Business financing options' },
    ],
  },
  '/deal-analyzer': {
    h1: 'Laundromat Deal Analyzer and SBA 7(a) Simulator',
    intro:
      'Model a laundromat purchase the way a lender will: price, cash flow, financing structure and equipment value in one place, with the SBA guardrails that decide whether the deal gets funded.',
    checksHeading: 'What the analyzer models',
    checks: [
      'SBA 7(a) and 504 financing with seller standby notes, for capital stacks up to $3.5 million.',
      'Debt coverage at the asking price against the 1.25x minimum most SBA lenders require.',
      'Valuation from SDE and EBITDA multiples, cross-checked against an equipment-based asset floor.',
      'Business-only deals on 10-year terms and real estate deals on 25-year amortization.',
      'Water-bill revenue checks and a five-year projection of cash flow and equity.',
    ],
    steps: [
      'Load an example deal or enter the asking price, revenue, cash flow and rent.',
      'Choose the financing structure and down payment.',
      'Adjust the lease term and equipment age to see how the bankable price moves.',
      'Export the results for your lender or broker.',
    ],
    faqs: [
      {
        question: 'What debt coverage do SBA lenders want for a laundromat?',
        answer:
          'Most SBA 7(a) lenders look for cash flow of at least 1.25 times the annual debt payments. The analyzer solves for the highest price that still clears that line.',
      },
      {
        question: 'Can I finance the real estate with the business?',
        answer:
          'Yes. When the building is included, the real estate portion can typically be amortized over 25 years, which lowers the payment and raises the price a buyer can support.',
      },
    ],
    related: [
      { href: '/laundromat-valuation-calculator', label: 'Laundromat valuation calculator' },
      { href: '/due-diligence', label: 'Due diligence and lease trap auditor' },
      { href: '/funding', label: 'Laundromat financing options' },
      { href: '/blog/how-to-buy-a-laundromat-sba-7a-seller-financing-guide', label: 'How to buy a laundromat with SBA 7(a) and seller financing' },
    ],
  },
  '/store-command': {
    h1: 'Laundromat Operations and Profit Dashboard',
    intro: SEO_METADATA.storeCommand.description,
    checksHeading: 'What it tracks',
    checks: [
      'Revenue per square foot against the $160 per square foot benchmark used for top-performing stores.',
      'Water, electric and gas bills, scanned and turned into cost per load and leak alerts.',
      'Ten what-if levers, such as vend prices, dryer time and hours, to see which one moves profit most.',
      'Wash-dry-fold break-even, including the pounds per shift a paid attendant needs to cover.',
      'Pickup and delivery route density, so each added stop earns more than it costs.',
    ],
    steps: [
      'Add your store and its monthly revenue and expenses.',
      'Upload recent utility bills to set your cost per load.',
      'Test the what-if levers to find your best next change.',
      'Track the same numbers month to month to see what changed.',
    ],
    faqs: [
      {
        question: 'What is a good revenue per square foot for a laundromat?',
        answer:
          'Strong stores often produce around $160 per square foot per year. The dashboard shows where your store sits against that benchmark and which levers close the gap.',
      },
      {
        question: 'Is wash-dry-fold worth adding?',
        answer:
          'It depends on volume. The break-even calculator shows how many pounds per shift an attendant must process before the service adds profit instead of payroll.',
      },
    ],
    related: [
      { href: '/utility-bill-scanner', label: 'Water and utility bill checker' },
      { href: '/error-codes', label: 'Commercial laundry error codes' },
      { href: '/superstore', label: 'Laundromat parts and supplies' },
      { href: '/blog/wash-dry-fold-pricing-profit-margin-guide-laundromats', label: 'Wash-dry-fold pricing and margin guide' },
    ],
  },
  '/utility-bill-scanner': {
    h1: 'Laundromat Water and Utility Bill Checker',
    intro: SEO_METADATA.utilityBillScanner.description,
    checksHeading: 'What it calculates',
    checks: [
      'Cost per load from your water, sewer, electric and gas charges.',
      'Utility cost as a share of revenue, compared with the range healthy stores run at.',
      'The gross revenue implied by metered water use, to test reported sales.',
      'Leak alerts when usage jumps without a matching rise in revenue.',
    ],
    steps: [
      'Upload a photo or PDF of a recent water, electric or gas bill.',
      'Confirm the usage and charges the scanner reads.',
      'Enter the revenue for the same period.',
      'Review cost per load, the implied revenue and any alerts.',
    ],
    faqs: [
      {
        question: 'What share of revenue should laundromat utilities be?',
        answer:
          'Combined water, sewer, gas and electricity commonly run in the high teens to mid twenties as a percentage of revenue. A store well outside that range deserves a closer look.',
      },
      {
        question: 'Can I check a seller\'s numbers with water bills?',
        answer:
          'Yes. Metered water use implies roughly how many loads ran. Comparing that with the reported revenue is one of the most reliable checks a buyer can make.',
      },
    ],
    related: [
      { href: '/due-diligence', label: 'Due diligence and lease trap auditor' },
      { href: '/store-command', label: 'Operations and profit dashboard' },
      { href: '/blog/water-bill-revenue-audit-and-day-count-due-diligence', label: 'Water-bill revenue audit guide' },
    ],
  },
  '/buy': {
    h1: 'Buy a Laundromat: Share Your Buying Criteria',
    intro:
      'Tell us what you are looking for, including location, budget, store type and timeline, and Nick Kremers, a third-generation operator and independently contracted broker with Grand Stage Exits, will reach out when a store fits.',
    checksHeading: 'What to include',
    checks: [
      'Target states or metro areas, and whether you would relocate.',
      'Purchase budget and how you plan to finance it, such as SBA 7(a) or cash.',
      'Attended or unattended stores, and any interest in wash-dry-fold or delivery.',
      'Your timeline to close.',
    ],
    steps: [
      'Fill out the short buyer form.',
      'Grade any store you are considering with the free CLEANBI location grade.',
      'Check the numbers with the valuation calculator and deal analyzer before you make an offer.',
    ],
    faqs: [
      {
        question: 'How much money do I need to buy a laundromat?',
        answer:
          'With SBA 7(a) financing, buyers typically put down around 10 to 20 percent of the price plus working capital. The deal analyzer shows the down payment and debt coverage for a specific store.',
      },
      {
        question: 'Is WashBizHub a broker?',
        answer:
          'WashBizHub is independently owned by Nick Kremers, who is also an independently contracted broker with Grand Stage Exits and may earn a commission on its listings. The valuation tools apply the same published method to every deal.',
      },
    ],
    related: [
      { href: '/marketplace', label: 'Laundromats for sale' },
      { href: '/laundromat-valuation-calculator', label: 'Laundromat valuation calculator' },
      { href: '/deal-analyzer', label: 'Deal analyzer and SBA 7(a) simulator' },
      { href: '/blog/how-to-buy-a-laundromat-sba-7a-seller-financing-guide', label: 'How to buy a laundromat' },
    ],
  },
} as const;

const GSE_DESK_PHONE_DISPLAY = '(833) 473-9487 ext. 1008';
const GSE_DESK_TEL_HREF = 'tel:+1-833-473-9487;ext=1008';

function renderTrustPageSsr(route: 'contact' | 'privacy' | 'tos' | 'refund-policy'): string {
  if (route === 'contact') {
    return [
      '<section>',
      '  <h1>Contact WashBizHub — Brokerage Desk, Valuation &amp; Support</h1>',
      `  <p>${escapeHtml(SEO_METADATA.contact.description)}</p>`,
      `  <p>Direct Email: <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}">${escapeHtml(SUPPORT_EMAIL)}</a></p>`,
      '  <p>Reach out for confidential laundromat valuations, buyer acquisition matching, SBA lender introductions, Excel Template Vault licensing, or enterprise Broker/Elite subscriptions.</p>',
      `  <p>Valuation desk: <a href="${GSE_DESK_TEL_HREF}">${GSE_DESK_PHONE_DISPLAY}</a>. Nick Kremers answers valuation and buying questions personally.</p>`,
      '</section>',
      '<section>',
      '  <h2>What to contact us about</h2>',
      '  <ul>',
      '    <li><strong>Selling a store:</strong> a confidential valuation and a plan to raise the price before you list. Start with the <a href="/laundromat-valuation-calculator">free valuation calculator</a>.</li>',
      '    <li><strong>Buying a store:</strong> share your criteria on the <a href="/buy">buyer page</a> and check any listing with the <a href="/due-diligence">due diligence auditor</a>.</li>',
      '    <li><strong>Financing:</strong> SBA 7(a), equipment and retool financing introductions on the <a href="/funding">financing page</a>.</li>',
      '    <li><strong>Billing and refunds:</strong> every paid report and plan carries a 30-day money-back guarantee; see the <a href="/refund-policy">refund policy</a>.</li>',
      '  </ul>',
      '</section>',
    ].join('\n');
  }
  if (route === 'refund-policy') {
    return [
      '<section>',
      '  <h1>30-Day Money-Back Guarantee &amp; Refund Policy</h1>',
      `  <p>${escapeHtml(SEO_METADATA.refundPolicy.description)}</p>`,
      `  <p>Every WashBizHub paid CLEANBI™ report, Acquisition Memo, PDF workbook, Excel model, and subscription is backed by our transparent 30-day money-back guarantee. Email <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}">${escapeHtml(SUPPORT_EMAIL)}</a> with your Stripe receipt for fast resolution.</p>`,
      '</section>',
    ].join('\n');
  }
  if (route === 'privacy') {
    return [
      '<section>',
      '  <h1>WashBizHub Privacy Policy</h1>',
      `  <p>${escapeHtml(SEO_METADATA.privacy.description)}</p>`,
      '  <p>WashBizHub collects only the information necessary to deliver location underwriting, Stripe payment processing, Mutual NDA execution, and requested brokerage introductions. We never sell confidential store financials or personal contact lists.</p>',
      '</section>',
    ].join('\n');
  }
  return [
    '<section>',
    '  <h1>WashBizHub Terms of Service</h1>',
    `  <p>${escapeHtml(SEO_METADATA.tos.description)}</p>`,
    '  <p>WashBizHub underwriting models, CLEANBI™ scores, calculators, and downloadable workbooks provide commercial financial analysis for informational decision support. Buyers and sellers should verify all figures independently with licensed legal, tax, and lending professionals before closing.</p>',
    '</section>',
  ].join('\n');
}

function renderErrorCodesHubSsr(): string {
  const highFrequencyCodes: ReadonlyArray<readonly [string, string, string, string]> = [
    ['Speed Queen OFFLINE', 'Network / Card Reader', 'Quantum control lost connection to card reader or gateway', 'Cycle power at breaker, verify RJ45/RS-485 harness, and confirm gateway router uplink.'],
    ['Speed Queen EC03 / E:03', 'Commercial Washer', 'Drain timeout or slow drain detected', 'Clean coin trap and lint strainer, inspect 3-inch drain valve motor, and check standpipe blockage.'],
    ['Speed Queen 5L / SL', 'Commercial Washer', 'Door lock / latch sensing fault', 'Verify door strike alignment, inspect door lock solenoid coil resistance, and check harness continuity.'],
    ['Speed Queen E2 / E:02', 'Commercial Washer / Dryer', 'Temperature thermistor or water-fill sensor error', 'Test NTC thermistor resistance at room temp (~10kΩ) and inspect inlet valve screens for sediment.'],
    ['Speed Queen E07 / E:07', 'Commercial Washer', 'Drive motor inverter or communication fault', 'Check VFD inverter LED status, inspect belt tension and motor bearings, and reset main control.'],
    ['Speed Queen DECLINED / CARD BAD', 'Payment System', 'Card read failure or declined authorization', 'Clean magnetic/NFC reader head, verify merchant processor uptime, and confirm machine ID mapping.'],
    ['Speed Queen SR / 5R / E:P5', 'Quantum Control', 'Switch / memory / EEPROM configuration alert', 'Inspect control overlay ribbon cable, verify dip-switch/program settings, and check 24V transformer output.'],
    ['Dexter F2 / DF05', 'Dexter Washer / Dryer', 'Drain or airflow / temperature sensor fault', 'Clear drain valve diaphragm (F2) or vacuum lint compartment, verify sail switch and exhaust airflow (DF05).'],
    ['ADC ROTATION', 'ADC Commercial Dryer', 'Basket rotation sensor did not detect drum movement', 'Inspect drive belt and idler pulley, check rotation sensor gap/magnet, and verify tumbler motor relay.'],
    ['Greenwald OFFLINE / EC-01', 'Greenwald Card System', 'SmartCard reader offline or communication timeout', 'Reseat reader interface cable, check local hub power supply, and verify machine address firmware.'],
    ['Milnor E4', 'Milnor Commercial Washer', 'Water level or drain timeout fault', 'Inspect air-dome pressure tube for clogs, test drain valve actuator, and verify water inlet pressure.'],
  ];

  return [
    '<section>',
    '  <h1>Commercial Laundromat Error Code Lookup &amp; Repair Guide</h1>',
    `  <p>${escapeHtml(SEO_METADATA.errorCodes.directAnswer || SEO_METADATA.errorCodes.description)}</p>`,
    '</section>',
    '<section>',
    '  <h2>High-Frequency Speed Queen, Dexter, ADC &amp; Card-Reader Fault Quick Reference</h2>',
    '  <p>Instant field diagnostics for the most searched commercial washer, dryer, and payment-system error codes across self-serve laundromats:</p>',
    '  <table>',
    '    <thead><tr><th>Brand &amp; Code</th><th>System</th><th>Meaning</th><th>First Technician Check</th></tr></thead>',
    '    <tbody>',
    ...highFrequencyCodes.map(
      ([code, sys, meaning, fix]) =>
        `      <tr><td><strong>${escapeHtml(code)}</strong></td><td>${escapeHtml(sys)}</td><td>${escapeHtml(meaning)}</td><td>${escapeHtml(fix)}</td></tr>`
    ),
    '    </tbody>',
    '  </table>',
    '</section>',
    '<section>',
    `  <h2>All ${PUBLIC_ERROR_CODES.length} Full Step-by-Step Commercial Laundry Fault Guides</h2>`,
    '  <ul>',
    ...PUBLIC_ERROR_CODES.map(
      (item) =>
        `    <li><h3><a href="/error-codes/${encodeURIComponent(item.slug)}" style="color:#E5C989;">${escapeHtml(item.manufacturer)} ${escapeHtml(item.code)} — ${escapeHtml(item.title)}</a></h3><p>${escapeHtml(item.description)} (${escapeHtml(item.machineType)}, ~${item.estimatedRepairTime} min, ${escapeHtml(item.severity)} severity)</p></li>`
    ),
    '  </ul>',
    '</section>',
    '<section>',
    '  <h2>Connected Equipment Diagnostics &amp; Replacement Parts</h2>',
    '  <p><a href="/superstore">Shop OEM Dryer Belts, Drain Valves &amp; Field Tech Tools</a> &middot; <a href="/machine-scanner">Check Machine Residual Value vs. Repair Cost</a> &middot; <a href="/equipment">Price a Full Commercial Retool</a> &middot; <a href="/store-command">Track Machine Downtime in Store Command</a></p>',
    '</section>',
  ].join('\n');
}

function renderErrorCodeDetailSsr(item: PublicErrorCodeRecord): string {
  const related = getRelatedErrorCodes(item, 6);
  return [
    '<article>',
    '  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/error-codes">Error Codes</a></nav>',
    `  <h1>${escapeHtml(item.manufacturer)} Error Code ${escapeHtml(item.code)} — ${escapeHtml(item.title)}</h1>`,
    `  <p>${escapeHtml(item.description)}</p>`,
    item.modelSeries
      ? `  <p><strong>Models:</strong> ${escapeHtml(item.modelSeries)} &middot; <strong>Machine Type:</strong> ${escapeHtml(item.machineType)} &middot; <strong>Estimated Repair Time:</strong> ~${item.estimatedRepairTime} minutes (${escapeHtml(item.skillLevel)})</p>`
      : '',
    '  <section>',
    '    <h2>Technician Quick Fix</h2>',
    `    <p>${escapeHtml(item.quickFix)}</p>`,
    '  </section>',
    '  <section>',
    '    <h2>Step-by-Step Troubleshooting Procedure</h2>',
    '    <ol>',
    ...item.troubleshootingSteps.map((step) => `      <li>${escapeHtml(step)}</li>`),
    '    </ol>',
    '  </section>',
    '  <section>',
    '    <h2>Service &amp; Test Mode Entry</h2>',
    `    <p>${escapeHtml(item.testModeEntry)}</p>`,
    '  </section>',
    '  <section>',
    '    <h2>Most Likely Causes</h2>',
    '    <ul>',
    ...item.possibleCauses.map((cause) => `      <li>${escapeHtml(cause)}</li>`),
    '    </ul>',
    '  </section>',
    '  <section>',
    '    <h2>OEM Replacement Parts &amp; Estimated Pricing</h2>',
    '    <ul>',
    ...item.partsWithPricing.map(
      (part) =>
        `      <li><strong>${escapeHtml(part.name)}</strong> (Part #${escapeHtml(part.partNumber)}, ${escapeHtml(part.supplier)}) — $${part.price}</li>`
    ),
    '    </ul>',
    '  </section>',
    '</article>',
    related.length > 0
      ? [
          '<aside>',
          '  <h2>Related Commercial Laundry Error Codes</h2>',
          '  <ul>',
          ...related.map(
            (rel) =>
              `    <li><a href="/error-codes/${encodeURIComponent(rel.slug)}">${escapeHtml(rel.manufacturer)} ${escapeHtml(rel.code)} — ${escapeHtml(rel.title)}</a></li>`
          ),
          '  </ul>',
          '</aside>',
        ].join('\n')
      : '',
  ].join('\n');
}

function renderMarketsHubSsr(): string {
  const allStates = Object.values(STATE_DATA).sort((a, b) => a.name.localeCompare(b.name));
  return [
    '<section>',
    '  <h1>U.S. Laundromat Market Guides: Rent Ratios, SDE Multiples &amp; Utility Benchmarks</h1>',
    `  <p>${escapeHtml(SEO_METADATA.markets.directAnswer || SEO_METADATA.markets.description)}</p>`,
    '</section>',
    '<section>',
    `  <h2>${METRO_MARKET_GUIDES.length} Major U.S. Laundromat Acquisition Metros</h2>`,
    '  <ul>',
    ...METRO_MARKET_GUIDES.map(
      (m) =>
        `    <li><h3><a href="/markets/${encodeURIComponent(m.slug)}" style="color:#E5C989;">${escapeHtml(m.city)}, ${escapeHtml(m.state)} Laundromats for Sale &amp; Market Guide (${escapeHtml(m.sdeMultipleBand)})</a></h3><p>${m.renterSharePct}% renter share &middot; Rent ${escapeHtml(m.avgCommercialRentSqFt)} &middot; Electric ${m.commercialElectricCentsKwh}&cent;/kWh &middot; Gas $${m.commercialGasPerMcf}/Mcf &middot; Inlet Water ${m.groundwaterTempF}&deg;F. ${escapeHtml(m.localUnderwritingNotes[0])}</p></li>`
    ),
    '  </ul>',
    '</section>',
    '<section>',
    `  <h2>All ${allStates.length} U.S. State Laundromat Valuation &amp; Utility Guides</h2>`,
    '  <p>Browse state-by-state U.S. EIA commercial electricity and natural gas baselines, mapped laundromat counts, average sale prices, and renter demographics:</p>',
    '  <ul>',
    ...allStates.map(
      (s) =>
        `    <li><a href="/markets/${encodeURIComponent(s.slug)}" style="color:#E5C989;">${escapeHtml(s.name)} (${escapeHtml(s.abbr)}) Laundromat Market Guide</a> — ${escapeHtml(s.laundromatCount)} stores &middot; Avg Sale ${escapeHtml(s.avgSalePrice)} &middot; ${escapeHtml(s.demographics.renterPercentage)} renters</li>`
    ),
    '  </ul>',
    '</section>',
  ].join('\n');
}

function renderMetroMarketDetailSsr(metro: MetroMarketGuide): string {
  const related = METRO_MARKET_GUIDES.filter(
    (m) => m.slug !== metro.slug && m.region === metro.region
  ).slice(0, 4);
  const parentState = Object.values(STATE_DATA).find(
    (s) => s.abbr.toUpperCase() === metro.state.toUpperCase()
  );
  const rentPct = Math.round(
    ((metro.sampleSbaDeal.monthlyRent * 12) / metro.sampleSbaDeal.annualGross) * 100
  );
  return [
    '<article>',
    `  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/markets">U.S. Markets</a>${parentState ? ` / <a href="/markets/${encodeURIComponent(parentState.slug)}">${escapeHtml(parentState.name)}</a>` : ''}</nav>`,
    `  <h1>Buying &amp; Valuing a Laundromat in ${escapeHtml(metro.city)}, ${escapeHtml(metro.state)}</h1>`,
    `  <p>2026 operator benchmarks for ${escapeHtml(metro.metroLabel)}, ${escapeHtml(metro.stateName)}: ${metro.renterSharePct}% renter share, $${metro.medianHouseholdIncome.toLocaleString()} median household income, ${escapeHtml(metro.sdeMultipleBand)} typical SDE multiple, ${escapeHtml(metro.avgCommercialRentSqFt)} commercial rent, ${metro.commercialElectricCentsKwh}&cent;/kWh commercial electricity, $${metro.commercialGasPerMcf}/Mcf commercial gas, and ${metro.groundwaterTempF}&deg;F inlet groundwater temperature.${parentState ? ` Compare statewide benchmarks in our <a href="/markets/${encodeURIComponent(parentState.slug)}">${escapeHtml(parentState.name)} Laundromat Market Guide</a>.` : ''}</p>`,
    '  <section>',
    `    <h2>Operator Underwriting Realities in ${escapeHtml(metro.city)}, ${escapeHtml(metro.state)}</h2>`,
    '    <ul>',
    ...metro.localUnderwritingNotes.map((note) => `      <li>${escapeHtml(note)}</li>`),
    '    </ul>',
    '  </section>',
    '  <section>',
    '    <h2>Priority High-Renter Corridors</h2>',
    '    <ul>',
    ...metro.targetCorridors.map((c) => `      <li>${escapeHtml(c)}</li>`),
    '    </ul>',
    '  </section>',
    '  <section>',
    `    <h2>Sample ${escapeHtml(metro.city)} SBA 7(a) 1.25x DSCR Deal Benchmark</h2>`,
    '    <ul>',
    `      <li><strong>Typical Asking Price:</strong> $${metro.sampleSbaDeal.askingPrice.toLocaleString()}</li>`,
    `      <li><strong>Annual Gross Revenue:</strong> $${metro.sampleSbaDeal.annualGross.toLocaleString()}</li>`,
    `      <li><strong>Verified Annual SDE:</strong> $${metro.sampleSbaDeal.annualSde.toLocaleString()}</li>`,
    `      <li><strong>Monthly Rent + NNN:</strong> $${metro.sampleSbaDeal.monthlyRent.toLocaleString()} (${rentPct}% of gross)</li>`,
    `      <li><strong>Max SBA 7(a) Offer at 1.25x DSCR:</strong> $${metro.sampleSbaDeal.maxSbaOffer125Dscr.toLocaleString()}</li>`,
    '    </ul>',
    `    <p><a href="/buy">Register for Off-Market ${escapeHtml(metro.city)} Laundromat Alerts</a> &middot; <a href="/laundromat-valuation-calculator">Model a Custom Deal in Deal Simulator Pro</a> &middot; <a href="/marketplace">Browse Laundromats for Sale</a></p>`,
    '  </section>',
    renderFaqSection(`${metro.city}, ${metro.state} Laundromat Acquisition FAQ`, metro.faqs),
    '</article>',
    related.length > 0
      ? [
          '<aside>',
          `  <h2>More ${escapeHtml(metro.region)} Laundromat Market Guides</h2>`,
          '  <ul>',
          ...related.map(
            (rel) =>
              `    <li><a href="/markets/${encodeURIComponent(rel.slug)}">${escapeHtml(rel.city)}, ${escapeHtml(rel.state)} (${rel.renterSharePct}% Renters · ${escapeHtml(rel.sdeMultipleBand)})</a></li>`
          ),
          '  </ul>',
          '</aside>',
        ].join('\n')
      : '',
  ].join('\n');
}

function renderMachineScannerSsr(): string {
  const commercialUnits = EQUIPMENT_DATABASE_2025.filter((m) => m.category === 'equipment');
  const highlightedModels = commercialUnits.slice(0, 12);
  return [
    '<article>',
    '  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <span>Machine Scanner</span></nav>',
    '  <h1>Commercial Laundry Machine Scanner &amp; Fair-Market Residual Value Lookup</h1>',
    `  <p>${escapeHtml('Scan any commercial washer or dryer model across 11 laundry brands to compute 2026 fair-market residual value, G-force moisture extraction specs, 5-year retool CapEx reserves, and direct OEM fault code diagnostics.')}</p>`,
    '  <section>',
    '    <h2>11 Commercial Laundry Manufacturer Residual Curves (2026 Underwriting Standard)</h2>',
    '    <table>',
    '      <thead><tr><th>Manufacturer</th><th>Quality Mult.</th><th>Useful Life</th><th>Year-5 Residual</th><th>Year-10 Residual</th><th>Annual Maint. Ratio</th></tr></thead>',
    '      <tbody>',
    ...EQUIPMENT_BRAND_ORDER.map((brandId) => {
      const p = EQUIPMENT_BRAND_PROFILES[brandId];
      return `        <tr><td>${escapeHtml(p.label)}</td><td>${p.qualityMultiplier.toFixed(2)}x</td><td>${p.usefulLife} yrs</td><td>${Math.round(p.residualAt5 * 100)}%</td><td>${Math.round(p.residualAt10 * 100)}%</td><td>${(p.annualMaintenance * 100).toFixed(1)}%</td></tr>`;
    }),
    '      </tbody>',
    '    </table>',
    '  </section>',
    '  <section>',
    `    <h2>Commercial Washer &amp; Dryer Model Directory (${commercialUnits.length} Verified Specs)</h2>`,
    '    <ul>',
    ...highlightedModels.map(
      (m) =>
        `      <li><strong>${escapeHtml(m.brand)} ${escapeHtml(m.model)}</strong> (${escapeHtml(m.type)} · ${escapeHtml(m.capacity)} · ${m.gForce ? `${m.gForce}G extract · ` : ''}${m.width}&Prime;W &times; ${m.depth}&Prime;D) — Est. New Cost: $${(m.pricing?.new ?? 0).toLocaleString()}</li>`
    ),
    '    </ul>',
    '    <p><a href="/laundromat-valuation-calculator">Open Deal Simulator Pro</a> · <a href="/equipment/compare/speed-queen-vs-maytag-commercial">Compare Speed Queen vs. Maytag Commercial</a> · <a href="/error-codes">Search Commercial Error Codes</a> · <a href="/funding">Compare Equipment Financing</a></p>',
    '  </section>',
    renderFaqSection('Commercial Machine Scanner & Depreciation FAQ', MACHINE_SCANNER_FAQS),
    '</article>',
  ].join('\n');
}

function renderEquipmentCompareSsr(): string {
  const sq = EQUIPMENT_BRAND_PROFILES.speed_queen;
  const maytag = EQUIPMENT_BRAND_PROFILES.maytag;
  const dexter = EQUIPMENT_BRAND_PROFILES.dexter;
  const txMetros = METRO_MARKET_GUIDES.filter((m) => m.state === 'TX');

  return [
    '<article>',
    '  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/funding">Equipment &amp; Funding</a> / <span>Speed Queen vs. Maytag Commercial</span></nav>',
    '  <h1>Speed Queen vs. Maytag Commercial Washers: 2026 Operator &amp; Texas Underwriting Guide</h1>',
    `  <p>${escapeHtml('Compare Speed Queen and Maytag Commercial washers head-to-head on 5- and 10-year residual value, 15-year vs. 12-year useful life, Texas water and sewer utility efficiency, and SBA 7(a) 1.25x DSCR exit multiple defense.')}</p>`,
    '  <section>',
    '    <h2>Head-to-Head Commercial Washer Residual &amp; Maintenance Benchmarks</h2>',
    '    <table>',
    '      <thead><tr><th>Metric</th><th>Speed Queen (Alliance)</th><th>Maytag Commercial</th><th>Dexter Laundry (Reference)</th></tr></thead>',
    '      <tbody>',
    `        <tr><td>Expected Useful Life</td><td>${sq.usefulLife} years</td><td>${maytag.usefulLife} years</td><td>${dexter.usefulLife} years</td></tr>`,
    `        <tr><td>Year-5 Fair-Market Residual</td><td>${Math.round(sq.residualAt5 * 100)}%</td><td>${Math.round(maytag.residualAt5 * 100)}%</td><td>${Math.round(dexter.residualAt5 * 100)}%</td></tr>`,
    `        <tr><td>Year-10 Fair-Market Residual</td><td>${Math.round(sq.residualAt10 * 100)}%</td><td>${Math.round(maytag.residualAt10 * 100)}%</td><td>${Math.round(dexter.residualAt10 * 100)}%</td></tr>`,
    `        <tr><td>Annual Maintenance Ratio</td><td>${(sq.annualMaintenance * 100).toFixed(1)}%</td><td>${(maytag.annualMaintenance * 100).toFixed(1)}%</td><td>${(dexter.annualMaintenance * 100).toFixed(1)}%</td></tr>`,
    '        <tr><td>Primary Duty Cycle</td><td>High-turn self-serve &amp; WDF (4.5–7 TPD)</td><td>Multi-housing &amp; light self-serve (2–3.5 TPD)</td><td>High-turn self-serve &amp; WDF (4.5–7 TPD)</td></tr>',
    '      </tbody>',
    '    </table>',
    '  </section>',
    '  <section>',
    '    <h2>Texas Laundromat Utility &amp; Water/Sewer Economics</h2>',
    '    <p>Across Houston, Dallas-Fort Worth, Austin, and San Antonio, rising municipal water/sewer tiers make 200G–350G high-extract washers critical to controlling utility expense ratios (target &le;20% of gross) and defending SBA 7(a) 1.25x DSCR exit multiples.</p>',
    txMetros.length > 0
      ? [
          '    <ul>',
          ...txMetros.map(
            (m) =>
              `      <li><a href="/markets/${encodeURIComponent(m.slug)}">${escapeHtml(m.city)}, ${escapeHtml(m.state)} Market Guide</a>: ${m.renterSharePct}% renters · Electric ${m.commercialElectricCentsKwh}&cent;/kWh · Gas $${m.commercialGasPerMcf}/Mcf · Multiple ${escapeHtml(m.sdeMultipleBand)}</li>`
          ),
          '    </ul>',
        ].join('\n')
      : '',
    '    <p><a href="/machine-scanner">Run the Interactive Machine Scanner</a> · <a href="/laundromat-valuation-calculator">Model Retool ROI in Deal Simulator Pro</a> · <a href="/funding">Compare Equipment Financing Rates</a></p>',
    '  </section>',
    renderFaqSection('Speed Queen vs. Maytag Commercial FAQ', EQUIPMENT_COMPARISON_FAQS),
    '</article>',
  ].join('\n');
}

function renderNotFoundSsr(pathname: string): string {
  return [
    '<section>',
    '  <h1>Page Not Found (404)</h1>',
    `  <p>The page <code>${escapeHtml(pathname)}</code> does not exist on WashBizHub.</p>`,
    '  <ul>',
    '    <li><a href="/">Grade an Address with CLEANBI™</a></li>',
    '    <li><a href="/laundromat-valuation-calculator">Open the Laundromat Valuation Calculator</a></li>',
    '    <li><a href="/marketplace">Browse the Laundromat Marketplace</a></li>',
    '    <li><a href="/markets">Explore U.S. Laundromat Market Guides</a></li>',
    '    <li><a href="/error-codes">Search Commercial Laundry Error Codes</a></li>',
    '    <li><a href="/templates">Explore Templates &amp; the 13-Workbook Excel Vault</a></li>',
    '    <li><a href="/blog">Read Underwriting Guides</a></li>',
    '  </ul>',
    '</section>',
  ].join('\n');
}

function renderStateMarketDetailSsr(state: StateData): string {
  const faqPairs: SchemaFaqPair[] = state.faq.map((item) => ({
    question: item.q,
    answer: item.a,
  }));
  const eia = getEiaStateBaseline(state.abbr as Parameters<typeof getEiaStateBaseline>[0]);
  const matchingMetros = METRO_MARKET_GUIDES.filter(
    (m) => m.state.toUpperCase() === state.abbr.toUpperCase()
  );
  const recentSalesRows = (state.recentSales || [])
    .map(
      (sale) =>
        `        <tr><td>${escapeHtml(sale.city)}</td><td>${escapeHtml(sale.price)}</td><td>${escapeHtml(sale.sqft)} sq ft</td><td>${sale.machines}</td><td>${sale.daysOnMarket} days</td></tr>`
    )
    .join('\n');

  return [
    '<article>',
    `  <p><a href="/">WashBizHub</a> / <a href="/markets">U.S. Laundromat Market Guides</a> / ${escapeHtml(state.name)}</p>`,
    `  <h1>${escapeHtml(state.name)} Laundromat Valuation, Vend &amp; Utility Benchmarks</h1>`,
    `  <p>Institutional laundromat acquisition and underwriting benchmarks for ${escapeHtml(state.name)} (${escapeHtml(state.abbr)}): ${escapeHtml(state.laundromatCount)} mapped laundromats serving ${escapeHtml(state.population)} residents (${escapeHtml(state.demographics.populationDensity)}), ${escapeHtml(state.avgSalePrice)} average sale price, ${escapeHtml(state.avgRevenue)} average annual gross revenue, ${escapeHtml(state.marketGrowth)} annual market growth, ${escapeHtml(state.demographics.renterPercentage)} renter-occupied households, and ${escapeHtml(state.demographics.medianIncome)} median household income.</p>`,
    '  <section>',
    `    <h2>${escapeHtml(state.name)} Commercial Utility &amp; SBA 7(a) Underwriting Benchmarks</h2>`,
    `    <p>Published U.S. EIA commercial utility tariff baselines for ${escapeHtml(state.name)} average ${eia.electricCentsPerKwh.toFixed(2)}¢/kWh for commercial electricity and $${eia.gasDollarsPerMcf.toFixed(2)}/Mcf for commercial natural gas (${escapeHtml(eia.period)}). Under SBA SOP 50 10 8.1, buyers underwriting a ${escapeHtml(state.name)} laundromat should verify utilities stay inside 18%–25% of gross revenue, rent stays at or below 20% of gross, and tax-verified SDE supports at least 1.25x DSCR on a 10-year business-only (or 25-year real-estate-included) loan.</p>`,
    '  </section>',
    '  <section>',
    `    <h2>${escapeHtml(state.name)} Market Insights</h2>`,
    '    <ul>',
    ...state.marketInsights.map((insight) => `      <li>${escapeHtml(insight)}</li>`),
    '    </ul>',
    '  </section>',
    state.recentSales && state.recentSales.length > 0
      ? [
          '  <section>',
          `    <h2>Representative ${escapeHtml(state.name)} Laundromat Transaction Benchmarks</h2>`,
          '    <table>',
          '      <thead><tr><th>City</th><th>Sale Price</th><th>Size</th><th>Machines</th><th>Days on Market</th></tr></thead>',
          '      <tbody>',
          recentSalesRows,
          '      </tbody>',
          '    </table>',
          '  </section>',
        ].join('\n')
      : '',
    state.sellerTips && state.sellerTips.length > 0
      ? [
          '  <section>',
          `    <h2>Exit &amp; Valuation Tips for ${escapeHtml(state.name)} Laundromat Owners</h2>`,
          '    <ul>',
          ...state.sellerTips.map((tip) => `      <li>${escapeHtml(tip)}</li>`),
          '    </ul>',
          '  </section>',
        ].join('\n')
      : '',
    state.expertQuote?.text
      ? `  <blockquote><p>&ldquo;${escapeHtml(state.expertQuote.text)}&rdquo;</p><footer>— ${escapeHtml(state.expertQuote.author)}, ${escapeHtml(state.expertQuote.title)}</footer></blockquote>`
      : '',
    '  <section>',
    `    <h2>Priority ${escapeHtml(state.name)} Laundromat Cities</h2>`,
    `    <p>${escapeHtml(state.topCities.join(', '))}</p>`,
    matchingMetros.length > 0
      ? `    <p>Deep-dive ${escapeHtml(state.name)} metro guides: ${matchingMetros.map((m) => `<a href="/markets/${encodeURIComponent(m.slug)}">${escapeHtml(m.city)}, ${escapeHtml(m.state)}</a>`).join(' · ')}</p>`
      : '',
    '    <p><a href="/">Run a Free CLEANBI™ Location Grade</a> · <a href="/laundromat-valuation-calculator">Open the Laundromat Valuation Calculator</a> · <a href="/funding">Compare SBA 7(a) Lenders</a> · <a href="/sell-your-laundromat">Request a Confidential BOV</a> · <a href="/markets">All U.S. Market Guides</a></p>',
    '  </section>',
    faqPairs.length > 0 ? renderFaqSection(`${state.name} Laundromat Market FAQ`, faqPairs) : '',
    '</article>',
  ]
    .filter(Boolean)
    .join('\n');
}

function renderAdvertiseSsr(): string {
  const groupItems = SPONSORSHIP_NETWORK_GROUPS.map(
    (g) =>
      `<li><strong>${escapeHtml(g.name)} (${escapeHtml(g.memberCountLabel)}):</strong> ${escapeHtml(g.audienceFocus)}</li>`
  ).join('\n');

  const rateRows = SPONSORSHIP_PLACEMENTS.map((p) => {
    const flagship =
      p.id === 'full-takeover-bundle'
        ? 'Network Only'
        : p.id === 'category-exclusivity'
          ? `+$${p.flagshipPriceUsd.toLocaleString('en-US')}/mo`
          : `$${p.flagshipPriceUsd.toLocaleString('en-US')}`;
    const network =
      p.id === 'category-exclusivity'
        ? `+$${p.fullNetworkPriceUsd.toLocaleString('en-US')}/mo`
        : `$${p.fullNetworkPriceUsd.toLocaleString('en-US')}`;
    return `<tr><td><strong>${escapeHtml(p.name)}</strong> (${escapeHtml(p.cadence)})</td><td>${escapeHtml(flagship)}</td><td>${escapeHtml(network)}</td><td>${escapeHtml(p.summary)}</td></tr>`;
  }).join('\n');

  return [
    '<article>',
    '  <h1>Advertise to 117,000+ Laundromat Owners, Buyers &amp; Operators</h1>',
    `  <p>Sponsor WashBizHub’s verified Facebook Group network—anchored by the 84,000+ member Laundromats For Sale flagship community—with 30-day Group Cover Image Takeovers (1640×856 px), Sponsored Feed Posts, 7-Day Pinned Featured Posts, Founder Video Demos, and Category Exclusivity. Direct booking via ${escapeHtml(OPERATOR_NAME)} (${escapeHtml(SUPPORT_EMAIL)}).</p>`,
    '  <section>',
    '    <h2>Verified WashBizHub Facebook Community Network</h2>',
    `    <ul>${groupItems}</ul>`,
    '  </section>',
    '  <section>',
    '    <h2>2026 Recommended Facebook Group Sponsorship Rate Card</h2>',
    '    <table><thead><tr><th>Placement</th><th>Flagship (84k)</th><th>Full Network (117k+)</th><th>Overview</th></tr></thead>',
    `    <tbody>${rateRows}</tbody></table>`,
    '    <p>Multi-month partner discounts: Quarterly (3 months) −10%, Semi-Annual (6 months) −15%, Annual (12 months) −20%.</p>',
    '  </section>',
    renderFaqSection('Facebook Group Advertising & Sponsorship FAQ', ADVERTISE_AEO_FAQS),
    '</article>',
  ].join('\n');
}

function renderPrivateRouteShellSsr(heading: string, summary: string): string {
  return [
    '<main style="max-width:720px;margin:0 auto;padding:32px 20px;font-family:system-ui,sans-serif;color:#0F172A;">',
    `  <h1>${escapeHtml(heading)}</h1>`,
    `  <p>${escapeHtml(summary)}</p>`,
    '  <p><a href="/">Return to WashBizHub</a></p>',
    '</main>',
  ].join('\n');
}

/**
 * Generates full crawlable semantic HTML for any WashBizHub route to be injected
 * inside `<div id="root">...</div>` on the server.
 */
export function buildSsrBodyHtml(
  pathname: string,
  publishedPosts: readonly BlogPostRecord[],
  isNotFound: boolean
): string {
  const clean = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const lower = clean.toLowerCase();

  if (isNotFound) {
    return renderSiteShell(renderNotFoundSsr(clean));
  }

  // Private broker workspace, shared BOV dossiers & unsubscribe emit minimal zero-leak shells with a valid <h1>
  if (lower === '/broker' || lower.startsWith('/broker/')) {
    return renderPrivateRouteShellSsr(
      'WashBizHub Broker Command',
      'Authenticated commercial laundry brokerage underwriting workspace.'
    );
  }
  if (lower === '/unsubscribe') {
    return renderPrivateRouteShellSsr(
      'Manage WashBizHub Email Preferences',
      'Update your WashBizHub underwriting report and drip email preferences.'
    );
  }
  if (lower.startsWith('/bov/shared/')) {
    return renderPrivateRouteShellSsr(
      'Confidential Broker Opinion of Value (BOV) Dossier',
      'Private read-only laundromat Broker Opinion of Value dossier prepared via WashBizHub × Grand Stage Exits.'
    );
  }

  if (lower.startsWith('/blog/') && lower.length > '/blog/'.length) {
    const remainder = clean.slice('/blog/'.length);
    let decodedSlug = remainder.toLowerCase();
    try {
      decodedSlug = decodeURIComponent(remainder).toLowerCase();
    } catch {
      decodedSlug = remainder.toLowerCase();
    }
    const post = publishedPosts.find(
      (p) => p.status === 'published' && p.slug.toLowerCase() === decodedSlug
    );
    if (post) {
      return renderSiteShell(renderBlogArticleSsr(post, publishedPosts));
    }
    return renderSiteShell(renderNotFoundSsr(clean));
  }

  if (lower.startsWith('/insights/') && lower.length > '/insights/'.length) {
    const remainder = clean.slice('/insights/'.length);
    let decodedSlug = remainder.toLowerCase();
    try {
      decodedSlug = decodeURIComponent(remainder).toLowerCase();
    } catch {
      decodedSlug = remainder.toLowerCase();
    }
    const post = publishedPosts.find(
      (p) => p.status === 'published' && p.slug.toLowerCase() === decodedSlug
    );
    if (post) {
      return renderSiteShell(
        renderBlogArticleSsr(post, publishedPosts, { label: 'Insights', path: '/insights' })
      );
    }
    return renderSiteShell(renderNotFoundSsr(clean));
  }

  if (lower.startsWith('/error-codes/') && lower.length > '/error-codes/'.length) {
    const remainder = clean.slice('/error-codes/'.length);
    let decodedSlug = remainder.toLowerCase();
    try {
      decodedSlug = decodeURIComponent(remainder).toLowerCase();
    } catch {
      decodedSlug = remainder.toLowerCase();
    }
    const item = getErrorCodeBySlug(decodedSlug);
    if (item) {
      return renderSiteShell(renderErrorCodeDetailSsr(item));
    }
    return renderSiteShell(renderNotFoundSsr(clean));
  }

  if (lower.startsWith('/markets/') && lower.length > '/markets/'.length) {
    const remainder = clean.slice('/markets/'.length);
    let decodedSlug = remainder.toLowerCase();
    try {
      decodedSlug = decodeURIComponent(remainder).toLowerCase();
    } catch {
      decodedSlug = remainder.toLowerCase();
    }
    const metro = getMetroMarketBySlug(decodedSlug);
    if (metro) {
      return renderSiteShell(renderMetroMarketDetailSsr(metro));
    }
    const state = STATE_DATA[decodedSlug];
    if (state) {
      return renderSiteShell(renderStateMarketDetailSsr(state));
    }
    return renderSiteShell(renderNotFoundSsr(clean));
  }

  switch (lower) {
    case '/':
      return renderSiteShell(renderHomepageSsr(publishedPosts));
    case '/laundromat-valuation-calculator':
      return renderSiteShell(renderCalculatorSsr());
    case '/laundromat-buildout-calculator':
      return renderSiteShell(renderBuildoutSsr());
    case '/marketplace':
    case '/buy-a-laundromat':
      return renderSiteShell(renderMarketplaceSsr());
    case '/sell-your-laundromat':
      return renderSiteShell(renderSellersSsr());
    case '/funding':
      return renderSiteShell(renderFundingSsr());
    case '/advertise':
    case '/sponsor':
    case '/sponsorships':
    case '/media-kit':
    case '/facebook-advertising':
      return renderSiteShell(renderAdvertiseSsr());
    case '/templates':
      return renderSiteShell(renderTemplatesSsr());
    case '/store':
    case '/superstore':
    case '/supplies':
    case '/parts-store':
      return renderSiteShell(`
<article style="max-width:960px;margin:0 auto;padding:32px 20px;font-family:system-ui,sans-serif;color:#E2E8F0;">
  <h1>WashBizHub Laundromat Operator Superstore</h1>
  <p>Shop live commercial laundry repair parts (Speed Queen, Alliance, Dexter, Huebsch), field technician diagnostic tools, single-load soap vending boxes, Wash-Dry-Fold (WDF) scales and carts, commercial coin and bill counters, and one-click operator kits with live Amazon catalog pricing.</p>
  <ul>
    <li><strong>OEM &amp; Universal Repair Parts:</strong> Dryer drive belts, braided stainless hoses, drain valves, thermal fuses, and door switches.</li>
    <li><strong>Field Tech Toolkit:</strong> True-RMS clamp multimeters, hollow-shaft nut drivers, thermal cameras, and commercial lint brushes.</li>
    <li><strong>Vend &amp; WDF Supplies:</strong> Single-load detergent boxes, rolling wire laundry carts, digital scales, poly bags, and thermal receipt printers.</li>
    <li><strong>Heavy Iron &amp; Capital Desk:</strong> Direct commercial distributor quotes at <a href="/equipment">Commercial Laundry Equipment</a>, <a href="/funding">SBA 7(a) &amp; equipment financing</a>, and <a href="/templates">lender-ready operator templates</a>.</li>
  </ul>
</article>`);
    case '/doctrine':
      return renderSiteShell(`
<article style="max-width:960px;margin:0 auto;padding:32px 20px;font-family:system-ui,sans-serif;color:#E2E8F0;">
  <h1>The Laundromat Doctrine: How to Buy, Build, Run, and Sell a Profitable Laundromat</h1>
  <p>Explore the 25-chapter Revised and Expanded Edition by Nicholas Kremers with Lawrence &ldquo;Laundromat Larry&rdquo; Larsen: an operator-grade acquisition playbook covering location underwriting, commercial lease traps, water-bill revenue verification, equipment mix engineering, SBA 7(a) debt structuring, and multi-store exit readiness.</p>
  <h2>What First-Time Buyers &amp; Multi-Store Operators Learn</h2>
  <ul>
    <li><strong>CLEANBI™ 0–100 Location Scoring:</strong> Evaluate renter density, household income bands, parking ratios, visibility, and local competition before signing a Letter of Intent (LOI).</li>
    <li><strong>Commercial Lease Red-Flag Defense:</strong> Negotiate 10–20 year terms with renewal options, exclusivity clauses, CAM pass-through caps, and clean assignment rights so lenders approve financing and future buyers pay top multiples.</li>
    <li><strong>Forensic Water-Bill &amp; Utility Verification:</strong> Cross-check seller P&amp;L revenue claims against municipal water gallons, sewer charges, natural gas rates, and electric tariffs to catch inflated cash claims early.</li>
    <li><strong>12 Commandments &amp; 100-Day Launch Plan:</strong> Execute weekly KPI dashboards, preventive maintenance cycles, wash-dry-fold expansion, and exit-ready books from day one.</li>
  </ul>
  <h2>Continue Your Underwriting Workflow</h2>
  <ul>
    <li><a href="/templates" style="color:#E5C989;">Lender-Ready Workbooks ($39–$99 Operator Vault)</a></li>
    <li><a href="/deal-analyzer" style="color:#E5C989;">Deal Simulator Pro (SBA 7(a) 1.25x DSCR)</a></li>
    <li><a href="/due-diligence" style="color:#E5C989;">19-Point On-Site Due Diligence &amp; CapEx Retrade Auditor</a></li>
    <li><a href="/about" style="color:#E5C989;">About WashBizHub &amp; Three Generations on the Laundromat Floor</a></li>
  </ul>
</article>`);
    case '/equipment': {
      const commercialUnits = EQUIPMENT_DATABASE_2025.filter((m) => m.category === 'equipment').slice(0, 12);
      const brandRows = EQUIPMENT_BRAND_ORDER.map((brandId) => {
        const p = EQUIPMENT_BRAND_PROFILES[brandId];
        return `      <tr><td><strong>${escapeHtml(p.label)}</strong></td><td>${p.usefulLife} yrs</td><td>${Math.round(p.residualAt5 * 100)}%</td><td>${Math.round(p.residualAt10 * 100)}%</td><td>${(p.annualMaintenance * 100).toFixed(1)}%/yr</td></tr>`;
      }).join('\n');
      const modelItems = commercialUnits
        .map(
          (m) =>
            `    <li><strong>${escapeHtml(m.brand)} ${escapeHtml(m.model)}</strong> (${escapeHtml(m.type)} &middot; ${escapeHtml(m.capacity)}${m.gForce ? ` &middot; ${m.gForce}G` : ''}) — Est. New Price: $${(m.pricing?.new ?? 0).toLocaleString()}</li>`
        )
        .join('\n');
      const equipmentFaqs: SchemaFaqPair[] = [
        {
          question: 'How much does commercial laundromat equipment cost in 2026?',
          answer:
            'New commercial 20 lb front-load washers run roughly $7,500–$10,500, 40 lb washers $13,500–$17,500, 60 lb–80 lb mega-washers $22,000–$36,000, and 30 lb–45 lb stack dryers $8,500–$12,500 per stack before shipping, rigging, and tax.',
        },
        {
          question: 'Dexter vs. Speed Queen vs. Continental Girbau vs. Maytag: which brand holds resale value best?',
          answer:
            'Dexter Laundry, Speed Queen, and Huebsch lead Tier 1 U.S. resale liquidity (58%–70% fair-market residual at Year 5) due to nationwide distributor parts availability and cast-iron bearing longevity, while Continental Girbau excels in high-G soft-mount extraction.',
        },
        {
          question: 'Can I finance commercial laundry equipment and claim Section 179 depreciation?',
          answer:
            'Yes. Commercial laundry distributors and specialty lenders offer 60- to 84-month equipment financing with 0%–20% down, and qualifying new or used commercial washers and dryers placed in service during the tax year are eligible for Section 179 bonus depreciation (confirm with your CPA).',
        },
      ];
      return renderSiteShell(`
<article style="max-width:960px;margin:0 auto;padding:32px 20px;font-family:system-ui,sans-serif;color:#E2E8F0;">
  <h1>Commercial Laundry Equipment: 2026 Prices, Brand Comparison &amp; Retool Builder</h1>
  <p>Configure a Dexter Laundry, Continental Girbau, Speed Queen, Huebsch, LG Commercial, or B&amp;C Technologies commercial laundromat retool with transparent New, Refurbished, and Used planning prices, 60- to 84-month equipment financing payments, dryer-to-washer capacity balance checks, and Section 179 tax savings via Official Partner AAdvantage Laundry Systems.</p>
  <section>
    <h2>11-Brand Commercial Laundry Residual Value &amp; Useful Life Benchmarks (2026)</h2>
    <table>
      <thead><tr><th>Manufacturer</th><th>Useful Life</th><th>Year-5 Residual</th><th>Year-10 Residual</th><th>Maint. Ratio</th></tr></thead>
      <tbody>
${brandRows}
      </tbody>
    </table>
  </section>
  <section>
    <h2>Popular Commercial Washer &amp; Stack Dryer Reference Pricing</h2>
    <ul>
${modelItems}
    </ul>
  </section>
  <section>
    <h2>Core Equipment Planning &amp; Sizing Benchmarks</h2>
    <ul>
      <li><strong>High-Spin Washer-Extractors (20 lb to 100 lb):</strong> Balance 20 lb, 40 lb, 60 lb, and 80 lb+ cylinders to raise average vend per turn while cutting hot-water and gas drying costs with 200G–400G extraction.</li>
      <li><strong>Stack Dryer Capacity Ratio:</strong> Maintain 1.5–2.0 lb of dryer capacity per 1 lb of washer capacity (1.15x–1.35x pocket ratio) so weekend peaks never stall customer turns.</li>
      <li><strong>Financing, Payback &amp; Section 179 Planning:</strong> Stress-test 60- to 84-month equipment notes against projected vend-price lifts and utility savings before locking in a distributor order.</li>
    </ul>
  </section>
  <section>
    <h2>Connected Equipment &amp; Acquisition Tools</h2>
    <ul>
      <li><a href="/funding" style="color:#E5C989;">SBA 7(a) &amp; Commercial Laundry Equipment Financing Hub</a></li>
      <li><a href="/machine-scanner" style="color:#E5C989;">Commercial Laundry Machine Scanner &amp; FMV Lookup</a></li>
      <li><a href="/equipment/compare/speed-queen-vs-maytag-commercial" style="color:#E5C989;">Speed Queen vs. Maytag Commercial Washer Comparison</a></li>
      <li><a href="/blog/laundromat-equipment-depreciation-dexter-vs-speed-queen-retool-math" style="color:#E5C989;">Dexter vs. Speed Queen Depreciation &amp; Retool ROI Guide</a></li>
      <li><a href="/superstore" style="color:#E5C989;">WashBizHub Operator Superstore &amp; OEM Repair Kits</a></li>
    </ul>
  </section>
  ${renderFaqSection('Commercial Laundry Equipment Pricing & Financing FAQ', equipmentFaqs)}
</article>`);
    }
    case '/about':
      return renderSiteShell(`
<article style="max-width:960px;margin:0 auto;padding:32px 20px;font-family:system-ui,sans-serif;color:#E2E8F0;">
  <h1>Three Generations on the Laundromat Floor</h1>
  <p>WashBizHub was built by Nicholas Kremers and a three-generation laundromat operator family—spanning bare-concrete buildouts, hands-on Dexter and Huebsch equipment rebuilds, water-bill forensic audits, and institutional SBA 7(a) acquisition underwriting—endorsed by Lawrence &ldquo;Laundromat Larry&rdquo; Larsen. Brokerage and exit advisory is handled personally by Nick Kremers as an independently contracted broker with Grand Stage Exits.</p>
  <h2>Why First-Time Buyers &amp; Multi-Store Operators Trust WashBizHub</h2>
  <p>Most small-business acquisitions fail during the first ninety days because buyers trust unverified broker spreadsheets instead of checking real municipal water bills, commercial lease assignment traps, and local demographic saturation. WashBizHub replaces guesswork with verifiable data: Census ACS renter density, live EIA commercial electric and natural gas tariffs, 1.5-mile competitor mapping, and deterministic SBA Debt Service Coverage Ratio (DSCR) stress testing.</p>
  <h2>Our Core Advisory &amp; Underwriting Standards</h2>
  <ul>
    <li><strong>CLEANBI&trade; Location Intelligence:</strong> Every store address is graded on a transparent 0&ndash;100 viability scale across demographics, competition, lease terms, equipment age, and utility load.</li>
    <li><strong>Forensic Water &amp; Utility Verification:</strong> Cross-check claimed gross revenue against metered gallons per turn so buyers never overpay for inflated cash projections.</li>
    <li><strong>Confidential Exit &amp; Buyer Representation:</strong> Direct introductions to SBA 7(a) lenders, national commercial laundry distributors, and vetted laundromat buyers nationwide.</li>
  </ul>
  <ul>
    <li><a href="/sell-your-laundromat" style="color:#E5C989;">Confidential Laundromat Seller Valuation &amp; Exit Intake</a></li>
    <li><a href="/buy" style="color:#E5C989;">Buyer Mandate &amp; Off-Market Deal Intake</a></li>
    <li><a href="/doctrine" style="color:#E5C989;">The Laundromat Doctrine (25-Chapter Field Manual)</a></li>
    <li><a href="/contact" style="color:#E5C989;">Contact WashBizHub Advisory Desk</a></li>
  </ul>
</article>`);
    case '/pricing':
      return renderSiteShell(renderPricingSsr());
    case '/blog':
      return renderSiteShell(renderBlogIndexSsr(publishedPosts));
    case '/insights':
      return renderSiteShell(renderInsightsIndexSsr(publishedPosts));
    case '/due-diligence':
    case '/deal-analyzer':
    case '/business-valuation':
    case '/store-command':
    case '/utility-bill-scanner':
    case '/buy':
      return renderSiteShell(renderToolPageSsr(TOOL_PAGES[lower]));
    case '/buyer-intake':
      return renderSiteShell(renderToolPageSsr(TOOL_PAGES['/buy']));
    case '/error-codes':
      return renderSiteShell(renderErrorCodesHubSsr());
    case '/markets':
      return renderSiteShell(renderMarketsHubSsr());
    case '/machine-scanner':
      return renderSiteShell(renderMachineScannerSsr());
    case '/equipment/compare/speed-queen-vs-maytag-commercial':
      return renderSiteShell(renderEquipmentCompareSsr());
    case '/contact':
      return renderSiteShell(renderTrustPageSsr('contact'));
    case '/privacy':
      return renderSiteShell(renderTrustPageSsr('privacy'));
    case '/tos':
    case '/terms':
      return renderSiteShell(renderTrustPageSsr('tos'));
    case '/refund-policy':
      return renderSiteShell(renderTrustPageSsr('refund-policy'));
    default:
      return renderSiteShell(renderNotFoundSsr(clean));
  }
}
