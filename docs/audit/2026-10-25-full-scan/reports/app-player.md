# Audit: lesson player, speech, audio, complete, practice (apps/mobile)

Scope: `apps/mobile/src/features/{lesson,speech,audio,complete,practice}`, the routes that mount the player (`app/lesson/[id].tsx`, `app/review.tsx`, `app/checkpoint/[unitId].tsx`), `docs/screens/lesson-player.md`, `lesson-complete.md`, `practice.md`. Checked against docs/05, ADRs 0003, 0004, 0014, 0017, 0020, 0021. Read-only; nothing was run except greps. Tags: NEW, or KNOWN(<id>) from `docs/open-items.md` / `docs/plans/2026-10-audit.md`.

The audit-plan M items in this area (M2, M3, M4, M8, M9, M11, M12, M13) were checked and are fixed in the code: the recorder restores the audio mode on unmount, "play mine" uses the shared player, the permission time-box is 60 s on native, Dialogue no longer has the uncleared `setTimeout(advance)`, MatchPairs labels go through `heG`, vitest includes `src/**/*.test.ts`, and the audio trace is gated to `__DEV__`/e2e with `stopClipIfOwned`.

**Counts:** critical 0 · high 2 · medium 9 · low 12 · nit 4 (27 findings).

---

## Findings

### PLY-01 · A lesson in progress can be thrown out to /learn with no dialog when the review-step or section-refresh gate changes
- **Severity:** high · **Confidence:** medium. The logic chain is verified in code; I did not reproduce it on a device.
- **Location:** `apps/mobile/src/app/lesson/[id].tsx:19-21,34`; `apps/mobile/src/app/checkpoint/[unitId].tsx:27,73`; `apps/mobile/src/data/store/reviewStep.ts:36-60`; `apps/mobile/src/app/_layout.tsx:141-146`
- **Evidence:** `refreshFirst` is a live zustand selector: `stepIndex === s.path.nextIndex && (sectionRefreshState(s, new Date()).gate.kind === 'refresh' || reviewStepState(s, new Date()).gate.kind === 'review')`. Any store write re-runs it with a fresh `new Date()`. `reviewStepState` computes `reviewPressure(states, now, …)` from the cards at that moment, and `reviewStepGate` opens a review once pressure ≥ `REVIEW_STEP_MIN_PRESSURE`. Store writes do happen during a lesson: `refreshDay()` runs on every AppState `active` (all users), `syncNow('foreground')` runs for signed-in users, and in-lesson writes include `updatePrefs` (typing-mode toggle, the "switch to self-check" offer), `rateCard` and `markRemedyShown`. Cards from the previous lesson fall due during the next one: per audit C3 / decision D1, a first `good` is due 10 min later. So a learner who briefly leaves the app (or toggles the typing mode) after pressure has crossed the threshold gets `<Redirect href="/learn" />`. The `LessonPlayer` unmounts and the lesson is lost, with no exit dialog.
- **Why it matters:** The learner silently loses a lesson they were halfway through, and it looks like a crash.
- **Best fix:** Decide the gate once, when the route is entered. Keep the decision in a `useState(() => …)` initializer or a ref, and keep the selector only for the first render. Equivalent: skip the redirect while a `LessonPlayer` session is live. Apply the same to the checkpoint route. Add a test: render the route, flip the store so the gate turns, and assert the player stays mounted. Trade-off: none (the gate still applies at the next Continue). Effort S.
- **Tag:** NEW (made more likely by KNOWN C3/D1)

