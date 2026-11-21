import {
  CHECKPOINT_FAIL_XP,
  CHECKPOINT_PASS_XP,
  REVIEW_XP_MIN,
  WARMUP_MAX_SIZE,
  checkpointLessonId,
  isReviewableItem,
  newCard,
  review,
  stepIdOf,
  testedItems,
  type CheckpointResult,
  type SkillOutcome,
  type SessionEvent,
  type SessionSummary,
} from '@app/core';
import { SyncEvent } from '@app/sync-protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, getLesson, getUnit, lexicon, msaForms } from '../content';
import { importanceOfId } from '../importance';
import { useAppStore } from './index';
import { getRepo } from './helpers';

/*
 * The store wired to the real web repo (in-memory fallback) and the real course path: init (baseline, path from
 * step ids), the three record* actions, reset. What the unit tests of `persist.ts` check per function is checked
 * here as the app drives it.
 */

const steps = buildPath(false);
const store = () => useAppStore.getState();
const repo = () => getRepo();

const day1 = new Date('2026-10-05T08:00:00.000Z');
const day2 = new Date('2026-10-06T08:00:00.000Z');
/** Four days on: every card a first `good` made is due (no FSRS short-term steps, decision D1: 3 days, 4 for a tier-5 word). */
const dueDay = new Date('2026-10-09T08:00:00.000Z');

function summary(over: Partial<SessionSummary> = {}): SessionSummary {
  return {
    accuracy: 1,
    xp: 15,
    newItemsLearned: ['w.new'],
    itemGrades: [{ itemId: 'w.new', grade: 'good' }],
    graded: 3,
    firstTryCorrect: 3,
    longestCorrectRun: 0,
    ...over,
  };
}

function lessonAt(index: number): string {
  const step = steps[index];
  if (step?.kind !== 'lesson') throw new Error(`step ${index} is not a lesson`);
  return step.lessonId;
}

const firstCheckpoint = steps.findIndex((s) => s.kind === 'checkpoint');

beforeEach(async () => {
  vi.stubGlobal('localStorage', undefined);
  await store().resetProgress();
  useAppStore.setState({ ready: false, initError: undefined });
});

describe('init', () => {
  it('on a fresh install writes nothing and starts at the first step', async () => {
    await store().init();

    expect(store().ready).toBe(true);
    expect(store().path).toEqual({ nextIndex: 0, newBefore: [] });
    expect(store().steps).toEqual(steps);
    expect(await repo().countEvents()).toBe(0);
  });

  it('on an install from before the event log writes one baseline, and the path comes from step ids', async () => {
    const r = repo();
    const card = review(newCard(day1), 'good', day1);
    await r.upsertCards([{ itemId: 'w.old', card }]);
    await r.appendXp({ amount: 25, source: 'lesson', localDay: '2026-10-04' });
    await r.setStreak({ current: 1, longest: 1, lastDay: '2026-10-04' });
    await r.recordLessonCompletion({ lessonId: lessonAt(0), accuracy: 0.9, now: day1 });
    await r.setPath({ nextIndex: 7, includeSection0: false });

    await store().init();

    expect(store().path.nextIndex).toBe(7);
    const events = await r.listEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'baseline',
      completedSteps: steps.slice(0, 7).map(stepIdOf),
      xpByDay: { '2026-10-04': 25 },
      streak: { current: 1, longest: 1, lastDay: '2026-10-04' },
      lessonBest: { [lessonAt(0)]: { bestAccuracy: 0.9 } },
    });
    expect((events[0] as { cards: Record<string, unknown> }).cards).toEqual({ 'w.old': card });
    expect(SyncEvent.safeParse(events[0]).success).toBe(true);
    expect([...(await r.getCompletedSteps()).keys()]).toEqual(steps.slice(0, 7).map(stepIdOf).sort());

    // The UI numbers are the caches, untouched.
    expect(store().totalXp).toBe(25);
    expect(store().learnedCount).toBe(1);
  });

  it('is idempotent, and never reads the legacy path index again', async () => {
    await repo().setPath({ nextIndex: 5, includeSection0: false });
    await repo().appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-04' });
    await store().init();
    const [baseline] = await repo().listEvents();

    await repo().setPath({ nextIndex: 0, includeSection0: false }); // stale / corrupt legacy row
    await store().init();
    await store().init();

    expect(store().path.nextIndex).toBe(5);
    expect(await repo().listEvents()).toEqual([baseline]);
  });

  it('shows the retry screen when the baseline cannot be written, and recovers on retry', async () => {
    await repo().setPath({ nextIndex: 5, includeSection0: false });
    const original = repo().appendEvent;
    repo().appendEvent = async () => {
      throw new Error('disk full');
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await store().init();

    expect(store().ready).toBe(false);
    expect(store().initError).toBe('disk full');
    expect(await repo().countEvents()).toBe(0); // nothing half-written

    repo().appendEvent = original;
    warn.mockRestore();
    await store().init();
    expect(store().ready).toBe(true);
    expect(store().initError).toBeUndefined();
    expect(await repo().countEvents()).toBe(1);
  });
});

