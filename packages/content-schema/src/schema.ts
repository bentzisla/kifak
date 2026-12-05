import { z } from "zod";

/** Mirrors docs/05-content-schema.md §2. Objects are strict so typos in content fail loudly. */

export const ItemId = z.string().min(1);
export type ItemId = z.infer<typeof ItemId>;

export const Gender = z.enum(["m", "f"]);
export type Gender = z.infer<typeof Gender>;

const ArTextBase = z.strictObject({
  ar: z.string().min(1),
  arVocalized: z.string().optional(),
  heTranslit: z.string().min(1),
  latTranslit: z.string().optional(),
  translitOverride: z.boolean().optional(),
});

/** What a run of whole words of one sentence means in that sentence (ADR 0020 §4); `he` may use {m|f} markup. */
export const GlossSpan = z.strictObject({ ar: z.string().min(1), he: z.string().min(1) });
export type GlossSpan = z.infer<typeof GlossSpan>;

export const ArText = ArTextBase.extend({
  byGender: z.strictObject({ m: ArTextBase.optional(), f: ArTextBase.optional() }).optional(),
  // Tap-to-gloss in context: spans whose lexicon meaning is wrong or missing in this sentence (ADR 0020 §4).
  glosses: z.array(GlossSpan).optional(),
  // Who says this text outside a dialogue or story (ADR 0015 §1b): a character id, or "m" / "f" for an unnamed man or
  // woman; its clip is in that voice (core `textVoice`). Omitted: the learner-gender rule. Ignored by older apps.
  speaker: z.string().min(1).optional(),
  // ADR 0031 §4: this text ships without a clip. Only a `tile_build` answer or a `say_he_to_ar` target (the answer of a new
  // combination) may carry it (the validator); the clip walk skips it, and the player shows no speaker for it. Older apps
  // ignore it: the answer is then silent, as any text with no clip.
  audio: z.literal("none").optional(),
});
export type ArText = z.infer<typeof ArText>;

/**
 * A tip card example: an ArText plus what it means in Hebrew, shown under it ({m|f} learner-gender markup allowed). A card
 * that explains a form shows every form it names, each with its meaning (Ben, 2026-11-05). Older apps ignore `meaningHe`.
 */
export const TipExample = ArText.extend({ meaningHe: z.string().min(1).optional() });
export type TipExample = z.infer<typeof TipExample>;

export const AudioRef = z.strictObject({
  voiceId: z.string(),
  file: z.string(),
  speed: z.enum(["normal", "slow"]),
  durationMs: z.number().optional(),
});
export type AudioRef = z.infer<typeof AudioRef>;

export const LexiconItem = z.strictObject({
  id: ItemId,
  kind: z.enum(["word", "chunk", "frame", "grammar"]),
  text: ArText,
  he: z.array(z.string()).min(1),
  // Grammar items whose Arabic lists several examples ("a · b · c"): the Hebrew meaning of each, same order and count ({m|f} gender markup allowed).
  heExamples: z.array(z.string()).optional(),
  pos: z.enum(["noun", "verb", "adj", "adv", "prep", "pron", "particle", "phrase"]).optional(),
  root: z.string().optional(),
  frequencyRank: z.number().optional(),
  importance: z.number().int().min(1).max(5).optional(), // 1 = everyday core ... 5 = rare; missing counts as 3 (ADR 0008 §2)
  acceptedVariants: z.array(z.string()).optional(),
  msaContrast: z.strictObject({ ar: z.string(), note: z.string() }).optional(),
  hearAlso: z.array(z.strictObject({ ar: z.string(), heTranslit: z.string(), region: z.string() })).optional(),
  audio: z.array(AudioRef),
  introducedIn: z.string(),
  tags: z.array(z.string()).optional(),
  reviewStatus: z.enum(["draft", "model_reviewed", "native_approved"]),
  reviewedBy: z.string().optional(),
});
export type LexiconItem = z.infer<typeof LexiconItem>;