### PLY-02 · `speak_respond`: a blind "אמרתי נכון" earns the strongest grade, an honest look at the model costs a `hard`, and on a correct answer the model is never shown
- **Severity:** high · **Confidence:** high
- **Location:** `features/lesson/exercises/Speak.tsx:84-148` (`SpeakRespond`); `components/SpeakFlow.tsx:71-100` (`hideNative`, `Recorder`, `SelfCheckButtons`); `components/FeedbackSheet.tsx:139-144`; core `engine/session.ts:717-720` (`hardOutcomeOnly`); `glossHint.ts:96-98` (`submitHintMode`)
- **Evidence:** In `speak_respond` the expected answer and its clip stay hidden (`hideNative={!revealed}`) until "הצגת התשובה". Pressing that button calls `takeHint()`, so the exercise grades `hard` and is not a first-try success. The record-and-compare path ("השמעת ההקלטה שלי" then "אמרתי נכון") and the no-mic path (only "אמרתי נכון") therefore have nothing to compare against. `hardOutcomeOnly` downgrades `self` only for `say_he_to_ar`, so a blind `self ok` on `speak_respond`, a Recall kind (ADR 0019), grades `good`. After submit, the sheet shows "התשובה הנכונה" only for `wrong`/`almost`, and the in-exercise reveal button is hidden once `disabled`. A learner without a recognizer (web, many Android phones, speech check off) can finish every unit's `speak_respond` without ever seeing or hearing the model answer. `docs/screens/lesson-player.md` §3 G says "בגיליון המשוב התשובה המצופה מוצגת תמיד".
- **Why it matters:** The flow rewards not checking. It gives an inflated FSRS grade (against ADR 0016's honest picture of ability) and removes the comparison that record & compare exists for. The learner never learns the model answer.
- **Best fix:** Mirror `RecallFlow`, where the reveal follows any attempt:
  - After a recording, or after "אמרתי בקול" on the no-mic path, show the expected answer and play its clip. Do it without a hint cost, because the attempt came first.
  - Keep "הצגת התשובה" before any attempt as the paid hint.
  - Grade `self` on `speak_respond` `hard`, as for `say_he_to_ar` (extend `hardOutcomeOnly`).
  - Always show the expected answer and its audio in the feedback sheet for `speak_respond`, and for any correct production answer that differs from the canonical one.
  - Add core and helper tests.
- **Trade-offs:** A small grading change, which needs Ben's nod (it amends ADR 0019's Recall row for self-checks). **Effort:** M.
- **Tag:** NEW (I10 introduced the paid reveal but not this incentive)

### PLY-03 · "אמרתי נכון" is not always available, against ADR 0003/0004 ("I said it right always accepts")
- **Severity:** medium · **Confidence:** high
- **Location:** `components/SpeakFlow.tsx:78-100`, `181-198`, `283-286`, `391-394`, `473-491`
- **Evidence:**
  - In recognizer mode (`SttPanel`, `RecallStt`), the self-check buttons appear only after a missed result. In idle, listening and processing there is just the mic.
  - While the engine probe runs (`!speech.ready`), or while the expo-audio permission is `checking`, the screen shows only "בודקים מיקרופון…".
  - In `Recorder`, after `rec.failed` (prepare/record threw, or no URI) the screen shows only the mic and "ההקלטה לא הצליחה", with no self-ok.

  In all of these states the only way out is "לא יכול/ה לדבר עכשיו", which drops every speaking exercise for the rest of the lesson.
- **Why it matters:** If the mic or the recognizer misbehaves, a learner who did say the sentence cannot get credit for it. Their only option is to give up speaking for the whole lesson.
- **Best fix:** Always render a quiet secondary "אמרתי נכון" (a `BarSlotLink`) in every non-result state of `SpeakFlow` and `RecallFlow`; in `RecallFlow` it reveals the answer and then asks for the self-judgement. It grades `self` as today, plus `priorMisses`. Effort S.
- **Tag:** NEW

### PLY-04 · The speech-engine probe has no time-out, so speak exercises can sit on "בודקים מיקרופון…" for the whole app session
- **Severity:** medium · **Confidence:** medium-low (depends on device services)
- **Location:** `features/speech/engine.ts:91-98,124-125` (`probe`, sequential `await` over every service); `useSpeechCheck.ts:69-76,240`; `node_modules/expo-speech-recognition/android/.../ExpoSpeechRecognitionModule.kt` `getSupportedLocales` (no native time-out: it resolves only from `checkRecognitionSupport` callbacks)
- **Evidence:** `detect()` awaits `getSupportedLocales` for the default service, the Google app, every installed service and Android System Intelligence, one after another. The native side has no time-out, and some third-party services never call back. `resolveEngine()` is cached, so one hung probe keeps `ready === false` for every speak exercise until the app restarts. Combined with PLY-03, the learner sees "בודקים מיקרופון…" and nothing else.
- **Why it matters:** On some Android phones every speaking exercise can be stuck for the whole session.
- **Best fix:**
  - Wrap each `probe` in a 2–3 s `Promise.race`, recording `error: 'timeout'`, and cap `detect()` at about 6 s.
  - Pre-warm `resolveEngine()` at app start, so the first speak exercise does not pay for it.
  - With PLY-03, show self-check while not ready.

  Effort S.
- **Tag:** NEW

