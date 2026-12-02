/**
 * S-01 Onboarding (F-01): 3 pages, "Skip" on pages 1–2 jumps to page 3; page 3 "Set up my shop" (→ S-02 full screen,
 * first shop) or "Explore with sample shops" (§8 via `loadSampleShops`, → S-04). Both mark onboarding as seen.
 * The root layout decides what shows with `appGate` (onboarding → first shop → the app).
 */
import type { Href } from 'expo-router';

import { getSettings, updateSettings, type AppSettings } from '@/db/repos/settings';
import { listShops } from '@/db/repos/shops';
import type { AppDb } from '@/db/types';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { loadSampleShops } from '@/sample';

export const ONBOARDING_PAGES = 3;
export type OnboardingPage = 0 | 1 | 2;
const LAST: OnboardingPage = 2;

export type OnboardingAction =
  | { type: 'next' }
  | { type: 'back' }
  /** Page 1–2 "Skip" → page 3. */
  | { type: 'skip' }
  /** Swipe / dot tap. */
  | { type: 'go'; page: number };

const clamp = (n: number): OnboardingPage => Math.max(0, Math.min(LAST, Math.trunc(n))) as OnboardingPage;

export function onboardingReducer(page: OnboardingPage, a: OnboardingAction): OnboardingPage {
  switch (a.type) {
    case 'next':
      return clamp(page + 1);
    case 'back':
      return clamp(page - 1);
    case 'skip':
      return LAST;
    case 'go':
      return Number.isFinite(a.page) ? clamp(a.page) : page;
  }
}

const PAGE_KEYS = ['p1', 'p2', 'p3'] as const;

/** Title + subtitle of a page (product.md S-01 / mockup). */
export function onboardingPageText(page: OnboardingPage): { title: string; subtitle: string } {
  const k = PAGE_KEYS[page];
  return { title: t(`system:s01.${k}.title`), subtitle: t(`system:s01.${k}.subtitle`) };
}

/** "Skip" + "Next" on pages 1–2; "Set up my shop" / "Explore with sample shops" + "Not affiliated…" on page 3. */
export const isLastPage = (page: OnboardingPage) => page === LAST;

/** What the root layout shows: S-01, the first-shop S-02 (full screen), or the app. */
export type AppGate = 'onboarding' | 'first_shop' | 'app';

/**
 * Any shop (archived or sample too) → the app. No shop: S-01 until it was seen, then the first-shop editor
 * (e.g. "Set up my shop" left before saving, or the sample shops removed with no shop of the seller's own).
 * "Delete all data" clears the flag → S-01 again.
 */
export function appGate(s: Pick<AppSettings, 'onboarded'>, shopCount: number): AppGate {
  if (shopCount > 0) return 'app';
  return s.onboarded ? 'first_shop' : 'onboarding';
}

export function currentAppGate(db: AppDb): AppGate {
  return appGate(getSettings(db), listShops(db, { includeArchived: true }).length);
}

/** "Set up my shop": seen; next is the full-screen shop editor (2A saves the shop; the gate then shows the app). */
export function chooseSetUpShop(db: AppDb): Href {
  updateSettings(db, { onboarded: true });
  return routes.shopNew({ first: true });
}

/**
 * "Explore with sample shops": loads §8 (one transaction; already loaded → the same shops), shows the first sample
 * shop (Willow & Wick) and lands on S-04 Overview.
 */
export function chooseSampleShops(db: AppDb): { shopIds: number[]; next: Href } {
  const shopIds = loadSampleShops(db);
  updateSettings(db, { onboarded: true, currentShop: shopIds[0] ?? 'all' });
  return { shopIds, next: routes.overview() };
}

/** S-02 first-shop "Back" (2A): onboarding again, page 3. */
export function backToOnboarding(db: AppDb): Href {
  updateSettings(db, { onboarded: false });
  return routes.onboarding();
}

const FIRST_SHOP_PATH = '/shops/new';

/**
 * Android hardware Back on the first-shop S-02 (no shop yet): S-01 page 3, as its ‹ — the gate replaced S-01, so the
 * stack has nothing to go back to and the app would close (A13 test of efa46ae).
 */
export function firstShopBackLeaves(gate: AppGate, pathname: string): boolean {
  return gate !== 'app' && pathname === FIRST_SHOP_PATH;
}

/** Paths open in every gate state (S-02 links to Offsite Ads in the Guide; the Guide links to Legal). */
const ALWAYS_OPEN = [/^\/guide(\/|$)/, /^\/settings\/legal$/];

/**
 * Where the root layout sends the router for the current gate (null = stay): S-01 until seen, the full-screen first-shop
 * editor until a shop exists, and never back to S-01 once there is a shop. Kept outside the route list (the coordinator
 * owns it) — a redirect instead of Stack.Protected.
 */
export function gateRedirect(gate: AppGate, pathname: string): Href | null {
  if (ALWAYS_OPEN.some((r) => r.test(pathname))) return null;
  // S-02 stays while "Discard changes?" is up after its Back cleared `onboarded` ("Keep editing" must not loop).
  if (gate === 'onboarding') return pathname === '/onboarding' || pathname === FIRST_SHOP_PATH ? null : routes.onboarding();
  if (gate === 'first_shop') return pathname === FIRST_SHOP_PATH ? null : routes.shopNew({ first: true });
  return pathname === '/onboarding' ? routes.overview() : null;
}
