/*
 * Builds the immutable `SessionEvent` that every finished session appends to the event log (ADR 0007 §3).
 * PURE: ids and the clock come in as arguments. The result is the wire format: it parses with `SyncEvent` from
 * `@app/sync-protocol`, which is what gets pushed to the server unchanged.
 */
import type { Grade, ItemGrade, LocalDay, SessionEvent, StepId } from '@app/core';
import { MAX_ACTIVE_SECONDS } from '@app/core';
import { MAX_XP_PER_SESSION } from '@app/sync-protocol';

import { clamp01 } from './normalize';

/** An FSRS grade that was actually applied to a card in this session, with its learning signals (ADR 0018 §2-§3). */
export type AppliedGrade = { itemId: string; grade: Grade } & Pick<ItemGrade, 'mistake' | 'contrast' | 'recognitionOnly' | 'spoken'>;

export type SessionEventInput = {
  /** A new UUIDv7 (`newId()`). */
  id: string;
  /** When the session finished: `createdAt` of the event and `at` of each review. */
  now: Date;
  sessionKind: SessionEvent['sessionKind'];
  /** The path step played (`stepIdOf`); none for a review. */
  stepId?: StepId | undefined;
  /** True when the step is (or already was) completed by this session. */
  completedStep: boolean;
  localDay: LocalDay;
  /** XP actually logged for the session. */
  xp: number;
  /** 0..1, as `finishSession` computes it. */
  accuracy: number;
  /** One entry per card the session changed. A review leaves out items that have no card (see `gradeItems`). */
  applied: readonly AppliedGrade[];
  /** Items the lesson introduced; left out of the event when empty. */
  newItems?: readonly string[] | undefined;
  /** ADR 0029 §1: the session's active time (`activeSecondsOf`); left out of the event when it was not measured. */
  activeSeconds?: number | undefined;
};

/**
 * The server rejects a session with more than `MAX_XP_PER_SESSION` XP, and a rejected event never syncs, so the event
 * carries at most that. Real sessions earn at most 15 + 2 per speaking exercise, far below it; this only guards
 * against a future XP rule that forgets the limit.
 */
function eventXp(xp: number): number {
  return Number.isFinite(xp) ? Math.min(MAX_XP_PER_SESSION, Math.max(0, Math.round(xp))) : 0;
}

/** Whole seconds within the wire format's bound, or nothing when the value is not a usable duration. */
function eventActiveSeconds(seconds: number | undefined): number | undefined {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return undefined;
  return Math.min(MAX_ACTIVE_SECONDS, Math.round(seconds));
}

export function buildSessionEvent(input: SessionEventInput): SessionEvent {
  const at = input.now.toISOString();
  const activeSeconds = eventActiveSeconds(input.activeSeconds);
  return {
    id: input.id,
    type: 'session',
    createdAt: at,
    sessionKind: input.sessionKind,
    ...(input.stepId !== undefined ? { stepId: input.stepId } : {}),
    completedStep: input.completedStep,
    localDay: input.localDay,
    xp: eventXp(input.xp),
    accuracy: clamp01(input.accuracy),
    reviews: input.applied.map(({ itemId, grade, mistake, contrast, recognitionOnly, spoken }) => ({
      itemId,
      grade,
      at,
      ...(mistake ? { mistake: { type: mistake.type, ...(mistake.otherItemId !== undefined ? { otherItemId: mistake.otherItemId } : {}) } } : {}),
      ...(contrast !== undefined ? { contrast } : {}),
      ...(recognitionOnly ? { recognitionOnly: true as const } : {}),
      // ADR 0027 §2a: the one case the app writes `skill`: the item was said aloud from memory and the recognizer heard it.
      ...(spoken ? { skill: 'speaking' as const } : {}),
    })),
    ...(input.newItems && input.newItems.length > 0 ? { newItems: [...input.newItems] } : {}),
    ...(activeSeconds !== undefined ? { activeSeconds } : {}),
  };
}