describe('recordLessonResult', () => {
  it('rejects only when nothing was saved, so a retry records the lesson exactly once (PLY-10)', async () => {
    await store().init();
    const r = repo();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const transaction = r.transaction;
    r.transaction = async () => {
      throw new Error('disk full');
    };

    await expect(store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 })).rejects.toThrow('disk full');
    r.transaction = transaction;
    expect(await r.countEvents()).toBe(0);
    expect(store().path.nextIndex).toBe(0);

    // Saved, but re-reading the numbers fails: the lesson is not "failed" (it resolves, one event, the path moved).
    const getLessonProgress = r.getLessonProgress;
    r.getLessonProgress = async () => {
      throw new Error('read failed');
    };
    const outcome = await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 });
    r.getLessonProgress = getLessonProgress;
    expect(outcome.xp).toBe(15);
    expect(await r.countEvents()).toBe(1);
    expect(store().path.nextIndex).toBe(1);
    expect(store().streak).toMatchObject({ current: 1 });
    warn.mockRestore();
  });

  it('completes the next step: one event, the caches, and the path in the store', async () => {
    await store().init();

    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 });

    expect(store().path.nextIndex).toBe(1);
    expect(store().todayXp).toBe(15);
    expect(store().totalXp).toBe(15);
    expect(store().learnedCount).toBe(1);
    expect(store().lessonProgress[lessonAt(0)]).toMatchObject({ bestAccuracy: 1 });
    expect(store().streak).toMatchObject({ current: 1, lastDay: '2026-10-05' });
    expect(await repo().getPath()).toEqual({ nextIndex: 1, includeSection0: false });
    const events = await repo().listEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'session',
      sessionKind: 'lesson',
      stepId: stepIdOf(steps[0]!),
      completedStep: true,
      localDay: '2026-10-05',
      xp: 15,
      accuracy: 1,
      reviews: [{ itemId: 'w.new', grade: 'good', at: day1.toISOString() }],
      newItems: ['w.new'],
    });
    expect(SyncEvent.safeParse(events[0]).success).toBe(true);

    // It survives a restart.
    useAppStore.setState({ ready: false });
    await store().init();
    expect(store().path.nextIndex).toBe(1);
  });

  it('ignores a wrong stepIndex: the step is the lesson that was played', async () => {
    await store().init();

    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 5, result: summary(), now: day1 });

    expect(store().path.nextIndex).toBe(1);
    expect(((await repo().listEvents())[0] as { stepId: string }).stepId).toBe(stepIdOf(steps[0]!));
  });

  it('does not move the path on a replay, and keeps counting the XP', async () => {
    await store().init();
    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary({ accuracy: 0.5, xp: 10 }), now: day1 });

    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary({ accuracy: 1, xp: 15 }), now: day2 });

    expect(store().path.nextIndex).toBe(1);
    expect(store().totalXp).toBe(25);
    expect(store().lessonProgress[lessonAt(0)]).toMatchObject({ bestAccuracy: 1 });
    expect([...(await repo().getCompletedSteps())]).toEqual([[stepIdOf(steps[0]!), { completedAt: day1.toISOString(), bestAccuracy: 1 }]]);
    expect(await repo().countEvents()).toBe(2);
  });

  it('does not complete a lesson that is still locked', async () => {
    await store().init();

    await store().recordLessonResult({ lessonId: lessonAt(3), stepIndex: 3, result: summary(), now: day1 });

    expect(store().path.nextIndex).toBe(0);
    expect((await repo().getCompletedSteps()).size).toBe(0);
    expect(await repo().countEvents()).toBe(1);
  });

  it('is all or nothing: a failure leaves the database and the store as they were, and the retry works', async () => {
    await store().init();
    const original = repo().appendEvent;
    repo().appendEvent = async () => {
      throw new Error('boom');
    };

    await expect(store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 })).rejects.toThrow('boom');

    expect(store().path.nextIndex).toBe(0);
    expect(store().totalXp).toBe(0);
    expect(await repo().totalXp()).toBe(0);
    expect(await repo().countCards()).toBe(0);
    expect(await repo().getLessonProgress()).toEqual([]);
    expect(await repo().getStreak()).toEqual({ current: 0, longest: 0, lastDay: null });
    expect(await repo().getPath()).toEqual({ nextIndex: 0, includeSection0: false });

    repo().appendEvent = original;
    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 });
    expect(store().path.nextIndex).toBe(1);
    expect(await repo().countEvents()).toBe(1);
  });
});

describe('recordCheckpointResult', () => {
  it('completes the unit checkpoint by its unit id, with accuracy XP', async () => {
    expect(firstCheckpoint).toBeGreaterThan(0);
    await repo().setPath({ nextIndex: firstCheckpoint, includeSection0: false });
    await repo().appendXp({ amount: 5, source: 'lesson', localDay: '2026-10-01' }); // legacy data, so a baseline marks the lessons before it done
    await store().init();
    expect(store().path.nextIndex).toBe(firstCheckpoint);
    const checkpoint = steps[firstCheckpoint]!;
    if (checkpoint.kind !== 'checkpoint') throw new Error('not a checkpoint');

    await store().recordCheckpointResult({
      unitId: checkpoint.unitId,
      stepIndex: firstCheckpoint,
      result: summary({ accuracy: 0.9, xp: 999, newItemsLearned: [], itemGrades: [{ itemId: 'w.new', grade: 'hard' }] }),
      now: day1,
    });

    expect(store().path.nextIndex).toBe(firstCheckpoint + 1);
    expect(store().todayXp).toBe(CHECKPOINT_PASS_XP); // 90% passes the gate (no verdict in the summary: judged by accuracy)
    const events = await repo().listEvents({ types: ['session'] });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ sessionKind: 'checkpoint', stepId: stepIdOf(checkpoint), completedStep: true, xp: CHECKPOINT_PASS_XP });
    expect(await repo().getLessonProgress()).toEqual([]);
  });
});

