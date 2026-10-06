#!/usr/bin/env node
/**
 * Unit tests for tools/translit (docs/04-curriculum.md §4).
 */
import { arabicToHebrew, normalizeTranslit, translitMatches } from './index.mjs';
import { checkTranslitTree } from '../validate-content/translit-check.mjs';

let passed = 0;
let failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`); }
}

console.log('normalizeTranslit');
check('strips niqqud', normalizeTranslit('מַרְחַבַּא') === 'מרחבא');
check('unifies geresh', normalizeTranslit("ג'ודי") === normalizeTranslit('ג׳ודי'));
check('ח׳ folds to כ', normalizeTranslit("ח'יר") === normalizeTranslit('כיר'));
check('finals fold', normalizeTranslit('שלום') === 'שלומ');

console.log('arabicToHebrew (dialect defaults)');
check('مرحبا → מרחבא after normalize', normalizeTranslit(arabicToHebrew('مرحبا', { vocalized: 'مَرْحَبا' })) === 'מרחבא');
check('ق → א (glottal)', normalizeTranslit(arabicToHebrew('قهوة')) === 'אהוה');
check('ث → ת', normalizeTranslit(arabicToHebrew('ثلاثة')) === 'תלאתה');
check('ج → ג׳', normalizeTranslit(arabicToHebrew('جودي')) === normalizeTranslit('ג׳ודי'));
check('ال → אִלְ', normalizeTranslit(arabicToHebrew('الخير', { vocalized: 'الخَيْر' })).startsWith('אל'));

console.log('translitMatches');
check('matches authored מרחבא', translitMatches('مرحبا', 'מַרְחַבַּא', { vocalized: 'مَرْحَبا' }).ok);
check('rejects unrelated Hebrew', !translitMatches('مرحبا', 'בננה').ok);
check('slash sides', normalizeTranslit(arabicToHebrew('منيح / منيحة')).includes('מניח'));

// Normalized transliteration of an Arabic string (optionally vocalized).
const tr = (ar, vocalized) => normalizeTranslit(arabicToHebrew(ar, { vocalized }));

console.log('article assimilation (sun letters)');
check('الساعة → אסאעה (س assimilates)', tr('الساعة') === 'אסאעה');
check('الدكتور → אדכתור (د)', tr('الدكتور') === 'אדכתור');
check('الناصرة → אנאצרה (ن)', tr('الناصرة') === 'אנאצרה');
check('الصبح → אצבח (ص)', tr('الصبح') === 'אצבח');
check('الشارع → אשארע (ش, no doubled ש)', tr('الشارع') === 'אשארע');
check('الثوم → אתומ (ث)', tr('الثوم') === 'אתומ');
check('الرسالة → ארסאלה (ر)', tr('الرسالة') === 'ארסאלה');
check('الزيت → אזית (ز)', tr('الزيت') === 'אזית');
check('الطاولة → אטאולה (ط)', tr('الطاولة') === 'אטאולה');
check('الليل → אליל (ل, single lamed)', tr('الليل') === 'אליל');
check('اللي → אלי', tr('اللي') === 'אלי');
check('assimilation with harakat on the article', tr('الشَّرَف', 'الشَّرَف') === 'אשרפ');
check('assimilation survives punctuation', tr('الساعة؟') === 'אסאעה' && tr('(الساعة)') === 'אסאעה');
console.log('article stays before moon letters');
check('الباب → אלבאב', tr('الباب') === 'אלבאב');
check('القدس → אלאדס (ق is a moon letter)', tr('القدس') === 'אלאדס');
check('الجامعة → אלג׳אמעה (ج is a moon letter)', tr('الجامعة') === 'אלג׳אמעה');
check('الحمد → אלחמד', tr('الحمد') === 'אלחמד');
check('الأربعاء → אלארבעא (final ـاء drops the silent hamza)', tr('الأربعاء') === 'אלארבעא');
check('الله keeps both lams (אללה)', tr('الله') === 'אללה');
check('الله after و (والله → ואללה)', tr('والله') === 'ואללה');

console.log('proclitics fused with the article');
check('بالعربي → בלערבי (moon: bil-)', tr('بالعربي') === 'בלערבי');
check('بالباص → בלבאס (moon, loan باص → באס)', tr('بالباص') === 'בלבאס');
check('بالشركة → בשרכה (sun: bis-)', tr('بالشركة') === 'בשרכה');
check('بالسيّارة → בסיארה', tr('بالسيّارة') === 'בסיארה');
check('والصورة → ואצורה (و + assimilated article)', tr('والصورة') === 'ואצורה');
check('والعنوان → ואלענואנ (و + moon article)', tr('والعنوان') === 'ואלענואנ');
check('للصيدلية → לצידליה (لل + sun)', tr('للصيدلية') === 'לצידליה');
check('بالـ ___ (tatweel only) → בל', tr('بالـ') === 'בל');
check('بالك is not an article (ب + pronoun)', tr('بالك') === 'באלכ');
check('والدي (parent) is not و + article', tr('والدي') === 'ואלדי' && tr('والدة') === 'ואלדה');

console.log('final ى (alif maqsura) is ā');
check('على → עלא', tr('على') === 'עלא');
check('على with harakat → עלא', tr('على', 'عَلى') === 'עלא');
check('ليلى → לילא', tr('ليلى') === 'לילא');
check('استنّى → אסתנא', tr('استنّى') === 'אסתנא');
check('إيمتى → אימתא', tr('إيمتى') === 'אימתא');
check('final ي stays ī (بالعربي → …י)', tr('عربي') === 'ערבי' && tr('منيح') === 'מניח');
check('على الباب: ى is only final-ā, article untouched', tr('على الباب') === 'עלא אלבאב');

console.log('shadda on a glottal-stop letter doubles the א');
check('وقّف → ואאפ', tr('وقّف') === 'ואאפ');
check('وقف (no shadda) → ואפ', tr('وقف') === 'ואפ');
check('وقّفي → ואאפי', tr('وقّفي') === 'ואאפי');
check('other shadda stays a dagesh (بدّي → בדי)', tr('بدّي') === 'בדי');

console.log('spoken forms the spelling cannot encode');
check('لأ → לאא', tr('لأ') === 'לאא' && tr('لأ،') === 'לאא');
check('شكرا → שכרנ (shukran)', tr('شكرا') === 'שכרנ');
check('أهلا / أهلاً → אהלנ', tr('أهلا') === 'אהלנ' && tr('أَهْلاً') === 'אהלנ');
check('وسهلا → וסהלנ', tr('وسهلا') === 'וסהלנ');
check('هو → הוה, هي → היה', tr('هو') === 'הוה' && tr('هي') === 'היה' && tr('هوّ') === 'הוה');
check('شو بتعمل؟ is untouched', tr('شو بتعمل؟') === 'שו בתעמל');
check('آكل / تاكل keep the unwritten o', tr('بدّي آكل') === 'בדי אאכול' && tr('تاكل؟') === 'תאכול');
check('الشغل → אשע׳ול (stem lookup behind the article)', tr('الشغل') === 'אשע׳ול');
check('عنده → ענדו, كلّه → כלו', tr('عنده') === 'ענדו' && tr('كلّه') === 'כלו');
check('تذكرة → תזכרה (ז per docs/04 §4 table)', tr('تذكرة') === 'תזכרה' && tr('التذكرة') === 'אתזכרה');
check('loans: الباص → אלבאס, صالون → סאלונ, واتساب → ואתסאפ', tr('الباص') === 'אלבאס' && tr('صالون') === 'סאלונ' && tr('الواتساب') === 'אלואתסאפ');
check('إنجليزيّ → אנגליזי', tr('إنجليزيّ') === 'אנגליזי');
check('a longer word that merely starts like a table word is untouched', tr('هون') === 'הונ' && tr('هيك') === 'היכ');

console.log('fixed expressions written as one word');
check('الحمد لله → אלחמדללה', tr('الحمد لله') === 'אלחמדללה');
check('الحمد لله with comma / bang and a neighbour', tr('منيح، الحمد لله!') === 'מניח אלחמדללה');
check('ما شاء الله → מאשאללה', tr('ما شاء الله') === 'מאשאללה');
check('with harakat: الحَمْدُ لِله', tr('الحَمْدُ لِله', 'الحَمْدُ لِله') === 'אלחמדללה');
check('الله يسلمك keeps אללה as its own word', tr('الله يسلمك') === 'אללה יסלמכ');

console.log('lone و attaches to the next word');
check('و نص → ונצ', tr('و نص') === 'ונצ');
check('الساعة ثلاثة و ربع → …תלאתה ורבע', tr('الساعة ثلاثة و ربع') === 'אסאעה תלאתה ורבע');
check('و at the very end stays alone', tr('أنا و') === 'אנא ו');

console.log('translitMatches with the new rules (authored forms from content)');
check('authored الساعة → אִסַּאעַה', translitMatches('الساعة', 'אִסַּאעַה').ok);
check('authored على → עַלַא', translitMatches('على', 'עַלַא').ok);
check('authored بالعربي → בִּלְעַרַבִּי', translitMatches('بالعربي', 'בִּלְעַרַבִּי').ok);
check('authored الحمد لله → אִלְחַמְדִלְלַה', translitMatches('الحمد لله', 'אִלְחַמְדִלְלַה').ok);
check('assimilated form rejects the unassimilated spelling', !translitMatches('الساعة', 'אלסאעה').ok);
check('moon form rejects the assimilated spelling', !translitMatches('الباب', 'אבאב').ok);

console.log('validator walk (translit-check)');
{
  const found = [];
  checkTranslitTree(
    { a: { ar: 'الساعة', heTranslit: 'אִסַּאעַה' }, b: { ar: 'b7kiiki ba3den', heTranslit: 'בחכיכ בעדינ' }, c: { ar: 'مرحبا', heTranslit: 'בננה' } },
    '',
    (where) => found.push(where),
  );
  check('flags only the real mismatch', found.length === 1 && found[0] === 'c');
  check('Latin-only ar (Arabizi) is skipped, not flagged', !found.includes('b'));
}

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
