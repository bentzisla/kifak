/**
 * Hebrew transliteration (`heTranslit`) -> phonetically spelled, fully vocalized Arabic script.
 *
 * WHY: until native recordings exist, the placeholder audio is the device's Arabic TTS voice, which reads
 * the *authored* Arabic as Modern Standard Arabic (maʿa as-salāmah, q, final -at ...). `heTranslit` already
 * encodes the DIALECT pronunciation precisely (docs/04-curriculum.md §4), so we respell it in Arabic letters
 * + harakat the way the dialect sounds. The output is for the speech engine only and is never shown to learners.
 *
 * MAPPING RULES (all "§4" references are docs/04-curriculum.md §4, "שיטת התעתיק העברי"):
 *
 * Consonants (§4 table)
 *   א -> ء (glottal stop; also the dialect ʔ of ق)      ב/בּ -> ب      ג, ג' -> ج      ד -> د      ד' -> ذ
 *   ה -> ه      ו -> و      ז -> ز      ח -> ح      ח' -> خ      ט -> ط      ט' -> ظ      י -> ي      כ/כּ/ך -> ك
 *   ל -> ل      מ/ם -> م      נ/ן -> ن      ס -> س      ע -> ع      ע' -> غ      פ/ף -> ف (פּ -> ب)      צ/ץ -> ص      צ' -> ض
 *   ק -> ق (§4: only for a really pronounced q; unused in the current content)      ר -> ر
 *   ש -> ش (ׂ sin-dot -> س)      ת -> ت      ת' -> ث
 *   A geresh (' or ׳) after a letter is a modifier of that letter (§4: ג' צ' ח' ע' ט' ...), wherever it sits among the niqqud.
 *
 * Vowels (§4 "תנועות")
 *   short:  פתח/קמץ (ַ ָ) -> fatha    חיריק (ִ) -> kasra    סגול/צירה (ֶ ֵ) -> kasra (imāla e is the closest MSA vowel)
 *           קובוץ (ֻ) -> damma        חולם (ֹ) -> damma
 *   long (§4: ā = ַא, ī = ִי, ū = וּ, o = וֹ; e = ֵי is likewise long):
 *           ַא -> َا     ִי -> ِي     ֵי / ֶי -> ِي     וּ / ֻו -> ُو     וֹ -> ُو
 *           ַי (ay) -> َيْ     ַו (aw) -> َوْ
 *   A bare consonant followed by וּ / וֹ takes the damma (שוּ -> شُو).
 *   א right after a patah is the long-ā marker; any other bare א (after a long ā as in לַאא, after ִ ֻ, or with a
 *   sheva as in וַאְת) is a real glottal stop ء.
 *   Word-initial vowel carrier א: a/u -> أَ / أُ, i/e -> إِ   (mid-word consonantal א uses the same forms).
 *   Word-initial וּ (conjunction "wa/u", e.g. וּאִנְתִ) -> وَ.
 *
 * Sheva / sukun / gemination (§4 "שווא", "דגש")
 *   Sheva (or no vowel at all) on a consonant -> sukun ْ, except
 *     - word-initial sheva (תְפַצַּ'ל, מְעַלֵּם): Arabic cannot start with sukun, so it becomes a kasra (tifaddal, mi'allem);
 *     - a sukun consonant followed by the same consonant (לְלַ in אִלְחַמְדִלְלַה) merges into one geminate;
 *     - a word-final ה after a vowel carries no mark (it is the vowel's carrier, see below);
 *     - any other word-final consonant is left bare (no sukun): Azure ar-JO neural (and some device voices)
 *       often truncate a final sukun coda (e.g. شَاحِنْ → "shaah"); a bare ن/ك/م… is pronounced in full.
 *       A final فهمت is still dropped ("fihm"); dialectSafeTts adds a shadda on that word only.
 *   Dagesh = gemination -> shadda ّ (letter, shadda, vowel). §4 says dagesh on בּ/כּ/פּ marks distinction AND doubling,
 *   but the content writes every b/k with a dagesh (plain ב would be v), so on ב כ פ the dagesh is NOT read as doubling.
 *   On ת the dagesh doubles only after a short vowel mid-word. Word-final dagesh on ה or ת (אַהּ, סַמַחְתּ) is a mapiq,
 *   not doubling; on any other letter it is a real geminate (נֻצּ → نُصّ, רֻזּ → رُزّ, שְוַיּ → شِوَيّ).
 *
 * Consonant clusters (verified with Azure speech-to-text on the generated audio)
 *   Azure runs a word-internal VC1C2C3 (two sukun consonants in a row before a third consonant) together and swallows
 *   one of them: بَشْتْغِل is heard "bashtel", بِتِشْتْغِل "bitishghel", تِشْرْبِي "tishbi". Palestinian speech breaks the
 *   triple with a short i after the second consonant (bashtighel, ismiha, tishribi), so the second sukun is written
 *   as a kasra (إِسْمْهَا -> إِسْمِهَا). Applies to every word, not a word list; pronunciation stays dialectal.
 *
 * Endings
 *   final -ֶה / -ֵה -> ِه, final -ַה -> َه (the ה is a real written ه, NEVER ة: MSA TTS would read ة as -at / -a).
 *   Final short vowels on other letters are kept (אִנְתַ -> أِنْتَ).
 *   Final -Ct clusters were also sampled with speech-to-text: in a sentence the ت is kept (9 of 10 clips); a bare word
 *   sometimes loses it, and a shadda does not fix that reliably (3 of 10), so only the reported words get one
 *   (dialectSafeTts: فِهِمْت, شِرِبْت), and עַלֵיה (the ه after ِي is inaudible) is spelled َيْ.
 *
 * Text level
 *   Several alternatives "A / B" -> only the first (the caller already chose gender via byGender).
 *   Parenthesised hints "(לאישה)" and blanks "___" are dropped. ? -> ؟   , -> ،   · -> ،   ; -> ؛   ! and . kept.
 *   Hebrew words without any niqqud (editor notes) are dropped. Hebrew final letters are normalised to their regular forms.
 *   Empty input -> ''.
 */

