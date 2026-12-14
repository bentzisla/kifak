import { compareText } from '../sync/order';
import type { Exercise, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import { introducedByLesson, testedItems } from '../engine/answers';
import { testedItemsOfEveryAnswer } from '../engine/constituents';
import { kindTraits, kindsWhere } from '../engine/kinds';
import type { ImportanceOf } from '../srs/importance';
import { isMastered } from '../srs/mastery';
import { PRACTICE_MAX_ITEMS, rankByPriority, type ItemState } from '../srs/practice';
import { GENERATE_PRODUCTION_STABILITY_DAYS, generateContrastExercise, generateItemExercise } from './generate';
import { hash, rng, shuffle } from './rng';

/**
 * Exercises never used in a review: teaching-only cards, dialogues and stories (too long for a quick review), and the
 * repetition kinds whose answer is on screen (`speak`, `type_translit`): a clean pass of those grades nothing (ADR 0019 §3),
 * so a due item reviewed only by one would stay due for ever.
 */
export const REVIEW_EXCLUDED_KINDS: ReadonlySet<Exercise['kind']> = kindsWhere('reviewable', (r) => !r);
/** At most this many exercises per item. */
export const REVIEW_EXERCISES_PER_ITEM = 2;
export const REVIEW_MAX_EXERCISES = 15;
/** At most this many intro cards (re-taught leeches and never-introduced items) in one review or warm-up. */
export const REVIEW_MAX_INTRO_CARDS = 3;
/** "Extra practice" (nothing due): how many weakest items to revisit. */
export const EXTRA_PRACTICE_ITEMS = 10;

export type ReviewSeed = Date | string | number;

export interface BuildReviewInput {
  /** Picked item ids, in priority order (most overdue / weakest first). */
  items: readonly ItemId[];
  /** Lessons to draw authored exercises from (the app passes only the ones the learner has played). */
  lessons: readonly Lesson[];
  lexicon: Record<string, LexiconItem>;
  /** Seed for deterministic shuffling; a Date is also used for the id (`review.YYYY-MM-DD`, UTC) unless `day` is given. */
  seedOrNow: ReviewSeed;
  /** Local day for the lesson id (YYYY-MM-DD). */
  day?: string;
  /** Course `enabledExerciseKinds`; when given, only these kinds are used. */
  enabledKinds?: readonly string[];
  /**
   * Items the learner has been taught. When given, an exercise is skipped if any item it tests is not in this set,
   * so a review never tests something never taught. Omitted = no restriction.
   */
  learned?: ReadonlySet<ItemId>;
  /**
   * Course order (`lessonOrder(bundle)`). When given, Arabic shared by several items counts for the ones introduced
   * by the exercise's own lesson, not for a later item with the same text (see `TestedItemsOptions`).
   */
  lessonOrder?: readonly string[];
  /**
   * The extension lessons in course order (`extraLessonOrder(bundle)`, ADR 0035 §3), with `lessonOrder`. An exercise of a
   * path lesson then never counts for an extension word with the same Arabic, and is not left out for a learner who never
   * learned that word; an extension word is reviewed with the exercises of its own unit's extension lessons.
   */
  extraLessons?: readonly string[];
  /**
   * ADR 0008 §3: an item with no usable authored exercise gets one generated from the lexicon
   * (`generateItemExercise`). Omitted = authored exercises only.
   */
  generate?: ReviewGenerateOptions;
  /**
   * Leeches (ADR 0008 §2): picked items in this set are re-taught. Their `intro_card` is shown right before
   * their first exercise in the review, and that exercise is a recognition one. Intro cards do not count toward
   * `REVIEW_MAX_EXERCISES`.
   */
  leeches?: ReadonlySet<ItemId>;
  /**
   * At most this many exercises per picked item (default `REVIEW_EXERCISES_PER_ITEM`, 2). `1` gives every item at most
   * one exercise (a multi-item exercise still covers several): the interleaved warm-up (`pickWarmup`) uses it.
   */
  exercisesPerItem?: number;
  /**
   * Active confusion pairs (ADR 0018 §3, `partnersOf`): a picked item in a pair gets one generated contrast exercise
   * (`generateContrastExercise`, its partner among the distractors) before any other, once per pair. Needs `generate`
   * (its `learned` pool); it counts toward `REVIEW_MAX_EXERCISES` and as one of the item's exercises.
   */
  contrasts?: Readonly<Record<ItemId, readonly ItemId[]>>;
  /**
   * ADR 0019 §4: items with a card whose intro card the learner has never seen (their lesson was skipped by a test-out).
   * A picked one is re-taught like a leech (its intro card right before its first exercise). One that is not picked gets
   * no intro card, so no exercise may test it: an authored exercise that tests it (a `match_pairs` of a skipped lesson
   * chosen for another item) is skipped. None of them is ever a generated distractor or a contrast partner, picked or
   * not. With `intro_card` not among `enabledKinds`, no exercise tests any of them.
   */
  notIntroduced?: ReadonlySet<ItemId>;
  /**
   * At most this many picked items are re-taught with their intro card (default `REVIEW_MAX_INTRO_CARDS`): the
   * never-introduced ones first, then the leeches, in `items` order. A leech past the cap gets no card; a never-introduced
   * item past it is blocked like an unpicked one.
   */
  maxIntroCards?: number;
}

export interface ReviewGenerateOptions {
  /** Items the learner has been taught: the pool generated distractors are drawn from. */
  learned: ReadonlySet<ItemId>;
  /** FSRS stability (days) of an item; below 7 or unknown gets a recognition exercise, 7 or more a production one (`say_he_to_ar`, typed as `type_ar` when speaking is off). */
  stabilityOf?: (id: ItemId) => number | undefined;
  /** Course order, to prefer distractors introduced near the item. Defaults to the review's own `lessonOrder`. */
  lessonOrder?: readonly string[];
  /** The learner cannot speak (`prefs.skipSpeaking`): a strong item is typed (`type_ar`, from the Hebrew), not said (`say_he_to_ar`, ADR 0017 §7). */
  skipSpeaking?: boolean;
}

interface Candidate {
  key: string;
  exercise: Exercise;
  /** The lesson introduces one of the picked items. */
  home: boolean;
  tested: ItemId[];
}

/**
 * Kinds a leech may start with (ADR 0008 §2): picking or matching, never typing, building Arabic or speaking.
 * The split follows `challenge/skills.ts` (recognition plus the listening-by-selection kind).
 */
const EASY_KINDS: ReadonlySet<Exercise['kind']> = kindsWhere('leechStart');

/**
 * Synthetic review lesson (docs/screens/practice.md, 02-architecture §3): authored exercises chosen from
 * `lessons` so that every picked item is tested, <= 2 exercises per item, <= 15 exercises in total.
 * With `generate` (ADR 0008 §3) an item no authored exercise tests gets one generated exercise (it counts toward
 * the 15); with `leeches` (ADR 0008 §2) each leech starts with a recognition exercise preceded by its intro card
 * (intro cards are not counted). Pure and deterministic for a given input.
 */
export function buildReviewLesson(input: BuildReviewInput): Lesson {
  const { items, lessons, lexicon, seedOrNow, day, enabledKinds, learned, lessonOrder, extraLessons } = input;
  const perItem = input.exercisesPerItem ?? REVIEW_EXERCISES_PER_ITEM;
  const picked = new Set(items);
  const seedStr = seedOrNow instanceof Date ? seedOrNow.toISOString().slice(0, 10) : String(seedOrNow);
  const dayStr = day ?? (seedOrNow instanceof Date ? seedStr : seedStr.slice(0, 10));
  const rand = rng(hash(`${seedStr}|${items.join(',')}`));
  const enabled = enabledKinds ? new Set(enabledKinds) : undefined;
  // ADR 0019 §4: a never-introduced item may be tested only when this review shows its intro card (it is picked and intro
  // cards are enabled); every other one is blocked. None is ever offered as a distractor.
  const notIntroduced = input.notIntroduced ?? new Set<ItemId>();
  const introCards = !enabled || enabled.has('intro_card');
  // At most REVIEW_MAX_INTRO_CARDS items are re-taught with their card (report 2026-11-12: "many words I already know
  // come back as new"): never-introduced items first (nothing else may test them), then the leeches, most urgent first.
  const reteach = new Set(
    [
      ...items.filter((id) => introCards && notIntroduced.has(id)),
      ...items.filter((id) => input.leeches?.has(id) && !notIntroduced.has(id)),
    ].slice(0, input.maxIntroCards ?? REVIEW_MAX_INTRO_CARDS),
  );
  const blocked = new Set([...notIntroduced].filter((id) => !reteach.has(id)));
  const leeches = input.leeches || notIntroduced.size > 0 ? reteach : undefined;
  const generate: ReviewGenerateOptions | undefined =
    input.generate && notIntroduced.size > 0
      ? { ...input.generate, learned: new Set([...input.generate.learned].filter((id) => !notIntroduced.has(id))) }
      : input.generate;

  const byItem = new Map<ItemId, Candidate[]>();
  const seen = new Set<string>();
  for (const lesson of lessons) {
    const homeItems = new Set(lesson.newItems);
    const introducedBefore = lessonOrder ? introducedByLesson(lexicon, lessonOrder, lesson.id, { extraLessons }) : undefined;
    lesson.exercises.forEach((exercise, i) => {
      if (REVIEW_EXCLUDED_KINDS.has(exercise.kind) || (enabled && !enabled.has(exercise.kind))) return;
      const touched = testedItems(exercise, lexicon, { introducedBefore });
      if (learned && touched.some((t) => !learned.has(t))) return;
      if (touched.some((t) => blocked.has(t))) return;
      // ENG-02: an exercise reviews an item only when every accepted answer credits it (one speak_respond alternative does not).
      const tested = testedItemsOfEveryAnswer(exercise, lexicon, { introducedBefore });
      const hits = tested.filter((t) => picked.has(t));
      if (hits.length === 0) return;
      const key = `${lesson.id}#${i}`;
      if (seen.has(key)) return;
      seen.add(key);
      const cand: Candidate = { key, exercise, home: hits.some((t) => homeItems.has(t)), tested };
      for (const t of hits) (byItem.get(t) ?? byItem.set(t, []).get(t)!).push(cand);
    });
  }
  // ADR 0019 §2: a review asks "recognition and production by stability". A strong item (stability of at least
  // `GENERATE_PRODUCTION_STABILITY_DAYS`, not re-taught here) is asked by recall: an authored recall exercise, else a
  // generated production one, and an authored recognition exercise only when neither exists. Before this, any authored
  // exercise came first, and a lesson's choices and matches grade a strong item `hard` (recognition only) every time, so
  // it was never graded `good` again and never counted as proven (ADR 0027 §2; Ben's A1 marker stuck at 137 of 184
  // words, 2026-11-29: about 9 in 10 of his review grades since 2026-11-13 were recognition only).
  const strong = (id: ItemId): boolean => {
    const s = generate?.stabilityOf?.(id);
    return s !== undefined && s >= GENERATE_PRODUCTION_STABILITY_DAYS && !reteach.has(id);
  };
  const isRecall = (c: Candidate): boolean => kindTraits(c.exercise.kind).evidence === 'recall';
  // Per item: shuffled, then (a strong item) recall exercises first, then home-lesson exercises, then the ones that test
  // fewer items that were not picked (stable sort keeps the shuffle inside each group). A match_pairs of five items
  // chosen for one of them grades the other four too, before they are due, so they keep coming back (report u12.l12,
  // 2026-11-10: "the same words again and again").
  const unpicked = (c: Candidate) => c.tested.filter((t) => !picked.has(t)).length;
  for (const [id, cs] of byItem) {
    const recallFirst = strong(id);
    byItem.set(
      id,
      shuffle(cs, rand).sort(
        (a, b) => (recallFirst ? Number(isRecall(b)) - Number(isRecall(a)) : 0) || Number(b.home) - Number(a.home) || unpicked(a) - unpicked(b),
      ),
    );
  }

  const chosen: Candidate[] = [];
  const chosenKeys = new Set<string>();
  const count = new Map<ItemId, number>();
  const take = (id: ItemId): boolean => {
    const next = (byItem.get(id) ?? []).find((c) => !chosenKeys.has(c.key));
    if (!next) return false;
    chosen.push(next);
    chosenKeys.add(next.key);
    for (const t of next.tested) if (picked.has(t)) count.set(t, (count.get(t) ?? 0) + 1);
    return true;
  };

  const round = (n: number) => {
    for (const id of items) {
      if (chosen.length >= REVIEW_MAX_EXERCISES) break;
      if ((count.get(id) ?? 0) < n) take(id);
    }
  };

  /** One generated exercise for `id` (ADR 0008 §3), or undefined when `generate` is off or none can be built. */
  const generated = (id: ItemId, recognitionOnly = false, production = false): Candidate | undefined => {
    if (!generate || blocked.has(id)) return undefined;
    const exercise = generateItemExercise({
      itemId: id,
      lexicon,
      learned: generate.learned,
      seed: seedStr,
      stability: generate.stabilityOf?.(id),
      lessonOrder: generate.lessonOrder ?? lessonOrder,
      enabledKinds,
      recognitionOnly,
      ...(production ? { production } : {}),
      ...(generate.skipSpeaking ? { skipSpeaking: true } : {}),
    });
    return exercise && { key: `generated#${id}`, exercise, home: true, tested: [id] };
  };

  // Contrast first (ADR 0018 §3): one per active pair among the picked items, in priority order.
  if (generate && input.contrasts) {
    const donePairs = new Set<string>();
    for (const id of items) {
      if (chosen.length >= REVIEW_MAX_EXERCISES) break;
      const partners = Object.hasOwn(input.contrasts, id) && !blocked.has(id) ? input.contrasts[id]! : [];
      for (const partner of partners) {
        const pair = id < partner ? `${id}|${partner}` : `${partner}|${id}`;
        if (donePairs.has(pair) || notIntroduced.has(partner)) continue;
        const exercise = generateContrastExercise({
          itemId: id,
          partnerId: partner,
          lexicon,
          learned: generate.learned,
          seed: seedStr,
          ...((generate.lessonOrder ?? lessonOrder) ? { lessonOrder: generate.lessonOrder ?? lessonOrder } : {}),
          ...(enabledKinds ? { enabledKinds } : {}),
        });
        if (!exercise) continue;
        donePairs.add(pair);
        const key = `contrast#${pair}`;
        chosen.push({ key, exercise, home: true, tested: [id] });
        chosenKeys.add(key);
        count.set(id, (count.get(id) ?? 0) + 1);
        break;
      }
    }
  }

  // Round 1: every item not yet covered gets one authored exercise. Then every item still without any gets a
  // generated one, before rounds 2+ top up to 2 per item, so a second authored exercise never crowds out the
  // only exercise an item would get. All rounds stop at the cap.
  // A strong item whose best authored exercise is only a recognition one gets its generated production exercise first.
  for (const id of items) {
    if (chosen.length >= REVIEW_MAX_EXERCISES) break;
    if ((count.get(id) ?? 0) > 0 || !strong(id)) continue;
    const best = (byItem.get(id) ?? []).find((c) => !chosenKeys.has(c.key));
    if (best && isRecall(best)) continue;
    const cand = generated(id);
    if (!cand || !isRecall(cand)) continue;
    chosen.push(cand);
    chosenKeys.add(cand.key);
    count.set(id, 1);
  }
  round(1);
  for (const id of items) {
    if (chosen.length >= REVIEW_MAX_EXERCISES) break;
    if ((count.get(id) ?? 0) > 0) continue;
    const cand = generated(id);
    if (!cand) continue;
    chosen.push(cand);
    count.set(id, 1);
  }
  for (let r = 2; r <= perItem; r++) round(r);

  let entries = shuffle(chosen, rand);

  // Leeches (ADR 0008 §2): start each with a recognition exercise and show its intro card right before it.
  const leechIds = leeches ? items.filter((id) => leeches.has(id) && lexicon[id]) : [];
  const covering = (list: readonly Candidate[], id: ItemId) => list.filter((c) => c.tested.includes(id)).length;
  const firstOf = (list: readonly Candidate[], id: ItemId) => list.findIndex((c) => c.tested.includes(id));
  for (const id of leechIds) {
    const i = firstOf(entries, id);
    if (i < 0 || EASY_KINDS.has(entries[i]!.exercise.kind)) continue;
    // An easy exercise on the same item later in the order only has to move up.
    const j = entries.findIndex((c, k) => k > i && c.tested.includes(id) && EASY_KINDS.has(c.exercise.kind));
    if (j > i) {
      entries = [...entries.slice(0, i), entries[j]!, ...entries.slice(i, j), ...entries.slice(j + 1)];
      continue;
    }
    const easy = generated(id, true);
    if (!easy) continue;
    const old = entries[i]!;
    const strands = old.tested.some((t) => t !== id && picked.has(t) && covering(entries, t) < 2);
    if (!strands) {
      // Swap: nothing else loses its only exercise.
      entries = [...entries.slice(0, i), easy, ...entries.slice(i + 1)];
      continue;
    }
    // Keep the old exercise (it is another item's only one) and put the easy one before it, then drop surplus
    // second exercises from the end until the cap holds again; if that is not possible, leave the order alone.
    const next = [...entries.slice(0, i), easy, ...entries.slice(i)];
    const guarded = () => new Set<Candidate>([easy, ...leechIds.map((l) => next[firstOf(next, l)]!)]);
    while (next.length > REVIEW_MAX_EXERCISES) {
      const keep = guarded();
      let drop = -1;
      for (let k = next.length - 1; k >= 0 && drop < 0; k--) {
        const c = next[k]!;
        if (!keep.has(c) && c.tested.every((t) => !picked.has(t) || covering(next, t) >= 2)) drop = k;
      }
      if (drop < 0) break;
      next.splice(drop, 1);
    }
    if (next.length <= REVIEW_MAX_EXERCISES) entries = next;
  }

  // A re-taught leech also gets a recall exercise after its easy start (bug hunt 2026-11-29). With recognition only, a leech
  // was graded `hard` with `recognitionOnly` every time, which hardly moves its card, so it never got out (Ben's مرحبا:
  // asked only by recognition since 2026-11-12). A recall answered right in the same session makes the item's grade `good`.
  // Its second exercise becomes a recall one (authored, else generated); with none yet, one is added while the cap allows.
  // Not in a warm-up (one exercise per item).
  if (perItem >= 2) {
    for (const id of leechIds) {
      const mine = entries.map((c, k) => ({ c, k })).filter(({ c }) => c.tested.includes(id));
      if (mine.length === 0 || mine.slice(1).some(({ c }) => isRecall(c))) continue;
      const authored = (byItem.get(id) ?? []).find((c) => !entries.includes(c) && isRecall(c) && c.tested.every((t) => !blocked.has(t)));
      const made = authored ?? generated(id, false, true);
      if (!made || !isRecall(made)) continue;
      const second = mine[1];
      if (second && second.c.tested.every((t) => t === id || !picked.has(t) || covering(entries, t) >= 2)) {
        entries = [...entries.slice(0, second.k), made, ...entries.slice(second.k + 1)];
      } else if (entries.length < REVIEW_MAX_EXERCISES) {
        const after = (second ?? mine[0]!).k + 1;
        entries = [...entries.slice(0, after), made, ...entries.slice(after)];
      }
    }
  }

  const introFor = new Map<number, ItemId[]>();
  if (!enabled || enabled.has('intro_card')) {
    for (const id of leechIds) {
      const i = firstOf(entries, id);
      if (i >= 0) (introFor.get(i) ?? introFor.set(i, []).get(i)!).push(id);
    }
  }
  const exercises: Exercise[] = [];
  entries.forEach((c, i) => {
    for (const id of introFor.get(i) ?? []) exercises.push({ kind: 'intro_card', item: id });
    exercises.push(c.exercise);
  });
  return { id: `review.${dayStr}`, type: 'frame', newItems: [], reviewItems: [...items], exercises };
}

/** True for the synthetic lessons built by `buildReviewLesson`. */
export function isReviewLessonId(id: string): boolean {
  return id.startsWith('review.');
}

export interface ExtraPracticeOptions {
  /** Importance tier of an item (ADR 0008 §2). */
  importanceOf: ImportanceOf;
  /** The time `R(now)` is measured at. */
  now: Date;
}

/**
 * "Extra practice" when nothing is due: the weakest learned items (lowest FSRS stability, then soonest due).
 * With `opts` (ADR 0008 §2) every learned item is ranked by `w x (1 - R(now))` instead, so the everyday words
 * that have faded most come first (ties: earlier due, then itemId); mastered items (ADR 0012 §5, `isMastered`)
 * come after every other item in that order, so a well-known word is offered only when nothing weaker is left.
 */
export function pickExtraPracticeItems(
  states: readonly ItemState[],
  limit: number = EXTRA_PRACTICE_ITEMS,
  opts?: ExtraPracticeOptions,
): ItemState[] {
  const cap = Math.min(limit, PRACTICE_MAX_ITEMS);
  if (opts) {
    const ranked = rankByPriority(states, opts.now, opts.importanceOf);
    const mastered = (s: ItemState) => isMastered(s.card, opts.now);
    return [...ranked.filter((s) => !mastered(s)), ...ranked.filter(mastered)].slice(0, cap);
  }
  return [...states]
    .sort(
      (a, b) =>
        a.card.stability - b.card.stability ||
        Date.parse(a.card.due) - Date.parse(b.card.due) ||
        compareText(a.itemId, b.itemId),
    )
    .slice(0, cap);
}
