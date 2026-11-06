// A second ear for ElevenLabs clips: Gemini listens to each clip next to its text and heTranslit and says how likely a
// native listener would reject it, and which word sounds wrong. It runs before Ben's listening page and never replaces
// it (ADR 0015): flagged lines get a retake before he hears them. Protocol, evidence and limits: GEMINI.md.
//
//   node tools/tts-eleven/gemini.mjs ask <lines.json> <clips dir|app> <out dir> [--model gemini-3.8-flash] [--batch 20] [--keys k1,k2] [--after <model>] [--wait]
//     Sends the clips (<clips dir>/<key>.mp3, or the app's clip with `app`) in batches and caches one answer per key in
//     <out dir>/<model>/<key>.json, so a rerun only asks for what is missing. --after <model> asks only about the lines
//     that model already flagged with a trusted claim (a flag needs every model, so the result is the same at a fraction
//     of the cost). Each request's usageMetadata is appended to <out dir>/usage.jsonl. On a daily quota it stops (rerun
//     later), or with --wait sleeps until Google's retry time and goes on.
//   node tools/tts-eleven/gemini.mjs flags <lines.json> <out dir> [--models a,b] [--all]
//     Lists the lines every model flagged with a claim of a trusted kind (see TRUSTED) and writes <out dir>/flags.json.
//     --all also lists flags whose only claims are of the untrusted kinds.
//   node tools/tts-eleven/gemini.mjs page <lines.json> <clips dir|app> <out dir> <out.html> [--models a,b] [--all] [--title ...] [--lead ...]
//     A listening page of those lines with Gemini's claim under each clip, a "לאט" button, a "עכשיו אני שומע את זה"
//     toggle and a summary to paste back.
//   node tools/tts-eleven/gemini.mjs cost [dir ...]
//     The cost of the usage.jsonl files under the given dirs per model, and the shared ledger's total since the cap's start.
//
// Spending cap: every request is priced into one ledger shared by all worktrees (GEMINI_SPEND_LEDGER, default
// C:\dev\gemini-spend.jsonl, next to the repo folders). Before each request `ask` sums the ledger since
// GEMINI_SPEND_SINCE and stops with exit code 3 when that plus the request's worst case would pass GEMINI_SPEND_CAP
// (US$ 3 by default): Ben approves more.
//
// GEMINI_API_KEY in the environment (a Google AI Studio key; never in the app or the repo). Dependency-free.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The spending cap (Ben, 2026-11-07): every Gemini request on this PC, from any worktree or script, is priced into one
// shared ledger; past the cap nothing is sent until Ben approves more (raise GEMINI_SPEND_CAP or move GEMINI_SPEND_SINCE).
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
/** US$ per million tokens (paid tier 1, 2026-11-07); thinking tokens are billed as output. */
export const PRICE = { input: 0.75, output: 3.75 };
export const spendConfig = (env = process.env) => ({
  ledger: env.GEMINI_SPEND_LEDGER ?? resolve(repoRoot, '..', 'gemini-spend.jsonl'),
  since: env.GEMINI_SPEND_SINCE ?? '2026-11-06T23:35:00Z',
  cap: Number(env.GEMINI_SPEND_CAP ?? 3),
});
/** The price of one request from its usageMetadata. */
export const usdOf = (u = {}) =>
  ((u.promptTokenCount ?? 0) * PRICE.input + ((u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)) * PRICE.output) / 1e6;
/** The most a request of n clips can cost: measured ~500 + 100 prompt tokens per clip, 60 answer tokens per clip, and 4,000 thinking tokens. */
export const worstCaseUsd = (clips) => usdOf({ promptTokenCount: 500 + 100 * clips, candidatesTokenCount: 60 * clips, thoughtsTokenCount: 4000 });

