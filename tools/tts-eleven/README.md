# ElevenLabs audio tools (Eleven v4, piloted unit by unit)

Generates Arabic clips with ElevenLabs for the lines of one lesson or unit, so that a person can listen to them next to the Azure clip and copy the good ones into the app. Method, results per unit, licence and the Ben-by-ear rules are in [`docs/plans/2026-10-elevenlabs-tts.md`](../../docs/plans/2026-10-elevenlabs-tts.md). The scripts write into a folder you name (the gitignored `tts-samples/`); only `apply.mjs` touches the app.

**ElevenLabs clips overwrite Azure files.** A clip that Ben approves is copied over `apps/mobile/assets/audio/tts/<key>.mp3`, the Azure file of the same key, and recorded in `applied/eleven-<unit>.json` (key, gender, voice, model, take, authored `ar`, the text sent). Nothing in the mp3 says which service made it; the applied lists do. `pnpm tts:generate` never revoices or prunes an applied key, and never makes a clip of u25 or later with Azure (ADR 0015 as amended 2026-10-20; `tools/tts-azure/README.md`).

## Section 4 and later (u25+): ElevenLabs only

Azure makes no clip of these units, so a line without an applied take is silent, and `eleven-only.test.mjs` (run by `pnpm test`) fails while any clip of u25+ has no mp3 or is in no applied list. A unit goes in like this (Ben hears every clip, ADR 0015 §4):

1. `pnpm build-content && pnpm tts:manifest`; `pnpm tts:generate` reports the rows waiting for ElevenLabs.
2. `node --experimental-strip-types --no-warnings tools/tts-eleven/lines.mjs u25` (the whole unit: lessons, intro cards, stories, grammar tip, checkpoint).
3. `node tools/tts-eleven/pilot.mjs tts-samples/eleven-u25/lines.json tts-samples/eleven-u25/v4 --m IYnFszSKzmym2OstwHS0 --f a1KZUXKFVFDOb33I1uqr --respell tools/tts-eleven/respell.json --qaf --imala`
4. `node tools/tts-eleven/page.mjs mark tts-samples/eleven-u25/lines.json tts-samples/eleven-u25/v4 tts-samples/eleven-u25/mark.html`; Ben marks the bad lines.
5. `retake.mjs` for the marked lines (new respell rows as needed), then `page.mjs pick`; Ben picks a take per line or rejects it.
6. `node tools/tts-eleven/apply.mjs u25 tts-samples/eleven-u25/lines.json tts-samples/eleven-u25/v4 --takes <retake dir> --take <key>=t2,... --exclude <key>,...`
7. `pnpm build-content` and `node --test tools/tts-eleven`. A rejected line (`--exclude`) keeps the gate red: it needs another take, or a text change.

A key that an earlier unit already has as ElevenLabs is kept (`apply.mjs` names it); a key shared with an earlier unit's Azure clip needs a take like any other line, and the earlier unit then plays it too.

Needs `ELEVENLABS_API_KEY` in the environment (text-to-speech permission; `voices.mjs` also needs voices-read). Never in the app or the repo.

## Scripts

