# ADR 0015 · Course audio moves from Azure to ElevenLabs (Eleven v4), one unit at a time, every clip heard before it ships

- Status: **accepted**, amended 2026-10-20 (§5a), 2026-10-23 (§1a, character voices; §5b, no new Azure clip in any unit, written down 2026-10-26) and 2026-10-24 (§1b, the speaker of a text) and 2026-11-21 (§1c, character voices before u27) (Ben, 2026-10-15: "מאשר, תמזג את ה-ADR". Proposed 2026-10-14: "תכתוב את ה-ADR עכשיו", after the u15.l5 pilot; same day: "תתחיל כרגע מסקשן 3 והלאה בלבד, אחרי זה נחזור אחורה אם יהיה צורך"; the model and spelling follow his blind listening test on u17, §1.)
- Amends: [docs/02-architecture.md](../02-architecture.md) (the Audio row: Azure neural TTS) and [tools/tts-azure/README.md](../../tools/tts-azure/README.md) (Azure as the only source of clips). **Not** amended: clips are pre-generated, committed and bundled or packed (ADR 0002, ADR 0007 §4); a missing clip stays silent, the device voice is never used; vendor keys never go in the app; the clip key and the app's clip map.
- Amended by: [ADR 0031](0031-audio-review-at-scale.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).

## Context

Every Arabic line in the course is an Azure neural-TTS clip. Azure has no Palestinian voice; the course uses a Jordanian male and a Lebanese female voice and steers them with a vowelled respelling built from `heTranslit`. Ben hears them as close but not Palestinian ("not perfect at all"), and some lines are wrong in Azure in ways the respelling cannot fix (five u15.l5 lines were bad in both engines).

Replacements tried by ear (notes in `docs/plans/`):

- **Sofelia-TTS** (open model, 2026-10-10 to 13, `2026-10-sofelia-tts.md`): rejected. Single words and unfinished frames come out with invented speech, ق often as q, and the automatic Whisper check passed wrong clips at a perfect score.
- **ElevenLabs Eleven v3** (2026-10-13 to 14, `2026-10-elevenlabs-tts.md`): u15.l5, 37 of 49 lines right in the first take, every other line right after 2-4 more takes. Ben: "much better than Sofelia or Azure". Its 30 surviving lines play in the app since 1.9.1.
- **Blind test on u17.l1-l3** (39 lines, 2026-10-14). Ben marked bad clips without knowing which variant was which:

| Variant | Bad |
|---|---|
| v3, plain spelling | 15 (38%) |
| v3, Azure's fully vowelled respelling | 23 (59%) |
| v4, fully vowelled | 13 (33%) |
| **v4, plain spelling** | **1 (3%)**, plus 4 lines where an ambiguous word took the wrong form |

Full vowelling makes the models slow, formal and sometimes cut off; v4 with plain spelling is right almost everywhere except where the plain spelling itself is ambiguous (`كتبت` is both "katabt" and "katbat"; `هم` is read "hum", the course teaches "humme").

## Decision

### 1. Engine and voices

All course audio is generated with ElevenLabs **`eleven_v4`** from the authored plain Arabic (`ar`, the `byGender` form for the line's voice), output `mp3_44100_64`. Male lines use **Hadi N** (`IYnFszSKzmym2OstwHS0`), female lines **Salma** (`a1KZUXKFVFDOb33I1uqr`), both Levantine library voices. Which lines are male or female does not change (the manifest's voice per line). The u15.l5 clips made with v3 stay until that unit is moved.

### 1a. Character voices from u27 (amendment, 2026-10-23)

Ben, 2026-10-23, after hearing Section 4: "שיחה בין שתי נשים או שני גברים יהיו עם צלילים מתאימים". With two voices by gender, a story of two women (u27: Samira and Judy) or two men (u29: Karim and Abu Samir) sounds like one person talking to herself. Units already released or recorded keep their audio: they are not re-recorded and get no new key.

