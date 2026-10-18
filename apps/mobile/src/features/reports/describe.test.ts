import type { ArText, Exercise, LexiconItem } from '@app/content-schema';
import type { Answer } from '@app/core';
import { describe, expect, it } from 'vitest';

import { describeAnswer, describeExercise, plainHe } from './describe';

const ar = (text: string, he = 'x'): ArText => ({ ar: text, heTranslit: he });
const lexicon = {
  'w.salam': { id: 'w.salam', kind: 'word', text: ar('سلام', 'סלאם'), he: ['שלום'] } as unknown as LexiconItem,
};

/** One example of every kind in content/course.yaml `enabledExerciseKinds`. */
const EXAMPLES: Exercise[] = [
  { kind: 'intro_card', item: 'w.salam' },
  { kind: 'grammar_tip' },
  { kind: 'tip_card', titleHe: 'כותרת', bodyHe: 'גוף' },
  { kind: 'listen_select', prompt: 'w.salam', options: ['שלום', 'להתראות'], answer: 0 },
  { kind: 'read_select', prompt: ar('مرحبا'), options: ['שלום', 'להתראות'], answer: 0 },
  { kind: 'translate_select', promptHe: 'איך אומרים שלום?', options: [ar('مرحبا'), ar('سلام')], answer: 0 },
  { kind: 'tile_build', promptHe: 'אמרו שלום', answer: ar('مرحبا كيفك'), distractors: ['شكرا'] },
  { kind: 'tile_build_he', prompt: ar('مرحبا'), answerHe: 'שלום', distractorsHe: ['להתראות'] },
  { kind: 'type_ar', promptHe: 'כתבו שלום', answers: ['مرحبا', 'سلام'] },
  { kind: 'type_translit', prompt: ar('مرحبا'), answers: ['מרחבא'] },
  { kind: 'listen_type', audio: ar('مرحبا'), answers: ['مرحبا'] },
  { kind: 'match_pairs', pairs: [{ ar: ar('مرحبا'), he: 'שלום' }, { ar: ar('شكرا'), he: 'תודה' }] },
  { kind: 'fill_gap', sentence: ar('انا ___ من فلسطين'), gapIndex: 1, options: ['من', 'في'], answer: 0, meaningHe: 'אני מפלסטין' },
  { kind: 'speak', target: ar('مرحبا'), promptHe: 'אמרו שלום' },
  { kind: 'speak_respond', questionAudio: ar('كيفك'), expected: [ar('منيح')], promptHe: 'ענו' },
  { kind: 'say_he_to_ar', promptHe: 'איך אומרים שלום?', target: ar('مرحبا'), alsoAccept: [ar('سلام')] },
  { kind: 'what_would_you_say', situationHe: 'פוגשים חבר', options: [ar('مرحبا'), ar('مع السلامة')], answer: 0 },
  {
    kind: 'dialogue',
    lines: [
      { speaker: 'sami', text: ar('مرحبا') },
      { speaker: 'user', text: ar('اهلا'), userTask: 'speak' },
    ],
  },
];

describe('describeExercise', () => {
  it('covers every exercise kind with a non-empty line that fits a report', () => {
    for (const ex of EXAMPLES) {
      const text = describeExercise(ex, 'm', { lexicon });
      expect(text.length, ex.kind).toBeGreaterThan(0);
      expect(text.length, ex.kind).toBeLessThanOrEqual(300);
    }
  });

  it('names the Arabic and the Hebrew of the question', () => {
    expect(describeExercise(EXAMPLES[3]!, 'm', { lexicon })).toContain('سلام'); // an ItemId prompt is looked up
    expect(describeExercise(EXAMPLES[4]!, 'm')).toContain('مرحبا');
    expect(describeExercise(EXAMPLES[5]!, 'm')).toContain('איך אומרים שלום?');
    expect(describeExercise(EXAMPLES[8]!, 'm')).toContain('כתבו שלום');
  });

  it('lists the options of a choice, marks the authored correct one and the learner\'s pick', () => {
    const text = describeExercise(EXAMPLES[3]!, 'm', { lexicon, answer: { kind: 'choice', index: 1 } });
    expect(text).toContain('1. שלום ✓');
    expect(text).toContain('2. להתראות ◀');
    expect(text).not.toContain('1. שלום ◀');
  });

  it('marks both on one option when the learner picked the correct one', () => {
    const text = describeExercise(EXAMPLES[3]!, 'm', { lexicon, answer: { kind: 'choice', index: 0 } });
    expect(text).toContain('1. שלום ✓◀');
  });

  it('say_he_to_ar: the Hebrew meaning and every accepted Arabic answer', () => {
    const text = describeExercise({ kind: 'say_he_to_ar', promptHe: 'איך אומרים שלום?', target: ar('مرحبا'), alsoAccept: [ar('سلام')] }, 'm');
    expect(text).toContain('איך אומרים שלום?');
    expect(text).toContain('✓ مرحبا / سلام');
  });

  it('shows the accepted answers of a typing exercise', () => {
    expect(describeExercise(EXAMPLES[8]!, 'm')).toContain('✓ مرحبا / سلام');
  });

  it('resolves the addressee gender', () => {
    const ex: Exercise = {
      kind: 'translate_select',
      promptHe: 'x',
      options: [{ ar: 'اشرب', heTranslit: 'a', byGender: { f: { ar: 'اشربي', heTranslit: 'b' } } }, ar('لا')],
      answer: 0,
    };
    expect(describeExercise(ex, 'f')).toContain('اشربي');
    expect(describeExercise(ex, 'm')).toContain('اشرب');
  });

  it('strips the Hebrew markup', () => {
    expect(plainHe('אמרו {ar:يا} {b:שם}')).toBe('אמרו يا שם');
    const ex: Exercise = { kind: 'type_ar', promptHe: 'אמרו {ar:يا} {b:שם}', answers: ['يا'] };
    expect(describeExercise(ex, 'm')).not.toContain('{');
  });

  it('is cut to 300 characters', () => {
    const long: Exercise = { kind: 'type_ar', promptHe: 'א'.repeat(500), answers: ['يا'] };
    expect(describeExercise(long, 'm').length).toBeLessThanOrEqual(300);
  });
});

