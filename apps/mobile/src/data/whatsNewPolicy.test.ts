import { describe, expect, it } from 'vitest';

import { pendingWhatsNew, whatsNewItems } from './whatsNewPolicy';

const entries = [
  { version: '1.10.25', items: ['c'] },
  { version: '1.10.9', items: ['b1', 'b2'] },
  { version: '1.10.3', items: ['a'] },
];

describe('pendingWhatsNew', () => {
  it('shows nothing when no learner-facing entry is newer than the last seen version', () => {
    expect(pendingWhatsNew(entries, '1.10.25', '1.10.27')).toEqual([]);
    expect(pendingWhatsNew(entries, '1.10.26', '1.10.27')).toEqual([]);
  });
  it('gathers every entry since the last seen version, newest first', () => {
    expect(pendingWhatsNew(entries, '1.10.2', '1.10.27').map((e) => e.version)).toEqual(['1.10.25', '1.10.9', '1.10.3']);
    expect(pendingWhatsNew(entries, '1.10.9', '1.10.27').map((e) => e.version)).toEqual(['1.10.25']);
  });
  it('never shows an entry newer than the installed app', () => {
    expect(pendingWhatsNew(entries, '1.10.2', '1.10.10').map((e) => e.version)).toEqual(['1.10.9', '1.10.3']);
  });
  it('without a recorded version, shows only the installed version', () => {
    expect(pendingWhatsNew(entries, undefined, '1.10.9').map((e) => e.version)).toEqual(['1.10.9']);
    expect(pendingWhatsNew(entries, undefined, '1.10.27')).toEqual([]);
  });
});

describe('whatsNewItems', () => {
  it('flattens newest first and caps the count', () => {
    expect(whatsNewItems(entries)).toEqual(['c', 'b1', 'b2', 'a']);
    expect(whatsNewItems(entries, 2)).toEqual(['c', 'b1']);
  });
});
