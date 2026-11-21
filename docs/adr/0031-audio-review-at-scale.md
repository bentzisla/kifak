# ADR 0031 · Audio review at scale: Ben hears the risk and half of the rest

- Status: **accepted** (Ben, 2026-11-14, project thread "Compare Duolingo's Italian B2 course to Kifak", on the proposal of the same day: "דגימה של 50 מעדיף, ותחזיר שימוש בgemini. נשאיר את זה כך אלא אם יהיו יותר מדי דיווחים על שגיאות ואז כל מה שלא נשמע באוזן יצטרך לעבור אישור בכל זאת"). "50" is read as 50% (the proposal offered 20%). The numbers of §2 and §5 that he did not name are this ADR's proposal; he confirms them by merging it.
- Amends: [ADR 0015](0015-elevenlabs-audio.md) §4 and §5b (every clip heard by Ben before it ships): a new clip may ship unheard under §2. Everything else in ADR 0015 stands: no new Azure clip, no device voice, a take is still generated and applied through `tools/tts-eleven`.
- ADR 0016: serves goal 1 (more listening and building for the learner; the price is a small share of wrong clips, bounded by §5).

## Context

ADR 0015 makes Ben's ear the gate for every clip: he picks a take for each new or changed clip key. The manifest has 4,197 keys. [ADR 0028](0028-volume-input-and-pace-to-b2.md) roughly doubles the lessons of Sections 5–7 and adds long stories and new sentence combinations: several thousand more clips. Ben, 2026-11-14: "אני מוגבל ביכולת שלי להאזין לכמויות עצומות של חומר חדש, ואם לא ימצא לזה פתרון אז זו תהיה בעיה".

What is known about error rates: in the blind test on u17 (39 lines) Eleven v4 with plain spelling had 1 bad clip (3%) plus 4 where an ambiguous spelling took the wrong form (ADR 0015 §1). An automatic check by speech recognition passed wrong clips at a perfect score in the Sofelia trial, so a machine cannot replace the ear; it can only sort.

## Decision

### 1. Reuse first

Input and build lessons (ADR 0028 §1) are written, where they can be, from lines that already have a shipped clip: a line with the text, transliteration and speaker of an existing line needs no take. A tool lists, for a unit being written, every such line of the units before it by speaker. From u27 each character has its own voice, so reuse works within a character.

### 2. Which new clips Ben hears

- **Always heard** (he picks the take, as today): the intro clip of every new lexicon item; a line with a word that has a row in `tools/tts-eleven/respell.json` (a word a model already got wrong once) or a word that has no heard clip in that voice yet; every line of a checkpoint; every clip Gemini flags (§3); every clip a learner reported (§5).
- **Sampled:** of a unit's remaining new clips, a random 50%, drawn by the tool with a recorded seed, not chosen by a person or a model. If more than 1 in 20 of the sample is bad, Ben hears the whole unit.
- **Unheard:** the other half ships with take 1. The applied list (`tools/tts-eleven/applied/`) records for every clip how it passed: `heard`, `sampled` or `unheard`, so the unheard ones can always be listed.

The audio gate changes from "a take Ben picked" to "a take Ben picked, or an unheard take of a unit whose sample passed".

### 3. Gemini sorts every take

The second ear (`tools/tts-eleven/gemini.mjs`: a model judges each clip against its text and transliteration) runs on every new take before the sample is drawn, not only after Ben's pass. A flag moves the clip to "always heard". No flag proves nothing: an unflagged clip is still sampled.

### 4. Answers without a clip

A new-combination answer of `say_he_to_ar`, `tile_build` or `type_ar` (ADR 0028 §3) may be shown without audio. The line is marked in content (`audio: none`), so the gate tells it from a missing clip. Used where a clip adds little; a sentence the learner should hear gets a clip under §2.

### 5. Reports, and when this ends

Every line with audio has the report button's "the audio is wrong" (ADR 0011). A reported clip is heard and fixed in the next release.

If reports show too many wrong unheard clips, sampling stops: every unheard clip then goes through Ben's ear, new ones and the ones already shipped. The measure: of the unheard clips shipped, more than 3% confirmed wrong by Ben after a report (counted once at least 100 unheard clips have shipped), or Ben says so. The 3% is the blind test's rate, the share this decision knowingly accepts.

### 6. Faster listening

The marking page (`tools/tts-eleven/page.mjs mark`) gets a continuous mode: a unit's takes play one after another, grouped by voice, with one key to mark a bad one, so a clean unit of 150 clips is about ten minutes.

### 7. A second listener, when there is one

A native speaker who hears new clips with the same page takes over the sample and the unheard half, and answers what Ben's ear cannot: whether the accent is Palestinian (SRC-07). Nobody is available today (ADR 0024).

## Consequences

- Some wrong clips reach learners: at the blind test's rate about 3% of the unheard half, so about 1 or 2 in 100 new clips, less what Gemini catches.
- Units released so far are not affected: their clips were all heard.
- Nothing ships unheard until the tooling of §2, §3 and §5 exists (open item I54); until then ADR 0015's rule holds as written. Built in 1.10.53 (2026-11-21): `tools/tts-eleven/sample.mjs`, `reuse.mjs`, `page.mjs mark --continuous`, `apply.mjs --sample` and `audio: none`; the flow is in `tools/tts-eleven/README.md`. No unit has gone through it yet.
- CLAUDE.md's audio rule and `tools/tts-eleven/README.md` change with that tooling.
