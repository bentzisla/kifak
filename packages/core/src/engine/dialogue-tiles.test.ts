import { describe, expect, it } from 'vitest';
import type { Exercise } from '@app/content-schema';

import { checkAnswer, type AnswerContext } from './index';

const ctx: AnswerContext = { addressGender: 'm', lexicon: {} };
const ar = (s: string) => ({ ar: s, heTranslit: 'x' });

// A dialogue `tile_build` line accepts the other orders in `alsoAccept` (Ben's report 2026-10-25, u08.l7).
describe('dialogue tile_build line alsoAccept', () => {
  const dialogue = (alsoAccept?: string[]): Exercise => ({
    kind: 'dialogue',
    lines: [
      { speaker: 'samira', text: ar('تفضّلي') },
      { speaker: 'user', text: ar('في حدا هون من حيفا؟'), userTask: 'tile_build', distractors: ['مين'], ...(alsoAccept ? { alsoAccept: alsoAccept.map(ar) } : {}) },
    ],
  });
  const placed = (tiles: string[]) => ({ kind: 'dialogue' as const, lines: [{ kind: 'tiles' as const, tiles }] });

  it('accepts an authored alternative order', () => {
    const r = checkAnswer(dialogue(['في حدا من حيفا هون؟']), placed(['في', 'حدا', 'من', 'حيفا', 'هون؟']), ctx);
    expect(r.verdict).toBe('correct');
  });
  it('still accepts the line itself and rejects an order nobody authored', () => {
    const ex = dialogue(['في حدا من حيفا هون؟']);
    expect(checkAnswer(ex, placed(['في', 'حدا', 'هون', 'من', 'حيفا؟']), ctx).verdict).toBe('correct');
    expect(checkAnswer(ex, placed(['حيفا', 'من', 'هون', 'حدا', 'في']), ctx).verdict).toBe('wrong');
  });
  it('without alsoAccept only the line counts', () => {
    expect(checkAnswer(dialogue(), placed(['في', 'حدا', 'من', 'حيفا', 'هون؟']), ctx).verdict).toBe('wrong');
  });
});

// A dialogue `speak` line accepts the other answers to its hint in `alsoAccept` (Ben's report 2026-10-26, u10.l9).
describe('dialogue speak line alsoAccept', () => {
  const dialogue = (alsoAccept?: string[]): Exercise => ({
    kind: 'dialogue',
    lines: [
      { speaker: 'samira', text: ar('تمام') },
      { speaker: 'user', text: ar('تمام، يسلمو!'), userTask: 'speak', hintHe: 'הסכם והודה', ...(alsoAccept ? { alsoAccept: alsoAccept.map(ar) } : {}) },
    ],
  });
  const said = (transcript: string) => ({ kind: 'dialogue' as const, lines: [{ kind: 'stt' as const, transcript }] });

  it('accepts an authored alternative, and the line stays the answer shown', () => {
    const r = checkAnswer(dialogue(['تمام، شكرا!']), said('تمام شكرا'), ctx);
    expect(r.verdict).toBe('correct');
    expect(r.lines?.[0]?.correctAnswer).toMatchObject({ ar: 'تمام، يسلمو!' });
  });
  it('without alsoAccept the alternative is a miss', () => {
    expect(checkAnswer(dialogue(), said('تمام شكرا'), ctx).verdict).toBe('wrong');
  });
});
