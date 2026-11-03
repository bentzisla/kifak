/**
 * Spoken forms the course accepts beside the taught one (Ben, 2026-11-03, after the second pass over his teacher's lesson
 * notes; docs/curriculum/audit/native-teacher-2026-11-03.md). The taught form stays the authored answer; these are
 * extra candidates for typed and spoken answers, and every one counts as `correct`:
 *
 *  - Future: رح is taught, راح (the teacher's spelling: راح يبدا، راح أزور) is accepted. Only رح becomes راح, never the
 *    other way: a candidate's راح is the verb "went".
 *  - Negation with ش (the teacher's ما بحكيش، مكنش، فش; docs/native-review-backlog.md D11): for ما + word, the word
 *    with ش (ما بحكيش), the two written together (مابحكيش، مبحكيش), and a present verb without ما (بحكيش). ما في also as
 *    فش / مفش / ما فيش, ما كان also as مكنش. Not after قبل، بعد، كل، شو and the other words where ما is not negation.
 *  - "Last" after a time word: اللي فات also as الماضي / هداك, اللي فاتت also as الماضية / هديك (الأسبوع اللي فات =
 *    الأسبوع هداك).
 *  - كيفك also as كيف حالك (and كيفكو as كيف حالكو, …).
 *  - The plural "your" / "their" endings: ـكو and ـكم, ـهن and ـهم are one person said in two ways (the teacher says
 *    ـكو / ـهن, the course wrote إلكم).
 *
 * Variants are built on normalized text (`normalizeArabic` / `normalizeTranslit`); matching normalizes again, so that is
 * the same as the authored spelling.
 */
import { normalizeArabic } from './arabic';
import { normalizeTranslit } from './translit';
import type { AnswerScript } from './bas-order';

/** At most this many forms of one text (several ما in one answer multiply). */
const MAX_VARIANTS = 48;

/** Words after which ما is not negation (قبل ما = before, كل ما = whenever, شو ما = whatever, …). */
const AR_MA_NOT_NEGATION = new Set(['قبل', 'بعد', 'كل', 'شو', 'وين', 'مهما', 'زي', 'متل', 'مثل', 'اللي', 'لحد', 'عبين', 'طول', 'اد', 'قد', 'ادي', 'قدي']);
/** Words after ما that are not a negated verb or predicate (ما شاء الله). */
const AR_MA_FIXED = new Set(['شاء', 'شا']);
/** Time words that take اللي فات / اللي فاتت ("last"). */
const AR_TIME_WORDS = new Set(
  ['الأسبوع', 'الشهر', 'الجمعة', 'السنة', 'المرة', 'الصيف', 'الشتا', 'الشتاء', 'الأحد', 'الحد', 'الاثنين', 'التنين', 'الثلاثا', 'التلات', 'الأربعا', 'الأربع', 'الخميس', 'السبت', 'العيد', 'الفصل', 'الموسم', 'الويكند'].map(normalizeArabic),
);
/** Words that end in كم / هم without being the plural "your" / "their" ending. */
const AR_PLURAL_SUFFIX_EXCEPT = new Set(['بفهم', 'افهم', 'تفهم', 'يفهم', 'نفهم', 'منفهم', 'بنفهم', 'بتفهم', 'بيفهم', 'مفهم', 'حكم', 'بحكم']);

type Rewrite = (words: readonly string[]) => string[][];

/** Every way to rewrite one occurrence of a rule, applied to each occurrence in turn (kept below `MAX_VARIANTS`). */
function expandWith(texts: string[], rewrite: Rewrite): string[] {
  const out = [...texts];
  const seen = new Set(out);
  for (let i = 0; i < out.length && out.length < MAX_VARIANTS; i++) {
    for (const words of rewrite(out[i]!.split(' '))) {
      const s = words.join(' ');
      if (s !== '' && !seen.has(s) && out.length < MAX_VARIANTS) {
        seen.add(s);
        out.push(s);
      }
    }
  }
  return out;
}

/** Each word `i` for which `at` gives replacement words: one rewrite per (position, replacement). */
function perWord(at: (words: readonly string[], i: number) => string[][] | undefined, span = 1): Rewrite {
  return (words) => {
    const out: string[][] = [];
    for (let i = 0; i < words.length; i++) {
      for (const repl of at(words, i) ?? []) out.push([...words.slice(0, i), ...repl, ...words.slice(i + span)]);
    }
    return out;
  };
}

// ---- Arabic ----

const arFuture = perWord((w, i) => (w[i] === 'رح' ? [['راح']] : undefined));