### PLY-05 · The mic starts while the model clip is still playing, so the recognizer or the recording can capture the native speaker
- **Severity:** medium · **Confidence:** medium
- **Location:** `components/SpeakFlow.tsx:189,278,482,590`; `features/speech/useSpeechCheck.ts:145-205`; `features/audio/useMicRecording.ts:101-115`; `useAutoPlayOnce` in `Speak.tsx:21`
- **Evidence:** `speak` autoplays the target 250 ms after mount, and the speaker and slow buttons stay live. Neither `speech.start()` nor `rec.start()` stops the shared player: `releasePlayer` stops only the learner's own "play mine" clip. Tapping the mic while the model clip plays feeds the clip to the recognizer (with phrase hints pulling it toward the sentence), which can auto-pass. Record & compare then plays back the model instead of the learner.
- **Why it matters:** The learner can get credit without speaking, and the comparison is spoiled. Both undermine the speaking skill numbers.
- **Best fix:** Export a `stopAllAudio()` from `useArabicAudio` (the existing `stopClip`). Call it at the start of `useSpeechCheck.start` and `useMicRecording.start`. Mute (disable) the speaker buttons while the mic is listening or recording. Effort S.
- **Tag:** NEW

### PLY-06 · Typing in the wrong script is graded wrong (and recorded as a mistake) instead of being caught
- **Severity:** medium · **Confidence:** high
- **Location:** `exercises/TypeAnswer.tsx:37,69-83` (`emit(t, mode)`); core `answer-match/match.ts:20-53`; `engine/answers.ts:556-566`
- **Evidence:** `TypingField` sends `{text, mode}` with the toggle's mode, whatever letters were typed. `matchTyped(input, candidates, 'ar')` compares Hebrew letters with Arabic candidates and returns `wrong`. The re-queue, the mistake classification and the FSRS `again` follow. Typing Arabic in a `type_translit` exercise (mode forced to `translit`) has the mirror effect. Spec §3.1 E2 says no Arabic-keyboard tip exists. RN cannot switch the OS keyboard, so remounting on a mode switch does not help.
- **Why it matters:** A Hebrew speaker with only a Hebrew keyboard who forgot the toggle sees a correct answer marked wrong. This teaches nothing and corrupts the scheduler.
- **Best fix:** Detect the script in `emit`: Hebrew letters set mode to `translit` and Arabic letters to `ar`, wherever `canTranslit` allows. Flip the toggle visibly, with a one-line note ("זיהינו תעתיק עברי"). Where the other script is not answerable (`type_translit` with Arabic, or `type_ar` without translit), disable "בדיקה" and show "{החלף|החליפי} מקלדת לעברית/ערבית". Optionally guard in core as well: `wrong` plus `scriptMismatch`, with no mistake recorded. Effort S–M.
- **Tag:** NEW

### PLY-07 · Hebrew prompts containing any `{…}` markup lose all tap-glosses and production hints (ADR 0020 §5): about 150 exercises
- **Severity:** medium · **Confidence:** high
- **Location:** `components/WordGloss.tsx:198-204`; callers that pass raw authored text: `Speak.tsx:57` (`say_he_to_ar` promptHe), `TileBuild.tsx:28`, `TypeAnswer.tsx:136`, `ArabicChoices.tsx:50`. FillGap and Dialogue already call `heG` first.
- **Evidence:** `if (!glossable || text.includes('{')) return <AppText>…` renders the whole sentence as plain text. A grep of `content/units` finds 389 `promptHe`/`situationHe`/`meaningHe` lines with braces, near 72 `say_he_to_ar`, 63 `tile_build`, 7 `type_ar` and 6 `translate_select` exercises (e.g. `מה {שלומך|שלומך}?`, `אני {בסדר|בסדר}, ברוך השם`). In those, no prompt word opens its Arabic. The hint feature is silently missing, while identical exercises without braces have it.
- **Why it matters:** Hints work in some exercises and not in others with no visible reason, so a learner who needs a word's Arabic gets nothing.
- **Best fix:** In `GlossableHebrew`, resolve learner gender first (`heG(text, gender)` via the store). Then split rich text with `splitRich` and gloss only the plain segments, keeping `{ar:}`/`{b:}` segments as styled spans. Add a unit test over the course: every hint-kind prompt yields at least one glossable word where its answer has an introduced item. Effort S–M.
- **Tag:** NEW (related KNOWN I14: the braces in the prompts themselves)

