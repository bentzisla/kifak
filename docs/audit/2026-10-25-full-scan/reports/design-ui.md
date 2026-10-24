# Design system and visual design audit (UI-)

Scope: `apps/mobile/src/ui` (tokens, primitives, AppText/ArabicText), `docs/03-design-system.md`, `docs/plans/2026-10-ui-redesign.md`, `apps/mobile/assets` (fonts, characters, icons), `apps/mobile/public`, and how features use them.

**Baseline.** All code findings were verified against **origin/main (1.9.80, 095d2684)**, extracted read-only with `git archive` into the scratchpad. The local checkout (main c78e4bbb, 1.9.66/1.9.67) is 67 commits behind. Findings fixed on origin/main were dropped (for example: Explanation and Report sheets no longer draw `shadowLg` in dark; `Button` has `minHeight` plus `maxFontSizeMultiplier` 1.4; there is a `FocusRing` for pressables). NEW/KNOWN tags come from `git show origin/main:docs/open-items.md` and `docs/plans/2026-10-audit.md`.

**Visual evidence.** `apps/mobile/e2e-shots/*.png` date from 2026-10-09. That is before the redesign (R1 shipped on 10-19), and the folder is git-ignored, so the screenshots are stale and I used them only for history. I looked at the **live web app** instead (https://arabic-api.arabic-v1.workers.dev, 1.9.79, 375×812, as a guest, dark mode first, then light Settings): onboarding, u01.l1 (intro, tip, listen_select wrong and right, match_pairs, the exit dialog), Learn, Practice, Profile and Settings. I checked the DOM with JS (computed fonts, a11y roles, hit sizes). The browser pane was hidden part-way through, so light-mode Learn, Lesson Complete, dialogue/story and the speak/mic screen were checked from code only.

Overall: the redesign landed well. There is one Hebrew family (Rubik) everywhere. The colour system is calm, has `*Fill` pairs and an automated contrast test. Cards have no borders. The fixed bottom bar is consistent. The character art is coherent and charming. What is left is mostly (a) places that bypass the primitives (Arabic outside the Arabic type scale, raw `Text`, raw fills), (b) accessibility at the primitive level, (c) web/tablet polish, and (d) doc drift.

Severity counts: **critical 0 · high 2 · medium 7 · low 13 · nit 6** (28 findings).

---

## High

### UI-01 · `Button` is not exposed as a button to screen readers
- **Severity:** high · **Confidence:** high · **NEW**
- **Location:** `apps/mobile/src/ui/Button.tsx` (the Pressable around line 168 has `accessible` and `accessibilityLabel` but no `accessibilityRole` or `accessibilityState`). There are about 50 call sites, and none passes a role (`grep "<Button[^>]*accessibilityRole"` = 0).
- **Evidence:** the live a11y tree on onboarding shows `generic "המשך" [ref_6]`, not `button`. A disabled button ("המשך" before a choice, "בדיקה" before an answer) does not announce that it is disabled, and `loading` does not announce busy. Every other pressable in the app (`ListRow`, `PillButton`, `SegmentedControl`, options, the mic) does set a role. Only the most-used primitive is missing it.
- **Why it matters:** with TalkBack/VoiceOver every primary action of the app (Continue, Check, Finish, Start) is read as plain text, and disabled Check buttons are read as active. On web, keyboard and AT users get no button semantics.
- **Fix:** in `Button`, add `accessibilityRole="button"`, `accessibilityState={{ disabled: isDisabled, busy: loading }}`, and `aria-disabled` for RN-web (the same reason `SegmentedControl` uses aria props). Add a unit test that renders `Button` and asserts the role. Effort S.

### UI-02 · The mic button is a bright "neon" fill with a white glyph in dark mode (2.07:1)
- **Severity:** high · **Confidence:** high (contrast computed; the dark mic was not seen on screen) · **NEW**
- **Location:** `features/lesson/components/SpeakFlow.tsx:361` (`backgroundColor: live ? c.error : c.primary`) and `:264-266` (`'#FFFFFF'` hardcoded for the mic/stop/wait glyphs). The `micRing` also fills with `c.error`.
- **Evidence:** dark `primary` is `#6EC1C8`, the text/icon colour. White on it is **2.07:1**. White on dark `error` `#E79A90` (while listening) is **2.23:1**. Both fail WCAG 1.4.11 (3:1 for UI glyphs). An 80 dp bright cyan or salmon disc is exactly the "neon fill" the redesign removed everywhere else (plan §4.1: "primaryFill … Ends the neon fields"). In light the pairs pass (5.95 and 5.74), so the bug only shows in dark. `tokens.contrast.test.ts` cannot catch it because the pair bypasses tokens (`#FFFFFF` literal on a text token).
- **Why it matters:** speaking is a core skill. The mic is the main control of every speak exercise, and its state (idle vs listening) is hard to read in dark.
- **Fix:** use `primaryFill`/`onPrimaryFill` and `errorFill`/`onErrorFill` (depth: `primaryDepth`/`errorDepth`) and the `on*Fill` token for the glyphs, then add "mic glyph on primaryFill/errorFill" to the contrast test. Better still, make `MicButton` a `ui/` primitive (round 3D button) so the fill rule is enforced in one place. Effort S.

---

## Medium

### UI-03 · Arabic rendered outside Noto Naskh (mixed Arabic faces)
- **Severity:** medium · **Confidence:** high · **NEW**
- **Location:**
  - `features/lesson/exercises/IntroCard.tsx:78-79`: `` `לזכר: ${…ar}` `` inside `AppText heSmall`.
  - `features/lesson/components/SpeakFlow.tsx:141-149` (`Heard`): the recognizer transcript in `AppText heBody`, and the expected words in a raw `<Text style={styles.word}>` (`fontSize: 20, fontWeight: '600'`, no font family, no `accessibilityLanguage="ar"`).
- **Evidence:** live, u01.l1 intro of أهلا فيك: computed `font-family: Rubik_500Medium` for "לזכר: أهلا فيك". Rubik has no Arabic glyphs, so the browser/OS falls back to a system Arabic sans next to the Naskh hero above it (visible in the screenshot: two different Arabic designs in one card). The SpeakFlow words fall back to the system font on every platform.
- **Why it matters:** this is the exact "no font mixing" rule Ben set, applied to Arabic. A learner reading the feedback after speaking sees letterforms that differ from the ones taught.
- **Fix:** IntroCard: write `` `לזכר: {ar:${…}}` `` (AppText already renders `{ar:}` in the Arabic face with its own bidi run), or use two small `ArabicText` with a Hebrew label. SpeakFlow: give `styles.word` the `type.arS` family (and `fontAr[700]` instead of `fontWeight`), and render the transcript through `{ar:…}` or `ArabicText` with `accessibilityLanguage="ar"`. Optional guard: a test that greps feature code for `<Text` without `type.ar*`/`fontFamily` when the child can be Arabic. Effort S.

### UI-04 · The "גודל טקסט בערבית" setting scales only part of the Arabic
- **Severity:** medium · **Confidence:** high · **NEW**
- **Location:** `prefs.arabicScale` is read only by `ui/ArabicText.tsx`, `WordGloss.tsx`, `story/StoryText.tsx` and `words/WordRowCard.tsx`. Fixed sizes that ignore it:
  - `TileBuilder.tsx:148` (tiles 26/44)
  - `FeedbackSheet.tsx` `arL` (arM+6) and `hintAr`, the right answer and the almost-diff
  - `FillGap.tsx:83`
  - `IntroCard.tsx:121-122` (spoken/MSA rows)
  - `learn/ContinuePath.tsx:99` (hero chips `arSize = 22`)
  - `TipBody.tsx:61` (inline Arabic in tips)
  - `TypeAnswer.tsx` `inputAr`
- **Evidence:** the code paths above. The redesign plan §9 decision 2 records the same symptom ("tiles, the feedback sheet and other fixed-size Arabic stayed small next to the larger text") as the likely reason the Scheherazade trial failed. The face was dropped, but the scale split remains.
- **Why it matters:** a learner who needs larger Arabic (×1.3) gets large intro words but small tiles, small feedback answers and small tip Arabic. Those are the places where reading accuracy matters most. The setting looks broken.
- **Fix:** add `useArabicStyle(size: 'S'|'M'|'L'|'XL'|'Hero', opts?)` in `ui/`, returning `{fontFamily, fontSize, lineHeight, paddingVertical}` scaled by `arabicScale` (one place, the same maths as `ArabicText`). Replace every local `type.ar*.fontFamily` style with it (tiles keep `minHeight` growth). Add a test that fails when feature code reads `type.ar*` directly. Effort M.

### UI-05 · Synthetic font weights, and a nested-Text background on Arabic
- **Severity:** medium · **Confidence:** medium-high · **NEW**
- **Location:**
  - `CardFeedback.tsx:92`: `fontWeight: '800'` on Rubik.
  - `FeedbackSheet.tsx:283` (AlmostDiff): `fontWeight: '800'` plus `backgroundColor: bg` on nested `<Text>` runs, on Hebrew (Rubik 400) and Arabic (Naskh 500) lines.
  - `dialogue/parts.tsx:165`: `fontWeight: '700'` on `heSmall`.
  - `SpeakFlow.tsx:733`: `fontWeight: '600'`.
- **Evidence:** Rubik 800 was removed from the bundle in 1.9.25 (plan §4.2). The fonts are loaded per weight under distinct family names (`Rubik_500Medium` …), so `fontWeight` either fakes bold (web/iOS) or can drop to the system font (Android, custom family plus a weight it cannot match). docs/03 §3.2 says `{b:}` uses "a real family, not a synthetic fontWeight". docs/03 §3.2 rule 6 also says a nested Text background on Android fills the whole line box ("in Arabic a tall block"). AlmostDiff does exactly that on Arabic lines, the very bug fixed for glosses in 1.9.41.
- **Why it matters:** the "almost" diff is the most delicate piece of feedback, and it can render as heavy blocks or in the wrong font. Weights are also outside the type scale.
- **Fix:** use `fonts.fontUi[700]` / `fonts.fontAr[700]` instead of `fontWeight`. In AlmostDiff, drop `backgroundColor` and keep colour, a solid underline and 700 (as the gloss does). Add an eslint `no-restricted-syntax` rule (or a vitest grep) against `fontWeight` in `src/features`. Effort S.

### UI-06 · The web app's home-screen icons and theme colour are still the Expo template
- **Severity:** medium · **Confidence:** high · **NEW** (open-items I4 is stale for native, see UI-22)
- **Location:**
  - `apps/mobile/public/icons/{apple-touch-icon,icon-192,icon-512,icon-maskable-512}.png` (the blue Expo "A" on a grid, last touched 2026-10-21).
  - `public/manifest.webmanifest` (`theme_color`/`background_color: #208AEF`).
  - `src/app/+html.tsx:18` (`<meta name="theme-color" content="#208AEF">`).
- **Evidence:** viewed the PNGs; native `assets/images/icon.png` and the favicon are the new sea-gradient tatreez star (R11, 1.9.48). `scripts/make-icon.mjs` does not write `public/icons`.
- **Why it matters:** ADR 0007 makes the web app a real product with "Add to Home Screen". Those learners get the Expo logo, a blue splash and a blue browser chrome that matches nothing in the palette.
- **Fix:** have `make-icon.mjs` also emit `public/icons/*` (maskable with a safe zone). Set the manifest colours to `#0D6E7A`/`#FAF5EC`, and in `+html.tsx` use two `theme-color` metas with `media="(prefers-color-scheme: …)"` (`#FAF5EC` / `#15110D`). Effort S.

### UI-07 · No layout for wide screens (tablets, foldables, desktop web)
- **Severity:** medium · **Confidence:** high from code (desktop not viewed) · **NEW**
- **Location:** `ui/Screen.tsx` (fixed 20 dp gutter and no `maxWidth`; docs/03 §4.1 states "Screen does not adapt to tablet"). The only width caps are dialogs and toasts (`ExitDialog` 420, friends sheet 560, toasts 480). There is no `useWindowDimensions` breakpoint anywhere in `src/ui`.
- **Why it matters:** on the web app (desktop browser) and on Android tablets/foldables, lesson options, 56 dp buttons, the Learn hero and the fixed bottom bar stretch across the full window. Line lengths of 100+ characters for Hebrew body copy break readability, and the "one focal point" design collapses.
- **Fix:** in `Screen`, centre the content column with `maxWidth: 600` (`space.contentMax` token) and `alignSelf: 'center'`. Do the same for the lesson body and `BottomBar`. Sheets get the same max width, centred. Later: a two-column Learn and Profile above 900 dp. Effort S for the column, M for real tablet layouts.

### UI-08 · The status bar and root background ignore the in-app theme choice
- **Severity:** medium · **Confidence:** medium · **NEW**
- **Location:** no `<StatusBar>` (expo-status-bar) and no `SystemUI.setBackgroundColorAsync` anywhere in `src`, although both `expo-status-bar` and `expo-system-ui` are dependencies. `app.json` has `userInterfaceStyle: automatic`. `ThemeProvider` takes the in-app override (`themePref`) in `app/_layout.tsx:206`.
- **Why it matters:** a learner who picks "כהה" on a phone in light mode (or the reverse) gets dark status-bar icons on the dark page, which are illegible. The native root/window background stays the system colour, which can flash white during navigation and keyboard transitions in dark.
- **Fix:** in the root layout under `ThemeProvider`, render `<StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />` and call `SystemUI.setBackgroundColorAsync(theme.colors.bg)` on scheme change. Optionally set the Android navigation bar colour too. Effort S.

### UI-09 · Dark mode: the Learn hero's "המשך" is a near-black slab inside the teal hero
- **Severity:** medium · **Confidence:** high (seen live) · **NEW**
- **Location:** `features/learn/ContinuePath.tsx:157` uses `Button variant="secondary"` on `primaryFill`. `secondary` = face `surface`.
- **Evidence:** dark screenshot: a `#1F1A15` button with teal text inside the `#1E6C74` hero. The face against the hero is 2.84:1, so it reads as a hole or a disabled field. In light it is a white button, which works and matches the plan's "light המשך button" (§7 R4). The plan intended a light button in both modes.
- **Why it matters:** this is the single primary action of the home screen (redesign concept C1), and in dark it looks like the least clickable thing on the card.
- **Fix:** add a `Button variant="onFill"`: light = `surface` face, `primary` text; dark = `onPrimaryFill` (`#F2E9DA`) face with `primaryFill`-dark text and a `primaryDepth` edge. Use it in the Practice hero too, and add the pair to the contrast test. Effort S.

---

## Low

### UI-10 · Lesson header jumps when the bulb comes and goes
- **Severity:** low · **Confidence:** high (seen live) · **KNOWN** (ui-redesign plan §2.2 "the bulb appears and disappears"; never fixed and not in open-items)
- **Location:** `features/lesson/components/LessonHeader.tsx:31-35`. The progress bar is `flex: 1`, so it shrinks by 56 dp when the bulb is present.
- **Evidence:** live, the progress bar changes width between an exercise, its feedback sheet and the next card.
- **Fix:** always reserve the 48 dp slot (render the bulb disabled/invisible with `accessibilityElementsHidden` when there is no explanation), or place the bulb outside the bar's flex row. Effort S.

### UI-11 · "עזר לי / לא הבנתי" are under-sized and look like text
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `features/lesson/components/CardFeedback.tsx:110-111`: `option` has `minHeight: 40`, no `hitSlop` (measured live at 61×40 and 80×40). The `ExplainFeedbackIcons` are 32 + hitSlop 6 = 44, below `touch.minHit` 48.
- **Evidence:** the unselected outline is the `border` token, 1.24:1 (light) and 1.39:1 (dark), so the controls read as captions. That is the same label-vs-button confusion Ben reported (Tag vs PillButton, 1.9.53).
- **Fix:** build them on `PillButton` (or a `quiet` PillButton tone with an `outline`-token edge), with hitSlop to 48. Effort S.

### UI-12 · Segmented controls wrap badly at phone width
- **Severity:** low · **Confidence:** high (seen live, Settings) · **NEW**
- **Location:** `ui/SegmentedControl.tsx` (`flexWrap: 'wrap'`, `flexBasis: 0`, `minWidth: 44`). The daily goal uses 7 options.
- **Evidence:** "יעד יומי" shows `5 10 15 20 30 45` on one row and `60` alone and centred on a second row. In "מצב תצוגה", "לפי המכשיר" breaks onto two lines, so one segment is twice as tall.
- **Fix:** keep one row and drop to `heSmall` labels when there are more than 4 options, or use a chip row or stepper for numeric goals. Shorten the label to "מערכת" or "אוטומטי". Effort S.

### UI-13 · Web switches use React Native Web's default Material teal thumb
- **Severity:** low · **Confidence:** high (computed style) · **NEW**
- **Location:** `features/profile/parts.tsx:45-46`.
- **Evidence:** RN-web ignores `thumbColor` for the on state and draws `activeThumbColor` (default `#009688`). Computed live: track `rgb(13,110,122)` with thumb `rgb(0,150,136)`. The thumb is off-brand and almost the same hue as the track, so on vs off is weak.
- **Fix:** pass `activeThumbColor={surface}` (web) plus `ios_backgroundColor`, or a small `ui/Switch` primitive. Effort S.

### UI-14 · The practice-calendar legend is wrong in dark mode
- **Severity:** low · **Confidence:** high (code), medium (visual) · **NEW**
- **Location:** `features/profile/knowledgeCopy.ts:38` ("ריבוע כהה יותר: יותר XP באותו יום") and `features/friends/ActivityChart.tsx:43-46`, where intensity is the opacity of `primary`.
- **Evidence:** in dark, `primary` is a light cyan on a dark page, so a fuller day is **brighter**, not darker. The 30 empty squares also each draw a 1.5 dp outline, which makes the grid busy.
- **Fix:** use scheme-neutral copy ("ריבוע מלא יותר"), or a 4-step ramp of `primarySoft → primaryFill`. Draw empty days as `bgSunken` without outlines. Effort S.

### UI-15 · Token drift: raw radii, sizes, fonts and line heights in features
- **Severity:** low · **Confidence:** high · **NEW** (audit M17 covered only physical directions)
- **Location and evidence:**
  - About 88 raw spacing literals and 50+ raw radii in `src/features`. Cards use `borderRadius: 20` in six places (`TileBuilder:132`, `Dialogue:646,652`, `StoryParts:303,310`, `WordRowCard:57`) while the card token `radius.lg` is now 22. `FeedbackSheet` uses 18 for its inset cards, `LevelCard` 10, `TypeAnswer` toggle 14.
  - The tab bar label is hardcoded `'Rubik_500Medium'`, 13 (`app/(tabs)/_layout.tsx:22`). There is no 13 in the scale. The tab bar top border is 2 dp, while the system says hairlines are 1 dp.
  - Arabic line heights below the ≥ 1.8× rule (docs/03 §3.2 rule 1): `IntroCard arMuted` 20/28 (1.4), `WordGloss` 22/34 and 18/28 (1.55), tile translit 12/16.
  - rgba overlays in `ContinuePath.tsx:124` and `GoalRing.tsx:62`.
- **Why it matters:** cards in one lesson have two radii. Harakat clip on Android at a 1.4 ratio. Each new screen copies these literals.
- **Fix:**
  - Add tokens: `radius.card` (= `lg`), `type.tab` (or use `heCaption`), `overlayOnFill`.
  - Replace the literals mechanically; this is a Haiku-sized sweep.
  - Add a vitest guard like `nativeLayoutRules.test.ts` that fails on numeric `borderRadius`/`fontSize`/`fontFamily:'…'` in `src/features`, with an allowlist.
- **Effort:** M.

### UI-16 · Three icon registries
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `ui/Icon.tsx` ("the app's one icon set"), `features/account/AccountIcon.tsx` and `features/friends/FriendsIcon.tsx` all import Lucide directly. The tab bar uses `AccountIcon` for Friends.
- **Evidence:** default strokes differ (Icon 2.25; tabs 2 and 2.75). The plan §4.5 asks for stroke 2.
- **Fix:** merge the extra glyphs into `ui/Icon` and delete the two local sets. Settle one default stroke (2) and one emphasis stroke. Effort S.

### UI-17 · Accessibility gaps in primitives
- **Severity:** low · **Confidence:** high · **NEW**
- **Location and evidence:**
  - `ui/ProgressBar.tsx` has no `progressbar` role or value. Only `LessonHeader` wraps it with one; Learn (section and unit bars), `LevelCard`, Lesson Complete and `ProgressSummary` bars are silent.
  - `Card` with `onPress` has a role but no `accessibilityState` (selected).
  - `useReduceMotion` reads the setting once and never subscribes to `reduceMotionChanged`.
  - The exit dialog showed the focus ring on "המשך השיעור" right after a tap opened it (autofocus counts as keyboard focus), observed once live.
- **Fix:** give `ProgressBar` optional `label`/`value` props with the role built in; pass `selected` through `Card`; add an `AccessibilityInfo.addEventListener('reduceMotionChanged')` subscription; show the focus ring only after a keyboard event (`:focus-visible` semantics on web). Effort S.

### UI-18 · Character art integration details
- **Severity:** low · **Confidence:** medium-high · **NEW** (D8 covers only the native cultural check)
- **Location:** `features/characters/CharacterArt.tsx`; assets `apps/mobile/assets/characters/*.webp` (90 files, 2.2 MB).
- **Evidence:**
  - On web, the onboarding arch was an empty teal shape for about 1 s before Samira appeared. There is no placeholder or initial behind the `expo-image`, and `transition={0}`.
  - `contentFit="contain"` with bottom alignment, so states with a different aspect ratio (Judy and Samira `celebrate`, arms up; Karim `talking` 830×670) render the figure smaller than `idle`. The character "shrinks" when it celebrates.
  - `dr_nadia_idle.webp` is 65 KB, over the 60 KB budget in docs/03 §11.2.4.
  - The art has dark outlines, while the style guide (plan §5) says "no outlines". It is consistent across the cast, so this is only a doc mismatch.
- **Fix:**
  - Render the initial or a soft `primarySoft` fill under the image with a 150 ms fade (`transition={150}`, `placeholder`).
  - Normalise each character's states to one canvas and head height in `tools/char-art` (pad, don't scale).
  - Recompress the oversized file.
  - Update the style guide to "thin outlines OK".
