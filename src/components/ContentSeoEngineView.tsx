import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
} from '../lib/firebase';
import { InstitutionalEmptyState } from './InstitutionalStates';
import {
  BLOG_CATEGORIES,
  estimateReadTimeMinutes,
  SEEDED_BLOG_POSTS,
  slugifyBlogTitle,
  type BlogCategory,
  type BlogFaqItem,
  type BlogPostRecord,
} from '../config/blog-seed';
import { OPERATOR_NAME } from '../config/brand-constants';
import {
  BLOG_FAQ_MIN_COUNT,
  BLOG_SLUG_MAX_WORDS,
  BLOG_SLUG_MIN_WORDS,
  clampSeoTitle,
  DIRECT_ANSWER_MAX_WORDS,
  DIRECT_ANSWER_MIN_WORDS,
  sanitizeOptimalBlogSlug,
  SEO_DESCRIPTION_MAX_LENGTH,
  SEO_TITLE_MAX_LENGTH,
  validateBlogSeoGuardrails,
} from '../config/seoMetadata';
import { parseMarkdownBlocks } from '../lib/markdown-renderer';

interface ContentSeoEngineViewProps {
  getIdToken?: () => Promise<string | null>;
  onNavigate: (path: string) => void;
}

interface GeneratedDraftResponse {
  ok: boolean;
  error?: string;
  article?: {
    title: string;
    seoTitle?: string;
    slug: string;
    metaDescription: string;
    directAnswer?: string;
    excerpt: string;
    markdownBody: string;
    faqs: BlogFaqItem[];
    category: BlogCategory;
    cityState: string;
    targetKeyword: string;
    readTimeMinutes: number;
    modelUsed?: string;
  };
}

function emptyDraft(): {
  id: string | null;
  title: string;
  seoTitle: string;
  seoTitleManuallyEdited: boolean;
  slug: string;
  slugManuallyEdited: boolean;
  metaDescription: string;
  directAnswer: string;
  excerpt: string;
  category: BlogCategory;
  cityState: string;
  targetKeyword: string;
  authorName: string;
  markdownBody: string;
  faqs: BlogFaqItem[];
  status: 'draft' | 'published';
} {
  return {
    id: null,
    title: '',
    seoTitle: '',
    seoTitleManuallyEdited: false,
    slug: '',
    slugManuallyEdited: false,
    metaDescription: '',
    directAnswer: '',
    excerpt: '',
    category: 'Valuation',
    cityState: '',
    targetKeyword: '',
    authorName: OPERATOR_NAME,
    markdownBody: '',
    faqs: [
      { question: '', answer: '' },
      { question: '', answer: '' },
      { question: '', answer: '' },
      { question: '', answer: '' },
    ],
    status: 'draft',
  };
}

