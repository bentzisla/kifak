/*
 * When the nudge button shows, and in which state (ADR 0010 §2). Pure.
 *
 *   none     not a mutual friend (never a hint that nudging exists), or the row is not known
 *   studied  the friend studied today: no button; the profile says so
 *   can      the friend has not studied today and the learner has not nudged them today
 *   sent     the learner nudged them today already (the button stays, disabled)
 */
export type NudgeState = 'none' | 'studied' | 'can' | 'sent';

export function nudgeState(
  row: { id: string; mutual?: boolean; lastActiveDay: string | null } | null | undefined,
  today: string,
  nudgedToday: Readonly<Record<string, string>>,
): NudgeState {
  if (!row || row.mutual !== true) return 'none';
  if (row.lastActiveDay !== null && row.lastActiveDay >= today) return 'studied';
  return nudgedToday[row.id] === today ? 'sent' : 'can';
}
