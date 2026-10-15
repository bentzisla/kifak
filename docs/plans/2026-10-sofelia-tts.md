# Sofelia-TTS trial: what we know and what is still open

Status on 2026-10-14: **ended.** Sections 3 and 8 are **historical, not instructions**: §8 describes a branch and an applied list (`tools/tts-sofelia/applied/`, gone) for clips that no longer play, and §3 a Colab run for a model that was rejected; `tools/tts-sofelia/` was deleted on 2026-10-15 (its `lines.mjs` moved to `tools/tts-eleven/lines.mjs`; the other scripts, the notebook and `wav2mp3.ps1` are gone), so every `tools/tts-sofelia/...` path below is historical. No line plays a Sofelia clip any more: the old u15 story was rewritten and the remaining u15.l5 lines moved to ElevenLabs (`2026-10-elevenlabs-tts.md`). The notes stay for reference. This file records what the trial of a Palestinian open TTS model found, so the work can be picked up later without redoing it. Nothing here is decided; adopting any of it needs an ADR (the audio pipeline is a documented decision in `tools/tts-azure/README.md` and `docs/02-architecture.md`).

## 1. Why we looked

- Ben listened to Samira in u15.l5 and heard MSA, not Palestinian. Her voice was `ar-JO-SanaNeural`.
- Audition of four lines in three Azure voices: `ar-LB-LaylaNeural` sounded closest to Palestinian, "but not perfect at all". Azure has no Palestinian voice.
- Done since: the female voice is `ar-LB-LaylaNeural` for the whole course (1.5.0). The male voice is still `ar-JO-TaimNeural`; nobody has auditioned it against `ar-LB-RamiNeural` / `ar-SY-LaithNeural`.

## 2. The model

