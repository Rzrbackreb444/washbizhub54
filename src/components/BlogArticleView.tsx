import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  ExternalLink,
  Link2,
  List,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import PublicMegaMenuHeader from './PublicMegaMenuHeader';
import GlobalPublicFooter from './GlobalPublicFooter';
import SeoHead from './SeoHead';
import DirectAnswerBox from './DirectAnswerBox';
import {
  mergePublishedBlogPosts,
  resolveBlogFeaturedImage,
  SEEDED_BLOG_POSTS,
  type BlogPostRecord,
} from '../config/blog-seed';
import { SCORE_NAME } from '../config/brand-constants';
import { clampMetaDescription, clampSeoTitle } from '../config/seoMetadata';
import {
  extractTocHeadings,
  parseMarkdownBlocks,
  type InlineToken,
  type MarkdownBlock,
} from '../lib/markdown-renderer';
import {
  getArticleCanonicalPath,
  GSE_CONTACT,
  GSE_CRM_INTAKE_URL,
  isExitStrategyGuideSlug,
} from '../config/grand-stage-exits';
import { buildBlogArticleJsonLd, resolveBlogSocialImageUrl } from '../lib/seo-schemas';
import { evaluateAddressFreeGrade } from '../engines/cleanbi-free-grade';

interface BlogArticleViewProps {
  slug: string;
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

function formatPublishDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '2026';
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function InlineTokensRenderer({
  tokens,
  onNavigate,
}: {
  tokens: InlineToken[];
  onNavigate: (path: string) => void;
}) {
  return (
    <>
      {tokens.map((token, index) => {
        if (token.type === 'strong') {
          return (
            <strong key={index} className="font-semibold text-[#0A1628]">
              {token.value}
            </strong>
          );
        }
        if (token.type === 'code') {
          return (
            <code
              key={index}
              className="px-1.5 py-0.5 rounded bg-slate-100 text-[#0A1628] font-mono text-[0.88em] border border-slate-200"
            >
              {token.value}
            </code>
          );
        }
        if (token.type === 'link') {
          if (token.external) {
            return (
              <a
                key={index}
                href={token.href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#1B365D] hover:text-[#1B7A78] underline decoration-[#C8A661] underline-offset-4 inline-flex items-center gap-0.5 transition-colors"
              >
                <span>{token.label}</span>
                <ExternalLink className="w-3 h-3 inline shrink-0" aria-hidden="true" />
              </a>
            );
          }
          return (
            <a
              key={index}
              href={token.href}
              onClick={(e: MouseEvent<HTMLAnchorElement>) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onNavigate(token.href);
              }}
              className="font-semibold text-[#1B365D] hover:text-[#1B7A78] underline decoration-[#C8A661] underline-offset-4 transition-colors"
            >
              {token.label}
            </a>
          );
        }
        return <span key={index}>{token.value}</span>;
      })}
    </>
  );
}

function MarkdownBlockRenderer({
  block,
  onNavigate,
}: {
  block: MarkdownBlock;
  onNavigate: (path: string) => void;
}) {
  if (block.type === 'heading') {
    if (block.level === 2) {
      return (
        <h2
          id={block.id}
          className="scroll-mt-24 pt-7 text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A1628] border-t border-slate-200/80 first:border-t-0 first:pt-0"
        >
          {block.text}
        </h2>
      );
    }
    return (
      <h3
        id={block.id}
        className="scroll-mt-24 pt-3 text-lg font-bold tracking-tight text-[#1D3461]"
      >
        {block.text}
      </h3>
    );
  }

  if (block.type === 'paragraph') {
    return (
      <p className="text-[15.5px] sm:text-[16.5px] text-slate-700 leading-[1.78]">
        <InlineTokensRenderer tokens={block.tokens} onNavigate={onNavigate} />
      </p>
    );
  }

  if (block.type === 'ul') {
    return (
      <ul className="space-y-2.5 pl-5 list-disc text-[15.5px] sm:text-[16px] text-slate-700 leading-[1.75] marker:text-[#C8A661]">
        {block.items.map((item, idx) => (
          <li key={idx}>
            <InlineTokensRenderer tokens={item} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
    );
  }

  if (block.type === 'ol') {
    return (
      <ol className="space-y-2.5 pl-5 list-decimal text-[15.5px] sm:text-[16px] text-slate-700 leading-[1.75] marker:font-semibold marker:text-[#0A1628]">
        {block.items.map((item, idx) => (
          <li key={idx}>
            <InlineTokensRenderer tokens={item} onNavigate={onNavigate} />
          </li>
        ))}
      </ol>
    );
  }

  if (block.type === 'blockquote') {
    return (
      <blockquote className="my-5 py-4 px-5 border-y border-[#C8A661]/50 bg-[#F8FAFC] text-[15.5px] sm:text-[17px] font-medium text-[#0A1628] leading-relaxed">
        <InlineTokensRenderer tokens={block.tokens} onNavigate={onNavigate} />
      </blockquote>
    );
  }

  if (block.type === 'table') {
    return (
      <div className="overflow-x-auto rounded-lg border border-slate-200 my-4">
        <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
          <thead className="bg-[#0A1628] text-white">
            <tr>
              {block.headers.map((header, idx) => (
                <th
                  key={idx}
                  scope="col"
                  className="px-3.5 py-3 text-left font-semibold whitespace-nowrap"
                >
                  <InlineTokensRenderer tokens={header} onNavigate={onNavigate} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {block.rows.map((row, rowIdx) => (
              <tr key={rowIdx} className={rowIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                {row.map((cell, cellIdx) => (
                  <td
                    key={cellIdx}
                    className="px-3.5 py-2.5 text-slate-700 align-top tabular-nums"
                  >
                    <InlineTokensRenderer tokens={cell} onNavigate={onNavigate} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return null;
}

function EmbeddedCleanbiCtaCard({
  placement,
  onNavigate,
}: {
  placement: 'mid' | 'bottom';
  onNavigate: (path: string) => void;
}) {
  const [address, setAddress] = useState('');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [instantPreview, setInstantPreview] = useState<ReturnType<
    typeof evaluateAddressFreeGrade
  > | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = address.trim();
    if (trimmed.length < 5) {
      setPreviewError('Enter a street address, city, and state (e.g., 2100 Ross Ave, Dallas, TX).');
      return;
    }
    setPreviewError(null);
    const preview = evaluateAddressFreeGrade(trimmed);
    setInstantPreview(preview);
  }

  function handleLaunchFullGrade() {
    const trimmed = address.trim();
    if (trimmed) {
      onNavigate(`/?focus=cleanbi&address=${encodeURIComponent(trimmed)}`);
      return;
    }
    onNavigate('/?focus=cleanbi');
  }

  const isMid = placement === 'mid';

  return (
    <aside
      aria-label={`${SCORE_NAME} live address grader`}
      className={`rounded-xl border p-5 sm:p-6 space-y-4 ${
        isMid
          ? 'bg-[#0A1628] text-white border-[#1E3354] my-6'
          : 'bg-gradient-to-br from-[#0A1628] via-[#102442] to-[#0A1628] text-white border-[#C8A661]/40'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
          <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Live {SCORE_NAME}™ Address Grader · Free Instant Score</span>
        </div>
        <span className="text-[11px] font-mono text-[#2BB5B2]">
          {isMid ? 'Underwrite Before Signing an LOI' : '0–100 Location Intelligence'}
        </span>
      </div>

      <div className="space-y-1.5">
        <h3 className="text-lg sm:text-xl font-extrabold text-white leading-snug">
          {isMid
            ? 'Checking a Laundromat Right Now? Grade Its Trade Area in 10 Seconds.'
            : 'Ready to Verify Your Target Store? Run a Live CLEANBI™ Location Grade.'}
        </h3>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
          Enter any U.S. laundromat address to inspect renter density, 1.5-mile competitor saturation, and jump directly into Deal Simulator Pro with SBA 7(a) 1.25x DSCR guardrails.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <label className="sr-only" htmlFor={`cleanbi-blog-input-${placement}`}>
          U.S. laundromat property address
        </label>
        <input
          id={`cleanbi-blog-input-${placement}`}
          type="text"
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            if (previewError) setPreviewError(null);
          }}
          placeholder="e.g., 2100 Ross Ave, Dallas, TX 75201"
          className="flex-1 min-h-[44px] px-3.5 py-2 rounded-md bg-white text-[#0A1628] placeholder:text-slate-400 text-sm border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
        />
        <button
          type="submit"
          className="min-h-[44px] px-5 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Grade Address</span>
        </button>
      </form>

      {previewError && (
        <p role="alert" className="text-xs text-amber-300">
          {previewError}
        </p>
      )}

      {instantPreview && (
        <div className="rounded-lg bg-[#11223D] border border-[#2BB5B2]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-bold text-[#2BB5B2] tabular-nums">
                Grade {instantPreview.grade} · {instantPreview.score}/100
              </span>
              <span aria-hidden="true" className="text-slate-500">
                ·
              </span>
              <span className="text-slate-200 font-medium truncate">
                {instantPreview.normalizedAddress}
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{instantPreview.marketSignal}</p>
          </div>
          <button
            type="button"
            onClick={handleLaunchFullGrade}
            className="min-h-[40px] px-4 py-2 rounded-md bg-[#2BB5B2] hover:bg-[#239c99] text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Open Full Live Map &amp; Report</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="pt-1 flex flex-wrap items-center gap-3 text-xs">
        <button
          type="button"
          onClick={handleLaunchFullGrade}
          className="text-[#C8A661] hover:text-white font-semibold inline-flex items-center gap-1 transition-colors"
        >
          <span>Run Full {SCORE_NAME}™ Lookup</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <button
          type="button"
          onClick={() => onNavigate('/laundromat-valuation-calculator')}
          className="text-slate-300 hover:text-white font-semibold inline-flex items-center gap-1 transition-colors"
        >
          <Calculator className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
          <span>Model SDE &amp; SBA DSCR in Deal Simulator Pro</span>
        </button>
      </div>
    </aside>
  );
}

export default function BlogArticleView({
  slug,
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: BlogArticleViewProps) {
  const initialSeed = useMemo(
    () => SEEDED_BLOG_POSTS.find((p) => p.slug === slug) ?? null,
    [slug]
  );

  const [post, setPost] = useState<BlogPostRecord | null>(initialSeed);
  const [allPosts, setAllPosts] = useState<BlogPostRecord[]>(() => [...SEEDED_BLOG_POSTS]);
  const [loading, setLoading] = useState<boolean>(!initialSeed);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const matchedSeed = SEEDED_BLOG_POSTS.find((p) => p.slug === slug) ?? null;
    setPost(matchedSeed);
    setLoading(!matchedSeed);
    setNotFound(false);
    setOpenFaqIndex(0);
    setCopiedLink(false);

    let cancelled = false;
    async function loadArticle() {
      try {
        const [postRes, listRes] = await Promise.all([
          fetch(`/api/blog/${encodeURIComponent(slug)}`),
          fetch('/api/blog'),
        ]);

        if (!cancelled && listRes.ok) {
          const listData = (await listRes.json()) as { posts?: BlogPostRecord[] };
          if (Array.isArray(listData.posts)) {
            setAllPosts(mergePublishedBlogPosts(listData.posts));
          }
        }

        if (!cancelled) {
          if (postRes.ok) {
            const data = (await postRes.json()) as { post?: BlogPostRecord };
            if (data.post) {
              setPost(data.post);
              setNotFound(false);
            } else if (!matchedSeed) {
              setNotFound(true);
            }
          } else if (postRes.status === 404 && !matchedSeed) {
            setNotFound(true);
          }
        }
      } catch {
        if (!cancelled && !matchedSeed) {
          setNotFound(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadArticle();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  // Compositor-only reading progress bar
  useEffect(() => {
    let rafId = 0;
    const updateProgress = () => {
      rafId = 0;
      const bar = progressBarRef.current;
      if (!bar) return;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;
      bar.style.transform = `scaleX(${ratio})`;
    };
    const onScroll = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };
    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [slug]);

  const blocks = useMemo(() => (post ? parseMarkdownBlocks(post.markdownBody) : []), [post]);
  const tocHeadings = useMemo(() => (post ? extractTocHeadings(post.markdownBody) : []), [post]);

  const midInsertIndex = useMemo(() => {
    if (blocks.length < 4) return blocks.length;
    const midpoint = Math.floor(blocks.length / 2);
    for (let i = midpoint; i < Math.min(blocks.length, midpoint + 4); i += 1) {
      const candidate = blocks[i];
      if (candidate.type === 'heading' && candidate.level === 2) {
        return i;
      }
    }
    return midpoint;
  }, [blocks]);

  const relatedPosts = useMemo(() => {
    if (!post) return allPosts.slice(0, 3);
    const others = allPosts.filter((p) => p.slug !== post.slug);
    const sameCategory = others.filter((p) => p.category === post.category);
    const differentCategory = others.filter((p) => p.category !== post.category);
    return [...sameCategory, ...differentCategory].slice(0, 3);
  }, [allPosts, post]);

  const heroImage = useMemo(() => (post ? resolveBlogFeaturedImage(post) : null), [post]);
  const socialImageUrl = useMemo(() => (post ? resolveBlogSocialImageUrl(post) : undefined), [post]);

  function handleSpaLink(e: MouseEvent<HTMLAnchorElement>, path: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  }

  async function handleCopyArticleLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      setCopiedLink(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A1628] flex flex-col">
      {/* Reading Progress Indicator */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-transparent pointer-events-none"
      >
        <div
          ref={progressBarRef}
          className="h-full w-full bg-[#C8A661] origin-left will-change-transform"
          style={{ transform: 'scaleX(0)' }}
        />
      </div>

      {post ? (
        <SeoHead
          title={clampSeoTitle(post.seoTitle || post.title)}
          description={clampMetaDescription(post.metaDescription || post.excerpt)}
          canonicalPath={getArticleCanonicalPath(post.slug)}
          ogType="article"
          ogImage={socialImageUrl}
          publishedTime={post.publishedAt}
          modifiedTime={post.updatedAt || post.publishedAt}
          jsonLd={buildBlogArticleJsonLd(post)}
        />
      ) : !loading ? (
        <SeoHead
          title="Article Not Found | WashBizHub Insights"
          description="Browse WashBizHub's laundromat underwriting, SBA 7(a) financing, and equipment depreciation guides."
          canonicalPath={getArticleCanonicalPath(slug)}
          noIndex={notFound}
        />
      ) : null}

      <PublicMegaMenuHeader
        activePath={getArticleCanonicalPath(slug)}
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {loading && !post ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0A1628]">
              {slug
                .split('-')
                .filter(Boolean)
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ') || 'WashBizHub Underwriting Guide'}
            </h1>
            <div className="text-sm font-semibold text-[#1D3461]">Loading article...</div>
          </div>
        ) : notFound || !post ? (
          <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-slate-100 text-[#1D3461]">
              <BookOpen className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold text-[#0A1628]">Article Not Found</h1>
            <p className="text-sm text-slate-600">
              This guide may have been moved or unpublished. Explore our latest laundromat valuation, SBA financing, and due diligence playbooks.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/blog')}
              className="min-h-[42px] px-5 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Insights &amp; Blog</span>
            </button>
          </div>
        ) : (
          <div className="space-y-8 sm:space-y-10">
            {/* Breadcrumb Navigation */}
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500"
            >
              <a
                href="/"
                onClick={(e) => handleSpaLink(e, '/')}
                className="hover:text-[#0A1628] transition-colors"
              >
                Home
              </a>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <a
                href="/insights"
                onClick={(e) => handleSpaLink(e, '/insights')}
                className="hover:text-[#0A1628] transition-colors"
              >
                Insights &amp; Guides
              </a>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="font-semibold text-[#1D3461]">{post.category}</span>
            </nav>

            {/* Editorial Article Header (Unboxed Metadata, Clean Typographic Scale) */}
            <header className="max-w-4xl space-y-4">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                <span className="text-[#1B7A78] font-bold">{post.category}</span>
                {post.cityState && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-600 normal-case tracking-normal font-medium">
                      {post.cityState}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums normal-case tracking-normal">
                  {post.readTimeMinutes} min read
                </span>
              </div>

              <h1 className="text-2xl sm:text-4xl lg:text-[2.65rem] font-extrabold tracking-tight text-[#0A1628] leading-[1.14]">
                {post.title}
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-3xl">
                {post.excerpt}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-[#0A1628]">By {post.authorName}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Updated{' '}
                    <time dateTime={post.updatedAt || post.publishedAt}>
                      {formatPublishDate(post.updatedAt || post.publishedAt)}
                    </time>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyArticleLink()}
                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-200 hover:border-[#0A1628] bg-white text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span className="text-emerald-700">Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      <span>Share Guide</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {/* Full-Width 16:9 Featured Editorial Photograph */}
            {heroImage && (
              <figure
                data-testid="article-featured-figure"
                className="space-y-2.5"
              >
                <div className="aspect-[16/9] w-full rounded-xl overflow-hidden bg-[#0A1628] border border-slate-200">
                  <img
                    src={heroImage.src}
                    alt={heroImage.alt}
                    width={1600}
                    height={900}
                    loading="eager"
                    {...({ fetchpriority: 'high' } as Record<string, string>)}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="text-xs text-slate-500 leading-relaxed max-w-4xl">
                  {heroImage.caption}
                </figcaption>
              </figure>
            )}

            {/* Main 2-Column Reading Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Article Content Column */}
              <article className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-9 space-y-6 min-w-0">
                <DirectAnswerBox
                  heading="Direct Answer · Executive Summary"
                  summary={post.directAnswer || post.metaDescription || post.excerpt}
                />

                {/* Key Takeaways Checklist (Speakable AEO Target) */}
                {Array.isArray(post.keyTakeaways) && post.keyTakeaways.length > 0 && (
                  <section
                    data-testid="article-key-takeaways"
                    aria-labelledby="key-takeaways-heading"
                    className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-5 space-y-3"
                  >
                    <div
                      id="key-takeaways-heading"
                      className="text-xs font-bold uppercase tracking-[0.12em] text-[#0A1628]"
                    >
                      Key Operator Takeaways
                    </div>
                    <ul className="space-y-2.5">
                      {post.keyTakeaways.map((takeaway) => (
                        <li
                          key={takeaway}
                          className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed"
                        >
                          <CheckCircle2
                            className="w-4 h-4 text-[#1D8F8C] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{takeaway}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* Mobile Table of Contents */}
                {tocHeadings.length > 0 && (
                  <div className="lg:hidden rounded-lg bg-[#F4F7FA] border border-slate-200 p-4 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1D3461]">
                      <List className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                      <span>Table of Contents</span>
                    </div>
                    <ul className="space-y-1.5 text-xs">
                      {tocHeadings.map((heading) => (
                        <li key={heading.id} className={heading.level === 3 ? 'pl-3' : ''}>
                          <a
                            href={`#${heading.id}`}
                            className="text-slate-700 hover:text-[#0A1628] hover:underline"
                          >
                            {heading.text}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* First Half of Markdown */}
                <div className="space-y-5">
                  {blocks.slice(0, midInsertIndex).map((block, idx) => (
                    <MarkdownBlockRenderer
                      key={`top-${idx}`}
                      block={block}
                      onNavigate={onNavigate}
                    />
                  ))}
                </div>

                {/* Mid-Article Embedded Live CLEANBI™ Grader CTA */}
                <EmbeddedCleanbiCtaCard placement="mid" onNavigate={onNavigate} />

                {/* Second Half of Markdown */}
                <div className="space-y-5">
                  {blocks.slice(midInsertIndex).map((block, idx) => (
                    <MarkdownBlockRenderer
                      key={`bot-${idx}`}
                      block={block}
                      onNavigate={onNavigate}
                    />
                  ))}
                </div>

                {/* Embedded Grand Stage Exits BOV & Official Seller Intake CTA Card */}
                <aside
                  data-testid="article-gse-intake-cta"
                  aria-label="Confidential Laundromat BOV and Grand Stage Exits Seller Intake"
                  className="rounded-xl bg-[#0F1E36] text-white border border-[#C59B5F]/50 p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#C59B5F]">
                      {isExitStrategyGuideSlug(post.slug)
                        ? 'Grand Stage Exits · Confidential Seller Advisory'
                        : 'Thinking About Selling or Pricing a Laundromat?'}
                    </div>
                    <span className="text-[11px] font-mono text-[#E5C989] tabular-nums">
                      4.12x Avg SDE · 91% of Ask
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-extrabold text-white leading-snug">
                      Know Your Exact 2026 Exit Number Before Speaking With Any Buyer
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      Run a live 10-API CLEANBI™ Broker Opinion of Value in 2 minutes, or submit your store confidentially to {GSE_CONTACT.brokerName} ({GSE_CONTACT.brokerRoleLine}).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate('/laundromat-valuation-calculator')}
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Calculator className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Run Free 2-Min BOV Calculator</span>
                    </button>
                    <a
                      href={GSE_CRM_INTAKE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 py-2 rounded-lg border border-[#C59B5F]/60 hover:border-[#C59B5F] bg-[#0A1628] text-[#E5C989] hover:text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <span>Start Official Grand Stage Exits Seller Intake →</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                  <div className="pt-2.5 border-t border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-300 tabular-nums">
                    <a
                      href={GSE_CONTACT.deskPhoneHref}
                      className="inline-flex items-center gap-1 text-[#E5C989] hover:text-white font-bold"
                    >
                      <PhoneCall className="w-3 h-3 text-[#C59B5F]" aria-hidden="true" />
                      <span>Grand Stage Exits Desk: {GSE_CONTACT.deskPhoneDisplay}</span>
                    </a>
                    <span className="text-slate-600">|</span>
                    <span className="text-slate-400">{GSE_CONTACT.tagline}</span>
                  </div>
                </aside>

                {/* Contextual Recommended Tool Banner */}
                {post.recommendedTool && (
                  <div className="rounded-xl border border-[#C8A661]/40 bg-[#FBF9F4] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9A7B35]">
                        Recommended Tool For This Playbook
                      </div>
                      <h3 className="text-base font-extrabold text-[#0A1628]">
                        {post.recommendedTool.label}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {post.recommendedTool.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(post.recommendedTool!.href)}
                      className="min-h-[42px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <span>{post.recommendedTool.ctaLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {/* FAQ Accordion (Matches JSON-LD FAQPage Schema) */}
                {post.faqs.length > 0 && (
                  <section
                    id="article-faq"
                    aria-labelledby="article-faq-heading"
                    className="pt-8 mt-6 border-t border-slate-200 space-y-4"
                  >
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#1B7A78]">
                        Operator Q&amp;A
                      </div>
                      <h2
                        id="article-faq-heading"
                        className="mt-1 text-xl font-extrabold text-[#0A1628]"
                      >
                        Frequently Asked Questions
                      </h2>
                    </div>

                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                      {post.faqs.map((faq, idx) => {
                        const isOpen = openFaqIndex === idx;
                        return (
                          <div key={faq.question} className="bg-white">
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                              className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                            >
                              <span className="text-sm font-bold text-[#0A1628] leading-snug">
                                {faq.question}
                              </span>
                              <ChevronDown
                                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                                  isOpen ? 'rotate-180 text-[#C8A661]' : ''
                                }`}
                                aria-hidden="true"
                              />
                            </button>
                            {isOpen && (
                              <div className="px-4 pb-4 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3 bg-[#F8FAFC]">
                                {faq.answer}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* E-E-A-T Author & Editorial Review Card */}
                <section
                  aria-label="Author and editorial standards"
                  className="pt-6 border-t border-slate-200"
                >
                  <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Written &amp; Verified By
                        </div>
                        <div className="text-base font-extrabold text-[#0A1628] mt-0.5">
                          {post.authorName}
                        </div>
                        <div className="text-xs text-slate-600">
                          {post.authorRole ||
                            'Founder, WashBizHub · Third-Generation Laundromat Operator'}
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B7A78]">
                        <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Doctrine Verified · 2026</span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {post.reviewedBy ||
                        'Reviewed under The Laundromat Doctrine (Nicholas Kremers & Lawrence "Laundromat Larry" Larsen).'}
                      {' '}All SBA 7(a) DSCR thresholds, 11-brand depreciation schedules, and mechanical engineering formulas align directly with WashBizHub&rsquo;s live underwriting tools.
                    </p>
                  </div>
                </section>

                {/* Bottom Embedded Live CLEANBI™ Grader CTA */}
                <div className="pt-2">
                  <EmbeddedCleanbiCtaCard placement="bottom" onNavigate={onNavigate} />
                </div>
              </article>

              {/* Desktop Sticky Sidebar: Table of Contents + Quick Underwriting Stack */}
              <aside className="hidden lg:block lg:col-span-4 sticky top-24 space-y-5">
                {tocHeadings.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#0A1628]">
                      <List className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>On This Page</span>
                    </div>
                    <nav aria-label="Table of contents">
                      <ul className="space-y-2 text-xs">
                        {tocHeadings.map((heading) => (
                          <li
                            key={heading.id}
                            className={heading.level === 3 ? 'pl-3 border-l border-slate-200' : ''}
                          >
                            <a
                              href={`#${heading.id}`}
                              className="text-slate-600 hover:text-[#0A1628] font-medium leading-snug block transition-colors"
                            >
                              {heading.text}
                            </a>
                          </li>
                        ))}
                        {post.faqs.length > 0 && (
                          <li className="pt-1.5 border-t border-slate-100">
                            <a
                              href="#article-faq"
                              className="text-[#1D3461] hover:text-[#1B7A78] font-semibold block transition-colors"
                            >
                              Frequently Asked Questions ({post.faqs.length})
                            </a>
                          </li>
                        )}
                      </ul>
                    </nav>
                  </div>
                )}

                <div className="bg-[#0A1628] text-white rounded-xl p-5 border border-[#1E3354] space-y-3.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
                    WashBizHub Underwriting Stack
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Put this playbook to work immediately on any U.S. laundromat you are evaluating.
                  </p>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('/?focus=cleanbi')}
                      className="w-full min-h-[40px] px-3.5 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold flex items-center justify-between transition-colors"
                    >
                      <span>Run Free {SCORE_NAME}™ Grade</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/laundromat-valuation-calculator')}
                      className="w-full min-h-[40px] px-3.5 py-2 rounded-md bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center justify-between transition-colors"
                    >
                      <span>Open Deal Simulator Pro</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/laundromat-buildout-calculator')}
                      className="w-full min-h-[40px] px-3.5 py-2 rounded-md bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center justify-between transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                        <span>Buildout &amp; Water Sizing</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/templates')}
                      className="w-full min-h-[38px] px-3.5 py-2 rounded-md border border-slate-700 hover:border-[#C8A661] text-slate-200 text-xs font-semibold flex items-center justify-between transition-colors"
                    >
                      <span>Lender Workbooks Vault ($99)</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <a
                      href={GSE_CRM_INTAKE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[38px] px-3.5 py-2 rounded-md border border-[#C8A661]/55 hover:border-[#C8A661] text-[#E5C989] hover:text-white text-xs font-bold flex items-center justify-between transition-colors"
                    >
                      <span>Grand Stage Exits Seller Intake</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </aside>
            </div>

            {/* Related Articles With Featured Thumbnails */}
            {relatedPosts.length > 0 && (
              <section
                aria-labelledby="related-articles-heading"
                className="pt-8 border-t border-slate-200 space-y-5"
              >
                <div className="flex items-center justify-between gap-4">
                  <h2
                    id="related-articles-heading"
                    className="text-lg sm:text-xl font-extrabold text-[#0A1628]"
                  >
                    Continue Reading
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('/insights')}
                    className="text-xs font-bold text-[#1D3461] hover:text-[#1B7A78] inline-flex items-center gap-1 transition-colors"
                  >
                    <span>All Playbooks</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {relatedPosts.map((related) => {
                    const relImg = resolveBlogFeaturedImage(related);
                    const relHref = getArticleCanonicalPath(related.slug);
                    return (
                      <a
                        key={related.slug}
                        href={relHref}
                        onClick={(e) => handleSpaLink(e, relHref)}
                        className="bg-white border border-slate-200 hover:border-[#1B365D] rounded-xl overflow-hidden flex flex-col justify-between transition-all hover:shadow-md group"
                      >
                        <div>
                          <div className="aspect-[16/9] bg-[#0A1628] overflow-hidden border-b border-slate-100">
                            <img
                              src={relImg.src}
                              alt={relImg.alt}
                              width={1200}
                              height={675}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                          </div>
                          <div className="p-5 space-y-2">
                            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              <span className="text-[#1B7A78] font-bold">{related.category}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {related.readTimeMinutes} min
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-[#0A1628] group-hover:text-[#1D3461] leading-snug">
                              {related.title}
                            </h3>
                            <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                              {related.excerpt}
                            </p>
                          </div>
                        </div>
                        <div className="px-5 pb-4 text-xs font-bold text-[#1D3461] group-hover:text-[#1B7A78] inline-flex items-center gap-1 transition-colors">
                          <span>Read Guide</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </div>
                      </a>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
