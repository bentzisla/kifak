# LIVE-UX: new-learner walkthrough of the web build

Build: local main c78e4bbb, web export with E2E_NO_ACCOUNTS=1. Settings -> "אודות" showed version 1.9.67 (the coordinator said 1.9.66). origin/main is 1.9.80, 67 commits ahead; `apps/mobile/src` differs in 87 files. Each finding below says whether origin/main still has the same code.
Method: 375x812 dark mobile viewport (Chrome via Playwright over CDP, real clicks), plus one 1280x800 desktop pass and a few light-scheme onboarding shots. The built-in browser pane was hidden and its clicks and screenshots were unreliable, so the Playwright shots are the evidence. Screenshots are in `C:\Users\bentz\AppData\Local\Temp\claude\C--dev-ArabicLearning\0c62f7e7-f082-48e3-afd1-52a2e948b8b7\scratchpad\shots\`.
Flow played: onboarding (name, masculine, 10 min, skipped reminder), u01 l1-l5 (l5 up to its dialogue), Learn, Practice, Words, Profile, Settings and What's new, and a desktop pass.
Console: the only message was an Animated `useNativeDriver` warning (a web-only fallback), no errors. The mic was requested automatically on the first speak screen and is blocked in the preview pane.
Not covered: checkpoint, the end of l5, a section refresh, and real speech recognition.

## Findings

### LIVE-01 Dotted underline on tappable Arabic looks like extra letter dots
- Severity: high. Confidence: high.
- Screens: every Arabic prompt, card, dialogue bubble and answer. Shots: `01`/`k3-l2`, `stuck-3` of l2 ("الحمد لله"), `31-dialogue-mid`, `k1-lessonrowu01l5`.
- Evidence: `WordGloss` underlines tappable Arabic with `text-decoration: underline dotted`. Under 48px blue Arabic ("آه", "مرحبا", "الحمد لله") it renders as a row of dots under the baseline. Arabic letters are distinguished by dots (ب ت ث ي ن), so a new learner cannot tell the decoration from letter dots, and a dotted line under a joined script looks like extra dots.
- Still on origin/main: yes (`WordGloss.tsx` line 164 `textDecorationStyle: on || hinted ? 'solid' : 'dotted'`).
- Why it matters: the learner is learning to read these glyphs; the decoration muddies letter shapes and could teach wrong dot counts.
- Fix: S/M. Drop the dotted line at rest; mark tappable words with a subtle background pill or a small "tap" hint shown once. Use the blue colour and the solid underline only while a word is open.

### LIVE-02 Tap targets and desktop layout
- Severity: medium. Confidence: high.
- Evidence: "הצגת הטקסט" hint on listen-select is 110x24 CSS px. The tip-card feedback pills "עזר לי" and "לא הבנתי" are 61x40 and 80x40. "הכרטיס הקודם" is 36px high. The example audio buttons are 40x40. Everything else measured 44-64px.
- Fix: S. Add `hitSlop` or `minHeight: 44`. (The web 1280px layout is covered separately in LIVE-03.)

### LIVE-03 Desktop width: no max-width container, everything stretches to 1280px
- Severity: medium. Confidence: high. Web only.
- Evidence: `40-desktop-learn`, `42-desktop-lesson`. At 1280x800 the lesson card, the progress bar and the "המשך" button span about 1250px. Learn rows stretch edge to edge, with the title at the far right and the lock or play ring at the far left. The Arabic card sits tiny in the middle of a huge empty panel.
- Still on origin/main: yes (the only `maxWidth` in `src/ui` and `src/app` is in `ArabicText`).
- Why it matters: the web app is a shipped surface (ADR 0007) and looks unfinished at desktop widths.
- Fix: S/M. Wrap the root layout in a `maxWidth: 480-560, alignSelf: 'center'` container on web.

### LIVE-04 "1 ימים ברצף" and other count grammar
- Severity: medium. Confidence: high.
- Evidence: Profile shows "1 ימים ברצף", "עוד 2 ימים לרצף של 3", "1 מתוך 30 ימים".
- Still on origin/main: yes (`ProgressSummary.tsx` line 24 uses `${streak} ימים ברצף`).
- Fix: S. Add a small `plural(n, "יום", "ימים")` helper with the dual and singular forms.

### LIVE-05 Daily goal unit mismatch: minutes chosen, XP shown
- Severity: medium. Confidence: high.
- Evidence: onboarding asks "כמה זמן ביום? 10 דקות". The Learn ring then reads "10/20" with no unit, the lesson-complete screen says "עוד 10 XP ליעד היומי", and Settings says "יעד יומי (דקות)" with "היום: XP 20". The learner never learns that 10 minutes means 20 XP.
- Fix: S. Label the ring "XP" or show "10/20 XP", and explain the minutes-to-XP link in onboarding or Settings. This is a copy question for Ben.

### LIVE-06 Locked lessons and "בקרוב" units are dead taps, plus 50+ coming-soon rows
- Severity: medium. Confidence: high for the dead tap; medium for the rest because Learn changed a lot on origin/main (249 lines in `LearnScreen.tsx`).
- Evidence: tapping `lesson-row-u01.l3` (locked) did nothing visible (`12-locked-tap`). Learn lists all 82 units. Units 30-82 are greyed "בקרוב" cards (`13-soon-unit`). A new learner scrolls past 53 dead cards to reach the end.
- Fix: S for a toast ("השיעור נפתח אחרי: מה שלומך"). M to collapse coming-soon units into one "עוד הרבה בדרך" row per section.

### LIVE-07 Match-pairs gives no feedback for a wrong tap, and the sheet contradicts itself
- Severity: medium. Confidence: medium.
- Evidence: I made one wrong pair, then four correct. Right after the wrong tap nothing visible changed. At the end every card showed a green check while the sheet was amber, titled "סיימנו!" with a "≈" icon and no list of what went wrong (`10b`/the in-pane frame; verdict was `verdict-wrong`).
- Why it matters: the learner cannot tell which pair was wrong or what the correct pairing was.
- Fix: S/M. Flash the wrong pair red briefly. In the sheet, list the pair that was missed. Do not show green checks on a pair that was first attempted wrongly.
- origin/main: `MatchPairs.tsx` changed (focus ring, layout); I did not check whether it changes this behaviour.

### LIVE-08 Warm-up review cards are labelled both "חזרה קצרה" and "חדש!"
- Severity: low-medium. Confidence: high.
- Evidence: `k1-lessonrowu01l5`. Lesson 5 opens with a "חזרה קצרה" chip and a card "חדש!" for "مَرْحَبا", a word from lesson 1. This happens after wrong answers (intro again by ADR 0019), but the UI says new and review at once.
- Fix: S. When the card is a re-intro, show "נחזור על זה" instead of "חדש!".

### LIVE-09 Icon-only "?" and check buttons in the "למה?" box
- Severity: low-medium. Confidence: high.
- Evidence: `21-tiles-wrong-feedback`, `k11-l2d`. The explanation box has two unlabeled round icon buttons ("?" and a check). Tip cards use the labelled pills "עזר לי / לא הבנתי" for the same action. The meaning ("helped" vs "unclear") is not discoverable.
- Fix: S. Use the same labelled pills or add `aria-label` and visible text.

### LIVE-10 Wrong-answer sheet is tall and clips its own explanation
- Severity: medium. Confidence: high.
- Evidence: `21-tiles-wrong-feedback`. The sheet covers about 45% of a 812px screen and hides the learner's own answer tiles. The "למה?" text is clipped behind the "המשך" button ("עם ـِك." cut off). In the dark theme a bright white native scrollbar with arrows appears at the far left of the screen (web only).
- Fix: M. Cap the sheet height and put the explanation in an internal scroll region with a styled or hidden scrollbar. Keep the learner's answer visible above the sheet. On web add `scrollbar-color`.
- origin/main: `FeedbackSheet.tsx` changed (8 lines); I did not check the scrollbar.

### LIVE-11 Profile statistics can mislead a first-week learner
- Severity: medium. Confidence: medium-high.
- Evidence: `15b-profile-full`. After one lesson at 57% accuracy it says "100% מהמילים החשובות בזיכרון" and "הדוח השבועי: 4 מילים שהתחזקו". It also says "ענית בקול על תרגיל דיבור אחד ב-7 הימים האחרונים" although I only tapped "אמרתי נכון" (the mic was unavailable). Labels "0 יציבות בזיכרון" and "0 כדאי לרענן" are jargon. The two-column stats grid has an orphan stat in the second row.
- Fix: M. Hide the weekly report until it has meaningful data; count only real recognizer attempts as "ענית בקול"; rewrite the labels.

### LIVE-12 Profile is very long for a new learner
- Severity: low-medium. Confidence: medium.
- Evidence: `15b`, `16-profile-scroll1/2`. Weekly report, "what you know", account card, streak card, totals, 7-day chart, 30-day calendar, a level ladder with a "show progress to B2" button and Settings, in about 3.5 screens. Four stat blocks overlap (streak appears three times). The ghost button "הצגת ההתקדמות ל-B2" has a heavy bottom border and no other edge, so it looks cut off.
- Fix: M. Collapse or merge the stat cards; progressive disclosure.

### LIVE-13 Settings exposes a developer changelog and unexplained options
- Severity: low. Confidence: high. A known item (memory: "keep What's new until public release").
- Evidence: `17-settings-s2/s3`. Settings shows a long per-version log (1.9.67 down to 1.1.0) including phrases like "(שלא עשתה כלום)". Daily goal wraps with a lone "60" on a second row. "תעתיק עברי" defaults to "לפי השלב" with no explanation. Toggle state (knob left, tan track) is hard to read as on or off. With `E2E_NO_ACCOUNTS=1` the profile account card says "שמירה בחשבון עדיין לא זמינה בגרסה הזאת" (expected for this build).
- Fix: S. Add a one-line explanation under "לפי השלב"; make the toggle on-state clearly coloured.

### LIVE-14 Onboarding and first-run nits
- Severity: low. Confidence: high.
- Evidence: pressing Enter in the name field does nothing (`s2` log). The "המשך" button is not exposed as a button in the accessibility tree in the preview pane (`read_page` listed it as `generic`; Playwright found it by testID only). The welcome copy leaves "הרשמה." alone on the last line. The progress dots carry an aria label ("שלב 2 מתוך 4") but nothing visible, which is fine.
- First lesson: the first card has no instruction ("what do I do with this?"). The intro cards sit at the top with half the screen empty. The progress bar barely moves across the seven intro cards.
- Fix: S each. `onSubmitEditing` on the name field; `accessibilityRole="button"` check on `Button` (the e2e uses testIDs so it would not catch this); one-line instruction on the first card ("הקשיבו וחזרו אחרי").

### LIVE-15 Hinted correct answers still get a full "מצוין!"
- Severity: low. Confidence: high.
- Evidence: after "הצגת הטקסט" (which warns "עם רמז, המילים יחזרו מוקדם יותר.") the correct answer still showed "מצוין!" with the same green sheet (`k6-l2`). The warning disappears after checking.
- Fix: S. Show "נכון, עם רמז" and keep the "תחזור מוקדם" reminder in the sheet.

### LIVE-16 Tile-builder placed tiles lose their transliteration
- Severity: low. Confidence: medium.
- Evidence: `k11-l2d`. In the answer row only the first tile shows its Hebrew transliteration ("מְנִיח"); the next tiles ("الحمد", "لله") show Arabic only, while all bank tiles show both.
- Fix: S. Keep the same tile face in the answer row.

### LIVE-17 Speak exercises on web: no mic control and an unexplained fallback
- Severity: low (web only). Confidence: high.
- Evidence: `k7-l2`. With the mic blocked the screen shows only "אמרתי נכון" and "לא יכול לדבר עכשיו" with no explanation of why there is no record button. The permission prompt fires on the first speak screen with no pre-explanation. The prompt "שאל את סמירה: מה שלומך?" does not say to say it aloud.
- Fix: S. One line on the screen: "אין הקלטה בדפדפן, אמרו בקול ואשרו". Ask for the mic only on a tap.

### LIVE-18 Repeated exercise types and a full-list loop on misses
- Severity: low. Confidence: medium.
- Evidence: in l1 I got `listen_select`, `match`, `listen_select`, `match`, `speak` and then the lesson ended after about seven exercises. In l2 and l4 the same tile-build sentences came back four or five times in a row after wrong answers (44 steps in l4). It is by design (ADR requeue), but there is no variety or note ("נחזור על זה").
- Fix: M, later. Interleave kinds when requeuing.

### LIVE-19 Complete screen: second lesson shows one "now you can say" phrase
- Severity: low. Confidence: medium.
- Evidence: `09-lesson-complete`. It shows a single big card for "מרחבא" with "שווה עוד מבט" and "מילים חדשות (7)" below the fold; the sticky "סיום" button overlaps the first row of the list (`10b` first pass). Rows align Arabic left and Hebrew right with the gloss vertically off-centre.
- Fix: S. Add bottom padding equal to the footer height; align the row baselines.

## Things that worked well
Real clicks, typing in Hebrew transliteration without niqqud, `type_ar`-style tile building, recall ("איך אומרים בערבית?" with "הצגת התשובה"), gendered Hebrew, the exit dialog ("לא תפסיד כלום"), the fixed bottom bar, the wrong-answer tone ("עוד ננסה את זה שוב בהמשך"), the dialogue scene with character art, and the Words screen are clear and consistent. No horizontal overflow at 375px.

## Counts
19 findings: 1 high, 8 medium, 10 low (the medium count includes the three "low-medium" items).

## Top 10
1. LIVE-01 (high) Dotted underline on tappable Arabic reads as extra letter dots.
2. LIVE-10 (medium) The wrong-answer sheet covers 45% of the screen, clips its explanation and shows a bright white scrollbar in dark mode.
3. LIVE-03 (medium) No max-width on desktop; the whole app stretches to 1280px.
4. LIVE-07 (medium) Match-pairs gives no wrong-pair feedback and ends with a contradictory amber sheet over green checks.
5. LIVE-05 (medium) Daily goal is chosen in minutes but shown as unlabeled "10/20" XP.
6. LIVE-11 (medium) Profile shows "100% in memory" after one lesson and counts "אמרתי נכון" as answering aloud.
7. LIVE-06 (medium) Locked lessons do nothing when tapped, and 53 greyed "בקרוב" units fill the Learn map.
8. LIVE-04 (medium) "1 ימים ברצף" and similar count grammar.
9. LIVE-02 (medium) Several tap targets are 24-40px high (hint link, tip-card pills).
10. LIVE-08 (low-medium) Warm-up review cards carry a "חדש!" badge.
