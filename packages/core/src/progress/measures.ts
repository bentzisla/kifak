import { retrievability, type CardJson } from '../srs/fsrs';
import { isMastered } from '../srs/mastery';
import { addLocalDays, type LocalDay } from './localDay';
import type { PathStep } from './path';
import { CORE_AT_RISK_R } from './report';

/*
 * Language measures (ADR 0016 §2): what the learner knows, what is fading, what they said aloud and what they can do,
 * shown beside XP and the streak. Pure: the cards, days and course are passed in, `now` / `today` too.
 */

export type KnownItems = {
  /** Counted items that have a card (learned). */
  learned: number;
  /** Of them, the mastered ones (`isMastered`, ADR 0012). */
  solid: number;
  /** Of them, the ones whose retrievability at `now` is below `CORE_AT_RISK_R` (the weekly report's "at risk"). */
  fading: number;
};

/**
 * Words and phrases the learner knows, read off their FSRS cards: every card whose item `counts` (the app passes the
 * lexicon's words and chunks, as the learned-words screen lists them; default: every card). A card is solid or fading
 * or neither, never both (mastery needs R >= 0.9).
 */
export function knownItems(cards: Readonly<Record<string, CardJson>>, now: Date, counts: (itemId: string) => boolean = () => true): KnownItems {
  let learned = 0;
  let solid = 0;
  let fading = 0;
  for (const [itemId, card] of Object.entries(cards)) {
    if (!counts(itemId)) continue;
    learned += 1;
    if (isMastered(card, now)) solid += 1;
    else if (retrievability(card, now) < CORE_AT_RISK_R) fading += 1;
  }
  return { learned, solid, fading };
}

/** How many days back "this week" reaches for the speaking count: today and the six days before it. */
export const SPOKEN_WINDOW_DAYS = 7;

/** Speaking answers per local day older than this are dropped when a day is added (`addSpokenAnswers`). */
export const SPOKEN_KEEP_DAYS = 60;

/** The speaking answers of the `days` local days that end on `today` (today included). Days outside are ignored. */
export function spokenInLastDays(byDay: Readonly<Record<LocalDay, number>>, today: LocalDay, days: number = SPOKEN_WINDOW_DAYS): number {
  const first = addLocalDays(today, -(days - 1));
  let n = 0;
  for (const [day, count] of Object.entries(byDay)) if (day >= first && day <= today && count > 0) n += count;
  return n;
}

/**
 * `byDay` with `count` speaking answers added to `day`, and the days more than `SPOKEN_KEEP_DAYS` before `day` dropped,
 * so the stored map stays small. A count that is not a positive integer adds nothing.
 */
export function addSpokenAnswers(byDay: Readonly<Record<LocalDay, number>>, day: LocalDay, count: number): Record<LocalDay, number> {
  const oldest = addLocalDays(day, -(SPOKEN_KEEP_DAYS - 1));
  const out: Record<LocalDay, number> = {};
  for (const [d, n] of Object.entries(byDay)) if (d >= oldest && n > 0) out[d] = n;
  if (Number.isInteger(count) && count > 0) out[day] = (out[day] ?? 0) + count;
  return out;
}

const unitOf = (step: PathStep): string | undefined => (step.kind === 'checkpoint' ? step.unitId : step.lessonId.split('.')[0]);

/**
 * Units whose every step on the path lies behind the frontier (`nextIndex`), in path order. A unit with no steps on the
 * path is never complete.
 */
export function completedUnitIds(steps: readonly PathStep[], nextIndex: number): string[] {
  const lastIndex = new Map<string, number>();
  steps.forEach((step, i) => {
    const unit = unitOf(step);
    if (unit) lastIndex.set(unit, i);
  });
  return [...lastIndex].filter(([, last]) => last < nextIndex).map(([unit]) => unit);
}

export type CanDoUnit = { unitId: string; titleHe: string; canDo: string[] };

/**
 * "What you can do" (ADR 0016 §2): the `canDoHe` lines of the completed units (`completedUnitIds`), latest unit first.
 * Units without can-do lines are left out.
 */
export function canDoOfCompletedUnits(
  units: readonly { id: string; titleHe: string; canDoHe?: readonly string[] }[],
  steps: readonly PathStep[],
  nextIndex: number,
): CanDoUnit[] {
  const byId = new Map(units.map((u) => [u.id, u]));
  return completedUnitIds(steps, nextIndex)
    .reverse()
    .flatMap((id) => {
      const unit = byId.get(id);
      return unit && unit.canDoHe && unit.canDoHe.length > 0 ? [{ unitId: id, titleHe: unit.titleHe, canDo: [...unit.canDoHe] }] : [];
    });
}
