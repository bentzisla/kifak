/*
 * Rebuilds the caches that drive the UI from the full event log (ADR 0007 §3): after another device's events arrive,
 * the cards, completed steps, lesson bests, XP per day, streak and the synced account prefs are DERIVED again with the
 * pure functions of `@app/core`, so every device that holds the same events ends with the same numbers.
 *
 * Everything runs in ONE `repo.transaction`, reads the log inside it (so a session finished meanwhile is either in the
 * log and in the caches, or in neither) and writes only what differs, so running it twice changes nothing.
 *
 * It uses only existing repo methods, which shapes two details:
 *  - XP: `xp_log` is append-only, so the cache is brought to the derivation by appending the per-day difference (a
 *    negative amount when the cache is ahead). Needs no repo change, but a `replaceXpLog(byDay)` would be cleaner.
 *  - lesson best: `upsertLessonProgress` keeps the earliest `completedAt` and the highest `bestAccuracy`, which is the
 *    derivation's own rule, so both converge.
 */
import {
  ACCOUNT_PREF_KEYS,
  deriveCards,
  deriveCompletedSteps,
  deriveLessonBest,
  deriveSummary,
  importanceOf,
  mergePrefs,
  reviewFor,
  type AccountPrefs,
  type CardJson,
  type LocalDay,
} from '@app/core';

import { canonicalIso } from '../normalize';
import type { ProgressRepo, UserPrefs } from '../types';

/** Device-local flag: pulled events changed the log, and the caches were not rebuilt from it yet (set `'1'`, cleared `'0'`). */
export const STALE_KEY = 'sync_caches_stale';

/** Before any real day: `xpByDay(ALL_DAYS)` returns the whole `xp_log`. */
const ALL_DAYS = '0000-01-01';

/** How many rows each cache had to write. All zero (and `streak` / `prefs` false) means the caches were already right. */
export type CacheChanges = {
  cards: number;
  completedSteps: number;
  lessonBest: number;
  /** Days whose XP changed. */
  xpDays: number;
  streak: boolean;
  /** The synced account prefs changed (name, gender, Section 0, goal, transliteration, speech check, challenge). */
  prefs: boolean;
};

export function hasChanges(c: CacheChanges): boolean {
  return c.cards > 0 || c.completedSteps > 0 || c.lessonBest > 0 || c.xpDays > 0 || c.streak || c.prefs;
}

/** The lexicon as far as scheduling needs it: an item's `importance` (a `LexiconItem` fits). */
export type ImportanceLexicon = Readonly<Record<string, { importance?: number }>>;

const timeOf = (iso: string): number => Date.parse(iso);

/** `iso` in the one canonical format (`toISOString`) the cache sorts on; an unparseable value is kept as it is (it must not stop a rebuild). */
function tidyIso(iso: string): string {
  try {
    return canonicalIso(iso);
  } catch {
    return iso;
  }
}

/** The card with its two timestamps in the canonical format, as the cache stores them. */
function canonicalCard(card: CardJson): CardJson {
  return { ...card, due: tidyIso(card.due), last_review: card.last_review === null ? null : tidyIso(card.last_review) };
}

function sameCard(a: CardJson | undefined, b: CardJson): boolean {
  if (!a) return false;
  const keys = Object.keys(b) as (keyof CardJson)[];
  return keys.length === Object.keys(a).length && keys.every((k) => a[k] === b[k]);
}

/** `deriveSummary` also reports today's XP; nothing here reads it, so any day will do. */
const UNUSED_TODAY: LocalDay = ALL_DAYS;

/**
 * Rebuilds the caches from the whole event log. Returns what changed, so the store knows what to refresh.
 * `lexicon` gives each item's importance tier, so a replayed card is scheduled as the live review was (ADR 0008 §2).
 */
