import type { Exercise, Gender, GlossSpan, LexiconItem } from '@app/content-schema';
import { normalizeArabic } from '../answer-match/arabic';
import { normalizeTranslit } from '../answer-match/translit';
import { resolveGender } from '../engine/answers';
import { constituentMatches } from '../engine/constituents';
import { kindTraits, kindsWhere } from '../engine/kinds';
import { heG } from './gendered';
import {
  arabicTokenSpans,
  itemHeForForm,
  lexiconItemForms,
  lookupHebrewGloss,
  lookupHomographGlosses,
  lookupWordGloss,
  normalizeGlossHe,
  type GlossConceal,
  type WordGloss,
} from './word-gloss';

/**
 * Tap-to-gloss in context (ADR 0020). A tap on a word of a sentence shows the phrase it belongs to and what that
 * phrase means in this sentence, and the word's own meaning:
 *  1. an authored span (`ArText.glosses`) containing the word;
 *  2. else the longest introduced lexicon `chunk` of two or more words found in the sentence (`constituentMatches`);
 *  3. the word itself (`lookupWordGloss`, or every meaning of a homograph).
 * A tap on a Hebrew prompt word opens only Arabic that occurs in the exercise's own answer.
 *
 * In the exercises of `HINT_KINDS`, before the check, a gloss that is the expected answer or a phrase is a *hint*
 * (§2): it is returned with `hint: true` (nothing is concealed) and the player offers it as one. Elsewhere the old
 * concealment applies and nothing is a hint.
 */

export interface PhraseGloss {
  /** The Arabic words of the phrase, as written in the sentence. */
  ar: string;
  /** What the phrase means in this sentence (learner-gender markup resolved). */
  he: string;
  heTranslit?: string;
  /** The lexicon chunk it came from; absent for an authored span. */
  itemId?: string;
}

export interface TapGloss {
  /** The phrase the tapped word belongs to in this sentence. */
  phrase?: PhraseGloss;
  /** The tapped word's own meaning(s): one, or every meaning of a homograph. */
  words: WordGloss[];
  /** Indices (into the `words` the caller passed) of the words the phrase covers, inclusive. Only with `phrase`. */
  span?: { from: number; to: number };
  /** Showing it before the check is a hint (ADR 0020 §2). */
  hint: boolean;
}

/**
 * How a gloss can be a hint in an exercise (ADR 0020 §2, §5), before the answer is checked:
 *  - `exercise`: recognition. A gloss that gives the answer or a phrase away is a hint for the whole exercise.
 *  - `items`: production. Every Arabic a tap on the Hebrew prompt shows is a hint that costs the items it showed.
 *  - `none`: nothing is a hint (cards, stories, speaking a shown text, and everything after the check).
 */
export type GlossHintMode = 'none' | 'exercise' | 'items';

/** The exercises in which a gloss can be a hint (either mode). */
export const HINT_KINDS: ReadonlySet<Exercise['kind']> = kindsWhere('glossHint', (h) => h !== null);

export function glossHintMode(kind: Exercise['kind'] | undefined, answered: boolean): GlossHintMode {
  if (answered || kind === undefined) return 'none';
  return kindTraits(kind).glossHint ?? 'none';
}

/** True when a gloss in `kind` can be a hint now (`glossHintMode` is not `none`). */
export function glossHintable(kind: Exercise['kind'] | undefined, answered: boolean): boolean {
  return glossHintMode(kind, answered) !== 'none';
}

/** Hebrew preposition letters (ב ל מ) and the Arabic prepositions written as a word of their own that they stand for. */
const HE_PREP = /^[בלמ]/;
const AR_PREPS: ReadonlySet<string> = new Set(['من', 'ل', 'في', 'ع', 'على', 'عن', 'مع', 'الى', 'لل']);

/** Hebrew letters a word may carry in front (ו ה ב ל מ ש כ): "ופתאום" is "פתאום" after ו, "השעה" is "שעה" after ה. */
const HE_PREFIX = /^[והבלמשכ]/;

