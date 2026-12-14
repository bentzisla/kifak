import type { ArText, Exercise, Gender, ItemId, LexiconItem } from '@app/content-schema';
import {
  blameTypedWords,
  dialectRulesUsed,
  matchHeTiles,
  matchTiles,
  matchTyped,
  nearestCandidate,
  nearestDiff,
  wordDiff,
  normalizeArabic,
  normalizeArabicShadda,
  shaddaDistance,
  knownWordTokens,
  normalizeTranslit,
  otherGenderArabic,
  scoreSpeech,
  slashAlternatives,
  subjectDrop,
  type AddressNumber,
  type DialectRule,
  type DiffSegment,
  type InputMode,
  type WordDiff,
  type Verdict,
  withOptionalWords,
  withOptionalYom,
  openTurnPasses,
} from '../answer-match';
import { isCheckpointLessonId, CHECKPOINT_LESSON_PREFIX } from './checkpoint';
import { answerTextOf } from './answer-text';
import { unitIdOfUnitTest } from './unittest';
import { sayHeToArAsTypeAr, sayLineExercise } from './say-he-to-ar';
import { storyReplyOptions } from './story';
import { kindTraits } from './kinds';

/**
 * Pure answer checking, one rule set per exercise kind (docs/screens/lesson-player.md §3,
 * docs/05-content-schema.md "Answer-matching rules", ADR 0003).
 */

export type { Verdict, InputMode };

/**
 * Options for resolving which lexicon items an Arabic text "tests". Absent = every match counts.
 */
export interface TestedItemsOptions {
  /**
   * True when the item's `introducedIn` is the lesson being played or an earlier one (build it with
   * `introducedByLesson`). Different items can share one Arabic form (a word and a later frame
   * `<word> ___`, or two chunks that differ only by a shadda); when an Arabic text matches several items,
   * the ones this rejects are dropped, so a later item is not graded or glossed as tested early.
   * If no candidate passes, nothing is dropped: that is a content problem, not an ambiguity.
   */
  introducedBefore?: (itemId: ItemId) => boolean;
}

export interface AnswerContext extends TestedItemsOptions {
  /** Gender of the person the learner addresses (user_prefs.genderForAddress). */
  addressGender: Gender;
  lexicon: Record<string, LexiconItem>;
  /**
   * Normalized tokens of every word the course teaches or uses (`knownWordTokens(lexicon, lessons)`): a slip in a word of
   * 3–4 letters that makes one of these is wrong, not a typo. Absent: the lexicon's words (cached per lexicon).
   */
  knownWords?: ReadonlySet<string>;
  /**
   * A reading-drill unit (`Unit.readingDrill`, ADR 0025 §6): the point is the letter, so a typed answer that would be
   * "almost" (a slip of one letter) is wrong. Choice and speaking verdicts are unchanged (they are never "almost").
   */
  strictLetters?: boolean;
}

const lexiconWords = new WeakMap<object, ReadonlySet<string>>();
/** `ctx.knownWords`, or the words of `ctx.lexicon` (built once per lexicon object). */
function knownWordsOf(ctx: AnswerContext): ReadonlySet<string> {
  if (ctx.knownWords) return ctx.knownWords;
  let words = lexiconWords.get(ctx.lexicon);
  if (!words) lexiconWords.set(ctx.lexicon, (words = knownWordTokens(ctx.lexicon)));
  return words;
}

/** What the UI submits. Which variants are valid depends on the exercise kind. */
export type SimpleAnswer =
  /** listen_select, read_select, translate_select, fill_gap, what_would_you_say, dialogue `select` line. */
  | { kind: 'choice'; index: number }
  /** tile_build, tile_build_he, dialogue `tile_build` line: tiles in the order the learner placed them. */
  | { kind: 'tiles'; tiles: string[] }
  /** type_ar / listen_type (either mode) and type_translit (mode is forced to 'translit'); a dialogue `say` line with speaking off. */
  | { kind: 'typed'; text: string; mode: InputMode }
  /**
   * speak, say_he_to_ar, speak_respond, dialogue `speak` line: STT transcript scored per docs/02 §5.
   * `priorMisses` (speak, speak_respond, dialogue `speak` line only): how many recognizer results the learner already got
   * wrong on this exercise / line before this one (the player never submits a recognizer miss, it offers "לנסות שוב").
   * A pass after one or more misses is still `correct` (the flow goes on, nothing is re-queued) but is not a first-try
   * answer: see `CheckResult.retried`. Ignored by `say_he_to_ar`, which grades only its first recognizer result.
   */
  | { kind: 'stt'; transcript: string; priorMisses?: number }
  /**
   * speak, say_he_to_ar, speak_respond, dialogue `speak` line: "I said it right" (ok) or a self-assessed miss.
   * `priorMisses` as on `stt`: "I said it right" after a recognizer miss is `retried`, not a first-try pass.
   */
  | { kind: 'self'; ok: boolean; priorMisses?: number }
  /**
   * speak, speak_respond, dialogue `speak` line: the learner can't speak now (mic off). The line is NOT assessed:
   * the verdict is `correct` so the flow continues and nothing is re-queued, the result carries `skipped: true`, and the
   * line is left out of item grading, skill outcomes and the checkpoint score. Any other exercise / line kind throws.
   */
  | { kind: 'skipped' }
  /** "Don't know" button (type_*, tiles, selects, say_he_to_ar, dialogue `say` line): wrong, no extra penalty. */
  | { kind: 'dont_know' };

export type Answer =
  | SimpleAnswer
  /**
   * match_pairs completion. `mistakes` = number of wrong pairings made; any mistake makes the exercise
   * imperfect (verdict 'wrong', but it is NOT re-queued since every pair was eventually matched).
   * `missedPairs` (optional, indices into `pairs`) lets item grading blame only the pairs that were missed.
   */
  | { kind: 'pairs'; mistakes: number; missedPairs?: number[] }
  /**
   * dialogue: the WHOLE dialogue is one exercise. `lines` holds one SimpleAnswer per user line that has a
   * `userTask`, in dialogue order (character lines and user lines without userTask take no answer).
   * Verdict: wrong if any user line is wrong, else almost if any is almost, else correct.
   * Per-line results are returned in `CheckResult.lines`.
   */
  | { kind: 'dialogue'; lines: SimpleAnswer[] }
  /**
   * story (ADR 0014): the learner's FIRST attempt at each check that was asked, in line order (`storyAskedChecks`).
   * Each entry names its line, so a story played with sound off (no `build` checks) is unambiguous. The answer shape
   * follows the check: `choice` (index into `optionsHe` for `meaning`, into `storyReplyOptions(line).options` for
   * `reply`), `tiles` for `build`, or `dont_know`. The verdict of the story is always `correct` (it is never re-queued);
   * the per-check results are in `CheckResult.lines`.
   */
  | { kind: 'story'; checks: { line: number; answer: SimpleAnswer }[] };