/** US$ in the ledger at or after `since`. */
export function spentSince({ ledger, since }) {
  if (!existsSync(ledger)) return 0;
  let usd = 0;
  for (const line of readFileSync(ledger, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (r.at >= since) usd += r.usd ?? 0;
  }
  return usd;
}

export class SpendCap extends Error {
  constructor(spent, cap) {
    super(`Gemini cap reached: $${spent.toFixed(2)} of $${cap}; ask Ben`);
    this.spent = spent;
  }
}

/** Throws SpendCap when the next request (worst case) would take the ledger past the cap. */
export function checkCap(clips, config = spendConfig()) {
  const spent = spentSince(config);
  if (spent + worstCaseUsd(clips) > config.cap) throw new SpendCap(spent, config.cap);
  return spent;
}

/** Appends one priced request to the shared ledger. */
export function recordSpend({ model, clips, usage, dir }, config = spendConfig()) {
  const u = usage ?? {};
  appendFileSync(
    config.ledger,
    `${JSON.stringify({
      at: new Date().toISOString(),
      model,
      clips,
      prompt: u.promptTokenCount ?? null,
      output: u.candidatesTokenCount ?? null,
      thoughts: u.thoughtsTokenCount ?? 0,
      usd: usdOf(u),
      dir: resolve(dir),
      worktree: repoRoot,
    })}\n`,
  );
}

export const DEFAULT_MODELS = ['gemini-3.8-flash', 'gemini-3.7-flash'];
/** Claim kinds Ben confirmed blind (2026-11-06: vowels 15 of 18, MSA endings 8 of 12, final ة 2 of 3). */
export const TRUSTED = ['msa_ending', 'wrong_vowel', 'taa_marbuta'];
/** Hebrew names of the claim kinds, for the page. */
export const KIND_HE = {
  qaf: 'ק', msa_ending: 'סיומת ספרותית', taa_marbuta: 'סיומת ה', wrong_consonant: 'עיצור', wrong_vowel: 'תנועה',
  missing_or_extra_word: 'מילה חסרה או מיותרת', stress: 'הטעמה', pause: 'הפסקה', intonation: 'אינטונציה', other: 'אחר',
};
const API = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

export const header = (n) => `You are a native speaker of Palestinian Arabic checking text-to-speech clips for a course that teaches spoken Palestinian/Israeli Levantine Arabic (urban, Jerusalem/Galilee style).

Below are ${n} clips, numbered 1 to ${n}. Before each clip you get the line it should say, in Arabic and as the intended pronunciation in Hebrew letters with vowel points. Judge each clip on its own.

The course's pronunciation rules:
- ق is a glottal stop (written א in the Hebrew transliteration), never q or g.
- ث is t, ذ is d, ج is ž (like French j), ظ is z or d.
- No Modern Standard Arabic: no case endings or extra final vowels (kunt, not kuntu; kan, not kana; allah, not allahu), no "-hu" for the pronoun suffix.
- A final ة / ـِه is said -e (or -a only where the transliteration shows -a).
- No Egyptian or Gulf forms.
- Natural spoken rhythm and intonation; a question rises or falls like a natural question.

Listen to each clip carefully, word by word, and compare it with its intended pronunciation. Report only real deviations a native speaker would notice, not normal variation in voice quality or speed.

Answer with a JSON array with one object per clip, in order:
- "clip": the clip number.
- "problem": a number from 0 to 1, how likely a native listener would reject this clip.
- "issues": a list of {"word": the Arabic word, "heard": what was said, in Latin letters, "kind": one of "qaf", "msa_ending", "taa_marbuta", "wrong_consonant", "wrong_vowel", "missing_or_extra_word", "stress", "pause", "intonation", "other"}. Empty when the clip is fine.
`;

const SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      clip: { type: 'INTEGER' },
      problem: { type: 'NUMBER' },
      issues: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { word: { type: 'STRING' }, heard: { type: 'STRING' }, kind: { type: 'STRING' } },
          required: ['word', 'heard', 'kind'],
        },
      },
    },
    required: ['clip', 'problem', 'issues'],
  },
};

/** Seconds Google asks to wait in a 429 body, or null. */
export function retryDelaySeconds(body) {
  const m = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(body);
  return m ? Number(m[1]) : null;
}