- **Effort:** S.

### UI-19 · Learn page hierarchy and length
- **Severity:** low · **Confidence:** high (seen live) · Partly **KNOWN** (ui-redesign §2.2 "timeline dot outside the card"), the rest **NEW**
- **Location:** `features/learn/LearnScreen.tsx:46-56` and the unit list.
- **Evidence:**
  - Section titles are `heH1`, the same size as the screen title "למידה", so the hierarchy is flat.
  - The page renders all 82 units, including about 50 "בקרוב" rows for Sections 4–9 (page text lists every one), which makes a long dead scroll.
  - The timeline node sits in the gutter outside the unit card, so the card's left and right margins are uneven (25 vs 70 px).
  - A section bar at 0% renders as an empty outlined track that reads as a broken divider.
- **Fix:** screen title `heDisplay` or keep H1 and drop section titles to `heH2` with an eyebrow; collapse future sections into one "בקרוב: חלקים 5–9" card that expands; move the thread inside the card's padding or give the card a symmetric inset; hide the bar at 0 or show "טרם התחיל". Effort M.

### UI-20 · The Profile header looks like an empty form field
- **Severity:** low · **Confidence:** high (seen live) · **NEW**
- **Location:** `features/profile/ProfileScreen.tsx:36-57, 68-70`.
- **Evidence:** the name is a bare `heH1` `TextInput` with placeholder "לומד/ת" in `textTertiary` over a hairline, so a learner without a name sees a greyed placeholder as the page title. The arch avatar's user icon is pinned to the bottom of the arch (`justifyContent: flex-end` for children). On native the `TextInput` has no `lineHeight`.
- **Fix:** show the name (or "לומד/ת") as text in `text` colour with a small pencil button that opens an edit field, centre the fallback glyph, and add `lineHeight`. Effort S.

