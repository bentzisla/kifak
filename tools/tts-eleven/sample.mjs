// ADR 0031 §2 and §5: which new clips of a unit Ben hears, which random half of the rest he samples, and which ship
// unheard with take 1; and the count that ends sampling when too many unheard clips turn out wrong.
//
//   node --experimental-strip-types --no-warnings tools/tts-eleven/sample.mjs plan <unit> <lines.json> --flags <gemini flags.json>
//          [--reported k1,k2] [--seed <n>] [--respell tools/tts-eleven/respell.json]
//     Sorts the lines that have no applied take yet. Always heard: the intro clip of a lexicon item, a checkpoint line,
//     a line with a respell.json word, a line Gemini flagged (§3: `gemini.mjs flags` on every first take comes first, so
//     --flags is required), a reported line, and the first line that carries a word with no heard clip in its voice.
//     Of the rest a random half (rounded up) is the sample, drawn from the seed; the other half is unheard. The draw is
//     appended to tools/tts-eleven/samples/eleven-<unit>.json, and next to <lines.json> it writes listen.json (the lines
//     for `page.mjs mark --continuous`) and unheard.json.
//   node tools/tts-eleven/sample.mjs result <unit> --bad k1,k2 | --clean
//     Records what Ben marked in the sample of the unit's last draw. More than 1 bad in 20 fails the sample: Ben then
//     hears the whole unit (the tool lists the unheard lines), and apply.mjs records them as heard.
//   node tools/tts-eleven/sample.mjs unheard [--keys]
//     The unheard clips shipped, the confirmed wrong ones and their share (§5); --keys lists every unheard clip.
//   node tools/tts-eleven/sample.mjs wrong <key> [--note "..."]
//     Ben confirmed, after a learner's report, that an unheard clip is wrong (it then gets a take he picks).
//
// The applied lists record how a clip passed (`passed`: heard, sampled or unheard; a row without it was heard, as every
// clip before ADR 0031). sample.test.mjs is the gate: an unheard row needs a draw that the seed reproduces, a Gemini
// pass, a sample that passed, and take 1.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { respellHits } from './text.mjs';
import { loadVoiceMap, voiceForLine } from './voice-map.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const samplesDir = join(here, 'samples');
const defaultAppliedDir = join(here, 'applied');
export const WRONG_FILE = 'confirmed-wrong.json';

/** A sample fails when more than 1 in 20 of it is bad (ADR 0031 §2). */
export const SAMPLE_BAD_LIMIT = 1 / 20;
/** Sampling stops when more than 3% of the unheard clips shipped were confirmed wrong, counted from 100 clips (§5). */
export const UNHEARD_WRONG_LIMIT = 0.03;
export const UNHEARD_MIN_COUNT = 100;

const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);
export const listName = (unit) => `eleven-${unit.replace('.', '')}.json`;

/** The words of an Arabic line without vowel marks, tatweel or punctuation. */
export const wordsOf = (ar) =>
  ar
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[.,!?:؟،·←"'()«»…-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** A small seeded generator (mulberry32): the same seed always gives the same draw. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The random half (rounded up) of the candidate keys, from the seed. Both lists come back sorted. */
export function draw(candidates, seed) {
  const keys = [...candidates].sort();
  const rand = seeded(seed);
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [keys[i], keys[j]] = [keys[j], keys[i]];
  }
  const n = Math.ceil(keys.length / 2);
  return { sampled: keys.slice(0, n).sort(), unheard: keys.slice(n).sort() };
}