export const DialogueLine = z.strictObject({
  speaker: z.string(), // character id or "user"
  text: ArText,
  // "say" (ADR 0021): the learner sees only `hintHe` and says the line from memory (graded like `say_he_to_ar`).
  userTask: z.enum(["speak", "select", "tile_build", "say"]).optional(),
  // Hebrew instruction shown on the learner's pending turn: what to say, in meaning (supports {m|f}, {ar:}, {b:}).
  // For "say": required, the line's meaning in direct speech ("מאיפה אתה?").
  hintHe: z.string().optional(),
  // "say": other correct ways to say the line, scored like `text`, never shown first (ADR 0021 §1). "speak": other ways to
  // say what `hintHe` asks, also accepted by the recognizer. "tile_build": other orders of the same tiles that are also
  // right (older apps ignore it and accept only `text`).
  alsoAccept: z.array(ArText).optional(),
  options: z.array(ArText).optional(),
  answer: z.number().int().optional(),
  distractors: z.array(z.string()).optional(),
  // An unscripted checkpoint turn (I44, schema 8): a learner `speak` line with a `hintHe` that asks an open question. The
  // learner answers in their own words; `text` is only a model answer, and any answer of a few course words passes
  // (core `openTurnPasses`). Only in a unit's checkpoint.
  open: z.literal(true).optional(),
});
export type DialogueLine = z.infer<typeof DialogueLine>;

// A check inside a story (ADR 0014 §1). `meaning` is asked after its line is shown; `reply` before it (the line's own
// text is the right option, `distractors` are the wrong ones); `build` plays the line with its text hidden.
export const StoryCheck = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("meaning"),
    promptHe: z.string().optional(),
    optionsHe: z.array(z.string()),
    answer: z.number().int().nonnegative(),
  }),
  z.strictObject({ kind: z.literal("reply"), distractors: z.array(ArText) }),
  z.strictObject({ kind: z.literal("build"), distractors: z.array(z.string()).optional() }),
]);
export type StoryCheck = z.infer<typeof StoryCheck>;

export const StoryLine = z.strictObject({
  speaker: z.string(), // a character id, or "narrator"
  text: ArText, // the whole line; no byGender (nobody addresses the learner)
  // 1-3 Hebrew phrase translations; the `ar` values joined by one space equal `text.ar`.
  phrases: z.array(z.strictObject({ ar: z.string(), he: z.string() })),
  check: StoryCheck.optional(),
});
export type StoryLine = z.infer<typeof StoryLine>;

export const SpeakingChallenge = z.strictObject({
  promptHe: z.string(),
  turns: z.array(DialogueLine),
  rubricHe: z.array(z.string()),
});
export type SpeakingChallenge = z.infer<typeof SpeakingChallenge>;

export const Unit = z.strictObject({
  id: z.string(),
  section: z.number().int(),
  titleHe: z.string(),
  goalHe: z.string(),
  // Concrete things the learner can say/do after the unit, shown before it starts (ADR 0004).
  canDoHe: z.array(z.string()).optional(),
  frames: z.array(ItemId),
  newItems: z.array(ItemId),
  grammarTip: z.strictObject({ titleHe: z.string(), bodyHe: z.string(), examples: z.array(ArText) }).optional(),
  cultureCards: z.array(z.strictObject({ titleHe: z.string(), bodyHe: z.string() })).optional(),
  lessons: z.array(z.string()),
  // ADR 0035 §3, ADR 0036 §4: extension lessons, off the path (`lessons` is the path). Their files sit next to the unit's
  // lessons; ids follow on from the path lessons' (u21.l9, u21.l10…). Older apps never read them (bundle: `extrasData`).
  extras: z.array(z.string()).optional(),
  checkpoint: SpeakingChallenge.optional(),
  // ADR 0015 §1a: each character (and a story's narrator) speaks with its own voice; clip keys `char:<id>|…` (schema 5).
  characterVoices: z.boolean().optional(),
  // ADR 0025 §6: a reading unit (r01–r06). The player hides the transliteration and the gloss of an exercise's Arabic
  // prompt until it is answered, and a transliteration answer with a wrong letter is wrong, not "almost" (schema 7).
  readingDrill: z.boolean().optional(),
  // ADR 0025 §4, §8: the letters this reading unit teaches. A reading lesson may only use letters its unit or an
  // earlier reading unit declares (validator); the reading test sends a learner to the unit that teaches a weak letter.
  newLetters: z.array(z.string()).optional(),
});
export type Unit = z.infer<typeof Unit>;

const idx = z.number().int().nonnegative();
// explainHe: optional "why" note shown in the feedback sheet after answering (ADR 0004).
const ex = <K extends string, S extends z.ZodRawShape>(kind: K, shape: S) =>
  z.strictObject({ kind: z.literal(kind), explainHe: z.string().optional(), ...shape });

const ItemOrText = z.union([ItemId, ArText]);

