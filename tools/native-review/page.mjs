// Renders one batch of review cards as a self-contained HTML page (Hebrew, RTL, audio first). Pure: no file access;
// `audioSrc(key)` returns the src for a clip (a data: URI or a relative path) or undefined when the clip is missing.

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** The answers file a page exports (and `summarize` reads back). */
export const ANSWERS_FORMAT = 'native-review/1';

function audioBlock(clips, audioSrc) {
  if (clips.length === 0) return '<p class="noclip">אין הקלטה לפריט הזה</p>';
  return clips
    .map((c, i) => {
      const src = audioSrc(c.key);
      const label = clips.length > 1 ? (i === 0 ? 'לגבר' : 'לאישה') : '';
      if (!src) return `<p class="noclip">אין הקלטה${label ? ` (${label})` : ''}</p>`;
      return `<div class="clip">${label ? `<span class="who">${label}</span>` : ''}<audio controls preload="none" src="${esc(src)}"></audio></div>`;
    })
    .join('');
}

function card(c, i, audioSrc) {
  const forms = c.byGender?.m && c.byGender?.f
    ? `<div class="ar" lang="ar" dir="rtl">${esc(c.byGender.m.ar)} <span class="sep">·</span> ${esc(c.byGender.f.ar)}</div><div class="tr">${esc(c.byGender.m.heTranslit)} · ${esc(c.byGender.f.heTranslit)}</div>`
    : `<div class="ar" lang="ar" dir="rtl">${esc(c.ar)}</div><div class="tr">${esc(c.heTranslit)}</div>`;
  const examples = c.examples.length
    ? `<details class="ex"><summary>במשפטים מהקורס</summary><ul>${c.examples
        .map((e) => `<li><span class="ar small" lang="ar" dir="rtl">${esc(e.ar)}</span> <span class="tr">${esc(e.heTranslit)}</span>${audioSrc(e.key) ? ` <audio controls preload="none" src="${esc(audioSrc(e.key))}"></audio>` : ''}</li>`)
        .join('')}</ul></details>`
    : '';
  const hear = c.hearAlso.length
    ? `<p class="hear">הקורס מציין שאפשר לשמוע גם: ${c.hearAlso.map((h) => `<span lang="ar" dir="rtl">${esc(h.ar)}</span>`).join(', ')}</p>`
    : '';
  return `<section class="card" data-id="${esc(c.id)}" id="c-${i + 1}">
  <div class="head"><span class="n">${i + 1}</span><span class="meaning">${esc(c.he.join(' / '))}</span></div>
  ${audioBlock(c.audio, audioSrc)}
  <div class="text">${forms}${hear}</div>
  ${examples}
  <div class="marks" role="group" aria-label="תשובה">
    <button type="button" data-mark="ok">תקין</button>
    <button type="button" data-mark="fix">לתקן</button>
    <button type="button" data-mark="unsure">לא בטוח</button>
  </div>
  <label class="note">איך אתם אומרים את זה, או מה לא נשמע טוב (לא חובה)<textarea rows="2"></textarea></label>
</section>`;
}

/**
 * @param batch `{ number, cards }` from select.mjs `batches`
 * @param opts `{ audioSrc(key) => string|undefined, total: number of batches, title?: string }`
 */
