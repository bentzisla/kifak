import { MAX_PROBLEM_REPORT_SCREENSHOT_BYTES, TARGET_PROBLEM_REPORT_SCREENSHOT_BYTES } from '@app/sync-protocol';
import { describe, expect, it, vi } from 'vitest';

import { captureReportShot, cleanBase64, shotAttempts, type ShotAttempt } from './shotPlan';

/** Base64 of a JPEG-looking image of `n` bytes. */
function jpeg(n: number): string {
  const bytes = new Uint8Array(n).fill(0x41);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

const phone = { width: 400, height: 900, scale: 2.7 }; // 1080 x 2430 px

describe('shotAttempts', () => {
  it('keeps the longest side at 1080, then 810, then 600 px, with falling quality, in pixels on Android and the web', () => {
    const a = shotAttempts(phone, 'android');
    expect(a.map((x) => [x.pxWidth, x.pxHeight, x.quality])).toEqual([
      [480, 1080, 0.6],
      [360, 810, 0.5],
      [267, 600, 0.45],
    ]);
    expect(a.every((x) => x.width === x.pxWidth && x.height === x.pxHeight)).toBe(true);
    expect(shotAttempts(phone, 'web')).toEqual(a);
  });

  it('gives iOS points (it renders them at the device scale)', () => {
    const [first] = shotAttempts({ width: 390, height: 844, scale: 3 }, 'ios');
    expect(first!.pxHeight).toBe(1080);
    expect(first!.height).toBeCloseTo(360);
    expect(first!.width * 3).toBeCloseTo(first!.pxWidth);
  });

  it('never enlarges a small screen, and does not try the same size twice', () => {
    const a = shotAttempts({ width: 300, height: 500, scale: 1 }, 'web');
    expect(a.map((x) => [x.pxWidth, x.pxHeight, x.quality])).toEqual([
      [300, 500, 0.6],
      [300, 500, 0.5],
      [300, 500, 0.45],
    ]);
    expect(shotAttempts({ width: 0, height: 0, scale: 2 }, 'android')).toEqual([]);
  });
});

describe('captureReportShot', () => {
  const attempts = shotAttempts(phone, 'android');
  // A clock that never moves: these tests are about sizes, not the deadline, and a loaded machine must not trip it.
  const opts = { timeoutMs: 1_500, now: () => 0 };

  it('takes the first capture when it is small enough', async () => {
    const capture = vi.fn(async (_a: ShotAttempt) => jpeg(100_000));
    const shot = await captureReportShot(capture, attempts, opts);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture.mock.calls[0]![0]).toMatchObject({ width: 480, height: 1080, quality: 0.6 });
    expect(shot).toMatchObject({ width: 480, height: 1080, bytes: 100_000 });
  });

  it('takes it again smaller while it is over the target, and keeps the first one under it', async () => {
    const sizes = [TARGET_PROBLEM_REPORT_SCREENSHOT_BYTES + 50_000, TARGET_PROBLEM_REPORT_SCREENSHOT_BYTES - 1];
    const capture = vi.fn(async (_a: ShotAttempt) => jpeg(sizes.shift() ?? 1));
    const shot = await captureReportShot(capture, attempts, opts);
    expect(capture).toHaveBeenCalledTimes(2);
    expect(shot).toMatchObject({ width: 360, height: 810, bytes: TARGET_PROBLEM_REPORT_SCREENSHOT_BYTES - 1 });
  });

  it('keeps the smallest when none reaches the target but it is within the limit, and none when it is over the limit', async () => {
    const within = await captureReportShot(async (a) => jpeg(a.quality === 0.45 ? 300_000 : 380_000), attempts, opts);
    expect(within?.bytes).toBe(300_000);
    const over = await captureReportShot(async () => jpeg(MAX_PROBLEM_REPORT_SCREENSHOT_BYTES + 1), attempts, opts);
    expect(over).toBeNull();
  });

  it('gives no screenshot on an error or on something that is not a JPEG', async () => {
    expect(await captureReportShot(async () => Promise.reject(new Error('no module')), attempts, opts)).toBeNull();
    expect(await captureReportShot(async () => btoa('\x89PNG\r\n\x1a\nxxxx'), attempts, opts)).toBeNull();
  });

  it('accepts a data URI and line breaks', async () => {
    const b64 = jpeg(3000);
    const shot = await captureReportShot(async () => `data:image/jpeg;base64,${b64.slice(0, 40)}\n${b64.slice(40)}`, attempts, opts);
    expect(shot?.base64).toBe(b64);
    expect(cleanBase64(` ${b64}\r\n`)).toBe(b64);
  });

  it('stops at the deadline: a capture that hangs gives none, one that was already too big is not waited for again', async () => {
    vi.useFakeTimers();
    try {
      const hang = captureReportShot(() => new Promise<string>(() => {}), attempts, opts);
      await vi.advanceTimersByTimeAsync(1_500);
      expect(await hang).toBeNull();

      let calls = 0;
      const slowSecond = captureReportShot(
        async () => {
          calls += 1;
          if (calls === 1) return jpeg(300_000);
          return new Promise<string>(() => {});
        },
        attempts,
        opts,
      );
      await vi.advanceTimersByTimeAsync(1_500);
      expect((await slowSecond)?.bytes).toBe(300_000);
    } finally {
      vi.useRealTimers();
    }
  });
});
