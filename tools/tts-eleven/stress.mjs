// Estimated stress of a heTranslit word (docs/04 §4 Hebrew transliteration), for the listening pages (Ben, 2026-11-26:
// mark the stressed syllable). Pure and dependency-free.
//
// Syllables come from the points: a letter with a vowel point opens a syllable; א after a/ā, י after i/e, and ו with
// holam or shuruk after a letter without a vowel lengthen that vowel (matres); a final ה without mappiq is a vowel
// letter; a dagesh after a vowel doubles the letter (it closes the syllable before), except in ב/כ/פ, where the dagesh
// only says b/k/p, so a doubled ب/ك/ف there cannot be seen (the word is reported `unsure`).
// The Levantine rule: stress the final syllable if it is superheavy (CVVC or CVCC), else the penult if it is heavy
// (CVV or CVC), else the antepenult (or the first syllable of a two-syllable word). Prefixes (אִל, וּ, בּ, לַ) count as
// part of the word. It is an estimate: loanwords and some verb forms do not follow it.

// Words stressed on a final long vowel that the rule cannot see: مسا (from مساء) is ma-SAA, also after ال and ب (Ben,
// 2026-11-04 and 2026-12-13).
const FINAL_STRESS = /מַסַא$/;

const SHVA = 'ְ';
const DAGESH = 'ּ';
const isLetter = (c) => c >= 'א' && c <= 'ת';
const VOWELS = { 'ֱ': 'e', 'ֲ': 'a', 'ֳ': 'o', 'ִ': 'i', 'ֵ': 'e', 'ֶ': 'e', 'ַ': 'a', 'ָ': 'a', 'ֹ': 'o', 'ֺ': 'o', 'ֻ': 'u', 'ׇ': 'o' };

/** Splits a word into units: a letter with the points and geresh after it (any leading non-letters stay alone). */
const units = (word) => {
  const out = [];
  for (const c of word) {
    if (isLetter(c) || out.length === 0) out.push({ text: c, letter: isLetter(c) ? c : null, marks: '' });
    else { out.at(-1).text += c; out.at(-1).marks += c; }
  }
  return out;
};
const vowelOf = (u) => [...u.marks].map((m) => VOWELS[m]).find(Boolean) ?? null;

/**
 * @returns {{ syllables: string[], stress: number, unsure: boolean }} the word cut into syllables (their concatenation is
 *   the word) and the index of the stressed one; stress is -1 for a word without a vowel.
 */
export function stressOf(word) {
  const us = units(word);
  const ph = []; // { kind: 'C' | 'V', long?, unit }
  let unsure = false;
  us.forEach((u, i) => {
    if (!u.letter) { ph.push({ kind: 'X', unit: i }); return; }
    const v = vowelOf(u);
    const prev = ph.at(-1);
    const prevHasVowel = prev?.kind === 'V';
    const last = i === us.length - 1;
    // matres
    if (u.letter === 'ו' && !v && u.marks.includes(DAGESH)) { // shuruk
      if (prev && prev.kind === 'C') { ph.push({ kind: 'V', long: true, unit: i }); return; }
      if (!prev) { ph.push({ kind: 'V', long: true, unit: i }); return; }
    }
    if (u.letter === 'ו' && (v === 'o') && prev?.kind === 'C' && !u.marks.includes(SHVA)) { ph.push({ kind: 'V', long: true, unit: i }); return; }
    if (u.letter === 'א' && !v && prevHasVowel && prev.v === 'a') { prev.long = true; ph.push({ kind: 'M', unit: i }); return; }
    if (u.letter === 'י' && !v && prevHasVowel && (prev.v === 'i' || prev.v === 'e')) { prev.long = true; ph.push({ kind: 'M', unit: i }); return; }
    if (u.letter === 'ה' && last && !u.marks.includes(DAGESH) && prevHasVowel) { ph.push({ kind: 'M', unit: i }); return; }
    // a consonant, doubled after a vowel by a dagesh
    if (u.marks.includes(DAGESH) && (prevHasVowel || prev?.kind === 'M') && i > 0) {
      if ('בכפ'.includes(u.letter)) unsure = true;
      else ph.push({ kind: 'C', unit: i, gem: true });
    }
    ph.push({ kind: 'C', unit: i });
    if (v) ph.push({ kind: 'V', v, long: false, unit: i });
  });

  // Syllables: every vowel is a nucleus; of the consonants between two vowels the last is the next onset, the rest are
  // codas; consonants before the first vowel are onsets, after the last vowel codas.
  const vs = ph.map((p, k) => (p.kind === 'V' ? k : -1)).filter((k) => k >= 0);
  if (vs.length === 0) return { syllables: [word], stress: -1, unsure };
  const sylOf = new Array(ph.length).fill(0);
  const coda = new Array(vs.length).fill(0);
  vs.forEach((vk, s) => {
    sylOf[vk] = s;
    const next = vs[s + 1] ?? ph.length;
    const cons = [];
    for (let k = vk + 1; k < next; k++) if (ph[k].kind === 'C') cons.push(k); else sylOf[k] = s;
    const codas = s === vs.length - 1 ? cons : cons.slice(0, -1);
    for (const k of cons) sylOf[k] = codas.includes(k) ? s : s + 1;
    coda[s] = codas.length;
  });
  for (let k = 0; k < vs[0]; k++) sylOf[k] = 0;
  const heavy = (s) => ph[vs[s]].long || coda[s] >= 1;
  const superheavy = (s) => (ph[vs[s]].long && coda[s] >= 1) || coda[s] >= 2;
  const n = vs.length;
  const stress = n === 1 ? 0 : FINAL_STRESS.test(word) ? n - 1 : superheavy(n - 1) ? n - 1 : heavy(n - 2) ? n - 2 : n >= 3 ? n - 3 : 0;

  // A unit belongs to the syllable of its last phoneme (a doubled letter to the onset that follows).
  const unitSyl = us.map((_, i) => {
    const ks = ph.map((p, k) => (p.unit === i ? k : -1)).filter((k) => k >= 0);
    return ks.length ? sylOf[ks.at(-1)] : 0;
  });
  const syllables = Array.from({ length: n }, () => '');
  us.forEach((u, i) => { syllables[unitSyl[i]] += u.text; });
  return { syllables, stress, unsure };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** A heTranslit line as HTML with the stressed syllable of each word in <b>; an unsure word gets a trailing "?". */
export function stressHtml(heTranslit) {
  return heTranslit
    .split(/(\s+)/)
    .map((w) => {
      if (/^\s+$/.test(w) || !/[א-ת]/.test(w)) return esc(w);
      const lead = w.match(/^[^א-ת]*/)[0];
      const trail = w.match(/[.,!?:;"״׳·؟)]*$/)[0];
      const core = w.slice(lead.length, w.length - trail.length);
      const { syllables, stress, unsure } = stressOf(core);
      const body = syllables.map((s, i) => (i === stress ? `<b>${esc(s)}</b>` : esc(s))).join('');
      return `${esc(lead)}${body}${unsure ? '<sup>?</sup>' : ''}${esc(trail)}`;
    })
    .join('');
}
