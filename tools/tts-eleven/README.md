# ElevenLabs audio tools (Eleven v4, piloted unit by unit)

Generates Arabic clips with ElevenLabs for the lines of one lesson or unit, so that a person can listen to them (next to the legacy Azure clip, where one exists) and copy the good ones into the app. Method, results per unit, licence and the Ben-by-ear rules are in [`docs/plans/2026-10-elevenlabs-tts.md`](../../docs/plans/2026-10-elevenlabs-tts.md). The scripts write into a folder you name (the gitignored `tts-samples/`); only `apply.mjs` touches the app.

**ElevenLabs clips overwrite Azure files.** A clip that Ben approves is copied over `apps/mobile/assets/audio/tts/<key>.mp3`, the Azure file of the same key, and recorded in `applied/eleven-<unit>.json` (key, gender, voice, model, take, authored `ar`, the text sent). Nothing in the mp3 says which service made it; the applied lists do. `pnpm tts:generate` never revoices or prunes an applied key, and since ADR 0015 §5b (Ben, 2026-10-23: "There's no Azure anymore") makes no Azure clip at all without `--allow-azure` (`tools/tts-azure/README.md`).

**Every unit: no new Azure clip.** The flow below is for any new or changed line in any unit, not only u25+. The Azure clips that remain are frozen in `tools/tts-azure/azure-legacy.json` (it may only shrink; `apply.mjs` removes the keys it applies), and `azure-legacy.test.mjs` fails while a manifest key is neither applied nor legacy, so a changed line is silent and blocks the release until Ben picks a take. `node tools/tts-azure/legacy.mjs` lists those keys.

**Before any pilot or retake, read [`FIXES.md`](FIXES.md)**: every pronunciation problem Ben heard and how it was solved (or that it is still open). Add a row there when Ben picks or rejects a fix.

## The flow (every unit; Section 4 and later, u25+, were never Azure)

Azure makes no clip, so a line without an applied take is silent, and `eleven-only.test.mjs` (run by `pnpm test`) fails while any clip of u25+ has no mp3 or is in no applied list. A unit goes in like this when Ben hears every clip (ADR 0015 §4; a lesson or a small batch still does). A whole new unit may instead go through the sampling flow of [ADR 0031](../../docs/adr/0031-audio-review-at-scale.md), in the next section:

1. `pnpm build-content && pnpm tts:manifest`; `node tools/tts-azure/legacy.mjs` (or `pnpm tts:generate`) reports the keys waiting for ElevenLabs.
2. `node --experimental-strip-types --no-warnings tools/tts-eleven/lines.mjs u25` (the whole unit: lessons, intro cards, stories, grammar tip, checkpoint).
3. `node tools/tts-eleven/pilot.mjs tts-samples/eleven-u25/lines.json tts-samples/eleven-u25/v4 --respell tools/tts-eleven/respell.json --qaf --imala` (voices from `voices.json`, below; `--m` / `--f` override the gender voices only)
4. `node tools/tts-eleven/page.mjs mark tts-samples/eleven-u25/lines.json tts-samples/eleven-u25/v4 tts-samples/eleven-u25/mark.html`; Ben marks the bad lines (each line names its voice, and its speaker in a character-voice unit).
5. `retake.mjs` for the marked lines (new respell rows as needed), then `page.mjs pick`; Ben picks a take per line or rejects it.
6. `node tools/tts-eleven/apply.mjs u25 tts-samples/eleven-u25/lines.json tts-samples/eleven-u25/v4 --takes <retake dir> --take <key>=t2,... --exclude <key>,...`
7. `pnpm build-content` and `node --test tools/tts-eleven`. A rejected line (`--exclude`) keeps the gate red: it needs another take, or a text change. Commit `tools/tts-azure/azure-legacy.json` with the mp3s when `apply.mjs` shrank it.