| Script | What it does |
|---|---|
| `voices.mjs <name> [...]` | Looks up voices by name in the account and in the shared Voice Library (voice id, notice period, free-plan use). |
| `lines.mjs <lesson or unit id>` | Lists every utterance of a lesson (`u15.l5`) or of a whole unit (`u17`) with its clip key to `tts-samples/eleven-<id>/lines.json`. It uses the same walk as `tools/tts-azure/manifest.mjs` (`tools/tts-azure/walk.mjs`), so the keys are the ones the app plays (male ج dialogue voices and stories included). A lesson brings the intro-card clips of the items it introduces; a unit also its grammar tip and checkpoint, and lists exactly the manifest rows with a source in that unit (`lines.test.mjs`; before 2026-10-20 the grammar tip and checkpoint were missed). Run as `node --experimental-strip-types --no-warnings tools/tts-eleven/lines.mjs u17.l1`. |
| `pilot.mjs <lines.json> <out dir> --m <voice id> --f <voice id>` | One take per line of a `lines.json` (made by `tools/tts-eleven/lines.mjs <lesson or unit>` after `pnpm build-content`) to `<out dir>/<key>.mp3`, and per key the text sent, model and voice to `<out dir>/sent.json`. Existing files are skipped, so a rerun resumes. Lines with Latin letters or digits are not speech and are skipped. Ends by listing the clips that used an unheard respelling. |
| `retake.mjs <lines.json> <takes.json> <out dir> --m <voice id> --f <voice id>` | Extra takes of chosen lines to `<out dir>/<key>.t<n>.mp3`, optionally with another spelling. `takes.json` is `[{ "key", "text"?, "takes"? }]`; `text` is sent instead of the line's own text. Writes a `takes-<time>.json` log (key, take, file, text, model, voice). |
| `apply.mjs <unit> <lines.json> <clips dir>` | Copies the accepted takes over `apps/mobile/assets/audio/tts/<key>.mp3` and merges their rows into `applied/eleven-<unit>.json` (a key already there is replaced in place). First takes come from `<clips dir>` (`sent` from its `sent.json`), `--take key=t2,...` picks retakes from `--takes <dir>` (`sent` from its `takes-*.json`), `--exclude key,...` leaves out rejected lines, `--dry-run` writes nothing. A key already in another unit's list is kept unless `--take` names it. For a clips dir made before `sent.json` existed, pass the pilot's `--respell`/`--qaf`/`--imala`: `sent` is then recomputed, and is wrong if `respell.json` changed since. Idempotent. |
| `page.mjs mark <lines.json> <clips dir> <out.html>` / `page.mjs pick <lines.json> <takes dir> <out.html> --keys k1,k2` | Builds a self-contained listening page (audio embedded). `mark`: one clip per line, the app's current clip folded under it, a "בעייתי" toggle. `pick`: the takes of each key from `takes-*.json`, with the text sent. Every player has a "לאט" button (0.75 speed). The summary at the bottom is what Ben pastes back. Options `--title`, `--lead`, `--min-take`. |
| `text.mjs` (+ `text.test.mjs`) | Not run directly: the text both scripts send for a line (the respelling table, `--qaf`, `--imala`). |

Voices used so far: Hadi N (male) and Salma (female), see the plan, section 1.

## Options (pilot.mjs and retake.mjs)

- `--model <id>`: default `eleven_v4`. The u15.l5 pilot used `eleven_v3`.
- `--text ar|ttsText`: `ar` (default) sends the authored Arabic; `ttsText` sends the vowelled respelling Azure gets (a `lines.json` entry then needs a `ttsText` field). Plain spelling was far better in v4 (plan, section 6).
- `--respell <file>` (with `--text ar`): replaces a word by its table row's `send` spelling when the line's `heTranslit` contains the row's `heTranslit` word (a leading و / ו is handled). Use `tools/tts-eleven/respell.json`.
- `--qaf` (with `--text ar`): writes ق as أ in a word whose `heTranslit` word, at the same position, has no ק. The course reads ق as a glottal stop; v4 often says q or g.
- `--imala` (with `--text ar`): writes a final ة as ِهْ (kasra, ه, sukun) when the `heTranslit` word at the same position ends in e (ֶה or ֵה). v4 reads every final ة as -a; the course says -e. Without the sukun (ِه) v4 adds -hu or says -i inside a sentence (u21).

An arrow (←, in comparison tables) is always sent as a comma: v4 reads it as the word for arrow.

`--qaf` and `--imala` only touch a line whose words line up with its `heTranslit` (same word count, and every Arabic word ending in ة opposite a word ending in ה or ת); table rows apply to any line.

## respell.json

A list of rows for words whose plain spelling v4 reads as the wrong form (28 rows on 2026-10-15):

| Field | Meaning |
|---|---|
| `ar` | The Arabic word as authored (without the و prefix). |
| `heTranslit` | The `heTranslit` form of that word that triggers the row (the same Arabic can have several readings). |
| `send` | The spelling to send instead (usually with short vowels or a sukun on a final ه). |
| `note` | What went wrong and in which unit it was found. |
| `heard` | Optional. `false` marks a **guess** nobody has listened to; `pilot.mjs` ends the run by listing the clips that used such a row so they get a listen first. Delete the field once a clip with it was heard and accepted. |

A new row comes from a bad word Ben names while listening; a retake of the same text in v4 sounds almost identical, so only a different spelling helps.

## Tests

```bash
node --test tools/tts-eleven
```

Covers `text.mjs` (table rows, `--qaf`, `--imala`, `heard: false` reporting), the request retries, `apply.mjs`, `lines.mjs` against the manifest, the rules of `tools/tts-azure/eleven-only.mjs` (what `generate.mjs` may synthesize, revoice or prune), and two checks on the real course (they skip without `generated/content/course.json`): every review item of an ElevenLabs unit plays its ElevenLabs clip (`items.test.mjs`), and every clip of u25 or later is an mp3 in an applied list (the Section 4 gate, `eleven-only.test.mjs`). The folder is a workspace package (`@tools/tts-eleven`) with a `test` script, so `pnpm test` (and `pnpm check`) runs it.
