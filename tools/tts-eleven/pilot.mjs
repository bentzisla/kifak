// Generates one ElevenLabs (Eleven v3) clip per line of a lines.json made by tools/tts-sofelia/lines.mjs.
// Usage: node tools/tts-eleven/pilot.mjs <lines.json> <out dir> --m <voice id> --f <voice id> [--model eleven_v4] [--text ar|ttsText]
// --text ttsText sends the vowelled respelling Azure gets (a lines.json entry needs a ttsText field).
// --respell <file> (with --text ar) replaces a word by its entry's `send` spelling when the line's heTranslit has the
// entry's heTranslit word; tools/tts-eleven/respell.json holds the words whose plain spelling is read wrongly.
// A row with "heard": false is a guess: the run ends by listing the clips that used one.
// --qaf (with --text ar) also writes ق as أ in a word whose heTranslit word (same position) has no ק: the course
// reads ق as a glottal stop, and v4 often says q or g.
// --imala (with --text ar) writes a final ة as ِه (kasra + ه) when the heTranslit word at the same position ends in
// e (ֶה or ֵה, a dagesh may sit between): v4 reads every final ة as -a, and the course says -e.
// --qaf and --imala only touch a line whose words line up (see text.mjs); table rows apply to any line.
// Needs ELEVENLABS_API_KEY with text-to-speech permission. Existing clips are skipped, so a rerun resumes.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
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
if (!linesPath || !outDir || !voices.m || !voices.f) {
  throw new Error('usage: pilot.mjs <lines.json> <out dir> --m <voice id> --f <voice id>');
}
if (!key) throw new Error('ELEVENLABS_API_KEY is not set');

// Lines that are not speech (the Arabizi card) have Latin letters or digits.
const lines = JSON.parse(readFileSync(linesPath, 'utf8')).filter((l) => !/[A-Za-z0-9]/.test(l.ar));
mkdirSync(outDir, { recursive: true });

let chars = 0;
let made = 0;
const unheardKeys = [];
for (const line of lines) {
  const file = join(outDir, `${line.key}.mp3`);
  if (existsSync(file)) continue;
  const { text, unheard } = textOf(line);
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voices[line.gender]}?output_format=mp3_44100_64`,
    {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: model }),
    },
  );
  if (!res.ok) {
    console.error(`${line.key} ${text}: ${res.status} ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  chars += text.length;
  made += 1;
  if (unheard.length) unheardKeys.push(`${line.key} (${unheard.join(', ')})`);
  console.log(`${line.gender} ${line.key} ${text}  (credits header: ${res.headers.get('character-cost') ?? '?'})`);
}
console.log(`made ${made} of ${lines.length} lines, ${chars} characters sent`);
if (unheardKeys.length) console.log(`listen first, these use respellings not yet heard:\n  ${unheardKeys.join('\n  ')}`);
