# Plan · Redesign 2026-11: "paper and ink, one colour per unit"

Status on 2026-11-05: **approved by Ben**, built in stages (§4). Stages 1–3 and most of 5 are in PR #260, which Ben asked
to hold until the app looks like the mockups.
Mockups of every screen, light and dark, with live motion demos: [כיפכ: מראה חדש](https://claude.ai/artifact/3NdNdaunypYDfBBXmaAXqD)
(private Artifact; seven review rounds with Ben, 2026-11-04/05). It follows and replaces the direction of
[2026-10-ui-redesign.md](2026-10-ui-redesign.md) ("quiet page, bright thread"), whose primitives it keeps.

Ben's brief: the UI looks dated and "too AI". The new one should look new, designed and invested, with high-level UX that
borrows ideas that work from well-known apps (Duolingo and apps unrelated to learning). Motion and delight are welcome when
they make learning easier and more inviting, never to turn the app into a game ([ADR 0016](../adr/0016-teacher-not-game.md)).

## 1. Decisions (Ben, 2026-11-05)

1. **One colour per unit.** The whole unit wears it (buttons, progress, the path node, the Continue card, the lesson).
2. **Heebo** replaces Rubik as the one Hebrew family.
3. **Five tabs:** היום · מסלול · מילים · חברים · אני (practice moves into היום and מילים).
4. **Animated characters as a pilot:** Samira in Rive first (layers, breathing, blinking, mouth); the rest after Ben sees
   her on the phone.

Also agreed in the review rounds: nothing the app has today is removed, including the hidden features (the four-finger
pinch report, the 7-tap proverb on the profile, the 7-tap free-text nudge in friends settings); every testID stays; the
slow-play button says "×0.7" (no animal); a placed tile can be dragged to reorder; text never sits on a character (a text
zone with a unit-colour gradient, the art on the other side); characters are defringed (no white halo) and heads are
re-cropped centred; a tip card that explains a form shows every form with its meaning (separate work).

## 2. Colour and type (stage 1)

- Paper and ink: `bg` white, `text` `#12141A`, cool greys; dark mode is ink-night, not warm brown.
- `accents` (`lapis`, `sea`, `plum`, `olive`, and `ink` for the reading course) replace the `primary*` tokens inside an
  `AccentProvider`; `accentForUnit()` maps a unit or lesson id to its accent. docs/03 §2.6.
- Every contrast pair is tested for every accent, light and dark (`tokens.contrast.test.ts`).
- Heebo 400–900, imported per weight; headings 800.
- `mark` / `onMark`: the highlighter behind a word met for the first time (used from stage 3).

## 3. What stays

The engine, content, audio, routes and testIDs. Each stage restyles or re-lays out; none removes a feature. The e2e web
run (`E2E_CHANGED=1`, or the touched units) runs at the end of each stage that changes the player or navigation.

## 4. Stages

The new-word highlighter (`mark` behind a word met for the first time) is drawn as its own view behind the short headword
of an intro card (`intro-highlight`). Inside running text it would be a nested `Text` background, which Android paints
over the whole line box (a tall block at Arabic line heights; see `WordGloss.tsx`), so new words in sentences keep the
`newWord` colour.


| # | Stage | Status |
|---|---|---|
| 1 | Tokens (paper and ink, unit accents), Heebo, tab bar in ink, accent on the lesson player, the Continue card and the unit cards | done (PR #260) |
| 2 | היום and מסלול: the Today screen (week strip, Continue card with "after the lesson you can say", review of fading words), the path with unit covers, the pill tab bar | done (PR #260); the deep lesson card comes with the deep lesson |
| 3 | Lesson player: segmented progress, "×0.7" slow button, tiles that fly and can be dragged, the wrong answer as a suggested edit (struck word, inserted word), intro card with the highlighter, chat bubbles on paper | done (PR #260). Second pass from Ben's review (2026-11-06): the tile builder asks in a speech bubble beside the guide's face, on notebook lines every 51, grey place-holders in the bank; a wrong tile answer shows the edit too (core `tileWords`, not for an order mistake); the dialogue header is the name and "3/6", the replay sits in the bubble, and your turn is a sheet at the foot with what to say |
| 4 | Word-by-word audio (word timings for the ElevenLabs clips; the only stage that touches the audio tools) | |
| 5 | Lesson end (story cards, tappable accuracy breakdown), words, me and settings | in PR #260: the lesson end in the unit colour with "now you can say" and the accuracy sheet, words as chips with strength bars, Me with the centred portrait and KPIs, settings in grouped lists with a live preview (the account row on top; a setting with a note or more than three choices is a row with its value and "‹" that opens the choices under it), and the lesson end as three full-screen story cards in the unit colour (`LessonStories`). Every size is the mockup's through `mk()` (its phone is 284 pt wide) |
| 5b | Third pass from Ben's review (2026-11-06), the gallery screens one by one | in PR #260: options, listening (a big disc between "×0.7" and "שוב"), match pairs, fill-gap (a gap in the sentence with a tile bank), typing (the `.gmode` switch); speaking (the request in a speech bubble, the mic with a live wave, "אמרתי נכון ✓" beside "לא יכול לדבר עכשיו"); explanation cards as one grey box with the forms table and the sentence boxes; the story chat on paper; the lightbulb at the far end of the lesson header; intro screens for the checkpoint, the unit test and the section refresh (`SessionIntro`); onboarding as the mockup's four steps (goal and reminder on one); friends' faces, the report sheet's reason chips, the opening error |
| 6 | Characters: expressions by state, scenery per unit, cleaned art and new head crops; then the Rive pilot with Samira | |

The deep lesson ("שיעור מעמיק") is built in its own thread on top of stages 1–3.