### PLY-08 · Feedback "התשובה הנכונה" for typing: translit mode shows only Hebrew letters, and the Arabic-mode speaker button is usually silent
- **Severity:** medium · **Confidence:** medium-high
- **Location:** core `engine/answers.ts:557-558` (`correctAnswer = t.mode === 'ar' ? first : translitCandidates[0]`); `components/FeedbackSheet.tsx:213-245`; `features/audio/useArabicAudio.ts:71-85`; `packages/core/src/tts/ttsKey.ts:54-56,97-115`
- **Evidence:**
  - **Translit mode:** a learner who typed in translit mode gets a Hebrew-letters string as the correct answer. `CorrectAnswer` renders it as plain Hebrew, with no Arabic script and no audio.
  - **Arabic mode:** the answer is a plain string. `resolveTarget` finds a clip only when the whole string is a lexicon item. For a sentence it builds `{ar, heTranslit: ''}`, and `ttsInputText` then keys the clip on the raw Arabic. The manifest keys clips on the phonetic text from `heTranslit`, so no clip matches. The enabled speaker button does nothing.
  - This also covers every `say_he_to_ar` played as `type_ar` with speaking off.
- **Why it matters:** At the moment of correction, the course's audio-first model answer is missing or broken.
- **Best fix:**
  - Have `checkTyping` return an `ArText` (`{ar: first, heTranslit: <the exercise's or the lexicon's translit>}`), and for `sayHeToArAsTypeAr` the original target `ArText`. Always show Arabic plus translit, and the learner's own translit line when they typed in translit.
  - Add `hasClip(target)` in `useArabicAudio` and hide or mute the button when there is no clip.

  Effort M.
- **Tag:** NEW

### PLY-09 · No exit guard on web (browser back or reload) or iOS swipe-back, and no resume: progress is lost without a word
- **Severity:** medium · **Confidence:** high
- **Location:** `LessonPlayer.tsx:491-504` (BackHandler, Android only); `app/_layout.tsx:196` (`<Stack screenOptions={{ headerShown: false }} />`, no `gestureEnabled:false` for lesson routes); `ExitDialog.tsx:29-31`
- **Evidence:** On Android the hardware back opens `ExitDialog`. On web (an official target, ADR 0007), browser back or a reload unmounts the player at once, with no `beforeRemove`/`usePreventRemove` and no `beforeunload`. On iOS the edge swipe pops the screen. The session lives only in React state, and spec §2/§12 lists `session_snapshot` as not built.
- **Why it matters:** A mis-swipe or a tap on the browser's back button silently discards several minutes of work.
- **Best fix:**
  - Use React Navigation `usePreventRemove(session.completedGraded > 0 && !finishing, …)` to open `ExitDialog` on any navigation away. Add `beforeunload` on web, and `gestureEnabled:false` on the lesson, review and checkpoint routes.
  - Next step: persist a `SessionState` snapshot (cursor, queue, attempts) per lesson for 24 h, with a "להמשיך את השיעור?" row on Learn. Core's session is serialisable and immutable, so this is cheap.

  Effort S for the guards, M for resume.
- **Tag:** NEW (the spec lists it as unbuilt; it is not in open-items)

### PLY-10 · A failure to save the lesson result is invisible
- **Severity:** medium · **Confidence:** high
- **Location:** `LessonPlayer.tsx:479-486`; `app/review.tsx:24-31`; `complete/LessonCompleteScreen.tsx:110-111`
- **Evidence:** `recordLessonResult` errors are only `console.warn`ed. The complete screen falls back to `summary` numbers and shows the normal "כל הכבוד!" with XP. The path does not advance and nothing tells the learner.
- **Why it matters:** The learner believes the lesson counted. Next time it is still the current step, or the streak is missing, with no explanation.
- **Best fix:** Carry `persistFailed: true` in `useLastResult`. Show a clear line ("לא הצלחנו לשמור את השיעור הזה") with a "לנסות שוב" button that re-calls `recordLessonResult` (the summary is in memory), and report it through `/v1/client-errors`. Effort S.
- **Tag:** NEW

### PLY-11 · Player re-renders recompute every word's gloss with full lexicon scans, and the gloss context changes on every render
- **Severity:** medium · **Confidence:** medium (static analysis; not profiled)
- **Location:** `LessonPlayer.tsx:281-283,322,335-338`; `components/WordGloss.tsx:123-124`; core `text/word-gloss.ts:97-108` (`hitsFor`), `context-gloss.ts:139-150` (`wordMeanings`)
- **Evidence:**
  - `const revealed = … : []` creates a new array on every render, so `isRevealed` and then `glossApi` get a new identity each time. Every `GlossWord` therefore re-renders on every keystroke (`setAnswer`), every `intra` update and every hint toggle.
  - Each `GlossWord` render calls `api.tapGloss` just to decide `hasGloss`. `wordMeanings` tries up to 3 spelling variants, and each variant runs `lookupWordGloss` and `lookupHomographGlosses`. Both call `hitsFor`, which scans all of the roughly 860+ lexicon items and normalises every form.
  - A dialogue with 10 bubbles (60+ words) costs several hundred thousand normalisations per render.
