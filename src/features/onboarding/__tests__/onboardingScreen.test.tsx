/**
 * S-01 rendered at the largest text on an iPhone SE (375 × 667, fontScale 3.1 — B-104 / B-105) and at default size.
 */
import { byText, cleanup, press, render, text } from '@/features/shops/testing/screenHarness';

const mockDims = { width: 375, height: 667, fontScale: 1, scale: 2 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockDims }));

/* eslint-disable import/first */
import type { Root, TestInstance } from 'test-renderer';

import { t } from '@/i18n';

import { ONBOARDING_BODY_MAX_SCALE, ONBOARDING_TITLE_MAX_SCALE, onboardingPageText } from '../index';
import OnboardingScreen from '../screens/OnboardingScreen';
/* eslint-enable import/first */

const own = (n: TestInstance | string): string => (typeof n === 'string' ? n : n.children.map(own).join(' '));

/** Texts inside the horizontal pager (the scrolling pages) vs. everything on screen. */
function split(root: Root): { inPages: string; all: string } {
  const pagers = root.container.queryAll((n) => n.props.horizontal === true && typeof n.type === 'string');
  expect(pagers.length).toBeGreaterThan(0);
  return { inPages: own(pagers[0]), all: text(root) };
}

/** Host text node with exactly this text. */
function textNode(root: Root, s: string): TestInstance {
  const hits = root.container.queryAll((n) => typeof n.type === 'string' && n.children.length > 0 && own(n) === s, { matchDeepestOnly: true });
  expect(hits.length).toBeGreaterThan(0);
  return hits[0];
}

const count = (hay: string, needle: string) => hay.split(needle).length - 1;

const P3 = onboardingPageText(2);

afterEach(() => cleanup());

describe('S-01 page 3', () => {
  it('B-105 AX3, 375×667: title, text, buttons and "Not affiliated" all in the page scroll; only the dots fixed', () => {
    mockDims.fontScale = 3.1;
    const root = render(<OnboardingScreen />);
    press(byText(root, t('system:s01.skip')));
    const { inPages, all } = split(root);
    for (const s of [P3.title, P3.subtitle, t('system:s01.setUp'), t('system:s01.explore'), t('common:notAffiliated')]) expect(inPages).toContain(s);
    // Not also in a fixed block outside the pages.
    expect(count(all, t('system:s01.setUp'))).toBe(1);
    expect(count(all, t('common:notAffiliated'))).toBe(1);
    // Title / text keep a size cap; the illustration (decorative) is gone.
    expect(textNode(root, P3.title).props.maxFontSizeMultiplier).toBe(ONBOARDING_TITLE_MAX_SCALE);
    expect(textNode(root, P3.subtitle).props.maxFontSizeMultiplier).toBe(ONBOARDING_BODY_MAX_SCALE);
    expect(all).not.toContain('EtsySoldOrderItems2026-11.csv');
  });

  it('default text: the mockup layout — buttons and "Not affiliated" fixed under the dots', () => {
    mockDims.fontScale = 1;
    const root = render(<OnboardingScreen />);
    press(byText(root, t('system:s01.skip')));
    const { inPages, all } = split(root);
    expect(inPages).toContain(P3.title);
    expect(inPages).not.toContain(t('system:s01.setUp'));
    expect(inPages).not.toContain(t('common:notAffiliated'));
    expect(all).toContain(t('system:s01.setUp'));
    expect(all).toContain(t('common:notAffiliated'));
  });
});
