#!/usr/bin/env node
/**
 * Unit tests for tools/translit (docs/04-curriculum.md §4).
 */
import { arabicToHebrew, normalizeTranslit, translitMatches } from './index.mjs';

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

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