describe('recordReviewResult', () => {
  it('grades only items that have a card, earns review XP, and does not touch the path', async () => {
    await store().init();
    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary({ itemGrades: [{ itemId: 'w.has_card', grade: 'good' }], newItemsLearned: [] }), now: day1 });

    await store().recordReviewResult({
      lessonId: 'review.2026-10-06',
      result: summary({ itemGrades: [{ itemId: 'w.has_card', grade: 'again' }, { itemId: 'w.never_taught', grade: 'good' }], newItemsLearned: [] }),
      now: day2,
    });

    expect(store().path.nextIndex).toBe(1);
    expect(store().totalXp).toBe(15 + REVIEW_XP_MIN); // one item graded at 100%: round(1 x 1) = 1, raised to the minimum of 2
    expect(store().learnedCount).toBe(1);
    expect(store().streak).toMatchObject({ current: 2, lastDay: '2026-10-06' });
    const events = await repo().listEvents();
    expect(events.at(-1)).toMatchObject({ sessionKind: 'review', completedStep: false, xp: REVIEW_XP_MIN, reviews: [{ itemId: 'w.has_card', grade: 'again' }] });
    expect(Object.keys(events.at(-1)!)).not.toContain('stepId');
    expect(Object.keys(await repo().getCards())).toEqual(['w.has_card']);
  });
});

// ---- ADR 0008: retention and challenge ----------------------------------------------------------------------------

const zeroLevels = { recognition: 0, production: 0, listening: 0, speaking: 0 };
const isWord = (id: string) => lexicon[id]!.kind === 'word';
/** Items a review can test (frames, grammar items and chunks with a blank are never due). */
const idsWithImportance = (tier: number) => Object.keys(lexicon).filter((id) => lexicon[id]!.importance === tier && isReviewableItem(lexicon[id]!));
const outcomes = (skill: SkillOutcome['skill'], n: number, firstTryCorrect = true): SkillOutcome[] =>
  Array.from({ length: n }, () => ({ skill, firstTryCorrect, weight: 1 }));

/** A summary that teaches the lesson's own (real) items, the way a finished lesson does. */
function lessonSummary(lessonId: string, over: Partial<SessionSummary> = {}): SessionSummary {
  const l = getLesson(lessonId)!;
  return summary({ newItemsLearned: l.newItems, itemGrades: l.newItems.map((itemId) => ({ itemId, grade: 'good' as const })), ...over });
}

const record = (index: number, over: Partial<SessionSummary> = {}, now = day1) =>
  store().recordLessonResult({ lessonId: lessonAt(index), stepIndex: index, result: lessonSummary(lessonAt(index), over), now });

/** Cards for `ids`, as if each had been learned (a 'good' first answer) at `at`. */
/** Cards as if their lessons had been played: they count as introduced too (ADR 0019 §4), as a played lesson's new items do. */
const seedCards = async (ids: readonly string[], at: Date, grade: 'good' | 'easy' = 'good') => {
  await repo().upsertCards(ids.map((itemId) => ({ itemId, card: review(newCard(at), grade, at) })));
  useAppStore.setState((s) => ({ introduced: new Set([...s.introduced, ...ids]) }));
};

describe('recordLessonResult: the measured lesson time (ADR 0029 §1)', () => {
  const timed = (index: number, activeSeconds: number | undefined, now = day1) =>
    store().recordLessonResult({
      lessonId: lessonAt(index),
      stepIndex: index,
      result: lessonSummary(lessonAt(index)),
      now,
      ...(activeSeconds !== undefined ? { activeSeconds } : {}),
    });

  it('keeps the time of a first play, in the event and in the stored times, and loads it again', async () => {
    await store().init();
    await timed(0, 400);
    await timed(1, 500);

    expect(store().lessonSeconds).toEqual([400, 500]);
    expect(JSON.parse((await repo().getKv('lesson_seconds'))!)).toEqual([400, 500]);

    await store().init();
    expect(store().lessonSeconds).toEqual([400, 500]);
  });

  it('a replay and an unmeasured lesson add no time', async () => {
    await store().init();
    await timed(0, 400);
    await timed(0, 90); // a replay is faster and would pull the average down
    await timed(1, undefined); // resumed from a snapshot: not measured

    expect(store().lessonSeconds).toEqual([400]);
  });

  it('resetProgress clears the times', async () => {
    await store().init();
    await timed(0, 400);
    await store().resetProgress();

    expect(store().lessonSeconds).toEqual([]);
    expect(await repo().getKv('lesson_seconds')).toBeNull();
  });
});

describe('recordLessonResult: what the learner earned', () => {
  it('returns XP v2, the items strengthened, the new cards and the (unchanged) challenge levels', async () => {
    await store().init();
    const l0 = getLesson(lessonAt(0))!;

    const out = await record(0, { accuracy: 1, productionFirstTryCorrect: 3 });

    expect(out).toEqual({ xp: 18, strengthened: l0.newItems.length, newCards: l0.newItems.length, challengeLevels: zeroLevels, levelChanges: [] });
    expect(store().todayXp).toBe(18);
    expect(store().learnedCount).toBe(l0.newItems.length);
  });

  it('pays 2 XP for a replay of a lesson completed less than 24 h ago with >= 95%, and the full XP from exactly 24 h on', async () => {
    await store().init();
    await record(0);

    const replay = await record(0, { accuracy: 1 }, new Date(day1.getTime() + 3_600_000));
    expect(replay.xp).toBe(2);
    expect(store().totalXp).toBe(15 + 2);
    expect(store().path.nextIndex).toBe(1); // a replay never moves the path

    const later = await record(0, { accuracy: 1 }, new Date(day1.getTime() + 25 * 3_600_000)); // 25 h after the first, 24 h after the replay
    expect(later.xp).toBe(15);
  });

  it('a replay is judged by the log, so it survives a restart', async () => {
    await store().init();
    await record(0);
    useAppStore.setState({ ready: false });
    await store().init();

    expect((await record(0, {}, new Date(day1.getTime() + 60_000))).xp).toBe(2);
  });

  it('grades with the importance of each item: a tier-1 word is scheduled for 0.95 retention', async () => {
    await store().init();
    const core = idsWithImportance(1)[0]!;

    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary({ itemGrades: [{ itemId: core, grade: 'easy' }], newItemsLearned: [] }), now: day1 });

    expect((await repo().getCards([core]))[core]).toEqual(review(newCard(day1), 'easy', day1, { importance: 1 }));
    expect(store().cardStability[core]).toBe((await repo().getCards([core]))[core]!.stability);
  });

  it('keeps the card snapshot the warm-up and the transliteration fading read: cards, stability, due count and pressure', async () => {
    await store().init();
    const l0 = getLesson(lessonAt(0))!;

    await record(0);

    expect(Object.keys(store().cards).sort()).toEqual([...l0.newItems].sort());
    expect(Object.keys(store().cardStability).sort()).toEqual([...l0.newItems].sort());
    for (const id of l0.newItems) expect(store().cardStability[id]).toBe(store().cards[id]!.stability);
    expect(store().dueCount).toBe(0);
    expect(store().reviewPressure).toBe(0);
  });
});

