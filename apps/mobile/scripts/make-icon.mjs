// The app icon, Android adaptive layers, splash marks and favicon (docs/03 §13): an ink square, a white 8-point tatreez
// star (two rounded squares), a plum speech bubble in the middle (redesign 2026-11).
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

// Redesign 2026-11 ("paper and ink", docs/plans/2026-11-redesign.md): flat ink, white paper, plum (the `plum` accent).
const INK = '#12141A';
const PAPER = '#FFFFFF';
const PLUM = '#8A2C5C';
// Dark mode (the splash mark on app.json's dark splash background #0D0F14): a light star, the dark plum fill.
const NIGHT_TEXT = '#F1F2F5';
const PLUM_NIGHT = '#A23A70';

/** The star (two rounded squares, one turned 45°) centred at (c, c) with half-diagonal r. */
function star(c, r, fill, extra = '') {
  const side = r * Math.SQRT2; // a square whose half-diagonal is r
  const rx = side * 0.1;
  const sq = (rot) =>
    `<rect x="${c - side / 2}" y="${c - side / 2}" width="${side}" height="${side}" rx="${rx}" fill="${fill}" ${extra} transform="rotate(${rot} ${c} ${c})"/>`;
  return sq(0) + sq(45);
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
const square = (fill) => `<rect width="${S}" height="${S}" fill="${fill}"/>`;
const mark = (scale, starFill = PAPER, bubbleFill = PLUM, dot = PAPER) =>
  star(C, 345 * scale, starFill) + bubble(C, 300 * scale, bubbleFill, dot);
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${body}</svg>`;

const svgs = {
  // Full icon (iOS, web, store): an ink square, the white star, the plum bubble.
  'icon.svg': svg(square(INK) + mark(1)),
  // Android adaptive: foreground mark on transparent within the 66% safe zone; background ink; monochrome the star.
  'android-icon-foreground.svg': svg(mark(0.8)),
  'android-icon-background.svg': svg(square(INK)),
  'android-icon-monochrome.svg': svg(star(C, 345 * 0.8, '#000000')),
  // Splash marks on transparent: an ink star on the white page (light), a light star on the night background (dark).
  'splash-icon.svg': svg(mark(1, INK, PLUM, PAPER)),
  'splash-icon-dark.svg': svg(mark(1, NIGHT_TEXT, PLUM_NIGHT, NIGHT_TEXT)),
};

for (const [name, svg] of Object.entries(svgs)) {
  if (process.argv[2]) fs.writeFileSync(path.join(out, name), svg);
  await sharp(Buffer.from(svg)).png().toFile(path.join(out, name.replace('.svg', '.png')));
}
// Favicon 48px from the full icon.
await sharp(Buffer.from(svgs['icon.svg'])).resize(48, 48).png().toFile(path.join(out, 'favicon.png'));
// The web app's icons (public/manifest.webmanifest, the apple-touch-icon), written beside the default output only.
if (!process.argv[2]) {
  const web = path.join(appDir, 'public/icons');
  fs.mkdirSync(web, { recursive: true });
  const full = Buffer.from(svgs['icon.svg']);
  await sharp(full).resize(192, 192).png().toFile(path.join(web, 'icon-192.png'));
  await sharp(full).resize(512, 512).png().toFile(path.join(web, 'icon-512.png'));
  await sharp(full).resize(180, 180).png().toFile(path.join(web, 'apple-touch-icon.png'));
  // Maskable: the mark inside the 80% safe circle.
  await sharp(Buffer.from(svg(square(INK) + mark(0.8)))).resize(512, 512).png().toFile(path.join(web, 'icon-maskable-512.png'));
}
// A preview sheet: the icon at three sizes plus a rounded-mask look.
const preview = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="420" viewBox="0 0 1200 420"><rect width="1200" height="420" fill="#FAF5EC"/>
<image href="data:image/svg+xml;base64,${Buffer.from(svgs['icon.svg']).toString('base64')}" x="40" y="40" width="340" height="340" clip-path="inset(0 round 76px)"/>
<clipPath id="r"><circle cx="620" cy="210" r="170"/></clipPath>
<g clip-path="url(#r)"><image href="data:image/svg+xml;base64,${Buffer.from(svgs['android-icon-background.svg']).toString('base64')}" x="450" y="40" width="340" height="340"/><image href="data:image/svg+xml;base64,${Buffer.from(svgs['android-icon-foreground.svg']).toString('base64')}" x="450" y="40" width="340" height="340"/></g>
<rect x="850" y="40" width="310" height="340" rx="24" fill="${PAPER}" stroke="#E6E8ED"/><image href="data:image/svg+xml;base64,${Buffer.from(svgs['splash-icon.svg']).toString('base64')}" x="935" y="140" width="140" height="140"/>
<image href="data:image/svg+xml;base64,${Buffer.from(svgs['icon.svg']).toString('base64')}" x="700" y="330" width="64" height="64"/>
<image href="data:image/svg+xml;base64,${Buffer.from(svgs['icon.svg']).toString('base64')}" x="780" y="350" width="40" height="40"/>
</svg>`;
if (process.argv[2]) await sharp(Buffer.from(preview)).png().toFile(path.join(out, 'preview.png'));
console.log('icons in', out);
