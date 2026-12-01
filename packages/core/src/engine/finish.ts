import type { Exercise, ItemId, Lesson } from '@app/content-schema';
import { SELF_GRADED_WEIGHT } from '../challenge/controller';
import { type LatencySample } from '../challenge/latency';
import type { SkillOutcome } from '../challenge/outcomes';
import { isProductionKind, skillOf, type Skill } from '../challenge/skills';
import { checkpointXp, lessonXpV2 } from '../progress';
import type { Grade } from '../srs';
import { isCheckpointLessonId } from './checkpoint';
import { checkpointResult, type CheckpointResult } from './gate';
import { kindsWhere } from './kinds';
import type { Mistake } from './mistakes';
import type { SessionState } from './session';

/** One item's grade from a session, with the learning signals of its first tries (ADR 0018 §2-§3). */
export interface ItemGrade {
  itemId: ItemId;
  grade: Grade;
  mistake?: Mistake;
  contrast?: ItemId;
  /**
   * ADR 0019 §3 as amended by decision D10: the `hard` comes only from recognition (no recall in the session). Whoever applies
   * the grade turns it into `good` for a card that does not exist or was never reviewed (`settleRecognitionGrade`) and
   * otherwise passes it to `review`, which moves the card only when it is due and never changes its difficulty.
   * On an `again` (bug hunt 2026-11-29): the item was wrong only in recognition exercises (a choice, a match), never in a recall
   * one. `review` takes such a miss on a well-known card as a likely mis-tap: no lapse, no difficulty change, due by tomorrow.
   */
  recognitionOnly?: true;
  /** ADR 0027 §2a: the grade is `good` or `easy` and the item was said aloud from memory, heard by the recognizer (`ItemOutcome.spoken`). */
  spoken?: true;
}

export interface SessionSummary {
  /** First-try correct / graded exercises, 0..1; `almost` counts as correct. 1 if nothing was graded. */
  accuracy: number;
  /** XP v2 without the replay rule (see `finishSession`); the app pays `sessionXp`, not this. */
  xp: number;
  /** ADR 0020 §5: some exercise was answered with a hint (the lesson's +5 for 100% is not paid). */
  hinted?: true;
  newItemsLearned: ItemId[];
  /**
   * One FSRS grade per item the lesson graded (a whole-text match, or an item inside a sentence) or introduced
   * (`lesson.newItems`): wrong at least once -> again, else almost or slow (latency) at least once -> hard,
   * else easy (a fast first-try correct production answer) when flagged, else good.
   * A new item with no in-lesson evidence is good: its intro card was its first exposure.
   * ADR 0019 §3: an item answered right only by recognition kinds (never by a recall kind) is hard with `recognitionOnly`,
   * unless it is new in this lesson; a clean pass of a repetition kind (`speak`, `type_translit`) credits nothing (`EVIDENCE_OF_KIND`).
   * Decision D10 (audit SRS-01): an item whose only evidence is weak (in a missed sentence the diff did not blame it for), a
   * hint (`hinted`) or a clean pass of a re-queued exercise gets no grade at all, so it is not in this list unless it is new
   * in this lesson.
   * `mistake` (ADR 0018 §2) is on an `again` grade whose wrong first try could be classified; `contrast` (ADR 0018 §3)
   * on any other grade when a first-try correct choice held the item's confusion partner.
   */
  itemGrades: ItemGrade[];
  graded: number;
  firstTryCorrect: number;
  /** The longest run of consecutive `correct` answers in the session (retries included); see `SessionState.correctRun`. */
  longestCorrectRun: number;
  /**
   * One entry per graded first try (a dialogue: one per user line, a story: one per check), for `applySkillOutcomes`. The skill is the
   * AUTHORED kind's, so a transformed exercise still counts for the skill it was written for. Present only when the
   * session was created with `createSession` opts or timing (the app always passes them).
   */
  skillOutcomes?: SkillOutcome[];
  /**
   * The first try of every graded answer in slot order (a story: one per check), the dots of the accuracy sheet; as many
   * as `graded` and counted the same way (`almost` is right). A hinted answer shows as `hinted`. Same presence rule.
   */
  firstTries?: FirstTryDot[];
  /** One entry per first-try answer that had timing (never a dialogue), kind = what the learner saw. Same presence rule. */
  latencies?: LatencySample[];
  /** Graded slots answered right on the first try whose shown kind is tile_build / type_ar / type_translit / listen_type. Same presence rule. */
  productionFirstTryCorrect?: number;
  /**
   * Speaking answers the learner gave aloud (ADR 0016 §2, "what you said aloud"): first tries whose SHOWN kind is speak,
   * speak_respond or say_he_to_ar, plus the user `speak` and `say` lines of dialogues; skipped ones (mic off) do not count, "I said it
   * right" does. A say_he_to_ar played as type_ar (speaking off) is typed, so it does not count, nor does a typed `say` line. Same presence rule.
   */
  spokenAnswers?: number;
  /** Checkpoint lessons only (ADR 0008 §5): the first-try score, whether it passes, and the items of the missed lines. */
  checkpoint?: CheckpointResult;
  /**
   * Only when the session had warm-up slots (`createSession` opts `warmup`; empty when none of them credited anything):
   * the items whose grades in `itemGrades` came ONLY from warm-up slots (no lesson slot touched them and the lesson does
   * not introduce them). The app grades these with `existingOnly`, so a warm-up never creates a card.
   */
  warmupItems?: ItemId[];
}

