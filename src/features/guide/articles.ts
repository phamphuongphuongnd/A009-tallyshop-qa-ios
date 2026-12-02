/**
 * S-25 Guide: 8 short articles (≤ 400 words, each with Sources — official Etsy pages; they explain the numbers, never advise). Text lives in
 * src/i18n/en/guide.json (`articles`), read for the current language. Other screens link straight to an article:
 * `routes.guideArticle(GUIDE.offsiteAds)`.
 */
import i18n from '@/i18n';

/** Slugs in list order (product.md S-25). Other screens link with `routes.guideArticle(GUIDE.x)`. */
export const GUIDE = {
  howProfit: 'how-profit',
  roas: 'roas-break-even',
  csv: 'etsy-csv',
  adsSpend: 'ads-spend',
  offsiteAds: 'offsite-ads',
  heldMoney: 'held-money',
  refunds: 'refunds-credits',
  labor: 'counting-time',
} as const;
export type GuideSlug = (typeof GUIDE)[keyof typeof GUIDE];
export const GUIDE_ORDER: readonly GuideSlug[] = Object.values(GUIDE);

export interface GuideSource {
  label: string;
  url: string;
}

export interface GuideArticle {
  slug: GuideSlug;
  title: string;
  summary: string;
  /** Paragraphs. */
  body: string[];
  sources: GuideSource[];
  words: number;
  /** Reading time at ~200 words a minute (at least 1). */
  minutes: number;
}

type Raw = Record<string, { title: string; summary: string; body: string[]; sources: GuideSource[] }>;

function raw(): Raw {
  const bundle = (i18n.getResourceBundle(i18n.language, 'guide') ?? i18n.getResourceBundle('en', 'guide')) as { articles: Raw };
  return bundle.articles;
}

export const countWords = (text: string) => text.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;

export function isGuideSlug(s: string): s is GuideSlug {
  return (GUIDE_ORDER as readonly string[]).includes(s);
}

export function getArticle(slug: string): GuideArticle | null {
  if (!isGuideSlug(slug)) return null;
  const a = raw()[slug];
  if (!a) return null;
  const words = countWords([a.title, ...a.body].join(' '));
  return { slug, title: a.title, summary: a.summary, body: a.body, sources: a.sources, words, minutes: Math.max(1, Math.round(words / 200)) };
}

export function listArticles(): GuideArticle[] {
  return GUIDE_ORDER.map(getArticle).filter((a): a is GuideArticle => a != null);
}

const fold = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** S-25 search by title (every word typed must appear in the title, any order, case / accents ignored). */
export function searchArticles(query: string): GuideArticle[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const all = listArticles();
  if (!words.length) return all;
  return all.filter((a) => {
    const title = fold(a.title);
    return words.every((w) => title.includes(w));
  });
}

/** Where other screens link (product.md S-25 "các màn khác link thẳng tới bài liên quan"). Screen code → article. */
export const GUIDE_LINKS = {
  'S-04': GUIDE.howProfit,
  'S-07': GUIDE.roas,
  'S-06': GUIDE.roas,
  'S-14a': GUIDE.csv,
  'S-15': GUIDE.adsSpend,
  'S-16': GUIDE.adsSpend,
  'S-11': GUIDE.offsiteAds,
  'S-02': GUIDE.offsiteAds,
  'S-17': GUIDE.heldMoney,
  'S-13': GUIDE.refunds,
  'S-08': GUIDE.labor,
} as const satisfies Record<string, GuideSlug>;

/** Deep link target for a slug from a route param: the article, or null ("This article doesn't exist."). */
export function articleForParam(slug: string | string[] | undefined): GuideArticle | null {
  const s = Array.isArray(slug) ? slug[0] : slug;
  return s ? getArticle(decodeURIComponent(s)) : null;
}
