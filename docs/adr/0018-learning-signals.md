# ADR 0018 · Learning signals: mistake patterns, card feedback and opt-in course statistics

- Status: **accepted** (2026-10-18; drafted the same day). Ben answered the seven open questions on 2026-10-18 (section "Decisions on the open questions" at the end); the body below already follows them. Step 1 (§8) shipped in 1.9.19 (see "Implementation notes" at the end); steps 2 and 3 are not built. Ben, 2026-10-18: progress, errors and learning speed should reach "an agent that will analyze everything", which adds reinforcement, shows "a card explaining a subject that he might have not understood well", marks words as difficult, and uses everyone's statistics to see "what the app does well, what not, what explanations are good". This ADR covers the parts that need no AI inside the app, plus the data and the weekly agent that the AI parts would later build on (§7).
- Amended by: [ADR 0019](0019-recall-and-review-capacity.md), [ADR 0029](0029-first-party-usage-analytics.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [ADR 0001](0001-no-business-features.md) §7 and [ADR 0007](0007-accounts-backend-sync-friends.md) §7 (a second kind of data the app may send besides progress: opt-in learning statistics, §6); [ADR 0008](0008-retention-and-challenge.md) §3 (contrast exercises as a generated review, §3); [docs/05-content-schema.md](../05-content-schema.md) §2 (`remedyFor` on `tip_card` and `grammar_tip`, §4); [docs/02-architecture.md](../02-architecture.md) §1 (the Analytics row). **Not** amended: [ADR 0011](0011-problem-reports.md)'s last line stays true for reports (§6 is a separate stream); FSRS stays the only scheduler; the fixed guided path and ADR 0009's withdrawal of the forced review before the next lesson; guests never touch the network; no third-party analytics SDK; ADR 0016 (every addition below names which of its goals it serves).

## Context

What the app already knows about each learner, without AI (all in `packages/core`):

| Ben's idea | What exists |
|---|---|
| "Mark a word as difficult" | FSRS difficulty and stability per item; a **leech** (≥ 4 lapses, `packages/core/src/srs/leech.ts`) is re-taught, not reviewed as is |
| "Extra lessons for refreshing and reinforcing" | The section refresh (ADR 0009), warm-ups ranked by neglect, mastered items skipped (ADR 0012) |
| "Learning speed" | Latency per answer feeds the challenge controller (`packages/core/src/challenge/latency.ts`) |

What signed-in learners already sync to D1 (`packages/core/src/sync/types.ts`, `ReviewEntry`): per item, the grade, the time, the latency, the exercise kind and the skill. Not synced, and not even kept on the device after the session: **which exercise** it was, and **what the learner answered** when wrong.

What nothing in the app knows:

1. **Why** an answer was wrong. FSRS sees right or wrong; it cannot tell a confusion between two words from a gender slip or an MSA form.
2. Whether a `tip_card`, `grammar_tip` or `explainHe` **helps**.
3. Anything **across learners**: which exercise is broken, which distractor traps everyone, which lesson people leave halfway, which items become leeches for many people. Today this reaches the team only through problem reports (ADR 0011) and Ben's own play.

An LLM that reads a learner's numbers and decides what they review would schedule worse than FSRS: slower, paid per call, not deterministic, not testable, and it needs the network (guests and offline learners would lose it). The idea's real gap is points 1–3, and points 1–2 are best solved by rules on the device.

## Decision

### 1. Principle: rules decide, AI advises

- **The scheduler stays FSRS in `packages/core`.** Nothing in this ADR lets a model change a learner's path at runtime.
- **AI works at the course level, offline, and proposes** (§6): a weekly report and draft changes that Ben approves. Changed or new Arabic stays `reviewStatus: draft` and goes to native review as always.
- **No AI-written Arabic reaches a learner** without a human reading it.
- **Guests and offline learners lose nothing**: §2–§5 run on the device for everyone; only §6 needs an account, and it is opt-in.
- ADR 0016: §2–§5 serve goal 1 (a correction the learner can use, retrieval aimed at their own confusions) and goal 2 (an honest picture of what is hard for them); §6 serves both through better content.

### 2. Mistake classification (core, on the device, every learner)

A pure function in `packages/core/src/engine/` classifies every wrong first-try answer (verdict `wrong`; `almost` stays its own verdict) into one **mistake type**:

| Type | Rule | Applies to |
|---|---|---|
| `confusion` | The answer equals, in any form (`allForms`, gender-resolved), the text of **another lexicon item** (`itemsForArabic`). Records the pair (tested item, other item). | choice kinds (the chosen option), typing (normalized typed text), `tile_build` (a distractor tile that is an item), speech (the transcript) |
| `gender` | The answer equals the **other** `byGender` form of the target. | every kind whose target has `byGender` |
| `msa` | The typed or spoken answer contains a form from `content/lint/msa-blocklist.yaml`. | typing, speech |
| `order` | `tile_build`: the right tiles in a wrong order. | `tile_build`, `tile_build_he` |
| `other` | None of the above. | all |

- The type and the other item go into the session's item outcomes and onto `ReviewEntry` as an optional `mistake: { type, otherItemId? }`. No free text is stored or synced here. `ReviewEntry` in `packages/sync-protocol` is a plain `z.object`, so an older Worker silently drops the field: the Worker ships first.
- No FSRS grade changes because of the type. It is a signal for §3, §4 and §6.

### 3. Confusion pairs and contrast exercises (core, on the device)

- **Active pair.** A pair (A, B) confused at least **2 times in 30 days**, in either direction, is active. It is derived from the event log, like cards, so it syncs between a learner's devices with no new event type.
- **Contrast exercise.** Practice, warm-ups and the section refresh give an active pair one generated exercise each time they pick A or B: a `translate_select` or `listen_select` (as `packages/core/src/practice/generate.ts` already makes) whose distractors **include the other item**. This keeps ADR 0008 §3's limit: only existing `text` and `he` are recombined.
- **Retired** after 3 correct contrast answers on 3 different local days.
- **Shown to the learner**: the learned-words screen (`apps/mobile/src/features/words`) gets a filter "קשות לך": leeches and items in an active pair, each pair shown side by side with both meanings and audio. This is the "difficult" mark Ben asked for, derived, not a new flag.

### 4. Remedy cards: the right explanation in the next lesson

- **Authored link.** A `tip_card` or `grammar_tip` may declare what it explains: `remedyFor: { items?: ItemId[]; mistakes?: ("gender" | "msa" | "order")[] }`. Authors (or the subagent pipeline) add it to existing cards; no new card text is needed to start.
- **Trigger** (any one, per learner):
  - an item listed in a card's `remedyFor.items` becomes a leech, or is in an active confusion pair;
  - 3 mistakes of a type listed in `remedyFor.mistakes` within the current section.
- **Effect.** The card is shown as the **first exercise of the learner's next lesson**: ungraded, skippable with one tap, not counted in the 12–16 rule (as ADR 0005 §1). At most **one** remedy card per lesson; the same card at most twice, at least 7 days apart. When several cards qualify: the one whose trigger has more mistakes, then the course order.
- **Not a mandatory extra lesson.** ADR 0009's forced review before the next lesson was withdrawn on 2026-10-07; a card inside the next lesson costs about ten seconds and blocks nothing.
- **Schema version.** `remedyFor` is a new field on a strict exercise schema, so an older app would reject packs that carry it: `CONTENT_SCHEMA_VERSION` and `SUPPORTED_SCHEMA_VERSION` go from 3 to 4. (Ben chose to share ADR 0017's step from 2 to 3, but that pilot shipped in 1.9.14 the same day, before this ADR was merged; see decision 7.)

### 5. Card feedback

- Every `tip_card` and `grammar_tip` gets two quiet buttons under its text: "עזר לי" and "לא הבנתי". The `explainHe` line in the feedback sheet gets the same two as small icons, away from the Continue button (the lesson ADR 0011 learned about the flag icon).
- **For the learner** (on the device, everyone): "לא הבנתי" makes the card a remedy (§4) for the next lesson, once. Pressing nothing is the normal case and means nothing.
- **A request for a better explanation** (opted-in learners): "לא הבנתי" is also sent as a rewrite request for that card. One press is a vote, not an order: a learner may simply not have read it, and a learner can press it on purpose. The agent (§6) proposes a rewrite only when the card's requests are high **relative to the learners who saw it** and the before/after measure agrees; otherwise the requests only raise the card in the report. Only a learner's first "לא הבנתי" per card counts (later presses still re-show the card on the device), and a learner's requests count at most 10 a day.
- **For the course** (§6, opted-in learners only): the counts, plus a **before/after measure** computed by the agent: the first-try error rate on the card's items (its lesson's `newItems`, or `remedyFor.items`) in the 10 graded answers before the card and the 10 after, per learner, then averaged. What learners do counts for more than what they say.
- A card is identified by lesson id, exercise id and a hash of its Hebrew text, so an edited card starts new counts.

### 6. Opt-in learning statistics and the weekly course-health agent

**Who.** Signed-in learners who turned on a Settings switch "שיתוף נתוני למידה לשיפור הקורס". The app asks once, after the learner's first completed unit, with one line on what is sent; the answer can be changed in Settings at any time. Off by default. Guests: never.

**What is sent** (`POST /v1/learning-stats`, access token required, batched, queued offline like problem reports; schema in `packages/sync-protocol`, strict):

- per graded **first-try** answer: `lessonId`, `exerciseId`, `exerciseKind`, `contentVersion`, `appVersion`, the verdict, the input mode (choice, tiles, typed, speech, self), the latency, the mistake type and other item (§2), and for a wrong **typed** answer the normalized text, at most 60 characters, through the existing scrubbers;
- per lesson **left before the end**: the lesson id and the index of the last exercise answered;
- card feedback (§5).

Not sent: no device id, no screen time outside lessons, no location, no notes. Nothing of this is shown to friends.

**Stored.** A separate D1 table, not the sync event log: the log is the learner's own progress, and reusing it for course analysis would quietly change its purpose. Rows carry a random **stats id** kept on the user row, not the user id, so the analysis never sees accounts; deleting the account, or turning the switch off and choosing "מחק נתונים ששיתפתי", deletes the rows by that id. Raw rows are kept 90 days, then rolled up into per-exercise daily counts (no stats id) and deleted. Limits: 500 answers a day per learner, body at most 32 KB per batch. Cost (Workers Paid, D1 at $1 per million rows written): 45 answers a day for 1,000 learners is about 1.4 million rows a month, about $1.4.

**Reading.** No read endpoint, as with reports. A script in `backend/api/scripts/` reads D1 through wrangler with the owner's login.

**The weekly course-health agent.** A project skill, like `triage-reports`, run every week by a scheduled task on Ben's PC (wrangler is logged in there), with a cheaper model doing the queries and the drafts (Opus reviews). It updates one ranked report, an Artifact page with a fixed link that Ben reads on his phone; each row has the evidence (n, rates), a suggested handling, and for content fixes a draft branch that follows the delegation templates:

1. exercises whose first-try error rate is at least twice their lesson's (sample rule below): probably a bad prompt, two right options or a missing `alsoAccept`;
2. **trap distractors**: one wrong option takes more than half of an exercise's wrong answers;
3. frequent wrong typed answers that may be right: candidates for `alsoAccept` or `acceptedVariants`, checked against `marked_wrong` problem reports;
4. items that become leeches for more than 15% of the learners who met them: a better intro, a tip card, or a later place in the course;
5. confusion pairs common across learners: a contrast tip card with `remedyFor`;
6. lessons with high abandonment, and the exercise where people leave;
7. cards: "לא הבנתי" share and the before/after delta; the weakest get a rewrite proposal;
8. lessons outside the 75–85% first-try accuracy band (ADR 0008).

**Sample rule.** While fewer than 100 learners shared data in the last 30 days, the agent uses **everyone** who shared and sets no minimum: every row shows its n and is marked "few learners, a hint only". From 100 such learners on, a row needs n ≥ 30 learners for that exercise, item or card; rows below it are listed apart as "too few learners to judge".

Ben approves, edits or rejects each proposal; nothing merges on the agent's word. An approved proposal becomes a row in [docs/open-items.md](../open-items.md) (or a branch, for a content fix) and leaves the report.

### 7. Not in this ADR (each needs its own ADR, and would build on this one)

- **"Why was I wrong?"** in the feedback sheet: a Worker route to Claude, grounded in the lexicon and the curriculum rules, Hebrew output only, cached per (exercise, wrong answer), with the most-asked explanations reviewed and promoted into authored cards.
- **AI conversation practice**, limited to the words the learner knows ([docs/02-architecture.md](../02-architecture.md) §1 already plans the route and the MSA-guard filter).
- **Per-learner AI recommendations** that become events core consumes (`flag item`, `show card`), if §3–§4's rules turn out to miss real cases.

### 8. Rollout

1. Core: mistake classification, confusion pairs, contrast exercises, remedy cards, the "קשות לך" filter; `remedyFor` in the schema and the validator; card feedback buttons (local effect only); one unit's cards linked as a pilot. One release, schema 3 → 4. Works for guests.
2. Worker: the stats route, table, roll-up and deletion; the Settings switch and the one-time ask; the privacy policy updated **before** the release that sends anything.
3. The agent skill, its Artifact report and its weekly schedule. With few learners the sample rule (§6) applies: the first reports run on everyone who shares (at first mostly Ben) and the problem reports, and say so.

## Consequences

- The app can tell a learner **what** they keep mixing up and fix it with a targeted drill and the right card, offline, with no new content to write at first.
- The team gets its first view of the course across learners. This is the first data sent for the course's benefit and not the learner's own: hence opt-in, a stats id instead of the account, its own deletion, and the privacy policy change (Amendment 13, GDPR).
- One more element on cards and on the feedback sheet. Both are quiet and never block.
- Two schema changes (`ReviewEntry.mistake`, `remedyFor`), one Worker route and table, one script, one skill.
- The before/after measure is weaker than an A/B test (some improvement would happen without the card, and learners who saw it are not a random group). It is enough to rank cards, not to prove an effect.

## Considered and rejected

- **An LLM that reads each learner's data and schedules their reviews.** Worse than FSRS at the job, paid per call, not deterministic or testable, needs the network (§1).
- **Mandatory extra review lessons.** ADR 0009's forced review gate was withdrawn; a remedy card inside the next lesson does the teaching without the wall.
- **Thumbs only.** What learners like and what helps them are different; the before/after measure is the one that ranks cards.
- **Analysing the synced event log.** It is the learner's progress, synced for their devices; a separate opt-in stream can be turned off and deleted on its own.
- **A/B tests of explanations.** Cut by ADR 0002; can be reopened when there are enough learners.
- **A third-party analytics SDK** (PostHog and the like). ADR 0002 cut it, and the data would leave Cloudflare.

## Decisions on the open questions (Ben, 2026-10-18)

1. **Default:** the app asks once, after the first completed unit; off until the learner says yes (§6).
2. **Wrong typed answers:** the normalized text is sent, capped at 60 characters (§6).
3. **Buttons on `explainHe`:** on cards and on the feedback sheet's `explainHe` line, the sheet's as small icons (§5).
4. **"לא הבנתי":** re-shows the card next lesson **and** sends a rewrite request, with Ben's reservation: one learner's press is not a reason to write a new card (they may not have read it, or may press it on purpose). The agent proposes a rewrite only when requests are high relative to the card's viewers and the before/after measure agrees; one counted request per learner per card, at most 10 a day (§5).
5. **Thresholds:** 2 confusions in 30 days and 3 mistakes of a type per section stay. n ≥ 30 applies only once there are many learners; with few, the agent uses everyone who shares (§6, sample rule: under 100 sharing learners in 30 days, no minimum).
6. **Weekly report:** an Artifact page with a fixed link; approved proposals become rows in [docs/open-items.md](../open-items.md) (§6).
7. **Order:** Ben chose to ship together with ADR 0017's pilot, in one release and one schema step. That pilot shipped in 1.9.14 (schema 3) on 2026-10-18, before this ADR was merged, so step 1 takes its own step from 3 to 4 (§4, §8). Older apps keep the content they have, as with every schema step.

## Implementation notes (step 1, 2026-10-18)

Choices made while building §2–§5 that the text above left open:

- **Where.** The classifier is `packages/core/src/engine/mistakes.ts`; the derived mistakes, pairs, remedy picking and the "קשות לך" lists are in `packages/core/src/signals/`. The app keeps the remedy history, the "לא הבנתי" requests and the card presses in the store's key/value store (`remedy_shown`, `remedy_requests`, `card_feedback`); none of them is sent in step 1.
- **One mistake per item per session.** A session writes one `ReviewEntry` per item, so it carries the mistake of the item's first wrong first try in that session. Two confusions therefore need two sessions, which makes a pair a little harder to trigger than "2 confusions" read per answer.
- **Not classified:** "לא יודע", a self-assessed miss ("לא אמרתי נכון"), a skipped line and `match_pairs` say nothing about why, so they get no type. The items a wrong answer blames inside a sentence (constituent credit) get the answer's type; only the item a confusion was about keeps `otherItemId`, the others are `other`.
- **Retiring a pair needs a record of contrast answers**, which `ReviewEntry` did not have: an optional `contrast: ItemId` is set when a first-try right choice had the item's active partner among its wrong options. Like `mistake`, the Worker strips it until it is deployed with the new `@app/sync-protocol`.
- **`msa`** looks for the blocklist's `replacements[].msa` forms only (written by `pnpm build-content` to `generated/content/app-msa-forms.json`); the regex `patterns` stay validator-only. `gender` on a transcript uses the speech score against the other form, elsewhere an exact (normalized) match; forms that differ only in vowel marks cannot be told apart.
- **Remedy cards** come only from lessons the learner has played; the lesson about to start never gets its own card; a checkpoint, a review and a unit test never get one. A card shown because of "לא הבנתי" does not count toward the two automatic showings.
- **"לא הבנתי" on an `explainHe` line** re-shows that note as a card titled "הסבר שביקשת לראות שוב" (no new content text).