export interface CheckResult {
  verdict: Verdict;
  correctAnswer: ArText | string;
  diff?: DiffSegment[];
  /**
   * A WRONG typed answer: where it differs from the nearest accepted answer (`nearestDiff`), for the feedback sheet only.
   * Never graded (item blame is `blamed`).
   */
  typedDiff?: DiffSegment[];
  /**
   * An "almost" or wrong typed answer, or a wrong tile answer with a wrong, missing or extra tile, word by word against
   * the accepted answer it was compared with (`wordDiff`): the feedback sheet marks whole words and says which word
   * stands for which. Display only, never graded.
   */
  words?: WordDiff[];
  /** An "almost" typed answer that addresses the other number (`TypedResult.addressNumber`): the number the learner wrote. */
  addressNumber?: AddressNumber;
  /**
   * A correct typed answer (`type_ar`, `listen_type`) that is not the taught form but a spoken variant the course
   * accepts (`dialectRulesUsed`: ـكم for ـكو, راح for رح, …): the rules it used. The feedback sheet says why it is
   * also right. Display only, never graded.
   */
  dialect?: DialectRule[];
  /** dialogue: one result per user task line. story: one result per answered check, in the answer's order. */
  lines?: CheckResult[];
  /**
   * The learner skipped this (speaking) line / exercise (`{ kind: 'skipped' }`): the verdict is `correct` only so that
   * the flow goes on. On a dialogue result: every user task line was skipped. Absent otherwise.
   */
  skipped?: boolean;
  /**
   * A speaking answer (`speak`, `speak_respond`, dialogue `speak` line) that passed AFTER the learner missed at least one
   * recognizer result (`priorMisses` > 0). The verdict is `correct` so the learner moves on as after any pass, but the
   * engine records it as NOT first-try: accuracy and the skill outcome count a miss, the tested items and constituents
   * get `hard` (never `good`), no latency flag, no checkpoint credit for the line. On a dialogue result: some line was retried.
   */
  retried?: true;
  /**
   * `say_he_to_ar` answered by a transcript that was NOT right (ADR 0017 §3): the candidate the transcript was scored
   * against (normalized, tokens joined by one space) and the indices of its tokens that were not heard. Item grading
   * uses it to blame the lexicon items those words belong to (`constituentCredit`). Absent for every other kind and answer.
   */
  missed?: { text: string; indices: number[] };
  /**
   * A WRONG typed answer (`type_ar`, `listen_type`, `type_translit`, and `say_he_to_ar` played as typing) whose word diff
   * against the nearest accepted answer clearly blames some words (`blameTypedWords`, decision D2): that answer's Arabic,
   * normalized, tokens joined by one space, and the indices of the blamed tokens. Same shape as `missed`; item grading
   * gives the lexicon items of those words `again` (`constituentCredit`). Absent whenever the blame is unclear.
   */
  blamed?: { text: string; indices: number[] };
  /**
   * ENG-02: which of the exercise's alternative answers (`answerAlternatives`) the learner's answer is, when it has more
   * than one and the answer is right: `speak_respond` (the expected text the transcript matched best), `type_ar` in Arabic
   * mode (the answer typed, preferring one matched as written over one matched without its subject pronoun), `tile_build`
   * (0 = `answer`, i = `alsoAccept[i - 1]`). Item grading credits only that alternative's items. Absent otherwise (a
   * wrong answer, "I said it right", transliteration, a single answer): grading then credits only the items every
   * alternative shares.
   */
  matched?: number;
}

export type GradedExercise = Exclude<Exercise, { kind: 'intro_card' } | { kind: 'grammar_tip' } | { kind: 'tip_card' }>;

export function isGraded(exercise: Exercise): exercise is GradedExercise {
  return !kindTraits(exercise.kind).card;
}

/** ArText for one addressee gender (`byGender[g]` wins when present). The result has no `byGender`. */
export function resolveGender(text: ArText, g: Gender): ArText {
  const { byGender, ...base } = text;
  const variant = byGender?.[g];
  return variant ? { ...base, ...variant } : base;
}

/**
 * ArText showing both addressee-gender forms as "masc / fem" (open item I12): exercises where the learner only
 * recognizes the Arabic (match_pairs cards, read_select / translate_select options, listen_select's shown text) show
 * both forms instead of the learner's one. The text's own `ar` / `heTranslit` wins when each already holds two " / "
 * forms (أهلا فيك / فيكِ); otherwise the two resolved forms are joined (a form spelled alike in both is written once).
 * Without `byGender`, or when the forms are the same, the one form. The result has no `byGender`; audio must still be
 * keyed by the gender-resolved text, never by this one (no clip exists for it).
 */
export function bothGenders(text: ArText): ArText {
  if (!text.byGender) return text;
  const { byGender: _byGender, ...base } = text;
  const m = resolveGender(text, 'm');
  const f = resolveGender(text, 'f');
  if (m.ar === f.ar && m.heTranslit === f.heTranslit && m.arVocalized === f.arVocalized) return m;
  const two = (s: string | undefined): boolean => !!s && slashAlternatives(s).length >= 2;
  if (two(base.ar) && two(base.heTranslit)) {
    const { arVocalized, latTranslit, ...rest } = base;
    return { ...rest, ...(two(arVocalized) ? { arVocalized } : {}), ...(two(latTranslit) ? { latTranslit } : {}) };
  }
  const join = (a: string, b: string): string => (a === b ? a : `${a} / ${b}`);
  const { arVocalized: _v, latTranslit: _l, ...rest } = base;
  return {
    ...rest,
    ar: join(m.ar, f.ar),
    heTranslit: join(m.heTranslit, f.heTranslit),
    ...(m.arVocalized || f.arVocalized ? { arVocalized: join(m.arVocalized ?? m.ar, f.arVocalized ?? f.ar) } : {}),
    ...(m.latTranslit && f.latTranslit ? { latTranslit: join(m.latTranslit, f.latTranslit) } : {}),
  };
}

/** The base text plus every gender variant (used to find lexicon items / tested items). */
export function allForms(text: ArText): ArText[] {
  const { byGender, ...base } = text;
  return byGender ? [base, resolveGender(text, 'm'), resolveGender(text, 'f')] : [base];
}

// ---- lexicon lookup --------------------------------------------------------------------------

/** A frame's blank (`___`) as a token of its own, so that `أنا ___` never normalizes to the bare word `أنا` (ENG-06). */
const BLANK = /_{2,}/g;
const BLANK_TOKEN = ' BLANK ';

/** The key Arabic is looked up by: `normalizeArabic`, keeping a frame's blank as a token (ENG-06). */
function lexiconKey(ar: string): string {
  return normalizeArabic(ar.replace(BLANK, BLANK_TOKEN));
}

/**
 * Each form of a word or chunk written as two forms ("صرت / صار", "צִרְת / צַאר"; no `byGender`) with its own transliteration;
 * [] for any other item.
 */
function slashForms(item: LexiconItem): ArText[] {
  if ((item.kind !== 'word' && item.kind !== 'chunk') || item.text.byGender) return [];
  const ars = slashAlternatives(item.text.ar);
  const translits = slashAlternatives(item.text.heTranslit);
  return translits.length === ars.length ? ars.map((ar, i) => ({ ar, heTranslit: translits[i]! })) : [];
}

/** Every form an item is looked up by (`lexiconIndex`). */
function lookupForms(item: LexiconItem): ArText[] {
  return [...allForms(item.text), ...slashForms(item)];
}

/**
 * Of the items `ar` normalizes to (`lexiconIndex`), the ones whose form spells its shaddas most closely: على is `w.3ala`
 * and عليّ is `c.3alayy`, خلص `w.khalas` and خلّص `c.khallis`. `normalizeArabic` drops the shadda, so without this every
 * such pair was one word: an answer graded both cards and a clip or transliteration could come from the other item.
 * A tie (same spelling, سكّر of `w.sukkar` and `c.sakker`) keeps them all.
 */
function closestByShadda(ar: string, ids: readonly ItemId[], lexicon: Record<string, LexiconItem>): ItemId[] {
  if (ids.length < 2) return [...ids];
  const key = lexiconKey(ar);
  const marked = normalizeArabicShadda(ar.replace(BLANK, BLANK_TOKEN));
  const distance = (id: ItemId): number => {
    const item = lexicon[id];
    let best = Number.POSITIVE_INFINITY;
    for (const form of item ? lookupForms(item) : []) {
      if (lexiconKey(form.ar) !== key) continue;
      best = Math.min(best, shaddaDistance(marked, normalizeArabicShadda(form.ar.replace(BLANK, BLANK_TOKEN))));
    }
    return best;
  };
  const scored = ids.map((id) => ({ id, d: distance(id) }));
  const min = Math.min(...scored.map((x) => x.d));
  return scored.filter((x) => x.d === min).map((x) => x.id);
}

