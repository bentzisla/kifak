# Audit: app screens and flows outside the lesson player (UX)

Scope: Expo Router routes in `apps/mobile/src/app/`, features learn, onboarding, profile/settings, account (as it touches flows), friends, words, reports, whatsNew, reminder, errors, boot, characters, storage, practice and lesson-complete (as screens). Compared against docs/01-product-spec.md, docs/screens/*, ADRs 0005, 0007, 0010, 0011, 0016. Read-only; every finding below was checked in the code at HEAD c78e4bbb (app version 1.9.67).

Screenshots: `apps/mobile/e2e-shots/*.png` (132 files) are all dated **2026-10-09** (fail.png 2026-10-02), i.e. before the UI redesign R6–R10 (1.9.39–1.9.57). They show the old layout ("סקשן 1", the level card on Learn, boxed stats). They are git-ignored local artifacts and are **not** a reliable picture of the current UI; I used them only for bidi/RTL sanity of numbers (fine) and relied on the code for everything else.

Severity: critical / high / medium / low / nit. Confidence: how sure I am the behaviour happens as described (verified in code unless noted).

Counts: critical 0 · high 2 · medium 7 · low 16 · nit 8 (33 findings), plus 7 KNOWN items re-verified.

---

## Findings

### UX-01 · "המילים שלמדת" and the Practice word count include words from lessons not studied yet (off by one lesson per finished checkpoint)
- **Severity:** high · **Confidence:** high
- **Location:** `packages/core/src/text/word-gloss.ts:273`; callers `apps/mobile/src/features/words/WordsScreen.tsx:53`, `apps/mobile/src/features/practice/PracticeScreen.tsx:28`, `apps/mobile/src/features/words/learned.ts:30-33`; path built in `apps/mobile/src/data/content.ts:151-152`.
- **Evidence:** `learnedVocabulary` does `new Set(args.lessonOrder.slice(0, args.nextIndex))`. `lessonOrder(course)` lists **lessons only**, but `nextIndex` is `s.path.nextIndex`, an index into the **path steps**, and `buildPath` pushes a `checkpoint` step after every unit's lessons. After finishing unit k's checkpoint, `nextIndex` is k larger than the number of lessons done, so the slice reaches k lessons ahead. Example: after u01 (5 lessons + checkpoint) `nextIndex = 6` → u02.l1 is "learned" before it was opened; at u20 the screen lists roughly four units of words the learner never met. `learned.test.ts` only uses a toy `lessonOrder` with no checkpoints, so tests pass.
- **Why it matters:** the learned-words list is the learner's honest picture of what they know (ADR 0016 §3); it shows untaught Arabic as "learned", spoils upcoming lessons, inflates the Practice card count ("N מילים וביטויים"), and its self-test mode quizzes words never taught. The number also disagrees with Profile's "מילים וביטויים שלמדת" (counted from cards).
- **Best fix:** pass the number of completed **lessons**, or better change `learnedVocabulary` to take the set of completed lesson ids: `steps.slice(0, nextIndex).filter(s => s.kind === 'lesson').map(s => s.lessonId)` (also correct after test-out, which marks lessons completed). Add a test with interleaved checkpoint steps and one on the real course (nextIndex after u01's checkpoint must not include u02.l1). Effort S.
- **Status:** NEW

### UX-02 · The name the learner sets on Profile never reaches the account: friends see the Google name
- **Severity:** high · **Confidence:** high
- **Location:** `apps/mobile/src/features/profile/ProfileScreen.tsx:24-34` (NameField saves `prefs.name` only); `apps/mobile/src/features/account/store.ts:273` (`updateDisplayName`, **no caller anywhere** in `src/`); `apps/mobile/src/features/account/AccountCard.tsx:35` and `AccountScreen.tsx` SignedInView (show `prefs.name` first); `docs/01-product-spec.md` §10 ("שם (נשמר במכשיר, ובחשבון מחובר גם בשרת)"); `docs/screens/account.md:99`.
- **Evidence:** grep for `updateDisplayName` finds only its definition. The backend `PATCH /v1/me` (`backend/api/src/routes/me.ts:47-55`) is the only way to set `display_name`; nothing in the backend reads `prefs.name` from sync events. The account copy `nameError.*` and friends `nameInvalid` exist but are never shown.
- **Why it matters:** the learner sees "דנה" on their own Profile and Account card and assumes friends see that too, but followers, search results, invite landings and nudges show the Google display name (often a full real name). That is both a confusing mismatch and a privacy surprise (the learner chose a nickname precisely to avoid the real name). The spec says the name is saved on the server when signed in.
- **Best fix:** when signed in, `NameField.save` also calls `useAccountStore.getState().updateDisplayName(trimmed)` and shows `nameErrorText(result)` under the field on failure (offline: keep local and retry on next sync/foreground, or show `nameError.network`). Decide the source of truth (recommended: the server name, mirrored into `prefs.name` on sign-in so both stay equal). Raise `maxLength` consistency (field 30, server 40). Effort S–M.
- **Status:** NEW

### UX-03 · "איפוס התקדמות" (guest) leaves the learner inside the app in a half-new state: no onboarding, masculine address, Section 0 banner
- **Severity:** medium · **Confidence:** high
- **Location:** `apps/mobile/src/features/profile/ResetProgress.tsx:24-32` (no navigation after `resetProgress()`); `apps/mobile/src/data/store/progress.ts:278` (`prefs: { ...defaultPrefs }`); `apps/mobile/src/data/types.ts:37-52` (`onboarded: false`, `addressGender: 'm'`, `includeSection0: true`); `apps/mobile/src/app/index.tsx:6-7` (the only onboarding redirect); `apps/mobile/src/features/learn/LearnScreen.tsx:617`.
- **Evidence:** after confirming, the modal closes and the learner stays on Settings. Prefs are defaults, so a female learner is addressed in the masculine until the next cold start, the name is gone, Learn shows Section 0 ("פתיחה · צלילים · היחידות יתפרסמו בהמשך" and a "בקרוב" unit card) because `includeSection0` is true again, and What's new is suppressed (`onboarded` false). Onboarding only appears at the next cold start via `/`, after which it `replace`s to u01.l1.
- **Why it matters:** the reset promises a fresh start but delivers a confusing intermediate state with wrong gendered Arabic.
- **Best fix:** after a guest reset, `router.replace('/onboarding')` (dismiss the stack first). Optionally keep `addressGender` and `name` (they are not "progress"); the copy says "ההגדרות יימחקו", so if kept, update the copy. Effort S.
- **Status:** NEW

### UX-04 · An invite link opened on a fresh install skips onboarding entirely
- **Severity:** medium · **Confidence:** medium-high (traced in code, not run)
- **Location:** `apps/mobile/src/features/friends/InviteLandingScreen.tsx:50-53` ("לא עכשיו" → `router.replace('/learn')`), `:56-57`, `:128` (after following → `/(tabs)/friends`); no onboarding guard in `src/app/_layout.tsx` or `src/app/(tabs)/_layout.tsx`; `docs/screens/add-friend.md:23`.
- **Evidence:** a cold start on `arabicduolingo://add/<code>` or web `/add/<code>` bypasses `src/app/index.tsx`, the only place that sends a non-onboarded learner to `/onboarding`. Every exit from the landing (not now, back, sign in and follow) goes into the tabs with `prefs.onboarded === false`: default masculine gender, no daily goal choice, Section 0 banner (see UX-03), and the pending-invite logic waits for an `onboarded` that the UI never asks for. The spec only says the code is remembered until onboarding is done.
- **Why it matters:** an invite is exactly how many new learners will arrive (ADR 0007/0010); their first impression is a Learn screen that addresses a woman as a man and never asks.
- **Best fix:** a small guard in the root (or tabs) layout: when `ready && !prefs.onboarded` and the route is not `/onboarding` (or `/add/*`, `/account` while signing in), `Redirect` to `/onboarding`; the landing's exits go to `/onboarding` when not onboarded; the remembered invite then opens after onboarding as designed. Effort S.
- **Status:** NEW

### UX-05 · On the web the reminder is promised and switched on, but nothing is ever sent
- **Severity:** medium · **Confidence:** high
- **Location:** `apps/mobile/src/features/reminder/reminderLogic.ts:74-76` (`reminderEnabled: scheduled || isWeb`); `apps/mobile/src/features/reminder/reminder.ts:37` (web returns false); `apps/mobile/src/features/onboarding/OnboardingScreen.tsx:189-206`; `apps/mobile/src/features/profile/SettingsScreen.tsx:117-133, 277-292`; spec `docs/01-product-spec.md` §9 ("לא פועלת ב-web").
- **Evidence:** onboarding step 4 on web says "{בחר|בחרי} שעה, ונשלח תזכורת קצרה פעם ביום" and "יוצאים לדרך" records `reminderEnabled: true`; Settings shows "תזכורת יומית" on and a time picker. The scheduler is a no-op on web.
- **Why it matters:** the learner trusts a reminder that will never come (ADR 0016: regular practice without pressure relies on it); it looks like a broken feature.
- **Best fix:** on web, skip onboarding step 4 (3 steps) and in Settings replace the switch with one line "תזכורות יומיות זמינות באפליקציה לטלפון". If the PWA gets Web Push later, revisit. Effort S.
- **Status:** NEW

### UX-06 · No privacy policy link anywhere, although Google sign-in collects name, email and photo
- **Severity:** medium · **Confidence:** high
- **Location:** `apps/mobile/app.json:72` (`"privacyPolicyUrl": ""`); `apps/mobile/src/features/account/AccountScreen.tsx:274` (link hidden when empty); `apps/mobile/src/features/account/copy.ts:44`; Settings "אודות" (`SettingsScreen.tsx:312-327`) has none either.
- **Evidence:** the sign-in screen says "נשמור את ההתקדמות שלך ואת השם, האימייל והתמונה מחשבון Google" with no policy to read; Settings' About shows only the version and one sentence.
- **Why it matters:** Google OAuth verification and the Play Store data-safety form require a reachable privacy policy for an app with sign-in; learners deciding whether to sign in have nothing to read. ADR 0018 step 2 already lists "privacy policy first" (I21), but the accounts shipped without one.
- **Best fix:** publish a short Hebrew policy (a static page the Worker already serves, next to the deletion page), set `privacyPolicyUrl`, and add a "מדיניות פרטיות" row to Settings > אודות as well. Add an open-items row until it exists. Effort S (code) + owner text.
- **Status:** NEW (related to I21's "privacy policy first", which only covers learning stats)

### UX-07 · Web on a desktop or tablet stretches every screen to the full window width
- **Severity:** medium · **Confidence:** high (code; not checked in a browser)
- **Location:** `apps/mobile/src/ui/Screen.tsx` (no `maxWidth`); `apps/mobile/src/app/+html.tsx`; `apps/mobile/public/` (no CSS); tab bar in `src/app/(tabs)/_layout.tsx`.
- **Evidence:** no `maxWidth` exists in `src/ui` or any screen (grep). `Button fullWidth`, the Continue hero, cards and the tab bar span the whole browser window.
- **Why it matters:** ADR 0007 §5 ships the web app; on a laptop the Continue button is ~1800 px wide, lines of Hebrew run across the screen, and the "phone app" layout looks broken. e2e runs in a phone-sized viewport so it never shows.
- **Best fix:** on web, center the root `Stack` in a column (`maxWidth: 560`, `width: '100%'`, `alignSelf: 'center'`) in `_layout.tsx` (and constrain the tab bar the same way), with the page background outside the column. Effort S.
- **Status:** NEW

### UX-08 · iOS microphone permission text says recordings are not kept, but "הקול שלך" keeps them
- **Severity:** medium · **Confidence:** high
- **Location:** `apps/mobile/app.json:45` ("…ולבדוק את ההגייה. ההקלטה לא נשמרת."); `apps/mobile/src/features/profile/voiceCopy.ts:3-5` (VOICE_INTRO: the first and last recording of each unit are kept; VOICE_PRIVACY: kept only on this device).
- **Evidence:** ADR 0016 §4 / I27 keep the learner's recordings on the device; the native permission string still says they are not saved.
- **Why it matters:** a false privacy statement in a system dialog (App Review rejects inaccurate purpose strings); also addresses the learner in plural ("אתכם") unlike the rest of the app. Only iOS uses this string, and iOS is not built yet (E5), hence medium.
- **Best fix:** "האפליקציה משתמשת במיקרופון כדי לבדוק את ההגייה שלך בערבית. הקלטות נשמרות רק במכשיר הזה." Effort S (needs a prebuild; fold into the first iOS build).
- **Status:** NEW

### UX-09 · A returning learner on a new phone cannot sign in before onboarding and a whole first lesson
- **Severity:** medium · **Confidence:** high
- **Location:** `apps/mobile/src/features/onboarding/OnboardingScreen.tsx` (no sign-in entry), `docs/screens/onboarding.md:5` ("ההצעה לשמור את ההתקדמות מגיעה רק אחרי השיעור הראשון"), `apps/mobile/src/features/complete/destination.ts:13`.
- **Evidence:** the only ways to the account screen are Profile, Friends and the post-first-lesson offer. A learner who already has months of progress must answer four questions and play u01.l1 (15 exercises) before the offer appears, or find Profile > account themselves after being dropped into u01.l1.
- **Why it matters:** "ההתקדמות נשמרת גם אם מחליפים טלפון" is the main promise of the account (copy.ts:25, 35); the restore path is hidden and slow, and the onboarding answers then overwrite the account's prefs.
- **Best fix:** a quiet link on onboarding step 1, "כבר יש לי חשבון", opening `/account?from=onboarding` (add the `from` value); after sign-in and the first sync, mark onboarded from the synced prefs and go to `/learn`. Keep the guest-first flow unchanged. Effort M.
- **Status:** NEW

### UX-10 · The daily goal the learner picks in minutes silently becomes a different XP goal ("goal creep")
- **Severity:** low · **Confidence:** high
- **Location:** `packages/core/src/progress/xp.ts:109-117` (`adaptiveGoalXp`: 15% above the average active day, up to 2× the chosen goal); `apps/mobile/src/features/profile/SettingsScreen.tsx:190-198`; onboarding GOALS (`OnboardingScreen.tsx:19-24`).
- **Evidence:** a learner who picked "5 דקות · קליל" and studies 10 minutes a day gets a goal of up to 20 XP (10 min); each week the goal sits 15% above what they did, so "reached" keeps moving away. Settings explains it in one line ("היעד מתעדכן לפי הקצב שלך…"), onboarding not at all.
- **Why it matters:** ADR 0016 asks for regular practice **without pressure**; a goal that always outruns the learner is the opposite, and the ring's "15/20" no longer matches the minutes they chose.
- **Best fix:** only lower the goal adaptively (help a struggling learner), never raise it above the chosen minutes; or show "היעד שלך: 10 דקות (כ-20 XP)" next to the ring and offer the raise as a suggestion card. Owner decision. Effort S.
- **Status:** NEW

### UX-11 · The report confirmation is green with a check mark even when saving the report failed
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/reports/ReportHost.tsx:112` (failed → `copy.failed`), `:126-158` (`ReportToast`: always `successSoft` and `checkCircle`).
- **Evidence:** "לא הצלחנו לשמור את הדיווח" is drawn in success colours with a check icon; "הדיווח יישלח כשיהיה חיבור" also looks like "sent".
- **Why it matters:** the learner reads a green check and believes the report went through.
- **Best fix:** pass a tone with the toast (`success` / `info` / `error`) and pick colours and icon from it (the friends `toast.tsx` already has tones). Effort S.
- **Status:** NEW

### UX-12 · Raw gender markup "{נסה|נסי}" shown in a native Alert on the storage screen
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/storage/StorageScreen.tsx:56`.
- **Evidence:** `Alert.alert('אי אפשר להוריד כרגע', '…ההורדה לא התחילה. {נסה|נסי} שוב בעוד רגע.')`. Only `AppText` and `Button` resolve `{m|f}` (`ui/AppText.tsx`, `ui/Button.tsx:99`); `Alert` shows the braces literally.
- **Why it matters:** visible markup in a dialog; the same trap exists for any future `Alert`, `Share`, notification or `accessibilityLabel` string.
- **Best fix:** `heG(text, gender)` before `Alert.alert`; add a lint/test that `Alert.alert(` arguments never contain `{…|…}`. Effort S.
- **Status:** NEW

### UX-13 · No "not found" route: a mistyped or stale URL shows Expo's English "Unmatched Route" page
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/app/` has no `+not-found.tsx`.
- **Evidence:** web paths like `/settings/x`, an old shared link, or a removed route fall to Expo Router's default screen (English, with a "Sitemap" link).
- **Why it matters:** English developer UI in a Hebrew RTL app; a dead end for web users and for deep links from old app versions.
- **Best fix:** `src/app/+not-found.tsx` with Hebrew "הדף לא נמצא" and a button "למסך הלמידה" (`router.replace('/')`). Effort S.
- **Status:** NEW

### UX-14 · Back links without a fallback (Words, Storage) do nothing after a web reload or a deep link; Storage renders blank on web
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/words/WordsScreen.tsx:187` (`router.back()`), `apps/mobile/src/features/storage/StorageScreen.tsx:42` (`return null` when downloads are off, i.e. web) and `:101` (`router.back()`).
- **Evidence:** Settings, Account and Friend profile guard with `router.canGoBack() ? back() : replace(...)`; these two do not. On web `/settings/storage` is an empty white page with no way out.
- **Why it matters:** dead ends on web (reload is common there).
- **Best fix:** one shared `goBack(fallback)` helper (fallback `/practice` for Words, `/settings` for Storage) and render a short "לא זמין בגרסת האתר" with a back link instead of `null`. Effort S.
- **Status:** NEW

### UX-15 · "עוקבים" means both "Following" (button state) and "Followers" (list)
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/friends/copy.ts:42` (`followers.title: 'עוקבים'`), `:77` (`profile.following: 'עוקבים'`), `:159` (`add.following`); used at `FriendProfileScreen.tsx:328`, `AddFriendScreen.tsx:303`.
- **Evidence:** on a friend's profile the follow button turns into "עוקבים"; on the Friends tab "3 עוקבים" opens the list of people who follow **you**.
- **Why it matters:** an asymmetric follow model is already hard to grasp; the same word for both directions makes "who sees whom" unclear (privacy-relevant).
- **Best fix:** button state "במעקב ✓" (and the a11y label already says the rest); keep "עוקבים" for followers only. Effort S.
- **Status:** NEW

### UX-16 · The model voice on "הקול שלך" is called "דובר ילידי", but it is a synthetic voice
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/profile/voiceCopy.ts:14` (`model: 'דובר ילידי'`).
- **Evidence:** the model clip is the course's ElevenLabs/Azure TTS clip (ADR 0015), not a recorded native speaker; "דובר ילידי" is also unidiomatic Hebrew ("דובר שפת אם").
- **Why it matters:** ADR 0016 asks for an honest picture; learners comparing themselves to a "native speaker" should know it is a generated voice.
- **Best fix:** "ההקלטה לדוגמה" (or "הקול של האפליקציה"). Effort S.
- **Status:** NEW

### UX-17 · At the end of the published content, Learn hides the words that are due
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/learn/continueHero.ts:62-64` (`waitingLine` returns null for `finished`), `apps/mobile/src/features/learn/ContinuePath.tsx:85`, `LearnScreen.tsx:644-649`.
- **Evidence:** once every published lesson is done (u29 today), Learn shows only "כל הכבוד! סיימת את כל השיעורים שקיימים כרגע. עוד יחידות בדרך." even when 40 words are due; the hero (which carries the "N מילים מחכות לחזרה בתרגול" line) is not rendered.
- **Why it matters:** the learners most likely to sit at the end of the content (the most engaged ones) are the ones told there is nothing to do, while spaced review is what they need until u30 ships.
- **Best fix:** in the finished card add the waiting line and a "לחזרה" button to `/practice` when `dueCount > 0`. Effort S.
- **Status:** NEW

### UX-18 · Continue (and the nudge card's "יאללה, לומדים") silently do nothing when a due refresh or review step cannot be built
- **Severity:** low · **Confidence:** medium (needs the build to fail; logged as a bug path)
- **Location:** `apps/mobile/src/features/learn/LearnScreen.tsx:553-564` (`console.warn` only); `NudgeCard.tsx:34-37` calls the same `onContinue`.
- **Evidence:** when `startSectionRefresh` / `startReviewStep` returns false, the gate stays closed and the tap has no visible effect; the next lesson is not opened either (by design).
- **Why it matters:** a dead primary button with no message is the worst failure mode for a fixed-path app: the learner is stuck.
- **Best fix:** on failure, report the error (`reportError`) and open the next step anyway (the gate is a nicety, not a lock), or show "לא הצלחנו להכין את הרענון" with a "להמשיך בכל זאת" button. Effort S.
- **Status:** NEW

### UX-19 · Onboarding: Android back leaves the app and loses the answers
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/onboarding/OnboardingScreen.tsx:234-242` (only an on-screen "אחורה"; no `BackHandler`).
- **Evidence:** steps are local state on one route that replaced `/`; the hardware back exits the app; reopening starts at step 1 (the spec accepts the restart, not the exit).
- **Why it matters:** Android users habitually press back to change the previous answer.
- **Best fix:** a `BackHandler` that goes one step back while `step > 0` (as the lesson player and sheets already do). Effort S.
- **Status:** NEW

### UX-20 · Error screens are dead ends showing raw English
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/boot/InitError.tsx:17-21`, `apps/mobile/src/features/errors/ErrorBoundary.tsx:18-22`.
- **Evidence:** both show `error.message` (English, technical) as the main detail and one "לנסות שוב" button; if retry keeps failing (corrupt DB, full storage) there is nothing else: no hint, no report (reports need sign-in), no contact, no export.
- **Why it matters:** a learner with months of progress who hits a storage error is left with an English stack message and a loop.
- **Best fix:** Hebrew explanation first ("ההתקדמות שלך לא נמחקה. אפשר לנסות שוב, לסגור ולפתוח את האפליקציה, או לפנות אלינו"), the technical text collapsed under "פרטים טכניים", and a contact line (mailto) that works for guests. Effort S. (Spec for InitError is already missing: KNOWN I8.)
- **Status:** NEW

### UX-21 · The checkpoint intro does not say when speaking will not be checked
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/app/checkpoint/[unitId].tsx:77-110`; result side `LessonCompleteScreen.tsx:260-264, 298-318`.
- **Evidence:** with "תרגילי מיקרופון" or "בדיקת דיבור אוטומטית" off, the checkpoint (a speaking challenge) starts normally; only the result says "בלי בדיקת דיבור הפעם", and a test-out checkpoint then refuses to skip lessons ("כדי לקפוץ קדימה צריך בדיקת דיבור").
- **Why it matters:** the learner plays a whole test-out to learn afterwards that it could not count.
- **Best fix:** on the intro, when speaking will not be assessed, one line "המיקרופון כבוי, ולכן הפעם לא תהיה בדיקת דיבור" (and for `testOut`: "…והשיעורים לא ידולגו") with a link to Settings. Effort S.
- **Status:** NEW

### UX-22 · Settings: "בדיקת דיבור אוטומטית" is shown and switchable while "תרגילי מיקרופון" is off
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/profile/SettingsScreen.tsx:222-255`.
- **Evidence:** the two switches are independent rows; with the mic off there are no speaking exercises, so the second switch, its status line and the "הורדת ערבית לזיהוי דיבור" button have no effect.
- **Why it matters:** settings that do nothing confuse; learners cannot tell which switch turns speaking off.
- **Best fix:** disable (or hide) the speech-check row when `micOn` is false, with the note "פעיל רק כשתרגילי המיקרופון מופעלים". Effort S.
- **Status:** NEW

### UX-23 · Practice "N מילים וביטויים" and Profile "מילים וביטויים שלמדת" count different things
- **Severity:** low · **Confidence:** high
- **Location:** `apps/mobile/src/features/practice/PracticeScreen.tsx:27-30` (lexicon items introduced along the path), `apps/mobile/src/features/profile/KnowledgeCard.tsx:54` (`knownItems` over FSRS cards).
- **Evidence:** besides UX-01, a test-out marks lessons completed without creating cards, and an introduced item without a card appears in one count and not the other.
- **Why it matters:** two screens, the same label, two numbers; learners notice.
- **Best fix:** after UX-01, use one definition for both (recommended: introduced items, with the card-based "יציבות" and "כדאי לרענן" as sub-counts). Effort S.
- **Status:** NEW

### UX-24 · The end-of-section refresh row says "הושלם" for a section whose later units are not published
- **Severity:** low · **Confidence:** medium
- **Location:** `apps/mobile/src/features/learn/LearnScreen.tsx:684-695`.
- **Evidence:** `section.units.every(u => u.items.every(i => i.index < nextIndex))` is true for units with no steps ("בקרוב": u30–u32 of Section 4), so after u29 the row reads "רענון סוף החלק · הושלם" although no refresh was played and the section is not over.
- **Why it matters:** a false "done" for something that never happened.
- **Best fix:** treat a section with any `soon` unit as not finished: state `locked` with "נפתח בסוף החלק", or hide the row until every unit has content. Effort S.
- **Status:** NEW

### UX-25 · A web URL opens locked lessons and checkpoints directly
- **Severity:** low · **Confidence:** medium (opening confirmed; effect on the path not traced)
- **Location:** `apps/mobile/src/app/lesson/[id].tsx:11-37`, `apps/mobile/src/app/checkpoint/[unitId].tsx:62-75`, `apps/mobile/src/app/unit-test/[unitId].tsx`.
- **Evidence:** the routes check only the refresh/review gate when the step is the current one; any `/lesson/u20.l3` plays, with a `step` taken from the query.
- **Why it matters:** ADR 0003's fixed guided path ("the user never picks what to learn") is one URL away on web; a learner may share a lesson link and a friend lands mid-course.
- **Best fix:** a locked step (`stepStatus === 'locked'`) redirects to `/learn` (replay of done steps stays allowed). Effort S.
- **Status:** NEW

### UX-26 · Plural address in two places in an app that addresses the learner by gender
- **Severity:** nit · **Confidence:** high
- **Location:** `apps/mobile/src/features/profile/SettingsScreen.tsx:210` ("…במה שקל לכם"), `apps/mobile/src/features/profile/ResetProgress.tsx:51` ("התנתקו והסירו אותה משם… מחקו את החשבון"), also the iOS permission strings in `app.json:45-46` ("אתכם", "שלכם").
- **Why it matters:** ADR 0005 gendered singular address; everything around these lines uses `{m|f}`.
- **Best fix:** "במה שקל לכם" → "במה שקל לך"; "{התנתק|התנתקי} {והסר|והסירי}…", "{מחק|מחקי}". Effort S.
- **Status:** NEW (same class as audit M10, which fixed masculine-only copy)

### UX-27 · Number agreement: "1 ימים ברצף", "רצף: 1 ימים", "1 מילים", "1 מילים לרענון"
- **Severity:** nit · **Confidence:** high
- **Location:** `apps/mobile/src/features/profile/ProgressSummary.tsx:24`; `apps/mobile/src/features/learn/LearnScreen.tsx:127` (a11y) and `:314` (section refresh row; the review row at `:275` handles 1); `apps/mobile/src/features/words/WordsHeader.tsx:39` (`CountChip`); `LessonCompleteScreen.tsx:162` ("ימי רצף" under 1).
- **Why it matters:** the friends copy already does this right (`streakA11y`), so the app is inconsistent.
- **Best fix:** one `countHe(n, one, many)` helper ("יום אחד ברצף", "מילה אחת"); use it everywhere. Effort S.
- **Status:** NEW (audit C14 fixed one instance in core)

### UX-28 · The nudge picker previews the messages in the sender's gender
- **Severity:** nit · **Confidence:** high
- **Location:** `apps/mobile/src/features/friends/nudgeCopy.ts:40-43`, `NudgeSheet.tsx:103`.
- **Evidence:** a woman sending to a man reads "אל תשאירי אותי ללמוד לבד", which addresses a woman; the recipient sees the right form, but the sender does not know that.
- **Best fix:** render the preview with a slash form ("{תתעורר/י}") or add one caption "החבר יקבל את הנוסח שמתאים לו". Effort S.
- **Status:** NEW

### UX-29 · `/review` after a web reload says "אין מה לחזור עליו כרגע"
- **Severity:** nit · **Confidence:** high
- **Location:** `apps/mobile/src/app/review.tsx:11-13` (comment claims it is "built on demand if absent"; it is not), `:36-44`.
- **Evidence:** the review lesson lives only in memory; a reload loses it and the screen claims there is nothing to review, even with many words due.
- **Best fix:** rebuild with `startReview(new Date())` when absent (the comment's own intent), or redirect to `/practice`. Effort S.
- **Status:** NEW

### UX-30 · Profile measure label "יציבות בזיכרון" sits under a count of words
- **Severity:** nit · **Confidence:** high
- **Location:** `apps/mobile/src/features/profile/knowledgeCopy.ts:12`.
- **Evidence:** the three numbers read "120 מילים וביטויים שלמדת · 34 יציבות בזיכרון · 5 כדאי לרענן"; "34 יציבות" is not Hebrew.
- **Best fix:** label the count "מילים יציבות בזיכרון" (and "מילים לרענון" for the third), or put "יציבות בזיכרון" as a heading over the two counts. Effort S.
- **Status:** NEW

### UX-31 · Blank loading states on Friends, Friend profile, Invite landing and Account
- **Severity:** nit · **Confidence:** high
- **Location:** `FriendsScreen.tsx:34-40`, `FriendProfileScreen.tsx` (`friend-loading`), `InviteLandingScreen.tsx` (`landing-loading`), `AccountScreen.tsx:145-150` (`account-loading`).
- **Evidence:** an empty `View` while the account store initializes; on a slow device the tab is a blank page with no title.
- **Best fix:** render the screen title and the existing `FriendsSkeleton` / a spinner while `mode === 'loading'`. Effort S.
- **Status:** NEW

### UX-32 · Small copy slips
- **Severity:** nit · **Confidence:** medium (wording)
- **Location / evidence:**
  - `OnboardingScreen.tsx:117` "ערבית מדוברת, כמו שמדברים בגליל ובעיר": "ובעיר" is vague (which city?); the course is Palestinian/Israeli Levantine (CLAUDE.md). Suggest "כמו שמדברים בגליל, במשולש ובירושלים" or "ערבית מדוברת, כמו שמדברים ברחוב".
  - `reminder/reminder.ts:15` title "זמן לערבית 🌙" also fires at 08:00 and 13:00.
  - `LessonCompleteScreen.tsx:127` "סיימת. כל חזרה מחזקת" after a **lesson** under 60% (not a review).
  - `CollapseControl.tsx:26` a11y "הסתר/הצג" (masculine imperative) next to noun forms used elsewhere ("הסתרת ההסבר").
  - `docs/screens/onboarding.md:28,52` still quote "נסו שוב" and "חזרה" while the code says "{נסה|נסי} שוב" and "אחורה".
- **Best fix:** reword as suggested; nouns for a11y labels ("הצגת…", "הסתרת…"); drop the moon or vary by hour. Effort S.
- **Status:** NEW

### UX-33 · open-items row I7 looks done
- **Severity:** nit · **Confidence:** high
- **Location:** `docs/open-items.md` I7; `apps/mobile/src/features/reports/ReportSheet.tsx` ("להציג את הטקסט של הטיפ" toggle, `report-tip-text`), commit 6aa3e9de.
- **Evidence:** the report sheet already shows the reported tip's title and body, collapsed.
- **Best fix:** delete the I7 row (open-items rule: delete it in the PR that closes it). Effort S.
- **Status:** KNOWN(I7), stale row

---

## KNOWN items re-verified (still present, not repeated above)

| Open item | Still true at HEAD | Note |
|---|---|---|
| I5 locked path rows are a dead tap | yes (`LearnScreen.tsx:204, 225`, `disabled={!tappable}`) | a toast "קודם {מסיים|מסיימת}…" would fix it |
| D9 What's new is a developer log and pops up after every update | yes (`learn/WhatsNew.tsx`, Settings `WhatsNewList` expanded by default) | owner keeps it until public release |
| Report "/words (1.9.49): the filters are not clear" | partly addressed (labelled rows "מילים / סדר", switches with notes, `WordsScreen.tsx:125-182`) | "קשות לך" vs Practice's "המילים הקשות לך" ("תרגול נוסף", weakest items) still mean different sets |
| I9 reminders planned 30 days ahead | yes (`reminderLogic.ts:27`) | |
| I4 icon and splash | not re-checked visually | |
| I8 missing screen specs (report sheet, What's new, InitError) | yes (no file in docs/screens) | |
| I1 font scaling on fixed-height buttons | `maxFontSizeMultiplier` only in `ui/StatRow.tsx:49` | |

Fixed audit items checked in my scope: M5 (`useOnline` now uses expo-network), M6 (onboarding `finish()` catches and shows `onb-error`), M7 (reminder calls serialised), M10 (Practice/nudge copy neutral).

---

## Improvement ideas (UX, not defects)

1. **Practice tab badge.** Show the due count as a tab badge on "תרגול" (only when > 0, never red): reviews are the part learners forget, and the Learn hero line is easy to miss.
2. **"Next lesson" on Lesson Complete.** Next to "סיום", a secondary "לשיעור הבא" that opens the next step directly (through the same gates); fewer taps per session, which matters for the 5-minute goal.
3. **Profile order.** Today's streak/goal (`ProgressSummary`) is the 5th card, below the account card. Put Today first, then the knowledge card, then the weekly report; move the account card to the bottom (or into Settings) once signed in.
4. **Show the unit on the Continue hero.** `unitNumber` is computed but only spoken (`ContinuePath.tsx:87,152`); a small "יחידה 7 · בשוק" line tells the learner where they are without scrolling.
5. **Explain the goal ring on tap.** A tap on the ring (Learn hero) opening "היעד היומי: 20 XP, כ-10 דקות. היום: 15 XP" would make the "15/20" understandable and lead to the goal setting.
6. **Custom reminder time.** Five fixed times (08, 13, 18, 20, 22) leave out e.g. 07:00 commuters and 21:00; a time picker (or 30-minute steps) is cheap.
7. **"Streak at risk" line in the evening.** If the learner has not studied today after 18:00, one calm line on Learn "עוד לא {תרגלת|תרגלת} היום. 5 דקות שומרות על הרצף" (no pressure language, no red); ADR 0016 allows streak support that is not a freeze.
8. **Words screen: play-all / listen mode per unit.** A "השמעת היחידה" button that plays the unit's words in order with Hebrew in between turns the list into a commute listening drill (ADR 0016 §5 "fun that teaches").
9. **Remember the Words screen view.** Self-test, Arabic-first and "קשות לך" reset every visit; keep them per device (local prefs).
10. **Name editing affordance.** The Profile name field is a bare underline with the placeholder "לומד/לומדת" that reads like a name; add a pencil icon and the label "השם שלך".
11. **Friends empty state for guests.** The signed-out Friends tab could show a preview of what a friend row looks like (blurred sample) so the value of signing in is visible.
12. **Section 4 "בקרוב" units.** Show what each upcoming unit will teach (its `canDoHe` from the spec) so the end of the content feels like a roadmap, not a wall.
