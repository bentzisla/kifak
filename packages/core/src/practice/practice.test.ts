import { describe, expect, it } from 'vitest';
import type { CourseBundle, Gender, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { advance, correctAnswerFor, createSession, current, isFinished, isGraded, submit, testedItems } from '../engine';
import { newCard } from '../srs';
import { buildReviewLesson, isReviewLessonId, pickExtraPracticeItems } from './index';

const bundle = course as unknown as CourseBundle;
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);
const u01 = bundle.units.filter((u) => u.id === 'u01').flatMap((u) => u.lessonsData);
const u01Items = [...new Set(u01.flatMap((l) => l.newItems))];
const lexicon = bundle.lexicon;

const build = (items: string[], seed: string | Date = '2026-01-01') =>
  buildReviewLesson({ items, lessons, lexicon, seedOrNow: seed });

describe('buildReviewLesson (real u01 content)', () => {
  const items = u01Items.slice(0, 12);
  const review = build(items);

  it('has the synthetic shape', () => {
    expect(review.id).toBe('review.2026-01-01');
    expect(isReviewLessonId(review.id)).toBe(true);
    expect(review.type).toBe('frame');
    expect(review.newItems).toEqual([]);
    expect(review.reviewItems).toEqual(items);
  });

  it('uses 10-15 allowed exercises that test the picked items', () => {
    expect(review.exercises.length).toBeGreaterThanOrEqual(10);
    expect(review.exercises.length).toBeLessThanOrEqual(15);
    for (const e of review.exercises) {
      expect(['intro_card', 'grammar_tip', 'dialogue']).not.toContain(e.kind);
      expect(testedItems(e, lexicon).some((t) => items.includes(t))).toBe(true);
    }
  });

  it('covers every item that has a usable exercise somewhere', () => {
    const usable = (id: string) =>
      lessons.some((l) =>
        l.exercises.some(
          (e) => !['intro_card', 'grammar_tip', 'dialogue'].includes(e.kind) && testedItems(e, lexicon).includes(id),
        ),
      );
    const covered = (id: string) => review.exercises.some((e) => testedItems(e, lexicon).includes(id));
    for (const id of items.filter(usable)) expect(covered(id)).toBe(true);
  });

  it('is deterministic per seed and varies across seeds', () => {
    expect(build(items)).toEqual(review);
    const other = build(items, '2026-01-02');
    expect(other.id).toBe('review.2026-01-02');
    expect(other.exercises).not.toEqual(review.exercises);
    expect(build(items, new Date('2026-03-04T10:00:00Z')).id).toBe('review.2026-03-04');
  });

  for (const g of ['m', 'f'] as const) {
    it(`every exercise is completable with correctAnswerFor (${g})`, () => {
      const ctx = { addressGender: g as Gender, lexicon };
      let s = createSession(review, { skipSpeaking: false, skipListening: false });
      while (!isFinished(s)) {
        const cur = current(s)!;
        if (isGraded(cur.exercise)) {
          const r = submit(s, correctAnswerFor(cur.exercise, ctx), ctx);
          expect(r.result.verdict).toBe('correct');
          s = r.state;
        }
        s = advance(s);
      }
      expect(s.queue.length).toBe(review.exercises.length);
    });
  }

  it('handles few items and unknown items', () => {
    const small = build(u01Items.slice(0, 2));
    expect(small.exercises.length).toBeGreaterThan(0);
    expect(small.exercises.length).toBeLessThanOrEqual(4 + 2);
    expect(build(['nope.item']).exercises).toEqual([]);
  });
});

describe('pickExtraPracticeItems', () => {
  it('returns the weakest first', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const mk = (id: string, stability: number) => ({ itemId: id, card: { ...newCard(now), stability } });
    const out = pickExtraPracticeItems([mk('a', 5), mk('b', 1), mk('c', 3)], 2);
    expect(out.map((x) => x.itemId)).toEqual(['b', 'c']);
  });
});
