import type { CourseBundle, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { newCard, review, type CardJson, type PathStep } from '@app/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

/*
 * ADR 0035 §3: a review knows the course's extension lessons. A small course stands in for the real one: its unit has two
 * path lessons and one extension lesson, and وصل is "arrived" on the path (a verb form with no item of its own) and
 * "a receipt" in the extension lesson (u50 of the real course).
 */
const { synthetic, doorAndArrived } = vi.hoisted(() => {
  const word = (id: string, ar: string, he: string, introducedIn: string): LexiconItem => ({
    id,
    kind: 'word',
    text: { ar, heTranslit: ar },
    he: [he],
    audio: [],
    introducedIn,
    reviewStatus: 'draft',
  });
  const doorAndArrived: Exercise = {
    kind: 'match_pairs',
    pairs: [
      { ar: { ar: 'باب', heTranslit: 'בַּאבּ' }, he: 'דלת' },
      { ar: { ar: 'وصل', heTranslit: 'וִצֵל' }, he: 'הגיע' },
    ],
  };
  const l1: Lesson = { id: 'u02.l1', type: 'intro', newItems: ['w.door'], reviewItems: [], exercises: [{ kind: 'intro_card', item: 'w.door' }] };
  const l2: Lesson = { id: 'u02.l2', type: 'frame', newItems: [], reviewItems: ['w.door'], exercises: [doorAndArrived] };
  const l3: Lesson = { id: 'u02.l3', type: 'intro', newItems: ['w.receipt'], reviewItems: [], exercises: [{ kind: 'intro_card', item: 'w.receipt' }] };
  const lexicon = Object.fromEntries([word('w.door', 'باب', 'דלת', 'u02.l1'), word('w.receipt', 'وصل', 'קבלה', 'u02.l3')].map((i) => [i.id, i]));
  const synthetic: CourseBundle = {
    version: 't',
    course: {
      id: 't',
      titleHe: 't',
      uiLocale: 'he',
      targetLocale: 'ar',
      version: 't',
      enabledExerciseKinds: ['intro_card', 'match_pairs', 'translate_select', 'listen_select', 'type_translit', 'type_ar'],
      sections: [{ id: 1, titleHe: 's', units: [{ id: 'u02', titleHe: 'u02' }] }],
    },
    characters: [],
    lexicon,
    units: [{ id: 'u02', section: 1, titleHe: 'u02', goalHe: '', frames: [], newItems: [], lessons: ['l1', 'l2'], extras: ['l3'], lessonsData: [l1, l2], extrasData: [l3] }],
  };
  return { synthetic, doorAndArrived };
});

vi.mock('../content', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../content')>()),
  course: synthetic,
  lexicon: synthetic.lexicon,
}));

import { buildReview } from './buildReview';

const t0 = new Date('2026-12-01T08:00:00Z');
const steps: PathStep[] = [
  { kind: 'lesson', lessonId: 'u02.l1' },
  { kind: 'lesson', lessonId: 'u02.l2' },
];
/** Both path lessons were played; the extension lesson was not. */
const pathOnly = { steps, path: { nextIndex: 2 } as never, lessonProgress: {} };
const cards: Record<string, CardJson> = { 'w.door': review(newCard(t0), 'good', t0) };

describe('buildReview and extension lessons', () => {
  it('reviews a path word with the path exercise that also holds the Arabic of an extension word the learner never learned', () => {
    expect(buildReview(pathOnly, cards, ['w.door'], t0).exercises).toContainEqual(doorAndArrived);
  });
});
