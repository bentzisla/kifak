# ADR 0032 · Long input: long stories and stories heard without their text

- Status: **accepted** (Ben, 2026-11-27, project thread "Compare Duolingo's Italian B2 course to Kifak": "למזג", on the proposal of the same day; from [ADR 0028](0028-volume-input-and-pace-to-b2.md) §2, which asked for this ADR before U34; open item I45). Built in 1.10.69; the pilot is the story of U33 (`u33.l6`).
- Amends: [ADR 0014](0014-story-player.md) §1 (the limits of a `story`), §2 (the story lesson's list) and §4 (the player), from Section 5 on only; [docs/05-content-schema.md](../05-content-schema.md) §2 and §3.
- ADR 0016: serves goal 1 (understanding people at their own length and speed is what a B1 learner lacks most; the course gave only 8–12 lines with the text on screen).

## Context

ADR 0028 §2: from Section 5 a story may run 20–40 lines with more than two speakers, and a listening exercise may be a monologue or a dialogue of several sentences heard without its text. Two things stood in the way: the validator's limits for a `story` (8–12 lines, exactly two speakers, 2–4 checks, one question after it), and the player, which shows every line as it plays.

The player already had the two parts a listening story needs, as options on the opening card: "להאזין קודם, בלי טקסט" plays every line with nothing on screen, and "ישר לשאלות" asks only the checks, each under its hidden line. So this ADR adds no exercise kind.

## Decision

### 1. A long story (Section 5 on)

In a unit of Section 5 or later the limits of a `story` are:

| | Sections 1–4 (ADR 0014) | Section 5 on |
|---|---|---|
| Lines | 8–12 | 8–40 |
| Speakers besides the narrator | exactly 2 | 0–4 |
| Narrator lines | at most 3 | at most 3 when two or more characters speak; free in a monologue (one character, or the narrator alone) |
| Checks | 2–4 | at least 2 and at least one for every 10 lines, at most 8 |
| Questions after the story | 1 | 1–3 |

Everything else in ADR 0014 stands: no new items, checks graded by their first attempt, at least two checks that are not `build`, no restart after a miss, the closing `speak_respond`.

### 2. A story that is heard: `listen: true`

```ts
{ kind: "story"; titleHe: string; sceneHe: string; lines: StoryLine[]; listen?: true }
```

Allowed from Section 5 only (validator error earlier). In the player:

1. The opening card says the story is for listening. The bottom button is "האזנה": every line plays in turn with no text; the card shows who is speaking and the line's number. A press while it plays stops it.
2. After the last line the button becomes "לשאלות": only the checks are asked, each under its line, which stays hidden with its clip to play again until the check is answered (the existing "ישר לשאלות" flow).
3. Only after one full listen two more buttons appear: "להאזין שוב" and "לקרוא את הטקסט", which opens the story as a read story. Reading is the learner's choice, never the first thing offered. The checks and their grading are the same either way.
4. With sound off (the preference, or "I can't listen now") the story is read as text, as ADR 0014 §4 says for every story.

A monologue is a `listen` story with one speaker or the narrator alone.

### 3. Schema version

`listen` is an optional field. An app that does not know it reads the story as an ordinary story (it does not re-validate packs), which is the sound-off behaviour, so `CONTENT_SCHEMA_VERSION` stays 8. The first story with more than two speakers raises it to 9: an older player gives only two characters a face and a side.

### 4. Audio

A 40-line story is 40 clips. Until Ben has heard a section's voices, long input is assembled, wherever it can be, from lines that already have a clip (ADR 0028 §2); new lines go through the sampling flow of ADR 0031. The pilot adds no clip.

### 5. Pilot

`u33.l6` ("איפה הדגים?", 10 lines, two speakers) becomes a `listen` story. Nothing else about it changes. A learner who finished it is not asked to play it again.

## Consequences

- The input lessons of U34 on (ADR 0028 §1) can be written: a long story, a monologue heard without text, and up to three questions.
- docs/07 lists the lessons of Sections 5–7 unit by unit (the same open item, I45).
- If Ben finds the listening pilot too hard or too easy on his phone, the change is one line of content (`listen`) and the wording of the card.

## Considered and rejected

- A new exercise kind (`listen_story`): it would repeat the story's lines, checks, grading and audio rules for one flag's difference, and need a schema bump at once.
- Hiding the text for good: a learner who did not understand must be able to see what was said, or the exercise teaches nothing. The text comes after the effort, not instead of it.
