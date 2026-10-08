import * as Haptics from 'expo-haptics';

/** All haptics are best-effort: unsupported platforms (web) or disabled hardware must never break the lesson. */
const safe = (fn: () => Promise<void>) => {
  try {
    void fn().catch(() => undefined);
  } catch {
    // ignore
  }
};

export const lightHaptic = () => safe(() => Haptics.selectionAsync());
export const correctHaptic = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
export const almostHaptic = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
export const wrongHaptic = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));

/** A run of correct answers hit a milestone: a success pulse, then a firmer tap 120 ms later. */
export const streakHaptic = () => {
  safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
  setTimeout(() => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)), 120);
};
