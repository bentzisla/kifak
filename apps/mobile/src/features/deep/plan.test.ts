import type { DeepChapter, Exercise, Lesson } from '@app/content-schema';
import { buildChapterLesson, type PathStep } from '@app/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/data', () => ({ getUnit: () => undefined }));

import { chapterSegments, deepPlans, segmentAt, timeLeft } from './plan';

const pick: Exercise = { kind: 'read_select', prompt: { ar: 'ك', heTranslit: 'כ' }, options: ['a', 'b'], answer: 0 };
const covered: Lesson = { id: 'u03.l1', type: 'frame', newItems: [], reviewItems: [], exercises: [] };
const chapter: DeepChapter = {
  id: 'u03.d1',
  covers: 'u03.l1',
  titleHe: 'פרק',
  minutes: 9,
  steps: [
    { kind: 'scene', bodyHe: 'x' },
    { kind: 'exercise', exercise: pick },
    { kind: 'exercise', exercise: pick },
    { kind: 'insight', move: 'story', titleHe: 't', bodyHe: 'b' },
    { kind: 'exercise', exercise: pick },
  ],
  check: [pick, pick, pick],
};

describe('deep lesson screen helpers', () => {
  it('cuts a chapter into ticks: beats alone, practice runs merged, the check last', () => {
    const segs = chapterSegments(buildChapterLesson(chapter, covered));
    expect(segs.map((s) => s.label)).toEqual(['סצנה', 'תרגול', 'אנקדוטה', 'תרגול', 'בדיקת פרק']);
    expect(segmentAt(segs, 2)).toBe(1);
    expect(segmentAt(segs, 6)).toBe(4);
    expect(segmentAt(segs, -1)).toBe(-1);
  });

  it('plans each length', () => {
    const steps: PathStep[] = [{ kind: 'lesson', lessonId: 'u03.l1' }, { kind: 'lesson', lessonId: 'u03.l2' }];
    const of = (id: string) => ({ ...chapter, covers: id, minutes: 15 });
    const plans = deepPlans(steps, 0, of);
    expect(plans[20].chapters).toHaveLength(1);
    expect(plans[40].chapters).toHaveLength(2);
  });

  it('time left', () => {
    expect(timeLeft(20, 0)).toBe('20:00');
    expect(timeLeft(20, 90_500)).toBe('18:30');
    expect(timeLeft(1, 120_000)).toBe('00:00');
  });
});