// ADR 0018 §4: what a card explains. It opens the learner's next lesson when a listed item becomes a leech or is in an
// active confusion pair, or after 3 mistakes of a listed type in the section.
export const RemedyFor = z.strictObject({
  items: z.array(ItemId).optional(),
  mistakes: z.array(z.enum(["gender", "msa", "order"])).optional(),
});
export type RemedyFor = z.infer<typeof RemedyFor>;

export const Exercise = z.discriminatedUnion("kind", [
  ex("intro_card", { item: ItemId }),
  ex("grammar_tip", { remedyFor: RemedyFor.optional() }),
  // Short, skippable intuition card (ADR 0004). Ungraded, like grammar_tip.
  ex("tip_card", { titleHe: z.string(), bodyHe: z.string(), examples: z.array(TipExample).optional(), remedyFor: RemedyFor.optional() }),
  ex("listen_select", { prompt: ItemOrText, options: z.array(z.string()), answer: idx }),
  ex("read_select", { prompt: ArText, options: z.array(z.string()), answer: idx }),
  ex("translate_select", { promptHe: z.string(), options: z.array(ArText), answer: idx }),
  ex("tile_build", { promptHe: z.string(), answer: ArText, alsoAccept: z.array(ArText).optional(), distractors: z.array(z.string()) }),
  ex("tile_build_he", { prompt: ArText, answerHe: z.string(), distractorsHe: z.array(z.string()) }),
  ex("type_ar", {
    promptHe: z.string(),
    answers: z.array(z.string()).min(1),
    answersByGender: z.strictObject({ m: z.array(z.string()).optional(), f: z.array(z.string()).optional() }).optional(),
    answersTranslit: z.array(z.string()).optional(),
  }),
  ex("type_translit", { prompt: ArText, answers: z.array(z.string()).min(1) }),
  ex("listen_type", {
    audio: ItemOrText,
    answers: z.array(z.string()).min(1),
    answersTranslit: z.array(z.string()).optional(),
    // What the audio means, shown after the check (required for a text audio by the validator; an item id has its own).
    // Older apps ignore it.
    meaningHe: z.string().optional(),
  }),
  ex("match_pairs", { pairs: z.array(z.strictObject({ ar: ArText, he: z.string() })).min(2) }),
  // meaningHe: what the full sentence means, so only one option fits.
  ex("fill_gap", { sentence: ArText, gapIndex: idx, options: z.array(z.string()), answer: idx, meaningHe: z.string().optional() }),
  ex("speak", { target: ArText, promptHe: z.string().optional() }),
  // ADR 0017: the learner sees only the Hebrew meaning and says the Arabic from memory.
  ex("say_he_to_ar", { promptHe: z.string(), target: ArText, alsoAccept: z.array(ArText).optional() }),
  ex("speak_respond", { questionAudio: ArText, expected: z.array(ArText).min(1), promptHe: z.string() }),
  ex("what_would_you_say", { situationHe: z.string(), options: z.array(ArText), answer: idx }),
  ex("dialogue", { lines: z.array(DialogueLine) }),
  // `listen` (ADR 0032, Section 5 on): the story is heard without its text first, then its checks are asked.
  ex("story", { titleHe: z.string(), sceneHe: z.string(), lines: z.array(StoryLine), listen: z.literal(true).optional() }),
]);
export type Exercise = z.infer<typeof Exercise>;
export type ExerciseKind = Exercise["kind"];

export const Lesson = z.strictObject({
  id: z.string(),
  type: z.enum(["intro", "frame", "listening", "grammar", "real_life", "story"]),
  /** Short Hebrew name shown on Learn ("בבית הקפה"); older apps ignore it. */
  titleHe: z.string().optional(),
  newItems: z.array(ItemId),
  reviewItems: z.array(ItemId),
  exercises: z.array(Exercise),
});
export type Lesson = z.infer<typeof Lesson>;

const exerciseKinds = Exercise.options.map((o) => o.shape.kind.value) as [ExerciseKind, ...ExerciseKind[]];
export const ExerciseKindSchema = z.enum(exerciseKinds);

/*
 * Deep lesson (ADR 0026): a chapter teaches one path lesson's material like a private tutor, in about 5-15 minutes:
 * a scene, a guess before the explanation, intuition cards, the lesson's practice, and a short check that decides
 * whether the chapter completes its path lesson. `content/units/<unit>/deep.yaml`; older apps ignore it.
 */
