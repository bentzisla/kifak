import { describe, expect, it } from 'vitest';

import { speechOffNote } from './speechOff';

const on = { prefOn: true, available: true, fellBack: false };

describe('speechOffNote', () => {
  it('says nothing while the recognizer runs', () => {
    expect(speechOffNote(on)).toBeUndefined();
  });
  it('offers to turn the check back on when the setting is off', () => {
    expect(speechOffNote({ ...on, prefOn: false })?.action?.kind).toBe('enable');
  });
  it('names the device reason when there is no recognizer', () => {
    const note = speechOffNote({ ...on, available: false, statusLabel: 'אין שירות זיהוי דיבור בטלפון' });
    expect(note?.text).toContain('אין שירות זיהוי דיבור בטלפון');
    expect(note?.action).toBeUndefined();
  });
  it('asks for the permission again, or sends to the system settings when Android will not ask', () => {
    expect(speechOffNote({ ...on, fellBack: true, failure: 'permission' })?.action?.kind).toBe('retry');
    expect(speechOffNote({ ...on, fellBack: true, failure: 'blocked' })?.action?.kind).toBe('settings');
  });
  it('offers the recognizer again after it failed or heard nothing', () => {
    expect(speechOffNote({ ...on, fellBack: true, failure: 'nothing' })?.action?.kind).toBe('retry');
    expect(speechOffNote({ ...on, fellBack: true })?.action?.kind).toBe('retry');
  });
});
