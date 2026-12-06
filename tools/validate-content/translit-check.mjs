/**
 * heTranslit vs auto-transliterator comparison (docs/05 §3, docs/04 §4).
 * Severity is decided by the caller (warning in v1).
 *
 * The transliterator writes one canonical spelling per word. The content writes how the word is SAID, and a few
 * spoken realizations differ from the canonical spelling in ways the Arabic letters alone cannot show. Those are
 * accepted word by word (`spokenVariants`), so the warning is left for real slips:
 *  - a word ending in kasra (the feminine -i of إنتِ forms): סמחתי for سمحتِ, אכוכי for أخوكِ;
 *  - ة read as t (construct state, idafa): ע׳רפת אנומ for غرفة النوم;
 *  - a pronoun ـه read -o (ʔahlo): באהלו for بأهله;
 *  - the silent alif of a final ـوا: ראחו for راحوا;
 *  - a final alif read -an (tanween without its mark): טבענ for طبعا, עפונ for عفوا;
 *  - ذ read z (ʔiza, biʕtizir, as تذكرة; docs/04 §4): אזא for إذا;
 *  - آ written אא or א (בלאאכר / בלאכר for بالآخر);
 *  - a word with the conjunction و written on: as the word without it, with ו in front (והוה, ובלאאכר);
 *  - the article's א after a vowel (ע ריחה for ع الريחة, ʕa-r-riiḥa);
 *  - a handful of words said otherwise than spelled (SPOKEN_WORDS: וללה, תמאנה, חדעש, ואסא) and Hebrew names written the
 *    Hebrew way (דניאל);
 *  - spacing and doubled letters inside set phrases (אנשאללה for إن شاء الله, אששארע for الشارع);
 *  - both address forms written for one Arabic spelling (כִּיפַכּ / כִּיפִכּ for كيفك؟), and a note in brackets
 *    after the transliteration ("(לאישה)").
 * `hearAlso`, `acceptedVariants` and `alsoAccept` are not compared at all: they hold the other pronunciations (ق as g
 * or k, a loan's plain s), which by rule 2 of CLAUDE.md live exactly there.
 */
import { arabicToHebrew, normalizeTranslit, SPOKEN_FORMS, SPOKEN_PHRASES } from '../translit/index.mjs';

/** Words said otherwise than their spelling shows, and Hebrew names written the Hebrew way (keyed by the bare word). */
const SPOKEN_WORDS = {
  'والله': 'וללה', // wallah
  'ثمانية': 'תמאנה', // tmane
  'واثق': 'ואסא', // wāsiʔ: ث said s in a word learned from the written language (docs/04 §2)
  'واثقة': 'ואסאה', // wāsʔa
  'احدعش': 'חדעש', // ḥdaʕaš
  'دانيال': 'דניאל',
  'دانيالا': 'דניאלה',
  'جلعاد': 'גלעאד',
  'السلام': 'אסלאמו', // as-salāmu ʕalēkum
};

/** Keys whose Arabic is a pronunciation variant on purpose, so the default letter rules do not apply. */
const VARIANT_KEYS = new Set(['hearAlso', 'acceptedVariants', 'alsoAccept']);

const MARKS = /[ً-ْٰـ]/g;
const bareWord = (w) => w.replace(MARKS, '').replace(/[^ء-ي]/g, '');

/** The spellings of one transliterated word that the content may use for the Arabic word `ar` (normalized Hebrew). */
export function spokenVariants(ar, expected) {
  const out = new Set([expected]);
  const b = bareWord(ar);
  const core = ar.replace(/[^\u0621-\u0652\u0670]/g, '');
  const add = (v) => v && out.add(normalizeTranslit(v));
  const apply = (fn) => {
    for (const v of [...out]) {
      const r = fn(v);
      if (r && r !== v) out.add(r);
    }
  };
  add(SPOKEN_WORDS[b]);
  // و + a word: the word as written alone (its spoken form included), with ו in front.
  if (b.length > 2 && b.startsWith('و')) {
    const rest = core.slice(1);
    add(`ו${SPOKEN_FORMS[bareWord(rest)] ?? arabicToHebrew(rest)}`);
    if (SPOKEN_WORDS[bareWord(rest)]) add(`ו${SPOKEN_WORDS[bareWord(rest)]}`);
  }
  if (/\u0650$/.test(core)) apply((v) => `${v}י`);
  if (b.endsWith('ة')) apply((v) => (v.endsWith('ה') ? `${v.slice(0, -1)}ת` : undefined));
  if (b.length > 2 && b.endsWith('ه') && !b.endsWith('الله') && b !== 'لله') apply((v) => (v.endsWith('ה') ? `${v.slice(0, -1)}ו` : undefined));
  if (b.endsWith('وا')) apply((v) => (v.endsWith('וא') ? v.slice(0, -1) : undefined));
  if (b.length > 2 && b.endsWith('ا') && !b.endsWith('وا')) apply((v) => (v.endsWith('א') ? `${v.slice(0, -1)}נ` : undefined));
  if (b.startsWith('ال')) apply((v) => (v.startsWith('א') ? v.slice(1) : undefined));
  if (b.includes('ذ')) apply((v) => v.replace(/ד/g, 'ז'));
  return out;
}