describe('the challenge engine in the store', () => {
  it('escalates a skill after 12 first-try correct answers, reports the change, and keeps it over a restart', async () => {
    await store().init();

    const out = await record(0, { skillOutcomes: outcomes('production', 12) });

    expect(out.levelChanges).toEqual([{ skill: 'production', from: 0, to: 1 }]);
    expect(out.challengeLevels).toEqual({ ...zeroLevels, production: 1 });
    expect(store().challengeState.production).toEqual({ level: 1, window: [] });
    expect(store().sessionOptionsFor(getLesson(lessonAt(1))!, day2).levels).toEqual({ ...zeroLevels, production: 1 });

    useAppStore.setState({ ready: false });
    await store().init();
    expect(store().challengeState.production.level).toBe(1);
  });

  it('eases it again below 65%, and reports that as a change too', async () => {
    await store().init();
    await record(0, { skillOutcomes: outcomes('listening', 12) });

    const out = await record(1, { skillOutcomes: outcomes('listening', 8, false) });

    expect(out.levelChanges).toEqual([{ skill: 'listening', from: 1, to: 0 }]);
    expect(store().challengeState.listening.level).toBe(0);
  });

  it('a lesson with no skill outcomes changes nothing', async () => {
    await store().init();
    const before = store().challengeState;

    const out = await record(0);

    expect(store().challengeState).toEqual(before);
    expect(await repo().getKv('challenge_state')).toBeNull();
    expect(out.levelChanges).toEqual([]);
  });

  it("'gentle' never reports a level, keeps filling the windows, and adaptive resumes from them", async () => {
    await store().init();
    await store().updatePrefs({ challenge: 'gentle' });

    const out = await record(0, { skillOutcomes: outcomes('production', 14) });

    expect(out.challengeLevels).toEqual(zeroLevels);
    expect(out.levelChanges).toEqual([]);
    expect(store().challengeState.production.window).toHaveLength(14);
    expect(store().sessionOptionsFor(getLesson(lessonAt(1))!, day2).levels).toEqual(zeroLevels);

    await store().updatePrefs({ challenge: 'adaptive' });
    const resumed = await record(1, { skillOutcomes: outcomes('production', 1) });
    expect(resumed.levelChanges).toEqual([{ skill: 'production', from: 0, to: 1 }]);
  });

  it('switching to gentle keeps the stored state (levels and windows), and switching back restores the levels', async () => {
    await store().init();
    await record(0, { skillOutcomes: [...outcomes('production', 12), ...outcomes('recognition', 5)] });
    const stored = await repo().getKv('challenge_state');
    const state = store().challengeState;
    const lesson1 = getLesson(lessonAt(1))!;

    await store().updatePrefs({ challenge: 'gentle' });
    expect(store().challengeState).toEqual(state);
    expect(await repo().getKv('challenge_state')).toBe(stored);
    expect(store().sessionOptionsFor(lesson1, day2).levels).toEqual(zeroLevels);
    expect((await repo().loadPrefs()).challenge).toBe('gentle');

    await store().updatePrefs({ challenge: 'adaptive' });
    expect(store().sessionOptionsFor(lesson1, day2).levels).toEqual({ ...zeroLevels, production: 1 });
    expect(store().challengeState.recognition.window).toHaveLength(5);
  });

  it('keeps the last 300 answer times and feeds the personal medians', async () => {
    await store().init();
    const kind = 'type_ar' as const;
    const samples = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ kind, ms: from + i * 1000, firstTryCorrect: true }));

    await record(0, { latencies: samples(1000, 6) }); // 1 s ... 6 s
    expect(store().sessionOptionsFor(getLesson(lessonAt(1))!, day2).medianLatencyMs).toEqual({ type_ar: 3500 });

    await record(1, { latencies: samples(0, 400) });
    expect(store().latencyHistory).toHaveLength(300);
    expect((await repo().getKv('latency_history'))!.length).toBeGreaterThan(300); // stored as JSON
    expect(store().latencyHistory.at(-1)!.ms).toBe(399_000);
  });

  it('shows no median until a kind has 5 first-try correct answers', async () => {
    await store().init();
    await record(0, { latencies: [{ kind: 'type_ar', ms: 1000, firstTryCorrect: true }, { kind: 'listen_select', ms: 900, firstTryCorrect: false }] });

    expect(store().sessionOptionsFor(getLesson(lessonAt(1))!, day2).medianLatencyMs).toEqual({});
  });

  it('init loads the stored state and prefs, and resetProgress clears all of it', async () => {
    const levelled = { level: 2, window: [{ ok: true, w: 1 }] };
    await repo().setKv('challenge_state', JSON.stringify({ recognition: levelled, production: { level: 0, window: [] }, listening: { level: 0, window: [] }, speaking: { level: 0, window: [] } }));
    await repo().setKv('latency_history', JSON.stringify([{ kind: 'type_ar', ms: 1234, firstTryCorrect: true }]));
    await repo().savePrefs({ ...(await repo().loadPrefs()), challenge: 'gentle' });

    await store().init();

    expect(store().challengeState.recognition).toEqual(levelled);
    expect(store().latencyHistory).toEqual([{ kind: 'type_ar', ms: 1234, firstTryCorrect: true }]);
    expect(store().prefs.challenge).toBe('gentle');

    await store().resetProgress();

    expect(store().challengeState.recognition).toEqual({ level: 0, window: [] });
    expect(store().latencyHistory).toEqual([]);
    expect(store().prefs.challenge).toBe('adaptive');
    expect(store().cards).toEqual({});
    expect(store().cardStability).toEqual({});
    expect(store().reviewPressure).toBe(0);
    expect(await repo().getKv('challenge_state')).toBeNull();
    expect(await repo().getKv('latency_history')).toBeNull();
  });

  it('a corrupt stored state does not stop init', async () => {
    await repo().setKv('challenge_state', '{"recognition": 7');
    await repo().setKv('latency_history', 'null');

    await store().init();

    expect(store().ready).toBe(true);
    expect(store().challengeState.recognition).toEqual({ level: 0, window: [] });
    expect(store().latencyHistory).toEqual([]);
  });
});

