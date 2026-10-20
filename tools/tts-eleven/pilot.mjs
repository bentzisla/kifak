// Generates one ElevenLabs (default model eleven_v4) clip per line of a lines.json made by tools/tts-eleven/lines.mjs.
// Usage: node tools/tts-eleven/pilot.mjs <lines.json> <out dir> --m <voice id> --f <voice id> [--model eleven_v4] [--text ar|ttsText]
// --text ttsText sends the vowelled respelling Azure gets (a lines.json entry needs a ttsText field).
// --respell <file> (with --text ar) replaces a word by its entry's `send` spelling when the line's heTranslit has the
// entry's heTranslit word; tools/tts-eleven/respell.json holds the words whose plain spelling is read wrongly.
// A row with "heard": false is a guess: the run ends by listing the clips that used one.
// --qaf (with --text ar) also writes ق as أ in a word whose heTranslit word (same position) has no ק: the course
// reads ق as a glottal stop, and v4 often says q or g.
// --imala (with --text ar) writes a final ة as ِهْ (kasra, ه, sukun) when the heTranslit word at the same position ends in
// e (ֶה or ֵה, a dagesh may sit between): v4 reads every final ة as -a, and the course says -e.
// --qaf and --imala only touch a line whose words line up (see text.mjs); table rows apply to any line.
// Needs ELEVENLABS_API_KEY with text-to-speech permission. Existing clips are skipped, so a rerun resumes.
// <out dir>/sent.json records per key the text sent, the model and the voice id (apply.mjs copies them into applied/).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { speak, requireVoices } from './request.mjs';
import { makeTextOf, textOptions } from './text.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args[i + 1];
};
const [linesPath, outDir] = args;
const voices = { m: opt('m'), f: opt('f') };
const model = opt('model') ?? 'eleven_v4';
const textOf = makeTextOf(textOptions(args, opt));
const key = process.env.ELEVENLABS_API_KEY;
if (!linesPath || !outDir || linesPath.startsWith('--') || outDir.startsWith('--')) {
  throw new Error('usage: pilot.mjs <lines.json> <out dir> --m <voice id> --f <voice id>');
}
requireVoices(voices);
if (!key) throw new Error('ELEVENLABS_API_KEY is not set');

// Lines that are not speech (the Arabizi card) have Latin letters or digits.
const lines = JSON.parse(readFileSync(linesPath, 'utf8')).filter((l) => !/[A-Za-z0-9]/.test(l.ar));
mkdirSync(outDir, { recursive: true });
const sentPath = join(outDir, 'sent.json');
const sent = existsSync(sentPath) ? JSON.parse(readFileSync(sentPath, 'utf8')) : {};

let chars = 0;
let made = 0;
const unheardKeys = [];
for (const line of lines) {
  const file = join(outDir, `${line.key}.mp3`);
  if (existsSync(file)) continue;
  const { text, unheard } = textOf(line);
  let audio;
  let cost;
  try {
    ({ audio, cost } = await speak({ voice: voices[line.gender], text, model, key }));
  } catch (e) {
    console.error(`${line.key} ${text}: ${e.message}`);
    process.exit(1);
  }
  writeFileSync(file, audio);
  sent[line.key] = { text, model, voice: voices[line.gender] };
  writeFileSync(sentPath, JSON.stringify(sent, null, 1) + '\n');
  chars += text.length;
  made += 1;
  if (unheard.length) unheardKeys.push(`${line.key} (${unheard.join(', ')})`);
  console.log(`${line.gender} ${line.key} ${text}  (credits header: ${cost ?? '?'})`);
}
console.log(`made ${made} of ${lines.length} lines, ${chars} characters sent`);
if (unheardKeys.length) console.log(`listen first, these use respellings not yet heard:\n  ${unheardKeys.join('\n  ')}`);
