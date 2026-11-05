/**
 * Rule-based Arabic → Hebrew transliterator (docs/04-curriculum.md §4).
 * Dialect defaults: ق→א, ث→ת, ذ→ד, ج→ג׳.
 * Prefer arVocalized when present for vowels; otherwise consonants + matres.
 *
 * Spoken-Palestinian rules layered on the letter table (the content follows them):
 *  - the article ال assimilates before the sun letters (ت ث د ذ ر ز س ش ص ض ط ظ ل ن):
 *    الساعة → אסאעה (no doubled letter); before moon letters it stays אל (אלבאב);
 *  - proclitics fuse with the article: وال/فال → ו+אל|א, بال/كال → ב/כ+ל|(nothing),
 *    لل → ל+ל|(nothing) (بالعربي → בלערבי, بالشركة → בשרכה, للصيدلية → לצידליה);
 *  - final ى (alif maqsura) is ā → א (على → עלא, ليلى → לילא), not י;
 *  - shadda on a letter written א (ق, ء, hamza carriers) doubles it: وقّف → ואאפ
 *    (א takes no dagesh);
 *  - word-final ـاء drops the silent hamza (الأربعاء → אלארבעא);
 *  - SPOKEN_FORMS: a short list of words whose pronunciation the plain spelling
 *    cannot encode (la', shukran, huwwe, unwritten o, a few loans), where the
 *    content is consistent; SPOKEN_PHRASES: set expressions the content writes as
 *    one Hebrew word (الحمد لله → אלחמדללה);
 *  - a lone و ("and") attaches to the next word (و نص → ונצ), as in Hebrew.
 *
 * Compare authored heTranslit with normalizeTranslit() so niqqud / geresh / finals
 * do not create false mismatches (same folding as packages/core answer-match).
 *
 * The app shows this transliteration where the content has none (a tile word cut out of
 * a fused phrase, Arabic quoted in an explanation): `packages/core/src/text/translit.ts`
 * is a TypeScript port. Change both; `translit.parity.test.ts` there fails when they
 * differ on any Arabic string of the course.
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

/** Sun letters: the article's ل assimilates to them in speech. */
const SUN_LETTERS = new Set([...'تثدذرزسشصضطظلن']);

/**
 * Words whose spoken form the plain Arabic spelling cannot encode (keyed by the
 * harakat-stripped word). Only forms the content writes the same way everywhere.
 */
export const SPOKEN_FORMS = {
  'لأ': 'לאא', // la' (no)
  'شكرا': 'שכרנ', // shukran
  'أهلا': 'אהלנ', // ahlan
  'وسهلا': 'וסהלנ', // wa-sahlan
  'سهلا': 'סהלנ', // sahlan
  'هو': 'הוה', // huwwe
  'هي': 'היה', // hiyye
  'آكل': 'אאכול', // ʔākol (the o is not written)
  'تاكل': 'תאכול', // tākol
  'شغل': 'שע׳ול', // shughol (the o is not written)
  'عنده': 'ענדו', // ʕindo (3ms -o after a consonant)
  'كله': 'כלו', // kullo
  'تذكرة': 'תזכרה', // tazkara (ذ → z here, docs/04 §4 table)
  'باص': 'באס', // bus (loan: plain s)
  'صالون': 'סאלונ', // salon (loan: plain s)
  'واتساب': 'ואתסאפ', // WhatsApp (loan: p)
  'كمبيوتر': 'כומפיוטר', // computer (loan)
  'إنجليزي': 'אנגליזי', // ʔingliizi (loan: g)
};

/**
 * Like SPOKEN_FORMS, but keyed by the word WITH its harakat: for words whose two
 * gender forms differ only in a mark and are spoken differently.
 */
export const SPOKEN_FORMS_VOWELLED = {
  'إنتَ': 'אנתה', // inte (to a man; إنتِ inti is to a woman), Ben 2026-10-23
  'وإنتَ': 'ואנתה',
};

const isMark = (c) => isHarakat(c) || c === 'ـ' || c === 'ٰ';
const bare = (s) => [...s].filter((c) => !isMark(c)).join('');

/**
 * Split a leading proclitic + article (ال) off a word.
 * Returns { proclitic, sun, rest } or null. `rest` keeps its harakat.
 */
function splitArticle(word) {
  const chars = [...word];
  const skip = (k) => { while (k < chars.length && isMark(chars[k])) k++; return k; };
  let proclitic = '';
  let i = -1;
  if ('وفبك'.includes(chars[0])) {
    // و/ف/ب/ك + ا + ل (وال، بال)
    const a = skip(1);
    if (chars[a] === 'ا' && chars[skip(a + 1)] === 'ل') {
      proclitic = chars[0];
      i = skip(skip(a + 1) + 1);
    }
  } else if (chars[0] === 'ل') {
    // ل + ال is spelled لل (no alif)
    const a = skip(1);
    if (chars[a] === 'ل') {
      proclitic = 'ل';
      i = skip(a + 1);
    }
  }
  if (i < 0) {
    if (chars[0] !== 'ا') return null;
    const a = skip(1);
    if (chars[a] !== 'ل') return null;
    i = skip(a + 1);
  }
  const rest = chars.slice(i).join('');
  const bareRest = bare(rest);
  // بالك / بالي: ب + pronoun, not the article.
  if (proclitic && /^(ك|ي|ه|ها|نا|كم|هم|كن|هن)$/.test(bareRest)) return null;
  // والد / والدة (parent), بالغ (adult): the ال is part of the root, not the article.
  if (/^(والد(ة|ي|تي|ك|تك|ه|ته|ها|تها|نا|تنا|ين|ان)?|بالغ(ة|ين)?)$/.test(bare(word))) return null;
  const head = [...bareRest][0];
  // الله: the second lam is root, so no assimilation (אללה).
  const sun = Boolean(head) && bareRest !== 'له' && SUN_LETTERS.has(head);
  return { proclitic, sun, rest };
}