const FATHA = 'َ';
const DAMMA = 'ُ';
const KASRA = 'ِ';
const SHADDA = 'ّ';
const SUKUN = 'ْ';

type Vowel = 'a' | 'i' | 'e' | 'u' | 'o';

const BASE: Record<string, string> = {
  א: 'ء', ב: 'ب', ג: 'ج', ד: 'د', ה: 'ه', ו: 'و', ז: 'ز', ח: 'ح', ט: 'ط', י: 'ي', כ: 'ك', ך: 'ك',
  ל: 'ل', מ: 'م', ם: 'م', נ: 'ن', ן: 'ن', ס: 'س', ע: 'ع', פ: 'ف', ף: 'ف', צ: 'ص', ץ: 'ص', ק: 'ق',
  ר: 'ر', ש: 'ش', ת: 'ت',
};
/** Letters with a geresh (§4). */
const GERESH: Record<string, string> = { ג: 'ج', ד: 'ذ', ח: 'خ', ט: 'ظ', ע: 'غ', צ: 'ض', ץ: 'ض', ת: 'ث', ז: 'ژ' };

const VOWEL_MARK: Record<number, Vowel> = {
  0x05b1: 'e', 0x05b2: 'a', 0x05b3: 'o', // hataf segol / patah / qamats
  0x05b4: 'i', 0x05b5: 'e', 0x05b6: 'e', 0x05b7: 'a', 0x05b8: 'a', 0x05b9: 'o', 0x05ba: 'o', 0x05bb: 'u',
};
const HARAKA: Record<Vowel, string> = { a: FATHA, i: KASRA, e: KASRA, u: DAMMA, o: DAMMA };

interface Cluster {
  ch: string; // normalised Hebrew base letter
  geresh: boolean;
  dagesh: boolean;
  sinDot: boolean;
  sheva: boolean;
  vowel?: Vowel;
}

const isLetter = (c: string) => c >= 'א' && c <= 'ת';

function normalizeFinal(c: string): string {
  return c === 'ך' ? 'כ' : c === 'ם' ? 'מ' : c === 'ן' ? 'נ' : c === 'ף' ? 'פ' : c === 'ץ' ? 'צ' : c;
}

function parseWord(word: string): Cluster[] {
  const out: Cluster[] = [];
  for (const c of word) {
    const code = c.codePointAt(0)!;
    if (isLetter(c)) {
      out.push({ ch: normalizeFinal(c), geresh: false, dagesh: false, sinDot: false, sheva: false });
      continue;
    }
    const cur = out[out.length - 1];
    if (!cur) continue;
    if (c === "'" || c === '׳' || c === '’') cur.geresh = true;
    else if (code === 0x05bc) cur.dagesh = true;
    else if (code === 0x05c2) cur.sinDot = true;
    else if (code === 0x05b0) cur.sheva = true;
    else if (VOWEL_MARK[code]) cur.vowel = VOWEL_MARK[code];
  }
  return out;
}

function letterOf(c: Cluster): string {
  if (c.geresh && GERESH[c.ch]) return GERESH[c.ch]!;
  if (c.ch === 'ש' && c.sinDot) return 'س';
  // פּ is p (וַאתְסַאפּ). Arabic has no p and writes it ب (واتساب); plain פ is f.
  if (c.ch === 'פ' && c.dagesh) return 'ب';
  return BASE[c.ch] ?? '';
}

