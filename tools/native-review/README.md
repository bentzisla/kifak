# Native review pages (audio first)

Builds the pages a native reviewer uses to check the course's Arabic (audit 2026-10-25, SRC-10 / SRC-11; [docs/curriculum/sources.md](../../docs/curriculum/sources.md)). One card per lexicon item: the clip the learner hears first, then the Arabic, the Hebrew transliteration and the Hebrew meaning, the "hear also" forms, and up to two lines from the course that use the item. The reviewer marks each card **תקין** (said like this), **לתקן** (not said like this, or wrong sound) or **לא בטוח** (depends on the region, or not sure), and can write how they say it.

The reviewer judges by ear, not by reading Hebrew letters (the old questionnaires asked transcription questions in Hebrew letters and produced weak data, SRC-10).

**No reviewer has been chosen yet (Ben, 2026-10-25).** Do not send a page to anyone until Ben picks the person.

## Order

Items are ranked by importance × exposure, highest first, and cut into batches of 50:

- importance weight: `importance` 1 (everyday core) = 5 … 5 (rare) = 1; a missing importance counts as 3;
- exposure = 1 + the exercises (lessons and checkpoints) that name the item id + the playable lines outside the lexicon that contain the item (a word also matches with the spoken clitics و ب ل, the article and a pronoun suffix: دان matches داني). Frames and grammar items count only the exercises that name them. The match is approximate on purpose: it only orders the review.

`--first` puts chosen ids at the top of batch 1, for example the open questions in [docs/curriculum/decisions.md](../../docs/curriculum/decisions.md) (`--first w.udn,w.hunak,w.mudtarr`).

## Use

Needs `generated/content/course.json` (`pnpm build-content`) and the clips in `apps/mobile/assets/audio/tts`. Output goes to the gitignored `tts-samples/native-review/`.

```bash
node tools/native-review/index.mjs                        # batch 1 -> tts-samples/native-review/batch-01.html (+ order.json)
node tools/native-review/index.mjs --batch 3              # another batch; --size 50 is the default
node tools/native-review/index.mjs --all                  # every batch
node tools/native-review/index.mjs --unit u16             # only items introduced in u16 (comma list or repeat)
node tools/native-review/index.mjs --first w.udn,w.hunak  # these ids open batch 1
node tools/native-review/index.mjs --link                 # copy the mp3s into tts-samples/native-review/audio/ instead of embedding them
node tools/native-review/index.mjs --summarize native-review-1.json   # counts and the cards marked fix / unsure / with a note
node --test tools/native-review                           # tests (also run by `pnpm test`)
```

A page is one self-contained HTML file (the clips are embedded, about 2.5 MB for 50 cards), so it can be opened from disk, sent as a file, or published as a private Artifact. The marks are kept in the browser's localStorage; "העתקת התשובות" shows and copies the answers as JSON and "הורדת קובץ" saves them (`native-review/1` format: batch, reviewer place and age, and per card the id, clip keys, mark and note).

## After a batch

1. `--summarize` the answers file.
2. Every card marked לתקן or לא בטוח, or with a note, becomes a row (or an update of a row) in [docs/curriculum/decisions.md](../../docs/curriculum/decisions.md), with the reviewer's place and the date. A form that changes the whole course needs a second source (sources.md).
3. Content changes go through the normal flow: a new or changed line needs an ElevenLabs take Ben picks (no Azure). `reviewStatus: native_approved` is set only by the reviewer, never by a model.