### UI-21 · A gendered intro shows both forms with only the masculine transliteration
- **Severity:** low · **Confidence:** high (seen live, u01.l1 أهلا فيك, learner set to masculine) · **KNOWN** (ui-redesign §7 "small issues": both Arabic forms over the masculine translit only, raised for match_pairs; still present on the intro card)
- **Location:** `IntroCard`.
- **Evidence:** the hero shows "أَهْلا فيكَ / فيكِ" (both forms, all in lapis) with "אַהְלַן פִיכּ" under it. The gender row below repeats both forms in the wrong font (UI-03).
- **Fix:** show the learner's form as the hero with its translit, and the other form only in the gender row as `ArabicText S` with translit. Effort S.

### UI-22 · docs/03 contradicts the code in many "בפועל / לא מומש" notes
- **Severity:** low (docs) · **Confidence:** high · **NEW**
- **Location:** `docs/03-design-system.md` on origin/main:
  - l.4: "status checked 2026-10-15".
  - l.39: only `Star8` exists and there is no arch frame, but `ArchFrame` exists.
  - l.176 and l.658: no `maxFontSizeMultiplier` and a fixed-height Button. Button is now `minHeight` + 1.4, and Tag/PillButton/Segmented are capped.
  - l.247: tile depth 4 "until R2".
  - l.253: `shadowLg` "still in dark until R3", which is fixed.
  - l.306: "no animated transition between exercises", but `ExerciseEnter` exists.
  - l.318: motion tokens "unused".
  - l.470: the primitives list lacks `ArchFrame`, `ListRow`, `FocusRing`, `Tag`, `PillButton` and others.
  - l.519: StatePanel uses `Star8`, but R8 moved it to an arch.
  - l.582: "no character illustrations exist", contradicting l.566.
  - l.648: "focus ring not implemented".
  - Also `open-items` I4 ("icon and splash still the Expo template") is stale for native (done in 1.9.48) and true only for the web icons (UI-06).
