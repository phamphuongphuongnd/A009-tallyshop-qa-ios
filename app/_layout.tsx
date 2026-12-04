import '@/i18n';

import { useFonts, type FontSource } from 'expo-font';
import { Stack } from 'expo-router';
import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from 'expo-router/react-navigation';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useLayoutEffect, type ReactNode } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SystemGates } from '@/features/onboarding/screens/SystemGates';
import { RouterBridge } from '@/services/router';
import { prefetchStartupModel } from '@/state/prefetch';
import { ensureMigrated } from '@/db/migrate';
import { hideSplash, SPLASH_FALLBACK_MS } from '@/services/splash';
import { logStartupSummary, markStartup, STARTUP_TRACE } from '@/services/startupTrace';
import { useTheme } from '@/theme';
import { AppThemeProvider } from '@/theme/preference';
import { SnackbarHost, sheetRouteOptions } from '@/ui';
import { IS_ANDROID } from '@/ui/platform';

SplashScreen.preventAutoHideAsync();

// Android has Inter linked into the APK at build time (expo-font plugin in app.json) → nothing to load there.
// Startup: one module per weight, never the package index (it registers all 18 Inter files as bundle assets, ~6 MB),
// and the iOS branch is folded away from the Android bundle.
const RUNTIME_FONTS: Record<string, FontSource> =
  Platform.OS === 'android'
    ? {}
    : {
        Inter_400Regular: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
        Inter_500Medium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
        Inter_600SemiBold: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'),
        Inter_700Bold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
      };

/** Sheets (product.md §5): S-03, S-05, S-09, S-18, S-19a. S-02 edit and S-13 refund open full screen (long forms + keyboard, B-48). */
// B-107 / B-108: fit-to-content sheets; full height from 130 % text (src/ui/sheetOptions.ts) — see RootStack.

/** Deep links (tallyshop://listings/1, the weekly reminder → /ads/new) keep the tabs underneath for Back. */
export const unstable_settings = { initialRouteName: '(tabs)' };

/**
 * Root stack: the 5 tabs at the bottom, every other screen pushed above them (no tab bar), see docs/ROUTES.md.
 * Plug-in points for later sessions (merged by the coordinator, keep this file small):
 * - 1C: database migration gate (+ required-tables check, fact metro-cache-shared-migrations).
 * - 1D (done): AppThemeProvider (tokens.json, stored System/Light/Dark, status + navigation bar via
 *   modules/system-bars), navigation theme from the tokens, SnackbarHost.
 * - 2C: selected shop + period state provider (src/state/shopAndPeriod*).
 * - 2E (done): SystemGates — migrations, onboarding / first-shop redirect (no Stack.Protected: route list untouched), App lock
 *   overlay + app-switcher cover, reminders + notification tap → route, notification pre-prompt. Appearance → 1D preference.
 */
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(RUNTIME_FONTS);
  const fontsReady = IS_ANDROID || fontsLoaded || !!fontError;
  if (fontsReady) markStartup('layout');

  // TEMPORARY (B-20) startup trace. Layout effects run before any passive effect; this component's passive effect runs
  // after SystemGates' (children first), i.e. after it opened the database and ran the migrations synchronously.
  useLayoutEffect(() => {
    if (fontsReady) markStartup('commit');
  }, [fontsReady]);
  useEffect(() => {
    if (!fontsReady || !STARTUP_TRACE) return;
    markStartup('dbSync');
    ensureMigrated().then(
      () => markStartup('dbReady'),
      () => markStartup('dbFailed'),
    );
  }, [fontsReady]);

  // Splash hides on the first real frame (RootStack onLayout below); this timer is only the safety net.
  useEffect(() => {
    if (!fontsReady) return;
    const id = setTimeout(hideSplash, SPLASH_FALLBACK_MS);
    return () => clearTimeout(id);
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppThemeProvider>
          <NavigationTheme>
            {/* A006 B-23: keeps `router` from @/services/router bound to the live tree after a config change. */}
            <RouterBridge />
            {/* 2E: DB migrations, onboarding / first-shop redirect, App lock + app-switcher cover, reminders, pre-prompt. */}
            <SystemGates>
              <RootStack />
            </SystemGates>
            <SnackbarHost />
          </NavigationTheme>
        </AppThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** react-navigation colours from the app theme (screen background, cards, text, lines, primary). */
function NavigationTheme({ children }: { children: ReactNode }) {
  const { dark, colors } = useTheme();
  const base = dark ? DarkTheme : DefaultTheme;
  const value = {
    ...base,
    colors: { ...base.colors, background: colors.bg, card: colors.surface, text: colors.ink, border: colors.border, primary: colors.primary },
  };
  return <NavThemeProvider value={value}>{children}</NavThemeProvider>;
}

/** onLayout of the stack: only a trace mark (B-35: the event can queue behind the first heavy JS task). */
function onStackLayout() {
  markStartup('layoutEvent');
  logStartupSummary();
}

/**
 * Mounted by SystemGates once the database is ready; its first commit = the first real frame (header + skeleton /
 * onboarding / lock) → splash hides. B-35: in a layout effect — same JS task as the commit — not in onLayout, which
 * reaches JS as a later event and waited behind Overview's model build (rAF + timeout) on the emulator.
 */
function RootStack() {
  const { colors } = useTheme();
  const SHEET = sheetRouteOptions(useWindowDimensions().fontScale);
  useLayoutEffect(() => {
    hideSplash();
    markStartup('frame');
    // B-20 (5C): model + period view now, in the JS time the first frame's native mount leaves idle (not after a rAF).
    const id = setTimeout(prefetchStartupModel, 0);
    return () => clearTimeout(id);
  }, []);
  return (
    <View style={{ flex: 1 }} onLayout={onStackLayout}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="onboarding/index" options={{ gestureEnabled: false }} />
            <Stack.Screen name="shops/[id]/edit" />
            <Stack.Screen name="shops/switch" options={SHEET} />
            <Stack.Screen name="period" options={SHEET} />
            <Stack.Screen name="listings/[id]/costs" options={SHEET} />
            <Stack.Screen name="orders/[id]/refund" options={{ presentation: 'modal' }} />
            <Stack.Screen name="payouts/deposits/new" options={SHEET} />
            <Stack.Screen name="payouts/deposits/[id]" options={SHEET} />
            <Stack.Screen name="settings/overheads/new" options={SHEET} />
            <Stack.Screen name="settings/overheads/[id]" options={SHEET} />
            <Stack.Screen name="dev/gallery" />
            {/* TEMPORARY (B-20): profiler deep link, invisible and goes straight back (docs/PROFILING.md). */}
            <Stack.Screen name="dev/profile" options={{ presentation: 'transparentModal', animation: 'none' }} />
            <Stack.Screen name="+not-found" />
          </Stack>
    </View>
  );
}