export type FirstTryDot = 'correct' | 'almost' | 'hinted' | 'wrong';

function firstTriesOf(state: SessionState): FirstTryDot[] {
  const out: FirstTryDot[] = [];
  for (const slot of answeredSlots(state)) {
    const info = state.firstTryInfo[slot];
    if (info?.checks) {
      for (const c of info.checks) out.push(c.verdict === 'wrong' ? 'wrong' : c.verdict === 'almost' ? 'almost' : 'correct');
      continue;
    }
    const v = state.firstTry[slot];
    if (v === undefined) continue;
    out.push(v === 'wrong' ? 'wrong' : info?.hinted ? 'hinted' : v === 'almost' ? 'almost' : 'correct');
  }
  return out;
}

/** Slots that have a first-try verdict (or, for a story, first-try checks), in slot order. */
function answeredSlots(state: SessionState): number[] {
  const stories = Object.keys(state.firstTryInfo).filter((slot) => state.firstTryInfo[Number(slot)]?.checks !== undefined);
  return [...new Set([...Object.keys(state.firstTry), ...stories])].map(Number).sort((a, b) => a - b);
}

/** Skill of each kind of story check: the nearest existing kind (read_select / translate_select -> recognition, tile_build -> production). */
const STORY_CHECK_SKILL = { meaning: 'recognition', reply: 'recognition', build: 'production' } as const satisfies Record<string, Skill>;

// A `say` line (ADR 0021 §3) trains speaking; typed with speaking off it is production, as a `say_he_to_ar` played as `type_ar`.
const LINE_SKILL = { speak: 'speaking', select: 'recognition', tile_build: 'production', say: 'speaking' } as const satisfies Record<string, Skill>;

function skillOutcomesOf(state: SessionState): SkillOutcome[] {
  const out: SkillOutcome[] = [];
  for (const slot of answeredSlots(state)) {
    const slotEx = state.exercises[slot];
    const info = state.firstTryInfo[slot];
    if (!slotEx || !info) continue;
    if (info.checks) {
      for (const check of info.checks) out.push({ skill: STORY_CHECK_SKILL[check.check], firstTryCorrect: check.verdict !== 'wrong', weight: 1 });
      continue;
    }
    if (info.lines) {
      for (const line of info.lines) {
        if (line.skipped) continue; // a skipped line says nothing about the learner's speaking
        out.push({
          skill: line.typed ? 'production' : LINE_SKILL[line.userTask],
          firstTryCorrect: line.verdict !== 'wrong' && !line.retried,
          weight: line.self ? SELF_GRADED_WEIGHT : 1,
          // ADR 0021 §3: a `say` line is production, like the `say_he_to_ar` it is graded as.
          ...(line.userTask === 'say' ? { production: true } : {}),
        });
      }
      continue;
    }
    const authoredKind = slotEx.originalKind ?? slotEx.exercise.kind;
    const skill = skillOf(authoredKind);
    if (skill === undefined) continue;
    out.push({
      skill,
      // A hinted answer (ADR 0020 §3) is no first-try success, like a retried one.
      firstTryCorrect: state.firstTry[slot] !== 'wrong' && !info.hinted,
      weight: info.self ? SELF_GRADED_WEIGHT : 1,
      ...(isProductionKind(authoredKind) ? { production: true } : {}),
    });
  }
  return out;
}

const SPOKEN_KINDS: ReadonlySet<Exercise['kind']> = kindsWhere('spoken');

function spokenAnswersOf(state: SessionState): number {
  let n = 0;
  for (const slot of answeredSlots(state)) {
    const info = state.firstTryInfo[slot];
    if (!info) continue;
    if (info.lines) n += info.lines.filter((l) => (l.userTask === 'speak' || l.userTask === 'say') && !l.skipped && !l.typed).length;
    else if (SPOKEN_KINDS.has(info.kind)) n += 1;
  }
  return n;
}

function latenciesOf(state: SessionState): LatencySample[] {
  const out: LatencySample[] = [];
  for (const slot of answeredSlots(state)) {
    const info = state.firstTryInfo[slot];
    if (!info || info.ms === undefined || info.kind === 'dialogue' || info.kind === 'story' || info.kind === 'say_he_to_ar' || info.retried || info.hinted) continue;
    out.push({ kind: info.kind, ms: info.ms, firstTryCorrect: state.firstTry[slot] !== 'wrong' });
  }
  return out;
}

