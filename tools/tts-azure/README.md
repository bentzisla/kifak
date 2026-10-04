# Azure TTS audio (pre-generated, bundled, offline)

All Arabic audio is synthesized once with Azure neural TTS (`ar-JO-TaimNeural` male, `ar-JO-SanaNeural` female) from the
dialect respelling of `heTranslit`, committed as mp3s, and bundled in the app. The Jordanian voice reads ج as a hard g
and its phoneme set cannot say j, so any word containing ج is spoken by `ar-LB-RamiNeural` / `ar-LB-LaylaNeural`.
The other words stay Jordanian. A missing clip stays silent: the device
voice reads Arabic as Modern Standard Arabic and is never used. The Azure key lives only on the owner's PC
(`AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`).

On the PC, after content changes:

1. `git pull`
2. `pnpm build-content`
3. `pnpm tts:manifest`   (no key needed; lists every utterance -> `manifest.json`)
4. `pnpm tts:generate`   (needs the key; makes only the missing mp3s, ~15 requests/min; add `-- --prune` to delete stale ones; `-- --revoice-jiim` rebuilds every clip that contains ج)
5. commit `apps/mobile/assets/audio/tts/*.mp3` + `apps/mobile/src/features/audio/ttsAssets.ts` (+ `manifest.json`)

Notes: the key = first 16 hex of FNV-1a-64 over `voice|ttsText` (`packages/core/src/tts/ttsKey.ts`, shared with the app).
Changing `phoneticArabicFromTranslit` (or any `heTranslit`) changes `ttsText` → new keys; old mp3s become orphans until
you re-run steps 3–4 with `-- --prune`. Until the new mp3 exists the app stays silent for that line.
`manifest.mjs` needs Node >= 22.6 (runs the shared TypeScript via `--experimental-strip-types`); `generate.mjs` needs Node >= 18.
`ttsAssets.ts` is generated from the mp3s actually present; both scripts rewrite it. `samples.mjs` is the separate voice audition.