describe('describeAnswer', () => {
  it('names the option picked', () => {
    expect(describeAnswer(EXAMPLES[3]!, { kind: 'choice', index: 1 }, 'm')).toBe('2. להתראות');
    expect(describeAnswer(EXAMPLES[5]!, { kind: 'choice', index: 1 }, 'm')).toBe('2. سلام');
    expect(describeAnswer(EXAMPLES[12]!, { kind: 'choice', index: 0 }, 'm')).toBe('1. من');
  });

  it('gives the text a learner typed, the tiles in order, and what was said', () => {
    expect(describeAnswer(EXAMPLES[8]!, { kind: 'typed', text: 'مرحبه', mode: 'ar' }, 'm')).toBe('مرحبه');
    expect(describeAnswer(EXAMPLES[6]!, { kind: 'tiles', tiles: ['كيفك', 'مرحبا'] }, 'm')).toBe('كيفك مرحبا');
    expect(describeAnswer(EXAMPLES[13]!, { kind: 'stt', transcript: 'مرحبا' }, 'm')).toBe('said: مرحبا');
    expect(describeAnswer(EXAMPLES[13]!, { kind: 'self', ok: true }, 'm')).toBe('self: ok');
    expect(describeAnswer(EXAMPLES[13]!, { kind: 'self', ok: false }, 'm')).toBe('self: not ok');
    expect(describeAnswer(EXAMPLES[13]!, { kind: 'skipped' }, 'm')).toBe('skipped');
    expect(describeAnswer(EXAMPLES[8]!, { kind: 'dont_know' }, 'm')).toBe('dont_know');
  });

  it('counts the mistakes of match_pairs and joins the lines of a dialogue', () => {
    expect(describeAnswer(EXAMPLES[11]!, { kind: 'pairs', mistakes: 2 }, 'm')).toBe('pairs: 2 mistakes');
    const lines: Answer = { kind: 'dialogue', lines: [{ kind: 'self', ok: true }, { kind: 'stt', transcript: 'اهلا' }] };
    expect(describeAnswer(EXAMPLES[16]!, lines, 'm')).toBe('self: ok | said: اهلا');
  });

  it('is cut to 300 characters', () => {
    expect(describeAnswer(EXAMPLES[8]!, { kind: 'typed', text: 'ب'.repeat(400), mode: 'ar' }, 'm').length).toBeLessThanOrEqual(300);
  });
});

describe('tips in a report', () => {
  const tip = { titleHe: 'למה {ar:بدي}?', bodyHe: ['שורה ראשונה.', '- פריט אחד', '- פריט {b:שני}'].join('\n') };

  it('a tip_card carries its title and body as plain text', () => {
    const text = describeExercise({ kind: 'tip_card', titleHe: tip.titleHe, bodyHe: tip.bodyHe }, 'm');
    expect(text).toBe('tip: למה بدي? - שורה ראשונה. פריט אחד פריט שני');
  });

  it('a grammar_tip uses the unit tip passed in, and falls back without it', () => {
    expect(describeExercise({ kind: 'grammar_tip' } as Exercise, 'm', { grammarTip: tip })).toContain('grammar tip: למה بدي?');
    expect(describeExercise({ kind: 'grammar_tip' } as Exercise, 'm')).toBe('grammar tip');
  });

  it('cuts a long body to the report limit', () => {
    const text = describeExercise({ kind: 'tip_card', titleHe: 'כותרת', bodyHe: 'מילה '.repeat(200) }, 'm');
    expect(text.length).toBeLessThanOrEqual(300);
    expect(text.endsWith('…')).toBe(true);
  });
});
