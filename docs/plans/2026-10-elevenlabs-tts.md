# ElevenLabs audio (Eleven v4): pilot and Section 3

Status on 2026-10-15 (end of the Section 3 session): **the model is Eleven v4 with plain spelling** (blind test, §6). ADR 0015 is **accepted** (2026-10-15, `docs/adr/0015-elevenlabs-audio.md`). Shipped, with the keys listed in `tools/tts-eleven/applied/`: u15.l5 (30 lines, **v3**, first pilot), u17 (93 of 96, v4, 1.9.2), u18 (109 of 110, 1.9.3), u19 (94 of 94, 1.9.4), u21 (132 of 133, 1.9.6), u22 (97 of 99, 1.9.7) and u23 (99 of 108, 1.9.8): 654 clips; the respelling table has 33 rows. **Where to pick up: §12.** The rest of the course is Azure. This follows the Sofelia trial (`2026-10-sofelia-tts.md`), which Ben rejected. §3 describes the first pilot, which used v3.

## 1. Setup

- Model `eleven_v4` (the scripts' default), plain Arabic spelling (the authored `ar`, not the vowelled respelling Azure gets), with the respelling table `tools/tts-eleven/respell.json` (§6). Output `mp3_44100_64`: 12-20 KB per line, like the Azure clips. The u15.l5 pilot used `eleven_v3`.
- Voices from the shared Voice Library, both Levantine (`ar-LB`), same creator, notice period 730 days:
  - male: Hadi N - Calm Customer Care Agent, `IYnFszSKzmym2OstwHS0`
  - female: Salma - Positive, Professional and Warm, `a1KZUXKFVFDOb33I1uqr`
- Ben's account is on a paid plan. Library voices cannot be used through the API on the free plan (402 `paid_plan_required`), and free-plan audio is non-commercial only.
- The key is the Windows user variable `ELEVENLABS_API_KEY` on Ben's PC; it needs the text-to-speech and voices-read permissions. Scripts read it from the process environment, so in a shell started before it was set: `$env:ELEVENLABS_API_KEY = [Environment]::GetEnvironmentVariable('ELEVENLABS_API_KEY','User')`. Never in the app or the repo.
- Tools in `tools/tts-eleven/` (README there; `node --test tools/tts-eleven` runs the tests): `voices.mjs` (find a voice by name, shows notice period), `pilot.mjs` (one take per line of a `lines.json` from `tools/tts-eleven/lines.mjs`, resumable), `retake.mjs` (extra takes of chosen lines, optionally with another spelling), `text.mjs` (the text both send: respelling table, `--qaf`, `--imala`; tested by `text.test.mjs`). Options: `--model`, `--text ar|ttsText`, `--respell <file>`, `--qaf`, `--imala`. A `respell.json` row with `"heard": false` is a guess; the run ends by listing the clips that used one. `page.mjs` builds the listening pages (`mark`: one clip per line with the app's clip folded under it; `pick`: several takes per line), each player with a "לאט" button for 0.75 speed. Clips and pages live in the gitignored `tts-samples/eleven-<unit>/` on Ben's PC.

## 2. Licence (checked 2026-10-13, not legal advice)

- Paid plans include a commercial licence for audio generated during the subscription; apps are named as an allowed use. The licence stays after the subscription ends. Library voices come with a commercial licence for the user.
- ElevenLabs excludes Beta Services from the commercial licence. Settled 2026-10-14: v3 left alpha in February 2026 and v4 was released as a general model on 2026-09-28, so neither is a Beta Service.
- A library voice can be withdrawn by its creator; with a notice period, already-saved users can keep generating until it ends, and generated clips stay usable.

## 3. First pilot: u15.l5 with Eleven v3 (49 lines, Ben by ear)

- Round 1, one take per line: 37 of 49 correct.
- Problems: ة read as -a (`شبكة` as "shabaka", the course wants -e), `بدّي` as "baddi", `بحكيكِ` with the wrong first vowel, `هلّق` with a q once, an end clipped slightly, a full stop read without a pause.
- Round 2/3, 2-4 more takes of the 12 open lines, some respelled: every line got an accepted take. Respelling helps but does not guarantee: `بِدّي` worked in one of two takes, `هلّأ` in both, `شَبَكِه` (fully vowelled) in one of two per line; `...` for a full stop gave a pause.
- Cost: about 1,700 characters for all rounds. Credits charged were below one per character (about 450 for round 1's 1,085 characters).
- The 19 lines of the old u15 story no longer exist on `main` (stories rewrite), so 30 clips went in. They are listed in `tools/tts-eleven/applied/eleven-u15l5.json` (key, voice, take, authored `ar`, the text actually sent).

## 4. Method per unit (ADR 0015)

1. One take per line with `eleven_v4`, plain spelling plus the respelling table, Hadi N / Salma by voice gender.
2. Ben listens on a page with the Azure clip next to it and marks only the bad lines, naming the wrong word when he can.
3. Each wrong word becomes a row of the respelling table; the marked lines get 2-3 takes with the new spelling. A retake of the same text is pointless in v4 (it sounds almost the same).
4. Copy the chosen take over the Azure mp3 of the same key and record it in the unit's applied list. A line no spelling fixes keeps Azure.

About 2,400 clips, roughly 35,000 characters for one take each.

## 5. What silently puts a line back on Azure

Same rules as the Sofelia clips (`2026-10-sofelia-tts.md` §8, historical): the key is `fnv1a64(voice|ttsText)` from `heTranslit`, so editing a line's `heTranslit` or voice makes a new key that `pnpm tts:generate` fills with Azure (before u25; from u25 on it stays silent and the test gate fails). Since 2026-10-20 `--prune` and the `--revoice-*` flags leave applied keys alone, and the run lists the keys of moved units that are in no applied list. After such an edit, generate the line again and copy it in.

## 6. Unit 17 with Eleven v4 (2026-10-14)

- Blind test on u17.l1-l3 (39 lines): v3 plain 38% bad, v3 with Azure's full vowelling 59%, v4 with full vowelling 33%, **v4 plain 3%** plus four lines where an ambiguous word took the wrong form. Full vowelling makes both models slow and formal. ADR 0015 (not yet written) is to propose v4 with plain spelling.
- Words whose plain spelling v4 reads as the wrong form go into `tools/tts-eleven/respell.json` (the word, the `heTranslit` form that triggers it, the spelling to send). `pilot.mjs --model eleven_v4 --text ar --respell tools/tts-eleven/respell.json` applies it; a leading و / ו is handled.
- u17.l4-l6 (57 lines, made with the first two table rows): 8 bad (14%), mostly short past-tense verbs and two lines heard as MSA. With seven new table rows every retake was right except `طبخت غدا. وشربت قهوة.` (still formal).
- **Retakes of the same text in v4 sound almost identical** (Ben: "נשמעים אותו דבר"), unlike v3. A retake helps only with a different spelling.
- Unit result: 93 of 96 lines play ElevenLabs; 3 keep Azure (`هم كتبوا`, `سميرة كتبت رسالة`, `طبخت غدا. وشربت قهوة.`). Listed in `tools/tts-eleven/applied/eleven-u17.json`. Lines that `tools/tts-eleven/lines.mjs` lists but the app never plays (no Azure clip, not in the TTS manifest) are skipped.
- Cost for the unit, all rounds and variants: about 4,000 characters.

## 7. Unit 18 (2026-10-14)

- 110 lines, first takes with the 9-word table: 6 marked (5%). Four were ق said as q or g (`السوق`, `قال`, `قلت`, `قلتي`), one `هم` as "humu", one stress on the wrong syllable (`عربيّ`).
- One spelling per take: five lines fixed (`هُمِّهْ` with a sukun on the final ه, `عَرَبي`, `أُلْتي`, `آل`, `أُلْت`); `شفنا السوق…` kept Azure (`السوء` and `السوأ` both failed). 109 of 110 play ElevenLabs; table now 13 words.
- New: `pilot.mjs --qaf` writes ق as أ in any word whose `heTranslit` word at the same position has no ק (only when both sides have the same number of words; table rows win). First used on u19.

## 8. Unit 19 (2026-10-14)

- 94 lines with the 13-word table and `--qaf`: 4 marked bad (4%) plus 2 notes. `رحت` read as "rahat"/"rehet" (3 lines), `قهوة` sent as `أهوة` read as "uhwa", `على` swallowed once, `في أكل؟` without a question's rise.
- Fixed by one spelling each: `رُحْت`, `أَهْوِه` (both now in the table, 14 words; 28 rows on 2026-10-15, see §10), `عَلا` in that one line, `في أكل؟؟` (a doubled question mark gave the rise). All 94 lines play ElevenLabs.
- Ben: in this unit a line starting with `أنا` or `كريم` has a noticeable pause after that word, as if after a comma. Not critical; not addressed.
- Units 21-24 were generated ahead with the 13-word table; the 23 lines containing `رحت` or `قهوة` were remade with the new spellings before Ben heard them.

- **Respelling table after the first u21 batch: 18 rows** (14 after u19). Rows 15-18 came from that batch: `هو` (huwwa) and three guesses marked `"heard": false` (`هي`, `جديدة`, `شاطرة`) that nobody had listened to yet. u21 and u22 were applied afterwards (§9, §10; 28 rows now); u23-u24 have no applied list, so none of their clips is in the app.

## 9. Unit 21 (2026-10-15)

- Ben stopped at line 29: **every final ة the course reads -e came out -a** (طويلة "tawila"). 66 words in this unit end in ֶה.
- Single words, three spellings: `ِه` (kasra + ه) right in 4 of 6, `ي` and `ِة` worse. Became `--imala`; 79 lines of u21-u24 were remade.
- In sentences `ِه` failed: v4 added "-hu" to every such word or said "-i" (`لطيفِه` "latifi"). With a sukun, **`ِهْ`**, 6 of 7 sentences were right; `--imala` now writes `ِهْ` (`text.mjs`, tests updated). 37 lines of u22-u24 were remade again.
- Arrows in a comparison table were read as the word for arrow; `text.mjs` now sends ← as a comma.
- Other fixes: `وَلَد` (read "wilid"), `البيتْ … والبابْ` in one line (an added "-u"), `شاطْرِهْ` and `جْدِيدِهْ` in the table. `ولونها` stayed "w-lonuha" in four spellings; that line keeps Azure.
- A name or `أنا` at the start of a line is often followed by a pause, as if after a comma (u19, u21). Not addressed.
- Result: 132 of 133 lines play ElevenLabs. Table: 19 rows.

## 10. Unit 22 (2026-10-15)

- 99 lines: 5 marked bad and 10 notes (15%), nearly all one frequent word each: `كان` "kana", `كنت` "kuntu", `كل` "kill", `بروح` "baruh", `كيف` "kifa", `القدس` "il-ads" (after `--qaf`), `متأخّر`, `وقت` (as `وأت`) like English "what", `قرية` (as `أريِهْ`) "arih", `الاجتماع` "-hu".
- Two rounds of one spelling per take: `كانْ`, `كُنتْ`, `كول`, `بْروح`, `كِيفْ`, `الأُدْس`, `مِتْأَخَّر`, `وَءْت`, `أَرْيِهْ` went into the table (28 rows). `الاجتماع` kept the "-hu" in three spellings and its row was dropped; `كان بيشتغل` kept "kana" in three.
- Result: 97 of 99 lines play ElevenLabs; those two keep Azure.

## 11. Unit 23 (2026-10-15)

- 108 lines, first takes with the 19-row table: no line marked bad, 16 notes. Frequent: `أم` (in أم سمير) as "am", "amm" or "imm" (8 lines), `بدّك`/`بدِّك` as "biddek", `سخونة` "skhune", `تعمل` "ta'mal", `قبل` (as `أبل`) like English "apple", `توقّف`. Two lines had odd pauses with right pronunciation (kept).
- One take with new rows: `سُخونِهْ`, `تِعْمَل`, `أَبْل`, `تْوَأَّف` worked; `هِيِّهْ` was right (a long pause after it). `أُمّ` gave "ummu" in 6 of 8 lines; `بِدَّكْ` / `بِدِّكْ` still "biddek".
- Result: 99 of 108 lines play ElevenLabs; 9 keep Azure (the six `أم سمير` lines that failed, `شو بدّك` m and f, and `أم سمير في البيت. هي تعبانة.`). Table: 33 rows, one unheard guess (`أم`, next try `أُمْ`).
- `page.mjs` now builds the pages, with a 0.75-speed button per player (Ben, 2026-10-15).

## 12. Where we stopped, and what is next

Ben stopped the run after u23 (2026-10-15): "don't go on to other units for now".

Done: §11 status line. Section 3 is moved except u20 and u24.

Not done, in the order Ben set (Section 3 first, u21-u24, then back):

1. **u24**: generated (93 lines in `tts-samples/eleven-u24/v4-plain/`, made with the table as of u22; one line remade after u22) but **not heard**. Before listening, remake the lines whose text changed with the u23 rows (compare `textOf` with and without them, delete those mp3s, rerun `pilot.mjs`), then `page.mjs mark`.
2. **u20**: nothing generated. List its lines with `node --experimental-strip-types --no-warnings tools/tts-eleven/lines.mjs u20` (whole unit), skip keys already in `applied/`, run `pilot.mjs ... --text ar --respell tools/tts-eleven/respell.json --qaf --imala`.
3. **Open lines that kept Azure** (one more spelling each, then give up): `أم` with `أُمْ` (7 lines in u23), `بدّك` / `بدِّك` (u23 l78-79), `كان بيشتغل` (u22), `كان الاجتماع ساعتين؟` (u22, `الاجتماع` "-hu"), `ولونها` (u21), `شفنا السوق…` (u18), the three u17 lines (`هم كتبوا`, `سميرة كتبت رسالة`, `طبخت غدا. وشربت قهوة.`). The keys are the lines of each unit's `lines.json` that are missing from its applied list.
4. **Re-check u17-u19 for -e endings**: they were made before `--imala` existed, so most final ة the course reads -e were probably said -a and not marked. Remake only the lines whose text changes under the current rules (same diff method as item 1) and give Ben a short `mark` page.
5. **u15.l5** still plays the v3 pilot clips; redo with v4 when Section 2 is moved.
6. **ADR 0015**: accepted and merged 2026-10-15. Its §5 pending report and §6 safeguards were built on 2026-10-20 with `apply.mjs` and the u25+ ElevenLabs-only rule (`tools/tts-eleven/README.md`). The step-down rule's numbers so far (first-take marks: u17 3-14%, u18 5%, u19 4%, u21 high until `--imala`, u22 15%, u23 15% notes).
7. **Sections 0-2** after Section 3, if Ben wants (ADR 0015 §5).
8. **Known, not addressed**: a pause after a name or `أنا` at the start of a line (u19, u21, u23); question intonation once needed `؟؟`.

How a unit goes (what this session did each time): `lines.mjs <unit>` → `pilot.mjs` → `page.mjs mark` → Ben pastes the marked lines → new table rows (`"heard": false` until a clip with them is accepted) → `retake.mjs` with the options (one take per spelling; v4 retakes of the same text sound the same) → `page.mjs pick` → copy the chosen takes over `apps/mobile/assets/audio/tts/<key>.mp3`, write `applied/eleven-<unit>.json` (key, gender, voice, model, take, `ar`, `sent`), plan section, version bump and changelog line, `build-content` (0 missing clips) and `node --test tools/tts-eleven`, PR, merge.

## 13. Karim and the text-fixed lines (2026-10-16/17)

- Another session made 34 v4 takes: the male dialogue speakers (Karim and others) still on Azure Rami in u17, u19, u21, u22 (24 lines; a learner reported Karim as literary next to the natural voice), and 10 u22/u23 lines whose text changed in the content fixes. Ben marked 2 bad and 4 notes.
- Retakes: `بِدِّك` for `بدّكِ` (the authored final kasra made v4 say "biddaki"), `مرحبى` for `مرحبا` ("marhaban"), `؟؟` for a question without a rise. `طبخت غدا وأكلت.` failed with `غدى` and `طَبَخْت` and keeps Azure. A pause before `أهوة` in two u22 lines was accepted (pronunciation right).
- Result: 33 of 34 applied; the 12 applied rows whose keys left the course with the text fixes were dropped. Table: 35 rows.

## 14. u23 leftovers (2026-10-20)

- A learner report (u23.l6 story opens in MSA-sounding audio) matched the 11 keys of u23 still on Azure: the six `أم سمير` lines of the story and its questions, the two `شو بدّك` of l5 and two lines that got new keys with the text fixes.
- Ben by ear: `أُمّ` still gave "ummu" in 5 of 7 lines; **`أُمْ` was right** in both lines he heard (and `أُمّْ`, `أُم` in one each). `أم` row now sends `أُمْ`. `بدِّك` (f) got a row `بِدِّك` (plain: "badek"; `بِدِّكِ`: "bidiki"). `سكّر` read "sakker": `سُكَّر` accepted (the three spellings tried were all fine).
- Applied: 10 of 11 (`applied/eleven-u23.json`, 108 rows). `شو بدّك` (m, key `b24fb701c14da8cb`) keeps Azure: the first take was not marked but both retakes were, so Ben hears it again on the next page. Ben's u23 rule on the same page: a retake of the same text can differ from the first take.
- Same session, not yet applied: u20 and u24 (listening page), A2 (`رح أروح`: Ben marked none of the three takes; the plain take is used), and a new sound rule, "على + ال" read `עַאלְ…` by v4; picks in `tts-samples/eleven-retake1/`: `عَلا إِلْ…` (3 of 4 picks) or `على إِلْ…`. See the open items.

## 15. Section 4 is ElevenLabs only; u25 (2026-10-20)

- ADR 0015 §5a (Ben, 2026-10-20): from u25 on no line gets Azure, not even a first clip. `generate.mjs` skips those rows; `tools/tts-eleven/eleven-only.test.mjs` fails while a u25+ clip is missing or in no applied list; `apply.mjs` copies the chosen takes and writes the applied list.
- u25, 143 lines, first takes with the 36-row table: 20 marked (14%), almost all one word each. Round 1 (two spellings per line) fixed 14: `أَلْبَك` / `ألبِك` (على قلبك m/f), `تِكْرَم`, `بالتَّوفيءْ`, `رِجِع`, `الحَمْدِلّه`, `أصّيتْ`, `صَحْتَك`, `سَلَطِةْ` (8 table rows). Round 2 fixed the other 6: `يعطيكي لعافيِهْ` (the f form lost its -i before the article in every other spelling), `تسلم إيدِيك` (f; `إيدِك` gave "idek"), `اللهْ يِنْعِم` (`الله` gave "allahu"), `كِيفْ صَحْتِكْ؟` (f).
- Applied: 141 clips (`applied/eleven-u25.json`); 2 keys keep their u21/u22 ElevenLabs clips. A final kasra on a 2fs suffix (`ـكِ`) keeps making v4 add a vowel: send it without the kasra (`ألبِك`, `إيدِيك`).
- u26-u32: first takes made (`tts-samples/eleven-u26` … `u32`), pages in `tts-samples/section4/`, waiting for Ben.
- u26 (2026-10-23), 154 lines: 27 marked (17.5%). Fixed by spelling: `اُؤْعُد` / `اُؤْعُدي` (--qaf had made `اأعد`), `أَهْوِهْ` (the قهوة row lacked the sukun: "ahwe-hu"), `عِنّا`, `تعدّب` (ذ said d), `يْهِمَّك`, `كيفِك`, `الطّاوْلِه` (8 rows). In Salma's voice `فنجان (قهوة) سادة` failed in every spelling over three rounds; the line became `تفضّل، صحتين!`. Applied: `applied/eleven-u26.json`. u25's تسلم إيدك lines became يسلمو إيديك (7 new takes; 7 orphan clips removed).
- From u27 on every character has its own voice (ADR 0015 §1a, `tools/tts-eleven/voices.json`).

## 16. Gemini as a second ear (2026-10-24)

- Gemini Flash (3.7 and 3.8, free tier, 20 clips per request) judged the accepted first takes of u18, u19 and part of u22 against each line's `heTranslit` and the course's sound rules. It caught only 2 of Ben's 9 marks there (it missed ق as q in `قال` / `قلتي`, `رحت` "rahat", the stress of `عربيّ`, the rise of `في أكل؟`), but in a blind page of 28 accepted clips Ben marked 5 of the 14 only Gemini had flagged and 0 of the 14 it judged clean, each on the word Gemini named.
- Two of them were bad and are replaced: `كريم كان في الشغل.` (key `0af595609350006e`, "kana") sent as `كريم كانْ فِ الشغل.`, and `كنت في حيفا.` (key `9b48f06e0f18c284`, "kuntu") sent as `كُنتْ فِ حيفا!`. The table rows alone (`كانْ`, `كُنتْ`) still gave the vowel before `في`; a short `فِ` after the word stopped it. `كنت في حيفا` needed three rounds; with a full stop every take still said "kuntu".
- Notes Ben left on the same page, not fixed: `أنا نمت في الباص.` ("nimtu", slightly), `كان عندي · كان في …` ("kana fi", slightly), `شو شفتي؟` (a long gap after `شو`).

- Shown Gemini's claims afterwards (not blind), Ben heard 6 of the 9 flags he had passed: `كنت` "kunta" in two u22 lines, `أكلت؟` said as a statement, `إجا من` with "nin", `جاي` (u19), and a final ع on `ما` ("not bad at all", kept). Not heard: the two ق claims on `السوق` and "anan" for `أنا`. So about 11 of Gemini's 14 own flags were real, most below what Ben catches in a full-unit pass; its ق claims did not hold.
- Retaken (1.9.78): `مبارح الصبح كنت في الشغل.` sent as `مبارح الصبح كُنتْ فِ الشغل.`, `مبارح كنت في البيت.` as `مبارح كُنتْ فِ البيت.` (the `فِ` of §16 again), `أكلت؟` as `أكلت؟!` (the u19 `؟؟` was not picked), `إجا من` as `إِجا مِنْ`, and `الباص مش جاي.` as `الباص مش جايّ.` (second round; `جايْ`, `جَايْ`, `!` and Eleven v3 were not picked).
- Full run (2026-11-01, all 1,107 first takes of u18-u29): lines flagged by either model hold 55% of Ben's marks (16% of lines flagged); 39% of the flags were marked, against an 11% base rate. A second blind page (2026-11-06) of the 51 flags still in the app plus 20 controls: Ben marked 25 flags and 2 controls; 22 of the 25 on the word Gemini named. Vowel, MSA-ending and final-ة claims held (25 of 33); consonant and ق claims did not (0 of 15). Protocol: [`GEMINI.md`](../../tools/tts-eleven/GEMINI.md).
- Retaken (1.10.11): 22 lines of u22-u29, the four Ben marked bad (`بقدر` ×2, `ولا يهمِّك`, `كان بيشتغل`), the recurring words (`بقدر` / `بتقدر`, `معقول`, `كنت`) and eight ending and vowel claims he heard once named. New `respell.json` rows: `بقدر`, `بتقدر`, `شرّفتنا`, `الباقية`, `بفكّر`, `تاكلي`, `عيد`, `شوب`; `معقول` now sends `مَعْءُولْ`. Per line: `كانْ بِيِشْتِغِل`. Rejected: u25 `أنا مريض. كنت في المستشفى.` (key `a6d9e8cd65888130`) still says "kuntu" in both `كُنتْ فِ` takes (open item A7).
