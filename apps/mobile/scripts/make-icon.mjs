// The app icon, Android adaptive layers, splash marks, favicon and web icons (docs/03 §13): one speech bubble split in
// two, ك (Arabic) on plum and כ (Hebrew) on ink: the app's name starts with the same letter in both languages.
// Redesign 2026-11 ("paper and ink"): flat ink, white paper, the `plum` unit accent.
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

const PAPER = '#FFFFFF';
const INK = '#12141A';
const PLUM = '#8A2C5C'; // the `plum` unit accent (light)
// Dark mode (the splash mark on app.json's dark splash background #0D0F14): plum's dark fill and the night text colour.
const NIGHT = '#0D0F14';
const NIGHT_TEXT = '#F1F2F5';
const PLUM_NIGHT = '#A23A70';

// ك (Noto Naskh Arabic Bold, isolated form) as a path in font units; its box is x 34..559, y -680..-1.
const KAF = 'M213 -224Q200 -224 195.0 -230.0Q190 -236 190 -244Q216 -246 240.5 -255.0Q265 -264 282 -276Q290 -281 295.5 -286.5Q301 -292 304 -298Q257 -299 231.0 -307.5Q205 -316 205 -346Q205 -362 217.0 -380.0Q229 -398 247.0 -411.0Q265 -424 283 -424Q309 -424 317 -396L301 -389Q296 -394 289 -394Q281 -394 270.0 -386.0Q259 -378 249.5 -367.0Q240 -356 238 -345Q255 -337 281.0 -334.5Q307 -332 320 -323Q329 -317 329 -304Q329 -291 310.0 -272.0Q291 -253 264.0 -238.5Q237 -224 213 -224ZM264 -1Q199 -1 116 -7Q34 -12 34 -20Q34 -49 42.0 -84.0Q50 -119 60 -140Q86 -134 125.0 -129.5Q164 -125 205.5 -122.0Q247 -119 283 -119Q341 -119 397.0 -124.0Q453 -129 508 -139Q484 -235 470.5 -290.5Q457 -346 452 -366Q446 -388 439.0 -419.0Q432 -450 425.5 -482.0Q419 -514 415.0 -540.0Q411 -566 411 -577Q411 -620 442.5 -650.0Q474 -680 519 -680Q528 -646 538.0 -615.5Q548 -585 559 -557L527 -533Q543 -374 551.0 -273.5Q559 -173 559 -130Q559 -105 548.0 -72.0Q537 -39 520 -17Q462 -9 398.5 -5.0Q335 -1 264 -1Z';

const S = 1024;
const C = S / 2;

// כ (Heebo Black) as a path in font units; its box is x 55..993, y -1210..20.
const KAF_HE = 'M413 20Q331 20 241.5 8.5Q152 -3 55 -23L112 -297Q260 -269 356 -268Q496 -269 555.0 -325.0Q614 -381 614 -493V-918H105V-1210H993V-555Q993 -348 920.5 -221.5Q848 -95 718.0 -38.0Q588 19 413 20Z';

/** A glyph path with box (x0, y0)-(x1, y1) in font units, centred at (cx, cy) and `h` tall. */
function glyph(d, [x0, y0, x1, y1], cx, cy, h, fill) {
  const s = h / (y1 - y0);
  return `<path d="${d}" fill="${fill}" transform="translate(${cx - ((x0 + x1) / 2) * s} ${cy - ((y0 + y1) / 2) * s}) scale(${s})"/>`;
}

/** A speech bubble outline with its tail at the bottom right. */
function bubble(x, y, w, h) {
  const r = h * 0.32;
  const tx = x + w - r * 0.9;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>` +
    `<path d="M ${tx - h * 0.05} ${y + h - 4} L ${tx + h * 0.16} ${y + h + h * 0.28} L ${tx - h * 0.3} ${y + h - 4} Z"/>`;
}

/**
 * The mark on a 1024 canvas: the bubble split down the middle, `left` with ك and `right` with כ (RTL: Hebrew on the
 * reading side). `mono` draws the bubble alone in one colour (Android's monochrome layer).
 */
function mark({ left, right, letterL, letterR, scale = 1, mono, id }) {
  const x = 170, y = 230, w = 684, h = 480;
  const shape = bubble(x, y, w, h);
  // The drawing spans y 230..844; shift it up so its middle sits on the canvas centre.
  const body = mono
    ? `<g fill="${mono}">${shape}</g>`
    : `<defs><clipPath id="${id}">${shape}</clipPath></defs><g clip-path="url(#${id})"><rect width="${C}" height="${S}" fill="${left}"/><rect x="${C}" width="${C}" height="${S}" fill="${right}"/></g>` +
      glyph(KAF, [34, -680, 559, -1], x + w * 0.29, y + h * 0.53, h * 0.44, letterL) +
      glyph(KAF_HE, [55, -1210, 993, 20], x + w * 0.7, y + h * 0.5, h * 0.5, letterR);
  return `<g transform="translate(${C} ${C}) scale(${scale}) translate(${-C} ${-C - 25})">${body}</g>`;
}
const light = (scale = 1, id = 'b') => mark({ left: PLUM, right: INK, letterL: PAPER, letterR: PAPER, scale, id });

const square = (fill) => `<rect width="${S}" height="${S}" fill="${fill}"/>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${body}</svg>`;

const svgs = {
  // Full icon (iOS, web, store): the split bubble on white paper.
  'icon.svg': svg(square(PAPER) + light()),
  // Android adaptive: the mark on transparent within the 66% safe zone; background white; monochrome the bubble.
  'android-icon-foreground.svg': svg(light(0.8)),
  'android-icon-background.svg': svg(square(PAPER)),
  'android-icon-monochrome.svg': svg(mark({ mono: '#000000', scale: 0.8 })),
  // Splash marks on transparent: the same bubble on the white page (light); plum and a light half on the night (dark).
  'splash-icon.svg': svg(light()),
  'splash-icon-dark.svg': svg(mark({ left: PLUM_NIGHT, right: NIGHT_TEXT, letterL: NIGHT_TEXT, letterR: NIGHT, id: 'd' })),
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
  await sharp(Buffer.from(svg(square(PAPER) + light(0.8)))).resize(512, 512).png().toFile(path.join(web, 'icon-maskable-512.png'));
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
