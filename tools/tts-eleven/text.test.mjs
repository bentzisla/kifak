// Run: node --test tools/tts-eleven
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTextOf } from './text.mjs';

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
