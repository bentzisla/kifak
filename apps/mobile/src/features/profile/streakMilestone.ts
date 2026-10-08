/** Streak lengths the profile points to, in days. */
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365] as const;

/** The first milestone above `streak`, or null at and beyond the last one. */
export function nextStreakMilestone(streak: number): number | null {
  return STREAK_MILESTONES.find((m) => m > streak) ?? null;
}

/** The line under the streak stat: days left to the next milestone, or a cheer once the last one is reached. */
export function streakMilestoneLine(streak: number): string {
  const next = nextStreakMilestone(streak);
  if (next === null) return `רצף של ${streak}, כל הכבוד!`;
  const left = next - streak;
  return `${left === 1 ? 'עוד יום אחד' : `עוד ${left} ימים`} לרצף של ${next}`;
}
