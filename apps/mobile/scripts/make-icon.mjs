// The app icon, Android adaptive layers, splash mark and favicon (docs/03 §13, UI redesign R11): a sea gradient, a cream
// 8-point tatreez star (two rounded squares) with a running-stitch line, an ember speech bubble in the middle.
// Usage (from apps/mobile): node scripts/make-icon.mjs [outDir]   (default: assets/images). Needs `sharp` (installed with Expo).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] ?? path.join(appDir, 'assets/images'));
const require = createRequire(path.join(appDir, 'package.json'));
const sharp = require('sharp');
fs.mkdirSync(out, { recursive: true });

const SEA_TOP = '#0B7A8A';
const SEA_BOTTOM = '#075866';
const CREAM = '#FFF9F0';
const EMBER = '#E8590C';

/** The star (two rounded squares, one turned 45°) centred at (c, c) with half-diagonal r. */
function star(c, r, fill, extra = '') {
  const side = r * Math.SQRT2; // a square whose half-diagonal is r
  const rx = side * 0.1;
  const sq = (rot) =>
    `<rect x="${c - side / 2}" y="${c - side / 2}" width="${side}" height="${side}" rx="${rx}" fill="${fill}" ${extra} transform="rotate(${rot} ${c} ${c})"/>`;
  return sq(0) + sq(45);
}

/** Stitched inner outline: the star outline at a smaller radius, dashed like running stitch. */
function stitches(c, r, color, width) {
  const side = r * Math.SQRT2;
  const pts = [];
  // Outline of the union of the two squares: 16 points (8 tips, 8 inner corners).
  const tip = r;
  const inner = (side / 2) / Math.cos(Math.PI / 8); // where the two squares' edges cross
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI / 8) * i - Math.PI / 2;
    const rad = i % 2 === 0 ? tip : inner;
    pts.push(`${(c + rad * Math.cos(a)).toFixed(1)},${(c + rad * Math.sin(a)).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-dasharray="${width * 1.8} ${width * 1.4}" stroke-linejoin="round" stroke-linecap="round"/>`;
}

/** Speech bubble centred at (c, c), with its tail at the bottom start (right, Hebrew/Arabic reading side). */
function bubble(c, w, color, dot) {
  const h = w * 0.74;
  const x = c - w / 2;
  const y = c - h / 2 - w * 0.04;
  const tail = `M ${c + w * 0.18} ${y + h - 2} L ${c + w * 0.36} ${y + h + w * 0.2} L ${c - w * 0.02} ${y + h - 2} Z`;
  const dr = w * 0.07;
  const dots = [-1, 0, 1].map((k) => `<circle cx="${c + k * w * 0.22}" cy="${y + h / 2}" r="${dr}" fill="${dot}"/>`).join('');
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * 0.42}" fill="${color}"/><path d="${tail}" fill="${color}"/>${dots}`;
}

const S = 1024;
const C = S / 2;
const grad = `<defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SEA_TOP}"/><stop offset="1" stop-color="${SEA_BOTTOM}"/></linearGradient></defs>`;
const mark = (scale) =>
  star(C, 345 * scale, CREAM) + stitches(C, 274 * scale, SEA_TOP, 9 * scale) + bubble(C, 262 * scale, EMBER, CREAM);

const svgs = {
  // Full icon (iOS, web, store): gradient square, mark inside the 72% circle.
  'icon.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${grad}<rect width="${S}" height="${S}" fill="url(#sea)"/>${mark(1)}</svg>`,
  // Android adaptive: foreground mark on transparent within the 66% safe zone; background the gradient; monochrome the star.
  'android-icon-foreground.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${mark(0.8)}</svg>`,
  'android-icon-background.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${grad}<rect width="${S}" height="${S}" fill="url(#sea)"/></svg>`,
  'android-icon-monochrome.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${star(C, 345 * 0.8, '#000000')}</svg>`,
  // Splash: the mark on transparent (the splash background is the sea colour).
  'splash-icon.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${mark(1)}</svg>`,
};

for (const [name, svg] of Object.entries(svgs)) {
  if (process.argv[2]) fs.writeFileSync(path.join(out, name), svg);
  await sharp(Buffer.from(svg)).png().toFile(path.join(out, name.replace('.svg', '.png')));
}
// Favicon 48px from the full icon.
await sharp(Buffer.from(svgs['icon.svg'])).resize(48, 48).png().toFile(path.join(out, 'favicon.png'));
// A preview sheet: the icon at three sizes plus a rounded-mask look.
const preview = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="420" viewBox="0 0 1200 420"><rect width="1200" height="420" fill="#FAF5EC"/>
<image href="data:image/svg+xml;base64,${Buffer.from(svgs['icon.svg']).toString('base64')}" x="40" y="40" width="340" height="340" clip-path="inset(0 round 76px)"/>
<clipPath id="r"><circle cx="620" cy="210" r="170"/></clipPath>
<g clip-path="url(#r)"><image href="data:image/svg+xml;base64,${Buffer.from(svgs['android-icon-background.svg']).toString('base64')}" x="450" y="40" width="340" height="340"/><image href="data:image/svg+xml;base64,${Buffer.from(svgs['android-icon-foreground.svg']).toString('base64')}" x="450" y="40" width="340" height="340"/></g>
<rect x="850" y="40" width="310" height="340" rx="24" fill="${SEA_TOP}"/><image href="data:image/svg+xml;base64,${Buffer.from(svgs['splash-icon.svg']).toString('base64')}" x="935" y="140" width="140" height="140"/>
<image href="data:image/svg+xml;base64,${Buffer.from(svgs['icon.svg']).toString('base64')}" x="700" y="330" width="64" height="64"/>
<image href="data:image/svg+xml;base64,${Buffer.from(svgs['icon.svg']).toString('base64')}" x="780" y="350" width="40" height="40"/>
</svg>`;
if (process.argv[2]) await sharp(Buffer.from(preview)).png().toFile(path.join(out, 'preview.png'));
console.log('icons in', out);
