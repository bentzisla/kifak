/** Valid sample payloads for tests (not exported from index). */
import type { BaselineEvent, CardJson, PrefsEvent, SessionEvent, UserStats } from "./index";

export const ID_A = "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b";
export const ID_B = "0199a1b2-c3d5-7000-9000-000000000001";
export const AT = "2026-10-05T08:30:00.000Z";

export const card: CardJson = {
  due: "2026-10-06T08:30:00.000Z",
  stability: 3.17,
  difficulty: 5.2,
  elapsed_days: 0,
  scheduled_days: 1,
  learning_steps: 0,
  reps: 1,
  lapses: 0,
  state: 2,
  last_review: AT,
};

export const session: SessionEvent = {
  id: ID_A,
  type: "session",
  createdAt: AT,
  sessionKind: "lesson",
  stepId: "lesson:u01.l1",
  completedStep: true,
  localDay: "2026-10-05",
  xp: 20,
  accuracy: 0.9,
  reviews: [{ itemId: "c.marhaba", grade: "good", at: AT, latencyMs: 1200, kind: "listen_select", skill: "listening" }],
  newItems: ["c.marhaba"],
};

export const baseline: BaselineEvent = {
  id: ID_B,
  type: "baseline",
  createdAt: AT,
  cards: { "c.marhaba": card },
  completedSteps: ["lesson:u01.l1", "checkpoint:u05"],
  xpByDay: { "2026-10-04": 40, "2026-10-05": 20 },
  lessonBest: { "u01.l1": { bestAccuracy: 0.95, completedAt: AT } },
  streak: { current: 2, longest: 5, lastDay: "2026-10-05" },
};

export const prefs: PrefsEvent = {
  id: "0199a1b2-c3d6-7000-b000-000000000002",
  type: "prefs",
  createdAt: AT,
  updatedAt: AT,
  values: { addressGender: "f", dailyGoalMinutes: 15 },
};

export const stats: UserStats = {
  totalXp: 120,
  weekXp: 60,
  weekStart: "2026-10-05",
  streakCurrent: 2,
  streakLongest: 5,
  lastActiveDay: "2026-10-05",
  currentStepId: "lesson:u01.l2",
  learnedItems: 14,
  strengthenedWeek: 6,
  updatedAt: AT,
};