const DeepExamples = { examples: z.array(ArText).optional(), items: z.array(ItemId).optional() };
export const DeepMove = z.enum(["why", "anchor", "contrast", "story", "trap", "culture"]);
export type DeepMove = z.infer<typeof DeepMove>;
export const DeepBeat = z.discriminatedUnion("kind", [
  // Where the chapter happens: a short situation in Hebrew, with the Arabic it will be about.
  z.strictObject({ kind: z.literal("scene"), titleHe: z.string().optional(), bodyHe: z.string(), ...DeepExamples }),
  // A guess before the explanation (never graded): the learner picks, then `revealHe` explains.
  z.strictObject({
    kind: z.literal("predict"),
    promptHe: z.string(),
    optionsHe: z.array(z.string()).min(2).max(4),
    answer: idx,
    revealHe: z.string(),
  }),
  // The tutor's explanation. `simplerHe` is shown on "לא הבנתי"; `for` limits it to a struggling or a strong learner;
  // `source` says where a story or fact comes from (a story with no source is not told as fact).
  z.strictObject({
    kind: z.literal("insight"),
    move: DeepMove,
    titleHe: z.string(),
    bodyHe: z.string(),
    simplerHe: z.string().optional(),
    for: z.enum(["struggling", "challenge"]).optional(),
    source: z.string().optional(),
    ...DeepExamples,
  }),
  z.strictObject({ kind: z.literal("exercise"), exercise: Exercise }),
]);
export type DeepBeat = z.infer<typeof DeepBeat>;

export const DeepChapter = z.strictObject({
  id: z.string(), // "u03.d1"
  covers: z.string(), // the path lesson it completes when passed ("u03.l1")
  titleHe: z.string(),
  minutes: z.number().int().min(3).max(30),
  steps: z.array(DeepBeat).min(1),
  // Graded first try without a hint; passing (ADR 0026 §4) completes `covers`.
  check: z.array(Exercise).min(3),
  // A task for real life, shown at the end ("next time you order, ...").
  missionHe: z.string().optional(),
  // Its beats wait for Ben's review (ADR 0026 §8): the app does not offer it; only e2e builds do.
  draft: z.boolean().optional(),
});
export type DeepChapter = z.infer<typeof DeepChapter>;

export const Course = z.strictObject({
  id: z.string(),
  titleHe: z.string(),
  title: z.string().optional(),
  uiLocale: z.string(),
  targetLocale: z.string(),
  version: z.string(),
  enabledExerciseKinds: z.array(ExerciseKindSchema),
  sections: z.array(
    z.strictObject({
      id: z.number().int(),
      titleHe: z.string(),
      cefr: z.string().optional(),
      units: z.array(z.strictObject({ id: z.string(), titleHe: z.string(), dir: z.string().optional() })),
      checkpoint: z.strictObject({ id: z.string(), titleHe: z.string() }).optional(),
    }),
  ),
});
export type Course = z.infer<typeof Course>;

export const Character = z.strictObject({
  id: z.string(),
  nameAr: z.string(),
  nameHe: z.string(),
  gender: z.enum(["m", "f", "user"]), // "user" = the learner's avatar, gender chosen by the user
  voiceId: z.string().nullable(),
  descriptionHe: z.string().optional(),
  avatar: z.string().optional(),
});
export type Character = z.infer<typeof Character>;

/**
 * A speaking goal (ADR 0036 §2, ADR 0035 §4): something a speaker at the level does in a conversation, drawn on the path
 * after its last unit. `content/reference/speaking-goals.yaml`; the validator checks the rules (ranges, order, taught
 * sentences).
 */
export const SpeakingGoal = z.strictObject({
  /** `a2.yesterday`: the level in lower case, a dot, then [a-z0-9.-]. */
  id: z.string().regex(/^(a1|a2|b1|b2)\.[a-z0-9][a-z0-9.-]*$/),
  level: z.enum(["A1", "A2", "B1", "B2"]),
  /** The task, in the infinitive (no gender): "לספר מה עשית אתמול, ומה לא". */
  he: z.string().min(1),
  /** The units that teach it, in path order; the goal is reached when every path step of them is done. */
  units: z.array(z.string()).min(1),
  /** One of `units` whose checkpoint asks for the task. */
  checkpoint: z.string().optional(),
  /** One or two lexicon items that do the task, taught by a path lesson at or before the last unit. */
  say: z.array(ItemId).min(1).max(2),
});
export type SpeakingGoal = z.infer<typeof SpeakingGoal>;
