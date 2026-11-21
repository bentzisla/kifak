// Copies the accepted ElevenLabs takes of a unit into the app and records them (ADR 0015 §2): each clip goes over
// apps/mobile/assets/audio/tts/<key>.mp3, and its row (key, gender, voice, model, take, ar, sent) is merged into
// tools/tts-eleven/applied/eleven-<unit>.json (same key = row replaced in place, new keys appended). Idempotent.
// Usage: node tools/tts-eleven/apply.mjs <unit> <lines.json> <clips dir> [--takes <dir>] [--take key=t2,key=t1]
//          [--exclude key,key] [--model eleven_v4] [--text ar] [--respell <file>] [--qaf] [--imala] [--dry-run]
//          [--voices <voices.json>] [--allow-pending] [--sample]
//   A character-voice line (`speaker`, ADR 0015 §1a) is applied only if its take used that character's voice in
//   voices.json, and never while that voice is pending (unless --allow-pending).
//   <clips dir>  the first takes of pilot.mjs (<key>.mp3, take t0); its sent.json gives the text sent per key
//   --take       use retake n of a key instead (<takes dir>/<key>.t<n>.mp3, text from that dir's takes-*.json)
//   --takes      the retake.mjs output dir (default: <clips dir>)
//   --exclude    lines Ben rejected: left out (no Azure fallback, ADR 0015 §5b: make more takes or rewrite the line)
//   --respell, --qaf, --imala, --text: only for a first take with no sent.json entry (a clips dir made before pilot.mjs
//                logged it); the text is then recomputed as pilot.mjs made it, so pass the options of that run.
//   --sample     ADR 0031 §2: record how each clip passed (`passed`: heard, sampled or unheard) from the unit's draws in
//                tools/tts-eleven/samples (sample.mjs); an unheard clip is left out until its sample has a result.
// A key already in another applied list keeps that clip unless --take names it. Lines with Latin letters or digits
// are not speech (pilot.mjs skips them) and are left out. The CLI also removes every applied key from the Azure legacy
// list (tools/tts-azure/azure-legacy.json), which may only shrink.
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { removeFromLegacy } from '../tts-azure/legacy.mjs';
import { appliedDir as defaultAppliedDir, mp3Dir as defaultMp3Dir } from '../tts-azure/paths.mjs';
import { makeTextOf, textOptions } from './text.mjs';
import { loadVoiceMap, voiceForLine, voiceName } from './voice-map.mjs';
import { listName, loadDraws, passedOf } from './sample.mjs';

/** Voice ids of ADR 0015 §1 -> the names the applied lists use (other ids are named by voices.json, voice-map.mjs). */
export const VOICE_NAMES = { IYnFszSKzmym2OstwHS0: 'Hadi N', a1KZUXKFVFDOb33I1uqr: 'Salma' };

const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);

/** `key=t2,key=3` -> Map key -> 2 */
export function parseTakes(spec = '') {
  const takes = new Map();
  for (const part of spec.split(',').filter(Boolean)) {
    const m = /^([0-9a-f]{16})=t?(\d+)$/.exec(part.trim());
    if (!m || Number(m[2]) < 1) throw new Error(`--take wants key=t<n> with n >= 1, got ${JSON.stringify(part)}`);
    takes.set(m[1], Number(m[2]));
  }
  return takes;
}

/**
 * A character-voice line (`speaker`, ADR 0015 §1a) is applied only when its take was made with that character's voice
 * from voices.json: a pending speaker (`pending`) or a take in another voice (`wrongVoice`, e.g. the map changed since)
 * is left out unless `allowPending`. The applied row records the name of the voice actually used, and the speaker.
 * `draws` (ADR 0031 §2, sample.mjs): each row then records how it passed; an unheard key whose sample has no result is left out (`notSampled`).
 * @returns {{ file, rows, noClip, elsewhere, excluded, recomputed, pending, wrongVoice, notSampled }} rows = the rows written for this run
 */
