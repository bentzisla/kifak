// The text pilot.mjs and retake.mjs send for a line: its `field`, or (field ar) its Arabic with the respelling table,
// --qaf, --tha and --imala applied. See pilot.mjs for what each rule does.
import { readFileSync } from 'node:fs';

const hePunct = /[.,!?:·]/g;
const arPunct = /[.,!?:؟،·]/g;
// heTranslit word ending in e: segol or tsere (docs/04 §4), then any other marks (a dagesh in NFC order, or the geresh
// of ג' / צ' / ח': תַלַּאגֶ'ה, which until 2026-11-24 kept ثلّاجة out of --imala and Ben marked it in u14), then ה.
const endsInE = /[ֵֶ][ְ-ׇ'׳]*ה$/;
const endsInIk = /ִּ?כּ?$|ִּכּ?$/;
const harakat = /[ً-ْ]/g;

// Words line up by position when both sides have the same number of words and every Arabic word ending in ة sits
// opposite a heTranslit word ending in ה (-a/-e) or ת (construct): an offset pairing breaks that somewhere.
const alignedPairs = (arBare, heBare) =>
  arBare.length === heBare.length && arBare.every((w, i) => !w.endsWith('ة') || /[הת]$/.test(heBare[i]));

// --rules: two patterns from Ben's catch-up marks (u09-u17, 2026-11-08 to 2026-11-24), for words no table row covers.
// (1) A vowel after the final t of a past verb: v4 and v3 say -tu (1sg/2sg قعدت a'adtu, اتّصلت ittaṣaltu, تمشّيت,
//     رحت, عملت, وصلت, لقيت, خلّصت). A sukun on the ت fixed it in most picks (FIXES.md: كنتْ). It applies when the
//     heTranslit word ends in ת with no vowel after it and the Arabic word ends in a ت with no mark on it. Only ت:
//     a sukun on every final consonant would have changed 436 of the 536 u18-u29 catch-up lines, most of them words
//     Ben passes (شمس, غيم, اليوم); a noun's tanwin (مكان, مشتاق, رشح) gets a table row instead (2026-11-24).
// (2) The article before a sun letter: v4 reads الطاولة as al-ṭawle when the course says iṭ-ṭawle (u13 الطيّارة,
//     u14 الطاولة, الثلّاجة, u31 التسليم). When the heTranslit word starts with אִ and a doubled letter (not ל), send
//     إ + that letter with a shadda (إطّاولة, إتّلّاجة). Only before ت, ث and ط, the letters Ben's picks showed it on:
//     before ش it broke the word (u18 الشغل sent إشّغُل, a pause and a wrong word in every take, Ben 2026-11-29).
// After the last Hebrew letter, shva, dagesh, shin/sin dot or a geresh say nothing about a vowel; once they are stripped,
// a word ending in a consonant ends in a letter, and one ending in a vowel ends in a vowel point or א/ה/ו/י.
const endsInConsonant = (heWord) => {
  const w = heWord.replace(/[ְּׁׂ'׳]+$/, '');
  const last = w.at(-1) ?? '';
  return /[א-ת]/.test(last) && !/[אהוי]/.test(last);
};
// The sun letters the rule rewrites: only the ones a pick showed it fixes (see (2) above).
const sunLetters = 'تثط';
// אִ, a letter, its points, and a dagesh among them: the article assimilated (אִטַּ, אִתַּ).
const startsAssimilated = /^אִ([א-ת])[ְ-ׇֻׁׂ]*ּ/;

// --vowel: full vowelling read off the heTranslit (u36 round 1, Ben 2026-11-26: it won 29 of 32 picks; FIXES.md). Each
// Arabic letter is paired with the Hebrew letter it transliterates and gets that letter's vowel: patah/qamats a (fatha),
// hiriq/tsere/segol i or e (kasra), qubuts/holam u or o (damma), shva or no point a sukun (also on the last letter).
// א/ו/י/ה with no point of their own are vowel letters (matres): they pair with ا/و/ي/ى/ة and carry nothing; a pointless
// consonant before וּ / וֹ gets a damma. A shadda already in the Arabic word stays. When the letters do not pair up one
// for one (a word the transliteration writes differently), the word is left as it was.
const heVowel = { 'ַ': 'َ', 'ָ': 'َ', 'ֲ': 'َ', 'ִ': 'ِ', 'ֵ': 'ِ', 'ֶ': 'ِ', 'ֱ': 'ِ', 'ֻ': 'ُ', 'ֹ': 'ُ', 'ֳ': 'ُ', 'ְ': 'ْ' };
const heTokens = (heWord) => {
  const out = [];
  for (const ch of heWord.normalize('NFC')) {
    if (/[א-ת]/.test(ch)) out.push({ letter: ch, marks: '' });
    else if (out.length) out.at(-1).marks += ch;
  }
  for (const [i, t] of out.entries()) {
    const vowel = [...t.marks].find((m) => heVowel[m]);
    t.vowel = vowel ? heVowel[vowel] : '';
    const dot = t.marks.includes('ּ');
    const prev = out[i - 1];
    // ו with a dot (shuruk) or holam after a letter with no vowel, or at the start: the vowel u/o, not a consonant
    if (t.letter === 'ו' && (dot || t.marks.includes('ֹ')) && (!prev || !prev.vowel)) t.mater = 'u';
    // א/י/ה (and a bare ו) with no point of their own after a vowel: a vowel letter
    else if (/[אוי]/.test(t.letter) && !t.vowel && !dot && prev) t.mater = 'long';
    else if (t.letter === 'ה' && !t.vowel && !dot && i === out.length - 1) t.mater = 'end';
  }
  return out;
};
const arLong = 'اآىة';
export function vowelize(arWord, heWord) {
  const letters = [...arWord.replace(/[ًٌٍَُِْ]/g, '')].reduce((acc, ch) => {
    if (ch === 'ّ' && acc.length) acc.at(-1).shadda = true;
    else acc.push({ ch, shadda: false });
    return acc;
  }, []);
  if (!letters.length || letters.some((l) => !/[ء-ي]/.test(l.ch))) return arWord;
  const he = heTokens(heWord);
  let out = '';
  let j = 0;
  for (const { ch, shadda } of letters) {
    // a Hebrew vowel letter the Arabic does not write (الشغل אִשֻּׁע'וֹל): its vowel is already on the letter before
    while (he[j]?.mater && !arLong.includes(ch) && !/[وي]/.test(ch) && !(ch === 'ه' && he[j].mater === 'end') &&
      !(/[ءأؤئ]/.test(ch) && he[j].letter === 'א')) j += 1;
    const t = he[j];
    if (!t) return arWord;
    const sh = shadda ? 'ّ' : '';
    if (arLong.includes(ch) || (/[وي]/.test(ch) && t.mater)) {
      const pairs = /[אוי]/.test(t.letter) || (ch === 'ة' && /[הת]/.test(t.letter));
      // the article's ا, which the transliteration leaves out after a prefix (بالبيت בִּלְבֵּית)
      if (!pairs && ch === 'ا') { out += ch; continue; }
      if (!pairs) return arWord;
      // ة is sent as the sound the heTranslit gives it: ه for a final -a (ה), ت for a construct -at (ת). Sent as ة,
      // v4 read إدّكتورة and إسّاعة with -at (u37 v6, Ben 2026-11-26: "אִדִּכְּתוֹרַה נאמר אִדִּכְּתוֹרַת").
      if (ch === 'ة') { out += t.letter === 'ת' ? 'ت' : 'ه'; j += 1; continue; }
      // a vowel letter carries nothing; ا as a consonant (אִ at the start) takes its vowel
      out += ch + (t.mater || ch === 'آ' ? '' : sh + t.vowel);
      j += 1;
      continue;
    }
    j += 1;
    // a final ه after imala, and a hamza written for a final א (حق חַא → حأ): a sukun
    if (t.mater) { out += ch + sh + 'ْ'; continue; }
    const vowel = t.vowel || (he[j]?.mater === 'u' ? 'ُ' : 'ْ');
    out += ch + sh + vowel;
  }
  // a final ה the Arabic does not write (إنتَ אִנְתֶה): its -e cannot be shown, so the word stays as it was
  while (he[j]?.mater && he[j].mater !== 'end') j += 1;
  return j === he.length ? out.normalize('NFC') : arWord;
}

// (3) --vowel and the article before a sun letter that (2) leaves alone (not ت, ث, ط) but the heTranslit shows
//     assimilated: the article stays written and the rest is vowelled with the sun letter doubled (الشغل אִשֻּׁע'וֹל →
//     الشُّغُلْ). Ben picked الشُّغُل for Karim's أنا بحبّ الشغل معك, where every إ spelling failed (3f2c4f0f5eaa50ce.t2,
//     u36 round 2, 2026-11-27); without it the word would go out bare and lose its ة (الدكتورة read -at, u37 v6).
//     The same after a one-letter prefix (بالسيّارة בִּסַּיַּארַה → بِالسَّيَّارَه): the prefix keeps its vowel and the article
//     is written after it. Without this, vowelize paired the article's ل with the sun letter's point and sent بِالَسَيارَه
//     (u36 l16, 2026-11-29), or left the word bare (بالشغل).
const prefixAssimilated = /^[א-ת][ְ-ׇֻׁׂ]*([א-ת])[ְ-ׇֻׁׂ]*ּ/;
const sunHe = { س: 'ס', ش: 'ש', ص: 'צ', ض: 'צ', ز: 'ז', ر: 'ר', د: 'ד', ذ: 'דז', ن: 'נ', ظ: 'טז', ت: 'ת', ث: 'ת', ط: 'ט' };
export function vowelizeWord(arWord, heWord) {
  // The name of God (الله, والله, بالله, لله) goes out as written. Vowelled from אַלְלַה / וַלְלַה it came out اَلْلَهْ and
  // وَالْلَهْ, a spelling no one had heard (10 lines of u36-u40 round 2, 2026-11-30), while the bare word is in the clips
  // Ben passed since u01.
  if (/لله$/.test(arWord.replace(/[ً-ْ]/g, ''))) return arWord;
  const sun = heWord.match(startsAssimilated);
  const art = arWord.match(/^ال([^\sً-ْ])/);
  if (sun && sun[1] !== 'ל' && art && !sunLetters.includes(art[1])) {
    const stem = arWord.slice(2).replace(/^([^\sً-ْ])ّ?/, '$1ّ');
    const out = vowelize(stem, heWord.replace(/^אִ/, ''));
    if (out !== stem) return `ال${out}`;
  }
  const pre = arWord.match(/^([وبلفك])ال([^\sً-ْ])/);
  const preSun = heWord.match(prefixAssimilated);
  if (pre && preSun && sunHe[pre[2]]?.includes(preSun[1])) {
    const stem = pre[1] + arWord.slice(3).replace(/^([^\sً-ْ])ّ?/, '$1ّ');
    const out = vowelize(stem, heWord);
    if (out !== stem) return out.replace(/^([^\sً-ْ][ً-ْ]*)/, '$1ال');
  }
  return vowelize(arWord, heWord);
}

// One reading of a word, however its heTranslit is typed: each letter with its geresh and its vowel, in a fixed order.
// A respelling row is matched on its Arabic word and its heTranslit, so that two readings of one spelling get their own
// rows (سمعت: סְמִעְת "I heard", סִמְעַת "she heard"). Until 2026-12-14 the heTranslit had to be the row's string exactly,
// and a lesson that typed the same reading another way went out without the fix Ben had picked for that word:
//  - a letter's marks in another order (בְּ as shva + dagesh or dagesh + shva), or the geresh after the vowel (חַ' / ח'ַ);
//  - no shin dot (u42 בַּשוּף beside בַּשׁוּף; the course writes no sin) or no dagesh (u38 מִשְתַאא beside u16's מִשְתַּאא):
//    a dagesh says nothing the row's Arabic word, shadda included, does not say (--vowel takes the shadda from the
//    Arabic too). Only וּ with no vowel of its own is kept: there the dot is the vowel u;
//  - a patah for a qamats (u38 אַאלַת beside u18's אָאלַת, whose row sends the آلَتْ Ben picked): one a, as in heVowel;
//  - a shva written or left out (גְ'דִיד / ג'דִיד): no vowel either way (docs/04 §4 writes it only inside a word).
// e (segol, tsere) stays apart from i, and o from u. Punctuation left on the word is skipped as well.
// The points are written as escapes: 05b0 shva, 05b2 hataf patah, 05b7 patah, 05b8 qamats, 05b1-05bb the vowel points
// from hataf segol to qubuts, 05c7 qamats qatan, 05bc dagesh / shuruk, 05c1 shin dot, 05c2 sin dot, 05d5 vav.
const vowelPoint = /[\u05b1-\u05bb\u05c7]/;
const aPoint = /[\u05b2\u05b7\u05b8]/;
const reading = (heWord) => {
  const out = [];
  for (const ch of heWord) {
    if (/[\u05d0-\u05ea]/.test(ch)) out.push({ letter: ch, geresh: '', dot: false, points: new Set() });
    else if (!out.length) continue;
    else if (/['\u05f3\u2019]/.test(ch)) out.at(-1).geresh = "'";
    else if (ch === '\u05bc') out.at(-1).dot = true;
    else if (aPoint.test(ch)) out.at(-1).points.add('\u05b7');
    else if (vowelPoint.test(ch) || ch === '\u05c2') out.at(-1).points.add(ch);
  }
  return out
    .map((t) => t.letter + t.geresh + [...t.points].sort().join('') + (t.letter === '\u05d5' && t.dot && !t.points.size ? '\u05bc' : ''))
    .join('');
};

/**
 * The respelling row of an Arabic word in a line: the row with that word whose heTranslit is one of the line's words
 * (`he`), as written, or else in the same reading.
 */
const respellRow = (respell, word, he) => {
  const exact = respell.find((e) => e.ar === word && he.includes(e.heTranslit));
  if (exact) return exact;
  const read = new Set(he.map(reading));
  read.delete('');
  return respell.find((e) => e.ar === word && read.has(reading(e.heTranslit)));
};

// Returns { text, unheard }: unheard lists the respell rows marked "heard": false that the text used, so their clips
// get a listen first.
export const makeTextOf = ({ field = 'ar', qaf = false, tha = false, imala = false, rules = false, vowel = false, respell = [] }) => (line) => {
  if (field !== 'ar') return { text: line[field], unheard: [] };
  const heBare = line.heTranslit.split(/\s+/).map((w) => w.replace(hePunct, ''));
  // A word may carry the conjunction و (Hebrew ו with its vowel), which the table entries leave out.
  const he = heBare.flatMap((w) => [w, w.replace(/^ו[ְ-ּ]*/, '')]);
  const arWords = line.ar.split(/(\s+)/).filter((w) => !/^\s+$/.test(w));
  const arBare = arWords.map((w) => w.replace(arPunct, ''));
  const aligned = alignedPairs(arBare, heBare);
  const unheard = [];
  let index = -1;
  const text = line.ar
    .split(/(\s+)/)
    .map((w) => {
      if (/^\s+$/.test(w)) return w;
      index += 1;
      const bare = arBare[index];
      for (const word of [bare, bare.replace(/^و/, '')]) {
        const r = respellRow(respell, word, he);
        if (r) {
          if (r.heard === false) unheard.push(r.ar);
          return w.replace(word, r.send);
        }
      }
      if (!aligned) return w;
      const heWord = heBare[index];
      let out = w;
      if (qaf && out.includes('ق') && !heWord.includes('ק')) out = out.replaceAll('ق', 'أ');
      // ث and ذ (docs/04 §2: said t and d, or s and z in some words): v4 says th / dh, so send the letter the heTranslit
      // word shows (ثلاثين תְלַאתִין → تلاتين, آذار אַדַאר → آدار). Ben, 2026-10-24: "T becomes TH a lot".
      if (tha && out.includes('ث')) out = out.replaceAll('ث', heWord.includes('ס') && !heWord.includes('ת') ? 'س' : 'ت');
      if (tha && out.includes('ذ')) out = out.replaceAll('ذ', heWord.includes('ז') && !heWord.includes('ד') ? 'ز' : 'د');
      if (imala && bare.endsWith('ة') && endsInE.test(heWord)) out = out.replace(/ة(?=[.,!?:؟،·]*$)/, 'ِهْ');
      // -ik, the 2nd person feminine after a consonant (heTranslit ends in hiriq + kaf with no vowel of its own: מַעִכּ):
      // v4 reads a final كِ as -aki and a bare ك as -ak, so send the kasra on the letter before the ك and none on the ك
      // (معكِ → معِك, رأيكِ → رأيِك, أكلك → أكلِك). -ki after a long vowel (يعطيكِ, יַעְטִיכִּ) has the hiriq after the kaf.
      if (bare.replace(harakat, '').endsWith('ك') && endsInIk.test(heWord)) {
        out = out.replace(/([^\sً-ْ])([ً-ْ]*)كِ?(?=[.,!?:؟،·]*$)/, (m, c, marks) =>
          marks.includes('ِ') ? `${c}${marks}ك` : `${c}${marks.replace(/[َُْ]/g, '')}ِك`);
      }
      if (rules) {
        // (2) the article before a sun letter, when the heTranslit shows it assimilated
        const sun = heWord.match(startsAssimilated);
        if (sun && sun[1] !== 'ל') {
          out = out.replace(/^ال([ً-ْ]*)([^\sً-ْ])([ً-ْ]*)/, (m, a, c, marks) =>
            sunLetters.includes(c) ? `إ${c}ّ${marks.replace('ّ', '')}` : m);
        }
        // (1) a sukun on the final ت of a past verb
        if (endsInConsonant(heWord) && /ת$/.test(heWord.replace(/[ְּ]+$/, ''))) {
          out = out.replace(/ت(?=[.,!?:؟،·]*$)/, 'تْ');
        }
      }
      if (vowel) {
        const m = out.match(/^([.,!?:؟،·]*)(.*?)([.,!?:؟،·]*)$/);
        out = m[1] + vowelizeWord(m[2], heWord) + m[3];
      }
      return out;
    })
    .join('');
  // آه before a comma comes out a drawn-out sigh; a full stop after it worked (FIXES.md, u09 catch-up; the u37 v6 run sent
  // آهْ، and Ben heard "אהההה" again, 2026-11-26).
  const ah = rules || vowel ? text.replace(/(^|\s)[آأ][َ]?هْ?،/g, '$1أه.') : text;
  // An arrow in a comparison table is read as the word for arrow; a pause is meant. The middle dot of a word list ran
  // the words together (قلتلّو heard altillo, u35); a comma won both lists it was offered in (u35 r2, Ben 2026-12-05).
  const listed = rules || vowel ? ah.replace(/\s*·\s*/g, '، ') : ah;
  return { text: listed.replaceAll('←', '،'), unheard };
};

/**
 * The respelling rows a line uses (the same match as makeTextOf): a word a model already got wrong once, so the line's
 * clip is always heard (ADR 0031 §2).
 */
export function respellHits(line, respell = []) {
  const heBare = line.heTranslit.split(/\s+/).map((w) => w.replace(hePunct, ''));
  const he = heBare.flatMap((w) => [w, w.replace(/^ו[ְ-ּ]*/, '')]);
  const hits = [];
  for (const w of line.ar.split(/\s+/).filter(Boolean)) {
    const bare = w.replace(arPunct, '');
    const r = [bare, bare.replace(/^و/, '')].map((word) => respellRow(respell, word, he)).find(Boolean);
    if (r) hits.push(r);
  }
  return hits;
}

/**
 * The options every new take is made with today (README; FIXES.md: full vowelling read off the heTranslit won where a
 * respelling had failed). stale.mjs compares each take Ben has not heard yet with this text, so a take made before a
 * fix is made again before it reaches a listening page (Ben, 2026-12-02).
 */
export const STANDARD_ARGS = ['--respell', 'tools/tts-eleven/respell.json', '--qaf', '--imala', '--rules', '--vowel', '--tha'];

/** What a take records about how its text was made (pilot.mjs and retake.mjs write it next to the text). */
export const optionsRecord = (o) => ({
  qaf: !!o.qaf,
  tha: !!o.tha,
  imala: !!o.imala,
  rules: !!o.rules,
  vowel: !!o.vowel,
  respell: (o.respell?.length ?? 0) > 0,
});

// The options both scripts take: --text, --qaf, --tha, --imala, --rules, --vowel, --respell <file>.
export const textOptions = (args, opt) => ({
  field: opt('text') ?? 'ar',
  qaf: args.includes('--qaf'),
  tha: args.includes('--tha'),
  imala: args.includes('--imala'),
  rules: args.includes('--rules'),
  vowel: args.includes('--vowel'),
  respell: opt('respell') ? JSON.parse(readFileSync(opt('respell'), 'utf8')) : [],
});
