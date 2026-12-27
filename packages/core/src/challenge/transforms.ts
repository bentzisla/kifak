import type { ArText, Exercise, ItemId, LexiconItem } from '@app/content-schema';
import { normalizeArabic, slashAlternatives } from '../answer-match';
import { allForms, itemsForArabic, resolveGender } from '../engine/answers';
import { constituentMatches } from '../engine/constituents';
import type { ChallengeLevel } from './controller';
import type { Skill } from './skills';
import { withAnswerText } from '../engine/answer-text';

/**
 * Exercise transforms for the challenge controller (ADR 0008 §4). A transform only re-presents an exercise
 * with its own authored answers: no new Hebrew is produced, and the only new Arabic is one bounded exception:
 * when the Hebrew prompt opens with a subject pronoun, a typed answer may also carry the matching Levantine
 * pronoun in front (the subject is explicit in the prompt, so a learner who types it is right). It is a
 * whitelist, deterministic, and leaves an exercise unchanged whenever the correct answer cannot be derived
 * unambiguously.
 */

/** Minimum skill level at which each transform applies. Tuning is a one-line change. */
export const TRANSFORM_LEVELS = {
  /** recognition: translate_select -> type_ar. */
  translateToTyping: 1,
  /** listening: listen_select -> listen_type. */
  listenToDictation: 1,
  /** production: tile_build word bank has half its distractors. */
  halveDistractors: 1,
  /** production: tile_build -> type_ar. */
  tileToTyping: 2,
  /** listening: slow-audio button hidden (UI flag). */
  hideSlowAudio: 3,
} as const satisfies Record<string, ChallengeLevel>;

/** Dictating a sentence longer than this many words is too hard, so listen_select stays a choice. */
export const LISTEN_TYPE_MAX_WORDS = 6;

/**
 * A long answer keeps its support (Ben, 2026-10-20; ADR 0008 §4): an answer with more than `words` words or more than
 * `items` lexicon items is never turned into typing from memory, so a long `tile_build` keeps its tiles and a long
 * `translate_select` its options. Items are the lexicon items the answer is made of, each word counted once (a matched
 * chunk or frame covers its words; grammar items are not counted; see `recallItems`).
 */
export const LONG_ANSWER = { words: 5, items: 3 } as const;

export interface TransformContext {
  lexicon: Record<string, LexiconItem>;
}

export interface TransformUi {
  /** Hide the slow-audio button until the first wrong answer. */
  hideSlowAudio: boolean;
}

export interface TransformResult {
  exercise: Exercise;
  ui: TransformUi;
}

type Of<K extends Exercise['kind']> = Extract<Exercise, { kind: K }>;

// ---- accepted-answer derivation ------------------------------------------------------------------

/** Alternatives authored in one string, e.g. "أنا معلّم / أنا معلّمة". */
const ALTERNATIVES = /\s+\/\s+/;

function alternatives(s: string): string[] {
  return s.split(ALTERNATIVES).map((p) => p.trim()).filter((p) => p !== '');
}