- **Why it matters:** agents are told to read docs/03 before UI work. Stale "not implemented" notes invite rebuilding what exists.
- **Fix:** one doc pass that deletes the superseded "בפועל" notes, rewrites I4 as the web-icon item, and adds `FocusRing`/`Tag`/`PillButton`/`SheetGrabber` to the primitives table. Effort S.

---

## Nit

### UI-23 · Primitive hygiene
- **Severity:** nit · **Confidence:** high · Partly **KNOWN** (audit M15 "StyleSheet.create per render")
- **Evidence:**
  - `Button` `ember` and `Card` `pressable` variants are unused.
  - `AppText`'s `color` prop is typed `string`, so a mistyped token silently renders `text`.
  - `AppText` and `ProgressBar` still call `StyleSheet.create` on every render.
  - `ThemeProvider` passes a fresh `{theme, colorScheme}` object each render (no `useMemo`), so every themed component re-renders with the provider.
- **Fix:** type `color` as `ColorToken`, memoise the provider value, hoist styles, and remove the dead variants. Effort S.

### UI-24 · The learner's speaker colour in dialogue is ember
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location:** `dialogue/parts.tsx:14-16`: `speakerTint` gives the learner `secondary` (ember).
- **Evidence:** the redesign's concept C4 reserves ember for the streak.
- **Fix:** use `lapis`, or `text` with the sea bubble as the identity. The chat already marks "you" by side and bubble colour. Effort S.

