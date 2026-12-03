import { getSettings, updateSettings } from '@/db/repos/settings';
import { createShop, listShops } from '@/db/repos/shops';
import { makeTestDb, makeTestFiles } from '@/db/testing/testDb';
import { removeSampleShops } from '@/sample';
import { readShopSelection } from '@/state/shopAndPeriodStore';

import {
  appGate,
  firstShopBackLeaves,
  onboardingLayout,
  ONBOARDING_TITLE_MAX_SCALE,
  ONBOARDING_BODY_MAX_SCALE,
  leftFirstShopByBack,
  takeOnboardingStartPage,
  gateRedirect,
  backToOnboarding,
  chooseSampleShops,
  chooseSetUpShop,
  currentAppGate,
  isLastPage,
  onboardingPageText,
  onboardingReducer,
  type OnboardingPage,
} from '../onboarding';

describe('S-01 pages', () => {
  it('Next / Back stay within 3 pages; Skip on pages 1–2 jumps to page 3', () => {
    const run = (actions: Parameters<typeof onboardingReducer>[1][], from: OnboardingPage = 0) => actions.reduce(onboardingReducer, from);
    expect(run([{ type: 'next' }, { type: 'next' }, { type: 'next' }])).toBe(2);
    expect(run([{ type: 'back' }])).toBe(0);
    expect(run([{ type: 'skip' }])).toBe(2);
    expect(run([{ type: 'go', page: 1 }])).toBe(1);
    expect(run([{ type: 'go', page: 9 }])).toBe(2);
    expect(run([{ type: 'go', page: NaN }], 1)).toBe(1);
    expect(isLastPage(2)).toBe(true);
    expect(isLastPage(1)).toBe(false);
  });

  it('texts as product.md S-01', () => {
    expect(onboardingPageText(0)).toEqual({
      title: 'See what each listing really earns.',
      subtitle: 'After Etsy fees, shipping labels, your costs and Etsy Ads.',
    });
    expect(onboardingPageText(1).title).toBe('Is your ad spend paying off?');
    expect(onboardingPageText(2).subtitle).toBe('No Etsy login, no account, no ads. Import the CSV files Etsy lets you download, or type orders in.');
  });
});

describe('S-01 finish + root gate', () => {
  it('fresh install → onboarding', () => {
    const db = makeTestDb();
    expect(currentAppGate(db)).toBe('onboarding');
    expect(appGate({ onboarded: false }, 0)).toBe('onboarding');
    expect(appGate({ onboarded: true }, 0)).toBe('first_shop');
    expect(appGate({ onboarded: false }, 1)).toBe('app');
  });

  it('"Set up my shop": seen → the full-screen shop editor until a shop is saved, then the app', () => {
    const db = makeTestDb();
    expect(chooseSetUpShop(db)).toBe('/shops/new?first=1');
    expect(getSettings(db).onboarded).toBe(true);
    expect(currentAppGate(db)).toBe('first_shop');
    createShop(db, { name: 'Willow & Wick', trackFrom: '2026-11-01' });
    expect(currentAppGate(db)).toBe('app');
  });

  it('S-02 first-shop Back → onboarding again', () => {
    const db = makeTestDb();
    chooseSetUpShop(db);
    expect(backToOnboarding(db)).toBe('/onboarding');
    expect(currentAppGate(db)).toBe('onboarding');
  });

  it('"Explore with sample shops": §8 loaded once, Willow & Wick on screen, lands on S-04; removing them → first shop', () => {
    const db = makeTestDb();
    const r = chooseSampleShops(db);
    expect(r.next).toBe('/');
    expect(listShops(db).map((s) => s.name)).toEqual(['Willow & Wick', 'Second Bloom Vintage']);
    expect(getSettings(db)).toMatchObject({ onboarded: true, currentShop: r.shopIds[0] });
    expect(readShopSelection(db)).toBe(listShops(db).find((s) => s.name === 'Willow & Wick')!.id); // 2C's switcher
    expect(currentAppGate(db)).toBe('app');
    expect(chooseSampleShops(db).shopIds).toEqual(r.shopIds); // tapping twice adds nothing
    expect(listShops(db)).toHaveLength(2);

    removeSampleShops(db, makeTestFiles());
    expect(currentAppGate(db)).toBe('first_shop');
    updateSettings(db, { onboarded: false });
    expect(currentAppGate(db)).toBe('onboarding');
  });
});

