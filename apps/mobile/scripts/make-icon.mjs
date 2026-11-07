// The app icon, Android adaptive layers, splash marks, favicon and web icons (docs/03 §13): a hamsa, the hand known to
// Jews, Muslims and Christians across the region, with a speech bubble in its palm holding ك, the first letter of كيفك.
// Redesign 2026-11 ("paper and ink"): flat colours from the unit accents, the hand white on olive.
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
const OLIVE = '#53701F'; // the `olive` unit accent (light)
// Dark mode (the splash mark on app.json's dark splash background #0D0F14): the olive accent's dark value.
const NIGHT = '#0D0F14';
const OLIVE_NIGHT = '#B2D27A';

// ك (Noto Naskh Arabic Bold, isolated form) as a path in font units; its box is x 34..559, y -680..-1.
const KAF = 'M213 -224Q200 -224 195.0 -230.0Q190 -236 190 -244Q216 -246 240.5 -255.0Q265 -264 282 -276Q290 -281 295.5 -286.5Q301 -292 304 -298Q257 -299 231.0 -307.5Q205 -316 205 -346Q205 -362 217.0 -380.0Q229 -398 247.0 -411.0Q265 -424 283 -424Q309 -424 317 -396L301 -389Q296 -394 289 -394Q281 -394 270.0 -386.0Q259 -378 249.5 -367.0Q240 -356 238 -345Q255 -337 281.0 -334.5Q307 -332 320 -323Q329 -317 329 -304Q329 -291 310.0 -272.0Q291 -253 264.0 -238.5Q237 -224 213 -224ZM264 -1Q199 -1 116 -7Q34 -12 34 -20Q34 -49 42.0 -84.0Q50 -119 60 -140Q86 -134 125.0 -129.5Q164 -125 205.5 -122.0Q247 -119 283 -119Q341 -119 397.0 -124.0Q453 -129 508 -139Q484 -235 470.5 -290.5Q457 -346 452 -366Q446 -388 439.0 -419.0Q432 -450 425.5 -482.0Q419 -514 415.0 -540.0Q411 -566 411 -577Q411 -620 442.5 -650.0Q474 -680 519 -680Q528 -646 538.0 -615.5Q548 -585 559 -557L527 -533Q543 -374 551.0 -273.5Q559 -173 559 -130Q559 -105 548.0 -72.0Q537 -39 520 -17Q462 -9 398.5 -5.0Q335 -1 264 -1Z';

const S = 1024;
const C = S / 2;

/** ك centred at (cx, cy), `h` tall. */
function kaf(cx, cy, h, fill) {
  const s = h / 679;
  return `<path d="${KAF}" fill="${fill}" transform="translate(${cx - 296.5 * s} ${cy + 340.5 * s}) scale(${s})"/>`;
}

/** A speech bubble with its tail at the bottom left (the side a reply comes from in RTL). */
function bubble(x, y, w, h, fill) {
  const r = h * 0.32;
  const tx = x + r * 0.9;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>` +
    `<path d="M ${tx + h * 0.05} ${y + h - 4} L ${tx - h * 0.16} ${y + h + h * 0.28} L ${tx + h * 0.3} ${y + h - 4} Z" fill="${fill}"/>`;
}

/** The hamsa on a 1024 canvas, centred: three fingers, two flared thumbs, a round palm; bubble and ك in the palm. */
function hamsa(hand, gap, bubbleFill, letter, scale = 1) {
  const cap = (x, t) => `<rect x="${x - 36}" y="${t}" width="72" height="${600 - t}" rx="36" fill="${hand}"/>`;
  const thumb = (m) =>
    `<path d="M ${C + m * 150} 600 C ${C + m * 150} 520 ${C + m * 175} 450 ${C + m * 215} 420 C ${C + m * 250} 395 ${C + m * 275} 425 ${C + m * 258} 470 C ${C + m * 240} 520 ${C + m * 225} 560 ${C + m * 225} 620 Z" fill="${hand}"/>`;
  const palm = `<path d="M ${C - 225} 560 L ${C + 225} 560 L ${C + 225} 640 C ${C + 225} 770 ${C + 120} 850 ${C} 850 C ${C - 120} 850 ${C - 225} 770 ${C - 225} 640 Z" fill="${hand}"/>`;
  // Hairline gaps between the fingers where they meet the palm (only when there is a ground colour to cut with).
  const gaps = gap ? `<rect x="466" y="300" width="10" height="250" fill="${gap}"/><rect x="548" y="300" width="10" height="250" fill="${gap}"/>` : '';
  const inside = bubbleFill ? bubble(402, 600, 220, 160, bubbleFill) + kaf(C, 680, 90, letter) : '';
  // The drawing spans y 210..850; shift it up so its middle sits on the canvas centre.
  return `<g transform="translate(${C} ${C}) scale(${scale}) translate(${-C} ${-C - 18})">${cap(430, 250)}${cap(512, 210)}${cap(594, 250)}${thumb(1)}${thumb(-1)}${palm}${gaps}${inside}</g>`;
}

const square = (fill) => `<rect width="${S}" height="${S}" fill="${fill}"/>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${body}</svg>`;

const svgs = {
  // Full icon (iOS, web, store): olive square, white hand, an olive bubble with a white ك.
  'icon.svg': svg(square(OLIVE) + hamsa(PAPER, OLIVE, OLIVE, PAPER)),
  // Android adaptive: the hand on transparent within the 66% safe zone; background olive; monochrome the hand alone.
  'android-icon-foreground.svg': svg(hamsa(PAPER, OLIVE, OLIVE, PAPER, 0.8)),
  'android-icon-background.svg': svg(square(OLIVE)),
  'android-icon-monochrome.svg': svg(hamsa('#000000', null, null, null, 0.8)),
  // Splash marks on transparent: an olive hand on the white page (light), the light olive hand on the night (dark).
  'splash-icon.svg': svg(hamsa(OLIVE, PAPER, PAPER, OLIVE)),
  'splash-icon-dark.svg': svg(hamsa(OLIVE_NIGHT, NIGHT, NIGHT, OLIVE_NIGHT)),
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
  await sharp(Buffer.from(svg(square(OLIVE) + hamsa(PAPER, OLIVE, OLIVE, PAPER, 0.8)))).resize(512, 512).png().toFile(path.join(web, 'icon-maskable-512.png'));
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
