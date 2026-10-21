// Character art for the app (UI redesign R9, docs/plans/2026-10-ui-redesign.md §5): cuts each AI-generated JPG out of its
// plain background and writes apps/mobile/assets/characters/<id>_<state>.webp (the figure) and <id>_<state>_head.webp
// (a head crop for small portraits), then apps/mobile/src/features/characters/art.generated.ts.
//
// Usage: node tools/char-art/index.mjs <dir of JPGs>
// File names: "<Name> <state>.jpg" (state: main = idle, happy, empathetic, talking, celebrate) or "<Name> moods.jpg", a 2x2
// sheet read as happy, empathetic, talking, celebrate. The sources stay outside the repo (Ben keeps them in C:devCharacters).
//
// The background: a white or cream page, sometimes a lighter arch (Gemini copies it from a reference). A strict fill from
// the image edges (on white, only near-exact white, so a white coat stops it), plus enclosed gaps of pure background (between
// a hand and a ladle), plus on white a looser band within 5 px of what was found (the JPEG halo). Half-transparent edge
// pixels are unmixed from the background, the alpha is eroded by 1 px, and specks under 1% of the figure are dropped.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const appDir = path.join(root, 'apps/mobile');
const srcDir = process.argv[2];
if (!srcDir) { console.error('usage: node tools/char-art/index.mjs <dir of JPGs>'); process.exit(2); }
const out = path.join(appDir, 'assets/characters');
const require = createRequire(path.join(appDir, 'package.json'));
const sharp = require('sharp');
fs.mkdirSync(out, { recursive: true });

/** Ben's file names to character ids (content/characters.yaml). */
const ID = { 'Abu Samir': 'abu_samir', 'Umm Samir': 'umm_samir', 'Dr Nadia': 'dr_nadia', Gilad: 'gilad', Judy: 'judy', Karim: 'karim', Samira: 'samira', Shir: 'shir', 'The bus driver': 'sawwaq' };
const STATE = { main: 'idle', idle: 'idle', happy: 'happy', empathetic: 'empathetic', talking: 'talking', celebrate: 'celebrate' };
const SHEET_STATES = ['happy', 'empathetic', 'talking', 'celebrate'];

/** Head crop: a box around the head, found from the alpha of the figure's top rows (above any raised arms' width). */
async function headCrop(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  let top = 0;
  outer: for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 128) { top = y; break outer; }
  // The head's centre: the alpha centroid of a band below the top (raised fists can be the very top, so skip 6%).
  const from = top + Math.round(H * 0.06), band = Math.round(H * 0.16);
  let sx = 0, n = 0;
  for (let y = from; y < Math.min(H, from + band); y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 128) { sx += x; n++; }
  const cx = n ? sx / n : W / 2;
  const side = Math.round(Math.min(W, H * 0.5));
  const left = Math.max(0, Math.min(W - side, Math.round(cx - side / 2)));
  const y0 = Math.max(0, top - Math.round(side * 0.04));
  return sharp(png).extract({ left, top: y0, width: side, height: Math.min(H - y0, Math.round(side * 1.1)) }).png().toBuffer();
}

const dist = (c, b) => Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);

