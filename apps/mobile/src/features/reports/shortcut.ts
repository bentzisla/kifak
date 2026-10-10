/*
 * The web's way in to a screen report: Alt+Shift+B (the web has no four-finger gesture). Pure so the key rules are tested.
 * `code` is used, not `key`: with Alt held, macOS types another character for B.
 */
export type ShortcutEvent = {
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  code: string;
  repeat?: boolean;
  /** The event's target (a DOM element on the web). */
  target?: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
};

const TEXT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** True when focus is where the person is typing: the shortcut is then left alone. */
export function isTypingTarget(target: ShortcutEvent['target']): boolean {
  if (!target) return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  return el.isContentEditable === true || TEXT_TAGS.has((el.tagName ?? '').toUpperCase());
}

export function isReportShortcut(e: ShortcutEvent): boolean {
  return e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyB' && e.repeat !== true && !isTypingTarget(e.target);
}
