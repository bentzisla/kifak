import { Platform } from 'react-native';

import { createSerialQueue, parseTime } from './reminderLogic';

export { parseTime };

/**
 * One local DAILY reminder at a user-chosen time (ADR 0002). No push server. No-op on web.
 * expo-notifications is imported lazily so web bundles never touch it.
 */
const CHANNEL_ID = 'daily-reminder';
/** The reminder's own identifier: it is replaced and cancelled by this id, never together with other notifications. */
const REMINDER_ID = 'daily-reminder';
const TITLE = 'זמן לערבית 🌙';
const BODY = 'כמה דקות היום שומרות על הרצף';

/** Schedule and cancel calls run one at a time, in call order (two quick changes must not leave two reminders). */
const serial = createSerialQueue();

type Notifications = typeof import('expo-notifications');

/** Cancel this app's reminder: the one with our id, plus one scheduled by an older version (random id, our title). */
async function cancelOwn(Notifications: Notifications): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
  const all = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of all) if (n.content.title === TITLE) await Notifications.cancelScheduledNotificationAsync(n.identifier);
}

async function scheduleNow(time: string, opts: { requestPermission?: boolean }): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const Notifications = await import('expo-notifications');

  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && (opts.requestPermission ?? true) && perm.canAskAgain) {
    perm = await Notifications.requestPermissionsAsync();
  }
  if (!perm.granted) return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'תזכורת יומית',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await cancelOwn(Notifications);
  const { hour, minute } = parseTime(time);
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: { title: TITLE, body: BODY },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL_ID },
  });
  return true;
}

/**
 * Replaces the scheduled reminder with a daily one at `time` ('HH:MM').
 * Returns false when notifications are not permitted (or on web). `requestPermission` (default true) asks the user.
 */
export function scheduleDailyReminder(time: string, opts: { requestPermission?: boolean } = {}): Promise<boolean> {
  return serial(() => scheduleNow(time, opts));
}

export function cancelReminder(): Promise<void> {
  return serial(async () => {
    if (Platform.OS === 'web') return;
    await cancelOwn(await import('expo-notifications'));
  });
}
