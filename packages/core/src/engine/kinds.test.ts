import { describe, expect, it } from 'vitest';
import { REVIEW_EXCLUDED_KINDS } from '../practice/review';
import { HINT_KINDS, glossHintMode } from '../text/context-gloss';
import { KIND_TRAITS, kindsWhere } from './kinds';
import { EVIDENCE_OF_KIND, SPEAK_KINDS, requeuesWhenWrong } from './session';

const sorted = (s: Iterable<string>) => [...s].sort();

/** The kind sets as they were written by hand before the table (audit ARC-02): the table must reproduce each of them. */
describe('KIND_TRAITS', () => {
  it('has a row for every exercise kind of the schema', () => {
    expect(Object.keys(KIND_TRAITS)).toHaveLength(19);
  });

  it('reproduces the player sets', () => {
    expect(sorted(kindsWhere('autoSubmit'))).toEqual(['dialogue', 'match_pairs', 'say_he_to_ar', 'speak', 'speak_respond', 'story']);
    expect(sorted(kindsWhere('ownsFooter'))).toEqual(['dialogue', 'story']);
    expect(sorted(kindsWhere('dontKnow'))).toEqual(['listen_type', 'type_ar', 'type_translit']);
    expect(sorted(kindsWhere('card'))).toEqual(['grammar_tip', 'intro_card', 'tip_card']);
  });

  it('reproduces the engine and practice sets', () => {
    expect(sorted(SPEAK_KINDS)).toEqual(['speak', 'speak_respond']);
    expect(sorted(kindsWhere('needs', (n) => n === 'listening'))).toEqual(['listen_select', 'listen_type']);
    expect(sorted(kindsWhere('spoken'))).toEqual(['say_he_to_ar', 'speak', 'speak_respond']);
    expect(sorted(REVIEW_EXCLUDED_KINDS)).toEqual(['dialogue', 'grammar_tip', 'intro_card', 'speak', 'story', 'tip_card', 'type_translit']);
    expect(sorted(kindsWhere('leechStart'))).toEqual(['fill_gap', 'listen_select', 'match_pairs', 'read_select', 'tile_build_he', 'translate_select', 'what_would_you_say']);
    expect(sorted(HINT_KINDS)).toEqual(['dialogue', 'fill_gap', 'listen_select', 'read_select', 'say_he_to_ar', 'tile_build', 'tile_build_he', 'translate_select', 'type_ar', 'what_would_you_say']);
    expect(glossHintMode('fill_gap', false)).toBe('items');
    expect(glossHintMode('tile_build_he', false)).toBe('exercise');
    expect(glossHintMode('story', false)).toBe('none');
    expect(sorted(Object.keys(KIND_TRAITS).filter((k) => !requeuesWhenWrong(k as never)))).toEqual(['dialogue', 'match_pairs', 'story']);
  });

  it('reproduces the evidence of each kind (ADR 0019 §3)', () => {
    const by = (e: string) => sorted(Object.entries(EVIDENCE_OF_KIND).filter(([, v]) => v === e).map(([k]) => k));
    expect(by('recognition')).toEqual(['fill_gap', 'listen_select', 'match_pairs', 'read_select', 'tile_build_he', 'translate_select', 'what_would_you_say']);
    expect(by('repetition')).toEqual(['speak', 'type_translit']);
  });
});
