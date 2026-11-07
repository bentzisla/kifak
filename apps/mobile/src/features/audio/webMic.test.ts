import { describe, expect, it } from 'vitest';

import { stateAfterError, webMicState } from './webMic';

describe('web microphone state', () => {
  it('shows the mic whenever the browser can record and the site is not blocked', () => {
    expect(webMicState({ canRecord: true, hasInput: true, permission: 'granted' })).toBe('granted');
    // Not answered yet, or a browser that cannot tell: the tap asks (Ben's report 2026-11-07).
    expect(webMicState({ canRecord: true, hasInput: true, permission: 'prompt' })).toBe('ask');
    expect(webMicState({ canRecord: true, hasInput: 'unknown', permission: 'unknown' })).toBe('ask');
  });

  it('says why there is no mic', () => {
    expect(webMicState({ canRecord: true, hasInput: true, permission: 'denied' })).toBe('blocked');
    expect(webMicState({ canRecord: true, hasInput: false, permission: 'prompt' })).toBe('unavailable');
    expect(webMicState({ canRecord: false, hasInput: true, permission: 'granted' })).toBe('unavailable');
  });

  it('reads a failed request', () => {
    expect(stateAfterError('NotAllowedError')).toBe('blocked');
    expect(stateAfterError('SecurityError')).toBe('blocked');
    expect(stateAfterError('NotFoundError')).toBe('unavailable');
    // Another app holds the microphone: not a refusal, the next tap asks again.
    expect(stateAfterError('NotReadableError')).toBe('ask');
    expect(stateAfterError(undefined)).toBe('ask');
  });
});
