// Run: node --test tools/tts-eleven
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTextOf, respellHits } from './text.mjs';

const respell = [
  { ar: 'هو', heTranslit: 'הֻוֶּה', send: 'هُوِّهْ' },
  { ar: 'شاطرة', heTranslit: 'שַאטְרֶה', send: 'شاطْرِه', heard: false },
];
const textOf = makeTextOf({ qaf: true, imala: true, respell });
const text = (ar, heTranslit) => textOf({ ar, heTranslit }).text;

test('imala writes a final ة as ِهْ when the heTranslit word ends in e', () => {
  assert.equal(text('مدرسة كبيرة', 'מַדְרַסֶה כְּבִירֶה'), 'مدرسِهْ كبيرِهْ');
  assert.equal(text('ساعة', 'סַאעַה'), 'ساعة');
});

test('imala sees a dagesh between segol and ה, and a tsere', () => {
  assert.equal(text('ما في شبكة', 'מַא פִי שַׁבַּכֶּה'), 'ما في شبكِهْ');
  // The shadda stays where it was, before the kasra the rule adds.
  assert.equal(text('ما عندي فكّة.', 'מַא עִנְדִי פַכֶּה.'), 'ما عندي فكِّهْ.');
  assert.equal(text('شركة', 'שִׁרְכֵּה'), 'شركِهْ');
});

test('qaf writes ق as أ when the heTranslit word has no ק', () => {
  assert.equal(text('قريبة كتير', 'אַרִיבֶה כְּתִיר'), 'أريبِهْ كتير');
});

test('qaf and imala leave a line alone when its words do not line up', () => {
  assert.equal(text('قريبة المدرسة جدا', 'כְּתִיר אַרִיבֶה אִלְמַדְרַסֶה'), 'قريبة المدرسة جدا');
  assert.equal(text('قريبة جدا', 'אַרִיבֶה'), 'قريبة جدا');
});

test('table rows win, also after the conjunction و, and report rows not yet heard', () => {
  assert.deepEqual(textOf({ ar: 'وهو شاطرة', heTranslit: 'וְהֻוֶּה שַאטְרֶה' }), {
    text: 'وهُوِّهْ شاطْرِه',
    unheard: ['شاطرة'],
  });
});

test('another field is sent as is', () => {
  assert.equal(makeTextOf({ field: 'ttsText' })({ ttsText: 'x' }).text, 'x');
});

test('an arrow is sent as a comma', () => {
  assert.equal(text('كبير ← أكبر', 'כְּבִיר ← אַכְבַּר'), 'كبير ، أكبر');
});

test('-ik after a consonant moves the kasra before the ك (u28, Ben 2026-10-23)', () => {
  assert.equal(text('معكِ حق', 'מַעִכּ חַא'), 'معِك حأ');
  assert.equal(text('شو رأيكِ؟', 'שוּ רַאְיִכּ?'), 'شو رأيِك؟');
  assert.equal(text('أكلك أحلى أكل!', 'אַכְּלִכּ אַחְלַא אַכֶל!'), 'أكلِك أحلى أكل!');
  assert.equal(text('ولا يهمِّك.', 'וַלַא יְהִמִּכּ.'), 'ولا يهمِّك.');
});

test('-ik leaves -ki after a long vowel and the masculine -ak alone', () => {
  assert.equal(text('يعطيكِ العافية', 'יַעְטִיכִּ אִלְעַאפְיֶה'), 'يعطيكِ العافيِهْ');
  assert.equal(text('معك حق', 'מַעַכּ חַא'), 'معك حأ');
});

test('tha writes ث and ذ as the letter the heTranslit word shows (Ben, 2026-10-24: "T becomes TH a lot")', () => {
  const tha = makeTextOf({ qaf: true, tha: true, imala: true, respell: [] });
  const t = (ar, heTranslit) => tha({ ar, heTranslit }).text;
  assert.equal(t('ثلاثين شيكل', 'תְלַאתִין שֵיכֶּל'), 'تلاتين شيكل');
  assert.equal(t('كانون الثاني', 'כַּאנוּן אִתַּאנִי'), 'كانون التاني');
  assert.equal(t('آذار', 'אַדַאר'), 'آدار');
  assert.equal(t('إذا', 'אִזַא'), 'إزا');
  assert.equal(t('مثلا', 'מַסַלַן'), 'مسلا');
  // Without the flag nothing changes, and a line whose words do not line up is left alone.
  assert.equal(text('ثلاثين', 'תְלַאתִין'), 'ثلاثين');
  assert.equal(t('ثلاثين شيكل جديد', 'תְלַאתִין שֵיכֶּל'), 'ثلاثين شيكل جديد');
});

