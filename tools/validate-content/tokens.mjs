/**
 * Lesson Arabic token-composition check (docs/05-content-schema.md §3).
 * Every lesson `ar` must be a known lexicon stem (introducedIn ≤ lesson) or
 * composed of known stems + character names, after clitic splitting.
 */

const CLITIC_PREFIXES = ['ال', 'و', 'ب', 'ل']; // longest first for ال
const CLITIC_SUFFIXES = ['كم', 'هم', 'ها', 'نا', 'ي', 'ك', 'و']; // longest first
/** Possessive endings that take the place of the -i ("my") a lexicon word is listed with. */
const POSSESSIVE_SUFFIXES = ['كم', 'كو', 'هم', 'هن', 'كن', 'ها', 'نا', 'ك', 'و', 'ه'];

/** Marks dropped before any comparison: tashkeel U+064B-0652, dagger alef U+0670, tatweel U+0640. */
export function stripArabicMarks(s) {
  return String(s || '').replace(/[ً-ْٰـ]/g, '');
}

/** Letter folding: أ إ آ ٱ -> ا and ى -> ي. Shared by the token check and the MSA lint (index.mjs). */
export function foldArabicLetters(s) {
  return String(s || '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي');
}

/** Normalize Arabic for stem matching and MSA lint: strip marks, then fold alef variants and ى. */
export function normalizeStem(s) {
  return foldArabicLetters(stripArabicMarks(s)).trim();
}

/**
 * Strip one layer of clitics from a token. Returns { stem, stripped }.
 * Prefer {@link tokenKnown} for validation — naive full stripping can
 * over-cut (انا → ا via suffix نا).
 */
export function stripClitics(token) {
  let t = normalizeStem(token);
  if (!t) return { stem: '', stripped: true };
  let changed = true;
  let stripped = false;
  for (let n = 0; n < 4 && changed; n++) {
    changed = false;
    for (const p of CLITIC_PREFIXES) {
      if (t.startsWith(p) && t.length > p.length) {
        t = t.slice(p.length);
        changed = true;
        stripped = true;
        break;
      }
    }
    for (const s of CLITIC_SUFFIXES) {
      if (t.endsWith(s) && t.length > s.length) {
        t = t.slice(0, -s.length);
        changed = true;
        stripped = true;
        break;
      }
    }
  }
  if (CLITIC_PREFIXES.includes(t) || CLITIC_SUFFIXES.includes(t)) {
    return { stem: '', stripped: true };
  }
  return { stem: t, stripped };
}

/** True if token is known, or becomes a known/empty stem after removing clitics. */
export function tokenKnown(token, knownStems) {
  const norm = normalizeStem(token);
  if (!norm || /^_+$/.test(norm)) return true;
  if (knownStems.has(norm)) return true;

  const queue = [norm];
  const seen = new Set([norm]);
  while (queue.length) {
    const t = queue.shift();
    for (const p of CLITIC_PREFIXES) {
      if (!t.startsWith(p) || t.length <= p.length) continue;
      const rest = t.slice(p.length);
      if (!rest || knownStems.has(rest)) return true;
      if (!seen.has(rest)) { seen.add(rest); queue.push(rest); }
    }
    for (const s of CLITIC_SUFFIXES) {
      if (!t.endsWith(s) || t.length <= s.length) continue;
      const rest = t.slice(0, -s.length);
      if (!rest || knownStems.has(rest)) return true;
      // A noun in ة takes ت before a suffix: نفسيّتي, صحبتنا, علاقتها for نفسيّة, صحبة, علاقة.
      if (rest.length > 2 && rest.endsWith('ت') && knownStems.has(`${rest.slice(0, -1)}ة`)) return true;
      if (!seen.has(rest)) { seen.add(rest); queue.push(rest); }
    }
  }

  // A possessive on a word the lexicon lists with "my" (بدّي, أختي, ابني): بدّك, أختو, أختها, ابنك are the same word.
  for (const sfx of POSSESSIVE_SUFFIXES) {
    if (norm.endsWith(sfx) && norm.length > sfx.length + 1 && knownStems.has(`${norm.slice(0, -sfx.length)}ي`)) return true;
  }

  // The feminine of a listed adjective or noun: قريبة for قريب.
  if (norm.endsWith('ة') && norm.length > 3 && knownStems.has(norm.slice(0, -1))) return true;

  // ة ↔ ه tolerance on the original token
  const alt = norm.endsWith('ه')
    ? `${norm.slice(0, -1)}ة`
    : norm.endsWith('ة')
      ? `${norm.slice(0, -1)}ه`
      : null;
  return Boolean(alt && knownStems.has(alt));
}