describe('sessionOptionsFor', () => {
  it('gives the player the lexicon, the lesson type, and no warm-up in the very first lesson', async () => {
    await store().init();
    const l0 = getLesson(lessonAt(0))!;

    const opts = store().sessionOptionsFor(l0, day1);

    expect(opts).toEqual({ levels: zeroLevels, lexicon, lessonType: l0.type, medianLatencyMs: {}, warmup: [], msaForms, contrastPartners: {} });
  });

  it('warms up with due review exercises (3 to 8 by review pressure, ADR 0019 §2) once the learner has cards, and the same lesson on the same day gets the same ones', async () => {
    await store().init();
    await record(0);
    const lesson1 = getLesson(lessonAt(1))!;

    expect(store().sessionOptionsFor(lesson1, day1).warmup).toEqual([]); // nothing is due minutes after learning
    const warmup = store().sessionOptionsFor(lesson1, dueDay).warmup!;

    expect(warmup.length).toBeGreaterThanOrEqual(1);
    expect(warmup.length).toBeLessThanOrEqual(WARMUP_MAX_SIZE);
    expect(warmup.some((e) => e.kind === 'intro_card')).toBe(false);
    expect(store().sessionOptionsFor(lesson1, dueDay).warmup).toEqual(warmup);
  });

  it('never warms up a checkpoint or a review, however much is due', async () => {
    await store().init();
    await record(0);
    const checkpoint = { id: checkpointLessonId('u01'), type: 'real_life' as const, newItems: [], reviewItems: [], exercises: getLesson(lessonAt(0))!.exercises };
    const review = { ...getLesson(lessonAt(1))!, id: 'review.2026-10-09' };

    expect(store().sessionOptionsFor(checkpoint, dueDay).warmup).toEqual([]);
    expect(store().sessionOptionsFor(review, dueDay).warmup).toEqual([]);
    expect(store().sessionOptionsFor(getLesson(lessonAt(1))!, dueDay).warmup!.length).toBeGreaterThan(0); // the same cards do warm up a lesson
  });

  it('does not use the lesson being replayed as its own warm-up', async () => {
    await store().init();
    await record(0);
    const l0 = getLesson(lessonAt(0))!;

    const warmup = store().sessionOptionsFor(l0, dueDay).warmup!;

    for (const e of warmup) expect(l0.exercises).not.toContainEqual(e);
  });

  it('plays a reading lesson as authored: no warm-up, no levels, no remedy, however much is due (ADR 0025 §10)', async () => {
    await store().init();
    await record(0);
    useAppStore.setState({ challengeState: { ...store().challengeState, recognition: { level: 3, window: [] } } });

    expect(store().sessionOptionsFor(getLesson('r01.l2')!, dueDay)).toEqual({});
    expect(store().sessionOptionsFor(getLesson(lessonAt(1))!, dueDay).warmup!.length).toBeGreaterThan(0); // the same cards do warm up a lesson
  });

  it('uses the levels of the challenge state, zero for gentle', async () => {
    await store().init();
    useAppStore.setState({ challengeState: { ...store().challengeState, recognition: { level: 3, window: [] } } });
    const lesson = getLesson(lessonAt(0))!;

    expect(store().sessionOptionsFor(lesson, day1).levels).toEqual({ ...zeroLevels, recognition: 3 });
    await store().updatePrefs({ challenge: 'gentle' });
    expect(store().sessionOptionsFor(lesson, day1).levels).toEqual(zeroLevels);
  });
});

