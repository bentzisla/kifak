#!/usr/bin/env node
// Synthesizes the missing clips of manifest.json with Azure neural TTS -> apps/mobile/assets/audio/tts/<key>.mp3,
// then regenerates apps/mobile/src/features/audio/ttsAssets.ts. Dependency-free, Node >= 18.
// Usage: AZURE_SPEECH_KEY=... AZURE_SPEECH_REGION=eastus node tools/tts-azure/generate.mjs [--prune] [--limit N]
//   --prune            also delete mp3s whose key is no longer in the manifest
//   --revoice-words    re-synthesize one-word clips
//   --revoice-phrases  re-synthesize sentences
//   --revoice-jiim     re-synthesize every clip that contains ج (Palestinian j, not a hard g)
//   --limit N          synthesize at most N clips this run (e.g. to try a few first)
// The key is read from the environment only and is never printed or written.
import { mkdir, readFile, rm, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { manifestPath, mp3Dir, presentKeys, writeTtsAssets } from './paths.mjs';

const args = process.argv.slice(2);
const prune = args.includes('--prune');
const revoiceWords = args.includes('--revoice-words');
const revoicePhrases = args.includes('--revoice-phrases');
const revoiceJiim = args.includes('--revoice-jiim');
const li = args.indexOf('--limit');
const limit = li >= 0 ? Number(args[li + 1]) : Infinity;

const key = process.env.AZURE_SPEECH_KEY;
const region = process.env.AZURE_SPEECH_REGION;
if (!key || !region) {
  console.error('Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (open a new terminal after setx).');
  process.exit(1);
}

const MIN_INTERVAL_MS = 4200; // F0 tier: stay at or under ~15 requests per minute
const MAX_RETRIES = 6;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * ar-JO reads ج as a hard g, and its IPA set has no j, so a phoneme tag still comes out as g.
 * A word that contains ج is spoken by the Lebanese voice (ج = j). Every other word stays Jordanian,
 * so glottal ق and the rest of the dialect spelling are unchanged. Checked by ear via speech-to-text:
 * إِلْجُمْعَه → "El Juma", رَح أَجِي → "Rach Eji", وَأْت beside a j-word still heard as وقت.
 */
const JIIM_VOICE = {
  'ar-JO-TaimNeural': 'ar-LB-RamiNeural',
  'ar-JO-SanaNeural': 'ar-LB-LaylaNeural',
};

function spoken(voice, text) {
  const jiimVoice = JIIM_VOICE[voice] ?? voice;
  return text
    .split(/(\s+)/)
    .map((tok) => {
      if (!tok || /^\s+$/.test(tok)) return tok;
      const v = tok.includes('ج') ? jiimVoice : voice;
      return `<voice name="${v}"><prosody rate="-10%">${esc(tok)}</prosody></voice>`;
    })
    .join('');
}

const ssml = (voice, text) =>
  `<speak version="1.0" xml:lang="ar-JO" xmlns="http://www.w3.org/2001/10/synthesis">${spoken(voice, text)}</speak>`;

async function synth(row) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
          'User-Agent': 'arabic-duolingo-tts-generate',
        },
        body: ssml(row.voice, row.ttsText),
      });
    } catch (e) {
      if (attempt >= MAX_RETRIES) throw e;
      await sleep(2000 * 2 ** attempt);
      continue;
    }
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= MAX_RETRIES) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const ra = Number(res.headers.get('retry-after'));
    const wait = ra > 0 ? ra * 1000 : Math.min(60000, 4000 * 2 ** attempt);
    console.log(`  HTTP ${res.status}, retrying in ${Math.round(wait / 1000)}s`);
    await sleep(wait);
  }
}

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
await mkdir(mp3Dir, { recursive: true });
const have = new Set(await presentKeys());
const wordRow = (r) => !/\s/.test(String(r.ttsText).trim());
const phraseRow = (r) => /\s/.test(String(r.ttsText).trim());
const jiimRow = (r) => String(r.ttsText).includes('ج');
const missing = manifest
  .filter((r) => !have.has(r.key) || (revoiceWords && wordRow(r)) || (revoicePhrases && phraseRow(r)) || (revoiceJiim && jiimRow(r)))
  .slice(0, limit);
console.log(`${manifest.length} in manifest, ${have.size} mp3s present, ${missing.length} to synthesize`);

let made = 0;
const failed = [];
let last = 0;
for (const [i, row] of missing.entries()) {
  const wait = last + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  try {
    await writeFile(join(mp3Dir, `${row.key}.mp3`), await synth(row));
    made++;
    console.log(`[${i + 1}/${missing.length}] ok ${row.key} ${row.voice}`);
  } catch (e) {
    failed.push(row.key);
    console.error(`[${i + 1}/${missing.length}] FAILED ${row.key}: ${e.message}`);
  }
}

let pruned = 0;
if (prune) {
  const keep = new Set(manifest.map((r) => r.key));
  for (const n of await readdir(mp3Dir)) {
    if (/^[0-9a-f]{16}\.mp3$/.test(n) && !keep.has(n.slice(0, -4))) {
      await rm(join(mp3Dir, n));
      pruned++;
    }
  }
}

const bundled = await writeTtsAssets();
console.log(`\nDone: ${made} synthesized, ${failed.length} failed, ${pruned} pruned, ${bundled} mp3s in ttsAssets.ts.`);
if (failed.length) console.log('Failed keys (re-run to retry):', failed.join(' '));
console.log('Next: commit apps/mobile/assets/audio/tts and apps/mobile/src/features/audio/ttsAssets.ts');
process.exit(failed.length ? 1 : 0);
