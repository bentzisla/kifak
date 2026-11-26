import {
  cardAt,
  deriveConfusionPairs,
  deriveIntroduced, deriveMistakes,
  explainCardAt,
  explainCardKey,
  provenItems,
  spokenItems,
  remedyCardKey,
  type ConfusionPair,
  type MistakeRecord,
  type RemedyCard,
  type RemedyShow,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { getLesson } from '../content';
import type { ProgressRepo } from '../types';
import { getRepo } from './helpers';
import type { AppState } from './types';

/*
 * Learning signals on the device (ADR 0018 §2-§5). The mistakes and the confusion pairs are derived from the event log
 * (they sync with it); the remedy history, the "לא הבנתי" requests and the card ratings are device-local (repo key/value
 * store), and nothing here is sent anywhere in step 1.
 */

/** `kv` keys. */
export const REMEDY_SHOWN_KEY = 'remedy_shown';
export const REMEDY_REQUESTS_KEY = 'remedy_requests';
export const CARD_FEEDBACK_KEY = 'card_feedback';

/** Kept entries (oldest dropped first). */
export const REMEDY_SHOWN_MAX = 200;
export const CARD_FEEDBACK_MAX = 300;

/** A "לא הבנתי" waiting to be answered: the card (or `explainHe` note, `explain`) at `lessonId`'s exercise `index`. */
export type RemedyRequest = { key: string; lessonId: string; index: number; explain?: boolean; at: string };
/** One press of "עזר לי" / "לא הבנתי". Kept on the device for the later opt-in statistics (ADR 0018 §5-§6). */
export type CardFeedback = { key: string; kind: 'helped' | 'unclear'; at: string };
/** Which card or note a press is about: `explain` for the `explainHe` line of a graded exercise. */
export type CardRef = { lessonId: string; index: number; explain?: boolean };

export type SignalsSlice = {
  /** Every classified mistake in the event log (`deriveMistakes`). */
  mistakes: MistakeRecord[];
  /** The active confusion pairs now (`deriveConfusionPairs`). */
  confusionPairs: ConfusionPair[];
  /**
   * Items whose intro card the learner has seen (`deriveIntroduced`): the new items of lessons played and of reviews that
   * re-introduced them, not of lessons a test-out skipped. A card outside it is reviewed only after its intro card.
   */
  introduced: ReadonlySet<string>;
  /**
   * Items the learner has proven (ADR 0027 §2, `provenItems`): graded good or easy after the lesson that introduced them,
   * with no hint and no lenient pass, and not fading now. The level map's proven marker counts the level words among them.
   */
  proven: ReadonlySet<string>;
  /** Items said aloud from memory and heard by the recognizer, not fading now (ADR 0027 §2a, `spokenItems`): the speaking part of the proven marker. */
  spoken: ReadonlySet<string>;
  /** When remedy cards opened a lesson. */
  remedyShown: RemedyShow[];
  /** "לא הבנתי" presses whose card has not been shown again yet, oldest first. */
  remedyRequests: RemedyRequest[];
  /** "עזר לי" / "לא הבנתי" presses, oldest first. */
  cardFeedback: CardFeedback[];

  /** The remedy slot was passed (the learner saw the card): remember it, and drop the request it answered. */
  markRemedyShown(key: string, now?: Date): Promise<void>;
  /**
   * "עזר לי" / "לא הבנתי" on a card or an `explainHe` line. "לא הבנתי" also asks for the card again at the start of the
   * next lesson, once (a second press while it waits changes nothing).
   */
  rateCard(ref: CardRef, kind: CardFeedback['kind'], now?: Date): Promise<void>;
};

export const cardKeyOf = (ref: CardRef): string => (ref.explain ? explainCardKey(ref.lessonId, ref.index) : remedyCardKey(ref.lessonId, ref.index));

/** The card a request asks for, from the content as it is now; `undefined` when the lesson or card is gone. */
export function requestedCard(req: RemedyRequest): RemedyCard | undefined {
  const lesson = getLesson(req.lessonId);
  if (!lesson) return undefined;
  return req.explain ? explainCardAt(lesson, req.index) : cardAt(lesson, req.index);
}

function parseList<T>(raw: string | null, ok: (v: Record<string, unknown>) => T | undefined): T[] {
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((v) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? [ok(v as Record<string, unknown>)].filter((x): x is T => x !== undefined) : []));
}

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