describe('learning signals (ADR 0018)', () => {
  /** The first path lesson with a tip card, and the index of that card. */
  const tipAt = (() => {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      if (step.kind !== 'lesson') continue;
      const index = getLesson(step.lessonId)!.exercises.findIndex((e) => e.kind === 'tip_card');
      if (index >= 0) return { step: i, lessonId: step.lessonId, index };
    }
    throw new Error('no tip card on the path');
  })();
  const nextLessonAfter = (i: number) => steps.findIndex((s, k) => k > i && s.kind === 'lesson');

  it('writes the mistake and contrast of an item grade onto the event, and two confusions make an active pair', async () => {
    await store().init();
    const confusion = { type: 'confusion' as const, otherItemId: 'w.b' };
    await record(0, { itemGrades: [{ itemId: 'w.a', grade: 'again', mistake: confusion }] }, day1);
    await record(0, { itemGrades: [{ itemId: 'w.b', grade: 'again', mistake: { type: 'confusion', otherItemId: 'w.a' } }] }, day2);

    const events = (await repo().listEvents({ types: ['session'] })) as SessionEvent[];
    expect(events.flatMap((e) => e.reviews).find((r) => r.itemId === 'w.a')).toMatchObject({ grade: 'again', mistake: confusion });
    expect(store().mistakes.map((m) => m.itemId)).toEqual(['w.a', 'w.b']);
    expect(store().confusionPairs).toMatchObject([{ a: 'w.a', b: 'w.b', confusions: 2 }]);
    expect(store().sessionOptionsFor(getLesson(lessonAt(1))!, day2).contrastPartners).toEqual({ 'w.a': ['w.b'], 'w.b': ['w.a'] });
  });

  it('"לא הבנתי" on a card opens the next lesson with it once; "עזר לי" asks for nothing', async () => {
    await store().init();
    for (let i = 0; i <= tipAt.step; i++) if (steps[i]!.kind === 'lesson') await record(i);
    const next = getLesson(lessonAt(nextLessonAfter(tipAt.step)))!;
    const ref = { lessonId: tipAt.lessonId, index: tipAt.index };

    await store().rateCard(ref, 'helped', day1);
    expect(store().sessionOptionsFor(next, day1).remedy).toBeUndefined();

    await store().rateCard(ref, 'unclear', day1);
    await store().rateCard(ref, 'unclear', day1); // a second press while it waits changes nothing
    expect(store().remedyRequests).toHaveLength(1);
    const remedy = store().sessionOptionsFor(next, day1).remedy!;
    expect(remedy).toMatchObject({ key: `${tipAt.lessonId}#${tipAt.index}`, lessonId: tipAt.lessonId, exercise: { kind: 'tip_card' } });
    // Never the lesson's own card: the learner is about to see it there.
    expect(store().sessionOptionsFor(getLesson(tipAt.lessonId)!, day1).remedy).toBeUndefined();

    await store().markRemedyShown(remedy.key, day1);
    expect(store().remedyRequests).toEqual([]);
    expect(store().remedyShown).toEqual([{ key: remedy.key, at: day1.toISOString(), requested: true }]);
    expect(store().sessionOptionsFor(next, day1).remedy).toBeUndefined();
    expect(store().cardFeedback.map((f) => f.kind)).toEqual(['helped', 'unclear', 'unclear']);

    // Device-local, but kept per store across a restart.
    useAppStore.setState({ remedyShown: [], cardFeedback: [] });
    await store().init();
    expect(store().remedyShown).toHaveLength(1);
    expect(store().cardFeedback).toHaveLength(3);
  });
});

describe('startReview: importance, generated exercises and leeches', () => {
  const t0 = day1;
  const later = new Date(t0.getTime() + 90 * 86_400_000);

  it('ranks the due items by importance x forgetting, not by who is most overdue', async () => {
    await store().init();
    const rare = idsWithImportance(5).filter(isWord).sort()[0]!;
    const core = idsWithImportance(1).filter(isWord).sort().at(-1)!;
    // The rare word was learned first, so it is the more overdue one (and sorts first by id): the old order puts it first.
    await seedCards([rare], t0, 'easy');
    await seedCards([core], new Date(t0.getTime() + 3 * 86_400_000), 'easy');

    const lesson = await store().startReview(later);

    expect(lesson?.reviewItems).toEqual([core, rare]);
  });

  it('gives a learned item with no authored exercise a generated one', async () => {
    await store().init();
    const ids = Object.keys(lexicon).filter(isWord).slice(0, 6);
    await seedCards(ids, t0); // learned, but no lesson has been played: nothing authored can be used

    const lesson = await store().startReview(later);

    expect(lesson).toBeDefined();
    expect(lesson!.exercises.length).toBeGreaterThan(0);
    expect(lesson!.exercises.every((e) => ['listen_select', 'translate_select', 'type_translit', 'say_he_to_ar'].includes(e.kind))).toBe(true);
    const tested = new Set(lesson!.exercises.flatMap((e) => testedItems(e, lexicon)));
    for (const id of lesson!.reviewItems) expect(tested.has(id)).toBe(true);
    expect(store().reviewLesson).toBe(lesson);
    expect(store().reviewIsExtra).toBe(false);
  });

  it('asks a mature item (stability >= 7 days) in production and a weak one by recognition', async () => {
    await store().init();
    const ids = Object.keys(lexicon).filter(isWord).slice(0, 6);
    const [mature, ...weak] = ids as [string, ...string[]];
    await seedCards(weak, t0, 'good');
    await seedCards([mature], t0, 'easy');

    const lesson = await store().startReview(later);

    const kindOf = (id: string) => lesson!.exercises.find((e) => testedItems(e, lexicon).includes(id))?.kind;
    // ADR 0017 §7: a strong item is said aloud from its Hebrew meaning.
    expect(kindOf(mature)).toBe('say_he_to_ar');
    for (const id of weak) expect(['listen_select', 'translate_select']).toContain(kindOf(id));
  });

  it('asks a mature item by typing its Arabic (type_ar) when the mic is off', async () => {
    await store().init();
    await store().updatePrefs({ micOn: false });
    const ids = Object.keys(lexicon).filter(isWord).slice(0, 6);
    const [mature, ...weak] = ids as [string, ...string[]];
    await seedCards(weak, t0, 'good');
    await seedCards([mature], t0, 'easy');

    const lesson = await store().startReview(later);

    const kindOf = (id: string) => lesson!.exercises.find((e) => testedItems(e, lexicon).includes(id))?.kind;
    expect(kindOf(mature)).toBe('type_ar');
    for (const id of weak) expect(['listen_select', 'translate_select']).toContain(kindOf(id));
  });

  it('re-teaches a leech: its intro card comes before its exercise', async () => {
    await store().init();
    const ids = Object.keys(lexicon).filter(isWord).slice(0, 6);
    await seedCards(ids, t0);
    const [leech] = ids as [string];
    const card = (await repo().getCards([leech]))[leech]!;
    await repo().upsertCards([{ itemId: leech, card: { ...card, lapses: 4 } }]);

    const lesson = await store().startReview(later);

    const at = lesson!.exercises.findIndex((e) => e.kind === 'intro_card' && e.item === leech);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(testedItems(lesson!.exercises[at + 1]!, lexicon)).toContain(leech);
  });

  it('with nothing due it offers extra practice, and with nothing learned it offers nothing', async () => {
    await store().init();
    expect(await store().startReview(later)).toBeUndefined();
    expect(store().reviewLesson).toBeUndefined();

    await seedCards(Object.keys(lexicon).filter(isWord).slice(0, 6), t0, 'easy');
    const extra = await store().startReview(new Date(t0.getTime() + 3_600_000)); // learned an hour ago, due in ~2 weeks

    expect(extra).toBeDefined();
    expect(store().reviewIsExtra).toBe(true);
  });

  it('updates the numbers that come from the cards', async () => {
    await store().init();
    await seedCards(idsWithImportance(1).filter(isWord).slice(0, 4), t0);

    await store().startReview(later);

    expect(store().dueCount).toBe(4);
    expect(store().reviewPressure).toBe(8);
    expect(store().learnedCount).toBe(4);
  });
});

