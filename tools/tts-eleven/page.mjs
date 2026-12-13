// Builds a self-contained listening page (audio embedded as data URIs) for Ben to judge ElevenLabs clips.
//
//   node tools/tts-eleven/page.mjs mark <lines.json> <clips dir> <out.html> [--title "..."] [--lead "..."] [--back index.html]
//     One clip per line (<clips dir>/<key>.mp3), the app's current clip folded under it for comparison, and a
//     "בעייתי" toggle; the summary lists only the marked lines.
//     --continuous (ADR 0031 §6): the lines are grouped by voice and a bar at the top plays them one after another;
//     B (or the bar's button) marks the line that is playing, Space pauses, R plays it again, the arrows step. A clean
//     unit of 150 clips is about ten minutes.
//   node tools/tts-eleven/page.mjs pick <lines.json> <takes dir> <out.html> --keys k1,k2,... [--min-take 1] [...]
//     Several takes per line from <takes dir>/takes-*.json (written by retake.mjs), the text sent next to each;
//     the app's current clip folded above them, and the listener picks one take or "אף אחד".
//
// Every player has a "לאט" button that plays that clip at 0.75 speed (the pitch is kept). The summary at the bottom
// is what Ben pastes back into the chat. Each line names the voice its clip was made with (and, for a character-voice
// line, the speaker; "קול זמני" while that speaker's voice is pending in voices.json). Run from the repo root.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadVoiceMap, voiceForLine, voiceName } from './voice-map.mjs';
import { loadApplied } from '../tts-azure/eleven-only.mjs';
import { stressHtml } from './stress.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args[i + 1];
};
const [mode, linesPath, dir, outPath] = args;
if (!['mark', 'pick'].includes(mode) || !outPath) {
  throw new Error('usage: page.mjs mark|pick <lines.json> <dir> <out.html> [--keys ...] [--title ...] [--lead ...]');
}
// mark: a line already in an applied list (accepted earlier, here or in another unit) is left out unless --include-applied.
const appliedKeys = mode === 'mark' && !process.argv.includes('--include-applied') ? loadApplied() : new Map();
const lines = JSON.parse(readFileSync(linesPath, 'utf8')).filter((l) => !appliedKeys.has(l.key));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const b64 = (p) => readFileSync(p).toString('base64');
const player = (path) =>
  `<span class="player"><audio controls preload="none" src="data:audio/mpeg;base64,${b64(path)}"></audio>` +
  '<button class="slow" type="button" title="נגן במהירות 0.75">לאט</button></span>';
// The voice shown per line: the one the clip was made with (sent.json / takes-*.json), else the one voices.json gives it;
// a character line also names its speaker (ADR 0015 §1a).
const voiceMap = loadVoiceMap(opt('voices'));
const sentPath = join(dir, 'sent.json');
const sent = existsSync(sentPath) ? JSON.parse(readFileSync(sentPath, 'utf8')) : {};
const voiceLabel = (l, usedId) => {
  const want = voiceForLine(l, voiceMap);
  const name = usedId ? voiceName(usedId, voiceMap) : want.name;
  return `${l.speaker ? `${l.speaker}: ` : ''}${name}${want.pending ? ' (קול זמני)' : ''}`;
};
// Under the heTranslit, the same words with the estimated stressed syllable in bold (stress.mjs; Ben, 2026-11-26). A "?"
// marks a word where a ב/כ/פ with a dagesh may be doubled, which the transliteration does not show.
const head = (l, n) =>
  `<div class="top"><span class="num">${n}</span><span class="ar" dir="rtl">${esc(l.ar)}</span></div>
  <div class="he">${esc(l.heTranslit)} · ${esc(voiceLabel(l, sent[l.key]?.voice))}</div>
  <div class="he stress" dir="rtl"><span class="lbl">הטעמה משוערת:</span> ${stressHtml(l.heTranslit)}</div>`;