const arNegation: Rewrite = perWord(
  (w, i) => {
    if (w[i] !== 'ما' || i + 1 >= w.length) return undefined;
    const prev = i > 0 ? w[i - 1]! : '';
    const x = w[i + 1]!;
    if (AR_MA_NOT_NEGATION.has(prev) || AR_MA_FIXED.has(x) || x.endsWith('ش') || x.length < 2) return undefined;
    const forms = [[`${x}ش`], [`ما${x}ش`]];
    if (x.startsWith('ب')) forms.push([`م${x}ش`], [`${x}ش`]);
    if (x === 'في') forms.push(['فش'], ['مفش'], ['مافيش']);
    if (x === 'كان') forms.push(['مكنش'], ['مكانش']);
    // [x + ش] keeps ما; the others replace both words.
    return forms.map((f, k) => (k === 0 ? ['ما', ...f] : f));
  },
  2,
);

const arLast: Rewrite = perWord(
  (w, i) => {
    if (w[i] !== 'اللي' || i === 0 || !AR_TIME_WORDS.has(w[i - 1]!)) return undefined;
    if (w[i + 1] === 'فات') return [['الماضي'], ['هداك']];
    if (w[i + 1] === 'فاتت') return [['الماضيه'], ['هديك']];
    return undefined;
  },
  2,
);

const arKeefHaal = perWord((w, i) => {
  const m = /^كيف(ك|كو|كم|كن|و|ه|ها|هم|هن)$/.exec(w[i]!);
  return m ? [['كيف', `حال${m[1]}`]] : undefined;
});

const arPluralSuffix = perWord((w, i) => {
  const x = w[i]!;
  if (Array.from(x).length < 4 || AR_PLURAL_SUFFIX_EXCEPT.has(x)) return undefined;
  const swap: Record<string, string> = { كو: 'كم', كم: 'كو', هن: 'هم', هم: 'هن' };
  const end = x.slice(-2);
  const to = swap[end];
  return to ? [[x.slice(0, -2) + to]] : undefined;
});

// ---- Transliteration ----

const heFuture = perWord((w, i) => (w[i] === 'רח' ? [['ראח']] : undefined));

const heNegation: Rewrite = perWord(
  (w, i) => {
    if (w[i] !== 'מא' || i + 1 >= w.length) return undefined;
    const x = w[i + 1]!;
    if (x.endsWith('ש') || x.length < 2) return undefined;
    const forms = [['מא', `${x}ש`], [`מא${x}ש`]];
    if (x.startsWith('ב')) forms.push([`מ${x}ש`], [`${x}ש`]);
    if (x === 'פי') forms.push(['פש'], ['מפש'], ['מאפיש']);
    if (x === 'כאנ') forms.push(['מכנש'], ['מכאנש']);
    return forms;
  },
  2,
);

const heLast: Rewrite = perWord(
  (w, i) => {
    if (w[i] !== 'אלי' || i === 0) return undefined;
    if (w[i + 1] === 'פאת') return [['הדאכ']];
    if (w[i + 1] === 'פאתת') return [['הדיכ']];
    return undefined;
  },
  2,
);

const heKeefHaal = perWord((w, i) => {
  const m = /^כיפ(כ|כו|כמ|ו|הא)$/.exec(w[i]!);
  return m ? [['כיפ', `חאל${m[1]}`]] : undefined;
});

const RULES: Partial<Record<string, Rewrite[]>> = {
  ar: [arFuture, arNegation, arLast, arKeefHaal, arPluralSuffix],
  translit: [heFuture, heNegation, heLast, heKeefHaal],
};

/** Words that say "not" by themselves: ما, مش, and the fixed فش / مفش / مكنش. */
const NEGATION_WORDS = new Set(['ما', 'مش', 'فش', 'مفش', 'مافيش', 'مكنش', 'مكانش']);

/**
 * How many words of a normalized text say "not" by themselves (`NEGATION_WORDS`). Speech keeps only the forms that keep
 * every one: a transcript gives بحكي for بحكيش (or مبحكيش) too easily, and then "I speak" would pass for "I don't".
 */
function negationMarks(text: string): number {
  return text.split(' ').filter((w) => NEGATION_WORDS.has(w)).length;
}

/**
 * `text` and the spoken variants the course also accepts for it (the authored text first). `speech`: only the variants
 * that keep every ما (see `negationMarks`).
 */
export function dialectVariants(text: string, mode: AnswerScript, opts: { speech?: boolean } = {}): string[] {
  // An "A / B" text is matched by its parts elsewhere (`slashAlternatives`); normalizing would merge them into one.
  const rules = RULES[mode];
  if (!rules || text.includes('/')) return [text];
  const norm = mode === 'ar' ? normalizeArabic(text) : normalizeTranslit(text);
  let forms = [norm];
  for (const rule of rules) forms = expandWith(forms, rule);
  const marks = negationMarks(norm);
  const extra = forms.slice(1).filter((f) => f !== norm && (!opts.speech || negationMarks(f) >= marks));
  return [text, ...extra];
}

/** Every text of `texts` with its dialect variants, without repeats. */
export function withDialectVariants(texts: readonly string[], mode: AnswerScript, opts: { speech?: boolean } = {}): string[] {
  return [...new Set(texts.flatMap((t) => dialectVariants(t, mode, opts)))];
}
