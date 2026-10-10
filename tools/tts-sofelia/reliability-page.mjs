// Builds reliability.html from report.json after sofelia-reliability.zip is unzipped into the sample folder.
// Usage: node tools/tts-sofelia/reliability-page.mjs [tts-samples/sofelia-u15l5]
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
const dir = (process.argv[2] ?? 'tts-samples/sofelia-u15l5').replace(/[\/]+$/, '') + '/';
const rep = JSON.parse(await readFile(dir + 'report.json', 'utf8'));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const byKey = new Map();
for (const r of rep) (byKey.get(r.key) ?? byKey.set(r.key, []).get(r.key)).push(r);
const good = (x) => x.ok && x.score >= 0.85 && x.extra_words === 0;
let h = '<!doctype html><meta charset="utf-8"><title>Sofelia reliability</title><body dir="rtl" style="font-family:sans-serif;max-width:1100px;margin:24px auto"><h1>Sofelia: שלוש הרצות לכל שורה</h1><p>ירוק: התמלול תואם לטקסט ואין מילים עודפות. אדום: לא תואם. הנגן הוא הגרסה החתוכה; "מקור" הוא לפני החיתוך.</p><table cellpadding="6" style="border-collapse:collapse">';
let n = 0, allGood = 0, anyGood = 0;
for (const [key, takes] of byKey) {
  n++;
  const g = takes.filter(good).length;
  if (g === takes.length) allGood++;
  if (g > 0) anyGood++;
  const az = '../../apps/mobile/assets/audio/tts/' + key + '.mp3';
  h += `<tr style="border-top:2px solid #999"><td>${n}</td><td>${takes[0].gender === 'f' ? 'אישה' : 'גבר'}</td><td><div style="font-size:20px">${esc(takes[0].ar)}</div><div style="color:#666">${esc(takes[0].heTranslit)}</div>${existsSync(dir + az) ? `<div>Azure: <audio controls preload="none" src="${az}"></audio></div>` : ''}</td>`;
  for (const t of takes) {
    const ok = good(t);
    h += `<td style="background:${ok ? '#e6f6e6' : '#fde8e8'};vertical-align:top">${t.ok ? `<audio controls preload="none" src="run${t.run}/${key}.wav" style="width:210px"></audio><div style="font-size:12px">ציון ${t.score} · עודף ${t.extra_words} · ${t.seconds} שנ׳ (מקור ${t.raw_seconds}) <a href="run${t.run}/${key}.raw.wav">מקור</a></div><div style="font-size:13px;color:#444">${esc(t.heard)}</div>` : 'נכשל'}</td>`;
  }
  h += '</tr>';
}
await writeFile(dir + 'reliability.html', h + '</table>');
const takes = rep.length, goodTakes = rep.filter(good).length;
console.log(`${n} lines, ${takes} takes; ${goodTakes} good takes (${Math.round((100 * goodTakes) / takes)}%); all 3 good: ${allGood}; at least 1 good: ${anyGood}`);
const words = (s) => s.trim().split(/\s+/).length;
for (const [label, f] of [['1-2 words', (r) => words(r.ar) <= 2], ['3+ words', (r) => words(r.ar) >= 3], ['female', (r) => r.gender === 'f'], ['male', (r) => r.gender === 'm']]) {
  const s = rep.filter(f);
  console.log(`  ${label}: ${s.filter(good).length}/${s.length} good takes`);
}
const bad = [...byKey.values()].filter((t) => t.filter(good).length === 0);
console.log('never good:'); for (const t of bad) console.log('  ', t[0].ar, '=>', t.map((x) => x.heard).join(' | '));
