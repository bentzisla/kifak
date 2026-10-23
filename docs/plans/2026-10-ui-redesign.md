# Plan · UI redesign: "quiet page, bright thread"

Status on 2026-10-19: **direction approved by Ben** (decisions in §9). Building starts with R0/R1; the screen packages
follow after Ben has seen R1 on the phone.
Mockups (before/after, light and dark, phone size): [Yalla UI redesign](https://claude.ai/artifact/9omnqaPpLMkmC3oiL7Jx17) (private Artifact).
Still open: [open-items.md](../open-items.md) D8 (the Arabic font comparison on the phone, the character art).

Ben's brief: the UI is "not bad, just not good enough". Take design *concepts* (not elements) from strong apps, understand
what is appealing, and redesign. The redesign follows [ADR 0016](../adr/0016-teacher-not-game.md): the app is a teacher, fun
is welcome when it serves learning, and **nothing the app has today is removed**: every element is restyled or re-laid out.
It keeps the "Shams & Khayt" identity of [03-design-system.md](../03-design-system.md) (limestone, sea teal, ember, the
tatreez star) and makes it calmer, larger and more consistent.

Feedback already received (2026-10-18, mid-way): **no mix of fonts**, and the serif headline face that the first draft
proposed (Frank Ruhl Libre) did not look good. The plan below uses one Hebrew family (Rubik) everywhere.

## 1. Summary

The app's screens are correct but flat: every block is a white box with a 2 px beige border, nearly every heading and
button is Rubik 800, the same teal fills several competing things on one screen, Arabic is small outside the lesson, and
there is no illustration. The direction, "quiet page, bright thread", fixes this with six borrowed concepts (§3):

1. one focal point per screen;
2. Arabic as the hero of every main screen;
3. fewer boxes, more air (surfaces and spacing instead of borders);
4. one accent and calm feedback colours (dark mode without neon fills);
5. characters who teach (Samira and the cast, paper-cut style);
6. purposeful, cheap motion.

Work starts with tokens and primitives (§7, package R1), then goes screen by screen. Complex packages go to Opus/Fable,
mechanical restyles to Sonnet or Haiku.

## 2. Audit (live web build 1.9.9, 375×812, light and dark, 2026-10-18)

Walked: onboarding (name, address gender, reading level, daily goal), first-lesson account prompt, Learn, lesson 1 and 2
(intro card, tip card, listen_select, translate_select, match_pairs, speak, tile_build, type_translit), feedback sheets
(correct, wrong, almost, correct-run milestone), Lesson Complete, Practice, Words, Friends (signed out), Profile with
settings. The deployed web build is 1.9.9, so the 1.9.18 blocks (Lesson Complete recap, Profile measures card and practice
calendar) were read from code (`features/complete/RecapBlocks.tsx`, `features/profile/KnowledgeCard.tsx`,
`PracticeCalendar.tsx`); dialogue and story were read from code too (the browser pane closed before a story lesson
loaded). Screenshots of the live screens are the "before" boards in the mockup Artifact.

### 2.1 Cross-cutting findings

| Area | What we see | Why it feels "not good enough" |
|---|---|---|
| Hierarchy | Learn has two equal teal CTAs for the same lesson (Continue card and the current row's "התחילו"); Lesson Complete gives XP, accuracy, streak, words strengthened and the goal the same box. | Nothing tells the eye where to go first. |
| Boxes | `Card` `flat` (2 px `border`) wraps almost everything: cards in cards on Learn, a box per stat, a box per setting group, a box per word. | Busy, "form-like"; the warm palette turns into beige outlines. |
| Type | Rubik 800 for `heDisplay`, `heH1`, `heButton`; 700 for most other headings. Body 16/26. | With almost everything heavy there are no steps; screens shout. |
| Arabic | The home screen has no Arabic at all. Match cards and choice options use `arS`/20 px; the speak card and intro card use `arXL` but in a small card with large empty space under it. | The language being learned is visually secondary. |
| Colour | Teal fills the Continue button, the section box, the current row and the selected state; red sheet + red button for wrong; yellow sheet + orange-red button for "almost"; dark mode fills big areas with `#4FC3D1` neon cyan and a lime green button. | Loud and inconsistent; wrong answers feel like an alarm, which fights ADR 0016 ("comfort on a mistake"). |
| Depth | 3D `Button` (4 dp edge), flat bordered cards, one `shadowMd` card, a sheet with `shadowLg`; dark mode uses the same shadows. | Three depth languages at once; in dark the shadows vanish and cards merge. |
| Spacing | Gaps vary (8, 10, 12, 16, 24) without a rhythm; lesson screens leave the lower 40–60% empty while content sits in the top third. | Unbalanced, "unfinished" screens. |
| Illustration | None. The `Star8` is used as a large empty decoration (onboarding, Practice "3", account prompt). | No warmth or personality; the star alone reads as a placeholder. |
| Iconography | Lucide stroke icons, consistent, but the active tab differs only by a thicker stroke. | Tab state is hard to see. |
| Motion | Button press, sheet slide, goal ring, small bursts. No tile movement, no exercise transition. | Fine for performance; feels static where motion would explain (a tile jumping instantly). |

### 2.2 Per screen

| Screen | Findings |
|---|---|
| Onboarding | Good copy and a sensible 4-step flow. A lone `Star8` floats in the middle of empty space; choice cards are thin outlined boxes; the progress bar is a 6 dp line at the very top. No character greets the learner. |
| Account prompt (after lesson 1) | Clear, but a big bordered card with three icon rows and an unstyled Google button that looks foreign to the app. |
| Learn | Continue card (white, goal ring, teal button) + teal section box + unit card with a filled teal current row + a timeline dot outside the card: four competing shapes above the fold. No Arabic. Lesson names are generic ("שיעור 2 · תבניות"). Locked rows are 60% opacity text. |
| Lesson header | Exit, progress, counter "0/7" while the bar is already half full (intro cards count in the bar, not in the counter); the bulb appears and disappears. |
| Intro card | Arabic `arXL` is good, but the card is short and the rest of the screen is empty; "חדש!" chip is bright yellow; two outlined audio circles. |
| Tip card | Readable; inline Arabic is small; the two example rows are bordered boxes with the audio button on the far side. |
| listen_select / translate_select | Options are thin outlined pills with dotted-underline words (gloss hint) in every option; the revealed Arabic after answering is small. Audio buttons for each option sit outside the option. |
| match_pairs | Arabic is right-aligned, Hebrew centred; status icons overlap the Arabic; matched pairs stay pale green and low contrast; a finished set with mistakes shows the "almost" sheet titled "סיימנו!". |
| tile_build | Works; dashed answer box, bank on `bgSunken`; tiles have a 4 dp edge; in dark the bank is near-black on near-black. |
| type_translit | Big Arabic, input, "לא יודע" link floating mid-screen above the button. |
| speak | The "אמרתי נכון" success-green button floats mid-screen while the bottom bar is empty. |
| Feedback sheet | Correct: green sheet + green button, good. Wrong: saturated red sheet, red button and the title "כמעט שם" (reads like "almost"). Almost: yellow sheet, ember button, `info` icon: three hues. Dark: salmon sheet and pink button; lime correct button. |
| Lesson Complete | "כל הכבוד!" over a 3-box stat grid, a "words strengthened" box, a goal box, the "סיום" button mid-page, then the word list with Arabic pushed to the left edge. 1.9.18 adds the accuracy line, "עכשיו אפשר להגיד:" and "שווה עוד מבט" as more boxes in the same column. No moment of pride. |
| Practice | Two cards and a big decorative star with "3" in it, then the button. The star carries no meaning. |
| Words | Half the first screen is the filter panel (two switches and a segmented control); each word card is ~150 px tall, so three words fit. |
| Friends (signed out) | Star + icon, title, text, button: fine but generic. |
| Profile | Name with a rule, account card, weekly report, XP chart, stats card, goal card, then all settings inline (level map, gender, transliteration, daily goal 7 buttons, challenge, switches, theme, Arabic size, reminder, about, What's new with the full changelog). Very long; settings controls are rows of separate outlined boxes. 1.9.18 adds the knowledge card and practice calendar near the top. |
| Dialogue / story (code) | Speech bubbles are bordered cards with a 4 dp coloured side bar, speakers are coloured circles with the first letter; no tail, no portraits. |

## 3. Concepts adopted (and why they fit a calm teacher)

| # | Concept | Borrowed from | How we use it | Fit check (ADR 0016) |
|---|---|---|---|---|
| C1 | One focal point per screen | Apple Fitness (rings), Headspace (one big "today" card) | Learn: one "next lesson" hero that holds the only primary CTA; Lesson Complete: "עכשיו אפשר להגיד" sentence is the hero, numbers are a quiet row. | Directs attention to learning, not to counters. |
| C2 | The content is the hero | Drops, Speak (the word/phrase fills the screen) | Arabic on the home screen (the next lesson's phrases), larger Arabic in options and tiles, intro card centred and big. | Pure learning value: more exposure to the script. |
| C3 | Fewer boxes, more air | Things 3, Airbnb | Surfaces with a soft shadow (light) or a lighter step (dark) instead of 2 px borders; borders only on tappable unselected options; no card in card; 8-point rhythm. | Calm, readable; no learning cost. |
| C4 | One accent, calm semantics | Linear, Calm | Sea teal is the single accent; ember only for the streak; gold only for XP/goal; wrong = "clay" (muted red) sheet with the right answer large; dark mode uses deep fills with light text instead of neon fills. | "Comfort on a mistake" (docs/03 §1); keeps colour + icon + text for every state. |
| C5 | Characters who teach | Duolingo's shape-language illustration system, Headspace's character art | Samira asks the prompt in tile/translate exercises, cheers on Lesson Complete; cast portraits in dialogue and story; empty states get a character instead of a bare star. | ADR 0016 welcomes illustrated characters; they appear where a person would, never as a reward. |
| C6 | Purposeful, cheap motion | Duolingo motion beats (quick payoff, consistent rhythm), Apple ring closing | Tile flies to the line (`spring.settle`), sheet springs (`spring.sheet`), goal ring closes once, progress bar eases. No loops, nothing longer than 400 ms except Lesson Complete. | Motion explains cause and effect; low-end Android safe (Reanimated, UI thread). |

Concepts considered and **not** taken: Duolingo's node path as such (too close to Duolingo; option B uses tatreez stars
on a stitched thread instead), leagues/streak-freeze visuals (ADR 0016 forbids), Calm's full-bleed photography (raster
backgrounds are against docs/03 §1.1 and heavy), glassmorphism/blur (costly on low-end Android), a serif display face
(Ben, 2026-10-18).

## 4. Token changes

All values below were checked against WCAG 2.2 AA with a script (relative luminance, the same formula as docs/03 §2.4).
`tokens.ts` keeps its shape (`light`, `dark`, `space`, `radius`, `elevation`, `type`, `fonts`, `motion`, `touch`);
names change only where noted, so screens migrate token by token.

### 4.1 Colour

| Token | Light now → proposed | Dark now → proposed | Notes (contrast) |
|---|---|---|---|
| `bg` | `#FFF9F0` → `#FAF5EC` | `#14110E` → `#15110D` | Slightly less yellow; ink on bg 15.8 / 15.6. |
| `surface` | `#FFFFFF` (same) | `#211C17` → `#1F1A15` | |
| `surfaceRaised` | unused → `#FFFFFF` | unused → `#29221C` | Dark: elevation by lighter steps (sheet, hero). |
| `bgSunken` | `#F6EEDF` → `#F2EADC` | `#0E0C0A` → `#110E0B` | Track, empty slots. `textSecondary` on it 5.98. |
| `border` | `#E6DAC5` → `#E8DDCA` | `#3A322A` → `#352D25` | Hairlines only (1 px), never around whole cards. |
| `outline` | `#968469` → `#93826D` | `#7F7060` → `#7D6F60` | 3.42 / 3.55 (UI component ≥ 3). |
| `text` | `#2B2118` → `#221A13` | `#F6EEDF` → `#F2E9DA` | |
| `textSecondary` | `#6B5B4B` → `#64554A` | `#BDAE9B` → `#BBAD9B` | 6.58 on bg; 7.86 on dark surface. |
| `textTertiary` | `#7D6B59` → `#7A6A5A` | `#9C8D7A` → `#9D8F7E` | 4.79 on bg (not on `bgSunken`: 4.35, use `textSecondary` there). |
| `primary` | `#0B7A8A` → `#0D6E7A` | `#4FC3D1` → `#6EC1C8` (text, icons, outlines) | White on light primary 5.95; dark primary on bg 9.06. |
| `primaryFill` (new) | = `primary` | `#1E6C74` | **Dark large fills** (buttons, hero, current node) with `text` on top (5.05). Ends the neon fields. |
| `primarySoft` / `onPrimarySoft` | `#D9F0F2`/`#075866` → `#DCEEEE`/`#0A5560` | `#0E3A40`/`#BFEFF5` → `#173B3E`/`#A8DDE1` | 7.06 / 5.85+. |
| `secondary` (ember) | `#C2410C` → streak only: `streakText` `#B8460F`, `streak` fill `#E26A2C` | `#F08A4B` | Ember no longer a CTA colour; 4.93 on bg. White on the ember fill is 3.3, so the fill carries icons only. |
| `success` / `successSoft` / `onSuccessSoft` | `#4E7F1A`… → `#3B7525` / `#E5EFD9` / `#2C5A1B` | `#93C276` text, `#3D6B2A` fill, `#1E2D18` soft | White on success 5.59; dark text on fill 5.23. |
| `error` → "clay" | `#C62F3B` → `#A9473F`; soft `#F6E4DF`; on-soft `#7E2F29` | `#E79A90` text, `#8E3D36` fill, `#35201C` soft | White on clay 5.74; dark text on fill 6.08. Calmer than the alarm red. |
| `warning` → "amber" | `#F2A900` fill → `#8A5A08` (fill with white text, 5.92); soft `#F8ECD2`; on-soft `#6A4708` | `#E7B964`, soft `#33280F` | One hue for the whole "almost" sheet (sheet, icon, button). |
| `xp` | `#FFC21A` → `#E5B53E` "sun" | `#FFD54A` → `#E5B53E` | Fill only (goal ring, XP bar); `text` on it 8.99. XP numbers as text use `#7A5A0E` light. |
| `lapis` | `#2F52C4` (same) | `#8FA8FF` (same) | Story speaker colour stays. |

`focusRing` gets used (it exists but is not drawn today): 3 dp `primary` ring on keyboard focus (web, hardware keyboards).

### 4.2 Typography

**Fonts.** One Hebrew family, **Rubik** (OFL, already bundled through `@expo-google-fonts/rubik`). Load 600 SemiBold in
addition to 400/500/700 and stop using 800 (`Rubik_800ExtraBold` can be dropped from the bundle once no style uses it).
Arabic keeps its own face, because Hebrew UI families are not made for fully vowelled learner Arabic. Candidates, all OFL
and all published as `@expo-google-fonts/*` packages (bundled TTFs loaded by `useAppFonts()` before the splash hides, no
CDN):

| Arabic face | Package | For | Against |
|---|---|---|---|
| Noto Naskh Arabic (today) | `@expo-google-fonts/noto-naskh-arabic` | Proven on devices (spike S4), clear letter shapes | A little dry and small at hero sizes |
| Scheherazade New (SIL) | `@expo-google-fonts/scheherazade-new` | Built for fully vowelled text, dynamic harakat placement, weights 400–700 | Small x-height: needs ~15% larger sizes and taller line heights; a device spike is required |
| Markazi Text | `@expo-google-fonts/markazi-text` | Warm contemporary Naskh | Better as a display face; using it beside Naskh would be a second Arabic font (rejected by the one-font rule) |

Recommendation: keep Noto Naskh Arabic in the redesign (no risk) and run a short device spike with Scheherazade New
(package R0); switch only if Ben prefers it on his phone. Whatever wins is the only Arabic face, set in one place
(`type.ar*`).

**Scale (Hebrew, Rubik).** Hierarchy from size and weight:

| Token | Now | Proposed | Use |
|---|---|---|---|
| `heDisplay` | 32/40 800 | 34/42 700 | Lesson Complete title, onboarding title |
| `heH1` | 26/34 800 | 26/32 700 | Screen titles, hero lesson name |
| `heH2` | 21/28 700 | 20/26 600 | Section headings, sheet titles |
| `heH3` | 18/26 700 | 17/24 600 | Card titles, prompts' context |
| `heBody` | 16/26 400 | 16/24 400 | Body |
| `heBodyStrong` | 16/26 700 | 16/24 600 | |
| `heButton` | 17/22 800 | 18/22 700 | Buttons |
| `heSmall` | 14/22 500 | 14/20 500 | Secondary text |
| `heCaption` | 12/18 500 | 12/16 500 | Captions (≥ 12 stays) |
| `heNumber` (new) | — | 32/36 600 `tabular-nums` | Stat numbers (Lesson Complete, Profile) |
| `hePrompt` (new) | `heH3` | 21/28 600 | The exercise's Hebrew prompt |

**Arabic scale** (Noto Naskh; ×1.15 again if Scheherazade New wins): `arS` 20/38 → 22/40, `arM` 25/48 → 27/50,
`arL` 32/60 → 36/66, `arXL` 44/80 → 48/88, `arHero` 56/96 → 68/120. Line height stays ≥ 1.8× for vowelled text; the
`ArabicText` padding rule (docs/03 §3.2 rule 2) is kept. Match cards and choice options move from `arS` to `arM`.

### 4.3 Spacing, radius, elevation

- **Spacing:** keep the 4 dp base and the names; use an 8-point rhythm in layouts: 8 inside groups, 16 inside cards,
  24 between blocks, 32 between sections; card padding 18–20; gutter 20.
- **Radius:** `xs 8`, `sm 12`, `md 16` (buttons, options), `lg 22` (cards; was 20), `xl 28` (sheets, hero), `pill`;
  tiles 14 (as today, now a token `radius.tile`); `arch` (top radius = width/2) is finally used for character frames
  and the profile avatar.
- **Elevation:** two languages, each with one job.
  1. *Press depth* (the brand's "3D"): only primary buttons and tiles; edge 3 dp (was 4); secondary/ghost buttons flat.
  2. *Surface:* `shadowCard` `0 1 2 rgba(34,26,19,.06) + 0 6 18 rgba(34,26,19,.07)` (Android elevation 2), `shadowSheet`
     `0 -10 34 rgba(34,26,19,.14)` (12). **Dark: no shadows**; a card is `surface` on `bg`, a sheet/hero is
     `surfaceRaised`, plus a 1 px `border` hairline where two surfaces meet.
- `Card` variants: `flat` loses its 2 px border and becomes the shadowed surface; a new `outlined` keeps a 1 px hairline
  for tappable lists; `soft` stays; `raised` folds into `flat`.

### 4.4 Motion

The tokens in `motion` already exist and are mostly unused; the redesign uses them:

| Event | Animation | Token | Reduce motion |
|---|---|---|---|
| Tile to answer line and back | translate + small scale | `spring.settle` | instant |
| Feedback sheet in | spring from below | `spring.sheet` | 150 ms fade |
| Option / tile select | scale 0.97 → 1 | `duration.instant` | none |
| Exercise change | 150 ms crossfade + 8 dp slide from the start edge (RTL) | `duration.fast`, `easing.enter` | crossfade |
| Progress bar | ease to new width | `duration.base` | instant |
| Goal ring (Learn hero, Lesson Complete) | arc closes once | `duration.slow` | static |
| Lesson Complete | character pops (`spring.pop`), stars settle once, numbers count up | `duration.celebrate` | static art, final numbers |
| Character state change | 150 ms crossfade | `duration.fast` | instant |

Rules from docs/03 §6 stay: Reanimated only, one motion in focus, nothing loops, nothing blocks input beyond 400 ms
except Lesson Complete. Budget: no animation that runs per frame in JS; test on a low-end Android (ADR 0002 caveats).

### 4.5 Icons and shapes

Lucide stays (stroke 2 by default, 2.25 today). Active tab: icon in a `primarySoft` pill + `primary` label (state shown
by shape and colour, not stroke width alone). Brand shapes: `Star8` becomes a node shape (option B) and celebration
confetti; the large empty decorative stars on onboarding, Practice and empty states are replaced by character art (C5)
or, before art exists, by the arch frame with the learner's initial or the star at small size.

## 5. Illustration and characters

**Style: "paper-cut tatreez"** (refines docs/03 §12.1): flat rounded shapes without outlines, two tones per colour plus one
highlight, big dot eyes and expressive brows, head ≈ 40% of height, one cross-stitch band on each character, at most six
colours from the app palette, always inside a stone-arch frame or on plain `bg`, never behind lesson text. A first sketch
of Samira, Abu Samir, Karim and Judy is on the Artifact's "Character style" board (direction only).

**Cast** (01-product-spec §7, `content/characters.yaml`): Samira (guide), Abu Samir, Umm Samir, Karim, Judy, the bus
driver, and Daniel/Daniela (the learner, shown only as an initial in an arch until a later phase). No religious or
political symbols by default; Umm Samir's head covering stays a native-review question (docs/03 §12.2).

**States:** `idle`, `happy`, `empathetic` (not sad: raised brows, head tilt), `talking`, `celebrate`. Sizes `xs 48`,
`sm 72`, `md 120`, `lg 200`.

**Where they appear:** the prompt bubble of translate/tile/what-would-you-say exercises (`sm`), dialogue and story
speakers (`xs`/`sm` portraits replacing the letter circles), Lesson Complete (`md`, `celebrate`), the empathetic state on
the wrong sheet is optional (decide after testing), onboarding welcome (`lg`), empty and error states (`md`), unit banner
on Learn option B (`sm`).

**Production.** AI-generated (decision 4, §5.1): one SVG per character and state, approved by Ben, checked by a native
reviewer for cultural fit. Integration: optimise with SVGO and render with
`react-native-svg` (already a dependency, used by `GoalRing` and `GoogleMark`) as one `CharacterArt` component, so art stays sharp and
small (target ≤ 15 KB per state); PNG/WebP at 2×/3× (≤ 60 KB, docs/03 §11.2.4) is the fallback if an SVG is too complex.
Until art exists every slot renders the arch frame with the character's initial, so the redesign does not wait for art.

### 5.1 AI-generated art (decision 4)

**Tool.** Recommended: **Recraft** (V3 or newer). It generates flat vector illustration, exports **SVG** (our pipeline
above), keeps a custom style built from a few reference images, and its licence grants commercial use of the output on
paid plans. Ben can run it in the web app without any key in this repo; if generation should be scripted later, Ben
creates an API key and keeps it out of the repo (`tools/` script reads it from the environment, like the TTS tools).
Fallback: OpenAI `gpt-image-1` or Google Imagen with a reference image for consistency, exported as PNG and traced or used
as WebP (≤ 60 KB). Midjourney is not proposed (no API, weaker control of a character across poses).

**Workflow.** (1) Make the style reference: Samira `idle` from the prompt below, iterate until Ben likes it. (2) Save it as
the Recraft custom style (plus 2–3 frames of the sketch board). (3) Generate the other characters in that style, `idle`
first; Ben approves each character. (4) Generate the four other states per approved character with the same seed/style.
(5) Clean the SVG (SVGO, ≤ 15 KB per state, palette snapped to the tokens below), name `<id>_<state>.svg`, add to
`apps/mobile/assets/characters/`. (6) A native speaker checks cultural fit before the first release with art.

**Style guide for every prompt** (prefix):

> Flat paper-cut vector illustration, warm and calm, for a language-learning app. Rounded geometric shapes, no outlines,
> two tones per colour plus one soft highlight, no gradients, no texture. Large dot eyes, expressive eyebrows, small
> simple mouth; head about 40% of body height; half-body portrait, facing slightly toward the viewer. Exactly one
> cross-stitch (tatreez) embroidery band on the clothing. Palette only: sea teal #0D6E7A, mist #DCEEEE, olive #8C8A55,
> ember #E26A2C, sun #E5B53E, clay #A9473F, limestone #FAF5EC, umber #3A2418, plus natural Levantine skin tones. Plain
> transparent background, centred, room above the head for an arch frame. No text, no letters, no logos, no religious or
> political symbols, no keffiyeh, no caricature.

**Per character** (append to the prefix; state words: `idle` relaxed smile, `happy` big smile, `empathetic` raised brows
and gentle head tilt, `talking` mouth open mid-word, `celebrate` arms up, joyful):

| Id | Prompt |
|---|---|
| `samira` | A 23-year-old Palestinian nursing student from Nazareth, energetic and warm. High ponytail, dark brown hair, small hoop earrings, sea-teal cardigan over a cream top with a cross-stitch band on the cardigan pocket, a small name badge. |
| `abu_samir` | A 60-year-old grocer and café owner from Acre, jolly and kind. Full grey moustache, short grey hair, round belly, olive apron with an embroidered band, holding a small Arabic coffee cup. One eyebrow raised when he laughs. |
| `umm_samir` | His wife, about 58, a warm host who loves cooking. Grey-brown hair gathered back, a light neck scarf with a tatreez border, holding a ladle, offering a plate. (Head covering: leave out until the native review decides, docs/03 §12.2.) |
| `karim` | A 30-year-old software developer from Haifa, relaxed. Round glasses, short black hair, grey hoodie with a small embroidered band at the cuff, headphones around his neck, a phone in one hand. |
| `judy` | A 9-year-old girl, Samira's niece, curious and funny. Short braids, a gap in her front teeth, a sun-yellow coat with a clay-red tatreez band, holding a ball, head tilted as if asking "why?". |
| `sawwaq` | A friendly bus driver in his forties, short beard, sea-teal uniform shirt with an embroidered band on the sleeve, driver's cap, one hand raised in greeting. |
| `dr_nadia` | A 45-year-old Arab doctor at a Haifa hospital, calm and warm. Shoulder-length dark hair with a few grey streaks, reading glasses on a cord, a white doctor's coat over a clay-red top with a cross-stitch band at the collar, a stethoscope. (Head covering: as for Umm Samir, the native review decides.) |
| `shir` | A 24-year-old Israeli nursing student from Haifa, Samira's classmate, cheerful and curious. Shoulder-length wavy light-brown hair held by a clip, a few freckles, a sun-yellow sweater over a white collar, a stethoscope around her neck, holding a notebook. Instead of the tatreez band: one small geometric embroidered patch on the sleeve. |
| `gilad` | A 35-year-old Israeli software developer from Haifa, Karim's colleague, friendly and a little nerdy. Short curly brown hair, light stubble, an olive t-shirt under an open sea-teal overshirt, a lanyard badge, holding a coffee mug. Instead of the tatreez band: one small geometric embroidered patch on the overshirt pocket. |

Shir and Gilad (added 2026-10-21) are Jewish Israeli characters for later units (holidays and customs on both sides, work, neighbours); the tatreez band is Palestinian heritage, so their prompts ask for a neutral geometric embroidered patch instead, which keeps the one-embroidery motif of the cast. Every prompt now also asks for a plain solid background, no arch (the app draws the arch). The learner (Daniel/Daniela) stays an initial in an arch until a later phase. Each approved character is listed with its
approval date in an art manifest beside the SVGs (R9 decides the file).

## 6. Screen by screen

Mockups exist for the screens marked ★; the others follow the same rules.

- ★ **Learn.** Option A: header (section name, level, streak chip), the "next lesson" hero in `primaryFill` with goal
  ring, lesson name, the lesson's new phrases in Arabic with transliteration, and the only primary button; below it a calm
  path: unit title + thin progress, rows on a dashed thread (done = filled check node, current = outlined ring on a
  `primarySoft` row with the "התחילו" pill kept as an outline, locked = sunken lock node, checkpoint = flag). Option B:
  unit banner with a character in an arch and the unit's key phrase, then lessons as tatreez-star nodes on a stitched
  zig-zag thread; the current node carries a callout card with the Continue content (lesson, time, goal ring, button).
  Both keep: Continue card content, goal ring, section and unit headers, "מה תדעו בסוף היחידה", cultural notes,
  section refresh row, "בקרוב" units, What's new panel, nudges.
- ★ **Lesson player.** Header: exit, 12 dp progress bar (fills from the start edge), bulb, counter. Instruction as a small
  label, the Hebrew prompt large (`hePrompt`), in a speech bubble from Samira where the exercise addresses someone. Tile
  answer area becomes a ruled "notebook line" instead of a dashed box; tiles keep their 3 dp edge, larger Arabic. Options
  get 54 dp height, `arM` Arabic, the option's audio inside the option. Footer actions (check, "לא יודע", "אמרתי נכון",
  "לא יכול לדבר עכשיו") always sit in the fixed bottom bar, never mid-screen.
- ★ **Feedback sheet.** Same structure, calmer colours: correct (zaatar), almost (amber, one hue, `≈` icon as docs/03 §2.5
  intended), wrong (clay; title rotation without "כמעט שם", which reads as "almost"). The right answer is shown large with
  Arabic, transliteration and audio; "למה?" in a white inset; report flag in the corner; repeat line kept.
- ★ **Lesson Complete.** Character + "כל הכבוד!" + accuracy band line; one quiet row of numbers (XP, accuracy, streak days)
  and the longest correct run; the hero card "עכשיו אפשר להגיד:" with the sentence large and its audio; one card for the
  daily goal and words strengthened; "שווה עוד מבט" rows; new words as a two-column grid; the "סיום" button fixed at the
  bottom. The unit milestone block (parallel session, ADR 0016) becomes a full-width card above the stats when it shows.
  Checkpoint, test-out and review variants follow the same layout.
- ★ **Profile.** Arch avatar with initial, name, level chip, settings gear; a three-number summary (streak, XP today,
  total XP); "מה אתה יודע" with the three measures, a small bar and the spoken-answers line, "מה אתה יכול לעשות"
  collapsible; practice calendar as rounded squares; weekly report; XP chart with a segmented 7/30 control; account,
  settings and What's new as list rows. The "your voice" card (parallel session) goes under the knowledge card. Every
  current element stays; the settings move to their own screen if Ben agrees (§9, decision 3), otherwise they stay below
  in grouped list rows.
- ★ **Intro card.** Centred card with Arabic at `arHero`, transliteration, a short rule, the meaning, then slow and normal
  audio (normal as the filled primary circle); "מילה חדשה" chip in amber-soft instead of bright yellow.
- **Settings** (screen or Profile section): grouped list rows, segmented controls as one pill track (not separate boxes),
  native-looking switches in `primary`; the level map and What's new keep their content.
- **Practice:** a hero card for "חזרה חכמה" with the count as a large number and the start button inside it; "המילים
  שלמדת" as a list row; the decorative star goes (its number moves into the hero).
- **Words:** search field + a single filter row (chips for order, a "תרגול עצמי" toggle chip); compact two-line rows
  (Arabic, transliteration, Hebrew, audio) so 6–7 words fit.
- **Friends / friend profile / add friend / account:** empty states with a character; list rows instead of cards; the
  activity chart reuses the practice-calendar squares; the Google button gets a branded but app-shaped container.
- **Onboarding:** Samira welcomes in an arch (`lg`), choice rows as large list rows with a radio, step dots instead of the
  thin line.
- **Dialogue and story:** portraits instead of letter circles, bubbles with a small tail and no side bar, the learner's
  turn in `primarySoft`, the active line highlighted by surface step instead of a border.
- **Sheets and modals** (explanation, report, exit, sign-out, What's new): `xl` top radius, grabber, `surfaceRaised` in dark.

## 7. Implementation packages

Each package is one PR with `pnpm check` green (the owner's PC runs its parts, see CLAUDE.md) and e2e only where the
lesson player changes. Every package updates docs/03 for what it changes. Tiers follow Ben's rule: complex work to
Opus/Fable, simple work to Sonnet/Haiku; Opus reviews every PR.

| # | Package | Content | Risk | Builder |
|---|---|---|---|---|
| R0 | Arabic font spike | Scheherazade New vs Noto Naskh on Ben's phone and one low-end Android: clipping of harakat, line height, the `ArabicText` padding rule, APK size. Throwaway screen, no merge. | Low | Sonnet; Ben judges |
| R1 | Tokens v2 + primitives | `tokens.ts` (§4), `fonts.ts` (Rubik 600, drop 800 when unused), `Card` variants, `Button` (3 dp, new fill/onFill tokens, focus ring), `ProgressBar` (12 dp), new `ListRow`, `SegmentedControl`, `StatRow`, `SectionHeader`, `Sheet`, `ArchFrame`; a Vitest contrast test over every pair in docs/03 §2.4 (closes the open proposal in docs/03 §15). Screens keep working with the old variant names mapped. | **High**: touches every screen | Opus (or Fable) |
| R2 | Lesson player chrome + options + tiles | Header, footer bar rule, `ChoiceList`, `MatchPairs` (alignment, icon placement), `TileBuilder` (notebook line, tile motion with `spring.settle`), exercise transition. e2e. | High | Opus |
| R3 | Feedback sheet | Colours, titles, icon set, right-answer block, spring entrance, reduce-motion. e2e. | Medium | Opus |
| R4 | Learn screen | Option chosen in §9 decision 1; hero with Arabic preview (data: the lesson's new items), path rows/nodes, streak chip. | Medium-high | Opus |
| R5 | Lesson Complete | Layout §6 incl. recap blocks and the unit milestone card. | Medium | Sonnet (Opus review) |
| R6 | Profile + Settings | Layout §6; Settings screen if §9 decision 3 is yes (route + moving existing components, no logic change); "your voice" card restyle. | Medium | Sonnet |
| R7 | Intro, tip, speak, type, dialogue, story | Restyle with the new primitives; portraits slot (`CharacterArt` with initial fallback). e2e. | Medium | Sonnet (Opus review) |
| R8 | Practice, Words, Friends, Account, Onboarding, modals | Mechanical restyle with list rows and the new cards. | Low | Haiku for the mechanical parts, Sonnet for Words and Onboarding |
| R9 | Character art integration | `CharacterArt` component (SVG, states, sizes, a11y labels), placements of §5; AI art approved by Ben (§5.1). | Medium | Opus (component), Sonnet (placements) |
| R10 | Motion polish | §4.4 map, reduce-motion paths, a low-end Android check (frame drops on tile flight and sheet). | Medium | Opus |
| R11 | App icon and splash | docs/03 §13 (sea-gradient star with the speech bubble), adaptive icon, splash colour. Art + config. | Low | Haiku (config) |

Order: R0 and R1 first (R0 can run in parallel), then R2+R3 together (same player), R4, R5, R6, R7, R8; R9 when art
arrives; R10 and R11 last. Each finished package ships as a version and goes on Ben's phone (release-per-feature rule).
Blocks that parallel sessions add meanwhile (unit milestone, your voice) are restyled in R5/R6.
The packages also close these [open-items](../open-items.md) rows: I6 and I2 (closed by R1 in 1.9.25: contrast test,
amber "almost" button), I3 (cards done in R1; sheets and other focus rings in R2/R3), I4 (R11).

**R0/R1 done in 1.9.25** (2026-10-19): tokens v2 (§4.1–4.3, with `*Fill`/`on*Fill` pairs for large fills), Rubik
400/500/600/700 without 800, Arabic one step larger behind the `ArabicUI_*` alias families, the device-only Arabic face
switch with a side-by-side sample in Settings (Noto Naskh / Scheherazade New ×1.15), `Card` without borders (no shadows
in dark), `Button` 3 dp with fill tokens, an `amber` variant and a keyboard focus ring, `ProgressBar` 12 dp, the new
primitives `ArchFrame`, `ListRow`, `SectionHeader`, `SegmentedControl` (used by the Settings rows) and `StatRow`, and the
contrast test. Screens themselves are unchanged in layout; they pick up the new tokens. R0 (the font comparison) is the
Settings switch rather than a throwaway screen. Ben saw 1.9.25 on the phone ("seems good", 2026-10-19).

**R2/R3 done in 1.9.29** (2026-10-19): exercise prompts at `hePrompt`; options with ✓/✕ on the card after checking and a
press scale; Arabic truly centred wherever `textAlign: 'center'` is asked (match cards, answers); the tile answer on a
notebook line; tiles with a hairline and 3 dp edge; audio buttons as soft discs (deep fill while playing); the feedback
sheet without the colour stripe, no shadow in dark, white inset answer cards with a ✓/✕ label, ≈ for "almost", and no
"כמעט שם" among the wrong titles. Not done here: Samira in the prompt bubble (waits for art, R9); footer actions that
still sit mid-screen in speak/listen ("אמרתי נכון", "לא יכול להקשיב עכשיו") move to the bottom bar in R7; the lesson
counter vs bar mismatch needs a core helper (open-items I28). Next: R4 (Learn option A, restyle only).

**R4 done in 1.9.30** (2026-10-19): Learn option A as a restyle (no path or Continue logic touched): a "למידה" title with
a streak chip; the Continue hero on `primaryFill` with the goal ring (`onFill`), the lesson's first new phrases in Arabic
with transliteration, and a light "המשך" button; section headers as plain type with the CEFR tag; unit cards without
borders; path rows with a state disc and the current lesson as a soft sea row with an outlined "התחילו" pill, so the
screen has one primary button. Next: R5 (Lesson Complete), R6 (Profile + Settings screen).

**R5 done in 1.9.38** (2026-10-20): Lesson Complete restyled without changing what it shows: a quiet row of numbers
(XP in gold, accuracy, streak) with hairline dividers instead of three bordered boxes, the tatreez-star mark above the
title on a path lesson and a review too, the "עכשיו אפשר להגיד:" sentence at XL, "מילים שהתחזקו" as a plain number,
hairline word rows, section headings at `heH2`. The character above the title waits for the art (R9).

**R6 done in 1.9.39** (2026-10-20): Settings moved to their own screen (`/settings`, §9 decision 3) behind a gear at the
top of Profile, plus a "הגדרות" row at the bottom; every setting, the report row, storage, About (with the version egg),
What's new and the reset moved unchanged, grouped in cards (learning, audio and speech, display and reminder). Profile
opens with the learner's initial in the stone arch next to the name, the five numbers are two `StatRow`s in one
outlined card, and the level map stays on Profile (it is progress, not a setting). The "1 ימים פעילים" line had already
been fixed by then.

**1.9.41** (2026-10-20, Ben's phone report): the new-word colour is lapis instead of gold (gold was XP and sat next to
the "almost" amber); an open gloss is marked by colour and a solid underline, never a background (Android paints a nested
Text's background over the whole Arabic line box: tall blocks); the intro "חדש!" chip is in the flow.

**R7 done in 1.9.43** (2026-10-21): every exercise action sits in the fixed bottom bar (`BarSlot`, a slot store of its
own so only the bar re-renders): "אמרתי נכון" full width with "לנסות שוב" / "לא הצלחתי" / "המשך" side by side under it,
"הצג תשובה" in `say_he_to_ar`, and the quiet links ("לא יודע/ת", "לא יכול/ה לדבר/להקשיב עכשיו") in one style side by
side under the main button; the check buttons inside dialogue and story stay in the flow (the bar there is "הבא" /
"המשך"). The main audio of a card is a filled sea disc (`AudioButton strong`); the intro chip is amber-soft; a tip's
examples are hairline rows in one card (`ExampleRows`); dialogue and story bubbles have a hairline edge, colour only for
a state, no side bar and a sharp "tail" corner at the portrait; the portrait is a small arch with the initial in the
speaker's colour (art waits for R9).

**R8 done in 1.9.45–1.9.47** (2026-10-21): Practice (1.9.45): the count large inside the "חזרה חכמה" hero (`primaryFill`
while something waits) with the start button in it, "המילים שלמדת" as a list row, no decorative star. Words: a row of
`FilterChip`s instead of a card of switches and segmented rows, and compact two-line rows with hairlines (6–7 words per
screen). Onboarding (1.9.46): step dots, choices as list rows with a radio, the welcome star in a 120dp stone arch
(Samira's place until R9). Friends and sheets (1.9.47): one card of hairline rows for the people you follow, empty and
error states in a stone arch, every bottom sheet and dialog at `xl` radius on `surfaceRaised` with a grabber on the
sheets (`SheetGrabber`); the native Google button with a hairline edge and depth 3.

**R11 done in 1.9.48** (2026-10-21): the Expo template icon is replaced (docs/03 §13): `apps/mobile/scripts/make-icon.mjs`
draws the icon, the Android adaptive layers, the splash mark and the favicon from SVG (sea gradient, cream two-square
tatreez star with a running-stitch line, ember speech bubble). Splash and adaptive background `#0B7A8A`; iOS uses
`icon.png` (the Expo Icon Composer bundle is removed). Native config changed: the next phone build runs `prebuild --clean`.

**R10 in 1.9.49** (2026-10-21), the parts that need no device check: the next exercise comes in with a 150 ms fade and
an 8 dp slide from the right edge (`ExerciseEnter`, React Native Animated on the native driver; a fade only under
reduce motion), and a tile gives a little (0.96) under the finger. Already there: the goal-ring arc, the Lesson Complete
burst and XP count-up, the feedback sheet's rise, the progress bar ease. Left in open-items I29: the tile flight and the
low-end Android check.

**R9 in 1.9.51** (2026-10-21): Ben generated the cast with Gemini (Samira as the style reference) and approved it. `tools/char-art`
cuts each JPG out of its white or cream background into `apps/mobile/assets/characters/<id>_<state>.webp` plus a head crop,
and writes `features/characters/art.generated.ts`. `CharacterArt` shows a character in the stone arch (full figure or head);
Samira welcomes on onboarding and stands above the Lesson Complete title (happy, celebrate on a passed checkpoint, her idle
until those exist); every dialogue and story portrait with art shows the head crop, `talking` while the line plays.
Open (D8): Samira's moods, "talking" for the others, the native check. **1.9.57**: every character has all five states (moods sheets as 2×2 grids or rows of four; hair gaps between braids removed); open (D8): the native check.

**Story as a chat, 1.9.54** (2026-10-21): Ben disliked the story screen. Options A–E and edge cases are on the canvas, and he
chose E2: the story reads like a messaging app in the app's own look (white and sea bubbles, both faces and names at the
start of a run, the newest line's play and slow buttons, checks as a white card). See screens/lesson-player.md §J.

**Dialogue as a chat, 1.9.56** (2026-10-22): the same chat for the dialogue exercise, approved on the canvas: you on the other side
in the sea bubble with no face (as in any chat), the characters with face and name, your turn as a dashed bubble with the hint
and its tool in a card, "… מקליד" in the header and as a bubble. See screens/lesson-player.md §H.

Small issues found during the audit, fixed inside the package that touches the screen (not separate work): the lesson
counter shows "0/7" while the bar is half full after the intro cards (R2); the wrong-sheet title rotation includes
"כמעט שם", which reads as "almost" (R3); a gendered `match_pairs` card shows both Arabic forms (`أَهْلا فيكَ / فيكِ`)
over the masculine transliteration only (R2; check the data path before changing content); the Profile line "1 ימים
פעילים" needs a singular form (R6; already fixed: `historyCaption.ts` says "ביום אחד של לימוד").

## 8. Guardrails

- **RTL first:** logical properties only; progress fills from the start edge; arrows flip, play/mic do not (docs/03 §9).
- **Contrast:** every new pair ≥ 4.5 (text) / 3 (large text, UI parts), checked by the R1 test in light and dark.
- **State never by colour alone:** icon + text + shape on every feedback and path state (docs/03 §2.5).
- **Touch:** ≥ 48 dp everywhere; tiles ≥ 56.
- **Dynamic type and `arabicScale`:** layouts must survive 200% Hebrew and the 1.3 Arabic step; nothing truncates Arabic.
- **Performance:** no blur, no large raster backgrounds, SVG art ≤ 15 KB per state, Reanimated on the UI thread, test on a
  low-end Android before each player release.
- **Nothing removed:** each PR lists the elements of the screen before and after; a reviewer checks the lists match.

## 9. Decisions (Ben, 2026-10-19)

1. **Learn layout: option A** (next-lesson hero + calm path). Ben had no preference; A was the recommendation. R4 builds
   it as a restyle only: the Learn/Continue logic belongs to the learning-engine work and is not touched.
2. **Arabic face: Noto Naskh Arabic** (2026-10-20). Ben compared both on the phone with the R1 switch and kept the old
   one: "הגופן הערבי החדש עושה בעיות, עדיף את הישן". He did not say which problems; the likely ones are the comparison's
   own limits: Scheherazade New was drawn 15% larger only where `prefs.arabicScale` applies, so tiles, the feedback
   sheet and other fixed-size Arabic stayed small next to the larger text, and its taller marks had less room in those
   fixed line heights. 1.9.34 removes the switch, the Scheherazade font and the per-face scale; a phone that had
   picked Scheherazade simply loads Noto Naskh (the stored choice is no longer read).
3. **Settings: their own screen** behind a gear on Profile; every setting stays (R6).
4. **Character art: AI-generated**, each character approved by Ben before it ships; initials in arch frames stay as the
   fallback until then. Style guide, tool and prompts: §5.1.
5. **Wrong answers: calm clay** (WCAG AA, §4.1).

Also settled (2026-10-18): one Hebrew font family (Rubik), no serif headline face.

## 10. Sources

- [Duolingo: shape language, Duolingo's art style](https://blog.duolingo.com/shape-language-duolingos-art-style/)
- [Design Week: Duolingo owl receives makeover](https://www.designweek.co.uk/issues/2-6-january-2019/duolingo-owl-receives-makeover-as-app-becomes-more-gamified)
- [Blake Crosley: Headspace, designing for calm](https://blakecrosley.com/guides/design/headspace)
- [Scheherazade New (Wikipedia)](https://en.wikipedia.org/wiki/Scheherazade_New), [Fontsource: Scheherazade New](https://fontsource.org/fonts/scheherazade-new/about)
- npm registry: `@expo-google-fonts/scheherazade-new` 0.4.3, `@expo-google-fonts/markazi-text` 0.4.1 (MIT AND OFL-1.1)
- The live app (web build 1.9.9) and its code at commit 5b5f29a.
