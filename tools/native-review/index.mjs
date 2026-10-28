// Builds the audio-first native review pages: lexicon items ranked by importance × exposure, in batches of 50, one
// self-contained HTML page per batch (clips embedded), plus order.json with the ranking. See README.md.
//
//   node tools/native-review/index.mjs                     # batch 1 -> tts-samples/native-review/batch-01.html
//   node tools/native-review/index.mjs --batch 2 --size 50
//   node tools/native-review/index.mjs --all               # every batch
//   node tools/native-review/index.mjs --unit u16          # only items introduced in u16 (repeatable or comma list)
//   node tools/native-review/index.mjs --first w.udn,w.hunak   # these ids open batch 1
//   node tools/native-review/index.mjs --link              # copy the mp3s next to the pages instead of embedding them
//   node tools/native-review/index.mjs --summarize answers.json   # read an exported answers file
// Needs generated/content/course.json (`pnpm build-content`) and the mp3s in apps/mobile/assets/audio/tts.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { coursePath, mp3Dir, repoRoot } from '../tts-azure/paths.mjs';
import { batches, buildCards } from './select.mjs';
import { renderPage, summarize } from './page.mjs';

export function parseArgs(argv) {
  const o = { batch: 1, size: 50, all: false, unit: [], first: [], link: false, out: join(repoRoot, 'tts-samples', 'native-review'), summarize: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--batch') o.batch = Number(next());
    else if (a === '--size') o.size = Number(next());
    else if (a === '--all') o.all = true;
    else if (a === '--unit') o.unit.push(...next().split(','));
    else if (a === '--first') o.first.push(...next().split(','));
    else if (a === '--link') o.link = true;
    else if (a === '--out') o.out = next();
    else if (a === '--summarize') o.summarize = next();
    else throw new Error(`unknown argument ${a}`);
  }
  if (!Number.isInteger(o.batch) || o.batch < 1) throw new Error('--batch must be a positive integer');
  if (!Number.isInteger(o.size) || o.size < 1) throw new Error('--size must be a positive integer');
  return o;
}

async function main(argv) {
  const o = parseArgs(argv);
  if (o.summarize) {
    console.log(JSON.stringify(summarize(await readFile(o.summarize, 'utf8')), null, 1));
    return;
  }
  const course = JSON.parse(await readFile(coursePath, 'utf8'));
  const cards = buildCards(course, { unit: o.unit.length ? o.unit : undefined, first: o.first });
  const all = batches(cards, o.size);
  const chosen = o.all ? all : all.filter((b) => b.number === o.batch);
  if (chosen.length === 0) throw new Error(`no batch ${o.batch} (there are ${all.length})`);
  await mkdir(o.out, { recursive: true });

  const mp3 = (key) => join(mp3Dir, `${key}.mp3`);
  let missing = 0;
  for (const b of chosen) {
    const keys = new Set(b.cards.flatMap((c) => [...c.audio.map((a) => a.key), ...c.examples.map((e) => e.key)]));
    const src = new Map();
    for (const key of keys) {
      if (!existsSync(mp3(key))) {
        missing++;
        continue;
      }
      if (o.link) {
        await mkdir(join(o.out, 'audio'), { recursive: true });
        await copyFile(mp3(key), join(o.out, 'audio', `${key}.mp3`));
        src.set(key, `audio/${key}.mp3`);
      } else {
        src.set(key, `data:audio/mpeg;base64,${readFileSync(mp3(key)).toString('base64')}`);
      }
    }
    const html = renderPage(b, { audioSrc: (k) => src.get(k), total: all.length });
    const file = join(o.out, `batch-${String(b.number).padStart(2, '0')}.html`);
    await writeFile(file, html);
    console.log(`${file}: ${b.cards.length} cards, ${src.size} clips, ${(html.length / 1e6).toFixed(1)} MB`);
  }
  const order = cards.map((c, i) => ({ rank: i + 1, batch: Math.floor(i / o.size) + 1, id: c.id, ar: c.ar, importance: c.importance, refs: c.refs, lines: c.lines, score: c.score }));
  await writeFile(join(o.out, 'order.json'), JSON.stringify(order, null, 1));
  console.log(`${cards.length} items in ${all.length} batches of ${o.size}; ranking in ${join(o.out, 'order.json')}${missing ? `; ${missing} clips missing (shown as "no recording")` : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