describe('root redirect', () => {
  it('S-01 → first shop → app; the Guide stays open from S-02', () => {
    expect(gateRedirect('onboarding', '/')).toBe('/onboarding');
    expect(gateRedirect('onboarding', '/onboarding')).toBeNull();
    expect(gateRedirect('onboarding', '/ads/new')).toBe('/onboarding'); // a reminder tap before onboarding
    expect(gateRedirect('first_shop', '/onboarding')).toBe('/shops/new?first=1');
    expect(gateRedirect('first_shop', '/shops/new')).toBeNull();
    expect(gateRedirect('first_shop', '/guide/offsite-ads')).toBeNull();
    expect(gateRedirect('app', '/onboarding')).toBe('/');
    expect(gateRedirect('app', '/settings/backup')).toBeNull();
    expect(gateRedirect('app', '/')).toBeNull();
  });

  it('first-shop S-02 Back: "Keep editing" after Back cleared the flag stays on S-02 (no redirect loop)', () => {
    expect(gateRedirect('onboarding', '/shops/new')).toBeNull();
  });

  it('Android Back on the first-shop S-02 leaves to S-01 like its ‹; elsewhere the navigator handles Back', () => {
    expect(firstShopBackLeaves('first_shop', '/shops/new')).toBe(true);
    expect(firstShopBackLeaves('onboarding', '/shops/new')).toBe(true);
    expect(firstShopBackLeaves('first_shop', '/guide/offsite-ads')).toBe(false); // Guide opened from S-02 → back to S-02
    expect(firstShopBackLeaves('app', '/shops/new')).toBe(false); // "Add shop" later: a normal pushed screen
    expect(firstShopBackLeaves('onboarding', '/onboarding')).toBe(false);
  });
});

describe('B-10 Back from the first-shop S-02', () => {
  beforeEach(() => void takeOnboardingStartPage()); // earlier tests left S-02 too
  it('S-01 opens on page 3 once after leaving S-02, page 1 otherwise', () => {
    const db = makeTestDb();
    expect(takeOnboardingStartPage()).toBe(0);
    chooseSetUpShop(db);
    expect(backToOnboarding(db)).toBe('/onboarding');
    expect(takeOnboardingStartPage()).toBe(2);
    expect(takeOnboardingStartPage()).toBe(0);
  });

  it('S-02 popped to the tabs by the navigator counts as leaving it', () => {
    expect(leftFirstShopByBack('first_shop', '/shops/new', '/')).toBe(true);
    expect(leftFirstShopByBack('first_shop', '/shops/new', '/guide/offsite-ads')).toBe(false); // Guide link on S-02
    expect(leftFirstShopByBack('first_shop', '/guide/offsite-ads', '/shops/new')).toBe(false);
    expect(leftFirstShopByBack('first_shop', '/shops/new', '/onboarding')).toBe(false); // its ‹ already did it
    expect(leftFirstShopByBack('first_shop', null, '/')).toBe(false); // app start: the gate sends to S-02
    expect(leftFirstShopByBack('app', '/shops/new', '/')).toBe(false); // first shop saved
  });
});

describe('B-100 / B-104 S-01 on a small phone and at the largest text', () => {
  it('title and subtitle have a text-size cap', () => {
    // 32 pt display title: at most 48 pt (AX3 made it ~730 pt of wrapped lines on an iPhone SE).
    expect(ONBOARDING_TITLE_MAX_SCALE).toBe(1.5);
    expect(ONBOARDING_BODY_MAX_SCALE).toBe(2);
  });

  it('the decorative illustration goes at very large text and is compact on a short screen', () => {
    const ill = (f: number, h: number) => onboardingLayout(f, h).illustration;
    expect(ill(1, 0)).toBe('full'); // not measured yet
    expect(ill(1, 640)).toBe('full');
    expect(ill(1, 480)).toBe('compact'); // iPhone SE between Skip and the dots
    expect(ill(1.3, 480)).toBe('compact');
    expect(ill(1.65, 800)).toBe('compact'); // iOS AX1
    expect(ill(2, 800)).toBe('compact'); // Android 200 %: the CSV row stays (A13 fix)
    expect(ill(2.35, 800)).toBe('none'); // iOS AX3
    expect(ill(3.1, 300)).toBe('none'); // AX5
  });

  it('B-105 / B-36: page 3 actions scroll with the page from large text (160 %+), on short or narrow screens', () => {
    expect(onboardingLayout(3.1, 300).actionsInScroll).toBe(true);
    expect(onboardingLayout(2.35, 500).actionsInScroll).toBe(true);
    expect(onboardingLayout(2, 360).actionsInScroll).toBe(true); // Android 200 % on an A13 (360 × 800)
    expect(onboardingLayout(1.65, 800).actionsInScroll).toBe(true);
    expect(onboardingLayout(1, 480).actionsInScroll).toBe(false); // default size keeps the mockup layout
    expect(onboardingLayout(1, 700, { width: 390, height: 844 }).actionsInScroll).toBe(false);
    expect(onboardingLayout(1, 400, { width: 320, height: 568 }).actionsInScroll).toBe(true); // short screen
    expect(onboardingLayout(1.3, 600, { width: 320, height: 700 }).actionsInScroll).toBe(true); // 320 dp wide, bigger text
    // What the room between Skip and the dots measures never decides it (it changes when the actions move).
    expect(onboardingLayout(1, 100, { width: 390, height: 844 }).actionsInScroll).toBe(false);
  });
});