/**
 * Fixed expressions the content writes as ONE Hebrew word (keyed by the
 * harakat-stripped Arabic words, space-separated).
 */
export const SPOKEN_PHRASES = {
  'الحمد لله': 'אלחמדללה', // il-ḥamdilla
  'ما شاء الله': 'מאשאללה', // mashalla
};

/** Split a whitespace-free token into punctuation around its Arabic core. */
function splitCore(word) {
  const all = [...word];
  const first = all.findIndex(isArabicLetter);
  if (first < 0) return { lead: word, core: '', trail: '' };
  let last = first;
  all.forEach((c, k) => { if (isArabicLetter(c)) last = k; });
  let end = last + 1;
  while (end < all.length && isMark(all[end])) end++;
  return { lead: all.slice(0, first).join(''), core: all.slice(first, end).join(''), trail: all.slice(end).join('') };
}

function translitWord(word) {
  if (!word) return '';

  // Keep punctuation around the Arabic core (normalizeTranslit strips it later).
  const { lead, core, trail } = splitCore(word);
  if (!core) return translitStem(word);

  const spoken = SPOKEN_FORMS_VOWELLED[core] ?? SPOKEN_FORMS[bare(core)];
  if (spoken) return lead + spoken + trail;

  const art = splitArticle(core);
  if (!art) return lead + translitStem(core) + trail;

  const { proclitic, sun, rest } = art;
  const stem = SPOKEN_FORMS[bare(rest)] ?? translitStem(rest);
  let article;
  if (proclitic === 'و' || proclitic === 'ف') {
    article = CONSONANT[proclitic] + (sun ? 'אִ' : 'אִלְ');
  } else if (proclitic) {
    // بال / كال / لل: bi- + l (moon) or bi- + the assimilated letter (sun)
    article = (proclitic === 'ل' ? 'לִ' : `${CONSONANT[proclitic]}ִ`) + (sun ? '' : 'לְ');
  } else {
    article = sun ? 'אִ' : 'אִלְ';
  }
  return lead + article + stem + trail;
}

/** Transliterate a word without article/proclitic: the letter-by-letter rules. */
function translitStem(word) {
  const chars = [...word];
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
    // א (ق, ء, hamza carriers) takes no dagesh, so a shadda doubles it: وقّف → ואאפ.
    const geminate = (he) => (he === 'א' && shadda ? 'אא' : he + dagesh);

    // Consonant + ا → long ā (…ַא)
    if (
      next && (next.ch === 'ا' || next.ch === 'آ') &&
      !hamzaCarrier && c !== 'و' && c !== 'ي'
    ) {
      const he = CONSONANT[c];
      out += geminate(he) + (vowel || 'ַ') + 'א';
      i = skipMarks(next.at + 1);
      // Word-final ـاء: the hamza is silent after the long ā (الأربعاء → אלארבעא).
      if (next.ch === 'ا' && chars[i] === 'ء' && !nextArabicLetter(skipMarks(i + 1))) i = skipMarks(i + 1);
      continue;
    }

    if (hamzaCarrier) {
      out += geminate('א') + (vowel || (c === 'آ' ? 'ַ' : ''));
      i = j;
      continue;
    }

    // Word-final ى (alif maqsura) is long ā, not ī: على → עלא, ليلى → לילא.
    if (c === 'ى' && !next) {
      out += 'א';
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
    const withDag = he.includes('ּ') ? he : geminate(he);
    out += withDag + vowel;
    i = j;
  }

  return out;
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

  // Words at even indexes, whitespace at odd ones.
  const parts = src.split(/(\s+)/);
  let out = '';
  for (let i = 0; i < parts.length; i += 2) {
    const tok = parts[i];
    const sep = parts[i + 1] ?? '';
    if (/^_+$/.test(tok)) { out += tok + sep; continue; }

    // Fixed expressions written as one Hebrew word (الحمد لله → אלחמדללה).
    const phrase = Object.entries(SPOKEN_PHRASES).find(([key]) => {
      const words = key.split(' ');
      return words.every((w, k) => i + 2 * k < parts.length && bare(splitCore(parts[i + 2 * k]).core) === w);
    });
    if (phrase) {
      const n = phrase[0].split(' ').length;
      out += splitCore(tok).lead + phrase[1] + splitCore(parts[i + 2 * (n - 1)]).trail + (parts[i + 2 * (n - 1) + 1] ?? '');
      i += 2 * (n - 1);
      continue;
    }

    // A lone و ("and") is a prefix in Hebrew too: و نص → ונצ.
    if (bare(splitCore(tok).core) === 'و' && parts[i + 2] !== undefined) {
      out += translitWord(tok);
      continue;
    }

    out += translitWord(tok) + sep;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Compare authored heTranslit to auto output after normalizeTranslit. */
export function translitMatches(ar, heTranslit, opts = {}) {
  const expected = normalizeTranslit(arabicToHebrew(ar, opts));
  const got = normalizeTranslit(heTranslit);
  return { ok: expected === got && expected.length > 0, expected, got };
}