/** Every row of every applied list, with its file name. */
export function appliedRows(dir = defaultAppliedDir) {
  return readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .flatMap((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')).map((row) => ({ ...row, file })));
}

/** voice name -> the words that voice has in a clip Ben heard (every applied row that is not `unheard`). */
export function heardWords(rows) {
  const byVoice = new Map();
  for (const r of rows) {
    if (r.passed === 'unheard') continue;
    if (!byVoice.has(r.voice)) byVoice.set(r.voice, new Set());
    for (const w of wordsOf(r.ar)) byVoice.get(r.voice).add(w);
  }
  return byVoice;
}

/**
 * Sorts new lines into always heard and candidates for the draw (ADR 0031 §2).
 * @param lines lines.json rows without an applied take
 * @param sources key -> the manifest sources of that clip
 * @param heard heardWords() of the applied lists
 * @returns {{ always: Record<string, string[]>, candidates: string[] }} always: key -> reasons (intro, checkpoint,
 *   respell, gemini, reported, new-word)
 */
export function classify({ lines, sources = new Map(), respell = [], heard = new Map(), flagged = new Set(), reported = new Set(), voiceMap }) {
  const known = new Map([...heard].map(([voice, words]) => [voice, new Set(words)]));
  const voiceOf = (line) => voiceForLine(line, voiceMap).name;
  const learn = (line) => {
    const voice = voiceOf(line);
    if (!known.has(voice)) known.set(voice, new Set());
    for (const w of wordsOf(line.ar)) known.get(voice).add(w);
  };
  const always = {};
  const rest = [];
  for (const line of lines) {
    const src = sources.get(line.key) ?? [];
    const reasons = [];
    if (src.some((s) => s.startsWith('lexicon:'))) reasons.push('intro');
    if (src.some((s) => /^[ur]\d+:checkpoint$/.test(s))) reasons.push('checkpoint');
    if (respellHits(line, respell).length) reasons.push('respell');
    if (flagged.has(line.key)) reasons.push('gemini');
    if (reported.has(line.key)) reasons.push('reported');
    if (reasons.length) {
      always[line.key] = reasons;
      learn(line);
    } else rest.push(line);
  }
  // A word with no heard clip in that voice: the first line that carries it is heard, and covers the word for the rest.
  const candidates = [];
  for (const line of rest) {
    const have = known.get(voiceOf(line)) ?? new Set();
    if (wordsOf(line.ar).some((w) => !have.has(w))) {
      always[line.key] = ['new-word'];
      learn(line);
    } else candidates.push(line.key);
  }
  return { always, candidates: candidates.sort() };
}

/** One draw: the record sample.test.mjs checks. */
export function planDraw({ unit, seed, gemini, ...input }) {
  const { always, candidates } = classify(input);
  return { unit, list: listName(unit), seed, gemini, always, candidates, ...draw(candidates, seed) };
}

/** How a draw's sample went: `failed` when more than 1 in 20 of it is bad, `open` while Ben has not marked it. */
export function verdict(d) {
  if (!d.result) return { open: d.sampled.length > 0, failed: false, bad: 0, size: d.sampled.length };
  const bad = d.result.bad.length;
  return { open: false, failed: bad > d.sampled.length * SAMPLE_BAD_LIMIT, bad, size: d.sampled.length };
}

/**
 * How apply.mjs records a key (ADR 0031 §2): `heard`, `sampled`, `unheard`, or undefined when no draw names it (a take
 * Ben picked, as before). An unheard key that Ben did hear is `heard`: after a failed sample, or with a retake he picked.
 * `blocked` says why an unheard key cannot be applied yet.
 */
export function passedOf(draws, key, take = 0) {
  for (const d of [...draws].reverse()) {
    if (key in d.always) return { passed: 'heard' };
    if (d.sampled.includes(key)) return { passed: 'sampled' };
    if (d.unheard.includes(key)) {
      const v = verdict(d);
      if (take > 0 || v.failed) return { passed: 'heard' };
      if (v.open) return { passed: 'unheard', blocked: 'the sample has no result yet (sample.mjs result)' };
      return { passed: 'unheard' };
    }
  }
  return {};
}

/** The draws of a unit's list (an array, one per batch of new lines). */
export const loadDraws = (list, dir = samplesDir) => readJson(join(dir, list), []);

/**
 * The gate (sample.test.mjs): every `sampled` or `unheard` applied row is in a draw of its list that the seed
 * reproduces; an unheard row also needs the Gemini pass, a marked sample that passed, and take 1 (`t0`).
 * @returns problems, one line each
 */
export function checkRecords(rows, drawsOf) {
  const problems = [];
  const checked = new Set();
  for (const row of rows) {
    if (row.passed === undefined || row.passed === 'heard') continue;
    if (row.passed !== 'sampled' && row.passed !== 'unheard') {
      problems.push(`${row.file} ${row.key}: unknown passed "${row.passed}"`);
      continue;
    }
    const draws = drawsOf(row.file);
    const d = [...draws].reverse().find((x) => x[row.passed].includes(row.key));
    if (!d) {
      problems.push(`${row.file} ${row.key}: ${row.passed}, but no draw in samples/${row.file} lists it so`);
      continue;
    }
    const id = `${row.file}#${draws.indexOf(d)}`;
    if (!checked.has(id)) {
      checked.add(id);
      const again = draw(d.candidates, d.seed);
      if (JSON.stringify(again) !== JSON.stringify({ sampled: d.sampled, unheard: d.unheard })) {
        problems.push(`samples/${id}: seed ${d.seed} does not give this split (a draw is made by sample.mjs, never by hand)`);
      }
    }
    if (row.passed !== 'unheard') continue;
    const v = verdict(d);
    if (!d.gemini?.models?.length) problems.push(`${row.file} ${row.key}: unheard, but its draw records no Gemini pass`);
    if (v.open) problems.push(`${row.file} ${row.key}: unheard, but the sample of its draw has no result`);
    if (v.failed) problems.push(`${row.file} ${row.key}: unheard, but the sample failed (${v.bad} bad of ${v.size}): Ben hears the whole unit`);
    if (row.take !== 't0') problems.push(`${row.file} ${row.key}: an unheard clip ships with take 1, this row has ${row.take}`);
  }
  return problems;
}

/**
 * §5: of the unheard clips shipped (the ones still unheard, and the ones confirmed wrong since), the share Ben
 * confirmed wrong after a report. `stop` when it passes 3% with at least 100 shipped: sampling ends.
 */
export function unheardStats(rows, wrong = []) {
  const unheard = rows.filter((r) => r.passed === 'unheard').map((r) => r.key);
  const stillUnheard = new Set(unheard);
  const wrongKeys = [...new Set(wrong.map((w) => w.key))];
  const shipped = unheard.length + wrongKeys.filter((k) => !stillUnheard.has(k)).length;
  const share = shipped ? wrongKeys.length / shipped : 0;
  return { unheard, shipped, wrong: wrongKeys.length, share, stop: shipped >= UNHEARD_MIN_COUNT && share > UNHEARD_WRONG_LIMIT };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args[i + 1];
  };
  const keysOf = (name) => (opt(name) ?? '').split(',').map((k) => k.trim()).filter(Boolean);
  const [cmd, a, b] = args;
  const writeDraws = (list, draws) => {
    mkdirSync(samplesDir, { recursive: true });
    writeFileSync(join(samplesDir, list), JSON.stringify(draws, null, 1) + '\n');
  };

  if (cmd === 'plan' && a && b && !b.startsWith('--')) {
    if (!opt('flags')) throw new Error('plan needs --flags <flags.json>: Gemini judges every first take before the draw (ADR 0031 §3, gemini.mjs ask + flags)');
    const { buildManifest } = await import('../tts-azure/walk.mjs');
    const { coursePath } = await import('../tts-azure/paths.mjs');
    const rows = appliedRows();
    const applied = new Set(rows.map((r) => r.key));
    const all = JSON.parse(readFileSync(b, 'utf8'));
    const lines = all.filter((l) => !applied.has(l.key) && !/[A-Za-z0-9]/.test(l.ar));
    const flags = JSON.parse(readFileSync(opt('flags'), 'utf8'));
    const manifest = buildManifest(JSON.parse(readFileSync(coursePath, 'utf8')));
    const seed = opt('seed') !== undefined ? Number(opt('seed')) : randomInt(2 ** 32);
    if (!Number.isInteger(seed) || seed < 0) throw new Error('--seed wants a whole number');
    const d = planDraw({
      unit: a,
      seed,
      gemini: { models: (opt('models') ?? 'gemini-3.8-flash,gemini-3.7-flash').split(','), flagged: flags.length },
      lines,
      sources: new Map(manifest.map((r) => [r.key, r.sources])),
      respell: readJson(opt('respell') ?? join(here, 'respell.json'), []),
      heard: heardWords(rows),
      flagged: new Set(flags.map((f) => f.key)),
      reported: new Set(keysOf('reported')),
      voiceMap: loadVoiceMap(opt('voices')),
    });
    const draws = loadDraws(d.list);
    if (draws.some((x) => !x.result && x.sampled.length)) throw new Error(`samples/${d.list} has a draw with no result yet: record it first (sample.mjs result)`);
    writeDraws(d.list, [...draws, d]);
    const listen = new Set([...Object.keys(d.always), ...d.sampled]);
    const unheard = new Set(d.unheard);
    writeFileSync(join(dirname(b), 'listen.json'), JSON.stringify(all.filter((l) => listen.has(l.key)), null, 1));
    writeFileSync(join(dirname(b), 'unheard.json'), JSON.stringify(all.filter((l) => unheard.has(l.key)), null, 1));
    const reasons = {};
    for (const r of Object.values(d.always).flat()) reasons[r] = (reasons[r] ?? 0) + 1;
    console.log(`${lines.length} new lines (seed ${seed}): ${Object.keys(d.always).length} always heard ${JSON.stringify(reasons)}, ${d.sampled.length} sampled, ${d.unheard.length} unheard`);
    console.log(`Ben hears ${listen.size}: page.mjs mark ${join(dirname(b), 'listen.json')} <clips dir> <out.html> --continuous`);
  } else if (cmd === 'result' && a) {
    const list = listName(a);
    const draws = loadDraws(list);
    const d = draws.at(-1);
    if (!d) throw new Error(`no draw in samples/${list}`);
    const bad = keysOf('bad');
    if (!bad.length && !args.includes('--clean')) throw new Error('result wants --bad k1,k2 (the sampled lines Ben marked) or --clean');
    const outside = bad.filter((k) => !d.sampled.includes(k));
    if (outside.length) throw new Error(`not in the sample (a bad always-heard line just gets a retake): ${outside.join(' ')}`);
    d.result = { bad: bad.sort() };
    writeDraws(list, draws);
    const v = verdict(d);
    console.log(`sample of ${v.size}: ${v.bad} bad -> ${v.failed ? 'FAILED (more than 1 in 20)' : 'passed'}`);
    if (v.failed) console.log(`Ben hears the whole unit: the ${d.unheard.length} lines of unheard.json go on a mark page too; apply.mjs then records them as heard.`);
    else console.log(`${d.unheard.length} clips ship unheard with take 1: apply.mjs ... --sample`);
  } else if (cmd === 'unheard') {
    const rows = appliedRows();
    const s = unheardStats(rows, readJson(join(samplesDir, WRONG_FILE), []));
    console.log(`${s.shipped} unheard clips shipped, ${s.unheard.length} still unheard, ${s.wrong} confirmed wrong (${(s.share * 100).toFixed(1)}%)`);
    console.log(
      s.stop
        ? 'More than 3% wrong: sampling stops (ADR 0031 §5). Ben hears every unheard clip, new and shipped.'
        : s.shipped < UNHEARD_MIN_COUNT
          ? `The 3% measure counts from ${UNHEARD_MIN_COUNT} clips.`
          : 'Under 3%: sampling goes on.',
    );
    if (args.includes('--keys')) for (const r of rows.filter((x) => x.passed === 'unheard')) console.log(`${r.key}  ${r.file}  ${r.voice}  ${r.ar}`);
  } else if (cmd === 'wrong' && /^[0-9a-f]{16}$/.test(a ?? '')) {
    const row = appliedRows().find((r) => r.key === a);
    if (row?.passed !== 'unheard') throw new Error(`${a} is not an unheard clip (${row ? `${row.file}: ${row.passed ?? 'heard'}` : 'in no applied list'})`);
    const path = join(samplesDir, WRONG_FILE);
    const wrong = readJson(path, []);
    if (!wrong.some((w) => w.key === a)) wrong.push({ key: a, list: row.file, ar: row.ar, ...(opt('note') ? { note: opt('note') } : {}) });
    mkdirSync(samplesDir, { recursive: true });
    writeFileSync(path, JSON.stringify(wrong, null, 1) + '\n');
    console.log(`recorded. Next: a take Ben picks (retake.mjs, page.mjs pick, apply.mjs --take ${a}=t<n>), which makes the row heard.`);
  } else {
    throw new Error('usage: sample.mjs plan <unit> <lines.json> --flags <flags.json> | result <unit> --bad k1,k2|--clean | unheard [--keys] | wrong <key>');
  }
}