### UI-25 · Splash and adaptive-icon background use the pre-R1 primary
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location:** `app.json`.
- **Evidence:** `#0B7A8A` is the pre-R1 primary; tokens are now `#0D6E7A`. There is no dark splash variant (`expo-splash-screen` `dark` config), so dark-mode users see a bright teal flash.
- **Fix:** align the hex, add `dark: { backgroundColor: '#15110D' }`. Effort S.

### UI-26 · There is no current visual baseline
- **Severity:** nit · **Confidence:** high · **NEW**
- **Evidence:** `apps/mobile/e2e-shots` holds 132 PNGs from 2026-10-09 (before R1), and the folder is git-ignored.
- **Fix:** have `e2e:web` write a small fixed set (onboarding, Learn, each exercise kind, the three sheets, Complete, Profile, Settings) in light **and** dark at 375 and 1024 widths into a dated folder per release. That gives reviewers and future design audits a before/after. Effort S–M.

### UI-27 · Small reading-rhythm issues
- **Severity:** nit · **Confidence:** medium · **NEW**
- **Evidence:**
  - In tips, every line that holds an inline `{ar:}` run gets a 1.8× line height while plain lines keep 26, so paragraphs have uneven leading (seen on the u01.l1 tip).
  - The intro hero word carries the dotted "tap for gloss" underline although its gloss is printed right under it.
  - Intro hero Arabic is vocalised, but the tip example rows and the Learn preview chips show the same words unvocalised.
