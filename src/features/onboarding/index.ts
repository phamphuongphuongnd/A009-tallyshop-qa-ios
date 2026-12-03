/**
 * S-01 for the screen and the root layout. Jest imports ./onboarding directly.
 * Root layout plug-in (app/_layout.tsx, coordinator — TODO(merge 2E)): `useAppGate()` → 'onboarding' shows S-01,
 * 'first_shop' the full-screen S-02 (`routes.shopNew({ first: true })`), 'app' the tabs.
 */
import { useReducer, useState } from 'react';

import { db } from '@/db/client';
import { useLive } from '@/db/useLive';
import { refreshReminders } from '@/notifications/startup';

import {
  backToOnboarding,
  chooseSampleShops,
  chooseSetUpShop,
  currentAppGate,
  isLastPage,
  onboardingPageText,
  onboardingReducer,
  takeOnboardingStartPage,
  type AppGate,
} from './onboarding';

export {
  ONBOARDING_BODY_MAX_SCALE,
  ONBOARDING_PAGES,
  ONBOARDING_TITLE_MAX_SCALE,
  appGate,
  onboardingLayout,
  onboardingPageText,
  onboardingReducer,
  type AppGate,
  type OnboardingPage,
} from './onboarding';

/** Root layout gate (re-reads when shops or settings change: first shop saved, Delete all data, sample removed). */
export function useAppGate(): AppGate {
  'use no memo';
  return useLive(() => currentAppGate(db), [], ['settings', 'shops']);
}

/** S-01 screen state. `finish*` return where to go (`router.replace(next)`), null while busy. */
export function useOnboardingFlow() {
  const [page, dispatch] = useReducer(onboardingReducer, null, takeOnboardingStartPage);
  const [busy, setBusy] = useState(false);
  return {
    page,
    dispatch,
    text: onboardingPageText(page),
    last: isLastPage(page),
    busy,
    /** "Set up my shop". */
    setUpShop: () => chooseSetUpShop(db),
    /** "Explore with sample shops". */
    exploreSamples() {
      if (busy) return null;
      setBusy(true);
      try {
        return chooseSampleShops(db).next;
      } finally {
        setBusy(false);
        void refreshReminders();
      }
    },
  };
}

/** S-02 first-shop "Back" (2A). */
export const leaveFirstShop = () => backToOnboarding(db);
