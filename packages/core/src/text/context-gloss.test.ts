import type { Exercise, LexiconItem } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { arabicTapGloss, glossHintable, hebrewPromptArabic, hebrewTapGloss } from './context-gloss';
import { glossConcealFor } from './word-gloss';

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text' | 'he'>): LexiconItem {
  return { kind: 'word', audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}

const bashtghil = item({ id: 'c.bashtghil', kind: 'chunk', text: { ar: 'بشتغل', heTranslit: 'בַּשְׁתְעֵ\'ל' }, he: ['אני {עובד|עובדת}'] });
const kunt = item({ id: 'w.kunt', text: { ar: 'كنت', heTranslit: 'כֻּנְת' }, he: ['הייתי'] });
const kuntBashtghil = item({
  id: 'c.kunt_bashtghil',
  kind: 'chunk',
  text: { ar: 'كنت بشتغل', heTranslit: 'כֻּנְת בַּשְׁתְעֵ\'ל' },
  he: ['{הייתי עובד|הייתי עובדת}'],
});
const hon = item({ id: 'w.hon', text: { ar: 'هون', heTranslit: 'הוֹן' }, he: ['פה'] });
const bib3at = item({ id: 'c.bib3at', kind: 'chunk', text: { ar: 'ببعت', heTranslit: 'בִּבְּעַת' }, he: ['אני {שולח|שולחת}'] });
const mashi = item({ id: 'c.mashi_elhal', kind: 'chunk', text: { ar: 'ماشي الحال', heTranslit: 'מַאשִי אִלְחַאל' }, he: ['הולך, סבבה', 'הולך'] });
const raayeh = item({ id: 'w.raayeh', text: { ar: 'رايح', heTranslit: 'רַאיֵח' }, he: ['הולך'] });
const risale = item({ id: 'w.risale', text: { ar: 'رسالة', heTranslit: 'רִסַאלֶה' }, he: ['הודעה'] });

const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [bashtghil, kunt, kuntBashtghil, hon, bib3at, mashi, raayeh, risale].map((i) => [i.id, i]),
);
const all = new Set(Object.keys(lexicon));
const words = (s: string) => s.split(/\s+/).filter(Boolean);

describe('arabicTapGloss (ADR 0020 §1)', () => {
  it('shows the chunk the word belongs to, and the word alone under it', () => {
    const g = arabicTapGloss({ words: words('كنت بشتغل هون.'), index: 1, lexicon, introducedIds: all });
    expect(g?.phrase).toMatchObject({ ar: 'كنت بشتغل', he: 'הייתי עובד', itemId: 'c.kunt_bashtghil' });
    expect(g?.span).toEqual({ from: 0, to: 1 });
    expect(g?.words.map((w) => w.he)).toEqual(['אני עובד']);
    expect(g?.hint).toBe(false);
  });

  it('a word outside every phrase has only its own meaning', () => {
    const g = arabicTapGloss({ words: words('كنت بشتغل هون.'), index: 2, lexicon, introducedIds: all });
    expect(g?.phrase).toBeUndefined();
    expect(g?.words.map((w) => w.he)).toEqual(['פה']);
  });

  it('a chunk not introduced yet is no phrase', () => {
    const ids = new Set(all);
    ids.delete('c.kunt_bashtghil');
    const g = arabicTapGloss({ words: words('كنت بشتغل هون.'), index: 1, lexicon, introducedIds: ids, gender: 'f' });
    expect(g?.phrase).toBeUndefined();
    expect(g?.words.map((w) => w.he)).toEqual(['אני עובדת']);
  });

  it('an authored span wins over the lexicon phrase', () => {
    const g = arabicTapGloss({
      words: words('كنت بشتغل هون.'),
      index: 2,
      spans: [{ ar: 'كنت بشتغل هون', he: '{עבדתי|עבדתי} פה פעם' }],
      lexicon,
      introducedIds: all,
    });
    expect(g?.phrase).toMatchObject({ ar: 'كنت بشتغل هون.', he: 'עבדתי פה פעם' });
    expect(g?.span).toEqual({ from: 0, to: 2 });
  });

  it('a one-word authored span replaces the dictionary meaning of that word', () => {
    const g = arabicTapGloss({ words: words('كان بيشتغل هون'), index: 2, spans: [{ ar: 'هون', he: 'כאן, בעיר הזאת' }], lexicon, introducedIds: all });
    expect(g?.phrase).toBeUndefined();
    expect(g?.words.map((w) => w.he)).toEqual(['כאן, בעיר הזאת']);
  });

  it('an unknown word gives nothing', () => {
    expect(arabicTapGloss({ words: words('شو هاد'), index: 0, lexicon, introducedIds: all })).toBeUndefined();
  });
});