- **Fix:** use one line height for the whole tip paragraph when it holds any Arabic; don't make the hero glossable; prefer `arVocalized` consistently at T3. Effort S.

### UI-28 · The empty "המשך" bottom-bar state in dark is low contrast
- **Severity:** nit · **Confidence:** medium · **NEW**
- **Evidence:** a disabled Button in dark is `disabledFace` `#29221C` on `bg` `#15110D` with `#8C7D6C` text (3.93:1). It is legible but nearly invisible as a shape (onboarding step 2, "בדיקה" before a choice). It is exempt from WCAG, but it weakens the "where do I go" cue.
- **Fix:** add a 1 dp `border` hairline on disabled faces in dark. Effort S.

---

## Design improvement ideas

1. **One "MicButton" and "AudioDisc" primitive family** in `ui/`: round 3D buttons with the `*Fill` rule built in, the level-following ring, reduce-motion handling, and labels. This removes the last raw fills (UI-02) and makes speaking feel as polished as the 3D buttons.
2. **An `ar` type API, not a font name.** `useArabicStyle(size)` and `<Ar>` (inline) become the only way to draw Arabic. A lint/test bans `type.ar*` and raw `<Text>` with Arabic in `features/`. This fixes UI-03, UI-04 and UI-15 at the root and makes a future Arabic-face change a one-line edit.
3. **A content column on wide screens**: `maxWidth` 600 centred everywhere. On tablets and desktop, Learn could show the path on the start side and the hero/next-lesson panel on the end side. That is cheap and makes the web app feel intentional.
4. **Theme sync with the system chrome** (status bar, nav bar, root background, PWA `theme-color` per scheme) so dark mode is complete from splash to keyboard.
5. **Characters with more jobs** (ADR 0016 §5, I22): Samira in the prompt bubble of translate/tile exercises (plan C5, still waiting), `empathetic` on the wrong sheet (a small head beside "עוד לא"), and a character in every empty/error state instead of a user icon or star. Add a short crossfade on state change (`motion.duration.fast`).
6. **Learn: collapse the future.** One card "בקרוב: חלקים 5–9 · 50 יחידות" with the CEFR map, instead of 50 grey rows. The scroll then ends at what the learner can actually do.
7. **Hierarchy pass on type**: screen titles `heDisplay` (34), section `heH2`, card titles `heH3`. Today Learn, Profile and Settings use H1 for both page and section, so screens still "shout" in places (plan §2.1 "Type").
8. **Tokenise the remaining literals** with one Haiku sweep (radius 20→`lg`, 18→`md`/`lg`, tab label → `heCaption`, overlays → tokens) plus a guard test, so drift stops accumulating.
9. **Visual regression snapshots** in light and dark at 375/768/1280 from the existing Playwright run (UI-26). Attach them to each release PR.
10. **A "large text" QA preset**: the e2e at system font scale 2.0 and `arabicScale` 1.3 for a handful of screens, asserting no element overflows its parent. This catches clipping before Ben's phone does.
11. **Calendar and charts in one visual language**: practice calendar, friend activity and XP bars share a 4-step `primarySoft→primaryFill` ramp (scheme-aware), no per-square outlines, and a legend that says "more XP" with a ramp swatch instead of words (fixes UI-14 everywhere).
