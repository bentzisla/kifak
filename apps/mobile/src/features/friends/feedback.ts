import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Platform } from 'react-native';

/** Haptics are not available on web (the browser blocks vibration without a tap on the page, and logs it). */
export const hapticLight = (): void => {
  if (Platform.OS === 'web') return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
};

export const hapticSuccess = (): void => {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
};

/** A screen reader announcement (native; on web the live regions say it). */
export const announce = (text: string): void => {
  if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(text);
};
