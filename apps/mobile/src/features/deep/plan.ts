import type { DeepBeat, DeepChapter, DeepMove } from '@app/content-schema';
import { planDeepLesson, unitIdOfLessonId, type ChapterLesson, type DeepPlan, type PathStep } from '@app/core';

import Constants from 'expo-constants';

import { getUnit } from '@/data';

/** Draft chapters (ADR 0026 §8) are offered only by e2e builds (app.config.js). */
const showDrafts = (Constants.expoConfig?.extra as Record<string, unknown> | undefined)?.['deepDrafts'] === true;

/** The lengths the learner picks from (ADR 0026 §3). */
export const DEEP_LENGTHS = [20, 40, 60] as const;
export type DeepLength = (typeof DEEP_LENGTHS)[number];

/** The chapter that covers a path lesson, from its unit's `deepChapters`; undefined when it has none or it is a draft. */
export function deepChapterFor(lessonId: string, drafts = showDrafts): DeepChapter | undefined {
  const unit = getUnit(unitIdOfLessonId(lessonId) ?? '');
  return unit?.deepChapters?.find((c) => c.covers === lessonId && (drafts || !c.draft));
}

/** The plan for each length from the learner's next step. */
export function deepPlans(steps: readonly PathStep[], nextIndex: number, chapterOf = deepChapterFor): Record<DeepLength, DeepPlan> {
  return Object.fromEntries(DEEP_LENGTHS.map((m) => [m, planDeepLesson(m, steps, nextIndex, chapterOf)])) as Record<DeepLength, DeepPlan>;
}

const MOVE_LABEL: Record<DeepMove, string> = {
  why: 'היגיון',
  anchor: 'הגשר העברי',
  contrast: 'חידוד',
  story: 'אנקדוטה',
  trap: 'מלכודת',
  culture: 'תרבות',
};

/** The name of a beat in the header ("סצנה", "ניחוש", ...). */
export function beatLabel(beat: Exclude<DeepBeat, { kind: 'exercise' }>): string {
  if (beat.kind === 'scene') return 'סצנה';
  if (beat.kind === 'predict') return 'ניחוש';
  return MOVE_LABEL[beat.move];
}

/** One tick of the chapter header: a beat, a run of practice, or the check; `from`..`to` are authored indices. */
export type Segment = { label: string; from: number; to: number; check?: boolean };

/** The ticks of a chapter: each beat on its own, consecutive exercises as one "תרגול", the check as "בדיקת פרק". */
export function chapterSegments(built: Pick<ChapterLesson, 'beats' | 'checkStart' | 'lesson'>): Segment[] {
  const segs: Segment[] = [];
  for (let i = 0; i < built.checkStart; i++) {
    const beat = built.beats[i];
    const last = segs[segs.length - 1];
    if (beat) segs.push({ label: beatLabel(beat), from: i, to: i + 1 });
    else if (last && last.label === 'תרגול' && last.to === i) last.to = i + 1;
    else segs.push({ label: 'תרגול', from: i, to: i + 1 });
  }
  if (built.lesson.exercises.length > built.checkStart) {
    segs.push({ label: 'בדיקת פרק', from: built.checkStart, to: built.lesson.exercises.length, check: true });
  }
  return segs;
}

/** Index of the segment that holds `authoredIndex` (-1 before the first and for a warm-up slot). */
export function segmentAt(segs: readonly Segment[], authoredIndex: number): number {
  return segs.findIndex((s) => authoredIndex >= s.from && authoredIndex < s.to);
}

/** "mm:ss" left of the planned minutes, never below zero. */
export function timeLeft(plannedMinutes: number, elapsedMs: number): string {
  const left = Math.max(0, Math.round(plannedMinutes * 60 - elapsedMs / 1000));
  return `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
}
