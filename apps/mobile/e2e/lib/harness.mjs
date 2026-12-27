// Shared parts of the web e2e scripts that play the REAL lesson flow (no window.__E2E_PLAIN__): challenge.web.mjs and
// testout.web.mjs. The retention + challenge engine (ADR 0008) is on, so a lesson may open with warm-up reviews of due
// words and re-present exercises as typing at higher challenge levels; the helpers here answer every exercise correctly
// from the authored course (generated/content/course.json) whatever shape it comes in.
//
//   const web = serveDist(here);                       // static server over dist-web
//   const h = createHarness({ page, course, G, shotsDir, shotPrefix, die });
//   await h.onboard();                                 // name, gender, "start from letters", goal
//   await h.playLesson(lesson); await h.readComplete(lesson.id);
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { isNarration, playNarration, playStory } from './story.mjs';

/**
 * A static server over `<here>/../dist-web` (the single-page app falls back to index.html), with the content packs of
 * `pnpm build-content` (generated/packs) at `/content/`, as the Worker serves them: the web app bundles Section 0/1
 * only and fetches every later unit from there (src/data/packs/store.web.ts).
 */
export function serveDist(here) {
  const webDir = path.resolve(here, '../dist-web');
  const packsDir = path.resolve(here, '../../../generated/packs');
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const content = url.startsWith('/content/');
    const root = content ? packsDir : webDir;
    let f = path.join(root, content ? url.slice('/content/'.length) : url);
    if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
    if (content && !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) f = path.join(webDir, 'index.html');
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.json': 'application/json' };
    res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(0);
  return { server, base: `http://localhost:${server.address().port}/` };
}

export const loadCourse = (here) => JSON.parse(fs.readFileSync(path.resolve(here, '../../../generated/content/course.json'), 'utf8'));
/** As core's `checkpointLesson`: a speak turn with a hintHe is played as a say line (ADR 0021 §4, amended 2026-10-25). */
export const checkpointLinesOf = (unit) => unit.checkpoint.turns.map((l) => (l.speaker === 'user' && l.userTask === 'speak' && l.hintHe ? { ...l, userTask: 'say' } : l));
export const checkpointLessonOf = (unit) => ({ id: 'checkpoint.' + unit.id, exercises: [{ kind: 'dialogue', lines: checkpointLinesOf(unit) }] });

/**
 * The units named by E2E_UNITS (default `fallback`); they must start at the first unit of the path and have no gap.
 * Section 0 (u00 and the reading units r01–r06, first in the bundle) is off a new learner's path, as in course.web.mjs.
 */
export function unitsFromEnv(course, fallback) {
  const only = (process.env.E2E_UNITS || fallback).split(',').map((x) => x.trim()).filter(Boolean);
  const pathUnits = course.units.filter((u) => u.section !== 0);
  const units = pathUnits.filter((u) => only.includes(u.id));
  if (units.length !== only.length || units.some((u, i) => u.id !== pathUnits[i].id)) {
    console.log(`E2E_UNITS must name existing units starting at the first one: got ${only.join(',')}`);
    process.exit(2);
  }
  return units;
}

/** Console errors and uncaught page errors (minus the audio-element noise of the web build), collected in `errs`. */
export function collectErrors(page) {
  const errs = [];
  const noise = /AbortError: The play\(\) request was interrupted/;
  page.on('pageerror', (e) => { if (!noise.test(String(e))) errs.push(String(e)); });
  page.on('console', (m) => { if (m.type() === 'error' && !noise.test(m.text())) errs.push(m.text()); });
  return errs;
}

