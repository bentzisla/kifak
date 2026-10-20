/**
 * An answer that leaves out an optional subject pronoun (learner report u24.l5, 2026-10-20): the spoken dialect drops the
 * pronoun before a verb that already says who acts, so صرت تعبان بعد الشغل is as right as أنا صرت تعبان بعد الشغل.
 *
 * Only the pronoun that opens the answer is dropped, and only when the next word (after ما / مش / لسّا, or after رح /
 * لازم for the bare form) carries that person's verb marking: أنا رحت, أنا بشتغل, أنا رح أروح, هي بتشتغل, إحنا رحنا…
 * A nominal sentence keeps its pronoun (أنا تعبان, أنا أكبر من أخوي, أنا مش كسلان), and so does هو before a bare past
 * (هو كتب: nothing on the verb says "he" apart from the context). Translation answers use this (`type_ar`,
 * `say_he_to_ar`); dictation (`listen_type`) never does, since there the learner writes what was said.
 */
import { normalizeArabic } from './arabic';

const SKIP = new Set(['ما', 'مش', 'لسا']);
/** Words after which a verb takes its bare (subjunctive) form: رح أروح, لازم تروح. */
const MODALS = new Set(['رح', 'لازم']);
/** Nouns that end in ت like a first-person past verb. */
const NOUNS_IN_T = new Set(['بنت', 'بيت', 'وقت', 'ست', 'اخت', 'زيت', 'توت']);

type Check = (verb: string, afterModal: boolean) => boolean;

const pastT = (v: string) => v.length >= 3 && v.endsWith('ت') && !NOUNS_IN_T.has(v);
const ana: Check = (v, modal) =>
  (v.length >= 3 && v.startsWith('ب') && !/^ب[تين]/.test(v)) || (modal && v.startsWith('ا')) || pastT(v) || v === 'عندي' || v === 'معي';
const intaM: Check = (v, modal) => ((/^بت/.test(v) || (modal && v.startsWith('ت'))) && !/(ي|وا?)$/.test(v)) || pastT(v);
const intiF: Check = (v, modal) => ((/^بت/.test(v) || (modal && v.startsWith('ت'))) && v.endsWith('ي')) || (v.length >= 4 && v.endsWith('تي'));
const huwwe: Check = (v, modal) => (/^بي/.test(v) || (modal && v.startsWith('ي'))) && !/وا?$/.test(v);
const hiyye: Check = (v, modal) => ((/^بت/.test(v) || (modal && v.startsWith('ت'))) && !/(ي|وا?)$/.test(v)) || pastT(v);
const ihna: Check = (v, modal) => /^(من|بن)/.test(v) || (modal && v.startsWith('ن')) || (v.length >= 4 && v.endsWith('نا'));
const intu: Check = (v, modal) => ((/^بت/.test(v) || (modal && v.startsWith('ت'))) && /وا?$/.test(v)) || /..توا?$/.test(v);
const humme: Check = (v, modal) => ((/^بي/.test(v) || (modal && v.startsWith('ي'))) && /وا?$/.test(v)) || (v.length >= 4 && v.endsWith('وا'));

/** Normalized pronoun -> whether a word is a verb marked for it. إنتَ and إنتِ both normalize to انت. */
const PRONOUNS: Record<string, Check> = {
  انا: ana,
  انت: (v, m) => intaM(v, m) || intiF(v, m),
  انتي: intiF,
  هو: huwwe,
  هوه: huwwe,
  هي: hiyye,
  هيه: hiyye,
  احنا: ihna,
  انتو: intu,
  انتوا: intu,
  هم: humme,
  همه: humme,
};

/** `text` without the subject pronoun that opens it, when the verb after it says who acts; otherwise `undefined`. */
export function subjectDrop(text: string): string | undefined {
  const m = text.trim().match(/^(\S+)\s+(\S[\s\S]*)$/u);
  if (!m) return undefined;
  const [, first, rest] = m as unknown as [string, string, string];
  if (/[^\p{L}\p{M}]/u.test(first)) return undefined; // أنا، … : a pronoun set off by punctuation is not a plain subject
  const check = PRONOUNS[normalizeArabic(first)];
  if (!check) return undefined;
  let afterModal = false;
  for (const raw of rest.split(/\s+/)) {
    const w = normalizeArabic(raw);
    if (w === '') return undefined;
    if (SKIP.has(w)) continue;
    if (MODALS.has(w)) {
      afterModal = true;
      continue;
    }
    return check(w, afterModal) ? rest : undefined;
  }
  return undefined;
}
