import { describe, expect, it } from 'vitest';

import { copy } from './copy';
import { agoHe, pendingText, rejectedText, syncedText, syncLine } from './syncLine';

const NOW = Date.parse('2026-10-14T09:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('agoHe', () => {
  it.each<[number, string]>([
    [0, 'עכשיו'],
    [59 * SEC + 999, 'עכשיו'],
    [MIN, 'לפני דקה'],
    [119 * SEC, 'לפני דקה'],
    [2 * MIN, "לפני 2 דק'"],
    [59 * MIN + 59 * SEC, "לפני 59 דק'"],
    [60 * MIN, 'לפני שעה'],
    [2 * HOUR, 'לפני שעתיים'],
    [3 * HOUR, 'לפני 3 שעות'],
    [23 * HOUR + 59 * MIN, 'לפני 23 שעות'],
    [24 * HOUR, 'לפני יום'],
    [2 * DAY, 'לפני יומיים'],
    [9 * DAY, 'לפני 9 ימים'],
  ])('%i ms ago is "%s"', (ms, text) => {
    expect(agoHe(NOW - ms, NOW)).toBe(text);
  });

  it('says "now" when the clock of the device is behind the time, or the time is not a number', () => {
    expect(agoHe(NOW + 5 * MIN, NOW)).toBe('עכשיו');
    expect(agoHe(Number.NaN, NOW)).toBe('עכשיו');
  });
});

describe('syncedText', () => {
  it('is "synced <ago>", or "not synced yet" when there is no time or it is unreadable', () => {
    expect(syncedText(ago(3 * MIN), NOW)).toBe("סונכרן לפני 3 דק'");
    expect(syncedText(ago(10 * SEC), NOW)).toBe('סונכרן עכשיו');
    expect(syncedText(null, NOW)).toBe(copy.sync.never);
    expect(syncedText('yesterday', NOW)).toBe(copy.sync.never);
  });
});

describe('syncLine', () => {
  const base = { status: 'idle' as const, lastSyncAt: ago(3 * MIN), now: NOW, online: true, manualFailed: false };

  it('shows when it last synced, and a spinner line while it syncs', () => {
    expect(syncLine(base)).toEqual({ text: "סונכרן לפני 3 דק'", neutral: false });
    expect(syncLine({ ...base, status: 'syncing' })).toEqual({ text: copy.sync.syncing, neutral: false });
    expect(syncLine({ ...base, lastSyncAt: null })).toEqual({ text: copy.sync.never, neutral: false });
  });

  it('an automatic sync that failed shows nothing but an older time (error and off are not announced)', () => {
    for (const status of ['error', 'off'] as const) expect(syncLine({ ...base, status })).toEqual({ text: "סונכרן לפני 3 דק'", neutral: false });
  });

  it('offline is a neutral state that keeps the last time', () => {
    const line = syncLine({ ...base, status: 'offline' });
    expect(line.neutral).toBe(true);
    expect(line.text).toBe(`סונכרן לפני 3 דק'. ${copy.sync.offline}`);
    expect(syncLine({ ...base, online: false }).text).toContain(copy.sync.offline);
  });

  it('only the learner\'s own failed tap gets the failure line, and it is neutral', () => {
    expect(syncLine({ ...base, manualFailed: true })).toEqual({ text: copy.sync.failed, neutral: true });
    expect(syncLine({ ...base, status: 'upgrade', manualFailed: true }).text).toBe(copy.sync.upgrade);
  });
});

describe('pendingText', () => {
  it('is one, many, or nothing', () => {
    expect(pendingText(0)).toBeNull();
    expect(pendingText(-1)).toBeNull();
    expect(pendingText(Number.NaN)).toBeNull();
    expect(pendingText(1)).toBe('פעילות אחת ממתינה לסנכרון');
    expect(pendingText(2)).toBe('2 פעילויות ממתינות לסנכרון');
  });
});

describe('rejectedText (DATA-04)', () => {
  it('says nothing when the server refused nothing, and counts what it refused', () => {
    expect(rejectedText(0)).toBeNull();
    expect(rejectedText(1)).toBe(copy.sync.rejectedOne);
    expect(rejectedText(3)).toBe(copy.sync.rejectedMany(3));
  });
});