- **Why it matters:** This is jank on low-end Android, the very check that open-items I29 still waits on.
- **Best fix:**
  - Use a module-level `EMPTY_REVEALED` constant.
  - Memoise `tapGloss` results per `(group, index, showing, hintMode)`.
  - Build a normalised-form index per lexicon object in core (a WeakMap, like `singleWordIndex`) so `hitsFor` is a map lookup.

  Effort S (constant) + M (index).
- **Tag:** NEW (related KNOWN I29)

### PLY-12 · The speech fallback lasts one exercise: denied permission, network errors and silence cost a dead mic tap on every speak exercise
- **Severity:** low · **Confidence:** high
- **Location:** `components/SpeakFlow.tsx:52-57,364-368`; `useSpeechCheck.ts:153-158,123-133`
- **Evidence:** `fellBack` is component state, and only `language-not-supported` marks the engine unsupported. With a permanently denied recognizer permission, or offline on the Google online service, each speak exercise shows the recognizer mic. The tap fails, the UI silently switches to record & compare, and the learner must tap and speak again. A `no-speech` error (the learner paused) also switches that exercise to recording for good.
- **Why it matters:** The learner says the line, nothing visible happens, and the screen changes under them.
- **Best fix:** Keep a session-level `fallbackReason`: a denied permission ends the recognizer for the app session, and network errors end it for N minutes. On `no-speech`, return to idle with "לא שמענו כלום, {נסה|נסי} שוב" instead of falling back. Show a one-line note when falling back. Effort S.
- **Tag:** NEW

### PLY-13 · `markWords` marks the wrong sentence and words in the "שמענו" result
- **Severity:** low · **Confidence:** high
- **Location:** `components/SpeakFlow.tsx:109-125`; core `answer-match/match.ts:230-247`
- **Evidence:**
  - `markWords` picks the expected sentence with the most missed tokens, and on a clean pass always the first one.
  - It ignores `SpeechResult.expectedText`/`missedIndices`, which core already returns. Core may also have matched a `basOrderVariants` reordering that is not in `expected`.
  - A repeated word is marked missed at every occurrence.
  - So a learner who said `alsoAccept[1]` sees `expected[0]`'s words.
- **Why it matters:** The marked words do not match what the learner said, which confuses them about what to fix.
- **Best fix:** Render `result.expectedText.split(' ')` with `missedIndices`, mapped back to the vocalised display, and add a unit test. Effort S.
- **Tag:** NEW

### PLY-14 · Dialogue `select` lines and story checks are graded on the first tap; standalone choice exercises use "בדיקה"
- **Severity:** low · **Confidence:** high
- **Location:** `exercises/Dialogue.tsx:562-571` (`onChange → onCommit`); `exercises/Story.tsx:158-168`; `ChoiceList.tsx:38-41`
- **Evidence:** One tap is the graded first attempt. In `translate_select`, `listen_select` and the other choice exercises, a tap only selects and "בדיקה" confirms.
- **Why it matters:** A fat-finger tap on a long option list is graded wrong, and the two flows behave inconsistently.
- **Best fix:** Either a select-then-confirm step inside the task card, or accept the instant model but make the first-attempt grade ignore a tap reversed within ~600 ms. The first is simpler and consistent. Effort S.
- **Tag:** NEW

### PLY-15 · The feedback sheet announces raw gendered markup to screen readers, and twice on Android
- **Severity:** low · **Confidence:** high
- **Location:** `components/FeedbackSheet.tsx:77,80-86,103`
- **Evidence:** `announceForAccessibility(title)` receives `'כמעט. {שים|שימי} לב לכתיב'` unresolved (only `AppText` resolves `{a|b}`). The sheet also has `accessibilityLiveRegion="assertive"`, so TalkBack reads it again.
- **Why it matters:** Screen-reader users hear the braces and both gendered forms, then hear the verdict a second time.
- **Best fix:** Announce `heG(title, gender)`, and drop either the live region or the manual announce on Android. Effort S.
- **Tag:** NEW

### PLY-16 · `fill_gap`: the sentence's accessibility label speaks the answer
- **Severity:** low · **Confidence:** medium
- **Location:** `exercises/FillGap.tsx:33`
- **Evidence:** `accessibilityLabel={sentence.heTranslit}` is the full transliteration, including the gap word. The visible line uses `gapTranslit` to hide it.
- **Why it matters:** A screen-reader user hears the answer before choosing.
- **Best fix:** Use the `gapTranslit(...)` string, with the gap spoken as "חסרה מילה". Effort S.
- **Tag:** NEW

