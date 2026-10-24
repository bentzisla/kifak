# Core engine audit: engine / answer-match / text / tts

Scope: `packages/core/src/{engine,answer-match,text,tts}` and their tests. Read-only audit, 2026-10-24.
Baseline: local `main` c78e4bbb (1.9.66). Every finding was re-checked against `origin/main` (1.9.80). In scope, origin/main only
adds `bothGenders` (answers.ts), `bothFormsGloss` (word-gloss.ts) and `textVoice` (ttsKey.ts), and removes `requeuesAfter`
(ADR 0021 §3 amended: a missed `say` line no longer re-queues). Findings that this removal fixed were dropped. answer-match/,
constituents.ts, finish.ts, gate.ts and mistakes.ts are the same on both branches. NEW/KNOWN tags use origin/main
`docs/open-items.md` and `docs/plans/2026-10-audit.md`.

Verification: `npx vitest run src/engine src/answer-match src/text src/tts` passes (35 files, 876 tests). Probe scripts (tsx, in
the scratchpad `probe/`) ran against the compiled course (`generated/content/course.json`). One harness played all 704
lessons and checkpoints, for m and f, with prefs on and off, on deep-frozen state, lessons and lexicon, with wrong-first
answers and a mid-lesson skip. It found no mutation, no throw, no authored answer graded wrong, and `completedGraded ===
totalGraded` every time. Immutability holds, and core never calls `Date.now()`.

Counts: critical 0, high 2, medium 6, low 7, nit 4.

---

## ENG-01 Sentence-level typo tolerance accepts meaning changes as "almost" (dropped negation, wrong person, wrong gender)
- Severity: **high**. Confidence: high (probed). NEW.
- Location: `answer-match/match.ts:15-49` (`allowedEdits`, `matchTyped`); docs/05 "Typing".
- Evidence: the tolerance is floor(n/6) edits over the whole normalized sentence, so a long sentence absorbs whole function
  words and affixes. These probes all return `almost`:
  - `بحب القهوة كتير` for `ما بحب القهوة كتير` (negation dropped: the opposite meaning);
  - `رح اروح على البيت بكرا` for `ما رح اروح…`;
  - `بدي اروح على البيت` ("I want to go") for `بدك تروح على البيت` ("you want to go");
  - `انت بتشتغل في المستشفى` for `انتي بتشتغلي…`, and `كنت في البيت امبارح` for `كنتي…` (gender);
  - the same in transliteration: `אַנַא בַּשְׁתְע'ל…` for `אַנַא מַא בַּשְׁתְע'ל…`.
  `almost` completes the exercise as correct: it counts for accuracy, is not re-queued, and grades `hard`. The feedback calls
  it "check spelling". ADR 0018's `gender` mistake type never fires on such answers, because `almost` is not `wrong`.
- Why it matters: learners are told an answer with the opposite meaning is a spelling slip. Negation and person or gender
  agreement are exactly what the course drills. Accuracy and FSRS also overrate these answers.
- Best fix (M): make the tolerance word-aware. Align typed words to candidate words, reusing the DP in `blameTypedWords`
  / `alignWords`, and require:
  1. the same number of words (no missing or extra whole word; the optional pronoun is already handled by `subjectDrop`);
  2. each word within its own allowance (for example floor(len/5)), so words of 4 letters or fewer must be exact.
  Two refinements on top of that:
  - Protected words (`ما مش لا لأ مو`) and the verb person prefixes (`ب/بت/بي/بن`, final `ي/وا/ت`) never count as a typo.
  - An edit that turns the word into the other gender's answer (`answersByGender[other]`) or into another lexicon item's
    form is `wrong`, and the mistake classifier can then tag it.
  Add regression tests from the probes above. Trade-off: a few genuine typos inside short words become `wrong`; the diff
  still shows them.

