import { describe, expect, it } from 'vitest';

import type { Exercise, LexiconItem } from '@app/content-schema';

import { answerCardLabel, FEEDBACK_BODY_MAX, feedbackBodyMaxHeight, listenMeaning, WORD_CHANGE_LINES_MAX, wordChangeLines } from './feedbackLayout';

describe('feedbackBodyMaxHeight', () => {
  it('leaves most of a small phone to the exercise and its revealed translation', () => {
    expect(feedbackBodyMaxHeight(640)).toBe(192);
  });
  it('never exceeds the old fixed cap, and falls back to it on a bad size', () => {
    expect(feedbackBodyMaxHeight(1400)).toBe(FEEDBACK_BODY_MAX);
    expect(feedbackBodyMaxHeight(0)).toBe(FEEDBACK_BODY_MAX);
    expect(feedbackBodyMaxHeight(NaN)).toBe(FEEDBACK_BODY_MAX);
  });
});

describe('answerCardLabel', () => {
  it('shows the answer after a wrong answer, and after an almost one without diff cards', () => {
    expect(answerCardLabel({ kind: 'type_ar', verdict: 'wrong' })).toBe('התשובה הנכונה');
    expect(answerCardLabel({ kind: 'type_ar', verdict: 'almost', answerKind: 'typed' })).toBeNull();
    expect(answerCardLabel({ kind: 'speak', verdict: 'almost', answerKind: 'stt' })).toBe('התשובה הנכונה');
  });
  it('D4: always shows the model answer after a correct speak_respond', () => {
    expect(answerCardLabel({ kind: 'speak_respond', verdict: 'correct', answerKind: 'self', expectedCount: 1 })).toBe('התשובה הנכונה');
    expect(answerCardLabel({ kind: 'speak_respond', verdict: 'correct', answerKind: 'self', expectedCount: 3 })).toBe('תשובה אפשרית');
    expect(answerCardLabel({ kind: 'speak_respond', verdict: 'correct', answerKind: 'stt', expectedCount: 3, matched: 1 })).toBe('התשובה הנכונה');
    expect(answerCardLabel({ kind: 'speak_respond', verdict: 'correct', skipped: true })).toBeNull();
  });
  it('shows nothing for other correct answers, match_pairs or a dialogue', () => {
    expect(answerCardLabel({ kind: 'type_ar', verdict: 'correct' })).toBeNull();
    expect(answerCardLabel({ kind: 'match_pairs', verdict: 'wrong' })).toBeNull();
    expect(answerCardLabel({ kind: 'dialogue', verdict: 'wrong' })).toBeNull();
  });
});

describe('listenMeaning', () => {
  const lexicon = {
    'w.hon': { id: 'w.hon', kind: 'word', text: { ar: 'هون', heTranslit: 'הוֹן' }, he: ['פה'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' },
  } as Record<string, LexiconItem>;

  it('shows the authored meaning of a text audio', () => {
    const ex: Exercise = { kind: 'listen_type', audio: { ar: 'أحيانا بغنّي', heTranslit: 'אַחְיַאנַן בַּע\'ַנִּי' }, answers: ['أحيانا بغنّي'], meaningHe: 'לפעמים אני {שר|שרה}' };
    expect(listenMeaning(ex, lexicon)).toBe('לפעמים אני {שר|שרה}');
  });

  it("falls back to an item audio's own meaning", () => {
    expect(listenMeaning({ kind: 'listen_type', audio: 'w.hon', answers: ['هون'] }, lexicon)).toBe('פה');
  });

  it('is undefined for other kinds', () => {
    expect(listenMeaning({ kind: 'type_translit', prompt: 'w.hon', answers: ['הון'] } as never, lexicon)).toBeUndefined();
  });
});

describe('wordChangeLines', () => {
  it('names the word written instead of the answer word, and the change of number', () => {
    expect(
      wordChangeLines([
        { type: 'same', typed: 'كل', expected: 'كلّ' },
        { type: 'changed', typed: 'وانت', expected: 'وإنتو', addressNumber: 'sg' },
      ]),
    ).toEqual(['כתבת {ar:وانت} במקום {ar:وإنتو}', '{ar:وانت} פונה לאדם אחד, וכאן פונים לכמה אנשים']);
  });

  it('lists missing and extra words; a transliteration word is bold', () => {
    expect(wordChangeLines([{ type: 'missing', expected: 'بدون' }, { type: 'extra', typed: 'כְּתִיר' }])).toEqual([
      'חסרה המילה {ar:بدون}',
      'המילה {b:כְּתִיר} מיותרת',
    ]);
  });

  it('says a word split in two is one word, and two words run together are two (learner report 2026-12-20)', () => {
    expect(wordChangeLines([{ type: 'split', typed: 'اربع مية', expected: 'أربعمية' }])).toEqual(['{ar:أربعمية} נכתבת כמילה אחת, בלי רווח']);
    expect(wordChangeLines([{ type: 'joined', typed: 'מַאבְּחִבּ', expected: 'מַא בְּחִבּ' }, { type: 'same', typed: 'אִלְקַהְוֶה', expected: 'אִלְקַהְוֶה' }])).toEqual([
      '{b:מַא בְּחִבּ} נכתבות כשתי מילים, עם רווח ביניהן',
    ]);
  });

  it('tells a moved word once, as right but out of place (learner report 2026-12-27)', () => {
    expect(wordChangeLines([{ type: 'extra', typed: 'العلبة', moved: true }, { type: 'missing', expected: 'العلبة', moved: true }], 'בחרת')).toEqual([
      'המילה {ar:العلبة} נכונה, אבל לא במקום הזה במשפט',
    ]);
  });

  it('says nothing when nothing changed or too much changed', () => {
    expect(wordChangeLines(undefined)).toEqual([]);
    expect(wordChangeLines([{ type: 'same', typed: 'a', expected: 'a' }])).toEqual([]);
    const many = Array.from({ length: WORD_CHANGE_LINES_MAX + 1 }, () => ({ type: 'missing' as const, expected: 'و' }));
    expect(wordChangeLines(many)).toEqual([]);
  });
});
