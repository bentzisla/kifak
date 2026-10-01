import { Platform } from 'react-native';

/**
 * One local DAILY reminder at a user-chosen time (ADR 0002). No push server. No-op on web.
 * expo-notifications is imported lazily so web bundles never touch it.
 */
const CHANNEL_ID = 'daily-reminder';
const TITLE = 'זמן לערבית 🌙';
const BODY = 'כמה דקות היום שומרות על הרצף';

export function parseTime(time: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  const hour = m ? Math.min(23, Number(m[1])) : 20;
  const minute = m ? Math.min(59, Number(m[2])) : 0;
  return { hour, minute };
}

/**
 * Replaces any scheduled reminder with a daily one at `time` ('HH:MM').
 * Returns false when notifications are not permitted (or on web). `requestPermission` (default true) asks the user.
 */
export async function scheduleDailyReminder(
  time: string,
  opts: { requestPermission?: boolean } = {},
): Promise<boolean> {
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
  await Notifications.cancelAllScheduledNotificationsAsync();
  const { hour, minute } = parseTime(time);
  await Notifications.scheduleNotificationAsync({
    content: { title: TITLE, body: BODY },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL_ID },
  });
  return true;
}

export async function cancelReminder(): Promise<void> {
  if (Platform.OS === 'web') return;
  const Notifications = await import('expo-notifications');
  await Notifications.cancelAllScheduledNotificationsAsync();
}
