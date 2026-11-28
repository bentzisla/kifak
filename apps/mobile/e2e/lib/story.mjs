// Plays a `story` exercise (ADR 0014) and a narration `dialogue` (no learner line) for the web e2e scripts. Neither opens a
// feedback sheet: the lesson goes straight on after the last line, so the callers must not wait for a verdict afterwards.
//
//   await playStory({ p, ex, click, pause, tiles, rg });   // "מתחילים", "המשך" through the lines, every check answered right
//   await playNarration({ p });                            // "הבא" until the dialogue is over
//
// The first meaning check of the whole run is answered WRONG first, then right, to exercise the retry path.
// The second story of the run is played by ear and then "ישר לשאלות": only its checks, with the lines hidden.

let triedWrong = false;
let triedPhrase = false;
let shotBuild = false;
let storiesPlayed = 0;

const sel = (id) => `[data-testid="${id}"]:visible`;
const flat = (s) => s.replace(/[ً-ٰٟ،؟?!.,]/g, '').replace(/\s+/g, '');

/** A dialogue with no learner line: the player opens no feedback sheet for it. */
export const isNarration = (ex) => ex.kind === 'dialogue' && !ex.lines.some((l) => l.speaker === 'user' && l.userTask);

export async function playNarration({ p }) {
  for (let i = 0; i < 80; i++) {
    const next = p.locator(sel('dialogue-next')).first();
    if (!(await next.count())) break;
    await next.click({ timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(400);
  }
  await p.waitForTimeout(500);
}

export async function playStory({ p, ex, click, pause, tiles, rg, shot = async () => {} }) {
  const vis = async (id) => (await p.locator(sel(id)).count()) > 0;
  const clickNext = async () => {
    await p.locator(sel('story-next')).first().click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(250);
  };
  const inCheck = (i, id) => p.locator(`[data-testid="story-check-${i}"] [data-testid="${id}"]`).first();
  // QA-01: the real flow shows a meaning check's options in a seeded order: find the authored option by its text
  // ({ar:…}/{b:…} unwrapped, {m|f} as either form, marks and spaces dropped). Falls back to the authored index.
  const heKey = (s, f = false) =>
    s.replace(/\{(?:ar|b):([^}]*)\}/g, '$1').replace(/\{([^|}]*)\|([^}]*)\}/g, f ? '$2' : '$1').replace(/[^\p{L}\p{N}]/gu, '');
  const meaningIndex = async (i, check) => {
    const texts = await p.evaluate(
      (i) => [...document.querySelectorAll(`[data-testid="story-check-${i}"] [data-testid^="story-option-"]`)].map((el) => el.innerText),
      i,
    );
    const right = check.optionsHe[check.answer];
    const wants = [heKey(right), heKey(right, true)];
    const idx = texts.findIndex((t) => wants.includes(heKey(t)));
    return idx >= 0 ? idx : check.answer;
  };

  await p.locator(sel('story-intro')).first().waitFor({ timeout: 8000 });
  const heard = await p.evaluate(() => (window.__audioTrace || []).length);
  await shot('story-1-intro');
  // A `listen` story (ADR 0032): the bottom button plays it with no text, and its next press goes to the questions.
  const listenStory = ex.listen === true;
  const questionsOnly = listenStory || (storiesPlayed++ === 1 && (await p.locator(sel('story-listen-first')).count()) > 0);
  if (questionsOnly) {
    if (listenStory) {
      if (await p.locator(sel('story-listen-first')).count()) throw new Error('listen story: reading or listening again is offered before the first listen');
      await click('story-start');
      await p.locator(sel('story-read-text')).first().waitFor({ timeout: 300000 });
      await shot('story-6-heard');
      await click('story-start');
    } else {
      // The whole pass plays; then "ישר לשאלות" asks only the checks, each under its hidden line.
      await click('story-listen-first');
      await p.locator(sel('story-questions-only')).first().waitFor({ timeout: 180000 });
      await shot('story-6-heard');
      await click('story-questions-only');
    }
    for (const [i, line] of ex.lines.entries()) {
      const check = line.check;
      if (!check) continue;
      for (let k = 0; k < 5 && !(await vis(`story-check-${i}`)); k++) await clickNext();
      await p.locator(sel(`story-check-${i}`)).first().waitFor({ timeout: 5000 });
      const hiddenAt = check.kind === 'reply' ? i - 1 : i;
      // The line a reply answers is already readable when it had a check of its own (answered just before).
      const shownByOwnCheck = check.kind === 'reply' && ex.lines[hiddenAt]?.check !== undefined;
      if (hiddenAt >= 0 && !shownByOwnCheck && !(await vis(`story-hidden-${hiddenAt}`))) throw new Error(`story questions: line ${hiddenAt} is not hidden while check ${i} is open`);
      if (check.kind === 'reply') {
        const want = flat(line.text.ar);
        const idx = await p.evaluate(({ i, want }) => {
          const flat = (s) => s.replace(/[ً-ٰٟ،؟?!.,]/g, '').replace(/\s+/g, '');
          const opts = [...document.querySelectorAll(`[data-testid="story-check-${i}"] [data-testid^="story-option-"]`)];
          return opts.findIndex((el) => flat(el.innerText).includes(want));
        }, { i, want });
        if (idx < 0) throw new Error(`story questions line ${i}: the reply option is not on screen`);
        await inCheck(i, `story-option-${idx}`).click({ timeout: 5000 }); await pause();
      } else if (check.kind === 'meaning') {
        await inCheck(i, `story-option-${await meaningIndex(i, check)}`).click({ timeout: 5000 }); await pause();
      } else {
        await tiles(rg(line.text).ar);
        await click('story-build-check');
      }
      if (await vis(`story-hidden-${i}`)) throw new Error(`story questions: line ${i} stays hidden after its check`);
    }
    await shot('story-7-questions-done');
    for (const [j, line] of ex.lines.entries()) {
      if (!line.check && !ex.lines[j + 1]?.check && (await vis(`story-line-${j}`))) throw new Error(`story questions: line ${j} (no check) is on screen`);
    }
    for (let k = 0; k < 10 && (await vis('story-next')); k++) await clickNext();
    await pause(500);
    return;
  }
  // Listening first (audit PED-04): start the pass; "מתחילים" stops it and the story opens as usual.
  if (await p.locator(sel('story-listen-first')).count()) {
    await click('story-listen-first');
    await p.waitForTimeout(200);
  }
  await click('story-start');
  if ((await p.evaluate(() => (window.__audioTrace || []).length)) < heard) throw new Error('story: audio trace shrank');

  let phraseOpen = false;
  for (const [i, line] of ex.lines.entries()) {
    const check = line.check;
    // Press "המשך" until this line is on screen (a reply check opens in front of its line, and is answered first).
    for (let k = 0; k < 40; k++) {
      if (await vis(`story-line-${i}`)) break;
      if (check?.kind === 'reply' && (await vis(`story-check-${i}`))) break;
      await clickNext();
    }
    // A phrase hint opened on an earlier line is gone once the next line has appeared.
    if (phraseOpen && (await vis('word-gloss'))) throw new Error(`story line ${i}: the phrase hint of line ${i - 1} is still open`);
    phraseOpen = false;
    if (check?.kind === 'reply') {
      await p.locator(sel(`story-check-${i}`)).first().waitFor({ timeout: 5000 });
      const want = flat(line.text.ar);
      const idx = await p.evaluate(({ i, want }) => {
        const flat = (s) => s.replace(/[ً-ٰٟ،؟?!.,]/g, '').replace(/\s+/g, '');
        const opts = [...document.querySelectorAll(`[data-testid="story-check-${i}"] [data-testid^="story-option-"]`)];
        return opts.findIndex((el) => flat(el.innerText).includes(want));
      }, { i, want });
      if (idx < 0) throw new Error(`story line ${i}: the reply option "${line.text.ar}" is not on screen`);
      await inCheck(i, `story-option-${idx}`).click({ timeout: 5000 }); await pause();
      await p.locator(sel(`story-line-${i}`)).first().waitFor({ timeout: 5000 });
    } else if (check?.kind === 'meaning') {
      // The line appears like any other; the check opens on a later press of "המשך" (the first may only stop the clip).
      if (await vis(`story-check-${i}`)) throw new Error(`story line ${i}: the meaning check opened together with its line`);
      for (let k = 0; k < 10 && !(await vis(`story-check-${i}`)); k++) await clickNext();
      await p.locator(sel(`story-check-${i}`)).first().waitFor({ timeout: 5000 });
      if (!triedWrong) await shot('story-2-check-open');
      if (!triedWrong) {
        triedWrong = true;
        const wrong = ((await meaningIndex(i, check)) + 1) % check.optionsHe.length;
        await inCheck(i, `story-option-${wrong}`).click({ timeout: 5000 }); await pause();
        await shot('story-3-after-wrong');
        if (!(await vis(`story-check-note-${i}`))) throw new Error(`story line ${i}: no note after a wrong pick`);
        // The button stays disabled until the right option is picked.
        if (await p.locator('[data-testid="story-next"]:not([aria-disabled="true"]):visible').count()) throw new Error(`story line ${i}: "המשך" enabled while the check is open`);
      }
      await inCheck(i, `story-option-${await meaningIndex(i, check)}`).click({ timeout: 5000 }); await pause();
    } else if (check?.kind === 'build') {
      await p.locator(sel(`story-check-${i}`)).first().waitFor({ timeout: 5000 });
      if (!shotBuild) { shotBuild = true; await shot('story-5-build'); }
      await tiles(rg(line.text).ar);
      await click('story-build-check');
    }
    // Tap a word of the first plain line: its whole phrase shows in the hint row; a second tap closes it.
    if (!triedPhrase && !check && line.speaker !== 'narrator') {
      triedPhrase = true;
      await p.locator(`[data-testid="story-line-${i}"] [data-testid="story-word"]`).first().click({ timeout: 5000 }); await pause();
      const he = await p.locator(sel('word-gloss-he')).first().innerText({ timeout: 3000 }).catch(() => '');
      if (he.trim() !== line.phrases[0].he) throw new Error(`story line ${i}: the hint says "${he}", expected "${line.phrases[0].he}"`);
      await p.locator(`[data-testid="story-line-${i}"] [data-testid="story-word"]`).first().click({ timeout: 5000 }); await pause();
      if (await vis('word-gloss')) throw new Error(`story line ${i}: the hint did not close on a second tap`);
      await p.locator(`[data-testid="story-line-${i}"] [data-testid="story-word"]`).first().click({ timeout: 5000 }); await pause();
      phraseOpen = true;
      await shot('story-4-phrase');
    }
  }
  // After the last line "המשך" ends the story (the first press only stops a clip that is still playing).
  for (let k = 0; k < 10 && (await vis('story-next')); k++) await clickNext();
  await pause(500);
}
