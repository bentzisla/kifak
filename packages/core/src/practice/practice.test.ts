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

describe('buildReviewLesson with a restricted lesson list and learned items', () => {
  // A learner who has played the first two u01 lessons only.
  const played = u01.slice(0, 2);
  const learned = new Set(played.flatMap((l) => l.newItems));
  const items = [...learned].slice(0, 12);
  const playedExercises = new Set<unknown>(played.flatMap((l) => l.exercises));
  const restricted = buildReviewLesson({ items, lessons: played, lexicon, seedOrNow: '2026-01-01', learned });

  it('only uses exercises of the given lessons', () => {
    expect(restricted.exercises.length).toBeGreaterThan(0);
    for (const e of restricted.exercises) expect(playedExercises.has(e)).toBe(true);
  });

  it('never tests an item outside the learned set, even when every lesson is offered', () => {
    const all = buildReviewLesson({ items, lessons, lexicon, seedOrNow: '2026-01-01', learned });
    expect(all.exercises.length).toBeGreaterThan(0);
    for (const e of all.exercises) {
      for (const t of testedItems(e, lexicon)) expect(learned.has(t)).toBe(true);
    }
  });

  it('the learned filter changes the outcome when the lessons would test unlearned items', () => {
    const unrestricted = buildReviewLesson({ items, lessons, lexicon, seedOrNow: '2026-01-01' });
    const leaks = unrestricted.exercises.filter((e) => testedItems(e, lexicon).some((t) => !learned.has(t)));
    expect(leaks.length).toBeGreaterThan(0);
  });

  it('is unchanged when learned is omitted or covers everything', () => {
    const base = build(items);
    expect(buildReviewLesson({ items, lessons, lexicon, seedOrNow: '2026-01-01', learned: undefined })).toEqual(base);
    expect(
      buildReviewLesson({ items, lessons, lexicon, seedOrNow: '2026-01-01', learned: new Set(Object.keys(lexicon)) }),
    ).toEqual(base);
  });

  it('is deterministic', () => {
    expect(buildReviewLesson({ items, lessons: played, lexicon, seedOrNow: '2026-01-01', learned })).toEqual(restricted);
  });
});

describe('pickExtraPracticeItems', () => {
  it('returns the weakest first', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const mk = (id: string, stability: number) => ({ itemId: id, card: { ...newCard(now), stability } });
    const out = pickExtraPracticeItems([mk('a', 5), mk('b', 1), mk('c', 3)], 2);
    expect(out.map((x) => x.itemId)).toEqual(['b', 'c']);
  });

  describe('with importance (ADR 0008 §2)', () => {
    const now = new Date('2026-06-01T08:00:00Z');
    const DAY = 86_400_000;
    /** A learned card with the given stability, reviewed `ago` days before `now`. Nothing here is due. */
    const learned = (itemId: string, stability: number, ago: number) => {
      const last = new Date(now.getTime() - ago * DAY);
      return {
        itemId,
        card: {
          ...newCard(last),
          state: 2,
          stability,
          reps: 4,
          last_review: last.toISOString(),
          due: new Date(last.getTime() + stability * 4 * DAY).toISOString(),
        },
      };
    };
    const tiers: Record<string, 1 | 2 | 3 | 4 | 5> = { core: 1, mid: 3, rare: 5 };
    const importanceOf = (id: string) => tiers[id] ?? 3;

    it('ranks every learned item by w x (1 - R), not by stability', () => {
      // Stability order is rare < mid < core (weakest first today); with weights the core word comes first.
      const states = [learned('core', 30, 20), learned('mid', 8, 5), learned('rare', 3, 4)];
      expect(pickExtraPracticeItems(states, 10).map((s) => s.itemId)).toEqual(['rare', 'mid', 'core']);
      const out = pickExtraPracticeItems(states, 10, { importanceOf, now });
      expect(out.map((s) => s.itemId)).toEqual(['core', 'mid', 'rare']);
    });
    it('respects the limit, never returns more than 15 and does not touch the input', () => {
      const states = Array.from({ length: 30 }, (_, i) => learned(`i${String(i).padStart(2, '0')}`, 10, i + 1));
      const before = JSON.stringify(states);
      const opts = { importanceOf: () => 3 as const, now };
      expect(pickExtraPracticeItems(states, 4, opts)).toHaveLength(4);
      expect(pickExtraPracticeItems(states, 99, opts)).toHaveLength(15);
      expect(pickExtraPracticeItems(states, undefined, opts)).toHaveLength(10);
      // Equal tiers: the most forgotten (longest ago) first.
      expect(pickExtraPracticeItems(states, 2, opts).map((s) => s.itemId)).toEqual(['i29', 'i28']);
      expect(JSON.stringify(states)).toBe(before);
    });
    it('breaks ties by earlier due, then itemId', () => {
      const a = learned('b', 10, 5);
      const b = learned('a', 10, 5);
      const c = { ...learned('c', 10, 5), card: { ...a.card, due: new Date(Date.parse(a.card.due) - DAY).toISOString() } };
      const out = pickExtraPracticeItems([a, b, c], 10, { importanceOf: () => 3, now });
      expect(out.map((s) => s.itemId)).toEqual(['c', 'a', 'b']);
    });
    it('without options it is unchanged', () => {
      const states = [learned('core', 30, 20), learned('mid', 8, 5), learned('rare', 3, 4)];
      expect(pickExtraPracticeItems(states)).toEqual(pickExtraPracticeItems(states, 10, undefined));
      expect(pickExtraPracticeItems(states).map((s) => s.itemId)).toEqual(['rare', 'mid', 'core']);
    });
  });
});
