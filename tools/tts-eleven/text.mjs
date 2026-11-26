// The text pilot.mjs and retake.mjs send for a line: its `field`, or (field ar) its Arabic with the respelling table,
// --qaf, --tha and --imala applied. See pilot.mjs for what each rule does.
import { readFileSync } from 'node:fs';

const hePunct = /[.,!?:·]/g;
const arPunct = /[.,!?:؟،·]/g;
// heTranslit word ending in e: segol or tsere (docs/04 §4), then any other marks (a dagesh in NFC order), then ה.
const endsInE = /[ֵֶ][ְ-ׇ]*ה$/;
const endsInIk = /ִּ?כּ?$|ִּכּ?$/;
const harakat = /[ً-ْ]/g;

// Words line up by position when both sides have the same number of words and every Arabic word ending in ة sits
// opposite a heTranslit word ending in ה (-a/-e) or ת (construct): an offset pairing breaks that somewhere.
const alignedPairs = (arBare, heBare) =>
  arBare.length === heBare.length && arBare.every((w, i) => !w.endsWith('ة') || /[הת]$/.test(heBare[i]));

// Returns { text, unheard }: unheard lists the respell rows marked "heard": false that the text used, so their clips
// get a listen first.
export const makeTextOf = ({ field = 'ar', qaf = false, tha = false, imala = false, respell = [] }) => (line) => {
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
        const r = respell.find((e) => e.ar === word && he.includes(e.heTranslit));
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
      return out;
    })
    .join('');
  // An arrow in a comparison table is read as the word for arrow; a pause is meant.
  return { text: text.replaceAll('←', '،'), unheard };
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
    const r = [bare, bare.replace(/^و/, '')].map((word) => respell.find((e) => e.ar === word && he.includes(e.heTranslit))).find(Boolean);
    if (r) hits.push(r);
  }
  return hits;
}

// The options both scripts take: --text, --qaf, --tha, --imala, --respell <file>.
export const textOptions = (args, opt) => ({
  field: opt('text') ?? 'ar',
  qaf: args.includes('--qaf'),
  tha: args.includes('--tha'),
  imala: args.includes('--imala'),
  respell: opt('respell') ? JSON.parse(readFileSync(opt('respell'), 'utf8')) : [],
});
