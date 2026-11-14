# ADR 0031 · Audio review at scale

- Status: **proposed** (2026-11-14). Ben, the same day: "אני מוגבל ביכולת שלי להאזין לכמויות עצומות של חומר חדש, ואם לא ימצא לזה פתרון אז זו תהיה בעיה". Nothing here is in force until he decides; ADR 0015 stands as written.
- Would amend: [ADR 0015](0015-elevenlabs-audio.md) §4 and §5b (every clip heard by Ben before it ships).
- ADR 0016: serves goal 1 (more listening and building for the learner without lowering what they hear).

## Context

ADR 0015 makes Ben's ear the gate for every clip: he picks a take for each new or changed clip key. The manifest has 4,197 keys. [ADR 0028](0028-volume-input-and-pace-to-b2.md) roughly doubles the lessons of Sections 5–7 and adds long stories and new sentence combinations; at the current rate that is several thousand more clips, each heard at least once.

What is known about error rates: in the blind test on u17 (39 lines) Eleven v4 with plain spelling had 1 bad clip (3%) plus 4 where an ambiguous spelling took the wrong form (ADR 0015 §1). An automatic check by speech recognition passed wrong clips at a perfect score in the Sofelia trial, so a machine cannot replace the ear; it can only sort.

## Options

### 1. Reuse first (no new listening)

Input and build lessons (ADR 0028 §1) are written from lines that already have an approved clip: a story line that is the exact text, transliteration and speaker of an existing line needs no take. A tool lists, for a unit being written, every approved line of the units before it by speaker, so the author composes from them. From u27 each character has its own voice, so reuse works within a character.

Cost: stories are limited to what was already said. It needs no change to ADR 0015 and applies whatever else is decided.

### 2. Listen to the risk, sample the rest

Ben hears every clip that carries risk and a sample of the others:

- **Always heard:** the intro clip of every new lexicon item; any line with a word that has a respelling row (`tools/tts-eleven/respell.json`: a word a model already got wrong once) or a word never heard before in that voice; every line of a checkpoint.
- **Sampled:** of the remaining lines (taught words in new combinations), a random 20% per unit. If more than 1 in 20 of the sample is bad, the whole unit is heard.
- **Sorted first:** the second ear that already exists (`tools/tts-eleven/gemini.mjs`: a model judges each clip against its text and transliteration) runs on every take; a flag moves the clip to "always heard". No flag proves nothing.
- **Caught later:** the learner's report button (ADR 0011) has a one-tap "the audio is wrong" on every line; a reported clip is heard and fixed in the next release.

Cost: some wrong clips reach learners (at the blind test's rate, about 3% of the unheard 80%). The audio gate changes from "a take Ben picked" to "a take Ben picked, or a sampled-in take of a unit whose sample passed".

### 3. Answers without a clip

A new-combination answer of `say_he_to_ar`, `tile_build` or `type_ar` (ADR 0028 §3) may be shown without audio: the learner said or built it, sees the right text, and hears nothing. The line is marked in content (`audio: none`), so the gate tells it from a missing clip.

Cost: the learner does not hear the model answer of exactly the sentences they built themselves. It removes most of the new clips of build lessons.

### 4. A second ear

A native speaker (the teacher, or a paid listener) hears new clips with the same picking page and marks them; Ben hears only the ones marked. It also answers what Ben's ear cannot: whether the accent is Palestinian (SRC-07).

Cost: money and someone's time; nobody is available today (ADR 0024).

### 5. Faster listening

The marking page (`tools/tts-eleven/page.mjs mark`) gets a continuous mode: a unit's takes play one after another, grouped by voice, with one key to mark a bad one, so a clean unit of 150 clips is about ten minutes of listening.

Cost: none to quality; it lowers the time per clip, not the number of clips.

## Recommendation

Options 1, 3 and 5 now, with ADR 0015 unchanged: they remove most of the new listening and lower no bar. Option 2 when a section's new audio is still more than Ben can hear; option 4 when a listener is available.
