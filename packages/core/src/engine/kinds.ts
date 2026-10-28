import type { Exercise } from '@app/content-schema';
import type { Skill } from '../challenge/skills';

type Kind = Exercise['kind'];

/**
 * What a correct answer says about an item (ADR 0019 §3). `recall`: the learner produced the Arabic (or its sound) without
 * seeing it; `recognition`: the learner picked or matched it among options; `repetition`: the answer was on screen
 * (`speak` shows and plays the Arabic, `type_translit` shows it), so a clean pass is no evidence at all. A wrong or `almost`
 * answer (a pass only after a recognizer miss, a typo) is evidence in every kind.
 */
export type Evidence = 'recall' | 'recognition' | 'repetition';

/**
 * Everything the engine, the practice builders and the player decide by exercise kind (audit ARC-02). One row per kind:
 * `Record<Kind, …>` makes the compiler ask for a row when a kind is added to the schema, and every kind set in core and
 * in the player is derived from this table, so a new kind or trait is one edit here.
 */
export interface KindTraits {
  /** An ungraded teaching card (intro, grammar tip, tip card): read, then "המשך". */
  card: boolean;
  /** ADR 0019 §3. Cards and dialogues/stories say `recall` here; dialogue lines and story checks go by their own task. */
  evidence: Evidence;
  /**
   * THE definition of a production exercise: the learner builds or types Arabic (`PRODUCTION_KINDS`). Used by the XP
   * bonus, the latency `easy` grade, the unit test's production pool and the test-out production share.
   */
  production: boolean;
  /** The challenge skill it trains (ADR 0008), or null for kinds that are no graded skill evidence. */
  skill: Skill | null;
  /** ADR 0008 §5: `production` can grade `easy` when fast; `choice` grades `hard` after `CHOICE_HARD_MS`. */
  latency: 'production' | 'choice' | null;
  /** Dropped by "I can't speak now" / microphone off (`speaking`) or by "I can't listen now" / sound off (`listening`). */
  needs: 'speaking' | 'listening' | null;
  /** The learner says the answer aloud (the spoken-answers count of the summary). */
  spoken: boolean;
  /** Usable in a review and a unit test (not a card, not too long, no answer on screen: ADR 0019 §3). */
  reviewable: boolean;
  /** A leech may start with it (ADR 0008 §2): picking or matching, never typing, building Arabic or speaking. */
  leechStart: boolean;
  /** ADR 0020: a gloss before the check is a hint for the whole exercise (`exercise`) or for the items it shows (`items`). */
  glossHint: 'exercise' | 'items' | null;
  /** A wrong answer puts the exercise back in the queue. */
  requeues: boolean;
  /** Player: the exercise's own UI completes the answer, so there is no "בדיקה" button. */
  autoSubmit: boolean;
  /** Player: the exercise paces itself and owns the button in the fixed bottom bar (`setFooter`). */
  ownsFooter: boolean;
  /** Player: offers "לא יודע" (docs/screens/lesson-player.md §3 E / E2). */
  dontKnow: boolean;
}

const CARD: KindTraits = {
  card: true,
  evidence: 'recall',
  production: false,
  skill: null,
  latency: null,
  needs: null,
  spoken: false,
  reviewable: false,
  leechStart: false,
  glossHint: null,
  requeues: true,
  autoSubmit: false,
  ownsFooter: false,
  dontKnow: false,
};

/** A graded exercise with no special trait; each row below says only what differs. */
const BASE: KindTraits = { ...CARD, card: false, reviewable: true };

export const KIND_TRAITS: Readonly<Record<Kind, Readonly<KindTraits>>> = {
  intro_card: CARD,
  grammar_tip: CARD,
  tip_card: CARD,
  listen_select: { ...BASE, evidence: 'recognition', skill: 'listening', latency: 'choice', needs: 'listening', leechStart: true, glossHint: 'exercise' },
  read_select: { ...BASE, evidence: 'recognition', skill: 'recognition', latency: 'choice', leechStart: true, glossHint: 'exercise' },
  translate_select: { ...BASE, evidence: 'recognition', skill: 'recognition', latency: 'choice', leechStart: true, glossHint: 'exercise' },
  what_would_you_say: { ...BASE, evidence: 'recognition', skill: 'recognition', latency: 'choice', leechStart: true, glossHint: 'exercise' },
  fill_gap: { ...BASE, evidence: 'recognition', skill: 'recognition', latency: 'choice', leechStart: true, glossHint: 'items' },
  match_pairs: { ...BASE, evidence: 'recognition', skill: 'recognition', leechStart: true, requeues: false, autoSubmit: true },
  tile_build_he: { ...BASE, evidence: 'recognition', skill: 'recognition', leechStart: true, glossHint: 'exercise' },
  tile_build: { ...BASE, production: true, skill: 'production', latency: 'production', glossHint: 'items' },
  type_ar: { ...BASE, production: true, skill: 'production', latency: 'production', glossHint: 'items', dontKnow: true },
  type_translit: { ...BASE, evidence: 'repetition', production: true, skill: 'production', latency: 'production', reviewable: false, dontKnow: true },
  // Dictation: the learner types Arabic (production), but the skill the challenge tracks is the ear (challenge/skills.ts).
  listen_type: { ...BASE, production: true, skill: 'listening', latency: 'production', needs: 'listening', dontKnow: true },
  speak: { ...BASE, evidence: 'repetition', skill: 'speaking', needs: 'speaking', spoken: true, reviewable: false, autoSubmit: true },
  // ADR 0017: said from the Hebrew meaning, the exercise closest to the course's goal. Played as `type_ar` with speaking
  // off, so it is not dropped; no latency grade (a recognizer's timing is no measure).
  say_he_to_ar: { ...BASE, production: true, skill: 'speaking', spoken: true, glossHint: 'items', autoSubmit: true },
  speak_respond: { ...BASE, skill: 'speaking', needs: 'speaking', spoken: true, autoSubmit: true },
  // A dialogue with a `say` line stays when speaking is off (ADR 0021 §2): `removedByPrefs` decides per dialogue.
  dialogue: { ...BASE, reviewable: false, glossHint: 'items', requeues: false, autoSubmit: true, ownsFooter: true },
  story: { ...BASE, reviewable: false, requeues: false, autoSubmit: true, ownsFooter: true },
};

/** The traits of `kind`. */
export function kindTraits(kind: Kind): Readonly<KindTraits> {
  return KIND_TRAITS[kind];
}

/** The kinds whose `trait` passes `test`, as a set (in schema order). */
export function kindsWhere<K extends keyof KindTraits>(trait: K, test: (value: KindTraits[K]) => boolean = Boolean): ReadonlySet<Kind> {
  return new Set((Object.keys(KIND_TRAITS) as Kind[]).filter((k) => test(KIND_TRAITS[k][trait])));
}
