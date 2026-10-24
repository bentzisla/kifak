/*
 * How the report sheet's screenshot is taken (ADR 0011 §4a), as pure rules: the sizes and qualities to try and when to stop.
 * The capture itself (react-native-view-shot) is passed in, so this runs in unit tests; `screenCapture.ts` binds it.
 *
 *   size      longest side at most 1080 px, never larger than the screen; JPEG quality 0.6
 *   too big   over TARGET_PROBLEM_REPORT_SCREENSHOT_BYTES (250 KB): taken again smaller (810 px at 0.5, then 600 px at 0.45);
 *             the smallest result is kept if it is within MAX_PROBLEM_REPORT_SCREENSHOT_BYTES (400 KB), else none
 *   time      all attempts together within `timeoutMs` (the sheet waits for the capture so that it is not in the picture);
 *             past it, the best result so far, or none
 *   failure   any error, or a result that is not a JPEG in base64: no screenshot (the report is unaffected)
 */
import {
  base64ByteLength,
  isJpegBase64,
  MAX_PROBLEM_REPORT_SCREENSHOT_BYTES,
  TARGET_PROBLEM_REPORT_SCREENSHOT_BYTES,
} from '@app/sync-protocol';

/** One capture to try. `width` / `height` are in the unit the platform's capture wants (`pxWidth` / `pxHeight` are pixels). */
export type ShotAttempt = { width: number; height: number; pxWidth: number; pxHeight: number; quality: number };

/** A screenshot ready for the sheet: base64 JPEG (no data-URI prefix) and its size in pixels. */
export type ReportShot = { base64: string; width: number; height: number; bytes: number };

/** Longest side (px) and JPEG quality of each attempt, in order. */
export const SHOT_STEPS: readonly { longest: number; quality: number }[] = [
  { longest: 1080, quality: 0.6 },
  { longest: 810, quality: 0.5 },
  { longest: 600, quality: 0.45 },
];

/**
 * The attempts for a window of `width` x `height` (dp) at `scale` px per dp. iOS renders the given size at the device's
 * scale, so it is given points; Android and the web take pixels. A screen smaller than a step is not enlarged.
 */
export function shotAttempts(view: { width: number; height: number; scale: number }, platform: 'ios' | 'android' | 'web'): ShotAttempt[] {
  const scale = view.scale > 0 ? view.scale : 1;
  const pxW = view.width * scale;
  const pxH = view.height * scale;
  const longest = Math.max(pxW, pxH);
  if (!(longest > 0)) return [];
  const seen = new Set<string>();
  const out: ShotAttempt[] = [];
  for (const step of SHOT_STEPS) {
    const factor = Math.min(1, step.longest / longest);
    const pxWidth = Math.max(1, Math.round(pxW * factor));
    const pxHeight = Math.max(1, Math.round(pxH * factor));
    const key = `${pxWidth}x${pxHeight}@${step.quality}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(
      platform === 'ios'
        ? { width: pxWidth / scale, height: pxHeight / scale, pxWidth, pxHeight, quality: step.quality }
        : { width: pxWidth, height: pxHeight, pxWidth, pxHeight, quality: step.quality },
    );
  }
  return out;
}

/** The base64 of a capture result: a data-URI prefix and whitespace removed. */
export function cleanBase64(result: string): string {
  return result.replace(/^data:image\/[a-z]+;base64,/i, '').replace(/\s+/g, '');
}

/**
 * Takes the screenshot by `attempts` (see the file comment). Never rejects. `now` is injected for tests.
 */
export async function captureReportShot(
  capture: (attempt: ShotAttempt) => Promise<string>,
  attempts: readonly ShotAttempt[],
  opts: { timeoutMs: number; now?: () => number },
): Promise<ReportShot | null> {
  const now = opts.now ?? Date.now;
  const deadline = now() + opts.timeoutMs;
  let best: ReportShot | null = null;
  for (const attempt of attempts) {
    const left = deadline - now();
    if (left <= 0) break;
    let base64: string;
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), left)));
      const result = await Promise.race([capture(attempt), late]);
      clearTimeout(timer);
      if (result === null) break; // out of time: whatever this capture returns later is ignored
      base64 = cleanBase64(result);
    } catch {
      break;
    }
    if (!isJpegBase64(base64)) break;
    const shot: ReportShot = { base64, width: attempt.pxWidth, height: attempt.pxHeight, bytes: base64ByteLength(base64) };
    if (best === null || shot.bytes < best.bytes) best = shot;
    if (shot.bytes <= TARGET_PROBLEM_REPORT_SCREENSHOT_BYTES) return shot;
  }
  return best !== null && best.bytes <= MAX_PROBLEM_REPORT_SCREENSHOT_BYTES ? best : null;
}