### PLY-17 · Screen-reader gaps in the player
- **Severity:** low · **Confidence:** high
- **Location:**
  - `TileBuilder.tsx:68-100`: tiles have no labels. Arabic is read by the Hebrew voice, and used bank tiles keep invisible text.
  - `FillGap.tsx:61-74`: options have no translit label.
  - `Dialogue.tsx:333`: the TypingRow label is always masculine ("מקליד").
  - `AudioButton.tsx:28-32`: a muted button is not `disabled` in `accessibilityState`.
  - `LessonPlayer.tsx`: focus is not moved to the new exercise's prompt or to the sheet's "המשך" when they appear.
- **Evidence:** As listed under Location.
- **Why it matters:** TalkBack/VoiceOver users cannot tell tiles apart and lose focus at each step.
- **Best fix:** Use translit-based labels, as `ArabicChoices` already does (`a11y: heTranslit + ', ערבית'`). Hide used tiles from accessibility (`accessibilityElementsHidden`). Make the typing label gendered. Set `accessibilityState.disabled` on muted buttons. Call `AccessibilityInfo.setAccessibilityFocus` on the prompt header when `showing` changes and on "המשך" when feedback opens. Effort S–M.
- **Tag:** NEW (I3, the focus ring, is related but different)

### PLY-18 · "לא יכול/ה לדבר עכשיו" after the answer was revealed turns a recall into copying
- **Severity:** low · **Confidence:** high
- **Location:** `components/SpeakFlow.tsx:417-419` (the link stays after `revealed`); `Dialogue.tsx:537`; core `skipSpeakingFromHere` (session.ts:940-951)
- **Evidence:** In `say_he_to_ar`, after a recording or a recognizer miss, the Arabic card is on screen and the link is still offered. Pressing it converts the slot to `type_ar` in place with the answer visible, and the typed answer grades as recall (`good`). Dialogue `say` lines behave the same (`revealed[cur]` stays shown in the bubble).
- **Why it matters:** A typed copy of an answer the learner has just seen is recorded as a real recall, which inflates the grade.
- **Best fix:** Hide the link once `revealed`, or submit the current exercise as `self` not-ok/skipped before converting the rest. Effort S.
- **Tag:** NEW

### PLY-19 · Silent or failed clips leave no trace: a speaker that does nothing, and a "playing" state that can stick
- **Severity:** low · **Confidence:** medium
- **Location:** `features/audio/useArabicAudio.ts:106-108,195-241`; `AudioButton.tsx`
- **Evidence:** A missing clip calls `onEnd(true)` with no UI hint, which spec §4.3 says is intended ("no toast"). A clip whose load fails asynchronously never fires `didJustFinish`, because only that status is listened to. `currentHooks` and `playing` then stay set, and the button stays in its deep "playing" fill until another clip plays.
- **Why it matters:** In listening exercises a silent button reads as "the app is broken", and it is unreported.
- **Best fix:** Listen for `playbackStatusUpdate` errors and an `isLoaded` time-out, then `endClip()` and report through `/v1/client-errors` with the clip key. Pass a `hasClip` flag to `AudioButton` to grey it out. Effort S.
- **Tag:** NEW

### PLY-20 · Missing tests for pure speech and audio logic, and no player-flow tests
- **Severity:** low · **Confidence:** high
- **Location:** `features/speech/locale.ts` ("Pure, so it can be unit-tested", but no test); `speech/session.ts` (`recordAttempt`); `useSpeechCheck` state machine; `SpeakFlow.markWords`; `useArabicAudio` ownership (`stopClipIfOwned`, `playLocalFile`); `useMicPermission` settle rules
- **Evidence:** The only `*.test.ts` files under lesson, speech, audio, complete and practice cover helpers such as `glossHint`, `storyFlow`, `dialogueRetry` and `keyboardPadding`. Nothing exercises the speech fallback, the time-outs or the hint/footer keying in `LessonPlayer`, and web e2e cannot run the recognizer.
- **Why it matters:** PLY-03, PLY-04, PLY-12 and PLY-13 would have shown up in tests.
- **Best fix:**
  - Extract the recognizer state machine into a pure reducer (events → state, timers as inputs) and test the error, time-out, silence and permission paths.
  - Test `pickArabicLocale`, `recordAttempt` and `markWords`.
  - Test the clip-ownership logic with a fake player.

  Effort M.
- **Tag:** NEW (KNOWN M11, the include glob, is fixed)