async function cut(buf, name, opts = {}) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const px = (x, y) => { const i = (y * W + x) * 3; return [data[i], data[i + 1], data[i + 2]]; };
  const avg = (pts) => pts.map((p) => px(...p)).reduce((a, c) => a.map((v, k) => v + c[k] / pts.length), [0, 0, 0]);
  const page = avg([[4, 4], [W - 5, 4], [4, H - 5], [W - 5, H - 5], [Math.round(W / 2), 4]]);
  // A lighter arch behind the figure (Gemini copies it from the reference): sampled just inside its top.
  const archTry = avg([[Math.round(W / 2), Math.round(H * 0.1)]]);
  const arch = dist(archTry, page) > 2 && dist(archTry, page) < 30 ? archTry : page;
  const white = page.every((v) => v > 246);
  const bgDist = (c) => Math.min(dist(c, page), dist(c, arch));
  const N = W * H;
  const d = new Float32Array(N);
  for (let k = 0; k < N; k++) { const i = k * 3; d[k] = bgDist([data[i], data[i + 1], data[i + 2]]); }
  // Alpha ramp: d <= T_IN is background, d >= T_OUT is figure.
  const T_IN = opts.tin ?? (white ? 6 : 22);
  const T_OUT = opts.tout ?? (white ? 30 : 44);
  // 1. A strict fill from the image edges (white page: only near-exact background), so a white coat stops it.
  const S_OUT = white ? 10 : T_OUT;
  const bg = new Uint8Array(N);
  const fill = (seeds, limit) => {
    const stack = [];
    for (const k of seeds) if (!bg[k] && d[k] < limit) { bg[k] = 1; stack.push(k); }
    while (stack.length) {
      const k = stack.pop(); const x = k % W;
      for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (n >= 0 && n < N && !bg[n] && d[n] < limit) { bg[n] = 1; stack.push(n); }
    }
  };
  const edges = [];
  for (let x = 0; x < W; x++) edges.push(x);
  for (let y = 0; y < H - 1; y++) edges.push(y * W, y * W + W - 1);
  fill(edges, S_OUT);
  // 2. Enclosed gaps (between a hand and a ladle): unreached areas of pure background colour, 300 px or more.
  const lab = new Uint8Array(N);
  const gapSeeds = [];
  for (let k0 = 0; k0 < N; k0++) {
    if (bg[k0] || lab[k0] || d[k0] >= 5) continue;
    const comp = [k0]; lab[k0] = 1;
    for (let i = 0; i < comp.length; i++) {
      const k = comp[i]; const x = k % W;
      for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (n >= 0 && n < N && !bg[n] && !lab[n] && d[n] < 5) { lab[n] = 1; comp.push(n); }
    }
    if (comp.length >= 300) gapSeeds.push(...comp);
  }
  fill(gapSeeds, S_OUT);
  // 3. White page: the JPEG halo around hair and arms is looser than the strict fill, so take pixels up to T_OUT, but
  //    only within BAND px of the background already found (never deep inside a white coat).
  if (white) {
    const BAND = 5;
    let front = [];
    for (let k = 0; k < N; k++) if (bg[k]) front.push(k);
    const inBand = new Uint8Array(N);
    for (let step = 0; step < BAND; step++) {
      const next = [];
      for (const k of front) {
        const x = k % W;
        for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (n >= 0 && n < N && !bg[n] && !inBand[n] && d[n] < T_OUT) { inBand[n] = 1; next.push(n); }
      }
      for (const n of next) bg[n] = 1;
      front = next;
    }
  }
  const rgba = Buffer.alloc(N * 4);
  for (let k = 0; k < N; k++) {
    const i = k * 3; const c = [data[i], data[i + 1], data[i + 2]];
    let a = 255, o = c;
    if (bg[k]) {
      a = d[k] <= T_IN ? 0 : Math.min(255, Math.round(((d[k] - T_IN) / (T_OUT - T_IN)) * 255));
      if (a > 0 && a < 255) {
        // Unmix: take the background back out of a half-transparent edge pixel (no light fringe on a dark arch).
        const al = a / 255; const bc = dist(c, page) <= dist(c, arch) ? page : arch;
        o = c.map((v, j) => Math.max(0, Math.min(255, Math.round((v - (1 - al) * bc[j]) / al))));
      }
    }
    rgba[k * 4] = o[0]; rgba[k * 4 + 1] = o[1]; rgba[k * 4 + 2] = o[2]; rgba[k * 4 + 3] = a;
  }
  // Erode the alpha by one pixel (JPEG fringe).
  const a0 = Buffer.alloc(N);
  for (let k = 0; k < N; k++) a0[k] = rgba[k * 4 + 3];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    let m = 255;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m = Math.min(m, a0[(y + dy) * W + x + dx]);
    rgba[(y * W + x) * 4 + 3] = m;
  }
  // Drop specks: opaque islands smaller than 1% of the largest one (the figure).
  const comp = new Int32Array(N).fill(-1);
  const sizes = [];
  for (let k0 = 0; k0 < N; k0++) {
    if (comp[k0] >= 0 || rgba[k0 * 4 + 3] <= 24) continue;
    const id = sizes.length; const q = [k0]; comp[k0] = id;
    for (let i = 0; i < q.length; i++) {
      const k = q[i]; const x = k % W;
      for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (n >= 0 && n < N && comp[n] < 0 && rgba[n * 4 + 3] > 24) { comp[n] = id; q.push(n); }
    }
    sizes.push(q.length);
  }
  const keepMin = Math.max(...sizes) * 0.01;
  let minX = W, minY = H, maxX = 0, maxY = 0;
  for (let k = 0; k < N; k++) {
    if (comp[k] >= 0 && sizes[comp[k]] < keepMin) rgba[k * 4 + 3] = 0;
    if (rgba[k * 4 + 3] > 40) { const x = k % W, y = (k - x) / W; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  }
  const pad = 8;
  const box = { left: Math.max(0, minX - pad), top: Math.max(0, minY - pad), width: Math.min(W, maxX + pad) - Math.max(0, minX - pad), height: H - Math.max(0, minY - pad) };
  const img = sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).extract(box);
  // Full figure: at most 900 px high (3x of the largest arch with room to spare).
  const png = await img.clone().resize({ height: Math.min(box.height, 900), withoutEnlargement: true }).png().toBuffer();
  await sharp(png).webp({ quality: 86, alphaQuality: 100 }).toFile(path.join(out, `${name}.webp`));
  // Head crop for the small portraits (dialogue and story, 28-44 dp): a box around the head, 360 px wide.
  await sharp(await headCrop(png)).resize({ width: 360, withoutEnlargement: true }).webp({ quality: 86, alphaQuality: 100 }).toFile(path.join(out, `${name}_head.webp`));
  return { name, white, kb: Math.round(fs.statSync(path.join(out, `${name}.webp`)).size / 1024) };
}

