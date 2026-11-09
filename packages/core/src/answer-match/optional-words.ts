/**
 * Optional words an answer may carry or leave out (learner report, 2026-10-21: "יום רביעי" asked for الأربع and
 * يوم الأربع was marked wrong; the owner wants the matcher forgiving about يوم).
 *
 * يوم before a weekday name: the speaker may say يوم الأربع or just الأربع (and الأربع is the item the lexicon teaches),
 * so a candidate that has a weekday also matches with يوم put before it, and a candidate that has يوم right before a
 * weekday also matches without it. Typed and spoken answers use this (`type_ar`, `listen_type`, `say_he_to_ar`, `speak`,
 * `speak_respond`); tile building, whose tiles are fixed, does not.
 *
 * Only يوم directly before the weekday moves. يومين, كلّ يوم, اليوم and the rest stay as authored.
 */
import { normalizeArabic } from './arabic';
import { normalizeTranslit } from './translit';
import type { AnswerScript } from './bas-order';

/**
 * A weekday's comparison key: normalized, ث as ت, and the final ء / ا of the long forms dropped, so every spelling of a
 * day the course has used or may use (الأربع, الأربعا, الأربعاء; التلات, الثلاثا, الثلاثاء) is one key. The 1.9.59
 * spelling change (الثلاثا, الأربعا) fell through an exact list and brought back the 2026-10-21 report (audit CB-01);
 * `optional-words.test.ts` checks every weekday form of the compiled course against this.
 */
function arWeekdayKey(word: string): string {
  return normalizeArabic(word).replace(/ث/g, 'ت').replace(/ء$/, '').replace(/ا$/, '');
}

/** Weekday names as spoken or written (the lexicon's `w.elhad` … `w.elsabt` and their hearAlso forms), as keys. */
const AR_WEEKDAYS = new Set(
  ['الحد', 'الأحد', 'الاثنين', 'التنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'].map(arWeekdayKey),
);

/** The same for transliterations: final א of the long forms dropped (אִלְאַרְבַּעַא = אִלְאַרְבַּע). */
function heWeekdayKey(word: string): string {
  return normalizeTranslit(word).replace(/א$/, '');
}

const HE_WEEKDAYS = new Set(
  [
    'אִלְחַדּ', 'אִלְאַחַד', 'אִלְאִתְנֵין', 'אִלְתְּנֵין', 'אִתְּלַאת', 'אִלְתְּלַאת', 'אִלְאַרְבַּע',
    "אִלְח'ַמִיס", 'אִלְחַמִיס', "אִלְג'ֻמְעַה", 'אִלְגֻמְעַה', 'אִסַּבְּת', 'אִלְסַבְּת',
  ].map(heWeekdayKey),
);

const AR_YOM = new Set([normalizeArabic('يوم')]);
const HE_YOM = new Set(['יום', 'יאום', 'יוום'].map(normalizeTranslit));
/** Spoken and sung versions both start the day word; this is what gets inserted when a variant adds it. */
const HE_YOM_INSERT = 'יוֹם';
const AR_YOM_INSERT = 'يوم';

/** At most this many weekday names in one text are varied independently (2^n texts). */
const MAX_WEEKDAYS = 3;

/**
 * `text` with يوم added before each weekday that lacks it and removed from each weekday that has it, every combination
 * (the authored text itself is not in the result). `[]` when the text has no weekday name.
 */
export function optionalYomVariants(text: string, mode: AnswerScript): string[] {
  const weekdays = mode === 'ar' ? AR_WEEKDAYS : HE_WEEKDAYS;
  const dayKey = mode === 'ar' ? arWeekdayKey : heWeekdayKey;
  const yom = mode === 'ar' ? AR_YOM : HE_YOM;
  const norm = mode === 'ar' ? normalizeArabic : normalizeTranslit;
  const insert = mode === 'ar' ? AR_YOM_INSERT : HE_YOM_INSERT;
  // Split keeping the whitespace so punctuation and spacing survive in the variants.
  const parts = text.split(/(\s+)/);
  const wordIdx = parts.map((p, i) => (i % 2 === 0 && p !== '' ? i : -1)).filter((i) => i >= 0);
  const spots: { day: number; yomAt: number | undefined }[] = [];
  wordIdx.forEach((pi, k) => {
    // A weekday may carry punctuation (الخميس.): only its letters are compared.
    if (!weekdays.has(dayKey(parts[pi]!))) return;
    const prev = k > 0 ? wordIdx[k - 1]! : undefined;
    spots.push({ day: pi, yomAt: prev !== undefined && yom.has(norm(parts[prev]!)) ? prev : undefined });
  });
  if (spots.length === 0 || spots.length > MAX_WEEKDAYS) return [];
  const out: string[] = [];
  for (let mask = 1; mask < 1 << spots.length; mask++) {
    const next = [...parts];
    spots.forEach((s, j) => {
      if (!(mask & (1 << j))) return;
      if (s.yomAt !== undefined) next[s.yomAt] = '';
      else next[s.day] = `${insert} ${next[s.day]}`;
    });
    // A removed word leaves its trailing space behind: tidy it.
    out.push(next.join('').replace(/\s+/g, ' ').trim());
  }
  return out;
}

