import { describe, expect, it } from 'vitest';

import { initialKeyboardState, keyboardHeightOf, nextKeyboardState, type KeyboardEvent } from './keyboardState';

const run = (...events: KeyboardEvent[]) => events.reduce(nextKeyboardState, initialKeyboardState);

describe('keyboard height', () => {
  it('is the shown height while a tracked field is focused', () => {
    expect(keyboardHeightOf(run({ type: 'focus', id: 'a' }, { type: 'show', height: 320 }))).toBe(320);
  });

  it('is 0 after a hide event', () => {
    expect(keyboardHeightOf(run({ type: 'focus', id: 'a' }, { type: 'show', height: 320 }, { type: 'hide' }))).toBe(0);
  });

  it('drops to 0 when the field blurs, though Android never sent keyboardDidHide (the stuck feedback sheet)', () => {
    expect(keyboardHeightOf(run({ type: 'focus', id: 'a' }, { type: 'show', height: 320 }, { type: 'blur', id: 'a' }))).toBe(0);
  });

  it('drops to 0 when the app dismisses the keyboard (an answer was checked)', () => {
    expect(keyboardHeightOf(run({ type: 'focus', id: 'a' }, { type: 'show', height: 320 }, { type: 'dismiss' }))).toBe(0);
  });

  it('comes back on refocus when the platform sends no new show event (it never saw the keyboard close)', () => {
    const s = run({ type: 'focus', id: 'a' }, { type: 'show', height: 320 }, { type: 'dismiss' }, { type: 'focus', id: 'b' });
    expect(keyboardHeightOf(s)).toBe(320);
  });

  it('ignores a show event with no tracked field focused (a keyboard of another screen)', () => {
    expect(keyboardHeightOf(run({ type: 'show', height: 320 }))).toBe(0);
  });

  it('stays while another tracked field is still focused', () => {
    const s = run({ type: 'focus', id: 'a' }, { type: 'focus', id: 'b' }, { type: 'show', height: 300 }, { type: 'blur', id: 'a' });
    expect(keyboardHeightOf(s)).toBe(300);
  });

  it('returns the same state for events that change nothing', () => {
    const s = run({ type: 'focus', id: 'a' });
    expect(nextKeyboardState(s, { type: 'focus', id: 'a' })).toBe(s);
    expect(nextKeyboardState(s, { type: 'blur', id: 'x' })).toBe(s);
    expect(nextKeyboardState(initialKeyboardState, { type: 'dismiss' })).toBe(initialKeyboardState);
  });
});
