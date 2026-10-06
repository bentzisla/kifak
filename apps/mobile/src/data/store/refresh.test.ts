import { describe, expect, it } from 'vitest';
import { REFRESH_MIN_ITEMS, newCard, review, type CardJson, type PathStep } from '@app/core';

import { course } from '../content';
import { finishedSectionId, sectionRefreshItems } from './refresh';

const sections = course.course.sections.filter((s) => s.id !== 0);
const first = sections[0]!;
const second = sections[1]!;
const lesson = (unitId: string, n: number): PathStep => ({ kind: 'lesson', lessonId: `${unitId}.l${n}` });
const lastUnit = first.units[first.units.length - 1]!.id;
const steps: PathStep[] = [lesson(first.units[0]!.id, 1), lesson(lastUnit, 5), lesson(second.units[0]!.id, 1), lesson(second.units[0]!.id, 2)];

const t0 = new Date('2026-05-01T08:00:00Z');
const learned = (when: Date): CardJson => review(newCard(when), 'good', when);
const cardsOf = (n: number): Record<string, CardJson> => Object.fromEntries(Array.from({ length: n }, (_, i) => [`w.x${i}`, learned(t0)]));
const in20Days = new Date(t0.getTime() + 20 * 86_400_000);

describe('section refresh (ADR 0009 §3)', () => {
  it('a section is finished only at its boundary, and at the end of the path', () => {
    expect(finishedSectionId(steps, 0)).toBeUndefined();
    expect(finishedSectionId(steps, 1)).toBeUndefined();
    expect(finishedSectionId(steps, 2)).toBe(first.id);
    expect(finishedSectionId(steps, 3)).toBeUndefined();
    expect(finishedSectionId(steps, 4)).toBe(second.id);
  });

  it('is required at the boundary when enough items are unused, and never in the middle of a section', () => {
    const state = (nextIndex: number, n: number) => ({ steps, path: { nextIndex }, cards: cardsOf(n), lessonProgress: {} });
    expect(sectionRefreshItems(state(2, REFRESH_MIN_ITEMS), in20Days)).toHaveLength(REFRESH_MIN_ITEMS);
    expect(sectionRefreshItems(state(2, REFRESH_MIN_ITEMS - 1), in20Days)).toEqual([]);
    expect(sectionRefreshItems(state(1, 30), in20Days)).toEqual([]);
    expect(sectionRefreshItems(state(2, 30), t0)).toEqual([]);
  });
});
