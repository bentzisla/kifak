# Documentation audit (read-only), 2026-10-24

Scope: CLAUDE.md, README.md, docs/00–07, docs/adr/0001–0023, docs/open-items.md, docs/plans/*, docs/screens/*, docs/curriculum/audit/*, delegation/ (templates, unit-pack FORMAT/TEMPLATE/example, .cursor/agents), tool and package READMEs, apps/mobile/AGENTS.md, .cursor/rules.

Baseline: every finding was checked against **origin/main 095d2684 (1.9.80)** with `git show origin/main:<path>`. The local checkout (main c78e4bbb, 1.9.66) is 67 commits behind. Findings already fixed on origin/main are dropped: ADR 0022/0023 missing from main, open-items I8 (screen specs for the report sheet, story player, What's new and InitError now exist), E3, E4's count, I31. Line numbers are origin/main unless marked "(local)". NEW/KNOWN tags use origin/main `docs/open-items.md` and `docs/plans/2026-10-audit.md`.

`node tools/doc-lint/index.mjs` (local): ok. doc-lint checks repo paths and links, not § anchors, external links or claims.

Severity: critical 0 · high 5 · medium 16 · low 7 · nit 4 (32 findings).

---

## High

### DOC-01 · The Continue and path docs say "no review step", but the code has five Continue actions
- **Severity:** high · **Confidence:** high · NEW (a regression of audit D2, which fixed these docs on 2026-10-15)
- **Location:** docs/02-architecture.md:73 (§3); docs/01-product-spec.md:61 (§4א); docs/screens/learn-path.md:77 (§5.1); CLAUDE.md:54 (ADR 0009 digest: "so Continue is: section-refresh gate, next lesson, checkpoint"); docs/adr/0003-typing-speech-guided-path.md:3 (status: "there is **no due-review step**").
- **Evidence:** on origin/main, `packages/core/src/progress/path.ts:22-29` has `ContinueAction` = `refresh | review | catchUp | lesson | checkpoint | finished`, and `continueAction` returns them in that order (lines 181-186). `review` comes from ADR 0019 §2 (review steps inside a unit), `catchUp` from ADR 0023 §4 ("Continue gains one gate"). docs/02 §3 says "`continueAction` has no review action". learn-path §5.1 lists four branches and "אין שלב חזרה". docs/01 §4א says the same.
- **Why it matters:** these are the docs an agent reads before touching the path. An agent that follows them can "fix" the code by removing the review or catch-up gate, or build Learn UI with no row for them. docs/02 is a 🔒 doc.
- **Best fix:** rewrite one canonical description (docs/02 §3) in this order: refresh gate, then review step (ADR 0019 §2: only while review pressure ≥ 15, between two lessons of a unit, at most two per unit), then catch-up (ADR 0023 §4), then next lesson, then checkpoint, then finished. The other four places link to it instead of restating it. Add 0019/0023 to ADR 0003's amended-by line. Add a learn-path row spec for the review-step row and the catch-up card. Effort S.

### DOC-02 · The CLAUDE.md digest of ADR 0019 describes an alternative that ADR 0019 rejected
- **Severity:** high · **Confidence:** high · NEW
- **Location:** CLAUDE.md:54 (ADR 0019 entry: "a short due review offered after each passed checkpoint").
- **Evidence:** docs/adr/0019-recall-and-review-capacity.md "Considered and rejected" (local :81): "**A review offered on the checkpoint's complete screen** (this ADR's first draft). Easy to skip for ever… The capped, self-removing review step of §2 replaced it." No such offer exists in the code (`features/complete/LessonCompleteScreen.tsx` offers a targeted review only after a *failed* checkpoint, ADR 0008 §5).
- **Why it matters:** CLAUDE.md is loaded into every agent's context and is trusted over the ADR body. An agent could "implement the missing feature" that Ben rejected.
- **Best fix:** remove the phrase. Better: replace the whole ADR digest cell with a generated or maintained `docs/adr/README.md` index (see DOC-17), one line per ADR taken from its own status line, so digests cannot drift from the ADRs. Effort S.

### DOC-03 · The content-authoring briefs are behind the validator and schema: agents briefed from them produce units that fail validation
- **Severity:** high · **Confidence:** high · NEW (audit D1 fixed the story form only)
- **Location:** delegation/templates/lesson-content.md:13-22; delegation/unit-pack/FORMAT.md:73 (§4 rules), :151 (`userTask: speak # speak | select | tile_build`), §9 checklist; delegation/unit-pack/TEMPLATE.yaml:63-118; delegation/unit-pack/example-u03.pack.yaml (0 `say_he_to_ar`); .cursor/agents/pack-formatter.md (and unit-designer.md, content-reviewer.md); delegation/templates/review-checklist.md. All unchanged on origin/main, and all still claim "Checked against the code on 2026-10-15".
- **Evidence:**
  - ADR 0019 §1 coverage is a validator **error** (`tools/validate-content/index.mjs:39, 895-897`: at least 1 `say_he_to_ar` in an `l2`, at least 2 from `l3`). None of lesson-content.md, FORMAT.md §4/§9, TEMPLATE.yaml or pack-formatter.md states the minimum. example-u03, the pack the formatter is told to copy, has none, so a copy of it fails.
  - lesson-content.md:15 lists the production kinds without `say_he_to_ar` (the validator counts it, index.mjs:34-36).
  - ADR 0021 dialogue `say` lines are missing from FORMAT.md:151, TEMPLATE.yaml and lesson-content.md. The validator warns when a dialogue `l3`+ speak line of earlier items has no `say` (index.mjs:905).
  - ADR 0022 (origin/main): the validator fails a word that `content/reference/level-vocab.yaml` plans for a unit once that unit exists. unit-spec.md was updated on origin/main; FORMAT.md, lesson-content.md and pack-formatter.md were not. They never say "replace `plan: uNN` with `items`".
  - ADR 0015 §1b (origin/main) adds `ArText.speaker`; the briefs don't mention it, so every prompt gets the default gender voice.
  - ADR 0023 catch-up lessons (new `l7`/`l8` after the story, listed last in `unit.lessons`, before the checkpoint): no authoring guidance anywhere in delegation/. The process lives only in the agent memory "catchup-audio-flow".
  - `characterVoices: true` (required from u27, ADR 0015 §1a) is not in FORMAT.md §3 or TEMPLATE.yaml.
  - `pnpm build-content` (pack-formatter step 5) fails on the owner's PC (CLAUDE.md "owner's PC" note).
- **Why it matters:** every new unit (u33 onward, catch-up lessons now) is written by agents briefed from these files. Each gap costs a validator round-trip at best, or a wrong voice or a missed level word at worst.
- **Best fix:** (1) Make FORMAT.md the single authoring reference. lesson-content.md, pack-formatter.md and review-checklist.md link to its sections instead of restating counts. (2) Add to FORMAT §4/§9: say_he_to_ar coverage and the "about a third recall earlier units" rule, dialogue `say` lines (`hintHe` in direct speech, at most half of the learner lines, at most 2 per dialogue), level-vocab `plan` → `items`, `speaker`, `characterVoices`, catch-up lesson shape. (3) Regenerate example-u03 from current content (`node tools/unit-pack/index.mjs export u03`). (4) Add a test that imports TEMPLATE.yaml/example-u03 into a temp content dir and expects 0 errors, so the briefs are enforced like code. Effort M.

### DOC-04 · The audio instructions tell agents to fill clips with Azure; Ben decided "no Azure" (2026-10-23), but that decision is recorded only in agent memory
- **Severity:** high · **Confidence:** high · NEW
- **Location:** delegation/templates/lesson-content.md:22 ("Clips are generated afterwards… `pnpm tts:manifest && pnpm tts:generate`"); delegation/README.md:39 (same for the Cursor pipeline); docs/06-roadmap.md "Content production pipeline" step 4; tools/tts-azure/README.md ("Elsewhere Azure stays the fallback and the first clip of every new line"); CLAUDE.md:44 ("`tools/tts-azure`: Azure TTS clips (the default audio)"); docs/02-architecture.md:20 ("Azure neural TTS for everything"); open-items A3/A5 (origin :49-50) treat lines "deliberately left on Azure" as an acceptable state.
- **Evidence:** the user memory `no-azure-audio.md` (Ben 2026-10-23): "There's no Azure anymore… every new or changed line gets an ElevenLabs take… never ship a line on an Azure clip". The memory itself notes that the repo docs lag. Origin/main ADR 0015 §1b records "nothing new ships on Azure" only for keys created by `speaker`. §5a covers only u25+.
- **Why it matters:** an agent without this machine's memory (Cursor agents, a new session, another contributor) follows the repo and ships Azure clips that Ben rejects. The ADR, the tool README and the open-items rows disagree with the owner's standing decision.
- **Best fix:** amend ADR 0015 (§5b, 2026-10-23): ElevenLabs for every new or changed key in any unit; Azure only as the legacy clip of untouched pre-u25 lines until revoiced. Then update tts-azure README, lesson-content.md, delegation/README, docs/02 Audio row, docs/06 step 4 and CLAUDE.md, and reword A3/A5 as "revoice backlog" rather than accepted state. Optionally make `tts:generate` refuse to create new Azure keys without `--allow-azure`. Effort S (docs), M (with the tool guard).

### DOC-05 · No privacy policy, although ADR 0007 §7 requires one for the accounts that are already live
- **Severity:** high · **Confidence:** high · NEW (only "privacy policy first" for ADR 0018 step 2 in I21, and docs/06 phase 3 "not started")
- **Location:** docs/adr/0007-accounts-backend-sync-friends.md:83-90 (§7: "a privacy policy in Hebrew and English"); docs/02-architecture.md:125 (claims GDPR + Amendment 13 compliance); no file under `docs/` or the web assets (`git ls-tree -r origin/main | grep -i privacy` is empty); apps/mobile/AUTH-SETUP.md step 1 (OAuth consent screen, which asks for a privacy-policy URL to publish).
- **Evidence:** Google sign-in, sync of learning events, friends, nudges, problem reports (ADR 0011, with free-text notes and app context) and client error reports are deployed on the Worker and web app. The ADR's own precondition for storing personal data is not met, and no open-items row tracks it.
- **Why it matters:** this is a legal and compliance gap (GDPR, Israeli PPL Amendment 13) as soon as anyone besides Ben signs in. The Google consent screen can't be published to "everyone" without the URL. It also blocks ADR 0018 step 2.
- **Best fix:** add an open-items row now (owner Ben, close = policy published). Draft `docs/privacy-policy.md` (He + En) from the facts in ADR 0007 §7, ADR 0011, docs/02 §6 and backend README "Limits" (data kept, retention sweeps, deletion route). Serve it from the Worker as a static page and link it from Account and the store listing. Effort M (drafting S, legal review outside the repo).

---

## Medium

### DOC-06 · No release runbook: the release process lives in private agent memory
- **Severity:** medium · **Confidence:** high · NEW
- **Location:** missing doc. Parts are in CLAUDE.md:22-27 (phone build), backend/api/README.md "Deploy", and the user memories `release-per-feature`, `web-deploy-per-release`, `whats-new-before-release`, `no-azure-audio`, `catchup-audio-flow`, `merge-without-asking`.
- **Evidence:** a release needs, in order: bump `expo.version` (versionCode derivation), a `src/data/changelog.ts` entry (D9 policy), the ElevenLabs gate green (`eleven-only.test.mjs`, ADR 0015 §5a), the four-part check run by hand (pnpm check fails on the owner's PC), the Worker deployed **before** the app when the schema version rises (I21 note), `npx expo export --clear` after `expo.extra` changes, `phone-build.ps1`, then web export and `pnpm --filter @app/api run deploy` (which itself uses `pnpm build-content`, broken on the owner's PC). No single doc lists this.
- **Why it matters:** this is a bus-factor and ordering risk. A wrong order (app before Worker on a schema bump, or Azure clips) has already been flagged in open-items, and other agents and humans can't see the memory files.
- **Best fix:** add `docs/release.md`, a numbered checklist with the commands for both the normal PC and the owner's PC, linked from CLAUDE.md and README. Move the policy parts of the memories into it (the memories can then just point at it). Effort S.

### DOC-07 · README.md is three weeks stale and points newcomers at a finished plan
- **Severity:** medium · **Confidence:** high · KNOWN(audit D13, regressed)
- **Location:** README.md:11-13 (unchanged on origin/main).
- **Evidence:** "plays **Units 1–24**… Units u25+… show as 'coming soon'", "1.9.7 on 2026-10-15", "bundled Azure TTS audio", "the current fix plan: docs/plans/2026-10-audit.md". Actual: Units 1–29, 1.9.80, ElevenLabs-only from u25, catch-up lessons. Getting started gives `pnpm check` with no owner's-PC caveat, and doesn't link AUTH-SETUP.md, backend/api/README.md or open-items.md.
- **Why it matters:** this is the first file a human contributor or a GitHub visitor reads.
- **Best fix:** remove the volatile numbers (units, version) and say "see `apps/mobile/app.json` and docs/06". Keep a short what/why, setup, the doc map (00–07, adr/README, open-items, release.md) and env setup links. Effort S.

### DOC-08 · docs/06-roadmap.md is frozen at 1.9.7
- **Severity:** medium · **Confidence:** high · NEW
- **Location:** docs/06-roadmap.md:3, :10 (phase 2), :12 ("Later"), pipeline step 4 (unchanged on origin/main).
- **Evidence:** "checked… 2026-10-15 (app version 1.9.7)", "24 units, 136 lessons… 703 lexicon items". "Later" lists "Sections 4–9 content (U25–U82)" (u25–u29 shipped), "character illustrations" (nine characters with five states since 1.9.51/1.9.57, open-items D8) and "native-speaker recordings is still the plan" (ADR 0015 made ElevenLabs the course voice). ADRs 0015–0023 are not in phase 2b.
- **Why it matters:** the roadmap is where a reader learns what exists. It now contradicts ADRs, open-items and the app.
- **Best fix:** add phase 2c "shipped after 1.9.7" with ADRs 0015–0023 (one line each), update the Later row, and drop the volatile counts or generate them with `tools/build-packs size`. Effort S.

### DOC-09 · docs/01-product-spec.md: several statements no longer true
- **Severity:** medium · **Confidence:** high · NEW
- **Location (origin/main):** docs/01-product-spec.md:4 (ADR list stops at 0014), :34 ("עד 3 תרגילי חימום"), :33 ("אין צלילי אפקט"), :41 ("סוגי התרגילים: 18"), :61 ("כרגע u01 עד u24… u25 ואילך 'בקרוב'"; see DOC-01), :71-84 cast table (no `majd`, `rana` from content/characters.yaml), :85 ("אין עדיין איורים או אנימציות שלהן").
- **Evidence:** `enabledExerciseKinds` has 19 kinds (`say_he_to_ar` missing from the count). The warm-up is 3–8 (`warmupSizeFor`, ADR 0019 §2). Mic cue sounds were added 2026-10-24 (docs/03 diff). Characters are rendered in `dialogue/parts.tsx`, `LessonCompleteScreen.tsx` and `OnboardingScreen.tsx`. Nothing about ADR 0017 say_he_to_ar, ADR 0020 hints, ADR 0021 say lines, ADR 0018 "עזר לי", ADR 0022/0023 levels and catch-up.
- **Why it matters:** docs/01 is the "what we build" authority for product agents. Its "later/not built" markers now point agents at features that exist.
- **Best fix:** a pass per section against ADRs 0015–0023. Replace counts with references ("the kinds in `enabledExerciseKinds`"). Effort S–M.

### DOC-10 · docs/02-architecture.md: more stale claims beyond Continue
- **Severity:** medium · **Confidence:** high · NEW
- **Location:** docs/02-architecture.md:3 (header "updated for ADR 0004 and ADRs 0007–0014… checked 2026-10-15"), :20 (Audio row: "Azure neural TTS for everything"), :23 (quota alert "a daily GitHub Actions job"), :64-66 ("up to 3 warm-up reviews (WARMUP_MAX_EXERCISES)"), :122 ("all 24 units bundled"), :143 ("S3 and S4 block v1"). Unchanged on origin/main.
- **Evidence:** ADR 0015 §5a/§1a/§1b (u25+ ElevenLabs only, character voices, `speaker`). `warmupSizeFor` is 3–8. 29 units plus catch-up are bundled. docs/06 says S3/S4 ended in a font choice. E1: Actions never run, so the free-tier quota alert docs/02 relies on never fires (not noted in E1).
- **Why it matters:** docs/02 is 🔒 and is read before architecture changes. The silent quota alert is an ops blind spot.
- **Best fix:** update the rows, add ADR 0015–0023 to the header, mark §9 spikes closed, and add to E1 "quota.yml alerting also does not run; check D1 usage by hand monthly". Effort S.

### DOC-11 · docs/00 principle 7 contradicts ADR 0015, and the docs disagree about which wins
- **Severity:** medium · **Confidence:** high · NEW
- **Location:** docs/00-vision.md:3-4 ("this document is the authoritative source; any other document that contradicts it is wrong"), :36 (principle 7: every recording is a native speaker; synthetic TTS only as a **marked** fallback; the parenthetical lists ElevenLabs units "u15.l5, u17–u19, u21, u22"); CLAUDE.md:52 ("00-vision… Wins any conflict") vs CLAUDE.md:54 ("ADRs: scope decisions that override older text anywhere").
- **Evidence:** ADR 0015 makes synthetic ElevenLabs the course voice, and u25+ has no other source. The "Amends" line of ADR 0015 lists only docs/02 and the tts-azure README, not docs/00 §3. Synthetic audio is not marked in the app (lesson-player.md: the "קול סינתטי" label is "not implemented"). The parenthetical unit list is stale.
- **Why it matters:** a "non-negotiable" principle is violated by an accepted ADR without amendment, and the precedence rule is ambiguous. An agent can argue either way.
- **Best fix:** state the precedence once (an accepted ADR amends the doc it names; 00 wins only over docs and ADRs that don't amend it). Amend principle 7 via ADR 0015 (synthetic voice accepted until native recordings; decide whether a "synthetic voice" label is needed) and delete the stale unit list. Effort S.

### DOC-12 · ADR hygiene: one-way amendments, stale status text, no index
- **Severity:** medium · **Confidence:** high · KNOWN in part (audit D22 "missing amendment pointers", fixed then, new gaps since)
- **Location / evidence:**
  - Amended ADRs whose header doesn't say so: 0005 (by 0020), 0009 (by 0012 §4), 0014 (by 0020 §4, 0021), 0017 (by 0019 §1, 0020 §5, 0021), 0018 (by 0019 §5, 0020), 0016 (by 0020 §5, the +5 bonus), 0001 §7 (by 0011, 0018), 0003 §3 (by 0019 §2, 0023 §4).
  - "Amends, once accepted" left in accepted ADRs: 0017:4, 0021:4, 0023:4 (origin).
  - ADR 0017 status (:3): "the unit conversion and §9's pilot are next". Superseded by 0019 §1 (all units converted 2026-10-18).
  - Kind counts: 0014 calls `story` "a 16th exercise kind", 0017 calls `say_he_to_ar` "a 19th".
  - ADR 0021 §3 amendment is applied as inline ~~strikethrough~~ plus a bold paragraph inside the decision text. That works, but the status line doesn't mention the 2026-10-23 amendment.
  - No `docs/adr/README.md` index. The only index is CLAUDE.md:54, a ~7.5k-character table cell.
- **Why it matters:** readers land on an ADR from a link and miss that half of it was changed later (DOC-02 is an example of a digest drifting).
- **Best fix:** add `docs/adr/README.md` (number, title, status, date, amends, amended-by, superseded sections) and a doc-lint rule that every "Amends: [ADR X]" has a matching "Amended by" in X. Fix the three "once accepted" phrases and the 0017 status. Effort S (index), S (lint rule).

### DOC-13 · The 2026-10-15 audit plan is still called "the current fix plan", and its open list is stale
- **Severity:** medium · **Confidence:** high · KNOWN(audit D23 pattern) / NEW for the specifics
- **Location:** CLAUDE.md:59 ("The current fix plan… Agents take their brief from it"); README.md:13; delegation/templates/code-task.md:5; delegation/README.md:58; docs/plans/2026-10-audit.md:3, §4 (:221-228).
- **Evidence:** §4 "Still open": C3 (D1), C5 (D2), B7 (D6), D9 (D7) were closed in 1.9.65 (`srs/fsrs.ts:27-32` `enable_short_term: false`; `engine/constituents.ts:20-22` blame per D2). B11 is half done: the `azp` check exists (`auth/google.ts:66-68`), but there is no nonce, and that leftover is in no open-items row. The plan's own §3 says open work moved to open-items.md on 2026-10-17.
- **Why it matters:** agents are told to take briefs from a finished plan instead of the live index (open-items.md).
- **Best fix:** mark the plan "historical, done" like next-level.md. Point CLAUDE.md, README, code-task.md and delegation/README at docs/open-items.md. Add an open-items row "B11: Google ID token nonce". Effort S.

### DOC-14 · open-items.md: done rows, conflicting rows, broken tables, a bloated row, ID collisions
- **Severity:** medium · **Confidence:** high · NEW
- **Location (origin/main docs/open-items.md):**
  - :72 **I4** "App icon and splash are still the Expo template": done in 1.9.48 (plan ui-redesign R11; app.json icon, adaptive layers and splash are custom). Delete.
  - :73 **I22** lists "illustrated characters in dialogues/stories/feedback" as a candidate: built (R9; characters in dialogue, Lesson Complete, onboarding). Narrow it to stories and feedback, or drop that part.
  - :49-50 **A3/A5** frame Azure lines as acceptable (DOC-04).
  - **Broken tables:** the blank lines at :12 (after D8) and :74 (after I22) end the tables. D9–D11 and I21–I35 then render as orphan pipe text in GitHub (a table needs a header row).
  - :81 **I35** is about 3.5 KB of Arabic word lists that duplicate `content/reference/level-vocab.yaml` (`catchUp` entries). The rule "details stay in the linked source; this file is the index" is broken.
  - §4 reports "u17.l5 dialogue … watch" and "u02.l2 speak … watch" have no owner or close condition, and have stayed for days.
  - **ID namespace collision:** open-items D8 (character art) vs audit decision D8 (ADR 0015) vs audit doc finding D8 (CLAUDE.md counts). The K and N series continue the audit's IDs, so "D8" in a commit message is ambiguous.
  - "Newest last in its section" isn't followed (K35/K36 after N6; I4/I22 before I21).
- **Why it matters:** this is the single work index. Done or contradictory rows waste agent time, and broken tables hide half of the sections when rendered.
- **Best fix:** delete I4, narrow I22, rewrite A3/A5, remove the blank lines, shrink I35 to "N words across u01–u29, list: level-vocab.yaml `catchUp`; next unit: uNN". Give each "watch" row a close date ("drop if not seen by 1.9.90"). Prefix IDs with a namespace (`OI-D8`) or never reuse an audit ID. A tiny doc-lint check for "table row after blank line" would prevent recurrence. Effort S.

### DOC-15 · lesson-player.md says a missing clip falls back to the device voice; there is no such fallback
- **Severity:** medium · **Confidence:** high · NEW (audit D4 fixed the same claim in CLAUDE.md/docs/02 but missed this one)
- **Location:** docs/screens/lesson-player.md:250 (origin), §4.3 "שגיאת שמע": "חסר קליפ… ← הקול של המכשיר (`expo-speech`)".
- **Evidence:** CLAUDE.md "There is no device-voice fallback: a missing clip is silent". `expo-speech` is no longer a dependency of apps/mobile (removed per audit M12), and no source imports it.
- **Why it matters:** an agent following the screen spec may re-add an MSA-reading device voice, which the course explicitly forbids.
- **Best fix:** replace with "a missing clip is silent (no device voice: it reads Arabic script as MSA); a u25+ clip is gated by eleven-only.test.mjs". Effort S.

### DOC-16 · The "checked against the code" banners are untrustworthy; specs miss newer behaviour
- **Severity:** medium · **Confidence:** medium-high · NEW
- **Location:** all twelve older docs/screens/*.md still say "נבדק מול הקוד ב-2026-10-15", even where they were edited afterwards (lesson-player has ADR 0020/0021 text). Same for docs/01, 02, 05, 06 headers and the delegation templates. docs/03-design-system.md:3-4 has two banners that contradict each other ("update 2026-10-19: tokens replaced" vs "status 2026-10-15: token values match tokens.ts").
- **Evidence:** learn-path lacks the review-step row and the catch-up card (DOC-01). lesson-player has no ADR 0018 "עזר לי / לא הבנתי" card buttons (`components/CardFeedback.tsx`) and no `remedyFor` card. profile.md (origin) only partly covers ADR 0022 level counts.
- **Why it matters:** a "checked on" date is read as a guarantee. Stale ones make readers trust stale text.
- **Best fix:** either remove the banners or make them honest: "last full check <date> at <version>; later edits: §x". Run one spec pass for ADR 0018–0023 UI (learn-path, lesson-player, lesson-complete, profile). Effort M.

### DOC-17 · CLAUDE.md is too long and dense for its job
- **Severity:** medium · **Confidence:** high · NEW
- **Location:** CLAUDE.md (origin: 23,961 bytes, about 3.3k words. Line 54, the ADR cell, is about 7,500 characters; line 43, the apps/mobile layout, about 2,700).
- **Evidence:** the "What this is" paragraph repeats ADR history (0007–0012) that the ADR table repeats again. Single bullets hold whole subsystems (audio, ElevenLabs keys, character voices). Volatile facts (unit counts, branch names, schema history) sit next to stable rules. DOC-02 shows the digest drifting from the ADRs. Every agent pays about 6–7k tokens per session for it.
- **Why it matters:** density hides the hard rules, and long digests drift. Agents skim and miss the rules that matter (no-Azure, hard Arabic rules, owner's-PC commands).
- **Best fix:** restructure to at most about 150 short lines: (1) what this is, in 3 lines; (2) hard rules (Arabic, content, audio, never set native_approved); (3) commands, including the owner's-PC variants; (4) where things are: one line per package, linking docs/02 §2 for detail; (5) doc map with authority order; (6) workflow (open-items rule, release.md, delegation). Move the ADR digest to docs/adr/README.md (DOC-12) and the subsystem detail (audio, ElevenLabs, character voices) to docs/02 and tool READMEs. Effort M.

### DOC-18 · Three phone-install instructions disagree
- **Severity:** medium · **Confidence:** high · NEW
- **Location:** CLAUDE.md:25-27 (`tools/phone-build/phone-build.ps1`: builds **origin/main** in `C:\dev\ArabicLearning-build`, prebuild only on fingerprint change); apps/mobile/AGENTS.md:33-40 (`gradlew installRelease` inside the working tree's `android/`); .cursor/rules/phone-install.mdc (`alwaysApply: true`, gradlew in `apps/mobile/android` with hard-coded JDK and GRADLE_USER_HOME paths).
- **Why it matters:** agents in Cursor (alwaysApply) or reading AGENTS.md build the **working tree** rather than origin/main, so unmerged changes can end up on Ben's phone, and they skip the fingerprint logic (slow or stale native builds).
- **Best fix:** make AGENTS.md and the Cursor rule a one-line pointer to `tools/phone-build/phone-build.ps1`, plus a `tools/phone-build/README.md` holding the JDK/ABI/Defender details now spread across memory and the rule. Effort S.

### DOC-19 · The transliteration constitution's dagesh rule contradicts its own example and the corpus
- **Severity:** medium · **Confidence:** medium-high · NEW (related to K17/K19)
- **Location:** docs/04-curriculum.md §4 (local :134): "**דגש** רק בבּ/כּ/פּ להבחנה ולהכפלה (שדה = דגש)". The same section's example is שְוַיּ (dagesh in י). delegation/unit-pack/FORMAT.md §7: "Double letters get dagesh only on בּ כּ פּ", while FORMAT/TEMPLATE examples write בִּדִּי (geminate ד with dagesh).
- **Evidence:** the content has geminate dagesh on many non-BKP letters (for example `grep` finds hundreds of דּ/תּ/נּ/לּ/יּ/מּ in content/units and lexicon).
- **Why it matters:** this is the binding rule for every Arabic string. Models told "only בכפ" either strip geminate dagesh (diverging from the corpus and the translit tool) or ignore the rule. It also feeds heTranslit-mismatch warnings.
- **Best fix:** native/owner decision written into §4: dagesh marks shadda on every letter, plus בכפ plosive marking. Copy the exact sentence into FORMAT §7, and align `tools/translit` if needed. Effort S (decision), S (docs).

### DOC-20 · delegation/README.md is out of date on scale, review and audio
- **Severity:** medium · **Confidence:** high · NEW
- **Location:** delegation/README.md:3 ("Checked… 2026-10-15"), :15 ("a native Levantine speaker approves all Arabic **before merge**"), :39 (audio via `pnpm tts:manifest && pnpm tts:generate (tools/tts-azure)`), :53 ("24 exist, u01–u24"; there are 29).
- **Evidence:** in practice everything merges as `draft` (CLAUDE.md rule 5, open-items §2), audio is ElevenLabs (DOC-04), and there are 29 specs.
- **Why it matters:** the protocol states a gate that doesn't exist and an audio step Ben rejected. Agents either block on a native approval that never comes, or generate Azure.
- **Best fix:** describe the real gate (validator and review checklist, then merge as draft, then native review asynchronously via docs/curriculum/audit forms), the ElevenLabs step and the catch-up flow, and drop the count. Effort S.

### DOC-21 · Missing contributor docs: native reviewers, new developers, several tools
- **Severity:** medium · **Confidence:** high · NEW
- **Evidence:**
  - **Native reviewer guide:** docs/curriculum/audit/native-review-template.md is a form for speakers. No doc says how an answer becomes a content change, who may set `native_approved`, or what `reviewedBy` holds (only docs/05 and the validator README mention the field).
  - **New developer onboarding:** no list of env vars and secrets (ELEVENLABS_API_KEY, Azure TTS keys, Google client ids in `expo.extra`, wrangler/D1, `CF_DEPLOY`). They are spread over tts READMEs, AUTH-SETUP.md and backend README. The Windows quirks (pnpm switch, CRLF re-checkout, Defender) are only in CLAUDE.md and memory.
  - **Tool READMEs missing:** build-packs (APP_BUNDLE, `size`), importance (`--write` vs `--force`), translit, unit-pack (round-trip limits), phone-build. `tools/tts-triage/` (Python, untracked locally) has no README and isn't in CLAUDE.md. If it is meant to land, it needs both.
- **Why it matters:** these block anyone but Ben plus this machine's agent memory from contributing safely, and the native review is the course's main quality gate.
- **Best fix:** `docs/contributing.md` (setup, env, owner's-PC quirks, gates), `docs/curriculum/native-review.md` (the process and the approval rule), and short READMEs for the five tools. Effort M.

---

## Low

### DOC-22 · tools/validate-content/README.md misses dialogue `say` and the Node version
- **Severity:** low · **Confidence:** high · NEW
- **Location:** tools/validate-content/README.md:48 (origin): "`userTask` in speak/select/tile_build" (no `say`, ADR 0021); :3 "Requires Node >= 20" (root `engines.node` is `>=22.6`).
- **Best fix:** add `say` and its rules (hintHe in direct speech, not in checkpoints or stories, the coverage warning). Say Node ≥ 22.6. Effort S.

### DOC-23 · The CLAUDE.md list of validator warnings is incomplete
- **Severity:** low · **Confidence:** high · NEW
- **Location:** CLAUDE.md:31.
- **Evidence:** warnings in `index.mjs` that the list lacks: `native_approved` without `reviewedBy` (:301), `hintHe`/`promptHe` without `{m|f}` for a byGender target (:412, :717), the dialogue `say` coverage warning (:905), `introducedIn` naming no lesson (:1021).
- **Best fix:** replace the enumeration with "warnings are the `report.warn` calls in the validator; run with `--json` for the list" (the validator is already declared the authority). Effort S.

### DOC-24 · Small CLAUDE.md errors
- **Severity:** low · **Confidence:** high · NEW
- **Location / evidence:** CLAUDE.md:44 "`C:devCharacters`" (backslashes lost; should be `C:\dev\Characters`). CLAUDE.md:43 features list omits `characters` (and `audio` is described separately). CLAUDE.md:57 describes docs/02 as "SQLite+Drizzle local-only" (sync exists, ADR 0007). CLAUDE.md:44 "`tools/tts-azure`… (the default audio)" (DOC-04).
- **Best fix:** fix in the DOC-17 restructure. Effort S.

### DOC-25 · docs/04 and docs/07 say L6 story lessons are in U09–U24
- **Severity:** low · **Confidence:** high · NEW
- **Location:** docs/04-curriculum.md:33 ("ביחידות U09–U24 נוסף שיעור L6"); docs/07-syllabus.md:31 ("6 ב-U09–U24") while docs/07:6 itself says U09–U29 have L6. Neither mentions catch-up lessons (L7+, ADR 0023) or say_he_to_ar recall in the typical lesson table.
- **Best fix:** "from U09 on", plus a line on catch-up lessons and recall exercises. Effort S.

### DOC-26 · Plan status lines lag the work
- **Severity:** low · **Confidence:** high · KNOWN(audit D14/D23 pattern)
- **Location:** docs/plans/2026-10-ui-redesign.md:3 ("Building starts with R0/R1", while §7 records R0–R11 done and only the I29 tile flight left); docs/plans/2026-10-elevenlabs-tts.md:3 (status "on 2026-10-15": "The rest of the course is Azure", "Where to pick up: §12", while §15–§16 are newer and A4 points at §15).
- **Best fix:** update the top status lines (ui-redesign: "done except I29"; elevenlabs: "Section 4 ElevenLabs only, see §15; per-unit log below"). Effort S.

### DOC-27 · Curriculum audit and review files have no status
- **Severity:** low · **Confidence:** high · NEW
- **Location:** docs/curriculum/audit/native-review-u12-u20.md:3 ("היחידות האלה עדיין טיוטה. הן לא באפליקציה"; they have been in the app for weeks); u01–u04.md audits of 2026-10-01 and translit-warnings-2026-10.md carry no "historical/resolved" marker.
- **Best fix:** a one-line status banner on each (sent/answered/applied, link to the PR). Effort S.

### DOC-28 · Repo docs link to private claude.ai Artifacts
- **Severity:** low · **Confidence:** medium · NEW
- **Location:** docs/open-items.md D9 source ("vibe-coded audit" artifact link); docs/screens/learn-path.md:3 (same link).
- **Why it matters:** Artifacts are private by default, so the cited evidence is unreachable for other contributors. doc-lint doesn't check external links.
- **Best fix:** copy the cited findings into a repo file (for example docs/plans/2026-10-22-vibe-audit.md) and link that. Effort S.

---

## Nit

### DOC-29 · The docs/00 doc map omits open-items.md
- docs/00-vision.md §6 table has no row for `open-items.md` (the declared single index). NEW. Effort S.

### DOC-30 · ADR 0002 "Crash reporting only (Sentry)" is not marked superseded
- docs/adr/0002-v1-reliability-first.md:34. The app uses its own `/v1/client-errors` (docs/02:23). Add "(amended: no Sentry; own reports, ADR 0007 §7)". NEW. Effort S.

### DOC-31 · The course.yaml comment on enabledExerciseKinds cites only ADR 0002/0003
- content/course.yaml:7 (doc comment in a content file). `story` (ADR 0014) and `say_he_to_ar` (ADR 0017) came later. NEW. Effort S.

### DOC-32 · Stale generated packs next to the templates
- delegation/unit-pack/out/ (git-ignored, local) holds u09–u24 packs in the pre-ADR-0014 story form. An agent told to "copy the structure" may pick them up. Delete locally, or note in FORMAT.md that out/ is scratch. NEW. Effort S.

---

## Improvement ideas (documentation structure)

1. **Authority order in one place.** Add a short "how docs relate" section to CLAUDE.md and docs/00: an accepted ADR amends the docs it names. docs/00 principles win over everything else unless an ADR amends them. open-items.md is the only work index. Plans are history once done.
2. **An ADR index (`docs/adr/README.md`)** as the only digest, with amends/amended-by columns, plus a doc-lint check for back-links (DOC-12). CLAUDE.md then holds one line: "read docs/adr/README.md before changing behaviour".
3. **Slim CLAUDE.md** to rules, commands and pointers (DOC-17). Subsystem narratives (audio pipeline, ElevenLabs, character voices, sync stores) move to docs/02 and the tool READMEs.
4. **Turn the briefs into tested artifacts.** A vitest/node test imports `delegation/unit-pack/TEMPLATE.yaml` (filled with dummies) and `example-u03.pack.yaml` into a temp content tree and requires 0 validator errors. Another test checks that `PRODUCTION_KINDS`/`enabledExerciseKinds` listed in FORMAT.md match the validator. That ends brief drift (DOC-03).
5. **No volatile numbers in prose.** Unit counts, versions, warning counts and lexicon sizes go stale within days (README, docs/01, 02, 06, open-items E4). Reference the source of truth (`app.json`, `course.yaml`, `tools/build-packs size`, `validate-content --json`) or generate a `docs/STATUS.md` from those tools at release time.
6. **Honest "checked" banners**, or none (DOC-16). Prefer "last full check <date>/<version>"; any edit after that adds a "since then: §x" note.
7. **Move policy out of agent memory into the repo**: release.md, the no-Azure ADR amendment, the catch-up audio flow, Gemini second-ear usage (plan §16). Memory files can then shrink to pointers, and Cursor and other contributors see the same rules.
8. **open-items.md hygiene**: keep tables contiguous, keep each row under about 400 characters, namespace the IDs, give every row an owner or close condition, and lint it (blank line inside a table, row length).
9. **Contributor docs** (DOC-21): contributing.md, the native-review process, tool READMEs, and a privacy policy (DOC-05) that docs/02 §6 can cite.
10. **Screen spec coverage for ADR 0018–0023 UI** in one pass (review-step row, catch-up card, card feedback buttons, remedy cards, level vocabulary on Profile).