const results = [];
for (const f of fs.readdirSync(srcDir).filter((x) => /\.jpe?g$/i.test(x)).sort()) {
  const base = f.replace(/\.jpe?g$/i, '');
  const charName = Object.keys(ID).find((k) => base.startsWith(k + ' '));
  if (!charName) { console.warn('skipped (unknown character):', f); continue; }
  const suffix = base.slice(charName.length + 1).toLowerCase();
  const src = fs.readFileSync(path.join(srcDir, f));
  if (suffix === 'moods') {
    const m = await sharp(src).metadata();
    const hw = Math.floor(m.width / 2), hh = Math.floor(m.height / 2);
    for (const [i, st] of SHEET_STATES.entries()) {
      // Inset 3%: the sheet has thin divider lines between its pictures.
      const ix = Math.round(hw * 0.03), iy = Math.round(hh * 0.03);
      const q = await sharp(src).extract({ left: (i % 2) * hw + ix, top: Math.floor(i / 2) * hh + iy, width: hw - 2 * ix, height: hh - iy - (i < 2 ? iy : 0) }).toBuffer();
      results.push(await cut(q, `${ID[charName]}_${st}`));
    }
  } else if (STATE[suffix]) {
    results.push(await cut(src, `${ID[charName]}_${STATE[suffix]}`));
  } else console.warn('skipped (unknown state):', f);
}
console.log(results.map((r) => `${r.name} ${r.kb} KB`).join('\n'));

// The manifest: Metro needs a static require() for every image.
const files = fs.readdirSync(out).filter((x) => x.endsWith('.webp') && !x.endsWith('_head.webp')).sort();
const byId = {};
for (const f of files) {
  const [, id, state] = f.match(/^(.+)_(idle|happy|empathetic|talking|celebrate)\.webp$/) ?? [];
  if (id) (byId[id] ??= []).push(state);
}
const asset = (file) => `require('../../../assets/characters/${file}')`;
const lines = Object.entries(byId).map(
  ([id, states]) =>
    `  ${id}: {\n${states.map((s) => `    ${s}: { full: ${asset(`${id}_${s}.webp`)}, head: ${asset(`${id}_${s}_head.webp`)} },`).join('\n')}\n  },`,
);
fs.writeFileSync(
  path.join(appDir, 'src/features/characters/art.generated.ts'),
  `// Generated by tools/char-art/index.mjs from apps/mobile/assets/characters. Do not edit by hand.\nimport type { CharacterArtSet } from './types';\n\nexport const characterArt: Record<string, CharacterArtSet> = {\n${lines.join('\n')}\n};\n`,
);
console.log('manifest: ' + Object.keys(byId).length + ' characters');