- **Opt-in per unit.** `characterVoices: true` in `unit.yaml` (docs/05 §2), set on u27–u32; the validator allows it only from u25 on (§5a: a character voice exists only in ElevenLabs) and requires it from u27 on, so every new unit has it.
- **Keys.** In such a unit a line spoken by a character in a `dialogue`, a `story` (its `reply` options included) or the checkpoint is keyed `fnv1a64(char:<characterId>|ttsText)`, a story's narrator line `char:narrator`. Everything else keeps its key and stays shared (intro cards, prompts, options, the learner's own `user` lines in the learner's gender). One function in core (`lineVoices`, `packages/core/src/tts/ttsKey.ts`) decides it for the app (Dialogue, Story; the unit comes from the lesson id) and for `tools/tts-azure/walk.mjs` (manifest and `tools/tts-eleven/lines.mjs`); a manifest or lines row of such a line carries `speaker`. The ج rule (Rami) does not apply to a character voice.
- **Schema.** An older app would key these lines by gender and play nothing, so `CONTENT_SCHEMA_VERSION` and `SUPPORTED_SCHEMA_VERSION` go to 5 (ADR 0007 §4): an older app keeps the packs it has and downloads none until it updates.
- **Voices** (`tools/tts-eleven/voices.json`, Ben's choices of 2026-10-23): samira Salma, karim Hadi N, shir Sara, dr_nadia Haneen, gilad Faris, sawwaq Daoud, majd Bilal A, rana Layla (provisional), abu_samir and umm_samir voices Ben designed himself, judy Leila (ElevenLabs would not design a child's voice), the narrator Ghaida (one female narrator for every story, whatever its characters). A character added later is marked `pending` until Ben chooses its voice: `pilot.mjs`, `retake.mjs` and `apply.mjs` skip a pending speaker's lines unless `--allow-pending`, so none ships by accident. Every other line keeps Hadi N / Salma.

### 1b. The speaker of a text outside a dialogue (amendment, 2026-10-24)

Ben's reports of 2026-10-24 (u01.l6, u02.l6): "a man's voice although Samira speaks". Outside a dialogue or story nothing said who speaks a text, so the gender rule voiced every prompt, question and option with the male voice, and a female-addressee form with the female one: Samira's question was a man's voice, Abu Samir's question to a woman a woman's voice.

- **`ArText.speaker`** (docs/05 §2): a character id, or `m` / `f` for an unnamed man or woman, on a text a character says outside a dialogue or story (a `speak_respond` question, a `listen_*` sentence, a `fill_gap` sentence, a tip example). Its clip is that gender's voice for both learner genders (the addressee form still follows the learner), or, in a `characterVoices` unit, the character's own voice (`char:<id>`, §1a). One function in core (`textVoice`, `packages/core/src/tts/ttsKey.ts`) decides it for the app (`useArabicAudio`; the lesson player gives the unit) and for `tools/tts-azure/walk.mjs`. A text without `speaker` keeps its key.
- **New keys.** A text that gets a `speaker` gets a new key, so its line needs an ElevenLabs take Ben approves like any new line (nothing new ships on Azure).
- **No schema bump.** An older app ignores the field and plays the old key: its bundled clip where it has one, else nothing for that one clip until it updates. A handful of clips does not justify blocking every pack for older apps (§1a did, for whole units).

### 1c. Character voices before u27 too (amendment, 2026-11-21)

Ben's report on u18.l6, 2026-11-19: "הקול של שתי הדמויות זהה. צריך לתקן". Before u27 Samira and Judy (or Karim and Abu Samir) still share the gender voice, so a story of two women sounds like one. Ben, 2026-11-21, on whether this needs a new ADR: no, go ahead now. This replaces the last sentence of §1a's first paragraph ("Units already released or recorded keep their audio") for the units that opt in.

- **Any unit may opt in.** The validator allows `characterVoices: true` on every unit (it still requires it from u27 on). Opting in re-keys that unit's character and narrator lines (`char:<id>`, §1a) and nothing else, so its other clips keep their keys.
- **One unit at a time, with its takes.** A unit is switched on in the same PR as the ElevenLabs takes Ben picked for all its `char:` lines (§4, §5b; ADR 0031 once its tooling exists): until then the lines would be silent and the audio gate fails, so nothing ships half-voiced. First u18 (the reported story), then the other units in path order. About 650 lines in u01–u26 (2026-11-21); the progress is open item A6.
- **No schema bump.** The packs are at schema 7 already, so every app that downloads them plays `char:` keys (schema 5); an older bundled copy of the unit keeps its old clips until the unit's new pack arrives. The old gender clips of re-keyed lines stay wherever another unit still plays them, and an Azure one leaves `azure-legacy.json` once no line uses it.

