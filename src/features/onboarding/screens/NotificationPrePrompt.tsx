import { db } from '@/db/client';
import { getSettings } from '@/db/repos/settings';
import { useLive } from '@/db/useLive';
import { t } from '@/i18n';
import { useNotificationPrePrompt } from '@/notifications/startup';
import { weeklyAdsSubtitle } from '@/notifications/text';
import { ConfirmDialog } from '@/ui';

/**
 * The one notification pre-prompt (coordinator decision): after the first shop is saved or sample shops are chosen,
 * "Get a weekly reminder to add your Etsy Ads spend?" [Not now] [Allow]. Only Allow opens the system dialog. Mounted once
 * by the root layout, over the app (never over onboarding or the lock — the root decides).
 */
export function NotificationPrePrompt({ enabled }: { enabled: boolean }) {
  'use no memo';
  const prompt = useNotificationPrePrompt();
  // Only the reminder settings: `@/features/settings` (S-22 actions, expo-application, backup files) stays off the
  // startup path (cold start).
  const reminders = useLive(() => getSettings(db).reminders, [], ['settings']);
  return (
    <ConfirmDialog
      visible={enabled && prompt.visible}
      title={t('system:prePrompt.title')}
      body={t('system:prePrompt.body', { when: weeklyAdsSubtitle(reminders) })}
      cancelLabel={t('system:prePrompt.notNow')}
      confirmLabel={t('system:prePrompt.allow')}
      destructive={false}
      onCancel={prompt.later}
      onConfirm={() => void prompt.allow()}
    />
  );
}