/**
 * Lexicon items having a form (base, either gender variant, or one form of an "A / B" text that `lexiconIndex` keeps) whose
 * normalized Arabic equals `ar`, of those the closest in shadda (`closestByShadda`); one entry per item: its first matching form.
 */
function lexiconFormsFor(ar: string, lexicon: Record<string, LexiconItem>): { item: LexiconItem; form: ArText }[] {
  const target = lexiconKey(ar);
  const out: { item: LexiconItem; form: ArText }[] = [];
  for (const id of closestByShadda(ar, lexiconIndex(lexicon).get(target) ?? [], lexicon)) {
    const item = lexicon[id];
    const form = item && lookupForms(item).find((f) => lexiconKey(f.ar) === target);
    if (item && form) out.push({ item, form });
  }
  return out;
}

const indexCache = new WeakMap<object, Map<string, ItemId[]>>();

/**
 * normalized Arabic form -> item ids (cached per lexicon object). A word or chunk written as two forms ("صرت / صار", no
 * `byGender`) is found by either form alone too, unless that form is another item's Arabic (إلو of إلو / إلها is ألو؟
 * once normalized): a generated review asks for one of them (open item N5). A frame keeps its blank as a token
 * (`lexiconKey`), so `ما ___` is found by `ما ___` (a generated review of the frame), never by the bare word `ما` (ENG-06).
 */
function lexiconIndex(lexicon: Record<string, LexiconItem>): Map<string, ItemId[]> {
  let idx = indexCache.get(lexicon);
  if (!idx) {
    const index = new Map<string, ItemId[]>();
    const add = (ar: string, id: ItemId) => {
      const key = lexiconKey(ar);
      const ids = index.get(key) ?? [];
      if (!ids.includes(id)) ids.push(id);
      index.set(key, ids);
    };
    const items = Object.values(lexicon);
    for (const item of items) for (const form of allForms(item.text)) add(form.ar, item.id);
    const taken = new Set(index.keys());
    for (const item of items) for (const { ar } of slashForms(item)) if (!taken.has(lexiconKey(ar))) add(ar, item.id);
    idx = index;
    indexCache.set(lexicon, idx);
  }
  return idx;
}

/**
 * Item ids whose text.ar / byGender ar equals one of the given Arabic strings (best-effort). Of homographs that only a
 * shadda tells apart, the one the string spells (`closestByShadda`), before `introducedBefore` is applied: عليّ never
 * credits `w.3ala`, even while `c.3alayy` is not introduced yet.
 * With `opts.introducedBefore`, only the items it accepts are kept (see `TestedItemsOptions`): of several items sharing the
 * Arabic, the one already introduced; a single item that is introduced only later is not credited either (ENG-06: a
 * sentence that happens to be a later item's text, خمسة شيكل before g.number_noun is taught).
 */
