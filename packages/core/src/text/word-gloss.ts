import type { Exercise, Gender, LexiconItem } from '@app/content-schema';
import { normalizeArabic, normalizeArabicShadda } from '../answer-match/arabic';
import { normalizeTranslit } from '../answer-match/translit';
import { allForms, bothGenders, resolveGender, unitEndOf } from '../engine/answers';
import { slashAlternatives } from '../answer-match/alternatives';
import { heG } from './gendered';
import { HEBREW_MARKS } from './hebrew';

/**
 * Tap-to-gloss for a single Arabic word the learner is reading.
 *
 * A gloss is returned only when exactly one Hebrew meaning is licensed: the token matches a
 * lexicon word or chunk (gender form, accepted spelling, or hear-also), that item is already
 * introduced, and every match agrees on the canonical gloss (`he[0]`). Frames, grammar notes,
 * and MSA contrasts are not matched. Anything ambiguous or unknown yields nothing — never a guess.
 *
 * The full expected answer of an exercise is not returned as a sentence translation. Callers pass
 * `conceal` from `glossConcealFor` so a gloss that *is* that answer (or a transliteration the
 * learner must type) is withheld. Individual known words stay available. Choice options are the
 * exception: `choiceAnswerGloss` still glosses the correct option, so it is not the only plain word.
 */

export interface WordGloss {
  itemId: string;
  /** Canonical Hebrew meaning (`he[0]`), with learner-gender markup resolved. */
  he: string;
  /** Hebrew transliteration of the matched form. Omitted when it would be the typed answer. */
  heTranslit?: string;
  /** Arabic of the matched form. */
  ar: string;
}

export interface GlossConceal {
  /** Canonical glosses that are the full expected answer and must not be shown. */
  meanings: readonly string[];
  /** Transliterations that are the full expected answer. The meaning may still be shown. */
  translits: readonly string[];
  /** Arabic strings that are the full expected answer. A Hebrew tap must not reveal one of these. */
  arabic?: readonly string[];
}

