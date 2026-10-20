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

test('wasl writes على + ال as عَلا إِل, and only with the option', () => {
  const line = { ar: 'رحت على البيت، وبعدين على الشغل.', heTranslit: 'רֻחְת עַלַא אִלְבֵּית, וּבַּעְדֵין עַלַא אִשֻּׁע\'וֹל.' };
  assert.equal(makeTextOf({ wasl: true })(line).text, 'رحت عَلا إِلبيت، وبعدين عَلا إِلشغل.');
  assert.equal(makeTextOf({})(line).text, line.ar);
  assert.equal(makeTextOf({ wasl: true })({ ar: 'على', heTranslit: 'עַלַא' }).text, 'على');
});
