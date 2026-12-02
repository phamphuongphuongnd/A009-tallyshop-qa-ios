import { routes } from '@/routes';

import { GUIDE, GUIDE_LINKS, GUIDE_ORDER, articleForParam, countWords, getArticle, isGuideSlug, listArticles, searchArticles } from '../articles';

const ADVICE = /\b(should|recommend|you need to|turn off your ads|increase your|we suggest|best to)\b/i;

describe('S-25 Guide articles', () => {
  it('the 8 articles of product.md S-25, in order', () => {
    expect(listArticles().map((a) => a.title)).toEqual([
      'How Tallyshop calculates profit',
      'ROAS and break-even ROAS',
      'Downloading your Etsy CSV files',
      'Entering Etsy Ads spend',
      'Offsite Ads fees',
      'Why Etsy holds your money',
      'Refunds and Etsy fee credits',
      'Counting your time',
    ]);
    expect(GUIDE_ORDER).toHaveLength(8);
  });

  it.each(GUIDE_ORDER)('%s: ≤ 400 words, a summary, official Etsy sources, explains without advising', (slug) => {
    const a = getArticle(slug)!;
    expect(a).not.toBeNull();
    expect(a.words).toBeLessThanOrEqual(400);
    expect(a.words).toBeGreaterThan(80);
    expect(a.minutes).toBeGreaterThanOrEqual(1);
    expect(a.summary.length).toBeGreaterThan(10);
    expect(a.sources.length).toBeGreaterThanOrEqual(1);
    for (const s of a.sources) {
      expect(s.url).toMatch(/^https:\/\/(www\.etsy\.com|help\.etsy\.com)\//);
      expect(s.label.length).toBeGreaterThan(3);
    }
    for (const p of [a.title, a.summary, ...a.body]) expect(p).not.toMatch(ADVICE);
  });

  it('search by title: every word, any order, case ignored', () => {
    expect(searchArticles('').length).toBe(8);
    expect(searchArticles('roas').map((a) => a.slug)).toEqual([GUIDE.roas]);
    expect(searchArticles('ETSY csv').map((a) => a.slug)).toEqual([GUIDE.csv]);
    expect(searchArticles('fee credits refunds').map((a) => a.slug)).toEqual([GUIDE.refunds]);
    expect(searchArticles('etsy').length).toBeGreaterThan(3);
    expect(searchArticles('crypto')).toEqual([]);
  });

  it('deep link by slug from other screens; unknown slug → null', () => {
    expect(routes.guideArticle(GUIDE.offsiteAds)).toBe('/guide/offsite-ads');
    expect(articleForParam('offsite-ads')?.title).toBe('Offsite Ads fees');
    expect(articleForParam(['held-money'])?.title).toBe('Why Etsy holds your money');
    expect(articleForParam('nope')).toBeNull();
    expect(articleForParam(undefined)).toBeNull();
    expect(isGuideSlug('how-profit')).toBe(true);
    for (const slug of Object.values(GUIDE_LINKS)) expect(getArticle(slug)).not.toBeNull();
  });

  it('counts words', () => {
    expect(countWords('Net profit = Revenue − Etsy fees')).toBe(5);
  });
});