/** Hebrew meaning comparison: niqqud and punctuation stripped, spacing collapsed. ק and כ stay distinct. */
export function normalizeGlossHe(s: string): string {
  return s.replace(HEBREW_MARKS, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

interface Hit {
  id: string;
  kind: 'word' | 'chunk';
  he: string;
  ar: string;
  heTranslit: string;
}

/**
 * One Arabic word of running text, normalized for lexicon matching (`normalizeArabic`), with the character range
 * `[start, end)` of the whitespace-separated raw word it came from. This is the one tokenizer for "which lexicon
 * items occur in this text": the tap-to-gloss lookup (a tapped word is one raw word) and the engine's constituent
 * credit (`engine/constituents`) both go through it.
 */
export interface ArabicToken {
  token: string;
  start: number;
  end: number;
}

export function arabicTokenSpans(text: string): ArabicToken[] {
  const out: ArabicToken[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    for (const token of normalizeArabic(m[0]).split(' ')) if (token) out.push({ token, start, end });
  }
  return out;
}

/** The normalized tokens of `text` (see `arabicTokenSpans`). */
export function arabicTokens(text: string): string[] {
  return arabicTokenSpans(text).map((t) => t.token);
}

/**
 * `arabicTokens` with each shadda kept as a mark (`normalizeArabicShadda`), one entry per token of `arabicTokens(text)`;
 * undefined in the rare case the two do not line up.
 */
export function arabicShaddaTokens(text: string): string[] | undefined {
  const out: string[] = [];
  for (const m of text.matchAll(/\S+/g)) for (const token of normalizeArabicShadda(m[0]).split(' ')) if (token) out.push(token);
  return out.length === arabicTokens(text).length ? out : undefined;
}

/**
 * Every Arabic spelling under which `item` is recognised in running text, in match priority: the form for
 * `gender` (the one on screen wins), then every gender form, accepted spellings, and hear-also variants.
 * `heTranslit` is the transliteration that goes with the spelling.
 */
export function lexiconItemForms(item: LexiconItem, gender: Gender): { ar: string; heTranslit: string }[] {
  const gendered = resolveGender(item.text, gender);
  return [
    { ar: gendered.ar, heTranslit: gendered.heTranslit },
    ...allForms(item.text).map((f) => ({ ar: f.ar, heTranslit: f.heTranslit })),
    ...(item.acceptedVariants ?? []).map((ar) => ({ ar, heTranslit: gendered.heTranslit })),
    ...(item.hearAlso ?? []).map((h) => ({ ar: h.ar, heTranslit: h.heTranslit })),
  ];
}

/**
 * The Hebrew of `item` as glossed for its form `ar`: an item written as two forms with no `byGender` and a `he[0]` split
 * the same way ("شرّفتنا / شرّفتينا" = "תודה שבאת (לגבר) / תודה שבאת (לאישה)") gives the matching part only, so a gloss
 * never shows the other form's meaning beside it (Ben's report 2026-12-01). Otherwise `he[0]`, resolved for `gender`.
 */
export function itemHeForForm(item: LexiconItem, ar: string, gender: Gender): string {
  const he0 = heG(item.he[0] ?? '', gender).trim();
  if (item.text.byGender) return he0;
  const ars = slashAlternatives(item.text.ar);
  const hes = slashAlternatives(he0);
  if (ars.length < 2 || hes.length !== ars.length) return he0;
  const key = normalizeArabic(ar);
  const i = ars.findIndex((a) => normalizeArabic(a) === key);
  return i >= 0 ? hes[i]! : he0;
}

function hitsFor(token: string, lexicon: Record<string, LexiconItem>, gender: Gender): Hit[] {
  const key = normalizeArabic(token);
  if (!key) return [];
  const out: Hit[] = [];
  for (const item of Object.values(lexicon)) {
    if (item.kind !== 'word' && item.kind !== 'chunk') continue;
    const he = heG(item.he[0] ?? '', gender).trim();
    if (!he) continue;
    const matched = lexiconItemForms(item, gender).find((f) => normalizeArabic(f.ar) === key);
    if (matched) out.push({ id: item.id, kind: item.kind, he: itemHeForForm(item, matched.ar, gender), ar: matched.ar, heTranslit: matched.heTranslit });
  }
  return out;
}

export function lookupWordGloss(args: {
  token: string;
  lexicon: Record<string, LexiconItem>;
  /** Item ids the learner has already met (see `introducedIdsAt`). */
  introducedIds: ReadonlySet<string>;
  gender?: Gender;
  conceal?: GlossConceal;
}): WordGloss | undefined {
  const gender = args.gender ?? 'm';
  const hits = hitsFor(args.token, args.lexicon, gender).filter((h) => args.introducedIds.has(h.id));
  if (hits.length === 0) return bothFormsGloss(args);
  const meanings = new Set(hits.map((h) => normalizeGlossHe(h.he)));
  if (meanings.size !== 1) return undefined;
  const heNorm = [...meanings][0]!;
  if (!heNorm) return undefined;
  const blocked = (args.conceal?.meanings ?? []).some((m) => normalizeGlossHe(heG(m, gender)) === heNorm);
  if (blocked) return undefined;
  const hit = hits.find((h) => h.kind === 'word') ?? hits[0]!;
  let heTranslit: string | undefined = hit.heTranslit.trim() ? hit.heTranslit : undefined;
  if (heTranslit) {
    const tr = normalizeTranslit(heTranslit);
    const hide = (args.conceal?.translits ?? []).some((t) => {
      const n = normalizeTranslit(heG(t, gender));
      return n.length > 0 && n === tr;
    });
    if (hide) heTranslit = undefined;
  }
  return { itemId: hit.id, he: hit.he, heTranslit, ar: hit.ar };
}

/**
 * A recognition choice shows both gender forms as one phrase, "masc / fem" (`bothGenders`), which no lexicon text spells
 * that way. Each form is looked up on its own; when every form glosses as the same item, that gloss is returned with
 * the item's two forms (`bothGenders`) as its Arabic and transliteration. Anything else yields nothing.
 */
function bothFormsGloss(args: Parameters<typeof lookupWordGloss>[0]): WordGloss | undefined {
  const parts = slashAlternatives(args.token);
  if (parts.length < 2) return undefined;
  const glosses = parts.map((token) => lookupWordGloss({ ...args, token }));
  const first = glosses[0];
  if (!first || glosses.some((g) => !g || g.itemId !== first.itemId)) return undefined;
  const text = args.lexicon[first.itemId]?.text;
  const both = text?.byGender ? bothGenders(text) : undefined;
  // A transliteration withheld for one form (the typed answer) is withheld for both.
  const heTranslit = glosses.some((g) => g!.heTranslit === undefined) ? undefined : (both?.heTranslit ?? first.heTranslit);
  return { itemId: first.itemId, he: first.he, ar: both?.ar ?? args.token, ...(heTranslit ? { heTranslit } : {}) };
}

/** At most this many meanings of one spelling are listed in the gloss popup. */
export const MAX_HOMOGRAPH_GLOSSES = 3;

/**
 * Homographs: a tapped Arabic word that matches more than one introduced item with a different Hebrew meaning
 * (`كتبت` is both "I wrote" and "she wrote"). `lookupWordGloss` refuses these; this lists every meaning instead, each
 * with the transliteration of its own item, ordered by the lesson that introduced it (`lessonOrder`; ties keep lexicon
 * order) and capped at `MAX_HOMOGRAPH_GLOSSES`. Empty when fewer than two meanings are licensed, so the caller falls
 * back to `lookupWordGloss`. A concealed meaning (the exercise's expected answer) empties the whole list: a partial
 * list would read as the complete set of meanings.
 */
export function lookupHomographGlosses(args: {
  token: string;
  lexicon: Record<string, LexiconItem>;
  introducedIds: ReadonlySet<string>;
  lessonOrder?: readonly string[];
  gender?: Gender;
  conceal?: GlossConceal;
}): WordGloss[] {
  const gender = args.gender ?? 'm';
  const order = args.lessonOrder ?? [];
  const rank = (id: string): number => {
    const at = order.indexOf(args.lexicon[id]?.introducedIn ?? '');
    return at < 0 ? Number.MAX_SAFE_INTEGER : at;
  };
  const hits = hitsFor(args.token, args.lexicon, gender)
    .filter((h) => args.introducedIds.has(h.id))
    .map((h, i) => ({ h, i }))
    .sort((a, b) => rank(a.h.id) - rank(b.h.id) || a.i - b.i)
    .map((x) => x.h);
  const byMeaning = new Map<string, Hit>();
  for (const h of hits) {
    const key = normalizeGlossHe(h.he);
    if (key && !byMeaning.has(key)) byMeaning.set(key, h);
  }
  if (byMeaning.size < 2) return [];
  const concealed = new Set((args.conceal?.meanings ?? []).map((m) => normalizeGlossHe(heG(m, gender))));
  if ([...byMeaning.keys()].some((k) => concealed.has(k))) return [];
  const hiddenTranslits = (args.conceal?.translits ?? []).map((t) => normalizeTranslit(heG(t, gender))).filter(Boolean);
  return [...byMeaning.values()].slice(0, MAX_HOMOGRAPH_GLOSSES).map((h) => {
    const translit = h.heTranslit.trim() ? h.heTranslit : undefined;
    const hide = translit !== undefined && hiddenTranslits.includes(normalizeTranslit(translit));
    return { itemId: h.id, he: h.he, heTranslit: hide ? undefined : translit, ar: h.ar };
  });
}

/**
 * Tap-to-gloss the other way: a Hebrew word the learner already met, showing its Arabic.
 * Only an exact meaning matches (`he` after gender markup), and only when every match is the
 * same Arabic word. The full expected Arabic answer of the current exercise is withheld.
 */
export function lookupHebrewGloss(args: {
  token: string;
  lexicon: Record<string, LexiconItem>;
  introducedIds: ReadonlySet<string>;
  gender?: Gender;
  conceal?: GlossConceal;
}): WordGloss | undefined {
  const gender = args.gender ?? 'm';
  const key = normalizeGlossHe(args.token);
  if (!key) return undefined;
  const hits: Hit[] = [];
  for (const item of Object.values(args.lexicon)) {
    if (item.kind !== 'word' && item.kind !== 'chunk') continue;
    if (!args.introducedIds.has(item.id)) continue;
    const forms = item.he.map((h) => normalizeGlossHe(heG(h, gender))).filter(Boolean);
    if (!forms.includes(key)) continue;
    const he = heG(item.he[0] ?? '', gender).trim();
    if (!he) continue;
    const gendered = resolveGender(item.text, gender);
    hits.push({ id: item.id, kind: item.kind, he, ar: gendered.ar, heTranslit: gendered.heTranslit });
  }
  if (hits.length === 0) return undefined;
  const arabic = new Set(hits.map((h) => normalizeArabic(h.ar)));
  if (arabic.size !== 1) return undefined;
  const hit = hits.find((h) => h.kind === 'word') ?? hits[0]!;
  const arKey = normalizeArabic(hit.ar);
  const blocked = (args.conceal?.arabic ?? []).some((a) => normalizeArabic(heG(a, gender)) === arKey && arKey.length > 0);
  if (blocked) return undefined;
  const heBlocked = (args.conceal?.meanings ?? []).some((m) => normalizeGlossHe(heG(m, gender)) === key);
  if (heBlocked) return undefined;
  return { itemId: hit.id, he: hit.he, heTranslit: hit.heTranslit.trim() ? hit.heTranslit : undefined, ar: hit.ar };
}

/**
 * Gloss for the correct choice itself, built from the exercise rather than the lexicon.
 * Choice lists conceal that string so the prompt cannot be tapped for the answer. Without this,
 * the correct option is the only one with no gloss, which marks it. Distractors stay on the lexicon.
 */
export function choiceAnswerGloss(args: {
  exercise: Exercise | undefined;
  token: string;
  lexicon: Record<string, { text?: { ar: string; heTranslit: string; byGender?: { m?: { ar: string; heTranslit: string }; f?: { ar: string; heTranslit: string } } } }>;
  gender?: Gender;
}): WordGloss | undefined {
  const exercise = args.exercise;
  if (!exercise) return undefined;
  const gender = args.gender ?? 'm';
  if (exercise.kind === 'listen_select' || exercise.kind === 'read_select') {
    const answer = exercise.options[exercise.answer];
    if (!answer || normalizeGlossHe(answer) !== normalizeGlossHe(args.token) || !normalizeGlossHe(args.token)) return undefined;
    const prompt = typeof exercise.prompt === 'string' ? args.lexicon[exercise.prompt]?.text : exercise.prompt;
    if (!prompt) return undefined;
    const resolved = resolveGender(prompt, gender);
    return {
      itemId: typeof exercise.prompt === 'string' ? exercise.prompt : '',
      he: heG(answer, gender),
      ar: resolved.ar,
      heTranslit: resolved.heTranslit.trim() ? resolved.heTranslit : undefined,
    };
  }
  if (exercise.kind === 'translate_select') {
    const opt = exercise.options[exercise.answer];
    if (!opt) return undefined;
    // The option is shown with both gender forms (`bothGenders`, open item I12); the learner's one form still matches.
    const shown = [resolveGender(opt, gender), bothGenders(opt)];
    const resolved = shown.find((t) => !!t.ar && normalizeArabic(t.ar) === normalizeArabic(args.token));
    if (!resolved) return undefined;
    return {
      itemId: '',
      he: heG(exercise.promptHe, gender),
      ar: resolved.ar,
      heTranslit: resolved.heTranslit.trim() ? resolved.heTranslit : undefined,
    };
  }
  return undefined;
}

/**
 * Words and chunks whose intro lesson the learner has finished. `completedLessonIds`: build it with
 * `completedPathLessonIds` (audit UX-01: a path index also counts checkpoint steps and catch-up lessons never played).
 */
export function learnedVocabulary(args: {
  lexicon: Record<string, { id: string; kind: string; introducedIn: string; he: readonly string[] }>;
  completedLessonIds: Iterable<string>;
}): { id: string; introducedIn: string }[] {
  const done = new Set(args.completedLessonIds);
  return Object.values(args.lexicon)
    .filter((item) => (item.kind === 'word' || item.kind === 'chunk') && done.has(item.introducedIn))
    .map((item) => ({ id: item.id, introducedIn: item.introducedIn }));
}

/**
 * Strings that must not be shown as a word gloss because they are the exercise's full expected answer.
 * Production exercises that ask for Hebrew (`tile_build_he`) conceal that meaning. Exercises that ask
 * for a transliteration conceal the transliteration only, so a known word's meaning can still be shown.
 * Choice exercises still list the expected option here so a tap on the prompt does not reveal it, but
 * `choiceAnswerGloss` glosses that same option when it is one of the choices — a missing gloss on only
 * the correct choice would mark the answer.
 */
function arabicForms(text: { ar: string; heTranslit: string; byGender?: { m?: { ar: string; heTranslit: string }; f?: { ar: string; heTranslit: string } } }): string[] {
  return allForms(text).map((f) => f.ar);
}

export function glossConcealFor(exercise: Exercise, gender: Gender): GlossConceal {
  void gender;
  switch (exercise.kind) {
    case 'read_select':
    case 'listen_select': {
      const answer = exercise.options[exercise.answer];
      return { meanings: answer ? [answer] : [], translits: [] };
    }
    case 'tile_build_he':
      return { meanings: [exercise.answerHe], translits: [] };
    case 'type_translit':
      return { meanings: [], translits: [...exercise.answers] };
    case 'type_ar':
    case 'listen_type':
      return {
        meanings: [],
        translits: [...(exercise.answersTranslit ?? [])],
        // Every accepted form, including the per-gender ones (the learner's own gender picks which one is asked for).
        arabic: [
          ...exercise.answers,
          ...(exercise.kind === 'type_ar' ? [...(exercise.answersByGender?.m ?? []), ...(exercise.answersByGender?.f ?? [])] : []),
        ],
      };
    case 'tile_build':
      return { meanings: [], translits: [], arabic: arabicForms(exercise.answer) };
    case 'translate_select':
    case 'what_would_you_say': {
      const opt = exercise.options[exercise.answer];
      return { meanings: [], translits: [], arabic: opt ? arabicForms(opt) : [] };
    }
    case 'speak':
    case 'say_he_to_ar':
      return { meanings: [], translits: [], arabic: arabicForms(exercise.target) };
    default:
      return { meanings: [], translits: [] };
  }
}

const COURSE_LESSON = /^[ur]\d+\.l\d+$/;

/**
 * Lexicon ids introduced by the time the learner is on `exerciseIndex` (authored order).
 * Previous lessons count in full. Items of the current lesson count once their `intro_card`
 * is on screen or already passed. A checkpoint or a unit test counts the whole unit. A review (any other id)
 * counts every item whose `introducedIn` is on the course path.
 *
 * Extension lessons (`extraLessons`, ADR 0035 §3) follow `introducedByLesson`: an extension lesson counts the whole path
 * of its unit and the extension lessons before it in its unit. What an extension lesson introduces counts nowhere else
 * (on the path its Arabic is another word), unless the learner has learned it (`learned`): then it counts in every lesson
 * and in a review.
 */
export function introducedIdsAt(args: {
  lexicon: Record<string, { id: string; introducedIn: string }>;
  lessonOrder: readonly string[];
  lessonId: string;
  exercises: readonly { kind: string; item?: string }[];
  exerciseIndex: number;
  /** The ids of the extension lessons in course order (`extraLessonOrder(bundle)`). Absent = the course has none. */
  extraLessons?: readonly string[];
  /** Whether the learner has learned an item (it has a card). Absent = no extension item counts as learned. */
  learned?: (itemId: string) => boolean;
}): Set<string> {
  const { lexicon, lessonOrder, lessonId, exercises, exerciseIndex } = args;
  const extraLessons = args.extraLessons ?? [];
  const extraAt = extraLessons.indexOf(lessonId);
  // A checkpoint and a unit test (ENG-05) count the whole unit, and so does an extension lesson (its id is `<unit>.<key>`).
  const unitId = unitEndOf(lessonId) ?? (extraAt >= 0 ? lessonId.slice(0, lessonId.indexOf('.')) : undefined);
  const wholeUnit = unitId !== undefined;
  let here = lessonOrder.indexOf(lessonId);
  if (wholeUnit) {
    let last = -1;
    lessonOrder.forEach((id, i) => {
      if (id.startsWith(`${unitId}.`)) last = i;
    });
    here = last < 0 ? -1 : last + 1;
  }
  const seen = new Set<string>();
  exercises.forEach((ex, i) => {
    if (i <= exerciseIndex && ex.kind === 'intro_card' && ex.item) seen.add(ex.item);
  });
  const out = new Set<string>();
  const review = here < 0 && !wholeUnit && !COURSE_LESSON.test(lessonId);
  const ownUnitPrefix = extraAt >= 0 ? `${unitId}.` : undefined;
  for (const item of Object.values(lexicon)) {
    if (seen.has(item.id)) {
      out.add(item.id);
      continue;
    }
    const extra = extraLessons.indexOf(item.introducedIn);
    if (extra >= 0) {
      const before = ownUnitPrefix !== undefined && item.introducedIn.startsWith(ownUnitPrefix) && extra < extraAt;
      if (before || args.learned?.(item.id) === true) out.add(item.id);
      continue;
    }
    const at = lessonOrder.indexOf(item.introducedIn);
    if (here >= 0 && at >= 0 && at < here) out.add(item.id);
    else if (review && at >= 0) out.add(item.id);
  }
  return out;
}
