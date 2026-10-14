# ElevenLabs (Eleven v3) audio: pilot on u15.l5

Status on 2026-10-14: **pilot shipped for one lesson.** The 30 lines of u15.l5 that still exist on `main` play ElevenLabs clips; the rest of the course is Azure. Switching the course needs an ADR (the audio pipeline is a documented decision in `tools/tts-azure/README.md` and `docs/02-architecture.md`). This follows the Sofelia trial (`2026-10-sofelia-tts.md`), which Ben rejected.

## 1. Setup

- Model `eleven_v3`, plain Arabic spelling (the authored `ar`, not the vowelled respelling Azure gets). Output `mp3_44100_64`: 12-20 KB per line, like the Azure clips.
- Voices from the shared Voice Library, both Levantine (`ar-LB`), same creator, notice period 730 days:
  - male: Hadi N - Calm Customer Care Agent, `IYnFszSKzmym2OstwHS0`
  - female: Salma - Positive, Professional and Warm, `a1KZUXKFVFDOb33I1uqr`
- Ben's account is on a paid plan. Library voices cannot be used through the API on the free plan (402 `paid_plan_required`), and free-plan audio is non-commercial only.
- The key is the Windows user variable `ELEVENLABS_API_KEY` on Ben's PC; it needs the text-to-speech and voices-read permissions. Scripts read it from the process environment, so in a shell started before it was set: `$env:ELEVENLABS_API_KEY = [Environment]::GetEnvironmentVariable('ELEVENLABS_API_KEY','User')`. Never in the app or the repo.
- Tools in `tools/tts-eleven/`: `voices.mjs` (find a voice by name, shows notice period), `pilot.mjs` (one take per line of a `lines.json` from `tools/tts-sofelia/lines.mjs`, resumable), `retake.mjs` (extra takes of chosen lines, optionally with another spelling). The listening pages were one-off scripts; clips and pages live in the gitignored `tts-samples/eleven-u15l5/`.

## 2. Licence (checked 2026-10-13, not legal advice)

- Paid plans include a commercial licence for audio generated during the subscription; apps are named as an allowed use. The licence stays after the subscription ends. Library voices come with a commercial licence for the user.
- Open: ElevenLabs excludes "Beta Services" from the commercial licence, and v3 launched as alpha. Ask their support whether v3 output on a paid plan may be used commercially in an app before shipping it widely.
- A library voice can be withdrawn by its creator; with a notice period, already-saved users can keep generating until it ends, and generated clips stay usable.

## 3. Result (49 lines, Ben by ear)

- Round 1, one take per line: 37 of 49 correct.
- Problems: ة read as -a (`شبكة` as "shabaka", the course wants -e), `بدّي` as "baddi", `بحكيكِ` with the wrong first vowel, `هلّق` with a q once, an end clipped slightly, a full stop read without a pause.
- Round 2/3, 2-4 more takes of the 12 open lines, some respelled: every line got an accepted take. Respelling helps but does not guarantee: `بِدّي` worked in one of two takes, `هلّأ` in both, `شَبَكِه` (fully vowelled) in one of two per line; `...` for a full stop gave a pause.
- Cost: about 1,700 characters for all rounds. Credits charged were below one per character (about 450 for round 1's 1,085 characters).
- The 19 lines of the old u15 story no longer exist on `main` (stories rewrite), so 30 clips went in. They are listed in `tools/tts-eleven/applied/eleven-u15l5.json` (key, voice, take, authored `ar`, the text actually sent).

## 4. Proposed method for the course (for the ADR)

1. One take per line in plain spelling, Hadi N / Salma by voice gender.
2. Ben listens on a page with the Azure clip next to it and marks problems.
3. 2-4 retakes of marked lines, with respelling where the problem is a vowel or ة (`ه` with kasra on the consonant before it for -e, a vowel mark on a misread first syllable, `أ` for a glottal-stop ق).
4. Copy the chosen take over the Azure mp3 of the same key and record it in an applied list.

About 2,400 clips, roughly 35,000 characters for one take each.

## 5. What silently puts a line back on Azure

Same rules as the Sofelia clips (`2026-10-sofelia-tts.md` §8): the key is `fnv1a64(voice|ttsText)` from `heTranslit`, so editing a line's `heTranslit` or voice makes a new key that `pnpm tts:generate` fills with Azure, and `--prune` deletes the ElevenLabs file; the `--revoice-*` flags overwrite existing keys with Azure. After such an edit, generate the line again and copy it in.

## 6. Unit 17 with Eleven v4 (2026-10-14)

- Blind test on u17.l1-l3 (39 lines): v3 plain 38% bad, v3 with Azure's full vowelling 59%, v4 with full vowelling 33%, **v4 plain 3%** plus four lines where an ambiguous word took the wrong form. Full vowelling makes both models slow and formal. ADR 0015 now proposes v4 with plain spelling.
- Words whose plain spelling v4 reads as the wrong form go into `tools/tts-eleven/respell.json` (the word, the `heTranslit` form that triggers it, the spelling to send). `pilot.mjs --model eleven_v4 --text ar --respell tools/tts-eleven/respell.json` applies it; a leading و / ו is handled.
- u17.l4-l6 (57 lines, made with the first two table rows): 8 bad (14%), mostly short past-tense verbs and two lines heard as MSA. With seven new table rows every retake was right except `طبخت غدا. وشربت قهوة.` (still formal).
- **Retakes of the same text in v4 sound almost identical** (Ben: "נשמעים אותו דבר"), unlike v3. A retake helps only with a different spelling.
- Unit result: 93 of 96 lines play ElevenLabs; 3 keep Azure (`هم كتبوا`, `سميرة كتبت رسالة`, `طبخت غدا. وشربت قهوة.`). Listed in `tools/tts-eleven/applied/eleven-u17.json`. Lines that `tools/tts-sofelia/lines.mjs` lists but the app never plays (no Azure clip, not in the TTS manifest) are skipped.
- Cost for the unit, all rounds and variants: about 4,000 characters.