/** Doubled letters folded (אא, שש): a long vowel or a geminate the content writes either way. */
const single = (s) => s.replace(/([א-ת])\1+/g, '$1');

/**
 * The Arabic words of `ar` that the transliterator turns into one Hebrew word each: a lone و joins the next word, and
 * a set phrase (SPOKEN_PHRASES, الحمد لله) is one word.
 */
function arabicWords(ar) {
  const words = ar.split(/\s+/).filter((w) => /[\u0621-\u064A]/.test(w));
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const phrase = Object.keys(SPOKEN_PHRASES).find((key) => key.split(' ').every((k, j) => bareWord(words[i + j] ?? '') === k));
    if (phrase) {
      const n = phrase.split(' ').length;
      out.push(words.slice(i, i + n).join(' '));
      i += n - 1;
    } else if (bareWord(words[i]) === 'و' && i + 1 < words.length) {
      out.push(`${words[i]}${words[i + 1]}`);
      i++;
    } else out.push(words[i]);
  }
  return out;
}

/**
 * Does the authored heTranslit say `ar` as the content may write it? `expected` is the transliterator's output and
 * `got` the authored heTranslit, both normalized; `raw` is the authored heTranslit as written (for its slashes and
 * brackets).
 */
export function translitAccepted(ar, expected, got, raw = got) {
  if (expected === got) return true;
  // A note in brackets after the transliteration: "כִּיפִכּ? (לאישה)".
  if (/\([^)]*\)/.test(raw)) {
    const bare = raw.replace(/\([^)]*\)/g, ' ');
    return translitAccepted(ar, expected, normalizeTranslit(bare), bare);
  }
  if (single(got.replace(/\s+/g, '')) === single(expected.replace(/\s+/g, ''))) return true;
  const sides = ar.split(/\s*\/\s*/);
  const rawSides = raw.split(/\s*\/\s*/);
  // "A / B" in the Arabic: each side on its own.
  if (sides.length > 1 && sides.every((s) => /[\u0621-\u064A]/.test(s))) {
    if (rawSides.length === sides.length) {
      return sides.every((side, i) => translitAccepted(side, normalizeTranslit(arabicToHebrew(side)), normalizeTranslit(rawSides[i]), rawSides[i]));
    }
    return false;
  }
  // One Arabic spelling, both address forms written in Hebrew: each form on its own. A later form may give only the
  // words that change (אַלְלַה יְסַלְמַכּ / יְסַלְמִכּ, כִּיפַכּ / כִּיפִכּ יַא): the fullest form's other words go
  // before or after it.
  if (rawSides.length > 1) {
    const first = rawSides.map((r) => normalizeTranslit(r).split(' ')).reduce((a, b) => (b.length > a.length ? b : a));
    return rawSides.every((r) => {
      const words = normalizeTranslit(r).split(' ');
      const rest = Math.max(0, first.length - words.length);
      const before = [...first.slice(0, rest), ...words].join(' ');
      const after = [...words, ...first.slice(first.length - rest)].join(' ');
      return translitAccepted(ar, expected, before, before) || translitAccepted(ar, expected, after, after);
    });
  }
  const arWords = arabicWords(ar);
  const gotWords = got.split(' ');
  if (arWords.length !== gotWords.length) return false;
  return arWords.every((w, i) => {
    const variants = [...spokenVariants(w, normalizeTranslit(arabicToHebrew(w)))].map(single);
    return variants.includes(single(gotWords[i]));
  });
}

/**
 * Walk a content tree; call onMismatch(where, ar, expected, got) for each ArText
 * whose heTranslit does not match after normalizeTranslit (and is not one of the spoken variants above).
 * Skips msaContrast trees, variant lists and nodes with translitOverride: true.
 */
export function checkTranslitTree(node, where, onMismatch) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => checkTranslitTree(v, `${where}[${i}]`, onMismatch));
    return;
  }
  if (!node || typeof node !== 'object') return;

  if (node.translitOverride === true) {
    // Still walk children except this node's own ar/heTranslit pair
    for (const [k, v] of Object.entries(node)) {
      if (k === 'msaContrast' || VARIANT_KEYS.has(k) || k === 'ar' || k === 'heTranslit' || k === 'arVocalized') continue;
      checkTranslitTree(v, where ? `${where}.${k}` : k, onMismatch);
    }
    return;
  }

  // Only Arabic-script text is checkable: not a Latin chat-spelling ("b7kiiki", the Arabizi legend "3=ع") nor a
  // formula ("ال + اسم").
  if (typeof node.ar === 'string' && typeof node.heTranslit === 'string' && /[ء-ي]/.test(node.ar) && !/[A-Za-z0-9=+]/.test(node.ar)) {
    const expectedRaw = arabicToHebrew(node.ar, { vocalized: node.arVocalized });
    const expected = normalizeTranslit(expectedRaw);
    const got = normalizeTranslit(node.heTranslit);
    // Skip empty / blank-only frames after normalize
    if (expected && got && expected !== got && !translitAccepted(node.arVocalized || node.ar, expected, got, node.heTranslit)) {
      onMismatch(where, node.ar, expected, got);
    }
  }

  for (const [k, v] of Object.entries(node)) {
    if (k === 'msaContrast' || VARIANT_KEYS.has(k)) continue;
    checkTranslitTree(v, where ? `${where}.${k}` : k, onMismatch);
  }
}