## ENG-02 Alternative answers credit items the learner never produced (speak_respond, type_ar, tile_build alsoAccept)
- Severity: **high**. Confidence: high (probed on real content). NEW.
- Location: `engine/constituents.ts:263-273` (`constituentTexts`: `type_ar` returns every answer; `speak_respond` returns every
  `expected`); `engine/answers.ts:319-321` (`testedItems` speak_respond: `ar(...exercise.expected)`); `tile_build` credits only
  `answer`, even when an `alsoAccept` was built.
- Evidence: u03.l5 #10 `speak_respond` has expected `بدّي قهوة | بدّي شاي | بدّي عصير | بدّي مي`.
  - Saying `بدي قهوة` grades `w.ahwe, w.shay, w.aseer, w.mayy` all `good`, with recall evidence.
  - A wrong answer grades all four `hard`.
  Across the course, **61** `speak_respond` exercises have alternatives whose items are not in the first answer. Examples:
  - u04.l2 #15: `آه، عندي` credits `w.laa, c.ma_endi, w.waat`;
  - u02.l3 #16: one city credits the other two.
  It also affects 6 `type_ar` exercises (mostly `w.ana` / `w.ihna` credited when the learner left the pronoun out), and
  `tile_build` with `alsoAccept` the other way round (the target's extra words are credited when the learner built the
  shorter alternative).
- Why it matters: this is the FSRS inflation ADR 0019 §3 set out to stop. Recall evidence is recorded for words that were
  never said, which pushes them toward mastery (ADR 0012) and translit fading. Every unit's closing `speak_respond` does it.
- Best fix (M):
  - Have `checkAnswer` report which candidate matched: `CheckResult.matched: number` (index into the expected list).
    `scoreSpeech` already knows `expectedText`; `matchTyped` returns `matched`.
  - Have `constituentTexts` / `testedItems` credit only that text.
  - For `self` / `dont_know` / wrong answers, use the items common to all alternatives, or only the first expected text.
    Do not blame every alternative.
  - Apply the same rule to `type_ar`, `say_he_to_ar` (already target-only) and `tile_build.alsoAccept`.
  - Test: u03.l5 #10 grades only `w.ahwe`.

## ENG-03 Speech scoring cannot tell the two addressee-gender forms apart
- Severity: medium. Confidence: high (probed). NEW.
- Location: `answer-match/match.ts:150-153` (`tokensMatch`: 1 edit per 4 characters); `engine/answers.ts:400-416` (`sayHeToAr`);
  `engine/mistakes.ts:105` (spoken gender slip check).
- Evidence: `scoreSpeech('تعال', ['تعالي'])` scores 1 (`correct`), and so do `بتشتغلي` vs `بتشتغل` and the reverse. A
  `say_he_to_ar` or dialogue `say` line where the learner uses the wrong addressee form is graded `correct`, with recall
  `good`. The spoken `gender` mistake can then only fire when the score is below 0.8.
- Why it matters: gendered address is a core skill (ADR 0005), and recall exercises are where the learner must choose the
  form. Typed answers catch it (ENG-01 aside); spoken ones never do.
- Best fix (S-M): when the target (or a whole-text item) has `byGender` forms that differ, also score the transcript against
  the other gender's form. If that match is strictly better (more exact tokens, or fewer edits on the differing token), the
  verdict is `wrong` with a `gender` mistake. Otherwise keep the current verdict. "I said it right" stays available, so a
  noisy recognizer never blocks the learner.

## ENG-04 `resolveGender` leaks base-only fields into a gender variant (`arVocalized`, `glosses`)
- Severity: medium. Confidence: high for the mechanism; the visible effect was traced through `ArabicBlock` → `ArabicText` T3.
  NEW (K19 is about missing `arVocalized`, not this).
