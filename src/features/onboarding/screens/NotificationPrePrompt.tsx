import { t } from '@/i18n';
import { useNotificationPrePrompt, weeklyAdsSubtitle } from '@/notifications';
import { ConfirmDialog } from '@/ui';

import { useSettings } from '@/features/settings';

/**
 * The one notification pre-prompt (coordinator decision): after the first shop is saved or sample shops are chosen,
 * "Get a weekly reminder to add your Etsy Ads spend?" [Not now] [Allow]. Only Allow opens the system dialog. Mounted once
 * by the root layout, over the app (never over onboarding or the lock — the root decides).
 */
export function NotificationPrePrompt({ enabled }: { enabled: boolean }) {
  const prompt = useNotificationPrePrompt();
  const s = useSettings();
  return (
    <ConfirmDialog
      visible={enabled && prompt.visible}
      title={t('system:prePrompt.title')}
      body={t('system:prePrompt.body', { when: weeklyAdsSubtitle(s.reminders) })}
      cancelLabel={t('system:prePrompt.notNow')}
      confirmLabel={t('system:prePrompt.allow')}
      destructive={false}
      onCancel={prompt.later}
      onConfirm={() => void prompt.allow()}
    />
  );
}