/** The tapped Hebrew word, then the word with one or two prefix letters taken off (at least 3 letters left), in that order. */
function hebrewVariants(word: string): string[] {
  const out = [word];
  let w = word;
  for (let k = 0; k < 2 && HE_PREFIX.test(w) && w.length - 1 >= 3; k++) {
    w = w.slice(1);
    out.push(w);
  }
  return out;
}

/** An Arabic word (normalized), then without a leading و / ف ("and"), then also without ال, for a word written with a clitic. */
function arabicVariants(word: string): string[] {
  const out = [word];
  const add = (w: string) => {
    if (w.length >= 2 && !out.includes(w)) out.push(w);
  };
  const noAnd = /^[وف]/.test(word) ? word.slice(1) : word;
  add(noAnd);
  if (noAnd.startsWith('ال')) add(noAnd.slice(2));
  return out;
}

interface Common {
  lexicon: Record<string, LexiconItem>;
  /** Item ids the learner has already met (see `introducedIdsAt`). */
  introducedIds: ReadonlySet<string>;
  gender?: Gender;
  /** Lesson ids in course order, to list homograph meanings in the order they were taught. */
  lessonOrder?: readonly string[];
  /** The exercise's expected answer (`glossConcealFor`); empty after the check. */
  conceal?: GlossConceal;
  /** `glossHintable(...)`: give what `conceal` would hide, flagged as a hint. */
  hintable?: boolean;
}

const EMPTY: GlossConceal = { meanings: [], translits: [] };

/** True when `g` shows something the exercise's answer conceals (its meaning, Arabic or transliteration). */
function reveals(g: { he: string; ar: string; heTranslit?: string }, conceal: GlossConceal, gender: Gender): boolean {
  const he = normalizeGlossHe(g.he);
  if (he && conceal.meanings.some((m) => normalizeGlossHe(heG(m, gender)) === he)) return true;
  const ar = normalizeArabic(g.ar);
  if (ar && (conceal.arabic ?? []).some((a) => normalizeArabic(heG(a, gender)) === ar)) return true;
  const tr = g.heTranslit ? normalizeTranslit(g.heTranslit) : '';
  return tr.length > 0 && conceal.translits.some((t) => normalizeTranslit(heG(t, gender)) === tr);
}

/** The phrase translit is dropped when it is the transliteration the learner must type (non-hint concealment). */
function withoutConcealedTranslit<T extends { heTranslit?: string }>(g: T, conceal: GlossConceal, gender: Gender): T {
  if (!g.heTranslit) return g;
  const tr = normalizeTranslit(g.heTranslit);
  const hide = conceal.translits.some((t) => {
    const n = normalizeTranslit(heG(t, gender));
    return n.length > 0 && n === tr;
  });
  return hide ? { ...g, heTranslit: undefined } : g;
}

const QUESTION_END = /[?؟]\s*$/u;

/**
 * A one-word chunk that is a question (بتشتغل؟ "do you work?") glosses a word only where the sentence asks it: in
 * "كلّ العيلة بتشتغل!" the same spelling is "(she) works" (Ben's report 2026-10-27, u12.l8).
 */
function questionChunkOutOfPlace(g: WordGloss, sentenceAsks: boolean, lexicon: Record<string, LexiconItem>): boolean {
  const item = lexicon[g.itemId];
  if (!item || item.kind !== 'chunk' || sentenceAsks) return false;
  return QUESTION_END.test(item.text.ar);
}