### PLY-21 · `docs/screens/lesson-player.md` contradicts the code in several lesson-flow lines
- **Severity:** low · **Confidence:** high
- **Location and evidence:**
  - `docs/screens/lesson-player.md:164` says revealing the speak_respond answer "אינה משנה דירוג" and that the sheet always shows the expected answer. In the code it grades `hard` (`submitHintMode`), and the sheet does not show it (PLY-02).
  - Line 248 says a missing clip falls back to "הקול של המכשיר (`expo-speech`)". The code is silent, per CLAUDE.md.
  - Lines 262 and 307 list the wrong-answer titles "כמעט שם" and "כמעט! שימו לב לכתיב". The code has "עוד לא" and "כמעט. {שים|שימי} לב לכתיב".
  - Line 321 says the screen-reader autoplay rule is "לא מומש", but `useAutoPlayOnce` implements it.
- **Why it matters:** These are agent-misleading docs (the audit's D-class).
- **Best fix:** Update these lines, removing the `expo-speech` claim (as D4 did in CLAUDE.md). Effort S.
- **Tag:** NEW (follows KNOWN D4/D7, which were fixed elsewhere)

### PLY-22 · `say_he_to_ar` and `speak_respond` prompts render `{m|f}` halves that are identical, and an unhinted Hebrew prompt is the only cue
- **Severity:** nit · **Confidence:** high
- **Location:** content, e.g. `u01-greetings/l*.yaml`: `מה {שלומך|שלומך}?`
- **Evidence:** This is KNOWN I14 (Ben to read the prompts). It is noted here because together with PLY-07 it is also what disables the hints.
- **Why it matters:** The braces are what switch hints off in these prompts.
- **Best fix:** Fix the code (PLY-07); the copy cleanup stays with I14.
- **Tag:** KNOWN(I14)

### PLY-23 · Leaving during "שומרים…" still jumps to the complete screen
- **Severity:** nit · **Confidence:** medium
- **Location:** `LessonPlayer.tsx:466-488,500-504`
- **Evidence:** While `recordLessonResult` is awaited, the header close stays active. "יציאה" calls `router.back()`, and the pending `router.replace('/lesson-complete')` then fires from Learn.
- **Why it matters:** An unexpected screen jump after the learner chose to leave.
- **Best fix:** Hide or disable close once `finishing.current` is set, or skip the replace when the route is no longer focused. Effort S.
- **Tag:** NEW

### PLY-24 · Nested vertical `ScrollView`s in tip and grammar cards
- **Severity:** nit · **Confidence:** high
- **Location:** `exercises/GrammarTip.tsx:18`, `exercises/TipCard.tsx:14`
- **Evidence:** Each card wraps itself in a `ScrollView` inside the player's body `ScrollView`.
- **Why it matters:** On Android, nested same-axis scrollers can swallow the outer scroll or the gestures.
- **Best fix:** Use a plain `View`. Effort S.
- **Tag:** NEW

### PLY-25 · Practice: `start()` has no catch, and the singular word count is wrong
- **Severity:** nit · **Confidence:** high
- **Location:** `features/practice/PracticeScreen.tsx:43-53,145,156`
- **Evidence:** A throw in `startReview` becomes an unhandled rejection with no message. `wordCount === 1` renders "1 מילים וביטויים".
- **Why it matters:** A silent failure on the review button, and a grammar slip in the count.
- **Best fix:** Catch and set `empty`. Add a singular branch ("מילה אחת"). Effort S.
- **Tag:** KNOWN(M10), partly: "התחל חזרה" is fixed, the singular form is not

### PLY-26 · Voice capture can silently keep nothing
- **Severity:** low · **Confidence:** low
- **Location:** `components/SpeakFlow.tsx:155-158,169-172`; `useSpeechCheck.ts:115-117`
- **Evidence:** `keep()` reads `speech.recording()` 600 ms after a passing result. The URI arrives with the `audioend` event, which is not guaranteed to come before then. A `null` keeps nothing and logs nothing.
- **Why it matters:** The "הקול שלך" card (ADR 0016 §4) may be empty with no explanation.
- **Best fix:** Wait for `audioend` (a promise with a 2 s cap) before `keep`, and log a miss. Effort S.
- **Tag:** KNOWN(I27) (the phone check is pending; this race is an extra detail)

### PLY-27 · Keyboard and back handling details
- **Severity:** low · **Confidence:** high
- **Location:** `LessonPlayer.tsx:491-498`; `TypeAnswer.tsx:69-99`
- **Evidence:**
  - Android back with the word-gloss popup open opens the exit dialog instead of closing the popup.
  - On web, after Enter submits, the input is disabled and focus is lost. Enter does not press "המשך", so keyboard-only users must tab to it.
  - `TextInput` sets no `autoComplete="off"` / `importantForAutofill="no"`, so Android autofill can offer names or emails in the answer field.
- **Why it matters:** Small frictions for keyboard users and on Android.
- **Best fix:** Close the gloss first in the BackHandler. Focus "המשך" (or listen for Enter) when the sheet opens on web. Add the autofill props. Effort S.
- **Tag:** NEW (I3 covers focus rings only)

---

## Top 10

1. PLY-01 (high): a mid-lesson redirect to /learn when the review-step or refresh gate flips (any store write, e.g. app foreground) loses the lesson.
2. PLY-02 (high): in `speak_respond` a blind "אמרתי נכון" grades `good`, looking at the model costs `hard`, and the model answer is never shown on a correct answer.
3. PLY-03 (medium): "אמרתי נכון" is missing in recognizer idle/listening, during the engine probe, while the permission is checked and after a recorder failure.
4. PLY-04 (medium): the engine probe has no time-out, so speak exercises can stay on "בודקים מיקרופון…" for the session.
5. PLY-05 (medium): the mic does not stop the model clip, so the recognizer or recording can capture the native speaker and auto-pass.
6. PLY-06 (medium): typing in the wrong script (Hebrew letters in Arabic mode) is graded wrong and recorded as a mistake.
7. PLY-07 (medium): prompts with `{…}` markup lose all glosses and hints, about 150 exercises.
8. PLY-08 (medium): the typing feedback answer is Hebrew letters only in translit mode, and its speaker button is silent for sentence answers.
9. PLY-09 (medium): no exit guard on web back/reload or iOS swipe, and no resume.
10. PLY-10 (medium): a failure to save the lesson result is invisible on the complete screen.

---

## Improvement ideas (UX and learning)

1. **Attempt first, then the model, everywhere.** In `speak`, `speak_respond` and dialogue speak lines in record & compare, play the model after the learner records and offer "שוב, עם הדובר" (shadowing). Keep the reveal before an attempt as the paid hint.
2. **Show the canonical answer on every correct production answer** whose form differed: typed in translit, an `alsoAccept` variant, a subject-dropped form, or a recognizer alternative. Use a small "ככה כותבים/אומרים" card with audio. This reinforces the script and the sound at no cost.
3. **"Hear it after you build it":** on a correct `tile_build`, `type_ar`, `fill_gap` or `read_select`, play the model sentence once (respecting audio off and the screen reader). `read_select` and `fill_gap` have no audio at all today.
4. **Script auto-detect plus a keyboard coach:** auto-switch the mode by the letters typed. The first time a learner uses Arabic mode, a dismissible tip explains how to add the Arabic keyboard (Android/iOS steps); spec §12 already plans `noArabicKbdTipShown`.
5. **Lesson snapshot and resume (24 h)**, with a "להמשיך?" row on Learn. Core's immutable `SessionState` makes this a small persistence task, and it removes the biggest frustration of PLY-09 and PLY-01.
6. **A session-level speech status** shown once ("זיהוי הדיבור לא זמין כרגע, בודקים בעצמנו") instead of a silent per-exercise fallback. Optionally a "בדיקה אוטומטית" toggle in the speak card itself.
7. **Keep the learner's recording after a recognizer miss** (the recognizer's `persist` audio), so "השמעת ההקלטה שלי" also exists in recognizer mode (spec §12 lists it). Hearing oneself next to the model is the strongest pronunciation feedback.
8. **Per-word replay in the "שמענו" result:** tapping a missed word plays the model clip of that word or phrase (when it is a lexicon item).
9. **Audio and translit in the intro-card gender row** (`לזכר`/`לנקבה` show bare Arabic), and play buttons on the "מילים חדשות" rows of the complete screen ("שווה עוד מבט" already has them).
10. **A haptics on/off setting** (spec §10 `hapticsOn`): haptics fire on every tap, tile and verdict.
11. **Dialogue recap:** after a dialogue, a "שוב, הפעם {אתה|את} אומר הכול" quick replay of the learner's lines from memory, which the ADR 0021 `say` flow already supports.
12. **Precompute gloss affordances** once per exercise (a list of glossable word indices) instead of on every render. This also makes tap targets predictable and lets the dotted underline show for production prompts too.
13. **Screen-reader mode:** label Arabic content by its translit, move focus to the prompt on each new exercise, and read the verdict plus the correct answer as one announcement.
