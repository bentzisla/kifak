import {
  cappedCompletedLessons,
  catchUpLessons,
  catchUpLevelCap,
  levelEstimate,
  measuredLessonMinutes,
  provenLevel,
  studyPace,
  type LevelEstimate,
  type ProvenLevel,
} from '@app/core';
import { useMemo } from 'react';

import { levelVocab, plannedSections, useAppStore, wordCatchUpLessons } from '@/data';

/** The level estimate, and how many catch-up lessons that teach words (ADR 0023) are still unplayed. */
export type LearnerLevel = LevelEstimate & {
  openCatchUp: number;
  /** ADR 0027 §2: what the app can vouch for, from the learner's own first-try answers. */
  proven: ProvenLevel;
};

/**
 * The learner's level on the scale (the material finished, ADR 0027 §1), the proven level (§2) and the time estimate.
 * While catch-up lessons are unplayed, the material's level stays below the first level they belong to (ADR 0023 §5);
 * `completedLessons` stays the real count. Pace comes from recent XP history when available; otherwise the daily goal.
 * `paceOverrideMinutes` is a what-if (e.g. double pace) that keeps the same progress snapshot.
 */
export function useLevel(paceOverrideMinutes?: number): LearnerLevel {
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const minutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const recentXpDays = useAppStore((s) => s.recentXpDays);
  const provenItems = useAppStore((s) => s.proven);
  // Every catch-up lesson is left out of the completed count; only those that teach words hold the level back.
  const open = useMemo(() => catchUpLessons(steps, path.newBefore), [steps, path]);
  const teaching = useMemo(() => wordCatchUpLessons(steps, path), [steps, path]);
  const completedLessons = useMemo(
    () => steps.slice(0, path.nextIndex).filter((st) => st.kind === 'lesson').length - open.length,
    [steps, path, open],
  );
  const sections = useMemo(plannedSections, []);
  const lessonSeconds = useAppStore((s) => s.lessonSeconds);
  // ADR 0029 §1: the learner's own minutes per lesson once enough lessons were measured; until then the default 5.
  const lessonMinutes = useMemo(() => measuredLessonMinutes(lessonSeconds), [lessonSeconds]);
  const pace = useMemo(
    () => studyPace({ recentXpByDay: recentXpDays, dailyGoalMinutes: minutes, ...(lessonMinutes !== undefined ? { lessonMinutes } : {}) }),
    [recentXpDays, minutes, lessonMinutes],
  );
  const spoken = useAppStore((s) => s.spoken);
  // ADR 0027 §2a: the checkpoints behind the learner on the path (a completed step).
  const checkpointUnits = useMemo(
    () => new Set(steps.slice(0, path.nextIndex).flatMap((st) => (st.kind === 'checkpoint' ? [st.unitId] : []))),
    [steps, path],
  );
  const proven = useMemo(() => provenLevel(levelVocab, provenItems, { spoken, checkpointUnits }), [provenItems, spoken, checkpointUnits]);
  return useMemo(() => {
    const capped = cappedCompletedLessons(sections, completedLessons, catchUpLevelCap(teaching));
    return {
      ...levelEstimate({
        sections,
        completedLessons: capped,
        dailyGoalMinutes: minutes,
        paceMinutesPerDay: paceOverrideMinutes ?? pace.minutesPerDay,
        paceSource: pace.fromHistory ? 'history' : 'goal',
        paceActiveDays: pace.activeDays,
        ...(lessonMinutes !== undefined ? { lessonMinutes } : {}),
      }),
      completedLessons,
      openCatchUp: teaching.length,
      proven,
    };
  }, [sections, completedLessons, teaching, minutes, pace, paceOverrideMinutes, proven, lessonMinutes]);
}
