import * as Haptics from 'expo-haptics';
import { usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AppState, Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Icon, useTheme } from '@/ui';

import { copy } from './copy';
import { createPinchDetector } from './pinch';
import { ReportSheet } from './ReportSheet';
import { routeTracker } from './routes';
import { sendReport } from './send';
import { isReportShortcut } from './shortcut';
import { openScreenReport, showReportToast, useReportSheet, useReportToast } from './store';
import { useReportsAvailable } from './useReportsAvailable';

const TOAST_MS = 4_000;

/**
 * Mounted once at the root (app/_layout.tsx), around the navigator. For a signed-in learner it
 *  - opens a screen report on a four-finger pinch-in (native), by OBSERVING the touches of the whole screen (below), and on
 *    Alt+Shift+B (web);
 *  - renders the report sheet, which the lesson's feedback link and the Settings row open too;
 *  - renders the short confirmation after sending.
 * A guest gets the same wrapper (so the navigator is never remounted when the learner signs in) but no handler, no
 * listener and no sheet.
 *
 * The pinch is detected from `onTouchStart / Move / End / Cancel` on the wrapping View. These are plain touch events that
 * bubble up from whatever view was touched; they take no part in the responder negotiation (no `onStartShouldSetResponder`,
 * nothing is claimed, captured or cancelled), so a screen below receives every touch exactly as before and no touch is
 * delayed. A gesture handler would need a GestureHandlerRootView at the root (the app has none) and takes part in the
 * native gesture arbitration, which is more than "observe" needs. (On a screen that scrolls, Android's ScrollView takes the
 * stream and React Native sends a touch cancel; four fingers down at that moment count as the pinch, see `pinch.ts`.)
 */
export function ReportHost({ children }: { children: ReactNode }) {
  const available = useReportsAvailable();
  const pathname = usePathname();
  const target = useReportSheet((s) => s.target);
  const shot = useReportSheet((s) => s.shot);
  const detector = useRef(createPinchDetector()).current;

  useEffect(() => {
    routeTracker.track(pathname);
  }, [pathname]);

  // Signing out (or the session ending) takes the entry points away, and closes a sheet that is open.
  useEffect(() => {
    if (!available) useReportSheet.getState().close();
  }, [available]);

  // Web: Alt+Shift+B (the web has no four-finger gesture).
  useEffect(() => {
    if (Platform.OS !== 'web' || !available || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const sheet = useReportSheet.getState();
      if (!isReportShortcut(e) || sheet.target || sheet.capturing) return;
      e.preventDefault();
      openScreenReport();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [available]);

  const openReport = useCallback(() => {
    const sheet = useReportSheet.getState();
    if (sheet.target || sheet.capturing) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    openScreenReport();
  }, []);

  const onTouch = useCallback(
    (e: GestureResponderEvent) => {
      const { touches, timestamp } = e.nativeEvent;
      if (touches.length !== 4) {
        detector.reset();
        return;
      }
      const fired = detector.update({
        at: typeof timestamp === 'number' && timestamp > 0 ? timestamp : Date.now(),
        points: touches.map((t) => ({ id: t.identifier, x: t.pageX, y: t.pageY })),
      });
      if (fired) openReport();
    },
    [detector, openReport],
  );
  // The native side took the touch stream away (Android: a ScrollView under the fingers started to scroll). With four fingers
  // down that is the pinch on a screen that scrolls. The cancel event's own `touches` is empty or stale: the detector's last
  // frame decides. A cancel that comes from the app leaving the foreground is not a gesture.
  const onTouchCancel = useCallback(
    (e: GestureResponderEvent) => {
      if (AppState.currentState !== 'active') {
        detector.reset();
        return;
      }
      const { timestamp } = e.nativeEvent;
      if (detector.cancel(typeof timestamp === 'number' && timestamp > 0 ? timestamp : Date.now())) openReport();
    },
    [detector, openReport],
  );
  const touchProps = useMemo(
    () =>
      Platform.OS !== 'web' && available
        ? { onTouchStart: onTouch, onTouchMove: onTouch, onTouchEnd: onTouch, onTouchCancel }
        : {},
    [available, onTouch, onTouchCancel],
  );

  const close = useCallback(() => useReportSheet.getState().close(), []);
  const send = useCallback((reason: string, note: string, screenshot: string | null) => {
    const current = useReportSheet.getState().target;
    if (!current) return;
    useReportSheet.getState().close(); // at once: sending never keeps the learner waiting
    void sendReport(current, reason, note, screenshot).then((outcome) =>
      showReportToast(outcome === 'sent' ? copy.thanks : outcome === 'queued' ? copy.later : copy.failed),
    );
  }, []);

  return (
    <View style={styles.fill} {...touchProps}>
      {children}
      {available && target ? <ReportSheet key={target.source} target={target} shot={shot} onClose={close} onSend={send} /> : null}
      <ReportToast />
    </View>
  );
}

/** One short, non-blocking confirmation at the top, away from the lesson's buttons. It never takes a touch (`pointerEvents="none"`). */
function ReportToast() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useReportToast((s) => s.toast);

  useEffect(() => {
    if (!toast) return;
    const id = toast.id;
    const timer = setTimeout(() => {
      if (useReportToast.getState().toast?.id === id) useReportToast.setState({ toast: null });
    }, TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  const c = theme.colors;
  return (
    <View pointerEvents="none" style={[styles.toastWrap, { start: theme.space.gutter, end: theme.space.gutter, top: insets.top + 12 }]}>
      <View
        testID="report-toast"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: c.successSoft, borderRadius: theme.radius.lg }]}
      >
        <Icon name="checkCircle" size={20} color={c.onSuccessSoft} />
        <AppText variant="heBodyStrong" style={{ color: c.onSuccessSoft, flexShrink: 1 }}>
          {toast.text}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  toastWrap: { position: 'absolute', alignItems: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, maxWidth: 480 },
});
