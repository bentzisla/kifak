/**
 * Words the course teaches or uses, as normalized tokens (Arabic and Hebrew transliteration in one set: the scripts do
 * not overlap). A one-letter slip in a word of 3–4 letters is a typo only when the typed word is NOT one of these
 * (coordinator rule on audit ENG-01): شكار for شكرا is almost, but كبير for كتير, بدك for بدي, بنت for بيت are other
 * words and stay wrong. Built from data passed in (the compiled course), never from files.
 */
import { normalizeArabic } from './arabic';
import { normalizeTranslit } from './translit';

type TextLike = { ar?: unknown; heTranslit?: unknown; byGender?: unknown };

/** Keys whose string values (or arrays of strings) are authored Arabic answers. */
const AR_KEYS = new Set(['answers', 'acceptedVariants']);
/** Keys whose string values are authored transliterations. */
const TRANSLIT_KEYS = new Set(['answersTranslit']);

/**
 * Every normalized token of `sources` (lexicon items, lessons, or any content objects): the `ar` / `heTranslit` of each
 * text (with its `byGender` forms and `hearAlso`), every `answers` / `answersByGender` / `acceptedVariants` string and
 * every `answersTranslit` string, found by walking the objects.
 */
export function knownWordTokens(...sources: readonly unknown[]): ReadonlySet<string> {
  const out = new Set<string>();
  const addAr = (s: unknown) => {
    if (typeof s === 'string') for (const w of normalizeArabic(s).split(' ')) if (w) out.add(w);
  };
  const addHe = (s: unknown) => {
    if (typeof s === 'string') for (const w of normalizeTranslit(s).split(' ')) if (w) out.add(w);
  };
  const strings = (v: unknown, add: (s: unknown) => void) => {
    if (typeof v === 'string') add(v);
    else if (Array.isArray(v)) v.forEach((x) => strings(x, add));
    else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, add));
  };
  const seen = new Set<object>();
  const walk = (v: unknown): void => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      v.forEach(walk);
      return;
    }
    const t = v as TextLike & Record<string, unknown>;
    if (typeof t.ar === 'string') addAr(t.ar);
    if (typeof t.heTranslit === 'string') addHe(t.heTranslit);
    for (const [k, x] of Object.entries(t)) {
      if (AR_KEYS.has(k) || k === 'answersByGender') strings(x, addAr);
      else if (TRANSLIT_KEYS.has(k)) strings(x, addHe);
      else walk(x);
    }
  };
  sources.forEach(walk);
  return out;
}