const ruled = makeTextOf({ qaf: true, imala: true, tha: true, rules: true, respell });
const rt = (ar, heTranslit) => ruled({ ar, heTranslit }).text;

test('--rules: a sukun on a final ת/ت (past 1sg/2sg -t, said -tu)', () => {
  assert.equal(rt('قعدت بالبيت', 'אַעַדְת בִּלְבֵּית'), 'أعدتْ بالبيتْ');
  assert.equal(rt('رحت على حيفا وتمشّيت.', 'רֻחְת עַלַא חֵיפַא וּתְמַשֵּׁית.'), 'رحتْ على حيفا وتمشّيتْ.');
});

test('--rules: no sukun on any other final consonant, on a vowel, or on a ت already marked', () => {
  assert.equal(rt('في مكان قريب؟', 'פִי מַכַּאן אַרִיבּ?'), 'في مكان أريب؟');
  assert.equal(rt('بدّي شاي', 'בִּדִּי שַאי'), 'بدّي شاي');
  assert.equal(rt('فاتت', 'פַאתַת'), 'فاتتْ');
  assert.equal(rt('بنتِ', 'בִּנְת'), 'بنتِ');
  assert.equal(rt('معك', 'מַעִכּ'), 'معِك');
});

test('--rules: the article assimilated before a sun letter, only when the heTranslit shows it', () => {
  assert.equal(rt('الطاولة', 'אִטַּאוְלֶה'), 'إطّاولِهْ');
  assert.equal(rt('الثلّاجة', "אִתַּלַּאגֶ'ה"), 'إتّلّاجِهْ');
  assert.equal(rt('الثالث', 'אִתַּאלֶת'), 'إتّالتْ');
  // not before the other sun letters: إشّغُل broke الشغل (u18, Ben 2026-11-29)
  assert.equal(rt('الشغل', "אִשֻּׁע'וֹל"), 'الشغل');
  assert.equal(rt('الكلب', 'אִלְכַּלְבּ'), 'الكلب');
  assert.equal(rt('الطاولة', 'אִלְטַאוְלֶה'), 'الطاولِهْ');
});

test('--rules: a table row still wins, and without --rules nothing changes', () => {
  assert.equal(rt('هو', 'הֻוֶּה'), 'هُوِّهْ');
  assert.equal(text('قعدت بالبيت', 'אַעַדְת בִּלְבֵּית'), 'أعدت بالبيت');
});

test("imala sees the geresh of ג' / צ' / ח' before the final ה", () => {
  assert.equal(text('ثلّاجة', "תַלַּאגֶ'ה"), 'ثلّاجِهْ');
});

const vowelled = makeTextOf({ qaf: true, imala: true, tha: true, rules: true, vowel: true, respell });
const vt = (ar, heTranslit) => vowelled({ ar, heTranslit }).text;

test('--vowel: the full vowelling of the heTranslit, as in the u36 round-1 winners (Ben 2026-11-26)', () => {
  assert.equal(vt('كنت', 'כֻּנְת'), 'كُنْتْ');
  assert.equal(vt('كان قلتلّك', 'כַּאן אֻלְתִלַּכּ'), 'كَانْ أُلْتِلَّكْ');
  assert.equal(vt('ربحت', 'רְבִּחְת'), 'رْبِحْتْ');
  assert.equal(vt('شو منعمل؟', 'שוּ מְנִעְמַל?'), 'شُو مْنِعْمَلْ؟');
  // The winner was إِزَا في وَءْتْ; وَءْتْ is the وقت table row, the rule alone gives the --qaf أ.
  assert.equal(vt('إذا في وقت', 'אִזַא פִי וַאְת'), 'إِزَا فِي وَأْتْ');
});

test('--vowel: the article ا the heTranslit leaves out, a long vowel the Arabic leaves out, imala and the rules', () => {
  assert.equal(vt('عملنا كعكة بالبيت.', 'עְמִלְנַא כַּעְכֶּה בִּלְבֵּית.'), 'عْمِلْنَا كَعْكِهْ بِالْبِيتْ.');
  // before ش the article stays written (PR 350: إشّغُل broke الشغل; Ben picked الشُّغُل, u36 round 2)
  assert.equal(vt('بترك الشغل', "בַּתְרֻכּ אִשֻּׁע'וֹל"), 'بَتْرُكْ الشُّغُلْ');
  assert.equal(vt('مش مشكلة', 'מִש מֻשְכְּלֶה'), 'مِشْ مُشْكْلِهْ');
  // after a prefix too: the prefix keeps its vowel, the article is written after it (u36 l16 بالسيّارة, 2026-11-29)
  assert.equal(vt('منروح بالسيّارة', 'מִנְרוּח בִּסַּיַּארַה'), 'مِنْرُوحْ بِالسَّيَّارَه');
  assert.equal(vt('بالشغل', "בִּשֻּׁע'וֹל"), 'بِالشُّغُلْ');
  // ل is not rewritten: الليل already writes both ل, and the word goes out as it was
  assert.equal(vt('بالليل', 'בִּלֵּיל'), 'بالليل');
});

