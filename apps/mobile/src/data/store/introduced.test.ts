import { isReviewableItem, newCard, review, testedItems, type CardJson, type PathStep } from '@app/core';
import type { Exercise } from '@app/content-schema';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, getLesson, lexicon } from '../content';
import { buildReview } from './buildReview';

/*
 * ADR 0019 §4, as a property of the whole course: no review tests an item whose intro card the learner has not seen.
 * In every unit, a learner plays the first two lessons and passes a test-out: the new items of the rest of the unit have
 * cards (tested by the unit test, or `again`) but were never introduced. A review of every card the learner has then
 * shows each such item's intro card before any exercise that tests it, never uses one as a distractor, and records
 * them as introduced (the review lesson's `newItems`).
 */

const steps: PathStep[] = buildPath(false);
const t0 = new Date('2026-05-01T08:00:00Z');
const card = (): CardJson => review(newCard(t0), 'good', t0);
const lessonSteps = steps.flatMap((s, i) => (s.kind === 'lesson' ? [{ lessonId: s.lessonId, index: i }] : []));
const units = [...new Set(lessonSteps.map((s) => s.lessonId.split('.')[0]!))];

/** The Arabic of a generated choice's options, to see which items they show. */
const optionTexts = (e: Exercise): string[] =>
  e.kind === 'translate_select' ? e.options.map((o) => o.ar) : [];

describe('no review tests an item before its intro card (ADR 0019 §4)', () => {
  for (const unit of units) {
    const inUnit = lessonSteps.filter((s) => s.lessonId.startsWith(`${unit}.`));
    if (inUnit.length < 3) continue;
    it(`${unit}: test-out after two lessons`, () => {
      const played = lessonSteps.filter((s) => s.index <= inUnit[1]!.index);
      const skipped = inUnit.slice(2);
      const introducedIds = new Set(played.flatMap((s) => getLesson(s.lessonId)?.newItems ?? []));
      const skippedIds = skipped.flatMap((s) => getLesson(s.lessonId)?.newItems ?? []).filter((id) => !introducedIds.has(id));
      const all = [...introducedIds, ...skippedIds].filter((id) => lexicon[id] && isReviewableItem(lexicon[id]!));
      const cards = Object.fromEntries(all.map((id) => [id, card()]));
      const notIntroduced = new Set(skippedIds.filter((id) => cards[id]));
      // Played lessons are the real ones; the test-out completed the skipped ones too (their steps are done).
      const lessonProgress = Object.fromEntries(played.map((s) => [s.lessonId, { lessonId: s.lessonId, bestAccuracy: 1, completedAt: t0.toISOString() }]));
      const state = { steps, path: { nextIndex: skipped[skipped.length - 1]!.index + 1 }, lessonProgress, introduced: introducedIds } as never;

      // Every not-introduced item first, so the 15 places go to them.
      const items = [...notIntroduced, ...[...introducedIds].filter((id) => cards[id])].slice(0, 15);
      const lesson = buildReview(state, cards, items, t0);
      // An authored exercise of a played lesson may show any option the lesson wrote; only generated ones are checked.
      const authored = new Set(played.flatMap((s) => getLesson(s.lessonId)?.exercises ?? []).map((e) => JSON.stringify(e)));
      const shown = new Set<string>();
      for (const e of lesson.exercises) {
        if (e.kind === 'intro_card') {
          shown.add(e.item);
          continue;
        }
        for (const id of testedItems(e, lexicon)) {
          if (notIntroduced.has(id)) expect(shown.has(id), `${unit}: ${id} tested before its intro card (${e.kind})`).toBe(true);
        }
        for (const ar of authored.has(JSON.stringify(e)) ? [] : optionTexts(e)) {
          // Two items can share one Arabic text (كتبت is c.katabt and c.katbat): only a text no introduced item has counts.
          if ([...introducedIds].some((id) => lexicon[id]?.text.ar === ar)) continue;
          const asOption = [...notIntroduced].filter((id) => !testedItems(e, lexicon).includes(id) && lexicon[id]!.text.ar === ar);
          expect(asOption, `${unit}: never-introduced item used as a distractor`).toEqual([]);
        }
      }
      for (const id of notIntroduced) if (items.includes(id) && [...shown].includes(id)) expect(lesson.newItems).toContain(id);
    });
  }
});
