# ADR 0011 · Problem reports: a signed-in learner can report an exercise or a screen

- Status: **accepted** (Ben, 2026-10-10: "every time someone answers, next to the confirmation they can report a problem … it is sent to the BE with details of the sending app, date and time and a little context … the development team and you can pull it and check it actively every so often"; and "a gesture on any screen (four fingers pinching to the middle) to report a problem on that page")
- Amends: [ADR 0001](0001-no-business-features.md) §7 and [ADR 0007](0007-accounts-backend-sync-friends.md) §7 (what the app may send to the Worker besides progress). Everything else still holds: no analytics, no third-party crash or feedback service, guests never touch the network.

## Context

Content mistakes (an answer marked wrong that was right, two options that both fit, no option that fits, an unclear prompt) and screen bugs reach the team only when Ben notices them himself and sends a screenshot. `POST /v1/client-errors` covers crashes only, is anonymous, keeps no row and has no field for what the learner saw or typed. A learner who hits a bad exercise has no way to say so at the moment it happens, which is the only moment they remember the details.

## Decision

1. **Who.** Only a **signed-in** learner can report (Ben, 2026-10-10). A guest sees no report entry point anywhere and never sends anything (ADR 0007: guests never touch the network).
2. **Exercise report.** After every graded answer, the feedback sheet shows a quiet "דיווח על בעיה" entry point. (2026-10-10: the text link under the Continue button became a small flag icon in the top corner of the sheet, opposite the verdict title, after the owner's report of accidental taps.) It opens a sheet with one reason to pick and an optional note:
   - `marked_wrong` "התשובה שלי נכונה אבל סומנה כשגויה" (offered only after a wrong or "almost" verdict);
   - `several_correct` "יש כמה תשובות נכונות";
   - `none_correct` "אין אף תשובה נכונה";
   - `unclear` "השאלה לא ברורה";
   - `audio` "בעיה בשמע";
   - `other` "משהו אחר".
   Sending never blocks the lesson: the sheet closes at once and the lesson continues from where it was.
3. **Screen report.** On every screen, a **four-finger pinch towards the middle** opens the same sheet for the screen the learner is on (reasons: `display` "משהו נראה לא נכון", `stuck` "משהו לא עובד", `text` "טעות בטקסט", `other`). Because the system can take that gesture on some devices and the web has no multi-touch, there are two more ways in: a row "דיווח על בעיה" in Profile → Settings, which reports on the screen the learner was on before opening settings, and the keyboard shortcut **Alt+Shift+B** on the web. Inside a lesson the screen report also carries the lesson and exercise, like an exercise report. On a screen that scrolls (Settings, lesson complete), Android's ScrollView takes the touch stream after a few dp of movement and React Native sends a touch cancel before the spread can fall, so (2026-10-10) a cancel that arrives while exactly four fingers are down, at most 1.5 s after the fourth landed and before the pinch fired, also opens the sheet (nobody scrolls with four fingers); a finger lifting never does, and neither does a cancel while the app is not in the foreground.
4. **What is sent** (`POST /v1/problem-reports`, access token required; `/v1/reports` is the friends feature's report of a user; schema `ProblemReport` in `packages/sync-protocol`, strict): a client-made id (so a retry is not stored twice), `source` (`exercise` | `screen`), `reason`, `note` (free text, at most 300 characters, optional), `at` (device time), `appVersion`, `platform`, `contentVersion`, `route` (the route pattern with ids replaced, as in client errors), and for a lesson: `lessonId`, `exerciseId`, `exerciseKind`, `prompt` (the question as shown, at most 300 characters), `answer` (what the learner answered, at most 300 characters) and `verdict` (`correct` | `almost` | `wrong`). No screenshot (Ben, 2026-10-10), no device id, no email. The sheet says in one line what is sent.
5. **Stored.** One row per report in D1 (`problem_reports`: the fields above, the user id, the server time, `handled_at`), deleted with the account. Limits: 5 a minute and 30 a day per user, body at most 4 KB. Rows are swept 180 days after they were handled, or 365 days after they were created.
6. **Offline.** A report made without a connection is kept on the device (at most 20, oldest dropped) and sent on the next sync; a learner who signs out drops their unsent reports.
7. **Reading.** There is no read endpoint. `backend/api/scripts/reports.mjs` reads D1 through wrangler with the owner's login: `list` (new reports, newest first, grouped by lesson and exercise, as Markdown or JSON) and `handle <id…>` (sets `handled_at`). The team, and the coding agent on Ben's PC, run it when reviewing content.

## Consequences

- One migration and one route in the Worker; a deploy is needed before the app can send. An app talking to a Worker without the route gets 404 and keeps the report queued.
- This is the first learner-written free text, besides the unlocked nudge text, that the Worker stores. It is tied to the account on purpose, so a report can be traced to what that learner saw, and so limits hold per person.
- The exercise report adds one element to the feedback sheet: a small muted corner icon, away from the Continue button so it does not compete with it or catch its taps.
- Reports are not analytics: nothing is sent unless the learner presses send, and nothing is counted or charted.
