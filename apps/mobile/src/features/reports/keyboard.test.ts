import { describe, expect, it } from 'vitest';

import { keyboardLift } from './keyboard';

describe('keyboardLift', () => {
  it('is nothing while the keyboard is closed', () => {
    expect(keyboardLift({ keyboardHeight: 0, baseHeight: 800, height: 800 })).toBe(0);
  });

  it('is the keyboard height when the window does not shrink (a Modal on iOS)', () => {
    expect(keyboardLift({ keyboardHeight: 300, baseHeight: 800, height: 800 })).toBe(300);
  });

  it('is nothing when the window shrank by the keyboard (Android adjustResize)', () => {
    expect(keyboardLift({ keyboardHeight: 300, baseHeight: 800, height: 500 })).toBe(0);
  });

  it('is only the rest when the window shrank partly', () => {
    expect(keyboardLift({ keyboardHeight: 300, baseHeight: 800, height: 600 })).toBe(100);
  });

  it('does not guess before the container was measured', () => {
    expect(keyboardLift({ keyboardHeight: 300, baseHeight: 0, height: 0 })).toBe(300);
  });
});
