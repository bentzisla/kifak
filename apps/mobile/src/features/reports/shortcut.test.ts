import { describe, expect, it } from 'vitest';

import { isReportShortcut, type ShortcutEvent } from './shortcut';

const press = (over: Partial<ShortcutEvent> = {}): ShortcutEvent => ({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code: 'KeyB', ...over });

describe('isReportShortcut', () => {
  it('is Alt+Shift+B', () => {
    expect(isReportShortcut(press())).toBe(true);
  });

  it('needs both modifiers and the B key', () => {
    expect(isReportShortcut(press({ altKey: false }))).toBe(false);
    expect(isReportShortcut(press({ shiftKey: false }))).toBe(false);
    expect(isReportShortcut(press({ code: 'KeyN' }))).toBe(false);
  });

  it('leaves Ctrl and Meta combinations alone', () => {
    expect(isReportShortcut(press({ ctrlKey: true }))).toBe(false);
    expect(isReportShortcut(press({ metaKey: true }))).toBe(false);
  });

  it('ignores key repeat', () => {
    expect(isReportShortcut(press({ repeat: true }))).toBe(false);
  });

  it('is ignored while the person types in a field', () => {
    expect(isReportShortcut(press({ target: { tagName: 'INPUT' } }))).toBe(false);
    expect(isReportShortcut(press({ target: { tagName: 'textarea' } }))).toBe(false);
    expect(isReportShortcut(press({ target: { tagName: 'DIV', isContentEditable: true } }))).toBe(false);
    expect(isReportShortcut(press({ target: { tagName: 'DIV' } }))).toBe(true);
    expect(isReportShortcut(press({ target: { tagName: 'BODY' } }))).toBe(true);
  });
});