export default function ContentSeoEngineView({
  getIdToken,
  onNavigate,
}: ContentSeoEngineViewProps) {
  // Generator prompt inputs
  const [genKeyword, setGenKeyword] = useState('');
  const [genCategory, setGenCategory] = useState<BlogCategory>('Valuation');
  const [genCityState, setGenCityState] = useState('');
  const [generating, setGenerating] = useState(false);

  // Editor state
  const [editor, setEditor] = useState(emptyDraft);
  const [editorTab, setEditorTab] = useState<'write' | 'preview'>('write');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Live Firestore blog_posts collection
  const [firestorePosts, setFirestorePosts] = useState<BlogPostRecord[]>([]);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'blog_posts'),
      (snapshot) => {
        const list: BlogPostRecord[] = snapshot.docs
          .map((snap) => {
            const d = snap.data() as Record<string, unknown>;
            const rawFaqs = Array.isArray(d.faqs) ? d.faqs : [];
            const faqs: BlogFaqItem[] = rawFaqs
              .filter(
                (item): item is { question: string; answer: string } =>
                  Boolean(item) &&
                  typeof (item as { question?: unknown }).question === 'string' &&
                  typeof (item as { answer?: unknown }).answer === 'string'
              )
              .map((item) => ({
                question: item.question,
                answer: item.answer,
              }));

            const rawCat = String(d.category ?? 'Valuation');
            const category = (BLOG_CATEGORIES as readonly string[]).includes(rawCat)
              ? (rawCat as BlogCategory)
              : 'Valuation';

            const body = String(d.markdownBody ?? '');
            return {
              id: snap.id,
              slug: String(d.slug ?? snap.id),
              title: String(d.title ?? ''),
              seoTitle: typeof d.seoTitle === 'string' && d.seoTitle.trim() ? d.seoTitle : undefined,
              metaDescription: String(d.metaDescription ?? ''),
              directAnswer:
                typeof d.directAnswer === 'string' && d.directAnswer.trim()
                  ? d.directAnswer
                  : undefined,
              category,
              cityState: String(d.cityState ?? ''),
              targetKeyword: String(d.targetKeyword ?? ''),
              excerpt: String(d.excerpt ?? ''),
              markdownBody: body,
              faqs,
              status: (d.status === 'published' ? 'published' : 'draft') as 'draft' | 'published',
              authorName: String(d.authorName ?? OPERATOR_NAME),
              readTimeMinutes:
                typeof d.readTimeMinutes === 'number' && d.readTimeMinutes > 0
                  ? d.readTimeMinutes
                  : estimateReadTimeMinutes(body),
              publishedAt: timestampToIso(d.publishedAt) || timestampToIso(d.createdAt),
              updatedAt: timestampToIso(d.updatedAt) || timestampToIso(d.createdAt),
              source: 'firestore' as const,
            };
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setFirestorePosts(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'blog_posts');
      }
    );
    return () => unsub();
  }, []);

  const previewBlocks = useMemo(
    () => parseMarkdownBlocks(editor.markdownBody),
    [editor.markdownBody]
  );

  const liveSeoGuardrails = useMemo(
    () =>
      validateBlogSeoGuardrails({
        seoTitle: editor.seoTitle.trim() || editor.title.trim(),
        metaDescription: editor.metaDescription.trim(),
        slug: editor.slug.trim(),
        directAnswer: editor.directAnswer.trim(),
        faqs: editor.faqs
          .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
          .filter((f) => f.question.length > 0 || f.answer.length > 0),
      }),
    [editor.seoTitle, editor.title, editor.metaDescription, editor.slug, editor.directAnswer, editor.faqs]
  );

  async function handleGenerateArticle(e: FormEvent) {
    e.preventDefault();
    const trimmedKeyword = genKeyword.trim();
    if (trimmedKeyword.length < 3) {
      setErrorMsg('Enter a target keyword or topic (at least 3 characters) to generate an article.');
      return;
    }

    setGenerating(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const token = getIdToken ? await getIdToken() : null;
      if (!token) {
        throw new Error('Admin Firebase ID token unavailable. Refresh and sign in again.');
      }

      const res = await fetch('/api/blog/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          topic: trimmedKeyword,
          category: genCategory,
          cityState: genCityState.trim(),
        }),
      });

      const payload = (await res.json()) as GeneratedDraftResponse;
      if (!res.ok || !payload.ok || !payload.article) {
        throw new Error(payload.error || `Generation failed (HTTP ${res.status}).`);
      }

      const d = payload.article;
      setEditor({
        id: null,
        title: d.title,
        seoTitle: d.seoTitle || clampSeoTitle(d.title),
        seoTitleManuallyEdited: false,
        slug: d.slug,
        slugManuallyEdited: false,
        metaDescription: d.metaDescription,
        directAnswer: d.directAnswer || d.excerpt || '',
        excerpt: d.excerpt,
        category: d.category,
        cityState: d.cityState,
        targetKeyword: d.targetKeyword,
        authorName: OPERATOR_NAME,
        markdownBody: d.markdownBody,
        faqs: d.faqs.length > 0 ? d.faqs : [{ question: '', answer: '' }],
        status: 'draft',
      });
      setEditorTab('write');
      setNoticeMsg(
        `Draft generated for "${d.title}". Review SEO guardrails, markdown & FAQs below, then click Publish Live.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate blog draft.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSavePost(nextStatus: 'draft' | 'published') {
    setErrorMsg(null);
    setNoticeMsg(null);

    const cleanTitle = editor.title.trim();
    const cleanSeoTitle = (editor.seoTitle.trim() || cleanTitle).trim();
    const cleanSlug = slugifyBlogTitle(editor.slug.trim() || sanitizeOptimalBlogSlug(cleanTitle));
    const cleanMeta = editor.metaDescription.trim();
    const cleanDirectAnswer = editor.directAnswer.trim();
    const cleanBody = editor.markdownBody.trim();
    const cleanExcerpt = editor.excerpt.trim() || cleanMeta;
    const cleanFaqs = editor.faqs
      .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
      .filter((f) => f.question.length >= 3 && f.answer.length >= 5);

    if (cleanTitle.length < 5) {
      setErrorMsg('Title must be at least 5 characters.');
      return;
    }
    if (cleanBody.length < 100) {
      setErrorMsg('Markdown article body must be at least 100 characters.');
      return;
    }

    // Strict Zod SEO / AEO guardrails enforced on publish
    if (nextStatus === 'published') {
      const check = validateBlogSeoGuardrails({
        seoTitle: cleanSeoTitle,
        metaDescription: cleanMeta,
        slug: cleanSlug,
        directAnswer: cleanDirectAnswer,
        faqs: cleanFaqs,
      });
      if (!check.valid) {
        setErrorMsg(`Cannot publish until SEO guardrails pass: ${check.errors.join(' ')}`);
        return;
      }
    } else {
      if (cleanSlug.length < 3) {
        setErrorMsg('URL slug must be at least 3 characters (letters, numbers, hyphens).');
        return;
      }
      if (cleanMeta.length < 20) {
        setErrorMsg('Meta description must be at least 20 characters for SEO.');
        return;
      }
    }

    const docId = editor.id || cleanSlug;
    const readTimeMinutes = estimateReadTimeMinutes(cleanBody);

    setSaving(true);
    try {
      await setDoc(
        doc(db, 'blog_posts', docId),
        {
          id: docId,
          slug: cleanSlug,
          title: cleanTitle.slice(0, 180),
          seoTitle: cleanSeoTitle.slice(0, SEO_TITLE_MAX_LENGTH),
          metaDescription: cleanMeta.slice(0, 300),
          directAnswer: cleanDirectAnswer.slice(0, 700),
          excerpt: cleanExcerpt.slice(0, 400),
          category: editor.category,
          cityState: editor.cityState.trim().slice(0, 80),
          targetKeyword: (editor.targetKeyword.trim() || cleanTitle).slice(0, 140),
          authorName: (editor.authorName.trim() || OPERATOR_NAME).slice(0, 80),
          markdownBody: cleanBody.slice(0, 35000),
          faqs: cleanFaqs.slice(0, 10),
          status: nextStatus,
          readTimeMinutes,
          publishedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );

      setEditor((prev) => ({
        ...prev,
        id: docId,
        seoTitle: cleanSeoTitle,
        slug: cleanSlug,
        status: nextStatus,
      }));
      setNoticeMsg(
        nextStatus === 'published'
          ? `Published live at /blog/${cleanSlug} and automatically added to /sitemap.xml.`
          : `Saved draft "${cleanTitle}".`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to save blog post to Firestore.';
      setErrorMsg(msg);
      handleFirestoreError(err, OperationType.WRITE, `blog_posts/${docId}`);
    } finally {
      setSaving(false);
    }
  }

  function loadPostIntoEditor(post: BlogPostRecord, cloneAsNew = false) {
    setErrorMsg(null);
    setNoticeMsg(null);
    setEditor({
      id: cloneAsNew ? post.slug : post.id,
      title: post.title,
      seoTitle: post.seoTitle || clampSeoTitle(post.title),
      seoTitleManuallyEdited: Boolean(post.seoTitle),
      slug: post.slug,
      slugManuallyEdited: true,
      metaDescription: post.metaDescription,
      directAnswer: post.directAnswer || '',
      excerpt: post.excerpt,
      category: post.category,
      cityState: post.cityState,
      targetKeyword: post.targetKeyword,
      authorName: post.authorName || OPERATOR_NAME,
      markdownBody: post.markdownBody,
      faqs:
        post.faqs.length > 0
          ? post.faqs.map((f) => ({ ...f }))
          : [{ question: '', answer: '' }],
      status: post.status,
    });
    setEditorTab('write');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleDeletePost(post: BlogPostRecord) {
    if (deletingId) return;
    setDeletingId(post.id);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await deleteDoc(doc(db, 'blog_posts', post.id));
      if (editor.id === post.id) {
        setEditor(emptyDraft());
      }
      setNoticeMsg(`Deleted "${post.title}" from Firestore.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete article.');
      handleFirestoreError(err, OperationType.DELETE, `blog_posts/${post.id}`);
    } finally {
      setDeletingId(null);
    }
  }

  function updateFaq(idx: number, field: 'question' | 'answer', value: string) {
    setEditor((prev) => ({
      ...prev,
      faqs: prev.faqs.map((item, i) => (i === idx ? { ...item, [field]: value } : item)),
    }));
  }

  return (
    <div className="space-y-8">
      {/* Header & Technical SEO Quick Verification Links */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Admin Auto-Blog &amp; Technical SEO / AEO / GEO Command</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0A1628]">
            Content &amp; SEO Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Generate operator-grade laundromat underwriting guides with Gemini, edit markdown &amp; FAQPage schema, and publish straight to <span className="font-mono">/blog/:slug</span> and <span className="font-mono">/sitemap.xml</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:border-[#0A1628] text-[#0A1628] font-mono inline-flex items-center gap-1"
          >
            <Globe className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
            <span>/sitemap.xml</span>
            <ExternalLink className="w-3 h-3 text-slate-400" aria-hidden="true" />
          </a>
          <a
            href="/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:border-[#0A1628] text-[#0A1628] font-mono inline-flex items-center gap-1"
          >
            <span>/robots.txt</span>
            <ExternalLink className="w-3 h-3 text-slate-400" aria-hidden="true" />
          </a>
          <a
            href="/llms.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:border-[#0A1628] text-[#0A1628] font-mono inline-flex items-center gap-1"
          >
            <span>/llms.txt</span>
            <ExternalLink className="w-3 h-3 text-slate-400" aria-hidden="true" />
          </a>
          <a
            href="/llms-full.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:border-[#0A1628] text-[#0A1628] font-mono inline-flex items-center gap-1"
          >
            <span>/llms-full.txt</span>
            <ExternalLink className="w-3 h-3 text-slate-400" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => onNavigate('/blog')}
            className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white font-semibold inline-flex items-center gap-1"
          >
            <span>View Public /blog</span>
            <ExternalLink className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {noticeMsg && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900 flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{noticeMsg}</span>
          </span>
          {editor.slug && editor.status === 'published' && (
            <button
              type="button"
              onClick={() => onNavigate(`/blog/${editor.slug}`)}
              className="text-xs font-bold text-[#0A1628] underline underline-offset-4 whitespace-nowrap"
            >
              Open /blog/{editor.slug}
            </button>
          )}
        </div>
      )}

      {/* Step 1: Gemini AI Auto-Blog Generator */}
      <section className="rounded-xl bg-[#0A1628] text-white border border-[#1E3354] p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
            Step 1 · AI SEO/AEO Article Drafter (Gemini Server Engine)
          </div>
          <h2 className="text-lg font-bold text-white">
            Draft a Search &amp; AI-Citation Ready Laundromat Article
          </h2>
          <p className="text-xs text-slate-300">
            Enforces SEO title (&le;70 chars), meta description (&le;160 chars), 3–6 word stop-word-free slug, 40–60 word AEO Direct Answer, 4+ FAQPage Q&amp;As, and internal links to <span className="font-mono">/laundromat-valuation-calculator</span>, <span className="font-mono">/buy-a-laundromat</span>, and <span className="font-mono">/sell-your-laundromat</span>.
          </p>
        </div>

        <form onSubmit={handleGenerateArticle} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label htmlFor="gen-keyword" className="block text-[11px] font-semibold text-slate-300 mb-1">
              Target Keyword / Topic *
            </label>
            <input
              id="gen-keyword"
              type="text"
              value={genKeyword}
              onChange={(e) => setGenKeyword(e.target.value)}
              placeholder="e.g., How to buy a laundromat in Dallas TX with SBA 7(a)"
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-white text-[#0A1628] text-sm border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="gen-category" className="block text-[11px] font-semibold text-slate-300 mb-1">
              Category
            </label>
            <select
              id="gen-category"
              value={genCategory}
              onChange={(e) => setGenCategory(e.target.value as BlogCategory)}
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-white text-[#0A1628] text-sm border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            >
              {BLOG_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="gen-city" className="block text-[11px] font-semibold text-slate-300 mb-1">
              City / State (Optional)
            </label>
            <input
              id="gen-city"
              type="text"
              value={genCityState}
              onChange={(e) => setGenCityState(e.target.value)}
              placeholder="Dallas, TX"
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-white text-[#0A1628] text-sm border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={generating}
              className="w-full min-h-[42px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-60 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Drafting...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Generate Draft</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Step 2: Review, Edit & Publish Editor */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0A1628]">
              {editor.id ? 'Edit Blog Post' : 'Article Editor & Publisher'}
            </h2>
            <p className="text-xs text-slate-500">
              URL Preview:{' '}
              <span className="font-mono text-[#1D3461]">
                https://washbizhub.com/blog/{editor.slug || 'your-article-slug'}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditor(emptyDraft());
                setErrorMsg(null);
                setNoticeMsg(null);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Blank</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSavePost('draft')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-bold text-[#0A1628]"
            >
              {saving ? 'Saving...' : 'Save Draft'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSavePost('published')}
              className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>{saving ? 'Publishing...' : 'Publish Live'}</span>
            </button>
          </div>
        </div>

        {/* Live SEO / AEO Guardrail Strip */}
        <div
          data-testid="blog-seo-guardrail-bar"
          className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
        >
          <div>
            <div className="text-[11px] text-slate-500">SEO Title</div>
            <div
              className={`font-mono tabular-nums font-semibold ${
                liveSeoGuardrails.seoTitleLength > SEO_TITLE_MAX_LENGTH ||
                liveSeoGuardrails.seoTitleLength < 10
                  ? 'text-red-700'
                  : liveSeoGuardrails.seoTitleLength >= 62
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {liveSeoGuardrails.seoTitleLength}/{SEO_TITLE_MAX_LENGTH} chars
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Meta Desc</div>
            <div
              className={`font-mono tabular-nums font-semibold ${
                liveSeoGuardrails.metaDescriptionLength > SEO_DESCRIPTION_MAX_LENGTH ||
                liveSeoGuardrails.metaDescriptionLength < 50
                  ? 'text-red-700'
                  : liveSeoGuardrails.metaDescriptionLength >= 145
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {liveSeoGuardrails.metaDescriptionLength}/{SEO_DESCRIPTION_MAX_LENGTH} chars
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Slug Words</div>
            <div
              className={`font-mono tabular-nums font-semibold ${
                liveSeoGuardrails.slugStopWords.length > 0 ||
                liveSeoGuardrails.slugWordCount < BLOG_SLUG_MIN_WORDS ||
                liveSeoGuardrails.slugWordCount > BLOG_SLUG_MAX_WORDS
                  ? 'text-red-700'
                  : liveSeoGuardrails.slugWordCount === BLOG_SLUG_MAX_WORDS
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {liveSeoGuardrails.slugWordCount} words
              {liveSeoGuardrails.slugStopWords.length > 0 ? ' · stop words' : ''}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Direct Answer</div>
            <div
              className={`font-mono tabular-nums font-semibold ${
                liveSeoGuardrails.directAnswerWordCount < DIRECT_ANSWER_MIN_WORDS ||
                liveSeoGuardrails.directAnswerWordCount > DIRECT_ANSWER_MAX_WORDS
                  ? 'text-red-700'
                  : liveSeoGuardrails.directAnswerWordCount >= 55 ||
                      liveSeoGuardrails.directAnswerWordCount <= 43
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {liveSeoGuardrails.directAnswerWordCount} words ({DIRECT_ANSWER_MIN_WORDS}–{DIRECT_ANSWER_MAX_WORDS})
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">FAQPage Q&amp;As</div>
            <div
              className={`font-mono tabular-nums font-semibold ${
                liveSeoGuardrails.faqCount < BLOG_FAQ_MIN_COUNT
                  ? 'text-red-700'
                  : 'text-emerald-700'
              }`}
            >
              {liveSeoGuardrails.faqCount}/{BLOG_FAQ_MIN_COUNT}+ pairs
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="post-title" className="block text-xs font-semibold text-slate-700 mb-1">
              Article Headline (H1) *
            </label>
            <input
              id="post-title"
              type="text"
              value={editor.title}
              onChange={(e) => {
                const nextTitle = e.target.value;
                setEditor((prev) => ({
                  ...prev,
                  title: nextTitle,
                  seoTitle: prev.seoTitleManuallyEdited
                    ? prev.seoTitle
                    : clampSeoTitle(nextTitle),
                  slug: prev.slugManuallyEdited
                    ? prev.slug
                    : sanitizeOptimalBlogSlug(nextTitle),
                }));
              }}
              placeholder="How to Value a Laundromat in 2026..."
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="post-seo-title" className="text-xs font-semibold text-slate-700">
                SEO Title Tag (&le;{SEO_TITLE_MAX_LENGTH} chars) *
              </label>
              <span
                className={`text-[11px] font-mono tabular-nums font-semibold ${
                  editor.seoTitle.trim().length > SEO_TITLE_MAX_LENGTH
                    ? 'text-red-700'
                    : editor.seoTitle.trim().length >= 62
                      ? 'text-amber-700'
                      : editor.seoTitle.trim().length >= 30
                        ? 'text-emerald-700'
                        : 'text-slate-400'
                }`}
              >
                {editor.seoTitle.trim().length}/{SEO_TITLE_MAX_LENGTH} chars
              </span>
            </div>
            <input
              id="post-seo-title"
              type="text"
              value={editor.seoTitle}
              onChange={(e) =>
                setEditor((prev) => ({
                  ...prev,
                  seoTitle: e.target.value,
                  seoTitleManuallyEdited: true,
                }))
              }
              placeholder="Laundromat Valuation & SBA 7(a) DSCR Guide | WashBizHub"
              className={`w-full min-h-[40px] px-3 py-2 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661] ${
                editor.seoTitle.trim().length > SEO_TITLE_MAX_LENGTH
                  ? 'border-red-400 bg-red-50/40'
                  : editor.seoTitle.trim().length >= 62
                    ? 'border-amber-400'
                    : 'border-slate-200'
              }`}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="post-slug" className="text-xs font-semibold text-slate-700">
                URL Slug (3–6 words, no stop words) *
              </label>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-mono tabular-nums font-semibold ${
                    liveSeoGuardrails.slugStopWords.length > 0 ||
                    liveSeoGuardrails.slugWordCount < BLOG_SLUG_MIN_WORDS ||
                    liveSeoGuardrails.slugWordCount > BLOG_SLUG_MAX_WORDS
                      ? 'text-red-700'
                      : liveSeoGuardrails.slugWordCount === BLOG_SLUG_MAX_WORDS
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {liveSeoGuardrails.slugWordCount} words
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEditor((prev) => ({
                      ...prev,
                      slug: sanitizeOptimalBlogSlug(prev.slug || prev.title),
                      slugManuallyEdited: true,
                    }))
                  }
                  className="text-[11px] font-semibold text-[#1D3461] hover:underline"
                >
                  Auto-clean
                </button>
              </div>
            </div>
            <input
              id="post-slug"
              type="text"
              value={editor.slug}
              onChange={(e) =>
                setEditor((prev) => ({
                  ...prev,
                  slug: slugifyBlogTitle(e.target.value),
                  slugManuallyEdited: true,
                }))
              }
              placeholder="laundromat-valuation-sba-dscr-guide"
              className={`w-full min-h-[40px] px-3 py-2 text-sm font-mono border rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661] ${
                liveSeoGuardrails.slugStopWords.length > 0 ||
                liveSeoGuardrails.slugWordCount > BLOG_SLUG_MAX_WORDS
                  ? 'border-red-400 bg-red-50/40'
                  : 'border-slate-200'
              }`}
            />
            {liveSeoGuardrails.slugStopWords.length > 0 && (
              <p className="text-[11px] text-red-700 mt-1">
                Remove stop words: {liveSeoGuardrails.slugStopWords.join(', ')}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="post-category" className="block text-xs font-semibold text-slate-700 mb-1">
              Category
            </label>
            <select
              id="post-category"
              value={editor.category}
              onChange={(e) =>
                setEditor((prev) => ({ ...prev, category: e.target.value as BlogCategory }))
              }
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            >
              {BLOG_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 md:col-span-2">
            <div>
              <label htmlFor="post-city" className="block text-xs font-semibold text-slate-700 mb-1">
                City / Market
              </label>
              <input
                id="post-city"
                type="text"
                value={editor.cityState}
                onChange={(e) => setEditor((prev) => ({ ...prev, cityState: e.target.value }))}
                placeholder="National U.S. Market"
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>
            <div>
              <label htmlFor="post-author" className="block text-xs font-semibold text-slate-700 mb-1">
                Author
              </label>
              <input
                id="post-author"
                type="text"
                value={editor.authorName}
                onChange={(e) => setEditor((prev) => ({ ...prev, authorName: e.target.value }))}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="post-meta" className="text-xs font-semibold text-slate-700">
                SEO Meta Description (&le;{SEO_DESCRIPTION_MAX_LENGTH} chars) *
              </label>
              <span
                className={`text-[11px] font-mono tabular-nums font-semibold ${
                  editor.metaDescription.trim().length > SEO_DESCRIPTION_MAX_LENGTH
                    ? 'text-red-700'
                    : editor.metaDescription.trim().length >= 145
                      ? 'text-amber-700'
                      : editor.metaDescription.trim().length >= 120
                        ? 'text-emerald-700'
                        : 'text-slate-400'
                }`}
              >
                {editor.metaDescription.trim().length}/{SEO_DESCRIPTION_MAX_LENGTH} chars
              </span>
            </div>
            <input
              id="post-meta"
              type="text"
              value={editor.metaDescription}
              onChange={(e) =>
                setEditor((prev) => ({ ...prev, metaDescription: e.target.value }))
              }
              placeholder="Concise search snippet summarizing SDE multiples, SBA 1.25x DSCR, and CLEANBI grading."
              className={`w-full min-h-[40px] px-3 py-2 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661] ${
                editor.metaDescription.trim().length > SEO_DESCRIPTION_MAX_LENGTH
                  ? 'border-red-400 bg-red-50/40'
                  : editor.metaDescription.trim().length >= 145
                    ? 'border-amber-400'
                    : 'border-slate-200'
              }`}
            />
          </div>

          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="post-direct-answer" className="text-xs font-semibold text-slate-700">
                AEO Direct Answer / Key Takeaway ({DIRECT_ANSWER_MIN_WORDS}–{DIRECT_ANSWER_MAX_WORDS} words) *
              </label>
              <span
                className={`text-[11px] font-mono tabular-nums font-semibold ${
                  liveSeoGuardrails.directAnswerWordCount > DIRECT_ANSWER_MAX_WORDS ||
                  (liveSeoGuardrails.directAnswerWordCount > 0 &&
                    liveSeoGuardrails.directAnswerWordCount < DIRECT_ANSWER_MIN_WORDS)
                    ? 'text-red-700'
                    : liveSeoGuardrails.directAnswerWordCount >= 55 ||
                        (liveSeoGuardrails.directAnswerWordCount >= DIRECT_ANSWER_MIN_WORDS &&
                          liveSeoGuardrails.directAnswerWordCount <= 43)
                      ? 'text-amber-700'
                      : liveSeoGuardrails.directAnswerWordCount >= DIRECT_ANSWER_MIN_WORDS
                        ? 'text-emerald-700'
                        : 'text-slate-400'
                }`}
              >
                {liveSeoGuardrails.directAnswerWordCount} words (target {DIRECT_ANSWER_MIN_WORDS}–{DIRECT_ANSWER_MAX_WORDS})
              </span>
            </div>
            <textarea
              id="post-direct-answer"
              rows={3}
              value={editor.directAnswer}
              onChange={(e) => setEditor((prev) => ({ ...prev, directAnswer: e.target.value }))}
              placeholder="Write a concise 40–60 word direct underwriting answer rendered at the top of the article for Google AI Overviews, Perplexity, and ChatGPT citations."
              className={`w-full px-3 py-2 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661] ${
                liveSeoGuardrails.directAnswerWordCount > DIRECT_ANSWER_MAX_WORDS
                  ? 'border-red-400 bg-red-50/40'
                  : liveSeoGuardrails.directAnswerWordCount >= 55
                    ? 'border-amber-400'
                    : 'border-slate-200'
              }`}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="post-excerpt" className="block text-xs font-semibold text-slate-700 mb-1">
              Card Excerpt / Lead Summary
            </label>
            <textarea
              id="post-excerpt"
              rows={2}
              value={editor.excerpt}
              onChange={(e) => setEditor((prev) => ({ ...prev, excerpt: e.target.value }))}
              placeholder="2-sentence executive summary displayed on /blog cards and article header."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          </div>
        </div>

        {/* Markdown Write / Preview Tabs */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="post-markdown" className="text-xs font-semibold text-slate-700">
              Article Markdown Body (## H2, ### H3, lists, tables, internal links) *
            </label>
            <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setEditorTab('write')}
                className={`px-3 py-1 rounded font-semibold inline-flex items-center gap-1 ${
                  editorTab === 'write'
                    ? 'bg-white text-[#0A1628] shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                <Edit3 className="w-3 h-3" aria-hidden="true" />
                <span>Write</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorTab('preview')}
                className={`px-3 py-1 rounded font-semibold inline-flex items-center gap-1 ${
                  editorTab === 'preview'
                    ? 'bg-white text-[#0A1628] shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                <Eye className="w-3 h-3" aria-hidden="true" />
                <span>Preview</span>
              </button>
            </div>
          </div>

          {editorTab === 'write' ? (
            <textarea
              id="post-markdown"
              rows={14}
              value={editor.markdownBody}
              onChange={(e) => setEditor((prev) => ({ ...prev, markdownBody: e.target.value }))}
              placeholder="## Section Heading&#10;&#10;Write deep operator underwriting guidance here..."
              className="w-full px-3.5 py-3 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            />
          ) : (
            <div className="min-h-[300px] rounded-md border border-slate-200 bg-[#F8FAFC] p-5 space-y-3">
              {previewBlocks.length === 0 ? (
                <p className="text-xs text-slate-400 italic">
                  Nothing to preview yet. Generate a draft or type Markdown in the Write tab.
                </p>
              ) : (
                previewBlocks.map((block, idx) => {
                  if (block.type === 'heading') {
                    return block.level === 2 ? (
                      <h3 key={idx} className="text-lg font-extrabold text-[#0A1628] pt-2">
                        {block.text}
                      </h3>
                    ) : (
                      <h4 key={idx} className="text-base font-bold text-[#1D3461]">
                        {block.text}
                      </h4>
                    );
                  }
                  if (block.type === 'paragraph') {
                    return (
                      <p key={idx} className="text-sm text-slate-700 leading-relaxed">
                        {block.tokens.map((t, i) =>
                          t.type === 'strong' ? (
                            <strong key={i}>{t.value}</strong>
                          ) : t.type === 'link' ? (
                            <span key={i} className="text-[#1D3461] underline">
                              {t.label}
                            </span>
                          ) : (
                            <span key={i}>{t.value}</span>
                          )
                        )}
                      </p>
                    );
                  }
                  if (block.type === 'ul' || block.type === 'ol') {
                    const ListTag = block.type === 'ol' ? 'ol' : 'ul';
                    return (
                      <ListTag
                        key={idx}
                        className={`pl-5 space-y-1 text-sm text-slate-700 ${
                          block.type === 'ol' ? 'list-decimal' : 'list-disc'
                        }`}
                      >
                        {block.items.map((item, i) => (
                          <li key={i}>
                            {item.map((t, j) => (
                              <span key={j}>{t.type === 'link' ? t.label : t.value}</span>
                            ))}
                          </li>
                        ))}
                      </ListTag>
                    );
                  }
                  return null;
                })
              )}
            </div>
          )}
        </div>

        {/* Structured FAQs (Drives Accordion + JSON-LD FAQPage) */}
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0A1628]">
                FAQPage Structured Q&amp;A ({editor.faqs.length})
              </h3>
              <p className="text-xs text-slate-500">
                Rendered in the article accordion and injected automatically into Schema.org FAQPage JSON-LD.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setEditor((prev) => ({
                  ...prev,
                  faqs: [...prev.faqs, { question: '', answer: '' }],
                }))
              }
              className="min-h-[34px] px-3 py-1 rounded-md border border-slate-200 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add FAQ</span>
            </button>
          </div>

          <div className="space-y-3">
            {editor.faqs.map((faq, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold text-slate-500">
                    FAQ #{idx + 1}
                  </span>
                  {editor.faqs.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditor((prev) => ({
                          ...prev,
                          faqs: prev.faqs.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-xs text-red-600 hover:text-red-800"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={faq.question}
                  onChange={(e) => updateFaq(idx, 'question', e.target.value)}
                  placeholder="Question (e.g., What DSCR does an SBA 7(a) lender require?)"
                  className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                <textarea
                  rows={2}
                  value={faq.answer}
                  onChange={(e) => updateFaq(idx, 'answer', e.target.value)}
                  placeholder="Clear, direct answer optimized for Google rich snippets and AI citations."
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Step 3: Firestore Blog Posts Library */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#0A1628]">
              Firestore Published &amp; Draft Articles ({firestorePosts.length})
            </h2>
            <p className="text-xs text-slate-500">
              Published posts appear live on <span className="font-mono">/blog</span> and inside <span className="font-mono">/sitemap.xml</span> automatically.
            </p>
          </div>
        </div>

        {firestorePosts.length === 0 ? (
          <InstitutionalEmptyState
            schematic="editorial"
            layout="horizontal"
            compact
            eyebrow="Firestore Editorial Library"
            title="No custom Firestore articles published yet"
            description="Generate an SEO-verified laundromat guide with Gemini above or clone any built-in launch guide below to customize copy, schema markup, and featured imagery."
            hints={[
              'Auto-synced to /blog and /sitemap.xml',
              'Article & FAQPage JSON-LD validation',
            ]}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 pr-4">Article</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {firestorePosts.map((post) => (
                  <tr key={post.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <div className="font-bold text-[#0A1628]">{post.title}</div>
                      <div className="text-[11px] font-mono text-slate-500">/blog/{post.slug}</div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-600">{post.category}</td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${
                          post.status === 'published'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {post.status === 'published' ? 'Published' : 'Draft'}
                      </span>
                    </td>
                    <td className="py-3 pl-3 whitespace-nowrap text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => loadPostIntoEditor(post)}
                        className="px-2.5 py-1 rounded border border-slate-200 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                      >
                        Edit
                      </button>
                      {post.status === 'published' && (
                        <button
                          type="button"
                          onClick={() => onNavigate(`/blog/${post.slug}`)}
                          className="px-2.5 py-1 rounded border border-slate-200 text-xs font-semibold text-[#1D3461] hover:bg-slate-100"
                        >
                          View
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={deletingId === post.id}
                        onClick={() => void handleDeletePost(post)}
                        aria-label={`Delete ${post.title}`}
                        className="px-2 py-1 rounded border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 inline-flex items-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Built-in Launch Articles (Read-Only Seeds with Clone-to-Customize) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#0A1628]">
            Built-In Launch Articles ({SEEDED_BLOG_POSTS.length})
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SEEDED_BLOG_POSTS.map((seed) => (
            <div
              key={seed.slug}
              className="rounded-lg border border-slate-200 p-4 flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="text-[11px] font-semibold text-[#2BB5B2] uppercase">
                  {seed.category}
                </div>
                <div className="text-xs font-bold text-[#0A1628] leading-snug">{seed.title}</div>
                <div className="text-[11px] font-mono text-slate-500 truncate">
                  /blog/{seed.slug}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => loadPostIntoEditor(seed, true)}
                  title="Load into editor to customize and publish override in Firestore"
                  className="px-2.5 py-1.5 rounded border border-slate-200 hover:border-[#0A1628] text-[11px] font-semibold text-[#0A1628] inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Customize</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(`/blog/${seed.slug}`)}
                  className="px-2.5 py-1.5 rounded bg-[#0A1628] text-white text-[11px] font-semibold"
                >
                  View
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
