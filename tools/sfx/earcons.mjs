#!/usr/bin/env node
/**
 * Writes the two listening earcons (docs/03-design-system.md §8, sfx.micOn / sfx.micOff) to apps/mobile/assets/sfx.
 *
 * Ben, 2026-10-24: the first version (two bell notes up to A5) was "unpleasant; take inspiration from Duolingo". Now each is
 * one soft, rounded "blip": a pure sine (no harmonics), a pitch glide inside the D major pentatonic (A4 -> D5 when listening
 * starts, D5 -> A4 when it stops), a slow 15 ms attack, a half-cosine fade to silence, 110 ms, at a low level.
 * 22.05 kHz mono 16-bit WAV, about 5 KB each. Run: node tools/sfx/earcons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 22050;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'mobile', 'assets', 'sfx');
const PEAK = 0.22; // quiet: well under the learning clips
const LENGTH_MS = 110;
const ATTACK_MS = 15;

/** One blip gliding from `from` to `to` Hz (eased), pure sine, rounded envelope. */
function blip(from, to) {
  const n = Math.round((LENGTH_MS / 1000) * RATE);
  const attack = Math.round((ATTACK_MS / 1000) * RATE);
  const out = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const ease = 1 - (1 - Math.min(1, x * 1.6)) ** 2; // the glide settles in the first ~60%
    const freq = from + (to - from) * ease;
    phase += (2 * Math.PI * freq) / RATE;
    const env =
      i < attack ? 0.5 - 0.5 * Math.cos((Math.PI * i) / attack) : Math.cos(((i - attack) / (n - attack)) * (Math.PI / 2)) ** 2;
    out[i] = Math.sin(phase) * env;
  }
  return out;
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  const max = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  samples.forEach((v, i) => data.writeInt16LE(Math.round((v / max) * PEAK * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const A4 = 440;
const D5 = 587.33;
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'mic-on.wav'), wav(Array.from(blip(A4, D5))));
writeFileSync(join(OUT, 'mic-off.wav'), wav(Array.from(blip(D5, A4))));
console.log(`wrote mic-on.wav and mic-off.wav to ${OUT}`);