describe('hints (ADR 0020 §2)', () => {
  const readSelect: Exercise = {
    kind: 'read_select',
    prompt: { ar: 'كنت بشتغل هون.', heTranslit: 'x' },
    options: ['עבדתי פה', 'אני עובד פה'],
    answer: 0,
  } as Exercise;

  it('only a few kinds have hints, and only before the check', () => {
    expect(glossHintable('read_select', false)).toBe(true);
    expect(glossHintable('read_select', true)).toBe(false);
    expect(glossHintable('intro_card', false)).toBe(false);
    expect(glossHintable('dialogue', false)).toBe(false);
  });

  it('a phrase in a recognition exercise is a hint; a single word that is not the answer is not', () => {
    const conceal = glossConcealFor(readSelect, 'm');
    const phrase = arabicTapGloss({ words: words('كنت بشتغل هون.'), index: 0, lexicon, introducedIds: all, conceal, hintable: true });
    expect(phrase?.hint).toBe(true);
    const word = arabicTapGloss({ words: words('كنت بشتغل هون.'), index: 2, lexicon, introducedIds: all, conceal, hintable: true });
    expect(word?.hint).toBe(false);
  });

  it('the concealed answer is given as a hint instead of being withheld', () => {
    const ex = { kind: 'read_select', prompt: { ar: 'هون', heTranslit: 'הוֹן' }, options: ['פה', 'שם'], answer: 0 } as Exercise;
    const conceal = glossConcealFor(ex, 'm');
    expect(arabicTapGloss({ words: ['هون'], index: 0, lexicon, introducedIds: all, conceal })).toBeUndefined();
    const hint = arabicTapGloss({ words: ['هون'], index: 0, lexicon, introducedIds: all, conceal, hintable: true });
    expect(hint).toMatchObject({ hint: true, words: [{ he: 'פה' }] });
  });
});

describe('hebrewTapGloss (ADR 0020 §1)', () => {
  const translate = {
    kind: 'translate_select',
    promptHe: 'אני {שולח|שולחת}',
    options: [
      { ar: 'ببعت', heTranslit: 'בִּבְּעַת' },
      { ar: 'رسالة', heTranslit: 'רִסַאלֶה' },
    ],
    answer: 0,
  } as Exercise;

  it('opens the Arabic of the answer whose meaning holds the word (u19.l3), as a hint', () => {
    const conceal = glossConcealFor(translate, 'm');
    const answerArabic = hebrewPromptArabic(translate, 'm');
    const args = { words: ['אני', 'שולח'], index: 1, lexicon, introducedIds: all, conceal, answerArabic };
    expect(hebrewTapGloss(args)).toBeUndefined();
    expect(hebrewTapGloss({ ...args, hintable: true })).toMatchObject({ hint: true, words: [{ ar: 'ببعت', he: 'אני שולח' }], span: { from: 0, to: 1 } });
  });

  it('never opens an item that is not in the answer (u09.l6 "הולך")', () => {
    const ex = { kind: 'tile_build', promptHe: 'אני הולך', answer: { ar: 'أنا رايح', heTranslit: 'x' }, distractors: [] } as unknown as Exercise;
    const g = hebrewTapGloss({ words: ['אני', 'הולך'], index: 1, lexicon, introducedIds: all, answerArabic: hebrewPromptArabic(ex, 'm') });
    expect(g?.words.map((w) => w.ar)).toEqual(['رايح']);
  });

  it('a word the answer has no item for gives nothing', () => {
    expect(hebrewTapGloss({ words: ['שלום'], index: 0, lexicon, introducedIds: all, answerArabic: ['رايح'] })).toBeUndefined();
  });

  it('without an Arabic counterpart the exact-meaning lookup is used', () => {
    expect(hebrewTapGloss({ words: ['הודעה'], index: 0, lexicon, introducedIds: all, answerArabic: [] })?.words[0]?.ar).toBe('رسالة');
  });
});