test('--vowel: a word whose letters do not pair up stays as it was, and a table row still wins', () => {
  assert.equal(vt('أهلا وسهلا', 'אַהְלַן וּסַהְלַן'), 'أهلا وسهلا');
  // إنتَ אִנְתֶה: the final -e has no Arabic letter, so the rule would read inti
  assert.equal(vt('إنتَ', 'אִנְתֶה'), 'إنتَ');
  assert.equal(vt('هو', 'הֻוֶּה'), 'هُوِّهْ');
  // without --vowel nothing changes
  assert.equal(rt('ربحت', 'רְבִּחְת'), 'ربحتْ');
});

test('--vowel: a final ة goes out as the heTranslit sounds it, ه for -a and ت for a construct -at (u37 v6, Ben 2026-11-26)', () => {
  assert.equal(vt('الدكتورة', 'אִדִּכְּתוֹרַה'), 'الدِّكْتُورَه');
  assert.equal(vt('الساعة عشرة', 'אִסַּאעַה עַשְרַה'), 'السَّاعَه عَشْرَه');
  // ط keeps the إ spelling of --rules (u13, u14 picks)
  assert.equal(vt('الطاولة', 'אִטַּאוְלֶה'), 'إِطَّاوْلِهْ');
  assert.equal(vt('ساعة', 'סַאעַת'), 'سَاعَت');
  // imala words keep the -e
  assert.equal(vt('مشكلة', 'מֻשְכְּלֶה'), 'مُشْكْلِهْ');
});

test('--vowel: the name of God goes out as written (it came out اَلْلَهْ, u36-u40 round 2)', () => {
  assert.equal(vt('الله يرحمو.', 'אַלְלַה יִרְחַמוֹ.'), 'الله يِرْحَمُو.');
  assert.equal(vt('والله؟ مبروك!', 'וַלְלַה? מַבְּרוּכּ!'), 'والله؟ مَبْرُوكْ!');
  assert.equal(vt('الحمد لله.', 'אִלְחַמְד לִלַּה.'), 'اِلْحَمْدْ لله.');
});

test('--rules / --vowel: آه before a comma gets a full stop (a sigh otherwise)', () => {
  assert.equal(vt('آه، بستنّاك', 'אַהּ, בַּסְתַנַּאכּ'), 'أه. بَسْتَنَّاكْ');
  assert.equal(rt('آه، بدّي', 'אַהּ, בִּדִּי'), 'أه. بدّي');
  assert.equal(text('آه، بدّي', 'אַהּ, בִּדִּי'), 'آه، بدّي');
});

// The rows of words Ben marked, as respell.json has them, beside the same words as later lessons write them.
const picked = [
  { ar: 'مشتاق', heTranslit: 'מִשְתַּאא', send: 'مِشْتاءْ' },
  { ar: 'بشوف', heTranslit: 'בַּשׁוּף', send: 'بَشوف' },
  { ar: 'جاهزة', heTranslit: "ג'ַאהְזֶה", send: 'جاهْزِهْ' },
  // bet, shva, dagesh; the lessons of u08 write bet, dagesh, shva
  { ar: 'بتعملي', heTranslit: '\u05d1\u05b0\u05bc\u05ea\u05b4\u05e2\u05b0\u05de\u05b0\u05dc\u05b4\u05d9', send: 'بِتِعِمْلي' },
  { ar: 'سمعت', heTranslit: 'סִמְעַת', send: 'سِمْعَت' },
];
const pickedText = makeTextOf({ qaf: true, imala: true, tha: true, rules: true, vowel: true, respell: picked });
const pt = (ar, heTranslit) => pickedText({ ar, heTranslit }).text;