export const parseRemedyShown = (raw: string | null): RemedyShow[] =>
  parseList(raw, (v) => (str(v.key) && str(v.at) ? { key: v.key, at: v.at, ...(v.requested === true ? { requested: true } : {}) } : undefined));

export const parseRemedyRequests = (raw: string | null): RemedyRequest[] =>
  parseList(raw, (v) =>
    str(v.key) && str(v.lessonId) && str(v.at) && typeof v.index === 'number' && Number.isInteger(v.index) && v.index >= 0
      ? { key: v.key, lessonId: v.lessonId, index: v.index, at: v.at, ...(v.explain === true ? { explain: true } : {}) }
      : undefined,
  );

export const parseCardFeedback = (raw: string | null): CardFeedback[] =>
  parseList(raw, (v) => (str(v.key) && str(v.at) && (v.kind === 'helped' || v.kind === 'unclear') ? { key: v.key, kind: v.kind, at: v.at } : undefined));

/** The derived signals (one read of the session events). */
export async function loadDerivedSignals(r: ProgressRepo, now: Date): Promise<Pick<SignalsSlice, 'mistakes' | 'confusionPairs' | 'introduced' | 'proven' | 'spoken'>> {
  const [events, cards] = await Promise.all([r.listEvents({ types: ['session', 'baseline'] }), r.getCards()]);
  const sessions = events.filter((e) => e.type === 'session');
  return {
    mistakes: deriveMistakes(sessions),
    confusionPairs: deriveConfusionPairs(sessions, now),
    introduced: deriveIntroduced(events),
    proven: provenItems(events, cards, now),
    spoken: spokenItems(events, cards, now),
  };
}

/** Everything the slice holds, read from the active store. */
export async function loadSignals(r: ProgressRepo, now: Date): Promise<Pick<SignalsSlice, 'mistakes' | 'confusionPairs' | 'introduced' | 'proven' | 'spoken' | 'remedyShown' | 'remedyRequests' | 'cardFeedback'>> {
  const [derived, shown, requests, feedback] = await Promise.all([
    loadDerivedSignals(r, now),
    r.getKv(REMEDY_SHOWN_KEY),
    r.getKv(REMEDY_REQUESTS_KEY),
    r.getKv(CARD_FEEDBACK_KEY),
  ]);
  return { ...derived, remedyShown: parseRemedyShown(shown), remedyRequests: parseRemedyRequests(requests), cardFeedback: parseCardFeedback(feedback) };
}

export const createSignalsSlice: StateCreator<AppState, [], [], SignalsSlice> = (set, get) => ({
  mistakes: [],
  confusionPairs: [],
  introduced: new Set<string>(),
  proven: new Set<string>(),
  spoken: new Set<string>(),
  remedyShown: [],
  remedyRequests: [],
  cardFeedback: [],

  async markRemedyShown(key, now = new Date()) {
    const requested = get().remedyRequests.some((q) => q.key === key);
    const remedyShown = [...get().remedyShown, { key, at: now.toISOString(), ...(requested ? { requested: true } : {}) }].slice(-REMEDY_SHOWN_MAX);
    const remedyRequests = get().remedyRequests.filter((q) => q.key !== key);
    set({ remedyShown, remedyRequests });
    const r = getRepo();
    try {
      await Promise.all([r.setKv(REMEDY_SHOWN_KEY, JSON.stringify(remedyShown)), r.setKv(REMEDY_REQUESTS_KEY, JSON.stringify(remedyRequests))]);
    } catch (e) {
      console.warn('[signals] could not save the remedy history', e);
    }
  },

  async rateCard(ref, kind, now = new Date()) {
    const key = cardKeyOf(ref);
    const at = now.toISOString();
    const cardFeedback = [...get().cardFeedback, { key, kind, at }].slice(-CARD_FEEDBACK_MAX);
    const waiting = get().remedyRequests.some((q) => q.key === key);
    const remedyRequests =
      kind === 'unclear' && !waiting
        ? [...get().remedyRequests, { key, lessonId: ref.lessonId, index: ref.index, at, ...(ref.explain ? { explain: true } : {}) }]
        : get().remedyRequests;
    set({ cardFeedback, remedyRequests });
    const r = getRepo();
    try {
      await Promise.all([r.setKv(CARD_FEEDBACK_KEY, JSON.stringify(cardFeedback)), r.setKv(REMEDY_REQUESTS_KEY, JSON.stringify(remedyRequests))]);
    } catch (e) {
      console.warn('[signals] could not save the card feedback', e);
    }
  },
});