describe('startTargetedReview', () => {
  const t0 = day1;
  const words = () => Object.keys(lexicon).filter(isWord);

  it('builds a review of exactly these items, in this order, and sets it as the review in progress', async () => {
    await store().init();
    const ids = words().slice(0, 6);
    await seedCards(ids, t0);
    const wanted = [ids[3]!, ids[0]!, ids[3]!, ids[5]!]; // a duplicate

    const lesson = await store().startTargetedReview(wanted, new Date(t0.getTime() + 3_600_000));

    expect(lesson?.reviewItems).toEqual([ids[3], ids[0], ids[5]]);
    expect(lesson!.exercises.length).toBeGreaterThan(0);
    expect(store().reviewLesson).toBe(lesson);
    expect(store().reviewIsExtra).toBe(false);
  });

  it('leaves out items that have no card, and returns nothing (clearing the review) when none has one', async () => {
    await store().init();
    const ids = words().slice(0, 4);
    await seedCards(ids.slice(0, 3), t0);

    expect((await store().startTargetedReview([ids[3]!, ids[1]!], t0))?.reviewItems).toEqual([ids[1]]);

    expect(await store().startTargetedReview([ids[3]!], t0)).toBeUndefined();
    expect(store().reviewLesson).toBeUndefined();
    expect(await store().startTargetedReview([], t0)).toBeUndefined();
  });

  it('covers at most 15 items', async () => {
    await store().init();
    const ids = words().slice(0, 20);
    await seedCards(ids, t0);

    const lesson = await store().startTargetedReview(ids, t0);

    expect(lesson?.reviewItems).toEqual(ids.slice(0, 15));
  });

  it('follows a failed checkpoint: the path stays, the missed items are reviewed, and a pass moves on', async () => {
    await repo().setPath({ nextIndex: firstCheckpoint, includeSection0: false });
    await repo().appendXp({ amount: 5, source: 'lesson', localDay: '2026-10-01' }); // legacy data: the lessons before the checkpoint count as done
    await store().init();
    const checkpoint = steps[firstCheckpoint]!;
    if (checkpoint.kind !== 'checkpoint') throw new Error('not a checkpoint');
    const unit = getUnit(checkpoint.unitId)!;
    const missed = unit.newItems.filter((id) => isWord(id)).slice(0, 3);
    const verdict: CheckpointResult = { score: 0.4, passed: false, assessed: true, missedItems: missed };
    const input = (result: CheckpointResult) => ({
      unitId: checkpoint.unitId,
      stepIndex: firstCheckpoint,
      result: summary({ accuracy: result.score, newItemsLearned: [], itemGrades: missed.map((itemId) => ({ itemId, grade: result.passed ? ('good' as const) : ('again' as const) })), checkpoint: result }),
      now: day1,
    });

    const failed = await store().recordCheckpointResult(input(verdict));

    expect(failed).toMatchObject({ xp: CHECKPOINT_FAIL_XP, checkpoint: verdict, levelChanges: [] });
    expect(store().path.nextIndex).toBe(firstCheckpoint);
    expect(store().todayXp).toBe(CHECKPOINT_FAIL_XP);
    const events = await repo().listEvents({ types: ['session'] });
    expect(events[0]).toMatchObject({ sessionKind: 'checkpoint', completedStep: false, xp: CHECKPOINT_FAIL_XP });

    const review = await store().startTargetedReview(failed.checkpoint!.missedItems, day2);
    expect(review?.reviewItems).toEqual(missed);

    const retry = await store().recordCheckpointResult(input({ score: 0.8, passed: true, assessed: true, missedItems: [] }));
    expect(retry.xp).toBe(CHECKPOINT_PASS_XP);
    expect(store().path.nextIndex).toBe(firstCheckpoint + 1);
  });
});

