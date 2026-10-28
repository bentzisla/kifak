# Sources: what decides the course's Arabic

Which reference settles which kind of question, and how much each is worth. Written 2026-10-28 from the full scan's [curriculum-sources report](../audit/2026-10-25-full-scan/reports/curriculum-sources.md) (SRC-09). Settled forms are logged one by one in [decisions.md](decisions.md); open questions are in [native-review-backlog.md](../native-review-backlog.md).

**No native reviewer is available for now** ([ADR 0024](../adr/0024-work-without-a-native-reviewer.md)), so the top authority below is mostly empty. Nothing a lower source says replaces a form the course already teaches; it can only add an accepted alternative or a question for the backlog.

## Authority, in order

| # | Source | Settles | Limits |
|---|---|---|---|
| 1 | **Ben** (owner) | Course-wide conventions: ق as א (glottal stop), ث as t, ذ as d, ج as ž (ג'), ض written צ', the reference dialect, which form is taught when two are attested | Not a native speaker; his ear is the gate for every clip (ADR 0015 §5b), not for what natives say |
| 2 | **Ben's teacher** ([lesson notes](audit/native-teacher-2026-10-23.md), [question sheet](audit/teacher-questions-2026-10-24.md)) | Whether a form is natural; the ة rule (-a after خ ح ع ض ظ ق أ ص ط and usually ر, else -e); everyday word choice | The only identified human native source. One speaker from the Galilee: a form she uses may be regional (SRC-03), so a change she suggests to a global form is logged as hers and the other form stays accepted |
| 3 | **A second native speaker** from another region | Which of the teacher's forms are local | None yet (backlog P3) |
| 4 | **Published references**: Elihay, *The Olive Tree Dictionary* (Palestinian, transliterated, Jerusalem-based); the Curras corpus (Birzeit; research licence, internal checks only); MADAR (Jerusalem sentences); academic grammars of Palestinian Arabic | That a form exists and is Palestinian; region notes | Not in the repo; none has been used systematically yet. Useful for *attesting* an alternative (ADR 0024 §3), not for changing a taught form |
| 5 | **Madrasa** (Israeli spoken-Arabic course for Hebrew speakers; Ben's PDFs in `C:\dev\madrasa`: 8 topic sheets and 3 vocabulary books, two of them scanned without a text layer) | Fallback for a word nobody above has given: colours, animals, food, vehicles, professions, the clock, question words | Writes ק for ق and has its own transliteration: take the word, never its spelling rules; never overrides 1–3; copyrighted, so nothing is copied into the repo |
| 6 | **The earlier review rounds** ([u01–u11](audit/native-review.md), [u12–u20](audit/native-review-u12-u20.md), answers in `audit/native-review-responses/`) | Nothing on their own | Provenance unverified: part of the answers is model output (SRC-02). A decision resting only on them is `proposed` in decisions.md |
| 7 | **Models** (the content agents, the audit, a second-ear triage of audio) | Triage only: they find doubts, propose alternatives, check consistency against 1–5 | Never settle a form, never set a review status, never called "native review" |

## Tools that check against these

- `content/lint/msa-blocklist.yaml` and `tools/validate-content`: MSA and listed Egyptian/Gulf forms (docs/04 §3). Blind to regional forms.
- `tools/translit`: the transliteration rules of docs/04 §4. A consistency check, not a source.
- `content/reference/level-vocab.yaml` (ADR 0022): which words each level needs. Model-written, waiting for a native check (backlog P8).