- Location: `engine/answers.ts:142-146` (`{ ...base, ...variant }`); the same on origin/main. `bothGenders` (origin/main) builds on it.
- Evidence: `resolveGender(lex['w.mneeh'].text, 'm')` gives `{ar:'منيح', arVocalized:'مْنيح / مْنيحة', heTranslit:'מְנִיח'}`.
  - `ArabicBlock` passes the resolved text to `ArabicText`, which at tier T3 (transliteration on) shows `arVocalized`. So the
    learner sees both slashed forms over a one-form transliteration.
  - There are 8 occurrences, all in u01: `w.mneeh`, `c.ahlan_feek`, `c.allah_ysalmak` intro cards, and a u01.l1 match pair.
  - Base `glosses` also carry over to the f form (u22.l3 #14 `questionAudio`); they are harmless only because
    `authoredSpan` checks that each span occurs in the text.
- Why it matters: the first unit shows a malformed vocalized line. Every new field on `ArText` (for example the new
  `speaker`) inherits this silently.
- Best fix (S): when a variant exists, drop the fields that describe the base spelling (`arVocalized`, `latTranslit`,
  `glosses`, `translitOverride`) unless the variant sets them:
  `variant ? { ...omit(base, BASE_SPELLING_FIELDS), ...variant } : base`.
  Keep `speaker`. Add a test with a base `arVocalized` and variants without it. A validator rule (a variant needs
  `arVocalized` when the base has it) is the content-side complement.

## ENG-05 A unit test credits, and creates cards for, items of later units
- Severity: medium. Confidence: high (core, probed). The card creation depends on the app's `gradeItemsDetailed`, which
  creates cards for a passed unit test. NEW.
- Location: `engine/answers.ts:235-252` (`introducedByLesson`: only `checkpoint.` maps to the end of its unit;
  `unittest.uNN` falls into "not on the path, accept everything"); `text/word-gloss.ts:337-371` (`introducedIdsAt`, same
  rule: a unit test counts as a review).
- Evidence: playing every authored exercise as a unit test of its own unit credits **58** items introduced in a later unit.
  Examples:
  - `w.maa` (introduced u09.l2) in u01.l1 #11, u01.l2 #12, u01.l5 #7;
  - `w.shu` (u08.l1) in u02.l1 #8;
  - `w.ween` (u05.l1) in u02.l2;
  - `f.ana_mood_X` (u16.l3) in u02.l1 #13.
  In normal lessons `constituentCredit` drops them through `introducedBefore`.
- Why it matters: a test-out silently gives FSRS cards to words the learner has not met, which then show up in reviews and
  warm-ups out of order.
- Best fix (S): in `introducedByLesson` and `introducedIdsAt`, map `unittest.<unit>` (`unitIdOfUnitTest`) to the last
  lesson of that unit, exactly like a checkpoint. Add a test.

## ENG-06 A frame's `___` disappears in normalization: a one-word frame is a whole-text match for that bare word
- Severity: low-medium. Confidence: high (probed). NEW.
- Location: `engine/answers.ts:189-207` (`lexiconIndex` keys `normalizeArabic(form.ar)`, and `PUNCTUATION` strips `_`);
  `engine/answers.ts:221-224` (a single match is never filtered by `introducedBefore`).
- Evidence:
  - `f.ma_past_X` `ما ___` indexes as `ما`, so the u08.l4 #5 `fill_gap` option `ما` credits it (recognized → a
    `recognitionOnly` hard grade, which creates a card) **11 units before** its intro in u19.l1.
  - `f.rah_X` `رح ___` is credited the same way in u19.l3 #10 (introduced u20.l1).
  - 27 frames have a single fixed word, and 44 index keys put a frame next to another item (`قهوه: w.ahwe,f.ahwe_X`,
    `في: w.fi,f.fi_X`, `وين`, `قديش`, …). They are resolved only when the word item is introduced first.
  - The same single-match rule credits `g.number_noun` (`خمسة شيكل`, introduced u06.l4) in u06.l1 #14.
  - Related content oddity: u08.l4 #5 is the only one of 66 `fill_gap` sentences written with `___` instead of the full
    sentence.
- Why it matters: cards are created early, and contrast/confusion items can be misattributed to frames.
- Best fix (S): do not index `frame` items for whole-text lookup, or keep the blank as a token (replace `___` with a sentinel
  before `normalizeArabic`). Also apply `introducedBefore` to single matches when it is given, with a dev warning, instead
  of "nothing is dropped".

## ENG-07 Digits in a recognizer transcript never match number words
- Severity: medium. Confidence: medium. The mechanism was probed; how often Google's ar-PS / ar-JO recognizer writes digits
  was not measured. NEW.
