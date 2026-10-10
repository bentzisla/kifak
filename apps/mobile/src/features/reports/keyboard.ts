/*
 * How far a bottom sheet must be raised so the on-screen keyboard does not cover its note field and buttons. Pure.
 *
 * Whether the window shrinks when the keyboard opens differs (Android's resize mode, edge-to-edge, a Modal on iOS), so the
 * sheet measures its own container: `baseHeight` is the largest height seen (keyboard closed), `height` the current one.
 * What the window already gave back is not added twice.
 */
export function keyboardLift(i: { keyboardHeight: number; baseHeight: number; height: number }): number {
  if (!(i.keyboardHeight > 0)) return 0;
  const shrunk = i.baseHeight > 0 && i.height > 0 ? Math.max(0, i.baseHeight - i.height) : 0;
  return Math.max(0, i.keyboardHeight - shrunk);
}
