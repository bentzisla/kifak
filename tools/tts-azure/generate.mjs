#!/usr/bin/env node
// Reports the clips of manifest.json that wait for ElevenLabs and, with --prune, deletes orphan mp3s. Since ADR 0015 §5b
// (Ben, 2026-10-23: "There's no Azure anymore") it makes NO Azure clip unless --allow-azure is passed: a new or changed
// line gets an ElevenLabs take (tools/tts-eleven/README.md), and a key outside tools/tts-azure/azure-legacy.json fails
// the gate test (tools/tts-eleven/azure-legacy.test.mjs) even if Azure made it. Dependency-free, Node >= 18.
// Usage: node tools/tts-azure/generate.mjs [--prune] [--verbose]
//        AZURE_SPEECH_KEY=... AZURE_SPEECH_REGION=eastus node tools/tts-azure/generate.mjs --allow-azure [--limit N] [--revoice-*]
//   --allow-azure      really synthesize with Azure (an emergency restore of a legacy file); without it nothing is made
//   --prune            also delete mp3s whose key is no longer in the manifest (never a key in an applied list)
//   --revoice-words    re-synthesize one-word clips
//   --revoice-phrases  re-synthesize sentences
//   --revoice-jiim     re-synthesize every clip that contains ج (Palestinian j, not a hard g)
//   --revoice-pauses   re-synthesize every clip of two or more sentences (the pause between them)
//   --limit N          synthesize at most N clips this run (e.g. to try a few first)
//   --verbose          list the keys behind the ElevenLabs counts
// ElevenLabs (ADR 0015, eleven-only.mjs): a key in tools/tts-eleven/applied/*.json is never re-synthesized by a
// --revoice-* flag nor pruned, and a row of unit u25 or later is never made with Azure at all (it waits for an
// ElevenLabs take). The run reports those waiting rows and the keys of ElevenLabs units that are in no applied list.
// Needs generated/content/course.json (for the unit of a lexicon item).
// The key is read from the environment only, is never printed or written, and is needed only when a clip is made.
import { mkdir, readFile, rm, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { coursePath, manifestPath, mp3Dir, presentKeys, writeTtsAssets } from './paths.mjs';
import { loadApplied, planGenerate, pruneList } from './eleven-only.mjs';
import { loadLegacy, removeFromLegacy } from './legacy.mjs';

const args = process.argv.slice(2);
const prune = args.includes('--prune');
const revoiceWords = args.includes('--revoice-words');
const revoicePhrases = args.includes('--revoice-phrases');
const revoiceJiim = args.includes('--revoice-jiim');
const revoicePauses = args.includes('--revoice-pauses');
const verbose = args.includes('--verbose');
const allowAzure = args.includes('--allow-azure');
const li = args.indexOf('--limit');
const limit = li >= 0 ? Number(args[li + 1]) : Infinity;
if (li >= 0 && !(Number.isInteger(limit) && limit > 0)) {
  console.error(`--limit needs a positive whole number (got ${JSON.stringify(args[li + 1] ?? null)}).`);
  process.exit(1);
}

const key = process.env.AZURE_SPEECH_KEY;
const region = process.env.AZURE_SPEECH_REGION;

const MIN_INTERVAL_MS = 4200; // F0 tier: stay at or under ~15 requests per minute
const MAX_RETRIES = 6;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * ar-JO reads ج as a hard g, and its IPA set has no j, so a phoneme tag still comes out as g.
 * A clip that contains ج is spoken whole by the Lebanese voice (ج = j). One clip is always ONE voice element:
 * a voice element per word made Azure read a sentence as a word list (a 1.1 s pause after every word, about
 * 2.7x slower), and switching voice inside a sentence leaves the same pause at every switch.
 * Measured on the decoded audio and by speech-to-text: إِلْيُوم إِلْجُمْعَه. فِي غَدَا إِسَّاعَه وَحْدِه. is
 * heard the same from both layouts, in 4.3 s of speech instead of 8.8 s.
 */
const JIIM_VOICE = {
  'ar-JO-TaimNeural': 'ar-LB-RamiNeural',
};

/** Azure's default pause between two sentences of one clip is about 1.1 s; a line of dialogue needs less. */
const SENTENCE_PAUSE = '<mstts:silence type="Sentenceboundary-exact" value="400ms"/>';

const actualVoice = (voice, text) => (text.includes('ج') ? (JIIM_VOICE[voice] ?? voice) : voice);

function spoken(voice, text) {
  const v = actualVoice(voice, text);
  return `<voice name="${v}">${SENTENCE_PAUSE}<prosody rate="-10%">${esc(text)}</prosody></voice>`;
}

const ssml = (voice, text) =>
  `<speak version="1.0" xml:lang="${actualVoice(voice, text).slice(0, 5)}" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts">${spoken(voice, text)}</speak>`;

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
          'User-Agent': 'kifak-tts-generate',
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
let course;
try {
  course = JSON.parse(await readFile(coursePath, 'utf8'));
} catch {
  console.error('generated/content/course.json not found: run `pnpm build-content` first.');
  process.exit(1);
}
const applied = loadApplied();
await mkdir(mp3Dir, { recursive: true });
const have = new Set(await presentKeys());
const wordRow = (r) => !/\s/.test(String(r.ttsText).trim());
const phraseRow = (r) => /\s/.test(String(r.ttsText).trim());
const jiimRow = (r) => String(r.ttsText).includes('ج');
const pausesRow = (r) => /[.!؟][،\s]+\S/.test(String(r.ttsText));
const plan = planGenerate({
  manifest,
  have,
  applied,
  lexicon: course.lexicon,
  revoice: (r) => (revoiceWords && wordRow(r)) || (revoicePhrases && phraseRow(r)) || (revoiceJiim && jiimRow(r)) || (revoicePauses && pausesRow(r)),
  limit,
});
const legacy = loadLegacy();
const missing = allowAzure ? plan.synthesize : [];
const keysOf = (rows) => rows.map((r) => r.key).join(' ');
const more = verbose ? '' : ' (--verbose lists them)';
console.log(`${manifest.length} in manifest, ${have.size} mp3s present, ${missing.length} to synthesize with Azure`);
if (!allowAzure && plan.synthesize.length) {
  console.log(`${plan.synthesize.length} rows before u25 wait for ElevenLabs too: no Azure clip is made (ADR 0015 §5b; --allow-azure only restores legacy files)${verbose ? `: ${keysOf(plan.synthesize)}` : more}`);
}
const outsideLegacy = missing.filter((r) => !legacy.has(r.key));
if (outsideLegacy.length) {
  console.log(`WARNING: ${outsideLegacy.length} of them are not in azure-legacy.json, so the gate test fails until each gets an ElevenLabs take: ${keysOf(outsideLegacy)}`);
}
if (plan.waiting.length) {
  console.log(`${plan.waiting.length} rows of u25 or later wait for ElevenLabs, never made with Azure${verbose ? `: ${keysOf(plan.waiting)}` : more}`);
}
if (plan.revoiceSkipped.length) console.log(`${plan.revoiceSkipped.length} ElevenLabs clips skipped by --revoice-*`);
if (plan.appliedMissing.length) {
  console.log(`${plan.appliedMissing.length} keys of an applied list have no mp3 (restore them from git; Azure does not fill them): ${keysOf(plan.appliedMissing)}`);
}
if (plan.unapplied.size) {
  const units = [...plan.unapplied].map(([u, keys]) => (verbose ? `\n  ${u}: ${keys.join(' ')}` : ` ${u} ${keys.length}`));
  console.log(`Keys of ElevenLabs units in no applied list (back on the listening list):${units.join(verbose ? '' : ',')}${more}`);
}
if (missing.length && (!key || !region)) {
  console.error('Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (open a new terminal after setx).');
  process.exit(1);
}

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
  const gone = pruneList({ names: await readdir(mp3Dir), manifest, applied });
  for (const n of gone) {
    await rm(join(mp3Dir, n));
    pruned++;
  }
  removeFromLegacy(gone.map((n) => n.slice(0, -4)));
}

const bundled = await writeTtsAssets();
console.log(`\nDone: ${made} synthesized, ${failed.length} failed, ${pruned} pruned, ${bundled} mp3s on disk.`);
if (failed.length) console.log('Failed keys (re-run to retry):', failed.join(' '));
console.log('Next: pnpm build-content (regenerates the clip map), then commit apps/mobile/assets/audio/tts');
process.exit(failed.length ? 1 : 0);