test('a table row fires for the same word written another way: no dagesh, no shin dot, the geresh or the marks in another order', () => {
  // u38 writes מִשְתַאא (no dagesh in ת), u42 בַּשוּף (no shin dot), u34 גַ'אהְזֶה (the patah before the geresh)
  assert.equal(pt('أنا مشتاق.', 'אַנַא מִשְתַאא.'), 'أَنَا مِشْتاءْ.');
  assert.equal(pt('بشوف', 'בַּשוּף'), 'بَشوف');
  assert.equal(pt('جاهزة؟', "גַ'אהְזֶה?"), 'جاهْزِهْ؟');
  assert.equal(pt('شو بتعملي؟', 'שוּ \u05d1\u05bc\u05b0\u05ea\u05b4\u05e2\u05b0\u05de\u05b0\u05dc\u05b4\u05d9?'), 'شُو بِتِعِمْلي؟');
  // after the conjunction و too
  assert.equal(pt('وبشوف', 'וּבַּשוּף'), 'وبَشوف');
});

test('a table row fires when the a is a patah in one and a qamats in the other, or a shva is written in one only', () => {
  const rows = [
    { ar: 'قالت', heTranslit: 'אָאלַת', send: 'آلَتْ' },
    { ar: 'جديد', heTranslit: "ג'דִיד", send: 'جْديد' },
    { ar: 'أقعد', heTranslit: 'אֻאְעֹד', send: 'أُءْعُد' },
  ];
  const t = makeTextOf({ qaf: true, imala: true, tha: true, rules: true, vowel: true, respell: rows });
  // u38 writes אַאלַת; the vowelling alone sends أَالَتْ, a spelling Ben did not pick (the row's note)
  assert.equal(t({ ar: 'شير قالت', heTranslit: 'שִׁיר אַאלַת' }).text, 'شِيرْ آلَتْ');
  assert.equal(t({ ar: 'تلفون جديد', heTranslit: "תִלִפוֹן גְ'דִיד" }).text, 'تِلِفُونْ جْديد');
  assert.equal(t({ ar: 'أقعد', heTranslit: 'אֻאעֹד' }).text, 'أُءْعُد');
});

test('a table row with the conjunction keeps its vowel: u- (shuruk) is not w- (shva)', () => {
  const rows = [{ ar: 'وإنتَ', heTranslit: 'וּאִנְתֶה', send: 'وُإِنْتِهْ' }];
  const t = makeTextOf({ respell: rows });
  assert.equal(t({ ar: 'وإنتَ', heTranslit: 'וּאִנְתֶה' }).text, 'وُإِنْتِهْ');
  assert.equal(t({ ar: 'وإنتَ', heTranslit: 'וְאִנְתֶה' }).text, 'وإنتَ');
});

test('a table row does not fire for the same letters with other vowels', () => {
  // سمعت: the row is "she heard" (סִמְעַת), the line "I heard" (סְמִעְת)
  assert.equal(pt('سمعت', 'סְמִעְת'), 'سْمِعْتْ');
  assert.equal(pt('سمعت', 'סִמְעַת'), 'سِمْعَت');
  // e is not i, o is not u
  const rows = [{ ar: 'يوم', heTranslit: 'יוֹם', send: 'يَوم' }, { ar: 'طالبة', heTranslit: 'טַאלִבֶּה', send: 'طالِبِهْ' }];
  const t = makeTextOf({ respell: rows });
  assert.equal(t({ ar: 'يوم', heTranslit: 'יוּם' }).text, 'يوم');
  assert.equal(t({ ar: 'طالبة', heTranslit: 'טַאלֶבֶּה' }).text, 'طالبة');
  assert.equal(t({ ar: 'طالبة', heTranslit: 'טַאלִבֶה' }).text, 'طالِبِهْ');
});

test('the row written exactly as the line wins over one that differs by a dagesh', () => {
  const two = [
    { ar: 'كل', heTranslit: 'כֻּלּ', send: 'كُلّ' },
    { ar: 'كل', heTranslit: 'כֻּל', send: 'كُلْ' },
  ];
  const t = makeTextOf({ respell: two });
  assert.equal(t({ ar: 'كل', heTranslit: 'כֻּל' }).text, 'كُلْ');
  assert.equal(t({ ar: 'كل', heTranslit: 'כֻּלּ' }).text, 'كُلّ');
});

test('respellHits finds the same rows as the text (a line with a marked word is always heard)', () => {
  const hits = (ar, heTranslit) => respellHits({ ar, heTranslit }, picked).map((r) => r.ar);
  assert.deepEqual(hits('أنا مشتاق، وبشوف.', 'אַנַא מִשְתַאא, וּבַּשוּף.'), ['مشتاق', 'بشوف']);
  assert.deepEqual(hits('سمعت', 'סְמִעְת'), []);
});