/** A 429 that only a new day fixes (the free tier's requests-per-day), as opposed to a per-minute limit. */
export function isDailyQuota(body) {
  const wait = retryDelaySeconds(body);
  return /PerDay/.test(body) || (wait !== null && wait > 300);
}

class DailyQuota extends Error {
  constructor(wait) {
    super('daily quota used up');
    this.wait = wait;
  }
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * One request for a batch of clips. Returns the answers by clip number (1-based).
 * @param {{ model: string, key: string, batch: { ar: string, heTranslit: string, audio: Buffer }[] }} p
 */
export async function askBatch({ model, key, batch }, deps = {}) {
  const doFetch = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? sleepMs;
  const log = deps.log ?? console.error;
  const parts = [{ text: header(batch.length) }];
  batch.forEach((c, i) => {
    parts.push({ text: `Clip ${i + 1}. Arabic: ${c.ar} | Intended pronunciation: ${c.heTranslit}` });
    parts.push({ inline_data: { mime_type: 'audio/mp3', data: c.audio.toString('base64') } });
  });
  const body = JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA },
  });
  for (let attempt = 0; ; attempt += 1) {
    let res;
    try {
      res = await doFetch(API(model), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body,
        signal: AbortSignal.timeout(deps.timeoutMs ?? 300_000),
      });
    } catch (e) {
      if (attempt >= 4) throw e;
      log(`Gemini: ${e.name === 'TimeoutError' ? 'no answer in 5 min' : e.message}; retrying`);
      await sleep(30_000 * (attempt + 1));
      continue;
    }
    if (res.ok) {
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.at(-1)?.text;
      const answers = new Map(JSON.parse(text).map((a) => [a.clip, { problem: a.problem, issues: a.issues }]));
      answers.usage = data.usageMetadata ?? null;
      return answers;
    }
    const text = await res.text();
    if (res.status === 429) {
      if (isDailyQuota(text)) throw new DailyQuota(retryDelaySeconds(text) ?? 3600);
      log(`Gemini: per-minute limit; waiting ${retryDelaySeconds(text) ?? 60} s`);
      await sleep(((retryDelaySeconds(text) ?? 60) + 5) * 1000);
      continue;
    }
    if (res.status >= 500 && attempt < 4) {
      log(`Gemini: HTTP ${res.status} (busy); retrying`);
      await sleep(30_000 * (attempt + 1));
      continue;
    }
    throw new Error(`Gemini HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
}

/**
 * Lines every model flagged (problem >= threshold), with their claims split into trusted and weak kinds.
 * Only lines with a trusted claim are returned unless `all`.
 * @param {{ key: string, ar: string }[]} lines
 * @param {Record<string, Map<string, { problem: number, issues: { word: string, heard: string, kind: string }[] }>>} byModel
 */
export function flagsFor(lines, byModel, { threshold = 0.5, all = false } = {}) {
  const models = Object.keys(byModel);
  const out = [];
  for (const l of lines) {
    const answers = models.map((m) => byModel[m].get(l.key));
    if (answers.some((a) => !a) || answers.some((a) => a.problem < threshold)) continue;
    const seen = new Set();
    const claims = [];
    for (const a of answers) {
      for (const i of a.issues) {
        const id = `${i.word}|${i.heard}`;
        if (seen.has(id)) continue;
        seen.add(id);
        claims.push(i);
      }
    }
    const trusted = claims.filter((c) => TRUSTED.includes(c.kind));
    const weak = claims.filter((c) => !TRUSTED.includes(c.kind));
    if (!trusted.length && !all) continue;
    out.push({ key: l.key, ar: l.ar, problems: answers.map((a) => a.problem), trusted, weak });
  }
  return out.sort((a, b) => (b.trusted.length > 0) - (a.trusted.length > 0));
}

const clipPath = (dir, key) => join(dir === 'app' ? 'apps/mobile/assets/audio/tts' : dir, `${key}.mp3`);

function loadAnswers(outDir, models, lines) {
  const byModel = {};
  for (const m of models) {
    byModel[m] = new Map();
    for (const l of lines) {
      const f = join(outDir, m, `${l.key}.json`);
      if (existsSync(f)) byModel[m].set(l.key, JSON.parse(readFileSync(f, 'utf8')));
    }
  }
  // A line without every model's answer is never flagged, so say so rather than report a clean unit. A later model
  // only needs the lines the models before it flagged (ask --after).
  let needed = lines;
  for (const m of models) {
    const missing = needed.filter((l) => !byModel[m].has(l.key)).length;
    if (missing) console.warn(`${m}: no answer for ${missing} of ${needed.length} lines it needs (run ask again); they cannot be flagged`);
    needed = flagsFor(needed, { [m]: byModel[m] }).map((f) => ({ key: f.key, ar: f.ar }));
  }
  return byModel;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export function claimsPage(flags, lines, clipsDir, { title, lead }) {
  const byKey = new Map(lines.map((l) => [l.key, l]));
  const claim = (c) =>
    `<div><b>${esc(c.word)}</b> נשמע כמו <span class="lat">${esc(c.heard)}</span> (${esc(KIND_HE[c.kind] ?? c.kind)})</div>`;
  const cards = flags.map((f, i) => {
    const l = byKey.get(f.key);
    const audio = readFileSync(clipPath(clipsDir, f.key)).toString('base64');
    return `<div class="card" data-n="${i + 1}" data-key="${f.key}">
<div class="top"><span class="num">${i + 1}</span><span class="ar" dir="rtl">${esc(l.ar)}</span></div>
<div class="he">${esc(l.heTranslit)}${l.speaker ? ` · ${esc(l.speaker)}` : ''}</div>
<div class="claim">Gemini: ${[...f.trusted, ...f.weak].map(claim).join('') || 'בלי פירוט'}</div>
<div class="take"><audio controls preload="none" src="data:audio/mpeg;base64,${audio}"></audio>
<button class="slow" type="button">לאט</button><button class="hear" type="button">עכשיו אני שומע את זה</button></div>
<input type="text" placeholder="הערה (לא חובה)"></div>`;
  });
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
:root{--bg:#f6f5f1;--card:#fff;--fg:#1d1d1b;--mute:#6b6a65;--line:#dedcd4;--acc:#1f6f5c;--bad:#a8402f}
@media (prefers-color-scheme:dark){:root{--bg:#171715;--card:#22221f;--fg:#ecebe6;--mute:#a3a29b;--line:#3a3a35;--acc:#5fc2a8;--bad:#e08a78}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,"Segoe UI",sans-serif}
main{max-width:760px;margin:0 auto;padding:20px 16px 60px}h1{font-size:22px;margin:0 0 4px}.lead{color:var(--mute);margin:0 0 12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:10px 0}
.top{display:flex;gap:10px;align-items:baseline}.num{font-weight:700;color:var(--acc);min-width:1.6em}.ar{font-size:22px}.he{color:var(--mute)}
.claim{margin-top:8px;padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--bad) 10%,transparent)}
.claim b{color:var(--bad)}.lat{direction:ltr;unicode-bidi:isolate;font-family:ui-monospace,Consolas,monospace}
.take{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin-top:8px}audio{max-width:100%}
button{font:inherit;padding:6px 12px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--fg);cursor:pointer}
button.on{background:var(--bad);border-color:var(--bad);color:var(--bg)}button.slow.on{background:var(--fg);border-color:var(--fg)}
input[type=text]{width:100%;margin-top:8px;font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--fg)}
textarea{width:100%;height:180px;font:14px/1.5 ui-monospace,Consolas,monospace;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--fg)}
#copy{background:var(--acc);border-color:var(--acc);color:var(--bg);margin-top:8px}
</style></head><body><main><h1>${esc(title)}</h1><p class="lead">${esc(lead)}</p>${cards.join('\n')}
<h2>סיכום</h2><textarea id="out" readonly></textarea><button id="copy" type="button">העתק</button></main><script>
document.querySelectorAll('.card').forEach(c=>{const a=c.querySelector('audio'),s=c.querySelector('.slow'),h=c.querySelector('.hear');
s.onclick=()=>{const on=!s.classList.contains('on');s.classList.toggle('on',on);a.playbackRate=on?0.75:1;a.preservesPitch=true;if(on){a.currentTime=0;a.play()}};
h.onclick=()=>{h.classList.toggle('on');sum()};c.querySelector('input').oninput=sum});
function sum(){document.getElementById('out').value=[...document.querySelectorAll('.card')].map(c=>{const on=c.querySelector('.hear').classList.contains('on'),t=c.querySelector('input').value.trim();
return c.dataset.n+'. '+(on?'שומע':'-')+(t?' | '+t:'')+'  ['+c.dataset.key+']'}).join('\\n')}
document.getElementById('copy').onclick=()=>{sum();navigator.clipboard.writeText(document.getElementById('out').value)};sum();
</script></body></html>`;
}

