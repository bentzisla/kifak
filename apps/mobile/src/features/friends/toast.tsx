import { useEffect } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { create } from 'zustand';

import { AppText, Icon, useTheme } from '@/ui';

/*
 * A small toast for the friends screens (docs/screens: `Toast`). One at a time, a few seconds, never blocking. The
 * state lives in a global store so a toast shown just before navigating (accepting an invite) appears on the next screen.
 * Each friends screen renders one <ToastHost />; the message is a polite live region and is announced on native.
 */
export type ToastTone = 'success' | 'error' | 'info';

type Toast = { id: number; text: string; tone: ToastTone; until: number };

const SHOW_MS = 4_000;
let counter = 0;

export const useToastStore = create<{ toast: Toast | null; clear(id: number): void }>()((set, get) => ({
  toast: null,
  clear: (id) => {
    if (get().toast?.id === id) set({ toast: null });
  },
}));

export function showToast(text: string, tone: ToastTone = 'info'): void {
  counter += 1;
  useToastStore.setState({ toast: { id: counter, text, tone, until: Date.now() + SHOW_MS } });
  if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(text);
}

export function ToastHost({ bottom = 16 }: { bottom?: number }) {
  const { theme } = useTheme();
  const toast = useToastStore((s) => s.toast);

  useEffect(() => {
    if (!toast) return;
    const id = toast.id;
    const timer = setTimeout(() => useToastStore.getState().clear(id), Math.max(0, toast.until - Date.now()));
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  const c = theme.colors;
  const palette =
    toast.tone === 'success'
      ? { bg: c.successSoft, fg: c.onSuccessSoft, icon: 'checkCircle' as const }
      : toast.tone === 'error'
        ? { bg: c.errorSoft, fg: c.onErrorSoft, icon: 'info' as const }
        : { bg: c.primarySoft, fg: c.onPrimarySoft, icon: 'info' as const };

  return (
    <View pointerEvents="none" style={{ position: 'absolute', start: theme.space.gutter, end: theme.space.gutter, bottom, alignItems: 'center' }}>
      <View
        testID="toast"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space.s3,
          backgroundColor: palette.bg,
          borderRadius: theme.radius.lg,
          paddingHorizontal: theme.space.s5,
          paddingVertical: theme.space.s4,
          maxWidth: 480,
        }}
      >
        <Icon name={palette.icon} size={20} color={palette.fg} />
        <AppText variant="heBodyStrong" style={{ color: palette.fg, flexShrink: 1 }}>
          {toast.text}
        </AppText>
      </View>
    </View>
  );
}
