// Generates extra takes of chosen lines, optionally with a different spelling, to <dir>/<key>.t<n>.mp3.
// Usage: node tools/tts-eleven/retake.mjs <lines.json> <takes.json> <out dir> [--m <voice id>] [--f <voice id>] [--model eleven_v4]
//   [--respell <file>] [--qaf] [--imala] [--rules] [--vowel] [--text ar|ttsText] [--voices <voices.json>] [--allow-pending]
// takes.json: [{ "key": "...", "text": "optional spelling to send instead of the line's ar", "takes": 2 }, ...]
// Without a take's `text`, the line's text is made as pilot.mjs makes it, with the same options.
// The voice per line is pilot.mjs's (voices.json via voice-map.mjs: a character's own voice, else --m / --f or the
// defaults); a line whose speaker's voice is pending is skipped unless --allow-pending.
// Several entries may name the same key; take numbers continue after the files already there.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { speak, requireVoices } from './request.mjs';
import { makeTextOf, optionsRecord, textOptions } from './text.mjs';
import { loadVoiceMap, voiceForLine } from './voice-map.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args[i + 1];
};
const [linesPath, takesPath, outDir] = args;
const map = loadVoiceMap(opt('voices'));
const cli = requireVoices({ m: opt('m') ?? map.defaults.m.id, f: opt('f') ?? map.defaults.f.id });
const allowPending = args.includes('--allow-pending');
if (!linesPath || !takesPath || !outDir || [linesPath, takesPath, outDir].some((a) => a.startsWith('--'))) {
  throw new Error('usage: retake.mjs <lines.json> <takes.json> <out dir> [--m <voice id>] [--f <voice id>]');
}
const model = opt('model') ?? 'eleven_v4';
const options = textOptions(args, opt);
const textOf = makeTextOf(options);
const opts = optionsRecord(options);
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error('ELEVENLABS_API_KEY is not set');

const lines = new Map(JSON.parse(readFileSync(linesPath, 'utf8')).map((l) => [l.key, l]));
const wanted = JSON.parse(readFileSync(takesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });
const log = [];
const skipped = [];

for (const w of wanted) {
  const line = lines.get(w.key);
  if (!line) throw new Error(`no line ${w.key}`);
  const voice = voiceForLine(line, map, cli);
  if (voice.pending && !allowPending) {
    skipped.push(`${w.key} (${voice.speaker})`);
    continue;
  }
  const text = w.text ?? textOf(line).text;
  for (let i = 0; i < (w.takes ?? 2); i += 1) {
    const n = readdirSync(outDir).filter((f) => f.startsWith(`${w.key}.t`) && f.endsWith('.mp3')).length + 1;
    let audio;
    try {
      ({ audio } = await speak({ voice: voice.id, text, model, key }));
    } catch (e) {
      console.error(`${w.key} ${text}: ${e.message}`);
      process.exit(1);
    }
    const file = `${w.key}.t${n}.mp3`;
    writeFileSync(join(outDir, file), audio);
    log.push({ key: w.key, take: n, file, text, model, voice: voice.id, opts: w.text ? 'custom' : opts, at: new Date().toISOString(), ...(voice.pending ? { pending: true } : {}) });
    console.log(`${file}  ${voice.name}${voice.pending ? ' (PENDING)' : ''}  ${text}`);
  }
}
writeFileSync(join(outDir, `takes-${Date.now()}.json`), JSON.stringify(log, null, 1));
if (skipped.length) console.log(`NOT made, voice pending (tools/tts-eleven/voices.json; --allow-pending to try anyway): ${skipped.join(' ')}`);