A key that an earlier unit already has as ElevenLabs is kept (`apply.mjs` names it); a key shared with an earlier unit's Azure clip needs a take like any other line, and the earlier unit then plays it too.

Needs `ELEVENLABS_API_KEY` in the environment (text-to-speech permission; `voices.mjs` also needs voices-read). Never in the app or the repo.

## The sampling flow (ADR 0031: Ben hears the risk and half of the rest)

For a unit too large to hear whole. Ben still hears every risky clip; of the rest a random half is his sample and the other half ships unheard with take 1.

0. While writing the unit: `node --experimental-strip-types --no-warnings tools/tts-eleven/reuse.mjs u34 [--speaker samira] [--min-words 3]` lists every line of the earlier units that has a shipped clip, by voice (§1). A line written with the same text, `heTranslit` and speaker needs no take.
1. Steps 1–3 above: manifest, `lines.mjs`, `pilot.mjs` (a first take of every new line).
2. Gemini on every first take (§3, [`GEMINI.md`](GEMINI.md)): `gemini.mjs ask` with both models, then `gemini.mjs flags`, which writes `flags.json`.
3. `node --experimental-strip-types --no-warnings tools/tts-eleven/sample.mjs plan u34 tts-samples/eleven-u34/lines.json --flags <gemini dir>/flags.json [--reported k1,k2]` sorts the new lines (§2). **Always heard:** the intro clip of a lexicon item, a checkpoint line, a line with a `respell.json` word, a line Gemini flagged, a reported line, and the first line that carries a word with no heard clip in its voice. **Sampled:** a random half (rounded up) of the rest, drawn from a seed the tool picks and records. **Unheard:** the other half. It appends the draw to `samples/eleven-u34.json` and writes `listen.json` and `unheard.json` next to `lines.json`.
4. `node tools/tts-eleven/page.mjs mark tts-samples/eleven-u34/listen.json tts-samples/eleven-u34/v4 <out.html> --continuous`: Ben hears the always-heard lines and the sample, one after another (§6).
5. `node tools/tts-eleven/sample.mjs result u34 --bad k1,k2` (the **sampled** lines he marked; `--clean` for none). More than 1 bad in 20 fails the sample: Ben then hears `unheard.json` too, and those clips are recorded as heard.
6. Retakes and `page.mjs pick` for every marked line, as in the flow above.
7. `node tools/tts-eleven/apply.mjs u34 <lines.json> <clips dir> --sample [--takes <dir> --take ...]`: each row of the applied list records how it passed, `"passed": "heard" | "sampled" | "unheard"` (a row without it was heard, as every clip before ADR 0031). An unheard clip whose sample has no result yet is left out.
8. `pnpm build-content` and `node --test tools/tts-eleven`. Commit `samples/eleven-u34.json` with the applied list.

The gate (`sample.test.mjs`) fails when a `sampled` or `unheard` row has no draw, when the draw's seed does not reproduce its two halves (a draw is never made or edited by hand), and for an unheard row when the draw records no Gemini pass, the sample has no result or failed, or the take is not take 1.

**Reports (§5).** `node tools/tts-eleven/sample.mjs unheard [--keys]` counts the unheard clips shipped and lists them. When a learner reports the audio of an unheard clip and Ben confirms it is wrong: `node tools/tts-eleven/sample.mjs wrong <key>` (recorded in `samples/confirmed-wrong.json`), then a take he picks (`apply.mjs --sample --take <key>=t<n>` records it as heard). Past 3% confirmed wrong, counted from 100 unheard clips shipped, the gate fails while any clip is still unheard: sampling stops and Ben hears them all.

**An answer without a clip (§4).** A `tile_build` answer or a `say_he_to_ar` target of a new combination may carry `audio: none` in the content: the clip walk skips it (no manifest row, nothing for the gate to miss), and the player shows no speaker for it. The validator rejects the mark anywhere else.

## Character voices (u27 and later, ADR 0015 §1a)

