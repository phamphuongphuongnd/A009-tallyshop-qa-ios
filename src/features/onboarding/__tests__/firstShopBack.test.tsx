/**
 * B-10 on a real expo-router stack (expo-router's in-memory routes) with React Native's ANDROID BackHandler: the real
 * react-navigation back handler and ours compete in their true order (last added runs first).
 */
jest.mock('react-native/Libraries/Utilities/BackHandler', () => jest.requireActual('react-native/Libraries/Utilities/BackHandler.android'));
jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb(), expoDb: {}, sqlite: {}, DB_NAME: 'test.db' };
});

/* eslint-disable import/first */
import 'expo-router/build/testing-library/mocks';
import { Stack, usePreventRemove } from 'expo-router';
import { ExpoRoot } from 'expo-router/build/ExpoRoot';
import { getRouteInfoFromState } from 'expo-router/build/global-state/getRouteInfoFromState';
import { navigationRef } from 'expo-router/build/global-state/navigationRef';
import { getMockContext } from 'expo-router/build/testing-library/mock-config';
import { act } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { createRoot } from 'test-renderer';

import { db } from '@/db';
import { getSettings, updateSettings } from '@/db/repos/settings';
import { markTablesChanged } from '@/db/useLive';
import { router, RouterBridge } from '@/services/router';

import { leaveFirstShop, useAppGate, useOnboardingFlow } from '../index';
import { chooseSetUpShop, takeOnboardingStartPage } from '../onboarding';
import { GateRedirect } from '../screens/SystemGates';
/* eslint-enable import/first */

function Gate() {
  return <GateRedirect gate={useAppGate()} />;
}

function RootLayout() {
  return (
    <>
      <RouterBridge />
      <Gate />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}

/** S-01: records the page it opened on (B-10: page 3 after leaving S-02). */
let openedOnPage: number | null = null;
function Onboarding() {
  const flow = useOnboardingFlow();
  openedOnPage ??= flow.page;
  return null;
}

/** Like 2A's FormScreen: the "Discard changes?" guard (usePreventRemove) while the form is dirty. */
let dirty = false;
let discardAsked = 0;
function FirstShop() {
  usePreventRemove(dirty, () => {
    discardAsked++;
  });
  return null;
}

const pathname = () => getRouteInfoFromState(navigationRef.getRootState()).pathname;
const pressBack = () => act(async () => DeviceEventEmitter.emit('hardwareBackPress'));

/** The phone's change listener marks written tables; useLive flushes 16 ms later. Let everything run. */
async function settle() {
  markTablesChanged(['settings', 'shops']);
  for (let i = 0; i < 6; i++) await act(async () => jest.advanceTimersByTime(50));
}

async function start(location: string) {
  process.env.EXPO_ROUTER_IMPORT_MODE = 'sync';
  const context = getMockContext({
    _layout: { default: RootLayout, unstable_settings: { initialRouteName: '(tabs)' } },
    '(tabs)/_layout': { default: () => <Stack screenOptions={{ headerShown: false }} /> },
    '(tabs)/index': () => null,
    'onboarding/index': Onboarding,
    'shops/new': FirstShop,
    'guide/index': () => null,
  });
  const root = createRoot();
  await act(async () => root.render(<ExpoRoot context={context} location={location} />));
  await settle();
  return root;
}

let root: ReturnType<typeof createRoot> | null = null;

beforeEach(() => {
  jest.useFakeTimers();
  updateSettings(db, { onboarded: false });
  takeOnboardingStartPage();
  openedOnPage = null;
  dirty = false;
  discardAsked = 0;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  jest.useRealTimers();
});

/** Fresh install → S-01 → "Set up my shop" → the first-shop S-02. */
async function toFirstShop() {
  root = await start('/');
  expect(pathname()).toBe('/onboarding');
  await act(async () => router.replace(chooseSetUpShop(db)));
  await settle();
  expect(pathname()).toBe('/shops/new');
  openedOnPage = null;
}

describe('B-10 Android Back on the first-shop S-02 (real expo-router stack, Android BackHandler order)', () => {
  it('the FIRST Back goes to S-01 page 3 (was: swallowed — the stale gate sent S-01 back to S-02)', async () => {
    await toFirstShop();
    await pressBack();
    await settle();
    expect(pathname()).toBe('/onboarding');
    expect(getSettings(db).onboarded).toBe(false);
    expect(openedOnPage).toBe(2);
  });

  it('the ‹ button (2A: router.replace(leaveFirstShop())) does the same', async () => {
    await toFirstShop();
    await act(async () => router.replace(leaveFirstShop()));
    await settle();
    expect(pathname()).toBe('/onboarding');
    expect(openedOnPage).toBe(2);
  });

  it('a Guide page opened from S-02: Back returns to S-02', async () => {
    await toFirstShop();
    await act(async () => router.push('/guide'));
    await settle();
    expect(pathname()).toBe('/guide');
    await pressBack();
    await settle();
    expect(pathname()).toBe('/shops/new');
    expect(getSettings(db).onboarded).toBe(true);
  });

  it('dirty form: Back asks "Discard changes?" once and stays (no redirect loop)', async () => {
    dirty = true; // S-02 mounts with a typed name
    await toFirstShop();
    await pressBack();
    await settle();
    expect(pathname()).toBe('/shops/new');
    expect(discardAsked).toBe(1);
  });

  it('opened by a deep link with the tabs underneath: the navigator pops S-02, the gate turns that into S-01', async () => {
    updateSettings(db, { onboarded: true });
    root = await start('/shops/new?first=1');
    expect(pathname()).toBe('/shops/new');
    await pressBack();
    await settle();
    expect(pathname()).toBe('/onboarding');
    expect(openedOnPage).toBe(2);
  });
});
