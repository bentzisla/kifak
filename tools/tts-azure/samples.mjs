#!/usr/bin/env node
// Voice audition for dialect audio (see memory/ADR: Azure TTS, generated offline, bundled).
// Renders the same phrases with each Levantine neural voice, twice: from the authored Arabic and from the
// dialect respelling built from heTranslit (phoneticArabicFromTranslit). Writes mp3s + index.html.
// Usage: AZURE_SPEECH_KEY=... AZURE_SPEECH_REGION=eastus node tools/tts-azure/samples.mjs [outDir]
// The key is read from the environment only; it is never written anywhere.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const key = process.env.AZURE_SPEECH_KEY;
const region = process.env.AZURE_SPEECH_REGION;
if (!key || !region) {
  console.error('Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (open a new terminal after setx).');
  process.exit(1);
}
const outDir = resolve(process.argv[2] ?? join(here, '..', '..', 'tts-samples'));

const VOICES = [
  ['ar-JO-SanaNeural', 'ירדן · סנא (אישה)'],
  ['ar-JO-TaimNeural', 'ירדן · תים (גבר)'],
  ['ar-LB-LaylaNeural', 'לבנון · ליילא (אישה)'],
  ['ar-LB-RamiNeural', 'לבנון · ראמי (גבר)'],
  ['ar-SY-AmanyNeural', 'סוריה · אמאני (אישה)'],
  ['ar-SY-LaithNeural', 'סוריה · לית\' (גבר)'],
];
const VARIANTS = [
  ['ar', 'כתיב ערבי רגיל'],
  ['phonetic', 'כתיב פונטי לפי התעתיק'],
];
const phrases = JSON.parse(await readFile(join(here, 'sample-phrases.json'), 'utf8'));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function ssml(voice, field) {
  const lang = voice.slice(0, 5);
  const body = phrases.map((p) => esc(p[field])).join('<break time="900ms"/>');
  return `<speak version="1.0" xml:lang="${lang}" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="${voice}"><prosody rate="-10%">${body}</prosody></voice></speak>`;
}

await mkdir(outDir, { recursive: true });
const rows = [];
for (const [voice, label] of VOICES) {
  const cells = [];
  for (const [field] of VARIANTS) {
    const file = `${voice}.${field}.mp3`;
    const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
        'User-Agent': 'arabic-duolingo-tts-samples',
      },
      body: ssml(voice, field),
    });
    if (!res.ok) {
      console.error(`${voice} ${field}: HTTP ${res.status} ${await res.text()}`);
      cells.push(`<td>שגיאה ${res.status}</td>`);
      continue;
    }
    await writeFile(join(outDir, file), Buffer.from(await res.arrayBuffer()));
    console.log('ok', file);
    cells.push(`<td><audio controls preload="none" src="${file}"></audio></td>`);
    await new Promise((r) => setTimeout(r, 1500)); // stay under the F0 rate limit
  }
  rows.push(`<tr><th>${label}</th>${cells.join('')}</tr>`);
}

const list = phrases.map((p) => `<li><b>${esc(p.heTranslit)}</b> · ${esc(p.he)}</li>`).join('');
await writeFile(
  join(outDir, 'index.html'),
  `<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><title>דוגמאות קול</title>
<style>body{font-family:system-ui,sans-serif;max-width:900px;margin:24px auto;padding:0 16px}td,th{padding:8px;text-align:start}audio{width:260px}</style>
<h1>דוגמאות קול לערבית מדוברת</h1><p>כל הקלטה אומרת את המשפטים האלה לפי הסדר:</p><ol>${list}</ol>
<table><tr><th>קול</th>${VARIANTS.map(([, l]) => `<th>${l}</th>`).join('')}</tr>${rows.join('')}</table></html>`,
);
console.log('\nOpen', join(outDir, 'index.html'));