let cards;
const continuous = mode === 'mark' && args.includes('--continuous');
if (mode === 'mark') {
  let made = lines.filter((l) => existsSync(join(dir, `${l.key}.mp3`)));
  // Continuous: one voice after another, so the ear stays with a speaker (the order inside a voice is kept).
  const label = (l) => voiceLabel(l, sent[l.key]?.voice);
  if (continuous) {
    const order = [...new Set(made.map(label))];
    made = order.flatMap((v) => made.filter((l) => label(l) === v));
  }
  cards = made
    .map((l, i) => {
      const app = join('apps/mobile/assets/audio/tts', `${l.key}.mp3`);
      const voiceHead = continuous && (i === 0 || label(made[i - 1]) !== label(l)) ? `<h2 class="voice">${esc(label(l))} · ${made.filter((x) => label(x) === label(l)).length}</h2>\n` : '';
      return `${voiceHead}<div class="card" data-n="${i + 1}" data-key="${l.key}">${head(l, i + 1)}
  <div class="take">${player(join(dir, `${l.key}.mp3`))}<button class="mark">בעייתי</button></div>
  ${existsSync(app) ? `<details><summary>הקליפ שבאפליקציה עכשיו</summary>${player(app)}</details>` : ''}
  <input type="text" placeholder="הערה (לא חובה), למשל איזו מילה שגויה">
</div>`;
    });
} else {
  const keys = (opt('keys') ?? '').split(',').filter(Boolean);
  const minTake = Number(opt('min-take') ?? 1);
  const log = readdirSync(dir)
    .filter((f) => f.startsWith('takes-'))
    .flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  const byKey = new Map(lines.map((l) => [l.key, l]));
  cards = keys.map((key, i) => {
    const l = byKey.get(key);
    if (!l) throw new Error(`no line ${key}`);
    const takes = log
      .filter((t) => t.key === key && t.take >= minTake)
      .map((t) => `<div class="take"><div class="tl">ניסיון ${t.take}${t.voice ? ` · ${esc(voiceName(t.voice, voiceMap))}` : ''}${t.model ? ` · ${esc(t.model.replace(/^eleven_/, ''))}` : ''}${t.text !== l.ar ? ` · נשלח: <span dir="rtl" class="arsm">${esc(t.text)}</span>` : ''}</div>
    ${player(join(dir, t.file))}<button class="pick" data-v="${t.file}">זה</button></div>`)
      .join('');
    const app = join('apps/mobile/assets/audio/tts', `${key}.mp3`);
    const now = existsSync(app) ? `<details><summary>הקליפ שבאפליקציה עכשיו</summary>${player(app)}</details>` : '';
    return `<div class="card" data-n="${i + 1}" data-key="${key}">${head(l, i + 1)}${now}${takes}
  <div class="btns"><button class="pick" data-v="אף אחד">אף אחד טוב</button></div>
  <input type="text" placeholder="הערה (לא חובה)">
</div>`;
  });
}

const title = opt('title') ?? 'האזנה';
// --back <href>: a link at the top back to the list of pages. Inside the Claude app on a phone there is no other way back.
const back = opt('back')
  ? `<a href="${esc(opt('back'))}" style="display:inline-flex;align-items:center;min-height:48px;padding:0 16px;margin-bottom:12px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--acc);font-weight:600;text-decoration:none">→ חזרה לרשימה</a>\n`
  : '';
const lead =
  opt('lead') ??
  (continuous
    ? 'לחץ "נגן ברצף" והקשב. כשמשהו לא נשמע נכון הקש B (או "בעייתי" בסרגל): הסימון חל על הקליפ שמתנגן. רווח עוצר וממשיך, R מנגן שוב, החיצים עוברים קליפ. בסוף העתק את הסיכום.'
    : mode === 'mark'
    ? 'לחץ "בעייתי" רק על מה שלא נשמע נכון; כל השאר נחשב תקין. "לאט" מנגן את הקליפ במהירות 0.75. בסוף העתק את הסיכום.'
    : 'בחר בכל שורה את הניסיון הטוב, או "אף אחד טוב". "לאט" מנגן את הקליפ במהירות 0.75. בסוף העתק את הסיכום.');
