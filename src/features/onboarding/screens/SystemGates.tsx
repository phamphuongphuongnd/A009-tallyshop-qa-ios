import { usePathname, useRootNavigationState } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { prewarmBackupCrypto } from '@/backup/prewarm';
import { registerBackupTask } from '@/backup/backgroundTask';
import { db } from '@/db/client';
import { ensureMigrated } from '@/db/migrate';
import { LockGate } from '@/features/settings/screens/LockGate';
import { excludeAppFilesFromIcloud } from '@/files/icloud';
import { useLocked } from '@/lock';
import { useNotificationSetup } from '@/notifications/startup';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Content, ErrorCard } from '@/ui';

import { currentAppGate, firstShopBackLeaves, gateRedirect, leftFirstShopByBack } from '../onboarding';
import { leaveFirstShop, useAppGate } from '../index';
import { NotificationPrePrompt } from './NotificationPrePrompt';

/**
 * 2E root plug-ins for app/_layout.tsx, around the stack:
 * 1. database migrations finish before any screen reads SQLite (error card + Try again instead of a crash);
 * 2. iOS: listings/ + SQLite/ leave iCloud backup; the weekly backup task is registered (+ run-on-return fallback);
 * 3. reminders planned, notification taps routed; 4. onboarding / first-shop redirect; 5. App lock + app-switcher cover;
 * 6. the one notification pre-prompt card once the seller has a shop.
 */
export function SystemGates({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { colors } = useTheme();

  useEffect(() => {
    let alive = true;
    let prewarmTimer: ReturnType<typeof setTimeout> | null = null;
    ensureMigrated().then(
      () => {
        if (!alive) return;
        excludeAppFilesFromIcloud();
        void registerBackupTask();
        setReady(true);
        // Backup crypto self-checks while idle, not on the first "Open backup" (B-17).
        prewarmTimer = setTimeout(prewarmBackupCrypto, 3000);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
      if (prewarmTimer) clearTimeout(prewarmTimer);
    };
  }, [attempt]);

  if (failed) {
    return (
      <SafeAreaView style={[styles.flex, styles.center, { backgroundColor: colors.bg }]}>
        <Content>
          <ErrorCard
            onRetry={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          />
        </Content>
      </SafeAreaView>
    );
  }
  if (!ready) return <View style={[styles.flex, { backgroundColor: colors.bg }]} />;
  return <ReadyGates>{children}</ReadyGates>;
}

function ReadyGates({ children }: { children: ReactNode }) {
  useNotificationSetup();
  const gate = useAppGate();
  const locked = useLocked();
  return (
    <LockGate>
      {children}
      <GateRedirect gate={gate} />
      <NotificationPrePrompt enabled={gate === 'app' && !locked} />
    </LockGate>
  );
}

/**
 * Sends the router to S-01 / the first-shop editor / the app once the navigator is mounted. Android Back on the
 * first-shop S-02 goes to S-01 page 3 like its ‹ (B-10), whoever gets the press: our BackHandler when nothing is under
 * S-02, or the navigator popping it to the tabs (`leftFirstShopByBack`). An open dialog / sheet is a Modal and takes
 * Back first.
 */
export function GateRedirect({ gate }: { gate: ReturnType<typeof useAppGate> }) {
  const pathname = usePathname();
  const nav = useRootNavigationState();
  const mounted = !!nav?.key;
  const prevPath = useRef<string | null>(null);
  useEffect(() => {
    const from = prevPath.current;
    prevPath.current = pathname;
    if (!mounted) return;
    // The gate read NOW, not `gate` (useLive refreshes ~16 ms after a write): Back on S-02 writes onboarded=false and
    // replaces to /onboarding at once; deciding on the stale 'first_shop' sent S-01 straight back to S-02 and the
    // first Back looked swallowed (B-10, reproduced in __tests__/firstShopBack.test.tsx). Saving the first shop also
    // leaves /shops/new → 'app' here, not a Back.
    const now = currentAppGate(db);
    if (leftFirstShopByBack(now, from, pathname)) {
      router.replace(leaveFirstShop());
      return;
    }
    const to = gateRedirect(now, pathname);
    if (to) router.replace(to);
  }, [gate, pathname, mounted]);
  useEffect(() => {
    if (!mounted || !firstShopBackLeaves(currentAppGate(db), pathname)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace(leaveFirstShop());
      return true;
    });
    return () => sub.remove();
  }, [gate, pathname, mounted]);
  return null;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { justifyContent: 'center' },
});
