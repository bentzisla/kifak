# ADR 0004 · Speech check uses the device's own recognizer first

- Status: **accepted** (Ben, 2026-10-01)
- Amends: [ADR 0003](0003-typing-speech-guided-path.md) §2 (the `stt-proxy` path). Everything else in 0003 still holds.

## Decision
The automatic speech check in `speak` / `speak_respond` (and dialogue speak lines) uses the **speech recognizer built into the device** (Android's system recognizer, iOS Speech framework) through `expo-speech-recognition`. There is no backend and no API key in v1.

- Locale: try `ar-PS`, then other Levantine locales the device offers (`ar-JO`, `ar-LB`, `ar-SY`, `ar-IL`), then generic `ar`. On-device recognition is preferred when the device supports it; otherwise the system service decides (it may use the network).
- Phrase hints: the expected sentence and its accepted variants, where the platform supports contextual strings.
- Scoring is unchanged: the transcript goes through `scoreSpeech` in `packages/core` (02 §5), with no "almost" in speech.
- Amended 2026-10-18 (Ben): a retry is free for the flow but not for the grade. In `speak`, `speak_respond` and dialogue speak lines a recognizer miss is never submitted, and a pass (or "I said it right") after one or more misses is shown as success but graded as NOT first-try: accuracy counts a miss and the items get `hard` (`CheckResult.retried`, docs/screens/lesson-player.md §3 G). `say_he_to_ar` keeps its own rule (ADR 0017 §2 step 4).
- Amended 2026-10-24 (Ben: no start/end sound any more, and the microphone closed too soon): the app, not the recognizer, decides when listening ends. It runs the recognizer in continuous mode where it can (Android 13+, iOS; a service that fails in it gets single-utterance runs for the app session) and stops after 8 s without speech, 1.8 s after the recognized text last changed (the input level only detects the start of speech; amended the same day after 1.9.68 kept listening while the level looked like speech) or 15 s in all, or on a tap; record & compare uses the same window on the recorder's level, relative to the speaking peak. Continuous mode silences Android's own beep, so the app gives its own cues: a soft rising blip played to its end before the microphone opens, a light haptic when it opens, a light haptic and a soft falling blip when it closes; the mic button's halo follows the input level (docs/screens/lesson-player.md §3 G). A run that heard nothing asks the learner to try again; the second one in a row falls back to record & compare.
- Everything in ADR 0003 §2 that protects the learner still applies: "I said it right" always accepts, any failure (no recognizer, no Arabic model, permission denied, error, twice in a row nothing heard) falls back silently to record & compare, and Settings → "Automatic speech check" turns it off.

## Why
It is free, needs no account, key or server, and works offline on many devices. Quality for Hebrew-accented Palestinian Arabic is unknown. Spike S1 now measures the device recognizer first.

## Consequences
- v1 has **no backend at all** again. `stt-proxy` and Google Cloud STT stay a later option, behind a new ADR, if the device recognizer proves too weak.
- `expo-speech-recognition` is a native module, so the app needs a development or release build (not Expo Go). That is already how it is installed.
- On Android the recognizer comes from the device (usually Google's speech services). If the Arabic language pack is missing, the check falls back to record & compare, and the app may suggest downloading it once.