async function ask(linesPath, clipsDir, outDir, opts) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set (a Google AI Studio key; see GEMINI.md)');
  const dir = join(outDir, opts.model);
  mkdirSync(dir, { recursive: true });
  let lines = JSON.parse(readFileSync(linesPath, 'utf8'));
  if (opts.keys) lines = lines.filter((l) => opts.keys.includes(l.key));
  if (opts.after) {
    const flagged = new Set(flagsFor(lines, loadAnswers(outDir, [opts.after], lines)).map((f) => f.key));
    lines = lines.filter((l) => flagged.has(l.key));
    console.log(`--after ${opts.after}: ${lines.length} lines it flagged`);
  }
  const todo = lines.filter((l) => existsSync(clipPath(clipsDir, l.key)) && !existsSync(join(dir, `${l.key}.json`)));
  const missingClips = lines.filter((l) => !existsSync(clipPath(clipsDir, l.key))).length;
  const batches = [];
  for (let i = 0; i < todo.length; i += opts.batch) batches.push(todo.slice(i, i + opts.batch));
  console.log(`${lines.length} lines (${missingClips} without a clip), ${todo.length} to ask ${opts.model} in ${batches.length} requests`);
  for (const [n, batch] of batches.entries()) {
    let answers;
    for (;;) {
      try {
        checkCap(batch.length);
        answers = await askBatch({
          model: opts.model,
          key,
          batch: batch.map((l) => ({ ar: l.ar, heTranslit: l.heTranslit, audio: readFileSync(clipPath(clipsDir, l.key)) })),
        });
        break;
      } catch (e) {
        if (!(e instanceof DailyQuota)) throw e;
        if (!opts.wait) {
          console.log(`daily quota used up after ${n} requests; rerun the same command after ${(e.wait / 3600).toFixed(1)} h`);
          return;
        }
        console.log(`daily quota used up; sleeping ${(e.wait / 3600).toFixed(1)} h`);
        await sleepMs((e.wait + 120) * 1000);
      }
    }
    appendFileSync(
      join(outDir, 'usage.jsonl'),
      `${JSON.stringify({ at: new Date().toISOString(), model: opts.model, clips: batch.length, usage: answers.usage })}\n`,
    );
    recordSpend({ model: opts.model, clips: batch.length, usage: answers.usage, dir: outDir });
    let missing = 0;
    batch.forEach((l, i) => {
      const a = answers.get(i + 1);
      if (!a) missing += 1;
      else writeFileSync(join(dir, `${l.key}.json`), JSON.stringify(a));
    });
    const tokens = answers.usage ? `, ${answers.usage.promptTokenCount ?? '?'} in / ${answers.usage.candidatesTokenCount ?? '?'} out tokens` : '';
    console.log(`request ${n + 1}/${batches.length}: ${batch.length - missing} answers${missing ? `, ${missing} missing (asked again on the next run)` : ''}${tokens}`);
  }
  console.log('done');
}

