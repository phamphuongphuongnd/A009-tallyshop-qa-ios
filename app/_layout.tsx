import '@/i18n';

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from 'expo-router/react-navigation';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SystemGates } from '@/features/onboarding/screens/SystemGates';
import { RouterBridge } from '@/services/router';
import { useTheme } from '@/theme';
import { AppThemeProvider } from '@/theme/preference';
import { SnackbarHost } from '@/ui';

SplashScreen.preventAutoHideAsync();

// Android has Inter linked into the APK at build time (expo-font plugin in app.json) → nothing to load there.
const RUNTIME_FONTS =
  Platform.OS === 'android' ? {} : { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold };

/** Sheets (product.md §5): S-03, S-05, S-09, S-18, S-19a. S-02 edit and S-13 refund open full screen (long forms + keyboard, B-48). */
const SHEET = { presentation: 'formSheet', sheetAllowedDetents: 'fitToContents' } as const;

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
  const fontsReady = Platform.OS === 'android' || fontsLoaded || !!fontError;

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync();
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

function RootStack() {
  const { colors } = useTheme();
  return (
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
            <Stack.Screen name="+not-found" />
          </Stack>
  );
}
