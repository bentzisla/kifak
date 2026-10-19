/**
 * The keyboard height the screens raise their bottom controls by, from React Native's keyboard events and the focus of the
 * text fields that use it. Pure.
 *
 * On Android (React Native 0.86, edge-to-edge) "keyboardDidHide" is sent only from a layout pass: when the keyboard closes
 * with nothing left to lay out (the "Done" key submits an answer, an answer is checked), the event can come late or never,
 * and a screen that trusted the last "keyboardDidShow" stayed raised by a keyboard that was gone (learner reports: the
 * feedback sheet and the check button stuck in the middle of the screen). So a height counts only while one of the tracked
 * fields is focused; a blur, an unmount or a dismiss by the app clears it at once. The last event height is kept: when the
 * same keyboard opens again and the platform, which never saw it close, sends no new event, refocusing restores it.
 */
export interface KeyboardState {
  /** The height from the last show event (0 after a hide event). */
  eventHeight: number;
  /** Tracked text fields that are focused now. */
  focused: readonly string[];
}

export type KeyboardEvent =
  | { type: 'show'; height: number }
  | { type: 'hide' }
  | { type: 'focus'; id: string }
  | { type: 'blur'; id: string }
  | { type: 'dismiss' };

export const initialKeyboardState: KeyboardState = { eventHeight: 0, focused: [] };

export function nextKeyboardState(s: KeyboardState, e: KeyboardEvent): KeyboardState {
  switch (e.type) {
    case 'show':
      return { ...s, eventHeight: Math.max(0, e.height) };
    case 'hide':
      return { ...s, eventHeight: 0 };
    case 'focus':
      return s.focused.includes(e.id) ? s : { ...s, focused: [...s.focused, e.id] };
    case 'blur':
      return s.focused.includes(e.id) ? { ...s, focused: s.focused.filter((id) => id !== e.id) } : s;
    case 'dismiss':
      return s.focused.length === 0 ? s : { ...s, focused: [] };
  }
}

/** The height to raise by: the keyboard's while a tracked field is focused, else 0. */
export function keyboardHeightOf(s: KeyboardState): number {
  return s.focused.length > 0 ? s.eventHeight : 0;
}
