# Gemini as a second ear

How to use Gemini to check ElevenLabs clips, what it is good for and what not (Ben, 2026-11-07: "save a protocol for
using Gemini to verify, and what it is worth using it for"). The script is [`gemini.mjs`](gemini.mjs); the trial that
measured it is §16 of the [ElevenLabs plan](../../docs/plans/2026-10-elevenlabs-tts.md).

## The rule

**Gemini runs first, Ben hears what ships** (Ben, 2026-11-06: "שקודם יעבור ב-gemini ורק אז יגיע אלי", and in the
CX-03d thread: "לא לשכוח להעביר אצל gemini קודם"). Every new recording goes through Gemini before Ben's listening page:

1. Run both models on all first takes (Steps below).
2. A line both models flag with a trusted claim gets a retake before Ben hears it (`retake.mjs`, the rules in
   `FIXES.md`); if every take of it is flagged, it goes on the page in a separate section with Gemini's reason.
3. Ben's page then holds every line, with Gemini's notes next to the clips it flagged. Every clip still ships only
   after Ben heard it (ADR 0015 §4): Gemini misses about half of what he hears, so it narrows nothing, it only clears
   the faults it can catch before he listens.

**In the sampling flow** ([ADR 0031](../../docs/adr/0031-audio-review-at-scale.md) §3, the README's "sampling flow"): both models run on every first take before the draw, and `sample.mjs plan --flags` puts every flagged line among the always heard. No flag proves nothing: an unflagged clip is still sampled.

## What it is good for

Measured on 1,107 first takes of u18–u29 (121 of Ben's marks), then two blind pages where Ben did not know which clips
Gemini had flagged:

| Gemini says | Trust it? | Evidence |
|---|---|---|
| An extra or MSA ending: kuntu, kana, allahu, ʕidu, taaklin, il-akli | **Yes** | Blind: 8 of 12 confirmed; once named, the rest too |
| A wrong vowel in a word: bi'ader for بقدر, ma'awwal for معقول, sharrafatna, bifakker | **Yes** | Blind: 15 of 18 confirmed |
| A final ة said wrong: il-baaʔi for الباقية, musaʕado | **Yes** | Blind: 2 of 3 |
| ق said q or g | **No** | Blind: 0 of 2 here, and it marked السوق where Ben heard nothing while it missed قال / قلتي |
| A wrong consonant: "ysannmik" for يسلمك, "baroori" for ضروري, "filn" for فيلم | **No** | Blind: 0 of 13; Ben heard 6 once told what to listen for, which may be suggestion |
| Intonation (a question that sounds like a statement) | **No** | 0 of 3 on the full run; it flagged أكلت؟ and missed في أكل؟ |
| Stress | **No** | It never caught one Ben marked |

In numbers: when both models flag a clip with a claim of a trusted kind, about **3 of 4** such clips have a fault Ben
can hear. Most of them are small, the kind that slips past a pass over a whole unit: in the first blind page Ben marked
5 of Gemini's 14 flags, and heard 6 more once their claims were shown.

## When to run it

1. **Every new recording, before Ben's mark page** (the rule above). Expect 5–10 flagged lines in a unit of 150.
2. **A sweep of a released unit**, on the clips in the app (`app` as the clips dir). The full u18–u29 sweep found 51
   flags still in the app; Ben confirmed 42 of them (25 blind, 17 once named) and retook 22 (1.10.11).
3. **Before a pick page,** on the retakes, to spot one that still has the old fault.

Do not use it to skip a listening page, to choose between takes Ben has not heard, or for ق, consonants, intonation or
stress.

## Setup

- `GEMINI_API_KEY`: a Google AI Studio key (aistudio.google.com/apikey) in the user environment on Ben's PC. Never in
  the app or the repo.
- **Paid, Tier 1** (since 2026-11-06; the free tier of 2026-10-24 allowed about 9 requests a day per model). The
  script still sends 20 clips per request (one answer per clip; checked against single-clip requests, the answers
  matched). 96 clips took about 10 minutes per model, with no quota stop.
- Models: `gemini-3.8-flash` and `gemini-3.7-flash` (the defaults). They agree on 95% of clips; asking both and
  keeping only what both flag halves the false alarms. Run 3.8 first and 3.7 with `--after` (Steps). A model can be busy for hours (HTTP 503 "high demand", or no
  answer): the script retries, and a rerun picks up where it stopped.
- **Spending cap** (Ben, 2026-11-07): every request from any worktree is priced into one shared ledger,
  `C:\dev\gemini-spend.jsonl` (next to the repo folders; `GEMINI_SPEND_LEDGER` moves it), at US$ 0.75 per million input
  and 3.75 per million output tokens, thinking counted as output. Before each request `gemini.mjs ask` (and the Python
  scripts in `tools/tts-triage`, through `spend.py`) adds the request's worst case (4,000 thinking tokens) to the ledger's
  total since `GEMINI_SPEND_SINCE` (default 2026-11-06T23:35Z) and stops with exit code 3, "Gemini cap reached: $X of $3;
  ask Ben", past `GEMINI_SPEND_CAP` (default 3). Only Ben raises the cap or moves the start. `gemini.mjs cost [dir ...]`
  prices the per-dir `usage.jsonl` files and prints the ledger's total. Measured: thinking is most of the bill (a 2-clip
  request: 532 input, 144 output, 1,013 thinking tokens).

## Steps

From the repo root, for a unit whose first takes are in `tts-samples/eleven-u33/v4` (the `lines.json` of
`lines.mjs`):

```powershell
node tools/tts-eleven/gemini.mjs ask tts-samples/eleven-u33/lines.json tts-samples/eleven-u33/v4 tts-samples/eleven-u33/gemini --model gemini-3.8-flash
node tools/tts-eleven/gemini.mjs ask tts-samples/eleven-u33/lines.json tts-samples/eleven-u33/v4 tts-samples/eleven-u33/gemini --model gemini-3.7-flash --after gemini-3.8-flash
node tools/tts-eleven/gemini.mjs flags tts-samples/eleven-u33/lines.json tts-samples/eleven-u33/gemini
node tools/tts-eleven/gemini.mjs page tts-samples/eleven-u33/lines.json tts-samples/eleven-u33/v4 tts-samples/eleven-u33/gemini tts-samples/eleven-u33/gemini.html
```

- **The second model hears only what the first flagged** (`--after gemini-3.8-flash`): a flag needs both models, so
  asking 3.7 about the lines 3.8 passed cannot change the result, and it costs about a tenth of a second full run.
- Every request's `usageMetadata` (tokens in and out) goes to `<out dir>/usage.jsonl`, one JSON line per request, and
  `ask` prints the tokens of each request; that is the record of what a run cost.
- `ask` caches one answer per clip in `<out dir>/<model>/<key>.json`; when the daily quota runs out it says so and
  stops; rerun the same command the next day (`--wait` sleeps until Google's retry time instead). `--keys k1,k2` asks
  about some lines only (for example only the ones Ben did not mark).
- `flags` lists the lines both models flagged (problem ≥ 0.5) with at least one trusted claim, and writes
  `flags.json`. A line one model has not answered yet cannot be flagged: `flags` and `page` warn how many are missing. `--all` adds flags whose only claims are of untrusted kinds; leave it off.
- `page` is the claims page: each flagged clip with what Gemini says it heard under it, a "לאט" button, a
  "עכשיו אני שומע את זה" toggle and a summary Ben pastes back.

Then, for the lines Ben hears: retakes with a new spelling (`retake.mjs`, the rules in `FIXES.md` and `respell.json`),
`page.mjs pick`, `apply.mjs`, and a row in `respell.json` (a word) or `FIXES.md` (a rule) for each fix he picks.

## Testing a new model or prompt

Before trusting another model or a changed prompt, repeat the blind check: a `page.mjs mark` page of its flags mixed
with as many clips it judged clean (same units, similar length), in random order, without saying which is which, and
an answer key kept apart. Count what Ben marks in each group, then show him the flags he passed with their claims.
That is how the table above was made (`tts-samples/gemini-blind1.html`, `gemini-blind2.html`, and the claims pages
`gemini-claims1.html`, `gemini-claims2.html`).

## What did not work

A local phoneme recognizer (wav2vec2 XLSR-53 espeak, run on the CPU) with forced alignment against the heTranslit,
compared word by word with the same word in other clips: hearing the most suspect 40% of a unit would have caught only
about 65% of Ben's marks, too noisy to be useful on its own (2026-10-24). Its score added to Gemini's helped a little
(top 40% held 76% of the marks), not enough to be worth a 1.3 GB model and a Python setup.
