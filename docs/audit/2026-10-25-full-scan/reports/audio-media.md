# Audio & media audit (AUD-)

Scope: tools/tts-azure, tools/tts-eleven (+applied, voices.json, respell.json, tests), tools/char-art, tools/phone-build, tools/tts-triage (untracked), tts-samples/, apps/mobile/assets audio + sfx, generated/content/app-tts-assets.ts, features/audio clip lookup.

**Baseline:** origin/main 095d2684 (1.9.80). The local `main` checkout (c78e4bbb, 1.9.66) is 67 commits behind, so every number below comes from the clean, detached build worktree `C:\dev\ArabicLearning-build`, which is exactly origin/main (its `generated/content/course.json` was built at 22:36 on the same commit). Between main and origin/main nothing changed in generate.mjs, eleven-only.mjs, apply/pilot/retake/request/page/lines.mjs, phone-build or char-art, so the line numbers hold on both. NEW/KNOWN tags were checked against `git show origin/main:docs/open-items.md` and docs/plans/2026-10-audit.md.

Read-only scripts (scratchpad): `coverage.mjs` / `coverage2.mjs` (manifest from the course vs the committed manifest, mp3s, applied lists, voices), `feedback-silent.ts` (clip lookup of feedback answers), `loud.py` (loudness per voice, run with the triage venv's Python `-I`). No paid API was called.

## Coverage snapshot (origin/main)

| Measure | Value |
|---|---|
| Manifest rows (walk of the compiled course) | 3,442; the committed `tools/tts-azure/manifest.json` matches exactly (no drift) |
| mp3 files | 3,652 (55.7 MB); `app-tts-assets.ts` lists all 3,652 |
| Silent rows (row with no mp3) | **0** |
| Section 4 gate (u25+: missing or unapplied) | 0 / 0 (`node --test tools/tts-eleven`: 45/45 pass) |
| ElevenLabs clips the course plays | 1,911 (1,960 applied keys, 49 of them stale) |
| Azure clips the course still plays | 1,531 (44%): u01–u16 mostly Azure (except catch-up lessons and a few lists), u20 103 and u24 111 rows, u17–u23 4–8 leftover rows each (KNOWN A3, A5) |
| Orphan mp3s (no manifest row) | **210 files, 4.4 MB** (161 Azure + 49 ElevenLabs) |
| Character voices | the 6 speakers used (abu_samir, judy, karim, samira, umm_samir, narrator) all map in voices.json, none pending; applied rows record the right voice (0 mismatches); no gender mismatch between applied voice and manifest voice |
| New mp3s added since 2026-10-23 that are not in an applied list | 0 (Ben's "nothing ships on Azure" rule is being followed, so far by hand) |

---

## Findings

### AUD-01 · "Correct answer" audio button in the feedback sheet is silent for 53 typing exercises
- **Severity:** high · **Confidence:** high · **NEW**
- **Location:** `apps/mobile/src/features/audio/useArabicAudio.ts` `resolveTarget` (string branch, ~l.103-110 on origin/main); `packages/core/src/engine/answers.ts:587-589` (`checkTyping` returns `answers[0]`, a plain string); `apps/mobile/src/features/lesson/components/FeedbackSheet.tsx:229-234` (`CorrectAnswer` string path, `AudioButton muted={!enabled}`).
- **Evidence:** after a wrong answer or "I don't know" in `type_ar` / `listen_type`, the correct answer is a bare Arabic string. `resolveTarget` maps it to a lexicon item only when the whole string *is* an item; otherwise it keys `voice|<raw ar>` with an empty heTranslit. No manifest row ever has that text (every row's ttsText is the respelling of heTranslit), so nothing plays. `feedback-silent.ts` over the real course: **106 of 186 learner-gender cases (57%) are silent: 78 `listen_type` and 28 `type_ar`**, e.g. u02.l4#10 أنا طالب/ة, u02.l6#11 تعرّفت على كريم, u03.l4#9, u03.l4#13. The button looks active (it is muted only when audio is off). The web e2e checks `__audioTrace` but answers correctly, so it never opens this card.
- **Why it matters:** hearing the right answer right after a mistake is the most useful correction moment (ADR 0016 "usable correction"), and a dead speaker button looks like a bug. For `listen_type` the clip exists: it is `exercise.audio`.
- **Best fix:** give the feedback an ArText. In core, `checkTyping` returns `exercise.audio` for `listen_type` (when it equals `answers[0]` after normalization), and for `type_ar` an ArText for the first answer: the matching lexicon item, the `answersTranslit[0]` pairing, or a new optional authored `answerText`. As a safety net in the app, `CorrectAnswer` mutes or hides the button when `ttsAssets`/the packs have no clip for the key. Add a course test (like `items.test.mjs`): every feedback answer of every exercise resolves to an existing mp3. Trade-off: `type_ar` sentences need a source of heTranslit; the lexicon/answersTranslit route covers most, and the rest get the hidden button. Effort S-M.

### AUD-02 · "Nothing new ships on Azure" is not built into the tools; the documented routine still makes Azure clips
- **Severity:** high · **Confidence:** high · **NEW** (the rule is in ADR 0015 §1b on origin/main and in Ben's 2026-10-23 instruction; the tools only enforce u25+)
- **Location:** `tools/tts-azure/eleven-only.mjs:181` (`ELEVEN_ONLY_FROM_UNIT = 25`), `:239-262` (`planGenerate` puts every missing row below u25 in `synthesize`); `tools/tts-azure/generate.mjs:121-156`; `tools/tts-azure/README.md` ("Elsewhere Azure stays the fallback and the first clip of every new line"; steps 1-5 "On the PC, after content changes" run `pnpm tts:generate`); `tools/tts-eleven/apply.mjs:12,177` ("excluded … keep their Azure clip").
- **Evidence:** origin/main ADR 0015 §1b says a new key "needs an ElevenLabs take Ben approves like any new line (nothing new ships on Azure)". But `pnpm tts:generate` still fills any missing u01–u24 key with Azure, and no test fails when it does: the gate covers u25+, `items.test` covers lexicon items, the dialogue test checks only that an mp3 exists. Today no Azure mp3 has been added since 10-23 (checked against git history), but only because agents and Ben remember the rule.
- **Why it matters:** an agent following the tts-azure README after a content edit (the D10 تاكل→توكل change alone touches about 100 lines) would ship Azure clips Ben hears as literary or MSA, and nothing would flag them.
- **Best fix:** encode the rule.
  - (1) Freeze today's Azure keys in `tools/tts-azure/azure-legacy.json` (about 1,531).
  - (2) `generate.mjs` makes no new key unless `--allow-azure` is passed. The default run only reports what is waiting for ElevenLabs.
  - (3) One gate test: every manifest key with an mp3 is either in an applied list or in the legacy list. The legacy list may only shrink.
  - (4) Fix the READMEs, the apply.mjs messages and CLAUDE.md ("Azure is the fallback").

  Trade-off: a new line stays silent until Ben approves a take, which the "never silent" test of AUD-05 then turns into a visible red test instead of a quiet Azure fill. Effort S.

### AUD-03 · 210 orphan mp3s (4.4 MB, 8% of the audio) ship in every APK and web build and are never pruned
- **Severity:** medium · **Confidence:** high · **NEW**
- **Location:** `tools/build-packs/src/app-bundle.ts:71-77` (`full` bundles every mp3 present without consulting the manifest); `tools/tts-azure/eleven-only.mjs:265-268` (`pruneList` never deletes an applied key); `generate.mjs:158-164` (prune runs only inside `tts:generate`).
- **Evidence:** 161 Azure orphans (some added 2026-10-03/04/08; the last prune was 6879edf5 on 10-13) and 49 ElevenLabs orphans. The 49 are the same keys as 49 stale rows in applied lists (u15l5 2, u17 4, u18 8, u19 3, u21 3, u22 5, u23 9, plus later ones): content fixes re-keyed those lines, and since applied keys are never pruned their files stay forever. The packs already leave orphans out (3,442 rows), but the app bundle has 3,652. With the no-Azure rule nobody runs `tts:generate`, so `--prune` will never run again.
- **Why it matters:** dead weight in the APK and the web bundle grows with every text fix. Stale applied rows also make "is this key ElevenLabs?" answers lie (AUD-08).
- **Best fix:**
  - (a) In `appClipKeys`, `full` bundles only `present ∩ manifest keys`: a one-line change, safe because an orphan cannot be reached (keys come from content).
  - (b) A standalone `tools/tts-eleven/prune.mjs` with no Azure key: it removes applied rows whose key left the manifest (git history keeps the record) and then deletes orphan mp3s.
  - (c) The test of AUD-08: every applied key is in the manifest.

  Effort S.

### AUD-04 · Loudness differs by up to 7.5 dB between voices, also within one story
- **Severity:** medium · **Confidence:** medium-high (40-clip samples per voice, active-speech RMS)
- **Location:** clips in `apps/mobile/assets/audio/tts/`; `tools/tts-eleven/apply.mjs` copies takes as they are; `request.mjs` sets no normalization.
- **Evidence** (`loud.py`, mean active-speech RMS / peak):

  | Voice | Speech RMS | Peak |
  |---|---|---|
  | Hadi N | −20.3 dB | −5.3 dB |
  | Azure Taim / Layla / Rami | −20.0 / −19.9 / −20.3 dB | |
  | **Salma** | **−23.5 dB** | −9.5 dB |
  | Leila (Judy) | −23.4 dB | −10.7 dB |
  | Ghaida (narrator) | −19.3 dB | |
  | Um Samir | −18.0 dB | |
  | **Abu Samir** | **−16.0 dB** | −2.1 dB |

  Judy and Abu Samir in one story differ by about 7.4 dB. Every female-addressee and female-speaker line (Salma) is about 3.5 dB quieter than male lines and the Azure clips next to it. Azure clips also carry about 1.0 s of trailing silence against 0.2 s for ElevenLabs, so the pace of a dialogue that mixes the two is uneven.
- **Why it matters:** the learner keeps reaching for the volume; quiet Salma lines are harder to hear in noise, and the women's lines are a big share of the course.
- **Best fix:** normalize gain without re-encoding: an mp3gain-style global-gain change (lossless, no new take, pronunciation untouched, so Ben does not need to listen again) to a target of about −20 dB at apply time, plus a one-off pass over the existing ElevenLabs clips. Alternative with no file changes: build-content writes a per-key gain map and `playBundled` sets the player volume. Optionally trim Azure trailing silence the same way. Effort S-M.

### AUD-05 · No test catches a silent or stale clip outside Section 4
- **Severity:** medium · **Confidence:** high · partly **KNOWN(audit T4: "docs/05's audio-coverage warning missing")**, extended
- **Location:** `tools/build-packs/src/index.ts:61-66` (a missing clip is only a `console.warn`); `tools/build-packs/src/dialogue-audio.test.ts` (dialogue lines; stories checked against manifest.json only); `tools/tts-eleven/items.test.mjs` (lexicon items); `eleven-only.test.mjs` (u25+).
- **Evidence:** in u01–u24 nothing fails when a prompt, option, tip example, `speak_respond` question or new `ArText.speaker` line (§1b) has no mp3. It is silent, and only a build warning says so. A stale committed `manifest.json` (the packs and `APP_BUNDLE=section1` depend on it) is checked only for stories. Today both are clean (0 silent, 0 drift), so this is a missing guard, not a current bug.
- **Why it matters:** "a missing clip is silent" is the design, so the tests are the only safety net, and CI is blocked (E1).
- **Best fix:** one course test in `tools/tts-eleven`, using `buildManifest(course)`:
  - (1) it equals the committed manifest.json;
  - (2) every row has an mp3;
  - (3) every row is applied or in the Azure legacy list (AUD-02);
  - (4) every applied key is a row (AUD-08).

  This replaces piecemeal checks. Effort S.

### AUD-06 · Ben's listening work and paid takes live only in git-ignored folders spread over three worktrees
- **Severity:** medium · **Confidence:** high · **NEW**
- **Location:** `tts-samples/` (gitignored): main checkout 347 MB / 2,979 files; `C:\dev\ArabicLearning-catchup\tts-samples` 38 MB including `catchup-verdicts.json` (Ben's verdicts); `C:\dev\ArabicLearning-s4\tts-samples` 30 MB (u30–u32 first takes and mark pages, open item A4).
- **Evidence:** `apply.mjs` needs `sent.json` / `takes-*.json` from these folders to record what was sent. Marks, notes, rejections and pending picks exist nowhere else. Removing a worktree (`clean_up_worktrees`, `git worktree remove --force`) deletes them.
- **Why it matters:** hours of Ben's listening, and paid ElevenLabs credits, can disappear without a trace. Re-listening is exactly what he asked to avoid ("don't let me listen to everything in vain").
- **Best fix:** commit the small, valuable part: a per-unit `tools/tts-eleven/verdicts/<unit>.json` (key → marked / picked take / rejected / note / text sent). Keep the mp3 takes in one fixed folder outside every worktree (e.g. `C:\dev\tts-takes\<unit>`, pointed to by an env var). Optionally back that folder up, or keep pending takes as Artifact assets the way the catch-up flow does. Effort S.

### AUD-07 · The phone build runs no audio or content gate before building and installing
- **Severity:** medium · **Confidence:** high · **NEW**
- **Location:** `tools/phone-build/phone-build.ps1:78-81` (the content step only), `108-117`.
- **Evidence:** the script builds whatever origin/main holds. CI is blocked (E1), and merges are approved without asking (memory "merge without asking"), so a merge with a silent or unapplied clip, or an Azure fill, goes straight onto the phone and, by the per-release habit, onto the web.
- **Best fix:** a `preflight` step after `content`: `node --test tools/tts-eleven` (about 4 s; it includes the gate and, with AUD-05, full coverage) and stop on failure, with a `-SkipChecks` switch. Effort S.

### AUD-08 · ElevenLabs clip keys depend on the Azure respelling function; nothing pins them
- **Severity:** medium (latent) · **Confidence:** high · **NEW**
- **Location:** `packages/core/src/tts/ttsKey.ts:54-56,80-82` (`ttsKey(voice, phoneticArabicFromTranslit(heTranslit))`); `packages/core/src/tts/translitToArabic.ts`.
- **Evidence:** every ElevenLabs file, including the u25+ ElevenLabs-only units, is named by a hash of the text Azure *would* get. A rule change in `translitToArabic.ts` (an Azure-only concern) re-keys hundreds of the 1,911 ElevenLabs clips at once. The u25+ gate and the items/dialogue tests catch part of that. The other u17–u24 lines (prompts, options, story answers) would go silent, or, worse, be filled by `tts:generate` with Azure. No test asserts that applied keys still exist; the 49 stale rows show the drift already happens one line at a time.
- **Best fix:** a test that every applied key is in the manifest. It fails at once on mass re-keying and forces the AUD-03 cleanup. Add a header comment in `translitToArabic.ts`: "changing output re-keys ElevenLabs clips; run the key test". Longer term, consider keying new ElevenLabs-only units by `voice|ar|heTranslit` (needs a schema bump; not worth it now). Effort S.

### AUD-09 · Listening workflow ergonomics (page.mjs and the paste-back loop)
- **Severity:** medium (owner time) · **Confidence:** high · **NEW**
- **Location:** `tools/tts-eleven/page.mjs:118-137`; README steps 3-7.
- **Evidence:**
  - Marks live in page memory only: a reload or a closed tab loses a half-heard 150-line unit.
  - No keyboard flow or auto-advance: Ben clicks play, then "בעייתי", line after line.
  - The pasted summary ("12. בעייתי | note [key]") is turned by hand into `takes.json`, then into `--take k=t2,...` / `--exclude k,...` command lines for apply. Every unit needs 5 scripts, long argument lists and directory conventions that drifted (`v4` vs `v4-plain`).
- **Best fix:**
  - (1) page.mjs saves state to `localStorage`, keyed by title and key list, and adds keys: Space plays, B marks, J/K move between lines, with auto-play of the next clip.
  - (2) The summary carries a JSON block; `retake.mjs --from-marks <paste>` and `apply.mjs --verdicts <paste>` read it directly.
  - (3) A thin orchestrator `node tools/tts-eleven/unit.mjs u30 <step>` keeps a state file per unit (lines, first takes, marks, retakes, picks, the verdict file of AUD-06) and runs the next step with the house flags.

  Effort M.

### AUD-10 · retake.mjs loses its log on a mid-run failure, and take numbers can overwrite
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `tools/tts-eleven/retake.mjs:243` (next take number = count of existing files + 1), `:246-250` (`process.exit(1)` on the first API error), `:257` (the `takes-<time>.json` log is written only at the end).
- **Evidence:** if a quota or network error ends a run, the takes already made (paid) have no log entry. `apply.mjs:105` then refuses them ("the text sent is unknown"). After a take file is deleted, the count-based number overwrites an existing take Ben may already have picked on a page.
- **Best fix:** write the log after each take (rewrite the run's file each time), number takes as max(n)+1, and on an error log and continue with the next key instead of exiting. Effort S.

### AUD-11 · pilot.mjs keeps first takes whose text has gone stale
- **Severity:** low · **Confidence:** high · **NEW** (the manual workaround is in plan §12 item 1)
- **Location:** `tools/tts-eleven/pilot.mjs:120-121`.
- **Evidence:** an existing mp3 is skipped even when the text the script would send now differs (new respell rows, `--imala`, `--tha` added since). `sent.json` already holds the old text, yet the stale clips go to Ben's page.
- **Best fix:** `--stale` (or the default): compare `textOf(line).text` with `sent[key].text` and remake, or move aside, the ones that differ. Report the count. Effort S.

### AUD-12 · Text options must be repeated identically on three scripts, and `--tha` is undocumented
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `tools/tts-eleven/text.mjs` `textOptions` (origin/main added `--tha`); README "Options" and the pilot.mjs header do not mention `--tha`; `retake.mjs:241` and `apply.mjs:113-115`.
- **Evidence:** the house flags (`--respell tools/tts-eleven/respell.json --qaf --tha --imala`) must be typed on pilot, on retake (lines without an explicit text) and on apply (the recompute path). Leave one out and retake silently sends another spelling. The flags exist only in memory notes.
- **Best fix:** make them the default (a `profile` in voices.json or a small `tools/tts-eleven/config.json`), with `--plain` / `--no-<rule>` to opt out. Document `--tha`. Effort S.

### AUD-13 · tools/tts-triage: uncommitted work, with a 1.1 GB venv inside the workspace
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `tools/tts-triage/` (untracked; its own `.gitignore` ignores `.venv/`, `out/`, `__pycache__/`; the root .gitignore ignores `.venv/` and `out/` too).
- **Evidence:** 10 Python scripts, 1,059 lines (`labels.py`, `recognize.py` wav2vec2, `features.py`, `judge.py` / `judge_batch.py` Gemini, `claims_page.py`, …). This is the code behind plan §16, but it is on no branch: branch `tts-triage` equals main and nothing is committed. `.venv` is 1.12 GB / 37,358 files (torch 2.14 CPU, transformers, librosa); `out/` is 83 MB (logits cache, Gemini answers). There is no requirements file or README. The Gemini key comes from the environment (fine). Also, apps/mobile has no `metro.config.js`, so Expo's monorepo default watches the workspace root and may crawl the venv (as do IDE indexers and Defender, E2).
- **Best fix:** commit the scripts with a short README (purpose, results of plan §16, "second ear after Ben, never instead") and a pinned `requirements.txt`. Keep `.venv/` and `out/` ignored, or move the venv outside the repo (e.g. `C:\dev\venvs\tts-triage`). Effort S.

### AUD-14 · Non-atomic writes; "file exists" counts as done; no mp3 validation
- **Severity:** low · **Confidence:** medium · **NEW**
- **Location:** `tools/tts-azure/generate.mjs:149`, `tools/tts-eleven/pilot.mjs:121,132`, `retake.mjs:252`, `apply.mjs:144-146`.
- **Evidence:** a run killed during a write leaves a truncated mp3 that `presentKeys` / `existsSync` treat as done forever. The gate checks existence only. apply copies the mp3s before it writes the applied list, so a crash in between leaves ElevenLabs files with no row (the gate fails, or they look like Azure).
- **Best fix:** write to `<key>.mp3.tmp` and rename. In apply, write the list first, then the copies, or both through tmp+rename. Have the coverage test flag mp3s under 2 KB or without an MPEG frame header (today the smallest is 5,058 bytes). Effort S.

### AUD-15 · Duplicated audio logic (drift risk is small now)
- **Severity:** low · **Confidence:** high · **NEW** (the key walk itself is shared since audit T9: good)
- **Location:**
  - applied-list reading three times: `eleven-only.mjs:210`, `items.test.mjs:11-16` (with its own `elevenUnits` regex), `apply.mjs:66-69`;
  - the retry loop twice: `generate.mjs:69-96` and `request.mjs:170-195`;
  - `unitOfSource` twice: `eleven-only.mjs:190` and `build-packs/src/packs.ts:96`;
  - voice names and genders twice: `apply.mjs:25` `VOICE_NAMES` vs voices.json, and voices.json `gender` vs `content/characters.yaml`;
  - `lines.mjs:34` infers gender from `clip.voice.includes('Layla')`;
  - the non-speech filter `/[A-Za-z0-9]/` in pilot.mjs and apply.mjs.
- **Best fix:** one `applied.mjs` (load, units, stale keys); move the retry into a shared `tools/lib/retry.mjs`; compare with `TTS_VOICE_FEMALE`; read genders from characters.yaml. Effort S.

### AUD-16 · char-art: one image over budget, no checks or tests
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `tools/char-art/index.mjs:213-218,282`; `apps/mobile/assets/characters/dr_nadia_idle.webp`.
- **Evidence:** `dr_nadia_idle.webp` is 65,232 B, over the 60 KB budget of docs/03 §11.2.4. The script prints KB but never warns. `Math.max(...sizes)` on an empty or all-background image gives `main = -1` and a crash. The path `C:devCharacters` (index.mjs header, CLAUDE.md) has lost its backslashes. There are no tests (acceptable for a manual tool). Total art is 2.5 MB / 90 files.
- **Best fix:** warn, or lower the WebP quality step by step, until under 60 KB; guard the empty case; fix the path. Effort S.

### AUD-17 · An earcon can cut a learning clip
- **Severity:** low · **Confidence:** low (depends on the order of calls on screen) · **NEW**
- **Location:** `apps/mobile/src/features/audio/useArabicAudio.ts` `playEarcon` (origin/main l.226-252: `stopClip()`, then the earcon on the shared player); `listenCues.ts` `cueListenEnd`.
- **Evidence:** the "off" earcon stops whatever clip is playing. If the feedback or the next card auto-plays a clip in the same tick the microphone closes, one cuts the other.
- **Best fix:** play the "off" cue only when no learning clip started after the microphone closed, or queue the clip after the earcon's 110 ms. Check on the phone (I34). Effort S.

### AUD-18 · u15.l5 applied rows have no `model`
- **Severity:** nit · **Confidence:** high · **KNOWN** (plan §12.5: u15.l5 still plays the v3 pilot)
- **Location:** `tools/tts-eleven/applied/eleven-u15l5.json`.
- **Evidence:** 30 rows have no `model` field (eleven_v3).
- **Best fix:** add `"model": "eleven_v3"` until the lesson is redone in v4. Effort XS.

### Context, not new findings
- KNOWN A3 / A5: 1,531 Azure clips still play (u01–u16, u20, u24, the u17–u23 leftovers, story answer lines). With Ben's 2026-10-23 rule they are now debt rather than a fallback, so the move of Sections 0–2 needs a decision and a budget (about 1,500 lines, roughly 20k characters for one take).
- KNOWN N3: unheard respell rows.
- phone-build itself is solid: a PID lock with stale-lock takeover, the fingerprint decides prebuild, versionCode is checked, the app is never uninstalled, and the Gradle daemon is stopped.
- Key computation is shared through `walk.mjs` + core `lineVoices` / `textVoice` (app and tools agree; `lines.test` pins lines.mjs to the manifest).
- The audio lookup's single shared player is good.

---

## Improvement ideas
1. **One audio gate test** (AUD-02/05/08) with four assertions: the manifest is current; every row has an mp3; every row is applied or in a shrinking Azure legacy list; every applied key is a row. Run it in phone-build preflight (AUD-07). It encodes ADR 0015 §1b/§5a and Ben's rule in about 60 lines.
2. **Bundle only reachable clips** (AUD-03 a): −4.4 MB now, and the orphans stop accumulating.
3. **Lossless loudness normalization** at apply (AUD-04): no new listening needed.
4. **A unit orchestrator with committed verdicts** (AUD-06/09/11/12): `unit.mjs u30 next` does lines → pilot (house flags by default, stale detection) → page (persistent marks, keyboard, auto-advance) → ingest the pasted JSON → retake → pick page → apply → prune → gate. Ben's only job stays listening and pasting one block back.
5. **Use Gemini as a pre-sort, not a filter** (plan §16): order the mark page so Gemini-flagged clips come first and with their claims folded under them, and keep full listening (ADR 0015 §4). It reuses `judge_batch.py` once tools/tts-triage is committed.
6. **Step-down rule of ADR 0015 §4** (sample one in five after three units under 5%): first-take rates are recorded in the plan only. A `verdicts/*.json` per unit lets a script compute the rate and say when sampling is allowed.
7. **ElevenLabs request options:** consider `seed` (repeatable retakes for A/B) and `language_code: "ar"` where the model supports it. Try them on the next unit's pilot before adopting.