const sameLetter = (a: Cluster, b: Cluster) => a.ch === b.ch && a.geresh === b.geresh;

type Role = { kind: 'cons' } | { kind: 'mater'; ar: string };

/** Decide, per cluster, whether it is a vowel letter (mater lectionis) of the previous consonant or a consonant. */
function assignRoles(cl: Cluster[]): Role[] {
  const roles: Role[] = [];
  for (let i = 0; i < cl.length; i++) {
    const c = cl[i]!;
    const prev = i > 0 ? cl[i - 1] : undefined;
    const prevCons = prev !== undefined && roles[i - 1]!.kind === 'cons';
    const pv = prevCons ? prev!.vowel : undefined;
    let role: Role = { kind: 'cons' };
    if (prevCons && !c.geresh && !c.sheva) {
      const bareC = !c.vowel;
      if (c.ch === 'א' && bareC && !c.dagesh && pv === 'a') role = { kind: 'mater', ar: 'ا' };
      else if (c.ch === 'י' && bareC && !c.dagesh && (pv === 'i' || pv === 'e')) role = { kind: 'mater', ar: 'ي' };
      else if (c.ch === 'י' && bareC && !c.dagesh && pv === 'a') role = { kind: 'mater', ar: 'يْ' }; // ay
      else if (c.ch === 'ו' && bareC && !c.dagesh && pv === 'u') role = { kind: 'mater', ar: 'و' };
      else if (c.ch === 'ו' && bareC && !c.dagesh && pv === 'a') role = { kind: 'mater', ar: 'وْ' }; // aw
      else if (c.ch === 'ו' && bareC && c.dagesh && (pv === undefined || pv === 'u')) role = { kind: 'mater', ar: 'و' }; // וּ
      else if (c.ch === 'ו' && c.vowel === 'o' && pv === undefined) role = { kind: 'mater', ar: 'و' }; // וֹ
    }
    roles.push(role);
  }
  return roles;
}

function convertWord(word: string): string {
  const cl = parseWord(word);
  const n = cl.length;
  if (n === 0) return '';
  const first = cl[0]!;
  // Word-initial conjunction וּ (wa/u): "וּאִנְתִ" -> وَ إِنْتِ
  if (first.ch === 'ו' && first.dagesh && !first.vowel && !first.sheva && n > 1) {
    return 'وَ' + convertWord(word.slice(cutAfterFirst(word)));
  }
  const roles = assignRoles(cl);
  let out = '';
  let prevSukun = false; // the previous emitted consonant carries a sukun (see "consonant clusters" in the header)
  for (let i = 0; i < n; i++) {
    const c = cl[i]!;
    const role = roles[i]!;
    if (role.kind === 'mater') {
      out += role.ar;
      prevSukun = false;
      continue;
    }
    const prev = i > 0 ? cl[i - 1]! : undefined;
    const prevRole = i > 0 ? roles[i - 1]! : undefined;
    const next = i + 1 < n ? cl[i + 1]! : undefined;
    const nextRole = i + 1 < n ? roles[i + 1]! : undefined;
    const isFinal = i === n - 1;
    const vowelless = !c.vowel;

    // sukun consonant + the same consonant -> one geminate, emitted by the second (לְלַ -> لَّ)
    if (i > 0 && vowelless && next && nextRole!.kind === 'cons' && sameLetter(c, next) && c.ch !== 'ה' && c.ch !== 'א') continue;
    const merged =
      i > 1 && prev !== undefined && prevRole!.kind === 'cons' && !prev.vowel && sameLetter(prev, c) && prev.ch !== 'ה' && prev.ch !== 'א';

    // vowel: own vowel, or damma when the next letter is a וּ / וֹ mater, otherwise none (sukun / initial schwa)
    let vowel: Vowel | undefined = c.vowel;
    if (!vowel && next && nextRole!.kind === 'mater' && nextRole!.ar === 'و' && !c.sheva) vowel = 'u';

    // gemination (see header: dagesh on ב כ פ is not doubling; ת only after a short vowel mid-word;
    // word-final ה/ת dagesh is mapiq; other word-final dagesh is a real geminate)
    let gem = merged;
    if (c.dagesh && i > 0) {
      if (c.ch === 'ב' || c.ch === 'כ' || c.ch === 'פ' || c.ch === 'ה') gem = gem || false;
      else if (c.ch === 'ת') gem = !isFinal && (!!prev && prevRole!.kind === 'cons' && !!prev.vowel);
      else gem = true;
    }

    let ar = letterOf(c);
    if (c.ch === 'א' && !c.geresh) ar = vowel === 'i' || vowel === 'e' ? 'إ' : 'أ';

    let mark = '';
    if (vowel) mark = HARAKA[vowel];
    else if (i === 0) mark = c.sheva ? KASRA : ''; // word-initial schwa -> kasra (tifaddal), never a leading sukun
    else if (isFinal) mark = ''; // bare coda (see header): final ה carrier, and Azure-safe final consonants
    else mark = SUKUN;
    if (gem && mark === SUKUN) mark = ''; // a geminate without a vowel (בִּדְּהַא) is just the shadda
    // Consonant clusters: two sukun consonants in a row before a third consonant (بَشْتْغِل) are run together by the
    // voice and one is swallowed. Palestinian speakers break such a triple with a short vowel after the second
    // consonant (bashtighel, ismiha, tishribi), so we write that vowel.
    if (mark === SUKUN && prevSukun && next && nextRole!.kind === 'cons') mark = KASRA;
    prevSukun = mark === SUKUN;
    out += ar + (gem ? SHADDA : '') + mark;
  }
  return out;
}