A unit with `characterVoices: true` (u27–u32, and every later unit) gives each character its own voice, so two women or two men in a story no longer sound like one person. Its dialogue, story and checkpoint lines (story `reply` options and the narrator included) have clip keys `char:<id>|…`, and their `lines.json` rows carry `speaker`. `voices.json` maps each speaker to an ElevenLabs voice (`defaults` m / f are Hadi N and Salma for every other line). `pilot.mjs` and `retake.mjs` take each line's voice from it, so one run covers the whole unit; a speaker marked `"pending": true` (a character whose voice Ben has not chosen yet; none on 2026-10-23) is skipped and listed at the end, `--allow-pending` makes it with the gender voice for a try-out, and `apply.mjs` still leaves it out (and any take made in another voice than the map names) unless `--allow-pending`. To give a pending character a voice: set its `id` and `name` in `voices.json`, remove `pending`, rerun pilot (it only makes the missing clips). Changing a character's voice later means new takes of its lines (apply refuses the old ones). The u27 flow is the one above with `u27` for `u25`; no `--m` / `--f` needed.

## Scripts

| Script | What it does |
|---|---|
| `voices.mjs <name> [...]` | Looks up voices by name in the account and in the shared Voice Library (voice id, notice period, free-plan use). |
| `lines.mjs <lesson or unit id>` | Lists every utterance of a lesson (`u15.l5`) or of a whole unit (`u17`) with its clip key to `tts-samples/eleven-<id>/lines.json`. It uses the same walk as `tools/tts-azure/manifest.mjs` (`tools/tts-azure/walk.mjs`), so the keys are the ones the app plays (male ج dialogue voices and stories included). A lesson brings the intro-card clips of the items it introduces; a unit also its grammar tip and checkpoint, and lists exactly the manifest rows with a source in that unit (`lines.test.mjs`; before 2026-10-20 the grammar tip and checkpoint were missed). Run as `node --experimental-strip-types --no-warnings tools/tts-eleven/lines.mjs u17.l1`. |
| `pilot.mjs <lines.json> <out dir> [--m <voice id>] [--f <voice id>]` | One take per line, in the voice `voice-map.mjs` gives it (the speaker's from `voices.json`, else `--m` / `--f` or the defaults; a pending speaker skipped unless `--allow-pending`; `--voices <file>` for another map), of a `lines.json` (made by `tools/tts-eleven/lines.mjs <lesson or unit>` after `pnpm build-content`) to `<out dir>/<key>.mp3`, and per key the text sent, model and voice to `<out dir>/sent.json`. Existing files are skipped, so a rerun resumes. Lines with Latin letters or digits are not speech and are skipped. Ends by listing the clips that used an unheard respelling. |
| `retake.mjs <lines.json> <takes.json> <out dir> [--m <voice id>] [--f <voice id>]` | Extra takes of chosen lines (voices as `pilot.mjs`) to `<out dir>/<key>.t<n>.mp3`, optionally with another spelling. `takes.json` is `[{ "key", "text"?, "takes"? }]`; `text` is sent instead of the line's own text. Writes a `takes-<time>.json` log (key, take, file, text, model, voice). |
| `reuse.mjs <unit>` (+ `reuse.test.mjs`) | ADR 0031 §1: the lines of the units before `<unit>` that have a shipped clip, by voice (a character id, or `m` / `f`), longest first, to `tts-samples/reuse-<unit>.tsv`. Options `--speaker`, `--min-words`, `--out`. |
| `sample.mjs plan` / `result` / `unheard` / `wrong` (+ `sample.test.mjs`) | ADR 0031 §2 and §5: sorts a unit's new lines into always heard, sampled and unheard with a recorded seed, records the sample's result, counts the unheard clips and the confirmed wrong ones. The sampling flow above. |
| `stale.mjs <unit> ...` (+ `stale.test.mjs`) | Before every listening page (Ben, 2026-12-02: an error already solved must not reach him again): the takes of a unit he has not heard (no applied clip, not in `wip-takes/<unit>/heard.json`) whose text would be sent differently today, compared with each take's own options (`opts` in sent.json and the retake logs since 2026-12-02, else the set that reproduces most of its folder). `--write` saves them, with the options to make them, to `wip-takes/<unit>/lines-stale.json`; make those again before the page. Keep `heard.json` up to date with the keys of every page Ben marked. |
| `apply.mjs <unit> <lines.json> <clips dir>` | Copies the accepted takes over `apps/mobile/assets/audio/tts/<key>.mp3` and merges their rows into `applied/eleven-<unit>.json` (a key already there is replaced in place). First takes come from `<clips dir>` (`sent` from its `sent.json`), `--take key=t2,...` picks retakes from `--takes <dir>` (`sent` from its `takes-*.json`), `--exclude key,...` leaves out rejected lines, `--dry-run` writes nothing, `--sample` records how each clip passed from the unit's draws (the sampling flow). A key already in another unit's list is kept unless `--take` names it. A row records the name of the voice actually used (and `speaker`); a character line whose voice is pending, or whose take used another voice than `voices.json` names, is left out unless `--allow-pending`. For a clips dir made before `sent.json` existed, pass the pilot's `--respell`/`--qaf`/`--imala`: `sent` is then recomputed, and is wrong if `respell.json` changed since. Idempotent. |
| `page.mjs mark <lines.json> <clips dir> <out.html>` / `page.mjs pick <lines.json> <takes dir> <out.html> --keys k1,k2` | Builds a self-contained listening page (audio embedded). `mark`: one clip per line, the app's current clip folded under it, a "בעייתי" toggle. `mark --continuous` (ADR 0031 §6): the lines grouped by voice, a bar that plays them one after another, B marks the line that is playing, Space pauses, R plays it again, the arrows step; a clean unit of 150 clips is about ten minutes. `pick`: the takes of each key from `takes-*.json`, with the text sent. Every player has a "לאט" button (0.75 speed). The summary at the bottom is what Ben pastes back. Options `--title`, `--lead`, `--min-take`, and `--back index.html` for a page opened from a list on the phone (a "→ חזרה לרשימה" link at the top). |
| `gemini.mjs ask` / `flags` / `page` (+ `gemini.test.mjs`) | A second ear before Ben's pass (in the sampling flow its flags decide what he always hears): Gemini judges the clips against their text and heTranslit, both models' flags with a trusted claim go to a claims page. It never replaces Ben's listening. Protocol, what it is good for and what not: [`GEMINI.md`](GEMINI.md). Needs `GEMINI_API_KEY`. |
| `text.mjs` (+ `text.test.mjs`) | Not run directly: the text both scripts send for a line (the respelling table, `--qaf`, `--imala`). |
| `voice-map.mjs` + `voices.json` (+ `voice-map.test.mjs`) | Not run directly: the ElevenLabs voice of a line (`voiceForLine`) and the character map (above). |

Voices: Hadi N (male) and Salma (female) for every line that is not a character voice (see the plan, section 1); the characters of u27+ in `voices.json`.

## Options (pilot.mjs and retake.mjs)

- `--model <id>`: default `eleven_v4`. The u15.l5 pilot used `eleven_v3`.
- `--text ar|ttsText`: `ar` (default) sends the authored Arabic; `ttsText` sends the vowelled respelling Azure gets (a `lines.json` entry then needs a `ttsText` field). Plain spelling was far better in v4 (plan, section 6).
- `--respell <file>` (with `--text ar`): replaces a word by its table row's `send` spelling when the line's `heTranslit` contains the row's `heTranslit` word (a leading و / ו is handled). The word counts as the row's when it has the same letters with the same vowels: the order of a letter's marks, the place of a geresh among them, a shin dot, a dagesh, a shva written or left out, and a patah for a qamats do not matter; e stays apart from i and o from u (since 2026-12-14; before, a lesson that wrote מִשְתַאא never met the row of מִשְתַּאא, nor אַאלַת the row of אָאלַת). A row written exactly as the line wins. Use `tools/tts-eleven/respell.json`.
- `--qaf` (with `--text ar`): writes ق as أ in a word whose `heTranslit` word, at the same position, has no ק. The course reads ق as a glottal stop; v4 often says q or g.
- `--imala` (with `--text ar`): writes a final ة as ِهْ (kasra, ه, sukun) when the `heTranslit` word at the same position ends in e (ֶה or ֵה). v4 reads every final ة as -a; the course says -e. Without the sukun (ِه) v4 adds -hu or says -i inside a sentence (u21).

An arrow (←, in comparison tables) is always sent as a comma: v4 reads it as the word for arrow.

`--qaf` and `--imala` only touch a line whose words line up with its `heTranslit` (same word count, and every Arabic word ending in ة opposite a word ending in ה or ת); table rows apply to any line.

## respell.json

A list of rows for words whose plain spelling v4 reads as the wrong form (28 rows on 2026-10-15):

| Field | Meaning |
|---|---|
| `ar` | The Arabic word as authored (without the و prefix). |
| `heTranslit` | The `heTranslit` form of that word that triggers the row (the same Arabic can have several readings): its letters and vowels, see `--respell` above. |
| `send` | The spelling to send instead (usually with short vowels or a sukun on a final ه). |
| `note` | What went wrong and in which unit it was found. |
| `heard` | Optional. `false` marks a **guess** nobody has listened to; `pilot.mjs` ends the run by listing the clips that used such a row so they get a listen first. Delete the field once a clip with it was heard and accepted. |

A new row comes from a bad word Ben names while listening; a retake of the same text in v4 sounds almost identical, so only a different spelling helps.

## Tests

```bash
node --test tools/tts-eleven
```

Covers `text.mjs` (table rows, `--qaf`, `--imala`, `heard: false` reporting), the request retries, `apply.mjs`, the voice map (`voice-map.test.mjs`), character voices on the real course (`character-voices.test.mjs`: no key outside a `characterVoices` unit changes, each character of such a unit has its own voice), `lines.mjs` against the manifest, the rules of `tools/tts-azure/eleven-only.mjs` (what `generate.mjs` may synthesize, revoice or prune), the sampler and its gate on the applied lists (`sample.test.mjs`, ADR 0031), the reuse list (`reuse.test.mjs`), and two checks on the real course (they skip without `generated/content/course.json`): every review item of an ElevenLabs unit plays its ElevenLabs clip (`items.test.mjs`), every clip of u25 or later is an mp3 in an applied list (the Section 4 gate, `eleven-only.test.mjs`), and every clip of the course is applied or a frozen legacy Azure clip, with a legacy list that only shrinks (`azure-legacy.test.mjs`, ADR 0015 §5b). The folder is a workspace package (`@tools/tts-eleven`) with a `test` script, so `pnpm test` (and `pnpm check`) runs it.

**Lines Ben already accepted are not made or shown again.** `pilot.mjs` skips, and `page.mjs mark` leaves out, every line whose key is already in an applied list (the same text in the same voice accepted in this or another unit); `--include-applied` overrides. (Ben, 2026-10-23: 30 lines of u27–u32 were clips he had already approved.)

**-ik (2nd person feminine after a consonant) is always applied** by `text.mjs`: when the heTranslit word ends in hiriq + kaf (מַעִכּ, רַאְיִכּ), the kasra is sent on the letter before the ك and none on the ك (معكِ → معِك, أكلك → أكلِك). v4 reads a final كِ as -aki (literary) and a bare ك as -ak. -ki after a long vowel (يعطيكِ, יַעְטִיכִּ) is left alone (Ben, 2026-10-23, u28).