export function itemsForArabic(
  texts: readonly string[],
  lexicon: Record<string, LexiconItem>,
  opts?: TestedItemsOptions,
): ItemId[] {
  const idx = lexiconIndex(lexicon);
  const introduced = opts?.introducedBefore;
  const out: ItemId[] = [];
  for (const t of texts) {
    const matches = closestByShadda(t, idx.get(lexiconKey(t)) ?? [], lexicon);
    for (const id of introduced ? matches.filter(introduced) : matches) if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * The unit a synthetic lesson stands for the end of: a checkpoint (`checkpoint.u06`) or a unit test (`unittest.u06`,
 * ENG-05); undefined for any other lesson id.
 */
export function unitEndOf(lessonId: string): string | undefined {
  if (isCheckpointLessonId(lessonId)) return lessonId.slice(CHECKPOINT_LESSON_PREFIX.length);
  return unitIdOfUnitTest(lessonId);
}

/** What `introducedByLesson` needs to know about extension lessons (ADR 0035 §3). */
export interface ExtensionLessonsOptions {
  /** The ids of the extension lessons in course order (`extraLessonOrder(bundle)`). Absent = the course has none. */
  extraLessons?: readonly string[];
  /**
   * Whether the learner has learned an item (it has a card). An extension item is accepted outside the extension lessons
   * of its own unit only then: that is how a warm-up reviews it inside a later lesson. Absent = no item is.
   */
  learned?: (itemId: ItemId) => boolean;
}

/**
 * Predicate for `TestedItemsOptions.introducedBefore` while `lessonId` is being played: true for an item whose
 * `introducedIn` is that lesson or an earlier one in `lessonOrder` (`lessonOrder(bundle)`). A checkpoint and a unit test
 * count as the end of their unit (ENG-05: a unit test is made of the unit's own exercises, so it must not credit the
 * later items their sentences contain). A lesson that is not on the path (a review) and an `introducedIn` that is not on
 * the path accept everything, so nothing is dropped on a guess.
 *
 * Extension lessons (`opts.extraLessons`) are not on the path, and neither is what they introduce (the validator's rule,
 * ADR 0035 §3). A path lesson, a checkpoint and a unit test never accept an item an extension lesson introduces: its
 * Arabic there is another word (وصل, "arrived" on the path of u50 and "a receipt" in its extension lesson), and a learner
 * who stays on the path must get no card for it. An extension lesson stands at the end of its unit's path, and also
 * accepts what the extension lessons of its own unit introduce up to itself. Anywhere else such an item is accepted only
 * once the learner has learned it (`opts.learned`).
 */
export function introducedByLesson(
  lexicon: Record<string, LexiconItem>,
  lessonOrder: readonly string[],
  lessonId: string,
  opts: ExtensionLessonsOptions = {},
): (itemId: ItemId) => boolean {
  const extraLessons = opts.extraLessons ?? [];
  const extraAt = extraLessons.indexOf(lessonId);
  // An extension lesson id is `<unit>.<key>`, like a path lesson's.
  const unitId = unitEndOf(lessonId) ?? (extraAt >= 0 ? lessonId.slice(0, lessonId.indexOf('.')) : undefined);
  let here = lessonOrder.indexOf(lessonId);
  if (unitId !== undefined) {
    const unitPrefix = `${unitId}.`;
    here = lessonOrder.reduce((last, id, i) => (id.startsWith(unitPrefix) ? i : last), -1);
  }
  if (here < 0) return () => true;
  const position = new Map(lessonOrder.map((id, i) => [id, i]));
  const extraPosition = new Map(extraLessons.map((id, i) => [id, i]));
  const ownUnitPrefix = extraAt >= 0 ? `${unitId}.` : undefined;
  return (itemId) => {
    const introducedIn = lexicon[itemId]?.introducedIn;
    if (introducedIn === undefined) return true;
    const extra = extraPosition.get(introducedIn);
    if (extra !== undefined) {
      const ownUnit = ownUnitPrefix !== undefined && introducedIn.startsWith(ownUnitPrefix) && extra <= extraAt;
      return ownUnit || opts.learned?.(itemId) === true;
    }
    const at = position.get(introducedIn);
    return at === undefined || at <= here;
  };
}

// ---- tested items ------------------------------------------------------------------------------

/**
 * Items an exercise tests (best-effort, used for per-item FSRS grading):
 * `intro_card.item`; ItemId prompts (listen_select.prompt, listen_type.audio); and lexicon items whose
 * `text.ar` or `byGender` ar equals an Arabic text in the exercise (the answer / prompt / target texts).
 * Sentences that are not lexicon items, or frames with blanks, simply yield no item.
 * For `dialogue`, returns the union over user lines; use `testedItemsOfDialogueLine` for one line.
 * For `match_pairs`, returns the union; use `testedItemsOfPair` for one pair.
 * `opts.introducedBefore` resolves Arabic shared by several items in favour of the ones already introduced
 * (explicit ItemId prompts are never filtered).
 */
export function testedItems(exercise: Exercise, lexicon: Record<string, LexiconItem>, opts?: TestedItemsOptions): ItemId[] {
  const ids: ItemId[] = [];
  const add = (xs: readonly ItemId[]) => xs.forEach((x) => ids.includes(x) || ids.push(x));
  const ar = (...ts: ArText[]) => add(itemsForArabic(ts.flatMap((t) => allForms(t).map((f) => f.ar)), lexicon, opts));
  const strs = (ss: readonly string[]) => add(itemsForArabic(ss, lexicon, opts));
  switch (exercise.kind) {
    case 'intro_card':
      add([exercise.item]);
      break;
    case 'grammar_tip':
    case 'tip_card':
      break;
    case 'listen_select':
      if (typeof exercise.prompt === 'string') add([exercise.prompt]);
      else ar(exercise.prompt);
      break;
    case 'read_select':
      ar(exercise.prompt);
      break;
    case 'translate_select': {
      const o = exercise.options[exercise.answer];
      if (o) ar(o);
      break;
    }
    case 'tile_build':
      ar(exercise.answer);
      break;
    case 'tile_build_he':
      ar(exercise.prompt);
      break;
    case 'type_ar':
      strs([...exercise.answers, ...(exercise.answersByGender?.m ?? []), ...(exercise.answersByGender?.f ?? [])]);
      break;
    case 'type_translit':
      ar(exercise.prompt);
      break;
    case 'listen_type':
      if (typeof exercise.audio === 'string') add([exercise.audio]);
      else ar(exercise.audio);
      strs(exercise.answers);
      break;
    case 'match_pairs':
      exercise.pairs.forEach((p) => ar(p.ar));
      break;
    case 'fill_gap': {
      ar(exercise.sentence);
      const o = exercise.options[exercise.answer];
      if (o) strs([o]);
      break;
    }
    case 'speak':
    case 'say_he_to_ar':
      // `say_he_to_ar.alsoAccept` are other ways to say the same thing: only the target is what the learner is graded on.
      ar(exercise.target);
      break;
    case 'speak_respond':
      ar(...exercise.expected);
      break;
    case 'what_would_you_say': {
      const o = exercise.options[exercise.answer];
      if (o) ar(o);
      break;
    }
    case 'dialogue':
      exercise.lines.filter(isUserTaskLine).forEach((l) => add(testedItemsOfDialogueLine(l, lexicon, opts)));
      break;
    case 'story':
      exercise.lines.filter((l) => l.check !== undefined).forEach((l) => add(testedItemsOfDialogueLine(l, lexicon, opts)));
      break;
  }
  return ids;
}

type Line = Extract<Exercise, { kind: 'dialogue' }>['lines'][number];
type StoryLine = Extract<Exercise, { kind: 'story' }>['lines'][number];

export function isUserTaskLine(l: Line): boolean {
  return l.speaker === 'user' && l.userTask !== undefined;
}

/** A dialogue line the learner says from memory, seeing only its Hebrew (ADR 0021). */
export function isSayLine(l: Pick<Line, 'speaker' | 'userTask'>): boolean {
  return l.speaker === 'user' && l.userTask === 'say';
}

export function testedItemsOfDialogueLine(
  line: Pick<Line, 'text' | 'open'>,
  lexicon: Record<string, LexiconItem>,
  opts?: TestedItemsOptions,
): ItemId[] {
  // An unscripted turn (I44) tests no item: its `text` is only a model answer.
  if (line.open) return [];
  return itemsForArabic(allForms(line.text).map((f) => f.ar), lexicon, opts);
}

export function testedItemsOfPair(
  pair: Extract<Exercise, { kind: 'match_pairs' }>['pairs'][number],
  lexicon: Record<string, LexiconItem>,
  opts?: TestedItemsOptions,
): ItemId[] {
  return itemsForArabic(allForms(pair.ar).map((f) => f.ar), lexicon, opts);
}

// ---- checking ----------------------------------------------------------------------------------

function wrong(correctAnswer: ArText | string): CheckResult {
  return { verdict: 'wrong', correctAnswer };
}

function choice(index: number, answer: number, correctAnswer: ArText | string): CheckResult {
  return { verdict: index === answer ? 'correct' : 'wrong', correctAnswer };
}

function need<T extends Answer['kind']>(a: Answer, ...kinds: T[]): Extract<Answer, { kind: T }> {
  if ((kinds as string[]).includes(a.kind)) return a as Extract<Answer, { kind: T }>;
  throw new Error(`Unexpected answer kind "${a.kind}", expected ${kinds.join(' | ')}`);
}

/**
 * Speech against `expected`. The correct answer is the authored text (not gender-resolved: the feedback sheet resolves it
 * for display, and its clip is keyed with the gender form, AUD-01). With `alternatives` (`speak_respond`, ENG-02), a
 * passing transcript also names the expected text it matched best (`matched`), which is then the answer shown.
 */
function speech(a: Answer, expected: ArText[], g: Gender, lexicon: Record<string, LexiconItem>, alternatives = false): CheckResult {
  const texts = expected.map((e) => resolveGender(e, g));
  const correctAnswer = expected[0]!;
  const s = need(a, 'stt', 'self', 'dont_know', 'skipped');
  if (s.kind === 'dont_know') return wrong(correctAnswer);
  if (s.kind === 'skipped') return { verdict: 'correct', correctAnswer, skipped: true };
  // A pass after a recognizer miss is `retried`: correct for the flow, not a first-try answer.
  const passed = (matched?: number): CheckResult => ({
    verdict: 'correct',
    correctAnswer: matched === undefined ? correctAnswer : expected[matched]!,
    ...(matched === undefined ? {} : { matched }),
    ...((s.priorMisses ?? 0) > 0 ? { retried: true as const } : {}),
  });
  if (s.kind === 'self') return s.ok ? passed() : wrong(correctAnswer);
  // No "almost" in speech (lesson-player.md §3): below the pass score it is wrong, and the
  // learner can still accept with "I said it right" (a 'self' answer).
  const { verdict } = scoreSpeech(s.transcript, spokenCandidates(texts.map((t) => t.ar), lexicon), { rivals: otherGenderArabic(expected, g) });
  if (verdict !== 'correct') return wrong(correctAnswer);
  return passed(alternatives && texts.length > 1 ? bestSpokenAlternative(s.transcript, texts, lexicon) : undefined);
}

/** The expected text a passing transcript matches best (highest score; the first of equals), ENG-02. */
function bestSpokenAlternative(transcript: string, texts: readonly ArText[], lexicon: Record<string, LexiconItem>): number | undefined {
  let best: { i: number; score: number } | undefined;
  texts.forEach((t, i) => {
    const r = scoreSpeech(transcript, spokenCandidates([t.ar], lexicon));
    if (r.verdict === 'correct' && (!best || r.score > best.score)) best = { i, score: r.score };
  });
  return best?.i;
}

/**
 * The alternative answers of an exercise, in authored order, for the learner's gender (ENG-02): `speak_respond.expected`,
 * the `type_ar` answers (`answersByGender` for the gender, else `answers`), `tile_build.answer` then each `alsoAccept`.
 * Undefined for every other kind. `CheckResult.matched` indexes this list.
 */
export function answerAlternatives(exercise: Exercise, g: Gender): string[] | undefined {
  switch (exercise.kind) {
    case 'speak_respond':
      return exercise.expected.map((e) => resolveGender(e, g).ar);
    case 'type_ar':
      return [...(exercise.answersByGender?.[g] ?? exercise.answers)];
    case 'tile_build':
      return [exercise.answer, ...(exercise.alsoAccept ?? [])].map((t) => resolveGender(t, g).ar);
    default:
      return undefined;
  }
}

/**
 * The exercise with alternative `i` (`answerAlternatives`) as its only answer, for crediting only what the learner said
 * (ENG-02). Any other kind, or an index out of range, returns the exercise unchanged.
 */
export function narrowToAlternative(exercise: Exercise, i: number, g: Gender): Exercise {
  switch (exercise.kind) {
    case 'speak_respond': {
      const e = exercise.expected[i];
      return e ? { ...exercise, expected: [e] } : exercise;
    }
    case 'type_ar': {
      const answer = (exercise.answersByGender?.[g] ?? exercise.answers)[i];
      if (answer === undefined) return exercise;
      const { answersByGender: _byGender, answersTranslit: _translit, ...rest } = exercise;
      return { ...rest, answers: [answer] };
    }
    case 'tile_build': {
      const t = [exercise.answer, ...(exercise.alsoAccept ?? [])][i];
      if (!t) return exercise;
      const { alsoAccept: _also, ...rest } = exercise;
      return { ...rest, answer: t };
    }
    default:
      return exercise;
  }
}

/**
 * `say_he_to_ar` (ADR 0017 §3): graded like `speak` against the target and every `alsoAccept` (gender-resolved) plus the
 * `acceptedVariants` of the lexicon items those texts are. No "almost". A wrong transcript also reports which words of
 * the best-matching text were not heard (`missed`).
 */
function sayHeToAr(exercise: Extract<Exercise, { kind: 'say_he_to_ar' }>, a: Answer, ctx: AnswerContext): CheckResult {
  const texts = [exercise.target, ...(exercise.alsoAccept ?? [])].map((t) => resolveGender(t, ctx.addressGender));
  const correctAnswer = texts[0]!;
  const s = need(a, 'stt', 'self', 'dont_know', 'skipped');
  if (s.kind === 'dont_know') return wrong(correctAnswer);
  if (s.kind === 'skipped') return { verdict: 'correct', correctAnswer, skipped: true };
  if (s.kind === 'self') return { verdict: s.ok ? 'correct' : 'wrong', correctAnswer };
  const candidates = sayCandidates(texts.map((t) => t.ar), ctx);
  const r = scoreSpeech(s.transcript, candidates, { rivals: otherGenderArabic([exercise.target, ...(exercise.alsoAccept ?? [])], ctx.addressGender) });
  if (r.verdict === 'correct') return { verdict: 'correct', correctAnswer };
  return {
    verdict: 'wrong',
    correctAnswer,
    ...(r.expectedText !== undefined && r.missedIndices ? { missed: { text: r.expectedText, indices: r.missedIndices } } : {}),
  };
}

function typed(
  text: string,
  mode: InputMode,
  arCandidates: string[],
  translitCandidates: string[],
  correctAnswer: ArText | string,
  translitArabic: readonly (readonly string[])[] = [],
  knownWords: ReadonlySet<string> = new Set(),
  arRivals: readonly string[] = [],
): CheckResult {
  const candidates = mode === 'ar' ? arCandidates : translitCandidates;
  const r = matchTyped(text, candidates, mode, mode === 'ar' ? { rivals: arRivals, knownWords } : { knownWords });
  if (r.diff) {
    const words = r.matched !== undefined ? wordDiff(text, r.matched, mode) : undefined;
    return {
      verdict: r.verdict,
      correctAnswer,
      diff: r.diff,
      ...(words ? { words } : {}),
      ...(r.addressNumber ? { addressNumber: r.addressNumber } : {}),
    };
  }
  if (r.verdict !== 'wrong') return { verdict: r.verdict, correctAnswer };
  const blamed = typedBlame(text, mode, candidates, translitArabic);
  const typedDiff = nearestDiff(text, candidates, mode);
  const nearest = nearestCandidate(text, candidates, mode);
  const words = nearest !== undefined ? wordDiff(text, nearest, mode) : undefined;
  return { verdict: 'wrong', correctAnswer, ...(blamed ? { blamed } : {}), ...(typedDiff ? { typedDiff } : {}), ...(words ? { words } : {}) };
}

/**
 * `CheckResult.blamed` of a wrong typed answer (decision D2). In Arabic mode the blamed words are the nearest candidate's.
 * A transliteration's words are carried over by position to the Arabic it spells: `translitArabic` lists the Arabic answers
 * in order of authority (groups); the first group with texts of the same word count must hold exactly one such text, and
 * the nearest transliteration must be an authored candidate in its own word order (not a بس reordering). Anything else
 * leaves the blame unclear (undefined).
 */
function typedBlame(
  text: string,
  mode: InputMode,
  candidates: readonly string[],
  translitArabic: readonly (readonly string[])[],
): { text: string; indices: number[] } | undefined {
  const blame = blameTypedWords(text, candidates, mode);
  if (!blame || mode === 'ar') return blame;
  if (!candidates.some((c) => normalizeTranslit(c) === blame.text)) return undefined;
  const count = blame.text.split(' ').length;
  for (const group of translitArabic) {
    const same = [...new Set(group.map((a) => normalizeArabic(a)).filter((a) => a !== '' && a.split(' ').length === count))];
    if (same.length === 0) continue;
    return same.length === 1 ? { text: same[0]!, indices: blame.indices } : undefined;
  }
  return undefined;
}

/** Arabic answers + acceptedVariants of lexicon items matching an answer; plus heTranslit candidates. */
function arabicAndTranslit(answers: string[], ctx: AnswerContext) {
  const variants: string[] = [];
  const translits: string[] = [];
  let lexText: ArText | undefined;
  for (const answer of answers) {
    for (const { item, form } of lexiconFormsFor(answer, ctx.lexicon)) {
      variants.push(...(item.acceptedVariants ?? []));
      translits.push(form.heTranslit);
      lexText ??= resolveGender(item.text, ctx.addressGender);
    }
  }
  return { variants, translits, lexText };
}

/**
 * Hebrew transliteration candidates of a `type_ar` / `listen_type` exercise, in order of authority: the authored
 * `answersTranslit`; else the `heTranslit` of lexicon items whose Arabic equals an answer (gender-resolved answers for
 * `type_ar`); else, for `listen_type`, the `heTranslit` of the audio text (an ArText, or the lexicon item it names),
 * resolved for the addressed gender. Empty when none of these exist.
 */
function typingTranslits(exercise: Extract<Exercise, { kind: 'type_ar' | 'listen_type' }>, ctx: AnswerContext): string[] {
  const g = ctx.addressGender;
  const answers = exercise.kind === 'type_ar' ? (exercise.answersByGender?.[g] ?? exercise.answers) : exercise.answers;
  if (exercise.answersTranslit && exercise.answersTranslit.length > 0) return exercise.answersTranslit;
  const lex = arabicAndTranslit(answers, ctx).translits;
  if (lex.length > 0) return lex;
  if (exercise.kind === 'listen_type') {
    const text = typeof exercise.audio === 'string' ? ctx.lexicon[exercise.audio]?.text : exercise.audio;
    const translit = text ? resolveGender(text, g).heTranslit : '';
    if (translit.trim() !== '') return [translit];
  }
  return [];
}

/**
 * Whether the learner can answer this typing exercise in Hebrew letters (transliteration mode). The UI offers the
 * mode toggle only when this is true; `checkAnswer` would otherwise always grade a transliteration `wrong`.
 * `type_translit` is always answerable (it is translit-only). Any other kind: false (it has no typing mode).
 */
export function translitAnswerable(exercise: Exercise, ctx: AnswerContext): boolean {
  if (exercise.kind === 'type_translit') return true;
  if (exercise.kind !== 'type_ar' && exercise.kind !== 'listen_type') return false;
  return typingTranslits(exercise, ctx).length > 0;
}

/** Translation answers written as "A / B" (`slashAlternatives`) also accept A or B alone. */
/**
 * What a spoken answer is scored against (`speak`, `speak_respond`, a dialogue `speak` line), given its gender-resolved
 * texts: each text, without its vocative and with يوم moved (`withOptionalWords`), and with its numbers in digits
 * (`withDigitNumbers`). The app's live check uses the same list, so the screen and the grade never disagree (Ben's
 * report on u08.l8, 2026-11-09: the engine accepted إلو for إلو / إلها while the screen said "לא בדיוק").
 */
export function spokenCandidates(texts: readonly string[], lexicon: Record<string, LexiconItem>): string[] {
  return withDigitNumbers(withOptionalWords([...texts], 'ar'), lexicon);
}

/**
 * What a `say_he_to_ar` (or a dialogue `say` line) is scored against, spoken: its target and `alsoAccept` texts
 * (gender-resolved) with the `acceptedVariants` of the lexicon items they are, either half of an "A / B" text, the optional
 * words, the subject-dropped forms and the numbers in digits. The engine and the app's live check share it.
 */
export function sayCandidates(texts: readonly string[], ctx: Pick<AnswerContext, 'lexicon' | 'addressGender'>): string[] {
  const base = withOptionalWords(withAlternatives([...texts, ...arabicAndTranslit([...texts], ctx as AnswerContext).variants]), 'ar');
  return withDigitNumbers([...base, ...subjectDropped(base)], ctx.lexicon);
}

const lexiconNumerals = new WeakMap<object, ReadonlyMap<string, string>>();
/** Normalized Arabic of every lexicon number whose Hebrew names its value ("שש מאות (600)") -> the value's digits. */
function numeralsOf(lexicon: Record<string, LexiconItem>): ReadonlyMap<string, string> {
  let map = lexiconNumerals.get(lexicon);
  if (map) return map;
  const out = new Map<string, string>();
  for (const item of Object.values(lexicon)) {
    const digits = /\((\d+)\)/.exec(item.he[0] ?? '')?.[1];
    if (!digits || item.text.byGender) continue;
    for (const ar of [item.text.ar, ...slashAlternatives(item.text.ar), ...(item.acceptedVariants ?? [])]) {
      const key = normalizeArabic(ar.replace(/[،,.!؟?]/g, '')).trim();
      if (key !== '' && !out.has(key)) out.set(key, digits);
    }
  }
  map = out;
  lexiconNumerals.set(lexicon, map);
  return map;
}

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
/**
 * `candidates` plus, for each one that says a number the lexicon gives a value ("שש מאות (600)"), the same text with that
 * number in Western and in Arabic-Indic digits: the phone's recognizer writes ستّمية as "600" (Ben's report on u05.l7,
 * 2026-11-09). A whole candidate that is one number, and each single word that is one, are replaced.
 */
export function withDigitNumbers(candidates: readonly string[], lexicon: Record<string, LexiconItem>): string[] {
  const numerals = numeralsOf(lexicon);
  const out = [...candidates];
  if (numerals.size === 0) return out;
  const add = (v: string) => {
    for (const form of [v, v.replace(/\d/g, (d) => ARABIC_INDIC[Number(d)]!)]) if (!out.includes(form)) out.push(form);
  };
  for (const c of candidates) {
    const whole = numerals.get(normalizeArabic(c.replace(/[،,.!؟?]/g, '')).trim());
    if (whole) {
      add(whole);
      continue;
    }
    let changed = false;
    const words = c.split(/\s+/).map((w) => {
      const d = numerals.get(normalizeArabic(w.replace(/[،,.!؟?]/g, '')));
      if (d) changed = true;
      return d ?? w;
    });
    if (changed) add(words.join(' '));
  }
  return out;
}

function withAlternatives(candidates: string[]): string[] {
  const parts = candidates.flatMap(slashAlternatives).filter((p) => !candidates.includes(p));
  return [...candidates, ...new Set(parts)];
}

/**
 * Translation answers also match without the subject pronoun a marked verb makes redundant (`subjectDrop`): these extra
 * candidates. A typed answer must match one exactly (no typo tolerance), so صارت for صرت stays wrong.
 */
function subjectDropped(candidates: string[]): string[] {
  return candidates.map(subjectDrop).filter((c): c is string => c !== undefined && !candidates.includes(c));
}

/**
 * The same for transliterations: a transliteration that opens with the dropped pronoun (as the lexicon writes it, e.g.
 * אַנַא) is also accepted without that word, when it has as many words as an Arabic answer whose pronoun can go.
 */
function translitSubjectDropped(answers: string[], translits: string[], ctx: AnswerContext): string[] {
  const wordCount = (t: string) => t.trim().split(/\s+/).length;
  const dropping = answers.filter((a) => subjectDrop(a) !== undefined);
  if (dropping.length === 0) return [];
  const counts = new Set(dropping.map(wordCount));
  const pronouns = new Set(
    dropping.flatMap((a) => {
      const first = normalizeArabic(a.trim().split(/\s+/)[0]!);
      return (lexiconIndex(ctx.lexicon).get(first) ?? []).flatMap((id) =>
        allForms(ctx.lexicon[id]!.text)
          .filter((f) => normalizeArabic(f.ar) === first)
          .map((f) => normalizeTranslit(f.heTranslit)),
      );
    }),
  );
  const dropped = translits.flatMap((t) => {
    const tw = t.trim().split(/\s+/);
    return counts.has(tw.length) && tw.length > 1 && pronouns.has(normalizeTranslit(tw[0]!)) ? [tw.slice(1).join(' ')] : [];
  });
  return dropped.filter((d) => !translits.includes(d));
}

/**
 * The answer of a typing exercise as an `ArText`, so the feedback sheet shows its transliteration and plays its clip
 * (AUD-01): for `listen_type` the text that was played (`audio`, or the lexicon item it names); for `type_ar` the text a
 * derived exercise was made from (`answerTextOf`), else the lexicon item whose form (for the learner's gender) is the
 * first answer. Not gender-resolved (the clip is keyed with the gender form). Undefined when none of these exists.
 */
function typingAnswerText(exercise: Extract<Exercise, { kind: 'type_ar' | 'listen_type' }>, first: string, ctx: AnswerContext): ArText | undefined {
  if (exercise.kind === 'listen_type') return typeof exercise.audio === 'string' ? ctx.lexicon[exercise.audio]?.text : exercise.audio;
  const derived = answerTextOf(exercise);
  if (derived) return derived;
  const key = normalizeArabic(first);
  return lexiconFormsFor(first, ctx.lexicon).find(({ item }) => normalizeArabic(resolveGender(item.text, ctx.addressGender).ar) === key)?.item.text;
}

/**
 * Which `type_ar` answer a right Arabic answer is (ENG-02, `CheckResult.matched`): one matched as written beats one matched
 * only without its subject pronoun (بحب for "أنا بحب" when "بحب" is also listed), which beats a typo; the first of equals.
 */
function typedAlternative(text: string, answers: readonly string[], ctx: AnswerContext): number | undefined {
  let best: { i: number; rank: number } | undefined;
  const knownWords = knownWordsOf(ctx);
  answers.forEach((answer, i) => {
    const candidates = withOptionalYom(withAlternatives([answer, ...arabicAndTranslit([answer], ctx).variants]), 'ar');
    const direct = matchTyped(text, candidates, 'ar', { knownWords }).verdict;
    const dropped = subjectDropped(candidates);
    const rank =
      direct === 'correct' ? 3 : dropped.length > 0 && matchTyped(text, dropped, 'ar').verdict === 'correct' ? 2 : direct === 'almost' ? 1 : 0;
    if (rank > 0 && (!best || rank > best.rank)) best = { i, rank };
  });
  return best?.i;
}

function checkTyping(
  exercise: Extract<Exercise, { kind: 'type_ar' | 'listen_type' }>,
  a: Answer,
  ctx: AnswerContext,
): CheckResult {
  const answers = exercise.kind === 'type_ar' ? (exercise.answersByGender?.[ctx.addressGender] ?? exercise.answers) : exercise.answers;
  const lex = arabicAndTranslit(answers, ctx);
  const translation = exercise.kind === 'type_ar';
  const arCandidates = translation ? withOptionalWords(withAlternatives([...answers, ...lex.variants]), 'ar') : withOptionalYom([...answers, ...lex.variants], 'ar');
  const translitCandidates = withOptionalYom(translation ? withAlternatives(typingTranslits(exercise, ctx)) : typingTranslits(exercise, ctx), 'translit');
  const first = answers[0] ?? '';
  const shown: ArText | string = typingAnswerText(exercise, first, ctx) ?? first;
  const t = need(a, 'typed', 'dont_know');
  if (t.kind === 'dont_know') return wrong(shown);
  const correctAnswer: ArText | string = t.mode === 'ar' ? shown : (translitCandidates[0] ?? first);
  // ENG-02: which answer it was, when several are listed (Arabic mode; a transliteration is not tied to one answer).
  const withMatched = (r0: CheckResult): CheckResult => {
    const r = withDialect(r0);
    if (!translation || t.mode !== 'ar' || answers.length < 2 || r.verdict === 'wrong') return r;
    const matched = typedAlternative(t.text, answers, ctx);
    return matched === undefined ? r : { ...r, matched };
  };
  // A correct answer in a spoken variant of the taught form: which variant (the feedback sheet explains it).
  const withDialect = (r: CheckResult): CheckResult => {
    if (r.verdict !== 'correct') return r;
    const taught = t.mode === 'ar' ? withAlternatives([...answers]) : typeof correctAnswer === 'string' ? [correctAnswer] : [];
    const dialect = dialectRulesUsed(t.text, taught, t.mode);
    return dialect.length > 0 ? { ...r, dialect } : r;
  };
  // A translation (not a dictation) is also right, exactly, without a redundant subject pronoun.
  if (translation) {
    const dropped = t.mode === 'ar' ? subjectDropped(arCandidates) : translitSubjectDropped(answers, translitCandidates, ctx);
    if (dropped.length > 0 && matchTyped(t.text, dropped, t.mode).verdict === 'correct') return withMatched({ verdict: 'correct', correctAnswer });
  }
  const authored = withOptionalYom(translation ? withAlternatives([...answers]) : [...answers], 'ar');
  // The other gender's answers (audit ENG-01): typed nearer to one of them than to the learner's own form is wrong.
  const rivals = exercise.kind === 'type_ar' ? (exercise.answersByGender?.[ctx.addressGender === 'm' ? 'f' : 'm'] ?? []) : [];
  return withMatched(typed(t.text, t.mode, arCandidates, translitCandidates, correctAnswer, [authored, arCandidates], knownWordsOf(ctx), rivals));
}

function checkDialogueLine(line: Line, a: SimpleAnswer, ctx: AnswerContext): CheckResult {
  const g = ctx.addressGender;
  const text = resolveGender(line.text, g);
  switch (line.userTask) {
    case 'select': {
      const o = line.options?.[line.answer ?? -1];
      const correct = o ? resolveGender(o, g) : text;
      return a.kind === 'dont_know' ? wrong(correct) : choice(need(a, 'choice').index, line.answer ?? -1, correct);
    }
    case 'tile_build': {
      if (a.kind === 'dont_know') return wrong(text);
      // `alsoAccept`: other orders of the same tiles that are right too (Ben's report 2026-10-25, u08.l7).
      const placed = need(a, 'tiles').tiles;
      const others = (line.alsoAccept ?? []).map((t) => resolveGender(t, g).ar);
      if (others.some((t) => matchTiles(placed, t) === 'correct')) return { verdict: 'correct', correctAnswer: text };
      return { verdict: matchTiles(placed, text.ar), correctAnswer: text };
    }
    case 'say': {
      if (line.open) return openTurn(line, a, ctx);
      // ADR 0021 §3: graded as a `say_he_to_ar` with `hintHe` and `text`; typed (speaking off) as its `type_ar`.
      const say = sayLineExercise(line);
      if (a.kind !== 'typed') return sayHeToAr(say, a, ctx);
      const { matched: _matched, ...r } = checkTyping(sayHeToArAsTypeAr(say), a, ctx);
      // The line's own text (with its transliteration) is the answer shown, whatever spelling the typing check names.
      return { ...r, correctAnswer: text };
    }
    default:
      // A `speak` line's `alsoAccept`: other ways to say it that answer its hint too (Ben's report 2026-10-26, u10.l9: شكرا
      // for يسلمو). The line's own text stays the answer shown.
      return speech(a, [line.text, ...(line.alsoAccept ?? [])], g, ctx.lexicon);
  }
}

/**
 * An unscripted checkpoint turn (`open`, I44): no sentence to match, so any answer of a few course words passes
 * (`openTurnPasses`), spoken or typed in either script. `text` is the model answer the sheet shows.
 */
function openTurn(line: Line, a: SimpleAnswer, ctx: AnswerContext): CheckResult {
  const correctAnswer = resolveGender(line.text, ctx.addressGender);
  if (a.kind === 'dont_know') return wrong(correctAnswer);
  if (a.kind === 'skipped') return { verdict: 'correct', correctAnswer, skipped: true };
  if (a.kind === 'self') return { verdict: a.ok ? 'correct' : 'wrong', correctAnswer };
  const t = need(a, 'stt', 'typed');
  const ok = t.kind === 'stt' ? openTurnPasses(t.transcript, knownWordsOf(ctx)) : openTurnPasses(t.text, knownWordsOf(ctx), t.mode);
  const retried = t.kind === 'stt' && (t.priorMisses ?? 0) > 0;
  return ok ? { verdict: 'correct', correctAnswer, ...(retried ? { retried: true as const } : {}) } : wrong(correctAnswer);
}

/** One check of a story: the same rules as the exercise of that shape (`choice`, `tile_build`), never `almost`. */
function checkStoryLine(line: StoryLine, a: SimpleAnswer): CheckResult {
  const check = line.check;
  if (!check) throw new Error('story line has no check');
  switch (check.kind) {
    case 'meaning': {
      const correct = check.optionsHe[check.answer] ?? '';
      return a.kind === 'dont_know' ? wrong(correct) : choice(need(a, 'choice').index, check.answer, correct);
    }
    case 'reply': {
      const { correct } = storyReplyOptions(line);
      return a.kind === 'dont_know' ? wrong(line.text) : choice(need(a, 'choice').index, correct, line.text);
    }
    case 'build':
      if (a.kind === 'dont_know') return wrong(line.text);
      return { verdict: matchTiles(need(a, 'tiles').tiles, line.text.ar), correctAnswer: line.text };
  }
}

/** Grade one answer. Throws for intro_card / grammar_tip (not graded) or a mismatched answer kind. */
export function checkAnswer(exercise: Exercise, answer: Answer, ctx: AnswerContext): CheckResult {
  const result = checkAnswerLoose(exercise, answer, ctx);
  return ctx.strictLetters ? strictLetters(result) : result;
}

/** `ctx.strictLetters`: every "almost" verdict (the result's and its lines') becomes wrong; the diffs stay for the sheet. */
function strictLetters(result: CheckResult): CheckResult {
  const lines = result.lines?.map(strictLetters);
  // A dialogue is "almost" exactly when a line is "almost" and none is wrong, so it becomes wrong with that line.
  const verdict: Verdict = result.verdict === 'almost' ? 'wrong' : result.verdict;
  if (verdict === result.verdict && lines === undefined) return result;
  return { ...result, verdict, ...(lines ? { lines } : {}) };
}

function checkAnswerLoose(exercise: Exercise, answer: Answer, ctx: AnswerContext): CheckResult {
  const g = ctx.addressGender;
  switch (exercise.kind) {
    case 'intro_card':
    case 'grammar_tip':
    case 'tip_card':
      throw new Error(`${exercise.kind} is not graded`);
    case 'listen_select':
    case 'read_select': {
      const correct = exercise.options[exercise.answer] ?? '';
      if (answer.kind === 'dont_know') return wrong(correct);
      return choice(need(answer, 'choice').index, exercise.answer, correct);
    }
    case 'translate_select':
    case 'what_would_you_say': {
      // The authored option, not gender-resolved: the sheet resolves it (translate_select shows both forms, as its
      // options did), and its clip is keyed with the learner's gender form (AUD-01).
      const correct = exercise.options[exercise.answer] ?? '';
      if (answer.kind === 'dont_know') return wrong(correct);
      return choice(need(answer, 'choice').index, exercise.answer, correct);
    }
    case 'fill_gap': {
      const correct = exercise.options[exercise.answer] ?? '';
      if (answer.kind === 'dont_know') return wrong(correct);
      return choice(need(answer, 'choice').index, exercise.answer, correct);
    }
    case 'tile_build': {
      const target = exercise.answer;
      if (answer.kind === 'dont_know') return wrong(target);
      const placed = need(answer, 'tiles').tiles;
      // `alsoAccept`: other complete answers buildable from the same tiles (e.g. the same question without the name).
      const texts = [target, ...(exercise.alsoAccept ?? [])].map((t) => resolveGender(t, g));
      const matched = texts.findIndex((t) => matchTiles(placed, t.ar) === 'correct');
      if (matched < 0) return { verdict: 'wrong', correctAnswer: target, ...tileWords(placed, texts[0]!.ar) };
      return { verdict: 'correct', correctAnswer: target, ...(texts.length > 1 ? { matched } : {}) };
    }
    case 'tile_build_he': {
      if (answer.kind === 'dont_know') return wrong(exercise.answerHe);
      return {
        verdict: matchHeTiles(need(answer, 'tiles').tiles, exercise.answerHe),
        correctAnswer: exercise.answerHe,
      };
    }
    case 'type_ar':
      return checkTyping(exercise, answer, ctx);
    case 'listen_type':
      return checkTyping(exercise, answer, ctx);
    case 'type_translit': {
      // The task is transliteration, so the mode is always 'translit'. The gender-resolved prompt's own
      // heTranslit is also accepted (the prompt shows that form even when `answers` lists the other one).
      const prompt = resolveGender(exercise.prompt, g);
      const candidates = [...exercise.answers, prompt.heTranslit];
      const first = exercise.answers[0] ?? prompt.heTranslit;
      if (answer.kind === 'dont_know') return wrong(first);
      const t = need(answer, 'typed');
      return typed(t.text, 'translit', [], candidates, first, [[prompt.ar]], knownWordsOf(ctx));
    }
    case 'match_pairs': {
      const a = need(answer, 'pairs', 'dont_know');
      const correct = exercise.pairs.map((p) => `${resolveGender(p.ar, g).ar} = ${p.he}`).join('\n');
      return { verdict: a.kind === 'pairs' && a.mistakes === 0 ? 'correct' : 'wrong', correctAnswer: correct };
    }
    case 'speak':
      return speech(answer, [exercise.target], g, ctx.lexicon);
    case 'say_he_to_ar':
      return sayHeToAr(exercise, answer, ctx);
    case 'speak_respond':
      return speech(answer, exercise.expected, g, ctx.lexicon, true);
    case 'story': {
      const s = need(answer, 'story');
      const lines = s.checks.map((c) => {
        const line = exercise.lines[c.line];
        if (!line?.check) throw new Error(`story has no check on line ${c.line}`);
        return checkStoryLine(line, c.answer);
      });
      // A story is never wrong as a whole (it is never re-queued): its checks are graded one by one.
      return { verdict: 'correct', correctAnswer: '', lines };
    }
    case 'dialogue': {
      const d = need(answer, 'dialogue', 'dont_know');
      const userLines = exercise.lines.filter(isUserTaskLine);
      const lines = userLines.map((line, i) => {
        const la: SimpleAnswer = d.kind === 'dialogue' ? (d.lines[i] ?? { kind: 'dont_know' }) : { kind: 'dont_know' };
        return checkDialogueLine(line, la, ctx);
      });
      const verdict: Verdict = lines.some((l) => l.verdict === 'wrong')
        ? 'wrong'
        : lines.some((l) => l.verdict === 'almost')
          ? 'almost'
          : 'correct';
      return {
        verdict,
        correctAnswer: userLines.map((l) => resolveGender(l.text, g).ar).join('\n'),
        lines,
        ...(lines.length > 0 && lines.every((l) => l.skipped) ? { skipped: true } : {}),
        ...(lines.some((l) => l.retried) ? { retried: true as const } : {}),
      };
    }
  }
}

// ---- authored correct answers (tests, dev tools) -----------------------------------------------

function simpleCorrectFor(line: Line, ctx: AnswerContext): SimpleAnswer {
  const text = resolveGender(line.text, ctx.addressGender);
  switch (line.userTask) {
    case 'select':
      return { kind: 'choice', index: line.answer ?? 0 };
    case 'tile_build':
      return { kind: 'tiles', tiles: text.ar.split(/\s+/) };
    default: // speak, say
      return { kind: 'stt', transcript: text.ar };
  }
}

/** The authored correct answer in the UI's input shape (Arabic mode for typing). Not for intro_card/grammar_tip. */
export function correctAnswerFor(exercise: Exercise, ctx: AnswerContext): Answer {
  const g = ctx.addressGender;
  switch (exercise.kind) {
    case 'intro_card':
    case 'grammar_tip':
    case 'tip_card':
      throw new Error(`${exercise.kind} is not graded`);
    case 'listen_select':
    case 'read_select':
    case 'translate_select':
    case 'fill_gap':
    case 'what_would_you_say':
      return { kind: 'choice', index: exercise.answer };
    case 'tile_build':
      return { kind: 'tiles', tiles: resolveGender(exercise.answer, g).ar.split(/\s+/) };
    case 'tile_build_he':
      return { kind: 'tiles', tiles: exercise.answerHe.split(/\s+/) };
    case 'type_ar':
      return { kind: 'typed', mode: 'ar', text: (exercise.answersByGender?.[g] ?? exercise.answers)[0] ?? '' };
    case 'listen_type':
      return { kind: 'typed', mode: 'ar', text: exercise.answers[0] ?? '' };
    case 'type_translit':
      return { kind: 'typed', mode: 'translit', text: exercise.answers[0] ?? '' };
    case 'match_pairs':
      return { kind: 'pairs', mistakes: 0 };
    case 'speak':
    case 'say_he_to_ar':
      return { kind: 'stt', transcript: resolveGender(exercise.target, g).ar };
    case 'speak_respond':
      return { kind: 'stt', transcript: resolveGender(exercise.expected[0]!, g).ar };
    case 'dialogue':
      return { kind: 'dialogue', lines: exercise.lines.filter(isUserTaskLine).map((l) => simpleCorrectFor(l, ctx)) };
    case 'story':
      return {
        kind: 'story',
        checks: exercise.lines.flatMap((l, line) => {
          const c = l.check;
          if (!c) return [];
          const answer: SimpleAnswer =
            c.kind === 'meaning'
              ? { kind: 'choice', index: c.answer }
              : c.kind === 'reply'
                ? { kind: 'choice', index: storyReplyOptions(l).correct }
                : { kind: 'tiles', tiles: l.text.ar.trim().split(/\s+/) };
          return [{ line, answer }];
        }),
      };
  }
}

/**
 * A wrong tile answer word by word against the answer (the mockup's edit view: the wrong tile struck, the right one beside
 * it). Only when a tile is wrong, missing or extra: the right tiles in another order would read as a list of wrong
 * words, so an order mistake keeps the plain correct answer.
 */
function tileWords(placed: readonly string[], answer: string): { words: WordDiff[] } | Record<string, never> {
  const sorted = (xs: readonly string[]) => [...xs].sort().join(' ');
  if (sorted(placed) === sorted(answer.trim().split(/\s+/))) return {};
  const words = wordDiff(placed.join(' '), answer, 'ar');
  return words ? { words } : {};
}
