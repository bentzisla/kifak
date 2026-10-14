// Generates one ElevenLabs (Eleven v3) clip per line of a lines.json made by tools/tts-sofelia/lines.mjs.
// Usage: node tools/tts-eleven/pilot.mjs <lines.json> <out dir> --m <voice id> --f <voice id> [--model eleven_v4] [--text ar|ttsText]
// --text ttsText sends the vowelled respelling Azure gets (a lines.json entry needs a ttsText field).
// --respell <file> (with --text ar) replaces a word by its entry's `send` spelling when the line's heTranslit has the
// entry's heTranslit word; tools/tts-eleven/respell.json holds the words whose plain spelling is read wrongly.
// --qaf (with --text ar) also writes ق as أ in a word whose heTranslit word (same position) has no ק: the course
// reads ق as a glottal stop, and v4 often says q or g.
// Needs ELEVENLABS_API_KEY with text-to-speech permission. Existing clips are skipped, so a rerun resumes.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args[i + 1];
};
const [linesPath, outDir] = args;
const voices = { m: opt('m'), f: opt('f') };
const model = opt('model') ?? 'eleven_v4';
const field = opt('text') ?? 'ar';
const qaf = args.includes('--qaf');
const respell = opt('respell') ? JSON.parse(readFileSync(opt('respell'), 'utf8')) : [];
const textOf = (line) => {
  if (field !== 'ar') return line[field];
  // A word may carry the conjunction و (Hebrew ו with its vowel), which the table entries leave out.
  const he = line.heTranslit
    .split(/\s+/)
    .map((w) => w.replace(/[.,!?:·]/g, ''))
    .flatMap((w) => [w, w.replace(/^ו[ְ-ּ]*/, '')]);
  // Words line up by position when both sides have the same number of words.
  const heWords = line.heTranslit.split(/\s+/);
  const arCount = line.ar.split(/\s+/).length;
  let index = -1;
  return line.ar
    .split(/(\s+)/)
    .map((w) => {
      if (/^\s+$/.test(w)) return w;
      index += 1;
      const bare = w.replace(/[.,!?:؟،·]/g, '');
      for (const word of [bare, bare.replace(/^و/, '')]) {
        const r = respell.find((e) => e.ar === word && he.includes(e.heTranslit));
        if (r) return w.replace(word, r.send);
      }
      if (qaf && w.includes('ق') && arCount === heWords.length && !heWords[index].includes('ק')) {
        return w.replaceAll('ق', 'أ');
      }
      return w;
    })
    .join('');
};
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
for (const line of lines) {
  const file = join(outDir, `${line.key}.mp3`);
  if (existsSync(file)) continue;
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voices[line.gender]}?output_format=mp3_44100_64`,
    {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text: textOf(line), model_id: model }),
    },
  );
  if (!res.ok) {
    console.error(`${line.key} ${textOf(line)}: ${res.status} ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  chars += textOf(line).length;
  made += 1;
  console.log(`${line.gender} ${line.key} ${textOf(line)}  (credits header: ${res.headers.get('character-cost') ?? '?'})`);
}
console.log(`made ${made} of ${lines.length} lines, ${chars} characters sent`);
