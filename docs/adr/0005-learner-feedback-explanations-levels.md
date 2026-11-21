# ADR 0005 · Explanations, gendered Hebrew, level map and release notes (first-user feedback)

- Status: **accepted** (Ben, 2026-10-01)
- Amended by: [ADR 0020](0020-contextual-glosses-and-hints.md), [ADR 0027](0027-cefr-levels-two-markers.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Context: Ben's first full play-through of Units 1–4. None of this adds a business feature (ADR 0001) or brings back anything ADR 0002 cut.

## Content schema additions (mirrored in `packages/content-schema` and `tools/validate-content`)
1. **`tip_card` exercise kind**: `{ titleHe, bodyHe, examples?: ArText[] }`. A short intuition card ("why is it said like this"), ungraded, always skippable with one tap. Not counted in the 12–16 exercise rule or the production ratio. Use at most 2 per lesson.
2. **`explainHe?: string` on every exercise**: a one- or two-sentence "why" shown in the feedback sheet after answering (e.g. why `أنا` opens the sentence, why a name takes `يا`).
3. **`Unit.canDoHe?: string[]`**: 3–5 concrete things the learner can say or do after the unit, shown before the unit starts.
4. **Learner-gendered Hebrew**: the app knows the learner's gender, so Hebrew copy never shows "תוכל/י" or "את/ה". Write `{masc|fem}` (e.g. `{תוכל|תוכלי}`); the app resolves it. The validator rejects slash-gender Hebrew.

## App additions
- The lesson progress bar also advances on ungraded cards (`intro_card`, `grammar_tip`, `tip_card`).
- The Learn screen shows the course's **sections** with all planned units (unbuilt ones as "coming soon") and a **level map**: where the learner is on a Pre-A1 → B2 scale for spoken Palestinian Arabic, with an estimate of time to B2 at their daily goal.
- Every release bumps `expo.version` and adds a learner-facing "What's new" entry (`apps/mobile/src/data/changelog.ts`), shown on the Profile screen and once after an update.
- One icon set (Lucide line icons via `react-native-svg`) replaces emoji icons.