/** The meanings of one tapped Arabic word: the unambiguous one, else every meaning of a homograph. */
function wordMeanings(token: string, args: Common, conceal: GlossConceal, sentenceAsks = true): WordGloss[] {
  const gender = args.gender ?? 'm';
  const fits = (g: WordGloss) => !questionChunkOutOfPlace(g, sentenceAsks, args.lexicon);
  // The word as written, then its stem without و / ف / ال (وفجأة is فجأة after "and"), shown as written in the sentence.
  const asWritten = normWord(token);
  for (const variant of arabicVariants(asWritten)) {
    const one = lookupWordGloss({ token: variant, lexicon: args.lexicon, introducedIds: args.introducedIds, gender, conceal });
    if (one && fits(one)) return [variant === asWritten ? one : { ...one, ar: token.replace(/[.,!?؟،]+$/u, '') }];
    const many = lookupHomographGlosses({ token: variant, lexicon: args.lexicon, introducedIds: args.introducedIds, lessonOrder: args.lessonOrder, gender, conceal }).filter(fits);
    if (many.length > 0) return many;
  }
  return [];
}

const normWord = (w: string): string => normalizeArabic(w).trim();

/** The authored span containing word `index` of `words`: the first span whose words occur there, contiguously. */
function authoredSpan(words: readonly string[], index: number, spans: readonly GlossSpan[]): { span: GlossSpan; from: number; to: number } | undefined {
  const norm = words.map(normWord);
  for (const span of spans) {
    const target = span.ar.split(/\s+/).map(normWord).filter(Boolean);
    if (target.length === 0) continue;
    for (let from = Math.max(0, index - target.length + 1); from <= index; from++) {
      if (from + target.length > norm.length) break;
      if (target.every((t, k) => norm[from + k] === t)) return { span, from, to: from + target.length - 1 };
    }
  }
  return undefined;
}

/** Raw word index (into `words`) of each token of `words.join(' ')` (`arabicTokenSpans`). */
function tokenWordIndex(words: readonly string[]): { text: string; wordOf: number[] } {
  const text = words.join(' ');
  const starts: number[] = [];
  let at = 0;
  for (const w of words) {
    starts.push(at);
    at += w.length + 1;
  }
  const wordOf = arabicTokenSpans(text).map((t) => {
    let i = starts.length - 1;
    while (i > 0 && starts[i]! > t.start) i--;
    return i;
  });
  return { text, wordOf };
}

/** Introduced lexicon items found in `words`, each with the range of raw words it covers (contiguous only). */
function lexiconRuns(words: readonly string[], args: Common, kinds: ReadonlySet<string>): { item: LexiconItem; from: number; to: number }[] {
  const { text, wordOf } = tokenWordIndex(words);
  const out: { item: LexiconItem; from: number; to: number }[] = [];
  for (const [id, tokens] of constituentMatches(text, args.lexicon)) {
    const item = args.lexicon[id];
    if (!item || !kinds.has(item.kind) || !args.introducedIds.has(id)) continue;
    const covered = [...new Set([...tokens].map((k) => wordOf[k]!))].sort((a, b) => a - b);
    const from = covered[0]!;
    const to = covered[covered.length - 1]!;
    if (to - from + 1 !== covered.length) continue; // a frame with a wildcard: not a phrase of its own
    out.push({ item, from, to });
  }
  // `constituentMatches` leaves out a one-word chunk (it would match too much as a sentence constituent); a tap is
  // about one word, so every word and chunk spelled as a whole word counts here.
  const single = singleWordIndex(args.lexicon);
  words.forEach((w, i) => {
    // The spelling as written first; a word with a clitic (وفجأة) falls back to its stem only when that finds nothing.
    for (const variant of arabicVariants(normWord(w))) {
      const items = (single.get(variant) ?? []).filter((item) => kinds.has(item.kind) && args.introducedIds.has(item.id));
      if (items.length === 0) continue;
      for (const item of items) if (!out.some((r) => r.item.id === item.id && r.from === i && r.to === i)) out.push({ item, from: i, to: i });
      break;
    }
  });
  return out;
}

const singleCache = new WeakMap<object, Map<string, LexiconItem[]>>();

