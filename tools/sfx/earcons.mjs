#!/usr/bin/env node
/**
 * Writes the two listening earcons (docs/03-design-system.md §8, sfx.micOn / sfx.micOff) to apps/mobile/assets/sfx:
 * a short rising ping when the app starts listening and a falling one when it stops. Two soft bell-like notes of the
 * D major pentatonic (D5, A5), 22.05 kHz mono 16-bit WAV, about 8 KB each. Run: node tools/sfx/earcons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 22050;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'mobile', 'assets', 'sfx');
const PEAK = 0.45; // below the learning clips (§8: effects at about 70% of the voice)

/** One note: a sine with a little second harmonic, 4 ms attack, exponential decay. */
function note(buf, freq, startMs, lenMs) {
  const start = Math.round((startMs / 1000) * RATE);
  const len = Math.round((lenMs / 1000) * RATE);
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const t = i / RATE;
    const attack = Math.min(1, t / 0.004);
    const decay = Math.exp(-t / (lenMs / 1000 / 4));
    const s = Math.sin(2 * Math.PI * freq * t) + 0.25 * Math.sin(4 * Math.PI * freq * t);
    buf[start + i] += (attack * decay * s) / 1.25;
  }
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

function earcon(first, second) {
  const buf = new Float64Array(Math.round(0.18 * RATE));
  note(buf, first, 0, 110);
  note(buf, second, 60, 120);
  return wav(Array.from(buf));
}

const D5 = 587.33;
const A5 = 880;
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'mic-on.wav'), earcon(D5, A5));
writeFileSync(join(OUT, 'mic-off.wav'), earcon(A5, D5));
console.log(`wrote mic-on.wav and mic-off.wav to ${OUT}`);