/** Split on whitespace / punctuation; keep Arabic letter runs. */
export function tokenizeArabic(text) {
  return normalizeStem(text)
    .split(/[^\p{L}\p{N}_]+/u)
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * Collect character name stems from characters.yaml entries.
 * Accepts nameAr (real content) or name (fixtures).
 * Splits "A / B" and whitespace (أبو سمير → أبو, سمير, أبو سمير).
 */
export function characterStems(characters) {
  const stems = new Set();
  const add = (raw) => {
    if (!raw || typeof raw !== 'string') return;
    for (const alt of raw.split('/')) {
      const n = normalizeStem(alt);
      if (!n) continue;
      stems.add(n);
      for (const w of tokenizeArabic(n)) stems.add(w);
    }
  };
  for (const c of characters || []) {
    if (!c) continue;
    add(c.nameAr);
    add(c.name);
  }
  return stems;
}

/**
 * Lexicon stems known at or before lessonOrd (numeric from lessonOrder).
 * Adds full phrases and their whitespace tokens; splits "A / B".
 */
export function lexiconStemsAt(lexiconMap, lessonOrd) {
  const stems = new Set();
  const addAr = (raw) => {
    if (!raw || typeof raw !== 'string') return;
    for (const alt of String(raw).split('/')) {
      const n = normalizeStem(alt.replace(/_+/g, ' ').replace(/___/g, ' '));
      if (!n || n === '___') continue;
      // Drop blank placeholders from frames
      const cleaned = n.replace(/\b_+\b/g, ' ').replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;
      stems.add(cleaned);
      for (const w of tokenizeArabic(cleaned)) {
        if (w !== '_' && !/^_+$/.test(w)) stems.add(w);
      }
    }
  };
  for (const { item } of lexiconMap.values()) {
    const intro = item && item.introducedIn;
    // If we can't order, still include (avoid false warnings on bad ids elsewhere)
    if (lessonOrd != null && intro) {
      const m = /^u(\d+)\.l(\d+)$/.exec(intro);
      const ord = m ? Number(m[1]) * 1000 + Number(m[2]) : null;
      if (ord != null && ord > lessonOrd) continue;
    }
    if (!item || !item.text) continue;
    addAr(item.text.ar);
    if (item.text.byGender) {
      addAr(item.text.byGender.m && item.text.byGender.m.ar);
      addAr(item.text.byGender.f && item.text.byGender.f.ar);
    }
    if (Array.isArray(item.acceptedVariants)) item.acceptedVariants.forEach(addAr);
  }
  return stems;
}

/**
 * True if `ar` is OK given known stems (whole match or every token after clitics).
 */
export function isComposedOfKnown(ar, knownStems) {
  if (!ar || typeof ar !== 'string') return true;
  // Slash alternatives: every side must pass
  if (ar.includes('/')) {
    const sides = ar.split('/').map((s) => s.trim()).filter(Boolean);
    if (sides.length > 1) return sides.every((s) => isComposedOfKnown(s, knownStems));
  }

  const whole = normalizeStem(ar).replace(/\b_+\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!whole || whole === '___' || /^_+$/.test(whole)) return true;
  if (knownStems.has(whole)) return true;

  const tokens = tokenizeArabic(ar).filter((t) => t !== '___' && !/^_+$/.test(t));
  if (tokens.length === 0) return true;

  return tokens.every((tok) => tokenKnown(tok, knownStems));
}

/**
 * Walk a lesson (or exercise tree) and warn on unknown Arabic composition.
 * @param {object} opts
 * @param {(file:string, path:string, msg:string)=>void} opts.warn
 */
export function checkLessonTokenComposition(lesson, file, knownStems, warn) {
  const visitAr = (ar, where) => {
    if (typeof ar !== 'string' || !ar.trim()) return;
    if (!isComposedOfKnown(ar, knownStems)) {
      const unknown = [...new Set(tokenizeArabic(ar).filter((t) => !/^_+$/.test(t) && !tokenKnown(t, knownStems)))];
      warn(file, where, `Arabic not composed of known lexicon/character stems: "${ar}"${unknown.length ? ` (unknown: ${unknown.join(' ')})` : ''}`);
    }
  };

  const walk = (node, where) => {
    if (Array.isArray(node)) {
      node.forEach((v, i) => walk(v, `${where}[${i}]`));
      return;
    }
    if (!node || typeof node !== 'object') return;
    if (typeof node.ar === 'string') visitAr(node.ar, where ? `${where}.ar` : 'ar');
    for (const [k, v] of Object.entries(node)) {
      if (k === 'msaContrast') continue;
      if (k === 'ar') continue; // handled
      walk(v, where ? `${where}.${k}` : k);
    }
  };

  walk(lesson, '');

  // Plain Arabic strings in exercise answers / distractors / options
  const exercises = Array.isArray(lesson && lesson.exercises) ? lesson.exercises : [];
  exercises.forEach((ex, i) => {
    if (!ex || typeof ex !== 'object') return;
    const where = `exercises[${i}]`;
    const list = (arr, p) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((s, j) => {
        if (typeof s === 'string' && /[\u0600-\u06FF]/.test(s)) visitAr(s, `${p}[${j}]`);
      });
    };
    switch (ex.kind) {
      case 'tile_build': list(ex.distractors, `${where}.distractors`); break;
      case 'type_ar':
        list(ex.answers, `${where}.answers`);
        if (ex.answersByGender && typeof ex.answersByGender === 'object') {
          for (const [g, l] of Object.entries(ex.answersByGender)) list(l, `${where}.answersByGender.${g}`);
        }
        break;
      case 'listen_type': list(ex.answers, `${where}.answers`); break;
      case 'fill_gap': list(ex.options, `${where}.options`); break;
      case 'dialogue':
        (ex.lines || []).forEach((l, li) => {
          if (l && Array.isArray(l.distractors)) list(l.distractors, `${where}.lines[${li}].distractors`);
        });
        break;
      case 'story':
        (ex.lines || []).forEach((l, li) => {
          if (l && l.check && l.check.kind === 'build') list(l.check.distractors, `${where}.lines[${li}].check.distractors`);
        });
        break;
      default:
    }
  });
}