export function createHarness({ page: p, course, G, shotsDir, shotPrefix, die }) {
  const problems = [];
  const fail = (msg) => { problems.push(msg); console.log('PROBLEM', msg); };

  const pause = (ms = 350) => p.waitForTimeout(ms);
  const shot = (n) => p.screenshot({ path: `${shotsDir}/${shotPrefix}-${n}.png` });
  const sel = (id) => `[data-testid="${id}"]:visible`;
  const visible = async (id) => (await p.locator(sel(id)).count()) > 0;
  const click = async (id) => { const el = p.locator(sel(id)).first(); if (id === 'continue' && (await p.locator('[data-testid="continue-thumb"]:visible').count())) await el.press('Enter'); /* a swipe when there is an explanation; Enter does the same */ else await el.click({ timeout: 8000 }); await pause(); };
  const rg = (t) => (t.byGender && t.byGender[G]) ? { ...t, ...t.byGender[G] } : t;
  const strip = (s) => s.replace(/[ً-ٰٟ،؟?!.,]/g, '').replace(/\s+/g, ' ').trim();
  const digits = (s) => Number.parseInt(s.replace(/[^\d-]/g, ''), 10);

  // What the run has seen, for the final assertions of the script.
  const state = {
    playedExercises: [], // every authored exercise of the lessons played so far (what a warm-up can be made of)
    warmupSlots: {},     // lesson id -> warm-up showings (a wrong answer shows the slot again at the end of the lesson)
    brute: {},           // screen text -> choices tried so far, for a generated exercise no authored one matches
    wrongWarmups: 0,
    transformed: [],     // "<lesson>#<index> <authored kind> -> typing"
    revealSeen: 0,
    revealTapped: false,
    levelUps: new Set(),
    completed: {},
  };

  // ---- reading the screen -------------------------------------------------------------------------------------------
  async function optionTexts() {
    return p.evaluate(() => [...document.querySelectorAll('[data-testid^="option-"]')]
      .filter((el) => /^option-\d+$/.test(el.getAttribute('data-testid')) && el.offsetParent !== null)
      .map((el) => (el.innerText.split('\n')[0] || '').trim()));
  }
  // A Hebrew option as shown: rich markup unwrapped ({ar:…}, {b:…}) and {m|f} as the learner's form.
  const shownHe = (s) => s.replace(/\{(?:ar|b):([^}]*)\}/g, '$1').replace(/\{([^|}]*)\|([^}]*)\}/g, G === 'f' ? '$2' : '$1');
  const optionText = (o) => (typeof o === 'string' ? shownHe(o) : rg(o).ar);
  // QA-01: the real flow shows choice options in a seeded order, so an option is found on screen by its text.
  const sameOption = (screen, o) => strip(screen) === strip(optionText(o)) || strip(screen).includes(strip(optionText(o)));
  /** Screen index of the authored option `options[answer]`, or undefined when it is not on screen. */
  function screenIndexOf(texts, options, answer) {
    const want = options[answer];
    if (want === undefined) return undefined;
    // The text as written first: options that differ only in a vowel mark (كيفَك / كيفِك, u01.l4) strip to the same text.
    const raw = texts.findIndex((t) => t.trim() === optionText(want).trim());
    const exact = raw >= 0 ? raw : texts.findIndex((t) => strip(t) === strip(optionText(want)));
    const idx = exact >= 0 ? exact : texts.findIndex((t) => sameOption(t, want));
    return idx >= 0 ? idx : undefined;
  }
  /** The answer index of the choice on screen, when exactly one authored exercise (of the lessons played) has these options (in any order). */
  function authoredChoiceAnswer(texts) {
    const hits = state.playedExercises.filter((ex) => Array.isArray(ex.options) && ex.options.length === texts.length
      && ex.options.every((o) => texts.some((t) => strip(optionText(o)) === strip(t))));
    const answers = new Set(hits.map((ex) => screenIndexOf(texts, ex.options, ex.answer)).filter((i) => i !== undefined));
    return answers.size === 1 ? [...answers][0] : undefined;
  }
  /** Clicks the authored right option wherever it is on screen (falls back to its authored index). */
  async function clickOption(options, answer) {
    const idx = screenIndexOf(await optionTexts(), options, answer);
    await click('option-' + (idx ?? answer));
  }
  const lexiconByArabic = (ar) => Object.values(course.lexicon).filter((it) => [it.text, ...(it.text.byGender ? [rg(it.text)] : [])].some((t) => strip(t.ar) === strip(ar)));

  async function typeArabic(ans) {
    const inp = p.getByTestId('typing-input');
    if ((await inp.getAttribute('placeholder')) !== 'הקלדה בערבית') await click('mode-toggle');
    await p.getByTestId('typing-input').fill(ans); await pause(); await click('check');
  }
  async function tiles(text) {
    for (const tok of strip(text).split(/\s+/)) {
      let idx = null;
      for (let k = 0; k < 20 && !idx; k++) { if (k) await pause(300); idx = await p.evaluate((tok) => {
        for (const el of document.querySelectorAll('[data-testid^="tile-"]')) {
          const txt = (el.innerText.split('\n')[0] || '').replace(/[ً-ٰٟ،؟?!.,]/g, '').trim();
          if (txt === tok && el.getAttribute('aria-disabled') !== 'true') return el.getAttribute('data-testid');
        }
        return null;
      }, tok); }
      if (!idx) throw new Error('tile not found: ' + tok);
      await click(idx);
    }
  }
  // Dialogues are paced (one line at a time): tap "הבא" until the learner's control for this line shows up.
  const awaitTask = async (line) => {
    // A `say` line (ADR 0021) offers "לא יודע/ת" before its attempt, spoken or typed.
    const id = line.userTask === 'speak' ? 'self-ok' : line.userTask === 'select' ? 'option-0' : line.userTask === 'say' ? 'dont-know' : 'line-check';
    for (let i = 0; i < 60; i++) {
      if (await visible(id)) break;
      const next = p.locator(sel('dialogue-next')).first();
      if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {});
      await p.waitForTimeout(250);
    }
    await pause(300);
  };
  const verdictOf = () => p.locator('[data-testid^="verdict-"]:visible').first().getAttribute('data-testid', { timeout: 5000 }).catch(() => 'no-verdict');

  // Transliteration fading: a well-known word (stability >= 21 days, setting on auto) shows "הצג תעתיק" instead of it.
  async function noteReveal() {
    const n = await p.locator(sel('translit-reveal')).count();
    if (n === 0) return;
    state.revealSeen++;
    if (state.revealTapped) return;
    state.revealTapped = true;
    await click('translit-reveal');
    if ((await p.locator(sel('translit-reveal')).count()) >= n) fail('tapping "הצג תעתיק" did not reveal the transliteration');
  }

  // ---- warm-up slots (due reviews that play before the lesson's own exercises) ---------------------------------------
  async function solveWarmupSlot(lessonId) {
    state.warmupSlots[lessonId] = (state.warmupSlots[lessonId] ?? 0) + 1;
    await noteReveal();
    const key = await p.evaluate(() => document.body.innerText);
    if (await visible('pair-ar-0')) {
      const n = await p.evaluate(() => document.querySelectorAll('[data-testid^="pair-ar-"]').length);
      for (let i = 0; i < n; i++) { await click('pair-ar-' + i); await click('pair-he-' + i); }
    } else if (await visible('self-ok')) {
      await click('self-ok');
    } else if (await visible('show-answer')) {
      // A generated say_he_to_ar (ADR 0017 §7): reveal the answer, then judge it.
      await click('show-answer'); await click('self-ok');
    } else if (await visible('typing-input')) {
      // A generated type_translit: the Arabic of one lexicon item is shown, type its transliteration.
      const ar = await p.locator('[lang="ar"]:visible').first().innerText();
      const item = lexiconByArabic(ar)[0];
      if (!item) throw new Error('warm-up typing exercise on an unknown word: ' + ar);
      await p.getByTestId('typing-input').fill(rg(item.text).heTranslit); await pause(); await click('check');
    } else if (await visible('option-0')) {
      const texts = await optionTexts();
      let idx = authoredChoiceAnswer(texts);
      if (idx === undefined) { state.brute[key] = (state.brute[key] ?? -1) + 1; idx = state.brute[key] % texts.length; }
      await click('option-' + idx); await click('check');
    } else {
      await shot('warmup-unsupported');
      throw new Error('warm-up slot of a kind the script cannot answer: ' + key.slice(0, 120).replace(/\n/g, ' | '));
    }
    const v = await verdictOf();
    if (v !== 'verdict-correct') state.wrongWarmups++;
    await click('continue');
    if (state.warmupSlots[lessonId] > 12) throw new Error('more than 12 warm-up showings in one lesson');
  }
  // Some control of the lesson on screen: only then is the chip (rendered with the exercise) worth looking for.
  const anySlot = () => p.locator(['continue', 'option-0', 'pair-ar-0', 'self-ok', 'show-answer', 'typing-input', 'tile-0', 'dialogue-next', 'story-start'].map(sel).join(', ')).first().waitFor({ timeout: 10000 });
  const drainWarmups = async (lessonId) => { await anySlot(); while (await visible('warmup-chip')) { await solveWarmupSlot(lessonId); await anySlot(); } };

  // ---- the lesson's own exercises (authored list; a challenge level may have re-presented some of them) --------------
  const promptText = (prompt) => (typeof prompt === 'string' ? course.lexicon[prompt].text : prompt);
  // ADR 0008 §4 (2026-10-20): a long answer (here: more than 5 words, the word half of LONG_ANSWER) is never turned into typing.
  const answerWords = (ar) => ar.replace(/[.,!?؟،:;"()\-–—]/g, ' ').split(/\s+/).filter(Boolean).length;
  const mustKeepSupport = (tag, ar) => { if (answerWords(ar) > 5) throw new Error(`${tag}: a long answer was turned into typing`); };
  // A word is never typed in the lesson that introduces it (core `NewWordTyping`): an authored typing exercise of one is
  // played as tiles or as a choice of the Arabic heard / asked for, or of the meaning of the Arabic shown.
  async function pickedInstead(tag, ar) {
    if (await visible('typing-input')) return false;
    state.transformed.push(tag + ' -> picking');
    if (await visible('tile-0')) await tiles(ar);
    else {
      const texts = await optionTexts();
      const meanings = lexiconByArabic(ar).flatMap((it) => it.he.map(shownHe));
      const at = texts.findIndex((t) => strip(t) === strip(ar) || meanings.includes(t));
      if (at < 0) throw new Error(`${tag}: no option for ${ar} in ${texts.join(' | ')}`);
      await click('option-' + at);
    }
    await click('check');
    return true;
  }
  async function playExercise(lesson, ei, ex) {
    const tag = `${lesson.id}#${ei} ${ex.kind}`;
    await noteReveal();
    switch (ex.kind) {
      case 'intro_card': case 'grammar_tip': case 'tip_card': await click('continue'); return;
      case 'listen_select': case 'read_select': case 'translate_select': case 'what_would_you_say': case 'fill_gap':
        if (await visible('typing-input')) { // translate_select -> type_ar, listen_select -> listen_type
          state.transformed.push(tag + ' -> typing');
          if (ex.kind === 'translate_select') mustKeepSupport(tag, rg(ex.options[ex.answer]).ar);
          await typeArabic(rg(ex.kind === 'translate_select' ? ex.options[ex.answer] : promptText(ex.prompt)).ar);
        } else { await clickOption(ex.options, ex.answer); await click('check'); }
        break;
      case 'tile_build':
        if (await visible('typing-input')) { mustKeepSupport(tag, rg(ex.answer).ar); state.transformed.push(tag + ' -> typing'); await typeArabic(rg(ex.answer).ar); }
        else { await tiles(rg(ex.answer).ar); await click('check'); }
        break;
      case 'tile_build_he': await tiles(ex.answerHe); await click('check'); break;
      case 'type_translit':
        if (await pickedInstead(tag, rg(ex.prompt).ar)) break;
        await p.getByTestId('typing-input').fill(ex.answers[0]); await pause(); await click('check'); break;
      case 'type_ar': case 'listen_type': {
        const ans = ex.kind === 'type_ar' && ex.answersByGender?.[G] ? ex.answersByGender[G][0] : ex.answers[0];
        if (!(await pickedInstead(tag, ans))) await typeArabic(ans);
        break;
      }
      case 'match_pairs': for (let i = 0; i < ex.pairs.length; i++) { await click('pair-ar-' + i); await click('pair-he-' + i); } break;
      case 'speak': case 'speak_respond': await click('self-ok'); break;
      case 'say_he_to_ar':
        // ADR 0017: with speaking off (prefs.micOn) the player turns it into a type_ar; otherwise, with no mic on the web,
        // the answer is revealed ("הצג תשובה") and then judged by the learner ("אמרתי נכון"), as `speak` is.
        if (await visible('typing-input')) { state.transformed.push(tag + ' -> typing'); await typeArabic(rg(ex.target).ar); }
        else { await click('show-answer'); await click('self-ok'); }
        break;
      case 'story': await playStory({ p, ex, click, pause, tiles, rg }); return;
      case 'dialogue':
        if (isNarration(ex)) { await playNarration({ p }); return; }
        for (const line of ex.lines) {
          if (!line.userTask) continue;
          await awaitTask(line);
          if (line.userTask === 'speak') await click('self-ok');
          else if (line.userTask === 'select') await clickOption(line.options, line.answer);
          else if (line.userTask === 'say') {
            // ADR 0021: typed with speaking off (the Arabic), else no mic on the web: reveal, then "אמרתי נכון", as say_he_to_ar.
            if (await p.locator('[data-testid="line-say-typed"]:visible').count()) { const inp = p.getByTestId('typing-input'); if ((await inp.getAttribute('placeholder')) !== 'הקלדה בערבית') await click('mode-toggle'); await p.getByTestId('typing-input').fill(rg(line.text).ar); await pause(); await click('line-check'); }
            else { await click('show-answer'); await click('self-ok'); }
          }
          else { await tiles(rg(line.text).ar); await click('line-check'); }
        }
        // Character lines after the last learner turn still wait for "הבא" before the dialogue is done.
        for (let i = 0; i < 100 && !(await p.locator('[data-testid^="verdict-"]:visible').count()); i++) {
          const next = p.locator(sel('dialogue-next')).first();
          if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {});
          await p.waitForTimeout(400);
        }
        await pause(2500); break;
      default: throw new Error('unhandled ' + ex.kind);
    }
    const v = await verdictOf();
    if (v !== 'verdict-correct') { await shot('fail'); fail(`${tag} graded ${v}`); }
    await click('continue');
  }
  /** Plays a lesson (an authored one or `checkpointLessonOf(unit)`) to its end, answering every exercise correctly. */
  async function playLesson(lesson) {
    await drainWarmups(lesson.id);
    for (const [ei, ex] of lesson.exercises.entries()) {
      try { await playExercise(lesson, ei, ex); }
      catch (e) { await shot('fail'); console.log('FAIL', `${lesson.id}#${ei} ${ex.kind}`, e.message.split('\n')[0]); await die(1); }
    }
    // A warm-up answered wrong comes back at the end of the lesson.
    for (let i = 0; i < 40 && !(await visible('complete-continue')) && !(await visible('complete-checkpoint-title')); i++) {
      if (await visible('warmup-chip')) await solveWarmupSlot(lesson.id); else await pause(300);
    }
    state.playedExercises.push(...lesson.exercises);
  }

  // ---- Lesson Complete ----------------------------------------------------------------------------------------------
  /**
   * Waits for Lesson Complete (the primary action is armed one second after it appears), notes what it shows, and, unless
   * `proceed` is false, taps "סיום".
   */
  async function readComplete(lessonId, { proceed = true } = {}) {
    await p.locator(sel('complete-continue')).first().waitFor({ timeout: 10000 });
    await pause(1300);
    // A path lesson ends on one summary page (LessonSummary): the numbers and "סיום" (`complete-continue`) are all on it.
    let xp; let strengthened;
    if (await visible('complete-xp')) xp = digits(await p.getByTestId('complete-xp').innerText());
    if (await visible('complete-strengthened')) strengthened = digits(await p.getByTestId('complete-strengthened').innerText());
    const ups = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="level-up-"]')]
      .map((el) => el.getAttribute('data-testid')).filter((t) => t !== 'level-up-chips').map((t) => t.slice('level-up-'.length)));
    ups.forEach((s) => state.levelUps.add(`${s}@${lessonId}`));
    state.completed[lessonId] = { xp, strengthened, ups };
    await shot('complete-' + lessonId);
    if (!(xp > 0)) fail(`${lessonId}: Lesson Complete shows ${xp} XP`);
    if (strengthened === undefined) fail(`${lessonId}: Lesson Complete has no "מילים שהתחזקו" stat`);
    if (proceed) { await click('complete-continue'); await pause(800); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {}); }
  }
  /** Opens a path row of the (expanded) current unit on the path tab: `lesson-row-<id>`, a lesson id or `checkpoint-<unit>`. */
  async function openRow(id) {
    const close = p.locator(sel('whats-new-close')).first();
    if (await close.count()) await close.click({ timeout: 2000 }).catch(() => {});
    // A session that closes a level leads to its level end (ADR 0036 §7): close it, back to Today.
    if (await visible('level-end-close')) { await click('level-end-close'); await pause(600); }
    // The rows live on the path tab since the 2026-11 redesign (Today holds Continue and the review).
    if (!(await visible('lesson-row-' + id)) && (await visible('tab-path'))) { await click('tab-path'); await pause(600); }
    await p.locator(sel('lesson-row-' + id)).first().click({ timeout: 8000 }); await pause(1000);
  }

  /** The onboarding of a new learner: name, gender, reads well (u01 first, ADR 0025 §3), 10-minute goal. */
  async function onboard(name = 'בן') {
    await p.getByTestId('name-input').fill(name); await click('onb-next');
    await click('gender-' + G); await click('onb-next');
    await click('reading-good'); await click('onb-next');
    await click('goal-10'); await click('onb-skip-reminder'); await pause(1500);
  }

  return { problems, fail, pause, shot, sel, visible, click, rg, strip, digits, state, typeArabic, tiles, verdictOf, playExercise, playLesson, readComplete, openRow, onboard };
}
