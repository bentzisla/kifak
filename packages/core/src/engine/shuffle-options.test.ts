import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson } from '@app/content-schema';
import {
  advance,
  checkAnswer,
  createSession,
  current,
  presentChoices,
  presentationSeed,
  submit,
  type AnswerContext,
} from './index';

/* QA-01: authored choice options are shown in a seeded order per showing; the answer index follows them. */

const ar = (text: string) => ({ ar: text, heTranslit: text });
const ctx: AnswerContext = { addressGender: 'm', lexicon: {} };
const open = { skipSpeaking: false, skipListening: false };

const listen: Exercise = { kind: 'listen_select', prompt: ar('مرحبا'), options: ['שלום', 'תודה', 'כן', 'לא'], answer: 0 };
const translate: Exercise = { kind: 'translate_select', promptHe: 'שלום', options: [ar('مرحبا'), ar('شكرا'), ar('آه'), ar('لأ')], answer: 0 };
const gap: Exercise = { kind: 'fill_gap', sentence: ar('ما فهمت'), gapIndex: 0, options: ['ما', 'مش', 'لأ'], answer: 0, meaningHe: 'x' };
const dialogue: Exercise = {
  kind: 'dialogue',
  lines: [
    { speaker: 'sami', text: ar('كيفك؟') },
    { speaker: 'user', text: ar('منيح'), userTask: 'select', options: [ar('منيح'), ar('شكرا'), ar('لأ')], answer: 0 },
  ],
} as Exercise;
const story: Exercise = {
  kind: 'story',
  titleHe: 'x',
  sceneHe: 'x',
  lines: [{ speaker: 'sami', text: ar('مرحبا'), check: { kind: 'meaning', questionHe: 'מה?', optionsHe: ['שלום', 'תודה', 'לא'], answer: 0 } }],
} as unknown as Exercise;

const optionText = (o: string | { ar: string }) => (typeof o === 'string' ? o : o.ar);

describe('presentChoices', () => {
  it('keeps the options, and `answer` still points at the same option', () => {
    for (const ex of [listen, translate, gap]) {
      const e = ex as Extract<Exercise, { options: unknown[]; answer: number }>;
      for (let seed = 0; seed < 20; seed++) {
        const p = presentChoices(ex, seed) as typeof e;
        expect([...p.options].map(optionText).sort()).toEqual([...e.options].map(optionText).sort());
        expect(optionText(p.options[p.answer]!)).toBe(optionText(e.options[e.answer]!));
      }
    }
  });

  it('puts the right answer in every position over many seeds, near evenly', () => {
    const counts = [0, 0, 0, 0];
    for (let seed = 0; seed < 400; seed++) counts[(presentChoices(listen, presentationSeed(seed, 0, 0)) as typeof listen & { answer: number }).answer]!++;
    for (const n of counts) expect(n).toBeGreaterThan(60);
  });

  it('shuffles dialogue select lines and story meaning checks', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      const d = presentChoices(dialogue, seed) as Extract<Exercise, { kind: 'dialogue' }>;
      const line = d.lines[1]!;
      expect(line.options![line.answer!]!.ar).toBe('منيح');
      seen.add(line.answer!);
      const s = presentChoices(story, seed) as Extract<Exercise, { kind: 'story' }>;
      const check = s.lines[0]!.check as { optionsHe: string[]; answer: number };
      expect(check.optionsHe[check.answer]).toBe('שלום');
    }
    expect(seen.size).toBe(3);
  });

  it('leaves other kinds alone', () => {
    const typed: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['مرحبا'] };
    expect(presentChoices(typed, 7)).toBe(typed);
  });
});

describe('the session', () => {
  const lesson: Lesson = { id: 't.l1', type: 'frame', newItems: [], reviewItems: [], exercises: [listen] };

  it('without a seed shows the options as authored', () => {
    expect(current(createSession(lesson, open))!.exercise).toBe(listen);
  });

  it('with a seed the shown exercise and the check agree', () => {
    for (let seed = 0; seed < 10; seed++) {
      const s = createSession(lesson, open, { seed });
      const shown = current(s)!.exercise as typeof listen & { answer: number; options: string[] };
      expect(shown.options[shown.answer]).toBe('שלום');
      expect(submit(s, { kind: 'choice', index: shown.answer }, ctx).result.verdict).toBe('correct');
      expect(checkAnswer(shown, { kind: 'choice', index: (shown.answer + 1) % 4 }, ctx).verdict).toBe('wrong');
    }
  });

  it('a re-queued exercise comes back in a new order, and the order holds while its feedback is shown', () => {
    // Over a few seeds, at least one retry must differ from its first showing.
    let moved = false;
    for (let seed = 0; seed < 10; seed++) {
      let s = createSession(lesson, open, { seed });
      const first = current(s)!.exercise as typeof listen & { options: string[]; answer: number };
      s = submit(s, { kind: 'choice', index: (first.answer + 1) % 4 }, ctx).state;
      expect(current(s)!.exercise).toBe(first); // feedback phase: unchanged
      s = advance(s);
      const retry = current(s)!;
      expect(retry.isRetry).toBe(true);
      const again = retry.exercise as typeof first;
      expect(again.options[again.answer]).toBe('שלום');
      if (again.options.join() !== first.options.join()) moved = true;
      expect(submit(s, { kind: 'choice', index: again.answer }, ctx).result.verdict).toBe('correct');
    }
    expect(moved).toBe(true);
  });
});
