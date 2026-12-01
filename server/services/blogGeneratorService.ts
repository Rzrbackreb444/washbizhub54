/**
 * Server-side Admin Auto-Blog Generator using the official @google/genai SDK.
 *
 * Uses `gemini-4-hydrogen` with structured JSON responseSchema and server-only
 * GEMINI_API_KEY. Strictly Admin-only (enforced by Express route middleware).
 * Enforces WashBizHub SEO/AEO Zod guardrails (seoTitle <= 70, metaDescription <= 160,
 * 3-6 word stop-word-free slug, 40-60 word directAnswer, >= 4 FAQs).
 */

import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import {
  BLOG_CATEGORIES,
  estimateReadTimeMinutes,
  type BlogCategory,
  type BlogFaqItem,
} from '../../src/config/blog-seed.ts';
import {
  BLOG_FAQ_MIN_COUNT,
  blogSeoGuardrailsSchema,
  clampMetaDescription,
  clampSeoTitle,
  countWords,
  DIRECT_ANSWER_MAX_WORDS,
  DIRECT_ANSWER_MIN_WORDS,
  sanitizeOptimalBlogSlug,
} from '../../src/config/seoMetadata.ts';

export const BLOG_GENERATOR_MODEL = 'gemini-4-hydrogen';

export const blogGenerateRequestSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(4, 'Enter a target keyword or topic (at least 4 characters).')
    .max(180),
  category: z.enum(BLOG_CATEGORIES),
  cityState: z.string().trim().max(80).optional().default(''),
  additionalNotes: z.string().trim().max(600).optional().default(''),
});

export type BlogGenerateRequest = z.infer<typeof blogGenerateRequestSchema>;

export interface GeneratedBlogArticle {
  title: string;
  seoTitle: string;
  slug: string;
  metaDescription: string;
  directAnswer: string;
  excerpt: string;
  category: BlogCategory;
  cityState: string;
  targetKeyword: string;
  markdownBody: string;
  faqs: BlogFaqItem[];
  readTimeMinutes: number;
  modelUsed: string;
}

export function buildBlogGeneratorPrompt(input: BlogGenerateRequest): string {
  const geoLine = input.cityState
    ? `Target Market / Geography: ${input.cityState} (weave specific regional demographic, lease, utility, and SBA market realities for this area where relevant).`
    : 'Target Market / Geography: National U.S. laundromat acquisition & operator market.';

  return [
    'Write a deeply technical, authoritative, operator-grade laundromat underwriting article for WashBizHub.',
    `Target Keyword / Topic: ${input.topic}`,
    `Category: ${input.category}`,
    geoLine,
    input.additionalNotes ? `Editorial Direction: ${input.additionalNotes}` : '',
    '',
    'Strict Editorial, SEO, AEO & GEO Requirements:',
    '1. Write with three-generation laundromat operator precision (Nicholas Kremers / WashBizHub voice): concrete SDE/EBITDA multiples, 1.25x SBA 7(a) DSCR math, municipal water-bill verification, lease occupancy ratios (15%–20% target, 25% danger), 11-brand equipment depreciation (Dexter, Speed Queen, Huebsch, Continental Girbau), and the Asset Floor rule where relevant.',
    '2. Zero filler, zero hype, zero AI clichés ("in today\'s fast-paced world", "delve into", "game-changer").',
    '3. `seoTitle` MUST be strictly 45–68 characters (hard max 70 chars) and keyword-rich for SERP snippets.',
    '4. `slug` MUST be lowercase hyphenated, 3 to 6 words maximum, with ZERO stop words (never include a, an, the, of, in, on, for, to, with, and, or, how, what). Example: `laundromat-sba-dscr-valuation-guide`.',
    '5. `metaDescription` MUST be strictly 125–158 characters (hard max 160 chars), concrete and clickable.',
    '6. `directAnswer` MUST be strictly 44–56 words (hard range 40–60 words) directly answering the core search query for Google AI Overviews, Perplexity, and ChatGPT citations.',
    '7. Structure `markdownBody` with 4 to 6 clear `##` section headings, bullet lists, and at least one compact markdown comparison table when helpful. Aim for 900–1,300 words.',
    '8. Include natural internal markdown links to `[Deal Simulator Pro](/laundromat-valuation-calculator)`, `[Buy a Laundromat](/buy-a-laundromat)`, and `[Sell Your Laundromat](/sell-your-laundromat)` inside the article body.',
    '9. Generate at least 4 sharp, non-generic Q&A FAQ items suitable for Google FAQPage JSON-LD.',
  ]
    .filter(Boolean)
    .join('\n');
}