- Location: `answer-match/match.ts:120-131` (`phoneticFold` / `tokens`); `arabic.ts` keeps digits as they are.
- Evidence: `scoreSpeech('5 شيكل', ['خمسة شيكل'])` and `scoreSpeech('الساعة 3', ['الساعة تلاتة'])` both score 0.5 →
  `wrong` for speech. **10** spoken exercises (speak / say_he_to_ar / speak_respond / dialogue speak or say lines) contain
  a number word (u06 prices, times).
- Why it matters: if the recognizer writes digits, as cloud recognizers usually do, every number recall fails and the
  learner is pushed to "I said it right" (`hard`).
- Best fix (S-M): before tokenizing, expand Western and Arabic-Indic digits to the course's dialect number words (a small
  table: 0–20, tens, مية, ألف), or let a digit token match a number-word token through that table. Typed answers could
  share the table.

## ENG-08 A glottal-stop ق spelled with hamza-on-alef escapes the ق/ء phonetic class
- Severity: low-medium. Confidence: medium (mechanism probed; transcript habits not measured). NEW.
- Location: `answer-match/match.ts:105-124`. `normalizeArabic` folds أ إ آ → ا *before* `PHONETIC_CLASSES` maps ق ء → ك.
- Evidence:
  - `scoreSpeech('آل', ['قال'])` gives score 0 (`ال` vs `كال`, and a 3-letter token allows 0 edits).
  - 4-letter words pass only by tolerance (`أديش` / `قديش`).
  - The dialect's ق is ʔ, which colloquial transcripts spell أ (ألت, وأت, هلأ).
- Why it matters: short ق words said correctly in the reference dialect can fail with the recognizer.
- Best fix (S): score with two folds and keep the better score, as `matchTyped` already does with two norms:
  1. the current fold (ق → ك, for the k/q variants);
  2. a glottal fold applied before `normalizeArabic`: آ → اا, then ق ء ؤ ئ أ إ → ا.

## ENG-09 Hint-softened blame applies to typed answers only, not spoken ones
- Severity: low. Confidence: high (code). NEW.
- Location: `engine/session.ts:524-528` (`result.blamed && revealed.size > 0`).
- Evidence: in a wrong typed answer, an item a hint showed moves from `wrong` to `weak` (hard). In a wrong spoken
  `say_he_to_ar` / `say` line (`result.missed`), the same revealed item stays `again`. ADR 0020 §5 only says "a wrong answer
  is graded as before", which argues for no softening at all.
- Best fix (S): pick one rule. The simplest matches the ADR: drop the softening, so a word shown and still got wrong is
  `again`. Otherwise extend it to `missed`. Add a test either way.

## ENG-10 Dialogue hints are dialogue-wide, and dialogue line skill outcomes ignore them
- Severity: low. Confidence: high (code). NEW.
- Location: `engine/session.ts:565-581` (the same `revealed` set for every line); `engine/finish.ts:90-104` (line outcomes do
  not read `info.hinted`).
- Evidence:
  - `hintedItems` comes from the whole dialogue (`LessonPlayer.hintOptions`). An item revealed on one line's `hintHe` grades
    `hard` on every line that contains it, including a line said unaided.
  - The slot is marked `hinted`, but each line's `SkillOutcome.firstTryCorrect` stays true. ADR 0020 §5.3 says any hint
    means "no first-try success".
- Best fix (S-M): carry hints per line (`hintedItems` keyed by line index, or a `lines[i].hinted` flag in the dialogue
  answer). Apply them to that line only and set `firstTryCorrect: false` for the hinted lines.

## ENG-11 A retry appended at the end can land next to an exercise with the same prompt
- Severity: low. Confidence: high (code). NEW.
- Location: `engine/session.ts:863` (the retry is appended without `separateRepeats`); comment at `session.ts:279-284`.
- Evidence: the comment says the only repeat left "is a retry of the very last exercise". In fact any wrong exercise whose
  prompt key equals the last queued entry's key is appended right after it. For example, a wrong `tile_build` of Hebrew X
  is retried right after the final `type_ar` of the same X, whose answer the learner just saw. Two retries of the same
  prompt can also end up adjacent.