/** `candidates` plus the optional-يوم variants of each, authored ones first, no duplicates. */
export function withOptionalYom(candidates: string[], mode: AnswerScript): string[] {
  const out = [...candidates];
  for (const c of candidates) {
    for (const v of optionalYomVariants(c, mode)) if (!out.includes(v)) out.push(v);
  }
  return out;
}

/** Words a vocative may run to after يا (يا سميرة, يا أبو سمير, يا أم سمير الحلوة). */
const MAX_VOCATIVE_WORDS = 3;
const AR_YA = normalizeArabic('يا');
/** Clause punctuation: a vocative runs from يا up to the next one, or to the end. */
const CLAUSE_END = /[،,.!؟?؛;:]/;

/**
 * `text` without each vocative it carries (Ben's reports, 2026-10-30 and 2026-11-09: ولو! for ولو يا سميرة! and
 * كيف أمورَك؟ for كيف أمورَك يا أبو سمير؟ were wrong). A vocative is يا that is not the first word of its clause, with the
 * one to three words after it up to the clause's punctuation or the end; the punctuation stays. يا opening a clause
 * (يا ريت, يا سلام, يا الله) is an expression, not an address, and stays. Each vocative is dropped on its own and all
 * of them together; `[]` when there is none. Arabic only: a transliterated answer is not rewritten.
 */
export function optionalVocativeVariants(text: string): string[] {
  const tokens = text.split(/\s+/).filter((t) => t !== '');
  const spans: { from: number; to: number }[] = [];
  let clauseStart = 0;
  for (let i = 0; i < tokens.length; i++) {
    const bare = tokens[i]!.replace(/[،,.!؟?؛;:]+$/, '');
    if (normalizeArabic(bare) === AR_YA && i > clauseStart && !CLAUSE_END.test(tokens[i]!)) {
      // The vocative's last word ends the clause (its punctuation) or the text, within MAX_VOCATIVE_WORDS.
      let end = -1;
      for (let k = i + 1; k < tokens.length && k - i <= MAX_VOCATIVE_WORDS; k++) {
        if (CLAUSE_END.test(tokens[k]!) || k === tokens.length - 1) {
          end = k;
          break;
        }
      }
      if (end >= 0) {
        const j = end;
        spans.push({ from: i, to: j });
        clauseStart = j + 1;
        i = j;
        continue;
      }
    }
    if (CLAUSE_END.test(tokens[i]!)) clauseStart = i + 1;
  }
  if (spans.length === 0 || spans.length > MAX_WEEKDAYS) return [];
  const out: string[] = [];
  for (let mask = 1; mask < 1 << spans.length; mask++) {
    const next = [...tokens];
    spans.forEach((s, k) => {
      if (!(mask & (1 << k))) return;
      // Keep the clause's punctuation on the word before the vocative.
      const punct = /[،,.!؟?؛;:]+$/.exec(tokens[s.to]!)?.[0] ?? '';
      for (let t = s.from; t <= s.to; t++) next[t] = '';
      next[s.from - 1] = `${next[s.from - 1]!.replace(/[،,.!؟?؛;:]+$/, '')}${punct}`;
    });
    out.push(next.filter((t) => t !== '').join(' '));
  }
  return out;
}

/** `candidates` plus their optional-يوم variants and, in Arabic, the variants without a vocative; authored first, no duplicates. */
export function withOptionalWords(candidates: string[], mode: AnswerScript): string[] {
  const out = withOptionalYom(candidates, mode);
  if (mode !== 'ar') return out;
  for (const c of [...out]) {
    for (const v of optionalVocativeVariants(c)) if (!out.includes(v)) out.push(v);
  }
  return out;
}