export function rebuildCaches(repo: ProgressRepo, input: { lexicon: ImportanceLexicon }): Promise<CacheChanges> {
  const { lexicon } = input;
  const importanceOfItem = (itemId: string) => importanceOf(Object.hasOwn(lexicon, itemId) ? lexicon[itemId] : undefined);

  return repo.transaction(async () => {
    const events = await repo.listEvents();
    const changes: CacheChanges = { cards: 0, completedSteps: 0, lessonBest: 0, xpDays: 0, streak: false, prefs: false };

    // Cards: replay each item with its own tier's scheduler; write the ones that differ. A card that has no event
    // (it exists only here) is left alone.
    const derivedCards = deriveCards(events, { reviewForItem: (itemId) => reviewFor(importanceOfItem(itemId)) });
    const localCards = await repo.getCards();
    const cardWrites = Object.entries(derivedCards)
      .map(([itemId, card]) => ({ itemId, card: canonicalCard(card) }))
      .filter(({ itemId, card }) => !sameCard(Object.hasOwn(localCards, itemId) ? localCards[itemId] : undefined, card));
    if (cardWrites.length > 0) await repo.upsertCards(cardWrites);
    changes.cards = cardWrites.length;

    // Completed steps: the repo keeps the earliest time and the highest accuracy, which is the derivation's own rule.
    const localSteps = await repo.getCompletedSteps();
    for (const [stepId, d] of deriveCompletedSteps(events)) {
      const l = localSteps.get(stepId);
      if (l && timeOf(l.completedAt) <= timeOf(d.completedAt) && l.bestAccuracy >= d.bestAccuracy) continue;
      await repo.upsertCompletedStep(stepId, d.completedAt, d.bestAccuracy);
      changes.completedSteps += 1;
    }

    // Lesson best: every lesson that has a session or a baseline entry; the repo keeps the earliest time and the best accuracy.
    const localLessons = new Map((await repo.getLessonProgress()).map((p) => [p.lessonId, p]));
    for (const [lessonId, d] of Object.entries(deriveLessonBest(events))) {
      const l = localLessons.get(lessonId);
      if (l && l.bestAccuracy >= d.bestAccuracy && timeOf(l.completedAt) <= timeOf(d.completedAt)) continue;
      await repo.upsertLessonProgress({ lessonId, bestAccuracy: d.bestAccuracy, completedAt: d.completedAt });
      changes.lessonBest += 1;
    }

    // XP per day and the streak come from one pass (`deriveSummary` also seeds the streak from the baselines).
    const summary = deriveSummary(events, UNUSED_TODAY);
    const localXp = await repo.xpByDay(ALL_DAYS);
    const days = new Set([...Object.keys(localXp), ...Object.keys(summary.xpByDay)]);
    for (const day of [...days].sort()) {
      const delta = (summary.xpByDay[day] ?? 0) - (localXp[day] ?? 0);
      if (delta === 0) continue;
      await repo.appendXp({ amount: delta, source: 'lesson', localDay: day });
      changes.xpDays += 1;
    }
    const localStreak = await repo.getStreak();
    const { current, longest, lastDay } = summary.streak;
    if (localStreak.current !== current || localStreak.longest !== longest || localStreak.lastDay !== lastDay) {
      await repo.setStreak({ current, longest, lastDay });
      changes.streak = true;
    }

    // Account prefs: last writer wins per field over every prefs event; device prefs are not touched.
    const prefs = await repo.loadPrefs();
    const base: AccountPrefs = {
      addressGender: prefs.addressGender,
      includeSection0: prefs.includeSection0,
      dailyGoalMinutes: prefs.dailyGoalMinutes,
      translit: prefs.translit,
      speechCheck: prefs.speechCheck,
      challenge: prefs.challenge,
      ...(prefs.name !== undefined ? { name: prefs.name } : {}),
    };
    const merged = mergePrefs(events, base);
    const next: UserPrefs = { ...prefs };
    for (const key of ACCOUNT_PREF_KEYS) {
      if (Object.is(prefs[key], merged[key])) continue;
      (next as Record<string, unknown>)[key] = merged[key];
      changes.prefs = true;
    }
    if (changes.prefs) await repo.savePrefs(next);

    await repo.setKv(STALE_KEY, '0');
    return changes;
  });
}
