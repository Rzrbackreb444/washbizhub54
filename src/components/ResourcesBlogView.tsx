import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  Compass,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import PublicMegaMenuHeader from './PublicMegaMenuHeader';
import GlobalPublicFooter from './GlobalPublicFooter';
import SeoHead from './SeoHead';
import TemplatePreviewModal from './TemplatePreviewModal';
import { BrandedPrice } from './BrandedPrice';
import TemplateCheckoutModal from './TemplateCheckoutModal';
import { InstitutionalEmptyState } from './InstitutionalStates';
import {
  BLOG_CATEGORIES,
  mergePublishedBlogPosts,
  resolveBlogFeaturedImage,
  SEEDED_BLOG_POSTS,
  type BlogCategory,
  type BlogPostRecord,
} from '../config/blog-seed';
import { SCORE_NAME } from '../config/brand-constants';
import {
  getPublicOperatorWorkbooks,
  OPERATOR_VAULT_BUNDLE,
  type OperatorWorkbook,
} from '../config/operator-workbooks';
import type { PricingTierId } from '../config/pricing';
import { SEO_METADATA } from '../config/seoMetadata';
import {
  CLEANBI_SCORECARD_DOWNLOAD_FILENAME,
  CLEANBI_SCORECARD_FREE_PDF_URL,
  DOCTRINE_BOOK_COVER_URL,
  DOCTRINE_EDITION,
} from '../config/laundromat-doctrine';
import {
  EXIT_STRATEGY_GUIDE_SLUGS,
  getArticleCanonicalPath,
  GSE_CONTACT,
  GSE_CRM_INTAKE_URL,
} from '../config/grand-stage-exits';
import {
  buildBlogIndexJsonLd,
  buildInsightsIndexJsonLd,
  resolveBlogSocialImageUrl,
} from '../lib/seo-schemas';

interface ResourcesBlogViewProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

const FOUR_ORGANS = [
  {
    label: '01 · Location',
    detail: 'Renter density, visibility, parking count, and real 1.5-mile competitor saturation.',
  },
  {
    label: '02 · Lease',
    detail: '15–20% true occupancy cost, 10–15+ yr term with transferable options, and exclusivity.',
  },
  {
    label: '03 · Equipment',
    detail: 'Balanced large-load washer mix, 1.5–2.0x dryer capacity, and high-spin utility discipline.',
  },
  {
    label: '04 · Operations',
    detail: 'Meter-verified accounting, preventive maintenance, clean floor standards, and WDF upside.',
  },
] as const;

function formatShortDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '2026';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ResourcesBlogView({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: ResourcesBlogViewProps) {
  const [posts, setPosts] = useState<BlogPostRecord[]>(() => [...SEEDED_BLOG_POSTS]);
  const [activeCategory, setActiveCategory] = useState<'All' | BlogCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewWorkbook, setPreviewWorkbook] = useState<OperatorWorkbook | null>(null);
  const [checkoutTierId, setCheckoutTierId] = useState<PricingTierId | null>(null);
  const publicWorkbooks = getPublicOperatorWorkbooks();

  useEffect(() => {
    let cancelled = false;
    async function loadPublishedPosts() {
      try {
        const res = await fetch('/api/blog');
        if (!res.ok) return;
        const data = (await res.json()) as { posts?: BlogPostRecord[] };
        if (!cancelled && Array.isArray(data.posts)) {
          setPosts(mergePublishedBlogPosts(data.posts));
        }
      } catch {
        // Seeded launch articles remain available immediately
      }
    }
    void loadPublishedPosts();
    return () => {
      cancelled = true;
    };
  }, []);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: posts.length };
    for (const cat of BLOG_CATEGORIES) {
      counts[cat] = posts.filter((p) => p.category === cat).length;
    }
    return counts;
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (activeCategory !== 'All' && post.category !== activeCategory) return false;
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.excerpt.toLowerCase().includes(q) ||
        post.category.toLowerCase().includes(q) ||
        post.cityState.toLowerCase().includes(q) ||
        post.targetKeyword.toLowerCase().includes(q)
      );
    });
  }, [posts, activeCategory, searchQuery]);

  const exitStrategyGuides = useMemo(
    () =>
      EXIT_STRATEGY_GUIDE_SLUGS.map((slug) => posts.find((p) => p.slug === slug)).filter(
        (p): p is BlogPostRecord => Boolean(p)
      ),
    [posts]
  );

  const isInsightsPath =
    typeof window !== 'undefined' && window.location.pathname.toLowerCase().startsWith('/insights');
  const activeNavPath = isInsightsPath ? '/insights' : '/blog';

  const showLeadFeature =
    activeCategory === 'All' && searchQuery.trim().length === 0 && filteredPosts.length > 0;
  const leadPost = showLeadFeature ? filteredPosts[0] : null;
  const gridPosts = showLeadFeature ? filteredPosts.slice(1) : filteredPosts;
  const heroSocialImage = posts[0] ? resolveBlogSocialImageUrl(posts[0]) : undefined;

  function handleSpaLink(e: MouseEvent<HTMLAnchorElement>, path: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A1628] flex flex-col">
      <SeoHead
        title={isInsightsPath ? SEO_METADATA.insights.title : SEO_METADATA.blog.title}
        description={isInsightsPath ? SEO_METADATA.insights.description : SEO_METADATA.blog.description}
        canonicalPath={activeNavPath}
        ogImage={heroSocialImage}
        jsonLd={
          isInsightsPath
            ? buildInsightsIndexJsonLd(posts, EXIT_STRATEGY_GUIDE_SLUGS, SEO_METADATA.insights.description)
            : buildBlogIndexJsonLd(posts)
        }
      />

      <PublicMegaMenuHeader
        activePath={activeNavPath}
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-9">
        {/* Editorial Masthead */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-slate-200 pb-5">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#1B7A78]">
              <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>WashBizHub Editorial &amp; Institutional Underwriting Desk</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-[2.35rem] font-extrabold tracking-tight text-[#0A1628] leading-[1.12]">
              Laundromat Valuation, SBA 7(a) &amp; Due Diligence Playbooks
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-2xl">
              Field-tested operator guides combining worked SDE &amp; DSCR math, 11-brand depreciation curves, municipal water-bill audits, and CLEANBI™ trade-area benchmarks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/?focus=cleanbi')}
              className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Free {SCORE_NAME}™ Grade</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/laundromat-valuation-calculator')}
              className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Calculator className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
              <span>Deal Simulator Pro</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/laundromat-buildout-calculator')}
              className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-300 hover:border-[#0A1628] bg-white text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Wrench className="w-3.5 h-3.5 text-[#1D8F8C] shrink-0" aria-hidden="true" />
              <span>Buildout Sizing</span>
            </button>
          </div>
        </header>

        {/* Featured Top Strip: 2026 Exit Strategy & Confidential Listing Guides (Grand Stage Exits) */}
        {exitStrategyGuides.length > 0 && (
          <section
            data-testid="insights-exit-strategy-spotlight"
            aria-labelledby="exit-strategy-guides-heading"
            className="rounded-xl bg-[#0F1E36] text-white border border-[#C59B5F]/45 p-5 sm:p-7 space-y-5 shadow-md"
          >
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#C59B5F]/30 pb-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#C59B5F]">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Featured Seller Intelligence · Grand Stage Exits</span>
                </div>
                <h2
                  id="exit-strategy-guides-heading"
                  className="text-xl sm:text-2xl font-extrabold tracking-tight text-white"
                >
                  2026 Exit Strategy &amp; Confidential Listing Guides
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
                  Real 4.12x SDE BizBuySell multiples, Texas/Florida/NY benchmarks, NDA confidentiality protocols, and the 10-year SBA lease rule—authored by {GSE_CONTACT.brokerName}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('/laundromat-valuation-calculator')}
                  className="min-h-[38px] px-3.5 py-2 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Calculator className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Run Free 2-Min BOV</span>
                </button>
                <a
                  href={GSE_CRM_INTAKE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[#C59B5F]/55 hover:border-[#C59B5F] bg-[#0A1628]/70 text-[#E5C989] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <span>Official Seller Intake</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {exitStrategyGuides.map((guide, idx) => {
                const guideHref = getArticleCanonicalPath(guide.slug);
                return (
                  <a
                    key={guide.slug}
                    href={guideHref}
                    onClick={(e) => handleSpaLink(e, guideHref)}
                    data-testid={`insights-exit-card-${guide.slug}`}
                    className="group rounded-lg bg-[#0A1628]/80 border border-slate-700/80 hover:border-[#C59B5F] p-4 flex flex-col justify-between gap-2.5 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-[#C59B5F] font-bold uppercase tracking-wider">
                          Guide 0{idx + 1} · Exit Strategy
                        </span>
                        <span className="text-slate-400">{guide.readTimeMinutes} min read</span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-white group-hover:text-[#E5C989] leading-snug transition-colors">
                        {guide.title}
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                        {guide.excerpt}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs font-bold text-[#E5C989]">
                      <span>Read Full Guide</span>
                      <ArrowRight
                        className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform"
                        aria-hidden="true"
                      />
                    </div>
                  </a>
                );
              })}
            </div>
          </section>
        )}

        {/* Published Articles Index: Combined Category Tabs + Search + 3-Tier Editorial Layout */}
        <section aria-labelledby="articles-index-heading" className="space-y-6">
          <h2 id="articles-index-heading" className="sr-only">
            Underwriting Guides and Field Research ({filteredPosts.length})
          </h2>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Interactive Category Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filter articles by category"
              className="flex flex-wrap items-center gap-2"
            >
              {(['All', ...BLOG_CATEGORIES] as const).map((category) => {
                const selected = activeCategory === category;
                const count = categoryCounts[category] ?? 0;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveCategory(category)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                      selected
                        ? 'bg-[#0A1628] text-white border-[#0A1628]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-[#1B365D] hover:text-[#0A1628]'
                    }`}
                  >
                    <span>{category}</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        selected ? 'text-[#C8A661]' : 'text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-64 shrink-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search valuation, SBA, audit..."
                aria-label="Search published guides"
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>
          </div>

          {/* Empty State */}
          {filteredPosts.length === 0 ? (
            <InstitutionalEmptyState
              schematic="editorial"
              eyebrow="WashBizHub Research Library"
              title={
                searchQuery.trim()
                  ? `No guides matched “${searchQuery.trim()}”`
                  : `No guides in ${activeCategory}`
              }
              description="Try a broader keyword like valuation, SBA 7(a), water bill, or retool, or reset your filters to browse every published operator guide."
              primaryAction={{
                label: 'Reset Filters',
                onClick: () => {
                  setActiveCategory('All');
                  setSearchQuery('');
                },
              }}
            />
          ) : (
            <div className="space-y-8">
              {/* Tier 1: Lead Story Showcase Card */}
              {leadPost && (() => {
                const leadImage = resolveBlogFeaturedImage(leadPost);
                const previewTakeaways = (leadPost.keyTakeaways || []).slice(0, 2);
                const leadHref = getArticleCanonicalPath(leadPost.slug);
                return (
                  <article
                    data-testid="blog-lead-story"
                    className="bg-white border border-slate-200 hover:border-[#1B365D] rounded-xl overflow-hidden transition-all hover:shadow-md group"
                  >
                    <a
                      href={leadHref}
                      onClick={(e) => handleSpaLink(e, leadHref)}
                      className="grid grid-cols-1 lg:grid-cols-12 items-stretch"
                    >
                      <div className="lg:col-span-7 relative bg-[#0A1628] aspect-[16/9] lg:aspect-auto lg:min-h-[360px] overflow-hidden">
                        <img
                          src={leadImage.src}
                          alt={leadImage.alt}
                          width={1600}
                          height={900}
                          loading="eager"
                          {...({ fetchpriority: 'high' } as Record<string, string>)}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                        />
                      </div>

                      <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-5">
                        <div className="space-y-3.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            <span className="text-[#1B7A78] font-bold">Featured Playbook</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#0A1628]">{leadPost.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {leadPost.readTimeMinutes} min read
                            </span>
                          </div>

                          <h3 className="text-xl sm:text-2xl font-extrabold text-[#0A1628] group-hover:text-[#1D3461] leading-snug tracking-tight">
                            {leadPost.title}
                          </h3>

                          <p className="text-sm text-slate-600 leading-relaxed">
                            {leadPost.excerpt}
                          </p>

                          {previewTakeaways.length > 0 && (
                            <ul className="pt-2 space-y-1.5 border-t border-slate-100">
                              {previewTakeaways.map((point) => (
                                <li
                                  key={point}
                                  className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed"
                                >
                                  <CheckCircle2
                                    className="w-3.5 h-3.5 text-[#1D8F8C] shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                  <span>{point}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                          <div className="text-slate-500 truncate">
                            <span className="font-semibold text-[#0A1628]">
                              {leadPost.authorName}
                            </span>
                            <span className="mx-1.5" aria-hidden="true">
                              ·
                            </span>
                            <time dateTime={leadPost.updatedAt || leadPost.publishedAt}>
                              {formatShortDate(leadPost.updatedAt || leadPost.publishedAt)}
                            </time>
                          </div>
                          <span className="font-bold text-[#0A1628] group-hover:text-[#1B7A78] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors">
                            <span>Read Full Playbook</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                    </a>
                  </article>
                );
              })()}

              {/* Tier 2: Editorial Article Grid */}
              {gridPosts.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {gridPosts.map((post) => {
                    const imgMeta = resolveBlogFeaturedImage(post);
                    const postHref = getArticleCanonicalPath(post.slug);
                    return (
                      <article
                        key={post.slug}
                        data-testid={`blog-card-${post.slug}`}
                        className="bg-white border border-slate-200 hover:border-[#1B365D] rounded-xl overflow-hidden flex flex-col justify-between transition-all hover:shadow-md group"
                      >
                        <a
                          href={postHref}
                          onClick={(e) => handleSpaLink(e, postHref)}
                          className="flex flex-col flex-1"
                        >
                          <div className="relative aspect-[16/9] bg-[#0A1628] overflow-hidden border-b border-slate-100">
                            <img
                              src={imgMeta.src}
                              alt={imgMeta.alt}
                              width={1200}
                              height={675}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                          </div>

                          <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                <span className="text-[#1B7A78] font-bold">{post.category}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {post.readTimeMinutes} min read
                                </span>
                                <span aria-hidden="true">·</span>
                                <time dateTime={post.updatedAt || post.publishedAt}>
                                  {formatShortDate(post.updatedAt || post.publishedAt)}
                                </time>
                              </div>

                              <h3 className="text-lg font-extrabold text-[#0A1628] group-hover:text-[#1D3461] leading-snug tracking-tight">
                                {post.title}
                              </h3>

                              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
                                {post.excerpt}
                              </p>
                            </div>

                            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                              <span className="text-slate-500 truncate">
                                By <strong className="font-semibold text-[#0A1628]">{post.authorName}</strong>
                                {post.faqs.length > 0 ? ` · ${post.faqs.length} FAQs` : ''}
                              </span>
                              <span className="font-bold text-[#1D3461] group-hover:text-[#1B7A78] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors">
                                <span>Read Guide</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </span>
                            </div>
                          </div>
                        </a>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Commercial Operator Workbooks PDF Storefront Strip */}
        <section aria-labelledby="workbooks-heading" className="space-y-5 pt-6 border-t border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-[#1d3f63]">
                WashBizHub Professional Series · Instant PDF Downloads
              </div>
              <h2 id="workbooks-heading" className="mt-1 text-xl font-extrabold text-[#0A1628]">
                Lender &amp; Operator Workbooks
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Buy individually ($39–$49), save ${OPERATOR_VAULT_BUNDLE.savingsDollars} with the Complete Vault ({OPERATOR_VAULT_BUNDLE.priceDisplay}), or unlock all 3 free with Pro ($149/mo).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCheckoutTierId('template_operator_vault')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-extrabold whitespace-nowrap transition-colors"
              >
                All 3 in Vault — $99 (Save $28)
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/templates')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-md border border-slate-300 hover:border-[#0A1628] text-[#0A1628] text-xs font-bold whitespace-nowrap transition-colors"
              >
                Open /templates →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {publicWorkbooks.map((workbook) => {
              const singleTierId = workbook.pricingTierId ?? 'template_business_plan';
              return (
                <div
                  key={workbook.id}
                  data-testid={`blog-workbook-card-${workbook.id}`}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5 hover:border-[#1B365D] transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="text-[#1B7A78] uppercase tracking-wide">
                        {workbook.category}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {workbook.pageCount} pp · {workbook.sectionCount} sections
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-md bg-[#0A1628] text-[#C8A661] flex items-center justify-center shrink-0 mt-0.5">
                          <FileText className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-[#0A1628] leading-snug">
                            {workbook.title}
                          </h3>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {workbook.formatLabel}
                          </div>
                        </div>
                      </div>
                      <span className="text-lg font-extrabold font-mono tabular-nums text-[#0A1628] shrink-0">
                        <BrandedPrice>{workbook.priceDisplay}</BrandedPrice>
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {workbook.summary}
                    </p>

                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {workbook.highlights.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewWorkbook(workbook)}
                      className="min-h-[40px] px-3 py-2 rounded-md border border-slate-200 hover:border-[#0A1628] text-slate-700 hover:text-[#0A1628] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#1D8F8C]" aria-hidden="true" />
                      <span>Look Inside</span>
                    </button>
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('/templates')}
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <span>Admin Vault Access</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCheckoutTierId(singleTierId)}
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <span>Buy {workbook.priceDisplay}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Book Spotlight: The Laundromat Doctrine (Revised & Expanded Edition) */}
        <section className="rounded-xl bg-[#0A1628] text-white border border-slate-800 p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center border-b border-slate-800 pb-6">
            <div className="md:col-span-3 flex justify-center md:justify-start">
              <div className="w-36 sm:w-44 aspect-[2/3] rounded-md overflow-hidden shadow-2xl ring-1 ring-white/15 bg-[#121212] shrink-0">
                <img
                  src={DOCTRINE_BOOK_COVER_URL}
                  alt="The Laundromat Doctrine — Revised and Expanded Edition cover"
                  width={1600}
                  height={2400}
                  loading="lazy"
                  className="w-full h-full object-cover object-center block"
                />
              </div>
            </div>

            <div className="md:col-span-9 space-y-4">
              <div className="space-y-1.5">
                <div className="text-xs font-mono font-semibold uppercase tracking-wide text-[#C8A661]">
                  {DOCTRINE_EDITION.tagline} &middot; {DOCTRINE_EDITION.edition} ({DOCTRINE_EDITION.pageCount} Pages)
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  {DOCTRINE_EDITION.title}
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {DOCTRINE_EDITION.subtitle}&mdash;by {DOCTRINE_EDITION.authors}. Features {DOCTRINE_EDITION.chapterCount} chapters across {DOCTRINE_EDITION.partCount} parts, {DOCTRINE_EDITION.chartsLabel}, {DOCTRINE_EDITION.workbooksLabel}, a 100-Day Launch Plan, and {DOCTRINE_EDITION.appendixCount} appendices built on 2026 industry data.
                </p>
                <p className="text-xs font-semibold text-[#E5C989] italic">
                  &ldquo;{DOCTRINE_EDITION.firstLawQuote}&rdquo;
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={CLEANBI_SCORECARD_FREE_PDF_URL}
                  download={CLEANBI_SCORECARD_DOWNLOAD_FILENAME}
                  className="min-h-[42px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download Free {SCORE_NAME}™ Scorecard (PDF)</span>
                </a>
                <button
                  type="button"
                  onClick={() => onNavigate('/templates')}
                  className="min-h-[42px] px-4 py-2 rounded-md border border-slate-600 hover:border-[#C8A661] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <span>Explore Operator Workbooks</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {FOUR_ORGANS.map((organ) => (
              <div
                key={organ.label}
                className="rounded-lg bg-[#111F36] border border-slate-700/80 p-4 space-y-1.5"
              >
                <div className="text-xs font-mono font-bold text-[#C8A661]">{organ.label}</div>
                <p className="text-xs text-slate-300 leading-relaxed">{organ.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />

      <TemplatePreviewModal
        workbook={previewWorkbook}
        onClose={() => setPreviewWorkbook(null)}
        onBuyTier={(tierId) => setCheckoutTierId(tierId)}
      />

      <TemplateCheckoutModal
        tierId={checkoutTierId}
        defaultEmail={userEmail}
        onClose={() => setCheckoutTierId(null)}
        onNavigate={onNavigate}
      />
    </div>
  );
}