/** normalized one-word spelling -> the words and chunks spelled so (any form; cached per lexicon object). */
function singleWordIndex(lexicon: Record<string, LexiconItem>): Map<string, LexiconItem[]> {
  let idx = singleCache.get(lexicon);
  if (!idx) {
    idx = new Map();
    for (const item of Object.values(lexicon)) {
      if (item.kind !== 'word' && item.kind !== 'chunk') continue;
      for (const form of lexiconItemForms(item, 'm')) {
        for (const alt of form.ar.split('/')) {
          const key = normWord(alt);
          if (!key || key.includes(' ')) continue;
          const list = idx.get(key) ?? [];
          if (!list.includes(item)) list.push(item);
          idx.set(key, list);
        }
      }
    }
    singleCache.set(lexicon, idx);
  }
  return idx;
}

const CHUNKS = new Set(['chunk']);
const WORDS_AND_CHUNKS = new Set(['word', 'chunk']);

/** The item's transliteration when the phrase is spelled as one of its forms (else none: it would not match). */
function translitOf(item: LexiconItem, ar: string, gender: Gender): string | undefined {
  const key = normalizeArabic(ar);
  const forms = [resolveGender(item.text, gender), resolveGender(item.text, 'm'), resolveGender(item.text, 'f')];
  const hit = forms.find((f) => normalizeArabic(f.ar) === key);
  return hit?.heTranslit.trim() ? hit.heTranslit : undefined;
}

/** The longest introduced chunk of two or more words containing word `index`; ties with different meanings give none. */
function lexiconPhrase(words: readonly string[], index: number, args: Common): { phrase: PhraseGloss; from: number; to: number } | undefined {
  const gender = args.gender ?? 'm';
  const runs = lexiconRuns(words, args, CHUNKS).filter((r) => r.to > r.from && r.from <= index && index <= r.to);
  if (runs.length === 0) return undefined;
  const longest = Math.max(...runs.map((r) => r.to - r.from));
  const best = runs.filter((r) => r.to - r.from === longest);
  const meanings = new Set(best.map((r) => normalizeGlossHe(heG(r.item.he[0] ?? '', gender))));
  if (meanings.size !== 1) return undefined;
  const run = best[0]!;
  const ar = words.slice(run.from, run.to + 1).join(' ');
  const he = itemHeForForm(run.item, ar, gender);
  if (!he) return undefined;
  return { phrase: { ar, he, heTranslit: translitOf(run.item, ar, gender), itemId: run.item.id }, from: run.from, to: run.to };
}

/**
 * The gloss of word `index` of an Arabic sentence (`words`: the whitespace-separated words on screen). Undefined when
 * neither a phrase nor the word has a meaning.
 */
export function arabicTapGloss(args: Common & { words: readonly string[]; index: number; spans?: readonly GlossSpan[] }): TapGloss | undefined {
  const gender = args.gender ?? 'm';
  const token = args.words[args.index];
  if (token === undefined) return undefined;
  const conceal = args.conceal ?? EMPTY;
  const hintable = args.hintable === true;
  // A hint gives what the concealment would hide: look it up unconcealed, then flag it.
  const words = wordMeanings(token, args, hintable ? EMPTY : conceal, QUESTION_END.test(args.words.join(' ')));
  const authored = authoredSpan(args.words, args.index, args.spans ?? []);
  const found = authored
    ? { phrase: { ar: args.words.slice(authored.from, authored.to + 1).join(' '), he: heG(authored.span.he, gender).trim() } as PhraseGloss, from: authored.from, to: authored.to }
    : lexiconPhrase(args.words, args.index, args);
  let phrase = found?.phrase;
  if (phrase && !hintable) {
    // Outside a hint, a phrase that is the concealed answer is not shown (its translit alone may be dropped).
    if (reveals({ he: phrase.he, ar: phrase.ar }, { ...conceal, translits: [] }, gender)) phrase = undefined;
    else phrase = withoutConcealedTranslit(phrase, conceal, gender);
  }
  // A one-word authored span is this word's meaning in this sentence: it replaces the dictionary meaning.
  if (phrase && found && found.from === found.to) {
    const word: WordGloss = { itemId: 'span', he: phrase.he, ar: phrase.ar, heTranslit: words[0]?.heTranslit };
    return { words: [word], hint: hintable && reveals(word, conceal, gender) };
  }
  if (!phrase && words.length === 0) return undefined;
  const hint = hintable && (!!phrase || words.some((w) => reveals(w, conceal, gender)));
  return phrase && found ? { phrase, words, span: { from: found.from, to: found.to }, hint } : { words, hint };
}

