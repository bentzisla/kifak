import { mergePrefs, type AccountPrefs } from '@app/core';
import { PrefsEvent } from '@app/sync-protocol';
import { describe, expect, it } from 'vitest';

import { idN } from '../testing/eventLogContract';
import { prefsEventFor } from './prefsEvent';
import { failureKindOfHttp } from './transport';

const NOW = new Date('2026-10-05T08:30:00.000Z');
const ID = idN(1);

describe('prefsEventFor', () => {
  it('carries the account fields of the change, stamped with now and the given id', () => {
    const event = prefsEventFor({ name: 'דנה', addressGender: 'f', includeSection0: false, dailyGoalMinutes: 20, translit: null, speechCheck: false, challenge: 'gentle' }, NOW, ID);

    expect(event).toEqual({
      id: ID,
      type: 'prefs',
      createdAt: '2026-10-05T08:30:00.000Z',
      updatedAt: '2026-10-05T08:30:00.000Z',
      values: { name: 'דנה', addressGender: 'f', includeSection0: false, dailyGoalMinutes: 20, translit: null, speechCheck: false, challenge: 'gentle' },
    });
    expect(PrefsEvent.safeParse(event).success).toBe(true);
  });

  it('leaves out device prefs, and is undefined when no account field is left', () => {
    expect(prefsEventFor({ audioOn: false, micOn: false, theme: 'dark', arabicScale: 1.3, reminderEnabled: true, reminderTime: '07:00', typingInputMode: 'translit', onboarded: true, lastSeenVersion: '1.2.0' }, NOW, ID)).toBeUndefined();
    expect(prefsEventFor({}, NOW, ID)).toBeUndefined();
    expect(prefsEventFor({ speechCheck: false, theme: 'dark' }, NOW, ID)?.values).toEqual({ speechCheck: false });
  });

  it('treats null as a value (translit) and undefined as "not set"', () => {
    expect(prefsEventFor({ translit: null }, NOW, ID)?.values).toEqual({ translit: null });
    expect(prefsEventFor({ name: undefined }, NOW, ID)).toBeUndefined();
  });

  it('cuts a name to the 40 units the server accepts, without splitting a surrogate pair', () => {
    const long = 'א'.repeat(39) + '😀' + 'ב'; // the emoji would straddle unit 40
    const clipped = prefsEventFor({ name: long }, NOW, ID)?.values.name;

    expect(clipped).toBe('א'.repeat(39));
    expect(prefsEventFor({ name: 'x'.repeat(100) }, NOW, ID)?.values.name).toHaveLength(40);
    expect(PrefsEvent.safeParse(prefsEventFor({ name: long }, NOW, ID)).success).toBe(true);
  });

  it('drops a value the server would reject instead of producing an event that can never sync', () => {
    const bad = { dailyGoalMinutes: 25, addressGender: 'x', speechCheck: false } as never;

    expect(prefsEventFor(bad, NOW, ID)?.values).toEqual({ speechCheck: false });
    expect(prefsEventFor({ dailyGoalMinutes: 25 } as never, NOW, ID)).toBeUndefined();
  });

  it('merges like last-writer-wins: a later event overrides only its own fields', () => {
    const base: AccountPrefs = { addressGender: 'm', includeSection0: true, dailyGoalMinutes: 10, translit: null, speechCheck: true };
    const first = prefsEventFor({ name: 'Dana', dailyGoalMinutes: 15 }, new Date('2026-10-05T08:00:00.000Z'), idN(1))!;
    const second = prefsEventFor({ dailyGoalMinutes: 30 }, new Date('2026-10-05T09:00:00.000Z'), idN(2))!;

    expect(mergePrefs([second, first], base)).toEqual({ ...base, name: 'Dana', dailyGoalMinutes: 30 });
  });
});

describe('failureKindOfHttp', () => {
  it('tells apart what the engine reacts to', () => {
    expect(failureKindOfHttp(401)).toBe('unauthorized');
    expect(failureKindOfHttp(409, 'upgrade_required')).toBe('upgrade_required');
    expect(failureKindOfHttp(409, 'something_else')).toBe('error');
    expect(failureKindOfHttp(413)).toBe('error');
    expect(failureKindOfHttp(429)).toBe('rate_limited');
    expect(failureKindOfHttp(500)).toBe('error');
  });
});
