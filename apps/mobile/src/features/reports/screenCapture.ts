/*
 * Takes the screenshot the report sheet offers (ADR 0011 §4a) with react-native-view-shot's `captureScreen`: on Android the
 * activity's content view, on iOS the key window, on the web `document.body` drawn again by html2canvas (so a web
 * screenshot can differ from the page in fonts and RTL details; the report says `platform: web`). It is taken BEFORE the
 * sheet opens, so the sheet is never in it. The module is imported on first use (`import()`, so on web html2canvas is a
 * chunk of its own, not part of the entry JS) and every failure is swallowed: a build without the native module (an
 * older dev build) simply offers no screenshot.
 */
import { Dimensions, PixelRatio, Platform } from 'react-native';

import { captureReportShot, shotAttempts, type ReportShot } from './shotPlan';

type ViewShot = typeof import('react-native-view-shot');

/** How long the sheet may wait for the screenshot before it opens without one. The web's html2canvas is slower. */
export const CAPTURE_TIMEOUT_MS = Platform.OS === 'web' ? 2_500 : 1_200;

let module: ViewShot | null | undefined;
async function viewShot(): Promise<ViewShot | null> {
  if (module !== undefined) return module;
  try {
    if (Platform.OS === 'web' && typeof document === 'undefined') {
      module = null;
    } else {
      module = await import('react-native-view-shot');
    }
  } catch {
    module = null; // not linked in this build
  }
  return module;
}

/** The screen as it is now, or null (no module, an error, too large, too slow). Never rejects. */
export async function captureScreenForReport(): Promise<ReportShot | null> {
  try {
    const vs = await viewShot();
    if (!vs) return null;
    const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
    const { width, height } = Dimensions.get('window');
    const attempts = shotAttempts({ width, height, scale: PixelRatio.get() }, platform);
    return await captureReportShot(
      (a) => vs.captureScreen({ format: 'jpg', quality: a.quality, width: a.width, height: a.height, result: 'base64' }),
      attempts,
      { timeoutMs: CAPTURE_TIMEOUT_MS },
    );
  } catch {
    return null;
  }
}
