# Sofelia-TTS trial: what we know and what is still open

Status on 2026-10-10: **experiment, nothing shipped.** The app plays Azure neural-TTS clips. This file records what the trial of a Palestinian open TTS model found, so the work can be picked up later without redoing it. Nothing here is decided; adopting any of it needs an ADR (the audio pipeline is a documented decision in `tools/tts-azure/README.md` and `docs/02-architecture.md`).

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
- Files (committed): `tools/tts-sofelia/`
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
7. **mp3 encoding.** The notebook writes wav. The app's clip map is built from `*.mp3` only, and Ben's PC has no ffmpeg. Add the wav → mp3 step to the notebook (Colab has ffmpeg) before any in-app trial.
8. **Scale and cost.** About 2,400 clips for u01-u24; three takes of 49 lines took one Colab session. A full run needs the script to resume after a disconnect and the free T4 quota may not cover it in one go.
9. **Male voice.** Only judged on one take per line so far.
10. **Items that are not speech** (the Arabizi card `3=ع · 7=ح`) are skipped by a regex on Latin letters and digits; they have no Azure clip either.

## 8. Related findings from the same session

- `translitToArabic`: פּ now maps to ب (`واتساب`, not "watsaf").
- Lexicon forms `אַבוּי` and `אַרִיב` (u05, u07) have ב without a dagesh, so Azure may say "avuy" / "ariv". Not fixed.
- A missing clip is silent in the app: the device voice is never used, because it reads MSA.