/**
 * The gloss of word `index` of a Hebrew prompt (`words`: its words with punctuation stripped, '' allowed) whose Arabic
 * the exercise knows (`answerArabic`). Only items occurring in that Arabic are candidates; the one whose Hebrew occurs
 * around the tapped word wins. Without `answerArabic` the exact-meaning lookup of the whole lexicon is used.
 */
export function hebrewTapGloss(
  args: Common & {
    words: readonly string[];
    index: number;
    answerArabic: readonly string[];
    /** `items` (production, ADR 0020 §5): every Arabic shown is a hint. When given, it decides instead of `hintable`. */
    hintMode?: GlossHintMode;
  },
): TapGloss | undefined {
  const gender = args.gender ?? 'm';
  const token = args.words[args.index] ?? '';
  const key = normalizeGlossHe(token);
  if (!key) return undefined;
  const conceal = args.conceal ?? EMPTY;
  const itemsMode = args.hintMode === 'items';
  const hintable = args.hintMode === undefined ? args.hintable === true : args.hintMode !== 'none';
  if (args.answerArabic.length === 0) {
    const one = lookupHebrewGloss({ token, lexicon: args.lexicon, introducedIds: args.introducedIds, gender, conceal: hintable ? EMPTY : conceal });
    if (!one) return undefined;
    return { words: [one], hint: hintable && reveals(one, conceal, gender) };
  }
  const prompt = args.words.map((w) => normalizeGlossHe(w));
  // A prompt word equals a form word as written or after its prefix letters (ופתאום ~ פתאום); an exact match scores higher.
  const same = (promptWord: string | undefined, formWord: string | undefined): boolean =>
    promptWord !== undefined && formWord !== undefined && hebrewVariants(promptWord).includes(formWord);
  const keys = hebrewVariants(key);
  type Cand = { item: LexiconItem; ar: string; arWords: number; score: number; from: number; to: number; exact: boolean; before?: string };
  const cands: Cand[] = [];
  for (const answer of args.answerArabic) {
    const arWords = answer.split(/\s+/).filter(Boolean);
    for (const run of lexiconRuns(arWords, args, WORDS_AND_CHUNKS)) {
      let best: { score: number; from: number; to: number; exact: boolean } | undefined;
      for (const h of run.item.he) {
        const form = normalizeGlossHe(heG(h, gender)).split(' ').filter(Boolean);
        form.forEach((w, k) => {
          if (!keys.includes(w)) return;
          // The run of form words that lines up with the prompt around the tapped word.
          let left = 0;
          while (k - left - 1 >= 0 && same(prompt[args.index - left - 1], form[k - left - 1])) left++;
          let right = 0;
          while (k + right + 1 < form.length && same(prompt[args.index + right + 1], form[k + right + 1])) right++;
          const score = 2 * (left + right + 1) + (w === key ? 1 : 0);
          if (!best || score > best.score) best = { score, from: args.index - left, to: args.index + right, exact: w === key };
        });
      }
      if (best) {
        const ar = arWords.slice(run.from, run.to + 1).join(' ').replace(/[.,!?؟،]+$/u, '');
        const before = run.from > 0 ? arWords[run.from - 1] : undefined;
        cands.push({ item: run.item, ar, arWords: run.to - run.from + 1, ...best, ...(before ? { before } : {}) });
      }
    }
  }
  if (cands.length === 0) return undefined;
  const top = Math.max(...cands.map((c) => c.score));
  const best = cands.filter((c) => c.score === top);
  if (new Set(best.map((c) => normalizeArabic(c.ar))).size !== 1) return undefined;
  const pick = best.find((c) => c.item.kind === 'chunk') ?? best[0]!;
  const he = itemHeForForm(pick.item, pick.ar, gender);
  if (!he) return undefined;
  // A Hebrew preposition letter (לחלב) that the Arabic says as its own word (من الحليب) comes with the hint, or the
  // hint leaves the preposition out (report u32.l4, 2026-11-20: "אלרגיה לחלב" showed only الحليب).
  const prep = !pick.exact && pick.arWords === 1 && HE_PREP.test(token) && pick.before !== undefined
    && AR_PREPS.has(normalizeArabic(pick.before)) ? pick.before : undefined;
  const ar = prep ? `${prep} ${pick.ar}` : pick.ar;
  const gloss: WordGloss = prep
    ? { itemId: pick.item.id, he: key, ar }
    : { itemId: pick.item.id, he, ar, heTranslit: translitOf(pick.item, pick.ar, gender) };
  const isPhrase = pick.arWords > 1 || prep !== undefined;
  const concealed = reveals(gloss, conceal, gender);
  if (!hintable && concealed) return undefined;
  const shown = hintable ? gloss : withoutConcealedTranslit(gloss, conceal, gender);
  const span = pick.to > pick.from ? { from: pick.from, to: pick.to } : undefined;
  return { words: [shown], ...(span ? { span } : {}), hint: itemsMode || (hintable && (isPhrase || concealed)) };
}

