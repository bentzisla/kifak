import { Platform } from 'react-native';

import { createSerialQueue, parseTime, planReminders, REMINDER_ID_PREFIX } from './reminderLogic';

export { parseTime };

/**
 * A local reminder at a user-chosen time on each of the next days (ADR 0002). No push server. No-op on web.
 * One one-shot notification per day rather than a repeating DAILY trigger, so today's can be left out once the learner
 * has studied: the app re-plans on start and after each session (`planReminders`). Each has the fixed id
 * `daily-reminder-YYYY-MM-DD`, so it is replaced and cancelled by id, never together with other notifications.
 * expo-notifications is imported lazily so web bundles never touch it.
 */
const CHANNEL_ID = 'daily-reminder';
const TITLE = 'זמן לערבית 🌙';
const BODY = 'כמה דקות היום שומרות על הרצף';

/** Schedule and cancel calls run one at a time, in call order (two quick changes must not leave two reminders). */
const serial = createSerialQueue();

type Notifications = typeof import('expo-notifications');

/**
 * Cancel this app's reminders: the per-day ones, the repeating `daily-reminder` of the previous version, and one
 * scheduled by an even older version (random id, our title).
 */
async function cancelOwn(Notifications: Notifications): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of all) {
    if (n.identifier.startsWith(REMINDER_ID_PREFIX) || n.content.title === TITLE) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  }
}

async function scheduleNow(time: string, opts: { requestPermission?: boolean; studiedToday?: boolean }): Promise<boolean> {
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
  for (const { id, at } of planReminders({ now: new Date(), time, studiedToday: opts.studiedToday ?? false })) {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title: TITLE, body: BODY },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
    });
  }
  return true;
}

/**
 * Replaces the scheduled reminders with one at `time` ('HH:MM') on each of the next days; `studiedToday` leaves today's out.
 * Returns false when notifications are not permitted (or on web). `requestPermission` (default true) asks the user.
 */
export function scheduleDailyReminder(
  time: string,
  opts: { requestPermission?: boolean; studiedToday?: boolean } = {},
): Promise<boolean> {
  return serial(() => scheduleNow(time, opts));
}

export function cancelReminder(): Promise<void> {
  return serial(async () => {
    if (Platform.OS === 'web') return;
    await cancelOwn(await import('expo-notifications'));
  });
}