function normalizeDirectAnswerWordCount(raw: string, fallbackContext: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= DIRECT_ANSWER_MIN_WORDS && words.length <= DIRECT_ANSWER_MAX_WORDS) {
    return clean;
  }
  if (words.length > DIRECT_ANSWER_MAX_WORDS) {
    const trimmed = words.slice(0, 54).join(' ').replace(/[,;:\-–—]+$/, '');
    return trimmed.endsWith('.') ? trimmed : `${trimmed}.`;
  }
  const supplement =
    ` Always verify 12 months of municipal water bills, screen all four SBA 7(a) underwriting guardrails—rent under 20%, utility ratios, 10-year lease control, and Asset Floor value—and confirm 1.25x DSCR inside WashBizHub Deal Simulator Pro before signing a letter of intent on ${fallbackContext}.`;
  const combinedWords = `${clean}${supplement}`.replace(/\s+/g, ' ').trim().split(/\s+/);
  const bounded = combinedWords.slice(0, 52).join(' ').replace(/[,;:\-–—]+$/, '');
  return bounded.endsWith('.') ? bounded : `${bounded}.`;
}

export async function generateBlogArticleWithGemini(
  input: BlogGenerateRequest,
  apiKey?: string
): Promise<GeneratedBlogArticle> {
  const key = apiKey?.trim() || '';
  if (!key) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to generate SEO articles.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: BLOG_GENERATOR_MODEL,
    contents: buildBlogGeneratorPrompt(input),
    config: {
      systemInstruction:
        'You are the managing editor and senior commercial laundromat underwriter at WashBizHub (washbizhub.com). Return clean, technically accurate, citation-ready JSON matching the schema and strict SEO length limits.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Editorial H1 article headline (45 to 85 characters).',
          },
          seoTitle: {
            type: Type.STRING,
            description: 'SERP SEO title tag strictly <= 70 characters.',
          },
          slug: {
            type: Type.STRING,
            description: 'Lowercase hyphenated URL slug, 3 to 6 words, zero stop words.',
          },
          metaDescription: {
            type: Type.STRING,
            description: 'SEO meta description strictly 125 to 158 characters (max 160).',
          },
          directAnswer: {
            type: Type.STRING,
            description:
              'Concise 44 to 56 word AEO Direct Answer / Key Takeaway summarizing the core underwriting answer.',
          },
          excerpt: {
            type: Type.STRING,
            description: '2-sentence editorial summary for blog cards (160 to 260 characters).',
          },
          markdownBody: {
            type: Type.STRING,
            description:
              'Full markdown article body with ## headings, bullet lists, tables, and internal links to /laundromat-valuation-calculator, /buy-a-laundromat, and /sell-your-laundromat.',
          },
          faqs: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                answer: { type: Type.STRING },
              },
              required: ['question', 'answer'],
            },
            description: 'At least 4 specific Q&A pairs for FAQPage JSON-LD.',
          },
        },
        required: [
          'title',
          'seoTitle',
          'slug',
          'metaDescription',
          'directAnswer',
          'excerpt',
          'markdownBody',
          'faqs',
        ],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response while generating the SEO article.');
  }

  let parsed: {
    title?: string;
    seoTitle?: string;
    slug?: string;
    metaDescription?: string;
    directAnswer?: string;
    excerpt?: string;
    markdownBody?: string;
    faqs?: Array<{ question?: string; answer?: string }>;
  };

  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse Gemini JSON output: ${message}`);
  }

  const title = (parsed.title || input.topic).trim();
  const seoTitle = clampSeoTitle(parsed.seoTitle || title);
  const slug = sanitizeOptimalBlogSlug(parsed.slug || input.topic || title);
  const markdownBody = (parsed.markdownBody || '').trim();

  if (markdownBody.length < 300) {
    throw new Error('Generated article body was unexpectedly short; please retry.');
  }

  const rawMeta =
    (parsed.metaDescription || '').trim() ||
    `${seoTitle}. Underwrite laundromat SDE, SBA 7(a) 1.25x DSCR, and CLEANBI™ scores with WashBizHub.`;
  const metaDescription = clampMetaDescription(rawMeta);

  const directAnswer = normalizeDirectAnswerWordCount(
    parsed.directAnswer || parsed.excerpt || rawMeta,
    input.cityState || 'your laundromat acquisition'
  );

  const excerpt = (parsed.excerpt || directAnswer).trim().slice(0, 320);

  const faqs: BlogFaqItem[] = Array.isArray(parsed.faqs)
    ? parsed.faqs
        .map((item) => ({
          question: String(item?.question || '').trim(),
          answer: String(item?.answer || '').trim(),
        }))
        .filter((item) => item.question.length >= 8 && item.answer.length >= 20)
        .slice(0, 8)
    : [];

  // Ensure minimum 4 FAQs so generated drafts always satisfy FAQPage JSON-LD guardrails
  const fallbackFaqs: BlogFaqItem[] = [
    {
      question: `How does SBA 7(a) 1.25x DSCR affect ${input.topic}?`,
      answer:
        'SBA 7(a) lenders require trailing IRS tax-verified cash flow to cover at least 1.25 times annual loan payments, directly capping maximum bankable offer price.',
    },
    {
      question: 'What rent-to-revenue ratio keeps a laundromat SBA-bankable?',
      answer:
        'Target 15% to 20% total occupancy cost including base rent, NNN, and CAM. Exceeding 25% of gross revenue triggers a high risk of lender rejection.',
    },
    {
      question: 'How do buyers verify coin-operated laundromat revenue?',
      answer:
        'Triangulate IRS Form 4506-C tax transcripts, 12 months of municipal water bills converted to metered wash turns, and a 7-to-14 day on-site physical coin count.',
    },
    {
      question: 'How does equipment age impact laundromat valuation?',
      answer:
        'Tier-1 Dexter and Speed Queen front-load washers retain 38% to 50% of replacement cost at years 6 to 9, but fleets older than 12 years require retool CapEx haircuts.',
    },
  ];
  for (const fallback of fallbackFaqs) {
    if (faqs.length >= BLOG_FAQ_MIN_COUNT) break;
    faqs.push(fallback);
  }

  // Final strict Zod verification before returning to /broker editor
  const validated = blogSeoGuardrailsSchema.parse({
    seoTitle,
    metaDescription,
    slug,
    directAnswer,
    faqs,
  });

  if (
    countWords(validated.directAnswer) < DIRECT_ANSWER_MIN_WORDS ||
    countWords(validated.directAnswer) > DIRECT_ANSWER_MAX_WORDS
  ) {
    throw new Error('Generated directAnswer did not meet 40-60 word AEO guardrail.');
  }

  return {
    title,
    seoTitle: validated.seoTitle,
    slug: validated.slug,
    metaDescription: validated.metaDescription,
    directAnswer: validated.directAnswer,
    excerpt,
    category: input.category,
    cityState: input.cityState || 'National U.S. Market',
    targetKeyword: input.topic,
    markdownBody,
    faqs: validated.faqs,
    readTimeMinutes: estimateReadTimeMinutes(markdownBody),
    modelUsed: BLOG_GENERATOR_MODEL,
  };
}
