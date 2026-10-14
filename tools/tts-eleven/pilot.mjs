// Generates one ElevenLabs (Eleven v3) clip per line of a lines.json made by tools/tts-sofelia/lines.mjs.
// Usage: node tools/tts-eleven/pilot.mjs <lines.json> <out dir> --m <voice id> --f <voice id>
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
      body: JSON.stringify({ text: line.ar, model_id: 'eleven_v3' }),
    },
  );
  if (!res.ok) {
    console.error(`${line.key} ${line.ar}: ${res.status} ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  chars += line.ar.length;
  made += 1;
  console.log(`${line.gender} ${line.key} ${line.ar}  (credits header: ${res.headers.get('character-cost') ?? '?'})`);
}
console.log(`made ${made} of ${lines.length} lines, ${chars} characters sent`);
