/**
 * Local notifications (product.md §7) behind a small adapter: the phone's is ./native.ts (expo-notifications), Jest
 * uses `makeFakeNotifications()`. Only local notifications — no push token, no network.
 */
export type PermissionState = 'granted' | 'denied' | 'undetermined';

/** Android channel (created at start by `setupNativeNotifications`). */
export const CHANNELS = { reminders: 'reminders' } as const;
export type ChannelId = (typeof CHANNELS)[keyof typeof CHANNELS];

/**
 * When it shows: once at a time, or every week on a weekday (0 = Sunday … 6 = Saturday, phone's local time) — the
 * weekly one keeps firing even if the app is never opened.
 */
export type NotificationTrigger = { kind: 'date'; at: Date } | { kind: 'weekly'; weekday: number; hour: number; minute: number };

export interface LocalNotification {
  /** Stable id: scheduling again with the same id replaces the old one. */
  id: string;
  title: string;
  body: string;
  trigger: NotificationTrigger;
  channel: ChannelId;
  /** In-app path opened on tap (a `routes.*` value). */
  url: string;
}

export interface NotificationAdapter {
  permission(): Promise<PermissionState>;
  /** Asks the system (shows the prompt once; later calls just return the state). */
  requestPermission(): Promise<PermissionState>;
  schedule(n: LocalNotification): Promise<void>;
  cancel(id: string): Promise<void>;
  /** Ids of every scheduled notification. */
  scheduledIds(): Promise<string[]>;
  /** Cancels every scheduled notification and clears the shown ones. */
  cancelAll(): Promise<void>;
}

/** In-memory adapter for tests. */
export function makeFakeNotifications(initial: PermissionState = 'granted') {
  let state = initial;
  const scheduled = new Map<string, LocalNotification>();
  let asked = 0;
  const adapter: NotificationAdapter = {
    async permission() {
      return state;
    },
    async requestPermission() {
      asked++;
      if (state === 'undetermined') state = 'granted';
      return state;
    },
    async schedule(n) {
      scheduled.set(n.id, n);
    },
    async cancel(id) {
      scheduled.delete(id);
    },
    async scheduledIds() {
      return [...scheduled.keys()];
    },
    async cancelAll() {
      scheduled.clear();
    },
  };
  return {
    adapter,
    scheduled,
    asked: () => asked,
    setPermission: (s: PermissionState) => {
      state = s;
    },
    /** Next answer of the system prompt (default: allow). */
    denyNextRequest: () => {
      adapter.requestPermission = async () => {
        asked++;
        state = 'denied';
        return state;
      };
    },
  };
}
