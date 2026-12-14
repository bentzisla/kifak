// WIP helper (removed before merge): for a unit already recorded in <old dir>, list the lines whose text or model
// changes under the current pilot options, and copy every unchanged clip (with its sent.json row) into <new dir>,
// so pilot.mjs on <new dir> makes only the changed lines.
// Usage: node wip-takes/carry.mjs <lines.json> <old dir> <new dir> [pilot options] [--dry]
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeTextOf, textOptions } from '../tools/tts-eleven/text.mjs';
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i < 0 ? undefined : args[i + 1]; };
const [linesPath, oldDir, newDir] = args;
const dry = args.includes('--dry');
const model = opt('model') ?? 'eleven_v4';
const qm = opt('question-model');
const modelFor = (t) => (qm && /[?؟][\s.!"»]*$/.test(t) ? qm : model);
const textOf = makeTextOf(textOptions(args, opt));
const lines = JSON.parse(readFileSync(linesPath, 'utf8'));
const old = JSON.parse(readFileSync(join(oldDir, 'sent.json'), 'utf8'));
const out = {};
let changed = 0, chars = 0;
if (!dry) mkdirSync(newDir, { recursive: true });
for (const l of lines) {
  const o = old[l.key];
  if (!o) continue;
  const { text } = textOf(l);
  if (text === o.text && modelFor(text) === o.model) {
    out[l.key] = o;
    if (!dry && existsSync(join(oldDir, `${l.key}.mp3`))) copyFileSync(join(oldDir, `${l.key}.mp3`), join(newDir, `${l.key}.mp3`));
  } else { changed++; chars += text.length; console.log(`${l.key}  ${o.text}  ->  ${text} (${modelFor(text)})`); }
}
if (!dry) writeFileSync(join(newDir, 'sent.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${changed} lines change, about ${chars} characters`);