describe('recordReviewResult: what the learner earned', () => {
  it('returns the XP v2 for the items graded, the items strengthened and no new cards', async () => {
    await store().init();
    await record(0);
    const l0 = getLesson(lessonAt(0))!;
    const grades = l0.newItems.map((itemId, i) => ({ itemId, grade: i % 2 === 0 ? ('good' as const) : ('again' as const) }));

    const out = await store().recordReviewResult({ lessonId: 'review.2026-10-06', result: summary({ accuracy: 0.8, itemGrades: grades, newItemsLearned: [] }), now: day2 });

    expect(out).toEqual({
      xp: Math.max(2, Math.round(l0.newItems.length * 0.8)),
      strengthened: grades.filter((g) => g.grade === 'good').length,
      newCards: 0,
      challengeLevels: zeroLevels,
      levelChanges: [],
    });
    expect(store().path.nextIndex).toBe(1);
  });

  it('refreshes the due numbers: a reviewed item is no longer due', async () => {
    await store().init();
    await record(0);
    const l0 = getLesson(lessonAt(0))!;
    await store().refreshDue(dueDay);
    expect(store().dueCount).toBe(l0.newItems.length);

    await store().recordReviewResult({ lessonId: 'review.2026-10-09', result: summary({ itemGrades: l0.newItems.map((itemId) => ({ itemId, grade: 'good' as const })), newItemsLearned: [] }), now: dueDay });

    expect(store().dueCount).toBe(0);
    expect(store().reviewPressure).toBe(0);
  });
});

describe('review pressure (ADR 0008 §2); Continue never waits for a due review (ADR 0009 §2, withdrawn)', () => {
  const t0 = day1;
  const nowDue = dueDay;

  async function expectPressure(ids: readonly string[], dueCount: number, pressure: number) {
    await store().init();
    await seedCards(ids, t0);
    await store().refreshDue(nowDue);

    expect(store().dueCount).toBe(dueCount);
    expect(store().reviewPressure).toBeCloseTo(pressure, 6);
    expect(store().continueAction().kind).toBe('lesson');
  }

  it('7 due everyday words (tier 1) are pressure 14', async () => {
    await expectPressure(idsWithImportance(1).slice(0, 7), 7, 14);
  });

  it('12 due rare words (tier 5) are pressure 5.6', async () => {
    await expectPressure(idsWithImportance(5).slice(0, 12), 12, (12 * 0.7) / 1.5);
  });

  it('with only tier-3 items the pressure is the due count', async () => {
    const tier3 = idsWithImportance(3);
    await expectPressure(tier3.slice(0, 10), 10, 10);
    await store().resetProgress();
    await expectPressure(tier3.slice(0, 9), 9, 9);
  });

  it('is recomputed with the day: items that are not due yet add nothing', async () => {
    await store().init();
    await seedCards(idsWithImportance(1).slice(0, 7), t0);

    await store().refreshDay(t0); // minutes after they were learned
    expect(store().reviewPressure).toBe(0);
    expect(store().continueAction().kind).toBe('lesson');

    await store().refreshDay(nowDue);
    expect(store().reviewPressure).toBe(14);
    expect(store().continueAction().kind).toBe('lesson');
  });
});

describe('importanceOfId', () => {
  it('reads the tier from the course lexicon and counts anything unknown as tier 3', () => {
    const core = idsWithImportance(1)[0]!;
    const rare = idsWithImportance(5)[0]!;
    expect([importanceOfId(core), importanceOfId(rare), importanceOfId('w.not_in_the_lexicon')]).toEqual([1, 5, 3]);
  });
});

describe('resetProgress', () => {
  it('clears the event log and the steps, and starts the sync state over with a new device id', async () => {
    await store().init();
    const { deviceId } = await repo().getSyncState();
    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 });

    await store().resetProgress();

    expect(await repo().countEvents()).toBe(0);
    expect((await repo().getCompletedSteps()).size).toBe(0);
    expect(await repo().getSyncState()).toEqual({ deviceId: expect.any(String), cursor: null, lastSyncAt: null });
    expect((await repo().getSyncState()).deviceId).not.toBe(deviceId);
    expect(store().path).toEqual({ nextIndex: 0 });
    expect(store().totalXp).toBe(0);

    await store().init(); // nothing left to baseline
    expect(await repo().countEvents()).toBe(0);
    expect(store().path.nextIndex).toBe(0);
  });
});

describe('recordEggDiscovery', () => {
  it('counts the finds on this device and never writes an event (so nothing syncs)', async () => {
    await store().init();
    const first = await store().recordEggDiscovery();
    expect(await store().recordEggDiscovery()).toBe(first + 1);
    expect(await store().recordEggDiscovery()).toBe(first + 2);
    expect(await repo().countEvents()).toBe(0);
  });
});

describe('nudge prefs (ADR 0010)', () => {
  it('are on and locked by default, are kept on the device and read back by init, and never write an event', async () => {
    await store().init();
    expect(store().nudgePrefs).toEqual({ nudgesEnabled: true, customNudgeUnlocked: false });

    await store().setNudgePrefs({ customNudgeUnlocked: true });
    await store().setNudgePrefs({ nudgesEnabled: false });
    expect(store().nudgePrefs).toEqual({ nudgesEnabled: false, customNudgeUnlocked: true });
    expect(JSON.parse((await repo().getKv('nudge_prefs'))!)).toEqual({ nudgesEnabled: false, customNudgeUnlocked: true });
    expect(await repo().countEvents()).toBe(0);

    useAppStore.setState({ nudgePrefs: { nudgesEnabled: true, customNudgeUnlocked: false } });
    await store().init();
    expect(store().nudgePrefs).toEqual({ nudgesEnabled: false, customNudgeUnlocked: true });

    await store().setNudgePrefs({ nudgesEnabled: true, customNudgeUnlocked: false });
  });
});