function cutAfterFirst(w: string): number {
  // index just after the first Hebrew letter cluster (letter + its marks)
  let i = 1;
  while (i < w.length && !isLetter(w[i]!)) i++;
  return i;
}

/** Convert the whole `heTranslit` string (may contain several words, punctuation, "A / B" alternatives). */
export function phoneticArabicFromTranslit(heTranslit: string): string {
  if (!heTranslit) return '';
  let s = heTranslit.normalize('NFC');
  const tail = /[?!.]\s*$/.exec(s.trimEnd())?.[0].trim() ?? '';
  s = s.split('/')[0] ?? '';
  if (tail && !/[?!.]\s*$/.test(s)) s = s.trimEnd() + tail;
  s = s.replace(/\([^)]*\)/g, ' ').replace(/_+/g, ' ').replace(/\+/g, ' ');
  let out = '';
  let word = '';
  const flush = () => {
    // unvocalised Hebrew (editor notes such as "כינוי") is not transliteration: skip it
    if (word && /[\u05b0-\u05c7]/.test(word)) out += convertWord(word);
    word = '';
  };
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    const inWord = isLetter(ch) || (code >= 0x05b0 && code <= 0x05c7) || ((ch === "'" || ch === '׳' || ch === '’') && word !== '');
    if (inWord) {
      word += ch;
      continue;
    }
    flush();
    if (ch === '?') out += '؟';
    else if (ch === ',' || ch === '·') out += '،';
    else if (ch === ';') out += '؛';
    else if (ch === '!' || ch === '.') out += ch;
    else if (/\s/.test(ch)) out += ' ';
    // anything else (quotes, dashes, stray ASCII) is dropped
  }
  flush();
  return dialectSafeTts(out.replace(/\s+([؟،؛!.])/g, '$1').replace(/\s+/g, ' ').trim());
}

/**
 * Azure neural + device Arabic voices still parse a few dialect spellings as MSA/verbs:
 *   نُص  → tanwīn "nussan";  إِطْنَعْش → Levantine b-imperfect "bitnaʿsh".
 * Whole-word respell only; the learner-facing heTranslit is unchanged.
 */
function dialectSafeTts(s: string): string {
  if (!s) return s;
  return s
    .replace(/(^|[^\u0600-\u06FF])نُص(?=$|[^\u0600-\u06FF])/g, '$1نُصّ')
    .replace(/(^|[^\u0600-\u06FF])إِطْنَعْشْ?(?=$|[^\u0600-\u06FF])/g, '$1اِطْنَعْش')
    // فهمت: Azure drops the final ت ("fihm"). A shadda releases it. Other -Ct words (بنت, سبت) stay bare.
    .replace(/فِهِمْت(?=$|[^\u0600-\u06FF])/g, 'فِهِمْتّ')
    // شِرِبْت ("I drank"): the ت is dropped ("shirib"; learner report, confirmed by speech-to-text); the same shadda keeps it.
    .replace(/(^|[^؀-ۿ])شِرِبْت(?=$|[^؀-ۿ])/g, '$1شِرِبْتّ')
    // עַלֵיה (ʿaleh): the final ه after ِي is inaudible ("ʿali"). The diphthong spelling َيْ is the same Levantine sound
    // (ʿaleh ~ ʿalayh, not MSA ʿalayhi) and keeps the ه.
    .replace(/(^|[^؀-ۿ])عَلِيه(?=$|[^؀-ۿ])/g, '$1عَلَيْه');
}
