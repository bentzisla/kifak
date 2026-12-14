// Generates one ElevenLabs (default model eleven_v4) clip per line of a lines.json made by tools/tts-eleven/lines.mjs.
// Usage: node tools/tts-eleven/pilot.mjs <lines.json> <out dir> [--m <voice id>] [--f <voice id>] [--model eleven_v4]
//   [--text ar|ttsText] [--voices <voices.json>] [--allow-pending]
// The voice of each line comes from tools/tts-eleven/voices.json (voice-map.mjs): a line with `speaker` (a character
// voice, ADR 0015 §1a) uses that character's voice; every other line the gender voice, --m / --f or the map's defaults
// (Hadi N / Salma). A line whose speaker's voice is still pending is skipped and listed, unless --allow-pending (then
// it is made with the gender voice, for trying out only: apply.mjs leaves it out too unless --allow-pending).
// --text ttsText sends the vowelled respelling Azure gets (a lines.json entry needs a ttsText field).
// --respell <file> (with --text ar) replaces a word by its entry's `send` spelling when the line's heTranslit has the
// entry's heTranslit word (the same letters and vowels: text.mjs `reading`); tools/tts-eleven/respell.json holds
// the words whose plain spelling is read wrongly.
// A row with "heard": false is a guess: the run ends by listing the clips that used one.
// --qaf (with --text ar) also writes ق as أ in a word whose heTranslit word (same position) has no ק: the course
// reads ق as a glottal stop, and v4 often says q or g.
// --imala (with --text ar) writes a final ة as ِهْ (kasra, ه, sukun) when the heTranslit word at the same position ends in
// e (ֶה or ֵה, a dagesh may sit between): v4 reads every final ة as -a, and the course says -e.
// --rules (with --text ar) adds the general patterns of text.mjs: a sukun on a final consonant, the article assimilated
// before a sun letter. --question-model <model> sends a line that ends in a question mark to that model (eleven_v3).
// --vowel (with --text ar) writes the full vowelling read off the heTranslit (text.mjs vowelize; FIXES.md, u36), after
// the other rules; a word whose letters do not pair up with its heTranslit is left as it was.
// --qaf, --imala, --rules and --vowel only touch a line whose words line up (see text.mjs); table rows apply to any line.
// Needs ELEVENLABS_API_KEY with text-to-speech permission. Existing clips are skipped, so a rerun resumes.
// A line whose key is already in an applied list (an ElevenLabs clip Ben accepted, in this or another unit: same text
// and voice) is skipped too, so nobody hears it twice; --include-applied makes it anyway.
// <out dir>/sent.json records per key the text sent, the model and the voice id (apply.mjs copies them into applied/).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { speak, requireVoices } from './request.mjs';
import { makeTextOf, optionsRecord, textOptions } from './text.mjs';
import { loadVoiceMap, splitPending, voiceForLine } from './voice-map.mjs';
import { loadApplied } from '../tts-azure/eleven-only.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args[i + 1];
};
const [linesPath, outDir] = args;
const map = loadVoiceMap(opt('voices'));
const cli = requireVoices({ m: opt('m') ?? map.defaults.m.id, f: opt('f') ?? map.defaults.f.id });
const allowPending = args.includes('--allow-pending');
const model = opt('model') ?? 'eleven_v4';
// v4 often reads a question flat; Ben picked the v3 take of most question lines he marked (u14-u17 catch-up,
// 2026-11-15 to 2026-11-24; FIXES.md).
const questionModel = opt('question-model');
const modelFor = (text) => (questionModel && /[?؟][\s.!"»]*$/.test(text) ? questionModel : model);
const options = textOptions(args, opt);
const textOf = makeTextOf(options);
const opts = optionsRecord(options);
const key = process.env.ELEVENLABS_API_KEY;
if (!linesPath || !outDir || linesPath.startsWith('--') || outDir.startsWith('--')) {
  throw new Error('usage: pilot.mjs <lines.json> <out dir> [--m <voice id>] [--f <voice id>]');
}
if (!key) throw new Error('ELEVENLABS_API_KEY is not set');

// Lines that are not speech (the Arabizi card) have Latin letters or digits.
const applied = args.includes('--include-applied') ? new Map() : loadApplied();
const speech = JSON.parse(readFileSync(linesPath, 'utf8')).filter((l) => !/[A-Za-z0-9]/.test(l.ar));
const all = speech.filter((l) => !applied.has(l.key));
if (speech.length > all.length) console.log(`${speech.length - all.length} lines already have an accepted ElevenLabs clip (applied list): skipped`);
const { ready: lines, pending } = splitPending(all, map, allowPending);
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
  const voice = voiceForLine(line, map, cli);
  let audio;
  let cost;
  try {
    ({ audio, cost } = await speak({ voice: voice.id, text, model: modelFor(text), key }));
  } catch (e) {
    console.error(`${line.key} ${text}: ${e.message}`);
    process.exit(1);
  }
  writeFileSync(file, audio);
  sent[line.key] = { text, model: modelFor(text), voice: voice.id, opts, at: new Date().toISOString(), ...(voice.pending ? { pending: true } : {}) };
  writeFileSync(sentPath, JSON.stringify(sent, null, 1) + '\n');
  chars += text.length;
  made += 1;
  if (unheard.length) unheardKeys.push(`${line.key} (${unheard.join(', ')})`);
  console.log(`${voice.name}${voice.pending ? ' (PENDING)' : ''} ${line.key} ${text}  (credits header: ${cost ?? '?'})`);
}
console.log(`made ${made} of ${lines.length} lines, ${chars} characters sent`);
if (unheardKeys.length) console.log(`listen first, these use respellings not yet heard:\n  ${unheardKeys.join('\n  ')}`);
if (pending.length) {
  const who = [...new Set(pending.map((l) => l.speaker))].join(', ');
  console.log(
    `${allowPending ? 'made with the gender voice (try-out only, voice pending)' : 'NOT made, voice pending'} for ${who} ` +
      `(tools/tts-eleven/voices.json): ${pending.map((l) => l.key).join(' ')}`,
  );
}