export function renderPage(batch, opts) {
  const audioSrc = opts.audioSrc ?? (() => undefined);
  const ids = batch.cards.map((c) => c.id);
  const storeKey = `native-review:${batch.number}:${ids.length}:${ids[0] ?? ''}`;
  const title = opts.title ?? `בדיקת ערבית: מנה ${batch.number}`;
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;700&display=swap" rel="stylesheet">
<style>
:root { --bg: #fafaf7; --card: #ffffff; --ink: #1d1d1b; --muted: #6b6b66; --line: #e3e1da; --accent: #1f6f5c; --ok: #2e7d32; --fix: #b3261e; --unsure: #8a6d00; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg: #161614; --card: #22221f; --ink: #ecebe6; --muted: #a3a29b; --line: #3a3934; --accent: #6cc3a8; --ok: #7bc47f; --fix: #f08a82; --unsure: #e0c060; } }
:root[data-theme="dark"] { --bg: #161614; --card: #22221f; --ink: #ecebe6; --muted: #a3a29b; --line: #3a3934; --accent: #6cc3a8; --ok: #7bc47f; --fix: #f08a82; --unsure: #e0c060; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 Rubik, system-ui, sans-serif; }
main { max-width: 720px; margin: 0 auto; padding: 16px; }
h1 { font-size: 1.4rem; margin: 8px 0; }
.intro, .who-are-you, .done { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px 16px; margin: 12px 0; }
.who-are-you label { display: block; margin: 6px 0; }
input, textarea { width: 100%; font: inherit; color: inherit; background: var(--bg); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px 16px; margin: 12px 0; }
.card.marked-ok { border-color: var(--ok); } .card.marked-fix { border-color: var(--fix); } .card.marked-unsure { border-color: var(--unsure); }
.head { display: flex; gap: 10px; align-items: baseline; }
.n { color: var(--muted); font-size: .9rem; min-width: 2ch; }
.meaning { font-weight: 700; font-size: 1.1rem; }
.clip { display: flex; gap: 8px; align-items: center; margin: 8px 0; flex-wrap: wrap; }
.who { color: var(--muted); font-size: .9rem; }
audio { max-width: 100%; height: 36px; }
.ar { font-size: 1.6rem; margin-top: 6px; }
.ar.small { font-size: 1.15rem; }
.tr { color: var(--muted); }
.sep { color: var(--muted); }
.noclip, .hear { color: var(--muted); font-size: .9rem; }
details { margin: 6px 0; } summary { cursor: pointer; color: var(--accent); }
.ex ul { padding-inline-start: 18px; margin: 6px 0; } .ex li { margin: 6px 0; }
.marks { display: flex; gap: 8px; margin: 10px 0 6px; flex-wrap: wrap; }
.marks button { flex: 1 1 30%; min-height: 44px; font: inherit; font-weight: 500; border-radius: 10px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); cursor: pointer; }
.marks button[aria-pressed="true"][data-mark="ok"] { background: var(--ok); color: #fff; border-color: var(--ok); }
.marks button[aria-pressed="true"][data-mark="fix"] { background: var(--fix); color: #fff; border-color: var(--fix); }
.marks button[aria-pressed="true"][data-mark="unsure"] { background: var(--unsure); color: #fff; border-color: var(--unsure); }
.note { display: block; color: var(--muted); font-size: .9rem; }
.bar { position: sticky; bottom: 0; background: var(--bg); border-top: 1px solid var(--line); padding: 10px 0; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.bar button { min-height: 44px; padding: 0 14px; font: inherit; border-radius: 10px; border: 1px solid var(--accent); background: var(--accent); color: #fff; cursor: pointer; }
.bar .count { flex: 1; color: var(--muted); }
textarea.out { margin-top: 8px; direction: ltr; font: 12px/1.4 ui-monospace, monospace; }
</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
<div class="intro">
<p>תודה שאתם עוזרים. בכל כרטיס: <b>קודם מקשיבים</b>, ואז בוחרים: <b>תקין</b> (כך אומרים, וזה נשמע טבעי), <b>לתקן</b> (לא אומרים כך, או שההגייה לא נכונה), <b>לא בטוח</b> (תלוי באזור, או שאתם לא יודעים).</p>
<p>הקולות הם קולות ממוחשבים. שאלה אחת לכל כרטיס: האם כך אומרים את זה בערבית המדוברת שלכם? מתחת לקול כתובה המילה בערבית ובתעתיק עברי, ואפשר לפתוח משפטים מהקורס שבהם היא מופיעה. ${batch.cards.length} כרטיסים${opts.total ? `, מנה ${batch.number} מתוך ${opts.total}` : ''}. התשובות נשמרות בדפדפן הזה; בסוף לוחצים "העתקת התשובות" ושולחים.</p>
</div>
<div class="who-are-you">
<label>שם (לא חובה)<input id="r-name" autocomplete="off"></label>
<label>עיר או כפר<input id="r-place" autocomplete="off"></label>
<label>גיל<input id="r-age" inputmode="numeric" autocomplete="off"></label>
<label>עם מי אתם מדברים ערבית ביום-יום<input id="r-daily" autocomplete="off"></label>
</div>
${batch.cards.map((c, i) => card(c, i, audioSrc)).join('\n')}
<div class="bar"><span class="count" id="count"></span><button type="button" id="copy">העתקת התשובות</button><button type="button" id="download">הורדת קובץ</button></div>
<textarea class="out" id="out" rows="6" readonly hidden></textarea>
</main>
<script type="application/json" id="meta">${JSON.stringify({ format: ANSWERS_FORMAT, batch: batch.number, storeKey, ids, keys: Object.fromEntries(batch.cards.map((c) => [c.id, c.audio.map((a) => a.key)])) }).replace(/</g, '\\u003c')}</script>
<script>
(function () {
  var meta = JSON.parse(document.getElementById('meta').textContent);
  var state = { reviewer: {}, answers: {} };
  function load() { try { var s = localStorage.getItem(meta.storeKey); if (s) state = JSON.parse(s); } catch (e) {} }
  function save() { try { localStorage.setItem(meta.storeKey, JSON.stringify(state)); } catch (e) {} }
  var fields = { name: 'r-name', place: 'r-place', age: 'r-age', daily: 'r-daily' };
  function count() {
    var n = meta.ids.filter(function (id) { return state.answers[id] && state.answers[id].mark; }).length;
    document.getElementById('count').textContent = 'סומנו ' + n + ' מתוך ' + meta.ids.length;
  }
  function paint(card) {
    var a = state.answers[card.dataset.id] || {};
    card.classList.remove('marked-ok', 'marked-fix', 'marked-unsure');
    if (a.mark) card.classList.add('marked-' + a.mark);
    card.querySelectorAll('[data-mark]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.mark === a.mark)); });
    card.querySelector('textarea').value = a.note || '';
  }
  function exportJson() {
    var answers = meta.ids.map(function (id) { var a = state.answers[id] || {}; return { id: id, keys: meta.keys[id], mark: a.mark || null, note: a.note || '' }; });
    return JSON.stringify({ format: meta.format, batch: meta.batch, exportedAt: new Date().toISOString(), reviewer: state.reviewer, answers: answers }, null, 1);
  }
  load();
  Object.keys(fields).forEach(function (k) {
    var el = document.getElementById(fields[k]);
    el.value = (state.reviewer && state.reviewer[k]) || '';
    el.addEventListener('input', function () { state.reviewer[k] = el.value; save(); });
  });
  document.querySelectorAll('.card').forEach(function (card) {
    paint(card);
    card.querySelectorAll('[data-mark]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = state.answers[card.dataset.id] || (state.answers[card.dataset.id] = {});
        a.mark = a.mark === b.dataset.mark ? null : b.dataset.mark;
        save(); paint(card); count();
      });
    });
    card.querySelector('textarea').addEventListener('input', function (e) {
      var a = state.answers[card.dataset.id] || (state.answers[card.dataset.id] = {});
      a.note = e.target.value; save(); count();
    });
  });
  count();
  document.getElementById('copy').addEventListener('click', function () {
    var out = document.getElementById('out'); out.hidden = false; out.value = exportJson(); out.select();
    try { navigator.clipboard.writeText(out.value); } catch (e) {}
  });
  document.getElementById('download').addEventListener('click', function () {
    var blob = new Blob([exportJson()], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'native-review-' + meta.batch + '.json';
    document.body.appendChild(a); a.click(); a.remove();
  });
})();
</script>
</body>
</html>
`;
}

/**
 * Reads exported answers back: `{ batch, reviewer, counts: {ok, fix, unsure, none}, toFix: [{id, mark, note}] }`
 * (every answer marked fix or unsure, or with a note), for copying into docs/curriculum/decisions.md.
 */
export function summarize(answersJson) {
  const a = typeof answersJson === 'string' ? JSON.parse(answersJson) : answersJson;
  if (a?.format !== ANSWERS_FORMAT) throw new Error(`not a ${ANSWERS_FORMAT} answers file`);
  const counts = { ok: 0, fix: 0, unsure: 0, none: 0 };
  for (const x of a.answers) counts[x.mark ?? 'none'] = (counts[x.mark ?? 'none'] ?? 0) + 1;
  const toFix = a.answers.filter((x) => x.mark === 'fix' || x.mark === 'unsure' || (x.note ?? '').trim()).map((x) => ({ id: x.id, mark: x.mark, note: x.note }));
  return { batch: a.batch, reviewer: a.reviewer ?? {}, counts, toFix };
}