/**
 * The Arabic a Hebrew prompt of `exercise` stands for (ADR 0020 §1): the expected answer of the kinds that ask for
 * Arabic from Hebrew. Empty for the rest (their Hebrew is an option or a meaning, looked up as before).
 */
export function hebrewPromptArabic(exercise: Exercise, gender: Gender): string[] {
  switch (exercise.kind) {
    case 'translate_select':
    case 'what_would_you_say': {
      const o = exercise.options[exercise.answer];
      return o ? [resolveGender(o, gender).ar] : [];
    }
    case 'tile_build':
      return [resolveGender(exercise.answer, gender).ar];
    case 'type_ar':
      return [...(exercise.answersByGender?.[gender] ?? exercise.answers)].slice(0, 1);
    case 'say_he_to_ar':
    case 'speak':
      return [resolveGender(exercise.target, gender).ar];
    case 'fill_gap':
      return [resolveGender(exercise.sentence, gender).ar];
    default:
      return [];
  }
}

/**
 * The items a production hint showed (ADR 0020 §5): the lexicon items of the answer `texts` with a word among the
 * Arabic the hints revealed, plus the items the glosses named. The engine grades them `hard` (`SubmitOptions.hintedItems`).
 */
export function revealedItems(args: {
  texts: readonly string[];
  revealed: readonly { ar: string; itemId?: string }[];
  lexicon: Record<string, LexiconItem>;
}): string[] {
  const out = new Set<string>();
  const shown = new Set<string>();
  for (const r of args.revealed) {
    if (r.itemId && args.lexicon[r.itemId]) out.add(r.itemId);
    for (const w of r.ar.split(/\s+/)) for (const v of arabicVariants(normWord(w))) if (v) shown.add(v);
  }
  if (shown.size === 0) return [...out];
  const single = singleWordIndex(args.lexicon);
  for (const text of args.texts) {
    const words = text.split(/\s+/).filter(Boolean);
    const { wordOf } = tokenWordIndex(words);
    const hit = new Set<number>();
    words.forEach((w, i) => {
      if (arabicVariants(normWord(w)).some((v) => shown.has(v))) hit.add(i);
    });
    for (const [id, tokens] of constituentMatches(text, args.lexicon)) {
      if ([...tokens].some((k) => hit.has(wordOf[k]!))) out.add(id);
    }
    // One-word items (constituent matching leaves out one-word chunks) on a revealed word.
    for (const i of hit) {
      for (const v of arabicVariants(normWord(words[i]!))) {
        const items = single.get(v) ?? [];
        items.forEach((item) => out.add(item.id));
        if (items.length > 0) break;
      }
    }
  }
  return [...out];
}
