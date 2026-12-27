import type { ArText, Exercise, ItemId, LexiconItem } from '@app/content-schema';
import { normalizeArabic, slashAlternatives } from '../answer-match';
import { newItemsIn, newWordIds } from '../challenge/transforms';
import { askedForm, GENERATE_MIN_DISTRACTORS, GENERATE_OPTIONS, pickDistractors } from '../practice/generate';
import { normalizeHeMeaning } from '../text/hebrew';
import { answerTextOf } from './answer-text';
import { allForms, itemsForArabic } from './answers';
import { sayHeToArAsTypeAr } from './say-he-to-ar';

/*
 * A word is not typed in the lesson that introduces it (Ben, 2026-12-27; before that, 2026-11-27, only not before it was
 * picked once). An exercise that would have the learner type a new word or chunk is played as a choice or as tiles over
 * the same Arabic:
 *  - `type_ar`: a sentence is built from tiles (`tile_build`); a single word is picked from its Hebrew (`translate_select`),
 *    or by ear (`listen_select`) when the lesson already asks that same Hebrew as a choice;
 *  - `listen_type`: the meaning of the same clip is picked (`listen_select`);
 *  - `type_translit`: the meaning of the same Arabic is picked (`read_select`);
 *  - with speaking off, a `say_he_to_ar` (which is typed then) as `type_ar`, and a dialogue `say` line as a tiles line.
 * Saying a new word from memory stays (after it was picked: the validator's rule). Only text the course already has is
 * recombined: wrong options come from the lexicon or from the lesson's other sentences. An exercise with nothing to
 * choose from (fewer than two wrong options) is left as authored.
 */

type Of<K extends Exercise['kind']> = Extract<Exercise, { kind: K }>;
type DialogueLine = Of<'dialogue'>['lines'][number];

export interface NewWordTypingContext {
  lexicon: Record<string, LexiconItem>;
  /** The lesson's `newItems`. */
  newItems: readonly ItemId[];
  /** The lesson's `reviewItems`: known words, first in line as wrong options. */
  reviewItems?: readonly ItemId[];
  lessonId: string;
  /** Sound is off: a single word is never moved to a `listen_select`. */
  skipListening?: boolean;
}

/** Wrong tiles beside the words of a sentence. */
const TILE_DISTRACTORS = 2;

