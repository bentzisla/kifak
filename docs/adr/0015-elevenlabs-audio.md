# ADR 0015 · Course audio moves from Azure to ElevenLabs (Eleven v3), one unit at a time, every clip heard before it ships

- Status: **proposed** (Ben, 2026-10-14: "תכתוב את ה-ADR עכשיו", after the u15.l5 pilot. One decision is still his, §4; and one condition is outside the team, §7.1.)
- Amends: [docs/02-architecture.md](../02-architecture.md) (the Audio row: Azure neural TTS) and [tools/tts-azure/README.md](../../tools/tts-azure/README.md) (Azure as the only source of clips). **Not** amended: clips are pre-generated, committed and bundled or packed (ADR 0002, ADR 0007 §4); a missing clip stays silent, the device voice is never used; vendor keys never go in the app; the clip key and the app's clip map.

## Context

Every Arabic line in the course is an Azure neural-TTS clip. Azure has no Palestinian voice; the course uses a Jordanian male and a Lebanese female voice and steers them with a vowelled respelling built from `heTranslit`. Ben hears them as close but not Palestinian ("not perfect at all"), and some lines are wrong in Azure in ways the respelling cannot fix (five u15.l5 lines were bad in both engines).

Two replacements were tried by ear (notes in `docs/plans/`):

- **Sofelia-TTS** (open model, 2026-10-10 to 13, `2026-10-sofelia-tts.md`): rejected. Single words and unfinished frames come out with invented speech, ق often as q, and the automatic Whisper check passed wrong clips at a perfect score, so every clip would have needed a listener and still a third of them failed.
- **ElevenLabs Eleven v3** (2026-10-13 to 14, `2026-10-elevenlabs-tts.md`): 12 hard test lines all right in the website; then u15.l5 through the API, 37 of 49 lines right in the first take, every other line right after 2-4 more takes, some with a vowelled spelling. Ben: "much better than Sofelia or Azure". The 30 lines that still exist play in the app since 1.9.1.

## Decision

### 1. Engine and voices

All course audio is generated with ElevenLabs `eleven_v3` from the authored plain Arabic (`ar`, the `byGender` form for the line's voice), output `mp3_44100_64`. Male lines use **Hadi N** (`IYnFszSKzmym2OstwHS0`), female lines **Salma** (`a1KZUXKFVFDOb33I1uqr`), both Levantine library voices. Which lines are male or female does not change (the manifest's voice per line).

### 2. Clips keep their keys

A clip keeps the key it has today, `fnv1a64(<Azure voice>|ttsText)`. An ElevenLabs clip is copied over the Azure mp3 of the same key, so the app, the clip map, the content packs and older app versions need no change. Which engine made a clip is recorded outside the app, in `tools/tts-eleven/applied/<unit>.json` (key, voice, take, authored `ar`, the text actually sent). A key in no applied list is an Azure clip.

### 3. Pronunciation control

The model reads plain spelling and chooses its own vowels, so the course's choices (ق as a glottal stop, ة as -e where §4 of `docs/04-curriculum.md` says so, the vowels of `heTranslit`) are checked by ear, not enforced. When a take is wrong, the retake may send a respelled text: `أ` for a glottal-stop ق, a vowel mark on a misread syllable, `ه` with a kasra on the consonant before it for -e, `...` for a pause. The respelling is stored per clip (§2), never written into content. A line no take gets right keeps its Azure clip.

### 4. Every clip is heard before it ships (decision for Ben)

The pilot showed about a quarter of first takes wrong, and no automatic check could tell (Sofelia). So the proposal is that **Ben hears every ElevenLabs clip before it goes in**, unit by unit, on a page with the Azure clip next to it, then hears only the retakes of what he marked. At the pilot's pace that is about 15 minutes for a unit's first takes plus a few minutes of retakes; about 2,400 clips in u01–u24.

The listening should shrink as the course goes: every rejected take and the spelling that fixed it go into a respelling table in `tools/tts-eleven/` (for example, a word whose `heTranslit` ends in ֶה gets `ه` with a kasra before it), and later first takes are sent with those spellings already applied. The first-take rejection rate is recorded per unit. **When it stays under 5% for three units in a row, the rule changes to a sample** (one line in five, chosen at random, plus every line with a word not heard before); a unit whose sample fails above that rate goes back to full listening.

Alternatives Ben can choose instead: hear a sample per unit and ship the rest unheard, relying on problem reports (ADR 0011, reason `audio`); or ship unheard. Both are cheaper and ship wrong vowels to learners.

### 5. Order and the mixed course

Units move one at a time from u01 upward (Sections 0-1 are bundled in the app, later units are packs). Until the move ends, some units sound like ElevenLabs and some like Azure, and a word introduced in one unit plays the same clip wherever it recurs. Accepted. A new or edited line first gets an Azure clip as today (so it is never silent), and is listed as pending until it gets an ElevenLabs take.

### 6. What must not silently undo it

- Editing a line's `heTranslit` or voice makes a new key: `pnpm tts:generate` gives it Azure, `--prune` deletes the ElevenLabs file. The generate step reports keys of moved units that are not in an applied list, so they go back on the listening list.
- `tts:generate --revoice-*` overwrites existing keys with Azure. Those flags skip keys that are in an applied list.
- Clips are never regenerated on demand: the same text gives a different take each time, so accepted clips are committed and stay.

### 7. Conditions and risks

1. **Licence.** ElevenLabs gives paid plans a commercial licence for audio generated while subscribed (apps named), and it stays after the subscription ends; library voices carry a commercial licence for the user. ElevenLabs excludes "Beta Services", and v3 launched as alpha. **Before a store build with ElevenLabs clips beyond the pilot, Ben gets written confirmation from ElevenLabs that v3 output on his plan may be used in a commercial app.** If the answer is no, the generated clips stay out of release builds until v3 is out of beta, or the course uses a non-beta ElevenLabs model after a new listening pass.
2. **Cost.** A paid plan is needed only while generating (library voices are not available through the API on the free plan). One take of the course is about 35,000 characters; the pilot was charged below one credit per character.
3. **Voice withdrawal.** The creator of Hadi N and Salma can withdraw them; their notice period is 730 days, during which a user who has used them keeps generating, and clips already made stay usable. If they go, new lines use Azure until two new voices are chosen and heard.
4. **Key.** `ELEVENLABS_API_KEY` lives only on Ben's PC, like the Azure key. The Azure key stays: Azure remains the fallback and the first clip of every new line.

## Consequences

- Each unit moved is one PR: the mp3s, the unit's applied list, a changelog line.
- `tools/tts-eleven/` grows from the pilot scripts into the unit pipeline: list a unit's lines from the manifest, first takes, listening page, retakes, apply, pending report.
- `docs/02-architecture.md` (Audio row) and `tools/tts-azure/README.md` are updated when this ADR is accepted.
- The pack and app size stay about the same (12-20 KB per line, as Azure).
- A native speaker's review (`reviewStatus`) still covers the text, not the audio; the audio is checked by Ben's ear.