### 2. Clips keep their keys

A clip keeps the key it has today, `fnv1a64(<Azure voice>|ttsText)`. An ElevenLabs clip is copied over the Azure mp3 of the same key, so the app, the clip map, the content packs and older app versions need no change. Which engine made a clip is recorded outside the app, in `tools/tts-eleven/applied/*.json` (key, voice, model, take, authored `ar`, the text actually sent). A key in no applied list is an Azure clip.

### 3. Pronunciation control: a respelling table, never full vowelling

The model reads plain spelling and chooses its own vowels, so the course's choices (ق as a glottal stop, ة as -e, the vowels of `heTranslit`) are checked by ear. Full vowelling is not used (§Context). A word whose plain spelling the model reads as the wrong form goes into **`tools/tts-eleven/respell.json`**: its plain `ar`, the `heTranslit` form that triggers the rule, the spelling to send (vowel marks on that word only, or the word spelled as said), and a note of what failed. `tools/tts-eleven/pilot.mjs --respell` applies the table to every first take, so a fix found once applies to the rest of the course. The text sent is stored per clip (§2), never written into content. A line no take gets right ~~keeps its Azure clip, which `heTranslit` still controls (`سميرة كتبت رسالة` and `هم كتبوا` in u17.l3 do)~~ is rewritten (§5b); the lines kept on Azure before 2026-10-23 are in the legacy list.

### 4. Every clip is heard before it ships

Ben hears every ElevenLabs clip before it goes in, unit by unit, on a page with the Azure clip next to it, marking only the bad ones; then 2-4 retakes of what he marked, with a respelling when the problem is a word's form. The first-take rejection rate is recorded per unit. **When it stays under 5% for three units in a row, the rule changes to a sample** (one line in five, chosen at random, plus every line with a word not heard before in ElevenLabs); a unit whose sample fails above that rate goes back to full listening.

### 5. Order and the mixed course

Section 3 first (u17–u24), one unit at a time; Sections 0–2 later if needed (Ben, 2026-10-14). Until then the course is mixed, and a word that recurs across units plays one clip everywhere (a clip is shared by key). ~~A new or edited line first gets an Azure clip as today, so it is never silent, and is listed as pending until it gets an ElevenLabs take.~~ Replaced by §5b: a new or edited line gets no Azure clip.

### 5a. From Section 4 on: ElevenLabs only (amendment, 2026-10-20)

Ben, 2026-10-20, when Section 4 was started: "שים לב, 0 שמע מ-Azure, רק שמע מ-Elevenlabs v4". For every unit from u25 on (Section 4 and later) this replaces the "first an Azure clip" rule of §5 and the "keeps its Azure clip" fallback of §3:

- No line of these units is ever synthesized with Azure, not even as a first clip. `tools/tts-azure/generate.mjs` skips their manifest rows and reports them as waiting for ElevenLabs.
- A key such a unit shares with an earlier unit (same text and voice) is ElevenLabs-only too: it gets an ElevenLabs take, which then also plays in the earlier unit.
- A unit is merged only when every clip it plays is an ElevenLabs take listed in an applied list; a test fails otherwise. A line that no spelling gets right is rewritten (another wording of the same meaning), never left on Azure and never silent.
- §4 (Ben hears every clip, marking only the bad ones) still applies.

### 5b. No new Azure clip, in any unit (amendment, 2026-10-23)

Ben, 2026-10-23, after an agent gave Azure first clips to lines a content fix had changed and kept two rejected lines on Azure: "No, no. There's no Azure anymore." §5a now holds for every unit, u01–u24 included, and replaces the Azure rules of §3, §5, §6 and §7.3–4:

- **No key is ever synthesized with Azure again.** A new or changed key (new text, a `heTranslit` edit, a `speaker`, a voice change) gets an ElevenLabs take Ben hears and picks (§4), then `tools/tts-eleven/apply.mjs` records it. Until then the line is silent and a test fails, so it is not released. A line no take gets right is rewritten, never kept on Azure.
- **The Azure clips that exist are legacy.** Their keys are frozen in `tools/tts-azure/azure-legacy.json` (the manifest keys with an mp3 and in no applied list on 2026-10-26). The list may only shrink: a key leaves it when an ElevenLabs take is applied over it (`apply.mjs` removes it) or when it leaves the manifest (`node tools/tts-azure/legacy.mjs` drops it). Revoicing legacy lines with ElevenLabs is welcome, unit by unit, as Ben has time to listen.
- **The gate.** `tools/tts-eleven/azure-legacy.test.mjs` (part of `node --test tools/tts-eleven`, which the phone build runs first) fails when a manifest key is neither in an applied list nor in the legacy list, when a legacy key has no mp3, is applied or left the manifest, and when the list gained a key that `origin/main`'s list does not have.
- **Tools.** `pnpm tts:generate` makes no Azure clip unless `--allow-azure` is passed; without it the run only reports what waits for ElevenLabs (and `--prune` still deletes orphans). `--allow-azure` is kept for an emergency restore of a legacy file; a key it makes outside the legacy list still fails the gate.
- §7.3 (voice withdrawal) changes to: if Hadi N or Salma go, new lines wait until two new ElevenLabs voices are chosen and heard. §7.4: the Azure key is no longer needed for new lines.

### 6. What must not silently undo it

- Editing a line's `heTranslit` or voice makes a new key. Since §5b `pnpm tts:generate` no longer gives it Azure (it stays silent and the gate test fails until a take is applied), and `--prune` never deletes an applied file. The generate step reports keys of moved units that are not in an applied list, so they go back on the listening list.
- `tts:generate --revoice-*` overwrites existing keys with Azure. Those flags skip keys that are in an applied list.
- Clips are never regenerated on demand: the same text gives a different take each time, so accepted clips are committed and stay.

### 7. Conditions and risks

1. **Licence.** Paid plans include a commercial licence for audio generated while subscribed, and it stays after the subscription ends; library voices carry a commercial licence for the user. ElevenLabs excludes Beta Services ("content generated using Beta Services cannot be used for any commercial purpose"). Eleven v3 left alpha in February 2026 and Eleven v4 was released as a general model on 2026-09-28, so neither is a Beta Service. A model or feature labelled alpha, beta, pilot or preview is not used for course audio.
2. **Cost.** A paid plan is needed only while generating (library voices are not available through the API on the free plan). One take of Section 3 is about 700 clips; u17 was about 1,500 characters for its 96 lines.
3. **Voice withdrawal.** The creator of Hadi N and Salma can withdraw them; their notice period is 730 days, during which a user who has used them keeps generating, and clips already made stay usable. If they go, new lines wait until two new voices are chosen and heard (§5b; this said "use Azure" before 2026-10-23).
4. **Key.** `ELEVENLABS_API_KEY` lives only on Ben's PC, like the Azure key. ~~The Azure key stays: Azure remains the fallback and the first clip of every new line.~~ Since §5b no new line gets an Azure clip; the Azure key is needed only for `--allow-azure` restores of legacy files.

## Consequences

- Each unit moved is one PR: the mp3s, the unit's applied list, any new rows of the respelling table, a changelog line.
- `tools/tts-eleven/` grows from the pilot scripts into the unit pipeline: list a unit's lines from the manifest, first takes with the respelling table, listening page, retakes, apply, pending report.
- `docs/02-architecture.md` (Audio row) and `tools/tts-azure/README.md` name this ADR (2026-10-15).
- **Built 2026-10-26** (§5b): `tools/tts-azure/azure-legacy.json`, `legacy.mjs`, `generate.mjs --allow-azure`, the gate test `tools/tts-eleven/azure-legacy.test.mjs`, and the phone build's preflight (`tools/phone-build/phone-build.ps1`).
- **Built 2026-10-20** (`tools/tts-azure/eleven-only.mjs`): the pending report of §5 and the safeguards of §6. `pnpm tts:generate` lists the keys of moved units (a whole-unit applied list, or u25+) missing from an applied list; `--revoice-*` skips applied keys and `--prune` never deletes one; rows of u25 and later are never made with Azure. `tools/tts-eleven/apply.mjs` copies accepted takes and writes the applied list, and `node --test tools/tts-eleven` fails while a clip of u25+ has no mp3 or is in no applied list.
- The pack and app size stay about the same (12-20 KB per line, as Azure).
- A native speaker's review (`reviewStatus`) still covers the text, not the audio; the audio is checked by Ben's ear.