const html = `<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--bg:#f6f5f1;--card:#fff;--fg:#1d1d1b;--mute:#6b6a65;--line:#dedcd4;--acc:#1f6f5c;--bad:#a8402f}
@media (prefers-color-scheme:dark){:root{--bg:#171715;--card:#22221f;--fg:#ecebe6;--mute:#a3a29b;--line:#3a3a35;--acc:#5fc2a8;--bad:#e08a78}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,"Segoe UI",sans-serif}
main{max-width:720px;margin:0 auto;padding:20px 16px 60px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:32px 0 2px}.hint,.lead{color:var(--mute);margin:0 0 12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:10px 0}
.top{display:flex;gap:10px;align-items:baseline}.num{font-weight:700;color:var(--acc);min-width:1.6em}
.ar{font-size:22px}.arsm{font-size:16px}.he{color:var(--mute)}.stress{font-size:15px}.stress b{color:var(--acc)}.stress .lbl{font-size:12px;margin-inline-end:4px}
.take{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin-top:8px}.tl{flex-basis:100%;font-size:13px;color:var(--mute)}
.player{display:flex;gap:6px;align-items:center;flex:1;min-width:220px}audio{flex:1;min-width:0}
details{margin:8px 0;color:var(--mute);font-size:14px}details .player{margin-top:4px}
.btns{margin:10px 0 8px}
button{font:inherit;padding:6px 12px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--fg);cursor:pointer}
button.slow{font-size:14px;padding:6px 10px}button.slow.on{background:var(--fg);color:var(--bg)}
button.mark.on{background:var(--bad);border-color:var(--bad);color:var(--bg)}
button.pick.on{background:var(--acc);border-color:var(--acc);color:var(--bg)}button.pick.on[data-v="אף אחד"]{background:var(--bad);border-color:var(--bad)}
input[type=text]{width:100%;margin-top:8px;font:inherit;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:transparent;color:var(--fg)}
textarea{width:100%;height:220px;font:14px/1.5 ui-monospace,Consolas,monospace;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--fg)}
#copy{background:var(--acc);border-color:var(--acc);color:var(--bg);margin-top:8px}
#bar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--bg);border-bottom:1px solid var(--line);padding:10px 0;margin-bottom:8px}
#bar #run{background:var(--acc);border-color:var(--acc);color:var(--bg);min-width:7em}#bar #pos{color:var(--mute);margin-inline-start:auto}
.card.now{border-color:var(--acc);box-shadow:0 0 0 2px var(--acc)}h2.voice{margin-top:24px}
</style></head><body><main>
${back}<h1>${esc(title)}</h1>
<p class="lead">${esc(lead)}</p>
${continuous ? '<div id="bar"><button id="run" type="button">נגן ברצף</button><button id="again" type="button">שוב</button><button id="bad" type="button" class="mark">בעייתי</button><span id="pos"></span></div>' : ''}
${cards.join('\n')}
<section><h2>סיכום</h2><p class="hint">מתעדכן לבד.</p><textarea id="out" readonly></textarea><button id="copy">העתק</button></section>
</main><script>
const MODE=${JSON.stringify(mode)};
const out=document.getElementById('out');
function render(){
  const rows=[...document.querySelectorAll('.card')].map(c=>{
    const note=c.querySelector('input').value.trim();
    let v;
    if(MODE==='mark'){v=c.querySelector('button.mark.on')?'בעייתי':null;if(!v&&!note)return null;v=v||'-'}
    else{const b=c.querySelector('button.pick.on');v=b?b.dataset.v:'-'}
    return c.dataset.n+'. '+v+(note?' | '+note:'')+'  ['+c.dataset.key+']'}).filter(Boolean);
  out.value=rows.length?rows.join(String.fromCharCode(10)):'הכול תקין'}
document.querySelectorAll('.player').forEach(p=>{const a=p.querySelector('audio'),b=p.querySelector('button.slow');
  b.onclick=()=>{const slow=!b.classList.contains('on');b.classList.toggle('on',slow);a.playbackRate=slow?0.75:1;a.preservesPitch=true;if(slow){a.currentTime=0;a.play()}};
  a.addEventListener('play',()=>{a.playbackRate=b.classList.contains('on')?0.75:1})});
document.querySelectorAll('.card').forEach(c=>{
  c.querySelectorAll('button.mark').forEach(b=>b.onclick=()=>{b.classList.toggle('on');render()});
  const picks=c.querySelectorAll('button.pick');picks.forEach(b=>b.onclick=()=>{const was=b.classList.contains('on');picks.forEach(x=>x.classList.remove('on'));if(!was)b.classList.add('on');render()});
  c.querySelector('input').oninput=render});
document.getElementById('copy').onclick=()=>{out.select();navigator.clipboard?.writeText(out.value).catch(()=>document.execCommand('copy'))};
if(document.getElementById('bar')){
  const cs=[...document.querySelectorAll('.card')],run=document.getElementById('run'),bad=document.getElementById('bad'),pos=document.getElementById('pos');
  const au=i=>cs[i].querySelector('.take audio');let cur=0,on=false,timer;
  const show=()=>{cs.forEach((c,i)=>c.classList.toggle('now',i===cur));run.textContent=on?'עצור':'נגן ברצף';
    bad.classList.toggle('on',!!cs[cur].querySelector('button.mark.on'));pos.textContent=(cur+1)+' / '+cs.length};
  const stop=()=>{on=false;clearTimeout(timer);cs.forEach((c,i)=>au(i).pause());show()};
  const play=i=>{clearTimeout(timer);cs.forEach((c,k)=>{if(k!==i)au(k).pause()});cur=Math.max(0,Math.min(cs.length-1,i));on=true;show();
    cs[cur].scrollIntoView({block:'center',behavior:'smooth'});const a=au(cur);a.currentTime=0;a.play().catch(()=>{})};
  cs.forEach((c,i)=>{au(i).addEventListener('ended',()=>{if(!on||i!==cur)return;if(i+1<cs.length)timer=setTimeout(()=>play(i+1),600);else stop()});
    c.querySelector('button.mark').addEventListener('click',show)});
  const mark=()=>{cs[cur].querySelector('button.mark').click()};
  run.onclick=()=>on?stop():play(cur);document.getElementById('again').onclick=()=>play(cur);bad.onclick=mark;
  document.addEventListener('keydown',e=>{if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.code==='Space'){e.preventDefault();on?stop():play(cur)}else if(e.code==='KeyB'){e.preventDefault();mark()}
    else if(e.code==='KeyR'){e.preventDefault();play(cur)}else if(e.code==='ArrowDown'||e.code==='ArrowLeft'){e.preventDefault();play(cur+1)}
    else if(e.code==='ArrowUp'||e.code==='ArrowRight'){e.preventDefault();play(cur-1)}});
  show()}
render();
</script></body></html>`;
new Function(html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>')));
writeFileSync(outPath, html);
console.log(`${cards.length} lines, ${html.length} bytes -> ${outPath}`);
