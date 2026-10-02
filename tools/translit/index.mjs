/**
 * Rule-based Arabic → Hebrew transliterator (docs/04-curriculum.md §4).
 * Dialect defaults: ق→א, ث→ת, ذ→ד, ج→ג׳.
 * Prefer arVocalized when present for vowels; otherwise consonants + matres.
 *
 * Compare authored heTranslit with normalizeTranslit() so niqqud / geresh / finals
 * do not create false mismatches (same folding as packages/core answer-match).
 */

const GERESH = '׳';

const CONSONANT = {
  '\u0621': 'א', // ء
  '\u0623': 'א', // أ
  '\u0625': 'א', // إ
  '\u0622': 'א', // آ
  '\u0627': 'א', // ا
  '\u0628': 'בּ', // ب
  '\u062A': 'ת', // ت
  '\u062B': 'ת', // ث → t
  '\u062C': `ג${GERESH}`, // ج → ž
  '\u062D': 'ח', // ح
  '\u062E': `ח${GERESH}`, // خ
  '\u062F': 'ד', // د
  '\u0630': 'ד', // ذ → d
  '\u0631': 'ר', // ر
  '\u0632': 'ז', // ز
  '\u0633': 'ס', // س
  '\u0634': 'ש', // ش
  '\u0635': 'צ', // ص
  '\u0636': `צ${GERESH}`, // ض
  '\u0637': 'ט', // ط
  '\u0638': `ט${GERESH}`, // ظ
  '\u0639': 'ע', // ع
  '\u063A': `ע${GERESH}`, // غ
  '\u0641': 'פ', // ف
  '\u0642': 'א', // ق → ʔ
  '\u0643': 'כּ', // ك
  '\u0644': 'ל', // ل
  '\u0645': 'מ', // م
  '\u0646': 'נ', // ن
  '\u0647': 'ה', // ه
  '\u0629': 'ה', // ة
  '\u0648': 'ו', // و
  '\u064A': 'י', // ي
  '\u0649': 'י', // ى
  '\u0624': 'א', // ؤ
  '\u0626': 'א', // ئ
};

const FATHA = '\u064E';
const DAMMA = '\u064F';
const KASRA = '\u0650';
const SUKUN = '\u0652';
const SHADDA = '\u0651';

const NIQQQUD = {
  [FATHA]: 'ַ',
  [DAMMA]: 'ֻ',
  [KASRA]: 'ִ',
  [SUKUN]: 'ְ',
  '\u064B': 'ַ',
  '\u064C': 'ֻ',
  '\u064D': 'ִ',
};

const isArabicLetter = (c) => Object.prototype.hasOwnProperty.call(CONSONANT, c);
const isHarakat = (c) => c === SHADDA || Object.prototype.hasOwnProperty.call(NIQQQUD, c);

/**
 * Fold Hebrew transliteration like packages/core answer-match/translit.ts.
 */