/** ADR 0020 §5: a hint was taken in some exercise of the session (no perfect bonus). */
function anyHinted(state: SessionState): boolean {
  return Object.values(state.firstTryInfo).some((info) => info?.hinted === true);
}

function productionFirstTryCorrectOf(state: SessionState): number {
  return answeredSlots(state).filter((slot) => {
    const info = state.firstTryInfo[slot];
    return info !== undefined && isProductionKind(info.kind) && state.firstTry[slot] !== 'wrong' && !info.hinted;
  }).length;
}

/** Items a warm-up slot graded that no lesson slot did and the lesson does not introduce. */
function warmupOnlyItems(sources: NonNullable<SessionState['itemSources']>, lesson: Lesson): ItemId[] {
  const lessonOwn = new Set([...sources.lesson, ...lesson.newItems]);
  return sources.warmup.filter((id) => !lessonOwn.has(id));
}

export function finishSession(state: SessionState, lesson: Lesson): SessionSummary {
  const graded = state.totalGraded;
  // A story counts one first-try answer per check it asked (`totalGraded` holds the same number).
  const storyRight = Object.values(state.firstTryInfo).reduce((n, info) => n + (info.checks?.filter((c) => c.verdict !== 'wrong').length ?? 0), 0);
  const firstTryCorrect = Object.values(state.firstTry).filter((v) => v !== 'wrong').length + storyRight;
  const accuracy = graded === 0 ? 1 : firstTryCorrect / graded;
  // ADR 0019 §3: an item only recognised (never recalled) in the session is `hard`, except a new item of this lesson,
  // whose first exposure is its intro card (ADR 0008 §1).
  const newHere = new Set(lesson.newItems);
  const itemGrades = Object.entries(state.itemOutcomes).flatMap(([itemId, o]): ItemGrade[] => {
    // Decision D10: an innocent constituent of a missed sentence, an item a hint gave away or one only passed on a retry is
    // no evidence either way (no grade); a new item of this lesson still gets its first card.
    const grade: Grade | undefined = o.wrong
      ? 'again'
      : o.almost || o.slow
        ? 'hard'
        : o.easy
          ? 'easy'
          : o.recall || newHere.has(itemId)
            ? 'good'
            : o.recognized
              ? 'hard'
              : undefined;
    if (grade === undefined) return [];
    const recognitionOnly = (grade === 'hard' && !o.almost && !o.slow) || (grade === 'again' && !o.wrongRecall);
    return [{
      itemId,
      grade,
      ...(recognitionOnly ? { recognitionOnly: true as const } : {}),
      ...(grade === 'again' && o.mistake ? { mistake: o.mistake } : {}),
      ...(grade !== 'again' && o.contrast ? { contrast: o.contrast } : {}),
      ...((grade === 'good' || grade === 'easy') && o.spoken ? { spoken: true as const } : {}),
    }];
  });
  const hasGrade = new Set(itemGrades.map((g) => g.itemId));
  for (const itemId of lesson.newItems) {
    if (hasGrade.has(itemId)) continue;
    hasGrade.add(itemId);
    itemGrades.push({ itemId, grade: 'good' });
  }
  const productionFirstTryCorrect = state.tracking ? productionFirstTryCorrectOf(state) : undefined;
  const hinted = anyHinted(state);
  const checkpoint = isCheckpointLessonId(lesson.id) ? checkpointResult(state) : undefined;
  return {
    accuracy,
    // XP v2 (ADR 0008 §5), without the replay rule (that needs the event log, so the app decides it). The app pays the
    // number `sessionXp` computes; this one is what the complete screen shows if persisting the result failed.
    xp: checkpoint ? checkpointXp(checkpoint.passed, checkpoint.assessed) : lessonXpV2({ accuracy, ...(productionFirstTryCorrect !== undefined ? { productionFirstTryCorrect } : {}), hinted }),
    newItemsLearned: [...lesson.newItems],
    itemGrades,
    graded,
    firstTryCorrect,
    longestCorrectRun: state.longestCorrectRun,
    ...(hinted ? { hinted: true as const } : {}),
    ...(state.tracking
      ? {
          skillOutcomes: skillOutcomesOf(state),
          firstTries: firstTriesOf(state),
          latencies: latenciesOf(state),
          productionFirstTryCorrect: productionFirstTryCorrect!,
          spokenAnswers: spokenAnswersOf(state),
        }
      : {}),
    ...(checkpoint ? { checkpoint } : {}),
    ...(state.itemSources ? { warmupItems: warmupOnlyItems(state.itemSources, lesson) } : {}),
  };
}
