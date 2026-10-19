import { useCallback, useEffect, useId, useSyncExternalStore } from 'react';
import { Keyboard, Platform, type KeyboardEvent as RNKeyboardEvent } from 'react-native';

import { initialKeyboardState, keyboardHeightOf, nextKeyboardState, type KeyboardEvent } from './keyboardState';

// One store for the app: the keyboard is one, and every screen that lifts its controls must agree on it (see ./keyboardState).
let state = initialKeyboardState;
const listeners = new Set<() => void>();
function dispatch(e: KeyboardEvent) {
  const next = nextKeyboardState(state, e);
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
}
let nativeSubscribed = false;
function subscribe(l: () => void) {
  listeners.add(l);
  if (!nativeSubscribed && Platform.OS !== 'web') {
    nativeSubscribed = true;
    Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow', (e: RNKeyboardEvent) =>
      dispatch({ type: 'show', height: e.endCoordinates.height }),
    );
    Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => dispatch({ type: 'hide' }));
  }
  return () => {
    listeners.delete(l);
  };
}
const height = () => keyboardHeightOf(state);
const zero = () => 0;

/**
 * The on-screen keyboard's height while one of the tracked text fields (`useKeyboardInput`) is focused, else 0 (and always
 * 0 on web, where the browser lays the page out itself). Shared by the problem report sheet and the lesson player, which
 * both raise their bottom controls by hand because Android's window resizing is not reliable (edge-to-edge, a Modal).
 */
export function useKeyboardHeight(): number {
  return useSyncExternalStore(subscribe, Platform.OS === 'web' ? zero : height, zero);
}

/**
 * Focus handlers for a text field whose keyboard `useKeyboardHeight` lifts the screen for. Its blur, or its unmount while
 * focused, drops the lift at once instead of waiting for a "keyboardDidHide" that Android may never send.
 */
export function useKeyboardInput(): { onFocus: () => void; onBlur: () => void } {
  const id = useId();
  useEffect(() => () => dispatch({ type: 'blur', id }), [id]);
  const onFocus = useCallback(() => dispatch({ type: 'focus', id }), [id]);
  const onBlur = useCallback(() => dispatch({ type: 'blur', id }), [id]);
  return { onFocus, onBlur };
}

/** Closes the keyboard and drops every lift now (an answer was checked: the feedback sheet belongs at the bottom). */
export function dismissKeyboard(): void {
  dispatch({ type: 'dismiss' });
  if (Platform.OS !== 'web') Keyboard.dismiss();
}

