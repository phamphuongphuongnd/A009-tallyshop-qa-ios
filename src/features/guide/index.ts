/**
 * S-25 Guide / S-25a article for the screens. Other screens: `router.push(routes.guideArticle(GUIDE.offsiteAds))`.
 */
import { useMemo, useState } from 'react';

import { searchArticles } from './articles';

export * from './articles';

/** S-25 list with the title search box. */
export function useGuideSearch() {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchArticles(query), [query]);
  return { query, setQuery, results, clear: () => setQuery('') };
}
