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
/** Images whose enclosed background gaps are removed too (Umm Samir's hand and ladle); see pass 2 in `cut`. */
const GAPS = new Set(['umm_samir_idle']);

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
  // 2. Enclosed gaps: unreached areas of pure background colour, 60 px or more, that are background seen through the figure
  //    (between Judy's braids, Umm Samir's hand and ladle). The test is what lies 3-5 px outside a gap: at least 10% HAIR
  //    (dark, colourless) means a gap in the hair. Eye whites (0.02-0.06) and teeth (0) are bordered by skin, iris and lips, and
  //    a teeth-shaped gap (wider than 1.8x its height) always stays, even under a dark beard. The images in GAPS lose every
  //    enclosed gap but teeth (Umm Samir's ladle is bordered by her hand). Measured on Judy's and Umm Samir's images.
  const lab = new Uint8Array(N);
  const gapSeeds = [];
  const hairLike = (k) => {
    const i = k * 3; const r = data[i], g = data[i + 1], b = data[i + 2];
    return r + g + b < 270 && Math.abs(r - g) < 30 && Math.abs(g - b) < 30;
  };
  const seen = new Uint8Array(N);
  for (let k0 = 0; k0 < N; k0++) {
    if (bg[k0] || lab[k0] || d[k0] >= 5) continue;
    const comp = [k0]; lab[k0] = 1;
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let i = 0; i < comp.length; i++) {
      const k = comp[i]; const x = k % W; const y = (k - x) / W;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (n >= 0 && n < N && !bg[n] && !lab[n] && d[n] < 5) { lab[n] = 1; comp.push(n); }
    }
    if (comp.length < 60 || x1 - x0 + 1 > 1.8 * (y1 - y0 + 1)) continue;
    let remove = GAPS.has(name);
    if (!remove) {
      // The ring 3-5 px outside the gap: grow it five steps and count the last three.
      const touched = [...comp];
      for (const k of comp) seen[k] = 1;
      let front = comp, ring = 0, hair = 0;
      for (let s = 1; s <= 5; s++) {
        const next = [];
        for (const k of front) {
          const x = k % W;
          for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) {
            if (n < 0 || n >= N || seen[n]) continue;
            seen[n] = 1; touched.push(n); next.push(n);
            if (s >= 3 && !bg[n]) { ring++; if (hairLike(n)) hair++; }
          }
        }
        front = next;
      }
      for (const k of touched) seen[k] = 0;
      remove = hair >= ring * 0.1;
    }
    if (remove) gapSeeds.push(...comp);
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
  // Keep the figure: its largest opaque island, plus islands of at least 1% of it whose centre lies inside its outline box
  // (earrings, a ladle). Specks go, and so do a sheet's printed mood names above the head and a neighbour's arm cut off at
  // the edge of the crop.
  const comp = new Int32Array(N).fill(-1);
  const sizes = [];
  const boxes = [];
  for (let k0 = 0; k0 < N; k0++) {
    if (comp[k0] >= 0 || rgba[k0 * 4 + 3] <= 24) continue;
    const id = sizes.length; const q = [k0]; comp[k0] = id;
    const b = { x0: W, y0: H, x1: 0, y1: 0 };
    for (let i = 0; i < q.length; i++) {
      const k = q[i]; const x = k % W; const y = (k - x) / W;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (n >= 0 && n < N && comp[n] < 0 && rgba[n * 4 + 3] > 24) { comp[n] = id; q.push(n); }
    }
    sizes.push(q.length);
    boxes.push(b);
  }
  const main = sizes.indexOf(Math.max(...sizes));
  const mb = boxes[main];
  const keep = sizes.map((sz, id) => {
    if (id === main) return true;
    const b = boxes[id]; const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    // A piece touching the crop's side is a neighbour's (in a sheet), never the figure's own detail.
    const atSide = b.x0 <= 1 || b.x1 >= W - 2;
    return !atSide && sz >= sizes[main] * 0.01 && cx >= mb.x0 && cx <= mb.x1 && cy >= mb.y0 && cy <= mb.y1;
  });
  let minX = W, minY = H, maxX = 0, maxY = 0;
  for (let k = 0; k < N; k++) {
    if (comp[k] >= 0 && !keep[comp[k]]) rgba[k * 4 + 3] = 0;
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

/** For each fraction in `near`, the x (within ±8% of the width) whose pixel column has the fewest figure pixels. */
async function gapsNear(src, W, H, near) {
  const { data } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bgc = [data[0], data[1], data[2]];
  const count = new Array(W).fill(0);
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    if (Math.hypot(data[i] - bgc[0], data[i + 1] - bgc[1], data[i + 2] - bgc[2]) > 30) count[x]++;
  }
  return near.map((f) => {
    let best = Math.round(W * f);
    for (let x = Math.round(W * (f - 0.08)); x <= Math.round(W * (f + 0.08)); x++) if (count[x] < count[best]) best = x;
    return best;
  });
}

/** True when a narrow vertical band at `at` (a fraction of the width) is mostly plain background. */
async function emptyVerticalBand(src, W, H, at) {
  const band = await sharp(src).removeAlpha().extract({ left: Math.round(W * (at - 0.01)), top: 0, width: Math.round(W * 0.02), height: H }).raw().toBuffer();
  const corner = await sharp(src).removeAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
  let figure = 0;
  for (let i = 0; i < band.length; i += 3) if (Math.hypot(band[i] - corner[0], band[i + 1] - corner[1], band[i + 2] - corner[2]) > 30) figure++;
  // Measured on the sheets so far: about 0.8 of the line is figure on a 2x2 grid, under 0.3 on a row of four.
  return figure / (band.length / 3) < 0.5;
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
    // A sheet is a 2x2 grid or one row of four (in the reading order of SHEET_STATES either way). A row of four has an empty
    // gap a quarter of the way across, between its first two pictures; a grid has its first column's figures there. (The
    // middle row line is no test: a grid's top figures are cut off right at it.)
    const row = await emptyVerticalBand(src, m.width, m.height, 0.25);
    const cols = row ? 4 : 2, rows = row ? 1 : 2;
    const ch = Math.floor(m.height / rows);
    // Column edges: a grid splits in the middle; a row of four splits where the figures are farthest apart (the emptiest
    // column near each quarter), so a raised arm is not cut off.
    const xs = row ? [0, ...(await gapsNear(src, m.width, m.height, [0.25, 0.5, 0.75])), m.width] : [0, Math.floor(m.width / 2), m.width];
    for (const [i, st] of SHEET_STATES.entries()) {
      const c = i % cols, r = Math.floor(i / cols);
      const cw = xs[c + 1] - xs[c];
      // Inset 3% (of a grid cell) from every side: sheets may have thin divider lines between their pictures. Printed mood
      // names and a neighbour's arm are separate shapes, which the figure filter drops.
      const ix = row ? 0 : Math.round(cw * 0.03), iy = Math.round(ch * 0.03);
      const left = xs[c] + ix, top = r * ch + iy;
      const q = await sharp(src).extract({ left, top, width: cw - 2 * ix, height: Math.min(ch - 2 * iy, m.height - top) }).toBuffer();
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