- `hamdallah/Sofelia-TTS` on Hugging Face. A fine-tune of `YatharthS/MiraTTS` on a private 400-hour Palestinian speech dataset (the author's claim, not verifiable). Apache 2.0. About 0.5B parameters: a Qwen2-style language model that emits audio tokens, plus the `ncodec` codec. 48 kHz output.
- It clones a voice from a 3-10 second reference clip (no transcript needed).
- It reads **plain Arabic spelling**. The fully vowelled respelling that Azure gets (`phoneticArabicFromTranslit`) comes out badly: 30-90% longer and judged "not good at all". So with this model the audio comes from the authored `ar`, not from `heTranslit`.

## 3. How to run it

- Ben's PC has Intel UHD graphics, so it does not run locally. Use Google Colab with a T4 GPU.
- The MiraTTS package loads the model in `bfloat16` through lmdeploy. On a T4 that returns only token 0 (`!` 1,024 times) and the decoder fails with an ONNX "integer overflow". **Workaround:** load the language model with plain `transformers` in `float32` and use MiraTTS's `TTSCodec` only for `encode` / `format_prompt` / `decode`. The notebook does this.
- Do not install MiraTTS on the PC: it is code from an individual's GitHub repository, and the PC holds the Azure key. Colab is a throwaway machine.
- Files (committed): `tools/tts-sofelia/` (also `apply.mjs`, `wav2mp3.ps1` and `applied/`, see §8)
  - `lines.mjs`: lists every playable utterance of one lesson (plain Arabic, voice gender, Azure clip key) to `tts-samples/sofelia-<lesson>/lines.json`.
  - `sofelia-reliability.ipynb`: the Colab notebook. Uploads `lines.json` and a female and a male reference clip; makes three takes per line; transcribes each with Whisper large-v3; scores it against the text; cuts the clip after its last expected word; downloads `sofelia-reliability.zip`.
  - `reliability-page.mjs`: builds `reliability.html` from the unzipped result (three takes side by side with the Azure clip).
- `tts-samples/` is gitignored. The clips and reports of this trial exist only on Ben's PC, in `tts-samples/samira-u15` and `tts-samples/sofelia-u15l5`.

## 4. What Ben heard (u15.l5, one take per line, reference = Azure clips)

Good:
- Full sentences, male voice: "much better than Azure", questions rise correctly.
- `قهوة` as "'ahwe", ج, ث as t, the assimilated article: right.
- Gendered pairs are distinguishable, also when the only difference is one vowel mark (`بحكيك` / `بحكيكِ`, `نمرتك` / `نمرتكِ`).
- The female voice is the same person from clip to clip. No noise.

Bad:
- **Unfinished frames** (`ابعتلي على`): the model continues with invented, unintelligible speech.
- **Extra sound at the end** of short clips (a mumble after `شوفي`, a clipped extra word after `مع السلامة`).
- **Wrong words** in single takes: `مشغولة` heard as "mahrouly", `هلّق` as "hallah", the end of `مع السلامة` in one line.
- **Female pacing**: half-second waits at every break. The reference was a slowed Azure clip with pauses; the model copies the reference's pacing.
- Very short words can be too fast.

## 5. Reliability run (49 lines x 3 takes, Whisper check, trim)

| | Result |
|---|---|
| Takes generated | 147 of 147 |
| Takes that pass (score >= 0.85 and no extra words) | 122 (83%) |
| Lines where all three takes pass | 32 of 49 |
| Lines where at least one take passes | 47 of 49 |
| 1-2 word lines | 23 of 36 takes pass |
| 3+ word lines | 99 of 111 takes pass |
| Takes with more than 0.3 s trimmed off the end | 88 of 147 (median cut about 0.5 s) |

- The wrong `مشغولة` was a one-off: all three new takes transcribe correctly.
- Failures are real garbling (invented words after `شوف الصورة`, a mangled `كريم بدّو النمرة والصورة`), which is what the check is for.
- Never passed: `ابعتيلي على` (a frame), and `مش هلّق` (Whisper writes "هلا" or "هلك"; the first is probably correct speech in another spelling).

**Not yet verified by ear.** Ben has not listened to the reliability takes. The open listening list (files under `tts-samples/sofelia-u15l5/`):
- Can a pass be trusted, and is the trim clean? `run1/1e41af30d107c17d.wav` (`شوفي`), `run1/3db8c572ec7719ef.wav` (`آه. مع السلامة!`), `run2/61379a82183721ea.wav` (`…مشغولة…`), `run3/0813c4bc11fbe2c7.wav` (almost 1 s trimmed: was `مع السلامة` cut?).
- Are the failures real? `run1/d25fdf75d8a3e50a.raw.wav` and its trimmed `.wav` (`شوف الصورة.`: does trimming alone rescue it?), `run2/56aa75fe4dca9601.raw.wav` (frame), `run2/a99fe8467d9f5e6c.wav`, `run1/68d80e3ac16c8072.wav` (`بعدين` trimmed to 0.6 s).
- Check too strict? `run1/e863dbef99b229a0.wav` ("هلا") against `run3/e863dbef99b229a0.wav` ("هلك").
- Check too lenient? `run1/7a0d60852e989fd1.wav` (`الصبح` heard as "السبع"), `run1/a99fe8467d9f5e6c.wav` ("بدل النظرة" for `بدّو النمرة`, scored 0.89), `run1/69f645147f047431.wav` (`الخطّ` heard as "خطه").
- Pacing: `run1/69f645147f047431.wav` (man, 3.4 s) against `run1/085a6bd25ec84bde.wav` (woman, 5.4 s).

## 6. The proposal so far (not decided)

- Sofelia for lines of three words or more, with generate → Whisper check → trim → retry up to three times.
- Azure for single words, two-word chunks, frames with a blank, and as the fallback when three takes fail.
- On u15.l5 that puts about 35 of 49 lines on Sofelia.

## 7. Still open before switching anything

1. **Real reference voices.** A few seconds each of a Palestinian woman and man at natural speed, with their consent to the voice being cloned for the app. The references set the voice, the pacing and probably some of the accent; so far both were Azure clips.
2. **Ben's listening pass** on section 5's list. It decides whether the Whisper check is trustworthy and where the pass threshold goes (0.85 may be too lenient).
3. **Whisper is trained mostly on MSA.** It "corrects" dialect words (`هلّق`), and a matching transcript does not prove the pronunciation is right. A native speaker should spot-check a sample of passed clips.
4. **Pronunciation control is lost.** Today `heTranslit` forces the course's choices (ق as a glottal stop, ة as -e). With plain spelling the model chooses. If a word comes out wrong consistently there is no way to steer it, except falling back to Azure for that line.
5. **Output is random.** The same text gives a different clip each run. A regenerated course will not be identical, so clips must be committed, not regenerated on demand.
6. **Clip keys.** The app finds a clip by `fnv1a64(voice|ttsText)` (`packages/core/src/tts/ttsKey.ts`), where `ttsText` is the vowelled respelling. A Sofelia clip can simply replace the mp3 of the same key, which needs no app change. A cleaner design (a key from the plain Arabic, a per-clip record of which engine made it) needs the ADR.
7. **mp3 encoding.** Solved: the notebook now also writes each trimmed take as mp3 (24 kHz, 48 kbit/s, mono, like the Azure clips). For wav files that already exist, `tools/tts-sofelia/wav2mp3.ps1` converts one file with the encoder built into Windows (no ffmpeg on Ben's PC).
8. **Scale and cost.** About 2,400 clips for u01-u24; three takes of 49 lines took one Colab session. A full run needs the script to resume after a disconnect and the free T4 quota may not cover it in one go.
9. **Male voice.** Only judged on one take per line so far.
10. **Items that are not speech** (the Arabizi card `3=ع · 7=ح`) are skipped by a regex on Latin letters and digits; they have no Azure clip either.

## 8. Keeping the Sofelia clips in the next versions (interim)

Ben asked (2026-10-10) that the coming versions carry the new audio for now, while the open points in §7 are still open. This is what that takes.

### What exists today

- Branch `sofelia-u15l5-in-app`: `main` plus one commit that replaces 37 mp3 files in `apps/mobile/assets/audio/tts/`. They are the lines of three words or more of u15.l5, each the best of three takes that passed the check, trimmed. The 12 shorter lines of the lesson keep Azure.
- The replaced keys are listed in `tools/tts-sofelia/applied/sofelia-u15l5.json` (key, take, score, voice gender, text). That file is the record of which clips are Sofelia.
- A Sofelia clip replaces the Azure mp3 **of the same key**, so the app, the clip map and the content packs need no change. `pnpm build-content` picks the files up as they are.

### To make every next version carry it

A build only has the Sofelia clips if its checkout has them. Other sessions build from `main`, so as long as the clips are only on the branch, their builds are all Azure, and installing one of them over a trial build puts u15.l5 back on Azure.

- **Merge `sofelia-u15l5-in-app` into `main`.** Done on 2026-10-10 (PR #51, release 1.5.3): every build from `main`, by any session, has the clips, and so does the Worker's audio pack for u15 at the next deploy.
- Until it is merged, a build that should have the clips must be made from that branch after merging `main` into it (`git merge origin/main` on the branch, then build from the branch).

### What silently puts a line back on Azure

The clip key is `fnv1a64(voice|ttsText)`, and `ttsText` comes from `heTranslit`. So:

- **Editing the `heTranslit` (or the voice) of a replaced line** gives it a new key. `pnpm tts:generate` then makes a fresh **Azure** clip for the new key, and `--prune` deletes the Sofelia file under the old key. The line is back on Azure with no warning. After such an edit, generate the line again in Colab and run `apply.mjs`.
- **`pnpm tts:generate -- --revoice-jiim`, `--revoice-pauses`, `--revoice-words` or `--revoice-phrases`** re-synthesize existing keys with Azure and overwrite Sofelia clips that match the flag. Do not run them without restoring the Sofelia clips afterwards (`git checkout` the files listed in `tools/tts-sofelia/applied/*.json`).
- A plain `pnpm tts:generate` (missing clips only) and a plain `--prune` are safe: the replaced keys are still in the manifest and their files exist.
- Changing `phoneticArabicFromTranslit` changes every key. All Sofelia clips would then be orphaned; redo §"To add a lesson" for each applied folder.

### To add a lesson (or redo one)

1. `pnpm build-content`, then `node --experimental-strip-types --no-warnings tools/tts-sofelia/lines.mjs u16.l1` → `tts-samples/sofelia-u16l1/lines.json`.
2. In Colab (T4 GPU) run `tools/tts-sofelia/sofelia-reliability.ipynb`; upload `lines.json` and the female and male reference clips. Use the **same reference clips every time**, or the characters change voice between lessons. The stand-ins used so far are in `tts-samples/sofelia-u15l5/ref-female-layla.mp3` and `ref-male-taim.mp3` (gitignored: keep them, or replace them once with real recordings and then redo every applied lesson).
3. Unzip `sofelia-reliability.zip` into `tts-samples/sofelia-u16l1/`; `node tools/tts-sofelia/reliability-page.mjs tts-samples/sofelia-u16l1` to look at the result.
4. `node tools/tts-sofelia/apply.mjs tts-samples/sofelia-u16l1 --dry`, then without `--dry`. It copies the chosen mp3s over the Azure clips and writes `tools/tts-sofelia/applied/sofelia-u16l1.json`.
5. `pnpm build-content` (must still report 0 missing clips), commit the mp3s and the applied list, build.

A clip is shared by every exercise that plays the same text with the same voice, so replacing a lesson's clips also changes those lines wherever else they appear.

### To go back to Azure

Delete the mp3 files listed in `tools/tts-sofelia/applied/<folder>.json` (or `git checkout <commit before> -- ` those paths), run `pnpm tts:manifest && pnpm tts:generate` to make the Azure clips again, `pnpm build-content`, and remove the applied list.

### Known state of the clips that are in

- Not heard by Ben yet (the list in §5), not heard by a native speaker.
- Both voices are clones of Azure clips, not of real speakers.
- mp3s made on the PC with `wav2mp3.ps1` are about 128 kbit/s at 48 kHz, larger than the Azure clips (about 50 KB against 15-25 KB per line). The notebook's own mp3s match the Azure format.

## 9. Related findings from the same session

- `translitToArabic`: פּ now maps to ب (`واتساب`, not "watsaf").
- Lexicon forms `אַבוּי` and `אַרִיב` (u05, u07) have ב without a dagesh, so Azure may say "avuy" / "ariv". Not fixed.
- A missing clip is silent in the app: the device voice is never used, because it reads MSA.

## 10. Ben's listening pass (2026-10-13)

Ben heard the 16 clips of §5's list, then all 37 in-app clips next to the Azure clips they replaced.

The Whisper check cannot approve a clip:
- Two of the four takes with score 1.0 are wrong: `شوفي` sounds like "shaufi"; `تمام. بحكيك بعد الاجتماع. مع السلامة!` has "bi7kiika" and "salaama" (not -e). Whisper writes the intended word when the vowels are wrong, so a higher threshold does not help.
- The failures it reports are real (the frame, the mangled `كريم بدّو…`), so it is still useful to drop garbage.
- 0.85 is too lenient: `كريم بدّو النمرة والصورة` at 0.89 is bad.
- The trim rescued `شوف الصورة.` but clipped the end of `بعدين` and of one female line slightly.
- `مش هلّق` heard as "هلا" is correct speech; the check is too strict there.

What the model gets wrong repeatedly:
- **ق is often said as q** where the course wants a glottal stop (§7.4, now confirmed by ear).
- `الخطّ` at the end of a line comes out as "khatta" in every take, both voices.
- The female voice is too slow, with long gaps (the reference clip's pacing).

In-app result, 37 lines: 20 stay Sofelia, 12 went back to Azure, 5 are bad in both engines and went back to Azure as the baseline. `tools/tts-sofelia/applied/sofelia-u15l5.json` now lists the 20. Bad in both, to fix in Azure: `ببعت النمرة. وببعت الصورة.`, `شوف الرسالة. النمرة على الواتساب.`, `في دوشة، وما في شبكة.`, `كريم بدّو النمرة والصورة.`, `ابعتلي الصورة على الواتساب.` (all male voice).

Consequence: every Sofelia clip needs a human ear before it ships, so the §6 proposal does not scale to the course as it stands. Not tried yet: real reference voices (§7.1), and feeding the model `ء` where the course reads ق as a glottal stop (`هلّأ` for `هلّق`).
