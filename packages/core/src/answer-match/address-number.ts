/**
 * Singular and plural "you" (Ben, 2026-11-02: كل عام وانت بخير for كل عام وإنتو بخير was graded wrong, with a bare "missing:
 * و"). Addressing one person where the answer addresses several, or the reverse, is a real difference but not a wrong
 * sentence: a typed answer that differs from an accepted one only in that is "almost", with a note saying so. The other
 * gender of the same number stays wrong (audit ENG-01: انت for انتي, بتشتغل for بتشتغلي), and so does another person
 * (بدي for بدك).
 *
 * A word is read as a second-person form of a stem in one of four ways, each with its singular and plural endings:
 *  - the pronoun itself, optionally after و (انت / انتي vs انتو / انتوا / انتم; وانت vs وانتو);
 *  - an object or possessive suffix (فيك / فيكي vs فيكو / فيكم);
 *  - a past verb (رحت / رحتي vs رحتو / رحتوا);
 *  - a present or bare verb with the ت prefix (بتروح / بتروحي vs بتروحو / بتروحوا; تروح vs تروحو).
 * Both words are normalized (`normalizeArabic` / `normalizeTranslit`).
 */
import type { InputMode } from './match';

export type AddressNumber = 'sg' | 'pl';

interface Parse {
  cls: string;
  stem: string;
  number: AddressNumber;
}

interface Table {
  pronouns: Record<string, AddressNumber>;
  /** Conjunction letters a pronoun may carry (و). */
  conj: readonly string[];
  suffixes: { cls: string; sg: readonly string[]; pl: readonly string[] }[];
  /** Verb prefixes of the second person (بت, ت). */
  verbPrefixes: readonly string[];
  verbSg: readonly string[];
  verbPl: readonly string[];
}

const TABLES: Record<InputMode, Table> = {
  ar: {
    pronouns: { انت: 'sg', انتي: 'sg', انتو: 'pl', انتوا: 'pl', انتم: 'pl' },
    conj: ['و'],
    suffixes: [
      { cls: 'obj', sg: ['ك', 'كي'], pl: ['كو', 'كوا', 'كم'] },
      { cls: 'past', sg: ['ت', 'تي'], pl: ['تو', 'توا'] },
    ],
    verbPrefixes: ['بت', 'ت'],
    verbSg: ['', 'ي'],
    verbPl: ['و', 'وا'],
  },
  translit: {
    // Niqqud is gone after `normalizeTranslit`: אִנְתֶ / אִנְתֵה / אִנְתִ / אִנְתִי vs אִנְתוּ / אִנְתֻם.
    pronouns: { אנת: 'sg', אנתה: 'sg', אנתי: 'sg', אנתו: 'pl', אנתוא: 'pl', אנתמ: 'pl', אנתומ: 'pl' },
    conj: ['ו'],
    suffixes: [
      { cls: 'obj', sg: ['כ', 'כי'], pl: ['כו', 'כומ', 'כמ'] },
      { cls: 'past', sg: ['ת', 'תי', 'תה'], pl: ['תו', 'תוא'] },
    ],
    verbPrefixes: ['בת', 'ת'],
    verbSg: ['', 'י'],
    verbPl: ['ו', 'וא'],
  },
};

const MIN_STEM = 2;
/** Nouns that end in ت like a past verb (بنت / بنتو is "a girl" / "his daughter", not singular / plural "you"). */
const NOUNS_IN_T = new Set(['بنت', 'بيت', 'وقت', 'ست', 'اخت', 'زيت', 'توت', 'בנת', 'בית', 'וקת', 'סת', 'אח׳ת', 'זית', 'תות']);

function parses(word: string, mode: InputMode): Parse[] {
  const t = TABLES[mode] as Table | undefined;
  const out: Parse[] = [];
  if (!t) return out;
  const pron = (w: string, conj: string) => {
    const n = t.pronouns[w];
    if (n) out.push({ cls: 'pron', stem: conj, number: n });
  };
  pron(word, '');
  for (const c of t.conj) if (word.startsWith(c)) pron(word.slice(c.length), c);
  for (const s of t.suffixes) {
    for (const [number, ends] of [['sg', s.sg], ['pl', s.pl]] as const) {
      for (const e of ends) {
        const stem = word.slice(0, word.length - e.length);
        if (!word.endsWith(e) || Array.from(stem).length < MIN_STEM) continue;
        if (s.cls === 'past' && NOUNS_IN_T.has(`${stem}${mode === 'ar' ? 'ت' : 'ת'}`)) continue;
        out.push({ cls: s.cls, stem, number });
      }
    }
  }
  for (const p of t.verbPrefixes) {
    if (!word.startsWith(p)) continue;
    for (const [number, ends] of [['sg', t.verbSg], ['pl', t.verbPl]] as const) {
      for (const e of ends) {
        const stem = word.slice(0, word.length - e.length);
        if ((e === '' || word.endsWith(e)) && Array.from(stem).length - Array.from(p).length >= MIN_STEM) {
          out.push({ cls: `verb:${p}`, stem, number });
        }
      }
    }
  }
  return out;
}

/**
 * The number ("sg" or "pl") of typed word `typed` when it is the same second-person form as candidate word `candidate`
 * addressing the other number; otherwise undefined. Both normalized and not equal.
 */
export function addressNumberSwap(typed: string, candidate: string, mode: InputMode): AddressNumber | undefined {
  if (typed === candidate || typed.includes(' ') || candidate.includes(' ')) return undefined;
  const cs = parses(candidate, mode);
  for (const p of parses(typed, mode)) {
    if (cs.some((q) => q.cls === p.cls && q.stem === p.stem && q.number !== p.number)) return p.number;
  }
  return undefined;
}