export function applyTakes({
  unit,
  lines,
  clipsDir,
  takesDir = clipsDir,
  takes = new Map(),
  exclude = new Set(),
  model = 'eleven_v4',
  textOf = makeTextOf({}),
  appliedDir = defaultAppliedDir,
  mp3Dir = defaultMp3Dir,
  voiceMap = loadVoiceMap(),
  allowPending = false,
  draws,
  dryRun = false,
}) {
  const name = `eleven-${unit.replace('.', '')}.json`;
  const speech = lines.filter((l) => !/[A-Za-z0-9]/.test(l.ar));
  const known = new Set(lines.map((l) => l.key));
  for (const k of [...takes.keys(), ...exclude]) if (!known.has(k)) throw new Error(`${k} is not a line of this lines.json`);

  const elsewhereFile = new Map();
  for (const f of readdirSync(appliedDir).filter((n) => n.endsWith('.json') && n !== name)) {
    for (const r of readJson(join(appliedDir, f), [])) elsewhereFile.set(r.key, f);
  }
  const sent = readJson(join(clipsDir, 'sent.json'), {});
  const retakeLog = readdirSync(takesDir)
    .filter((f) => f.startsWith('takes-') && f.endsWith('.json'))
    .sort()
    .flatMap((f) => readJson(join(takesDir, f), []));

  const rows = [];
  const copies = [];
  const noClip = [];
  const elsewhere = [];
  const excluded = [];
  const recomputed = [];
  const pending = [];
  const wrongVoice = [];
  const notSampled = [];
  for (const line of speech) {
    if (exclude.has(line.key)) {
      excluded.push(line.key);
      continue;
    }
    const want = voiceForLine(line, voiceMap);
    if (want.pending && !allowPending) {
      pending.push(`${line.key} (${line.speaker})`);
      continue;
    }
    const n = takes.get(line.key);
    if (n === undefined && elsewhereFile.has(line.key)) {
      elsewhere.push(`${line.key} (${elsewhereFile.get(line.key)})`);
      continue;
    }
    let from;
    let log;
    if (n !== undefined) {
      from = join(takesDir, `${line.key}.t${n}.mp3`);
      if (!existsSync(from)) throw new Error(`no take ${from}`);
      log = retakeLog.filter((t) => t.key === line.key && t.take === n).at(-1);
      if (!log) throw new Error(`no takes-*.json entry for ${line.key} take ${n} in ${takesDir}: the text sent is unknown`);
    } else {
      from = join(clipsDir, `${line.key}.mp3`);
      if (!existsSync(from)) {
        noClip.push(line.key);
        continue;
      }
      log = sent[line.key];
      if (!log) {
        log = { text: textOf(line).text };
        recomputed.push(line.key);
      }
    }
    if (line.speaker && !want.pending && log.voice !== undefined && log.voice !== want.id && !allowPending) {
      wrongVoice.push(`${line.key} (${line.speaker}: made with ${voiceName(log.voice, voiceMap)}, wants ${want.name})`);
      continue;
    }
    const how = draws ? passedOf(draws, line.key, n ?? 0) : {};
    if (how.blocked) {
      notSampled.push(`${line.key} (${how.blocked})`);
      continue;
    }
    // Takes logged before sent.json recorded a voice were made with the voice voices.json gives (the gender voices then).
    const usedId = log.voice ?? want.id;
    rows.push({
      key: line.key,
      gender: line.gender,
      ...(line.speaker ? { speaker: line.speaker } : {}),
      voice: VOICE_NAMES[usedId] ?? voiceName(usedId, voiceMap),
      model: log.model ?? model,
      take: `t${n ?? 0}`,
      ar: line.ar,
      sent: log.text,
      ...(how.passed ? { passed: how.passed } : {}),
    });
    copies.push([from, join(mp3Dir, `${line.key}.mp3`)]);
  }

  const path = join(appliedDir, name);
  const merged = readJson(path, []);
  const at = new Map(merged.map((r, i) => [r.key, i]));
  for (const r of rows) {
    if (at.has(r.key)) merged[at.get(r.key)] = r;
    else at.set(r.key, merged.push(r) - 1);
  }
  if (!dryRun) {
    for (const [from, to] of copies) copyFileSync(from, to);
    if (rows.length) writeFileSync(path, JSON.stringify(merged, null, 1) + '\n');
  }
  return { file: path, rows, noClip, elsewhere, excluded, recomputed, pending, wrongVoice, notSampled };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args[i + 1];
  };
  const [unit, linesPath, clipsDir] = args;
  if (!unit || !linesPath || !clipsDir || [unit, linesPath, clipsDir].some((a) => a.startsWith('--'))) {
    throw new Error('usage: apply.mjs <unit> <lines.json> <clips dir> [--takes <dir>] [--take key=t2,...] [--exclude key,...]');
  }
  const r = applyTakes({
    unit,
    lines: JSON.parse(readFileSync(linesPath, 'utf8')),
    clipsDir,
    takesDir: opt('takes') ?? clipsDir,
    takes: parseTakes(opt('take')),
    exclude: new Set((opt('exclude') ?? '').split(',').filter(Boolean)),
    model: opt('model') ?? 'eleven_v4',
    textOf: makeTextOf(textOptions(args, opt)),
    voiceMap: loadVoiceMap(opt('voices')),
    allowPending: args.includes('--allow-pending'),
    draws: args.includes('--sample') ? loadDraws(listName(unit)) : undefined,
    dryRun: args.includes('--dry-run'),
  });
  if (r.pending.length) console.log(`NOT applied, the speaker's voice is pending in voices.json: ${r.pending.join(' ')}`);
  if (r.wrongVoice.length) console.log(`NOT applied, take made in another voice than voices.json names (make a new take):\n  ${r.wrongVoice.join('\n  ')}`);
  if (r.notSampled.length) console.log(`NOT applied, unheard clips whose sample is not marked yet:\n  ${r.notSampled.join('\n  ')}`);
  if (args.includes('--sample')) {
    const count = (p) => r.rows.filter((row) => row.passed === p).length;
    console.log(`passed: ${count('heard')} heard, ${count('sampled')} sampled, ${count('unheard')} unheard, ${count(undefined)} in no draw (picked by Ben)`);
  }
  console.log(`${args.includes('--dry-run') ? 'would apply' : 'applied'} ${r.rows.length} clips -> ${r.file}`);
  if (!args.includes('--dry-run')) {
    const left = removeFromLegacy(r.rows.map((row) => row.key));
    if (left.length) console.log(`${left.length} keys left the Azure legacy list (tools/tts-azure/azure-legacy.json)`);
  }
  if (r.excluded.length) console.log(`excluded (not applied; no Azure fallback: make more takes or rewrite the line): ${r.excluded.join(' ')}`);
  if (r.elsewhere.length) console.log(`already ElevenLabs in another list (kept; name them with --take to replace):\n  ${r.elsewhere.join('\n  ')}`);
  if (r.noClip.length) console.log(`no first take in ${clipsDir} (not applied): ${r.noClip.join(' ')}`);
  if (r.recomputed.length) {
    console.log(`no sent.json entry, \`sent\` recomputed with the options given (wrong if respell.json changed since that run): ${r.recomputed.join(' ')}`);
  }
  console.log('Next: pnpm build-content, node --test tools/tts-eleven (the audio gate), commit the mp3s, the applied list and tools/tts-azure/azure-legacy.json.');
}
