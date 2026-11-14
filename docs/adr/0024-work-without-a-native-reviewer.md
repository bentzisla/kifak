# ADR 0024 · Work goes on without a native reviewer for now

- Status: **accepted** (2026-10-28, Ben: "a native reviewer won't happen soon; set it aside, move on without it, document everything that needs one and come back to it later").
- Amended by: [ADR 0030](0030-teacher-forms-are-native-approved.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [docs/04-curriculum.md](../04-curriculum.md) §7 step 3 (every item passes a native speaker) and [delegation/README.md](../../delegation/README.md) (a native approves all Arabic before merge), while this ADR is in force. **Not** amended: hard rule 5 (nothing is `native_approved` until a human native reviewer approves it), the MSA guard (§3), the settled pronunciation choices (§2), Ben's ear as the gate for every clip (ADR 0015 §5b).

## Context

docs/04 §7 makes native review the goal for every item (until the full scan's wave 3 it said "mandatory before merge"). It has never happened: 0 of the lexicon's items are native-approved, 29 units are released on Ben's ear and the validator, and the 2026-10-25 full scan (docs/audit/2026-10-25-full-scan) found that part of the earlier "native review" was AI output (SRC-02) and that one teacher's notes are the only human native source (SRC-03). The full scan's waves 3–4 (PR 212) did what needed no reviewer; the second native reviewer (D3), the native review page and every item check still assume one. None is available in the coming months.

The questions that need one are spread over open-items §2, the full-scan reports, 29 unit specs (§11), a teacher question sheet and about 760 `# TODO(native)` comments.

## Decision

1. **One backlog.** Everything that waits on a native speaker is indexed in [docs/native-review-backlog.md](../native-review-backlog.md): what, where, and why only a native can answer it. A session that leaves a native question adds it there (or as a `# TODO(native)` the backlog counts); open-items §2 points there.
2. **Content merges as `draft`.** docs/04 §7 step 3 is suspended: content is merged and recorded after the validator, the review checklist and Ben's listening (step 4). Nothing becomes `native_approved`.
3. **No taught form changes on a model's opinion alone.** Where the course's Arabic is doubted (a vowel, a spelling, a regional form, a word choice), the taught form stays. If the other form is attested (the teacher's notes, a reference in `docs/04` or the audit's source list), it may be added as accepted (`alsoAccept`, `acceptedVariants`) or `hearAlso`, never as a replacement; the question goes to the backlog.
4. **Fixes reuse taught Arabic.** Dialogue rewrites, recall sentences, warm-ups and drills are built from items and sentences the course already teaches, preferably lines that already have a clip. New Arabic is still allowed where the plan needs it (catch-up lessons of ADR 0023, missing core verb forms): it is written as before (`draft`, no MSA, `# TODO(native)` on any doubt) and its doubts are counted in the backlog.
5. **AI text is never "native review".** A model's opinion on Arabic, including the earlier review files of doubtful provenance, is labelled as such and decides nothing on its own.
6. **Coming back.** When a reviewer is available, the backlog's §8 says the order: the teacher sheet, then the forms the course teaches most, then everything else unit by unit. Answers become content changes (with ElevenLabs takes Ben picks where a clip changes), and this ADR is superseded.

## Consequences

- What is left of the full scan goes ahead without native time; the parts that only a native can do wait in the backlog (the review page, the second reviewer, every item check).
- The course keeps teaching forms nobody native has confirmed. The risk is bounded by rules 3–4: nothing settled is changed on a guess, and a learner's alternative is accepted where it is attested.
- Every new unit or catch-up lesson adds questions to the backlog, so it grows until a reviewer comes back.