- Best fix (S): when appending, run `spreadQueue(state, queue, cursor + 1)`. Nothing moves before the cursor, so intro cards
  stay first. Fix the comment.

## ENG-12 No Unicode normalization of learner input or transcripts
- Severity: low. Confidence: high (probed). NEW (audit C9 handled the hamza carrier, not this).
- Location: `answer-match/arabic.ts:19-28`, `translit.ts:28-40`.
- Evidence:
  - Decomposed `و + U+0654` normalizes to `و`, while composed `ؤ` normalizes to `ء`. The lexicon index, speech and gloss
    lookups use only `normalizeArabic`, so the two spellings key differently.
  - Arabic presentation forms (`ﻻ` U+FEFB) are not folded.
  - ZWNJ (U+200C) splits a word in two.
  - Persian `ک ی` (from a Persian keyboard) does not match `ك ي`.
  - Precomposed Hebrew letters (U+FB2A…) are not stripped.
- Best fix (S): start both normalizers with `s.normalize('NFKC')`. Remove U+200C/U+200D/U+200E/U+200F instead of turning
  them into spaces. Fold `ک→ك`, `ی→ي`, `ە→ه`. Add tests.

## ENG-13 Transliteration folds miss Hebrew homophones (ט/ת, שׂ/ס, ז׳/ג׳)
- Severity: low. Confidence: high (probed). NEW.
- Location: `answer-match/translit.ts:28-40`; docs/05 "Hebrew transliteration".
- Evidence:
  - `טַיֵּב` typed for `תַיֵּב` is `wrong`, because short words allow no edits.
  - ק→כ is folded because the two letters sound alike in Hebrew, but ט/ת and שׂ/ס, equally homophonous for an Israeli
    learner, are not.
  - ž (ج, written ג׳ in the course) is spelled ז׳ in Israeli Hebrew (ז'קט), so a learner who hears ž types ז׳.
  - Gershayim (״) or `"` typed for a geresh is dropped (`ג״` → `ג`).
- Best fix (S): in `normalizeTranslit`, fold ט→ת, ס→ש after the sin dot is stripped (or ש→ס), ז׳→ג׳, and ״ / `"` after a
  letter → ׳. This needs a docs/05 amendment. Trade-off: these letters separate ط/ت and ص/س… only in Arabic script, which
  the learner writes in Arabic mode anyway.

## ENG-14 Evidence and skill tables disagree with the ADR text (dialogue speak lines, story build checks, "writing")
- Severity: low (design/docs). Confidence: high. NEW.
- Location: `engine/session.ts:452` (`LINE_EVIDENCE.speak = 'recall'`) and `session.ts:560` (story `build` = recall);
  `engine/finish.ts:78-81`; ADR 0019 §3 table; ADR 0021 Context and §3.
- Evidence:
  - A dialogue `speak` line shows and plays the Arabic. ADR 0021 calls it repetition, yet it earns recall `good`, while a
    standalone `speak` earns nothing. ADR 0019's table does list dialogue `speak` lines as recall, so the two ADRs disagree.
  - ADR 0019 lists story checks as recognition, but the code grades `build` checks as recall.
  - ADR 0021 §3 names the typed skill "writing", which does not exist; the code uses `production`.
- Best fix (S): decide, then align. Recommended: treat dialogue `speak` lines as repetition (consistent with ADR 0019's own
  rationale; the remaining speak lines mostly carry new items, which are graded `good` by the intro anyway). Keep `build` as
  recall and fix the ADR 0019 table, and replace "writing" with `production` in ADR 0021. Changing evidence needs an ADR
  note.

## ENG-15 `subjectDrop` treats any ب-initial word as a first-person verb
- Severity: nit. Confidence: high (code). NEW.
- Location: `answer-match/subject-drop.ts:24-26`.
- Evidence: `ana` accepts `v.startsWith('ب') && !/^ب[تين]/`, so `بخير` and `بالبيت` pass, and `أنا بالبيت` is also
  accepted as `بالبيت`. Likewise `huwwe` accepts `بيت…`. The results are mostly acceptable in speech, but they are
  accidental.
- Best fix (S): exclude `بال…` (preposition + article) and a short list of non-verbs (`بخير`, `برا`, `بس`); add tests.

## ENG-16 `say_he_to_ar` "I said it right" extends the correct run though it grades `hard`
- Severity: nit. Confidence: high. NEW.
- Location: `engine/session.ts:848`.
- Evidence: the run is held for `retried` and hinted answers (ADR 0020 §3), but a self-assessed `say_he_to_ar` or `say`
  line, which is graded as `hard`, extends it. This is consistent with ADR 0017 decision 1 counting it as a first-try pass,
  but inconsistent with the "hard means not a clean success" rule elsewhere.
- Best fix: decide whether self-ok holds the run; one line.

## ENG-17 TTS respeller: stale header and narrower geresh set
- Severity: nit. Confidence: high. NEW.
- Location: `tts/translitToArabic.ts:4-7` (says the placeholder audio is the device voice; it is Azure / ElevenLabs, with no
  device fallback); `translitToArabic.ts:121` (accepts geresh `' ׳ ’` only, while `normalizeTranslit` also takes `` ` ʼ ‘ ``);
  `GERESH.ז = 'ژ'` (Persian zhe, likely unreadable by ar voices). No content uses these characters today (checked).
- Best fix: update the header; share the geresh set with `translit.ts`. Any change to `ttsText` changes clip keys, so touch
  the mapping only together with a key migration.

## ENG-18 Missing tests for important branches
- Severity: low. Confidence: high. NEW (audit C16 covered other gaps).
- `resolveGender` field leakage (ENG-04); `speak_respond` / `type_ar` alternative crediting (ENG-02);
  `introducedByLesson` for `unittest.*` (ENG-05); meaning-changing "almost" (ENG-01); digits and glottal spellings in
  speech (ENG-07/08); spoken gender slips (ENG-03); per-line dialogue hints (ENG-10).
- Real-content coverage: there is no test that plays every lesson on frozen state with wrong-first answers and mid-lesson
  skips. The probe harness did this, and it is cheap to keep as `engine/immutability.real.test.ts`.

## ENG-19 Performance: whole-lexicon scans on every tap
- Severity: nit. Confidence: high (code). NEW.
- Location: `text/word-gloss.ts:97-109` (`hitsFor`: `lexiconItemForms` + `normalizeArabic` for every item on every tap),
  `lookupHebrewGloss`, `introducedIdsAt` (`lessonOrder.indexOf` per item), `mistakes.ts` `itemsForHebrew` / `itemsForTranslit`.
- Best fix (S): build WeakMap-cached indexes (normalized form → items, Hebrew meaning → items, lesson → position), as
  `lexiconIndex` and `singleWordIndex` already do.

---

## Improvement ideas (not defects)
- **Return the matched candidate** (`CheckResult.matched`, the index) for typed and spoken answers. ENG-02 needs it, and the
  feedback sheet could show "you said the alternative X" instead of always the first answer.
- **Detect the script of typed input** (Hebrew letters vs Arabic) instead of trusting the mode toggle: an answer typed in
  the other script is currently just `wrong`.
- **One word-alignment core** for typo tolerance, blame (`blameTypedWords`) and the diff, so all three agree on which word
  was wrong. This prepares ENG-01.
- **Gender-aware speech feedback**: when ENG-03 detects the other form, say so in the sheet ("פנית לגבר") rather than a
  plain miss.
- **Number table** shared by speech, typing and the validator (ENG-07).
- **Keep the frozen-state real-content harness** (ENG-18) as a regression test; it would also catch future accidental
  mutation in `recordSignals` / `markMistake`, which mutate a fresh copy by design.
- `glossConcealFor` ignores its `gender` argument (`void gender`); either drop the parameter or use it to conceal only the
  learner's form.
