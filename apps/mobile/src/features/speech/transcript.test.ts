import { describe, expect, it } from 'vitest';

import { addResult, candidates, emptyHeard, heardAnything, saidItAll } from './transcript';

describe('heard transcript', () => {
  it('one final result: its alternatives, best first', () => {
    const h = addResult(emptyHeard(), ['مرحبا', 'مرحبًا', ' '], true);
    expect(candidates(h)).toEqual(['مرحبا', 'مرحبًا']);
  });

  it('two segments (a pause mid-sentence): joined, and each alternative swapped in once', () => {
    let h = addResult(emptyHeard(), ['كيف', 'كيفك'], true);
    h = addResult(h, ['حالك', 'حالِك'], true);
    expect(candidates(h)).toEqual(['كيف حالك', 'كيفك حالك', 'كيف حالِك']);
  });

  it('interim results replace each other; a final one drops them', () => {
    let h = addResult(emptyHeard(), ['كي'], false);
    h = addResult(h, ['كيف'], false);
    expect(candidates(h)).toEqual(['كيف']);
    h = addResult(h, ['كيف حالك'], true);
    expect(h.pending).toBeNull();
    expect(candidates(h)).toEqual(['كيف حالك']);
  });

  it('a run that ended on interim text uses it as the last segment', () => {
    let h = addResult(emptyHeard(), ['صباح الخير'], true);
    h = addResult(h, ['يا'], false);
    expect(candidates(h)).toEqual(['صباح الخير يا']);
  });

  it('iOS 18 segments with a leading space are trimmed', () => {
    let h = addResult(emptyHeard(), ['شكرا'], true);
    h = addResult(h, [' كتير'], true);
    expect(candidates(h)).toEqual(['شكرا كتير']);
  });

  it('nothing heard: no candidates', () => {
    expect(candidates(emptyHeard())).toEqual([]);
    expect(heardAnything(emptyHeard())).toBe(false);
    expect(heardAnything(addResult(emptyHeard(), ['', '  '], true))).toBe(false);
    expect(heardAnything(addResult(emptyHeard(), ['اه'], false))).toBe(true);
  });

  it('caps the number of candidates', () => {
    let h = emptyHeard();
    for (let i = 0; i < 12; i++) h = addResult(h, ['a', 'b', 'c', 'd', 'e'].map((x) => `${x}${i}`), true);
    expect(candidates(h).length).toBe(40);
  });
});

describe('saidItAll', () => {
  it('the whole expected sentence was heard', () => {
    expect(saidItAll(['أنا من حيفا'], ['أنا من حيفا'])).toBe(true);
  });
  it('only part of it: keep listening', () => {
    expect(saidItAll(['أنا من'], ['أنا من حيفا'])).toBe(false);
  });
  it('any alternative or any expected sentence counts', () => {
    expect(saidItAll(['انا من', 'أنا من حيفا'], ['شو اسمك', 'أنا من حيفا'])).toBe(true);
  });
  it('nothing expected: never stops early', () => {
    expect(saidItAll(['أنا من حيفا'], [])).toBe(false);
  });
});
