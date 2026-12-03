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

/**
 * S-01 page layout for the text size and the room between "Skip" and the dots (B-100 iPhone SE, B-104 AX3):
 * the title is capped at 1.5× (a 32 pt display title at AX3 was ~730 pt tall), the subtitle at 2×; the illustration
 * is decorative (its numbers are in the text) so it goes above 2× text (iOS AX3+), and is compact at large text or on a
 * short screen.
 */
export const ONBOARDING_TITLE_MAX_SCALE = 1.5;
export const ONBOARDING_BODY_MAX_SCALE = 2;

export interface OnboardingLayout {
  illustration: 'full' | 'compact' | 'none';
  /**
   * Page 3's "Set up my shop" / "Explore with sample shops" / "Not affiliated" scroll with the page, under the title and
   * text, instead of a fixed bottom block (B-105: at AX3 on an iPhone SE that block filled the screen and pushed the
   * title and text out, even out of the accessibility tree). Only the dots stay fixed.
   */
  actionsInScroll: boolean;
}

/** Text at or above this scale (Android 160 %+, iOS AX1+) is "large": page 3's actions scroll with the page. */
export const ONBOARDING_LARGE_TEXT = 1.6;

/**
 * `viewport` = the window (dp): a short screen (< 640 tall, e.g. 320 × 568) also scrolls the actions with the page,
 * since their fixed block would take most of it. The room measured between Skip and the dots (`pageHeight`) only picks
 * the compact illustration — it must not decide where the actions live, because it changes when they move.
 */
export function onboardingLayout(fontScale: number, pageHeight: number, viewport?: { width: number; height: number }): OnboardingLayout {
  // iOS AX3 ≈ 2.35× and up: no room. Android's largest (200 %) keeps it, compact (the CSV row must stay readable).
  if (fontScale > 2.05) return { illustration: 'none', actionsInScroll: true };
  // B-36: at 200 % on an A13 the fixed block (Set up / Explore / Not affiliated, all wrapped) left the pages ~360 dp and
  // the last lines of the text ended up under the dots — from large text on the actions scroll with the page too.
  const actionsInScroll = fontScale >= ONBOARDING_LARGE_TEXT || (!!viewport && viewport.height > 0 && viewport.height < 640) || (!!viewport && viewport.width > 0 && viewport.width < 340 && fontScale > 1.15);
  if (fontScale >= ONBOARDING_LARGE_TEXT || (pageHeight > 0 && pageHeight < 520)) return { illustration: 'compact', actionsInScroll };
  return { illustration: 'full', actionsInScroll };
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

let resumeAtLastPage = false;

/** S-02 first-shop "Back" (2A's ‹, Android Back): onboarding again, page 3 (B-10). */
export function backToOnboarding(db: AppDb): Href {
  updateSettings(db, { onboarded: false });
  resumeAtLastPage = true;
  return routes.onboarding();
}

/** Page S-01 opens on: page 3 once after leaving the first-shop S-02, else page 1. */
export function takeOnboardingStartPage(): OnboardingPage {
  const page = resumeAtLastPage ? LAST : 0;
  resumeAtLastPage = false;
  return page;
}

const FIRST_SHOP_PATH = '/shops/new';

/**
 * Android hardware Back on the first-shop S-02 (no shop yet): S-01 page 3, as its ‹ — the gate replaced S-01, so the
 * stack has nothing to go back to and the app would close (A13 test of efa46ae).
 */
export function firstShopBackLeaves(gate: AppGate, pathname: string): boolean {
  return gate !== 'app' && pathname === FIRST_SHOP_PATH;
}

/**
 * Back on the first-shop S-02 popped it to the tabs left underneath (`initialRouteName: '(tabs)'`) — the navigator took
 * the Back press before our handler, and the gate would push S-02 straight back ("Back ignored", B-10). Treat that
 * move as leaving S-02: S-01 page 3. Guide pages opened from S-02 are not leaving it.
 */
export function leftFirstShopByBack(gate: AppGate, from: string | null, to: string): boolean {
  return gate === 'first_shop' && from === FIRST_SHOP_PATH && to !== FIRST_SHOP_PATH && to !== '/onboarding' && !ALWAYS_OPEN.some((r) => r.test(to));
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
