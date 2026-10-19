import { describe, expect, it } from 'vitest';

import { lessonKeyboardPadding } from './keyboardPadding';

describe('lessonKeyboardPadding', () => {
  it('adds nothing while the keyboard is closed', () => {
    expect(lessonKeyboardPadding({ keyboardHeight: 0, baseHeight: 760, height: 760, bottomInset: 24, answering: true })).toBe(0);
  });

  it('raises the bar by the keyboard minus the safe-area strip when the window does not resize (Android edge-to-edge)', () => {
    expect(lessonKeyboardPadding({ keyboardHeight: 320, baseHeight: 760, height: 760, bottomInset: 24, answering: true })).toBe(296);
  });

  it('adds nothing when the window shrank for the keyboard (adjustResize)', () => {
    expect(lessonKeyboardPadding({ keyboardHeight: 320, baseHeight: 760, height: 440, bottomInset: 0, answering: true })).toBe(0);
  });

  it('adds only the part the window did not give back', () => {
    expect(lessonKeyboardPadding({ keyboardHeight: 320, baseHeight: 760, height: 600, bottomInset: 0, answering: true })).toBe(160);
  });

  it('never goes negative (a keyboard shorter than the inset, a negative inset)', () => {
    expect(lessonKeyboardPadding({ keyboardHeight: 10, baseHeight: 760, height: 760, bottomInset: 24, answering: true })).toBe(0);
    expect(lessonKeyboardPadding({ keyboardHeight: 300, baseHeight: 760, height: 760, bottomInset: -5, answering: true })).toBe(300);
  });

  it('adds nothing once the answer is checked, even with a stale keyboard height (the feedback sheet stuck mid-screen)', () => {
    expect(lessonKeyboardPadding({ keyboardHeight: 320, baseHeight: 760, height: 760, bottomInset: 24, answering: false })).toBe(0);
  });
});
