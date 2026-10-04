/**
 * Vocalized Arabic (the dialect respelling we send to Azure) → IPA.
 * Isolated words written as Arabic script get an MSA citation vowel (ملح → milḥun).
 * A phoneme forces the harakat we already computed and does not add tanwīn.
 * Returns '' when a character is not in the map, so the caller keeps the script.
 */

const CONS = {
  ء: 'ʔ',
  أ: 'ʔ',
  إ: 'ʔ',
  آ: 'ʔ',
  ب: 'b',
  ت: 't',
  ث: 'θ',
  ج: 'dʒ',
  ح: 'ħ',
  خ: 'x',
  د: 'd',
  ذ: 'ð',
  ر: 'r',
  ز: 'z',
  س: 's',
  ش: 'ʃ',
  ص: 'sˤ',
  ض: 'dˤ',
  ط: 'tˤ',
  ظ: 'ðˤ',
  ع: 'ʕ',
  غ: 'ɣ',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  و: 'w',
  ي: 'j',
};

const VOWEL = { 'َ': 'a', 'ُ': 'u', 'ِ': 'i' };

/** One vocalized word, no spaces. */
export function ipaWord(word) {
  let out = '';
  let lastCons = '';
  for (const c of word) {
    if (c === 'ّ') {
      if (!lastCons) return '';
      out += lastCons;
      continue;
    }
    if (c === 'ْ') {
      lastCons = '';
      continue;
    }
    if (VOWEL[c]) {
      out += VOWEL[c];
      lastCons = '';
      continue;
    }
    if (c === 'ا') {
      out += out.endsWith('a') ? 'ː' : 'aː';
      lastCons = '';
      continue;
    }
    if (c === 'و' && out.endsWith('u')) {
      out += 'ː';
      lastCons = '';
      continue;
    }
    if (c === 'ي' && out.endsWith('i')) {
      out += 'ː';
      lastCons = '';
      continue;
    }
    const ipa = CONS[c];
    if (!ipa) return '';
    out += ipa;
    lastCons = ipa;
  }
  return out;
}

/** IPA for a whole utterance. Punctuation is dropped. Empty if any word cannot be mapped. */
export function ipaUtterance(ttsText) {
  const words = ttsText
    .replace(/[؟،؛!?.]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  const parts = [];
  for (const w of words) {
    const ipa = ipaWord(w);
    if (!ipa) return '';
    parts.push(ipa);
  }
  return parts.join(' ');
}