const words = (s: string): string[] => s.split(/\s+/).filter((w) => w !== '');
const bare = (s: string): string => normalizeArabic(s.replace(/[.,!?؟،:;"…]/g, ' '));

/** `u12.l3` as a number that sorts in course order; undefined for any other id. */
function orderOf(lessonId: string | undefined): number | undefined {
  const m = /^u(\d+)\.l(\d+)$/.exec(lessonId ?? '');
  return m ? Number(m[1]) * 1000 + Number(m[2]) : undefined;
}

export class NewWordTyping {
  private readonly newIds: ReadonlySet<ItemId>;
  private readonly learned: ReadonlySet<ItemId>;
  /** The lesson's sentences that have both languages: the wrong options of a sentence. */
  private readonly sentences: readonly { ar: string; he: string }[];
  /** The Hebrew the lesson already asks as a choice of Arabic. */
  private readonly askedAsChoice: ReadonlySet<string>;

  constructor(
    exercises: readonly Exercise[],
    private readonly ctx: NewWordTypingContext,
  ) {
    const { lexicon } = ctx;
    this.newIds = newWordIds(ctx.newItems, lexicon);
    const here = orderOf(ctx.lessonId);
    const near = new Set<ItemId>([...ctx.newItems, ...(ctx.reviewItems ?? [])]);
    // The lesson's own words are enough in almost every lesson; earlier ones fill in when they are few.
    const earlier =
      here === undefined ? [] : Object.values(lexicon).filter((i) => (orderOf(i.introducedIn) ?? Infinity) < here).map((i) => i.id);
    this.learned = new Set([...near, ...earlier]);
    this.sentences = exercises.flatMap((e) => sentencesOf(e, lexicon));
    this.askedAsChoice = new Set(exercises.flatMap((e) => (e.kind === 'translate_select' ? [normalizeHeMeaning(e.promptHe)] : [])));
  }

  private hasNew(texts: readonly string[], id?: ItemId): boolean {
    if (this.newIds.size === 0) return false;
    return (id !== undefined && this.newIds.has(id)) || newItemsIn(texts.flatMap(splitForms), this.newIds, this.ctx.lexicon).length > 0;
  }

  /** `e` as played: unchanged unless it would have a new word typed. */
  play(e: Exercise): Exercise {
    switch (e.kind) {
      case 'type_ar':
        return this.hasNew([...e.answers, ...Object.values(e.answersByGender ?? {}).flat()]) ? (this.typeAr(e) ?? e) : e;
      case 'listen_type':
        return this.hasNew(e.answers, typeof e.audio === 'string' ? e.audio : undefined) ? (this.listenType(e) ?? e) : e;
      case 'type_translit':
        return this.hasNew(allForms(e.prompt).map((f) => f.ar)) ? (this.typeTranslit(e) ?? e) : e;
      default:
        return e;
    }
  }

  /** `e` as played once speaking is off. */
  playSilent(e: Exercise): Exercise {
    if (e.kind === 'say_he_to_ar') return this.play(sayHeToArAsTypeAr(e));
    if (e.kind !== 'dialogue') return this.play(e);
    if (!e.lines.some((l) => this.isNewSayLine(l))) return e;
    return { ...e, lines: e.lines.map((l) => (this.isNewSayLine(l) ? this.tilesLine(l) : l)) };
  }

  private isNewSayLine(l: DialogueLine): boolean {
    return l.speaker === 'user' && l.userTask === 'say' && !l.open && this.hasNew(allForms(l.text).map((f) => f.ar));
  }

  private tilesLine(l: DialogueLine): DialogueLine {
    return { ...l, userTask: 'tile_build', distractors: this.wrongTiles([l.text, ...(l.alsoAccept ?? [])]) };
  }

  private typeAr(e: Of<'type_ar'>): Exercise | undefined {
    const text = this.answerText(e);
    if (!text) return undefined;
    const explain = e.explainHe === undefined ? {} : { explainHe: e.explainHe };
    if (words(text.ar).length > 1) {
      const seen = new Set([bare(text.ar)]);
      const alsoAccept = e.answers.filter((a) => !seen.has(bare(a)) && seen.add(bare(a))).map((ar): ArText => ({ ar, heTranslit: '' }));
      return {
        kind: 'tile_build',
        ...explain,
        promptHe: e.promptHe,
        answer: text,
        ...(alsoAccept.length > 0 ? { alsoAccept } : {}),
        distractors: this.wrongTiles([text, ...alsoAccept]),
      };
    }
    const id = this.itemOf(text.ar);
    if (!id) return undefined;
    // Any answer the exercise accepts would be right as an option too.
    const right = new Set(e.answers.map(bare));
    const wrong = this.wrongItems(id).filter((w) => !allForms(this.ctx.lexicon[w]!.text).some((f) => right.has(bare(f.ar))));
    if (wrong.length < GENERATE_MIN_DISTRACTORS) return undefined;
    if (this.askedAsChoice.has(normalizeHeMeaning(e.promptHe)) && !this.ctx.skipListening && bare(this.ctx.lexicon[id]!.text.ar) === bare(text.ar)) {
      return this.listenItem(id, wrong, explain);
    }
    return { kind: 'translate_select', ...explain, promptHe: e.promptHe, options: [text, ...wrong.map((w) => this.asked(w).text)], answer: 0 };
  }

  private listenType(e: Of<'listen_type'>): Exercise | undefined {
    const explain = e.explainHe === undefined ? {} : { explainHe: e.explainHe };
    if (typeof e.audio === 'string') {
      const wrong = this.wrongItems(e.audio);
      return wrong.length < GENERATE_MIN_DISTRACTORS ? undefined : this.listenItem(e.audio, wrong, explain);
    }
    const options = this.meanings(e.audio, e.meaningHe);
    return options && { kind: 'listen_select', ...explain, prompt: e.audio, options, answer: 0 };
  }

  private typeTranslit(e: Of<'type_translit'>): Exercise | undefined {
    const options = this.meanings(e.prompt, undefined);
    return options && { kind: 'read_select', ...(e.explainHe === undefined ? {} : { explainHe: e.explainHe }), prompt: e.prompt, options, answer: 0 };
  }

  private listenItem(id: ItemId, wrong: readonly ItemId[], explain: { explainHe?: string }): Exercise {
    return { kind: 'listen_select', ...explain, prompt: id, options: [id, ...wrong].map((i) => this.asked(i).he), answer: 0 };
  }

  /** The right meaning of `text` first, then wrong ones: of other words for a word, of the lesson's other sentences for a sentence. */
  private meanings(text: ArText, meaningHe: string | undefined): string[] | undefined {
    const id = this.itemOf(text.ar);
    const own = meaningHe?.trim() || this.sentences.find((s) => bare(s.ar) === bare(text.ar))?.he || (id ? this.asked(id).he : undefined);
    if (!own) return undefined;
    const wrong: string[] = [];
    const seen = new Set([normalizeHeMeaning(own)]);
    const add = (he: string) => {
      if (wrong.length < GENERATE_OPTIONS - 1 && !seen.has(normalizeHeMeaning(he))) {
        seen.add(normalizeHeMeaning(he));
        wrong.push(he);
      }
    };
    if (id) this.wrongItems(id).forEach((w) => add(this.asked(w).he));
    else {
      const length = words(own).length;
      // Closest in length, so the right one does not stand out.
      [...this.sentences]
        .filter((s) => bare(s.ar) !== bare(text.ar))
        .sort((a, b) => Math.abs(words(a.he).length - length) - Math.abs(words(b.he).length - length))
        .forEach((s) => add(s.he));
    }
    return wrong.length < GENERATE_MIN_DISTRACTORS ? undefined : [own, ...wrong];
  }

  /** The `ArText` of a typed answer: the text it was made from, the item it is, or its first answer with its transliteration. */
  private answerText(e: Of<'type_ar'>): ArText | undefined {
    const known = answerTextOf(e);
    if (known) return known;
    const ar = e.answers[0];
    if (ar === undefined) return undefined;
    const id = this.itemOf(ar);
    if (id && bare(this.ctx.lexicon[id]!.text.ar) === bare(ar)) return this.ctx.lexicon[id]!.text;
    const heTranslit = e.answersTranslit?.[0] ?? '';
    const m = e.answersByGender?.m?.[0];
    const f = e.answersByGender?.f?.[0];
    if (!m || !f) return { ar, heTranslit };
    const translitOf = (form: string) => e.answersTranslit?.[e.answers.indexOf(form)] ?? heTranslit;
    return { ar, heTranslit, byGender: { m: { ar: m, heTranslit: translitOf(m) }, f: { ar: f, heTranslit: translitOf(f) } } };
  }

  /** The word or chunk `ar` is; a new one first. */
  private itemOf(ar: string): ItemId | undefined {
    const ids = itemsForArabic([ar], this.ctx.lexicon).filter((id) => ['word', 'chunk'].includes(this.ctx.lexicon[id]!.kind));
    return ids.find((id) => this.newIds.has(id)) ?? ids[0];
  }

  /** What a choice shows of an item: one form of an "A / B" one, with that form's Hebrew. */
  private asked(id: ItemId) {
    return askedForm(this.ctx.lexicon[id]!, this.ctx.lexicon);
  }

  private wrongItems(id: ItemId): ItemId[] {
    return pickDistractors({ itemId: id, lexicon: this.ctx.lexicon, learned: this.learned, seed: this.ctx.lessonId });
  }

  /** Up to two single words of the lesson that are in none of `texts`. */
  private wrongTiles(texts: readonly ArText[]): string[] {
    const { lexicon, newItems, reviewItems = [] } = this.ctx;
    const used = texts.flatMap((t) => allForms(t).flatMap((f) => words(f.ar).map(bare)));
    // The same word with an ending or the article (سعر beside السعر) would read as a second right tile.
    const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) > 2 && (a.includes(b) || b.includes(a)));
    const out: string[] = [];
    for (const id of [...newItems, ...reviewItems, ...this.learned]) {
      if (out.length === TILE_DISTRACTORS) break;
      const item = lexicon[id];
      if (item?.kind !== 'word') continue;
      const ar = splitForms(item.text.ar)[0]!;
      if (words(ar).length !== 1 || allForms(item.text).some((f) => splitForms(f.ar).some((x) => used.some((u) => alike(u, bare(x)))))) continue;
      used.push(bare(ar));
      out.push(ar);
    }
    return out;
  }
}

/** Each side of an "A / B" text. */
function splitForms(ar: string): string[] {
  const alts = slashAlternatives(ar);
  return alts.length > 0 ? alts : [ar];
}

/** The Arabic sentences of an exercise whose Hebrew it also gives. */
function sentencesOf(e: Exercise, lexicon: Record<string, LexiconItem>): { ar: string; he: string }[] {
  const pair = (text: ArText | string | undefined, he: string | undefined) => {
    const ar = typeof text === 'string' ? lexicon[text]?.text.ar : text?.ar;
    return ar && he && words(ar).length > 1 ? [{ ar, he: he.replace(/\s*\([^)]*\)/g, '').trim() }] : [];
  };
  switch (e.kind) {
    case 'listen_select':
    case 'read_select':
      return pair(e.prompt, e.options[e.answer]);
    case 'translate_select':
      return pair(e.options[e.answer], e.promptHe);
    case 'tile_build':
      return pair(e.answer, e.promptHe);
    case 'type_ar':
      return pair({ ar: e.answers[0] ?? '', heTranslit: '' }, e.promptHe);
    case 'say_he_to_ar':
      return pair(e.target, e.promptHe);
    case 'listen_type':
      return pair(e.audio, e.meaningHe);
    default:
      return [];
  }
}