const BOOLEAN = new Set(['all', 'wait']);

/** Splits argv into positionals, options with a value and boolean flags. */
export function parseArgs(argv) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) pos.push(a);
    else if (BOOLEAN.has(a.slice(2))) opts[a.slice(2)] = true;
    else opts[a.slice(2)] = argv[(i += 1)];
  }
  return { pos, opts };
}

async function main() {
  const { pos, opts } = parseArgs(process.argv.slice(2));
  const opt = (name, dflt) => opts[name] ?? dflt;
  const flag = (name) => opts[name] === true;
  const [cmd] = pos;
  const models = (opt('models', DEFAULT_MODELS.join(','))).split(',');
  if (cmd === 'ask' && pos.length === 4) {
    await ask(pos[1], pos[2], pos[3], {
      model: opt('model', DEFAULT_MODELS[0]),
      batch: Number(opt('batch', 20)),
      keys: opt('keys')?.split(','),
      after: opt('after'),
      wait: flag('wait'),
    });
  } else if (cmd === 'cost') {
    // Per-dir usage.jsonl under the given dirs (by model), then the shared ledger since the cap's start.
    const by = {};
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) walk(join(d, e.name));
        else if (e.name === 'usage.jsonl') {
          for (const line of readFileSync(join(d, e.name), 'utf8').split('\n')) {
            if (!line.trim()) continue;
            const r = JSON.parse(line);
            const m = (by[r.model] ??= { requests: 0, clips: 0, usd: 0 });
            m.requests += 1;
            m.clips += r.clips;
            // Rows from before usage was logged whole carry prompt / output / thoughts instead.
            m.usd += usdOf(r.usage ?? { promptTokenCount: r.prompt, candidatesTokenCount: r.output, thoughtsTokenCount: r.thoughts });
          }
        }
      }
    };
    for (const d of pos.slice(1)) walk(d);
    for (const [m, c] of Object.entries(by)) console.log(`${m}: ${c.requests} requests, ${c.clips} clips, $${c.usd.toFixed(3)}`);
    const config = spendConfig();
    console.log(`ledger ${config.ledger}: $${spentSince(config).toFixed(3)} of $${config.cap} since ${config.since} (all worktrees)`);
  } else if (cmd === 'flags' && pos.length === 3) {
    const lines = JSON.parse(readFileSync(pos[1], 'utf8'));
    const flags = flagsFor(lines, loadAnswers(pos[2], models, lines), { all: flag('all') });
    writeFileSync(join(pos[2], 'flags.json'), JSON.stringify(flags, null, 1));
    for (const f of flags) {
      const c = (list) => list.map((x) => `${x.word}=${x.heard} (${x.kind})`).join('; ');
      console.log(`${f.key}  ${f.ar}  | ${c(f.trusted)}${f.weak.length ? `  | weak: ${c(f.weak)}` : ''}`);
    }
    console.log(`${flags.length} of ${lines.length} lines flagged by ${models.join(' and ')}`);
  } else if (cmd === 'page' && pos.length === 5) {
    const lines = JSON.parse(readFileSync(pos[1], 'utf8'));
    const flags = flagsFor(lines, loadAnswers(pos[3], models, lines), { all: flag('all') });
    writeFileSync(
      pos[4],
      claimsPage(flags, lines, pos[2], {
        title: opt('title', 'מה Gemini שמע'),
        lead: opt('lead', 'שורות ש־Gemini סימן. מתחת לכל קליפ: המילה ומה Gemini טוען שנאמר. לחץ על הכפתור אם אתה שומע את זה, הערה אם צריך, ובסוף העתק את הסיכום.'),
      }),
    );
    console.log(`${flags.length} lines -> ${pos[4]}`);
  } else {
    throw new Error('usage: gemini.mjs ask <lines.json> <clips dir|app> <out dir> | flags <lines.json> <out dir> | page <lines.json> <clips dir|app> <out dir> <out.html> | cost [dir ...]');
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('tts-eleven/gemini.mjs')) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(e instanceof SpendCap ? 3 : 1);
  });
}
