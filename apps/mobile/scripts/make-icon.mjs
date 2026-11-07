// The app icon, Android adaptive layers, splash marks, favicon and web icons (docs/03 §13): "the first word".
// كيفك؟ (how are you?, the app's name and the first thing a learner says) as the app shows a new word: Arabic in ink,
// the yellow highlighter (`mark`) behind it, its Hebrew transliteration כִּיפַכּ under it, on white paper.
// Ben's pick on 2026-11-07, for the 2026-11 redesign ("paper and ink").
// The letter outlines come from scripts/icon-glyphs.json, so no font is needed to build.
// Usage (from apps/mobile): node scripts/make-icon.mjs [outDir]   (default: assets/images). Needs `sharp` (installed with Expo).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] ?? path.join(appDir, 'assets/images'));
const require = createRequire(path.join(appDir, 'package.json'));
const sharp = require('sharp');
const glyphs = JSON.parse(fs.readFileSync(path.join(appDir, 'scripts/icon-glyphs.json'), 'utf8'));
fs.mkdirSync(out, { recursive: true });

// The light tokens (src/ui/tokens.ts): paper, ink, textSecondary, mark.
const LIGHT = { word: '#12141A', wordOnMark: '#12141A', translit: '#555B6B', mark: '#FFE15A' };
// The dark tokens, for the splash on app.json's dark background #0D0F14: text, onMark, textSecondary, mark.
const DARK = { word: '#F1F2F5', wordOnMark: '#0D0F14', translit: '#A9AFBC', mark: '#C9A92A' };
const PAPER = '#FFFFFF';

const S = 1024;
const C = S / 2;

/** A glyph run from icon-glyphs.json, `w` wide and centred at (cx, cy). */
function run({ d, box: [x0, y0, x1, y1] }, cx, cy, w, fill) {
  const s = w / (x1 - x0);
  return `<path d="${d}" fill="${fill}" transform="translate(${cx - ((x0 + x1) / 2) * s} ${cy - ((y0 + y1) / 2) * s}) scale(${s})"/>`;
}

/** The highlighter stroke: a band with soft, uneven ends, tilted a little. */
function highlighter(x, y, w, h, fill = '#000') {
  return `<path d="M ${x + 18} ${y + 10} Q ${x + w / 2} ${y - 6} ${x + w - 6} ${y + 4} L ${x + w + 8} ${y + h - 8} Q ${x + w / 2} ${y + h + 8} ${x - 6} ${y + h - 2} Z" fill="${fill}" transform="rotate(-3 ${x + w / 2} ${y + h / 2})"/>`;
}

/**
 * The mark on a 1024 canvas. Where the word crosses the highlighter it takes `wordOnMark` (the same as `word` in light,
 * the dark ink on the dark-mode highlighter). `mono` draws the word and transliteration alone in one colour.
 */
function mark(colors, { scale = 1, mono, id = 'm' } = {}) {
  const word = (fill) => run(glyphs.word, C, 420, 700, fill);
  const band = highlighter(155, 282, 730, 300);
  const body = mono
    ? word(mono) + run(glyphs.translit, C, 730, 330, mono)
    : band.replace('fill="#000"', `fill="${colors.mark}"`) +
      word(colors.word) +
      `<defs><clipPath id="${id}">${band}</clipPath></defs><g clip-path="url(#${id})">${word(colors.wordOnMark)}</g>` +
      run(glyphs.translit, C, 730, 330, colors.translit);
  // The drawing spans y ~300..790; shift it so its middle sits on the canvas centre.
  return `<g transform="translate(${C} ${C}) scale(${scale}) translate(${-C} ${-C - 33})">${body}</g>`;
}

const square = (fill) => `<rect width="${S}" height="${S}" fill="${fill}"/>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${body}</svg>`;

const svgs = {
  // Full icon (iOS, web, store): the first word on white paper.
  'icon.svg': svg(square(PAPER) + mark(LIGHT)),
  // Android adaptive: the mark on transparent inside the 66% safe circle; background white; monochrome the letters.
  'android-icon-foreground.svg': svg(mark(LIGHT, { scale: 0.74 })),
  'android-icon-background.svg': svg(square(PAPER)),
  'android-icon-monochrome.svg': svg(mark(LIGHT, { scale: 0.74, mono: '#000000' })),
  // Splash marks on transparent: on the white page (light) and on the night background (dark).
  'splash-icon.svg': svg(mark(LIGHT)),
  'splash-icon-dark.svg': svg(mark(DARK, { id: 'd' })),
};

for (const [name, body] of Object.entries(svgs)) {
  if (process.argv[2]) fs.writeFileSync(path.join(out, name), body);
  await sharp(Buffer.from(body)).png().toFile(path.join(out, name.replace('.svg', '.png')));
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
  // Maskable: the mark inside the safe circle.
  await sharp(Buffer.from(svg(square(PAPER) + mark(LIGHT, { scale: 0.74 })))).resize(512, 512).png().toFile(path.join(web, 'icon-maskable-512.png'));
}
// A preview sheet (only with an outDir): the icon, the Android circle, the light and dark splash, two small sizes.
const img = (name, x, y, w) => `<image href="data:image/svg+xml;base64,${Buffer.from(svgs[name]).toString('base64')}" x="${x}" y="${y}" width="${w}" height="${w}"/>`;
const preview = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="420" viewBox="0 0 1400 420"><rect width="1400" height="420" fill="#E6E8ED"/>
<clipPath id="sq"><rect x="40" y="40" width="340" height="340" rx="76"/></clipPath><g clip-path="url(#sq)">${img('icon.svg', 40, 40, 340)}</g>
<clipPath id="r"><circle cx="590" cy="210" r="170"/></clipPath><g clip-path="url(#r)">${img('android-icon-background.svg', 420, 40, 340)}${img('android-icon-foreground.svg', 420, 40, 340)}</g>
<rect x="800" y="40" width="190" height="340" rx="24" fill="${PAPER}"/>${img('splash-icon.svg', 835, 150, 120)}
<rect x="1010" y="40" width="190" height="340" rx="24" fill="#0D0F14"/>${img('splash-icon-dark.svg', 1045, 150, 120)}
<clipPath id="s1"><rect x="1240" y="60" width="64" height="64" rx="14"/></clipPath><g clip-path="url(#s1)">${img('icon.svg', 1240, 60, 64)}</g>
<clipPath id="s2"><rect x="1240" y="150" width="40" height="40" rx="9"/></clipPath><g clip-path="url(#s2)">${img('icon.svg', 1240, 150, 40)}</g>
</svg>`;
if (process.argv[2]) await sharp(Buffer.from(preview)).png().toFile(path.join(out, 'preview.png'));
console.log('icons in', out);