function uniqueArabic(xs: string[]): string[] {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const key = normalizeArabic(x);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function unique(xs: string[]): string[] {
  return [...new Set(xs)];
}

interface Forms {
  /** The base text's Arabic (alternatives split). */
  base: string[];
  /** Arabic addressed to a man / to a woman (the base when the text is not gendered). */
  m: string[];
  f: string[];
  /** Base plus both gender forms, for exercises that cannot ask for one gender (listen_type). */
  all: string[];
  /** Hebrew transliterations of every form. */
  translit: string[];
  gendered: boolean;
}

function formsOf(text: ArText): Forms {
  const base = uniqueArabic(alternatives(text.ar));
  if (!text.byGender) {
    return { base, m: base, f: base, all: base, translit: unique(alternatives(text.heTranslit)), gendered: false };
  }
  const m = resolveGender(text, 'm');
  const f = resolveGender(text, 'f');
  const mAr = uniqueArabic(alternatives(m.ar));
  const fAr = uniqueArabic(alternatives(f.ar));
  return {
    base,
    m: mAr,
    f: fAr,
    all: uniqueArabic([...base, ...mAr, ...fAr]),
    translit: unique([...alternatives(m.heTranslit), ...alternatives(f.heTranslit)]),
    gendered: true,
  };
}

const BLANK = '___';

function usable(forms: Forms[]): boolean {
  const all = forms.flatMap((f) => f.all);
  return all.length > 0 && all.every((a) => !a.includes(BLANK));
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter((w) => w !== '').length;
}

/** Words of an answer, punctuation not counted as a word. */
function answerWords(s: string): number {
  return s.replace(/[.,!?؟،:;"()\-–—]/g, ' ').split(/\s+/).filter((w) => w !== '').length;
}

/**
 * How many lexicon items the learner has to recall to produce `ar`: the matched items (grammar left out) laid over the
 * answer longest first, each taken only when none of its words is already covered. A chunk counts once, its words not again.
 */
function recallItems(ar: string, lexicon: Record<string, LexiconItem>): number {
  const matched = [...constituentMatches(ar, lexicon)]
    .filter(([id]) => lexicon[id]?.kind !== 'grammar')
    .map(([, tokens]) => tokens)
    .sort((a, b) => b.size - a.size);
  const covered = new Set<number>();
  let n = 0;
  for (const tokens of matched) {
    if ([...tokens].some((k) => covered.has(k))) continue;
    tokens.forEach((k) => covered.add(k));
    n++;
  }
  return n;
}

/** True when any form of `texts` (alternatives, both genders) is a long answer (`LONG_ANSWER`). */
export function isLongAnswer(texts: readonly ArText[], lexicon: Record<string, LexiconItem>): boolean {
  return texts
    .flatMap((t) => formsOf(t).all)
    .some((ar) => answerWords(ar) > LONG_ANSWER.words || recallItems(ar, lexicon) > LONG_ANSWER.items);
}

function withExplain(explainHe: string | undefined): { explainHe?: string } {
  return explainHe === undefined ? {} : { explainHe };
}

// ---- optional subject pronoun --------------------------------------------------------------------

interface Pronoun {
  ar: string;
  translit: string;
}

const P = {
  ana: { ar: 'أنا', translit: 'אַנַא' },
  inta: { ar: 'إنتَ', translit: 'אִנְתֶה' },
  inti: { ar: 'إنتِ', translit: 'אִנְתִ' },
  huwwe: { ar: 'هو', translit: 'הֻוֶּה' },
  hiyye: { ar: 'هي', translit: 'הִיֶּה' },
  ihna: { ar: 'إحنا', translit: 'אִחְנַא' },
  intu: { ar: 'إنتو', translit: 'אִנְתוּ' },
  humme: { ar: 'هم', translit: 'הֻמֶּה' },
} as const satisfies Record<string, Pronoun>;

/** Hebrew subject pronoun -> the Levantine pronouns a typed answer may start with. */
const PRONOUN_OF: Record<string, Pronoun[]> = {
  אני: [P.ana],
  אתה: [P.inta, P.inti],
  את: [P.inta, P.inti],
  הוא: [P.huwwe],
  היא: [P.hiyye],
  אנחנו: [P.ihna],
  אתם: [P.intu],
  אתן: [P.intu],
  הם: [P.humme],
  הן: [P.humme],
};

const NIQQUD = /[֑-ׇ]/g;
const ALL_PRONOUNS: Pronoun[] = Object.values(P);
// The MSA forms are not accepted as a prefix; they only stop us from doubling an answer that already starts with one.
const ARABIC_PRONOUN_WORDS = new Set([...ALL_PRONOUNS.map((p) => normalizeArabic(p.ar)), 'نحن', 'انتم', 'هن']);
const TRANSLIT_PRONOUN_WORDS = new Set(ALL_PRONOUNS.map((p) => p.translit.replace(NIQQUD, '')));

/** Pronouns the prompt opens with (`{a|b}` gender markup read as its alternatives), or []. */
function leadingPronouns(promptHe: string): Pronoun[] {
  const s = promptHe.trimStart();
  const group = /^\{([^}]*)\}/.exec(s);
  const candidates = group ? group[1]!.split('|') : [s.split(/[\s,.?!:;]/)[0] ?? ''];
  return [...new Set(candidates.flatMap((c) => PRONOUN_OF[c.trim()] ?? []))];
}

/** `xs` plus each entry prefixed with every pronoun, unless the entry already starts with one. */
function withPronouns(
  xs: string[],
  pronouns: Pronoun[],
  pick: (p: Pronoun) => string,
  known: Set<string>,
  norm: (w: string) => string,
): string[] {
  if (pronouns.length === 0) return xs;
  const extra = xs.flatMap((x) => {
    const first = x.trim().split(/\s+/)[0] ?? '';
    return known.has(norm(first)) ? [] : pronouns.map((p) => `${pick(p)} ${x}`);
  });
  return [...xs, ...extra];
}

// ---- the transforms ------------------------------------------------------------------------------

/** type_ar from a Hebrew prompt and the Arabic texts that answer it; `undefined` when that is not derivable. */
function typeArFrom(promptHe: string, texts: ArText[], explainHe: string | undefined): Of<'type_ar'> | undefined {
  const forms = texts.map(formsOf);
  if (!usable(forms)) return undefined;
  const pronouns = leadingPronouns(promptHe);
  const ar = (xs: string[]) => uniqueArabic(withPronouns(xs, pronouns, (p) => p.ar, ARABIC_PRONOUN_WORDS, normalizeArabic));
  const answers = ar(forms.flatMap((f) => f.base));
  const translit = unique(
    withPronouns(
      forms.flatMap((f) => f.translit),
      pronouns,
      (p) => p.translit,
      TRANSLIT_PRONOUN_WORDS,
      (w) => w.replace(NIQQUD, ''),
    ),
  );
  return {
    kind: 'type_ar',
    ...withExplain(explainHe),
    promptHe,
    answers,
    ...(forms.some((f) => f.gendered)
      ? { answersByGender: { m: ar(forms.flatMap((f) => f.m)), f: ar(forms.flatMap((f) => f.f)) } }
      : {}),
    ...(translit.length > 0 ? { answersTranslit: translit } : {}),
  };
}

function translateSelectToTypeAr(ex: Of<'translate_select'>, ctx: TransformContext): Exercise | undefined {
  const correct = ex.options[ex.answer];
  if (!correct || isLongAnswer([correct], ctx.lexicon)) return undefined;
  const t = typeArFrom(ex.promptHe, [correct], ex.explainHe);
  // The option is the answer the feedback sheet shows and plays (AUD-01).
  return t && withAnswerText(t, correct);
}

function tileBuildToTypeAr(ex: Of<'tile_build'>, ctx: TransformContext): Exercise | undefined {
  const texts = [ex.answer, ...(ex.alsoAccept ?? [])];
  if (isLongAnswer(texts, ctx.lexicon)) return undefined;
  const t = typeArFrom(ex.promptHe, texts, ex.explainHe);
  return t && withAnswerText(t, ex.answer);
}

function listenSelectToListenType(ex: Of<'listen_select'>, ctx: TransformContext): Exercise | undefined {
  const text = typeof ex.prompt === 'string' ? ctx.lexicon[ex.prompt]?.text : ex.prompt;
  if (!text) return undefined;
  const forms = formsOf(text);
  if (!usable([forms]) || forms.all.some((a) => wordCount(a) > LISTEN_TYPE_MAX_WORDS)) return undefined;
  // What the audio means is the option the learner would have picked: the dictation shows it after the check, as an
  // authored one does (Ben's report on u21.l11, 2026-12-19: a transformed dictation showed no translation).
  const meaningHe = ex.options[ex.answer]?.trim();
  return {
    kind: 'listen_type',
    ...withExplain(ex.explainHe),
    audio: ex.prompt,
    answers: forms.all,
    ...(forms.translit.length > 0 ? { answersTranslit: forms.translit } : {}),
    ...(meaningHe ? { meaningHe } : {}),
  };
}

function halveDistractors(ex: Of<'tile_build'>): Exercise {
  const keep = Math.ceil(ex.distractors.length / 2);
  return keep === ex.distractors.length ? ex : { ...ex, distractors: ex.distractors.slice(0, keep) };
}

function transformKind(ex: Exercise, levels: Record<Skill, ChallengeLevel>, ctx: TransformContext, keepChoice: boolean): Exercise {
  switch (ex.kind) {
    case 'translate_select':
      return !keepChoice && levels.recognition >= TRANSFORM_LEVELS.translateToTyping ? (translateSelectToTypeAr(ex, ctx) ?? ex) : ex;
    case 'listen_select':
      return !keepChoice && levels.listening >= TRANSFORM_LEVELS.listenToDictation ? (listenSelectToListenType(ex, ctx) ?? ex) : ex;
    case 'tile_build': {
      if (!keepChoice && levels.production >= TRANSFORM_LEVELS.tileToTyping) {
        const typed = tileBuildToTypeAr(ex, ctx);
        if (typed) return typed;
      }
      return levels.production >= TRANSFORM_LEVELS.halveDistractors ? halveDistractors(ex) : ex;
    }
    default:
      return ex;
  }
}

/** Options of `transformExercise`. */
export interface TransformOptions {
  /**
   * Keep a choice a choice: a `translate_select` / `listen_select` is not turned into typing and a `tile_build` keeps its
   * tiles (they may still be halved). Set where the learner picks a new word of the lesson (`transformLesson`).
   */
  keepChoice?: boolean;
}

/**
 * Re-present `ex` for the learner's current challenge levels. Level 0 everywhere returns the same object.
 * `ui.hideSlowAudio` is decided from the original kind, so it also applies to a listen_select that stays a choice.
 */
export function transformExercise(
  ex: Exercise,
  levels: Record<Skill, ChallengeLevel>,
  ctx: TransformContext,
  opts?: TransformOptions,
): TransformResult {
  return {
    exercise: transformKind(ex, levels, ctx, opts?.keepChoice === true),
    ui: {
      hideSlowAudio:
        levels.listening >= TRANSFORM_LEVELS.hideSlowAudio && (ex.kind === 'listen_select' || ex.kind === 'listen_type'),
    },
  };
}

// ---- a new word is picked, not typed (Ben, 2026-11-27, 2026-12-27) --------------------------------------------------------

/**
 * The kinds where the learner picks the Arabic, or its meaning, among what is on screen: the validator's SELECTION_KINDS
 * (docs/05 §3, tools/validate-content). A dialogue picks in its `select` and `tile_build` lines.
 */
const PICK_KINDS: ReadonlySet<Exercise['kind']> = new Set([
  'listen_select',
  'read_select',
  'translate_select',
  'what_would_you_say',
  'fill_gap',
  'match_pairs',
  'tile_build_he',
  'tile_build',
]);

/** Every Arabic form of `t`: both genders, each side of an "A / B" text. */
function arabicForms(t: ArText): string[] {
  return allForms(t).flatMap((f) => {
    const alts = slashAlternatives(f.ar);
    return alts.length > 0 ? alts : [f.ar];
  });
}

/** The Arabic the learner picks in `ex` (its answer, prompt, pairs or picking lines), with the item ids it names. */
function pickedArabic(ex: Exercise, lexicon: Record<string, LexiconItem>): { texts: string[]; ids: ItemId[] } {
  const ofPrompt = (p: ArText | string) => {
    if (typeof p !== 'string') return { texts: arabicForms(p), ids: [] };
    const item = lexicon[p];
    return { texts: item ? arabicForms(item.text) : [], ids: [p] };
  };
  const ofTexts = (ts: (ArText | undefined)[]) => ({ texts: ts.flatMap((t) => (t ? arabicForms(t) : [])), ids: [] });
  switch (ex.kind) {
    case 'listen_select':
      return ofPrompt(ex.prompt);
    case 'read_select':
    case 'tile_build_he':
      return ofTexts([ex.prompt]);
    case 'translate_select':
    case 'what_would_you_say':
      return ofTexts([ex.options[ex.answer]]);
    case 'fill_gap': {
      const option = ex.options[ex.answer];
      return { texts: [...arabicForms(ex.sentence), ...(option ? [option] : [])], ids: [] };
    }
    case 'match_pairs':
      return ofTexts(ex.pairs.map((p) => p.ar));
    case 'tile_build':
      return ofTexts([ex.answer, ...(ex.alsoAccept ?? [])]);
    case 'dialogue':
      return ofTexts(ex.lines.filter((l) => l.userTask === 'select' || l.userTask === 'tile_build').map((l) => l.text));
    default:
      return { texts: [], ids: [] };
  }
}

/** The items of `newIds` that `texts` have: as a whole text, or inside a sentence. */
export function newItemsIn(texts: readonly string[], newIds: ReadonlySet<ItemId>, lexicon: Record<string, LexiconItem>): ItemId[] {
  const found = new Set<ItemId>(itemsForArabic(texts, lexicon));
  for (const t of texts) for (const id of constituentMatches(t, lexicon).keys()) found.add(id);
  return [...found].filter((id) => newIds.has(id));
}

/** The words and chunks among a lesson's `newItems`: grammar items and frames are patterns, not something to type. */
export function newWordIds(newItems: readonly ItemId[] | undefined, lexicon: Record<string, LexiconItem>): ReadonlySet<ItemId> {
  return new Set(
    (newItems ?? []).filter((id) => {
      const kind = lexicon[id]?.kind;
      return kind === 'word' || kind === 'chunk';
    }),
  );
}

/** The items of `newIds` the learner picks in `ex` (by id, by the whole text, or inside a sentence). */
function pickedNewItems(ex: Exercise, newIds: ReadonlySet<ItemId>, lexicon: Record<string, LexiconItem>): ItemId[] {
  if (!PICK_KINDS.has(ex.kind) && ex.kind !== 'dialogue') return [];
  const { texts, ids } = pickedArabic(ex, lexicon);
  return [...new Set([...ids.filter((id) => newIds.has(id)), ...newItemsIn(texts, newIds, lexicon)])];
}

/** `transformLesson`'s context: the lexicon, and the new items of the lesson being played. */
export interface LessonTransformContext extends TransformContext {
  /** The lesson's `newItems`; its words and chunks are picked, never typed. */
  newItems?: readonly ItemId[];
}

/**
 * `transformExercise` over a lesson's exercises, keeping Ben's rule: a word or chunk the lesson introduces (`ctx.newItems`)
 * is not typed in that lesson. An exercise where the learner picks one keeps its choice or its tiles (`keepChoice`) at
 * every challenge level. Ben first asked that a new word be picked before it is typed (2026-11-27), and on 2026-12-27
 * that it not be typed at all in the lesson that teaches it: a second `listen_select` of the word used to become a
 * dictation. What the lesson itself authors as typing is handled by `NewWordTyping` (engine/new-word-typing).
 */
export function transformLesson(
  exercises: readonly Exercise[],
  levels: Record<Skill, ChallengeLevel>,
  ctx: LessonTransformContext,
): TransformResult[] {
  const newIds = newWordIds(ctx.newItems, ctx.lexicon);
  return exercises.map((ex) =>
    transformExercise(ex, levels, ctx, { keepChoice: newIds.size > 0 && pickedNewItems(ex, newIds, ctx.lexicon).length > 0 }),
  );
}
