import fs from 'fs';
import path from 'path';

import { SCREEN_IDS, SCREENS } from '../screens';

const ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    return e.isDirectory() ? walk(rel) : [rel];
  });
}

/** product.md §5: S-01…S-27 (S-14 as its 4 steps a–d) plus S-02a, S-19a, S-20a and the Guide article S-25a. */
const EXPECTED = [
  ...Array.from({ length: 27 }, (_, i) => `S-${String(i + 1).padStart(2, '0')}`).filter((id) => id !== 'S-14'),
  'S-02a',
  'S-14a',
  'S-14b',
  'S-14c',
  'S-14d',
  'S-19a',
  'S-20a',
  'S-25a',
].sort();

describe('screen table', () => {
  it('has every screen of product.md §5', () => {
    expect([...SCREEN_IDS].sort()).toEqual(EXPECTED);
  });

  it.each(SCREEN_IDS)('%s: screen file exists and every route file is a thin shell importing it', (id) => {
    const info = SCREENS[id];
    expect(read(info.screen)).toContain(`id="${id}"`);
    const module = info.screen.replace(/^src\//, '@/').replace(/\.tsx$/, '');
    for (const route of info.routes) expect(read(route)).toContain(`'${module}'`);
    expect(info.title()).not.toMatch(/^s\d|:/); // translated, not a raw key
  });

  it('lists every route file under app/ (besides layouts, not-found and the dev tools: 1D gallery, B-20 profiler link)', () => {
    const declared = new Set<string>(SCREEN_IDS.flatMap((id) => [...SCREENS[id].routes]));
    const files = walk('app').filter(
      (f) => !/\/_layout\.tsx$/.test(f) && f !== 'app/+not-found.tsx' && !f.startsWith('app/dev/'),
    );
    expect(files.filter((f) => !declared.has(f))).toEqual([]);
    expect([...declared].filter((f) => !files.includes(f))).toEqual([]);
  });

  it('has a distinct sample link per screen', () => {
    const hrefs = SCREEN_IDS.map((id) => String(SCREENS[id].sample));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe('tabs (product.md §4)', () => {
  it('has the five tabs in order: Overview, Listings, Orders, Ads, Payouts', () => {
    const layout = read('app/(tabs)/_layout.tsx');
    const names = [...layout.matchAll(/<Tabs\.Screen\s+name="([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual(['index', 'listings', 'orders', 'ads', 'payouts']);
    const tabScreens = ['S-04', 'S-06', 'S-10', 'S-15', 'S-17'] as const;
    expect(tabScreens.map((id) => SCREENS[id].routes[0])).toEqual(names.map((n) => `app/(tabs)/${n}.tsx`));
  });
});