export function normalizeTranslit(s) {
  const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  let t = String(s || '')
    .replace(/־/g, ' ')
    .replace(/[֑-ֽֿ-ׇ]/g, '')
    .replace(/[׳'’`ʼ‘]/g, GERESH)
    .replace(/ח׳/g, 'כ')
    .replace(/ק/g, 'כ')
    .replace(/[ךםןףץ]/g, (c) => FINALS[c] ?? c)
    .replace(/(?<![א-ת])׳/g, ' ');
  t = t.replace(/[^\p{L}\p{N}\s׳]/gu, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

function translitWord(word) {
  if (!word) return '';

  let rest = word;
  let prefix = '';
  const al = /^(ا[\u064B-\u0652]*ل[\u064B-\u0652]*)/;
  if (al.test(rest)) {
    prefix = 'אִלְ';
    rest = rest.replace(al, '');
  }

  const chars = [...rest];
  let out = '';
  let i = 0;

  const nextArabicLetter = (from) => {
    for (let k = from; k < chars.length; k++) {
      if (isArabicLetter(chars[k])) return { ch: chars[k], at: k };
      if (!isHarakat(chars[k]) && chars[k] !== 'ـ' && chars[k] !== '\u0670') return null;
    }
    return null;
  };

  const skipMarks = (from) => {
    let k = from;
    while (k < chars.length && (isHarakat(chars[k]) || chars[k] === 'ـ' || chars[k] === '\u0670')) k++;
    return k;
  };

  while (i < chars.length) {
    const c = chars[i];
    if (c === 'ـ' || c === '\u0670') { i++; continue; }
    if (!isArabicLetter(c)) {
      if (!isHarakat(c)) out += c;
      i++;
      continue;
    }

    let shadda = false;
    let vowel = '';
    let j = i + 1;
    while (j < chars.length && isHarakat(chars[j])) {
      if (chars[j] === SHADDA) shadda = true;
      else vowel = NIQQQUD[chars[j]] || vowel;
      j++;
    }

    const next = nextArabicLetter(j);
    const hamzaCarrier = c === 'ا' || c === 'آ' || c === 'أ' || c === 'إ' || c === 'ء' || c === 'ؤ' || c === 'ئ';

    // Shadda → Hebrew dagesh (ּ). normalizeTranslit strips niqqud, so this
    // matches authored forms like بدّي → בִּדִּי without doubling letters.
    const dagesh = shadda ? 'ּ' : '';

    // Consonant + ا → long ā (…ַא)
    if (
      next && (next.ch === 'ا' || next.ch === 'آ') &&
      !hamzaCarrier && c !== 'و' && c !== 'ي'
    ) {
      const he = CONSONANT[c];
      out += he + dagesh + (vowel || 'ַ') + 'א';
      i = skipMarks(next.at + 1);
      continue;
    }

    if (hamzaCarrier) {
      out += 'א' + dagesh + (vowel || (c === 'آ' ? 'ַ' : ''));
      i = j;
      continue;
    }

    // و as ū / mater
    if (c === 'و' && (vowel === 'ֻ' || vowel === 'ֹ' || !vowel)) {
      const looksConsonantal = next && !['ا', 'و', 'ي', 'ة', 'ه'].includes(next.ch) && vowel === '';
      if (!looksConsonantal || vowel === 'ֻ') {
        out += (vowel === 'ֻ' || vowel === 'ֹ' ? 'וּ' : 'ו') + dagesh;
        i = j;
        continue;
      }
    }

    // ي as ī / mater
    if (c === 'ي' && (vowel === 'ִ' || vowel === 'ֵ' || !vowel)) {
      out += 'י' + dagesh;
      i = j;
      continue;
    }

    const he = CONSONANT[c] || 'א';
    // If letter already has dagesh (בּ כּ), don't stack another for shadda.
    const withDag = he.includes('ּ') ? he : he + dagesh;
    out += withDag + vowel;
    i = j;
  }

  return prefix + out;
}

/**
 * Arabic (optionally vocalized) → Hebrew transliteration.
 * @param {string} ar
 * @param {{ vocalized?: string }} [opts]
 */
export function arabicToHebrew(ar, opts = {}) {
  const src = (opts.vocalized && String(opts.vocalized).trim()) || String(ar || '');
  if (!src.trim()) return '';

  // "A / B" alternatives: transliterate each Arabic side.
  if (/\s\/\s/.test(src) || (src.includes('/') && /[\u0600-\u06FF]/.test(src))) {
    const parts = src.split(/\s*\/\s*/);
    if (parts.length > 1 && parts.every((p) => /[\u0600-\u06FF]/.test(p))) {
      return parts.map((p) => arabicToHebrew(p.trim(), {})).join(' / ');
    }
  }

  return src
    .split(/(\s+)/)
    .map((tok) => (/^\s+$/.test(tok) || /^_+$/.test(tok) ? tok : translitWord(tok)))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Compare authored heTranslit to auto output after normalizeTranslit. */
export function translitMatches(ar, heTranslit, opts = {}) {
  const expected = normalizeTranslit(arabicToHebrew(ar, opts));
  const got = normalizeTranslit(heTranslit);
  return { ok: expected === got && expected.length > 0, expected, got };
}
