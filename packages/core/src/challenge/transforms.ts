import type { ArText, Exercise, LexiconItem } from '@app/content-schema';
import { normalizeArabic } from '../answer-match';
import { resolveGender } from '../engine/answers';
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
  return {
    kind: 'listen_type',
    ...withExplain(ex.explainHe),
    audio: ex.prompt,
    answers: forms.all,
    ...(forms.translit.length > 0 ? { answersTranslit: forms.translit } : {}),
  };
}

function halveDistractors(ex: Of<'tile_build'>): Exercise {
  const keep = Math.ceil(ex.distractors.length / 2);
  return keep === ex.distractors.length ? ex : { ...ex, distractors: ex.distractors.slice(0, keep) };
}

function transformKind(ex: Exercise, levels: Record<Skill, ChallengeLevel>, ctx: TransformContext): Exercise {
  switch (ex.kind) {
    case 'translate_select':
      return levels.recognition >= TRANSFORM_LEVELS.translateToTyping ? (translateSelectToTypeAr(ex, ctx) ?? ex) : ex;
    case 'listen_select':
      return levels.listening >= TRANSFORM_LEVELS.listenToDictation ? (listenSelectToListenType(ex, ctx) ?? ex) : ex;
    case 'tile_build': {
      if (levels.production >= TRANSFORM_LEVELS.tileToTyping) {
        const typed = tileBuildToTypeAr(ex, ctx);
        if (typed) return typed;
      }
      return levels.production >= TRANSFORM_LEVELS.halveDistractors ? halveDistractors(ex) : ex;
    }
    default:
      return ex;
  }
}

/**
 * Re-present `ex` for the learner's current challenge levels. Level 0 everywhere returns the same object.
 * `ui.hideSlowAudio` is decided from the original kind, so it also applies to a listen_select that stays a choice.
 */
export function transformExercise(
  ex: Exercise,
  levels: Record<Skill, ChallengeLevel>,
  ctx: TransformContext,
): TransformResult {
  return {
    exercise: transformKind(ex, levels, ctx),
    ui: {
      hideSlowAudio:
        levels.listening >= TRANSFORM_LEVELS.hideSlowAudio && (ex.kind === 'listen_select' || ex.kind === 'listen_type'),
    },
  };
}
